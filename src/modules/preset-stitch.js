/**
 * ST伴侣 (st-mate) · 预设馆「新旧对比与挑条缝合」纯逻辑引擎
 * 1. 支持读取库内任意已存预设或本地 .json 预设文件，绝不切换或污染当前正在使用的预设；
 * 2. 新旧对比：两阶段精准对齐（先按 identifier 匹配，再对未匹配自定义条目按唯一同名对齐），
 *    清晰区分「新增 / 已改 / 移除 / 未变」，附带逐行增删高亮 Diff 与核心生成参数差异；
 * 3. 挑条缝合：从来源预设自由勾选条目（支持搜索、仅看已开、正文预览），支持插到末尾/顶部/指定条目后，
 *    可选自动归入新建折叠分组（方便一键整组开关），自动防 ID 冲突与跳过系统占位槽。
 */

import {
  assignPromptToGroup,
  createCustomPromptEntry,
  createPresetPromptGroup,
  deleteCustomPromptEntry,
  readOrderedPromptEntries,
  readPresetPromptGroups,
  resolveActivePromptOrderBucket,
  sanitizePresetForImport,
  togglePromptEntryEnabled,
  updatePromptEntryFields,
} from './preset-backend.js?v=0.9.110';

const DIFF_LINE_LCS_CELL_LIMIT = 240000;
const DIFF_CONTEXT_LINES = 2;

