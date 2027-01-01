/**
 * SillyTavern 伴侣 (st-mate) · 预设场景快照引擎 (preset-scene-snapshots.js)
 * 设计准则：
 * 1. 以「当前预设的提示词条目开关 + 预设内置正则开关」为核心，允许保存时自由勾选附带：
 *    - 全局世界书开关（复用 char-world-backend 原子批写）
 *    - 全局正则开关（复用 theme-binding 幂等同步）
 *    - 酒馆助手全局脚本开关（如小手机 / 状态栏 / 悬浮窗脚本，复用 theme-binding 幂等同步）
 * 2. 仅存储极轻量开关 ID 映射表，零全文复制，30 份快照总计仅数 KB，绝不膨胀 settings.json；
 * 3. 新增未收录的条目/正则/脚本保持原状、已删除项安全跳过；自动随一键配置备份导出/导入并在「仅重置界面与开关」时完整保留。
 */

import {
  applyWorldToggleSnapshot,
  resolveWorldInfoActivationState,
} from './char-world-backend.js?v=1.1.36';
import {
  getHostPresetState,
  readOrderedPromptEntries,
  resolveActivePromptOrderBucket,
  saveHostPreset,
  selectHostPresetByName,
} from './preset-backend.js?v=1.1.43';
import {
  applyGlobalRegexStates,
  applyTavernHelperScriptStates,
  readHostGlobalRegexScripts,
  readHostTavernHelperGlobalScripts,
} from './theme-binding.js?v=1.1.58';

export const MAX_PRESET_SCENE_SNAPSHOTS = 30;

function formatSnapshotDefaultTime(ts) {
  try {
    const d = new Date(ts);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '快照';
  }
}

function readPresetEmbeddedRegexStates(oaiSettings) {
  const out = {};
  const list = oaiSettings?.extensions?.regex_scripts;
  if (!Array.isArray(list)) return out;
  let count = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '').trim().slice(0, 120);
    if (!id) continue;
    out[id] = !Boolean(item.disabled);
    count += 1;
    if (count >= 200) break;
  }
  return out;
}

/**
 * 捕获当前预设场景快照（预设条目开关 + 预设内置正则开关 + 可选全局世界书 / 全局正则 / 酒馆助手全局脚本开关）。
 */
