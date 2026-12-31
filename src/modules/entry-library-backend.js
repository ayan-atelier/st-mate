/**
 * SillyTavern 伴侣 (st-mate) · 通用「条目库」后端（预设条目 × 世界书条目 双向收藏与四向混缝）
 * 核心职责：
 * 1. 统一读写 store.entryLibrary.items，按 kind ('preset' | 'world') 清晰分栏并保留出处名（预设名 / 世界书名）；
 * 2. 提供无损四向转换（预设->预设、世界书->预设、世界书->世界书、预设->世界书），自动保留 @D 深度、蓝绿灯、关键词与双递归参数；
 * 3. 提供重复检测、编辑更新、安全删除与 JSON 备份导入/导出。
 */

import { normalizeEntryLibraryItem } from '../core/schema.js?v=1.0.8';

export const ENTRY_LIBRARY_CHANGED_EVENT = 'stm:entry-library-changed';

export function createEntryLibraryId() {
  return `el_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeTextKey(str) {
  return String(str || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function readEntryLibraryItems(store) {
  const raw = store?.get?.()?.entryLibrary?.items;
  return Array.isArray(raw) ? raw : [];
}

export function getEntryLibraryCounts(store) {
  const items = readEntryLibraryItems(store);
  let presetCount = 0;
  let worldCount = 0;
  for (const item of items) {
    if (item?.kind === 'world') worldCount += 1;
    else presetCount += 1;
  }
  return {
    total: items.length,
    presetCount,
    worldCount,
  };
}

export function notifyEntryLibraryChanged(doc = globalThis.document) {
  try {
    if (doc && typeof doc.dispatchEvent === 'function') {
      const Ctor = globalThis.CustomEvent;
      if (typeof Ctor === 'function') {
        doc.dispatchEvent(new Ctor(ENTRY_LIBRARY_CHANGED_EVENT));
      } else {
        doc.dispatchEvent({ type: ENTRY_LIBRARY_CHANGED_EVENT });
      }
    }
  } catch {
    // ignore dispatch failure in headless harnesses
  }
}

export function buildPresetLibraryDraft(entry, presetName = '') {
  if (!entry || typeof entry !== 'object' || entry.marker) return null;
  const title = String(entry.name || entry.identifier || '').trim() || '未命名预设条目';
  const content = typeof entry.content === 'string' ? entry.content : '';
  return {
    kind: 'preset',
    title,
    content,
    sourceName: String(presetName || '').trim(),
    presetMeta: {
      role: ['system', 'user', 'assistant'].includes(entry.role) ? entry.role : 'system',
      injectionPosition: Number(entry.injection_position ?? entry.injectionPosition) === 1 ? 1 : 0,
      injectionDepth: Number.isFinite(Number(entry.injection_depth ?? entry.injectionDepth))
        ? Number(entry.injection_depth ?? entry.injectionDepth)
        : 4,
      injectionOrder: Number.isFinite(Number(entry.injection_order ?? entry.injectionOrder))
        ? Number(entry.injection_order ?? entry.injectionOrder)
        : 100,
    },
  };
}

export function buildWorldLibraryDraft(entry, bookName = '') {
  if (!entry || typeof entry !== 'object') return null;
  const rawKeys = Array.isArray(entry.key)
    ? entry.key
    : Array.isArray(entry.keys)
      ? entry.keys
      : [];
  const rawSecondary = Array.isArray(entry.keysecondary)
    ? entry.keysecondary
    : Array.isArray(entry.secondaryKeys)
      ? entry.secondaryKeys
      : [];
  const title =
    String(entry.comment || '').trim() ||
    rawKeys.filter(Boolean).slice(0, 2).join(' / ') ||
    '未命名世界书条目';
  const content = typeof entry.content === 'string' ? entry.content : '';
  return {
    kind: 'world',
    title,
    content,
    sourceName: String(bookName || '').trim(),
    worldMeta: {
      constant: entry.constant !== undefined ? Boolean(entry.constant) : rawKeys.length === 0,
      selective: entry.selective !== undefined ? Boolean(entry.selective) : true,
      keys: rawKeys.map(k => String(k || '').trim()).filter(Boolean),
      secondaryKeys: rawSecondary.map(k => String(k || '').trim()).filter(Boolean),
      position: Number.isFinite(Number(entry.position)) ? Number(entry.position) : 1,
      depth: Number.isFinite(Number(entry.depth)) ? Number(entry.depth) : 4,
      order: Number.isFinite(Number(entry.order)) ? Number(entry.order) : 100,
      role: Number.isFinite(Number(entry.role)) ? Number(entry.role) : 0,
      probability: Number.isFinite(Number(entry.probability)) ? Number(entry.probability) : 100,
      excludeRecursion: Boolean(entry.excludeRecursion),
      preventRecursion: Boolean(entry.preventRecursion),
    },
  };
}

export function findMatchingLibraryItem(items, candidate = {}) {
  const list = Array.isArray(items) ? items : [];
  const kind = candidate.kind === 'world' ? 'world' : 'preset';
  const tKey = normalizeTextKey(candidate.title);
  const sKey = normalizeTextKey(candidate.sourceName);
  const cKey = String(candidate.content || '').trim();
  if (!tKey && !cKey) return null;

  if (tKey && sKey) {
    const exactSourceHit = list.find(
      item =>
        item &&
        item.kind === kind &&
        normalizeTextKey(item.title) === tKey &&
        normalizeTextKey(item.sourceName) === sKey,
    );
    if (exactSourceHit) return exactSourceHit;
  }

  if (tKey && cKey) {
    const sameContentHit = list.find(
      item =>
        item &&
        item.kind === kind &&
        normalizeTextKey(item.title) === tKey &&
        String(item.content || '').trim() === cKey,
    );
    if (sameContentHit) return sameContentHit;
  }

  return null;
}

export function upsertEntryLibraryItem(store, draft, { overwriteId = '', doc = globalThis.document } = {}) {
  if (!store || !draft || typeof draft !== 'object') {
    return { ok: false, reason: 'invalid' };
  }
  const existing = readEntryLibraryItems(store);
  const hit =
    (overwriteId && existing.find(it => it.id === overwriteId)) ||
    findMatchingLibraryItem(existing, draft);

  const nextNormalized = normalizeEntryLibraryItem({
    ...draft,
    id: hit ? hit.id : draft.id || createEntryLibraryId(),
    savedAt: Date.now(),
  });
  if (!nextNormalized) {
    return { ok: false, reason: 'empty' };
  }

  const nextItems = hit
    ? [nextNormalized, ...existing.filter(it => it.id !== hit.id)]
    : [nextNormalized, ...existing];

  store.update({ entryLibrary: { items: nextItems } });
  notifyEntryLibraryChanged(doc);
  return {
    ok: true,
    action: hit ? 'updated' : 'added',
    item: nextNormalized,
    items: readEntryLibraryItems(store),
  };
}

/**
 * 批量将多条预设或世界书草稿一次性原子写入通用条目库：
 * - 按原有勾选顺序排列在条目库顶部，同源/同内容自动去重更新不产生重复；
 * - 整批仅触发一次 store.update 与一次 ENTRY_LIBRARY_CHANGED_EVENT，零 N 次重复重绘。
 */
export function upsertEntryLibraryItemsBatch(store, drafts = [], { doc = globalThis.document } = {}) {
  if (!store || !Array.isArray(drafts) || drafts.length === 0) {
    return {
      ok: false,
      reason: 'empty',
      addedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      totalCount: 0,
      items: store ? readEntryLibraryItems(store) : [],
    };
  }

  const existing = readEntryLibraryItems(store);
  const existingIds = new Set(existing.map(it => it.id));
  let workingRemaining = [...existing];
  const batchOrdered = [];
  const batchIds = new Set();
  const baseNow = Date.now();
  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < drafts.length; i += 1) {
    const draft = drafts[i];
    if (!draft || typeof draft !== 'object') {
      skippedCount += 1;
      continue;
    }
    const batchHitIdx = batchOrdered.findIndex(item => findMatchingLibraryItem([item], draft));
    const existingHit = batchHitIdx >= 0 ? null : findMatchingLibraryItem(workingRemaining, draft);
    const matched = batchHitIdx >= 0 ? batchOrdered[batchHitIdx] : existingHit;

    const normalized = normalizeEntryLibraryItem({
      ...draft,
      id: matched ? matched.id : draft.id || createEntryLibraryId(),
      savedAt: baseNow + (drafts.length - i),
    });
    if (!normalized) {
      skippedCount += 1;
      continue;
    }

    if (batchHitIdx >= 0) {
      batchOrdered[batchHitIdx] = normalized;
    } else if (existingHit) {
      workingRemaining = workingRemaining.filter(it => it.id !== existingHit.id);
      batchOrdered.push(normalized);
      batchIds.add(normalized.id);
      updatedCount += 1;
    } else {
      if (existingIds.has(normalized.id) || batchIds.has(normalized.id)) {
        normalized.id = createEntryLibraryId();
      }
      batchOrdered.push(normalized);
      batchIds.add(normalized.id);
      addedCount += 1;
    }
  }

  const totalCount = addedCount + updatedCount;
  if (totalCount === 0) {
    return {
      ok: false,
      reason: 'empty',
      addedCount: 0,
      updatedCount: 0,
      skippedCount,
      totalCount: 0,
      items: existing,
    };
  }

  const nextItems = [...batchOrdered, ...workingRemaining];
  store.update({ entryLibrary: { items: nextItems } });
  notifyEntryLibraryChanged(doc);
  return {
    ok: true,
    addedCount,
    updatedCount,
    skippedCount,
    totalCount,
    items: readEntryLibraryItems(store),
  };
}

export function updateEntryLibraryItem(store, itemId, patch = {}, { doc = globalThis.document } = {}) {
  if (!store || !itemId) return { ok: false, reason: 'invalid' };
  const existing = readEntryLibraryItems(store);
  const idx = existing.findIndex(it => it.id === itemId);
  if (idx < 0) return { ok: false, reason: 'not_found' };
  const merged = normalizeEntryLibraryItem({
    ...existing[idx],
    ...patch,
    id: existing[idx].id,
    savedAt: Date.now(),
  });
  if (!merged) return { ok: false, reason: 'empty' };
  const nextItems = [...existing];
  nextItems[idx] = merged;
  store.update({ entryLibrary: { items: nextItems } });
  notifyEntryLibraryChanged(doc);
  return { ok: true, item: merged, items: readEntryLibraryItems(store) };
}

export function deleteEntryLibraryItem(store, itemId, { doc = globalThis.document } = {}) {
  if (!store || !itemId) return { ok: false, reason: 'invalid' };
  const existing = readEntryLibraryItems(store);
  const nextItems = existing.filter(it => it.id !== itemId);
  if (nextItems.length === existing.length) return { ok: false, reason: 'not_found' };
  store.update({ entryLibrary: { items: nextItems } });
  notifyEntryLibraryChanged(doc);
  return { ok: true, items: readEntryLibraryItems(store) };
}

/**
 * 批量从通用条目库原子删除多条收藏条目（整批仅触发一次写盘与一次变更广播）。
 */
export function deleteEntryLibraryItemsBatch(store, itemIds = [], { doc = globalThis.document } = {}) {
  if (!store) return { ok: false, reason: 'invalid', deletedCount: 0, items: [] };
  const idSet = new Set(
    (Array.isArray(itemIds) ? itemIds : Array.from(itemIds || []))
      .map(id => String(id || '').trim())
      .filter(Boolean),
  );
  if (idSet.size === 0) {
    return { ok: false, reason: 'empty', deletedCount: 0, items: readEntryLibraryItems(store) };
  }
  const existing = readEntryLibraryItems(store);
  const nextItems = existing.filter(it => !idSet.has(it.id));
  const deletedCount = existing.length - nextItems.length;
  if (deletedCount === 0) {
    return { ok: false, reason: 'not_found', deletedCount: 0, items: existing };
  }
  store.update({ entryLibrary: { items: nextItems } });
  notifyEntryLibraryChanged(doc);
  return { ok: true, deletedCount, items: readEntryLibraryItems(store) };
}

/**
 * 将条目库中任意条目（无论原属预设还是世界书）无损转为 createCustomPromptEntry 初始化参数。
 */
export function toPresetEntryInit(libraryItem) {
  if (!libraryItem || typeof libraryItem !== 'object') return null;
  const title = String(libraryItem.title || '').trim() || '收藏条目';
  const content = typeof libraryItem.content === 'string' ? libraryItem.content : '';

  if (libraryItem.kind === 'world') {
    const wm = libraryItem.worldMeta || {};
    const role = wm.role === 1 ? 'user' : wm.role === 2 ? 'assistant' : 'system';
    const isDepth = Number(wm.position) === 4;
    return {
      name: title,
      content,
      enabled: true,
      role,
      injection_position: isDepth ? 1 : 0,
      injection_depth: isDepth ? Number(wm.depth ?? 4) : 4,
      injection_order: Number(wm.order ?? 100),
    };
  }

  const pm = libraryItem.presetMeta || {};
  return {
    name: title,
    content,
    enabled: true,
    role: ['system', 'user', 'assistant'].includes(pm.role) ? pm.role : 'system',
    injection_position: Number(pm.injectionPosition) === 1 ? 1 : 0,
    injection_depth: Number(pm.injectionDepth ?? 4),
    injection_order: Number(pm.injectionOrder ?? 100),
  };
}

/**
 * 将条目库中任意条目（无论原属世界书还是预设）无损转为 createWorldInfoBookEntry 初始化参数。
 */
export function toWorldEntryInit(libraryItem) {
  if (!libraryItem || typeof libraryItem !== 'object') return null;
  const title = String(libraryItem.title || '').trim() || '收藏条目';
  const content = typeof libraryItem.content === 'string' ? libraryItem.content : '';

  if (libraryItem.kind === 'world') {
    const wm = libraryItem.worldMeta || {};
    const keys = Array.isArray(wm.keys) ? [...wm.keys] : [];
    const secondaryKeys = Array.isArray(wm.secondaryKeys) ? [...wm.secondaryKeys] : [];
    return {
      comment: title,
      content,
      constant: wm.constant !== undefined ? Boolean(wm.constant) : keys.length === 0,
      selective: wm.selective !== undefined ? Boolean(wm.selective) : true,
      key: keys,
      keysecondary: secondaryKeys,
      position: Number.isFinite(Number(wm.position)) ? Number(wm.position) : 1,
      depth: Number.isFinite(Number(wm.depth)) ? Number(wm.depth) : 4,
      order: Number.isFinite(Number(wm.order)) ? Number(wm.order) : 100,
      role: Number.isFinite(Number(wm.role)) ? Number(wm.role) : 0,
      probability: Number.isFinite(Number(wm.probability)) ? Number(wm.probability) : 100,
      excludeRecursion: Boolean(wm.excludeRecursion),
      preventRecursion: Boolean(wm.preventRecursion),
      disable: false,
    };
  }

  // 预设条目 -> 世界书条目（预混书）：默认蓝灯一直生效；若原预设带 @D 深度则保留深度与角色槽
  const pm = libraryItem.presetMeta || {};
  const isDepth = Number(pm.injectionPosition) === 1;
  const roleCode = pm.role === 'user' ? 1 : pm.role === 'assistant' ? 2 : 0;
  return {
    comment: title,
    content,
    constant: true,
    selective: true,
    key: [],
    keysecondary: [],
    position: isDepth ? 4 : 1,
    depth: isDepth ? Number(pm.injectionDepth ?? 4) : 4,
    order: Number(pm.injectionOrder ?? 100),
    role: roleCode,
    probability: 100,
    excludeRecursion: false,
    preventRecursion: false,
    disable: false,
  };
}

/**
 * 补写 createWorldInfoBookEntry 未直接设置的扩展世界书字段（次要词、概率、双递归）。
 */
export function applyExtraWorldEntryFields(createdEntry, init = {}) {
  if (!createdEntry || typeof createdEntry !== 'object' || !init) return createdEntry;
  if (Array.isArray(init.keysecondary)) {
    createdEntry.keysecondary = [...init.keysecondary];
  }
  if (init.selective !== undefined) {
    createdEntry.selective = Boolean(init.selective);
  }
  if (Number.isFinite(Number(init.probability))) {
    createdEntry.probability = Math.max(0, Math.min(100, Math.round(Number(init.probability))));
  }
  if (init.excludeRecursion !== undefined) {
    createdEntry.excludeRecursion = Boolean(init.excludeRecursion);
  }
  if (init.preventRecursion !== undefined) {
    createdEntry.preventRecursion = Boolean(init.preventRecursion);
  }
  return createdEntry;
}

/**
 * 简明小字副标题（省略“来自”，直观展示原预设名/世界书名与关键属性）。
 */
export function formatLibraryItemMeta(item) {
  if (!item || typeof item !== 'object') return '';
  const parts = [];
  const src = String(item.sourceName || '').trim();
  if (src) {
    parts.push(src);
  } else {
    parts.push('手动收藏');
  }
  if (item.kind === 'world') {
    const wm = item.worldMeta || {};
    if (wm.constant) {
      parts.push('蓝灯');
    } else if (Array.isArray(wm.keys) && wm.keys.length > 0) {
      parts.push(`绿灯 ${wm.keys.length}词`);
    } else {
      parts.push('绿灯');
    }
    if (Number(wm.position) === 4) {
      parts.push(`@D${Number(wm.depth ?? 4)}`);
    }
  } else {
    const pm = item.presetMeta || {};
    if (Number(pm.injectionPosition) === 1) {
      parts.push(`@D${Number(pm.injectionDepth ?? 4)}`);
    }
  }
  return parts.join(' · ');
}

export function buildEntryLibraryExportPayload(items = []) {
  return {
    format: 'st-mate-entry-library-v1',
    exportedAt: new Date().toISOString(),
    items: (Array.isArray(items) ? items : []).map(it => normalizeEntryLibraryItem(it)).filter(Boolean),
  };
}

export function importEntryLibraryPayload(store, rawData, { doc = globalThis.document } = {}) {
  if (!store) return { ok: false, reason: 'invalid', added: 0, skipped: 0 };
  let parsed = rawData;
  if (typeof rawData === 'string') {
    try {
      parsed = JSON.parse(rawData);
    } catch {
      return { ok: false, reason: 'parse_error', added: 0, skipped: 0 };
    }
  }
  const incomingList = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.items)
      ? parsed.items
      : null;
  if (!incomingList) {
    return { ok: false, reason: 'invalid_format', added: 0, skipped: 0 };
  }

  const existing = readEntryLibraryItems(store);
  const nextItems = [...existing];
  let added = 0;
  let skipped = 0;

  for (const rawItem of incomingList) {
    const candidate = normalizeEntryLibraryItem({
      ...rawItem,
      id: createEntryLibraryId(),
      savedAt: Number(rawItem?.savedAt) || Date.now(),
    });
    if (!candidate) {
      skipped += 1;
      continue;
    }
    if (findMatchingLibraryItem(nextItems, candidate)) {
      skipped += 1;
      continue;
    }
    nextItems.unshift(candidate);
    added += 1;
  }

  if (added > 0) {
    store.update({ entryLibrary: { items: nextItems } });
    notifyEntryLibraryChanged(doc);
  }
  return { ok: true, added, skipped, total: readEntryLibraryItems(store).length };
}
