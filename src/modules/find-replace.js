/**
 * SillyTavern 伴侣 (st-mate) · 预设与世界书「全局查找并替换」引擎与内联预览面板
 *
 * 设计原则：
 * 1. 纯字面量安全匹配与替换（自动转义正则元字符、替换回调规避 $& / $1 特殊语义），
 *    天然兼容 {{user}}、{{char}}、方括号/圆括号与 HTML/XML 状态栏标签；
 * 2. 零 XSS 风险：全部高亮预览片段通过 TextNode 与 <mark class="stm-fr-mark"> 逐段拼装，
 *    即使条目正文含 <style> / <script> / <div> 也不执行或错乱；
 * 3. 绝不触碰系统占位槽（marker: true）、分组结构、顺序或蓝绿灯状态，所有替换走各工作台原生多步撤回栈；
 * 4. 仅更新局部结果容器，打字期间永不重建输入框 DOM，手机/桌面连打不断软键盘。
 */

import { createIconNode } from '../core/icons.js?v=1.0.8';

const REGEX_META_RE = /[.*+?^${}()|[\]\\]/g;

function el(tag, className = '', text = '') {
  const node = globalThis.document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

/**
 * 构造纯字面量全局正则（自动转义所有正则元字符）。
 */
export function buildFindRegex(query, { matchCase = false } = {}) {
  const raw = String(query ?? '');
  if (!raw) return null;
  const escaped = raw.replace(REGEX_META_RE, '\\$&');
  return new RegExp(escaped, matchCase ? 'g' : 'gi');
}

/**
 * 统计纯字面量在文本中的非重叠命中次数。
 */
export function countTextMatches(text, query, { matchCase = false } = {}) {
  const re = buildFindRegex(query, { matchCase });
  if (!re) return 0;
  const src = String(text ?? '');
  if (!src) return 0;
  let count = 0;
  while (re.exec(src) !== null) {
    count += 1;
  }
  return count;
}

/**
 * 纯字面量全局替换（使用函数回调杜绝 `$&` / `$1` / `$$` 被 JS replace 误解析）。
 */
export function replaceTextLiteral(text, query, replacement = '', { matchCase = false } = {}) {
  const src = String(text ?? '');
  const re = buildFindRegex(query, { matchCase });
  if (!re || !src) {
    return { text: src, count: 0 };
  }
  const rep = String(replacement ?? '');
  let count = 0;
  const next = src.replace(re, () => {
    count += 1;
    return rep;
  });
  return { text: next, count };
}

/**
 * 提取命中上下文片段用于安全高亮预览（换行压缩为空格，最多提取 maxSnippets 条）。
 */
export function extractMatchSnippets(
  text,
  query,
  { matchCase = false, maxSnippets = 3, radius = 18 } = {},
) {
  const src = String(text ?? '');
  const re = buildFindRegex(query, { matchCase });
  if (!re || !src) {
    return { snippets: [], totalCount: 0, overflowCount: 0 };
  }

  const limit = Math.max(1, Number(maxSnippets) || 3);
  const ctxRadius = Math.max(6, Number(radius) || 18);
  const snippets = [];
  let totalCount = 0;
  let m;

  const compactWs = s => String(s || '').replace(/[\r\n\t]+/g, ' ');

  while ((m = re.exec(src)) !== null) {
    totalCount += 1;
    if (snippets.length < limit) {
      const idx = m.index;
      const matched = m[0];
      const start = Math.max(0, idx - ctxRadius);
      const end = Math.min(src.length, idx + matched.length + ctxRadius);
      snippets.push({
        prefixEllipsis: start > 0,
        before: compactWs(src.slice(start, idx)),
        match: compactWs(matched),
        after: compactWs(src.slice(idx + matched.length, end)),
        suffixEllipsis: end < src.length,
        matchIndex: idx,
      });
    }
  }

  return {
    snippets,
    totalCount,
    overflowCount: Math.max(0, totalCount - snippets.length),
  };
}

function buildPresetPromptScanList(oaiSettings, orderedEntries = null) {
  const rawPrompts = Array.isArray(oaiSettings?.prompts) ? oaiSettings.prompts : [];
  const promptById = new Map();
  for (const p of rawPrompts) {
    if (p && typeof p.identifier === 'string') {
      promptById.set(p.identifier, p);
    }
  }

  const list = [];
  const seen = new Set();

  if (Array.isArray(orderedEntries) && orderedEntries.length > 0) {
    for (const item of orderedEntries) {
      const id = String(item?.identifier || '');
      if (!id || seen.has(id)) continue;
      const raw = promptById.get(id);
      if (!raw || raw.marker) continue;
      seen.add(id);
      list.push({
        id,
        prompt: raw,
        enabled: item.enabled !== undefined ? Boolean(item.enabled) : raw.enabled !== false,
      });
    }
  }

  // 兜底覆盖仅存在于 prompts 数组中的普通自定义条目（排除系统 marker 占位槽）
  for (const raw of rawPrompts) {
    if (!raw || typeof raw.identifier !== 'string' || raw.marker) continue;
    if (seen.has(raw.identifier)) continue;
    seen.add(raw.identifier);
    list.push({
      id: raw.identifier,
      prompt: raw,
      enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : true,
    });
  }

  return list;
}

/**
 * 扫描当前预设全部非占位条目中的字面量命中。
 */
export function scanPresetMatches(
  oaiSettings,
  {
    query = '',
    matchCase = false,
    includeContent = true,
    includeTitle = true,
    includeDisabled = true,
    orderedEntries = null,
    maxSnippetsPerField = 2,
  } = {},
) {
  const rawQuery = String(query ?? '');
  if (!rawQuery || !oaiSettings || (!includeContent && !includeTitle)) {
    return { entries: [], totalMatches: 0, totalEntries: 0 };
  }

  const items = buildPresetPromptScanList(oaiSettings, orderedEntries);
  const matched = [];
  let totalMatches = 0;

  for (const { id, prompt, enabled } of items) {
    if (!includeDisabled && !enabled) continue;
    const fields = [];
    let entryMatches = 0;

    if (includeTitle) {
      const info = extractMatchSnippets(prompt.name || '', rawQuery, {
        matchCase,
        maxSnippets: 1,
        radius: 20,
      });
      if (info.totalCount > 0) {
        entryMatches += info.totalCount;
        fields.push({
          key: 'name',
          label: '标题',
          count: info.totalCount,
          snippets: info.snippets,
          overflowCount: info.overflowCount,
        });
      }
    }

    if (includeContent) {
      const info = extractMatchSnippets(prompt.content || '', rawQuery, {
        matchCase,
        maxSnippets: maxSnippetsPerField,
        radius: 18,
      });
      if (info.totalCount > 0) {
        entryMatches += info.totalCount;
        fields.push({
          key: 'content',
          label: '正文',
          count: info.totalCount,
          snippets: info.snippets,
          overflowCount: info.overflowCount,
        });
      }
    }

    if (entryMatches > 0) {
      totalMatches += entryMatches;
      matched.push({
        id,
        title: String(prompt.name || '').trim() || id,
        enabled,
        matchCount: entryMatches,
        fields,
      });
    }
  }

  return {
    entries: matched,
    totalMatches,
    totalEntries: matched.length,
  };
}

/**
 * 对预设中选定的非占位条目执行批量字面量替换（不改变条目排序、分组与开关状态）。
 */
export function applyPresetFindReplace(
  oaiSettings,
  {
    query = '',
    replacement = '',
    matchCase = false,
    includeContent = true,
    includeTitle = true,
    includeDisabled = true,
    selectedIds = null,
    orderedEntries = null,
  } = {},
) {
  const rawQuery = String(query ?? '');
  if (!rawQuery || !oaiSettings || (!includeContent && !includeTitle)) {
    return { ok: false, reason: 'empty_query', modifiedEntries: 0, totalReplacements: 0, modifiedIds: [] };
  }

  const allowSet = selectedIds ? new Set(Array.from(selectedIds, v => String(v))) : null;
  const items = buildPresetPromptScanList(oaiSettings, orderedEntries);
  const modifiedIds = [];
  let totalReplacements = 0;

  for (const { id, prompt, enabled } of items) {
    if (!includeDisabled && !enabled) continue;
    if (allowSet && !allowSet.has(id)) continue;

    let entryChanged = 0;

    if (includeTitle && typeof prompt.name === 'string' && prompt.name) {
      const res = replaceTextLiteral(prompt.name, rawQuery, replacement, { matchCase });
      if (res.count > 0) {
        const nextTitle = res.text.trim().slice(0, 160);
        // 保护条目名称不被清空成无名条
        if (nextTitle && nextTitle !== prompt.name) {
          prompt.name = nextTitle;
          entryChanged += res.count;
        }
      }
    }

    if (includeContent && typeof prompt.content === 'string' && prompt.content) {
      const res = replaceTextLiteral(prompt.content, rawQuery, replacement, { matchCase });
      if (res.count > 0 && res.text !== prompt.content) {
        prompt.content = res.text;
        entryChanged += res.count;
      }
    }

    if (entryChanged > 0) {
      modifiedIds.push(id);
      totalReplacements += entryChanged;
    }
  }

  return {
    ok: modifiedIds.length > 0,
    modifiedEntries: modifiedIds.length,
    totalReplacements,
    modifiedIds,
  };
}

function iterateWorldbookEntries(bookData) {
  const rawEntries = bookData?.entries;
  if (!rawEntries || typeof rawEntries !== 'object') return [];
  const pairs = Array.isArray(rawEntries)
    ? rawEntries.map((entry, idx) => [String(idx), entry])
    : Object.entries(rawEntries);
  const out = [];
  for (const [mapKey, entry] of pairs) {
    if (!entry || typeof entry !== 'object') continue;
    const uid = entry.uid !== undefined && entry.uid !== null ? entry.uid : mapKey;
    out.push({ mapKey, uid, id: String(uid), entry });
  }
  return out;
}

function formatWorldKeyList(arr) {
  if (!Array.isArray(arr)) return '';
  return arr.map(v => String(v ?? '').trim()).filter(Boolean).join(', ');
}

/**
 * 扫描当前世界书全部条目中的字面量命中（支持标题/备注、主次关键词、正文）。
 */
export function scanWorldbookMatches(
  bookData,
  {
    query = '',
    matchCase = false,
    includeContent = true,
    includeTitle = true,
    includeKeys = true,
    includeDisabled = true,
    maxSnippetsPerField = 2,
  } = {},
) {
  const rawQuery = String(query ?? '');
  if (!rawQuery || !bookData || (!includeContent && !includeTitle && !includeKeys)) {
    return { entries: [], totalMatches: 0, totalEntries: 0 };
  }

  const items = iterateWorldbookEntries(bookData);
  const matched = [];
  let totalMatches = 0;

  for (const { uid, id, entry } of items) {
    const enabled = !Boolean(entry.disable);
    if (!includeDisabled && !enabled) continue;

    const fields = [];
    let entryMatches = 0;

    if (includeTitle) {
      const info = extractMatchSnippets(entry.comment || '', rawQuery, {
        matchCase,
        maxSnippets: 1,
        radius: 20,
      });
      if (info.totalCount > 0) {
        entryMatches += info.totalCount;
        fields.push({
          key: 'comment',
          label: '标题',
          count: info.totalCount,
          snippets: info.snippets,
          overflowCount: info.overflowCount,
        });
      }
    }

    if (includeKeys) {
      const primaryStr = formatWorldKeyList(entry.key);
      const secondaryStr = formatWorldKeyList(entry.keysecondary);
      const primaryInfo = extractMatchSnippets(primaryStr, rawQuery, {
        matchCase,
        maxSnippets: 1,
        radius: 18,
      });
      const secondaryInfo = extractMatchSnippets(secondaryStr, rawQuery, {
        matchCase,
        maxSnippets: 1,
        radius: 18,
      });
      const keyTotal = primaryInfo.totalCount + secondaryInfo.totalCount;
      if (keyTotal > 0) {
        entryMatches += keyTotal;
        const combinedSnippets = [...primaryInfo.snippets, ...secondaryInfo.snippets].slice(0, 2);
        fields.push({
          key: 'keys',
          label: '关键词',
          count: keyTotal,
          snippets: combinedSnippets,
          overflowCount: Math.max(0, keyTotal - combinedSnippets.length),
        });
      }
    }

    if (includeContent) {
      const info = extractMatchSnippets(entry.content || '', rawQuery, {
        matchCase,
        maxSnippets: maxSnippetsPerField,
        radius: 18,
      });
      if (info.totalCount > 0) {
        entryMatches += info.totalCount;
        fields.push({
          key: 'content',
          label: '正文',
          count: info.totalCount,
          snippets: info.snippets,
          overflowCount: info.overflowCount,
        });
      }
    }

    if (entryMatches > 0) {
      totalMatches += entryMatches;
      const firstKey = Array.isArray(entry.key) ? String(entry.key[0] || '').trim() : '';
      const displayTitle = String(entry.comment || '').trim() || firstKey || `条目 #${id}`;
      matched.push({
        id,
        uid,
        title: displayTitle,
        enabled,
        constant: Boolean(entry.constant),
        matchCount: entryMatches,
        fields,
      });
    }
  }

  return {
    entries: matched,
    totalMatches,
    totalEntries: matched.length,
  };
}

function replaceKeywordArray(arr, query, replacement, { matchCase = false } = {}) {
  if (!Array.isArray(arr) || arr.length === 0) {
    return { next: arr, count: 0, changed: false };
  }
  let count = 0;
  let changed = false;
  const dedup = new Set();
  const next = [];
  for (const rawItem of arr) {
    const str = String(rawItem ?? '');
    const res = replaceTextLiteral(str, query, replacement, { matchCase });
    const outStr = res.count > 0 ? res.text.trim() : str;
    if (res.count > 0) {
      count += res.count;
      if (outStr !== str) changed = true;
    }
    if (!outStr) continue;
    const dedupKey = outStr.toLowerCase();
    if (!dedup.has(dedupKey)) {
      dedup.add(dedupKey);
      next.push(outStr);
    } else if (res.count > 0) {
      changed = true;
    }
  }
  return { next, count, changed };
}

/**
 * 对世界书中选定的条目执行批量字面量替换（不改变 UID、分组、排序与蓝绿灯状态）。
 */
export function applyWorldbookFindReplace(
  bookData,
  {
    query = '',
    replacement = '',
    matchCase = false,
    includeContent = true,
    includeTitle = true,
    includeKeys = true,
    includeDisabled = true,
    selectedIds = null,
  } = {},
) {
  const rawQuery = String(query ?? '');
  if (!rawQuery || !bookData || (!includeContent && !includeTitle && !includeKeys)) {
    return { ok: false, reason: 'empty_query', modifiedEntries: 0, totalReplacements: 0, modifiedUids: [] };
  }

  const allowSet = selectedIds ? new Set(Array.from(selectedIds, v => String(v))) : null;
  const items = iterateWorldbookEntries(bookData);
  const modifiedUids = [];
  let totalReplacements = 0;

  for (const { uid, id, entry } of items) {
    const enabled = !Boolean(entry.disable);
    if (!includeDisabled && !enabled) continue;
    if (allowSet && !allowSet.has(id)) continue;

    let entryChanged = 0;

    if (includeTitle && typeof entry.comment === 'string' && entry.comment) {
      const res = replaceTextLiteral(entry.comment, rawQuery, replacement, { matchCase });
      if (res.count > 0 && res.text !== entry.comment) {
        entry.comment = res.text;
        entryChanged += res.count;
      }
    }

    if (includeKeys) {
      const pRes = replaceKeywordArray(entry.key, rawQuery, replacement, { matchCase });
      if (pRes.changed) {
        entry.key = pRes.next;
        entryChanged += pRes.count;
      }
      const sRes = replaceKeywordArray(entry.keysecondary, rawQuery, replacement, { matchCase });
      if (sRes.changed) {
        entry.keysecondary = sRes.next;
        entryChanged += sRes.count;
      }
    }

    if (includeContent && typeof entry.content === 'string' && entry.content) {
      const res = replaceTextLiteral(entry.content, rawQuery, replacement, { matchCase });
      if (res.count > 0 && res.text !== entry.content) {
        entry.content = res.text;
        entryChanged += res.count;
      }
    }

    if (entryChanged > 0) {
      modifiedUids.push(uid);
      totalReplacements += entryChanged;
    }
  }

  return {
    ok: modifiedUids.length > 0,
    modifiedEntries: modifiedUids.length,
    totalReplacements,
    modifiedUids,
  };
}

/**
 * 扫描角色卡全部开场白（#1 主开场白 + 全部备用开场白）的命中片段。
 */
export function scanGreetingsMatches(
  greetings = [],
  { query = '', matchCase = false } = {},
) {
  const q = String(query ?? '');
  const list = Array.isArray(greetings) ? greetings : [];
  if (!q || list.length === 0) {
    return { entries: [], totalMatches: 0, totalEntries: 0 };
  }

  const entries = [];
  let totalMatches = 0;

  for (let i = 0; i < list.length; i += 1) {
    const raw = list[i];
    const index = Number.isInteger(raw?.index) ? raw.index : i;
    const isPrimary = typeof raw?.isPrimary === 'boolean' ? raw.isPrimary : index === 0;
    const label =
      String(raw?.label || '').trim() || (isPrimary ? '#1 主开场白' : `#${index + 1} 备用开场白`);
    const text = String(raw?.content ?? '');
    const snips = extractMatchSnippets(text, q, { matchCase });
    if (snips.totalCount === 0) continue;

    totalMatches += snips.totalCount;
    entries.push({
      id: `greeting:${index}`,
      greetingIndex: index,
      title: label,
      enabled: true,
      isPrimary,
      matchCount: snips.totalCount,
      fields: [
        {
          key: 'content',
          label: '正文',
          count: snips.totalCount,
          snippets: snips.snippets,
          overflowCount: snips.overflowCount,
        },
      ],
    });
  }

  return {
    entries,
    totalMatches,
    totalEntries: entries.length,
  };
}

/**
 * 对角色卡开场白列表执行纯函数查找替换，返回可直接写入角色卡的 `{ firstMes, alternateGreetings }` 补丁数据。
 */
export function applyGreetingsFindReplace(
  greetings = [],
  { query = '', replacement = '', matchCase = false, selectedIds = null } = {},
) {
  const q = String(query ?? '');
  const rep = String(replacement ?? '');
  const list = Array.isArray(greetings) ? greetings : [];
  if (!q || list.length === 0) {
    return {
      ok: false,
      modifiedEntries: 0,
      totalReplacements: 0,
      modifiedIndexes: [],
      nextFirstMes: String(list[0]?.content ?? ''),
      nextAlternateGreetings: list.slice(1).map(g => String(g?.content ?? '')),
    };
  }

  const allowedSet =
    selectedIds instanceof Set
      ? selectedIds
      : Array.isArray(selectedIds)
        ? new Set(selectedIds.map(String))
        : null;

  let nextFirstMes = '';
  const nextAlternateGreetings = [];
  const modifiedIndexes = [];
  let totalReplacements = 0;

  for (let i = 0; i < list.length; i += 1) {
    const raw = list[i];
    const index = Number.isInteger(raw?.index) ? raw.index : i;
    const id = `greeting:${index}`;
    const text = String(raw?.content ?? '');
    let nextText = text;

    if (!allowedSet || allowedSet.has(id)) {
      const r = replaceTextLiteral(text, q, rep, { matchCase });
      if (r.count > 0) {
        nextText = r.text;
        modifiedIndexes.push(index);
        totalReplacements += r.count;
      }
    }

    if (index === 0) {
      nextFirstMes = nextText;
    } else {
      nextAlternateGreetings.push(nextText);
    }
  }

  return {
    ok: modifiedIndexes.length > 0,
    modifiedEntries: modifiedIndexes.length,
    totalReplacements,
    modifiedIndexes,
    nextFirstMes,
    nextAlternateGreetings,
  };
}

/**
 * 可复用的「全局查找并替换」内联工作面板（预设馆、世界书工作台与角色开场白共享）。
 */
export function createFindReplacePanel({
  mode = 'preset',
  getTargetName = () => '',
  scan,
  apply,
  onUndo = null,
  onLocate = null,
  onClose = null,
} = {}) {
  const isWorldbook = mode === 'worldbook';
  const isGreetings = mode === 'greetings';
  const itemUnit = isGreetings ? '条开场白' : '条条目';
  const state = {
    open: false,
    query: '',
    replacement: '',
    matchCase: false,
    includeContent: true,
    includeTitle: !isGreetings,
    includeKeys: isWorldbook,
    includeDisabled: true,
    deselectedIds: new Set(),
    confirmEmptyDelete: false,
    lastResult: null, // { targetName, modifiedEntries, totalReplacements, query, replacement }
  };

  let rootEl = null;
  let findInputEl = null;
  let findClearBtnEl = null;
  let replaceInputEl = null;
  let matchCaseBtnEl = null;
  let replaceActionBtnEl = null;
  let confirmBarEl = null;
  let feedbackBarEl = null;
  let resultsWrapEl = null;
  let lastScanResult = { entries: [], totalMatches: 0, totalEntries: 0 };

  function currentOptions() {
    return {
      query: state.query,
      replacement: state.replacement,
      matchCase: state.matchCase,
      includeContent: state.includeContent,
      includeTitle: state.includeTitle,
      includeKeys: state.includeKeys,
      includeDisabled: state.includeDisabled,
    };
  }

  function isNoOpSameText() {
    if (!state.query) return false;
    return state.replacement === state.query;
  }

  function computeSelectedStats() {
    const selectedIds = [];
    let selectedMatches = 0;
    for (const item of lastScanResult.entries) {
      if (!state.deselectedIds.has(item.id)) {
        selectedIds.push(item.id);
        selectedMatches += item.matchCount;
      }
    }
    return { selectedIds, selectedMatches };
  }

  function renderFeedbackBar() {
    if (!feedbackBarEl) return;
    feedbackBarEl.replaceChildren();
    const res = state.lastResult;
    const curTarget = String(getTargetName?.() || '');
    if (!res || res.targetName !== curTarget) {
      feedbackBarEl.hidden = true;
      return;
    }
    feedbackBarEl.hidden = false;
    const doc = globalThis.document;
    const msg = el(
      'span',
      'stm-fr-feedback-text',
      `已替换 ${res.modifiedEntries} ${itemUnit}中的 ${res.totalReplacements} 处`,
    );
    feedbackBarEl.append(createIconNode(doc, 'check', 'stm-inline-svg'), msg);

    if (typeof onUndo === 'function') {
      const undoBtn = el('button', 'stm-fr-feedback-undo');
      undoBtn.type = 'button';
      undoBtn.append(createIconNode(doc, 'undo', 'stm-inline-svg'), el('span', '', '撤回本次替换'));
      undoBtn.addEventListener('click', () => {
        const ok = onUndo();
        if (ok !== false) {
          state.lastResult = null;
          refreshResults();
        }
      });
      feedbackBarEl.append(undoBtn);
    }
  }

  function renderConfirmBar() {
    if (!confirmBarEl) return;
    confirmBarEl.replaceChildren();
    const { selectedIds, selectedMatches } = computeSelectedStats();
    if (!state.confirmEmptyDelete || selectedMatches === 0 || state.replacement !== '') {
      state.confirmEmptyDelete = false;
      confirmBarEl.hidden = true;
      return;
    }
    confirmBarEl.hidden = false;
    confirmBarEl.append(
      el(
        'span',
        'stm-fr-confirm-text',
        `「替换为」为空，确认删除所选 ${selectedIds.length} ${itemUnit}中的 ${selectedMatches} 处匹配？`,
      ),
    );
    const actions = el('div', 'stm-fr-confirm-actions');
    const okBtn = el('button', 'stm-fr-confirm-ok', '确认删除');
    okBtn.type = 'button';
    okBtn.addEventListener('click', () => {
      state.confirmEmptyDelete = false;
      executeReplace();
    });
    const cancelBtn = el('button', 'stm-fr-confirm-cancel', '取消');
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', () => {
      state.confirmEmptyDelete = false;
      renderConfirmBar();
    });
    actions.append(cancelBtn, okBtn);
    confirmBarEl.append(actions);
  }

  function syncActionButton() {
    if (!replaceActionBtnEl) return;
    const { selectedMatches } = computeSelectedStats();
    const sameText = isNoOpSameText();
    const disabled = !state.query || selectedMatches === 0 || sameText;
    replaceActionBtnEl.disabled = disabled;
    if (!state.query) {
      replaceActionBtnEl.textContent = '一键替换';
    } else if (sameText) {
      replaceActionBtnEl.textContent = '内容相同';
    } else if (selectedMatches === 0) {
      replaceActionBtnEl.textContent = '无选中项';
    } else if (state.replacement === '') {
      replaceActionBtnEl.textContent = `删除 ${selectedMatches} 处`;
    } else {
      replaceActionBtnEl.textContent = `替换 ${selectedMatches} 处`;
    }
  }

  function executeReplace() {
    const { selectedIds } = computeSelectedStats();
    if (!state.query || selectedIds.length === 0 || isNoOpSameText()) return;
    const targetName = String(getTargetName?.() || '');
    const res = apply?.({
      ...currentOptions(),
      selectedIds,
    });
    if (res?.ok && res.modifiedEntries > 0) {
      state.confirmEmptyDelete = false;
      state.lastResult = {
        targetName,
        modifiedEntries: res.modifiedEntries,
        totalReplacements: res.totalReplacements,
        query: state.query,
        replacement: state.replacement,
      };
      refreshResults();
    }
  }

  function buildSnippetNode(snippet, showDiff) {
    const doc = globalThis.document;
    const appendText = (parent, text) => {
      if (!text) return;
      if (typeof doc?.createTextNode === 'function') {
        parent.append(doc.createTextNode(text));
      } else {
        parent.append(el('span', 'stm-fr-ctx', text));
      }
    };
    const line = el('span', 'stm-fr-snippet-text');
    if (snippet.prefixEllipsis) appendText(line, '…');
    if (snippet.before) appendText(line, snippet.before);

    const mark = el('mark', `stm-fr-mark${showDiff ? ' is-old' : ''}`, snippet.match);
    line.append(mark);

    if (showDiff) {
      line.append(el('span', 'stm-fr-arrow', '→'));
      line.append(el('span', 'stm-fr-new', state.replacement));
    }

    if (snippet.after) appendText(line, snippet.after);
    if (snippet.suffixEllipsis) appendText(line, '…');
    return line;
  }

  function refreshResults() {
    if (!rootEl || !resultsWrapEl) return;
    lastScanResult =
      state.query && typeof scan === 'function'
        ? scan(currentOptions()) || { entries: [], totalMatches: 0, totalEntries: 0 }
        : { entries: [], totalMatches: 0, totalEntries: 0 };

    // 清理已不在命中列表中的取消勾选项
    const liveIdSet = new Set(lastScanResult.entries.map(e => e.id));
    for (const staleId of [...state.deselectedIds]) {
      if (!liveIdSet.has(staleId)) state.deselectedIds.delete(staleId);
    }

    if (findClearBtnEl) findClearBtnEl.hidden = !state.query;
    if (matchCaseBtnEl) {
      matchCaseBtnEl.classList.toggle('is-active', state.matchCase);
      matchCaseBtnEl.setAttribute('aria-pressed', String(state.matchCase));
    }

    syncActionButton();
    renderConfirmBar();
    renderFeedbackBar();

    resultsWrapEl.replaceChildren();
    if (!state.query) {
      const hint = el(
        'div',
        'stm-fr-hint',
        isWorldbook
          ? '输入要查找的词（如打错字的配角名），下方会实时高亮预览所有命中条目，可单独取消勾选后再一键替换。'
          : isGreetings
            ? '输入要查找的词（如人称、称呼或错别字），下方会实时高亮预览主开场白与全部备用开场白的命中片段，可逐条勾选后一键替换并支持撤回。'
            : '输入要查找的词，下方会实时高亮预览当前预设所有命中条目（自动跳过系统占位槽），替换后支持一键撤回。',
      );
      resultsWrapEl.append(hint);
      return;
    }

    if (lastScanResult.entries.length === 0) {
      const noScope =
        !isGreetings &&
        !state.includeContent &&
        !state.includeTitle &&
        (!isWorldbook || !state.includeKeys);
      resultsWrapEl.append(
        el(
          'div',
          'stm-fr-empty',
          noScope
            ? '请至少勾选一个查找范围（正文 / 标题 / 关键词）'
            : `未在当前范围中找到「${state.query}」`,
        ),
      );
      return;
    }

    const { selectedIds, selectedMatches } = computeSelectedStats();
    const allSelected = selectedIds.length === lastScanResult.entries.length;
    const summaryBar = el('div', 'stm-fr-summary');
    summaryBar.append(
      el(
        'span',
        'stm-fr-summary-text',
        `命中 ${lastScanResult.totalEntries} 条 · 共 ${lastScanResult.totalMatches} 处（已选 ${selectedIds.length} 条 / ${selectedMatches} 处）`,
      ),
    );
    const toggleAllBtn = el('button', 'stm-fr-toggle-all', allSelected ? '取消全选' : '全选');
    toggleAllBtn.type = 'button';
    toggleAllBtn.addEventListener('click', () => {
      if (allSelected) {
        for (const item of lastScanResult.entries) state.deselectedIds.add(item.id);
      } else {
        state.deselectedIds.clear();
      }
      state.confirmEmptyDelete = false;
      refreshResults();
    });
    summaryBar.append(toggleAllBtn);
    resultsWrapEl.append(summaryBar);

    const listEl = el('div', 'stm-fr-list');
    const showDiff = state.replacement !== '' && !isNoOpSameText();

    for (const item of lastScanResult.entries) {
      const checked = !state.deselectedIds.has(item.id);
      const row = el('div', `stm-fr-item${checked ? ' is-selected' : ' is-skipped'}`);

      const rowHead = el('div', 'stm-fr-item-head');
      const checkLabel = el('label', 'stm-fr-item-check');
      const cb = el('input', 'stm-fr-checkbox');
      cb.type = 'checkbox';
      cb.checked = checked;
      cb.addEventListener('change', () => {
        if (cb.checked) state.deselectedIds.delete(item.id);
        else state.deselectedIds.add(item.id);
        state.confirmEmptyDelete = false;
        row.classList.toggle('is-selected', cb.checked);
        row.classList.toggle('is-skipped', !cb.checked);
        const latest = computeSelectedStats();
        const latestAll = latest.selectedIds.length === lastScanResult.entries.length;
        const sumTxt = summaryBar.querySelector('.stm-fr-summary-text');
        if (sumTxt) {
          sumTxt.textContent = `命中 ${lastScanResult.totalEntries} 条 · 共 ${lastScanResult.totalMatches} 处（已选 ${latest.selectedIds.length} 条 / ${latest.selectedMatches} 处）`;
        }
        toggleAllBtn.textContent = latestAll ? '取消全选' : '全选';
        syncActionButton();
        renderConfirmBar();
      });

      const titleSpan = el('span', 'stm-fr-item-title', item.title);
      checkLabel.append(cb, titleSpan);

      if (!item.enabled) {
        checkLabel.append(el('span', 'stm-fr-item-status', '已停用'));
      } else if (isWorldbook) {
        checkLabel.append(
          el('span', `stm-wi-dot ${item.constant ? 'is-constant' : 'is-keyword'}`),
        );
      }

      const rowMeta = el('div', 'stm-fr-item-meta');
      rowMeta.append(el('span', 'stm-fr-item-count', `${item.matchCount} 处`));

      if (typeof onLocate === 'function') {
        const locBtn = el('button', 'stm-fr-locate-btn', '定位');
        locBtn.type = 'button';
        locBtn.title = `展开并滚动到「${item.title}」`;
        locBtn.addEventListener('click', () => {
          onLocate(item);
        });
        rowMeta.append(locBtn);
      }

      rowHead.append(checkLabel, rowMeta);
      row.append(rowHead);

      const snippetsBox = el('div', 'stm-fr-snippets');
      for (const field of item.fields) {
        for (const snip of field.snippets) {
          const snipRow = el('div', 'stm-fr-snippet-row');
          snipRow.append(
            el('span', 'stm-fr-field-tag', field.label),
            buildSnippetNode(snip, showDiff),
          );
          snippetsBox.append(snipRow);
        }
        if (field.overflowCount > 0) {
          snippetsBox.append(
            el('div', 'stm-fr-snippet-more', `${field.label}还有 ${field.overflowCount} 处匹配…`),
          );
        }
      }
      row.append(snippetsBox);
      listEl.append(row);
    }

    resultsWrapEl.append(listEl);
  }

  function buildPanelDom() {
    const doc = globalThis.document;
    const panel = el('div', 'stm-fr-panel');
    panel.dataset.stmFindReplace = mode;

    // 顶栏
    const head = el('div', 'stm-fr-head');
    const titleWrap = el('div', 'stm-fr-title-wrap');
    titleWrap.append(
      createIconNode(doc, 'repeat', 'stm-inline-svg'),
      el(
        'strong',
        'stm-fr-title',
        isWorldbook
          ? '全局查找并替换 · 世界书'
          : isGreetings
            ? '批量查找并替换 · 开场白'
            : '全局查找并替换 · 预设',
      ),
    );
    const closeBtn = el('button', 'stm-fr-close-btn');
    closeBtn.type = 'button';
    closeBtn.title = '收起查找替换';
    closeBtn.setAttribute('aria-label', '收起查找替换');
    closeBtn.append(createIconNode(doc, 'close', 'stm-inline-svg'));
    closeBtn.addEventListener('click', () => {
      state.open = false;
      state.confirmEmptyDelete = false;
      onClose?.();
    });
    head.append(titleWrap, closeBtn);
    panel.append(head);

    // 输入行 1：查找 + 区分大小写
    const findRow = el('div', 'stm-fr-input-row');
    const findWrap = el('div', 'stm-fr-input-wrap');
    findWrap.append(createIconNode(doc, 'search', 'stm-fr-input-icon'));
    findInputEl = el('input', 'stm-fr-input has-clear');
    findInputEl.type = 'text';
    findInputEl.placeholder = isWorldbook
      ? '查找（如打错的角色名、专有名词）…'
      : isGreetings
        ? '查找主开场白与全部备用开场白中的文字…'
        : '查找预设条目中的文字…';
    findInputEl.value = state.query;
    findClearBtnEl = el('button', 'stm-fr-input-clear');
    findClearBtnEl.type = 'button';
    findClearBtnEl.title = '清空查找词';
    findClearBtnEl.setAttribute('aria-label', '清空查找词');
    findClearBtnEl.append(createIconNode(doc, 'close', 'stm-inline-svg'));
    findClearBtnEl.hidden = !state.query;
    findInputEl.addEventListener('input', () => {
      state.query = findInputEl.value;
      state.confirmEmptyDelete = false;
      refreshResults();
    });
    findClearBtnEl.addEventListener('click', () => {
      state.query = '';
      state.deselectedIds.clear();
      state.confirmEmptyDelete = false;
      findInputEl.value = '';
      refreshResults();
      findInputEl.focus?.();
    });
    findWrap.append(findInputEl, findClearBtnEl);

    matchCaseBtnEl = el('button', `stm-fr-case-btn${state.matchCase ? ' is-active' : ''}`, 'Aa');
    matchCaseBtnEl.type = 'button';
    matchCaseBtnEl.title = '区分英文大小写';
    matchCaseBtnEl.setAttribute('aria-pressed', String(state.matchCase));
    matchCaseBtnEl.addEventListener('click', () => {
      state.matchCase = !state.matchCase;
      state.confirmEmptyDelete = false;
      refreshResults();
    });
    findRow.append(findWrap, matchCaseBtnEl);
    panel.append(findRow);

    // 输入行 2：替换为 + 执行替换按钮
    const repRow = el('div', 'stm-fr-input-row');
    const repWrap = el('div', 'stm-fr-input-wrap');
    repWrap.append(createIconNode(doc, 'edit', 'stm-fr-input-icon'));
    replaceInputEl = el('input', 'stm-fr-input');
    replaceInputEl.type = 'text';
    replaceInputEl.placeholder = '替换为（留空则删除匹配文字）…';
    replaceInputEl.value = state.replacement;
    replaceInputEl.addEventListener('input', () => {
      state.replacement = replaceInputEl.value;
      state.confirmEmptyDelete = false;
      refreshResults();
    });
    replaceInputEl.addEventListener('keydown', evt => {
      if (evt.key === 'Enter' && !evt.isComposing) {
        evt.preventDefault();
        replaceActionBtnEl?.click?.();
      }
    });
    repWrap.append(replaceInputEl);

    replaceActionBtnEl = el('button', 'stm-fr-apply-btn', '一键替换');
    replaceActionBtnEl.type = 'button';
    replaceActionBtnEl.addEventListener('click', () => {
      const { selectedMatches } = computeSelectedStats();
      if (!state.query || selectedMatches === 0 || isNoOpSameText()) return;
      if (state.replacement === '') {
        state.confirmEmptyDelete = true;
        renderConfirmBar();
        return;
      }
      executeReplace();
    });
    repRow.append(repWrap, replaceActionBtnEl);
    panel.append(repRow);

    // 范围勾选条（开场白仅含正文，无需多余范围复选框）
    if (!isGreetings) {
      const scopeRow = el('div', 'stm-fr-scopes');
      const scopeDefs = isWorldbook
        ? [
            { key: 'includeContent', label: '正文' },
            { key: 'includeTitle', label: '标题/备注' },
            { key: 'includeKeys', label: '关键词' },
            { key: 'includeDisabled', label: '含已停用' },
          ]
        : [
            { key: 'includeContent', label: '正文' },
            { key: 'includeTitle', label: '标题' },
            { key: 'includeDisabled', label: '含已关闭' },
          ];
      for (const def of scopeDefs) {
        const chip = el('label', `stm-fr-scope-chip${state[def.key] ? ' is-checked' : ''}`);
        const cb = el('input', 'stm-fr-scope-cb');
        cb.type = 'checkbox';
        cb.checked = Boolean(state[def.key]);
        cb.addEventListener('change', () => {
          state[def.key] = cb.checked;
          state.confirmEmptyDelete = false;
          chip.classList.toggle('is-checked', cb.checked);
          refreshResults();
        });
        chip.append(cb, el('span', '', def.label));
        scopeRow.append(chip);
      }
      panel.append(scopeRow);
    }

    confirmBarEl = el('div', 'stm-fr-confirm-bar');
    confirmBarEl.hidden = true;
    panel.append(confirmBarEl);

    feedbackBarEl = el('div', 'stm-fr-feedback-bar');
    feedbackBarEl.hidden = true;
    panel.append(feedbackBarEl);

    resultsWrapEl = el('div', 'stm-fr-results');
    panel.append(resultsWrapEl);

    rootEl = panel;
    refreshResults();
    return panel;
  }

  return {
    isOpen: () => state.open,
    setOpen(nextOpen, { focusFind = false } = {}) {
      state.open = Boolean(nextOpen);
      if (!state.open) {
        state.confirmEmptyDelete = false;
      }
      if (state.open && focusFind && findInputEl?.isConnected) {
        findInputEl.focus?.();
        findInputEl.select?.();
      }
    },
    toggle() {
      state.open = !state.open;
      state.confirmEmptyDelete = false;
      return state.open;
    },
    resetForTargetChange() {
      state.deselectedIds.clear();
      state.confirmEmptyDelete = false;
      state.lastResult = null;
      if (state.open && rootEl?.isConnected) {
        refreshResults();
      }
    },
    mountInto(slotEl, { focusFind = false } = {}) {
      if (!slotEl) return;
      if (!state.open) {
        slotEl.replaceChildren();
        slotEl.hidden = true;
        return;
      }
      slotEl.hidden = false;
      if (!rootEl || rootEl.parentNode !== slotEl) {
        slotEl.replaceChildren();
        const node = rootEl || buildPanelDom();
        slotEl.append(node);
      }
      if (findInputEl && findInputEl.value !== state.query) {
        findInputEl.value = state.query;
      }
      if (replaceInputEl && replaceInputEl.value !== state.replacement) {
        replaceInputEl.value = state.replacement;
      }
      refreshResults();
      if (focusFind && findInputEl) {
        findInputEl.focus?.();
        findInputEl.select?.();
      }
    },
    refresh() {
      if (state.open && rootEl?.isConnected) {
        refreshResults();
      }
    },
  };
}
