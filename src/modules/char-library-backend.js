/**
 * ST伴侣 (st-mate) · 内置角色卡库数据与多层文件夹内核
 *
 * 设计原则：
 * 1. 与「砚台 · 角色书架」100% 共享 `ctx.extensionSettings.jingdu_bookshelf`（文件夹、卡片归类、收藏星标、置顶），
 *    绝不另起炉灶制造双份分类数据；
 * 2. 支持任意多层嵌套文件夹（可选 `parentId` 字段），同时向下 100% 兼容旧版书架平铺读取，零报错零丢卡；
 * 3. 纯逻辑无 DOM 依赖，便于单测验证循环保护、删目录安全上移、排序筛选与只读卡片预览提取。
 */

import {
  cleanupDeletedWorldBookFavorites,
  deleteHostWorldBooks,
  parseCharacterAddedAt,
  primeHostCoreModule,
  primeHostWorldInfoModule,
  resolveWorldInfoActivationState,
} from './char-world-backend.js?v=1.0.25';

export const BOOKSHELF_SETTINGS_KEY = 'jingdu_bookshelf';
export const CHAR_LIBRARY_NO_TAGS = '__NO_TAGS__';

export const CHAR_LIBRARY_SORT_OPTIONS = Object.freeze([
  { value: 'recent', label: '最近聊过' },
  { value: 'chat_size_desc', label: '聊天最多' },
  { value: 'chat_size_asc', label: '聊天最少' },
  { value: 'added_desc', label: '最近添加' },
  { value: 'added_asc', label: '最早添加' },
  { value: 'name_asc', label: '名称 A–Z' },
  { value: 'fav_first', label: '收藏优先' },
]);

function defaultResolveAssetHref(relPath, doc = globalThis.document) {
  const raw = String(relPath || '').trim();
  if (!raw) return '';
  if (/^(?:https?:|data:|blob:|tauri:|capacitor:|file:|\/)/i.test(raw)) {
    return raw;
  }
  const base = doc?.baseURI || globalThis.location?.href || '';
  if (base) {
    try {
      return new URL(raw, base).href;
    } catch {
      // fall through
    }
  }
  return raw;
}

/**
 * 广播书架同步事件：卡库修改文件夹/收藏/置顶后，「砚台 · 角色书架」立即实时重绘。
 */
export function notifyBookshelfGalleryUpdated(detail = {}) {
  try {
    if (typeof globalThis.dispatchEvent === 'function' && typeof globalThis.CustomEvent === 'function') {
      globalThis.dispatchEvent(
        new globalThis.CustomEvent('yantai:bookshelf:gallery-updated', {
          detail: {
            source: 'st-mate-char-library',
            bumpAvatars: false,
            ...detail,
          },
        }),
      );
    }
  } catch {
    // ignore in non-browser test environments
  }
}

/**
 * 确保宿主 `extensionSettings.jingdu_bookshelf` 存在且具备共享所需基础结构（不覆盖任何书架自有字段）。
 */
export function ensureSharedBookshelfSettings(ctx) {
  if (!ctx || typeof ctx !== 'object') return null;
  if (!ctx.extensionSettings || typeof ctx.extensionSettings !== 'object') {
    ctx.extensionSettings = {};
  }
  let raw = ctx.extensionSettings[BOOKSHELF_SETTINGS_KEY];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    raw = {};
    ctx.extensionSettings[BOOKSHELF_SETTINGS_KEY] = raw;
  }
  if (!raw.favorites || typeof raw.favorites !== 'object' || Array.isArray(raw.favorites)) {
    raw.favorites = {};
  }
  if (!Array.isArray(raw.pinned)) {
    raw.pinned = [];
  }
  if (!raw.organizer || typeof raw.organizer !== 'object' || Array.isArray(raw.organizer)) {
    raw.organizer = {};
  }
  if (!Array.isArray(raw.organizer.folders)) {
    raw.organizer.folders = [];
  }
  if (
    !raw.organizer.assignments ||
    typeof raw.organizer.assignments !== 'object' ||
    Array.isArray(raw.organizer.assignments)
  ) {
    raw.organizer.assignments = {};
  }
  return raw;
}

function persistSharedBookshelf(ctx, eventDetail = {}) {
  try {
    ctx?.saveSettingsDebounced?.();
  } catch {
    // ignore host persistence errors
  }
  notifyBookshelfGalleryUpdated(eventDetail);
}

/**
 * 检测某个文件夹链是否存在环路（防外部改坏数据导致死循环）。
 */
function hasParentCycle(folderMap, folderId, candidateParentId) {
  let cursor = candidateParentId;
  const visited = new Set([folderId]);
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    const parent = folderMap.get(cursor);
    cursor = parent ? parent.parentId : '';
  }
  return false;
}

/**
 * 读取并归一化与「砚台 · 角色书架」共享的文件夹树、归类、收藏与置顶数据。
 */
export function readSharedLibraryOrg(ctx) {
  const raw = ctx?.extensionSettings?.[BOOKSHELF_SETTINGS_KEY];
  const rawOrg = raw?.organizer && typeof raw.organizer === 'object' ? raw.organizer : {};
  const rawFolders = Array.isArray(rawOrg.folders) ? rawOrg.folders : [];

  const folders = [];
  const seenIds = new Set();
  for (const item of rawFolders) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!id || !id.startsWith('folder:') || !name || seenIds.has(id)) continue;
    seenIds.add(id);
    const rawParentId =
      typeof item.parentId === 'string' && item.parentId.trim().startsWith('folder:')
        ? item.parentId.trim()
        : '';
    folders.push({ id, name, parentId: rawParentId });
  }

  // 二次自愈：剔除悬空 parentId 与循环父级引用
  const folderMap = new Map(folders.map(f => [f.id, f]));
  for (const folder of folders) {
    if (
      !folder.parentId ||
      folder.parentId === folder.id ||
      !folderMap.has(folder.parentId) ||
      hasParentCycle(folderMap, folder.id, folder.parentId)
    ) {
      folder.parentId = '';
    }
  }

  const assignments = {};
  const rawAssignments =
    rawOrg.assignments && typeof rawOrg.assignments === 'object' && !Array.isArray(rawOrg.assignments)
      ? rawOrg.assignments
      : {};
  for (const [key, folderId] of Object.entries(rawAssignments)) {
    const cleanKey = String(key || '').trim();
    const cleanFolderId = typeof folderId === 'string' ? folderId.trim() : '';
    if (cleanKey && cleanFolderId && folderMap.has(cleanFolderId)) {
      assignments[cleanKey] = cleanFolderId;
    }
  }

  const favorites = new Set();
  if (raw?.favorites && typeof raw.favorites === 'object' && !Array.isArray(raw.favorites)) {
    for (const [key, val] of Object.entries(raw.favorites)) {
      if (val && typeof key === 'string' && key.trim()) {
        favorites.add(key.trim());
      }
    }
  }

  const pinned = [];
  const seenPinned = new Set();
  if (Array.isArray(raw?.pinned)) {
    for (const key of raw.pinned) {
      const cleanKey = typeof key === 'string' ? key.trim() : '';
      if (cleanKey && !seenPinned.has(cleanKey)) {
        seenPinned.add(cleanKey);
        pinned.push(cleanKey);
      }
    }
  }

  return {
    folders,
    folderMap,
    assignments,
    favorites,
    pinned,
  };
}

/**
 * 获取指定父文件夹下的直接子文件夹列表（parentId='' 表示根目录）。
 */
export function getChildFolders(folders = [], parentId = '') {
  const target = String(parentId || '');
  return (Array.isArray(folders) ? folders : []).filter(f => (f.parentId || '') === target);
}

/**
 * 根据 folderId 获取面包屑祖先路径：[顶层文件夹, ..., 当前文件夹]。
 */
export function getFolderPath(folders = [], folderId = '') {
  const targetId = String(folderId || '');
  if (!targetId) return [];
  const map = new Map((Array.isArray(folders) ? folders : []).map(f => [f.id, f]));
  const chain = [];
  const visited = new Set();
  let cur = map.get(targetId);
  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id);
    chain.unshift(cur);
    cur = cur.parentId ? map.get(cur.parentId) : null;
  }
  return chain;
}

/**
 * 返回 folderId 自身及其所有子孙文件夹的 ID 集合（含环路防御）。
 */
export function getFolderDescendantIds(folders = [], folderId = '') {
  const targetId = String(folderId || '');
  const result = new Set();
  if (!targetId) return result;
  const list = Array.isArray(folders) ? folders : [];
  const exists = list.some(f => f.id === targetId);
  if (!exists) return result;

  const byParent = new Map();
  for (const f of list) {
    const pid = f.parentId || '';
    if (!byParent.has(pid)) byParent.set(pid, []);
    byParent.get(pid).push(f.id);
  }

  const queue = [targetId];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (result.has(cur)) continue;
    result.add(cur);
    const children = byParent.get(cur) || [];
    for (const childId of children) {
      if (!result.has(childId)) queue.push(childId);
    }
  }
  return result;
}

/**
 * 以深度优先顺序展开完整多层文件夹树，供下拉选择 / 移动目标列表渲染。
 */
export function listFlattenedFolderTree(folders = [], { excludeIds = null } = {}) {
  const list = Array.isArray(folders) ? folders : [];
  const excluded = excludeIds instanceof Set ? excludeIds : new Set();
  const byParent = new Map();
  for (const f of list) {
    if (excluded.has(f.id)) continue;
    const pid = f.parentId && !excluded.has(f.parentId) ? f.parentId : '';
    if (!byParent.has(pid)) byParent.set(pid, []);
    byParent.get(pid).push(f);
  }

  const out = [];
  const visited = new Set();
  const walk = (parentId, depth, ancestorNames) => {
    const children = byParent.get(parentId) || [];
    for (const folder of children) {
      if (visited.has(folder.id)) continue;
      visited.add(folder.id);
      const nextNames = [...ancestorNames, folder.name];
      const prefix = depth > 0 ? `${'　'.repeat(depth)}└ ` : '';
      out.push({
        id: folder.id,
        name: folder.name,
        parentId: folder.parentId || '',
        depth,
        pathLabel: nextNames.join(' / '),
        indentLabel: `${prefix}${folder.name}`,
      });
      walk(folder.id, depth + 1, nextNames);
    }
  };
  walk('', 0, []);
  return out;
}

