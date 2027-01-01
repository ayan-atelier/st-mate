/**
 * ST伴侣 (st-mate) · 顶栏下拉「预设馆工作台」面板 (.stm-preset-dock)
 * 视觉与交互规范：
 * 1. 桌面端对齐 #sheld 聊天主栏宽度，窄屏 (<=1000px) 100vw 贴边，与 apiDock / readerDock / 原生抽屉 / 设置弹窗完美互斥；
 * 2. 一对一当前角色快捷绑定条 + 预设项一对多角色卡多选绑定面板 + 全局默认预设，切卡无感秒切且保护 API 连接不被覆盖；
 * 3. 「常用预设」与「预设仓库（归档收纳）」双视图分流，支持批量导入脱敏、纯净导出、另存副本、无损重命名与防误删保护；
 * 4. 核心参数调节（上下文快捷档位自动解锁高上限 / 最大回复 / 温度）+ 提示词条目开关、上下微调与内联编辑，350ms 防抖自动落盘。
 */

import { computeDockContentBounds } from '../core/env.js?v=1.0.8';
import { createDesktopDockController } from '../core/desktop-dock-layout.js?v=1.1.21';
import { saveExportBlob } from '../core/file-saver.js?v=1.1.40';
import { openFullscreenTextEditor } from '../core/fullscreen-text-modal.js?v=1.0.8';
import { createIconNode, svgMarkup } from '../core/icons.js?v=1.0.34';
import { createSearchablePicker } from './searchable-picker.js?v=1.1.45';
import { copyTextSafely } from '../core/suite-guard.js?v=1.0.23';
import {
  closeAllNativeDrawers,
  getCurrentEntityMeta,
  isExternalFloatingOverlayTarget,
  openNativeDrawer,
  toastMessage,
} from '../shell/host-actions.js?v=1.0.64';
import { createPresetAssistantPanel } from './preset-assistant.js?v=1.1.44';
import {
  applyPresetFindReplace,
  createFindReplacePanel,
  scanPresetMatches,
} from './find-replace.js?v=1.0.86';
import {
  CONTEXT_QUICK_TIERS,
  MAX_TOKENS_QUICK_TIERS,
  PRESET_REASONING_AUTOPARSE_OPTIONS,
  PROMPT_ROLE_OPTIONS,
  REASONING_EFFORT_OPTIONS,
  UNLOCKED_MAX_CONTEXT,
  applyGenerationParams,
  applyPresetSnapshotToHost,
  applyReasoningBindingForPreset,
  assignPromptToGroup,
  batchAssignPromptsToGroup,
  captureCurrentPresetSnapshot,
  cleanupEmptyStitchGroup,
  computePerPromptTokenMap,
  computePresetTextStats,
  createCustomPromptEntry,
  createPresetAutoSaver,
  createPresetPromptGroup,
  deleteCustomPromptEntry,
  deleteHostPreset,
  deletePresetPromptGroup,
  duplicateHostPreset,
  duplicatePromptEntry,
  exportPresetToJsonString,
  filterPromptEntries,
  flushDeferredNativePromptRender,
  formatSubtleImportTime,
  getBoundPresetForChat,
  getBoundPresetForEntity,
  getChatBindingKey,
  getEntityBindingKey,
  getHostPresetState,
  getHostReasoningState,
  getPresetReasoningBinding,
  hasActivePresetPromptGroupGuard,
  importPresetItems,
  listBindableEntities,
  movePresetPromptGroupOrder,
  movePromptEntryOrder,
  movePromptEntryVisualOrder,
  partitionPresetsByArchive,
  primeHostOpenAiModule,
  readGenerationParams,
  readOrderedPromptEntries,
  readPresetPromptGroupToggleMemory,
  readPresetPromptGroups,
  readStoredPresetByName,
  readTtPresetGroupsState,
  reconcileGuardedPresetPromptGroups,
  recordPresetImportedAt,
  recordTrustedPresetPromptGroupsState,
  relocatePromptEntry,
  renameHostPreset,
  renamePresetPromptGroup,
  saveHostPreset,
  selectHostPresetByName,
  setAllPresetPromptGroupsCollapsed,
  setBoundPresetForChat,
  setBoundPresetForEntity,
  setDefaultPresetName,
  setPresetPromptGroupCollapsed,
  setPresetPromptGroupEnabled,
  setPresetReasoningBinding,
  syncHostPromptManagerAndSettings,
  toggleArchivePreset,
  togglePromptEntryEnabled,
  toggleTtPresetGroupFavorite,
  updatePromptEntryFields,
} from './preset-backend.js?v=1.1.49';
import {
  applyPresetSceneSnapshot,
  capturePresetSceneSnapshot,
  deletePresetSceneSnapshot,
  renamePresetSceneSnapshot,
  upsertPresetSceneSnapshot,
} from './preset-scene-snapshots.js?v=1.1.54';
import {
  readHostGlobalRegexScripts,
  readHostTavernHelperGlobalScripts,
} from './theme-binding.js?v=1.1.54';
import {
  applyDiffItemToCurrent,
  computeLineDiff,
  diffPresets,
  isWorldbookJsonShape,
  parseLocalPresetJsonForStitch,
  parseLocalWorldbookJsonForStitch,
  readPresetEntriesForStitch,
  readWorldbookEntriesForStitch,
  stitchPromptEntriesIntoCurrent,
  stitchWorldbookEntriesIntoCurrent,
} from './preset-stitch.js?v=1.1.24';
import {
  loadHostWorldBook,
  resolveWorldInfoActivationState,
} from './char-world-backend.js?v=1.1.36';
import {
  ENTRY_LIBRARY_CHANGED_EVENT,
  buildPresetLibraryDraft,
  findMatchingLibraryItem,
  getEntryLibraryCounts,
  readEntryLibraryItems,
  toPresetEntryInit,
  upsertEntryLibraryItem,
  upsertEntryLibraryItemsBatch,
} from './entry-library-backend.js?v=1.1.52';
import { createEntryLibraryPanel } from './entry-library-panel.js?v=1.1.52';

const AUTO_SAVE_DEBOUNCE_MS = 350;

export function createPresetDock({
  getContext,
  store,
  onOpenStateChange,
  onBeforeOpen,
  onPresetChanged,
  onOpenApiDock,
  onOpenContextLens = null,
  onDesktopLayoutChange = null,
}) {
  let dockEl = null;
  let bodyEl = null;
  let fileInputEl = null;
  let stitchFileInputEl = null;
  let isOpen = false;

  const desktopLayout = createDesktopDockController({
    dockId: 'preset',
    title: '预设馆',
    preferredSide: 'left',
    store,
    getDockEl: () => dockEl,
    isOpen: () => isOpen,
    onLayoutChange: layout => onDesktopLayoutChange?.(layout),
    onQuickSave: () => {
      void manualSaveCurrentPreset();
    },
  });
  let assistantOpen = false;
  let lastOpenedAt = 0;
  let lastControlInteractAt = 0;
  let boundsRaf = 0;

  // 预设馆视图与交互局部状态
  let activeVaultTab = 'common'; // 'common' | 'archived'
  let presetSearchQuery = '';
  let ttpgFilter = 'all'; // 'all' | 'fav' | '__uncategorized__' | <groupId>
  let ttpgGroupedView = true; // 检测到第三方「预设分组 (TT-Preset-Groups)」时默认按分组折叠呈现
  const ttpgExpandedGroups = new Map(); // 会话内分组展开状态记忆（不篡改原插件 collapsed 配置）
  let expandedManagePreset = ''; // 非激活预设按需点「管理」展开动作栏
  let inspectingPresetName = ''; // 非空表示正在「不切换当前对话预设」的离线查看/编辑模式
  let inspectingPresetDraft = null; // 离线查看/编辑目标预设的独立内存副本（绝不触碰 ctx.chatCompletionSettings）
  let recentImportNotice = null; // { names: string[], primaryName: string } 导入完成后的轻量提示条
  let bindingDrawerPreset = ''; // 当前展开一对多绑卡面板的预设名
  let bindingCharQuery = '';
  let bindingPinnedKeys = []; // 展开绑卡面板时锁定的置顶角色顺序（防连续勾选时行乱跳）
  let renamingPresetName = '';
  let renameDraft = '';
  let confirmDeletePresetName = '';
  let vaultBatchMode = false;
  const vaultSelectedPresets = new Set();
  let confirmVaultBatchDelete = false;
  let vaultBatchBusy = false;
  let exportingPresetBusy = false;
  let paramsExpanded = false; // 核心生成参数默认收起为单行摘要
  let advancedParamsExpanded = false; // 更多采样与联网开关默认收起，保持预设面板清爽
  let vaultListCollapsed = (() => {
    try {
      return globalThis.localStorage?.getItem?.('stm_preset_vault_collapsed') === '1';
    } catch {
      return false;
    }
  })();
  const persistVaultCollapsed = nextVal => {
    vaultListCollapsed = Boolean(nextVal);
    try {
      if (vaultListCollapsed) {
        globalThis.localStorage?.setItem?.('stm_preset_vault_collapsed', '1');
      } else {
        globalThis.localStorage?.removeItem?.('stm_preset_vault_collapsed');
      }
    } catch {
      // ignore storage errors
    }
  };

  // 提示词条目列表与内联编辑状态
  let promptSearchQuery = '';
  let promptFilterMode = 'all'; // 'all' | 'enabled' | 'hide_markers'
  let expandedPromptId = '';
  let confirmDeletePromptId = '';
  let promptBatchMode = false;
  const promptSelectedIds = new Set();
  let promptBatchAnchorId = '';
  let promptBatchCreateGroupOpen = false;
  let promptBatchNewGroupDraft = '';
  let promptGroupManageOpen = false;
  let newPromptGroupDraft = '';
  let renamingPromptGroupId = '';
  let renamePromptGroupDraft = '';
  let confirmDeletePromptGroupId = '';
  const promptGroupCollapseOverrides = new Map(); // `${presetName}::${groupId}` -> boolean (collapsed)，防第三方插件或重绘把已展开分组弹回折叠态
  let typingSyncTimer = 0;
  let typingPendingPromptId = '';
  let promptDragCleanup = null;
  let tokenAuditOpen = false;
  let tokenSortDesc = false;

  function cancelPromptDrag() {
    if (typeof promptDragCleanup === 'function') {
      const fn = promptDragCleanup;
      promptDragCleanup = null;
      fn();
    }
  }

  // 预设「新旧对比 / 挑条缝合」局部状态
  let stitchPanelOpen = false;
  let stitchSubTab = 'stitch'; // 'stitch' | 'diff'
  let stitchSourceType = 'library'; // 'library' | 'local' | 'worldbook' | 'local_wb'
  let stitchSourcePresetName = '';
  let stitchSourceWorldbookName = '';
  let stitchLocalPreset = null; // { name, preset }
  let stitchLocalWorldbook = null; // { name, bookData }
  const stitchWorldbookCache = new Map(); // bookName -> bookData
  let stitchWorldbookLoadingName = '';
  let stitchWorldbookError = '';
  let stitchWbDepthMode = 'preserve'; // 'preserve' | 'relative'
  let stitchQuery = '';
  let stitchOnlyEnabled = false;
  const stitchSelectedIds = new Set();
  let stitchPreviewId = '';
  let stitchPlacement = 'end'; // 'end' | 'start' | 'after'
  let stitchAfterId = '';
  let stitchEnableMode = 'keep'; // 'keep' | 'enable' | 'disable'
  let stitchCreateGroup = true;
  let stitchGroupNameDraft = '';
  let stitchGroupNameDirty = false;
  let diffStatusFilter = 'changed'; // 'changed' | 'modified' | 'added' | 'removed' | 'unchanged'
  let diffExpandedKey = '';
  let stitchUndoSnapshot = null; // { presetName, payload }
  let stitchUndoBusy = false;
  const MAX_PRESET_EDIT_UNDO_STEPS = 15;
  let presetEditUndoStack = []; // { id, presetName, label, structureSnap, expandedId }[]
  let promptOpenSnapshot = null; // { presetName, identifier, promptClone, structureSnap, undoStepId, dirty }
  let presetUndoStepSeq = 0;

  // 预设场景快照面板状态（预设条目 + 预设内置正则 + 可选全局世界书 / 全局正则 / 酒馆助手全局脚本）
  let sceneSnapshotPanelOpen = false;
  let sceneSnapshotNameDraft = '';
  let snapIncludeGlobalWorlds = true;
  let snapIncludeGlobalRegex = true;
  let snapIncludeGlobalScripts = true;
  let renamingSceneSnapId = '';
  let renameSceneSnapDraft = '';
  let confirmDeleteSceneSnapId = '';
  let applyingSceneSnapBusy = false;

  // 防白改 & 防跨预设串写自动持久化状态机（绑定修改时刻的目标预设名与快照）
  let saveState = { tone: 'idle', text: '保存' };
  let manualSaveBusy = false;
  let lastRenderedActivePreset = '';
  let lastRenderedSignature = '';
  // 跨关开面板记住同一预设的滚动位置（仅存 2 个原始字段，零内存负担，保留关闭时 DOM 回收）
  let lastClosedScrollTop = 0;
  let lastClosedScrollPreset = '';
  let openScrollRestoreSeq = 0;
  let pointerInsideDown = false;
  let pendingRefreshAfterPointerUp = false;
  let internalBusy = false;
  let presetSwitchInFlight = false;

  // 局部刷新 DOM 引用（杜绝打字或拖滑杆时销毁重建焦点节点）
  let liveRefs = {
    saveBadgeEl: null,
    paramSummaryEl: null,
    ttpgBarWrap: null,
    vaultBatchBarSlot: null,
    presetListWrap: null,
    bindCharListWrap: null,
    promptCountSpan: null,
    promptStatsSpan: null,
    promptGroupBtn: null,
    promptUndoPillEl: null,
    promptUndoLabelEl: null,
    promptRevertBtnEl: null,
    promptListWrap: null,
    stitchPanelWrap: null,
    entryLibTabBadgeEl: null,
    entryLibWrap: null,
  };

  let entryLibraryPanel = null;
  function getEntryLibraryPanel(doc) {
    if (!entryLibraryPanel) {
      entryLibraryPanel = createEntryLibraryPanel({
        doc,
        store,
        targetMode: 'preset',
        getTargetLabel: () => {
          if (inspectingPresetName) {
            return `预设「${inspectingPresetName}」（预览编辑）`;
          }
          const st = getHostPresetState({ getContext });
          return st.activePreset ? `预设「${st.activePreset}」` : '当前预设';
        },
        canInsert: () => Boolean(resolveActiveEditTarget(getContext?.(), doc).targetObj),
        cannotInsertReason: () => '当前未检测到可用预设',
        onInsertItems: async items => {
          flushTypingSync({ immediateRender: false });
          const editTarget = resolveActiveEditTarget(getContext?.(), doc);
          const oaiNow = editTarget.targetObj;
          if (!oaiNow) return { ok: false };
          const insertedIds = [];
          for (const item of items) {
            const init = toPresetEntryInit(item);
            if (!init) continue;
            const created = createCustomPromptEntry(oaiNow, init);
            if (created?.identifier) {
              insertedIds.push(created.identifier);
            }
          }
          if (insertedIds.length === 0) return { ok: false };
          await syncHostPromptsIfLive({
            immediateRender: true,
            structuralChange: true,
          });
          scheduleAutoPersist();
          renderPromptListOnly();
          const targetDesc = editTarget.isInspecting ? `「${editTarget.presetName}」` : '当前预设';
          toastMessage(
            insertedIds.length === 1
              ? `已塞进${targetDesc}：${items[0].title}`
              : `已批量塞进${targetDesc}（共 ${insertedIds.length} 条）`,
            'success',
          );
          return {
            ok: true,
            undoToken: { presetName: editTarget.presetName, ids: insertedIds },
          };
        },
        onUndoLastInsert: async token => {
          const insertedIds = Array.isArray(token) ? token : token?.ids;
          if (!Array.isArray(insertedIds) || insertedIds.length === 0) return;
          const editTarget = resolveActiveEditTarget(getContext?.(), doc);
          if (token?.presetName && token.presetName !== editTarget.presetName) {
            toastMessage('已切换编辑对象，无法直接撤销刚塞入的条目', 'info');
            return;
          }
          const oaiNow = editTarget.targetObj;
          if (!oaiNow) return;
          let removed = 0;
          for (const id of insertedIds) {
            const res = deleteCustomPromptEntry(oaiNow, id, {
              fallbackPreset: editTarget.fallbackPreset,
            });
            if (res?.ok) removed += 1;
          }
          if (removed > 0) {
            await syncHostPromptsIfLive({
              immediateRender: true,
              structuralChange: true,
            });
            scheduleAutoPersist();
            renderPromptListOnly();
            toastMessage(`已撤销刚塞入的 ${removed} 条预设条目`, 'info');
          }
        },
      });
    }
    return entryLibraryPanel;
  }

  const presetTokenCache = new Map();
  let presetTokenCalcSeq = 0;
  let presetTokenTimer = 0;
  let nativeTokensPending = false;
  let nativeTokensPendingTimer = 0;

  function clearNativeTokensPending() {
    nativeTokensPending = false;
    if (nativeTokensPendingTimer) {
      clearTimeout(nativeTokensPendingTimer);
      nativeTokensPendingTimer = 0;
    }
  }

  function markNativeTokensPending(timeoutMs = 2800) {
    const ctx = getContext?.();
    if (!getCurrentEntityMeta(ctx).active) {
      clearNativeTokensPending();
      return;
    }
    nativeTokensPending = true;
    if (nativeTokensPendingTimer) {
      clearTimeout(nativeTokensPendingTimer);
    }
    nativeTokensPendingTimer = setTimeout(() => {
      nativeTokensPendingTimer = 0;
      if (!nativeTokensPending) return;
      nativeTokensPending = false;
      if (isOpen) {
        refreshPromptCounterHeader();
      }
    }, timeoutMs);
  }

  function formatContextShort(tokens) {
    const n = Number(tokens) || 0;
    if (n >= 1000000) return `${Number((n / 1000000).toFixed(1))}M`;
    if (n >= 10240 && n % 1024 === 0) return `${Math.round(n / 1024)}K`;
    if (n >= 10000 && n % 1000 === 0) return `${Math.round(n / 1000)}K`;
    return String(n);
  }

  function formatReasoningBindingShort(binding) {
    if (!binding || (binding.autoParse === 'inherit' && !binding.templateName)) return '';
    const bits = [];
    if (binding.autoParse === 'on') bits.push('解析开');
    else if (binding.autoParse === 'off') bits.push('解析关');
    if (binding.templateName) {
      const shortTpl =
        binding.templateName.length > 14
          ? `${binding.templateName.slice(0, 13)}…`
          : binding.templateName;
      bits.push(`模板 ${shortTpl}`);
    }
    return bits.length > 0 ? ` · ${bits.join('/')}` : '';
  }

  function formatGenParamsSummary(gp, reasoningBinding = null) {
    const tempStr = Number(gp.temperature || 0)
      .toFixed(2)
      .replace(/\.00$/, '.0');
    const streamStr = gp.streaming ? '流式' : '非流式';
    const effortOpt = REASONING_EFFORT_OPTIONS.find(o => o.id === gp.reasoningEffort);
    const effortStr =
      effortOpt && effortOpt.id !== 'auto' ? ` · 推理 ${effortOpt.label}` : '';
    const webStr = gp.enableWebSearch ? ' · 联网开' : '';
    const reasoningStr = formatReasoningBindingShort(reasoningBinding);
    return `上下文 ${formatContextShort(gp.maxContext)} · 回复 ${gp.maxTokens} · 温度 ${tempStr} · ${streamStr}${effortStr}${webStr}${reasoningStr}`;
  }

  function formatAdvancedParamsSummary(gp) {
    const bits = [];
    if (typeof gp.topP === 'number' && Math.abs(gp.topP - 1) >= 0.005) {
      bits.push(`Top P ${gp.topP.toFixed(2).replace(/0$/, '')}`);
    }
    if (Number(gp.topK) > 0) {
      bits.push(`Top K ${gp.topK}`);
    }
    if (Number(gp.minP) > 0) {
      bits.push(`Min P ${Number(gp.minP).toFixed(2)}`);
    }
    if (Math.abs(Number(gp.frequencyPenalty) || 0) >= 0.005) {
      bits.push(`频罚 ${Number(gp.frequencyPenalty).toFixed(2)}`);
    }
    if (Math.abs(Number(gp.presencePenalty) || 0) >= 0.005) {
      bits.push(`存罚 ${Number(gp.presencePenalty).toFixed(2)}`);
    }
    if (gp.enableWebSearch) bits.push('联网开');
    if (gp.showThoughts) bits.push('推理显示');
    if (gp.mediaInlining) bits.push('识图开');
    if (gp.squashSystemMessages) bits.push('合并Sys');
    return bits.length > 0 ? bits.join(' · ') : 'Top P / Top K / 惩罚 / 联网搜索';
  }

  const cleanups = [];

  function el(tag, className = '', text = '') {
    const node = globalThis.document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function safeDeepClone(value) {
    if (value === null || value === undefined || typeof value !== 'object') return value;
    try {
      return structuredClone(value);
    } catch {
      return JSON.parse(JSON.stringify(value));
    }
  }

  function syncHostPromptsIfLive(opts = {}) {
    if (inspectingPresetName) return Promise.resolve();
    return syncHostPromptManagerAndSettings({ getContext, ...opts });
  }

  function resolveActiveEditTarget(ctx = getContext?.(), doc = globalThis.document) {
    const hostState = getHostPresetState({ getContext, doc });
    const liveActiveName = hostState.activePreset || '';
    if (inspectingPresetName && inspectingPresetName === liveActiveName) {
      inspectingPresetName = '';
      inspectingPresetDraft = null;
    }
    if (inspectingPresetName) {
      if (!inspectingPresetDraft) {
        const stored = readStoredPresetByName(inspectingPresetName, {
          pm: hostState.presetManager,
        });
        if (stored && typeof stored === 'object') {
          inspectingPresetDraft = safeDeepClone(stored);
          if (!Array.isArray(inspectingPresetDraft.prompts)) inspectingPresetDraft.prompts = [];
          if (!Array.isArray(inspectingPresetDraft.prompt_order)) inspectingPresetDraft.prompt_order = [];
        } else {
          inspectingPresetName = '';
          inspectingPresetDraft = null;
        }
      }
      if (inspectingPresetName && inspectingPresetDraft) {
        return {
          isInspecting: true,
          presetName: inspectingPresetName,
          activePresetName: liveActiveName,
          targetObj: inspectingPresetDraft,
          fallbackPreset: null,
          hostState,
        };
      }
    }
    const fallbackPreset = liveActiveName
      ? readStoredPresetByName(liveActiveName, { pm: hostState.presetManager })
      : null;
    return {
      isInspecting: false,
      presetName: liveActiveName,
      activePresetName: liveActiveName,
      targetObj: ctx?.chatCompletionSettings || null,
      fallbackPreset,
      hostState,
    };
  }

  function captureActiveEditSnapshot() {
    if (inspectingPresetName && inspectingPresetDraft) {
      return {
        presetName: inspectingPresetName,
        rawPresetName: inspectingPresetName,
        isGuiPreset: false,
        payload: safeDeepClone(inspectingPresetDraft),
      };
    }
    return captureCurrentPresetSnapshot({ getContext });
  }

  async function enterInspectPreset(targetName) {
    const clean = String(targetName || '').trim();
    if (!clean) return false;
    const doc = globalThis.document;
    const hostState = getHostPresetState({ getContext, doc });
    if (clean === hostState.activePreset) {
      await exitInspectPreset({ rerender: true });
      return true;
    }
    if (inspectingPresetName === clean && inspectingPresetDraft) {
      if (isOpen) renderBodyPreservingVaultScroll();
      return true;
    }
    await flushPendingPersistIfAny();
    let stored = readStoredPresetByName(clean, { pm: hostState.presetManager });
    if (!stored) {
      await primeHostOpenAiModule({ doc }).catch(() => null);
      const refreshedHost = getHostPresetState({ getContext, doc });
      stored = readStoredPresetByName(clean, { pm: refreshedHost.presetManager });
    }
    if (!stored || typeof stored !== 'object') {
      toastMessage(`未读取到预设「${clean}」的数据，请刷新页面后重试`, 'warning');
      return false;
    }
    inspectingPresetName = clean;
    inspectingPresetDraft = safeDeepClone(stored);
    if (!Array.isArray(inspectingPresetDraft.prompts)) inspectingPresetDraft.prompts = [];
    if (!Array.isArray(inspectingPresetDraft.prompt_order)) inspectingPresetDraft.prompt_order = [];
    promptSearchQuery = '';
    expandedPromptId = '';
    confirmDeletePromptId = '';
    promptSelectedIds.clear();
    promptBatchAnchorId = '';
    promptBatchCreateGroupOpen = false;
    promptBatchNewGroupDraft = '';
    promptOpenSnapshot = null;
    promptGroupManageOpen = false;
    stitchPanelOpen = false;
    paramsExpanded = false;
    advancedParamsExpanded = false;
    presetFindReplacePanel.resetForTargetChange();
    if (recentImportNotice?.primaryName === clean) {
      recentImportNotice = null;
    }
    toastMessage(`已打开「${clean}」进行离线编辑（不影响当前正在使用的预设）`, 'info');
    if (isOpen) {
      renderBody();
      const detailZone = dockEl?.querySelector?.('.stm-preset-detail-zone');
      detailZone?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    }
    return true;
  }

  async function exitInspectPreset({ rerender = true } = {}) {
    if (!inspectingPresetName) return;
    await flushPendingPersistIfAny();
    inspectingPresetName = '';
    inspectingPresetDraft = null;
    promptSearchQuery = '';
    expandedPromptId = '';
    confirmDeletePromptId = '';
    promptSelectedIds.clear();
    promptBatchAnchorId = '';
    promptBatchCreateGroupOpen = false;
    promptBatchNewGroupDraft = '';
    promptOpenSnapshot = null;
    promptGroupManageOpen = false;
    presetFindReplacePanel.resetForTargetChange();
    if (rerender && isOpen) {
      renderBody();
    }
  }

  function capturePromptGroupExtensionsSlice(oai) {
    const ext = oai?.extensions && typeof oai.extensions === 'object' ? oai.extensions : null;
    if (!ext) {
      return {
        hasBaibaiGroups: false,
        baibaiGroups: null,
        hasEntryGrouping: false,
        entryGrouping: null,
        hasGroupToggleMemory: false,
        groupToggleMemory: null,
      };
    }
    const bb =
      ext.baibaiToolkit && typeof ext.baibaiToolkit === 'object' && !Array.isArray(ext.baibaiToolkit)
        ? ext.baibaiToolkit
        : null;
    const hasBaibaiGroups = Boolean(bb && Object.prototype.hasOwnProperty.call(bb, 'presetPromptGroups'));
    const hasEntryGrouping = Object.prototype.hasOwnProperty.call(ext, 'entryGrouping');
    const hasGroupToggleMemory = Object.prototype.hasOwnProperty.call(ext, 'stmGroupToggleMemory');
    return {
      hasBaibaiGroups,
      baibaiGroups: hasBaibaiGroups ? safeDeepClone(bb.presetPromptGroups) : null,
      hasEntryGrouping,
      entryGrouping: hasEntryGrouping ? safeDeepClone(ext.entryGrouping) : null,
      hasGroupToggleMemory,
      groupToggleMemory: hasGroupToggleMemory ? safeDeepClone(ext.stmGroupToggleMemory) : null,
    };
  }

  function applyPromptGroupExtensionsSlice(targetObj, slice) {
    if (!targetObj || typeof targetObj !== 'object' || !slice) return;
    if (
      !targetObj.extensions ||
      typeof targetObj.extensions !== 'object' ||
      Array.isArray(targetObj.extensions)
    ) {
      if (!slice.hasBaibaiGroups && !slice.hasEntryGrouping && !slice.hasGroupToggleMemory) {
        return;
      }
      targetObj.extensions = {};
    }
    const ext = targetObj.extensions;
    if (slice.hasBaibaiGroups) {
      if (!ext.baibaiToolkit || typeof ext.baibaiToolkit !== 'object' || Array.isArray(ext.baibaiToolkit)) {
        ext.baibaiToolkit = {};
      }
      ext.baibaiToolkit.presetPromptGroups = safeDeepClone(slice.baibaiGroups);
    } else if (ext.baibaiToolkit && typeof ext.baibaiToolkit === 'object' && !Array.isArray(ext.baibaiToolkit)) {
      delete ext.baibaiToolkit.presetPromptGroups;
      if (Object.keys(ext.baibaiToolkit).length === 0) {
        delete ext.baibaiToolkit;
      }
    }
    if (slice.hasEntryGrouping) {
      ext.entryGrouping = safeDeepClone(slice.entryGrouping);
    } else {
      delete ext.entryGrouping;
    }
    if (slice.hasGroupToggleMemory) {
      ext.stmGroupToggleMemory = safeDeepClone(slice.groupToggleMemory);
    } else {
      delete ext.stmGroupToggleMemory;
    }
  }

  function captureOaiStructureSnapshot(oai, { mode = 'promptsAndGroups' } = {}) {
    if (mode === 'orderOnly') {
      return {
        kind: 'orderOnly',
        prompt_order: safeDeepClone(Array.isArray(oai?.prompt_order) ? oai.prompt_order : []),
      };
    }
    if (mode === 'orderAndGroups') {
      return {
        kind: 'orderAndGroups',
        prompt_order: safeDeepClone(Array.isArray(oai?.prompt_order) ? oai.prompt_order : []),
        groupExtSlice: capturePromptGroupExtensionsSlice(oai),
      };
    }
    return {
      kind: 'promptsAndGroups',
      prompts: safeDeepClone(Array.isArray(oai?.prompts) ? oai.prompts : []),
      prompt_order: safeDeepClone(Array.isArray(oai?.prompt_order) ? oai.prompt_order : []),
      groupExtSlice: capturePromptGroupExtensionsSlice(oai),
    };
  }

  function getPresetUndoStepsForName(presetName) {
    const key = String(presetName || '');
    return presetEditUndoStack.filter(step => step && step.presetName === key);
  }

  function preserveBodyScrollAbovePromptList(mutateFn) {
    const scroller = bodyEl;
    const anchor = liveRefs.promptListWrap;
    if (
      !scroller ||
      !anchor ||
      anchor.isConnected === false ||
      Number(scroller.scrollTop || 0) <= 0 ||
      typeof anchor.getBoundingClientRect !== 'function'
    ) {
      return mutateFn();
    }
    const beforeTop = Number(anchor.getBoundingClientRect()?.top);
    const result = mutateFn();
    const afterTop = Number(anchor.getBoundingClientRect()?.top);
    const deltaY = afterTop - beforeTop;
    if (Number.isFinite(beforeTop) && Number.isFinite(afterTop) && Math.abs(deltaY) >= 0.5) {
      scroller.scrollTop = Math.max(0, Number(scroller.scrollTop || 0) + deltaY);
    }
    return result;
  }

  function refreshPresetUndoUiLive(presetName) {
    const key = String(presetName || '');
    const steps = getPresetUndoStepsForName(key);
    preserveBodyScrollAbovePromptList(() => {
      const pill = liveRefs.promptUndoPillEl;
      if (pill) {
        pill.hidden = steps.length === 0;
        const latest = steps[steps.length - 1];
        pill.title = latest
          ? `点击撤回上一步：${latest.label}（最多保留最近 ${MAX_PRESET_EDIT_UNDO_STEPS} 步修改）`
          : '暂无可撤回修改';
        if (liveRefs.promptUndoLabelEl) {
          liveRefs.promptUndoLabelEl.textContent = `撤回 (${steps.length})`;
        }
      }
      const revBtn = liveRefs.promptRevertBtnEl;
      if (revBtn) {
        const isDirty = Boolean(
          promptOpenSnapshot &&
            promptOpenSnapshot.presetName === key &&
            promptOpenSnapshot.identifier === expandedPromptId &&
            promptOpenSnapshot.dirty,
        );
        revBtn.hidden = !isDirty;
      }
    });
  }

  function capturePromptOpenSnapshot(oai, presetName, identifier) {
    const cleanId = String(identifier || '');
    if (!oai || !cleanId || !Array.isArray(oai.prompts)) {
      promptOpenSnapshot = null;
      return;
    }
    const rawPrompt = oai.prompts.find(p => p && p.identifier === cleanId);
    if (!rawPrompt) {
      promptOpenSnapshot = null;
      return;
    }
    promptOpenSnapshot = {
      presetName: String(presetName || ''),
      identifier: cleanId,
      promptClone: safeDeepClone(rawPrompt),
      structureSnap: null,
      undoStepId: 0,
      dirty: false,
    };
  }

  function pushPresetEditUndoStep(
    oai,
    presetName,
    label,
    { structureSnap = null, expandedId = expandedPromptId, cloneSnap = false } = {},
  ) {
    if (!oai || typeof oai !== 'object') return 0;
    const key = String(presetName || '');
    const snap = structureSnap
      ? cloneSnap
        ? safeDeepClone(structureSnap)
        : structureSnap
      : captureOaiStructureSnapshot(oai);
    const id = ++presetUndoStepSeq;
    presetEditUndoStack.push({
      id,
      presetName: key,
      label: String(label || '修改条目'),
      structureSnap: snap,
      expandedId: String(expandedId || ''),
    });
    const presetSteps = getPresetUndoStepsForName(key);
    if (presetSteps.length > MAX_PRESET_EDIT_UNDO_STEPS) {
      const oldestId = presetSteps[0].id;
      const dropIdx = presetEditUndoStack.findIndex(s => s.id === oldestId);
      if (dropIdx >= 0) presetEditUndoStack.splice(dropIdx, 1);
    }
    refreshPresetUndoUiLive(key);
    return id;
  }

  function markPromptEntryDirty(oai, presetName, entry) {
    if (!oai || !entry) return;
    const key = String(presetName || '');
    const cleanId = String(entry.identifier || '');
    if (
      !promptOpenSnapshot ||
      promptOpenSnapshot.presetName !== key ||
      promptOpenSnapshot.identifier !== cleanId
    ) {
      capturePromptOpenSnapshot(oai, key, cleanId);
    }
    if (!promptOpenSnapshot) return;
    if (!promptOpenSnapshot.dirty) {
      const preEditSnap = promptOpenSnapshot.structureSnap || captureOaiStructureSnapshot(oai);
      promptOpenSnapshot.structureSnap = preEditSnap;
      promptOpenSnapshot.dirty = true;
      const titleLabel = String(
        promptOpenSnapshot.promptClone?.name || entry.name || cleanId,
      ).slice(0, 24);
      promptOpenSnapshot.undoStepId = pushPresetEditUndoStep(
        oai,
        key,
        `编辑「${titleLabel}」`,
        {
          structureSnap: preEditSnap,
          expandedId: cleanId,
          cloneSnap: false,
        },
      );
    } else {
      refreshPresetUndoUiLive(key);
    }
  }

  function cancelPendingTypingTimer() {
    if (typingSyncTimer) {
      clearTimeout(typingSyncTimer);
      typingSyncTimer = 0;
    }
    typingPendingPromptId = '';
  }

  function revertCurrentPromptEdits(oai, presetName, entry) {
    const key = String(presetName || '');
    const cleanId = String(entry?.identifier || '');
    if (
      !oai ||
      !Array.isArray(oai.prompts) ||
      !promptOpenSnapshot ||
      promptOpenSnapshot.presetName !== key ||
      promptOpenSnapshot.identifier !== cleanId ||
      !promptOpenSnapshot.dirty
    ) {
      return;
    }
    cancelPendingTypingTimer();
    const idx = oai.prompts.findIndex(p => p && p.identifier === cleanId);
    if (idx >= 0) {
      oai.prompts[idx] = safeDeepClone(promptOpenSnapshot.promptClone);
    }
    if (
      promptOpenSnapshot.undoStepId &&
      presetEditUndoStack.length > 0 &&
      presetEditUndoStack[presetEditUndoStack.length - 1].id === promptOpenSnapshot.undoStepId
    ) {
      presetEditUndoStack.pop();
    }
    const restoredName = promptOpenSnapshot.promptClone?.name || entry.name || cleanId;
    promptOpenSnapshot.dirty = false;
    promptOpenSnapshot.undoStepId = 0;
    promptOpenSnapshot.structureSnap = null;
    void syncHostPromptsIfLive({
      changedPromptId: cleanId,
      immediateRender: true,
    });
    scheduleAutoPersist();
    toastMessage(`已撤销本次对「${restoredName}」的修改`, 'success');
    renderPromptListOnly();
  }

  function undoLastPresetEdit() {
    const doc = globalThis.document;
    const editTarget = resolveActiveEditTarget(getContext?.(), doc);
    const oai = editTarget.targetObj;
    if (!oai || typeof oai !== 'object') return;
    const key = String(editTarget.presetName || '');
    const idx = presetEditUndoStack.map(s => s.presetName).lastIndexOf(key);
    if (idx < 0) return;
    cancelPendingTypingTimer();
    const [step] = presetEditUndoStack.splice(idx, 1);
    const snap = step.structureSnap || {};
    if (snap.kind === 'orderOnly') {
      oai.prompt_order = safeDeepClone(snap.prompt_order);
    } else if (snap.kind === 'orderAndGroups') {
      oai.prompt_order = safeDeepClone(snap.prompt_order);
      if (snap.groupExtSlice) {
        applyPromptGroupExtensionsSlice(oai, snap.groupExtSlice);
        if (editTarget.fallbackPreset && editTarget.fallbackPreset !== oai) {
          applyPromptGroupExtensionsSlice(editTarget.fallbackPreset, snap.groupExtSlice);
        }
      }
    } else {
      if (Array.isArray(snap.prompts)) {
        oai.prompts = safeDeepClone(snap.prompts);
      }
      if (Array.isArray(snap.prompt_order)) {
        oai.prompt_order = safeDeepClone(snap.prompt_order);
      }
      if (snap.groupExtSlice) {
        applyPromptGroupExtensionsSlice(oai, snap.groupExtSlice);
        if (editTarget.fallbackPreset && editTarget.fallbackPreset !== oai) {
          applyPromptGroupExtensionsSlice(editTarget.fallbackPreset, snap.groupExtSlice);
        }
      } else if (snap.extensions) {
        oai.extensions = safeDeepClone(snap.extensions);
        if (editTarget.fallbackPreset && editTarget.fallbackPreset !== oai) {
          editTarget.fallbackPreset.extensions = safeDeepClone(snap.extensions);
        }
      }
    }
    recordTrustedPresetPromptGroupsState(oai, { fallbackPreset: editTarget.fallbackPreset });
    confirmDeletePromptId = '';
    promptOpenSnapshot = null;
    if (
      step.expandedId &&
      Array.isArray(oai.prompts) &&
      oai.prompts.some(p => p && p.identifier === step.expandedId)
    ) {
      expandedPromptId = step.expandedId;
      capturePromptOpenSnapshot(oai, key, step.expandedId);
    } else {
      expandedPromptId = '';
    }
    void syncHostPromptsIfLive({
      immediateRender: true,
      structuralChange: true,
    });
    scheduleAutoPersist();
    toastMessage(`已撤回：${step.label}`, 'success');
    renderPromptListOnly();
    presetFindReplacePanel.refresh();
  }

  const presetFindReplacePanel = createFindReplacePanel({
    mode: 'preset',
    getTargetName: () => resolveActiveEditTarget(getContext?.(), globalThis.document).presetName || '',
    scan: opts => {
      const target = resolveActiveEditTarget(getContext?.(), globalThis.document);
      if (!target.targetObj) return { entries: [], totalMatches: 0, totalEntries: 0 };
      const { entries } = readOrderedPromptEntries(target.targetObj);
      return scanPresetMatches(target.targetObj, { ...opts, orderedEntries: entries });
    },
    apply: opts => {
      const doc = globalThis.document;
      const target = resolveActiveEditTarget(getContext?.(), doc);
      const oai = target.targetObj;
      if (!oai) {
        return { ok: false, modifiedEntries: 0, totalReplacements: 0, modifiedIds: [] };
      }
      flushTypingSync({ immediateRender: false });
      const preSnap = captureOaiStructureSnapshot(oai);
      const { entries } = readOrderedPromptEntries(oai);
      const res = applyPresetFindReplace(oai, { ...opts, orderedEntries: entries });
      if (res.ok) {
        const labelQuery = String(opts.query || '').slice(0, 14);
        pushPresetEditUndoStep(
          oai,
          target.presetName || '',
          `查找替换「${labelQuery}」(${res.totalReplacements} 处)`,
          {
            structureSnap: preSnap,
            expandedId: expandedPromptId,
          },
        );
        promptOpenSnapshot = null;
        void syncHostPromptsIfLive({ immediateRender: true });
        scheduleAutoPersist();
        toastMessage(
          `已替换 ${res.modifiedEntries} 条预设条目中的 ${res.totalReplacements} 处（可随时撤回）`,
          'success',
        );
        renderPromptListOnly();
      }
      return res;
    },
    onUndo: () => {
      const target = resolveActiveEditTarget(getContext?.(), globalThis.document);
      if (getPresetUndoStepsForName(target.presetName || '').length === 0) return false;
      undoLastPresetEdit();
      return true;
    },
    onLocate: item => {
      const doc = globalThis.document;
      const target = resolveActiveEditTarget(getContext?.(), doc);
      const oai = target.targetObj;
      if (!oai) return;
      if (promptSearchQuery) {
        promptSearchQuery = '';
        const searchEl = dockEl?.querySelector?.('.stm-prompt-search-input');
        if (searchEl) searchEl.value = '';
      }
      if (!item.enabled && promptFilterMode === 'enabled') {
        promptFilterMode = 'all';
      }
      const groupState = readPresetPromptGroups(oai, { fallbackPreset: target.fallbackPreset });
      const gid = groupState?.prompts?.[item.id]?.groupId || '';
      if (gid) {
        promptGroupCollapseOverrides.set(`${target.presetName || ''}::${gid}`, false);
      }
      expandedPromptId = item.id;
      capturePromptOpenSnapshot(oai, target.presetName || '', item.id);
      renderPromptListOnly();
      const cards = Array.from(liveRefs.promptListWrap?.querySelectorAll?.('.stm-prompt-card') || []);
      const card = cards.find(n => n.dataset?.promptId === item.id);
      card?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    },
    onClose: () => {
      if (liveRefs.findReplaceSlotEl) {
        presetFindReplacePanel.mountInto(liveRefs.findReplaceSlotEl);
      }
      liveRefs.findReplaceBtnEl?.classList?.toggle?.('is-active', false);
      liveRefs.findReplaceBtnEl?.setAttribute?.('aria-expanded', 'false');
    },
  });

  function syncBoundsToSheldNow() {
    boundsRaf = 0;
    if (!dockEl || dockEl.hidden) return;
    const win = globalThis.window || globalThis;
    const doc = globalThis.document;
    if (!doc) return;

    const isNarrow = typeof win.innerWidth === 'number' && win.innerWidth <= 1000;
    if (isNarrow) {
      dockEl.style.removeProperty('--stm-dock-left');
      dockEl.style.removeProperty('--stm-dock-width');
      return;
    }

    const bounds = computeDockContentBounds(win, doc);
    if (bounds && bounds.width > 0) {
      dockEl.style.setProperty('--stm-dock-left', `${bounds.left}px`);
      dockEl.style.setProperty('--stm-dock-width', `${bounds.width}px`);
    }
    desktopLayout.applyGeometry();
  }

  function scheduleSheldBounds() {
    if (!isOpen || boundsRaf) return;
    const req = globalThis.requestAnimationFrame || (fn => setTimeout(fn, 16));
    boundsRaf = req(syncBoundsToSheldNow);
  }

  function updateSaveBadgeVisual() {
    const badge = liveRefs.saveBadgeEl;
    if (!badge) return;
    preserveBodyScrollAbovePromptList(() => {
      const isBtn = String(badge.tagName || '').toUpperCase() === 'BUTTON';
      badge.className = isBtn
        ? `stm-preset-save-badge stm-preset-save-btn is-${saveState.tone}`
        : `stm-preset-save-badge is-${saveState.tone}`;
      if (isBtn) {
        badge.disabled = manualSaveBusy;
      }
      const labelText = saveState.text || '保存';
      const hintText = isBtn
        ? `${labelText} · 修改会自动保存，点击可立即手动保存当前预设`
        : labelText;
      badge.title = hintText;
      badge.setAttribute?.('aria-label', hintText);
      const doc = globalThis.document;
      if (isBtn && doc && typeof badge.append === 'function') {
        const iconName = saveState.tone === 'ok' ? 'check' : 'save';
        const nextNodes = [
          createIconNode(doc, iconName, 'stm-inline-svg'),
          el('span', 'stm-preset-save-label', labelText),
        ];
        if (typeof badge.replaceChildren === 'function') {
          badge.replaceChildren(...nextNodes);
        } else {
          badge.textContent = '';
          badge.append(...nextNodes);
        }
      } else {
        badge.textContent = labelText;
      }
    });
  }

  function setSaveState(tone, text) {
    saveState = { tone, text };
    updateSaveBadgeVisual();
  }

  const autoSaver = createPresetAutoSaver({
    debounceMs: AUTO_SAVE_DEBOUNCE_MS,
    captureSnapshot: () => captureActiveEditSnapshot(),
    persistSnapshot: async (targetPresetName, snapshotPayload, meta = {}) => {
      internalBusy = true;
      try {
        return await saveHostPreset(targetPresetName, snapshotPayload, {
          getContext,
          rawPresetName: meta?.rawPresetName || '',
          updateDropdown: false,
          selectSaved: false,
          clonePayload: false,
        });
      } catch (err) {
        console.warn('[ST伴侣] 自动落盘预设异常:', err);
        throw err;
      } finally {
        syncRenderedSignatureNow();
        setTimeout(() => {
          internalBusy = false;
        }, 60);
      }
    },
    onStateChange: next => {
      setSaveState(next.tone, next.text);
    },
  });

  async function manualSaveCurrentPreset() {
    if (manualSaveBusy) return false;
    const isInspecting = Boolean(inspectingPresetName && inspectingPresetDraft);
    const hostState = getHostPresetState({ getContext });
    if (!isInspecting && (hostState.isGuiPreset || !hostState.activePreset)) {
      setSaveState('warn', '仅内存（点另存建档）');
      toastMessage('默认预设无法直接覆写，请点左侧「另存副本」保存为独立预设', 'info');
      return false;
    }
    manualSaveBusy = true;
    updateSaveBadgeVisual();
    try {
      flushTypingSync({ immediateRender: true });
      await syncHostPromptsIfLive({ immediateRender: true });
      const snap = captureActiveEditSnapshot();
      if (!snap || snap.isGuiPreset || !snap.presetName) {
        setSaveState('warn', '仅内存（点另存建档）');
        return false;
      }
      autoSaver.schedule(snap);
      const ok = await autoSaver.flush();
      if (ok) {
        setSaveState('ok', '已保存');
        toastMessage(`已保存预设「${snap.presetName}」`, 'success');
      } else {
        toastMessage('预设保存失败，请检查酒馆后端连接', 'warning');
      }
      return ok;
    } catch (err) {
      setSaveState('err', '预设保存失败，请检查后端连接');
      toastMessage(err?.message || '预设保存失败，请检查后端连接', 'error');
      return false;
    } finally {
      manualSaveBusy = false;
      updateSaveBadgeVisual();
    }
  }

  function syncRenderedSignatureNow(doc = globalThis.document) {
    if (!isOpen || !doc) return;
    lastRenderedSignature = buildRefreshSignature(doc);
  }

  function scheduleAutoPersist() {
    syncRenderedSignatureNow();
    autoSaver.schedule();
  }

  const postGroupGuardTimers = [];
  function clearPostGroupGuardTimers() {
    while (postGroupGuardTimers.length) {
      globalThis.clearTimeout(postGroupGuardTimers.pop());
    }
  }
  function schedulePostGroupMutationGuardCheck() {
    clearPostGroupGuardTimers();
    if (inspectingPresetName) return;
    const oaiNow = getContext?.()?.chatCompletionSettings;
    if (!hasActivePresetPromptGroupGuard(oaiNow)) return;
    for (const delayMs of [480, 1400]) {
      const tid = globalThis.setTimeout(() => {
        const idx = postGroupGuardTimers.indexOf(tid);
        if (idx >= 0) postGroupGuardTimers.splice(idx, 1);
        if (inspectingPresetName) return;
        const editTarget = resolveActiveEditTarget(getContext?.(), globalThis.document);
        if (!editTarget?.targetObj) return;
        const res = reconcileGuardedPresetPromptGroups(editTarget.targetObj, {
          fallbackPreset: editTarget.fallbackPreset,
        });
        if (res?.restored) {
          scheduleAutoPersist();
          if (isOpen) {
            renderPromptListOnly();
          }
        }
      }, delayMs);
      postGroupGuardTimers.push(tid);
    }
  }

  function flushTypingSync({ immediateRender = false } = {}) {
    if (!typingSyncTimer && !typingPendingPromptId) return;
    if (typingSyncTimer) {
      clearTimeout(typingSyncTimer);
      typingSyncTimer = 0;
    }
    const changedId = typingPendingPromptId;
    typingPendingPromptId = '';
    refreshPromptCounterHeader();
    void syncHostPromptsIfLive({
      changedPromptId: changedId,
      immediateRender,
    });
    scheduleAutoPersist();
  }

  function scheduleTypingSync(promptId) {
    typingPendingPromptId = String(promptId || '');
    if (typingSyncTimer) {
      clearTimeout(typingSyncTimer);
    }
    typingSyncTimer = setTimeout(() => {
      typingSyncTimer = 0;
      flushTypingSync({ immediateRender: false });
    }, 450);
  }

  async function flushPendingPersistIfAny() {
    flushTypingSync({ immediateRender: false });
    await autoSaver.flush();
  }

  const assistantPanel = createPresetAssistantPanel({
    getContext,
    store,
    autoSaver,
    onAppliedOrUndone: ({ type, result }) => {
      if (type === 'clear_history') {
        if (isOpen) {
          renderBodyPreservingVaultScroll();
        }
        return;
      }
      if (type === 'save_as' && result?.presetName) {
        updatePresetStudioInStore(
          recordPresetImportedAt(store.get().presetStudio, [result.presetName]),
          { silent: true },
        );
      }
      if (result?.isGuiPreset) {
        setSaveState('warn', '已内存生效 · 默认预设点「另存副本」防刷新丢失');
      } else if (result?.message) {
        setSaveState('ok', result.message);
      }
      onPresetChanged?.();
      if (isOpen) {
        renderBodyPreservingVaultScroll();
      }
    },
    onRequestCollapse: () => {
      assistantOpen = false;
      if (isOpen) {
        renderBodyPreservingVaultScroll();
      }
    },
    onOpenApiDock: () => {
      close();
      onOpenApiDock?.();
    },
  });

  if (assistantPanel.hasPendingPlan()) {
    assistantOpen = true;
  }

  function computePinnedKeysForBindingDrawer(targetPresetName) {
    const pinned = [];
    const activeKey = getEntityBindingKey(getContext?.());
    if (activeKey) pinned.push(activeKey);
    const bindings = store.get().presetStudio?.charBindings || {};
    for (const [k, v] of Object.entries(bindings)) {
      if (v === targetPresetName && !pinned.includes(k)) {
        pinned.push(k);
      }
    }
    return pinned;
  }

  async function triggerJsonDownload(fileName, jsonText) {
    const BlobCtor = globalThis.Blob || Blob;
    const blob = new BlobCtor([jsonText], { type: 'application/json;charset=utf-8' });
    return saveExportBlob(blob, fileName, {
      doc: globalThis.document,
      root: globalThis,
      textContent: jsonText,
    });
  }

  async function handleSelectPreset(targetName) {
    if (!targetName || presetSwitchInFlight) return;
    presetSwitchInFlight = true;
    internalBusy = true;
    try {
      await flushPendingPersistIfAny();
      const res = await selectHostPresetByName(targetName, { getContext, store });
      if (!res.ok) {
        toastMessage(
          res.reason === 'switch_blocked'
            ? `切换预设「${targetName}」被酒馆或第三方脚本拦截未生效，已保持原预设`
            : `切换预设「${targetName}」失败`,
          'warning',
        );
        renderHeader();
        renderBodyPreservingScroll();
        return;
      }
      renamingPresetName = '';
      expandedManagePreset = '';
      inspectingPresetName = '';
      inspectingPresetDraft = null;
      recentImportNotice = null;
      confirmDeletePresetName = '';
      confirmDeletePromptId = '';
      expandedPromptId = '';
      promptSelectedIds.clear();
      promptOpenSnapshot = null;
      promptSearchQuery = '';
      lastClosedScrollTop = 0;
      lastClosedScrollPreset = '';
      openScrollRestoreSeq += 1;
      markNativeTokensPending();
      setSaveState('ok', `已启用预设：${targetName}`);
      onPresetChanged?.();
      if (isOpen) renderBody();
    } finally {
      presetSwitchInFlight = false;
      setTimeout(() => {
        internalBusy = false;
      }, 80);
    }
  }

  function updatePresetStudioInStore(nextPresetStudio, { silent = true } = {}) {
    store.update({ presetStudio: nextPresetStudio }, { silent });
  }

  function buildRefreshSignature(doc = globalThis.document) {
    const ctx = getContext?.();
    const hostState = getHostPresetState({ getContext, doc });
    const ps = store.get().presetStudio || {};
    const entityKey = getEntityBindingKey(ctx) || '';
    const boundPreset = entityKey ? getBoundPresetForEntity(ps, entityKey) : '';
    const oai = ctx?.chatCompletionSettings || {};
    const gp = readGenerationParams(oai);
    const stats = computePresetTextStats(oai, {
      promptManager: ctx?.promptManager || undefined,
      allowNativeCounts: false,
    });
    const archived = Array.isArray(ps.archivedPresets) ? ps.archivedPresets.join('\u0002') : '';
    const bindingsSig =
      ps.charBindings && typeof ps.charBindings === 'object'
        ? Object.entries(ps.charBindings)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `${k}=${v}`)
            .join('\u0002')
        : '';
    const ttpg = readTtPresetGroupsState(ctx, hostState.presetNames);
    const ttpgSig = ttpg.available
      ? `${ttpg.groups.map(g => `${g.id}:${g.name}:${g.members.length}`).join(',')}|${ttpg.favorites.join(',')}|${ttpgFilter}|${ttpgGroupedView ? 1 : 0}`
      : '';
    const fallbackPresetForSig = hostState.activePreset
      ? readStoredPresetByName(hostState.activePreset, { pm: hostState.presetManager })
      : null;
    const pgStateForSig = readPresetPromptGroups(oai, { fallbackPreset: fallbackPresetForSig });
    const pgSig = pgStateForSig.groups.length
      ? `${pgStateForSig.groups.map(g => `${g.id}:${g.name}`).join(',')}|${Object.entries(pgStateForSig.prompts).map(([pid, m]) => `${pid}=${m?.groupId || ''}`).join(',')}`
      : '';
    const activeReasoningBind = getPresetReasoningBinding(ps, hostState.activePreset);
    const hostReasoningSig = paramsExpanded
      ? getHostReasoningState({ getContext, doc })
      : null;
    return [
      hostState.activePreset || '',
      inspectingPresetName || '',
      hostState.isGuiPreset ? '1' : '0',
      (hostState.presetNames || []).join('\u0001'),
      entityKey,
      boundPreset || '',
      ps.defaultPreset || '',
      archived,
      bindingsSig,
      ttpgSig,
      pgSig,
      `${activeReasoningBind.autoParse}:${activeReasoningBind.templateName}|${hostReasoningSig ? `${hostReasoningSig.autoParse ? 1 : 0}:${hostReasoningSig.activeTemplate}` : '-'}`,
      `${gp.maxContext}:${gp.maxTokens}:${gp.temperature}:${gp.topP}:${gp.topK}:${gp.minP}:${gp.frequencyPenalty}:${gp.presencePenalty}:${gp.streaming ? 1 : 0}:${gp.functionCalling ? 1 : 0}:${gp.continuePrefill ? 1 : 0}:${gp.enableWebSearch ? 1 : 0}:${gp.showThoughts ? 1 : 0}:${gp.mediaInlining ? 1 : 0}:${gp.squashSystemMessages ? 1 : 0}:${gp.reasoningEffort || 'auto'}`,
      `${stats.enabledCount}/${stats.totalCount}:${stats.signature}`,
      assistantOpen ? '1' : '0',
      activeVaultTab,
      vaultListCollapsed ? '1' : '0',
      paramsExpanded ? '1' : '0',
      advancedParamsExpanded ? '1' : '0',
    ].join('\u0003');
  }

  function renderBodyPreservingVaultScroll() {
    const bodyScroll = bodyEl ? bodyEl.scrollTop : 0;
    const presetScroll = liveRefs.presetListWrap ? liveRefs.presetListWrap.scrollTop : 0;
    const bindScroll = liveRefs.bindCharListWrap ? liveRefs.bindCharListWrap.scrollTop : 0;
    const promptScroll = liveRefs.promptListWrap ? liveRefs.promptListWrap.scrollTop : 0;
    const astLogScroll = assistantOpen ? assistantPanel.getScrollTop() : 0;
    const prevBodyMinH = bodyEl?.style?.minHeight || '';
    const prevBodyScrollH = bodyEl ? Number(bodyEl.scrollHeight || 0) : 0;
    if (bodyEl && bodyScroll > 0 && prevBodyScrollH > 0) {
      bodyEl.style.minHeight = `${prevBodyScrollH}px`;
    }
    try {
      renderBody();
    } finally {
      if (bodyEl) {
        bodyEl.style.minHeight = prevBodyMinH;
      }
    }
    const restoreScrolls = () => {
      if (bodyEl && bodyScroll > 0) bodyEl.scrollTop = bodyScroll;
      if (liveRefs.presetListWrap && presetScroll > 0) liveRefs.presetListWrap.scrollTop = presetScroll;
      if (liveRefs.bindCharListWrap && bindScroll > 0) liveRefs.bindCharListWrap.scrollTop = bindScroll;
      if (liveRefs.promptListWrap && promptScroll > 0) liveRefs.promptListWrap.scrollTop = promptScroll;
      if (assistantOpen && astLogScroll > 0) assistantPanel.setScrollTop(astLogScroll);
    };
    restoreScrolls();
    if (bodyScroll > 0 || presetScroll > 0 || bindScroll > 0 || promptScroll > 0) {
      const req = globalThis.requestAnimationFrame;
      if (typeof req === 'function') {
        req(() => {
          if (isOpen && !pointerInsideDown) {
            restoreScrolls();
            req(() => {
              if (isOpen && !pointerInsideDown) {
                restoreScrolls();
              }
            });
          }
        });
      }
    }
  }

  // ===========================================================================
  // 局部渲染 1：角色卡一对多多选绑定列表（搜索 & 连续勾选均不丢焦点与滚动位置）
  // ===========================================================================
  function renderBindCharacterListOnly(targetPresetName) {
    const wrap = liveRefs.bindCharListWrap;
    const doc = globalThis.document;
    if (!wrap || !doc) return;
    const prevScroll = wrap.scrollTop;
    wrap.replaceChildren();

    const ctx = getContext?.();
    const ps = store.get().presetStudio;
    const entities = listBindableEntities(ctx, {
      presetStudio: ps,
      query: bindingCharQuery,
      includeGroups: true,
      pinnedKeys: bindingPinnedKeys,
    });

    if (entities.length === 0) {
      wrap.append(
        el(
          'div',
          'stm-preset-empty-note',
          bindingCharQuery ? '未找到匹配的角色卡或群聊' : '当前酒馆暂无可绑定的角色卡',
        ),
      );
      return;
    }

    for (const ent of entities) {
      const isBoundHere = ent.boundPreset === targetPresetName;
      const isBoundOther = Boolean(ent.boundPreset && ent.boundPreset !== targetPresetName);

      const row = el('button', `stm-bind-char-row${isBoundHere ? ' is-checked' : ''}`);
      row.type = 'button';

      const checkBox = el('span', `stm-bind-checkbox${isBoundHere ? ' is-checked' : ''}`);
      if (isBoundHere) {
        checkBox.innerHTML = svgMarkup('check');
      }

      if (ent.thumbUrl) {
        const avatar = el('img', 'stm-bind-char-avatar');
        avatar.src = ent.thumbUrl;
        avatar.alt = '';
        avatar.loading = 'lazy';
        avatar.decoding = 'async';
        row.append(checkBox, avatar);
      } else {
        row.append(checkBox, createIconNode(doc, 'user', 'stm-row-icon'));
      }

      const nameWrap = el('span', 'stm-bind-char-main');
      nameWrap.append(el('span', 'stm-bind-char-name', ent.name));
      if (isBoundHere) {
        nameWrap.append(el('span', 'stm-bind-char-tag is-current', '已绑此预设'));
      } else if (isBoundOther) {
        nameWrap.append(el('span', 'stm-bind-char-tag is-transfer', `原绑：${ent.boundPreset}（点选转移）`));
      }
      row.append(nameWrap);

      row.addEventListener('click', () => {
        const latestPs = store.get().presetStudio;
        const curBound = getBoundPresetForEntity(latestPs, ent.key);
        const nextPs = setBoundPresetForEntity(
          latestPs,
          ent.key,
          curBound === targetPresetName ? '' : targetPresetName,
        );
        updatePresetStudioInStore(nextPs, { silent: true });

        // 若正处于该角色对话且刚为其绑上此预设，立即同步生效！
        const activeKey = getEntityBindingKey(getContext?.());
        if (activeKey && activeKey === ent.key && curBound !== targetPresetName) {
          void handleSelectPreset(targetPresetName);
          return;
        }
        onPresetChanged?.();
        renderBodyPreservingVaultScroll();
      });

      wrap.append(row);
    }

    if (prevScroll > 0) {
      wrap.scrollTop = prevScroll;
    }
  }

  function runBatchArchivePresets(names, targetArchived) {
    const cleanTargets = [...new Set(names)].filter(Boolean);
    if (cleanTargets.length === 0) return;
    let nextPs = store.get().presetStudio;
    for (const name of cleanTargets) {
      nextPs = toggleArchivePreset(nextPs, name, targetArchived);
      if (bindingDrawerPreset === name) {
        bindingDrawerPreset = '';
        bindingPinnedKeys = [];
      }
      if (expandedManagePreset === name) expandedManagePreset = '';
      if (renamingPresetName === name) renamingPresetName = '';
    }
    updatePresetStudioInStore(nextPs, { silent: true });
    vaultSelectedPresets.clear();
    confirmVaultBatchDelete = false;
    toastMessage(
      targetArchived
        ? `已将 ${cleanTargets.length} 套预设收进预设库`
        : `已将 ${cleanTargets.length} 套预设移回常用预设`,
      'success',
    );
    onPresetChanged?.();
    if (isOpen) renderBodyPreservingVaultScroll();
  }

  async function runBatchDeletePresets(names) {
    const cleanTargets = [...new Set(names)].filter(Boolean);
    if (cleanTargets.length === 0 || vaultBatchBusy) return;
    vaultBatchBusy = true;
    internalBusy = true;
    renderPresetListOnly();
    let deletedCount = 0;
    const skippedNames = [];
    try {
      await flushPendingPersistIfAny();
      for (const name of cleanTargets) {
        const res = await deleteHostPreset({ presetName: name, store, getContext });
        if (res?.ok) {
          deletedCount += 1;
          vaultSelectedPresets.delete(name);
          if (bindingDrawerPreset === name) {
            bindingDrawerPreset = '';
            bindingPinnedKeys = [];
          }
          if (expandedManagePreset === name) expandedManagePreset = '';
          if (renamingPresetName === name) renamingPresetName = '';
          if (inspectingPresetName === name) {
            inspectingPresetName = '';
            inspectingPresetDraft = null;
          }
          if (recentImportNotice?.names?.includes(name)) {
            recentImportNotice = null;
          }
        } else {
          skippedNames.push(name);
        }
      }
    } finally {
      vaultBatchBusy = false;
      internalBusy = false;
      confirmVaultBatchDelete = false;
      vaultSelectedPresets.clear();
    }
    if (deletedCount > 0 && skippedNames.length === 0) {
      toastMessage(`已批量删除 ${deletedCount} 套预设`, 'success');
    } else if (deletedCount > 0) {
      toastMessage(
        `已批量删除 ${deletedCount} 套预设，另有 ${skippedNames.length} 套受保护或删除失败`,
        'warning',
      );
    } else {
      toastMessage('未删除任何预设（当前使用中或仅剩唯一预设受保护）', 'warning');
    }
    onPresetChanged?.();
    if (isOpen) renderBodyPreservingVaultScroll();
  }

  // ===========================================================================
  // 局部渲染 2：「常用预设」与「预设仓库」列表区（搜索时不丢输入框焦点）
  // ===========================================================================
  function renderPresetListOnly() {
    const wrap = liveRefs.presetListWrap;
    const barWrap = liveRefs.ttpgBarWrap;
    const batchBarSlot = liveRefs.vaultBatchBarSlot;
    const doc = globalThis.document;
    if (!wrap || !doc) return;
    const prevListScroll = wrap.scrollTop;
    wrap.replaceChildren();
    if (batchBarSlot) {
      batchBarSlot.replaceChildren();
    }

    const ctx = getContext?.();
    const hostState = getHostPresetState({ getContext, doc });
    const ps = store.get().presetStudio;
    const part = partitionPresetsByArchive(hostState.presetNames, ps, {
      activePresetName: hostState.activePreset,
      query: presetSearchQuery,
    });

    const list = activeVaultTab === 'archived' ? part.archivedPresets : part.commonPresets;
    const ttpg = readTtPresetGroupsState(ctx, hostState.presetNames);
    const supportsFavorites = ttpg.supportsFavorites !== false;

    if (
      (ttpgFilter === 'fav' && !supportsFavorites) ||
      (ttpgFilter !== 'all' &&
        ttpgFilter !== 'fav' &&
        ttpgFilter !== '__uncategorized__' &&
        !ttpg.groups.some(g => g.id === ttpgFilter))
    ) {
      ttpgFilter = 'all';
    }

    const pinActiveItemFirst = items => {
      const idx = items.findIndex(it => it.isActive);
      if (idx <= 0) return items;
      return [items[idx], ...items.slice(0, idx), ...items.slice(idx + 1)];
    };
    const itemByName = new Map(list.map(it => [it.name, it]));
    const favItems = ttpg.available
      ? pinActiveItemFirst(list.filter(it => ttpg.favoriteSet.has(it.name)))
      : [];
    const groupedBuckets = ttpg.available
      ? ttpg.groups
          .map(g => ({
            ...g,
            items: pinActiveItemFirst(g.members.map(name => itemByName.get(name)).filter(Boolean)),
          }))
          .filter(g => g.items.length > 0)
      : [];
    const uncatItems = ttpg.available
      ? pinActiveItemFirst(ttpg.uncategorized.map(name => itemByName.get(name)).filter(Boolean))
      : [];

    // 清理已失效或已变为当前激活态的勾选，防止误删当前预设或跨页签残留
    const validTabNames = new Set(list.filter(it => !it.isActive).map(it => it.name));
    for (const selectedName of [...vaultSelectedPresets]) {
      if (!validTabNames.has(selectedName)) {
        vaultSelectedPresets.delete(selectedName);
      }
    }
    if (vaultSelectedPresets.size === 0) {
      confirmVaultBatchDelete = false;
    }

    const visibleItems = !ttpg.available
      ? list
      : ttpgFilter === 'fav'
        ? favItems
        : ttpgFilter === '__uncategorized__'
          ? uncatItems
          : ttpgFilter !== 'all'
            ? groupedBuckets.find(g => g.id === ttpgFilter)?.items || []
            : list;
    const selectableVisible = visibleItems.filter(it => !it.isActive);

    if (barWrap) {
      barWrap.replaceChildren();
      if (ttpg.available) {
        barWrap.hidden = false;
        const pillsRow = el('div', 'stm-ttpg-pills');

        const makeFilterChip = (key, label, { icon = '' } = {}) => {
          const btn = el(
            'button',
            `stm-ttpg-chip${ttpgFilter === key ? ' is-active' : ''}`,
          );
          btn.type = 'button';
          btn.dataset.ttpgFilter = key;
          if (icon) {
            btn.append(createIconNode(doc, icon, 'stm-inline-svg'));
          }
          btn.append(el('span', '', label));
          btn.addEventListener('click', () => {
            ttpgFilter = ttpgFilter === key && key !== 'all' ? 'all' : key;
            renderPresetListOnly();
          });
          return btn;
        };

        pillsRow.append(makeFilterChip('all', `全部 (${list.length})`));
        if (supportsFavorites) {
          pillsRow.append(makeFilterChip('fav', `收藏 (${favItems.length})`, { icon: 'star' }));
        }
        for (const g of groupedBuckets) {
          pillsRow.append(makeFilterChip(g.id, `${g.name} (${g.items.length})`));
        }
        if (ttpg.hasGroups && uncatItems.length > 0) {
          pillsRow.append(makeFilterChip('__uncategorized__', `未分类 (${uncatItems.length})`));
        }

        const toolsRow = el('div', 'stm-ttpg-tools');
        const groupSourceLabel = ttpg.sourceLabel || '预设分组';
        if (ttpgFilter === 'all' && ttpg.hasGroups) {
          const viewBtn = el(
            'button',
            `stm-ttpg-tool-btn${ttpgGroupedView ? ' is-active' : ''}`,
            ttpgGroupedView ? '分组视图' : '平铺视图',
          );
          viewBtn.type = 'button';
          viewBtn.title = `切换按「${groupSourceLabel}」折叠显示或平铺显示全部预设`;
          viewBtn.addEventListener('click', () => {
            ttpgGroupedView = !ttpgGroupedView;
            renderPresetListOnly();
          });
          toolsRow.append(viewBtn);
        }

        const srgTrigger = doc.getElementById?.('srg-menu-entry');
        const pgTrigger =
          ttpg.source === 'smartGroups'
            ? srgTrigger || doc.getElementById?.('pg-menu-entry') || doc.getElementById?.('pg-floating')
            : doc.getElementById?.('pg-menu-entry') || doc.getElementById?.('pg-floating') || srgTrigger;
        if (pgTrigger) {
          const manageGroupsBtn = el('button', 'stm-ttpg-tool-btn', '管理分组');
          manageGroupsBtn.type = 'button';
          manageGroupsBtn.title = `打开「${groupSourceLabel}」插件面板以编辑分组、智能整理或排序`;
          manageGroupsBtn.addEventListener('click', () => {
            close();
            setTimeout(() => {
              const targetTrigger =
                ttpg.source === 'smartGroups'
                  ? doc.getElementById?.('srg-menu-entry') ||
                    doc.getElementById?.('pg-menu-entry') ||
                    doc.getElementById?.('pg-floating')
                  : doc.getElementById?.('pg-menu-entry') ||
                    doc.getElementById?.('pg-floating') ||
                    doc.getElementById?.('srg-menu-entry');
              targetTrigger?.click?.();
            }, 30);
          });
          toolsRow.append(manageGroupsBtn);
        }

        barWrap.append(pillsRow, toolsRow);
      } else {
        barWrap.hidden = true;
      }
    }

    if (batchBarSlot) {
      if (vaultBatchMode) {
        batchBarSlot.hidden = false;
        const batchBar = el('div', 'stm-preset-batch-bar');
        const batchLeft = el('div', 'stm-preset-batch-group');

        const allVisibleSelected =
          selectableVisible.length > 0 &&
          selectableVisible.every(it => vaultSelectedPresets.has(it.name));
        const selectAllBtn = el(
          'button',
          'stm-preset-mini-btn stm-preset-batch-select-all',
          allVisibleSelected
            ? `取消全选当前 (${selectableVisible.length})`
            : presetSearchQuery.trim() || ttpgFilter !== 'all'
              ? `全选当前筛选 (${selectableVisible.length})`
              : `全选可整理项 (${selectableVisible.length})`,
        );
        selectAllBtn.type = 'button';
        selectAllBtn.disabled = selectableVisible.length === 0 || vaultBatchBusy;
        selectAllBtn.addEventListener('click', () => {
          confirmVaultBatchDelete = false;
          if (allVisibleSelected) {
            for (const it of selectableVisible) vaultSelectedPresets.delete(it.name);
          } else {
            for (const it of selectableVisible) vaultSelectedPresets.add(it.name);
          }
          renderPresetListOnly();
        });
        batchLeft.append(selectAllBtn);

        const selCount = vaultSelectedPresets.size;
        if (selCount > 0) {
          batchLeft.append(el('span', 'stm-preset-batch-count', `已选 ${selCount} 套`));
          const clearBtn = el('button', 'stm-reset-link', '清空');
          clearBtn.type = 'button';
          clearBtn.disabled = vaultBatchBusy;
          clearBtn.addEventListener('click', () => {
            vaultSelectedPresets.clear();
            confirmVaultBatchDelete = false;
            renderPresetListOnly();
          });
          batchLeft.append(clearBtn);
        } else {
          batchLeft.append(
            el('span', 'stm-preset-batch-hint', '使用中的预设自动锁定保护'),
          );
        }

        const batchRight = el('div', 'stm-preset-batch-group');
        const targetArchived = activeVaultTab !== 'archived';
        const batchArchiveBtn = el(
          'button',
          'stm-preset-mini-btn stm-preset-batch-archive-btn',
        );
        batchArchiveBtn.type = 'button';
        batchArchiveBtn.disabled = selCount === 0 || vaultBatchBusy;
        batchArchiveBtn.append(
          createIconNode(doc, 'archive', 'stm-inline-svg'),
          el(
            'span',
            '',
            selCount > 0
              ? targetArchived
                ? `收进仓库 (${selCount})`
                : `移回常用 (${selCount})`
              : targetArchived
                ? '收进仓库'
                : '移回常用',
          ),
        );
        batchArchiveBtn.addEventListener('click', () => {
          runBatchArchivePresets([...vaultSelectedPresets], targetArchived);
        });
        batchRight.append(batchArchiveBtn);

        if (confirmVaultBatchDelete && selCount > 0) {
          const confirmBtn = el(
            'button',
            'stm-preset-mini-btn is-danger is-confirm stm-preset-batch-confirm-btn',
            vaultBatchBusy ? '正在删除…' : `确认永久删除 ${selCount} 套?`,
          );
          confirmBtn.type = 'button';
          confirmBtn.disabled = vaultBatchBusy;
          confirmBtn.addEventListener('click', () => {
            void runBatchDeletePresets([...vaultSelectedPresets]);
          });
          const cancelBtn = el('button', 'stm-preset-mini-btn', '取消');
          cancelBtn.type = 'button';
          cancelBtn.disabled = vaultBatchBusy;
          cancelBtn.addEventListener('click', () => {
            confirmVaultBatchDelete = false;
            renderPresetListOnly();
          });
          batchRight.append(confirmBtn, cancelBtn);
        } else {
          const delBatchBtn = el(
            'button',
            'stm-preset-mini-btn is-danger stm-preset-batch-del-btn',
          );
          delBatchBtn.type = 'button';
          delBatchBtn.disabled = selCount === 0 || vaultBatchBusy || part.totalCount <= 1;
          delBatchBtn.append(
            createIconNode(doc, 'trash', 'stm-inline-svg'),
            el('span', '', selCount > 0 ? `删除已选 (${selCount})` : '删除已选'),
          );
          delBatchBtn.addEventListener('click', () => {
            if (vaultSelectedPresets.size === 0 || vaultBatchBusy) return;
            confirmVaultBatchDelete = true;
            renderPresetListOnly();
          });
          batchRight.append(delBatchBtn);
        }

        batchBar.append(batchLeft, batchRight);
        batchBarSlot.append(batchBar);
      } else {
        batchBarSlot.hidden = true;
      }
    }

    if (list.length === 0) {
      const emptyMsg = presetSearchQuery
        ? `在${activeVaultTab === 'archived' ? '预设库' : '常用预设'}中未找到匹配「${presetSearchQuery}」的预设`
        : activeVaultTab === 'archived'
          ? '预设库目前为空 · 可将平时低频使用的备用预设「收进预设库」，保持常用列表清爽'
          : part.totalArchivedCount > 0
            ? '所有预设均已收进「预设库」，可切到右侧预设库页签启用或移回常用'
            : '暂未读取到预设，可点击上方「导入预设」载入本地 .json 预设文件';
      wrap.append(el('div', 'stm-preset-empty-note', emptyMsg));
      return;
    }

    const buildPresetCard = item => {
      const isBatchChecked = vaultBatchMode && !item.isActive && vaultSelectedPresets.has(item.name);
      const isBindOpen = !vaultBatchMode && bindingDrawerPreset === item.name;
      const isRenamingThis = !vaultBatchMode && renamingPresetName === item.name;
      const showManageBar =
        !vaultBatchMode &&
        (item.isActive || expandedManagePreset === item.name || isBindOpen || isRenamingThis);
      const card = el(
        'div',
        `stm-preset-item-wrap${item.isActive ? ' is-active' : ''}${
          isBatchChecked ? ' is-batch-selected' : ''
        }`,
      );
      const mainRow = el('div', 'stm-preset-item-row');

      // 左侧点击主体：常规态切预设，批量态勾选/取消勾选（当前激活预设自动锁定保护）
      const pickBtn = el('button', 'stm-preset-pick-btn');
      pickBtn.type = 'button';
      if (vaultBatchMode) {
        pickBtn.disabled = Boolean(item.isActive || vaultBatchBusy);
        pickBtn.title = item.isActive
          ? `「${item.name}」正在使用中，受保护不可批量操作`
          : isBatchChecked
            ? `取消勾选：${item.name}`
            : `勾选：${item.name}`;
        const checkBox = el(
          'span',
          `stm-preset-batch-check${isBatchChecked ? ' is-checked' : ''}${
            item.isActive ? ' is-locked' : ''
          }`,
        );
        if (isBatchChecked) {
          checkBox.innerHTML = svgMarkup('check');
        }
        pickBtn.append(checkBox, el('span', 'stm-preset-item-name', item.name));
        pickBtn.addEventListener('click', () => {
          if (item.isActive || vaultBatchBusy) return;
          confirmVaultBatchDelete = false;
          if (vaultSelectedPresets.has(item.name)) {
            vaultSelectedPresets.delete(item.name);
          } else {
            vaultSelectedPresets.add(item.name);
          }
          renderPresetListOnly();
        });
      } else {
        pickBtn.title = item.isActive ? `当前正在使用：${item.name}` : `点击切换至预设：${item.name}`;

        const indicator = el('span', `stm-preset-radio${item.isActive ? ' is-active' : ''}`);
        if (item.isActive) {
          indicator.innerHTML = svgMarkup('check');
        }
        pickBtn.append(indicator, el('span', 'stm-preset-item-name', item.name));

        pickBtn.addEventListener('click', () => {
          if (item.isActive) return;
          void handleSelectPreset(item.name);
        });
      }

      const rightMeta = el('div', 'stm-preset-row-meta');
      if (item.isActive) {
        rightMeta.append(
          el(
            'span',
            vaultBatchMode ? 'stm-preset-badge is-subtle' : 'stm-preset-badge is-active-pin',
            vaultBatchMode ? '使用中 · 已锁定' : '使用中',
          ),
        );
      } else if (inspectingPresetName === item.name) {
        rightMeta.append(
          el('span', 'stm-preset-badge is-inspecting', '预览编辑中'),
        );
      }
      if (!vaultBatchMode && ttpg.available && supportsFavorites) {
        const isFav = ttpg.favoriteSet.has(item.name);
        const starBtn = el('button', `stm-ttpg-star-btn${isFav ? ' is-fav' : ''}`);
        starBtn.type = 'button';
        starBtn.title = isFav ? '取消预设分组收藏' : '加入预设分组收藏';
        starBtn.setAttribute('aria-label', starBtn.title);
        starBtn.setAttribute('aria-pressed', isFav ? 'true' : 'false');
        starBtn.append(createIconNode(doc, 'star', 'stm-inline-svg'));
        starBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          toggleTtPresetGroupFavorite(getContext?.(), item.name);
          renderPresetListOnly();
        });
        rightMeta.append(starBtn);
      }
      if (item.isDefault) {
        rightMeta.append(el('span', 'stm-preset-badge is-default', '默认'));
      }
      if (item.boundCount > 0) {
        rightMeta.append(el('span', 'stm-preset-badge is-bound', `绑${item.boundCount}卡`));
      }
      if (!vaultBatchMode && item.importedAt > 0) {
        const importFmt = formatSubtleImportTime(item.importedAt);
        if (importFmt.shortText) {
          const timeSpan = el('span', 'stm-subtle-import-time', importFmt.shortText);
          timeSpan.title = importFmt.fullTitle;
          rightMeta.append(timeSpan);
        }
      }

      if (!vaultBatchMode && !item.isActive) {
        const manageToggleBtn = el(
          'button',
          `stm-preset-manage-toggle${showManageBar ? ' is-open' : ''}`,
          showManageBar ? '收起 ▴' : '管理 ▾',
        );
        manageToggleBtn.type = 'button';
        manageToggleBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          confirmDeletePresetName = '';
          if (showManageBar) {
            expandedManagePreset = '';
            if (bindingDrawerPreset === item.name) {
              bindingDrawerPreset = '';
              bindingPinnedKeys = [];
            }
          } else {
            expandedManagePreset = item.name;
          }
          renderPresetListOnly();
        });
        rightMeta.append(manageToggleBtn);
      }

      mainRow.append(pickBtn, rightMeta);
      card.append(mainRow);

      // 仅「当前使用中」或手动点「管理」时展开操作栏，保持列表清爽高密度
      if (showManageBar) {
        const actions = el('div', 'stm-preset-item-actions');

        // 0) 非激活预设提供「查看/编辑」入口（不切换当前对话预设，离线预览与编辑条目）
        if (!item.isActive) {
          const isInspectingThis = inspectingPresetName === item.name;
          const inspectBtn = el(
            'button',
            `stm-preset-mini-btn stm-preset-inspect-btn${isInspectingThis ? ' is-active' : ''}`,
          );
          inspectBtn.type = 'button';
          inspectBtn.title = isInspectingThis
            ? '退出离线编辑，回到当前对话预设'
            : `不切换当前对话预设，直接查看并编辑「${item.name}」的条目（修改自动保存到该预设）`;
          inspectBtn.append(
            createIconNode(doc, 'eye', 'stm-inline-svg'),
            el('span', '', isInspectingThis ? '退出编辑' : '查看/编辑'),
          );
          inspectBtn.addEventListener('click', () => {
            if (isInspectingThis) {
              void exitInspectPreset({ rerender: true });
            } else {
              void enterInspectPreset(item.name);
            }
          });
          actions.append(inspectBtn);
        }

        // 1) 一对多绑卡按钮
        const bindBtn = el(
          'button',
          `stm-preset-mini-btn${isBindOpen || item.boundCount > 0 ? ' is-highlight' : ''}`,
        );
        bindBtn.type = 'button';
        bindBtn.title = '选择要绑定到此预设的一张或多张角色卡';
        bindBtn.append(
          createIconNode(doc, 'link', 'stm-inline-svg'),
          el('span', '', item.boundCount > 0 ? `绑卡(${item.boundCount})` : '绑卡'),
        );
        bindBtn.addEventListener('click', () => {
          if (bindingDrawerPreset === item.name) {
            bindingDrawerPreset = '';
            bindingPinnedKeys = [];
          } else {
            bindingDrawerPreset = item.name;
            bindingCharQuery = '';
            bindingPinnedKeys = computePinnedKeysForBindingDrawer(item.name);
          }
          renderPresetListOnly();
        });
        actions.append(bindBtn);

        // 2) 设为默认 / 取消默认按钮
        const defBtn = el('button', `stm-preset-mini-btn${item.isDefault ? ' is-active' : ''}`);
        defBtn.type = 'button';
        defBtn.title = item.isDefault
          ? '取消全局默认预设（恢复酒馆自由状态）'
          : '设为全局默认预设（所有未单独绑卡的角色进入时自动使用此预设）';
        defBtn.append(
          createIconNode(doc, 'pin', 'stm-inline-svg'),
          el('span', '', item.isDefault ? '取消默认' : '设为默认'),
        );
        defBtn.addEventListener('click', () => {
          const nextPs = setDefaultPresetName(
            store.get().presetStudio,
            item.isDefault ? '' : item.name,
          );
          updatePresetStudioInStore(nextPs, { silent: true });
          onPresetChanged?.();
          toastMessage(
            item.isDefault ? '已取消全局默认预设' : `已将「${item.name}」设为全局默认预设`,
            'info',
          );
          renderBodyPreservingVaultScroll();
        });
        actions.append(defBtn);

        // 3) 改名（就地展开输入框，自动同步全部角色卡绑定）
        if (!hostState.isGuiPreset) {
          const renBtn = el(
            'button',
            `stm-preset-mini-btn stm-preset-rename-btn${isRenamingThis ? ' is-active' : ''}`,
          );
          renBtn.type = 'button';
          renBtn.title = `重命名「${item.name}」（自动同步更新全部角色卡绑定）`;
          renBtn.append(
            createIconNode(doc, 'edit', 'stm-inline-svg'),
            el('span', '', isRenamingThis ? '取消改名' : '改名'),
          );
          renBtn.addEventListener('click', () => {
            if (renamingPresetName === item.name) {
              renamingPresetName = '';
            } else {
              renamingPresetName = item.name;
              renameDraft = item.name;
            }
            renderPresetListOnly();
          });
          actions.append(renBtn);
        }

        // 4) 收进仓库 / 移回常用
        const archBtn = el('button', 'stm-preset-mini-btn');
        archBtn.type = 'button';
        archBtn.title = item.isArchived
          ? '移回「常用预设」列表'
          : '收进「预设库」（文件完好保留，绑了此预设的角色卡依然自动切，只是平时不占常用列表）';
        archBtn.append(
          createIconNode(doc, 'archive', 'stm-inline-svg'),
          el('span', '', item.isArchived ? '移回常用' : '收进仓库'),
        );
        archBtn.addEventListener('click', () => {
          const nextPs = toggleArchivePreset(store.get().presetStudio, item.name, !item.isArchived);
          updatePresetStudioInStore(nextPs, { silent: true });
          if (bindingDrawerPreset === item.name) {
            bindingDrawerPreset = '';
            bindingPinnedKeys = [];
          }
          if (expandedManagePreset === item.name) {
            expandedManagePreset = '';
          }
          if (renamingPresetName === item.name) {
            renamingPresetName = '';
          }
          toastMessage(
            item.isArchived
              ? `已将「${item.name}」移回常用预设`
              : `已将「${item.name}」收进预设库`,
            'info',
          );
          renderBodyPreservingVaultScroll();
        });
        actions.append(archBtn);

        // 5) 导出备份
        const expBtn = el('button', 'stm-preset-mini-btn');
        expBtn.type = 'button';
        expBtn.title = `导出「${item.name}」为纯净 .json 备份文件（自动剥离连接敏感信息）`;
        expBtn.append(createIconNode(doc, 'upload', 'stm-inline-svg'), el('span', '', '导出'));
        expBtn.addEventListener('click', async () => {
          if (exportingPresetBusy) return;
          exportingPresetBusy = true;
          expBtn.disabled = true;
          try {
            await new Promise(resolve => setTimeout(resolve, 0));
            const exported = exportPresetToJsonString(item.name, { getContext });
            if (exported.ok === false) {
              toastMessage(`无法读取预设「${item.name}」的数据，请刷新后重试`, 'warning');
              return;
            }
            const saveRes = await triggerJsonDownload(exported.fileName, exported.jsonText);
            if (!saveRes?.cancelled && saveRes?.mode !== 'tauri-fallback') {
              toastMessage(`已导出预设：${exported.fileName}`, 'success');
            }
          } finally {
            exportingPresetBusy = false;
            expBtn.disabled = false;
          }
        });
        actions.append(expBtn);

        // 6) 防误删二次确认删除（仅非当前使用预设显示删除按钮，省去当前预设上的灰色无效按钮）
        if (!item.isActive && part.totalCount > 1) {
          const isConfirmingDel = confirmDeletePresetName === item.name;
          const delBtn = el(
            'button',
            `stm-preset-mini-btn is-danger${isConfirmingDel ? ' is-confirm' : ''}`,
          );
          delBtn.type = 'button';
          delBtn.title = '从酒馆永久删除此预设（建议删除前先点导出备份）';
          delBtn.append(
            createIconNode(doc, 'trash', 'stm-inline-svg'),
            el('span', '', isConfirmingDel ? '确认删除?' : '删除'),
          );
          delBtn.addEventListener('click', async () => {
            if (confirmDeletePresetName !== item.name) {
              confirmDeletePresetName = item.name;
              renderPresetListOnly();
              return;
            }
            confirmDeletePresetName = '';
            await flushPendingPersistIfAny();
            const res = await deleteHostPreset({ presetName: item.name, store, getContext });
            toastMessage(res.message, res.ok ? 'success' : 'warning');
            if (bindingDrawerPreset === item.name) {
              bindingDrawerPreset = '';
              bindingPinnedKeys = [];
            }
            if (expandedManagePreset === item.name) {
              expandedManagePreset = '';
            }
            if (renamingPresetName === item.name) {
              renamingPresetName = '';
            }
            if (inspectingPresetName === item.name) {
              inspectingPresetName = '';
              inspectingPresetDraft = null;
            }
            if (recentImportNotice?.names?.includes(item.name)) {
              recentImportNotice = null;
            }
            onPresetChanged?.();
            if (isOpen) renderBodyPreservingVaultScroll();
          });
          actions.append(delBtn);
        }

        card.append(actions);
      }

      // 若点击了该预设的「改名」，就地在预设行内展开改名框
      if (isRenamingThis) {
        const renameBar = el('div', 'stm-preset-rename-bar');
        const rInput = el('input', 'stm-api-input stm-compact-input');
        rInput.type = 'text';
        rInput.value = renameDraft;
        rInput.placeholder = '输入新的预设名称…';

        const submitRename = async () => {
          const nextName = rInput.value.trim();
          if (!nextName || nextName === item.name) {
            renamingPresetName = '';
            renderPresetListOnly();
            return;
          }
          try {
            await flushPendingPersistIfAny();
            const res = await renameHostPreset({
              oldName: item.name,
              newName: nextName,
              store,
              getContext,
            });
            renamingPresetName = '';
            if (expandedManagePreset === item.name) {
              expandedManagePreset = res.name || '';
            }
            if (inspectingPresetName === item.name && res.ok && res.name) {
              inspectingPresetName = res.name;
            }
            if (recentImportNotice?.primaryName === item.name && res.ok && res.name) {
              recentImportNotice.primaryName = res.name;
            }
            if (res.ok) {
              toastMessage(`已重命名为「${res.name}」（角色绑定已自动同步）`, 'success');
              setSaveState('ok', '重命名已生效');
              onPresetChanged?.();
            }
            renderBodyPreservingVaultScroll();
          } catch (err) {
            toastMessage(err?.message || '重命名失败', 'warning');
          }
        };

        rInput.addEventListener('input', () => {
          renameDraft = rInput.value;
        });
        rInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter') {
            evt.preventDefault();
            void submitRename();
          } else if (evt.key === 'Escape') {
            evt.stopPropagation();
            renamingPresetName = '';
            renderPresetListOnly();
          }
        });

        const okBtn = el('button', 'stm-connect-btn stm-compact-btn', '确认');
        okBtn.type = 'button';
        okBtn.addEventListener('click', () => void submitRename());

        const cancelBtn = el('button', 'stm-probe-btn stm-compact-btn', '取消');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => {
          renamingPresetName = '';
          renderPresetListOnly();
        });

        renameBar.append(rInput, okBtn, cancelBtn);
        card.append(renameBar);
        setTimeout(() => rInput.focus?.(), 10);
      }

      // 若点击了该预设的「绑卡」，在下方原地展开角色卡多选面板
      if (isBindOpen) {
        const drawer = el('div', 'stm-bind-drawer');
        const dHead = el('div', 'stm-bind-drawer-head');
        dHead.append(
          el(
            'span',
            'stm-bind-drawer-title',
            `勾选要专属使用「${item.name}」的角色卡（进卡自动秒切，取消勾选改回全局默认）`,
          ),
        );

        const dHeadRight = el('div', 'stm-bind-drawer-actions');
        if (item.boundCount > 0) {
          const clearAllBtn = el('button', 'stm-danger-link', '清空此预设绑卡');
          clearAllBtn.type = 'button';
          clearAllBtn.addEventListener('click', () => {
            const curPs = store.get().presetStudio;
            let nextPs = curPs;
            for (const k of item.boundKeys) {
              nextPs = setBoundPresetForEntity(nextPs, k, '');
            }
            updatePresetStudioInStore(nextPs, { silent: true });
            renderBodyPreservingVaultScroll();
          });
          dHeadRight.append(clearAllBtn);
        }

        const closeBindBtn = el('button', 'stm-reset-link', '收起 ▴');
        closeBindBtn.type = 'button';
        closeBindBtn.addEventListener('click', () => {
          bindingDrawerPreset = '';
          bindingPinnedKeys = [];
          renderPresetListOnly();
        });
        dHeadRight.append(closeBindBtn);
        dHead.append(dHeadRight);

        const searchWrap = el('div', 'stm-model-search-box');
        searchWrap.append(createIconNode(doc, 'search', 'stm-model-search-icon'));
        const charSearchInput = el('input', 'stm-api-input stm-model-combo-input stm-compact-input');
        charSearchInput.type = 'text';
        charSearchInput.placeholder = '搜索角色卡名称…';
        charSearchInput.value = bindingCharQuery;
        charSearchInput.addEventListener('input', () => {
          bindingCharQuery = charSearchInput.value;
          renderBindCharacterListOnly(item.name);
        });
        searchWrap.append(charSearchInput);

        const charListWrap = el('div', 'stm-bind-char-grid');
        liveRefs.bindCharListWrap = charListWrap;

        drawer.append(dHead, searchWrap, charListWrap);
        card.append(drawer);
        renderBindCharacterListOnly(item.name);
      }

      return card;
    };

    if (!ttpg.available) {
      for (const item of list) {
        wrap.append(buildPresetCard(item));
      }
    } else if (ttpgFilter === 'fav') {
      if (favItems.length === 0) {
        wrap.append(
          el('div', 'stm-preset-empty-note', '当前暂无已收藏的预设 · 点预设右侧星标即可加入收藏'),
        );
      } else {
        for (const item of favItems) {
          wrap.append(buildPresetCard(item));
        }
      }
    } else if (ttpgFilter === '__uncategorized__') {
      if (uncatItems.length === 0) {
        wrap.append(el('div', 'stm-preset-empty-note', '当前没有未分类预设'));
      } else {
        for (const item of uncatItems) {
          wrap.append(buildPresetCard(item));
        }
      }
    } else if (ttpgFilter !== 'all') {
      const targetBucket = groupedBuckets.find(g => g.id === ttpgFilter);
      if (!targetBucket || targetBucket.items.length === 0) {
        wrap.append(el('div', 'stm-preset-empty-note', '该分组在当前列表下暂无匹配预设'));
      } else {
        for (const item of targetBucket.items) {
          wrap.append(buildPresetCard(item));
        }
      }
    } else if (ttpgGroupedView && ttpg.hasGroups) {
      const folders = [...groupedBuckets];
      if (uncatItems.length > 0) {
        folders.push({ id: '__uncategorized__', name: '未分类', items: uncatItems });
      }
      const searching = Boolean(presetSearchQuery.trim());
      const activeFolderIdx = folders.findIndex(f => f.items.some(it => it.isActive));
      if (activeFolderIdx > 0) {
        const [activeFolder] = folders.splice(activeFolderIdx, 1);
        folders.unshift(activeFolder);
      }
      const anyHasActive = activeFolderIdx >= 0;

      for (let idx = 0; idx < folders.length; idx += 1) {
        const folder = folders[idx];
        const hasActiveHere = folder.items.some(it => it.isActive);
        const isExpanded = searching
          ? true
          : ttpgExpandedGroups.has(folder.id)
            ? Boolean(ttpgExpandedGroups.get(folder.id))
            : anyHasActive
              ? hasActiveHere
              : idx === 0;

        const folderEl = el('div', `stm-ttpg-folder${isExpanded ? ' is-open' : ''}`);
        folderEl.dataset.ttpgGroupId = folder.id;

        const headBtn = el('button', 'stm-ttpg-folder-head');
        headBtn.type = 'button';
        headBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
        const headLeft = el('span', 'stm-ttpg-folder-left');
        headLeft.append(
          createIconNode(doc, 'chevron', 'stm-ttpg-folder-chevron'),
          el('span', 'stm-ttpg-folder-name', folder.name),
          el('span', 'stm-ttpg-folder-count', String(folder.items.length)),
        );
        headBtn.append(headLeft);
        if (hasActiveHere) {
          headBtn.append(el('span', 'stm-ttpg-folder-active-tag', '当前使用'));
        }
        headBtn.addEventListener('click', () => {
          ttpgExpandedGroups.set(folder.id, !isExpanded);
          renderPresetListOnly();
        });
        folderEl.append(headBtn);

        if (isExpanded) {
          const bodyBox = el('div', 'stm-ttpg-folder-body');
          for (const item of folder.items) {
            bodyBox.append(buildPresetCard(item));
          }
          folderEl.append(bodyBox);
        }
        wrap.append(folderEl);
      }
    } else {
      for (const item of list) {
        wrap.append(buildPresetCard(item));
      }
    }

    if (prevListScroll > 0) {
      wrap.scrollTop = prevListScroll;
    }
  }

  // ===========================================================================
  // 局部渲染 3：提示词条目列表与内联编辑器（搜索/过滤/编辑均保持流畅焦点）
  // ===========================================================================
  function formatStatNumber(num) {
    const n = Math.max(0, Math.round(Number(num) || 0));
    return n.toLocaleString ? n.toLocaleString('en-US') : String(n);
  }

  function formatPresetStatsText(stats, exactTokens = null, { syncingTotal = false } = {}) {
    const hasExact = Number.isFinite(exactTokens) && exactTokens >= 0;
    const tokNum = hasExact ? exactTokens : stats.estimatedEnabledTokens;
    const presetVal =
      stats.enabledChars === 0
        ? '0'
        : `${hasExact ? '' : '约 '}${formatStatNumber(tokNum)}`;
    if (stats.nativeTotalTokens > 0) {
      return `预设 ${presetVal} / 总计 ${formatStatNumber(stats.nativeTotalTokens)} Token`;
    }
    if (syncingTotal) {
      return `预设 ${presetVal} / 总计 同步中…`;
    }
    return `预设 ${presetVal} Token`;
  }

  function formatPresetStatsTitle(
    stats,
    exactTokens = null,
    { inActiveChat = false, syncingTotal = false } = {},
  ) {
    const hasExact = Number.isFinite(exactTokens) && exactTokens >= 0;
    const presetLine = hasExact
      ? `当前已启用预设条目 ${formatStatNumber(exactTokens)} Token`
      : `当前已启用预设条目约 ${formatStatNumber(stats.estimatedEnabledTokens)} Token（正在按酒馆分词器计算精确值）`;
    let totalLine = '';
    if (stats.nativeTotalTokens > 0) {
      totalLine = ` · 当前对话上下文总计 ${formatStatNumber(stats.nativeTotalTokens)} Token（含角色卡/世界书/历史记录）`;
    } else if (syncingTotal) {
      totalLine = ' · 正在等待酒馆同步当前对话上下文与动态宏的精确 Token 统计';
    } else if (!inActiveChat) {
      totalLine = '（当前在首页，仅统计预设静态正文；进入角色卡后将同步实际预设与对话总计 Token）';
    }
    return `${presetLine}${totalLine} · 已启用 ${formatStatNumber(stats.enabledChars)} / 预设总计 ${formatStatNumber(stats.totalChars)} 字符（点击查看或按占用排序各条目 Token）`;
  }

  function syncPresetTextMetrics(oaiSettings, { isInspecting = false } = {}) {
    const ctx = getContext?.();
    const inActiveChat = !isInspecting && Boolean(getCurrentEntityMeta(ctx).active);
    const syncingTotal = Boolean(inActiveChat && nativeTokensPending);
    const allowNativeCounts = Boolean(inActiveChat && !nativeTokensPending);
    const stats = computePresetTextStats(oaiSettings || {}, {
      promptManager: isInspecting ? undefined : ctx?.promptManager || undefined,
      allowNativeCounts,
    });
    const fmtOpts = { inActiveChat, syncingTotal };
    const statsEl = liveRefs.promptStatsSpan;
    const applyMetricsText = (exactTokens = null) => {
      preserveBodyScrollAbovePromptList(() => {
        if (liveRefs.promptCountSpan) {
          liveRefs.promptCountSpan.textContent = `已启用 ${stats.enabledCount} / ${stats.totalCount} 条`;
        }
        if (statsEl && liveRefs.promptStatsSpan === statsEl) {
          statsEl.textContent = formatPresetStatsText(stats, exactTokens, fmtOpts);
          statsEl.title = formatPresetStatsTitle(stats, exactTokens, fmtOpts);
        }
      });
    };

    if (!statsEl) {
      applyMetricsText(null);
      return stats;
    }

    if (presetTokenTimer) {
      clearTimeout(presetTokenTimer);
      presetTokenTimer = 0;
    }

    if (stats.enabledChars === 0) {
      applyMetricsText(0);
      return stats;
    }

    // 优先直出酒馆原生 promptManager.tokenHandler 汇总的精确预设 Token（与原生面板及柏宝箱完全对齐）
    if (stats.nativePresetTokens !== null) {
      applyMetricsText(stats.nativePresetTokens);
      return stats;
    }

    if (presetTokenCache.has(stats.signature)) {
      const cached = presetTokenCache.get(stats.signature);
      applyMetricsText(cached);
      return stats;
    }

    applyMetricsText(null);

    const asyncCounter = typeof ctx?.getTokenCountAsync === 'function' ? ctx.getTokenCountAsync : null;
    const syncCounter = typeof ctx?.getTokenCount === 'function' ? ctx.getTokenCount : null;
    if (!asyncCounter && !syncCounter) return stats;

    const seq = ++presetTokenCalcSeq;
    const targetSig = stats.signature;
    const textToCount = stats.uncachedCombinedText;
    const baseCached = stats.partialNativePresetTokens;

    const applyExact = rawCount => {
      if (seq !== presetTokenCalcSeq) return;
      const num = Number(rawCount);
      if (!Number.isFinite(num) || num < 0) return;
      const combined = Math.round(baseCached + num);
      if (presetTokenCache.size >= 32) {
        const oldestKey = presetTokenCache.keys().next().value;
        presetTokenCache.delete(oldestKey);
      }
      presetTokenCache.set(targetSig, combined);
      if (liveRefs.promptStatsSpan === statsEl && statsEl.isConnected !== false) {
        preserveBodyScrollAbovePromptList(() => {
          statsEl.textContent = formatPresetStatsText(stats, combined, fmtOpts);
          statsEl.title = formatPresetStatsTitle(stats, combined, fmtOpts);
        });
      }
    };

    if (!textToCount) {
      applyExact(0);
      return stats;
    }

    presetTokenTimer = setTimeout(() => {
      presetTokenTimer = 0;
      if (seq !== presetTokenCalcSeq) return;
      try {
        if (asyncCounter) {
          Promise.resolve(asyncCounter(textToCount))
            .then(applyExact)
            .catch(() => {});
        } else if (syncCounter) {
          applyExact(syncCounter(textToCount));
        }
      } catch {
        // 忽略宿主分词器异常，保留快估值
      }
    }, 80);

    return stats;
  }

  function refreshPromptCounterHeader() {
    const editTarget = resolveActiveEditTarget(getContext?.(), globalThis.document);
    syncPresetTextMetrics(editTarget.targetObj || {}, { isInspecting: editTarget.isInspecting });
  }

  function renderPromptListOnly() {
    const wrap = liveRefs.promptListWrap;
    const doc = globalThis.document;
    if (!wrap || !doc) return;
    const prevBodyScroll = bodyEl ? bodyEl.scrollTop : 0;
    const prevWrapScroll = wrap.scrollTop || 0;
    const prevWrapMinH = wrap.style?.minHeight || '';
    const prevWrapH = Number(wrap.offsetHeight || 0);
    if (prevWrapH > 0 && wrap.style) {
      wrap.style.minHeight = `${prevWrapH}px`;
    }
    const restorePromptListScroll = () => {
      if (wrap.style) {
        wrap.style.minHeight = prevWrapMinH;
      }
      const applyScroll = () => {
        if (bodyEl && prevBodyScroll > 0) bodyEl.scrollTop = prevBodyScroll;
        if (prevWrapScroll > 0) wrap.scrollTop = prevWrapScroll;
      };
      applyScroll();
      if (typeof globalThis.requestAnimationFrame === 'function') {
        globalThis.requestAnimationFrame(() => {
          applyScroll();
          globalThis.requestAnimationFrame(applyScroll);
        });
      }
      syncRenderedSignatureNow(doc);
    };
    wrap.replaceChildren();

    const ctx = getContext?.();
    const editTarget = resolveActiveEditTarget(ctx, doc);
    const oai = editTarget.targetObj;
    if (!oai || typeof oai !== 'object') {
      wrap.append(el('div', 'stm-preset-empty-note', '当前尚未加载聊天补全预设数据'));
      return;
    }

    const activePresetName = editTarget.presetName || '';
    const fallbackPreset = editTarget.fallbackPreset;

    const { entries, totalCount } = readOrderedPromptEntries(oai);
    syncPresetTextMetrics(oai, { isInspecting: editTarget.isInspecting });

    const groupState = readPresetPromptGroups(oai, { fallbackPreset });
    const perEntryTokenMap = tokenAuditOpen
      ? computePerPromptTokenMap(oai, {
          promptManager: editTarget.isInspecting ? undefined : ctx?.promptManager || undefined,
          allowNativeCounts: !editTarget.isInspecting && !nativeTokensPending,
        })
      : null;
    if (liveRefs.promptStatsSpan) {
      liveRefs.promptStatsSpan.classList?.toggle?.('is-active', tokenAuditOpen);
      liveRefs.promptStatsSpan.setAttribute?.('aria-pressed', String(tokenAuditOpen));
    }
    if (liveRefs.promptGroupBtn) {
      liveRefs.promptGroupBtn.textContent =
        groupState.groups.length > 0 ? `分组 (${groupState.groups.length})` : '分组';
      liveRefs.promptGroupBtn.classList.toggle('is-active', promptGroupManageOpen);
    }
    if (liveRefs.promptBatchBtn) {
      liveRefs.promptBatchBtn.textContent = promptBatchMode ? '退出多选' : '多选';
      liveRefs.promptBatchBtn.classList.toggle('is-active', promptBatchMode);
    }
    liveRefs.promptRevertBtnEl = null;
    refreshPresetUndoUiLive(activePresetName);

    // 按需开启的「各条目 Token 占用」极简微条（平时彻底隐藏零视觉杂音）
    if (tokenAuditOpen) {
      const tokBar = el('div', 'stm-prompt-token-bar');
      const tokLeft = el('div', 'stm-prompt-token-bar-left');
      tokLeft.append(el('span', 'stm-prompt-token-bar-label', '各条目 Token'));

      const sortOrigBtn = el(
        'button',
        `stm-mini-pill stm-prompt-token-sort-btn${!tokenSortDesc ? ' is-active' : ''}`,
        '原顺序',
      );
      sortOrigBtn.type = 'button';
      sortOrigBtn.addEventListener('click', () => {
        if (!tokenSortDesc) return;
        tokenSortDesc = false;
        renderPromptListOnly();
      });

      const sortDescBtn = el(
        'button',
        `stm-mini-pill stm-prompt-token-sort-btn${tokenSortDesc ? ' is-active' : ''}`,
        '按占用降序',
      );
      sortDescBtn.type = 'button';
      sortDescBtn.title = '把最占 Token 的条目排到最前面方便排查减负（不改变实际发送顺序）';
      sortDescBtn.addEventListener('click', () => {
        if (tokenSortDesc) return;
        tokenSortDesc = true;
        renderPromptListOnly();
      });

      tokLeft.append(sortOrigBtn, sortDescBtn);

      const tokCloseBtn = el('button', 'stm-ghost-link stm-prompt-token-close-btn', '隐藏');
      tokCloseBtn.type = 'button';
      tokCloseBtn.addEventListener('click', () => {
        tokenAuditOpen = false;
        tokenSortDesc = false;
        updatePresetStudioInStore({
          ...(store.get().presetStudio || {}),
          showEntryTokens: false,
        });
        renderPromptListOnly();
      });

      tokBar.append(tokLeft, tokCloseBtn);
      wrap.append(tokBar);
    }

    // 轻量分组管理微条（仅点击「分组」后按需展开，不干扰日常列表）
    if (promptGroupManageOpen) {
      const gBar = el('div', 'stm-entry-group-bar');
      const gInput = el('input', 'stm-api-input stm-compact-input stm-entry-group-input');
      gInput.type = 'text';
      gInput.placeholder = '输入新分组名称（如：文风 / 状态栏）…';
      gInput.value = newPromptGroupDraft;
      gInput.addEventListener('input', () => {
        newPromptGroupDraft = gInput.value;
      });

      const doCreateGroup = () => {
        const clean = String(newPromptGroupDraft || gInput.value || '').trim();
        if (!clean) {
          toastMessage('请先输入分组名称', 'warning');
          return;
        }
        const res = createPresetPromptGroup(oai, clean, { fallbackPreset });
        if (res.ok) {
          newPromptGroupDraft = '';
          void syncHostPromptsIfLive({ immediateRender: false });
          scheduleAutoPersist();
          schedulePostGroupMutationGuardCheck();
          toastMessage(`已新建分组「${res.group.name}」`, 'success');
          renderPromptListOnly();
        }
      };

      gInput.addEventListener('keydown', evt => {
        if (evt.key === 'Enter') {
          evt.preventDefault();
          doCreateGroup();
        }
      });

      const createBtn = el('button', 'stm-preset-mini-btn stm-prompt-group-create-btn', '+ 新建分组');
      createBtn.type = 'button';
      createBtn.addEventListener('click', doCreateGroup);

      const barActions = el('div', 'stm-entry-group-bar-actions');
      if (groupState.groups.length > 0) {
        const expandAllBtn = el('button', 'stm-ghost-link', '全部展开');
        expandAllBtn.type = 'button';
        expandAllBtn.addEventListener('click', () => {
          for (const g of groupState.groups) {
            promptGroupCollapseOverrides.set(`${activePresetName}::${g.id}`, false);
          }
          setAllPresetPromptGroupsCollapsed(oai, false, { fallbackPreset });
          scheduleAutoPersist();
          renderPromptListOnly();
        });
        const collapseAllBtn = el('button', 'stm-ghost-link', '全部收起');
        collapseAllBtn.type = 'button';
        collapseAllBtn.addEventListener('click', () => {
          for (const g of groupState.groups) {
            promptGroupCollapseOverrides.set(`${activePresetName}::${g.id}`, true);
          }
          setAllPresetPromptGroupsCollapsed(oai, true, { fallbackPreset });
          scheduleAutoPersist();
          renderPromptListOnly();
        });
        barActions.append(expandAllBtn, collapseAllBtn);
      }
      if (groupState.source === 'baibai' || groupState.source === 'entryGrouping') {
        barActions.append(el('span', 'stm-entry-group-compat-tag', '兼容柏宝箱格式'));
      }

      gBar.append(gInput, createBtn, barActions);
      wrap.append(gBar);
    }

    const visibleEntries = filterPromptEntries(entries, {
      query: promptSearchQuery,
      filterMode: promptFilterMode,
    });
    const orderLocked = Boolean(store.get()?.presetOrderLocked);
    wrap.classList?.toggle?.('is-order-locked', orderLocked);
    const sortingByTokens = Boolean(tokenAuditOpen && tokenSortDesc);
    const hasGroups = groupState.groups.length > 0;
    const isSearchingPrompts = Boolean(promptSearchQuery.trim());

    // 计算当前屏幕从上到下实际可见的条目顺序（用于「全选 / 连选中间 / Shift 连选」，跳过已折叠分组内的隐藏条目）
    const computeVisibleVisualIds = () => {
      if (sortingByTokens && perEntryTokenMap) {
        return visibleEntries
          .map((entry, idx) => {
            const info = perEntryTokenMap.get(entry.identifier);
            const score = !entry.isMarker && info && !info.empty ? info.tokens : -1;
            return { id: entry.identifier, idx, score };
          })
          .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
          .map(x => x.id);
      }
      if (!hasGroups) {
        return visibleEntries.map(e => e.identifier);
      }
      const visByGrp = new Map();
      const visSet = new Set(visibleEntries.map(e => e.identifier));
      for (const g of groupState.groups) visByGrp.set(g.id, []);
      for (const e of visibleEntries) {
        const gid = groupState.prompts[e.identifier]?.groupId || '';
        if (gid && visByGrp.has(gid)) visByGrp.get(gid).push(e.identifier);
      }
      const out = [];
      const emitted = new Set();
      const grpById = new Map(groupState.groups.map(g => [g.id, g]));
      for (const e of entries) {
        const gid = groupState.prompts[e.identifier]?.groupId || '';
        if (gid && grpById.has(gid)) {
          if (emitted.has(gid)) continue;
          emitted.add(gid);
          const g = grpById.get(gid);
          const oKey = `${activePresetName}::${g.id}`;
          const isCollapsed = promptGroupCollapseOverrides.has(oKey)
            ? Boolean(promptGroupCollapseOverrides.get(oKey))
            : Boolean(g.collapsed);
          if (isSearchingPrompts || !isCollapsed) {
            for (const pid of visByGrp.get(gid) || []) out.push(pid);
          }
        } else if (visSet.has(e.identifier)) {
          out.push(e.identifier);
        }
      }
      return out;
    };

    const visibleVisualIds = promptBatchMode ? computeVisibleVisualIds() : [];

    const handleBatchToggleEntry = (identifier, { shiftKey = false } = {}) => {
      if (shiftKey && promptBatchAnchorId && promptBatchAnchorId !== identifier) {
        const aIdx = visibleVisualIds.indexOf(promptBatchAnchorId);
        const bIdx = visibleVisualIds.indexOf(identifier);
        if (aIdx >= 0 && bIdx >= 0) {
          const [lo, hi] = aIdx < bIdx ? [aIdx, bIdx] : [bIdx, aIdx];
          for (let i = lo; i <= hi; i += 1) {
            promptSelectedIds.add(visibleVisualIds[i]);
          }
          promptBatchAnchorId = identifier;
          renderPromptListOnly();
          return;
        }
      }
      if (promptSelectedIds.has(identifier)) {
        promptSelectedIds.delete(identifier);
      } else {
        promptSelectedIds.add(identifier);
      }
      promptBatchAnchorId = identifier;
      renderPromptListOnly();
    };

    if (promptBatchMode) {
      const validIds = new Set(entries.map(e => e.identifier));
      for (const pid of Array.from(promptSelectedIds)) {
        if (!validIds.has(pid)) promptSelectedIds.delete(pid);
      }
      const visibleSelectableIds = visibleVisualIds;
      const allVisibleSelected =
        visibleSelectableIds.length > 0 && visibleSelectableIds.every(id => promptSelectedIds.has(id));
      const selCount = promptSelectedIds.size;
      if (selCount === 0) {
        promptBatchCreateGroupOpen = false;
      }

      // 计算首末已选条目之间未勾选的可见条目数，移动端无需 Shift 键也可一键「连选中间」
      let gapIds = [];
      if (selCount >= 2 && visibleSelectableIds.length >= 3) {
        let firstSel = -1;
        let lastSel = -1;
        for (let i = 0; i < visibleSelectableIds.length; i += 1) {
          if (promptSelectedIds.has(visibleSelectableIds[i])) {
            if (firstSel < 0) firstSel = i;
            lastSel = i;
          }
        }
        if (firstSel >= 0 && lastSel - firstSel > 1) {
          gapIds = visibleSelectableIds
            .slice(firstSel + 1, lastSel)
            .filter(id => !promptSelectedIds.has(id));
        }
      }

      const batchBar = el('div', 'stm-wi-batch-bar stm-prompt-batch-bar');
      const batchLeft = el('div', 'stm-wi-batch-group stm-wi-batch-lead');

      if (visibleSelectableIds.length > 0) {
        const selAllBtn = el(
          'button',
          'stm-cw-mini-btn stm-prompt-batch-select-all',
          allVisibleSelected
            ? `取消全选 (${visibleSelectableIds.length})`
            : `全选 (${visibleSelectableIds.length})`,
        );
        selAllBtn.type = 'button';
        selAllBtn.addEventListener('click', () => {
          if (allVisibleSelected) {
            for (const id of visibleSelectableIds) promptSelectedIds.delete(id);
          } else {
            for (const id of visibleSelectableIds) promptSelectedIds.add(id);
          }
          promptBatchAnchorId = '';
          renderPromptListOnly();
        });
        batchLeft.append(selAllBtn);
      }

      if (selCount > 0) {
        batchLeft.append(el('span', 'stm-wi-batch-count', `已选 ${selCount} 条`));
        if (gapIds.length > 0) {
          const fillRangeBtn = el(
            'button',
            'stm-cw-mini-btn is-accent stm-prompt-batch-fill-range',
            `连选中间 (+${gapIds.length})`,
          );
          fillRangeBtn.type = 'button';
          fillRangeBtn.title = '一键勾选首条与末条已选条目之间的全部可见条目（手机端免按 Shift 键连选）';
          fillRangeBtn.addEventListener('click', () => {
            for (const id of gapIds) promptSelectedIds.add(id);
            renderPromptListOnly();
          });
          batchLeft.append(fillRangeBtn);
        }
        const clearBtn = el('button', 'stm-ghost-link stm-wi-batch-clear', '清空');
        clearBtn.type = 'button';
        clearBtn.addEventListener('click', () => {
          promptSelectedIds.clear();
          promptBatchAnchorId = '';
          promptBatchCreateGroupOpen = false;
          renderPromptListOnly();
        });
        batchLeft.append(clearBtn);
      } else {
        batchLeft.append(el('span', 'stm-wi-batch-hint', '勾选条目批量分组、存进条目库或开关（点首尾可连选）'));
      }

      const batchRight = el('div', 'stm-wi-batch-group stm-wi-batch-actions');

      // 批量移入分组 / 移出分组 / 现场新建分组并移入
      const batchGroupSelect = el('select', 'stm-cw-mini-select stm-prompt-batch-group-select');
      batchGroupSelect.disabled = selCount === 0;
      batchGroupSelect.title = '将已选提示词条目一键移入指定分组、新建分组或移出分组';
      batchGroupSelect.setAttribute('aria-label', '批量分组');

      const grpPhOpt = el('option', '', '分组…');
      grpPhOpt.value = '__placeholder__';
      grpPhOpt.selected = true;
      batchGroupSelect.append(grpPhOpt);

      for (const g of groupState.groups) {
        const opt = el('option', '', `移入：${g.name}`);
        opt.value = g.id;
        batchGroupSelect.append(opt);
      }

      if (hasGroups) {
        const unOpt = el('option', '', '移出分组（未分组）');
        unOpt.value = '__ungrouped__';
        batchGroupSelect.append(unOpt);
      }

      const createGrpOpt = el('option', '', '+ 新建分组并移入…');
      createGrpOpt.value = '__create_new__';
      batchGroupSelect.append(createGrpOpt);

      const applyBatchGroupMove = (targetGid, targetName, { preSnapOverride = null, createdNew = false } = {}) => {
        flushTypingSync({ immediateRender: false });
        const preSnap = preSnapOverride || captureOaiStructureSnapshot(oai, { mode: 'orderAndGroups' });
        const targetIds = Array.from(promptSelectedIds);
        const res = batchAssignPromptsToGroup(oai, targetIds, targetGid, { fallbackPreset });
        if (!res?.ok) return;
        const cleanedNames = [];
        for (const prevGid of res.prevGroupIds || []) {
          if (!prevGid || prevGid === targetGid) continue;
          const cleaned = cleanupEmptyStitchGroup(oai, prevGid, { fallbackPreset });
          if (cleaned.cleaned) {
            promptGroupCollapseOverrides.delete(`${activePresetName}::${cleaned.groupId}`);
            cleanedNames.push(cleaned.groupName);
          }
        }
        if (targetGid) {
          promptGroupCollapseOverrides.set(`${activePresetName}::${targetGid}`, false);
          setPresetPromptGroupCollapsed(oai, targetGid, false, { fallbackPreset });
        }
        if (createdNew || res.updatedCount > 0) {
          const actionLabel = createdNew
            ? `新建分组「${targetName}」并归入 ${res.updatedCount} 条`
            : targetGid
              ? `批量归入分组「${targetName}」(${res.updatedCount} 条)`
              : `批量移出分组 (${res.updatedCount} 条)`;
          pushPresetEditUndoStep(oai, activePresetName, actionLabel, {
            structureSnap: preSnap,
            expandedId: '',
          });
          promptSelectedIds.clear();
          promptBatchAnchorId = '';
          promptBatchCreateGroupOpen = false;
          promptBatchNewGroupDraft = '';
          void syncHostPromptsIfLive({ immediateRender: false });
          scheduleAutoPersist();
          schedulePostGroupMutationGuardCheck();
          const cleanedSuffix = cleanedNames.length
            ? `，并自动清理空分组「${cleanedNames.join('、')}」`
            : '';
          if (createdNew) {
            toastMessage(
              `已新建分组「${targetName}」并归入 ${res.updatedCount} 条条目${cleanedSuffix}`,
              'success',
            );
          } else if (targetGid) {
            toastMessage(
              `已将 ${res.updatedCount} 条条目归入分组「${targetName}」${cleanedSuffix}`,
              'success',
            );
          } else {
            toastMessage(`已将 ${res.updatedCount} 条条目移出分组${cleanedSuffix}`, 'success');
          }
        } else {
          toastMessage(
            targetGid ? '所选条目已全部在该分组中' : '所选条目均已处于未分组状态',
            'info',
          );
        }
        renderPromptListOnly();
      };

      batchGroupSelect.addEventListener('change', () => {
        const val = batchGroupSelect.value;
        if (!val || val === '__placeholder__' || promptSelectedIds.size === 0) return;
        if (val === '__create_new__') {
          promptBatchCreateGroupOpen = true;
          batchGroupSelect.value = '__placeholder__';
          renderPromptListOnly();
          return;
        }
        const targetGid = val === '__ungrouped__' ? '' : val;
        const targetGrp = targetGid ? groupState.groups.find(g => g.id === targetGid) : null;
        applyBatchGroupMove(targetGid, targetGrp?.name || '');
      });

      const batchSaveLibBtn = el('button', 'stm-cw-mini-btn stm-prompt-batch-save-lib-btn');
      batchSaveLibBtn.type = 'button';
      batchSaveLibBtn.disabled = selCount === 0;
      batchSaveLibBtn.title =
        '将已选提示词条目批量存进通用条目库（自动跳过系统占位槽；已存在则更新内容），随时塞进任意预设或世界书';
      batchSaveLibBtn.append(
        createIconNode(doc, 'star', 'stm-inline-svg'),
        el('span', '', '存进条目库'),
      );
      batchSaveLibBtn.addEventListener('click', () => {
        if (promptSelectedIds.size === 0) return;
        flushTypingSync({ immediateRender: false });
        const orderedDrafts = [];
        let skippedMarkers = 0;
        for (const e of entries) {
          if (!promptSelectedIds.has(e.identifier)) continue;
          if (e.isMarker) {
            skippedMarkers += 1;
            continue;
          }
          const fresh =
            (Array.isArray(oai.prompts)
              ? oai.prompts.find(p => p && p.identifier === e.identifier)
              : null) || e;
          const draft = buildPresetLibraryDraft(fresh, activePresetName);
          if (draft) orderedDrafts.push(draft);
        }
        if (orderedDrafts.length === 0) {
          toastMessage(
            skippedMarkers > 0
              ? '系统占位槽不支持存入条目库，请勾选自定义提示词条目'
              : '所选条目无可存入内容',
            'info',
          );
          return;
        }
        const res = upsertEntryLibraryItemsBatch(store, orderedDrafts, { doc });
        if (res.ok) {
          promptSelectedIds.clear();
          promptBatchAnchorId = '';
          promptBatchCreateGroupOpen = false;
          const skipSuffix = skippedMarkers > 0 ? `（已跳过 ${skippedMarkers} 个系统槽）` : '';
          const msg =
            res.addedCount > 0 && res.updatedCount > 0
              ? `已批量存进条目库（新增 ${res.addedCount} 条，更新 ${res.updatedCount} 条）${skipSuffix}`
              : res.updatedCount > 0
                ? `已批量更新条目库中的 ${res.updatedCount} 条提示词条目${skipSuffix}`
                : `已批量存进条目库 ${res.addedCount} 条提示词条目${skipSuffix}`;
          toastMessage(msg, 'success');
          renderPromptListOnly();
        } else {
          toastMessage('所选条目无可存入内容', 'info');
        }
      });

      const batchEnableBtn = el('button', 'stm-cw-mini-btn stm-prompt-batch-enable-btn', '启用');
      batchEnableBtn.type = 'button';
      batchEnableBtn.disabled = selCount === 0;
      batchEnableBtn.title = '批量启用已选提示词条目';
      batchEnableBtn.addEventListener('click', () => {
        if (promptSelectedIds.size === 0) return;
        flushTypingSync({ immediateRender: false });
        const preSnap = captureOaiStructureSnapshot(oai, { mode: 'orderOnly' });
        let changed = 0;
        for (const pid of promptSelectedIds) {
          const cur = entries.find(e => e.identifier === pid);
          if (cur && !cur.enabled && togglePromptEntryEnabled(oai, pid, true) === true) {
            changed += 1;
          }
        }
        if (changed > 0) {
          pushPresetEditUndoStep(oai, activePresetName, `批量启用 ${changed} 条条目`, {
            structureSnap: preSnap,
            expandedId: '',
          });
          void syncHostPromptsIfLive({ immediateRender: false });
          scheduleAutoPersist();
          schedulePostGroupMutationGuardCheck();
          toastMessage(`已批量启用 ${changed} 条提示词条目`, 'success');
          renderPromptListOnly();
        } else {
          toastMessage('所选条目已全部处于启用状态', 'info');
        }
      });

      const batchDisableBtn = el('button', 'stm-cw-mini-btn stm-prompt-batch-disable-btn', '停用');
      batchDisableBtn.type = 'button';
      batchDisableBtn.disabled = selCount === 0;
      batchDisableBtn.title = '批量停用已选提示词条目';
      batchDisableBtn.addEventListener('click', () => {
        if (promptSelectedIds.size === 0) return;
        flushTypingSync({ immediateRender: false });
        const preSnap = captureOaiStructureSnapshot(oai, { mode: 'orderOnly' });
        let changed = 0;
        for (const pid of promptSelectedIds) {
          const cur = entries.find(e => e.identifier === pid);
          if (cur && cur.enabled && togglePromptEntryEnabled(oai, pid, false) === false) {
            changed += 1;
          }
        }
        if (changed > 0) {
          pushPresetEditUndoStep(oai, activePresetName, `批量停用 ${changed} 条条目`, {
            structureSnap: preSnap,
            expandedId: '',
          });
          void syncHostPromptsIfLive({ immediateRender: false });
          scheduleAutoPersist();
          schedulePostGroupMutationGuardCheck();
          toastMessage(`已批量停用 ${changed} 条提示词条目`, 'success');
          renderPromptListOnly();
        } else {
          toastMessage('所选条目已全部处于停用状态', 'info');
        }
      });

      batchRight.append(batchGroupSelect, batchSaveLibBtn, batchEnableBtn, batchDisableBtn);
      batchBar.append(batchLeft, batchRight);
      wrap.append(batchBar);

      if (promptBatchCreateGroupOpen && selCount > 0) {
        const createRow = el('div', 'stm-entry-group-bar stm-prompt-batch-create-group');
        const gNameInput = el('input', 'stm-api-input stm-compact-input stm-entry-group-input');
        gNameInput.type = 'text';
        gNameInput.placeholder = `输入新分组名，将已选 ${selCount} 条条目一键归入…`;
        gNameInput.value = promptBatchNewGroupDraft;
        gNameInput.addEventListener('input', () => {
          promptBatchNewGroupDraft = gNameInput.value;
        });

        const commitBatchCreateGroup = () => {
          const clean = String(promptBatchNewGroupDraft || gNameInput.value || '').trim();
          if (!clean) {
            toastMessage('请先输入分组名称', 'warning');
            return;
          }
          flushTypingSync({ immediateRender: false });
          const preSnap = captureOaiStructureSnapshot(oai, { mode: 'orderAndGroups' });
          const createRes = createPresetPromptGroup(oai, clean, { fallbackPreset });
          if (createRes?.ok && createRes.group) {
            applyBatchGroupMove(createRes.group.id, createRes.group.name, {
              preSnapOverride: preSnap,
              createdNew: true,
            });
          }
        };

        gNameInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter' && !evt.isComposing) {
            evt.preventDefault();
            commitBatchCreateGroup();
          } else if (evt.key === 'Escape') {
            evt.preventDefault();
            promptBatchCreateGroupOpen = false;
            renderPromptListOnly();
          }
        });

        const confirmCreateBtn = el(
          'button',
          'stm-cw-mini-btn is-accent stm-prompt-batch-create-confirm-btn',
          '新建并移入',
        );
        confirmCreateBtn.type = 'button';
        confirmCreateBtn.addEventListener('click', commitBatchCreateGroup);

        const cancelCreateBtn = el(
          'button',
          'stm-cw-mini-btn stm-prompt-batch-create-cancel-btn',
          '取消',
        );
        cancelCreateBtn.type = 'button';
        cancelCreateBtn.addEventListener('click', () => {
          promptBatchCreateGroupOpen = false;
          renderPromptListOnly();
        });

        createRow.append(gNameInput, confirmCreateBtn, cancelCreateBtn);
        wrap.append(createRow);
        queueMicrotask(() => {
          if (gNameInput.isConnected) gNameInput.focus?.({ preventScroll: true });
        });
      }
    }

    if (visibleEntries.length === 0) {
      const msg =
        totalCount === 0
          ? '当前预设暂无提示词条目，可点击右上角「+ 新增条目」创建'
          : '没有符合当前筛选或搜索词的提示词条目';
      wrap.append(el('div', 'stm-preset-empty-note', msg));
      return;
    }

    const canReorderDirectly =
      !orderLocked &&
      !promptBatchMode &&
      !sortingByTokens &&
      !promptSearchQuery.trim() &&
      promptFilterMode === 'all';
    const groupNameById = new Map(groupState.groups.map(g => [g.id, g.name]));
    const cardHandles = new Map();
    const groupHandles = new Map();

    // 预计算每条在当前视图中的真实可上移/下移边界（分组内受本组首末位约束、未分组按顶层视觉块跨越）
    const moveBoundsById = new Map();
    if (hasGroups) {
      const validGroupIds = new Set(groupState.groups.map(g => g.id));
      const membersByGid = new Map();
      const topBlocks = [];
      const seenTopGroups = new Set();
      for (const e of entries) {
        const gid = groupState.prompts[e.identifier]?.groupId || '';
        if (gid && validGroupIds.has(gid)) {
          if (!membersByGid.has(gid)) membersByGid.set(gid, []);
          membersByGid.get(gid).push(e.identifier);
          if (!seenTopGroups.has(gid)) {
            seenTopGroups.add(gid);
            topBlocks.push({ type: 'group', id: gid });
          }
        } else {
          topBlocks.push({ type: 'entry', id: e.identifier });
        }
      }
      for (const list of membersByGid.values()) {
        list.forEach((pid, idx) => {
          moveBoundsById.set(pid, {
            canUp: idx > 0,
            canDown: idx < list.length - 1,
            inGroup: true,
          });
        });
      }
      topBlocks.forEach((blk, idx) => {
        if (blk.type === 'entry') {
          moveBoundsById.set(blk.id, {
            canUp: idx > 0,
            canDown: idx < topBlocks.length - 1,
            inGroup: false,
          });
        }
      });
    }

    const setExpandedPromptInPlace = nextId => {
      const targetId = String(nextId || '');
      const prevId = expandedPromptId;
      if (prevId === targetId) return;
      flushTypingSync({ immediateRender: false });
      confirmDeletePromptId = '';
      expandedPromptId = targetId;
      if (prevId && cardHandles.has(prevId)) {
        cardHandles.get(prevId).setExpanded(false);
      }
      if (targetId) {
        capturePromptOpenSnapshot(oai, activePresetName, targetId);
      } else {
        promptOpenSnapshot = null;
        liveRefs.promptRevertBtnEl = null;
      }
      if (targetId && cardHandles.has(targetId)) {
        cardHandles.get(targetId).setExpanded(true);
      }
      refreshPresetUndoUiLive(activePresetName);
    };

    const startPromptCardDrag = (evt, entry, itemBox) => {
      if (!canReorderDirectly) return;
      if (evt.pointerType === 'mouse' && evt.button !== 0) return;
      evt.stopPropagation?.();
      evt.preventDefault?.();
      cancelPromptDrag();

      const win = globalThis.window || globalThis;
      const pointerId = evt.pointerId;
      const captureEl = evt.currentTarget || null;
      const startX = Number(evt.clientX) || 0;
      const startY = Number(evt.clientY) || 0;
      let lastX = startX;
      let lastY = startY;
      let started = false;
      let ghostEl = null;
      let currentTarget = null;
      let autoScrollRaf = 0;

      if (pointerId !== undefined && typeof captureEl?.setPointerCapture === 'function') {
        try {
          captureEl.setPointerCapture(pointerId);
        } catch {
          // ignore unsupported synthetic pointer capture
        }
      }

      const clearDropHighlight = () => {
        if (!currentTarget?.el) return;
        currentTarget.el.classList?.remove?.('is-drop-before', 'is-drop-after', 'is-drop-into');
      };

      const computeDropTarget = cy => {
        // 1) 优先命中分组标题栏（便于直接把条目拖进折叠分组或空分组）
        const groupHeads = Array.from(wrap.querySelectorAll?.('.stm-entry-group-head') || []);
        for (const head of groupHeads) {
          const sec = head.parentElement;
          const gid = sec?.dataset?.stmGroupId || '';
          if (!gid || typeof head.getBoundingClientRect !== 'function') continue;
          const r = head.getBoundingClientRect();
          if (r.height > 0 && cy >= r.top - 2 && cy <= r.bottom + 2) {
            return { kind: 'group', groupId: gid, el: head };
          }
        }

        // 2) 其次命中最近的提示词卡片（按边缘距离判定，避免旁边有展开的长卡片时因中点距离超限导致落点丢失）
        const cards = Array.from(wrap.querySelectorAll?.('.stm-prompt-card') || []);
        let bestCard = null;
        let bestDist = Number.POSITIVE_INFINITY;
        let bestPos = 'after';
        for (const card of cards) {
          const pid = card?.dataset?.promptId || '';
          if (!pid || pid === entry.identifier || typeof card.getBoundingClientRect !== 'function') {
            continue;
          }
          const r = card.getBoundingClientRect();
          if (r.height <= 0) continue;
          const mid = r.top + r.height / 2;
          if (cy >= r.top && cy <= r.bottom) {
            return {
              kind: 'entry',
              targetId: pid,
              position: cy < mid ? 'before' : 'after',
              el: card,
            };
          }
          const edgeDist = cy < r.top ? r.top - cy : cy - r.bottom;
          if (edgeDist < bestDist) {
            bestDist = edgeDist;
            bestCard = card;
            bestPos = cy < mid ? 'before' : 'after';
          }
        }
        if (bestCard && bestDist <= 180) {
          return {
            kind: 'entry',
            targetId: bestCard.dataset.promptId,
            position: bestPos,
            el: bestCard,
          };
        }
        return null;
      };

      const applyDropTarget = nextTarget => {
        const same =
          currentTarget &&
          nextTarget &&
          currentTarget.kind === nextTarget.kind &&
          currentTarget.el === nextTarget.el &&
          currentTarget.position === nextTarget.position;
        if (same) return;
        clearDropHighlight();
        currentTarget = nextTarget;
        if (!currentTarget?.el) return;
        if (currentTarget.kind === 'group') {
          currentTarget.el.classList?.add?.('is-drop-into');
        } else {
          currentTarget.el.classList?.add?.(
            currentTarget.position === 'before' ? 'is-drop-before' : 'is-drop-after',
          );
        }
      };

      const tickAutoScroll = () => {
        autoScrollRaf = 0;
        if (!started) return;
        const scroller =
          wrap && wrap.scrollHeight > wrap.clientHeight + 8
            ? wrap
            : bodyEl && bodyEl.scrollHeight > bodyEl.clientHeight + 8
              ? bodyEl
              : null;
        if (scroller && typeof scroller.getBoundingClientRect === 'function') {
          const sr = scroller.getBoundingClientRect();
          const edge = 50;
          let delta = 0;
          if (lastY < sr.top + edge) {
            delta = -Math.max(4, Math.round(((sr.top + edge - lastY) / edge) * 14));
          } else if (lastY > sr.bottom - edge) {
            delta = Math.max(4, Math.round(((lastY - (sr.bottom - edge)) / edge) * 14));
          }
          if (delta !== 0) {
            scroller.scrollTop = Math.max(0, (scroller.scrollTop || 0) + delta);
            applyDropTarget(computeDropTarget(lastY));
            const req = win.requestAnimationFrame || (fn => setTimeout(fn, 16));
            autoScrollRaf = req(tickAutoScroll);
          }
        }
      };

      const positionGhost = (cx, cy) => {
        if (!ghostEl) return;
        const vw = Number(win.innerWidth) || 390;
        const left = Math.max(12, Math.min(vw - 232, Math.round(cx - 28)));
        const top = Math.max(12, Math.round(cy - 18));
        ghostEl.style.left = `${left}px`;
        ghostEl.style.top = `${top}px`;
      };

      const onTouchMoveGuard = touchEvt => {
        // 安卓触屏按住拖拽把手移动时阻止外层滚动容器接管手势触发 pointercancel 导致弹回
        if (touchEvt.cancelable !== false) {
          touchEvt.preventDefault?.();
        }
      };

      const cleanupListeners = () => {
        if (autoScrollRaf) {
          if (typeof win.cancelAnimationFrame === 'function') win.cancelAnimationFrame(autoScrollRaf);
          else clearTimeout(autoScrollRaf);
          autoScrollRaf = 0;
        }
        win.removeEventListener?.('pointermove', onMove, true);
        win.removeEventListener?.('pointerup', onUp, true);
        win.removeEventListener?.('pointercancel', onCancel, true);
        win.removeEventListener?.('touchmove', onTouchMoveGuard, true);
        if (pointerId !== undefined && typeof captureEl?.releasePointerCapture === 'function') {
          try {
            if (typeof captureEl.hasPointerCapture !== 'function' || captureEl.hasPointerCapture(pointerId)) {
              captureEl.releasePointerCapture(pointerId);
            }
          } catch {
            // ignore
          }
        }
        clearDropHighlight();
        currentTarget = null;
        itemBox.classList?.remove?.('is-dragging-src');
        wrap.classList?.remove?.('is-prompt-dragging');
        dockEl?.classList?.remove?.('is-prompt-dragging');
        ghostEl?.remove?.();
        ghostEl = null;
        if (promptDragCleanup === cleanupListeners) {
          promptDragCleanup = null;
        }
      };

      const onMove = moveEvt => {
        if (pointerId !== undefined && moveEvt.pointerId !== undefined && moveEvt.pointerId !== pointerId) {
          return;
        }
        lastX = Number(moveEvt.clientX) || 0;
        lastY = Number(moveEvt.clientY) || 0;
        if (!started) {
          if (Math.hypot(lastX - startX, lastY - startY) < 6) return;
          started = true;
          flushTypingSync({ immediateRender: false });
          // 若当前正拖着刚新建/刚展开的长编辑卡，拖拽起手先原地收起编辑区，
          // 防止 350px+ 展开态高度遮挡相邻卡片落点导致松手弹回
          if (expandedPromptId) {
            setExpandedPromptInPlace('');
          }
          itemBox.classList?.add?.('is-dragging-src');
          wrap.classList?.add?.('is-prompt-dragging');
          dockEl?.classList?.add?.('is-prompt-dragging');
          ghostEl = el('div', 'stm-prompt-drag-ghost');
          ghostEl.append(
            createIconNode(doc, 'grip', 'stm-inline-svg'),
            el('span', 'stm-prompt-drag-ghost-text', entry.name),
          );
          doc.body?.append?.(ghostEl);
        }
        moveEvt.preventDefault?.();
        positionGhost(lastX, lastY);
        applyDropTarget(computeDropTarget(lastY));
        if (!autoScrollRaf) {
          const req = win.requestAnimationFrame || (fn => setTimeout(fn, 16));
          autoScrollRaf = req(tickAutoScroll);
        }
      };

      const onUp = upEvt => {
        if (pointerId !== undefined && upEvt.pointerId !== undefined && upEvt.pointerId !== pointerId) {
          return;
        }
        if (started && typeof upEvt.clientY === 'number' && Number.isFinite(upEvt.clientY)) {
          lastY = upEvt.clientY;
        }
        const finalTarget = started ? currentTarget || computeDropTarget(lastY) : null;
        cleanupListeners();
        if (!finalTarget) return;

        const preDragSnap = captureOaiStructureSnapshot(oai, { mode: 'orderAndGroups' });
        const moveRes = relocatePromptEntry(oai, entry.identifier, finalTarget, { fallbackPreset });
        if (moveRes?.ok && moveRes.changed) {
          pushPresetEditUndoStep(oai, activePresetName, `调整「${entry.name}」顺序`, {
            structureSnap: preDragSnap,
            expandedId: expandedPromptId,
          });
          if (moveRes.nextGroupId) {
            promptGroupCollapseOverrides.set(`${activePresetName}::${moveRes.nextGroupId}`, false);
            setPresetPromptGroupCollapsed(oai, moveRes.nextGroupId, false, { fallbackPreset });
          }
          let cleanedStitch = { cleaned: false };
          if (moveRes.prevGroupId && moveRes.prevGroupId !== moveRes.nextGroupId) {
            cleanedStitch = cleanupEmptyStitchGroup(oai, moveRes.prevGroupId, { fallbackPreset });
            if (cleanedStitch.cleaned) {
              promptGroupCollapseOverrides.delete(`${activePresetName}::${cleanedStitch.groupId}`);
            }
          }
          void syncHostPromptsIfLive({ immediateRender: false });
          scheduleAutoPersist();
          schedulePostGroupMutationGuardCheck();
          if (cleanedStitch.cleaned) {
            toastMessage(`已调整顺序，并自动清理空缝合分组「${cleanedStitch.groupName}」`, 'info');
          }
          renderPromptListOnly();
        }
      };

      const onCancel = () => {
        cleanupListeners();
      };

      promptDragCleanup = cleanupListeners;
      win.addEventListener?.('pointermove', onMove, true);
      win.addEventListener?.('pointerup', onUp, true);
      win.addEventListener?.('pointercancel', onCancel, true);
      win.addEventListener?.('touchmove', onTouchMoveGuard, { capture: true, passive: false });
    };

    const buildPromptCard = entry => {
      let cardExpanded = !promptBatchMode && expandedPromptId === entry.identifier;
      const isBatchSelectable = promptBatchMode;
      const isBatchSelected = isBatchSelectable && promptSelectedIds.has(entry.identifier);
      const itemBox = el(
        'div',
        `stm-prompt-card${entry.enabled ? '' : ' is-disabled'}${cardExpanded ? ' is-expanded' : ''}${isBatchSelected ? ' is-batch-selected' : ''}`,
      );
      itemBox.dataset.promptId = entry.identifier;

      const bar = el('div', 'stm-prompt-bar');

      let batchCheckBtn = null;
      if (isBatchSelectable) {
        batchCheckBtn = el(
          'button',
          `stm-wi-batch-check stm-prompt-batch-check${isBatchSelected ? ' is-checked' : ''}`,
        );
        batchCheckBtn.type = 'button';
        batchCheckBtn.setAttribute('role', 'checkbox');
        batchCheckBtn.setAttribute('aria-checked', String(isBatchSelected));
        batchCheckBtn.title = isBatchSelected ? '取消勾选此条目' : '勾选此条目（支持 Shift 连选）';
        if (isBatchSelected) {
          batchCheckBtn.innerHTML = svgMarkup('check');
        }
        batchCheckBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          handleBatchToggleEntry(entry.identifier, { shiftKey: Boolean(evt?.shiftKey) });
        });
      }

      // 0) 轻巧拖拽把手（未锁定排序且非多选态时展示；锁定时彻底收起，零误触并为窄屏条目标题腾出更多宽度）
      let dragHandleBtn = null;
      if (!orderLocked && !promptBatchMode) {
        dragHandleBtn = el('button', 'stm-prompt-drag-handle');
        dragHandleBtn.type = 'button';
        dragHandleBtn.disabled = !canReorderDirectly;
        dragHandleBtn.title = canReorderDirectly
          ? '按住拖动调整顺序，或直接拖进目标分组'
          : '请先切回「全部」且清空搜索框再拖动排序';
        dragHandleBtn.setAttribute('aria-label', dragHandleBtn.title);
        dragHandleBtn.innerHTML = svgMarkup('grip');
        dragHandleBtn.addEventListener('pointerdown', evt => startPromptCardDrag(evt, entry, itemBox));
        dragHandleBtn.addEventListener('click', evt => evt.stopPropagation?.());
      }

      // 1) 左侧大触控热区开关（含分组内原地热更新，绝不销毁整表、绝不跳出或折叠分组）
      const toggleBtn = el('button', `stm-prompt-toggle${entry.enabled ? ' is-on' : ''}`);
      toggleBtn.type = 'button';
      toggleBtn.setAttribute('role', 'switch');
      toggleBtn.setAttribute('aria-checked', String(entry.enabled));
      toggleBtn.title = entry.enabled ? '点击停用此条目' : '点击启用此条目';
      toggleBtn.append(el('span', 'stm-prompt-toggle-knob'));
      toggleBtn.addEventListener('click', evt => {
        evt.stopPropagation();
        const preToggleSnap = captureOaiStructureSnapshot(oai, { mode: 'orderOnly' });
        const toggled = togglePromptEntryEnabled(oai, entry.identifier);
        if (toggled === null) return;
        const nowEnabled = toggled;
        pushPresetEditUndoStep(
          oai,
          activePresetName,
          `${nowEnabled ? '启用' : '停用'}「${entry.name}」`,
          { structureSnap: preToggleSnap, expandedId: expandedPromptId },
        );
        entry.enabled = nowEnabled;
        void syncHostPromptsIfLive({
          changedPromptId: entry.identifier,
          immediateRender: false,
        });
        scheduleAutoPersist();
        if (promptFilterMode === 'enabled') {
          renderPromptListOnly();
        } else {
          itemBox.classList.toggle('is-disabled', !nowEnabled);
          toggleBtn.classList.toggle('is-on', nowEnabled);
          toggleBtn.setAttribute('aria-checked', String(nowEnabled));
          toggleBtn.title = nowEnabled ? '点击停用此条目' : '点击启用此条目';
          const gid = groupState.prompts[entry.identifier]?.groupId || '';
          if (gid && groupHandles.has(gid)) {
            groupHandles.get(gid).refreshHeader();
          }
          refreshPromptCounterHeader();
          syncRenderedSignatureNow(doc);
        }
      });

      // 2) 中间条目名 + 轻巧角色/槽位徽章（点击原地展开/收起内联编辑，零全表重建）
      const mainBtn = el('button', 'stm-prompt-main-btn');
      mainBtn.type = 'button';
      const titleSpan = el('span', 'stm-prompt-name', entry.name);
      mainBtn.append(titleSpan);

      const metaBadges = el('span', 'stm-prompt-badges');
      if (entry.isMarker) {
        metaBadges.append(el('span', 'stm-prompt-tag is-marker', '系统槽'));
      } else {
        metaBadges.append(el('span', `stm-prompt-tag is-role-${entry.role}`, entry.roleBadge));
        if (entry.injectionPosition === 1) {
          metaBadges.append(el('span', 'stm-prompt-tag is-depth', `@D${entry.injectionDepth}`));
        }
        if (entry.isSystemPrompt) {
          metaBadges.append(el('span', 'stm-prompt-tag is-sys', '内置'));
        }
        if (tokenAuditOpen && perEntryTokenMap) {
          const tokInfo = perEntryTokenMap.get(entry.identifier);
          if (tokInfo && !tokInfo.empty && tokInfo.tokens > 0) {
            const tokTag = el(
              'span',
              `stm-prompt-tag stm-prompt-token-tag${tokInfo.tokens >= 1000 ? ' is-heavy' : ''}`,
              `${tokInfo.exact ? '' : '~'}${formatStatNumber(tokInfo.tokens)}t`,
            );
            tokTag.title = tokInfo.exact
              ? `本条约占 ${formatStatNumber(tokInfo.tokens)} Token（酒馆分词器精确统计）`
              : `本条估算约 ${formatStatNumber(tokInfo.tokens)} Token（本地快估）`;
            metaBadges.append(tokTag);
          }
          if (sortingByTokens) {
            const gid = groupState.prompts[entry.identifier]?.groupId || '';
            const gName = gid ? groupNameById.get(gid) || '' : '';
            if (gName) {
              metaBadges.append(el('span', 'stm-prompt-tag stm-prompt-group-hint-tag', gName));
            }
          }
        }
      }
      mainBtn.append(metaBadges);

      mainBtn.addEventListener('click', evt => {
        if (promptBatchMode) {
          handleBatchToggleEntry(entry.identifier, { shiftKey: Boolean(evt?.shiftKey) });
          return;
        }
        setExpandedPromptInPlace(cardExpanded ? '' : entry.identifier);
      });

      // 3) 右侧一键复制 + 上下移动微调按钮 + 展开时快捷删除 + 展开箭头
      const rightCtrl = el('div', 'stm-prompt-right-ctrl');
      let barDelBtnEl = null;

      const buildBarDeleteBtn = () => {
        const isConfirmBarDel = confirmDeletePromptId === entry.identifier;
        const barDelBtn = el(
          'button',
          `stm-prompt-order-btn stm-prompt-bar-del-btn${isConfirmBarDel ? ' is-danger-confirm' : ''}`,
        );
        barDelBtn.type = 'button';
        barDelBtn.title = isConfirmBarDel ? '再次点击确认删除此条目' : '删除此条目';
        barDelBtn.innerHTML = svgMarkup('trash');
        barDelBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          if (confirmDeletePromptId !== entry.identifier) {
            confirmDeletePromptId = entry.identifier;
            toastMessage('再次点击垃圾桶图标或下方「确认删除」即可删除此条目', 'info');
            barDelBtn.classList.add('is-danger-confirm');
            barDelBtn.title = '再次点击确认删除此条目';
            const footDel = itemBox.querySelector('.stm-danger-link');
            if (footDel) {
              footDel.classList.add('is-confirm');
              const spanNode = footDel.querySelector('span:last-child');
              if (spanNode) spanNode.textContent = '再次点击确认删除此条目';
            }
            return;
          }
          flushTypingSync({ immediateRender: false });
          const preBarDelSnap = captureOaiStructureSnapshot(oai);
          const prevGid = groupState.prompts[entry.identifier]?.groupId || '';
          const res = deleteCustomPromptEntry(oai, entry.identifier, { fallbackPreset });
          if (res.ok) {
            pushPresetEditUndoStep(oai, activePresetName, `删除「${entry.name}」`, {
              structureSnap: preBarDelSnap,
              expandedId: entry.identifier,
            });
            const cleanedStitch = cleanupEmptyStitchGroup(oai, res.prevGroupId || prevGid, {
              fallbackPreset,
            });
            if (cleanedStitch.cleaned) {
              promptGroupCollapseOverrides.delete(`${activePresetName}::${cleanedStitch.groupId}`);
            }
            expandedPromptId = '';
            promptOpenSnapshot = null;
            confirmDeletePromptId = '';
            void syncHostPromptsIfLive({
              immediateRender: true,
              structuralChange: true,
            });
            scheduleAutoPersist();
            toastMessage(
              cleanedStitch.cleaned
                ? `已删除条目：${entry.name}，并自动清理空分组「${cleanedStitch.groupName}」`
                : `已删除条目：${entry.name}`,
              'info',
            );
            renderPromptListOnly();
          }
        });
        return barDelBtn;
      };

      const copyBtn = el('button', 'stm-prompt-order-btn stm-prompt-copy-btn');
      copyBtn.type = 'button';
      copyBtn.disabled = entry.isMarker;
      copyBtn.title = entry.isMarker
        ? '系统动态占位槽不可复制'
        : '复制此条目（在正下方生成副本并展开编辑）';
      copyBtn.innerHTML = svgMarkup('copy');
      copyBtn.addEventListener('click', evt => {
        evt.stopPropagation();
        flushTypingSync({ immediateRender: false });
        const preDupSnap = captureOaiStructureSnapshot(oai);
        const res = duplicatePromptEntry(oai, entry.identifier, { enabled: false, fallbackPreset });
        if (!res.ok || !res.prompt) return;
        pushPresetEditUndoStep(oai, activePresetName, `复制「${entry.name}」`, {
          structureSnap: preDupSnap,
          expandedId: entry.identifier,
        });

        confirmDeletePromptId = '';
        expandedPromptId = res.prompt.identifier;
        capturePromptOpenSnapshot(oai, activePresetName, res.prompt.identifier);
        void syncHostPromptsIfLive({
          changedPromptId: res.prompt.identifier,
          immediateRender: true,
          structuralChange: true,
        });
        scheduleAutoPersist();
        toastMessage(`已复制「${res.prompt.name}」，改好后点左侧开关即可启用`, 'success');

        const wouldHideByFilter =
          promptFilterMode === 'enabled' ||
          (promptSearchQuery.trim() &&
            filterPromptEntries(
              [
                {
                  name: res.prompt.name,
                  identifier: res.prompt.identifier,
                  content: res.prompt.content,
                  enabled: res.prompt.enabled,
                  isMarker: false,
                },
              ],
              { query: promptSearchQuery, filterMode: promptFilterMode },
            ).length === 0);

        if (wouldHideByFilter) {
          promptFilterMode = 'all';
          promptSearchQuery = '';
          renderBodyPreservingVaultScroll();
        } else {
          renderPromptListOnly();
        }
      });

      let upBtn = null;
      let downBtn = null;
      if (!orderLocked) {
        const moveMeta = moveBoundsById.get(entry.identifier) || {
          canUp: entry.index > 0,
          canDown: entry.index < totalCount - 1,
          inGroup: false,
        };

        upBtn = el('button', 'stm-prompt-order-btn');
        upBtn.type = 'button';
        upBtn.disabled = !canReorderDirectly || !moveMeta.canUp;
        upBtn.title = !canReorderDirectly
          ? '请先切回「全部」且清空搜索框再调整发送顺序'
          : moveMeta.canUp
            ? '上移一位'
            : moveMeta.inGroup
              ? '已在本分组最顶部'
              : '已在列表最顶部';
        upBtn.innerHTML = svgMarkup('arrowup');
        upBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          flushTypingSync({ immediateRender: false });
          const preUpSnap = captureOaiStructureSnapshot(oai, { mode: 'orderAndGroups' });
          if (movePromptEntryVisualOrder(oai, entry.identifier, 'up', { fallbackPreset })) {
            pushPresetEditUndoStep(oai, activePresetName, `上移「${entry.name}」`, {
              structureSnap: preUpSnap,
              expandedId: expandedPromptId,
            });
            void syncHostPromptsIfLive({ immediateRender: false });
            scheduleAutoPersist();
            renderPromptListOnly();
          }
        });

        downBtn = el('button', 'stm-prompt-order-btn');
        downBtn.type = 'button';
        downBtn.disabled = !canReorderDirectly || !moveMeta.canDown;
        downBtn.title = !canReorderDirectly
          ? '请先切回「全部」且清空搜索框再调整发送顺序'
          : moveMeta.canDown
            ? '下移一位'
            : moveMeta.inGroup
              ? '已在本分组最底部'
              : '已在列表最底部';
        downBtn.innerHTML = svgMarkup('arrowdown');
        downBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          flushTypingSync({ immediateRender: false });
          const preDownSnap = captureOaiStructureSnapshot(oai, { mode: 'orderAndGroups' });
          if (movePromptEntryVisualOrder(oai, entry.identifier, 'down', { fallbackPreset })) {
            pushPresetEditUndoStep(oai, activePresetName, `下移「${entry.name}」`, {
              structureSnap: preDownSnap,
              expandedId: expandedPromptId,
            });
            void syncHostPromptsIfLive({ immediateRender: false });
            scheduleAutoPersist();
            renderPromptListOnly();
          }
        });
      }

      const expandBtn = el('button', `stm-prompt-expand-btn${cardExpanded ? ' is-open' : ''}`);
      expandBtn.type = 'button';
      expandBtn.title = cardExpanded ? '收起编辑' : '展开查看或编辑';
      expandBtn.innerHTML = svgMarkup('chevron');
      expandBtn.addEventListener('click', evt => {
        evt.stopPropagation();
        setExpandedPromptInPlace(cardExpanded ? '' : entry.identifier);
      });

      if (upBtn && downBtn) {
        rightCtrl.append(copyBtn, upBtn, downBtn, expandBtn);
      } else {
        rightCtrl.append(copyBtn, expandBtn);
      }
      if (batchCheckBtn) {
        bar.append(batchCheckBtn, toggleBtn, mainBtn, rightCtrl);
      } else if (dragHandleBtn) {
        bar.append(dragHandleBtn, toggleBtn, mainBtn, rightCtrl);
      } else {
        bar.append(toggleBtn, mainBtn, rightCtrl);
      }
      itemBox.append(bar);

      let editorEl = null;

      // 4) 惰性构建单条内联编辑面板（展开时才挂载这一条，打字期间 450ms 合批防抖、零同步深拷贝）
      const buildInlineEditor = () => {
        if (
          !promptOpenSnapshot ||
          promptOpenSnapshot.presetName !== String(activePresetName || '') ||
          promptOpenSnapshot.identifier !== entry.identifier
        ) {
          capturePromptOpenSnapshot(oai, activePresetName, entry.identifier);
        }
        const editor = el('div', 'stm-prompt-editor');

        // 若当前预设存在分组，提供轻巧下拉一键归组/移出分组（系统槽同样适用）
        if (hasGroups) {
          const curGroupId = groupState.prompts[entry.identifier]?.groupId || '';
          const assignRow = el('div', 'stm-entry-group-assign-row');
          assignRow.append(el('span', 'stm-cell-label', '所属分组'));
          const grpSelect = el('select', 'stm-api-select stm-compact-input stm-prompt-group-select');
          const unOpt = el('option', '', '未分组');
          unOpt.value = '';
          unOpt.selected = !curGroupId;
          grpSelect.append(unOpt);
          for (const g of groupState.groups) {
            const opt = el('option', '', g.name);
            opt.value = g.id;
            opt.selected = curGroupId === g.id;
            grpSelect.append(opt);
          }
          grpSelect.addEventListener('change', () => {
            flushTypingSync({ immediateRender: false });
            const preGrpSnap = captureOaiStructureSnapshot(oai, { mode: 'orderAndGroups' });
            const nextGid = grpSelect.value;
            const assignRes = assignPromptToGroup(oai, entry.identifier, nextGid, { fallbackPreset });
            if (assignRes?.ok) {
              pushPresetEditUndoStep(oai, activePresetName, `调整「${entry.name}」分组`, {
                structureSnap: preGrpSnap,
                expandedId: entry.identifier,
              });
            }
            if (nextGid) {
              promptGroupCollapseOverrides.set(`${activePresetName}::${nextGid}`, false);
              setPresetPromptGroupCollapsed(oai, nextGid, false, { fallbackPreset });
            }
            const prevGid = assignRes?.prevGroupId || curGroupId;
            let cleanedStitch = { cleaned: false };
            if (prevGid && prevGid !== nextGid) {
              cleanedStitch = cleanupEmptyStitchGroup(oai, prevGid, { fallbackPreset });
              if (cleanedStitch.cleaned) {
                promptGroupCollapseOverrides.delete(`${activePresetName}::${cleanedStitch.groupId}`);
              }
            }
            void syncHostPromptsIfLive({ immediateRender: false });
            scheduleAutoPersist();
            if (cleanedStitch.cleaned) {
              toastMessage(`已调整分组，并自动清理空缝合分组「${cleanedStitch.groupName}」`, 'info');
            }
            renderPromptListOnly();
          });
          assignRow.append(grpSelect);
          editor.append(assignRow);
        }

        if (entry.isMarker) {
          editor.append(
            el(
              'div',
              'stm-marker-explain',
              `${entry.markerHint}。此槽位由酒馆在每次对话时动态填充，无需手写正文；你可以通过左侧开关控制是否发送该模块，或用右侧上下箭头调整它在上下文中的先后顺序。`,
            ),
          );
        } else {
          // 第一行：条目名称（独占整行，长标题一览无余）
          const nameField = el('div', 'stm-api-field');
          nameField.append(el('span', 'stm-cell-label', '条目名称'));
          const nameInput = el('input', 'stm-api-input stm-compact-input');
          nameInput.type = 'text';
          nameInput.value = entry.name;
          nameInput.placeholder = '输入条目名称';
          let nameComposing = false;
          const commitNameEdit = () => {
            const val = nameInput.value.trim();
            if (val && val !== entry.name) {
              markPromptEntryDirty(oai, activePresetName, entry);
              entry.name = val;
              updatePromptEntryFields(oai, entry.identifier, { name: val });
              titleSpan.textContent = val;
              scheduleTypingSync(entry.identifier);
            }
          };
          nameInput.addEventListener('compositionstart', () => {
            nameComposing = true;
          });
          nameInput.addEventListener('compositionend', () => {
            nameComposing = false;
            commitNameEdit();
          });
          nameInput.addEventListener('input', () => {
            if (!nameComposing) commitNameEdit();
          });
          nameInput.addEventListener('blur', () => {
            commitNameEdit();
            flushTypingSync({ immediateRender: false });
          });
          nameField.append(nameInput);
          editor.append(nameField);

          // 第二行：发送角色 + 注入位置 一左一右并排
          const rolePosRow = el('div', 'stm-prompt-role-pos-grid');

          const roleField = el('div', 'stm-api-field');
          roleField.append(el('span', 'stm-cell-label', '发送角色'));
          const roleSelect = el('select', 'stm-api-select stm-compact-input');
          for (const rOpt of PROMPT_ROLE_OPTIONS) {
            const opt = el('option', '', rOpt.label);
            opt.value = rOpt.id;
            opt.selected = entry.role === rOpt.id;
            roleSelect.append(opt);
          }
          roleSelect.addEventListener('change', () => {
            flushTypingSync({ immediateRender: false });
            markPromptEntryDirty(oai, activePresetName, entry);
            updatePromptEntryFields(oai, entry.identifier, { role: roleSelect.value });
            void syncHostPromptsIfLive({
              changedPromptId: entry.identifier,
              immediateRender: false,
            });
            scheduleAutoPersist();
            renderPromptListOnly();
          });
          roleField.append(roleSelect);

          const posField = el('div', 'stm-api-field');
          posField.append(el('span', 'stm-cell-label', '注入位置'));
          const posSelect = el('select', 'stm-api-select stm-compact-input');
          for (const [val, label] of [
            ['0', '按列表相对顺序发送'],
            ['1', '插入聊天记录指定深度 (@D)'],
          ]) {
            const opt = el('option', '', label);
            opt.value = val;
            opt.selected = String(entry.injectionPosition) === val;
            posSelect.append(opt);
          }
          posSelect.addEventListener('change', () => {
            flushTypingSync({ immediateRender: false });
            markPromptEntryDirty(oai, activePresetName, entry);
            updatePromptEntryFields(oai, entry.identifier, {
              injectionPosition: Number(posSelect.value),
            });
            void syncHostPromptsIfLive({
              changedPromptId: entry.identifier,
              immediateRender: false,
            });
            scheduleAutoPersist();
            renderPromptListOnly();
          });
          posField.append(posSelect);

          rolePosRow.append(roleField, posField);
          editor.append(rolePosRow);

          const posRow = el('div', 'stm-prompt-pos-row stm-prompt-depth-row');

          if (entry.injectionPosition === 1) {
            const depthField = el('div', 'stm-api-field stm-depth-num-field');
            depthField.append(el('span', 'stm-cell-label', '深度 (@D)'));
            const depthInput = el('input', 'stm-api-input stm-compact-input');
            depthInput.type = 'number';
            depthInput.min = '0';
            depthInput.max = '999';
            depthInput.value = String(entry.injectionDepth);
            depthInput.title = '0 表示紧贴最新消息之后，4 表示倒数第 4 条聊天消息之前';
            depthInput.addEventListener('input', () => {
              const numVal = Number(depthInput.value);
              markPromptEntryDirty(oai, activePresetName, entry);
              entry.injectionDepth = numVal;
              updatePromptEntryFields(oai, entry.identifier, { injectionDepth: numVal });
              const depthBadge = metaBadges.querySelector('.is-depth');
              if (depthBadge) {
                depthBadge.textContent = `@D${Math.max(0, Math.min(999, Math.round(numVal || 0)))}`;
              }
              scheduleTypingSync(entry.identifier);
            });
            depthInput.addEventListener('blur', () => flushTypingSync({ immediateRender: false }));
            depthField.append(depthInput);

            const ordField = el('div', 'stm-api-field stm-depth-num-field');
            ordField.append(el('span', 'stm-cell-label', '同深顺序'));
            const ordInput = el('input', 'stm-api-input stm-compact-input');
            ordInput.type = 'number';
            ordInput.min = '-999';
            ordInput.max = '9999';
            ordInput.value = String(entry.injectionOrder);
            ordInput.addEventListener('input', () => {
              const numVal = Number(ordInput.value);
              markPromptEntryDirty(oai, activePresetName, entry);
              entry.injectionOrder = numVal;
              updatePromptEntryFields(oai, entry.identifier, { injectionOrder: numVal });
              scheduleTypingSync(entry.identifier);
            });
            ordInput.addEventListener('blur', () => flushTypingSync({ immediateRender: false }));
            ordField.append(ordInput);

            posRow.append(depthField, ordField);
            editor.append(posRow);
          }

          // 第三行：多行提示词正文（原位高度受限防页面过长，右上角支持一键全屏阅读/编辑）
          const contentField = el('div', 'stm-api-field');
          const contentHead = el('div', 'stm-cell-head');
          contentHead.append(el('span', 'stm-cell-label', '提示词正文 (支持 {{char}} / {{user}} 等酒馆宏)'));
          const contentTools = el('div', 'stm-wi-content-tools');
          const charLenSpan = el('span', 'stm-cell-label', `${entry.content.length} 字符`);
          const copyPromptContentBtn = el('button', 'stm-cw-mini-btn stm-prompt-copy-content-btn');
          copyPromptContentBtn.type = 'button';
          copyPromptContentBtn.title = '一键复制当前预设条目正文到剪贴板';
          copyPromptContentBtn.setAttribute('aria-label', '复制预设条目正文');
          const copyPromptLabel = el('span', '', '复制正文');
          copyPromptContentBtn.append(
            createIconNode(doc, 'copy', 'stm-inline-svg'),
            copyPromptLabel,
          );
          const expandPromptBtn = el('button', 'stm-cw-mini-btn stm-fs-expand-btn');
          expandPromptBtn.type = 'button';
          expandPromptBtn.title = '全屏查看与编辑提示词正文';
          expandPromptBtn.setAttribute('aria-label', '全屏查看与编辑提示词正文');
          expandPromptBtn.append(
            createIconNode(doc, 'maximize', 'stm-inline-svg'),
            el('span', '', '全屏'),
          );
          contentTools.append(charLenSpan, copyPromptContentBtn, expandPromptBtn);
          contentHead.append(contentTools);

          const textarea = el('textarea', 'stm-prompt-textarea');
          textarea.rows = Math.min(10, Math.max(5, entry.content.split('\n').length + 1));
          textarea.placeholder = '在此输入提示词内容…';
          textarea.value = entry.content;
          copyPromptContentBtn.addEventListener('click', async evt => {
            evt.preventDefault();
            evt.stopPropagation();
            const rawText = String(textarea.value || '');
            if (!rawText.trim()) {
              toastMessage('当前条目正文为空', 'info');
              return;
            }
            const ok = await copyTextSafely(rawText, globalThis);
            if (ok) {
              copyPromptLabel.textContent = '已复制';
              copyPromptContentBtn.classList.add('is-copied');
              toastMessage(`已复制条目正文（${rawText.length} 字符）`, 'success');
              setTimeout(() => {
                if (copyPromptContentBtn.isConnected) {
                  copyPromptLabel.textContent = '复制正文';
                  copyPromptContentBtn.classList.remove('is-copied');
                }
              }, 1400);
            } else {
              toastMessage('复制失败，请手动全选正文复制', 'warning');
            }
          });
          let contentComposing = false;
          const commitContentEdit = () => {
            const nextContent = textarea.value;
            if (nextContent !== entry.content) {
              markPromptEntryDirty(oai, activePresetName, entry);
            }
            entry.content = nextContent;
            charLenSpan.textContent = `${nextContent.length} 字符`;
            updatePromptEntryFields(oai, entry.identifier, { content: nextContent });
            scheduleTypingSync(entry.identifier);
          };
          textarea.addEventListener('compositionstart', () => {
            contentComposing = true;
          });
          textarea.addEventListener('compositionend', () => {
            contentComposing = false;
            commitContentEdit();
          });
          textarea.addEventListener('input', () => {
            const nextContent = textarea.value;
            charLenSpan.textContent = `${nextContent.length} 字符`;
            if (!contentComposing) {
              if (nextContent !== entry.content) {
                markPromptEntryDirty(oai, activePresetName, entry);
              }
              entry.content = nextContent;
              updatePromptEntryFields(oai, entry.identifier, { content: nextContent });
              scheduleTypingSync(entry.identifier);
            }
          });
          textarea.addEventListener('blur', () => {
            commitContentEdit();
            flushTypingSync({ immediateRender: false });
          });
          expandPromptBtn.addEventListener('click', evt => {
            evt.preventDefault();
            evt.stopPropagation();
            openFullscreenTextEditor({
              doc,
              title: String(nameInput.value || entry.name || '提示词条目').trim(),
              subtitle: `预设「${activePresetName || '当前预设'}」`,
              value: textarea.value,
              placeholder: textarea.placeholder,
              unitLabel: '字符',
              onInput: nextVal => {
                textarea.value = nextVal;
                commitContentEdit();
              },
              onCommit: nextVal => {
                if (textarea.value !== nextVal) {
                  textarea.value = nextVal;
                  commitContentEdit();
                }
                flushTypingSync({ immediateRender: false });
              },
            });
          });

          contentField.append(contentHead, textarea);
          editor.append(contentField);

          // 底部：收起 + 撤销本次修改 + 存进条目库 + 删除/内置保护提示
          const footRow = el('div', 'stm-prompt-editor-foot');
          const foldEditBtn = el('button', 'stm-reset-link', '收起编辑 ▴');
          foldEditBtn.type = 'button';
          foldEditBtn.addEventListener('click', () => {
            setExpandedPromptInPlace('');
          });
          footRow.append(foldEditBtn);

          const isPromptSessionDirty = Boolean(
            promptOpenSnapshot &&
              promptOpenSnapshot.presetName === String(activePresetName || '') &&
              promptOpenSnapshot.identifier === entry.identifier &&
              promptOpenSnapshot.dirty,
          );
          const revertPromptBtn = el('button', 'stm-reset-link stm-prompt-revert-btn');
          revertPromptBtn.type = 'button';
          revertPromptBtn.hidden = !isPromptSessionDirty;
          revertPromptBtn.title = '一键还原到本次展开此条目之前的全部名称、参数与正文';
          revertPromptBtn.append(
            createIconNode(doc, 'undo', 'stm-inline-svg'),
            el('span', '', '撤销本次修改'),
          );
          revertPromptBtn.addEventListener('click', () => {
            revertCurrentPromptEdits(oai, activePresetName, entry);
          });
          liveRefs.promptRevertBtnEl = revertPromptBtn;
          footRow.append(revertPromptBtn);

          if (!entry.marker) {
            const getFreshPrompt = () =>
              (Array.isArray(oai.prompts)
                ? oai.prompts.find(p => p && p.identifier === entry.identifier)
                : null) || entry;
            const checkSavedMatch = () => {
              const draft = buildPresetLibraryDraft(getFreshPrompt(), activePresetName);
              return draft ? findMatchingLibraryItem(readEntryLibraryItems(store), draft) : null;
            };
            const initialHit = checkSavedMatch();
            const saveLibBtn = el(
              'button',
              `stm-el-save-btn${initialHit ? ' is-saved' : ''}`,
            );
            saveLibBtn.type = 'button';
            saveLibBtn.title = initialHit
              ? '已收藏在条目库（再次点击可同步最新修改内容）'
              : '将此提示词条目存进通用条目库，随时塞进任意预设或世界书';
            const saveLibLabel = el('span', '', initialHit ? '已存条目库' : '存进条目库');
            saveLibBtn.append(createIconNode(doc, 'star', 'stm-inline-svg'), saveLibLabel);
            saveLibBtn.addEventListener('click', () => {
              flushTypingSync({ immediateRender: false });
              const draft = buildPresetLibraryDraft(getFreshPrompt(), activePresetName);
              if (!draft) return;
              const res = upsertEntryLibraryItem(store, draft, { doc });
              if (res.ok) {
                saveLibBtn.classList.add('is-saved');
                saveLibLabel.textContent = '已存条目库';
                saveLibBtn.title = '已收藏在条目库（再次点击可同步最新修改内容）';
                toastMessage(
                  res.action === 'updated'
                    ? `已更新条目库中的「${draft.title}」`
                    : `已存进条目库：${draft.title}`,
                  'success',
                );
              }
            });
            footRow.append(saveLibBtn);
          }

          if (entry.canDelete) {
            const isConfirmDel = confirmDeletePromptId === entry.identifier;
            const delEntryBtn = el('button', `stm-danger-link${isConfirmDel ? ' is-confirm' : ''}`);
            delEntryBtn.type = 'button';
            delEntryBtn.append(
              createIconNode(doc, 'trash', 'stm-inline-svg'),
              el('span', '', isConfirmDel ? '再次点击确认删除此条目' : '删除此条目'),
            );
            delEntryBtn.addEventListener('click', () => {
              if (confirmDeletePromptId !== entry.identifier) {
                confirmDeletePromptId = entry.identifier;
                delEntryBtn.classList.add('is-confirm');
                const spanNode = delEntryBtn.querySelector('span:last-child');
                if (spanNode) spanNode.textContent = '再次点击确认删除此条目';
                if (barDelBtnEl) {
                  barDelBtnEl.classList.add('is-danger-confirm');
                  barDelBtnEl.title = '再次点击确认删除此条目';
                }
                return;
              }
              flushTypingSync({ immediateRender: false });
              const preFootDelSnap = captureOaiStructureSnapshot(oai);
              const prevGid = groupState.prompts[entry.identifier]?.groupId || '';
              const res = deleteCustomPromptEntry(oai, entry.identifier, { fallbackPreset });
              if (res.ok) {
                pushPresetEditUndoStep(oai, activePresetName, `删除「${entry.name}」`, {
                  structureSnap: preFootDelSnap,
                  expandedId: entry.identifier,
                });
                const cleanedStitch = cleanupEmptyStitchGroup(oai, res.prevGroupId || prevGid, {
                  fallbackPreset,
                });
                if (cleanedStitch.cleaned) {
                  promptGroupCollapseOverrides.delete(`${activePresetName}::${cleanedStitch.groupId}`);
                }
                expandedPromptId = '';
                promptOpenSnapshot = null;
                confirmDeletePromptId = '';
                void syncHostPromptsIfLive({
                  immediateRender: true,
                  structuralChange: true,
                });
                scheduleAutoPersist();
                toastMessage(
                  cleanedStitch.cleaned
                    ? `已删除条目：${entry.name}，并自动清理空分组「${cleanedStitch.groupName}」`
                    : `已删除条目：${entry.name}`,
                  'info',
                );
                renderPromptListOnly();
              }
            });
            footRow.append(delEntryBtn);
          } else {
            footRow.append(
              el('span', 'stm-sys-protect-note', '酒馆核心内置槽位（可自由修改内容或关闭开关，不可物理删除）'),
            );
          }

          editor.append(footRow);
        }

        return editor;
      };

      const setCardExpanded = nextExpanded => {
        cardExpanded = Boolean(nextExpanded);
        itemBox.classList.toggle('is-expanded', cardExpanded);
        expandBtn.classList.toggle('is-open', cardExpanded);
        expandBtn.title = cardExpanded ? '收起编辑' : '展开查看或编辑';
        if (cardExpanded) {
          if (entry.canDelete && !barDelBtnEl) {
            barDelBtnEl = buildBarDeleteBtn();
            if (typeof rightCtrl.insertBefore === 'function') {
              rightCtrl.insertBefore(barDelBtnEl, copyBtn);
            } else {
              rightCtrl.prepend?.(barDelBtnEl);
            }
          }
          if (!editorEl) {
            editorEl = buildInlineEditor();
            itemBox.append(editorEl);
          }
        } else {
          barDelBtnEl?.remove?.();
          barDelBtnEl = null;
          editorEl?.remove?.();
          editorEl = null;
        }
      };

      if (cardExpanded) {
        setCardExpanded(true);
      }

      cardHandles.set(entry.identifier, {
        entry,
        itemBox,
        setExpanded: setCardExpanded,
      });

      return itemBox;
    };

    // 按 Token 占用降序排查态：跨分组拉平，将最吃 Token 的条目排到最前，绝不修改实际发送顺序
    if (sortingByTokens && perEntryTokenMap) {
      const ranked = visibleEntries
        .map((entry, idx) => {
          const info = perEntryTokenMap.get(entry.identifier);
          const score = !entry.isMarker && info && !info.empty ? info.tokens : -1;
          return { entry, idx, score };
        })
        .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
      for (const item of ranked) {
        wrap.append(buildPromptCard(item.entry));
      }
      restorePromptListScroll();
      return;
    }

    // 无分组时：100% 保持原汁原味的清爽平铺列表
    if (!hasGroups) {
      for (const entry of visibleEntries) {
        wrap.append(buildPromptCard(entry));
      }
      restorePromptListScroll();
      return;
    }

    // 有分组时：严格沿 prompt_order 真实发送顺序就地交错渲染（未分组条目留原位，分组锚定在其首条成员位置，100% 还原原版 + 柏宝箱顺序）
    const isSearching = Boolean(promptSearchQuery.trim());
    const visibleIdSet = new Set(visibleEntries.map(e => e.identifier));
    const groupById = new Map();
    const groupIndexById = new Map();
    const allByGroup = new Map();
    const visibleByGroup = new Map();
    groupState.groups.forEach((g, idx) => {
      groupById.set(g.id, g);
      groupIndexById.set(g.id, idx);
      allByGroup.set(g.id, []);
      visibleByGroup.set(g.id, []);
    });

    for (const entry of entries) {
      const gid = groupState.prompts[entry.identifier]?.groupId || '';
      if (gid && allByGroup.has(gid)) {
        allByGroup.get(gid).push(entry);
      }
    }
    for (const entry of visibleEntries) {
      const gid = groupState.prompts[entry.identifier]?.groupId || '';
      if (gid && visibleByGroup.has(gid)) {
        visibleByGroup.get(gid).push(entry);
      }
    }

    const buildGroupSection = (group, gIdx) => {
      const groupAll = allByGroup.get(group.id) || [];
      const groupVisible = visibleByGroup.get(group.id) || [];
      if (isSearching && groupVisible.length === 0) return null;
      if (promptFilterMode !== 'all' && groupVisible.length === 0 && groupAll.length > 0) {
        return null;
      }

      const overrideKey = `${activePresetName}::${group.id}`;
      let effectiveCollapsed = promptGroupCollapseOverrides.has(overrideKey)
        ? Boolean(promptGroupCollapseOverrides.get(overrideKey))
        : Boolean(group.collapsed);
      let groupOpen = isSearching ? true : !effectiveCollapsed;
      const sec = el('div', `stm-entry-group-section${groupOpen ? ' is-open' : ''}`);
      sec.dataset.stmGroupId = group.id;

      const head = el('div', 'stm-entry-group-head');

      const groupMemberIds = new Set(groupAll.map(e => e.identifier));
      const readGroupHeaderMetrics = () => {
        const enabledCount = groupAll.filter(e => e.enabled).length;
        const anyOnNow = groupAll.length > 0 ? enabledCount > 0 : group.enabled;
        const rememberedCount = !anyOnNow
          ? readPresetPromptGroupToggleMemory(oai, group.id, groupMemberIds, { fallbackPreset }).length
          : 0;
        const hasPartialMemory = !anyOnNow && rememberedCount > 0 && rememberedCount < groupAll.length;
        return { enabledCount, anyOnNow, rememberedCount, hasPartialMemory };
      };

      // 整组总开关（支持关组自动记忆当前已开启的小条目，再开组精准还原）
      const initMetrics = readGroupHeaderMetrics();
      const masterToggle = el(
        'button',
        `stm-prompt-toggle stm-group-master-toggle${initMetrics.anyOnNow ? ' is-on' : ''}`,
      );
      masterToggle.type = 'button';
      masterToggle.setAttribute('role', 'switch');
      masterToggle.append(el('span', 'stm-prompt-toggle-knob'));

      let countSpan = null;
      const refreshGroupHeader = () => {
        const m = readGroupHeaderMetrics();
        masterToggle.classList.toggle('is-on', m.anyOnNow);
        masterToggle.setAttribute('aria-checked', String(m.anyOnNow));
        masterToggle.title = m.anyOnNow
          ? `停用「${group.name}」组内条目（自动记住当前 ${m.enabledCount} 条开关状态）`
          : m.hasPartialMemory
            ? `恢复「${group.name}」上次开启的 ${m.rememberedCount} 条`
            : `启用「${group.name}」组内全部条目`;
        if (countSpan) {
          const isFilteredSubset =
            (isSearching || promptFilterMode !== 'all') && groupVisible.length < groupAll.length;
          if (isFilteredSubset) {
            countSpan.textContent = isSearching
              ? `筛出 ${groupVisible.length} 条 · ${m.enabledCount}/${groupAll.length}`
              : promptFilterMode === 'enabled'
                ? `仅看已开 · ${m.enabledCount}/${groupAll.length}`
                : `筛出 ${groupVisible.length} 条 · ${m.enabledCount}/${groupAll.length}`;
            countSpan.title =
              '当前仅显示筛选/搜索命中的条目，清空顶部搜索框或切回「全部」可查看本组全部条目';
          } else {
            countSpan.textContent = m.hasPartialMemory
              ? `${m.enabledCount}/${groupAll.length} · 记${m.rememberedCount}条`
              : `${m.enabledCount}/${groupAll.length}`;
            countSpan.title = '';
          }
          if (tokenAuditOpen && perEntryTokenMap) {
            let enabledGroupTok = 0;
            let allExact = true;
            for (const e of groupAll) {
              if (!e.enabled || e.isMarker) continue;
              const info = perEntryTokenMap.get(e.identifier);
              if (info && !info.empty && info.tokens > 0) {
                enabledGroupTok += info.tokens;
                if (!info.exact) allExact = false;
              }
            }
            if (enabledGroupTok > 0) {
              countSpan.textContent += ` · ${allExact ? '' : '~'}${formatStatNumber(enabledGroupTok)}t`;
            }
          }
          countSpan.classList.toggle('is-filtered', isFilteredSubset);
        }
      };

      masterToggle.addEventListener('click', evt => {
        evt.stopPropagation();
        flushTypingSync({ immediateRender: false });
        const curMetrics = readGroupHeaderMetrics();
        setPresetPromptGroupEnabled(oai, group.id, !curMetrics.anyOnNow, { fallbackPreset });
        void syncHostPromptsIfLive({ immediateRender: false });
        scheduleAutoPersist();
        renderPromptListOnly();
      });
      head.append(masterToggle);

      let groupBodyEl = null;
      const mountGroupBody = () => {
        if (groupBodyEl) return;
        const body = el('div', 'stm-entry-group-body');
        if (groupVisible.length === 0) {
          body.append(
            el('div', 'stm-entry-group-empty', '暂无条目，展开任意条目后可在「所属分组」里移入此组'),
          );
        } else {
          for (const entry of groupVisible) {
            body.append(buildPromptCard(entry));
          }
        }
        groupBodyEl = body;
        sec.append(body);
      };
      const unmountGroupBody = () => {
        if (!groupBodyEl) return;
        if (expandedPromptId && groupAll.some(e => e.identifier === expandedPromptId)) {
          flushTypingSync({ immediateRender: false });
        }
        for (const entry of groupVisible) {
          cardHandles.delete(entry.identifier);
        }
        groupBodyEl.remove?.();
        groupBodyEl = null;
      };

      if (renamingPromptGroupId === group.id) {
        const renameRow = el('div', 'stm-entry-group-rename-row');
        const rInput = el('input', 'stm-api-input stm-compact-input stm-entry-group-rename-input');
        rInput.type = 'text';
        rInput.value = renamePromptGroupDraft;
        rInput.addEventListener('input', () => {
          renamePromptGroupDraft = rInput.value;
        });
        const commitRename = () => {
          const nextName = String(renamePromptGroupDraft || rInput.value || '').trim();
          if (nextName) {
            renamePresetPromptGroup(oai, group.id, nextName, { fallbackPreset });
            scheduleAutoPersist();
          }
          renamingPromptGroupId = '';
          renderPromptListOnly();
        };
        rInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter') {
            evt.preventDefault();
            commitRename();
          } else if (evt.key === 'Escape') {
            renamingPromptGroupId = '';
            renderPromptListOnly();
          }
        });
        const okBtn = el('button', 'stm-preset-mini-btn', '保存');
        okBtn.type = 'button';
        okBtn.addEventListener('click', commitRename);
        const cancelBtn = el('button', 'stm-ghost-link', '取消');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => {
          renamingPromptGroupId = '';
          renderPromptListOnly();
        });
        renameRow.append(rInput, okBtn, cancelBtn);
        head.append(renameRow);
      } else {
        const toggleHeadBtn = el('button', 'stm-entry-group-toggle');
        toggleHeadBtn.type = 'button';
        toggleHeadBtn.setAttribute('aria-expanded', String(groupOpen));
        countSpan = el('span', 'stm-entry-group-count', '');
        toggleHeadBtn.append(
          createIconNode(doc, 'chevron', 'stm-entry-group-chevron'),
          el('span', 'stm-entry-group-title', group.name),
          countSpan,
        );
        toggleHeadBtn.addEventListener('click', () => {
          effectiveCollapsed = groupOpen;
          groupOpen = !effectiveCollapsed;
          group.collapsed = effectiveCollapsed;
          promptGroupCollapseOverrides.set(overrideKey, effectiveCollapsed);
          setPresetPromptGroupCollapsed(oai, group.id, effectiveCollapsed, { fallbackPreset });
          scheduleAutoPersist();
          sec.classList.toggle('is-open', groupOpen);
          toggleHeadBtn.setAttribute('aria-expanded', String(groupOpen));
          if (groupOpen) {
            mountGroupBody();
          } else {
            unmountGroupBody();
          }
        });
        head.append(toggleHeadBtn);

        // 方案 A：日常浏览保持分组行清爽防误触，仅点开顶部「分组」管理态时显示上移/下移/改名/解散；
        // 但若某分组已是 0/0 空分组（如缝合组条目全部移走后），日常视图也直接提供一键「删除空组」防卡死
        if (promptGroupManageOpen) {
          const gActions = el('div', 'stm-entry-group-actions');
          if (!orderLocked && groupState.groups.length > 1) {
            const gUp = el('button', 'stm-prompt-order-btn');
            gUp.type = 'button';
            gUp.disabled = gIdx === 0;
            gUp.title = '将整组条目在发送顺序中上移';
            gUp.innerHTML = svgMarkup('arrowup');
            gUp.addEventListener('click', evt => {
              evt.stopPropagation();
              flushTypingSync({ immediateRender: false });
              if (movePresetPromptGroupOrder(oai, group.id, 'up', { fallbackPreset })) {
                void syncHostPromptsIfLive({ immediateRender: false });
                scheduleAutoPersist();
                renderPromptListOnly();
              }
            });
            const gDown = el('button', 'stm-prompt-order-btn');
            gDown.type = 'button';
            gDown.disabled = gIdx >= groupState.groups.length - 1;
            gDown.title = '将整组条目在发送顺序中下移';
            gDown.innerHTML = svgMarkup('arrowdown');
            gDown.addEventListener('click', evt => {
              evt.stopPropagation();
              flushTypingSync({ immediateRender: false });
              if (movePresetPromptGroupOrder(oai, group.id, 'down', { fallbackPreset })) {
                void syncHostPromptsIfLive({ immediateRender: false });
                scheduleAutoPersist();
                renderPromptListOnly();
              }
            });
            gActions.append(gUp, gDown);
          }

          const renameBtn = el('button', 'stm-ghost-link', '改名');
          renameBtn.type = 'button';
          renameBtn.addEventListener('click', evt => {
            evt.stopPropagation();
            confirmDeletePromptGroupId = '';
            renamingPromptGroupId = group.id;
            renamePromptGroupDraft = group.name;
            renderPromptListOnly();
          });

          const isConfirmDel = confirmDeletePromptGroupId === group.id;
          const delBtn = el('button', `stm-ghost-link${isConfirmDel ? ' is-danger' : ''}`, isConfirmDel ? '确认解散?' : '解散');
          delBtn.type = 'button';
          delBtn.title = '仅解散分组，组内提示词条目全部保留并回到原发送位置';
          delBtn.addEventListener('click', evt => {
            evt.stopPropagation();
            if (!isConfirmDel) {
              confirmDeletePromptGroupId = group.id;
              renderPromptListOnly();
              return;
            }
            promptGroupCollapseOverrides.delete(overrideKey);
            deletePresetPromptGroup(oai, group.id, { fallbackPreset });
            confirmDeletePromptGroupId = '';
            scheduleAutoPersist();
            toastMessage(`已解散分组「${group.name}」，条目已保留`, 'info');
            renderPromptListOnly();
          });

          gActions.append(renameBtn, delBtn);
          head.append(gActions);
        } else if (groupAll.length === 0) {
          const quickDelEmptyBtn = el(
            'button',
            'stm-ghost-link stm-empty-group-del-btn',
            '删除空组',
          );
          quickDelEmptyBtn.type = 'button';
          quickDelEmptyBtn.title = '该分组内已无条目，点击直接移除这个空分组';
          quickDelEmptyBtn.addEventListener('click', evt => {
            evt.stopPropagation();
            promptGroupCollapseOverrides.delete(overrideKey);
            deletePresetPromptGroup(oai, group.id, { fallbackPreset });
            confirmDeletePromptGroupId = '';
            scheduleAutoPersist();
            toastMessage(`已删除空分组「${group.name}」`, 'info');
            renderPromptListOnly();
          });
          head.append(quickDelEmptyBtn);
        }
      }

      refreshGroupHeader();
      groupHandles.set(group.id, { refreshHeader: refreshGroupHeader });
      sec.append(head);

      if (groupOpen) {
        mountGroupBody();
      }

      return sec;
    };

    const renderedGroupIds = new Set();
    for (const entry of entries) {
      const gid = groupState.prompts[entry.identifier]?.groupId || '';
      if (gid && groupById.has(gid)) {
        if (renderedGroupIds.has(gid)) continue;
        renderedGroupIds.add(gid);
        const sec = buildGroupSection(groupById.get(gid), groupIndexById.get(gid));
        if (sec) wrap.append(sec);
      } else if (visibleIdSet.has(entry.identifier)) {
        wrap.append(buildPromptCard(entry));
      }
    }

    // 暂无成员的空分组（如刚新建的分组）排在末尾便于继续整理
    if (!isSearching) {
      for (const group of groupState.groups) {
        if (renderedGroupIds.has(group.id)) continue;
        renderedGroupIds.add(group.id);
        const sec = buildGroupSection(group, groupIndexById.get(group.id));
        if (sec) wrap.append(sec);
      }
    }

    restorePromptListScroll();
  }

  // ===========================================================================
  // 局部渲染 4：预设「新旧对比 / 挑条缝合」按需工作区（支持另一份预设 + 世界书挑条缝入）
  // ===========================================================================
  function ensureStitchWorldbookLoaded(bookName) {
    const clean = String(bookName || '').trim();
    if (!clean) return;
    if (stitchWorldbookCache.has(clean)) return;
    if (stitchWorldbookLoadingName === clean) return;
    stitchWorldbookLoadingName = clean;
    stitchWorldbookError = '';
    const doc = globalThis.document;
    void loadHostWorldBook(clean, { getContext, doc })
      .then(data => {
        if (data && typeof data === 'object') {
          stitchWorldbookCache.set(clean, data);
          if (stitchWorldbookLoadingName === clean) {
            stitchWorldbookError = '';
          }
        } else if (stitchWorldbookLoadingName === clean) {
          stitchWorldbookError = `未能读取世界书「${clean}」`;
        }
      })
      .catch(err => {
        if (stitchWorldbookLoadingName === clean) {
          stitchWorldbookError = err?.message || `读取世界书「${clean}」失败`;
        }
      })
      .finally(() => {
        if (stitchWorldbookLoadingName === clean) {
          stitchWorldbookLoadingName = '';
        }
        if (isOpen && stitchPanelOpen && stitchSourceType === 'worldbook' && stitchSourceWorldbookName === clean) {
          renderStitchPanelOnly();
        }
      });
  }

  function resolveStitchSource(hostState, doc) {
    const activeName = hostState?.activePreset || '';
    const otherPresets = (Array.isArray(hostState?.presetNames) ? hostState.presetNames : []).filter(
      name => name && name !== activeName,
    );
    const wiState = resolveWorldInfoActivationState({ getContext, doc });
    const worldNames = Array.isArray(wiState?.worldNames) ? wiState.worldNames : [];

    if (stitchSourceType === 'local_wb' && stitchLocalWorldbook?.bookData) {
      return {
        kind: 'local_wb',
        isWorldbook: true,
        name: stitchLocalWorldbook.name,
        bookData: stitchLocalWorldbook.bookData,
        presetObj: null,
        otherPresets,
        worldNames,
      };
    }

    if (stitchSourceType === 'worldbook') {
      if (!stitchSourceWorldbookName || !worldNames.includes(stitchSourceWorldbookName)) {
        stitchSourceWorldbookName = worldNames[0] || '';
      }
      const cachedBook = stitchSourceWorldbookName
        ? stitchWorldbookCache.get(stitchSourceWorldbookName) || null
        : null;
      return {
        kind: 'worldbook',
        isWorldbook: true,
        name: stitchSourceWorldbookName,
        bookData: cachedBook,
        presetObj: null,
        otherPresets,
        worldNames,
      };
    }

    if (stitchSourceType === 'local' && stitchLocalPreset?.preset) {
      return {
        kind: 'local',
        isWorldbook: false,
        name: stitchLocalPreset.name,
        presetObj: stitchLocalPreset.preset,
        bookData: null,
        otherPresets,
        worldNames,
      };
    }

    if (stitchSourcePresetName === activeName || !otherPresets.includes(stitchSourcePresetName)) {
      stitchSourcePresetName = otherPresets[0] || '';
    }
    const pm = getContext?.()?.getPresetManager?.('openai') || null;
    const presetObj = stitchSourcePresetName
      ? readStoredPresetByName(stitchSourcePresetName, { pm })
      : null;
    return {
      kind: 'library',
      isWorldbook: false,
      name: stitchSourcePresetName,
      presetObj,
      bookData: null,
      otherPresets,
      worldNames,
    };
  }

  function renderStitchPanelOnly() {
    const wrap = liveRefs.stitchPanelWrap;
    const doc = globalThis.document;
    if (!wrap || !doc) return;
    wrap.replaceChildren();

    if (!stitchPanelOpen) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;

    const ctx = getContext?.();
    const oai = ctx?.chatCompletionSettings;
    const hostState = getHostPresetState({ getContext, doc });
    const activePresetName = hostState.activePreset || '';
    if (stitchUndoSnapshot && stitchUndoSnapshot.presetName !== activePresetName) {
      stitchUndoSnapshot = null;
    }

    const source = resolveStitchSource(hostState, doc);
    if (source.kind === 'worldbook' && source.name && !source.bookData) {
      ensureStitchWorldbookLoaded(source.name);
    }

    const card = el('div', 'stm-preset-stitch-card');

    // 第 0 行：来源类别快速切换（另一份预设 / 从世界书挑条缝入）
    const kindRow = el('div', 'stm-stitch-kind-row');
    const presetKindBtn = el(
      'button',
      `stm-mini-pill stm-stitch-kind-btn${!source.isWorldbook ? ' is-active' : ''}`,
      '来自其他预设',
    );
    presetKindBtn.type = 'button';
    presetKindBtn.dataset.stitchKind = 'preset';
    presetKindBtn.addEventListener('click', () => {
      if (!source.isWorldbook) return;
      stitchSourceType = stitchLocalPreset?.preset && source.otherPresets.length === 0 ? 'local' : 'library';
      stitchSelectedIds.clear();
      stitchPreviewId = '';
      if (!stitchGroupNameDirty) stitchGroupNameDraft = '';
      renderStitchPanelOnly();
    });

    const wbKindBtn = el(
      'button',
      `stm-mini-pill stm-stitch-kind-btn${source.isWorldbook ? ' is-active' : ''}`,
      source.worldNames.length > 0 ? `来自世界书 (${source.worldNames.length})` : '来自世界书',
    );
    wbKindBtn.type = 'button';
    wbKindBtn.dataset.stitchKind = 'worldbook';
    wbKindBtn.title = '从任意世界书挑选条目，直接转换为提示词缝入当前预设（适合功能书/文风书/状态栏规则书）';
    wbKindBtn.addEventListener('click', () => {
      if (source.isWorldbook) return;
      stitchSourceType =
        source.worldNames.length === 0 && stitchLocalWorldbook?.bookData ? 'local_wb' : 'worldbook';
      stitchSubTab = 'stitch';
      stitchSelectedIds.clear();
      stitchPreviewId = '';
      if (!stitchGroupNameDirty) stitchGroupNameDraft = '';
      renderStitchPanelOnly();
    });

    kindRow.append(presetKindBtn, wbKindBtn);
    card.append(kindRow);

    // 第 1 行：来源选择器 + 读取本地 JSON + 一键撤销
    const srcRow = el('div', 'stm-stitch-source-row');
    srcRow.append(
      el(
        'span',
        'stm-cell-label stm-stitch-src-label',
        source.isWorldbook ? '来源世界书' : '来源 / 对比',
      ),
    );

    const srcOptions = [];
    let currentSrcVal = '';
    let currentSrcDisplay = '';
    if (source.isWorldbook) {
      for (const wbName of source.worldNames) {
        const val = `wb:${wbName}`;
        srcOptions.push({ value: val, label: wbName, selectedDisplayText: wbName });
        if (source.kind === 'worldbook' && source.name === wbName) {
          currentSrcVal = val;
          currentSrcDisplay = wbName;
        }
      }
      if (stitchLocalWorldbook?.bookData) {
        const label = `[本地世界书] ${stitchLocalWorldbook.name}`;
        srcOptions.push({ value: '__local_wb__', label, selectedDisplayText: label, badge: '本地' });
        if (source.kind === 'local_wb') {
          currentSrcVal = '__local_wb__';
          currentSrcDisplay = label;
        }
      }
    } else {
      for (const name of source.otherPresets) {
        const val = `lib:${name}`;
        srcOptions.push({ value: val, label: name, selectedDisplayText: name });
        if (source.kind === 'library' && source.name === name) {
          currentSrcVal = val;
          currentSrcDisplay = name;
        }
      }
      if (stitchLocalPreset?.preset) {
        const label = `[本地文件] ${stitchLocalPreset.name}`;
        srcOptions.push({ value: '__local__', label, selectedDisplayText: label, badge: '本地' });
        if (source.kind === 'local') {
          currentSrcVal = '__local__';
          currentSrcDisplay = label;
        }
      }
    }

    const srcPicker = createSearchablePicker({
      doc,
      value: currentSrcVal,
      options: srcOptions,
      displayText:
        currentSrcDisplay ||
        (source.isWorldbook
          ? '（暂无已存世界书，可点右侧选本地 JSON）'
          : '（暂无其他预设，可点右侧选本地 JSON）'),
      placeholder: source.isWorldbook
        ? `搜索来源世界书（共 ${srcOptions.length} 本）…`
        : `搜索来源预设（共 ${srcOptions.length} 套）…`,
      emptyText: source.isWorldbook ? '没有匹配的世界书' : '没有匹配的预设',
      ariaLabel: source.isWorldbook ? '选择来源世界书' : '选择来源预设',
      wrapperClassName: 'stm-stitch-source-picker',
      triggerClassName: 'stm-api-input stm-compact-input stm-stitch-source-select',
      disabled: srcOptions.length === 0,
      onInteract: () => {
        lastControlInteractAt = Date.now();
      },
      onSelect: val => {
        stitchSelectedIds.clear();
        stitchPreviewId = '';
        diffExpandedKey = '';
        stitchWorldbookError = '';
        if (!stitchGroupNameDirty) {
          stitchGroupNameDraft = '';
        }
        if (val === '__local__' && stitchLocalPreset?.preset) {
          stitchSourceType = 'local';
        } else if (val === '__local_wb__' && stitchLocalWorldbook?.bookData) {
          stitchSourceType = 'local_wb';
        } else if (val.startsWith('wb:')) {
          stitchSourceType = 'worldbook';
          stitchSourceWorldbookName = val.slice(3);
        } else if (val.startsWith('lib:')) {
          stitchSourceType = 'library';
          stitchSourcePresetName = val.slice(4);
        }
        renderStitchPanelOnly();
      },
    });
    srcRow.append(srcPicker.root);

    const localBtn = el('button', 'stm-preset-mini-btn stm-stitch-local-btn');
    localBtn.type = 'button';
    localBtn.title = '直接读取电脑/手机里的预设或世界书 JSON（自动识别格式），不导入酒馆库';
    localBtn.append(createIconNode(doc, 'upload', 'stm-inline-svg'), el('span', '', '本地 JSON'));
    localBtn.addEventListener('click', () => {
      if (!stitchFileInputEl) return;
      stitchFileInputEl.value = '';
      stitchFileInputEl.click();
    });
    srcRow.append(localBtn);

    if (stitchUndoSnapshot && stitchUndoSnapshot.presetName === activePresetName) {
      const undoBtn = el(
        'button',
        'stm-preset-mini-btn stm-stitch-undo-btn',
        stitchUndoBusy ? '撤销中…' : '撤销上次操作',
      );
      undoBtn.type = 'button';
      undoBtn.disabled = stitchUndoBusy;
      undoBtn.title = '一键恢复执行上次缝合或对比同步前的当前预设状态';
      undoBtn.addEventListener('click', async () => {
        if (!stitchUndoSnapshot || stitchUndoBusy) return;
        stitchUndoBusy = true;
        renderStitchPanelOnly();
        try {
          await flushPendingPersistIfAny();
          const res = await applyPresetSnapshotToHost(stitchUndoSnapshot, {
            getContext,
            persistToFile: true,
            doc,
          });
          if (res?.ok) {
            const restoredName = stitchUndoSnapshot.presetName || activePresetName;
            stitchUndoSnapshot = null;
            toastMessage(`已撤销并还原「${restoredName}」`, 'success');
            renderPromptListOnly();
            onPresetChanged?.();
          } else {
            toastMessage('撤销失败，当前预设快照不可用', 'warning');
          }
        } finally {
          stitchUndoBusy = false;
          renderStitchPanelOnly();
        }
      });
      srcRow.append(undoBtn);
    }

    card.append(srcRow);

    // 若来源尚在加载或为空，展示友好提示
    if (source.isWorldbook) {
      if (!oai) {
        card.append(el('div', 'stm-preset-empty is-compact', '当前尚未激活可用预设。'));
        wrap.append(card);
        return;
      }
      if (source.kind === 'worldbook' && stitchWorldbookLoadingName && !source.bookData) {
        card.append(
          el('div', 'stm-preset-empty is-compact', `正在读取世界书「${source.name}」的条目…`),
        );
        wrap.append(card);
        return;
      }
      if (!source.bookData) {
        card.append(
          el(
            'div',
            'stm-preset-empty is-compact',
            stitchWorldbookError ||
              (source.worldNames.length === 0
                ? '当前酒馆还没有世界书。点击右上角「本地 JSON」可直接读取本地世界书文件挑条缝进当前预设。'
                : '未能读取所选世界书内容，请切换其他世界书或点右上角「本地 JSON」。'),
          ),
        );
        wrap.append(card);
        return;
      }
    } else if (!source.presetObj || !oai) {
      card.append(
        el(
          'div',
          'stm-preset-empty is-compact',
          source.otherPresets.length === 0
            ? '当前预设库只有 1 套预设。点击右上角「本地 JSON」或切到上方「来自世界书」即可直接挑条缝合。'
            : '未能读取所选来源预设的内容，请尝试重新选择或改选本地 JSON 文件。',
        ),
      );
      wrap.append(card);
      return;
    }

    const sourceData = source.isWorldbook
      ? readWorldbookEntriesForStitch(source.bookData, { depthMode: stitchWbDepthMode })
      : readPresetEntriesForStitch(source.presetObj, { isLiveHost: false });
    const diffRes = source.isWorldbook
      ? null
      : diffPresets(oai, source.presetObj, { currentIsLiveHost: true });
    if (source.isWorldbook) {
      stitchSubTab = 'stitch';
    }

    // 第 2 行：功能页签（预设来源展示「挑条缝合 / 新旧对比」；世界书来源直达「从世界书挑条缝入」）
    const tabRow = el('div', 'stm-stitch-tab-row');
    const stitchTabBtn = el(
      'button',
      `stm-mini-pill stm-stitch-tab-btn${stitchSubTab === 'stitch' ? ' is-active' : ''}`,
      source.isWorldbook
        ? `世界书挑条缝入 (${sourceData.entries.length})`
        : `挑条缝合 (${sourceData.entries.filter(e => !e.isMarker).length})`,
    );
    stitchTabBtn.type = 'button';
    stitchTabBtn.dataset.stitchTab = 'stitch';
    stitchTabBtn.addEventListener('click', () => {
      if (stitchSubTab === 'stitch') return;
      stitchSubTab = 'stitch';
      renderStitchPanelOnly();
    });
    tabRow.append(stitchTabBtn);

    if (!source.isWorldbook && diffRes) {
      const diffTabBtn = el(
        'button',
        `stm-mini-pill stm-stitch-tab-btn${stitchSubTab === 'diff' ? ' is-active' : ''}`,
        diffRes.changedCount > 0 ? `新旧对比 (${diffRes.changedCount} 处差异)` : '新旧对比 (完全一致)',
      );
      diffTabBtn.type = 'button';
      diffTabBtn.dataset.stitchTab = 'diff';
      diffTabBtn.addEventListener('click', () => {
        if (stitchSubTab === 'diff') return;
        stitchSubTab = 'diff';
        renderStitchPanelOnly();
      });
      tabRow.append(diffTabBtn);
    } else if (source.isWorldbook) {
      tabRow.append(
        el(
          'span',
          'stm-preset-batch-hint',
          '勾选条目即可直接转成预设提示词缝入，支持分组与一键撤销',
        ),
      );
    }
    card.append(tabRow);

    if (stitchSubTab === 'stitch') {
      const stitchableEntries = sourceData.entries.filter(e => !e.isMarker);
      const validSrcIds = new Set(stitchableEntries.map(e => e.identifier));
      for (const sid of Array.from(stitchSelectedIds)) {
        if (!validSrcIds.has(sid)) stitchSelectedIds.delete(sid);
      }

      const toolsBar = el('div', 'stm-stitch-tools-bar');
      const sBox = el('div', 'stm-model-search-box stm-flex-grow');
      sBox.append(createIconNode(doc, 'search', 'stm-model-search-icon'));
      const sInput = el('input', 'stm-api-input stm-model-combo-input stm-compact-input');
      sInput.type = 'text';
      sInput.placeholder = `在「${source.name}」中搜索要缝入的条目…`;
      sInput.value = stitchQuery;
      sBox.append(sInput);

      const onlyOnBtn = el(
        'button',
        `stm-mini-pill stm-stitch-only-enabled-btn${stitchOnlyEnabled ? ' is-active' : ''}`,
        '仅看已开',
      );
      onlyOnBtn.type = 'button';
      onlyOnBtn.addEventListener('click', () => {
        stitchOnlyEnabled = !stitchOnlyEnabled;
        renderStitchPanelOnly();
      });

      toolsBar.append(sBox, onlyOnBtn);
      card.append(toolsBar);

      const selBar = el('div', 'stm-stitch-sel-bar');
      const listHost = el('div', 'stm-stitch-list');
      const footerHost = el('div', 'stm-stitch-footer');

      let stitchApplyBtnEl = null;

      const getFilteredStitchEntries = () => {
        const q = String(stitchQuery || '').trim().toLowerCase();
        return stitchableEntries.filter(entry => {
          if (stitchOnlyEnabled && !entry.enabled) return false;
          if (!q) return true;
          return (
            entry.name.toLowerCase().includes(q) ||
            entry.content.toLowerCase().includes(q) ||
            entry.groupName.toLowerCase().includes(q) ||
            (Array.isArray(entry.wbKeys) && entry.wbKeys.some(k => k.toLowerCase().includes(q)))
          );
        });
      };

      const renderStitchSelBarAndApplyState = filtered => {
        selBar.replaceChildren();
        const allFilteredChecked =
          filtered.length > 0 && filtered.every(e => stitchSelectedIds.has(e.identifier));
        if (filtered.length > 0) {
          const selAllBtn = el(
            'button',
            'stm-preset-mini-btn stm-stitch-select-all-btn',
            allFilteredChecked
              ? `取消全选当前 (${filtered.length})`
              : `全选当前 (${filtered.length})`,
          );
          selAllBtn.type = 'button';
          selAllBtn.addEventListener('click', evt => {
            evt.stopPropagation();
            if (allFilteredChecked) {
              for (const e of filtered) stitchSelectedIds.delete(e.identifier);
            } else {
              for (const e of filtered) stitchSelectedIds.add(e.identifier);
            }
            syncStitchSelectionInPlace(filtered);
          });
          selBar.append(selAllBtn);
        }

        const selCount = stitchSelectedIds.size;
        if (selCount > 0) {
          selBar.append(el('span', 'stm-preset-batch-count', `已选 ${selCount} 条`));
          const clearSelBtn = el('button', 'stm-ghost-link', '清空');
          clearSelBtn.type = 'button';
          clearSelBtn.addEventListener('click', evt => {
            evt.stopPropagation();
            stitchSelectedIds.clear();
            syncStitchSelectionInPlace(filtered);
          });
          selBar.append(clearSelBtn);
        } else {
          selBar.append(el('span', 'stm-preset-batch-hint', '勾选要借用的条目，点「预览」可先核对正文'));
        }

        if (stitchApplyBtnEl) {
          stitchApplyBtnEl.textContent =
            selCount > 0 ? `缝入当前预设 (${selCount} 条)` : '请先勾选条目';
          stitchApplyBtnEl.disabled = selCount === 0;
        }
      };

      const syncStitchSelectionInPlace = filtered => {
        const rows = listHost.children ? [...listHost.children] : [];
        for (const rowWrap of rows) {
          const id = rowWrap?.dataset?.stitchEntryId;
          if (!id) continue;
          const isChecked = stitchSelectedIds.has(id);
          rowWrap.classList?.toggle?.('is-selected', isChecked);
          const chk = rowWrap.querySelector?.('.stm-preset-batch-check');
          if (chk) {
            chk.classList?.toggle?.('is-checked', isChecked);
            chk.setAttribute?.('aria-pressed', String(isChecked));
            chk.innerHTML = isChecked ? svgMarkup('check') : '';
          }
        }
        renderStitchSelBarAndApplyState(filtered);
      };

      const renderStitchFooter = () => {
        const prevBodyScroll = bodyEl?.scrollTop || 0;
        footerHost.replaceChildren();
        const selCount = stitchSelectedIds.size;

        const optRow1 = el('div', 'stm-stitch-opt-row');
        const placeSelect = el('select', 'stm-api-input stm-compact-input stm-stitch-opt-select');
        for (const [val, text] of [
          ['end', '插入位置：追加到末尾'],
          ['start', '插入位置：插到顶部'],
          ['after', '插入位置：插到指定条目后'],
        ]) {
          const opt = el('option', '', text);
          opt.value = val;
          opt.selected = stitchPlacement === val;
          placeSelect.append(opt);
        }
        placeSelect.addEventListener('change', () => {
          lastControlInteractAt = Date.now();
          stitchPlacement = placeSelect.value;
          renderStitchFooter();
        });
        optRow1.append(placeSelect);

        if (stitchPlacement === 'after') {
          const curEntries = readOrderedPromptEntries(oai).entries;
          if (!curEntries.some(e => e.identifier === stitchAfterId)) {
            stitchAfterId = curEntries[curEntries.length - 1]?.identifier || '';
          }
          const selectedAfterEntry = curEntries.find(e => e.identifier === stitchAfterId) || null;
          const anchorOptions = curEntries.map((ce, idx) => ({
            value: ce.identifier,
            label: ce.name || ce.identifier,
            prefix: `#${idx + 1}`,
            dotTone: ce.enabled ? 'on' : 'off',
            badge: ce.isMarker ? '系统占位' : '',
            selectedDisplayText: `插在「${ce.name || ce.identifier}」后`,
            searchText: `${idx + 1} ${ce.identifier || ''}`,
          }));
          const afterPicker = createSearchablePicker({
            doc,
            value: stitchAfterId,
            options: anchorOptions,
            displayText: selectedAfterEntry
              ? `插在「${selectedAfterEntry.name || selectedAfterEntry.identifier}」后`
              : '选择插入到哪一条之后…',
            placeholder: `搜索当前预设 ${curEntries.length} 条条目（支持序号或名称）…`,
            emptyText: '没有匹配的预设条目',
            ariaLabel: '选择插入位置锚点条目',
            wrapperClassName: 'stm-stitch-anchor-picker',
            triggerClassName: 'stm-api-input stm-compact-input stm-stitch-anchor-trigger',
            onInteract: () => {
              lastControlInteractAt = Date.now();
            },
            onSelect: nextId => {
              stitchAfterId = nextId;
            },
          });
          optRow1.append(afterPicker.root);
        }

        const enableSelect = el('select', 'stm-api-input stm-compact-input stm-stitch-opt-select');
        for (const [val, text] of [
          ['keep', '开关：保持来源原状'],
          ['enable', '开关：缝入后全部开启'],
          ['disable', '开关：缝入后先停用'],
        ]) {
          const opt = el('option', '', text);
          opt.value = val;
          opt.selected = stitchEnableMode === val;
          enableSelect.append(opt);
        }
        enableSelect.addEventListener('change', () => {
          lastControlInteractAt = Date.now();
          stitchEnableMode = enableSelect.value;
        });
        optRow1.append(enableSelect);

        if (source.isWorldbook) {
          const depthSelect = el('select', 'stm-api-input stm-compact-input stm-stitch-opt-select');
          for (const [val, text] of [
            ['preserve', '注入：保留原 @D 深度'],
            ['relative', '注入：全部按预设顺序'],
          ]) {
            const opt = el('option', '', text);
            opt.value = val;
            opt.selected = stitchWbDepthMode === val;
            depthSelect.append(opt);
          }
          depthSelect.addEventListener('change', () => {
            lastControlInteractAt = Date.now();
            stitchWbDepthMode = depthSelect.value;
            renderStitchPanelOnly();
          });
          optRow1.append(depthSelect);
        }

        const optRow2 = el('div', 'stm-stitch-opt-row is-group-row');
        const grpLabel = el('label', 'stm-stitch-group-check-label');
        const grpChk = el('input');
        grpChk.type = 'checkbox';
        grpChk.checked = stitchCreateGroup;
        grpChk.addEventListener('change', () => {
          lastControlInteractAt = Date.now();
          stitchCreateGroup = grpChk.checked;
          renderStitchFooter();
        });
        grpLabel.append(grpChk, el('span', '', '自动归入新分组'));
        optRow2.append(grpLabel);

        const defaultGroupLabel = `${source.isWorldbook ? '世界书' : '缝合'} · ${source.name}`.slice(0, 48);
        if (stitchCreateGroup) {
          const grpInput = el('input', 'stm-api-input stm-compact-input stm-stitch-group-input');
          grpInput.type = 'text';
          grpInput.placeholder = defaultGroupLabel;
          grpInput.value = stitchGroupNameDirty ? stitchGroupNameDraft : defaultGroupLabel;
          grpInput.addEventListener('input', () => {
            stitchGroupNameDirty = true;
            stitchGroupNameDraft = grpInput.value;
          });
          optRow2.append(grpInput);
        }

        const applyBtn = el(
          'button',
          'stm-cw-primary-btn stm-stitch-apply-btn',
          selCount > 0 ? `缝入当前预设 (${selCount} 条)` : '请先勾选条目',
        );
        applyBtn.type = 'button';
        applyBtn.disabled = selCount === 0;
        applyBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          lastControlInteractAt = Date.now();
          const picked = stitchableEntries.filter(e => stitchSelectedIds.has(e.identifier));
          executeStitchEntries(picked, { clearSelection: true });
        });
        stitchApplyBtnEl = applyBtn;
        optRow2.append(applyBtn);

        footerHost.append(optRow1, optRow2);
        if (bodyEl) bodyEl.scrollTop = prevBodyScroll;
      };

      const executeStitchEntries = (
        picked,
        { clearSelection = true, singleEntryTitle = '', preserveListScroll = false } = {},
      ) => {
        if (!Array.isArray(picked) || picked.length === 0) return false;
        const prevListScroll = preserveListScroll ? listHost.scrollTop || 0 : 0;
        const defaultGroupLabel = `${source.isWorldbook ? '世界书' : '缝合'} · ${source.name}`.slice(0, 48);
        const snap = captureCurrentPresetSnapshot({ getContext });
        const targetGroupName = stitchCreateGroup
          ? String(
              (stitchGroupNameDirty ? stitchGroupNameDraft : defaultGroupLabel) || defaultGroupLabel,
            ).trim()
          : '';

        const activeFallbackPreset = activePresetName
          ? readStoredPresetByName(activePresetName, { pm: hostState.presetManager })
          : null;
        const res = source.isWorldbook
          ? stitchWorldbookEntriesIntoCurrent(oai, picked, {
              placement: stitchPlacement,
              afterIdentifier: stitchPlacement === 'after' ? stitchAfterId : '',
              enableMode: stitchEnableMode,
              depthMode: stitchWbDepthMode,
              createGroup: stitchCreateGroup,
              groupName: targetGroupName,
              fallbackPreset: activeFallbackPreset,
            })
          : stitchPromptEntriesIntoCurrent(oai, picked, {
              placement: stitchPlacement,
              afterIdentifier: stitchPlacement === 'after' ? stitchAfterId : '',
              enableMode: stitchEnableMode,
              createGroup: stitchCreateGroup,
              groupName: targetGroupName,
              fallbackPreset: activeFallbackPreset,
            });

        if (res.ok) {
          const hadUndoBefore = Boolean(stitchUndoSnapshot);
          if (snap?.payload) {
            stitchUndoSnapshot = snap;
          }
          if (clearSelection) {
            stitchSelectedIds.clear();
          }
          promptFilterMode = 'all';
          promptSearchQuery = '';
          void syncHostPromptManagerAndSettings({
            getContext,
            immediateRender: true,
            structuralChange: true,
          });
          scheduleAutoPersist();
          schedulePostGroupMutationGuardCheck();
          const placeLabel =
            stitchPlacement === 'start'
              ? '预设顶部'
              : stitchPlacement === 'after'
                ? '指定位置后'
                : '预设末尾';
          if (singleEntryTitle) {
            toastMessage(
              res.group
                ? `已将「${singleEntryTitle}」缝入${placeLabel}，并归入分组「${res.group.name}」`
                : `已将「${singleEntryTitle}」缝入${placeLabel}`,
              'success',
            );
          } else {
            toastMessage(
              res.group
                ? `已将 ${res.insertedCount} 条提示词缝入当前预设，并归入新建分组「${res.group.name}」`
                : res.inheritedGroup
                  ? `已将 ${res.insertedCount} 条提示词缝入原分组「${res.inheritedGroup.name}」`
                  : `已将 ${res.insertedCount} 条提示词缝入当前预设`,
              'success',
            );
          }
          renderPromptListOnly();
          if (preserveListScroll && hadUndoBefore) {
            renderStitchEntriesBody({ rebuildFooter: false });
            listHost.scrollTop = prevListScroll;
          } else {
            renderStitchPanelOnly();
            if (preserveListScroll) {
              const refreshedList = bodyEl?.querySelector?.('.stm-stitch-list');
              if (refreshedList) refreshedList.scrollTop = prevListScroll;
            }
          }
          return true;
        }
        toastMessage('没有可缝入的自定义条目', 'warning');
        return false;
      };

      const renderStitchEntriesBody = ({ rebuildFooter = false } = {}) => {
        const prevListScroll = listHost.scrollTop || 0;
        const prevBodyScroll = bodyEl?.scrollTop || 0;
        const filtered = getFilteredStitchEntries();

        if (rebuildFooter || !stitchApplyBtnEl) {
          renderStitchFooter();
        }
        renderStitchSelBarAndApplyState(filtered);

        // 条目清单（勾选条目时采用原地更新，避免拆建 listHost/footerHost 导致 iOS 滚回顶部或误关面板）
        listHost.replaceChildren();
        if (filtered.length === 0) {
          listHost.append(
            el('div', 'stm-preset-empty is-compact', '没有匹配的来源条目，试试清空搜索词或关闭「仅看已开」'),
          );
        } else {
          for (const entry of filtered) {
            const isChecked = stitchSelectedIds.has(entry.identifier);
            const isPreviewOpen = stitchPreviewId === entry.identifier;
            const rowWrap = el(
              'div',
              `stm-stitch-item${isChecked ? ' is-selected' : ''}${entry.enabled ? '' : ' is-disabled'}`,
            );
            rowWrap.dataset.stitchEntryId = entry.identifier;

            const rowMain = el('div', 'stm-stitch-item-head');
            const chk = el('button', `stm-preset-batch-check${isChecked ? ' is-checked' : ''}`);
            chk.type = 'button';
            chk.setAttribute('aria-pressed', String(isChecked));
            if (isChecked) chk.innerHTML = svgMarkup('check');

            const togglePick = evt => {
              evt?.stopPropagation?.();
              lastControlInteractAt = Date.now();
              if (stitchSelectedIds.has(entry.identifier)) {
                stitchSelectedIds.delete(entry.identifier);
              } else {
                stitchSelectedIds.add(entry.identifier);
              }
              syncStitchSelectionInPlace(filtered);
            };
            chk.addEventListener('click', togglePick);

            const infoBtn = el('button', 'stm-stitch-item-info');
            infoBtn.type = 'button';
            infoBtn.addEventListener('click', togglePick);

            const statusDot = el(
              'span',
              `stm-stitch-state-dot ${entry.enabled ? 'is-on' : 'is-off'}`,
            );
            statusDot.title = entry.enabled ? '来源预设中为开启状态' : '来源预设中为停用状态';

            const nameSpan = el('span', 'stm-stitch-item-title', entry.name);
            infoBtn.append(statusDot, nameSpan);
            if (entry.groupName) {
              infoBtn.append(el('span', 'stm-preset-badge is-subtle', entry.groupName));
            }
            if (entry.isWorldbookEntry) {
              const triggerText = entry.wbConstant
                ? '蓝灯常驻'
                : entry.wbKeys?.length
                  ? `绿灯 · ${entry.wbKeys[0].slice(0, 12)}`
                  : '绿灯关键词';
              infoBtn.append(
                el(
                  'span',
                  `stm-preset-badge is-subtle${entry.wbConstant ? ' is-wb-blue' : ' is-wb-green'}`,
                  triggerText,
                ),
              );
            }
            infoBtn.append(
              el(
                'span',
                'stm-preset-badge is-subtle',
                entry.injectionPosition === 1
                  ? `${entry.roleBadge} · @D${entry.injectionDepth}`
                  : entry.roleBadge,
              ),
            );

            const quickAddBtn = el('button', 'stm-preset-mini-btn stm-stitch-quick-add-btn', '+ 缝入');
            quickAddBtn.type = 'button';
            quickAddBtn.title = '一键直接把这一条复制到当前预设（默认追加到末尾，也可在下方改插入位置）';
            quickAddBtn.addEventListener('click', evt => {
              evt.stopPropagation();
              lastControlInteractAt = Date.now();
              executeStitchEntries([entry], {
                clearSelection: false,
                singleEntryTitle: entry.name,
                preserveListScroll: true,
              });
            });

            const previewBtn = el(
              'button',
              `stm-ghost-link stm-stitch-preview-btn${isPreviewOpen ? ' is-active' : ''}`,
              isPreviewOpen ? '收起' : '预览',
            );
            previewBtn.type = 'button';
            previewBtn.addEventListener('click', evt => {
              evt.stopPropagation();
              lastControlInteractAt = Date.now();
              stitchPreviewId = isPreviewOpen ? '' : entry.identifier;
              renderStitchEntriesBody({ rebuildFooter: false });
            });

            rowMain.append(chk, infoBtn, quickAddBtn, previewBtn);
            rowWrap.append(rowMain);

            if (isPreviewOpen) {
              const pre = el(
                'pre',
                'stm-stitch-preview',
                entry.content.trim() ? entry.content : '（该条目正文为空）',
              );
              rowWrap.append(pre);
            }

            listHost.append(rowWrap);
          }
        }

        listHost.scrollTop = prevListScroll;
        if (bodyEl) bodyEl.scrollTop = prevBodyScroll;
      };

      sInput.addEventListener('input', () => {
        stitchQuery = sInput.value;
        renderStitchEntriesBody({ rebuildFooter: false });
      });

      card.append(selBar, listHost, footerHost);
      renderStitchEntriesBody({ rebuildFooter: true });
    } else {
      // 页签 2：新旧对比
      if (diffRes.paramDiffs.length > 0) {
        const paramBar = el('div', 'stm-diff-params-bar');
        paramBar.append(el('span', 'stm-diff-params-title', '生成参数差异：'));
        for (const pd of diffRes.paramDiffs) {
          paramBar.append(
            el(
              'span',
              'stm-preset-badge is-subtle stm-diff-param-chip',
              `${pd.label} ${pd.currentDisplay} → ${pd.targetDisplay}`,
            ),
          );
        }
        card.append(paramBar);
      }

      const diffFilterRow = el('div', 'stm-stitch-sel-bar stm-diff-filter-row');
      const filterSpecs = [
        ['changed', `全部差异 (${diffRes.changedCount})`],
        ['modified', `已改 (${diffRes.counts.modified})`],
        ['added', `新增 (${diffRes.counts.added})`],
        ['removed', `移除 (${diffRes.counts.removed})`],
        ['unchanged', `未变 (${diffRes.counts.unchanged})`],
      ];
      for (const [fid, label] of filterSpecs) {
        const fPill = el(
          'button',
          `stm-mini-pill stm-diff-filter-pill${diffStatusFilter === fid ? ' is-active' : ''}`,
          label,
        );
        fPill.type = 'button';
        fPill.dataset.diffFilter = fid;
        fPill.addEventListener('click', () => {
          diffStatusFilter = fid;
          renderStitchPanelOnly();
        });
        diffFilterRow.append(fPill);
      }
      card.append(diffFilterRow);

      const diffList = el('div', 'stm-stitch-list stm-diff-list');
      const visibleDiffItems = diffRes.items.filter(item => {
        if (diffStatusFilter === 'changed') return item.status !== 'unchanged';
        return item.status === diffStatusFilter;
      });

      if (visibleDiffItems.length === 0) {
        diffList.append(
          el(
            'div',
            'stm-preset-empty is-compact',
            diffStatusFilter === 'changed'
              ? `当前预设与「${source.name}」的提示词条目完全一致，无差异`
              : '该分类下暂无条目',
          ),
        );
      } else {
        const statusLabelMap = {
          modified: '已改',
          added: '新增',
          removed: '移除',
          unchanged: '未变',
        };
        for (const item of visibleDiffItems) {
          const isExp = diffExpandedKey === item.key;
          const row = el(
            'div',
            `stm-diff-item is-${item.status}${isExp ? ' is-expanded' : ''}`,
          );
          row.dataset.diffKey = item.key;

          const head = el('button', 'stm-diff-item-head');
          head.type = 'button';
          head.append(
            el('span', `stm-diff-tag is-${item.status}`, statusLabelMap[item.status] || item.status),
            el('span', 'stm-stitch-item-title', item.title),
          );
          if (item.matchedBy === 'name') {
            head.append(el('span', 'stm-preset-badge is-subtle', '同名对齐'));
          }
          for (const ch of item.changes.slice(0, 3)) {
            head.append(el('span', 'stm-preset-badge is-subtle', ch));
          }
          head.append(el('span', 'stm-diff-caret', isExp ? '▴' : '▾'));
          head.addEventListener('click', () => {
            diffExpandedKey = isExp ? '' : item.key;
            renderStitchPanelOnly();
          });
          row.append(head);

          if (isExp) {
            const detail = el('div', 'stm-diff-detail');

            if (item.status === 'modified') {
              const metaChanges = [];
              if (item.enabledChanged) {
                metaChanges.push(
                  `开关：${item.current.enabled ? '开启' : '停用'} → ${item.target.enabled ? '开启' : '停用'}`,
                );
              }
              if (item.current.role !== item.target.role) {
                metaChanges.push(`角色：${item.current.role} → ${item.target.role}`);
              }
              if (item.current.name !== item.target.name) {
                metaChanges.push(`标题：「${item.current.name}」→「${item.target.name}」`);
              }
              if (metaChanges.length > 0) {
                detail.append(el('div', 'stm-diff-meta-line', metaChanges.join(' · ')));
              }

              if (item.contentChanged) {
                const lines = computeLineDiff(item.current.content, item.target.content);
                const codeBox = el('div', 'stm-diff-code');
                for (const ln of lines) {
                  const prefix =
                    ln.type === 'add' ? '+ ' : ln.type === 'del' ? '- ' : ln.type === 'same' ? '  ' : '';
                  codeBox.append(el('div', `stm-diff-line is-${ln.type}`, `${prefix}${ln.text}`));
                }
                detail.append(codeBox);
              }
            } else if (item.status === 'added') {
              detail.append(
                el(
                  'pre',
                  'stm-stitch-preview',
                  item.target?.content?.trim() ? item.target.content : '（该条目正文为空）',
                ),
              );
            } else {
              detail.append(
                el(
                  'pre',
                  'stm-stitch-preview',
                  item.current?.content?.trim() ? item.current.content : '（该条目正文为空）',
                ),
              );
            }

            // 单条快捷同步按钮
            const canApplyAdded = item.status === 'added' && !item.target?.isMarker;
            const canApplyModified = item.status === 'modified';
            const canApplyRemoved = item.status === 'removed' && Boolean(item.current?.canDelete);

            if (canApplyAdded || canApplyModified || canApplyRemoved) {
              const actionRow = el('div', 'stm-diff-actions');
              const btnText = canApplyAdded
                ? '移入当前预设'
                : canApplyModified
                  ? '采用对比版'
                  : '从当前移除';
              const applyDiffBtn = el(
                'button',
                `stm-preset-mini-btn stm-diff-apply-btn${canApplyRemoved ? ' is-danger' : ''}`,
                btnText,
              );
              applyDiffBtn.type = 'button';
              applyDiffBtn.addEventListener('click', () => {
                const snap = captureCurrentPresetSnapshot({ getContext });
                const res = applyDiffItemToCurrent(oai, item);
                if (res.ok) {
                  if (snap?.payload) {
                    stitchUndoSnapshot = snap;
                  }
                  void syncHostPromptManagerAndSettings({
                    getContext,
                    changedPromptId: res.identifier || undefined,
                    immediateRender: true,
                    structuralChange: res.action !== 'updated',
                  });
                  scheduleAutoPersist();
                  toastMessage(
                    res.action === 'added'
                      ? `已将「${item.title}」移入当前预设`
                      : res.action === 'updated'
                        ? `已将「${item.title}」更新为对比预设版本`
                        : `已从当前预设移除「${item.title}」`,
                    'success',
                  );
                  renderPromptListOnly();
                  renderStitchPanelOnly();
                } else {
                  toastMessage('该系统内置条目受保护，无法直接执行此操作', 'warning');
                }
              });
              actionRow.append(applyDiffBtn);
              detail.append(actionRow);
            }

            row.append(detail);
          }

          diffList.append(row);
        }
      }

      card.append(diffList);
    }

    wrap.append(card);
  }

  // ===========================================================================
  // 完整主视图渲染
  // ===========================================================================
  function renderBody() {
    const doc = globalThis.document;
    if (!doc || !bodyEl) return;
    bodyEl.replaceChildren();

    liveRefs = {
      saveBadgeEl: null,
      paramSummaryEl: null,
      presetListWrap: null,
      bindCharListWrap: null,
      promptCountSpan: null,
      promptStatsSpan: null,
      promptGroupBtn: null,
      promptUndoPillEl: null,
      promptUndoLabelEl: null,
      promptRevertBtnEl: null,
      promptListWrap: null,
      stitchPanelWrap: null,
    };

    const ctx = getContext?.();
    const hostState = getHostPresetState({ getContext, doc });
    const ps = store.get().presetStudio;
    const activePreset = hostState.activePreset;
    if (lastRenderedActivePreset && activePreset && activePreset !== lastRenderedActivePreset) {
      promptSearchQuery = '';
      confirmDeletePromptId = '';
      expandedPromptId = '';
      promptSelectedIds.clear();
      promptOpenSnapshot = null;
    }
    lastRenderedActivePreset = activePreset;

    const part = partitionPresetsByArchive(hostState.presetNames, ps, {
      activePresetName: activePreset,
      query: presetSearchQuery,
    });

    // =========================================================================
    // 上半区（综合预设库）：单行工具栏（自动存盘移至右端）+ 角色绑定轻提示 + 预设列表
    // =========================================================================
    const secVault = el('section', 'stm-dock-section stm-preset-vault-zone');

    const topHead = el('div', 'stm-preset-topbar-compact');
    const fileActions = el('div', 'stm-api-head-links');

    const undoCount = assistantPanel.getUndoCount();
    const astToggleBtn = el(
      'button',
      `stm-assistant-toggle-btn${assistantOpen ? ' is-active' : ''}`,
    );
    astToggleBtn.type = 'button';
    astToggleBtn.setAttribute('aria-expanded', String(assistantOpen));
    astToggleBtn.title = assistantOpen
      ? '收起伴侣预设助手'
      : '展开伴侣预设助手（防抢话、冲突排查、文风润色、一键预览与多步撤回）';
    const hasPendingPlan = assistantPanel.hasPendingPlan();
    const astMsgCount = assistantPanel.getMessageCount();
    const astBtnText =
      !assistantOpen && hasPendingPlan
        ? '伴侣助手 · 待应用'
        : !assistantOpen && undoCount > 0
          ? `伴侣助手 (${undoCount})`
          : !assistantOpen && astMsgCount > 0
            ? '伴侣助手 · 有记录'
            : '伴侣助手';
    astToggleBtn.append(
      createIconNode(doc, 'spark', 'stm-inline-svg'),
      el('span', '', astBtnText),
    );
    astToggleBtn.addEventListener('click', () => {
      assistantOpen = !assistantOpen;
      renderBodyPreservingVaultScroll();
      if (assistantOpen) {
        assistantPanel.focusInput();
      }
    });

    const importBtn = el('button', 'stm-ghost-link');
    importBtn.type = 'button';
    importBtn.title = '支持单选或多选批量导入 .json 对话预设（自动剥离外部反代与密码防污染）';
    importBtn.append(createIconNode(doc, 'download', 'stm-inline-svg'), el('span', '', '导入'));
    importBtn.addEventListener('click', () => {
      if (fileInputEl) {
        fileInputEl.value = '';
        fileInputEl.click();
      }
    });

    const exportBtn = el('button', 'stm-ghost-link');
    exportBtn.type = 'button';
    exportBtn.title = '将当前预设导出为纯净 .json 文件备份';
    exportBtn.append(createIconNode(doc, 'upload', 'stm-inline-svg'), el('span', '', '导出'));
    exportBtn.addEventListener('click', async () => {
      if (exportingPresetBusy) return;
      exportingPresetBusy = true;
      exportBtn.disabled = true;
      try {
        await new Promise(resolve => setTimeout(resolve, 0));
        const exported = exportPresetToJsonString(activePreset, { getContext });
        if (exported.ok === false) {
          toastMessage(`导出预设失败：未找到「${activePreset}」数据`, 'warning');
          return;
        }
        const saveRes = await triggerJsonDownload(exported.fileName, exported.jsonText);
        if (!saveRes?.cancelled && saveRes?.mode !== 'tauri-fallback') {
          toastMessage(`已导出纯净预设：${exported.fileName}`, 'success');
        }
      } finally {
        exportingPresetBusy = false;
        exportBtn.disabled = false;
      }
    });

    const dupBtn = el('button', 'stm-ghost-link');
    dupBtn.type = 'button';
    dupBtn.title = '将当前预设一键克隆为「· 副本」备份';
    dupBtn.append(createIconNode(doc, 'copy', 'stm-inline-svg'), el('span', '', '另存副本'));
    dupBtn.addEventListener('click', async () => {
      await flushPendingPersistIfAny();
      try {
        const saved = await duplicateHostPreset(activePreset, { getContext, selectDuplicate: true });
        if (saved.ok) {
          updatePresetStudioInStore(
            recordPresetImportedAt(store.get().presetStudio, [saved.name]),
            { silent: true },
          );
          setSaveState('ok', `已另存并切至：${saved.name}`);
          toastMessage(`已创建预设副本：${saved.name}`, 'success');
          onPresetChanged?.();
          renderBody();
        }
      } catch (err) {
        toastMessage(err?.message || '另存副本失败', 'error');
      }
    });

    fileActions.append(astToggleBtn, importBtn, exportBtn, dupBtn);
    if (typeof onOpenContextLens === 'function' && store.get()?.modules?.contextLens !== false) {
      const lensBtn = el('button', 'stm-ghost-link stm-preset-context-lens-btn');
      lensBtn.type = 'button';
      lensBtn.title = '打开 Token 查看器：0 费用发前预检当前上下文构成与前缀缓存健康度';
      lensBtn.append(createIconNode(doc, 'search', 'stm-inline-svg'), el('span', '', 'Token'));
      lensBtn.addEventListener('click', () => {
        onOpenContextLens();
      });
      fileActions.append(lensBtn);
    }

    const rightSaveStatus = el('div', 'stm-preset-save-inline');
    rightSaveStatus.append(
      el('span', `stm-status-dot ${hostState.isGuiPreset ? 'is-warn' : 'is-ok'}`),
    );
    const saveBadge = el('button', `stm-preset-save-badge stm-preset-save-btn is-${saveState.tone}`);
    saveBadge.type = 'button';
    saveBadge.addEventListener('click', () => {
      void manualSaveCurrentPreset();
    });
    liveRefs.saveBadgeEl = saveBadge;
    updateSaveBadgeVisual();
    const closeBtn = el('button', 'stm-dock-close-btn stm-preset-dock-close');
    closeBtn.type = 'button';
    closeBtn.title = '收起面板';
    closeBtn.setAttribute('aria-label', '收起预设馆工作台');
    closeBtn.innerHTML = svgMarkup('close');
    closeBtn.addEventListener('click', () => close());
    rightSaveStatus.append(saveBadge, closeBtn);

    topHead.append(fileActions, rightSaveStatus);
    secVault.append(topHead);

    // 当前角色/群聊快捷绑定轻提示条（支持「本档专属 > 本卡专属 > 全局默认」三级优先级）
    const entityMeta = getCurrentEntityMeta(ctx);
    const entityKey = getEntityBindingKey(ctx);
    const chatKey = getChatBindingKey(ctx);
    if (entityMeta.active && entityKey) {
      const chatBoundPreset = chatKey ? getBoundPresetForChat(ps, chatKey) : '';
      const chatBoundExists = chatBoundPreset ? hostState.presetNames.includes(chatBoundPreset) : false;
      const boundPreset = getBoundPresetForEntity(ps, entityKey);
      const boundExists = boundPreset ? hostState.presetNames.includes(boundPreset) : false;

      const charBar = el('div', 'stm-char-bind-banner is-clean-strip');
      const charInfo = el('div', 'stm-char-bind-left');

      if (entityMeta.thumbUrl) {
        const av = el('img', 'stm-char-bind-avatar');
        av.src = entityMeta.thumbUrl;
        av.alt = '';
        av.decoding = 'async';
        charInfo.append(av);
      }

      const textCol = el('div', 'stm-char-bind-copy');
      textCol.append(el('strong', 'stm-char-bind-name', entityMeta.name));

      let strategyDesc = '';
      if (chatBoundPreset) {
        strategyDesc = chatBoundExists
          ? `本档专属：${chatBoundPreset}`
          : `本档原绑「${chatBoundPreset}」已缺失`;
      } else if (boundPreset) {
        strategyDesc = boundExists
          ? `本卡专属：${boundPreset}`
          : `原绑「${boundPreset}」已缺失`;
      } else if (ps.defaultPreset) {
        strategyDesc = `跟随默认（${ps.defaultPreset}）`;
      } else {
        strategyDesc = '未绑专属预设';
      }
      const descEl = el('span', 'stm-char-bind-desc', strategyDesc);
      descEl.title = '自动切换优先级：本档专属 > 本卡专属 > 全局默认';
      textCol.append(descEl);
      charInfo.append(textCol);

      const charBtns = el('div', 'stm-char-bind-actions');

      // 1) 一档一预设（仅作用于当前具体存档，切同卡其他存档互不干扰）
      if (chatKey) {
        if (chatBoundPreset) {
          if (activePreset && activePreset !== chatBoundPreset) {
            const rebindChatBtn = el('button', 'stm-preset-bind-cta stm-preset-bind-chat-btn');
            rebindChatBtn.type = 'button';
            rebindChatBtn.title = `将当前预设「${activePreset}」改为本存档专属预设（仅影响当前存档，优先级高于本卡绑定）`;
            rebindChatBtn.append(
              createIconNode(doc, 'link', 'stm-inline-svg'),
              el('span', '', '改绑本档'),
            );
            rebindChatBtn.addEventListener('click', () => {
              const nextPs = setBoundPresetForChat(store.get().presetStudio, chatKey, activePreset);
              updatePresetStudioInStore(nextPs, { silent: true });
              onPresetChanged?.();
              toastMessage(`已将「${activePreset}」改为当前存档专属预设`, 'success');
              renderBody();
            });
            charBtns.append(rebindChatBtn);
          }

          const unbindChatBtn = el('button', 'stm-preset-mini-btn stm-preset-unbind-chat-btn');
          unbindChatBtn.type = 'button';
          unbindChatBtn.title = '解除当前存档专属预设，恢复遵循「本卡专属 > 全局默认」';
          unbindChatBtn.append(
            createIconNode(doc, 'unlink', 'stm-inline-svg'),
            el('span', '', '解绑本档'),
          );
          unbindChatBtn.addEventListener('click', () => {
            const nextPs = setBoundPresetForChat(store.get().presetStudio, chatKey, '');
            updatePresetStudioInStore(nextPs, { silent: true });
            const fallbackChar = getBoundPresetForEntity(nextPs, entityKey);
            if (fallbackChar && hostState.presetNames.includes(fallbackChar) && fallbackChar !== activePreset) {
              toastMessage(`已解除本档专属绑定，切回本卡专属「${fallbackChar}」`, 'info');
              void handleSelectPreset(fallbackChar);
              return;
            }
            const fallbackDefault = nextPs.defaultPreset;
            if (!fallbackChar && fallbackDefault && hostState.presetNames.includes(fallbackDefault) && fallbackDefault !== activePreset) {
              toastMessage(`已解除本档专属绑定，切回全局默认「${fallbackDefault}」`, 'info');
              void handleSelectPreset(fallbackDefault);
              return;
            }
            onPresetChanged?.();
            toastMessage('已解除当前存档的专属预设绑定', 'info');
            renderBody();
          });
          charBtns.append(unbindChatBtn);
        } else if (activePreset) {
          const bindChatBtn = el('button', 'stm-preset-mini-btn stm-preset-bind-chat-btn');
          bindChatBtn.type = 'button';
          bindChatBtn.title = `仅将「${activePreset}」绑给当前这一个存档（切到同角色其他存档互不影响，优先级高于本卡绑定）`;
          bindChatBtn.append(
            createIconNode(doc, 'link', 'stm-inline-svg'),
            el('span', '', '绑本档'),
          );
          bindChatBtn.addEventListener('click', () => {
            const nextPs = setBoundPresetForChat(store.get().presetStudio, chatKey, activePreset);
            updatePresetStudioInStore(nextPs, { silent: true });
            onPresetChanged?.();
            toastMessage(`已将「${activePreset}」绑为当前存档专属预设（仅本档生效）`, 'success');
            renderBody();
          });
          charBtns.append(bindChatBtn);
        }
      }

      // 2) 一卡一预设（作用于整个角色/群聊的全部存档）
      if (boundPreset) {
        if (activePreset && activePreset !== boundPreset && !chatBoundPreset) {
          const rebindBtn = el('button', 'stm-preset-bind-cta');
          rebindBtn.type = 'button';
          rebindBtn.title = `将当前预设「${activePreset}」改为 ${entityMeta.name} 的全角色专属预设`;
          rebindBtn.append(
            createIconNode(doc, 'link', 'stm-inline-svg'),
            el('span', '', '改绑本卡'),
          );
          rebindBtn.addEventListener('click', () => {
            const nextPs = setBoundPresetForEntity(store.get().presetStudio, entityKey, activePreset);
            updatePresetStudioInStore(nextPs, { silent: true });
            onPresetChanged?.();
            toastMessage(`已将「${activePreset}」绑定给 ${entityMeta.name}`, 'success');
            renderBody();
          });
          charBtns.append(rebindBtn);
        }

        const unbindBtn = el('button', 'stm-preset-mini-btn');
        unbindBtn.type = 'button';
        unbindBtn.title = `解除 ${entityMeta.name} 的全角色专属预设绑定`;
        unbindBtn.append(
          createIconNode(doc, 'unlink', 'stm-inline-svg'),
          el('span', '', '解绑本卡'),
        );
        unbindBtn.addEventListener('click', () => {
          const nextPs = setBoundPresetForEntity(store.get().presetStudio, entityKey, '');
          updatePresetStudioInStore(nextPs, { silent: true });
          const fallbackDefault = nextPs.defaultPreset;
          if (!chatBoundPreset && fallbackDefault && hostState.presetNames.includes(fallbackDefault) && fallbackDefault !== activePreset) {
            toastMessage(`已解除本卡专属绑定，自动切回全局默认「${fallbackDefault}」`, 'info');
            void handleSelectPreset(fallbackDefault);
            return;
          }
          onPresetChanged?.();
          toastMessage(`已解除 ${entityMeta.name} 的全角色专属预设绑定`, 'info');
          renderBody();
        });
        charBtns.append(unbindBtn);
      } else if (activePreset) {
        const bindCurBtn = el('button', 'stm-preset-bind-cta');
        bindCurBtn.type = 'button';
        bindCurBtn.title = `将当前预设「${activePreset}」设为 ${entityMeta.name} 的全角色专属预设，今后进此卡自动秒切`;
        bindCurBtn.append(
          createIconNode(doc, 'link', 'stm-inline-svg'),
          el('span', '', '绑本卡'),
        );
        bindCurBtn.addEventListener('click', () => {
          const nextPs = setBoundPresetForEntity(store.get().presetStudio, entityKey, activePreset);
          updatePresetStudioInStore(nextPs, { silent: true });
          onPresetChanged?.();
          toastMessage(`已将「${activePreset}」绑给 ${entityMeta.name}，今后进卡将自动切换`, 'success');
          renderBody();
        });
        charBtns.append(bindCurBtn);
      }

      charBar.append(charInfo, charBtns);
      secVault.append(charBar);
    }

    // 内嵌「伴侣预设助手」工作面板（挂载持久化 DOM 节点，重绘列表不丢对话与滚动态）
    if (assistantOpen) {
      const astEl = assistantPanel.getElement();
      if (astEl) {
        assistantPanel.syncStatus();
        secVault.append(astEl);
      }
    }

    // 导入完成后的轻量提示条（不自动切换当前预设，可一键启用或直接离线预览编辑）
    if (recentImportNotice && recentImportNotice.primaryName) {
      const noticeBar = el('div', 'stm-preset-import-notice');
      const noticeText = el(
        'span',
        'stm-preset-import-notice-text',
        recentImportNotice.names.length > 1
          ? `已导入 ${recentImportNotice.names.length} 套预设（含「${recentImportNotice.primaryName}」等），当前预设未切换`
          : `已导入「${recentImportNotice.primaryName}」，当前预设保持不变`,
      );
      const noticeActions = el('div', 'stm-preset-import-notice-actions');
      const enableImportedBtn = el(
        'button',
        'stm-preset-mini-btn is-highlight stm-import-notice-enable',
        recentImportNotice.names.length > 1 ? '启用首套' : '立即启用',
      );
      enableImportedBtn.type = 'button';
      enableImportedBtn.addEventListener('click', () => {
        const target = recentImportNotice?.primaryName || '';
        recentImportNotice = null;
        if (target) void handleSelectPreset(target);
      });
      const inspectImportedBtn = el(
        'button',
        'stm-preset-mini-btn stm-import-notice-inspect',
        '查看/编辑',
      );
      inspectImportedBtn.type = 'button';
      inspectImportedBtn.addEventListener('click', () => {
        const target = recentImportNotice?.primaryName || '';
        recentImportNotice = null;
        if (target) void enterInspectPreset(target);
      });
      const dismissBtn = el('button', 'stm-preset-import-notice-close');
      dismissBtn.type = 'button';
      dismissBtn.title = '关闭提示';
      dismissBtn.setAttribute('aria-label', '关闭导入提示');
      dismissBtn.append(createIconNode(doc, 'close', 'stm-inline-svg'));
      dismissBtn.addEventListener('click', () => {
        recentImportNotice = null;
        renderBodyPreservingVaultScroll();
      });
      noticeActions.append(enableImportedBtn, inspectImportedBtn, dismissBtn);
      noticeBar.append(noticeText, noticeActions);
      secVault.append(noticeBar);
    }

    const vaultToolbar = el(
      'div',
      `stm-preset-vault-bar stm-preset-vault-top-row${vaultListCollapsed ? ' is-collapsed' : ''}`,
    );
    const entryLibCounts = getEntryLibraryCounts(store);

    const tabsGroup = el('div', 'stm-preset-vault-tabs');
    for (const [tabKey, iconName, labelText] of [
      ['common', 'sliders', `常用预设 (${part.totalCommonCount})`],
      ['archived', 'archive', `预设库 (${part.totalArchivedCount})`],
      ['library', 'star', `条目库 (${entryLibCounts.total})`],
    ]) {
      const tabBtn = el(
        'button',
        `stm-vault-tab${activeVaultTab === tabKey ? ' is-active' : ''}${tabKey === 'library' ? ' stm-vault-tab-library' : ''}`,
      );
      tabBtn.type = 'button';
      const labelSpan = el('span', '', labelText);
      if (tabKey === 'library') {
        liveRefs.entryLibTabBadgeEl = labelSpan;
      }
      tabBtn.append(createIconNode(doc, iconName, 'stm-inline-svg'), labelSpan);
      tabBtn.addEventListener('click', () => {
        const wasCollapsed = vaultListCollapsed;
        if (wasCollapsed) {
          persistVaultCollapsed(false);
        } else if (activeVaultTab === tabKey && tabKey === 'library') {
          persistVaultCollapsed(true);
          renderBodyPreservingVaultScroll();
          return;
        }
        if (activeVaultTab === tabKey && !wasCollapsed) return;
        activeVaultTab = tabKey;
        expandedManagePreset = '';
        confirmDeletePresetName = '';
        renamingPresetName = '';
        vaultSelectedPresets.clear();
        confirmVaultBatchDelete = false;
        renderBody();
      });
      tabsGroup.append(tabBtn);
    }

    const collapseVaultBtn = el(
      'button',
      `stm-vault-collapse-btn${vaultListCollapsed ? ' is-collapsed' : ''}`,
    );
    collapseVaultBtn.type = 'button';
    collapseVaultBtn.setAttribute('aria-expanded', String(!vaultListCollapsed));
    collapseVaultBtn.title = vaultListCollapsed
      ? '展开常用预设、预设库或条目库'
      : '折叠顶部收纳面板，保持当前预设列表清爽';
    collapseVaultBtn.append(
      el('span', '', vaultListCollapsed ? '展开' : '收起'),
      createIconNode(doc, 'chevron', 'stm-vault-collapse-chevron'),
    );
    collapseVaultBtn.addEventListener('click', () => {
      persistVaultCollapsed(!vaultListCollapsed);
      renderBodyPreservingVaultScroll();
    });

    const vaultTray = el('div', `stm-preset-vault-tray${vaultListCollapsed ? ' is-collapsed' : ' is-open'}`);
    vaultToolbar.append(tabsGroup, collapseVaultBtn);
    vaultTray.append(vaultToolbar);

    if (vaultListCollapsed) {
      secVault.append(vaultTray);
    } else if (activeVaultTab === 'library') {
      const entryLibWrap = el('div', 'stm-el-host');
      liveRefs.entryLibWrap = entryLibWrap;
      getEntryLibraryPanel(doc).renderInto(entryLibWrap);
      vaultTray.append(entryLibWrap);
      secVault.append(vaultTray);
    } else {
      // 展开「常用预设 / 预设库」时，搜索框与「批量整理」独立排在次行，与条目库保持完全一致的 30px 等高精致风格
      const presetToolsRow = el('div', 'stm-el-tools stm-preset-vault-tools-row');
      const presetSearchBox = el('div', 'stm-el-search-wrap');
      presetSearchBox.append(createIconNode(doc, 'search', 'stm-el-search-icon'));
      const presetSearchInput = el('input', 'stm-el-search-input stm-model-combo-input has-clear');
      presetSearchInput.type = 'text';
      presetSearchInput.placeholder = activeVaultTab === 'archived' ? '搜预设库名称…' : '搜常用预设名称…';
      presetSearchInput.value = presetSearchQuery;
      const presetSearchClearBtn = el('button', 'stm-el-search-clear');
      presetSearchClearBtn.type = 'button';
      presetSearchClearBtn.title = '清空搜索';
      presetSearchClearBtn.setAttribute('aria-label', '清空预设搜索');
      presetSearchClearBtn.append(createIconNode(doc, 'close', 'stm-inline-svg'));
      presetSearchClearBtn.hidden = !presetSearchQuery;
      presetSearchInput.addEventListener('input', () => {
        presetSearchQuery = presetSearchInput.value;
        presetSearchClearBtn.hidden = !presetSearchQuery;
        renderPresetListOnly();
      });
      presetSearchClearBtn.addEventListener('click', () => {
        presetSearchQuery = '';
        presetSearchInput.value = '';
        presetSearchClearBtn.hidden = true;
        renderPresetListOnly();
        presetSearchInput.focus?.();
      });
      presetSearchBox.append(presetSearchInput, presetSearchClearBtn);
      presetToolsRow.append(presetSearchBox);

      if (part.totalCount > 1) {
        const batchToggleBtn = el(
          'button',
          `stm-el-tool-btn stm-preset-batch-toggle${vaultBatchMode ? ' is-active' : ''}`,
        );
        batchToggleBtn.type = 'button';
        batchToggleBtn.title = vaultBatchMode
          ? '退出批量整理模式'
          : '进入批量整理：支持多选预设一键收进预设库、移回常用或批量删除';
        batchToggleBtn.append(
          createIconNode(doc, vaultBatchMode ? 'check' : 'trash', 'stm-inline-svg'),
          el('span', '', vaultBatchMode ? '退出批量' : '批量整理'),
        );
        batchToggleBtn.addEventListener('click', () => {
          vaultBatchMode = !vaultBatchMode;
          vaultSelectedPresets.clear();
          confirmVaultBatchDelete = false;
          confirmDeletePresetName = '';
          renamingPresetName = '';
          if (vaultBatchMode) {
            expandedManagePreset = '';
            bindingDrawerPreset = '';
            bindingPinnedKeys = [];
          }
          renderBodyPreservingVaultScroll();
        });
        presetToolsRow.append(batchToggleBtn);
      }

      vaultTray.append(presetToolsRow);

      const ttpgBarWrap = el('div', 'stm-ttpg-bar');
      ttpgBarWrap.hidden = true;
      liveRefs.ttpgBarWrap = ttpgBarWrap;
      vaultTray.append(ttpgBarWrap);

      const vaultBatchBarSlot = el('div', 'stm-preset-batch-slot');
      vaultBatchBarSlot.hidden = !vaultBatchMode;
      liveRefs.vaultBatchBarSlot = vaultBatchBarSlot;
      vaultTray.append(vaultBatchBarSlot);

      const presetListWrap = el('div', 'stm-preset-list');
      liveRefs.presetListWrap = presetListWrap;
      vaultTray.append(presetListWrap);
      secVault.append(vaultTray);
      renderPresetListOnly();
    }

    bodyEl.append(secVault);

    // =========================================================================
    // 下半区（当前预设或离线预览编辑中的非激活预设内部内容）
    // =========================================================================
    const editTarget = resolveActiveEditTarget(ctx, doc);
    const isInspectingOther = editTarget.isInspecting;
    const editingPresetName = editTarget.presetName || activePreset;
    const secPrompts = el(
      'section',
      `stm-dock-section stm-preset-detail-zone${isInspectingOther ? ' is-inspecting-other' : ''}`,
    );

    const genParams = readGenerationParams(ctx);
    const promptHead = el('div', 'stm-sec-head stm-preset-detail-head');
    promptHead.append(
      el(
        'span',
        'stm-sec-title stm-preset-detail-title',
        isInspectingOther ? `离线编辑：${editingPresetName}` : '当前预设条目',
      ),
    );

    const promptHeadActions = el('div', 'stm-preset-head-actions');

    let paramToggleBar = null;
    if (isInspectingOther) {
      const quickBackBtn = el(
        'button',
        'stm-preset-mini-btn stm-inspect-exit-btn',
        '回到当前预设',
      );
      quickBackBtn.type = 'button';
      quickBackBtn.title = '保存并退出离线编辑，切回当前正在对话使用的预设';
      quickBackBtn.addEventListener('click', () => {
        void exitInspectPreset({ rerender: true });
      });
      promptHeadActions.append(quickBackBtn);
    } else {
      const stitchToggleBtn = el(
        'button',
        `stm-stitch-head-btn${stitchPanelOpen ? ' is-open' : ''}`,
      );
      stitchToggleBtn.type = 'button';
      stitchToggleBtn.setAttribute('aria-expanded', String(stitchPanelOpen));
      stitchToggleBtn.title = '同预设新旧对比，或从其他预设、世界书与本地 JSON 挑选条目缝入当前预设';
      stitchToggleBtn.append(
        createIconNode(doc, 'branch', 'stm-inline-svg'),
        el('span', '', stitchPanelOpen ? '收起缝合 ▴' : '对比 / 缝合'),
      );
      stitchToggleBtn.addEventListener('click', () => {
        stitchPanelOpen = !stitchPanelOpen;
        renderBodyPreservingVaultScroll();
      });

      // 生成设置收合按钮（原「新增条目」位置）：展开即调节上下文、回复长度、温度与流式开关
      paramToggleBar = el(
        'button',
        `stm-param-summary-bar stm-param-head-btn${paramsExpanded ? ' is-open' : ''}`,
      );
      paramToggleBar.type = 'button';
      paramToggleBar.setAttribute('aria-expanded', String(paramsExpanded));
      const currentReasoningBinding = getPresetReasoningBinding(
        store.get().presetStudio,
        hostState.activePreset,
      );
      paramToggleBar.title = `${formatGenParamsSummary(genParams, currentReasoningBinding)}（点击${paramsExpanded ? '收起' : '展开'}调节）`;
      paramToggleBar.append(
        createIconNode(doc, 'sliders', 'stm-inline-svg'),
        el('span', '', paramsExpanded ? '收起设置 ▴' : '生成设置 ▾'),
      );
      paramToggleBar.addEventListener('click', () => {
        paramsExpanded = !paramsExpanded;
        renderBodyPreservingVaultScroll();
      });

      promptHeadActions.append(stitchToggleBtn, paramToggleBar);
    }
    promptHead.append(promptHeadActions);
    secPrompts.append(promptHead);

    if (isInspectingOther) {
      const inspectBanner = el('div', 'stm-preset-inspect-banner');
      const bannerCopy = el(
        'span',
        'stm-preset-inspect-copy',
        `正在不切换对话预设的情况下编辑「${editingPresetName}」（当前对话仍使用「${activePreset || '未命名预设'}」，改动会自动保存到此预设文件）`,
      );
      const bannerActions = el('div', 'stm-preset-inspect-actions');
      const applyNowBtn = el(
        'button',
        'stm-preset-mini-btn is-highlight stm-inspect-apply-btn',
        '立即启用此预设',
      );
      applyNowBtn.type = 'button';
      applyNowBtn.addEventListener('click', () => {
        void handleSelectPreset(editingPresetName);
      });
      const backBtn = el(
        'button',
        'stm-preset-mini-btn stm-inspect-back-btn',
        '回到当前预设',
      );
      backBtn.type = 'button';
      backBtn.addEventListener('click', () => {
        void exitInspectPreset({ rerender: true });
      });
      bannerActions.append(applyNowBtn, backBtn);
      inspectBanner.append(bannerCopy, bannerActions);
      secPrompts.append(inspectBanner);
    }

    const metricsBar = el('div', 'stm-preset-metrics-bar');
    const countBadge = el('span', 'stm-preset-badge is-subtle', '');
    liveRefs.promptCountSpan = countBadge;
    const statsLine = el(
      'button',
      `stm-preset-stats-line stm-preset-stats-trigger${tokenAuditOpen ? ' is-active' : ''}`,
      '',
    );
    statsLine.type = 'button';
    statsLine.setAttribute('aria-pressed', String(tokenAuditOpen));
    statsLine.addEventListener('click', () => {
      tokenAuditOpen = !tokenAuditOpen;
      if (!tokenAuditOpen) {
        tokenSortDesc = false;
      }
      updatePresetStudioInStore({
        ...(store.get().presetStudio || {}),
        showEntryTokens: tokenAuditOpen,
      });
      renderPromptListOnly();
    });
    liveRefs.promptStatsSpan = statsLine;

    const lockOrderBtn = el('button', 'stm-preset-lock-btn');
    lockOrderBtn.type = 'button';
    lockOrderBtn.dataset.presetOrderLock = '1';
    const syncLockOrderBtn = () => {
      const locked = Boolean(store.get()?.presetOrderLocked);
      lockOrderBtn.classList.toggle('is-locked', locked);
      lockOrderBtn.setAttribute('aria-pressed', String(locked));
      lockOrderBtn.title = locked
        ? '已锁定条目排序（隐藏拖拽抓手与上下移键，不影响开关与编辑）；点击解锁'
        : '锁定条目排序（隐藏拖拽抓手与上下移键，防止手机误触拖乱顺序）';
      lockOrderBtn.replaceChildren(
        createIconNode(doc, locked ? 'lock' : 'unlock', 'stm-inline-svg'),
        el('span', '', locked ? '已锁序' : '锁排序'),
      );
    };
    syncLockOrderBtn();
    lockOrderBtn.addEventListener('click', () => {
      const nextLocked = !Boolean(store.get()?.presetOrderLocked);
      if (nextLocked) {
        cancelPromptDrag();
      }
      store.update({ presetOrderLocked: nextLocked }, { silent: true });
      syncLockOrderBtn();
      renderPromptListOnly();
    });

    metricsBar.append(countBadge, statsLine, lockOrderBtn);
    secPrompts.append(metricsBar);

    const syncParamSummaryDisplay = updated => {
      const latestBinding = getPresetReasoningBinding(
        store.get().presetStudio,
        hostState.activePreset,
      );
      const text = formatGenParamsSummary(updated, latestBinding);
      if (paramToggleBar) {
        paramToggleBar.title = `${text}（点击${paramsExpanded ? '收起' : '展开'}调节）`;
      }
      if (liveRefs.paramSummaryEl) {
        liveRefs.paramSummaryEl.textContent = text;
      }
    };

    if (!isInspectingOther && paramsExpanded) {
      const paramCard = el('div', 'stm-preset-param-card');
      const cardSummary = el(
        'div',
        'stm-param-card-summary',
        formatGenParamsSummary(
          genParams,
          getPresetReasoningBinding(store.get().presetStudio, hostState.activePreset),
        ),
      );
      liveRefs.paramSummaryEl = cardSummary;
      paramCard.append(cardSummary);

      // 3.1 上下文长度（滑杆 + 快捷档位胶囊 + 精确数字框）
      const ctxBlock = el('div', 'stm-param-row-block');
      const ctxHead = el('div', 'stm-param-head-line');
      const ctxLabelLeft = el('div', 'stm-param-title-group');
      ctxLabelLeft.append(el('span', 'stm-cell-label', '上下文长度'));
      const unlockBadge = el(
        'span',
        'stm-preset-badge is-subtle',
        genParams.maxContextUnlocked ? '高上限已解锁' : '标准上限',
      );
      ctxLabelLeft.append(unlockBadge);

      const ctxNumInput = el('input', 'stm-param-num-input');
      ctxNumInput.type = 'number';
      ctxNumInput.min = '512';
      ctxNumInput.max = String(UNLOCKED_MAX_CONTEXT);
      ctxNumInput.step = '512';
      ctxNumInput.value = String(genParams.maxContext);

      ctxHead.append(ctxLabelLeft, ctxNumInput);

      const ctxTiersRow = el('div', 'stm-tier-pills');
      const ctxRange = el('input', 'stm-range-input');
      ctxRange.type = 'range';
      ctxRange.min = '4096';
      ctxRange.max = String(UNLOCKED_MAX_CONTEXT);
      ctxRange.step = '1024';
      ctxRange.value = String(Math.min(UNLOCKED_MAX_CONTEXT, Math.max(4096, genParams.maxContext)));

      const tierButtons = [];
      const syncContextTierHighlights = val => {
        for (const { btn, tier } of tierButtons) {
          const matched = val >= tier.minMatch && val <= tier.maxMatch;
          btn.classList.toggle('is-active', matched);
        }
      };

      const commitMaxContext = nextVal => {
        const updated = applyGenerationParams({ maxContext: nextVal }, { getContext, doc });
        ctxNumInput.value = String(updated.maxContext);
        ctxRange.value = String(Math.min(UNLOCKED_MAX_CONTEXT, Math.max(4096, updated.maxContext)));
        unlockBadge.textContent = updated.maxContextUnlocked ? '高上限已解锁' : '标准上限';
        syncParamSummaryDisplay(updated);
        syncContextTierHighlights(updated.maxContext);
        scheduleAutoPersist();
      };

      for (const tier of CONTEXT_QUICK_TIERS) {
        const tBtn = el('button', 'stm-tier-pill', tier.label);
        tBtn.type = 'button';
        tBtn.addEventListener('click', () => commitMaxContext(tier.value));
        tierButtons.push({ btn: tBtn, tier });
        ctxTiersRow.append(tBtn);
      }
      syncContextTierHighlights(genParams.maxContext);

      ctxRange.addEventListener('input', () => {
        commitMaxContext(Number(ctxRange.value));
      });
      ctxNumInput.addEventListener('change', () => {
        commitMaxContext(Number(ctxNumInput.value));
      });

      ctxBlock.append(ctxHead, ctxTiersRow, ctxRange);
      paramCard.append(ctxBlock);

      // 3.2 双列并排：最大回复长度 + 回复温度
      const dualParams = el('div', 'stm-api-two-col');

      const tokBlock = el('div', 'stm-param-row-block');
      const tokHead = el('div', 'stm-param-head-line');
      tokHead.append(el('span', 'stm-cell-label', '最大回复长度'));
      const tokNumInput = el('input', 'stm-param-num-input');
      tokNumInput.type = 'number';
      tokNumInput.min = '16';
      tokNumInput.max = '131072';
      tokNumInput.step = '256';
      tokNumInput.value = String(genParams.maxTokens);
      tokHead.append(tokNumInput);

      const tokTiersRow = el('div', 'stm-tier-pills');
      const tokRange = el('input', 'stm-range-input');
      tokRange.type = 'range';
      tokRange.min = '256';
      tokRange.max = '65535';
      tokRange.step = '256';
      tokRange.value = String(Math.min(65535, Math.max(256, genParams.maxTokens)));

      const tokTierBtns = [];
      const syncTokTierHighlights = val => {
        for (const { btn, value } of tokTierBtns) {
          btn.classList.toggle('is-active', Math.abs(val - value) <= 64);
        }
      };

      const commitMaxTokens = nextVal => {
        const updated = applyGenerationParams({ maxTokens: nextVal }, { getContext, doc });
        tokNumInput.value = String(updated.maxTokens);
        tokRange.value = String(Math.min(65535, Math.max(256, updated.maxTokens)));
        syncParamSummaryDisplay(updated);
        syncTokTierHighlights(updated.maxTokens);
        scheduleAutoPersist();
      };

      for (const tier of MAX_TOKENS_QUICK_TIERS) {
        const b = el('button', 'stm-tier-pill', tier.label);
        b.type = 'button';
        b.addEventListener('click', () => commitMaxTokens(tier.value));
        tokTierBtns.push({ btn: b, value: tier.value });
        tokTiersRow.append(b);
      }
      syncTokTierHighlights(genParams.maxTokens);

      tokRange.addEventListener('input', () => commitMaxTokens(Number(tokRange.value)));
      tokNumInput.addEventListener('change', () => commitMaxTokens(Number(tokNumInput.value)));

      tokBlock.append(tokHead, tokTiersRow, tokRange);

      const tempBlock = el('div', 'stm-param-row-block');
      const tempHead = el('div', 'stm-param-head-line');
      tempHead.append(el('span', 'stm-cell-label', '回复温度'));
      const tempNumInput = el('input', 'stm-param-num-input stm-temp-num');
      tempNumInput.type = 'number';
      tempNumInput.min = '0';
      tempNumInput.max = '2';
      tempNumInput.step = '0.01';
      tempNumInput.value = genParams.temperature.toFixed(2);
      tempHead.append(tempNumInput);

      const tempQuickRow = el('div', 'stm-tier-pills');
      const tempRange = el('input', 'stm-range-input');
      tempRange.type = 'range';
      tempRange.min = '0';
      tempRange.max = '2';
      tempRange.step = '0.05';
      tempRange.value = String(genParams.temperature);

      const tempTierBtns = [];
      const syncTempHighlights = val => {
        for (const { btn, value } of tempTierBtns) {
          btn.classList.toggle('is-active', Math.abs(val - value) < 0.015);
        }
      };

      const commitTemperature = nextVal => {
        const updated = applyGenerationParams({ temperature: nextVal }, { getContext, doc });
        tempNumInput.value = updated.temperature.toFixed(2);
        tempRange.value = String(updated.temperature);
        syncParamSummaryDisplay(updated);
        syncTempHighlights(updated.temperature);
        scheduleAutoPersist();
      };

      for (const tVal of [0.7, 0.85, 1.0, 1.15, 1.3]) {
        const b = el('button', 'stm-tier-pill', tVal.toFixed(2).replace(/\.00$/, '.0'));
        b.type = 'button';
        b.addEventListener('click', () => commitTemperature(tVal));
        tempTierBtns.push({ btn: b, value: tVal });
        tempQuickRow.append(b);
      }
      syncTempHighlights(genParams.temperature);

      tempRange.addEventListener('input', () => commitTemperature(Number(tempRange.value)));
      tempNumInput.addEventListener('change', () => commitTemperature(Number(tempNumInput.value)));

      tempBlock.append(tempHead, tempQuickRow, tempRange);

      dualParams.append(tokBlock, tempBlock);
      paramCard.append(dualParams);

      // 3.3 常用开关（流式传输 / 启用函数调用 / 继续预填充）
      const makeParamToggleRow = ({ label, hint, checked, ariaLabel, paramKey, onToggle }) => {
        const row = el('div', 'stm-param-toggle-row');
        const copy = el('div', 'stm-param-toggle-copy');
        copy.append(
          el('span', 'stm-cell-label', label),
          el('small', 'stm-param-toggle-hint', hint),
        );
        const switchLabel = el('label', 'stm-param-stream-switch');
        const toggleInput = el('input', 'stm-param-stream-input');
        toggleInput.type = 'checkbox';
        toggleInput.checked = Boolean(checked);
        toggleInput.dataset.paramToggle = paramKey;
        toggleInput.setAttribute('aria-label', ariaLabel);
        const switchTrack = el('span', 'stm-param-stream-track');
        switchLabel.append(toggleInput, switchTrack);
        toggleInput.addEventListener('change', () => onToggle(toggleInput.checked));
        row.append(copy, switchLabel);
        return row;
      };

      paramCard.append(
        makeParamToggleRow({
          label: '流式传输',
          hint: '边生成边吐字，减少重型预设或中转反代等待超时断连',
          checked: genParams.streaming,
          ariaLabel: '开启或关闭流式传输',
          paramKey: 'streaming',
          onToggle: val => {
            const updated = applyGenerationParams({ streaming: val }, { getContext, doc });
            syncParamSummaryDisplay(updated);
            scheduleAutoPersist();
          },
        }),
        makeParamToggleRow({
          label: '启用函数调用',
          hint: '允许模型调用函数 / 工具接口（部分反代或预设需按需手动开关）',
          checked: genParams.functionCalling,
          ariaLabel: '开启或关闭启用函数调用',
          paramKey: 'functionCalling',
          onToggle: val => {
            const updated = applyGenerationParams({ functionCalling: val }, { getContext, doc });
            syncParamSummaryDisplay(updated);
            scheduleAutoPersist();
          },
        }),
        makeParamToggleRow({
          label: '继续预填充',
          hint: '使用继续生成或预填预设时，将末条回复作为预填充发送给模型',
          checked: genParams.continuePrefill,
          ariaLabel: '开启或关闭继续预填充',
          paramKey: 'continuePrefill',
          onToggle: val => {
            const updated = applyGenerationParams({ continuePrefill: val }, { getContext, doc });
            syncParamSummaryDisplay(updated);
            scheduleAutoPersist();
          },
        }),
      );

      // 3.4 推理强度（同步宿主 oai_settings.reasoning_effort 与原生 #openai_reasoning_effort）
      const effortBlock = el('div', 'stm-param-row-block stm-param-effort-block');
      const effortHead = el('div', 'stm-param-head-line');
      effortHead.append(
        el('span', 'stm-cell-label', '推理强度'),
        el('small', 'stm-param-toggle-hint', '支持思考参数的模型生效'),
      );
      const effortPills = el('div', 'stm-tier-pills stm-effort-pills');
      const effortButtons = [];
      const syncEffortHighlights = curVal => {
        for (const { btn, id } of effortButtons) {
          const active = curVal === id;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', String(active));
        }
      };
      for (const opt of REASONING_EFFORT_OPTIONS) {
        const btn = el('button', 'stm-tier-pill', opt.label);
        btn.type = 'button';
        btn.dataset.reasoningEffort = opt.id;
        btn.addEventListener('click', () => {
          const updated = applyGenerationParams({ reasoningEffort: opt.id }, { getContext, doc });
          syncEffortHighlights(updated.reasoningEffort);
          syncParamSummaryDisplay(updated);
          scheduleAutoPersist();
        });
        effortButtons.push({ btn, id: opt.id });
        effortPills.append(btn);
      }
      syncEffortHighlights(genParams.reasoningEffort);
      effortBlock.append(effortHead, effortPills);
      paramCard.append(effortBlock);

      // 3.4.5 随本预设联动「推理自动解析 & 推理格式化模板」（切预设 / 切卡自动切预设时同步酒馆原生 A 面板推理设置）
      const activePresetKey = !hostState.isGuiPreset ? hostState.activePreset : '';
      const reasoningBindBlock = el('div', 'stm-param-row-block stm-param-reasoning-bind');
      const reasoningBindHead = el('div', 'stm-param-head-line');
      const reasoningHostStatus = el('small', 'stm-param-toggle-hint stm-param-reasoning-status');
      const formatHostReasoningHint = () => {
        if (!activePresetKey) {
          return '请先另存为命名预设再绑定';
        }
        const hr = getHostReasoningState({ getContext, doc });
        const stateText = hr.autoParse ? '自动解析开' : '自动解析关';
        return hr.activeTemplate ? `当前原生：${stateText} · ${hr.activeTemplate}` : `当前原生：${stateText}`;
      };
      reasoningHostStatus.textContent = formatHostReasoningHint();
      reasoningBindHead.append(
        el('span', 'stm-cell-label', '绑定自动解析'),
        reasoningHostStatus,
      );

      const reasoningPills = el('div', 'stm-tier-pills stm-effort-pills');
      const reasoningBindBtns = [];
      let liveReasoningBinding = getPresetReasoningBinding(
        store.get().presetStudio,
        activePresetKey,
      );

      const syncReasoningBindHighlights = curBind => {
        for (const { btn, id } of reasoningBindBtns) {
          const active = curBind.autoParse === id;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', String(active));
        }
      };

      const commitReasoningBindingPatch = patch => {
        if (!activePresetKey) return;
        const nextStudio = setPresetReasoningBinding(
          store.get().presetStudio,
          activePresetKey,
          patch,
        );
        updatePresetStudioInStore(nextStudio, { silent: true });
        liveReasoningBinding = getPresetReasoningBinding(nextStudio, activePresetKey);
        syncReasoningBindHighlights(liveReasoningBinding);
        const applied = applyReasoningBindingForPreset(activePresetKey, {
          store,
          getContext,
          doc,
          bindingOverride: liveReasoningBinding,
        });
        reasoningHostStatus.textContent = formatHostReasoningHint();
        syncParamSummaryDisplay(readGenerationParams(getContext));
        if (applied?.templateMissing) {
          toastMessage(`推理模板「${applied.templateName}」未在酒馆找到，请重新选择`, 'warning');
        }
      };

      for (const opt of PRESET_REASONING_AUTOPARSE_OPTIONS) {
        const btn = el('button', 'stm-tier-pill', opt.label);
        btn.type = 'button';
        btn.dataset.reasoningAutoParse = opt.id;
        btn.disabled = !activePresetKey;
        btn.addEventListener('click', () => {
          commitReasoningBindingPatch({ autoParse: opt.id });
        });
        reasoningBindBtns.push({ btn, id: opt.id });
        reasoningPills.append(btn);
      }
      syncReasoningBindHighlights(liveReasoningBinding);

      const tplRow = el('div', 'stm-param-reasoning-tpl-row');
      const tplLabel = el('span', 'stm-param-reasoning-tpl-label', '对应推理模板');
      const tplSelect = el('select', 'stm-param-reasoning-select');
      tplSelect.setAttribute('aria-label', '本预设绑定的推理格式化模板');
      tplSelect.disabled = !activePresetKey;

      const hostReasoningNow = getHostReasoningState({ getContext, doc });
      const inheritOpt = el('option', '', '不干预（沿用当前模板）');
      inheritOpt.value = '';
      tplSelect.append(inheritOpt);
      for (const tplName of hostReasoningNow.templateNames) {
        const optEl = el('option', '', tplName);
        optEl.value = tplName;
        tplSelect.append(optEl);
      }
      if (
        liveReasoningBinding.templateName &&
        !hostReasoningNow.templateNames.includes(liveReasoningBinding.templateName)
      ) {
        const missingOpt = el(
          'option',
          '',
          `${liveReasoningBinding.templateName}（酒馆中未找到）`,
        );
        missingOpt.value = liveReasoningBinding.templateName;
        tplSelect.append(missingOpt);
      }
      tplSelect.value = liveReasoningBinding.templateName || '';
      tplSelect.addEventListener('change', () => {
        commitReasoningBindingPatch({ templateName: tplSelect.value });
      });

      tplRow.append(tplLabel, tplSelect);
      reasoningBindBlock.append(reasoningBindHead, reasoningPills, tplRow);
      paramCard.append(reasoningBindBlock);

      // 3.5 默认折叠的「更多采样与功能」（Top P / Top K / Min P / 频率与存在惩罚 / 联网搜索 / 推理显示 / 内联媒体 / 合并系统消息）
      const advBlock = el('div', 'stm-param-adv-block');
      const advToggleBtn = el(
        'button',
        `stm-param-adv-toggle${advancedParamsExpanded ? ' is-open' : ''}`,
      );
      advToggleBtn.type = 'button';
      advToggleBtn.setAttribute('aria-expanded', String(advancedParamsExpanded));
      const advTitleWrap = el('span', 'stm-param-adv-title-wrap');
      const advSummarySpan = el(
        'small',
        'stm-param-adv-summary',
        formatAdvancedParamsSummary(genParams),
      );
      advTitleWrap.append(
        el('span', 'stm-cell-label', '更多采样与功能'),
        advSummarySpan,
      );
      const advCaret = el(
        'span',
        'stm-param-adv-caret',
        advancedParamsExpanded ? '收起 ▴' : '展开 ▾',
      );
      advToggleBtn.append(advTitleWrap, advCaret);
      advToggleBtn.addEventListener('click', () => {
        advancedParamsExpanded = !advancedParamsExpanded;
        renderBodyPreservingVaultScroll();
      });
      advBlock.append(advToggleBtn);

      if (advancedParamsExpanded) {
        const advBody = el('div', 'stm-param-adv-body');
        const syncAllSummaries = updated => {
          syncParamSummaryDisplay(updated);
          advSummarySpan.textContent = formatAdvancedParamsSummary(updated);
        };

        const makeAdvRangeCell = ({
          label,
          hint,
          value,
          min,
          max,
          step,
          fixedDigits,
          paramKey,
        }) => {
          const cell = el('div', 'stm-param-row-block stm-param-adv-cell');
          const head = el('div', 'stm-param-head-line');
          const labelSpan = el('span', 'stm-cell-label', label);
          if (hint) labelSpan.title = hint;
          const numInput = el('input', 'stm-param-num-input stm-temp-num');
          numInput.type = 'number';
          numInput.min = String(min);
          numInput.max = String(max);
          numInput.step = String(step);
          numInput.dataset.advParam = paramKey;
          numInput.value =
            fixedDigits !== null ? Number(value).toFixed(fixedDigits) : String(value);
          head.append(labelSpan, numInput);

          const rangeInput = el('input', 'stm-range-input');
          rangeInput.type = 'range';
          rangeInput.min = String(min);
          rangeInput.max = String(max);
          rangeInput.step = String(step);
          rangeInput.value = String(value);

          const commitVal = rawVal => {
            const updated = applyGenerationParams({ [paramKey]: Number(rawVal) }, { getContext, doc });
            const nextV = updated[paramKey];
            numInput.value =
              fixedDigits !== null ? Number(nextV).toFixed(fixedDigits) : String(nextV);
            rangeInput.value = String(nextV);
            syncAllSummaries(updated);
            scheduleAutoPersist();
          };

          rangeInput.addEventListener('input', () => commitVal(rangeInput.value));
          numInput.addEventListener('change', () => commitVal(numInput.value));
          cell.append(head, rangeInput);
          return cell;
        };

        const advGrid = el('div', 'stm-api-two-col stm-param-adv-grid');
        advGrid.append(
          makeAdvRangeCell({
            label: 'Top P',
            hint: '核采样阈值（0–1，1.00 表示不截断）',
            value: genParams.topP,
            min: 0,
            max: 1,
            step: 0.01,
            fixedDigits: 2,
            paramKey: 'topP',
          }),
          makeAdvRangeCell({
            label: 'Top K',
            hint: '候选词上限（0 表示关闭 / 交给模型默认）',
            value: genParams.topK,
            min: 0,
            max: 500,
            step: 1,
            fixedDigits: null,
            paramKey: 'topK',
          }),
          makeAdvRangeCell({
            label: '频率惩罚',
            hint: '降低已高频出现词句的重复概率（-2 至 2）',
            value: genParams.frequencyPenalty,
            min: -2,
            max: 2,
            step: 0.01,
            fixedDigits: 2,
            paramKey: 'frequencyPenalty',
          }),
          makeAdvRangeCell({
            label: '存在惩罚',
            hint: '鼓励引入新话题与新词汇（-2 至 2）',
            value: genParams.presencePenalty,
            min: -2,
            max: 2,
            step: 0.01,
            fixedDigits: 2,
            paramKey: 'presencePenalty',
          }),
          makeAdvRangeCell({
            label: 'Min P',
            hint: '最小概率过滤阈值（0 表示关闭）',
            value: genParams.minP,
            min: 0,
            max: 1,
            step: 0.01,
            fixedDigits: 2,
            paramKey: 'minP',
          }),
        );
        advBody.append(advGrid);

        advBody.append(
          makeParamToggleRow({
            label: '启用联网搜索',
            hint: '允许支持联网检索的模型（如 Gemini / Claude / OpenAI）实时查询网络资料',
            checked: genParams.enableWebSearch,
            ariaLabel: '开启或关闭启用联网搜索',
            paramKey: 'enableWebSearch',
            onToggle: val => {
              const updated = applyGenerationParams({ enableWebSearch: val }, { getContext, doc });
              syncAllSummaries(updated);
              scheduleAutoPersist();
            },
          }),
          makeParamToggleRow({
            label: '请求模型推理（思维链）',
            hint: '请求并展示支持深度思考模型的思维链过程',
            checked: genParams.showThoughts,
            ariaLabel: '开启或关闭请求模型推理',
            paramKey: 'showThoughts',
            onToggle: val => {
              const updated = applyGenerationParams({ showThoughts: val }, { getContext, doc });
              syncAllSummaries(updated);
              scheduleAutoPersist();
            },
          }),
          makeParamToggleRow({
            label: '发送内联图片 / 媒体',
            hint: '允许将对话内的图片等附件发给支持多模态识图的模型',
            checked: genParams.mediaInlining,
            ariaLabel: '开启或关闭发送内联媒体',
            paramKey: 'mediaInlining',
            onToggle: val => {
              const updated = applyGenerationParams({ mediaInlining: val }, { getContext, doc });
              syncAllSummaries(updated);
              scheduleAutoPersist();
            },
          }),
          makeParamToggleRow({
            label: '合并连续系统消息',
            hint: '将相邻的 system 提示词合并为一条发送（部分反代或 Claude 渠道常用）',
            checked: genParams.squashSystemMessages,
            ariaLabel: '开启或关闭合并连续系统消息',
            paramKey: 'squashSystemMessages',
            onToggle: val => {
              const updated = applyGenerationParams(
                { squashSystemMessages: val },
                { getContext, doc },
              );
              syncAllSummaries(updated);
              scheduleAutoPersist();
            },
          }),
        );

        advBlock.append(advBody);
      }
      paramCard.append(advBlock);

      secPrompts.append(paramCard);
    }

    if (!isInspectingOther) {
      const stitchPanelWrap = el('div', 'stm-preset-stitch-wrap');
      liveRefs.stitchPanelWrap = stitchPanelWrap;
      secPrompts.append(stitchPanelWrap);
      renderStitchPanelOnly();
    }

    // 搜索框独立占满首行（防窄屏被筛选胶囊压扁到 0px）+ 次行 全部 / 仅看已开 / 分组 / + 新增条目
    const promptFilterBar = el('div', 'stm-preset-vault-bar stm-prompt-filter-bar');

    const pSearchBox = el('div', 'stm-el-search-wrap stm-prompt-search-wrap');
    pSearchBox.append(createIconNode(doc, 'search', 'stm-el-search-icon'));
    const pSearchInput = el('input', 'stm-el-search-input stm-model-combo-input stm-prompt-search-input has-clear');
    pSearchInput.type = 'text';
    pSearchInput.placeholder = '搜索条目名称或正文关键词…';
    pSearchInput.value = promptSearchQuery;
    const pSearchClearBtn = el('button', 'stm-el-search-clear');
    pSearchClearBtn.type = 'button';
    pSearchClearBtn.title = '清空搜索，恢复全部条目';
    pSearchClearBtn.setAttribute('aria-label', '清空条目搜索');
    pSearchClearBtn.append(createIconNode(doc, 'close', 'stm-inline-svg'));
    pSearchClearBtn.hidden = !promptSearchQuery;
    pSearchInput.addEventListener('input', () => {
      promptSearchQuery = pSearchInput.value;
      pSearchClearBtn.hidden = !promptSearchQuery;
      renderPromptListOnly();
    });
    pSearchClearBtn.addEventListener('click', () => {
      promptSearchQuery = '';
      pSearchInput.value = '';
      pSearchClearBtn.hidden = true;
      renderPromptListOnly();
      pSearchInput.focus?.();
    });
    pSearchBox.append(pSearchInput, pSearchClearBtn);

    const filterPills = el('div', 'stm-preset-filter-pills stm-prompt-tools-row');
    for (const [modeId, label] of [
      ['all', '全部'],
      ['enabled', '仅看已开'],
    ]) {
      const fBtn = el('button', `stm-mini-pill${promptFilterMode === modeId ? ' is-active' : ''}`, label);
      fBtn.type = 'button';
      fBtn.addEventListener('click', () => {
        if (promptFilterMode === modeId) return;
        promptFilterMode = modeId;
        renderBodyPreservingVaultScroll();
      });
      filterPills.append(fBtn);
    }

    const groupBtn = el(
      'button',
      `stm-mini-pill stm-prompt-group-btn${promptGroupManageOpen ? ' is-active' : ''}`,
      '分组',
    );
    groupBtn.type = 'button';
    groupBtn.title = '新建或整理条目分组（双向兼容柏宝箱预设分组）';
    groupBtn.addEventListener('click', () => {
      promptGroupManageOpen = !promptGroupManageOpen;
      renamingPromptGroupId = '';
      confirmDeletePromptGroupId = '';
      renderPromptListOnly();
    });
    liveRefs.promptGroupBtn = groupBtn;
    filterPills.append(groupBtn);

    const promptBatchBtn = el(
      'button',
      `stm-mini-pill stm-prompt-batch-btn${promptBatchMode ? ' is-active' : ''}`,
      promptBatchMode ? '退出多选' : '多选',
    );
    promptBatchBtn.type = 'button';
    promptBatchBtn.title = '进入多选模式：勾选多条提示词条目一键批量分组、存进条目库或启用/停用';
    promptBatchBtn.addEventListener('click', () => {
      promptBatchMode = !promptBatchMode;
      promptSelectedIds.clear();
      promptBatchAnchorId = '';
      promptBatchCreateGroupOpen = false;
      promptBatchNewGroupDraft = '';
      if (promptBatchMode) {
        expandedPromptId = '';
        promptOpenSnapshot = null;
      }
      renderPromptListOnly();
    });
    liveRefs.promptBatchBtn = promptBatchBtn;
    filterPills.append(promptBatchBtn);

    const findReplaceBtn = el(
      'button',
      `stm-mini-pill stm-fr-trigger-btn${presetFindReplacePanel.isOpen() ? ' is-active' : ''}`,
    );
    findReplaceBtn.type = 'button';
    findReplaceBtn.setAttribute('aria-expanded', String(presetFindReplacePanel.isOpen()));
    findReplaceBtn.title = '在当前预设的所有条目中一键查找、高亮预览并批量替换文字（支持一键撤回）';
    findReplaceBtn.append(
      createIconNode(doc, 'repeat', 'stm-inline-svg'),
      el('span', '', '查找替换'),
    );
    findReplaceBtn.addEventListener('click', () => {
      const nextOpen = presetFindReplacePanel.toggle();
      findReplaceBtn.classList.toggle('is-active', nextOpen);
      findReplaceBtn.setAttribute('aria-expanded', String(nextOpen));
      if (liveRefs.findReplaceSlotEl) {
        presetFindReplacePanel.mountInto(liveRefs.findReplaceSlotEl, { focusFind: nextOpen });
      }
    });
    liveRefs.findReplaceBtnEl = findReplaceBtn;
    filterPills.append(findReplaceBtn);

    const savedSceneSnaps = Array.isArray(ps?.sceneSnapshots) ? ps.sceneSnapshots : [];
    const sceneSnapBtn = el(
      'button',
      `stm-mini-pill stm-ps-snap-trigger-btn${sceneSnapshotPanelOpen ? ' is-active' : ''}`,
    );
    sceneSnapBtn.type = 'button';
    sceneSnapBtn.setAttribute('aria-expanded', String(sceneSnapshotPanelOpen));
    sceneSnapBtn.title = '保存或一键恢复预设场景快照（预设条目开关 + 可选全局世界书 / 全局正则 / 酒馆助手脚本）';
    sceneSnapBtn.append(
      createIconNode(doc, 'save', 'stm-inline-svg'),
      el('span', '', savedSceneSnaps.length > 0 ? `快照 (${savedSceneSnaps.length})` : '快照'),
    );
    sceneSnapBtn.addEventListener('click', () => {
      sceneSnapshotPanelOpen = !sceneSnapshotPanelOpen;
      renamingSceneSnapId = '';
      confirmDeleteSceneSnapId = '';
      renderBodyPreservingVaultScroll();
    });
    filterPills.append(sceneSnapBtn);

    const addPromptBtn = el('button', 'stm-mini-pill stm-prompt-add-pill stm-prompt-add-btn');
    addPromptBtn.type = 'button';
    addPromptBtn.title = '在当前预设末尾新增一条自定义提示词';
    addPromptBtn.append(createIconNode(doc, 'plus', 'stm-inline-svg'), el('span', '', '新增条目'));
    addPromptBtn.addEventListener('click', () => {
      const curTarget = resolveActiveEditTarget(getContext?.(), doc);
      const oai = curTarget.targetObj;
      if (!oai) return;
      const targetName = curTarget.presetName || '';
      const preCreateSnap = captureOaiStructureSnapshot(oai);
      const created = createCustomPromptEntry(oai, {
        name: '自定义提示词',
        role: 'system',
        enabled: true,
        content: '',
      });
      if (created) {
        pushPresetEditUndoStep(oai, targetName, '新增条目', {
          structureSnap: preCreateSnap,
          expandedId: '',
        });
        promptFilterMode = 'all';
        promptSearchQuery = '';
        expandedPromptId = created.identifier;
        capturePromptOpenSnapshot(oai, targetName, created.identifier);
        void syncHostPromptsIfLive({
          changedPromptId: created.identifier,
          immediateRender: true,
          structuralChange: true,
        });
        scheduleAutoPersist();
        toastMessage('已在列表末尾新增「自定义提示词」，可直接编辑或删除', 'info');
        renderBody();
        const createdCard = liveRefs.promptListWrap
          ?.querySelectorAll?.('.stm-prompt-card')
          ? Array.from(liveRefs.promptListWrap.querySelectorAll('.stm-prompt-card')).find(
              n => n.dataset?.promptId === created.identifier,
            )
          : null;
        if (createdCard) {
          createdCard.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
          const nameInput = createdCard.querySelector?.('.stm-api-input');
          nameInput?.focus?.();
          nameInput?.select?.();
        }
      }
    });
    filterPills.append(addPromptBtn);

    const presetUndoSteps = getPresetUndoStepsForName(editingPresetName);
    const promptUndoPill = el('button', 'stm-mini-pill stm-prompt-undo-pill');
    promptUndoPill.type = 'button';
    promptUndoPill.hidden = presetUndoSteps.length === 0;
    const promptUndoLabel = el('span', '', `撤回 (${presetUndoSteps.length})`);
    promptUndoPill.append(createIconNode(doc, 'undo', 'stm-inline-svg'), promptUndoLabel);
    const latestPresetStep = presetUndoSteps[presetUndoSteps.length - 1];
    promptUndoPill.title = latestPresetStep
      ? `点击撤回上一步：${latestPresetStep.label}（最多保留最近 ${MAX_PRESET_EDIT_UNDO_STEPS} 步修改）`
      : '暂无可撤回修改';
    promptUndoPill.addEventListener('click', () => {
      undoLastPresetEdit();
    });
    liveRefs.promptUndoPillEl = promptUndoPill;
    liveRefs.promptUndoLabelEl = promptUndoLabel;
    filterPills.append(promptUndoPill);

    promptFilterBar.append(pSearchBox, filterPills);
    secPrompts.append(promptFilterBar);

    const findReplaceSlot = el('div', 'stm-fr-slot');
    liveRefs.findReplaceSlotEl = findReplaceSlot;
    secPrompts.append(findReplaceSlot);
    presetFindReplacePanel.mountInto(findReplaceSlot);

    // 内联「预设场景快照」面板（一键保存/恢复预设条目开关 + 可选全局世界书 / 全局正则 / 酒馆助手全局脚本）
    if (sceneSnapshotPanelOpen) {
      const snapBar = el('div', 'stm-cw-subdrawer stm-wi-snap-drawer stm-ps-snap-drawer');
      const snapHead = el('div', 'stm-wi-snap-head');
      snapHead.append(
        el('strong', 'stm-cw-sublabel', '预设场景快照（预设条目 + 可选世界书 / 正则 / 脚本）'),
      );
      const snapCloseBtn = el('button', 'stm-cw-mini-btn', '收起');
      snapCloseBtn.type = 'button';
      snapCloseBtn.addEventListener('click', () => {
        sceneSnapshotPanelOpen = false;
        renamingSceneSnapId = '';
        confirmDeleteSceneSnapId = '';
        renderBodyPreservingVaultScroll();
      });
      snapHead.append(snapCloseBtn);
      snapBar.append(snapHead);

      const curTargetSnap = resolveActiveEditTarget(getContext?.(), doc);
      const curOaiForSnap = curTargetSnap?.targetObj || null;
      const curTargetPresetName = curTargetSnap?.presetName || editingPresetName || activePreset || '';
      const curOrderedRes = curOaiForSnap ? readOrderedPromptEntries(curOaiForSnap) : null;
      const curOrderedForSnap = Array.isArray(curOrderedRes)
        ? curOrderedRes
        : Array.isArray(curOrderedRes?.entries)
          ? curOrderedRes.entries
          : [];
      const curEnabledPrompts = curOrderedForSnap.filter(e => e && e.enabled).length;
      const curPresetRegexLen = Array.isArray(curOaiForSnap?.extensions?.regex_scripts)
        ? curOaiForSnap.extensions.regex_scripts.filter(r => r && r.id).length
        : 0;
      const hostWorldAct = resolveWorldInfoActivationState({ getContext, doc });
      const curGlobalWorldCount = Array.isArray(hostWorldAct?.globalBooks)
        ? hostWorldAct.globalBooks.length
        : 0;
      const hostRegexInfo = readHostGlobalRegexScripts({ getContext });
      const curGlobalRegexTotal = hostRegexInfo.regexes?.length || 0;
      const curGlobalRegexOn = (hostRegexInfo.regexes || []).filter(r => r.enabled).length;
      const hostScriptsInfo = readHostTavernHelperGlobalScripts({ root: globalThis, getContext });
      const curGlobalScriptsTotal = hostScriptsInfo.scripts?.length || 0;
      const curGlobalScriptsOn = (hostScriptsInfo.scripts || []).filter(s => s.enabled).length;

      const scopeChecksRow = el('div', 'stm-ps-snap-checks');
      const makeScopeToggle = ({ label, checked, disabled = false, title = '', onChange }) => {
        const lbl = el('label', `stm-ps-snap-check${checked ? ' is-checked' : ''}${disabled ? ' is-disabled' : ''}`);
        if (title) lbl.title = title;
        const cb = el('input', 'stm-ps-snap-check-input');
        cb.type = 'checkbox';
        cb.checked = Boolean(checked);
        cb.disabled = Boolean(disabled);
        cb.addEventListener('change', () => {
          onChange(Boolean(cb.checked));
          renderBodyPreservingVaultScroll();
        });
        lbl.append(cb, el('span', '', label));
        return lbl;
      };
      scopeChecksRow.append(
        makeScopeToggle({
          label: `全局世界书 (${curGlobalWorldCount}本开)`,
          checked: snapIncludeGlobalWorlds,
          title: '保存并同步还原当前勾选的全局世界书开关',
          onChange: val => {
            snapIncludeGlobalWorlds = val;
          },
        }),
        makeScopeToggle({
          label: `全局正则 (${curGlobalRegexOn}/${curGlobalRegexTotal}开)`,
          checked: snapIncludeGlobalRegex,
          title: '保存并同步还原酒馆全局正则的启用/停用状态（适合不同状态栏切换）',
          onChange: val => {
            snapIncludeGlobalRegex = val;
          },
        }),
        makeScopeToggle({
          label: hostScriptsInfo.available
            ? `酒馆助手脚本 (${curGlobalScriptsOn}/${curGlobalScriptsTotal}开)`
            : '酒馆助手脚本 (未检测到)',
          checked: snapIncludeGlobalScripts && hostScriptsInfo.available,
          disabled: !hostScriptsInfo.available,
          title: hostScriptsInfo.available
            ? '保存并同步还原酒馆助手全局脚本开关（如小手机 / 状态栏 / 悬浮窗脚本）'
            : '当前环境未检测到酒馆助手 (JS-Slash-Runner)',
          onChange: val => {
            snapIncludeGlobalScripts = val;
          },
        }),
      );
      snapBar.append(scopeChecksRow);

      const willRecordParts = [
        `「${curTargetPresetName || '当前预设'}」条目开关（${curEnabledPrompts}/${curOrderedForSnap.length} 条开${curPresetRegexLen > 0 ? ` · ${curPresetRegexLen} 条预设正则` : ''}）`,
      ];
      if (snapIncludeGlobalWorlds) willRecordParts.push(`全局世界书 ${curGlobalWorldCount} 本`);
      if (snapIncludeGlobalRegex) willRecordParts.push(`全局正则 ${curGlobalRegexTotal} 条`);
      if (snapIncludeGlobalScripts && hostScriptsInfo.available) {
        willRecordParts.push(`助手脚本 ${curGlobalScriptsTotal} 个`);
      }
      snapBar.append(
        el(
          'small',
          'stm-cw-muted-note',
          `将记录：${willRecordParts.join(' + ')}。仅存开关 ID，不存全文，也会随伴侣一键导出备份。`,
        ),
      );

      const createRow = el('div', 'stm-wi-snap-create-row');
      const snapNameInput = el('input', 'stm-cw-input stm-wi-snap-input stm-ps-snap-input');
      snapNameInput.type = 'text';
      snapNameInput.placeholder = '输入快照名（如 状态栏A / 关小手机 / 极简纯文）…';
      snapNameInput.value = sceneSnapshotNameDraft;
      snapNameInput.addEventListener('input', () => {
        sceneSnapshotNameDraft = snapNameInput.value;
      });
      const saveSnapBtn = el('button', 'stm-cw-primary-btn stm-wi-snap-save-btn stm-ps-snap-save-btn', '存当前快照');
      saveSnapBtn.type = 'button';
      saveSnapBtn.disabled = applyingSceneSnapBusy;
      const doCaptureSceneSnap = async () => {
        if (applyingSceneSnapBusy) return;
        await flushPendingPersistIfAny();
        const latestTarget = resolveActiveEditTarget(getContext?.(), doc);
        const snap = capturePresetSceneSnapshot({
          name: sceneSnapshotNameDraft,
          presetName: latestTarget?.presetName || activePreset,
          oaiSettings: latestTarget?.targetObj || null,
          includeGlobalWorlds: snapIncludeGlobalWorlds,
          includeGlobalRegex: snapIncludeGlobalRegex,
          includeGlobalScripts: Boolean(snapIncludeGlobalScripts && hostScriptsInfo.available),
          getContext,
          doc,
          root: globalThis,
        });
        const res = upsertPresetSceneSnapshot(store.get().presetStudio || {}, snap);
        if (res.ok) {
          updatePresetStudioInStore(res.presetStudio);
          sceneSnapshotNameDraft = '';
          toastMessage(`已保存预设场景快照「${snap.name}」`, 'success');
          renderBodyPreservingVaultScroll();
        }
      };
      saveSnapBtn.addEventListener('click', () => {
        void doCaptureSceneSnap();
      });
      snapNameInput.addEventListener('keydown', evt => {
        if (evt.key === 'Enter') {
          evt.preventDefault();
          void doCaptureSceneSnap();
        }
      });
      createRow.append(snapNameInput, saveSnapBtn);
      snapBar.append(createRow);

      const allSnaps = [...savedSceneSnaps].sort((a, b) => {
        const aMatch = curTargetPresetName && a.presetName === curTargetPresetName ? 1 : 0;
        const bMatch = curTargetPresetName && b.presetName === curTargetPresetName ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
      });

      if (allSnaps.length === 0) {
        snapBar.append(
          el(
            'div',
            'stm-cw-empty-inline',
            '暂无已存预设场景快照。调好预设条目、状态栏正则或小手机脚本开关后点上方「存当前快照」，以后可一键切换不同玩法组合。',
          ),
        );
      } else {
        const snapListEl = el('div', 'stm-wi-snap-list');
        for (const snap of allSnaps) {
          const isForCurPreset = Boolean(curTargetPresetName && snap.presetName === curTargetPresetName);
          const pVals = Object.values(snap.promptStates || {});
          const pTotal = pVals.length;
          const pOn = pVals.filter(Boolean).length;
          const pRxTotal = Object.keys(snap.presetRegexStates || {}).length;
          const hasAnyGlobal = Boolean(
            snap.includeGlobalWorlds || snap.includeGlobalRegex || snap.includeGlobalScripts,
          );

          const card = el(
            'div',
            `stm-wi-snap-item stm-ps-snap-item${isForCurPreset ? ' is-current-book' : ''}`,
          );
          const infoRow = el('div', 'stm-wi-snap-item-top');

          if (renamingSceneSnapId === snap.id) {
            const rnInput = el('input', 'stm-cw-input stm-wi-snap-rename-input');
            rnInput.type = 'text';
            rnInput.value = renameSceneSnapDraft;
            rnInput.addEventListener('input', () => {
              renameSceneSnapDraft = rnInput.value;
            });
            const commitRename = () => {
              const res = renamePresetSceneSnapshot(
                store.get().presetStudio || {},
                snap.id,
                renameSceneSnapDraft,
              );
              if (res.ok) {
                updatePresetStudioInStore(res.presetStudio);
                toastMessage('已更新快照名称', 'success');
              }
              renamingSceneSnapId = '';
              renameSceneSnapDraft = '';
              renderBodyPreservingVaultScroll();
            };
            rnInput.addEventListener('keydown', evt => {
              if (evt.key === 'Enter') {
                evt.preventDefault();
                commitRename();
              } else if (evt.key === 'Escape') {
                renamingSceneSnapId = '';
                renameSceneSnapDraft = '';
                renderBodyPreservingVaultScroll();
              }
            });
            const okRnBtn = el('button', 'stm-cw-mini-btn is-accent', '保存');
            okRnBtn.type = 'button';
            okRnBtn.addEventListener('click', commitRename);
            const cancelRnBtn = el('button', 'stm-cw-mini-btn', '取消');
            cancelRnBtn.type = 'button';
            cancelRnBtn.addEventListener('click', () => {
              renamingSceneSnapId = '';
              renameSceneSnapDraft = '';
              renderBodyPreservingVaultScroll();
            });
            infoRow.append(rnInput, okRnBtn, cancelRnBtn);
          } else {
            const titleWrap = el('div', 'stm-wi-snap-title-wrap');
            titleWrap.append(el('span', 'stm-wi-snap-name', snap.name));
            if (isForCurPreset) {
              titleWrap.append(el('span', 'stm-wi-snap-badge is-cur', '当前预设'));
            } else if (snap.presetName) {
              titleWrap.append(el('span', 'stm-wi-snap-badge', snap.presetName));
            }
            const metaParts = [];
            if (pTotal > 0) metaParts.push(`条目 ${pOn}/${pTotal}开`);
            if (pRxTotal > 0) metaParts.push(`预设正则 ${pRxTotal}`);
            if (snap.includeGlobalWorlds) metaParts.push(`全局书 ${snap.globalBooks?.length || 0}`);
            if (snap.includeGlobalRegex) {
              const gRxVals = Object.values(snap.globalRegexStates || {});
              metaParts.push(`全局正则 ${gRxVals.filter(Boolean).length}/${gRxVals.length}`);
            }
            if (snap.includeGlobalScripts) {
              const gScVals = Object.values(snap.globalScriptStates || {});
              metaParts.push(`脚本 ${gScVals.filter(Boolean).length}/${gScVals.length}`);
            }
            titleWrap.append(el('span', 'stm-wi-snap-meta', metaParts.join(' · ')));
            infoRow.append(titleWrap);

            const miniOps = el('div', 'stm-wi-snap-mini-ops');
            const rnBtn = el('button', 'stm-cw-icon-btn');
            rnBtn.type = 'button';
            rnBtn.title = '重命名快照';
            rnBtn.append(createIconNode(doc, 'edit', 'stm-inline-svg'));
            rnBtn.addEventListener('click', () => {
              renamingSceneSnapId = snap.id;
              renameSceneSnapDraft = snap.name;
              confirmDeleteSceneSnapId = '';
              renderBodyPreservingVaultScroll();
            });

            if (confirmDeleteSceneSnapId === snap.id) {
              const delConfirmBtn = el('button', 'stm-cw-mini-btn is-danger', '确认删');
              delConfirmBtn.type = 'button';
              delConfirmBtn.addEventListener('click', () => {
                const res = deletePresetSceneSnapshot(store.get().presetStudio || {}, snap.id);
                if (res.ok) {
                  updatePresetStudioInStore(res.presetStudio);
                  toastMessage(`已删除快照「${snap.name}」`, 'info');
                }
                confirmDeleteSceneSnapId = '';
                renderBodyPreservingVaultScroll();
              });
              const delCancelBtn = el('button', 'stm-cw-mini-btn', '取消');
              delCancelBtn.type = 'button';
              delCancelBtn.addEventListener('click', () => {
                confirmDeleteSceneSnapId = '';
                renderBodyPreservingVaultScroll();
              });
              miniOps.append(delConfirmBtn, delCancelBtn);
            } else {
              const delBtn = el('button', 'stm-cw-icon-btn');
              delBtn.type = 'button';
              delBtn.title = '删除快照';
              delBtn.append(createIconNode(doc, 'trash', 'stm-inline-svg'));
              delBtn.addEventListener('click', () => {
                confirmDeleteSceneSnapId = snap.id;
                renamingSceneSnapId = '';
                renderBodyPreservingVaultScroll();
              });
              miniOps.append(rnBtn, delBtn);
            }
            infoRow.append(miniOps);
          }
          card.append(infoRow);

          const runApplyScene = async scope => {
            if (applyingSceneSnapBusy) return;
            applyingSceneSnapBusy = true;
            renderBodyPreservingVaultScroll();
            try {
              await flushPendingPersistIfAny();
              const res = await applyPresetSceneSnapshot(snap, {
                scope,
                getContext,
                store,
                doc,
                root: globalThis,
                syncHostPromptsImpl: opts => syncHostPromptsIfLive(opts),
              });
              if (!res.ok) {
                toastMessage(
                  res.presetMissing
                    ? `未找到预设「${snap.presetName}」（可能已删除）`
                    : '恢复预设场景快照失败',
                  'warning',
                );
                return;
              }
              const bits = [];
              if (res.switchedPreset) bits.push(`已切至「${res.presetName}」`);
              if (res.presetMissing) bits.push(`未找到预设「${res.presetName}」已跳过条目`);
              else if (res.promptsChanged > 0) bits.push(`条目调整 ${res.promptsChanged} 条`);
              if (res.presetRegexChanged > 0) bits.push(`预设正则 ${res.presetRegexChanged} 条`);
              if (res.globalWorldEnabled > 0 || res.globalWorldDisabled > 0) {
                bits.push(`全局书开${res.globalWorldEnabled}/关${res.globalWorldDisabled}`);
              }
              if (res.globalRegexEnabled > 0 || res.globalRegexDisabled > 0) {
                bits.push(`全局正则开${res.globalRegexEnabled}/关${res.globalRegexDisabled}`);
              }
              if (res.globalScriptEnabled > 0 || res.globalScriptDisabled > 0) {
                bits.push(`脚本开${res.globalScriptEnabled}/关${res.globalScriptDisabled}`);
              } else if (res.globalScriptUnavailable) {
                bits.push('未检测到酒馆助手已跳过脚本');
              }
              toastMessage(
                bits.length > 0
                  ? `已恢复快照「${snap.name}」：${bits.join('，')}`
                  : `快照「${snap.name}」与当前状态已一致`,
                'success',
              );
              inspectingPresetName = '';
              renderBodyPreservingVaultScroll();
            } catch (err) {
              toastMessage(err?.message || '恢复快照失败', 'error');
            } finally {
              applyingSceneSnapBusy = false;
              if (isOpen) renderBodyPreservingVaultScroll();
            }
          };

          const actRow = el('div', 'stm-wi-snap-actions');
          const applyAllBtn = el(
            'button',
            'stm-cw-mini-btn is-accent stm-ps-snap-apply-btn',
            hasAnyGlobal ? '一键恢复全部' : '一键恢复',
          );
          applyAllBtn.type = 'button';
          applyAllBtn.disabled = applyingSceneSnapBusy;
          applyAllBtn.addEventListener('click', () => {
            void runApplyScene('all');
          });
          actRow.append(applyAllBtn);

          if (hasAnyGlobal && pTotal > 0) {
            const applyPresetOnlyBtn = el('button', 'stm-cw-mini-btn', '仅恢复预设条目');
            applyPresetOnlyBtn.type = 'button';
            applyPresetOnlyBtn.disabled = applyingSceneSnapBusy;
            applyPresetOnlyBtn.addEventListener('click', () => {
              void runApplyScene('preset_only');
            });
            actRow.append(applyPresetOnlyBtn);
          }

          card.append(actRow);
          snapListEl.append(card);
        }
        snapBar.append(snapListEl);
      }
      secPrompts.append(snapBar);
    }

    const promptListWrap = el('div', 'stm-prompt-list');
    liveRefs.promptListWrap = promptListWrap;
    secPrompts.append(promptListWrap);
    renderPromptListOnly();

    // 底部原生高级预设面板兜底入口
    const footerBar = el('div', 'stm-preset-native-footer');
    const nativeBtn = el('button', 'stm-ghost-link');
    nativeBtn.type = 'button';
    nativeBtn.append(
      createIconNode(doc, 'sliders', 'stm-inline-svg'),
      el('span', '', '原生高级采样面板 ›'),
    );
    nativeBtn.addEventListener('click', async () => {
      await flushPendingPersistIfAny();
      close();
      openNativeDrawer('ai-config-button', { getContext });
      void flushDeferredNativePromptRender({ getContext, force: true });
    });
    footerBar.append(nativeBtn);
    secPrompts.append(footerBar);

    bodyEl.append(secPrompts);
    lastRenderedSignature = buildRefreshSignature(doc);
  }

  function ensureDom() {
    const doc = globalThis.document;
    if (!doc) return null;
    if (dockEl?.isConnected) return dockEl;

    dockEl = doc.getElementById('stm-preset-dock') || el('aside', 'stm-preset-dock');
    dockEl.id = 'stm-preset-dock';
    dockEl.setAttribute('role', 'region');
    dockEl.setAttribute('aria-label', '预设馆工作台');
    dockEl.hidden = !isOpen;
    dockEl.replaceChildren();

    const stopBubble = evt => evt.stopPropagation();
    dockEl.addEventListener('mousedown', stopBubble);
    dockEl.addEventListener('touchstart', stopBubble, { passive: true });

    // 隐藏多选预设文件导入器
    fileInputEl = el('input');
    fileInputEl.type = 'file';
    fileInputEl.accept = '.json,application/json';
    fileInputEl.multiple = true;
    fileInputEl.hidden = true;
    fileInputEl.addEventListener('change', async () => {
      const files = Array.from(fileInputEl.files || []);
      if (files.length === 0) return;

      await flushPendingPersistIfAny();
      const { imported, failed } = await importPresetItems(files, {
        getContext,
        selectFirstImported: false,
      });

      if (imported.length > 0) {
        updatePresetStudioInStore(
          recordPresetImportedAt(store.get().presetStudio, imported),
          { silent: true },
        );
        activeVaultTab = 'common';
        presetSearchQuery = '';
        recentImportNotice = {
          names: [...imported],
          primaryName: imported[0],
        };
        toastMessage(
          imported.length === 1
            ? `已导入预设「${imported[0]}」（当前预设保持不变）`
            : `已成功批量导入 ${imported.length} 套预设（当前预设保持不变）`,
          'success',
        );
        onPresetChanged?.();
      }
      if (failed.length > 0) {
        toastMessage(failed[0].error, 'warning');
      }
      if (isOpen) renderBody();
    });

    // 隐藏本地预设对比/缝合文件读取器（只读入内存对比/缝合，不写入酒馆预设库）
    stitchFileInputEl = el('input');
    stitchFileInputEl.type = 'file';
    stitchFileInputEl.accept = '.json,application/json';
    stitchFileInputEl.hidden = true;
    stitchFileInputEl.addEventListener('change', async () => {
      const file = stitchFileInputEl.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        let parsedRaw = null;
        try {
          parsedRaw = JSON.parse(text);
        } catch {
          parsedRaw = null;
        }
        if (isWorldbookJsonShape(parsedRaw)) {
          const wbRes = parseLocalWorldbookJsonForStitch(text, file.name);
          if (!wbRes.ok) {
            toastMessage(wbRes.error || '无法读取该世界书文件', 'warning');
            return;
          }
          stitchLocalWorldbook = { name: wbRes.name, bookData: wbRes.bookData };
          stitchSourceType = 'local_wb';
          stitchSubTab = 'stitch';
          stitchSelectedIds.clear();
          stitchPreviewId = '';
          diffExpandedKey = '';
          if (!stitchGroupNameDirty) {
            stitchGroupNameDraft = '';
          }
          toastMessage(`已载入本地世界书「${wbRes.name}」（仅用于挑条缝入预设，未导入世界书库）`, 'success');
          if (isOpen) renderStitchPanelOnly();
          return;
        }
        const res = parseLocalPresetJsonForStitch(text, file.name);
        if (!res.ok) {
          toastMessage(res.error || '无法读取该预设或世界书文件', 'warning');
          return;
        }
        stitchLocalPreset = { name: res.name, preset: res.preset };
        stitchSourceType = 'local';
        stitchSelectedIds.clear();
        stitchPreviewId = '';
        diffExpandedKey = '';
        if (!stitchGroupNameDirty) {
          stitchGroupNameDraft = '';
        }
        toastMessage(`已载入本地预设「${res.name}」（仅用于对比与缝合，未导入预设库）`, 'success');
        if (isOpen) renderStitchPanelOnly();
      } catch {
        toastMessage('读取本地 JSON 文件失败', 'warning');
      }
    });

    bodyEl = el('div', 'stm-dock-body stm-preset-dock-body');
    dockEl.append(fileInputEl, stitchFileInputEl, bodyEl);
    desktopLayout.mountInto(dockEl);
    doc.body.append(dockEl);

    if (cleanups.length === 0) {
      const markControlInteract = evt => {
        if (!isOpen || !dockEl) return;
        const t = evt?.target;
        const tag = String(t?.tagName || '').toUpperCase();
        if (
          (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') &&
          dockEl.contains(t)
        ) {
          lastControlInteractAt = Date.now();
        }
      };
      const onDocPointerDown = evt => {
        if (!isOpen || !dockEl) return;
        const target = evt.target;
        const elTarget =
          target && typeof target.closest === 'function' ? target : target?.parentElement;
        const path = typeof evt.composedPath === 'function' ? evt.composedPath() : null;
        if (
          (elTarget && dockEl.contains(elTarget)) ||
          (Array.isArray(path) && path.includes(dockEl))
        ) {
          pointerInsideDown = true;
          return;
        }
        // iOS WKWebView / 局部重绘防误关：已脱离 DOM 的目标节点、系统 <select>/键盘刚收起 360ms 内的飘移点击、或轻提示气泡均不得关闭预设馆
        if (elTarget && elTarget.isConnected === false) return;
        const now = Date.now();
        if (now - lastOpenedAt < 120 || now - lastControlInteractAt < 360) return;
        if (!elTarget || typeof elTarget.closest !== 'function') return;
        if (
          elTarget.closest(
            '.stm-topbar-preset, #ai-config-button > .drawer-toggle, .stm-fs-editor-overlay, #toast-container, .toast',
          )
        ) {
          return;
        }
        if (isExternalFloatingOverlayTarget(elTarget, dockEl)) {
          lastControlInteractAt = Date.now();
          return;
        }
        if (desktopLayout.shouldIgnoreOutsidePointerDown(elTarget)) {
          return;
        }
        close();
      };
      const onDocPointerUp = () => {
        if (!pointerInsideDown) return;
        pointerInsideDown = false;
        if (pendingRefreshAfterPointerUp && isOpen) {
          pendingRefreshAfterPointerUp = false;
          setTimeout(() => {
            if (isOpen && !pointerInsideDown && !doc.getElementById?.('stm-fs-editor-overlay')) {
              refresh();
            }
          }, 90);
        }
      };
      const onDocKeyDown = evt => {
        if (isOpen && evt.key === 'Escape') {
          if (promptDragState) {
            evt.stopPropagation();
            cancelPromptDrag();
            return;
          }
          if (doc.getElementById?.('stm-fs-editor-overlay')) {
            return;
          }
          if (renamingPresetName) {
            renamingPresetName = '';
            renderPresetListOnly();
            return;
          }
          if (desktopLayout.shouldIgnoreEscapeKey(doc.activeElement)) {
            return;
          }
          evt.stopPropagation();
          close();
        }
      };
      const onEntryLibraryChanged = () => {
        const counts = getEntryLibraryCounts(store);
        if (liveRefs.entryLibTabBadgeEl) {
          liveRefs.entryLibTabBadgeEl.textContent = `条目库 (${counts.total})`;
        }
        if (isOpen && !vaultListCollapsed && activeVaultTab === 'library' && liveRefs.entryLibWrap?.isConnected) {
          getEntryLibraryPanel(doc).renderInto(liveRefs.entryLibWrap);
        }
      };
      doc.addEventListener(ENTRY_LIBRARY_CHANGED_EVENT, onEntryLibraryChanged);
      doc.addEventListener('pointerdown', onDocPointerDown, true);
      doc.addEventListener('pointerup', onDocPointerUp, true);
      doc.addEventListener('pointercancel', onDocPointerUp, true);
      doc.addEventListener('focusin', markControlInteract, true);
      doc.addEventListener('focusout', markControlInteract, true);
      doc.addEventListener('change', markControlInteract, true);
      doc.addEventListener('keydown', onDocKeyDown, true);
      globalThis.addEventListener?.('resize', scheduleSheldBounds, { passive: true });
      cleanups.push(
        () => doc.removeEventListener(ENTRY_LIBRARY_CHANGED_EVENT, onEntryLibraryChanged),
        () => doc.removeEventListener('pointerdown', onDocPointerDown, true),
        () => doc.removeEventListener('pointerup', onDocPointerUp, true),
        () => doc.removeEventListener('pointercancel', onDocPointerUp, true),
        () => doc.removeEventListener('focusin', markControlInteract, true),
        () => doc.removeEventListener('focusout', markControlInteract, true),
        () => doc.removeEventListener('change', markControlInteract, true),
        () => doc.removeEventListener('keydown', onDocKeyDown, true),
        () => globalThis.removeEventListener?.('resize', scheduleSheldBounds),
      );
    }

    return dockEl;
  }

  function isPresetTakeoverEnabled() {
    const s = store.get();
    return Boolean(s.shellEnabled && s.modules.presets);
  }

  function scheduleRestoreOpenScroll(targetTop, expectedPreset) {
    const cleanTop = Math.max(0, Math.round(Number(targetTop) || 0));
    if (!bodyEl || cleanTop <= 0) return;
    const seq = ++openScrollRestoreSeq;
    const applyScroll = () => {
      if (!isOpen || !bodyEl || pointerInsideDown || seq !== openScrollRestoreSeq) return;
      if (expectedPreset && lastRenderedActivePreset && lastRenderedActivePreset !== expectedPreset) {
        return;
      }
      bodyEl.scrollTop = cleanTop;
    };
    applyScroll();
    const req = globalThis.requestAnimationFrame;
    if (typeof req === 'function') {
      req(() => {
        applyScroll();
        req(applyScroll);
      });
    }
  }

  function open({ resetScroll = false } = {}) {
    if (!isPresetTakeoverEnabled()) {
      openNativeDrawer('ai-config-button', { toggleIfOpen: true, getContext });
      return;
    }

    onBeforeOpen?.();
    store?.hydrate?.();
    closeAllNativeDrawers();
    ensureDom();
    isOpen = true;
    lastOpenedAt = Date.now();
    tokenAuditOpen = Boolean(store.get()?.presetStudio?.showEntryTokens);
    tokenSortDesc = false;
    confirmDeletePresetName = '';
    confirmDeletePromptId = '';
    renamingPresetName = '';

    const beforePrimeCharId = readOrderedPromptEntries(
      getContext?.()?.chatCompletionSettings || {},
    ).characterId;
    void primeHostOpenAiModule().then(mod => {
      if (mod && isOpen) {
        const afterPrimeCharId = readOrderedPromptEntries(
          getContext?.()?.chatCompletionSettings || {},
        ).characterId;
        if (afterPrimeCharId !== beforePrimeCharId) {
          renderPromptListOnly();
        } else {
          refreshPromptCounterHeader();
        }
      }
    });

    const hostState = getHostPresetState({ getContext });
    if (!autoSaver.hasPending()) {
      saveState = hostState.isGuiPreset
        ? { tone: 'warn', text: '仅内存（点另存建档）' }
        : { tone: 'idle', text: '保存' };
    }

    if (dockEl) {
      dockEl.hidden = false;
    }
    syncBoundsToSheldNow();
    renderBody();
    const curOpenPreset = lastRenderedActivePreset || hostState.activePreset || '';
    if (
      !resetScroll &&
      !assistantOpen &&
      lastClosedScrollTop > 0 &&
      curOpenPreset === lastClosedScrollPreset
    ) {
      scheduleRestoreOpenScroll(lastClosedScrollTop, curOpenPreset);
    } else if (bodyEl) {
      openScrollRestoreSeq += 1;
      bodyEl.scrollTop = 0;
    }
    onOpenStateChange?.(true);
  }

  function close() {
    if (!isOpen) return;
    if (bodyEl) {
      lastClosedScrollTop = Math.max(0, Math.round(Number(bodyEl.scrollTop) || 0));
      lastClosedScrollPreset =
        lastRenderedActivePreset || getHostPresetState({ getContext }).activePreset || '';
    }
    openScrollRestoreSeq += 1;
    cancelPromptDrag();
    flushTypingSync({ immediateRender: false });
    void autoSaver.flush();
    isOpen = false;
    pointerInsideDown = false;
    pendingRefreshAfterPointerUp = false;
    renamingPresetName = '';
    inspectingPresetName = '';
    inspectingPresetDraft = null;
    recentImportNotice = null;
    confirmDeletePresetName = '';
    confirmDeletePromptId = '';
    vaultBatchMode = false;
    vaultSelectedPresets.clear();
    confirmVaultBatchDelete = false;
    tokenSortDesc = false;
    stitchWorldbookCache.clear();
    stitchWorldbookLoadingName = '';
    stitchWorldbookError = '';
    if (dockEl) dockEl.hidden = true;
    bodyEl?.replaceChildren?.();
    liveRefs = {
      saveBadgeEl: null,
      paramSummaryEl: null,
      presetListWrap: null,
      bindCharListWrap: null,
      promptCountSpan: null,
      promptStatsSpan: null,
      promptGroupBtn: null,
      promptUndoPillEl: null,
      promptUndoLabelEl: null,
      promptRevertBtnEl: null,
      promptListWrap: null,
      stitchPanelWrap: null,
    };
    onOpenStateChange?.(false);
  }

  function toggle() {
    if (!isPresetTakeoverEnabled()) {
      openNativeDrawer('ai-config-button', { toggleIfOpen: true, getContext });
      return;
    }
    if (isOpen) close();
    else open();
  }

  function openAssistant() {
    if (!isPresetTakeoverEnabled()) {
      openNativeDrawer('ai-config-button', { toggleIfOpen: false, getContext });
      return;
    }
    assistantOpen = true;
    if (!isOpen) {
      open({ resetScroll: true });
    } else {
      renderBody();
    }
    if (bodyEl) {
      bodyEl.scrollTop = 0;
    }
    assistantPanel.focusInput();
  }

  function refresh() {
    if (!isPresetTakeoverEnabled()) {
      close();
      return;
    }
    if (!isOpen) return;
    syncBoundsToSheldNow();

    if (assistantOpen) {
      assistantPanel.syncStatus();
    }

    // 防打断保护：若用户正在面板内部的输入控件（INPUT / TEXTAREA / SELECT）编辑、自动保存挂起/落盘或助手正在请求中，且外部预设名未切换，跳过全量重建！
    const doc = globalThis.document;
    const activeEl = doc?.activeElement;
    const currentPreset = getHostPresetState({ getContext, doc }).activePreset;
    const isTypingInside =
      activeEl &&
      dockEl?.contains(activeEl) &&
      (activeEl.tagName === 'INPUT' ||
        activeEl.tagName === 'TEXTAREA' ||
        activeEl.tagName === 'SELECT');

    if (presetSwitchInFlight) {
      return;
    }

    if (
      (internalBusy ||
        manualSaveBusy ||
        Boolean(typingSyncTimer) ||
        autoSaver.hasPending() ||
        autoSaver.isSaving() ||
        assistantPanel.isBusy() ||
        isTypingInside) &&
      currentPreset === lastRenderedActivePreset
    ) {
      return;
    }

    // 状态签名未变时零 DOM 重建：彻底杜绝酒馆或第三方扩展高频触发 SETTINGS_UPDATED 导致预设列表滚动条弹回顶部或拖滑块脱手！
    const nextSig = buildRefreshSignature(doc);
    if (nextSig === lastRenderedSignature) {
      return;
    }

    // 用户正按住鼠标拖动滑块或操作面板期间暂缓销毁重建，待松手后无感补刷并保留滚动位
    if (pointerInsideDown) {
      pendingRefreshAfterPointerUp = true;
      return;
    }

    renderBodyPreservingVaultScroll();
  }

  function markTokensStale() {
    markNativeTokensPending();
    if (isOpen) {
      refreshPromptCounterHeader();
    }
  }

  function handlePromptTokensReady() {
    clearNativeTokensPending();
    if (isOpen) {
      if (tokenAuditOpen) {
        renderPromptListOnly();
      } else {
        refreshPromptCounterHeader();
      }
    }
  }

  function destroy() {
    cancelPromptDrag();
    clearPostGroupGuardTimers();
    clearNativeTokensPending();
    if (typingSyncTimer) {
      clearTimeout(typingSyncTimer);
      typingSyncTimer = 0;
    }
    typingPendingPromptId = '';
    if (presetTokenTimer) {
      clearTimeout(presetTokenTimer);
      presetTokenTimer = 0;
    }
    presetTokenCalcSeq += 1;
    assistantPanel.destroy();
    if (autoSaver.hasPending()) {
      void autoSaver.flush();
    } else {
      autoSaver.cancel();
    }
    if (boundsRaf) {
      if (typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(boundsRaf);
      } else {
        clearTimeout(boundsRaf);
      }
      boundsRaf = 0;
    }
    while (cleanups.length) {
      const off = cleanups.pop();
      off?.();
    }
    desktopLayout.destroy();
    isOpen = false;
    assistantOpen = false;
    dockEl?.remove();
    dockEl = null;
    bodyEl = null;
    fileInputEl = null;
  }

  return {
    isOpen: () => isOpen,
    getDesktopLayout: () => desktopLayout.getLayout(),
    open,
    openAssistant,
    close,
    toggle,
    refresh,
    markTokensStale,
    handlePromptTokensReady,
    scheduleAutoPersistIfLive: () => {
      if (!inspectingPresetName) {
        scheduleAutoPersist();
      }
    },
    flushPendingSave: flushPendingPersistIfAny,
    saveNow: manualSaveCurrentPreset,
    destroy,
  };
}
