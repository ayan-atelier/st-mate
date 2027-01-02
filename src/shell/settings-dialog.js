/**
 * SillyTavern 伴侣 (st-mate) · 「设置中心」四页签总控面板
 * 遵循《砚台全系插件 UI 与交互设计规范》：
 * 1. 「体验优化」页签：对话顶栏样式、底栏快捷发图、楼层底部操作与右上角铅笔、首页隐藏输入栏、悬浮快捷栏、轻触全屏与流畅渲染引擎；
 * 2. 「配套组件」页签：按统一「小按钮 + 开关」排版收纳界面整理、角色卡展示首页、人设系统、角色卡库、记忆插件、替笔（AI 扮演 User）、重Roll回看加强与候场小游戏（含内置显隐与 DIY HTML 沙箱口子）；
 * 3. 「原生面板」页签：酒馆原生快捷入口（含《观月札记》与批量管理）+ 预设/API/角色卡/世界书「左点进入原版 · 右控伴侣接管」；
 * 4. 「设置」页签：面板配色、面板字号、扩展批量管理、版本与更新、排障与环境体检、SillyTavern 伴侣总开关；
 * 5. 全套 1.5px 纯色细线 SVG 图标（零彩色 Emoji），100% 跟随当前酒馆 SmartTheme 主题配色。
 */

import { getActiveHostThemeName } from '../core/companion-kit.js?v=1.0.98';
import {
  applyCompanionConfigBackup,
  buildCompanionConfigBackup,
  resetCompanionSettings,
} from '../core/config-backup.js?v=1.1.56';
import {
  BUILTIN_MINI_GAMES,
  CUSTOM_GAME_AI_PROMPT,
  CUSTOM_GAME_URL_LIMIT_NOTICE,
  createCustomGameId,
  deleteCustomGameHtml,
  loadCustomGameHtml,
  sanitizeCustomGameUrl,
  saveCustomGameHtml,
  syncLocalCustomGamesToServer,
} from '../core/custom-games-store.js?v=1.1.48';
import { syncCompanionUiTheme, syncSurfaceOpacityGuard } from '../core/env.js?v=1.1.41';
import { saveExportBlob } from '../core/file-saver.js?v=1.1.40';
import { createIconNode, svgMarkup } from '../core/icons.js?v=1.0.8';
import {
  installWandFallbackEntries,
  removeWandFallbackEntries,
} from './wand-entries.js?v=1.1.54';
import {
  DEFAULT_RP_TOPBAR_RIGHT_ICONS,
  NATIVE_TOPBAR_DRAWER_ITEMS,
  RP_TOPBAR_ICON_ITEMS,
  parseHexColorInput,
} from '../core/schema.js?v=1.1.69';
import {
  MAX_CUSTOM_REPLY_SOUND_BYTES,
  REPLY_SOUND_TONE_OPTIONS,
  deleteCustomReplySoundBlob,
  saveCustomReplySoundBlob,
} from './reply-sound.js?v=1.1.65';
import {
  batchCheckExtensionUpdates,
  batchDeleteExtensions,
  batchSetExtensionsEnabled,
  batchUpdateExtensions,
  discoverThirdPartyExtensions,
  installThirdPartyExtension,
} from '../core/extension-batch-manager.js?v=1.1.70';
import {
  TAVERN_HELPER_SCRIPT_SCOPES,
  batchDeleteTavernHelperScripts,
  batchMoveTavernHelperScriptsToFolder,
  batchToggleTavernHelperScripts,
  collectTavernHelperScriptsForExport,
  importTavernHelperScriptsToScope,
  readTavernHelperScopeScripts,
} from '../core/script-batch-manager.js?v=1.1.70';
import {
  REGEX_BATCH_SCOPES,
  batchAssignGlobalRegexGroup,
  batchDeleteRegexScripts,
  batchToggleRegexScripts,
  collectRegexScriptsForExport,
  importRegexScriptsToScope,
  primeHostRegexEngineModule,
  readRegexScopeScripts,
  setRegexScopeAllowed,
} from '../core/regex-batch-manager.js?v=1.1.70';
import { getContextLimitChatKey, resolveEffectiveContextLimit } from './context-floor-limit.js?v=1.0.79';
import { copyTextSafely, openDiagnosticCopyFallback } from '../core/suite-guard.js?v=1.1.10';
import { createVersionManager } from '../core/version-manager.js?v=1.0.94';
import { discoverOptionsMenuEntries } from './atmosphere.js?v=1.1.55';
import { discoverExtensionPanelEntries, discoverWandEntries } from './extensions-tidy.js?v=1.0.100';
import { closeAllNativeDrawers, openNativeDrawer, toastMessage } from './host-actions.js?v=1.0.8';
import { discoverExternalTopbarDrawers } from './topbar.js?v=1.1.53';

const TABS = Object.freeze([
  { id: 'experience', icon: 'spark', label: '体验优化' },
  { id: 'components', icon: 'grid', label: '配套组件' },
  { id: 'native', icon: 'layers', label: '原生面板' },
  { id: 'settings', icon: 'settings', label: '设置' },
]);

const TOPBAR_GUIDE_ITEMS = Object.freeze([
  ['返回书架大厅', '点顶栏最左「‹」一键退回角色书架首页'],
  ['角色卡与世界书', '点左上角「角色头像 + 名字」展开档案与世界书一体页'],
  ['切换与绑定预设', '点角色名旁的「预设名 ▾」秒切预设或呼叫预设助手'],
  ['API 与模型配置', '点右侧「插头」管理多站子密钥、拉取与收藏模型'],
  ['人设与排版背景', '点右侧「小人」进入人设馆，点「Aa」调字号边距与背景'],
  ['美化主题与扩展', '切至上方「原生与设置」可直达主题、扩展、原版背景与高级格式化（推理自动解析）；也可在下方「伴侣顶栏右侧图标设置」里把「扩展管理」「界面主题」「原版背景」「推理与格式」请上顶栏 1 步打开'],
]);

const UI_THEME_PILL_MODES = Object.freeze([
  { id: 'follow', label: '跟随' },
  { id: 'dark', label: '深色' },
  { id: 'light', label: '浅色' },
  { id: 'custom', label: '自定义' },
]);

const UI_THEME_CUSTOM_RECIPES = Object.freeze([
  { id: 'ink', label: '墨砚', surfaceColor: '#1b1d23', textColor: '#eef0f5', accentColor: '#88a8d8' },
  { id: 'paper', label: '素纸', surfaceColor: '#f7f5f0', textColor: '#23262e', accentColor: '#4a6fa5' },
  { id: 'slate', label: '石青', surfaceColor: '#1c242b', textColor: '#e9eff5', accentColor: '#7ea8c4' },
  { id: 'tea', label: '暮茶', surfaceColor: '#f3ede5', textColor: '#362d27', accentColor: '#986954' },
]);

const UI_THEME_COLOR_SLOTS = Object.freeze([
  { key: 'surfaceColor', label: '面板底色' },
  { key: 'textColor', label: '文字颜色' },
  { key: 'accentColor', label: '强调色' },
]);

const BOOKSHELF_APPEARANCE_DEFAULTS = Object.freeze({
  desktopCols: 0,
  mobileCols: 2,
  coverRatio: '3:4',
  cardRadius: 5,
  toolStyle: 'pill',
  showPin: true,
  showFavorite: true,
  showCrop: false,
  showGallery: false,
  showSaveCount: true,
  showTags: true,
  showBottomBar: true,
  directOpenLatest: false,
});

const BOOKSHELF_MOBILE_COL_OPTS = Object.freeze([
  { value: 2, label: '2 列（默认）' },
  { value: 3, label: '3 列（小图）' },
]);

const BOOKSHELF_DESKTOP_COL_OPTS = Object.freeze([
  { value: 0, label: '自动' },
  { value: 3, label: '3 列' },
  { value: 4, label: '4 列' },
  { value: 5, label: '5 列' },
  { value: 6, label: '6 列' },
]);

const BOOKSHELF_RATIO_OPTS = Object.freeze([
  { value: '3:4', label: '3:4 竖版' },
  { value: '1:1', label: '1:1 方形' },
]);

const BOOKSHELF_RADIUS_OPTS = Object.freeze([
  { value: 0, label: '直角' },
  { value: 5, label: '微圆' },
  { value: 10, label: '柔和' },
  { value: 16, label: '圆润' },
]);

const BOOKSHELF_TOOL_STYLE_OPTS = Object.freeze([
  { value: 'pill', label: '半透圆底' },
  { value: 'bare', label: '极简无底' },
  { value: 'mini', label: '小巧无底' },
]);

const ECHOES_SETTINGS_DEFAULTS = Object.freeze({
  enabled: true,
  enableHistoricalSwipes: true,
  directRerollOnRightArrow: false,
  skipHiddenOnNativeSwipe: true,
  rescueOnRegenerate: true,
  autoRetryEnabled: false,
  autoRetryOnEmpty: true,
  autoRetryMinChars: 12,
  autoRetryOnTruncated: true,
  autoRetryMustContain: '',
  autoRetryMaxAttempts: 2,
  autoRetryHideFailed: true,
  autoRetryDelayMs: 1200,
});

const ECHOES_RETRY_ATTEMPT_OPTS = Object.freeze([
  { value: 1, label: '1 次' },
  { value: 2, label: '2 次' },
  { value: 3, label: '3 次' },
  { value: 5, label: '5 次' },
]);

const ECHOES_MIN_CHAR_OPTS = Object.freeze([
  { value: 0, label: '仅纯空回' },
  { value: 12, label: '12 字' },
  { value: 30, label: '30 字' },
  { value: 80, label: '80 字' },
]);

// 按原版酒馆顶栏从左到右真实顺序排列五大可接管核心面板（预设 -> API -> 世界书 -> 人设 -> 角色卡）
const CORE_TAKEOVER_ROWS = Object.freeze([
  {
    key: 'presets',
    moduleKey: 'presets',
    drawerId: 'ai-config-button',
    icon: 'sliders',
    title: '预设',
    desc: '开启时点顶栏预设打开「伴侣预设馆」（支持角色专属绑定自动秒切、条目库混缝与 AI 预设助手）；点左侧「进入原版」可随时调阅原生面板，关闭右侧开关则常驻回退原版。',
  },
  {
    key: 'api',
    moduleKey: 'api',
    drawerId: 'sys-settings-button',
    icon: 'plug',
    title: 'API',
    desc: '开启时点顶栏插头打开「多站子 API 工作台」（加密保存多组反代站与常用模型收藏秒切）；点左侧「进入原版」直达原生插头抽屉，关闭右侧开关则常驻使用原版。',
  },
  {
    key: 'worldBook',
    moduleKey: 'worldBook',
    drawerId: 'WI-SP-button',
    icon: 'globe',
    title: '世界书',
    desc: '开启时使用伴侣「世界书」面板（四源防假生效自检、蓝绿灯一指秒切、条目库混缝、批量清理与重导卡内书）；点左侧「进入原版」直达酒馆原生世界书配置高级递归或向量参数，关闭右侧开关则常驻使用原版。',
  },
  {
    key: 'persona',
    moduleKey: 'persona',
    registryId: 'yantai-persona-studio',
    drawerId: 'persona-management-button',
    icon: 'user',
    title: '人设',
    isCompanionPlugin: true,
    desc: '开启时由「人设系统」接管人设面板（高清人设画册、角色专属人设绑定、一键同步全楼用户名称与 AI 人设搭档）；点左侧「进入原版」可临时调阅酒馆原版人设抽屉，关闭右侧开关则常驻使用原版。',
  },
  {
    key: 'charCard',
    moduleKey: 'charCard',
    drawerId: 'rightNavHolder',
    icon: 'idcard',
    title: '角色卡',
    desc: '开启时点顶栏角色头像打开「伴侣角色档案」（支持 3:4 立绘预览、第 1 楼一键换开场白与导出角色卡）；点左侧「进入原版」直达原生角色与群聊抽屉，关闭右侧开关则常驻使用原版。',
  },
]);

