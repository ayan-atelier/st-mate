/**
 * SillyTavern 伴侣 (st-mate) · 独立「美化管理」工作台浮窗 (#stm-theme-studio-dialog)
 *
 * 体验准则：
 * 1. 首页（书架）与聊内双端随时可进：不再受限于聊内 Aa 顶栏按钮，从「伴侣设置 → 配套组件 → 美化管理」或「Aa → 主题管理」均可一步直达；
 * 2. 「主题库」页签：支持本地导入美化 .json 自动弹出「装前冲突体检单」（0 Token 毫秒级大白话避雷）、一键切换、已装主题随时体检、自定义分组与收藏、配套背景图/酒馆助手脚本/全局正则联动、改名/导出/安全删除；
 * 3. 「角色写美化」页签：独立副通道（零污染主聊天记录），拉当前正在聊或任意指定角色按人设口吻为你现写一套合规美化，自动过冲突体检并支持「实时预览 + 收起看实景浮条 + 一键保存/绑卡 + 无损还原」；
 * 4. 搜索框与输入框挂载在列表容器之外，中文输入法打字绝不失焦；全套 1.5px 纯色细线图标（零彩色 Emoji）。
 */

import {
  MOON_NOTE_THEME_META,
  MOON_NOTE_THEME_MODES,
  applyMoonNoteTheme,
  applySessionThemeObjectToHost,
  getSessionImportedTheme,
  isSessionThemeRegisteredInHost,
  listSavedMoonNoteThemes,
  removeSavedMoonNoteThemes,
} from '../core/companion-kit.js?v=1.0.98';
import { hasActiveChatSelection } from '../core/env.js?v=1.0.8';
import { createIconNode, svgMarkup } from '../core/icons.js?v=1.0.8';
import { MAX_THEME_GROUPS, normalizeAppearanceStudio } from '../core/schema.js?v=1.1.69';
import { toastMessage } from '../shell/host-actions.js?v=1.0.8';
import { readSecretsMap } from './api-backend.js?v=1.0.89';
import {
  requestAssistantCompletion,
  resolveAssistantRuntimeChannel,
} from './assistant-core.js?v=1.1.44';
import { readSmartGroupsThemeGroups } from './preset-backend.js?v=1.1.24';
import {
  HOST_TRANSPARENT_BACKGROUND_FILE,
  createThemeGroup,
  deleteThemeGroup,
  fetchHostBackgroundLibrary,
  flushHostSettingsNow,
  formatCompanionSyncToastNote,
  formatHostBackgroundLabel,
  getAppearanceBindingForEntity,
  getHostThemeState,
  getThemeCompanionBinding,
  readHostBackgroundLibraryFromDom,
  readHostGlobalRegexScripts,
  readHostTavernHelperGlobalScripts,
  recordManualGlobalThemeSwitch,
  renameThemeGroup,
  resolveEffectiveThemeGroups,
  selectHostThemeByName,
  setBoundThemeForEntity,
  setThemeCompanionAutoSync,
  setThemeCompanionBackground,
  syncThemeCompanionsForActiveTheme,
  toggleFavoriteTheme,
  toggleThemeCompanionRegex,
  toggleThemeCompanionScript,
  toggleThemeInGroup,
} from './theme-binding.js?v=1.1.66';
import {
  CHARACTER_THEME_QUICK_PROMPTS,
  DEFAULT_THEME_LAYOUT_ID,
  THEME_LAYOUT_TEMPLATES,
  THEME_TONE_PREFERENCES,
  applyLayoutTemplateToTheme,
  applyTemporaryThemePreview,
  buildActiveThemeSnapshotFromContext,
  buildCharacterThemeWriterMessages,
  buildCharacterThemeWriterSystemPrompt,
  captureLiveThemeSnapshot,
  cleanThemeFileName,
  collectRuntimeConflictEnv,
  deleteThemeFromHost,
  exportThemeToFile,
  extractAvatarPaletteColors,
  extractThemeColorSwatches,
  fetchHostThemeCatalog,
  getThemeLayoutTemplate,
  listAvailableThemeCharacters,
  listBoundEntitiesForTheme,
  parseCharacterThemeWriterResponse,
  parseThemeJsonFileText,
  renameThemeInHost,
  restoreLiveThemeSnapshot,
  saveThemeToHost,
  scanThemeConflicts,
  unbindThemeFromEntityKey,
} from './theme-studio-backend.js?v=1.1.69';

function formatByteLabel(bytes = 0) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  return `${(n / 1024).toFixed(1)} KB`;
}