function normalizeLineEndings(text) {
  return String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function normalizeTrimName(name) {
  return String(name ?? '').trim();
}

function readRawParam(obj, primaryKey, fallbackKey = '') {
  if (!obj || typeof obj !== 'object') return undefined;
  if (obj[primaryKey] !== undefined && obj[primaryKey] !== null) return obj[primaryKey];
  if (fallbackKey && obj[fallbackKey] !== undefined && obj[fallbackKey] !== null) {
    return obj[fallbackKey];
  }
  return undefined;
}

function formatParamDisplay(val, kind = 'number') {
  if (val === undefined || val === null || val === '') return '未设';
  if (kind === 'bool') return val ? '开启' : '关闭';
  if (kind === 'string') return String(val).trim() || '自动';
  const n = Number(val);
  if (!Number.isFinite(n)) return String(val);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
}

/**
 * 解析本地上传的预设 .json 文件文本，返回脱敏后的预设名称与标准对象（绝不写入宿主预设库）。
 */
export function parseLocalPresetJsonForStitch(rawText, fallbackFileName = '本地预设') {
  try {
    const sanitized = sanitizePresetForImport(String(rawText || ''), fallbackFileName);
    return {
      ok: true,
      name: sanitized.name,
      preset: sanitized.preset,
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || '不是有效的酒馆预设文件',
    };
  }
}

/**
 * 提取任意预设对象（宿主实时 chatCompletionSettings 或库内/本地预设 JSON）的规范条目清单与参数摘要。
 */
export function readPresetEntriesForStitch(
  presetObj,
  { isLiveHost = false, promptManager = null } = {},
) {
  if (!presetObj || typeof presetObj !== 'object') {
    return { entries: [], params: {}, enabledCount: 0, totalCount: 0 };
  }

  const ordered = readOrderedPromptEntries(presetObj, {
    promptManager: isLiveHost ? promptManager : null,
  });
  const groupState = readPresetPromptGroups(presetObj, {
    promptManager: isLiveHost ? promptManager : null,
  });
  const groupNameById = new Map(
    (groupState?.groups || []).map(g => [String(g.id), String(g.name || '')]),
  );
  const rawPromptById = new Map(
    (Array.isArray(presetObj.prompts) ? presetObj.prompts : [])
      .filter(p => p && typeof p.identifier === 'string')
      .map(p => [p.identifier, p]),
  );

  const entries = ordered.entries.map(item => {
    const raw = rawPromptById.get(item.identifier);
    const gid = groupState?.prompts?.[item.identifier]?.groupId || '';
    return {
      ...item,
      groupId: gid,
      groupName: gid ? groupNameById.get(gid) || '' : '',
      forbidOverrides: Boolean(raw?.forbid_overrides),
    };
  });

  const params = {
    maxContext: readRawParam(presetObj, 'openai_max_context'),
    maxTokens: readRawParam(presetObj, 'openai_max_tokens'),
    temperature: readRawParam(presetObj, isLiveHost ? 'temp_openai' : 'temperature', isLiveHost ? 'temperature' : 'temp_openai'),
    topP: readRawParam(presetObj, isLiveHost ? 'top_p_openai' : 'top_p', isLiveHost ? 'top_p' : 'top_p_openai'),
    freqPenalty: readRawParam(presetObj, isLiveHost ? 'freq_pen_openai' : 'frequency_penalty', isLiveHost ? 'frequency_penalty' : 'freq_pen_openai'),
    presPenalty: readRawParam(presetObj, isLiveHost ? 'pres_pen_openai' : 'presence_penalty', isLiveHost ? 'presence_penalty' : 'pres_pen_openai'),
    stream: readRawParam(presetObj, 'stream_openai'),
    reasoningEffort: readRawParam(presetObj, 'reasoning_effort'),
  };

  return {
    entries,
    params,
    enabledCount: ordered.enabledCount,
    totalCount: ordered.totalCount,
  };
}

/**
 * 轻量逐行增删 Diff（含自动折叠长段未变上下文，且在超大矩阵时降级为前后对比，杜绝手机端卡死）。
 * 返回数组元素：{ type: 'same' | 'add' | 'del' | 'skip', text: string, omittedCount?: number }
 */
export function computeLineDiff(oldText, newText, { contextLines = DIFF_CONTEXT_LINES } = {}) {
  const normOld = normalizeLineEndings(oldText);
  const normNew = normalizeLineEndings(newText);
  if (normOld === normNew) return [];

  const a = normOld ? normOld.split('\n') : [];
  const b = normNew ? normNew.split('\n') : [];

  // 裁剪首尾完全相同的行，缩小 LCS 计算规模
  let prefix = 0;
  const minLen = Math.min(a.length, b.length);
  while (prefix < minLen && a[prefix] === b[prefix]) {
    prefix += 1;
  }

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const aMid = a.slice(prefix, a.length - suffix);
  const bMid = b.slice(prefix, b.length - suffix);

  const rawOps = [];
  for (let i = 0; i < prefix; i += 1) {
    rawOps.push({ type: 'same', text: a[i] });
  }

  const m = aMid.length;
  const n = bMid.length;
  if (m === 0) {
    for (const line of bMid) rawOps.push({ type: 'add', text: line });
  } else if (n === 0) {
    for (const line of aMid) rawOps.push({ type: 'del', text: line });
  } else if (m * n > DIFF_LINE_LCS_CELL_LIMIT) {
    // 超大正文安全降级：逐行输出删旧增新，防止 O(m*n) 阻塞移动端主线程
    for (const line of aMid) rawOps.push({ type: 'del', text: line });
    for (const line of bMid) rawOps.push({ type: 'add', text: line });
  } else {
    const stride = n + 1;
    const dp = new Uint32Array((m + 1) * stride);
    for (let i = m - 1; i >= 0; i -= 1) {
      const rowOffset = i * stride;
      const nextRowOffset = (i + 1) * stride;
      for (let j = n - 1; j >= 0; j -= 1) {
        if (aMid[i] === bMid[j]) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
        } else {
          const down = dp[nextRowOffset + j];
          const right = dp[rowOffset + j + 1];
          dp[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (aMid[i] === bMid[j]) {
        rawOps.push({ type: 'same', text: aMid[i] });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
        rawOps.push({ type: 'del', text: aMid[i] });
        i += 1;
      } else {
        rawOps.push({ type: 'add', text: bMid[j] });
        j += 1;
      }
    }
    while (i < m) {
      rawOps.push({ type: 'del', text: aMid[i] });
      i += 1;
    }
    while (j < n) {
      rawOps.push({ type: 'add', text: bMid[j] });
      j += 1;
    }
  }

  for (let i = a.length - suffix; i < a.length; i += 1) {
    rawOps.push({ type: 'same', text: a[i] });
  }

  // 折叠连续长段未变行，仅保留每处变更上下 contextLines 行上下文
  const keep = new Uint8Array(rawOps.length);
  const ctx = Math.max(0, Number(contextLines) || 0);
  for (let i = 0; i < rawOps.length; i += 1) {
    if (rawOps[i].type !== 'same') {
      const start = Math.max(0, i - ctx);
      const end = Math.min(rawOps.length - 1, i + ctx);
      for (let k = start; k <= end; k += 1) {
        keep[k] = 1;
      }
    }
  }

  const compact = [];
  let omitted = 0;
  for (let i = 0; i < rawOps.length; i += 1) {
    if (keep[i]) {
      if (omitted > 0) {
        compact.push({ type: 'skip', text: `… 省略 ${omitted} 行未变内容 …`, omittedCount: omitted });
        omitted = 0;
      }
      compact.push(rawOps[i]);
    } else {
      omitted += 1;
    }
  }
  if (omitted > 0) {
    compact.push({ type: 'skip', text: `… 省略 ${omitted} 行未变内容 …`, omittedCount: omitted });
  }

  return compact;
}

const PARAM_DIFF_SPECS = Object.freeze([
  { key: 'maxContext', label: '上下文长度', kind: 'number' },
  { key: 'maxTokens', label: '最大回复', kind: 'number' },
  { key: 'temperature', label: '温度', kind: 'number' },
  { key: 'topP', label: 'Top P', kind: 'number' },
  { key: 'freqPenalty', label: '频率惩罚', kind: 'number' },
  { key: 'presPenalty', label: '存在惩罚', kind: 'number' },
  { key: 'stream', label: '流式传输', kind: 'bool' },
  { key: 'reasoningEffort', label: '推理强度', kind: 'string' },
]);

function compareParamValue(a, b, kind) {
  if (a === undefined && b === undefined) return true;
  if (kind === 'bool') return Boolean(a) === Boolean(b);
  if (kind === 'string') return String(a || '').trim() === String(b || '').trim();
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) {
    return Math.abs(na - nb) < 1e-6;
  }
  return String(a ?? '') === String(b ?? '');
}

/**
 * 对比「当前预设」与「目标/新版预设」的条目差异与核心生成参数差异。
 */
export function diffPresets(
  currentPresetObj,
  targetPresetObj,
  { currentIsLiveHost = true, promptManager = null } = {},
) {
  const curData = readPresetEntriesForStitch(currentPresetObj, {
    isLiveHost: currentIsLiveHost,
    promptManager,
  });
  const tgtData = readPresetEntriesForStitch(targetPresetObj, {
    isLiveHost: false,
    promptManager: null,
  });

  const curById = new Map(curData.entries.map(e => [e.identifier, e]));
  const tgtById = new Map(tgtData.entries.map(e => [e.identifier, e]));

  const matchedCurIds = new Set();
  const matchedTgtIds = new Set();
  const pairs = [];

  // 第一阶段：按 identifier 精确配对（保留目标预设顺序，方便对照新版阅读）
  for (const tgt of tgtData.entries) {
    const cur = curById.get(tgt.identifier);
    if (cur) {
      matchedCurIds.add(cur.identifier);
      matchedTgtIds.add(tgt.identifier);
      pairs.push({ cur, tgt, matchedBy: 'id' });
    }
  }

  // 第二阶段：对未匹配的自定义条目按唯一同名对齐（避免导出重写 UUID 后误报全删全增）
  const unmatchedCurByName = new Map();
  for (const cur of curData.entries) {
    if (matchedCurIds.has(cur.identifier) || cur.isMarker) continue;
    const key = normalizeTrimName(cur.name).toLowerCase();
    if (!key) continue;
    const list = unmatchedCurByName.get(key) || [];
    list.push(cur);
    unmatchedCurByName.set(key, list);
  }

  const unmatchedTgtByName = new Map();
  for (const tgt of tgtData.entries) {
    if (matchedTgtIds.has(tgt.identifier) || tgt.isMarker) continue;
    const key = normalizeTrimName(tgt.name).toLowerCase();
    if (!key) continue;
    const list = unmatchedTgtByName.get(key) || [];
    list.push(tgt);
    unmatchedTgtByName.set(key, list);
  }

  for (const [nameKey, tgtList] of unmatchedTgtByName.entries()) {
    const curList = unmatchedCurByName.get(nameKey);
    if (tgtList.length === 1 && curList && curList.length === 1) {
      const cur = curList[0];
      const tgt = tgtList[0];
      matchedCurIds.add(cur.identifier);
      matchedTgtIds.add(tgt.identifier);
      pairs.push({ cur, tgt, matchedBy: 'name' });
    }
  }

  const items = [];

  // 1) 目标预设中新增的条目（按目标预设顺序）
  for (const tgt of tgtData.entries) {
    if (matchedTgtIds.has(tgt.identifier)) continue;
    items.push({
      key: `add:${tgt.identifier}`,
      status: 'added',
      matchedBy: 'none',
      title: tgt.name,
      current: null,
      target: tgt,
      changes: ['目标预设新增'],
      contentChanged: true,
      enabledChanged: false,
      metaChanged: false,
      sortOrder: tgt.index,
    });
  }

  // 2) 成功配对的条目：区分 modified / unchanged
  for (const { cur, tgt, matchedBy } of pairs) {
    const contentChanged =
      !cur.isMarker &&
      normalizeLineEndings(cur.content) !== normalizeLineEndings(tgt.content);
    const enabledChanged = cur.enabled !== tgt.enabled;
    const roleChanged = !cur.isMarker && cur.role !== tgt.role;
    const nameChanged = normalizeTrimName(cur.name) !== normalizeTrimName(tgt.name);
    const positionChanged =
      !cur.isMarker &&
      (cur.injectionPosition !== tgt.injectionPosition ||
        (cur.injectionPosition === 1 &&
          (cur.injectionDepth !== tgt.injectionDepth ||
            cur.injectionOrder !== tgt.injectionOrder)));

    const changes = [];
    if (contentChanged) changes.push('正文已改');
    if (enabledChanged) changes.push(tgt.enabled ? '改为开启' : '改为停用');
    if (roleChanged) changes.push(`角色 ${cur.role}→${tgt.role}`);
    if (nameChanged) changes.push('标题已改');
    if (positionChanged) changes.push('插入位置已改');

    const isModified = changes.length > 0;
    items.push({
      key: `${isModified ? 'mod' : 'same'}:${cur.identifier}`,
      status: isModified ? 'modified' : 'unchanged',
      matchedBy,
      title: tgt.name || cur.name,
      current: cur,
      target: tgt,
      changes,
      contentChanged,
      enabledChanged,
      metaChanged: roleChanged || nameChanged || positionChanged,
      sortOrder: tgt.index,
    });
  }

  // 3) 仅当前预设存在、目标预设已移除的条目
  for (const cur of curData.entries) {
    if (matchedCurIds.has(cur.identifier)) continue;
    items.push({
      key: `rem:${cur.identifier}`,
      status: 'removed',
      matchedBy: 'none',
      title: cur.name,
      current: cur,
      target: null,
      changes: ['目标预设不含此条'],
      contentChanged: false,
      enabledChanged: false,
      metaChanged: false,
      sortOrder: 100000 + cur.index,
    });
  }

  // 按状态直观排序：已改 → 新增 → 移除 → 未变，同类按原顺序
  const statusRank = { modified: 0, added: 1, removed: 2, unchanged: 3 };
  items.sort((a, b) => {
    const r = statusRank[a.status] - statusRank[b.status];
    return r !== 0 ? r : a.sortOrder - b.sortOrder;
  });

  const counts = {
    added: items.filter(i => i.status === 'added').length,
    modified: items.filter(i => i.status === 'modified').length,
    removed: items.filter(i => i.status === 'removed').length,
    unchanged: items.filter(i => i.status === 'unchanged').length,
  };

  const paramDiffs = [];
  for (const spec of PARAM_DIFF_SPECS) {
    const curVal = curData.params[spec.key];
    const tgtVal = tgtData.params[spec.key];
    if (curVal === undefined && tgtVal === undefined) continue;
    if (!compareParamValue(curVal, tgtVal, spec.kind)) {
      paramDiffs.push({
        key: spec.key,
        label: spec.label,
        currentDisplay: formatParamDisplay(curVal, spec.kind),
        targetDisplay: formatParamDisplay(tgtVal, spec.kind),
      });
    }
  }

  return {
    items,
    counts,
    changedCount: counts.added + counts.modified + counts.removed,
    paramDiffs,
    currentTotal: curData.totalCount,
    targetTotal: tgtData.totalCount,
  };
}

/**
 * 将来源预设中选中的多条提示词条目安全缝合进当前预设。
 * - 自动跳过系统动态占位槽 (isMarker)；
 * - 支持插到末尾 / 顶部 / 指定条目后，严格保持选中条目的原有相对顺序；
 * - 可选自动新建折叠分组收纳，方便后续一键整组开关。
 */
export function stitchPromptEntriesIntoCurrent(
  currentOai,
  sourceEntries = [],
  {
    placement = 'end', // 'end' | 'start' | 'after'
    afterIdentifier = '',
    enableMode = 'keep', // 'keep' | 'enable' | 'disable'
    createGroup = false,
    groupName = '',
    fallbackPreset = null,
    promptManager = undefined,
  } = {},
) {
  if (!currentOai || typeof currentOai !== 'object') {
    return { ok: false, reason: 'no_host_settings', insertedCount: 0, createdIdentifiers: [], skippedMarkers: 0, group: null };
  }

  const bucket = resolveActivePromptOrderBucket(currentOai, { promptManager, ensureIfMissing: true });
  if (!bucket) {
    return { ok: false, reason: 'no_bucket', insertedCount: 0, createdIdentifiers: [], skippedMarkers: 0, group: null };
  }

  let skippedMarkers = 0;
  const stitchable = [];
  for (const entry of Array.isArray(sourceEntries) ? sourceEntries : []) {
    if (!entry || typeof entry !== 'object') continue;
    if (entry.isMarker || entry.marker) {
      skippedMarkers += 1;
      continue;
    }
    stitchable.push(entry);
  }

  if (stitchable.length === 0) {
    return {
      ok: false,
      reason: skippedMarkers > 0 ? 'only_markers' : 'empty_selection',
      insertedCount: 0,
      createdIdentifiers: [],
      skippedMarkers,
      group: null,
    };
  }

  let nextInsertIndex = -1;
  let anchorGroupMeta = null;
  if (placement === 'start') {
    nextInsertIndex = 0;
  } else if (placement === 'after' && afterIdentifier) {
    const idx = bucket.order.findIndex(item => item && item.identifier === afterIdentifier);
    nextInsertIndex = idx >= 0 ? idx + 1 : bucket.order.length;
    // 若用户选择「插到指定条目后面」且未勾选新建分组，提前记录目标条目当前所属分组，
    // 缝合后自动将新条目归入该原有分组（兼容 stmGroups 与 TT/柏宝箱范围型 entryGrouping 锚点扩展）。
    if (!createGroup && idx >= 0) {
      const beforeGroupState = readPresetPromptGroups(currentOai, { fallbackPreset, promptManager });
      const anchorGid = beforeGroupState?.prompts?.[afterIdentifier]?.groupId || '';
      if (anchorGid) {
        anchorGroupMeta = beforeGroupState.groups.find(g => g.id === anchorGid) || null;
      }
    }
  }

  const createdIdentifiers = [];
  for (const entry of stitchable) {
    const nextEnabled =
      enableMode === 'enable'
        ? true
        : enableMode === 'disable'
          ? false
          : Boolean(entry.enabled);

    const created = createCustomPromptEntry(
      currentOai,
      {
        name: entry.name || '缝合条目',
        role: entry.role || 'system',
        enabled: nextEnabled,
        content: typeof entry.content === 'string' ? entry.content : '',
        injection_position: entry.injectionPosition ?? entry.injection_position ?? 0,
        injection_depth: entry.injectionDepth ?? entry.injection_depth ?? 4,
        injection_order: entry.injectionOrder ?? entry.injection_order ?? 100,
      },
      { insertIndex: nextInsertIndex, promptManager },
    );

    if (created) {
      created.forbid_overrides = Boolean(entry.forbidOverrides ?? entry.forbid_overrides);
      const rawTrigger = entry.injectionTrigger ?? entry.injection_trigger;
      created.injection_trigger = Array.isArray(rawTrigger) ? [...rawTrigger] : [];
      createdIdentifiers.push(created.identifier);
      if (nextInsertIndex >= 0) {
        nextInsertIndex += 1;
      }
    }
  }

  let group = null;
  let inheritedGroup = null;
  if (createGroup && createdIdentifiers.length > 0) {
    const finalGroupName = String(groupName || '').trim().slice(0, 60) || '缝合条目';
    const gRes = createPresetPromptGroup(currentOai, finalGroupName, {
      initialPromptIds: createdIdentifiers,
      fallbackPreset,
      promptManager,
    });
    if (gRes.ok) {
      group = gRes.group;
    }
  } else if (!createGroup && anchorGroupMeta && createdIdentifiers.length > 0) {
    let assignedAny = false;
    for (const createdId of createdIdentifiers) {
      const aRes = assignPromptToGroup(currentOai, createdId, anchorGroupMeta.id, {
        fallbackPreset,
        promptManager,
        syncPromptOrder: false,
      });
      if (aRes?.ok) assignedAny = true;
    }
    if (assignedAny) {
      inheritedGroup = { id: anchorGroupMeta.id, name: anchorGroupMeta.name };
    }
  }

  return {
    ok: createdIdentifiers.length > 0,
    insertedCount: createdIdentifiers.length,
    createdIdentifiers,
    skippedMarkers,
    group,
    inheritedGroup,
  };
}

/**
 * 在「新旧对比」视图中，一键将单条差异同步至当前预设（支持新增移入、修改覆盖、移除删除）。
 */
export function applyDiffItemToCurrent(
  currentOai,
  diffItem,
  { promptManager = null } = {},
) {
  if (!currentOai || !diffItem) {
    return { ok: false, reason: 'invalid_args' };
  }

  if (diffItem.status === 'added' && diffItem.target) {
    if (diffItem.target.isMarker) {
      return { ok: false, reason: 'marker_protected' };
    }
    const res = stitchPromptEntriesIntoCurrent(currentOai, [diffItem.target], {
      placement: 'end',
      enableMode: 'keep',
      createGroup: false,
      promptManager,
    });
    return { ok: res.ok, action: 'added', identifier: res.createdIdentifiers[0] || '' };
  }

  if (diffItem.status === 'modified' && diffItem.current && diffItem.target) {
    let fieldOk = true;
    if (!diffItem.current.isMarker) {
      const res = updatePromptEntryFields(currentOai, diffItem.current.identifier, {
        name: diffItem.target.name,
        role: diffItem.target.role,
        content: diffItem.target.content,
        injectionPosition: diffItem.target.injectionPosition,
        injectionDepth: diffItem.target.injectionDepth,
        injectionOrder: diffItem.target.injectionOrder,
      });
      fieldOk = Boolean(res?.ok);
    }
    const toggled = togglePromptEntryEnabled(
      currentOai,
      diffItem.current.identifier,
      Boolean(diffItem.target.enabled),
      { promptManager },
    );
    return {
      ok: fieldOk && toggled !== null,
      action: 'updated',
      identifier: diffItem.current.identifier,
    };
  }

  if (diffItem.status === 'removed' && diffItem.current) {
    const res = deleteCustomPromptEntry(currentOai, diffItem.current.identifier);
    return {
      ok: Boolean(res?.ok),
      action: 'removed',
      reason: res?.reason || '',
      identifier: diffItem.current.identifier,
    };
  }

  return { ok: false, reason: 'no_change' };
}

/**
 * 判断解析后的 JSON 对象是否为酒馆世界书格式（含 entries 对象或数组，且不含预设 prompts 数组）。
 */
export function isWorldbookJsonShape(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  if (Array.isArray(obj.prompts)) return false;
  return Boolean(obj.entries && typeof obj.entries === 'object');
}

/**
 * 解析本地上传的世界书 .json 文件文本（只读入内存供挑条缝合，绝不写入宿主世界书库）。
 */
export function parseLocalWorldbookJsonForStitch(rawText, fallbackFileName = '本地世界书') {
  try {
    const parsed = JSON.parse(String(rawText || ''));
    if (!isWorldbookJsonShape(parsed)) {
      return { ok: false, error: '不是有效的酒馆世界书 JSON 文件' };
    }
    const cleanName = String(fallbackFileName || '本地世界书')
      .replace(/\.json$/i, '')
      .trim() || '本地世界书';
    return {
      ok: true,
      name: cleanName,
      bookData: parsed,
    };
  } catch {
    return { ok: false, error: '无法解析世界书 JSON 文件格式' };
  }
}

function mapWorldbookRoleToPresetRole(rawRole) {
  const num = Number(rawRole);
  if (num === 1) return { role: 'user', roleBadge: 'USER' };
  if (num === 2) return { role: 'assistant', roleBadge: 'AI' };
  return { role: 'system', roleBadge: 'SYS' };
}

/**
 * 将单条酒馆世界书条目规范转换为预设挑条缝合所需的条目结构。
 * - depthMode === 'preserve'：原本为 @D（position === 4）的条目保留注入深度与顺序，其余转为相对顺序；
 * - depthMode === 'relative'：全部转为按预设顺序发送（injectionPosition = 0）。
 */
export function convertWorldbookEntryToStitchEntry(
  entry,
  { depthMode = 'preserve', fallbackIndex = 0, groupId = '', groupName = '' } = {},
) {
  const src = entry && typeof entry === 'object' ? entry : {};
  const uid = src.uid ?? fallbackIndex;
  const keys = Array.isArray(src.key)
    ? src.key.map(k => String(k ?? '').trim()).filter(Boolean)
    : [];
  const rawComment = String(src.comment ?? '').trim();
  const displayName =
    rawComment || (keys.length > 0 ? `关键词：${keys[0]}` : `世界书条目 #${fallbackIndex + 1}`);
  const { role, roleBadge } = mapWorldbookRoleToPresetRole(src.role);
  const wbPosition = Number.isFinite(Number(src.position)) ? Number(src.position) : 0;
  const preserveAtDepth = depthMode !== 'relative' && wbPosition === 4;
  const injectionDepth = Number.isFinite(Number(src.depth)) ? Number(src.depth) : 4;
  const injectionOrder = Number.isFinite(Number(src.order)) ? Number(src.order) : 100;

  return {
    identifier: `wb_uid_${String(uid)}`,
    uid,
    name: displayName.slice(0, 120),
    role,
    roleBadge,
    enabled: !Boolean(src.disable),
    content: typeof src.content === 'string' ? src.content : '',
    isMarker: false,
    marker: false,
    injectionPosition: preserveAtDepth ? 1 : 0,
    injection_position: preserveAtDepth ? 1 : 0,
    injectionDepth,
    injection_depth: injectionDepth,
    injectionOrder,
    injection_order: injectionOrder,
    forbidOverrides: false,
    groupId: String(groupId || ''),
    groupName: String(groupName || ''),
    isWorldbookEntry: true,
    wbConstant: Boolean(src.constant),
    wbKeys: keys,
    wbPosition,
  };
}

/**
 * 提取任意世界书数据对象中的规范条目清单，供「预设挑条缝合」直接勾选与预览。
 */
export function readWorldbookEntriesForStitch(bookData, { depthMode = 'preserve' } = {}) {
  const rawEntries = bookData?.entries;
  if (!rawEntries || typeof rawEntries !== 'object') {
    return { entries: [], enabledCount: 0, totalCount: 0 };
  }

  const rawList = Array.isArray(rawEntries)
    ? rawEntries.map((item, idx) => ({ key: String(idx), entry: item }))
    : Object.entries(rawEntries).map(([key, item]) => ({ key, entry: item }));

  const valid = rawList.filter(x => x.entry && typeof x.entry === 'object');
  valid.sort((a, b) => {
    const da = Number.isFinite(Number(a.entry.displayIndex))
      ? Number(a.entry.displayIndex)
      : Number.MAX_SAFE_INTEGER;
    const db = Number.isFinite(Number(b.entry.displayIndex))
      ? Number(b.entry.displayIndex)
      : Number.MAX_SAFE_INTEGER;
    if (da !== db) return da - db;
    const oa = Number.isFinite(Number(a.entry.order)) ? Number(a.entry.order) : 100;
    const ob = Number.isFinite(Number(b.entry.order)) ? Number(b.entry.order) : 100;
    if (oa !== ob) return oa - ob;
    const ua = Number(a.entry.uid ?? a.key);
    const ub = Number(b.entry.uid ?? b.key);
    if (Number.isFinite(ua) && Number.isFinite(ub) && ua !== ub) return ua - ub;
    return String(a.key).localeCompare(String(b.key));
  });

  const stmGroups = bookData?.extensions?.stmEntryGroups;
  const groupNameById = new Map(
    (Array.isArray(stmGroups?.groups) ? stmGroups.groups : []).map(g => [
      String(g?.id || ''),
      String(g?.name || ''),
    ]),
  );
  const entryGroupMap =
    stmGroups?.entries && typeof stmGroups.entries === 'object' ? stmGroups.entries : {};

  let enabledCount = 0;
  const entries = valid.map((item, idx) => {
    const uidStr = String(item.entry.uid ?? item.key);
    const gid = String(entryGroupMap[uidStr]?.groupId || entryGroupMap[item.key]?.groupId || '');
    const gname = gid ? groupNameById.get(gid) || '' : '';
    const converted = convertWorldbookEntryToStitchEntry(item.entry, {
      depthMode,
      fallbackIndex: idx,
      groupId: gid,
      groupName: gname,
    });
    if (converted.enabled) enabledCount += 1;
    return converted;
  });

  return {
    entries,
    enabledCount,
    totalCount: entries.length,
  };
}

/**
 * 将选中的多条世界书条目直接转换为提示词条目并安全缝合进当前预设。
 * 兼容传入原始世界书条目对象或已转换的缝合条目对象，完整复用分组与锚点继承逻辑。
 */
export function stitchWorldbookEntriesIntoCurrent(
  currentOai,
  worldbookEntries = [],
  {
    placement = 'end',
    afterIdentifier = '',
    enableMode = 'enable', // 从世界书缝进预设时默认启用，也支持 'keep' | 'disable'
    depthMode = 'preserve', // 'preserve' | 'relative'
    createGroup = false,
    groupName = '',
    fallbackPreset = null,
    promptManager = undefined,
  } = {},
) {
  const normalized = (Array.isArray(worldbookEntries) ? worldbookEntries : [])
    .filter(item => item && typeof item === 'object')
    .map((item, idx) => {
      if (item.isWorldbookEntry) {
        const preserveAtDepth = depthMode !== 'relative' && Number(item.wbPosition) === 4;
        return {
          ...item,
          injectionPosition: preserveAtDepth ? 1 : 0,
          injection_position: preserveAtDepth ? 1 : 0,
        };
      }
      return convertWorldbookEntryToStitchEntry(item, { depthMode, fallbackIndex: idx });
    });

  return stitchPromptEntriesIntoCurrent(currentOai, normalized, {
    placement,
    afterIdentifier,
    enableMode,
    createGroup,
    groupName,
    fallbackPreset,
    promptManager,
  });
}