export function createSettingsDialog({
  getContext,
  store,
  moduleBridge,
  suiteCoordinator = null,
  versionManager = null,
  stmVersion = '0.9.52',
  onToggleShell,
  onForcePruneTurbo = null,
  onOpenWelcomeGuide = null,
  onBeforeVersionChange = null,
  onOpenPersonaStudio,
  onOpenReaderDock = null,
  onOpenCharLibrary = null,
  onOpenChatArchive = null,
  onOpenThemeStudio = null,
  onOpenGamesFloat = null,
  onCloseGamesFloat = null,
  onOpenMusicFloat = null,
  onPauseMusic = null,
  onPreviewReplySound = null,
  onStopReplySound = null,
  onOpenContextLimit = null,
  onOpenStateChange,
  onAfterOpenNativeDrawer,
  onConfigImported = null,
}) {
  let dialogEl = null;
  let tabBarEl = null;
  let bodyEl = null;
  let statusBadgeEl = null;
  let activeTab = 'experience';
  let activeSubView = ''; // '' | 'experience_details' | 'tidy' | 'bookshelf' | 'echoes' | 'games' | 'version' | 'extensions'
  let gamesAddFormOpen = false;
  let gamesDraftName = '';
  let gamesDraftHtml = '';
  let gamesUrlFormOpen = false;
  let gamesDraftUrlName = '';
  let gamesDraftUrl = '';
  let tidyListTab = ''; // '' -> 自动优先 'options'（检测到三横菜单时），否则回退 'wand'
  let lastRenderViewKey = '';
  let expandedHelpKey = '';
  let nativeBarFoldOpen = false;
  let rpBarFoldOpen = false;
  let floatStepFoldOpen = false;
  let floorActionsFoldOpen = false;
  let replySoundFoldOpen = false;
  let turboFoldOpen = false;
  let themePickerOpen = false;
  let applyingThemeBusy = false;
  let confirmRemoveMoonNote = false;
  let resetConfirmOpen = false;
  let internalUpdating = false;
  let ownedVersionManager = null;
  const versionUi = {
    checked: null,
    notice: '',
    error: '',
    pendingTarget: null,
    appliedInfo: null,
  };
  let batchMgrTab = 'extensions'; // 'extensions' | 'regex' | 'scripts'
  const extMgrUi = {
    loaded: false,
    loading: false,
    busyAction: '', // '' | 'checking' | 'updating' | 'toggling' | 'deleting' | 'installing'
    abortController: null,
    items: [],
    selected: new Set(),
    query: '',
    filter: 'all', // 'all' | 'enabled' | 'disabled' | 'outdated'
    notice: '',
    error: '',
    confirmDelete: false,
    installOpen: false,
    installUrl: '',
    installBranch: '',
    installGlobal: false,
    reloadNeeded: false,
  };
  const scriptMgrUi = {
    scope: 'global', // 'global' | 'preset' | 'character'
    query: '',
    filter: 'all', // 'all' | 'enabled' | 'disabled'
    folderFilter: 'all', // 'all' | '__root__' | folderId
    selected: new Set(),
    confirmDelete: false,
    moveBoxOpen: false,
    moveTarget: '__new__',
    newFolderName: '',
    notice: '',
    error: '',
  };
  const regexMgrUi = {
    scope: 'global', // 'global' | 'preset' | 'scoped'
    query: '',
    filter: 'all', // 'all' | 'enabled' | 'disabled'
    groupFilter: 'all', // 'all' | '__ungroup__' | groupId
    selected: new Set(),
    confirmDelete: false,
    groupBoxOpen: false,
    groupTarget: '__new__',
    newGroupName: '',
    busy: false,
    notice: '',
    error: '',
  };

  function getVersionManager() {
    if (versionManager) return versionManager;
    if (!ownedVersionManager) {
      ownedVersionManager = createVersionManager({
        getContext,
        store,
        currentVersion: stmVersion,
        beforeChange: async () => {
          await onBeforeVersionChange?.();
        },
      });
    }
    return ownedVersionManager;
  }

  function el(tag, className = '', text = '') {
    const node = globalThis.document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function updateStoreFromDialog(patch, { reRender = true } = {}) {
    internalUpdating = true;
    try {
      store.update(patch);
    } finally {
      internalUpdating = false;
    }
    if (reRender) {
      render();
    }
  }

  function isDialogOpen() {
    return Boolean(dialogEl && (dialogEl.open || dialogEl.hasAttribute?.('open')));
  }

  function close() {
    const wasOpen = isDialogOpen();
    activeSubView = '';
    resetConfirmOpen = false;
    if (dialogEl?.open) {
      dialogEl.close();
    } else if (dialogEl) {
      dialogEl.removeAttribute('open');
    }
    bodyEl?.replaceChildren?.();
    if (wasOpen) {
      onOpenStateChange?.(false);
    }
  }

  function ensureDialog() {
    const doc = globalThis.document;
    if (!doc) return null;
    if (dialogEl?.isConnected) return dialogEl;

    dialogEl = doc.getElementById('stm-settings-dialog') || el('dialog', 'stm-dialog');
    dialogEl.id = 'stm-settings-dialog';
    dialogEl.replaceChildren();

    const header = el('header', 'stm-dialog-header');
    const titleWrap = el('div', 'stm-dialog-title-wrap');
    const title = el('h2', 'stm-dialog-title', 'SillyTavern 伴侣');
    const badge = el('span', 'stm-dialog-badge', `v${stmVersion}`);
    statusBadgeEl = el('span', 'stm-chip stm-dialog-paused-chip', '原生模式中');
    statusBadgeEl.hidden = true;
    titleWrap.append(title, badge, statusBadgeEl);

    const headerRight = el('div', 'stm-dialog-header-actions');
    if (typeof onOpenWelcomeGuide === 'function') {
      const guideBtn = el('button', 'stm-pill-btn stm-dialog-guide-btn', '上手导览');
      guideBtn.type = 'button';
      guideBtn.title = '查看 SillyTavern 伴侣快速上手导览';
      guideBtn.addEventListener('click', () => {
        close();
        onOpenWelcomeGuide();
      });
      headerRight.append(guideBtn);
    }
    const closeBtn = el('button', 'stm-dialog-close', '×');
    closeBtn.type = 'button';
    closeBtn.title = '关闭';
    closeBtn.setAttribute('aria-label', '关闭设置窗口');
    closeBtn.addEventListener('click', close);

    headerRight.append(closeBtn);
    header.append(titleWrap, headerRight);

    tabBarEl = el('nav', 'stm-tabs is-four-tabs');
    tabBarEl.setAttribute('role', 'tablist');
    dialogEl._tabButtons = new Map();

    for (const tab of TABS) {
      const btn = el('button', 'stm-tab-btn');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.append(createIconNode(doc, tab.icon, 'stm-tab-icon'), el('span', '', tab.label));
      btn.addEventListener('click', () => {
        if (activeTab === tab.id && !activeSubView) return;
        activeTab = tab.id;
        activeSubView = '';
        expandedHelpKey = '';
        resetConfirmOpen = false;
        render();
      });
      dialogEl._tabButtons.set(tab.id, btn);
      tabBarEl.append(btn);
    }

    bodyEl = el('div', 'stm-dialog-body');
    dialogEl.append(header, tabBarEl, bodyEl);
    dialogEl.addEventListener('click', event => {
      if (event.target === dialogEl) close();
    });

    doc.body.append(dialogEl);
    return dialogEl;
  }

  function makeHelpTriggerButton(helpKey, title) {
    const doc = globalThis.document;
    const isOpen = expandedHelpKey === helpKey;
    const btn = el('button', `stm-help-btn${isOpen ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.title = isOpen ? '收起说明' : `查看「${title}」说明`;
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-expanded', String(isOpen));
    btn.append(createIconNode(doc, 'help', 'stm-help-svg'));
    btn.addEventListener('click', evt => {
      evt.preventDefault();
      evt.stopPropagation();
      expandedHelpKey = expandedHelpKey === helpKey ? '' : helpKey;
      render();
    });
    return btn;
  }

  function makeInlineActionBtn(label, onClick, extraClass = '') {
    const btn = el('button', `stm-row-inline-btn${extraClass ? ` ${extraClass}` : ''}`, label);
    btn.type = 'button';
    btn.addEventListener('click', evt => {
      evt.preventDefault();
      evt.stopPropagation();
      onClick(evt);
    });
    return btn;
  }

  function makeSwitchRow({
    helpKey,
    icon = '',
    title,
    desc = '',
    badgeText = '',
    actionLabel = '',
    onAction = null,
    checked,
    onChange,
  }) {
    const doc = globalThis.document;
    const isHelpOpen = Boolean(desc && expandedHelpKey === helpKey);
    const card = el('div', `stm-switch-card is-compact${isHelpOpen ? ' is-help-open' : ''}`);

    const bar = el('div', 'stm-switch-bar');
    const head = el('div', 'stm-switch-head');
    if (icon) {
      head.append(createIconNode(doc, icon, 'stm-row-icon'));
    }
    head.append(el('strong', 'stm-switch-title', title));
    if (desc) {
      head.append(makeHelpTriggerButton(helpKey, title));
    }
    if (actionLabel && typeof onAction === 'function') {
      head.append(makeInlineActionBtn(actionLabel, onAction));
    }
    if (badgeText) {
      head.append(el('span', 'stm-chip', badgeText));
    }

    const toggleLabel = el('label', 'stm-switch-toggle-wrap');
    const input = el('input', 'stm-switch-input');
    input.type = 'checkbox';
    input.checked = Boolean(checked);
    input.addEventListener('change', () => onChange(input.checked));
    const slider = el('span', 'stm-switch-track');
    toggleLabel.append(input, slider);

    // 点击标题空白区（非 ? 与内联操作钮）也可顺手切换开关
    head.addEventListener('click', evt => {
      const target = evt.target;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('.stm-help-btn, .stm-row-inline-btn')
      ) {
        return;
      }
      input.checked = !input.checked;
      onChange(input.checked);
    });

    bar.append(head, toggleLabel);
    card.append(bar);

    if (isHelpOpen) {
      card.append(el('div', 'stm-switch-help-pop', desc));
    }

    return card;
  }

  function buildTopbarWireframe(doc, modeId) {
    const box = el('div', `stm-topbar-wireframe is-${modeId}`);
    box.setAttribute('aria-hidden', 'true');

    if (modeId === 'rp') {
      const left = el('div', 'stm-wf-rp-left');
      left.append(
        el('span', 'stm-wf-chevron', '‹'),
        el('span', 'stm-wf-avatar'),
        el('span', 'stm-wf-char', 'Char'),
        el('span', 'stm-wf-preset', '预设▾'),
      );
      const right = el('div', 'stm-wf-rp-right');
      right.append(el('span', 'stm-wf-dot'), el('span', 'stm-wf-dot'), el('span', 'stm-wf-aa', 'Aa'));
      box.append(left, right);
    } else {
      const strip = el('div', 'stm-wf-native-strip');
      for (let i = 0; i < 5; i += 1) {
        strip.append(el('span', 'stm-wf-native-slot'));
      }
      box.append(strip);
    }
    return box;
  }

  function makeTopbarVisualSelector(current) {
    const doc = globalThis.document;
    const helpKey = 'topbar_rp_guide';
    const isGuideOpen = expandedHelpKey === helpKey;

    const card = el(
      'div',
      `stm-switch-card stm-topbar-style-card${isGuideOpen ? ' is-help-open' : ''}`,
    );

    const titleRow = el('div', 'stm-topbar-card-head');
    titleRow.append(
      createIconNode(doc, 'layers', 'stm-row-icon'),
      el('strong', 'stm-switch-title', '对话顶栏样式'),
    );
    card.append(titleRow);

    const choiceGrid = el('div', 'stm-topbar-choice-grid');
    choiceGrid.setAttribute('role', 'radiogroup');
    choiceGrid.setAttribute('aria-label', '对话顶栏样式选择');

    const options = [
      {
        modeId: 'native',
        label: '原版顶栏',
        caption: '保留原版美化，图标已升级',
        withGuideBtn: false,
      },
      {
        modeId: 'rp',
        label: '伴侣顶栏',
        caption: '极简沉浸，快捷进出',
        withGuideBtn: true,
      },
    ];

    for (const opt of options) {
      const selected = current.topbarMode === opt.modeId;
      const item = el(
        'div',
        `stm-topbar-choice-card${selected ? ' is-active' : ''}${!current.shellEnabled ? ' is-disabled' : ''}`,
      );
      item.tabIndex = current.shellEnabled ? 0 : -1;
      item.setAttribute('role', 'radio');
      item.setAttribute('aria-checked', String(selected));

      if (opt.withGuideBtn) {
        const cornerWrap = el('div', 'stm-topbar-choice-help');
        cornerWrap.append(makeHelpTriggerButton(helpKey, '伴侣顶栏入口指南'));
        item.append(cornerWrap);
      }

      item.append(buildTopbarWireframe(doc, opt.modeId));

      const radioRow = el('div', 'stm-topbar-choice-radio-row');
      radioRow.append(
        el('span', `stm-radio-dot${selected ? ' is-checked' : ''}`),
        el('strong', 'stm-topbar-choice-title', opt.label),
      );
      item.append(radioRow, el('span', 'stm-topbar-choice-caption', opt.caption));

      const selectMode = evt => {
        const target = evt?.target;
        if (target && typeof target.closest === 'function' && target.closest('.stm-help-btn')) {
          return;
        }
        evt?.preventDefault?.();
        if (!current.shellEnabled || current.topbarMode === opt.modeId) return;
        updateStoreFromDialog({ topbarMode: opt.modeId });
      };

      item.addEventListener('click', selectMode);
      item.addEventListener('keydown', evt => {
        if (evt.key === 'Enter' || evt.key === ' ') {
          selectMode(evt);
        }
      });

      choiceGrid.append(item);
    }

    card.append(choiceGrid);

    if (current.topbarMode === 'native') {
      const hiddenSet = new Set(
        Array.isArray(current.nativeTopbarHiddenIcons) ? current.nativeTopbarHiddenIcons : [],
      );
      const extraSet = new Set(
        Array.isArray(current.nativeTopbarExtraIcons) ? current.nativeTopbarExtraIcons : [],
      );
      const isNativeItemVisible = spec =>
        spec.defaultVisible === false ? extraSet.has(spec.id) : !hiddenSet.has(spec.id);
      const totalIcons = NATIVE_TOPBAR_DRAWER_ITEMS.length;
      const shownCount = NATIVE_TOPBAR_DRAWER_ITEMS.filter(isNativeItemVisible).length;

      const foldWrap = el(
        'div',
        `stm-native-bar-fold${nativeBarFoldOpen ? ' is-open' : ''}${!current.shellEnabled ? ' is-disabled' : ''}`,
      );

      const foldHead = el('div', 'stm-native-bar-fold-head');
      const foldToggle = el('button', 'stm-native-bar-fold-btn');
      foldToggle.type = 'button';
      foldToggle.disabled = !current.shellEnabled;
      foldToggle.setAttribute('aria-expanded', String(nativeBarFoldOpen));
      foldToggle.append(
        el('span', 'stm-native-bar-fold-title', `原版顶栏图标显示设置（已显示 ${shownCount}/${totalIcons}）`),
        el('span', 'stm-native-bar-fold-caret', nativeBarFoldOpen ? '▴' : '▾'),
      );
      foldToggle.addEventListener('click', () => {
        if (!current.shellEnabled) return;
        nativeBarFoldOpen = !nativeBarFoldOpen;
        render();
      });
      foldHead.append(foldToggle);

      if (hiddenSet.size > 0 && current.shellEnabled) {
        const showAllBtn = el('button', 'stm-reset-link', '全部显示');
        showAllBtn.type = 'button';
        showAllBtn.addEventListener('click', () => {
          updateStoreFromDialog({ nativeTopbarHiddenIcons: [] });
        });
        foldHead.append(showAllBtn);
      }
      foldWrap.append(foldHead);

      if (nativeBarFoldOpen) {
        const foldBody = el('div', 'stm-native-bar-fold-body');
        foldBody.append(
          el(
            'div',
            'stm-native-bar-fold-hint',
            '默认保留 10 个常用顶栏图标，「小游戏」默认不勾选可按需开启；若部分美化未适配「排版与背景」调色盘，取消勾选隐藏后仍可从底栏「魔法棒 → 排版与背景」随时打开。',
          ),
        );
        const iconGrid = el('div', 'stm-native-icon-grid');
        for (const itemSpec of NATIVE_TOPBAR_DRAWER_ITEMS) {
          const isVisible = isNativeItemVisible(itemSpec);
          const pillBtn = el(
            'button',
            `stm-native-icon-pill${isVisible ? ' is-on' : ' is-off'}`,
          );
          pillBtn.type = 'button';
          pillBtn.disabled = !current.shellEnabled;
          pillBtn.setAttribute('aria-pressed', String(isVisible));
          pillBtn.dataset.drawerId = itemSpec.id;

          const checkBox = el('span', `stm-bind-checkbox${isVisible ? ' is-checked' : ''}`);
          if (isVisible) {
            checkBox.innerHTML = svgMarkup('check');
          }
          pillBtn.append(
            checkBox,
            createIconNode(doc, itemSpec.icon, 'stm-inline-svg'),
            el('span', 'stm-native-icon-pill-label', itemSpec.label),
          );
          pillBtn.addEventListener('click', () => {
            if (!current.shellEnabled) return;
            if (itemSpec.defaultVisible === false) {
              const nextExtra = new Set(
                Array.isArray(store.get().nativeTopbarExtraIcons)
                  ? store.get().nativeTopbarExtraIcons
                  : [],
              );
              if (nextExtra.has(itemSpec.id)) {
                nextExtra.delete(itemSpec.id);
              } else {
                nextExtra.add(itemSpec.id);
              }
              updateStoreFromDialog({ nativeTopbarExtraIcons: [...nextExtra] });
              return;
            }
            const nextHidden = new Set(
              Array.isArray(store.get().nativeTopbarHiddenIcons)
                ? store.get().nativeTopbarHiddenIcons
                : [],
            );
            if (nextHidden.has(itemSpec.id)) {
              nextHidden.delete(itemSpec.id);
            } else {
              nextHidden.add(itemSpec.id);
            }
            updateStoreFromDialog({ nativeTopbarHiddenIcons: [...nextHidden] });
          });
          iconGrid.append(pillBtn);
        }
        foldBody.append(iconGrid);
        foldWrap.append(foldBody);
      }

      card.append(foldWrap);
    } else {
      const visibleSet = new Set(
        Array.isArray(current.rpTopbarRightIcons)
          ? current.rpTopbarRightIcons
          : DEFAULT_RP_TOPBAR_RIGHT_ICONS,
      );
      const totalRpIcons = RP_TOPBAR_ICON_ITEMS.length;
      const shownRpCount = RP_TOPBAR_ICON_ITEMS.filter(item => visibleSet.has(item.id)).length;
      const isDefaultRpSet =
        shownRpCount === DEFAULT_RP_TOPBAR_RIGHT_ICONS.length &&
        DEFAULT_RP_TOPBAR_RIGHT_ICONS.every(id => visibleSet.has(id));

      const foldWrap = el(
        'div',
        `stm-native-bar-fold stm-rp-bar-fold${rpBarFoldOpen ? ' is-open' : ''}${!current.shellEnabled ? ' is-disabled' : ''}`,
      );

      const foldHead = el('div', 'stm-native-bar-fold-head');
      const foldToggle = el('button', 'stm-native-bar-fold-btn');
      foldToggle.type = 'button';
      foldToggle.disabled = !current.shellEnabled;
      foldToggle.setAttribute('aria-expanded', String(rpBarFoldOpen));
      foldToggle.append(
        el(
          'span',
          'stm-native-bar-fold-title',
          `伴侣顶栏右侧图标设置（已选 ${shownRpCount}/${totalRpIcons}）`,
        ),
        el('span', 'stm-native-bar-fold-caret', rpBarFoldOpen ? '▴' : '▾'),
      );
      foldToggle.addEventListener('click', () => {
        if (!current.shellEnabled) return;
        rpBarFoldOpen = !rpBarFoldOpen;
        render();
      });
      foldHead.append(foldToggle);

      if (!isDefaultRpSet && current.shellEnabled) {
        const resetRpBtn = el('button', 'stm-reset-link', '恢复默认');
        resetRpBtn.type = 'button';
        resetRpBtn.addEventListener('click', () => {
          updateStoreFromDialog({ rpTopbarRightIcons: [...DEFAULT_RP_TOPBAR_RIGHT_ICONS] });
        });
        foldHead.append(resetRpBtn);
      }
      foldWrap.append(foldHead);

      if (rpBarFoldOpen) {
        const foldBody = el('div', 'stm-native-bar-fold-body');
        foldBody.append(
          el(
            'div',
            'stm-native-bar-fold-hint',
            '最右侧「设置中心」始终保留；按需勾选「世界书」「小游戏」「扩展管理」「界面主题」或「推理与格式」即可在伴侣顶栏 1 步直达，手机窄屏也可取消不常用的图标保持清爽。',
          ),
        );
        const iconGrid = el('div', 'stm-native-icon-grid');
        for (const itemSpec of RP_TOPBAR_ICON_ITEMS) {
          const isVisible = visibleSet.has(itemSpec.id);
          const pillBtn = el(
            'button',
            `stm-native-icon-pill${isVisible ? ' is-on' : ' is-off'}`,
          );
          pillBtn.type = 'button';
          pillBtn.disabled = !current.shellEnabled;
          pillBtn.setAttribute('aria-pressed', String(isVisible));
          pillBtn.dataset.rpIconId = itemSpec.id;

          const checkBox = el('span', `stm-bind-checkbox${isVisible ? ' is-checked' : ''}`);
          if (isVisible) {
            checkBox.innerHTML = svgMarkup('check');
          }
          pillBtn.append(
            checkBox,
            createIconNode(doc, itemSpec.icon, 'stm-inline-svg'),
            el('span', 'stm-native-icon-pill-label', itemSpec.label),
          );
          pillBtn.addEventListener('click', () => {
            if (!current.shellEnabled) return;
            const curVisible = new Set(
              Array.isArray(store.get().rpTopbarRightIcons)
                ? store.get().rpTopbarRightIcons
                : DEFAULT_RP_TOPBAR_RIGHT_ICONS,
            );
            if (curVisible.has(itemSpec.id)) {
              curVisible.delete(itemSpec.id);
            } else {
              curVisible.add(itemSpec.id);
            }
            const ordered = RP_TOPBAR_ICON_ITEMS.filter(spec => curVisible.has(spec.id)).map(
              spec => spec.id,
            );
            updateStoreFromDialog({ rpTopbarRightIcons: ordered });
          });
          iconGrid.append(pillBtn);
        }
        foldBody.append(iconGrid);
        foldWrap.append(foldBody);
      }

      card.append(foldWrap);
    }

    if (isGuideOpen) {
      const guideBox = el('div', 'stm-switch-help-pop is-guide');
      const guideTitle = el('div', 'stm-guide-title', '伴侣顶栏 · 常用功能入口速查');
      const guideList = el('div', 'stm-guide-list');
      for (const [k, v] of TOPBAR_GUIDE_ITEMS) {
        const line = el('div', 'stm-guide-row');
        line.append(el('strong', 'stm-guide-key', `${k}：`), el('span', 'stm-guide-val', v));
        guideList.append(line);
      }
      guideBox.append(guideTitle, guideList);
      card.append(guideBox);
    }

    return card;
  }

  function makeUiThemeRow(current) {
    const doc = globalThis.document;
    const helpKey = 'ui_theme_panel';
    const isHelpOpen = expandedHelpKey === helpKey;
    const uiTheme = current.uiTheme || {
      mode: 'follow',
      surfaceColor: '#1b1d23',
      textColor: '#eef0f5',
      accentColor: '#88a8d8',
    };
    const activeMode = uiTheme.mode || 'follow';

    const card = el(
      'div',
      `stm-switch-card is-compact stm-ui-theme-row${isHelpOpen ? ' is-help-open' : ''}${activeMode === 'custom' ? ' is-custom-open' : ''}`,
    );

    const applyUiThemeImmediate = nextTheme => {
      syncCompanionUiTheme(globalThis, nextTheme, { active: true });
      syncSurfaceOpacityGuard(globalThis);
    };

    const bar = el('div', 'stm-switch-bar stm-ui-theme-bar');
    const head = el('div', 'stm-switch-head');
    head.append(
      createIconNode(doc, 'palette', 'stm-row-icon'),
      el('strong', 'stm-switch-title', '面板配色'),
      makeHelpTriggerButton(helpKey, '面板配色'),
    );

    const pillSeg = el('div', 'stm-ui-theme-seg');
    pillSeg.setAttribute('role', 'radiogroup');
    pillSeg.setAttribute('aria-label', '伴侣面板配色模式');
    for (const opt of UI_THEME_PILL_MODES) {
      const selected = activeMode === opt.id;
      const btn = el('button', `stm-ui-theme-seg-btn${selected ? ' is-active' : ''}`, opt.label);
      btn.type = 'button';
      btn.dataset.uiThemeMode = opt.id;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(selected));
      btn.addEventListener('click', evt => {
        evt.preventDefault();
        evt.stopPropagation();
        if (activeMode === opt.id) return;
        const nextTheme = { ...uiTheme, mode: opt.id };
        applyUiThemeImmediate(nextTheme);
        updateStoreFromDialog({ uiTheme: { mode: opt.id } });
      });
      pillSeg.append(btn);
    }

    bar.append(head, pillSeg);
    card.append(bar);

    if (isHelpOpen) {
      card.append(
        el(
          'div',
          'stm-switch-help-pop',
          '默认「跟随」当前酒馆美化主题变色；若美化导致伴侣界面对比度偏低或看不清，可一键切为「深色」「浅色」或「自定义」独立配色（仅影响 SillyTavern 伴侣自身面板、抽屉与顶栏，绝不动聊天正文与玩家美化）。',
        ),
      );
    }

    if (activeMode === 'custom') {
      const customBox = el('div', 'stm-ui-theme-custom');

      const recipeRow = el('div', 'stm-ui-theme-recipes');
      recipeRow.append(el('span', 'stm-ui-theme-sublabel', '快捷套用'));
      const recipeList = el('div', 'stm-ui-theme-recipe-pills');
      for (const rec of UI_THEME_CUSTOM_RECIPES) {
        const isMatched =
          uiTheme.surfaceColor === rec.surfaceColor &&
          uiTheme.textColor === rec.textColor &&
          uiTheme.accentColor === rec.accentColor;
        const recBtn = el('button', `stm-ui-theme-recipe-btn${isMatched ? ' is-active' : ''}`);
        recBtn.type = 'button';
        recBtn.dataset.uiThemeRecipe = rec.id;
        const dot = el('span', 'stm-ui-theme-recipe-dot');
        dot.style.background = rec.surfaceColor;
        dot.style.borderColor = rec.accentColor;
        recBtn.append(dot, el('span', '', rec.label));
        recBtn.addEventListener('click', () => {
          const nextTheme = {
            mode: 'custom',
            surfaceColor: rec.surfaceColor,
            textColor: rec.textColor,
            accentColor: rec.accentColor,
          };
          applyUiThemeImmediate(nextTheme);
          updateStoreFromDialog({ uiTheme: nextTheme });
        });
        recipeList.append(recBtn);
      }
      recipeRow.append(recipeList);
      customBox.append(recipeRow);

      const slotsGrid = el('div', 'stm-ui-theme-slots');
      for (const slot of UI_THEME_COLOR_SLOTS) {
        const curHex = uiTheme[slot.key] || '#1b1d23';
        const pill = el('div', 'stm-ui-theme-color-pill');
        pill.title = `点击色块取色，或在色号框直接输入 ${slot.label}（#RRGGBB）`;

        const swatchWrap = el('label', 'stm-ui-theme-swatch-wrap');
        swatchWrap.title = `点击呼出取色器选择${slot.label}`;
        const swatch = el('span', 'stm-ui-theme-swatch');
        swatch.style.background = curHex;

        const inputColor = el('input', 'stm-ui-theme-color-input');
        inputColor.type = 'color';
        inputColor.value = curHex;
        inputColor.dataset.uiThemeSlot = slot.key;
        inputColor.setAttribute('aria-label', slot.label);
        swatchWrap.append(swatch, inputColor);

        const textWrap = el('span', 'stm-ui-theme-slot-meta');
        const labelSpan = el('span', 'stm-ui-theme-slot-label', slot.label);
        const hexInput = el('input', 'stm-ui-theme-slot-hex stm-ui-theme-hex-input');
        hexInput.type = 'text';
        hexInput.maxLength = 7;
        hexInput.spellcheck = false;
        hexInput.autocomplete = 'off';
        hexInput.value = curHex.toUpperCase();
        hexInput.placeholder = '#RRGGBB';
        hexInput.dataset.uiThemeHex = slot.key;
        hexInput.setAttribute('aria-label', `${slot.label}色号`);
        textWrap.append(labelSpan, hexInput);

        const commitHex = (rawVal, { persistOnly = false, syncHexText = true } = {}) => {
          const nextHex = parseHexColorInput(rawVal);
          if (!nextHex) return false;
          swatch.style.background = nextHex;
          inputColor.value = nextHex;
          if (syncHexText) {
            hexInput.value = nextHex.toUpperCase();
          }
          const latest = store.get().uiTheme || uiTheme;
          const nextTheme = { ...latest, mode: 'custom', [slot.key]: nextHex };
          applyUiThemeImmediate(nextTheme);
          if (persistOnly) {
            store.update({ uiTheme: { mode: 'custom', [slot.key]: nextHex } }, { silent: true });
          } else {
            updateStoreFromDialog({ uiTheme: { mode: 'custom', [slot.key]: nextHex } }, { reRender: false });
          }
          return true;
        };

        inputColor.addEventListener('input', () => commitHex(inputColor.value, { persistOnly: true }));
        inputColor.addEventListener('change', () => commitHex(inputColor.value, { persistOnly: false }));

        hexInput.addEventListener('input', () => {
          const raw = String(hexInput.value || '').trim().replace(/^#+/, '');
          if (/^[0-9a-f]{6}$/i.test(raw)) {
            commitHex(`#${raw}`, { persistOnly: true, syncHexText: false });
          }
        });
        const finalizeHexInput = () => {
          if (!commitHex(hexInput.value, { persistOnly: false, syncHexText: true })) {
            const latestHex = store.get().uiTheme?.[slot.key] || curHex;
            hexInput.value = String(latestHex).toUpperCase();
          }
        };
        hexInput.addEventListener('change', finalizeHexInput);
        hexInput.addEventListener('blur', finalizeHexInput);
        hexInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter') {
            evt.preventDefault();
            finalizeHexInput();
            hexInput.blur?.();
          }
        });

        pill.append(swatchWrap, textWrap);
        slotsGrid.append(pill);
      }
      customBox.append(slotsGrid);
      card.append(customBox);
    }

    return card;
  }

  function makeUiScaleRow(current) {
    const doc = globalThis.document;
    const helpKey = 'ui_scale_panel';
    const isHelpOpen = expandedHelpKey === helpKey;
    const uiTheme = current.uiTheme || { mode: 'follow', uiScale: 'md' };
    const activeScale = uiTheme.uiScale || 'md';

    const card = el(
      'div',
      `stm-switch-card is-compact stm-ui-theme-row stm-ui-scale-row${isHelpOpen ? ' is-help-open' : ''}`,
    );

    const bar = el('div', 'stm-switch-bar stm-ui-theme-bar');
    const head = el('div', 'stm-switch-head');
    head.append(
      createIconNode(doc, 'typography', 'stm-row-icon'),
      el('strong', 'stm-switch-title', '面板字号'),
      makeHelpTriggerButton(helpKey, '面板字号'),
    );

    const pillSeg = el('div', 'stm-ui-theme-seg');
    pillSeg.setAttribute('role', 'radiogroup');
    pillSeg.setAttribute('aria-label', '伴侣面板字号大小');
    for (const opt of [
      { id: 'xs', label: '紧凑' },
      { id: 'sm', label: '偏小' },
      { id: 'md', label: '标准' },
      { id: 'lg', label: '偏大' },
    ]) {
      const selected = activeScale === opt.id;
      const btn = el('button', `stm-ui-theme-seg-btn${selected ? ' is-active' : ''}`, opt.label);
      btn.type = 'button';
      btn.dataset.uiScaleMode = opt.id;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(selected));
      btn.addEventListener('click', evt => {
        evt.preventDefault();
        evt.stopPropagation();
        if (activeScale === opt.id) return;
        const nextTheme = { ...uiTheme, uiScale: opt.id };
        syncCompanionUiTheme(globalThis, nextTheme, { active: true });
        updateStoreFromDialog({ uiTheme: { uiScale: opt.id } });
      });
      pillSeg.append(btn);
    }

    bar.append(head, pillSeg);
    card.append(bar);

    if (isHelpOpen) {
      card.append(
        el(
          'div',
          'stm-switch-help-pop',
          '统一缩放伴侣设置、预设馆、世界书 / 角色档案、API、排版抽屉与收纳仓内的字号与界面密度（默认「标准」，习惯小巧精致类美化可选「紧凑」或「偏小」；仅作用于伴侣面板，不影响聊天正文与酒馆原生界面）。',
        ),
      );
    }

    return card;
  }

  function makeTurboEngineCard(current) {
    const doc = globalThis.document;
    const helpKey = 'mod_turbo';
    const isHelpOpen = expandedHelpKey === helpKey;
    const turboOn = Boolean(current.modules?.turbo);
    const tc = current.turboConfig || {};
    const windowOn = tc.floorWindowEnabled !== false;
    const rawKeep = Number(tc.keepFloors);
    const isAutoKeep = !Number.isFinite(rawKeep) || rawKeep < 3;
    const keepFloors = isAutoKeep ? 0 : Math.min(200, Math.round(rawKeep));
    const loadStepFloors = Math.max(5, Math.min(100, Number(tc.loadStepFloors) || 20));

    const card = el(
      'div',
      `stm-switch-card is-compact stm-turbo-card${isHelpOpen ? ' is-help-open' : ''}${turboFoldOpen ? ' is-fold-open' : ''}`,
    );

    const bar = el('div', 'stm-switch-bar');
    const head = el('div', 'stm-switch-head');
    head.append(
      createIconNode(doc, 'zap', 'stm-row-icon'),
      el('strong', 'stm-switch-title', '流畅渲染引擎（隐形加速）'),
      makeHelpTriggerButton(
        helpKey,
        '流畅渲染引擎（隐形加速）',
      ),
    );

    const foldBtnLabel = !windowOn
      ? `楼层设置 ${turboFoldOpen ? '▴' : '▾'}`
      : isAutoKeep
        ? `智能楼层 ${turboFoldOpen ? '▴' : '▾'}`
        : `保留 ${keepFloors} 楼 ${turboFoldOpen ? '▴' : '▾'}`;
    const foldTriggerBtn = makeInlineActionBtn(
      foldBtnLabel,
      () => {
        turboFoldOpen = !turboFoldOpen;
        render();
      },
      'stm-turbo-fold-trigger',
    );
    head.append(foldTriggerBtn);

    const toggleLabel = el('label', 'stm-switch-toggle-wrap');
    const input = el('input', 'stm-switch-input');
    input.type = 'checkbox';
    input.checked = turboOn;
    input.addEventListener('change', () => {
      updateStoreFromDialog({ modules: { turbo: input.checked } });
      if (input.checked) onForcePruneTurbo?.();
    });
    const slider = el('span', 'stm-switch-track');
    toggleLabel.append(input, slider);

    head.addEventListener('click', evt => {
      const target = evt.target;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('.stm-help-btn, .stm-row-inline-btn')
      ) {
        return;
      }
      input.checked = !input.checked;
      updateStoreFromDialog({ modules: { turbo: input.checked } });
      if (input.checked) onForcePruneTurbo?.();
    });

    bar.append(head, toggleLabel);
    card.append(bar);

    if (isHelpOpen) {
      card.append(
        el(
          'div',
          'stm-switch-help-pop',
          '分端无感加速：电脑端宽裕保留 60 楼且不限帧率，零限制感；手机端自动守护 24 楼（释放旧 DOM 与前端卡旧 iframe 内存防闪退）、温和平衡流式重排帧率、穿透休眠离屏前端卡动画、异步解码插图并卸除高耗电多层毛玻璃。',
        ),
      );
    }

    if (turboFoldOpen) {
      const foldBox = el(
        'div',
        `stm-native-bar-fold stm-turbo-fold${!current.shellEnabled || !turboOn ? ' is-disabled' : ''}`,
      );

      const subToggleRow = el('div', 'stm-turbo-subrow');
      const subLabel = el(
        'span',
        'stm-turbo-sublabel',
        '动态收起更早旧楼层（物理减负，不改存档与记忆）',
      );
      const subSwitchWrap = el('label', 'stm-switch-toggle-wrap');
      const subInput = el('input', 'stm-switch-input');
      subInput.type = 'checkbox';
      subInput.checked = windowOn;
      subInput.disabled = !current.shellEnabled || !turboOn;
      subInput.addEventListener('change', () => {
        updateStoreFromDialog({ turboConfig: { floorWindowEnabled: subInput.checked } });
        if (subInput.checked) onForcePruneTurbo?.();
      });
      subSwitchWrap.append(subInput, el('span', 'stm-switch-track'));
      subToggleRow.append(subLabel, subSwitchWrap);
      foldBox.append(subToggleRow);

      if (windowOn) {
        const buildFloorPresetRow = ({
          label,
          presets,
          currentVal,
          minVal,
          maxVal,
          allowAuto = false,
          inputClass,
          onApply,
        }) => {
          const row = el('div', 'stm-turbo-Config-row');
          row.append(el('span', 'stm-turbo-row-title', label));

          const ctrlBar = el('div', 'stm-turbo-ctrl-bar');
          const pillWrap = el('div', 'stm-turbo-pills');
          if (allowAuto) {
            const autoPill = el(
              'button',
              `stm-turbo-pill${currentVal === 0 ? ' is-active' : ''}`,
              '自动',
            );
            autoPill.type = 'button';
            autoPill.title = '手机端自动保留 24 楼防发烫闪退，电脑端保留 60 楼不打断滚轮阅读';
            autoPill.disabled = !current.shellEnabled || !turboOn;
            autoPill.addEventListener('click', () => {
              onApply(0);
            });
            pillWrap.append(autoPill);
          }
          for (const num of presets) {
            const pill = el(
              'button',
              `stm-turbo-pill${currentVal === num ? ' is-active' : ''}`,
              `${num}楼`,
            );
            pill.type = 'button';
            pill.disabled = !current.shellEnabled || !turboOn;
            pill.addEventListener('click', () => {
              onApply(num);
            });
            pillWrap.append(pill);
          }

          const customWrap = el('label', 'stm-turbo-num-wrap');
          const numInput = el('input', `stm-turbo-num-input ${inputClass}`);
          numInput.type = 'number';
          numInput.min = String(minVal);
          numInput.max = String(maxVal);
          numInput.step = '1';
          numInput.placeholder = allowAuto ? '自动' : '';
          numInput.value = currentVal === 0 && allowAuto ? '' : String(currentVal);
          numInput.disabled = !current.shellEnabled || !turboOn;
          const commitNum = () => {
            const rawStr = String(numInput.value || '').trim();
            if (!rawStr && allowAuto) {
              onApply(0);
              return;
            }
            const parsed = Math.round(Number(rawStr));
            if (!Number.isFinite(parsed)) {
              numInput.value = currentVal === 0 && allowAuto ? '' : String(currentVal);
              return;
            }
            if (allowAuto && parsed <= 0) {
              onApply(0);
              return;
            }
            const clamped = Math.max(minVal, Math.min(maxVal, parsed));
            if (clamped !== parsed) {
              toastMessage(`范围需在 ${minVal} ~ ${maxVal} 楼之间，已自动调整为 ${clamped} 楼`, 'info');
            }
            onApply(clamped);
          };
          numInput.addEventListener('change', commitNum);
          numInput.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitNum();
            }
          });
          customWrap.append(numInput, el('span', 'stm-turbo-num-unit', '楼'));

          ctrlBar.append(pillWrap, customWrap);
          row.append(ctrlBar);
          return row;
        };

        const hintDesc = isAutoKeep
          ? `当前为智能自动模式（手机端保留 24 楼防卡闪退，电脑端保留 60 楼零限制感）。点「到顶」秒回当前窗口首楼，再点顶部横条或上翻球即可每次向前展开 ${loadStepFloors} 楼；回到底部继续对话时自动收起（第 0 楼美化样式始终常驻保留）。`
          : `示例：保留 ${keepFloors} 楼时，玩到 88 楼点「到顶」将秒回第 ${Math.max(1, 88 - keepFloors)} 楼；点击顶部横条（或在顶部再点上翻球）可向前再展开 ${loadStepFloors} 楼，回到底部继续对话时自动收起（第 0 楼美化样式始终常驻保留）。`;

        foldBox.append(
          buildFloorPresetRow({
            label: '平时屏幕保留最近',
            presets: [5, 20, 50],
            currentVal: keepFloors,
            minVal: 3,
            maxVal: 200,
            allowAuto: true,
            inputClass: 'stm-turbo-keep-input',
            onApply: nextVal => {
              updateStoreFromDialog({ turboConfig: { keepFloors: nextVal } });
              onForcePruneTurbo?.();
            },
          }),
          buildFloorPresetRow({
            label: '回顶每次向前展开',
            presets: [15, 20, 30, 50],
            currentVal: loadStepFloors,
            minVal: 5,
            maxVal: 100,
            allowAuto: false,
            inputClass: 'stm-turbo-step-input',
            onApply: nextVal => {
              updateStoreFromDialog({ turboConfig: { loadStepFloors: nextVal } });
            },
          }),
          el('div', 'stm-native-bar-fold-hint', hintDesc),
        );
      }

      card.append(foldBox);
    }

    return card;
  }

  function isGhostpenEnabled() {
    const compInfo = suiteCoordinator?.getCompanionStatus?.('ghostpen') || null;
    if (compInfo && (compInfo.status === 'missing' || compInfo.status === 'host_disabled')) {
      return false;
    }
    const liveApi = globalThis.__yantaiGhostpen;
    if (liveApi && typeof liveApi.getSettings === 'function') {
      try {
        return liveApi.getSettings()?.enabled !== false;
      } catch {
        // fallback below
      }
    }
    const gpCfg = getContext?.()?.extensionSettings?.yantai_ghostpen;
    if (gpCfg && typeof gpCfg === 'object' && typeof gpCfg.enabled === 'boolean') {
      return gpCfg.enabled;
    }
    return Boolean(compInfo?.status === 'ready' || compInfo?.status === 'outdated');
  }

  function resolveCompanionBadge(moduleKey, current, suiteBusy) {
    const compInfo = suiteCoordinator?.getCompanionStatus?.(moduleKey) || null;
    if (moduleKey !== 'ghostpen' && !current.shellEnabled && current.modules?.[moduleKey]) {
      return '随原生挂起';
    }
    if (compInfo?.status === 'missing') {
      return suiteBusy ? '正在安装…' : '未安装 · 点开即装';
    }
    if (compInfo?.status === 'host_disabled') {
      return '扩展栏已停用 · 点开恢复';
    }
    return '';
  }

  async function toggleCompanionModule(moduleKey, val) {
    internalUpdating = true;
    try {
      store.update({ modules: { [moduleKey]: val } });
      const latestComp = suiteCoordinator?.getCompanionStatus?.(moduleKey) || null;
      if (
        val &&
        suiteCoordinator &&
        latestComp &&
        (latestComp.status === 'missing' || latestComp.status === 'host_disabled')
      ) {
        await suiteCoordinator.installCompanions({
          moduleKeys: [moduleKey],
          forceReinstall: true,
        });
      } else if (store.get().shellEnabled || moduleKey === 'ghostpen') {
        await moduleBridge?.syncModuleEnabled?.(moduleKey, val);
      }
    } finally {
      internalUpdating = false;
    }
    render();
  }

  function handleOpenCharLibraryFromSettings() {
    if (typeof onOpenCharLibrary === 'function') {
      close();
      onOpenCharLibrary();
      return;
    }
    toastMessage('角色卡库浮窗仅在伴侣开启状态下可用', 'info');
  }

  function handleOpenChatArchiveFromSettings() {
    if (typeof onOpenChatArchive === 'function') {
      close();
      onOpenChatArchive();
      return;
    }
    toastMessage('存档管理浮窗仅在伴侣开启状态下可用', 'info');
  }

  function handleOpenThemeStudioFromSettings() {
    if (typeof onOpenThemeStudio === 'function') {
      close();
      onOpenThemeStudio();
      return;
    }
    toastMessage('美化管理工作台仅在伴侣开启状态下可用', 'info');
  }

  function handleOpenMusicFromSettings() {
    if (typeof onOpenMusicFloat === 'function') {
      close();
      onOpenMusicFloat();
      return;
    }
    toastMessage('背景音乐播放器准备中，请稍后再试', 'info');
  }

  function handleOpenGhostpenFromSettings() {
    const gp = globalThis.__yantaiGhostpen;
    if (gp && typeof gp.open === 'function') {
      close();
      gp.open({ autoGenerate: false });
      return;
    }
    toastMessage('请先打开右侧开关以启用「替笔」（新安装后刷新页面即可生效）', 'info');
  }

  function handleOpenContextLensFromSettings() {
    const handle = moduleBridge?.getRegisteredHandle?.('st-context-lens');
    if (handle && typeof handle.open === 'function') {
      close();
      handle.open();
      return;
    }
    const wandEntry = globalThis.document?.getElementById?.('scl-wand-entry');
    if (wandEntry && typeof wandEntry.click === 'function') {
      close();
      wandEntry.click();
      return;
    }
    toastMessage('请先打开右侧开关以启用「Token 查看器」（首次自动补装后刷新页面即可生效）', 'info');
  }

  function isMiniGamesEnabled(current) {
    if (current.topbarMode === 'rp') {
      const rpIcons = Array.isArray(current.rpTopbarRightIcons)
        ? current.rpTopbarRightIcons
        : DEFAULT_RP_TOPBAR_RIGHT_ICONS;
      return rpIcons.includes('games');
    }
    const extraIcons = Array.isArray(current.nativeTopbarExtraIcons)
      ? current.nativeTopbarExtraIcons
      : [];
    return extraIcons.includes('stm-native-games-button');
  }

  function toggleMiniGamesEnabled(current, val) {
    const nextNative = new Set(
      Array.isArray(current.nativeTopbarExtraIcons) ? current.nativeTopbarExtraIcons : [],
    );
    const nextRp = new Set(
      Array.isArray(current.rpTopbarRightIcons)
        ? current.rpTopbarRightIcons
        : DEFAULT_RP_TOPBAR_RIGHT_ICONS,
    );
    if (val) {
      nextNative.add('stm-native-games-button');
      nextRp.add('games');
    } else {
      nextNative.delete('stm-native-games-button');
      nextRp.delete('games');
      onCloseGamesFloat?.();
    }
    updateStoreFromDialog({
      nativeTopbarExtraIcons: [...nextNative],
      rpTopbarRightIcons: [...nextRp],
    });
  }

  function handleOpenGamesFloatFromSettings(tabId = '') {
    const latest = store.get();
    if (!latest.shellEnabled) {
      toastMessage('候场小游戏浮窗仅在伴侣开启状态下可用，请先在「设置」中打开 SillyTavern 伴侣开关', 'info');
      return;
    }
    if (!isMiniGamesEnabled(latest)) {
      toggleMiniGamesEnabled(latest, true);
    }
    close();
    if (tabId) {
      onOpenGamesFloat?.(tabId);
    } else {
      onOpenGamesFloat?.();
    }
  }

  function handleOpenPersonaFromSettings() {
    close();
    if (typeof onOpenPersonaStudio === 'function') {
      onOpenPersonaStudio();
      return;
    }
    openNativeDrawer('persona-management-button', { getContext });
    const handle = moduleBridge?.getRegisteredHandle?.('yantai-persona-studio');
    if (handle && typeof handle.open === 'function' && store.get().modules.persona) {
      void Promise.resolve(handle.open({ ensureNative: false, tab: 'current' })).catch(() => {});
    }
    onAfterOpenNativeDrawer?.();
  }

  async function handleOpenMemorySettings() {
    let handle = moduleBridge?.getRegisteredHandle?.('yantai-memory');
    if (!handle && suiteCoordinator) {
      const compInfo = suiteCoordinator.getCompanionStatus?.('memory');
      if (compInfo?.status === 'missing' || compInfo?.status === 'host_disabled') {
        store.update({ modules: { memory: true } });
        await suiteCoordinator.installCompanions({
          moduleKeys: ['memory'],
          forceReinstall: true,
        });
        handle = moduleBridge?.getRegisteredHandle?.('yantai-memory');
      }
    }
    if (handle && typeof handle.open === 'function') {
      close();
      handle.open();
      return;
    }
    const doc = globalThis.document;
    const fallbackEntry =
      doc?.getElementById?.('yt-memory-menu') ||
      doc?.querySelector?.('#yt-memory-settings .menu_button');
    if (fallbackEntry && typeof fallbackEntry.click === 'function') {
      close();
      fallbackEntry.click();
      return;
    }
    const cur = store.get();
    if (!cur?.modules?.memory) {
      toastMessage('请先打开右侧开关以启用记忆插件', 'info');
      return;
    }
    if (!cur?.shellEnabled) {
      toastMessage('当前处于原生酒馆模式，记忆插件已随原生挂起，切回伴侣后即可打开设置', 'info');
      return;
    }
    const latestComp = suiteCoordinator?.getCompanionStatus?.('memory') || null;
    if (latestComp?.status === 'outdated') {
      toastMessage('记忆插件版本偏旧，请到「版本与环境」或扩展管理更新「砚台 · 记忆插件」后刷新页面', 'warning');
      return;
    }
    toastMessage(
      '记忆插件开关已开，但尚未在当前页面载入：请先刷新一次酒馆页面；若刷新后仍打不开，请到扩展管理确认「砚台 · 记忆插件」已启用并更新至最新版',
      'info',
    );
  }

  function renderTidySubView(container, current) {
    const doc = globalThis.document;
    const tidyState = current.tidy || {};
    const tidyEnabled = tidyState.enabled !== false;

    const navRow = el('div', 'stm-subview-bar');
    const backBtn = el('button', 'stm-subview-back-btn');
    backBtn.type = 'button';
    backBtn.append(createIconNode(doc, 'back', 'stm-row-icon'), el('span', '', '返回扩展功能'));
    backBtn.addEventListener('click', () => {
      activeSubView = '';
      expandedHelpKey = '';
      render();
    });
    navRow.append(backBtn, el('strong', 'stm-subview-title', '界面整理与低频收纳'));
    container.append(navRow);

    const masterGroup = el('div', 'stm-settings-group');
    masterGroup.append(
      makeSwitchRow({
        helpKey: 'tidy_sub_master',
        icon: 'fold',
        title: '启用界面整理与低频收纳',
        desc: '仅整理面板顺序与隐藏不常用菜单入口，所有后台插件仍正常运作；关闭后立即 100% 恢复原位置。',
        checked: tidyEnabled,
        onChange: val => {
          updateStoreFromDialog({ tidy: { enabled: val } });
        },
      }),
    );
    container.append(masterGroup);

    container.append(el('div', 'stm-settings-subhead', '面板与菜单自动净化'));
    const autoGroup = el('div', 'stm-settings-group');
    autoGroup.append(
      makeSwitchRow({
        helpKey: 'tidy_sub_optimize_options',
        icon: 'sliders',
        title: '优化底栏「☰ 三横」排序与命名',
        desc: '将最高频的「重新生成」「续写」置顶，分割线下方依次排列「开启新对话 · 保存 · 存档管理 · 批量删除 · 退出」，告别机翻术语。',
        checked: tidyState.optimizeOptionsMenu !== false,
        onChange: val => {
          updateStoreFromDialog({ tidy: { optimizeOptionsMenu: val } });
        },
      }),
      makeSwitchRow({
        helpKey: 'tidy_sub_options',
        icon: 'fold',
        title: '收纳底栏「☰ 三横」低频原生项',
        desc: '将作者注释、CFG、Token 概率等低频原生项，以及你在下方「三横菜单」中关闭的任意条目收进底部「更多原生工具」。',
        checked: Boolean(tidyState.foldOptionsMenu),
        onChange: val => {
          updateStoreFromDialog({ tidy: { foldOptionsMenu: val } });
        },
      }),
      makeSwitchRow({
        helpKey: 'tidy_sub_extensions',
        icon: 'grid',
        title: '净化拼图「扩展面板」排序与收纳',
        desc: '按「SillyTavern 伴侣 -> 正则 -> 酒馆助手 -> 快速回复 -> 第三方插件」置顶排列，并将二十余项低频内置模块收进底部折叠夹。',
        checked: Boolean(tidyState.tidyExtensionsPanel),
        onChange: val => {
          updateStoreFromDialog({ tidy: { tidyExtensionsPanel: val } });
        },
      }),
      makeSwitchRow({
        helpKey: 'tidy_sub_user_settings',
        icon: 'fold',
        title: '折叠「用户设置」自定义 CSS 等长区块',
        desc: '为酒馆「用户设置」里的 UI 主题、自定义 CSS、角色处理、杂项与聊天设置加上折叠小三角，默认收起「自定义 CSS」代码框防手机误触；输入搜索词时自动展开，关闭即恢复原样。',
        checked: tidyState.foldUserSettings !== false,
        onChange: val => {
          updateStoreFromDialog({ tidy: { foldUserSettings: val } });
        },
      }),
      makeSwitchRow({
        helpKey: 'tidy_sub_regex_organizer',
        icon: 'layers',
        title: '正则分区折叠与全局正则分类',
        desc: '为酒馆「正则」里的正则预设、全局、预设、局部四个区块加上一键折叠与已开计数，顶部支持名称搜索与仅看已开；全局正则支持自定义分类分组与整组一键全开/全关（不动原生顺序，关闭即原样还原）。',
        checked: tidyState.organizeRegex !== false,
        onChange: val => {
          updateStoreFromDialog({ tidy: { organizeRegex: val } });
        },
      }),
    );
    container.append(autoGroup);

    const optionEntries = discoverOptionsMenuEntries(doc);
    const wandEntries = discoverWandEntries(doc);
    const extEntries = discoverExtensionPanelEntries(doc);
    const activeTidyListTab =
      tidyListTab || (optionEntries.length > 0 ? 'options' : 'wand');
    const foldedOptSet = new Set(Array.isArray(tidyState.foldedOptions) ? tidyState.foldedOptions : []);
    const pinnedOptSet = new Set(Array.isArray(tidyState.pinnedOptions) ? tidyState.pinnedOptions : []);
    const hiddenSet = new Set(Array.isArray(tidyState.hiddenWandEntries) ? tidyState.hiddenWandEntries : []);
    const foldedSet = new Set(Array.isArray(tidyState.foldedExtensions) ? tidyState.foldedExtensions : []);
    const pinnedSet = new Set(Array.isArray(tidyState.pinnedExtensions) ? tidyState.pinnedExtensions : []);

    // 三切分段条：在「三横菜单」「魔法棒」「扩展栏」之间一键切换逐项显隐 / 外露收纳
    const subTabs = el('div', 'stm-tidy-subtabs');
    subTabs.setAttribute('role', 'tablist');
    for (const [tabId, label, count] of [
      ['options', '三横菜单', optionEntries.length],
      ['wand', '魔法棒', wandEntries.length],
      ['extensions', '扩展栏', extEntries.length],
    ]) {
      const active = activeTidyListTab === tabId;
      const tBtn = el('button', `stm-tidy-subtab${active ? ' is-active' : ''}`);
      tBtn.type = 'button';
      tBtn.dataset.stmTidyTab = tabId;
      tBtn.setAttribute('role', 'tab');
      tBtn.setAttribute('aria-selected', String(active));
      tBtn.append(
        el('span', 'stm-tidy-subtab-label', label),
        el('span', 'stm-tidy-subtab-count', String(count)),
      );
      tBtn.addEventListener('click', () => {
        if (activeTidyListTab === tabId) return;
        tidyListTab = tabId;
        render();
      });
      subTabs.append(tBtn);
    }
    container.append(subTabs);

    if (activeTidyListTab === 'options') {
      if (!tidyState.foldOptionsMenu) {
        const tipRow = el('div', 'stm-tidy-ext-tip');
        tipRow.append(
          el('span', '', '请先开启上方「收纳底栏「☰ 三横」低频原生项」，以下逐项收纳才会生效。'),
        );
        const enableBtn = el('button', 'stm-text-btn', '立即开启');
        enableBtn.type = 'button';
        enableBtn.addEventListener('click', () => {
          updateStoreFromDialog({ tidy: { foldOptionsMenu: true } });
        });
        tipRow.append(enableBtn);
        container.append(tipRow);
      }

      const optHeadRow = el('div', 'stm-settings-subhead-row');
      optHeadRow.append(el('span', 'stm-settings-subhead is-inline', '开 = 留在主列表 · 关 = 收进折叠夹'));
      const optHeadActions = el('div', 'stm-settings-subhead-actions');
      optHeadRow.append(optHeadActions);
      const syncOptHeadActions = () => {
        const latest = store.get().tidy || {};
        const curFolded = new Set(Array.isArray(latest.foldedOptions) ? latest.foldedOptions : []);
        const curPinned = new Set(Array.isArray(latest.pinnedOptions) ? latest.pinnedOptions : []);
        const isAnyOptCustom = curFolded.size > 0 || curPinned.size > 0;
        const isAllOptVisible =
          optionEntries.length > 0 &&
          optionEntries.every(e => (e.defaultVisible ? !curFolded.has(e.key) : curPinned.has(e.key)));

        optHeadActions.replaceChildren();
        if (isAnyOptCustom) {
          const resetBtn = el('button', 'stm-text-btn', '默认推荐');
          resetBtn.type = 'button';
          resetBtn.addEventListener('click', () => {
            updateStoreFromDialog({ tidy: { foldedOptions: [], pinnedOptions: [] } });
          });
          optHeadActions.append(resetBtn);
        }
        if (!isAllOptVisible && optionEntries.length > 0) {
          const showAllOptBtn = el('button', 'stm-text-btn', '全部外露');
          showAllOptBtn.type = 'button';
          showAllOptBtn.addEventListener('click', () => {
            const allLowFreqKeys = optionEntries.filter(e => !e.defaultVisible).map(e => e.key);
            updateStoreFromDialog({
              tidy: { foldedOptions: [], pinnedOptions: allLowFreqKeys },
            });
          });
          optHeadActions.append(showAllOptBtn);
        }
        optHeadActions.hidden = optHeadActions.childNodes.length === 0;
      };
      syncOptHeadActions();
      container.append(optHeadRow);

      if (optionEntries.length === 0) {
        const emptyGroup = el('div', 'stm-settings-group');
        emptyGroup.append(
          el(
            'div',
            'stm-empty-hint-row',
            '暂未检测到「☰ 三横」菜单条目（请进入聊天页或稍后重试）。',
          ),
        );
        container.append(emptyGroup);
      } else {
        const primaryOpts = optionEntries.filter(e => e.defaultVisible);
        const lowFreqOpts = optionEntries.filter(e => !e.defaultVisible);

        const appendOptSwitches = (list, targetGroup) => {
          for (const entry of list) {
            const isOutside = entry.defaultVisible
              ? !foldedOptSet.has(entry.key)
              : pinnedOptSet.has(entry.key);
            targetGroup.append(
              makeSwitchRow({
                helpKey: '',
                icon: '',
                title: entry.label,
                checked: isOutside,
                onChange: keepOutside => {
                  const latest = store.get().tidy || {};
                  if (entry.defaultVisible) {
                    const nextFolded = new Set(latest.foldedOptions || []);
                    if (keepOutside) nextFolded.delete(entry.key);
                    else nextFolded.add(entry.key);
                    updateStoreFromDialog({ tidy: { foldedOptions: [...nextFolded] } }, { reRender: false });
                  } else {
                    const nextPinned = new Set(latest.pinnedOptions || []);
                    if (keepOutside) nextPinned.add(entry.key);
                    else nextPinned.delete(entry.key);
                    updateStoreFromDialog({ tidy: { pinnedOptions: [...nextPinned] } }, { reRender: false });
                  }
                  syncOptHeadActions();
                },
              }),
            );
          }
        };

        if (primaryOpts.length > 0) {
          if (lowFreqOpts.length > 0) {
            container.append(el('div', 'stm-settings-subhead stm-tidy-ext-cat', '主列表与扩展菜单项'));
          }
          const primaryGroup = el('div', 'stm-settings-group');
          appendOptSwitches(primaryOpts, primaryGroup);
          container.append(primaryGroup);
        }

        if (lowFreqOpts.length > 0) {
          if (primaryOpts.length > 0) {
            container.append(el('div', 'stm-settings-subhead stm-tidy-ext-cat', '默认低频原生项（默认已收纳）'));
          }
          const lowFreqGroup = el('div', 'stm-settings-group');
          appendOptSwitches(lowFreqOpts, lowFreqGroup);
          container.append(lowFreqGroup);
        }
      }
    } else if (activeTidyListTab === 'wand') {
      const wandHeadRow = el('div', 'stm-settings-subhead-row');
      wandHeadRow.append(el('span', 'stm-settings-subhead is-inline', '开 = 显示在魔法棒 · 关 = 隐藏'));
      const wandHeadActions = el('div', 'stm-settings-subhead-actions');
      wandHeadRow.append(wandHeadActions);
      const syncWandHeadActions = () => {
        const curHidden = store.get().tidy?.hiddenWandEntries || [];
        wandHeadActions.replaceChildren();
        if (curHidden.length > 0) {
          const showAllBtn = el('button', 'stm-text-btn', '全部显示');
          showAllBtn.type = 'button';
          showAllBtn.addEventListener('click', () => {
            updateStoreFromDialog({ tidy: { hiddenWandEntries: [] } });
          });
          wandHeadActions.append(showAllBtn);
        }
        wandHeadActions.hidden = wandHeadActions.childNodes.length === 0;
      };
      syncWandHeadActions();
      container.append(wandHeadRow);

      const wandGroup = el('div', 'stm-settings-group');
      if (wandEntries.length === 0) {
        wandGroup.append(
          el(
            'div',
            'stm-empty-hint-row',
            '当前魔法棒菜单内暂无其他插件入口（后续安装带魔法棒按钮的扩展后将自动出现在此列表）。',
          ),
        );
      } else {
        for (const entry of wandEntries) {
          const isVisible = !hiddenSet.has(entry.key);
          wandGroup.append(
            makeSwitchRow({
              helpKey: '',
              icon: '',
              title: entry.label,
              checked: isVisible,
              onChange: show => {
                const next = new Set(store.get().tidy?.hiddenWandEntries || []);
                if (show) next.delete(entry.key);
                else next.add(entry.key);
                updateStoreFromDialog({ tidy: { hiddenWandEntries: [...next] } }, { reRender: false });
                syncWandHeadActions();
              },
            }),
          );
        }
      }
      container.append(wandGroup);
    } else {
      if (!tidyState.tidyExtensionsPanel) {
        const tipRow = el('div', 'stm-tidy-ext-tip');
        tipRow.append(
          el('span', '', '请先开启上方「净化拼图扩展面板」，以下外露与收纳选择才会生效。'),
        );
        const enableBtn = el('button', 'stm-text-btn', '立即开启');
        enableBtn.type = 'button';
        enableBtn.addEventListener('click', () => {
          updateStoreFromDialog({ tidy: { tidyExtensionsPanel: true } });
        });
        tipRow.append(enableBtn);
        container.append(tipRow);
      }

      const extHeadRow = el('div', 'stm-settings-subhead-row');
      extHeadRow.append(el('span', 'stm-settings-subhead is-inline', '开 = 留在外面 · 关 = 收进折叠夹'));
      const extHeadActions = el('div', 'stm-settings-subhead-actions');
      extHeadRow.append(extHeadActions);
      const syncExtHeadActions = () => {
        const latest = store.get().tidy || {};
        const curFolded = new Set(Array.isArray(latest.foldedExtensions) ? latest.foldedExtensions : []);
        const curPinned = new Set(Array.isArray(latest.pinnedExtensions) ? latest.pinnedExtensions : []);
        const isAnyCustom = curFolded.size > 0 || curPinned.size > 0;
        const isAllVisible =
          extEntries.length > 0 &&
          extEntries.every(e => (e.defaultVisible ? !curFolded.has(e.key) : curPinned.has(e.key)));

        extHeadActions.replaceChildren();
        if (isAnyCustom) {
          const resetBtn = el('button', 'stm-text-btn', '默认推荐');
          resetBtn.type = 'button';
          resetBtn.addEventListener('click', () => {
            updateStoreFromDialog({ tidy: { foldedExtensions: [], pinnedExtensions: [] } });
          });
          extHeadActions.append(resetBtn);
        }
        if (!isAllVisible && extEntries.length > 0) {
          const showAllExtBtn = el('button', 'stm-text-btn', '全部外露');
          showAllExtBtn.type = 'button';
          showAllExtBtn.addEventListener('click', () => {
            const allBuiltinKeys = extEntries
              .filter(e => !e.defaultVisible)
              .map(e => e.key);
            updateStoreFromDialog({
              tidy: { foldedExtensions: [], pinnedExtensions: allBuiltinKeys },
            });
          });
          extHeadActions.append(showAllExtBtn);
        }
        extHeadActions.hidden = extHeadActions.childNodes.length === 0;
      };
      syncExtHeadActions();
      container.append(extHeadRow);

      if (extEntries.length === 0) {
        const emptyGroup = el('div', 'stm-settings-group');
        emptyGroup.append(
          el(
            'div',
            'stm-empty-hint-row',
            '暂未在拼图扩展面板中检测到其他扩展条目（请先打开一次酒馆拼图扩展面板或稍后刷新重试）。',
          ),
        );
        container.append(emptyGroup);
      } else {
        const primaryExts = extEntries.filter(e => e.defaultVisible);
        const builtinExts = extEntries.filter(e => !e.defaultVisible);

        const appendExtSwitches = (list, targetGroup) => {
          for (const entry of list) {
            const isOutside = entry.defaultVisible
              ? !foldedSet.has(entry.key)
              : pinnedSet.has(entry.key);
            targetGroup.append(
              makeSwitchRow({
                helpKey: '',
                icon: '',
                title: entry.label,
                checked: isOutside,
                onChange: keepOutside => {
                  const latest = store.get().tidy || {};
                  if (entry.defaultVisible) {
                    const nextFolded = new Set(latest.foldedExtensions || []);
                    if (keepOutside) nextFolded.delete(entry.key);
                    else nextFolded.add(entry.key);
                    updateStoreFromDialog({ tidy: { foldedExtensions: [...nextFolded] } }, { reRender: false });
                  } else {
                    const nextPinned = new Set(latest.pinnedExtensions || []);
                    if (keepOutside) nextPinned.add(entry.key);
                    else nextPinned.delete(entry.key);
                    updateStoreFromDialog({ tidy: { pinnedExtensions: [...nextPinned] } }, { reRender: false });
                  }
                  syncExtHeadActions();
                },
              }),
            );
          }
        };

        if (primaryExts.length > 0) {
          if (builtinExts.length > 0) {
            container.append(el('div', 'stm-settings-subhead stm-tidy-ext-cat', '常用与第三方扩展'));
          }
          const primaryGroup = el('div', 'stm-settings-group');
          appendExtSwitches(primaryExts, primaryGroup);
          container.append(primaryGroup);
        }

        if (builtinExts.length > 0) {
          if (primaryExts.length > 0) {
            container.append(el('div', 'stm-settings-subhead stm-tidy-ext-cat', '酒馆内置低频模块（默认已收纳）'));
          }
          const builtinGroup = el('div', 'stm-settings-group');
          appendExtSwitches(builtinExts, builtinGroup);
          container.append(builtinGroup);
        }
      }
    }
  }

  function readBookshelfAppearance() {
    const handle = moduleBridge?.getRegisteredHandle?.('yantai-bookshelf');
    let raw = null;
    if (handle && typeof handle.getAppearance === 'function') {
      try {
        raw = handle.getAppearance();
      } catch {
        raw = null;
      }
    }
    if (!raw) {
      const ctx = getContext?.();
      raw = ctx?.extensionSettings?.jingdu_bookshelf?.appearance || {};
    }
    const src = raw && typeof raw === 'object' ? raw : {};
    const pickBool = (val, fb) => (typeof val === 'boolean' ? val : fb);
    return {
      desktopCols: [0, 3, 4, 5, 6].includes(Number(src.desktopCols))
        ? Number(src.desktopCols)
        : BOOKSHELF_APPEARANCE_DEFAULTS.desktopCols,
      mobileCols: [2, 3].includes(Number(src.mobileCols))
        ? Number(src.mobileCols)
        : BOOKSHELF_APPEARANCE_DEFAULTS.mobileCols,
      coverRatio: ['3:4', '1:1'].includes(src.coverRatio)
        ? src.coverRatio
        : BOOKSHELF_APPEARANCE_DEFAULTS.coverRatio,
      cardRadius: [0, 5, 10, 16].includes(Number(src.cardRadius))
        ? Number(src.cardRadius)
        : BOOKSHELF_APPEARANCE_DEFAULTS.cardRadius,
      toolStyle: ['pill', 'bare', 'mini'].includes(src.toolStyle)
        ? src.toolStyle
        : BOOKSHELF_APPEARANCE_DEFAULTS.toolStyle,
      showPin: pickBool(src.showPin, BOOKSHELF_APPEARANCE_DEFAULTS.showPin),
      showFavorite: pickBool(src.showFavorite, BOOKSHELF_APPEARANCE_DEFAULTS.showFavorite),
      showCrop: pickBool(src.showCrop, BOOKSHELF_APPEARANCE_DEFAULTS.showCrop),
      showGallery: pickBool(src.showGallery, BOOKSHELF_APPEARANCE_DEFAULTS.showGallery),
      showSaveCount: pickBool(src.showSaveCount, BOOKSHELF_APPEARANCE_DEFAULTS.showSaveCount),
      showTags: pickBool(src.showTags, BOOKSHELF_APPEARANCE_DEFAULTS.showTags),
      showBottomBar: pickBool(src.showBottomBar, BOOKSHELF_APPEARANCE_DEFAULTS.showBottomBar),
      directOpenLatest: pickBool(src.directOpenLatest, BOOKSHELF_APPEARANCE_DEFAULTS.directOpenLatest),
    };
  }

  function writeBookshelfAppearance(patch) {
    const handle = moduleBridge?.getRegisteredHandle?.('yantai-bookshelf');
    if (handle && typeof handle.updateAppearance === 'function') {
      try {
        handle.updateAppearance(patch);
        render();
        return;
      } catch {
        // fallback to direct extensionSettings write
      }
    }
    const ctx = getContext?.();
    if (ctx?.extensionSettings && typeof ctx.extensionSettings === 'object') {
      if (
        !ctx.extensionSettings.jingdu_bookshelf ||
        typeof ctx.extensionSettings.jingdu_bookshelf !== 'object'
      ) {
        ctx.extensionSettings.jingdu_bookshelf = {};
      }
      const prev = readBookshelfAppearance();
      ctx.extensionSettings.jingdu_bookshelf.appearance =
        patch === null ? { ...BOOKSHELF_APPEARANCE_DEFAULTS } : { ...prev, ...patch };
      ctx.saveSettingsDebounced?.();
      globalThis.dispatchEvent?.(new CustomEvent('yantai:bookshelf:appearance-updated'));
    }
    render();
  }

  function renderBookshelfSubView(container) {
    const doc = globalThis.document;
    const app = readBookshelfAppearance();
    const isCustomized = Object.keys(BOOKSHELF_APPEARANCE_DEFAULTS).some(
      k => app[k] !== BOOKSHELF_APPEARANCE_DEFAULTS[k],
    );

    const navRow = el('div', 'stm-subview-bar');
    const backBtn = el('button', 'stm-subview-back-btn');
    backBtn.type = 'button';
    backBtn.append(createIconNode(doc, 'back', 'stm-row-icon'), el('span', '', '返回扩展功能'));
    backBtn.addEventListener('click', () => {
      activeSubView = '';
      expandedHelpKey = '';
      render();
    });
    navRow.append(backBtn, el('strong', 'stm-subview-title', '角色书架设置'));
    if (isCustomized) {
      const resetBtn = el('button', 'stm-text-btn stm-bs-reset-btn', '恢复默认');
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', () => {
        writeBookshelfAppearance(null);
      });
      navRow.append(resetBtn);
    }
    container.append(navRow);

    const makeOptionRow = ({ title, keyName, options, currentVal }) => {
      const card = el('div', 'stm-switch-card is-compact stm-bs-opt-card');
      const row = el('div', 'stm-bs-opt-row');
      row.append(el('span', 'stm-bs-opt-title', title));
      const pills = el('div', 'stm-bs-pills');
      pills.setAttribute('role', 'radiogroup');
      pills.setAttribute('aria-label', title);
      for (const opt of options) {
        const selected = currentVal === opt.value;
        const btn = el('button', `stm-bs-pill${selected ? ' is-active' : ''}`, opt.label);
        btn.type = 'button';
        btn.dataset.bsKey = keyName;
        btn.dataset.bsVal = String(opt.value);
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', String(selected));
        btn.addEventListener('click', () => {
          if (currentVal === opt.value) return;
          writeBookshelfAppearance({ [keyName]: opt.value });
        });
        pills.append(btn);
      }
      row.append(pills);
      card.append(row);
      return card;
    };

    container.append(el('div', 'stm-settings-subhead', '卡片尺寸与外观'));
    const layoutGroup = el('div', 'stm-settings-group');
    layoutGroup.append(
      makeOptionRow({
        title: '手机端每行',
        keyName: 'mobileCols',
        options: BOOKSHELF_MOBILE_COL_OPTS,
        currentVal: app.mobileCols,
      }),
      makeOptionRow({
        title: '电脑端每行',
        keyName: 'desktopCols',
        options: BOOKSHELF_DESKTOP_COL_OPTS,
        currentVal: app.desktopCols,
      }),
      makeOptionRow({
        title: '封面比例',
        keyName: 'coverRatio',
        options: BOOKSHELF_RATIO_OPTS,
        currentVal: app.coverRatio,
      }),
      makeOptionRow({
        title: '卡片圆角',
        keyName: 'cardRadius',
        options: BOOKSHELF_RADIUS_OPTS,
        currentVal: app.cardRadius,
      }),
    );
    container.append(layoutGroup);

    container.append(el('div', 'stm-settings-subhead', '封面右上角操作按钮'));
    const toolsGroup = el('div', 'stm-settings-group');
    toolsGroup.append(
      makeOptionRow({
        title: '按钮样式',
        keyName: 'toolStyle',
        options: BOOKSHELF_TOOL_STYLE_OPTS,
        currentVal: app.toolStyle,
      }),
      makeSwitchRow({
        helpKey: 'bs_show_pin',
        icon: 'pin',
        title: '置顶按钮',
        desc: '在角色封面右上角显示图钉按钮，点一下即可置顶到书架最前（全部按钮均可自由关闭，零遮挡纯享画册）。',
        checked: app.showPin,
        onChange: val => writeBookshelfAppearance({ showPin: val }),
      }),
      makeSwitchRow({
        helpKey: 'bs_show_fav',
        icon: 'star',
        title: '收藏按钮',
        desc: '在角色封面右上角显示星标收藏按钮，方便配合书架顶部「收藏」筛选页签快速定位常玩角色。',
        checked: app.showFavorite,
        onChange: val => writeBookshelfAppearance({ showFavorite: val }),
      }),
      makeSwitchRow({
        helpKey: 'bs_show_crop',
        icon: 'sliders',
        title: '调整封面（裁剪焦点）',
        desc: '默认关闭保持画面简洁；开启后会在封面右上角出现裁剪图标，可直接拖拽调整人物上下左右构图焦点，或替换角色卡原始封面图。',
        checked: app.showCrop,
        onChange: val => writeBookshelfAppearance({ showCrop: val }),
      }),
      makeSwitchRow({
        helpKey: 'bs_show_gallery',
        icon: 'image',
        title: '多封面图库与轮换',
        desc: '默认关闭；开启后会在封面右上角出现图库图标，直接在首页就能为角色上传多张立绘并开启「回首页随机轮换」（与伴侣角色档案 100% 互通，传完图可随时关掉此按钮，轮换照常生效）。',
        checked: app.showGallery,
        onChange: val => writeBookshelfAppearance({ showGallery: val }),
      }),
    );
    container.append(toolsGroup);

    container.append(el('div', 'stm-settings-subhead', '卡片信息显示'));
    const metaGroup = el('div', 'stm-settings-group');
    metaGroup.append(
      makeSwitchRow({
        helpKey: 'bs_show_count',
        icon: 'layers',
        title: '封面左下角「存档数」',
        desc: '关闭后隐藏封面左下角的存档数小标签，画面更干净。',
        checked: app.showSaveCount,
        onChange: val => writeBookshelfAppearance({ showSaveCount: val }),
      }),
      makeSwitchRow({
        helpKey: 'bs_show_tags',
        icon: 'fold',
        title: '角色标签行（Tags）',
        desc: '关闭后隐藏角色名下方的标签简介行，卡片更紧凑清爽。',
        checked: app.showTags,
        onChange: val => writeBookshelfAppearance({ showTags: val }),
      }),
      makeSwitchRow({
        helpKey: 'bs_show_bottom',
        icon: 'book',
        title: '底部时间与「打开」栏',
        desc: '关闭后隐藏卡片底部的最近游玩时间与「打开」分隔栏；配合隐藏标签行即可切换为极简画册墙。',
        checked: app.showBottomBar,
        onChange: val => writeBookshelfAppearance({ showBottomBar: val }),
      }),
    );
    container.append(metaGroup);

    container.append(el('div', 'stm-settings-subhead', '打开方式'));
    const behaviorGroup = el('div', 'stm-settings-group');
    behaviorGroup.append(
      makeSwitchRow({
        helpKey: 'bs_direct_open_latest',
        icon: 'chat',
        title: '点击卡片直接进入最新存档',
        desc: '默认关闭（点卡片先弹出存档列表）；开启后点卡片直接续聊最新存档（未聊过的新卡自动进入开场白），偶尔想切换其他存档时点封面左下角「存档数」标签即可查看全部存档。',
        checked: app.directOpenLatest,
        onChange: val => writeBookshelfAppearance({ directOpenLatest: val }),
      }),
    );
    container.append(behaviorGroup);

    container.append(
      el(
        'p',
        'stm-ver-foot-hint',
        '全部书架设置均实时生效、无需刷新页面，仅影响展示样式与打开方式，绝不修改角色卡文件与聊天存档。',
      ),
    );
  }

  function readEchoesSettings() {
    const handle = moduleBridge?.getRegisteredHandle?.('yantai-echoes');
    let raw = null;
    if (handle && typeof handle.getSettings === 'function') {
      try {
        raw = handle.getSettings();
      } catch {
        raw = null;
      }
    }
    if (!raw) {
      const ctx = getContext?.();
      raw = ctx?.extensionSettings?.yantai_echoes || {};
    }
    const src = raw && typeof raw === 'object' ? raw : {};
    const pickBool = (val, fb) => (typeof val === 'boolean' ? val : fb);
    const pickInt = (val, allowed, fb) => {
      const n = Math.round(Number(val));
      return allowed.includes(n) ? n : fb;
    };
    return {
      enabled: pickBool(src.enabled, ECHOES_SETTINGS_DEFAULTS.enabled),
      enableHistoricalSwipes: pickBool(src.enableHistoricalSwipes, ECHOES_SETTINGS_DEFAULTS.enableHistoricalSwipes),
      directRerollOnRightArrow: pickBool(src.directRerollOnRightArrow, ECHOES_SETTINGS_DEFAULTS.directRerollOnRightArrow),
      skipHiddenOnNativeSwipe: pickBool(src.skipHiddenOnNativeSwipe, ECHOES_SETTINGS_DEFAULTS.skipHiddenOnNativeSwipe),
      rescueOnRegenerate: pickBool(src.rescueOnRegenerate, ECHOES_SETTINGS_DEFAULTS.rescueOnRegenerate),
      autoRetryEnabled: pickBool(src.autoRetryEnabled, ECHOES_SETTINGS_DEFAULTS.autoRetryEnabled),
      autoRetryOnEmpty: pickBool(src.autoRetryOnEmpty, ECHOES_SETTINGS_DEFAULTS.autoRetryOnEmpty),
      autoRetryMinChars: pickInt(src.autoRetryMinChars, [0, 12, 30, 80], ECHOES_SETTINGS_DEFAULTS.autoRetryMinChars),
      autoRetryOnTruncated: pickBool(src.autoRetryOnTruncated, ECHOES_SETTINGS_DEFAULTS.autoRetryOnTruncated),
      autoRetryMustContain: String(src.autoRetryMustContain ?? '').trim().slice(0, 240),
      autoRetryMaxAttempts: pickInt(src.autoRetryMaxAttempts, [1, 2, 3, 5], ECHOES_SETTINGS_DEFAULTS.autoRetryMaxAttempts),
      autoRetryHideFailed: pickBool(src.autoRetryHideFailed, ECHOES_SETTINGS_DEFAULTS.autoRetryHideFailed),
      autoRetryDelayMs: Number.isFinite(Number(src.autoRetryDelayMs))
        ? Number(src.autoRetryDelayMs)
        : ECHOES_SETTINGS_DEFAULTS.autoRetryDelayMs,
    };
  }

  function writeEchoesSettings(patch, { rerender = true } = {}) {
    const handle = moduleBridge?.getRegisteredHandle?.('yantai-echoes');
    const prev = readEchoesSettings();
    const nextPatch =
      patch === null
        ? { ...ECHOES_SETTINGS_DEFAULTS, enabled: prev.enabled }
        : { ...patch };

    if (handle && typeof handle.updateSettings === 'function') {
      try {
        handle.updateSettings(nextPatch);
        if (rerender) render();
        return;
      } catch {
        // fallback to direct extensionSettings write
      }
    }
    const ctx = getContext?.();
    if (ctx?.extensionSettings && typeof ctx.extensionSettings === 'object') {
      if (
        !ctx.extensionSettings.yantai_echoes ||
        typeof ctx.extensionSettings.yantai_echoes !== 'object'
      ) {
        ctx.extensionSettings.yantai_echoes = {};
      }
      ctx.extensionSettings.yantai_echoes = {
        ...prev,
        ...nextPatch,
      };
      ctx.saveSettingsDebounced?.();
      globalThis.dispatchEvent?.(new CustomEvent('yantai:echoes:settings-updated'));
    }
    if (rerender) render();
  }

  function renderEchoesSubView(container) {
    const doc = globalThis.document;
    const cfg = readEchoesSettings();
    const compareKeys = [
      'enableHistoricalSwipes',
      'directRerollOnRightArrow',
      'skipHiddenOnNativeSwipe',
      'rescueOnRegenerate',
      'autoRetryEnabled',
      'autoRetryOnEmpty',
      'autoRetryMinChars',
      'autoRetryOnTruncated',
      'autoRetryMustContain',
      'autoRetryMaxAttempts',
      'autoRetryHideFailed',
    ];
    const isCustomized = compareKeys.some(k => cfg[k] !== ECHOES_SETTINGS_DEFAULTS[k]);

    const navRow = el('div', 'stm-subview-bar');
    const backBtn = el('button', 'stm-subview-back-btn');
    backBtn.type = 'button';
    backBtn.append(createIconNode(doc, 'back', 'stm-row-icon'), el('span', '', '返回扩展功能'));
    backBtn.addEventListener('click', () => {
      activeSubView = '';
      expandedHelpKey = '';
      render();
    });
    navRow.append(backBtn, el('strong', 'stm-subview-title', '重Roll助手设置'));
    if (isCustomized) {
      const resetBtn = el('button', 'stm-text-btn stm-bs-reset-btn', '恢复默认');
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', () => {
        writeEchoesSettings(null);
      });
      navRow.append(resetBtn);
    }
    container.append(navRow);

    const makeOptionRow = ({ title, keyName, options, currentVal }) => {
      const card = el('div', 'stm-switch-card is-compact stm-bs-opt-card');
      const row = el('div', 'stm-bs-opt-row');
      row.append(el('span', 'stm-bs-opt-title', title));
      const pills = el('div', 'stm-bs-pills');
      pills.setAttribute('role', 'radiogroup');
      pills.setAttribute('aria-label', title);
      for (const opt of options) {
        const selected = currentVal === opt.value;
        const btn = el('button', `stm-bs-pill${selected ? ' is-active' : ''}`, opt.label);
        btn.type = 'button';
        btn.dataset.echoesKey = keyName;
        btn.dataset.echoesVal = String(opt.value);
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', String(selected));
        btn.addEventListener('click', () => {
          if (currentVal === opt.value) return;
          writeEchoesSettings({ [keyName]: opt.value });
        });
        pills.append(btn);
      }
      row.append(pills);
      card.append(row);
      return card;
    };

    container.append(el('div', 'stm-settings-subhead', '回看与翻页行为'));
    const browseGroup = el('div', 'stm-settings-group');
    browseGroup.append(
      makeSwitchRow({
        helpKey: 'echoes_hist_swipes',
        icon: 'branch',
        title: '历史楼层保留右下角页码切换',
        desc: '在过往 AI 楼层右下角保留原生样式的 < 2/3 >，点击即可原地回看历史重 roll、收藏备注或开启新分支，不影响当前主线进度。',
        checked: cfg.enableHistoricalSwipes,
        onChange: val => writeEchoesSettings({ enableHistoricalSwipes: val }),
      }),
      makeSwitchRow({
        helpKey: 'echoes_direct_reroll',
        icon: 'refresh',
        title: '历史末页点右箭头 > 直接重 roll',
        desc: '默认关闭（先展开工具栏防误触）；开启后在历史楼层最后一页点 > 直接生成一条新可能。',
        checked: cfg.directRerollOnRightArrow,
        onChange: val => writeEchoesSettings({ directRerollOnRightArrow: val }),
      }),
      makeSwitchRow({
        helpKey: 'echoes_skip_hidden',
        icon: 'eye',
        title: '翻页自动跳过已隐藏条目',
        desc: '左右箭头自动跳过标为「已隐藏」的废条；若右侧全是隐藏条，点 > 会直接新 roll 下一条，不会原地死循环弹回；点工具栏「已隐藏」按钮随时可恢复。',
        checked: cfg.skipHiddenOnNativeSwipe,
        onChange: val => writeEchoesSettings({ skipHiddenOnNativeSwipe: val }),
      }),
      makeSwitchRow({
        helpKey: 'echoes_rescue_regen',
        icon: 'shield',
        title: '重新生成 (Regenerate) 防误删保护',
        desc: '点击菜单「重新生成」时自动抢救并保留本楼之前全部重 roll 记录、收藏与备注。',
        checked: cfg.rescueOnRegenerate,
        onChange: val => writeEchoesSettings({ rescueOnRegenerate: val }),
      }),
    );
    container.append(browseGroup);

    container.append(el('div', 'stm-settings-subhead', '空回 / 截断自动重 Roll'));
    const retryGroup = el('div', 'stm-settings-group');
    retryGroup.append(
      makeSwitchRow({
        helpKey: 'echoes_auto_retry',
        icon: 'sparkle',
        title: '空回 / 截断自动重 Roll',
        desc: '默认关闭。开启后仅对最新一条 AI 回复生效；用户手动点停止绝不触发，倒计时横条可随时点取消，并受下方最大重试次数封顶保护防耗额度。',
        checked: cfg.autoRetryEnabled,
        onChange: val => writeEchoesSettings({ autoRetryEnabled: val }),
      }),
    );

    if (cfg.autoRetryEnabled) {
      retryGroup.append(
        makeOptionRow({
          title: '单楼最多连续重试',
          keyName: 'autoRetryMaxAttempts',
          options: ECHOES_RETRY_ATTEMPT_OPTS,
          currentVal: cfg.autoRetryMaxAttempts,
        }),
        makeSwitchRow({
          helpKey: 'echoes_retry_empty',
          icon: 'book',
          title: '检测空回与过短正文',
          desc: '剥离思考块后若无正文，或正文有效字数低于下方阈值时自动重 Roll。',
          checked: cfg.autoRetryOnEmpty,
          onChange: val => writeEchoesSettings({ autoRetryOnEmpty: val }),
        }),
      );

      if (cfg.autoRetryOnEmpty) {
        retryGroup.append(
          makeOptionRow({
            title: '最少正文字数阈值',
            keyName: 'autoRetryMinChars',
            options: ECHOES_MIN_CHAR_OPTS,
            currentVal: cfg.autoRetryMinChars,
          }),
        );
      }

      retryGroup.append(
        makeSwitchRow({
          helpKey: 'echoes_retry_trunc',
          icon: 'layers',
          title: '检测疑似截断',
          desc: '自动识别未闭合思考块 / 代码块 / 折叠块，以及长正文末尾停在半截无标点词句。',
          checked: cfg.autoRetryOnTruncated,
          onChange: val => writeEchoesSettings({ autoRetryOnTruncated: val }),
        }),
        makeSwitchRow({
          helpKey: 'echoes_retry_hide',
          icon: 'fold',
          title: '自动隐藏废条',
          desc: '自动重 Roll 前顺手将空回/截断条目移入「已隐藏」，翻页更清爽且随时可在列表里找回。',
          checked: cfg.autoRetryHideFailed,
          onChange: val => writeEchoesSettings({ autoRetryHideFailed: val }),
        }),
      );

      const markerCard = el('div', 'stm-switch-card is-compact stm-bs-opt-card');
      const markerHead = el('div', 'stm-bs-opt-title', '必须包含的闭合尾标（选填）');
      const markerInput = el('input', 'stm-api-input stm-compact-input stm-echoes-marker-input');
      markerInput.type = 'text';
      markerInput.value = cfg.autoRetryMustContain;
      markerInput.placeholder = '例如：</content> 或 【状态栏】（逗号分隔，留空不限）';
      markerInput.addEventListener('change', () => {
        writeEchoesSettings({ autoRetryMustContain: markerInput.value.trim() }, { rerender: false });
      });
      markerCard.append(markerHead, markerInput);
      retryGroup.append(markerCard);
    }

    container.append(retryGroup);
    container.append(
      el(
        'p',
        'stm-ver-foot-hint',
        '全部重Roll助手设置均实时生效并与其独立设置页 100% 同步；自动重 Roll 仅在最新 AI 回复且未手动中止时触发。',
      ),
    );
  }

  function renderExperienceTab(container, current) {
    const doc = globalThis.document;
    const expGroup = el('div', 'stm-settings-group');
    expGroup.append(makeTopbarVisualSelector(current));

    const currentStep = Math.min(20, Math.max(1, Math.round(Number(current.floatCapsuleStepFloors) || 5)));
    const currentJumpMode = current.floatCapsuleJumpMode === 'latest_floor' ? 'latest_floor' : 'step';
    const absorbBottomOn = current.floatCapsuleAbsorbBottom !== false;
    const dragTuckOn = current.floatCapsuleDragTuck !== false;
    const floatCapsuleRow = makeSwitchRow({
      helpKey: 'float_capsule',
      icon: 'capsule',
      title: '悬浮快捷栏与底栏收纳',
      desc: '默认关闭；开启后在侧边展示一体拖动、视觉独立的轻盈小圆球（上翻 / 下翻支持自定义 1~20 楼步幅或一键「最新楼顶/底」直达；无收纳项时自动隐去中间收纳球，连戳两下浮出整场「到顶 / 到底」）。点右侧「设置」可单独关闭「自动收纳底栏外挂按钮」，仅保留侧边翻楼球而不触碰底栏美化按钮！',
      actionLabel: current.floatCapsuleEnabled ? (floatStepFoldOpen ? '收起' : '设置') : '',
      onAction: () => {
        floatStepFoldOpen = !floatStepFoldOpen;
        render();
      },
      checked: Boolean(current.floatCapsuleEnabled),
      onChange: val => {
        if (!val) floatStepFoldOpen = false;
        updateStoreFromDialog({ floatCapsuleEnabled: val });
      },
    });

    if (current.floatCapsuleEnabled && floatStepFoldOpen) {
      floatCapsuleRow.classList.add('is-fold-open');
      const stepFold = el('div', 'stm-native-bar-fold stm-float-step-fold');
      const stepHead = el('div', 'stm-float-step-head');
      stepHead.append(
        el('span', 'stm-float-step-label', '单次翻楼步幅'),
        el(
          'span',
          'stm-float-step-hint',
          currentJumpMode === 'latest_floor'
            ? '当前单点上键回最新一楼开头，下键回最新一楼底部（连点两下仍可整场到顶/到底）'
            : `当前每次上 / 下翻 ${currentStep} 楼（1~20 楼可调，也可切「最新楼顶/底」）`,
        ),
      );
      const stepCtrl = el('div', 'stm-float-step-controls');
      const pills = el('div', 'stm-float-step-pills');
      for (const presetStep of [1, 3, 5, 10]) {
        const isActiveStep = currentJumpMode === 'step' && currentStep === presetStep;
        const pill = el('button', `stm-float-step-pill${isActiveStep ? ' is-active' : ''}`, `${presetStep} 楼`);
        pill.type = 'button';
        pill.dataset.stepFloors = String(presetStep);
        pill.addEventListener('click', () => {
          if (currentJumpMode === 'step' && currentStep === presetStep) return;
          updateStoreFromDialog({ floatCapsuleJumpMode: 'step', floatCapsuleStepFloors: presetStep });
        });
        pills.append(pill);
      }
      const latestFloorPill = el(
        'button',
        `stm-float-mode-pill stm-float-latest-floor-pill${currentJumpMode === 'latest_floor' ? ' is-active' : ''}`,
        '最新楼顶/底',
      );
      latestFloorPill.type = 'button';
      latestFloorPill.dataset.jumpMode = 'latest_floor';
      latestFloorPill.title = '点上键直达最新一楼正文开头，点下键直达最新一楼底部（长回复阅读超顺手）';
      latestFloorPill.addEventListener('click', () => {
        if (currentJumpMode === 'latest_floor') return;
        updateStoreFromDialog({ floatCapsuleJumpMode: 'latest_floor' });
      });
      pills.append(latestFloorPill);

      const customWrap = el('label', 'stm-float-step-custom');
      const customInput = el('input', 'stm-float-step-input');
      customInput.type = 'number';
      customInput.min = '1';
      customInput.max = '20';
      customInput.step = '1';
      customInput.value = String(currentStep);
      customInput.setAttribute('aria-label', '自定义每次翻动楼层数');
      const commitCustomStep = () => {
        const parsed = Math.round(Number(customInput.value));
        const clamped = Number.isFinite(parsed) ? Math.min(20, Math.max(1, parsed)) : 5;
        customInput.value = String(clamped);
        if (currentJumpMode !== 'step' || clamped !== currentStep) {
          updateStoreFromDialog({ floatCapsuleJumpMode: 'step', floatCapsuleStepFloors: clamped });
        }
      };
      customInput.addEventListener('change', commitCustomStep);
      customInput.addEventListener('keydown', evt => {
        if (evt.key === 'Enter') {
          evt.preventDefault?.();
          commitCustomStep();
        }
      });
      customWrap.append(customInput, el('span', 'stm-float-step-unit', '楼'));
      stepCtrl.append(pills, customWrap);

      const absorbRow = el('div', 'stm-float-subswitch-row');
      const absorbCopy = el('div', 'stm-float-subswitch-copy');
      absorbCopy.append(
        el('span', 'stm-float-step-label', '收纳底栏外挂与快捷按钮'),
        el('span', 'stm-float-step-hint', '关掉后彻底不碰底栏，仅保留侧边翻楼球；开启后可在下方选择「自动全收」或「默认不收 · 按需挑收」'),
      );
      const absorbToggle = el('label', 'stm-switch-toggle-wrap');
      const absorbInput = el('input', 'stm-switch-input stm-float-absorb-input');
      absorbInput.type = 'checkbox';
      absorbInput.checked = absorbBottomOn;
      absorbInput.dataset.stmFloatAbsorbBottom = '1';
      absorbInput.setAttribute('aria-label', '收纳底栏外挂与快捷按钮');
      absorbInput.addEventListener('change', () => {
        updateStoreFromDialog({ floatCapsuleAbsorbBottom: absorbInput.checked });
      });
      absorbToggle.append(absorbInput, el('span', 'stm-switch-track'));
      absorbCopy.addEventListener('click', () => {
        absorbInput.checked = !absorbInput.checked;
        updateStoreFromDialog({ floatCapsuleAbsorbBottom: absorbInput.checked });
      });
      absorbRow.append(absorbCopy, absorbToggle);

      const currentBottomMode =
        current.floatCapsuleBottomMode === 'manual' ? 'manual' : 'auto';
      let bottomModeRow = null;
      if (absorbBottomOn) {
        bottomModeRow = el('div', 'stm-float-scale-row stm-float-bottom-mode-row');
        const bottomModeHead = el('div', 'stm-float-step-head');
        bottomModeHead.append(
          el('span', 'stm-float-step-label', '底栏收纳方式'),
          el(
            'span',
            'stm-float-step-hint',
            '选「按需挑收」后，角色卡底栏美化与快捷按钮默认全部保留原位，只在收纳仓点「+」收起你想收的那几个并永久记住',
          ),
        );
        const bottomModePills = el('div', 'stm-float-step-pills stm-float-bottom-mode-pills');
        for (const opt of [
          { id: 'auto', label: '自动全收' },
          { id: 'manual', label: '默认不收 · 按需挑收' },
        ]) {
          const pill = el(
            'button',
            `stm-float-bottom-mode-pill${currentBottomMode === opt.id ? ' is-active' : ''}`,
            opt.label,
          );
          pill.type = 'button';
          pill.dataset.bottomMode = opt.id;
          pill.setAttribute('aria-pressed', String(currentBottomMode === opt.id));
          pill.addEventListener('click', () => {
            if (currentBottomMode === opt.id) return;
            updateStoreFromDialog({ floatCapsuleBottomMode: opt.id });
          });
          bottomModePills.append(pill);
        }
        bottomModeRow.append(bottomModeHead, bottomModePills);
      }

      const dragTuckRow = el('div', 'stm-float-subswitch-row');
      const dragTuckCopy = el('div', 'stm-float-subswitch-copy');
      dragTuckCopy.append(
        el('span', 'stm-float-step-label', '拖动小挂件靠近自动收纳'),
        el('span', 'stm-float-step-hint', '关掉后拖动其他悬浮球路过圆球不会误吸，仍可在收纳仓内手动收起或放出'),
      );
      const dragTuckToggle = el('label', 'stm-switch-toggle-wrap');
      const dragTuckInput = el('input', 'stm-switch-input stm-float-drag-tuck-input');
      dragTuckInput.type = 'checkbox';
      dragTuckInput.checked = dragTuckOn;
      dragTuckInput.dataset.stmFloatDragTuck = '1';
      dragTuckInput.setAttribute('aria-label', '拖动小挂件靠近自动收纳');
      dragTuckInput.addEventListener('change', () => {
        updateStoreFromDialog({ floatCapsuleDragTuck: dragTuckInput.checked });
      });
      dragTuckToggle.append(dragTuckInput, el('span', 'stm-switch-track'));
      dragTuckCopy.addEventListener('click', () => {
        dragTuckInput.checked = !dragTuckInput.checked;
        updateStoreFromDialog({ floatCapsuleDragTuck: dragTuckInput.checked });
      });
      dragTuckRow.append(dragTuckCopy, dragTuckToggle);

      const currentPopoverScale = current.floatPopoverScale || 'follow';
      const scaleRow = el('div', 'stm-float-scale-row');
      const scaleHead = el('div', 'stm-float-step-head');
      scaleHead.append(
        el('span', 'stm-float-step-label', '收纳仓大小'),
        el('span', 'stm-float-step-hint', '默认跟随「面板字号」；平板或大屏可单独调大，文字与点按区同步放大'),
      );
      const scalePills = el('div', 'stm-float-step-pills stm-float-scale-pills');
      for (const opt of [
        { id: 'follow', label: '跟随' },
        { id: 'lg', label: '偏大' },
        { id: 'xl', label: '大号' },
      ]) {
        const pill = el(
          'button',
          `stm-float-scale-pill${currentPopoverScale === opt.id ? ' is-active' : ''}`,
          opt.label,
        );
        pill.type = 'button';
        pill.dataset.popoverScale = opt.id;
        pill.setAttribute('aria-pressed', String(currentPopoverScale === opt.id));
        pill.addEventListener('click', () => {
          if (currentPopoverScale === opt.id) return;
          updateStoreFromDialog({ floatPopoverScale: opt.id });
        });
        scalePills.append(pill);
      }
      scaleRow.append(scaleHead, scalePills);

      const currentVisualStyle =
        current.floatCapsuleVisualStyle === 'pill' ||
        current.floatCapsuleVisualStyle === 'dot' ||
        current.floatCapsuleVisualStyle === 'drawer'
          ? current.floatCapsuleVisualStyle
          : 'orb';
      const styleRow = el('div', 'stm-float-scale-row stm-float-visual-style-row');
      const styleHead = el('div', 'stm-float-step-head');
      styleHead.append(
        el('span', 'stm-float-step-label', '悬浮栏外观样式'),
        el(
          'span',
          'stm-float-step-hint',
          '按喜好切换侧边悬浮球与收纳栏形态（冰透圆球 / 磨砂胶囊 / 贴边微点 / 贴边抽屉：平时贴边收起，轻点拉出）',
        ),
      );
      const stylePills = el('div', 'stm-float-step-pills stm-float-style-pills');
      for (const opt of [
        { id: 'orb', label: '冰透圆球' },
        { id: 'pill', label: '磨砂胶囊' },
        { id: 'dot', label: '贴边微点' },
        { id: 'drawer', label: '贴边抽屉' },
      ]) {
        const pill = el(
          'button',
          `stm-float-style-pill${currentVisualStyle === opt.id ? ' is-active' : ''}`,
          opt.label,
        );
        pill.type = 'button';
        pill.dataset.visualStyle = opt.id;
        pill.setAttribute('aria-pressed', String(currentVisualStyle === opt.id));
        pill.addEventListener('click', () => {
          if (currentVisualStyle === opt.id) return;
          updateStoreFromDialog({ floatCapsuleVisualStyle: opt.id });
        });
        stylePills.append(pill);
      }
      styleRow.append(styleHead, stylePills);

      stepFold.append(
        stepHead,
        stepCtrl,
        absorbRow,
        ...(bottomModeRow ? [bottomModeRow] : []),
        dragTuckRow,
        styleRow,
        scaleRow,
      );
      floatCapsuleRow.append(stepFold);
    }

    const cflCfg = current.contextFloorLimit || {};
    const activeChatKey = getContextLimitChatKey(getContext?.());
    const effectiveCfl = resolveEffectiveContextLimit(cflCfg, activeChatKey);
    const cflBadge = effectiveCfl.enabled
      ? effectiveCfl.isChatOverride
        ? `本对话 ${effectiveCfl.keepLast} 楼`
        : `保留 ${effectiveCfl.keepLast} 楼`
      : effectiveCfl.isChatOverride
        ? '本对话已豁免'
        : '';

    const moreHelpKey = 'experience_more_details';
    const isMoreHelpOpen = expandedHelpKey === moreHelpKey;
    const moreEntry = el(
      'div',
      `stm-shortcut-item is-compact stm-exp-more-entry${isMoreHelpOpen ? ' is-help-open' : ''}`,
    );
    const moreBar = el('div', 'stm-shortcut-bar stm-exp-more-bar');
    moreBar.setAttribute('role', 'button');
    moreBar.setAttribute('tabindex', '0');
    const moreCopy = el('div', 'stm-exp-more-copy');
    const moreHead = el('div', 'stm-switch-head');
    const moreActiveTags = [];
    if (current.autoScrollReplyTop) moreActiveTags.push('输出回楼顶');
    if (current.replySound?.enabled) moreActiveTags.push('完成提示音');
    if (current.confirmReroll) moreActiveTags.push('重Roll确认');
    if (current.keepAliveDuringGeneration) moreActiveTags.push('生成防断连');
    if (current.lockRootScroll) moreActiveTags.push('防底栏滑动');
    const moreBadgeText =
      moreActiveTags.length === 1
        ? `${moreActiveTags[0]}已开`
        : moreActiveTags.length > 1
          ? `${moreActiveTags.length} 项进阶已开`
          : '9 项细调';
    moreHead.append(
      createIconNode(doc, 'sliders', 'stm-row-icon'),
      el('strong', 'stm-switch-title', '更多聊天与阅读细节'),
      makeHelpTriggerButton(moreHelpKey, '更多聊天与阅读细节'),
      el('span', 'stm-badge', moreBadgeText),
    );
    moreCopy.append(
      moreHead,
      el('span', 'stm-exp-more-sub', '输出回楼顶 · 完成提示音 · 重Roll确认 · 生成防断连 · 楼层底部菜单 · 快捷发图 · 首页底栏 · 防键盘乱弹 · 防底栏滑动'),
    );
    moreBar.append(moreCopy, el('span', 'stm-shortcut-arrow', '›'));
    const openMoreDetails = evt => {
      const target = evt?.target;
      if (target && typeof target.closest === 'function' && target.closest('.stm-help-btn')) {
        return;
      }
      activeSubView = 'experience_details';
      expandedHelpKey = '';
      render();
    };
    moreBar.addEventListener('click', openMoreDetails);
    moreBar.addEventListener('keydown', evt => {
      if (evt.key === 'Enter' || evt.key === ' ') {
        evt.preventDefault?.();
        openMoreDetails();
      }
    });
    moreEntry.append(moreBar);
    if (isMoreHelpOpen) {
      moreEntry.append(
        el(
          'div',
          'stm-switch-help-pop',
          '收纳 8 项进阶细节开关（输出完自动回楼顶、重Roll 生成前二次确认、生成中后台防断连、楼层底部操作与右上角铅笔、底栏快捷发图、首页隐藏底栏、移动端防键盘乱弹、锁定页面防底栏滑动）；默认都已配成最顺手的状态，平时无需折腾，需要时点进来微调即可。',
        ),
      );
    }

    const pureReadingAaSubRow = current.tapPureReading
      ? makeSwitchRow({
          helpKey: 'pure_reading_show_aa_pill',
          icon: 'typography',
          title: '全屏时显示右下角 Aa 按钮',
          desc: '进入轻触正文全屏后，是否在右下角保留半透明「Aa」悬浮球（方便不退出全屏调排版）；觉得挡字时关掉即可彻底净空，轻点正文退出全屏仍可随时从顶栏打开 Aa。',
          checked: current.pureReadingShowAaPill !== false,
          onChange: val => {
            updateStoreFromDialog({ pureReadingShowAaPill: val });
          },
        })
      : null;
    if (pureReadingAaSubRow) {
      pureReadingAaSubRow.classList.add('stm-sub-switch-row');
    }

    expGroup.append(
      floatCapsuleRow,
      makeSwitchRow({
        helpKey: 'tap_pure_reading',
        icon: 'spark',
        title: '轻触正文全屏',
        desc: '阅读时轻点正文空白或普通文字，顶栏与底栏输入区丝滑隐去进入纯享全屏；再点一下立即恢复（默认关闭防误触，自动避开划词、滚动与按钮）。',
        checked: current.tapPureReading,
        onChange: val => {
          updateStoreFromDialog({ tapPureReading: val });
        },
      }),
      ...(pureReadingAaSubRow ? [pureReadingAaSubRow] : []),
      makeTurboEngineCard(current),
      makeSwitchRow({
        helpKey: 'context_floor_limit',
        icon: 'eyeoff',
        title: '限制发给 AI 楼层（自动藏旧楼）',
        desc: '与上方「流畅渲染引擎」（只管画面防卡顿、不影响 AI 记忆）不同：默认关闭且不在三横菜单占位；开启后会限制发给 AI 的上下文层数（超出保留数的旧楼自动设为酒馆原生隐藏省 Token，默认保护第 0 楼开场白，绝不删存档）并同步在底栏「☰ 三横」亮出快捷入口。点右侧「设置」也可随时按单对话独立调整、立即整理或一键恢复全部可见。',
        badgeText: cflBadge,
        actionLabel: typeof onOpenContextLimit === 'function' ? '设置' : '',
        onAction: () => {
          close();
          onOpenContextLimit?.();
        },
        checked: Boolean(cflCfg.enabled),
        onChange: val => {
          if (!val) {
            // 关闭总开关时一并停用所有单对话的自动隐藏覆盖项，避免「关了总开关、本对话却仍在暗中自动藏旧楼」
            const curOverrides = cflCfg.chatOverrides && typeof cflCfg.chatOverrides === 'object'
              ? cflCfg.chatOverrides
              : {};
            const nextOverrides = {};
            for (const [k, ov] of Object.entries(curOverrides)) {
              if (!ov || typeof ov !== 'object') continue;
              nextOverrides[k] = ov.enabled ? { ...ov, enabled: false } : ov;
            }
            updateStoreFromDialog({
              contextFloorLimit: { enabled: false, chatOverrides: nextOverrides },
            });
            const chatNow = Array.isArray(getContext?.()?.chat) ? getContext().chat : [];
            const hasRestorableHidden = chatNow.some(m => m?.is_system && !m?.extra?.uses_system_ui);
            if (hasRestorableHidden) {
              toastMessage(
                '已关闭自动藏旧楼；若需放出此前已隐藏的旧楼，点右侧「设置 → 恢复全部可见」即可一键恢复',
                'info',
              );
            }
            return;
          }
          updateStoreFromDialog({ contextFloorLimit: { enabled: true } });
        },
      }),
      moreEntry,
    );
    container.append(expGroup);
  }

  function renderExperienceDetailsSubView(container, current) {
    const doc = globalThis.document;
    const navRow = el('div', 'stm-subview-bar');
    const backBtn = el('button', 'stm-subview-back-btn');
    backBtn.type = 'button';
    backBtn.append(createIconNode(doc, 'back', 'stm-row-icon'), el('span', '', '返回体验优化'));
    backBtn.addEventListener('click', () => {
      activeSubView = '';
      expandedHelpKey = '';
      render();
    });
    navRow.append(backBtn, el('strong', 'stm-subview-title', '聊天与阅读细节'));
    container.append(navRow);

    container.append(el('div', 'stm-settings-subhead is-first', '生成与阅读习惯'));
    const readGroup = el('div', 'stm-settings-group');
    const rsCfg = current.replySound || {
      enabled: false,
      tone: 'chime',
      repeat: 1,
      volume: 140,
      onlyWhenHidden: false,
      customSource: 'none',
      customName: '',
      customUrl: '',
    };
    const replySoundOn = Boolean(rsCfg.enabled);
    const rsRepeat = rsCfg.repeat === 2 || rsCfg.repeat === 3 ? rsCfg.repeat : 1;
    const hasCustomReady =
      rsCfg.customSource === 'local' ||
      (rsCfg.customSource === 'url' && Boolean(String(rsCfg.customUrl || '').trim()));
    const replySoundRow = makeSwitchRow({
      helpKey: 'reply_sound',
      icon: 'volume',
      title: 'AI 回复完成提示音',
      desc: '默认关闭；开启后每次 AI 回复生成完毕自动播放提示音。内置 6 款音色（含八音盒、清扬铃韵等更长旋律），支持 1～3 遍连响防走神错过、自定义上传本地音频或直链 URL，以及最高 200% 音量增幅；未开启时零后台音频开销。',
      actionLabel: replySoundOn ? (replySoundFoldOpen ? '收起' : '设置') : '',
      onAction: () => {
        replySoundFoldOpen = !replySoundFoldOpen;
        render();
      },
      checked: replySoundOn,
      onChange: val => {
        replySoundFoldOpen = Boolean(val);
        updateStoreFromDialog({ replySound: { enabled: val } });
        if (val) {
          onPreviewReplySound?.({ tone: rsCfg.tone, volume: rsCfg.volume, repeat: rsRepeat });
        } else {
          onStopReplySound?.();
        }
      },
    });

    if (replySoundOn && replySoundFoldOpen) {
      replySoundRow.classList.add('is-fold-open');
      const rsFold = el('div', 'stm-native-bar-fold stm-float-step-fold stm-reply-sound-fold');

      const toneHead = el('div', 'stm-float-step-row');
      toneHead.append(el('span', 'stm-float-step-label', '提示音色（点选即时试听）'));
      const tonePills = el('div', 'stm-float-side-pills stm-reply-sound-tones');
      for (const td of REPLY_SOUND_TONE_OPTIONS) {
        const pill = el(
          'button',
          `stm-mini-pill stm-reply-sound-tone-pill${rsCfg.tone === td.id ? ' is-active' : ''}`,
          td.label,
        );
        pill.type = 'button';
        pill.dataset.replySoundTone = td.id;
        pill.setAttribute('aria-pressed', String(rsCfg.tone === td.id));
        pill.addEventListener('click', () => {
          updateStoreFromDialog({ replySound: { tone: td.id } });
          const liveRs = store.get()?.replySound || rsCfg;
          const liveHasCustom =
            liveRs.customSource === 'local' ||
            (liveRs.customSource === 'url' && Boolean(String(liveRs.customUrl || '').trim()));
          if (td.id !== 'custom' || liveHasCustom) {
            onPreviewReplySound?.({
              tone: td.id,
              volume: liveRs.volume ?? rsCfg.volume,
              repeat: liveRs.repeat ?? rsRepeat,
            });
          }
        });
        tonePills.append(pill);
      }
      toneHead.append(tonePills);

      let customBox = null;
      if (rsCfg.tone === 'custom') {
        customBox = el('div', 'stm-reply-sound-custom-box');
        const statusRow = el('div', 'stm-reply-sound-custom-head');
        const statusLabel =
          rsCfg.customSource === 'local'
            ? `已载入本地音频：${rsCfg.customName || '自定义提示音'}`
            : rsCfg.customSource === 'url' && rsCfg.customUrl
              ? `已绑定直链：${rsCfg.customName || rsCfg.customUrl}`
              : '尚未导入自定义音频（未导入前暂回退内置风铃）';
        statusRow.append(el('span', 'stm-reply-sound-custom-status', statusLabel));

        const customActs = el('div', 'stm-reply-sound-custom-actions');
        const uploadLabel = el(
          'label',
          'stm-mini-pill is-accent stm-reply-sound-upload-label',
        );
        const fileInput = el('input', 'stm-cw-visually-hidden-file stm-reply-sound-file-input');
        fileInput.type = 'file';
        fileInput.accept = 'audio/*,.mp3,.wav,.ogg,.m4a,.flac,.aac,.webm';
        fileInput.addEventListener('change', async () => {
          const picked = fileInput.files?.[0];
          fileInput.value = '';
          if (!picked) return;
          const saved = await saveCustomReplySoundBlob(picked, { name: picked.name });
          if (!saved?.ok) {
            if (saved?.reason === 'too_large') {
              const mb = Math.round((MAX_CUSTOM_REPLY_SOUND_BYTES / (1024 * 1024)) * 10) / 10;
              toastMessage(`提示音文件请控制在 ${mb}MB 以内（建议剪短至 10 秒内）`, 'warning');
            } else {
              toastMessage('读取本地音频文件失败，请确认文件未损坏', 'error');
            }
            return;
          }
          updateStoreFromDialog({
            replySound: {
              tone: 'custom',
              customSource: 'local',
              customName: saved.name,
              customUrl: '',
            },
          });
          toastMessage(`已导入自定义提示音「${saved.name}」`, 'success');
          const liveRs = store.get()?.replySound || rsCfg;
          onPreviewReplySound?.({
            tone: 'custom',
            volume: liveRs.volume ?? rsCfg.volume,
            repeat: liveRs.repeat ?? rsRepeat,
          });
        });
        uploadLabel.append(
          el('span', '', rsCfg.customSource === 'local' ? '更换本地音频' : '上传本地音频'),
          fileInput,
        );
        customActs.append(uploadLabel);

        if (hasCustomReady) {
          const clearBtn = el('button', 'stm-mini-pill stm-reply-sound-clear-btn', '清除');
          clearBtn.type = 'button';
          clearBtn.addEventListener('click', async () => {
            onStopReplySound?.();
            await deleteCustomReplySoundBlob();
            updateStoreFromDialog({
              replySound: {
                customSource: 'none',
                customName: '',
                customUrl: '',
              },
            });
            toastMessage('已清除自定义提示音', 'info');
          });
          customActs.append(clearBtn);
        }
        statusRow.append(customActs);

        const urlRow = el('div', 'stm-reply-sound-url-row');
        const urlInput = el('input', 'stm-api-input stm-compact-input stm-reply-sound-url-input');
        urlInput.type = 'url';
        urlInput.placeholder = '或粘贴音频直链 URL（如 https://...mp3 / .wav）';
        urlInput.value = rsCfg.customUrl || '';
        const urlApplyBtn = el('button', 'stm-mini-pill stm-reply-sound-url-apply-btn', '应用直链');
        urlApplyBtn.type = 'button';
        urlApplyBtn.addEventListener('click', async () => {
          const rawUrl = String(urlInput.value || '').trim();
          if (!rawUrl || !/^(?:https?:\/\/|\/(?!\/))/i.test(rawUrl)) {
            toastMessage('请输入以 http://、https:// 或 / 开头的音频直链', 'warning');
            return;
          }
          await deleteCustomReplySoundBlob();
          const tailName = decodeURIComponent(rawUrl.split('?')[0].split('/').pop() || '外链提示音').slice(0, 60);
          updateStoreFromDialog({
            replySound: {
              tone: 'custom',
              customSource: 'url',
              customName: tailName || '外链提示音',
              customUrl: rawUrl,
            },
          });
          toastMessage('已应用自定义提示音直链', 'success');
          const liveRs = store.get()?.replySound || rsCfg;
          onPreviewReplySound?.({
            tone: 'custom',
            volume: liveRs.volume ?? rsCfg.volume,
            repeat: liveRs.repeat ?? rsRepeat,
          });
        });
        urlRow.append(urlInput, urlApplyBtn);

        customBox.append(
          statusRow,
          urlRow,
          el(
            'div',
            'stm-float-step-hint',
            '支持 MP3 / WAV / OGG / M4A（本地上传上限 5MB，存本机浏览器不占酒馆配置；单次最长播放 10 秒防误传整首歌）。',
          ),
        );
      }

      const repeatRow = el('div', 'stm-float-step-row stm-reply-sound-repeat-row');
      repeatRow.append(el('span', 'stm-float-step-label', '响铃遍数（怕走神可设连响）'));
      const repeatPills = el('div', 'stm-float-side-pills');
      for (const repCount of [1, 2, 3]) {
        const rBtn = el(
          'button',
          `stm-mini-pill stm-reply-sound-repeat-pill${rsRepeat === repCount ? ' is-active' : ''}`,
          `${repCount} 遍`,
        );
        rBtn.type = 'button';
        rBtn.dataset.replySoundRepeat = String(repCount);
        rBtn.setAttribute('aria-pressed', String(rsRepeat === repCount));
        rBtn.addEventListener('click', () => {
          updateStoreFromDialog({ replySound: { repeat: repCount } });
          const liveRs = store.get()?.replySound || rsCfg;
          onPreviewReplySound?.({
            tone: liveRs.tone || rsCfg.tone,
            volume: liveRs.volume ?? rsCfg.volume,
            repeat: repCount,
          });
        });
        repeatPills.append(rBtn);
      }
      repeatRow.append(repeatPills);

      const volRow = el('div', 'stm-float-step-row stm-reply-sound-vol-row');
      const volLabel = el('span', 'stm-float-step-label', `音量增幅：${rsCfg.volume}%`);
      const volSlider = el('input', 'stm-float-step-slider stm-reply-sound-vol-slider');
      volSlider.type = 'range';
      volSlider.min = '20';
      volSlider.max = '200';
      volSlider.step = '10';
      volSlider.value = String(rsCfg.volume);
      volSlider.setAttribute('aria-label', '提示音音量百分比');
      volSlider.addEventListener('input', () => {
        volLabel.textContent = `音量增幅：${volSlider.value}%`;
      });
      volSlider.addEventListener('change', () => {
        const nextVol = Math.min(200, Math.max(20, Math.round(Number(volSlider.value) || 140)));
        updateStoreFromDialog({ replySound: { volume: nextVol } }, { reRender: false });
        const liveRs = store.get()?.replySound || rsCfg;
        onPreviewReplySound?.({
          tone: liveRs.tone || rsCfg.tone,
          volume: nextVol,
          repeat: liveRs.repeat ?? rsRepeat,
        });
      });
      const testBtn = el('button', 'stm-mini-pill stm-reply-sound-preview-btn', '试听');
      testBtn.type = 'button';
      testBtn.title = '立即播放当前音色、遍数与音量';
      testBtn.addEventListener('click', () => {
        const liveRs = store.get()?.replySound || rsCfg;
        onPreviewReplySound?.({
          tone: liveRs.tone,
          volume: liveRs.volume,
          repeat: liveRs.repeat ?? rsRepeat,
        });
      });
      const stopBtn = el('button', 'stm-mini-pill stm-reply-sound-stop-btn', '停止');
      stopBtn.type = 'button';
      stopBtn.title = '立即停止当前试听声音';
      stopBtn.addEventListener('click', () => {
        onStopReplySound?.();
      });
      volRow.append(volLabel, volSlider, testBtn, stopBtn);

      const hiddenRow = el('div', 'stm-float-subswitch-row');
      const hiddenCopy = el('div', 'stm-float-subswitch-copy');
      hiddenCopy.append(
        el('span', 'stm-float-step-label', '仅切出页面时提醒'),
        el('span', 'stm-float-step-hint', '开启后只有切到其他标签页/窗口时才响；关闭则每次回复完成都响'),
      );
      const hiddenToggle = el('label', 'stm-switch-toggle-wrap');
      const hiddenInput = el('input', 'stm-switch-input stm-reply-sound-hidden-input');
      hiddenInput.type = 'checkbox';
      hiddenInput.checked = Boolean(rsCfg.onlyWhenHidden);
      hiddenInput.setAttribute('aria-label', '仅切出页面时播放回复完成提示音');
      hiddenInput.addEventListener('change', () => {
        updateStoreFromDialog({ replySound: { onlyWhenHidden: hiddenInput.checked } });
      });
      hiddenToggle.append(hiddenInput, el('span', 'stm-switch-track'));
      hiddenCopy.addEventListener('click', () => {
        hiddenInput.checked = !hiddenInput.checked;
        updateStoreFromDialog({ replySound: { onlyWhenHidden: hiddenInput.checked } });
      });
      hiddenRow.append(hiddenCopy, hiddenToggle);

      const noteEl = el(
        'div',
        'stm-float-step-hint stm-reply-sound-hint',
        '内置音色与本地上传音频超过 100% 会柔和限幅提亮清晰度；手机若彻底切去后台刷全屏视频受系统限制可能静音，前台、分屏或电脑端后台标签页均可清晰提醒。',
      );
      rsFold.append(toneHead);
      if (customBox) rsFold.append(customBox);
      rsFold.append(repeatRow, volRow, hiddenRow, noteEl);
      replySoundRow.append(rsFold);
    }

    readGroup.append(
      makeSwitchRow({
        helpKey: 'auto_scroll_reply_top',
        icon: 'topjump',
        title: '输出完自动回楼顶',
        desc: '默认关闭；开启后每当 AI 回复生成完成（含重Roll / 续写），自动平滑滚回本条最新回复的正文开头，读长回复不用再手动往上翻（自动跳过后台静默生成、短回复与正在上翻看旧楼的场景）。',
        checked: Boolean(current.autoScrollReplyTop),
        onChange: val => {
          updateStoreFromDialog({ autoScrollReplyTop: val });
        },
      }),
      replySoundRow,
      makeSwitchRow({
        helpKey: 'confirm_reroll',
        icon: 'spark',
        title: '重Roll 生成前二次确认',
        desc: '默认关闭；开启后在最新一条 AI 回复的末页右滑或点击「>」即将真正发起新一次重Roll 生成前弹出轻量二次确认，避免手机滑屏误触白烧 Token（左右翻看已有分支如 1/3 → 2/3、开场白切换以及自动重Roll 均不打扰；也可在 Aa 面板底部快捷开关）。',
        checked: Boolean(current.confirmReroll),
        onChange: val => {
          updateStoreFromDialog({ confirmReroll: val });
        },
      }),
      makeSwitchRow({
        helpKey: 'keep_alive_during_generation',
        icon: 'bolt',
        title: '生成中后台防断连',
        desc: '默认关闭；开启后仅在 AI 正在生成期间启动轻量静音音频保活与防息屏，降低手机浏览器切出去回消息或等待长回复时断流的概率，生成结束立即自动释放（零待机耗电、不与背景音乐冲突）。注：属于纯前端轻量保活，若手机系统直接强杀整个浏览器进程仍无法继续。',
        checked: Boolean(current.keepAliveDuringGeneration),
        onChange: val => {
          updateStoreFromDialog({ keepAliveDuringGeneration: val });
        },
      }),
    );
    container.append(readGroup);

    container.append(el('div', 'stm-settings-subhead', '对话交互与底栏细节'));
    const interactGroup = el('div', 'stm-settings-group');

    const floorBottomOn = current.floorActionsBottom !== false;
    const floorActionsRow = makeSwitchRow({
      helpKey: 'floor_actions_bottom',
      icon: 'more',
      title: '楼层底部操作与人话菜单',
      desc: '将每条消息顶部的「··· / 编辑」与长段编辑保存栏挪至楼层底部，点开「···」以清晰中文菜单展示（开新分支、保存此楼、隐藏、删除）并自动收起原生低频图标；点右侧「设置」可选同时保留右上角编辑小铅笔。',
      actionLabel: floorBottomOn ? (floorActionsFoldOpen ? '收起' : '设置') : '',
      onAction: () => {
        floorActionsFoldOpen = !floorActionsFoldOpen;
        render();
      },
      checked: floorBottomOn,
      onChange: val => {
        if (!val) floorActionsFoldOpen = false;
        updateStoreFromDialog({ floorActionsBottom: val });
      },
    });

    if (floorBottomOn && floorActionsFoldOpen) {
      floorActionsRow.classList.add('is-fold-open');
      const floorFold = el('div', 'stm-native-bar-fold stm-float-step-fold');
      const keepTopRow = el('div', 'stm-float-subswitch-row');
      keepTopRow.style.borderTop = '0';
      keepTopRow.style.paddingTop = '0';
      keepTopRow.style.marginTop = '0';
      const keepTopCopy = el('div', 'stm-float-subswitch-copy');
      keepTopCopy.append(
        el('span', 'stm-float-step-label', '同时保留右上角原版编辑铅笔'),
        el('span', 'stm-float-step-hint', '开启后每楼右上角与右下角都会显示小铅笔，跳楼落到楼顶时也能随手点编辑'),
      );
      const keepTopToggle = el('label', 'stm-switch-toggle-wrap');
      const keepTopInput = el('input', 'stm-switch-input stm-floor-keep-top-edit-input');
      keepTopInput.type = 'checkbox';
      keepTopInput.checked = Boolean(current.floorKeepTopEdit);
      keepTopInput.dataset.stmFloorKeepTopEdit = '1';
      keepTopInput.setAttribute('aria-label', '同时保留右上角原版编辑铅笔');
      keepTopInput.addEventListener('change', () => {
        updateStoreFromDialog({ floorKeepTopEdit: keepTopInput.checked });
      });
      keepTopToggle.append(keepTopInput, el('span', 'stm-switch-track'));
      keepTopCopy.addEventListener('click', () => {
        keepTopInput.checked = !keepTopInput.checked;
        updateStoreFromDialog({ floorKeepTopEdit: keepTopInput.checked });
      });
      keepTopRow.append(keepTopCopy, keepTopToggle);
      floorFold.append(keepTopRow);
      floorActionsRow.append(floorFold);
    }

    interactGroup.append(
      floorActionsRow,
      makeSwitchRow({
        helpKey: 'chat_image_button',
        icon: 'image',
        title: '底栏快捷发图与表情包',
        desc: '在聊天输入框右下角嵌入低调半透明图片图标（零挤占打字宽度；支持手机大图自动瘦身防 413 报错，并自动开启底层识图）。',
        checked: current.chatImageButton,
        onChange: val => {
          updateStoreFromDialog({ chatImageButton: val });
        },
      }),
      makeSwitchRow({
        helpKey: 'hide_home_composer',
        icon: 'eyeoff',
        title: '首页隐藏底部输入栏',
        desc: '默认开启，在角色书架首页隐藏酒馆原生底部输入栏，画面更清爽；若习惯在书架首页点击底部魔法棒菜单或输入指令，关闭即可恢复显示（注：若所用第三方美化主题自身隐藏了首页输入栏，仍以美化样式为准）。',
        checked: current.hideHomeComposer !== false,
        onChange: val => {
          updateStoreFromDialog({ hideHomeComposer: val });
          const ctx = getContext?.();
          const bs = ctx?.extensionSettings?.yantai_bookshelf;
          if (bs && typeof bs === 'object') {
            bs.hideHomeComposer = Boolean(val);
            ctx?.saveSettingsDebounced?.();
          }
          const bsCheck = doc.getElementById?.('jd-bookshelf-hide-composer-check');
          if (bsCheck && bsCheck.checked !== Boolean(val)) {
            bsCheck.checked = Boolean(val);
          }
        },
      }),
      makeSwitchRow({
        helpKey: 'mobile_keyboard_guard',
        icon: 'shield',
        title: '移动端防键盘乱弹',
        desc: '仅在手机/平板触控端生效（电脑端零影响）：发消息、点重生成/继续或刚切进新聊天时，拦截酒馆原生自动抢焦点代码，防止软键盘刚收起又反复弹跳；手指亲点输入框依然瞬时秒弹。',
        checked: current.mobileKeyboardGuard !== false,
        onChange: val => {
          updateStoreFromDialog({ mobileKeyboardGuard: val });
        },
      }),
      makeSwitchRow({
        helpKey: 'lock_root_scroll',
        icon: 'shield',
        title: '锁定页面防底栏滑动',
        desc: '默认关闭；当第三方扩展的悬浮或快捷面板溢出撑高页面、导致拖动底栏时整页跟着上下平移时，开启此项可锁定根页面纵向滚动并自动归零偏移（在可移动 UI、原版首页以及手机浮层软键盘打字时自动放行；日常若希望安卓浏览器上滑自动隐藏地址栏则保持关闭即可）。',
        checked: Boolean(current.lockRootScroll),
        onChange: val => {
          updateStoreFromDialog({ lockRootScroll: val });
        },
      }),
    );
    container.append(interactGroup);
    container.append(
      el(
        'p',
        'stm-ver-foot-hint',
        '这里的细节开关默认均已调至最顺手的推荐状态，平时无需折腾，按个人习惯随时微调即可。',
      ),
    );
  }

  function renderComponentsTab(container, current) {
    const doc = globalThis.document;
    const suiteBusy = Boolean(suiteCoordinator?.isBusy?.());

    const charLibOn = current.modules.charLibrary !== false;
    const chatArchiveOn = current.modules.chatArchive !== false;
    const musicOn = Boolean(current.modules.musicPlayer);
    const ghostpenOn = isGhostpenEnabled();
    const ghostpenReady = Boolean(
      globalThis.__yantaiGhostpen?.open ||
        ['ready', 'outdated'].includes(suiteCoordinator?.getCompanionStatus?.('ghostpen')?.status),
    );
    const contextLensOn = current.modules.contextLens !== false;
    const contextLensReady = Boolean(
      moduleBridge?.getRegisteredHandle?.('st-context-lens')?.open ||
        doc?.getElementById?.('scl-wand-entry') ||
        ['ready', 'outdated'].includes(suiteCoordinator?.getCompanionStatus?.('contextLens')?.status),
    );
    const gamesOn = isMiniGamesEnabled(current);

    // 顶部视觉重点：左右双主卡「角色卡库 ｜ 存档管理」
    const heroGrid = el('div', 'stm-comp-hero-grid');
    const buildHeroCard = ({
      cardClass,
      icon,
      title,
      sub,
      checked,
      canOpen,
      onOpen,
      onToggle,
    }) => {
      const card = el('div', `stm-comp-hero-card ${cardClass}${checked ? ' is-on' : ' is-off'}`);
      const top = el('div', 'stm-comp-hero-top');
      const head = el('div', 'stm-comp-hero-head');
      head.append(
        createIconNode(doc, icon, 'stm-comp-hero-icon'),
        el('strong', 'stm-switch-title stm-comp-hero-title', title),
      );
      const toggleLabel = el('label', 'stm-switch-toggle-wrap');
      const input = el('input', 'stm-switch-input');
      input.type = 'checkbox';
      input.checked = Boolean(checked);
      input.setAttribute('aria-label', title);
      input.addEventListener('change', () => {
        onToggle(input.checked);
      });
      toggleLabel.append(input, el('span', 'stm-switch-track'));
      top.append(head, toggleLabel);

      const descEl = el('div', 'stm-comp-hero-sub', sub);

      const foot = el('div', 'stm-comp-hero-foot');
      const openBtn = el(
        'button',
        'stm-row-inline-btn stm-comp-hero-open-btn',
        canOpen ? '打开 ›' : '已关闭',
      );
      openBtn.type = 'button';
      openBtn.disabled = !canOpen;
      openBtn.addEventListener('click', evt => {
        evt.stopPropagation();
        if (canOpen) onOpen();
      });
      foot.append(openBtn);

      card.addEventListener('click', evt => {
        const t = evt.target;
        if (t && typeof t.closest === 'function' && t.closest('label, input, button')) return;
        if (canOpen) onOpen();
      });

      card.append(top, descEl, foot);
      return card;
    };

    heroGrid.append(
      buildHeroCard({
        cardClass: 'stm-comp-hero-charlib',
        icon: 'archive',
        title: '角色卡库',
        sub: '多层文件夹逛卡、预览与批量归类',
        checked: charLibOn,
        canOpen: Boolean(charLibOn && current.shellEnabled),
        onOpen: handleOpenCharLibraryFromSettings,
        onToggle: val => {
          updateStoreFromDialog({ modules: { charLibrary: val } });
          installFallbackEntries();
        },
      }),
      buildHeroCard({
        cardClass: 'stm-comp-hero-archive',
        icon: 'bookmark',
        title: '存档管理',
        sub: '置顶常用档、支线备注、跨卡切档与导出',
        checked: chatArchiveOn,
        canOpen: Boolean(chatArchiveOn && current.shellEnabled),
        onOpen: handleOpenChatArchiveFromSettings,
        onToggle: val => {
          updateStoreFromDialog({ modules: { chatArchive: val } });
          installFallbackEntries();
        },
      }),
    );
    container.append(heroGrid);

    // 紧接角色卡库与存档管理下方的通栏直达卡：美化管理
    const activeThemeLabel = getActiveHostThemeName(getContext) || '';
    const canOpenThemeStudio = Boolean(current.shellEnabled);
    const themeBanner = el(
      'div',
      `stm-comp-theme-banner${canOpenThemeStudio ? ' is-on' : ' is-off'}`,
    );
    const themeLeft = el('div', 'stm-comp-theme-left');
    const themeHead = el('div', 'stm-comp-theme-head');
    themeHead.append(
      createIconNode(doc, 'palette', 'stm-comp-hero-icon'),
      el('strong', 'stm-switch-title stm-comp-hero-title', '美化管理'),
    );
    if (activeThemeLabel) {
      themeHead.append(el('span', 'stm-comp-theme-cur', `当前：${activeThemeLabel}`));
    }
    themeLeft.append(
      themeHead,
      el('div', 'stm-comp-theme-sub', '装前冲突体检、分组整理、脚本联动与角色写美化'),
    );
    const themeEnterBtn = el(
      'button',
      'stm-row-inline-btn stm-comp-theme-enter-btn',
      canOpenThemeStudio ? '进入 ›' : '已关闭',
    );
    themeEnterBtn.type = 'button';
    themeEnterBtn.disabled = !canOpenThemeStudio;
    themeEnterBtn.addEventListener('click', evt => {
      evt.stopPropagation();
      if (canOpenThemeStudio) handleOpenThemeStudioFromSettings();
    });
    themeBanner.addEventListener('click', evt => {
      const t = evt.target;
      if (t && typeof t.closest === 'function' && t.closest('button')) return;
      if (canOpenThemeStudio) handleOpenThemeStudioFromSettings();
    });
    themeBanner.append(themeLeft, themeEnterBtn);
    container.append(themeBanner);

    const auxGroup = el('div', 'stm-settings-group');

    auxGroup.append(
      // 1. 界面整理与低频收纳
      makeSwitchRow({
        helpKey: 'aux_tidy',
        icon: 'fold',
        title: '界面整理与低频收纳',
        desc: '自动净化扩展面板与三横菜单低频项，点「设置」可按需勾选隐藏底栏魔法棒里的冗余插件入口（仅隐藏入口、绝不关停插件）。',
        actionLabel: '设置',
        onAction: () => {
          activeSubView = 'tidy';
          expandedHelpKey = '';
          render();
        },
        checked: current.tidy?.enabled !== false,
        onChange: val => {
          updateStoreFromDialog({ tidy: { enabled: val } });
        },
      }),
      // 2. 角色卡展示首页
      makeSwitchRow({
        helpKey: 'mod_bookshelf',
        icon: 'shelf',
        title: '角色卡展示首页',
        desc: '首页展示 3:4 竖版角色卡画册、分类文件夹与多存档管理；点「设置」可自定义每行卡片数量、圆角、右上角裁剪/多封面按钮与卡片精简显示；关闭后保留酒馆原版主页。',
        actionLabel: current.modules.bookshelf !== false ? '设置' : '',
        onAction: () => {
          activeSubView = 'bookshelf';
          expandedHelpKey = '';
          render();
        },
        badgeText: resolveCompanionBadge('bookshelf', current, suiteBusy),
        checked: current.modules.bookshelf !== false,
        onChange: val => {
          void toggleCompanionModule('bookshelf', val);
        },
      }),
      // 3. 记忆插件
      makeSwitchRow({
        helpKey: 'mod_memory',
        icon: 'memory',
        title: '记忆插件',
        desc: '平时无感、默认关闭且零拦截；开启后每 3 轮自动总结剧情生成独立世界书，长对话不忘设定且随时可查。',
        actionLabel: '设置',
        onAction: () => {
          void handleOpenMemorySettings();
        },
        badgeText: resolveCompanionBadge('memory', current, suiteBusy),
        checked: Boolean(current.modules.memory),
        onChange: val => {
          void toggleCompanionModule('memory', val);
        },
      }),
      // 4. Token 查看器
      makeSwitchRow({
        helpKey: 'mod_context_lens',
        icon: 'search',
        title: 'Token 查看器',
        desc: '0 费用发前预检当前上下文构成（预设 / 角色卡 / 世界书 / 历史对话 / 人设与扩展）、实时排查前缀缓存断点，并支持对高占用条目一键关闭、世界书蓝转绿或跳转楼层；平时零存在感、零聊天屏占用。',
        actionLabel: contextLensOn && contextLensReady ? '打开' : '',
        onAction: contextLensOn && contextLensReady ? handleOpenContextLensFromSettings : null,
        badgeText: resolveCompanionBadge('contextLens', current, suiteBusy),
        checked: contextLensOn,
        onChange: val => {
          void toggleCompanionModule('contextLens', val);
        },
      }),
      // 5. 替笔（AI 扮演 User）
      makeSwitchRow({
        helpKey: 'mod_ghostpen',
        icon: 'edit',
        title: '替笔（AI 扮演 User）',
        desc: '根据当前上下文与你的历史输入语感，模仿玩家口吻一键拟写下一段 RP 回复（支持可拖动浮窗选稿、打字满宽展开开关与伴侣副 API 通道；未安装时拨开开关即可按需一键安装）。',
        actionLabel: ghostpenOn && ghostpenReady ? '打开' : '',
        onAction: ghostpenOn && ghostpenReady ? handleOpenGhostpenFromSettings : null,
        badgeText: resolveCompanionBadge('ghostpen', current, suiteBusy),
        checked: ghostpenOn,
        onChange: val => {
          void toggleCompanionModule('ghostpen', val);
        },
      }),
      // 6. 重Roll回看加强
      makeSwitchRow({
        helpKey: 'mod_echoes',
        icon: 'branch',
        title: '重Roll回看加强',
        desc: '默认关闭保持楼层极简；开启后可在消息楼层底部随时回看历史重Roll、收藏备注、分叉支线，点「设置」可配置空回/截断自动重 Roll 等规则。',
        actionLabel: current.modules.echoes ? '设置' : '',
        onAction: () => {
          activeSubView = 'echoes';
          expandedHelpKey = '';
          render();
        },
        badgeText: resolveCompanionBadge('echoes', current, suiteBusy),
        checked: Boolean(current.modules.echoes),
        onChange: val => {
          void toggleCompanionModule('echoes', val);
        },
      }),
      // 7. 候场小游戏
      makeSwitchRow({
        helpKey: 'mod_mini_games',
        icon: 'gamepad',
        title: '候场小游戏',
        desc: '默认关闭零打扰；开启后进入角色对话即可在顶栏（插头 / 扩展图标旁）看到游戏手柄图标，点击呼出轻量可拖拽小游戏浮窗（内置 2048、飞鸟、羊了个羊、无限五子棋）；点「设置」可勾选隐藏任意内置游戏，或通过开放 HTML 沙箱口子导入自己用 AI 写的 DIY 小游戏。',
        actionLabel: '设置',
        onAction: () => {
          activeSubView = 'games';
          gamesAddFormOpen = false;
          gamesUrlFormOpen = false;
          expandedHelpKey = '';
          render();
        },
        checked: gamesOn,
        onChange: val => {
          toggleMiniGamesEnabled(current, val);
        },
      }),
      // 8. 背景音乐
      makeSwitchRow({
        helpKey: 'mod_music_player',
        icon: 'music',
        title: '背景音乐',
        desc: '默认关闭；开启后在侧边悬浮球里多露一枚小巧的音符键（未开悬浮球时可从底栏魔法棒或点此处「打开」控制）。内置 4 款 0KB 离线白噪音，支持导入本地音频、粘贴直链与给角色卡绑定专属 BGM。',
        actionLabel: musicOn && current.shellEnabled ? '打开' : '',
        onAction: musicOn && current.shellEnabled ? handleOpenMusicFromSettings : null,
        checked: musicOn,
        onChange: val => {
          if (!val) {
            onPauseMusic?.();
          }
          updateStoreFromDialog({ modules: { musicPlayer: val } });
          installFallbackEntries();
        },
      }),
    );
    container.append(auxGroup);

    if (suiteCoordinator) {
      const auditState = suiteCoordinator.getAuditState?.();
      const missingItems = (auditState?.companions || []).filter(
        c => !c.optional && c.status === 'missing',
      );

      if (suiteBusy) {
        const banner = el('div', 'stm-suite-banner');
        banner.append(
          createIconNode(doc, 'refresh', 'stm-row-icon'),
          el('span', 'stm-suite-banner-text', suiteCoordinator.getBusyLabel?.() || '正在同步砚台配套组件…'),
        );
        container.append(banner);
      } else if (missingItems.length > 0) {
        const banner = el('div', 'stm-suite-banner');
        banner.append(
          createIconNode(doc, 'download', 'stm-row-icon'),
          el(
            'span',
            'stm-suite-banner-text',
            `尚有 ${missingItems.length} 项配套组件未安装（${missingItems.map(i => i.displayName.replace(/^砚台\s*·\s*/, '')).join(' / ')}）`,
          ),
        );
        const fixBtn = el('button', 'stm-pill-btn stm-suite-banner-btn', '一键补齐套件');
        fixBtn.type = 'button';
        fixBtn.addEventListener('click', async () => {
          await suiteCoordinator.installCompanions({ forceReinstall: true });
          render();
        });
        banner.append(fixBtn);
        container.append(banner);
      }
    }
  }

  function makeNativeShortcutRow(
    doc,
    { key, drawerId, icon, title, desc, trailingActionNode = null, extraDrawerNode = null },
  ) {
    const helpKey = `native_${key}`;
    const isHelpOpen = expandedHelpKey === helpKey;
    const wrap = el('div', `stm-shortcut-item is-compact${isHelpOpen ? ' is-help-open' : ''}`);

    const mainBar = el('div', 'stm-shortcut-bar');
    const head = el('div', 'stm-switch-head');
    head.append(
      createIconNode(doc, icon, 'stm-row-icon'),
      el('strong', 'stm-switch-title', title),
      makeHelpTriggerButton(helpKey, title),
    );
    if (trailingActionNode) {
      head.append(trailingActionNode);
    }
    mainBar.append(head, el('span', 'stm-shortcut-arrow', '›'));
    mainBar.addEventListener('click', evt => {
      const target = evt.target;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('.stm-help-btn, .stm-helper-install-btn, .stm-companion-theme-btn')
      ) {
        return;
      }
      close();
      openNativeDrawer(drawerId, { getContext });
      onAfterOpenNativeDrawer?.();
    });

    wrap.append(mainBar);
    if (extraDrawerNode) {
      wrap.append(extraDrawerNode);
    }
    if (isHelpOpen) {
      wrap.append(el('div', 'stm-switch-help-pop', desc));
    }
    return wrap;
  }

  function makeTakeoverNativeRow(doc, current, item, { extraActionBtn = null, suiteBusy = false } = {}) {
    const helpKey = `takeover_${item.key}`;
    const isHelpOpen = expandedHelpKey === helpKey;
    const checked = Boolean(current.modules?.[item.moduleKey]);
    const badgeText = item.isCompanionPlugin
      ? resolveCompanionBadge(item.moduleKey, current, suiteBusy)
      : '';
    const card = el(
      'div',
      `stm-switch-card is-compact stm-takeover-row${isHelpOpen ? ' is-help-open' : ''}`,
    );

    const bar = el('div', 'stm-switch-bar');
    const jumpZone = el('div', 'stm-switch-head stm-native-jump-zone');
    jumpZone.title = `点击进入酒馆原版「${item.title}」抽屉`;
    jumpZone.append(
      createIconNode(doc, item.icon, 'stm-row-icon'),
      el('strong', 'stm-switch-title', item.title),
      makeHelpTriggerButton(helpKey, item.title),
      el('span', 'stm-native-enter-hint', '进入原版 ›'),
    );
    if (badgeText) {
      jumpZone.append(el('span', 'stm-chip stm-row-status-chip', badgeText));
    }
    if (extraActionBtn) {
      jumpZone.append(extraActionBtn);
    }

    jumpZone.addEventListener('click', evt => {
      const target = evt.target;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('.stm-help-btn')
      ) {
        return;
      }
      close();
      if (item.isCompanionPlugin && checked) {
        const handle = moduleBridge?.getRegisteredHandle?.(item.registryId || item.moduleKey);
        if (typeof handle?.openNative === 'function') {
          void Promise.resolve(handle.openNative()).finally(() => {
            onAfterOpenNativeDrawer?.();
          });
          return;
        }
      }
      openNativeDrawer(item.drawerId, { getContext });
      onAfterOpenNativeDrawer?.();
    });

    const toggleLabel = el('label', 'stm-switch-toggle-wrap');
    toggleLabel.title = checked ? `当前默认打开伴侣版${item.title}（点击切换为原版）` : `当前默认打开原版${item.title}（点击开启伴侣版）`;
    const input = el('input', 'stm-switch-input');
    input.type = 'checkbox';
    input.checked = checked;
    input.addEventListener('change', () => {
      if (item.isCompanionPlugin) {
        void toggleCompanionModule(item.moduleKey, input.checked);
      } else {
        updateStoreFromDialog({ modules: { [item.moduleKey]: input.checked } });
      }
    });
    const slider = el('span', 'stm-switch-track');
    toggleLabel.append(input, slider);

    bar.append(jumpZone, toggleLabel);
    card.append(bar);

    if (isHelpOpen) {
      card.append(el('div', 'stm-switch-help-pop', item.desc));
    }
    return card;
  }

  function renderNativeTab(container, current) {
    const doc = globalThis.document;
    const thStatus = suiteCoordinator?.getTavernHelperStatus?.() || { status: 'unknown' };
    const suiteBusy = Boolean(suiteCoordinator?.isBusy?.());

    let helperActionBtn = null;
    if (thStatus.status === 'missing' || thStatus.status === 'host_disabled') {
      const btnText = suiteBusy
        ? '正在处理…'
        : thStatus.status === 'host_disabled'
          ? '酒馆助手已停用 · 一键开启'
          : '未装酒馆助手 · 一键安装';
      helperActionBtn = el('button', 'stm-pill-btn stm-helper-install-btn', btnText);
      helperActionBtn.type = 'button';
      helperActionBtn.disabled = suiteBusy;
      helperActionBtn.addEventListener('click', async evt => {
        evt.preventDefault();
        evt.stopPropagation();
        await suiteCoordinator?.installOrEnableTavernHelper?.();
        render();
      });
    }

    let extRowTrailingBtn = helperActionBtn;
    if (!extRowTrailingBtn) {
      extRowTrailingBtn = el('button', 'stm-pill-btn stm-ext-batch-shortcut-btn', '批量管理');
      extRowTrailingBtn.type = 'button';
      extRowTrailingBtn.title = '批量检查更新、批量更新、批量启停或批量卸载第三方扩展（合并刷新一次生效）';
      extRowTrailingBtn.addEventListener('click', evt => {
        evt.preventDefault();
        evt.stopPropagation();
        activeSubView = 'extensions';
        expandedHelpKey = '';
        extMgrUi.confirmDelete = false;
        regexMgrUi.confirmDelete = false;
        regexMgrUi.groupBoxOpen = false;
        void ensureExtMgrLoaded();
        void primeHostRegexEngineModule({ doc: globalThis.document, root: globalThis });
        render();
      });
    }

    const topShortcutGroup = el('div', 'stm-settings-group stm-shortcut-list');
    topShortcutGroup.append(
      makeNativeShortcutRow(doc, {
        key: 'theme',
        drawerId: 'user-settings-button',
        icon: 'palette',
        title: '用户设置与导入美化主题',
        desc: '打开酒馆原生用户设置与美化抽屉（导入主题、自定义 CSS、对话气泡与流式速度）；如需装前冲突体检、主题分组或切换内置《观月札记》，可在「配套组件 → 美化管理」中一站操作。',
      }),
      makeNativeShortcutRow(doc, {
        key: 'ext',
        drawerId: 'extensions-settings-button',
        icon: 'grid',
        title: '扩展程序、正则、酒馆助手',
        desc: '打开酒馆扩展管理抽屉（已按「正则 -> 酒馆助手 -> 快速回复 -> 第三方插件」置顶排好）。若玩前端美化角色卡，请确保已安装《酒馆助手》；点右侧「批量管理」可一次批量管理第三方扩展、全局/预设/局部正则与《酒馆助手》脚本。',
        trailingActionNode: extRowTrailingBtn,
      }),
      makeNativeShortcutRow(doc, {
        key: 'backgrounds',
        drawerId: 'backgrounds-button',
        icon: 'image',
        title: '背景图与原版背景库',
        desc: '打开酒馆原生「背景图（山景图标）」抽屉，可直接选用/上传原版背景、锁定当前聊天背景或管理原版背景合集；也可在「伴侣顶栏右侧图标设置」里将「原版背景」常驻顶栏。',
      }),
      makeNativeShortcutRow(doc, {
        key: 'format',
        drawerId: 'advanced-formatting-button',
        icon: 'code',
        title: '高级格式化与推理自动解析',
        desc: '打开酒馆原生「AI 回复格式化（A 图标）」抽屉，用于设置推理自动解析（Auto-Parse）、思维链自动展开与前缀/后缀、分词器与上下文模板。',
      }),
    );
    for (const extDrawer of discoverExternalTopbarDrawers(doc)) {
      topShortcutGroup.append(
        makeNativeShortcutRow(doc, {
          key: `ext_drawer_${extDrawer.id}`,
          drawerId: extDrawer.id,
          icon: extDrawer.icon,
          title: extDrawer.label,
          desc: extDrawer.desc,
        }),
      );
    }
    container.append(topShortcutGroup);

    container.append(el('div', 'stm-settings-subhead', '核心面板（按酒馆顶栏原序 · 点左进原版，右控伴侣版）'));
    const takeoverGroup = el('div', 'stm-settings-group');
    for (const item of CORE_TAKEOVER_ROWS) {
      takeoverGroup.append(makeTakeoverNativeRow(doc, current, item, { suiteBusy }));
    }
    container.append(takeoverGroup);
  }

  function renderSettingsTab(container, current) {
    const doc = globalThis.document;
    const footerGroup = el('div', 'stm-settings-group');

    const extBatchHelpKey = 'native_ext_batch_mgr';
    const isExtBatchHelpOpen = expandedHelpKey === extBatchHelpKey;
    const extBatchWrap = el(
      'div',
      `stm-shortcut-item is-compact${isExtBatchHelpOpen ? ' is-help-open' : ''}`,
    );
    const extBatchBar = el('div', 'stm-shortcut-bar stm-ext-batch-entry-bar');
    const extBatchHead = el('div', 'stm-switch-head');
    extBatchHead.append(
      createIconNode(doc, 'layers', 'stm-row-icon'),
      el('strong', 'stm-switch-title', '扩展、正则与脚本批量管理'),
      makeHelpTriggerButton(extBatchHelpKey, '扩展、正则与脚本批量管理'),
    );
    extBatchBar.append(extBatchHead, el('span', 'stm-shortcut-arrow', '›'));
    extBatchBar.addEventListener('click', evt => {
      const target = evt.target;
      if (target && typeof target.closest === 'function' && target.closest('.stm-help-btn')) {
        return;
      }
      activeSubView = 'extensions';
      expandedHelpKey = '';
      extMgrUi.confirmDelete = false;
      regexMgrUi.confirmDelete = false;
      regexMgrUi.groupBoxOpen = false;
      void ensureExtMgrLoaded();
      void primeHostRegexEngineModule({ doc: globalThis.document, root: globalThis });
      render();
    });
    extBatchWrap.append(extBatchBar);
    if (isExtBatchHelpOpen) {
      extBatchWrap.append(
        el(
          'div',
          'stm-switch-help-pop',
          '一键批量检查更新、批量更新、批量启停与批量卸载第三方扩展（绝不触碰酒馆系统内置扩展），并内置酒馆全局/预设/局部正则与《酒馆助手》脚本的批量启停、分组归档、导出与删除，全部单次合并保存不连环重载。',
        ),
      );
    }

    const versionHelpKey = 'native_version_mgr';
    const isVersionHelpOpen = expandedHelpKey === versionHelpKey;
    const versionWrap = el(
      'div',
      `stm-shortcut-item is-compact${isVersionHelpOpen ? ' is-help-open' : ''}`,
    );
    const versionBar = el('div', 'stm-shortcut-bar stm-version-entry-bar');
    const versionHead = el('div', 'stm-switch-head');
    versionHead.append(
      createIconNode(doc, 'refresh', 'stm-row-icon'),
      el('strong', 'stm-switch-title', '版本与更新'),
      el('span', 'stm-ver-pill', `v${stmVersion}`),
      makeHelpTriggerButton(versionHelpKey, '版本与更新'),
    );
    versionBar.append(versionHead, el('span', 'stm-shortcut-arrow', '›'));
    versionBar.addEventListener('click', evt => {
      const target = evt.target;
      if (target && typeof target.closest === 'function' && target.closest('.stm-help-btn')) {
        return;
      }
      activeSubView = 'version';
      expandedHelpKey = '';
      versionUi.pendingTarget = null;
      render();
    });
    versionWrap.append(versionBar);
    if (isVersionHelpOpen) {
      versionWrap.append(
        el(
          'div',
          'stm-switch-help-pop',
          '手动检查 SillyTavern 伴侣最新版、一键更新或回退至历史稳定版本。切换前会自动备份全部伴侣设置，角色卡与聊天存档完全不受影响。',
        ),
      );
    }

    const reloadHelpKey = 'native_manual_reload';
    const isReloadHelpOpen = expandedHelpKey === reloadHelpKey;
    const reloadWrap = el('div', `stm-shortcut-item is-compact${isReloadHelpOpen ? ' is-help-open' : ''}`);
    const reloadBar = el('div', 'stm-shortcut-bar stm-manual-reload-bar');
    const reloadHead = el('div', 'stm-switch-head');
    reloadHead.append(
      createIconNode(doc, 'refresh', 'stm-row-icon'),
      el('strong', 'stm-switch-title', '手动刷新页面'),
      makeHelpTriggerButton(reloadHelpKey, '手动刷新页面'),
    );
    const reloadBtn = el('button', 'stm-row-inline-btn stm-manual-reload-btn', '立即刷新');
    reloadBtn.type = 'button';
    reloadBtn.title = '重新加载酒馆页面（适合 iOS 添加到主屏幕隐藏地址栏时使用）';
    reloadBtn.addEventListener('click', evt => {
      evt.preventDefault();
      evt.stopPropagation();
      try {
        void getContext?.()?.saveSettings?.();
      } catch {
        // ignore
      }
      globalThis.location?.reload?.();
    });
    reloadBar.append(reloadHead, reloadBtn);
    reloadWrap.append(reloadBar);
    if (isReloadHelpOpen) {
      reloadWrap.append(
        el(
          'div',
          'stm-switch-help-pop',
          '一键重新加载当前酒馆页面：特别适合 iOS Safari「添加到主屏幕」隐藏地址栏后、或在扩展更新未自动重载时直接刷新，不用杀后台重进。',
        ),
      );
    }

    const diagHelpKey = 'native_diag_report';
    const isDiagHelpOpen = expandedHelpKey === diagHelpKey;
    const diagWrap = el('div', `stm-shortcut-item is-compact${isDiagHelpOpen ? ' is-help-open' : ''}`);
    const diagBar = el('div', 'stm-shortcut-bar stm-diag-copy-bar');
    const diagHead = el('div', 'stm-switch-head');
    diagHead.append(
      createIconNode(doc, 'copy', 'stm-row-icon'),
      el('strong', 'stm-switch-title', '排障与环境体检'),
      makeHelpTriggerButton(diagHelpKey, '排障与环境体检'),
    );
    const diagActions = el('div', 'stm-config-backup-actions');
    const viewDiagBtn = el('button', 'stm-row-inline-btn stm-diag-view-btn', '查看');
    viewDiagBtn.type = 'button';
    viewDiagBtn.title = '弹窗展开完整环境体检单文本，支持全选与手动拷贝（解决部分浏览器点复制无内容的问题）';
    viewDiagBtn.addEventListener('click', evt => {
      evt.preventDefault();
      evt.stopPropagation();
      if (suiteCoordinator?.viewDiagnosticReport) {
        void suiteCoordinator.viewDiagnosticReport();
      } else if (suiteCoordinator?.buildDiagnosticReport) {
        openDiagnosticCopyFallback(suiteCoordinator.buildDiagnosticReport(), {
          root: globalThis,
          notify: toastMessage,
          title: '环境体检单（可全选复制）',
          hint: '不含任何 API 密钥、角色名与聊天隐私；若直接点「复制」粘贴为空，长按或按 Ctrl+C 全选拷贝即可：',
          successMsg: '已复制环境体检单（不含任何密钥与聊天隐私），可直接粘贴反馈',
        });
      } else {
        toastMessage('环境体检模块准备中，请稍后再试', 'info');
      }
    });
    const copyDiagBtn = el('button', 'stm-row-inline-btn stm-diag-copy-btn', '复制');
    copyDiagBtn.type = 'button';
    copyDiagBtn.title = '一键复制当前环境体检单（不含任何 API 密钥、角色名与聊天隐私）';
    copyDiagBtn.addEventListener('click', evt => {
      evt.preventDefault();
      evt.stopPropagation();
      if (suiteCoordinator?.copyDiagnosticReport) {
        void suiteCoordinator.copyDiagnosticReport();
      } else {
        toastMessage('环境体检模块准备中，请稍后再试', 'info');
      }
    });
    diagActions.append(viewDiagBtn, copyDiagBtn);
    diagBar.append(diagHead, diagActions);
    diagBar.addEventListener('click', evt => {
      const target = evt.target;
      if (
        target &&
        typeof target.closest === 'function' &&
        (target.closest('.stm-help-btn') || target.closest('.stm-row-inline-btn'))
      ) {
        return;
      }
      if (suiteCoordinator?.copyDiagnosticReport) {
        void suiteCoordinator.copyDiagnosticReport();
      } else {
        toastMessage('环境体检模块准备中，请稍后再试', 'info');
      }
    });
    diagWrap.append(diagBar);
    if (isDiagHelpOpen) {
      diagWrap.append(
        el(
          'div',
          'stm-switch-help-pop',
          '一键复制当前设备容器、顶栏样式、主题、砚台套件状态、已装第三方扩展与酒馆助手脚本名单（不含任何 API 密钥、角色名与聊天隐私）。遇到使用疑问、插件/脚本或美化不兼容时，复制体检单联系作者即可快速定位；极端冲突无法进页可在网址末尾加 ?stm_safe=1 安全启动。',
        ),
      );
    }

    const masterSwitchRow = makeSwitchRow({
      helpKey: 'shell_master',
      icon: 'home',
      title: 'SillyTavern 伴侣开关',
      desc: '关闭后一键挂起全部伴侣接管回到纯原生酒馆（你的个人配置完整保留）；重新开启即可原样恢复全部功能。',
      checked: current.shellEnabled,
      onChange: async val => {
        internalUpdating = true;
        try {
          await onToggleShell?.(val);
        } finally {
          internalUpdating = false;
        }
        render();
      },
    });

    // 配置备份与迁移（一键导出 / 导入 JSON，不含 API 明文密钥）
    const backupHelpKey = 'native_config_backup';
    const isBackupHelpOpen = expandedHelpKey === backupHelpKey;
    const backupWrap = el(
      'div',
      `stm-shortcut-item is-compact stm-config-backup-row${isBackupHelpOpen ? ' is-help-open' : ''}`,
    );
    const backupBar = el('div', 'stm-shortcut-bar stm-config-backup-bar');
    const backupHead = el('div', 'stm-switch-head');
    backupHead.append(
      createIconNode(doc, 'download', 'stm-row-icon'),
      el('strong', 'stm-switch-title', '配置备份与迁移'),
      makeHelpTriggerButton(backupHelpKey, '配置备份与迁移'),
    );
    const backupActions = el('div', 'stm-config-backup-actions');
    const exportCfgBtn = el('button', 'stm-row-inline-btn stm-config-export-btn', '导出');
    exportCfgBtn.type = 'button';
    exportCfgBtn.title = '一键导出 SillyTavern 伴侣全部配置（含排版、条目库、主题分组/联动、预设绑卡与书架设置；不含 API 密钥）';
    exportCfgBtn.addEventListener('click', async evt => {
      evt.preventDefault();
      evt.stopPropagation();
      const payload = buildCompanionConfigBackup({ store, getContext, stmVersion });
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const stamp = new Date().toISOString().slice(0, 10);
      const res = await saveExportBlob(blob, `st-mate-配置备份-${stamp}.json`, { doc });
      if (!res?.cancelled) {
        toastMessage('已导出 SillyTavern 伴侣配置备份（不含 API 密钥，可安心存放或迁移）', 'success');
      }
    });

    const importCfgBtn = el('button', 'stm-row-inline-btn stm-config-import-btn', '导入');
    importCfgBtn.type = 'button';
    importCfgBtn.title = '导入之前导出的 SillyTavern 伴侣配置备份 JSON，一键恢复全部设置';
    importCfgBtn.addEventListener('click', evt => {
      evt.preventDefault();
      evt.stopPropagation();
      const picker = doc.createElement('input');
      picker.type = 'file';
      picker.accept = '.json,application/json';
      picker.style.display = 'none';
      picker.addEventListener('change', async () => {
        const file = picker.files?.[0];
        picker.remove();
        if (!file) return;
        try {
          const text = await file.text();
          const res = applyCompanionConfigBackup(text, { store, getContext });
          if (!res.ok) {
            toastMessage(res.error || '导入配置失败', 'warning');
            return;
          }
          onConfigImported?.(res);
          const s = res.summary || {};
          const parts = [];
          if (s.entryLibraryCount > 0) parts.push(`${s.entryLibraryCount} 条条目库`);
          if (s.themeGroupsCount > 0) parts.push(`${s.themeGroupsCount} 个主题分组`);
          if (s.stationsCount > 0) parts.push(`${s.stationsCount} 个 API 站子`);
          const totalSnaps = (s.presetSnapshotsCount || 0) + (s.worldSnapshotsCount || 0);
          if (totalSnaps > 0) parts.push(`${totalSnaps} 份场景快照`);
          if (s.restoredBookshelf) parts.push('书架设置');
          toastMessage(
            parts.length > 0
              ? `已恢复伴侣配置（含 ${parts.join('、')}），刷新页面后全模块生效`
              : '已恢复 SillyTavern 伴侣配置，刷新页面后全模块生效',
            'success',
          );
          render();
        } catch (err) {
          toastMessage(err?.message || '读取备份文件失败', 'error');
        }
      });
      doc.body?.append(picker);
      picker.click?.();
    });

    const resetCfgBtn = el(
      'button',
      `stm-row-inline-btn stm-config-reset-btn${resetConfirmOpen ? ' is-active' : ''}`,
      '重置',
    );
    resetCfgBtn.type = 'button';
    resetCfgBtn.title = '将 SillyTavern 伴侣设置恢复出厂默认或彻底初始化（需二次确认，不删酒馆数据）';
    resetCfgBtn.addEventListener('click', evt => {
      evt.preventDefault();
      evt.stopPropagation();
      resetConfirmOpen = !resetConfirmOpen;
      render();
    });

    backupActions.append(exportCfgBtn, importCfgBtn, resetCfgBtn);
    backupBar.append(backupHead, backupActions);
    backupWrap.append(backupBar);
    if (resetConfirmOpen) {
      const resetBox = el('div', 'stm-config-reset-confirm');
      resetBox.append(
        el(
          'p',
          'stm-config-reset-note',
          '重置前建议先点上方「导出」留份备份。以下操作仅恢复 SillyTavern 伴侣自身配置，绝不删除酒馆的角色卡、聊天存档、预设、世界书与 API 密钥：',
        ),
      );
      const resetBtns = el('div', 'stm-config-reset-btns');

      const uiResetBtn = el('button', 'stm-row-inline-btn stm-config-reset-primary', '仅重置界面与开关');
      uiResetBtn.type = 'button';
      uiResetBtn.dataset.resetMode = 'ui';
      uiResetBtn.title = '恢复顶栏、悬浮球、菜单收纳、Aa 排版、加速参数与组件开关为默认；保留 API 站子、条目库、绑定与分组';
      uiResetBtn.addEventListener('click', evt => {
        evt.preventDefault();
        evt.stopPropagation();
        const res = resetCompanionSettings({ store, getContext, preserveCollections: true });
        if (!res.ok) {
          toastMessage(res.error || '重置配置失败', 'warning');
          return;
        }
        resetConfirmOpen = false;
        onConfigImported?.(res);
        toastMessage(
          '已恢复界面、排版与各项开关为出厂默认（已保留 API 站子、条目库、绑定与分组）',
          'success',
        );
        render();
      });

      const fullResetBtn = el('button', 'stm-row-inline-btn stm-config-reset-danger', '彻底初始化');
      fullResetBtn.type = 'button';
      fullResetBtn.dataset.resetMode = 'full';
      fullResetBtn.title = '清空 SillyTavern 伴侣全部设置、分组、条目库与绑定，回到全新安装状态（不影响酒馆自身数据）';
      fullResetBtn.addEventListener('click', evt => {
        evt.preventDefault();
        evt.stopPropagation();
        const res = resetCompanionSettings({ store, getContext, preserveCollections: false });
        if (!res.ok) {
          toastMessage(res.error || '初始化失败', 'warning');
          return;
        }
        resetConfirmOpen = false;
        onConfigImported?.(res);
        toastMessage('已将 SillyTavern 伴侣全部配置恢复出厂初始化（酒馆自身数据不受影响）', 'success');
        render();
      });

      const cancelResetBtn = el('button', 'stm-row-inline-btn stm-config-reset-cancel', '取消');
      cancelResetBtn.type = 'button';
      cancelResetBtn.addEventListener('click', evt => {
        evt.preventDefault();
        evt.stopPropagation();
        resetConfirmOpen = false;
        render();
      });

      resetBtns.append(uiResetBtn, fullResetBtn, cancelResetBtn);
      resetBox.append(resetBtns);
      backupWrap.append(resetBox);
    }
    if (isBackupHelpOpen) {
      backupWrap.append(
        el(
          'div',
          'stm-switch-help-pop',
          '一键导出、导入或重置 SillyTavern 伴侣配置（含顶栏与体验偏好、Aa 排版字体、条目库、预设场景快照、世界书开关快照、美化分组与联动、预设/书架绑定及界面收纳清单）。导出绝不含 API 明文密钥；点「重置」可选择仅还原界面与开关（保留站子/条目库/快照/分组），或彻底初始化全部伴侣配置。',
        ),
      );
    }

    footerGroup.append(
      makeUiThemeRow(current),
      makeUiScaleRow(current),
      extBatchWrap,
      backupWrap,
      versionWrap,
      reloadWrap,
      diagWrap,
      masterSwitchRow,
    );
    container.append(footerGroup);
  }

  function renderVersionSubView(container) {
    const doc = globalThis.document;
    const vm = getVersionManager();
    const checked = versionUi.checked;
    const busy = Boolean(vm.busy);
    const reloadNeeded = Boolean(vm.reloadNeeded);

    const navRow = el('div', 'stm-subview-bar');
    const backBtn = el('button', 'stm-subview-back-btn');
    backBtn.type = 'button';
    backBtn.append(createIconNode(doc, 'back', 'stm-row-icon'), el('span', '', '返回原生与设置'));
    backBtn.addEventListener('click', () => {
      activeSubView = '';
      expandedHelpKey = '';
      versionUi.pendingTarget = null;
      render();
    });
    navRow.append(backBtn, el('strong', 'stm-subview-title', '版本与更新'));
    container.append(navRow);

    const hero = el('div', 'stm-ver-hero');
    const heroTop = el('div', 'stm-ver-hero-top');
    heroTop.append(
      el('strong', 'stm-ver-hero-title', `SillyTavern 伴侣 v${stmVersion}`),
      el(
        'span',
        'stm-ver-pill',
        checked?.currentBranchName ? `分支：${checked.currentBranchName}` : '手动检查模式',
      ),
    );
    hero.append(
      heroTop,
      el(
        'p',
        'stm-ver-hero-note',
        '只在你点击时检查更新或切换版本，绝不后台静默改动；切换前会自动备份全部伴侣设置，角色卡与聊天存档保持原样。',
      ),
    );

    const actions = el('div', 'stm-ver-actions');
    const checkBtn = el('button', 'stm-ver-btn', busy ? '正在处理…' : '检查更新');
    checkBtn.type = 'button';
    checkBtn.dataset.versionAction = 'check';
    checkBtn.disabled = busy || reloadNeeded;
    checkBtn.addEventListener('click', async () => {
      versionUi.error = '';
      versionUi.pendingTarget = null;
      versionUi.notice = '正在连接仓库核对最新版本与可回退分支…';
      render();
      try {
        const res = await vm.check();
        versionUi.checked = res;
        if (res.latest) {
          versionUi.notice = res.needsMainSwitch
            ? `当前停留在历史分支 ${res.currentBranchName}，可一键回到最新版 v${res.latest.version}。`
            : res.latest.catalogBehindRemote
              ? '发现 main 主线新提交，可点击下方按钮更新到最新版。'
              : `发现新版 v${res.latest.version}，可点击下方按钮更新。`;
        } else if (res.unavailableLatest) {
          versionUi.notice = '仓库已有更新版本，但需要较新版酒馆客户端支持。';
        } else {
          versionUi.notice = `当前 v${stmVersion} 已是最新稳定版本。`;
        }
      } catch (err) {
        versionUi.error = err?.message || '检查更新失败，请稍后重试。';
        versionUi.notice = '';
      } finally {
        render();
      }
    });

    const updateBtn = el(
      'button',
      'stm-ver-btn is-primary',
      checked?.latest && !checked.latest.catalogBehindRemote
        ? `更新到 v${checked.latest.version}`
        : '更新到最新版',
    );
    updateBtn.type = 'button';
    updateBtn.dataset.versionAction = 'update';
    updateBtn.disabled = busy || reloadNeeded || !checked?.latest;
    updateBtn.addEventListener('click', () => {
      if (!checked?.latest || vm.busy || vm.reloadNeeded) return;
      versionUi.pendingTarget = checked.latest;
      versionUi.error = '';
      render();
    });

    actions.append(checkBtn, updateBtn);

    if (reloadNeeded) {
      const reloadBtn = el('button', 'stm-ver-btn is-primary', '立即刷新酒馆生效');
      reloadBtn.type = 'button';
      reloadBtn.dataset.versionAction = 'reload';
      reloadBtn.addEventListener('click', () => {
        globalThis.location?.reload?.();
      });
      actions.append(reloadBtn);
    }

    hero.append(actions);
    container.append(hero);

    if (versionUi.error) {
      container.append(el('div', 'stm-ver-banner is-error', versionUi.error));
    } else if (versionUi.notice) {
      container.append(el('div', 'stm-ver-banner', versionUi.notice));
    }

    if (versionUi.pendingTarget && checked && !reloadNeeded) {
      const target = versionUi.pendingTarget;
      const isUpgrade = target.action === 'update';
      const confirmCard = el('div', 'stm-ver-confirm');
      confirmCard.append(
        el(
          'strong',
          'stm-ver-confirm-title',
          isUpgrade
            ? target.catalogBehindRemote
              ? '确认更新到 main 主线最新版？'
              : `确认更新到最新版 v${target.version}？`
            : `确认回退到历史版本 v${target.version}？`,
        ),
        el(
          'p',
          'stm-ver-confirm-desc',
          (!target.catalogBehindRemote && target.notes) ||
            '切换前会自动保存当前伴侣设置快照；角色卡、世界书与聊天存档保持原样，完成后点击刷新即可生效。',
        ),
      );
      const confirmActions = el('div', 'stm-ver-actions');
      const cancelBtn = el('button', 'stm-ver-btn', '取消');
      cancelBtn.type = 'button';
      cancelBtn.disabled = busy;
      cancelBtn.addEventListener('click', () => {
        versionUi.pendingTarget = null;
        render();
      });
      const okBtn = el('button', 'stm-ver-btn is-primary', isUpgrade ? '确认更新' : '确认回退');
      okBtn.type = 'button';
      okBtn.dataset.versionAction = 'confirm';
      okBtn.disabled = busy;
      okBtn.addEventListener('click', async () => {
        versionUi.error = '';
        versionUi.notice = isUpgrade
          ? target.catalogBehindRemote
            ? '正在更新到 main 主线最新版，请勿关闭页面…'
            : `正在更新到 v${target.version}，请勿关闭页面…`
          : `正在回退到 v${target.version}，请勿关闭页面…`;
        render();
        try {
          const applied = await vm.apply(checked, target);
          versionUi.appliedInfo = applied;
          versionUi.pendingTarget = null;
          versionUi.notice = `已切换至 v${applied.version}（分支：${applied.branch}），请点击上方「立即刷新酒馆生效」。`;
          toastMessage(`伴侣已切换至 v${applied.version}，请刷新酒馆生效`, 'success');
        } catch (err) {
          versionUi.error = err?.message || '版本切换失败，请刷新确认当前版本。';
          versionUi.notice = '';
        } finally {
          render();
        }
      });
      confirmActions.append(cancelBtn, okBtn);
      confirmCard.append(confirmActions);
      container.append(confirmCard);
    }

    if (checked?.latestInfo) {
      container.append(el('div', 'stm-settings-subhead', '最新版本说明'));
      const latestCard = el('div', 'stm-ver-release-card');
      const latestHead = el('div', 'stm-ver-release-head');
      latestHead.append(
        el('strong', 'stm-ver-release-ver', `v${checked.latestInfo.version}`),
        el(
          'span',
          'stm-ver-pill',
          checked.latestInfo.version === stmVersion ? '当前版本' : '最新稳定版',
        ),
      );
      latestCard.append(
        latestHead,
        el('p', 'stm-ver-release-notes', checked.latestInfo.notes || '常规稳定性与体验优化。'),
      );
      container.append(latestCard);
    }

    if (checked) {
      container.append(el('div', 'stm-settings-subhead', '历史稳定版本（一键回退）'));
      const list = el('div', 'stm-ver-list');
      if (Array.isArray(checked.rollbackList) && checked.rollbackList.length > 0) {
        for (const rel of checked.rollbackList) {
          const card = el('div', 'stm-ver-release-card');
          const head = el('div', 'stm-ver-release-head');
          head.append(el('strong', 'stm-ver-release-ver', `v${rel.version}`));
          const rbBtn = el('button', 'stm-ver-btn', '回退此版本');
          rbBtn.type = 'button';
          rbBtn.dataset.rollbackVersion = rel.version;
          rbBtn.disabled = busy || reloadNeeded;
          rbBtn.addEventListener('click', () => {
            if (vm.busy || vm.reloadNeeded) return;
            versionUi.pendingTarget = rel;
            versionUi.error = '';
            render();
          });
          head.append(rbBtn);
          card.append(
            head,
            el('p', 'stm-ver-release-notes', rel.notes || '历史稳定版本。'),
          );
          list.append(card);
        }
      } else if (checked.branchesError) {
        list.append(
          el(
            'p',
            'stm-ver-foot-hint',
            `拉取历史版本分支列表失败（${checked.branchesError}）。请稍后重新点击上方「检查更新」，或直接在酒馆「管理扩展」切换分支。`,
          ),
        );
      } else {
        list.append(
          el(
            'p',
            'stm-ver-foot-hint',
            '当前仓库暂无更早的兼容发布分支可供回退；后续每个稳定版本发布后都会自动出现在这里。',
          ),
        );
      }
      container.append(list);
    }

    container.append(
      el(
        'p',
        'stm-ver-foot-hint',
        '提示：在云酒馆或解压包安装环境下若提示无写权限，可直接在酒馆「管理扩展」更新；遇到新旧版本或第三方插件不兼容，随时联系作者协助适配。',
      ),
    );
  }

  async function ensureExtMgrLoaded({ force = false } = {}) {
    if (extMgrUi.loading) return;
    if (extMgrUi.loaded && !force) return;
    extMgrUi.loading = true;
    extMgrUi.error = '';
    if (force) {
      extMgrUi.notice = '';
      extMgrUi.confirmDelete = false;
    }
    if (activeSubView === 'extensions' && isDialogOpen()) {
      render();
    }
    try {
      const prevByName = new Map(extMgrUi.items.map(it => [it.fullName, it]));
      const list = await discoverThirdPartyExtensions({ getContext });
      extMgrUi.items = list.map(item => {
        const prev = prevByName.get(item.fullName);
        if (!force && prev && prev.updateState !== 'idle') {
          return {
            ...item,
            updateState: prev.updateState,
            branchName: prev.branchName,
            commitHash: prev.commitHash,
            remoteUrl: prev.remoteUrl,
            statusText: prev.statusText,
          };
        }
        return item;
      });
      const validKeys = new Set(extMgrUi.items.map(it => it.fullName));
      for (const key of [...extMgrUi.selected]) {
        if (!validKeys.has(key)) extMgrUi.selected.delete(key);
      }
      extMgrUi.loaded = true;
    } catch (err) {
      extMgrUi.error = err?.message || '读取第三方扩展列表失败，请稍后重试。';
    } finally {
      extMgrUi.loading = false;
      if (activeSubView === 'extensions' && isDialogOpen()) {
        render();
      }
    }
  }

  function renderExtensionsSubView(container) {
    const doc = globalThis.document;
    const isBusy = Boolean(extMgrUi.busyAction) || Boolean(regexMgrUi.busy);

    const navRow = el('div', 'stm-subview-bar');
    const backBtn = el('button', 'stm-subview-back-btn');
    backBtn.type = 'button';
    backBtn.append(createIconNode(doc, 'back', 'stm-row-icon'), el('span', '', '返回原生与设置'));
    backBtn.addEventListener('click', () => {
      extMgrUi.abortController?.abort?.();
      extMgrUi.abortController = null;
      extMgrUi.confirmDelete = false;
      regexMgrUi.confirmDelete = false;
      regexMgrUi.groupBoxOpen = false;
      activeSubView = '';
      expandedHelpKey = '';
      render();
    });

    const refreshBtn = el('button', 'stm-pill-btn stm-extmgr-refresh-btn');
    refreshBtn.type = 'button';
    refreshBtn.disabled = batchMgrTab === 'extensions' ? extMgrUi.loading || isBusy : isBusy;
    refreshBtn.title =
      batchMgrTab === 'scripts'
        ? '重新读取酒馆助手脚本列表'
        : batchMgrTab === 'regex'
          ? '重新读取当前正则列表'
          : '重新扫描已安装的第三方扩展';
    refreshBtn.append(
      createIconNode(doc, 'refresh', 'stm-inline-svg'),
      el('span', '', batchMgrTab === 'extensions' && extMgrUi.loading ? '扫描中…' : '刷新'),
    );
    refreshBtn.addEventListener('click', () => {
      if (batchMgrTab === 'scripts') {
        scriptMgrUi.notice = '';
        scriptMgrUi.error = '';
        render();
        return;
      }
      if (batchMgrTab === 'regex') {
        regexMgrUi.notice = '';
        regexMgrUi.error = '';
        void primeHostRegexEngineModule({ doc, root: globalThis });
        render();
        return;
      }
      void ensureExtMgrLoaded({ force: true });
    });

    navRow.append(backBtn, el('strong', 'stm-subview-title', '扩展、正则与脚本批量管理'), refreshBtn);
    container.append(navRow);

    // 三页签切换：酒馆扩展 | 正则 | 酒馆助手脚本
    const modeTabs = el('div', 'stm-tidy-subtabs stm-batchmgr-tabs');
    modeTabs.setAttribute('role', 'tablist');
    for (const [tabKey, label] of [
      ['extensions', '酒馆扩展'],
      ['regex', '正则'],
      ['scripts', '酒馆助手脚本'],
    ]) {
      const active = batchMgrTab === tabKey;
      const tBtn = el(
        'button',
        `stm-tidy-subtab stm-batchmgr-tab-btn${active ? ' is-active' : ''}`,
        label,
      );
      tBtn.type = 'button';
      tBtn.dataset.batchTab = tabKey;
      tBtn.setAttribute('role', 'tab');
      tBtn.setAttribute('aria-selected', String(active));
      tBtn.disabled = isBusy;
      tBtn.addEventListener('click', () => {
        if (batchMgrTab === tabKey) return;
        batchMgrTab = tabKey;
        extMgrUi.confirmDelete = false;
        scriptMgrUi.confirmDelete = false;
        scriptMgrUi.moveBoxOpen = false;
        regexMgrUi.confirmDelete = false;
        regexMgrUi.groupBoxOpen = false;
        if (tabKey === 'extensions' && !extMgrUi.loaded) {
          void ensureExtMgrLoaded();
        } else if (tabKey === 'regex') {
          void primeHostRegexEngineModule({ doc, root: globalThis });
        }
        render();
      });
      modeTabs.append(tBtn);
    }
    container.append(modeTabs);

    if (batchMgrTab === 'regex') {
      renderRegexBatchSection(container);
      return;
    }
    if (batchMgrTab === 'scripts') {
      renderScriptsBatchSection(container);
      return;
    }

    const reloadSlot = el('div', 'stm-extmgr-reload-slot');
    const bannerSlot = el('div', 'stm-extmgr-banner-slot');
    const toolbarSlot = el('div', 'stm-extmgr-toolbar-slot');
    const confirmSlot = el('div', 'stm-extmgr-confirm-slot');
    const listSlot = el('div', 'stm-extmgr-list-slot');

    // 搜索栏独立持久化，输入中文搜索时不打断焦点
    const searchRow = el('div', 'stm-extmgr-search-row');
    const searchInput = el('input', 'stm-api-input stm-compact-input stm-extmgr-search-input');
    searchInput.type = 'search';
    searchInput.placeholder = '搜索扩展名、作者或目录名…';
    searchInput.value = extMgrUi.query;
    searchInput.addEventListener('input', () => {
      extMgrUi.query = searchInput.value;
      renderExtDynamicParts();
    });
    searchRow.append(searchInput);

    container.append(reloadSlot, bannerSlot, searchRow, toolbarSlot, confirmSlot, listSlot);

    const getFilteredItems = () => {
      const q = String(extMgrUi.query || '').trim().toLowerCase();
      return extMgrUi.items.filter(item => {
        if (extMgrUi.filter === 'enabled' && !item.enabled) return false;
        if (extMgrUi.filter === 'disabled' && item.enabled) return false;
        if (extMgrUi.filter === 'outdated' && item.updateState !== 'outdated') return false;
        if (q) {
          const hay = `${item.displayName} ${item.folderName} ${item.author}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    };

    const getSelectedItems = () => extMgrUi.items.filter(it => extMgrUi.selected.has(it.fullName));

    const runCheckAllUpdates = async () => {
      if (extMgrUi.busyAction || extMgrUi.items.length === 0) return;
      const controller = new AbortController();
      extMgrUi.abortController = controller;
      extMgrUi.busyAction = 'checking';
      extMgrUi.confirmDelete = false;
      extMgrUi.error = '';
      extMgrUi.notice = `正在检查 ${extMgrUi.items.length} 个第三方扩展的更新状态…`;
      renderExtDynamicParts();

      try {
        const res = await batchCheckExtensionUpdates(extMgrUi.items, {
          getContext,
          concurrency: 3,
          signal: controller.signal,
          onItemUpdate: (item, patch, progress) => {
            Object.assign(item, patch);
            extMgrUi.notice = `正在检查更新（${progress.completed}/${progress.total}）…`;
            renderExtDynamicParts();
          },
        });
        if (controller.signal.aborted) {
          extMgrUi.notice = '已停止检查更新。';
        } else {
          const parts = [];
          if (res.outdated > 0) parts.push(`${res.outdated} 个可更新`);
          if (res.upToDate > 0) parts.push(`${res.upToDate} 个已是最新`);
          if (res.nonGit > 0) parts.push(`${res.nonGit} 个本地手动安装`);
          if (res.failed > 0) parts.push(`${res.failed} 个检查失败`);
          extMgrUi.notice = `检查完成：${parts.join('，') || '无结果'}。`;
          if (res.outdated > 0) {
            toastMessage(`发现 ${res.outdated} 个第三方扩展有可用更新`, 'info');
          } else {
            toastMessage('所有可检查的第三方扩展均已是最新', 'success');
          }
        }
      } catch (err) {
        extMgrUi.error = err?.message || '检查更新失败，请稍后重试。';
      } finally {
        extMgrUi.busyAction = '';
        extMgrUi.abortController = null;
        renderExtDynamicParts();
      }
    };

    const runBatchUpdate = async targetItems => {
      if (extMgrUi.busyAction || targetItems.length === 0) return;
      const controller = new AbortController();
      const prevStates = new Map(targetItems.map(it => [it.fullName, it.updateState]));
      extMgrUi.abortController = controller;
      extMgrUi.busyAction = 'updating';
      extMgrUi.confirmDelete = false;
      extMgrUi.error = '';
      extMgrUi.notice = `正在批量更新 ${targetItems.length} 个扩展，完成后统一刷新生效（若网络卡住可随时点「停止更新」）…`;
      renderExtDynamicParts();

      try {
        const res = await batchUpdateExtensions(targetItems, {
          getContext,
          signal: controller.signal,
          onItemUpdate: (item, entry, progress) => {
            if (entry.outcome === 'running') {
              item.updateState = 'checking';
              item.statusText = '更新中…';
            } else if (entry.outcome === 'updated') {
              item.updateState = 'up_to_date';
              item.commitHash = entry.shortCommitHash || item.commitHash;
              item.statusText = entry.statusText;
            } else if (entry.outcome === 'up_to_date') {
              item.updateState = 'up_to_date';
              item.statusText = '已是最新';
            } else if (entry.outcome === 'skipped') {
              item.updateState = 'non_git';
              item.statusText = entry.statusText;
            } else if (entry.outcome === 'cancelled') {
              item.updateState = prevStates.get(item.fullName) === 'outdated' ? 'outdated' : 'idle';
              item.statusText = entry.statusText || '已停止等待';
            } else {
              item.updateState = 'error';
              item.statusText = entry.statusText;
            }
            if (entry.outcome !== 'cancelled') {
              extMgrUi.notice = `正在更新（${progress.index}/${progress.total}）：${item.displayName}`;
            }
            renderExtDynamicParts();
          },
        });
        if (res.needsReload) {
          extMgrUi.reloadNeeded = true;
        }
        const parts = [];
        if (res.updated > 0) parts.push(`已更新 ${res.updated} 个`);
        if (res.upToDate > 0) parts.push(`${res.upToDate} 个已是最新`);
        if (res.skipped > 0) parts.push(`跳过 ${res.skipped} 个本地安装`);
        if (res.failed > 0) parts.push(`失败 ${res.failed} 个`);
        if (res.aborted) {
          extMgrUi.notice = `已停止等待更新${parts.length ? `（${parts.join('，')}）` : ''}。提示：若酒馆后台仍在拉取，可稍等片刻后点「刷新」核对，请勿在拉取中途强关酒馆服务端。${
            res.needsReload ? ' 已完成的更新可点击上方「立即刷新酒馆」生效。' : ''
          }`;
          toastMessage('已停止等待扩展更新', 'info');
        } else {
          extMgrUi.notice = `批量更新完成：${parts.join('，')}。${
            res.needsReload ? '点击上方「立即刷新酒馆」即可一次性应用全部更新。' : ''
          }`;
          toastMessage(
            res.updated > 0 ? `已更新 ${res.updated} 个扩展，刷新后统一生效` : '选中扩展均无需更新',
            res.failed > 0 ? 'warning' : 'success',
          );
        }
      } catch (err) {
        extMgrUi.error = err?.message || '批量更新失败，请稍后重试。';
      } finally {
        for (const item of targetItems) {
          if (item.statusText === '更新中…') {
            item.updateState = prevStates.get(item.fullName) === 'outdated' ? 'outdated' : 'idle';
            item.statusText = '';
          }
        }
        extMgrUi.busyAction = '';
        extMgrUi.abortController = null;
        renderExtDynamicParts();
      }
    };

    const runBatchToggle = async enabledFlag => {
      const targetItems = getSelectedItems();
      if (extMgrUi.busyAction || targetItems.length === 0) return;
      extMgrUi.busyAction = 'toggling';
      extMgrUi.confirmDelete = false;
      extMgrUi.error = '';
      renderExtDynamicParts();
      try {
        const res = await batchSetExtensionsEnabled(targetItems, enabledFlag, { getContext });
        for (const item of targetItems) {
          item.enabled = enabledFlag;
        }
        if (res.needsReload) {
          extMgrUi.reloadNeeded = true;
        }
        extMgrUi.notice = res.changedCount
          ? `已${enabledFlag ? '启用' : '停用'} ${res.changedCount} 个扩展，点击上方「立即刷新酒馆」一次性生效。`
          : `选中扩展已全部处于「${enabledFlag ? '已启用' : '已停用'}」状态。`;
        toastMessage(
          res.changedCount
            ? `已批量${enabledFlag ? '启用' : '停用'} ${res.changedCount} 个扩展`
            : '状态无变化',
          'success',
        );
      } catch (err) {
        extMgrUi.error = err?.message || '修改扩展状态失败，请稍后重试。';
      } finally {
        extMgrUi.busyAction = '';
        renderExtDynamicParts();
      }
    };

    const runBatchDelete = async () => {
      const targetItems = getSelectedItems();
      if (extMgrUi.busyAction || targetItems.length === 0) return;
      extMgrUi.busyAction = 'deleting';
      extMgrUi.confirmDelete = false;
      extMgrUi.error = '';
      extMgrUi.notice = `正在批量卸载 ${targetItems.length} 个扩展，请勿关闭页面…`;
      renderExtDynamicParts();

      try {
        const res = await batchDeleteExtensions(targetItems, {
          getContext,
          onItemUpdate: (item, entry, progress) => {
            item.statusText = entry.statusText;
            if (entry.outcome === 'failed') item.updateState = 'error';
            extMgrUi.notice = `正在卸载（${progress.index}/${progress.total}）：${item.displayName}`;
            renderExtDynamicParts();
          },
        });
        if (res.deletedFullNames.length > 0) {
          const removedSet = new Set(res.deletedFullNames);
          extMgrUi.items = extMgrUi.items.filter(it => !removedSet.has(it.fullName));
          for (const key of res.deletedFullNames) extMgrUi.selected.delete(key);
          extMgrUi.reloadNeeded = true;
        }
        const parts = [];
        if (res.deleted > 0) parts.push(`已卸载 ${res.deleted} 个`);
        if (res.failed > 0) parts.push(`失败 ${res.failed} 个`);
        extMgrUi.notice = `批量卸载完成：${parts.join('，')}。${
          res.needsReload ? '点击上方「立即刷新酒馆」即可一次性生效。' : ''
        }`;
        toastMessage(
          res.deleted > 0 ? `已批量卸载 ${res.deleted} 个扩展，刷新一次即可生效` : '未卸载任何扩展',
          res.failed > 0 ? 'warning' : 'success',
        );
      } catch (err) {
        extMgrUi.error = err?.message || '批量卸载失败，请稍后重试。';
      } finally {
        extMgrUi.busyAction = '';
        renderExtDynamicParts();
      }
    };

    const restoreDialogBodyScroll = prevScroll => {
      if (!bodyEl || prevScroll <= 0) return;
      const apply = () => {
        if (bodyEl) bodyEl.scrollTop = prevScroll;
      };
      apply();
      if (typeof globalThis.requestAnimationFrame === 'function') {
        globalThis.requestAnimationFrame(() => {
          apply();
          globalThis.requestAnimationFrame(apply);
        });
      }
    };

    const renderExtDynamicParts = ({ keepListDom = false } = {}) => {
      const prevBodyScroll = bodyEl ? bodyEl.scrollTop || 0 : 0;
      const busyNow = Boolean(extMgrUi.busyAction);
      const filtered = getFilteredItems();
      const selectedItems = getSelectedItems();
      const selCount = selectedItems.length;
      const outdatedItems = extMgrUi.items.filter(it => it.updateState === 'outdated');

      refreshBtn.disabled = extMgrUi.loading || busyNow;

      // 1) 合并重载横幅
      reloadSlot.replaceChildren();
      if (extMgrUi.reloadNeeded) {
        const reloadBar = el('div', 'stm-extmgr-reload-bar');
        reloadBar.append(
          el('span', 'stm-extmgr-reload-text', '批量改动已落盘，刷新一次酒馆即可全部生效'),
        );
        const reloadNowBtn = el('button', 'stm-pill-btn is-primary stm-extmgr-reload-btn', '立即刷新酒馆');
        reloadNowBtn.type = 'button';
        reloadNowBtn.disabled = busyNow;
        reloadNowBtn.addEventListener('click', () => {
          globalThis.location?.reload?.();
        });
        reloadBar.append(reloadNowBtn);
        reloadSlot.append(reloadBar);
      }

      // 2) 状态 / 报错横幅
      bannerSlot.replaceChildren();
      if (extMgrUi.error) {
        bannerSlot.append(el('div', 'stm-ver-banner is-error', extMgrUi.error));
      } else if (extMgrUi.notice) {
        bannerSlot.append(el('div', 'stm-ver-banner', extMgrUi.notice));
      }

      // 3) 筛选胶囊 + 批量动作栏
      toolbarSlot.replaceChildren();
      const filterRow = el('div', 'stm-extmgr-filter-row');
      const enabledCount = extMgrUi.items.filter(it => it.enabled).length;
      const disabledCount = extMgrUi.items.length - enabledCount;
      const filterDefs = [
        { id: 'all', label: `全部 (${extMgrUi.items.length})` },
        { id: 'enabled', label: `已启用 (${enabledCount})` },
        { id: 'disabled', label: `已停用 (${disabledCount})` },
      ];
      if (outdatedItems.length > 0 || extMgrUi.filter === 'outdated') {
        filterDefs.push({ id: 'outdated', label: `有更新 (${outdatedItems.length})` });
      }
      for (const f of filterDefs) {
        const pill = el(
          'button',
          `stm-pill-btn stm-extmgr-filter-pill${extMgrUi.filter === f.id ? ' is-active' : ''}`,
          f.label,
        );
        pill.type = 'button';
        pill.addEventListener('click', () => {
          extMgrUi.filter = f.id;
          renderExtDynamicParts();
        });
        filterRow.append(pill);
      }

      const installExtBtn = el(
        'button',
        `stm-pill-btn ${extMgrUi.installOpen ? 'is-active' : 'is-primary'} stm-extmgr-install-toggle-btn`,
        extMgrUi.installOpen ? '收起安装' : '+ 安装扩展',
      );
      installExtBtn.type = 'button';
      installExtBtn.disabled = busyNow;
      installExtBtn.title = '输入 GitHub 仓库链接直接安装第三方扩展';
      installExtBtn.addEventListener('click', () => {
        extMgrUi.installOpen = !extMgrUi.installOpen;
        extMgrUi.confirmDelete = false;
        extMgrUi.error = '';
        renderExtDynamicParts();
      });
      filterRow.append(installExtBtn);

      const checkUpdatesBtn = el(
        'button',
        `stm-pill-btn stm-extmgr-check-btn${extMgrUi.busyAction === 'checking' ? ' is-active' : ''}`,
        extMgrUi.busyAction === 'checking' ? '停止检查' : '检查全部更新',
      );
      checkUpdatesBtn.type = 'button';
      checkUpdatesBtn.disabled =
        extMgrUi.loading ||
        extMgrUi.items.length === 0 ||
        (busyNow && extMgrUi.busyAction !== 'checking');
      checkUpdatesBtn.addEventListener('click', () => {
        if (extMgrUi.busyAction === 'checking') {
          extMgrUi.abortController?.abort?.();
          return;
        }
        void runCheckAllUpdates();
      });
      filterRow.append(checkUpdatesBtn);

      if (outdatedItems.length > 0) {
        const pickOutdatedBtn = el(
          'button',
          'stm-pill-btn is-primary stm-extmgr-pick-outdated-btn',
          `选中可更新 (${outdatedItems.length})`,
        );
        pickOutdatedBtn.type = 'button';
        pickOutdatedBtn.disabled = busyNow;
        pickOutdatedBtn.addEventListener('click', () => {
          extMgrUi.selected.clear();
          for (const it of outdatedItems) extMgrUi.selected.add(it.fullName);
          extMgrUi.confirmDelete = false;
          renderExtDynamicParts();
        });
        filterRow.append(pickOutdatedBtn);
      }
      toolbarSlot.append(filterRow);

      const batchBar = el('div', 'stm-extmgr-batch-bar');
      const batchLeft = el('div', 'stm-extmgr-batch-group');
      const allFilteredSelected =
        filtered.length > 0 && filtered.every(it => extMgrUi.selected.has(it.fullName));
      const selectAllBtn = el(
        'button',
        'stm-pill-btn stm-extmgr-select-all-btn',
        allFilteredSelected ? '取消全选' : `全选当前 (${filtered.length})`,
      );
      selectAllBtn.type = 'button';
      selectAllBtn.disabled = busyNow || filtered.length === 0;
      selectAllBtn.addEventListener('click', () => {
        extMgrUi.confirmDelete = false;
        if (allFilteredSelected) {
          for (const it of filtered) extMgrUi.selected.delete(it.fullName);
        } else {
          for (const it of filtered) extMgrUi.selected.add(it.fullName);
        }
        renderExtDynamicParts();
      });
      batchLeft.append(selectAllBtn);
      if (selCount > 0) {
        batchLeft.append(el('span', 'stm-extmgr-sel-count', `已选 ${selCount} 个`));
      }

      const batchRight = el('div', 'stm-extmgr-batch-group');
      const isUpdating = extMgrUi.busyAction === 'updating';
      const batchUpdateBtn = el(
        'button',
        `stm-pill-btn ${isUpdating ? 'is-danger is-active' : 'is-primary'} stm-extmgr-batch-update-btn`,
        isUpdating ? '停止更新' : '批量更新',
      );
      batchUpdateBtn.type = 'button';
      batchUpdateBtn.disabled = isUpdating ? false : busyNow || selCount === 0;
      batchUpdateBtn.addEventListener('click', () => {
        if (extMgrUi.busyAction === 'updating') {
          extMgrUi.abortController?.abort?.();
          return;
        }
        void runBatchUpdate(getSelectedItems());
      });

      const batchEnableBtn = el('button', 'stm-pill-btn stm-extmgr-batch-enable-btn', '批量启用');
      batchEnableBtn.type = 'button';
      batchEnableBtn.disabled = busyNow || selCount === 0;
      batchEnableBtn.addEventListener('click', () => {
        void runBatchToggle(true);
      });

      const batchDisableBtn = el('button', 'stm-pill-btn stm-extmgr-batch-disable-btn', '批量停用');
      batchDisableBtn.type = 'button';
      batchDisableBtn.disabled = busyNow || selCount === 0;
      batchDisableBtn.addEventListener('click', () => {
        void runBatchToggle(false);
      });

      const batchDeleteBtn = el(
        'button',
        'stm-pill-btn is-danger stm-extmgr-batch-delete-btn',
        extMgrUi.busyAction === 'deleting' ? '卸载中…' : '批量卸载',
      );
      batchDeleteBtn.type = 'button';
      batchDeleteBtn.disabled = busyNow || selCount === 0;
      batchDeleteBtn.addEventListener('click', () => {
        extMgrUi.confirmDelete = !extMgrUi.confirmDelete;
        renderExtDynamicParts();
      });

      batchRight.append(batchUpdateBtn, batchEnableBtn, batchDisableBtn, batchDeleteBtn);
      batchBar.append(batchLeft, batchRight);
      toolbarSlot.append(batchBar);

      // 4) 内联安装扩展 & 批量卸载二次确认面板
      confirmSlot.replaceChildren();
      if (extMgrUi.installOpen) {
        const installBox = el('div', 'stm-extmgr-install-box');
        installBox.append(
          el(
            'div',
            'stm-extmgr-install-title',
            '从 Git 仓库链接安装第三方扩展（同酒馆原生「安装扩展」）',
          ),
        );
        const urlRow = el('div', 'stm-extmgr-install-row');
        const urlInput = el('input', 'stm-api-input stm-compact-input stm-extmgr-install-url');
        urlInput.type = 'url';
        urlInput.placeholder = '粘贴 GitHub 仓库链接，例如 https://github.com/作者/仓库';
        urlInput.value = extMgrUi.installUrl;
        urlInput.disabled = busyNow;
        urlInput.addEventListener('input', () => {
          extMgrUi.installUrl = urlInput.value;
        });

        const branchInput = el('input', 'stm-api-input stm-compact-input stm-extmgr-install-branch');
        branchInput.type = 'text';
        branchInput.placeholder = '分支名（可选，留空用默认）';
        branchInput.value = extMgrUi.installBranch;
        branchInput.disabled = busyNow;
        branchInput.addEventListener('input', () => {
          extMgrUi.installBranch = branchInput.value;
        });
        urlRow.append(urlInput, branchInput);
        installBox.append(urlRow);

        const footRow = el('div', 'stm-extmgr-install-foot');
        const globalLabel = el('label', 'stm-extmgr-install-global');
        const globalCb = el('input', 'stm-extmgr-cb');
        globalCb.type = 'checkbox';
        globalCb.checked = Boolean(extMgrUi.installGlobal);
        globalCb.disabled = busyNow;
        globalCb.addEventListener('change', () => {
          extMgrUi.installGlobal = Boolean(globalCb.checked);
        });
        globalLabel.append(globalCb, el('span', '', '为所有账号安装（全局 · 需管理员）'));

        const actWrap = el('div', 'stm-extmgr-confirm-actions');
        const doInstall = async () => {
          if (extMgrUi.busyAction) return;
          const targetUrl = String(urlInput.value || extMgrUi.installUrl || '').trim();
          const targetBranch = String(branchInput.value || extMgrUi.installBranch || '').trim();
          if (!targetUrl) {
            extMgrUi.error = '请先粘贴要安装的扩展 Git 仓库链接';
            renderExtDynamicParts();
            return;
          }
          extMgrUi.busyAction = 'installing';
          extMgrUi.error = '';
          extMgrUi.notice = '正在拉取并安装扩展，请稍候…';
          renderExtDynamicParts();
          try {
            const res = await installThirdPartyExtension({
              url: targetUrl,
              branch: targetBranch,
              global: extMgrUi.installGlobal,
              getContext,
            });
            if (!res.ok) {
              extMgrUi.error = res.error || '安装扩展失败';
              extMgrUi.notice = '';
              toastMessage(extMgrUi.error, 'error');
              return;
            }
            extMgrUi.installUrl = '';
            extMgrUi.installBranch = '';
            extMgrUi.installOpen = false;
            extMgrUi.reloadNeeded = true;
            extMgrUi.error = '';
            extMgrUi.notice = `已安装扩展「${res.displayName}」，刷新酒馆后即可生效。`;
            toastMessage(`已安装扩展「${res.displayName}」，请刷新酒馆生效`, 'success');
            extMgrUi.busyAction = '';
            await ensureExtMgrLoaded({ force: true });
            return;
          } finally {
            if (extMgrUi.busyAction === 'installing') {
              extMgrUi.busyAction = '';
              renderExtDynamicParts();
            }
          }
        };
        urlInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter') {
            evt.preventDefault();
            void doInstall();
          }
        });

        const submitBtn = el(
          'button',
          'stm-pill-btn is-primary stm-extmgr-install-submit-btn',
          extMgrUi.busyAction === 'installing' ? '安装中…' : '立即安装',
        );
        submitBtn.type = 'button';
        submitBtn.disabled = busyNow;
        submitBtn.addEventListener('click', () => void doInstall());

        const cancelBtn = el('button', 'stm-pill-btn', '取消');
        cancelBtn.type = 'button';
        cancelBtn.disabled = busyNow;
        cancelBtn.addEventListener('click', () => {
          extMgrUi.installOpen = false;
          renderExtDynamicParts();
        });
        actWrap.append(submitBtn, cancelBtn);
        footRow.append(globalLabel, actWrap);
        installBox.append(footRow);
        confirmSlot.append(installBox);
      }
      if (extMgrUi.confirmDelete && selCount > 0 && !busyNow) {
        const box = el('div', 'stm-extmgr-confirm-box');
        const includesSelf = selectedItems.some(it => it.isSelf);
        box.append(
          el('div', 'stm-extmgr-confirm-title', `确认永久卸载这 ${selCount} 个第三方扩展？`),
          el(
            'div',
            'stm-extmgr-confirm-list',
            selectedItems.map(it => it.displayName).join('、'),
          ),
        );
        if (includesSelf) {
          box.append(
            el(
              'div',
              'stm-extmgr-confirm-warn',
              '提示：勾选名单包含「SillyTavern 伴侣」自身，卸载后会排在最后移除，刷新后将退回纯原生酒馆。',
            ),
          );
        }
        const actions = el('div', 'stm-extmgr-confirm-actions');
        const confirmBtn = el(
          'button',
          'stm-pill-btn is-danger stm-extmgr-confirm-del-btn',
          `确认卸载 (${selCount})`,
        );
        confirmBtn.type = 'button';
        confirmBtn.addEventListener('click', () => {
          void runBatchDelete();
        });
        const cancelBtn = el('button', 'stm-pill-btn', '取消');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => {
          extMgrUi.confirmDelete = false;
          renderExtDynamicParts();
        });
        actions.append(confirmBtn, cancelBtn);
        box.append(actions);
        confirmSlot.append(box);
      }

      if (keepListDom) {
        restoreDialogBodyScroll(prevBodyScroll);
        return;
      }

      // 5) 第三方扩展清单
      const prevListMinH = listSlot.style?.minHeight || '';
      const prevListH = Number(listSlot.offsetHeight || 0);
      if (prevListH > 0 && listSlot.style) {
        listSlot.style.minHeight = `${prevListH}px`;
      }
      listSlot.replaceChildren();
      const finishExtList = () => {
        if (listSlot.style) listSlot.style.minHeight = prevListMinH;
        restoreDialogBodyScroll(prevBodyScroll);
      };
      if (extMgrUi.loading && !extMgrUi.loaded) {
        listSlot.append(el('div', 'stm-extmgr-empty', '正在扫描已安装的第三方扩展…'));
        finishExtList();
        return;
      }
      if (extMgrUi.items.length === 0) {
        listSlot.append(
          el('div', 'stm-extmgr-empty', '暂未发现已安装的第三方扩展（系统内置扩展默认隐藏防误删）。'),
        );
        finishExtList();
        return;
      }
      if (filtered.length === 0) {
        listSlot.append(el('div', 'stm-extmgr-empty', '没有符合当前筛选条件的第三方扩展。'));
        finishExtList();
        return;
      }

      const listEl = el('div', 'stm-extmgr-list');
      for (const item of filtered) {
        const checked = extMgrUi.selected.has(item.fullName);
        const row = el(
          'label',
          `stm-extmgr-row${checked ? ' is-selected' : ''}${item.enabled ? '' : ' is-disabled'}`,
        );
        row.dataset.extFullname = item.fullName;

        const cb = el('input', 'stm-extmgr-check');
        cb.type = 'checkbox';
        cb.checked = checked;
        cb.disabled = busyNow;
        cb.addEventListener('change', () => {
          extMgrUi.confirmDelete = false;
          if (cb.checked) extMgrUi.selected.add(item.fullName);
          else extMgrUi.selected.delete(item.fullName);
          row.classList.toggle('is-selected', cb.checked);
          renderExtDynamicParts({ keepListDom: true });
        });

        const info = el('div', 'stm-extmgr-row-info');
        const head = el('div', 'stm-extmgr-row-head');
        head.append(el('strong', 'stm-extmgr-row-name', item.displayName));
        if (item.version) {
          head.append(el('span', 'stm-extmgr-tag', `v${item.version.replace(/^v/i, '')}`));
        }
        head.append(
          el('span', 'stm-extmgr-tag', item.isGlobal ? '全局' : '个人'),
          el(
            'span',
            `stm-extmgr-tag ${item.enabled ? 'is-on' : 'is-off'}`,
            item.enabled ? '已启用' : '已停用',
          ),
        );
        if (item.isSelf) {
          head.append(el('span', 'stm-extmgr-tag is-self', '本插件'));
        }
        info.append(head);

        const subBits = [item.folderName];
        if (item.author) subBits.push(item.author);
        if (item.commitHash) subBits.push(`#${item.commitHash}`);
        info.append(el('div', 'stm-extmgr-row-sub', subBits.join(' · ')));

        row.append(cb, info);

        if (item.statusText) {
          const toneClass =
            item.updateState === 'outdated'
              ? 'is-outdated'
              : item.updateState === 'up_to_date'
                ? 'is-fresh'
                : item.updateState === 'error'
                  ? 'is-error'
                  : '';
          row.append(el('span', `stm-extmgr-status ${toneClass}`, item.statusText));
        }

        listEl.append(row);
      }
      listSlot.append(listEl);

      listSlot.append(
        el(
          'p',
          'stm-ver-foot-hint',
          '仅管理第三方扩展（不触碰酒馆系统扩展）。本地手动解压安装的非 Git 扩展会自动跳过更新，但仍支持批量启停与卸载。',
        ),
      );
      finishExtList();
    };

    renderExtDynamicParts();
  }

  function renderScriptsBatchSection(container) {
    const scopeSnapshots = {};
    for (const sc of TAVERN_HELPER_SCRIPT_SCOPES) {
      scopeSnapshots[sc.id] = readTavernHelperScopeScripts(sc.id, {
        root: globalThis,
        getContext,
      });
    }

    const globalSnap = scopeSnapshots.global;
    if (!globalSnap.available) {
      container.append(
        el(
          'div',
          'stm-extmgr-empty stm-scrmgr-unavailable',
          '未检测到已启用的《酒馆助手 (JS-Slash-Runner)》，安装并启用后即可在此批量管理全局、预设与局部脚本。',
        ),
      );
      return;
    }

    // 1. 作用域切换条（全局脚本 / 预设脚本 / 局部脚本）
    const scopeTabs = el('div', 'stm-scrmgr-scopes');
    for (const sc of TAVERN_HELPER_SCRIPT_SCOPES) {
      const snap = scopeSnapshots[sc.id];
      const active = scriptMgrUi.scope === sc.id;
      const btn = el(
        'button',
        `stm-pill-btn stm-scrmgr-scope-btn${active ? ' is-active' : ''}`,
      );
      btn.type = 'button';
      btn.dataset.scriptScope = sc.id;
      const countLabel =
        snap.unavailableReason === 'no_character'
          ? '未进卡'
          : `${snap.enabledCount}/${snap.totalCount}`;
      btn.append(
        el('span', '', sc.label),
        el('span', 'stm-scrmgr-scope-count', countLabel),
      );
      btn.addEventListener('click', () => {
        if (scriptMgrUi.scope === sc.id) return;
        scriptMgrUi.scope = sc.id;
        scriptMgrUi.selected.clear();
        scriptMgrUi.folderFilter = 'all';
        scriptMgrUi.confirmDelete = false;
        scriptMgrUi.moveBoxOpen = false;
        scriptMgrUi.notice = '';
        scriptMgrUi.error = '';
        render();
      });
      scopeTabs.append(btn);
    }
    container.append(scopeTabs);

    const bannerSlot = el('div', 'stm-extmgr-banner-slot');
    const searchRow = el('div', 'stm-extmgr-search-row');
    const searchInput = el('input', 'stm-api-input stm-compact-input stm-scrmgr-search-input');
    searchInput.type = 'search';
    searchInput.placeholder = '搜索脚本名称、文件夹或简介…';
    searchInput.value = scriptMgrUi.query;
    searchInput.addEventListener('input', () => {
      scriptMgrUi.query = searchInput.value;
      renderScriptDynamicParts();
    });
    searchRow.append(searchInput);

    const toolbarSlot = el('div', 'stm-extmgr-toolbar-slot');
    const actionSlot = el('div', 'stm-extmgr-confirm-slot');
    const listSlot = el('div', 'stm-extmgr-list-slot');
    container.append(bannerSlot, searchRow, toolbarSlot, actionSlot, listSlot);

    const refreshScopeTabBadges = () => {
      for (const sc of TAVERN_HELPER_SCRIPT_SCOPES) {
        const fresh = readTavernHelperScopeScripts(sc.id, { root: globalThis, getContext });
        scopeSnapshots[sc.id] = fresh;
        const btn = scopeTabs.querySelector?.(`[data-script-scope="${sc.id}"]`) ||
          [...(scopeTabs.children || [])].find(n => n?.dataset?.scriptScope === sc.id);
        const badge = btn?.querySelector?.('.stm-scrmgr-scope-count');
        if (badge) {
          badge.textContent =
            fresh.unavailableReason === 'no_character'
              ? '未进卡'
              : `${fresh.enabledCount}/${fresh.totalCount}`;
        }
      }
    };

    const restoreScriptBodyScroll = prevScroll => {
      if (!bodyEl || prevScroll <= 0) return;
      const apply = () => {
        if (bodyEl) bodyEl.scrollTop = prevScroll;
      };
      apply();
      if (typeof globalThis.requestAnimationFrame === 'function') {
        globalThis.requestAnimationFrame(() => {
          apply();
          globalThis.requestAnimationFrame(apply);
        });
      }
    };

    const renderScriptDynamicParts = ({ reloadFromHost = false, keepListDom = false } = {}) => {
      const prevBodyScroll = bodyEl ? bodyEl.scrollTop || 0 : 0;
      if (reloadFromHost) {
        refreshScopeTabBadges();
      }
      const snap = scopeSnapshots[scriptMgrUi.scope] || readTavernHelperScopeScripts(scriptMgrUi.scope, {
        root: globalThis,
        getContext,
      });
      const validIds = new Set(snap.scripts.map(s => s.id));
      for (const id of [...scriptMgrUi.selected]) {
        if (!validIds.has(id)) scriptMgrUi.selected.delete(id);
      }
      if (
        scriptMgrUi.folderFilter !== 'all' &&
        scriptMgrUi.folderFilter !== '__root__' &&
        !snap.folders.some(f => f.id === scriptMgrUi.folderFilter)
      ) {
        scriptMgrUi.folderFilter = 'all';
      }

      const q = String(scriptMgrUi.query || '').trim().toLowerCase();
      const filtered = snap.scripts.filter(item => {
        if (scriptMgrUi.filter === 'enabled' && !item.effectiveEnabled) return false;
        if (scriptMgrUi.filter === 'disabled' && item.effectiveEnabled) return false;
        if (scriptMgrUi.folderFilter === '__root__' && item.folderId) return false;
        if (
          scriptMgrUi.folderFilter !== 'all' &&
          scriptMgrUi.folderFilter !== '__root__' &&
          item.folderId !== scriptMgrUi.folderFilter
        ) {
          return false;
        }
        if (q) {
          const hay = `${item.name} ${item.folderName} ${item.info}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const selectedItems = snap.scripts.filter(s => scriptMgrUi.selected.has(s.id));
      const selCount = selectedItems.length;
      const disabledCount = snap.totalCount - snap.enabledCount;

      // 2. 通知栏
      bannerSlot.replaceChildren();
      if (scriptMgrUi.error) {
        bannerSlot.append(el('div', 'stm-extmgr-banner is-error', scriptMgrUi.error));
      } else if (scriptMgrUi.notice) {
        bannerSlot.append(el('div', 'stm-extmgr-banner', scriptMgrUi.notice));
      }

      // 3. 筛选与批量工具条
      toolbarSlot.replaceChildren();
      const filterRow = el('div', 'stm-extmgr-filter-row');
      for (const [fid, label] of [
        ['all', `全部 (${snap.totalCount})`],
        ['enabled', `已启用 (${snap.enabledCount})`],
        ['disabled', `已停用 (${disabledCount})`],
      ]) {
        const fBtn = el(
          'button',
          `stm-pill-btn stm-scrmgr-filter-btn${scriptMgrUi.filter === fid ? ' is-active' : ''}`,
          label,
        );
        fBtn.type = 'button';
        fBtn.dataset.scriptFilter = fid;
        fBtn.addEventListener('click', () => {
          scriptMgrUi.filter = fid;
          renderScriptDynamicParts();
        });
        filterRow.append(fBtn);
      }

      if (snap.folders.length > 0) {
        const folderSel = el('select', 'stm-api-select stm-scrmgr-folder-select');
        folderSel.setAttribute('aria-label', '按文件夹筛选');
        const addOpt = (val, text) => {
          const o = el('option', '', text);
          o.value = val;
          o.selected = scriptMgrUi.folderFilter === val;
          folderSel.append(o);
        };
        addOpt('all', '全部文件夹');
        addOpt('__root__', '未归文件夹');
        for (const f of snap.folders) {
          addOpt(f.id, `${f.name} (${f.scriptCount})`);
        }
        folderSel.value = scriptMgrUi.folderFilter;
        folderSel.addEventListener('change', () => {
          scriptMgrUi.folderFilter = folderSel.value;
          renderScriptDynamicParts();
        });
        filterRow.append(folderSel);
      }

      if (snap.available && !snap.unavailableReason) {
        const curScopeLabel =
          TAVERN_HELPER_SCRIPT_SCOPES.find(s => s.id === scriptMgrUi.scope)?.label || '脚本';
        const importScriptInput = el('input', 'stm-scrmgr-import-input');
        importScriptInput.type = 'file';
        importScriptInput.accept = '.json,application/json';
        importScriptInput.multiple = true;
        importScriptInput.hidden = true;
        importScriptInput.addEventListener('change', async () => {
          const files = Array.from(importScriptInput.files || []);
          importScriptInput.value = '';
          if (files.length === 0) return;
          const allPayloads = [];
          const badFiles = [];
          for (const file of files) {
            try {
              const text = await file.text();
              const parsed = JSON.parse(text);
              if (Array.isArray(parsed)) allPayloads.push(...parsed);
              else allPayloads.push(parsed);
            } catch {
              badFiles.push(file.name || '未命名文件');
            }
          }
          if (allPayloads.length === 0) {
            scriptMgrUi.error = badFiles.length
              ? `文件不是有效的 JSON：${badFiles.join('、')}`
              : '未读取到可导入的脚本内容。';
            scriptMgrUi.notice = '';
            renderScriptDynamicParts();
            return;
          }
          const res = importTavernHelperScriptsToScope(scriptMgrUi.scope, allPayloads, {
            root: globalThis,
            getContext,
          });
          if (!res.ok) {
            scriptMgrUi.error =
              res.reason === 'no_valid_scripts'
                ? '所选 JSON 中未识别到有效的《酒馆助手》脚本格式。'
                : res.error || `导入${curScopeLabel}失败。`;
            scriptMgrUi.notice = '';
            toastMessage(scriptMgrUi.error, 'error');
            renderScriptDynamicParts();
            return;
          }
          const summaryParts = [];
          if (res.added > 0) summaryParts.push(`新增 ${res.added} 个`);
          if (res.updated > 0) summaryParts.push(`更新 ${res.updated} 个`);
          if (res.skipped > 0) summaryParts.push(`跳过无效 ${res.skipped} 项`);
          if (badFiles.length > 0) summaryParts.push(`解析失败 ${badFiles.length} 个文件`);
          scriptMgrUi.error = '';
          scriptMgrUi.notice = `已导入${curScopeLabel}：${summaryParts.join('，')}。`;
          toastMessage(`已导入 ${res.total} 个${curScopeLabel}`, 'success');
          renderScriptDynamicParts({ reloadFromHost: true });
        });

        const importScriptBtn = el('button', 'stm-pill-btn is-primary stm-scrmgr-import-btn', '+ 导入脚本');
        importScriptBtn.type = 'button';
        importScriptBtn.disabled = !snap.writable;
        importScriptBtn.title = `导入一个或多个 .json 脚本文件到当前「${curScopeLabel}」区`;
        importScriptBtn.addEventListener('click', () => importScriptInput.click());
        filterRow.append(importScriptBtn, importScriptInput);
      }
      toolbarSlot.append(filterRow);

      const batchBar = el('div', 'stm-extmgr-batch-bar');
      const batchLeft = el('div', 'stm-extmgr-batch-group');
      const allFilteredSelected =
        filtered.length > 0 && filtered.every(s => scriptMgrUi.selected.has(s.id));
      const selectAllBtn = el(
        'button',
        'stm-pill-btn stm-scrmgr-select-all-btn',
        allFilteredSelected ? '取消全选' : `全选当前 (${filtered.length})`,
      );
      selectAllBtn.type = 'button';
      selectAllBtn.disabled = filtered.length === 0;
      selectAllBtn.addEventListener('click', () => {
        scriptMgrUi.confirmDelete = false;
        if (allFilteredSelected) {
          for (const s of filtered) scriptMgrUi.selected.delete(s.id);
        } else {
          for (const s of filtered) scriptMgrUi.selected.add(s.id);
        }
        renderScriptDynamicParts();
      });
      batchLeft.append(selectAllBtn);
      if (selCount > 0) {
        batchLeft.append(el('span', 'stm-extmgr-sel-count', `已选 ${selCount} 个`));
      }

      const batchRight = el('div', 'stm-extmgr-batch-group');
      const enableBtn = el('button', 'stm-pill-btn is-primary stm-scrmgr-batch-enable-btn', '批量启用');
      enableBtn.type = 'button';
      enableBtn.disabled = !snap.writable || selCount === 0;
      enableBtn.addEventListener('click', () => {
        scriptMgrUi.confirmDelete = false;
        scriptMgrUi.moveBoxOpen = false;
        const res = batchToggleTavernHelperScripts(
          scriptMgrUi.scope,
          [...scriptMgrUi.selected],
          true,
          { root: globalThis },
        );
        if (!res.ok) {
          scriptMgrUi.error = '批量启用脚本失败，请检查酒馆助手状态。';
        } else {
          scriptMgrUi.error = '';
          scriptMgrUi.notice =
            res.affectedCount > 0
              ? `已单次原子启用 ${res.affectedCount} 个脚本。`
              : '所选脚本均已处于启用状态。';
          toastMessage(scriptMgrUi.notice, res.affectedCount > 0 ? 'success' : 'info');
        }
        renderScriptDynamicParts({ reloadFromHost: true });
      });

      const disableBtn = el('button', 'stm-pill-btn stm-scrmgr-batch-disable-btn', '批量停用');
      disableBtn.type = 'button';
      disableBtn.disabled = !snap.writable || selCount === 0;
      disableBtn.addEventListener('click', () => {
        scriptMgrUi.confirmDelete = false;
        scriptMgrUi.moveBoxOpen = false;
        const res = batchToggleTavernHelperScripts(
          scriptMgrUi.scope,
          [...scriptMgrUi.selected],
          false,
          { root: globalThis },
        );
        if (!res.ok) {
          scriptMgrUi.error = '批量停用脚本失败，请检查酒馆助手状态。';
        } else {
          scriptMgrUi.error = '';
          scriptMgrUi.notice =
            res.affectedCount > 0
              ? `已单次原子停用 ${res.affectedCount} 个脚本。`
              : '所选脚本均已处于停用状态。';
          toastMessage(scriptMgrUi.notice, res.affectedCount > 0 ? 'success' : 'info');
        }
        renderScriptDynamicParts({ reloadFromHost: true });
      });

      const moveBtn = el(
        'button',
        `stm-pill-btn stm-scrmgr-batch-move-btn${scriptMgrUi.moveBoxOpen ? ' is-active' : ''}`,
        '归入文件夹',
      );
      moveBtn.type = 'button';
      moveBtn.disabled = !snap.writable || selCount === 0;
      moveBtn.addEventListener('click', () => {
        scriptMgrUi.confirmDelete = false;
        scriptMgrUi.moveBoxOpen = !scriptMgrUi.moveBoxOpen;
        if (scriptMgrUi.moveBoxOpen) {
          scriptMgrUi.moveTarget = snap.folders.length > 0 ? snap.folders[0].id : '__new__';
        }
        renderScriptDynamicParts();
      });

      const exportBtn = el('button', 'stm-pill-btn stm-scrmgr-batch-export-btn', '批量导出');
      exportBtn.type = 'button';
      exportBtn.disabled = selCount === 0;
      exportBtn.addEventListener('click', () => {
        const list = collectTavernHelperScriptsForExport(
          scriptMgrUi.scope,
          [...scriptMgrUi.selected],
          { root: globalThis },
        );
        if (list.length === 0) return;
        const payload = list.length === 1 ? list[0] : list;
        const filename = `tavern-helper-${scriptMgrUi.scope}-scripts-${list.length}.json`;
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        void saveExportBlob(blob, filename, {
          doc: globalThis.document,
          root: globalThis,
          fallbackTitle: '导出酒馆助手脚本',
        });
        scriptMgrUi.notice = `已导出 ${list.length} 个脚本至 ${filename}`;
        renderScriptDynamicParts();
      });

      const delBtn = el('button', 'stm-pill-btn is-danger stm-scrmgr-batch-delete-btn', '批量删除');
      delBtn.type = 'button';
      delBtn.disabled = !snap.writable || selCount === 0;
      delBtn.addEventListener('click', () => {
        scriptMgrUi.moveBoxOpen = false;
        scriptMgrUi.confirmDelete = !scriptMgrUi.confirmDelete;
        renderScriptDynamicParts();
      });

      batchRight.append(enableBtn, disableBtn, moveBtn, exportBtn, delBtn);
      batchBar.append(batchLeft, batchRight);
      toolbarSlot.append(batchBar);

      // 4. 内联归入文件夹 / 删除二次确认
      actionSlot.replaceChildren();
      if (scriptMgrUi.moveBoxOpen && selCount > 0) {
        const moveBox = el('div', 'stm-extmgr-confirm-box stm-scrmgr-move-box');
        moveBox.append(
          el('div', 'stm-extmgr-confirm-title', `将已选的 ${selCount} 个脚本归入文件夹`),
        );
        const moveCtrl = el('div', 'stm-scrmgr-move-row');
        const targetSel = el('select', 'stm-api-select stm-scrmgr-move-select');
        const appendTargetOpt = (val, text) => {
          const o = el('option', '', text);
          o.value = val;
          o.selected = scriptMgrUi.moveTarget === val;
          targetSel.append(o);
        };
        for (const f of snap.folders) {
          appendTargetOpt(f.id, `文件夹：${f.name}`);
        }
        appendTargetOpt('__new__', '+ 新建文件夹…');
        appendTargetOpt('__root__', '移出到根目录（不归文件夹）');
        targetSel.value = scriptMgrUi.moveTarget;
        targetSel.addEventListener('change', () => {
          scriptMgrUi.moveTarget = targetSel.value;
          renderScriptDynamicParts();
        });
        moveCtrl.append(targetSel);

        let newNameInput = null;
        if (scriptMgrUi.moveTarget === '__new__') {
          newNameInput = el('input', 'stm-api-input stm-compact-input stm-scrmgr-new-folder-input');
          newNameInput.type = 'text';
          newNameInput.placeholder = '输入新文件夹名（如：美化配套 / 状态栏）';
          newNameInput.maxLength = 32;
          newNameInput.value = scriptMgrUi.newFolderName;
          newNameInput.addEventListener('input', () => {
            scriptMgrUi.newFolderName = newNameInput.value;
          });
          moveCtrl.append(newNameInput);
        }
        moveBox.append(moveCtrl);

        const moveActions = el('div', 'stm-extmgr-confirm-actions');
        const okMoveBtn = el(
          'button',
          'stm-pill-btn is-primary stm-scrmgr-confirm-move-btn',
          `确认归入 (${selCount})`,
        );
        okMoveBtn.type = 'button';
        okMoveBtn.addEventListener('click', () => {
          const isNew = scriptMgrUi.moveTarget === '__new__';
          if (isNew && !String(scriptMgrUi.newFolderName || '').trim()) {
            toastMessage('请先输入新文件夹名称', 'warning');
            return;
          }
          const res = batchMoveTavernHelperScriptsToFolder(
            scriptMgrUi.scope,
            [...scriptMgrUi.selected],
            isNew ? '' : scriptMgrUi.moveTarget,
            {
              root: globalThis,
              newFolderName: isNew ? scriptMgrUi.newFolderName : '',
            },
          );
          if (!res.ok) {
            scriptMgrUi.error = '移动脚本失败，请重试。';
          } else {
            scriptMgrUi.error = '';
            scriptMgrUi.moveBoxOpen = false;
            scriptMgrUi.newFolderName = '';
            scriptMgrUi.selected.clear();
            scriptMgrUi.notice = `已将 ${res.movedCount} 个脚本移入「${res.targetName}」。`;
            toastMessage(scriptMgrUi.notice, 'success');
          }
          renderScriptDynamicParts({ reloadFromHost: true });
        });
        const cancelMoveBtn = el('button', 'stm-pill-btn', '取消');
        cancelMoveBtn.type = 'button';
        cancelMoveBtn.addEventListener('click', () => {
          scriptMgrUi.moveBoxOpen = false;
          renderScriptDynamicParts();
        });
        moveActions.append(okMoveBtn, cancelMoveBtn);
        moveBox.append(moveActions);
        actionSlot.append(moveBox);
      } else if (scriptMgrUi.confirmDelete && selCount > 0) {
        const box = el('div', 'stm-extmgr-confirm-box');
        box.append(
          el('div', 'stm-extmgr-confirm-title', `确认永久删除这 ${selCount} 个酒馆助手脚本？`),
          el('div', 'stm-extmgr-confirm-list', selectedItems.map(s => s.name).join('、')),
        );
        const actions = el('div', 'stm-extmgr-confirm-actions');
        const confirmBtn = el(
          'button',
          'stm-pill-btn is-danger stm-scrmgr-confirm-del-btn',
          `确认删除 (${selCount})`,
        );
        confirmBtn.type = 'button';
        confirmBtn.addEventListener('click', () => {
          const res = batchDeleteTavernHelperScripts(
            scriptMgrUi.scope,
            [...scriptMgrUi.selected],
            { root: globalThis },
          );
          scriptMgrUi.confirmDelete = false;
          if (!res.ok) {
            scriptMgrUi.error = '批量删除脚本失败，请检查酒馆助手状态。';
          } else {
            scriptMgrUi.error = '';
            scriptMgrUi.selected.clear();
            scriptMgrUi.notice = `已单次原子删除 ${res.deletedCount} 个脚本。`;
            toastMessage(scriptMgrUi.notice, 'success');
          }
          renderScriptDynamicParts({ reloadFromHost: true });
        });
        const cancelBtn = el('button', 'stm-pill-btn', '取消');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => {
          scriptMgrUi.confirmDelete = false;
          renderScriptDynamicParts();
        });
        actions.append(confirmBtn, cancelBtn);
        box.append(actions);
        actionSlot.append(box);
      }

      if (keepListDom) {
        restoreScriptBodyScroll(prevBodyScroll);
        return;
      }

      // 5. 脚本清单
      const prevListMinH = listSlot.style?.minHeight || '';
      const prevListH = Number(listSlot.offsetHeight || 0);
      if (prevListH > 0 && listSlot.style) {
        listSlot.style.minHeight = `${prevListH}px`;
      }
      listSlot.replaceChildren();
      const finishScriptList = () => {
        if (listSlot.style) listSlot.style.minHeight = prevListMinH;
        restoreScriptBodyScroll(prevBodyScroll);
      };
      if (snap.unavailableReason === 'no_character') {
        listSlot.append(
          el(
            'div',
            'stm-extmgr-empty',
            '当前未进入角色卡对话，进入任意角色聊天后即可在此批量管理该角色的局部脚本。',
          ),
        );
        finishScriptList();
        return;
      }
      if (snap.scripts.length === 0) {
        const label =
          TAVERN_HELPER_SCRIPT_SCOPES.find(s => s.id === scriptMgrUi.scope)?.label || '当前分区';
        listSlot.append(el('div', 'stm-extmgr-empty', `「${label}」暂无酒馆助手脚本。`));
        finishScriptList();
        return;
      }
      if (filtered.length === 0) {
        listSlot.append(el('div', 'stm-extmgr-empty', '没有符合当前筛选条件的脚本。'));
        finishScriptList();
        return;
      }

      const listEl = el('div', 'stm-extmgr-list');
      for (const item of filtered) {
        const checked = scriptMgrUi.selected.has(item.id);
        const row = el(
          'label',
          `stm-extmgr-row stm-scrmgr-row${checked ? ' is-selected' : ''}${item.effectiveEnabled ? '' : ' is-disabled'}`,
        );
        row.dataset.scriptId = item.id;

        const cb = el('input', 'stm-extmgr-check');
        cb.type = 'checkbox';
        cb.checked = checked;
        cb.addEventListener('change', () => {
          scriptMgrUi.confirmDelete = false;
          if (cb.checked) scriptMgrUi.selected.add(item.id);
          else scriptMgrUi.selected.delete(item.id);
          row.classList.toggle('is-selected', cb.checked);
          renderScriptDynamicParts({ keepListDom: true });
        });

        const info = el('div', 'stm-extmgr-row-info');
        const head = el('div', 'stm-extmgr-row-head');
        head.append(el('strong', 'stm-extmgr-row-name', item.name));
        if (item.folderName) {
          head.append(
            el(
              'span',
              `stm-extmgr-tag${item.folderEnabled ? '' : ' is-off'}`,
              item.folderEnabled ? item.folderName : `${item.folderName} (夹已关)`,
            ),
          );
        }
        head.append(
          el(
            'span',
            `stm-extmgr-tag ${item.effectiveEnabled ? 'is-on' : 'is-off'}`,
            item.effectiveEnabled ? '已启用' : '已停用',
          ),
        );
        if (item.buttonCount > 0) {
          head.append(el('span', 'stm-extmgr-tag', `${item.buttonCount} 按钮`));
        }
        info.append(head);

        if (item.info) {
          info.append(el('div', 'stm-extmgr-row-sub', item.info));
        }

        row.append(cb, info);
        listEl.append(row);
      }
      listSlot.append(listEl);

      listSlot.append(
        el(
          'p',
          'stm-ver-foot-hint',
          '通过《酒馆助手》官方脚本树接口单次原子写入：批量启用位于停用文件夹内的脚本时会自动放行父文件夹，批量删除绝不破坏文件夹容器。',
        ),
      );
      finishScriptList();
    };

    renderScriptDynamicParts();
  }

  function renderRegexBatchSection(container) {
    const readRegexGroups = () => {
      const cur = store?.get?.();
      return Array.isArray(cur?.tidy?.regexGroups) ? cur.tidy.regexGroups : [];
    };

    const formatScopeBadge = snap => {
      if (snap.unavailableReason === 'no_character') return '未进卡';
      if (snap.unavailableReason === 'group_chat') return '群聊不支持';
      if (snap.unavailableReason === 'no_preset') return '未就绪';
      if (snap.scope !== 'global' && !snap.scopeAllowed && snap.totalCount > 0) {
        return `总关 · 0/${snap.totalCount}`;
      }
      return `${snap.enabledCount}/${snap.totalCount}`;
    };

    const scopeSnapshots = {};
    for (const sc of REGEX_BATCH_SCOPES) {
      scopeSnapshots[sc.id] = readRegexScopeScripts(sc.id, {
        getContext,
        regexGroups: sc.id === 'global' ? readRegexGroups() : [],
      });
    }

    const globalSnap = scopeSnapshots.global;
    if (!globalSnap.available) {
      container.append(
        el(
          'div',
          'stm-extmgr-empty stm-rxmgr-unavailable',
          '暂未读取到酒馆正则上下文，请稍后点右上角「刷新」重试。',
        ),
      );
      return;
    }

    // 1. 作用域切换条（全局正则 / 预设正则 / 局部正则）
    const scopeTabs = el('div', 'stm-scrmgr-scopes stm-rxmgr-scopes');
    for (const sc of REGEX_BATCH_SCOPES) {
      const snap = scopeSnapshots[sc.id];
      const active = regexMgrUi.scope === sc.id;
      const btn = el(
        'button',
        `stm-pill-btn stm-scrmgr-scope-btn stm-rxmgr-scope-btn${active ? ' is-active' : ''}`,
      );
      btn.type = 'button';
      btn.dataset.regexScope = sc.id;
      btn.append(
        el('span', '', sc.label),
        el('span', 'stm-scrmgr-scope-count stm-rxmgr-scope-count', formatScopeBadge(snap)),
      );
      btn.addEventListener('click', () => {
        if (regexMgrUi.scope === sc.id || regexMgrUi.busy) return;
        regexMgrUi.scope = sc.id;
        regexMgrUi.selected.clear();
        regexMgrUi.groupFilter = 'all';
        regexMgrUi.confirmDelete = false;
        regexMgrUi.groupBoxOpen = false;
        regexMgrUi.notice = '';
        regexMgrUi.error = '';
        render();
      });
      scopeTabs.append(btn);
    }
    container.append(scopeTabs);

    const bannerSlot = el('div', 'stm-extmgr-banner-slot');
    const searchRow = el('div', 'stm-extmgr-search-row');
    const searchInput = el('input', 'stm-api-input stm-compact-input stm-rxmgr-search-input');
    searchInput.type = 'search';
    searchInput.placeholder = '搜索正则名称、匹配表达式或分组…';
    searchInput.value = regexMgrUi.query;
    searchInput.addEventListener('input', () => {
      regexMgrUi.query = searchInput.value;
      renderRegexDynamicParts();
    });
    searchRow.append(searchInput);

    const toolbarSlot = el('div', 'stm-extmgr-toolbar-slot');
    const actionSlot = el('div', 'stm-extmgr-confirm-slot');
    const listSlot = el('div', 'stm-extmgr-list-slot');
    container.append(bannerSlot, searchRow, toolbarSlot, actionSlot, listSlot);

    const refreshScopeTabBadges = () => {
      const groups = readRegexGroups();
      for (const sc of REGEX_BATCH_SCOPES) {
        const fresh = readRegexScopeScripts(sc.id, {
          getContext,
          regexGroups: sc.id === 'global' ? groups : [],
        });
        scopeSnapshots[sc.id] = fresh;
        const btn =
          scopeTabs.querySelector?.(`[data-regex-scope="${sc.id}"]`) ||
          [...(scopeTabs.children || [])].find(n => n?.dataset?.regexScope === sc.id);
        const badge = btn?.querySelector?.('.stm-rxmgr-scope-count');
        if (badge) {
          badge.textContent = formatScopeBadge(fresh);
        }
      }
    };

    const restoreRegexBodyScroll = prevScroll => {
      if (!bodyEl || prevScroll <= 0) return;
      const apply = () => {
        if (bodyEl) bodyEl.scrollTop = prevScroll;
      };
      apply();
      if (typeof globalThis.requestAnimationFrame === 'function') {
        globalThis.requestAnimationFrame(() => {
          apply();
          globalThis.requestAnimationFrame(apply);
        });
      }
    };

    const renderRegexDynamicParts = ({ reloadFromHost = false, keepListDom = false } = {}) => {
      const prevBodyScroll = bodyEl ? bodyEl.scrollTop || 0 : 0;
      if (reloadFromHost) {
        refreshScopeTabBadges();
      }
      const snap =
        scopeSnapshots[regexMgrUi.scope] ||
        readRegexScopeScripts(regexMgrUi.scope, {
          getContext,
          regexGroups: regexMgrUi.scope === 'global' ? readRegexGroups() : [],
        });
      const validIds = new Set(snap.scripts.map(s => s.id));
      for (const id of [...regexMgrUi.selected]) {
        if (!validIds.has(id)) regexMgrUi.selected.delete(id);
      }
      if (
        regexMgrUi.scope !== 'global' ||
        (regexMgrUi.groupFilter !== 'all' &&
          regexMgrUi.groupFilter !== '__ungroup__' &&
          !snap.groups.some(g => g.id === regexMgrUi.groupFilter))
      ) {
        regexMgrUi.groupFilter = 'all';
      }

      const q = String(regexMgrUi.query || '').trim().toLowerCase();
      const filtered = snap.scripts.filter(item => {
        if (regexMgrUi.filter === 'enabled' && !item.enabled) return false;
        if (regexMgrUi.filter === 'disabled' && item.enabled) return false;
        if (regexMgrUi.scope === 'global') {
          if (regexMgrUi.groupFilter === '__ungroup__' && item.groupIds.length > 0) return false;
          if (
            regexMgrUi.groupFilter !== 'all' &&
            regexMgrUi.groupFilter !== '__ungroup__' &&
            !item.groupIds.includes(regexMgrUi.groupFilter)
          ) {
            return false;
          }
        }
        if (q) {
          const hay = `${item.name} ${item.findRegex} ${item.groupNames.join(' ')} ${item.modeLabel} ${item.placementLabels.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const selectedItems = snap.scripts.filter(s => regexMgrUi.selected.has(s.id));
      const selCount = selectedItems.length;
      const disabledCount = snap.totalCount - snap.enabledCount;
      const scopeLabel =
        REGEX_BATCH_SCOPES.find(s => s.id === regexMgrUi.scope)?.label || '正则';

      // 2. 通知栏 + 预设/局部正则总开关提醒与双向控制
      bannerSlot.replaceChildren();
      const scopePaused = regexMgrUi.scope !== 'global' && !snap.unavailableReason && !snap.scopeAllowed;
      if (regexMgrUi.scope !== 'global' && !snap.unavailableReason) {
        const targetTip = snap.scopeTargetName ? `「${snap.scopeTargetName}」` : '';
        const allowBanner = el(
          'div',
          `stm-extmgr-banner stm-rxmgr-allow-banner${scopePaused ? '' : ' is-active-bar'}`,
        );
        allowBanner.append(
          el(
            'span',
            'stm-rxmgr-allow-text',
            scopePaused
              ? `当前${regexMgrUi.scope === 'preset' ? '预设' : '角色'}${targetTip}未开启「允许${scopeLabel}」整组总开关，下方单条即使开启也暂不生效。`
              : `当前${regexMgrUi.scope === 'preset' ? '预设' : '角色'}${targetTip}已开启「允许${scopeLabel}」整组总开关。`,
          ),
        );
        const allowBtn = el(
          'button',
          `stm-pill-btn ${scopePaused ? 'is-primary' : ''} stm-rxmgr-allow-scope-btn`,
          scopePaused ? `开启${scopeLabel}` : `暂停${scopeLabel}`,
        );
        allowBtn.type = 'button';
        allowBtn.addEventListener('click', () => {
          const wantAllow = scopePaused;
          const res = setRegexScopeAllowed(regexMgrUi.scope, wantAllow, {
            getContext,
            doc: globalThis.document,
          });
          if (res.ok) {
            regexMgrUi.error = '';
            regexMgrUi.notice = wantAllow
              ? `已开启当前${scopeLabel}整组总开关。`
              : `已暂停当前${scopeLabel}整组总开关（组内条目均暂不生效）。`;
            toastMessage(regexMgrUi.notice, wantAllow ? 'success' : 'info');
          } else {
            regexMgrUi.error = `${wantAllow ? '开启' : '暂停'}${scopeLabel}总开关失败，请在酒馆原生正则面板确认。`;
          }
          renderRegexDynamicParts({ reloadFromHost: true });
        });
        allowBanner.append(allowBtn);
        bannerSlot.append(allowBanner);
      }
      if (regexMgrUi.error) {
        bannerSlot.append(el('div', 'stm-extmgr-banner is-error', regexMgrUi.error));
      } else if (regexMgrUi.notice) {
        bannerSlot.append(el('div', 'stm-extmgr-banner', regexMgrUi.notice));
      }

      // 3. 筛选与批量工具条
      toolbarSlot.replaceChildren();
      const filterRow = el('div', 'stm-extmgr-filter-row');
      for (const [fid, label] of [
        ['all', `全部 (${snap.totalCount})`],
        ['enabled', scopePaused ? `条目已开 (${snap.enabledCount}·未生效)` : `已启用 (${snap.enabledCount})`],
        ['disabled', `已停用 (${disabledCount})`],
      ]) {
        const fBtn = el(
          'button',
          `stm-pill-btn stm-rxmgr-filter-btn${regexMgrUi.filter === fid ? ' is-active' : ''}`,
          label,
        );
        fBtn.type = 'button';
        fBtn.dataset.regexFilter = fid;
        fBtn.addEventListener('click', () => {
          regexMgrUi.filter = fid;
          renderRegexDynamicParts();
        });
        filterRow.append(fBtn);
      }

      if (regexMgrUi.scope === 'global' && snap.groups.length > 0) {
        const groupSel = el('select', 'stm-api-select stm-scrmgr-folder-select stm-rxmgr-group-select');
        groupSel.setAttribute('aria-label', '按全局正则分组筛选');
        const addOpt = (val, text) => {
          const o = el('option', '', text);
          o.value = val;
          o.selected = regexMgrUi.groupFilter === val;
          groupSel.append(o);
        };
        addOpt('all', '全部分组');
        addOpt('__ungroup__', '未分组');
        for (const g of snap.groups) {
          addOpt(g.id, `${g.name} (${g.scriptCount})`);
        }
        groupSel.value = regexMgrUi.groupFilter;
        groupSel.addEventListener('change', () => {
          regexMgrUi.groupFilter = groupSel.value;
          renderRegexDynamicParts();
        });
        filterRow.append(groupSel);
      }

      if (snap.available && !snap.unavailableReason) {
        const importRxInput = el('input', 'stm-rxmgr-import-input');
        importRxInput.type = 'file';
        importRxInput.accept = '.json,application/json';
        importRxInput.multiple = true;
        importRxInput.hidden = true;
        importRxInput.addEventListener('change', async () => {
          const files = Array.from(importRxInput.files || []);
          importRxInput.value = '';
          if (files.length === 0 || regexMgrUi.busy) return;
          regexMgrUi.busy = true;
          renderRegexDynamicParts();
          try {
            const allPayloads = [];
            const badFiles = [];
            for (const file of files) {
              try {
                const text = await file.text();
                const parsed = JSON.parse(text);
                if (Array.isArray(parsed)) allPayloads.push(...parsed);
                else if (parsed && Array.isArray(parsed.regex_scripts)) allPayloads.push(...parsed.regex_scripts);
                else if (parsed && Array.isArray(parsed.scripts)) allPayloads.push(...parsed.scripts);
                else if (parsed && Array.isArray(parsed.regex)) allPayloads.push(...parsed.regex);
                else allPayloads.push(parsed);
              } catch {
                badFiles.push(file.name || '未命名文件');
              }
            }
            if (allPayloads.length === 0) {
              regexMgrUi.error = badFiles.length
                ? `文件不是有效的 JSON：${badFiles.join('、')}`
                : '未读取到可导入的正则内容。';
              regexMgrUi.notice = '';
              return;
            }
            const res = await importRegexScriptsToScope(regexMgrUi.scope, allPayloads, {
              getContext,
              doc: globalThis.document,
            });
            if (!res.ok) {
              regexMgrUi.error =
                res.reason === 'no_valid_regex'
                  ? '所选 JSON 中未识别到有效的酒馆正则格式。'
                  : `导入${scopeLabel}失败，请先确认已选中目标预设或角色卡。`;
              regexMgrUi.notice = '';
              toastMessage(regexMgrUi.error, 'error');
              return;
            }
            const parts = [];
            if (res.added > 0) parts.push(`新增 ${res.added} 条`);
            if (res.updated > 0) parts.push(`更新 ${res.updated} 条`);
            if (res.skipped > 0) parts.push(`跳过无效 ${res.skipped} 项`);
            if (badFiles.length > 0) parts.push(`解析失败 ${badFiles.length} 个文件`);
            const pauseTip = res.scopePaused ? `（提醒：当前${scopeLabel}总开关未开启，可在上方一键开启）` : '';
            regexMgrUi.error = '';
            regexMgrUi.notice = `已导入${scopeLabel}：${parts.join('，')}。${pauseTip}`;
            toastMessage(`已导入 ${res.total} 条${scopeLabel}`, 'success');
          } catch (err) {
            regexMgrUi.error = err?.message || `导入${scopeLabel}失败`;
            toastMessage(regexMgrUi.error, 'error');
          } finally {
            regexMgrUi.busy = false;
            renderRegexDynamicParts({ reloadFromHost: true });
          }
        });

        const importRxBtn = el('button', 'stm-pill-btn is-primary stm-rxmgr-import-btn', '+ 导入正则');
        importRxBtn.type = 'button';
        importRxBtn.disabled = regexMgrUi.busy || !snap.writable;
        importRxBtn.title = `导入一个或多个 .json 正则文件到当前「${scopeLabel}」区`;
        importRxBtn.addEventListener('click', () => importRxInput.click());
        filterRow.append(importRxBtn, importRxInput);
      }
      toolbarSlot.append(filterRow);

      const batchBar = el('div', 'stm-extmgr-batch-bar');
      const batchLeft = el('div', 'stm-extmgr-batch-group');
      const allFilteredSelected =
        filtered.length > 0 && filtered.every(s => regexMgrUi.selected.has(s.id));
      const selectAllBtn = el(
        'button',
        'stm-pill-btn stm-rxmgr-select-all-btn',
        allFilteredSelected ? '取消全选' : `全选当前 (${filtered.length})`,
      );
      selectAllBtn.type = 'button';
      selectAllBtn.disabled = filtered.length === 0 || regexMgrUi.busy;
      selectAllBtn.addEventListener('click', () => {
        regexMgrUi.confirmDelete = false;
        if (allFilteredSelected) {
          for (const s of filtered) regexMgrUi.selected.delete(s.id);
        } else {
          for (const s of filtered) regexMgrUi.selected.add(s.id);
        }
        renderRegexDynamicParts();
      });
      batchLeft.append(selectAllBtn);
      if (selCount > 0) {
        batchLeft.append(el('span', 'stm-extmgr-sel-count', `已选 ${selCount} 条`));
      }

      const batchRight = el('div', 'stm-extmgr-batch-group');

      const runToggle = async targetEnabled => {
        if (regexMgrUi.busy || selCount === 0) return;
        regexMgrUi.confirmDelete = false;
        regexMgrUi.groupBoxOpen = false;
        regexMgrUi.busy = true;
        renderRegexDynamicParts();
        try {
          const res = await batchToggleRegexScripts(
            regexMgrUi.scope,
            [...regexMgrUi.selected],
            targetEnabled,
            { getContext, doc: globalThis.document },
          );
          if (!res.ok) {
            regexMgrUi.error = `批量${targetEnabled ? '启用' : '停用'}${scopeLabel}失败，请稍后重试。`;
          } else {
            let autoAllowedScope = false;
            if (targetEnabled && scopePaused) {
              const allowRes = setRegexScopeAllowed(regexMgrUi.scope, true, {
                getContext,
                doc: globalThis.document,
              });
              autoAllowedScope = Boolean(allowRes?.ok);
            }
            regexMgrUi.error = '';
            const allowSuffix = autoAllowedScope ? `（已同步开启整组${scopeLabel}总开关）` : '';
            regexMgrUi.notice =
              res.affectedCount > 0
                ? `已批量${targetEnabled ? '启用' : '停用'} ${res.affectedCount} 条${scopeLabel}${allowSuffix}。`
                : autoAllowedScope
                  ? `已开启整组${scopeLabel}总开关，所选条目现已生效。`
                  : `所选${scopeLabel}均已处于${targetEnabled ? '启用' : '停用'}状态。`;
            toastMessage(
              regexMgrUi.notice,
              res.affectedCount > 0 || autoAllowedScope ? 'success' : 'info',
            );
          }
        } finally {
          regexMgrUi.busy = false;
          renderRegexDynamicParts({ reloadFromHost: true });
        }
      };

      const enableBtn = el('button', 'stm-pill-btn is-primary stm-rxmgr-batch-enable-btn', '批量启用');
      enableBtn.type = 'button';
      enableBtn.disabled = !snap.writable || selCount === 0 || regexMgrUi.busy;
      enableBtn.addEventListener('click', () => {
        void runToggle(true);
      });

      const disableBtn = el('button', 'stm-pill-btn stm-rxmgr-batch-disable-btn', '批量停用');
      disableBtn.type = 'button';
      disableBtn.disabled = !snap.writable || selCount === 0 || regexMgrUi.busy;
      disableBtn.addEventListener('click', () => {
        void runToggle(false);
      });

      batchRight.append(enableBtn, disableBtn);

      if (regexMgrUi.scope === 'global') {
        const groupBtn = el(
          'button',
          `stm-pill-btn stm-rxmgr-batch-group-btn${regexMgrUi.groupBoxOpen ? ' is-active' : ''}`,
          '归入分组',
        );
        groupBtn.type = 'button';
        groupBtn.disabled = selCount === 0 || regexMgrUi.busy;
        groupBtn.addEventListener('click', () => {
          regexMgrUi.confirmDelete = false;
          regexMgrUi.groupBoxOpen = !regexMgrUi.groupBoxOpen;
          if (regexMgrUi.groupBoxOpen) {
            regexMgrUi.groupTarget = snap.groups.length > 0 ? snap.groups[0].id : '__new__';
          }
          renderRegexDynamicParts();
        });
        batchRight.append(groupBtn);
      }

      const exportBtn = el('button', 'stm-pill-btn stm-rxmgr-batch-export-btn', '批量导出');
      exportBtn.type = 'button';
      exportBtn.disabled = selCount === 0 || regexMgrUi.busy;
      exportBtn.addEventListener('click', () => {
        const list = collectRegexScriptsForExport(regexMgrUi.scope, [...regexMgrUi.selected], {
          getContext,
        });
        if (list.length === 0) return;
        const payload = list.length === 1 ? list[0] : list;
        const filename = `sillytavern-${regexMgrUi.scope}-regex-${list.length}.json`;
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        void saveExportBlob(blob, filename, {
          doc: globalThis.document,
          root: globalThis,
          fallbackTitle: '导出酒馆正则',
        });
        regexMgrUi.error = '';
        regexMgrUi.notice = `已导出 ${list.length} 条${scopeLabel}至 ${filename}`;
        renderRegexDynamicParts();
      });

      const delBtn = el('button', 'stm-pill-btn is-danger stm-rxmgr-batch-delete-btn', '批量删除');
      delBtn.type = 'button';
      delBtn.disabled = !snap.writable || selCount === 0 || regexMgrUi.busy;
      delBtn.addEventListener('click', () => {
        regexMgrUi.groupBoxOpen = false;
        regexMgrUi.confirmDelete = !regexMgrUi.confirmDelete;
        renderRegexDynamicParts();
      });

      batchRight.append(exportBtn, delBtn);
      batchBar.append(batchLeft, batchRight);
      toolbarSlot.append(batchBar);

      // 4. 内联归入分组 / 删除二次确认
      actionSlot.replaceChildren();
      if (regexMgrUi.scope === 'global' && regexMgrUi.groupBoxOpen && selCount > 0) {
        const groupBox = el('div', 'stm-extmgr-confirm-box stm-rxmgr-group-box');
        groupBox.append(
          el('div', 'stm-extmgr-confirm-title', `将已选的 ${selCount} 条全局正则归入分组`),
        );
        const groupCtrl = el('div', 'stm-scrmgr-move-row');
        const targetSel = el('select', 'stm-api-select stm-scrmgr-move-select');
        const appendTargetOpt = (val, text) => {
          const o = el('option', '', text);
          o.value = val;
          o.selected = regexMgrUi.groupTarget === val;
          targetSel.append(o);
        };
        for (const g of snap.groups) {
          appendTargetOpt(g.id, `分组：${g.name}`);
        }
        appendTargetOpt('__new__', '+ 新建分组…');
        appendTargetOpt('__ungroup__', '移出所有分组（改为未分组）');
        targetSel.value = regexMgrUi.groupTarget;
        targetSel.addEventListener('change', () => {
          regexMgrUi.groupTarget = targetSel.value;
          renderRegexDynamicParts();
        });
        groupCtrl.append(targetSel);

        if (regexMgrUi.groupTarget === '__new__') {
          const newNameInput = el(
            'input',
            'stm-api-input stm-compact-input stm-rxmgr-new-group-input',
          );
          newNameInput.type = 'text';
          newNameInput.placeholder = '输入新分组名（如：美化配套 / 思维链清理）';
          newNameInput.maxLength = 24;
          newNameInput.value = regexMgrUi.newGroupName;
          newNameInput.addEventListener('input', () => {
            regexMgrUi.newGroupName = newNameInput.value;
          });
          groupCtrl.append(newNameInput);
        }
        groupBox.append(groupCtrl);

        const groupActions = el('div', 'stm-extmgr-confirm-actions');
        const okGroupBtn = el(
          'button',
          'stm-pill-btn is-primary stm-rxmgr-confirm-group-btn',
          `确认归入 (${selCount})`,
        );
        okGroupBtn.type = 'button';
        okGroupBtn.addEventListener('click', () => {
          const isNew = regexMgrUi.groupTarget === '__new__';
          if (isNew && !String(regexMgrUi.newGroupName || '').trim()) {
            toastMessage('请先输入新分组名称', 'warning');
            return;
          }
          const curState = store?.get?.() || {};
          const curTidy = curState.tidy || {};
          const res = batchAssignGlobalRegexGroup(
            curTidy.regexGroups,
            [...regexMgrUi.selected],
            isNew ? '' : regexMgrUi.groupTarget,
            { newGroupName: isNew ? regexMgrUi.newGroupName : '' },
          );
          if (!res.ok) {
            regexMgrUi.error =
              res.reason === 'limit' ? '自定义分组最多支持 40 个。' : '归入分组失败，请重试。';
          } else {
            updateStoreFromDialog({ tidy: { ...curTidy, regexGroups: res.groups } }, { reRender: false });
            regexMgrUi.error = '';
            regexMgrUi.groupBoxOpen = false;
            regexMgrUi.newGroupName = '';
            regexMgrUi.selected.clear();
            regexMgrUi.notice =
              res.targetName === '未分组'
                ? `已将 ${res.movedCount} 条全局正则移出所有分组。`
                : `已将 ${res.movedCount} 条全局正则归入「${res.targetName}」（与原生正则面板分组同步）。`;
            toastMessage(regexMgrUi.notice, 'success');
          }
          renderRegexDynamicParts({ reloadFromHost: true });
        });
        const cancelGroupBtn = el('button', 'stm-pill-btn', '取消');
        cancelGroupBtn.type = 'button';
        cancelGroupBtn.addEventListener('click', () => {
          regexMgrUi.groupBoxOpen = false;
          renderRegexDynamicParts();
        });
        groupActions.append(okGroupBtn, cancelGroupBtn);
        groupBox.append(groupActions);
        actionSlot.append(groupBox);
      } else if (regexMgrUi.confirmDelete && selCount > 0) {
        const box = el('div', 'stm-extmgr-confirm-box');
        box.append(
          el('div', 'stm-extmgr-confirm-title', `确认永久删除这 ${selCount} 条${scopeLabel}？`),
          el('div', 'stm-extmgr-confirm-list', selectedItems.map(s => s.name).join('、')),
        );
        const actions = el('div', 'stm-extmgr-confirm-actions');
        const confirmBtn = el(
          'button',
          'stm-pill-btn is-danger stm-rxmgr-confirm-del-btn',
          `确认删除 (${selCount})`,
        );
        confirmBtn.type = 'button';
        confirmBtn.disabled = regexMgrUi.busy;
        confirmBtn.addEventListener('click', async () => {
          if (regexMgrUi.busy) return;
          regexMgrUi.busy = true;
          renderRegexDynamicParts();
          try {
            const res = await batchDeleteRegexScripts(
              regexMgrUi.scope,
              [...regexMgrUi.selected],
              { getContext, doc: globalThis.document },
            );
            regexMgrUi.confirmDelete = false;
            if (!res.ok) {
              regexMgrUi.error = `批量删除${scopeLabel}失败，请稍后重试。`;
            } else {
              regexMgrUi.error = '';
              regexMgrUi.selected.clear();
              regexMgrUi.notice = `已批量删除 ${res.deletedCount} 条${scopeLabel}。`;
              toastMessage(regexMgrUi.notice, 'success');
            }
          } finally {
            regexMgrUi.busy = false;
            renderRegexDynamicParts({ reloadFromHost: true });
          }
        });
        const cancelBtn = el('button', 'stm-pill-btn', '取消');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => {
          regexMgrUi.confirmDelete = false;
          renderRegexDynamicParts();
        });
        actions.append(confirmBtn, cancelBtn);
        box.append(actions);
        actionSlot.append(box);
      }

      if (keepListDom) {
        restoreRegexBodyScroll(prevBodyScroll);
        return;
      }

      // 5. 正则清单
      const prevListMinH = listSlot.style?.minHeight || '';
      const prevListH = Number(listSlot.offsetHeight || 0);
      if (prevListH > 0 && listSlot.style) {
        listSlot.style.minHeight = `${prevListH}px`;
      }
      listSlot.replaceChildren();
      const finishRegexList = () => {
        if (listSlot.style) listSlot.style.minHeight = prevListMinH;
        restoreRegexBodyScroll(prevBodyScroll);
      };
      if (snap.unavailableReason === 'no_character') {
        listSlot.append(
          el(
            'div',
            'stm-extmgr-empty',
            '当前未进入角色卡对话，进入任意角色聊天后即可在此批量管理该角色的局部正则。',
          ),
        );
        finishRegexList();
        return;
      }
      if (snap.unavailableReason === 'group_chat') {
        listSlot.append(
          el(
            'div',
            'stm-extmgr-empty',
            '酒馆原生限制群聊不支持编辑局部正则，请切回单人角色卡对话后再管理局部正则。',
          ),
        );
        finishRegexList();
        return;
      }
      if (snap.unavailableReason === 'no_preset') {
        listSlot.append(
          el(
            'div',
            'stm-extmgr-empty',
            '当前接口未就绪或未选中预设，请先在「预设与参数」中选择一个预设。',
          ),
        );
        finishRegexList();
        return;
      }
      if (snap.scripts.length === 0) {
        listSlot.append(el('div', 'stm-extmgr-empty', `「${scopeLabel}」暂无正则条目。`));
        finishRegexList();
        return;
      }
      if (filtered.length === 0) {
        listSlot.append(el('div', 'stm-extmgr-empty', '没有符合当前筛选条件的正则。'));
        finishRegexList();
        return;
      }

      const listEl = el('div', 'stm-extmgr-list');
      for (const item of filtered) {
        const checked = regexMgrUi.selected.has(item.id);
        const isPausedOn = Boolean(item.enabled && scopePaused);
        const row = el(
          'label',
          `stm-extmgr-row stm-rxmgr-row${checked ? ' is-selected' : ''}${item.enabled ? '' : ' is-disabled'}${isPausedOn ? ' is-scope-muted' : ''}`,
        );
        row.dataset.regexId = item.id;

        const cb = el('input', 'stm-extmgr-check');
        cb.type = 'checkbox';
        cb.checked = checked;
        cb.addEventListener('change', () => {
          regexMgrUi.confirmDelete = false;
          if (cb.checked) regexMgrUi.selected.add(item.id);
          else regexMgrUi.selected.delete(item.id);
          row.classList.toggle('is-selected', cb.checked);
          renderRegexDynamicParts({ keepListDom: true });
        });

        const info = el('div', 'stm-extmgr-row-info');
        const head = el('div', 'stm-extmgr-row-head');
        head.append(el('strong', 'stm-extmgr-row-name', item.name));
        for (const gName of item.groupNames) {
          head.append(el('span', 'stm-extmgr-tag', gName));
        }
        if (item.modeLabel) {
          head.append(el('span', 'stm-extmgr-tag', item.modeLabel));
        }
        if (item.placementLabels.length > 0) {
          head.append(el('span', 'stm-extmgr-tag', item.placementLabels.join(' · ')));
        }
        head.append(
          el(
            'span',
            `stm-extmgr-tag ${isPausedOn ? 'is-warn' : item.enabled ? 'is-on' : 'is-off'}`,
            isPausedOn ? '未生效（总开关已关）' : item.enabled ? '已启用' : '已停用',
          ),
        );
        info.append(head);

        if (item.findRegex) {
          info.append(el('div', 'stm-extmgr-row-sub stm-rxmgr-pattern', item.findRegex));
        }

        row.append(cb, info);
        listEl.append(row);
      }
      listSlot.append(listEl);

      listSlot.append(
        el(
          'p',
          'stm-ver-foot-hint',
          '直接读写酒馆官方正则数据（单次合并保存 + 原生正则面板静默对齐 + 单次防抖重载聊天）；批量导出为标准酒馆 JSON，可在原生正则面板直接回导。',
        ),
      );
      finishRegexList();
    };

    renderRegexDynamicParts();
  }

  function renderGamesSubView(container, current) {
    const doc = globalThis.document;
    const cfg = current.gamesConfig || { hiddenBuiltins: [], customGames: [] };
    const hiddenSet = new Set(Array.isArray(cfg.hiddenBuiltins) ? cfg.hiddenBuiltins : []);
    const customList = Array.isArray(cfg.customGames) ? cfg.customGames : [];
    if (customList.length > 0) {
      void syncLocalCustomGamesToServer(customList, { getContext });
    }

    const navBar = el('div', 'stm-subview-bar');
    const backBtn = el('button', 'stm-subview-back-btn');
    backBtn.type = 'button';
    backBtn.append(createIconNode(doc, 'back', 'stm-subview-back-svg'), el('span', '', '返回'));
    backBtn.addEventListener('click', () => {
      activeSubView = '';
      gamesAddFormOpen = false;
      gamesUrlFormOpen = false;
      expandedHelpKey = '';
      render();
    });

    const subTitle = el('strong', 'stm-subview-title', '候场小游戏设置');
    const rightSlot = el('div', 'stm-subview-right');
    if (typeof onOpenGamesFloat === 'function') {
      const openBtn = el('button', 'stm-pill-btn stm-games-open-float-btn', '打开浮窗');
      openBtn.type = 'button';
      openBtn.addEventListener('click', () => {
        handleOpenGamesFloatFromSettings();
      });
      rightSlot.append(openBtn);
    }
    navBar.append(backBtn, subTitle, rightSlot);
    container.append(navBar);

    // 1. 内置 4 款小游戏显隐开关
    container.append(el('div', 'stm-settings-subhead', '内置小游戏（按需显示或隐藏）'));
    const builtinGroup = el('div', 'stm-settings-group');
    for (const game of BUILTIN_MINI_GAMES) {
      const visible = !hiddenSet.has(game.id);
      builtinGroup.append(
        makeSwitchRow({
          helpKey: `games_builtin_${game.id}`,
          icon: 'gamepad',
          title: game.label,
          desc: game.desc,
          checked: visible,
          onChange: val => {
            const nextHidden = new Set(store.get().gamesConfig?.hiddenBuiltins || []);
            if (val) nextHidden.delete(game.id);
            else nextHidden.add(game.id);
            updateStoreFromDialog({
              gamesConfig: {
                ...store.get().gamesConfig,
                hiddenBuiltins: [...nextHidden],
              },
            });
          },
        }),
      );
    }
    container.append(builtinGroup);

    // 2. DIY 自定义小游戏（开放单文件 HTML 沙箱口子）
    container.append(el('div', 'stm-settings-subhead', 'DIY 自定义小游戏（开放 HTML 沙箱）'));
    const diyCard = el('div', 'stm-games-diy-card');
    diyCard.append(
      el(
        'div',
        'stm-games-diy-lead',
        '想玩扫雷、俄罗斯方块、贪吃蛇、合成小水果或电子木鱼？点下方复制编写规范发给任意 AI，拿到单文件 HTML 代码后直接导入或粘贴即可在浮窗里玩（自动跟随当前酒馆深浅配色、沙箱隔离不干扰酒馆、离线存本机不占设置体积）。',
      ),
    );

    const diyActions = el('div', 'stm-games-diy-actions');

    const copySpecBtn = el('button', 'stm-pill-btn stm-games-copy-spec-btn', '复制 AI 编写规范');
    copySpecBtn.type = 'button';
    copySpecBtn.addEventListener('click', async () => {
      const ok = await copyTextSafely(CUSTOM_GAME_AI_PROMPT, globalThis);
      if (ok) {
        toastMessage('已复制小游戏编写规范，直接贴给任意 AI 并写上你想玩的游戏名即可', 'success');
      } else {
        openDiagnosticCopyFallback(CUSTOM_GAME_AI_PROMPT, {
          root: globalThis,
          notify: toastMessage,
          title: 'AI 写小游戏规范提示词（可全选复制）',
          hint: '当前手机容器限制了自动剪贴板，点下方「再次复制」或长按文本框全选拷贝后发给任意 AI 即可：',
          successMsg: '已复制小游戏编写规范，直接贴给任意 AI 即可',
        });
      }
    });

    const importFileInput = el('input', 'stm-games-file-input');
    importFileInput.type = 'file';
    importFileInput.accept = '.html,.htm,text/html';
    importFileInput.hidden = true;
    importFileInput.addEventListener('change', async () => {
      const file = importFileInput.files?.[0];
      importFileInput.value = '';
      if (!file) return;
      try {
        const htmlText = await file.text();
        const baseName = String(file.name || '自定义小游戏')
          .replace(/\.html?$/i, '')
          .trim()
          .slice(0, 24) || '自定义小游戏';
        const newId = createCustomGameId();
        const saveRes = await saveCustomGameHtml(newId, htmlText, { getContext });
        if (!saveRes.ok) {
          toastMessage(
            saveRes.reason === 'too_large'
              ? '文件超过 512KB 上限，建议让 AI 精简为纯代码单文件 HTML'
              : '读取 HTML 内容为空，请确认文件完整',
            'warning',
          );
          return;
        }
        const curCfg = store.get().gamesConfig || { hiddenBuiltins: [], customGames: [] };
        const nextEntry = { id: newId, name: baseName, createdAt: Date.now() };
        if (saveRes.serverPath) nextEntry.serverPath = saveRes.serverPath;
        updateStoreFromDialog({
          gamesConfig: {
            ...curCfg,
            customGames: [
              ...(curCfg.customGames || []),
              nextEntry,
            ],
          },
        });
        toastMessage(`已导入自定义小游戏「${baseName}」`, 'success');
      } catch (err) {
        toastMessage(`导入失败：${err?.message || '无法读取文件'}`, 'error');
      }
    });

    const importFileBtn = el('button', 'stm-pill-btn stm-games-import-btn', '导入 .html');
    importFileBtn.type = 'button';
    importFileBtn.addEventListener('click', () => {
      importFileInput.click();
    });

    const pasteToggleBtn = el(
      'button',
      `stm-pill-btn stm-games-paste-toggle-btn${gamesAddFormOpen ? ' is-active' : ''}`,
      gamesAddFormOpen ? '收起代码框' : '粘贴 HTML 代码',
    );
    pasteToggleBtn.type = 'button';
    pasteToggleBtn.addEventListener('click', () => {
      gamesAddFormOpen = !gamesAddFormOpen;
      if (gamesAddFormOpen) gamesUrlFormOpen = false;
      render();
    });

    const urlToggleBtn = el(
      'button',
      `stm-pill-btn stm-games-url-toggle-btn${gamesUrlFormOpen ? ' is-active' : ''}`,
      gamesUrlFormOpen ? '收起网页框' : '链接网页',
    );
    urlToggleBtn.type = 'button';
    urlToggleBtn.addEventListener('click', () => {
      gamesUrlFormOpen = !gamesUrlFormOpen;
      if (gamesUrlFormOpen) gamesAddFormOpen = false;
      render();
    });

    diyActions.append(copySpecBtn, importFileBtn, pasteToggleBtn, urlToggleBtn, importFileInput);
    diyCard.append(diyActions);

    if (gamesUrlFormOpen) {
      const urlForm = el('div', 'stm-games-add-form stm-games-url-form');
      const urlNameInput = el('input', 'stm-games-name-input stm-games-url-name-input');
      urlNameInput.type = 'text';
      urlNameInput.maxLength = 24;
      urlNameInput.placeholder = '给网页起个短名（如：在线数独、合成大西瓜）';
      urlNameInput.value = gamesDraftUrlName;
      urlNameInput.addEventListener('input', () => {
        gamesDraftUrlName = urlNameInput.value;
      });

      const urlInput = el('input', 'stm-games-name-input stm-games-url-input');
      urlInput.type = 'url';
      urlInput.maxLength = 600;
      urlInput.placeholder = 'https://... 网页链接';
      urlInput.value = gamesDraftUrl;
      urlInput.addEventListener('input', () => {
        gamesDraftUrl = urlInput.value;
      });

      const urlNotice = el('div', 'stm-games-url-notice', CUSTOM_GAME_URL_LIMIT_NOTICE);

      const urlFoot = el('div', 'stm-games-form-foot');
      const saveUrlBtn = el('button', 'stm-pill-btn is-primary stm-games-save-url-btn', '添加网页');
      saveUrlBtn.type = 'button';
      saveUrlBtn.addEventListener('click', () => {
        const cleanName = String(gamesDraftUrlName || '').trim().slice(0, 24);
        const safeUrl = sanitizeCustomGameUrl(gamesDraftUrl);
        if (!cleanName) {
          toastMessage('请先给网页起个短名字', 'info');
          return;
        }
        if (!safeUrl) {
          toastMessage('请输入有效的 http:// 或 https:// 网页地址', 'warning');
          return;
        }
        const newId = createCustomGameId();
        gamesDraftUrlName = '';
        gamesDraftUrl = '';
        gamesUrlFormOpen = false;
        const curCfg = store.get().gamesConfig || { hiddenBuiltins: [], customGames: [] };
        updateStoreFromDialog({
          gamesConfig: {
            ...curCfg,
            customGames: [
              ...(curCfg.customGames || []),
              { id: newId, name: cleanName, kind: 'url', url: safeUrl, createdAt: Date.now() },
            ],
          },
        });
        toastMessage(`已添加网页小游戏「${cleanName}」`, 'success');
      });

      const cancelUrlBtn = el('button', 'stm-pill-btn', '取消');
      cancelUrlBtn.type = 'button';
      cancelUrlBtn.addEventListener('click', () => {
        gamesUrlFormOpen = false;
        render();
      });

      urlFoot.append(cancelUrlBtn, saveUrlBtn);
      urlForm.append(urlNameInput, urlInput, urlNotice, urlFoot);
      diyCard.append(urlForm);
    }

    if (gamesAddFormOpen) {
      const form = el('div', 'stm-games-add-form');
      const nameInput = el('input', 'stm-games-name-input');
      nameInput.type = 'text';
      nameInput.maxLength = 24;
      nameInput.placeholder = '给小游戏起个短名（如：扫雷、俄罗斯方块）';
      nameInput.value = gamesDraftName;
      nameInput.addEventListener('input', () => {
        gamesDraftName = nameInput.value;
      });

      const codeArea = el('textarea', 'stm-games-code-textarea');
      codeArea.rows = 6;
      codeArea.placeholder = '把 AI 生成的完整单文件 HTML 代码粘贴到这里…';
      codeArea.value = gamesDraftHtml;
      codeArea.addEventListener('input', () => {
        gamesDraftHtml = codeArea.value;
      });

      const formFoot = el('div', 'stm-games-form-foot');
      const saveBtn = el('button', 'stm-pill-btn is-primary stm-games-save-btn', '保存小游戏');
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', async () => {
        const cleanName = String(gamesDraftName || '').trim().slice(0, 24);
        const cleanHtml = String(gamesDraftHtml || '').trim();
        if (!cleanName) {
          toastMessage('请先给小游戏起个短名字', 'info');
          return;
        }
        if (!cleanHtml) {
          toastMessage('请粘贴完整的单文件 HTML 代码', 'info');
          return;
        }
        const newId = createCustomGameId();
        const saveRes = await saveCustomGameHtml(newId, cleanHtml, { getContext });
        if (!saveRes.ok) {
          toastMessage(
            saveRes.reason === 'too_large'
              ? '代码超过 512KB 上限，建议让 AI 精简后重试'
              : '保存失败，请检查 HTML 内容',
            'warning',
          );
          return;
        }
        gamesDraftName = '';
        gamesDraftHtml = '';
        gamesAddFormOpen = false;
        const curCfg = store.get().gamesConfig || { hiddenBuiltins: [], customGames: [] };
        const nextEntry = { id: newId, name: cleanName, createdAt: Date.now() };
        if (saveRes.serverPath) nextEntry.serverPath = saveRes.serverPath;
        updateStoreFromDialog({
          gamesConfig: {
            ...curCfg,
            customGames: [
              ...(curCfg.customGames || []),
              nextEntry,
            ],
          },
        });
        toastMessage(`已添加自定义小游戏「${cleanName}」`, 'success');
      });

      const cancelBtn = el('button', 'stm-pill-btn', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        gamesAddFormOpen = false;
        render();
      });

      formFoot.append(cancelBtn, saveBtn);
      form.append(nameInput, codeArea, formFoot);
      diyCard.append(form);
    }

    if (customList.length > 0) {
      const listEl = el('div', 'stm-games-custom-list');
      for (const cg of customList) {
        const isUrlItem = cg.kind === 'url' && Boolean(cg.url);
        const row = el('div', 'stm-games-custom-row');
        row.dataset.customGameId = cg.id;
        const titleWrap = el('div', 'stm-games-custom-title-wrap');
        titleWrap.append(el('strong', 'stm-games-custom-title', cg.name));
        if (isUrlItem) {
          titleWrap.append(el('span', 'stm-games-kind-badge', '网页'));
        }
        row.append(titleWrap);
        const rowBtns = el('div', 'stm-games-custom-row-btns');

        if (typeof onOpenGamesFloat === 'function') {
          const playBtn = el('button', 'stm-row-inline-btn stm-games-play-custom-btn', isUrlItem ? '打开' : '游玩');
          playBtn.type = 'button';
          playBtn.addEventListener('click', () => {
            handleOpenGamesFloatFromSettings(`custom:${cg.id}`);
          });
          rowBtns.append(playBtn);
        }

        if (!isUrlItem) {
          const exportBtn = el('button', 'stm-row-inline-btn stm-games-export-custom-btn', '导出');
          exportBtn.type = 'button';
          exportBtn.addEventListener('click', async () => {
            const html = await loadCustomGameHtml(cg.id, { serverPath: cg.serverPath, getContext });
            if (!html) {
              toastMessage('未找到该小游戏源码', 'warning');
              return;
            }
            const safeFile = `${cg.name.replace(/[\\/:*?"<>|]/g, '_') || 'custom-game'}.html`;
            await saveExportBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), safeFile);
          });
          rowBtns.append(exportBtn);
        }

        const delBtn = el('button', 'stm-row-inline-btn is-danger stm-games-del-custom-btn', '删除');
        delBtn.type = 'button';
        delBtn.addEventListener('click', async () => {
          if (!isUrlItem) {
            await deleteCustomGameHtml(cg.id, { serverPath: cg.serverPath, getContext });
          }
          const curCfg = store.get().gamesConfig || { hiddenBuiltins: [], customGames: [] };
          updateStoreFromDialog({
            gamesConfig: {
              ...curCfg,
              customGames: (curCfg.customGames || []).filter(item => item.id !== cg.id),
            },
          });
          toastMessage(`已删除「${cg.name}」`, 'info');
        });

        rowBtns.append(delBtn);
        row.append(rowBtns);
        listEl.append(row);
      }
      diyCard.append(listEl);
    } else {
      diyCard.append(
        el(
          'div',
          'stm-games-custom-empty',
          '尚未添加自定义小游戏，点击上方「复制 AI 编写规范」即可快速做一个导入～',
        ),
      );
    }

    container.append(diyCard);
  }

  function render() {
    const dlg = ensureDialog();
    if (!dlg || !bodyEl) return;

    const current = store.get();
    if (statusBadgeEl) {
      statusBadgeEl.hidden = Boolean(current.shellEnabled);
    }
    if (tabBarEl) {
      tabBarEl.hidden = Boolean(activeSubView);
    }

    for (const [id, btn] of dlg._tabButtons.entries()) {
      const selected = id === activeTab && !activeSubView;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-selected', String(selected));
    }

    const nextViewKey = `${activeTab}:${activeSubView}`;
    const prevScroll = nextViewKey === lastRenderViewKey ? bodyEl.scrollTop || 0 : 0;
    lastRenderViewKey = nextViewKey;

    const doc = globalThis.document;
    const activeEl = doc?.activeElement;
    if (activeEl && typeof bodyEl.contains === 'function' && bodyEl.contains(activeEl)) {
      activeEl.blur?.();
    }

    const renderHost =
      typeof doc?.createDocumentFragment === 'function' ? doc.createDocumentFragment() : null;
    const targetContainer = renderHost || bodyEl;
    if (!renderHost) {
      bodyEl.replaceChildren();
    }

    if (activeSubView === 'experience_details') {
      renderExperienceDetailsSubView(targetContainer, current);
    } else if (activeSubView === 'tidy') {
      renderTidySubView(targetContainer, current);
    } else if (activeSubView === 'bookshelf') {
      renderBookshelfSubView(targetContainer, current);
    } else if (activeSubView === 'echoes') {
      renderEchoesSubView(targetContainer, current);
    } else if (activeSubView === 'games') {
      renderGamesSubView(targetContainer, current);
    } else if (activeSubView === 'version') {
      renderVersionSubView(targetContainer);
    } else if (activeSubView === 'extensions') {
      renderExtensionsSubView(targetContainer);
    } else if (activeTab === 'experience') {
      renderExperienceTab(targetContainer, current);
    } else if (activeTab === 'components') {
      renderComponentsTab(targetContainer, current);
    } else if (activeTab === 'settings') {
      renderSettingsTab(targetContainer, current);
    } else {
      renderNativeTab(targetContainer, current);
    }

    if (renderHost) {
      bodyEl.replaceChildren(renderHost);
    }

    if (prevScroll > 0) {
      bodyEl.scrollTop = prevScroll;
    }
    if (dlg.scrollTop) dlg.scrollTop = 0;
    if (dlg.scrollLeft) dlg.scrollLeft = 0;
  }

  function open(tabId = null) {
    activeSubView = '';
    gamesAddFormOpen = false;
    gamesUrlFormOpen = false;
    if (tabId === 'experience_details') {
      activeTab = 'experience';
      activeSubView = 'experience_details';
    } else if (tabId === 'tidy') {
      activeTab = 'components';
      activeSubView = 'tidy';
    } else if (tabId === 'bookshelf') {
      activeTab = 'components';
      activeSubView = 'bookshelf';
    } else if (tabId === 'echoes') {
      activeTab = 'components';
      activeSubView = 'echoes';
    } else if (tabId === 'games') {
      activeTab = 'components';
      activeSubView = 'games';
    } else if (tabId === 'version') {
      activeTab = 'settings';
      activeSubView = 'version';
    } else if (tabId === 'extensions') {
      activeTab = 'settings';
      activeSubView = 'extensions';
      batchMgrTab = 'extensions';
      void ensureExtMgrLoaded();
    } else if (tabId === 'regex') {
      activeTab = 'settings';
      activeSubView = 'extensions';
      batchMgrTab = 'regex';
      void primeHostRegexEngineModule({ doc: globalThis.document, root: globalThis });
    } else if (tabId === 'scripts') {
      activeTab = 'settings';
      activeSubView = 'extensions';
      batchMgrTab = 'scripts';
    } else if (tabId === 'reading' || tabId === 'modules') {
      activeTab = 'experience';
    } else if (tabId === 'companions' || tabId === 'plugins' || tabId === 'components') {
      activeTab = 'components';
    } else if (tabId === 'api') {
      activeTab = 'native';
    } else if (tabId === 'settings') {
      activeTab = 'settings';
    } else if (tabId && TABS.some(t => t.id === tabId)) {
      activeTab = tabId;
    }
    const dlg = ensureDialog();
    if (!dlg) return;
    render();
    const auditCheckedAt = Number(suiteCoordinator?.getAuditState?.()?.checkedAt || 0);
    const shouldAuditOnOpen =
      !(auditCheckedAt > 0) ||
      activeTab === 'components' ||
      activeTab === 'settings' ||
      Date.now() - auditCheckedAt > 60000;
    if (shouldAuditOnOpen) {
      void suiteCoordinator?.audit?.();
    }
    if (!isDialogOpen()) {
      try {
        dlg.showModal();
      } catch {
        dlg.setAttribute('open', '');
      }
      if (dlg.scrollTop) dlg.scrollTop = 0;
      if (dlg.scrollLeft) dlg.scrollLeft = 0;
      onOpenStateChange?.(true);
    }
  }

  function installFallbackEntries() {
    installWandFallbackEntries({
      doc: globalThis.document,
      store,
      onOpenSettings: () => open(),
      onOpenReaderDock,
      onOpenCharLibrary,
      onOpenChatArchive,
      onOpenMusicFloat,
    });
  }

  function destroy() {
    extMgrUi.abortController?.abort?.();
    extMgrUi.abortController = null;
    ownedVersionManager?.dispose?.();
    ownedVersionManager = null;
    close();
    dialogEl?.remove();
    dialogEl = null;
    tabBarEl = null;
    bodyEl = null;
    statusBadgeEl = null;
    removeWandFallbackEntries(globalThis.document);
  }

  return {
    isOpen: isDialogOpen,
    open,
    close,
    renderIfOpen: () => {
      if (isDialogOpen() && !internalUpdating) render();
    },
    installFallbackEntries,
    destroy,
  };
}
