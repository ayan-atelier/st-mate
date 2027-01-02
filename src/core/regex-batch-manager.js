/**
 * SillyTavern 伴侣 (st-mate) · 酒馆原生正则（全局 / 预设 / 局部）批量管理后端
 * 设计准则：
 * 1. 全程对齐酒馆官方 `scripts/extensions/regex/engine.js` 与 `SillyTavern.getContext()` 读写契约，完整覆盖「全局正则 / 预设正则 / 局部正则」三区；
 * 2. 绝不向正则对象注入任何多余私有字段，批量导出严格输出酒馆原生单条对象或数组 JSON，可直接回导酒馆；
 * 3. 批量启停、批量删除全部合并为单次持久化 + 原生面板 DOM 静默对齐 + 单次防抖聊天重载，彻底避免逐条触发连环刷新；
 * 4. 全局正则分组复用伴侣 `tidy.regexGroups` 数据源，与原生正则面板分类条 100% 互通。
 */

export const REGEX_BATCH_SCOPES = Object.freeze([
  { id: 'global', label: '全局正则' },
  { id: 'preset', label: '预设正则' },
  { id: 'scoped', label: '局部正则' },
]);

const VALID_SCOPE_SET = new Set(REGEX_BATCH_SCOPES.map(s => s.id));

const SCOPE_CONTAINER_IDS = Object.freeze({
  global: 'saved_regex_scripts',
  preset: 'saved_preset_scripts',
  scoped: 'saved_scoped_scripts',
});

const PLACEMENT_LABELS = Object.freeze({
  1: '用户输入',
  2: 'AI输出',
  3: '斜杠命令',
  5: '世界书',
  6: '推理',
});

let cachedHostRegexEngineMod = null;
let hostRegexEnginePromise = null;
let pendingReloadTimer = null;

function normalizeScope(scope) {
  return VALID_SCOPE_SET.has(scope) ? scope : 'global';
}

function resolveHostBaseHref(doc = globalThis.document, root = globalThis) {
  const candidates = [doc?.baseURI, root?.location?.href];
  for (const raw of candidates) {
    const str = String(raw || '').trim();
    if (/^(https?|tauri|capacitor|app):\/\//i.test(str)) {
      return str;
    }
  }
  return '';
}

/**
 * 预热酒馆原生 `scripts/extensions/regex/engine.js` 模块（浏览器/TT 环境生效，测试环境优雅回退 null）。
 */
export async function primeHostRegexEngineModule({
  engineModule = null,
  doc = globalThis.document,
  root = globalThis,
} = {}) {
  if (engineModule !== undefined && engineModule !== null) {
    cachedHostRegexEngineMod = engineModule;
    return cachedHostRegexEngineMod;
  }
  if (cachedHostRegexEngineMod) return cachedHostRegexEngineMod;
  const base = resolveHostBaseHref(doc, root);
  if (!base) return null;
  hostRegexEnginePromise ||= import(new URL('scripts/extensions/regex/engine.js', base).href)
    .then(mod => {
      cachedHostRegexEngineMod = mod || null;
      return cachedHostRegexEngineMod;
    })
    .catch(() => {
      hostRegexEnginePromise = null;
      return null;
    });
  return hostRegexEnginePromise;
}

function resolveEngineModule(explicitModule = null) {
  if (explicitModule !== undefined && explicitModule !== null) {
    return explicitModule;
  }
  return cachedHostRegexEngineMod;
}

function resolveEngineScriptType(scope, engineMod) {
  const types = engineMod?.SCRIPT_TYPES || {};
  if (scope === 'scoped') return types.SCOPED ?? 1;
  if (scope === 'preset') return types.PRESET ?? 2;
  return types.GLOBAL ?? 0;
}

function getScriptStableId(raw, index) {
  const id = String(raw?.id || '').trim();
  return id || `__stm_rx_idx_${index}`;
}