export function capturePresetSceneSnapshot({
  name = '',
  presetName = '',
  oaiSettings = null,
  includeGlobalWorlds = true,
  includeGlobalRegex = true,
  includeGlobalScripts = true,
  getContext,
  doc = globalThis.document,
  root = globalThis,
  worldInfoModule = null,
  now = Date.now(),
} = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const oai =
    oaiSettings && typeof oaiSettings === 'object'
      ? oaiSettings
      : ctx?.chatCompletionSettings && typeof ctx.chatCompletionSettings === 'object'
        ? ctx.chatCompletionSettings
        : null;
  const hostPresetName =
    String(presetName || '').trim() ||
    String(getHostPresetState({ getContext, doc })?.activePreset || '').trim();
  const cleanPreset = hostPresetName.slice(0, 200);

  const promptStates = {};
  if (oai) {
    const orderedRes = readOrderedPromptEntries(oai);
    const orderedEntries = Array.isArray(orderedRes)
      ? orderedRes
      : Array.isArray(orderedRes?.entries)
        ? orderedRes.entries
        : [];
    let count = 0;
    for (const item of orderedEntries) {
      const id = String(item?.identifier || '').trim().slice(0, 120);
      if (!id) continue;
      promptStates[id] = Boolean(item.enabled);
      count += 1;
      if (count >= 600) break;
    }
  }

  const presetRegexStates = readPresetEmbeddedRegexStates(oai);

  let globalBooks = [];
  if (includeGlobalWorlds) {
    const activation = resolveWorldInfoActivationState({ getContext, worldInfoModule, doc });
    globalBooks = [
      ...new Set(
        (Array.isArray(activation?.globalBooks) ? activation.globalBooks : [])
          .map(n => String(n || '').trim())
          .filter(Boolean),
      ),
    ].slice(0, 200);
  }

  const globalRegexStates = {};
  if (includeGlobalRegex) {
    const rxInfo = readHostGlobalRegexScripts({ getContext });
    let count = 0;
    for (const rx of rxInfo.regexes || []) {
      const id = String(rx?.id || '').trim().slice(0, 120);
      if (!id) continue;
      globalRegexStates[id] = Boolean(rx.enabled);
      count += 1;
      if (count >= 300) break;
    }
  }

  const globalScriptStates = {};
  if (includeGlobalScripts) {
    const scInfo = readHostTavernHelperGlobalScripts({ root, getContext });
    let count = 0;
    for (const sc of scInfo.scripts || []) {
      const id = String(sc?.id || '').trim().slice(0, 120);
      if (!id) continue;
      globalScriptStates[id] = Boolean(sc.enabled);
      count += 1;
      if (count >= 300) break;
    }
  }

  const ts = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const baseLabel = cleanPreset ? cleanPreset.slice(0, 22) : '当前预设';
  const cleanName =
    String(name || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 48) || `${baseLabel} · ${formatSnapshotDefaultTime(ts)}`;
  const id = `psnap_${ts.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  return {
    id,
    name: cleanName,
    presetName: cleanPreset,
    promptStates,
    presetRegexStates,
    includeGlobalWorlds: Boolean(includeGlobalWorlds),
    globalBooks,
    includeGlobalRegex: Boolean(includeGlobalRegex),
    globalRegexStates,
    includeGlobalScripts: Boolean(includeGlobalScripts),
    globalScriptStates,
    updatedAt: ts,
  };
}

export function upsertPresetSceneSnapshot(presetStudio = {}, snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.id) {
    return { ok: false, presetStudio };
  }
  const prev = Array.isArray(presetStudio?.sceneSnapshots) ? presetStudio.sceneSnapshots : [];
  const filtered = prev.filter(s => s && s.id !== snapshot.id);
  const nextList = [snapshot, ...filtered].slice(0, MAX_PRESET_SCENE_SNAPSHOTS);
  return {
    ok: true,
    snapshot,
    presetStudio: {
      ...presetStudio,
      sceneSnapshots: nextList,
    },
  };
}

export function renamePresetSceneSnapshot(presetStudio = {}, snapshotId = '', nextName = '') {
  const id = String(snapshotId || '').trim();
  const cleanName = String(nextName || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  if (!id || !cleanName) return { ok: false, reason: 'invalid', presetStudio };
  const prev = Array.isArray(presetStudio?.sceneSnapshots) ? presetStudio.sceneSnapshots : [];
  let changed = false;
  const nextList = prev.map(s => {
    if (s && s.id === id) {
      changed = true;
      return { ...s, name: cleanName };
    }
    return s;
  });
  return {
    ok: changed,
    presetStudio: {
      ...presetStudio,
      sceneSnapshots: nextList,
    },
  };
}

export function deletePresetSceneSnapshot(presetStudio = {}, snapshotId = '') {
  const id = String(snapshotId || '').trim();
  if (!id) return { ok: false, presetStudio };
  const prev = Array.isArray(presetStudio?.sceneSnapshots) ? presetStudio.sceneSnapshots : [];
  const nextList = prev.filter(s => s && s.id !== id);
  return {
    ok: nextList.length !== prev.length,
    presetStudio: {
      ...presetStudio,
      sceneSnapshots: nextList,
    },
  };
}

/**
 * 一键恢复预设场景快照：
 * - `scope === 'all'`（默认）：依次对齐目标预设（若不在该预设则先切回）→ 恢复预设条目与内置正则开关 → 恢复勾选的全局世界书 / 全局正则 / 酒馆助手全局脚本开关；
 * - `scope === 'preset_only'`：仅恢复预设条目与预设内置正则开关，不改动全局世界书、全局正则与酒馆助手脚本。
 */
export async function applyPresetSceneSnapshot(
  snapshot,
  {
    scope = 'all',
    getContext,
    store = null,
    doc = globalThis.document,
    root = globalThis,
    worldInfoModule = null,
    openAiModule = null,
    selectPresetImpl = null,
    savePresetImpl = null,
    syncHostPromptsImpl = null,
    applyGlobalWorldImpl = null,
    applyGlobalRegexImpl = null,
    applyGlobalScriptsImpl = null,
  } = {},
) {
  if (!snapshot || typeof snapshot !== 'object') {
    return { ok: false, reason: 'invalid_snapshot' };
  }
  const applyScope = scope === 'preset_only' ? 'preset_only' : 'all';
  const wantGlobals = applyScope === 'all';
  const snapPresetName = String(snapshot.presetName || '').trim();

  let switchedPreset = false;
  let presetMissing = false;
  let promptsChanged = 0;
  let presetRegexChanged = 0;

  const hostState = getHostPresetState({ getContext, doc });
  const currentPresetName = String(hostState?.activePreset || '').trim();

  // 1. 如快照绑定了特定预设且当前不在此预设，尝试安全切过去
  if (snapPresetName && snapPresetName !== currentPresetName) {
    const existsInHost =
      Array.isArray(hostState?.presetNames) && hostState.presetNames.includes(snapPresetName);
    if (!existsInHost && typeof selectPresetImpl !== 'function') {
      presetMissing = true;
    } else {
      const sw =
        typeof selectPresetImpl === 'function'
          ? await selectPresetImpl(snapPresetName)
          : await selectHostPresetByName(snapPresetName, { getContext, store, doc, openAiModule });
      if (sw?.ok) {
        switchedPreset = true;
      } else {
        presetMissing = true;
      }
    }
  }

  // 2. 恢复当前预设提示词条目开关 + 预设内置正则开关
  if (!presetMissing) {
    const ctx = typeof getContext === 'function' ? getContext() : null;
    const oai =
      ctx?.chatCompletionSettings && typeof ctx.chatCompletionSettings === 'object'
        ? ctx.chatCompletionSettings
        : openAiModule?.oai_settings && typeof openAiModule.oai_settings === 'object'
          ? openAiModule.oai_settings
          : null;

    if (oai) {
      const snapPromptStates =
        snapshot.promptStates && typeof snapshot.promptStates === 'object'
          ? snapshot.promptStates
          : {};
      if (Object.keys(snapPromptStates).length > 0) {
        const bucket = resolveActivePromptOrderBucket(oai);
        const orderArr = Array.isArray(bucket?.order) ? bucket.order : [];
        for (const item of orderArr) {
          if (!item || typeof item !== 'object') continue;
          const id = String(item.identifier || '').trim();
          if (!id || !Object.prototype.hasOwnProperty.call(snapPromptStates, id)) continue;
          const desired = Boolean(snapPromptStates[id]);
          if (Boolean(item.enabled) !== desired) {
            item.enabled = desired;
            promptsChanged += 1;
          }
        }
      }

      const snapPresetRegex =
        snapshot.presetRegexStates && typeof snapshot.presetRegexStates === 'object'
          ? snapshot.presetRegexStates
          : {};
      const embeddedList = oai?.extensions?.regex_scripts;
      if (Array.isArray(embeddedList) && Object.keys(snapPresetRegex).length > 0) {
        for (const rx of embeddedList) {
          if (!rx || typeof rx !== 'object') continue;
          const id = String(rx.id || '').trim();
          if (!id || !Object.prototype.hasOwnProperty.call(snapPresetRegex, id)) continue;
          const nextDisabled = !Boolean(snapPresetRegex[id]);
          if (Boolean(rx.disabled) !== nextDisabled) {
            rx.disabled = nextDisabled;
            presetRegexChanged += 1;
          }
        }
      }

      if (promptsChanged > 0 || presetRegexChanged > 0) {
        if (typeof syncHostPromptsImpl === 'function') {
          await syncHostPromptsImpl({
            immediateRender: true,
            structuralChange: presetRegexChanged > 0,
          });
        }
        const targetSaveName = snapPresetName || currentPresetName;
        if (targetSaveName) {
          if (typeof savePresetImpl === 'function') {
            await savePresetImpl(targetSaveName, oai);
          } else {
            await saveHostPreset(targetSaveName, oai, {
              getContext,
              doc,
              openAiModule,
              selectSaved: false,
            });
          }
        }
      }
    }
  }

  // 3. 恢复全局世界书开关（复用 char-world-backend 原子逻辑）
  let globalWorldEnabled = 0;
  let globalWorldDisabled = 0;
  let globalWorldMissing = [];
  if (wantGlobals && snapshot.includeGlobalWorlds) {
    const wRes =
      typeof applyGlobalWorldImpl === 'function'
        ? await applyGlobalWorldImpl(snapshot.globalBooks || [])
        : await applyWorldToggleSnapshot(
            { bookName: '', entryStates: {}, globalBooks: snapshot.globalBooks || [] },
            { mode: 'global', getContext, worldInfoModule, doc },
          );
    if (wRes?.ok) {
      globalWorldEnabled = Number(wRes.globalEnabledCount) || 0;
      globalWorldDisabled = Number(wRes.globalDisabledCount) || 0;
      globalWorldMissing = Array.isArray(wRes.globalMissingBooks) ? wRes.globalMissingBooks : [];
    }
  }

  // 4. 恢复酒馆全局正则开关
  let globalRegexEnabled = 0;
  let globalRegexDisabled = 0;
  if (
    wantGlobals &&
    snapshot.includeGlobalRegex &&
    snapshot.globalRegexStates &&
    typeof snapshot.globalRegexStates === 'object'
  ) {
    const desiredMap = new Map();
    for (const [id, val] of Object.entries(snapshot.globalRegexStates)) {
      const cleanId = String(id || '').trim();
      if (!cleanId) continue;
      desiredMap.set(cleanId, Boolean(val));
    }
    if (desiredMap.size > 0) {
      const rRes =
        typeof applyGlobalRegexImpl === 'function'
          ? await applyGlobalRegexImpl(desiredMap)
          : applyGlobalRegexStates(desiredMap, { getContext, doc, reloadChat: true });
      if (rRes?.ok) {
        globalRegexEnabled = Array.isArray(rRes.enabledNames) ? rRes.enabledNames.length : 0;
        globalRegexDisabled = Array.isArray(rRes.disabledNames) ? rRes.disabledNames.length : 0;
      }
    }
  }

  // 5. 恢复酒馆助手全局脚本开关（小手机 / 状态栏脚本等）
  let globalScriptEnabled = 0;
  let globalScriptDisabled = 0;
  let globalScriptUnavailable = false;
  if (
    wantGlobals &&
    snapshot.includeGlobalScripts &&
    snapshot.globalScriptStates &&
    typeof snapshot.globalScriptStates === 'object'
  ) {
    const desiredMap = new Map();
    for (const [id, val] of Object.entries(snapshot.globalScriptStates)) {
      const cleanId = String(id || '').trim();
      if (!cleanId) continue;
      desiredMap.set(cleanId, Boolean(val));
    }
    if (desiredMap.size > 0) {
      const sRes =
        typeof applyGlobalScriptsImpl === 'function'
          ? await applyGlobalScriptsImpl(desiredMap)
          : applyTavernHelperScriptStates(desiredMap, { root });
      if (sRes?.ok) {
        globalScriptEnabled = Array.isArray(sRes.enabledNames) ? sRes.enabledNames.length : 0;
        globalScriptDisabled = Array.isArray(sRes.disabledNames) ? sRes.disabledNames.length : 0;
      } else if (sRes?.reason === 'tavern_helper_unavailable') {
        globalScriptUnavailable = true;
      }
    }
  }

  const hasAnyGlobalScope =
    wantGlobals &&
    (snapshot.includeGlobalWorlds || snapshot.includeGlobalRegex || snapshot.includeGlobalScripts);
  const ok = !presetMissing || hasAnyGlobalScope;

  return {
    ok,
    scope: applyScope,
    presetName: snapPresetName,
    switchedPreset,
    presetMissing,
    promptsChanged,
    presetRegexChanged,
    globalWorldEnabled,
    globalWorldDisabled,
    globalWorldMissing,
    globalRegexEnabled,
    globalRegexDisabled,
    globalScriptEnabled,
    globalScriptDisabled,
    globalScriptUnavailable,
  };
}