/**
 * 统计指定文件夹下直接归属与含子文件夹的卡片数量。
 */
export function countFolderCards(entities = [], org = null, folderId = '') {
  const safeEntities = Array.isArray(entities) ? entities : [];
  const assignments = org?.assignments || {};
  const folders = org?.folders || [];
  if (!folderId) {
    let unfiled = 0;
    for (const ent of safeEntities) {
      if (!assignments[ent.key]) unfiled += 1;
    }
    return { directCount: unfiled, totalCount: unfiled };
  }
  const descendants = getFolderDescendantIds(folders, folderId);
  let directCount = 0;
  let totalCount = 0;
  for (const ent of safeEntities) {
    const assigned = assignments[ent.key] || '';
    if (assigned === folderId) {
      directCount += 1;
      totalCount += 1;
    } else if (assigned && descendants.has(assigned)) {
      totalCount += 1;
    }
  }
  return { directCount, totalCount };
}

/**
 * 新建文件夹（支持在指定 parentId 下新建子文件夹）。
 */
export function createSharedFolder(ctx, rawName, { parentId = '' } = {}) {
  const name = String(rawName || '').trim();
  const charLen = [...name].length;
  if (!name || charLen > 40) {
    throw new Error('文件夹名称请填写 1—40 个字。');
  }
  const settings = ensureSharedBookshelfSettings(ctx);
  if (!settings) {
    throw new Error('当前环境无法保存文件夹设置。');
  }
  const org = readSharedLibraryOrg(ctx);
  const cleanParentId = String(parentId || '').trim();
  if (cleanParentId && !org.folderMap.has(cleanParentId)) {
    throw new Error('上级文件夹已不存在，请重新选择。');
  }
  const siblings = getChildFolders(org.folders, cleanParentId);
  const lower = name.toLocaleLowerCase();
  if (siblings.some(f => f.name.toLocaleLowerCase() === lower)) {
    throw new Error('当前层级下已经有同名文件夹了。');
  }
  const id = `folder:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const record = cleanParentId ? { id, name, parentId: cleanParentId } : { id, name };
  settings.organizer.folders.push(record);
  persistSharedBookshelf(ctx, { action: 'folder-created', folderId: id });
  return { id, name, parentId: cleanParentId };
}

/**
 * 重命名文件夹（同级下校验重名）。
 */
export function renameSharedFolder(ctx, folderId, rawName) {
  const name = String(rawName || '').trim();
  const charLen = [...name].length;
  if (!name || charLen > 40) {
    throw new Error('文件夹名称请填写 1—40 个字。');
  }
  const settings = ensureSharedBookshelfSettings(ctx);
  if (!settings) {
    throw new Error('当前环境无法保存文件夹设置。');
  }
  const org = readSharedLibraryOrg(ctx);
  const targetNorm = org.folderMap.get(folderId);
  if (!targetNorm) {
    throw new Error('文件夹已不存在，请重新选择。');
  }
  const siblings = getChildFolders(org.folders, targetNorm.parentId);
  const lower = name.toLocaleLowerCase();
  if (siblings.some(f => f.id !== folderId && f.name.toLocaleLowerCase() === lower)) {
    throw new Error('当前层级下已经有同名文件夹了。');
  }
  const rawRecord = settings.organizer.folders.find(f => f && f.id === folderId);
  if (!rawRecord) {
    throw new Error('文件夹已不存在，请重新选择。');
  }
  rawRecord.name = name;
  persistSharedBookshelf(ctx, { action: 'folder-renamed', folderId });
  return { id: folderId, name, parentId: targetNorm.parentId };
}

/**
 * 移动文件夹至新父目录（支持移回根目录 ''，自带防循环校验）。
 */
export function moveSharedFolder(ctx, folderId, nextParentId = '') {
  const settings = ensureSharedBookshelfSettings(ctx);
  if (!settings) {
    throw new Error('当前环境无法保存文件夹设置。');
  }
  const org = readSharedLibraryOrg(ctx);
  const targetNorm = org.folderMap.get(folderId);
  if (!targetNorm) {
    throw new Error('文件夹已不存在，请重新选择。');
  }
  const cleanParentId = String(nextParentId || '').trim();
  if (cleanParentId) {
    if (!org.folderMap.has(cleanParentId)) {
      throw new Error('目标上级文件夹已不存在。');
    }
    const descendants = getFolderDescendantIds(org.folders, folderId);
    if (descendants.has(cleanParentId)) {
      throw new Error('不能把文件夹移动到它自己或它的子文件夹里面。');
    }
  }
  const siblings = getChildFolders(org.folders, cleanParentId);
  const lower = targetNorm.name.toLocaleLowerCase();
  if (siblings.some(f => f.id !== folderId && f.name.toLocaleLowerCase() === lower)) {
    throw new Error('目标位置下已经有同名文件夹了。');
  }
  const rawRecord = settings.organizer.folders.find(f => f && f.id === folderId);
  if (!rawRecord) {
    throw new Error('文件夹已不存在。');
  }
  if (cleanParentId) {
    rawRecord.parentId = cleanParentId;
  } else {
    delete rawRecord.parentId;
  }
  persistSharedBookshelf(ctx, { action: 'folder-moved', folderId, parentId: cleanParentId });
  return { id: folderId, name: rawRecord.name, parentId: cleanParentId };
}

/**
 * 安全删除文件夹：
 * - 直接子文件夹自动上移至被删目录的父级（或根目录）；
 * - 直接归属的卡片自动上移至被删目录的父级（若为根目录则回到「未分类」）；
 * - 绝不删除任何角色卡或聊天记录。
 */
export function deleteSharedFolder(ctx, folderId) {
  const settings = ensureSharedBookshelfSettings(ctx);
  if (!settings) {
    throw new Error('当前环境无法保存文件夹设置。');
  }
  const org = readSharedLibraryOrg(ctx);
  const targetNorm = org.folderMap.get(folderId);
  if (!targetNorm) {
    return { removed: false, parentId: '', liftedFolders: 0, liftedCards: 0 };
  }
  const fallbackParentId =
    targetNorm.parentId && targetNorm.parentId !== folderId && org.folderMap.has(targetNorm.parentId)
      ? targetNorm.parentId
      : '';

  let liftedFolders = 0;
  for (const folder of settings.organizer.folders) {
    if (!folder || typeof folder !== 'object' || folder.id === folderId) continue;
    if (folder.parentId === folderId) {
      if (fallbackParentId) folder.parentId = fallbackParentId;
      else delete folder.parentId;
      liftedFolders += 1;
    }
  }

  settings.organizer.folders = settings.organizer.folders.filter(
    f => f && typeof f === 'object' && f.id !== folderId,
  );

  let liftedCards = 0;
  for (const [key, assignedId] of Object.entries(settings.organizer.assignments)) {
    if (assignedId === folderId) {
      if (fallbackParentId) {
        settings.organizer.assignments[key] = fallbackParentId;
      } else {
        delete settings.organizer.assignments[key];
      }
      liftedCards += 1;
    }
  }

  persistSharedBookshelf(ctx, { action: 'folder-deleted', folderId, parentId: fallbackParentId });
  return {
    removed: true,
    parentId: fallbackParentId,
    liftedFolders,
    liftedCards,
  };
}

/**
 * 批量或单张移动角色卡/群聊到目标文件夹（targetFolderId='' 表示移回「未分类」）。
 */
export function assignEntitiesToFolder(ctx, entityKeys = [], targetFolderId = '') {
  const settings = ensureSharedBookshelfSettings(ctx);
  if (!settings) {
    throw new Error('当前环境无法保存卡片归类。');
  }
  const cleanTarget = String(targetFolderId || '').trim();
  if (cleanTarget) {
    const org = readSharedLibraryOrg(ctx);
    if (!org.folderMap.has(cleanTarget)) {
      throw new Error('目标文件夹已不存在，请重新选择。');
    }
  }
  let count = 0;
  for (const rawKey of new Set(Array.isArray(entityKeys) ? entityKeys : [])) {
    const key = String(rawKey || '').trim();
    if (!key) continue;
    if (cleanTarget) {
      settings.organizer.assignments[key] = cleanTarget;
    } else {
      delete settings.organizer.assignments[key];
    }
    count += 1;
  }
  if (count > 0) {
    persistSharedBookshelf(ctx, { action: 'cards-moved', folderId: cleanTarget, count });
  }
  return count;
}

/**
 * 切换单张卡的收藏星标（与书架 `jingdu_bookshelf.favorites` 互通）。
 */
export function toggleEntityFavorite(ctx, entityKey, forced = null) {
  const key = String(entityKey || '').trim();
  if (!key) return false;
  const settings = ensureSharedBookshelfSettings(ctx);
  if (!settings) return false;
  const current = Boolean(settings.favorites[key]);
  const next = typeof forced === 'boolean' ? forced : !current;
  if (next) {
    settings.favorites[key] = true;
  } else {
    delete settings.favorites[key];
  }
  persistSharedBookshelf(ctx, { action: 'favorite-toggled', entityKey: key, favorite: next });
  return next;
}

/**
 * 批量设置或取消多张卡的收藏星标。
 */
export function batchSetEntityFavorite(ctx, entityKeys = [], favorite = true) {
  const settings = ensureSharedBookshelfSettings(ctx);
  if (!settings) return 0;
  let changed = 0;
  for (const rawKey of new Set(Array.isArray(entityKeys) ? entityKeys : [])) {
    const key = String(rawKey || '').trim();
    if (!key) continue;
    if (favorite) {
      if (!settings.favorites[key]) changed += 1;
      settings.favorites[key] = true;
    } else if (settings.favorites[key]) {
      delete settings.favorites[key];
      changed += 1;
    }
  }
  if (changed > 0) {
    persistSharedBookshelf(ctx, { action: 'favorites-batch', favorite, count: changed });
  }
  return changed;
}

/**
 * 切换单张卡的置顶状态（与书架 `jingdu_bookshelf.pinned` 互通）。
 */
export function toggleEntityPinned(ctx, entityKey) {
  const key = String(entityKey || '').trim();
  if (!key) return false;
  const settings = ensureSharedBookshelfSettings(ctx);
  if (!settings) return false;
  const idx = settings.pinned.indexOf(key);
  let nextPinned = false;
  if (idx >= 0) {
    settings.pinned.splice(idx, 1);
    nextPinned = false;
  } else {
    settings.pinned.unshift(key);
    nextPinned = true;
  }
  persistSharedBookshelf(ctx, { action: 'pinned-toggled', entityKey: key, pinned: nextPinned });
  return nextPinned;
}

function stripSimpleHtml(raw) {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 从酒馆上下文构建角色卡库全量实体（单人角色卡 + 群聊），附带缩略图、标签、时间、备注等元数据。
 */
export function buildCharLibraryEntities(
  ctx,
  { doc = globalThis.document, resolveAssetHref = null } = {},
) {
  const resolveHref = typeof resolveAssetHref === 'function' ? resolveAssetHref : defaultResolveAssetHref;
  const items = [];

  const tagMap = ctx?.tagMap && typeof ctx.tagMap === 'object' ? ctx.tagMap : {};
  const tagLookup = new Map();
  if (Array.isArray(ctx?.tags)) {
    for (const tg of ctx.tags) {
      if (!tg || tg.id === undefined || tg.id === null) continue;
      const label = String(tg.name || '').trim();
      if (label) tagLookup.set(String(tg.id), label);
    }
  }

  const characters = Array.isArray(ctx?.characters) ? ctx.characters : [];
  for (let idx = 0; idx < characters.length; idx += 1) {
    const ch = characters[idx];
    if (!ch) continue;
    const avatar = String(ch.avatar || '').trim();
    const name = String(ch.name || avatar.replace(/\.[^.]+$/, '') || '未命名角色').trim();
    const fullPortraitUrl = avatar ? resolveHref(`characters/${encodeURIComponent(avatar)}`, doc) : '';
    let nativeThumbnailUrl = '';
    if (avatar) {
      if (typeof ctx?.getThumbnailUrl === 'function') {
        try {
          nativeThumbnailUrl = ctx.getThumbnailUrl('avatar', avatar) || '';
        } catch {
          nativeThumbnailUrl = '';
        }
      }
      if (!nativeThumbnailUrl) {
        nativeThumbnailUrl = resolveHref(`thumbnail?type=avatar&file=${encodeURIComponent(avatar)}`, doc);
      }
    }
    // 与「砚台 · 角色书架」保持一致：网格与预览优先直接走高清原图 + lazy/async 懒解码，
    // 避免酒馆低分辨率 getThumbnailUrl 缩略图在桌面端与高分屏 3:4 卡片下发糊；原图加载失败时再平滑回退缩略图
    const thumbUrl = fullPortraitUrl || nativeThumbnailUrl;
    const fallbackThumbUrl = nativeThumbnailUrl && nativeThumbnailUrl !== thumbUrl ? nativeThumbnailUrl : '';

    const mappedTagIds = avatar && Array.isArray(tagMap[avatar]) ? tagMap[avatar] : [];
    const resolvedTags = mappedTagIds.map(id => tagLookup.get(String(id)) || '').filter(Boolean);
    const cardTags =
      resolvedTags.length > 0
        ? resolvedTags
        : Array.isArray(ch.data?.tags)
          ? ch.data.tags.map(x => String(x || '').trim()).filter(Boolean)
          : [];

    const version = String(ch.data?.character_version || '').trim().slice(0, 24);
    const creator = String(ch.data?.creator || ch.creator || '').trim().slice(0, 60);
    const rawNote = stripSimpleHtml(ch.creatorcomment || ch.data?.creator_notes || '');
    const note = rawNote.length > 120 ? `${rawNote.slice(0, 120)}…` : rawNote;
    const addedAt = parseCharacterAddedAt(ch);
    const parsedLast =
      Number(ch.date_last_chat) ||
      Date.parse(String(ch.date_last_chat || '')) ||
      0;

    const rawChatSize = Number(ch.chat_size);
    const chatSize = Number.isFinite(rawChatSize) && rawChatSize > 0 ? rawChatSize : 0;

    items.push({
      kind: 'char',
      chid: idx,
      orderIdx: idx,
      key: `char:${avatar || idx}`,
      name,
      avatar,
      thumbUrl,
      fallbackThumbUrl,
      fullPortraitUrl,
      tags: [...new Set(cardTags)],
      version,
      creator,
      note,
      addedAt: Number.isFinite(addedAt) ? addedAt : 0,
      lastTs: Number.isFinite(parsedLast) ? parsedLast : 0,
      chatSize,
      shallow: Boolean(ch.shallow),
    });
  }

  const groups = Array.isArray(ctx?.groups) ? ctx.groups : [];
  for (let gIdx = 0; gIdx < groups.length; gIdx += 1) {
    const grp = groups[gIdx];
    if (!grp || grp.id === undefined || grp.id === null) continue;
    const name = String(grp.name || '未命名群聊').trim();
    const avatarUrl = String(grp.avatar_url || '').trim();
    const thumbUrl = avatarUrl ? resolveHref(avatarUrl, doc) : '';
    const memberCount = Array.isArray(grp.members) ? grp.members.length : 0;
    const parsedLast =
      Number(grp.date_last_chat) || Date.parse(String(grp.date_last_chat || '')) || 0;
    const parsedAdded = Number(grp.date_added) || Date.parse(String(grp.date_added || '')) || 0;
    const rawDesc = stripSimpleHtml(grp.description || '');
    const note = rawDesc.length > 120 ? `${rawDesc.slice(0, 120)}…` : rawDesc;

    const rawGroupChatSize = Number(grp.chat_size);
    const groupChatSize = Number.isFinite(rawGroupChatSize) && rawGroupChatSize > 0 ? rawGroupChatSize : 0;

    items.push({
      kind: 'group',
      groupId: grp.id,
      orderIdx: 100000 + gIdx,
      key: `group:${String(grp.id)}`,
      name,
      avatar: avatarUrl,
      thumbUrl,
      fullPortraitUrl: thumbUrl,
      tags: ['群聊'],
      version: '',
      creator: '',
      note,
      memberCount,
      addedAt: Number.isFinite(parsedAdded) ? parsedAdded : 0,
      lastTs: Number.isFinite(parsedLast) ? parsedLast : 0,
      chatSize: groupChatSize,
      shallow: false,
    });
  }

  return items;
}

/**
 * 只读提取某张角色卡/群聊的完整预览信息（绝不修改当前会话、不切卡）。
 */
export function readEntityPreviewDetail(ctx, entity) {
  if (!entity) return null;
  if (entity.kind === 'group') {
    const groups = Array.isArray(ctx?.groups) ? ctx.groups : [];
    const grp = groups.find(g => g && String(g.id) === String(entity.groupId));
    const characters = Array.isArray(ctx?.characters) ? ctx.characters : [];
    const memberAvatars = Array.isArray(grp?.members) ? grp.members : [];
    const memberNames = memberAvatars.map(av => {
      const found = characters.find(c => c && c.avatar === av);
      return found?.name || String(av || '').replace(/\.[^.]+$/, '') || '成员';
    });
    return {
      kind: 'group',
      name: String(grp?.name || entity.name || '未命名群聊').trim(),
      description: String(grp?.description || '').trim(),
      creatorNotes: '',
      creator: '',
      version: '',
      greetings: [],
      memberNames,
      shallow: false,
    };
  }

  const characters = Array.isArray(ctx?.characters) ? ctx.characters : [];
  let ch = characters[entity.chid];
  if (!ch || (entity.avatar && ch.avatar !== entity.avatar)) {
    ch = characters.find(c => c && c.avatar === entity.avatar) || ch;
  }
  const data = ch?.data && typeof ch.data === 'object' ? ch.data : {};
  const firstMes = String(data.first_mes ?? ch?.first_mes ?? '').trim();
  const altRaw = Array.isArray(data.alternate_greetings) ? data.alternate_greetings : [];
  const greetings = [];
  if (firstMes) greetings.push(firstMes);
  for (const alt of altRaw) {
    const txt = String(alt || '').trim();
    if (txt) greetings.push(txt);
  }

  return {
    kind: 'char',
    name: String(ch?.name || entity.name || '未命名角色').trim(),
    description: String(data.description ?? ch?.description ?? '').trim(),
    personality: String(data.personality ?? ch?.personality ?? '').trim(),
    scenario: String(data.scenario ?? ch?.scenario ?? '').trim(),
    creatorNotes: String(data.creator_notes ?? ch?.creatorcomment ?? '').trim(),
    creator: String(data.creator ?? ch?.creator ?? entity.creator ?? '').trim(),
    version: String(data.character_version ?? entity.version ?? '').trim(),
    greetings,
    memberNames: [],
    shallow: Boolean(ch?.shallow),
  };
}

/**
 * 收集全库所有酒馆标签并按使用次数/名称排序。
 */
export function collectAllLibraryTags(entities = []) {
  const counts = new Map();
  let untaggedCount = 0;
  for (const ent of Array.isArray(entities) ? entities : []) {
    const tags = Array.isArray(ent.tags) ? ent.tags.filter(Boolean) : [];
    if (tags.length === 0) {
      untaggedCount += 1;
      continue;
    }
    for (const tag of tags) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  const list = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
  return { tags: list, untaggedCount };
}

/**
 * 多维筛选（目录层级 / 收藏 / 未分类 / 酒馆标签 / 搜索词）+ 排序。
 *
 * 文件夹层级规则：
 * - 浏览某文件夹（无搜索词）时：显示**直接放在该文件夹里**的卡片（子文件夹以文件夹瓷砖呈现在上方）；
 * - 在某文件夹内输入搜索词时：自动向下检索该文件夹及所有子孙文件夹内的卡片，方便深层快速找卡！
 */
export function filterAndSortLibraryEntities(
  entities = [],
  org = null,
  { scope = 'all', tag = '', query = '', sortMode = 'recent' } = {},
) {
  const safeEntities = Array.isArray(entities) ? entities : [];
  const assignments = org?.assignments || {};
  const favorites = org?.favorites instanceof Set ? org.favorites : new Set();
  const pinned = Array.isArray(org?.pinned) ? org.pinned : [];
  const folders = Array.isArray(org?.folders) ? org.folders : [];
  const folderMap = org?.folderMap instanceof Map
    ? org.folderMap
    : new Map(folders.map(f => [f.id, f]));

  const q = String(query || '').trim().toLowerCase();
  const cleanScope = String(scope || 'all');
  const cleanTag = String(tag || '');

  let folderScopeSet = null;
  if (cleanScope.startsWith('folder:')) {
    folderScopeSet = q
      ? getFolderDescendantIds(folders, cleanScope)
      : new Set([cleanScope]);
  }

  const filtered = safeEntities.filter(ent => {
    const assignedFolderId = assignments[ent.key] || '';

    // 1. 范围 / 文件夹过滤
    if (cleanScope === 'favorites') {
      if (!favorites.has(ent.key)) return false;
    } else if (cleanScope === 'unfiled') {
      if (assignedFolderId) return false;
    } else if (folderScopeSet) {
      if (!assignedFolderId || !folderScopeSet.has(assignedFolderId)) return false;
    }

    // 2. 酒馆标签过滤
    if (cleanTag) {
      const entTags = Array.isArray(ent.tags) ? ent.tags : [];
      if (cleanTag === CHAR_LIBRARY_NO_TAGS) {
        if (entTags.length > 0) return false;
      } else if (!entTags.includes(cleanTag)) {
        return false;
      }
    }

    // 3. 关键词检索（支持角色名、备注、作者、标签、所属文件夹名）
    if (q) {
      const folderName = assignedFolderId ? (folderMap.get(assignedFolderId)?.name || '') : '';
      const matched =
        ent.name.toLowerCase().includes(q) ||
        (ent.note && ent.note.toLowerCase().includes(q)) ||
        (ent.creator && ent.creator.toLowerCase().includes(q)) ||
        (folderName && folderName.toLowerCase().includes(q)) ||
        (Array.isArray(ent.tags) && ent.tags.some(t => t.toLowerCase().includes(q)));
      if (!matched) return false;
    }

    return true;
  });

  const pinnedIndex = new Map(pinned.map((key, idx) => [key, idx]));
  const nameCmp = (a, b) =>
    a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' });
  const recentTs = ent => ent.lastTs || ent.addedAt || 0;

  filtered.sort((a, b) => {
    if (sortMode === 'chat_size_desc' || sortMode === 'chat_size_asc') {
      const aSize = Number(a.chatSize) || 0;
      const bSize = Number(b.chatSize) || 0;
      if (aSize !== bSize) {
        return sortMode === 'chat_size_desc' ? bSize - aSize : aSize - bSize;
      }
      const rDiff = recentTs(b) - recentTs(a);
      if (rDiff !== 0) return rDiff;
      const cmp = nameCmp(a, b);
      return cmp !== 0 ? cmp : a.orderIdx - b.orderIdx;
    }
    if (sortMode === 'added_desc') {
      if (b.addedAt !== a.addedAt) return b.addedAt - a.addedAt;
      return nameCmp(a, b);
    }
    if (sortMode === 'added_asc') {
      const aVal = a.addedAt > 0 ? a.addedAt : Number.MAX_SAFE_INTEGER;
      const bVal = b.addedAt > 0 ? b.addedAt : Number.MAX_SAFE_INTEGER;
      if (aVal !== bVal) return aVal - bVal;
      return nameCmp(a, b);
    }
    if (sortMode === 'name_asc') {
      const cmp = nameCmp(a, b);
      return cmp !== 0 ? cmp : a.orderIdx - b.orderIdx;
    }
    if (sortMode === 'fav_first') {
      const aPin = pinnedIndex.has(a.key) ? pinnedIndex.get(a.key) : Number.MAX_SAFE_INTEGER;
      const bPin = pinnedIndex.has(b.key) ? pinnedIndex.get(b.key) : Number.MAX_SAFE_INTEGER;
      if (aPin !== bPin) return aPin - bPin;
      const aFav = favorites.has(a.key) ? 0 : 1;
      const bFav = favorites.has(b.key) ? 0 : 1;
      if (aFav !== bFav) return aFav - bFav;
      const rDiff = recentTs(b) - recentTs(a);
      if (rDiff !== 0) return rDiff;
      return a.orderIdx - b.orderIdx;
    }
    // 默认：最近聊过
    const rDiff = recentTs(b) - recentTs(a);
    if (rDiff !== 0) return rDiff;
    return a.orderIdx - b.orderIdx;
  });

  return filtered;
}

// ============================================================================
// 四、单卡存档列表读取、直达切换/新开存档、安全删除角色卡（同步清理书架归类）
// ============================================================================

function stripJsonlExt(rawName) {
  return String(rawName || '').trim().replace(/\.jsonl$/i, '');
}

function parseChatTimestampMs(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw > 1e12 ? raw : raw > 1e9 ? raw * 1000 : 0;
  }
  const str = String(raw || '').trim();
  if (!str) return 0;
  const direct = Date.parse(str);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const normalized = str
    .replace(/@/g, ' ')
    .replace(/(\d{1,2})h\s*(\d{1,2})m\s*(\d{1,2})s(?:\s*\d+ms)?/i, '$1:$2:$3');
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function buildJsonHeaders(ctx) {
  const base =
    typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders() || {} : {};
  return {
    'Content-Type': 'application/json',
    ...base,
  };
}

/**
 * 读取指定角色或群聊的可用聊天存档列表（按最近时间倒序，并标出当前活跃存档）。
 */
export async function listLibraryEntityChats(
  ctx,
  entity,
  { fetchImpl = globalThis.fetch } = {},
) {
  if (!ctx || !entity) {
    return { ok: false, chats: [], reason: 'invalid_args' };
  }

  const activeGroupId =
    ctx.groupId !== undefined && ctx.groupId !== null && String(ctx.groupId).trim() !== ''
      ? String(ctx.groupId)
      : '';

  if (entity.kind === 'group') {
    const group = (Array.isArray(ctx.groups) ? ctx.groups : []).find(
      g => g && String(g.id) === String(entity.groupId),
    );
    const rawChats = Array.isArray(group?.chats) ? group.chats : [];
    const currentGroupChat =
      activeGroupId && activeGroupId === String(entity.groupId)
        ? stripJsonlExt(group?.chat_id || ctx.chatId || '')
        : '';
    const chats = rawChats
      .map(id => stripJsonlExt(id))
      .filter(Boolean)
      .map(stem => ({
        fileName: `${stem}.jsonl`,
        stem,
        messageCount: 0,
        lastMesMs: 0,
        lastMesRaw: '',
        preview: '',
        isCurrent: Boolean(currentGroupChat && stem === currentGroupChat),
      }))
      .reverse();
    return { ok: true, chats };
  }

  const avatar = String(entity.avatar || '').trim();
  if (!avatar || typeof fetchImpl !== 'function') {
    return { ok: false, chats: [], reason: 'missing_avatar_or_fetch' };
  }

  const postChats = async bodyObj => {
    const res = await fetchImpl('/api/characters/chats', {
      method: 'POST',
      headers: buildJsonHeaders(ctx),
      body: JSON.stringify(bodyObj),
    });
    if (!res?.ok) return null;
    const data = await res.json();
    if (!data || data.error) return null;
    if (Array.isArray(data)) return data;
    if (typeof data === 'object') return Object.values(data);
    return null;
  };

  let rawList = await postChats({ avatar_url: avatar, simple: true });
  if (!rawList) {
    rawList = await postChats({ avatar_url: avatar });
  }
  if (!Array.isArray(rawList)) {
    return { ok: true, chats: [] };
  }

  const activeChar =
    !activeGroupId && ctx.characterId !== undefined && ctx.characterId !== null
      ? ctx.characters?.[ctx.characterId]
      : null;
  const isActiveChar = Boolean(activeChar && String(activeChar.avatar || '') === avatar);
  const activeStem = isActiveChar
    ? stripJsonlExt(ctx.chatId || activeChar?.chat || '')
    : '';

  const seen = new Set();
  const chats = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const fileName = String(item.file_name || item.fileName || '').trim();
    const stem = stripJsonlExt(fileName);
    if (!stem || seen.has(stem)) continue;
    seen.add(stem);
    const lastMesRaw = String(item.last_mes || item.last_message || '').trim();
    const lastMesMs = parseChatTimestampMs(lastMesRaw);
    const messageCount = Number(item.chat_items ?? item.chat_length ?? 0) || 0;
    const preview = String(item.mes || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 110);
    chats.push({
      fileName: fileName || `${stem}.jsonl`,
      stem,
      messageCount,
      lastMesMs,
      lastMesRaw,
      preview,
      isCurrent: Boolean(activeStem && stem === activeStem),
    });
  }

  chats.sort((a, b) => {
    if (b.lastMesMs !== a.lastMesMs) return b.lastMesMs - a.lastMesMs;
    return b.stem.localeCompare(a.stem, 'zh-CN', { numeric: true, sensitivity: 'base' });
  });

  return { ok: true, chats };
}

const STM_CHAT_SAVE_WAIT_MS = 15000;
const STM_CHAT_SAVE_POLL_MS = 50;
const STM_CHAT_SWITCH_RETRY_DELAYS_MS = Object.freeze([400, 800, 1200]);

function isHostConditionTimeout(error) {
  return /timed out waiting for condition/i.test(String(error?.message || error || ''));
}

async function waitForHostSaveIdle(core, timeoutMs = STM_CHAT_SAVE_WAIT_MS, pollMs = STM_CHAT_SAVE_POLL_MS) {
  if (!core?.isChatSaving) return true;
  const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0);
  while (core?.isChatSaving) {
    if (Date.now() >= deadline) return false;
    await new Promise(resolve => setTimeout(resolve, pollMs));
  }
  return true;
}

async function runHostChatOpenWithRetry(
  openFn,
  core,
  { timeoutMs = STM_CHAT_SAVE_WAIT_MS, pollMs = STM_CHAT_SAVE_POLL_MS, retryDelays = STM_CHAT_SWITCH_RETRY_DELAYS_MS } = {},
) {
  if (!(await waitForHostSaveIdle(core, timeoutMs, pollMs))) {
    throw new Error('存档正在保存中，等待超时，请稍后再试');
  }
  let lastError;
  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    try {
      await openFn();
      return;
    } catch (error) {
      lastError = error;
      const retryable = isHostConditionTimeout(error) || Boolean(core?.isChatSaving);
      if (!retryable || attempt >= retryDelays.length) break;
      if (core?.isChatSaving) {
        if (!(await waitForHostSaveIdle(core, timeoutMs, pollMs))) {
          throw new Error('存档正在保存中，等待超时，请稍后再试');
        }
      } else {
        const delayMs = Number(retryDelays[attempt]) || 0;
        if (delayMs > 0) await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    }
  }
  if (isHostConditionTimeout(lastError)) {
    throw new Error('酒馆仍在保存大体积存档，请稍等一两秒后再点一次');
  }
  throw lastError;
}

async function runHostNewChatWithRetry(
  ctx,
  core,
  entity,
  {
    beforeChatId = '',
    timeoutMs = STM_CHAT_SAVE_WAIT_MS,
    pollMs = STM_CHAT_SAVE_POLL_MS,
    retryDelays = STM_CHAT_SWITCH_RETRY_DELAYS_MS,
  } = {},
) {
  const readActiveStem = () => {
    if (entity?.kind === 'group') {
      const gid = String(entity.groupId || '');
      const grp = (Array.isArray(ctx?.groups) ? ctx.groups : []).find(g => g && String(g.id) === gid);
      return stripJsonlExt(grp?.chat_id || '');
    }
    return stripJsonlExt(
      typeof ctx?.getCurrentChatId === 'function' ? ctx.getCurrentChatId() : ctx?.chatId || '',
    );
  };

  const doNewFn =
    typeof ctx?.doNewChat === 'function'
      ? () => ctx.doNewChat({ deleteCurrentChat: false })
      : typeof core?.doNewChat === 'function'
        ? () => core.doNewChat({ deleteCurrentChat: false })
        : null;
  if (!doNewFn) {
    throw new Error('当前酒馆未提供新建对话接口');
  }

  if (!(await waitForHostSaveIdle(core, timeoutMs, pollMs))) {
    throw new Error('酒馆正在保存存档，请稍后再新建聊天');
  }

  const canVerifyChatId = entity?.kind === 'group' || typeof ctx?.getCurrentChatId === 'function';
  const prevStem = canVerifyChatId ? stripJsonlExt(beforeChatId) : '';
  let lastError = null;
  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    try {
      await doNewFn();
      const afterStem = readActiveStem();
      // 若宿主提供实时 getCurrentChatId（含全部真酒馆/TT），且此前已有旧存档而 doNewChat 因保存锁/切卡未落定静默返回，视为可重试状态
      const unchangedOldChat = Boolean(canVerifyChatId && prevStem && afterStem === prevStem);
      if (!unchangedOldChat) {
        return afterStem;
      }
      lastError = new Error('新聊天尚未建立，请稍等一两秒后再试');
    } catch (error) {
      lastError = error;
      const retryable = isHostConditionTimeout(error) || Boolean(core?.isChatSaving);
      if (!retryable || attempt >= retryDelays.length) break;
    }

    if (attempt >= retryDelays.length) break;
    if (core?.isChatSaving) {
      if (!(await waitForHostSaveIdle(core, timeoutMs, pollMs))) {
        throw new Error('酒馆正在保存存档，请稍后再新建聊天');
      }
    } else {
      const delayMs = Number(retryDelays[attempt]) || 0;
      if (delayMs > 0) await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }

  if (isHostConditionTimeout(lastError)) {
    throw new Error('酒馆仍在保存大体积存档，请稍等一两秒后再点一次新建聊天');
  }
  throw lastError || new Error('新聊天尚未建立，请稍后重试');
}

async function persistCharacterChatSelection(
  ctx,
  entity,
  cleanStem,
  core,
  { doc = globalThis.document, timeoutMs = STM_CHAT_SAVE_WAIT_MS, pollMs = STM_CHAT_SAVE_POLL_MS } = {},
) {
  if (!doc || typeof core?.createOrEditCharacter !== 'function') return;
  const form = doc.getElementById?.('form_create');
  const avatarPole = doc.getElementById?.('avatar_url_pole');
  const chatPole = doc.getElementById?.('selected_chat_pole');
  if (!form || !avatarPole || !chatPole) return;
  if (form.getAttribute?.('actiontype') !== 'editcharacter' || avatarPole.value !== entity.avatar) return;
  chatPole.value = cleanStem;
  if (!(await waitForHostSaveIdle(core, timeoutMs, pollMs))) return;
  const activeNow = ctx.characters?.[ctx.characterId];
  const currentStem = stripJsonlExt(typeof ctx.getCurrentChatId === 'function' ? ctx.getCurrentChatId() : ctx.chatId || '');
  if (activeNow?.avatar !== entity.avatar || currentStem !== cleanStem) return;
  if (form.getAttribute?.('actiontype') !== 'editcharacter' || avatarPole.value !== entity.avatar) return;
  chatPole.value = cleanStem;
  try {
    const evt = typeof CustomEvent === 'function' ? new CustomEvent('newChat') : { type: 'newChat' };
    await core.createOrEditCharacter(evt);
  } catch {
    // 已成功切入目标存档，静默忽略默认指针持久化异常
  }
}

/**
 * 切到指定角色的某个历史存档，或直接为该角色/群聊新开一条空白存档。
 * 针对 TauriTavern (TT) 与大体积分支存档（如搭配 MVU 脚本）：
 * 1. 跨角色切指定存档时先 unshallow 并预置目标 chat，同时透传 chatFile 一步直达目标档，避免白白先拉起旧默认档触发写盘；
 * 2. 若宿主退化到两步切换或遇原生 1 秒保存锁超时（Timed out waiting for condition to be true），自动耐心等待保存结束并退避重试。
 */
export async function openLibraryEntityChat(
  ctx,
  entity,
  {
    chatStem = '',
    startNew = false,
    doc = globalThis.document,
    coreModule = null,
    groupModule = null,
    saveWaitMs = STM_CHAT_SAVE_WAIT_MS,
    savePollMs = STM_CHAT_SAVE_POLL_MS,
    retryDelays = STM_CHAT_SWITCH_RETRY_DELAYS_MS,
  } = {},
) {
  if (!ctx || !entity) {
    throw new Error('未指定目标角色或群聊');
  }

  const activeGroupId =
    ctx.groupId !== undefined && ctx.groupId !== null && String(ctx.groupId).trim() !== ''
      ? String(ctx.groupId)
      : '';
  const resolveCore = async () => coreModule || (await primeHostCoreModule({ doc }));
  const waitOpts = { timeoutMs: saveWaitMs, pollMs: savePollMs, retryDelays };
  let resolvedCore = coreModule || null;
  const ensureCore = async () => {
    if (!resolvedCore) {
      resolvedCore = await resolveCore().catch(() => null);
    }
    return resolvedCore;
  };
  const preCheckCore = coreModule || (await ensureCore());
  if (preCheckCore?.isChatSaving && !(await waitForHostSaveIdle(preCheckCore, saveWaitMs, savePollMs))) {
    throw new Error('酒馆正在保存存档，请稍后再切换');
  }

  if (entity.kind === 'group') {
    const targetGid = String(entity.groupId || '');
    const isAlreadyActive = activeGroupId === targetGid;
    let grpMod = groupModule;
    if (!isAlreadyActive || (!startNew && !ctx.openGroupChat)) {
      const base = doc?.baseURI || globalThis.location?.href;
      if (!grpMod && base) {
        try {
          grpMod = await import(new URL('scripts/group-chats.js', base).href);
        } catch {
          grpMod = null;
        }
      }
    }
    if (!isAlreadyActive) {
      if (typeof grpMod?.openGroupById === 'function') {
        await grpMod.openGroupById(targetGid);
      } else if (typeof ctx.openGroupById === 'function') {
        await ctx.openGroupById(targetGid);
      } else {
        throw new Error('未找到群聊打开接口');
      }
    }
    if (startNew) {
      const core = await ensureCore();
      const activeGroupNow = (Array.isArray(ctx.groups) ? ctx.groups : []).find(
        g => g && String(g.id) === targetGid,
      );
      const beforeGroupStem = stripJsonlExt(activeGroupNow?.chat_id || '');
      const createdStem = await runHostNewChatWithRetry(ctx, core, entity, {
        beforeChatId: beforeGroupStem,
        ...waitOpts,
      });
      return { ok: true, startNew: true, chatStem: createdStem };
    }
    const cleanStem = stripJsonlExt(chatStem);
    if (cleanStem) {
      const core = await ensureCore();
      const activeGroup = (Array.isArray(ctx.groups) ? ctx.groups : []).find(
        g => g && String(g.id) === targetGid,
      );
      const exactGroupChat =
        activeGroup?.chats?.find(name => stripJsonlExt(name) === cleanStem) || cleanStem;
      const loadedGroupStem = stripJsonlExt(activeGroup?.chat_id || '');
      if (loadedGroupStem !== cleanStem) {
        if (typeof ctx.openGroupChat === 'function') {
          await runHostChatOpenWithRetry(() => ctx.openGroupChat(targetGid, exactGroupChat), core, waitOpts);
        } else if (typeof grpMod?.openGroupChat === 'function') {
          await runHostChatOpenWithRetry(() => grpMod.openGroupChat(targetGid, exactGroupChat), core, waitOpts);
        } else {
          throw new Error('当前酒馆未提供群聊存档切换接口');
        }
      }
    }
    return { ok: true, startNew: false, chatStem: cleanStem };
  }

  const activeChar =
    !activeGroupId && ctx.characterId !== undefined && ctx.characterId !== null
      ? ctx.characters?.[ctx.characterId]
      : null;
  const isAlreadyActive = Boolean(activeChar && activeChar.avatar === entity.avatar);
  const cleanStem = startNew ? '' : stripJsonlExt(chatStem);

  let pretargeted = false;
  let pretargetedChar = null;
  let prevChat;
  const preCharCandidate = Array.isArray(ctx.characters)
    ? ctx.characters.find(c => c && c.avatar === entity.avatar) || ctx.characters[entity.chid]
    : null;
  const preConfirmedZeroHistory = Boolean(
    !isAlreadyActive &&
      startNew &&
      preCharCandidate &&
      preCharCandidate.chat_size === 0 &&
      !parseCharacterAddedAt(preCharCandidate.date_last_chat),
  );

  if (!isAlreadyActive) {
    if (typeof ctx.selectCharacterById !== 'function') {
      throw new Error('当前酒馆未提供角色选择接口');
    }
    let targetChid = entity.chid;
    if (cleanStem) {
      const core = await ensureCore();
      if (typeof core?.unshallowCharacter === 'function') {
        try {
          await core.unshallowCharacter(targetChid);
        } catch {}
      }
      const list = Array.isArray(ctx.characters) ? ctx.characters : [];
      const freshIdx = list.findIndex(c => c && c.avatar === entity.avatar);
      if (freshIdx >= 0) targetChid = freshIdx;
      const charObj = list[targetChid];
      if (charObj && stripJsonlExt(charObj.chat) !== cleanStem) {
        prevChat = charObj.chat;
        pretargetedChar = charObj;
        charObj.chat = cleanStem;
        pretargeted = true;
      }
    }
    try {
      const selectOpts = cleanStem ? { switchMenu: false, chatFile: cleanStem } : { switchMenu: false };
      await ctx.selectCharacterById(targetChid, selectOpts);
    } catch (error) {
      if (pretargeted && pretargetedChar) {
        pretargetedChar.chat = prevChat;
      }
      throw error;
    }
    if (Array.isArray(ctx.characters)) {
      const selectedNow =
        ctx.characterId !== undefined && ctx.characterId !== null && !ctx.groupId
          ? ctx.characters[ctx.characterId]
          : null;
      if (selectedNow?.avatar !== entity.avatar) {
        if (pretargeted && pretargetedChar) {
          pretargetedChar.chat = prevChat;
        }
        throw new Error('酒馆正在保存或生成，请稍后再切换');
      }
    }
  }

  if (startNew) {
    if (
      preConfirmedZeroHistory &&
      Array.isArray(ctx.chat) &&
      ctx.chat.length === 1 &&
      !ctx.chat[0]?.is_user
    ) {
      const freshStem = stripJsonlExt(
        typeof ctx.getCurrentChatId === 'function' ? ctx.getCurrentChatId() : ctx.chatId || '',
      );
      return { ok: true, startNew: true, reusedFreshChat: true, chatStem: freshStem };
    }
    const core = await ensureCore();
    const beforeCharStem = stripJsonlExt(
      typeof ctx.getCurrentChatId === 'function' ? ctx.getCurrentChatId() : ctx.chatId || '',
    );
    const createdStem = await runHostNewChatWithRetry(ctx, core, entity, {
      beforeChatId: beforeCharStem,
      ...waitOpts,
    });
    return { ok: true, startNew: true, chatStem: createdStem };
  }

  if (cleanStem) {
    const core = await ensureCore();
    const loadedStem = stripJsonlExt(
      typeof ctx.getCurrentChatId === 'function' ? ctx.getCurrentChatId() : ctx.chatId || '',
    );
    if (loadedStem === cleanStem) {
      if (!isAlreadyActive && pretargeted) {
        await persistCharacterChatSelection(ctx, entity, cleanStem, core, {
          doc,
          timeoutMs: saveWaitMs,
          pollMs: savePollMs,
        });
      }
    } else if (typeof ctx.openCharacterChat === 'function') {
      await runHostChatOpenWithRetry(() => ctx.openCharacterChat(cleanStem), core, waitOpts);
    } else if (typeof core?.openCharacterChat === 'function') {
      await runHostChatOpenWithRetry(() => core.openCharacterChat(cleanStem), core, waitOpts);
    } else {
      throw new Error('当前酒馆未提供角色存档切换接口');
    }
  }

  return { ok: true, startNew: false, chatStem: cleanStem };
}

/**
 * 检查一组待删角色卡所绑定的主世界书中，哪些是「仅由这批待删角色卡独用」的安全可删世界书：
 * - 只要被任何保留下来的角色卡主书、角色附加书（charLore）或全局启用（selected_world_info）引用，
 *   一律归入 `sharedBooks` 保护不删；
 * - 只有确认无其他任何复用且真实存在于世界书库的书，才归入 `exclusiveBooks`。
 */
export function inspectExclusiveCharacterWorldBooks(
  ctx,
  entities = [],
  { worldInfoModule = null, doc = globalThis.document } = {},
) {
  const list = Array.isArray(entities) ? entities : entities ? [entities] : [];
  const allChars = Array.isArray(ctx?.characters) ? ctx.characters : [];
  const targetAvatarSet = new Set();
  const targetStemSet = new Set();

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    if (item.kind && item.kind !== 'char') continue;
    const av = String(item.avatar || '').trim();
    if (!av) continue;
    targetAvatarSet.add(av);
    targetStemSet.add(av.replace(/\.[^/.]+$/, ''));
  }

  if (targetAvatarSet.size === 0) {
    return { exclusiveBooks: [], sharedBooks: [] };
  }

  const candidateBooks = [];
  const seenCandidates = new Set();
  for (const ch of allChars) {
    if (!ch || !targetAvatarSet.has(String(ch.avatar || '').trim())) continue;
    const w = String(ch?.data?.extensions?.world || '').trim();
    if (w && !seenCandidates.has(w)) {
      seenCandidates.add(w);
      candidateBooks.push(w);
    }
  }
  if (candidateBooks.length === 0) {
    return { exclusiveBooks: [], sharedBooks: [] };
  }

  const act = resolveWorldInfoActivationState({
    getContext: () => ctx,
    worldInfoModule,
    doc,
  });
  const knownSet = act.worldNames.length > 0 ? new Set(act.worldNames) : null;
  const globalSet = new Set(act.globalBooks);

  const survivingPrimarySet = new Set();
  for (const ch of allChars) {
    if (!ch) continue;
    const av = String(ch.avatar || '').trim();
    if (targetAvatarSet.has(av)) continue;
    const w = String(ch?.data?.extensions?.world || '').trim();
    if (w) survivingPrimarySet.add(w);
  }

  const rawCharLore =
    (Array.isArray(worldInfoModule?.world_info?.charLore) && worldInfoModule.world_info.charLore) ||
    (Array.isArray(ctx?.worldInfo?.charLore) && ctx.worldInfo.charLore) ||
    [];
  const survivingExtraSet = new Set();
  for (const entry of rawCharLore) {
    if (!entry || typeof entry.name !== 'string') continue;
    const entryName = entry.name.trim();
    if (!entryName || targetAvatarSet.has(entryName) || targetStemSet.has(entryName)) continue;
    for (const extra of Array.isArray(entry.extraBooks) ? entry.extraBooks : []) {
      const clean = String(extra || '').trim();
      if (clean) survivingExtraSet.add(clean);
    }
  }

  const exclusiveBooks = [];
  const sharedBooks = [];
  for (const book of candidateBooks) {
    if (knownSet && !knownSet.has(book)) continue;
    if (survivingPrimarySet.has(book) || survivingExtraSet.has(book) || globalSet.has(book)) {
      sharedBooks.push(book);
    } else {
      exclusiveBooks.push(book);
    }
  }

  return { exclusiveBooks, sharedBooks };
}

/**
 * 清理酒馆原生隐藏编辑表单中残留的已删除角色引用（#character_world / #avatar_url_pole）：
 * 防止后续删除该角色专属世界书（或第三方 CHARACTER_DELETED 监听脚本调用原生 deleteWorldInfo）时，
 * 触发酒馆原生 world-info.js 里的 saveCharacterDebounced() → POST /api/characters/edit，
 * 因旧 PNG 已不存在而由服务端套用默认紫色问号图 (ai4.png) 把已删角色卡“复活”写回硬盘。
 */
function clearStaleHostCharacterFormAfterDelete(doc, avatars = [], worldNames = []) {
  if (!doc || typeof doc.getElementById !== 'function') return;
  const avatarSet = new Set(
    (Array.isArray(avatars) ? avatars : [avatars]).map(v => String(v || '').trim()).filter(Boolean),
  );
  const worldSet = new Set(
    (Array.isArray(worldNames) ? worldNames : [worldNames]).map(v => String(v || '').trim()).filter(Boolean),
  );

  const avatarEl = doc.getElementById('avatar_url_pole');
  const worldEl = doc.getElementById('character_world');
  const curAvatar = String(avatarEl?.value || '').trim();
  const curWorld = String(worldEl?.value || '').trim();
  const matchedAvatar = curAvatar && avatarSet.has(curAvatar);
  const matchedWorld = curWorld && worldSet.has(curWorld);

  if (worldEl && (matchedAvatar || matchedWorld)) {
    // 静默清空 DOM 值，绝不触发 change 事件或 saveCharacterDebounced
    worldEl.value = '';
  }
  if (avatarEl && matchedAvatar) {
    avatarEl.value = '';
  }
}

async function deleteExclusiveWorldBooksAfterCharDelete(
  ctx,
  bookNames = [],
  { worldInfoModule = null, fetchImpl = globalThis.fetch, doc = globalThis.document, store = null } = {},
) {
  const uniqueNames = [...new Set((Array.isArray(bookNames) ? bookNames : []).map(n => String(n || '').trim()).filter(Boolean))];
  if (uniqueNames.length === 0) return [];

  clearStaleHostCharacterFormAfterDelete(doc, [], uniqueNames);

  const wiMod = worldInfoModule || (await primeHostWorldInfoModule({ doc }).catch(() => null));
  const remaining = Array.isArray(wiMod?.world_names)
    ? uniqueNames.filter(n => wiMod.world_names.includes(n))
    : uniqueNames;

  let deletedNames = uniqueNames.filter(n => !remaining.includes(n));
  if (remaining.length > 0) {
    try {
      const res = await deleteHostWorldBooks(remaining, {
        getContext: () => ctx,
        worldInfoModule: wiMod,
        fetchImpl,
        doc,
        // 删卡连带清理专属世界书时优先直调 /api/worldinfo/delete，避开酒馆原生 deleteWorldInfo() 触发 saveCharacterDebounced() 招魂重写已删角色卡
        preferDirectApi: true,
      });
      if (Array.isArray(res?.deleted)) {
        deletedNames = [...new Set([...deletedNames, ...res.deleted])];
      }
    } catch {
      // ignore world delete error after character deletion
    }
  }

  if (deletedNames.length > 0 && store?.get?.()?.worldStudio) {
    store.update(
      {
        worldStudio: cleanupDeletedWorldBookFavorites(store.get().worldStudio, deletedNames),
      },
      { silent: true },
    );
  }
  return deletedNames;
}

/**
 * 安全删除角色卡：
 * - 若删除的是当前正在聊的角色：优先走酒馆原生 `deleteCharacter`，安全收尾退出对话并刷新列表；
 * - 若删除的是其他非活跃角色：直调 `/api/characters/delete` + `ctx.getCharacters()`，绝不打断你当前正在进行的聊天；
 * - 默认 `deleteChats = false`、`deleteWorld = false` 保留聊天存档与世界书防手滑；
 * - 若显式传 `deleteWorld = true`，仅删除经安全核验、未被其他角色或全局复用的专属主世界书。
 */
export async function deleteLibraryCharacterCard(
  ctx,
  entity,
  {
    deleteChats = false,
    deleteWorld = false,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    coreModule = null,
    worldInfoModule = null,
    store = null,
  } = {},
) {
  if (!ctx || !entity || entity.kind !== 'char' || !entity.avatar) {
    throw new Error('当前仅支持在卡库中删除单人角色卡');
  }

  const avatar = String(entity.avatar).trim();
  const activeGroupId =
    ctx.groupId !== undefined && ctx.groupId !== null && String(ctx.groupId).trim() !== ''
      ? String(ctx.groupId)
      : '';
  const activeChar =
    !activeGroupId && ctx.characterId !== undefined && ctx.characterId !== null
      ? ctx.characters?.[ctx.characterId]
      : null;
  const isActiveChar = Boolean(activeChar && activeChar.avatar === avatar);
  const removeChatsFlag = Boolean(deleteChats);
  const removeWorldFlag = Boolean(deleteWorld);

  const resolvedChidPre = Array.isArray(ctx.characters)
    ? ctx.characters.findIndex(c => c && c.avatar === avatar)
    : -1;
  if (resolvedChidPre >= 0 && ctx.characters[resolvedChidPre]?.shallow) {
    try {
      const core = coreModule || (await primeHostCoreModule({ doc }));
      if (typeof core?.unshallowCharacter === 'function') {
        await core.unshallowCharacter(resolvedChidPre);
      }
    } catch {
      // ignore unshallow errors in offline/mock environments
    }
  }

  const wiMod = removeWorldFlag
    ? worldInfoModule || (await primeHostWorldInfoModule({ doc }).catch(() => null))
    : worldInfoModule;
  const preWorldDiag = removeWorldFlag
    ? inspectExclusiveCharacterWorldBooks(ctx, [{ kind: 'char', avatar }], {
        worldInfoModule: wiMod,
        doc,
      })
    : { exclusiveBooks: [], sharedBooks: [] };

  let deletedByNative = false;
  if (isActiveChar) {
    const core = coreModule || (await primeHostCoreModule({ doc }));
    if (typeof core?.deleteCharacter === 'function') {
      const ok = await core.deleteCharacter(avatar, { deleteChats: removeChatsFlag });
      if (ok === false) {
        return { ok: false, cancelled: true, deletedKey: entity.key, deletedWorlds: [] };
      }
      deletedByNative = true;
      clearStaleHostCharacterFormAfterDelete(doc, [avatar], preWorldDiag.exclusiveBooks);
    }
  }

  if (!deletedByNative) {
    if (typeof fetchImpl !== 'function') {
      throw new Error('当前环境缺少网络请求接口，无法删除角色卡');
    }
    const resolvedChid = Array.isArray(ctx.characters)
      ? ctx.characters.findIndex(c => c && c.avatar === avatar)
      : -1;
    const effectiveChid = resolvedChid >= 0 ? resolvedChid : entity.chid;
    const deletedCharSnapshot =
      (resolvedChid >= 0 ? ctx.characters?.[resolvedChid] : ctx.characters?.[entity.chid]) || {
        avatar,
        name: entity.name,
      };
    const resp = await fetchImpl('/api/characters/delete', {
      method: 'POST',
      headers: buildJsonHeaders(ctx),
      body: JSON.stringify({
        avatar_url: avatar,
        delete_chats: removeChatsFlag,
      }),
    });
    if (!resp?.ok) {
      throw new Error(`删除角色卡失败（HTTP ${resp?.status || '未知'}）`);
    }

    clearStaleHostCharacterFormAfterDelete(
      doc,
      [avatar],
      [
        ...preWorldDiag.exclusiveBooks,
        String(deletedCharSnapshot?.data?.extensions?.world || '').trim(),
      ],
    );

    if (ctx.tagMap && typeof ctx.tagMap === 'object' && avatar in ctx.tagMap) {
      delete ctx.tagMap[avatar];
    }

    const evtTypes = ctx.eventTypes || ctx.event_types;
    if (evtTypes?.CHARACTER_DELETED && typeof ctx.eventSource?.emit === 'function') {
      try {
        await ctx.eventSource.emit(evtTypes.CHARACTER_DELETED, {
          id: effectiveChid,
          character: deletedCharSnapshot,
        });
      } catch {
        // ignore
      }
    }

    if (typeof ctx.getCharacters === 'function') {
      await ctx.getCharacters();
    } else if (Array.isArray(ctx.characters)) {
      const idx = ctx.characters.findIndex(c => c && c.avatar === avatar);
      if (idx >= 0) ctx.characters.splice(idx, 1);
    }
  }

  let deletedWorlds = [];
  if (removeWorldFlag && preWorldDiag.exclusiveBooks.length > 0) {
    deletedWorlds = await deleteExclusiveWorldBooksAfterCharDelete(ctx, preWorldDiag.exclusiveBooks, {
      worldInfoModule: wiMod,
      fetchImpl,
      doc,
      store,
    });
  }

  // 同步清理共享书架配置里的残留收藏、置顶与文件夹归类引用
  const raw = ensureSharedBookshelfSettings(ctx);
  if (raw) {
    delete raw.favorites[entity.key];
    raw.pinned = raw.pinned.filter(k => k !== entity.key);
    delete raw.organizer.assignments[entity.key];
    persistSharedBookshelf(ctx, { reason: 'character-deleted', entityKey: entity.key });
  } else {
    ctx?.saveSettingsDebounced?.();
  }

  return {
    ok: true,
    cancelled: false,
    deletedKey: entity.key,
    deletedAvatar: avatar,
    deleteChats: removeChatsFlag,
    deletedWorlds,
    wasActive: isActiveChar,
  };
}

/**
 * 批量安全删除多张角色卡：
 * - 自动过滤并跳过群聊项，按 avatar 去重；
 * - 所有非活跃角色卡直调 `/api/characters/delete` 顺序删完，若选中了当前正在聊的角色卡则放最后走原生 `deleteCharacter` 安全收尾；
 * - 全部删完后仅触发一次 `ctx.getCharacters()` 与一次共享书架设置落盘，速度极快且绝不触发反复白屏重载；
 * - 默认 `deleteChats = false`、`deleteWorlds = false`；勾选 `deleteWorlds = true` 时仅清理成功删除卡独享的主世界书，绝不误伤保留卡或全局世界书。
 */
export async function batchDeleteLibraryCharacterCards(
  ctx,
  entities = [],
  {
    deleteChats = false,
    deleteWorlds = false,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    coreModule = null,
    worldInfoModule = null,
    store = null,
    onProgress = null,
  } = {},
) {
  if (!ctx || !Array.isArray(entities) || entities.length === 0) {
    return {
      ok: false,
      deletedCount: 0,
      deletedKeys: [],
      deletedAvatars: [],
      deletedWorlds: [],
      failed: [],
      skippedGroupCount: 0,
      wasActiveDeleted: false,
    };
  }

  const seenAvatars = new Set();
  const validTargets = [];
  let skippedGroupCount = 0;

  for (const ent of entities) {
    if (!ent || typeof ent !== 'object') continue;
    if (ent.kind !== 'char' || !ent.avatar) {
      if (ent.kind === 'group') skippedGroupCount += 1;
      continue;
    }
    const avatar = String(ent.avatar).trim();
    if (!avatar || seenAvatars.has(avatar)) continue;
    seenAvatars.add(avatar);
    validTargets.push({ ...ent, avatar });
  }

  if (validTargets.length === 0) {
    return {
      ok: false,
      deletedCount: 0,
      deletedKeys: [],
      deletedAvatars: [],
      deletedWorlds: [],
      failed: [],
      skippedGroupCount,
      wasActiveDeleted: false,
    };
  }

  const activeGroupId =
    ctx.groupId !== undefined && ctx.groupId !== null && String(ctx.groupId).trim() !== ''
      ? String(ctx.groupId)
      : '';
  const activeChar =
    !activeGroupId && ctx.characterId !== undefined && ctx.characterId !== null
      ? ctx.characters?.[ctx.characterId]
      : null;
  const activeAvatar = activeChar?.avatar ? String(activeChar.avatar).trim() : '';

  const inactiveTargets = [];
  let activeTarget = null;
  for (const ent of validTargets) {
    if (activeAvatar && ent.avatar === activeAvatar) {
      activeTarget = ent;
    } else {
      inactiveTargets.push(ent);
    }
  }

  const removeChatsFlag = Boolean(deleteChats);
  const removeWorldsFlag = Boolean(deleteWorlds);
  const total = inactiveTargets.length + (activeTarget ? 1 : 0);
  const deletedKeys = [];
  const deletedAvatars = [];
  const failed = [];
  let wasActiveDeleted = false;
  const evtTypes = ctx.eventTypes || ctx.event_types;
  const charSnapshotsBeforeDelete = Array.isArray(ctx.characters)
    ? ctx.characters.map(c => (c ? { avatar: c.avatar, data: { extensions: { world: c?.data?.extensions?.world || '' } } } : null))
    : [];

  let cachedCoreForBatch = coreModule || null;
  const deleteViaApi = async ent => {
    if (typeof fetchImpl !== 'function') {
      throw new Error('当前环境缺少网络请求接口，无法删除角色卡');
    }
    const resolvedChid = Array.isArray(ctx.characters)
      ? ctx.characters.findIndex(c => c && c.avatar === ent.avatar)
      : -1;
    if (resolvedChid >= 0 && ctx.characters[resolvedChid]?.shallow) {
      try {
        if (!cachedCoreForBatch) {
          cachedCoreForBatch = await primeHostCoreModule({ doc });
        }
        if (typeof cachedCoreForBatch?.unshallowCharacter === 'function') {
          await cachedCoreForBatch.unshallowCharacter(resolvedChid);
        }
      } catch {
        // ignore unshallow errors in offline/mock environments
      }
    }
    const matchedChar =
      resolvedChid >= 0
        ? ctx.characters[resolvedChid]
        : Array.isArray(ctx.characters)
          ? ctx.characters.find(c => c && c.avatar === ent.avatar)
          : null;
    if (matchedChar && resolvedChid >= 0 && charSnapshotsBeforeDelete[resolvedChid]) {
      charSnapshotsBeforeDelete[resolvedChid].data.extensions.world =
        matchedChar?.data?.extensions?.world || '';
    }
    const resp = await fetchImpl('/api/characters/delete', {
      method: 'POST',
      headers: buildJsonHeaders(ctx),
      body: JSON.stringify({
        avatar_url: ent.avatar,
        delete_chats: removeChatsFlag,
      }),
    });
    if (!resp?.ok) {
      throw new Error(`HTTP ${resp?.status || '未知'}`);
    }
    clearStaleHostCharacterFormAfterDelete(
      doc,
      [ent.avatar],
      [String(matchedChar?.data?.extensions?.world || '').trim()],
    );
    if (ctx.tagMap && typeof ctx.tagMap === 'object' && ent.avatar in ctx.tagMap) {
      delete ctx.tagMap[ent.avatar];
    }
    if (evtTypes?.CHARACTER_DELETED && typeof ctx.eventSource?.emit === 'function') {
      try {
        await ctx.eventSource.emit(evtTypes.CHARACTER_DELETED, {
          id: resolvedChid >= 0 ? resolvedChid : ent.chid,
          character: matchedChar || { avatar: ent.avatar, name: ent.name },
        });
      } catch {
        // ignore
      }
    }
  };

  for (const ent of inactiveTargets) {
    onProgress?.({
      done: deletedKeys.length + failed.length,
      total,
      currentName: ent.name || ent.avatar,
    });
    try {
      await deleteViaApi(ent);
      deletedKeys.push(ent.key);
      deletedAvatars.push(ent.avatar);
    } catch (err) {
      failed.push({
        key: ent.key,
        name: ent.name || ent.avatar,
        avatar: ent.avatar,
        error: err?.message || '删除失败',
      });
    }
  }

  if (activeTarget) {
    onProgress?.({
      done: deletedKeys.length + failed.length,
      total,
      currentName: activeTarget.name || activeTarget.avatar,
    });
    try {
      let deletedByNative = false;
      const core = coreModule || (await primeHostCoreModule({ doc }));
      if (typeof core?.deleteCharacter === 'function') {
        const ok = await core.deleteCharacter(activeTarget.avatar, {
          deleteChats: removeChatsFlag,
        });
        if (ok === false) {
          failed.push({
            key: activeTarget.key,
            name: activeTarget.name || activeTarget.avatar,
            avatar: activeTarget.avatar,
            cancelled: true,
            error: '当前有正在保存的聊天，未删除活跃角色卡',
          });
        } else {
          deletedByNative = true;
          clearStaleHostCharacterFormAfterDelete(doc, [activeTarget.avatar]);
        }
      }
      if (!deletedByNative && !failed.some(f => f.key === activeTarget.key)) {
        await deleteViaApi(activeTarget);
      }
      if (!failed.some(f => f.key === activeTarget.key)) {
        deletedKeys.push(activeTarget.key);
        deletedAvatars.push(activeTarget.avatar);
        wasActiveDeleted = true;
      }
    } catch (err) {
      failed.push({
        key: activeTarget.key,
        name: activeTarget.name || activeTarget.avatar,
        avatar: activeTarget.avatar,
        error: err?.message || '删除失败',
      });
    }
  }

  let deletedWorlds = [];
  if (removeWorldsFlag && deletedAvatars.length > 0) {
    const wiMod = worldInfoModule || (await primeHostWorldInfoModule({ doc }).catch(() => null));
    // 用删前完整角色快照（含未删成功或未选中的保留卡）核验哪些主世界书仅被「本次成功删掉的卡」独用
    const snapshotCtx = {
      ...ctx,
      characters: charSnapshotsBeforeDelete,
    };
    const diag = inspectExclusiveCharacterWorldBooks(
      snapshotCtx,
      deletedAvatars.map(av => ({ kind: 'char', avatar: av })),
      { worldInfoModule: wiMod, doc },
    );
    if (diag.exclusiveBooks.length > 0) {
      deletedWorlds = await deleteExclusiveWorldBooksAfterCharDelete(ctx, diag.exclusiveBooks, {
        worldInfoModule: wiMod,
        fetchImpl,
        doc,
        store,
      });
    }
  }

  // 全部删完仅统一刷新一次角色列表（若最后刚走过原生 deleteCharacter，则原生已刷新，无需重复拉取）
  if (deletedAvatars.length > 0 && !wasActiveDeleted) {
    if (typeof ctx.getCharacters === 'function') {
      try {
        await ctx.getCharacters();
      } catch {
        const deletedSet = new Set(deletedAvatars);
        if (Array.isArray(ctx.characters)) {
          for (let i = ctx.characters.length - 1; i >= 0; i -= 1) {
            if (ctx.characters[i] && deletedSet.has(ctx.characters[i].avatar)) {
              ctx.characters.splice(i, 1);
            }
          }
        }
      }
    } else if (Array.isArray(ctx.characters)) {
      const deletedSet = new Set(deletedAvatars);
      for (let i = ctx.characters.length - 1; i >= 0; i -= 1) {
        if (ctx.characters[i] && deletedSet.has(ctx.characters[i].avatar)) {
          ctx.characters.splice(i, 1);
        }
      }
    }
  }

  // 单次清理共享书架中的残留收藏、置顶与文件夹归类引用
  if (deletedKeys.length > 0) {
    const raw = ensureSharedBookshelfSettings(ctx);
    if (raw) {
      const deletedKeySet = new Set(deletedKeys);
      for (const k of deletedKeys) {
        delete raw.favorites[k];
        delete raw.organizer.assignments[k];
      }
      raw.pinned = raw.pinned.filter(k => !deletedKeySet.has(k));
      persistSharedBookshelf(ctx, { reason: 'batch-character-deleted', deletedKeys });
    } else {
      ctx?.saveSettingsDebounced?.();
    }
  }

  onProgress?.({ done: total, total, currentName: '' });

  return {
    ok: deletedKeys.length > 0,
    deletedCount: deletedKeys.length,
    deletedKeys,
    deletedAvatars,
    deletedWorlds,
    failed,
    skippedGroupCount,
    wasActiveDeleted,
  };
}
