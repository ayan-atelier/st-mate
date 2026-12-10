/**
 * SillyTavern 伴侣 (st-mate) · 存档管理后端逻辑与酒馆官方接口桥接
 *
 * 职责：
 * 1. 读取当前角色/群聊的全部存档（POST /api/chats/search）与跨角色全部最近存档（POST /api/chats/recent）；
 * 2. 管理无损本地元数据（置顶 pins、自定义显示名 alias、支线标签 tag、剧情备注 note），绝不破坏原 .jsonl 文件名或第三方脚本绑定；
 * 3. 安全封装官方磁盘重命名（/api/chats/rename）、JSONL 导出（/api/chats/export + saveExportBlob）与删除（/api/chats/delete & /api/chats/group/delete）。
 */

import { saveExportBlob } from '../core/file-saver.js?v=0.9.101';
import { normalizeChatArchive } from '../core/schema.js?v=0.9.101';

export function normalizeChatStem(rawFile) {
  return String(rawFile || '')
    .trim()
    .replace(/\.jsonl$/i, '');
}

export function makeArchiveEntityKey(kind, avatarOrGroupId) {
  const clean = String(avatarOrGroupId || '').trim();
  if (!clean) return '';
  return kind === 'group' ? `group:${clean}` : `char:${clean}`;
}

export function makeArchiveSaveKey(entityKey, chatFileOrStem) {
  const eKey = String(entityKey || '').trim();
  const stem = normalizeChatStem(chatFileOrStem);
  if (!eKey || !stem) return '';
  return `${eKey}::${stem}`;
}

export function getActiveArchiveEntity(ctx) {
  if (!ctx) return null;
  const gid =
    ctx.groupId !== undefined && ctx.groupId !== null && String(ctx.groupId).trim() !== ''
      ? String(ctx.groupId).trim()
      : '';
  if (gid) {
    const grp = Array.isArray(ctx.groups) ? ctx.groups.find(g => String(g?.id) === gid) : null;
    return {
      kind: 'group',
      groupId: gid,
      avatar: '',
      entityKey: makeArchiveEntityKey('group', gid),
      name: String(grp?.name || '当前群聊'),
      activeStem: normalizeChatStem(grp?.chat_id || ctx.chatId || ''),
    };
  }
  const chid = ctx.characterId;
  if (chid !== undefined && chid !== null && chid !== '' && Array.isArray(ctx.characters)) {
    const idx = Number(chid);
    const ch = Number.isInteger(idx) && idx >= 0 ? ctx.characters[idx] : null;
    if (ch?.avatar) {
      return {
        kind: 'char',
        charIndex: idx,
        avatar: String(ch.avatar),
        groupId: '',
        entityKey: makeArchiveEntityKey('char', ch.avatar),
        name: String(ch.name || ch.avatar.replace(/\.png$/i, '')),
        activeStem: normalizeChatStem(ctx.chatId || ch.chat || ''),
      };
    }
  }
  return null;
}

function buildRequestHeaders(ctx) {
  const base =
    typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : {};
  return {
    ...base,
    'Content-Type': 'application/json',
  };
}

function resolveApiUrl(pathName, doc = globalThis.document) {
  const base =
    typeof doc?.baseURI === 'string' && /^https?:|^tauri:|^capacitor:/i.test(doc.baseURI)
      ? doc.baseURI
      : globalThis.location?.href || 'http://localhost/';
  return new URL(pathName.replace(/^\/+/, ''), base).href;
}

function parseTimestamp(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const s = String(raw || '').trim();
  if (!s) return 0;
  // 酒馆常用格式如 "2026-12-10 @23h 15m 40s 123ms" 或标准 ISO/时间戳
  const stMatch = s.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})\s*@?\s*(\d{1,2})h\s*(\d{1,2})m(?:\s*(\d{1,2})s)?/i,
  );
  if (stMatch) {
    const [, y, m, d, hh, mm, ss = '0'] = stMatch;
    const ms = new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss),
    ).getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : 0;
}