export function createThemeStudioModal({
  getContext,
  store,
  baselineTracker = null,
  onBeforeOpen = null,
  onOpenStateChange = null,
  onAppearanceChanged = null,
  onOpenApiDock = null,
  fetchImpl = (...args) => globalThis.fetch?.(...args),
} = {}) {
  let dialogEl = null;
  let previewBarEl = null;
  let fileInputEl = null;

  // 头部与页签节点引用
  let headerStatusPillEl = null;
  let tabLibraryBtn = null;
  let tabWriterBtn = null;
  let libraryPaneEl = null;
  let writerPaneEl = null;

  // 主题库内部常驻控件引用（确保搜索输入绝不失焦）
  let importBtnEl = null;
  let syncToggleBtn = null;
  let groupMgrBtn = null;
  let batchModeBtn = null;
  let importBoxSlotEl = null;
  let groupMgrSlotEl = null;
  let batchBarSlotEl = null;
  let searchInputEl = null;
  let filterBarEl = null;
  let listSlotEl = null;

  // 角色写美化内部常驻控件引用
  let writerCharAvatarEl = null;
  let writerCharSelectEl = null;
  let writerChannelBtn = null;
  let writerClearBtn = null;
  let writerLayoutBarEl = null;
  let writerLayoutDescEl = null;
  let writerStageEl = null;
  let writerInputEl = null;
  let writerSendBtn = null;

  // 状态机
  let activeTab = 'library'; // 'library' | 'writer'
  let loadingCatalog = false;
  let catalogLoadSeq = 0;
  let themeNames = [];
  let themesByName = new Map();
  let activeThemeName = '';
  const sessionImportedThemes = new Set(); // 记录本会话导入/新建的主题名，切换时兜底同步内存
  const scanCache = new Map(); // themeName -> scanResult

  // 主题库视图状态
  let searchQuery = '';
  let activeFilter = 'all'; // 'all' | 'fav' | 'linked' | '__uncategorized__' | groupId
  let groupMgrOpen = false;
  let moonNoteBusy = false;
  let moonNoteRemoveConfirm = false;
  let newGroupDraft = '';
  let groupMgrSearchQuery = '';
  let renamingGroupId = '';
  let renameGroupDraft = '';
  let expandedCard = { theme: '', panel: '' }; // panel: 'scan' | 'group' | 'companion' | 'more'
  let renamingThemeName = '';
  let renameThemeDraft = '';
  let confirmDeleteTheme = '';
  let busyThemeName = '';
  let batchMode = false;
  const batchSelectedThemes = new Set();
  let batchConfirmDelete = false;
  let batchDeleting = false;
  let batchImporting = false;
  let batchMoveGroupId = '';
  let cachedBackgroundFiles = [];
  let loadingBackgrounds = false;
  let bgFetchForTheme = '';

  // 导入前冲突体检单状态
  let pendingImport = null; // { theme, draftName, scan, fileName, saving }

  // 角色写美化状态
  let availableChars = [];
  let selectedCharId = '';
  let selectedLayoutId = DEFAULT_THEME_LAYOUT_ID;
  let selectedTonePref = 'auto';
  let writerTurns = []; // Array<{ id, userText, reply, hasTheme, layoutId, theme, draftName, scan, autoFixes, scanExpanded }>
  let writerBusy = false;
  let writerAbortController = null;
  let writerStreamChars = 0;
  let writerSavingId = '';

  // 实时预览 & 收起看实景状态
  let previewBaselineSnapshot = null;
  let activePreviewTurnId = '';
  let activePreviewTheme = null;
  let isPeekMode = false;

  function el(tag, className = '', text = '') {
    const node = globalThis.document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function isDialogOpen() {
    return Boolean(dialogEl && (dialogEl.open || dialogEl.hasAttribute?.('open')));
  }

  function isOpen() {
    return isDialogOpen() || Boolean(isPeekMode && previewBarEl);
  }

  function updateAppearanceStudio(nextStudio) {
    store.update({ appearanceStudio: normalizeAppearanceStudio(nextStudio) }, { silent: true });
    onAppearanceChanged?.();
  }

  function getActiveChatEntityInfo() {
    const ctx = getContext?.();
    if (!hasActiveChatSelection(ctx)) return { active: false, name: '' };
    if (ctx?.groupId !== undefined && ctx?.groupId !== null && String(ctx.groupId).trim() !== '') {
      const grp = Array.isArray(ctx.groups)
        ? ctx.groups.find(g => String(g?.id) === String(ctx.groupId))
        : null;
      return { active: true, name: String(grp?.name || '当前群聊').trim() };
    }
    const ch = Array.isArray(ctx?.characters) ? ctx.characters[Number(ctx.characterId)] : null;
    return { active: true, name: String(ch?.name || '当前角色').trim() };
  }

  function getSelectedCharacter() {
    if (selectedCharId) {
      const hit = availableChars.find(c => c.id === selectedCharId);
      if (hit) return hit;
    }
    return availableChars[0] || null;
  }

  function refreshHeaderStatusPill() {
    if (!headerStatusPillEl) return;
    if (activePreviewTheme) {
      headerStatusPillEl.textContent = `预览中：${activePreviewTheme.name || '草稿美化'}`;
      headerStatusPillEl.classList.add('is-preview');
    } else {
      const host = getHostThemeState({ getContext });
      activeThemeName = host.activeTheme || activeThemeName;
      headerStatusPillEl.textContent = activeThemeName ? `当前：${activeThemeName}` : '未检测到主题';
      headerStatusPillEl.classList.remove('is-preview');
    }
  }

  function removePreviewBar() {
    if (previewBarEl) {
      previewBarEl.remove();
      previewBarEl = null;
    }
    isPeekMode = false;
  }

  function cancelLivePreview({ silent = false } = {}) {
    const hadPreview = Boolean(previewBaselineSnapshot || activePreviewTheme);
    removePreviewBar();
    if (previewBaselineSnapshot) {
      restoreLiveThemeSnapshot(previewBaselineSnapshot, { getContext });
      previewBaselineSnapshot = null;
    }
    activePreviewTurnId = '';
    activePreviewTheme = null;
    refreshHeaderStatusPill();
    if (hadPreview) {
      onAppearanceChanged?.();
      if (!silent) {
        toastMessage('已还原为原来的美化主题', 'info');
      }
    }
  }

  function startLivePreviewForTurn(turn, { enterPeek = false } = {}) {
    if (!turn?.theme) return;
    if (!previewBaselineSnapshot) {
      previewBaselineSnapshot = captureLiveThemeSnapshot({ getContext });
    }
    const draftCopy = {
      ...turn.theme,
      name: cleanThemeFileName(turn.draftName || turn.theme.name, '定制美化'),
    };
    applyTemporaryThemePreview(draftCopy);
    activePreviewTurnId = turn.id;
    activePreviewTheme = draftCopy;
    refreshHeaderStatusPill();
    onAppearanceChanged?.();

    if (enterPeek) {
      enterPeekPreviewMode();
    } else {
      renderWriterStage();
      toastMessage(`正在实时预览「${draftCopy.name}」，点「收起看实景」可完整查看页面`, 'info');
    }
  }

  function enterPeekPreviewMode() {
    if (!activePreviewTheme) return;
    const doc = globalThis.document;
    isPeekMode = true;
    // 临时隐藏浮窗本身，保留全部对话与状态
    if (dialogEl?.open) {
      try {
        dialogEl.close();
      } catch {
        dialogEl.removeAttribute('open');
      }
    } else if (dialogEl) {
      dialogEl.removeAttribute('open');
    }

    if (previewBarEl) {
      previewBarEl.remove();
      previewBarEl = null;
    }

    const bar = el('div', 'stm-theme-preview-bar');
    bar.id = 'stm-theme-preview-bar';

    const left = el('div', 'stm-ts-peek-info');
    left.append(
      createIconNode(doc, 'eye', 'stm-inline-svg'),
      el('span', 'stm-ts-peek-title', `正在预览：${activePreviewTheme.name || '草稿美化'}`),
    );

    const actions = el('div', 'stm-ts-peek-actions');
    const backBtn = el('button', 'stm-pill-btn is-primary', '返回继续调');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      removePreviewBar();
      showDialogElement();
      activeTab = 'writer';
      syncTabVisibility();
      renderWriterStage();
    });

    const saveBtn = el('button', 'stm-pill-btn', '保存并启用');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', () => {
      const targetTurn = writerTurns.find(t => t.id === activePreviewTurnId);
      if (targetTurn) {
        void handleSaveWriterTurn(targetTurn, { bindToActiveCard: false, fromPeek: true });
      }
    });

    const revertBtn = el('button', 'stm-pill-btn', '还原');
    revertBtn.type = 'button';
    revertBtn.addEventListener('click', () => {
      cancelLivePreview();
      showDialogElement();
      activeTab = 'writer';
      syncTabVisibility();
      renderWriterStage();
    });

    actions.append(backBtn, saveBtn, revertBtn);
    bar.append(left, actions);
    doc.body?.appendChild?.(bar);
    previewBarEl = bar;
    onOpenStateChange?.(true);
  }

  function showDialogElement() {
    if (!dialogEl) return;
    if (typeof dialogEl.showModal === 'function') {
      try {
        if (!dialogEl.open) dialogEl.showModal();
      } catch {
        dialogEl.setAttribute('open', '');
      }
    } else {
      dialogEl.setAttribute('open', '');
    }
  }

  function close({ restorePreview = true } = {}) {
    const wasOpen = isOpen();
    bgFetchForTheme = '';
    if (writerAbortController) {
      try {
        writerAbortController.abort();
      } catch {
        // ignore
      }
      writerAbortController = null;
      writerBusy = false;
    }
    if (restorePreview && (previewBaselineSnapshot || activePreviewTheme)) {
      cancelLivePreview({ silent: false });
    } else {
      removePreviewBar();
    }
    pendingImport = null;
    renamingThemeName = '';
    confirmDeleteTheme = '';
    batchMode = false;
    batchSelectedThemes.clear();
    batchConfirmDelete = false;
    batchMoveGroupId = '';

    if (dialogEl?.open) {
      try {
        dialogEl.close();
      } catch {
        dialogEl.removeAttribute('open');
      }
    } else if (dialogEl) {
      dialogEl.removeAttribute('open');
    }
    listSlotEl?.replaceChildren?.();
    importBoxSlotEl?.replaceChildren?.();
    groupMgrSlotEl?.replaceChildren?.();
    batchBarSlotEl?.replaceChildren?.();

    if (wasOpen) {
      onOpenStateChange?.(false);
    }
  }

  async function reloadCatalog({ clearScanCache = false } = {}) {
    const seq = ++catalogLoadSeq;
    loadingCatalog = true;
    if (clearScanCache) scanCache.clear();
    renderLibraryListOnly();
    try {
      const res = await fetchHostThemeCatalog({ getContext, fetchImpl });
      if (seq !== catalogLoadSeq) return;
      activeThemeName = res.activeTheme;
      themeNames = [...res.themeNames];
      themesByName = res.themesByName;
      // 为当前主题列表中已存在、但服务端响应尚未返回完整 JSON 的本会话导入主题补全对象数据
      for (const tName of themeNames) {
        if (!themesByName.has(tName)) {
          const cachedSession = getSessionImportedTheme(tName);
          if (cachedSession) themesByName.set(tName, cachedSession);
        }
      }
    } catch {
      if (seq !== catalogLoadSeq) return;
      const host = getHostThemeState({ getContext });
      activeThemeName = host.activeTheme;
      themeNames = host.themeNames;
    } finally {
      if (seq === catalogLoadSeq) {
        loadingCatalog = false;
        refreshHeaderStatusPill();
        renderLibraryHeaderControls();
        renderLibraryFilterPills();
        renderLibraryListOnly();
      }
    }
  }

  function getOrComputeThemeScan(themeName) {
    const name = String(themeName || '').trim();
    if (!name) return null;
    if (scanCache.has(name)) return scanCache.get(name);
    let themeObj = themesByName.get(name);
    if (!themeObj && name === activeThemeName) {
      themeObj = buildActiveThemeSnapshotFromContext({ getContext });
      if (themeObj) themesByName.set(name, themeObj);
    }
    if (!themeObj) return null;
    const env = collectRuntimeConflictEnv({ getContext, store });
    const res = scanThemeConflicts(themeObj, env);
    scanCache.set(name, res);
    return res;
  }

  async function handleSwitchTheme(targetName) {
    const doc = globalThis.document;
    const target = String(targetName || '').trim();
    if (!target) return;
    if (previewBaselineSnapshot || activePreviewTheme) {
      cancelLivePreview({ silent: true });
    }

    busyThemeName = target;
    renderLibraryListOnly();
    try {
      const cachedObj = themesByName.get(target);
      const sessionObj = getSessionImportedTheme(target) || (sessionImportedThemes.has(target) ? cachedObj : null);
      let ok = false;
      if (sessionObj && !isSessionThemeRegisteredInHost(target)) {
        const directRes = await applySessionThemeObjectToHost(sessionObj, target, {
          getContext,
          doc,
          registerInHostMemory: true,
        });
        if (directRes?.ok) {
          await flushHostSettingsNow({ getContext, doc });
          ok = true;
        }
      } else {
        const res = selectHostThemeByName(target, {
          getContext,
          doc,
          force: true,
          onAsyncApplied: () => {
            onAppearanceChanged?.();
            refreshHeaderStatusPill();
            renderLibraryListOnly();
          },
        });
        ok = Boolean(res?.ok);
        if (!ok && cachedObj) {
          const saveRes = await saveThemeToHost(cachedObj, {
            getContext,
            fetchImpl,
            doc,
            activate: true,
          });
          ok = Boolean(saveRes?.ok);
        }
      }

      if (!ok) {
        toastMessage(`切换到「${target}」失败，请刷新页面后重试`, 'warning');
        return;
      }

      activeThemeName = target;
      recordManualGlobalThemeSwitch({
        getContext,
        store,
        themeName: target,
        baselineTracker,
      });
      const syncRes = syncThemeCompanionsForActiveTheme({
        getContext,
        store,
        activeThemeOverride: target,
      });
      const note = formatCompanionSyncToastNote(syncRes);
      onAppearanceChanged?.();
      refreshHeaderStatusPill();
      toastMessage(note ? `已切换至「${target}」，并${note}` : `已切换至「${target}」`, 'success');
    } catch (err) {
      toastMessage(err?.message || `切换主题失败`, 'error');
    } finally {
      busyThemeName = '';
      renderLibraryListOnly();
    }
  }

  function buildConflictReportNode(scan, { showAutoFixes = [] } = {}) {
    const doc = globalThis.document;
    const box = el('div', `stm-ts-scan-report is-${scan.level}`);

    const head = el('div', 'stm-ts-scan-head');
    const badge = el('span', `stm-ts-scan-badge is-${scan.level}`);
    badge.append(
      createIconNode(doc, scan.level === 'safe' ? 'shield' : 'alert', 'stm-inline-svg'),
      el('span', '', scan.badgeLabel),
    );
    const metaParts = [
      scan.stats.toneLabel,
      `CSS ${formatByteLabel(scan.stats.cssBytes)}`,
    ];
    if (scan.stats.importCount > 0) {
      metaParts.push(`${scan.stats.importCount} 条外链`);
    }
    head.append(badge, el('span', 'stm-ts-scan-meta', metaParts.join(' · ')));
    box.append(head);

    box.append(el('div', 'stm-ts-scan-summary', scan.summaryLine));

    if (Array.isArray(showAutoFixes) && showAutoFixes.length > 0) {
      const fixBox = el('div', 'stm-ts-autofix-note');
      fixBox.textContent = `已自动净化：${showAutoFixes.join('；')}`;
      box.append(fixBox);
    }

    if (scan.findings.length > 0) {
      const list = el('div', 'stm-ts-findings-list');
      for (const f of scan.findings) {
        const row = el('div', `stm-ts-finding-item is-${f.level}`);
        const rowTop = el('div', 'stm-ts-finding-top');
        const levelTag =
          f.level === 'danger' ? '高风险' : f.level === 'warn' ? '需留意' : '小提示';
        rowTop.append(
          el('span', `stm-ts-finding-tag is-${f.level}`, levelTag),
          el('strong', 'stm-ts-finding-title', f.title),
        );
        row.append(rowTop);
        row.append(el('div', 'stm-ts-finding-desc', f.summary));
        if (f.suggestion) {
          row.append(el('div', 'stm-ts-finding-tip', `建议：${f.suggestion}`));
        }
        list.append(row);
      }
      box.append(list);
    }

    return box;
  }

  function buildSwatchDotsNode(themeObj) {
    const meta = extractThemeColorSwatches(themeObj);
    const wrap = el('span', 'stm-ts-swatches');
    if (meta.swatches.length === 0) {
      wrap.append(el('span', 'stm-ts-swatch-dot is-empty'));
      return wrap;
    }
    for (const s of meta.swatches.slice(0, 4)) {
      const dot = el('span', 'stm-ts-swatch-dot');
      dot.style.background = s.color;
      dot.title = `${s.label}: ${s.color}`;
      wrap.append(dot);
    }
    return wrap;
  }

  // ===========================================================================
  // Tab 1: 主题库渲染与操作
  // ===========================================================================

  function renderLibraryHeaderControls() {
    const studio = normalizeAppearanceStudio(store.get().appearanceStudio);
    const autoSyncOn = studio.companionAutoSync !== false;
    if (syncToggleBtn) {
      syncToggleBtn.classList.toggle('is-on', autoSyncOn);
      syncToggleBtn.setAttribute('aria-pressed', String(autoSyncOn));
      const labelEl = syncToggleBtn.querySelector('.stm-ts-sync-label');
      if (labelEl) labelEl.textContent = autoSyncOn ? '联动：开' : '联动：关';
    }
    if (groupMgrBtn) {
      groupMgrBtn.classList.toggle('is-active', groupMgrOpen);
      const labelEl = groupMgrBtn.querySelector('.stm-ts-grpmgr-label');
      if (labelEl) {
        labelEl.textContent =
          studio.themeGroups.length > 0 ? `分组 (${studio.themeGroups.length})` : '管理分组';
      }
    }
    if (batchModeBtn) {
      batchModeBtn.classList.toggle('is-active', batchMode);
      batchModeBtn.setAttribute('aria-pressed', String(batchMode));
      const labelEl = batchModeBtn.querySelector('.stm-ts-batch-label');
      if (labelEl) {
        labelEl.textContent = batchMode ? '退出批量' : '批量管理';
      }
    }
    if (importBtnEl) {
      importBtnEl.disabled = batchImporting;
      const labelEl = importBtnEl.querySelector('.stm-ts-import-label');
      if (labelEl) {
        labelEl.textContent = batchImporting ? '批量导入中…' : '导入美化 (.json)';
      }
    }
    renderPendingImportBox();
    renderGroupManagerBox();
    renderBatchManageBar();
  }

  function computeVisibleThemeNames() {
    const ctx = getContext?.();
    const studio = normalizeAppearanceStudio(store.get().appearanceStudio);
    const smartGroupsFallback = readSmartGroupsThemeGroups(ctx, themeNames);
    const groupsState = resolveEffectiveThemeGroups({
      appearanceStudio: studio,
      themeNames,
      fallbackGroupsState: smartGroupsFallback,
    });
    const q = searchQuery.trim().toLowerCase();

    let visible = [...themeNames];
    if (activeFilter === 'fav') {
      visible = visible.filter(n => groupsState.favoriteSet.has(n));
    } else if (activeFilter === 'linked') {
      visible = visible.filter(n => getThemeCompanionBinding(studio, n).totalCount > 0);
    } else if (activeFilter === '__uncategorized__') {
      const uncSet = new Set(groupsState.uncategorized);
      visible = visible.filter(n => uncSet.has(n));
    } else if (activeFilter !== 'all') {
      const grp = groupsState.groups.find(g => g.id === activeFilter);
      const memSet = new Set(grp?.members || []);
      visible = visible.filter(n => memSet.has(n));
    }

    if (q) {
      visible = visible.filter(n => n.toLowerCase().includes(q));
    }

    visible.sort((a, b) => {
      if (a === activeThemeName && b !== activeThemeName) return -1;
      if (b === activeThemeName && a !== activeThemeName) return 1;
      const favA = groupsState.favoriteSet.has(a);
      const favB = groupsState.favoriteSet.has(b);
      if (favA && !favB) return -1;
      if (favB && !favA) return 1;
      return 0;
    });

    return { visible, studio, groupsState };
  }

  async function handleBatchImportThemeFiles(files) {
    if (batchImporting || !Array.isArray(files) || files.length === 0) return;
    batchImporting = true;
    pendingImport = null;
    activeTab = 'library';
    syncTabVisibility();
    renderLibraryHeaderControls();

    const env = collectRuntimeConflictEnv({ getContext, store });
    let importedCount = 0;
    let warnCount = 0;
    const failedNames = [];

    try {
      for (const file of files) {
        const fileName = String(file?.name || 'theme.json');
        try {
          const text = await file.text();
          const parsedRes = parseThemeJsonFileText(text, fileName);
          if (!parsedRes.ok || !parsedRes.theme) {
            failedNames.push(fileName);
            continue;
          }
          const scan = scanThemeConflicts(parsedRes.theme, env);
          if (scan.level === 'danger' || scan.level === 'warn') {
            warnCount += 1;
          }
          const res = await saveThemeToHost(parsedRes.theme, {
            getContext,
            fetchImpl,
            activate: false,
          });
          const savedName = res?.name || parsedRes.theme.name;
          const savedTheme = { ...parsedRes.theme, name: savedName };
          themesByName.set(savedName, savedTheme);
          sessionImportedThemes.add(savedName);
          if (!themeNames.includes(savedName)) {
            themeNames = [savedName, ...themeNames];
          }
          scanCache.set(savedName, scan);
          importedCount += 1;
        } catch {
          failedNames.push(fileName);
        }
      }
    } finally {
      batchImporting = false;
    }

    refreshHeaderStatusPill();
    renderLibraryHeaderControls();
    renderLibraryFilterPills();
    renderLibraryListOnly();

    if (importedCount > 0) {
      const parts = [`已批量导入 ${importedCount} 套美化主题（当前使用中主题未受影响）`];
      if (warnCount > 0) {
        parts.push(`其中 ${warnCount} 套含兼容提醒，可在列表点「体检」查看`);
      }
      if (failedNames.length > 0) {
        parts.push(`${failedNames.length} 个文件跳过：${failedNames.slice(0, 3).join('、')}`);
      }
      toastMessage(parts.join('；'), failedNames.length > 0 ? 'warning' : 'success');
    } else {
      toastMessage(
        failedNames.length > 0
          ? `未导入有效美化文件（${failedNames.slice(0, 3).join('、')} 解析失败）`
          : '未读取到有效的美化 .json 文件',
        'warning',
      );
    }
  }

  function renderBatchManageBar() {
    if (!batchBarSlotEl) return;
    batchBarSlotEl.replaceChildren();
    if (!batchMode) return;

    // 清理已被移除或正在使用的主题，防止误删当前主题
    for (const name of [...batchSelectedThemes]) {
      if (!themeNames.includes(name) || name === activeThemeName) {
        batchSelectedThemes.delete(name);
      }
    }

    const { visible, studio } = computeVisibleThemeNames();
    const selectableVisible = visible.filter(n => n !== activeThemeName);
    const allVisibleSelected =
      selectableVisible.length > 0 && selectableVisible.every(n => batchSelectedThemes.has(n));
    const selectedCount = batchSelectedThemes.size;

    const bar = el('div', 'stm-ts-batch-bar');
    const topRow = el('div', 'stm-ts-batch-top');

    const countWrap = el('div', 'stm-ts-batch-count-wrap');
    countWrap.append(
      el('strong', 'stm-ts-batch-count', `已选 ${selectedCount} 套`),
      el('span', 'stm-ts-batch-tip', '当前使用中的主题默认受保护不参与批量删除'),
    );

    const actions = el('div', 'stm-ts-batch-actions');

    const selectAllBtn = el(
      'button',
      'stm-ts-chip-btn stm-ts-batch-select-all',
      allVisibleSelected ? '取消全选' : `全选当前 (${selectableVisible.length})`,
    );
    selectAllBtn.type = 'button';
    selectAllBtn.disabled = batchDeleting || selectableVisible.length === 0;
    selectAllBtn.addEventListener('click', () => {
      batchConfirmDelete = false;
      if (allVisibleSelected) {
        for (const name of selectableVisible) batchSelectedThemes.delete(name);
      } else {
        for (const name of selectableVisible) batchSelectedThemes.add(name);
      }
      renderBatchManageBar();
      renderLibraryListOnly();
    });
    actions.append(selectAllBtn);

    if (selectedCount > 0 && !allVisibleSelected) {
      const clearSelBtn = el('button', 'stm-ts-chip-btn stm-ts-batch-clear-btn', '清空');
      clearSelBtn.type = 'button';
      clearSelBtn.disabled = batchDeleting;
      clearSelBtn.title = '清空当前全部勾选';
      clearSelBtn.addEventListener('click', () => {
        batchConfirmDelete = false;
        batchSelectedThemes.clear();
        renderBatchManageBar();
        renderLibraryListOnly();
      });
      actions.append(clearSelBtn);
    }

    if (studio.themeGroups.length > 0) {
      const grpSelect = el('select', 'stm-ts-inline-select stm-ts-batch-group-select');
      grpSelect.setAttribute('aria-label', '选择批量归入或移出的目标分组');
      if (
        studio.themeGroups.some(g => g.id === activeFilter) &&
        (!batchMoveGroupId || !studio.themeGroups.some(g => g.id === batchMoveGroupId))
      ) {
        batchMoveGroupId = activeFilter;
      }
      if (!batchMoveGroupId || !studio.themeGroups.some(g => g.id === batchMoveGroupId)) {
        batchMoveGroupId = studio.themeGroups[0].id;
      }
      for (const g of studio.themeGroups) {
        const opt = el('option', '', g.name);
        opt.value = g.id;
        opt.selected = g.id === batchMoveGroupId;
        grpSelect.append(opt);
      }
      grpSelect.addEventListener('change', () => {
        batchMoveGroupId = grpSelect.value;
      });

      const moveGrpBtn = el('button', 'stm-ts-chip-btn stm-ts-batch-move-btn', '移入分组');
      moveGrpBtn.type = 'button';
      moveGrpBtn.disabled = batchDeleting || selectedCount === 0;
      moveGrpBtn.addEventListener('click', () => {
        const targetGroup = studio.themeGroups.find(g => g.id === batchMoveGroupId);
        if (!targetGroup || batchSelectedThemes.size === 0) return;
        let nextStudio = normalizeAppearanceStudio(store.get().appearanceStudio);
        let addedCount = 0;
        for (const name of batchSelectedThemes) {
          const curGrp = nextStudio.themeGroups.find(g => g.id === targetGroup.id);
          if (curGrp && !curGrp.themes.includes(name)) {
            const res = toggleThemeInGroup(nextStudio, targetGroup.id, name);
            if (res.ok) {
              nextStudio = res.appearanceStudio;
              addedCount += 1;
            }
          }
        }
        batchConfirmDelete = false;
        batchSelectedThemes.clear();
        updateAppearanceStudio(nextStudio);
        renderLibraryFilterPills();
        renderBatchManageBar();
        renderLibraryListOnly();
        toastMessage(
          addedCount > 0
            ? `已将 ${addedCount} 套美化加入分组「${targetGroup.name}」`
            : `所选美化均已在分组「${targetGroup.name}」中`,
          'success',
        );
      });

      const removeGrpBtn = el('button', 'stm-ts-chip-btn stm-ts-batch-remove-btn', '移出分组');
      removeGrpBtn.type = 'button';
      removeGrpBtn.disabled = batchDeleting || selectedCount === 0;
      removeGrpBtn.title = '仅将所选美化从左侧选中的分组移出，不会删除美化主题本身';
      removeGrpBtn.addEventListener('click', () => {
        const targetGroup = studio.themeGroups.find(g => g.id === batchMoveGroupId);
        if (!targetGroup || batchSelectedThemes.size === 0) return;
        let nextStudio = normalizeAppearanceStudio(store.get().appearanceStudio);
        let removedCount = 0;
        for (const name of batchSelectedThemes) {
          const curGrp = nextStudio.themeGroups.find(g => g.id === targetGroup.id);
          if (curGrp && curGrp.themes.includes(name)) {
            const res = toggleThemeInGroup(nextStudio, targetGroup.id, name);
            if (res.ok) {
              nextStudio = res.appearanceStudio;
              removedCount += 1;
            }
          }
        }
        batchConfirmDelete = false;
        batchSelectedThemes.clear();
        updateAppearanceStudio(nextStudio);
        renderLibraryFilterPills();
        renderBatchManageBar();
        renderLibraryListOnly();
        toastMessage(
          removedCount > 0
            ? `已将 ${removedCount} 套美化移出分组「${targetGroup.name}」（主题本身保留）`
            : `所选美化原本就不在分组「${targetGroup.name}」中`,
          removedCount > 0 ? 'info' : 'warning',
        );
      });
      actions.append(grpSelect, moveGrpBtn, removeGrpBtn);
    }

    const delBtn = el(
      'button',
      'stm-pill-btn is-danger stm-ts-batch-del-btn',
      batchDeleting ? '正在删除…' : `批量删除 (${selectedCount})`,
    );
    delBtn.type = 'button';
    delBtn.disabled = batchDeleting || selectedCount === 0;
    delBtn.addEventListener('click', () => {
      if (batchSelectedThemes.size === 0 || batchDeleting) return;
      batchConfirmDelete = !batchConfirmDelete;
      renderBatchManageBar();
    });
    actions.append(delBtn);

    topRow.append(countWrap, actions);
    bar.append(topRow);

    if (batchConfirmDelete && selectedCount > 0) {
      const confirmBox = el('div', 'stm-ts-confirm-del-box stm-ts-batch-confirm-box');
      confirmBox.append(
        el(
          'span',
          'stm-ts-confirm-del-text',
          `确认从酒馆永久删除已选的 ${selectedCount} 套美化主题？此操作不可撤回，相关分组与角色绑定引用将同步清理。`,
        ),
      );
      const btns = el('div', 'stm-ts-inline-edit-btns');
      const okBtn = el(
        'button',
        'stm-pill-btn is-danger stm-ts-batch-del-confirm',
        batchDeleting ? '删除中…' : `确认删除 ${selectedCount} 套`,
      );
      okBtn.type = 'button';
      okBtn.disabled = batchDeleting;
      okBtn.addEventListener('click', async () => {
        if (batchDeleting) return;
        const targets = [...batchSelectedThemes].filter(
          n => n && n !== activeThemeName && themeNames.includes(n),
        );
        if (targets.length === 0) {
          batchConfirmDelete = false;
          renderBatchManageBar();
          return;
        }
        batchDeleting = true;
        renderBatchManageBar();

        let deletedCount = 0;
        const failed = [];
        try {
          for (const target of targets) {
            if (themeNames.length <= 1) {
              failed.push(`${target}（至少保留一套主题）`);
              break;
            }
            const res = await deleteThemeFromHost(target, {
              fallbackThemes: themeNames,
              getContext,
              store,
              fetchImpl,
            });
            if (res?.ok) {
              deletedCount += 1;
              themesByName.delete(target);
              themeNames = themeNames.filter(n => n !== target);
              scanCache.delete(target);
              batchSelectedThemes.delete(target);
              if (expandedCard.theme === target) {
                expandedCard = { theme: '', panel: '' };
              }
            } else {
              failed.push(target);
            }
          }
        } finally {
          batchDeleting = false;
          batchConfirmDelete = false;
        }

        if (deletedCount > 0) {
          onAppearanceChanged?.();
        }
        refreshHeaderStatusPill();
        renderLibraryHeaderControls();
        renderLibraryFilterPills();
        renderLibraryListOnly();

        if (deletedCount > 0 && failed.length === 0) {
          toastMessage(`已批量删除 ${deletedCount} 套美化主题`, 'success');
        } else if (deletedCount > 0) {
          toastMessage(
            `已删除 ${deletedCount} 套，${failed.length} 套未删：${failed.slice(0, 2).join('、')}`,
            'warning',
          );
        } else {
          toastMessage(`批量删除失败：${failed[0] || '请稍后重试'}`, 'error');
        }
      });

      const cancelBtn = el('button', 'stm-pill-btn', '取消');
      cancelBtn.type = 'button';
      cancelBtn.disabled = batchDeleting;
      cancelBtn.addEventListener('click', () => {
        batchConfirmDelete = false;
        renderBatchManageBar();
      });
      btns.append(okBtn, cancelBtn);
      confirmBox.append(btns);
      bar.append(confirmBox);
    }

    batchBarSlotEl.append(bar);
  }

  function renderPendingImportBox() {
    if (!importBoxSlotEl) return;
    const doc = globalThis.document;
    importBoxSlotEl.replaceChildren();
    if (!pendingImport) return;

    const card = el('div', 'stm-ts-import-card');
    const top = el('div', 'stm-ts-import-top');
    const titleWrap = el('div', 'stm-ts-import-title-wrap');
    titleWrap.append(
      createIconNode(doc, 'shield', 'stm-inline-svg'),
      el('strong', 'stm-ts-import-title', '装前冲突体检单'),
      el('span', 'stm-ts-import-file', pendingImport.fileName || ''),
    );
    const cancelTopBtn = el('button', 'stm-icon-btn stm-ts-mini-close');
    cancelTopBtn.type = 'button';
    cancelTopBtn.title = '取消导入';
    cancelTopBtn.innerHTML = svgMarkup('close');
    cancelTopBtn.addEventListener('click', () => {
      pendingImport = null;
      renderPendingImportBox();
    });
    top.append(titleWrap, cancelTopBtn);
    card.append(top);

    // 名称编辑 + 迷你色板
    const nameRow = el('div', 'stm-ts-import-name-row');
    nameRow.append(buildSwatchDotsNode(pendingImport.theme));
    const nameInput = el('input', 'stm-ts-inline-input');
    nameInput.type = 'text';
    nameInput.placeholder = '主题名称…';
    nameInput.value = pendingImport.draftName;
    nameInput.addEventListener('input', () => {
      if (!pendingImport) return;
      pendingImport.draftName = nameInput.value;
      const dupEl = card.querySelector('.stm-ts-import-dup');
      if (dupEl) {
        const clean = cleanThemeFileName(nameInput.value, '');
        const dup = Boolean(clean && themeNames.some(n => n.toLowerCase() === clean.toLowerCase()));
        dupEl.hidden = !dup;
      }
    });
    nameRow.append(nameInput);
    card.append(nameRow);

    const initClean = cleanThemeFileName(pendingImport.draftName, '');
    const hasDup = Boolean(
      initClean && themeNames.some(n => n.toLowerCase() === initClean.toLowerCase()),
    );
    const dupHint = el(
      'div',
      'stm-ts-import-dup',
      '主题库里已有同名主题：直接导入会覆盖原版本，也可以改个名字另存。',
    );
    dupHint.hidden = !hasDup;
    card.append(dupHint);

    // 冲突体检报告
    card.append(buildConflictReportNode(pendingImport.scan));

    // 导入确认操作栏
    const foot = el('div', 'stm-ts-import-foot');
    const doImport = async activate => {
      if (!pendingImport || pendingImport.saving) return;
      const finalName = cleanThemeFileName(pendingImport.draftName, pendingImport.theme.name);
      pendingImport.saving = true;
      renderPendingImportBox();
      try {
        const payload = { ...pendingImport.theme, name: finalName };
        await saveThemeToHost(payload, { getContext, fetchImpl, activate });
        themesByName.set(finalName, payload);
        if (!themeNames.includes(finalName)) {
          themeNames.push(finalName);
        }
        sessionImportedThemes.add(finalName);
        scanCache.set(finalName, pendingImport.scan);
        if (activate) {
          activeThemeName = finalName;
          const syncRes = syncThemeCompanionsForActiveTheme({
            getContext,
            store,
            activeThemeOverride: finalName,
          });
          const note = formatCompanionSyncToastNote(syncRes);
          onAppearanceChanged?.();
          toastMessage(
            note ? `已导入并启用「${finalName}」，并${note}` : `已导入并启用「${finalName}」`,
            'success',
          );
        } else {
          toastMessage(`已将「${finalName}」存入主题库`, 'success');
        }
        pendingImport = null;
        refreshHeaderStatusPill();
        renderLibraryHeaderControls();
        renderLibraryFilterPills();
        renderLibraryListOnly();
      } catch (err) {
        if (pendingImport) pendingImport.saving = false;
        renderPendingImportBox();
        toastMessage(err?.message || '导入主题失败', 'error');
      }
    };

    const importActivateBtn = el(
      'button',
      'stm-pill-btn is-primary',
      pendingImport.saving
        ? '正在导入…'
        : pendingImport.scan.level === 'conflict'
          ? '了解风险，仍然导入并启用'
          : '导入并立即启用',
    );
    importActivateBtn.type = 'button';
    importActivateBtn.disabled = Boolean(pendingImport.saving);
    importActivateBtn.addEventListener('click', () => void doImport(true));

    const importOnlyBtn = el('button', 'stm-pill-btn', '仅存入主题库');
    importOnlyBtn.type = 'button';
    importOnlyBtn.disabled = Boolean(pendingImport.saving);
    importOnlyBtn.addEventListener('click', () => void doImport(false));

    const cancelBtn = el('button', 'stm-pill-btn', '暂不导入');
    cancelBtn.type = 'button';
    cancelBtn.disabled = Boolean(pendingImport.saving);
    cancelBtn.addEventListener('click', () => {
      pendingImport = null;
      renderPendingImportBox();
    });

    foot.append(importActivateBtn, importOnlyBtn, cancelBtn);
    card.append(foot);
    importBoxSlotEl.append(card);
  }

  function renderGroupManagerBox() {
    if (!groupMgrSlotEl) return;
    groupMgrSlotEl.replaceChildren();
    if (!groupMgrOpen) return;

    const ctx = getContext?.();
    const studio = normalizeAppearanceStudio(store.get().appearanceStudio);
    const nativeGroups = studio.themeGroups;
    const smartGroupsFallback = readSmartGroupsThemeGroups(ctx, themeNames);

    const box = el('div', 'stm-ts-group-mgr');
    const createRow = el('div', 'stm-ts-group-create-row');
    const grpInput = el('input', 'stm-ts-inline-input');
    grpInput.type = 'text';
    grpInput.placeholder = '输入新分组名称（如：深色 / 浅色 / 复古）…';
    grpInput.value = newGroupDraft;
    grpInput.addEventListener('input', () => {
      newGroupDraft = grpInput.value;
    });
    const doCreate = () => {
      const clean = String(newGroupDraft || grpInput.value || '').trim();
      if (!clean) {
        toastMessage('请先输入分组名称', 'warning');
        return;
      }
      const res = createThemeGroup(store.get().appearanceStudio, clean);
      if (!res.ok) {
        toastMessage(
          res.reason === 'duplicate_name'
            ? `分组「${clean}」已存在`
            : res.reason === 'max_groups'
              ? `最多支持 ${MAX_THEME_GROUPS} 个主题分组`
              : '新建分组失败',
          'warning',
        );
        return;
      }
      newGroupDraft = '';
      updateAppearanceStudio(res.appearanceStudio);
      renderLibraryHeaderControls();
      renderLibraryFilterPills();
      renderLibraryListOnly();
      toastMessage(`已新建主题分组「${clean}」`, 'success');
    };
    grpInput.addEventListener('keydown', evt => {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        doCreate();
      }
    });

    const addBtn = el('button', 'stm-pill-btn is-primary', '新建');
    addBtn.type = 'button';
    addBtn.addEventListener('click', doCreate);
    createRow.append(grpInput, addBtn);
    box.append(createRow);

    if (
      nativeGroups.length === 0 &&
      smartGroupsFallback?.available &&
      smartGroupsFallback.groups.length > 0
    ) {
      const impRow = el('div', 'stm-ts-smartgrp-row');
      impRow.append(
        el(
          'span',
          'stm-ts-smartgrp-hint',
          `检测到「${smartGroupsFallback.sourceLabel}」含 ${smartGroupsFallback.groups.length} 个主题分组`,
        ),
      );
      const impBtn = el('button', 'stm-pill-btn', '一键导入');
      impBtn.type = 'button';
      impBtn.addEventListener('click', () => {
        let curStudio = store.get().appearanceStudio;
        let count = 0;
        for (const g of smartGroupsFallback.groups) {
          const created = createThemeGroup(curStudio, g.name);
          if (!created.ok) continue;
          curStudio = created.appearanceStudio;
          count += 1;
          for (const tName of g.members || []) {
            curStudio = toggleThemeInGroup(curStudio, created.group.id, tName).appearanceStudio;
          }
        }
        updateAppearanceStudio(curStudio);
        renderLibraryHeaderControls();
        renderLibraryFilterPills();
        renderLibraryListOnly();
        toastMessage(`已导入 ${count} 个主题分组`, 'success');
      });
      impRow.append(impBtn);
      box.append(impRow);
    }

    if (nativeGroups.length > 0) {
      const list = el('div', 'stm-ts-group-mgr-list');
      const renderGroupListRows = () => {
        list.replaceChildren();
        const q = String(groupMgrSearchQuery || '').trim().toLowerCase();
        const matched = q
          ? nativeGroups.filter(g => String(g.name || '').toLowerCase().includes(q))
          : nativeGroups;
        if (matched.length === 0) {
          list.append(
            el('div', 'stm-ts-group-mgr-empty', `未找到包含「${groupMgrSearchQuery.trim()}」的分组`),
          );
          return;
        }
        for (const g of matched) {
          const row = el('div', 'stm-ts-group-mgr-item');
          if (renamingGroupId === g.id) {
            const rInput = el('input', 'stm-ts-inline-input');
            rInput.type = 'text';
            rInput.value = renameGroupDraft;
            rInput.addEventListener('input', () => {
              renameGroupDraft = rInput.value;
            });
            const saveRename = () => {
              const res = renameThemeGroup(store.get().appearanceStudio, g.id, renameGroupDraft);
              if (!res.ok) {
                toastMessage('改名失败或与已有分组重名', 'warning');
                return;
              }
              renamingGroupId = '';
              renameGroupDraft = '';
              updateAppearanceStudio(res.appearanceStudio);
              renderLibraryHeaderControls();
              renderLibraryFilterPills();
              renderLibraryListOnly();
            };
            rInput.addEventListener('keydown', evt => {
              if (evt.key === 'Enter') {
                evt.preventDefault();
                saveRename();
              } else if (evt.key === 'Escape') {
                renamingGroupId = '';
                renderGroupManagerBox();
              }
            });
            const okBtn = el('button', 'stm-pill-btn is-primary', '确认');
            okBtn.type = 'button';
            okBtn.addEventListener('click', saveRename);
            const cancelBtn = el('button', 'stm-pill-btn', '取消');
            cancelBtn.type = 'button';
            cancelBtn.addEventListener('click', () => {
              renamingGroupId = '';
              renderGroupManagerBox();
            });
            row.append(rInput, okBtn, cancelBtn);
          } else {
            row.append(el('span', 'stm-ts-group-mgr-name', `${g.name} (${g.themes.length})`));
            const ops = el('div', 'stm-ts-group-mgr-ops');
            const editBtn = el('button', 'stm-ts-chip-btn', '改名');
            editBtn.type = 'button';
            editBtn.addEventListener('click', () => {
              renamingGroupId = g.id;
              renameGroupDraft = g.name;
              renderGroupManagerBox();
            });
            const delBtn = el('button', 'stm-ts-chip-btn is-danger', '删除');
            delBtn.type = 'button';
            delBtn.addEventListener('click', () => {
              const res = deleteThemeGroup(store.get().appearanceStudio, g.id);
              if (res.ok) {
                if (activeFilter === g.id) activeFilter = 'all';
                updateAppearanceStudio(res.appearanceStudio);
                renderLibraryHeaderControls();
                renderLibraryFilterPills();
                renderLibraryListOnly();
                toastMessage(`已删除分组「${g.name}」（主题本身保留）`, 'info');
              }
            });
            ops.append(editBtn, delBtn);
            row.append(ops);
          }
          list.append(row);
        }
      };

      if (nativeGroups.length > 8) {
        const filterRow = el('div', 'stm-ts-group-search-row');
        const qInput = el('input', 'stm-ts-inline-input stm-ts-group-search-input');
        qInput.type = 'search';
        qInput.placeholder = `搜 ${nativeGroups.length} 个分组名（上限 ${MAX_THEME_GROUPS}）…`;
        qInput.value = groupMgrSearchQuery;
        qInput.addEventListener('input', () => {
          groupMgrSearchQuery = qInput.value;
          renderGroupListRows();
        });
        filterRow.append(qInput);
        box.append(filterRow);
      }

      renderGroupListRows();
      box.append(list);
    }

    if (studio.hideMoonNoteFeatured) {
      const restoreRow = el('div', 'stm-ts-moon-restore-row');
      const restoreBtn = el('button', 'stm-ts-chip-btn', '恢复内置《观月札记》推荐卡片');
      restoreBtn.type = 'button';
      restoreBtn.addEventListener('click', () => {
        updateAppearanceStudio({ ...studio, hideMoonNoteFeatured: false });
        renderGroupManagerBox();
        renderLibraryListOnly();
        toastMessage('已恢复显示内置《观月札记》精选卡片', 'info');
      });
      restoreRow.append(restoreBtn);
      box.append(restoreRow);
    }

    groupMgrSlotEl.append(box);
  }

  function renderLibraryFilterPills() {
    if (!filterBarEl) return;
    filterBarEl.replaceChildren();
    const ctx = getContext?.();
    const studio = normalizeAppearanceStudio(store.get().appearanceStudio);
    const smartGroupsFallback = readSmartGroupsThemeGroups(ctx, themeNames);
    const groupsState = resolveEffectiveThemeGroups({
      appearanceStudio: studio,
      themeNames,
      fallbackGroupsState: smartGroupsFallback,
    });

    if (
      activeFilter !== 'all' &&
      activeFilter !== 'fav' &&
      activeFilter !== 'linked' &&
      activeFilter !== '__uncategorized__' &&
      !groupsState.groups.some(g => g.id === activeFilter)
    ) {
      activeFilter = 'all';
    }

    const linkedCount = themeNames.filter(
      n => getThemeCompanionBinding(studio, n).totalCount > 0,
    ).length;

    const tabCountSpan = tabLibraryBtn?.querySelector?.('.stm-ts-lib-tab-label');
    if (tabCountSpan) {
      tabCountSpan.textContent = themeNames.length > 0 ? `主题库 (${themeNames.length})` : '主题库';
    }
    if (searchInputEl) {
      searchInputEl.placeholder =
        themeNames.length > 0 ? `搜 ${themeNames.length} 套主题名称…` : '搜主题名称…';
    }

    const hasSecondaryFilters =
      groupsState.favoriteSet.size > 0 || linkedCount > 0 || groupsState.groups.length > 0;
    if (!hasSecondaryFilters) {
      filterBarEl.hidden = true;
      return;
    }
    filterBarEl.hidden = false;

    const filterEntries = [{ id: 'all', label: `全部 (${themeNames.length})` }];
    if (groupsState.favoriteSet.size > 0) {
      filterEntries.push({ id: 'fav', label: `收藏 (${groupsState.favoriteSet.size})` });
    }
    if (linkedCount > 0) {
      filterEntries.push({ id: 'linked', label: `已绑联动 (${linkedCount})` });
    }
    for (const g of groupsState.groups) {
      filterEntries.push({ id: g.id, label: `${g.name} (${g.members.length})` });
    }
    if (groupsState.hasGroups && groupsState.uncategorized.length > 0) {
      filterEntries.push({
        id: '__uncategorized__',
        label: `未分组 (${groupsState.uncategorized.length})`,
      });
    }

    const selectFilter = nextId => {
      activeFilter = nextId;
      if (studio.themeGroups.some(g => g.id === nextId)) {
        batchMoveGroupId = nextId;
      }
      renderLibraryFilterPills();
      if (batchMode) renderBatchManageBar();
      renderLibraryListOnly();
    };

    const manyFilters = filterEntries.length > 8;
    filterBarEl.classList.toggle('is-many', manyFilters);

    const buildPillBtn = entry => {
      const btn = el(
        'button',
        `stm-archive-filter-pill${activeFilter === entry.id ? ' is-active' : ''}`,
        entry.label,
      );
      btn.type = 'button';
      btn.dataset.filter = entry.id;
      btn.addEventListener('click', () => selectFilter(entry.id));
      return btn;
    };

    if (manyFilters) {
      const selectEl = el('select', 'stm-ts-group-select');
      selectEl.setAttribute('aria-label', '按分组筛选主题');
      for (const entry of filterEntries) {
        const opt = el('option', '', entry.label);
        opt.value = entry.id;
        selectEl.append(opt);
      }
      selectEl.value = activeFilter;
      selectEl.addEventListener('change', () => {
        selectFilter(selectEl.value || 'all');
      });

      const stripEl = el('div', 'stm-ts-filters-strip');
      let activePillNode = null;
      for (const entry of filterEntries) {
        const btn = buildPillBtn(entry);
        if (activeFilter === entry.id) activePillNode = btn;
        stripEl.append(btn);
      }
      filterBarEl.append(selectEl, stripEl);
      if (activePillNode && typeof activePillNode.scrollIntoView === 'function') {
        try {
          activePillNode.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        } catch {
          // 忽略低版本 WebView 参数不支持
        }
      }
    } else {
      for (const entry of filterEntries) {
        filterBarEl.append(buildPillBtn(entry));
      }
    }
  }

  function renderThemeCompanionSubdrawer(themeName, studio) {
    const doc = globalThis.document;
    const binding = getThemeCompanionBinding(studio, themeName);
    const thInfo = readHostTavernHelperGlobalScripts({ getContext });
    const rxInfo = readHostGlobalRegexScripts({ getContext });
    const bgFiles = [
      ...new Set([
        ...readHostBackgroundLibraryFromDom({ doc, getContext }),
        ...cachedBackgroundFiles,
      ]),
    ];

    if (!loadingBackgrounds && bgFetchForTheme !== themeName) {
      bgFetchForTheme = themeName;
      loadingBackgrounds = true;
      const prevSig = cachedBackgroundFiles.join('\n');
      void fetchHostBackgroundLibrary({ getContext, doc, fetchImpl })
        .then(list => {
          if (Array.isArray(list) && list.length > 0) {
            cachedBackgroundFiles = list;
          }
        })
        .finally(() => {
          loadingBackgrounds = false;
          if (
            expandedCard.theme === themeName &&
            expandedCard.panel === 'companion' &&
            cachedBackgroundFiles.join('\n') !== prevSig
          ) {
            renderLibraryListOnly();
          }
        });
    }

    const panel = el('div', 'stm-ts-subpanel');
    panel.append(
      el(
        'div',
        'stm-ts-subpanel-title',
        '配套背景图、酒馆助手脚本与全局正则联动（切主题时自动开关，绝不误伤未绑定的日常脚本）',
      ),
    );

    // 1. 配套背景图
    const allBgOptions = [
      ...new Set([
        HOST_TRANSPARENT_BACKGROUND_FILE,
        ...(binding.background ? [binding.background] : []),
        ...bgFiles,
      ]),
    ].filter(Boolean);
    const bgRow = el('div', 'stm-ts-comp-bg-row');
    bgRow.append(
      el(
        'span',
        'stm-ts-comp-label',
        allBgOptions.length > 0 ? `配套背景图（共 ${allBgOptions.length} 张）` : '配套背景图',
      ),
    );
    const bgSelect = el('select', 'stm-ts-inline-select');
    const noneOpt = doc.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = '不绑定（随酒馆默认背景）';
    bgSelect.append(noneOpt);
    for (const f of allBgOptions) {
      const opt = doc.createElement('option');
      opt.value = f;
      opt.textContent = formatHostBackgroundLabel(f);
      if (f === binding.background) opt.selected = true;
      bgSelect.append(opt);
    }
    bgSelect.value = binding.background || '';
    bgSelect.addEventListener('change', () => {
      const next = setThemeCompanionBackground(
        store.get().appearanceStudio,
        themeName,
        bgSelect.value,
      );
      updateAppearanceStudio(next.appearanceStudio);
      if (themeName === activeThemeName) {
        syncThemeCompanionsForActiveTheme({
          getContext,
          store,
          doc,
          activeThemeOverride: themeName,
          explicitRestoreBackground: !bgSelect.value,
          forceBackground: Boolean(bgSelect.value),
        });
      }
      renderLibraryFilterPills();
      renderLibraryListOnly();
    });
    bgRow.append(bgSelect);
    panel.append(bgRow);

    // 2. 酒馆助手全局脚本
    const scriptSec = el('div', 'stm-ts-comp-sec');
    scriptSec.append(
      el('div', 'stm-ts-comp-label', `《酒馆助手》全局脚本（已绑 ${binding.scripts.length}）`),
    );
    if (!thInfo.available || thInfo.scripts.length === 0) {
      scriptSec.append(
        el(
          'div',
          'stm-ts-subpanel-empty',
          thInfo.available ? '暂无可绑定的酒馆助手全局脚本' : '未检测到《酒馆助手》扩展',
        ),
      );
    } else {
      const pills = el('div', 'stm-ts-check-pills');
      for (const sc of thInfo.scripts) {
        const checked = binding.scripts.includes(sc.id);
        const btn = el(
          'button',
          `stm-ts-check-pill${checked ? ' is-checked' : ''}`,
          sc.folderName ? `${sc.name} (${sc.folderName})` : sc.name,
        );
        btn.type = 'button';
        btn.addEventListener('click', () => {
          const res = toggleThemeCompanionScript(store.get().appearanceStudio, themeName, sc.id);
          updateAppearanceStudio(res.appearanceStudio);
          if (themeName === activeThemeName) {
            syncThemeCompanionsForActiveTheme({
              getContext,
              store,
              activeThemeOverride: themeName,
              explicitDisableScriptIds: res.bound ? [] : [sc.id],
            });
          }
          renderLibraryFilterPills();
          renderLibraryListOnly();
        });
        pills.append(btn);
      }
      scriptSec.append(pills);
    }
    panel.append(scriptSec);

    // 3. 全局正则
    const regexSec = el('div', 'stm-ts-comp-sec');
    regexSec.append(
      el('div', 'stm-ts-comp-label', `酒馆全局正则（已绑 ${binding.regexIds.length}）`),
    );
    if (rxInfo.regexes.length === 0) {
      regexSec.append(el('div', 'stm-ts-subpanel-empty', '暂无可绑定的全局正则条目'));
    } else {
      const pills = el('div', 'stm-ts-check-pills');
      for (const rx of rxInfo.regexes) {
        const checked = binding.regexIds.includes(rx.id);
        const btn = el(
          'button',
          `stm-ts-check-pill${checked ? ' is-checked' : ''}`,
          rx.name,
        );
        btn.type = 'button';
        btn.addEventListener('click', () => {
          const res = toggleThemeCompanionRegex(store.get().appearanceStudio, themeName, rx.id);
          updateAppearanceStudio(res.appearanceStudio);
          if (themeName === activeThemeName) {
            syncThemeCompanionsForActiveTheme({
              getContext,
              store,
              activeThemeOverride: themeName,
              explicitDisableRegexIds: res.bound ? [] : [rx.id],
            });
          }
          renderLibraryFilterPills();
          renderLibraryListOnly();
        });
        pills.append(btn);
      }
      regexSec.append(pills);
    }
    panel.append(regexSec);

    return panel;
  }

  function renderLibraryListOnly({ preserveScroll = true } = {}) {
    if (!listSlotEl) return;
    const doc = globalThis.document;
    const savedScrollTop = preserveScroll ? Math.max(0, Number(listSlotEl.scrollTop) || 0) : 0;
    const restoreListScroll = () => {
      if (!preserveScroll || !listSlotEl || savedScrollTop <= 0) return;
      listSlotEl.scrollTop = savedScrollTop;
      const req = globalThis.requestAnimationFrame;
      if (typeof req === 'function') {
        req(() => {
          if (listSlotEl) listSlotEl.scrollTop = savedScrollTop;
        });
      }
    };
    listSlotEl.replaceChildren();

    if (loadingCatalog && themeNames.length === 0) {
      listSlotEl.append(el('div', 'stm-ts-state', '正在读取主题库与样式数据…'));
      return;
    }

    const ctx = getContext?.();
    const { visible, studio, groupsState } = computeVisibleThemeNames();
    const entityInfo = getActiveChatEntityInfo();
    const activeCharBinding = entityInfo.active
      ? getAppearanceBindingForEntity(studio, ctx)
      : null;

    // 置顶内置精选美化《观月札记》醒目卡片（支持一键切换浅昼/静夜/跟随系统，也支持随时移除隐藏）
    const q = searchQuery.trim().toLowerCase();
    if (!batchMode && !studio.hideMoonNoteFeatured && activeFilter === 'all' && !q) {
      const savedMoonNote = listSavedMoonNoteThemes({ doc, getContext });
      const moonCard = el('div', 'stm-ts-moon-card');
      const moonHead = el('div', 'stm-ts-moon-head');
      const moonLeft = el('div', 'stm-ts-moon-title-wrap');
      moonLeft.append(
        createIconNode(doc, 'moon', 'stm-ts-moon-icon'),
        el('strong', 'stm-ts-moon-title', MOON_NOTE_THEME_META.title),
        el('span', 'stm-ts-moon-badge', '内置精选'),
      );
      const moonRemoveBtn = el('button', 'stm-ts-moon-dismiss', '移除');
      moonRemoveBtn.type = 'button';
      moonRemoveBtn.disabled = moonNoteBusy;
      moonRemoveBtn.title = '隐藏内置《观月札记》推荐卡片（也可连带删除主题库中已存观月）';
      moonRemoveBtn.addEventListener('click', () => {
        moonNoteRemoveConfirm = !moonNoteRemoveConfirm;
        renderLibraryListOnly();
      });
      moonHead.append(moonLeft, moonRemoveBtn);
      moonCard.append(
        moonHead,
        el('p', 'stm-ts-moon-desc', `作者：${MOON_NOTE_THEME_META.author}\u3000简雅舒朗，日夜皆宜`),
      );

      if (moonNoteRemoveConfirm) {
        const confirmRow = el('div', 'stm-ts-moon-confirm');
        const hideOnlyBtn = el('button', 'stm-ts-chip-btn', '仅隐藏卡片');
        hideOnlyBtn.type = 'button';
        hideOnlyBtn.disabled = moonNoteBusy;
        hideOnlyBtn.addEventListener('click', () => {
          moonNoteRemoveConfirm = false;
          updateAppearanceStudio({ ...studio, hideMoonNoteFeatured: true });
          renderGroupManagerBox();
          renderLibraryListOnly();
          toastMessage('已隐藏内置《观月札记》推荐卡片（随时可在「管理分组」中恢复）', 'info');
        });
        confirmRow.append(hideOnlyBtn);

        if (savedMoonNote.length > 0) {
          const delAllBtn = el(
            'button',
            'stm-ts-chip-btn is-danger stm-moon-note-remove-confirm',
            moonNoteBusy ? '移除中…' : '隐藏并删已存观月',
          );
          delAllBtn.type = 'button';
          delAllBtn.disabled = moonNoteBusy;
          delAllBtn.addEventListener('click', async () => {
            if (moonNoteBusy) return;
            moonNoteBusy = true;
            renderLibraryListOnly();
            try {
              const res = await removeSavedMoonNoteThemes({ getContext, doc });
              moonNoteRemoveConfirm = false;
              updateAppearanceStudio({ ...store.get().appearanceStudio, hideMoonNoteFeatured: true });
              toastMessage(res.message, res.ok ? 'success' : 'warning');
              await reloadCatalog({ clearScanCache: true });
            } catch (err) {
              toastMessage(err?.message || '移除观月札记失败', 'error');
            } finally {
              moonNoteBusy = false;
              renderLibraryListOnly();
            }
          });
          confirmRow.append(delAllBtn);
        }

        const cancelRmBtn = el('button', 'stm-ts-chip-btn', '取消');
        cancelRmBtn.type = 'button';
        cancelRmBtn.disabled = moonNoteBusy;
        cancelRmBtn.addEventListener('click', () => {
          moonNoteRemoveConfirm = false;
          renderLibraryListOnly();
        });
        confirmRow.append(cancelRmBtn);
        moonCard.append(confirmRow);
      } else {
        const modesRow = el('div', 'stm-ts-moon-modes');
        for (const mode of MOON_NOTE_THEME_MODES) {
          const isCurMode = activeThemeName === mode.name;
          const mBtn = el('button', `stm-ts-moon-mode-btn${isCurMode ? ' is-active' : ''}`);
          mBtn.type = 'button';
          mBtn.disabled = moonNoteBusy;
          mBtn.dataset.themeMode = mode.id;
          const shortName =
            mode.id === 'day' ? '浅昼' : mode.id === 'night' ? '静夜' : '跟随系统';
          const labelTxt = isCurMode
            ? `${shortName} · 当前`
            : mode.recommended
              ? `${shortName} · 推荐`
              : shortName;
          mBtn.textContent = moonNoteBusy ? '切换中…' : labelTxt;
          mBtn.addEventListener('click', async () => {
            if (moonNoteBusy) return;
            moonNoteBusy = true;
            renderLibraryListOnly();
            try {
              const res = await applyMoonNoteTheme(mode.id, { getContext, doc });
              activeThemeName = res.name;
              recordManualGlobalThemeSwitch({
                getContext,
                store,
                themeName: res.name,
                baselineTracker,
                doc,
              });
              onAppearanceChanged?.();
              toastMessage(`已启用「${res.name}」（作者：${res.author}）`, 'success');
              await reloadCatalog({ clearScanCache: true });
            } catch (err) {
              toastMessage(err?.message || '启用观月札记主题失败', 'error');
            } finally {
              moonNoteBusy = false;
              renderLibraryListOnly();
            }
          });
          modesRow.append(mBtn);
        }
        moonCard.append(modesRow);
      }

      listSlotEl.append(moonCard);
    }

    if (visible.length === 0) {
      listSlotEl.append(
        el(
          'div',
          'stm-ts-state',
          q ? `没有找到包含「${searchQuery.trim()}」的主题` : '当前筛选下暂无主题',
        ),
      );
      return;
    }

    for (const themeName of visible) {
      const isCurrent = themeName === activeThemeName;
      const isFav = groupsState.favoriteSet.has(themeName);
      const isBoundToChar = Boolean(entityInfo.active && activeCharBinding?.theme === themeName);
      const boundEntities = listBoundEntitiesForTheme(studio, themeName, ctx);
      const themeObj = themesByName.get(themeName) || null;
      const companion = getThemeCompanionBinding(studio, themeName);
      const themeGroups = groupsState.groupsByTheme.get(themeName) || [];
      const cachedScan = scanCache.get(themeName) || null;
      const isExpandedHere = !batchMode && expandedCard.theme === themeName;
      const isBatchSelected = batchMode && !isCurrent && batchSelectedThemes.has(themeName);

      const card = el(
        'div',
        `stm-ts-card${isCurrent ? ' is-active' : ''}${isExpandedHere ? ' is-expanded' : ''}${
          batchMode ? ' is-batch-mode' : ''
        }${isBatchSelected ? ' is-batch-selected' : ''}${
          batchMode && isCurrent ? ' is-batch-locked' : ''
        }`,
      );
      card.dataset.themeName = themeName;

      const mainRow = el('div', 'stm-ts-card-main');

      if (batchMode) {
        const cb = el('input', 'stm-ts-batch-check');
        cb.type = 'checkbox';
        cb.checked = isBatchSelected;
        cb.disabled = isCurrent || batchDeleting;
        cb.setAttribute(
          'aria-label',
          isCurrent ? `${themeName}（当前使用中受保护）` : `勾选美化 ${themeName}`,
        );
        if (isCurrent) {
          cb.title = '当前正在使用的主题受保护，不可批量删除';
        }
        const toggleSelect = () => {
          if (isCurrent || batchDeleting) return;
          batchConfirmDelete = false;
          if (batchSelectedThemes.has(themeName)) {
            batchSelectedThemes.delete(themeName);
          } else {
            batchSelectedThemes.add(themeName);
          }
          renderBatchManageBar();
          renderLibraryListOnly();
        };
        cb.addEventListener('change', evt => {
          evt.stopPropagation();
          toggleSelect();
        });
        card.addEventListener('click', evt => {
          if (evt.target === cb) return;
          toggleSelect();
        });
        mainRow.append(cb);
      }

      const info = el('div', 'stm-ts-card-info');
      const titleLine = el('div', 'stm-ts-card-title-line');
      titleLine.append(buildSwatchDotsNode(themeObj));
      titleLine.append(el('span', 'stm-ts-card-name', themeName));
      if (isCurrent) {
        titleLine.append(el('span', 'stm-ts-badge is-current', '当前'));
      }
      for (const bound of boundEntities) {
        const unbindPill = el(
          'button',
          'stm-ts-bound-pill',
          bound.isCurrentActive ? `本卡专属：${bound.label} ×` : `绑卡：${bound.label} ×`,
        );
        unbindPill.type = 'button';
        unbindPill.title = `点击立即解除「${bound.label}」对「${themeName}」的专属绑定`;
        unbindPill.addEventListener('click', evt => {
          evt.stopPropagation();
          const res = unbindThemeFromEntityKey(bound.entityKey, {
            getContext,
            store,
            baselineTracker,
          });
          if (res?.ok) {
            activeThemeName = getHostThemeState({ getContext }).activeTheme || activeThemeName;
            onAppearanceChanged?.();
            refreshHeaderStatusPill();
            renderLibraryListOnly();
            toastMessage(`已解除「${bound.label}」对「${themeName}」的专属绑定`, 'success');
          }
        });
        titleLine.append(unbindPill);
      }
      if (isFav) {
        titleLine.append(createIconNode(doc, 'star', 'stm-ts-fav-mark'));
      }
      info.append(titleLine);

      const metaLine = el('div', 'stm-ts-card-meta');
      for (const g of themeGroups) {
        metaLine.append(el('span', 'stm-ts-meta-pill', g.name));
      }
      if (companion.totalCount > 0) {
        const parts = [];
        if (companion.background) parts.push('背景图');
        if (companion.scripts.length > 0) parts.push(`${companion.scripts.length}脚本`);
        if (companion.regexIds.length > 0) parts.push(`${companion.regexIds.length}正则`);
        metaLine.append(el('span', 'stm-ts-meta-pill is-link', `联动 ${parts.join('·')}`));
      }
      if (cachedScan) {
        metaLine.append(
          el('span', `stm-ts-meta-pill is-scan-${cachedScan.level}`, cachedScan.badgeLabel),
        );
      }
      if (metaLine.children.length > 0) {
        info.append(metaLine);
      }

      const actions = el('div', 'stm-ts-card-actions');
      const switchBtn = el(
        'button',
        `stm-ts-act-btn${isCurrent ? ' is-current' : ' is-primary'}`,
        busyThemeName === themeName ? '切换中…' : isCurrent ? '使用中' : '切换',
      );
      switchBtn.type = 'button';
      switchBtn.disabled = isCurrent || busyThemeName === themeName;
      switchBtn.addEventListener('click', () => void handleSwitchTheme(themeName));

      const toggleSubpanel = panelKey => {
        renamingThemeName = '';
        confirmDeleteTheme = '';
        if (expandedCard.theme === themeName && expandedCard.panel === panelKey) {
          expandedCard = { theme: '', panel: '' };
        } else {
          expandedCard = { theme: themeName, panel: panelKey };
          if (panelKey === 'scan') {
            getOrComputeThemeScan(themeName);
          }
        }
        renderLibraryListOnly();
      };

      const scanBtn = el(
        'button',
        `stm-ts-icon-act${isExpandedHere && expandedCard.panel === 'scan' ? ' is-active' : ''}`,
      );
      scanBtn.type = 'button';
      scanBtn.title = '冲突体检';
      scanBtn.append(createIconNode(doc, 'shield', 'stm-inline-svg'));
      scanBtn.addEventListener('click', () => toggleSubpanel('scan'));

      const grpBtn = el(
        'button',
        `stm-ts-icon-act${isExpandedHere && expandedCard.panel === 'group' ? ' is-active' : ''}`,
      );
      grpBtn.type = 'button';
      grpBtn.title = '所属分组';
      grpBtn.append(createIconNode(doc, 'folder', 'stm-inline-svg'));
      grpBtn.addEventListener('click', () => toggleSubpanel('group'));

      const linkBtn = el(
        'button',
        `stm-ts-icon-act${companion.totalCount > 0 ? ' is-lit' : ''}${isExpandedHere && expandedCard.panel === 'companion' ? ' is-active' : ''}`,
      );
      linkBtn.type = 'button';
      linkBtn.title = '配套背景图、脚本与全局正则联动';
      linkBtn.append(createIconNode(doc, 'link', 'stm-inline-svg'));
      linkBtn.addEventListener('click', () => toggleSubpanel('companion'));

      const moreBtn = el(
        'button',
        `stm-ts-icon-act${isExpandedHere && expandedCard.panel === 'more' ? ' is-active' : ''}`,
      );
      moreBtn.type = 'button';
      moreBtn.title = '更多管理（收藏 / 绑卡 / 改名 / 导出 / 删除）';
      moreBtn.append(createIconNode(doc, 'more', 'stm-inline-svg'));
      moreBtn.addEventListener('click', () => toggleSubpanel('more'));

      if (batchMode) {
        if (isCurrent) {
          mainRow.append(
            info,
            el('span', 'stm-ts-batch-lock-tag', '使用中 · 保护'),
          );
        } else {
          mainRow.append(info);
        }
      } else {
        actions.append(switchBtn, scanBtn, grpBtn, linkBtn, moreBtn);
        mainRow.append(info, actions);
      }
      card.append(mainRow);

      // 展开子区
      if (isExpandedHere) {
        if (expandedCard.panel === 'scan') {
          const scanRes = getOrComputeThemeScan(themeName);
          if (scanRes) {
            card.append(buildConflictReportNode(scanRes));
          } else {
            card.append(
              el(
                'div',
                'stm-ts-subpanel',
                '暂未读到这套主题的完整源码，可先切换一次或刷新列表后再体检。',
              ),
            );
          }
        } else if (expandedCard.panel === 'group') {
          const panel = el('div', 'stm-ts-subpanel');
          if (studio.themeGroups.length === 0) {
            panel.append(
              el(
                'div',
                'stm-ts-subpanel-empty',
                '还没有建主题分组，点上方「管理分组」即可新建（如深色、浅色、复古）。',
              ),
            );
          } else {
            panel.append(el('div', 'stm-ts-subpanel-title', '勾选这套美化要归入的分组'));
            const pills = el('div', 'stm-ts-check-pills');
            for (const g of studio.themeGroups) {
              const inGrp = g.themes.includes(themeName);
              const pBtn = el('button', `stm-ts-check-pill${inGrp ? ' is-checked' : ''}`, g.name);
              pBtn.type = 'button';
              pBtn.addEventListener('click', () => {
                const res = toggleThemeInGroup(store.get().appearanceStudio, g.id, themeName);
                if (res.ok) {
                  updateAppearanceStudio(res.appearanceStudio);
                  renderLibraryFilterPills();
                  renderLibraryListOnly();
                }
              });
              pills.append(pBtn);
            }
            panel.append(pills);
          }
          card.append(panel);
        } else if (expandedCard.panel === 'companion') {
          card.append(renderThemeCompanionSubdrawer(themeName, studio));
        } else if (expandedCard.panel === 'more') {
          const panel = el('div', 'stm-ts-subpanel stm-ts-more-panel');
          const row = el('div', 'stm-ts-more-actions');

          // 收藏
          const favBtn = el('button', `stm-ts-chip-btn${isFav ? ' is-active' : ''}`, isFav ? '取消收藏' : '加入收藏');
          favBtn.type = 'button';
          favBtn.addEventListener('click', () => {
            const res = toggleFavoriteTheme(store.get().appearanceStudio, themeName);
            if (res.ok) {
              updateAppearanceStudio(res.appearanceStudio);
              renderLibraryFilterPills();
              renderLibraryListOnly();
            }
          });
          row.append(favBtn);

          // 绑给当前卡（仅在聊天内显示）
          if (entityInfo.active) {
            const bindBtn = el(
              'button',
              `stm-ts-chip-btn${isBoundToChar ? ' is-active' : ''}`,
              isBoundToChar ? '取消本卡专属' : `绑给「${entityInfo.name}」`,
            );
            bindBtn.type = 'button';
            bindBtn.addEventListener('click', () => {
              const res = setBoundThemeForEntity({
                getContext,
                store,
                baselineTracker,
                themeName: isBoundToChar ? '' : themeName,
              });
              if (res?.ok) {
                activeThemeName = getHostThemeState({ getContext }).activeTheme || activeThemeName;
                onAppearanceChanged?.();
                refreshHeaderStatusPill();
                renderLibraryListOnly();
                toastMessage(
                  isBoundToChar
                    ? `已解除「${entityInfo.name}」的专属主题绑定`
                    : `已将「${themeName}」设为「${entityInfo.name}」专属主题`,
                  'success',
                );
              }
            });
            row.append(bindBtn);
          }

          // 重命名
          const renBtn = el('button', 'stm-ts-chip-btn', '重命名');
          renBtn.type = 'button';
          renBtn.addEventListener('click', () => {
            renamingThemeName = renamingThemeName === themeName ? '' : themeName;
            renameThemeDraft = themeName;
            confirmDeleteTheme = '';
            renderLibraryListOnly();
          });
          row.append(renBtn);

          // 导出 .json
          const expBtn = el('button', 'stm-ts-chip-btn', '导出 .json');
          expBtn.type = 'button';
          expBtn.addEventListener('click', async () => {
            try {
              const obj =
                themesByName.get(themeName) ||
                (themeName === activeThemeName
                  ? buildActiveThemeSnapshotFromContext({ getContext })
                  : null);
              if (!obj) {
                toastMessage('尚未加载到该主题内容，请稍后再试', 'warning');
                return;
              }
              const res = await exportThemeToFile(obj);
              if (res?.ok !== false) {
                toastMessage(`已导出「${themeName}.json」`, 'success');
              } else if (res?.error) {
                toastMessage(res.error, 'warning');
              }
            } catch (err) {
              toastMessage(err?.message || '导出美化主题失败，请重试', 'error');
            }
          });
          row.append(expBtn);

          // 删除
          const delBtn = el('button', 'stm-ts-chip-btn is-danger', '删除');
          delBtn.type = 'button';
          delBtn.disabled = themeNames.length <= 1;
          delBtn.addEventListener('click', () => {
            confirmDeleteTheme = confirmDeleteTheme === themeName ? '' : themeName;
            renamingThemeName = '';
            renderLibraryListOnly();
          });
          row.append(delBtn);

          panel.append(row);

          // 内联改名条（满宽输入 + 第二行确认取消）
          if (renamingThemeName === themeName) {
            const renBox = el('div', 'stm-ts-inline-edit-box');
            const rInput = el('input', 'stm-ts-inline-input');
            rInput.type = 'text';
            rInput.value = renameThemeDraft;
            rInput.placeholder = '输入新的主题名称…';
            rInput.addEventListener('input', () => {
              renameThemeDraft = rInput.value;
            });
            const doRename = async () => {
              const obj =
                themesByName.get(themeName) ||
                (themeName === activeThemeName
                  ? buildActiveThemeSnapshotFromContext({ getContext })
                  : null);
              const res = await renameThemeInHost(themeName, renameThemeDraft, {
                themeObj: obj,
                existingNames: themeNames,
                getContext,
                store,
                fetchImpl,
              });
              if (!res.ok) {
                toastMessage(res.error || '重命名失败', 'warning');
                return;
              }
              if (!res.unchanged) {
                const updatedObj = { ...obj, name: res.name };
                themesByName.delete(themeName);
                themesByName.set(res.name, updatedObj);
                themeNames = themeNames.map(n => (n === themeName ? res.name : n));
                sessionImportedThemes.add(res.name);
                scanCache.delete(themeName);
                if (activeThemeName === themeName) activeThemeName = res.name;
                expandedCard = { theme: res.name, panel: 'more' };
                onAppearanceChanged?.();
                refreshHeaderStatusPill();
                toastMessage(`已重命名为「${res.name}」`, 'success');
              }
              renamingThemeName = '';
              renderLibraryFilterPills();
              renderLibraryListOnly();
            };
            rInput.addEventListener('keydown', evt => {
              if (evt.key === 'Enter') {
                evt.preventDefault();
                void doRename();
              }
            });
            const rBtns = el('div', 'stm-ts-inline-edit-btns');
            const okBtn = el('button', 'stm-pill-btn is-primary', '确认改名');
            okBtn.type = 'button';
            okBtn.addEventListener('click', () => void doRename());
            const cancelBtn = el('button', 'stm-pill-btn', '取消');
            cancelBtn.type = 'button';
            cancelBtn.addEventListener('click', () => {
              renamingThemeName = '';
              renderLibraryListOnly();
            });
            rBtns.append(okBtn, cancelBtn);
            renBox.append(rInput, rBtns);
            panel.append(renBox);
          }

          // 二次确认删除条
          if (confirmDeleteTheme === themeName) {
            const delBox = el('div', 'stm-ts-confirm-del-box');
            delBox.append(
              el(
                'span',
                'stm-ts-confirm-del-text',
                `确认从酒馆永久删除「${themeName}」？此操作不可撤回。`,
              ),
            );
            const delBtns = el('div', 'stm-ts-inline-edit-btns');
            const confirmBtn = el('button', 'stm-pill-btn is-danger', '确认删除');
            confirmBtn.type = 'button';
            confirmBtn.addEventListener('click', async () => {
              const res = await deleteThemeFromHost(themeName, {
                fallbackThemes: themeNames,
                getContext,
                store,
                fetchImpl,
              });
              if (!res.ok) {
                toastMessage(res.error || '删除失败', 'error');
                return;
              }
              themesByName.delete(themeName);
              themeNames = themeNames.filter(n => n !== themeName);
              scanCache.delete(themeName);
              if (res.wasActive && res.switchedTo) {
                activeThemeName = res.switchedTo;
              }
              confirmDeleteTheme = '';
              expandedCard = { theme: '', panel: '' };
              onAppearanceChanged?.();
              refreshHeaderStatusPill();
              renderLibraryFilterPills();
              renderLibraryListOnly();
              toastMessage(
                res.switchedTo
                  ? `已删除「${themeName}」，并切回「${res.switchedTo}」`
                  : `已删除「${themeName}」`,
                'success',
              );
            });
            const cancelBtn = el('button', 'stm-pill-btn', '取消');
            cancelBtn.type = 'button';
            cancelBtn.addEventListener('click', () => {
              confirmDeleteTheme = '';
              renderLibraryListOnly();
            });
            delBtns.append(confirmBtn, cancelBtn);
            delBox.append(delBtns);
            panel.append(delBox);
          }

          card.append(panel);
        }
      }

      listSlotEl.append(card);
    }
    restoreListScroll();
  }

  // ===========================================================================
  // Tab 2: 角色写美化（独立副通道 + 实时预览 + 一键保存/还原）
  // ===========================================================================

  function syncWriterControls() {
    const ctx = getContext?.();
    availableChars = listAvailableThemeCharacters(ctx);
    if (!selectedCharId || !availableChars.some(c => c.id === selectedCharId)) {
      selectedCharId = availableChars[0]?.id || '__companion_designer__';
    }
    const chosen = getSelectedCharacter();

    if (writerCharSelectEl) {
      const doc = globalThis.document;
      writerCharSelectEl.replaceChildren();
      for (const ch of availableChars) {
        const opt = doc.createElement('option');
        opt.value = ch.id;
        opt.textContent = ch.isActive ? `${ch.name}（当前正在聊）` : ch.name;
        if (ch.id === chosen?.id) opt.selected = true;
        writerCharSelectEl.append(opt);
      }
      writerCharSelectEl.value = chosen?.id || '';
    }

    if (writerCharAvatarEl) {
      writerCharAvatarEl.replaceChildren();
      if (chosen?.avatarUrl) {
        const img = el('img', 'stm-ts-writer-avatar-img');
        img.src = chosen.avatarUrl;
        img.alt = chosen.name;
        writerCharAvatarEl.append(img);
      } else {
        writerCharAvatarEl.append(createIconNode(globalThis.document, 'spark', 'stm-inline-svg'));
      }
    }

    if (writerChannelBtn) {
      const channel = resolveAssistantRuntimeChannel({ store, getContext });
      writerChannelBtn.textContent = channel?.badgeLabel || '跟随当前 API';
      writerChannelBtn.title = `${channel?.detailLabel || '使用当前对话 API'}（点击前往 API 站子配置副通道）`;
    }

    if (writerInputEl) {
      const charLabel = chosen?.isFallbackDesigner ? '设计师' : `「${chosen?.name || 'TA'}」`;
      writerInputEl.placeholder = `告诉${charLabel}你想要的美化风格（如：护眼暗纸风、字再亮一点、气泡圆润些）…`;
    }

    if (writerSendBtn) {
      const doc = globalThis.document;
      writerSendBtn.replaceChildren();
      writerSendBtn.classList.toggle('is-stop', writerBusy);
      writerSendBtn.append(
        createIconNode(doc, writerBusy ? 'stop' : 'send', 'stm-inline-svg'),
        el('span', '', writerBusy ? '停止' : '发送'),
      );
    }

    if (writerClearBtn) {
      writerClearBtn.disabled = writerBusy || writerTurns.length === 0;
    }
  }

  async function handleSaveWriterTurn(turn, { bindToActiveCard = false, fromPeek = false } = {}) {
    if (!turn?.theme || writerSavingId) return;
    writerSavingId = turn.id;
    renderWriterStage();
    try {
      const finalName = cleanThemeFileName(turn.draftName || turn.theme.name, '角色定制美化');
      const payload = { ...turn.theme, name: finalName };
      await saveThemeToHost(payload, { getContext, fetchImpl, activate: true });
      themesByName.set(finalName, payload);
      if (!themeNames.includes(finalName)) {
        themeNames.push(finalName);
      }
      sessionImportedThemes.add(finalName);
      if (turn.scan) scanCache.set(finalName, turn.scan);
      activeThemeName = finalName;

      // 正式保存后清空临时预览回退栈（已成为真实激活主题）
      removePreviewBar();
      previewBaselineSnapshot = null;
      activePreviewTurnId = '';
      activePreviewTheme = null;
      turn.savedAs = finalName;

      let extraNote = '';
      if (bindToActiveCard) {
        const entityInfo = getActiveChatEntityInfo();
        const bindRes = setBoundThemeForEntity({
          getContext,
          store,
          baselineTracker,
          themeName: finalName,
        });
        if (bindRes?.ok && entityInfo.active) {
          extraNote = `，并已绑为「${entityInfo.name}」专属主题`;
        }
      }

      onAppearanceChanged?.();
      refreshHeaderStatusPill();
      renderLibraryFilterPills();
      renderLibraryListOnly();
      toastMessage(`已保存并启用「${finalName}」${extraNote}`, 'success');

      if (fromPeek) {
        onOpenStateChange?.(false);
      }
    } catch (err) {
      toastMessage(err?.message || '保存定制美化失败', 'error');
    } finally {
      writerSavingId = '';
      renderWriterStage();
    }
  }

  async function handleSendWriterPrompt(rawPrompt) {
    const prompt = String(rawPrompt ?? writerInputEl?.value ?? '').trim();
    if (!prompt || writerBusy) return;

    const chosen = getSelectedCharacter();
    if (writerInputEl) writerInputEl.value = '';
    writerBusy = true;
    writerStreamChars = 0;
    const controller =
      typeof globalThis.AbortController === 'function' ? new globalThis.AbortController() : null;
    writerAbortController = controller;
    syncWriterControls();
    renderWriterStage();

    try {
      const ctx = getContext?.();
      const userName = String(ctx?.name1 || '你').trim() || '你';
      const avatarPalette = chosen?.avatarUrl
        ? await extractAvatarPaletteColors(chosen.avatarUrl)
        : [];
      const systemPrompt = buildCharacterThemeWriterSystemPrompt({
        character: chosen,
        userName,
        currentThemeName: activeThemeName,
        avatarPalette,
        layoutId: selectedLayoutId,
        tonePref: selectedTonePref,
      });

      const lastThemeTurn = [...writerTurns].reverse().find(t => t.hasTheme && t.theme);
      const messages = buildCharacterThemeWriterMessages({
        systemPrompt,
        historyTurns: writerTurns,
        latestDraftTheme: lastThemeTurn?.theme || null,
        userPrompt: prompt,
      });

      const secretsMap = await readSecretsMap({ getContext, fetchImpl }).catch(() => ({}));
      const completion = await requestAssistantCompletion({
        messages,
        store,
        getContext,
        secretsMap,
        fetchImpl,
        signal: controller?.signal || null,
        maxTokens: 8192,
        temperature: 0.72,
        stream: true,
        onProgress: progress => {
          writerStreamChars = Number(progress?.receivedChars || 0);
          const statEl = writerStageEl?.querySelector?.('.stm-ts-writer-progress');
          if (statEl && writerStreamChars > 0) {
            statEl.textContent = `「${chosen?.name || 'TA'}」正在构思配色与样式（已接收 ${writerStreamChars} 字）…`;
          }
        },
      });

      if (!completion.ok) {
        if (!completion.aborted) {
          toastMessage(completion.message || '请求模型失败，请检查当前 API 或副通道配置', 'error');
        }
        return;
      }

      const runtimeEnv = collectRuntimeConflictEnv({ getContext, store });
      const baseTheme = buildActiveThemeSnapshotFromContext({ getContext });
      const fallbackName = `${chosen?.isFallbackDesigner ? '伴侣' : chosen?.name || '专属'}·定制美化`;
      const parsed = parseCharacterThemeWriterResponse(completion.cleanText, {
        fallbackName,
        baseTheme,
        runtimeEnv,
        layoutId: selectedLayoutId,
        tonePref: selectedTonePref,
      });

      const turn = {
        id: `wt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        charName: chosen?.name || '伴侣视觉设计师',
        charAvatarUrl: chosen?.avatarUrl || '',
        userText: prompt,
        reply: parsed.reply,
        hasTheme: parsed.hasTheme,
        layoutId: parsed.layoutId || selectedLayoutId,
        theme: parsed.theme,
        draftName: parsed.theme?.name || fallbackName,
        scan: parsed.scan,
        autoFixes: parsed.autoFixes || [],
        scanExpanded: Boolean(parsed.scan && parsed.scan.level !== 'safe'),
        savedAs: '',
      };
      writerTurns.push(turn);
    } catch (err) {
      if (err?.name !== 'AbortError') {
        toastMessage(err?.message || '生成美化时发生异常', 'error');
      }
    } finally {
      writerBusy = false;
      writerAbortController = null;
      syncWriterControls();
      renderWriterStage();
      if (writerStageEl) {
        writerStageEl.scrollTop = writerStageEl.scrollHeight;
      }
    }
  }

  function renderWriterStage() {
    if (!writerStageEl) return;
    const doc = globalThis.document;
    writerStageEl.replaceChildren();
    const chosen = getSelectedCharacter();
    const entityInfo = getActiveChatEntityInfo();

    if (writerTurns.length === 0 && !writerBusy) {
      const welcome = el('div', 'stm-ts-writer-welcome');
      welcome.append(
        el(
          'div',
          'stm-ts-writer-welcome-title',
          chosen?.isFallbackDesigner
            ? '让伴侣设计师为你现写一套专属美化'
            : `让「${chosen?.name}」为你量身定制一套美化`,
        ),
        el(
          'div',
          'stm-ts-writer-welcome-desc',
          '全程走独立副通道（不写入主聊天记录），自带 SillyTavern 伴侣 防冲突护栏。生成后可先「实时预览 / 收起看实景」，满意再保存，不满意一键无损还原。',
        ),
      );
      const chips = el('div', 'stm-ts-quick-chips');
      for (const qText of CHARACTER_THEME_QUICK_PROMPTS) {
        const btn = el('button', 'stm-ts-quick-chip', qText);
        btn.type = 'button';
        btn.addEventListener('click', () => void handleSendWriterPrompt(qText));
        chips.append(btn);
      }
      welcome.append(chips);
      writerStageEl.append(welcome);
      return;
    }

    for (const turn of writerTurns) {
      const turnWrap = el('div', 'stm-ts-turn');

      const userBubble = el('div', 'stm-ts-bubble is-user', turn.userText);
      turnWrap.append(userBubble);

      const botRow = el('div', 'stm-ts-bot-row');
      const botHead = el('div', 'stm-ts-bot-head');
      if (turn.charAvatarUrl) {
        const av = el('img', 'stm-ts-bot-mini-avatar');
        av.src = turn.charAvatarUrl;
        av.alt = turn.charName;
        botHead.append(av);
      }
      botHead.append(el('span', 'stm-ts-bot-name', turn.charName));
      botRow.append(botHead);
      botRow.append(el('div', 'stm-ts-bubble is-bot', turn.reply));
      turnWrap.append(botRow);

      if (turn.hasTheme && turn.theme) {
        const isPreviewingThis = activePreviewTurnId === turn.id;
        const isSavingThis = writerSavingId === turn.id;
        const draftCard = el(
          'div',
          `stm-ts-draft-card${isPreviewingThis ? ' is-previewing' : ''}`,
        );

        const draftTop = el('div', 'stm-ts-draft-top');
        draftTop.append(buildSwatchDotsNode(turn.theme));
        const nameInput = el('input', 'stm-ts-inline-input stm-ts-draft-name-input');
        nameInput.type = 'text';
        nameInput.value = turn.draftName;
        nameInput.placeholder = '主题名称…';
        nameInput.addEventListener('input', () => {
          turn.draftName = nameInput.value;
        });
        draftTop.append(nameInput);
        draftCard.append(draftTop);

        // 0ms 瞬切风格流派条（保留角色配色与补充 CSS，无需重问模型）
        const draftLayoutRow = el('div', 'stm-ts-draft-layouts');
        draftLayoutRow.append(el('span', 'stm-ts-draft-layout-label', '换风格'));
        for (const tpl of THEME_LAYOUT_TEMPLATES) {
          const activeHere = (turn.layoutId || DEFAULT_THEME_LAYOUT_ID) === tpl.id;
          const lBtn = el(
            'button',
            `stm-ts-draft-layout-pill${activeHere ? ' is-active' : ''}`,
            tpl.id === 'auto' ? '角色原版' : tpl.label,
          );
          lBtn.type = 'button';
          lBtn.title = tpl.shortDesc;
          lBtn.addEventListener('click', () => {
            if (activeHere) return;
            turn.layoutId = tpl.id;
            turn.theme = applyLayoutTemplateToTheme(turn.theme, tpl.id);
            const env = collectRuntimeConflictEnv({ getContext, store });
            turn.scan = scanThemeConflicts(turn.theme, env);
            if (activePreviewTurnId === turn.id) {
              startLivePreviewForTurn(turn, { enterPeek: false });
            } else {
              renderWriterStage();
            }
          });
          draftLayoutRow.append(lBtn);
        }
        draftCard.append(draftLayoutRow);

        // 自动体检徽章条
        if (turn.scan) {
          const scanBar = el('div', 'stm-ts-draft-scan-bar');
          const badgeBtn = el('button', `stm-ts-scan-badge is-${turn.scan.level} is-clickable`);
          badgeBtn.type = 'button';
          badgeBtn.append(
            createIconNode(
              doc,
              turn.scan.level === 'safe' ? 'shield' : 'alert',
              'stm-inline-svg',
            ),
            el('span', '', `自动体检：${turn.scan.badgeLabel}`),
            el('span', 'stm-ts-caret', turn.scanExpanded ? '▴' : '▾'),
          );
          badgeBtn.addEventListener('click', () => {
            turn.scanExpanded = !turn.scanExpanded;
            renderWriterStage();
          });
          scanBar.append(
            badgeBtn,
            el(
              'span',
              'stm-ts-scan-meta',
              `${turn.scan.stats.toneLabel} · CSS ${formatByteLabel(turn.scan.stats.cssBytes)}`,
            ),
          );
          draftCard.append(scanBar);

          if (turn.scanExpanded) {
            draftCard.append(
              buildConflictReportNode(turn.scan, { showAutoFixes: turn.autoFixes }),
            );
          }
        }

        // 操作栏
        const actRow = el('div', 'stm-ts-draft-actions');

        const previewBtn = el(
          'button',
          `stm-pill-btn${isPreviewingThis ? ' is-primary' : ''}`,
          isPreviewingThis ? '收起看实景' : '实时预览',
        );
        previewBtn.type = 'button';
        previewBtn.addEventListener('click', () => {
          startLivePreviewForTurn(turn, { enterPeek: isPreviewingThis });
        });
        actRow.append(previewBtn);

        const saveBtn = el(
          'button',
          `stm-pill-btn${turn.savedAs ? '' : ' is-primary'}`,
          isSavingThis ? '正在保存…' : turn.savedAs ? '重新保存覆盖' : '保存并启用',
        );
        saveBtn.type = 'button';
        saveBtn.disabled = Boolean(writerSavingId);
        saveBtn.addEventListener('click', () => void handleSaveWriterTurn(turn, { bindToActiveCard: false }));
        actRow.append(saveBtn);

        if (entityInfo.active) {
          const saveBindBtn = el('button', 'stm-pill-btn', '存后绑给本卡');
          saveBindBtn.type = 'button';
          saveBindBtn.disabled = Boolean(writerSavingId);
          saveBindBtn.addEventListener('click', () =>
            void handleSaveWriterTurn(turn, { bindToActiveCard: true }),
          );
          actRow.append(saveBindBtn);
        }

        if (isPreviewingThis) {
          const revertBtn = el('button', 'stm-pill-btn', '还原原主题');
          revertBtn.type = 'button';
          revertBtn.addEventListener('click', () => {
            cancelLivePreview();
            renderWriterStage();
          });
          actRow.append(revertBtn);
        }

        draftCard.append(actRow);
        if (turn.savedAs) {
          draftCard.append(
            el('div', 'stm-ts-draft-saved-note', `已存入主题库「${turn.savedAs}」`),
          );
        }
        turnWrap.append(draftCard);
      }

      writerStageEl.append(turnWrap);
    }

    if (writerBusy) {
      const waitBox = el('div', 'stm-ts-writer-progress');
      waitBox.textContent =
        writerStreamChars > 0
          ? `「${chosen?.name || 'TA'}」正在构思配色与样式（已接收 ${writerStreamChars} 字）…`
          : `「${chosen?.name || 'TA'}」正在构思配色与样式…`;
      writerStageEl.append(waitBox);
    }
  }

  // ===========================================================================
  // 浮窗骨架构建与生命周期
  // ===========================================================================

  function syncTabVisibility() {
    if (tabLibraryBtn) tabLibraryBtn.classList.toggle('is-active', activeTab === 'library');
    if (tabWriterBtn) tabWriterBtn.classList.toggle('is-active', activeTab === 'writer');
    if (libraryPaneEl) libraryPaneEl.hidden = activeTab !== 'library';
    if (writerPaneEl) writerPaneEl.hidden = activeTab !== 'writer';
  }

  function ensureDialog() {
    if (dialogEl) return dialogEl;
    const doc = globalThis.document;
    const dlg = el('dialog', 'stm-dialog stm-theme-studio-dialog');
    dlg.id = 'stm-theme-studio-dialog';

    // 隐藏文件选择器（支持单选或多选批量导入 .json）
    fileInputEl = el('input', 'stm-ts-file-input');
    fileInputEl.type = 'file';
    fileInputEl.accept = '.json,application/json';
    fileInputEl.multiple = true;
    fileInputEl.hidden = true;
    fileInputEl.addEventListener('change', async () => {
      const files = Array.from(fileInputEl?.files || []);
      fileInputEl.value = '';
      if (files.length === 0) return;
      if (files.length > 1) {
        await handleBatchImportThemeFiles(files);
        return;
      }
      const file = files[0];
      try {
        const text = await file.text();
        const parsedRes = parseThemeJsonFileText(text, file.name);
        if (!parsedRes.ok) {
          toastMessage(parsedRes.error || '文件解析失败', 'warning');
          return;
        }
        const env = collectRuntimeConflictEnv({ getContext, store });
        const scan = scanThemeConflicts(parsedRes.theme, env);
        pendingImport = {
          theme: parsedRes.theme,
          draftName: parsedRes.theme.name,
          scan,
          fileName: file.name,
          saving: false,
        };
        activeTab = 'library';
        syncTabVisibility();
        renderPendingImportBox();
      } catch (err) {
        toastMessage(err?.message || '读取主题文件失败', 'error');
      }
    });

    // 头部
    const head = el('div', 'stm-dialog-head stm-ts-head');
    const headLeft = el('div', 'stm-ts-head-left');
    headLeft.append(
      createIconNode(doc, 'palette', 'stm-ts-head-icon'),
      el('h3', 'stm-dialog-title', '美化管理'),
    );
    headerStatusPillEl = el('span', 'stm-ts-status-pill', '');
    headLeft.append(headerStatusPillEl);

    const closeBtn = el('button', 'stm-icon-btn');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '关闭美化管理');
    closeBtn.innerHTML = svgMarkup('close');
    closeBtn.addEventListener('click', () => close());
    head.append(headLeft, closeBtn);

    // 顶部双页签栏：主题库 | 角色写美化
    const tabsBar = el('div', 'stm-ts-tabs');
    tabLibraryBtn = el('button', 'stm-ts-tab-btn is-active');
    tabLibraryBtn.type = 'button';
    tabLibraryBtn.dataset.tsTab = 'library';
    tabLibraryBtn.append(
      createIconNode(doc, 'layers', 'stm-inline-svg'),
      el('span', 'stm-ts-lib-tab-label', '主题库'),
    );
    tabLibraryBtn.addEventListener('click', () => {
      activeTab = 'library';
      syncTabVisibility();
    });

    tabWriterBtn = el('button', 'stm-ts-tab-btn');
    tabWriterBtn.type = 'button';
    tabWriterBtn.dataset.tsTab = 'writer';
    tabWriterBtn.append(createIconNode(doc, 'spark', 'stm-inline-svg'), el('span', '', '角色写美化'));
    tabWriterBtn.addEventListener('click', () => {
      activeTab = 'writer';
      syncTabVisibility();
      syncWriterControls();
      renderWriterStage();
    });
    tabsBar.append(tabLibraryBtn, tabWriterBtn);

    // ---------------- Tab 1: 主题库 ----------------
    libraryPaneEl = el('div', 'stm-ts-pane stm-ts-library-pane');

    const libToolbar = el('div', 'stm-ts-toolbar');
    const libTopRow = el('div', 'stm-ts-action-row');

    importBtnEl = el('button', 'stm-pill-btn is-primary stm-ts-import-btn');
    importBtnEl.type = 'button';
    importBtnEl.title = '支持单选（弹装前冲突体检单）或一次多选批量导入美化主题 .json';
    importBtnEl.append(
      createIconNode(doc, 'upload', 'stm-inline-svg'),
      el('span', 'stm-ts-import-label', '导入美化 (.json)'),
    );
    importBtnEl.addEventListener('click', () => {
      if (batchImporting) return;
      fileInputEl?.click();
    });

    groupMgrBtn = el('button', 'stm-pill-btn stm-ts-grpmgr-btn');
    groupMgrBtn.type = 'button';
    groupMgrBtn.append(
      createIconNode(doc, 'folderplus', 'stm-inline-svg'),
      el('span', 'stm-ts-grpmgr-label', '管理分组'),
    );
    groupMgrBtn.addEventListener('click', () => {
      groupMgrOpen = !groupMgrOpen;
      renamingGroupId = '';
      renderLibraryHeaderControls();
    });

    batchModeBtn = el('button', 'stm-pill-btn stm-ts-batch-btn');
    batchModeBtn.type = 'button';
    batchModeBtn.title = '多选批量删除美化或批量移入分组（当前使用中主题自动受保护）';
    batchModeBtn.append(
      createIconNode(doc, 'list', 'stm-inline-svg'),
      el('span', 'stm-ts-batch-label', '批量管理'),
    );
    batchModeBtn.addEventListener('click', () => {
      batchMode = !batchMode;
      batchConfirmDelete = false;
      if (!batchMode) {
        batchSelectedThemes.clear();
      } else {
        expandedCard = { theme: '', panel: '' };
        confirmDeleteTheme = '';
        renamingThemeName = '';
      }
      renderLibraryHeaderControls();
      renderLibraryListOnly();
    });

    syncToggleBtn = el('button', 'stm-pill-btn stm-ts-sync-btn');
    syncToggleBtn.type = 'button';
    syncToggleBtn.title = '切换主题时自动同步开启/关闭配套背景图、酒馆助手脚本与全局正则';
    syncToggleBtn.append(
      createIconNode(doc, 'link', 'stm-inline-svg'),
      el('span', 'stm-ts-sync-label', '联动：开'),
    );
    syncToggleBtn.addEventListener('click', () => {
      const curOn = normalizeAppearanceStudio(store.get().appearanceStudio).companionAutoSync !== false;
      const next = setThemeCompanionAutoSync(store.get().appearanceStudio, !curOn);
      updateAppearanceStudio(next.appearanceStudio);
      renderLibraryHeaderControls();
      if (!curOn) {
        const syncRes = syncThemeCompanionsForActiveTheme({ getContext, store });
        const note = formatCompanionSyncToastNote(syncRes);
        toastMessage(note ? `已开启主题配套联动，并${note}` : '已开启主题配套联动', 'success');
      } else {
        toastMessage('已暂停主题配套自动联动', 'info');
      }
    });

    libTopRow.append(importBtnEl, groupMgrBtn, batchModeBtn, syncToggleBtn);

    const searchWrap = el('div', 'stm-el-search-wrap stm-ts-search-wrap');
    searchWrap.append(createIconNode(doc, 'search', 'stm-el-search-icon'));
    searchInputEl = el('input', 'stm-el-search-input stm-ts-search-input');
    searchInputEl.type = 'search';
    searchInputEl.placeholder = '搜主题名称…';
    searchInputEl.addEventListener('input', () => {
      searchQuery = searchInputEl.value;
      if (batchMode) renderBatchManageBar();
      renderLibraryListOnly();
    });
    searchWrap.append(searchInputEl);

    filterBarEl = el('div', 'stm-ts-filters');
    filterBarEl.hidden = true;

    libToolbar.append(libTopRow, searchWrap, filterBarEl);
    importBoxSlotEl = el('div', 'stm-ts-slot');
    groupMgrSlotEl = el('div', 'stm-ts-slot');
    batchBarSlotEl = el('div', 'stm-ts-slot');
    listSlotEl = el('div', 'stm-ts-list');

    libraryPaneEl.append(libToolbar, importBoxSlotEl, groupMgrSlotEl, batchBarSlotEl, listSlotEl);

    // ---------------- Tab 2: 角色写美化 ----------------
    writerPaneEl = el('div', 'stm-ts-pane stm-ts-writer-pane');
    writerPaneEl.hidden = true;

    const writerHeadBar = el('div', 'stm-ts-writer-bar');
    const charPickWrap = el('div', 'stm-ts-char-pick');
    writerCharAvatarEl = el('span', 'stm-ts-writer-avatar');
    writerCharSelectEl = el('select', 'stm-ts-char-select');
    writerCharSelectEl.setAttribute('aria-label', '选择为你写美化的角色');
    writerCharSelectEl.addEventListener('change', () => {
      selectedCharId = writerCharSelectEl.value;
      syncWriterControls();
      renderWriterStage();
    });
    charPickWrap.append(writerCharAvatarEl, writerCharSelectEl);

    const writerBarRight = el('div', 'stm-ts-writer-bar-right');
    writerChannelBtn = el('button', 'stm-ts-channel-pill', '跟随当前 API');
    writerChannelBtn.type = 'button';
    writerChannelBtn.addEventListener('click', () => {
      if (typeof onOpenApiDock === 'function') {
        close({ restorePreview: false });
        onOpenApiDock();
      }
    });

    writerClearBtn = el('button', 'stm-ts-chip-btn', '清空');
    writerClearBtn.type = 'button';
    writerClearBtn.addEventListener('click', () => {
      if (writerBusy) return;
      writerTurns = [];
      cancelLivePreview({ silent: true });
      syncWriterControls();
      renderWriterStage();
    });

    writerBarRight.append(writerChannelBtn, writerClearBtn);
    writerHeadBar.append(charPickWrap, writerBarRight);

    // 风格流派 + 深浅基调轻量选择条
    const writerLayoutWrap = el('div', 'stm-ts-layout-wrap');
    writerLayoutBarEl = el('div', 'stm-ts-layout-bar');
    writerLayoutDescEl = el('div', 'stm-ts-layout-desc', '');
    const renderLayoutPicker = () => {
      writerLayoutBarEl.replaceChildren();
      writerLayoutBarEl.append(el('span', 'stm-ts-layout-label', '基调'));
      for (const tone of THEME_TONE_PREFERENCES) {
        const isToneSel = selectedTonePref === tone.id;
        const tBtn = el('button', `stm-ts-tone-pill${isToneSel ? ' is-active' : ''}`, tone.label);
        tBtn.type = 'button';
        tBtn.dataset.toneId = tone.id;
        tBtn.addEventListener('click', () => {
          selectedTonePref = tone.id;
          renderLayoutPicker();
        });
        writerLayoutBarEl.append(tBtn);
      }
      writerLayoutBarEl.append(el('span', 'stm-ts-layout-sep', '|'));
      writerLayoutBarEl.append(el('span', 'stm-ts-layout-label', '风格'));
      for (const tpl of THEME_LAYOUT_TEMPLATES) {
        const isSel = selectedLayoutId === tpl.id;
        const btn = el('button', `stm-ts-layout-pill${isSel ? ' is-active' : ''}`, tpl.label);
        btn.type = 'button';
        btn.dataset.layoutId = tpl.id;
        btn.title = tpl.shortDesc;
        btn.addEventListener('click', () => {
          selectedLayoutId = tpl.id;
          renderLayoutPicker();
        });
        writerLayoutBarEl.append(btn);
      }
      const curTpl = getThemeLayoutTemplate(selectedLayoutId);
      writerLayoutDescEl.textContent = curTpl.shortDesc;
    };
    renderLayoutPicker();
    writerLayoutWrap.append(writerLayoutBarEl, writerLayoutDescEl);

    writerStageEl = el('div', 'stm-ts-writer-stage');

    const writerComposer = el('div', 'stm-ts-writer-composer');
    writerInputEl = el('textarea', 'stm-ts-writer-input');
    writerInputEl.rows = 2;
    writerInputEl.addEventListener('keydown', evt => {
      if (evt.key === 'Enter' && !evt.shiftKey && !evt.isComposing) {
        evt.preventDefault();
        void handleSendWriterPrompt();
      }
    });

    writerSendBtn = el('button', 'stm-pill-btn is-primary stm-ts-writer-send');
    writerSendBtn.type = 'button';
    writerSendBtn.addEventListener('click', () => {
      if (writerBusy && writerAbortController) {
        writerAbortController.abort();
        return;
      }
      void handleSendWriterPrompt();
    });

    writerComposer.append(writerInputEl, writerSendBtn);
    writerPaneEl.append(writerHeadBar, writerLayoutWrap, writerStageEl, writerComposer);

    dlg.append(fileInputEl, head, tabsBar, libraryPaneEl, writerPaneEl);

    dlg.addEventListener('click', evt => {
      if (evt.target === dlg) close();
    });
    dlg.addEventListener('cancel', evt => {
      evt.preventDefault();
      close();
    });

    doc.body?.appendChild?.(dlg);
    dialogEl = dlg;
    return dlg;
  }

  function open(options = {}) {
    onBeforeOpen?.();
    ensureDialog();
    removePreviewBar();

    if (options?.tab === 'writer' || options?.tab === 'library') {
      activeTab = options.tab;
    } else if (!options?.keepTab) {
      activeTab = 'library';
    }

    const host = getHostThemeState({ getContext });
    activeThemeName = host.activeTheme || activeThemeName;
    if (themeNames.length === 0) {
      themeNames = host.themeNames;
    }

    // 每次打开自动对齐当前正在聊的角色（若切了新卡且尚未开始多轮对话）
    if (writerTurns.length === 0) {
      const chars = listAvailableThemeCharacters(getContext?.());
      availableChars = chars;
      selectedCharId = chars[0]?.id || '__companion_designer__';
    }

    syncTabVisibility();
    refreshHeaderStatusPill();
    renderLibraryHeaderControls();
    renderLibraryFilterPills();
    renderLibraryListOnly();
    syncWriterControls();
    renderWriterStage();

    showDialogElement();
    onOpenStateChange?.(true);
    void reloadCatalog();
  }

  function destroy() {
    close({ restorePreview: true });
    removePreviewBar();
    dialogEl?.remove?.();
    dialogEl = null;
    fileInputEl = null;
    headerStatusPillEl = null;
    tabLibraryBtn = null;
    tabWriterBtn = null;
    libraryPaneEl = null;
    writerPaneEl = null;
    importBtnEl = null;
    syncToggleBtn = null;
    groupMgrBtn = null;
    batchModeBtn = null;
    importBoxSlotEl = null;
    groupMgrSlotEl = null;
    batchBarSlotEl = null;
    searchInputEl = null;
    filterBarEl = null;
    listSlotEl = null;
    writerCharAvatarEl = null;
    writerCharSelectEl = null;
    writerChannelBtn = null;
    writerClearBtn = null;
    writerLayoutBarEl = null;
    writerLayoutDescEl = null;
    writerStageEl = null;
    writerInputEl = null;
    writerSendBtn = null;
  }

  return {
    open,
    close,
    isOpen,
    refresh: () => {
      if (isDialogOpen()) {
        refreshHeaderStatusPill();
        renderLibraryHeaderControls();
        renderLibraryFilterPills();
        renderLibraryListOnly();
        syncWriterControls();
      }
    },
    destroy,
  };
}
