/**
 * ST伴侣 (st-mate) · 顶栏下拉「角色档案与清爽世界书一体页」(.stm-char-world-dock)
 * 视觉与交互准则：
 * 1. 点击顶栏左上角 [头像 + 角色名] 展开，桌面端对齐 #sheld 聊天主栏宽度，窄屏 (<=1000px) 100vw 贴边；
 * 2. 与 apiDock / presetDock / readerDock / 原生抽屉 / 设置弹窗完美互斥自动收起；关闭模块开关时无损回退酒馆原生角色/世界书抽屉；
 * 3. Tab 1「角色档案」：高清立绘大图预览、一键导出 PNG/JSON（导出前自动 flush 草稿）、专属预设绑定秒切 + 主世界书绑定、开场白预览增删改与「开局第1楼一键换开场白」、核心设定折叠编辑（V1+V2 双写）；
 * 4. Tab 2「清爽世界书」：四源生效聚合、未启用世界书强预警一键绑定、预设世界书槽位双关自检修复、人话蓝绿灯切换、绿灯空词预警、中英文逗号关键词解析与 300ms 防串书自动落盘。
 */

import { computeDockContentBounds, detectPlatform, hasActiveChatSelection } from '../core/env.js?v=1.0.8';
import { createDesktopDockController } from '../core/desktop-dock-layout.js?v=1.1.21';
import { saveExportBlob } from '../core/file-saver.js?v=1.1.40';
import { openFullscreenTextEditor } from '../core/fullscreen-text-modal.js?v=1.0.8';
import { createIconNode, svgMarkup } from '../core/icons.js?v=1.0.34';
import { createSearchablePicker } from './searchable-picker.js?v=1.1.45';
import { copyTextSafely } from '../core/suite-guard.js?v=1.0.23';
import {
  closeAllNativeDrawers,
  isExternalFloatingOverlayTarget,
  openNativeDrawer,
  resolveAssetHref,
  returnToHomeScreen,
  toastMessage,
} from '../shell/host-actions.js?v=1.0.64';
import {
  formatSubtleImportTime,
  getBoundPresetForEntity,
  getHostPresetState,
  applyPresetSnapshotToHost,
  captureCurrentPresetSnapshot,
  persistCurrentHostPreset,
  primeHostOpenAiModule,
  readSmartGroupsThemeGroups,
  readStoredPresetByName,
  readTtPresetGroupsState,
  selectHostPresetByName,
  setBoundPresetForEntity,
  syncHostPromptManagerAndSettings,
} from './preset-backend.js?v=1.1.49';
import {
  formatCompanionSyncToastNote,
  getAppearanceBindingForEntity,
  getHostThemeState,
  reapplyBoundAppearanceForEntity,
  resolveEffectiveThemeGroups,
  setBoundThemeForEntity,
} from './theme-binding.js?v=1.1.66';
import {
  bindQrSetToScope,
  createAndBindQrSet,
  createQrItem,
  deleteQrItem,
  executeQrItem,
  importQrSetAndBind,
  readCharacterQrState,
  serializeQrSetExport,
  setBoundQrSetVisible,
  setQuickReplyGlobalEnabled,
  unbindQrSetFromScope,
  updateQrItem,
} from './char-qr-backend.js?v=1.0.62';
import { importWorldBookFileToHost } from './smart-importer.js?v=1.0.58';
import {
  deleteLibraryCharacterCard,
  inspectExclusiveCharacterWorldBooks,
} from './char-library-backend.js?v=1.0.72';
import { stitchWorldbookEntriesIntoCurrent } from './preset-stitch.js?v=1.1.24';
import {
  ENTRY_LIBRARY_CHANGED_EVENT,
  applyExtraWorldEntryFields,
  buildWorldLibraryDraft,
  findMatchingLibraryItem,
  getEntryLibraryCounts,
  readEntryLibraryItems,
  toWorldEntryInit,
  upsertEntryLibraryItem,
  upsertEntryLibraryItemsBatch,
} from './entry-library-backend.js?v=1.1.52';
import { createEntryLibraryPanel } from './entry-library-panel.js?v=1.1.52';
import {
  applyGreetingsFindReplace,
  applyWorldbookFindReplace,
  createFindReplacePanel,
  scanGreetingsMatches,
  scanWorldbookMatches,
} from './find-replace.js?v=1.1.66';
import {
  CHAR_PROFILE_AUTO_SAVE_MS,
  REGEX_PLACEMENT_OPTIONS,
  WI_DEPTH_ROLE_OPTIONS,
  WI_POSITION_OPTIONS,
  WORLD_ENTRY_SORT_OPTIONS,
  WORLD_INFO_AUTO_SAVE_MS,
  adoptGlobalRegexScriptsToCharacter,
  applyGreetingToFirstChatFloor,
  assignWorldInfoEntryToGroup,
  batchAssignWorldInfoEntriesToGroup,
  batchDeleteWorldInfoBookEntries,
  batchSetWorldInfoEntriesDoubleRecursion,
  batchSetWorldInfoEntriesEnabled,
  batchSetWorldInfoEntriesTriggerMode,
  batchUpdateWorldBookGroupMembers,
  bindCharacterPrimaryWorldBook,
  bindChatWorldBook,
  buildAddAlternateGreetingPatch,
  buildDeleteAlternateGreetingPatch,
  buildGreetingEditPatch,
  buildOrderedWorldInfoEntryGroupOptions,
  cleanupDeletedWorldBookFavorites,
  countUnicodeChars,
  createCharacterProfileAutoSaver,
  createHostWorldBook,
  createWorldBookAutoSaver,
  createWorldBookGroup,
  createWorldInfoBookEntry,
  createWorldInfoEntryGroup,
  cycleWorldInfoEntryTriggerMode,
  deleteCharacterGalleryItem,
  deleteHostWorldBooks,
  deleteWorldBookGroup,
  collectCharacterBoundWorldbooksMap,
  deleteWorldInfoBookEntry,
  deleteWorldInfoEntryGroup,
  detectEmbeddedCharacterPersona,
  duplicateWorldInfoBookEntry,
  enablePresetWorldInfoSlots,
  ensureCharacterUnshallowed,
  exportActiveCharacterCard,
  exportRegexScriptToJsonFile,
  exportWorldInfoBookToJsonFile,
  filterWorldInfoEntries,
  formatWorldInfoKeywords,
  getCachedHostWorldInfoModule,
  getCoverCacheRevision,
  getWorldInfoEntryGroupSubtreeIds,
  importAndBindEmbeddedPersona,
  importScopedRegexScriptsToCharacter,
  inspectEmbeddedCharacterBook,
  inspectPresetWorldInfoSlots,
  inspectWorldBookActivation,
  isWorldBookConflictError,
  isYantaiMemoryWorldbookName,
  loadHostWorldBook,
  migrateRenamedWorldBookInStudio,
  moveWorldInfoEntryGroupOrder,
  normalizeRegexScriptEntry,
  parseCharacterAddedAt,
  primeHostWorldInfoModule,
  addTagToEntity,
  readActiveCharacterProfile,
  readBoundPersonaForCharacter,
  readCharacterCoverGallery,
  readCharacterScopedRegexState,
  readEntityTagState,
  readExternalWorldbookLibraryGroups,
  readGlobalRegexScripts,
  readWorldInfoEntries,
  readWorldInfoEntryGroupToggleMemory,
  readWorldInfoEntryGroups,
  reconcileManualGlobalWorldBookToggle,
  refreshHostWorldInfoList,
  reimportEmbeddedCharacterBook,
  applyWorldToggleSnapshot,
  captureWorldToggleSnapshot,
  computeWorldBookTokenStats,
  deleteWorldToggleSnapshot,
  removeTagFromEntity,
  renameHostWorldBook,
  renameWorldBookGroup,
  renameWorldInfoEntryGroup,
  renameWorldToggleSnapshot,
  reorderWorldInfoBookEntry,
  replaceCharacterCardFromFile,
  replacePrimaryCharacterAvatarFile,
  resolveGalleryImageHref,
  resolveWorldInfoActivationState,
  restoreWorldInfoEntriesDoubleRecursion,
  sanitizeHostWorldBookName,
  saveCharacterProfilePatch,
  saveCharacterScopedRegexScripts,
  saveHostWorldBook,
  setAllWorldInfoEntryGroupsCollapsed,
  setCharacterExtraWorldBookEnabled,
  setCharacterScopedRegexAllowed,
  setChatWorldBookEnabled,
  setGlobalWorldBookEnabled,
  setGlobalWorldBooksBatch,
  setWorldInfoEntryGroupCollapsed,
  setWorldInfoEntryGroupEnabled,
  sortWorldInfoEntries,
  summarizeRegexScriptScope,
  syncActivePersonaLorebookToHost,
  syncChatWorldBooksForActiveChat,
  toggleBookInWorldBookGroup,
  toggleFavoriteWorldBook,
  toggleWorldInfoEntryEnabled,
  transferWorldInfoEntriesBetweenBooks,
  undoWorldInfoTransfer,
  updateWorldInfoBookEntry,
  uploadCharacterGalleryFiles,
  upsertWorldToggleSnapshot,
  writeCharacterCoverGallery,
} from './char-world-backend.js?v=1.1.73';
import { openCardUpdateDiffModal } from './card-update-diff.js?v=1.1.73';

function appendGroupedBindOptions(doc, select, names, groupsState, { formatLabel, isSelected }) {
  const list = Array.isArray(names) ? names : [];
  if (groupsState?.available && Array.isArray(groupsState.groups) && groupsState.groups.length > 0) {
    const validSet = new Set(list);
    const emitted = new Set();
    for (const grp of groupsState.groups) {
      const members = (Array.isArray(grp.members) ? grp.members : []).filter(
        name => validSet.has(name) && !emitted.has(name),
      );
      if (members.length === 0) continue;
      const optGroup = doc.createElement('optgroup');
      optGroup.label = `${grp.name} (${members.length})`;
      for (const name of members) {
        emitted.add(name);
        const opt = doc.createElement('option');
        opt.textContent = formatLabel(name);
        opt.value = name;
        opt.selected = Boolean(isSelected(name));
        optGroup.append(opt);
      }
      select.append(optGroup);
    }
    const remaining = list.filter(name => !emitted.has(name));
    if (remaining.length > 0) {
      const uncatGroup = doc.createElement('optgroup');
      uncatGroup.label = `未分组 (${remaining.length})`;
      for (const name of remaining) {
        const opt = doc.createElement('option');
        opt.textContent = formatLabel(name);
        opt.value = name;
        opt.selected = Boolean(isSelected(name));
        uncatGroup.append(opt);
      }
      select.append(uncatGroup);
    }
    return;
  }

  for (const name of list) {
    const opt = doc.createElement('option');
    opt.textContent = formatLabel(name);
    opt.value = name;
    opt.selected = Boolean(isSelected(name));
    select.append(opt);
  }
}

const CORE_FIELD_DEFS = Object.freeze([
  {
    id: 'description',
    title: '角色设定描述',
    placeholder: '填写角色外貌、身份、核心过往与人物设定…',
    rows: 11,
    showLiveCharCount: true,
    longDefault: true,
  },
  {
    id: 'personality',
    title: '性格特征',
    placeholder: '简明概括角色的性格底色、说话风格与行为动机…',
    rows: 6,
  },
  {
    id: 'scenario',
    title: '场景与背景',
    placeholder: '当前故事发生的时代、地点与开场处境…',
    rows: 6,
  },
  {
    id: 'creatorNotes',
    title: '作者注释 / 食用指南',
    placeholder: '仅供玩家阅读的食用说明、排雷或推荐玩法（不会发给 AI）…',
    rows: 6,
  },
  {
    id: 'charPrompts',
    title: '角色专属提示词',
    isDualPrompt: true,
  },
  {
    id: 'mesExample',
    title: '对话示例',
    placeholder: '<START>\n{{user}}: 你好。\n{{char}}: 抬眸看了你一眼…',
    rows: 7,
  },
]);

export function createCharWorldDock({
  getContext,
  store,
  baselineTracker = null,
  onBeforeOpen,
  onOpenStateChange,
  onPresetChanged,
  onAppearanceChanged = null,
  onCharacterChanged,
  onOpenCharLibrary = null,
  onImportCharacter = null,
  onOpenContextLens = null,
  onDesktopLayoutChange = null,
}) {
  let dockEl = null;
  let headerEl = null;

  const desktopLayout = createDesktopDockController({
    dockId: 'charWorld',
    title: '角色与世界书',
    preferredSide: 'right',
    store,
    getDockEl: () => dockEl,
    isOpen: () => isOpen,
    onLayoutChange: layout => onDesktopLayoutChange?.(layout),
    onQuickSave: () => {
      void flushAllPendingSaves().then(() => {
        setSaveBadge('ok', '已保存');
        toastMessage('已保存当前角色与世界书改动', 'success');
      });
    },
  });
  let bodyEl = null;
  let lightboxEl = null;

  let isOpen = false;
  let activeTab = 'char'; // 'char' | 'world'
  let lastOpenedAt = 0;
  let boundsRaf = 0;
  let internalBusy = false;
  let pointerInsideDown = false;
  let pendingRefreshAfterPointerUp = false;
  let wiEntryDragCleanup = null;

  function cancelWiEntryDrag() {
    if (typeof wiEntryDragCleanup === 'function') {
      const fn = wiEntryDragCleanup;
      wiEntryDragCleanup = null;
      fn();
    }
  }

  // 角色档案局部交互状态
  let lastEntityKey = '';
  let lastChatSessionKey = '';
  let renamingCharName = false;
  let charNameDraft = '';
  let selectedGreetingIndex = 0;
  let greetingSectionOpen = false;
  let editingGreeting = false;
  let confirmDeleteGreeting = false;
  let greetingFindReplaceUndo = null; // { avatar, chid, firstMes, alternateGreetings }
  let exportMenuOpen = false;
  let exportingFormat = '';
  let exportIncludePersona = false;
  let importingEmbeddedPersona = false;
  let coverStudioOpen = false;
  let uploadingCoverBusy = false;
  let replaceCardPanelOpen = false;
  let replacingCardBusy = false;
  let scopedRegexSectionOpen = false;
  let scopedRegexBusy = false;
  let scopedRegexReloading = false;
  let editingRegexId = '';
  let regexEditorDraft = null;
  let confirmDeleteRegexId = '';
  let globalRegexPickerOpen = false;
  let globalRegexQuery = '';
  let scopedRegexQuery = '';
  let adoptDisableGlobal = true;
  const selectedGlobalRegexIds = new Set();
  let qrSectionOpen = false;
  let qrBusy = false;
  let qrPickerOpen = false;
  let qrPickerScope = 'character';
  let qrPickerQuery = '';
  let qrCreateOpen = false;
  let qrCreateScope = 'character';
  let qrCreateNameDraft = '';
  const expandedQrSetKeys = new Set();
  let editingQrTargetKey = ''; // `${setName}::${qrId}` | `${setName}::__new__`
  let qrItemEditorDraft = null;
  let confirmDeleteQrKey = '';
  const openFieldSections = new Set(); // 核心设定默认全部折叠，保持角色画册感与防剧透
  const expandedEditorIds = new Set(); // 长文本编辑框「展开大框」态记忆
  const charDraftMap = new Map(); // avatar -> unsaved patch overlay

  // 世界书与角色/群聊名录快切局部交互状态
  const HOME_DIR_CHUNK_STEP = 60;
  let charSwitcherOpen = false;
  let tagEditorOpen = false;
  let tagDraft = '';
  let homeDirQuery = '';
  let homeDirScrollTop = 0;
  let homeDirVisibleLimit = HOME_DIR_CHUNK_STEP;
  let lastBodyScrollAt = 0;
  let deferredRefreshTimer = 0;
  let lastRenderedRefreshSig = '';
  let worldInfoExternalRev = 0;
  let openingEntityBusy = false;
  let selectedWorldBook = '';
  let loadedBookName = '';
  let loadedBookData = null;
  let loadingBookName = '';
  let loadSeq = 0;
  let libraryOpen = false;
  let entryLibraryOpen = false;
  let worldEntryLibraryPanel = null;
  let worldEntryLibBadgeEl = null;
  let worldEntryLibHostEl = null;
  let libraryQuery = '';
  let libraryOnlyFav = false;
  let libraryScrollTop = 0;
  let quickJumpSearchOpen = false;
  let quickJumpSearchQuery = '';
  const quickJumpExpandedGroups = new Set();
  let quickJumpGroupsSeeded = false;
  let libraryBatchMode = false;
  const librarySelectedBooks = new Set();
  let libBatchGroupTargetId = '';
  let libBatchNewGroupDraft = '';
  let confirmDeleteBookName = '';
  let confirmDeleteOutsideBook = '';
  let confirmBatchDeleteBooks = false;
  let deletingBooksBusy = false;
  let importingBooksBusy = false;
  let exportingBookBusy = false;
  let creatingBookOpen = false;
  let newBookNameDraft = '';
  let snapshotPanelOpen = false;
  let snapshotNameDraft = '';
  let renamingSnapshotId = '';
  let renameSnapshotDraft = '';
  let confirmDeleteSnapshotId = '';
  let applyingSnapshotBusy = false;
  let renamingBookTarget = '';
  let renameBookDraft = '';
  let renamingBookBusy = false;
  let activeLibGroupId = 'all'; // 'all' | 'char_bound' | 'memory' | 'ungrouped' | group.id
  let memoryLibSectionExpanded = false;
  let creatingLibGroupOpen = false;
  let newLibGroupDraft = '';
  let renamingLibGroupId = '';
  let renameLibGroupDraft = '';
  let confirmDeleteLibGroupId = '';
  let pickingBooksForGroupId = '';
  let pickHideCharBoundBooks = false;
  let assigningBookGroupName = '';
  let confirmDeleteCharOpen = false;
  let deleteCharWithChats = false;
  let deleteCharWithWorld = false;
  let deletingCharBusy = false;
  let reimportBookOpen = false;
  let reimportingBookBusy = false;
  let wiSearchQuery = '';
  let wiFilterMode = 'all'; // 'all' | 'constant' | 'keyword' | 'disabled'
  let wiTokenSortDesc = false;
  let wiCurrentPage = 1;
  const wiGroupPages = new Map();
  const wiLargeBookTipDismissed = new Set();
  const WI_LARGE_BOOK_TIP_THRESHOLD = 150;
  const WI_PAGE_SIZE_OPTIONS = Object.freeze([
    { value: 0, label: '分页：全部' },
    { value: 25, label: '25 条/页' },
    { value: 50, label: '50 条/页' },
    { value: 100, label: '100 条/页' },
  ]);
  let expandedEntryUid = null;
  let confirmDeleteEntryUid = null;
  let wiBatchMode = false;
  const wiSelectedEntryUids = new Set();
  let confirmBatchDeleteWiEntries = false;
  let confirmBatchDoubleRecAction = ''; // '' | 'enable' | 'disable'
  let wiLastDoubleRecUndo = null; // { bookName, enabled, count, previousStates }
  let wiBatchCreateGroupOpen = false;
  let wiBatchNewGroupDraft = '';
  let wiTransferPanelOpen = false;
  let wiTransferTargetKind = 'worldbook'; // 'worldbook' | 'preset'
  let wiTransferTargetBook = '';
  let wiTransferNewBookName = '';
  let wiTransferMode = 'copy'; // 'copy' | 'move'
  let wiTransferSkipDupes = true;
  let wiTransferTargetGroup = '';
  let wiTransferPresetPlacement = 'end'; // 'end' | 'start'
  let wiTransferPresetEnableMode = 'enable'; // 'enable' | 'keep' | 'disable'
  let wiTransferPresetDepthMode = 'preserve'; // 'preserve' | 'relative'
  let wiTransferPresetCreateGroup = true;
  let wiTransferPresetGroupDraft = '';
  let wiTransferPresetGroupDirty = false;
  let wiTransferBusy = false;
  let wiLastTransferUndo = null; // undoToken from transferWorldInfoEntriesBetweenBooks
  let wiLastPresetStitchUndo = null; // snapshot from captureCurrentPresetSnapshot
  const MAX_WI_EDIT_UNDO_STEPS = 15;
  let wiEditUndoStack = []; // { id, bookName, label, bookClone, expandedUid }[]
  let wiEntryOpenSnapshot = null; // { bookName, uid, entryClone, groupId, bookClone, undoStepId, dirty }
  let wiUndoStepSeq = 0;
  let wiGroupManageOpen = false;
  let newWiGroupDraft = '';
  let newWiGroupParentId = '';
  let wiBatchNewGroupParentId = '';
  let creatingWiSubgroupParentId = '';
  let newWiSubgroupDraft = '';
  let renamingWiGroupId = '';
  let renameWiGroupDraft = '';
  let confirmDeleteWiGroupId = '';
  let ungroupedWiCollapsed = false;
  let ptLibGroupViewEnabled = true;
  const ptLibGroupExpanded = new Map();
  const ptWiEntryCollapseState = new Map();
  const swipeSyncTimers = [];

  let saveBadgeState = { tone: 'idle', text: '自动保存' };

  const liveRefs = {
    saveBadgeEl: null,
    worldCountPillEl: null,
    wiEntryListWrap: null,
    wiFilterBarWrap: null,
    wiEditUndoPillEl: null,
    wiEditUndoLabelEl: null,
    wiEntryRevertBtnEl: null,
    greetingFindReplaceSlotEl: null,
    greetingFindReplaceBtnEl: null,
  };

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

  function findRawWorldEntryKey(bookData, uid) {
    const entries = bookData?.entries;
    if (!entries || typeof entries !== 'object') return null;
    if (Object.prototype.hasOwnProperty.call(entries, uid)) return uid;
    const strKey = String(uid);
    if (Object.prototype.hasOwnProperty.call(entries, strKey)) return strKey;
    return null;
  }

  function getWorldUndoStepsForBook(bookName) {
    if (!bookName) return [];
    return wiEditUndoStack.filter(step => step && step.bookName === bookName);
  }

  function refreshWorldUndoUiLive(bookName) {
    const steps = getWorldUndoStepsForBook(bookName);
    const pill = liveRefs.wiEditUndoPillEl;
    if (pill) {
      pill.hidden = steps.length === 0;
      const latest = steps[steps.length - 1];
      pill.title = latest
        ? `点击撤回上一步：${latest.label}（最多保留最近 ${MAX_WI_EDIT_UNDO_STEPS} 步修改）`
        : '暂无可撤回修改';
      if (liveRefs.wiEditUndoLabelEl) {
        liveRefs.wiEditUndoLabelEl.textContent = `撤回 (${steps.length})`;
      }
    }
    const revBtn = liveRefs.wiEntryRevertBtnEl;
    if (revBtn) {
      const isDirty = Boolean(
        wiEntryOpenSnapshot &&
          wiEntryOpenSnapshot.bookName === bookName &&
          wiEntryOpenSnapshot.uid === String(expandedEntryUid) &&
          wiEntryOpenSnapshot.dirty,
      );
      revBtn.hidden = !isDirty;
    }
  }

  function captureWorldEntryOpenSnapshot(bookName, uid) {
    if (!bookName || uid === null || uid === undefined || !loadedBookData) {
      wiEntryOpenSnapshot = null;
      return;
    }
    const rawKey = findRawWorldEntryKey(loadedBookData, uid);
    if (rawKey === null) {
      wiEntryOpenSnapshot = null;
      return;
    }
    const gState = readWorldInfoEntryGroups(loadedBookData, { getContext, bookName });
    wiEntryOpenSnapshot = {
      bookName,
      uid: String(uid),
      entryClone: safeDeepClone(loadedBookData.entries[rawKey]),
      groupId: gState?.entries?.[String(uid)]?.groupId || '',
      bookClone: safeDeepClone(loadedBookData),
      undoStepId: 0,
      dirty: false,
    };
  }

  function pushWorldEditUndoStep(
    bookName,
    label,
    { bookSnapshot = null, expandedUid = expandedEntryUid } = {},
  ) {
    if (!bookName || !loadedBookData) return 0;
    const snap = bookSnapshot ? safeDeepClone(bookSnapshot) : safeDeepClone(loadedBookData);
    const id = ++wiUndoStepSeq;
    wiEditUndoStack.push({
      id,
      bookName,
      label: String(label || '修改条目'),
      bookClone: snap,
      expandedUid,
    });
    const bookSteps = getWorldUndoStepsForBook(bookName);
    if (bookSteps.length > MAX_WI_EDIT_UNDO_STEPS) {
      const oldestId = bookSteps[0].id;
      const dropIdx = wiEditUndoStack.findIndex(s => s.id === oldestId);
      if (dropIdx >= 0) wiEditUndoStack.splice(dropIdx, 1);
    }
    refreshWorldUndoUiLive(bookName);
    return id;
  }

  function undoLastWorldEdit(bookName, listContainer, filterBarContainer) {
    if (!bookName) return false;
    const idx = wiEditUndoStack.map(s => s.bookName).lastIndexOf(bookName);
    if (idx < 0) return false;
    const [step] = wiEditUndoStack.splice(idx, 1);
    loadedBookData = safeDeepClone(step.bookClone);
    confirmDeleteEntryUid = null;
    wiEntryOpenSnapshot = null;
    if (
      step.expandedUid !== null &&
      step.expandedUid !== undefined &&
      findRawWorldEntryKey(loadedBookData, step.expandedUid) !== null
    ) {
      expandedEntryUid = step.expandedUid;
      captureWorldEntryOpenSnapshot(bookName, step.expandedUid);
    } else {
      expandedEntryUid = null;
    }
    worldAutoSaver.schedule(bookName, loadedBookData);
    toastMessage(`已撤回：${step.label}`, 'success');
    if (listContainer && filterBarContainer) {
      renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
        anchorUid: expandedEntryUid,
      });
    }
    worldFindReplacePanel.refresh();
    return true;
  }

  const worldFindReplacePanel = createFindReplacePanel({
    mode: 'worldbook',
    getTargetName: () => selectedWorldBook || loadedBookName || '',
    scan: opts => {
      if (!loadedBookData || loadedBookName !== selectedWorldBook) {
        return { entries: [], totalMatches: 0, totalEntries: 0 };
      }
      return scanWorldbookMatches(loadedBookData, opts);
    },
    apply: opts => {
      const bookName = selectedWorldBook;
      if (!bookName || !loadedBookData || loadedBookName !== bookName) {
        return { ok: false, modifiedEntries: 0, totalReplacements: 0, modifiedUids: [] };
      }
      const preSnap = safeDeepClone(loadedBookData);
      const res = applyWorldbookFindReplace(loadedBookData, opts);
      if (res.ok) {
        const labelQuery = String(opts.query || '').slice(0, 14);
        pushWorldEditUndoStep(
          bookName,
          `查找替换「${labelQuery}」(${res.totalReplacements} 处)`,
          {
            bookSnapshot: preSnap,
            expandedUid: expandedEntryUid,
          },
        );
        wiEntryOpenSnapshot = null;
        worldAutoSaver.schedule(bookName, loadedBookData);
        toastMessage(
          `已替换「${bookName}」${res.modifiedEntries} 条世界书条目中的 ${res.totalReplacements} 处（可随时撤回）`,
          'success',
        );
        if (liveRefs.wiEntryListWrap && liveRefs.wiFilterBarWrap) {
          renderWorldEntriesInto(liveRefs.wiEntryListWrap, liveRefs.wiFilterBarWrap, bookName);
        }
      }
      return res;
    },
    onUndo: () => {
      const bookName = selectedWorldBook;
      if (!bookName) return false;
      return undoLastWorldEdit(bookName, liveRefs.wiEntryListWrap, liveRefs.wiFilterBarWrap);
    },
    onLocate: item => {
      const bookName = selectedWorldBook;
      if (!bookName || !liveRefs.wiEntryListWrap || !liveRefs.wiFilterBarWrap) return;
      if (!item.enabled && wiFilterMode !== 'all' && wiFilterMode !== 'disabled') {
        wiFilterMode = 'all';
      } else if (item.enabled && wiFilterMode === 'disabled') {
        wiFilterMode = 'all';
      }
      if (wiSearchQuery) {
        wiSearchQuery = '';
        const searchInput = dockEl?.querySelector?.('.stm-wi-search-input');
        if (searchInput) searchInput.value = '';
      }
      if (loadedBookData) {
        const wiGroupState = readWorldInfoEntryGroups(loadedBookData, bookName);
        const gid = wiGroupState?.entries?.[String(item.uid)]?.groupId || '';
        if (gid) {
          if (wiGroupState.source === 'presetTransfer' || wiGroupState.source === 'worldbookOrganizer') {
            ptWiEntryCollapseState.set(`${bookName}::${gid}`, false);
          } else {
            setWorldInfoEntryGroupCollapsed(loadedBookData, gid, false, { expandAncestors: true });
          }
        } else {
          ungroupedWiCollapsed = false;
        }
      }
      expandedEntryUid = item.uid;
      captureWorldEntryOpenSnapshot(bookName, item.uid);
      renderWorldEntriesInto(liveRefs.wiEntryListWrap, liveRefs.wiFilterBarWrap, bookName, {
        preserveScroll: false,
        anchorUid: item.uid,
        focusUid: item.uid,
      });
      const cards = Array.from(
        liveRefs.wiEntryListWrap.querySelectorAll?.('.stm-wi-entry-card') || [],
      );
      const card = cards.find(n => String(n.dataset?.entryUid || '') === String(item.uid));
      card?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    },
    onClose: () => {
      if (liveRefs.wiFindReplaceSlotEl) {
        worldFindReplacePanel.mountInto(liveRefs.wiFindReplaceSlotEl);
      }
      liveRefs.wiFindReplaceBtnEl?.classList?.toggle?.('is-active', false);
      liveRefs.wiFindReplaceBtnEl?.setAttribute?.('aria-expanded', 'false');
    },
  });

  const greetingsFindReplacePanel = createFindReplacePanel({
    mode: 'greetings',
    getTargetName: () => {
      const p = readMergedCharProfile(getContext?.());
      return p?.kind === 'char' ? String(p.avatar || p.chid || '') : '';
    },
    scan: opts => {
      const p = readMergedCharProfile(getContext?.());
      if (!p || p.kind !== 'char') {
        return { entries: [], totalMatches: 0, totalEntries: 0 };
      }
      return scanGreetingsMatches(p.greetings, opts);
    },
    apply: opts => {
      const latest = readMergedCharProfile(getContext?.());
      if (!latest || latest.kind !== 'char') {
        return { ok: false, modifiedEntries: 0, totalReplacements: 0 };
      }
      const preSnap = {
        avatar: latest.avatar,
        chid: latest.chid,
        firstMes: String(latest.firstMes ?? ''),
        alternateGreetings: Array.isArray(latest.alternateGreetings)
          ? [...latest.alternateGreetings]
          : [],
      };
      const res = applyGreetingsFindReplace(latest.greetings, opts);
      if (res.ok) {
        greetingFindReplaceUndo = preSnap;
        const patch = {
          firstMes: res.nextFirstMes,
          alternateGreetings: res.nextAlternateGreetings,
        };
        queueCharacterDraftPatch(latest, patch);
        void flushAllPendingSaves();
        setSaveBadge('ok', `已替换 ${res.totalReplacements} 处开场白`);
        toastMessage(
          `已替换 ${res.modifiedEntries} 条开场白中的 ${res.totalReplacements} 处（可一键撤回）`,
          'success',
        );
        renderBodyPreservingScroll();
      }
      return res;
    },
    onUndo: () => {
      const snap = greetingFindReplaceUndo;
      const latest = readMergedCharProfile(getContext?.());
      if (!snap || !latest || latest.kind !== 'char' || latest.avatar !== snap.avatar) {
        return false;
      }
      greetingFindReplaceUndo = null;
      queueCharacterDraftPatch(latest, {
        firstMes: snap.firstMes,
        alternateGreetings: [...snap.alternateGreetings],
      });
      void flushAllPendingSaves();
      setSaveBadge('ok', '已撤回开场白替换');
      toastMessage('已撤回本次开场白批量替换', 'success');
      renderBodyPreservingScroll();
      return true;
    },
    onLocate: item => {
      if (!Number.isInteger(item?.greetingIndex)) return;
      selectedGreetingIndex = item.greetingIndex;
      greetingSectionOpen = true;
      confirmDeleteGreeting = false;
      renderBodyPreservingScroll();
    },
    onClose: () => {
      if (liveRefs.greetingFindReplaceSlotEl) {
        greetingsFindReplacePanel.mountInto(liveRefs.greetingFindReplaceSlotEl);
      }
      liveRefs.greetingFindReplaceBtnEl?.classList?.toggle?.('is-active', false);
      liveRefs.greetingFindReplaceBtnEl?.setAttribute?.('aria-expanded', 'false');
    },
  });

  function markWorldEntryDirty(bookName, item) {
    if (!bookName || !item || !loadedBookData) return;
    const uidStr = String(item.uid);
    if (
      !wiEntryOpenSnapshot ||
      wiEntryOpenSnapshot.bookName !== bookName ||
      wiEntryOpenSnapshot.uid !== uidStr
    ) {
      captureWorldEntryOpenSnapshot(bookName, item.uid);
    }
    if (!wiEntryOpenSnapshot) return;
    if (!wiEntryOpenSnapshot.dirty) {
      wiEntryOpenSnapshot.dirty = true;
      const titleLabel = String(item.displayTitle || item.comment || `条目 #${uidStr}`).slice(0, 24);
      wiEntryOpenSnapshot.undoStepId = pushWorldEditUndoStep(
        bookName,
        `编辑「${titleLabel}」`,
        {
          bookSnapshot: wiEntryOpenSnapshot.bookClone,
          expandedUid: item.uid,
        },
      );
    } else {
      refreshWorldUndoUiLive(bookName);
    }
  }

  function getWorldStudioState() {
    const ws = store.get()?.worldStudio;
    return {
      favoriteBooks: Array.isArray(ws?.favoriteBooks) ? ws.favoriteBooks : [],
      entrySortMode: typeof ws?.entrySortMode === 'string' ? ws.entrySortMode : 'default',
      entryPageSize: [0, 25, 50, 100].includes(Number(ws?.entryPageSize))
        ? Number(ws.entryPageSize)
        : 0,
      bookGroups: Array.isArray(ws?.bookGroups) ? ws.bookGroups : [],
      chatBindings:
        ws?.chatBindings && typeof ws.chatBindings === 'object' && !Array.isArray(ws.chatBindings)
          ? ws.chatBindings
          : {},
      managedGlobalBooks: Array.isArray(ws?.managedGlobalBooks) ? ws.managedGlobalBooks : [],
      toggleSnapshots: Array.isArray(ws?.toggleSnapshots) ? ws.toggleSnapshots : [],
      showEntryTokens: Boolean(ws?.showEntryTokens),
      keepBookPickerOpen: Boolean(ws?.keepBookPickerOpen),
    };
  }

  function readWorldActivation(extra = {}) {
    syncActivePersonaLorebookToHost({
      getContext,
      doc: extra.doc || globalThis.document,
    });
    return resolveWorldInfoActivationState({
      getContext,
      worldStudio: getWorldStudioState(),
      ...extra,
    });
  }

  function updateWorldStudioState(patch) {
    const prev = getWorldStudioState();
    store.update(
      {
        worldStudio: {
          ...prev,
          ...(patch && typeof patch === 'object' ? patch : {}),
        },
      },
      { silent: true },
    );
  }

  function toggleBookForActiveChat(bookName, forceEnabled = null) {
    const doc = globalThis.document;
    const ctx = getContext?.();
    const res = setChatWorldBookEnabled(getWorldStudioState(), ctx, bookName, forceEnabled);
    if (!res.ok) {
      toastMessage('当前未进入具体存档，暂无法设置本档专属世界书', 'warning');
      return { ok: false };
    }
    updateWorldStudioState(res.worldStudio);
    syncChatWorldBooksForActiveChat({ getContext, store, doc });
    return res;
  }

  function applyManualGlobalToggle(bookName, nextGlobalEnabled) {
    const doc = globalThis.document;
    const ctx = getContext?.();
    const rec = reconcileManualGlobalWorldBookToggle(
      getWorldStudioState(),
      ctx,
      bookName,
      Boolean(nextGlobalEnabled),
    );
    updateWorldStudioState(rec.worldStudio);
    setGlobalWorldBookEnabled(bookName, rec.hostGlobalEnabled, { getContext, doc });
    return rec;
  }

  function applyGroupGlobalToggle(bookNames, nextGlobalEnabled, groupLabel = '') {
    const doc = globalThis.document;
    const names = Array.from(
      new Set((Array.isArray(bookNames) ? bookNames : []).map(n => String(n || '').trim()).filter(Boolean)),
    );
    if (names.length === 0) return { ok: false, count: 0 };

    const ctx = getContext?.();
    const targetFlag = Boolean(nextGlobalEnabled);
    let nextWs = getWorldStudioState();
    const hostChanges = [];
    let demotedCount = 0;

    for (const bookName of names) {
      const rec = reconcileManualGlobalWorldBookToggle(nextWs, ctx, bookName, targetFlag);
      nextWs = rec.worldStudio;
      hostChanges.push({ bookName, enabled: rec.hostGlobalEnabled });
      if (rec.demotedToChatOnly) demotedCount += 1;
    }

    updateWorldStudioState(nextWs);
    setGlobalWorldBooksBatch(hostChanges, { getContext, doc });

    const labelText = groupLabel ? `分组「${groupLabel}」` : '该分组';
    if (targetFlag) {
      toastMessage(`已一键全局开启${labelText}全部 ${names.length} 本世界书`, 'success');
    } else if (demotedCount > 0) {
      toastMessage(
        `已取消${labelText} ${names.length} 本全局常驻（其中 ${demotedCount} 本保留仅当前存档生效）`,
        'info',
      );
    } else {
      toastMessage(`已一键全局关闭${labelText}全部 ${names.length} 本世界书`, 'info');
    }
    renderHeader();
    renderBodyPreservingScroll();
    return { ok: true, count: names.length, enabled: targetFlag, demotedCount };
  }

  function isTabTakeoverEnabled(tabName) {
    const s = store.get();
    if (!s.shellEnabled) return false;
    if (tabName === 'world') return Boolean(s.modules?.worldBook ?? s.modules?.charWorld);
    return Boolean(s.modules?.charCard ?? s.modules?.charWorld);
  }

  function isTakeoverEnabled() {
    const s = store.get();
    return Boolean(s.shellEnabled && (s.modules?.charCard || s.modules?.worldBook || s.modules?.charWorld));
  }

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

  function setSaveBadge(tone, text) {
    saveBadgeState = { tone, text };
    if (liveRefs.saveBadgeEl) {
      liveRefs.saveBadgeEl.className = `stm-preset-save-badge is-${tone}`;
      liveRefs.saveBadgeEl.textContent = text;
    }
  }

  const charAutoSaver = createCharacterProfileAutoSaver({
    debounceMs: CHAR_PROFILE_AUTO_SAVE_MS,
    persistPatch: async record => {
      internalBusy = true;
      try {
        await saveCharacterProfilePatch(record.patch, {
          getContext,
          chid: record.chid,
          avatar: record.avatar,
        });
        const curDraft = charDraftMap.get(record.avatar);
        if (curDraft) {
          charDraftMap.delete(record.avatar);
        }
        onCharacterChanged?.();
      } finally {
        setTimeout(() => {
          internalBusy = false;
        }, 60);
      }
    },
    onStateChange: st => {
      setSaveBadge(st.tone, st.text);
    },
  });

  const syncedWorldSnapshots = new Map();

  function getWorldSyncBaselineKey(bookName) {
    const clean = typeof bookName === 'string' ? bookName.trim() : '';
    if (!clean) return '';
    return sanitizeHostWorldBookName(clean) || clean;
  }

  function rememberSyncedWorldSnapshot(bookName, bookData) {
    const key = getWorldSyncBaselineKey(bookName);
    if (!key || !bookData || typeof bookData !== 'object') return;
    syncedWorldSnapshots.set(key, structuredClone(bookData));
  }

  const worldAutoSaver = createWorldBookAutoSaver({
    debounceMs: WORLD_INFO_AUTO_SAVE_MS,
    persistBook: async (bookName, snapshot) => {
      internalBusy = true;
      try {
        const baselineKey = getWorldSyncBaselineKey(bookName);
        const baseSnapshot = baselineKey ? syncedWorldSnapshots.get(baselineKey) || null : null;
        const saveRes = await saveHostWorldBook(bookName, snapshot, {
          getContext,
          baseSnapshot,
          onConflictMerged: (syncedData, meta) => {
            rememberSyncedWorldSnapshot(bookName, syncedData);
            if (
              isSameWorldBookName(bookName, loadedBookName) &&
              !worldAutoSaver.getPendingBookName()
            ) {
              loadedBookData = structuredClone(syncedData);
              worldInfoExternalRev += 1;
              if (isOpen && activeTab === 'world') {
                renderBodyPreservingScroll();
              }
            }
            if (meta?.resolved) {
              toastMessage('检测到外部脚本刚更新过世界书，已自动同步最新内容并保存', 'info');
            } else {
              toastMessage('世界书刚被外部脚本更新，已自动刷新最新内容，请再操作一次', 'warning');
            }
          },
        });
        rememberSyncedWorldSnapshot(bookName, saveRes?.savedData || snapshot);
      } finally {
        setTimeout(() => {
          internalBusy = false;
        }, 60);
      }
    },
    onStateChange: st => {
      if (st?.tone === 'err' && isWorldBookConflictError(st.error)) {
        setSaveBadge('warn', '已同步请重试');
        return;
      }
      setSaveBadge(st.tone, st.text);
    },
  });

  async function flushAllPendingSaves() {
    await Promise.all([charAutoSaver.flush(), worldAutoSaver.flush()]);
  }

  function readMergedCharProfile(ctx = getContext?.()) {
    const base = readActiveCharacterProfile(ctx);
    if (base.kind !== 'char' || !base.avatar) return base;
    const draft = charDraftMap.get(base.avatar);
    if (!draft) return base;

    const merged = {
      ...base,
      ...draft,
    };
    merged.descriptionCharCount = countUnicodeChars(merged.description);
    const alts = Array.isArray(merged.alternateGreetings)
      ? merged.alternateGreetings
      : base.alternateGreetings;
    merged.greetings = [
      {
        index: 0,
        isPrimary: true,
        altIndex: -1,
        label: '#1 主开场白',
        shortLabel: '#1 主',
        content: String(merged.firstMes ?? base.firstMes ?? ''),
      },
      ...alts.map((txt, idx) => ({
        index: idx + 1,
        isPrimary: false,
        altIndex: idx,
        label: `#${idx + 2} 备用开场白`,
        shortLabel: `#${idx + 2}`,
        content: String(txt ?? ''),
      })),
    ];
    return merged;
  }

  function queueCharacterDraftPatch(profile, patch) {
    if (!profile || profile.kind !== 'char' || !profile.avatar) return;
    const prev = charDraftMap.get(profile.avatar) || {};
    charDraftMap.set(profile.avatar, { ...prev, ...patch });
    charAutoSaver.schedule({
      chid: profile.chid,
      avatar: profile.avatar,
      patch,
    });
  }

  // ==========================================================================
  // 高清角色立绘大图预览浮层 (.stm-portrait-lightbox)
  // ==========================================================================

  function emitOverlayChange() {
    try {
      if (typeof globalThis.CustomEvent === 'function') {
        globalThis.dispatchEvent?.(new globalThis.CustomEvent('stm:overlay-change'));
      }
    } catch {
      // ignore
    }
  }

  function closePortraitLightbox() {
    let closed = false;
    if (lightboxEl) {
      lightboxEl.remove();
      lightboxEl = null;
      closed = true;
    }
    const residual = globalThis.document?.getElementById?.('stm-portrait-lightbox');
    if (residual) {
      residual.remove?.();
      closed = true;
    }
    if (closed) {
      emitOverlayChange();
    }
    return closed;
  }

  function openPortraitLightbox(imageUrl, titleText = '') {
    const doc = globalThis.document;
    if (!doc || !imageUrl) return;
    closePortraitLightbox();

    const overlay = el('div', 'stm-portrait-lightbox');
    overlay.id = 'stm-portrait-lightbox';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', `${titleText || '角色'}高清立绘预览`);

    const frame = el('div', 'stm-portrait-lightbox-frame');
    const img = el('img', 'stm-portrait-lightbox-img');
    img.src = imageUrl;
    img.alt = titleText || '角色立绘';
    img.setAttribute('data-th-color-preserve', '1');

    const captionBar = el('div', 'stm-portrait-lightbox-bar');
    captionBar.append(el('span', 'stm-portrait-lightbox-title', titleText || '角色立绘'));
    const closeBtn = el('button', 'stm-pill-btn', '关闭预览');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', evt => {
      evt.stopPropagation();
      closePortraitLightbox();
    });
    captionBar.append(closeBtn);

    frame.append(img, captionBar);
    overlay.append(frame);
    overlay.addEventListener('click', evt => {
      if (evt.target === overlay) {
        closePortraitLightbox();
      }
    });

    lightboxEl = overlay;
    doc.body.append(overlay);
    emitOverlayChange();
    closeBtn.focus?.();
  }

  // ==========================================================================
  // 世界书异步按需加载与切换控制
  // ==========================================================================

  function clearSwipeSyncTimers() {
    while (swipeSyncTimers.length > 0) {
      clearTimeout(swipeSyncTimers.pop());
    }
  }

  function isSelfSavingOrEditingWorld() {
    if (internalBusy || worldAutoSaver.hasPending() || worldAutoSaver.isSaving()) {
      return true;
    }
    const activeEl = globalThis.document?.activeElement;
    if (
      activeEl &&
      dockEl?.contains(activeEl) &&
      typeof activeEl.closest === 'function' &&
      activeEl.closest('.stm-wi-entry-editor') &&
      (activeEl.tagName === 'INPUT' ||
        activeEl.tagName === 'TEXTAREA' ||
        activeEl.tagName === 'SELECT')
    ) {
      return true;
    }
    return false;
  }

  async function ensureWorldBookLoaded(
    bookName,
    { forceReload = false, silentLoading = false } = {},
  ) {
    const clean = typeof bookName === 'string' && bookName.trim() ? bookName : '';
    if (!clean) {
      loadedBookName = '';
      loadedBookData = null;
      loadingBookName = '';
      return null;
    }
    if (!forceReload && loadedBookName === clean && loadedBookData) {
      return loadedBookData;
    }

    const hasExistingSameBook = loadedBookName === clean && Boolean(loadedBookData);
    const seq = ++loadSeq;
    loadingBookName = clean;
    if (isOpen && activeTab === 'world' && !silentLoading && !hasExistingSameBook) {
      renderBodyPreservingScroll();
    }

    try {
      const data = await loadHostWorldBook(clean, { getContext });
      if (seq !== loadSeq) return null;
      loadedBookName = clean;
      loadedBookData = data && typeof data === 'object' ? data : { entries: {} };
      rememberSyncedWorldSnapshot(clean, loadedBookData);
      loadingBookName = '';
      if (isOpen && activeTab === 'world') {
        renderBodyPreservingScroll();
      }
      return loadedBookData;
    } catch (err) {
      if (seq !== loadSeq) return null;
      loadingBookName = '';
      loadedBookName = clean;
      loadedBookData = { entries: {} };
      toastMessage(`读取世界书「${clean}」失败`, 'warning');
      if (isOpen && activeTab === 'world') {
        renderBodyPreservingScroll();
      }
      return null;
    }
  }

  /**
   * 响应外部脚本（如角色卡开场白 AU 自动开关、TavernHelper.updateWorldbookWith、/setentryfield 或原生世界书面板）
   * 触发的 `WORLDINFO_UPDATED`：立即失效或热替换内存副本，杜绝清爽世界书锁死旧快照甚至反覆写磁盘！
   */
  function isSameWorldBookName(a, b) {
    const cleanA = typeof a === 'string' ? a.trim() : '';
    const cleanB = typeof b === 'string' ? b.trim() : '';
    if (!cleanA || !cleanB) return false;
    if (cleanA === cleanB) return true;
    const sanA = sanitizeHostWorldBookName(cleanA);
    const sanB = sanitizeHostWorldBookName(cleanB);
    return Boolean(sanA && sanB && sanA === sanB);
  }

  function handleWorldInfoUpdated(updatedBookName = '', updatedData = null) {
    if (isSelfSavingOrEditingWorld()) {
      return;
    }
    const cleanUpdated = typeof updatedBookName === 'string' ? updatedBookName.trim() : '';
    const affectsCurrent =
      !cleanUpdated ||
      isSameWorldBookName(cleanUpdated, loadedBookName) ||
      isSameWorldBookName(cleanUpdated, selectedWorldBook);

    if (!affectsCurrent) {
      if (isOpen) {
        renderHeader();
        if (activeTab === 'world' && libraryOpen) {
          renderBodyPreservingScroll();
        }
      }
      return;
    }

    if (!isOpen || activeTab !== 'world') {
      if (
        cleanUpdated &&
        isSameWorldBookName(cleanUpdated, loadedBookName) &&
        updatedData &&
        typeof updatedData === 'object' &&
        updatedData.entries &&
        typeof updatedData.entries === 'object'
      ) {
        loadedBookData = structuredClone(updatedData);
        rememberSyncedWorldSnapshot(loadedBookName, loadedBookData);
      } else {
        loadedBookName = '';
        loadedBookData = null;
        loadingBookName = '';
      }
      if (isOpen) {
        renderHeader();
      }
      return;
    }

    if (
      cleanUpdated &&
      isSameWorldBookName(cleanUpdated, selectedWorldBook) &&
      updatedData &&
      typeof updatedData === 'object' &&
      updatedData.entries &&
      typeof updatedData.entries === 'object'
    ) {
      loadedBookName = selectedWorldBook;
      loadedBookData = structuredClone(updatedData);
      rememberSyncedWorldSnapshot(selectedWorldBook, loadedBookData);
      loadingBookName = '';
      worldInfoExternalRev += 1;
      renderHeader();
      renderBodyPreservingScroll();
      return;
    }

    worldInfoExternalRev += 1;
    renderHeader();
    if (selectedWorldBook) {
      void ensureWorldBookLoaded(selectedWorldBook, {
        forceReload: true,
        silentLoading: true,
      });
    } else {
      renderBodyPreservingScroll();
    }
  }

  /**
   * 响应消息左右切换 / 开场白跳转 (`MESSAGE_SWIPED`)：
   * 部分角色卡脚本通过 `TavernHelper.updateWorldbookWith` 改写 `worldInfoCache` 时采用防抖落盘（`WORLDINFO_UPDATED` 延后约 2 秒触发），
   * 此处立即失效后台旧缓存并在面板开启态分两拍从 `worldInfoCache` 静默重读，实现切开场白即刻同步开关状态。
   */
  function handleExternalSwipeSync() {
    clearSwipeSyncTimers();
    if (isSelfSavingOrEditingWorld()) return;

    if (!isOpen || activeTab !== 'world') {
      loadedBookName = '';
      loadedBookData = null;
      loadingBookName = '';
      return;
    }

    for (const delayMs of [90, 480]) {
      const tid = setTimeout(() => {
        if (!isOpen || activeTab !== 'world' || isSelfSavingOrEditingWorld()) return;
        if (selectedWorldBook) {
          void ensureWorldBookLoaded(selectedWorldBook, {
            forceReload: true,
            silentLoading: true,
          });
        }
      }, delayMs);
      swipeSyncTimers.push(tid);
    }
  }

  async function selectWorldBookAndLoad(nextBookName, { switchToWorldTab = false } = {}) {
    const clean = typeof nextBookName === 'string' && nextBookName.trim() ? nextBookName : '';
    await flushAllPendingSaves();
    if (switchToWorldTab && !isTabTakeoverEnabled('world')) {
      close();
      fallbackOpenNativeDrawer('world', false, { bookName: clean });
      return;
    }
    selectedWorldBook = clean;
    wiCurrentPage = 1;
    wiGroupPages.clear();
    expandedEntryUid = null;
    wiEntryOpenSnapshot = null;
    confirmDeleteEntryUid = null;
    wiBatchMode = false;
    wiSelectedEntryUids.clear();
    confirmBatchDeleteWiEntries = false;
    confirmBatchDoubleRecAction = '';
    wiBatchCreateGroupOpen = false;
    wiBatchNewGroupDraft = '';
    wiBatchNewGroupParentId = '';
    newWiGroupParentId = '';
    creatingWiSubgroupParentId = '';
    newWiSubgroupDraft = '';
    wiTransferPanelOpen = false;
    wiTransferPresetGroupDirty = false;
    wiTransferPresetGroupDraft = '';
    creatingBookOpen = false;
    confirmDeleteOutsideBook = '';
    if (switchToWorldTab) {
      activeTab = 'world';
    }
    renderHeader();
    renderBody();
    if (clean) {
      await ensureWorldBookLoaded(clean);
    }
  }

  // ==========================================================================
  // 顶部双页签栏 (.stm-cw-header)
  // ==========================================================================

  function renderHeader() {
    if (!headerEl) return;
    const doc = globalThis.document;
    const ctx = getContext?.();
    const profile = readMergedCharProfile(ctx);
    const activation = readWorldActivation();

    headerEl.replaceChildren();

    const tabsWrap = el('div', 'stm-cw-tabs');
    tabsWrap.setAttribute('role', 'tablist');

    const charTabBtn = el(
      'button',
      `stm-cw-tab-btn${activeTab === 'char' ? ' is-active' : ''}`,
    );
    charTabBtn.type = 'button';
    charTabBtn.setAttribute('role', 'tab');
    charTabBtn.setAttribute('aria-selected', String(activeTab === 'char'));
    charTabBtn.append(
      createIconNode(doc, profile.kind === 'group' ? 'users' : 'idcard', 'stm-tab-icon'),
      el(
        'span',
        '',
        profile.kind === 'group' ? '群聊档案' : profile.active ? '角色档案' : '角色名录',
      ),
    );
    charTabBtn.addEventListener('click', async () => {
      if (!isTabTakeoverEnabled('char')) {
        await flushAllPendingSaves();
        close();
        fallbackOpenNativeDrawer('char', false);
        return;
      }
      if (activeTab === 'char') {
        if (charSwitcherOpen) {
          charSwitcherOpen = false;
          renderHeader();
          renderBody();
        }
        return;
      }
      await flushAllPendingSaves();
      activeTab = 'char';
      renderHeader();
      renderBody();
    });

    const worldTabBtn = el(
      'button',
      `stm-cw-tab-btn${activeTab === 'world' ? ' is-active' : ''}`,
    );
    worldTabBtn.type = 'button';
    worldTabBtn.setAttribute('role', 'tab');
    worldTabBtn.setAttribute('aria-selected', String(activeTab === 'world'));
    const activeCount = activation.activeBooks.length;
    const countPill = el(
      'span',
      `stm-cw-tab-pill${activeCount > 0 ? ' is-live' : ''}`,
      activeCount > 0 ? `${activeCount} 本生效` : '未启用',
    );
    liveRefs.worldCountPillEl = countPill;
    worldTabBtn.append(
      createIconNode(doc, 'globe', 'stm-tab-icon'),
      el('span', '', '世界书'),
      countPill,
    );
    worldTabBtn.addEventListener('click', async () => {
      const preferredBook =
        profile.primaryWorld ||
        activation.extraCharBooks?.[0] ||
        activation.chatBook ||
        activation.defaultBookName ||
        '';
      if (!isTabTakeoverEnabled('world')) {
        await flushAllPendingSaves();
        close();
        fallbackOpenNativeDrawer('world', false, { bookName: preferredBook });
        return;
      }
      if (activeTab === 'world') return;
      await flushAllPendingSaves();
      charSwitcherOpen = false;
      activeTab = 'world';
      const charActiveBooks = new Set(
        [
          profile.primaryWorld,
          ...(Array.isArray(activation.extraCharBooks) ? activation.extraCharBooks : []),
          activation.chatBook,
        ].filter(Boolean),
      );
      if (preferredBook && (!selectedWorldBook || (charActiveBooks.size > 0 && !charActiveBooks.has(selectedWorldBook)))) {
        selectedWorldBook = preferredBook;
      } else if (!selectedWorldBook && activation.defaultBookName) {
        selectedWorldBook = activation.defaultBookName;
      }
      renderHeader();
      renderBody();
      if (selectedWorldBook) {
        void ensureWorldBookLoaded(selectedWorldBook, {
          forceReload: !worldAutoSaver.hasPending() && !worldAutoSaver.isSaving(),
          silentLoading: true,
        });
      }
    });

    tabsWrap.append(charTabBtn, worldTabBtn);

    const rightWrap = el('div', 'stm-cw-header-right');
    const saveBadge = el(
      'span',
      `stm-preset-save-badge is-${saveBadgeState.tone}`,
      saveBadgeState.text,
    );
    liveRefs.saveBadgeEl = saveBadge;

    const closeBtn = el('button', 'stm-dock-close-btn');
    closeBtn.type = 'button';
    closeBtn.title = '收起面板';
    closeBtn.setAttribute('aria-label', '收起角色与世界书一体页');
    closeBtn.innerHTML = svgMarkup('close');
    closeBtn.addEventListener('click', () => close());

    rightWrap.append(saveBadge);

    if (
      activeTab === 'world' &&
      typeof onOpenContextLens === 'function' &&
      store.get()?.modules?.contextLens !== false
    ) {
      const lensBtn = el('button', 'stm-pill-btn stm-cw-context-lens-btn');
      lensBtn.type = 'button';
      lensBtn.title = '打开 Token 查看器：0 费用预检世界书占用的 Token 与前缀缓存';
      lensBtn.innerHTML = `<span class="stm-inline-svg" aria-hidden="true">${svgMarkup('search')}</span><span>Token</span>`;
      lensBtn.addEventListener('click', () => {
        onOpenContextLens();
      });
      rightWrap.append(lensBtn);
    }

    if (store.get().topbarMode === 'native' && activeTab === 'char' && hasActiveChatSelection(ctx)) {
      const homeBtn = el('button', 'stm-pill-btn stm-cw-home-btn');
      homeBtn.type = 'button';
      homeBtn.title = '关闭当前聊天并退回角色书架首页';
      homeBtn.innerHTML = `<span class="stm-inline-svg" aria-hidden="true">${svgMarkup('shelf')}</span><span>回书架</span>`;
      homeBtn.addEventListener('click', async () => {
        await flushAllPendingSaves();
        close();
        await returnToHomeScreen(getContext);
      });
      rightWrap.append(homeBtn);
    }

    rightWrap.append(closeBtn);
    headerEl.append(tabsWrap, rightWrap);
  }

  // ==========================================================================
  // Tab 1：「角色档案」渲染（单人角色卡 + 群聊模式）
  // ==========================================================================

  function buildEntityPresetBindControl(ctx, profile) {
    const doc = globalThis.document;
    const ps = store.get().presetStudio;
    const hostPresetState = getHostPresetState({ getContext });
    const boundPreset = getBoundPresetForEntity(ps, ctx);
    const defaultPreset = ps.defaultPreset || '';

    const box = el('div', 'stm-cw-bind-box');
    const head = el('div', 'stm-cw-bind-head');
    const leftTitle = el('span', 'stm-cw-bind-label');
    leftTitle.append(
      createIconNode(doc, 'sliders', 'stm-row-icon'),
      el('span', '', profile.kind === 'group' ? '群专属预设绑定' : '专属预设绑定'),
    );
    const statusChip = el(
      'span',
      `stm-cw-mini-badge${boundPreset ? ' is-accent' : ''}`,
      boundPreset ? '已绑专属' : '跟随默认',
    );
    head.append(leftTitle, statusChip);

    const select = el('select', 'stm-cw-select');
    const followOpt = el(
      'option',
      '',
      defaultPreset
        ? `跟随全局默认（${defaultPreset}）`
        : '跟随全局默认（未指定，保持自由切换）',
    );
    followOpt.value = '';
    followOpt.selected = !boundPreset;
    select.append(followOpt);

    const names = [...hostPresetState.presetNames];
    if (boundPreset && !names.includes(boundPreset)) {
      const missingOpt = el('option', '', `${boundPreset}（预设已缺失）`);
      missingOpt.value = boundPreset;
      missingOpt.selected = true;
      select.append(missingOpt);
    }

    appendGroupedBindOptions(doc, select, names, readTtPresetGroupsState(ctx, names), {
      formatLabel: pName =>
        pName === hostPresetState.activePreset ? `${pName}（当前使用）` : pName,
      isSelected: pName => boundPreset === pName,
    });

    select.addEventListener('change', async () => {
      const targetPreset = select.value;
      const nextStudio = setBoundPresetForEntity(store.get().presetStudio, ctx, targetPreset);
      store.update({ presetStudio: nextStudio }, { silent: true });

      const toActivate = targetPreset || nextStudio.defaultPreset || '';
      if (toActivate) {
        const res = await selectHostPresetByName(toActivate, { getContext, store });
        onPresetChanged?.();
        if (res?.ok) {
          toastMessage(
            targetPreset
              ? `已为「${profile.name}」绑定并切换预设：${targetPreset}`
              : `已解除专属预设，回退至全局默认：${toActivate}`,
            'success',
          );
        }
      } else {
        onPresetChanged?.();
        toastMessage(`已解除「${profile.name}」的专属预设绑定`, 'info');
      }
      renderBodyPreservingScroll();
    });

    box.append(head, select);
    return box;
  }

  function buildEntityThemeBindControl(ctx, profile) {
    const doc = globalThis.document;
    const appStudio = store.get().appearanceStudio;
    const hostThemeState = getHostThemeState({ getContext, doc });
    const binding = getAppearanceBindingForEntity(appStudio, ctx);
    const boundTheme = binding?.theme || '';
    const hasVibe = Boolean(binding?.vibe);
    const defaultTheme = appStudio?.defaultTheme || '';

    const box = el('div', 'stm-cw-bind-box');
    const head = el('div', 'stm-cw-bind-head');
    const leftTitle = el('span', 'stm-cw-bind-label');
    leftTitle.append(
      createIconNode(doc, 'palette', 'stm-row-icon'),
      el('span', '', profile.kind === 'group' ? '群专属美化绑定' : '专属美化绑定'),
    );
    const statusText =
      boundTheme && hasVibe
        ? '主题 + Aa'
        : boundTheme
          ? '已绑主题'
          : hasVibe
            ? '仅绑 Aa'
            : '跟随默认';
    const statusChip = el(
      'span',
      `stm-cw-mini-badge${boundTheme || hasVibe ? ' is-accent' : ''}`,
      statusText,
    );
    const themeDrifted = Boolean(
      boundTheme && hostThemeState.activeTheme && boundTheme !== hostThemeState.activeTheme,
    );
    if (themeDrifted) {
      const headRight = el('span', 'stm-cw-bind-head-actions');
      const reapplyBtn = el('button', 'stm-cw-inline-link stm-cw-theme-reapply-btn', '切回已绑');
      reapplyBtn.type = 'button';
      reapplyBtn.title = `当前显示「${hostThemeState.activeTheme}」，点击立即切回已绑定的「${boundTheme}」`;
      reapplyBtn.addEventListener('click', () => {
        const res = reapplyBoundAppearanceForEntity({ getContext, store, doc });
        if (res?.themeMissing) {
          toastMessage(`酒馆主题列表中找不到「${boundTheme}」，请检查是否改名或删除`, 'warning');
        } else if (res?.ok) {
          onAppearanceChanged?.();
          toastMessage(`已切回「${profile.name}」绑定的主题：${boundTheme}`, 'success');
          renderBodyPreservingScroll();
        } else {
          toastMessage(`切回绑定主题「${boundTheme}」未生效，请检查酒馆主题列表`, 'warning');
        }
      });
      headRight.append(reapplyBtn, statusChip);
      head.append(leftTitle, headRight);
    } else {
      head.append(leftTitle, statusChip);
    }

    const select = el('select', 'stm-cw-select stm-cw-theme-bind-select');
    select.setAttribute('aria-label', '绑定专属美化主题');
    const followOpt = el(
      'option',
      '',
      defaultTheme
        ? `跟随全局默认（${defaultTheme}）`
        : '跟随全局默认（不绑定主题）',
    );
    followOpt.value = '';
    followOpt.selected = !boundTheme;
    select.append(followOpt);

    const names = [...hostThemeState.themeNames];
    if (boundTheme && !names.includes(boundTheme)) {
      const missingOpt = el('option', '', `${boundTheme}（主题已缺失）`);
      missingOpt.value = boundTheme;
      missingOpt.selected = true;
      select.append(missingOpt);
    }

    appendGroupedBindOptions(
      doc,
      select,
      names,
      resolveEffectiveThemeGroups({
        appearanceStudio: store.get().appearanceStudio,
        themeNames: names,
        fallbackGroupsState: readSmartGroupsThemeGroups(ctx, names),
      }),
      {
        formatLabel: tName =>
          tName === hostThemeState.activeTheme ? `${tName}（当前使用）` : tName,
        isSelected: tName => boundTheme === tName,
      },
    );

    select.addEventListener('change', () => {
      const targetTheme = select.value;
      const res = setBoundThemeForEntity({
        getContext,
        store,
        doc,
        baselineTracker,
        themeName: targetTheme,
      });
      if (res?.ok) {
        onAppearanceChanged?.();
        const compNote = formatCompanionSyncToastNote(res.companionSyncRes);
        if (targetTheme) {
          if (res.themeSwitchRes?.reason === 'theme_not_found') {
            toastMessage(`已记录绑定「${targetTheme}」，但酒馆主题列表中未找到该主题`, 'warning');
          } else {
            toastMessage(
              compNote
                ? `已为「${profile.name}」绑定并切换美化主题：${targetTheme}（${compNote}）`
                : `已为「${profile.name}」绑定并切换美化主题：${targetTheme}`,
              'success',
            );
          }
        } else if (res.restoredTheme) {
          toastMessage(
            compNote
              ? `已解除专属美化主题，回退至全局默认：${res.restoredTheme}（${compNote}）`
              : `已解除专属美化主题，回退至全局默认：${res.restoredTheme}`,
            'info',
          );
        } else {
          toastMessage(`已解除「${profile.name}」的专属美化主题绑定`, 'info');
        }
        renderBodyPreservingScroll();
      }
    });

    box.append(head, select);
    return box;
  }

  function buildInlineChatWorldBindRow(
    ctx,
    activation,
    { includeWorldRowClass = false, gridCell = false, fullSpan = false } = {},
  ) {
    const doc = globalThis.document;
    const currentChatBook = String(activation?.chatBook || '').trim();
    const row = el(
      'div',
      `stm-cw-inline-bind-row${includeWorldRowClass ? ' is-world-row' : ''} is-chat-world-row${
        gridCell ? ' is-grid-cell' : ''
      }${fullSpan ? ' is-full-span' : ''}`,
    );
    const label = el('span', 'stm-cw-inline-bind-label');
    label.title = '仅对当前这条聊天存档生效（每条存档可绑定 1 本聊天世界书）';
    label.append(
      createIconNode(doc, 'globe', 'stm-row-icon'),
      el('span', '', '聊天世界书'),
    );

    const right = el('div', 'stm-cw-inline-world-right');
    const chatSelect = el('select', 'stm-cw-select is-clean stm-cw-chat-world-select');
    chatSelect.setAttribute('aria-label', '当前聊天世界书');

    const emptyOpt = el(
      'option',
      '',
      currentChatBook
        ? '解除绑定聊天世界书'
        : gridCell
          ? '未绑定'
          : '未绑定（仅当前存档生效）',
    );
    emptyOpt.value = '';
    emptyOpt.selected = !currentChatBook;
    chatSelect.append(emptyOpt);

    const names = Array.isArray(activation?.worldNames) ? activation.worldNames : [];
    if (currentChatBook && names.length > 0 && !names.includes(currentChatBook)) {
      const missingOpt = el('option', '', `${currentChatBook}（书目缺失）`);
      missingOpt.value = currentChatBook;
      missingOpt.selected = true;
      chatSelect.append(missingOpt);
    }

    const candidates = names.length > 0 ? names : currentChatBook ? [currentChatBook] : [];
    for (const wName of candidates) {
      const opt = el('option', '', wName);
      opt.value = wName;
      opt.selected = currentChatBook === wName;
      chatSelect.append(opt);
    }

    chatSelect.addEventListener('change', async () => {
      const prevBook = currentChatBook;
      const nextBook = chatSelect.value;
      await flushAllPendingSaves();
      try {
        const res = await bindChatWorldBook(nextBook, { getContext });
        if (nextBook) {
          selectedWorldBook = nextBook;
          setSaveBadge('ok', `已绑聊天书：${nextBook}`);
          const memTip = res.memoryCoexistHint
            ? '（已开记忆增强，将与记忆条目共用当前聊天书槽位）'
            : '';
          toastMessage(`已为当前聊天绑定世界书：${nextBook}${memTip}`, 'success');
        } else {
          if (!selectedWorldBook || selectedWorldBook === prevBook) {
            selectedWorldBook =
              readWorldActivation().defaultBookName || '';
          }
          setSaveBadge('ok', '已解除聊天世界书绑定');
          toastMessage('已解除当前聊天的世界书绑定', 'info');
        }
        renderHeader();
        renderBodyPreservingScroll();
      } catch (err) {
        toastMessage(err?.message || '绑定聊天世界书失败', 'error');
      }
    });
    right.append(chatSelect);

    let jumpBtn = null;
    if (currentChatBook) {
      jumpBtn = el('button', 'stm-cw-inline-link', '查看 ›');
      jumpBtn.type = 'button';
      jumpBtn.addEventListener('click', () => {
        void selectWorldBookAndLoad(currentChatBook, { switchToWorldTab: true });
      });
    }

    if (gridCell) {
      const cellHead = el('div', 'stm-cw-bind-cell-head');
      cellHead.append(label);
      if (jumpBtn) cellHead.append(jumpBtn);
      row.append(cellHead, right);
    } else {
      if (jumpBtn) right.append(jumpBtn);
      row.append(label, right);
    }
    return row;
  }

  function buildEntityTagSection(ctx, profile) {
    const doc = globalThis.document;
    const isGroup = profile?.kind === 'group';
    const entityTagKey = isGroup ? String(profile?.groupId || '').trim() : String(profile?.avatar || '').trim();
    if (!entityTagKey) return null;

    const tagState = readEntityTagState(ctx, entityTagKey);
    const assigned = tagState.assigned;
    const available = tagState.available;
    const fallbackNames =
      assigned.length === 0 && Array.isArray(profile.tags) && profile.tags.length > 0 && !ctx?.tagMap
        ? profile.tags
        : [];

    const section = el('div', 'stm-cw-tags-section');
    const tagsRow = el('div', 'stm-cw-tags-row');

    const notifyTagMutated = () => {
      onCharacterChanged?.();
      renderBodyPreservingScroll();
      if (tagEditorOpen) {
        const focusInput = () => {
          const inp = bodyEl?.querySelector?.('.stm-cw-tag-input');
          inp?.focus?.();
        };
        if (typeof globalThis.requestAnimationFrame === 'function') {
          globalThis.requestAnimationFrame(focusInput);
        } else {
          focusInput();
        }
      }
    };

    const handleAddTag = rawVal => {
      const res = addTagToEntity(ctx, entityTagKey, rawVal, {
        kind: isGroup ? 'group' : 'character',
      });
      if (!res.ok) {
        if (res.message) toastMessage(res.message, 'warn');
        return;
      }
      tagDraft = '';
      if (res.alreadyAttached) {
        toastMessage(`已带有标签「${res.tag.name}」`, 'info');
      } else if (res.createdNew) {
        toastMessage(`已新建并添加标签「${res.tag.name}」`, 'success');
      } else {
        toastMessage(`已添加标签「${res.tag.name}」`, 'success');
      }
      notifyTagMutated();
    };

    const handleRemoveTag = tagItem => {
      const res = removeTagFromEntity(ctx, entityTagKey, tagItem.id || tagItem.name, {
        kind: isGroup ? 'group' : 'character',
      });
      if (res.ok && res.changed) {
        toastMessage(`已移除标签「${tagItem.name}」`, 'info');
        notifyTagMutated();
      }
    };

    if (tagEditorOpen) {
      for (const item of assigned) {
        const pill = el('span', 'stm-cw-tag-pill is-editable');
        pill.dataset.tagId = item.id;
        pill.dataset.tagName = item.name;
        pill.append(el('span', 'stm-cw-tag-pill-text', item.name));
        const rmBtn = el('button', 'stm-cw-tag-remove-btn', '×');
        rmBtn.type = 'button';
        rmBtn.title = `移除标签「${item.name}」`;
        rmBtn.setAttribute('aria-label', `移除标签 ${item.name}`);
        rmBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          handleRemoveTag(item);
        });
        pill.append(rmBtn);
        tagsRow.append(pill);
      }
      if (assigned.length === 0) {
        tagsRow.append(el('span', 'stm-cw-tag-empty-hint', '暂无标签，在下方输入或点选添加'));
      }
      const doneBtn = el('button', 'stm-cw-tag-add-btn is-active', '完成');
      doneBtn.type = 'button';
      doneBtn.title = '收起标签编辑';
      doneBtn.addEventListener('click', () => {
        tagEditorOpen = false;
        tagDraft = '';
        renderBodyPreservingScroll();
      });
      tagsRow.append(doneBtn);
      section.append(tagsRow);

      const editorBox = el('div', 'stm-cw-tag-editor');
      const inputRow = el('div', 'stm-cw-tag-input-row');
      const input = el('input', 'stm-cw-input stm-cw-tag-input');
      input.type = 'text';
      input.maxLength = 60;
      input.placeholder = '输入新标签名或筛选已有标签…';
      input.value = tagDraft;
      input.setAttribute('aria-label', '输入角色卡标签名称');

      const submitBtn = el('button', 'stm-cw-mini-btn is-accent stm-cw-tag-submit-btn', '添加');
      submitBtn.type = 'button';
      submitBtn.disabled = !tagDraft.trim();
      submitBtn.addEventListener('click', () => {
        if (input.value.trim()) handleAddTag(input.value);
      });

      const suggWrap = el('div', 'stm-cw-tag-suggestions');
      const renderSuggestions = () => {
        const q = tagDraft.trim().toLowerCase();
        submitBtn.disabled = !q;
        suggWrap.replaceChildren();
        const matches = (q
          ? available.filter(item => item.name.toLowerCase().includes(q))
          : available
        ).slice(0, 24);
        if (matches.length === 0) {
          suggWrap.hidden = true;
          return;
        }
        suggWrap.hidden = false;
        for (const item of matches) {
          const chip = el('button', 'stm-cw-tag-sugg-chip', `+ ${item.name}`);
          chip.type = 'button';
          chip.dataset.tagId = item.id;
          chip.dataset.tagName = item.name;
          chip.title = `点击添加已有标签「${item.name}」`;
          chip.addEventListener('click', () => handleAddTag(item.id));
          suggWrap.append(chip);
        }
      };

      input.addEventListener('input', () => {
        tagDraft = input.value || '';
        renderSuggestions();
      });
      input.addEventListener('keydown', evt => {
        if (evt.key === 'Enter') {
          evt.preventDefault?.();
          if (input.value.trim()) handleAddTag(input.value);
        } else if (evt.key === 'Escape') {
          evt.preventDefault?.();
          evt.stopPropagation?.();
          tagEditorOpen = false;
          tagDraft = '';
          renderBodyPreservingScroll();
        }
      });

      renderSuggestions();
      inputRow.append(input, submitBtn);
      editorBox.append(inputRow, suggWrap);
      section.append(editorBox);
      return section;
    }

    const displayNames = assigned.length > 0 ? assigned.map(t => t.name) : fallbackNames;
    for (const tagText of displayNames.slice(0, 8)) {
      const pill = el('button', 'stm-cw-tag-pill is-clickable', tagText);
      pill.type = 'button';
      pill.title = '点击管理角色卡标签';
      pill.addEventListener('click', () => {
        tagEditorOpen = true;
        renderBodyPreservingScroll();
      });
      tagsRow.append(pill);
    }
    if (displayNames.length > 8) {
      const morePill = el('button', 'stm-cw-tag-pill is-more is-clickable', `+${displayNames.length - 8}`);
      morePill.type = 'button';
      morePill.title = '展开全部标签并编辑';
      morePill.addEventListener('click', () => {
        tagEditorOpen = true;
        renderBodyPreservingScroll();
      });
      tagsRow.append(morePill);
    }

    const openEditBtn = el(
      'button',
      'stm-cw-tag-add-btn',
      displayNames.length > 0 ? '+ 标签' : '+ 添加标签',
    );
    openEditBtn.type = 'button';
    openEditBtn.title = '添加或移除酒馆原生角色卡标签';
    openEditBtn.addEventListener('click', () => {
      tagEditorOpen = true;
      renderBodyPreservingScroll();
      const focusInput = () => {
        const inp = bodyEl?.querySelector?.('.stm-cw-tag-input');
        inp?.focus?.();
      };
      if (typeof globalThis.requestAnimationFrame === 'function') {
        globalThis.requestAnimationFrame(focusInput);
      } else {
        focusInput();
      }
    });
    tagsRow.append(openEditBtn);
    section.append(tagsRow);
    return section;
  }

  function renderGroupProfileView(container, ctx, profile, activation) {
    const doc = globalThis.document;

    // 1. 群聊顶部卡
    const hero = el('div', 'stm-cw-hero');
    const portraitBtn = el('button', 'stm-cw-portrait-btn');
    portraitBtn.type = 'button';
    portraitBtn.title = '点击放大查看群头像';
    const img = el('img', 'stm-cw-portrait-img');
    img.src = profile.portraitUrl || profile.thumbUrl;
    img.alt = profile.name;
    img.setAttribute('data-th-color-preserve', '1');
    const zoomHint = el('span', 'stm-cw-portrait-zoom');
    zoomHint.innerHTML = svgMarkup('maximize');
    portraitBtn.append(img, zoomHint);
    portraitBtn.addEventListener('click', () => {
      openPortraitLightbox(profile.portraitUrl || profile.thumbUrl, profile.name);
    });

    const metaCol = el('div', 'stm-cw-hero-meta');
    const titleRow = el('div', 'stm-cw-hero-title-row');
    titleRow.append(
      el('h3', 'stm-cw-char-name', profile.name),
      el('span', 'stm-cw-mini-badge is-accent', `群聊 · ${profile.members.length} 人`),
    );

    const subText = el(
      'p',
      'stm-cw-hero-sub',
      `活跃成员 ${profile.members.filter(m => !m.disabled).length} 人 · 当前生效世界书 ${
        activation.activeBooks.length
      } 本`,
    );

    const actionRow = el('div', 'stm-cw-export-row');
    const jumpWorldBtn = el('button', 'stm-cw-primary-btn');
    jumpWorldBtn.type = 'button';
    jumpWorldBtn.append(
      createIconNode(doc, 'globe', 'stm-row-icon'),
      el('span', '', '管理群聊生效世界书'),
    );
    jumpWorldBtn.addEventListener('click', () => {
      void selectWorldBookAndLoad(selectedWorldBook || activation.defaultBookName, {
        switchToWorldTab: true,
      });
    });

    const nativeGroupBtn = el('button', 'stm-ghost-link', '打开原生群聊面板 ›');
    nativeGroupBtn.type = 'button';
    nativeGroupBtn.addEventListener('click', () => {
      close();
      openNativeDrawer('rightNavHolder', { getContext });
    });

    actionRow.append(jumpWorldBtn, nativeGroupBtn);
    const groupTagsSection = buildEntityTagSection(ctx, profile);
    if (groupTagsSection) {
      metaCol.append(titleRow, groupTagsSection, subText, actionRow);
    } else {
      metaCol.append(titleRow, subText, actionRow);
    }
    hero.append(portraitBtn, metaCol);
    container.append(hero);

    // 2. 群专属预设绑定 + 群专属美化绑定 + 群聊生效世界书速览
    const bindGrid = el('div', 'stm-cw-bind-grid');
    bindGrid.append(
      buildEntityPresetBindControl(ctx, profile),
      buildEntityThemeBindControl(ctx, profile),
    );

    const worldSummaryBox = el('div', 'stm-cw-bind-box');
    const wHead = el('div', 'stm-cw-bind-head');
    const wLabel = el('span', 'stm-cw-bind-label');
    wLabel.append(createIconNode(doc, 'globe', 'stm-row-icon'), el('span', '', '群聊生效世界书'));
    const toWorldLink = el('button', 'stm-cw-inline-link', '去世界书页查看 ›');
    toWorldLink.type = 'button';
    toWorldLink.addEventListener('click', () => {
      void selectWorldBookAndLoad(selectedWorldBook || activation.defaultBookName, {
        switchToWorldTab: true,
      });
    });
    wHead.append(wLabel, toWorldLink);

    const wSummaryBtn = el(
      'button',
      'stm-cw-world-summary-btn',
      activation.activeBooks.length > 0
        ? activation.activeBooks.map(b => `${b.name} (${b.badgeLabel})`).join(' · ')
        : '暂未启用群聊/全局世界书（点击前往启用）',
    );
    wSummaryBtn.type = 'button';
    wSummaryBtn.addEventListener('click', () => {
      void selectWorldBookAndLoad(selectedWorldBook || activation.defaultBookName, {
        switchToWorldTab: true,
      });
    });
    worldSummaryBox.append(
      wHead,
      wSummaryBtn,
      buildInlineChatWorldBindRow(ctx, activation, { includeWorldRowClass: false }),
    );
    bindGrid.append(worldSummaryBox);
    container.append(bindGrid);

    // 3. 群成员速览
    const memberCard = el('div', 'stm-cw-card');
    const mHead = el('div', 'stm-cw-card-head');
    const mTitle = el('span', 'stm-cw-card-title');
    mTitle.append(
      createIconNode(doc, 'users', 'stm-row-icon'),
      el('strong', '', '群聊成员速览'),
    );
    mHead.append(mTitle, el('span', 'stm-cw-muted-note', `共 ${profile.members.length} 位角色`));
    memberCard.append(mHead);

    if (profile.members.length === 0) {
      memberCard.append(el('div', 'stm-cw-empty-inline', '当前群聊尚未添加角色成员'));
    } else {
      const grid = el('div', 'stm-cw-member-grid');
      for (const m of profile.members) {
        const chip = el('div', `stm-cw-member-chip${m.disabled ? ' is-muted' : ''}`);
        const av = el('img', 'stm-cw-member-avatar');
        av.src = m.thumbUrl;
        av.alt = m.name;
        const info = el('div', 'stm-cw-member-info');
        info.append(
          el('span', 'stm-cw-member-name', m.name),
          el(
            'small',
            'stm-cw-member-sub',
            m.disabled
              ? '已静音暂停发言'
              : m.primaryWorld
                ? `角色书：${m.primaryWorld}`
                : '参与发言中',
          ),
        );
        chip.append(av, info);
        grid.append(chip);
      }
      memberCard.append(grid);
    }

    container.append(memberCard);
  }

  function buildInlinePresetBindRow(ctx, profile) {
    const doc = globalThis.document;
    const ps = store.get().presetStudio;
    const hostPresetState = getHostPresetState({ getContext });
    const boundPreset = getBoundPresetForEntity(ps, ctx);
    const defaultPreset = ps.defaultPreset || '';

    const row = el(
      'div',
      `stm-cw-inline-bind-row is-grid-cell is-subtle-bind${boundPreset ? ' is-bound' : ''}`,
    );
    const cellHead = el('div', 'stm-cw-bind-cell-head');
    const leftLabel = el('span', 'stm-cw-inline-bind-label');
    leftLabel.append(
      createIconNode(doc, 'sliders', 'stm-row-icon'),
      el('span', '', '绑定预设'),
    );
    cellHead.append(leftLabel);

    const select = el('select', 'stm-cw-select is-clean');
    select.setAttribute('aria-label', '绑定专属预设');
    const followOpt = el(
      'option',
      '',
      defaultPreset ? `默认：${defaultPreset}` : '跟随默认',
    );
    followOpt.value = '';
    followOpt.selected = !boundPreset;
    select.append(followOpt);

    const names = [...hostPresetState.presetNames];
    if (boundPreset && !names.includes(boundPreset)) {
      const missingOpt = el('option', '', `${boundPreset}（已缺失）`);
      missingOpt.value = boundPreset;
      missingOpt.selected = true;
      select.append(missingOpt);
    }

    appendGroupedBindOptions(doc, select, names, readTtPresetGroupsState(ctx, names), {
      formatLabel: pName =>
        pName === hostPresetState.activePreset ? `${pName}（当前）` : pName,
      isSelected: pName => boundPreset === pName,
    });

    select.addEventListener('change', async () => {
      const targetPreset = select.value;
      const nextStudio = setBoundPresetForEntity(store.get().presetStudio, ctx, targetPreset);
      store.update({ presetStudio: nextStudio }, { silent: true });

      const toActivate = targetPreset || nextStudio.defaultPreset || '';
      if (toActivate) {
        const res = await selectHostPresetByName(toActivate, { getContext, store });
        onPresetChanged?.();
        if (res?.ok) {
          toastMessage(
            targetPreset
              ? `已为「${profile.name}」绑定并切换预设：${targetPreset}`
              : `已解除专属预设，回退至全局默认：${toActivate}`,
            'success',
          );
        }
      } else {
        onPresetChanged?.();
        toastMessage(`已解除「${profile.name}」的专属预设绑定`, 'info');
      }
      renderBodyPreservingScroll();
    });

    row.append(cellHead, select);
    return row;
  }

  function buildInlineThemeBindRow(ctx, profile) {
    const doc = globalThis.document;
    const appStudio = store.get().appearanceStudio;
    const hostThemeState = getHostThemeState({ getContext, doc });
    const binding = getAppearanceBindingForEntity(appStudio, ctx);
    const boundTheme = binding?.theme || '';
    const hasVibe = Boolean(binding?.vibe);
    const defaultTheme = appStudio?.defaultTheme || '';

    const row = el(
      'div',
      `stm-cw-inline-bind-row is-theme-row is-grid-cell is-subtle-bind${
        boundTheme || hasVibe ? ' is-bound' : ''
      }`,
    );
    const cellHead = el('div', 'stm-cw-bind-cell-head');
    const leftLabel = el('span', 'stm-cw-inline-bind-label');
    leftLabel.title = '为当前角色绑定专属酒馆界面美化主题，切卡自动切换与还原（也可在顶栏 Aa 抽屉同时绑定排版配色）';
    leftLabel.append(
      createIconNode(doc, 'palette', 'stm-row-icon'),
      el('span', '', '绑定美化'),
    );
    cellHead.append(leftLabel);
    const themeDrifted = Boolean(
      boundTheme && hostThemeState.activeTheme && boundTheme !== hostThemeState.activeTheme,
    );
    if (themeDrifted || hasVibe) {
      const headRight = el('span', 'stm-cw-bind-head-actions');
      if (themeDrifted) {
        const reapplyBtn = el('button', 'stm-cw-inline-link stm-cw-theme-reapply-btn', '切回已绑');
        reapplyBtn.type = 'button';
        reapplyBtn.title = `当前显示「${hostThemeState.activeTheme}」，点击立即切回已绑定的「${boundTheme}」`;
        reapplyBtn.addEventListener('click', () => {
          const res = reapplyBoundAppearanceForEntity({ getContext, store, doc });
          if (res?.themeMissing) {
            toastMessage(`酒馆主题列表中找不到「${boundTheme}」，请检查是否改名或删除`, 'warning');
          } else if (res?.ok) {
            onAppearanceChanged?.();
            toastMessage(`已切回「${profile.name}」绑定的主题：${boundTheme}`, 'success');
            renderBodyPreservingScroll();
          } else {
            toastMessage(`切回绑定主题「${boundTheme}」未生效，请检查酒馆主题列表`, 'warning');
          }
        });
        headRight.append(reapplyBtn);
      }
      if (hasVibe) {
        const aaBadge = el('span', 'stm-cw-mini-badge is-accent stm-cw-theme-aa-chip', '含 Aa');
        aaBadge.title = '该角色同时绑定了专属 Aa 页面排版与配色，可在顶栏 Aa 抽屉管理';
        headRight.append(aaBadge);
      }
      cellHead.append(headRight);
    }

    const right = el('div', 'stm-cw-inline-world-right');
    const select = el('select', 'stm-cw-select is-clean stm-cw-theme-bind-select');
    select.setAttribute('aria-label', '绑定专属美化');
    const followOpt = el(
      'option',
      '',
      defaultTheme ? `默认：${defaultTheme}` : '跟随默认',
    );
    followOpt.value = '';
    followOpt.selected = !boundTheme;
    select.append(followOpt);

    const names = [...hostThemeState.themeNames];
    if (boundTheme && !names.includes(boundTheme)) {
      const missingOpt = el('option', '', `${boundTheme}（已缺失）`);
      missingOpt.value = boundTheme;
      missingOpt.selected = true;
      select.append(missingOpt);
    }

    appendGroupedBindOptions(
      doc,
      select,
      names,
      resolveEffectiveThemeGroups({
        appearanceStudio: store.get().appearanceStudio,
        themeNames: names,
        fallbackGroupsState: readSmartGroupsThemeGroups(ctx, names),
      }),
      {
        formatLabel: tName =>
          tName === hostThemeState.activeTheme ? `${tName}（当前）` : tName,
        isSelected: tName => boundTheme === tName,
      },
    );

    select.addEventListener('change', () => {
      const targetTheme = select.value;
      const res = setBoundThemeForEntity({
        getContext,
        store,
        doc,
        baselineTracker,
        themeName: targetTheme,
      });
      if (res?.ok) {
        onAppearanceChanged?.();
        const compNote = formatCompanionSyncToastNote(res.companionSyncRes);
        if (targetTheme) {
          if (res.themeSwitchRes?.reason === 'theme_not_found') {
            toastMessage(`已记录绑定「${targetTheme}」，但酒馆主题列表中未找到该主题`, 'warning');
          } else {
            toastMessage(
              compNote
                ? `已为「${profile.name}」绑定并切换美化主题：${targetTheme}（${compNote}）`
                : `已为「${profile.name}」绑定并切换美化主题：${targetTheme}`,
              'success',
            );
          }
        } else if (res.restoredTheme) {
          toastMessage(
            compNote
              ? `已解除专属美化主题，回退至全局默认：${res.restoredTheme}（${compNote}）`
              : `已解除专属美化主题，回退至全局默认：${res.restoredTheme}`,
            'info',
          );
        } else {
          toastMessage(`已解除「${profile.name}」的专属美化主题绑定`, 'info');
        }
        renderBodyPreservingScroll();
      }
    });

    right.append(select);
    row.append(cellHead, right);
    return row;
  }

  function renderSingleCharProfileView(container, ctx, profile, activation) {
    const doc = globalThis.document;

    if (selectedGreetingIndex >= profile.greetings.length) {
      selectedGreetingIndex = Math.max(0, profile.greetings.length - 1);
    }

    // 1. 无外框画册舞台（手机端：美图 -> 角色名 -> Tag -> 统计 -> 导出/绑定预设/按需世界书；电脑端：左美图右信息）
    const galleryState = readCharacterCoverGallery(ctx, profile.avatar);
    const rev = getCoverCacheRevision();
    const rawPrimaryArt = profile.portraitUrl || profile.thumbUrl || '';
    const primaryArtUrl =
      rawPrimaryArt && rev > 0
        ? `${rawPrimaryArt}${rawPrimaryArt.includes('?') ? '&' : '?'}stm_rev=${rev}`
        : rawPrimaryArt;

    const activeGalleryItem =
      galleryState.selectedId !== 'primary'
        ? galleryState.items.find(it => it.id === galleryState.selectedId) || null
        : null;
    const activeArtUrl = activeGalleryItem
      ? resolveGalleryImageHref(activeGalleryItem.url) || primaryArtUrl
      : primaryArtUrl;
    const activeCrop = activeGalleryItem
      ? { x: activeGalleryItem.x, y: activeGalleryItem.y }
      : galleryState.primaryCrop;

    const hero = el('div', 'stm-cw-hero is-char-showcase');

    const portraitStage = el('div', 'stm-cw-portrait-stage');
    if (activeArtUrl) {
      const ambientBg = el('div', 'stm-cw-portrait-ambient');
      ambientBg.setAttribute('data-th-color-preserve', '1');
      ambientBg.style.setProperty('--stm-char-art', `url(${JSON.stringify(activeArtUrl)})`);
      portraitStage.append(ambientBg);
    }

    const portraitBtn = el('button', 'stm-cw-portrait-btn is-showcase');
    portraitBtn.type = 'button';
    portraitBtn.title = `点击查看高清完整原图${profile.avatar ? ` (${profile.avatar})` : ''}`;
    const portraitImg = el('img', 'stm-cw-portrait-img');
    portraitImg.src = activeArtUrl;
    portraitImg.alt = profile.name;
    portraitImg.setAttribute('data-th-color-preserve', '1');
    portraitImg.style.objectPosition = `${activeCrop.x}% ${activeCrop.y}%`;
    const zoomIcon = el('span', 'stm-cw-portrait-zoom');
    zoomIcon.innerHTML = svgMarkup('maximize');
    portraitBtn.append(portraitImg, zoomIcon);
    portraitBtn.addEventListener('click', () => {
      openPortraitLightbox(activeArtUrl, profile.name);
    });
    portraitStage.append(portraitBtn);

    const metaCol = el('div', 'stm-cw-hero-meta');
    const heroTopBlock = el('div', 'stm-cw-hero-headblock');
    const titleRow = el('div', 'stm-cw-hero-title-row');
    if (renamingCharName) {
      const renameRow = el('div', 'stm-cw-rename-row');
      const nameInput = el('input', 'stm-cw-input stm-cw-name-input');
      nameInput.type = 'text';
      nameInput.value = charNameDraft;
      nameInput.placeholder = '输入角色名称…';
      nameInput.setAttribute('aria-label', '角色名称');

      const finishCharRename = async () => {
        const nextName = nameInput.value.trim();
        if (nextName && nextName !== '.') {
          queueCharacterDraftPatch(profile, { name: nextName });
        }
        await flushAllPendingSaves();
        renamingCharName = false;
        onCharacterChanged?.();
        renderHeader();
        renderBodyPreservingScroll();
      };

      nameInput.addEventListener('input', () => {
        charNameDraft = nameInput.value;
        const trimmed = nameInput.value.trim();
        if (trimmed && trimmed !== '.') {
          queueCharacterDraftPatch(profile, { name: trimmed });
        }
      });

      nameInput.addEventListener('keydown', evt => {
        if (evt.key === 'Enter') {
          evt.preventDefault();
          void finishCharRename();
        } else if (evt.key === 'Escape') {
          evt.stopPropagation();
          renamingCharName = false;
          renderBodyPreservingScroll();
        }
      });

      const okRenameBtn = el('button', 'stm-cw-primary-btn stm-cw-rename-save', '完成');
      okRenameBtn.type = 'button';
      okRenameBtn.addEventListener('click', () => void finishCharRename());

      const cancelRenameBtn = el('button', 'stm-cw-mini-btn', '取消');
      cancelRenameBtn.type = 'button';
      cancelRenameBtn.addEventListener('click', () => {
        renamingCharName = false;
        renderBodyPreservingScroll();
      });

      renameRow.append(nameInput, okRenameBtn, cancelRenameBtn);
      titleRow.append(renameRow);
      setTimeout(() => nameInput.focus?.(), 0);
    } else {
      titleRow.append(el('h3', 'stm-cw-char-name', profile.name));
      const renameBtn = el('button', 'stm-cw-rename-btn');
      renameBtn.type = 'button';
      renameBtn.title = '修改角色名称（自动同步顶栏与角色卡）';
      renameBtn.setAttribute('aria-label', '修改角色名称');
      renameBtn.append(createIconNode(doc, 'edit', 'stm-inline-svg'), el('span', '', '改名'));
      renameBtn.addEventListener('click', () => {
        renamingCharName = true;
        charNameDraft = profile.name;
        renderBodyPreservingScroll();
      });

      const totalCovers = 1 + galleryState.items.length;
      const coverBtn = el(
        'button',
        `stm-cw-rename-btn stm-cw-cover-trigger${coverStudioOpen ? ' is-active' : ''}`,
      );
      coverBtn.type = 'button';
      coverBtn.title = '更换角色图、调整封面焦点或添加多张封面开启书架随机轮换';
      coverBtn.setAttribute('aria-expanded', String(coverStudioOpen));
      coverBtn.append(
        createIconNode(doc, 'image', 'stm-inline-svg'),
        el('span', '', totalCovers > 1 ? `换图 (${totalCovers})` : '换图'),
      );
      coverBtn.addEventListener('click', () => {
        coverStudioOpen = !coverStudioOpen;
        renderBodyPreservingScroll();
      });

      titleRow.append(renameBtn, coverBtn);
    }
    heroTopBlock.append(titleRow);

    // 角色 Tag 标签行（紧随角色名正下方，素雅轻标签，支持点开直接加删酒馆原生标签）
    const charTagsSection = buildEntityTagSection(ctx, profile);
    if (charTagsSection) {
      heroTopBlock.append(charTagsSection);
    }

    const totalSettingChars =
      profile.descriptionCharCount +
      countUnicodeChars(profile.personality) +
      countUnicodeChars(profile.scenario) +
      countUnicodeChars(profile.mesExample);
    const addedFmt = formatSubtleImportTime(profile.addedAt);
    const statSub = el(
      'p',
      'stm-cw-hero-sub',
      addedFmt.shortText
        ? `设定 ${totalSettingChars} 字 · 开场白 ${profile.greetings.length} 条 · ${addedFmt.shortText} 导入`
        : `设定 ${totalSettingChars} 字 · 开场白 ${profile.greetings.length} 条`,
    );
    if (addedFmt.fullTitle) {
      statSub.title = addedFmt.fullTitle;
    }
    heroTopBlock.append(statSub);

    // 2. 轻量操作区：二合一「导出 ▾」（点开选 PNG 或 JSON，可自愿勾选附带 User 人设）+ 原生面板入口
    const exportRow = el('div', 'stm-cw-export-row');
    const runCharExport = async fmt => {
      if (exportingFormat) return;
      const shouldIncludePersona = Boolean(exportIncludePersona);
      exportMenuOpen = false;
      exportIncludePersona = false;
      exportingFormat = fmt;
      renderBodyPreservingScroll();
      try {
        const res = await exportActiveCharacterCard(fmt, {
          getContext,
          flushPendingSave: () => flushAllPendingSaves(),
          includeBoundPersona: shouldIncludePersona,
        });
        if (!res.cancelled && res.saveMode !== 'tauri-fallback') {
          const personaSuffix = res.includedPersonaName
            ? `（已附带 User 人设「${res.includedPersonaName}」${res.includedPersonaAvatar ? '及头像' : ''}）`
            : '';
          toastMessage(
            `已导出 ${fmt.toUpperCase()} 角色卡${personaSuffix}：${res.fileName}`,
            'success',
          );
        }
      } catch (err) {
        toastMessage(err?.message || `导出 ${fmt.toUpperCase()} 失败`, 'error');
      } finally {
        exportingFormat = '';
        if (isOpen) renderBodyPreservingScroll();
      }
    };

    const exportTriggerBtn = el(
      'button',
      `stm-cw-secondary-btn stm-cw-export-trigger${exportMenuOpen ? ' is-open' : ''}`,
    );
    exportTriggerBtn.type = 'button';
    exportTriggerBtn.disabled = Boolean(exportingFormat);
    exportTriggerBtn.setAttribute('aria-expanded', String(exportMenuOpen));
    exportTriggerBtn.append(
      createIconNode(doc, 'download', 'stm-row-icon'),
      el(
        'span',
        '',
        exportingFormat ? '导出中…' : exportMenuOpen ? '收起导出 ▴' : '导出角色卡 ▾',
      ),
    );
    exportTriggerBtn.addEventListener('click', () => {
      if (exportingFormat) return;
      exportMenuOpen = !exportMenuOpen;
      if (!exportMenuOpen) exportIncludePersona = false;
      renderBodyPreservingScroll();
    });
    exportRow.append(exportTriggerBtn);

    if (exportMenuOpen && !exportingFormat) {
      const choicesWrap = el('div', 'stm-cw-export-choices');
      const choicesBtns = el('div', 'stm-cw-export-choice-btns');
      const pngChoiceBtn = el('button', 'stm-cw-primary-btn stm-cw-export-choice-btn', 'PNG 角色卡');
      pngChoiceBtn.type = 'button';
      pngChoiceBtn.addEventListener('click', () => void runCharExport('png'));

      const jsonChoiceBtn = el('button', 'stm-cw-secondary-btn stm-cw-export-choice-btn', 'JSON 数据');
      jsonChoiceBtn.type = 'button';
      jsonChoiceBtn.addEventListener('click', () => void runCharExport('json'));

      choicesBtns.append(pngChoiceBtn, jsonChoiceBtn);
      choicesWrap.append(choicesBtns);

      const exportPersonaInfo = readBoundPersonaForCharacter(ctx, {
        avatar: profile.avatar,
        doc,
      });
      if (exportPersonaInfo.found) {
        const personaOptLabel = el('label', 'stm-cw-export-persona-opt');
        personaOptLabel.title =
          '勾选后会把该 User 人设（含名称、设定与自动压缩后的头像）打包写入角色卡扩展字段，不影响原版酒馆导入，在另一台设备打开此卡即可一键导入并绑定；公开分享给他人时建议保持不勾选';
        const personaCb = el('input', 'stm-cw-export-persona-check');
        personaCb.type = 'checkbox';
        personaCb.checked = Boolean(exportIncludePersona);
        personaCb.addEventListener('change', () => {
          exportIncludePersona = personaCb.checked;
        });
        const personaScopeText = exportPersonaInfo.isBoundToChar ? '已绑定' : '当前启用';
        personaOptLabel.append(
          personaCb,
          el(
            'span',
            'stm-cw-export-persona-text',
            `附带${personaScopeText} User 人设「${exportPersonaInfo.name}」（含设定与头像 · 跨设备自用）`,
          ),
        );
        choicesWrap.append(personaOptLabel);
      }
      exportRow.append(choicesWrap);
    }

    const replaceCardBtn = el(
      'button',
      `stm-cw-secondary-btn stm-cw-replace-btn${replaceCardPanelOpen ? ' is-active' : ''}`,
    );
    replaceCardBtn.type = 'button';
    replaceCardBtn.setAttribute('aria-expanded', String(replaceCardPanelOpen));
    replaceCardBtn.title = '导入新版角色卡原地替换当前角色（保留全部聊天存档与群聊关系，更新后若含同名世界书可在世界书页点「重导卡内书」覆盖）';
    replaceCardBtn.append(
      createIconNode(doc, 'refresh', 'stm-row-icon'),
      el('span', '', '替换/更新卡'),
    );
    replaceCardBtn.addEventListener('click', () => {
      replaceCardPanelOpen = !replaceCardPanelOpen;
      if (replaceCardPanelOpen) {
        coverStudioOpen = false;
        exportMenuOpen = false;
      }
      renderBodyPreservingScroll();
    });
    exportRow.append(replaceCardBtn);

    const nativeCharLink = el('button', 'stm-ghost-link stm-cw-native-fallback', '原生面板 ›');
    nativeCharLink.type = 'button';
    nativeCharLink.title = '打开酒馆原生右侧角色详情抽屉（支持更换角色卡头像与底层杂项）';
    nativeCharLink.addEventListener('click', async () => {
      await flushAllPendingSaves();
      close();
      openNativeDrawer('rightNavHolder', { getContext });
    });
    exportRow.append(nativeCharLink);

    // 3. 紧凑双列绑定网格（第一排原生世界书一左一右，第二排伴侣扩展「绑定预设 | 绑定美化」柔和排布）
    const inlineBinds = el('div', 'stm-cw-inline-binds');

    const hasCharWorld = Boolean(
      profile.primaryWorld ||
        (Array.isArray(activation.extraCharBooks) && activation.extraCharBooks.length > 0),
    );

    if (hasCharWorld) {
      const worldRow = el('div', 'stm-cw-inline-bind-row is-world-row is-grid-cell');
      const cellHead = el('div', 'stm-cw-bind-cell-head');
      const wLabel = el('span', 'stm-cw-inline-bind-label');
      wLabel.append(
        createIconNode(doc, 'globe', 'stm-row-icon'),
        el('span', '', '角色世界书'),
      );

      const targetJumpBook =
        profile.primaryWorld ||
        activation.extraCharBooks?.[0] ||
        activation.defaultBookName ||
        '';

      if (targetJumpBook) {
        wLabel.classList.add('is-clickable');
        wLabel.title = `点击查看角色世界书「${targetJumpBook}」内容`;
        wLabel.addEventListener('click', () => {
          void selectWorldBookAndLoad(targetJumpBook, { switchToWorldTab: true });
        });
      }

      const jumpWorldBtn = el('button', 'stm-cw-inline-link', '查看 ›');
      jumpWorldBtn.type = 'button';
      jumpWorldBtn.addEventListener('click', () => {
        void selectWorldBookAndLoad(targetJumpBook, { switchToWorldTab: true });
      });
      cellHead.append(wLabel, jumpWorldBtn);

      const wRight = el('div', 'stm-cw-inline-world-right');
      if (profile.primaryWorld) {
        const worldSelect = el('select', 'stm-cw-select is-clean');
        worldSelect.setAttribute('aria-label', '角色主世界书');
        const noneOpt = el('option', '', '解除绑定主世界书');
        noneOpt.value = '';
        worldSelect.append(noneOpt);

        if (
          activation.worldNames.length > 0 &&
          !activation.worldNames.includes(profile.primaryWorld)
        ) {
          const missingOpt = el('option', '', `${profile.primaryWorld}（书目缺失）`);
          missingOpt.value = profile.primaryWorld;
          missingOpt.selected = true;
          worldSelect.append(missingOpt);
        }

        for (const wName of activation.worldNames.length > 0
          ? activation.worldNames
          : [profile.primaryWorld]) {
          const opt = el('option', '', wName);
          opt.value = wName;
          opt.selected = profile.primaryWorld === wName;
          worldSelect.append(opt);
        }

        worldSelect.addEventListener('change', async () => {
          const prevWorld = profile.primaryWorld;
          const nextWorld = worldSelect.value;
          await flushAllPendingSaves();
          try {
            await bindCharacterPrimaryWorldBook(nextWorld, { getContext, chid: profile.chid });
            if (nextWorld) {
              selectedWorldBook = nextWorld;
              setSaveBadge('ok', `已绑主世界书：${nextWorld}`);
              toastMessage(`已为「${profile.name}」绑定主世界书：${nextWorld}`, 'success');
            } else {
              if (!selectedWorldBook || selectedWorldBook === prevWorld) {
                selectedWorldBook =
                  readWorldActivation().defaultBookName || '';
              }
              setSaveBadge('ok', '已解除主世界书绑定');
              toastMessage(`已解除「${profile.name}」的主世界书绑定`, 'info');
            }
            renderHeader();
            renderBodyPreservingScroll();
          } catch (err) {
            toastMessage(err?.message || '绑定角色主世界书失败', 'error');
          }
        });
        wRight.append(worldSelect);

        const isMissingPrimary =
          activation.worldNames.length > 0 &&
          !activation.worldNames.includes(profile.primaryWorld);
        if (isMissingPrimary) {
          const cardEmbedded = inspectEmbeddedCharacterBook(ctx);
          if (cardEmbedded.hasEmbedded) {
            const quickImportBtn = el(
              'button',
              'stm-cw-mini-btn is-accent stm-cw-char-import-embedded-btn',
              reimportingBookBusy
                ? '正在导入…'
                : `一键导入卡内世界书 (${cardEmbedded.entryCount} 条)`,
            );
            quickImportBtn.type = 'button';
            quickImportBtn.disabled = reimportingBookBusy;
            quickImportBtn.title = `角色卡自带内嵌世界书「${cardEmbedded.bookName}」尚未导入酒馆书库，点此一键导入并绑定`;
            quickImportBtn.addEventListener('click', async () => {
              if (reimportingBookBusy) return;
              reimportingBookBusy = true;
              renderBodyPreservingScroll();
              try {
                await flushAllPendingSaves();
                const res = await reimportEmbeddedCharacterBook({ getContext });
                selectedWorldBook = res.bookName;
                setSaveBadge('ok', `已导入卡内书：${res.bookName}`);
                toastMessage(
                  `已一键导入卡内世界书「${res.bookName}」（共 ${res.entryCount} 条）并绑为主书`,
                  'success',
                );
                renderHeader();
                await ensureWorldBookLoaded(res.bookName, { forceReload: true });
                renderBodyPreservingScroll();
              } catch (err) {
                toastMessage(err?.message || '导入卡内世界书失败', 'error');
              } finally {
                reimportingBookBusy = false;
                renderBodyPreservingScroll();
              }
            });
            wRight.append(quickImportBtn);
          }
        }
      } else {
        const bookTagBtn = el('button', 'stm-cw-world-jump-chip', targetJumpBook);
        bookTagBtn.type = 'button';
        bookTagBtn.addEventListener('click', () => {
          void selectWorldBookAndLoad(targetJumpBook, { switchToWorldTab: true });
        });
        wRight.append(bookTagBtn);
      }

      worldRow.append(cellHead, wRight);
      inlineBinds.append(worldRow);
      inlineBinds.append(
        buildInlineChatWorldBindRow(ctx, activation, {
          includeWorldRowClass: false,
          gridCell: true,
        }),
      );
    } else if (activation.chatBook) {
      // 无角色主书但存在当前聊天/记忆书时，单行跨两列居中铺开且保留 .is-world-row 语义
      inlineBinds.append(
        buildInlineChatWorldBindRow(ctx, activation, {
          includeWorldRowClass: true,
          gridCell: true,
          fullSpan: true,
        }),
      );
    } else {
      inlineBinds.append(
        buildInlineChatWorldBindRow(ctx, activation, {
          includeWorldRowClass: false,
          gridCell: true,
          fullSpan: true,
        }),
      );
    }

    inlineBinds.append(
      buildInlinePresetBindRow(ctx, profile),
      buildInlineThemeBindRow(ctx, profile),
    );

    if (coverStudioOpen && profile.avatar && profile.avatar !== 'none') {
      const coverPanel = el('div', 'stm-cw-cover-studio');

      const studioHead = el('div', 'stm-cw-cover-head');
      studioHead.append(
        el(
          'strong',
          'stm-cw-cover-title',
          `封面与多图库（共 ${1 + galleryState.items.length} 张）`,
        ),
      );

      const rotWrap = el('label', 'stm-cw-cover-rot-toggle');
      rotWrap.title = '开启后，每次退回角色书架首页都会从下方封面池随机挑一张展示（零动画卡顿）';
      const rotSpan = el('span', 'stm-cw-cover-rot-label', '回首页随机轮换');
      const rotSwitch = el('span', 'stm-switch');
      const rotInput = el('input', 'stm-switch-input');
      rotInput.type = 'checkbox';
      rotInput.checked = Boolean(galleryState.randomCover);
      rotInput.disabled = galleryState.items.length === 0;
      rotInput.addEventListener('change', () => {
        writeCharacterCoverGallery(ctx, profile.avatar, { randomCover: rotInput.checked });
        renderBodyPreservingScroll();
      });
      const rotTrack = el('span', 'stm-switch-track');
      rotSwitch.append(rotInput, rotTrack);
      rotWrap.append(rotSpan, rotSwitch);
      studioHead.append(rotWrap);
      coverPanel.append(studioHead);

      const strip = el('div', 'stm-cw-cover-strip');
      const primaryThumbBtn = el(
        'button',
        `stm-cw-cover-thumb${!activeGalleryItem ? ' is-selected' : ''}`,
      );
      primaryThumbBtn.type = 'button';
      primaryThumbBtn.title = '原卡默认主图';
      const pImg = el('img', 'stm-cw-cover-thumb-img');
      pImg.src = primaryArtUrl;
      pImg.alt = '原卡图';
      pImg.setAttribute('data-th-color-preserve', '1');
      pImg.style.objectPosition = `${galleryState.primaryCrop.x}% ${galleryState.primaryCrop.y}%`;
      primaryThumbBtn.append(pImg, el('span', 'stm-cw-cover-thumb-tag', '原卡'));
      primaryThumbBtn.addEventListener('click', () => {
        writeCharacterCoverGallery(ctx, profile.avatar, { selectedId: 'primary' });
        renderBodyPreservingScroll();
      });
      strip.append(primaryThumbBtn);

      for (const item of galleryState.items) {
        const thumbWrap = el(
          'div',
          `stm-cw-cover-thumb-wrap${activeGalleryItem?.id === item.id ? ' is-selected' : ''}`,
        );
        const pickBtn = el(
          'button',
          `stm-cw-cover-thumb${activeGalleryItem?.id === item.id ? ' is-selected' : ''}`,
        );
        pickBtn.type = 'button';
        const gImg = el('img', 'stm-cw-cover-thumb-img');
        gImg.src = resolveGalleryImageHref(item.url);
        gImg.alt = '';
        gImg.setAttribute('data-th-color-preserve', '1');
        gImg.style.objectPosition = `${item.x}% ${item.y}%`;
        pickBtn.append(gImg);
        pickBtn.addEventListener('click', () => {
          writeCharacterCoverGallery(ctx, profile.avatar, { selectedId: item.id });
          renderBodyPreservingScroll();
        });

        const delBtn = el('button', 'stm-cw-cover-thumb-del', '×');
        delBtn.type = 'button';
        delBtn.title = '移除这张角色图';
        delBtn.addEventListener('click', async evt => {
          evt.preventDefault();
          evt.stopPropagation();
          await deleteCharacterGalleryItem(item.id, { getContext, avatar: profile.avatar });
          renderBodyPreservingScroll();
        });

        thumbWrap.append(pickBtn, delBtn);
        strip.append(thumbWrap);
      }

      const multiFileInput = el('input', '');
      multiFileInput.type = 'file';
      multiFileInput.accept = 'image/*';
      multiFileInput.multiple = true;
      multiFileInput.hidden = true;
      multiFileInput.addEventListener('change', async () => {
        const picked = Array.from(multiFileInput.files || []);
        multiFileInput.value = '';
        if (picked.length === 0 || uploadingCoverBusy) return;
        uploadingCoverBusy = true;
        renderBodyPreservingScroll();
        try {
          const res = await uploadCharacterGalleryFiles(picked, {
            getContext,
            avatar: profile.avatar,
          });
          toastMessage(`已添加 ${res.added.length} 张角色图（已开启书架随机轮换）`, 'success');
        } catch (err) {
          toastMessage(err?.message || '上传角色图失败', 'error');
        } finally {
          uploadingCoverBusy = false;
          if (isOpen) renderBodyPreservingScroll();
        }
      });

      const addThumbBtn = el('button', 'stm-cw-cover-add-btn');
      addThumbBtn.type = 'button';
      addThumbBtn.disabled = uploadingCoverBusy;
      addThumbBtn.append(
        createIconNode(doc, 'plus', 'stm-row-icon'),
        el('span', '', uploadingCoverBusy ? '上传中…' : '添加多图'),
      );
      addThumbBtn.addEventListener('click', () => {
        if (!uploadingCoverBusy) multiFileInput.click();
      });
      strip.append(addThumbBtn, multiFileInput);
      coverPanel.append(strip);

      // 焦点滑杆 + 替换原始卡面底图
      const cropGrid = el('div', 'stm-cw-cover-crop-grid');
      const workingCrop = { x: activeCrop.x, y: activeCrop.y };

      const applyLiveCropPreview = () => {
        portraitImg.style.objectPosition = `${workingCrop.x}% ${workingCrop.y}%`;
      };
      const commitCropChange = () => {
        if (activeGalleryItem) {
          const nextItems = galleryState.items.map(it =>
            it.id === activeGalleryItem.id ? { ...it, x: workingCrop.x, y: workingCrop.y } : it,
          );
          writeCharacterCoverGallery(ctx, profile.avatar, { items: nextItems });
        } else {
          writeCharacterCoverGallery(ctx, profile.avatar, { primaryCrop: { ...workingCrop } });
        }
      };

      for (const [axis, label] of [
        ['x', '左右焦点'],
        ['y', '上下焦点'],
      ]) {
        const cRow = el('label', 'stm-cw-crop-slider-row');
        cRow.append(el('span', 'stm-cw-crop-slider-label', label));
        const rInput = el('input', 'stm-range-input');
        rInput.type = 'range';
        rInput.min = '0';
        rInput.max = '100';
        rInput.value = String(workingCrop[axis]);
        rInput.addEventListener('input', () => {
          workingCrop[axis] = Number(rInput.value);
          applyLiveCropPreview();
        });
        rInput.addEventListener('change', commitCropChange);
        cRow.append(rInput);
        cropGrid.append(cRow);
      }
      coverPanel.append(cropGrid);

      const bottomTools = el('div', 'stm-cw-cover-bottom');
      const replacePrimaryInput = el('input', '');
      replacePrimaryInput.type = 'file';
      replacePrimaryInput.accept = 'image/*';
      replacePrimaryInput.hidden = true;
      replacePrimaryInput.addEventListener('change', async () => {
        const f = replacePrimaryInput.files?.[0];
        replacePrimaryInput.value = '';
        if (!f || uploadingCoverBusy) return;
        uploadingCoverBusy = true;
        renderBodyPreservingScroll();
        try {
          await replacePrimaryCharacterAvatarFile(f, { getContext, avatar: profile.avatar });
          onCharacterChanged?.();
          toastMessage('已替换角色卡原始封面（设定与存档均完整保留）', 'success');
        } catch (err) {
          toastMessage(err?.message || '替换原始封面失败', 'error');
        } finally {
          uploadingCoverBusy = false;
          if (isOpen) renderBodyPreservingScroll();
        }
      });

      const replacePrimaryBtn = el('button', 'stm-cw-secondary-btn stm-cw-replace-avatar-btn', '替换原卡底图');
      replacePrimaryBtn.type = 'button';
      replacePrimaryBtn.disabled = uploadingCoverBusy;
      replacePrimaryBtn.title = '直接覆盖这张角色卡的原始 PNG 头像，设定与聊天存档不受影响';
      replacePrimaryBtn.addEventListener('click', () => replacePrimaryInput.click());

      const closeCoverBtn = el('button', 'stm-text-btn', '收起');
      closeCoverBtn.type = 'button';
      closeCoverBtn.addEventListener('click', () => {
        coverStudioOpen = false;
        renderBodyPreservingScroll();
      });

      bottomTools.append(replacePrimaryBtn, replacePrimaryInput, closeCoverBtn);
      coverPanel.append(bottomTools);
      // 紧贴「换图」按钮正下方原地展开，短屏手机立即可见且拉焦点滑块时上方立绘同步实时预览
      if (titleRow.nextSibling) {
        heroTopBlock.insertBefore(coverPanel, titleRow.nextSibling);
      } else {
        heroTopBlock.append(coverPanel);
      }
    }

    let replaceCardPanel = null;
    if (replaceCardPanelOpen && profile.avatar && profile.avatar !== 'none') {
      replaceCardPanel = el('div', 'stm-cw-replace-panel');

      const rpHead = el('div', 'stm-cw-cover-head');
      rpHead.append(el('span', 'stm-cw-cover-title', '原地替换 / 更新当前角色卡'));
      const closeRpBtn = el('button', 'stm-text-btn', '收起');
      closeRpBtn.type = 'button';
      closeRpBtn.disabled = replacingCardBusy;
      closeRpBtn.addEventListener('click', () => {
        replaceCardPanelOpen = false;
        renderBodyPreservingScroll();
      });
      rpHead.append(closeRpBtn);
      replaceCardPanel.append(rpHead);

      replaceCardPanel.append(
        el(
          'p',
          'stm-cw-replace-desc',
          '选好新卡后可先预览改动并自由勾选要更新的模块（封面 / 设定 / 开场白 / 内嵌世界书 / 局部正则 / 局部脚本），未勾选的本地修改与全部聊天存档都会完整保留；也支持直接整包替换。支持 PNG / JSON / YAML / CharX / BYAF。',
        ),
      );

      const rpActions = el('div', 'stm-cw-replace-actions');
      // 使用原生 <label> 直接包裹视觉隐藏（非 display:none / 非 hidden）的 <input type="file">，
      // 零 await 同步触发系统文件选择器，彻底解决 iOS Safari / 手机浏览器点「从文件替换」无反应的问题
      const fileLabel = el(
        'label',
        `stm-cw-primary-btn stm-cw-replace-file-label${replacingCardBusy ? ' is-disabled' : ''}`,
      );
      const fileInput = el('input', 'stm-cw-visually-hidden-file');
      fileInput.type = 'file';
      fileInput.disabled = replacingCardBusy;
      if (!detectPlatform(globalThis).isIOS) {
        fileInput.accept =
          '.png,.json,.yaml,.yml,.charx,.byaf,image/png,application/json,application/yaml,text/yaml';
      }
      fileInput.addEventListener('change', async () => {
        const picked = fileInput.files?.[0];
        fileInput.value = '';
        if (!picked || replacingCardBusy) return;
        replacingCardBusy = true;
        renderBodyPreservingScroll();
        try {
          charAutoSaver.cancel();
          await worldAutoSaver.flush();
          await openCardUpdateDiffModal({
            file: picked,
            getContext,
            avatar: profile.avatar,
            doc,
            toastMessage,
            onCompleted: evt => {
              replaceCardPanelOpen = false;
              loadedBookData = null;
              loadedBookName = '';
              const nextSyncedBook = String(
                evt?.result?.syncedWorldBook || evt?.result?.worldBookName || '',
              ).trim();
              if (nextSyncedBook) {
                selectedWorldBook = nextSyncedBook;
              }
              onCharacterChanged?.();
              if (isOpen) renderBodyPreservingScroll();
            },
          });
        } catch (err) {
          toastMessage(err?.message || '解析角色卡文件失败，请确认文件未损坏', 'error');
        } finally {
          replacingCardBusy = false;
          if (isOpen) renderBodyPreservingScroll();
        }
      });
      fileLabel.append(
        createIconNode(doc, 'upload', 'stm-row-icon'),
        el('span', '', replacingCardBusy ? '解析中…' : '选择新卡对比更新'),
        fileInput,
      );

      const urlReplaceBtn = el('button', 'stm-cw-secondary-btn stm-cw-replace-url-btn', '从 URL 替换');
      urlReplaceBtn.type = 'button';
      urlReplaceBtn.disabled = replacingCardBusy;
      urlReplaceBtn.title = '调用酒馆原版替换弹窗，通过在线链接替换角色卡';
      urlReplaceBtn.addEventListener('click', async () => {
        await flushAllPendingSaves();
        replaceCardPanelOpen = false;
        close();
        triggerHostCharacterReplace(doc);
      });

      rpActions.append(fileLabel, urlReplaceBtn);
      replaceCardPanel.append(rpActions);
    }

    if (replaceCardPanel) {
      metaCol.append(heroTopBlock, exportRow, replaceCardPanel);
    } else {
      metaCol.append(heroTopBlock, exportRow);
    }

    const embeddedPersona = detectEmbeddedCharacterPersona(ctx, { doc });
    if (embeddedPersona.hasEmbedded && !embeddedPersona.alreadyBound && embeddedPersona.persona) {
      const personaAlert = el('div', 'stm-cw-alert is-inactive-book stm-cw-embedded-persona-alert');
      const alertText = el('div', 'stm-cw-alert-text');
      const hasEmbeddedAvatar = Boolean(embeddedPersona.persona.avatarDataUrl);
      const hintCopy = embeddedPersona.matchedExistingAvatarId
        ? `此角色卡附带 User 人设「${embeddedPersona.persona.name}」（本机已有同名同内容人设，可直接一键绑定）`
        : `此角色卡附带 User 人设「${embeddedPersona.persona.name}」${hasEmbeddedAvatar ? '（含头像）' : ''}，可一键导入本机并绑定到当前角色`;
      if (hasEmbeddedAvatar) {
        const thumb = el('img', 'stm-cw-embedded-persona-thumb');
        thumb.src = embeddedPersona.persona.avatarDataUrl;
        thumb.alt = embeddedPersona.persona.name;
        alertText.append(thumb);
      } else {
        alertText.append(createIconNode(doc, 'user', 'stm-row-icon'));
      }
      alertText.append(el('span', '', hintCopy));
      const importPersonaBtn = el(
        'button',
        'stm-cw-alert-btn stm-cw-import-persona-btn',
        importingEmbeddedPersona
          ? '处理中…'
          : embeddedPersona.matchedExistingAvatarId
            ? '一键绑定此卡'
            : '一键导入并绑定',
      );
      importPersonaBtn.type = 'button';
      importPersonaBtn.disabled = importingEmbeddedPersona;
      importPersonaBtn.addEventListener('click', async () => {
        if (importingEmbeddedPersona) return;
        importingEmbeddedPersona = true;
        renderBodyPreservingScroll();
        try {
          const res = await importAndBindEmbeddedPersona({ getContext, doc });
          if (res?.ok) {
            toastMessage(
              res.reused
                ? `已将本机现有 User 人设「${res.name}」绑定并切换到当前角色`
                : `已导入 User 人设「${res.name}」${res.includedAvatar ? '（含头像）' : ''}并绑定到当前角色`,
              'success',
            );
          }
        } catch (err) {
          toastMessage(err?.message || '导入附带 User 人设失败', 'error');
        } finally {
          importingEmbeddedPersona = false;
          if (isOpen) renderBodyPreservingScroll();
        }
      });
      personaAlert.append(alertText, importPersonaBtn);
      metaCol.append(personaAlert);
    }

    metaCol.append(inlineBinds);
    hero.append(portraitStage, metaCol);
    container.append(hero);

    // 4. 去框化折页清单（从「开场白」开始统一用极细分割线排列，默认全部收起，零方框堆叠压迫感）
    const sheetList = el('div', 'stm-cw-sheet-list');

    // 4.1 第 1 项：开场白（默认收起）
    const greetItem = el(
      'div',
      `stm-cw-sheet-item stm-cw-greetings-item${greetingSectionOpen ? ' is-open' : ''}`,
    );
    const greetHeadBtn = el('button', 'stm-cw-greet-fold-head');
    greetHeadBtn.type = 'button';
    greetHeadBtn.setAttribute('aria-expanded', String(greetingSectionOpen));

    const greetLeft = el('span', 'stm-cw-field-title', '开场白');
    const greetRight = el('span', 'stm-cw-field-meta');
    greetRight.append(
      el('span', 'stm-cw-char-count has-text', `共 ${profile.greetings.length} 条`),
      createIconNode(doc, 'chevron', 'stm-cw-chevron'),
    );
    greetHeadBtn.append(greetLeft, greetRight);
    greetHeadBtn.addEventListener('click', () => {
      greetingSectionOpen = !greetingSectionOpen;
      confirmDeleteGreeting = false;
      renderBodyPreservingScroll();
    });
    greetItem.append(greetHeadBtn);

    if (greetingSectionOpen) {
      const greetBody = el('div', 'stm-cw-field-body stm-cw-greetings-body');
      const pillRowWrap = el('div', 'stm-cw-greeting-bar');
      const pillBar = el('div', 'stm-cw-greeting-pills');
      for (const g of profile.greetings) {
        const isSelected = g.index === selectedGreetingIndex;
        const isLiveFloor1 = profile.canReplaceFirstFloor && profile.activeFirstFloorIndex === g.index;
        const pill = el(
          'button',
          `stm-cw-greeting-pill${isSelected ? ' is-active' : ''}${isLiveFloor1 ? ' is-live-floor' : ''}`,
        );
        pill.type = 'button';
        if (isLiveFloor1) {
          const liveDot = el('span', 'stm-wi-dot is-keyword');
          liveDot.title = '当前聊天第1楼正在展示此开场白';
          pill.append(liveDot);
        }
        pill.append(el('span', '', g.index === 0 ? '#1 主开场白' : `#${g.index + 1}`));
        pill.addEventListener('click', () => {
          if (selectedGreetingIndex === g.index) return;
          selectedGreetingIndex = g.index;
          confirmDeleteGreeting = false;
          renderBodyPreservingScroll();
        });
        pillBar.append(pill);
      }

      const greetFrBtn = el(
        'button',
        `stm-cw-mini-btn stm-cw-greeting-fr-btn${greetingsFindReplacePanel.isOpen() ? ' is-active' : ''}`,
      );
      greetFrBtn.type = 'button';
      greetFrBtn.title = '在主开场白与全部备用开场白中查找并批量替换';
      greetFrBtn.setAttribute('aria-expanded', String(greetingsFindReplacePanel.isOpen()));
      greetFrBtn.append(
        createIconNode(doc, 'repeat', 'stm-inline-svg'),
        el('span', '', '查找替换'),
      );

      const addGreetBtn = el('button', 'stm-cw-mini-btn is-accent');
      addGreetBtn.type = 'button';
      addGreetBtn.append(createIconNode(doc, 'plus', 'stm-inline-svg'), el('span', '', '新增备用'));
      addGreetBtn.addEventListener('click', async () => {
        await flushAllPendingSaves();
        const freshProfile = readMergedCharProfile(getContext?.());
        const { patch, newGreetingIndex } = buildAddAlternateGreetingPatch(freshProfile, '');
        try {
          await saveCharacterProfilePatch(patch, { getContext, chid: freshProfile.chid });
          selectedGreetingIndex = newGreetingIndex;
          greetingSectionOpen = true;
          editingGreeting = true;
          confirmDeleteGreeting = false;
          setSaveBadge('ok', `已新增 #${newGreetingIndex + 1} 备用开场白`);
          renderBodyPreservingScroll();
        } catch (err) {
          toastMessage(err?.message || '新增备用开场白失败', 'error');
        }
      });

      const greetBarActions = el('div', 'stm-cw-greeting-bar-actions');
      greetBarActions.append(greetFrBtn, addGreetBtn);
      pillRowWrap.append(pillBar, greetBarActions);
      greetBody.append(pillRowWrap);

      const greetingFindReplaceSlot = el('div', 'stm-fr-slot stm-cw-greeting-fr-slot');
      liveRefs.greetingFindReplaceSlotEl = greetingFindReplaceSlot;
      liveRefs.greetingFindReplaceBtnEl = greetFrBtn;
      greetFrBtn.addEventListener('click', () => {
        const nextOpen = greetingsFindReplacePanel.toggle();
        greetFrBtn.classList.toggle('is-active', nextOpen);
        greetFrBtn.setAttribute('aria-expanded', String(nextOpen));
        greetingsFindReplacePanel.mountInto(greetingFindReplaceSlot, { focusFind: nextOpen });
      });
      greetingsFindReplacePanel.mountInto(greetingFindReplaceSlot);
      greetBody.append(greetingFindReplaceSlot);

      const curGreeting = profile.greetings[selectedGreetingIndex] || profile.greetings[0];

      if (editingGreeting) {
        const greetEditorKey = `greeting:${curGreeting.index}`;
        const greetTall = expandedEditorIds.has(greetEditorKey);
        const greetTextarea = el(
          'textarea',
          `stm-cw-textarea stm-cw-greeting-editor is-long-field${greetTall ? ' is-tall' : ''}`,
        );
        greetTextarea.rows = 10;
        greetTextarea.placeholder = `在此编写 ${curGreeting.label} 正文（自动保存至角色卡）…`;
        greetTextarea.value = curGreeting.content;
        greetTextarea.addEventListener('input', () => {
          const latest = readMergedCharProfile(getContext?.());
          const patch = buildGreetingEditPatch(latest, curGreeting.index, greetTextarea.value);
          queueCharacterDraftPatch(latest, patch);
        });
        const greetToolsRow = el('div', 'stm-cw-editor-head-row');
        greetToolsRow.append(el('span', 'stm-cw-sublabel', `${curGreeting.label} · ${countUnicodeChars(curGreeting.content)} 字`));
        const greetExpandBtn = el(
          'button',
          `stm-cw-expand-editor-btn${greetTall ? ' is-active' : ''}`,
          greetTall ? '还原高度' : '展开大框',
        );
        greetExpandBtn.type = 'button';
        greetExpandBtn.addEventListener('click', () => {
          const nextTall = !expandedEditorIds.has(greetEditorKey);
          if (nextTall) expandedEditorIds.add(greetEditorKey);
          else expandedEditorIds.delete(greetEditorKey);
          greetTextarea.classList.toggle('is-tall', nextTall);
          greetExpandBtn.classList.toggle('is-active', nextTall);
          greetExpandBtn.textContent = nextTall ? '还原高度' : '展开大框';
        });
        greetToolsRow.append(greetExpandBtn);
        greetBody.append(greetToolsRow, greetTextarea);
      } else {
        const previewBox = el(
          'div',
          `stm-cw-greeting-preview${curGreeting.content.trim() ? '' : ' is-empty'}`,
          curGreeting.content.trim()
            ? curGreeting.content
            : '（该条开场白暂无内容，点击下方「编辑开场白」即可填写）',
        );
        greetBody.append(previewBox);
      }

      const gFoot = el('div', 'stm-cw-greeting-foot');
      const applyFloorBtn = el(
        'button',
        `stm-cw-floor-apply-btn${profile.canReplaceFirstFloor ? ' is-ready' : ' is-disabled'}`,
      );
      applyFloorBtn.type = 'button';
      applyFloorBtn.disabled = !profile.canReplaceFirstFloor;
      if (profile.canReplaceFirstFloor) {
        applyFloorBtn.append(
          createIconNode(doc, 'check', 'stm-row-icon'),
          el('span', '', '在当前聊天启用此开场白'),
        );
        applyFloorBtn.addEventListener('click', async () => {
          await flushAllPendingSaves();
          const res = await applyGreetingToFirstChatFloor(curGreeting.index, { getContext });
          if (res.ok) {
            toastMessage(`已在当前聊天第 1 楼启用「${curGreeting.label}」`, 'success');
            renderBodyPreservingScroll();
          } else {
            toastMessage(res.message || '替换开场白失败', 'warning');
          }
        });
      } else {
        applyFloorBtn.textContent = profile.firstFloorHint || '已进入后续对话（仅开局第1楼可直接替换）';
      }

      const gFootRight = el('div', 'stm-cw-inline-actions');
      const toggleEditBtn = el(
        'button',
        `stm-cw-mini-btn${editingGreeting ? ' is-accent' : ''}`,
      );
      toggleEditBtn.type = 'button';
      toggleEditBtn.append(
        createIconNode(doc, editingGreeting ? 'check' : 'edit', 'stm-inline-svg'),
        el('span', '', editingGreeting ? '完成编辑' : '编辑开场白'),
      );
      toggleEditBtn.addEventListener('click', async () => {
        if (editingGreeting) {
          await flushAllPendingSaves();
          editingGreeting = false;
        } else {
          editingGreeting = true;
        }
        renderBodyPreservingScroll();
      });
      gFootRight.append(toggleEditBtn);

      if (!curGreeting.isPrimary) {
        const delGreetBtn = el(
          'button',
          `stm-cw-mini-btn${confirmDeleteGreeting ? ' is-danger' : ''}`,
        );
        delGreetBtn.type = 'button';
        delGreetBtn.append(
          createIconNode(doc, 'trash', 'stm-inline-svg'),
          el('span', '', confirmDeleteGreeting ? '确认删除此条?' : '删除此备用'),
        );
        delGreetBtn.addEventListener('click', async () => {
          if (!confirmDeleteGreeting) {
            confirmDeleteGreeting = true;
            renderBodyPreservingScroll();
            return;
          }
          await flushAllPendingSaves();
          const latest = readMergedCharProfile(getContext?.());
          const delInfo = buildDeleteAlternateGreetingPatch(latest, curGreeting.index);
          if (!delInfo.ok) return;
          try {
            await saveCharacterProfilePatch(delInfo.patch, { getContext, chid: latest.chid });
            selectedGreetingIndex = delInfo.nextGreetingIndex;
            confirmDeleteGreeting = false;
            setSaveBadge('ok', '已删除备用开场白');
            renderBodyPreservingScroll();
          } catch (err) {
            toastMessage(err?.message || '删除备用开场白失败', 'error');
          }
        });
        gFootRight.append(delGreetBtn);
      }

      gFoot.append(applyFloorBtn, gFootRight);
      greetBody.append(gFoot);
      greetItem.append(greetBody);
    }

    sheetList.append(greetItem);

    // 4.15 第 1.5 项：本角色专属「局部正则与美化」（状态栏 / 对话框气泡，导出角色卡自动随卡打包）
    const scopedRegexItem = buildScopedRegexSheetItem(ctx, profile);
    if (scopedRegexItem) {
      sheetList.append(scopedRegexItem);
    }

    // 4.16 第 1.6 项：本角色 / 当前聊天「快速回复 (QR)」管理（互通酒馆原生 Quick Reply V2）
    const charQrItem = buildCharacterQrSheetItem(ctx, profile);
    if (charQrItem) {
      sheetList.append(charQrItem);
    }

    // 4.2 第 2~7 项：核心设定折叠查看与编辑（自动双写 V1 + V2）
    for (const def of CORE_FIELD_DEFS) {
      const isExpanded = openFieldSections.has(def.id);
      const card = el('div', `stm-cw-sheet-item stm-cw-field-card${isExpanded ? ' is-open' : ''}`);

      let charCount = 0;
      if (def.isDualPrompt) {
        charCount =
          countUnicodeChars(profile.systemPrompt) +
          countUnicodeChars(profile.postHistoryInstructions);
      } else {
        charCount = countUnicodeChars(profile[def.id] || '');
      }

      const headBtn = el('button', 'stm-cw-field-head');
      headBtn.type = 'button';
      headBtn.setAttribute('aria-expanded', String(isExpanded));

      const leftSpan = el('span', 'stm-cw-field-title', def.title);
      const rightMeta = el('span', 'stm-cw-field-meta');
      const countBadge = el(
        'span',
        `stm-cw-char-count${charCount > 0 ? ' has-text' : ''}`,
        def.showLiveCharCount
          ? `共 ${charCount} 字`
          : charCount > 0
            ? `${charCount} 字`
            : '未填写',
      );
      const chevronNode = createIconNode(doc, 'chevron', 'stm-cw-chevron');
      rightMeta.append(countBadge, chevronNode);
      headBtn.append(leftSpan, rightMeta);

      headBtn.addEventListener('click', () => {
        if (openFieldSections.has(def.id)) {
          openFieldSections.delete(def.id);
        } else {
          openFieldSections.add(def.id);
        }
        renderBodyPreservingScroll();
      });
      card.append(headBtn);

      if (isExpanded) {
        const bodyBox = el('div', 'stm-cw-field-body');
        const makeEditorToggle = (editorKey, areaEl) => {
          const isTall = expandedEditorIds.has(editorKey);
          areaEl.classList.toggle('is-tall', isTall);
          const toggleBtn = el(
            'button',
            `stm-cw-expand-editor-btn${isTall ? ' is-active' : ''}`,
            isTall ? '还原高度' : '展开大框',
          );
          toggleBtn.type = 'button';
          toggleBtn.addEventListener('click', () => {
            const nextTall = !expandedEditorIds.has(editorKey);
            if (nextTall) expandedEditorIds.add(editorKey);
            else expandedEditorIds.delete(editorKey);
            areaEl.classList.toggle('is-tall', nextTall);
            toggleBtn.classList.toggle('is-active', nextTall);
            toggleBtn.textContent = nextTall ? '还原高度' : '展开大框';
          });
          return toggleBtn;
        };

        if (def.isDualPrompt) {
          const sysLabel = el('label', 'stm-cw-sublabel', '角色系统提示词');
          const sysArea = el(
            'textarea',
            `stm-cw-textarea${countUnicodeChars(profile.systemPrompt) >= 360 ? ' is-long-field' : ''}`,
          );
          sysArea.rows = 6;
          sysArea.placeholder = '覆盖或补充给当前角色的专属主系统提示词（留空则完全跟随预设）…';
          sysArea.value = profile.systemPrompt;
          const sysHeadRow = el('div', 'stm-cw-editor-head-row');
          sysHeadRow.append(sysLabel, makeEditorToggle('charPrompts:sys', sysArea));

          const postLabel = el(
            'label',
            'stm-cw-sublabel',
            '历史后强调指令',
          );
          const postArea = el(
            'textarea',
            `stm-cw-textarea${countUnicodeChars(profile.postHistoryInstructions) >= 360 ? ' is-long-field' : ''}`,
          );
          postArea.rows = 6;
          postArea.placeholder = '注入在聊天记录末尾的角色专属强调指令（留空则完全跟随预设）…';
          postArea.value = profile.postHistoryInstructions;
          const postHeadRow = el('div', 'stm-cw-editor-head-row');
          postHeadRow.append(postLabel, makeEditorToggle('charPrompts:post', postArea));

          const refreshDualCount = () => {
            const sum = countUnicodeChars(sysArea.value) + countUnicodeChars(postArea.value);
            countBadge.textContent = sum > 0 ? `${sum} 字` : '未填写';
            countBadge.classList.toggle('has-text', sum > 0);
          };

          sysArea.addEventListener('input', () => {
            refreshDualCount();
            queueCharacterDraftPatch(profile, { systemPrompt: sysArea.value });
          });
          postArea.addEventListener('input', () => {
            refreshDualCount();
            queueCharacterDraftPatch(profile, { postHistoryInstructions: postArea.value });
          });

          bodyBox.append(sysHeadRow, sysArea, postHeadRow, postArea);
        } else {
          const initialText = profile[def.id] || '';
          const isLongField = Boolean(def.longDefault) || countUnicodeChars(initialText) >= 360;
          const area = el('textarea', `stm-cw-textarea${isLongField ? ' is-long-field' : ''}`);
          area.rows = def.rows || 6;
          area.placeholder = def.placeholder || '';
          area.value = initialText;
          area.addEventListener('input', () => {
            const len = countUnicodeChars(area.value);
            countBadge.textContent = def.showLiveCharCount
              ? `共 ${len} 字`
              : len > 0
                ? `${len} 字`
                : '未填写';
            countBadge.classList.toggle('has-text', len > 0);
            queueCharacterDraftPatch(profile, { [def.id]: area.value });
          });
          const headRow = el('div', 'stm-cw-editor-head-row is-end');
          headRow.append(makeEditorToggle(`field:${def.id}`, area));
          bodyBox.append(headRow, area);
        }
        card.append(bodyBox);
      }

      sheetList.append(card);
    }

    container.append(sheetList);

    // 4.3 底部安全危险区：删除当前单人角色卡（带二次确认与「是否连带删除聊天记录」勾选项）
    if (profile.kind === 'char' && profile.avatar) {
      const dangerZone = el('div', 'stm-cw-char-danger-zone');
      if (!confirmDeleteCharOpen) {
        const delTriggerBtn = el('button', 'stm-cw-mini-btn is-danger stm-cw-char-delete-btn');
        delTriggerBtn.type = 'button';
        delTriggerBtn.append(
          createIconNode(doc, 'trash', 'stm-inline-svg'),
          el('span', '', '删除此角色卡'),
        );
        delTriggerBtn.addEventListener('click', () => {
          confirmDeleteCharOpen = true;
          deleteCharWithChats = false;
          deleteCharWithWorld = false;
          renderBodyPreservingScroll();
        });
        dangerZone.append(delTriggerBtn);
      } else {
        const delBox = el('div', 'stm-cw-char-delete-confirm');
        delBox.append(
          el('strong', 'stm-cw-char-delete-title', `确认删除角色卡「${profile.name}」？`),
          el(
            'div',
            'stm-cw-muted-note',
            '删除后角色卡文件将从酒馆中移除且不可撤销。默认保留历史聊天存档，如需一并清理请勾选下方选项：',
          ),
        );

        const chatCheckLabel = el('label', 'stm-cw-char-delete-check');
        const chatCheckInput = el('input', 'stm-cw-char-delete-checkbox');
        chatCheckInput.type = 'checkbox';
        chatCheckInput.checked = deleteCharWithChats;
        chatCheckInput.disabled = deletingCharBusy;
        chatCheckInput.addEventListener('change', () => {
          deleteCharWithChats = Boolean(chatCheckInput.checked);
        });
        chatCheckLabel.append(chatCheckInput, el('span', '', '同时删除该角色全部聊天记录'));
        delBox.append(chatCheckLabel);

        const worldDiag = inspectExclusiveCharacterWorldBooks(
          ctx,
          [{ kind: 'char', avatar: profile.avatar }],
          { doc },
        );
        if (worldDiag.exclusiveBooks.length > 0) {
          const wName = worldDiag.exclusiveBooks[0];
          const worldCheckLabel = el('label', 'stm-cw-char-delete-check');
          const worldCheckInput = el('input', 'stm-cw-char-delete-checkbox');
          worldCheckInput.type = 'checkbox';
          worldCheckInput.checked = deleteCharWithWorld;
          worldCheckInput.disabled = deletingCharBusy;
          worldCheckInput.addEventListener('change', () => {
            deleteCharWithWorld = Boolean(worldCheckInput.checked);
          });
          worldCheckLabel.append(
            worldCheckInput,
            el('span', '', `同时删除专属主世界书《${wName}》（仅此卡绑定）`),
          );
          delBox.append(worldCheckLabel);
        } else if (worldDiag.sharedBooks.length > 0) {
          delBox.append(
            el(
              'div',
              'stm-cw-muted-note',
              `注：主世界书《${worldDiag.sharedBooks[0]}》仍被其他角色或全局使用，本次保留不删。`,
            ),
          );
        }

        const delActions = el('div', 'stm-cw-inline-actions');
        const confirmBtn = el(
          'button',
          'stm-cw-mini-btn is-danger stm-cw-char-delete-confirm-btn',
          deletingCharBusy ? '正在删除…' : '确认删除角色卡',
        );
        confirmBtn.type = 'button';
        confirmBtn.disabled = deletingCharBusy;
        confirmBtn.addEventListener('click', async () => {
          if (deletingCharBusy) return;
          deletingCharBusy = true;
          renderBodyPreservingScroll();
          try {
            await flushAllPendingSaves();
            const delChats = deleteCharWithChats;
            const delWorld = deleteCharWithWorld;
            const charName = profile.name;
            const delRes = await deleteLibraryCharacterCard(
              ctx,
              {
                kind: 'char',
                avatar: profile.avatar,
                name: profile.name,
                chid: profile.chid,
              },
              { deleteChats: delChats, deleteWorld: delWorld, doc, store },
            );
            confirmDeleteCharOpen = false;
            deleteCharWithChats = false;
            deleteCharWithWorld = false;
            deletingCharBusy = false;
            close();
            const worldNote =
              Array.isArray(delRes?.deletedWorlds) && delRes.deletedWorlds.length > 0
                ? `及专属世界书「${delRes.deletedWorlds[0]}」`
                : '';
            toastMessage(
              delChats
                ? `已删除角色卡「${charName}」、聊天存档${worldNote}`
                : worldNote
                  ? `已删除角色卡「${charName}」${worldNote}（已保留历史存档）`
                  : `已删除角色卡「${charName}」（已保留历史存档）`,
              'info',
            );
          } catch (err) {
            deletingCharBusy = false;
            toastMessage(err?.message || '删除角色卡失败，请稍后重试', 'error');
            renderBodyPreservingScroll();
          }
        });

        const cancelBtn = el('button', 'stm-cw-mini-btn', '取消');
        cancelBtn.type = 'button';
        cancelBtn.disabled = deletingCharBusy;
        cancelBtn.addEventListener('click', () => {
          confirmDeleteCharOpen = false;
          deleteCharWithChats = false;
          deleteCharWithWorld = false;
          renderBodyPreservingScroll();
        });

        delActions.append(confirmBtn, cancelBtn);
        delBox.append(delActions);
        dangerZone.append(delBox);
      }
      container.append(dangerZone);
    }
  }

  function resetScopedRegexUiState({ keepSectionOpen = false } = {}) {
    if (!keepSectionOpen) {
      scopedRegexSectionOpen = false;
      qrSectionOpen = false;
    }
    editingRegexId = '';
    regexEditorDraft = null;
    confirmDeleteRegexId = '';
    globalRegexPickerOpen = false;
    globalRegexQuery = '';
    scopedRegexQuery = '';
    selectedGlobalRegexIds.clear();
    qrPickerOpen = false;
    qrPickerQuery = '';
    qrCreateOpen = false;
    qrCreateNameDraft = '';
    expandedQrSetKeys.clear();
    editingQrTargetKey = '';
    qrItemEditorDraft = null;
    confirmDeleteQrKey = '';
  }

  function buildScopedRegexSheetItem(ctx, profile) {
    const doc = globalThis.document;
    const state = readCharacterScopedRegexState(ctx, {
      chid: profile?.chid,
      avatar: profile?.avatar,
    });
    if (!state.supported) return null;

    const runScopedRegexOp = async fn => {
      if (scopedRegexBusy) return;
      scopedRegexBusy = true;
      scopedRegexReloading = true;
      try {
        await flushAllPendingSaves();
        return await fn();
      } finally {
        scopedRegexBusy = false;
        setTimeout(() => {
          scopedRegexReloading = false;
        }, 120);
        if (isOpen) renderBodyPreservingScroll();
      }
    };

    const itemEl = el(
      'div',
      `stm-cw-sheet-item stm-cw-regex-item${scopedRegexSectionOpen ? ' is-open' : ''}`,
    );

    const headBtn = el('button', 'stm-cw-regex-fold-head');
    headBtn.type = 'button';
    headBtn.setAttribute('aria-expanded', String(scopedRegexSectionOpen));

    const leftSpan = el('span', 'stm-cw-field-title', '局部正则与美化');
    const rightMeta = el('span', 'stm-cw-field-meta');
    const summaryText =
      state.totalCount === 0
        ? '未绑定'
        : !state.allowed
          ? `未启用 · ${state.totalCount} 条`
          : `已启 ${state.enabledCount}/${state.totalCount}`;
    const summaryClass =
      state.totalCount === 0
        ? 'stm-cw-char-count'
        : !state.allowed
          ? 'stm-cw-char-count is-warn'
          : 'stm-cw-char-count has-text';
    rightMeta.append(
      el('span', summaryClass, summaryText),
      createIconNode(doc, 'chevron', 'stm-cw-chevron'),
    );
    headBtn.append(leftSpan, rightMeta);
    headBtn.addEventListener('click', () => {
      scopedRegexSectionOpen = !scopedRegexSectionOpen;
      confirmDeleteRegexId = '';
      renderBodyPreservingScroll();
    });
    itemEl.append(headBtn);

    if (!scopedRegexSectionOpen) {
      return itemEl;
    }

    const bodyBox = el('div', 'stm-cw-field-body stm-cw-regex-body');

    // 顶部控制条：本卡局部正则总开关 + 导入 JSON / 从全局绑定 / 新建
    const topBar = el('div', 'stm-cw-regex-topbar');
    const allowLabel = el('label', 'stm-cw-regex-allow-toggle');
    allowLabel.title = '对应酒馆原生「允许局部正则」开关；开启后仅对当前角色生效，切卡自动隔离';
    const allowSwitch = el('span', 'stm-switch');
    const allowInput = el('input', 'stm-switch-input stm-cw-regex-allow-input');
    allowInput.type = 'checkbox';
    allowInput.checked = Boolean(state.allowed);
    allowInput.disabled = scopedRegexBusy;
    allowInput.addEventListener('change', () => {
      const nextAllowed = allowInput.checked;
      void runScopedRegexOp(async () => {
        await setCharacterScopedRegexAllowed(nextAllowed, {
          getContext,
          chid: state.chid,
          avatar: state.avatar,
          doc,
        });
        toastMessage(
          nextAllowed
            ? `已启用「${state.charName}」局部正则`
            : `已暂停「${state.charName}」局部正则`,
          nextAllowed ? 'success' : 'info',
        );
      });
    });
    allowSwitch.append(allowInput, el('span', 'stm-switch-track'));
    allowLabel.append(allowSwitch, el('span', 'stm-cw-regex-allow-text', '允许本卡局部正则'));

    const actionsWrap = el('div', 'stm-cw-regex-top-actions');

    const fileInput = el('input', 'stm-cw-regex-file-input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.multiple = true;
    fileInput.hidden = true;
    fileInput.addEventListener('change', async () => {
      const files = Array.from(fileInput.files || []);
      fileInput.value = '';
      if (files.length === 0) return;
      await runScopedRegexOp(async () => {
        let totalAdded = 0;
        let totalSkipped = 0;
        let autoEnabledAny = false;
        const errors = [];
        for (const f of files) {
          try {
            const text = await f.text();
            const res = await importScopedRegexScriptsToCharacter(text, {
              getContext,
              chid: state.chid,
              avatar: state.avatar,
              doc,
              autoAllow: true,
              reloadChat: false,
            });
            totalAdded += res.added.length;
            totalSkipped += res.skippedCount;
            if (res.autoEnabled) autoEnabledAny = true;
          } catch (err) {
            errors.push(`${f.name}: ${err?.message || '导入失败'}`);
          }
        }
        if (totalAdded > 0) {
          const fresh = readCharacterScopedRegexState(getContext?.(), {
            chid: state.chid,
            avatar: state.avatar,
          });
          await setCharacterScopedRegexAllowed(fresh.allowed || true, {
            getContext,
            chid: state.chid,
            avatar: state.avatar,
            doc,
            reloadChat: true,
          });
          setSaveBadge('ok', `已导入 ${totalAdded} 条局部正则`);
          toastMessage(
            `已为「${state.charName}」导入 ${totalAdded} 条局部正则${autoEnabledAny ? '（已自动开启局部正则开关）' : ''}${totalSkipped > 0 ? `，跳过 ${totalSkipped} 条重复` : ''}`,
            'success',
          );
        } else if (totalSkipped > 0 && errors.length === 0) {
          toastMessage(`文件中的 ${totalSkipped} 条正则已存在于本卡中`, 'info');
        }
        if (errors.length > 0) {
          toastMessage(errors[0], 'error');
        }
      });
    });

    const importBtn = el('button', 'stm-cw-mini-btn is-accent stm-cw-regex-import-btn');
    importBtn.type = 'button';
    importBtn.disabled = scopedRegexBusy;
    importBtn.title = '导入本地酒馆正则 .json 文件（如状态栏美化、角色对话框气泡），仅绑定给当前角色';
    importBtn.append(createIconNode(doc, 'download', 'stm-inline-svg'), el('span', '', '导入 JSON'));
    importBtn.addEventListener('click', () => {
      if (!scopedRegexBusy) fileInput.click();
    });

    const globalScripts = readGlobalRegexScripts(ctx);
    const adoptToggleBtn = el(
      'button',
      `stm-cw-mini-btn stm-cw-regex-adopt-toggle${globalRegexPickerOpen ? ' is-active' : ''}`,
      globalScripts.length > 0 ? `从全局绑定 (${globalScripts.length})` : '从全局绑定',
    );
    adoptToggleBtn.type = 'button';
    adoptToggleBtn.disabled = scopedRegexBusy;
    adoptToggleBtn.title = '从酒馆全局正则里挑选状态栏或美化复制到本卡，支持顺手关闭全局原条防串台';
    adoptToggleBtn.addEventListener('click', () => {
      globalRegexPickerOpen = !globalRegexPickerOpen;
      if (!globalRegexPickerOpen) {
        selectedGlobalRegexIds.clear();
        globalRegexQuery = '';
      }
      renderBodyPreservingScroll();
    });

    const newBtn = el('button', 'stm-cw-mini-btn stm-cw-regex-new-btn');
    newBtn.type = 'button';
    newBtn.disabled = scopedRegexBusy;
    newBtn.append(createIconNode(doc, 'plus', 'stm-inline-svg'), el('span', '', '新建'));
    newBtn.addEventListener('click', () => {
      const freshEntry = normalizeRegexScriptEntry(
        {
          scriptName: '新局部正则',
          findRegex: '',
          replaceString: '',
          placement: [2],
          markdownOnly: true,
          promptOnly: false,
          runOnEdit: true,
          disabled: false,
        },
        { usedIds: new Set(state.scripts.map(s => s.id)) },
      );
      editingRegexId = freshEntry.id;
      regexEditorDraft = { ...freshEntry, __isNew: true };
      globalRegexPickerOpen = false;
      confirmDeleteRegexId = '';
      renderBodyPreservingScroll();
    });

    actionsWrap.append(importBtn, fileInput, adoptToggleBtn, newBtn);
    topBar.append(allowLabel, actionsWrap);
    bodyBox.append(topBar);

    if (state.totalCount > 0 && !state.allowed) {
      const warnBanner = el('div', 'stm-cw-regex-warn-banner');
      warnBanner.append(
        el(
          'span',
          'stm-cw-regex-warn-text',
          '当前已关闭本卡「允许局部正则」总开关，下方条目即使开启也暂不生效。',
        ),
      );
      const quickAllowBtn = el('button', 'stm-cw-mini-btn is-accent stm-cw-regex-warn-enable-btn', '立即开启');
      quickAllowBtn.type = 'button';
      quickAllowBtn.disabled = scopedRegexBusy;
      quickAllowBtn.addEventListener('click', () => {
        void runScopedRegexOp(async () => {
          await setCharacterScopedRegexAllowed(true, {
            getContext,
            chid: state.chid,
            avatar: state.avatar,
            doc,
          });
          toastMessage(`已启用「${state.charName}」局部正则`, 'success');
        });
      });
      warnBanner.append(quickAllowBtn);
      bodyBox.append(warnBanner);
    }

    // 按需展开：从全局正则挑选复制到本卡
    if (globalRegexPickerOpen) {
      const pickerBox = el('div', 'stm-cw-regex-picker');
      const pHead = el('div', 'stm-cw-regex-picker-head');
      pHead.append(
        el('strong', 'stm-cw-regex-picker-title', `从全局正则复制到「${state.charName}」`),
      );
      const closePickerBtn = el('button', 'stm-ghost-link', '收起');
      closePickerBtn.type = 'button';
      closePickerBtn.addEventListener('click', () => {
        globalRegexPickerOpen = false;
        selectedGlobalRegexIds.clear();
        renderBodyPreservingScroll();
      });
      pHead.append(closePickerBtn);
      pickerBox.append(pHead);

      if (globalScripts.length === 0) {
        pickerBox.append(
          el('div', 'stm-cw-empty-inline', '当前酒馆全局正则列表为空，可直接点上方「导入 JSON」载入文件。'),
        );
      } else {
        const qInput = el('input', 'stm-cw-input stm-cw-regex-picker-search');
        qInput.type = 'text';
        qInput.placeholder = '搜索全局正则名称（如：状态栏 / 气泡 / 美化）…';
        qInput.value = globalRegexQuery;

        const listBox = el('div', 'stm-cw-regex-picker-list');
        const submitBtn = el('button', 'stm-cw-primary-btn stm-cw-regex-adopt-submit', '');
        submitBtn.type = 'button';

        const updateSubmitLabel = () => {
          const n = selectedGlobalRegexIds.size;
          submitBtn.textContent = n > 0 ? `绑定已选 (${n})` : '请先勾选条目';
          submitBtn.disabled = n === 0 || scopedRegexBusy;
        };

        const renderPickerList = () => {
          listBox.replaceChildren();
          const q = String(globalRegexQuery || '').trim().toLowerCase();
          const filtered = globalScripts.filter(
            gs =>
              !q ||
              gs.scriptName.toLowerCase().includes(q) ||
              gs.findRegex.toLowerCase().includes(q),
          );
          if (filtered.length === 0) {
            listBox.append(el('div', 'stm-cw-empty-inline', `未找到包含「${globalRegexQuery}」的全局正则`));
          } else {
            for (const gs of filtered) {
              const row = el(
                'label',
                `stm-cw-regex-pick-row${selectedGlobalRegexIds.has(gs.id) ? ' is-selected' : ''}`,
              );
              const cb = el('input', 'stm-cw-regex-pick-check');
              cb.type = 'checkbox';
              cb.checked = selectedGlobalRegexIds.has(gs.id);
              cb.addEventListener('change', () => {
                if (cb.checked) selectedGlobalRegexIds.add(gs.id);
                else selectedGlobalRegexIds.delete(gs.id);
                row.classList.toggle('is-selected', cb.checked);
                updateSubmitLabel();
              });
              const meta = summarizeRegexScriptScope(gs);
              const info = el('span', 'stm-cw-regex-pick-info');
              info.append(
                el('span', 'stm-cw-regex-pick-name', gs.scriptName),
                el(
                  'span',
                  'stm-cw-regex-pick-sub',
                  `${meta.modeLabel} · ${meta.placementLabels.join('/')} · ${gs.disabled ? '全局已关' : '全局开启中'}`,
                ),
              );
              row.append(cb, info);
              listBox.append(row);
            }
          }
          updateSubmitLabel();
        };

        qInput.addEventListener('input', () => {
          globalRegexQuery = qInput.value;
          renderPickerList();
        });

        const pFoot = el('div', 'stm-cw-regex-picker-foot');
        const disableGlobLabel = el('label', 'stm-cw-regex-disable-glob');
        const disableGlobCb = el('input', '');
        disableGlobCb.type = 'checkbox';
        disableGlobCb.checked = adoptDisableGlobal;
        disableGlobCb.addEventListener('change', () => {
          adoptDisableGlobal = disableGlobCb.checked;
        });
        disableGlobLabel.append(
          disableGlobCb,
          el('span', '', '绑定后顺手关闭全局原条目（防串台到其他角色）'),
        );

        submitBtn.addEventListener('click', () => {
          const ids = Array.from(selectedGlobalRegexIds);
          if (ids.length === 0) return;
          void runScopedRegexOp(async () => {
            const res = await adoptGlobalRegexScriptsToCharacter(ids, {
              getContext,
              chid: state.chid,
              avatar: state.avatar,
              disableInGlobal: adoptDisableGlobal,
              doc,
              autoAllow: true,
              reloadChat: true,
            });
            selectedGlobalRegexIds.clear();
            globalRegexPickerOpen = false;
            const addedN = res.added.length;
            const offN = res.disabledGlobalCount;
            if (addedN > 0) {
              setSaveBadge('ok', `已绑定 ${addedN} 条局部正则`);
              toastMessage(
                `已绑定 ${addedN} 条正则到「${state.charName}」${offN > 0 ? `，并自动关闭全局原条目 (${offN})` : ''}`,
                'success',
              );
            } else if (offN > 0) {
              toastMessage(`本卡已有相同正则，已顺手关闭全局重复项 (${offN})`, 'info');
            } else {
              toastMessage('所选正则已存在于本卡局部正则中', 'info');
            }
          });
        });

        pFoot.append(disableGlobLabel, submitBtn);
        pickerBox.append(qInput, listBox, pFoot);
        renderPickerList();
      }
      bodyBox.append(pickerBox);
    }

    // 渲染内联编辑器构造器（复用于「新建」与「编辑已有」）
    const buildRegexEditorPanel = (draft, { isNew = false } = {}) => {
      const edBox = el('div', 'stm-cw-regex-editor');

      const nameRow = el('div', 'stm-cw-regex-ed-field');
      nameRow.append(el('label', 'stm-cw-sublabel', '正则名称'));
      const nameInput = el('input', 'stm-cw-input stm-cw-regex-ed-name');
      nameInput.type = 'text';
      nameInput.placeholder = '例如：角色对话框气泡 / 状态栏美化';
      nameInput.value = draft.scriptName || '';
      nameInput.addEventListener('input', () => {
        draft.scriptName = nameInput.value;
      });
      nameRow.append(nameInput);

      const findRow = el('div', 'stm-cw-regex-ed-field');
      findRow.append(el('label', 'stm-cw-sublabel', '查找正则 (Find Regex)'));
      const findInput = el('input', 'stm-cw-input stm-cw-mono-input stm-cw-regex-ed-find');
      findInput.type = 'text';
      findInput.placeholder = '例如：/<message>([\\s\\S]*?)<\\/message>/g';
      findInput.value = draft.findRegex || '';
      findInput.addEventListener('input', () => {
        draft.findRegex = findInput.value;
      });
      findRow.append(findInput);

      const repRow = el('div', 'stm-cw-regex-ed-field');
      const repHead = el('div', 'stm-cw-editor-head-row');
      repHead.append(el('label', 'stm-cw-sublabel', '替换为 (Replace With · 支持 HTML / CSS)'));
      const fsBtn = el('button', 'stm-cw-expand-editor-btn', '全屏编辑');
      fsBtn.type = 'button';
      const repArea = el('textarea', 'stm-cw-textarea stm-cw-mono-input stm-cw-regex-ed-replace');
      repArea.rows = 6;
      repArea.placeholder = '输入替换后的文本或 HTML/CSS 片段（可用 $1 引用捕获组）…';
      repArea.value = draft.replaceString || '';
      repArea.addEventListener('input', () => {
        draft.replaceString = repArea.value;
      });
      fsBtn.addEventListener('click', () => {
        openFullscreenTextEditor({
          doc,
          title: `编辑替换内容 · ${draft.scriptName || '局部正则'}`,
          subtitle: '支持 HTML / CSS 模板，$1 引用捕获组',
          value: draft.replaceString || '',
          onCommit: nextText => {
            draft.replaceString = nextText;
            repArea.value = nextText;
          },
        });
      });
      repHead.append(fsBtn);
      repRow.append(repHead, repArea);

      // 作用目标多选药丸
      const placeRow = el('div', 'stm-cw-regex-ed-field');
      placeRow.append(el('label', 'stm-cw-sublabel', '作用位置'));
      const placePills = el('div', 'stm-cw-regex-chip-group');
      for (const opt of REGEX_PLACEMENT_OPTIONS) {
        const active = Array.isArray(draft.placement) && draft.placement.includes(opt.value);
        const pBtn = el('button', `stm-cw-filter-pill${active ? ' is-active' : ''}`, opt.label);
        pBtn.type = 'button';
        pBtn.addEventListener('click', () => {
          const cur = Array.isArray(draft.placement) ? [...draft.placement] : [2];
          const idx = cur.indexOf(opt.value);
          if (idx >= 0) {
            if (cur.length > 1) cur.splice(idx, 1);
          } else {
            cur.push(opt.value);
          }
          draft.placement = cur;
          pBtn.classList.toggle('is-active', cur.includes(opt.value));
        });
        placePills.append(pBtn);
      }
      placeRow.append(placePills);

      // 生效范围布尔药丸
      const flagRow = el('div', 'stm-cw-regex-ed-field');
      flagRow.append(el('label', 'stm-cw-sublabel', '生效范围'));
      const flagPills = el('div', 'stm-cw-regex-chip-group');
      const flagDefs = [
        ['markdownOnly', '仅影响显示（不改发给AI）'],
        ['promptOnly', '仅影响发给AI（不改显示）'],
        ['runOnEdit', '编辑消息时也生效'],
      ];
      for (const [key, label] of flagDefs) {
        const fBtn = el('button', `stm-cw-filter-pill${draft[key] ? ' is-active' : ''}`, label);
        fBtn.type = 'button';
        fBtn.addEventListener('click', () => {
          draft[key] = !draft[key];
          fBtn.classList.toggle('is-active', Boolean(draft[key]));
        });
        flagPills.append(fBtn);
      }
      flagRow.append(flagPills);

      const edFoot = el('div', 'stm-cw-regex-ed-foot');
      const saveBtn = el('button', 'stm-cw-primary-btn stm-cw-regex-ed-save', '保存并刷新预览');
      saveBtn.type = 'button';
      saveBtn.disabled = scopedRegexBusy;
      saveBtn.addEventListener('click', () => {
        const cleanName = String(draft.scriptName || '').trim();
        if (!cleanName) {
          toastMessage('请先填写正则名称', 'warning');
          return;
        }
        const { __isNew, ...cleanDraft } = draft;
        void runScopedRegexOp(async () => {
          const fresh = readCharacterScopedRegexState(getContext?.(), {
            chid: state.chid,
            avatar: state.avatar,
          });
          const nextList = isNew
            ? [...fresh.scripts, normalizeRegexScriptEntry(cleanDraft)]
            : fresh.scripts.map(s =>
                s.id === cleanDraft.id ? normalizeRegexScriptEntry(cleanDraft) : s,
              );
          await saveCharacterScopedRegexScripts(nextList, {
            getContext,
            chid: state.chid,
            avatar: state.avatar,
            doc,
            ensureAllowed: isNew,
            reloadChat: true,
          });
          editingRegexId = '';
          regexEditorDraft = null;
          setSaveBadge('ok', `已保存局部正则：${cleanName}`);
          toastMessage(`已保存「${cleanName}」并刷新对话预览`, 'success');
        });
      });

      const cancelBtn = el('button', 'stm-cw-mini-btn', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        editingRegexId = '';
        regexEditorDraft = null;
        renderBodyPreservingScroll();
      });

      edFoot.append(saveBtn, cancelBtn);
      edBox.append(nameRow, findRow, repRow, placeRow, flagRow, edFoot);
      return edBox;
    };

    if (regexEditorDraft?.__isNew) {
      bodyBox.append(buildRegexEditorPanel(regexEditorDraft, { isNew: true }));
    }

    const listWrap = el('div', `stm-cw-regex-list${!state.allowed ? ' is-scope-paused' : ''}`);

    const renderScopedRegexCardsInto = targetWrap => {
      targetWrap.replaceChildren();
      const q = String(scopedRegexQuery || '').trim().toLowerCase();
      const visibleScripts = state.scripts.filter(
        sc =>
          !q ||
          sc.scriptName.toLowerCase().includes(q) ||
          sc.findRegex.toLowerCase().includes(q),
      );
      if (state.scripts.length === 0 && !regexEditorDraft?.__isNew) {
        targetWrap.append(
          el(
            'div',
            'stm-cw-empty-inline',
            '暂未给此角色绑定局部正则。可点上方「导入 JSON」载入专属气泡/状态栏美化，或点「从全局绑定」把常用状态栏收编进本卡（切卡自动生效，互不串台，导出角色卡也会一起打包）。',
          ),
        );
        return;
      }
      if (visibleScripts.length === 0) {
        targetWrap.append(
          el('div', 'stm-cw-empty-inline', `未找到包含「${scopedRegexQuery}」的局部正则`),
        );
        return;
      }

      for (const script of visibleScripts) {
        const isEditingThis =
          editingRegexId === script.id && regexEditorDraft && !regexEditorDraft.__isNew;
        const isConfirmDel = confirmDeleteRegexId === script.id;
        const scopeMeta = summarizeRegexScriptScope(script);

        const isPausedOn = !script.disabled && !state.allowed;
        const card = el(
          'div',
          `stm-cw-regex-card${script.disabled ? ' is-disabled' : ''}${isPausedOn ? ' is-scope-paused' : ''}${isEditingThis ? ' is-editing' : ''}`,
        );
        card.dataset.regexId = script.id;

        const row = el('div', 'stm-cw-regex-row');

        const toggleWrap = el('label', 'stm-switch stm-cw-regex-item-switch');
        toggleWrap.title = isPausedOn
          ? '单条已勾选但整组局部正则总开关未开（暂不生效）；开启顶部「允许本卡局部正则」后生效'
          : script.disabled
            ? '启用这条局部正则'
            : '停用这条局部正则';
        const toggleInput = el('input', 'stm-switch-input');
        toggleInput.type = 'checkbox';
        toggleInput.checked = !script.disabled;
        toggleInput.disabled = scopedRegexBusy;
        toggleInput.addEventListener('change', () => {
          const nextDisabled = !toggleInput.checked;
          void runScopedRegexOp(async () => {
            const fresh = readCharacterScopedRegexState(getContext?.(), {
              chid: state.chid,
              avatar: state.avatar,
            });
            const nextList = fresh.scripts.map(s =>
              s.id === script.id ? { ...s, disabled: nextDisabled } : s,
            );
            await saveCharacterScopedRegexScripts(nextList, {
              getContext,
              chid: state.chid,
              avatar: state.avatar,
              doc,
              ensureAllowed: !nextDisabled,
              reloadChat: true,
            });
            setSaveBadge('ok', `${nextDisabled ? '已停用' : '已启用'}：${script.scriptName}`);
          });
        });
        toggleWrap.append(toggleInput, el('span', 'stm-switch-track'));

        const infoCol = el('div', 'stm-cw-regex-info');
        infoCol.append(el('div', 'stm-cw-regex-name', script.scriptName));

        const subRow = el('div', 'stm-cw-regex-subrow');
        const badgesWrap = el('div', 'stm-cw-regex-badges');
        if (isPausedOn) {
          badgesWrap.append(el('span', 'stm-cw-regex-badge is-warn', '总开关未开 · 未生效'));
        }
        badgesWrap.append(
          el('span', `stm-cw-regex-badge is-${scopeMeta.modeKind}`, scopeMeta.modeLabel),
        );
        for (const plLabel of scopeMeta.placementLabels.slice(0, 2)) {
          badgesWrap.append(el('span', 'stm-cw-regex-badge', plLabel));
        }

        const itemActions = el('div', 'stm-cw-regex-item-actions');
        const editBtn = el(
          'button',
          `stm-cw-mini-btn stm-cw-regex-edit-btn${isEditingThis ? ' is-active' : ''}`,
          isEditingThis ? '收起' : '编辑',
        );
        editBtn.type = 'button';
        editBtn.addEventListener('click', () => {
          confirmDeleteRegexId = '';
          if (isEditingThis) {
            editingRegexId = '';
            regexEditorDraft = null;
          } else {
            editingRegexId = script.id;
            regexEditorDraft = {
              ...script,
              placement: [...script.placement],
              trimStrings: [...script.trimStrings],
            };
          }
          renderBodyPreservingScroll();
        });

        const expBtn = el('button', 'stm-cw-mini-btn stm-cw-regex-export-btn', '导出');
        expBtn.type = 'button';
        expBtn.title = `导出「${script.scriptName}」为独立 .json 正则文件`;
        expBtn.addEventListener('click', async () => {
          try {
            const res = await exportRegexScriptToJsonFile(script, { doc });
            if (!res.cancelled && res.saveMode !== 'tauri-fallback') {
              toastMessage(`已导出正则：${res.fileName}`, 'success');
            }
          } catch (err) {
            toastMessage(err?.message || '导出正则失败', 'error');
          }
        });

        const delBtn = el(
          'button',
          `stm-cw-mini-btn stm-cw-regex-del-btn${isConfirmDel ? ' is-danger is-confirm' : ''}`,
          isConfirmDel ? '确认删?' : '删除',
        );
        delBtn.type = 'button';
        delBtn.disabled = scopedRegexBusy;
        delBtn.addEventListener('click', () => {
          if (!isConfirmDel) {
            confirmDeleteRegexId = script.id;
            renderBodyPreservingScroll();
            return;
          }
          void runScopedRegexOp(async () => {
            const fresh = readCharacterScopedRegexState(getContext?.(), {
              chid: state.chid,
              avatar: state.avatar,
            });
            const nextList = fresh.scripts.filter(s => s.id !== script.id);
            await saveCharacterScopedRegexScripts(nextList, {
              getContext,
              chid: state.chid,
              avatar: state.avatar,
              doc,
              reloadChat: true,
            });
            if (editingRegexId === script.id) {
              editingRegexId = '';
              regexEditorDraft = null;
            }
            confirmDeleteRegexId = '';
            setSaveBadge('ok', `已删除局部正则：${script.scriptName}`);
            toastMessage(`已移除本卡局部正则「${script.scriptName}」`, 'info');
          });
        });

        itemActions.append(editBtn, expBtn, delBtn);
        subRow.append(badgesWrap, itemActions);
        infoCol.append(subRow);
        row.append(toggleWrap, infoCol);
        card.append(row);

        if (isEditingThis) {
          card.append(buildRegexEditorPanel(regexEditorDraft, { isNew: false }));
        }

        targetWrap.append(card);
      }
    };

    if (state.scripts.length > 5) {
      const sRow = el('div', 'stm-cw-regex-search-row');
      const sInput = el('input', 'stm-cw-input stm-cw-regex-search-input');
      sInput.type = 'text';
      sInput.placeholder = `搜索本卡 ${state.scripts.length} 条局部正则…`;
      sInput.value = scopedRegexQuery;
      sInput.addEventListener('input', () => {
        scopedRegexQuery = sInput.value;
        renderScopedRegexCardsInto(listWrap);
      });
      sRow.append(sInput);
      bodyBox.append(sRow);
    }

    renderScopedRegexCardsInto(listWrap);
    bodyBox.append(listWrap);
    itemEl.append(bodyBox);
    return itemEl;
  }

  function buildCharacterQrSheetItem(ctx, profile) {
    const doc = globalThis.document;
    const isGroup = profile?.kind === 'group';
    const avatar = isGroup ? '' : String(profile?.avatar || '').trim();
    const state = readCharacterQrState(ctx, { avatar, isGroup });
    const defaultScope = state.canBindChar ? 'character' : 'chat';

    if (qrPickerScope === 'character' && !state.canBindChar) {
      qrPickerScope = 'chat';
    }
    if (qrCreateScope === 'character' && !state.canBindChar) {
      qrCreateScope = 'chat';
    }

    const runQrOp = async fn => {
      if (qrBusy) return;
      qrBusy = true;
      try {
        return await fn();
      } finally {
        qrBusy = false;
        if (isOpen) renderBodyPreservingScroll();
      }
    };

    const itemEl = el(
      'div',
      `stm-cw-sheet-item stm-cw-qr-section${qrSectionOpen ? ' is-open' : ''}`,
    );

    const headBtn = el('button', 'stm-cw-regex-fold-head stm-cw-qr-fold-head');
    headBtn.type = 'button';
    headBtn.setAttribute('aria-expanded', String(qrSectionOpen));

    const leftSpan = el('span', 'stm-cw-field-title', '快速回复 (QR)');
    const rightMeta = el('span', 'stm-cw-field-meta');
    let summaryText = '未绑定';
    let summaryClass = 'stm-cw-char-count';
    if (!state.supported) {
      summaryText = '未加载';
    } else if (state.boundCount === 0) {
      summaryText = '未绑定';
    } else if (!state.isEnabled) {
      summaryText = `已暂停 · ${state.boundCount} 套`;
      summaryClass = 'stm-cw-char-count is-warn';
    } else if (state.charSets.length > 0 && state.chatSets.length > 0) {
      summaryText = `角色 ${state.charSets.length} · 聊天 ${state.chatSets.length}`;
      summaryClass = 'stm-cw-char-count has-text';
    } else if (state.charSets.length > 0) {
      summaryText = `角色 ${state.charSets.length} 套`;
      summaryClass = 'stm-cw-char-count has-text';
    } else {
      summaryText = `聊天 ${state.chatSets.length} 套`;
      summaryClass = 'stm-cw-char-count has-text';
    }
    rightMeta.append(
      el('span', summaryClass, summaryText),
      createIconNode(doc, 'chevron', 'stm-cw-chevron'),
    );
    headBtn.append(leftSpan, rightMeta);
    headBtn.addEventListener('click', () => {
      qrSectionOpen = !qrSectionOpen;
      confirmDeleteQrKey = '';
      renderBodyPreservingScroll();
    });
    itemEl.append(headBtn);

    if (!qrSectionOpen) {
      return itemEl;
    }

    const bodyBox = el('div', 'stm-cw-field-body stm-cw-qr-body');

    if (!state.supported) {
      bodyBox.append(
        el(
          'div',
          'stm-cw-empty-inline',
          '当前未检测到酒馆内置 Quick Reply 扩展（可在原生扩展面板确认其已加载）。',
        ),
      );
      itemEl.append(bodyBox);
      return itemEl;
    }

    // 1. 顶部控制条：QR 总开关 + 导入 JSON / 绑定已有 / 新建
    const topBar = el('div', 'stm-cw-regex-topbar stm-cw-qr-topbar');
    const enableLabel = el('label', 'stm-cw-regex-allow-toggle');
    enableLabel.title = '对应酒馆原生 Quick Reply「启用快速回复」总开关';
    const enableSwitch = el('span', 'stm-switch');
    const enableInput = el('input', 'stm-switch-input stm-cw-qr-enable-input');
    enableInput.type = 'checkbox';
    enableInput.checked = Boolean(state.isEnabled);
    enableInput.disabled = qrBusy;
    enableInput.addEventListener('change', () => {
      const nextOn = enableInput.checked;
      setQuickReplyGlobalEnabled(nextOn, { doc });
      toastMessage(nextOn ? '已开启快速回复 (QR)' : '已暂停快速回复 (QR)', nextOn ? 'success' : 'info');
      renderBodyPreservingScroll();
    });
    enableSwitch.append(enableInput, el('span', 'stm-switch-track'));
    enableLabel.append(enableSwitch, el('span', 'stm-cw-regex-allow-text', '启用快速回复'));

    const actionsWrap = el('div', 'stm-cw-regex-top-actions');

    const fileInput = el('input', 'stm-cw-qr-file-input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.multiple = true;
    fileInput.hidden = true;
    fileInput.addEventListener('change', async () => {
      const files = Array.from(fileInput.files || []);
      fileInput.value = '';
      if (files.length === 0) return;
      await runQrOp(async () => {
        const importedNames = [];
        let autoEnabledAny = false;
        const errors = [];
        for (const f of files) {
          try {
            const text = await f.text();
            const res = await importQrSetAndBind(text, {
              fileName: f.name,
              scope: defaultScope,
              avatar,
              autoEnable: true,
              doc,
            });
            importedNames.push(res.setName);
            expandedQrSetKeys.add(`${defaultScope}:${res.setName}`);
            if (res.autoEnabled) autoEnabledAny = true;
          } catch (err) {
            errors.push(`${f.name}: ${err?.message || '导入失败'}`);
          }
        }
        if (importedNames.length > 0) {
          const scopeLabel = defaultScope === 'character' ? '本角色' : '当前聊天';
          toastMessage(
            `已导入并绑定 ${importedNames.length} 套 QR 到${scopeLabel}${autoEnabledAny ? '（已自动启用快速回复）' : ''}`,
            'success',
          );
        }
        if (errors.length > 0) {
          toastMessage(errors[0], 'error');
        }
      });
    });

    const importBtn = el('button', 'stm-cw-mini-btn is-accent stm-cw-qr-import-btn');
    importBtn.type = 'button';
    importBtn.disabled = qrBusy;
    importBtn.title = '导入本地快速回复 .json 文件，并自动绑定到当前角色';
    importBtn.append(createIconNode(doc, 'download', 'stm-inline-svg'), el('span', '', '导入 JSON'));
    importBtn.addEventListener('click', () => {
      if (!qrBusy) fileInput.click();
    });

    const pickBtn = el(
      'button',
      `stm-cw-mini-btn stm-cw-qr-pick-toggle${qrPickerOpen ? ' is-active' : ''}`,
      state.allSetNames.length > 0 ? `绑定已有 (${state.allSetNames.length})` : '绑定已有',
    );
    pickBtn.type = 'button';
    pickBtn.disabled = qrBusy;
    pickBtn.title = '从酒馆已有 QR 集合中选择并绑定给当前角色或当前聊天';
    pickBtn.addEventListener('click', () => {
      qrPickerOpen = !qrPickerOpen;
      if (qrPickerOpen) {
        qrCreateOpen = false;
        qrPickerScope = defaultScope;
      } else {
        qrPickerQuery = '';
      }
      renderBodyPreservingScroll();
    });

    const newSetBtn = el(
      'button',
      `stm-cw-mini-btn stm-cw-qr-newset-toggle${qrCreateOpen ? ' is-active' : ''}`,
    );
    newSetBtn.type = 'button';
    newSetBtn.disabled = qrBusy;
    newSetBtn.append(createIconNode(doc, 'plus', 'stm-inline-svg'), el('span', '', '新建'));
    newSetBtn.addEventListener('click', () => {
      qrCreateOpen = !qrCreateOpen;
      if (qrCreateOpen) {
        qrPickerOpen = false;
        qrCreateScope = defaultScope;
        if (!qrCreateNameDraft) {
          const baseName = String(profile?.name || '').trim();
          qrCreateNameDraft = baseName ? `${baseName} · QR` : '';
        }
      }
      renderBodyPreservingScroll();
    });

    actionsWrap.append(importBtn, fileInput, pickBtn, newSetBtn);
    topBar.append(enableLabel, actionsWrap);
    bodyBox.append(topBar);

    if (state.boundCount > 0 && !state.isEnabled) {
      bodyBox.append(
        el(
          'div',
          'stm-cw-regex-warn-banner',
          '当前已关闭酒馆「启用快速回复」总开关，下方绑定的 QR 按钮暂不显示；拨开左上角开关即可立刻生效。',
        ),
      );
    }

    const buildScopeChips = (currentScope, onChange) => {
      const wrap = el('div', 'stm-cw-qr-scope-chips');
      if (state.canBindChar) {
        const cBtn = el(
          'button',
          `stm-cw-mini-btn${currentScope === 'character' ? ' is-active' : ''}`,
          '绑定到角色（切卡隔离）',
        );
        cBtn.type = 'button';
        cBtn.addEventListener('click', () => onChange('character'));
        wrap.append(cBtn);
      }
      if (state.canBindChat) {
        const chBtn = el(
          'button',
          `stm-cw-mini-btn${currentScope === 'chat' ? ' is-active' : ''}`,
          '绑定到本聊天',
        );
        chBtn.type = 'button';
        chBtn.addEventListener('click', () => onChange('chat'));
        wrap.append(chBtn);
      }
      return wrap;
    };

    // 2. 按需展开：绑定已有 QR 集合
    if (qrPickerOpen) {
      const pickerBox = el('div', 'stm-cw-regex-picker stm-cw-qr-picker');
      const pHead = el('div', 'stm-cw-regex-picker-head');
      pHead.append(el('strong', 'stm-cw-regex-picker-title', '选择酒馆已有 QR 集合'));
      const closePickerBtn = el('button', 'stm-ghost-link', '收起');
      closePickerBtn.type = 'button';
      closePickerBtn.addEventListener('click', () => {
        qrPickerOpen = false;
        qrPickerQuery = '';
        renderBodyPreservingScroll();
      });
      pHead.append(closePickerBtn);
      pickerBox.append(pHead);

      if (state.canBindChar && state.canBindChat) {
        pickerBox.append(
          buildScopeChips(qrPickerScope, nextScope => {
            qrPickerScope = nextScope;
            renderBodyPreservingScroll();
          }),
        );
      }

      if (state.allSetNames.length === 0) {
        pickerBox.append(
          el('div', 'stm-cw-empty-inline', '酒馆里还没有任何 QR 集合，可直接点上方「导入 JSON」或「新建」。'),
        );
      } else {
        const boundSetNames = new Set(
          (qrPickerScope === 'chat' ? state.chatSets : state.charSets).map(s => s.name),
        );
        const qInput = el('input', 'stm-cw-input stm-cw-regex-picker-search');
        qInput.type = 'text';
        qInput.placeholder = `搜索 ${state.allSetNames.length} 套 QR 集合名称…`;
        qInput.value = qrPickerQuery;

        const listBox = el('div', 'stm-cw-regex-picker-list stm-cw-qr-picker-list');
        const renderQrPickerList = () => {
          listBox.replaceChildren();
          const q = String(qrPickerQuery || '').trim().toLowerCase();
          const matched = q
            ? state.allSetNames.filter(n => n.toLowerCase().includes(q))
            : state.allSetNames;
          if (matched.length === 0) {
            listBox.append(el('div', 'stm-cw-empty-inline', `未找到包含「${qrPickerQuery}」的 QR 集合`));
            return;
          }
          for (const setName of matched) {
            const already = boundSetNames.has(setName);
            const row = el('div', `stm-cw-qr-pick-row${already ? ' is-bound' : ''}`);
            row.append(el('span', 'stm-cw-qr-pick-name', setName));
            const actBtn = el(
              'button',
              `stm-cw-mini-btn${already ? '' : ' is-accent'}`,
              already ? '已绑定' : '绑定',
            );
            actBtn.type = 'button';
            actBtn.disabled = already || qrBusy;
            actBtn.addEventListener('click', () => {
              const res = bindQrSetToScope(qrPickerScope, setName, { isVisible: true, avatar });
              if (res.ok) {
                expandedQrSetKeys.add(`${qrPickerScope}:${setName}`);
                const scopeText = qrPickerScope === 'chat' ? '当前聊天' : '当前角色';
                toastMessage(`已将「${setName}」绑定到${scopeText}`, 'success');
                renderBodyPreservingScroll();
              } else {
                toastMessage('绑定 QR 集合失败', 'warning');
              }
            });
            row.append(actBtn);
            listBox.append(row);
          }
        };
        qInput.addEventListener('input', () => {
          qrPickerQuery = qInput.value;
          renderQrPickerList();
        });
        renderQrPickerList();
        pickerBox.append(qInput, listBox);
      }
      bodyBox.append(pickerBox);
    }

    // 3. 按需展开：新建空白 QR 集合并自动绑定
    if (qrCreateOpen) {
      const createBox = el('div', 'stm-cw-regex-picker stm-cw-qr-create-box');
      const cHead = el('div', 'stm-cw-regex-picker-head');
      cHead.append(el('strong', 'stm-cw-regex-picker-title', '新建快速回复集合并绑定'));
      const closeCreateBtn = el('button', 'stm-ghost-link', '取消');
      closeCreateBtn.type = 'button';
      closeCreateBtn.addEventListener('click', () => {
        qrCreateOpen = false;
        renderBodyPreservingScroll();
      });
      cHead.append(closeCreateBtn);
      createBox.append(cHead);

      if (state.canBindChar && state.canBindChat) {
        createBox.append(
          buildScopeChips(qrCreateScope, nextScope => {
            qrCreateScope = nextScope;
            renderBodyPreservingScroll();
          }),
        );
      }

      const cRow = el('div', 'stm-cw-qr-create-row');
      const nameInput = el('input', 'stm-cw-input stm-cw-qr-create-input');
      nameInput.type = 'text';
      nameInput.placeholder = '输入新 QR 集合名称…';
      nameInput.value = qrCreateNameDraft;
      nameInput.addEventListener('input', () => {
        qrCreateNameDraft = nameInput.value;
      });
      const doCreate = () => {
        void runQrOp(async () => {
          try {
            const res = await createAndBindQrSet(qrCreateNameDraft || nameInput.value, {
              scope: qrCreateScope,
              avatar,
              isVisible: true,
            });
            qrCreateOpen = false;
            qrCreateNameDraft = '';
            expandedQrSetKeys.add(`${qrCreateScope}:${res.setName}`);
            toastMessage(`已新建并绑定 QR 集合「${res.setName}」`, 'success');
          } catch (err) {
            toastMessage(err?.message || '新建 QR 集合失败', 'warning');
          }
        });
      };
      nameInput.addEventListener('keydown', evt => {
        if (evt.key === 'Enter') {
          evt.preventDefault();
          doCreate();
        }
      });
      const submitBtn = el('button', 'stm-cw-mini-btn is-accent', '创建并绑定');
      submitBtn.type = 'button';
      submitBtn.disabled = qrBusy;
      submitBtn.addEventListener('click', doCreate);
      cRow.append(nameInput, submitBtn);
      createBox.append(cRow);
      bodyBox.append(createBox);
    }

    // 内联单条 QR 编辑器（新增 / 编辑共用）
    const buildQrItemEditor = (setName, draft, { isNew = false } = {}) => {
      const box = el('div', 'stm-cw-qr-item-editor');
      const labelRow = el('div', 'stm-cw-qr-editor-row');
      const labelInput = el('input', 'stm-cw-input stm-cw-qr-label-input');
      labelInput.type = 'text';
      labelInput.placeholder = '按钮名称（必填，显示在输入栏上方）';
      labelInput.value = draft.label || '';
      labelInput.addEventListener('input', () => {
        draft.label = labelInput.value;
      });
      const titleInput = el('input', 'stm-cw-input stm-cw-qr-title-input');
      titleInput.type = 'text';
      titleInput.placeholder = '备注提示（可选）';
      titleInput.value = draft.title || '';
      titleInput.addEventListener('input', () => {
        draft.title = titleInput.value;
      });
      labelRow.append(labelInput, titleInput);
      box.append(labelRow);

      const msgHead = el('div', 'stm-cw-qr-editor-head');
      msgHead.append(el('span', 'stm-cw-sublabel', '发送内容 / Slash 指令'));
      const fsBtn = el('button', 'stm-ghost-link', '全屏编辑');
      fsBtn.type = 'button';
      fsBtn.addEventListener('click', () => {
        openFullscreenTextEditor({
          title: `编辑 QR：${draft.label || '未命名按钮'}`,
          subtitle: `所属集合：${setName}`,
          value: draft.message || '',
          placeholder: '输入要发送的文本或 /slash 指令…',
          onSave: nextVal => {
            draft.message = String(nextVal ?? '');
            renderBodyPreservingScroll();
          },
        });
      });
      msgHead.append(fsBtn);
      box.append(msgHead);

      const msgArea = el('textarea', 'stm-cw-textarea stm-cw-qr-msg-area');
      msgArea.rows = 4;
      msgArea.placeholder = '输入点击按钮后发送的文本，或 /echo /setvar 等酒馆 Slash 指令…';
      msgArea.value = draft.message || '';
      msgArea.addEventListener('input', () => {
        draft.message = msgArea.value;
      });
      box.append(msgArea);

      const flagsRow = el('div', 'stm-cw-qr-flags-row');
      const flagDefs = [
        ['isHidden', '隐藏按钮'],
        ['executeBeforeGeneration', '发前'],
        ['executeOnAi', 'AI后'],
        ['executeOnUser', '用户后'],
        ['executeOnChatChange', '切聊'],
        ['executeOnNewChat', '新聊'],
      ];
      for (const [key, text] of flagDefs) {
        const lbl = el('label', 'stm-cw-qr-flag-chip');
        const cb = el('input', '');
        cb.type = 'checkbox';
        cb.checked = Boolean(draft[key]);
        cb.addEventListener('change', () => {
          draft[key] = cb.checked;
        });
        lbl.append(cb, el('span', '', text));
        flagsRow.append(lbl);
      }
      box.append(flagsRow);

      const foot = el('div', 'stm-cw-inline-actions');
      const saveBtn = el('button', 'stm-cw-mini-btn is-accent', isNew ? '添加条目' : '保存修改');
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', () => {
        const cleanLabel = String(draft.label || '').trim();
        if (!cleanLabel) {
          toastMessage('请先填写 QR 按钮名称', 'warning');
          return;
        }
        try {
          if (isNew) {
            createQrItem(setName, draft);
            toastMessage(`已添加 QR 条目「${cleanLabel}」`, 'success');
          } else {
            updateQrItem(setName, draft.id, draft);
            toastMessage(`已保存 QR 条目「${cleanLabel}」`, 'success');
          }
          editingQrTargetKey = '';
          qrItemEditorDraft = null;
          renderBodyPreservingScroll();
        } catch (err) {
          toastMessage(err?.message || '保存 QR 条目失败', 'error');
        }
      });
      const cancelBtn = el('button', 'stm-cw-mini-btn', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        editingQrTargetKey = '';
        qrItemEditorDraft = null;
        renderBodyPreservingScroll();
      });
      foot.append(saveBtn, cancelBtn);
      box.append(foot);
      return box;
    };

    // 4. 已绑定集合清单（角色级 + 聊天级）
    const boundSets = [...state.charSets, ...state.chatSets];
    if (boundSets.length === 0) {
      bodyBox.append(
        el(
          'div',
          'stm-cw-empty-inline',
          '当前尚未绑定快速回复 (QR) 集合。可直接点上方「导入 JSON」载入随卡 QR，或点「绑定已有」挑选酒馆里已有的 QR 集合。',
        ),
      );
    } else {
      const setsWrap = el('div', 'stm-cw-qr-set-list');
      for (const bound of boundSets) {
        const setKey = `${bound.scope}:${bound.name}`;
        const setExpanded = expandedQrSetKeys.has(setKey);
        const setCard = el('div', `stm-cw-qr-set-card${setExpanded ? ' is-open' : ''}`);

        const headRow = el('div', 'stm-cw-qr-set-head');
        const toggleBtn = el('button', 'stm-cw-qr-set-toggle');
        toggleBtn.type = 'button';
        toggleBtn.setAttribute('aria-expanded', String(setExpanded));
        toggleBtn.append(
          createIconNode(doc, 'chevron', 'stm-cw-qr-set-chevron'),
          el('span', 'stm-cw-qr-set-name', bound.name),
          el(
            'span',
            `stm-cw-qr-scope-tag${bound.scope === 'chat' ? ' is-chat' : ''}`,
            bound.scope === 'chat' ? '本聊天' : '角色',
          ),
          el('span', 'stm-cw-qr-set-count', `${bound.itemCount} 条`),
        );
        toggleBtn.addEventListener('click', () => {
          if (expandedQrSetKeys.has(setKey)) expandedQrSetKeys.delete(setKey);
          else expandedQrSetKeys.add(setKey);
          renderBodyPreservingScroll();
        });

        const setOps = el('div', 'stm-cw-qr-set-ops');
        const visBtn = el(
          'button',
          `stm-cw-mini-btn stm-cw-qr-vis-btn${bound.isVisible ? ' is-active' : ''}`,
        );
        visBtn.type = 'button';
        visBtn.title = bound.isVisible
          ? '按钮栏显示中（点此仅隐藏按钮，自动触发类 QR 仍继续运行）'
          : '已隐藏按钮栏（点此在输入栏上方显示该集合按钮）';
        visBtn.append(
          createIconNode(doc, bound.isVisible ? 'eye' : 'eyeoff', 'stm-inline-svg'),
          el('span', '', bound.isVisible ? '显示' : '隐藏'),
        );
        visBtn.addEventListener('click', () => {
          const nextVis = !bound.isVisible;
          const res = setBoundQrSetVisible(bound.scope, bound.name, nextVis, { avatar });
          if (res.ok) {
            toastMessage(
              nextVis ? `已显示「${bound.name}」按钮栏` : `已隐藏「${bound.name}」按钮栏`,
              'info',
            );
            renderBodyPreservingScroll();
          }
        });

        const expBtn = el('button', 'stm-cw-mini-btn', '导出');
        expBtn.type = 'button';
        expBtn.title = `导出「${bound.name}」为 .json 文件`;
        expBtn.addEventListener('click', async () => {
          const exported = serializeQrSetExport(bound.name);
          if (!exported) {
            toastMessage('导出 QR 集合失败', 'error');
            return;
          }
          try {
            const blob = new Blob([exported.content], { type: 'application/json;charset=utf-8' });
            const res = await saveExportBlob(blob, exported.fileName, {
              doc,
              mimeType: 'application/json',
            });
            if (!res?.cancelled && res?.saveMode !== 'tauri-fallback') {
              toastMessage(`已导出 QR 集合：${exported.fileName}`, 'success');
            }
          } catch (err) {
            toastMessage(err?.message || '导出 QR 集合失败', 'error');
          }
        });

        const unbindBtn = el('button', 'stm-cw-mini-btn is-danger stm-cw-qr-unbind-btn', '解绑');
        unbindBtn.type = 'button';
        unbindBtn.title = '仅解除与当前角色/聊天的绑定，不会删除酒馆里的原 QR 集合';
        unbindBtn.addEventListener('click', () => {
          const res = unbindQrSetFromScope(bound.scope, bound.name, { avatar });
          if (res.ok) {
            expandedQrSetKeys.delete(setKey);
            toastMessage(`已解绑「${bound.name}」（原 QR 集合已保留）`, 'info');
            renderBodyPreservingScroll();
          }
        });

        setOps.append(visBtn, expBtn, unbindBtn);
        headRow.append(toggleBtn, setOps);
        setCard.append(headRow);

        if (setExpanded) {
          const itemsWrap = el('div', 'stm-cw-qr-item-list');
          if (bound.items.length === 0) {
            itemsWrap.append(el('div', 'stm-cw-empty-inline', '该集合暂无 QR 条目，可点下方按钮新增。'));
          } else {
            for (const qr of bound.items) {
              const itemKey = `${bound.name}::${qr.id}`;
              const isEditing = editingQrTargetKey === itemKey && qrItemEditorDraft;
              const isConfirmDel = confirmDeleteQrKey === itemKey;
              const rowCard = el(
                'div',
                `stm-cw-qr-item-card${qr.isHidden ? ' is-hidden-item' : ''}`,
              );

              const rowTop = el('div', 'stm-cw-qr-item-row');
              const infoCol = el('div', 'stm-cw-qr-item-info');
              const titleLine = el('div', 'stm-cw-qr-item-title-line');
              titleLine.append(
                el('span', 'stm-cw-qr-item-label', qr.label || '(未命名按钮)'),
              );
              if (qr.isHidden) {
                titleLine.append(el('span', 'stm-cw-qr-item-tag is-dim', '隐藏'));
              }
              for (const tag of qr.autoTags) {
                titleLine.append(el('span', 'stm-cw-qr-item-tag', tag));
              }
              infoCol.append(titleLine);

              const previewSource = String(qr.message || qr.title || '')
                .replace(/\s+/g, ' ')
                .trim();
              if (previewSource) {
                infoCol.append(
                  el(
                    'div',
                    'stm-cw-qr-item-preview',
                    previewSource.length > 72 ? `${previewSource.slice(0, 72)}…` : previewSource,
                  ),
                );
              }

              const opsCol = el('div', 'stm-cw-qr-item-ops');
              const runBtn = el('button', 'stm-cw-mini-btn stm-cw-qr-run-btn');
              runBtn.type = 'button';
              runBtn.title = `执行「${qr.label || '此 QR'}」`;
              runBtn.append(createIconNode(doc, 'play', 'stm-inline-svg'), el('span', '', '执行'));
              runBtn.addEventListener('click', () => {
                void runQrOp(async () => {
                  try {
                    await executeQrItem(bound.name, qr.id ?? qr.label);
                    toastMessage(`已执行 QR「${qr.label || bound.name}」`, 'success');
                  } catch (err) {
                    toastMessage(err?.message || '执行 QR 失败', 'error');
                  }
                });
              });

              const hideBtn = el(
                'button',
                'stm-cw-mini-btn stm-cw-qr-item-hide-btn',
                qr.isHidden ? '显示' : '隐藏',
              );
              hideBtn.type = 'button';
              hideBtn.addEventListener('click', () => {
                try {
                  updateQrItem(bound.name, qr.id ?? qr.label, { isHidden: !qr.isHidden });
                  renderBodyPreservingScroll();
                } catch (err) {
                  toastMessage(err?.message || '切换显隐失败', 'error');
                }
              });

              const editBtn = el(
                'button',
                `stm-cw-mini-btn${isEditing ? ' is-active' : ''}`,
                isEditing ? '收起' : '编辑',
              );
              editBtn.type = 'button';
              editBtn.addEventListener('click', () => {
                confirmDeleteQrKey = '';
                if (isEditing) {
                  editingQrTargetKey = '';
                  qrItemEditorDraft = null;
                } else {
                  editingQrTargetKey = itemKey;
                  qrItemEditorDraft = { ...qr };
                }
                renderBodyPreservingScroll();
              });

              const delBtn = el(
                'button',
                `stm-cw-mini-btn${isConfirmDel ? ' is-danger is-confirm' : ''}`,
                isConfirmDel ? '确认删?' : '删除',
              );
              delBtn.type = 'button';
              delBtn.addEventListener('click', () => {
                if (!isConfirmDel) {
                  confirmDeleteQrKey = itemKey;
                  renderBodyPreservingScroll();
                  return;
                }
                try {
                  deleteQrItem(bound.name, qr.id ?? qr.label);
                  confirmDeleteQrKey = '';
                  if (editingQrTargetKey === itemKey) {
                    editingQrTargetKey = '';
                    qrItemEditorDraft = null;
                  }
                  toastMessage(`已删除 QR 条目「${qr.label || ''}」`, 'info');
                  renderBodyPreservingScroll();
                } catch (err) {
                  toastMessage(err?.message || '删除 QR 条目失败', 'error');
                }
              });

              opsCol.append(runBtn, hideBtn, editBtn, delBtn);
              rowTop.append(infoCol, opsCol);
              rowCard.append(rowTop);

              if (isEditing) {
                rowCard.append(buildQrItemEditor(bound.name, qrItemEditorDraft, { isNew: false }));
              }
              itemsWrap.append(rowCard);
            }
          }

          const newItemKey = `${bound.name}::__new__`;
          if (editingQrTargetKey === newItemKey && qrItemEditorDraft) {
            itemsWrap.append(buildQrItemEditor(bound.name, qrItemEditorDraft, { isNew: true }));
          } else {
            const addFoot = el('div', 'stm-cw-qr-set-foot');
            const addBtn = el('button', 'stm-cw-mini-btn stm-cw-qr-add-item-btn');
            addBtn.type = 'button';
            addBtn.append(createIconNode(doc, 'plus', 'stm-inline-svg'), el('span', '', '新增 QR 条目'));
            addBtn.addEventListener('click', () => {
              confirmDeleteQrKey = '';
              editingQrTargetKey = newItemKey;
              qrItemEditorDraft = {
                label: '',
                title: '',
                message: '',
                isHidden: false,
                executeBeforeGeneration: false,
                executeOnAi: false,
                executeOnUser: false,
                executeOnChatChange: false,
                executeOnNewChat: false,
              };
              renderBodyPreservingScroll();
            });
            addFoot.append(addBtn);
            itemsWrap.append(addFoot);
          }

          setCard.append(itemsWrap);
        }

        setsWrap.append(setCard);
      }
      bodyBox.append(setsWrap);
    }

    itemEl.append(bodyBox);
    return itemEl;
  }

  function buildHomeDirectoryItems(ctx, doc) {
    const tagLookup = new Map();
    if (Array.isArray(ctx?.tags)) {
      for (const t of ctx.tags) {
        if (t && t.id !== undefined && t.name) {
          tagLookup.set(String(t.id), String(t.name).trim());
        }
      }
    }
    const tagMap = ctx?.tagMap && typeof ctx.tagMap === 'object' ? ctx.tagMap : {};
    const items = [];

    const characters = Array.isArray(ctx?.characters) ? ctx.characters : [];
    for (let idx = 0; idx < characters.length; idx += 1) {
      const ch = characters[idx];
      if (!ch) continue;
      const avatar = String(ch.avatar || '').trim();
      const name = String(ch.name || avatar.replace(/\.[^.]+$/, '') || '未命名角色').trim();
      let thumbUrl = avatar ? resolveAssetHref(`characters/${encodeURIComponent(avatar)}`, doc) : '';
      if (avatar && typeof ctx?.getThumbnailUrl === 'function') {
        try {
          thumbUrl = ctx.getThumbnailUrl('avatar', avatar) || thumbUrl;
        } catch {
          // keep fallback portrait url
        }
      }
      const mappedTagIds = avatar && Array.isArray(tagMap[avatar]) ? tagMap[avatar] : [];
      const resolvedTags = mappedTagIds
        .map(id => tagLookup.get(String(id)) || '')
        .filter(Boolean);
      const cardTags =
        resolvedTags.length > 0
          ? resolvedTags
          : Array.isArray(ch.data?.tags)
            ? ch.data.tags.map(x => String(x || '').trim()).filter(Boolean)
            : [];
      const version = String(ch.data?.character_version || '').trim().slice(0, 18);
      const rawNote = String(ch.creatorcomment || ch.data?.creator_notes || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const note = rawNote.length > 96 ? `${rawNote.slice(0, 96)}…` : rawNote;
      const addedAt = parseCharacterAddedAt(ch);
      const parsedLast =
        Number(ch.date_last_chat) ||
        Date.parse(String(ch.date_last_chat || '')) ||
        addedAt ||
        0;

      items.push({
        kind: 'char',
        chid: idx,
        orderIdx: idx,
        key: `char:${avatar || idx}`,
        name,
        avatar,
        thumbUrl,
        tags: [...new Set(cardTags)],
        version,
        note,
        addedAt,
        lastTs: Number.isFinite(parsedLast) ? parsedLast : 0,
      });
    }

    const groups = Array.isArray(ctx?.groups) ? ctx.groups : [];
    for (let gIdx = 0; gIdx < groups.length; gIdx += 1) {
      const grp = groups[gIdx];
      if (!grp || grp.id === undefined || grp.id === null) continue;
      const name = String(grp.name || '未命名群聊').trim();
      const thumbUrl = grp.avatar_url ? resolveAssetHref(String(grp.avatar_url), doc) : '';
      const memberCount = Array.isArray(grp.members) ? grp.members.length : 0;
      const parsedLast = Number(grp.date_last_chat) || Date.parse(String(grp.date_last_chat || '')) || 0;
      items.push({
        kind: 'group',
        groupId: grp.id,
        orderIdx: 100000 + gIdx,
        key: `group:${String(grp.id)}`,
        name,
        avatar: String(grp.avatar_url || ''),
        thumbUrl,
        tags: ['群聊', memberCount > 0 ? `${memberCount} 位成员` : ''].filter(Boolean),
        version: '',
        note: '',
        lastTs: Number.isFinite(parsedLast) ? parsedLast : 0,
      });
    }

    items.sort((a, b) => {
      if (b.lastTs !== a.lastTs) return b.lastTs - a.lastTs;
      return a.orderIdx - b.orderIdx;
    });
    return items;
  }

  function triggerHostCharacterImport(doc) {
    if (typeof onImportCharacter === 'function') {
      onImportCharacter();
      return;
    }
    const smartInput =
      doc?.getElementById?.('stm-universal-import-input') ||
      doc?.getElementById?.('stm-smart-import-input');
    if (smartInput && typeof smartInput.click === 'function') {
      smartInput.click();
      return;
    }
    const nativeBtn = doc?.getElementById?.('character_import_button');
    const nativeInput = doc?.getElementById?.('character_import_file');
    if (nativeBtn && typeof nativeBtn.click === 'function') nativeBtn.click();
    else if (nativeInput && typeof nativeInput.click === 'function') nativeInput.click();
    else toastMessage('未找到酒馆角色卡导入入口', 'warning');
  }

  function triggerHostCharacterReplace(doc) {
    const dropdown = doc?.getElementById?.('char-management-dropdown');
    const replaceOpt =
      dropdown?.querySelector?.('#replace_update') || doc?.getElementById?.('replace_update');
    if (!dropdown || !replaceOpt) {
      openNativeDrawer('rightNavHolder', { getContext });
      toastMessage('当前酒馆未提供快捷替换入口，已打开原生角色面板', 'info');
      return false;
    }

    replaceOpt.selected = true;
    if (typeof replaceOpt.index === 'number' && replaceOpt.index >= 0) {
      dropdown.selectedIndex = replaceOpt.index;
    } else if (Array.isArray(dropdown.options) || dropdown.options?.length) {
      const idx = Array.from(dropdown.options).indexOf(replaceOpt);
      if (idx >= 0) dropdown.selectedIndex = idx;
    }
    if (replaceOpt.value !== undefined) {
      dropdown.value = replaceOpt.value;
    }

    const jq = globalThis.$ || globalThis.jQuery;
    if (typeof jq === 'function') {
      try {
        jq(dropdown).trigger('change');
        return true;
      } catch {
        // fallback to native Event dispatch
      }
    }
    if (typeof dropdown.dispatchEvent === 'function') {
      const Evt = globalThis.Event;
      dropdown.dispatchEvent(
        typeof Evt === 'function' ? new Evt('change', { bubbles: true }) : { type: 'change', target: dropdown },
      );
      return true;
    }
    return false;
  }

  function renderHomeCharDirectoryView(container, ctx, options = {}) {
    const doc = globalThis.document;
    const inChatSwitcher = Boolean(options?.inChatSwitcher);
    const currentProfile = options?.currentProfile || null;
    const currentEntityKey = currentProfile?.active
      ? currentProfile.kind === 'group'
        ? `group:${String(currentProfile.groupId)}`
        : `char:${currentProfile.avatar || currentProfile.chid}`
      : '';
    const allItems = buildHomeDirectoryItems(ctx, doc);
    const sec = el(
      'section',
      `stm-dock-section stm-cw-dir-card${inChatSwitcher ? ' is-in-chat-switcher' : ''}`,
    );

    const head = el('div', 'stm-cw-dir-head');
    const headLeft = el('div', 'stm-cw-dir-head-left');
    if (inChatSwitcher) {
      const backBtn = el('button', 'stm-pill-btn stm-cw-dir-back-btn');
      backBtn.type = 'button';
      backBtn.title = '返回当前角色档案';
      backBtn.append(
        createIconNode(doc, 'back', 'stm-inline-svg'),
        el('span', '', '返回档案'),
      );
      backBtn.addEventListener('click', () => {
        charSwitcherOpen = false;
        renderBody();
      });
      headLeft.append(backBtn);
    }
    headLeft.append(
      el('strong', 'stm-sec-title', inChatSwitcher ? '切换角色 / 群聊' : '角色与群聊名录'),
      el('span', 'stm-chip', `${allItems.length}`),
    );

    const headActions = el('div', 'stm-cw-dir-actions');
    const charLibOn = store?.get?.()?.modules?.charLibrary !== false;
    if (typeof onOpenCharLibrary === 'function' && charLibOn && !inChatSwitcher) {
      const openLibBtn = el('button', 'stm-pill-btn');
      openLibBtn.type = 'button';
      openLibBtn.title = '以浮窗方式打开完整角色卡库（支持多层文件夹、排序与批量整理）';
      openLibBtn.append(
        createIconNode(doc, 'shelf', 'stm-inline-svg'),
        el('span', '', '角色卡库'),
      );
      openLibBtn.addEventListener('click', async () => {
        await flushAllPendingSaves();
        close();
        onOpenCharLibrary();
      });
      headActions.append(openLibBtn);
    }
    const importBtn = el('button', 'stm-pill-btn');
    importBtn.type = 'button';
    importBtn.title = '导入角色卡（支持 PNG / JSON / CHARX 等）';
    importBtn.append(
      createIconNode(doc, 'plus', 'stm-inline-svg'),
      el('span', '', '导入角色卡'),
    );
    importBtn.addEventListener('click', () => triggerHostCharacterImport(doc));

    const nativeLink = el('button', 'stm-ghost-link', '原生面板 ›');
    nativeLink.type = 'button';
    nativeLink.title = '打开酒馆原生角色管理抽屉（创建群聊或批量打标）';
    nativeLink.addEventListener('click', () => {
      close();
      fallbackOpenNativeDrawer('char', false);
    });

    headActions.append(importBtn, nativeLink);
    head.append(headLeft, headActions);
    sec.append(head);

    if (allItems.length === 0) {
      const emptyBox = el('div', 'stm-cw-empty-card');
      emptyBox.append(
        el('strong', 'stm-cw-empty-title', '当前还没有导入任何角色卡'),
        el('p', 'stm-cw-empty-desc', '点击上方「导入角色卡」即可直接添加 PNG / JSON 角色卡，或切换到右侧「世界书」管理全局世界书。'),
      );
      sec.append(emptyBox);
      container.append(sec);
      return;
    }

    const searchRow = el('div', 'stm-cw-dir-search-row');
    const searchInput = el('input', 'stm-api-input stm-compact-input stm-cw-dir-search');
    searchInput.type = 'text';
    searchInput.placeholder = '搜索角色名、标签或作者备注…';
    searchInput.value = homeDirQuery;
    searchRow.append(searchInput);
    sec.append(searchRow);

    const CHUNK_STEP = HOME_DIR_CHUNK_STEP;
    let currentFiltered = [];
    let renderedCount = 0;

    const createDirRowNode = item => {
      const isCurrent = Boolean(
        inChatSwitcher &&
          currentProfile?.active &&
          (item.key === currentEntityKey ||
            (item.kind === 'char' &&
              currentProfile.kind === 'char' &&
              String(item.chid) === String(currentProfile.chid))),
      );
      const rowBtn = el('button', `stm-cw-dir-row${isCurrent ? ' is-current' : ''}`);
      rowBtn.type = 'button';
      rowBtn.dataset.entityKey = item.key;
      if (isCurrent) {
        rowBtn.setAttribute('aria-current', 'true');
      }

      const coverBox = el('div', 'stm-cw-dir-cover');
      const firstChar = [...item.name][0] || '角';
      coverBox.append(el('span', 'stm-cw-dir-letter', firstChar));
      if (item.thumbUrl) {
        const img = el('img', 'stm-cw-dir-img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.setAttribute('data-th-color-preserve', '1');
        img.src = item.thumbUrl;
        img.addEventListener('error', () => img.remove());
        coverBox.append(img);
      }

      const mainCol = el('div', 'stm-cw-dir-main');
      const titleLine = el('div', 'stm-cw-dir-titleline');
      titleLine.append(el('strong', 'stm-cw-dir-name', item.name));
      if (item.version) {
        titleLine.append(el('span', 'stm-cw-dir-ver', item.version));
      }
      if (item.addedAt > 0) {
        const importFmt = formatSubtleImportTime(item.addedAt);
        if (importFmt.shortText) {
          const timeSpan = el('span', 'stm-subtle-import-time', importFmt.shortText);
          timeSpan.title = importFmt.fullTitle;
          titleLine.append(timeSpan);
        }
      }
      mainCol.append(titleLine);

      if (item.note) {
        mainCol.append(el('div', 'stm-cw-dir-note', item.note));
      }

      if (item.tags.length > 0) {
        const tagsLine = el('div', 'stm-cw-dir-tags');
        for (const tg of item.tags.slice(0, 5)) {
          tagsLine.append(el('span', 'stm-cw-dir-tag', tg));
        }
        if (item.tags.length > 5) {
          tagsLine.append(el('span', 'stm-cw-dir-tag is-more', `+${item.tags.length - 5}`));
        }
        mainCol.append(tagsLine);
      }

      const goSpan = isCurrent
        ? el('span', 'stm-cw-dir-current-pill', '当前')
        : el('span', 'stm-cw-dir-go', inChatSwitcher ? '切换 ›' : '进入 ›');
      rowBtn.append(coverBox, mainCol, goSpan);

      rowBtn.addEventListener('click', async () => {
        if (isCurrent) {
          charSwitcherOpen = false;
          renderBody();
          return;
        }
        if (openingEntityBusy) return;
        openingEntityBusy = true;
        rowBtn.disabled = true;
        try {
          await flushAllPendingSaves();
          charSwitcherOpen = false;
          homeDirQuery = '';
          homeDirScrollTop = 0;
          homeDirVisibleLimit = HOME_DIR_CHUNK_STEP;
          // 先收起抽屉再切卡，防止「内置正则 / 导入卡内世界书」等酒馆原生确认弹窗被抽屉遮挡
          close();
          if (item.kind === 'group') {
            const base = doc?.baseURI || globalThis.location?.href;
            const grpMod = base ? await import(new URL('scripts/group-chats.js', base).href) : null;
            if (typeof grpMod?.openGroupById === 'function') {
              await grpMod.openGroupById(item.groupId);
            } else {
              throw new Error('未找到群聊打开接口');
            }
          } else if (typeof ctx?.selectCharacterById === 'function') {
            await ctx.selectCharacterById(item.chid, { switchMenu: false });
          } else {
            throw new Error('当前酒馆未提供角色选择接口');
          }
        } catch (err) {
          toastMessage(err?.message || '打开角色失败，请稍后重试', 'warning');
          rowBtn.disabled = false;
        } finally {
          openingEntityBusy = false;
        }
      });

      return rowBtn;
    };

    const listWrap = el('div', 'stm-cw-dir-list');
    let moreBtnEl = null;

    const appendNextChunk = () => {
      if (renderedCount >= currentFiltered.length) {
        moreBtnEl?.remove();
        moreBtnEl = null;
        return;
      }
      moreBtnEl?.remove();
      moreBtnEl = null;
      const targetEnd = Math.min(currentFiltered.length, homeDirVisibleLimit);
      for (let i = renderedCount; i < targetEnd; i += 1) {
        listWrap.append(createDirRowNode(currentFiltered[i]));
      }
      renderedCount = targetEnd;

      if (renderedCount < currentFiltered.length) {
        const moreBtn = el(
          'button',
          'stm-ghost-link stm-cw-dir-more-hint',
          `已加载 ${renderedCount} / ${currentFiltered.length} 项 · 下滑自动续载或点击展开更多`,
        );
        moreBtn.type = 'button';
        moreBtn.addEventListener('click', () => {
          homeDirVisibleLimit += CHUNK_STEP;
          appendNextChunk();
        });
        moreBtnEl = moreBtn;
        listWrap.append(moreBtn);
      }
    };

    listWrap.addEventListener(
      'scroll',
      () => {
        lastBodyScrollAt = Date.now();
        homeDirScrollTop = listWrap.scrollTop || 0;
        if (
          renderedCount < currentFiltered.length &&
          listWrap.scrollHeight > 0 &&
          listWrap.scrollTop + listWrap.clientHeight >= listWrap.scrollHeight - 240
        ) {
          homeDirVisibleLimit += CHUNK_STEP;
          appendNextChunk();
        }
      },
      { passive: true },
    );

    const renderDirRows = ({ resetLimit = false } = {}) => {
      listWrap.replaceChildren();
      moreBtnEl = null;
      renderedCount = 0;
      if (resetLimit || homeDirVisibleLimit < CHUNK_STEP) {
        homeDirVisibleLimit = CHUNK_STEP;
      }
      const q = homeDirQuery.trim().toLowerCase();
      currentFiltered = q
        ? allItems.filter(
            it =>
              it.name.toLowerCase().includes(q) ||
              it.note.toLowerCase().includes(q) ||
              it.tags.some(t => t.toLowerCase().includes(q)),
          )
        : allItems;

      if (currentFiltered.length === 0) {
        listWrap.append(
          el('div', 'stm-cw-dir-empty', `没有匹配「${homeDirQuery.trim()}」的角色或群聊`),
        );
        return;
      }

      appendNextChunk();
      if (homeDirScrollTop > 0) {
        queueMicrotask(() => {
          if (listWrap.isConnected) {
            listWrap.scrollTop = homeDirScrollTop;
          }
        });
      }
    };

    searchInput.addEventListener('input', () => {
      homeDirQuery = searchInput.value;
      homeDirScrollTop = 0;
      renderDirRows({ resetLimit: true });
    });

    renderDirRows({ resetLimit: false });
    sec.append(listWrap);
    container.append(sec);

    if (homeDirScrollTop > 0) {
      queueMicrotask(() => {
        if (listWrap.isConnected) {
          listWrap.scrollTop = homeDirScrollTop;
        }
      });
    }
  }

  function buildCharQuickSwitcherBar(ctx, profile) {
    const doc = globalThis.document;
    const totalEntities =
      (Array.isArray(ctx?.characters) ? ctx.characters.length : 0) +
      (Array.isArray(ctx?.groups) ? ctx.groups.length : 0);
    if (totalEntities <= 0) return null;

    const hasModalLib =
      typeof onOpenCharLibrary === 'function' && store?.get?.()?.modules?.charLibrary !== false;
    const btn = el('button', 'stm-cw-switcher-bar');
    btn.type = 'button';
    btn.setAttribute('aria-expanded', 'false');
    btn.title = hasModalLib
      ? '不退出当前聊天，浮窗浏览角色卡库、多层文件夹整理或切换角色'
      : '不退回书架，原地搜索并快速切换其他角色或群聊';

    const left = el('span', 'stm-cw-switcher-left');
    left.append(
      createIconNode(doc, hasModalLib ? 'shelf' : 'users', 'stm-row-icon'),
      el('span', 'stm-cw-switcher-label', hasModalLib ? '角色卡库' : '切换角色 / 群聊'),
      el('span', 'stm-cw-switcher-count', `${totalEntities}`),
    );

    const right = el('span', 'stm-cw-switcher-right');
    right.append(
      el(
        'span',
        'stm-cw-switcher-hint',
        hasModalLib ? '逛卡 / 整理 / 切换' : profile?.kind === 'group' ? '选择其他对话' : '快速切换',
      ),
      createIconNode(doc, 'chevron', 'stm-cw-switcher-chevron'),
    );

    btn.append(left, right);
    btn.addEventListener('click', async () => {
      await flushAllPendingSaves();
      if (hasModalLib) {
        close();
        onOpenCharLibrary();
        return;
      }
      charSwitcherOpen = true;
      homeDirScrollTop = 0;
      renderBody();
    });
    return btn;
  }

  function renderCharTab(container) {
    const ctx = getContext?.();
    const profile = readMergedCharProfile(ctx);
    const activation = readWorldActivation();

    if (!profile.active || profile.kind === 'none') {
      charSwitcherOpen = false;
      renderHomeCharDirectoryView(container, ctx);
      return;
    }

    if (charSwitcherOpen) {
      renderHomeCharDirectoryView(container, ctx, {
        inChatSwitcher: true,
        currentProfile: profile,
      });
      return;
    }

    const switcherBar = buildCharQuickSwitcherBar(ctx, profile);
    if (switcherBar) {
      container.append(switcherBar);
    }

    if (profile.kind === 'group') {
      renderGroupProfileView(container, ctx, profile, activation);
      return;
    }

    renderSingleCharProfileView(container, ctx, profile, activation);
  }

  // ==========================================================================
  // Tab 2：「永不假生效的清爽世界书」渲染
  // ==========================================================================

  function renderWorldEntriesInto(
    listContainer,
    filterBarContainer,
    bookName,
    { preserveScroll = true, anchorUid = null, focusUid = null } = {},
  ) {
    const doc = globalThis.document;
    const scrollHost = bodyEl;
    const prevScrollTop = preserveScroll && scrollHost ? Number(scrollHost.scrollTop) || 0 : 0;
    const anchorKey =
      preserveScroll && anchorUid !== null && anchorUid !== undefined && anchorUid !== ''
        ? String(anchorUid)
        : '';
    let prevAnchorOffset = null;

    if (
      anchorKey &&
      scrollHost &&
      typeof scrollHost.getBoundingClientRect === 'function' &&
      typeof listContainer?.querySelectorAll === 'function'
    ) {
      const existingCards = listContainer.querySelectorAll('.stm-wi-entry-card');
      const anchorCard = Array.from(existingCards).find(
        node => String(node?.dataset?.entryUid ?? '') === anchorKey,
      );
      if (anchorCard && typeof anchorCard.getBoundingClientRect === 'function') {
        const hostRect = scrollHost.getBoundingClientRect();
        const cardRect = anchorCard.getBoundingClientRect();
        if (
          hostRect &&
          cardRect &&
          Number.isFinite(hostRect.top) &&
          Number.isFinite(cardRect.top) &&
          (hostRect.height > 0 || cardRect.height > 0)
        ) {
          prevAnchorOffset = cardRect.top - hostRect.top;
        }
      }
    }

    const outNodes = [];
    const commitNodes = ({ restoreScroll = preserveScroll } = {}) => {
      // 移动端 / TauriTavern WebView 在移除当前聚焦按钮时容易触发容器强制回滚到顶部，
      // 原子替换前仅对按钮/复选框轻度失焦（保留文本输入框焦点不打断打字）。
      const activeEl = doc?.activeElement;
      if (
        restoreScroll &&
        activeEl &&
        typeof listContainer?.contains === 'function' &&
        listContainer.contains(activeEl)
      ) {
        const tag = String(activeEl.tagName || '').toUpperCase();
        const inputType = String(activeEl.type || '').toLowerCase();
        if (tag === 'BUTTON' || (tag === 'INPUT' && (inputType === 'checkbox' || inputType === 'radio'))) {
          activeEl.blur?.();
        }
      }

      listContainer.replaceChildren(...outNodes);

      if (!restoreScroll || !scrollHost) return;
      if (!anchorKey && prevScrollTop <= 0) return;

      let lockedScrollTop = prevScrollTop;
      const applyScrollAnchor = () => {
        if (!scrollHost) return;
        // 若 WebView / Android 引擎在帧间暴力将 scrollTop 归零，先还原到已锁定位置再做几何纠偏
        if (lockedScrollTop > 0 && (Number(scrollHost.scrollTop) || 0) === 0) {
          scrollHost.scrollTop = lockedScrollTop;
        }
        if (
          anchorKey &&
          prevAnchorOffset !== null &&
          typeof scrollHost.getBoundingClientRect === 'function' &&
          typeof listContainer?.querySelectorAll === 'function'
        ) {
          const nextCards = listContainer.querySelectorAll('.stm-wi-entry-card');
          const nextAnchorCard = Array.from(nextCards).find(
            node => String(node?.dataset?.entryUid ?? '') === anchorKey,
          );
          if (nextAnchorCard && typeof nextAnchorCard.getBoundingClientRect === 'function') {
            const hostRect = scrollHost.getBoundingClientRect();
            const cardRect = nextAnchorCard.getBoundingClientRect();
            if (
              hostRect &&
              cardRect &&
              Number.isFinite(hostRect.top) &&
              Number.isFinite(cardRect.top)
            ) {
              const delta = cardRect.top - hostRect.top - prevAnchorOffset;
              const currentTop = Number(scrollHost.scrollTop) || 0;
              const nextTop = Math.max(0, currentTop + delta);
              scrollHost.scrollTop = nextTop;
              lockedScrollTop = nextTop;
              return;
            }
          }
        }
        if (lockedScrollTop > 0) {
          scrollHost.scrollTop = lockedScrollTop;
        }
      };

      applyScrollAnchor();

      const req = globalThis.requestAnimationFrame;
      if (typeof req === 'function') {
        req(() => {
          if (!isOpen || !scrollHost || !listContainer?.isConnected || pointerInsideDown) return;
          applyScrollAnchor();
          req(() => {
            if (!isOpen || !scrollHost || !listContainer?.isConnected || pointerInsideDown) return;
            applyScrollAnchor();
          });
        });
      }
    };

    if (loadingBookName === bookName && loadedBookName !== bookName) {
      outNodes.push(el('div', 'stm-cw-empty-inline', `正在读取世界书「${bookName}」…`));
      commitNodes({ restoreScroll: false });
      return;
    }

    if (!loadedBookData || loadedBookName !== bookName) {
      outNodes.push(el('div', 'stm-cw-empty-inline', '正在准备世界书数据…'));
      commitNodes({ restoreScroll: false });
      return;
    }

    const stats = readWorldInfoEntries(loadedBookData);
    const liveEntryUidSet = new Set(stats.entries.map(entry => String(entry.uid)));
    for (const selectedUid of Array.from(wiSelectedEntryUids)) {
      if (!liveEntryUidSet.has(selectedUid)) {
        wiSelectedEntryUids.delete(selectedUid);
      }
    }
    if (stats.totalCount === 0 && wiBatchMode) {
      wiBatchMode = false;
      wiSelectedEntryUids.clear();
      confirmBatchDeleteWiEntries = false;
      confirmBatchDoubleRecAction = '';
    }
    const wiGroupState = readWorldInfoEntryGroups(loadedBookData, { getContext, bookName });
    const wiHasGroups = wiGroupState.groups.length > 0;
    const isPtEntryGroups = wiGroupState.source === 'presetTransfer';
    const isWboEntryGroups = wiGroupState.source === 'worldbookOrganizer';
    const isExternalEntryGroups = isPtEntryGroups || isWboEntryGroups;

    // 同步筛选胶囊计数 + 轻巧「分组」入口胶囊
    if (filterBarContainer) {
      filterBarContainer.replaceChildren();
      const filters = [
        { id: 'all', label: `全部 (${stats.totalCount})`, dotClass: '' },
        { id: 'constant', label: `一直生效 (${stats.constantCount})`, dotClass: 'is-constant' },
        { id: 'keyword', label: `提到词触发 (${stats.keywordCount})`, dotClass: 'is-keyword' },
        { id: 'disabled', label: `已停用 (${stats.disabledCount})`, dotClass: '' },
      ];
      for (const f of filters) {
        const pill = el(
          'button',
          `stm-cw-filter-pill${wiFilterMode === f.id ? ' is-active' : ''}`,
        );
        pill.type = 'button';
        if (f.dotClass) {
          pill.append(el('span', `stm-wi-dot ${f.dotClass}`));
        }
        pill.append(el('span', '', f.label));
        pill.addEventListener('click', () => {
          if (wiFilterMode === f.id) return;
          wiFilterMode = f.id;
          wiCurrentPage = 1;
          wiGroupPages.clear();
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
            preserveScroll: false,
          });
        });
        filterBarContainer.append(pill);
      }

      const currentSortMode = getWorldStudioState().entrySortMode || 'default';
      const sortSelect = el(
        'select',
        `stm-cw-filter-pill stm-wi-sort-select${currentSortMode !== 'default' ? ' is-active' : ''}`,
      );
      sortSelect.title = '切换当前世界书条目的展示排序（仅影响阅读顺序，不修改世界书原文件）';
      sortSelect.setAttribute('aria-label', '世界书条目排序方式');
      for (const optDef of WORLD_ENTRY_SORT_OPTIONS) {
        const opt = el('option', '', optDef.label);
        opt.value = optDef.id;
        opt.selected = currentSortMode === optDef.id;
        sortSelect.append(opt);
      }
      sortSelect.addEventListener('change', () => {
        wiCurrentPage = 1;
        wiGroupPages.clear();
        updateWorldStudioState({ entrySortMode: sortSelect.value || 'default' });
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
          preserveScroll: false,
        });
      });
      filterBarContainer.append(sortSelect);

      const currentPageSize = getWorldStudioState().entryPageSize || 0;
      const pageSizeSelect = el(
        'select',
        `stm-cw-filter-pill stm-wi-pagesize-select${currentPageSize > 0 ? ' is-active' : ''}`,
      );
      pageSizeSelect.title =
        '限制每页展示的世界书条目数量（全局记住）；条目较多的大世界书切至 25 / 50 / 100 条每页可显著减轻卡顿';
      pageSizeSelect.setAttribute('aria-label', '世界书每页显示条数');
      for (const pOpt of WI_PAGE_SIZE_OPTIONS) {
        const opt = el('option', '', pOpt.label);
        opt.value = String(pOpt.value);
        opt.selected = currentPageSize === pOpt.value;
        pageSizeSelect.append(opt);
      }
      pageSizeSelect.addEventListener('change', () => {
        const nextSize = [0, 25, 50, 100].includes(Number(pageSizeSelect.value))
          ? Number(pageSizeSelect.value)
          : 0;
        wiCurrentPage = 1;
        wiGroupPages.clear();
        updateWorldStudioState({ entryPageSize: nextSize });
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
          preserveScroll: false,
        });
      });
      filterBarContainer.append(pageSizeSelect);

      const worldOrderLocked = Boolean(store.get()?.worldOrderLocked);
      const lockOrderPill = el(
        'button',
        `stm-cw-filter-pill stm-wi-lock-btn${worldOrderLocked ? ' is-locked is-active' : ''}`,
      );
      lockOrderPill.type = 'button';
      lockOrderPill.dataset.worldOrderLock = '1';
      lockOrderPill.setAttribute('aria-pressed', String(worldOrderLocked));
      lockOrderPill.title = worldOrderLocked
        ? '已锁定世界书条目排序（隐藏拖拽抓手与分组上下移键，不影响开关与编辑）；点击解锁'
        : '锁定世界书条目排序（隐藏拖拽抓手与分组上下移键，防止手机误触拖乱顺序）';
      lockOrderPill.append(
        createIconNode(doc, worldOrderLocked ? 'lock' : 'unlock', 'stm-inline-svg'),
        el('span', '', worldOrderLocked ? '已锁序' : '锁排序'),
      );
      lockOrderPill.addEventListener('click', () => {
        const nextLocked = !Boolean(store.get()?.worldOrderLocked);
        if (nextLocked) {
          cancelWiEntryDrag();
        }
        store.update({ worldOrderLocked: nextLocked }, { silent: true });
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
      });
      filterBarContainer.append(lockOrderPill);

      const groupTogglePill = el(
        'button',
        `stm-cw-filter-pill stm-wi-group-btn${wiGroupManageOpen ? ' is-active' : ''}`,
        wiHasGroups ? `分组 (${wiGroupState.groups.length})` : '分组',
      );
      groupTogglePill.type = 'button';
      groupTogglePill.title = '新建或整理世界书条目折叠分组（仅视图归类，不触碰原生互斥组）';
      groupTogglePill.addEventListener('click', () => {
        wiGroupManageOpen = !wiGroupManageOpen;
        renamingWiGroupId = '';
        confirmDeleteWiGroupId = '';
        creatingWiSubgroupParentId = '';
        newWiSubgroupDraft = '';
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
      });
      filterBarContainer.append(groupTogglePill);

      if (stats.totalCount > 0) {
        const batchTogglePill = el(
          'button',
          `stm-cw-filter-pill stm-wi-batch-btn${wiBatchMode ? ' is-active' : ''}`,
          wiBatchMode ? '完成' : '多选',
        );
        batchTogglePill.type = 'button';
        batchTogglePill.setAttribute('aria-label', wiBatchMode ? '退出多选' : '多选');
        batchTogglePill.title = wiBatchMode
          ? '点击退出多选模式'
          : '多选世界书条目进行批量启用、批量禁用、批量变绿灯/蓝灯、批量开/关双递归、批量分组、跨书搬运、缝进预设或批量删除';
        batchTogglePill.addEventListener('click', () => {
          wiBatchMode = !wiBatchMode;
          confirmBatchDeleteWiEntries = false;
          confirmBatchDoubleRecAction = '';
          wiBatchCreateGroupOpen = false;
          wiBatchNewGroupDraft = '';
          if (!wiBatchMode) {
            wiTransferPanelOpen = false;
            wiSelectedEntryUids.clear();
          }
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        filterBarContainer.append(batchTogglePill);

        const transferQuickPill = el(
          'button',
          `stm-cw-filter-pill stm-wi-transfer-pill${wiTransferPanelOpen ? ' is-active' : ''}`,
          wiTransferPanelOpen ? '收起缝合 ▴' : '缝合 / 搬运',
        );
        transferQuickPill.type = 'button';
        transferQuickPill.title = '批量勾选条目复制到/剪切挪移到另一本世界书，或直接缝进当前预设';
        transferQuickPill.addEventListener('click', () => {
          if (wiTransferPanelOpen) {
            wiTransferPanelOpen = false;
            if (wiSelectedEntryUids.size === 0) {
              wiBatchMode = false;
            }
          } else {
            wiBatchMode = true;
            wiTransferPanelOpen = true;
            confirmBatchDeleteWiEntries = false;
            confirmBatchDoubleRecAction = '';
            wiBatchCreateGroupOpen = false;
          }
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        filterBarContainer.append(transferQuickPill);

        const findReplacePill = el(
          'button',
          `stm-cw-filter-pill stm-fr-trigger-btn${worldFindReplacePanel.isOpen() ? ' is-active' : ''}`,
        );
        findReplacePill.type = 'button';
        findReplacePill.setAttribute('aria-expanded', String(worldFindReplacePanel.isOpen()));
        findReplacePill.title = '在当前世界书全部条目的正文、标题与关键词中一键查找、高亮预览并批量替换（支持一键撤回）';
        findReplacePill.append(
          createIconNode(doc, 'repeat', 'stm-inline-svg'),
          el('span', '', '查找替换'),
        );
        findReplacePill.addEventListener('click', () => {
          const nextOpen = worldFindReplacePanel.toggle();
          findReplacePill.classList.toggle('is-active', nextOpen);
          findReplacePill.setAttribute('aria-expanded', String(nextOpen));
          if (liveRefs.wiFindReplaceSlotEl) {
            worldFindReplacePanel.mountInto(liveRefs.wiFindReplaceSlotEl, { focusFind: nextOpen });
          }
        });
        liveRefs.wiFindReplaceBtnEl = findReplacePill;
        filterBarContainer.append(findReplacePill);

        const wiShowTokensNow = Boolean(getWorldStudioState().showEntryTokens);
        const wiTokenTogglePill = el(
          'button',
          `stm-cw-filter-pill stm-wi-token-toggle-btn${wiShowTokensNow ? ' is-active' : ''}`,
          'Token',
        );
        wiTokenTogglePill.type = 'button';
        wiTokenTogglePill.setAttribute('aria-pressed', String(wiShowTokensNow));
        wiTokenTogglePill.title = wiShowTokensNow
          ? '点击隐藏世界书每条条目的单条 Token 显示（记住开关）'
          : '点击在每条世界书条目右侧显示单条 Token 估算并支持按占用降序（记住开关）';
        wiTokenTogglePill.addEventListener('click', () => {
          const nextShow = !Boolean(getWorldStudioState().showEntryTokens);
          if (!nextShow) {
            wiTokenSortDesc = false;
          }
          updateWorldStudioState({ showEntryTokens: nextShow });
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        filterBarContainer.append(wiTokenTogglePill);

        if (wiLastDoubleRecUndo && wiLastDoubleRecUndo.bookName === bookName) {
          const undoDoubleRecPill = el(
            'button',
            'stm-cw-filter-pill stm-wi-rec-undo-pill',
            '撤销双递归',
          );
          undoDoubleRecPill.type = 'button';
          undoDoubleRecPill.title = `一键撤销刚才对「${bookName}」${wiLastDoubleRecUndo.count} 条条目的批量${wiLastDoubleRecUndo.enabled ? '开启' : '关闭'}双递归，恢复每条原本的递归设置`;
          undoDoubleRecPill.addEventListener('click', () => {
            if (!wiLastDoubleRecUndo || wiLastDoubleRecUndo.bookName !== bookName) return;
            const snap = wiLastDoubleRecUndo;
            const res = restoreWorldInfoEntriesDoubleRecursion(loadedBookData, snap.previousStates);
            if (res.ok) {
              wiLastDoubleRecUndo = null;
              confirmBatchDoubleRecAction = '';
              worldAutoSaver.schedule(bookName, loadedBookData);
              toastMessage(`已撤销刚才的批量双递归，还原 ${res.restoredCount} 条条目各自的原始设置`, 'success');
              renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            }
          });
          filterBarContainer.append(undoDoubleRecPill);
        }

        if (wiLastTransferUndo) {
          const undoTransferPill = el(
            'button',
            'stm-cw-filter-pill stm-wi-transfer-undo-pill',
            wiTransferBusy ? '撤销中…' : '撤销上次搬运',
          );
          undoTransferPill.type = 'button';
          undoTransferPill.disabled = wiTransferBusy;
          undoTransferPill.title = `一键撤销最近一次将「${wiLastTransferUndo.sourceBookName}」的 ${wiLastTransferUndo.addedCount} 条条目${wiLastTransferUndo.mode === 'move' ? '挪移' : '复制'}至「${wiLastTransferUndo.targetBookName}」`;
          undoTransferPill.addEventListener('click', async () => {
            if (!wiLastTransferUndo || wiTransferBusy) return;
            const token = wiLastTransferUndo;
            wiTransferBusy = true;
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            try {
              await flushAllPendingSaves();
              const res = await undoWorldInfoTransfer(token, { getContext, doc });
              if (res?.ok) {
                wiLastTransferUndo = null;
                if (token.sourceBookName === bookName && res.restoredSourceData) {
                  loadedBookData = res.restoredSourceData;
                } else if (token.targetBookName === bookName) {
                  if (token.targetWasNew) {
                    loadedBookData = null;
                    loadedBookName = '';
                    selectedWorldBook = token.sourceBookName;
                  } else if (token.targetSnapshot) {
                    loadedBookData = structuredClone(token.targetSnapshot);
                  }
                }
                await refreshHostWorldInfoList({ getContext, doc }).catch(() => {});
                toastMessage(
                  `已撤销跨世界书搬运，还原「${token.sourceBookName}」与「${token.targetBookName}」`,
                  'success',
                );
                renderBody();
              } else {
                toastMessage('撤销搬运失败，快照不可用', 'warning');
              }
            } catch (err) {
              toastMessage(err?.message || '撤销搬运失败', 'warning');
            } finally {
              wiTransferBusy = false;
              if (isOpen) renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            }
          });
          filterBarContainer.append(undoTransferPill);
        }

        if (wiLastPresetStitchUndo) {
          const undoPresetPill = el(
            'button',
            'stm-cw-filter-pill stm-wi-preset-undo-pill',
            wiTransferBusy ? '撤销中…' : '撤销缝进预设',
          );
          undoPresetPill.type = 'button';
          undoPresetPill.disabled = wiTransferBusy;
          undoPresetPill.title = `一键恢复缝入前「${wiLastPresetStitchUndo.presetName || '当前预设'}」的状态`;
          undoPresetPill.addEventListener('click', async () => {
            if (!wiLastPresetStitchUndo || wiTransferBusy) return;
            const snap = wiLastPresetStitchUndo;
            wiTransferBusy = true;
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            try {
              const res = await applyPresetSnapshotToHost(snap, {
                getContext,
                persistToFile: true,
                doc,
              });
              if (res?.ok) {
                wiLastPresetStitchUndo = null;
                toastMessage(`已撤销并还原预设「${snap.presetName || '当前预设'}」`, 'success');
              } else {
                toastMessage('撤销缝入预设失败', 'warning');
              }
            } finally {
              wiTransferBusy = false;
              if (isOpen) renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            }
          });
          filterBarContainer.append(undoPresetPill);
        }
      }

      // 即使删光全部条目 (stats.totalCount === 0)，顶部「撤回」胶囊仍保持常驻可救回
      const wiUndoSteps = getWorldUndoStepsForBook(bookName);
      const wiEditUndoPill = el('button', 'stm-cw-filter-pill stm-wi-edit-undo-pill');
      wiEditUndoPill.type = 'button';
      wiEditUndoPill.hidden = wiUndoSteps.length === 0;
      const wiUndoLabel = el('span', '', `撤回 (${wiUndoSteps.length})`);
      wiEditUndoPill.append(createIconNode(doc, 'undo', 'stm-inline-svg'), wiUndoLabel);
      const latestWiStep = wiUndoSteps[wiUndoSteps.length - 1];
      wiEditUndoPill.title = latestWiStep
        ? `点击撤回上一步：${latestWiStep.label}（最多保留最近 ${MAX_WI_EDIT_UNDO_STEPS} 步修改）`
        : '暂无可撤回修改';
      wiEditUndoPill.addEventListener('click', () => {
        undoLastWorldEdit(bookName, listContainer, filterBarContainer);
      });
      liveRefs.wiEditUndoPillEl = wiEditUndoPill;
      liveRefs.wiEditUndoLabelEl = wiUndoLabel;
      filterBarContainer.append(wiEditUndoPill);
    }

    if (worldFindReplacePanel.isOpen() && liveRefs.wiFindReplaceSlotEl) {
      worldFindReplacePanel.mountInto(liveRefs.wiFindReplaceSlotEl);
    }

    // 轻量世界书条目分组管理条（按需展开，支持一级分组与二级嵌套子分组）
    const topLevelWiGroupsForSelect = isExternalEntryGroups
      ? []
      : wiGroupState.groups.filter(g => !g.parentId);

    if (wiGroupManageOpen) {
      const gBar = el('div', 'stm-entry-group-bar');
      const gInput = el('input', 'stm-cw-input stm-entry-group-input');
      gInput.type = 'text';
      gInput.placeholder = topLevelWiGroupsForSelect.length > 0
        ? '输入分组或子分组名（可选上级父分组）…'
        : '输入世界书分组名（如：主要人物 / 势力地点）…';
      gInput.value = newWiGroupDraft;
      gInput.addEventListener('input', () => {
        newWiGroupDraft = gInput.value;
      });

      if (newWiGroupParentId && !topLevelWiGroupsForSelect.some(g => g.id === newWiGroupParentId)) {
        newWiGroupParentId = '';
      }

      let parentSelect = null;
      if (topLevelWiGroupsForSelect.length > 0) {
        parentSelect = el('select', 'stm-cw-mini-select stm-wi-group-parent-select');
        parentSelect.title = '选择创建为一级顶级分组，或归属到某个父分组下作为二级子分组';
        parentSelect.setAttribute('aria-label', '上级分组');
        const rootOpt = el('option', '', '顶级分组');
        rootOpt.value = '';
        rootOpt.selected = !newWiGroupParentId;
        parentSelect.append(rootOpt);
        for (const pg of topLevelWiGroupsForSelect) {
          const opt = el('option', '', `归于：${pg.name}`);
          opt.value = pg.id;
          opt.selected = newWiGroupParentId === pg.id;
          parentSelect.append(opt);
        }
        parentSelect.addEventListener('change', () => {
          newWiGroupParentId = parentSelect.value || '';
        });
      }

      const doCreateWiGroup = () => {
        const clean = String(newWiGroupDraft || gInput.value || '').trim();
        if (!clean) {
          toastMessage('请先输入分组名称', 'warning');
          return;
        }
        const selectedParentId = parentSelect ? parentSelect.value || '' : '';
        const res = createWorldInfoEntryGroup(loadedBookData, clean, {
          parentId: selectedParentId,
        });
        if (res.ok) {
          newWiGroupDraft = '';
          worldAutoSaver.schedule(bookName, loadedBookData);
          if (res.group?.parentId) {
            const pObj = topLevelWiGroupsForSelect.find(pg => pg.id === res.group.parentId);
            toastMessage(
              `已在「${pObj?.name || '父分组'}」下新建子分组「${res.group.name}」`,
              'success',
            );
          } else {
            toastMessage(`已新建世界书分组「${res.group.name}」`, 'success');
          }
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        }
      };

      gInput.addEventListener('keydown', evt => {
        if (evt.key === 'Enter' && !evt.isComposing) {
          evt.preventDefault();
          doCreateWiGroup();
        }
      });

      const createBtn = el(
        'button',
        'stm-cw-mini-btn stm-wi-group-create-btn',
        newWiGroupParentId ? '+ 新建子组' : '+ 新建分组',
      );
      createBtn.type = 'button';
      createBtn.addEventListener('click', doCreateWiGroup);

      if (parentSelect) {
        parentSelect.addEventListener('change', () => {
          createBtn.textContent = parentSelect.value ? '+ 新建子组' : '+ 新建分组';
        });
      }

      const barActions = el('div', 'stm-entry-group-bar-actions');
      if (wiHasGroups) {
        const expAllBtn = el('button', 'stm-ghost-link', '全部展开');
        expAllBtn.type = 'button';
        expAllBtn.addEventListener('click', () => {
          if (isExternalEntryGroups) {
            for (const g of wiGroupState.groups) {
              ptWiEntryCollapseState.set(`${bookName}::${g.id}`, false);
            }
          } else {
            setAllWorldInfoEntryGroupsCollapsed(loadedBookData, false);
            worldAutoSaver.schedule(bookName, loadedBookData);
          }
          ungroupedWiCollapsed = false;
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        const colAllBtn = el('button', 'stm-ghost-link', '全部收起');
        colAllBtn.type = 'button';
        colAllBtn.addEventListener('click', () => {
          if (isExternalEntryGroups) {
            for (const g of wiGroupState.groups) {
              ptWiEntryCollapseState.set(`${bookName}::${g.id}`, true);
            }
          } else {
            setAllWorldInfoEntryGroupsCollapsed(loadedBookData, true);
            worldAutoSaver.schedule(bookName, loadedBookData);
          }
          ungroupedWiCollapsed = true;
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        barActions.append(expAllBtn, colAllBtn);
      }

      if (parentSelect) {
        gBar.append(gInput, parentSelect, createBtn, barActions);
      } else {
        gBar.append(gInput, createBtn, barActions);
      }
      outNodes.push(gBar);
    }

    const wiShowEntryTokens = Boolean(getWorldStudioState().showEntryTokens);
    const wiTokenStats = wiShowEntryTokens ? computeWorldBookTokenStats(stats.entries) : null;
    const sortingByWiTokens = Boolean(wiShowEntryTokens && wiTokenSortDesc);

    if (wiShowEntryTokens && wiTokenStats && stats.totalCount > 0) {
      const tokBar = el('div', 'stm-prompt-token-bar stm-wi-token-bar');
      const tokLeft = el('div', 'stm-prompt-token-bar-left');
      tokLeft.append(
        el(
          'span',
          'stm-prompt-token-bar-label',
          `约 ${wiTokenStats.totalTokens.toLocaleString()}t（已启 ${wiTokenStats.enabledTokens.toLocaleString()}t）`,
        ),
      );

      const sortOrigBtn = el(
        'button',
        `stm-mini-pill stm-prompt-token-sort-btn${!wiTokenSortDesc ? ' is-active' : ''}`,
        '原顺序',
      );
      sortOrigBtn.type = 'button';
      sortOrigBtn.addEventListener('click', () => {
        if (!wiTokenSortDesc) return;
        wiTokenSortDesc = false;
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
      });

      const sortDescBtn = el(
        'button',
        `stm-mini-pill stm-prompt-token-sort-btn${wiTokenSortDesc ? ' is-active' : ''}`,
        '按占用降序',
      );
      sortDescBtn.type = 'button';
      sortDescBtn.title = '按单条 Token 从大到小临时排列方便筛选减负（不修改世界书原顺序）';
      sortDescBtn.addEventListener('click', () => {
        if (wiTokenSortDesc) return;
        wiTokenSortDesc = true;
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
      });

      tokLeft.append(sortOrigBtn, sortDescBtn);

      const tokHideBtn = el('button', 'stm-ghost-link stm-prompt-token-close-btn', '隐藏');
      tokHideBtn.type = 'button';
      tokHideBtn.addEventListener('click', () => {
        wiTokenSortDesc = false;
        updateWorldStudioState({ showEntryTokens: false });
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
      });

      tokBar.append(tokLeft, tokHideBtn);
      outNodes.push(tokBar);
    }

    const filteredEntries = filterWorldInfoEntries(stats.entries, {
      query: wiSearchQuery,
      filterMode: wiFilterMode,
    });
    const baseSortedEntries = sortWorldInfoEntries(
      filteredEntries,
      getWorldStudioState().entrySortMode,
    );
    const visibleEntries = sortingByWiTokens
      ? [...baseSortedEntries].sort((a, b) => {
          const ta = wiTokenStats?.byUid?.get(String(a.uid)) || 0;
          const tb = wiTokenStats?.byUid?.get(String(b.uid)) || 0;
          return tb - ta;
        })
      : baseSortedEntries;

    if (wiBatchMode && stats.totalCount > 0) {
      const visibleUidKeys = visibleEntries.map(item => String(item.uid));
      const allVisibleSelected =
        visibleUidKeys.length > 0 && visibleUidKeys.every(k => wiSelectedEntryUids.has(k));
      const selCount = wiSelectedEntryUids.size;

      const batchBar = el('div', 'stm-wi-batch-bar');
      const batchLeft = el('div', 'stm-wi-batch-group stm-wi-batch-lead');

      if (visibleUidKeys.length > 0) {
        const selectAllBtn = el(
          'button',
          'stm-cw-mini-btn stm-wi-batch-select-all',
          allVisibleSelected
            ? `取消全选 (${visibleUidKeys.length})`
            : `全选 (${visibleUidKeys.length})`,
        );
        selectAllBtn.type = 'button';
        selectAllBtn.addEventListener('click', () => {
          confirmBatchDeleteWiEntries = false;
          confirmBatchDoubleRecAction = '';
          if (allVisibleSelected) {
            for (const k of visibleUidKeys) wiSelectedEntryUids.delete(k);
          } else {
            for (const k of visibleUidKeys) wiSelectedEntryUids.add(k);
          }
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        batchLeft.append(selectAllBtn);
      }

      if (selCount > 0) {
        batchLeft.append(el('span', 'stm-wi-batch-count', `已选 ${selCount} 条`));
        const clearBtn = el('button', 'stm-ghost-link stm-wi-batch-clear', '清空');
        clearBtn.type = 'button';
        clearBtn.addEventListener('click', () => {
          wiSelectedEntryUids.clear();
          confirmBatchDeleteWiEntries = false;
          confirmBatchDoubleRecAction = '';
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        batchLeft.append(clearBtn);
      }

      const batchRight = el('div', 'stm-wi-batch-group stm-wi-batch-actions');

      const enableBtn = el('button', 'stm-cw-mini-btn stm-wi-batch-enable-btn', '启用');
      enableBtn.type = 'button';
      enableBtn.disabled = selCount === 0;
      enableBtn.title = '批量启用已选世界书条目';
      enableBtn.addEventListener('click', () => {
        if (wiSelectedEntryUids.size === 0) return;
        confirmBatchDeleteWiEntries = false;
        confirmBatchDoubleRecAction = '';
        const targetUids = Array.from(wiSelectedEntryUids);
        const res = batchSetWorldInfoEntriesEnabled(loadedBookData, targetUids, true);
        if (res.ok) {
          worldAutoSaver.schedule(bookName, loadedBookData);
          toastMessage(`已批量启用 ${res.updatedCount} 条世界书条目`, 'success');
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        }
      });

      const disableBtn = el('button', 'stm-cw-mini-btn stm-wi-batch-disable-btn', '禁用');
      disableBtn.type = 'button';
      disableBtn.disabled = selCount === 0;
      disableBtn.title = '批量禁用已选世界书条目';
      disableBtn.addEventListener('click', () => {
        if (wiSelectedEntryUids.size === 0) return;
        confirmBatchDeleteWiEntries = false;
        confirmBatchDoubleRecAction = '';
        const targetUids = Array.from(wiSelectedEntryUids);
        const res = batchSetWorldInfoEntriesEnabled(loadedBookData, targetUids, false);
        if (res.ok) {
          worldAutoSaver.schedule(bookName, loadedBookData);
          toastMessage(`已批量禁用 ${res.updatedCount} 条世界书条目`, 'success');
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        }
      });

      const toKeywordBtn = el('button', 'stm-cw-mini-btn stm-wi-batch-keyword-btn');
      toKeywordBtn.type = 'button';
      toKeywordBtn.disabled = selCount === 0;
      toKeywordBtn.title = '将已选条目批量设为「提到词触发（绿灯）」';
      toKeywordBtn.append(el('span', 'stm-wi-dot is-keyword'), el('span', '', '绿灯'));
      toKeywordBtn.addEventListener('click', () => {
        if (wiSelectedEntryUids.size === 0) return;
        confirmBatchDeleteWiEntries = false;
        confirmBatchDoubleRecAction = '';
        const targetUids = Array.from(wiSelectedEntryUids);
        const res = batchSetWorldInfoEntriesTriggerMode(loadedBookData, targetUids, 'keyword');
        if (res.ok) {
          worldAutoSaver.schedule(bookName, loadedBookData);
          if (res.missingKeysCount > 0) {
            toastMessage(
              `已批量设为绿灯（${res.updatedCount} 条），其中 ${res.missingKeysCount} 条暂无触发词，记得展开补充关键词`,
              'info',
            );
          } else {
            toastMessage(`已批量将 ${res.updatedCount} 条条目设为绿灯（提到词触发）`, 'success');
          }
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        }
      });

      const toConstantBtn = el('button', 'stm-cw-mini-btn stm-wi-batch-constant-btn');
      toConstantBtn.type = 'button';
      toConstantBtn.disabled = selCount === 0;
      toConstantBtn.title = '将已选条目批量设为「一直生效（蓝灯）」';
      toConstantBtn.append(el('span', 'stm-wi-dot is-constant'), el('span', '', '蓝灯'));
      toConstantBtn.addEventListener('click', () => {
        if (wiSelectedEntryUids.size === 0) return;
        confirmBatchDeleteWiEntries = false;
        confirmBatchDoubleRecAction = '';
        const targetUids = Array.from(wiSelectedEntryUids);
        const res = batchSetWorldInfoEntriesTriggerMode(loadedBookData, targetUids, 'constant');
        if (res.ok) {
          worldAutoSaver.schedule(bookName, loadedBookData);
          toastMessage(`已批量将 ${res.updatedCount} 条条目设为蓝灯（一直生效）`, 'success');
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        }
      });

      batchRight.append(enableBtn, disableBtn, toKeywordBtn, toConstantBtn);

      if (confirmBatchDoubleRecAction && selCount > 0) {
        const nextEnabled = confirmBatchDoubleRecAction === 'enable';
        const confirmRecBtn = el(
          'button',
          'stm-cw-mini-btn is-confirm stm-wi-batch-rec-confirm-btn',
          nextEnabled ? `确认开双递归 (${selCount})` : `确认关双递归 (${selCount})`,
        );
        confirmRecBtn.type = 'button';
        confirmRecBtn.title = nextEnabled
          ? `确认将已选 ${selCount} 条条目全部设为「不可递归 + 防止进一步递归」（改后支持一键撤销恢复原设置）`
          : `确认关闭已选 ${selCount} 条条目的双递归开关（改后支持一键撤销恢复原设置）`;
        confirmRecBtn.addEventListener('click', () => {
          const targetUids = Array.from(wiSelectedEntryUids);
          const res = batchSetWorldInfoEntriesDoubleRecursion(
            loadedBookData,
            targetUids,
            nextEnabled,
          );
          confirmBatchDoubleRecAction = '';
          if (res.ok) {
            if (res.previousStates.length > 0) {
              wiLastDoubleRecUndo = {
                bookName,
                enabled: nextEnabled,
                count: res.updatedCount,
                previousStates: res.previousStates,
              };
            }
            worldAutoSaver.schedule(bookName, loadedBookData);
            toastMessage(
              nextEnabled
                ? `已为 ${res.updatedCount} 条条目开启双递归（误点可随时点上方「撤销双递归」还原）`
                : `已为 ${res.updatedCount} 条条目关闭双递归（误点可随时点上方「撤销双递归」还原）`,
              'success',
            );
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
          }
        });
        const cancelRecBtn = el(
          'button',
          'stm-cw-mini-btn stm-wi-batch-rec-cancel-btn',
          '取消',
        );
        cancelRecBtn.type = 'button';
        cancelRecBtn.addEventListener('click', () => {
          confirmBatchDoubleRecAction = '';
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        batchRight.append(confirmRecBtn, cancelRecBtn);
      } else {
        const recOnBtn = el(
          'button',
          'stm-cw-mini-btn stm-wi-batch-rec-on-btn',
          '开双递归',
        );
        recOnBtn.type = 'button';
        recOnBtn.disabled = selCount === 0;
        recOnBtn.title = '将已选条目批量开启「不可递归 + 防止进一步递归」（需二次确认，支持一键撤销）';
        recOnBtn.addEventListener('click', () => {
          if (wiSelectedEntryUids.size === 0) return;
          confirmBatchDeleteWiEntries = false;
          confirmBatchDoubleRecAction = 'enable';
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });

        const recOffBtn = el(
          'button',
          'stm-cw-mini-btn stm-wi-batch-rec-off-btn',
          '关双递归',
        );
        recOffBtn.type = 'button';
        recOffBtn.disabled = selCount === 0;
        recOffBtn.title = '将已选条目批量关闭「不可递归 + 防止进一步递归」（需二次确认，支持一键撤销）';
        recOffBtn.addEventListener('click', () => {
          if (wiSelectedEntryUids.size === 0) return;
          confirmBatchDeleteWiEntries = false;
          confirmBatchDoubleRecAction = 'disable';
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });

        batchRight.append(recOnBtn, recOffBtn);
      }

      if (!isExternalEntryGroups) {
        const batchGroupSelect = el('select', 'stm-cw-mini-select stm-wi-batch-group-select');
        batchGroupSelect.disabled = selCount === 0;
        batchGroupSelect.title = '将已选条目一键移入指定分组、新建分组或移出分组';
        batchGroupSelect.setAttribute('aria-label', '批量分组');

        const phOpt = el('option', '', '分组…');
        phOpt.value = '__placeholder__';
        phOpt.selected = true;
        batchGroupSelect.append(phOpt);

        const orderedBatchOpts = buildOrderedWorldInfoEntryGroupOptions(wiGroupState);
        for (const gOpt of orderedBatchOpts) {
          const opt = el(
            'option',
            '',
            gOpt.depth > 0 ? `移入：↳ ${gOpt.displayPath}` : `移入：${gOpt.displayPath}`,
          );
          opt.value = gOpt.id;
          batchGroupSelect.append(opt);
        }

        if (wiHasGroups) {
          const unOpt = el('option', '', '移出分组（未分组）');
          unOpt.value = '__ungrouped__';
          batchGroupSelect.append(unOpt);
        }

        const createOpt = el('option', '', '+ 新建分组并移入…');
        createOpt.value = '__create_new__';
        batchGroupSelect.append(createOpt);

        batchGroupSelect.addEventListener('change', () => {
          const val = batchGroupSelect.value;
          if (!val || val === '__placeholder__' || wiSelectedEntryUids.size === 0) return;
          confirmBatchDeleteWiEntries = false;
          confirmBatchDoubleRecAction = '';
          if (val === '__create_new__') {
            wiBatchCreateGroupOpen = true;
            batchGroupSelect.value = '__placeholder__';
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            return;
          }
          const targetGid = val === '__ungrouped__' ? '' : val;
          const targetUids = Array.from(wiSelectedEntryUids);
          const res = batchAssignWorldInfoEntriesToGroup(loadedBookData, targetUids, targetGid);
          if (res.ok) {
            wiBatchCreateGroupOpen = false;
            if (targetGid) {
              setWorldInfoEntryGroupCollapsed(loadedBookData, targetGid, false, {
                expandAncestors: true,
              });
            }
            worldAutoSaver.schedule(bookName, loadedBookData);
            if (targetGid) {
              const targetGrp = orderedBatchOpts.find(g => g.id === targetGid);
              toastMessage(
                `已将 ${res.updatedCount} 条条目归入分组「${targetGrp?.displayPath || ''}」`,
                'success',
              );
            } else {
              toastMessage(`已将 ${res.updatedCount} 条条目移出分组`, 'success');
            }
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
          }
        });

        batchRight.append(batchGroupSelect);
      }

      const toBookBtn = el(
        'button',
        `stm-cw-mini-btn stm-wi-batch-transfer-btn${wiTransferPanelOpen && wiTransferTargetKind === 'worldbook' ? ' is-active' : ''}`,
        '搬去他书',
      );
      toBookBtn.type = 'button';
      toBookBtn.title = '将已选条目批量复制到或剪切挪移到另一本世界书（支持现场新建世界书）';
      toBookBtn.addEventListener('click', () => {
        confirmBatchDeleteWiEntries = false;
        confirmBatchDoubleRecAction = '';
        wiBatchCreateGroupOpen = false;
        if (wiTransferPanelOpen && wiTransferTargetKind === 'worldbook') {
          wiTransferPanelOpen = false;
        } else {
          wiTransferPanelOpen = true;
          wiTransferTargetKind = 'worldbook';
        }
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
      });

      const toPresetBtn = el(
        'button',
        `stm-cw-mini-btn stm-wi-batch-stitch-preset-btn${wiTransferPanelOpen && wiTransferTargetKind === 'preset' ? ' is-active' : ''}`,
        '缝进预设',
      );
      toPresetBtn.type = 'button';
      toPresetBtn.title = '将已选世界书条目直接转为提示词缝入当前激活预设';
      toPresetBtn.addEventListener('click', () => {
        confirmBatchDeleteWiEntries = false;
        confirmBatchDoubleRecAction = '';
        wiBatchCreateGroupOpen = false;
        if (wiTransferPanelOpen && wiTransferTargetKind === 'preset') {
          wiTransferPanelOpen = false;
        } else {
          wiTransferPanelOpen = true;
          wiTransferTargetKind = 'preset';
        }
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
      });

      const toEntryLibBtn = el('button', 'stm-cw-mini-btn stm-wi-batch-save-lib-btn');
      toEntryLibBtn.type = 'button';
      toEntryLibBtn.disabled = selCount === 0;
      toEntryLibBtn.title =
        '将已选世界书条目批量存进通用条目库（已存在则自动更新内容），随时塞进任意世界书或预设';
      toEntryLibBtn.append(
        createIconNode(doc, 'star', 'stm-inline-svg'),
        el('span', '', '存进条目库'),
      );
      toEntryLibBtn.addEventListener('click', () => {
        if (wiSelectedEntryUids.size === 0) return;
        confirmBatchDeleteWiEntries = false;
        confirmBatchDoubleRecAction = '';
        wiBatchCreateGroupOpen = false;
        const orderedTargets = [];
        const pickedKeys = new Set();
        for (const item of visibleEntries) {
          const uidKey = String(item.uid);
          if (!wiSelectedEntryUids.has(uidKey) || pickedKeys.has(uidKey)) continue;
          pickedKeys.add(uidKey);
          const fresh = (loadedBookData?.entries && loadedBookData.entries[item.uid]) || item;
          orderedTargets.push(fresh);
        }
        if (loadedBookData?.entries && typeof loadedBookData.entries === 'object') {
          for (const uidKey of wiSelectedEntryUids) {
            if (pickedKeys.has(uidKey)) continue;
            const fresh = loadedBookData.entries[uidKey];
            if (fresh && typeof fresh === 'object') {
              pickedKeys.add(uidKey);
              orderedTargets.push(fresh);
            }
          }
        }
        const drafts = orderedTargets
          .map(entryObj => buildWorldLibraryDraft(entryObj, bookName))
          .filter(Boolean);
        const res = upsertEntryLibraryItemsBatch(store, drafts, { doc });
        if (res.ok) {
          wiSelectedEntryUids.clear();
          const msg =
            res.addedCount > 0 && res.updatedCount > 0
              ? `已批量存进条目库（新增 ${res.addedCount} 条，更新 ${res.updatedCount} 条）`
              : res.updatedCount > 0
                ? `已批量更新条目库中的 ${res.updatedCount} 条世界书条目`
                : `已批量存进条目库 ${res.addedCount} 条世界书条目`;
          toastMessage(msg, 'success');
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        } else {
          toastMessage('所选条目内容为空，未能存入条目库', 'info');
        }
      });

      batchRight.append(toBookBtn, toPresetBtn, toEntryLibBtn);

      if (confirmBatchDeleteWiEntries && selCount > 0) {
        const confirmDelBtn = el(
          'button',
          'stm-cw-mini-btn is-danger is-confirm stm-wi-batch-confirm-btn',
          `确认删除 (${selCount})`,
        );
        confirmDelBtn.type = 'button';
        confirmDelBtn.addEventListener('click', () => {
          const targetUids = Array.from(wiSelectedEntryUids);
          const preBatchSnap = safeDeepClone(loadedBookData);
          const res = batchDeleteWorldInfoBookEntries(loadedBookData, targetUids);
          if (res.ok) {
            pushWorldEditUndoStep(bookName, `批量删除 ${res.deletedCount} 条条目`, {
              bookSnapshot: preBatchSnap,
              expandedUid: null,
            });
            const deletedSet = new Set(res.deletedUids.map(u => String(u)));
            if (expandedEntryUid !== null && deletedSet.has(String(expandedEntryUid))) {
              expandedEntryUid = null;
              wiEntryOpenSnapshot = null;
            }
            if (confirmDeleteEntryUid !== null && deletedSet.has(String(confirmDeleteEntryUid))) {
              confirmDeleteEntryUid = null;
            }
            wiSelectedEntryUids.clear();
            confirmBatchDeleteWiEntries = false;
            worldAutoSaver.schedule(bookName, loadedBookData);
            toastMessage(`已批量删除 ${res.deletedCount} 条世界书条目`, 'success');
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
          }
        });
        const cancelDelBtn = el('button', 'stm-cw-mini-btn', '取消');
        cancelDelBtn.type = 'button';
        cancelDelBtn.addEventListener('click', () => {
          confirmBatchDeleteWiEntries = false;
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        batchRight.append(confirmDelBtn, cancelDelBtn);
      } else {
        const delBtn = el('button', 'stm-cw-mini-btn is-danger stm-wi-batch-del-btn', '删除');
        delBtn.type = 'button';
        delBtn.disabled = selCount === 0;
        delBtn.title = '批量删除已选世界书条目';
        delBtn.addEventListener('click', () => {
          if (wiSelectedEntryUids.size === 0) return;
          confirmBatchDoubleRecAction = '';
          confirmBatchDeleteWiEntries = true;
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        batchRight.append(delBtn);
      }

      batchBar.append(batchLeft, batchRight);
      outNodes.push(batchBar);

      // 跨世界书批量缝合/搬运 & 直接缝进当前预设面板
      if (wiTransferPanelOpen) {
        const panel = el('div', 'stm-wi-transfer-panel');
        const panelHead = el('div', 'stm-wi-transfer-head');
        const kindTabs = el('div', 'stm-wi-transfer-tabs');

        const tabBookBtn = el(
          'button',
          `stm-mini-pill stm-wi-transfer-tab${wiTransferTargetKind === 'worldbook' ? ' is-active' : ''}`,
          '搬去其他世界书',
        );
        tabBookBtn.type = 'button';
        tabBookBtn.dataset.wiTransferTab = 'worldbook';
        tabBookBtn.addEventListener('click', () => {
          if (wiTransferTargetKind === 'worldbook') return;
          wiTransferTargetKind = 'worldbook';
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });

        const tabPresetBtn = el(
          'button',
          `stm-mini-pill stm-wi-transfer-tab${wiTransferTargetKind === 'preset' ? ' is-active' : ''}`,
          '缝进当前预设',
        );
        tabPresetBtn.type = 'button';
        tabPresetBtn.dataset.wiTransferTab = 'preset';
        tabPresetBtn.addEventListener('click', () => {
          if (wiTransferTargetKind === 'preset') return;
          wiTransferTargetKind = 'preset';
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });

        kindTabs.append(tabBookBtn, tabPresetBtn);
        const closePanelBtn = el('button', 'stm-ghost-link', '收起');
        closePanelBtn.type = 'button';
        closePanelBtn.addEventListener('click', () => {
          wiTransferPanelOpen = false;
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        panelHead.append(kindTabs, closePanelBtn);
        panel.append(panelHead);

        if (wiTransferTargetKind === 'worldbook') {
          const activationNow = readWorldActivation({ doc });
          const otherBooks = (Array.isArray(activationNow?.worldNames) ? activationNow.worldNames : []).filter(
            n => n && n !== bookName,
          );
          if (
            wiTransferTargetBook !== '__create_new__' &&
            (!wiTransferTargetBook || !otherBooks.includes(wiTransferTargetBook))
          ) {
            wiTransferTargetBook = otherBooks[0] || '__create_new__';
          }

          const row1 = el('div', 'stm-wi-transfer-row');
          const wsState = getWorldStudioState();
          const groupByBook = new Map();
          for (const grp of Array.isArray(wsState.bookGroups) ? wsState.bookGroups : []) {
            for (const bn of grp?.books || []) {
              if (!groupByBook.has(bn)) groupByBook.set(bn, grp.name);
            }
          }
          const targetOptions = otherBooks.map(n => ({
            value: n,
            label: n,
            selectedDisplayText: `目标书：${n}`,
            group: groupByBook.get(n) || '',
          }));
          targetOptions.push({
            value: '__create_new__',
            label: '+ 新建一本世界书…',
            selectedDisplayText: '+ 新建一本世界书…',
            badge: '新建',
            badgeTone: 'accent',
          });
          const targetPicker = createSearchablePicker({
            doc,
            value: wiTransferTargetBook,
            options: targetOptions,
            displayText:
              wiTransferTargetBook === '__create_new__'
                ? '+ 新建一本世界书…'
                : `目标书：${wiTransferTargetBook}`,
            placeholder: `搜索目标世界书（共 ${otherBooks.length} 本）…`,
            emptyText: '没有匹配的世界书',
            ariaLabel: '目标世界书',
            wrapperClassName: 'stm-wi-transfer-picker',
            triggerClassName: 'stm-cw-input stm-wi-transfer-select',
            onSelect: nextVal => {
              wiTransferTargetBook = nextVal;
              renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            },
          });
          row1.append(targetPicker.root);

          if (wiTransferTargetBook === '__create_new__') {
            const newBookInput = el('input', 'stm-cw-input stm-wi-transfer-newbook-input');
            newBookInput.type = 'text';
            newBookInput.placeholder = `输入新世界书名（默认：${bookName} · 分册）…`;
            newBookInput.value = wiTransferNewBookName;
            newBookInput.addEventListener('input', () => {
              wiTransferNewBookName = newBookInput.value;
            });
            row1.append(newBookInput);
          }

          const modeSelect = el('select', 'stm-cw-input stm-wi-transfer-mode-select');
          for (const [mVal, mText] of [
            ['copy', '方式：复制过去（保留原书）'],
            ['move', '方式：剪切挪移（从原书移出）'],
          ]) {
            const opt = el('option', '', mText);
            opt.value = mVal;
            opt.selected = wiTransferMode === mVal;
            modeSelect.append(opt);
          }
          modeSelect.addEventListener('change', () => {
            wiTransferMode = modeSelect.value === 'move' ? 'move' : 'copy';
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
          });
          row1.append(modeSelect);

          const row2 = el('div', 'stm-wi-transfer-row is-actions');
          const skipLabel = el('label', 'stm-wi-transfer-check-label');
          const skipChk = el('input');
          skipChk.type = 'checkbox';
          skipChk.checked = wiTransferSkipDupes;
          skipChk.addEventListener('change', () => {
            wiTransferSkipDupes = skipChk.checked;
          });
          skipLabel.append(skipChk, el('span', '', '跳过目标书完全相同条目'));

          const grpInput = el('input', 'stm-cw-input stm-wi-transfer-group-input');
          grpInput.type = 'text';
          grpInput.placeholder = '归入目标分组名（可留空）…';
          grpInput.value = wiTransferTargetGroup;
          grpInput.addEventListener('input', () => {
            wiTransferTargetGroup = grpInput.value;
          });

          const isMove = wiTransferMode === 'move';
          const execBtn = el(
            'button',
            `stm-cw-primary-btn stm-wi-transfer-exec-btn${isMove ? ' is-move' : ''}`,
            wiTransferBusy
              ? '处理中…'
              : selCount > 0
                ? isMove
                  ? `挪移 ${selCount} 条过去`
                  : `复制 ${selCount} 条过去`
                : '请先勾选条目',
          );
          execBtn.type = 'button';
          execBtn.disabled = wiTransferBusy || selCount === 0;
          execBtn.addEventListener('click', async () => {
            if (wiTransferBusy || wiSelectedEntryUids.size === 0) return;
            const createNew = wiTransferTargetBook === '__create_new__';
            const targetNameInput = createNew
              ? String(wiTransferNewBookName || '').trim() || `${bookName} · 分册`
              : wiTransferTargetBook;
            if (!targetNameInput) {
              toastMessage('请先选择目标世界书或输入新书名', 'warning');
              return;
            }
            wiTransferBusy = true;
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            try {
              await worldAutoSaver.flush?.();
              const res = await transferWorldInfoEntriesBetweenBooks({
                sourceBookName: bookName,
                sourceBookData: loadedBookData,
                targetBookName: targetNameInput,
                createNewTarget: createNew,
                selectedUids: Array.from(wiSelectedEntryUids),
                mode: wiTransferMode,
                skipDuplicates: wiTransferSkipDupes,
                targetGroupName: wiTransferTargetGroup,
                getContext,
                doc,
              });
              if (!res?.ok) {
                toastMessage(res?.message || '跨世界书搬运未完成', 'warning');
                return;
              }
              wiLastTransferUndo = res.undoToken;
              wiSelectedEntryUids.clear();
              if (res.createdNewBook) {
                wiTransferTargetBook = res.targetBookName;
                wiTransferNewBookName = '';
                await refreshHostWorldInfoList({ getContext, doc }).catch(() => {});
              }
              if (res.mode === 'move' && expandedEntryUid !== null) {
                const stillExists = readWorldInfoEntries(loadedBookData).entries.some(
                  e => String(e.uid) === String(expandedEntryUid),
                );
                if (!stillExists) expandedEntryUid = null;
              }
              const skipNote = res.skippedCount > 0 ? `（跳过 ${res.skippedCount} 条重复）` : '';
              const grpNote = res.group ? `并归入分组「${res.group.name}」` : '';
              toastMessage(
                res.mode === 'move'
                  ? `已将 ${res.addedCount} 条条目挪移至「${res.targetBookName}」${grpNote}${skipNote}，原书已移出（可一键撤销）`
                  : `已将 ${res.addedCount} 条条目复制至「${res.targetBookName}」${grpNote}${skipNote}（可一键撤销）`,
                'success',
              );
              if (res.createdNewBook) {
                renderBody();
              } else {
                renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
              }
            } catch (err) {
              toastMessage(err?.message || '跨世界书搬运失败', 'warning');
            } finally {
              wiTransferBusy = false;
              if (isOpen) renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            }
          });

          row2.append(skipLabel, grpInput, execBtn);
          panel.append(row1, row2);
        } else {
          // 直接将当前选中的世界书条目缝进当前激活预设
          const ctx = getContext?.();
          const oai = ctx?.chatCompletionSettings;
          const presetState = getHostPresetState({ getContext, doc });
          const activePresetName = presetState?.activePreset || '';

          const infoLine = el(
            'div',
            'stm-wi-transfer-preset-note',
            activePresetName
              ? `将已选条目直接转为提示词缝入当前预设：「${activePresetName}」`
              : oai
                ? '将已选条目直接转为提示词缝入当前激活预设'
                : '当前尚未检测到可用的聊天补全预设',
          );
          panel.append(infoLine);

          const pRow1 = el('div', 'stm-wi-transfer-row');
          const placeSel = el('select', 'stm-cw-input stm-wi-transfer-select');
          for (const [v, t] of [
            ['end', '插入位置：追加到预设末尾'],
            ['start', '插入位置：插到预设顶部'],
          ]) {
            const opt = el('option', '', t);
            opt.value = v;
            opt.selected = wiTransferPresetPlacement === v;
            placeSel.append(opt);
          }
          placeSel.addEventListener('change', () => {
            wiTransferPresetPlacement = placeSel.value === 'start' ? 'start' : 'end';
          });

          const enSel = el('select', 'stm-cw-input stm-wi-transfer-select');
          for (const [v, t] of [
            ['enable', '开关：缝入后全部开启'],
            ['keep', '开关：保持世界书原开关'],
            ['disable', '开关：缝入后先停用'],
          ]) {
            const opt = el('option', '', t);
            opt.value = v;
            opt.selected = wiTransferPresetEnableMode === v;
            enSel.append(opt);
          }
          enSel.addEventListener('change', () => {
            wiTransferPresetEnableMode = enSel.value;
          });

          const depSel = el('select', 'stm-cw-input stm-wi-transfer-select');
          for (const [v, t] of [
            ['preserve', '注入：保留原 @D 深度'],
            ['relative', '注入：全部按预设顺序'],
          ]) {
            const opt = el('option', '', t);
            opt.value = v;
            opt.selected = wiTransferPresetDepthMode === v;
            depSel.append(opt);
          }
          depSel.addEventListener('change', () => {
            wiTransferPresetDepthMode = depSel.value === 'relative' ? 'relative' : 'preserve';
          });

          pRow1.append(placeSel, enSel, depSel);

          const pRow2 = el('div', 'stm-wi-transfer-row is-actions');
          const pGrpLabel = el('label', 'stm-wi-transfer-check-label');
          const pGrpChk = el('input');
          pGrpChk.type = 'checkbox';
          pGrpChk.checked = wiTransferPresetCreateGroup;
          pGrpChk.addEventListener('change', () => {
            wiTransferPresetCreateGroup = pGrpChk.checked;
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
          });
          pGrpLabel.append(pGrpChk, el('span', '', '归入新分组'));
          pRow2.append(pGrpLabel);

          const defaultPresetGrpName = `世界书 · ${bookName}`.slice(0, 48);
          if (wiTransferPresetCreateGroup) {
            const pGrpInput = el('input', 'stm-cw-input stm-wi-transfer-group-input');
            pGrpInput.type = 'text';
            pGrpInput.placeholder = defaultPresetGrpName;
            pGrpInput.value = wiTransferPresetGroupDirty
              ? wiTransferPresetGroupDraft
              : defaultPresetGrpName;
            pGrpInput.addEventListener('input', () => {
              wiTransferPresetGroupDirty = true;
              wiTransferPresetGroupDraft = pGrpInput.value;
            });
            pRow2.append(pGrpInput);
          }

          const stitchPresetBtn = el(
            'button',
            'stm-cw-primary-btn stm-wi-transfer-exec-btn',
            wiTransferBusy
              ? '缝入中…'
              : selCount > 0
                ? `缝入当前预设 (${selCount} 条)`
                : '请先勾选条目',
          );
          stitchPresetBtn.type = 'button';
          stitchPresetBtn.disabled = wiTransferBusy || selCount === 0 || !oai;
          stitchPresetBtn.addEventListener('click', async () => {
            if (wiTransferBusy || wiSelectedEntryUids.size === 0 || !oai) return;
            const rawEntriesObj =
              loadedBookData?.entries && typeof loadedBookData.entries === 'object'
                ? loadedBookData.entries
                : {};
            const pickedRaw = visibleEntries
              .filter(item => wiSelectedEntryUids.has(String(item.uid)))
              .map(item => rawEntriesObj[item.uid] || Object.values(rawEntriesObj).find(e => String(e?.uid) === String(item.uid)))
              .filter(Boolean);
            // 若用户勾选了当前筛选外也选中的条目，补齐剩余选中项
            const pickedUidKeys = new Set(pickedRaw.map(e => String(e.uid)));
            for (const uidStr of wiSelectedEntryUids) {
              if (pickedUidKeys.has(uidStr)) continue;
              const hit =
                rawEntriesObj[uidStr] ||
                Object.values(rawEntriesObj).find(e => e && String(e.uid) === uidStr);
              if (hit) {
                pickedRaw.push(hit);
                pickedUidKeys.add(uidStr);
              }
            }
            if (pickedRaw.length === 0) return;

            wiTransferBusy = true;
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            try {
              const snap = captureCurrentPresetSnapshot({ getContext });
              const targetGrp = wiTransferPresetCreateGroup
                ? String(
                    (wiTransferPresetGroupDirty ? wiTransferPresetGroupDraft : defaultPresetGrpName) ||
                      defaultPresetGrpName,
                  ).trim()
                : '';
              const activeFallbackPreset = activePresetName
                ? readStoredPresetByName(activePresetName, { pm: presetState?.presetManager })
                : null;
              const res = stitchWorldbookEntriesIntoCurrent(oai, pickedRaw, {
                placement: wiTransferPresetPlacement,
                enableMode: wiTransferPresetEnableMode,
                depthMode: wiTransferPresetDepthMode,
                createGroup: wiTransferPresetCreateGroup,
                groupName: targetGrp,
                fallbackPreset: activeFallbackPreset,
              });
              if (!res?.ok) {
                toastMessage('未能将所选条目缝入当前预设', 'warning');
                return;
              }
              if (snap?.payload) {
                wiLastPresetStitchUndo = snap;
              }
              wiSelectedEntryUids.clear();
              void syncHostPromptManagerAndSettings({
                getContext,
                immediateRender: true,
                structuralChange: true,
              });
              await persistCurrentHostPreset({ getContext, doc }).catch(() => {});
              toastMessage(
                res.group
                  ? `已将 ${res.insertedCount} 条世界书条目缝入预设「${activePresetName || '当前预设'}」，并归入分组「${res.group.name}」（可一键撤销）`
                  : `已将 ${res.insertedCount} 条世界书条目缝入预设「${activePresetName || '当前预设'}」（可一键撤销）`,
                'success',
              );
            } catch (err) {
              toastMessage(err?.message || '缝入预设失败', 'warning');
            } finally {
              wiTransferBusy = false;
              if (isOpen) renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            }
          });

          pRow2.append(stitchPresetBtn);
          panel.append(pRow1, pRow2);
        }

        outNodes.push(panel);
      }

      if (wiBatchCreateGroupOpen && !isExternalEntryGroups && selCount > 0) {
        const createRow = el('div', 'stm-entry-group-bar stm-wi-batch-create-group');
        const gNameInput = el('input', 'stm-cw-input stm-entry-group-input');
        gNameInput.type = 'text';
        gNameInput.placeholder = `输入新分组名，将已选 ${selCount} 条条目一键归入…`;
        gNameInput.value = wiBatchNewGroupDraft;
        gNameInput.addEventListener('input', () => {
          wiBatchNewGroupDraft = gNameInput.value;
        });

        if (
          wiBatchNewGroupParentId &&
          !topLevelWiGroupsForSelect.some(g => g.id === wiBatchNewGroupParentId)
        ) {
          wiBatchNewGroupParentId = '';
        }

        let batchParentSelect = null;
        if (topLevelWiGroupsForSelect.length > 0) {
          batchParentSelect = el('select', 'stm-cw-mini-select stm-wi-group-parent-select');
          batchParentSelect.title = '可选归属为某个父分组下的二级子分组';
          batchParentSelect.setAttribute('aria-label', '新建分组所属父分组');
          const bRootOpt = el('option', '', '顶级分组');
          bRootOpt.value = '';
          bRootOpt.selected = !wiBatchNewGroupParentId;
          batchParentSelect.append(bRootOpt);
          for (const pg of topLevelWiGroupsForSelect) {
            const opt = el('option', '', `归于：${pg.name}`);
            opt.value = pg.id;
            opt.selected = wiBatchNewGroupParentId === pg.id;
            batchParentSelect.append(opt);
          }
          batchParentSelect.addEventListener('change', () => {
            wiBatchNewGroupParentId = batchParentSelect.value || '';
          });
        }

        const commitBatchGroupCreate = () => {
          const clean = String(wiBatchNewGroupDraft || gNameInput.value || '').trim();
          if (!clean) {
            toastMessage('请先输入分组名称', 'warning');
            return;
          }
          const targetParentId = batchParentSelect ? batchParentSelect.value || '' : '';
          const createRes = createWorldInfoEntryGroup(loadedBookData, clean, {
            parentId: targetParentId,
          });
          if (createRes?.ok && createRes.group) {
            const targetUids = Array.from(wiSelectedEntryUids);
            const assignRes = batchAssignWorldInfoEntriesToGroup(
              loadedBookData,
              targetUids,
              createRes.group.id,
            );
            wiBatchCreateGroupOpen = false;
            wiBatchNewGroupDraft = '';
            wiBatchNewGroupParentId = '';
            worldAutoSaver.schedule(bookName, loadedBookData);
            const parentPrefix = createRes.group.parentId
              ? `${topLevelWiGroupsForSelect.find(pg => pg.id === createRes.group.parentId)?.name || ''} / `
              : '';
            toastMessage(
              `已新建${createRes.group.parentId ? '子分组' : '分组'}「${parentPrefix}${createRes.group.name}」并归入 ${assignRes?.updatedCount || targetUids.length} 条条目`,
              'success',
            );
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
          }
        };

        gNameInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter' && !evt.isComposing) {
            evt.preventDefault();
            commitBatchGroupCreate();
          } else if (evt.key === 'Escape') {
            evt.preventDefault();
            wiBatchCreateGroupOpen = false;
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
          }
        });

        const confirmCreateBtn = el('button', 'stm-cw-mini-btn is-accent', '新建并移入');
        confirmCreateBtn.type = 'button';
        confirmCreateBtn.addEventListener('click', commitBatchGroupCreate);

        const cancelCreateBtn = el('button', 'stm-cw-mini-btn', '取消');
        cancelCreateBtn.type = 'button';
        cancelCreateBtn.addEventListener('click', () => {
          wiBatchCreateGroupOpen = false;
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });

        if (batchParentSelect) {
          createRow.append(gNameInput, batchParentSelect, confirmCreateBtn, cancelCreateBtn);
        } else {
          createRow.append(gNameInput, confirmCreateBtn, cancelCreateBtn);
        }
        outNodes.push(createRow);
        queueMicrotask(() => {
          if (gNameInput.isConnected) gNameInput.focus?.({ preventScroll: true });
        });
      }
    }

    if (stats.totalCount === 0) {
      const emptyBox = el('div', 'stm-cw-empty-card is-compact');
      emptyBox.append(
        el('strong', 'stm-cw-empty-title', `「${bookName}」目前还没有世界书条目`),
        el(
          'p',
          'stm-cw-empty-desc',
          '点击右上方「+ 新增条目」即可添加设定：蓝灯代表每次对话一直发送，绿灯代表对话提到关键词时自动触发。',
        ),
      );
      outNodes.push(emptyBox);
      commitNodes({ restoreScroll: false });
      return;
    }

    if (visibleEntries.length === 0) {
      outNodes.push(
        el('div', 'stm-cw-empty-inline', '没有匹配的条目，试试清空搜索词或切回「全部」筛选'),
      );
      commitNodes({ restoreScroll: false });
      return;
    }

    const currentSortMode = getWorldStudioState().entrySortMode || 'default';
    const worldOrderLocked = Boolean(store.get()?.worldOrderLocked);
    const canDragReorderEntries = Boolean(
      !worldOrderLocked &&
        currentSortMode === 'default' &&
        !sortingByWiTokens &&
        !wiBatchMode &&
        !wiSearchQuery.trim() &&
        wiFilterMode === 'all' &&
        (visibleEntries.length > 1 || (wiHasGroups && !isExternalEntryGroups)),
    );

    const buildWorldEntryCard = item => {
      const uidKey = String(item.uid);
      const isExpanded = String(expandedEntryUid) === uidKey;
      const isBatchSelected = wiBatchMode && wiSelectedEntryUids.has(uidKey);
      const card = el(
        'div',
        `stm-wi-entry-card${isExpanded ? ' is-expanded' : ''}${item.enabled ? '' : ' is-disabled'}${
          isBatchSelected ? ' is-batch-selected' : ''
        }`,
      );
      card.dataset.entryUid = uidKey;

      const startWiEntryPointerDrag = evt => {
        if (!canDragReorderEntries) return;
        if (evt.pointerType === 'mouse' && evt.button !== 0) return;
        evt.stopPropagation?.();
        evt.preventDefault?.();
        cancelWiEntryDrag();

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
          if (wiHasGroups && !isExternalEntryGroups) {
            const groupHeads = Array.from(listContainer.querySelectorAll?.('.stm-entry-group-head') || []);
            for (const head of groupHeads) {
              const sec = head.parentElement;
              const gid = sec?.dataset?.stmWiGroupId || '';
              if (!gid || typeof head.getBoundingClientRect !== 'function') continue;
              const r = head.getBoundingClientRect();
              if (r.height > 0 && cy >= r.top - 2 && cy <= r.bottom + 2) {
                return { kind: 'group', groupId: gid, el: head };
              }
            }
          }

          const cards = Array.from(listContainer.querySelectorAll?.('.stm-wi-entry-card') || []);
          let bestCard = null;
          let bestDist = Number.POSITIVE_INFINITY;
          let bestPos = 'after';
          for (const targetCard of cards) {
            const tid = targetCard?.dataset?.entryUid || '';
            if (!tid || tid === uidKey || typeof targetCard.getBoundingClientRect !== 'function') {
              continue;
            }
            const r = targetCard.getBoundingClientRect();
            if (r.height <= 0) continue;
            const mid = r.top + r.height / 2;
            if (cy >= r.top && cy <= r.bottom) {
              return {
                kind: 'entry',
                targetUid: tid,
                position: cy < mid ? 'before' : 'after',
                el: targetCard,
              };
            }
            const edgeDist = cy < r.top ? r.top - cy : cy - r.bottom;
            if (edgeDist < bestDist) {
              bestDist = edgeDist;
              bestCard = targetCard;
              bestPos = cy < mid ? 'before' : 'after';
            }
          }
          if (bestCard && bestDist <= 180) {
            return {
              kind: 'entry',
              targetUid: bestCard.dataset.entryUid,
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
            bodyEl && bodyEl.scrollHeight > bodyEl.clientHeight + 8 ? bodyEl : null;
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
              if (
                typeof captureEl.hasPointerCapture !== 'function' ||
                captureEl.hasPointerCapture(pointerId)
              ) {
                captureEl.releasePointerCapture(pointerId);
              }
            } catch {
              // ignore
            }
          }
          clearDropHighlight();
          currentTarget = null;
          card.classList?.remove?.('is-dragging-src');
          listContainer.classList?.remove?.('is-wi-dragging');
          dockEl?.classList?.remove?.('is-wi-dragging');
          ghostEl?.remove?.();
          ghostEl = null;
          if (wiEntryDragCleanup === cleanupListeners) {
            wiEntryDragCleanup = null;
          }
        };

        const onMove = moveEvt => {
          if (
            pointerId !== undefined &&
            moveEvt.pointerId !== undefined &&
            moveEvt.pointerId !== pointerId
          ) {
            return;
          }
          lastX = Number(moveEvt.clientX) || 0;
          lastY = Number(moveEvt.clientY) || 0;
          if (!started) {
            if (Math.hypot(lastX - startX, lastY - startY) < 6) return;
            started = true;
            if (expandedEntryUid !== null) {
              expandedEntryUid = null;
              for (const openEditor of listContainer.querySelectorAll?.('.stm-wi-entry-editor') || []) {
                openEditor.style.display = 'none';
              }
              for (const openCard of listContainer.querySelectorAll?.('.stm-wi-entry-card.is-expanded') || []) {
                openCard.classList?.remove?.('is-expanded');
              }
            }
            card.classList?.add?.('is-dragging-src');
            listContainer.classList?.add?.('is-wi-dragging');
            dockEl?.classList?.add?.('is-wi-dragging');
            ghostEl = el('div', 'stm-prompt-drag-ghost');
            ghostEl.append(
              createIconNode(doc, 'grip', 'stm-inline-svg'),
              el('span', 'stm-prompt-drag-ghost-text', item.displayTitle),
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
          if (
            pointerId !== undefined &&
            upEvt.pointerId !== undefined &&
            upEvt.pointerId !== pointerId
          ) {
            return;
          }
          const finalTarget = started ? currentTarget : null;
          cleanupListeners();
          if (!finalTarget || !loadedBookData) return;

          if (finalTarget.kind === 'group' && wiHasGroups && !isExternalEntryGroups) {
            assignWorldInfoEntryToGroup(loadedBookData, item.uid, finalTarget.groupId);
            setWorldInfoEntryGroupCollapsed(loadedBookData, finalTarget.groupId, false, {
              expandAncestors: true,
            });
            worldAutoSaver.schedule(bookName, loadedBookData);
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
              preserveScroll: true,
              anchorUid: null,
            });
            return;
          }

          if (finalTarget.kind === 'entry' && finalTarget.targetUid) {
            const preReorderSnap = safeDeepClone(loadedBookData);
            const res = reorderWorldInfoBookEntry(
              loadedBookData,
              item.uid,
              finalTarget.targetUid,
              finalTarget.position,
            );
            let groupChanged = false;
            if (wiHasGroups && !isExternalEntryGroups) {
              const srcGid = wiGroupState.entries[uidKey]?.groupId || '';
              const tgtGid = wiGroupState.entries[String(finalTarget.targetUid)]?.groupId || '';
              if (srcGid !== tgtGid) {
                assignWorldInfoEntryToGroup(loadedBookData, item.uid, tgtGid);
                groupChanged = true;
              }
            }
            if (res.ok || groupChanged) {
              pushWorldEditUndoStep(bookName, `调整「${item.displayTitle}」顺序`, {
                bookSnapshot: preReorderSnap,
                expandedUid: expandedEntryUid,
              });
              worldAutoSaver.schedule(bookName, loadedBookData);
              renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
                preserveScroll: true,
                anchorUid: finalTarget.targetUid,
              });
            }
          }
        };

        const onCancel = cancelEvt => {
          if (
            pointerId !== undefined &&
            cancelEvt.pointerId !== undefined &&
            cancelEvt.pointerId !== pointerId
          ) {
            return;
          }
          cleanupListeners();
        };

        wiEntryDragCleanup = cleanupListeners;
        win.addEventListener?.('pointermove', onMove, { capture: true, passive: false });
        win.addEventListener?.('pointerup', onUp, true);
        win.addEventListener?.('pointercancel', onCancel, true);
        win.addEventListener?.('touchmove', onTouchMoveGuard, { capture: true, passive: false });
      };

      const toggleEntryBatchSelection = () => {
        confirmBatchDeleteWiEntries = false;
        confirmBatchDoubleRecAction = '';
        if (wiSelectedEntryUids.has(uidKey)) {
          wiSelectedEntryUids.delete(uidKey);
        } else {
          wiSelectedEntryUids.add(uidKey);
        }
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
          anchorUid: item.uid,
        });
      };

      // 行头部：多选框（多选态）+ 大热区总开关 + 蓝绿灯一键切换胶囊 + 标题/空词预警/触发词预览 + 展开箭头
      const rowHead = el('div', 'stm-wi-entry-head');

      let batchCheckBtn = null;
      if (wiBatchMode) {
        batchCheckBtn = el(
          'button',
          `stm-wi-batch-check${isBatchSelected ? ' is-checked' : ''}`,
        );
        batchCheckBtn.type = 'button';
        batchCheckBtn.setAttribute('aria-pressed', String(isBatchSelected));
        batchCheckBtn.setAttribute('aria-label', `${isBatchSelected ? '取消选择' : '选择'}「${item.displayTitle}」`);
        if (isBatchSelected) {
          batchCheckBtn.innerHTML = svgMarkup('check');
        }
        batchCheckBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          toggleEntryBatchSelection();
        });
      }

      const switchLabel = el('label', 'stm-wi-switch');
      switchLabel.title = item.enabled ? '已开启（点击停用此条目）' : '已停用（点击启用此条目）';
      const switchInput = el('input', 'stm-wi-switch-input');
      switchInput.type = 'checkbox';
      switchInput.checked = item.enabled;
      const switchTrack = el('span', 'stm-wi-switch-track');
      switchLabel.append(switchInput, switchTrack);
      switchLabel.addEventListener('click', evt => evt.stopPropagation());
      switchInput.addEventListener('change', () => {
        pushWorldEditUndoStep(
          bookName,
          `${switchInput.checked ? '启用' : '停用'}「${item.displayTitle}」`,
          { expandedUid: expandedEntryUid },
        );
        toggleWorldInfoEntryEnabled(loadedBookData, item.uid, switchInput.checked);
        worldAutoSaver.schedule(bookName, loadedBookData);
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
          anchorUid: item.uid,
        });
      });

      const modePill = el('button', `stm-wi-mode-pill is-${item.triggerMode}`);
      modePill.type = 'button';
      modePill.title = '点击在「一直生效（蓝灯）」与「提到词触发（绿灯）」之间切换';
      const dotClass =
        item.triggerMode === 'constant'
          ? 'is-constant'
          : item.triggerMode === 'vectorized'
            ? 'is-vector'
            : 'is-keyword';
      modePill.append(
        el('span', `stm-wi-dot ${dotClass}`),
        el('span', '', item.triggerLabel),
      );
      modePill.addEventListener('click', evt => {
        evt.stopPropagation();
        pushWorldEditUndoStep(bookName, `切换「${item.displayTitle}」触发灯`, {
          expandedUid: expandedEntryUid,
        });
        cycleWorldInfoEntryTriggerMode(loadedBookData, item.uid);
        worldAutoSaver.schedule(bookName, loadedBookData);
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
          anchorUid: item.uid,
        });
      });

      const mainInfoBtn = el('button', 'stm-wi-entry-main');
      mainInfoBtn.type = 'button';
      const titleLine = el('span', 'stm-wi-title-line');
      const titleTextNode = el('strong', 'stm-wi-entry-title', item.displayTitle);
      const posBadgeNode = el('span', 'stm-wi-pos-badge', item.positionShortLabel);
      titleLine.append(titleTextNode);

      const warnBadgeHost = el('span', 'stm-wi-warn-host');
      const syncInlineWarnAndSub = liveEntry => {
        warnBadgeHost.replaceChildren();
        if (liveEntry.hasEmptyKeywordWarning) {
          const warnBadge = el('span', 'stm-wi-empty-warn');
          warnBadge.append(
            el('span', 'stm-wi-dot is-warn'),
            el('span', '', '未填触发词（不会生效）'),
          );
          warnBadgeHost.append(warnBadge);
        }
      };
      syncInlineWarnAndSub(item);
      titleLine.append(warnBadgeHost);

      const subPreviewNode = el('small', 'stm-wi-entry-sub');
      const formatSubPreview = liveEntry => {
        if (liveEntry.triggerMode === 'keyword' && liveEntry.keys.length > 0) {
          return `触发词：${liveEntry.keys.slice(0, 5).join('、')}${
            liveEntry.keys.length > 5 ? ` 等 ${liveEntry.keys.length} 词` : ''
          }`;
        }
        if (liveEntry.content.trim()) {
          return liveEntry.content.trim().replace(/\s+/g, ' ').slice(0, 56);
        }
        return '点击展开填写正文设定…';
      };
      subPreviewNode.textContent = formatSubPreview(item);

      mainInfoBtn.append(titleLine, subPreviewNode);
      mainInfoBtn.addEventListener('click', () => {
        if (wiBatchMode) {
          toggleEntryBatchSelection();
          return;
        }
        expandedEntryUid = isExpanded ? null : item.uid;
        confirmDeleteEntryUid = null;
        if (expandedEntryUid !== null) {
          captureWorldEntryOpenSnapshot(bookName, expandedEntryUid);
        } else {
          wiEntryOpenSnapshot = null;
        }
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
          anchorUid: item.uid,
        });
      });

      const expandBtn = el('button', 'stm-wi-expand-btn');
      expandBtn.type = 'button';
      expandBtn.setAttribute('aria-label', isExpanded ? '收起条目编辑' : '展开条目编辑');
      expandBtn.append(createIconNode(doc, 'chevron', 'stm-cw-chevron'));
      expandBtn.addEventListener('click', () => {
        expandedEntryUid = isExpanded ? null : item.uid;
        confirmDeleteEntryUid = null;
        if (expandedEntryUid !== null) {
          captureWorldEntryOpenSnapshot(bookName, expandedEntryUid);
        } else {
          wiEntryOpenSnapshot = null;
        }
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
          anchorUid: item.uid,
        });
      });

      const headRightGroup = el('div', 'stm-wi-head-right');
      let entryTokenTagEl = null;
      if (wiShowEntryTokens && wiTokenStats) {
        const entryTok = wiTokenStats.byUid.get(uidKey) || 0;
        entryTokenTagEl = el(
          'span',
          `stm-prompt-token-tag stm-wi-token-tag${entryTok >= 1000 ? ' is-heavy' : ''}`,
          `~${entryTok.toLocaleString()}t`,
        );
        entryTokenTagEl.title = `当前条目正文约 ${entryTok.toLocaleString()} Token（本地快估）`;
        headRightGroup.append(entryTokenTagEl);
      }
      headRightGroup.append(posBadgeNode, expandBtn);

      if (batchCheckBtn) {
        rowHead.append(batchCheckBtn);
      } else if (canDragReorderEntries) {
        const dragHandleBtn = el('button', 'stm-prompt-drag-handle stm-wi-drag-handle');
        dragHandleBtn.type = 'button';
        dragHandleBtn.title = '按住上下拖拽自定义世界书条目顺序（自动同步原生自定义排序）';
        dragHandleBtn.setAttribute('aria-label', `拖动调整「${item.displayTitle}」顺序`);
        dragHandleBtn.append(createIconNode(doc, 'grip', 'stm-inline-svg'));
        dragHandleBtn.addEventListener('click', evt => {
          evt.preventDefault();
          evt.stopPropagation();
        });
        dragHandleBtn.addEventListener('pointerdown', startWiEntryPointerDrag);
        rowHead.append(dragHandleBtn);
      }
      rowHead.append(switchLabel, modePill, mainInfoBtn, headRightGroup);
      card.append(rowHead);

      // 内联编辑面板
      if (isExpanded) {
        if (
          !wiEntryOpenSnapshot ||
          wiEntryOpenSnapshot.bookName !== bookName ||
          wiEntryOpenSnapshot.uid !== String(item.uid)
        ) {
          captureWorldEntryOpenSnapshot(bookName, item.uid);
        }
        const editor = el('div', 'stm-wi-entry-editor');

        // 若本书已建伴侣分组，顶部提供轻巧「所属分组」下拉一键归组（外部插件分组保持只读不篡改原插件结构）
        if (wiHasGroups && !isExternalEntryGroups) {
          const curWiGid = wiGroupState.entries[String(item.uid)]?.groupId || '';
          const assignRow = el('div', 'stm-entry-group-assign-row');
          assignRow.append(el('label', 'stm-cw-sublabel', '所属分组'));
          const grpSelect = el('select', 'stm-cw-select stm-wi-group-select');
          const unOpt = el('option', '', '未分组');
          unOpt.value = '';
          unOpt.selected = !curWiGid;
          grpSelect.append(unOpt);
          const orderedGroupOpts = buildOrderedWorldInfoEntryGroupOptions(wiGroupState);
          for (const gOpt of orderedGroupOpts) {
            const opt = el(
              'option',
              '',
              gOpt.depth > 0 ? `↳ ${gOpt.displayPath}` : gOpt.displayPath,
            );
            opt.value = gOpt.id;
            opt.selected = curWiGid === gOpt.id;
            grpSelect.append(opt);
          }
          grpSelect.addEventListener('change', () => {
            markWorldEntryDirty(bookName, item);
            assignWorldInfoEntryToGroup(loadedBookData, item.uid, grpSelect.value);
            if (grpSelect.value) {
              setWorldInfoEntryGroupCollapsed(loadedBookData, grpSelect.value, false, {
                expandAncestors: true,
              });
            }
            worldAutoSaver.schedule(bookName, loadedBookData);
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
              anchorUid: item.uid,
            });
          });
          assignRow.append(grpSelect);
          editor.append(assignRow);
        }

        // 绿灯空词高亮引导框（输入触发词时实时自动消失！）
        const editorWarnSlot = el('div', 'stm-wi-editor-warn-slot');
        const refreshEditorEmptyKeyAlert = () => {
          const freshStats = readWorldInfoEntries(loadedBookData);
          const freshItem = freshStats.entries.find(e => String(e.uid) === String(item.uid));
          if (!freshItem) return;

          titleTextNode.textContent = freshItem.displayTitle;
          posBadgeNode.textContent = freshItem.positionShortLabel;
          subPreviewNode.textContent = formatSubPreview(freshItem);
          syncInlineWarnAndSub(freshItem);

          editorWarnSlot.replaceChildren();
          if (freshItem.hasEmptyKeywordWarning) {
            const alertBar = el('div', 'stm-cw-alert is-empty-key');
            const alertText = el('div', 'stm-cw-alert-text');
            alertText.append(
              createIconNode(doc, 'alert', 'stm-row-icon'),
              el(
                'span',
                '',
                '当前为「提到词触发」但未填写触发关键词，AI 不会收到此条目！请在下方填入触发词，或切为一直生效：',
              ),
            );
            const quickConstBtn = el('button', 'stm-cw-alert-btn', '切为一直生效（蓝灯）');
            quickConstBtn.type = 'button';
            quickConstBtn.addEventListener('click', () => {
              markWorldEntryDirty(bookName, item);
              updateWorldInfoBookEntry(loadedBookData, item.uid, { triggerMode: 'constant' });
              worldAutoSaver.schedule(bookName, loadedBookData);
              renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
                anchorUid: item.uid,
              });
            });
            alertBar.append(alertText, quickConstBtn);
            editorWarnSlot.append(alertBar);
          }
        };
        refreshEditorEmptyKeyAlert();
        editor.append(editorWarnSlot);

        // 第一行：条目标题 + 触发模式分段选择
        const row1 = el('div', 'stm-wi-form-grid');
        const titleField = el('div', 'stm-wi-field');
        titleField.append(el('label', 'stm-cw-sublabel', '条目标题 / 备注'));
        const commentInput = el('input', 'stm-cw-input stm-wi-comment-input');
        commentInput.type = 'text';
        commentInput.placeholder = '输入条目标题 / 备注（可留空）';
        commentInput.value = item.comment;
        commentInput.addEventListener('input', () => {
          markWorldEntryDirty(bookName, item);
          updateWorldInfoBookEntry(loadedBookData, item.uid, { comment: commentInput.value });
          worldAutoSaver.schedule(bookName, loadedBookData);
          refreshEditorEmptyKeyAlert();
        });
        titleField.append(commentInput);

        const modeField = el('div', 'stm-wi-field');
        modeField.append(el('label', 'stm-cw-sublabel', '触发方式'));
        const modeSeg = el('div', 'stm-wi-mode-seg');
        for (const [mId, mDot, mText] of [
          ['constant', 'is-constant', '一直生效'],
          ['keyword', 'is-keyword', '提到词触发'],
        ]) {
          const segBtn = el(
            'button',
            `stm-wi-seg-btn${item.triggerMode === mId ? ' is-active' : ''}`,
          );
          segBtn.type = 'button';
          segBtn.append(el('span', `stm-wi-dot ${mDot}`), el('span', '', mText));
          segBtn.addEventListener('click', () => {
            if (item.triggerMode === mId) return;
            markWorldEntryDirty(bookName, item);
            updateWorldInfoBookEntry(loadedBookData, item.uid, { triggerMode: mId });
            worldAutoSaver.schedule(bookName, loadedBookData);
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
              anchorUid: item.uid,
            });
          });
          modeSeg.append(segBtn);
        }
        modeField.append(modeSeg);
        row1.append(titleField, modeField);
        editor.append(row1);

        // 第二行：触发关键词（中英文逗号友好解析，打字期间不吞末尾逗号，失焦时自动规整格式）
        const keyField = el('div', 'stm-wi-field');
        keyField.append(
          el(
            'label',
            'stm-cw-sublabel',
            item.triggerMode === 'constant' ? '备用触发词（可留空）' : '触发关键词',
          ),
        );
        const keyInput = el(
          'input',
          `stm-cw-input${item.hasEmptyKeywordWarning ? ' is-warn-border' : ''}`,
        );
        keyInput.type = 'text';
        keyInput.placeholder =
          item.triggerMode === 'constant'
            ? '一直生效模式下无需填写触发词；若日后切回绿灯可在此预填…'
            : '例如：青云宗，藏剑阁, 禁地（输入多个词用逗号隔开即可）';
        keyInput.value = item.keysText;
        keyInput.addEventListener('input', () => {
          markWorldEntryDirty(bookName, item);
          updateWorldInfoBookEntry(loadedBookData, item.uid, { key: keyInput.value });
          worldAutoSaver.schedule(bookName, loadedBookData);
          const fresh = readWorldInfoEntries(loadedBookData).entries.find(
            e => String(e.uid) === String(item.uid),
          );
          keyInput.classList.toggle('is-warn-border', Boolean(fresh?.hasEmptyKeywordWarning));
          refreshEditorEmptyKeyAlert();
        });
        keyInput.addEventListener('blur', () => {
          const fresh = readWorldInfoEntries(loadedBookData).entries.find(
            e => String(e.uid) === String(item.uid),
          );
          if (fresh) {
            keyInput.value = formatWorldInfoKeywords(fresh.keys);
          }
        });
        keyField.append(keyInput);
        editor.append(keyField);

        // 第三行：人话插入位置 + (@D 深度与角色) + 顺序权重
        const posRow = el('div', 'stm-wi-pos-grid');
        const posField = el('div', 'stm-wi-field');
        posField.append(el('label', 'stm-cw-sublabel', '插入位置'));
        const posSelect = el('select', 'stm-cw-select');
        for (const optMeta of WI_POSITION_OPTIONS) {
          if (optMeta.advancedOnly && item.position !== optMeta.value) continue;
          const opt = el('option', '', optMeta.label);
          opt.value = String(optMeta.value);
          opt.selected = item.position === optMeta.value;
          posSelect.append(opt);
        }
        posSelect.addEventListener('change', () => {
          markWorldEntryDirty(bookName, item);
          updateWorldInfoBookEntry(loadedBookData, item.uid, {
            position: Number(posSelect.value),
          });
          worldAutoSaver.schedule(bookName, loadedBookData);
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
            anchorUid: item.uid,
          });
        });
        posField.append(posSelect);
        posRow.append(posField);

        if (item.position === 4) {
          const depthField = el('div', 'stm-wi-field is-narrow');
          depthField.append(el('label', 'stm-cw-sublabel', '注入深度 @D'));
          const depthInput = el('input', 'stm-cw-input');
          depthInput.type = 'number';
          depthInput.min = '0';
          depthInput.max = '999';
          depthInput.value = String(item.depth);
          depthInput.addEventListener('input', () => {
            markWorldEntryDirty(bookName, item);
            updateWorldInfoBookEntry(loadedBookData, item.uid, {
              depth: Number(depthInput.value),
            });
            worldAutoSaver.schedule(bookName, loadedBookData);
            refreshEditorEmptyKeyAlert();
          });
          depthField.append(depthInput);

          const roleField = el('div', 'stm-wi-field');
          roleField.append(el('label', 'stm-cw-sublabel', '注入角色'));
          const roleSelect = el('select', 'stm-cw-select');
          for (const rMeta of WI_DEPTH_ROLE_OPTIONS) {
            const opt = el('option', '', rMeta.label);
            opt.value = String(rMeta.value);
            opt.selected = item.role === rMeta.value;
            roleSelect.append(opt);
          }
          roleSelect.addEventListener('change', () => {
            markWorldEntryDirty(bookName, item);
            updateWorldInfoBookEntry(loadedBookData, item.uid, {
              role: Number(roleSelect.value),
            });
            worldAutoSaver.schedule(bookName, loadedBookData);
            refreshEditorEmptyKeyAlert();
          });
          roleField.append(roleSelect);
          posRow.append(depthField, roleField);
        }

        const orderField = el('div', 'stm-wi-field is-narrow');
        orderField.append(el('label', 'stm-cw-sublabel', '顺序权重'));
        const orderInput = el('input', 'stm-cw-input');
        orderInput.type = 'number';
        orderInput.min = '-9999';
        orderInput.max = '99999';
        orderInput.value = String(item.order);
        orderInput.addEventListener('input', () => {
          markWorldEntryDirty(bookName, item);
          updateWorldInfoBookEntry(loadedBookData, item.uid, {
            order: Number(orderInput.value),
          });
          worldAutoSaver.schedule(bookName, loadedBookData);
        });
        orderField.append(orderInput);
        posRow.append(orderField);
        editor.append(posRow);

        // 第三行半：单条双递归防连环触发开关（不可递归 + 防止进一步递归）
        const recRow = el('div', 'stm-wi-recursion-row');
        recRow.append(el('span', 'stm-cw-sublabel stm-wi-recursion-label', '防递归扫描'));
        const makeRecChip = (fieldKey, labelText, tipText, checkedVal) => {
          const chip = el(
            'label',
            `stm-wi-recursion-chip${checkedVal ? ' is-checked' : ''}`,
          );
          chip.title = tipText;
          const cb = el('input', 'stm-wi-recursion-check');
          cb.type = 'checkbox';
          cb.checked = Boolean(checkedVal);
          cb.dataset.stmWiRecField = fieldKey;
          cb.addEventListener('change', () => {
            markWorldEntryDirty(bookName, item);
            updateWorldInfoBookEntry(loadedBookData, item.uid, { [fieldKey]: cb.checked });
            worldAutoSaver.schedule(bookName, loadedBookData);
            chip.classList.toggle('is-checked', cb.checked);
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
              anchorUid: item.uid,
            });
          });
          chip.append(cb, el('span', '', labelText));
          return chip;
        };
        recRow.append(
          makeRecChip(
            'excludeRecursion',
            '不可递归',
            '开启后：其他世界书条目正文提到本条关键词时，不会连带触发本条',
            item.excludeRecursion,
          ),
          makeRecChip(
            'preventRecursion',
            '防止进一步递归',
            '开启后：本条被触发时，不会拿本条正文继续去触发别的世界书条目',
            item.preventRecursion,
          ),
        );
        editor.append(recRow);

        // 第四行：条目正文（保持列表原位高度固定不拖长页面，右上角提供全屏编辑按钮）
        const contentField = el('div', 'stm-wi-field');
        const contentHead = el('div', 'stm-cw-bind-head');
        contentHead.append(el('label', 'stm-cw-sublabel', '条目正文设定'));
        const contentTools = el('div', 'stm-wi-content-tools');
        const contentCountSpan = el(
          'span',
          'stm-cw-muted-note',
          `正文 ${item.contentCharCount} 字`,
        );
        const copyContentBtn = el('button', 'stm-cw-mini-btn stm-wi-copy-content-btn');
        copyContentBtn.type = 'button';
        copyContentBtn.title = '一键复制当前条目正文到剪贴板';
        copyContentBtn.setAttribute('aria-label', '复制条目正文');
        const copyContentLabel = el('span', '', '复制正文');
        copyContentBtn.append(
          createIconNode(doc, 'copy', 'stm-inline-svg'),
          copyContentLabel,
        );
        const expandContentBtn = el('button', 'stm-cw-mini-btn stm-fs-expand-btn');
        expandContentBtn.type = 'button';
        expandContentBtn.title = '全屏查看与编辑正文';
        expandContentBtn.setAttribute('aria-label', '全屏查看与编辑条目正文');
        expandContentBtn.append(
          createIconNode(doc, 'maximize', 'stm-inline-svg'),
          el('span', '', '全屏'),
        );
        contentTools.append(contentCountSpan, copyContentBtn, expandContentBtn);
        contentHead.append(contentTools);

        const contentArea = el('textarea', 'stm-cw-textarea');
        contentArea.rows = 6;
        contentArea.placeholder = '在此输入要发送给 AI 的世界观、人物关系、地点法则或状态说明…';
        contentArea.value = item.content;
        copyContentBtn.addEventListener('click', async evt => {
          evt.preventDefault();
          evt.stopPropagation();
          const rawText = String(contentArea.value || '');
          if (!rawText.trim()) {
            toastMessage('当前条目正文为空', 'info');
            return;
          }
          const ok = await copyTextSafely(rawText, globalThis);
          if (ok) {
            copyContentLabel.textContent = '已复制';
            copyContentBtn.classList.add('is-copied');
            toastMessage(`已复制条目正文（${countUnicodeChars(rawText)} 字）`, 'success');
            setTimeout(() => {
              if (copyContentBtn.isConnected) {
                copyContentLabel.textContent = '复制正文';
                copyContentBtn.classList.remove('is-copied');
              }
            }, 1400);
          } else {
            toastMessage('复制失败，请手动全选正文复制', 'warning');
          }
        });
        const applyContentValue = nextVal => {
          markWorldEntryDirty(bookName, item);
          updateWorldInfoBookEntry(loadedBookData, item.uid, { content: nextVal });
          contentCountSpan.textContent = `正文 ${countUnicodeChars(nextVal)} 字`;
          if (entryTokenTagEl) {
            const liveTok = computeWorldBookTokenStats([{ uid: item.uid, content: nextVal }]).totalTokens;
            entryTokenTagEl.textContent = `~${liveTok.toLocaleString()}t`;
            entryTokenTagEl.classList.toggle('is-heavy', liveTok >= 1000);
          }
          worldAutoSaver.schedule(bookName, loadedBookData);
          refreshEditorEmptyKeyAlert();
        };
        contentArea.addEventListener('input', () => {
          applyContentValue(contentArea.value);
        });
        expandContentBtn.addEventListener('click', evt => {
          evt.preventDefault();
          evt.stopPropagation();
          const entryTitle = String(commentInput.value || item.comment || `条目 #${item.uid}`).trim();
          openFullscreenTextEditor({
            doc,
            title: entryTitle,
            subtitle: `世界书「${bookName}」 · UID #${item.uid}`,
            value: contentArea.value,
            placeholder: contentArea.placeholder,
            unitLabel: '字',
            onInput: nextVal => {
              contentArea.value = nextVal;
              applyContentValue(nextVal);
            },
            onCommit: nextVal => {
              if (contentArea.value !== nextVal) {
                contentArea.value = nextVal;
                applyContentValue(nextVal);
              }
            },
          });
        });
        contentField.append(contentHead, contentArea);
        editor.append(contentField);

        // 第五行：底部 UID 标记 + 复制条目 + 二次确认安全删除
        const footRow = el('div', 'stm-wi-editor-foot');
        footRow.append(el('span', 'stm-cw-muted-note', `条目 UID #${item.uid} · 修改后 0.3 秒自动落盘生效`));

        const footActions = el('div', 'stm-wi-editor-foot-actions');
        const isEntrySessionDirty = Boolean(
          wiEntryOpenSnapshot &&
            wiEntryOpenSnapshot.bookName === bookName &&
            wiEntryOpenSnapshot.uid === String(item.uid) &&
            wiEntryOpenSnapshot.dirty,
        );
        const revertEntryBtn = el('button', 'stm-cw-mini-btn stm-wi-entry-revert-btn');
        revertEntryBtn.type = 'button';
        revertEntryBtn.hidden = !isEntrySessionDirty;
        revertEntryBtn.title = '一键还原到本次展开此条目之前的全部内容与设置';
        revertEntryBtn.append(
          createIconNode(doc, 'undo', 'stm-inline-svg'),
          el('span', '', '撤销本次修改'),
        );
        revertEntryBtn.addEventListener('click', () => {
          if (
            !wiEntryOpenSnapshot ||
            wiEntryOpenSnapshot.bookName !== bookName ||
            wiEntryOpenSnapshot.uid !== String(item.uid) ||
            !wiEntryOpenSnapshot.dirty
          ) {
            return;
          }
          const rawKey = findRawWorldEntryKey(loadedBookData, item.uid);
          if (rawKey !== null) {
            loadedBookData.entries[rawKey] = safeDeepClone(wiEntryOpenSnapshot.entryClone);
          }
          if (wiHasGroups && !isExternalEntryGroups) {
            assignWorldInfoEntryToGroup(loadedBookData, item.uid, wiEntryOpenSnapshot.groupId || '');
          }
          if (
            wiEntryOpenSnapshot.undoStepId &&
            wiEditUndoStack.length > 0 &&
            wiEditUndoStack[wiEditUndoStack.length - 1].id === wiEntryOpenSnapshot.undoStepId
          ) {
            wiEditUndoStack.pop();
          }
          wiEntryOpenSnapshot.dirty = false;
          wiEntryOpenSnapshot.undoStepId = 0;
          wiEntryOpenSnapshot.bookClone = safeDeepClone(loadedBookData);
          worldAutoSaver.schedule(bookName, loadedBookData);
          toastMessage(`已撤销本次对「${item.displayTitle}」的修改`, 'success');
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
            anchorUid: item.uid,
          });
        });
        liveRefs.wiEntryRevertBtnEl = revertEntryBtn;

        const getFreshWorldEntry = () =>
          (loadedBookData?.entries && loadedBookData.entries[item.uid]) || item;
        const checkWorldSaved = () => {
          const draft = buildWorldLibraryDraft(getFreshWorldEntry(), bookName);
          return draft ? findMatchingLibraryItem(readEntryLibraryItems(store), draft) : null;
        };
        const initialLibHit = checkWorldSaved();
        const saveLibBtn = el(
          'button',
          `stm-cw-mini-btn stm-el-save-btn${initialLibHit ? ' is-saved' : ''}`,
        );
        saveLibBtn.type = 'button';
        saveLibBtn.title = initialLibHit
          ? '已收藏在条目库（再次点击可同步最新修改内容）'
          : '将此世界书条目存进通用条目库，随时塞进任意世界书或预设';
        const saveLibText = el('span', '', initialLibHit ? '已存条目库' : '存进条目库');
        saveLibBtn.append(createIconNode(doc, 'star', 'stm-inline-svg'), saveLibText);
        saveLibBtn.addEventListener('click', () => {
          const draft = buildWorldLibraryDraft(getFreshWorldEntry(), bookName);
          if (!draft) return;
          const res = upsertEntryLibraryItem(store, draft, { doc });
          if (res.ok) {
            saveLibBtn.classList.add('is-saved');
            saveLibText.textContent = '已存条目库';
            saveLibBtn.title = '已收藏在条目库（再次点击可同步最新修改内容）';
            toastMessage(
              res.action === 'updated'
                ? `已更新条目库中的「${draft.title}」`
                : `已存进条目库：${draft.title}`,
              'success',
            );
          }
        });

        const dupBtn = el('button', 'stm-cw-mini-btn stm-wi-entry-dup-btn');
        dupBtn.type = 'button';
        dupBtn.title = '克隆当前条目为新条目（保留关键词、触发方式、位置与正文）';
        dupBtn.append(
          createIconNode(doc, 'copy', 'stm-inline-svg'),
          el('span', '', '克隆条目'),
        );
        dupBtn.addEventListener('click', () => {
          const preDupSnap = safeDeepClone(loadedBookData);
          const dupRes = duplicateWorldInfoBookEntry(loadedBookData, item.uid);
          if (!dupRes?.ok) {
            toastMessage('克隆条目失败，请刷新后重试', 'error');
            return;
          }
          pushWorldEditUndoStep(bookName, `克隆「${item.displayTitle}」`, {
            bookSnapshot: preDupSnap,
            expandedUid: item.uid,
          });
          confirmDeleteEntryUid = null;
          expandedEntryUid = dupRes.uid;
          captureWorldEntryOpenSnapshot(bookName, dupRes.uid);
          worldAutoSaver.schedule(bookName, loadedBookData);
          toastMessage(`已克隆为「${dupRes.entry.comment}」`, 'success');
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
            anchorUid: dupRes.uid,
            focusUid: dupRes.uid,
          });
        });

        const isConfirmDel = String(confirmDeleteEntryUid) === String(item.uid);
        const delBtn = el(
          'button',
          `stm-cw-mini-btn${isConfirmDel ? ' is-danger' : ''}`,
        );
        delBtn.type = 'button';
        delBtn.append(
          createIconNode(doc, 'trash', 'stm-inline-svg'),
          el('span', '', isConfirmDel ? '确认删除此条目?' : '删除条目'),
        );
        delBtn.addEventListener('click', () => {
          if (!isConfirmDel) {
            confirmDeleteEntryUid = item.uid;
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
              anchorUid: item.uid,
            });
            return;
          }
          pushWorldEditUndoStep(bookName, `删除「${item.displayTitle}」`, {
            expandedUid: item.uid,
          });
          deleteWorldInfoBookEntry(loadedBookData, item.uid);
          confirmDeleteEntryUid = null;
          expandedEntryUid = null;
          wiEntryOpenSnapshot = null;
          worldAutoSaver.schedule(bookName, loadedBookData);
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        footActions.append(revertEntryBtn, saveLibBtn, dupBtn, delBtn);
        footRow.append(footActions);
        editor.append(footRow);

        card.append(editor);
      }

      return card;
    };

    const activePageSize = getWorldStudioState().entryPageSize || 0;
    const focusKey =
      focusUid !== null && focusUid !== undefined && focusUid !== '' ? String(focusUid) : '';

    const paginateEntryList = (items, pageSize, requestedPage) => {
      const totalItems = items.length;
      if (pageSize <= 0 || totalItems <= pageSize) {
        return {
          paged: items,
          page: 1,
          totalPages: 1,
          startIdx: 0,
          endIdx: totalItems,
          totalItems,
          isPaginated: false,
        };
      }
      const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
      let nextPage = Math.trunc(Number(requestedPage) || 1);
      if (focusKey) {
        const hitIdx = items.findIndex(it => String(it.uid) === focusKey);
        if (hitIdx >= 0) {
          nextPage = Math.floor(hitIdx / pageSize) + 1;
        }
      }
      const page = Math.min(totalPages, Math.max(1, nextPage));
      const startIdx = (page - 1) * pageSize;
      const endIdx = Math.min(totalItems, startIdx + pageSize);
      return {
        paged: items.slice(startIdx, endIdx),
        page,
        totalPages,
        startIdx,
        endIdx,
        totalItems,
        isPaginated: true,
      };
    };

    const buildWiPaginationBar = ({
      page,
      totalPages,
      totalItems,
      startIdx,
      endIdx,
      compact = false,
      onPageChange,
    }) => {
      const bar = el('div', `stm-wi-pager${compact ? ' is-compact' : ''}`);
      const prevBtn = el('button', 'stm-cw-mini-btn stm-wi-pager-prev', '‹ 上一页');
      prevBtn.type = 'button';
      prevBtn.disabled = page <= 1;
      prevBtn.addEventListener('click', () => {
        if (page > 1) onPageChange(page - 1);
      });

      const infoWrap = el('div', 'stm-wi-pager-info');
      const pageSelect = el('select', 'stm-cw-mini-select stm-wi-pager-select');
      pageSelect.setAttribute('aria-label', '选择世界书页码');
      for (let p = 1; p <= totalPages; p += 1) {
        const opt = el('option', '', `第 ${p} / ${totalPages} 页`);
        opt.value = String(p);
        opt.selected = p === page;
        pageSelect.append(opt);
      }
      pageSelect.addEventListener('change', () => {
        const picked = Math.min(totalPages, Math.max(1, Math.trunc(Number(pageSelect.value) || 1)));
        if (picked !== page) onPageChange(picked);
      });

      const rangeSpan = el(
        'span',
        'stm-wi-pager-range',
        `（${startIdx + 1}–${endIdx} / 共 ${totalItems} 条）`,
      );
      infoWrap.append(pageSelect, rangeSpan);

      const nextBtn = el('button', 'stm-cw-mini-btn stm-wi-pager-next', '下一页 ›');
      nextBtn.type = 'button';
      nextBtn.disabled = page >= totalPages;
      nextBtn.addEventListener('click', () => {
        if (page < totalPages) onPageChange(page + 1);
      });

      bar.append(prevBtn, infoWrap, nextBtn);
      return bar;
    };

    const buildLargeBookPerfTip = shownCount => {
      const tip = el('div', 'stm-wi-perf-tip');
      tip.append(
        el(
          'span',
          'stm-wi-perf-tip-text',
          `当前一次展开了 ${shownCount} 条条目，翻动卡顿可切分页提速`,
        ),
      );
      const actions = el('div', 'stm-wi-perf-tip-actions');
      const applyBtn = el('button', 'stm-cw-mini-btn is-accent stm-wi-perf-tip-apply', '切至 50 条/页');
      applyBtn.type = 'button';
      applyBtn.addEventListener('click', () => {
        wiCurrentPage = 1;
        wiGroupPages.clear();
        updateWorldStudioState({ entryPageSize: 50 });
        toastMessage('已切换为每页 50 条，大世界书翻动更流畅（可在筛选栏随时改回「分页：全部」）', 'success');
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
          preserveScroll: false,
        });
      });
      const dismissBtn = el('button', 'stm-ghost-link stm-wi-perf-tip-dismiss', '暂不');
      dismissBtn.type = 'button';
      dismissBtn.addEventListener('click', () => {
        wiLargeBookTipDismissed.add(bookName);
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
      });
      actions.append(applyBtn, dismissBtn);
      tip.append(actions);
      return tip;
    };

    if (!wiHasGroups || sortingByWiTokens) {
      if (
        activePageSize === 0 &&
        visibleEntries.length >= WI_LARGE_BOOK_TIP_THRESHOLD &&
        !wiLargeBookTipDismissed.has(bookName)
      ) {
        outNodes.push(buildLargeBookPerfTip(visibleEntries.length));
      }
      const flatPageState = paginateEntryList(visibleEntries, activePageSize, wiCurrentPage);
      wiCurrentPage = flatPageState.page;
      const onFlatPageChange = nextPage => {
        wiCurrentPage = nextPage;
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName, {
          preserveScroll: false,
        });
      };
      if (flatPageState.isPaginated) {
        outNodes.push(buildWiPaginationBar({ ...flatPageState, onPageChange: onFlatPageChange }));
      }
      for (const item of flatPageState.paged) {
        outNodes.push(buildWorldEntryCard(item));
      }
      if (flatPageState.isPaginated) {
        outNodes.push(buildWiPaginationBar({ ...flatPageState, onPageChange: onFlatPageChange }));
      }
      commitNodes();
      return;
    }

    // 有世界书分组时：极简细线折叠节 + 整组总控 + 搜索命中自动临时展开
    const isSearching = Boolean(wiSearchQuery.trim());
    const allByGroup = new Map();
    const visibleByGroup = new Map();
    for (const g of wiGroupState.groups) {
      allByGroup.set(g.id, []);
      visibleByGroup.set(g.id, []);
    }
    const allUngrouped = [];
    const visibleUngrouped = [];

    for (const item of stats.entries) {
      const gid = wiGroupState.entries[String(item.uid)]?.groupId || '';
      if (gid && allByGroup.has(gid)) allByGroup.get(gid).push(item);
      else allUngrouped.push(item);
    }
    for (const item of visibleEntries) {
      const gid = wiGroupState.entries[String(item.uid)]?.groupId || '';
      if (gid && visibleByGroup.has(gid)) visibleByGroup.get(gid).push(item);
      else visibleUngrouped.push(item);
    }

    // 构建二级树形分组索引（外部插件分组保持扁平一层，伴侣分组支持顶级 -> 二级子分组嵌套）
    const topLevelGroups = [];
    const childrenByParentId = new Map();
    const validTopGroupIds = new Set(
      wiGroupState.groups.filter(g => !g.parentId).map(g => g.id),
    );
    for (const g of wiGroupState.groups) {
      if (!isExternalEntryGroups && g.parentId && validTopGroupIds.has(g.parentId)) {
        if (!childrenByParentId.has(g.parentId)) childrenByParentId.set(g.parentId, []);
        childrenByParentId.get(g.parentId).push(g);
      } else {
        topLevelGroups.push(g);
      }
    }

    const buildWiEntryGroupSection = (
      group,
      siblingIdx,
      { depth = 0, siblingCount = topLevelGroups.length, parentGroup = null } = {},
    ) => {
      const childGroups =
        depth === 0 && !isExternalEntryGroups ? childrenByParentId.get(group.id) || [] : [];
      const directVisible = visibleByGroup.get(group.id) || [];
      const subtreeIds = getWorldInfoEntryGroupSubtreeIds(wiGroupState, group.id);
      const subtreeAll = [];
      const subtreeVisible = [];
      for (const sid of subtreeIds) {
        subtreeAll.push(...(allByGroup.get(sid) || []));
        subtreeVisible.push(...(visibleByGroup.get(sid) || []));
      }
      if (isSearching && subtreeVisible.length === 0) return null;
      if (wiFilterMode !== 'all' && subtreeVisible.length === 0 && subtreeAll.length > 0) {
        return null;
      }

      const enabledInGroup = subtreeAll.filter(e => e.enabled).length;
      const ptKey = `${bookName}::${group.id}`;
      const effectiveCollapsed = isExternalEntryGroups
        ? ptWiEntryCollapseState.has(ptKey)
          ? ptWiEntryCollapseState.get(ptKey)
          : Boolean(group.collapsed)
        : Boolean(group.collapsed);
      const isCreatingSubHere =
        depth === 0 && !isExternalEntryGroups && creatingWiSubgroupParentId === group.id;
      const groupOpen = isSearching || isCreatingSubHere ? true : !effectiveCollapsed;
      const sec = el(
        'div',
        `stm-entry-group-section${depth > 0 ? ' is-subgroup' : ''}${groupOpen ? ' is-open' : ''}`,
      );
      sec.dataset.stmWiGroupId = group.id;
      if (depth > 0 && group.parentId) {
        sec.dataset.stmWiParentGroupId = group.parentId;
      }

      const head = el('div', 'stm-entry-group-head');

      const anyOn = subtreeAll.length > 0 && enabledInGroup > 0;
      const groupMemberUids = new Set(subtreeAll.map(e => String(e.uid)));
      const rememberedCount = !anyOn
        ? readWorldInfoEntryGroupToggleMemory(loadedBookData, group.id, groupMemberUids).length
        : 0;
      const hasPartialMemory = !anyOn && rememberedCount > 0 && rememberedCount < subtreeAll.length;
      const scopeHint = childGroups.length > 0 ? '（含全部子分组）' : '';
      const swLabel = el('label', 'stm-wi-switch');
      swLabel.title = anyOn
        ? `停用「${group.name}」组内条目${scopeHint}（自动记住当前 ${enabledInGroup} 条开关状态）`
        : hasPartialMemory
          ? `恢复「${group.name}」上次开启的 ${rememberedCount} 条${scopeHint}`
          : `启用「${group.name}」组内全部条目${scopeHint}`;
      const swInput = el('input', 'stm-wi-switch-input stm-wi-group-master-input');
      swInput.type = 'checkbox';
      swInput.checked = anyOn;
      const swTrack = el('span', 'stm-wi-switch-track');
      swLabel.append(swInput, swTrack);
      swLabel.addEventListener('click', evt => evt.stopPropagation());
      swInput.addEventListener('change', () => {
        setWorldInfoEntryGroupEnabled(loadedBookData, group.id, swInput.checked, {
          getContext,
          bookName,
        });
        worldAutoSaver.schedule(bookName, loadedBookData);
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
      });
      head.append(swLabel);

      if (renamingWiGroupId === group.id) {
        const rRow = el('div', 'stm-entry-group-rename-row');
        const rInput = el('input', 'stm-cw-input stm-entry-group-rename-input');
        rInput.type = 'text';
        rInput.value = renameWiGroupDraft;
        rInput.addEventListener('input', () => {
          renameWiGroupDraft = rInput.value;
        });
        const commitRename = () => {
          const nextName = String(renameWiGroupDraft || rInput.value || '').trim();
          if (nextName) {
            renameWorldInfoEntryGroup(loadedBookData, group.id, nextName);
            worldAutoSaver.schedule(bookName, loadedBookData);
          }
          renamingWiGroupId = '';
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        };
        rInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter' && !evt.isComposing) {
            evt.preventDefault();
            commitRename();
          } else if (evt.key === 'Escape') {
            renamingWiGroupId = '';
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
          }
        });
        const okBtn = el('button', 'stm-cw-mini-btn', '保存');
        okBtn.type = 'button';
        okBtn.addEventListener('click', commitRename);
        const cancelBtn = el('button', 'stm-ghost-link', '取消');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => {
          renamingWiGroupId = '';
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        rRow.append(rInput, okBtn, cancelBtn);
        head.append(rRow);
      } else {
        const toggleHeadBtn = el('button', 'stm-entry-group-toggle');
        toggleHeadBtn.type = 'button';
        toggleHeadBtn.setAttribute('aria-expanded', String(groupOpen));
        toggleHeadBtn.append(
          createIconNode(doc, 'chevron', 'stm-entry-group-chevron'),
          el('span', 'stm-entry-group-title', group.name),
        );
        if (isWboEntryGroups && group.mode && group.mode !== 'normal') {
          const modeLabelMap = { if_line: 'IF线', radio: '单选', scene: '场景' };
          const modeText = modeLabelMap[group.mode] || '';
          if (modeText) {
            toggleHeadBtn.append(
              el('span', `stm-wi-group-mode-badge is-${group.mode}`, modeText),
            );
          }
        }
        const countParts = [`${enabledInGroup}/${subtreeAll.length}`];
        if (childGroups.length > 0) {
          countParts.push(`${childGroups.length}子组`);
        }
        if (hasPartialMemory) {
          countParts.push(`记${rememberedCount}条`);
        }
        toggleHeadBtn.append(
          el('span', 'stm-entry-group-count', countParts.join(' · ')),
        );
        toggleHeadBtn.addEventListener('click', () => {
          if (isExternalEntryGroups) {
            ptWiEntryCollapseState.set(ptKey, !effectiveCollapsed);
          } else {
            setWorldInfoEntryGroupCollapsed(loadedBookData, group.id, !group.collapsed);
            worldAutoSaver.schedule(bookName, loadedBookData);
          }
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        });
        head.append(toggleHeadBtn);

        const showGroupActions = !isWboEntryGroups && (!isPtEntryGroups || wiGroupManageOpen);
        if (showGroupActions) {
          const gActions = el('div', 'stm-entry-group-actions');
          if (!isPtEntryGroups && !worldOrderLocked && siblingCount > 1) {
            const gUp = el('button', 'stm-prompt-order-btn');
            gUp.type = 'button';
            gUp.disabled = siblingIdx === 0;
            gUp.title = depth > 0 ? '同级子分组上移' : '分组上移';
            gUp.innerHTML = svgMarkup('arrowup');
            gUp.addEventListener('click', evt => {
              evt.stopPropagation();
              if (moveWorldInfoEntryGroupOrder(loadedBookData, group.id, 'up')) {
                worldAutoSaver.schedule(bookName, loadedBookData);
                renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
              }
            });
            const gDown = el('button', 'stm-prompt-order-btn');
            gDown.type = 'button';
            gDown.disabled = siblingIdx >= siblingCount - 1;
            gDown.title = depth > 0 ? '同级子分组下移' : '分组下移';
            gDown.innerHTML = svgMarkup('arrowdown');
            gDown.addEventListener('click', evt => {
              evt.stopPropagation();
              if (moveWorldInfoEntryGroupOrder(loadedBookData, group.id, 'down')) {
                worldAutoSaver.schedule(bookName, loadedBookData);
                renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
              }
            });
            gActions.append(gUp, gDown);
          }

          if (depth === 0 && !isExternalEntryGroups) {
            const addSubBtn = el(
              'button',
              `stm-ghost-link stm-wi-add-subgroup-btn${isCreatingSubHere ? ' is-active' : ''}`,
              '+子组',
            );
            addSubBtn.type = 'button';
            addSubBtn.title = `在「${group.name}」下新建二级子分组`;
            addSubBtn.addEventListener('click', evt => {
              evt.stopPropagation();
              confirmDeleteWiGroupId = '';
              renamingWiGroupId = '';
              if (creatingWiSubgroupParentId === group.id) {
                creatingWiSubgroupParentId = '';
                newWiSubgroupDraft = '';
              } else {
                creatingWiSubgroupParentId = group.id;
                newWiSubgroupDraft = '';
                if (group.collapsed) {
                  setWorldInfoEntryGroupCollapsed(loadedBookData, group.id, false);
                  worldAutoSaver.schedule(bookName, loadedBookData);
                }
              }
              renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            });
            gActions.append(addSubBtn);
          }

          const renBtn = el('button', 'stm-ghost-link', '改名');
          renBtn.type = 'button';
          renBtn.addEventListener('click', evt => {
            evt.stopPropagation();
            confirmDeleteWiGroupId = '';
            creatingWiSubgroupParentId = '';
            renamingWiGroupId = group.id;
            renameWiGroupDraft = group.name;
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
          });

          const isConfirmDel = confirmDeleteWiGroupId === group.id;
          const delBtn = el(
            'button',
            `stm-ghost-link${isConfirmDel ? ' is-danger' : ''}`,
            isConfirmDel ? '确认解散?' : '解散',
          );
          delBtn.type = 'button';
          delBtn.title =
            depth > 0
              ? '仅解散此子分组，组内条目保留并自动退回上级父分组'
              : childGroups.length > 0
                ? '仅解散此父分组，旗下子分组自动升为一级分组，直属条目退回未分组（不删条目）'
                : '仅解散分组，条目全部保留并回到未分组';
          delBtn.addEventListener('click', evt => {
            evt.stopPropagation();
            if (!isConfirmDel) {
              confirmDeleteWiGroupId = group.id;
              renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
              return;
            }
            const delRes = deleteWorldInfoEntryGroup(loadedBookData, group.id);
            confirmDeleteWiGroupId = '';
            if (creatingWiSubgroupParentId === group.id) {
              creatingWiSubgroupParentId = '';
              newWiSubgroupDraft = '';
            }
            if (newWiGroupParentId === group.id) newWiGroupParentId = '';
            if (wiBatchNewGroupParentId === group.id) wiBatchNewGroupParentId = '';
            worldAutoSaver.schedule(bookName, loadedBookData);
            if (delRes?.returnedToParentId) {
              toastMessage(
                `已解散子分组「${group.name}」，组内条目已退回「${parentGroup?.name || '上级分组'}」`,
                'info',
              );
            } else if (delRes?.promotedChildrenCount > 0) {
              toastMessage(
                `已解散分组「${group.name}」，旗下 ${delRes.promotedChildrenCount} 个子分组已升为一级分组`,
                'info',
              );
            } else {
              toastMessage(`已解散分组「${group.name}」，条目已保留`, 'info');
            }
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
          });

          gActions.append(renBtn, delBtn);
          head.append(gActions);
        }
      }

      sec.append(head);
      if (groupOpen) {
        const body = el('div', 'stm-entry-group-body');

        if (isCreatingSubHere) {
          const subCreateRow = el('div', 'stm-wi-subgroup-create-row');
          const subInput = el('input', 'stm-cw-input stm-wi-subgroup-input');
          subInput.type = 'text';
          subInput.placeholder = `在「${group.name}」下新建子分组名…`;
          subInput.value = newWiSubgroupDraft;
          subInput.addEventListener('input', () => {
            newWiSubgroupDraft = subInput.value;
          });

          const commitSubCreate = () => {
            const clean = String(newWiSubgroupDraft || subInput.value || '').trim();
            if (!clean) {
              toastMessage('请先输入子分组名称', 'warning');
              return;
            }
            const res = createWorldInfoEntryGroup(loadedBookData, clean, {
              parentId: group.id,
            });
            if (res.ok) {
              creatingWiSubgroupParentId = '';
              newWiSubgroupDraft = '';
              worldAutoSaver.schedule(bookName, loadedBookData);
              toastMessage(`已在「${group.name}」下新建子分组「${res.group.name}」`, 'success');
              renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            }
          };

          subInput.addEventListener('keydown', evt => {
            if (evt.key === 'Enter' && !evt.isComposing) {
              evt.preventDefault();
              commitSubCreate();
            } else if (evt.key === 'Escape') {
              evt.preventDefault();
              creatingWiSubgroupParentId = '';
              newWiSubgroupDraft = '';
              renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
            }
          });

          const subOkBtn = el(
            'button',
            'stm-cw-mini-btn is-accent stm-wi-subgroup-submit-btn',
            '创建',
          );
          subOkBtn.type = 'button';
          subOkBtn.addEventListener('click', commitSubCreate);

          const subCancelBtn = el('button', 'stm-ghost-link', '取消');
          subCancelBtn.type = 'button';
          subCancelBtn.addEventListener('click', () => {
            creatingWiSubgroupParentId = '';
            newWiSubgroupDraft = '';
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
          });

          subCreateRow.append(subInput, subOkBtn, subCancelBtn);
          body.append(subCreateRow);
          queueMicrotask(() => {
            if (subInput.isConnected) subInput.focus?.({ preventScroll: true });
          });
        }

        const renderedChildSecs = [];
        if (childGroups.length > 0) {
          childGroups.forEach((childGrp, cIdx) => {
            const cSec = buildWiEntryGroupSection(childGrp, cIdx, {
              depth: 1,
              siblingCount: childGroups.length,
              parentGroup: group,
            });
            if (cSec) renderedChildSecs.push(cSec);
          });
        }

        for (const cSec of renderedChildSecs) {
          body.append(cSec);
        }

        if (directVisible.length > 0) {
          const grpPageKey = `${bookName}::g:${group.id}`;
          const grpPageState = paginateEntryList(
            directVisible,
            activePageSize,
            wiGroupPages.get(grpPageKey) || 1,
          );
          wiGroupPages.set(grpPageKey, grpPageState.page);
          const onGrpPageChange = nextPage => {
            wiGroupPages.set(grpPageKey, nextPage);
            renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
          };
          if (grpPageState.isPaginated) {
            body.append(
              buildWiPaginationBar({ ...grpPageState, compact: true, onPageChange: onGrpPageChange }),
            );
          }
          for (const item of grpPageState.paged) {
            body.append(buildWorldEntryCard(item));
          }
          if (grpPageState.isPaginated) {
            body.append(
              buildWiPaginationBar({ ...grpPageState, compact: true, onPageChange: onGrpPageChange }),
            );
          }
        } else if (renderedChildSecs.length === 0 && !isCreatingSubHere) {
          body.append(
            el(
              'div',
              'stm-entry-group-empty',
              depth === 0 && !isExternalEntryGroups
                ? '暂无条目，展开任意条目可在「所属分组」移入此组，或点右上角「+子组」继续细分'
                : '暂无条目，展开任意条目后可在「所属分组」里移入此子组',
            ),
          );
        }
        sec.append(body);
      }
      return sec;
    };

    if (
      activePageSize === 0 &&
      !wiLargeBookTipDismissed.has(bookName) &&
      visibleEntries.length >= WI_LARGE_BOOK_TIP_THRESHOLD
    ) {
      let maxOpenDirectCount = 0;
      for (const g of wiGroupState.groups) {
        const ptKey = `${bookName}::${g.id}`;
        const collapsed = isExternalEntryGroups
          ? ptWiEntryCollapseState.has(ptKey)
            ? ptWiEntryCollapseState.get(ptKey)
            : Boolean(g.collapsed)
          : Boolean(g.collapsed);
        if (isSearching || !collapsed) {
          const c = (visibleByGroup.get(g.id) || []).length;
          if (c > maxOpenDirectCount) maxOpenDirectCount = c;
        }
      }
      if ((isSearching || !ungroupedWiCollapsed) && visibleUngrouped.length > maxOpenDirectCount) {
        maxOpenDirectCount = visibleUngrouped.length;
      }
      if (maxOpenDirectCount >= WI_LARGE_BOOK_TIP_THRESHOLD) {
        outNodes.push(buildLargeBookPerfTip(maxOpenDirectCount));
      }
    }

    if (isPtEntryGroups) {
      // 预设转移工具区间分组：严格按世界书真实条目顺序就地交错渲染分组与未分组条目
      const groupById = new Map(wiGroupState.groups.map((g, idx) => [g.id, { group: g, idx }]));
      const renderedPtGroups = new Set();
      for (const item of visibleEntries) {
        const gid = wiGroupState.entries[String(item.uid)]?.groupId || '';
        if (gid && groupById.has(gid)) {
          if (renderedPtGroups.has(gid)) continue;
          renderedPtGroups.add(gid);
          const meta = groupById.get(gid);
          const sec = buildWiEntryGroupSection(meta.group, meta.idx, {
            depth: 0,
            siblingCount: wiGroupState.groups.length,
            parentGroup: null,
          });
          if (sec) outNodes.push(sec);
        } else {
          outNodes.push(buildWorldEntryCard(item));
        }
      }
      commitNodes();
      return;
    }

    topLevelGroups.forEach((group, gIdx) => {
      const sec = buildWiEntryGroupSection(group, gIdx, {
        depth: 0,
        siblingCount: topLevelGroups.length,
        parentGroup: null,
      });
      if (sec) outNodes.push(sec);
    });

    if (visibleUngrouped.length > 0) {
      const enabledUngrouped = allUngrouped.filter(e => e.enabled).length;
      const unOpen = isSearching ? true : !ungroupedWiCollapsed;
      const unSec = el('div', `stm-entry-group-section is-ungrouped${unOpen ? ' is-open' : ''}`);
      const unHead = el('div', 'stm-entry-group-head');
      const unToggle = el('button', 'stm-entry-group-toggle');
      unToggle.type = 'button';
      unToggle.setAttribute('aria-expanded', String(unOpen));
      unToggle.append(
        createIconNode(doc, 'chevron', 'stm-entry-group-chevron'),
        el('span', 'stm-entry-group-title', '未分组'),
        el('span', 'stm-entry-group-count', `${enabledUngrouped}/${allUngrouped.length}`),
      );
      unToggle.addEventListener('click', () => {
        ungroupedWiCollapsed = !ungroupedWiCollapsed;
        renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
      });
      unHead.append(unToggle);
      unSec.append(unHead);
      if (unOpen) {
        const unBody = el('div', 'stm-entry-group-body');
        const unPageKey = `${bookName}::ungrouped`;
        const unPageState = paginateEntryList(
          visibleUngrouped,
          activePageSize,
          wiGroupPages.get(unPageKey) || 1,
        );
        wiGroupPages.set(unPageKey, unPageState.page);
        const onUnPageChange = nextPage => {
          wiGroupPages.set(unPageKey, nextPage);
          renderWorldEntriesInto(listContainer, filterBarContainer, bookName);
        };
        if (unPageState.isPaginated) {
          unBody.append(
            buildWiPaginationBar({ ...unPageState, compact: true, onPageChange: onUnPageChange }),
          );
        }
        for (const item of unPageState.paged) {
          unBody.append(buildWorldEntryCard(item));
        }
        if (unPageState.isPaginated) {
          unBody.append(
            buildWiPaginationBar({ ...unPageState, compact: true, onPageChange: onUnPageChange }),
          );
        }
        unSec.append(unBody);
      }
      outNodes.push(unSec);
    }
    commitNodes();
  }

  function renderWorldTab(container) {
    const doc = globalThis.document;
    const ctx = getContext?.();
    const profile = readMergedCharProfile(ctx);
    const activation = readWorldActivation();

    // 若尚未选中具体世界书，默认选中角色主书或第一本真生效书
    if (!selectedWorldBook && activation.defaultBookName) {
      selectedWorldBook = activation.defaultBookName;
    }
    // 若之前选中的书已被外部彻底删除，回退到默认生效书
    if (
      selectedWorldBook &&
      activation.worldNames.length > 0 &&
      !activation.worldNames.includes(selectedWorldBook)
    ) {
      selectedWorldBook = activation.defaultBookName || '';
    }

    if (selectedWorldBook && loadedBookName !== selectedWorldBook && loadingBookName !== selectedWorldBook) {
      void ensureWorldBookLoaded(selectedWorldBook);
    }

    // 1. 预设世界书占位槽 (`worldInfoBefore` & `worldInfoAfter`) 双双关闭自检护栏
    const slotDiag = inspectPresetWorldInfoSlots({ getContext });
    if (slotDiag.bothDisabled) {
      const slotAlert = el('div', 'stm-cw-alert is-slot-warn');
      const alertLeft = el('div', 'stm-cw-alert-text');
      alertLeft.append(
        createIconNode(doc, 'alert', 'stm-row-icon'),
        el('span', '', slotDiag.warningText),
      );
      const fixSlotBtn = el('button', 'stm-cw-alert-btn', '一键开启预设世界书槽位');
      fixSlotBtn.type = 'button';
      fixSlotBtn.addEventListener('click', async () => {
        const res = await enablePresetWorldInfoSlots({ getContext });
        if (res.ok) {
          toastMessage('已为你开启当前预设的前后置「世界书」占位槽', 'success');
          renderBodyPreservingScroll();
        }
      });
      slotAlert.append(alertLeft, fixSlotBtn);
      container.append(slotAlert);
    }

    // 2. 顶部「当前生效世界书」快捷切换胶囊栏 + 全部书库/全局开关管理 + 新建世界书
    const topCard = el('div', 'stm-cw-card stm-cw-world-top');
    const barHead = el('div', 'stm-cw-world-bar-head');

    const headLeft = el('div', 'stm-cw-card-title');
    headLeft.append(
      createIconNode(doc, 'globe', 'stm-row-icon'),
      el('strong', '', '当前对话'),
      el(
        'span',
        `stm-cw-mini-badge${activation.activeBooks.length > 0 ? ' is-live' : ''}`,
        activation.activeBooks.length > 0
          ? `${activation.activeBooks.length} 本生效`
          : '暂无生效',
      ),
    );

    const headRight = el('div', 'stm-cw-inline-actions stm-cw-world-toolbar-row');
    const embeddedInfo = inspectEmbeddedCharacterBook(ctx);

    const runEmbeddedReimport = async () => {
      if (reimportingBookBusy) return;
      reimportingBookBusy = true;
      try {
        if (
          embeddedInfo.bookName &&
          worldAutoSaver.getPendingBookName() === embeddedInfo.bookName
        ) {
          worldAutoSaver.cancel();
        }
        await flushAllPendingSaves();
        const res = await reimportEmbeddedCharacterBook({ getContext });
        reimportBookOpen = false;
        creatingBookOpen = false;
        selectedWorldBook = res.bookName;
        setSaveBadge('ok', `已覆盖重导：${res.bookName}`);
        toastMessage(
          `已从角色卡强制重导「${res.bookName}」（共 ${res.entryCount} 条设定）并绑为主书`,
          'success',
        );
        renderHeader();
        await ensureWorldBookLoaded(res.bookName, { forceReload: true });
        renderBodyPreservingScroll();
      } catch (err) {
        toastMessage(err?.message || '重导角色卡内嵌世界书失败', 'error');
      } finally {
        reimportingBookBusy = false;
      }
    };

    const runDeleteWorldBooks = async targetNames => {
      const list = (Array.isArray(targetNames) ? targetNames : [targetNames])
        .map(n => String(n || '').trim())
        .filter(Boolean);
      if (list.length === 0 || deletingBooksBusy) return;

      deletingBooksBusy = true;
      try {
        const pendingBook = worldAutoSaver.getPendingBookName();
        if (pendingBook && list.includes(pendingBook)) {
          worldAutoSaver.cancel();
        }
        await flushAllPendingSaves();

        const res = await deleteHostWorldBooks(list, { getContext, preferDirectApi: true });
        confirmDeleteBookName = '';
        confirmDeleteOutsideBook = '';
        confirmBatchDeleteBooks = false;
        for (const name of res.deleted) {
          librarySelectedBooks.delete(name);
        }
        if (res.deleted.length > 0) {
          updateWorldStudioState(
            cleanupDeletedWorldBookFavorites(getWorldStudioState(), res.deleted),
          );
        }

        if (res.deleted.includes(loadedBookName)) {
          loadedBookName = '';
          loadedBookData = null;
          loadingBookName = '';
        }

        const refreshedAct = readWorldActivation();
        if (selectedWorldBook && !refreshedAct.worldNames.includes(selectedWorldBook)) {
          selectedWorldBook = refreshedAct.defaultBookName || '';
          expandedEntryUid = null;
          confirmDeleteEntryUid = null;
        }
        if (refreshedAct.worldNames.length === 0) {
          libraryBatchMode = false;
        }

        if (res.deleted.length === 1) {
          setSaveBadge('ok', `已删除：${res.deleted[0]}`);
          toastMessage(`已从酒馆书库删除世界书「${res.deleted[0]}」`, 'success');
        } else if (res.deleted.length > 1) {
          setSaveBadge('ok', `已删除 ${res.deleted.length} 本世界书`);
          toastMessage(`已批量清理 ${res.deleted.length} 本世界书`, 'success');
        }
        if (res.failed.length > 0) {
          toastMessage(`部分世界书删除失败：${res.failed.join('、')}`, 'warning');
        }

        renderHeader();
        renderBodyPreservingScroll();
        if (selectedWorldBook && loadedBookName !== selectedWorldBook) {
          await ensureWorldBookLoaded(selectedWorldBook, { forceReload: true });
        }
      } catch (err) {
        toastMessage(err?.message || '删除世界书失败', 'error');
      } finally {
        deletingBooksBusy = false;
      }
    };

    const runRenameWorldBook = async (oldName, nextRawName) => {
      if (renamingBookBusy) return false;
      const trimmedOld = String(oldName || '').trim();
      const trimmedNew = String(nextRawName || '').trim();
      if (!trimmedOld) return false;
      if (!trimmedNew) {
        toastMessage('请先输入新的世界书名称', 'warning');
        return false;
      }
      renamingBookBusy = true;
      renderBodyPreservingScroll();
      try {
        await flushAllPendingSaves();
        const res = await renameHostWorldBook(trimmedOld, trimmedNew, {
          bookData: loadedBookName === trimmedOld ? loadedBookData : null,
          getContext,
          doc,
        });
        if (!res?.ok) {
          toastMessage(res?.error || '重命名世界书失败', 'warning');
          return false;
        }
        updateWorldStudioState(
          migrateRenamedWorldBookInStudio(getWorldStudioState(), trimmedOld, res.newName),
        );
        if (selectedWorldBook === trimmedOld) {
          selectedWorldBook = res.newName;
        }
        if (loadedBookName === trimmedOld) {
          loadedBookName = res.newName;
        }
        renamingBookTarget = '';
        renameBookDraft = '';
        const migratedBits = [];
        if (res.wasGlobal) migratedBits.push('全局启用');
        if (res.migratedPrimaryChars > 0) migratedBits.push(`${res.migratedPrimaryChars} 张角色主书`);
        if (res.migratedExtraChars > 0) migratedBits.push(`${res.migratedExtraChars} 项附加书`);
        const suffix = migratedBits.length > 0 ? `（已同步更新${migratedBits.join('、')}绑定）` : '';
        toastMessage(`已重命名为「${res.newName}」${suffix}`, 'success');
        renderHeader();
        renderBodyPreservingScroll();
        return true;
      } catch (err) {
        toastMessage(err?.message || '重命名世界书失败', 'error');
        return false;
      } finally {
        renamingBookBusy = false;
        if (isOpen) renderBodyPreservingScroll();
      }
    };

    const libBtn = el(
      'button',
      `stm-cw-mini-btn stm-cw-lib-btn${libraryOpen ? ' is-accent' : ''}`,
    );
    libBtn.type = 'button';
    libBtn.title = '展开全部世界书库（管理全局总开关、书本分组整理、改名、单删与批量清理）';
    libBtn.append(
      createIconNode(doc, 'layers', 'stm-inline-svg'),
      el('span', '', `书库管理 (${activation.worldNames.length})`),
    );
    libBtn.addEventListener('click', () => {
      libraryOpen = !libraryOpen;
      creatingBookOpen = false;
      reimportBookOpen = false;
      snapshotPanelOpen = false;
      renamingBookTarget = '';
      confirmDeleteBookName = '';
      confirmBatchDeleteBooks = false;
      renderBodyPreservingScroll();
    });

    const importBookBtn = el('button', 'stm-cw-mini-btn stm-cw-import-book-btn');
    importBookBtn.type = 'button';
    importBookBtn.disabled = importingBooksBusy;
    importBookBtn.title = '从本地导入世界书 JSON 文件（支持一次多选）';
    importBookBtn.append(
      createIconNode(doc, 'upload', 'stm-inline-svg'),
      el('span', '', importingBooksBusy ? '导入中…' : '导入'),
    );
    importBookBtn.addEventListener('click', () => {
      if (importingBooksBusy) return;
      doc.getElementById?.('stm-cw-world-import-input')?.remove?.();
      const picker = doc.createElement('input');
      picker.id = 'stm-cw-world-import-input';
      picker.type = 'file';
      picker.accept = '.json,application/json';
      picker.multiple = true;
      picker.style.display = 'none';
      picker.addEventListener('change', async () => {
        const files = picker.files ? [...picker.files] : [];
        picker.remove?.();
        if (files.length === 0) return;
        importingBooksBusy = true;
        renderBodyPreservingScroll();
        const importedNames = [];
        const errors = [];
        try {
          for (const file of files) {
            try {
              const res = await importWorldBookFileToHost(file, { getContext, doc });
              if (res?.ok && res.name) {
                importedNames.push(res.name);
              }
            } catch (err) {
              errors.push(`${file?.name || '世界书'}（${err?.message || '导入失败'}）`);
            }
          }
          if (importedNames.length > 0) {
            await refreshHostWorldInfoList({ getContext, doc });
            const latestName = importedNames[importedNames.length - 1];
            selectedWorldBook = latestName;
            loadedBookName = '';
            loadedBookData = null;
            toastMessage(
              importedNames.length === 1
                ? `已导入世界书「${latestName}」`
                : `已导入 ${importedNames.length} 本世界书`,
              'success',
            );
            void selectWorldBookAndLoad(latestName);
          } else if (errors.length === 0) {
            toastMessage('未导入新的世界书（已取消或同名跳过）', 'info');
          }
          if (errors.length > 0) {
            toastMessage(`部分世界书导入失败：${errors.join('；')}`, 'warning');
          }
        } finally {
          importingBooksBusy = false;
          renderBodyPreservingScroll();
        }
      });
      doc.body?.append(picker);
      picker.click?.();
    });

    const newBookBtn = el(
      'button',
      `stm-cw-mini-btn stm-cw-new-book-btn${creatingBookOpen ? ' is-accent' : ''}`,
    );
    newBookBtn.type = 'button';
    newBookBtn.title = '新建世界书';
    newBookBtn.append(
      createIconNode(doc, 'plus', 'stm-inline-svg'),
      el('span', '', '新建'),
    );
    newBookBtn.addEventListener('click', () => {
      creatingBookOpen = !creatingBookOpen;
      libraryOpen = false;
      reimportBookOpen = false;
      confirmDeleteOutsideBook = '';
      if (creatingBookOpen && !newBookNameDraft) {
        newBookNameDraft =
          profile.kind === 'char' && profile.name ? `${profile.name}设定集` : '新建世界书';
      }
      renderBodyPreservingScroll();
    });

    const exportBookBtn = el('button', 'stm-cw-mini-btn stm-cw-export-book-btn');
    exportBookBtn.type = 'button';
    exportBookBtn.disabled = exportingBookBusy || !selectedWorldBook;
    exportBookBtn.title = selectedWorldBook
      ? `将当前查看的世界书「${selectedWorldBook}」导出为 JSON 文件`
      : '请先选择一本世界书';
    exportBookBtn.append(
      createIconNode(doc, 'download', 'stm-inline-svg'),
      el('span', '', exportingBookBusy ? '导出中…' : '导出'),
    );
    exportBookBtn.addEventListener('click', async () => {
      if (exportingBookBusy || !selectedWorldBook) return;
      exportingBookBusy = true;
      renderBodyPreservingScroll();
      try {
        await flushAllPendingSaves();
        const bookToExport = selectedWorldBook;
        const dataToExport =
          loadedBookName === bookToExport && loadedBookData
            ? loadedBookData
            : await loadHostWorldBook(bookToExport, { getContext });
        const expRes = await exportWorldInfoBookToJsonFile(bookToExport, dataToExport, { doc });
        if (!expRes?.cancelled) {
          toastMessage(`已导出世界书「${expRes.fileName}」`, 'success');
        }
      } catch (err) {
        toastMessage(err?.message || '导出世界书失败', 'error');
      } finally {
        exportingBookBusy = false;
        renderBodyPreservingScroll();
      }
    });

    const renameBookBtn = el(
      'button',
      `stm-cw-mini-btn stm-cw-rename-book-btn${renamingBookTarget && renamingBookTarget === selectedWorldBook && !libraryOpen ? ' is-accent' : ''}`,
    );
    renameBookBtn.type = 'button';
    renameBookBtn.disabled = renamingBookBusy || !selectedWorldBook;
    renameBookBtn.title = selectedWorldBook
      ? `重命名当前世界书「${selectedWorldBook}」（自动同步更新角色绑书与全局启用）`
      : '请先选择一本世界书';
    renameBookBtn.append(
      createIconNode(doc, 'edit', 'stm-inline-svg'),
      el('span', '', renamingBookBusy ? '改名中…' : '改名'),
    );
    renameBookBtn.addEventListener('click', () => {
      if (!selectedWorldBook || renamingBookBusy) return;
      if (renamingBookTarget === selectedWorldBook && !libraryOpen) {
        renamingBookTarget = '';
        renameBookDraft = '';
      } else {
        renamingBookTarget = selectedWorldBook;
        renameBookDraft = selectedWorldBook;
        libraryOpen = false;
        creatingBookOpen = false;
        reimportBookOpen = false;
        snapshotPanelOpen = false;
        confirmDeleteOutsideBook = '';
      }
      renderBodyPreservingScroll();
    });

    const isConfirmDeleteOutside = Boolean(
      confirmDeleteOutsideBook && confirmDeleteOutsideBook === selectedWorldBook && !libraryOpen,
    );
    const deleteBookBtn = el(
      'button',
      `stm-cw-mini-btn stm-cw-delete-book-btn${isConfirmDeleteOutside ? ' is-danger' : ''}`,
    );
    deleteBookBtn.type = 'button';
    deleteBookBtn.disabled = deletingBooksBusy || !selectedWorldBook;
    deleteBookBtn.title = selectedWorldBook
      ? `从酒馆书库永久删除当前世界书「${selectedWorldBook}」`
      : '请先选择一本世界书';
    deleteBookBtn.append(
      createIconNode(doc, 'trash', 'stm-inline-svg'),
      el('span', '', deletingBooksBusy ? '删除中…' : '删除'),
    );
    deleteBookBtn.addEventListener('click', () => {
      if (!selectedWorldBook || deletingBooksBusy) return;
      if (confirmDeleteOutsideBook === selectedWorldBook && !libraryOpen) {
        confirmDeleteOutsideBook = '';
      } else {
        confirmDeleteOutsideBook = selectedWorldBook;
        libraryOpen = false;
        creatingBookOpen = false;
        reimportBookOpen = false;
        snapshotPanelOpen = false;
        renamingBookTarget = '';
      }
      renderBodyPreservingScroll();
    });

    const savedSnapshots = getWorldStudioState().toggleSnapshots || [];
    const snapshotBtn = el(
      'button',
      `stm-cw-mini-btn stm-cw-snapshot-btn${snapshotPanelOpen ? ' is-accent' : ''}`,
    );
    snapshotBtn.type = 'button';
    snapshotBtn.title = '保存或一键恢复当前世界书条目开关与全局世界书开关快照';
    snapshotBtn.append(
      createIconNode(doc, 'bookmark', 'stm-inline-svg'),
      el('span', '', savedSnapshots.length > 0 ? `快照 (${savedSnapshots.length})` : '快照'),
    );
    snapshotBtn.addEventListener('click', () => {
      snapshotPanelOpen = !snapshotPanelOpen;
      if (snapshotPanelOpen) {
        libraryOpen = false;
        creatingBookOpen = false;
        reimportBookOpen = false;
        renamingBookTarget = '';
        confirmDeleteOutsideBook = '';
        renamingSnapshotId = '';
        confirmDeleteSnapshotId = '';
      }
      renderBodyPreservingScroll();
    });

    headRight.append(
      libBtn,
      importBookBtn,
      exportBookBtn,
      renameBookBtn,
      deleteBookBtn,
      newBookBtn,
      snapshotBtn,
    );

    if (embeddedInfo.hasEmbedded) {
      const reimportBtn = el(
        'button',
        `stm-cw-mini-btn stm-cw-reimport-btn${reimportBookOpen ? ' is-accent' : ''}`,
      );
      reimportBtn.type = 'button';
      reimportBtn.title = `重导卡内书：从角色卡内嵌数据强制重导覆盖「${embeddedInfo.bookName}」（解决酒馆同名世界书跳过导入导致新条目丢失）`;
      reimportBtn.append(
        createIconNode(doc, 'refresh', 'stm-inline-svg'),
        el('span', '', '重导'),
      );
      reimportBtn.addEventListener('click', () => {
        reimportBookOpen = !reimportBookOpen;
        libraryOpen = false;
        creatingBookOpen = false;
        snapshotPanelOpen = false;
        confirmDeleteOutsideBook = '';
        renderBodyPreservingScroll();
      });
      headRight.append(reimportBtn);
    }

    const nativeWiBtn = el('button', 'stm-ghost-link stm-cw-world-native-btn', '原生面板 ›');
    nativeWiBtn.type = 'button';
    nativeWiBtn.title = '打开酒馆原生世界书高级管理面板';
    nativeWiBtn.addEventListener('click', async () => {
      await flushAllPendingSaves();
      close();
      openNativeDrawer('WI-SP-button', { getContext });
    });

    headRight.classList.add('stm-cw-world-global-bar');
    const titleRow = el('div', 'stm-cw-world-title-row');
    titleRow.append(headLeft, nativeWiBtn);
    barHead.append(headRight, titleRow);
    topCard.append(barHead);

    // 生效世界书胶囊栏（自动换行展示完整长书名；全局开启 / 当前聊天书 / 本档绑定自带快捷 × 关闭/解绑按钮） + 快速跳选任意书下拉框
    const capsuleRow = el('div', 'stm-cw-active-books-row');
    if (activation.activeBooks.length > 0) {
      const chipStrip = el('div', 'stm-cw-active-books-strip');
      for (const b of activation.activeBooks) {
        const isCurrent = b.name === selectedWorldBook;
        const isGlobalBook = Array.isArray(b.sources) && b.sources.includes('global');
        const isChatBook = Array.isArray(b.sources) && b.sources.includes('chat');
        const isChatBoundBook = Array.isArray(b.sources) && b.sources.includes('chat_bound');
        const hasChipClose = isGlobalBook || isChatBook || isChatBoundBook;
        const chip = el(
          'div',
          `stm-cw-book-chip${isCurrent ? ' is-selected' : ''}${isGlobalBook ? ' is-global' : ''}${hasChipClose ? ' has-close' : ''}`,
        );
        chip.setAttribute('role', 'button');
        chip.tabIndex = 0;
        chip.title = b.name;
        chip.append(
          el('span', 'stm-wi-dot is-keyword'),
          el('span', 'stm-cw-book-chip-name', b.name),
          el('span', 'stm-cw-book-chip-badge', b.sourceLabels.join(' · ')),
        );
        const activateChip = () => {
          if (selectedWorldBook === b.name) return;
          void selectWorldBookAndLoad(b.name);
        };
        chip.addEventListener('click', activateChip);
        chip.addEventListener('keydown', evt => {
          if (evt.key === 'Enter' || evt.key === ' ') {
            evt.preventDefault();
            activateChip();
          }
        });
        if (isGlobalBook) {
          const closeGlobalBtn = el('button', 'stm-cw-book-chip-close');
          closeGlobalBtn.type = 'button';
          closeGlobalBtn.title = `关闭全局世界书「${b.name}」`;
          closeGlobalBtn.setAttribute('aria-label', `关闭全局世界书「${b.name}」`);
          closeGlobalBtn.append(createIconNode(doc, 'close', 'stm-inline-svg'));
          closeGlobalBtn.addEventListener('click', evt => {
            evt.stopPropagation();
            const rec = applyManualGlobalToggle(b.name, false);
            toastMessage(
              rec.demotedToChatOnly
                ? `已取消「${b.name}」全局常驻，保留仅在当前存档生效`
                : `已关闭全局世界书「${b.name}」`,
              'info',
            );
            renderHeader();
            renderBodyPreservingScroll();
          });
          chip.append(closeGlobalBtn);
        } else if (isChatBook) {
          const closeChatBtn = el('button', 'stm-cw-book-chip-close stm-cw-book-chip-close-chat');
          closeChatBtn.type = 'button';
          closeChatBtn.title = `解绑当前聊天世界书「${b.name}」`;
          closeChatBtn.setAttribute('aria-label', `解绑当前聊天世界书「${b.name}」`);
          closeChatBtn.append(createIconNode(doc, 'close', 'stm-inline-svg'));
          closeChatBtn.addEventListener('click', async evt => {
            evt.stopPropagation();
            await flushAllPendingSaves();
            try {
              await bindChatWorldBook('', { getContext, doc });
              setSaveBadge('ok', '已解绑当前聊天书');
              toastMessage(`已解绑当前聊天世界书「${b.name}」`, 'info');
              renderHeader();
              renderBodyPreservingScroll();
            } catch (err) {
              toastMessage(err?.message || '解绑当前聊天世界书失败', 'error');
            }
          });
          chip.append(closeChatBtn);
        } else if (isChatBoundBook) {
          const closeBoundBtn = el('button', 'stm-cw-book-chip-close stm-cw-book-chip-close-bound');
          closeBoundBtn.type = 'button';
          closeBoundBtn.title = `解绑本档专属世界书「${b.name}」`;
          closeBoundBtn.setAttribute('aria-label', `解绑本档专属世界书「${b.name}」`);
          closeBoundBtn.append(createIconNode(doc, 'close', 'stm-inline-svg'));
          closeBoundBtn.addEventListener('click', async evt => {
            evt.stopPropagation();
            await flushAllPendingSaves();
            const res = toggleBookForActiveChat(b.name, false);
            if (!res.ok) return;
            toastMessage(`已解绑「${b.name}」的本档专属绑定`, 'info');
            renderHeader();
            renderBodyPreservingScroll();
          });
          chip.append(closeBoundBtn);
        }
        chipStrip.append(chip);
      }
      capsuleRow.append(chipStrip);
    }

    const extWorldGroups = readExternalWorldbookLibraryGroups({
      getContext,
      worldNames: activation.worldNames,
    });
    const formatBookJumpLabel = (wName, isAct) => {
      const alias = extWorldGroups.metaByBook?.[wName]?.alias || '';
      const display = alias && alias !== wName ? `${alias} (${wName})` : wName;
      return isAct ? `${display}（生效中）` : `${display}（未启用）`;
    };

    if (activation.worldNames.length > 0) {
      const curAlias = selectedWorldBook ? extWorldGroups.metaByBook?.[selectedWorldBook]?.alias || '' : '';
      const curJumpTitle =
        selectedWorldBook && curAlias && curAlias !== selectedWorldBook
          ? `${curAlias} (${selectedWorldBook})`
          : selectedWorldBook;
      const curIsActive = Boolean(selectedWorldBook && activation.activeBookNames.includes(selectedWorldBook));

      const wsStateForJump = getWorldStudioState();
      const favJumpSet = new Set(wsStateForJump.favoriteBooks || []);
      const groupNameByBook = new Map();
      const customGroupsForJump = Array.isArray(wsStateForJump.bookGroups) ? wsStateForJump.bookGroups : [];
      // 玩家已在伴侣中建立自定义分组时，优先遵循伴侣分组，避免被已清空/停用的外部世界书分组插件残留（如自动「角色世界书」）反客为主
      const useExtGroupsForJump = Boolean(extWorldGroups.available && customGroupsForJump.length === 0);

      if (useExtGroupsForJump) {
        for (const item of extWorldGroups.items) {
          if (item.type === 'group') {
            for (const wName of item.books) {
              if (!groupNameByBook.has(wName)) groupNameByBook.set(wName, item.name);
            }
          }
        }
      } else {
        for (const grp of customGroupsForJump) {
          for (const wName of grp.books || []) {
            if (!groupNameByBook.has(wName)) groupNameByBook.set(wName, grp.name);
          }
        }
      }

      const hasJumpGroups = Boolean(
        useExtGroupsForJump ||
          customGroupsForJump.length > 0 ||
          favJumpSet.size > 0 ||
          activation.worldNames.some(isYantaiMemoryWorldbookName),
      );
      const jumpRow = el('div', 'stm-cw-book-jump-row');
      // 融合原「当前查看原生下拉框」与「分组/搜书按钮」为单条可点选书栏：
      // 1) 告别安卓占满全屏的系统单选菜单；
      // 2) 展开时不自动聚焦输入框，绝不强弹手机输入法；
      // 3) 支持「固定展开」连切多本书与直达「书库管理」。
      const jumpSearchBtn = el(
        'button',
        `stm-cw-book-jump-trigger stm-cw-book-jump-search-btn${quickJumpSearchOpen ? ' is-active' : ''}`,
      );
      jumpSearchBtn.type = 'button';
      jumpSearchBtn.title = quickJumpSearchOpen
        ? '收起世界书分组选书与搜索'
        : hasJumpGroups
          ? `点击按分组折叠选书或搜索全部 ${activation.worldNames.length} 本世界书`
          : `点击搜索全部 ${activation.worldNames.length} 本世界书并一键切换查看`;
      jumpSearchBtn.setAttribute('aria-expanded', String(quickJumpSearchOpen));

      const triggerMain = el('span', 'stm-cw-book-jump-trigger-main');
      if (selectedWorldBook) {
        triggerMain.append(
          el('span', `stm-cw-book-jump-status-dot${curIsActive ? ' is-active' : ''}`),
          el('span', 'stm-cw-book-jump-prefix', '当前查看：'),
          el('span', 'stm-cw-book-jump-current', curJumpTitle),
        );
      } else {
        triggerMain.append(el('span', 'stm-cw-book-jump-current', '从全部世界书中选择查看…'));
      }

      const triggerMeta = el('span', 'stm-cw-book-jump-trigger-meta');
      triggerMeta.append(
        createIconNode(doc, hasJumpGroups ? 'folder' : 'search', 'stm-inline-svg'),
        el(
          'span',
          'stm-cw-book-jump-search-label',
          quickJumpSearchOpen ? '收起' : hasJumpGroups ? '分组/搜书' : '搜书',
        ),
        el('span', 'stm-cw-book-jump-trigger-caret', quickJumpSearchOpen ? '▴' : '▾'),
      );

      jumpSearchBtn.append(triggerMain, triggerMeta);
      jumpSearchBtn.addEventListener('click', () => {
        quickJumpSearchOpen = !quickJumpSearchOpen;
        if (!quickJumpSearchOpen) {
          quickJumpSearchQuery = '';
          quickJumpGroupsSeeded = false;
        }
        renderBodyPreservingScroll();
      });

      jumpRow.append(jumpSearchBtn);
      capsuleRow.append(jumpRow);

      if (quickJumpSearchOpen) {
        const activeBookSet = new Set(activation.activeBookNames);
        const searchableBooks = activation.worldNames.map((wName, idx) => {
          const alias = extWorldGroups.metaByBook?.[wName]?.alias || '';
          const groupLabel = groupNameByBook.get(wName) || '';
          const isActiveBook = activeBookSet.has(wName);
          const isSelectedBook = wName === selectedWorldBook;
          const isFavBook = favJumpSet.has(wName);
          const isMemoryBook = isYantaiMemoryWorldbookName(wName);
          const priority = isSelectedBook
            ? 0
            : isActiveBook
              ? 1
              : isFavBook
                ? 2
                : isMemoryBook
                  ? 4
                  : 3;
          const searchHaystack = [
            wName,
            alias,
            groupLabel,
            isActiveBook ? '生效中 active' : '未启用',
            isFavBook ? '收藏 star fav' : '',
            isMemoryBook ? '记忆世界书 记忆书 memory' : '',
          ]
            .join(' ')
            .toLowerCase();
          return {
            name: wName,
            alias,
            groupLabel,
            isActiveBook,
            isSelectedBook,
            isFavBook,
            isMemoryBook,
            priority,
            idx,
            searchHaystack,
          };
        });
        searchableBooks.sort((a, b) => a.priority - b.priority || a.idx - b.idx);

        const bookItemByName = new Map(searchableBooks.map(item => [item.name, item]));
        const groupedSections = [];
        if (useExtGroupsForJump) {
          const emitted = new Set();
          for (const entry of extWorldGroups.items) {
            if (entry.type === 'group') {
              const items = [];
              for (const wName of entry.books || []) {
                if (emitted.has(wName)) continue;
                const found = bookItemByName.get(wName);
                if (!found) continue;
                emitted.add(wName);
                items.push(found);
              }
              if (items.length > 0) {
                items.sort((a, b) => a.priority - b.priority || a.idx - b.idx);
                groupedSections.push({ id: `ext:${entry.name}`, label: entry.name, items });
              }
            }
          }
          const rest = searchableBooks.filter(item => !emitted.has(item.name));
          if (rest.length > 0) {
            groupedSections.push({ id: '__ungrouped__', label: '未分组', items: rest });
          }
        } else if (hasJumpGroups) {
          const emitted = new Set();
          const favItems = searchableBooks.filter(item => item.isFavBook);
          if (favItems.length > 0) {
            favItems.forEach(item => emitted.add(item.name));
            groupedSections.push({ id: '__fav__', label: '★ 已收藏', items: favItems });
          }
          for (const grp of customGroupsForJump) {
            const items = [];
            for (const wName of grp.books || []) {
              if (emitted.has(wName)) continue;
              const found = bookItemByName.get(wName);
              if (!found) continue;
              emitted.add(wName);
              items.push(found);
            }
            if (items.length > 0) {
              items.sort((a, b) => a.priority - b.priority || a.idx - b.idx);
              groupedSections.push({ id: `grp:${grp.id || grp.name}`, label: grp.name, items });
            }
          }
          const ungroupedRegular = searchableBooks.filter(item => !emitted.has(item.name) && !item.isMemoryBook);
          if (ungroupedRegular.length > 0) {
            ungroupedRegular.forEach(item => emitted.add(item.name));
            groupedSections.push({ id: '__ungrouped__', label: '未分组', items: ungroupedRegular });
          }
          const memoryItems = searchableBooks.filter(item => !emitted.has(item.name) && item.isMemoryBook);
          if (memoryItems.length > 0) {
            groupedSections.push({ id: '__memory__', label: '记忆世界书', items: memoryItems });
          }
        }

        const useCollapsibleGroups = groupedSections.length > 1;
        if (useCollapsibleGroups && !quickJumpGroupsSeeded) {
          quickJumpGroupsSeeded = true;
          quickJumpExpandedGroups.clear();
          const ownerSection = groupedSections.find(sec => sec.items.some(item => item.isSelectedBook));
          const initialSec = ownerSection || groupedSections[0];
          if (initialSec) quickJumpExpandedGroups.add(initialSec.id);
        }

        const searchPanel = el('div', 'stm-cw-book-jump-search-panel');
        const searchBar = el('div', 'stm-cw-book-jump-search-bar');
        const searchInput = el('input', 'stm-cw-input stm-cw-book-jump-search-input');
        searchInput.type = 'search';
        searchInput.placeholder = `搜索全部 ${activation.worldNames.length} 本世界书（支持书名 / 别名 / 分组）…`;
        searchInput.value = quickJumpSearchQuery;
        searchInput.setAttribute('aria-label', '搜索当前查看世界书');

        const clearBtn = el('button', 'stm-cw-mini-btn stm-cw-book-jump-search-clear', '清空');
        clearBtn.type = 'button';
        clearBtn.hidden = !quickJumpSearchQuery.trim();

        const foldAllBtn = el('button', 'stm-cw-mini-btn stm-cw-book-jump-fold-all', '全展开');
        foldAllBtn.type = 'button';
        foldAllBtn.hidden = true;

        let keepOpenPinned = Boolean(getWorldStudioState().keepBookPickerOpen);
        const pinOpenBtn = el(
          'button',
          `stm-cw-mini-btn stm-cw-book-jump-pin-btn${keepOpenPinned ? ' is-active' : ''}`,
          keepOpenPinned ? '已固定' : '固定展开',
        );
        pinOpenBtn.type = 'button';
        pinOpenBtn.setAttribute('aria-pressed', String(keepOpenPinned));
        pinOpenBtn.title = keepOpenPinned
          ? '已开启连切模式：点选世界书后列表不自动收起（再点恢复自动收起）'
          : '开启后点选世界书时保持此列表展开，方便连续翻看多本书';
        pinOpenBtn.addEventListener('click', () => {
          keepOpenPinned = !keepOpenPinned;
          updateWorldStudioState({ keepBookPickerOpen: keepOpenPinned });
          pinOpenBtn.classList.toggle('is-active', keepOpenPinned);
          pinOpenBtn.setAttribute('aria-pressed', String(keepOpenPinned));
          pinOpenBtn.textContent = keepOpenPinned ? '已固定' : '固定展开';
          pinOpenBtn.title = keepOpenPinned
            ? '已开启连切模式：点选世界书后列表不自动收起（再点恢复自动收起）'
            : '开启后点选世界书时保持此列表展开，方便连续翻看多本书';
        });

        const openManageBtn = el('button', 'stm-ghost-link stm-cw-book-jump-manage-btn', '管理书库 ›');
        openManageBtn.type = 'button';
        openManageBtn.title = '打开全部书库管理（全局开关、分组整理、批量清理）';
        openManageBtn.addEventListener('click', () => {
          quickJumpSearchOpen = false;
          quickJumpSearchQuery = '';
          quickJumpGroupsSeeded = false;
          libraryOpen = true;
          creatingBookOpen = false;
          reimportBookOpen = false;
          snapshotPanelOpen = false;
          renamingBookTarget = '';
          confirmDeleteOutsideBook = '';
          renderBodyPreservingScroll();
        });

        const countTag = el('span', 'stm-cw-book-jump-search-count');
        const resultsList = el('div', 'stm-cw-book-jump-search-list');
        resultsList.setAttribute('role', 'listbox');

        let latestMatches = [];
        const pickBookFromSearch = bookName => {
          const stayOpen = Boolean(getWorldStudioState().keepBookPickerOpen);
          if (!stayOpen) {
            quickJumpSearchOpen = false;
            quickJumpSearchQuery = '';
            quickJumpGroupsSeeded = false;
          }
          if (bookName && bookName !== selectedWorldBook) {
            void selectWorldBookAndLoad(bookName);
          } else {
            renderBodyPreservingScroll();
          }
        };

        const buildJumpItemBtn = (item, { hideGroupTag = false } = {}) => {
          const rowBtn = el(
            'button',
            `stm-cw-book-jump-item${item.isSelectedBook ? ' is-selected' : ''}${item.isActiveBook ? ' is-active' : ''}`,
          );
          rowBtn.type = 'button';
          rowBtn.setAttribute('role', 'option');
          rowBtn.setAttribute('aria-selected', String(item.isSelectedBook));
          rowBtn.dataset.bookName = item.name;

          const nameBox = el('span', 'stm-cw-book-jump-item-main');
          const displayName =
            item.alias && item.alias !== item.name ? `${item.alias} (${item.name})` : item.name;
          nameBox.append(el('span', 'stm-cw-book-jump-item-name', displayName));

          const tagBox = el('span', 'stm-cw-book-jump-item-tags');
          if (item.isSelectedBook) {
            tagBox.append(el('span', 'stm-cw-book-jump-tag is-current', '当前'));
          }
          if (item.isActiveBook) {
            tagBox.append(el('span', 'stm-cw-book-jump-tag is-active', '生效中'));
          }
          if (item.isFavBook && !hideGroupTag) {
            tagBox.append(el('span', 'stm-cw-book-jump-tag is-fav', '★'));
          }
          if (!hideGroupTag) {
            if (item.groupLabel) {
              tagBox.append(el('span', 'stm-cw-book-jump-tag', item.groupLabel));
            } else if (item.isMemoryBook) {
              tagBox.append(el('span', 'stm-cw-book-jump-tag is-memory', '记忆书'));
            }
          }

          rowBtn.append(nameBox, tagBox);
          rowBtn.addEventListener('click', () => pickBookFromSearch(item.name));
          return rowBtn;
        };

        const syncFoldAllBtnLabel = () => {
          if (!useCollapsibleGroups || quickJumpSearchQuery.trim()) {
            foldAllBtn.hidden = true;
            return;
          }
          foldAllBtn.hidden = false;
          const allExpanded = groupedSections.every(sec => quickJumpExpandedGroups.has(sec.id));
          foldAllBtn.textContent = allExpanded ? '全折叠' : '全展开';
          foldAllBtn.title = allExpanded ? '一键折叠全部分组' : '一键展开全部分组';
        };

        const renderQuickJumpMatches = () => {
          const rawQ = quickJumpSearchQuery.trim().toLowerCase();
          const tokens = rawQ ? rawQ.split(/\s+/).filter(Boolean) : [];
          latestMatches =
            tokens.length === 0
              ? searchableBooks
              : searchableBooks.filter(item => tokens.every(tk => item.searchHaystack.includes(tk)));
          clearBtn.hidden = !rawQ;
          countTag.textContent = rawQ
            ? `命中 ${latestMatches.length} / ${searchableBooks.length}`
            : `共 ${searchableBooks.length} 本`;
          syncFoldAllBtnLabel();

          resultsList.replaceChildren();
          if (latestMatches.length === 0) {
            resultsList.append(
              el('div', 'stm-cw-book-jump-empty', `未找到包含「${quickJumpSearchQuery.trim()}」的世界书`),
            );
            return;
          }

          if (tokens.length === 0 && useCollapsibleGroups) {
            for (const sec of groupedSections) {
              const isExpanded = quickJumpExpandedGroups.has(sec.id);
              const groupWrap = el('div', `stm-cw-book-jump-group${isExpanded ? ' is-open' : ''}`);
              groupWrap.dataset.groupId = sec.id;

              const activeInSec = sec.items.filter(item => item.isActiveBook).length;
              const headBtn = el('button', 'stm-cw-book-jump-group-head');
              headBtn.type = 'button';
              headBtn.setAttribute('aria-expanded', String(isExpanded));
              const headLeft = el('span', 'stm-cw-book-jump-group-left');
              const caret = createIconNode(doc, 'chevronright', 'stm-cw-book-jump-group-caret');
              headLeft.append(caret, el('span', 'stm-cw-book-jump-group-title', sec.label));

              const headRight = el('span', 'stm-cw-book-jump-group-meta');
              if (activeInSec > 0) {
                headRight.append(el('span', 'stm-cw-book-jump-tag is-active', `${activeInSec} 生效`));
              }
              headRight.append(el('span', 'stm-cw-book-jump-group-count', `${sec.items.length}`));
              headBtn.append(headLeft, headRight);

              const bodyWrap = el('div', 'stm-cw-book-jump-group-body');
              bodyWrap.hidden = !isExpanded;
              for (const item of sec.items) {
                bodyWrap.append(buildJumpItemBtn(item, { hideGroupTag: true }));
              }

              headBtn.addEventListener('click', () => {
                const nextOpen = !quickJumpExpandedGroups.has(sec.id);
                if (nextOpen) quickJumpExpandedGroups.add(sec.id);
                else quickJumpExpandedGroups.delete(sec.id);
                groupWrap.classList.toggle('is-open', nextOpen);
                headBtn.setAttribute('aria-expanded', String(nextOpen));
                bodyWrap.hidden = !nextOpen;
                syncFoldAllBtnLabel();
              });

              groupWrap.append(headBtn, bodyWrap);
              resultsList.append(groupWrap);
            }
            return;
          }

          for (const item of latestMatches) {
            resultsList.append(buildJumpItemBtn(item));
          }
        };

        foldAllBtn.addEventListener('click', () => {
          const allExpanded = groupedSections.every(sec => quickJumpExpandedGroups.has(sec.id));
          if (allExpanded) {
            quickJumpExpandedGroups.clear();
          } else {
            groupedSections.forEach(sec => quickJumpExpandedGroups.add(sec.id));
          }
          renderQuickJumpMatches();
        });

        searchInput.addEventListener('input', () => {
          quickJumpSearchQuery = searchInput.value || '';
          renderQuickJumpMatches();
        });
        searchInput.addEventListener('keydown', evt => {
          if (evt.key === 'Escape') {
            evt.preventDefault?.();
            evt.stopPropagation?.();
            quickJumpSearchOpen = false;
            quickJumpSearchQuery = '';
            quickJumpGroupsSeeded = false;
            renderBodyPreservingScroll();
          } else if (evt.key === 'Enter' && latestMatches.length > 0) {
            evt.preventDefault?.();
            const preferred =
              latestMatches.find(item => !item.isSelectedBook) || latestMatches[0];
            if (preferred) pickBookFromSearch(preferred.name);
          }
        });
        clearBtn.addEventListener('click', () => {
          quickJumpSearchQuery = '';
          searchInput.value = '';
          renderQuickJumpMatches();
        });

        renderQuickJumpMatches();
        searchBar.append(searchInput, clearBtn, countTag);
        const actionStrip = el('div', 'stm-cw-book-jump-action-strip');
        actionStrip.append(foldAllBtn, pinOpenBtn, openManageBtn);
        searchPanel.append(searchBar, actionStrip, resultsList);
        capsuleRow.append(searchPanel);
      }
    }

    if (capsuleRow.childNodes.length > 0) {
      topCard.append(capsuleRow);
    }

    // 内联「重命名当前世界书」微面板（自动无损迁移角色绑书、附加书、全局启用与书本分组）
    if (renamingBookTarget && renamingBookTarget === selectedWorldBook && !libraryOpen) {
      const renameBar = el('div', 'stm-cw-subdrawer stm-cw-rename-drawer');
      renameBar.append(
        el('strong', 'stm-cw-sublabel', `重命名世界书「${selectedWorldBook}」`),
        el(
          'small',
          'stm-cw-muted-note',
          '修改后将自动同步更新全局启用、当前对话与所有已绑定该书的角色卡引用，不会丢失条目。',
        ),
      );
      const renameRow = el('div', 'stm-cw-inline-actions');
      const renameInput = el('input', 'stm-cw-input stm-cw-rename-book-input');
      renameInput.type = 'text';
      renameInput.maxLength = 120;
      renameInput.placeholder = '输入新的世界书名称…';
      renameInput.value = renameBookDraft || selectedWorldBook;
      renameInput.disabled = renamingBookBusy;
      renameInput.addEventListener('input', () => {
        renameBookDraft = renameInput.value;
      });
      renameInput.addEventListener('keydown', evt => {
        if (evt.key === 'Enter') {
          evt.preventDefault();
          void runRenameWorldBook(selectedWorldBook, renameInput.value);
        } else if (evt.key === 'Escape') {
          evt.preventDefault();
          renamingBookTarget = '';
          renameBookDraft = '';
          renderBodyPreservingScroll();
        }
      });

      const confirmRenameBtn = el(
        'button',
        'stm-cw-primary-btn stm-cw-rename-book-confirm',
        renamingBookBusy ? '正在改名…' : '确认改名',
      );
      confirmRenameBtn.type = 'button';
      confirmRenameBtn.disabled = renamingBookBusy;
      confirmRenameBtn.addEventListener('click', () => {
        void runRenameWorldBook(selectedWorldBook, renameInput.value);
      });

      const cancelRenameBtn = el('button', 'stm-cw-secondary-btn', '取消');
      cancelRenameBtn.type = 'button';
      cancelRenameBtn.disabled = renamingBookBusy;
      cancelRenameBtn.addEventListener('click', () => {
        renamingBookTarget = '';
        renameBookDraft = '';
        renderBodyPreservingScroll();
      });

      renameRow.append(renameInput, confirmRenameBtn, cancelRenameBtn);
      renameBar.append(renameRow);
      topCard.append(renameBar);
    }

    // 内联「删除当前世界书」二次确认微面板（防误删，自动安全解绑角色主书、全局与聊天书引用）
    if (confirmDeleteOutsideBook && confirmDeleteOutsideBook === selectedWorldBook && !libraryOpen) {
      const delBar = el('div', 'stm-cw-subdrawer stm-cw-delete-book-drawer');
      delBar.append(
        el('strong', 'stm-cw-sublabel', `确认删除世界书「${selectedWorldBook}」？`),
        el(
          'small',
          'stm-cw-muted-note',
          '将从酒馆书库永久删除该世界书文件，并自动安全解绑角色主书、全局启用与当前对话引用，此操作不可撤销。',
        ),
      );
      const delRow = el('div', 'stm-cw-inline-actions');
      const confirmDelBtn = el(
        'button',
        'stm-cw-primary-btn is-danger stm-cw-delete-book-confirm',
        deletingBooksBusy ? '正在删除…' : '确认永久删除',
      );
      confirmDelBtn.type = 'button';
      confirmDelBtn.disabled = deletingBooksBusy;
      confirmDelBtn.addEventListener('click', () => {
        void runDeleteWorldBooks(selectedWorldBook);
      });
      const cancelDelBtn = el('button', 'stm-cw-secondary-btn', '取消');
      cancelDelBtn.type = 'button';
      cancelDelBtn.disabled = deletingBooksBusy;
      cancelDelBtn.addEventListener('click', () => {
        confirmDeleteOutsideBook = '';
        renderBodyPreservingScroll();
      });
      delRow.append(confirmDelBtn, cancelDelBtn);
      delBar.append(delRow);
      topCard.append(delBar);
    }

    // 显式提醒：当角色卡自带内嵌世界书但酒馆书库尚未导入（书目缺失）时，直接展示一键导入横幅，无需用户到处找「重导卡内书」
    if (embeddedInfo.hasEmbedded && !embeddedInfo.matchesExisting && !reimportBookOpen) {
      const missingEmbedAlert = el('div', 'stm-cw-alert is-inactive-book stm-cw-missing-embed-alert');
      const alertCopy = el('div', 'stm-cw-alert-text');
      alertCopy.append(
        createIconNode(doc, 'alert', 'stm-row-icon'),
        el(
          'strong',
          '',
          `当前角色卡自带内嵌世界书「${embeddedInfo.bookName}」（${embeddedInfo.entryCount} 条）尚未导入酒馆书库`,
        ),
      );
      const alertActions = el('div', 'stm-cw-inline-actions');
      const importNowBtn = el(
        'button',
        'stm-cw-alert-btn is-primary stm-cw-import-embed-now-btn',
        reimportingBookBusy ? '正在导入…' : '一键导入并绑为主书',
      );
      importNowBtn.type = 'button';
      importNowBtn.disabled = reimportingBookBusy;
      importNowBtn.addEventListener('click', () => {
        void runEmbeddedReimport();
      });
      alertActions.append(importNowBtn);
      missingEmbedAlert.append(alertCopy, alertActions);
      topCard.append(missingEmbedAlert);
    }

    // 内联「世界书开关快照」面板（一键保存/恢复角色或任意世界书条目开关 + 全局世界书开关）
    if (snapshotPanelOpen) {
      const snapBar = el('div', 'stm-cw-subdrawer stm-wi-snap-drawer');
      const snapHead = el('div', 'stm-wi-snap-head');
      snapHead.append(
        el('strong', 'stm-cw-sublabel', '世界书开关快照（条目开关 + 全局世界书）'),
      );
      const snapCloseBtn = el('button', 'stm-cw-mini-btn', '收起');
      snapCloseBtn.type = 'button';
      snapCloseBtn.addEventListener('click', () => {
        snapshotPanelOpen = false;
        renamingSnapshotId = '';
        confirmDeleteSnapshotId = '';
        renderBodyPreservingScroll();
      });
      snapHead.append(snapCloseBtn);
      snapBar.append(snapHead);

      const hasLoadedCurrentBook = Boolean(
        selectedWorldBook && loadedBookName === selectedWorldBook && loadedBookData?.entries,
      );
      const curEntriesArr = hasLoadedCurrentBook ? Object.values(loadedBookData.entries || {}) : [];
      const curEnabledEntries = curEntriesArr.filter(e => e && !e.disable).length;
      const curGlobalCount = Array.isArray(activation.globalBooks) ? activation.globalBooks.length : 0;

      snapBar.append(
        el(
          'small',
          'stm-cw-muted-note',
          hasLoadedCurrentBook
            ? `当前将记录：「${selectedWorldBook}」条目开关（${curEnabledEntries}/${curEntriesArr.length} 条启用）+ 全局世界书（${curGlobalCount} 本启用）。`
            : `当前未载入单本世界书，将记录全局世界书开关（${curGlobalCount} 本启用）；恢复时可自由选择「全部 / 仅条目 / 仅全局」。`,
        ),
      );

      const createRow = el('div', 'stm-wi-snap-create-row');
      const snapNameInput = el('input', 'stm-cw-input stm-wi-snap-input');
      snapNameInput.type = 'text';
      snapNameInput.placeholder = '输入快照名（留空自动命名，如 日常态 / 副本态）…';
      snapNameInput.value = snapshotNameDraft;
      snapNameInput.addEventListener('input', () => {
        snapshotNameDraft = snapNameInput.value;
      });
      const saveSnapBtn = el('button', 'stm-cw-primary-btn stm-wi-snap-save-btn', '存当前快照');
      saveSnapBtn.type = 'button';
      saveSnapBtn.disabled = applyingSnapshotBusy;
      const doCaptureSnapshot = async () => {
        if (applyingSnapshotBusy) return;
        await flushAllPendingSaves();
        const latestAct = readWorldActivation();
        const snap = captureWorldToggleSnapshot({
          name: snapshotNameDraft,
          bookName: hasLoadedCurrentBook ? selectedWorldBook : '',
          bookData: hasLoadedCurrentBook ? loadedBookData : null,
          globalBooks: latestAct.globalBooks,
        });
        const res = upsertWorldToggleSnapshot(getWorldStudioState(), snap);
        if (res.ok) {
          updateWorldStudioState(res.worldStudio);
          snapshotNameDraft = '';
          toastMessage(`已保存世界书开关快照「${snap.name}」`, 'success');
          renderBodyPreservingScroll();
        }
      };
      saveSnapBtn.addEventListener('click', () => {
        void doCaptureSnapshot();
      });
      snapNameInput.addEventListener('keydown', evt => {
        if (evt.key === 'Enter') {
          evt.preventDefault();
          void doCaptureSnapshot();
        }
      });
      createRow.append(snapNameInput, saveSnapBtn);
      snapBar.append(createRow);

      const allSnaps = [...(getWorldStudioState().toggleSnapshots || [])].sort((a, b) => {
        const aMatch = selectedWorldBook && a.bookName === selectedWorldBook ? 1 : 0;
        const bMatch = selectedWorldBook && b.bookName === selectedWorldBook ? 1 : 0;
        if (aMatch !== bMatch) return bMatch - aMatch;
        return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
      });

      if (allSnaps.length === 0) {
        snapBar.append(
          el(
            'div',
            'stm-cw-empty-inline',
            '暂无已存快照。调整好条目开关和全局世界书后点上方「存当前快照」，以后切剧情线/模式可一键还原。',
          ),
        );
      } else {
        const snapListEl = el('div', 'stm-wi-snap-list');
        for (const snap of allSnaps) {
          const isForCurBook = Boolean(selectedWorldBook && snap.bookName === selectedWorldBook);
          const entryVals = Object.values(snap.entryStates || {});
          const snapEntryTotal = entryVals.length;
          const snapEntryOn = entryVals.filter(Boolean).length;
          const snapGlobalCount = Array.isArray(snap.globalBooks) ? snap.globalBooks.length : 0;

          const card = el(
            'div',
            `stm-wi-snap-item${isForCurBook ? ' is-current-book' : ''}`,
          );
          const infoRow = el('div', 'stm-wi-snap-item-top');

          if (renamingSnapshotId === snap.id) {
            const rnInput = el('input', 'stm-cw-input stm-wi-snap-rename-input');
            rnInput.type = 'text';
            rnInput.value = renameSnapshotDraft;
            rnInput.addEventListener('input', () => {
              renameSnapshotDraft = rnInput.value;
            });
            const commitRename = () => {
              const res = renameWorldToggleSnapshot(getWorldStudioState(), snap.id, renameSnapshotDraft);
              if (res.ok) {
                updateWorldStudioState(res.worldStudio);
                toastMessage('已更新快照名称', 'success');
              }
              renamingSnapshotId = '';
              renameSnapshotDraft = '';
              renderBodyPreservingScroll();
            };
            rnInput.addEventListener('keydown', evt => {
              if (evt.key === 'Enter') {
                evt.preventDefault();
                commitRename();
              } else if (evt.key === 'Escape') {
                renamingSnapshotId = '';
                renameSnapshotDraft = '';
                renderBodyPreservingScroll();
              }
            });
            const okRnBtn = el('button', 'stm-cw-mini-btn is-accent', '保存');
            okRnBtn.type = 'button';
            okRnBtn.addEventListener('click', commitRename);
            const cancelRnBtn = el('button', 'stm-cw-mini-btn', '取消');
            cancelRnBtn.type = 'button';
            cancelRnBtn.addEventListener('click', () => {
              renamingSnapshotId = '';
              renameSnapshotDraft = '';
              renderBodyPreservingScroll();
            });
            infoRow.append(rnInput, okRnBtn, cancelRnBtn);
          } else {
            const titleWrap = el('div', 'stm-wi-snap-title-wrap');
            titleWrap.append(el('span', 'stm-wi-snap-name', snap.name));
            if (isForCurBook) {
              titleWrap.append(el('span', 'stm-wi-snap-badge is-cur', '当前书'));
            }
            const metaParts = [];
            if (snap.bookName && snapEntryTotal > 0) {
              metaParts.push(`《${snap.bookName}》${snapEntryOn}/${snapEntryTotal} 条开`);
            }
            metaParts.push(`全局 ${snapGlobalCount} 本`);
            titleWrap.append(el('span', 'stm-wi-snap-meta', metaParts.join(' · ')));
            infoRow.append(titleWrap);

            const miniOps = el('div', 'stm-wi-snap-mini-ops');
            const rnBtn = el('button', 'stm-cw-icon-btn');
            rnBtn.type = 'button';
            rnBtn.title = '重命名快照';
            rnBtn.append(createIconNode(doc, 'edit', 'stm-inline-svg'));
            rnBtn.addEventListener('click', () => {
              renamingSnapshotId = snap.id;
              renameSnapshotDraft = snap.name;
              confirmDeleteSnapshotId = '';
              renderBodyPreservingScroll();
            });

            if (confirmDeleteSnapshotId === snap.id) {
              const delConfirmBtn = el('button', 'stm-cw-mini-btn is-danger', '确认删');
              delConfirmBtn.type = 'button';
              delConfirmBtn.addEventListener('click', () => {
                const res = deleteWorldToggleSnapshot(getWorldStudioState(), snap.id);
                if (res.ok) {
                  updateWorldStudioState(res.worldStudio);
                  toastMessage(`已删除快照「${snap.name}」`, 'info');
                }
                confirmDeleteSnapshotId = '';
                renderBodyPreservingScroll();
              });
              const delCancelBtn = el('button', 'stm-cw-mini-btn', '取消');
              delCancelBtn.type = 'button';
              delCancelBtn.addEventListener('click', () => {
                confirmDeleteSnapshotId = '';
                renderBodyPreservingScroll();
              });
              miniOps.append(delConfirmBtn, delCancelBtn);
            } else {
              const delBtn = el('button', 'stm-cw-icon-btn');
              delBtn.type = 'button';
              delBtn.title = '删除快照';
              delBtn.append(createIconNode(doc, 'trash', 'stm-inline-svg'));
              delBtn.addEventListener('click', () => {
                confirmDeleteSnapshotId = snap.id;
                renamingSnapshotId = '';
                renderBodyPreservingScroll();
              });
              miniOps.append(rnBtn, delBtn);
            }
            infoRow.append(miniOps);
          }
          card.append(infoRow);

          const runApply = async mode => {
            if (applyingSnapshotBusy) return;
            applyingSnapshotBusy = true;
            renderBodyPreservingScroll();
            try {
              await flushAllPendingSaves();
              const res = await applyWorldToggleSnapshot(snap, {
                mode,
                getContext,
                doc,
                loadedBookName,
                loadedBookData,
              });
              if (!res.ok) {
                toastMessage(
                  res.bookMissing
                    ? `未找到世界书「${snap.bookName}」（可能已删除）`
                    : '恢复快照失败',
                  'warning',
                );
                return;
              }
              if (res.updatedBookData && res.bookName && res.bookName === loadedBookName) {
                loadedBookData = res.updatedBookData;
              }
              const summaryBits = [];
              if (mode === 'both' || mode === 'entries') {
                if (res.bookMissing) {
                  summaryBits.push(`未找到《${snap.bookName}》已跳过条目`);
                } else if (snapEntryTotal > 0) {
                  summaryBits.push(
                    res.entriesChanged > 0
                      ? `调整 ${res.entriesChanged} 条条目开关`
                      : '条目开关已一致',
                  );
                }
              }
              if (mode === 'both' || mode === 'global') {
                if (res.globalEnabledCount > 0 || res.globalDisabledCount > 0) {
                  summaryBits.push(
                    `全局开 ${res.globalEnabledCount} / 关 ${res.globalDisabledCount} 本`,
                  );
                } else {
                  summaryBits.push('全局世界书已一致');
                }
              }
              toastMessage(
                `已恢复快照「${snap.name}」：${summaryBits.join('，')}`,
                'success',
              );
              renderHeader();
              renderBodyPreservingScroll();
            } catch (err) {
              toastMessage(err?.message || '恢复快照失败', 'error');
            } finally {
              applyingSnapshotBusy = false;
              if (isOpen) renderBodyPreservingScroll();
            }
          };

          const actRow = el('div', 'stm-wi-snap-actions');
          const hasEntries = Boolean(snap.bookName && snapEntryTotal > 0);
          const applyBothBtn = el(
            'button',
            'stm-cw-mini-btn is-accent',
            hasEntries ? '一键恢复全部' : '恢复全局开关',
          );
          applyBothBtn.type = 'button';
          applyBothBtn.disabled = applyingSnapshotBusy;
          applyBothBtn.addEventListener('click', () => {
            void runApply(hasEntries ? 'both' : 'global');
          });
          actRow.append(applyBothBtn);

          if (hasEntries) {
            const applyEntriesBtn = el('button', 'stm-cw-mini-btn', '仅恢复条目');
            applyEntriesBtn.type = 'button';
            applyEntriesBtn.disabled = applyingSnapshotBusy;
            applyEntriesBtn.title = `仅恢复《${snap.bookName}》内的条目启用/停用开关，不动全局世界书`;
            applyEntriesBtn.addEventListener('click', () => {
              void runApply('entries');
            });

            const applyGlobalBtn = el('button', 'stm-cw-mini-btn', '仅恢复全局');
            applyGlobalBtn.type = 'button';
            applyGlobalBtn.disabled = applyingSnapshotBusy;
            applyGlobalBtn.title = '仅恢复全局世界书的启用/停用开关，不动单本世界书条目';
            applyGlobalBtn.addEventListener('click', () => {
              void runApply('global');
            });
            actRow.append(applyEntriesBtn, applyGlobalBtn);
          }

          card.append(actRow);
          snapListEl.append(card);
        }
        snapBar.append(snapListEl);
      }
      topCard.append(snapBar);
    }

    // 内联「从角色卡强制重导内嵌世界书」面板（专治同名世界书在酒馆无法覆盖更新的痛点）
    if (reimportBookOpen && embeddedInfo.hasEmbedded) {
      const reimportBar = el('div', 'stm-cw-subdrawer stm-cw-reimport-drawer');
      reimportBar.append(
        el(
          'strong',
          'stm-cw-sublabel',
          `从角色卡「${embeddedInfo.charName}」强制重导内嵌世界书`,
        ),
        el(
          'small',
          'stm-cw-muted-note',
          embeddedInfo.matchesExisting
            ? `检测到该角色卡自带内嵌世界书「${embeddedInfo.bookName}」（共 ${embeddedInfo.entryCount} 条设定），将直接原地覆盖已有书库并绑为主书（不会多出重复副本）：`
            : `检测到该角色卡自带内嵌世界书「${embeddedInfo.bookName}」（共 ${embeddedInfo.entryCount} 条设定）。酒馆导入角色卡遇到同名旧书时默认静默跳过，点击下方按钮即可直接用卡内最新数据写入书库并绑为主书：`,
        ),
      );
      const rActions = el('div', 'stm-cw-inline-actions');
      const confirmReimportBtn = el(
        'button',
        'stm-cw-primary-btn',
        reimportingBookBusy ? '正在覆盖导入…' : `覆盖导入「${embeddedInfo.bookName}」并绑为主书`,
      );
      confirmReimportBtn.type = 'button';
      confirmReimportBtn.disabled = reimportingBookBusy;
      confirmReimportBtn.addEventListener('click', () => {
        void runEmbeddedReimport();
      });

      const cancelReimportBtn = el('button', 'stm-cw-secondary-btn', '取消');
      cancelReimportBtn.type = 'button';
      cancelReimportBtn.addEventListener('click', () => {
        reimportBookOpen = false;
        renderBodyPreservingScroll();
      });
      rActions.append(confirmReimportBtn, cancelReimportBtn);
      reimportBar.append(rActions);
      topCard.append(reimportBar);
    }

    // 内联「新建世界书」面板
    if (creatingBookOpen) {
      const createBar = el('div', 'stm-cw-subdrawer');
      createBar.append(
        el('label', 'stm-cw-sublabel', '新建世界书名称（可一键绑定给当前角色或全局启用，建好即可直接写条目）'),
      );
      const cRow = el('div', 'stm-cw-create-row');
      const nameInput = el('input', 'stm-cw-input');
      nameInput.type = 'text';
      nameInput.placeholder = '输入新世界书名称…';
      nameInput.value = newBookNameDraft;
      nameInput.addEventListener('input', () => {
        newBookNameDraft = nameInput.value;
      });

      const doCreate = async ({ bindChar = false, bindChat = false, enableGlob = false }) => {
        await flushAllPendingSaves();
        try {
          const res = await createHostWorldBook(newBookNameDraft, {
            bindToCurrentChar: bindChar,
            bindToCurrentChat: bindChat,
            enableGlobal: enableGlob,
            createStarterEntry: true,
            getContext,
          });
          creatingBookOpen = false;
          newBookNameDraft = '';
          selectedWorldBook = res.bookName;
          setSaveBadge('ok', `已新建：${res.bookName}`);
          toastMessage(`已创建世界书「${res.bookName}」`, 'success');
          renderHeader();
          await ensureWorldBookLoaded(res.bookName, { forceReload: true });
          renderBodyPreservingScroll();
        } catch (err) {
          toastMessage(err?.message || '新建世界书失败', 'error');
        }
      };

      if (activation.isSingleChar) {
        const bindCreateBtn = el('button', 'stm-cw-primary-btn', '新建并绑为角色主书');
        bindCreateBtn.type = 'button';
        bindCreateBtn.addEventListener('click', () => void doCreate({ bindChar: true }));
        cRow.append(nameInput, bindCreateBtn);
      } else {
        cRow.append(nameInput);
      }

      if (activation.isSingleChar || activation.isGroup) {
        const chatCreateBtn = el('button', 'stm-cw-secondary-btn', '新建并绑为聊天书');
        chatCreateBtn.type = 'button';
        chatCreateBtn.addEventListener('click', () => void doCreate({ bindChat: true }));
        cRow.append(chatCreateBtn);
      }

      const globalCreateBtn = el('button', 'stm-cw-secondary-btn', '新建并全局启用');
      globalCreateBtn.type = 'button';
      globalCreateBtn.addEventListener('click', () => void doCreate({ enableGlob: true }));
      cRow.append(globalCreateBtn);

      createBar.append(cRow);
      topCard.append(createBar);
    }

    // 内联「全部世界书库 / 全局开关 / 单删与批量清理管理」面板
    if (libraryOpen) {
      const libBox = el('div', 'stm-cw-subdrawer');
      const libHead = el('div', 'stm-cw-bind-head');
      libHead.append(
        el(
          'strong',
          'stm-cw-sublabel',
          libraryBatchMode
            ? '批量清理世界书（勾选要移除的旧世界书，可先搜索书名再一键全选当前筛选结果）'
            : '全部世界书库（点书名查看，右侧可开关「全局启用」或删除旧书）',
        ),
      );

      const libHeadActions = el('div', 'stm-cw-lib-head-actions');
      if (activation.worldNames.length > 1 || libraryQuery) {
        const libSearch = el('input', 'stm-cw-input stm-cw-lib-search');
        libSearch.type = 'search';
        libSearch.placeholder = '搜索书名…';
        libSearch.value = libraryQuery;
        libSearch.addEventListener('input', () => {
          libraryQuery = libSearch.value;
          confirmDeleteBookName = '';
          confirmBatchDeleteBooks = false;
          renderLibRows();
        });
        libHeadActions.append(libSearch);
      }

      const favBooksList = getWorldStudioState().favoriteBooks.filter(n =>
        activation.worldNames.includes(n),
      );
      let favFilterBtn = null;
      const syncFavFilterBtn = () => {
        if (!favFilterBtn) return;
        const curFavCount = getWorldStudioState().favoriteBooks.filter(n =>
          activation.worldNames.includes(n),
        ).length;
        favFilterBtn.hidden = curFavCount === 0 && !libraryOnlyFav;
        favFilterBtn.classList.toggle('is-accent', libraryOnlyFav);
        favFilterBtn.setAttribute('aria-pressed', String(libraryOnlyFav));
        favFilterBtn.replaceChildren(
          createIconNode(doc, 'star', 'stm-inline-svg'),
          el('span', '', curFavCount > 0 ? `收藏 (${curFavCount})` : '收藏'),
        );
      };
      if (activation.worldNames.length > 0) {
        favFilterBtn = el(
          'button',
          `stm-cw-mini-btn stm-cw-lib-fav-filter${libraryOnlyFav ? ' is-accent' : ''}`,
        );
        favFilterBtn.type = 'button';
        favFilterBtn.title = '只看已星标收藏的世界书';
        syncFavFilterBtn();
        favFilterBtn.addEventListener('click', () => {
          libraryOnlyFav = !libraryOnlyFav;
          syncFavFilterBtn();
          renderLibRows();
        });
        libHeadActions.append(favFilterBtn);
      }

      if (extWorldGroups.available) {
        const ptToggleBtn = el(
          'button',
          `stm-cw-mini-btn stm-cw-lib-pt-toggle${ptLibGroupViewEnabled ? ' is-accent' : ''}`,
          ptLibGroupViewEnabled ? '分组视图' : '平铺视图',
        );
        ptToggleBtn.type = 'button';
        ptToggleBtn.title = `已同步「${extWorldGroups.sourceLabel || '外部插件'}」，点击可在分组视图与平铺列表间切换`;
        ptToggleBtn.addEventListener('click', () => {
          ptLibGroupViewEnabled = !ptLibGroupViewEnabled;
          renderBodyPreservingScroll();
        });
        libHeadActions.append(ptToggleBtn);
      }

      if (activation.worldNames.length > 0) {
        const batchToggleBtn = el(
          'button',
          `stm-cw-mini-btn stm-cw-lib-batch-toggle${libraryBatchMode ? ' is-accent' : ''}`,
        );
        batchToggleBtn.type = 'button';
        batchToggleBtn.title = '多选世界书以批量归入分组或批量删除';
        batchToggleBtn.append(
          createIconNode(doc, libraryBatchMode ? 'check' : 'list', 'stm-inline-svg'),
          el('span', '', libraryBatchMode ? '退出多选' : '多选管理'),
        );
        batchToggleBtn.addEventListener('click', () => {
          libraryBatchMode = !libraryBatchMode;
          confirmDeleteBookName = '';
          confirmBatchDeleteBooks = false;
          if (!libraryBatchMode) {
            librarySelectedBooks.clear();
            libBatchNewGroupDraft = '';
          } else {
            pickingBooksForGroupId = '';
          }
          renderBodyPreservingScroll();
        });
        libHeadActions.append(batchToggleBtn);
      }

      if (libHeadActions.childNodes.length > 0) {
        libHead.append(libHeadActions);
      }
      libBox.append(libHead);

      if (activation.isSingleChar || activation.isGroup) {
        const libChatBind = el('div', 'stm-cw-lib-chat-bind');
        libChatBind.append(
          buildInlineChatWorldBindRow(ctx, activation, { includeWorldRowClass: false }),
        );
        libBox.append(libChatBind);
      }

      const libGroupSlot = el('div', 'stm-cw-lib-group-slot');
      const batchBarSlot = el('div', 'stm-cw-lib-batch-slot');
      const libList = el('div', 'stm-cw-lib-list');
      libList.addEventListener(
        'scroll',
        () => {
          libraryScrollTop = libList.scrollTop || 0;
        },
        { passive: true },
      );

      const renderLibRows = () => {
        const savedScroll = libList.isConnected ? libList.scrollTop : libraryScrollTop;
        libGroupSlot.replaceChildren();
        batchBarSlot.replaceChildren();
        libList.replaceChildren();
        const freshAct = readWorldActivation();

        // 自动剔除已不存在的勾选项
        const validSet = new Set(freshAct.worldNames);
        for (const picked of [...librarySelectedBooks]) {
          if (!validSet.has(picked)) {
            librarySelectedBooks.delete(picked);
          }
        }

        const freshExtGroups = readExternalWorldbookLibraryGroups({
          getContext,
          worldNames: freshAct.worldNames,
        });
        const metaByBook = freshExtGroups.metaByBook || {};

        const wsState = getWorldStudioState();
        const favSet = new Set(wsState.favoriteBooks);
        const customBookGroups = Array.isArray(wsState.bookGroups) ? wsState.bookGroups : [];
        const memoryBooksSet = new Set(freshAct.worldNames.filter(isYantaiMemoryWorldbookName));
        const { bookSet: charBoundBooksSet, ownersByBook: charBoundOwnersByBook } =
          collectCharacterBoundWorldbooksMap({
            getContext,
            worldNames: freshAct.worldNames,
          });
        if (
          activeLibGroupId !== 'all' &&
          activeLibGroupId !== 'ungrouped' &&
          !(activeLibGroupId === 'char_bound' && charBoundBooksSet.size > 0) &&
          !(activeLibGroupId === 'memory' && memoryBooksSet.size > 0) &&
          !customBookGroups.some(g => g.id === activeLibGroupId)
        ) {
          activeLibGroupId = 'all';
          pickingBooksForGroupId = '';
        }
        if (pickingBooksForGroupId && pickingBooksForGroupId !== activeLibGroupId) {
          pickingBooksForGroupId = '';
        }

        const bookToCustomGroups = new Map();
        const allGroupedBooksSet = new Set();
        for (const grp of customBookGroups) {
          const validMembers = (grp.books || []).filter(b => validSet.has(b));
          for (const b of validMembers) {
            allGroupedBooksSet.add(b);
            if (!bookToCustomGroups.has(b)) bookToCustomGroups.set(b, []);
            bookToCustomGroups.get(b).push(grp);
          }
        }
        const activeCustomGroup =
          activeLibGroupId !== 'all' &&
          activeLibGroupId !== 'char_bound' &&
          activeLibGroupId !== 'memory' &&
          activeLibGroupId !== 'ungrouped'
            ? customBookGroups.find(g => g.id === activeLibGroupId) || null
            : null;
        const isPickingMembers = Boolean(
          activeCustomGroup && pickingBooksForGroupId === activeCustomGroup.id,
        );

        // 书本自定义分组栏（全部 / 自动已绑定角色 / 自动记忆书 / 未分组 / 自定义分组药丸 + 新建分组）
        if (freshAct.worldNames.length > 0) {
          const grpBar = el('div', 'stm-cw-lib-group-bar');
          const grpPills = el('div', 'stm-cw-lib-group-pills');

          const makeGroupPill = (id, label, countText = '') => {
            const pill = el(
              'button',
              `stm-cw-lib-group-pill${activeLibGroupId === id ? ' is-active' : ''}`,
              countText ? `${label} (${countText})` : label,
            );
            pill.type = 'button';
            pill.dataset.bookGroupId = id;
            pill.addEventListener('click', () => {
              activeLibGroupId = id;
              renamingLibGroupId = '';
              confirmDeleteLibGroupId = '';
              if (id === 'all' || id === 'char_bound' || id === 'memory' || id === 'ungrouped') {
                pickingBooksForGroupId = '';
              }
              renderLibRows();
            });
            return pill;
          };

          grpPills.append(makeGroupPill('all', '全部书', String(freshAct.worldNames.length)));
          if (charBoundBooksSet.size > 0) {
            const charPill = makeGroupPill('char_bound', '已绑定角色', String(charBoundBooksSet.size));
            charPill.title = '自动识别全部角色卡绑定的主世界书与角色附加书，免手动逐本归类';
            grpPills.append(charPill);
          }
          if (memoryBooksSet.size > 0) {
            const memPill = makeGroupPill('memory', '记忆书', String(memoryBooksSet.size));
            memPill.title = '自动归类砚台记忆插件生成的全部记忆世界书（支持搜索与批量管理）';
            grpPills.append(memPill);
          }
          if (customBookGroups.length > 0 || charBoundBooksSet.size > 0 || memoryBooksSet.size > 0) {
            const ungroupedCount = freshAct.worldNames.filter(
              n => !allGroupedBooksSet.has(n) && !memoryBooksSet.has(n) && !charBoundBooksSet.has(n),
            ).length;
            const ungrpPill = makeGroupPill('ungrouped', '未分组', String(ungroupedCount));
            ungrpPill.title = '仅显示尚未归入自定义分组且未绑定角色的独立世界书，方便快速整理';
            grpPills.append(ungrpPill);
          }
          for (const grp of customBookGroups) {
            const memberCount = (grp.books || []).filter(b => validSet.has(b)).length;
            grpPills.append(makeGroupPill(grp.id, grp.name, String(memberCount)));
          }

          const addGrpBtn = el(
            'button',
            `stm-cw-mini-btn stm-cw-lib-group-add-btn${creatingLibGroupOpen ? ' is-accent' : ''}`,
            '+ 新建分组',
          );
          addGrpBtn.type = 'button';
          addGrpBtn.title = '为世界书建立自定义书本分组文件夹';
          addGrpBtn.addEventListener('click', () => {
            creatingLibGroupOpen = !creatingLibGroupOpen;
            if (!creatingLibGroupOpen) newLibGroupDraft = '';
            renderLibRows();
          });
          grpPills.append(addGrpBtn);
          grpBar.append(grpPills);

          if (creatingLibGroupOpen) {
            const createRow = el('div', 'stm-cw-lib-group-form');
            const gInput = el('input', 'stm-cw-input stm-cw-lib-group-input');
            gInput.type = 'text';
            gInput.maxLength = 32;
            gInput.placeholder = '输入世界书分组名（如：古风 / 现代 / 通用法则）…';
            gInput.value = newLibGroupDraft;
            gInput.addEventListener('input', () => {
              newLibGroupDraft = gInput.value;
            });
            const submitNewGroup = () => {
              const res = createWorldBookGroup(getWorldStudioState(), gInput.value);
              if (!res.ok) {
                toastMessage(
                  res.reason === 'duplicate' ? '已有同名世界书分组' : '请先输入分组名称',
                  'warning',
                );
                return;
              }
              updateWorldStudioState(res.worldStudio);
              creatingLibGroupOpen = false;
              newLibGroupDraft = '';
              activeLibGroupId = res.group.id;
              pickingBooksForGroupId = res.group.id;
              toastMessage(`已新建分组「${res.group.name}」，点击下方世界书即可快速归入`, 'success');
              renderLibRows();
            };
            gInput.addEventListener('keydown', evt => {
              if (evt.key === 'Enter') {
                evt.preventDefault();
                submitNewGroup();
              } else if (evt.key === 'Escape') {
                evt.preventDefault();
                creatingLibGroupOpen = false;
                newLibGroupDraft = '';
                renderLibRows();
              }
            });
            const okBtn = el('button', 'stm-cw-mini-btn is-accent stm-cw-lib-group-create-ok', '创建');
            okBtn.type = 'button';
            okBtn.addEventListener('click', submitNewGroup);
            const cancelBtn = el('button', 'stm-cw-mini-btn', '取消');
            cancelBtn.type = 'button';
            cancelBtn.addEventListener('click', () => {
              creatingLibGroupOpen = false;
              newLibGroupDraft = '';
              renderLibRows();
            });
            createRow.append(gInput, okBtn, cancelBtn);
            grpBar.append(createRow);
          }

          if (activeCustomGroup) {
            const manageRow = el('div', 'stm-cw-lib-group-manage');
            if (renamingLibGroupId === activeCustomGroup.id) {
              const rInput = el('input', 'stm-cw-input stm-cw-lib-group-rename-input');
              rInput.type = 'text';
              rInput.maxLength = 32;
              rInput.value = renameLibGroupDraft || activeCustomGroup.name;
              rInput.addEventListener('input', () => {
                renameLibGroupDraft = rInput.value;
              });
              const commitGrpRename = () => {
                const res = renameWorldBookGroup(getWorldStudioState(), activeCustomGroup.id, rInput.value);
                if (!res.ok) {
                  toastMessage(
                    res.reason === 'duplicate' ? '已有同名分组' : '分组名不能为空',
                    'warning',
                  );
                  return;
                }
                updateWorldStudioState(res.worldStudio);
                renamingLibGroupId = '';
                renameLibGroupDraft = '';
                toastMessage('已更新世界书分组名称', 'success');
                renderLibRows();
              };
              rInput.addEventListener('keydown', evt => {
                if (evt.key === 'Enter') {
                  evt.preventDefault();
                  commitGrpRename();
                } else if (evt.key === 'Escape') {
                  evt.preventDefault();
                  renamingLibGroupId = '';
                  renameLibGroupDraft = '';
                  renderLibRows();
                }
              });
              const saveBtn = el('button', 'stm-cw-mini-btn is-accent', '保存');
              saveBtn.type = 'button';
              saveBtn.addEventListener('click', commitGrpRename);
              const cancelBtn = el('button', 'stm-cw-mini-btn', '取消');
              cancelBtn.type = 'button';
              cancelBtn.addEventListener('click', () => {
                renamingLibGroupId = '';
                renameLibGroupDraft = '';
                renderLibRows();
              });
              manageRow.append(rInput, saveBtn, cancelBtn);
            } else {
              const validGroupBooks = (activeCustomGroup.books || []).filter(b => validSet.has(b));
              if (validGroupBooks.length > 0) {
                const globOnCount = validGroupBooks.filter(b =>
                  freshAct.permanentGlobalBooks.includes(b),
                ).length;
                const allGlobOn = globOnCount === validGroupBooks.length;
                const groupGlobBtn = el(
                  'button',
                  `stm-cw-mini-btn stm-cw-lib-group-glob-btn${allGlobOn ? ' is-accent' : ''}`,
                  allGlobOn ? '整组全局关闭' : '整组全局开启',
                );
                groupGlobBtn.type = 'button';
                groupGlobBtn.setAttribute('aria-pressed', String(allGlobOn));
                groupGlobBtn.title = allGlobOn
                  ? `分组「${activeCustomGroup.name}」全部 ${validGroupBooks.length} 本均已全局启用；点击一键全部关闭`
                  : `分组「${activeCustomGroup.name}」当前已全局启用 ${globOnCount}/${validGroupBooks.length} 本；点击一键全部开启`;
                groupGlobBtn.addEventListener('click', () => {
                  applyGroupGlobalToggle(validGroupBooks, !allGlobOn, activeCustomGroup.name);
                });
                manageRow.append(groupGlobBtn);
              }

              const pickMembersBtn = el(
                'button',
                `stm-cw-mini-btn stm-cw-lib-group-pick-btn${isPickingMembers ? ' is-accent' : ''}`,
                isPickingMembers ? '完成勾选' : '勾选书目入组',
              );
              pickMembersBtn.type = 'button';
              pickMembersBtn.addEventListener('click', () => {
                pickingBooksForGroupId = isPickingMembers ? '' : activeCustomGroup.id;
                renderLibRows();
              });

              const renameGrpBtn = el('button', 'stm-cw-mini-btn', '改组名');
              renameGrpBtn.type = 'button';
              renameGrpBtn.addEventListener('click', () => {
                renamingLibGroupId = activeCustomGroup.id;
                renameLibGroupDraft = activeCustomGroup.name;
                confirmDeleteLibGroupId = '';
                renderLibRows();
              });

              manageRow.append(pickMembersBtn, renameGrpBtn);

              if (confirmDeleteLibGroupId === activeCustomGroup.id) {
                const confirmDelGrpBtn = el(
                  'button',
                  'stm-cw-mini-btn is-danger stm-cw-lib-group-del-confirm',
                  '确认删组（不删书）',
                );
                confirmDelGrpBtn.type = 'button';
                confirmDelGrpBtn.addEventListener('click', () => {
                  const res = deleteWorldBookGroup(getWorldStudioState(), activeCustomGroup.id);
                  if (res.ok) {
                    updateWorldStudioState(res.worldStudio);
                    toastMessage(`已删除分组「${activeCustomGroup.name}」（世界书本身不受影响）`, 'info');
                  }
                  activeLibGroupId = 'all';
                  confirmDeleteLibGroupId = '';
                  pickingBooksForGroupId = '';
                  renderLibRows();
                });
                const cancelDelGrpBtn = el('button', 'stm-cw-mini-btn', '取消');
                cancelDelGrpBtn.type = 'button';
                cancelDelGrpBtn.addEventListener('click', () => {
                  confirmDeleteLibGroupId = '';
                  renderLibRows();
                });
                manageRow.append(confirmDelGrpBtn, cancelDelGrpBtn);
              } else {
                const delGrpBtn = el('button', 'stm-cw-mini-btn is-danger', '删分组');
                delGrpBtn.type = 'button';
                delGrpBtn.title = '仅删除该分组文件夹，不会删除任何世界书';
                delGrpBtn.addEventListener('click', () => {
                  confirmDeleteLibGroupId = activeCustomGroup.id;
                  renderLibRows();
                });
                manageRow.append(delGrpBtn);
              }
            }
            grpBar.append(manageRow);
          }

          libGroupSlot.append(grpBar);
        }

        const activeGroupBookSet = activeCustomGroup ? new Set(activeCustomGroup.books || []) : null;
        const q = libraryQuery.trim().toLowerCase();
        const filteredNames = freshAct.worldNames.filter(n => {
          if (libraryOnlyFav && !favSet.has(n)) return false;
          if (!isPickingMembers) {
            if (activeLibGroupId === 'char_bound' && !charBoundBooksSet.has(n)) return false;
            if (activeLibGroupId === 'memory' && !memoryBooksSet.has(n)) return false;
            if (
              activeLibGroupId === 'ungrouped' &&
              (allGroupedBooksSet.has(n) || memoryBooksSet.has(n) || charBoundBooksSet.has(n))
            ) {
              return false;
            }
            if (activeGroupBookSet && !activeGroupBookSet.has(n)) return false;
          } else if (pickHideCharBoundBooks && charBoundBooksSet.has(n) && !activeGroupBookSet?.has(n)) {
            return false;
          }
          if (!q) return true;
          if (n.toLowerCase().includes(q)) return true;
          const m = metaByBook[n];
          if (m?.alias && m.alias.toLowerCase().includes(q)) return true;
          if (m?.note && m.note.toLowerCase().includes(q)) return true;
          const owners = charBoundOwnersByBook.get(n);
          if (owners?.some(owner => owner.toLowerCase().includes(q))) return true;
          return false;
        });

        if (libraryBatchMode && freshAct.worldNames.length > 0) {
          const batchBar = el('div', 'stm-cw-lib-batch-bar');
          const batchLeft = el('div', 'stm-cw-inline-actions');

          const allFilteredSelected =
            filteredNames.length > 0 && filteredNames.every(n => librarySelectedBooks.has(n));
          const selectFilteredBtn = el(
            'button',
            'stm-cw-mini-btn',
            allFilteredSelected
              ? `取消全选当前 (${filteredNames.length})`
              : q
                ? `全选筛选结果 (${filteredNames.length})`
                : `全选全部 (${filteredNames.length})`,
          );
          selectFilteredBtn.type = 'button';
          selectFilteredBtn.disabled = filteredNames.length === 0;
          selectFilteredBtn.addEventListener('click', () => {
            confirmBatchDeleteBooks = false;
            if (allFilteredSelected) {
              for (const n of filteredNames) librarySelectedBooks.delete(n);
            } else {
              for (const n of filteredNames) librarySelectedBooks.add(n);
            }
            renderLibRows();
          });
          batchLeft.append(selectFilteredBtn);

          const selCount = librarySelectedBooks.size;
          if (selCount > 0) {
            batchLeft.append(el('span', 'stm-cw-muted-note', `已选 ${selCount} 本`));
            const clearSelBtn = el('button', 'stm-ghost-link', '清空已选');
            clearSelBtn.type = 'button';
            clearSelBtn.addEventListener('click', () => {
              librarySelectedBooks.clear();
              confirmBatchDeleteBooks = false;
              renderLibRows();
            });
            batchLeft.append(clearSelBtn);
          }

          const batchRight = el('div', 'stm-cw-inline-actions');
          if (confirmBatchDeleteBooks && selCount > 0) {
            const confirmBatchBtn = el(
              'button',
              'stm-cw-mini-btn is-danger stm-cw-lib-batch-confirm',
              deletingBooksBusy ? '正在删除…' : `确认永久删除 ${selCount} 本?`,
            );
            confirmBatchBtn.type = 'button';
            confirmBatchBtn.disabled = deletingBooksBusy;
            confirmBatchBtn.addEventListener('click', () => {
              void runDeleteWorldBooks([...librarySelectedBooks]);
            });
            const cancelBatchBtn = el('button', 'stm-cw-mini-btn', '取消');
            cancelBatchBtn.type = 'button';
            cancelBatchBtn.addEventListener('click', () => {
              confirmBatchDeleteBooks = false;
              renderLibRows();
            });
            batchRight.append(confirmBatchBtn, cancelBatchBtn);
          } else {
            const triggerBatchDelBtn = el(
              'button',
              'stm-cw-mini-btn is-danger stm-cw-lib-batch-del',
            );
            triggerBatchDelBtn.type = 'button';
            triggerBatchDelBtn.disabled = selCount === 0 || deletingBooksBusy;
            triggerBatchDelBtn.append(
              createIconNode(doc, 'trash', 'stm-inline-svg'),
              el('span', '', selCount > 0 ? `删除已选 (${selCount})` : '请先勾选书目'),
            );
            triggerBatchDelBtn.addEventListener('click', () => {
              if (librarySelectedBooks.size === 0) return;
              confirmBatchDeleteBooks = true;
              renderLibRows();
            });
            batchRight.append(triggerBatchDelBtn);
          }

          batchBar.append(batchLeft, batchRight);

          // 批量归入 / 移出世界书分组操作行（支持多选书目一键入组或直接新建分组并入组）
          const batchGroupRow = el('div', 'stm-cw-lib-batch-group-row');
          const hasValidBatchTarget =
            libBatchGroupTargetId === '__new__' ||
            customBookGroups.some(g => g.id === libBatchGroupTargetId);
          if (!hasValidBatchTarget) {
            libBatchGroupTargetId =
              activeCustomGroup?.id || customBookGroups[0]?.id || '__new__';
          }

          const grpSelect = el('select', 'stm-cw-select stm-cw-lib-batch-group-select');
          grpSelect.setAttribute('aria-label', '选择要批量归入的世界书分组');
          for (const g of customBookGroups) {
            const opt = el('option', '', g.name);
            opt.value = g.id;
            opt.selected = g.id === libBatchGroupTargetId;
            grpSelect.append(opt);
          }
          const newOpt = el('option', '', '+ 新建世界书分组…');
          newOpt.value = '__new__';
          newOpt.selected = libBatchGroupTargetId === '__new__';
          grpSelect.append(newOpt);
          grpSelect.addEventListener('change', () => {
            libBatchGroupTargetId = grpSelect.value;
            renderLibRows();
          });
          batchGroupRow.append(grpSelect);

          let newGroupInputEl = null;
          if (libBatchGroupTargetId === '__new__') {
            newGroupInputEl = el('input', 'stm-cw-input stm-cw-lib-batch-new-group-input');
            newGroupInputEl.type = 'text';
            newGroupInputEl.maxLength = 32;
            newGroupInputEl.placeholder = '输入新分组名称…';
            newGroupInputEl.value = libBatchNewGroupDraft;
            newGroupInputEl.addEventListener('input', () => {
              libBatchNewGroupDraft = newGroupInputEl.value;
            });
            batchGroupRow.append(newGroupInputEl);
          }

          const applyBatchGroupBtn = el(
            'button',
            'stm-cw-mini-btn is-accent stm-cw-lib-batch-group-apply',
            libBatchGroupTargetId === '__new__'
              ? selCount > 0
                ? `建组并归入 (${selCount})`
                : '建组并归入'
              : selCount > 0
                ? `归入分组 (${selCount})`
                : '归入分组',
          );
          applyBatchGroupBtn.type = 'button';
          applyBatchGroupBtn.disabled = selCount === 0;
          const runBatchAssignGroup = () => {
            if (librarySelectedBooks.size === 0) return;
            let studioState = getWorldStudioState();
            let targetGid = libBatchGroupTargetId;
            if (targetGid === '__new__') {
              const nameRaw = String(newGroupInputEl?.value ?? libBatchNewGroupDraft ?? '').trim();
              const created = createWorldBookGroup(studioState, nameRaw);
              if (!created.ok) {
                toastMessage(
                  created.reason === 'duplicate' ? '已有同名世界书分组' : '请先输入新分组名称',
                  'warning',
                );
                return;
              }
              studioState = created.worldStudio;
              targetGid = created.group.id;
              libBatchGroupTargetId = targetGid;
              libBatchNewGroupDraft = '';
            }
            const res = batchUpdateWorldBookGroupMembers(
              studioState,
              targetGid,
              [...librarySelectedBooks],
              { mode: 'add' },
            );
            if (!res.ok) return;
            updateWorldStudioState(res.worldStudio);
            if (res.changedCount > 0) {
              toastMessage(`已将 ${res.changedCount} 本世界书归入分组「${res.groupName}」`, 'success');
            } else {
              toastMessage(`所选世界书均已在分组「${res.groupName}」中`, 'info');
            }
            librarySelectedBooks.clear();
            confirmBatchDeleteBooks = false;
            renderLibRows();
          };
          applyBatchGroupBtn.addEventListener('click', runBatchAssignGroup);
          if (newGroupInputEl) {
            newGroupInputEl.addEventListener('keydown', evt => {
              if (evt.key === 'Enter' && !evt.isComposing) {
                evt.preventDefault();
                runBatchAssignGroup();
              }
            });
          }
          batchGroupRow.append(applyBatchGroupBtn);

          if (activeCustomGroup) {
            const removeFromGroupBtn = el(
              'button',
              'stm-cw-mini-btn stm-cw-lib-batch-group-remove',
              selCount > 0 ? `移出本组 (${selCount})` : '移出本组',
            );
            removeFromGroupBtn.type = 'button';
            removeFromGroupBtn.disabled = selCount === 0;
            removeFromGroupBtn.addEventListener('click', () => {
              if (librarySelectedBooks.size === 0) return;
              const res = batchUpdateWorldBookGroupMembers(
                getWorldStudioState(),
                activeCustomGroup.id,
                [...librarySelectedBooks],
                { mode: 'remove' },
              );
              if (!res.ok) return;
              updateWorldStudioState(res.worldStudio);
              toastMessage(
                res.changedCount > 0
                  ? `已从分组「${activeCustomGroup.name}」移出 ${res.changedCount} 本世界书`
                  : '所选书目不在当前分组中',
                res.changedCount > 0 ? 'success' : 'info',
              );
              librarySelectedBooks.clear();
              confirmBatchDeleteBooks = false;
              renderLibRows();
            });
            batchGroupRow.append(removeFromGroupBtn);
          }

          batchBar.append(batchGroupRow);
          batchBarSlot.append(batchBar);
        } else if (isPickingMembers && activeCustomGroup && freshAct.worldNames.length > 0) {
          const pickBatchBar = el('div', 'stm-cw-lib-pick-batch-bar');
          const notInGroupFiltered = filteredNames.filter(n => !activeGroupBookSet?.has(n));
          const inGroupFiltered = filteredNames.filter(n => activeGroupBookSet?.has(n));
          const validInGroupCount = (activeCustomGroup.books || []).filter(b => validSet.has(b)).length;

          pickBatchBar.append(
            el(
              'span',
              'stm-cw-lib-pick-batch-hint',
              `正在为「${activeCustomGroup.name}」多选书目（已入组 ${validInGroupCount} 本）`,
            ),
          );
          const pickBatchActions = el('div', 'stm-cw-inline-actions');
          if (charBoundBooksSet.size > 0) {
            const hideCharBtn = el(
              'button',
              `stm-cw-mini-btn stm-cw-lib-pick-hide-char-btn${pickHideCharBoundBooks ? ' is-accent' : ''}`,
              pickHideCharBoundBooks
                ? `已隐藏角色书 (${charBoundBooksSet.size})`
                : `隐藏已绑角色 (${charBoundBooksSet.size})`,
            );
            hideCharBtn.type = 'button';
            hideCharBtn.setAttribute('aria-pressed', String(pickHideCharBoundBooks));
            hideCharBtn.title = '挑书入组时隐藏角色自带/附加的世界书，避免在大量角色书里翻找';
            hideCharBtn.addEventListener('click', () => {
              pickHideCharBoundBooks = !pickHideCharBoundBooks;
              renderLibRows();
            });
            pickBatchActions.append(hideCharBtn);
          }
          const addAllFilteredBtn = el(
            'button',
            'stm-cw-mini-btn is-accent stm-cw-lib-pick-add-all',
            notInGroupFiltered.length > 0
              ? `当前筛选全选入组 (${notInGroupFiltered.length})`
              : '当前筛选已全在组内',
          );
          addAllFilteredBtn.type = 'button';
          addAllFilteredBtn.disabled = notInGroupFiltered.length === 0;
          addAllFilteredBtn.addEventListener('click', () => {
            const res = batchUpdateWorldBookGroupMembers(
              getWorldStudioState(),
              activeCustomGroup.id,
              notInGroupFiltered,
              { mode: 'add' },
            );
            if (res.ok) {
              updateWorldStudioState(res.worldStudio);
              toastMessage(`已批量将 ${res.changedCount} 本世界书归入「${activeCustomGroup.name}」`, 'success');
              renderLibRows();
            }
          });

          const removeAllFilteredBtn = el(
            'button',
            'stm-cw-mini-btn stm-cw-lib-pick-remove-all',
            inGroupFiltered.length > 0
              ? `当前筛选全部移出 (${inGroupFiltered.length})`
              : '全部移出',
          );
          removeAllFilteredBtn.type = 'button';
          removeAllFilteredBtn.disabled = inGroupFiltered.length === 0;
          removeAllFilteredBtn.addEventListener('click', () => {
            const res = batchUpdateWorldBookGroupMembers(
              getWorldStudioState(),
              activeCustomGroup.id,
              inGroupFiltered,
              { mode: 'remove' },
            );
            if (res.ok) {
              updateWorldStudioState(res.worldStudio);
              toastMessage(`已从「${activeCustomGroup.name}」批量移出 ${res.changedCount} 本世界书`, 'info');
              renderLibRows();
            }
          });

          pickBatchActions.append(addAllFilteredBtn, removeAllFilteredBtn);
          pickBatchBar.append(pickBatchActions);
          batchBarSlot.append(pickBatchBar);
        }

        if (filteredNames.length === 0) {
          libList.append(
            el(
              'div',
              'stm-cw-empty-inline',
              freshAct.worldNames.length === 0
                ? '酒馆书库目前没有任何世界书'
                : libraryOnlyFav
                  ? '暂无符合条件的已收藏世界书，点每本书右侧星标即可收藏'
                  : '没有匹配的世界书',
            ),
          );
          return;
        }

        const appendBookRow = (wName, targetParent = libList) => {
          const isBatchChecked = librarySelectedBooks.has(wName);
          const row = el(
            'div',
            `stm-cw-lib-row${selectedWorldBook === wName ? ' is-current' : ''}${
              libraryBatchMode && isBatchChecked ? ' is-batch-selected' : ''
            }`,
          );
          const activeHit = freshAct.activeBooks.find(b => b.name === wName);

          if (libraryBatchMode) {
            const batchPickLabel = el('label', 'stm-cw-lib-batch-item');
            const checkInput = el('input', 'stm-cw-lib-check');
            checkInput.type = 'checkbox';
            checkInput.checked = isBatchChecked;
            checkInput.addEventListener('change', () => {
              confirmBatchDeleteBooks = false;
              if (checkInput.checked) {
                librarySelectedBooks.add(wName);
              } else {
                librarySelectedBooks.delete(wName);
              }
              renderLibRows();
            });
            batchPickLabel.append(checkInput, el('span', 'stm-cw-lib-name', wName));
            if (activeHit) {
              batchPickLabel.append(
                el('span', 'stm-cw-mini-badge is-live', activeHit.sourceLabels.join(' · ')),
              );
            }
            row.append(batchPickLabel);
            targetParent.append(row);
            return;
          }

          if (isPickingMembers && activeCustomGroup) {
            const inThisGroup = activeGroupBookSet?.has(wName);
            const pickRowBtn = el('button', 'stm-cw-lib-pick');
            pickRowBtn.type = 'button';
            const pickCheck = el('input', 'stm-cw-lib-check');
            pickCheck.type = 'checkbox';
            pickCheck.checked = Boolean(inThisGroup);
            pickCheck.tabIndex = -1;
            pickCheck.setAttribute('aria-hidden', 'true');
            pickRowBtn.append(pickCheck, el('span', 'stm-cw-lib-name', wName));
            const pickOwners = charBoundOwnersByBook.get(wName);
            if (pickOwners && pickOwners.length > 0) {
              const ownerLabel =
                pickOwners.length > 1 ? `绑：${pickOwners[0]} 等${pickOwners.length}卡` : `绑：${pickOwners[0]}`;
              const ownerBadge = el('span', 'stm-cw-mini-badge is-char-owner', ownerLabel);
              ownerBadge.title = `已绑定角色：${pickOwners.join('、')}`;
              pickRowBtn.append(ownerBadge);
            }
            const toggleMemberBtn = el(
              'button',
              `stm-cw-mini-btn stm-cw-lib-member-toggle${inThisGroup ? ' is-accent' : ''}`,
              inThisGroup ? '已在本组' : '+ 移入本组',
            );
            toggleMemberBtn.type = 'button';
            const toggleMembership = evt => {
              evt.stopPropagation();
              const res = toggleBookInWorldBookGroup(
                getWorldStudioState(),
                activeCustomGroup.id,
                wName,
              );
              if (res.ok) {
                updateWorldStudioState(res.worldStudio);
                renderLibRows();
              }
            };
            pickRowBtn.addEventListener('click', toggleMembership);
            toggleMemberBtn.addEventListener('click', toggleMembership);
            row.classList.toggle('is-batch-selected', Boolean(inThisGroup));
            row.append(pickRowBtn, toggleMemberBtn);
            targetParent.append(row);
            return;
          }

          const pickBtn = el('button', 'stm-cw-lib-pick');
          pickBtn.type = 'button';
          const bookMeta = metaByBook[wName] || null;
          const displayTitle =
            bookMeta?.alias && bookMeta.alias !== wName ? bookMeta.alias : wName;
          pickBtn.title =
            displayTitle === wName ? wName : `${displayTitle}（原名：${wName}）`;
          pickBtn.append(el('span', 'stm-cw-lib-name', displayTitle));
          if (bookMeta?.alias && bookMeta.alias !== wName) {
            pickBtn.append(el('span', 'stm-cw-lib-note', wName));
          } else if (bookMeta?.note) {
            pickBtn.append(el('span', 'stm-cw-lib-note', bookMeta.note));
          }
          const bookOwners = charBoundOwnersByBook.get(wName);
          if (bookOwners && bookOwners.length > 0) {
            const ownerLabel =
              bookOwners.length > 1 ? `绑：${bookOwners[0]} 等${bookOwners.length}卡` : `绑：${bookOwners[0]}`;
            const ownerBadge = el('span', 'stm-cw-mini-badge is-char-owner', ownerLabel);
            ownerBadge.title = `已绑定角色：${bookOwners.join('、')}`;
            pickBtn.append(ownerBadge);
          }
          if (activeHit) {
            pickBtn.append(
              el('span', 'stm-cw-mini-badge is-live', activeHit.sourceLabels.join(' · ')),
            );
          }
          const assignedGroups = bookToCustomGroups.get(wName) || [];
          if (!activeCustomGroup && assignedGroups.length > 0) {
            for (const g of assignedGroups.slice(0, 2)) {
              pickBtn.append(el('span', 'stm-cw-lib-group-tag', g.name));
            }
          }
          pickBtn.addEventListener('click', () => {
            libraryOpen = false;
            confirmDeleteBookName = '';
            renamingBookTarget = '';
            assigningBookGroupName = '';
            void selectWorldBookAndLoad(wName);
          });

          const rowActions = el('div', 'stm-cw-lib-row-actions');
          if (renamingBookTarget === wName) {
            const inlineInput = el('input', 'stm-cw-input stm-cw-lib-rename-input');
            inlineInput.type = 'text';
            inlineInput.maxLength = 120;
            inlineInput.value = renameBookDraft || wName;
            inlineInput.disabled = renamingBookBusy;
            inlineInput.addEventListener('click', evt => evt.stopPropagation());
            inlineInput.addEventListener('input', () => {
              renameBookDraft = inlineInput.value;
            });
            inlineInput.addEventListener('keydown', evt => {
              if (evt.key === 'Enter') {
                evt.preventDefault();
                void runRenameWorldBook(wName, inlineInput.value);
              } else if (evt.key === 'Escape') {
                evt.preventDefault();
                renamingBookTarget = '';
                renameBookDraft = '';
                renderLibRows();
              }
            });
            const saveRenBtn = el(
              'button',
              'stm-cw-mini-btn is-accent stm-cw-lib-rename-save',
              renamingBookBusy ? '保存中…' : '保存',
            );
            saveRenBtn.type = 'button';
            saveRenBtn.disabled = renamingBookBusy;
            saveRenBtn.addEventListener('click', evt => {
              evt.stopPropagation();
              void runRenameWorldBook(wName, inlineInput.value);
            });
            const cancelRenBtn = el('button', 'stm-cw-mini-btn', '取消');
            cancelRenBtn.type = 'button';
            cancelRenBtn.disabled = renamingBookBusy;
            cancelRenBtn.addEventListener('click', evt => {
              evt.stopPropagation();
              renamingBookTarget = '';
              renameBookDraft = '';
              renderLibRows();
            });
            rowActions.append(inlineInput, saveRenBtn, cancelRenBtn);
          } else if (confirmDeleteBookName === wName) {
            const confirmDelBtn = el(
              'button',
              'stm-cw-mini-btn is-danger stm-cw-lib-confirm-del',
              deletingBooksBusy ? '删除中…' : '确认删除?',
            );
            confirmDelBtn.type = 'button';
            confirmDelBtn.disabled = deletingBooksBusy;
            confirmDelBtn.addEventListener('click', evt => {
              evt.stopPropagation();
              void runDeleteWorldBooks([wName]);
            });

            const cancelDelBtn = el('button', 'stm-cw-mini-btn', '取消');
            cancelDelBtn.type = 'button';
            cancelDelBtn.addEventListener('click', evt => {
              evt.stopPropagation();
              confirmDeleteBookName = '';
              renderLibRows();
            });
            rowActions.append(confirmDelBtn, cancelDelBtn);
          } else {
            const isFavBook = favSet.has(wName);
            const favBtn = el(
              'button',
              `stm-cw-lib-fav-btn${isFavBook ? ' is-fav' : ''}`,
            );
            favBtn.type = 'button';
            favBtn.title = isFavBook ? `取消收藏「${wName}」` : `收藏「${wName}」（置顶显示方便查找）`;
            favBtn.setAttribute('aria-label', favBtn.title);
            favBtn.setAttribute('aria-pressed', String(isFavBook));
            favBtn.append(createIconNode(doc, 'star', 'stm-inline-svg'));
            favBtn.addEventListener('click', evt => {
              evt.stopPropagation();
              const next = toggleFavoriteWorldBook(getWorldStudioState(), wName);
              updateWorldStudioState(next.worldStudio);
              syncFavFilterBtn();
              renderLibRows();
            });

            const isGlobOn = freshAct.permanentGlobalBooks.includes(wName);
            const globToggle = el('label', 'stm-cw-glob-toggle');
            const globCheck = el('input', 'stm-wi-switch-input');
            globCheck.type = 'checkbox';
            globCheck.checked = isGlobOn;
            const globTrack = el('span', 'stm-wi-switch-track');
            globToggle.append(el('span', 'stm-cw-glob-label', '全局启用'), globCheck, globTrack);
            globCheck.addEventListener('change', () => {
              const rec = applyManualGlobalToggle(wName, globCheck.checked);
              if (rec.demotedToChatOnly) {
                toastMessage(`已取消「${wName}」全局常驻，保留仅在当前存档生效`, 'info');
              }
              renderHeader();
              renderBodyPreservingScroll();
            });

            let chatBindBtn = null;
            if (freshAct.chatKey) {
              const isChatBound = freshAct.chatBoundBooks.includes(wName);
              chatBindBtn = el(
                'button',
                `stm-cw-mini-btn stm-cw-lib-extra-btn stm-cw-lib-chatbind-btn${isChatBound ? ' is-accent' : ''}`,
                isChatBound ? '已绑本档' : '本档生效',
              );
              chatBindBtn.type = 'button';
              chatBindBtn.title = isChatBound
                ? `取消「${wName}」的当前存档专属绑定（切走后不再自动启用）`
                : `将「${wName}」绑为当前存档专属世界书（支持同档多本、切档自动切换，不占用记忆插件聊天书槽位）`;
              chatBindBtn.setAttribute('aria-pressed', String(isChatBound));
              chatBindBtn.addEventListener('click', evt => {
                evt.stopPropagation();
                const res = toggleBookForActiveChat(wName, !isChatBound);
                if (!res.ok) return;
                toastMessage(
                  res.enabled
                    ? `已将「${wName}」绑为当前存档专属（可多本，切档自动切换，不占记忆槽位）`
                    : `已取消「${wName}」的当前存档专属绑定`,
                  res.enabled ? 'success' : 'info',
                );
                renderHeader();
                renderBodyPreservingScroll();
              });
            }

            let extraBookBtn = null;
            if (freshAct.isSingleChar) {
              const isExtraOn = freshAct.extraCharBooks.includes(wName);
              extraBookBtn = el(
                'button',
                `stm-cw-mini-btn stm-cw-lib-extra-btn${isExtraOn ? ' is-accent' : ''}`,
                isExtraOn ? '已绑附加书' : '附加书',
              );
              extraBookBtn.type = 'button';
              extraBookBtn.title = isExtraOn
                ? `取消「${wName}」作为当前角色的附加世界书`
                : `将「${wName}」绑为当前角色的附加世界书（可同时绑定多本）`;
              extraBookBtn.setAttribute('aria-pressed', String(isExtraOn));
              extraBookBtn.addEventListener('click', async evt => {
                evt.stopPropagation();
                try {
                  await setCharacterExtraWorldBookEnabled(wName, !isExtraOn, {
                    getContext,
                    chid: profile.chid,
                    doc,
                  });
                  toastMessage(
                    !isExtraOn
                      ? `已将「${wName}」绑为当前角色附加世界书`
                      : `已取消「${wName}」的当前角色附加世界书绑定`,
                    'success',
                  );
                  renderHeader();
                  renderBodyPreservingScroll();
                } catch (err) {
                  toastMessage(err?.message || '更新角色附加世界书失败', 'error');
                }
              });
            }

            const singleRenameBtn = el('button', 'stm-cw-lib-icon-btn stm-cw-lib-rename-btn');
            singleRenameBtn.type = 'button';
            singleRenameBtn.title = `重命名「${wName}」`;
            singleRenameBtn.setAttribute('aria-label', `重命名世界书 ${wName}`);
            singleRenameBtn.append(createIconNode(doc, 'edit', 'stm-inline-svg'));
            singleRenameBtn.addEventListener('click', evt => {
              evt.stopPropagation();
              renamingBookTarget = wName;
              renameBookDraft = wName;
              confirmDeleteBookName = '';
              assigningBookGroupName = '';
              renderLibRows();
            });

            let grpAssignBtn = null;
            if (customBookGroups.length > 0) {
              const isAssignOpen = assigningBookGroupName === wName;
              grpAssignBtn = el(
                'button',
                `stm-cw-lib-icon-btn stm-cw-lib-grp-btn${isAssignOpen || assignedGroups.length > 0 ? ' is-active' : ''}`,
              );
              grpAssignBtn.type = 'button';
              grpAssignBtn.title = `管理「${wName}」所属书本分组`;
              grpAssignBtn.setAttribute('aria-label', `管理 ${wName} 所属分组`);
              grpAssignBtn.append(createIconNode(doc, 'folder', 'stm-inline-svg'));
              grpAssignBtn.addEventListener('click', evt => {
                evt.stopPropagation();
                assigningBookGroupName = isAssignOpen ? '' : wName;
                renamingBookTarget = '';
                confirmDeleteBookName = '';
                renderLibRows();
              });
            }

            const singleDelBtn = el('button', 'stm-cw-lib-del-btn');
            singleDelBtn.type = 'button';
            singleDelBtn.title = `从酒馆书库删除「${wName}」`;
            singleDelBtn.setAttribute('aria-label', `删除世界书 ${wName}`);
            singleDelBtn.append(createIconNode(doc, 'trash', 'stm-inline-svg'));
            singleDelBtn.addEventListener('click', evt => {
              evt.stopPropagation();
              confirmDeleteBookName = wName;
              renamingBookTarget = '';
              assigningBookGroupName = '';
              renderLibRows();
            });

            rowActions.append(favBtn);
            if (chatBindBtn) rowActions.append(chatBindBtn);
            if (extraBookBtn) rowActions.append(extraBookBtn);
            rowActions.append(globToggle);
            if (grpAssignBtn) rowActions.append(grpAssignBtn);
            rowActions.append(singleRenameBtn, singleDelBtn);
          }

          row.append(pickBtn, rowActions);
          targetParent.append(row);

          if (assigningBookGroupName === wName && customBookGroups.length > 0) {
            const assignStrip = el('div', 'stm-cw-lib-assign-strip');
            assignStrip.append(el('span', 'stm-cw-muted-note', '归入分组：'));
            for (const grp of customBookGroups) {
              const inGrp = (grp.books || []).includes(wName);
              const chip = el(
                'button',
                `stm-cw-lib-group-pill${inGrp ? ' is-active' : ''}`,
                inGrp ? `✓ ${grp.name}` : `+ ${grp.name}`,
              );
              chip.type = 'button';
              chip.addEventListener('click', evt => {
                evt.stopPropagation();
                const res = toggleBookInWorldBookGroup(getWorldStudioState(), grp.id, wName);
                if (res.ok) {
                  updateWorldStudioState(res.worldStudio);
                  renderLibRows();
                }
              });
              assignStrip.append(chip);
            }
            targetParent.append(assignStrip);
          }
        };

        const activeNameSet = new Set(freshAct.activeBooks.map(b => b.name));
        const shouldFoldMemorySection = Boolean(
          activeLibGroupId === 'all' &&
            !isPickingMembers &&
            !libraryOnlyFav &&
            memoryBooksSet.size > 0,
        );
        const foldedMemoryBooks = shouldFoldMemorySection
          ? filteredNames.filter(
              n => memoryBooksSet.has(n) && !activeNameSet.has(n) && !favSet.has(n),
            )
          : [];
        const foldedMemorySet = new Set(foldedMemoryBooks);
        const visibleRegularNames =
          foldedMemorySet.size > 0
            ? filteredNames.filter(n => !foldedMemorySet.has(n))
            : filteredNames;
        const activeFiltered = visibleRegularNames.filter(n => activeNameSet.has(n));
        const favInactiveFiltered = visibleRegularNames.filter(n => !activeNameSet.has(n) && favSet.has(n));
        const otherInactiveFiltered = visibleRegularNames.filter(n => !activeNameSet.has(n) && !favSet.has(n));

        const appendFoldedMemoryGroup = () => {
          if (foldedMemoryBooks.length === 0) return;
          const isExpanded = Boolean(q) || memoryLibSectionExpanded;
          const memWrap = el(
            'div',
            `stm-cw-pt-lib-group stm-cw-memory-lib-group${isExpanded ? ' is-open' : ''}`,
          );
          memWrap.dataset.stmMemoryWorldGroup = '1';

          const memHeadRow = el('div', 'stm-cw-pt-lib-group-head-row');
          const memHead = el('button', 'stm-cw-pt-lib-group-head stm-cw-memory-lib-group-head');
          memHead.type = 'button';
          memHead.setAttribute('aria-expanded', String(isExpanded));
          memHead.title = '砚台记忆插件自动生成的聊天记忆书已单独收纳，点击展开或切至上方「记忆书」页签集中管理';
          memHead.append(
            createIconNode(doc, 'chevron', 'stm-entry-group-chevron'),
            el('span', 'stm-cw-pt-lib-group-title', '记忆世界书'),
            el('span', 'stm-cw-mini-badge', '自动收纳'),
            el('span', 'stm-cw-pt-lib-group-count', `${foldedMemoryBooks.length}`),
          );
          memHead.addEventListener('click', () => {
            memoryLibSectionExpanded = !isExpanded;
            renderLibRows();
          });
          memHeadRow.append(memHead);
          memWrap.append(memHeadRow);

          if (isExpanded) {
            const memBody = el('div', 'stm-cw-pt-lib-group-body');
            for (const wName of foldedMemoryBooks) {
              appendBookRow(wName, memBody);
            }
            memWrap.append(memBody);
          }
          libList.append(memWrap);
        };

        const hasRealFreshExtCustomGroups = Boolean(
          freshExtGroups.available &&
            Array.isArray(freshExtGroups.groups) &&
            freshExtGroups.groups.some(g => !g.isAuto),
        );
        const libGroupViewItems = (() => {
          if (!ptLibGroupViewEnabled || activeLibGroupId !== 'all') return null;
          // 外部插件已无有效自定义分组（仅剩自动「角色世界书/未分组」残留）且玩家已建立伴侣分组时，改用伴侣分组视图
          if (customBookGroups.length > 0 && freshExtGroups.available && !hasRealFreshExtCustomGroups) {
            const emittedInLib = new Set();
            const items = [];
            for (const grp of customBookGroups) {
              const members = (grp.books || []).filter(n => visibleRegularNames.includes(n) && !emittedInLib.has(n));
              if (members.length === 0) continue;
              members.forEach(n => emittedInLib.add(n));
              items.push({
                type: 'group',
                key: `stm_grp:${grp.id || grp.name}`,
                name: grp.name,
                books: members,
              });
            }
            const charBoundRest = visibleRegularNames.filter(
              n => !emittedInLib.has(n) && charBoundBooksSet.has(n),
            );
            if (charBoundRest.length > 0) {
              charBoundRest.forEach(n => emittedInLib.add(n));
              items.push({
                type: 'group',
                key: 'stm_grp:__char_bound__',
                name: '已绑定角色',
                books: charBoundRest,
              });
            }
            const rest = visibleRegularNames.filter(n => !emittedInLib.has(n));
            if (rest.length > 0) {
              items.push({
                type: 'group',
                key: 'stm_grp:__ungrouped__',
                name: '未分组',
                books: rest,
              });
            }
            return { items, sourceLabel: '伴侣分组' };
          }
          if (freshExtGroups.available) {
            return { items: freshExtGroups.items, sourceLabel: freshExtGroups.sourceLabel || '分组视图' };
          }
          return null;
        })();

        if (filteredNames.length === 0 && activeCustomGroup && !isPickingMembers) {
          const emptyGrpBox = el('div', 'stm-cw-muted-note stm-cw-lib-group-empty');
          emptyGrpBox.textContent = q
            ? `分组「${activeCustomGroup.name}」中没有匹配「${libraryQuery.trim()}」的世界书。`
            : `分组「${activeCustomGroup.name}」暂时为空，点击上方「勾选书目入组」即可快速挑书归类。`;
          libList.append(emptyGrpBox);
        } else if (libGroupViewItems) {
          if (!q && activeFiltered.length > 0) {
            libList.append(el('div', 'stm-cw-lib-section-head', `当前生效中 (${activeFiltered.length})`));
            for (const wName of activeFiltered) appendBookRow(wName, libList);
          }
          if (!q && favInactiveFiltered.length > 0) {
            libList.append(el('div', 'stm-cw-lib-section-head', `★ 已收藏 (${favInactiveFiltered.length})`));
            for (const wName of favInactiveFiltered) appendBookRow(wName, libList);
          }
          if (!q && (activeFiltered.length > 0 || favInactiveFiltered.length > 0)) {
            libList.append(
              el(
                'div',
                'stm-cw-lib-section-head',
                `全部书库 · ${libGroupViewItems.sourceLabel}`,
              ),
            );
          }

          const filteredSet = new Set(visibleRegularNames);
          for (const item of libGroupViewItems.items) {
            if (item.type === 'group') {
              const matchedBooks = item.books.filter(n => filteredSet.has(n));
              if (matchedBooks.length === 0) continue;

              const isExpanded = q ? true : ptLibGroupExpanded.get(item.key) === true;
              const liveInGroup = matchedBooks.filter(n => activeNameSet.has(n)).length;
              const grpWrap = el(
                'div',
                `stm-cw-pt-lib-group${isExpanded ? ' is-open' : ''}`,
              );
              grpWrap.dataset.stmPtWorldGroup = item.key;

              const grpHeadRow = el('div', 'stm-cw-pt-lib-group-head-row');
              const grpHead = el('button', 'stm-cw-pt-lib-group-head');
              grpHead.type = 'button';
              grpHead.setAttribute('aria-expanded', String(isExpanded));
              grpHead.append(createIconNode(doc, 'chevron', 'stm-entry-group-chevron'));
              if (item.color) {
                const dot = el('span', 'stm-cw-lib-group-dot');
                dot.style.backgroundColor = item.color;
                grpHead.append(dot);
              }
              grpHead.append(el('span', 'stm-cw-pt-lib-group-title', item.name));
              if (liveInGroup > 0) {
                grpHead.append(el('span', 'stm-cw-mini-badge is-live', `${liveInGroup} 生效`));
              }
              grpHead.append(el('span', 'stm-cw-pt-lib-group-count', `${matchedBooks.length}`));
              grpHead.addEventListener('click', () => {
                ptLibGroupExpanded.set(item.key, !isExpanded);
                renderLibRows();
              });

              const extGlobOnCount = matchedBooks.filter(b =>
                freshAct.permanentGlobalBooks.includes(b),
              ).length;
              const extAllGlobOn = extGlobOnCount === matchedBooks.length;
              const extGlobBtn = el(
                'button',
                `stm-cw-mini-btn stm-cw-pt-lib-group-glob-btn${extAllGlobOn ? ' is-accent' : ''}`,
                extAllGlobOn ? '全关' : '全开',
              );
              extGlobBtn.type = 'button';
              extGlobBtn.setAttribute('aria-pressed', String(extAllGlobOn));
              extGlobBtn.title = extAllGlobOn
                ? `分组「${item.name}」全部 ${matchedBooks.length} 本均已全局启用；点击一键全部关闭`
                : `分组「${item.name}」当前已全局启用 ${extGlobOnCount}/${matchedBooks.length} 本；点击一键全部开启`;
              extGlobBtn.addEventListener('click', evt => {
                evt.stopPropagation();
                applyGroupGlobalToggle(matchedBooks, !extAllGlobOn, item.name);
              });

              grpHeadRow.append(grpHead, extGlobBtn);
              grpWrap.append(grpHeadRow);

              if (isExpanded) {
                const grpBody = el('div', 'stm-cw-pt-lib-group-body');
                for (const wName of matchedBooks) {
                  appendBookRow(wName, grpBody);
                }
                grpWrap.append(grpBody);
              }
              libList.append(grpWrap);
            } else if (item.type === 'book' && filteredSet.has(item.name)) {
              appendBookRow(item.name, libList);
            }
          }
          appendFoldedMemoryGroup();
        } else if (
          !q &&
          !libraryOnlyFav &&
          (activeFiltered.length > 0 || favInactiveFiltered.length > 0) &&
          (otherInactiveFiltered.length > 0 || (activeFiltered.length > 0 && favInactiveFiltered.length > 0))
        ) {
          if (activeFiltered.length > 0) {
            libList.append(el('div', 'stm-cw-lib-section-head', `当前生效中 (${activeFiltered.length})`));
            for (const wName of activeFiltered) appendBookRow(wName, libList);
          }
          if (favInactiveFiltered.length > 0) {
            libList.append(el('div', 'stm-cw-lib-section-head', `★ 已收藏 (${favInactiveFiltered.length})`));
            for (const wName of favInactiveFiltered) appendBookRow(wName, libList);
          }
          if (otherInactiveFiltered.length > 0) {
            libList.append(el('div', 'stm-cw-lib-section-head', `其他世界书 (${otherInactiveFiltered.length})`));
            for (const wName of otherInactiveFiltered) appendBookRow(wName, libList);
          }
          appendFoldedMemoryGroup();
        } else {
          for (const wName of visibleRegularNames) appendBookRow(wName, libList);
          appendFoldedMemoryGroup();
        }
        libList.scrollTop = savedScroll;
      };
      renderLibRows();
      libBox.append(libGroupSlot, batchBarSlot, libList);
      topCard.append(libBox);
      if (libraryScrollTop > 0) {
        queueMicrotask(() => {
          if (libList.isConnected) {
            libList.scrollTop = libraryScrollTop;
          }
        });
      }
    }

    container.append(topCard);

    // 2.5 紧凑「条目库」折叠条（位于「当前对话」与下方条目列表之间；不点开仅占窄窄一行，点开原位限高展开支持预混书/书混书）
    const elCounts = getEntryLibraryCounts(store);
    const elSlimCard = el('div', `stm-el-slim-card${entryLibraryOpen ? ' is-open' : ''}`);
    const elSlimBar = el('button', 'stm-el-slim-bar');
    elSlimBar.type = 'button';
    elSlimBar.setAttribute('aria-expanded', String(entryLibraryOpen));
    elSlimBar.title = entryLibraryOpen ? '收起条目库' : '展开预设与世界书通用条目库，一键塞进当前世界书';
    const elSlimLeft = el('span', 'stm-el-slim-left');
    const elSlimTitle = el('span', 'stm-el-slim-title', `条目库 (${elCounts.total})`);
    worldEntryLibBadgeEl = elSlimTitle;
    elSlimLeft.append(
      createIconNode(doc, 'star', 'stm-inline-svg'),
      elSlimTitle,
      el('span', 'stm-el-slim-hint', '预设 · 世界书通用'),
    );
    const elSlimRight = el('span', 'stm-el-slim-right');
    elSlimRight.append(
      el('span', '', entryLibraryOpen ? '收起' : '展开'),
      createIconNode(doc, 'chevron', `stm-el-slim-chevron${entryLibraryOpen ? ' is-open' : ''}`),
    );
    elSlimBar.append(elSlimLeft, elSlimRight);
    elSlimBar.addEventListener('click', () => {
      entryLibraryOpen = !entryLibraryOpen;
      renderBodyPreservingScroll();
    });
    elSlimCard.append(elSlimBar);

    if (entryLibraryOpen) {
      if (!worldEntryLibraryPanel) {
        worldEntryLibraryPanel = createEntryLibraryPanel({
          doc,
          store,
          targetMode: 'world',
          getTargetLabel: () => (selectedWorldBook ? `世界书「${selectedWorldBook}」` : '当前世界书'),
          canInsert: () => Boolean(selectedWorldBook && loadedBookName === selectedWorldBook && loadedBookData),
          cannotInsertReason: () => '请先选择或新建一本世界书再塞入条目',
          onInsertItems: async items => {
            if (!selectedWorldBook || loadedBookName !== selectedWorldBook || !loadedBookData) {
              return { ok: false };
            }
            const insertedUids = [];
            for (const item of items) {
              const init = toWorldEntryInit(item);
              if (!init) continue;
              const created = createWorldInfoBookEntry(loadedBookData, init);
              if (created) {
                applyExtraWorldEntryFields(created, init);
                insertedUids.push(created.uid);
              }
            }
            if (insertedUids.length === 0) return { ok: false };
            worldAutoSaver.schedule(selectedWorldBook, loadedBookData);
            toastMessage(
              insertedUids.length === 1
                ? `已塞进「${selectedWorldBook}」：${items[0].title}`
                : `已批量塞进「${selectedWorldBook}」（共 ${insertedUids.length} 条）`,
              'success',
            );
            renderBodyPreservingScroll();
            return { ok: true, undoToken: { bookName: selectedWorldBook, uids: insertedUids } };
          },
          onUndoLastInsert: async token => {
            if (!token || !Array.isArray(token.uids) || token.uids.length === 0) return;
            if (!loadedBookData || loadedBookName !== token.bookName) {
              toastMessage('已切换至其他世界书，无法直接撤销', 'info');
              return;
            }
            let removed = 0;
            for (const uid of token.uids) {
              if (deleteWorldInfoBookEntry(loadedBookData, uid)) {
                removed += 1;
              }
            }
            if (removed > 0) {
              worldAutoSaver.schedule(loadedBookName, loadedBookData);
              toastMessage(`已撤销刚塞入的 ${removed} 条世界书条目`, 'info');
              renderBodyPreservingScroll();
            }
          },
        });
      }
      const elHost = el('div', 'stm-el-host stm-el-host-world');
      worldEntryLibHostEl = elHost;
      worldEntryLibraryPanel.renderInto(elHost);
      elSlimCard.append(elHost);
    } else {
      worldEntryLibHostEl = null;
    }
    container.append(elSlimCard);

    // 3. 若当前没有任何选中书（即无任何生效世界书且尚未手动点选某本书），展示清爽空态引导
    if (!selectedWorldBook) {
      const emptyGuide = el('div', 'stm-cw-empty-card');
      emptyGuide.append(
        el('strong', 'stm-cw-empty-title', '当前对话暂未启用任何世界书'),
        el(
          'p',
          'stm-cw-empty-desc',
          embeddedInfo.hasEmbedded
            ? `检测到当前角色卡内嵌了世界书「${embeddedInfo.bookName}」（共 ${embeddedInfo.entryCount} 条设定），可直接一键提取并绑为主书，或新建专属世界书：`
            : '世界书只有在「绑为角色主书」或「开启为全局世界书」后才会真正发给 AI。你可以一键新建专属世界书，或从下方已有书库中直接启用：',
        ),
      );

      const ctaRow = el('div', 'stm-cw-inline-actions');
      if (embeddedInfo.hasEmbedded) {
        const quickImportEmbedBtn = el(
          'button',
          'stm-cw-primary-btn',
          reimportingBookBusy
            ? '正在导入…'
            : `从角色卡导入「${embeddedInfo.bookName}」(${embeddedInfo.entryCount} 条)`,
        );
        quickImportEmbedBtn.type = 'button';
        quickImportEmbedBtn.disabled = reimportingBookBusy;
        quickImportEmbedBtn.addEventListener('click', () => {
          void runEmbeddedReimport();
        });
        ctaRow.append(quickImportEmbedBtn);
      }

      const quickNewBtn = el(
        'button',
        embeddedInfo.hasEmbedded ? 'stm-cw-secondary-btn' : 'stm-cw-primary-btn',
        activation.isSingleChar
          ? '+ 为当前角色新建并绑定专属世界书'
          : '+ 新建并全局启用世界书',
      );
      quickNewBtn.type = 'button';
      quickNewBtn.addEventListener('click', async () => {
        const res = await createHostWorldBook('', {
          bindToCurrentChar: activation.isSingleChar,
          enableGlobal: !activation.isSingleChar,
          createStarterEntry: true,
          getContext,
        });
        selectedWorldBook = res.bookName;
        toastMessage(`已创建并启用世界书「${res.bookName}」`, 'success');
        renderHeader();
        await ensureWorldBookLoaded(res.bookName, { forceReload: true });
        renderBodyPreservingScroll();
      });
      ctaRow.append(quickNewBtn);
      emptyGuide.append(ctaRow);

      if (activation.worldNames.length > 0) {
        const quickPickWrap = el('div', 'stm-cw-quick-books');
        quickPickWrap.append(
          el('small', 'stm-cw-muted-note', '或从酒馆已有世界书中一键启用：'),
        );
        const qList = el('div', 'stm-cw-quick-book-chips');
        for (const wName of activation.worldNames.slice(0, 10)) {
          const itemBtn = el('button', 'stm-cw-secondary-btn', wName);
          itemBtn.type = 'button';
          itemBtn.title = activation.isSingleChar
            ? `点击查看「${wName}」，可一键绑为当前角色主书或开启全局`
            : `点击查看「${wName}」`;
          itemBtn.addEventListener('click', () => {
            void selectWorldBookAndLoad(wName);
          });
          qList.append(itemBtn);
        }
        quickPickWrap.append(qList);
        emptyGuide.append(quickPickWrap);
      }

      container.append(emptyGuide);
      return;
    }

    // 4. 【防假生效强提醒护栏】：选中了未启用的世界书时，顶部琥珀色强提醒 + 一键绑定按钮！
    const bookDiag = inspectWorldBookActivation(selectedWorldBook, activation);
    if (bookDiag.needsActivationWarning) {
      const inactiveAlert = el('div', 'stm-cw-alert is-inactive-book');
      const alertCopy = el('div', 'stm-cw-alert-text');
      alertCopy.append(
        createIconNode(doc, 'alert', 'stm-row-icon'),
        el('strong', '', bookDiag.warningText),
      );

      const alertActions = el('div', 'stm-cw-inline-actions');
      if (bookDiag.canBindToChar && profile.kind === 'char') {
        const bindCharBtn = el('button', 'stm-cw-alert-btn is-primary', '绑为当前角色主书');
        bindCharBtn.type = 'button';
        bindCharBtn.addEventListener('click', async () => {
          await flushAllPendingSaves();
          await bindCharacterPrimaryWorldBook(selectedWorldBook, {
            getContext,
            chid: profile.chid,
          });
          toastMessage(`已将「${selectedWorldBook}」绑为当前角色主世界书，立即生效！`, 'success');
          renderHeader();
          renderBodyPreservingScroll();
        });
        alertActions.append(bindCharBtn);

        const bindExtraBtn = el('button', 'stm-cw-alert-btn stm-cw-bind-extra-btn', '绑为当前角色附加书');
        bindExtraBtn.type = 'button';
        bindExtraBtn.addEventListener('click', async () => {
          await flushAllPendingSaves();
          try {
            await setCharacterExtraWorldBookEnabled(selectedWorldBook, true, {
              getContext,
              chid: profile.chid,
              doc,
            });
            toastMessage(`已将「${selectedWorldBook}」绑为当前角色附加世界书，立即生效！`, 'success');
            renderHeader();
            renderBodyPreservingScroll();
          } catch (err) {
            toastMessage(err?.message || '绑定角色附加世界书失败', 'error');
          }
        });
        alertActions.append(bindExtraBtn);
      }

      if (activation.chatKey) {
        const bindChatSlotBtn = el(
          'button',
          'stm-cw-alert-btn stm-cw-bind-chat-slot-btn',
          '绑为本档专属（可多本）',
        );
        bindChatSlotBtn.type = 'button';
        bindChatSlotBtn.title = '仅在当前这一个存档生效，切走自动卸载；可同时绑多本且不占用记忆插件聊天书槽位';
        bindChatSlotBtn.addEventListener('click', async () => {
          await flushAllPendingSaves();
          const res = toggleBookForActiveChat(selectedWorldBook, true);
          if (!res.ok) return;
          toastMessage(
            `已将「${selectedWorldBook}」绑为本档专属世界书（可多本、切档自动切换，不占记忆槽位）`,
            'success',
          );
          renderHeader();
          renderBodyPreservingScroll();
        });
        alertActions.append(bindChatSlotBtn);
      }

      if (bookDiag.canBindToChat) {
        const bindChatBtn = el('button', 'stm-cw-alert-btn stm-cw-bind-chat-btn', '绑为当前聊天书');
        bindChatBtn.type = 'button';
        bindChatBtn.addEventListener('click', async () => {
          await flushAllPendingSaves();
          try {
            const res = await bindChatWorldBook(selectedWorldBook, { getContext });
            const memTip = res.memoryCoexistHint
              ? '（提示：已开记忆增强，将共用当前聊天书槽位）'
              : '';
            toastMessage(`已将「${selectedWorldBook}」绑为当前聊天世界书，立即生效！${memTip}`, 'success');
            renderHeader();
            renderBodyPreservingScroll();
          } catch (err) {
            toastMessage(err?.message || '绑定当前聊天世界书失败', 'error');
          }
        });
        alertActions.append(bindChatBtn);
      }

      const enableGlobalBtn = el('button', 'stm-cw-alert-btn', '开启为全局世界书');
      enableGlobalBtn.type = 'button';
      enableGlobalBtn.addEventListener('click', async () => {
        if (!getCachedHostWorldInfoModule()) {
          await primeHostWorldInfoModule({ doc }).catch(() => null);
        }
        applyManualGlobalToggle(selectedWorldBook, true);
        toastMessage(`已开启全局世界书「${selectedWorldBook}」，立即生效！`, 'success');
        renderHeader();
        renderBodyPreservingScroll();
      });
      alertActions.append(enableGlobalBtn);

      inactiveAlert.append(alertCopy, alertActions);
      container.append(inactiveAlert);
    } else if (selectedWorldBook && (profile.kind === 'char' || activation.chatKey || bookDiag.isChatBook)) {
      const isExtraBound = profile.kind === 'char' && activation.extraCharBooks.includes(selectedWorldBook);
      const isPrimaryBound = profile.kind === 'char' && activation.primaryCharBook === selectedWorldBook;
      const isChatBound = Boolean(activation.chatKey && activation.chatBoundBooks.includes(selectedWorldBook));
      const isNativeChatBook = Boolean(bookDiag.isChatBook);
      if (isNativeChatBook || isChatBound || isExtraBound || !isPrimaryBound) {
        const auxRow = el('div', 'stm-cw-aux-bind-row');
        let auxText = '';
        if (isNativeChatBook) {
          auxText = `「${selectedWorldBook}」已绑为当前聊天世界书（仅当前这条聊天存档生效）`;
        } else if (isChatBound) {
          auxText = `「${selectedWorldBook}」已绑为本档专属（切档自动切换，可多本且不占记忆槽位）`;
        } else if (isExtraBound) {
          auxText = `「${selectedWorldBook}」已绑为当前角色附加世界书（可同时绑定多本）`;
        } else if (activation.chatKey && profile.kind === 'char') {
          auxText = `可将「${selectedWorldBook}」绑为本档专属（仅当前存档生效）或角色附加书`;
        } else if (activation.chatKey) {
          auxText = `可将「${selectedWorldBook}」绑为本档专属（仅当前存档生效、切档自动切换）`;
        } else {
          auxText = `也可以将「${selectedWorldBook}」额外绑为当前角色附加世界书（切到该角色自动生效）`;
        }
        const auxHint = el('span', 'stm-cw-muted-note', auxText);
        const auxActions = el('div', 'stm-cw-inline-actions');

        if (isNativeChatBook) {
          const unbindNativeChatBtn = el(
            'button',
            'stm-cw-mini-btn stm-cw-aux-native-chat-unbind-btn is-accent',
            '解绑当前聊天书',
          );
          unbindNativeChatBtn.type = 'button';
          unbindNativeChatBtn.title = '解除当前聊天存档绑定的聊天世界书（不删除世界书文件）';
          unbindNativeChatBtn.addEventListener('click', async () => {
            await flushAllPendingSaves();
            try {
              await bindChatWorldBook('', { getContext, doc });
              setSaveBadge('ok', '已解绑当前聊天书');
              toastMessage(`已解绑当前聊天世界书「${selectedWorldBook}」`, 'info');
              renderHeader();
              renderBodyPreservingScroll();
            } catch (err) {
              toastMessage(err?.message || '解绑当前聊天世界书失败', 'error');
            }
          });
          auxActions.append(unbindNativeChatBtn);
        }

        if (activation.chatKey) {
          const chatToggleBtn = el(
            'button',
            `stm-cw-mini-btn stm-cw-aux-chat-toggle-btn${isChatBound ? ' is-accent' : ''}`,
            isChatBound ? '解绑本档专属' : '+ 绑为本档专属',
          );
          chatToggleBtn.type = 'button';
          chatToggleBtn.title = isChatBound
            ? '取消当前存档专属绑定（若未开启全局常驻将立即卸载）'
            : '仅绑定到当前这一个存档（支持多本、切档自动切换，不占用记忆插件单槽）';
          chatToggleBtn.addEventListener('click', async () => {
            await flushAllPendingSaves();
            const res = toggleBookForActiveChat(selectedWorldBook, !isChatBound);
            if (!res.ok) return;
            toastMessage(
              res.enabled
                ? `已将「${selectedWorldBook}」绑为本档专属世界书`
                : `已解绑「${selectedWorldBook}」的本档专属绑定`,
              res.enabled ? 'success' : 'info',
            );
            renderHeader();
            renderBodyPreservingScroll();
          });
          auxActions.append(chatToggleBtn);
        }

        if (profile.kind === 'char' && (isExtraBound || !isPrimaryBound)) {
          const auxToggleBtn = el(
            'button',
            `stm-cw-mini-btn stm-cw-aux-toggle-btn${isExtraBound ? ' is-accent' : ''}`,
            isExtraBound ? '解绑角色附加书' : '+ 绑为角色附加书',
          );
          auxToggleBtn.type = 'button';
          auxToggleBtn.addEventListener('click', async () => {
            await flushAllPendingSaves();
            try {
              await setCharacterExtraWorldBookEnabled(selectedWorldBook, !isExtraBound, {
                getContext,
                chid: profile.chid,
                doc,
              });
              toastMessage(
                !isExtraBound
                  ? `已将「${selectedWorldBook}」绑为当前角色附加世界书`
                  : `已解绑「${selectedWorldBook}」的当前角色附加世界书`,
                'success',
              );
              renderHeader();
              renderBodyPreservingScroll();
            } catch (err) {
              toastMessage(err?.message || '操作角色附加世界书失败', 'error');
            }
          });
          auxActions.append(auxToggleBtn);
        }

        auxRow.append(auxHint, auxActions);
        container.append(auxRow);
      }
    }

    // 5. 当前世界书条目搜索、筛选与「+ 新增条目」工作区
    const entriesWorkspace = el('div', 'stm-cw-card stm-wi-workspace');
    const wsToolbar = el('div', 'stm-wi-toolbar');

    const searchWrap = el('div', 'stm-wi-search-wrap');
    searchWrap.append(createIconNode(doc, 'search', 'stm-wi-search-icon'));
    const searchInput = el('input', 'stm-cw-input stm-wi-search-input');
    searchInput.type = 'search';
    searchInput.placeholder = `在「${selectedWorldBook}」中搜索标题、触发词或正文…`;
    searchInput.value = wiSearchQuery;
    searchWrap.append(searchInput);

    const addEntryBtn = el('button', 'stm-cw-primary-btn stm-wi-add-btn');
    addEntryBtn.type = 'button';
    addEntryBtn.append(
      createIconNode(doc, 'plus', 'stm-row-icon'),
      el('span', '', '新增条目'),
    );

    wsToolbar.append(searchWrap, addEntryBtn);

    const filterBar = el('div', 'stm-cw-filter-bar');
    const entriesList = el('div', 'stm-wi-entries-list');
    liveRefs.wiFilterBarWrap = filterBar;
    liveRefs.wiEntryListWrap = entriesList;

    searchInput.addEventListener('input', () => {
      wiSearchQuery = searchInput.value;
      wiCurrentPage = 1;
      wiGroupPages.clear();
      renderWorldEntriesInto(entriesList, filterBar, selectedWorldBook, {
        preserveScroll: false,
      });
    });

    addEntryBtn.addEventListener('click', async () => {
      if (!loadedBookData || loadedBookName !== selectedWorldBook) {
        await ensureWorldBookLoaded(selectedWorldBook);
      }
      if (!loadedBookData) return;
      const preCreateSnap = safeDeepClone(loadedBookData);
      const created = createWorldInfoBookEntry(loadedBookData, {
        comment: '',
        constant: true,
        position: 0,
        content: '',
      });
      if (!created) return;
      pushWorldEditUndoStep(selectedWorldBook, '新增条目', {
        bookSnapshot: preCreateSnap,
        expandedUid: null,
      });
      wiFilterMode = 'all';
      wiSearchQuery = '';
      searchInput.value = '';
      expandedEntryUid = created.uid;
      captureWorldEntryOpenSnapshot(selectedWorldBook, created.uid);
      confirmDeleteEntryUid = null;
      worldAutoSaver.schedule(selectedWorldBook, loadedBookData);
      renderWorldEntriesInto(entriesList, filterBar, selectedWorldBook, {
        preserveScroll: false,
        focusUid: created.uid,
      });
      const focusCreatedTitle = () => {
        const input = entriesList.querySelector?.('.stm-wi-comment-input');
        input?.focus?.();
      };
      if (typeof globalThis.requestAnimationFrame === 'function') {
        globalThis.requestAnimationFrame(focusCreatedTitle);
      } else {
        focusCreatedTitle();
      }
    });

    entriesWorkspace.append(wsToolbar, filterBar);
    const wiFindReplaceSlot = el('div', 'stm-fr-slot');
    liveRefs.wiFindReplaceSlotEl = wiFindReplaceSlot;
    entriesWorkspace.append(wiFindReplaceSlot, entriesList);
    container.append(entriesWorkspace);
    worldFindReplacePanel.mountInto(wiFindReplaceSlot);

    renderWorldEntriesInto(entriesList, filterBar, selectedWorldBook, {
      preserveScroll: false,
    });
  }

  // ==========================================================================
  // 面板主体重绘、DOM 挂载与对外生命周期方法
  // ==========================================================================

  function computeChatSessionKey(ctx = getContext?.()) {
    const entityKey = readMergedCharProfile(ctx).entityKey || '';
    const rawChatId =
      typeof ctx?.getCurrentChatId === 'function'
        ? String(ctx.getCurrentChatId() ?? '')
        : String(ctx?.chatId ?? '');
    return `${entityKey}::${rawChatId}`;
  }

  function renderBody() {
    if (!bodyEl) return;
    const ctx = getContext?.();
    const curKey = readMergedCharProfile(ctx).entityKey || '';
    const curSessionKey = computeChatSessionKey(ctx);
    if (curKey !== lastEntityKey || curSessionKey !== lastChatSessionKey) {
      lastEntityKey = curKey;
      lastChatSessionKey = curSessionKey;
      renamingCharName = false;
      selectedGreetingIndex = 0;
      greetingSectionOpen = false;
      editingGreeting = false;
      confirmDeleteGreeting = false;
      greetingFindReplaceUndo = null;
      greetingsFindReplacePanel.resetForTargetChange();
      exportMenuOpen = false;
      resetScopedRegexUiState();
      expandedEditorIds.clear();
      const act = readWorldActivation();
      selectedWorldBook = act.defaultBookName || '';
      expandedEntryUid = null;
      confirmDeleteEntryUid = null;
      wiBatchMode = false;
      wiSelectedEntryUids.clear();
      confirmBatchDeleteWiEntries = false;
      confirmBatchDoubleRecAction = '';
    }

    bodyEl.replaceChildren();
    if (activeTab === 'world') {
      renderWorldTab(bodyEl);
    } else {
      renderCharTab(bodyEl);
    }
    lastRenderedRefreshSig = buildDockRefreshSignature(getContext?.());
  }

  function buildDockRefreshSignature(ctx) {
    const doc = globalThis.document;
    const curSessionKey = computeChatSessionKey(ctx);
    const act = readWorldActivation();
    const embedded = inspectEmbeddedCharacterBook(ctx);
    const ws = getWorldStudioState();
    const parts = [
      activeTab,
      curSessionKey,
      charSwitcherOpen ? '1' : '0',
      selectedWorldBook,
      loadedBookName,
      String(worldInfoExternalRev),
      act.primaryCharBook || '',
      act.chatBook || '',
      (act.globalBooks || []).join(','),
      (act.extraCharBooks || []).join(','),
      (act.activeBookNames || []).join(','),
      act.missingPrimaryCharBook || '',
      String((act.worldNames || []).length),
      `${embedded.hasEmbedded ? 1 : 0}:${embedded.bookName || ''}:${embedded.matchesExisting ? 1 : 0}:${embedded.entryCount || 0}`,
      `${ws.entrySortMode || ''}:${(ws.favoriteBooks || []).join(',')}`,
    ];
    if (activeTab === 'char') {
      const profile = readMergedCharProfile(ctx);
      if (!profile.active || charSwitcherOpen) {
        const chars = Array.isArray(ctx?.characters) ? ctx.characters : [];
        const groups = Array.isArray(ctx?.groups) ? ctx.groups : [];
        parts.push(
          `dir:${chars.length}:${groups.length}:${chars.map(c => `${c?.avatar || ''}|${c?.name || ''}`).join(';')}:${groups.map(g => `${g?.id || ''}|${g?.name || ''}`).join(';')}`,
        );
      } else {
        const s = store?.get?.() || {};
        const curTheme = getHostThemeState({ getContext, doc })?.activeTheme || '';
        const boundTheme = getAppearanceBindingForEntity(s.appearanceStudio, ctx)?.theme || '';
        const curPreset = getHostPresetState({ getContext, doc })?.activePreset || '';
        const boundPreset = getBoundPresetForEntity(s.presetStudio, ctx) || '';
        parts.push(
          `char:${profile.kind}:${profile.avatar || profile.groupId || ''}:${profile.name || ''}:${profile.primaryWorld || ''}:${profile.fav ? 1 : 0}:${(profile.tags || []).join(',')}:${String(profile.description || '').length}:${String(profile.first_mes || '').length}:${(profile.alternate_greetings || []).length}:${curTheme}:${boundTheme}:${curPreset}:${boundPreset}`,
        );
      }
    }
    return parts.join('\u001f');
  }

  function renderBodyPreservingScroll() {
    if (!bodyEl) return;
    const prevTop = bodyEl.scrollTop;
    const prevDirTop = bodyEl.querySelector?.('.stm-cw-dir-list')?.scrollTop || 0;
    const prevTextareas = Array.from(bodyEl.querySelectorAll?.('textarea') || []).map(ta => ({
      cls: ta.className || '',
      scrollTop: ta.scrollTop || 0,
    }));
    renderBody();
    const restore = () => {
      if (!isOpen || !bodyEl || pointerInsideDown) return;
      if (prevTop > 0) bodyEl.scrollTop = prevTop;
      if (prevDirTop > 0) {
        const nextDir = bodyEl.querySelector?.('.stm-cw-dir-list');
        if (nextDir) nextDir.scrollTop = prevDirTop;
      }
      if (prevTextareas.length > 0) {
        const nextTas = Array.from(bodyEl.querySelectorAll?.('textarea') || []);
        for (let i = 0; i < Math.min(prevTextareas.length, nextTas.length); i += 1) {
          if (prevTextareas[i].scrollTop > 0 && nextTas[i].className === prevTextareas[i].cls) {
            nextTas[i].scrollTop = prevTextareas[i].scrollTop;
          }
        }
      }
    };
    restore();
    const req = globalThis.requestAnimationFrame;
    if (typeof req === 'function') {
      req(restore);
    }
  }

  function ensureDom() {
    const doc = globalThis.document;
    if (!doc) return null;
    if (dockEl?.isConnected) return dockEl;

    dockEl = doc.getElementById('stm-char-world-dock') || el('aside', 'stm-char-world-dock');
    dockEl.id = 'stm-char-world-dock';
    dockEl.className = 'stm-char-world-dock';
    dockEl.setAttribute('role', 'dialog');
    dockEl.setAttribute('aria-label', '角色档案与世界书一体页');
    dockEl.hidden = true;
    dockEl.replaceChildren();

    const stopBubble = evt => evt.stopPropagation();
    dockEl.addEventListener('mousedown', stopBubble);
    dockEl.addEventListener('touchstart', stopBubble, { passive: true });

    headerEl = el('div', 'stm-cw-header');
    bodyEl = el('div', 'stm-dock-body stm-cw-dock-body');
    bodyEl.addEventListener(
      'scroll',
      () => {
        lastBodyScrollAt = Date.now();
      },
      { capture: true, passive: true },
    );
    dockEl.append(headerEl, bodyEl);
    desktopLayout.mountInto(dockEl);
    doc.body.append(dockEl);

    if (cleanups.length === 0) {
      const onDocPointerDown = evt => {
        if (!isOpen || !dockEl) return;
        const target = evt.target;
        const elTarget =
          target && typeof target.closest === 'function' ? target : target?.parentElement;
        if (elTarget && dockEl.contains(elTarget)) {
          pointerInsideDown = true;
          return;
        }
        if (Date.now() - lastOpenedAt < 120) return;
        if (!elTarget || typeof elTarget.closest !== 'function') return;
        if (
          elTarget.closest(
            '.stm-topbar-identity, .stm-topbar-world-btn, .stm-topbar-right-world-btn, #rightNavHolder > .drawer-toggle, #WI-SP-button > .drawer-toggle',
          ) ||
          elTarget.closest('.stm-portrait-lightbox, .stm-fs-editor-overlay') ||
          isExternalFloatingOverlayTarget(elTarget, dockEl) ||
          desktopLayout.shouldIgnoreOutsidePointerDown(elTarget)
        ) {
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
            if (isOpen && !pointerInsideDown) refresh();
          }, 0);
        }
      };

      const onDocKeyDown = evt => {
        if (evt.key !== 'Escape') return;
        if (doc.getElementById?.('stm-fs-editor-overlay')) {
          return;
        }
        if (lightboxEl) {
          evt.stopPropagation();
          closePortraitLightbox();
          return;
        }
        if (!isOpen) return;
        if (desktopLayout.shouldIgnoreEscapeKey(doc.activeElement)) return;
        if (renamingCharName || charSwitcherOpen || creatingBookOpen || reimportBookOpen || libraryOpen) {
          evt.stopPropagation();
          renamingCharName = false;
          charSwitcherOpen = false;
          creatingBookOpen = false;
          reimportBookOpen = false;
          libraryOpen = false;
          libraryBatchMode = false;
          librarySelectedBooks.clear();
          confirmDeleteBookName = '';
          confirmBatchDeleteBooks = false;
          renderBodyPreservingScroll();
          return;
        }
        evt.stopPropagation();
        close();
      };

      const onEntryLibraryChanged = () => {
        const counts = getEntryLibraryCounts(store);
        if (worldEntryLibBadgeEl) {
          worldEntryLibBadgeEl.textContent = `条目库 (${counts.total})`;
        }
        if (isOpen && activeTab === 'world' && entryLibraryOpen && worldEntryLibHostEl?.isConnected) {
          worldEntryLibraryPanel?.renderInto(worldEntryLibHostEl);
        }
      };
      doc.addEventListener(ENTRY_LIBRARY_CHANGED_EVENT, onEntryLibraryChanged);
      doc.addEventListener('pointerdown', onDocPointerDown, true);
      doc.addEventListener('pointerup', onDocPointerUp, true);
      doc.addEventListener('pointercancel', onDocPointerUp, true);
      doc.addEventListener('keydown', onDocKeyDown, true);
      globalThis.addEventListener?.('resize', scheduleSheldBounds, { passive: true });
      cleanups.push(
        () => doc.removeEventListener(ENTRY_LIBRARY_CHANGED_EVENT, onEntryLibraryChanged),
        () => doc.removeEventListener('pointerdown', onDocPointerDown, true),
        () => doc.removeEventListener('pointerup', onDocPointerUp, true),
        () => doc.removeEventListener('pointercancel', onDocPointerUp, true),
        () => doc.removeEventListener('keydown', onDocKeyDown, true),
        () => globalThis.removeEventListener?.('resize', scheduleSheldBounds),
      );
    }

    return dockEl;
  }

  function selectBookInNativeWorldEditor(bookName) {
    const clean = typeof bookName === 'string' ? bookName.trim() : '';
    if (!clean) return false;
    const doc = globalThis.document;
    const selectEl = doc?.getElementById?.('world_editor_select');
    if (!selectEl) return false;

    const options = Array.from(selectEl.options || []);
    let targetOption = options.find(opt => String(opt.textContent || '').trim() === clean);
    if (!targetOption) {
      const ctx = getContext?.();
      const idx = Array.isArray(ctx?.worldNames) ? ctx.worldNames.indexOf(clean) : -1;
      if (idx >= 0) {
        targetOption = options.find(opt => String(opt.value) === String(idx));
      }
    }
    if (!targetOption) return false;

    const nextVal = String(targetOption.value);
    const jq = globalThis.jQuery || globalThis.$;
    if (typeof jq === 'function') {
      try {
        jq(selectEl).val(nextVal).trigger('change');
        return true;
      } catch {
        // fall back to native DOM dispatch
      }
    }
    selectEl.value = nextVal;
    if (typeof globalThis.Event === 'function') {
      selectEl.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
    }
    return true;
  }

  function fallbackOpenNativeDrawer(requestedTab = 'char', toggleIfOpen = true, options = {}) {
    const drawerId = requestedTab === 'world' ? 'WI-SP-button' : 'rightNavHolder';
    openNativeDrawer(drawerId, { toggleIfOpen, getContext });
    const targetBook =
      requestedTab === 'world' && typeof options?.bookName === 'string'
        ? options.bookName.trim()
        : '';
    if (targetBook && !selectBookInNativeWorldEditor(targetBook)) {
      globalThis.setTimeout?.(() => {
        selectBookInNativeWorldEditor(targetBook);
      }, 120);
    }
  }

  const lastClosedTabScroll = {
    char: { key: '', top: 0 },
    world: { key: '', top: 0 },
  };
  let openScrollRestoreSeq = 0;

  function scheduleRestoreOpenScroll(tab, expectedKey, targetTop) {
    const cleanTop = Math.max(0, Math.round(Number(targetTop) || 0));
    if (!bodyEl || cleanTop <= 0) return;
    const seq = ++openScrollRestoreSeq;
    const applyScroll = () => {
      if (!isOpen || !bodyEl || pointerInsideDown || seq !== openScrollRestoreSeq) return;
      if (activeTab !== tab) return;
      const curKey =
        tab === 'world' ? selectedWorldBook || '' : computeChatSessionKey(getContext?.()) || '';
      if (curKey !== expectedKey) return;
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

  function open(initialTab = null, options = {}) {
    const normalizedTab =
      initialTab === 'world' ? 'world' : initialTab === 'char' ? 'char' : null;
    const targetTab =
      normalizedTab || (!hasActiveChatSelection(getContext?.()) ? 'world' : activeTab || 'char');
    const requestedBook =
      typeof options?.bookName === 'string' ? options.bookName.trim() : '';

    if (!isTabTakeoverEnabled(targetTab)) {
      fallbackOpenNativeDrawer(targetTab, false, { bookName: requestedBook });
      return;
    }

    onBeforeOpen?.();
    closeAllNativeDrawers();
    ensureDom();

    activeTab = targetTab;

    isOpen = true;
    lastOpenedAt = Date.now();
    confirmDeleteGreeting = false;
    confirmDeleteEntryUid = null;

    if (!charAutoSaver.hasPending() && !worldAutoSaver.hasPending()) {
      saveBadgeState = { tone: 'idle', text: '自动保存' };
    }

    const activation = readWorldActivation();
    if (requestedBook) {
      selectedWorldBook = requestedBook;
      expandedEntryUid = null;
      wiEntryOpenSnapshot = null;
    } else if (
      selectedWorldBook &&
      activation.worldNames.length > 0 &&
      !activation.worldNames.includes(selectedWorldBook)
    ) {
      selectedWorldBook = '';
    }
    if (!selectedWorldBook && activation.defaultBookName) {
      selectedWorldBook = activation.defaultBookName;
    }

    // 异步预热官方模块，并在启用 lazyLoadCharacters 时无感补齐活跃角色完整设定；
    // 若检测到新导入角色卡的主书未出现在滞后的内存 `world_names` 中，自动静默刷新一次酒馆世界书名录。
    const shouldForceFreshWorld = !worldAutoSaver.hasPending() && !worldAutoSaver.isSaving();
    const curCtx = getContext?.();
    const activeCharMaybeShallow = Boolean(curCtx?.characters?.[curCtx?.characterId]?.shallow);
    void Promise.all([
      primeHostWorldInfoModule(),
      primeHostOpenAiModule(),
      activeCharMaybeShallow ? ensureCharacterUnshallowed({ getContext }) : Promise.resolve(null),
    ]).then(async ([, , unshallowed]) => {
      if (!isOpen) return;
      let refreshed = readWorldActivation();
      const needsListRefresh =
        Boolean(refreshed.missingPrimaryCharBook) ||
        refreshed.worldNames.length === 0 ||
        (!refreshed.defaultBookName && inspectEmbeddedCharacterBook(getContext?.()).hasEmbedded);
      if (needsListRefresh) {
        const listUpdated = await refreshHostWorldInfoList({ getContext });
        if (!isOpen) return;
        if (listUpdated) {
          refreshed = readWorldActivation();
        }
      }

      renderHeader();
      if (unshallowed && activeTab === 'char') {
        renderBodyPreservingScroll();
      }
      if (activeTab === 'world') {
        if (
          selectedWorldBook &&
          refreshed.worldNames.length > 0 &&
          !refreshed.worldNames.includes(selectedWorldBook)
        ) {
          selectedWorldBook = '';
        }
        if (!selectedWorldBook && refreshed.defaultBookName) {
          selectedWorldBook = refreshed.defaultBookName;
        }
        if (!selectedWorldBook && refreshed.missingPrimaryCharBook) {
          const probeName =
            sanitizeHostWorldBookName(refreshed.missingPrimaryCharBook) ||
            refreshed.missingPrimaryCharBook;
          const probed = await loadHostWorldBook(probeName, { getContext }).catch(() => null);
          if (!isOpen) return;
          if (probed && typeof probed === 'object' && Object.keys(probed.entries || {}).length > 0) {
            selectedWorldBook = probeName;
            loadedBookName = probeName;
            loadedBookData = probed;
            loadingBookName = '';
            renderHeader();
            renderBodyPreservingScroll();
            return;
          }
        }
        if (selectedWorldBook) {
          void ensureWorldBookLoaded(selectedWorldBook, {
            forceReload: shouldForceFreshWorld,
            silentLoading: true,
          });
        } else {
          renderBodyPreservingScroll();
        }
      }
    });

    if (dockEl) {
      dockEl.hidden = false;
    }
    syncBoundsToSheldNow();
    renderHeader();
    renderBody();
    if (!requestedBook && bodyEl) {
      const curKey =
        activeTab === 'world'
          ? selectedWorldBook || ''
          : computeChatSessionKey(getContext?.()) || '';
      const saved = lastClosedTabScroll[activeTab];
      if (saved && saved.top > 0 && saved.key === curKey) {
        scheduleRestoreOpenScroll(activeTab, curKey, saved.top);
      } else {
        openScrollRestoreSeq += 1;
        bodyEl.scrollTop = 0;
      }
    } else if (bodyEl) {
      openScrollRestoreSeq += 1;
      bodyEl.scrollTop = 0;
    }
    if (activeTab === 'world' && selectedWorldBook) {
      void ensureWorldBookLoaded(selectedWorldBook, {
        forceReload: shouldForceFreshWorld,
        silentLoading: true,
      });
    }
    onOpenStateChange?.(true);
  }

  function close() {
    closePortraitLightbox();
    if (!isOpen) return;
    if (bodyEl) {
      const savedTop = Math.max(0, Math.round(Number(bodyEl.scrollTop) || 0));
      if (activeTab === 'world') {
        lastClosedTabScroll.world = { key: selectedWorldBook || '', top: savedTop };
      } else if (activeTab === 'char') {
        lastClosedTabScroll.char = {
          key: computeChatSessionKey(getContext?.()) || '',
          top: savedTop,
        };
      }
    }
    openScrollRestoreSeq += 1;
    void flushAllPendingSaves();
    isOpen = false;
    renamingCharName = false;
    tagEditorOpen = false;
    tagDraft = '';
    charSwitcherOpen = false;
    homeDirQuery = '';
    homeDirScrollTop = 0;
    creatingBookOpen = false;
    reimportBookOpen = false;
    snapshotPanelOpen = false;
    wiTokenSortDesc = false;
    renamingSnapshotId = '';
    renameSnapshotDraft = '';
    confirmDeleteSnapshotId = '';
    quickJumpSearchOpen = false;
    quickJumpSearchQuery = '';
    quickJumpExpandedGroups.clear();
    quickJumpGroupsSeeded = false;
    renamingBookTarget = '';
    renameBookDraft = '';
    creatingLibGroupOpen = false;
    renamingLibGroupId = '';
    confirmDeleteLibGroupId = '';
    newWiGroupParentId = '';
    wiBatchNewGroupParentId = '';
    creatingWiSubgroupParentId = '';
    newWiSubgroupDraft = '';
    wiCurrentPage = 1;
    wiGroupPages.clear();
    pickingBooksForGroupId = '';
    assigningBookGroupName = '';
    confirmDeleteCharOpen = false;
    deleteCharWithChats = false;
    deleteCharWithWorld = false;
    libraryOpen = false;
    libraryBatchMode = false;
    librarySelectedBooks.clear();
    confirmDeleteBookName = '';
    confirmDeleteOutsideBook = '';
    confirmBatchDeleteBooks = false;
    confirmDeleteGreeting = false;
    exportMenuOpen = false;
    exportIncludePersona = false;
    coverStudioOpen = false;
    replaceCardPanelOpen = false;
    resetScopedRegexUiState();
    confirmDeleteEntryUid = null;
    cancelWiEntryDrag();
    pointerInsideDown = false;
    pendingRefreshAfterPointerUp = false;
    homeDirVisibleLimit = HOME_DIR_CHUNK_STEP;
    lastRenderedRefreshSig = '';
    if (deferredRefreshTimer) {
      globalThis.clearTimeout(deferredRefreshTimer);
      deferredRefreshTimer = 0;
    }
    if (dockEl) {
      dockEl.hidden = true;
    }
    worldEntryLibBadgeEl = null;
    worldEntryLibHostEl = null;
    bodyEl?.replaceChildren?.();
    onOpenStateChange?.(false);
  }

  /**
   * 响应宿主 `CHAT_CHANGED`：
   * 1. 先安全 flush 旧角色与旧世界书锁定的未存修改（绝不串写到新角色）；
   * 2. 若返回了无活跃对话的书架首页，干净关闭面板；
   * 3. 若面板正处于打开状态且切换到了新角色/新聊天分支，平滑刷新为新角色档案与生效世界书。
   */
  async function handleChatChanged() {
    if (scopedRegexReloading) {
      return;
    }
    closePortraitLightbox();
    renamingCharName = false;
    tagEditorOpen = false;
    tagDraft = '';
    charSwitcherOpen = false;
    homeDirQuery = '';
    homeDirScrollTop = 0;
    creatingBookOpen = false;
    reimportBookOpen = false;
    snapshotPanelOpen = false;
    wiTokenSortDesc = false;
    renamingSnapshotId = '';
    renameSnapshotDraft = '';
    confirmDeleteSnapshotId = '';
    quickJumpSearchOpen = false;
    quickJumpSearchQuery = '';
    quickJumpExpandedGroups.clear();
    quickJumpGroupsSeeded = false;
    renamingBookTarget = '';
    renameBookDraft = '';
    creatingLibGroupOpen = false;
    renamingLibGroupId = '';
    confirmDeleteLibGroupId = '';
    newWiGroupParentId = '';
    wiBatchNewGroupParentId = '';
    creatingWiSubgroupParentId = '';
    newWiSubgroupDraft = '';
    wiCurrentPage = 1;
    wiGroupPages.clear();
    pickingBooksForGroupId = '';
    assigningBookGroupName = '';
    confirmDeleteCharOpen = false;
    deleteCharWithChats = false;
    deleteCharWithWorld = false;
    libraryOpen = false;
    libraryBatchMode = false;
    librarySelectedBooks.clear();
    confirmDeleteBookName = '';
    confirmDeleteOutsideBook = '';
    confirmBatchDeleteBooks = false;
    confirmDeleteGreeting = false;
    exportMenuOpen = false;
    exportIncludePersona = false;
    importingEmbeddedPersona = false;
    coverStudioOpen = false;
    replaceCardPanelOpen = false;
    resetScopedRegexUiState();
    confirmDeleteEntryUid = null;

    await flushAllPendingSaves();
    selectedWorldBook = '';
    loadedBookName = '';
    loadedBookData = null;
    loadingBookName = '';
    expandedEntryUid = null;
    wiEditUndoStack = [];
    wiEntryOpenSnapshot = null;

    const ctx = getContext?.();
    if (!hasActiveChatSelection(ctx)) {
      if (isOpen) {
        close();
      }
      return;
    }

    if (!isOpen) return;

    if (ctx?.characters?.[ctx?.characterId]?.shallow) {
      await ensureCharacterUnshallowed({ getContext });
    }

    let act = readWorldActivation();
    if (act.missingPrimaryCharBook || act.worldNames.length === 0) {
      const updated = await refreshHostWorldInfoList({ getContext });
      if (updated) {
        act = readWorldActivation();
      }
    }
    selectedWorldBook = act.defaultBookName || '';
    expandedEntryUid = null;
    renderHeader();
    renderBody();
    if (activeTab === 'world' && selectedWorldBook) {
      await ensureWorldBookLoaded(selectedWorldBook, { forceReload: true });
    }
  }

  function toggle(initialTab = null) {
    const normalizedTab =
      initialTab === 'world' ? 'world' : initialTab === 'char' ? 'char' : null;
    const targetTab = normalizedTab || (isOpen ? activeTab : hasActiveChatSelection(getContext?.()) ? 'char' : 'world');

    if (!isTabTakeoverEnabled(targetTab)) {
      if (isOpen) close();
      fallbackOpenNativeDrawer(targetTab, true);
      return;
    }

    if (isOpen) {
      if (normalizedTab && normalizedTab !== activeTab) {
        void flushAllPendingSaves().then(() => {
          if (normalizedTab === 'world') {
            charSwitcherOpen = false;
          }
          activeTab = normalizedTab;
          renderHeader();
          renderBody();
          if (activeTab === 'world' && selectedWorldBook) {
            void ensureWorldBookLoaded(selectedWorldBook, {
              forceReload: true,
              silentLoading: true,
            });
          }
        });
        return;
      }
      close();
    } else {
      open(targetTab);
    }
  }

  function refresh({ force = false } = {}) {
    if (!isTakeoverEnabled() || (isOpen && !isTabTakeoverEnabled(activeTab))) {
      close();
      return;
    }
    if (!isOpen) return;
    syncBoundsToSheldNow();

    const doc = globalThis.document;
    const activeEl = doc?.activeElement;
    const ctx = getContext?.();
    const curSessionKey = computeChatSessionKey(ctx);
    const isTypingInside =
      activeEl &&
      dockEl?.contains(activeEl) &&
      (activeEl.tagName === 'INPUT' ||
        activeEl.tagName === 'TEXTAREA' ||
        activeEl.tagName === 'SELECT');

    // 防打断保护：若用户正在输入框内编辑，或自动保存挂起/落盘中，且当前聊天会话未切换，则仅刷新顶栏状态徽章，绝不销毁重建表单吞焦点！
    if (
      (internalBusy ||
        charAutoSaver.hasPending() ||
        charAutoSaver.isSaving() ||
        worldAutoSaver.hasPending() ||
        worldAutoSaver.isSaving() ||
        isTypingInside) &&
      curSessionKey === lastChatSessionKey
    ) {
      renderHeader();
      return;
    }

    // 状态签名未变时零 DOM 重建：彻底杜绝「活跃时长统计 / 聊天统计」等后台定时触发 SETTINGS_UPDATED 导致主页角色名录回弹与世界书正文阅读突然回顶！
    const nextSig = buildDockRefreshSignature(ctx);
    if (!force && nextSig === lastRenderedRefreshSig) {
      return;
    }

    if (pointerInsideDown) {
      pendingRefreshAfterPointerUp = true;
      return;
    }

    // 手指正在滚动面板列表或长文本正文时延后重绘，避免打断滑动手势
    if (!force && Date.now() - lastBodyScrollAt < 480) {
      if (!deferredRefreshTimer) {
        deferredRefreshTimer = globalThis.setTimeout(() => {
          deferredRefreshTimer = 0;
          refresh();
        }, 500);
      }
      return;
    }

    renderHeader();
    renderBodyPreservingScroll();
  }

  function destroy() {
    cancelWiEntryDrag();
    clearSwipeSyncTimers();
    if (deferredRefreshTimer) {
      globalThis.clearTimeout(deferredRefreshTimer);
      deferredRefreshTimer = 0;
    }
    closePortraitLightbox();
    if (charAutoSaver.hasPending() || worldAutoSaver.hasPending()) {
      void flushAllPendingSaves();
    } else {
      charAutoSaver.cancel();
      worldAutoSaver.cancel();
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
    dockEl?.remove();
    dockEl = null;
    headerEl = null;
    bodyEl = null;
  }

  return {
    isOpen: () => isOpen,
    getDesktopLayout: () => desktopLayout.getLayout(),
    isLightboxOpen: () => Boolean(lightboxEl?.isConnected || globalThis.document?.getElementById?.('stm-portrait-lightbox')),
    closeLightbox: closePortraitLightbox,
    getActiveTab: () => activeTab,
    open,
    close,
    toggle,
    refresh,
    handleChatChanged,
    handleWorldInfoUpdated,
    handleExternalSwipeSync,
    flushPendingSave: flushAllPendingSaves,
    destroy,
  };
}