function cleanGroupName(raw) {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

function normalizeGroupsList(rawGroups) {
  const out = [];
  const seenIds = new Set();
  const seenNames = new Set();
  if (!Array.isArray(rawGroups)) return out;
  for (const item of rawGroups) {
    if (!item || typeof item !== 'object') continue;
    const name = cleanGroupName(item.name);
    if (!name) continue;
    const lowerName = name.toLowerCase();
    if (seenNames.has(lowerName)) continue;
    let id = String(item.id || '').trim().slice(0, 64);
    if (!id || seenIds.has(id)) {
      id = `rxg_${out.length + 1}_${Math.random().toString(36).slice(2, 7)}`;
    }
    seenIds.add(id);
    seenNames.add(lowerName);
    const members = [];
    const seenMembers = new Set();
    if (Array.isArray(item.members)) {
      for (const m of item.members) {
        const sid = String(m || '').trim().slice(0, 160);
        if (!sid || seenMembers.has(sid)) continue;
        seenMembers.add(sid);
        members.push(sid);
        if (members.length >= 500) break;
      }
    }
    out.push({ id, name, members });
    if (out.length >= 40) break;
  }
  return out;
}

function hasActiveChatSelection(ctx) {
  if (!ctx || typeof ctx !== 'object') return false;
  if (ctx.chatId) return true;
  if (ctx.groupId) return true;
  return ctx.characterId !== undefined && ctx.characterId !== null && ctx.characterId !== '';
}

function scheduleReloadCurrentChat(
  ctx,
  {
    reloadChat = true,
    debounceMs = 120,
    setTimer = globalThis.setTimeout?.bind(globalThis) || setTimeout,
    clearTimer = globalThis.clearTimeout?.bind(globalThis) || clearTimeout,
  } = {},
) {
  if (!reloadChat || !hasActiveChatSelection(ctx) || typeof ctx?.reloadCurrentChat !== 'function') {
    return;
  }
  if (debounceMs <= 0) {
    try {
      void ctx.reloadCurrentChat();
    } catch {
      // ignore reload error
    }
    return;
  }
  if (pendingReloadTimer) {
    try {
      clearTimer(pendingReloadTimer);
    } catch {
      // ignore
    }
    pendingReloadTimer = null;
  }
  pendingReloadTimer = setTimer(() => {
    pendingReloadTimer = null;
    try {
      void ctx.reloadCurrentChat();
    } catch {
      // ignore reload error
    }
  }, debounceMs);
}

function syncNativeRegexDom(scope, { toggledMap = null, deletedIds = null, doc = globalThis.document } = {}) {
  const containerId = SCOPE_CONTAINER_IDS[scope];
  if (!containerId || !doc) return;
  try {
    const container = doc.getElementById?.(containerId);
    if (!container || typeof container.querySelectorAll !== 'function') return;
    const rows = [...container.querySelectorAll('.regex-script-label')];
    for (const row of rows) {
      const rid = String(row?.id || '').trim();
      if (!rid) continue;
      if (deletedIds && deletedIds.has(rid)) {
        row.remove?.();
        continue;
      }
      if (toggledMap && toggledMap.has(rid)) {
        const wantEnabled = Boolean(toggledMap.get(rid));
        const cb = row.querySelector?.('.disable_regex');
        if (cb && 'checked' in cb) {
          // 酒馆原生 `.disable_regex` 勾选态表示「已停用 (disabled)」
          cb.checked = !wantEnabled;
        }
      }
    }
  } catch {
    // ignore native DOM sync error
  }
}

function resolveRawScopeContext(scope, { getContext, engineModule = null } = {}) {
  const safeScope = normalizeScope(scope);
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const engineMod = resolveEngineModule(engineModule);

  if (!ctx && !engineMod) {
    return {
      scope: safeScope,
      ctx: null,
      engineMod: null,
      available: false,
      writable: false,
      unavailableReason: 'no_context',
      scopeAllowed: true,
      scopeTargetName: '',
      presetApiId: '',
      presetName: '',
      presetManager: null,
      character: null,
      rawList: [],
    };
  }

  if (safeScope === 'global') {
    let rawList = [];
    if (Array.isArray(ctx?.extensionSettings?.regex)) {
      rawList = ctx.extensionSettings.regex;
    } else if (typeof engineMod?.getScriptsByType === 'function') {
      const fetched = engineMod.getScriptsByType(resolveEngineScriptType('global', engineMod));
      rawList = Array.isArray(fetched) ? fetched : [];
    }
    const writable = Boolean(
      typeof engineMod?.saveScriptsByType === 'function' ||
        (ctx && typeof ctx.extensionSettings === 'object' && ctx.extensionSettings !== null),
    );
    return {
      scope: safeScope,
      ctx,
      engineMod,
      available: true,
      writable,
      unavailableReason: '',
      scopeAllowed: true,
      scopeTargetName: '',
      presetApiId: '',
      presetName: '',
      presetManager: null,
      character: null,
      rawList,
    };
  }

  if (safeScope === 'preset') {
    const presetManager = typeof ctx?.getPresetManager === 'function' ? ctx.getPresetManager() : null;
    const presetApiId = String(
      presetManager?.apiId || engineMod?.getCurrentPresetAPI?.() || '',
    ).trim();
    const presetName = String(
      presetManager?.getSelectedPresetName?.() || engineMod?.getCurrentPresetName?.() || '',
    ).trim();

    let rawList = null;
    if (presetManager && typeof presetManager.readPresetExtensionField === 'function') {
      try {
        const fetched = presetManager.readPresetExtensionField({ path: 'regex_scripts' });
        rawList = Array.isArray(fetched) ? fetched : [];
      } catch {
        rawList = [];
      }
    } else if (typeof engineMod?.getScriptsByType === 'function') {
      try {
        const fetched = engineMod.getScriptsByType(resolveEngineScriptType('preset', engineMod));
        rawList = Array.isArray(fetched) ? fetched : [];
      } catch {
        rawList = [];
      }
    } else if (ctx?.chatCompletionSettings && typeof ctx.chatCompletionSettings === 'object') {
      const extScripts = ctx.chatCompletionSettings?.extensions?.regex_scripts;
      rawList = Array.isArray(extScripts) ? extScripts : [];
    }

    if (rawList === null) {
      return {
        scope: safeScope,
        ctx,
        engineMod,
        available: true,
        writable: false,
        unavailableReason: 'no_preset',
        scopeAllowed: true,
        scopeTargetName: presetName,
        presetApiId,
        presetName,
        presetManager,
        character: null,
        rawList: [],
      };
    }

    let scopeAllowed = true;
    if (presetApiId && presetName) {
      if (ctx?.extensionSettings) {
        scopeAllowed = Boolean(
          ctx.extensionSettings?.preset_allowed_regex?.[presetApiId]?.includes?.(presetName),
        );
      } else if (typeof engineMod?.isPresetScriptsAllowed === 'function') {
        scopeAllowed = Boolean(engineMod.isPresetScriptsAllowed(presetApiId, presetName));
      }
    }

    const writable = Boolean(
      typeof engineMod?.saveScriptsByType === 'function' ||
        typeof presetManager?.writePresetExtensionField === 'function' ||
        Boolean(ctx?.chatCompletionSettings),
    );

    return {
      scope: safeScope,
      ctx,
      engineMod,
      available: true,
      writable,
      unavailableReason: '',
      scopeAllowed,
      scopeTargetName: presetName,
      presetApiId,
      presetName,
      presetManager,
      character: null,
      rawList,
    };
  }

  // safeScope === 'scoped'
  if (ctx?.groupId) {
    return {
      scope: safeScope,
      ctx,
      engineMod,
      available: true,
      writable: false,
      unavailableReason: 'group_chat',
      scopeAllowed: false,
      scopeTargetName: '',
      presetApiId: '',
      presetName: '',
      presetManager: null,
      character: null,
      rawList: [],
    };
  }

  const hasChar = Boolean(
    ctx &&
      ctx.characterId !== undefined &&
      ctx.characterId !== null &&
      ctx.characterId !== '' &&
      ctx.characters?.[ctx.characterId],
  );
  if (!hasChar) {
    return {
      scope: safeScope,
      ctx,
      engineMod,
      available: true,
      writable: false,
      unavailableReason: 'no_character',
      scopeAllowed: false,
      scopeTargetName: '',
      presetApiId: '',
      presetName: '',
      presetManager: null,
      character: null,
      rawList: [],
    };
  }

  const character = ctx.characters[ctx.characterId];
  const charName = String(character?.name || '').trim();
  const scopedExt = character?.data?.extensions?.regex_scripts;
  let rawList = [];
  if (Array.isArray(scopedExt)) {
    rawList = scopedExt;
  } else if (typeof engineMod?.getScriptsByType === 'function') {
    try {
      const fetched = engineMod.getScriptsByType(resolveEngineScriptType('scoped', engineMod));
      rawList = Array.isArray(fetched) ? fetched : [];
    } catch {
      rawList = [];
    }
  }

  let scopeAllowed = true;
  if (character?.avatar) {
    if (ctx?.extensionSettings) {
      scopeAllowed = Boolean(
        ctx.extensionSettings?.character_allowed_regex?.includes?.(character.avatar),
      );
    } else if (typeof engineMod?.isScopedScriptsAllowed === 'function') {
      scopeAllowed = Boolean(engineMod.isScopedScriptsAllowed(character));
    }
  }

  const writable = Boolean(
    typeof engineMod?.saveScriptsByType === 'function' ||
      typeof ctx?.writeExtensionField === 'function' ||
      Boolean(character?.data),
  );

  return {
    scope: safeScope,
    ctx,
    engineMod,
    available: true,
    writable,
    unavailableReason: '',
    scopeAllowed,
    scopeTargetName: charName,
    presetApiId: '',
    presetName: '',
    presetManager: null,
    character,
    rawList,
  };
}

async function persistScopeScripts(scopeCtx, nextList) {
  const { scope, ctx, engineMod, presetManager, character } = scopeCtx;
  const list = Array.isArray(nextList) ? nextList : [];

  if (scope === 'global') {
    if (typeof engineMod?.saveScriptsByType === 'function') {
      await engineMod.saveScriptsByType(list, resolveEngineScriptType('global', engineMod));
    }
    if (ctx?.extensionSettings && ctx.extensionSettings.regex !== list) {
      ctx.extensionSettings.regex = list;
    }
    ctx?.saveSettingsDebounced?.();
    return;
  }

  if (scope === 'preset') {
    if (typeof engineMod?.saveScriptsByType === 'function') {
      await engineMod.saveScriptsByType(list, resolveEngineScriptType('preset', engineMod));
    } else if (presetManager && typeof presetManager.writePresetExtensionField === 'function') {
      await presetManager.writePresetExtensionField({ path: 'regex_scripts', value: list });
    } else if (ctx?.chatCompletionSettings && typeof ctx.chatCompletionSettings === 'object') {
      if (
        !ctx.chatCompletionSettings.extensions ||
        typeof ctx.chatCompletionSettings.extensions !== 'object'
      ) {
        ctx.chatCompletionSettings.extensions = {};
      }
      ctx.chatCompletionSettings.extensions.regex_scripts = list;
    }
    ctx?.saveSettingsDebounced?.();
    return;
  }

  // scoped
  if (typeof engineMod?.saveScriptsByType === 'function') {
    await engineMod.saveScriptsByType(list, resolveEngineScriptType('scoped', engineMod));
  } else if (typeof ctx?.writeExtensionField === 'function') {
    await ctx.writeExtensionField(ctx.characterId, 'regex_scripts', list);
  }
  if (character && typeof character === 'object') {
    if (!character.data || typeof character.data !== 'object') {
      character.data = {};
    }
    if (!character.data.extensions || typeof character.data.extensions !== 'object') {
      character.data.extensions = {};
    }
    character.data.extensions.regex_scripts = list;
  }
  ctx?.saveSettingsDebounced?.();
}

function summarizeModeLabel(raw) {
  const md = Boolean(raw?.markdownOnly);
  const pr = Boolean(raw?.promptOnly);
  if (md && !pr) return '仅显示';
  if (pr && !md) return '仅提示词';
  if (md && pr) return '显示+提示词';
  return '';
}

function summarizePlacements(raw) {
  if (!Array.isArray(raw?.placement) || raw.placement.length === 0) return [];
  const out = [];
  for (const code of raw.placement) {
    const label = PLACEMENT_LABELS[Number(code)];
    if (label && !out.includes(label)) out.push(label);
  }
  return out;
}

/**
 * 读取指定作用域（global / preset / scoped）的酒馆原生正则列表与统计。
 */
export function readRegexScopeScripts(
  scope = 'global',
  { getContext, engineModule = null, regexGroups = [] } = {},
) {
  const scopeCtx = resolveRawScopeContext(scope, { getContext, engineModule });
  if (!scopeCtx.available || scopeCtx.unavailableReason) {
    return {
      available: scopeCtx.available,
      writable: scopeCtx.writable,
      scope: scopeCtx.scope,
      unavailableReason: scopeCtx.unavailableReason,
      scopeAllowed: scopeCtx.scopeAllowed,
      scopeTargetName: scopeCtx.scopeTargetName,
      scripts: [],
      groups: [],
      enabledCount: 0,
      totalCount: 0,
    };
  }

  const normalizedGroups = scopeCtx.scope === 'global' ? normalizeGroupsList(regexGroups) : [];
  const itemGroupMap = new Map();
  for (const grp of normalizedGroups) {
    for (const sid of grp.members) {
      let arr = itemGroupMap.get(sid);
      if (!arr) {
        arr = [];
        itemGroupMap.set(sid, arr);
      }
      arr.push(grp);
    }
  }

  const scripts = [];
  const seenIds = new Set();
  for (let idx = 0; idx < scopeCtx.rawList.length; idx += 1) {
    const raw = scopeCtx.rawList[idx];
    if (!raw || typeof raw !== 'object') continue;
    const id = getScriptStableId(raw, idx);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    const disabled = Boolean(raw.disabled);
    const enabled = !disabled;
    const name = String(raw.scriptName || id).trim() || '未命名正则';
    const findRegex = String(raw.findRegex || '').trim().slice(0, 140);
    const modeLabel = summarizeModeLabel(raw);
    const placementLabels = summarizePlacements(raw);
    const matchedGroups = itemGroupMap.get(id) || [];
    scripts.push({
      id,
      name,
      findRegex,
      disabled,
      enabled,
      modeLabel,
      placementLabels,
      groupIds: matchedGroups.map(g => g.id),
      groupNames: matchedGroups.map(g => g.name),
      scope: scopeCtx.scope,
    });
  }

  const presentIds = new Set(scripts.map(s => s.id));
  const groups = normalizedGroups.map(g => ({
    id: g.id,
    name: g.name,
    scriptCount: g.members.filter(id => presentIds.has(id)).length,
  }));

  const enabledCount = scripts.filter(s => s.enabled).length;
  return {
    available: true,
    writable: scopeCtx.writable,
    scope: scopeCtx.scope,
    unavailableReason: '',
    scopeAllowed: scopeCtx.scopeAllowed,
    scopeTargetName: scopeCtx.scopeTargetName,
    scripts,
    groups,
    enabledCount,
    totalCount: scripts.length,
  };
}

/**
 * 批量启用 / 停用指定作用域的酒馆正则（单次持久化 + 原生 DOM 静默同步 + 单次防抖重载聊天）。
 */
export async function batchToggleRegexScripts(
  scope,
  targetIds,
  targetEnabled,
  {
    getContext,
    engineModule = null,
    doc = globalThis.document,
    reloadChat = true,
    debounceMs = 120,
    setTimer,
    clearTimer,
  } = {},
) {
  const idSet = new Set(
    (Array.isArray(targetIds) ? targetIds : [...(targetIds || [])])
      .map(id => String(id || '').trim())
      .filter(Boolean),
  );
  if (idSet.size === 0) {
    return { ok: true, changed: false, affectedCount: 0, affectedNames: [], reason: 'empty' };
  }

  const scopeCtx = resolveRawScopeContext(scope, { getContext, engineModule });
  if (!scopeCtx.available || scopeCtx.unavailableReason || !scopeCtx.writable) {
    return {
      ok: false,
      changed: false,
      affectedCount: 0,
      affectedNames: [],
      reason: scopeCtx.unavailableReason || 'not_writable',
    };
  }

  const wantEnabled = Boolean(targetEnabled);
  const wantDisabled = !wantEnabled;
  const affectedNames = [];
  const toggledMap = new Map();
  let changed = false;

  const nextList = scopeCtx.rawList.map((raw, idx) => {
    if (!raw || typeof raw !== 'object') return raw;
    const id = getScriptStableId(raw, idx);
    if (!idSet.has(id)) return raw;
    if (Boolean(raw.disabled) === wantDisabled) return raw;
    changed = true;
    raw.disabled = wantDisabled;
    toggledMap.set(id, wantEnabled);
    affectedNames.push(String(raw.scriptName || id).trim());
    return raw;
  });

  if (!changed) {
    return { ok: true, changed: false, affectedCount: 0, affectedNames: [], reason: 'already_aligned' };
  }

  try {
    await persistScopeScripts(scopeCtx, nextList);
  } catch (err) {
    return {
      ok: false,
      changed: false,
      affectedCount: 0,
      affectedNames: [],
      reason: 'write_failed',
      error: err?.message || String(err),
    };
  }

  syncNativeRegexDom(scopeCtx.scope, { toggledMap, doc });
  scheduleReloadCurrentChat(scopeCtx.ctx, { reloadChat, debounceMs, setTimer, clearTimer });

  return {
    ok: true,
    changed: true,
    affectedCount: affectedNames.length,
    affectedNames,
  };
}

/**
 * 批量删除指定作用域的酒馆正则（单次持久化 + 原生 DOM 移除 + 单次防抖重载聊天）。
 */
export async function batchDeleteRegexScripts(
  scope,
  targetIds,
  {
    getContext,
    engineModule = null,
    doc = globalThis.document,
    reloadChat = true,
    debounceMs = 120,
    setTimer,
    clearTimer,
  } = {},
) {
  const idSet = new Set(
    (Array.isArray(targetIds) ? targetIds : [...(targetIds || [])])
      .map(id => String(id || '').trim())
      .filter(Boolean),
  );
  if (idSet.size === 0) {
    return { ok: true, changed: false, deletedCount: 0, deletedNames: [], reason: 'empty' };
  }

  const scopeCtx = resolveRawScopeContext(scope, { getContext, engineModule });
  if (!scopeCtx.available || scopeCtx.unavailableReason || !scopeCtx.writable) {
    return {
      ok: false,
      changed: false,
      deletedCount: 0,
      deletedNames: [],
      reason: scopeCtx.unavailableReason || 'not_writable',
    };
  }

  const deletedNames = [];
  const deletedIds = new Set();
  const nextList = [];
  for (let idx = 0; idx < scopeCtx.rawList.length; idx += 1) {
    const raw = scopeCtx.rawList[idx];
    if (!raw || typeof raw !== 'object') continue;
    const id = getScriptStableId(raw, idx);
    if (idSet.has(id)) {
      deletedIds.add(id);
      deletedNames.push(String(raw.scriptName || id).trim());
    } else {
      nextList.push(raw);
    }
  }

  if (deletedNames.length === 0) {
    return { ok: true, changed: false, deletedCount: 0, deletedNames: [], reason: 'not_found' };
  }

  try {
    await persistScopeScripts(scopeCtx, nextList);
  } catch (err) {
    return {
      ok: false,
      changed: false,
      deletedCount: 0,
      deletedNames: [],
      reason: 'write_failed',
      error: err?.message || String(err),
    };
  }

  syncNativeRegexDom(scopeCtx.scope, { deletedIds, doc });
  scheduleReloadCurrentChat(scopeCtx.ctx, { reloadChat, debounceMs, setTimer, clearTimer });

  return {
    ok: true,
    changed: true,
    deletedCount: deletedNames.length,
    deletedNames,
  };
}

/**
 * 收集勾选正则用于导出为酒馆原生 JSON（深拷贝纯净对象，不带任何私有辅助字段）。
 */
export function collectRegexScriptsForExport(
  scope,
  targetIds,
  { getContext, engineModule = null } = {},
) {
  const idSet = new Set(
    (Array.isArray(targetIds) ? targetIds : [...(targetIds || [])])
      .map(id => String(id || '').trim())
      .filter(Boolean),
  );
  if (idSet.size === 0) return [];
  const scopeCtx = resolveRawScopeContext(scope, { getContext, engineModule });
  if (!scopeCtx.available || scopeCtx.unavailableReason) return [];

  const out = [];
  for (let idx = 0; idx < scopeCtx.rawList.length; idx += 1) {
    const raw = scopeCtx.rawList[idx];
    if (!raw || typeof raw !== 'object') continue;
    const id = getScriptStableId(raw, idx);
    if (!idSet.has(id)) continue;
    try {
      out.push(JSON.parse(JSON.stringify(raw)));
    } catch {
      out.push({ ...raw });
    }
  }
  return out;
}

/**
 * 开启或关闭当前预设 / 当前角色卡的正则总开关（`preset_allowed_regex` / `character_allowed_regex`）。
 */
export function setRegexScopeAllowed(
  scope,
  allowed,
  {
    getContext,
    engineModule = null,
    doc = globalThis.document,
    reloadChat = true,
    debounceMs = 120,
    setTimer,
    clearTimer,
  } = {},
) {
  const safeScope = normalizeScope(scope);
  if (safeScope === 'global') {
    return { ok: true, allowed: true };
  }
  const scopeCtx = resolveRawScopeContext(safeScope, { getContext, engineModule });
  if (!scopeCtx.available || scopeCtx.unavailableReason) {
    return { ok: false, reason: scopeCtx.unavailableReason || 'unavailable' };
  }

  const wantAllowed = Boolean(allowed);
  const { ctx, engineMod } = scopeCtx;

  if (safeScope === 'preset') {
    const { presetApiId, presetName } = scopeCtx;
    if (!presetApiId || !presetName) {
      return { ok: false, reason: 'no_preset' };
    }
    if (wantAllowed && typeof engineMod?.allowPresetScripts === 'function') {
      engineMod.allowPresetScripts(presetApiId, presetName);
    } else if (!wantAllowed && typeof engineMod?.disallowPresetScripts === 'function') {
      engineMod.disallowPresetScripts(presetApiId, presetName);
    }
    if (ctx?.extensionSettings) {
      if (
        !ctx.extensionSettings.preset_allowed_regex ||
        typeof ctx.extensionSettings.preset_allowed_regex !== 'object'
      ) {
        ctx.extensionSettings.preset_allowed_regex = {};
      }
      if (!Array.isArray(ctx.extensionSettings.preset_allowed_regex[presetApiId])) {
        ctx.extensionSettings.preset_allowed_regex[presetApiId] = [];
      }
      const arr = ctx.extensionSettings.preset_allowed_regex[presetApiId];
      const idx = arr.indexOf(presetName);
      if (wantAllowed && idx === -1) arr.push(presetName);
      else if (!wantAllowed && idx !== -1) arr.splice(idx, 1);
    }
    const toggleEl = doc?.getElementById?.('regex_preset_toggle');
    if (toggleEl && 'checked' in toggleEl) toggleEl.checked = wantAllowed;
    ctx?.saveSettingsDebounced?.();
    scheduleReloadCurrentChat(ctx, { reloadChat, debounceMs, setTimer, clearTimer });
    return { ok: true, allowed: wantAllowed };
  }

  // scoped
  const avatar = String(scopeCtx.character?.avatar || '').trim();
  if (!avatar) {
    return { ok: false, reason: 'no_character' };
  }
  if (wantAllowed && typeof engineMod?.allowScopedScripts === 'function') {
    engineMod.allowScopedScripts(scopeCtx.character);
  } else if (!wantAllowed && typeof engineMod?.disallowScopedScripts === 'function') {
    engineMod.disallowScopedScripts(scopeCtx.character);
  }
  if (ctx?.extensionSettings) {
    if (!Array.isArray(ctx.extensionSettings.character_allowed_regex)) {
      ctx.extensionSettings.character_allowed_regex = [];
    }
    const arr = ctx.extensionSettings.character_allowed_regex;
    const idx = arr.indexOf(avatar);
    if (wantAllowed && idx === -1) arr.push(avatar);
    else if (!wantAllowed && idx !== -1) arr.splice(idx, 1);
  }
  const toggleEl = doc?.getElementById?.('regex_scoped_toggle');
  if (toggleEl && 'checked' in toggleEl) toggleEl.checked = wantAllowed;
  ctx?.saveSettingsDebounced?.();
  scheduleReloadCurrentChat(ctx, { reloadChat, debounceMs, setTimer, clearTimer });
  return { ok: true, allowed: wantAllowed };
}

/**
 * 批量将勾选的全局正则归入已有分组、现场新建分组或移出所有分组 (`targetGroupId === '__ungroup__'`)。
 * 返回更新后的 `tidy.regexGroups` 纯净数组（与 `regex-organizer.js` 100% 同构）。
 */
export function batchAssignGlobalRegexGroup(
  rawGroups,
  targetIds,
  targetGroupId = '',
  { newGroupName = '' } = {},
) {
  const idList = [
    ...new Set(
      (Array.isArray(targetIds) ? targetIds : [...(targetIds || [])])
        .map(id => String(id || '').trim())
        .filter(Boolean),
    ),
  ];
  const groups = normalizeGroupsList(rawGroups);
  if (idList.length === 0) {
    return { ok: false, reason: 'empty', movedCount: 0, targetName: '', groups };
  }

  const idSet = new Set(idList);
  const cleanNewName = cleanGroupName(newGroupName);
  const wantUngroup = targetGroupId === '__ungroup__' && !cleanNewName;
  const wantGroupId = !cleanNewName && !wantUngroup ? String(targetGroupId || '').trim() : '';

  if (!wantUngroup && !wantGroupId && !cleanNewName) {
    return { ok: false, reason: 'no_target', movedCount: 0, targetName: '', groups };
  }

  if (wantUngroup) {
    let removedAny = 0;
    const nextGroups = groups.map(g => {
      const kept = g.members.filter(m => !idSet.has(m));
      if (kept.length !== g.members.length) {
        removedAny += g.members.length - kept.length;
        return { ...g, members: kept };
      }
      return g;
    });
    return {
      ok: true,
      movedCount: idList.length,
      removedLinks: removedAny,
      targetName: '未分组',
      groups: nextGroups,
    };
  }

  if (cleanNewName) {
    const existing = groups.find(g => g.name.toLowerCase() === cleanNewName.toLowerCase());
    if (existing) {
      const merged = [...existing.members];
      for (const sid of idList) {
        if (!merged.includes(sid) && merged.length < 500) merged.push(sid);
      }
      const nextGroups = groups.map(g => (g.id === existing.id ? { ...g, members: merged } : g));
      return {
        ok: true,
        movedCount: idList.length,
        targetName: existing.name,
        groups: nextGroups,
      };
    }
    if (groups.length >= 40) {
      return { ok: false, reason: 'limit', movedCount: 0, targetName: '', groups };
    }
    const created = {
      id: `rxg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanNewName,
      members: idList.slice(0, 500),
    };
    return {
      ok: true,
      movedCount: idList.length,
      targetName: created.name,
      groups: [...groups, created],
    };
  }

  const target = groups.find(g => g.id === wantGroupId);
  if (!target) {
    return { ok: false, reason: 'not_found', movedCount: 0, targetName: '', groups };
  }
  const merged = [...target.members];
  for (const sid of idList) {
    if (!merged.includes(sid) && merged.length < 500) merged.push(sid);
  }
  const nextGroups = groups.map(g => (g.id === target.id ? { ...g, members: merged } : g));
  return {
    ok: true,
    movedCount: idList.length,
    targetName: target.name,
    groups: nextGroups,
  };
}

function generateRegexUuid() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `stm_rx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * 解析导入的酒馆正则 JSON（兼容单条正则对象、数组、以及 { regex_scripts / scripts / regex } 包装结构）。
 */
export function parseRegexImportPayload(rawInput) {
  let list = [];
  if (Array.isArray(rawInput)) {
    list = rawInput;
  } else if (rawInput && typeof rawInput === 'object') {
    if (Array.isArray(rawInput.regex_scripts)) list = rawInput.regex_scripts;
    else if (Array.isArray(rawInput.scripts)) list = rawInput.scripts;
    else if (Array.isArray(rawInput.regex)) list = rawInput.regex;
    else list = [rawInput];
  }

  const valid = [];
  let skipped = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      skipped += 1;
      continue;
    }
    const hasName = typeof item.scriptName === 'string' && item.scriptName.trim().length > 0;
    const hasFind = typeof item.findRegex === 'string';
    const hasPlacement = Array.isArray(item.placement);
    if (!hasName && !hasFind && !hasPlacement) {
      skipped += 1;
      continue;
    }
    const normalized = {
      ...item,
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : generateRegexUuid(),
      scriptName: String(item.scriptName || '导入正则').trim(),
      findRegex: typeof item.findRegex === 'string' ? item.findRegex : '',
      replaceString: typeof item.replaceString === 'string' ? item.replaceString : '',
      trimStrings: Array.isArray(item.trimStrings) ? item.trimStrings.map(s => String(s ?? '')) : [],
      placement: Array.isArray(item.placement) ? item.placement.map(n => Number(n)).filter(Number.isFinite) : [2],
      disabled: Boolean(item.disabled),
      markdownOnly: Boolean(item.markdownOnly),
      promptOnly: Boolean(item.promptOnly),
      runOnEdit: Boolean(item.runOnEdit),
      substituteRegex: Number.isFinite(Number(item.substituteRegex)) ? Number(item.substituteRegex) : 0,
      minDepth: item.minDepth === null || item.minDepth === undefined || item.minDepth === '' ? null : Number(item.minDepth),
      maxDepth: item.maxDepth === null || item.maxDepth === undefined || item.maxDepth === '' ? null : Number(item.maxDepth),
    };
    valid.push(normalized);
  }
  return { scripts: valid, skipped };
}

/**
 * 将解析后的正则条目批量导入指定作用域（global / preset / scoped），同名或同 ID 原位更新，其余追加。
 */
export async function importRegexScriptsToScope(
  scope,
  rawItems,
  { getContext, engineModule = null, reloadChat = true, doc = globalThis.document } = {},
) {
  const safeScope = normalizeScope(scope);
  const scopeCtx = resolveRawScopeContext(safeScope, { getContext, engineModule });
  if (!scopeCtx.available || !scopeCtx.writable || scopeCtx.unavailableReason) {
    return {
      ok: false,
      reason: scopeCtx.unavailableReason || 'not_writable',
      added: 0,
      updated: 0,
      skipped: 0,
      total: 0,
      names: [],
      scopePaused: false,
    };
  }

  const parsed = parseRegexImportPayload(rawItems);
  if (parsed.scripts.length === 0) {
    return {
      ok: false,
      reason: 'no_valid_regex',
      added: 0,
      updated: 0,
      skipped: parsed.skipped,
      total: 0,
      names: [],
      scopePaused: safeScope !== 'global' && !scopeCtx.scopeAllowed,
    };
  }

  const nextList = Array.isArray(scopeCtx.rawList) ? scopeCtx.rawList.map(item => (item && typeof item === 'object' ? { ...item } : item)) : [];
  let added = 0;
  let updated = 0;
  const names = [];

  for (const incoming of parsed.scripts) {
    const idx = nextList.findIndex(
      existing =>
        existing &&
        typeof existing === 'object' &&
        ((incoming.id && String(existing.id || '').trim() === incoming.id) ||
          (incoming.scriptName && String(existing.scriptName || '').trim() === incoming.scriptName)),
    );
    if (idx >= 0) {
      const keepId = String(nextList[idx]?.id || '').trim() || incoming.id;
      nextList[idx] = { ...nextList[idx], ...incoming, id: keepId };
      updated += 1;
    } else {
      nextList.push(incoming);
      added += 1;
    }
    names.push(incoming.scriptName);
  }

  await persistScopeScripts(scopeCtx, nextList);
  scheduleReloadCurrentChat(scopeCtx.ctx, { reloadChat });

  return {
    ok: true,
    added,
    updated,
    skipped: parsed.skipped,
    total: added + updated,
    names,
    scopePaused: safeScope !== 'global' && !scopeCtx.scopeAllowed,
  };
}