function cleanPreviewSnippet(raw) {
  return String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function resolveEntityMetaForItem(ctx, rawItem, fallbackEntity = null) {
  const groupId = rawItem?.group ? String(rawItem.group).trim() : '';
  const avatar = rawItem?.avatar ? String(rawItem.avatar).trim() : '';

  if (groupId) {
    const grp = Array.isArray(ctx?.groups)
      ? ctx.groups.find(g => String(g?.id) === groupId)
      : null;
    return {
      kind: 'group',
      groupId,
      avatar: '',
      charIndex: -1,
      entityKey: makeArchiveEntityKey('group', groupId),
      entityName: String(grp?.name || fallbackEntity?.name || '群聊'),
      avatarUrl: grp?.avatar_url || '',
    };
  }
  const resolvedAvatar = avatar || (fallbackEntity?.kind === 'char' ? fallbackEntity.avatar : '');
  if (resolvedAvatar) {
    const chars = Array.isArray(ctx?.characters) ? ctx.characters : [];
    const charIndex = chars.findIndex(c => String(c?.avatar || '') === resolvedAvatar);
    const ch = charIndex >= 0 ? chars[charIndex] : null;
    return {
      kind: 'char',
      groupId: '',
      avatar: resolvedAvatar,
      charIndex,
      entityKey: makeArchiveEntityKey('char', resolvedAvatar),
      entityName: String(ch?.name || fallbackEntity?.name || resolvedAvatar.replace(/\.png$/i, '')),
      avatarUrl: `characters/${encodeURIComponent(resolvedAvatar)}`,
    };
  }
  if (fallbackEntity) {
    return {
      kind: fallbackEntity.kind,
      groupId: fallbackEntity.groupId || '',
      avatar: fallbackEntity.avatar || '',
      charIndex: fallbackEntity.charIndex ?? -1,
      entityKey: fallbackEntity.entityKey,
      entityName: fallbackEntity.name,
      avatarUrl:
        fallbackEntity.kind === 'char' && fallbackEntity.avatar
          ? `characters/${encodeURIComponent(fallbackEntity.avatar)}`
          : '',
    };
  }
  return null;
}

function hydrateSaveRecord(rawItem, { ctx, archiveCfg, activeEntity, fallbackEntity }) {
  const fileName = String(rawItem?.file_name || rawItem?.fileName || '').trim();
  const chatStem = normalizeChatStem(fileName);
  if (!chatStem) return null;
  const ent = resolveEntityMetaForItem(ctx, rawItem, fallbackEntity);
  if (!ent) return null;

  const saveKey = makeArchiveSaveKey(ent.entityKey, chatStem);
  const pinIdx = archiveCfg.pins.indexOf(saveKey);
  const meta = archiveCfg.meta[saveKey] || { alias: '', note: '', tag: '' };
  const isActive = Boolean(
    activeEntity &&
      activeEntity.entityKey === ent.entityKey &&
      activeEntity.activeStem &&
      activeEntity.activeStem === chatStem,
  );
  const messageCount = Math.max(
    0,
    Number(rawItem?.chat_items ?? rawItem?.message_count ?? rawItem?.mes_count ?? 0) || 0,
  );
  const lastMesRaw = String(rawItem?.last_mes || rawItem?.date || '').trim();
  const lastMesTs = parseTimestamp(lastMesRaw) || Number(rawItem?.mtime || 0) || 0;

  return {
    saveKey,
    fileName: fileName.endsWith('.jsonl') ? fileName : `${chatStem}.jsonl`,
    chatStem,
    entityKey: ent.entityKey,
    entityName: ent.entityName,
    kind: ent.kind,
    avatar: ent.avatar,
    avatarUrl: ent.avatarUrl,
    groupId: ent.groupId,
    charIndex: ent.charIndex,
    messageCount,
    fileSize: String(rawItem?.file_size || '').trim(),
    lastMesText: lastMesRaw,
    lastMesTs,
    preview: cleanPreviewSnippet(rawItem?.mes || rawItem?.preview || ''),
    isActive,
    isPinned: pinIdx >= 0,
    pinOrder: pinIdx,
    alias: meta.alias || '',
    note: meta.note || '',
    tag: meta.tag || '',
    displayTitle: meta.alias || chatStem,
  };
}

export async function fetchCurrentEntitySaves({
  getContext,
  store,
  fetcher = globalThis.fetch,
  doc = globalThis.document,
} = {}) {
  const ctx = getContext?.();
  const activeEntity = getActiveArchiveEntity(ctx);
  if (!activeEntity || typeof fetcher !== 'function') {
    return { entity: activeEntity, saves: [] };
  }
  const archiveCfg = normalizeChatArchive(store?.get?.()?.chatArchive);
  const payload =
    activeEntity.kind === 'group'
      ? { group_id: activeEntity.groupId, query: '' }
      : { avatar_url: activeEntity.avatar, query: '' };

  const resp = await fetcher(resolveApiUrl('api/chats/search', doc), {
    method: 'POST',
    headers: buildRequestHeaders(ctx),
    body: JSON.stringify(payload),
  });
  if (!resp?.ok) {
    throw new Error(`读取存档列表失败 (${resp?.status || 'network'})`);
  }
  const rawList = await resp.json();
  const items = Array.isArray(rawList) ? rawList : Object.values(rawList || {});
  const saves = [];
  for (const raw of items) {
    const rec = hydrateSaveRecord(raw, {
      ctx,
      archiveCfg,
      activeEntity,
      fallbackEntity: activeEntity,
    });
    if (rec) saves.push(rec);
  }
  return { entity: activeEntity, saves };
}

export async function fetchAllRecentSaves({
  getContext,
  store,
  fetcher = globalThis.fetch,
  doc = globalThis.document,
  max = 120,
} = {}) {
  const ctx = getContext?.();
  if (!ctx || typeof fetcher !== 'function') {
    return [];
  }
  const activeEntity = getActiveArchiveEntity(ctx);
  const archiveCfg = normalizeChatArchive(store?.get?.()?.chatArchive);

  const resp = await fetcher(resolveApiUrl('api/chats/recent', doc), {
    method: 'POST',
    headers: buildRequestHeaders(ctx),
    body: JSON.stringify({ max, pinned: [] }),
  });
  if (!resp?.ok) {
    throw new Error(`读取最近存档失败 (${resp?.status || 'network'})`);
  }
  const rawList = await resp.json();
  const items = Array.isArray(rawList) ? rawList : [];
  const saves = [];
  for (const raw of items) {
    const rec = hydrateSaveRecord(raw, {
      ctx,
      archiveCfg,
      activeEntity,
      fallbackEntity: null,
    });
    if (rec) saves.push(rec);
  }
  return saves;
}

export function toggleArchivePin(rawArchive, saveKey) {
  const cfg = normalizeChatArchive(rawArchive);
  const key = String(saveKey || '').trim();
  if (!key) return { ok: false, pinned: false, chatArchive: cfg };
  const exists = cfg.pins.includes(key);
  const pins = exists ? cfg.pins.filter(x => x !== key) : [key, ...cfg.pins];
  return {
    ok: true,
    pinned: !exists,
    chatArchive: normalizeChatArchive({ ...cfg, pins }),
  };
}

export function updateArchiveMeta(rawArchive, saveKey, { alias = '', note = '', tag = '' } = {}) {
  const cfg = normalizeChatArchive(rawArchive);
  const key = String(saveKey || '').trim();
  if (!key) return { ok: false, chatArchive: cfg };
  const cleanAlias = String(alias || '').trim().slice(0, 80);
  const cleanNote = String(note || '').trim().slice(0, 300);
  const cleanTag = String(tag || '').trim().slice(0, 24);
  const nextMeta = { ...cfg.meta };
  if (!cleanAlias && !cleanNote && !cleanTag) {
    delete nextMeta[key];
  } else {
    nextMeta[key] = { alias: cleanAlias, note: cleanNote, tag: cleanTag };
  }
  return {
    ok: true,
    chatArchive: normalizeChatArchive({ ...cfg, meta: nextMeta }),
  };
}

export function migrateArchiveKey(rawArchive, oldKey, newKey) {
  const cfg = normalizeChatArchive(rawArchive);
  const from = String(oldKey || '').trim();
  const to = String(newKey || '').trim();
  if (!from || !to || from === to) return cfg;
  const pins = cfg.pins.map(k => (k === from ? to : k));
  const nextMeta = { ...cfg.meta };
  if (nextMeta[from]) {
    nextMeta[to] = nextMeta[from];
    delete nextMeta[from];
  }
  return normalizeChatArchive({ ...cfg, pins, meta: nextMeta });
}

export function removeArchiveKeyMeta(rawArchive, saveKey) {
  const cfg = normalizeChatArchive(rawArchive);
  const key = String(saveKey || '').trim();
  if (!key) return cfg;
  const pins = cfg.pins.filter(k => k !== key);
  const nextMeta = { ...cfg.meta };
  delete nextMeta[key];
  return normalizeChatArchive({ ...cfg, pins, meta: nextMeta });
}

export function sortAndFilterArchiveSaves(
  saves,
  { query = '', filter = 'all', sortMode = 'recent' } = {},
) {
  const list = Array.isArray(saves) ? saves : [];
  const tokens = String(query || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const filtered = list.filter(item => {
    if (filter === 'pinned' && !item.isPinned) return false;
    if (filter === 'tagged' && !item.alias && !item.tag && !item.note) return false;
    if (tokens.length > 0) {
      const hay = `${item.displayTitle} ${item.chatStem} ${item.entityName} ${item.tag} ${item.note} ${item.preview}`.toLowerCase();
      if (!tokens.every(tok => hay.includes(tok))) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (a.isPinned && b.isPinned && a.pinOrder !== b.pinOrder) {
      return a.pinOrder - b.pinOrder;
    }
    if (sortMode === 'messages') {
      if (b.messageCount !== a.messageCount) return b.messageCount - a.messageCount;
    } else if (sortMode === 'name') {
      const cmp = String(a.displayTitle).localeCompare(String(b.displayTitle), 'zh-Hans-CN', {
        numeric: true,
        sensitivity: 'base',
      });
      if (cmp !== 0) return cmp;
    }
    return (b.lastMesTs || 0) - (a.lastMesTs || 0);
  });
  return sorted;
}

export async function renameArchiveChatFile({
  getContext,
  store,
  save,
  newStem,
  fetcher = globalThis.fetch,
  doc = globalThis.document,
} = {}) {
  const ctx = getContext?.();
  const cleanNewStem = normalizeChatStem(newStem).replace(/[\\/:*?"<>|]/g, '_').trim();
  if (!save || !cleanNewStem || cleanNewStem === save.chatStem) {
    return { ok: false, reason: 'unchanged' };
  }
  const resp = await fetcher(resolveApiUrl('api/chats/rename', doc), {
    method: 'POST',
    headers: buildRequestHeaders(ctx),
    body: JSON.stringify({
      is_group: save.kind === 'group',
      avatar_url: save.kind === 'group' ? undefined : save.avatar,
      original_file: save.fileName,
      renamed_file: `${cleanNewStem}.jsonl`,
    }),
  });
  if (!resp?.ok) {
    throw new Error('磁盘重命名失败（可能存在同名存档或文件被占用）');
  }
  const data = await resp.json().catch(() => ({}));
  if (data?.error) {
    throw new Error('磁盘重命名失败（目标名称冲突或非法）');
  }
  const finalStem = normalizeChatStem(data?.sanitizedFileName || cleanNewStem);
  const newSaveKey = makeArchiveSaveKey(save.entityKey, finalStem);

  if (store) {
    const migrated = migrateArchiveKey(store.get().chatArchive, save.saveKey, newSaveKey);
    store.update({ chatArchive: migrated });
  }

  // 若重命名的是当前角色正在打开的存档，同步刷新内存 chat 指针防止旧名写盘
  if (save.isActive && save.kind === 'char' && Number.isInteger(save.charIndex) && ctx?.characters?.[save.charIndex]) {
    ctx.characters[save.charIndex].chat = finalStem;
  }

  return { ok: true, newStem: finalStem, newSaveKey };
}

export async function exportArchiveChatFile({
  getContext,
  save,
  fetcher = globalThis.fetch,
  doc = globalThis.document,
} = {}) {
  const ctx = getContext?.();
  if (!save) return { ok: false };
  const exportName = `${(save.alias || save.chatStem).replace(/[\\/:*?"<>|]/g, '_')}.jsonl`;
  const resp = await fetcher(resolveApiUrl('api/chats/export', doc), {
    method: 'POST',
    headers: buildRequestHeaders(ctx),
    body: JSON.stringify({
      is_group: save.kind === 'group',
      avatar_url: save.kind === 'group' ? undefined : save.avatar,
      file: save.fileName,
      format: 'jsonl',
      exportfilename: exportName,
    }),
  });
  if (!resp?.ok) {
    throw new Error(`导出存档失败 (${resp?.status || 'network'})`);
  }
  const data = await resp.json();
  const raw = String(data?.result || '');
  if (!raw) {
    throw new Error('存档内容为空，无法导出');
  }
  await saveExportBlob(new Blob([raw], { type: 'application/x-ndjson;charset=utf-8' }), exportName);
  return { ok: true, fileName: exportName };
}

export async function deleteArchiveChatFile({
  getContext,
  store,
  save,
  fetcher = globalThis.fetch,
  doc = globalThis.document,
} = {}) {
  const ctx = getContext?.();
  if (!save) return { ok: false };
  if (save.isActive) {
    throw new Error('请先切到其他存档后再删除当前正在使用的存档');
  }
  const url =
    save.kind === 'group'
      ? resolveApiUrl('api/chats/group/delete', doc)
      : resolveApiUrl('api/chats/delete', doc);
  const body =
    save.kind === 'group'
      ? { id: save.chatStem }
      : { chatfile: save.fileName, avatar_url: save.avatar };

  const resp = await fetcher(url, {
    method: 'POST',
    headers: buildRequestHeaders(ctx),
    body: JSON.stringify(body),
  });
  if (!resp?.ok) {
    throw new Error(`删除存档失败 (${resp?.status || 'network'})`);
  }
  if (store) {
    const cleaned = removeArchiveKeyMeta(store.get().chatArchive, save.saveKey);
    store.update({ chatArchive: cleaned });
  }
  return { ok: true };
}
