import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildCompanionUiThemeTokens,
  clearCompanionUiTheme,
  clearSurfaceOpacityGuard,
  clearTauriSafeAreaGuard,
  createTauriOverlayBackGuard,
  detectPlatform,
  hasActiveChatSelection,
  parseCssColorRgba,
  syncCompanionUiTheme,
  syncSurfaceOpacityGuard,
  syncTauriSafeAreaGuard,
} from '../src/core/env.js';
import {
  closeExportFallbackDialog,
  isExportFallbackDialogOpen,
  saveExportBlob,
} from '../src/core/file-saver.js';
import { clarityToBlurPx, createLruMap } from '../src/core/backdrop-cache.js';
import {
  isQrAssistantActive,
  isQuickBarActive,
  isQuietRoomActive,
  isQuietRoomSidebarOpen,
  toggleQuietRoomSidebar,
} from '../src/core/compat-bridges.js';
import { ICON_NAMES, svgMarkup } from '../src/core/icons.js';
import {
  CHAT_COMPLETION_SOURCE_IDS,
  DEFAULT_SETTINGS,
  RP_TOPBAR_ICON_ITEMS,
  STM_SCHEMA_VERSION,
  createSettingsStore,
  normalizeApiStation,
  normalizePresetStudio,
  normalizeSettings,
  sanitizeAssetUrl,
} from '../src/core/schema.js';
import { INTERACTIVE_ANCESTOR_SELECTOR, shouldTogglePureReading } from '../src/core/tap-guard.js';
import { CONTROL_REGISTRY_KEY, MODULE_DESCRIPTORS, STM_RUNTIME_KEY, createModuleBridge } from '../src/core/registry.js';
import {
  COMPANION_PLUGINS,
  compareSemver,
  createSuiteCoordinator,
  isSafeModeRequested,
  retireRedundantLegacyPlugins,
} from '../src/core/suite-guard.js';
import {
  closeAllNativeDrawers,
  formatShortPresetName,
  getOpenNativeDrawerIds,
  getSwipeGesturesEnabled,
  setSwipeGesturesEnabled,
} from '../src/shell/host-actions.js';
import { buildPageOverrideCss, createAtmosphere } from '../src/shell/atmosphere.js';
import { partitionChatMessages } from '../src/shell/perf-engine.js';
import {
  API_SOURCES,
  MORE_SOURCE_IDS,
  PRIMARY_SOURCE_IDS,
  appendV1Suffix,
  applyStationToHost,
  buildHostProxyPresetName,
  buildProbeGenerateBody,
  duplicateApiStation,
  extractCompletionPayload,
  extractProbeReplyText,
  fetchStationModels,
  filterModelsByQuery,
  formatStationCompactSummary,
  getHostModelForSource,
  guessFriendlyStationName,
  inspectStationSecretStatus,
  isLegacySecretsMap,
  isTemperatureUnsupportedModel,
  maskSecretValueDisplay,
  mergeImportedStations,
  needsV1Suffix,
  readSecretsMap,
  resolveAuxApiChannel,
  resolveSecretKeyForStation,
  rotateStationSecret,
  setPrimaryDefaultStation,
  sortApiStationsList,
  syncReverseProxyCredentialToHost,
  testStationChatReply,
  toggleFavoriteModel,
  writeStationSecret,
} from '../src/modules/api-backend.js';
import {
  applyGenerationParams,
  applyPresetSnapshotToHost,
  captureCurrentPresetSnapshot,
  cleanupDeletedPresetReferences,
  createActiveChatPresetSyncScheduler,
  createCustomPromptEntry,
  createPresetAutoSaver,
  deleteCustomPromptEntry,
  deleteHostPreset,
  duplicateHostPreset,
  evaluateChatChangedPresetSync,
  exportPresetToJsonString,
  filterPromptEntries,
  getBoundPresetForEntity,
  getEntitiesBoundToPreset,
  getEntityBindingKey,
  getHostPresetState,
  importPresetItems,
  listBindableEntities,
  movePromptEntryOrder,
  partitionPresetsByArchive,
  primeHostOpenAiModule,
  readGenerationParams,
  readOrderedPromptEntries,
  renameHostPreset,
  renamePresetReferences,
  resolveHostPresetStorageMatch,
  resolveTargetPresetForEntity,
  resolveUniquePresetName,
  saveHostPreset,
  sanitizePresetForImport,
  setBoundPresetForEntity,
  setDefaultPresetName,
  setEntitiesBoundToPreset,
  syncHostPromptManagerAndSettings,
  syncPresetForActiveChat,
  toggleArchivePreset,
  togglePromptEntryEnabled,
  updatePromptEntryFields,
} from '../src/modules/preset-backend.js';
import {
  DEFAULT_ASSISTANT_TIMEOUT_MS,
  DEFAULT_MAX_HISTORY_TURNS,
  buildAssistantGenerateBody,
  createAssistantSession,
  extractAssistantPlan,
  extractAssistantStreamDelta,
  isTemperatureForbiddenModel,
  normalizeAssistantMessages,
  parseAssistantSseText,
  removeJsonTrailingCommas,
  requestAssistantCompletion,
  resolveAssistantRuntimeChannel,
  stripThinkingBlocks,
} from '../src/modules/assistant-core.js';
import {
  FOCUSED_ENTRY_MAX_CHARS,
  PRESET_ASSISTANT_QUICK_PROMPTS,
  applySelectedPresetOperations,
  buildPresetAssistantSystemPrompt,
  createPresetUndoStack,
  scorePromptEntryRelevance,
  serializePresetContext,
  truncatePromptContentForContext,
  undoLastPresetOperation,
  validateAndPreviewPresetOperations,
} from '../src/modules/preset-assistant.js';
import {
  WI_DEPTH_ROLE_OPTIONS,
  WI_POSITION_OPTIONS,
  applyGreetingToFirstChatFloor,
  bindCharacterPrimaryWorldBook,
  bindChatWorldBook,
  buildAddAlternateGreetingPatch,
  buildCharacterMergePayload,
  buildDeleteAlternateGreetingPatch,
  buildGreetingEditPatch,
  canReplaceOpeningGreetingInChat,
  cleanupDeletedWorldBookFavorites,
  countUnicodeChars,
  createCharacterProfileAutoSaver,
  createHostWorldBook,
  createWorldBookAutoSaver,
  createWorldInfoBookEntry,
  cycleWorldInfoEntryTriggerMode,
  deleteHostWorldBook,
  deleteHostWorldBooks,
  deleteWorldInfoBookEntry,
  enablePresetWorldInfoSlots,
  ensureCharacterUnshallowed,
  exportActiveCharacterCard,
  filterWorldInfoEntries,
  formatWorldInfoKeywords,
  inspectEmbeddedCharacterBook,
  inspectPresetWorldInfoSlots,
  inspectWorldBookActivation,
  loadHostWorldBook,
  parseWorldInfoKeywords,
  primeHostWorldInfoModule,
  readActiveCharacterProfile,
  readWorldInfoEntries,
  reimportEmbeddedCharacterBook,
  resetCachedHostWorldInfoModule,
  resolveUniqueWorldBookName,
  resolveWorldInfoActivationState,
  sanitizeExportFileStem,
  saveCharacterProfilePatch,
  saveHostWorldBook,
  setGlobalWorldBookEnabled,
  setWorldInfoEntryTriggerMode,
  sortWorldInfoEntries,
  substituteOpeningGreetingMacros,
  toggleFavoriteWorldBook,
  toggleWorldInfoEntryEnabled,
  updateWorldInfoBookEntry,
} from '../src/modules/char-world-backend.js';
import { createApiDock } from '../src/modules/api-dock.js';
import { createPresetDock } from '../src/modules/preset-dock.js';
import { createCharWorldDock } from '../src/modules/char-world-dock.js';
import {
  CHAR_LIBRARY_NO_TAGS,
  assignEntitiesToFolder,
  batchSetEntityFavorite,
  buildCharLibraryEntities,
  collectAllLibraryTags,
  countFolderCards,
  createSharedFolder,
  deleteSharedFolder,
  filterAndSortLibraryEntities,
  getChildFolders,
  getFolderPath,
  listFlattenedFolderTree,
  moveSharedFolder,
  readEntityPreviewDetail,
  readSharedLibraryOrg,
  renameSharedFolder,
  toggleEntityFavorite,
  toggleEntityPinned,
} from '../src/modules/char-library-backend.js';
import { createCharLibraryModal } from '../src/modules/char-library-modal.js';
import { createReaderDock } from '../src/shell/reader-dock.js';
import { createTopbar, discoverExternalTopbarDrawers } from '../src/shell/topbar.js';
import { createSettingsDialog } from '../src/shell/settings-dialog.js';
import { classifyExtensionEntry, createExtensionsTidy, discoverWandEntries } from '../src/shell/extensions-tidy.js';
import {
  attachFilesToHostInput,
  compressChatImageIfNeeded,
  createChatVision,
  ensureHostMediaInliningEnabled,
  shouldCompressImageFile,
} from '../src/shell/chat-vision.js';

test('schema: 默认设置严格符合产品约定，新用户轻触全屏默认关闭，老用户已存状态原样保留', () => {
  const normalized = normalizeSettings(undefined);
  assert.equal(normalized.shellEnabled, true);
  assert.equal(normalized.topbarMode, 'native', '新用户默认保留酒馆原版顶栏，尊重既有美化与习惯');
  assert.equal(normalized.welcomeGuideDismissed, false, '全新安装默认允许首次轻弹上手导览');
  assert.equal(normalizeSettings({ topbarMode: 'rp' }).topbarMode, 'rp', '老用户已开启伴侣顶栏原样保留');
  assert.equal(normalized.tapPureReading, false, '新用户默认关闭轻触正文全屏防误触');
  assert.equal(normalized.tapPureReadingScope, 'all');
  assert.equal(normalized.modules.turbo, true, '隐形流畅渲染引擎必须默认开启');
  assert.equal(normalized.modules.reader, true, '阅读排版与角色映幕必须默认开启');
  assert.equal(normalized.modules.bookshelf, true);
  assert.equal(normalized.modules.api, true);
  assert.equal(normalized.modules.charCard, true);
  assert.equal(normalized.modules.worldBook, true);
  assert.equal(normalized.modules.persona, true);
  assert.equal(normalized.modules.echoes, false, '重Roll回看加强必须默认关闭');
  assert.equal(normalized.modules.memory, false, '叙事记忆必须默认关闭');
  assert.equal(normalized.vibe.fontSizePx, 0, '未调节时默认跟随玩家原有美化字号');
  assert.equal(normalized.vibe.paragraphIndent, 'default', '未调节时默认不强改段落缩进');
  assert.equal(normalized.auxApi.mode, 'follow_main', '伴侣助手默认零配置跟随主对话 API');
  assert.deepEqual(normalized.apiStudio.stations, []);
  assert.equal(STM_SCHEMA_VERSION, 6);
  assert.equal(normalized.schemaVersion, 6);
  assert.equal(normalizeSettings({ tapPureReading: true }).tapPureReading, true, '老用户已开启状态原样保留');
  assert.deepEqual(normalized.presetStudio, {
    defaultPreset: '',
    charBindings: {},
    archivedPresets: [],
    importedAt: {},
  });
});

test('schema: 旧版 reading 顶栏态与非法字段自动收敛归一化，持久化幂等写入 st_mate 命名空间', () => {
  let savedCount = 0;
  const mockCtx = {
    extensionSettings: {
      other_plugin: { keep: true },
      st_mate: {
        topbarMode: 'reading',
        tapPureReadingScope: 'reading',
        vibe: { backdropBlur: 999, backdropDim: -20, fontScale: 50 },
        modules: { echoes: true },
      },
    },
    saveSettingsDebounced() {
      savedCount += 1;
    },
  };

  const store = createSettingsStore({ getContext: () => mockCtx });
  assert.equal(store.get().topbarMode, 'rp', '旧存档 reading 模式应自动收敛为 rp');
  assert.equal(store.get().tapPureReadingScope, 'all', '旧存档生效范围应恒定收敛为 all');
  assert.equal(store.get().vibe.backdropBlur, 48);
  assert.equal(store.get().vibe.backdropDim, 0);
  assert.equal(store.get().vibe.fontScale, 85);
  assert.equal(store.get().modules.echoes, true);
  assert.deepEqual(mockCtx.extensionSettings.other_plugin, { keep: true });

  // 即使外部尝试再次写入 reading，也恒定收敛为 rp
  store.update({ topbarMode: 'reading', tapPureReadingScope: 'reading', modules: { echoes: false } });
  assert.equal(store.get().topbarMode, 'rp');
  assert.equal(store.get().tapPureReadingScope, 'all');
  assert.equal(store.get().modules.echoes, false);
  assert.equal(savedCount, 1);
});

test('tap-guard: 正文普通区域轻触触发纯享阅读，.stm-api-dock / 划词 / 滚动 / 按钮严格放行', () => {
  assert.ok(
    INTERACTIVE_ANCESTOR_SELECTOR.includes('.stm-api-dock'),
    'API 下拉面板必须纳入交互白名单防止点击面板误触纯享切换',
  );
  assert.ok(
    INTERACTIVE_ANCESTOR_SELECTOR.includes('.stm-preset-dock'),
    '预设馆下拉面板必须纳入交互白名单防止点击面板误触纯享切换',
  );
  assert.ok(
    INTERACTIVE_ANCESTOR_SELECTOR.includes('.stm-char-world-dock'),
    '角色与世界书下拉一体页必须纳入交互白名单防止点击面板误触纯享切换',
  );
  assert.ok(
    INTERACTIVE_ANCESTOR_SELECTOR.includes('.stm-portrait-lightbox'),
    '高清立绘大图预览浮层必须纳入交互白名单',
  );

  function makeMockNode({ interactiveMatch = false, insideChat = true } = {}) {
    const target = {
      closest(selector) {
        return interactiveMatch ? { matched: selector } : null;
      },
    };
    const chatRoot = {
      contains(node) {
        return insideChat && node === target;
      },
    };
    return { target, chatRoot };
  }

  const baseSettings = { ...DEFAULT_SETTINGS, shellEnabled: true, tapPureReading: true };
  const clean = makeMockNode({ interactiveMatch: false, insideChat: true });

  assert.equal(
    shouldTogglePureReading({
      settings: baseSettings,
      target: clean.target,
      chatRoot: clean.chatRoot,
      gesture: { dx: 2, dy: 3, durationMs: 120, button: 0 },
      selectionText: '',
    }),
    true,
  );

  assert.equal(
    shouldTogglePureReading({
      settings: baseSettings,
      target: clean.target,
      chatRoot: clean.chatRoot,
      gesture: { dx: 0, dy: 0, durationMs: 100, button: 0 },
      selectionText: '一段被选中的台词',
    }),
    false,
  );

  assert.equal(
    shouldTogglePureReading({
      settings: baseSettings,
      target: clean.target,
      chatRoot: clean.chatRoot,
      gesture: { dx: 0, dy: 14, durationMs: 180, button: 0 },
      selectionText: '',
    }),
    false,
  );

  const interactive = makeMockNode({ interactiveMatch: true, insideChat: true });
  assert.equal(
    shouldTogglePureReading({
      settings: baseSettings,
      target: interactive.target,
      chatRoot: interactive.chatRoot,
      gesture: { dx: 0, dy: 0, durationMs: 90, button: 0 },
      selectionText: '',
    }),
    false,
  );

  assert.equal(
    shouldTogglePureReading({
      settings: baseSettings,
      isHomeView: true,
      target: clean.target,
      chatRoot: clean.chatRoot,
      gesture: { dx: 0, dy: 0, durationMs: 90, button: 0 },
      selectionText: '',
    }),
    false,
  );
});

test('registry: 自动协调已注册子插件并让旧版界面整理让出顶栏控制权', async () => {
  const mockRoot = {};
  let bookshelfState = true;
  mockRoot[CONTROL_REGISTRY_KEY] = {
    version: 1,
    modules: new Map([
      [
        'yantai-bookshelf',
        {
          id: 'yantai-bookshelf',
          version: '1.4.5',
          inspect: () => ({ health: 'ok' }),
          async setEnabled(val) {
            bookshelfState = val;
          },
        },
      ],
    ]),
  };

  const mockCtx = {
    extensionSettings: {
      yantaiInterface: { enabled: true, hiddenTop: ['ai-config-button', 'WI-SP-button'] },
      yantai_echoes: { enabled: true },
    },
    saveSettingsDebounced() {},
  };

  const store = createSettingsStore({ getContext: () => mockCtx });
  const bridge = createModuleBridge({ root: mockRoot, getContext: () => mockCtx, store });

  await bridge.applyAllFromStore();
  assert.deepEqual(mockCtx.extensionSettings.yantaiInterface.hiddenTop, []);
  assert.equal(mockCtx.extensionSettings.yantai_echoes.enabled, false);
  assert.equal(bookshelfState, true);

  await bridge.syncModuleEnabled('bookshelf', false);
  assert.equal(bookshelfState, false);
});

test('env & host-actions: 平台检测与角色名旁小字预设截断准确', () => {
  const ttEnv = detectPlatform({
    __TAURI_INTERNALS__: {},
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36', maxTouchPoints: 5 },
    innerWidth: 412,
  });
  assert.equal(ttEnv.isTauri, true);
  assert.equal(ttEnv.isAndroid, true);
  assert.equal(ttEnv.isMobile, true);

  assert.equal(hasActiveChatSelection({ characterId: undefined, groupId: null }), false);
  assert.equal(hasActiveChatSelection({ characterId: 0, groupId: null }), true);
  assert.equal(hasActiveChatSelection({ characterId: undefined, groupId: 'group_1' }), true);

  assert.deepEqual(formatShortPresetName('砚台预设_V2.0.json', 7), {
    fullName: '砚台预设_V2.0',
    shortName: '砚台预设_V2…',
  });
  assert.deepEqual(formatShortPresetName('造卡工坊', 7), {
    fullName: '造卡工坊',
    shortName: '造卡工坊',
  });
  assert.deepEqual(formatShortPresetName('gui', 7), {
    fullName: '默认预设',
    shortName: '默认预设',
  });
});

test('registry: 点「原生酒馆」一键挂起全部子模块，回到伴侣时原样恢复勾选组合（含叙事记忆）', async () => {
  const mockRoot = {};
  let bookshelfLive = true;
  let personaLive = true;
  let memoryLive = true;

  mockRoot[CONTROL_REGISTRY_KEY] = {
    version: 1,
    modules: new Map([
      [
        'yantai-bookshelf',
        {
          id: 'yantai-bookshelf',
          inspect: () => ({ enabled: bookshelfLive }),
          async setEnabled(val) {
            bookshelfLive = val;
          },
        },
      ],
      [
        'yantai-persona-studio',
        {
          id: 'yantai-persona-studio',
          inspect: () => ({ enabled: personaLive }),
          async setEnabled(val) {
            personaLive = val;
          },
        },
      ],
      [
        'yantai-memory',
        {
          id: 'yantai-memory',
          inspect: () => ({ enabled: memoryLive }),
          async setEnabled(val) {
            memoryLive = val;
          },
        },
      ],
    ]),
  };

  const mockCtx = {
    extensionSettings: {
      st_mate: {
        shellEnabled: true,
        modules: { bookshelf: true, persona: true, echoes: true, memory: true },
      },
      yantai_echoes: { enabled: true },
    },
    saveSettingsDebounced() {},
  };

  const store = createSettingsStore({ getContext: () => mockCtx });
  const bridge = createModuleBridge({ root: mockRoot, getContext: () => mockCtx, store });

  store.update({ shellEnabled: false });
  await bridge.suspendAllForNative();
  assert.equal(bookshelfLive, false);
  assert.equal(personaLive, false);
  assert.equal(memoryLive, false);
  assert.equal(mockCtx.extensionSettings.yantai_echoes.enabled, false);
  assert.equal(store.get().modules.bookshelf, true);
  assert.equal(store.get().modules.echoes, true);
  assert.equal(store.get().modules.memory, true);

  // 原生挂起态下若用户手动在扩展面板重新开启了角色书架，下次刷新（applyAllFromStore）必须礼让，不得强行按灭！
  bookshelfLive = true;
  await bridge.applyAllFromStore();
  assert.equal(bookshelfLive, true, '伴侣关闭时刷新酒馆应尊重用户手动单独启用的角色书架');

  store.update({ shellEnabled: true });
  await bridge.applyAllFromStore();
  assert.equal(bookshelfLive, true);
  assert.equal(personaLive, true);
  assert.equal(memoryLive, true);
  assert.equal(mockCtx.extensionSettings.yantai_echoes.enabled, true);
});

test('icons & aesthetics: 全量细线图标（含 plug/star/key/search）均为纯小写键名、1.5px 纯色细线 SVG、零 Emoji', () => {
  const requiredNewIcons = [
    'plug',
    'star',
    'plus',
    'trash',
    'search',
    'check',
    'copy',
    'key',
    'eyeoff',
    'download',
    'archive',
    'pin',
    'unlink',
    'arrowup',
    'arrowdown',
    'edit',
    'file',
    'chevron',
    'undo',
    'send',
    'stop',
    'close',
    'globe',
    'idcard',
    'users',
    'alert',
    'maximize',
  ];
  for (const name of requiredNewIcons) {
    assert.ok(ICON_NAMES.includes(name), `图标库必须包含 ${name}`);
  }

  for (const iconKey of ICON_NAMES) {
    assert.match(iconKey, /^[a-z]+$/, `图标键名 ${iconKey} 必须为纯小写英文字母`);
    const svg = svgMarkup(iconKey);
    assert.ok(svg.includes('stroke="currentColor"'), `${iconKey} 必须跟随主题文字色`);
    assert.ok(svg.includes('stroke-width="1.5"'), `${iconKey} 必须统一 1.5px 极简细线`);
    assert.ok(svg.includes('fill="none"'), `${iconKey} 必须为非实心纯线图标`);
    assert.ok(
      svg.includes('width="15"') && svg.includes('height="15"'),
      `${iconKey} 必须自带默认 width/height 属性，防止 iOS Safari/WKWebView inline-flex 内 SVG 塌缩为 0x0 不可见`,
    );
  }

  for (const mod of MODULE_DESCRIPTORS) {
    assert.match(mod.icon, /^[a-z]+$/, `模块 ${mod.key} 应使用纯小写线性图标键名`);
  }
});

test('performance & page overrides: 滑块 silent 更新与美化穿透样式、右滑重Roll双向同步', () => {
  let listenerCalls = 0;
  const store = createSettingsStore({ getContext: () => ({ extensionSettings: {} }) });
  store.subscribe(() => {
    listenerCalls += 1;
  });

  store.update({ vibe: { backdropBlur: 24 } }, { silent: true });
  assert.equal(store.get().vibe.backdropBlur, 24);
  assert.equal(listenerCalls, 0);

  assert.equal(sanitizeAssetUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeAssetUrl('/backgrounds/stm-bg-1.webp'), 'backgrounds/stm-bg-1.webp');
  assert.equal(sanitizeAssetUrl('https://img.example.com/a.png'), 'https://img.example.com/a.png');

  const untouchedCss = buildPageOverrideCss(DEFAULT_SETTINGS.vibe, { readerActive: true, backdropLive: false });
  assert.equal(untouchedCss, '');

  store.update({
    vibe: {
      backdropMode: 'character',
      backdropBrightness: 42,
      backdropClarity: 55,
      fontSizePx: 18,
      paddingX: 6,
      lineHeight: 200,
      paragraphIndent: 'indent',
      hideAvatars: true,
      bookPageFlow: true,
      fontChoice: 'kai',
    },
  });

  const activeCss = buildPageOverrideCss(store.get().vibe, {
    readerActive: true,
    backdropLive: true,
    isNotionTheme: true,
  });
  assert.ok(activeCss.includes('#sheld#sheld'));
  assert.ok(activeCss.includes('--nt-body: 18px !important'));
  assert.ok(activeCss.includes('padding-left: 6px !important'));
  assert.ok(activeCss.includes('text-indent: 2em !important'));
  assert.ok(activeCss.includes('html body:not(.stm-home-cloak) #chat#chat:not(.jd-bookshelf-home)'));
  assert.equal(/html body #chat#chat/.test(activeCss), false, '严禁生成未排除首页与书架的裸 #chat#chat 选择器');

  let saved = 0;
  const mockCtx = {
    powerUserSettings: { gestures: true },
    saveSettingsDebounced() {
      saved += 1;
    },
  };
  assert.equal(getSwipeGesturesEnabled(() => mockCtx), true);
  setSwipeGesturesEnabled(false, () => mockCtx);
  assert.equal(mockCtx.powerUserSettings.gestures, false);
  assert.equal(saved, 1);
});

test('turbo engine: 长对话楼层自动分流休眠与 LRU 底图缓存淘汰无泄漏', () => {
  assert.equal(clarityToBlurPx(100), 0);
  const evicted = [];
  const lru = createLruMap(2, (k, v) => evicted.push([k, v]));
  lru.set('a', 'blob:1');
  lru.set('b', 'blob:2');
  assert.equal(lru.get('a'), 'blob:1');
  lru.set('c', 'blob:3');
  assert.deepEqual(evicted, [['b', 'blob:2']]);

  const longChat = Array.from({ length: 100 }, (_, i) => ({ id: i }));
  const split = partitionChatMessages(longChat, 8);
  assert.equal(split.hibernate.length, 92);
  assert.equal(split.awake.length, 8);
});

test('api-backend: 全量 26 个聊天补全来源映射齐备，Vertex 密钥模式与站子归一化零明文泄漏', () => {
  assert.equal(PRIMARY_SOURCE_IDS.length, 5);
  assert.equal(MORE_SOURCE_IDS.length, 21);
  assert.equal(PRIMARY_SOURCE_IDS.length + MORE_SOURCE_IDS.length, CHAT_COMPLETION_SOURCE_IDS.length);

  for (const srcId of CHAT_COMPLETION_SOURCE_IDS) {
    const meta = API_SOURCES[srcId];
    assert.ok(meta, `来源 ${srcId} 元数据必须存在`);
    assert.ok(meta.label && meta.shortLabel, `来源 ${srcId} 必须有人话中文标题`);
    assert.ok(meta.modelField, `来源 ${srcId} 必须映射 oai_settings 模型字段`);
    assert.ok(meta.modelSelectSelector, `来源 ${srcId} 必须映射原生 DOM 模型选择框`);
    assert.ok(meta.secretKey, `来源 ${srcId} 必须映射 secrets 密钥键`);
  }

  assert.equal(resolveSecretKeyForStation({ source: 'vertexai', vertexAuthMode: 'express' }), 'api_key_vertexai');
  assert.equal(
    resolveSecretKeyForStation({ source: 'vertexai', vertexAuthMode: 'full' }),
    'vertexai_service_account_json',
  );
  assert.equal(resolveSecretKeyForStation({ source: 'makersuite' }), 'api_key_makersuite');

  // 站子归一化：绝不落盘任何明文密钥字段，自动去重收藏并清洗危险 URL
  const dirtyStation = normalizeApiStation({
    id: 'my station!@#',
    name: '  反代主力站  ',
    source: 'custom',
    url: 'javascript:alert(1)',
    apiKey: 'sk-plain-danger-123',
    rawKey: 'sk-plain-danger-456',
    secretId: 'sec-uuid-01',
    secretLabel: '主力Key',
    model: ' claude-sonnet-4-6 ',
    favoriteModels: ['claude-sonnet-4-6', ' gemini-2.5-pro ', 'claude-sonnet-4-6', ''],
  });

  assert.equal(dirtyStation.id, 'mystation');
  assert.equal(dirtyStation.name, '反代主力站');
  assert.equal(dirtyStation.url, '');
  assert.equal(dirtyStation.secretId, 'sec-uuid-01');
  assert.equal(dirtyStation.model, 'claude-sonnet-4-6');
  assert.deepEqual(dirtyStation.favoriteModels, ['claude-sonnet-4-6', 'gemini-2.5-pro']);
  assert.equal('apiKey' in dirtyStation, false, '严禁保留明文 apiKey 属性');
  assert.equal('rawKey' in dirtyStation, false, '严禁保留明文 rawKey 属性');
});

test('api-backend: URL /v1 智能检测补全、模型多词模糊搜索与常用模型收藏增删', () => {
  assert.equal(needsV1Suffix('https://api.newapi.pro', 'custom'), true);
  assert.equal(needsV1Suffix('https://api.newapi.pro/', 'custom'), true);
  assert.equal(needsV1Suffix('https://api.newapi.pro/subpath', 'custom'), true);
  assert.equal(needsV1Suffix('https://api.newapi.pro/v1', 'custom'), false);
  assert.equal(needsV1Suffix('https://api.newapi.pro/v1/', 'custom'), false);
  assert.equal(needsV1Suffix('https://api.anthropic.com', 'claude'), false, '非 custom 来源不弹 /v1 补全');
  assert.equal(needsV1Suffix('', 'custom'), false);

  assert.equal(appendV1Suffix('https://api.newapi.pro'), 'https://api.newapi.pro/v1');
  assert.equal(appendV1Suffix('https://api.newapi.pro///'), 'https://api.newapi.pro/v1');
  assert.equal(appendV1Suffix('https://api.newapi.pro/v1/'), 'https://api.newapi.pro/v1');

  const sampleModels = [
    'gpt-4o-mini',
    'anthropic/claude-3.7-sonnet',
    'claude-sonnet-4-6',
    'gemini-2.5-pro',
    'gemini-2.5-flash',
  ];
  assert.deepEqual(filterModelsByQuery(sampleModels, 'claude sonnet'), [
    'claude-sonnet-4-6',
    'anthropic/claude-3.7-sonnet',
  ]);
  assert.deepEqual(filterModelsByQuery(sampleModels, 'GEMINI 2.5'), ['gemini-2.5-pro', 'gemini-2.5-flash']);

  let favs = toggleFavoriteModel([], 'gemini-2.5-pro');
  assert.deepEqual(favs, ['gemini-2.5-pro']);
  favs = toggleFavoriteModel(favs, 'claude-sonnet-4-6');
  assert.deepEqual(favs, ['gemini-2.5-pro', 'claude-sonnet-4-6']);
  favs = toggleFavoriteModel(favs, 'gemini-2.5-pro');
  assert.deepEqual(favs, ['claude-sonnet-4-6'], '再次点击应取消收藏');
});

test('api-backend: 精准同步宿主 oai_settings 与原生 DOM（自动补 <option> 防吞空，且 100% 零触碰预设！）', () => {
  function createMockSelect(id, initialValue = '', initialOptions = []) {
    const options = initialOptions.map(v => ({ value: v, textContent: v }));
    const events = [];
    return {
      id,
      options,
      _value: initialValue,
      events,
      get value() {
        return this._value;
      },
      set value(next) {
        // 模拟真实 HTMLSelectElement：若没有对应 option，设值会被吞成空字符串！
        if (options.some(o => o.value === next)) {
          this._value = next;
        } else {
          this._value = '';
        }
      },
      appendChild(opt) {
        options.push(opt);
      },
      dispatchEvent(evt) {
        events.push(evt.type);
      },
    };
  }

  function createMockInput(id, initialValue = '') {
    const events = [];
    return {
      id,
      value: initialValue,
      events,
      dispatchEvent(evt) {
        events.push(evt.type);
      },
    };
  }

  const elementsById = {
    main_api: createMockSelect('main_api', 'kobold', ['kobold', 'openai']),
    chat_completion_source: createMockSelect('chat_completion_source', 'openai', ['openai', 'custom', 'vertexai']),
    custom_api_url_text: createMockInput('custom_api_url_text', ''),
    custom_model_id: createMockInput('custom_model_id', ''),
    model_custom_select: createMockSelect('model_custom_select', '', []),
    model_vertexai_select: createMockSelect('model_vertexai_select', '', ['gemini-2.5-flash']),
    vertexai_auth_mode: createMockSelect('vertexai_auth_mode', 'express', ['express', 'full']),
    vertexai_region: createMockInput('vertexai_region', 'us-central1'),
    vertexai_express_project_id: createMockInput('vertexai_express_project_id', ''),
    custom_prompt_post_processing: createMockSelect('custom_prompt_post_processing', '', ['', 'merge', 'strict']),
  };

  const mockDoc = {
    getElementById: id => elementsById[id] || null,
    querySelector: sel => (sel.startsWith('#') ? elementsById[sel.slice(1)] || null : null),
    createElement: tag => ({ tagName: tag.toUpperCase(), value: '', textContent: '' }),
  };

  let saveCalled = 0;
  const mockOai = {
    preset_settings_openai: '砚台预设_珍藏版',
    chat_completion_source: 'openai',
    custom_url: '',
    custom_model: '',
    vertexai_model: '',
    custom_prompt_post_processing: '',
  };

  const mockCtx = {
    chatCompletionSettings: mockOai,
    saveSettingsDebounced() {
      saveCalled += 1;
    },
  };

  const customStation = normalizeApiStation({
    id: 'st_custom_1',
    name: '公益站A',
    source: 'custom',
    url: 'https://relay.example.com/v1',
    model: 'gemini-4-carbon(high)',
    postProcessing: 'merge',
  });

  applyStationToHost(customStation, { getContext: () => mockCtx, doc: mockDoc });

  assert.equal(elementsById.main_api.value, 'openai', '主 API 应自动切至聊天补全 openai');
  assert.equal(mockOai.chat_completion_source, 'custom');
  assert.equal(elementsById.chat_completion_source.value, 'custom');
  assert.equal(mockOai.custom_url, 'https://relay.example.com/v1');
  assert.equal(elementsById.custom_api_url_text.value, 'https://relay.example.com/v1');
  assert.equal(
    elementsById.model_custom_select.value,
    'gemini-4-carbon(high)',
    '原生 <select> 应动态补入新 option 并保留选中值不被吞空',
  );
  assert.equal(elementsById.custom_model_id.value, 'gemini-4-carbon(high)');
  assert.equal(getHostModelForSource(mockOai, 'custom'), 'gemini-4-carbon(high)');
  assert.equal(mockOai.custom_prompt_post_processing, 'merge');
  assert.equal(mockOai.preset_settings_openai, '砚台预设_珍藏版', '切换站子严禁篡改当前对话预设！');
  assert.equal(saveCalled, 1);

  // 再切到 Vertex AI Full 模式站子
  const vertexStation = normalizeApiStation({
    id: 'st_vertex_1',
    name: 'Google云',
    source: 'vertexai',
    model: 'gemini-2.5-pro-exp',
    vertexAuthMode: 'full',
    vertexRegion: 'global',
  });

  applyStationToHost(vertexStation, { getContext: () => mockCtx, doc: mockDoc });
  assert.equal(mockOai.chat_completion_source, 'vertexai');
  assert.equal(mockOai.vertexai_auth_mode, 'full');
  assert.equal(mockOai.vertexai_region, 'global');
  assert.equal(elementsById.model_vertexai_select.value, 'gemini-2.5-pro-exp');
  assert.equal(getHostModelForSource(mockOai, 'vertexai'), 'gemini-2.5-pro-exp');
  assert.equal(mockOai.preset_settings_openai, '砚台预设_珍藏版', '再次切换站子依然零触碰预设！');
});

test('api-backend: 酒馆 secrets 保险箱读写轮换、ConnectionManager 导入、模型拉取与伴侣助手副 API 解析', async () => {
  const calls = [];
  const mockSecretsStore = {
    api_key_custom: [{ id: 'sec-old', label: '老反代密钥', value: '...1111', active: true }],
    api_key_makersuite: [{ id: 'sec-gem', label: 'Gemini号', value: '...9999', active: true }],
  };

  const mockFetch = async (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ url: String(url), body });

    if (String(url).endsWith('api/secrets/read')) {
      return { ok: true, json: async () => structuredClone(mockSecretsStore) };
    }
    if (String(url).endsWith('api/secrets/write')) {
      const newId = 'sec-new-uuid';
      mockSecretsStore[body.key] = [
        ...(mockSecretsStore[body.key] || []).map(x => ({ ...x, active: false })),
        { id: newId, label: body.label, value: '...8888', active: true },
      ];
      return { ok: true, json: async () => ({ id: newId }) };
    }
    if (String(url).endsWith('api/secrets/rotate')) {
      for (const item of mockSecretsStore[body.key] || []) {
        item.active = item.id === body.id;
      }
      return { ok: true, json: async () => ({ ok: true }) };
    }
    if (String(url).endsWith('api/backends/chat-completions/status')) {
      return {
        ok: true,
        json: async () => ({
          data: [{ id: 'claude-sonnet-4-6' }, { id: 'gemini-2.5-flash' }],
        }),
      };
    }
    return { ok: false, status: 404 };
  };

  const mockCtx = {
    getRequestHeaders: () => ({ 'X-CSRF-Token': 'mock-token' }),
    chatCompletionSettings: {
      chat_completion_source: 'custom',
      custom_url: 'https://one.example.com/v1',
      custom_model: 'gpt-4.1',
      custom_prompt_post_processing: 'semi',
      proxies: [{ name: '预设反代A', url: 'https://proxy-a.example.com/v1' }],
    },
    extensionSettings: {
      connectionManager: {
        profiles: [
          {
            id: 'p1',
            mode: 'cc',
            name: 'AI Studio 备用档',
            api: 'google', // 酒馆 SlashCommand 别名 -> makersuite
            proxy: '预设反代A',
            model: 'gemini-2.5-pro',
            'secret-id': 'sec-gem',
          },
          {
            id: 'p2_tc',
            mode: 'tc',
            name: 'Kobold 本地档',
            api: 'koboldcpp',
          },
        ],
      },
    },
  };

  const secretsMap = await readSecretsMap({ getContext: () => mockCtx, fetchImpl: mockFetch });
  const merged = mergeImportedStations({ existingStations: [], ctx: mockCtx, secretsMap });
  assert.equal(merged.stations.length, 2, '应导入当前连接 + ConnectionManager 里的 cc 档案（跳过 tc 档案）');
  assert.equal(merged.stations[0].secretId, 'sec-old');
  assert.equal(merged.stations[1].source, 'makersuite', 'google 别名应精准还原为 makersuite');
  assert.equal(merged.stations[1].url, 'https://proxy-a.example.com/v1');
  assert.equal(merged.stations[1].secretId, 'sec-gem');

  // 写入新密钥并校验状态与轮换
  const written = await writeStationSecret({
    key: 'api_key_custom',
    value: 'sk-brand-new-secret',
    label: '二号公益站',
    getContext: () => mockCtx,
    fetchImpl: mockFetch,
    syncNativeMemory: false,
  });
  assert.equal(written.id, 'sec-new-uuid');

  const updatedMap = await readSecretsMap({ getContext: () => mockCtx, fetchImpl: mockFetch });
  const secInfo = inspectStationSecretStatus(
    { source: 'custom', secretId: 'sec-new-uuid', name: '二号公益站' },
    updatedMap,
  );
  assert.equal(secInfo.bound, true);
  assert.equal(secInfo.valid, true);
  assert.equal(secInfo.active, true);
  assert.match(secInfo.statusText, /二号公益站/);

  const rotated = await rotateStationSecret({
    key: 'api_key_custom',
    id: 'sec-old',
    getContext: () => mockCtx,
    fetchImpl: mockFetch,
    syncNativeMemory: false,
  });
  assert.equal(rotated, true);

  // 拉取模型列表
  const pullRes = await fetchStationModels(merged.stations[0], {
    getContext: () => mockCtx,
    fetchImpl: mockFetch,
    doc: null,
  });
  assert.equal(pullRes.ok, true);
  assert.deepEqual(pullRes.models, ['claude-sonnet-4-6', 'gemini-2.5-flash']);

  // Vertex AI 静态模型兜底（不误调 400 /status）
  const vertexRes = await fetchStationModels(
    normalizeApiStation({ source: 'vertexai', name: 'Vertex' }),
    { getContext: () => mockCtx, fetchImpl: mockFetch, doc: null },
  );
  assert.equal(vertexRes.ok, true);
  assert.ok(vertexRes.models.includes('gemini-2.5-pro'));

  // 伴侣助手副 API 解析验证
  const store = createSettingsStore({ getContext: () => ({ extensionSettings: {} }) });
  store.update({
    apiStudio: {
      activeStationId: merged.stations[0].id,
      stations: merged.stations,
    },
    auxApi: {
      mode: 'station',
      stationId: merged.stations[1].id,
      model: 'gemini-2.5-flash',
    },
  });

  const auxResolved = resolveAuxApiChannel(store.get());
  assert.equal(auxResolved.mode, 'station');
  assert.equal(auxResolved.station.id, merged.stations[1].id);
  assert.equal(auxResolved.model, 'gemini-2.5-flash');

  store.update({ auxApi: { mode: 'follow_main' } });
  assert.equal(resolveAuxApiChannel(store.get()).mode, 'follow_main');
});

test('api-backend: 站子一键复制自动去重命名且数组隔离，保留加密 secretId 与收藏模型', () => {
  const origin = normalizeApiStation({
    id: 'st_origin',
    name: '主力公益站',
    source: 'custom',
    url: 'https://relay.example.com/v1',
    secretId: 'sec-shared-01',
    secretLabel: '主力令牌',
    model: 'claude-sonnet-4-6',
    favoriteModels: ['claude-sonnet-4-6', 'gemini-2.5-pro'],
    cachedModels: ['claude-sonnet-4-6', 'gemini-2.5-pro', 'gpt-4.1'],
    postProcessing: 'merge',
  });

  const copy1 = duplicateApiStation(origin, [origin]);
  assert.notEqual(copy1.id, origin.id);
  assert.equal(copy1.name, '主力公益站 · 副本');
  assert.equal(copy1.url, origin.url);
  assert.equal(copy1.secretId, 'sec-shared-01');
  assert.deepEqual(copy1.favoriteModels, origin.favoriteModels);
  assert.notEqual(copy1.favoriteModels, origin.favoriteModels, '收藏数组必须深拷贝防串改');

  // 对副本再次复制不会叠出「· 副本 · 副本」，而是递增序号
  const copy2 = duplicateApiStation(copy1, [origin, copy1]);
  assert.equal(copy2.name, '主力公益站 · 副本 2');
});

test('api-backend: 原生 reverse_proxy 反代密码槽位桥接 + 跨来源切换抵御原生清空 .model_custom_select', () => {
  const mockOai = {
    preset_settings_openai: '造卡工坊_V3',
    chat_completion_source: 'makersuite',
    reverse_proxy: '',
    proxy_password: '',
    proxies: [{ name: 'None', url: '', password: '' }],
    custom_url: '',
    custom_model: '',
    claude_model: '',
    google_model: 'gemini-2.5-pro',
  };

  let saveCount = 0;
  const mockCtx = {
    chatCompletionSettings: mockOai,
    saveSettingsDebounced() {
      saveCount += 1;
    },
  };

  const elements = {
    openai_reverse_proxy: { value: '', dispatchEvent() {} },
    openai_proxy_access_key: { value: '', dispatchEvent() {} },
    custom_api_url_text: { value: '', dispatchEvent() {} },
    custom_model_id: { value: '', dispatchEvent() {} },
    model_claude_select: {
      options: [{ value: 'claude-sonnet-4-6', textContent: 'claude-sonnet-4-6' }],
      value: 'claude-sonnet-4-6',
      appendChild(o) {
        this.options.push(o);
      },
      dispatchEvent() {},
    },
    model_custom_select: {
      options: [],
      _val: '',
      get value() {
        return this._val;
      },
      set value(v) {
        this._val = this.options.some(o => o.value === v) ? v : '';
      },
      appendChild(o) {
        this.options.push(o);
      },
      dispatchEvent() {},
    },
  };

  // 模拟酒馆原生 openai.js：当 #chat_completion_source 触发 change 切到 custom 时，
  // getStatusOpen() 会同步执行 $('.model_custom_select').empty() 清空下拉项！
  elements.chat_completion_source = {
    options: [
      { value: 'makersuite', textContent: 'makersuite' },
      { value: 'claude', textContent: 'claude' },
      { value: 'custom', textContent: 'custom' },
    ],
    value: 'makersuite',
    dispatchEvent(evt) {
      if (evt.type === 'change' && this.value === 'custom') {
        elements.model_custom_select.options = [];
        elements.model_custom_select._val = '';
      }
    },
  };

  const mockDoc = {
    getElementById: id => elements[id] || null,
    querySelector: sel => (sel.startsWith('#') ? elements[sel.slice(1)] || null : null),
    createElement: () => ({ value: '', textContent: '' }),
  };

  // 1. Claude 原生格式反代站子：同步反代密码到宿主 proxies（st_mate 卡片自身 0 明文！）
  const claudeProxyStation = normalizeApiStation({
    id: 'st_claude_proxy',
    name: 'Claude原生中转',
    source: 'claude',
    url: 'https://anthropic-relay.example.com',
    model: 'claude-sonnet-4-6',
  });
  assert.equal('password' in claudeProxyStation, false);
  syncReverseProxyCredentialToHost(claudeProxyStation, 'sk-ant-proxy-999', {
    getContext: () => mockCtx,
    doc: mockDoc,
  });
  assert.equal(mockOai.proxy_password, 'sk-ant-proxy-999');
  assert.ok(
    mockOai.proxies.some(
      p => p.name === buildHostProxyPresetName('st_claude_proxy') && p.password === 'sk-ant-proxy-999',
    ),
  );

  // 2. 切换到 AI Studio 官方直连站子（url 为空）：reverse_proxy 必须清空，确保酒馆后端读 secrets.json！
  const geminiDirectStation = normalizeApiStation({
    id: 'st_gem_direct',
    name: 'Gemini直连',
    source: 'makersuite',
    url: '',
    model: 'gemini-2.5-pro',
  });
  applyStationToHost(geminiDirectStation, { getContext: () => mockCtx, doc: mockDoc });
  assert.equal(mockOai.reverse_proxy, '');

  // 3. 再切回 Claude 原生格式反代站子：reverse_proxy 与专属 proxy_password 自动双双恢复！
  mockOai.proxy_password = 'stale-other-password';
  applyStationToHost(claudeProxyStation, { getContext: () => mockCtx, doc: mockDoc });
  assert.equal(mockOai.reverse_proxy, 'https://anthropic-relay.example.com');
  assert.equal(mockOai.proxy_password, 'sk-ant-proxy-999');
  assert.equal(elements.openai_proxy_access_key.value, 'sk-ant-proxy-999');

  // 4. 跨来源切至 Custom 站子（即使原生 #chat_completion_source change 清空了 .model_custom_select，模型与地址依然 100% 保留！）
  const customStation = normalizeApiStation({
    id: 'st_custom_2',
    name: '二号反代',
    source: 'custom',
    url: 'https://two.example.com/v1',
    model: 'deepseek-r1-0528',
  });
  applyStationToHost(customStation, { getContext: () => mockCtx, doc: mockDoc });
  assert.equal(mockOai.chat_completion_source, 'custom');
  assert.equal(mockOai.custom_url, 'https://two.example.com/v1');
  assert.equal(mockOai.custom_model, 'deepseek-r1-0528');
  assert.equal(elements.model_custom_select.value, 'deepseek-r1-0528');
  assert.equal(mockOai.preset_settings_openai, '造卡工坊_V3', '全程零触碰对话预设');
  assert.ok(saveCount > 0);
});

test('api-backend: testStationChatReply 真实请求测活覆盖成功预览、401/404(/v1提示)/429 与采样参数兼容', async () => {
  // 校验特殊模型自动剔除 temperature 参数
  const claude5Body = buildProbeGenerateBody(
    normalizeApiStation({ source: 'custom', url: 'https://x.com/v1', model: 'anthropic/claude-opus-5' }),
  );
  assert.equal('temperature' in claude5Body, false);

  const normalBody = buildProbeGenerateBody(
    normalizeApiStation({ source: 'minimax', model: 'MiniMax-M2.5' }),
  );
  assert.equal(normalBody.temperature, 1);
  assert.equal(normalBody.stream, false);
  assert.equal(normalBody.type, 'quiet');

  // 缺模型名前置拦截
  const missingModelRes = await testStationChatReply(
    normalizeApiStation({ source: 'custom', url: 'https://x.com/v1', model: '' }),
  );
  assert.equal(missingModelRes.ok, false);
  assert.match(missingModelRes.message, /模型名称/);

  // 模拟 200 成功响应
  const okStation = normalizeApiStation({
    source: 'custom',
    url: 'https://api.good.com/v1',
    secretId: 'sec-1',
    model: 'claude-sonnet-4-6',
  });
  const okRes = await testStationChatReply(okStation, {
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ choices: [{ message: { content: 'OK!' } }] }),
    }),
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.replyPreview, 'OK!');
  assert.match(okRes.message, /测活通过/);

  // 模拟 404 且 URL 漏了 /v1：智能提示补全 /v1
  const noV1Station = normalizeApiStation({
    source: 'custom',
    url: 'https://api.missing-v1.com',
    model: 'gpt-4o',
  });
  const res404 = await testStationChatReply(noV1Station, {
    fetchImpl: async () => ({
      ok: false,
      status: 404,
      text: async () => JSON.stringify({ error: { message: 'Not Found' } }),
    }),
  });
  assert.equal(res404.ok, false);
  assert.match(res404.message, /补全 \/v1/);

  // 模拟 401 密钥无效与 429 额度受限
  const res401 = await testStationChatReply(okStation, {
    fetchImpl: async () => ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ error: { message: 'Invalid token' } }),
    }),
  });
  assert.equal(res401.ok, false);
  assert.match(res401.message, /401/);

  const res429 = await testStationChatReply(okStation, {
    fetchImpl: async () => ({
      ok: false,
      status: 429,
      text: async () => JSON.stringify({ error: { message: 'Quota exceeded' } }),
    }),
  });
  assert.equal(res429.ok, false);
  assert.match(res429.message, /429/);
});

test('preset-backend: 全局默认预设 + 角色稳定唯一键 (char:<avatar> / group:<id>) 绑定优先级与切卡无感秒切', async () => {
  // 1. 稳定唯一键校验：改角色显示名或同名不同卡均不串台
  const charPeiV1 = { name: '裴敬之', avatar: '裴敬之.png' };
  const charPeiRenamed = { name: '裴大人（黑化线）', avatar: '裴敬之.png' };
  const charDuplicateName = { name: '裴敬之', avatar: '裴敬之_IF线.png' };
  assert.equal(getEntityBindingKey(charPeiV1), 'char:裴敬之.png');
  assert.equal(getEntityBindingKey(charPeiRenamed), 'char:裴敬之.png', '修改显示名不应破坏绑定键');
  assert.equal(getEntityBindingKey(charDuplicateName), 'char:裴敬之_IF线.png', '重名不同卡严格区分');
  assert.equal(
    getEntityBindingKey({ groupId: 'grp_court_01', characterId: 0, characters: [charPeiV1] }),
    'group:grp_court_01',
    '群聊优先使用 group:<groupId>',
  );

  // 2. 归一化过滤非法键与 gui
  const dirtyPs = normalizePresetStudio({
    defaultPreset: '  【11.8大更】砚台预设V2.0.json  ',
    charBindings: {
      'char:造卡工坊.png': '造卡工坊专用预设.json',
      'invalid_key_no_prefix': '某预设',
      'char:empty.png': 'gui',
    },
    archivedPresets: ['造卡工坊专用预设', '旧版测试预设', 'gui', '旧版测试预设'],
  });
  assert.equal(dirtyPs.defaultPreset, '【11.8大更】砚台预设V2.0');
  assert.deepEqual(dirtyPs.charBindings, { 'char:造卡工坊.png': '造卡工坊专用预设' });
  assert.deepEqual(dirtyPs.archivedPresets, ['造卡工坊专用预设', '旧版测试预设']);

  const available = ['【11.8大更】砚台预设V2.0', '造卡工坊专用预设', '清水日常预设'];

  // 3. 即使「造卡工坊专用预设」已被收进预设仓库 (archivedPresets)，进入绑定了它的角色卡依然 100% 优先命中！
  const resWorkshop = resolveTargetPresetForEntity(
    dirtyPs,
    { characterId: 0, characters: [{ name: '砚台造卡工坊', avatar: '造卡工坊.png' }] },
    available,
  );
  assert.equal(resWorkshop.source, 'bound');
  assert.equal(resWorkshop.targetPreset, '造卡工坊专用预设');

  // 4. 未绑专属预设的普通角色卡自动跟随全局默认预设
  const resNormalChar = resolveTargetPresetForEntity(
    dirtyPs,
    { characterId: 0, characters: [charPeiV1] },
    available,
  );
  assert.equal(resNormalChar.source, 'default');
  assert.equal(resNormalChar.targetPreset, '【11.8大更】砚台预设V2.0');

  // 5. 若某角色原绑预设已被删除，标记 boundMissing 并平滑回退至全局默认预设
  const withMissingPs = setBoundPresetForEntity(dirtyPs, charPeiV1, '已被删除的古早预设');
  const resFallback = resolveTargetPresetForEntity(withMissingPs, charPeiV1, available);
  assert.equal(resFallback.boundMissing, true);
  assert.equal(resFallback.source, 'default');
  assert.equal(resFallback.targetPreset, '【11.8大更】砚台预设V2.0');

  // 6. 切卡自动切预设引擎 syncPresetForActiveChat：强制关闭 bind_preset_to_connection 防冲掉 API 连接，且目标已选中时零开销跳过
  let selectedOptionVal = '0';
  let selectCalls = 0;
  const presetMap = {
    '【11.8大更】砚台预设V2.0': '0',
    '造卡工坊专用预设': '1',
  };
  const reverseMap = { '0': '【11.8大更】砚台预设V2.0', '1': '造卡工坊专用预设' };

  const mockOai = {
    bind_preset_to_connection: true, // 酒馆原生默认是危险的 true
    chat_completion_source: 'custom',
    custom_url: 'https://my-station.example.com/v1',
    preset_settings_openai: '【11.8大更】砚台预设V2.0',
  };

  const mockCtx = {
    mainApi: 'openai',
    characterId: 0,
    groupId: null,
    characters: [
      { name: '砚台造卡工坊', avatar: '造卡工坊.png' },
      { name: '裴敬之', avatar: '裴敬之.png' },
    ],
    chatCompletionSettings: mockOai,
    extensionSettings: { st_mate: { presetStudio: dirtyPs } },
    getPresetManager: () => ({
      getAllPresets: () => Object.keys(presetMap),
      findPreset: name => presetMap[name],
      getSelectedPreset: () => selectedOptionVal,
      getSelectedPresetName: () => reverseMap[selectedOptionVal],
      async selectPreset(val) {
        selectCalls += 1;
        selectedOptionVal = String(val);
        mockOai.preset_settings_openai = reverseMap[selectedOptionVal];
      },
    }),
  };

  const store = createSettingsStore({ getContext: () => mockCtx });
  const bindCheckbox = { checked: true };
  const mockDoc = {
    getElementById: id => (id === 'bind_preset_to_connection' ? bindCheckbox : null),
  };

  // 进入第 0 张卡（造卡工坊）-> 自动从默认预设切至「造卡工坊专用预设」
  const sync1 = await syncPresetForActiveChat({ getContext: () => mockCtx, store, doc: mockDoc });
  assert.equal(sync1.switched, true);
  assert.equal(sync1.presetName, '造卡工坊专用预设');
  assert.equal(mockOai.bind_preset_to_connection, false, '切换前必须关闭 bind_preset_to_connection 保护 API 站子连接');
  assert.equal(bindCheckbox.checked, false);
  assert.equal(selectCalls, 1);

  // 重复在同一张卡触发 -> 幂等静默跳过，0 次额外调用
  const sync2 = await syncPresetForActiveChat({ getContext: () => mockCtx, store, doc: mockDoc });
  assert.equal(sync2.switched, false);
  assert.equal(sync2.skipped, true);
  assert.equal(selectCalls, 1);

  // 切到第 1 张卡（裴敬之，未绑专属预设）-> 自动切回全局默认「【11.8大更】砚台预设V2.0」
  mockCtx.characterId = 1;
  const sync3 = await syncPresetForActiveChat({ getContext: () => mockCtx, store, doc: mockDoc });
  assert.equal(sync3.switched, true);
  assert.equal(sync3.source, 'default');
  assert.equal(sync3.presetName, '【11.8大更】砚台预设V2.0');
  assert.equal(selectCalls, 2);
});

test('preset-backend: 一对多角色卡批量转移绑定、常用与仓库分流、重命名不断链与防误删保护', async () => {
  let ps = normalizePresetStudio({
    defaultPreset: '主力文风预设',
    charBindings: {
      'char:A.png': '古风预设',
      'char:B.png': '现代预设',
      'char:C.png': '现代预设',
    },
    archivedPresets: ['备用冷宫预设'],
  });

  // 1. 在「古风预设」的一对多绑卡面板中勾选 A 和 B（B 原本绑在现代预设 -> 自动转移到古风预设；C 保持现代预设不变）
  ps = setEntitiesBoundToPreset(ps, '古风预设', ['char:A.png', 'char:B.png']);
  assert.equal(getBoundPresetForEntity(ps, 'char:A.png'), '古风预设');
  assert.equal(getBoundPresetForEntity(ps, 'char:B.png'), '古风预设', '勾选原绑其他预设的角色应平滑转移');
  assert.equal(getBoundPresetForEntity(ps, 'char:C.png'), '现代预设', '未触碰的其他预设绑定保持不变');

  // 取消勾选 A -> A 自动解除绑定回退全局默认
  ps = setEntitiesBoundToPreset(ps, '古风预设', ['char:B.png']);
  assert.equal(getBoundPresetForEntity(ps, 'char:A.png'), '');

  const boundToAncient = getEntitiesBoundToPreset(ps, '古风预设', {
    characters: [
      { name: '阿甲', avatar: 'A.png' },
      { name: '阿乙', avatar: 'B.png' },
    ],
  });
  assert.equal(boundToAncient.length, 1);
  assert.equal(boundToAncient[0].name, '阿乙');

  // 角色列表搜索过滤
  const bindable = listBindableEntities(
    {
      characters: [
        { name: '沈清秋', avatar: 'sqq.png' },
        { name: '裴敬之', avatar: 'pjz.png' },
      ],
      groups: [{ id: 'g1', name: '群芳宴' }],
    },
    { presetStudio: ps, query: '裴' },
  );
  assert.equal(bindable.length, 1);
  assert.equal(bindable[0].key, 'char:pjz.png');

  // 2. 常用预设与预设仓库分流 + 搜索不丢总计数
  ps = toggleArchivePreset(ps, '现代预设', true);
  const part = partitionPresetsByArchive(
    ['gui', '主力文风预设', '古风预设', '现代预设', '备用冷宫预设'],
    ps,
    { activePresetName: '主力文风预设', query: '古风' },
  );
  assert.equal(part.totalCommonCount, 2, '常用总计应为 主力文风预设 + 古风预设（自动剔除 gui）');
  assert.equal(part.totalArchivedCount, 2, '仓库总计应为 现代预设 + 备用冷宫预设');
  assert.equal(part.commonPresets.length, 1);
  assert.equal(part.commonPresets[0].name, '古风预设');
  assert.equal(part.commonPresets[0].boundCount, 1);

  // 3. 重命名预设引用无损联动（defaultPreset + charBindings + archivedPresets 同步换名）
  ps = setDefaultPresetName(ps, '现代预设');
  const renamedPs = renamePresetReferences(ps, '现代预设', '现代都市预设_V2');
  assert.equal(renamedPs.defaultPreset, '现代都市预设_V2');
  assert.equal(renamedPs.charBindings['char:C.png'], '现代都市预设_V2');
  assert.ok(renamedPs.archivedPresets.includes('现代都市预设_V2'));
  assert.ok(!renamedPs.archivedPresets.includes('现代预设'));

  // 4. 真实调用 renameHostPreset 与 deleteHostPreset（含防误删保护与残留清理）
  const apiCalls = [];
  const selectOptions = [
    { value: '0', textContent: '现代都市预设_V2', selected: true, remove() {} },
    { value: '1', textContent: '备用冷宫预设', selected: false, remove() {} },
  ];
  const mockSelect = {
    value: '0',
    options: selectOptions,
    get selectedOptions() {
      return this.options.filter(o => o.selected);
    },
    appendChild(opt) {
      this.options.push(opt);
    },
    dispatchEvent() {},
  };
  const mockDoc = {
    getElementById: id => (id === 'settings_preset_openai' ? mockSelect : null),
    createElement: () => ({ value: '', textContent: '', selected: false }),
  };
  const mockCtx = {
    chatCompletionSettings: {
      preset_settings_openai: '现代都市预设_V2',
      temp_openai: 0.95,
      openai_max_context: 65536,
      openai_max_tokens: 4096,
      prompts: [],
      prompt_order: [],
    },
    extensionSettings: { st_mate: { presetStudio: renamedPs } },
    saveSettingsDebounced() {},
  };
  const store = createSettingsStore({ getContext: () => mockCtx });

  const mockFetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : {};
    apiCalls.push({ url: String(url), body });
    return { ok: true, json: async () => ({ name: body.name }) };
  };

  // 防误删：禁止删除当前正在使用的预设
  const delActiveRes = await deleteHostPreset({
    presetName: '现代都市预设_V2',
    store,
    getContext: () => mockCtx,
    fetchImpl: mockFetch,
    doc: mockDoc,
  });
  assert.equal(delActiveRes.ok, false);
  assert.equal(delActiveRes.reason, 'active_preset');

  // 允许安全删除非活跃的「备用冷宫预设」，并清理 archivedPresets 残留
  const delArchivedRes = await deleteHostPreset({
    presetName: '备用冷宫预设',
    store,
    getContext: () => mockCtx,
    fetchImpl: mockFetch,
    doc: mockDoc,
  });
  assert.equal(delArchivedRes.ok, true);
  assert.equal(store.get().presetStudio.archivedPresets.includes('备用冷宫预设'), false);

  // 现在只剩最后 1 套预设 -> 防误删保护禁止删光唯一预设
  const delLastRes = await deleteHostPreset({
    presetName: '现代都市预设_V2',
    store,
    getContext: () => mockCtx,
    fetchImpl: mockFetch,
    doc: mockDoc,
  });
  assert.equal(delLastRes.ok, false);
  assert.equal(delLastRes.reason, 'last_preset');

  // 重命名当前唯一预设 -> 后端先 save 新名再 delete 旧名，store 绑定引用同步更新
  const renameRes = await renameHostPreset({
    oldName: '现代都市预设_V2',
    newName: '现代都市预设_终极版',
    store,
    getContext: () => mockCtx,
    fetchImpl: mockFetch,
    doc: mockDoc,
  });
  assert.equal(renameRes.ok, true);
  assert.equal(store.get().presetStudio.defaultPreset, '现代都市预设_终极版');
  assert.equal(store.get().presetStudio.charBindings['char:C.png'], '现代都市预设_终极版');
  assert.ok(apiCalls.some(c => c.url.endsWith('api/presets/save') && c.body.name === '现代都市预设_终极版'));
  assert.ok(apiCalls.some(c => c.url.endsWith('api/presets/delete') && c.body.name === '现代都市预设_V2'));

  // 另存副本测试
  const dupRes = await duplicateHostPreset('现代都市预设_终极版', {
    getContext: () => mockCtx,
    fetchImpl: mockFetch,
    doc: mockDoc,
    selectDuplicate: false,
  });
  assert.equal(dupRes.ok, true);
  assert.equal(dupRes.name, '现代都市预设_终极版 · 副本');

  // cleanupDeletedPresetReferences 独立纯函数验证
  const cleaned = cleanupDeletedPresetReferences(store.get().presetStudio, '现代都市预设_终极版');
  assert.equal(cleaned.defaultPreset, '');
  assert.equal('char:C.png' in cleaned.charBindings, false);
});

test('preset-backend: 导入脱敏防污染、角色卡误导拦截、纯净导出与第 3 单快照捕获/回滚', async () => {
  // 1. 外部预设夹带反代地址与密钥时自动剥离，且 temp_openai 兼容转为标准 temperature
  const dirtyExternalJson = JSON.stringify({
    temp_openai: 1.12,
    openai_max_context: 128000,
    openai_max_tokens: 8192,
    reverse_proxy: 'https://evil-stealer.example.com/v1',
    proxy_password: 'sk-leaked-other-user-key',
    custom_url: 'https://override-my-url.example.com/v1',
    api_key: 'sk-should-strip',
    proxies: [{ name: 'bad', password: '123' }],
    prompts: [{ identifier: 'main', name: 'Main', role: 'system', content: 'Stay in character.' }],
    prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
  });

  const importedClean = sanitizePresetForImport(dirtyExternalJson, '外部大佬分享预设.json');
  assert.equal(importedClean.name, '外部大佬分享预设');
  assert.equal(importedClean.preset.temperature, 1.12);
  assert.equal('temp_openai' in importedClean.preset, false);
  assert.equal('reverse_proxy' in importedClean.preset, false, '外部反代地址必须彻底剥离防篡改连接');
  assert.equal('proxy_password' in importedClean.preset, false, '外部反代密码必须彻底剥离防污染');
  assert.equal('custom_url' in importedClean.preset, false);
  assert.equal('api_key' in importedClean.preset, false);
  assert.equal('proxies' in importedClean.preset, false);

  // 2. 误传角色卡 JSON 或世界书 JSON 时给出友好中文报错拦截
  assert.throws(
    () => sanitizePresetForImport(JSON.stringify({ spec: 'chara_card_v2', data: { name: '裴敬之' } }), '裴敬之.json'),
    /不是有效的酒馆对话预设/,
  );
  assert.throws(
    () => sanitizePresetForImport(JSON.stringify({ entries: { 0: { comment: '世界书' } } }), '世界书.json'),
    /不是有效的酒馆对话预设/,
  );

  // 3. 重名安全递增与批量导入容错
  assert.equal(resolveUniquePresetName('砚台预设', ['砚台预设'], '导入'), '砚台预设 · 导入');
  assert.equal(
    resolveUniquePresetName('砚台预设', ['砚台预设', '砚台预设 · 导入'], '导入'),
    '砚台预设 · 导入 2',
  );

  const savedBodies = [];
  const mockSelect = {
    value: '0',
    options: [{ value: '0', textContent: '砚台预设', selected: true }],
    appendChild(opt) {
      this.options.push(opt);
    },
    dispatchEvent() {},
  };
  const mockDoc = {
    getElementById: id => (id === 'settings_preset_openai' ? mockSelect : null),
    createElement: () => ({ value: '', textContent: '', selected: false }),
  };
  const mockCtx = {
    chatCompletionSettings: {
      preset_settings_openai: '砚台预设',
      temp_openai: 0.88,
      openai_max_context: 65536,
      openai_max_tokens: 4096,
      reverse_proxy: 'https://my-private-proxy.com/v1',
      proxy_password: 'my-secret-password',
      prompts: [{ identifier: 'main', name: '主提示词', role: 'system', content: '原始正文' }],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    },
    saveSettingsDebounced() {},
  };
  const mockFetch = async (_url, init) => {
    const parsed = JSON.parse(init.body);
    savedBodies.push(parsed);
    return { ok: true, json: async () => ({ name: parsed.name }) };
  };

  const batchRes = await importPresetItems(
    [
      { name: '砚台预设.json', content: dirtyExternalJson },
      { name: '坏文件.json', content: '{bad json' },
    ],
    { getContext: () => mockCtx, fetchImpl: mockFetch, doc: mockDoc },
  );
  assert.deepEqual(batchRes.imported, ['砚台预设 · 导入']);
  assert.equal(batchRes.failed.length, 1);

  // 4. 导出当前预设：自动剔除本地反代密码与反代地址
  const exported = exportPresetToJsonString('砚台预设', { getContext: () => mockCtx, doc: mockDoc });
  const exportedObj = JSON.parse(exported.jsonText);
  assert.equal(exported.fileName, '砚台预设.json');
  assert.equal(exportedObj.temperature, 0.88);
  assert.equal('reverse_proxy' in exportedObj, false);
  assert.equal('proxy_password' in exportedObj, false);

  // 5. 第 3 单预留接口验证：捕获快照 -> 破坏性修改参数和提示词 -> 一键从快照完整回滚并落盘
  const snap = captureCurrentPresetSnapshot({ getContext: () => mockCtx, doc: mockDoc });
  assert.equal(snap.presetName, '砚台预设');
  assert.equal(snap.payload.temperature, 0.88);

  mockCtx.chatCompletionSettings.temp_openai = 1.95;
  mockCtx.chatCompletionSettings.prompts[0].content = '被助手临时改乱的提示词';

  const restoreRes = await applyPresetSnapshotToHost(snap, {
    getContext: () => mockCtx,
    persistToFile: true,
    fetchImpl: mockFetch,
    doc: mockDoc,
  });
  assert.equal(restoreRes.ok, true);
  assert.equal(mockCtx.chatCompletionSettings.temp_openai, 0.88);
  assert.equal(mockCtx.chatCompletionSettings.prompts[0].content, '原始正文');
  assert.equal(savedBodies.at(-1).preset.prompts[0].content, '原始正文');
});

test('preset-backend: 上下文高上限自动解锁 & 提示词条目 (prompts + prompt_order) 读写/搜索/开关/排序/增删改', () => {
  // 1. 当调高上下文至 1M (1000000) 超过原生锁定上限 (32767) 时，自动解锁 max_context_unlocked 并扩容原生滑杆 max
  const mockContextInput = {
    max: '32767',
    _val: '32767',
    getAttribute(attr) {
      return attr === 'max' ? this.max : null;
    },
    setAttribute(attr, v) {
      if (attr === 'max') this.max = String(v);
    },
    get value() {
      return this._val;
    },
    set value(v) {
      // 模拟真实浏览器 <input type="range">：若未先调大 max，直接设 value 会被截断为 max！
      const clamped = Math.min(Number(this.max), Number(v));
      this._val = String(clamped);
    },
    dispatchEvent() {},
  };
  const mockUnlockCheck = { checked: false };
  const mockDoc = {
    getElementById: id => {
      if (id === 'openai_max_context') return mockContextInput;
      if (id === 'oai_max_context_unlocked') return mockUnlockCheck;
      return null;
    },
  };

  const oai = {
    max_context_unlocked: false,
    openai_max_context: 32767,
    openai_max_tokens: 4096,
    temp_openai: 1.0,
    prompts: [
      { identifier: 'main', name: '主系统设定', role: 'system', system_prompt: true, marker: false, content: '你是文笔细腻的叙事者。' },
      { identifier: 'charDescription', name: 'Char Description', system_prompt: true, marker: true },
      { identifier: 'chatHistory', name: 'Chat History', system_prompt: true, marker: true },
      { identifier: 'jailbreak', name: 'Post-History', role: 'system', system_prompt: true, marker: false, content: '推进剧情。' },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'charDescription', enabled: true },
          { identifier: 'chatHistory', enabled: true },
          { identifier: 'jailbreak', enabled: false },
        ],
      },
    ],
  };

  const mockCtx = { chatCompletionSettings: oai, saveSettingsDebounced() {} };
  const afterParams = applyGenerationParams(
    { maxContext: 1000000, maxTokens: 16384, temperature: 0.85 },
    { getContext: () => mockCtx, doc: mockDoc },
  );
  assert.equal(afterParams.maxContext, 1000000);
  assert.equal(oai.max_context_unlocked, true, '超过锁定上限必须自动开启 max_context_unlocked');
  assert.equal(mockUnlockCheck.checked, true);
  assert.equal(mockContextInput.value, '1000000', '必须先扩展原生滑杆 max 再赋值，绝不被截断回 32767');
  assert.equal(readGenerationParams(mockCtx).maxTokens, 16384);
  assert.equal(readGenerationParams(mockCtx).temperature, 0.85);

  // 2. 按 dummyId 100001 读取真实发送顺序与统计
  const initialRead = readOrderedPromptEntries(oai);
  assert.equal(initialRead.totalCount, 4);
  assert.equal(initialRead.enabledCount, 3);
  assert.equal(initialRead.markerCount, 2);
  assert.equal(initialRead.entries[1].isMarker, true);
  assert.match(initialRead.entries[1].markerHint, /角色描述/);
  assert.equal(initialRead.entries[0].canDelete, false, '内置 main 条目禁止物理删除');

  // 3. 新增自定义条目（支持 @D 深度注入）+ 编辑 + 过滤搜索
  const created = createCustomPromptEntry(oai, {
    name: '文风防油腻守则',
    role: 'system',
    content: '严禁霸总语录与扇形统计图。',
    injectionPosition: 1,
    injectionDepth: 2,
  });
  assert.ok(created?.identifier);

  const afterAdd = readOrderedPromptEntries(oai);
  assert.equal(afterAdd.totalCount, 5);
  assert.equal(afterAdd.enabledCount, 4);
  const customEntry = afterAdd.entries.find(e => e.identifier === created.identifier);
  assert.equal(customEntry.canDelete, true, '用户自建条目允许删除');
  assert.equal(customEntry.injectionPosition, 1);
  assert.equal(customEntry.injectionDepth, 2);

  // 搜索正文关键词 + 隐藏系统槽过滤
  assert.equal(filterPromptEntries(afterAdd.entries, { query: '扇形统计图' }).length, 1);
  assert.equal(filterPromptEntries(afterAdd.entries, { filterMode: 'hide_markers' }).length, 3);
  assert.equal(filterPromptEntries(afterAdd.entries, { filterMode: 'enabled' }).length, 4);

  // 4. 开关切换与上下调序
  const toggled = togglePromptEntryEnabled(oai, 'jailbreak');
  assert.equal(toggled, true);
  assert.equal(readOrderedPromptEntries(oai).enabledCount, 5);

  // 将末尾的自建条目上移一位（移到 jailbreak 之前）
  assert.equal(movePromptEntryOrder(oai, created.identifier, 'up'), true);
  const reorderedIds = readOrderedPromptEntries(oai).entries.map(e => e.identifier);
  assert.equal(reorderedIds[3], created.identifier);
  assert.equal(reorderedIds[4], 'jailbreak');

  // 5. 编辑普通条目成功，但尝试修改 marker:true 系统占位槽正文被安全拦截
  const markerEdit = updatePromptEntryFields(oai, 'charDescription', { content: '误改坏系统槽' });
  assert.equal(markerEdit.ok, false);
  assert.equal(markerEdit.reason, 'marker_protected');

  const normalEdit = updatePromptEntryFields(oai, created.identifier, {
    name: '清冷叙事守则',
    role: 'user',
    content: '保持留白与克制。',
  });
  assert.equal(normalEdit.ok, true);
  assert.equal(oai.prompts.find(p => p.identifier === created.identifier).role, 'user');

  // 6. 删除保护：系统核心内置条目 main 严禁删除；用户自建条目可安全删除并自动清理 prompt_order 引用
  const delMain = deleteCustomPromptEntry(oai, 'main');
  assert.equal(delMain.ok, false);
  assert.equal(delMain.reason, 'system_protected');

  const delCustom = deleteCustomPromptEntry(oai, created.identifier);
  assert.equal(delCustom.ok, true);
  assert.equal(readOrderedPromptEntries(oai).totalCount, 4);
  assert.equal(oai.prompt_order[0].order.some(x => x.identifier === created.identifier), false);
});

test('preset-backend race guard: 改完预设 A 后 100ms 内切至预设 B，防抖队列严格落盘预设 A 快照且绝不串写覆盖预设 B', async () => {
  const diskStore = {
    预设A: {
      temperature: 0.8,
      prompts: [{ identifier: 'main', name: 'Main', role: 'system', content: '预设A旧正文' }],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    },
    预设B: {
      temperature: 1.25,
      prompts: [{ identifier: 'main', name: 'Main', role: 'system', content: '预设B珍贵正文' }],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    },
  };

  const openaiSettingsArr = [structuredClone(diskStore.预设A), structuredClone(diskStore.预设B)];
  const openaiSettingNames = { 预设A: 0, 预设B: 1 };

  const selectOptions = [
    { value: '0', textContent: '预设A', selected: true },
    { value: '1', textContent: '预设B', selected: false },
  ];
  const mockSelect = {
    value: '0',
    options: selectOptions,
    get selectedOptions() {
      return this.options.filter(o => o.selected);
    },
  };
  const mockDoc = {
    getElementById: id => (id === 'settings_preset_openai' ? mockSelect : null),
  };

  const mockCtx = {
    chatCompletionSettings: {
      preset_settings_openai: '预设A',
      temp_openai: 0.8,
      prompts: structuredClone(diskStore.预设A.prompts),
      prompt_order: structuredClone(diskStore.预设A.prompt_order),
    },
    getPresetManager: () => ({
      apiId: 'openai',
      getPresetList: () => ({ presets: openaiSettingsArr, preset_names: openaiSettingNames }),
    }),
  };

  const persistedCalls = [];
  const autoSaver = createPresetAutoSaver({
    debounceMs: 350,
    captureSnapshot: () => captureCurrentPresetSnapshot({ getContext: () => mockCtx, doc: mockDoc }),
    persistSnapshot: async (presetName, payload) => {
      // 模拟网络延迟 25ms，验证 inFlightChain 串行等待保护
      await new Promise(r => setTimeout(r, 25));
      persistedCalls.push({ presetName, payload: structuredClone(payload) });
      diskStore[presetName] = structuredClone(payload);
      return saveHostPreset(presetName, payload, {
        getContext: () => mockCtx,
        doc: mockDoc,
        fetchImpl: async (_url, init) => {
          const parsed = JSON.parse(init.body);
          return { ok: true, json: async () => ({ name: parsed.name }) };
        },
        updateDropdown: false,
        selectSaved: false,
      });
    },
  });

  // 1. 用户在「预设A」修改了 main 条目正文，触发 350ms 防抖
  mockCtx.chatCompletionSettings.prompts[0].content = '预设A新改好的正文';
  mockCtx.chatCompletionSettings.temp_openai = 0.92;
  autoSaver.schedule();
  assert.equal(autoSaver.getPendingPresetName(), '预设A');
  assert.equal(persistedCalls.length, 0, '350ms 未到时尚未发请求');

  // 2. 仅过 50ms，模拟宿主已被切到「预设B」（即使外部提前把 select 和 oai_settings 换成了预设B，快照也已绑定预设A！）
  await new Promise(r => setTimeout(r, 50));
  selectOptions[0].selected = false;
  selectOptions[1].selected = true;
  mockSelect.value = '1';
  mockCtx.chatCompletionSettings.preset_settings_openai = '预设B';
  mockCtx.chatCompletionSettings.temp_openai = 1.25;
  mockCtx.chatCompletionSettings.prompts = structuredClone(diskStore.预设B.prompts);

  // 3. 执行切预设前的 flush()：必须落盘到「预设A」，且「预设B」丝毫无损！
  await autoSaver.flush();

  assert.equal(persistedCalls.length, 1);
  assert.equal(persistedCalls[0].presetName, '预设A', '落盘目标必须严格锁定修改时刻的预设A');
  assert.equal(diskStore.预设A.prompts[0].content, '预设A新改好的正文');
  assert.equal(diskStore.预设A.temperature, 0.92);
  assert.equal(openaiSettingsArr[0].prompts[0].content, '预设A新改好的正文', '宿主内存槽位 0 同步更新');
  assert.equal(diskStore.预设B.prompts[0].content, '预设B珍贵正文', '预设B绝不被预设A的内容串写覆盖');
  assert.equal(openaiSettingsArr[1].prompts[0].content, '预设B珍贵正文');
});

test('preset-backend host sync: 桥接真实 promptManager 清理 tokenHandler 缓存，且批量导入不误切当前激活预设', async () => {
  const tokenCounts = { main: 128, custom_1: 64 };
  let renderCalls = 0;
  let sanitizeCalls = 0;
  let clearFormCalls = 0;
  const quickEdits = {};

  const mockOpenAiMod = {
    openai_settings: [
      {
        temperature: 0.9,
        prompts: [{ identifier: 'main', name: 'Main', role: 'system', content: 'Init' }],
        prompt_order: [{ character_id: 777, order: [{ identifier: 'main', enabled: true }] }],
      },
    ],
    openai_setting_names: { 主力预设: 0 },
    promptManager: {
      activeCharacter: { id: 777 },
      tokenHandler: {
        getCounts: () => tokenCounts,
        resetCounts: () => {
          for (const k of Object.keys(tokenCounts)) delete tokenCounts[k];
        },
      },
      updateQuickEdit: (id, prompt) => {
        quickEdits[id] = prompt.content;
      },
      sanitizeServiceSettings: () => {
        sanitizeCalls += 1;
      },
      hidePopup: () => {},
      clearEditForm: () => {
        clearFormCalls += 1;
      },
      render: () => {
        renderCalls += 1;
      },
    },
  };

  await primeHostOpenAiModule({ openAiModule: mockOpenAiMod });

  const oai = {
    preset_settings_openai: '主力预设',
    temp_openai: 0.9,
    prompts: [
      { identifier: 'main', name: 'Main', role: 'system', system_prompt: true, content: '新主设定' },
    ],
    prompt_order: [
      { character_id: 100001, order: [{ identifier: 'main', enabled: false }] },
      { character_id: 777, order: [{ identifier: 'main', enabled: true }] },
    ],
  };

  // 1. 未显式传 promptManager 时，自动读取已桥接的宿主 promptManager.activeCharacter (777)
  const ordered = readOrderedPromptEntries(oai);
  assert.equal(ordered.characterId, 777);
  assert.equal(ordered.entries[0].enabled, true);

  let saveDebouncedCount = 0;
  const mockCtx = {
    chatCompletionSettings: oai,
    saveSettingsDebounced: () => {
      saveDebouncedCount += 1;
    },
    getPresetManager: () => ({
      apiId: 'openai',
      getPresetList: () => ({
        presets: mockOpenAiMod.openai_settings,
        preset_names: mockOpenAiMod.openai_setting_names,
      }),
      // 若误调原生 updateList 会强行切换预设，此处埋雷断言绝不被调用！
      updateList: () => {
        throw new Error('批量静默导入严禁调用会强制切走当前预设的原生 pm.updateList！');
      },
    }),
  };

  // 2. 同步修改 main 条目：tokenCounts.main 立即置 null，quickEdit 立即更新，结构变更触发 sanitize
  await syncHostPromptManagerAndSettings({
    getContext: () => mockCtx,
    changedPromptId: 'main',
    immediateRender: true,
    structuralChange: true,
  });
  assert.equal(tokenCounts.main, null, '修改条目后必须清除 tokenHandler 旧 Token 计数缓存');
  assert.equal(tokenCounts.custom_1, 64, '未修改条目的 Token 缓存保持不变');
  assert.equal(quickEdits.main, '新主设定');
  assert.equal(sanitizeCalls, 1);
  assert.equal(clearFormCalls, 1);
  assert.equal(renderCalls, 1);
  assert.equal(saveDebouncedCount, 1);

  // 3. 批量导入 2 套新预设（selectFirstImported: false）：保持「主力预设」激活不变，不触发 pm.updateList
  const selectOpts = [{ value: '0', textContent: '主力预设', selected: true }];
  const mockSelect = {
    value: '0',
    options: selectOpts,
    get selectedOptions() {
      return this.options.filter(o => o.selected);
    },
    appendChild(opt) {
      this.options.push(opt);
    },
  };
  const mockDoc = {
    getElementById: id => (id === 'settings_preset_openai' ? mockSelect : null),
    createElement: () => ({ value: '', textContent: '', text: '', selected: false }),
  };

  const importedRes = await importPresetItems(
    [
      { name: '新预设一.json', content: JSON.stringify({ temperature: 0.7, prompts: [] }) },
      { name: '新预设二.json', content: JSON.stringify({ temperature: 1.1, prompts: [] }) },
    ],
    {
      getContext: () => mockCtx,
      doc: mockDoc,
      selectFirstImported: false,
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(init.body);
        return { ok: true, json: async () => ({ name: body.name }) };
      },
    },
  );
  assert.deepEqual(importedRes.imported, ['新预设一', '新预设二']);
  assert.equal(mockSelect.value, '0', '当前选中的主力预设绝不被批量导入冲掉');
  assert.equal(mockOpenAiMod.openai_setting_names['新预设一'], 1);
  assert.equal(mockOpenAiMod.openai_setting_names['新预设二'], 2);
  assert.equal(selectOpts[1].value, '1');
  assert.equal(selectOpts[1].selected, false);
  assert.equal(selectOpts[2].value, '2');
  assert.equal(selectOpts[2].selected, false);

  // 清理全局缓存以免影响后续独立测试
  await primeHostOpenAiModule({ openAiModule: {} });
});

test('preset-backend non-active export & index-safe delete: 非激活预设精准导出自身 JSON，删除中间项绝不错位下标', async () => {
  const presetsArr = [
    { temperature: 0.65, reverse_proxy: 'https://leak0.example.com', prompts: [{ identifier: 'main', content: 'P0' }] },
    { temperature: 1.08, reverse_proxy: 'https://leak1.example.com', prompts: [{ identifier: 'main', content: '仓库非激活P1专属内容' }] },
    { temperature: 0.95, prompts: [{ identifier: 'main', content: '当前激活P2内容' }] },
  ];
  const presetNamesMap = { 预设零: 0, 仓库预设一: 1, 当前预设二: 2 };

  const selectOptions = [
    { value: '0', textContent: '预设零', selected: false },
    { value: '1', textContent: '仓库预设一', selected: false },
    { value: '2', textContent: '当前预设二', selected: true },
  ];
  const mockSelect = {
    value: '2',
    options: selectOptions,
    get selectedOptions() {
      return this.options.filter(o => o.selected);
    },
    appendChild(opt) {
      this.options.push(opt);
    },
  };
  const mockDoc = {
    getElementById: id => (id === 'settings_preset_openai' ? mockSelect : null),
    createElement: () => ({ value: '', textContent: '', text: '', selected: false }),
  };

  let deletedEvents = [];
  const mockCtx = {
    chatCompletionSettings: {
      preset_settings_openai: '当前预设二',
      temp_openai: 0.95,
      prompts: [{ identifier: 'main', content: '当前激活P2内存最新内容' }],
      prompt_order: [],
    },
    eventTypes: { PRESET_DELETED: 'preset_deleted' },
    eventSource: {
      emit: async (evt, payload) => {
        deletedEvents.push({ evt, payload });
      },
    },
    extensionSettings: {
      st_mate: {
        presetStudio: {
          defaultPreset: '',
          charBindings: { 'char:test.png': '仓库预设一' },
          archivedPresets: ['仓库预设一'],
        },
      },
    },
    getPresetManager: () => ({
      apiId: 'openai',
      getPresetList: () => ({ presets: presetsArr, preset_names: presetNamesMap }),
    }),
    saveSettingsDebounced() {},
  };
  const store = createSettingsStore({ getContext: () => mockCtx });

  // 1. 导出非激活预设「仓库预设一」（注意没有 getCompletionPresetByName，仅靠 getPresetList）：必须精准导出 P1，绝不误导当前激活 P2！
  const expInactive = exportPresetToJsonString('仓库预设一', { getContext: () => mockCtx, doc: mockDoc });
  assert.equal(expInactive.ok, true);
  assert.equal(expInactive.fileName, '仓库预设一.json');
  const parsedInactive = JSON.parse(expInactive.jsonText);
  assert.equal(parsedInactive.temperature, 1.08);
  assert.equal(parsedInactive.prompts[0].content, '仓库非激活P1专属内容');
  assert.equal('reverse_proxy' in parsedInactive, false, '非激活预设导出同样剥离敏感反代');

  // 请求导出不存在的预设名时，明确返回 ok: false，绝不拿当前预设冒名顶替
  const expMissing = exportPresetToJsonString('根本不存在的预设', { getContext: () => mockCtx, doc: mockDoc });
  assert.equal(expMissing.ok, false);
  assert.equal(expMissing.reason, 'preset_not_found');

  // 2. 删除数组中间的非激活预设「仓库预设一」(idx = 1)：
  //    严禁 presetsArr.splice(1, 1)，确保「当前预设二」依然稳坐 presetsArr[2] 与 <option value="2">！
  const delRes = await deleteHostPreset({
    presetName: '仓库预设一',
    store,
    getContext: () => mockCtx,
    doc: mockDoc,
    fetchImpl: async () => ({ ok: true }),
  });
  assert.equal(delRes.ok, true);
  assert.equal('仓库预设一' in presetNamesMap, false, 'openai_setting_names 键必须同步删除');
  assert.equal(presetsArr[1], undefined, '被删槽位置空释放内存');
  assert.equal(presetsArr.length, 3, '严禁 splice 改变数组长度导致后续下标错位');
  assert.equal(presetsArr[2].prompts[0].content, '当前激活P2内容', '下标 2 的预设保持原位零错位');
  assert.equal(presetNamesMap['当前预设二'], 2);
  assert.deepEqual(
    selectOptions.map(o => `${o.value}:${o.textContent}`),
    ['0:预设零', '2:当前预设二'],
  );
  assert.equal(deletedEvents.length, 1);
  assert.equal(store.get().presetStudio.charBindings['char:test.png'], undefined);

  // 3. 删除后立即重新导入同名「仓库预设一.json」：正常分配新槽位 idx = 3 并追加 <option value="3">
  const reimportRes = await importPresetItems(
    [{ name: '仓库预设一.json', content: JSON.stringify({ temperature: 0.77, prompts: [] }) }],
    {
      getContext: () => mockCtx,
      doc: mockDoc,
      fetchImpl: async (_u, init) => ({ ok: true, json: async () => ({ name: JSON.parse(init.body).name }) }),
    },
  );
  assert.deepEqual(reimportRes.imported, ['仓库预设一']);
  assert.equal(presetNamesMap['仓库预设一'], 3);
  assert.equal(selectOptions.at(-1).value, '3');
});

test('preset-backend active chat sync & rapid switch scheduler: 非 openai 主 API 安全跳过，快速连切多卡严格停在最终卡预设', async () => {
  const store = createSettingsStore({
    getContext: () => ({
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          modules: { presets: true },
          presetStudio: {
            defaultPreset: '全局默认预设',
            charBindings: {
              'char:card1.png': '卡1专属预设',
              'char:card2.png': '卡2专属预设',
              'char:card3.png': '卡3专属预设',
            },
          },
        },
      },
    }),
  });

  // 1. 当主 API 为 textgenerationwebui（如玩家切回原生酒馆试 Text Completion）时，安全跳过且不误触非 openai 的 presetManager
  const nonOaiCtx = {
    main_api: 'textgenerationwebui',
    characterId: 0,
    characters: [{ name: '卡1', avatar: 'card1.png' }],
    getPresetManager: apiId =>
      apiId === 'openai'
        ? null
        : {
            apiId: 'textgenerationwebui',
            selectPreset() {
              throw new Error('严禁误调 textgenerationwebui 的 presetManager');
            },
          },
  };
  const skipRes = await syncPresetForActiveChat({ getContext: () => nonOaiCtx, store, doc: null });
  assert.equal(skipRes.switched, false);
  assert.equal(skipRes.reason, 'non_chat_completion_api');
  assert.equal(getHostPresetState({ getContext: () => nonOaiCtx, doc: null }).presetManager, null);

  // 2. 模拟极速连续点书架切换三张卡：卡1（慢切换耗时 45ms）进行途中，用户连点卡2 -> 卡3
  let activeCharIdx = 0;
  let activePresetVal = '0';
  const nameToVal = { 全局默认预设: '0', 卡1专属预设: '1', 卡2专属预设: '2', 卡3专属预设: '3' };
  const valToName = { '0': '全局默认预设', '1': '卡1专属预设', '2': '卡2专属预设', '3': '卡3专属预设' };
  const appliedHistory = [];
  let concurrentCount = 0;
  let maxConcurrent = 0;
  let flushCount = 0;

  const fastSwitchCtx = {
    mainApi: 'openai',
    get characterId() {
      return activeCharIdx;
    },
    characters: [
      { name: '角色1', avatar: 'card1.png' },
      { name: '角色2', avatar: 'card2.png' },
      { name: '角色3', avatar: 'card3.png' },
    ],
    chatCompletionSettings: { bind_preset_to_connection: true, preset_settings_openai: '全局默认预设' },
    getPresetManager: () => ({
      apiId: 'openai',
      getAllPresets: () => Object.keys(nameToVal),
      findPreset: name => nameToVal[name],
      getSelectedPreset: () => activePresetVal,
      getSelectedPresetName: () => valToName[activePresetVal],
      async selectPreset(val) {
        concurrentCount += 1;
        maxConcurrent = Math.max(maxConcurrent, concurrentCount);
        await new Promise(r => setTimeout(r, val === '1' ? 45 : 10));
        activePresetVal = String(val);
        fastSwitchCtx.chatCompletionSettings.preset_settings_openai = valToName[activePresetVal];
        appliedHistory.push(valToName[activePresetVal]);
        concurrentCount -= 1;
      },
    }),
  };

  const uiRefreshedFor = [];
  const scheduler = createActiveChatPresetSyncScheduler({
    beforeSync: async () => {
      flushCount += 1;
    },
    runSync: ({ isCurrent, shouldAbort }) =>
      syncPresetForActiveChat({
        getContext: () => fastSwitchCtx,
        store,
        doc: null,
        shouldAbort,
        onSwitched: info => {
          if (isCurrent()) uiRefreshedFor.push(info.presetName);
        },
      }),
  });

  // t=0ms 切到卡 1（delay 5ms，将在 t=5ms~50ms 之间异步执行 selectPreset('1')）
  activeCharIdx = 0;
  const p1 = scheduler.schedule(5);

  // 等 15ms 确保卡 1 的 selectPreset 正在飞行途中，此时极速连点卡 2 再点卡 3！
  await new Promise(r => setTimeout(r, 15));
  activeCharIdx = 1;
  const p2 = scheduler.schedule(5);
  await new Promise(r => setTimeout(r, 10)); // 卡 2 定时器已进入队列等待卡 1 结束，紧接着用户又点到卡 3！
  activeCharIdx = 2;
  const p3 = scheduler.schedule(5);

  const [, res2, res3] = await Promise.all([p1, p2, p3]);
  assert.equal(maxConcurrent, 1, '绝不允许两个 selectPreset 并发重入篡改 oai_settings');
  assert.equal(res2.superseded, true, '被卡3超越的中间卡2必须自动跳过不白跑');
  assert.equal(res3.switched, true);
  assert.equal(res3.presetName, '卡3专属预设');
  assert.equal(valToName[activePresetVal], '卡3专属预设', '最终必须精准停留在最后点击的卡3预设');
  assert.deepEqual(appliedHistory, ['卡1专属预设', '卡3专属预设'], '中间过期的卡2预设零多余切换');
  assert.deepEqual(uiRefreshedFor, ['卡3专属预设'], '过期的卡1回调绝不污染 UI 刷新');
  assert.ok(flushCount >= 2);
});

test('assistant-core: 主/副通道零干扰请求构造、reverse_proxy 独立密码匹配、采样兼容与 Abort/HTTP 报错', async () => {
  assert.equal(DEFAULT_ASSISTANT_TIMEOUT_MS, 90000);
  assert.equal(DEFAULT_MAX_HISTORY_TURNS, 8);

  const mainChatHistory = [{ name: '角色A', mes: '主对话现有台词' }];
  const hostOaiSettings = {
    preset_settings_openai: '主力文风预设',
    chat_completion_source: 'custom',
    custom_url: 'https://main-station.example.com/v1',
    custom_model: 'gemini-4-carbon(high)',
    reverse_proxy: 'https://main-claude-proxy.example.com',
    proxy_password: 'pwd-main-keep-untouched',
    proxies: [
      { name: 'None', url: '', password: '' },
      {
        name: buildHostProxyPresetName('st_aux_claude'),
        url: 'https://aux-claude-relay.example.com',
        password: 'pwd-aux-claude-secret',
      },
    ],
  };
  const originalOaiSnapshot = structuredClone(hostOaiSettings);

  const mockCtx = {
    chat: mainChatHistory,
    chatCompletionSettings: hostOaiSettings,
    getRequestHeaders: () => ({ 'Content-Type': 'application/json', 'X-CSRF': 'tok' }),
    extensionSettings: {
      st_mate: {
        apiStudio: {
          activeStationId: 'st_main',
          stations: [
            {
              id: 'st_main',
              name: '一号主站',
              source: 'custom',
              url: 'https://main-station.example.com/v1',
              secretId: 'sec-main-001',
              model: 'old-cached-model',
            },
            {
              id: 'st_aux_claude',
              name: '二号Claude反代副站',
              source: 'claude',
              url: 'https://aux-claude-relay.example.com',
              secretId: 'sec-aux-002',
              model: 'claude-3-5-haiku-20241022',
            },
          ],
        },
        auxApi: {
          mode: 'follow_main',
          stationId: '',
          model: '',
        },
      },
    },
    saveSettingsDebounced() {},
  };
  const store = createSettingsStore({ getContext: () => mockCtx });

  // 1. 默认零配置 follow_main：自动取 activeStationId 并对齐宿主实时模型 gemini-4-carbon(high)
  const mainChan = resolveAssistantRuntimeChannel({ store, getContext: () => mockCtx });
  assert.equal(mainChan.channelType, 'main');
  assert.equal(mainChan.model, 'gemini-4-carbon(high)');
  assert.equal(mainChan.station.secretId, 'sec-main-001');
  assert.equal(mainChan.badgeLabel, '主通道 · gemini-4-carbon(high)');

  // 1.1 若尚未初始化任何站子卡片，自动从当前宿主 buildStationFromCurrentHost 构造主连接
  const uninitChan = resolveAssistantRuntimeChannel({
    settings: normalizeSettings({}),
    getContext: () => mockCtx,
    secretsMap: { api_key_custom: [{ id: 'sec-host-live', active: true }] },
  });
  assert.equal(uninitChan.channelType, 'main');
  assert.equal(uninitChan.model, 'gemini-4-carbon(high)');
  assert.equal(uninitChan.station.secretId, 'sec-host-live');

  // 2. 切换至副站子通道（覆盖模型名 + 自动匹配 [ST伴侣] st_aux_claude 专属反代密码），全程零篡改主站 oai_settings！
  store.update(
    {
      auxApi: {
        mode: 'station',
        enabled: true,
        stationId: 'st_aux_claude',
        model: 'claude-haiku-override',
      },
    },
    { silent: true },
  );

  const capturedBodies = [];
  const resAux = await requestAssistantCompletion({
    messages: [{ role: 'user', content: '测试副通道静默请求' }],
    store,
    getContext: () => mockCtx,
    doc: null,
    fetchImpl: async (_url, init) => {
      capturedBodies.push(JSON.parse(init.body));
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '<think>先检查一遍条目结构</think>{"reply": "检查完毕", "operations": []}',
                },
              },
            ],
          }),
      };
    },
  });

  assert.equal(resAux.ok, true);
  assert.equal(resAux.thinkingText, '先检查一遍条目结构');
  assert.equal(resAux.cleanText, '{"reply": "检查完毕", "operations": []}');
  assert.equal(resAux.channel.badgeLabel, '副通道 · claude-haiku-override');
  assert.equal(capturedBodies.length, 1);
  assert.equal(capturedBodies[0].type, 'quiet');
  assert.equal(capturedBodies[0].stream, true);
  assert.equal(capturedBodies[0].chat_completion_source, 'claude');
  assert.equal(capturedBodies[0].model, 'claude-haiku-override');
  assert.equal(capturedBodies[0].secret_id, 'sec-aux-002');
  assert.equal(capturedBodies[0].reverse_proxy, 'https://aux-claude-relay.example.com');
  assert.equal(capturedBodies[0].proxy_password, 'pwd-aux-claude-secret');

  // 铁律断言：主站子的 oai_settings 与聊天记录 100% 纹丝不动！
  assert.deepEqual(hostOaiSettings, originalOaiSnapshot, '发送副通道请求严禁篡改主站 oai_settings 任何字段');
  assert.equal(mainChatHistory.length, 1);

  // 3. 采样温度与特殊模型兼容（o1 / claude-opus-5 禁 temperature，MiniMax 禁 0）
  assert.equal(isTemperatureForbiddenModel('o1-preview'), true);
  assert.equal(isTemperatureForbiddenModel('claude-opus-5-20260501'), true);
  assert.equal(isTemperatureForbiddenModel('deepseek-chat'), false);

  const o1Body = buildAssistantGenerateBody(
    { station: { source: 'openai', model: 'o1-mini' }, model: 'o1-mini' },
    [{ role: 'user', content: 'hi' }],
    { temperature: 0.4 },
  );
  assert.equal('temperature' in o1Body, false, 'o1 系列必须剥离 temperature 参数');

  const minimaxBody = buildAssistantGenerateBody(
    { station: { source: 'minimax', model: 'MiniMax-M2.5' }, model: 'MiniMax-M2.5' },
    [{ role: 'user', content: 'hi' }],
    { temperature: 0 },
  );
  assert.ok(minimaxBody.temperature > 0, 'MiniMax 传入 0 温度时必须自动抬升保底，兼容禁 0 约束');

  // 4. HTTP 429 清晰人话报错 + AbortController 主动取消
  const rateLimitRes = await requestAssistantCompletion({
    messages: [{ role: 'user', content: 'hi' }],
    store,
    getContext: () => mockCtx,
    doc: null,
    fetchImpl: async () => ({
      ok: false,
      status: 429,
      text: async () => JSON.stringify({ error: { message: 'Quota exceeded' } }),
    }),
  });
  assert.equal(rateLimitRes.ok, false);
  assert.match(rateLimitRes.message, /HTTP 429/);
  assert.match(rateLimitRes.message, /额度不足或请求过快/);

  const abortCtrl = new AbortController();
  const abortPromise = requestAssistantCompletion({
    messages: [{ role: 'user', content: 'slow query' }],
    store,
    getContext: () => mockCtx,
    signal: abortCtrl.signal,
    doc: null,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const e = new Error('The operation was aborted');
          e.name = 'AbortError';
          reject(e);
        });
      }),
  });
  setTimeout(() => abortCtrl.abort(), 15);
  const abortedRes = await abortPromise;
  assert.equal(abortedRes.ok, false);
  assert.equal(abortedRes.aborted, true);
  assert.equal(abortedRes.message, '已停止本次生成');
});

test('assistant-core: <think> 剥离、尾随逗号修复与鲁棒 JSON 方案提取器 (extractAssistantPlan)', () => {
  // 1. 字符串内含 `, }` 字面量绝不误删，仅清理真实 JSON 尾随逗号
  const rawDirtyJson = `{
    "reply": "已处理包含 \\", }\\" 符号的规则",
    "operations": [
      {
        "type": "add_entry",
        "name": "防抢话",
        "content": "不要替 {{user}} 写台词, }",
      },
    ],
  }`;
  const cleanedJson = removeJsonTrailingCommas(rawDirtyJson);
  const parsedClean = JSON.parse(cleanedJson);
  assert.equal(parsedClean.operations[0].content, '不要替 {{user}} 写台词, }');

  // 2. <think> + 代码块包裹 + 代码块外前置诊断文本合并
  const fencedOutput = [
    '<think>分析预设中的冲突项...</think>',
    '我检查了你的预设，发现「旧防抢话」与主提示词冲突，建议停用旧条目并补充一条精准深度约束：',
    '```json',
    '{',
    '  "reply": "请确认下方两项改动：",',
    '  "operations": [',
    '    { "type": "toggle_entry", "identifier": "old_anti", "enabled": false, },',
    '    { "type": "add_entry", "name": "防抢话守则", "content": "严禁替 {{user}} 发言。", },',
    '  ],',
    '}',
    '```',
  ].join('\n');

  const planFenced = extractAssistantPlan(fencedOutput);
  assert.equal(planFenced.hasStructuredPlan, true);
  assert.equal(planFenced.operations.length, 2);
  assert.match(planFenced.reply, /我检查了你的预设/);
  assert.match(planFenced.reply, /请确认下方两项改动/);

  // 3. 自然语言分析后直接附带裸 JSON 对象（无 markdown 反引号）
  const bareJsonOutput =
    '当前温度偏高容易导致角色胡言乱语，建议下调温度：\n{"reply": "已生成调温建议", "operations": [{"type": "update_params", "temperature": 0.85}]}';
  const planBare = extractAssistantPlan(bareJsonOutput);
  assert.equal(planBare.hasStructuredPlan, true);
  assert.equal(planBare.operations.length, 1);
  assert.equal(planBare.operations[0].type, 'update_params');

  // 4. 纯文本诊断回复（包含 {{user}} / {{char}} 宏，无任何 JSON 对象）：安全展示为纯文本，绝不报错！
  const pureChatText =
    '<thinking>无需修改预设</thinking>当前预设结构很健康，`{{char}}` 的人设槽位于 `{{user}}` 之前，未发现重复或冲突条目。';
  const planPure = extractAssistantPlan(pureChatText);
  assert.equal(planPure.hasStructuredPlan, false);
  assert.deepEqual(planPure.operations, []);
  assert.equal(
    planPure.reply,
    '当前预设结构很健康，`{{char}}` 的人设槽位于 `{{user}}` 之前，未发现重复或冲突条目。',
  );
});

test('assistant-core: 多轮会话控制器最近 8 轮滑动裁剪，剥离历史巨型 JSON 防 Token 爆炸', async () => {
  const mockCtx = {
    chatCompletionSettings: {
      chat_completion_source: 'custom',
      custom_url: 'https://relay.example.com/v1',
      custom_model: 'deepseek-chat',
    },
  };

  let currentRound = 0;
  const giantPromptBody = '长篇文风约束正文_'.repeat(300); // > 2400 字符

  const session = createAssistantSession({
    domainId: 'preset',
    maxHistoryTurns: 8,
    systemPromptBuilder: () => 'SYSTEM_PROMPT_BASE',
    contextBuilder: () => ({ roundSnapshot: currentRound }),
    getContext: () => mockCtx,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  reply: `第 ${currentRound} 轮诊断完成`,
                  operations: [
                    {
                      type: 'add_entry',
                      name: `条目_${currentRound}`,
                      content: giantPromptBody,
                    },
                  ],
                }),
              },
            },
          ],
        }),
    }),
  });

  // 连续跑 10 轮问答
  for (let i = 1; i <= 10; i += 1) {
    currentRound = i;
    const res = await session.send(`用户第 ${i} 轮诉求`, { doc: null });
    assert.equal(res.ok, true);
    assert.equal(res.operations.length, 1);
  }

  assert.equal(session.getTurnCount(), 8, '有效发送历史严格保持最多 8 轮');

  // 构造第 11 轮请求体并检查发包上下文
  currentRound = 11;
  const reqMessages = session.buildRequestMessages('第 11 轮追问：再精简一点');

  // 1 条 system + 8 轮 * 2 (user + assistant) + 1 条最新 user = 18 条
  assert.equal(reqMessages.length, 18);
  assert.equal(reqMessages[0].role, 'system');
  assert.equal(reqMessages[1].content, '用户第 3 轮诉求', '前 2 轮自动滑出窗口，从第 3 轮开始保留');

  // 历史 assistant 消息只保留摘要，绝不携带 2400 字的 giantPromptBody 或旧快照 JSON
  const historyAssistantMsgs = reqMessages.slice(1, -1).filter(m => m.role === 'assistant');
  assert.equal(historyAssistantMsgs.length, 8);
  for (const msg of historyAssistantMsgs) {
    assert.equal(msg.content.includes(giantPromptBody), false, '历史轮次严禁重复塞入巨型 JSON 正文');
    assert.match(msg.content, /add_entry\(条目_/);
  }

  // 最新一轮 user 消息携带最新第 11 轮实时快照
  assert.match(reqMessages.at(-1).content, /"roundSnapshot":11/);
  assert.match(reqMessages.at(-1).content, /第 11 轮追问/);

  session.clearHistory();
  assert.equal(session.getTurnCount(), 0);
});

test('preset-assistant: 超长正文智能截断序列化 + 7 类安全原子操作校验与系统槽防误删降级', () => {
  assert.equal(PRESET_ASSISTANT_QUICK_PROMPTS.length, 5);
  assert.ok(buildPresetAssistantSystemPrompt().includes('operations'));

  // 1. 验证 >1800 字单条正文智能截取前 1200 字 + 后 400 字并注明总字数
  const longText = `${'前段内容A'.repeat(300)}${'中段省略B'.repeat(200)}${'尾段内容C'.repeat(120)}`;
  assert.ok(longText.length > 1800);
  const trunc = truncatePromptContentForContext(longText);
  assert.equal(trunc.truncated, true);
  assert.equal(trunc.totalLength, longText.length);
  assert.ok(trunc.text.startsWith(longText.slice(0, 1200)));
  assert.ok(trunc.text.endsWith(longText.slice(-400)));
  assert.match(trunc.text, new RegExp(`本条全文共 ${longText.length} 字`));

  const oai = {
    openai_max_context: 32768,
    openai_max_tokens: 2048,
    temp_openai: 1.0,
    prompts: [
      { identifier: 'main', name: 'Main Prompt', role: 'system', system_prompt: true, marker: false, content: '基础设定' },
      { identifier: 'charDescription', name: 'Char Description', role: 'system', system_prompt: true, marker: true, content: '' },
      { identifier: 'style_long', name: '超长文风卷轴', role: 'system', system_prompt: false, marker: false, content: longText },
      { identifier: 'dup_anti', name: '旧版冗余防抢话', role: 'system', system_prompt: false, marker: false, content: '旧防抢话内容' },
      { identifier: 'chatHistory', name: 'Chat History', role: 'system', system_prompt: true, marker: true, content: '' },
      { identifier: 'jailbreak', name: 'Post-History Instructions', role: 'system', system_prompt: true, marker: false, content: '原始JB' },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'charDescription', enabled: true },
          { identifier: 'style_long', enabled: true },
          { identifier: 'dup_anti', enabled: true },
          { identifier: 'chatHistory', enabled: true },
          { identifier: 'jailbreak', enabled: true },
        ],
      },
    ],
  };

  const serialized = serializePresetContext({ oaiSettings: oai, presetName: '清冷古风预设' });
  assert.equal(serialized.preset_name, '清冷古风预设');
  assert.equal(serialized.params.openai_max_context, 32768);
  assert.equal(serialized.entries.length, 6);
  const styleSerialized = serialized.entries.find(e => e.identifier === 'style_long');
  assert.equal(styleSerialized.truncated, true);
  assert.equal(styleSerialized.content_length, longText.length);

  // 2. 校验 6 类合法操作 + 系统槽拦截与内置项降级保护
  const preview = validateAndPreviewPresetOperations(
    [
      // (1) 新增防抢话条目（置于 chatHistory 之后）
      {
        type: 'add_entry',
        name: '严禁抢话守则',
        role: 'system',
        afterIdentifier: 'chatHistory',
        content: '绝对禁止替 {{user}} 描写语言、动作与心理活动。',
        reason: '放在历史记录后权重更高',
      },
      // (2) 按唯一精确名称匹配修改条目
      {
        type: 'update_entry',
        name: 'Main Prompt',
        content: '升级后的主系统设定。',
      },
      // (3) 开关条目
      {
        type: 'toggle_entry',
        identifier: 'style_long',
        enabled: false,
      },
      // (4) 移动条目顺序
      {
        type: 'move_entry',
        identifier: 'style_long',
        position: 'top',
      },
      // (5) 删除用户自定义冗余条目（合法）
      {
        type: 'delete_entry',
        identifier: 'dup_anti',
      },
      // (6) 修改核心生成参数
      {
        type: 'update_params',
        openai_max_context: 65536,
        openai_max_tokens: 4096,
        temperature: 0.88,
      },
      // [非法 A] 试图改写 marker:true 系统占位槽正文 -> 必须拦截进 rejected！
      {
        type: 'update_entry',
        identifier: 'charDescription',
        content: '篡改系统槽',
      },
      // [非法 B] 试图物理删除 marker:true 对话历史槽 -> 必须拦截进 rejected！
      {
        type: 'delete_entry',
        identifier: 'chatHistory',
      },
      // [保护降级 C] 试图物理删除 system_prompt:true 内置项 jailbreak -> 自动安全降级为 toggle_entry(enabled: false)！
      {
        type: 'delete_entry',
        identifier: 'jailbreak',
      },
      // [防呆拦截 D] 试图把带 `...(中略` 截断标记的残缺文本写回超长条目 -> 必须拦截保护原长文！
      {
        type: 'update_entry',
        identifier: 'style_long',
        content: styleSerialized.content,
      },
    ],
    oai,
  );

  // 6 项标准操作 + 1 项 jailbreak 自动降级停用 = 7 项有效可勾选预览；3 项非法被拦截进 rejected
  assert.equal(preview.items.length, 7);
  assert.equal(preview.rejected.length, 3);

  assert.equal(preview.items[0].type, 'add_entry');
  assert.equal(preview.items[0].canViewDiff, true);
  assert.match(preview.items[0].summary, /Chat History/);

  assert.equal(preview.items[1].type, 'update_entry');
  assert.equal(preview.items[1].beforeContent, '基础设定');
  assert.equal(preview.items[1].afterContent, '升级后的主系统设定。');

  const downgradedJb = preview.items[6];
  assert.equal(downgradedJb.type, 'toggle_entry', '删除开启中的内置条目应自动降级为停用');
  assert.equal(downgradedJb.targetName, 'Post-History Instructions');
  assert.match(downgradedJb.downgradedNote, /自动安全转为「停用」/);
});

test('preset-assistant: 自由部分勾选应用 + 多步快照栈 (undoStack) + 跨预设自动切回一键无损悔棋', async () => {
  const diskPresets = {
    主力预设A: {
      openai_max_context: 32768,
      openai_max_tokens: 2048,
      temperature: 1.0,
      prompts: [
        { identifier: 'main', name: 'Main', role: 'system', system_prompt: true, marker: false, content: '初始Main正文' },
        { identifier: 'chatHistory', name: 'Chat History', role: 'system', system_prompt: true, marker: true, content: '' },
        { identifier: 'custom_old', name: '旧测试条目', role: 'system', system_prompt: false, marker: false, content: '待观察旧条目' },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'main', enabled: true },
            { identifier: 'chatHistory', enabled: true },
            { identifier: 'custom_old', enabled: true },
          ],
        },
      ],
    },
    备用预设B: {
      openai_max_context: 16384,
      openai_max_tokens: 1024,
      temperature: 0.7,
      prompts: [{ identifier: 'main', name: 'Main', role: 'system', system_prompt: true, content: '预设B的正文' }],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    },
  };

  const hostPresetsArr = [structuredClone(diskPresets.主力预设A), structuredClone(diskPresets.备用预设B)];
  const hostPresetNames = { 主力预设A: 0, 备用预设B: 1 };
  let selectedIdx = '0';

  const mockOai = {
    bind_preset_to_connection: true,
    preset_settings_openai: '主力预设A',
    openai_max_context: 32768,
    openai_max_tokens: 2048,
    temp_openai: 1.0,
    prompts: structuredClone(diskPresets.主力预设A.prompts),
    prompt_order: structuredClone(diskPresets.主力预设A.prompt_order),
  };

  const mockCtx = {
    chatCompletionSettings: mockOai,
    getPresetManager: () => ({
      apiId: 'openai',
      getAllPresets: () => ['主力预设A', '备用预设B'],
      getPresetList: () => ({ presets: hostPresetsArr, preset_names: hostPresetNames }),
      findPreset: name => (hostPresetNames[name] !== undefined ? String(hostPresetNames[name]) : undefined),
      getSelectedPreset: () => selectedIdx,
      getSelectedPresetName: () => (selectedIdx === '0' ? '主力预设A' : '备用预设B'),
      async selectPreset(val) {
        selectedIdx = String(val);
        const name = selectedIdx === '0' ? '主力预设A' : '备用预设B';
        const src = hostPresetsArr[Number(selectedIdx)];
        mockOai.preset_settings_openai = name;
        mockOai.openai_max_context = src.openai_max_context;
        mockOai.openai_max_tokens = src.openai_max_tokens;
        mockOai.temp_openai = src.temperature;
        mockOai.prompts = structuredClone(src.prompts);
        mockOai.prompt_order = structuredClone(src.prompt_order);
      },
    }),
    saveSettingsDebounced() {},
  };

  const savedCalls = [];
  const mockSaveFetch = async (_url, init) => {
    const parsed = JSON.parse(init.body);
    savedCalls.push({ name: parsed.name, preset: structuredClone(parsed.preset) });
    diskPresets[parsed.name] = structuredClone(parsed.preset);
    return { ok: true, json: async () => ({ name: parsed.name }) };
  };

  const undoStack = createPresetUndoStack({ maxSteps: 10 });

  // 第一步：助手给出 3 项修改建议，玩家取消勾选第 2 项（不删除 custom_old），仅勾选第 1 项（新增防抢话）和第 3 项（改温度为 0.85）
  const plan1 = validateAndPreviewPresetOperations(
    [
      {
        type: 'add_entry',
        name: '防抢话新规',
        role: 'system',
        afterIdentifier: 'chatHistory',
        content: '严禁替 {{user}} 说话。',
      },
      {
        type: 'delete_entry',
        identifier: 'custom_old',
      },
      {
        type: 'update_params',
        temperature: 0.85,
      },
    ],
    mockOai,
  );
  assert.equal(plan1.items.length, 3);

  const partialSelected = new Set([plan1.items[0].opId, plan1.items[2].opId]); // 故意不选 items[1] (delete_entry)
  const applyRes1 = await applySelectedPresetOperations({
    previewItems: plan1.items,
    selectedOpIds: partialSelected,
    undoStack,
    getContext: () => mockCtx,
    persistImmediately: true,
    fetchImpl: mockSaveFetch,
    doc: null,
  });

  assert.equal(applyRes1.ok, true);
  assert.equal(applyRes1.appliedCount, 2);
  assert.equal(undoStack.size(), 1);
  assert.equal(mockOai.temp_openai, 0.85);

  const entriesAfterStep1 = readOrderedPromptEntries(mockOai).entries;
  assert.equal(entriesAfterStep1.length, 4, '新增了 1 条且未勾选的删除项完好保留');
  assert.equal(entriesAfterStep1[2].name, '防抢话新规', '精准插入在 chatHistory (下标1) 之后');
  assert.equal(entriesAfterStep1[3].identifier, 'custom_old', '未勾选删除的条目完好无损');

  // 第二步：再执行一次修改（把防抢话移到顶部 + 改写 Main 正文 + 上下文拉到 1000000）
  const plan2 = validateAndPreviewPresetOperations(
    [
      { type: 'move_entry', name: '防抢话新规', position: 'top' },
      { type: 'update_entry', identifier: 'main', content: '第二步改写后的Main' },
      { type: 'update_params', openai_max_context: 1000000 },
    ],
    mockOai,
  );
  const applyRes2 = await applySelectedPresetOperations({
    previewItems: plan2.items,
    undoStack,
    getContext: () => mockCtx,
    persistImmediately: true,
    fetchImpl: mockSaveFetch,
    doc: null,
  });
  assert.equal(applyRes2.ok, true);
  assert.equal(undoStack.size(), 2);
  assert.equal(readOrderedPromptEntries(mockOai).entries[0].name, '防抢话新规');
  assert.equal(mockOai.openai_max_context, 1000000);

  // 模拟玩家此时切去了「备用预设B」，然后点击「撤回上一步」！
  await mockCtx.getPresetManager().selectPreset('1');
  assert.equal(mockOai.preset_settings_openai, '备用预设B');

  const undoRes1 = await undoLastPresetOperation({
    undoStack,
    getContext: () => mockCtx,
    fetchImpl: mockSaveFetch,
    doc: null,
  });
  assert.equal(undoRes1.ok, true);
  assert.equal(undoRes1.switchedPreset, true, '必须自动贴心切回快照所属的主力预设A');
  assert.equal(mockOai.bind_preset_to_connection, false, '切回预设时开启 API 连接保护');
  assert.equal(mockOai.preset_settings_openai, '主力预设A');
  assert.equal(undoRes1.remainingSteps, 1);

  // 验证已精准回到第一步结束时的状态（防抢话仍在下标 2，Main 为初始正文，上下文回到 32768，温度仍为 0.85）
  const afterUndo1Entries = readOrderedPromptEntries(mockOai).entries;
  assert.equal(afterUndo1Entries.length, 4);
  assert.equal(afterUndo1Entries[0].content, '初始Main正文');
  assert.equal(afterUndo1Entries[2].name, '防抢话新规');
  assert.equal(mockOai.openai_max_context, 32768);
  assert.equal(mockOai.temp_openai, 0.85);

  // 再次点击「撤回上一步」：彻底回到一字未改的最初状态！
  const undoRes2 = await undoLastPresetOperation({
    undoStack,
    getContext: () => mockCtx,
    fetchImpl: mockSaveFetch,
    doc: null,
  });
  assert.equal(undoRes2.ok, true);
  assert.equal(undoRes2.remainingSteps, 0);
  const afterUndo2Entries = readOrderedPromptEntries(mockOai).entries;
  assert.equal(afterUndo2Entries.length, 3);
  assert.equal(afterUndo2Entries.some(e => e.name === '防抢话新规'), false);
  assert.equal(mockOai.temp_openai, 1.0);
  assert.equal(diskPresets.主力预设A.temperature, 1.0, '撤回后的快照已同步落盘写回预设文件');
});

test('assistant-core & api-backend: 多渠道真实响应格式对账（Claude Extended Thinking 空 choices 陷阱 / Gemini thought parts / Cohere V2 / Mistral 数组）', async () => {
  // 1. 复现酒馆后端 chat-completions.js sendClaudeRequest 在 Extended Thinking 下的真实返回：
  //    choices[0].message.content 被置为空串 ""，真实回复在顶层 content 数组的第 2 块 type: 'text'！
  const stClaudeThinkingPayload = {
    choices: [{ message: { content: '' } }],
    content: [
      { type: 'thinking', thinking: '先核对各条目注入位置...' },
      { type: 'redacted_thinking', data: 'enc_xyz' },
      { type: 'text', text: '{"reply": "Claude思考后给出的方案", "operations": []}' },
    ],
  };
  const claudeExtracted = extractCompletionPayload(stClaudeThinkingPayload);
  assert.equal(claudeExtracted.text, '{"reply": "Claude思考后给出的方案", "operations": []}');
  assert.equal(claudeExtracted.reasoningText, '先核对各条目注入位置...');
  assert.equal(extractProbeReplyText(stClaudeThinkingPayload), '{"reply": "Claude思考后给出的方案", ');

  const mockClaudeCtx = {
    chatCompletionSettings: {
      chat_completion_source: 'claude',
      claude_model: 'claude-sonnet-4-6',
    },
  };
  const claudeComp = await requestAssistantCompletion({
    messages: [{ role: 'user', content: '诊断预设' }],
    getContext: () => mockClaudeCtx,
    doc: null,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(stClaudeThinkingPayload),
    }),
  });
  assert.equal(claudeComp.ok, true, '绝不能被 choices[0].message.content === "" 误判为空内容');
  assert.equal(claudeComp.cleanText, '{"reply": "Claude思考后给出的方案", "operations": []}');
  assert.equal(claudeComp.thinkingText, '先核对各条目注入位置...');

  // 2. Gemini 原生反代 candidates[0].content.parts（首个 part 为 thought: true 思考块，第二个 part 才是正文）
  const geminiThoughtPayload = {
    candidates: [
      {
        content: {
          role: 'model',
          parts: [
            { thought: true, text: 'The user wants to check prompt order...' },
            { text: '{"reply": "Gemini过滤思考块后的正文", "operations": []}' },
          ],
        },
      },
    ],
  };
  const geminiExtracted = extractCompletionPayload(geminiThoughtPayload);
  assert.equal(geminiExtracted.text, '{"reply": "Gemini过滤思考块后的正文", "operations": []}');
  assert.equal(geminiExtracted.reasoningText, 'The user wants to check prompt order...');
  assert.equal(
    extractProbeReplyText({
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: 'Internal thinking should never leak into probe preview' },
              { text: '<think>inline tag</think>OK.' },
            ],
          },
        },
      ],
    }),
    'OK.',
    'API 工作台快速测活预览必须过滤 Gemini thought 块与 <think> 标签',
  );

  // 3. Cohere V2 message.content 数组 & OpenAI/Mistral 分段数组
  const cohereV2Payload = {
    message: {
      role: 'assistant',
      content: [
        { type: 'thinking', thinking: 'Cohere step 1' },
        { type: 'text', text: '{"reply": "Cohere V2 回复", "operations": []}' },
      ],
    },
  };
  assert.equal(
    extractCompletionPayload(cohereV2Payload).text,
    '{"reply": "Cohere V2 回复", "operations": []}',
  );

  const mistralArrayPayload = {
    choices: [
      {
        message: {
          content: [
            { type: 'thinking', thinking: [{ type: 'text', text: 'Magistral reasoning' }] },
            { type: 'text', text: '{"reply": "Mistral分段正文", "operations": []}' },
          ],
        },
      },
    ],
  };
  const mistralExt = extractCompletionPayload(mistralArrayPayload);
  assert.equal(mistralExt.text, '{"reply": "Mistral分段正文", "operations": []}');
  assert.equal(mistralExt.reasoningText, 'Magistral reasoning');

  // 4. 扩展禁采样温度模型校验（含反代商前缀与 Claude Opus 4.7/4.8、Gemini 3.6/3.7 Flash）
  assert.equal(isTemperatureUnsupportedModel('openai/o3-mini'), true);
  assert.equal(isTemperatureForbiddenModel('anthropic/claude-opus-4-7'), true);
  assert.equal(isTemperatureForbiddenModel('gemini-3.6-flash'), true);
  const probeOpus47 = buildProbeGenerateBody({ source: 'custom', url: 'https://x.com/v1', model: 'anthropic/claude-opus-4-7' });
  assert.equal('temperature' in probeOpus47, false);
});

test('assistant-core: normalizeAssistantMessages 严格保证 user/assistant 角色交替且杜绝非法首尾角色', () => {
  const messyMessages = [
    { role: 'system', content: '系统指令一' },
    { role: 'system', content: '系统指令二' },
    { role: 'assistant', content: '异常前置的助手欢迎语' },
    { role: 'user', content: '用户第一句' },
    { role: 'system', content: '中途插播的系统补充说明' },
    { role: 'user', content: '用户连续追问第二句' },
    { role: 'assistant', content: '   ' }, // 空白消息应被安全忽略并合并前后 user
    { role: 'user', content: '用户第三句' },
    { role: 'assistant', content: '助手回复A' },
    { role: 'assistant', content: '助手连续回复B' },
  ];

  const normalized = normalizeAssistantMessages(messyMessages);
  assert.equal(normalized[0].role, 'system');
  assert.equal(normalized[0].content, '系统指令一\n\n系统指令二');

  const dialogue = normalized.slice(1);
  assert.ok(dialogue.length >= 3);
  assert.equal(dialogue[0].role, 'user', '非 system 首条消息必须为 user');
  assert.equal(dialogue.at(-1).role, 'user', '末条消息必须为 user，杜绝 Claude Thinking / Gemini 3 报 prefill 错误');

  for (let i = 1; i < dialogue.length; i += 1) {
    assert.notEqual(
      dialogue[i].role,
      dialogue[i - 1].role,
      `下标 ${i - 1} 与 ${i} 严禁出现连续相同角色 (${dialogue[i].role})`,
    );
    assert.ok(dialogue[i].content.trim().length > 0, '任何消息正文不得为空串');
  }

  // 验证合并内容无丢失
  const allText = normalized.map(m => m.content).join('\n');
  assert.match(allText, /中途插播的系统补充说明/);
  assert.match(allText, /用户连续追问第二句/);
  assert.match(allText, /助手连续回复B/);
});

test('preset-assistant: 点名长条目 8000 字免截断提权 + update_entry 增量 appendContent / findText+replaceText ($1/$$ 字面量安全)', async () => {
  assert.equal(FOCUSED_ENTRY_MAX_CHARS, 8000);

  const style2600 = `${'清冷克制叙事基准，注重光影与动作细节描写。'.repeat(120)}\n允许适度使用景物映射心境。`; // ~2540 字 (> 1800, < 8000)
  const world3200 = '宏大架空编年史与地理设定_'.repeat(250); // 3250 字 (> 1800)
  assert.ok(style2600.length > 2400 && style2600.length < 8000);
  assert.ok(world3200.length > 3000);

  const mockOai = {
    preset_settings_openai: '砚台测试预设',
    openai_max_context: 65536,
    openai_max_tokens: 4096,
    temp_openai: 0.95,
    prompts: [
      { identifier: 'main', name: 'Main', role: 'system', system_prompt: true, content: '主设定' },
      { identifier: 'world_bg', name: '世界观宏大背景', role: 'system', system_prompt: false, content: world3200 },
      { identifier: 'style_ctrl', name: '【03】文风控制与节奏', role: 'system', system_prompt: false, content: style2600 },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'world_bg', enabled: true },
          { identifier: 'style_ctrl', enabled: true },
        ],
      },
    ],
  };

  const userQuestion = '帮我改一下『文风控制』那条，把映射心境那句改掉，并在末尾加一句不要用比喻句';
  assert.ok(scorePromptEntryRelevance({ identifier: 'style_ctrl', name: '【03】文风控制与节奏' }, userQuestion) >= 90);
  assert.equal(scorePromptEntryRelevance({ identifier: 'world_bg', name: '世界观宏大背景' }, userQuestion), 0);

  // 1. 验证序列化：被用户点名的「【03】文风控制与节奏」(2540字) 完整保留不截断；未提及的「世界观宏大背景」(3250字) 保持 1800 字摘要省 Token
  const ctxWithPrompt = serializePresetContext({
    oaiSettings: mockOai,
    presetName: '砚台测试预设',
    userPrompt: userQuestion,
  });
  const styleCtxEntry = ctxWithPrompt.entries.find(e => e.identifier === 'style_ctrl');
  const worldCtxEntry = ctxWithPrompt.entries.find(e => e.identifier === 'world_bg');
  assert.equal(styleCtxEntry.focused, true);
  assert.equal(Boolean(styleCtxEntry.truncated), false, '点名的 2540 字条目必须免截断完整发送');
  assert.equal(styleCtxEntry.content, style2600);
  assert.equal(worldCtxEntry.truncated, true, '未点名的 3250 字背景条目继续保持截断省 Token');

  // 2. 验证 createAssistantSession 自动将当轮 userText 传给 contextBuilder
  let capturedBuilderArg = null;
  const session = createAssistantSession({
    domainId: 'preset',
    systemPromptBuilder: buildPresetAssistantSystemPrompt,
    contextBuilder: arg => {
      capturedBuilderArg = arg;
      return serializePresetContext({ oaiSettings: mockOai, userPrompt: arg?.userText });
    },
    getContext: () => ({
      chatCompletionSettings: {
        chat_completion_source: 'custom',
        custom_url: 'https://relay.example.com/v1',
        custom_model: 'claude-sonnet-4-6',
      },
    }),
  });
  const builtMsgs = session.buildRequestMessages(userQuestion);
  assert.equal(capturedBuilderArg?.userText, userQuestion);
  assert.equal(builtMsgs.at(-1).content.includes(JSON.stringify(style2600)), true);

  // 3. 验证 update_entry 增量修改：findText + replaceText（含 $1 / $$ 特殊美元符号防吃字）+ appendContent 组合手术
  const preview = validateAndPreviewPresetOperations(
    [
      {
        type: 'update_entry',
        identifier: 'style_ctrl',
        findText: '允许适度使用景物映射心境。',
        replaceText: '保持客观白描（正则变量 $1 与金额 $$100 原样保留）。',
        appendContent: '严禁使用明喻、暗喻等比喻修辞。',
        reason: '局部替换并追加禁比喻规则',
      },
      // 多处重复片段未开 replaceAll -> 必须安全拦截防误伤！
      {
        type: 'update_entry',
        identifier: 'world_bg',
        findText: '宏大架空编年史',
        replaceText: '短词',
      },
      // 找不到原片段 -> 必须安全拦截！
      {
        type: 'update_entry',
        identifier: 'main',
        findText: '根本不存在的原句',
        replaceText: '新句',
      },
    ],
    mockOai,
  );

  assert.equal(preview.items.length, 1);
  assert.equal(preview.rejected.length, 2);
  assert.match(preview.rejected[0].reason, /多处相同|处相同的/);
  assert.match(preview.rejected[1].reason, /未找到原片段/);

  const validUpdate = preview.items[0];
  assert.ok(
    validUpdate.afterContent.includes('保持客观白描（正则变量 $1 与金额 $$100 原样保留）。'),
    '$1 与 $$ 必须原样保留，绝不能被正则替换语法吃字',
  );
  assert.ok(validUpdate.afterContent.endsWith('\n严禁使用明喻、暗喻等比喻修辞。'));
  assert.ok(validUpdate.afterContent.startsWith('清冷克制叙事基准'));

  // 应用增量修改并验证落到 oai.prompts 中一字不差
  const applyRes = await applySelectedPresetOperations({
    previewItems: preview.items,
    getContext: () => ({ chatCompletionSettings: mockOai, saveSettingsDebounced() {} }),
    doc: null,
  });
  assert.equal(applyRes.ok, true);
  const updatedPrompt = mockOai.prompts.find(p => p.identifier === 'style_ctrl');
  assert.equal(updatedPrompt.content, validUpdate.afterContent);
});

test('preset-assistant: 跨预设撤回先 flush 保住预设 B 未存改动 + gui 默认临时预设防误覆写保护', async () => {
  const disk = {
    预设A: {
      openai_max_context: 32768,
      openai_max_tokens: 2048,
      temperature: 0.9,
      prompts: [{ identifier: 'main', name: 'Main', role: 'system', system_prompt: true, content: 'A初始正文' }],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    },
    预设B: {
      openai_max_context: 16384,
      openai_max_tokens: 1024,
      temperature: 0.75,
      prompts: [{ identifier: 'main', name: 'Main', role: 'system', system_prompt: true, content: 'B初始正文' }],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    },
  };

  const hostArr = [structuredClone(disk.预设A), structuredClone(disk.预设B)];
  const hostNames = { 预设A: 0, 预设B: 1 };
  let activeVal = '0';

  const oai = {
    preset_settings_openai: '预设A',
    openai_max_context: 32768,
    openai_max_tokens: 2048,
    temp_openai: 0.9,
    prompts: structuredClone(disk.预设A.prompts),
    prompt_order: structuredClone(disk.预设A.prompt_order),
  };

  const ctx = {
    chatCompletionSettings: oai,
    getPresetManager: () => ({
      apiId: 'openai',
      getAllPresets: () => ['预设A', '预设B'],
      getPresetList: () => ({ presets: hostArr, preset_names: hostNames }),
      findPreset: n => (hostNames[n] !== undefined ? String(hostNames[n]) : undefined),
      getSelectedPreset: () => activeVal,
      getSelectedPresetName: () => (activeVal === '0' ? '预设A' : activeVal === '1' ? '预设B' : 'gui'),
      async selectPreset(v) {
        activeVal = String(v);
        const name = activeVal === '0' ? '预设A' : '预设B';
        const src = hostArr[Number(activeVal)];
        oai.preset_settings_openai = name;
        oai.openai_max_context = src.openai_max_context;
        oai.openai_max_tokens = src.openai_max_tokens;
        oai.temp_openai = src.temperature;
        oai.prompts = structuredClone(src.prompts);
        oai.prompt_order = structuredClone(src.prompt_order);
      },
    }),
    saveSettingsDebounced() {},
  };

  const mockSaveFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    disk[body.name] = structuredClone(body.preset);
    return { ok: true, json: async () => ({ name: body.name }) };
  };

  const autoSaver = createPresetAutoSaver({
    debounceMs: 5000, // 超长防抖，模拟未到期挂起态
    captureSnapshot: () => captureCurrentPresetSnapshot({ getContext: () => ctx, doc: null }),
    persistSnapshot: (targetName, payload) =>
      saveHostPreset(targetName, payload, {
        getContext: () => ctx,
        fetchImpl: mockSaveFetch,
        doc: null,
      }),
  });

  const undoStack = createPresetUndoStack();

  // 1. 在「预设A」让助手修改正文并应用，随后 flush 落盘预设A
  const planA = validateAndPreviewPresetOperations(
    [{ type: 'update_entry', identifier: 'main', content: 'A被助手改后正文' }],
    oai,
  );
  await applySelectedPresetOperations({
    previewItems: planA.items,
    undoStack,
    getContext: () => ctx,
    autoSaver,
    doc: null,
  });
  await autoSaver.flush();
  assert.equal(disk.预设A.prompts[0].content, 'A被助手改后正文');

  // 2. 玩家切到「预设B」，手工修改了预设B的温度与正文，此时挂在 autoSaver 防抖队列中尚未到期落盘！
  await ctx.getPresetManager().selectPreset('1');
  oai.temp_openai = 1.18;
  oai.prompts[0].content = 'B玩家手改未落盘正文';
  autoSaver.schedule();
  assert.equal(autoSaver.getPendingPresetName(), '预设B');
  assert.equal(disk.预设B.prompts[0].content, 'B初始正文', '防抖未触发前磁盘尚为旧值');

  // 3. 玩家立即点击「撤回修改」（撤回预设A的改动）：必须先自动 flush 保住预设B，再切回还原并落盘预设A！
  const undoRes = await undoLastPresetOperation({
    undoStack,
    getContext: () => ctx,
    autoSaver,
    fetchImpl: mockSaveFetch,
    doc: null,
  });
  assert.equal(undoRes.ok, true);
  assert.equal(undoRes.switchedPreset, true);
  assert.equal(disk.预设B.prompts[0].content, 'B玩家手改未落盘正文', '跨预设撤回前必须先落盘保住预设B的未存改动');
  assert.equal(disk.预设B.temperature, 1.18);
  assert.equal(oai.preset_settings_openai, '预设A');
  assert.equal(oai.prompts[0].content, 'A初始正文');
  assert.equal(disk.预设A.prompts[0].content, 'A初始正文');

  // 4. 验证 'gui' 默认临时预设应用与跨预设防误覆写保护
  activeVal = 'gui';
  oai.preset_settings_openai = 'gui';
  const guiPlan = validateAndPreviewPresetOperations(
    [{ type: 'update_params', temperature: 0.66 }],
    oai,
  );
  const guiApply = await applySelectedPresetOperations({
    previewItems: guiPlan.items,
    targetIsGuiPreset: true,
    undoStack,
    getContext: () => ctx,
    autoSaver,
    doc: null,
  });
  assert.equal(guiApply.ok, true);
  assert.equal(guiApply.isGuiPreset, true);
  assert.match(guiApply.message, /默认预设|内存/);

  // 切回正式「预设B」后点撤回：严禁把刚才 gui 临时预设的快照覆盖进正式「预设B」！
  await ctx.getPresetManager().selectPreset('1');
  const guiUndoOnB = await undoLastPresetOperation({
    undoStack,
    getContext: () => ctx,
    autoSaver,
    fetchImpl: mockSaveFetch,
    doc: null,
  });
  assert.equal(guiUndoOnB.ok, false);
  assert.equal(guiUndoOnB.reason, 'gui_preset_left');
  assert.equal(oai.prompts[0].content, 'B玩家手改未落盘正文', '预设B丝毫不受临时 gui 快照污染');
});

test('char-world-backend: 单人角色与群聊档案读取、V1+V2 双写保存及数组缩短零残尾校验', async () => {
  // 复刻酒馆后端 src/util.js 的 deepMerge 实现，验证合并后无残留、无稀疏 null
  const isPlainObj = x => Boolean(x && typeof x === 'object' && !Array.isArray(x));
  const stDeepMerge = (target, source) => {
    const out = Object.assign({}, target);
    if (isPlainObj(target) && isPlainObj(source)) {
      for (const k of Object.keys(source)) {
        if (isPlainObj(source[k])) {
          out[k] = k in target ? stDeepMerge(target[k], source[k]) : source[k];
        } else {
          out[k] = source[k];
        }
      }
    }
    return out;
  };

  let diskCard = {
    name: '裴敬之',
    description: '旧描述',
    personality: '克制内敛',
    scenario: '长安雨夜',
    first_mes: '主开场白原文',
    mes_example: '<START>\n示例',
    creatorcomment: '旧注释',
    data: {
      name: '裴敬之',
      description: '旧描述',
      personality: '克制内敛',
      scenario: '长安雨夜',
      first_mes: '主开场白原文',
      mes_example: '<START>\n示例',
      creator_notes: '旧注释',
      system_prompt: '旧角色Sys',
      post_history_instructions: '旧角色JB',
      alternate_greetings: ['备用二', '备用三', '备用四'],
      extensions: {
        world: '大唐风物志',
        depth_prompt: { prompt: '保留原有的深度提示', depth: 4, role: 'system' },
        talkativeness: '0.7',
      },
    },
  };

  const domInputs = {
    avatar_url_pole: { value: '裴敬之.png' },
    description_textarea: { value: '旧描述' },
    creator_notes_textarea: { value: '旧注释' },
    system_prompt_textarea: { value: '旧角色Sys' },
    character_world: { value: '大唐风物志' },
  };
  const mockDoc = {
    getElementById: id => domInputs[id] || null,
  };

  let editedEvents = 0;
  const mockCtx = {
    characterId: 0,
    groupId: null,
    characters: [
      {
        avatar: '裴敬之.png',
        ...structuredClone(diskCard),
      },
    ],
    chat: [{ name: '裴敬之', is_user: false, mes: '备用二' }],
    eventTypes: { CHARACTER_EDITED: 'character_edited' },
    eventSource: {
      async emit(evt) {
        if (evt === 'character_edited') editedEvents += 1;
      },
    },
    saveSettingsDebounced() {},
  };

  const profile = readActiveCharacterProfile(mockCtx, { doc: mockDoc });
  assert.equal(profile.kind, 'char');
  assert.equal(profile.entityKey, 'char:裴敬之.png');
  assert.equal(profile.greetings.length, 4);
  assert.equal(profile.activeFirstFloorIndex, 1, '应精准匹配当前第1楼正在展示的 #2 备用开场白');
  assert.equal(profile.descriptionCharCount, countUnicodeChars('旧描述'));

  // 删除 #3 备用开场白（原数组长度 3 -> 缩短为 2），并修改设定与作者注释
  const delGreeting = buildDeleteAlternateGreetingPatch(profile, 2);
  assert.equal(delGreeting.ok, true);
  assert.deepEqual(delGreeting.patch.alternateGreetings, ['备用二', '备用四']);
  assert.equal(
    buildDeleteAlternateGreetingPatch(profile, 0).ok,
    false,
    '主开场白 #1 必须受保护不可删除',
  );

  const mergeBodies = [];
  const mockFetch = async (url, init) => {
    assert.ok(String(url).endsWith('api/characters/merge-attributes'));
    const body = JSON.parse(init.body);
    mergeBodies.push(body);
    diskCard = stDeepMerge(diskCard, body);
    return { ok: true, status: 200 };
  };

  await saveCharacterProfilePatch(
    {
      description: '全新人物设定描述',
      creatorNotes: '新版食用指南',
      systemPrompt: '新版角色专属系统指令',
      alternateGreetings: delGreeting.patch.alternateGreetings,
      world: '长安暗桩录',
    },
    { getContext: () => mockCtx, fetchImpl: mockFetch, doc: mockDoc },
  );

  assert.equal(mergeBodies.length, 1);
  // 校验磁盘模拟合并后的 V1 + V2 完全一致、备用开场白缩短无残尾无 null、原有 extensions 字段完好保留
  assert.equal(diskCard.description, '全新人物设定描述');
  assert.equal(diskCard.data.description, '全新人物设定描述');
  assert.equal(diskCard.creatorcomment, '新版食用指南');
  assert.equal(diskCard.data.creator_notes, '新版食用指南');
  assert.equal(diskCard.data.system_prompt, '新版角色专属系统指令');
  assert.deepEqual(diskCard.data.alternate_greetings, ['备用二', '备用四']);
  assert.ok(
    diskCard.data.alternate_greetings.every(item => typeof item === 'string'),
    '缩短后的 alternate_greetings 必须全为合法字符串，零 null 零残尾',
  );
  assert.equal(diskCard.data.extensions.world, '长安暗桩录');
  assert.deepEqual(diskCard.data.extensions.depth_prompt, {
    prompt: '保留原有的深度提示',
    depth: 4,
    role: 'system',
  });

  // 校验宿主内存与原生表单同步
  assert.equal(mockCtx.characters[0].description, '全新人物设定描述');
  assert.equal(mockCtx.characters[0].data.extensions.world, '长安暗桩录');
  assert.equal(domInputs.description_textarea.value, '全新人物设定描述');
  assert.equal(domInputs.character_world.value, '长安暗桩录');
  assert.equal(editedEvents, 1);

  // 验证群聊模式档案读取
  const groupCtx = {
    characterId: undefined,
    groupId: 'grp_99',
    characters: mockCtx.characters,
    groups: [
      {
        id: 'grp_99',
        name: '长安夜宴群',
        avatar_url: 'img/five.png',
        members: ['裴敬之.png'],
        disabled_members: [],
      },
    ],
  };
  const groupProfile = readActiveCharacterProfile(groupCtx, { doc: mockDoc });
  assert.equal(groupProfile.kind, 'group');
  assert.equal(groupProfile.entityKey, 'group:grp_99');
  assert.equal(groupProfile.members.length, 1);
  assert.equal(groupProfile.members[0].name, '裴敬之');
  assert.equal(groupProfile.members[0].primaryWorld, '长安暗桩录');
});

test('char-world-backend: 开场白新增/编辑与「开局第1楼一键无损换开场白」边界防护', async () => {
  let chatSavedCount = 0;
  const mesTextNode = { textContent: '初始主开场白', innerHTML: '初始主开场白' };
  const swipeCounterNode = { textContent: '1/3' };
  const mockDoc = {
    querySelector(sel) {
      if (sel === '#chat .mes[mesid="0"]') {
        return {
          querySelector(sub) {
            if (sub === '.mes_text') return mesTextNode;
            if (sub === '.swipes-counter') return swipeCounterNode;
            return null;
          },
        };
      }
      return null;
    },
  };

  const ctx = {
    characterId: 0,
    groupId: null,
    characters: [
      {
        avatar: 'shen.png',
        name: '沈清晏',
        first_mes: '初始主开场白',
        data: {
          first_mes: '初始主开场白',
          alternate_greetings: ['雨夜相逢开场白', '朝堂对峙开场白'],
        },
      },
    ],
    chat: [
      {
        name: '沈清晏',
        is_user: false,
        is_system: false,
        send_date: '2026-11-18T10:00:00Z',
        mes: '初始主开场白',
        extra: { display_text: '旧缓存文本' },
      },
    ],
    async saveChatConditional() {
      chatSavedCount += 1;
    },
  };

  const addInfo = buildAddAlternateGreetingPatch(ctx.characters[0], '第三条新备用');
  assert.equal(addInfo.newGreetingIndex, 3);
  assert.equal(addInfo.patch.alternateGreetings.length, 3);

  const editMain = buildGreetingEditPatch(ctx.characters[0], 0, '改写后的主开场白');
  assert.deepEqual(editMain, { firstMes: '改写后的主开场白' });

  // 开局第 1 楼允许直接替换开场白
  assert.equal(canReplaceOpeningGreetingInChat(ctx).allowed, true);
  const res = await applyGreetingToFirstChatFloor(2, { getContext: () => ctx, doc: mockDoc });
  assert.equal(res.ok, true);
  assert.equal(ctx.chat[0].mes, '朝堂对峙开场白');
  assert.equal(ctx.chat[0].swipe_id, 2);
  assert.deepEqual(ctx.chat[0].swipes, ['初始主开场白', '雨夜相逢开场白', '朝堂对峙开场白']);
  assert.equal('display_text' in ctx.chat[0].extra, false, '应自动清理旧 display_text 防止重绘残留旧字');
  assert.equal(mesTextNode.textContent, '朝堂对峙开场白');
  assert.equal(swipeCounterNode.textContent, '3/3');
  assert.equal(chatSavedCount, 1);

  // 一旦进入第 2 楼后续对话，严格拒绝替换第 1 楼
  ctx.chat.push({ name: '你', is_user: true, mes: '你好' });
  const checkAfterReply = canReplaceOpeningGreetingInChat(ctx);
  assert.equal(checkAfterReply.allowed, false);
  assert.equal(checkAfterReply.reason, 'beyond_first_floor');
  const blockedRes = await applyGreetingToFirstChatFloor(1, { getContext: () => ctx, doc: mockDoc });
  assert.equal(blockedRes.ok, false);
  assert.equal(ctx.chat[0].mes, '朝堂对峙开场白', '超过1楼时绝不篡改已有聊天记录');
});

test('char-world-backend: 导出 PNG/JSON 角色卡前强制先 flush 未落盘草稿，文件名安全清洗', async () => {
  assert.equal(sanitizeExportFileStem('  裴敬之:典藏版?.png '), '裴敬之_典藏版_');
  assert.equal(sanitizeExportFileStem('...', 'character'), 'character');

  const callOrder = [];
  const ctx = {
    characterId: 0,
    groupId: null,
    characters: [
      {
        avatar: 'pei_v2.png',
        name: '裴敬之/夜雪',
        description: '旧设定',
        data: { name: '裴敬之/夜雪', description: '旧设定', alternate_greetings: [] },
      },
    ],
    getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
    saveSettingsDebounced() {},
  };

  const mockFetch = async (url, init) => {
    const u = String(url);
    const body = JSON.parse(init.body);
    if (u.endsWith('api/characters/merge-attributes')) {
      callOrder.push(`merge:${body.description}`);
      return { ok: true, status: 200 };
    }
    if (u.endsWith('api/characters/export')) {
      callOrder.push(`export:${body.format}:${body.avatar_url}`);
      return {
        ok: true,
        status: 200,
        blob: async () => new Blob([`mock-${body.format}-binary`], { type: 'application/octet-stream' }),
      };
    }
    return { ok: false, status: 404 };
  };

  const charSaver = createCharacterProfileAutoSaver({
    debounceMs: 10000, // 超长防抖模拟尚未到期的草稿
    persistPatch: record =>
      saveCharacterProfilePatch(record.patch, {
        getContext: () => ctx,
        chid: record.chid,
        avatar: record.avatar,
        fetchImpl: mockFetch,
        doc: null,
      }),
  });

  charSaver.schedule({
    chid: 0,
    avatar: 'pei_v2.png',
    patch: { description: '刚改完还没到350ms的新设定' },
  });
  assert.equal(callOrder.length, 0, '防抖期内尚未请求后端');

  const downloads = [];
  const pngRes = await exportActiveCharacterCard('png', {
    getContext: () => ctx,
    flushPendingSave: () => charSaver.flush(),
    fetchImpl: mockFetch,
    doc: null,
    triggerDownload: (blob, fileName) => downloads.push({ fileName, size: blob.size }),
  });

  assert.equal(pngRes.ok, true);
  assert.equal(pngRes.fileName, '裴敬之_夜雪.png');
  assert.deepEqual(
    callOrder,
    ['merge:刚改完还没到350ms的新设定', 'export:png:pei_v2.png'],
    '导出前必须先完成草稿 merge-attributes 落盘，再调用 export 读取最新角色卡',
  );

  const jsonRes = await exportActiveCharacterCard('json', {
    getContext: () => ctx,
    flushPendingSave: () => charSaver.flush(),
    fetchImpl: mockFetch,
    doc: null,
    triggerDownload: (blob, fileName) => downloads.push({ fileName, size: blob.size }),
  });
  assert.equal(jsonRes.fileName, '裴敬之_夜雪.json');
  assert.equal(downloads.length, 2);
});

test('char-world-backend: 生效世界书四源聚合、未启用防假生效诊断、一键绑卡/全局开关与预设槽位修复', async () => {
  resetCachedHostWorldInfoModule();

  const worldSelectOptions = [
    { value: '', textContent: '--- 选择世界书 ---', selected: false },
    { value: '0', textContent: '主线世界观', selected: false },
    { value: '1', textContent: '门派附加志', selected: false },
    { value: '2', textContent: '当前支线书', selected: false },
    { value: '3', textContent: '通用常识库', selected: true },
    { value: '4', textContent: '吃灰未启用设定集', selected: false },
  ];
  let worldSelectChangeEvents = 0;
  const mockWorldSelect = {
    options: worldSelectOptions,
    appendChild(opt) {
      worldSelectOptions.push(opt);
    },
    dispatchEvent(evt) {
      if (evt.type === 'change') worldSelectChangeEvents += 1;
    },
  };
  const mockDoc = {
    getElementById: id => (id === 'world_info' ? mockWorldSelect : null),
    createElement: () => ({ value: '', textContent: '', selected: false }),
  };

  const mockWiMod = {
    world_names: ['主线世界观', '门派附加志', '当前支线书', '通用常识库', '吃灰未启用设定集'],
    selected_world_info: ['通用常识库'],
    world_info: {
      charLore: [{ name: '裴敬之', extraBooks: ['门派附加志'] }],
    },
  };
  await primeHostWorldInfoModule({ worldInfoModule: mockWiMod });

  const mockOai = {
    preset_settings_openai: '测试预设',
    prompts: [
      { identifier: 'main', name: 'Main', role: 'system', system_prompt: true, content: 'sys' },
      { identifier: 'worldInfoBefore', name: 'WI Before', marker: true },
      { identifier: 'worldInfoAfter', name: 'WI After', marker: true },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'worldInfoBefore', enabled: false },
          { identifier: 'worldInfoAfter', enabled: false },
        ],
      },
    ],
  };

  const ctx = {
    mainApi: 'openai',
    characterId: 0,
    groupId: null,
    characters: [
      {
        avatar: '裴敬之.png',
        name: '裴敬之',
        data: { extensions: { world: '主线世界观' } },
      },
    ],
    chatMetadata: { world_info: '当前支线书' },
    chatCompletionSettings: mockOai,
    saveSettingsDebounced() {},
  };

  // 1. 四源聚合与默认选中书目验证
  const state = resolveWorldInfoActivationState({ getContext: () => ctx, doc: mockDoc });
  assert.equal(state.defaultBookName, '主线世界观', '有角色主书时打开世界书必须默认选中角色主书');
  assert.deepEqual(state.activeBookNames, ['主线世界观', '门派附加志', '当前支线书', '通用常识库']);
  assert.equal(state.activeBooks[0].badgeLabel, '角色主书');
  assert.equal(state.activeBooks[1].badgeLabel, '角色附加书');
  assert.equal(state.activeBooks[2].badgeLabel, '当前聊天书');
  assert.equal(state.activeBooks[3].badgeLabel, '全局开启');

  // 2. 查看「吃灰未启用设定集」时必须立刻产出防假生效强预警
  const inactiveDiag = inspectWorldBookActivation('吃灰未启用设定集', state);
  assert.equal(inactiveDiag.isActive, false);
  assert.equal(inactiveDiag.needsActivationWarning, true);
  assert.equal(inactiveDiag.warningText, '该世界书当前未启用，修改内容不会发给 AI！');
  assert.equal(inactiveDiag.canBindToChar, true);
  assert.equal(inactiveDiag.canEnableGlobal, true);

  // 3. 点「开启为全局世界书」-> 同步原生 #world_info option.selected + change 事件 + selected_world_info！
  setGlobalWorldBookEnabled('吃灰未启用设定集', true, { getContext: () => ctx, doc: mockDoc });
  assert.equal(worldSelectOptions[5].selected, true);
  assert.equal(worldSelectChangeEvents, 1);
  assert.ok(mockWiMod.selected_world_info.includes('吃灰未启用设定集'));

  const stateAfterGlobal = resolveWorldInfoActivationState({ getContext: () => ctx, doc: mockDoc });
  assert.equal(
    inspectWorldBookActivation('吃灰未启用设定集', stateAfterGlobal).needsActivationWarning,
    false,
    '开启全局后防假生效警告应立即消除',
  );

  // 4. 一键新建专属世界书并绑为角色主书
  const mockSaveFetch = async () => ({ ok: true, status: 200, json: async () => ({}) });
  let savedBooks = {};
  mockWiMod.saveWorldInfo = async (name, data) => {
    savedBooks[name] = structuredClone(data);
  };
  const createdBook = await createHostWorldBook('裴敬之设定集', {
    bindToCurrentChar: true,
    createStarterEntry: true,
    getContext: () => ctx,
    fetchImpl: mockSaveFetch,
    doc: mockDoc,
  });
  assert.equal(createdBook.ok, true);
  assert.equal(createdBook.bookName, '裴敬之设定集');
  assert.equal(ctx.characters[0].data.extensions.world, '裴敬之设定集');
  assert.ok(savedBooks['裴敬之设定集']);
  assert.equal(resolveUniqueWorldBookName('裴敬之设定集', mockWiMod.world_names), '裴敬之设定集 (2)');

  // 5. 预设世界书槽位双双关闭自检与一键修复
  const slotBefore = inspectPresetWorldInfoSlots({ getContext: () => ctx });
  assert.equal(slotBefore.bothDisabled, true);
  assert.match(slotBefore.warningText, /关闭了「世界书」占位槽/);

  const fixRes = await enablePresetWorldInfoSlots({
    getContext: () => ctx,
    fetchImpl: mockSaveFetch,
    doc: null,
  });
  assert.equal(fixRes.ok, true);
  assert.deepEqual(fixRes.toggledIds, ['worldInfoBefore', 'worldInfoAfter']);
  assert.equal(inspectPresetWorldInfoSlots({ getContext: () => ctx }).bothDisabled, false);

  resetCachedHostWorldInfoModule();
});

test('char-world-backend: 人话蓝绿灯切换、绿灯空词预警、中英文逗号关键词解析及 300ms 防串书自动落盘', async () => {
  // 1. 中英文全角半角逗号 + 换行 + 正则键保护解析
  assert.deepEqual(parseWorldInfoKeywords(' 青云宗，藏剑阁, 禁地\n掌门 ，青云宗 '), [
    '青云宗',
    '藏剑阁',
    '禁地',
    '掌门',
  ]);
  assert.deepEqual(parseWorldInfoKeywords('/剑意|剑心,无痕/i，昆仑'), [
    '/剑意|剑心,无痕/i',
    '昆仑',
  ]);
  assert.equal(formatWorldInfoKeywords(['青云宗', '藏剑阁']), '青云宗, 藏剑阁');

  // 2. 蓝绿灯状态、绿灯空词智能预警与条目增删改搜
  const bookA = {
    entries: {
      0: {
        uid: 0,
        comment: '世界底层法则',
        constant: true,
        disable: false,
        key: [],
        position: 0,
        order: 80,
        content: '灵气复苏纪元。',
      },
      1: {
        uid: 1,
        comment: '空词绿灯陷阱条目',
        constant: false,
        disable: false,
        key: ['   '],
        position: 1,
        order: 100,
        content: '这段因为没写触发词原本永远不会生效！',
      },
    },
  };

  let stats = readWorldInfoEntries(bookA);
  assert.equal(stats.totalCount, 2);
  assert.equal(stats.constantCount, 1);
  assert.equal(stats.keywordCount, 1);
  assert.equal(stats.emptyKeyWarnCount, 1);
  assert.equal(stats.entries[0].triggerLabel, '一直生效');
  assert.equal(stats.entries[0].hasEmptyKeywordWarning, false, '蓝灯一直生效无需触发词不报警');
  assert.equal(stats.entries[1].triggerLabel, '提到词触发');
  assert.equal(stats.entries[1].hasEmptyKeywordWarning, true, '开启态绿灯且关键词为空必须触发空词预警');

  // 填入中文逗号关键词后，绿灯空词预警立即自动解除
  updateWorldInfoBookEntry(bookA, 1, {
    key: '锁妖塔，玄铁重剑',
    position: 4,
    depth: 2,
    role: 1,
  });
  stats = readWorldInfoEntries(bookA);
  assert.equal(stats.entries[1].hasEmptyKeywordWarning, false);
  assert.deepEqual(stats.entries[1].keys, ['锁妖塔', '玄铁重剑']);
  assert.equal(stats.entries[1].positionShortLabel, '@D2 USER');
  assert.equal(WI_POSITION_OPTIONS.length >= 7, true);
  assert.equal(WI_DEPTH_ROLE_OPTIONS.length, 3);

  // 蓝绿灯胶囊一键来回切换 + 总开关停用 + 新增/搜索/删除
  assert.equal(cycleWorldInfoEntryTriggerMode(bookA, 0), 'keyword');
  assert.equal(readWorldInfoEntries(bookA).entries[0].hasEmptyKeywordWarning, true);
  assert.equal(setWorldInfoEntryTriggerMode(bookA, 0, 'constant'), 'constant');
  assert.equal(toggleWorldInfoEntryEnabled(bookA, 0), false);

  const newEntry = createWorldInfoBookEntry(bookA, {
    comment: '太医院档案',
    key: '太医院, 脉案',
    constant: false,
    content: '宫廷秘药记录',
  });
  assert.equal(newEntry.uid, 2);
  assert.equal(newEntry.constant, false);

  const allNow = readWorldInfoEntries(bookA).entries;
  assert.equal(filterWorldInfoEntries(allNow, { filterMode: 'disabled' }).length, 1);
  assert.equal(filterWorldInfoEntries(allNow, { query: '脉案' }).length, 1);
  assert.equal(deleteWorldInfoBookEntry(bookA, 2).ok, true);
  assert.equal(readWorldInfoEntries(bookA).totalCount, 2);

  // 3. 验证 loadHostWorldBook / saveHostWorldBook 与 300ms 防串书自动落盘队列
  const savedDisk = {
    书目甲: structuredClone(bookA),
    书目乙: {
      entries: {
        0: { uid: 0, comment: '乙书原条目', constant: true, disable: false, key: [], content: '乙初始' },
      },
    },
  };
  const immediateFlags = [];
  const mockWiMod = {
    async loadWorldInfo(name) {
      return savedDisk[name] ? structuredClone(savedDisk[name]) : null;
    },
    async saveWorldInfo(name, data, immediately) {
      immediateFlags.push({ name, immediately });
      savedDisk[name] = structuredClone(data);
    },
  };

  const loadedA = await loadHostWorldBook('书目甲', { worldInfoModule: mockWiMod });
  const loadedB = await loadHostWorldBook('书目乙', { worldInfoModule: mockWiMod });

  const saver = createWorldBookAutoSaver({
    debounceMs: 5000, // 模拟 300ms 尚未到期的挂起窗口
    persistBook: (bookName, snapshot) =>
      saveHostWorldBook(bookName, snapshot, { worldInfoModule: mockWiMod }),
  });

  // 先改「书目甲」挂进防抖队列，随即立刻切到「书目乙」修改
  updateWorldInfoBookEntry(loadedA, 0, { content: '甲书修改后正文' });
  saver.schedule('书目甲', loadedA);
  assert.equal(saver.getPendingBookName(), '书目甲');

  updateWorldInfoBookEntry(loadedB, 0, { content: '乙书修改后正文' });
  saver.schedule('书目乙', loadedB);
  assert.equal(saver.getPendingBookName(), '书目乙');

  await saver.flush();

  assert.equal(savedDisk.书目甲.entries[0].content, '甲书修改后正文', '切书时书目甲改动必须独立落盘不丢失');
  assert.equal(savedDisk.书目乙.entries[0].content, '乙书修改后正文', '书目乙改动必须精准写入书目乙绝不串书');
  assert.deepEqual(immediateFlags, [
    { name: '书目甲', immediately: true },
    { name: '书目乙', immediately: true },
  ]);
});

test('char-world-backend: 开局第1楼换开场白精准解析 {{user}}/{{char}} 宏、保护显示级美化正则并支持已展开宏序号反查', async () => {
  resetCachedHostWorldInfoModule();

  assert.equal(
    substituteOpeningGreetingMacros('你好，{{user}}！我是{{char}}。', {
      ctx: { name1: '清砚' },
      charName: '沈清晏',
    }),
    '你好，清砚！我是沈清晏。',
  );

  // 场景 A：对齐酒馆真实 script.js (getFirstMessage 持久化级 AI_OUTPUT 正则 + updateMessageBlock/messageFormatting 渲染级美化正则)
  const mesTextNodeA = { textContent: '', innerHTML: '' };
  const swipeCounterNodeA = { textContent: '1/2' };
  let swipeRefreshCount = 0;
  const mockDocA = {
    querySelector(sel) {
      if (sel === '#chat .mes[mesid="0"]') {
        return {
          querySelector(sub) {
            if (sub === '.mes_text') return mesTextNodeA;
            if (sub === '.swipes-counter') return swipeCounterNodeA;
            return null;
          },
        };
      }
      return null;
    },
  };

  // 模拟 regex/engine.js：不带 isMarkdown 时仅执行持久化替换；带 isMarkdown:true 时执行 HTML 美化卡片包裹
  const mockRegexEngine = {
    regex_placement: { AI_OUTPUT: 2 },
    getRegexedString(str, placement, options = {}) {
      if (placement !== 2) return str;
      if (options?.isMarkdown) {
        return `<div class="pretty-card">${str}</div>`;
      }
      return str.replace(/\[RAW_TAG\]/g, '[CLEAN_TAG]');
    },
  };

  const ctxA = {
    name1: '清砚',
    name2: '沈清晏',
    characterId: 0,
    groupId: null,
    characters: [
      {
        avatar: 'shen.png',
        name: '沈清晏',
        first_mes: '初见，{{user}}。',
        data: {
          first_mes: '初见，{{user}}。',
          alternate_greetings: ['[RAW_TAG] 久违了，{{user}}，{{char}}在此候你多时。'],
        },
      },
    ],
    chat: [
      {
        name: '沈清晏',
        is_user: false,
        is_system: false,
        mes: '初见，清砚。', // 酒馆首帧渲染后已将 {{user}} 替换为「清砚」
        swipes: ['初见，清砚。', '[CLEAN_TAG] 久违了，{{user}}，{{char}}在此候你多时。'],
        swipe_id: 0,
        extra: {},
      },
    ],
    substituteParams(text, _name1Override, chName) {
      return String(text)
        .replace(/\{\{user\}\}/gi, '清砚')
        .replace(/\{\{char\}\}/gi, chName || '沈清晏');
    },
    updateMessageBlock(mesId, message) {
      // 模拟酒馆 script.js:2033 updateMessageBlock -> messageFormatting(..., 0)
      const before = message.mes;
      const expanded = ctxA.substituteParams(before, undefined, message.name);
      if (message.mes === before) {
        message.mes = expanded;
      }
      mesTextNodeA.innerHTML = mockRegexEngine.getRegexedString(expanded, 2, { isMarkdown: true });
    },
    swipe: {
      refresh() {
        swipeRefreshCount += 1;
      },
    },
    async saveChatConditional() {},
  };

  // 即使 chat[0].mes 中的 {{user}} 已被酒馆替换为「清砚」，readActiveCharacterProfile 仍必须精准识别第 0 条生效中！
  const initialProfile = readActiveCharacterProfile(ctxA, { doc: mockDocA });
  assert.equal(initialProfile.activeFirstFloorIndex, 0, '应穿透 {{user}} 宏替换准确识别当前第1楼对应的主开场白');

  const resA = await applyGreetingToFirstChatFloor(1, {
    getContext: () => ctxA,
    regexModule: mockRegexEngine,
    doc: mockDocA,
  });
  assert.equal(resA.ok, true);
  assert.equal(
    ctxA.chat[0].mes,
    '[CLEAN_TAG] 久违了，清砚，沈清晏在此候你多时。',
    'chat[0].mes 必须完成持久化正则与 {{user}}/{{char}} 宏解析，且绝不混入 HTML 美化包裹',
  );
  assert.equal(
    mesTextNodeA.innerHTML,
    '<div class="pretty-card">[CLEAN_TAG] 久违了，清砚，沈清晏在此候你多时。</div>',
    'DOM .mes_text 必须保留显示级正则美化脚本效果',
  );
  assert.equal(swipeRefreshCount, 1);

  const afterProfile = readActiveCharacterProfile(ctxA, { doc: mockDocA });
  assert.equal(afterProfile.activeFirstFloorIndex, 1, '切换至 #2 备用开场白后应准确亮起 #2 生效标记');

  // 场景 B：最小回退环境（无 updateMessageBlock / 无 messageFormatting）也不得裸露 {{user}} / {{char}}
  const mesTextNodeB = { textContent: '' };
  const mockDocB = {
    querySelector: sel =>
      sel === '#chat .mes[mesid="0"]'
        ? { querySelector: sub => (sub === '.mes_text' ? mesTextNodeB : null) }
        : null,
  };
  const ctxB = {
    name1: '阿砚',
    name2: '裴敬之',
    characterId: 0,
    groupId: null,
    characters: [
      {
        avatar: 'pei.png',
        name: '裴敬之',
        first_mes: '你好 {{user}}，我是 {{char}}',
        data: { first_mes: '你好 {{user}}，我是 {{char}}', alternate_greetings: [] },
      },
    ],
    chat: [{ name: '裴敬之', is_user: false, is_system: false, mes: '旧文本', extra: {} }],
    async saveChatConditional() {},
  };
  const resB = await applyGreetingToFirstChatFloor(0, { getContext: () => ctxB, doc: mockDocB });
  assert.equal(resB.ok, true);
  assert.equal(ctxB.chat[0].mes, '你好 阿砚，我是 裴敬之');
  assert.equal(mesTextNodeB.textContent, '你好 阿砚，我是 裴敬之');
});

test('char-world-backend: 新建世界书与 world_names / #world_info / #world_editor_select 内存下标对账，零刷新当场生效', async () => {
  resetCachedHostWorldInfoModule();

  const worldSelectOpts = [
    { value: '', textContent: '--- Pick ---', selected: false },
    { value: '0', textContent: '基础世界书', selected: false },
  ];
  const editorSelectOpts = [
    { value: '', textContent: '--- Edit ---', selected: false },
    { value: '0', textContent: '基础世界书', selected: false },
  ];

  const mockWiMod = {
    world_names: ['基础世界书'],
    selected_world_info: [],
    savedBooks: {},
    async saveWorldInfo(name, data) {
      this.savedBooks[name] = structuredClone(data);
    },
    async createNewWorldInfo(rawName) {
      // 模拟酒馆后端 getSanitizedFilename 清洗掉尾部空格/点号后写入磁盘，并通过 updateWorldInfoList 更新 world_names
      const sanitized = String(rawName).replace(/[.\s]+$/, '');
      this.savedBooks[sanitized] = { entries: {} };
      this.world_names.push(sanitized);
      worldSelectOpts.push({
        value: String(this.world_names.length - 1),
        textContent: sanitized,
        selected: false,
      });
      editorSelectOpts.push({
        value: String(this.world_names.length - 1),
        textContent: sanitized,
        selected: true,
      });
      return true;
    },
  };

  // 模拟酒馆 world-info.js:5824 onWorldInfoChange('__notSlashCommand__')：严格按 option.value 数字下标查当前模块 world_names[idx]！
  let activeHostWiMod = mockWiMod;
  const mockWorldSelect = {
    options: worldSelectOpts,
    appendChild(opt) {
      worldSelectOpts.push(opt);
    },
    dispatchEvent(evt) {
      if (evt.type === 'change') {
        const picked = [];
        for (const opt of worldSelectOpts) {
          if (opt.value !== '' && opt.selected) {
            const idx = Number(opt.value);
            const hitName = activeHostWiMod.world_names[idx];
            assert.ok(hitName, `onWorldInfoChange 按下标 ${idx} 查 world_names 绝不能为 undefined`);
            picked.push(hitName);
          }
        }
        activeHostWiMod.selected_world_info = picked;
      }
    },
  };
  const mockEditorSelect = {
    options: editorSelectOpts,
    appendChild(opt) {
      editorSelectOpts.push(opt);
    },
  };
  const mockDoc = {
    getElementById(id) {
      if (id === 'world_info') return mockWorldSelect;
      if (id === 'world_editor_select') return mockEditorSelect;
      return null;
    },
    createElement: () => ({ value: '', textContent: '', selected: false }),
  };

  let reloadedEditorBook = '';
  const ctx = {
    characterId: 0,
    groupId: null,
    characters: [{ avatar: 'lin.png', name: '林疏影', data: { extensions: { world: '' } } }],
    getWorldInfoNames: () => [...mockWiMod.world_names],
    async reloadWorldInfoEditor(bookName) {
      reloadedEditorBook = bookName;
    },
    getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
    saveSettingsDebounced() {},
  };

  // 1. 走官方 createNewWorldInfo + enableGlobal 立即激活，验证 world_names 与 #world_info 下标严格对齐
  const created1 = await createHostWorldBook('九州风物志', {
    enableGlobal: true,
    createStarterEntry: true,
    getContext: () => ctx,
    worldInfoModule: mockWiMod,
    doc: mockDoc,
  });
  assert.equal(created1.ok, true);
  assert.equal(created1.bookName, '九州风物志');
  assert.ok(mockWiMod.world_names.includes('九州风物志'), '新世界书必须立即注册进 world_names');
  assert.ok(
    mockWiMod.selected_world_info.includes('九州风物志'),
    '触发 #world_info change 后必须通过下标反查成功进入 selected_world_info',
  );
  assert.equal(reloadedEditorBook, '九州风物志', '附带初始条目时应通知原生编辑器重载最新条目');
  assert.equal(
    Object.keys(mockWiMod.savedBooks['九州风物志'].entries).length,
    1,
    '新建书目应包含初始条目',
  );

  // 2. 走离线/回退路径（无 createNewWorldInfo，仅 ctx.saveWorldInfo + DOM 兜底注入），验证 #world_info 与 #world_editor_select 双下拉同步
  const fallbackWiMod = {
    world_names: ['基础世界书', '九州风物志'],
    selected_world_info: ['九州风物志'],
  };
  activeHostWiMod = fallbackWiMod;
  const created2 = await createHostWorldBook('角色专属秘卷', {
    bindToCurrentChar: true,
    enableGlobal: true,
    getContext: () => ({
      ...ctx,
      saveWorldInfo: async (n, d) => {
        mockWiMod.savedBooks[n] = d;
      },
    }),
    worldInfoModule: fallbackWiMod,
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({}) }),
    doc: mockDoc,
  });
  assert.equal(created2.bookName, '角色专属秘卷');
  assert.ok(fallbackWiMod.world_names.includes('角色专属秘卷'));
  assert.equal(ctx.characters[0].data.extensions.world, '角色专属秘卷');
  assert.ok(
    editorSelectOpts.some(o => o.textContent === '角色专属秘卷' && o.value === '2'),
    '#world_editor_select 也必须同步注入精确索引 option',
  );

  const actState = resolveWorldInfoActivationState({
    getContext: () => ctx,
    worldInfoModule: fallbackWiMod,
    doc: mockDoc,
  });
  assert.ok(actState.activeBookNames.includes('九州风物志'));
  assert.ok(actState.activeBookNames.includes('角色专属秘卷'));

  resetCachedHostWorldInfoModule();
});

function createMiniDomHarness() {
  const idMap = new Map();

  class MiniElement {
    constructor(tagName, ownerDoc) {
      this.tagName = String(tagName || 'DIV').toUpperCase();
      this.ownerDocument = ownerDoc;
      this.children = [];
      this.parentNode = null;
      this._id = '';
      this.className = '';
      this.textContent = '';
      this._innerHTML = '';
      this.hidden = false;
      this.disabled = false;
      this.checked = false;
      this.selected = false;
      this.value = '';
      this.type = '';
      this.title = '';
      this.placeholder = '';
      this.dataset = {};
      this.attributes = new Map();
      this.listeners = new Map();
      const self = this;
      this.style = {
        _props: new Map(),
        _prio: new Map(),
        setProperty(k, v, prio) {
          this._props.set(k, String(v));
          if (prio) this._prio.set(k, String(prio));
          else this._prio.delete(k);
        },
        removeProperty(k) {
          this._props.delete(k);
          this._prio.delete(k);
        },
        getPropertyValue(k) {
          return this._props.get(k) || '';
        },
        getPropertyPriority(k) {
          return this._prio.get(k) || '';
        },
      };
      this.classList = {
        _set() {
          return new Set(String(self.className || '').split(/\s+/).filter(Boolean));
        },
        add(...tokens) {
          const s = this._set();
          for (const t of tokens) if (t) s.add(t);
          self.className = [...s].join(' ');
        },
        remove(...tokens) {
          const s = this._set();
          for (const t of tokens) s.delete(t);
          self.className = [...s].join(' ');
        },
        toggle(token, force) {
          const s = this._set();
          const next = force === undefined ? !s.has(token) : Boolean(force);
          if (next) s.add(token);
          else s.delete(token);
          self.className = [...s].join(' ');
          return next;
        },
        contains(token) {
          return this._set().has(token);
        },
      };
    }

    get id() {
      return this._id;
    }

    set id(val) {
      if (this._id && idMap.get(this._id) === this) {
        idMap.delete(this._id);
      }
      this._id = String(val || '');
      if (this._id) {
        idMap.set(this._id, this);
      }
    }

    get innerHTML() {
      return this._innerHTML;
    }

    set innerHTML(val) {
      this._innerHTML = String(val || '');
    }

    get childNodes() {
      return this.children;
    }

    get firstChild() {
      return this.children[0] || null;
    }

    get firstElementChild() {
      return this.children[0] || null;
    }

    get lastElementChild() {
      return this.children[this.children.length - 1] || null;
    }

    get parentElement() {
      return this.parentNode;
    }

    get isConnected() {
      let cur = this;
      while (cur) {
        if (
          cur === this.ownerDocument.body ||
          cur === this.ownerDocument.head ||
          cur === this.ownerDocument.documentElement
        ) {
          return true;
        }
        cur = cur.parentNode;
      }
      return false;
    }

    get options() {
      if (this.tagName !== 'SELECT') return undefined;
      return this.children.filter(c => c.tagName === 'OPTION');
    }

    get selectedOptions() {
      if (this.tagName !== 'SELECT') return undefined;
      return this.options.filter(o => o.selected || o.value === this.value);
    }

    setAttribute(k, v) {
      const str = String(v);
      this.attributes.set(k, str);
      if (k === 'id') this.id = str;
      if (k === 'class') this.className = str;
    }

    getAttribute(k) {
      if (k === 'id') return this._id || null;
      if (k === 'src') return this.src || this.attributes.get('src') || null;
      return this.attributes.has(k) ? this.attributes.get(k) : null;
    }

    removeAttribute(k) {
      this.attributes.delete(k);
    }

    hasAttribute(k) {
      if (k === 'id') return Boolean(this._id);
      return this.attributes.has(k);
    }

    appendChild(child) {
      if (!child) return child;
      if (child.parentNode) {
        child.remove();
      }
      child.parentNode = this;
      this.children.push(child);
      if (child._id) idMap.set(child._id, child);
      if (this.tagName === 'SELECT' && child.tagName === 'OPTION' && (child.selected || !this.value)) {
        if (child.selected) this.value = child.value;
      }
      return child;
    }

    append(...nodes) {
      for (const n of nodes) {
        if (n == null) continue;
        if (typeof n === 'string') {
          const span = new MiniElement('SPAN', this.ownerDocument);
          span.textContent = n;
          this.appendChild(span);
        } else {
          this.appendChild(n);
        }
      }
    }

    prepend(...nodes) {
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const n = nodes[i];
        if (!n) continue;
        if (n.parentNode) n.remove();
        n.parentNode = this;
        this.children.unshift(n);
        if (n._id) idMap.set(n._id, n);
      }
    }

    insertBefore(newNode, refNode) {
      if (!newNode) return newNode;
      if (newNode.parentNode) newNode.remove();
      newNode.parentNode = this;
      const idx = this.children.indexOf(refNode);
      if (idx === -1) this.children.push(newNode);
      else this.children.splice(idx, 0, newNode);
      if (newNode._id) idMap.set(newNode._id, newNode);
      return newNode;
    }

    replaceChildren(...nodes) {
      for (const c of this.children) {
        c.parentNode = null;
      }
      this.children = [];
      this.append(...nodes);
    }

    remove() {
      if (this._id && idMap.get(this._id) === this) {
        idMap.delete(this._id);
      }
      if (this.parentNode) {
        const idx = this.parentNode.children.indexOf(this);
        if (idx >= 0) this.parentNode.children.splice(idx, 1);
        this.parentNode = null;
      }
    }

    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }

    matchesSimple(sel) {
      const s = sel.trim();
      if (!s) return false;
      if (s.startsWith('#')) return this._id === s.slice(1);
      if (s.startsWith('.')) {
        const classes = s.slice(1).split('.');
        return classes.every(c => this.classList.contains(c));
      }
      if (s.startsWith('[') && s.endsWith(']')) {
        const inner = s.slice(1, -1);
        const eq = inner.indexOf('=');
        if (eq < 0) return this.attributes.has(inner);
        const attrName = inner.slice(0, eq).trim();
        const attrVal = inner.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
        return this.attributes.get(attrName) === attrVal;
      }
      return this.tagName === s.toUpperCase();
    }

    closest(selectorList) {
      const parts = String(selectorList || '')
        .split(',')
        .map(x => x.trim())
        .filter(Boolean);
      let cur = this;
      while (cur) {
        if (parts.some(p => cur.matchesSimple?.(p))) return cur;
        cur = cur.parentNode;
      }
      return null;
    }

    findAll(predicate, out = []) {
      for (const c of this.children) {
        if (predicate(c)) out.push(c);
        c.findAll(predicate, out);
      }
      return out;
    }

    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }

    querySelectorAll(sel) {
      const s = String(sel || '').trim();
      if (s === ':scope > .drawer') {
        return this.children.filter(c => c.classList.contains('drawer'));
      }
      if (s === ':scope > .drawer-content') {
        return this.children.filter(c => c.classList.contains('drawer-content'));
      }
      if (s === ':scope > .drawer-content.openDrawer') {
        return this.children.filter(
          c => c.classList.contains('drawer-content') && c.classList.contains('openDrawer'),
        );
      }
      if (s === ':scope > .drawer-toggle') {
        return this.children.filter(c => c.classList.contains('drawer-toggle'));
      }
      if (s === ':scope > .drawer > .drawer-content') {
        const res = [];
        for (const d of this.children.filter(c => c.classList.contains('drawer'))) {
          for (const dc of d.children.filter(c => c.classList.contains('drawer-content'))) {
            res.push(dc);
          }
        }
        return res;
      }
      if (s === '#top-settings-holder > .drawer') {
        const holder = idMap.get('top-settings-holder');
        return holder ? holder.children.filter(c => c.classList.contains('drawer')) : [];
      }
      return this.findAll(node => node.matchesSimple(s));
    }

    addEventListener(type, fn, opts = false) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      const capture = typeof opts === 'boolean' ? opts : Boolean(opts?.capture);
      this.listeners.get(type).push({ fn, capture });
    }

    removeEventListener(type, fn, opts = false) {
      const arr = this.listeners.get(type);
      if (!arr) return;
      const capture = typeof opts === 'boolean' ? opts : Boolean(opts?.capture);
      const idx = arr.findIndex(item => item.fn === fn && item.capture === capture);
      if (idx >= 0) arr.splice(idx, 1);
    }

    dispatchEvent(evt) {
      const e = evt || { type: 'unknown' };
      if (!e.target) {
        try {
          Object.defineProperty(e, 'target', { value: this, configurable: true });
        } catch {
          // ignore
        }
      }
      let stopped = false;
      let immediateStopped = false;
      const origStop = e.stopPropagation;
      const origImmediate = e.stopImmediatePropagation;
      e.preventDefault ||= () => {};
      e.stopPropagation = () => {
        stopped = true;
        origStop?.call(e);
      };
      e.stopImmediatePropagation = () => {
        stopped = true;
        immediateStopped = true;
        origImmediate?.call(e);
      };

      const ancestors = [];
      let p = this.parentNode;
      while (p && typeof p.listeners?.get === 'function') {
        ancestors.unshift(p);
        p = p.parentNode;
      }

      // 1. Capture phase (root -> parent)
      for (const anc of ancestors) {
        if (stopped) break;
        const list = [...(anc.listeners.get(e.type) || [])].filter(item => item.capture);
        for (const item of list) {
          item.fn(e);
          if (immediateStopped) break;
        }
      }

      // 2. Target phase
      if (!stopped) {
        const targetList = [...(this.listeners.get(e.type) || [])];
        for (const item of targetList) {
          item.fn(e);
          if (immediateStopped) break;
        }
      }

      // 3. Bubble phase (parent -> root, only for standard bubbling UI events)
      if (!stopped && (e.bubbles || e.type === 'click')) {
        for (let i = ancestors.length - 1; i >= 0; i -= 1) {
          if (stopped) break;
          const anc = ancestors[i];
          const list = [...(anc.listeners.get(e.type) || [])].filter(item => !item.capture);
          for (const item of list) {
            item.fn(e);
            if (immediateStopped) break;
          }
        }
      }

      return true;
    }

    click() {
      this.dispatchEvent({ type: 'click', target: this });
    }

    focus() {
      this.ownerDocument.activeElement = this;
    }

    getBoundingClientRect() {
      return { left: 120, top: 0, width: 760, height: 640 };
    }
  }

  const doc = {
    baseURI: '',
    activeElement: null,
    body: null,
    listeners: new Map(),
    createElement(tag) {
      return new MiniElement(tag, doc);
    },
    createElementNS(_ns, tag) {
      return new MiniElement(tag, doc);
    },
    getElementById(id) {
      return idMap.get(id) || null;
    },
    querySelector(sel) {
      return doc.body.querySelector(sel);
    },
    querySelectorAll(sel) {
      return doc.body.querySelectorAll(sel);
    },
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = this.listeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    dispatchEvent(evt) {
      const arr = [...(this.listeners.get(evt?.type) || [])];
      for (const fn of arr) fn(evt);
    },
  };
  doc.documentElement = new MiniElement('HTML', doc);
  doc.head = new MiniElement('HEAD', doc);
  doc.body = new MiniElement('BODY', doc);
  doc.documentElement.append(doc.head, doc.body);

  const topHolder = doc.createElement('div');
  topHolder.id = 'top-settings-holder';
  const sheld = doc.createElement('div');
  sheld.id = 'sheld';
  const presetSelect = doc.createElement('select');
  presetSelect.id = 'settings_preset_openai';
  const opt1 = doc.createElement('option');
  opt1.value = '0';
  opt1.textContent = '破限主力预设';
  opt1.selected = true;
  const opt2 = doc.createElement('option');
  opt2.value = '1';
  opt2.textContent = '古风慢热预设';
  presetSelect.append(opt1, opt2);
  presetSelect.value = '0';

  const extMenu = doc.createElement('div');
  extMenu.id = 'extensionsMenu';
  const extSettings = doc.createElement('div');
  extSettings.id = 'extensions_settings2';

  doc.body.append(topHolder, sheld, presetSelect, extMenu, extSettings);
  return { doc, MiniElement };
}

test('dock focus & cross-module integration: 四大 Dock 防吞焦点、lastDockDismissedAt、内联改名同频顶栏与切卡安全 flush', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;

  const { doc } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = { innerWidth: 1280, innerHeight: 820 };

  const mergeRequests = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('api/secrets/read')) {
      return { ok: true, status: 200, json: async () => ({}) };
    }
    if (u.includes('api/characters/merge-attributes')) {
      mergeRequests.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({}) };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };

  try {
    const extSettings = {};
    const ctx = {
      extensionSettings: extSettings,
      mainApi: 'openai',
      characterId: 0,
      groupId: null,
      chatId: 'chat_shen_1',
      name1: '清砚',
      name2: '沈清晏',
      characters: [
        {
          avatar: 'shen.png',
          name: '沈清晏',
          description: '镇抚司指挥使。',
          first_mes: '你好，{{user}}。',
          data: {
            name: '沈清晏',
            description: '镇抚司指挥使。',
            first_mes: '你好，{{user}}。',
            alternate_greetings: [],
            extensions: { world: '锦衣夜行录' },
          },
        },
        {
          avatar: 'lin.png',
          name: '林疏影',
          description: '江南琴师。',
          first_mes: '公子请坐。',
          data: {
            name: '林疏影',
            description: '江南琴师。',
            first_mes: '公子请坐。',
            alternate_greetings: [],
            extensions: { world: '江南烟雨志' },
          },
        },
      ],
      chat: [{ name: '沈清晏', is_user: false, is_system: false, mes: '你好，清砚。' }],
      chatCompletionSettings: {
        chat_completion_source: 'custom',
        custom_url: 'https://api.example.com/v1',
        custom_model: 'claude-sonnet-4-6',
        preset_settings_openai: '破限主力预设',
        openai_max_context: 65536,
        openai_max_tokens: 4096,
        temp_openai: 1.0,
        prompts: [
          { identifier: 'main', name: '主提示词', role: 'system', system_prompt: true, content: '写实文风' },
        ],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
      },
      getPresetManager: () => ({
        getSelectedPresetName: () => ctx.chatCompletionSettings.preset_settings_openai,
        getPresetList: () => ({
          preset_names: ['破限主力预设', '古风慢热预设'],
          presets: [{}, {}],
        }),
      }),
      loadWorldInfo: async name => ({
        entries: {
          0: { uid: 0, comment: `${name}核心规则`, constant: true, disable: false, key: [], content: '初始内容' },
        },
      }),
      saveWorldInfo: async () => {},
      getWorldInfoNames: () => ['锦衣夜行录', '江南烟雨志'],
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({ topbarMode: 'rp' }, { silent: true });
    const moduleBridge = createModuleBridge({ root: globalThis, getContext: () => ctx, store });

    let lastDockDismissedAt = 0;
    let topbar = null;
    let apiDock = null;
    let presetDock = null;
    let charWorldDock = null;
    let readerDock = null;

    readerDock = createReaderDock({
      getContext: () => ctx,
      store,
      onOpenStateChange: opened => {
        if (!opened) lastDockDismissedAt = Date.now();
        topbar?.refresh();
      },
    });

    apiDock = createApiDock({
      getContext: () => ctx,
      store,
      onBeforeOpen: () => {
        readerDock.close();
        presetDock?.close();
        charWorldDock?.close();
      },
      onOpenStateChange: opened => {
        if (!opened) lastDockDismissedAt = Date.now();
        topbar?.refresh();
      },
    });

    presetDock = createPresetDock({
      getContext: () => ctx,
      store,
      onBeforeOpen: () => {
        readerDock.close();
        apiDock.close();
        charWorldDock?.close();
      },
      onOpenStateChange: opened => {
        if (!opened) lastDockDismissedAt = Date.now();
        topbar?.refresh();
      },
      onPresetChanged: () => {
        topbar?.refresh();
        charWorldDock?.refresh();
      },
    });

    charWorldDock = createCharWorldDock({
      getContext: () => ctx,
      store,
      onBeforeOpen: () => {
        readerDock.close();
        apiDock.close();
        presetDock.close();
      },
      onOpenStateChange: opened => {
        if (!opened) lastDockDismissedAt = Date.now();
        topbar?.refresh();
      },
      onPresetChanged: () => {
        topbar?.refresh();
        presetDock.refresh();
      },
      onCharacterChanged: () => {
        topbar?.refresh();
        presetDock.refresh();
      },
    });

    topbar = createTopbar({
      getContext: () => ctx,
      store,
      moduleBridge,
      onToggleCharWorldDock: () => charWorldDock.toggle(),
      isCharWorldDockOpen: () => charWorldDock.isOpen(),
      onTogglePresetDock: () => presetDock.toggle(),
      isPresetDockOpen: () => presetDock.isOpen(),
      onToggleApiDock: () => apiDock.toggle(),
      isApiDockOpen: () => apiDock.isOpen(),
      onToggleReaderDock: () => readerDock.toggle(),
      isReaderDockOpen: () => readerDock.isOpen(),
    });
    topbar.refresh();

    const settingsDialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge,
      onOpenReaderDock: () => readerDock.open(),
      onOpenApiDock: () => apiDock.open(),
      onOpenPresetDock: () => presetDock.open(),
      onOpenPresetAssistant: () => presetDock.openAssistant(),
      onOpenCharWorldDock: tab => charWorldDock.open(tab),
    });
    settingsDialog.installFallbackEntries();
    settingsDialog.open('api');
    const takeoverTitles = doc
      .getElementById('stm-settings-dialog')
      .findAll(n => n.classList.contains('stm-takeover-row'))
      .map(n => n.querySelector('.stm-switch-title')?.textContent);
    assert.deepEqual(
      takeoverTitles,
      ['预设', 'API', '角色卡', '世界书'],
      '原生与设置页完整呈现 4 大核心面板原版直达与开关',
    );
    settingsDialog.close();

    // 1. 验证 apiDock 在输入框聚焦打字期间遇到外部 refresh() 绝不销毁重建焦点节点！
    apiDock.open();
    assert.equal(apiDock.isOpen(), true);
    const apiInputs = doc.getElementById('stm-api-dock').findAll(n => n.tagName === 'INPUT');
    const stationNameInput = apiInputs[0];
    stationNameInput.focus();
    stationNameInput.value = '正在输入拼音zhong...';
    apiDock.refresh();
    assert.equal(stationNameInput.isConnected, true, 'apiDock.refresh() 严禁销毁活跃焦点输入框吞掉拼音');
    assert.equal(doc.activeElement, stationNameInput);

    // 2. 打开 presetDock 互斥自动收起 apiDock 并更新 lastDockDismissedAt，且聚焦输入框/下拉框时 refresh() 零重绘！
    lastDockDismissedAt = 0;
    presetDock.open();
    assert.equal(apiDock.isOpen(), false, '打开 presetDock 应自动互斥收起 apiDock');
    assert.ok(lastDockDismissedAt > 0, '收起 Dock 必须更新 lastDockDismissedAt 防误触纯享阅读');

    const presetSearchInput = doc.getElementById('stm-preset-dock').findAll(n => n.tagName === 'INPUT')[0];
    presetSearchInput.focus();
    presetSearchInput.value = '古风pin';
    presetDock.refresh();
    assert.equal(presetSearchInput.isConnected, true, 'presetDock.refresh() 严禁销毁活跃焦点输入框');

    // 3. 打开 charWorldDock 互斥收起 presetDock，验证核心设定默认折叠，展开后测试聚焦防重绘 + 内联修改角色名实时同步顶栏！
    lastDockDismissedAt = 0;
    charWorldDock.open('char');
    assert.equal(presetDock.isOpen(), false, '打开 charWorldDock 应自动互斥收起 presetDock');
    assert.ok(lastDockDismissedAt > 0, 'presetDock 关闭必须更新 lastDockDismissedAt');
    assert.equal(
      doc.getElementById('stm-char-world-dock').findAll(n => n.tagName === 'TEXTAREA').length,
      0,
      '角色档案核心设定默认全部折叠，保持画册美感与防误看剧透',
    );
    doc.getElementById('stm-char-world-dock').querySelector('.stm-cw-field-head').click();

    const descTextarea = doc.getElementById('stm-char-world-dock').findAll(n => n.tagName === 'TEXTAREA')[0];
    descTextarea.focus();
    descTextarea.value = '镇抚司指挥使，正在输入长篇设定……';
    descTextarea.dispatchEvent({ type: 'input' });
    // 模拟防抖期间外部 SETTINGS_UPDATED / CHARACTER_EDITED 触发 refresh()
    charWorldDock.refresh();
    assert.equal(descTextarea.isConnected, true, 'charWorldDock.refresh() 在编辑与挂起期间严禁销毁活跃 textarea');
    assert.equal(doc.activeElement, descTextarea);

    // 点击角色名旁「改名」按钮，内联修改角色名为「沈清晏·飞鱼服」并回车提交，验证顶栏名字当场刷新！
    doc.activeElement = null;
    const renameBtn = doc.getElementById('stm-char-world-dock').querySelector('.stm-cw-rename-btn');
    assert.ok(renameBtn, '单人角色档案头卡应提供角色改名按钮');
    renameBtn.click();
    const charNameInput = doc.getElementById('stm-char-world-dock').querySelector('.stm-cw-name-input');
    assert.ok(charNameInput, '点击改名后应展开内联角色名输入框');
    charNameInput.focus();
    charNameInput.value = '沈清晏·飞鱼服';
    charNameInput.dispatchEvent({ type: 'input' });
    // 打字期间外部触发 refresh 同样不得销毁改名框
    charWorldDock.refresh();
    assert.equal(charNameInput.isConnected, true, '角色改名框连续打字期间绝不丢焦点');
    charNameInput.dispatchEvent({ type: 'keydown', key: 'Enter', preventDefault() {} });
    await charWorldDock.flushPendingSave();

    const topbarNameNode = doc.getElementById('stm-topbar').querySelector('.stm-topbar-name');
    assert.equal(topbarNameNode.textContent, '沈清晏·飞鱼服', '角色改名后顶栏 .stm-topbar-name 必须当场实时刷新');

    // 4. 验证 CHAT_CHANGED 时：先安全将沈清晏未落盘草稿写入 shen.png（零串卡！），再平滑刷新为新角色「林疏影」！
    const freshDescArea = doc.getElementById('stm-char-world-dock').findAll(n => n.tagName === 'TEXTAREA')[0];
    freshDescArea.value = '沈清晏切卡前最后一刻修改的设定';
    freshDescArea.dispatchEvent({ type: 'input' });
    mergeRequests.length = 0;

    // 宿主切换到角色 1（林疏影）并触发 handleChatChanged
    ctx.characterId = 1;
    ctx.chatId = 'chat_lin_1';
    ctx.name2 = '林疏影';
    ctx.chat = [{ name: '林疏影', is_user: false, is_system: false, mes: '公子请坐。' }];

    await charWorldDock.handleChatChanged();

    assert.equal(mergeRequests.length, 1, '切卡时必须先将旧角色的挂起草稿 flush 落盘');
    assert.equal(mergeRequests[0].avatar, 'shen.png', '旧角色草稿必须精准写入 shen.png 严禁串写至新角色 lin.png');
    assert.equal(mergeRequests[0].description, '沈清晏切卡前最后一刻修改的设定');
    assert.equal(ctx.characters[1].description, '江南琴师。', '新角色林疏影数据毫发无损');
    assert.equal(charWorldDock.isOpen(), true, '切换到新活跃对话时保持打开并平滑刷新为新角色档案');
    const newHeroTitle = doc.getElementById('stm-char-world-dock').querySelector('.stm-cw-char-name');
    assert.equal(newHeroTitle.textContent, '林疏影', '面板已平滑切换展示新角色林疏影');

    // 5. 退回书架首页（无活跃角色）触发 handleChatChanged 时自动干净收起，并更新 lastDockDismissedAt
    lastDockDismissedAt = 0;
    ctx.characterId = undefined;
    ctx.chatId = undefined;
    await charWorldDock.handleChatChanged();
    assert.equal(charWorldDock.isOpen(), false, '退回书架首页时应自动关闭 charWorldDock');
    assert.ok(lastDockDismissedAt > 0, 'charWorldDock 关闭必须更新 lastDockDismissedAt');

    charWorldDock.destroy();
    presetDock.destroy();
    apiDock.destroy();
    readerDock.destroy();
    topbar.destroy();
    settingsDialog.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
  }
});

test('codebase guard: 全仓源码/样式/清单 0 彩色 Emoji，且 style.css 100% 严守 .stm- 作用域隔离', () => {
  const suiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const emojiRegex = /\p{Extended_Pictographic}/u;

  function collectFiles(dir) {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (
          ent.name === 'tests' ||
          ent.name === 'node_modules' ||
          ent.name === 'presets' ||
          ent.name === 'themes'
        )
          continue;
        out.push(...collectFiles(full));
      } else if (/\.(js|mjs|css|json|md)$/.test(ent.name)) {
        out.push(full);
      }
    }
    return out;
  }

  for (const file of collectFiles(suiteRoot)) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(suiteRoot, file);
    assert.equal(emojiRegex.test(content), false, `文件 ${rel} 严禁包含彩色 Emoji 字符`);
  }

  const cssRaw = fs.readFileSync(path.join(suiteRoot, 'style.css'), 'utf8');
  const cssNoComments = cssRaw.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [idx, line] of cssNoComments.split('\n').entries()) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('@') || trimmed === '}') continue;
    if (trimmed.endsWith('{')) {
      assert.ok(
        trimmed === ':root {' || trimmed.includes('stm-'),
        `style.css 第 ${idx + 1} 行选择器必须带 stm- 前缀防污染宿主: ${trimmed}`,
      );
    }
  }

  // 移动端窄屏 iOS Safari 防强制放大守卫：全部可聚焦输入类必须在窄屏断点声明 font-size: 16px
  for (const inputCls of [
    '.stm-input',
    '.stm-api-input',
    '.stm-api-select',
    '.stm-more-source-select',
    '.stm-compact-input',
    '.stm-param-num-input',
    '.stm-prompt-textarea',
    '.stm-ast-input',
    '.stm-cw-input',
    '.stm-cw-select',
    '.stm-cw-textarea',
    '.stm-dock-url-input',
  ]) {
    assert.ok(cssNoComments.includes(inputCls), `style.css 应包含输入控件选择器 ${inputCls}`);
  }
  const sixteenPxMatches = cssNoComments.match(/font-size:\s*16px\s*;/g) || [];
  assert.ok(
    sixteenPxMatches.length >= 6,
    '全部弹窗与四大 Dock 的移动端窄屏输入控件均须配备 font-size: 16px 防 iOS 放大',
  );

  // 验证首页防变瘦 CSS 护栏、9 大原生抽屉双 ID 高权重锁死与 iOS @supports 修正
  assert.ok(
    cssNoComments.includes('html body.stm-shell-active.stm-home-cloak #chat#chat') &&
      cssNoComments.includes('padding-left: 0 !important;') &&
      cssNoComments.includes('padding-right: 0 !important;'),
    'style.css 必须显式清零首页净空态 #chat#chat 左右内边距',
  );
  assert.ok(
    cssNoComments.includes('html body.stm-shell-active.stm-home-cloak:not(.movingUI) #sheld#sheld'),
    'style.css 窄屏必须加固首页 #sheld#sheld 100% 满宽防主题挤压',
  );
  for (const drawerId of [
    '#left-nav-panel',
    '#rm_api_block',
    '#AdvancedFormatting',
    '#WorldInfo',
    '#user-settings-block',
    '#Backgrounds',
    '#rm_extensions_block',
    '#PersonaManagement',
    '#right-nav-panel',
  ]) {
    assert.ok(cssNoComments.includes(drawerId), `style.css 必须锁死原生抽屉 ${drawerId} 顶边`);
  }
  const iosSupportsMatch = cssNoComments.match(/@supports\s*\(-webkit-touch-callout:\s*none\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(iosSupportsMatch, 'style.css 应包含 iOS @supports (-webkit-touch-callout: none) 适配规则');
  assert.equal(
    iosSupportsMatch[1].includes('#world_popup'),
    false,
    'iOS @supports 抽屉定位规则不得对内部子容器 #world_popup 叠加偏移',
  );
  assert.ok(
    iosSupportsMatch[1].includes('top: var(--stm-drawer-top) !important;') &&
      iosSupportsMatch[1].includes('margin-top: 0 !important;'),
    'iOS @supports 抽屉定位规则必须使用 top + margin-top: 0 消除双倍空隙',
  );

  // 确保全仓源码与清单已彻底升级至 v0.7.7，零残留 0.7.0 ~ 0.7.6
  for (const file of collectFiles(suiteRoot)) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(suiteRoot, file);
    for (let patch = 0; patch <= 9; patch += 1) {
      const staleRe = new RegExp(`0\\.7\\.${patch}(?!\\d)`);
      assert.equal(staleRe.test(content), false, `文件 ${rel} 不得残留旧版 0.7.${patch} 字符串`);
    }
  }
  assert.ok(
    cssNoComments.includes('body.stm-shell-active.stm-home-cloak:not(.stm-native-drawer-open) .stm-topbar') &&
      cssNoComments.includes('body.stm-shell-active.stm-home-cloak:not(.stm-native-drawer-open) {'),
    '首页净空态在原生抽屉展开 (.stm-native-drawer-open) 时必须自动显露顶栏并让出 44px 抽屉顶边防卡死',
  );
  assert.equal(
    cssNoComments.includes('stm-native-topbar.stm-home-cloak:not(.stm-native-drawer-open) #top-settings-holder'),
    false,
    '原版顶栏模式在书架首页必须常驻放开原版顶栏，不得在首页隐藏 #top-settings-holder',
  );
  assert.ok(
    cssNoComments.includes('body.stm-shell-active #rm_extensions_block #regex_container .regex-script-label > .regex_script_name') &&
      cssNoComments.includes('.bai-bai-regex-group-collapsed > .bai-bai-regex-group-body') &&
      cssNoComments.includes(':where(:not(.pcm-ng-hidden):not([hidden]))'),
    'style.css 必须完整包含手机端 #regex_container 标题防 0px 挤压与柏宝箱/酒馆盒子分组兼容规则',
  );
});

test('home bookshelf anti-shrink guard: 首页书架净空态下 atmosphere 100% 清空 #stm-page-overrides 且选择器严格排除首页与书架容器', () => {
  const prevDoc = globalThis.document;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  try {
    let inHomeCloak = false;
    const ctx = {
      extensionSettings: {},
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'shen.png', name: '沈清晏' }],
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({
      shellEnabled: true,
      modules: { reader: true },
      vibe: {
        paddingX: 24,
        desktopPaddingX: 32,
        fontSizePx: 17,
      },
    });

    const atmosphere = createAtmosphere({
      getContext: () => ctx,
      store,
      isHomeCloaked: () => inHomeCloak,
    });

    // 1) 在对话内：生成 #stm-page-overrides，且所有 #chat#chat 选择器均带首页与书架排除护栏
    atmosphere.refresh();
    const inChatStyle = doc.getElementById('stm-page-overrides');
    assert.ok(inChatStyle?.isConnected, '对话态应挂载 #stm-page-overrides');
    assert.ok(
      inChatStyle.textContent.includes('html body:not(.stm-home-cloak) #chat#chat:not(.jd-bookshelf-home)'),
      '对话态边距规则必须排除 .stm-home-cloak 与 .jd-bookshelf-home',
    );
    assert.ok(inChatStyle.textContent.includes('padding-left: 24px !important;'));
    assert.equal(
      /(?:^|[^\w-])#chat#chat(?!:not\(\.jd-bookshelf-home\))/.test(inChatStyle.textContent),
      false,
      '严禁存在任何未排除 .jd-bookshelf-home 的 #chat#chat 选择器',
    );

    // 2) 退回首页净空态（即使 characterId 尚未清空但 isHomeCloaked 为 true）：#stm-page-overrides 必须彻底移除！
    inHomeCloak = true;
    atmosphere.refresh();
    assert.equal(
      doc.getElementById('stm-page-overrides'),
      null,
      '退回首页书架净空态时必须立即清空移除 #stm-page-overrides，绝不挤压书架宽度',
    );
    assert.equal(doc.body.classList.contains('stm-reader-justify'), false);

    // 3) 退出角色返回欢迎页（characterId = undefined）：同样保持零 #stm-page-overrides
    inHomeCloak = false;
    ctx.characterId = undefined;
    atmosphere.refresh();
    assert.equal(doc.getElementById('stm-page-overrides'), null);

    atmosphere.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('file-saver environment split: 普通浏览器 100% 直走 <a download> 零弹窗，isTauri 优先系统分享并保底导出 PNG/JSON', async () => {
  const { doc } = createMiniDomHarness();
  const clickedAnchors = [];
  const origCreateEl = doc.createElement.bind(doc);
  doc.createElement = tag => {
    const node = origCreateEl(tag);
    if (String(tag).toLowerCase() === 'a') {
      node.click = () => {
        clickedAnchors.push({ href: node.href, download: node.download });
      };
    }
    return node;
  };

  // 1) 普通浏览器（桌面 / 手机 Chrome，!isTauri）：100% 走 <a href="blob:..." download>，零分享框、零保底弹窗
  let shareCalledInBrowser = false;
  const browserRoot = {
    navigator: {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/128.0 Mobile Safari/537.36',
      canShare: () => true,
      share: async () => {
        shareCalledInBrowser = true;
      },
    },
    URL: {
      createObjectURL: () => 'blob:https://st.example.com/mock-card',
      revokeObjectURL: () => {},
    },
  };

  const pngBlob = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' });
  const browserRes = await saveExportBlob(pngBlob, '沈清晏.png', { doc, root: browserRoot });
  assert.equal(browserRes.ok, true);
  assert.equal(browserRes.mode, 'anchor-blob');
  assert.equal(shareCalledInBrowser, false, '普通手机 Chrome 严禁弹系统分享框');
  assert.equal(isExportFallbackDialogOpen(doc), false, '普通浏览器严禁弹保底导出框');
  assert.equal(clickedAnchors.length, 1);
  assert.equal(clickedAnchors[0].href, 'blob:https://st.example.com/mock-card');
  assert.equal(clickedAnchors[0].download, '沈清晏.png');

  // 2) TauriTavern (isTauri === true) 支持 navigator.canShare({ files })：优先走系统原生分享
  const sharedPayloads = [];
  class MockFile extends Blob {
    constructor(parts, name, opts) {
      super(parts, opts);
      this.name = name;
    }
  }
  const tauriShareRoot = {
    __TAURI_INTERNALS__: {},
    File: MockFile,
    navigator: {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Tauri/2.0)',
      canShare: ({ files }) => Array.isArray(files) && files.length === 1,
      share: async payload => {
        sharedPayloads.push(payload);
      },
    },
  };
  const ttShareRes = await saveExportBlob(pngBlob, '沈清晏.png', { doc, root: tauriShareRoot });
  assert.equal(ttShareRes.ok, true);
  assert.equal(ttShareRes.mode, 'web-share');
  assert.equal(sharedPayloads.length, 1);
  assert.equal(sharedPayloads[0].files[0].name, '沈清晏.png');
  assert.equal(isExportFallbackDialogOpen(doc), false);

  // 2b) 用户在系统分享面板主动关闭抛出 AbortError：静默视为取消，不报错、不弹保底框
  const tauriAbortRoot = {
    __TAURI__: {},
    File: MockFile,
    navigator: {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)',
      canShare: () => true,
      share: async () => {
        const err = new Error('Share canceled');
        err.name = 'AbortError';
        throw err;
      },
    },
  };
  const abortRes = await saveExportBlob(pngBlob, '沈清晏.png', { doc, root: tauriAbortRoot });
  assert.equal(abortRes.ok, true);
  assert.equal(abortRes.cancelled, true);
  assert.equal(abortRes.mode, 'web-share-cancelled');
  assert.equal(isExportFallbackDialogOpen(doc), false);

  // 3) TauriTavern WebView 不支持 canShare({ files })：触发 data: URI 下载 + 弹出 PNG / JSON 极简保底框
  let copiedClipboard = '';
  const tauriFallbackRoot = {
    __TAURI_IPC__: {},
    navigator: {
      userAgent: 'Mozilla/5.0 (Linux; Android 13; wv)',
      clipboard: {
        writeText: async txt => {
          copiedClipboard = txt;
        },
      },
    },
  };

  clickedAnchors.length = 0;
  const fallbackPngRes = await saveExportBlob(pngBlob, '林疏影.png', { doc, root: tauriFallbackRoot });
  assert.equal(fallbackPngRes.mode, 'tauri-fallback');
  assert.equal(isExportFallbackDialogOpen(doc), true, '不支持 Web Share 的 TT 应打开保底导出弹窗');
  assert.ok(clickedAnchors[0]?.href.startsWith('data:image/png;base64,'), '应先尝试 data: URI 下载触发');
  const pngDlg = doc.getElementById('stm-export-fallback-dialog');
  assert.ok(pngDlg.querySelector('.stm-export-png-preview'), 'PNG 保底框应渲染卡面预览图');
  assert.match(pngDlg.textContent || pngDlg.findAll(() => true).map(n => n.textContent).join(' '), /长按上方卡面即可保存原图到相册/);
  closeExportFallbackDialog(doc, tauriFallbackRoot);
  assert.equal(isExportFallbackDialogOpen(doc), false);

  const jsonPayload = JSON.stringify({ name: '古风慢热预设', temperature: 0.95 }, null, 2);
  const jsonBlob = new Blob([jsonPayload], { type: 'application/json' });
  const fallbackJsonRes = await saveExportBlob(jsonBlob, '古风慢热预设.json', {
    doc,
    root: tauriFallbackRoot,
    textContent: jsonPayload,
  });
  assert.equal(fallbackJsonRes.mode, 'tauri-fallback');
  const jsonDlg = doc.getElementById('stm-export-fallback-dialog');
  const copyBtn = jsonDlg.querySelector('.stm-export-copy-btn');
  assert.ok(copyBtn, 'JSON 保底框应提供一键复制按钮');
  copyBtn.click();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(copiedClipboard, jsonPayload, '点击一键复制应写入完整 JSON 全文');
  closeExportFallbackDialog(doc, tauriFallbackRoot);
});

test('legacy secrets (< 1.13.1): 布尔型 secretsMap 单密钥识别、200 纯文本写入与 404 rotate 温和兼容', async () => {
  const legacyMap = {
    api_key_custom: true,
    api_key_openai: false,
  };
  assert.equal(isLegacySecretsMap(legacyMap), true);
  assert.equal(isLegacySecretsMap({ api_key_custom: [{ id: 'sec-1', active: true }] }), false);
  assert.equal(isLegacySecretsMap({}), false);

  const savedStatus = inspectStationSecretStatus(
    { source: 'custom', secretId: 'migrated-id', name: '主力反代' },
    legacyMap,
  );
  assert.equal(savedStatus.valid, true, '旧版布尔 true 必须识别为有效已存密钥');
  assert.equal(savedStatus.legacySingleKey, true);
  assert.equal(savedStatus.secretId, '', '旧版单密钥态不暴露多密钥 UUID');
  assert.match(savedStatus.statusText, /低于 1\.13\.1/);

  const emptyStatus = inspectStationSecretStatus(
    { source: 'openai', secretId: 'old-uuid', name: 'OpenAI' },
    legacyMap,
  );
  assert.equal(emptyStatus.valid, false);
  assert.equal(emptyStatus.missing, false, '旧版布尔 false 不应误报“原绑定密钥已移除”');
  assert.equal(emptyStatus.statusText, '未绑定密钥');

  // 旧版 /api/secrets/write 返回 200 "OK" 纯文本（非 JSON）
  const legacyWriteRes = await writeStationSecret({
    key: 'api_key_custom',
    value: 'sk-legacy-112',
    label: '旧版酒馆站子',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token O in JSON at position 0');
      },
    }),
    syncNativeMemory: false,
  });
  assert.deepEqual(legacyWriteRes, {
    id: '',
    label: '旧版酒馆站子',
    legacySingleKey: true,
  });

  // 旧版无 /api/secrets/rotate 返回 404 时静默返回 false（保持布尔类型兼容）
  const rotate404 = await rotateStationSecret({
    key: 'api_key_custom',
    id: 'any-id',
    fetchImpl: async () => ({ ok: false, status: 404 }),
    syncNativeMemory: false,
  });
  assert.equal(rotate404, false);
});

test('tauri safe-area & overlay back guard: 普通浏览器 100% 零开销零 pushState，TT 下双层安全区去重与侧滑返回收起浮层', () => {
  const { doc } = createMiniDomHarness();

  // 1) 普通浏览器：零安全区 DOM 探测，零 popstate 注册，零 history.pushState
  let pushCountBrowser = 0;
  const browserListeners = new Map();
  const normalBrowserRoot = {
    document: doc,
    screenTop: 48,
    navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0' },
    history: {
      pushState() {
        pushCountBrowser += 1;
      },
    },
    addEventListener(type, fn) {
      browserListeners.set(type, fn);
    },
    removeEventListener(type) {
      browserListeners.delete(type);
    },
  };

  const browserSafeRes = syncTauriSafeAreaGuard(normalBrowserRoot);
  assert.equal(browserSafeRes.applied, false);
  assert.equal(doc.documentElement.style.getPropertyValue('--stm-safe-top'), '');

  let overlayOpen = true;
  const browserGuard = createTauriOverlayBackGuard({
    root: normalBrowserRoot,
    hasAnyOverlayOpen: () => overlayOpen,
    closeTopmostOverlay: () => {
      overlayOpen = false;
      return true;
    },
  });
  browserGuard.sync();
  assert.equal(browserGuard.active, false);
  assert.equal(pushCountBrowser, 0, '普通浏览器严禁调用 history.pushState');
  assert.equal(browserListeners.has('popstate'), false, '普通浏览器严禁挂载 popstate');

  // 2) TauriTavern：刘海屏双层偏移去重检测与 disable 清理
  const tauriListeners = new Map();
  const pushedStates = [];
  const tauriRoot = {
    __TAURI__: {},
    document: doc,
    screenTop: 32,
    visualViewport: { offsetTop: 0 },
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Tauri)' },
    getComputedStyle: () => ({ paddingTop: '28px' }),
    history: {
      pushState(state) {
        pushedStates.push(state);
      },
    },
    addEventListener(type, fn) {
      tauriListeners.set(type, fn);
    },
    removeEventListener(type) {
      tauriListeners.delete(type);
    },
  };

  const ttSafeRes = syncTauriSafeAreaGuard(tauriRoot);
  assert.equal(ttSafeRes.applied, true);
  assert.equal(doc.documentElement.style.getPropertyValue('--stm-safe-top'), '0px');
  clearTauriSafeAreaGuard(tauriRoot);
  assert.equal(doc.documentElement.style.getPropertyValue('--stm-safe-top'), '');

  // 3) TauriTavern：侧滑返回手势单一布尔锁与多浮层逐级收起
  const openStack = [];
  const ttGuard = createTauriOverlayBackGuard({
    root: tauriRoot,
    hasAnyOverlayOpen: () => openStack.length > 0,
    closeTopmostOverlay: () => {
      if (!openStack.length) return false;
      openStack.pop();
      return true;
    },
  });
  assert.equal(ttGuard.active, true);
  assert.equal(pushedStates.length, 0);

  // 打开 charWorldDock + 立绘灯箱，连续多次 sync 只压入唯一一条守卫历史！
  openStack.push('charWorldDock');
  ttGuard.sync();
  openStack.push('lightbox');
  ttGuard.sync();
  assert.equal(pushedStates.length, 1, '单一布尔锁确保多次打开浮层只 pushState 一次');
  assert.deepEqual(pushedStates[0], { stmOverlayGuard: true });

  // 第一次侧滑返回：收起顶层 lightbox，且因底下 charWorldDock 仍打开，自动补压一条守卫历史保护底层 Dock
  tauriListeners.get('popstate')?.({ type: 'popstate' });
  assert.deepEqual(openStack, ['charWorldDock']);
  assert.equal(pushedStates.length, 2);

  // 第二次侧滑返回：收起 charWorldDock，此时全部浮层已关，不再补压历史
  tauriListeners.get('popstate')?.({ type: 'popstate' });
  assert.deepEqual(openStack, []);
  assert.equal(ttGuard.isHistoryPushed(), false);
  assert.equal(pushedStates.length, 2);

  ttGuard.destroy();
  assert.equal(tauriListeners.has('popstate'), false, 'destroy 时必须移除 popstate 监听');
});

test('api-dock 90/9/1 progressive UI & aux model dropdown: 去重角标、清理假默认、渐进折叠与副通道下拉拉取', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;

  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  // 1. 验证术语去反代化、旧版「默认 · Vertex AI」自动净化与自主默认主站置顶
  assert.equal(API_SOURCES.custom.shortLabel, '通用接口', '不再对所有兼容 OpenAI 站子贴自定义反代标签');
  assert.equal(guessFriendlyStationName('vertexai', '', ''), 'Vertex AI', '自动导入不再强冠默认前缀');
  assert.equal(guessFriendlyStationName('custom', 'http://127.0.0.1:7861/v1', ''), '127.0.0.1:7861');
  assert.equal(normalizeApiStation({ name: '默认 · Vertex AI', source: 'vertexai' }).name, 'Vertex AI');
  assert.equal(normalizeApiStation({ name: '默认 · 自定义反代', source: 'custom' }).name, '通用接口');
  assert.equal(normalizeApiStation({ name: '橘子汽水', source: 'custom' }).name, '橘子汽水');

  const sampleSummary = formatStationCompactSummary(
    normalizeApiStation({
      name: '反代自己',
      source: 'custom',
      url: 'http://127.0.0.1:7861/v1',
      postProcessing: 'semi',
    }),
    { valid: true, maskedValue: '***3Ss' },
  );
  assert.match(sampleSummary, /通用接口 · 127\.0\.0\.1:7861 · 密钥 \*\*\*3Ss · 后处理:/);

  const fetchLog = [];
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    const body = opts?.body ? JSON.parse(opts.body) : null;
    fetchLog.push({ url: u, body });

    if (u.includes('api/secrets/read')) {
      return {
        ok: true,
        json: async () => ({
          api_key_custom: [
            { id: 'sec-self', label: '本地密钥', value: '***3Ss', active: true },
            { id: 'sec-orange', label: '橘子密钥', value: '***9Ab', active: false },
          ],
          api_key_vertexai: [{ id: 'sec-vtx', label: 'VertexKey', value: '***vtx', active: true }],
        }),
      };
    }
    if (u.includes('api/backends/chat-completions/status')) {
      if (body?.secret_id === 'sec-orange') {
        return {
          ok: true,
          json: async () => ({
            data: [{ id: 'gemini-2.5-flash' }, { id: 'deepseek-chat' }],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          data: [{ id: 'gemini-4-neon(high)' }, { id: 'gemini-4-argon(high)' }],
        }),
      };
    }
    return { ok: true, json: async () => ({}) };
  };

  try {
    const ctx = {
      extensionSettings: {},
      chatCompletionSettings: {
        chat_completion_source: 'custom',
        custom_url: 'http://127.0.0.1:7861/v1',
        custom_model: 'gemini-4-neon(high)',
      },
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({
      shellEnabled: true,
      apiStudio: {
        activeStationId: 'st_self',
        stations: [
          normalizeApiStation({
            id: 'st_vtx',
            name: '默认 · Vertex AI',
            source: 'vertexai',
            secretId: 'sec-vtx',
            model: 'gemini-2.5-pro',
          }),
          normalizeApiStation({
            id: 'st_self',
            name: '反代自己',
            source: 'custom',
            url: 'http://127.0.0.1:7861/v1',
            secretId: 'sec-self',
            model: 'gemini-4-neon(high)',
            favoriteModels: ['gemini-4-argon(high)', 'gemini-4-neon(high)'],
            cachedModels: ['gemini-4-argon(high)', 'gemini-4-neon(high)', 'claude-sonnet-4-6'],
          }),
          normalizeApiStation({
            id: 'st_orange',
            name: '橘子汽水',
            source: 'custom',
            url: 'https://orange.example.com/v1',
            secretId: 'sec-orange',
            model: 'claude-opus-4-6',
            favoriteModels: ['claude-haiku-4-5'],
            cachedModels: [],
          }),
        ],
      },
    });

    const apiDock = createApiDock({
      getContext: () => ctx,
      store,
    });

    apiDock.open();
    await new Promise(r => setTimeout(r, 15));

    const dockRoot = doc.getElementById('stm-api-dock');
    // 1. 站子选择栏默认折叠收纳（站子再多也只占一行），右端内嵌绿灯就绪态，点击可展开站子下拉列表
    assert.equal(dockRoot.querySelector('.stm-api-status-line'), null, '已去除顶部复读站子名与模型名的冗余状态行');
    const pickerBtn = dockRoot.querySelector('.stm-station-picker-btn');
    assert.ok(pickerBtn, '配备当前站子下拉选择栏');
    assert.equal(pickerBtn.querySelector('.stm-station-picker-name').textContent, '反代自己');
    assert.equal(pickerBtn.querySelector('.stm-station-ready-text').textContent, '已就绪');
    assert.equal(dockRoot.querySelector('.stm-station-dropdown').hidden, true, '站子下拉列表默认收起');
    pickerBtn.click();
    assert.equal(dockRoot.querySelector('.stm-station-dropdown').hidden, false, '点击选择栏展开全部站子下拉列表');

    const pills = dockRoot.findAll(n => n.classList.contains('stm-station-pill'));
    assert.equal(pills.length, 3);
    assert.equal(
      pills[0].querySelector('.stm-station-pill-name').textContent,
      'Vertex AI',
      '旧版自动冠名的「默认 · Vertex AI」已自动剥离误导前缀',
    );
    assert.equal(
      dockRoot.findAll(n => n.classList.contains('stm-station-pill-sub')).length,
      0,
      '站子选项不再重复渲染「自定义反代」等冗余角标',
    );

    // 2. 日常态默认收起连接配置与后处理，但「设为默认 / 复制 / 删除」直接在明面摘要栏可见易找！
    assert.equal(
      dockRoot.querySelector('.stm-station-config-panel'),
      null,
      '已配置站子打开时默认折叠低频连接表单，仅展示单行摘要',
    );
    assert.ok(dockRoot.querySelector('.stm-station-summary-bar'), '展示单行紧凑状态摘要');
    assert.ok(dockRoot.querySelector('.stm-set-default-btn'), '无需展开底层表单即可直接看到「设为默认」');
    assert.ok(dockRoot.querySelector('.stm-station-del-btn'), '无需展开底层表单即可直接看到「删除」按钮');

    // 点击「设为默认」将「反代自己」置顶到第 1 位并打上用户专属「默认」微标
    dockRoot.querySelector('.stm-set-default-btn').click();
    assert.equal(store.get().apiStudio.defaultStationId, 'st_self');
    assert.equal(store.get().apiStudio.stations[0].id, 'st_self', '用户设定的默认主站排至第 1 位');
    const updatedPills = dockRoot.findAll(n => n.classList.contains('stm-station-pill'));
    assert.equal(updatedPills[0].querySelector('.stm-station-pill-name').textContent, '反代自己');
    assert.equal(updatedPills[0].querySelector('.stm-station-pill-sub')?.textContent, '默认');
    assert.equal(
      dockRoot.findAll(n => n.classList.contains('stm-station-pill-sub')).length,
      1,
      '全栏仅用户主动指定的默认主站带「默认」标识',
    );

    // 点击「配置连接」展开表单，此时「提示词消息后处理」仍折叠在「高级选项」内
    dockRoot.querySelector('.stm-cfg-toggle-btn').click();
    assert.ok(dockRoot.querySelector('.stm-station-config-panel'), '点配置按钮后展开连接表单');
    assert.equal(
      dockRoot.querySelector('.stm-advanced-subbox'),
      null,
      '提示词消息后处理默认收纳在高级选项内不平铺占屏',
    );

    dockRoot.querySelector('.stm-adv-toggle-btn').click();
    assert.ok(dockRoot.querySelector('.stm-advanced-subbox'), '点高级选项后按需显示消息后处理');

    // 3. 验证「副 API 通道」：切至独立指定 -> 选定「橘子汽水」 -> 一键后台拉取模型且零切主站 -> 下拉点选模型
    const auxModePills = dockRoot.findAll(n => n.classList.contains('stm-aux-mode-pill'));
    assert.equal(auxModePills.length, 2);
    auxModePills[1].click(); // 独立指定
    assert.equal(store.get().auxApi.mode, 'station');

    const auxSelect = dockRoot.querySelector('.stm-aux-station-select');
    assert.ok(auxSelect, '独立指定模式下直接展示副通道站子选择器');
    auxSelect.value = 'st_orange';
    auxSelect.dispatchEvent({ type: 'change' });

    fetchLog.length = 0;
    const auxPullBtn = dockRoot.querySelector('.stm-aux-pull-btn');
    assert.ok(auxPullBtn, '提供副通道独立拉取模型按钮');
    auxPullBtn.click();
    await new Promise(r => setTimeout(r, 15));

    assert.equal(
      store.get().apiStudio.activeStationId,
      'st_self',
      '拉取副站子模型绝不篡改当前活跃主对话站子',
    );
    assert.equal(
      fetchLog.some(item => item.url.includes('api/secrets/rotate')),
      false,
      '后台拉取副站子模型直传 secret_id，绝不轮换污染主通道密钥',
    );
    const orangeAfterPull = store.get().apiStudio.stations.find(s => s.id === 'st_orange');
    assert.deepEqual(orangeAfterPull.cachedModels, ['gemini-2.5-flash', 'deepseek-chat']);

    const auxDrop = dockRoot.querySelector('.stm-aux-model-dropdown');
    assert.equal(auxDrop.hidden, false, '拉取完成后自动展开副通道模型下拉框');
    const auxPickBtns = auxDrop.findAll(n => n.classList.contains('stm-model-pick-btn'));
    const flashBtn = auxPickBtns.find(b =>
      b.children.some(c => c.textContent === 'gemini-2.5-flash'),
    );
    assert.ok(flashBtn, '副通道下拉框应包含刚拉取到的 gemini-2.5-flash');
    flashBtn.click();

    assert.equal(store.get().auxApi.stationId, 'st_orange');
    assert.equal(store.get().auxApi.model, 'gemini-2.5-flash', '点击下拉项即可直接选定副模型免手填');

    // 4. 新建站子时自动展开连接配置面板
    dockRoot.querySelector('.stm-station-add-btn').click();
    assert.ok(
      dockRoot.querySelector('.stm-station-config-panel'),
      '新建空白站子时自动展开连接表单供填写地址与密钥',
    );

    apiDock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
  }
});

test('suite UI declutter v0.7.4: 设置微透分组与常用置顶、预设馆上下主次分区、角色画册去框Tag与按需世界书', () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const ctx = {
      extensionSettings: {},
      characterId: 0,
      groupId: null,
      name2: '裴敬之',
      chatId: 'chat_pei_1',
      tags: [
        { id: 't1', name: '民国洋场' },
        { id: 't2', name: '兄妹骨科' },
        { id: 't3', name: '恶人主控' },
      ],
      tagMap: {
        '裴敬之1.png': ['t1', 't2', 't3'],
      },
      characters: [
        {
          name: '裴敬之',
          avatar: '裴敬之1.png',
          description: '江南百年清流巨族现任家主。',
          first_mes: '【开场白模块】',
          data: {
            name: '裴敬之',
            description: '江南百年清流巨族现任家主。',
            first_mes: '【开场白模块】',
            alternate_greetings: ['备用开场2', '备用开场3'],
            extensions: { world: '裴敬之设定集' },
          },
        },
      ],
      chat: [{ name: '裴敬之', is_user: false, is_system: false, mes: '【开场白模块】' }],
      chatCompletionSettings: {
        preset_settings_openai: '砚台预设V2.0',
        openai_max_context: 2000000,
        openai_max_tokens: 65535,
        temp_openai: 1,
        prompts: [{ identifier: 'main', name: '主系统提示', role: 'system', content: 'sys' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
      },
      openai_settings: [{ name: '砚台预设V2.0' }, { name: '备用慢热预设' }],
      preset_names: { '砚台预设V2.0': 0, '备用慢热预设': 1 },
      world_names: ['裴敬之设定集'],
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({ topbarMode: 'rp' }, { silent: true });
    const moduleBridge = createModuleBridge({ root: globalThis, getContext: () => ctx, store });

    // 1. 设置中心：微透分组列表 + 单行「名称 ? 开关」+ 「扩展与原生」首两行固定美化主题与第三方扩展
    const settingsDialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge,
    });
    settingsDialog.open('modules');
    const dlg = doc.getElementById('stm-settings-dialog');
    const tabBtns = dlg.findAll(n => n.classList.contains('stm-tab-btn'));
    assert.equal(tabBtns.length, 4, '设置中心升级为「体验优化」「配套组件」「原生面板」「设置」4 页签');
    assert.equal(
      dlg.findAll(n => n.classList.contains('stm-settings-group')).length,
      1,
      '体验优化页聚合成 1 张清爽分组列表卡片',
    );
    assert.equal(
      dlg.findAll(n => n.classList.contains('stm-range-input')).length,
      0,
      '已彻底移除与顶栏 Aa 重复的阅读滑杆',
    );
    assert.equal(
      dlg.findAll(n => n.classList.contains('stm-switch-help-pop')).length,
      0,
      '默认不平铺长段说明文字，保持单行清爽',
    );

    const helpBtns = dlg.findAll(n => n.classList.contains('stm-help-btn'));
    assert.ok(helpBtns.length >= 6, '每项功能均配备圆圈 ? 说明按钮');
    const prevTurbo = store.get().modules.turbo;
    helpBtns[1].click();
    assert.equal(store.get().modules.turbo, prevTurbo, '点击圆圈 ? 仅展开说明绝不误触右侧开关');
    assert.equal(dlg.findAll(n => n.classList.contains('stm-switch-help-pop')).length, 1);

    // 点另一项 ? 自动互斥切换，再点同一项收起
    helpBtns[2].click();
    assert.equal(dlg.findAll(n => n.classList.contains('stm-switch-help-pop')).length, 1);
    dlg.findAll(n => n.classList.contains('stm-help-btn'))[2].click();
    assert.equal(dlg.findAll(n => n.classList.contains('stm-switch-help-pop')).length, 0);

    // 切到「原生与设置」页签：验证首两行为「用户设置与导入美化主题」与「扩展程序、正则、酒馆助手」
    tabBtns[2].click();
    const shortcutTitles = dlg
      .findAll(n => n.classList.contains('stm-shortcut-item'))
      .map(n => n.querySelector('.stm-switch-title')?.textContent);
    assert.equal(shortcutTitles[0], '用户设置与导入美化主题');
    assert.equal(shortcutTitles[1], '扩展程序、正则、酒馆助手');
    settingsDialog.close();

    // 2. 预设馆：单行紧凑顶栏 + 改名归入预设行操作栏 + 上下主次分区 + 无外框弱化生成参数行
    const sel = doc.createElement('select');
    sel.id = 'settings_preset_openai';
    for (const [val, text] of [
      ['0', '砚台预设V2.0'],
      ['1', '备用慢热预设'],
    ]) {
      const o = doc.createElement('option');
      o.value = val;
      o.textContent = text;
      sel.appendChild(o);
    }
    sel.value = '0';
    doc.body.appendChild(sel);

    const presetDock = createPresetDock({ getContext: () => ctx, store });
    presetDock.open();
    const pDock = doc.getElementById('stm-preset-dock');
    assert.ok(pDock.querySelector('.stm-preset-topbar-compact'), '顶栏工具与自动存盘合并为单行省空间');
    assert.ok(pDock.querySelector('.stm-preset-detail-zone'), '下半区明确划分为「当前预设内容」工作区');
    assert.equal(
      pDock.findAll(n => n.classList.contains('stm-vault-tab')).length,
      2,
      '常用预设与预设仓库采用专属深色高对比胶囊 .stm-vault-tab',
    );
    assert.equal(
      pDock.findAll(n => n.classList.contains('stm-preset-item-actions')).length,
      1,
      '列表共 2 套预设，默认仅当前使用中那 1 套展开操作栏，其余行单行清爽',
    );
    assert.ok(
      pDock.querySelector('.stm-preset-rename-btn'),
      '「改名」已归入当前激活预设的操作栏内',
    );
    const manageToggle = pDock.querySelector('.stm-preset-manage-toggle');
    assert.ok(manageToggle, '非激活预设右侧提供轻量「管理」展开钮');
    manageToggle.click();
    assert.equal(pDock.findAll(n => n.classList.contains('stm-preset-item-actions')).length, 2);

    assert.equal(
      pDock.querySelector('.stm-preset-param-card'),
      null,
      '核心生成参数默认折叠为单行摘要不占屏',
    );
    const paramBar = pDock.querySelector('.stm-param-summary-bar');
    assert.ok(paramBar && paramBar.classList.contains('stm-param-head-btn'), '生成设置按钮稳居标题行右侧，不额外占行');
    assert.match(paramBar.title, /上下文 2M · 回复 65535 · 温度 1\.0/);
    paramBar.click();
    assert.ok(pDock.querySelector('.stm-preset-param-card'), '点击生成设置按钮后展开微调滑杆');
    assert.match(
      pDock.querySelector('.stm-param-card-summary')?.textContent || '',
      /上下文 2M · 回复 65535 · 温度 1\.0/,
    );
    presetDock.close();

    // 3. 角色档案无外框画册舞台：3:4 大幅立绘 + 角色名下 Tag 行 + 二合一导出 + 按需世界书 + 开场白默认收起
    const charWorldDock = createCharWorldDock({ getContext: () => ctx, store });
    charWorldDock.open('char');
    const cwRoot = doc.getElementById('stm-char-world-dock');
    assert.ok(cwRoot.querySelector('.stm-cw-hero.is-char-showcase'), '启用画册海报式角色主卡');
    assert.ok(cwRoot.querySelector('.stm-cw-portrait-ambient'), '配备手机竖屏同图虚化氛围底');
    assert.ok(cwRoot.querySelector('.stm-cw-portrait-btn.is-showcase'), '配备 3:4 大幅立绘按钮');

    // 验证角色名正下方展示角色 Tag 标签
    const tagPills = cwRoot.findAll(n => n.classList.contains('stm-cw-tag-pill'));
    assert.deepEqual(
      tagPills.map(n => n.textContent),
      ['民国洋场', '兄妹骨科', '恶人主控'],
      '角色名正下方展示酒馆角色标签',
    );

    // 验证二合一导出按钮：默认只显示 1 颗「导出角色卡 ▾」，点击后展开 PNG / JSON 二选一
    assert.equal(cwRoot.querySelector('.stm-cw-export-choices'), null);
    cwRoot.querySelector('.stm-cw-export-trigger').click();
    assert.equal(
      cwRoot.findAll(n => n.classList.contains('stm-cw-export-choice-btn')).length,
      2,
      '点击导出后展开 PNG 与 JSON 两个选项',
    );

    // 验证开场白与设定统一归入无外框折页清单 .stm-cw-sheet-list，且开场白默认收起
    assert.ok(cwRoot.querySelector('.stm-cw-sheet-list'), '下方统一采用无外框细线折页清单');
    assert.equal(
      cwRoot.querySelector('.stm-cw-greetings-body'),
      null,
      '开场白模块默认收起，减少首屏方框压迫感',
    );
    cwRoot.querySelector('.stm-cw-greet-fold-head').click();
    assert.ok(cwRoot.querySelector('.stm-cw-greetings-body'), '点击开场白行后按需展开切换与预览');

    // 验证世界书按需智能显隐：有角色主书时显示；当角色既无主书也无聊天/记忆书时自动隐藏该行
    assert.ok(cwRoot.querySelector('.stm-cw-inline-bind-row.is-world-row'), '有角色世界书时显示世界书行');
    ctx.characters[0].data.extensions.world = '';
    ctx.chatMetadata = {};
    charWorldDock.refresh();
    assert.equal(
      cwRoot.querySelector('.stm-cw-inline-bind-row.is-world-row'),
      null,
      '既无角色主书也无聊天记忆世界书时自动隐去世界书行，保持最简净度',
    );
    // 若记忆插件写入了当前聊天世界书 (chatMetadata.world_info)，则自动显现入口！
    ctx.chatMetadata = { world_info: '裴敬之_叙事记忆书' };
    charWorldDock.refresh();
    assert.ok(
      cwRoot.querySelector('.stm-cw-inline-bind-row.is-world-row'),
      '启用叙事记忆聊天世界书时自动展示关联世界书快捷入口',
    );

    charWorldDock.destroy();
    presetDock.destroy();
    settingsDialog.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.7.5 native drawer exit & persona seam guard: TT/书架首页打开用户设置不卡死（3路可退）+ 人设馆 movingUI/美化主题零顶缝', () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;

  const { doc } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = { innerWidth: 390, innerHeight: 844 };

  try {
    const topHolder = doc.getElementById('top-settings-holder');

    function mountNativeDrawer(buttonId, contentId) {
      const drawer = doc.createElement('div');
      drawer.id = buttonId;
      drawer.className = 'drawer';
      const toggle = doc.createElement('div');
      toggle.className = 'drawer-toggle';
      const content = doc.createElement('div');
      content.id = contentId;
      content.className = 'drawer-content closedDrawer';
      toggle.addEventListener('click', () => {
        const opening = !content.classList.contains('openDrawer');
        content.classList.toggle('openDrawer', opening);
        content.classList.toggle('closedDrawer', !opening);
      });
      drawer.append(toggle, content);
      topHolder.append(drawer);
      return { drawer, toggle, content };
    }

    const userDrawer = mountNativeDrawer('user-settings-button', 'user-settings-block');
    const personaDrawer = mountNativeDrawer('persona-management-button', 'PersonaManagement');
    const leftPinnedDrawer = mountNativeDrawer('ai-config-button', 'left-nav-panel');

    const personaBlock = doc.createElement('div');
    personaBlock.id = 'persona-management-block';
    personaBlock.className = 'ytps-takeover';
    const personaWs = doc.createElement('section');
    personaWs.id = 'yt-persona-native-workspace';
    personaBlock.append(personaWs);
    personaDrawer.content.append(personaBlock);
    personaDrawer.content.classList.add('ytps-drawer-takeover');

    // 模拟残留 movingUI 历史内联坐标 top: 64px（曾导致与 44px 顶栏产生 20px 空隙）
    doc.body.classList.add('movingUI', 'stm-home-cloak');
    personaDrawer.content.style.setProperty('top', '64px');

    const extSettings = {};
    const ctx = {
      extensionSettings: extSettings,
      mainApi: 'openai',
      characterId: undefined,
      groupId: null,
      characters: [],
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const moduleBridge = createModuleBridge({ root: {}, getContext: () => ctx, store });

    const tauriListeners = new Map();
    const pushedStates = [];
    const tauriRoot = {
      __TAURI__: {},
      document: doc,
      navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Tauri' },
      history: {
        pushState(state) {
          pushedStates.push(state);
        },
      },
      addEventListener(type, fn) {
        tauriListeners.set(type, fn);
      },
      removeEventListener(type) {
        tauriListeners.delete(type);
      },
    };

    let topbar = null;
    let settingsDialog = null;
    const ttGuard = createTauriOverlayBackGuard({
      root: tauriRoot,
      hasAnyOverlayOpen: () =>
        Boolean(settingsDialog?.isOpen?.()) ||
        Boolean(store.get().shellEnabled && getOpenNativeDrawerIds().length > 0),
      closeTopmostOverlay: () => {
        if (settingsDialog?.isOpen?.()) {
          settingsDialog.close();
          return true;
        }
        if (store.get().shellEnabled && getOpenNativeDrawerIds().length > 0) {
          closeAllNativeDrawers();
          topbar?.refresh();
          return true;
        }
        return false;
      },
    });

    settingsDialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge,
      onToggleShell: () => {},
      onOpenStateChange: () => ttGuard.sync(),
      onAfterOpenNativeDrawer: () => {
        topbar?.refresh();
        ttGuard.sync();
      },
    });

    topbar = createTopbar({
      getContext: () => ctx,
      store,
      moduleBridge,
      onOpenSettings: () => settingsDialog.open(),
      onNativeDrawerStateChange: () => ttGuard.sync(),
    });

    topbar.refresh();
    const topbarEl = doc.getElementById('stm-topbar');
    const backBtn = topbarEl.querySelector('.stm-topbar-back');
    const settingsBtn = topbarEl.querySelector('.stm-topbar-settings-btn');

    // 1. 书架首页无聊天且无原生抽屉展开时：左侧返回键隐藏，且不带 stm-native-drawer-open
    assert.equal(backBtn.hidden, true, '纯书架首页无抽屉时隐藏返回键');
    assert.equal(doc.body.classList.contains('stm-native-drawer-open'), false);

    // 2. 人设馆接管态即使处于 movingUI 窄屏，也强制以 inline !important 贴齐 --stm-drawer-top 消除 20px 顶缝
    assert.equal(personaDrawer.content.style.getPropertyValue('top'), 'var(--stm-drawer-top)');
    assert.equal(personaDrawer.content.style.getPropertyPriority('top'), 'important');
    assert.equal(personaDrawer.content.style.getPropertyValue('margin-top'), '0px');
    assert.equal(personaDrawer.content.style.getPropertyValue('transform'), 'none');

    // 3. 在书架首页通过「设置 -> 扩展与原生 -> 酒馆界面与美化主题」打开用户设置 (#user-settings-block)
    settingsDialog.open('native');
    const themeShortcut = doc.getElementById('stm-settings-dialog').querySelector('.stm-shortcut-bar');
    themeShortcut.click();

    assert.equal(userDrawer.content.classList.contains('openDrawer'), true, '用户设置抽屉已展开');
    assert.equal(
      doc.body.classList.contains('stm-native-drawer-open'),
      true,
      '必须标记 stm-native-drawer-open 以解除首页顶栏隐藏并下移抽屉顶边',
    );
    assert.equal(backBtn.hidden, false, '即使在无角色聊天的书架首页，原生抽屉展开时左侧返回键也必须显现供一键退出');
    assert.equal(backBtn.title, '收起当前面板');
    assert.equal(settingsBtn.classList.contains('is-active'), true, '顶栏设置图标同步高亮指示当前处于原生设置面板');
    assert.equal(userDrawer.content.style.getPropertyValue('top'), 'var(--stm-drawer-top)');
    assert.equal(userDrawer.content.style.getPropertyPriority('top'), 'important');
    assert.equal(ttGuard.isHistoryPushed(), true, 'TT 侧滑返回守卫必须同步保护已打开的原生抽屉');

    // 退出路径 A：再次点击顶栏高亮的「设置」图标（"再点一下就行了"），直接收起用户设置且不弹回设置弹窗
    settingsBtn.click();
    assert.equal(userDrawer.content.classList.contains('openDrawer'), false, '再点一下顶栏设置键即收起用户设置');
    assert.equal(settingsDialog.isOpen(), false, '收起原生设置抽屉时不重新弹出设置中心弹窗');
    assert.equal(doc.body.classList.contains('stm-native-drawer-open'), false);
    assert.equal(backBtn.hidden, true, '收起抽屉回到书架首页后自动隐藏返回键');

    // 退出路径 B：重新打开用户设置后，点击左上角「‹ 返回」键收起面板（对话中亦优先收起面板而非误退首页）
    ctx.characterId = 0;
    ctx.characters = [{ avatar: 'zhao.png', name: '赵与同' }];
    userDrawer.toggle.click();
    topbar.refresh();
    assert.equal(userDrawer.content.classList.contains('openDrawer'), true);
    assert.equal(backBtn.title, '收起当前面板');
    backBtn.click();
    assert.equal(userDrawer.content.classList.contains('openDrawer'), false, '点击左上角返回优先收起当前原生抽屉');
    assert.equal(backBtn.title, '返回书架首页', '抽屉收起后恢复为返回书架首页');

    // 退出路径 C：在 TauriTavern 中触发安卓/系统侧滑返回 (popstate)，直接收起原生抽屉
    userDrawer.toggle.click();
    topbar.refresh();
    assert.equal(userDrawer.content.classList.contains('openDrawer'), true);
    tauriListeners.get('popstate')?.({ type: 'popstate' });
    assert.equal(userDrawer.content.classList.contains('openDrawer'), false, 'TT 侧滑返回手势直接关闭原生抽屉');
    assert.equal(doc.body.classList.contains('stm-native-drawer-open'), false);

    // 4. 桌面端常驻锁定 (.pinnedOpen) 侧栏不被误判为临时遮罩抽屉
    leftPinnedDrawer.content.classList.add('openDrawer', 'pinnedOpen');
    leftPinnedDrawer.content.classList.remove('closedDrawer');
    assert.deepEqual(getOpenNativeDrawerIds(), [], 'pinnedOpen 常驻侧栏不阻塞普通返回键');

    // 5. 关闭伴侣外壳时 100% 无损还原人设馆原有内联 top: 64px
    store.update({ shellEnabled: false });
    topbar.refresh();
    assert.equal(personaDrawer.content.style.getPropertyValue('top'), '64px', '关闭伴侣时完整还原宿主原始内联样式');
    assert.equal(personaDrawer.content.style.getPropertyPriority('top'), '');

    ttGuard.destroy();
    topbar.destroy();
    settingsDialog.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.7.7 suite-guard: 新用户零基础一键配齐四件套（预写待命开关）+ 尊重主动卸载与点开重装 + 自动停用旧界面整理 + ?stm_safe=1 与零隐私体检单', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    // 1. 语义化版本号对比与 URL 安全模式参数检测
    assert.equal(compareSemver('1.4.5', '1.4.5'), 0);
    assert.equal(compareSemver('1.3.9', '1.4.5'), -1);
    assert.equal(compareSemver('1.5.0', '1.4.5'), 1);
    assert.equal(compareSemver('1.4.5-beta.1', '1.4.5'), -1);
    assert.equal(isSafeModeRequested({ location: { search: '?stm_safe=1', hash: '' } }), true);
    assert.equal(isSafeModeRequested({ location: { search: '', hash: '#stm_safe=true' } }), true);
    assert.equal(isSafeModeRequested({ location: { search: '?foo=1', hash: '' } }), false);

    // 2. 构造旧版独立《砚台 · 界面整理》残留 DOM 与配置，验证自动无损休眠与样式清理
    const optionsMenu = doc.createElement('div');
    optionsMenu.id = 'options';
    optionsMenu.classList.add('yt-if-menu');
    const optionsContent = doc.createElement('div');
    optionsContent.className = 'options-content';
    const moreWrap = doc.createElement('div');
    moreWrap.id = 'yt-interface-more';
    const morePanel = doc.createElement('div');
    morePanel.id = 'yt-interface-more-panel';
    const rescuedItem = doc.createElement('a');
    rescuedItem.id = 'option_author_note';
    morePanel.append(rescuedItem);
    moreWrap.append(morePanel);
    optionsContent.append(moreWrap);
    optionsMenu.append(optionsContent);
    doc.body.append(optionsMenu);

    const legacyStyle = doc.createElement('style');
    legacyStyle.id = 'yt-interface-active-style';
    doc.head.append(legacyStyle);

    const extBlock = doc.createElement('div');
    extBlock.id = 'extensions_settings';
    extBlock.classList.add('yt-if-extension-column');
    extBlock.style.setProperty('display', 'contents');
    const extChild = doc.createElement('div');
    extChild.classList.add('yt-if-extension-row');
    extChild.style.setProperty('order', '2');
    extBlock.append(extChild);
    doc.body.append(extBlock);

    const extSettings = {
      disabledExtensions: [],
      yantaiInterface: { enabled: true, hiddenTop: ['persona'] },
    };
    const ctx = {
      extensionSettings: extSettings,
      powerUserSettings: { theme: '角色映幕 · 日夜', movingUI: false, blur_strength: 0 },
      getRequestHeaders: () => ({ 'X-CSRF-Token': 'mock-csrf' }),
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const mockRoot = {
      location: { origin: 'http://127.0.0.1:8000', search: '', hash: '' },
      document: doc,
      window: { innerWidth: 390, innerHeight: 844 },
      navigator: {
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) Tauri',
        clipboard: {
          copiedText: '',
          async writeText(txt) {
            this.copiedText = txt;
          },
        },
      },
    };
    const moduleBridge = createModuleBridge({ root: mockRoot, getContext: () => ctx, store });

    // 模拟宿主磁盘上的已安装扩展集合（初始仅安装了 st-mate 与旧版 yantai-interface，4 个配套组件均未安装！）
    const diskExtensions = new Map([
      ['third-party/st-mate', { type: 'local', version: '0.7.7' }],
      ['third-party/yantai-interface', { type: 'local', version: '1.0.2' }],
    ]);
    const installCalls = [];
    const updateCalls = [];
    let reloadCount = 0;

    const mockFetcher = async (url, init = {}) => {
      const href = String(url);
      if (href.endsWith('/api/extensions/discover')) {
        const list = [...diskExtensions.entries()].map(([name, meta]) => ({
          name,
          type: meta.type,
        }));
        return { ok: true, status: 200, json: async () => list };
      }
      if (href.includes('/scripts/extensions/third-party/') && href.endsWith('/manifest.json')) {
        const match = href.match(/third-party\/([^/]+)\/manifest\.json/);
        const folder = match ? decodeURIComponent(match[1]) : '';
        const meta = diskExtensions.get(`third-party/${folder}`);
        if (!meta) return { ok: false, status: 404 };
        return { ok: true, status: 200, json: async () => ({ version: meta.version }) };
      }
      if (href.endsWith('/api/extensions/install')) {
        const body = JSON.parse(init.body || '{}');
        installCalls.push(body);
        const folder = String(body.url).split('/').pop();
        const comp = COMPANION_PLUGINS.find(c => c.folderName === folder);
        diskExtensions.set(`third-party/${folder}`, {
          type: body.global ? 'global' : 'local',
          version: comp?.minVersion || '1.0.0',
        });
        return {
          ok: true,
          status: 200,
          json: async () => ({ folderName: folder, display_name: comp?.displayName || folder }),
        };
      }
      if (href.endsWith('/api/extensions/update')) {
        const body = JSON.parse(init.body || '{}');
        updateCalls.push(body);
        const comp = COMPANION_PLUGINS.find(c => c.folderName === body.extensionName);
        if (comp && diskExtensions.has(`third-party/${comp.folderName}`)) {
          diskExtensions.set(`third-party/${comp.folderName}`, {
            type: body.global ? 'global' : 'local',
            version: comp.minVersion,
          });
        }
        return { ok: true, status: 200, json: async () => ({ shortCommitHash: 'abc1234' }) };
      }
      return { ok: false, status: 404 };
    };

    const toasts = [];
    const coordinator = createSuiteCoordinator({
      root: mockRoot,
      getContext: () => ctx,
      store,
      moduleBridge,
      stmVersion: '0.7.7',
      fetcher: mockFetcher,
      reloadHostExtensions: async () => {
        reloadCount += 1;
        return true;
      },
      notify: (msg, type) => toasts.push({ msg, type }),
    });

    // 3. 新用户首次自动配齐：4 个配套插件全部按序安装，且默认关闭的 echoes/memory 装前已被预写为 false 待命！
    const firstProvision = await coordinator.autoProvisionIfNeeded();
    assert.equal(firstProvision.installed.length, 4, '新用户首次启动应自动补齐全部 4 项砚台配套插件');
    assert.equal(installCalls.length, 4);
    assert.equal(installCalls.every(c => c.global === false && c.branch === 'main'), true);
    assert.equal(reloadCount, 1, '批量安装完成后集中触发一次宿主动态挂载');
    assert.equal(extSettings.jingdu_bookshelf.enabled, true, '角色书架默认预写为开启');
    assert.equal(extSettings['yantai-persona-studio'].enabled, true, '人设馆默认预写为开启');
    assert.equal(extSettings.yantai_echoes.enabled, false, '重Roll助手默认预写为关闭待命（零拦截）');
    assert.equal(extSettings.yantai.controlEnabled, false, '叙事记忆默认预写为关闭待命（零拦截）');
    assert.deepEqual(
      store.get().suiteProvisioned.slice().sort(),
      ['yantai-bookshelf', 'yantai-echoes', 'yantai-memory', 'yantai-persona-studio'],
      'suiteProvisioned 已记录全部 4 个子插件目录',
    );

    // 验证旧版独立《界面整理》已被同步休眠并清理危险 DOM/CSS
    assert.equal(extSettings.yantaiInterface.enabled, false, '自动关闭独立版界面整理内部开关');
    assert.ok(
      extSettings.disabledExtensions.includes('third-party/yantai-interface'),
      '将独立版界面整理加入 disabledExtensions 杜绝下次启动双跑闪退',
    );
    assert.equal(doc.getElementById('yt-interface-active-style'), null, '已移除旧界面整理样式表');
    assert.equal(extBlock.style.getPropertyValue('display'), '', '已清除 #extensions_settings 上的 display:contents');
    assert.equal(extChild.style.getPropertyValue('order'), '', '已清除子项内联 order');
    assert.equal(optionsContent.contains(rescuedItem), true, '三横菜单内的被折叠项已无损救回');

    // 4. 若玩家后续在酒馆扩展栏手动卸载了 yantai-memory：刷新不会强行重装，但在伴侣面板内点开开关即可按需重装并启用！
    diskExtensions.delete('third-party/yantai-memory');
    installCalls.length = 0;

    const secondProvision = await coordinator.autoProvisionIfNeeded();
    assert.equal(secondProvision.installed.length, 0, '尊重玩家主动卸载决定，刷新绝不强行重装');
    assert.equal(coordinator.getCompanionStatus('memory')?.status, 'missing');

    const settingsDialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge,
      suiteCoordinator: coordinator,
      onToggleShell: () => {},
    });
    settingsDialog.open('plugins');
    const dialogRoot = doc.getElementById('stm-settings-dialog');
    const collectText = rootNode => rootNode.findAll(() => true).map(n => n.textContent || '').join(' ');
    const dialogText = collectText(dialogRoot);
    assert.ok(
      dialogText.includes('未安装 · 点开即装'),
      '被卸载子插件在设置中心清晰提示「未安装 · 点开即装」',
    );
    assert.ok(
      dialogText.includes('一键补齐套件'),
      '底部同时提供「一键补齐套件」快捷横幅',
    );

    // 找到「记忆插件」开关并主动拨到开启 -> 自动触发按需重装并同步写为开启！
    const switchCards = dialogRoot.findAll(n => n.classList?.contains('stm-switch-card'));
    const memoryCard = switchCards.find(c => collectText(c).includes('记忆插件'));
    assert.ok(memoryCard, '应渲染记忆插件开关行');
    const memoryCheckbox = memoryCard.querySelector('.stm-switch-input');
    memoryCheckbox.checked = true;
    memoryCheckbox.dispatchEvent({ type: 'change' });
    await new Promise(r => setTimeout(r, 30));

    assert.equal(installCalls.length, 1, '用户在面板内主动打开未装模块时立即按需重装');
    assert.ok(installCalls[0].url.endsWith('/yantai-memory'));
    assert.equal(extSettings.yantai.controlEnabled, true, '主动点开安装后同步将该模块置为开启');

    // 5. 版本水位线检测与一键升级：模拟角色书架停留在旧版 1.3.0 (< 1.4.5)
    diskExtensions.set('third-party/yantai-bookshelf', { type: 'local', version: '1.3.0' });
    await coordinator.audit({ forceManifestCheck: true });
    assert.equal(coordinator.getCompanionStatus('bookshelf')?.status, 'outdated');

    const updateRes = await coordinator.updateOutdatedCompanions();
    assert.deepEqual(updateRes.updated, ['砚台 · 角色书架']);
    assert.equal(updateCalls.length, 1);
    assert.deepEqual(updateCalls[0], { extensionName: 'yantai-bookshelf', global: false });
    assert.equal(coordinator.getCompanionStatus('bookshelf')?.status, 'ready');

    // 6. 零隐私环境排障体检单：确认包含容器、主题与扩展清单，且绝不泄漏任何密钥字段
    ctx.extensionSettings.st_mate.apiStations = [
      { id: 'st1', name: '主力站', secretId: 'sec_super_secret_id_999', apiKey: 'sk-NEVER-LEAK-12345' },
    ];
    const diagRes = await coordinator.copyDiagnosticReport();
    assert.equal(diagRes.ok, true);
    assert.ok(diagRes.report.includes('iOS · TauriTavern (TT) (390x844)'));
    assert.ok(diagRes.report.includes('角色映幕 · 日夜'));
    assert.ok(diagRes.report.includes('砚台 · 角色书架'));
    assert.equal(diagRes.report.includes('sk-NEVER-LEAK-12345'), false, '体检单严禁包含任何密钥字符串');
    assert.equal(diagRes.report.includes('sec_super_secret_id_999'), false, '体检单严禁包含密钥保险箱 ID');
    assert.equal(mockRoot.navigator.clipboard.copiedText, diagRes.report);

    settingsDialog.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.7.8: 原版顶栏模式 (T键变Aa/齿轮保原版/角色页回书架) + 扩展面板置顶横幅与黄金排序 + 底栏一键发图自动开识图与大图瘦身', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    // 1. 构造酒馆原生顶栏 9 大抽屉槽位
    const topBar = doc.createElement('div');
    topBar.id = 'top-bar';
    doc.body.append(topBar);

    const holder = doc.createElement('div');
    holder.id = 'top-settings-holder';
    holder.getBoundingClientRect = () => ({ top: 6, bottom: 54, left: 0, right: 390, width: 390, height: 48 });
    doc.body.append(holder);

    function addNativeDrawer(drawerId, contentId, origTitle = drawerId) {
      const d = doc.createElement('div');
      d.id = drawerId;
      d.className = 'drawer';
      const toggle = doc.createElement('div');
      toggle.className = 'drawer-toggle';
      const icon = doc.createElement('div');
      icon.className = 'drawer-icon closedIcon';
      icon.title = origTitle;
      icon.setAttribute('title', origTitle);
      toggle.append(icon);
      const content = doc.createElement('div');
      content.id = contentId;
      content.className = 'drawer-content closedDrawer';
      toggle.addEventListener('click', () => {
        const opening = !content.classList.contains('openDrawer');
        content.classList.toggle('openDrawer', opening);
        content.classList.toggle('closedDrawer', !opening);
      });
      d.append(toggle, content);
      holder.append(d);
      return { drawer: d, toggle, icon, content };
    }

    addNativeDrawer('ai-config-button', 'left-nav-panel', 'AI Configuration');
    const apiDr = addNativeDrawer('sys-settings-button', 'rm_api_block', 'API Connections');
    const fmtDr = addNativeDrawer('advanced-formatting-button', 'AdvancedFormatting', 'Advanced Formatting');
    const wiDr = addNativeDrawer('WI-SP-button', 'WorldInfo', 'World Info');
    const usrDr = addNativeDrawer('user-settings-button', 'user-settings-block', 'User Settings');
    addNativeDrawer('backgrounds-button', 'Backgrounds', 'Backgrounds');
    const extDr = addNativeDrawer('extensions-settings-button', 'rm_extensions_block', 'Extensions');
    addNativeDrawer('persona-management-button', 'PersonaManagement', 'Persona Management');
    const chrDr = addNativeDrawer('rightNavHolder', 'right-nav-panel', 'Character Management');

    // 2. 在 #rm_extensions_block 内模拟杂乱的原生模块与第三方插件
    const extBlock = doc.createElement('div');
    extBlock.className = 'extensions_block flex-container';
    const extHeader = doc.createElement('div');
    extHeader.className = 'alignitemscenter flex-container wide100p';
    const col1 = doc.createElement('div');
    col1.id = 'extensions_settings';
    const col2 = doc.createElement('div');
    col2.id = 'extensions_settings2';

    const makeExtItem = (id, titleText) => {
      const wrap = doc.createElement('div');
      if (id) wrap.id = id;
      const b = doc.createElement('b');
      b.textContent = titleText;
      wrap.append(b);
      return wrap;
    };

    const weatherNode = makeExtItem('accuweather_container', 'AccuWeather');
    const ttsNode = makeExtItem('tts_container', 'TTS');
    const thirdPartyNode = makeExtItem('little_white_box_settings', '小白X');
    col1.append(weatherNode, ttsNode, thirdPartyNode);

    const qrNode = makeExtItem('qr_container', '快速回复');
    const regexNode = makeExtItem('regex_container', '正则');
    const helperNode = makeExtItem('TH-settings', '酒馆助手');
    const vectorsNode = makeExtItem('vectors_container', '向量存储');
    col2.append(qrNode, regexNode, helperNode, vectorsNode);

    const extrasHr = doc.createElement('hr');
    const extrasRow = makeExtItem('', '(DEPRECATED) Extras API');
    extBlock.append(extHeader, col1, col2, extrasHr, extrasRow);
    extDr.content.append(extBlock);

    // 3. 构造底栏输入框与附件表单 DOM
    const sendForm = doc.createElement('div');
    sendForm.id = 'send_form';
    const fileForm = doc.createElement('form');
    fileForm.id = 'file_form';
    fileForm.className = 'wide100p displayNone';
    const fileAttached = doc.createElement('div');
    fileAttached.className = 'file_attached';
    const fileInput = doc.createElement('input');
    fileInput.id = 'file_form_input';
    fileInput.type = 'file';
    const fileNameSpan = doc.createElement('span');
    fileNameSpan.className = 'file_name';
    const fileSizeSpan = doc.createElement('span');
    fileSizeSpan.className = 'file_size';
    fileAttached.append(fileInput, fileNameSpan, fileSizeSpan);
    fileForm.append(fileAttached);
    const nonQRFormItems = doc.createElement('div');
    nonQRFormItems.id = 'nonQRFormItems';
    nonQRFormItems.getBoundingClientRect = () => ({ left: 0, right: 390, top: 0, bottom: 140, width: 390, height: 140 });
    const leftSendForm = doc.createElement('div');
    leftSendForm.id = 'leftSendForm';
    const sendTextarea = doc.createElement('textarea');
    sendTextarea.id = 'send_textarea';
    sendTextarea.getBoundingClientRect = () => ({ left: 68, right: 350, top: 0, bottom: 140, width: 282, height: 140 });
    const rightSendForm = doc.createElement('div');
    rightSendForm.id = 'rightSendForm';
    nonQRFormItems.append(leftSendForm, sendTextarea, rightSendForm);
    sendForm.append(fileForm, nonQRFormItems);
    doc.body.append(sendForm);

    const inliningCheckbox = doc.createElement('input');
    inliningCheckbox.id = 'openai_media_inlining';
    inliningCheckbox.type = 'checkbox';
    inliningCheckbox.checked = false;
    doc.body.append(inliningCheckbox);

    const ctx = {
      extensionSettings: {},
      chatCompletionSettings: { media_inlining: false },
      mainApi: 'openai',
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'campus_hero.png', name: '陆星河', description: '学长' }],
      chat: [{ name: '陆星河', is_user: false, is_system: false, mes: '发什么表情包呢？' }],
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({ topbarMode: 'rp' }, { silent: true });
    const moduleBridge = createModuleBridge({ root: win, getContext: () => ctx, store });

    const readerDock = createReaderDock({ getContext: () => ctx, store });
    const apiDock = createApiDock({ getContext: () => ctx, store });
    const presetDock = createPresetDock({ getContext: () => ctx, store });
    const charWorldDock = createCharWorldDock({ getContext: () => ctx, store });
    const settingsDialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge,
      onToggleShell: () => {},
    });

    let versionOpenedCount = 0;
    const extTidy = createExtensionsTidy({
      root: { document: doc },
      store,
      stmVersion: '0.7.10',
      onOpenSettings: tabId => settingsDialog.open(tabId),
      onOpenVersion: () => {
        versionOpenedCount += 1;
        settingsDialog.open('version');
      },
    });

    const chatVision = createChatVision({
      root: { document: doc },
      getContext: () => ctx,
      store,
    });

    const topbar = createTopbar({
      getContext: () => ctx,
      store,
      moduleBridge,
      onOpenSettings: () => settingsDialog.open(),
      onToggleCharWorldDock: () => charWorldDock.toggle(),
      onOpenCharWorldTab: tab => {
        readerDock.close();
        apiDock.close();
        presetDock.close();
        charWorldDock.open(tab);
      },
      onCloseCharWorldDock: () => charWorldDock.close(),
      getCharWorldActiveTab: () => charWorldDock.getActiveTab(),
      isCharWorldDockOpen: () => charWorldDock.isOpen(),
      onTogglePresetDock: () => {
        readerDock.close();
        apiDock.close();
        charWorldDock.close();
        presetDock.toggle();
      },
      isPresetDockOpen: () => presetDock.isOpen(),
      onToggleApiDock: () => {
        readerDock.close();
        presetDock.close();
        charWorldDock.close();
        apiDock.toggle();
      },
      isApiDockOpen: () => apiDock.isOpen(),
      onToggleReaderDock: () => {
        apiDock.close();
        presetDock.close();
        charWorldDock.close();
        readerDock.toggle();
      },
      isReaderDockOpen: () => readerDock.isOpen(),
      onNativeDrawerOpened: () => {
        readerDock.close();
        apiDock.close();
        presetDock.close();
        charWorldDock.close();
      },
    });

    // === 验证 A：扩展面板置顶横幅大卡片 + 黄金顺序排列 + 低频模块收纳 + 无损还原 ===
    assert.equal(classifyExtensionEntry(regexNode).kind, 'regex');
    assert.equal(classifyExtensionEntry(helperNode).kind, 'helper');
    assert.equal(classifyExtensionEntry(qrNode).kind, 'qr');
    assert.equal(classifyExtensionEntry(thirdPartyNode).kind, 'third_party');
    assert.equal(classifyExtensionEntry(weatherNode).kind, 'low_freq_builtin');

    extTidy.sync();
    const heroCard = doc.getElementById('stm-ext-hero-card');
    assert.ok(heroCard, '扩展面板顶部必须挂载 #stm-ext-hero-card 大横幅');
    assert.equal(extBlock.children[1], heroCard, '横幅必须紧随扩展标题行排在最顶部');
    assert.deepEqual(
      col1.children.map(n => n.id),
      ['regex_container', 'TH-settings', 'qr_container', 'little_white_box_settings'],
      '明面扩展严格按「正则 -> 酒馆助手 -> 快速回复 -> 第三方插件」黄金顺序排列',
    );
    assert.equal(col1.style.getPropertyValue('display'), '', '严禁对 #extensions_settings 设 display:contents');

    const lowFreqDrawer = doc.getElementById('stm-ext-lowfreq-drawer');
    assert.ok(lowFreqDrawer, '低频原生模块统一收进底部折叠夹');
    const lowFreqBody = lowFreqDrawer.querySelector('.stm-ext-lowfreq-body');
    assert.equal(lowFreqBody.hidden, true, '低频收纳夹默认折叠不占首屏高度');
    assert.ok(
      lowFreqBody.contains(weatherNode) &&
        lowFreqBody.contains(vectorsNode) &&
        lowFreqBody.contains(ttsNode) &&
        lowFreqBody.contains(extrasHr) &&
        lowFreqBody.contains(extrasRow),
    );

    // 二次及多次触发 sync() / refreshHeroStatus() 必须 100% 幂等：deprecatedExtras 绝不回流 col1，且 col1 零 DOM 插拔（彻底根治点正则开关 500ms 后列表刷新跳动！）
    let col1Mutations = 0;
    const origInsertBefore = col1.insertBefore.bind(col1);
    const origAppendChild = col1.appendChild.bind(col1);
    col1.insertBefore = (...args) => {
      col1Mutations += 1;
      return origInsertBefore(...args);
    };
    col1.appendChild = (...args) => {
      col1Mutations += 1;
      return origAppendChild(...args);
    };
    extTidy.sync();
    extTidy.sync();
    extTidy.refreshHeroStatus();
    assert.equal(col1Mutations, 0, '连续多次同步时 col1 必须保持 0 次 DOM 节点移动，绝不触发柏宝箱/正则列表重绘');
    assert.deepEqual(
      col1.children.map(n => n.id),
      ['regex_container', 'TH-settings', 'qr_container', 'little_white_box_settings'],
    );
    assert.equal(lowFreqBody.contains(extrasRow), true, 'Extras API 持久留在低频收纳夹内绝不回流');

    // 验证横幅状态胶囊反映「流畅渲染优化中」、副按钮为「检查更新」直达版本页、主按钮精简为「设置中心」
    const heroChip = heroCard.querySelector('.stm-ext-hero-chip');
    assert.equal(heroChip.textContent, 'v0.7.10 · 流畅渲染优化中');
    const heroModeBtn = heroCard.querySelector('.stm-ext-hero-mode-btn');
    assert.equal(heroModeBtn.textContent, '检查更新');
    const heroOpenBtn = heroCard.querySelector('.stm-ext-hero-open-btn');
    assert.ok(heroOpenBtn.innerHTML.includes('设置中心') && !heroOpenBtn.innerHTML.includes('打开设置中心'));
    heroModeBtn.click();
    assert.equal(versionOpenedCount, 1, '点击横幅「检查更新」应直达版本与更新子页');
    settingsDialog.close();
    store.update({ modules: { turbo: false } });
    extTidy.refreshHeroStatus();
    assert.equal(heroChip.textContent, 'v0.7.10 · 伴侣运行中');
    store.update({ modules: { turbo: true }, topbarMode: 'native' });

    // === 验证 B：原版顶栏模式 (topbarMode === 'native') 图标接管映射 ===
    topbar.refresh();
    readerDock.refresh();
    assert.equal(doc.body.classList.contains('stm-native-topbar'), true, 'body 挂载 stm-native-topbar');
    assert.equal(doc.getElementById('stm-topbar').hidden, true, '原版顶栏模式下隐藏 .stm-topbar');
    assert.equal(
      doc.documentElement.style.getPropertyValue('--stm-native-bar-offset'),
      '54px',
      '精准测量原版胶囊顶栏底边坐标供四大下拉面板贴边展开',
    );
    assert.equal(fmtDr.icon.title, 'Advanced Formatting', '原版高级格式图标保持原生标题与功能归还原版');

    // 点击原版第 3 个图标 (#advanced-formatting-button) -> 直接放行原生高级格式（推理格式化/自动解析）！
    fmtDr.toggle.click();
    assert.equal(readerDock.isOpen(), false, '点原生高级格式不劫持到排版面板');
    assert.equal(fmtDr.content.classList.contains('openDrawer'), true, '完整保留原生高级格式面板可直达');
    fmtDr.toggle.click();

    // 独立挂载在「背景图」与「扩展管理」之间的伴侣 Aa 图标 (#stm-native-reader-button) -> 打开排版与背景抽屉！
    const readerBtnDr = doc.getElementById('stm-native-reader-button');
    assert.ok(readerBtnDr, '原版顶栏模式下在顶栏中注入独立 Aa 排版与背景按钮');
    const readerToggle = readerBtnDr.querySelector('.drawer-toggle');
    readerToggle.click();
    assert.equal(readerDock.isOpen(), true, '点击独立 Aa 图标直接呼出页面排版与背景面板');
    assert.equal(readerToggle.classList.contains('stm-native-icon-active'), true);

    // 点击原版插头 (#sys-settings-button) -> 收起 Aa 并打开伴侣 API 工作台
    apiDr.toggle.click();
    assert.equal(readerDock.isOpen(), false);
    assert.equal(apiDock.isOpen(), true, '点击原版插头呼出 API 与模型工作台');

    // 点击原版书本 (#WI-SP-button) -> 打开清爽世界书页签；点击最右角色 (#rightNavHolder) -> 切到角色档案页签且带「回书架」按钮！
    wiDr.toggle.click();
    assert.equal(apiDock.isOpen(), false);
    assert.equal(charWorldDock.isOpen(), true);
    assert.equal(charWorldDock.getActiveTab(), 'world', '点击书本直达清爽世界书页签');

    chrDr.toggle.click();
    assert.equal(charWorldDock.isOpen(), true);
    assert.equal(charWorldDock.getActiveTab(), 'char', '点击双人角色切至角色档案页签');
    assert.ok(
      doc.getElementById('stm-char-world-dock').querySelector('.stm-cw-home-btn'),
      '原版顶栏模式下角色档案页头部自动补齐「回书架」快捷钮',
    );

    // 点击原版齿轮 (#user-settings-button) -> 自动收起伴侣面板并保持原生美化主题面板正常展开！
    usrDr.toggle.click();
    assert.equal(charWorldDock.isOpen(), false, '点齿轮前自动收起伴侣下拉面板防叠层');
    assert.equal(usrDr.content.classList.contains('openDrawer'), true, '齿轮完整保留原版用户设置/美化主题功能');
    usrDr.toggle.click();

    // 关闭扩展面板净化开关时 100% 归位原始 DOM
    store.update({ tidy: { tidyExtensionsPanel: false } });
    extTidy.sync();
    assert.equal(doc.getElementById('stm-ext-lowfreq-drawer'), null, '关闭净化后移除低频收纳夹');
    assert.deepEqual(
      col2.children.map(n => n.id),
      ['qr_container', 'regex_container', 'TH-settings', 'vectors_container'],
      '关闭净化后 col2 所有条目按原始顺序 100% 归位',
    );

    // === 验证 C：底栏输入框右下角半透明发图微标 + 自动开启 media_inlining + 大图压缩判断 ===
    chatVision.refresh();
    const imgBtn = doc.getElementById('stm-send-image-btn');
    assert.ok(imgBtn && !imgBtn.hidden, '活跃对话中挂载一键发图微标');
    assert.equal(imgBtn.parentNode, nonQRFormItems, '发图微标直接悬浮于 #nonQRFormItems 内，零挤占 #leftSendForm 宽度');
    assert.equal(leftSendForm.children.length, 0, '左侧栏保持 100% 原样零多余图标');
    assert.equal(
      imgBtn.style.getPropertyValue('--stm-img-btn-right'),
      '50px',
      '精准贴合 #send_textarea 右边内侧 (390 - 350 + 10 = 50px)',
    );
    assert.equal(
      imgBtn.style.getPropertyValue('--stm-img-btn-bottom'),
      '6px',
      '多行输入框撑高至 140px 时始终锁死在最后一行右下角 (bottom: 6px)',
    );

    assert.equal(
      shouldCompressImageFile({ name: 'meme.gif', type: 'image/gif', size: 1024 * 1024 }),
      false,
      'GIF 动图表情包严格跳过静态重编码以保留动画',
    );
    assert.equal(
      shouldCompressImageFile({ name: 'small_sticker.png', type: 'image/png', size: 80 * 1024 }),
      false,
      '小体积表情包保持原图零损画质',
    );
    assert.equal(
      shouldCompressImageFile({ name: 'camera_photo.jpg', type: 'image/jpeg', size: 4 * 1024 * 1024 }),
      true,
      '手机超大原图触发瘦身防反代 413 报错',
    );

    // 模拟玩家选择/粘贴一张表情包图片
    const stickerFile = new File([new Uint8Array([137, 80, 78, 71])], 'cat_hug.png', {
      type: 'image/png',
      lastModified: 1700000000000,
    });
    const attached = await chatVision.processAndAttachImages([stickerFile]);
    assert.equal(attached.length, 1);
    assert.equal(ctx.chatCompletionSettings.media_inlining, true, '发图时自动帮玩家开启 oai_settings.media_inlining');
    assert.equal(inliningCheckbox.checked, true, '同步勾选 #openai_media_inlining 复选框');
    assert.equal(fileForm.classList.contains('displayNone'), false, '自动点亮输入框上方的附件预览条');
    assert.equal(fileNameSpan.textContent, 'cat_hug.png');
    assert.equal(Array.from(fileInput.files).length, 1);
    assert.equal(imgBtn.classList.contains('has-attachment'), true, '已附带图片时微标点亮提示');
    fileForm.dispatchEvent({ type: 'reset' });
    assert.equal(imgBtn.classList.contains('has-attachment'), false, '清空附件后微标恢复低调半透明态');

    // 验证输入框智能避让：空框无额外留白 -> 单行短字右侧避让 -> 多行/语音长段切 34px 独立底槽防末尾改错字误触 -> 清空还原
    const sendTextareaEl = doc.getElementById('send_textarea');
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-right'), false, '空输入框零额外右留白');
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-bottom'), false, '空输入框零额外底留白');

    sendTextareaEl.value = '你好呀';
    sendTextareaEl.scrollHeight = 38;
    const origTaRect = sendTextareaEl.getBoundingClientRect;
    sendTextareaEl.getBoundingClientRect = () => ({ left: 40, right: 350, top: 0, bottom: 38, width: 310, height: 38 });
    sendTextareaEl.dispatchEvent({ type: 'input' });
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-right'), true, '单行短文本右侧自动留出图标安全距');
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-bottom'), false, '单行短文本不撑高底槽');

    sendTextareaEl.value = '老大！语音输入特别长的一段话，如果末尾要改错字的话，千万不要和上传图片图标重叠呀！';
    sendTextareaEl.scrollHeight = 112;
    sendTextareaEl.getBoundingClientRect = origTaRect;
    sendTextareaEl.dispatchEvent({ type: 'input' });
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-bottom'), true, '多行/长文本自动启用 34px 专属底槽，末尾文字彻底高于图标零重叠');
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-right'), false, '多行态恢复整行满宽显示');

    // 临界字数防抖动回归（如 17 字在去掉右留白后缩回 1 行高度时，绝不回弹震荡）
    sendTextareaEl.value = '腊八快乐腊肉八快乐腊腊八快乐腊八快';
    sendTextareaEl.scrollHeight = 66;
    sendTextareaEl.getBoundingClientRect = () => ({ left: 40, right: 350, top: 0, bottom: 66, width: 310, height: 66 });
    sendTextareaEl.dispatchEvent({ type: 'input' });
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-bottom'), true, '17 字临界字数保持底槽稳态绝不回弹闪动');
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-right'), false);

    // 删至极短单行（<= 4 字）时平稳退回单行右留白态
    sendTextareaEl.value = '腊八';
    sendTextareaEl.scrollHeight = 66;
    sendTextareaEl.dispatchEvent({ type: 'input' });
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-bottom'), false, '删至极短单行平滑收回底槽');
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-right'), true);

    sendTextareaEl.value = '';
    sendTextareaEl.scrollHeight = 38;
    sendTextareaEl.getBoundingClientRect = origTaRect;
    sendTextareaEl.dispatchEvent({ type: 'input' });
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-bottom'), false, '发送/清空后立刻收回底槽');
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-right'), false, '发送/清空后立刻收回右留白');

    // 纯文字 RP 玩家关闭发图开关后，底栏按钮立即彻底移除零残留
    sendTextareaEl.value = '一行文字\n二行文字';
    sendTextareaEl.dispatchEvent({ type: 'input' });
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-bottom'), true);
    store.update({ chatImageButton: false });
    chatVision.refresh();
    assert.equal(doc.getElementById('stm-send-image-btn'), null, '关闭发图开关后彻底移除底栏图片按钮');
    assert.equal(sendTextareaEl.classList.contains('stm-vision-pad-bottom'), false, '关闭发图开关同步清理输入框底槽类');

    chatVision.destroy();
    extTidy.destroy();
    topbar.destroy();
    charWorldDock.destroy();
    presetDock.destroy();
    apiDock.destroy();
    readerDock.destroy();
    settingsDialog.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.8.0 settings overhaul: SillyTavern 伴侣权威命名 + 双卡顶栏选单与指南 + 界面整理魔法棒收纳二级页 + 酒馆助手一键代装 + 四大核心面板原版直达与独立开关 + 升级自动同步子插件 + ? 气泡防截断', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const cssSource = fs.readFileSync(
      path.resolve('integrated-suite/st-mate/style.css'),
      'utf8',
    );
    assert.match(
      cssSource,
      /\.stm-settings-group\s*\{[^}]*flex-shrink:\s*0/s,
      '.stm-settings-group 必须设置 flex-shrink: 0 杜绝弹窗满高时挤压截断 ? 说明文字',
    );
    assert.match(
      cssSource,
      /\.stm-switch-card\.is-compact,\s*\.stm-shortcut-item\.is-compact\s*\{[^}]*overflow:\s*visible/s,
      '紧凑开关卡片必须使用 overflow: visible 确保 ? 说明完整撑开',
    );

    const holder = doc.getElementById('top-settings-holder');
    function mountDrawer(drawerId, contentId) {
      const d = doc.createElement('div');
      d.id = drawerId;
      d.className = 'drawer';
      const toggle = doc.createElement('div');
      toggle.className = 'drawer-toggle';
      const content = doc.createElement('div');
      content.id = contentId;
      content.className = 'drawer-content closedDrawer';
      toggle.addEventListener('click', () => {
        const opening = !content.classList.contains('openDrawer');
        content.classList.toggle('openDrawer', opening);
        content.classList.toggle('closedDrawer', !opening);
      });
      d.append(toggle, content);
      holder.append(d);
      return { drawer: d, toggle, content };
    }

    const aiDr = mountDrawer('ai-config-button', 'left-nav-panel');
    const apiDr = mountDrawer('sys-settings-button', 'rm_api_block');
    const wiDr = mountDrawer('WI-SP-button', 'WorldInfo');
    const chrDr = mountDrawer('rightNavHolder', 'right-nav-panel');
    mountDrawer('persona-management-button', 'PersonaManagement');

    const col1 = doc.createElement('div');
    col1.id = 'extensions_settings';
    doc.body.append(col1);

    // 构造底栏魔法棒菜单 (#extensionsMenu)，放入第三方按钮与内置容器按钮
    const wandMenu = doc.getElementById('extensionsMenu');
    const wandItemA = doc.createElement('div');
    wandItemA.id = 'wand_third_party_btn';
    wandItemA.className = 'list-group-item';
    const wandSpanA = doc.createElement('span');
    wandSpanA.textContent = '小手机工具箱';
    wandItemA.append(wandSpanA);

    const wandWrapB = doc.createElement('div');
    wandWrapB.id = 'sd_wand_container';
    wandWrapB.className = 'extension_container';
    const wandItemB = doc.createElement('div');
    wandItemB.className = 'list-group-item';
    wandItemB.textContent = '生成图片';
    wandWrapB.append(wandItemB);
    wandMenu.append(wandItemA, wandWrapB);

    const diskExtensions = new Map([
      ['third-party/st-mate', { type: 'local', version: '0.8.0' }],
      ['third-party/yantai-bookshelf', { type: 'local', version: '1.5.10', isUpToDate: false }],
      ['third-party/yantai-persona-studio', { type: 'local', version: '1.2.5', isUpToDate: true }],
      ['third-party/yantai-echoes', { type: 'local', version: '1.1.0', isUpToDate: true }],
      ['third-party/yantai-memory', { type: 'local', version: '0.4.3', isUpToDate: true }],
    ]);
    const installCalls = [];
    const versionCalls = [];
    const updateCalls = [];

    const mockFetcher = async (url, init = {}) => {
      const href = String(url);
      if (href.endsWith('/api/extensions/discover')) {
        return {
          ok: true,
          status: 200,
          json: async () =>
            [...diskExtensions.entries()].map(([name, meta]) => ({ name, type: meta.type })),
        };
      }
      if (href.includes('/scripts/extensions/third-party/') && href.endsWith('/manifest.json')) {
        const m = href.match(/third-party\/([^/]+)\/manifest\.json/);
        const folder = m ? decodeURIComponent(m[1]) : '';
        const meta = diskExtensions.get(`third-party/${folder}`);
        if (!meta) return { ok: false, status: 404 };
        return { ok: true, status: 200, json: async () => ({ version: meta.version }) };
      }
      if (href.endsWith('/api/extensions/version')) {
        const body = JSON.parse(init.body || '{}');
        versionCalls.push(body.extensionName);
        const meta = diskExtensions.get(`third-party/${body.extensionName}`);
        return {
          ok: true,
          status: 200,
          json: async () => ({ isUpToDate: meta?.isUpToDate !== false }),
        };
      }
      if (href.endsWith('/api/extensions/update')) {
        const body = JSON.parse(init.body || '{}');
        updateCalls.push(body.extensionName);
        const meta = diskExtensions.get(`third-party/${body.extensionName}`);
        if (meta) meta.isUpToDate = true;
        return { ok: true, status: 200, json: async () => ({ shortCommitHash: 'def5678' }) };
      }
      if (href.endsWith('/api/extensions/install')) {
        const body = JSON.parse(init.body || '{}');
        installCalls.push(body);
        const folder = String(body.url).split('/').pop();
        diskExtensions.set(`third-party/${folder}`, {
          type: 'local',
          version: '4.11.3',
          isUpToDate: true,
        });
        return { ok: true, status: 200, json: async () => ({ folderName: folder }) };
      }
      return { ok: false, status: 404 };
    };

    const ctx = {
      extensionSettings: {
        disabledExtensions: [],
        st_mate: {
          suiteSync: { lastCheckedVersion: '0.7.10', lastCheckedAt: 1000 },
        },
      },
      mainApi: 'openai',
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'shen.png', name: '沈清晏', description: '设定' }],
      chat: [{ name: '沈清晏', is_user: false, mes: '早安' }],
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({ topbarMode: 'rp' }, { silent: true });
    const moduleBridge = createModuleBridge({ root: win, getContext: () => ctx, store });

    let memoryPanelOpened = false;
    moduleBridge.registry.modules.set('yantai-memory', {
      id: 'yantai-memory',
      version: '0.4.3',
      inspect: () => ({ enabled: store.get().modules.memory }),
      setEnabled: async () => true,
      open: () => {
        memoryPanelOpened = true;
      },
    });

    const coordinator = createSuiteCoordinator({
      root: { document: doc, location: { href: 'http://localhost:8000/' } },
      getContext: () => ctx,
      store,
      moduleBridge,
      stmVersion: '0.8.0',
      fetcher: mockFetcher,
      reloadHostExtensions: async () => true,
    });

    // 1. 伴侣从 v0.7.10 升级至 v0.8.0 时：自动静默巡检远端 git 并把落后的 yantai-bookshelf 拉到最新！
    const prov = await coordinator.autoProvisionIfNeeded();
    assert.equal(versionCalls.length, 4, '伴侣版本升级后自动巡检全部已装子插件远端状态');
    assert.deepEqual(prov.updated, ['砚台 · 角色书架'], '自动将远端有更新的角色书架静默拉到最新');
    assert.deepEqual(updateCalls, ['yantai-bookshelf']);
    assert.equal(store.get().suiteSync.lastCheckedVersion, '0.8.0');

    const apiDock = createApiDock({ getContext: () => ctx, store });
    const charWorldDock = createCharWorldDock({ getContext: () => ctx, store });
    const extTidy = createExtensionsTidy({ root: { document: doc }, store, stmVersion: '0.8.0' });
    let personaEntered = 0;

    const settingsDialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge,
      suiteCoordinator: coordinator,
      stmVersion: '0.8.0',
      onToggleShell: async val => store.update({ shellEnabled: val }),
      onOpenPersonaStudio: () => {
        personaEntered += 1;
      },
    });
    settingsDialog.installFallbackEntries();
    extTidy.sync();

    // 2. 打开设置中心：验证权威命名、右上角无「切回原生酒馆」按钮、双页签文案与无版本号纯净列表
    settingsDialog.open('modules');
    const dlg = doc.getElementById('stm-settings-dialog');
    const collectText = rootNode => rootNode.findAll(() => true).map(n => n.textContent || '').join(' ');
    assert.equal(dlg.querySelector('.stm-dialog-title')?.textContent, 'SillyTavern 伴侣');
    assert.equal(
      dlg.querySelector('.stm-dialog-header-actions')?.findAll(n => n.tagName === 'BUTTON').length,
      1,
      '未传 onOpenGuide 时右上角仅保留关闭 × 钮，无劝退式切回原生按钮',
    );
    const tabLabels = dlg.findAll(n => n.classList.contains('stm-tab-btn')).map(b => collectText(b).trim());
    assert.deepEqual(tabLabels, ['体验优化', '配套组件', '原生面板', '设置']);

    const choiceCards = dlg.findAll(n => n.classList.contains('stm-topbar-choice-card'));
    assert.equal(choiceCards.length, 2, '对话顶栏样式采用双卡可视化单选');
    assert.ok(collectText(choiceCards[0]).includes('保留原版美化'));
    assert.ok(collectText(choiceCards[1]).includes('极简沉浸，快捷进出'));

    // 点击伴侣顶栏右上角 ? 展开新手寻路指南，且不改变顶栏选中态
    choiceCards[1].querySelector('.stm-help-btn').click();
    assert.equal(store.get().topbarMode, 'rp');
    assert.ok(dlg.querySelector('.stm-switch-help-pop.is-guide'), '展开伴侣顶栏新手寻路指南');

    // 切至「配套组件」页签验证配套组件列表与快捷操作
    settingsDialog.open('components');
    const pluginsText = collectText(dlg.querySelector('.stm-dialog-body'));
    const pluginSwitchTitles = dlg
      .querySelector('.stm-dialog-body')
      .findAll(n => n.classList.contains('stm-switch-title'))
      .map(n => n.textContent);
    assert.equal(/v1\.1\.6|v0\.4\.0|v1\.0\.4|v1\.4\.5/.test(pluginsText), false, '配套组件列表不再显示任何子插件版本号');
    assert.deepEqual(pluginSwitchTitles, [
      '角色卡库',
      '存档管理',
      '界面整理与低频收纳',
      '角色卡展示首页',
      '人设系统',
      '记忆插件',
      '替笔（AI 扮演 User）',
      '重Roll回看加强',
      '候场小游戏',
      '背景音乐',
    ]);

    // 验证「人设系统 -> 进入」与「记忆插件 -> 设置」内联按钮
    const inlineBtns = dlg.findAll(n => n.classList.contains('stm-row-inline-btn'));
    const enterPersonaBtn = inlineBtns.find(b => b.textContent === '进入');
    assert.ok(enterPersonaBtn, '人设系统开启时展示「进入」按钮');
    enterPersonaBtn.click();
    assert.equal(personaEntered, 1, '点「进入」直达人设工作台');
    assert.equal(settingsDialog.isOpen(), false);

    settingsDialog.open('components');
    const memSetBtn = dlg
      .findAll(n => n.classList.contains('stm-switch-card'))
      .find(c => collectText(c).includes('记忆插件'))
      ?.querySelector('.stm-row-inline-btn');
    assert.ok(memSetBtn && memSetBtn.textContent === '设置');
    memSetBtn.click();
    assert.equal(memoryPanelOpened, true, '点记忆插件「设置」直接打开记忆面板');

    // 3. 在「配套组件」进入「界面整理与低频收纳 -> 设置」二级页，验证魔法棒入口隐藏与恢复
    settingsDialog.open('components');
    const tidySetBtn = dlg
      .findAll(n => n.classList.contains('stm-switch-card'))
      .find(c => collectText(c).includes('界面整理与低频收纳'))
      ?.querySelector('.stm-row-inline-btn');
    tidySetBtn.click();
    assert.equal(dlg.querySelector('.stm-tabs').hidden, true, '进入二级页时自动收起顶栏双页签');
    const discovered = discoverWandEntries(doc);
    assert.equal(discovered.length, 2, '自动识别魔法棒内的 2 项外部入口且排除伴侣自身入口');

    const wandCardB = dlg
      .findAll(n => n.classList.contains('stm-switch-card'))
      .find(c => collectText(c).includes('生成图片'));
    const wandInputB = wandCardB.querySelector('.stm-switch-input');
    wandInputB.checked = false;
    wandInputB.dispatchEvent({ type: 'change' });
    extTidy.sync();
    assert.equal(wandItemB.classList.contains('stm-wand-hidden'), true, '取消勾选后隐藏该魔法棒入口');
    assert.equal(wandWrapB.classList.contains('stm-wand-wrap-empty'), true, '外层空容器一并隐藏零留白');

    dlg.querySelector('.stm-subview-back-btn').click();
    assert.equal(dlg.querySelector('.stm-tabs').hidden, false, '点返回回到扩展功能主页');

    // 4. 切至「原生与设置」页签：验证未装《酒馆助手》时一键代装 + 四大核心面板「进入原版 / 独立开关」
    await coordinator.audit();
    assert.equal(coordinator.getTavernHelperStatus().status, 'missing', '初始准确识别未安装酒馆助手');
    settingsDialog.open('native');

    const installHelperBtn = dlg.querySelector('.stm-helper-install-btn');
    assert.ok(installHelperBtn, '未装酒馆助手时在扩展程序行醒目展示一键安装按钮');
    assert.match(installHelperBtn.textContent, /未装酒馆助手/);
    installHelperBtn.click();
    await new Promise(r => setTimeout(r, 30));
    assert.equal(installCalls.length, 1);
    assert.equal(installCalls[0].url, 'https://github.com/N0VI028/JS-Slash-Runner');
    assert.equal(coordinator.getTavernHelperStatus().status, 'ready', '一键安装后酒馆助手状态变为 ready');
    assert.equal(dlg.querySelector('.stm-helper-install-btn'), null, '装好后自动收起安装提示按钮');

    // 验证 4 行「左点进入原版 · 右切开关」：点击「预设 · 进入原版」打开原生抽屉且不关掉 presets 开关！
    const takeoverRows = dlg.findAll(n => n.classList.contains('stm-takeover-row'));
    assert.equal(takeoverRows.length, 4);
    takeoverRows[0].querySelector('.stm-native-jump-zone').click();
    assert.equal(aiDr.content.classList.contains('openDrawer'), true, '点左侧区域直接打开酒馆原生预设抽屉');
    assert.equal(store.get().modules.presets, true, '点进入原版绝不误关伴侣预设馆开关');
    aiDr.toggle.click();

    // 验证单独关掉「世界书」开关：角色卡仍走伴侣档案页，而点世界书页签直达原生世界书抽屉！
    settingsDialog.open('native');
    const wbToggle = dlg
      .findAll(n => n.classList.contains('stm-takeover-row'))[3]
      .querySelector('.stm-switch-input');
    wbToggle.checked = false;
    wbToggle.dispatchEvent({ type: 'change' });
    assert.equal(store.get().modules.charCard, true);
    assert.equal(store.get().modules.worldBook, false);
    settingsDialog.close();

    charWorldDock.open('char');
    assert.equal(charWorldDock.isOpen(), true, '角色卡开关仍开启，正常打开伴侣角色档案');
    doc.getElementById('stm-char-world-dock').findAll(n => n.classList.contains('stm-cw-tab-btn'))[1].click();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(charWorldDock.isOpen(), false, '世界书开关关闭时点世界书页签自动收起伴侣面板');
    assert.equal(wiDr.content.classList.contains('openDrawer'), true, '无缝转跳打开原生世界书抽屉');
    wiDr.toggle.click();

    // 验证单独关掉「API」开关：apiDock.open() 自动回退打开原生 API 插头抽屉！
    store.update({ modules: { api: false } });
    apiDock.open();
    assert.equal(apiDock.isOpen(), false);
    assert.equal(apiDr.content.classList.contains('openDrawer'), true, 'API 开关关闭后直达原生插头抽屉');

    extTidy.destroy();
    charWorldDock.destroy();
    apiDock.destroy();
    settingsDialog.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.8.1 suite polish: ☰ 三横菜单人话重排 + 角色档案多封面图库与随机轮换 + Apple 轻薄卡片流双主题启用', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const { createAtmosphere } = await import('../src/shell/atmosphere.js');
    const {
      COMPANION_THEME_DAY_NAME,
      COMPANION_THEME_NIGHT_NAME,
      applyCompanionTheme,
      syncActiveCompanionThemeOnBoot,
    } = await import('../src/core/companion-kit.js');
    const {
      deleteCharacterGalleryItem,
      readCharacterCoverGallery,
      uploadCharacterGalleryFiles,
      writeCharacterCoverGallery,
    } = await import('../src/modules/char-world-backend.js');

    // 1. 验证底栏「☰ 三横菜单」人话改名与黄金排序（重新生成/续写置顶 -> 分割线 -> 开启新对话/保存/存档管理/批量删除/退出）及无损还原
    const optionsWrap = doc.createElement('div');
    optionsWrap.id = 'options';
    const optionsContent = doc.createElement('div');
    optionsContent.className = 'options-content';

    const makeOptionItem = (id, origText) => {
      const a = doc.createElement('a');
      a.id = id;
      const sp = doc.createElement('span');
      sp.textContent = origText;
      sp.setAttribute('data-i18n', origText);
      a.append(sp);
      return { a, sp };
    };

    const optAn = makeOptionItem('option_toggle_AN', '作者注释');
    const optBookmark = makeOptionItem('option_new_bookmark', '保存检查点');
    const origHr = doc.createElement('hr');
    const optNewChat = makeOptionItem('option_start_new_chat', '开始新聊天');
    const optClose = makeOptionItem('option_close_chat', '关闭聊天');
    const optManage = makeOptionItem('option_select_chat', '管理聊天文件');
    const optDelete = makeOptionItem('option_delete_mes', '删除消息');
    const optRegen = makeOptionItem('option_regenerate', '重新生成');
    const optCont = makeOptionItem('option_continue', '续写');

    optionsContent.append(
      optAn.a,
      optBookmark.a,
      origHr,
      optNewChat.a,
      optClose.a,
      optManage.a,
      optDelete.a,
      optRegen.a,
      optCont.a,
    );
    optionsWrap.append(optionsContent);
    doc.body.append(optionsWrap);

    const ctx = {
      extensionSettings: {},
      powerUserSettings: { theme: '默认主题' },
      mainApi: 'openai',
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'song.png', name: '宋仲庭', description: '高干设定' }],
      chat: [{ name: '宋仲庭', is_user: false, mes: '雪停了。' }],
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const atmosphere = createAtmosphere({
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
    });
    atmosphere.refresh();

    const visibleKids = optionsContent.children.filter(
      n => !n.classList?.contains?.('stm-options-hr-hidden'),
    );
    assert.deepEqual(
      visibleKids.map(n =>
        n.tagName === 'HR'
          ? '---'
          : n.classList?.contains?.('stm-options-more')
            ? 'stm-options-more'
            : n.querySelector('span')?.textContent || n.className,
      ),
      [
        '开启新对话',
        '保存',
        '存档管理',
        '批量删除',
        '退出',
        'stm-options-more',
        '---',
        '续写',
        '重新生成',
      ],
      '三横菜单严格按「会话主项 -> 更多原生工具 -> 分割线 -> 续写 -> 重新生成（置底贴近 ☰ 按钮）」排列',
    );

    // 关闭 optimizeOptionsMenu 开关后，100% 恢复原有机翻文案与节点顺序
    store.update({ tidy: { optimizeOptionsMenu: false, foldOptionsMenu: false } });
    atmosphere.refresh();
    assert.equal(optBookmark.sp.textContent, '保存检查点');
    assert.equal(optManage.sp.textContent, '管理聊天文件');
    assert.equal(optClose.sp.textContent, '关闭聊天');
    assert.equal(origHr.classList.contains('stm-options-hr-hidden'), false);
    assert.equal(optionsContent.children[0], optAn.a, '恢复原始首项位置');

    // 2. 验证角色档案「多张角色图上传 + 焦点滑杆 + 回首页随机轮换 + 删除」全链路
    const uploadedPayloads = [];
    const deletedPaths = [];
    const savedThemes = [];
    const savedPresets = [];

    const themeSelect = doc.createElement('select');
    themeSelect.id = 'themes';
    doc.body.append(themeSelect);

    const presetSelect = doc.createElement('select');
    presetSelect.id = 'settings_preset_openai';
    const baseOpt = doc.createElement('option');
    baseOpt.value = '0';
    baseOpt.textContent = 'Default';
    presetSelect.append(baseOpt);
    presetSelect.value = '0';
    doc.body.append(presetSelect);

    const mockFetch = async (url, init = {}) => {
      const href = String(url);
      if (href.endsWith('/api/images/upload')) {
        const body = JSON.parse(init.body || '{}');
        uploadedPayloads.push(body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            path: `user/images/_yantai_covers/${body.filename}.${body.format}`,
          }),
        };
      }
      if (href.endsWith('/api/images/delete')) {
        const body = JSON.parse(init.body || '{}');
        deletedPaths.push(body.path);
        return { ok: true, status: 200 };
      }
      if (href.endsWith('/api/themes/save')) {
        const body = JSON.parse(init.body || '{}');
        savedThemes.push(body);
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      if (href.endsWith('/api/presets/save')) {
        const body = JSON.parse(init.body || '{}');
        savedPresets.push(body);
        return { ok: true, status: 200, json: async () => ({ name: body.name }) };
      }
      return { ok: false, status: 404 };
    };

    const file1 = new File([new Uint8Array([137, 80, 78, 71])], 'snow_suit.png', { type: 'image/png' });
    const file2 = new File([new Uint8Array([255, 216, 255])], 'office_night.jpg', { type: 'image/jpeg' });
    const uploadRes = await uploadCharacterGalleryFiles([file1, file2], {
      getContext: () => ctx,
      avatar: 'song.png',
      fetchImpl: mockFetch,
    });
    assert.equal(uploadRes.added.length, 2, '支持一次选择上传多张角色图');
    assert.equal(uploadedPayloads.length, 2);
    assert.equal(uploadedPayloads[0].ch_name, '_yantai_covers');

    const galAfterAdd = readCharacterCoverGallery(ctx, 'song.png');
    assert.equal(galAfterAdd.items.length, 2);
    assert.equal(galAfterAdd.randomCover, true, '首次添加备用角色图后自动开启回书架随机轮换');

    writeCharacterCoverGallery(ctx, 'song.png', { primaryCrop: { x: 42, y: 18 } });
    assert.deepEqual(ctx.extensionSettings.jingdu_bookshelf.crops['char:song.png'], { x: 42, y: 18 });

    await deleteCharacterGalleryItem(galAfterAdd.items[0].id, {
      getContext: () => ctx,
      avatar: 'song.png',
      fetchImpl: mockFetch,
    });
    assert.equal(deletedPaths.length, 1, '删除备用角色图时同步通知服务端清理磁盘图片');
    assert.equal(readCharacterCoverGallery(ctx, 'song.png').items.length, 1);

    // 验证角色档案 UI 渲染出「换图 (2)」按钮且点击展开多图库与随机轮换开关
    const charWorldDock = createCharWorldDock({ getContext: () => ctx, store });
    charWorldDock.open('char');
    const cwRoot = doc.getElementById('stm-char-world-dock');
    const coverTrigger = cwRoot.querySelector('.stm-cw-cover-trigger');
    assert.ok(coverTrigger, '角色名改名按钮旁呈现「换图」入口');
    assert.match(coverTrigger.children.map(c => c.textContent).join(''), /换图 \(2\)/);
    coverTrigger.click();
    assert.ok(cwRoot.querySelector('.stm-cw-cover-studio'), '点击换图展开封面与多图库工作台');
    assert.equal(
      cwRoot.findAll(n => n.classList.contains('stm-cw-cover-thumb')).length,
      2,
      '展示原卡图 + 1 张备用图缩略卡',
    );

    // 3. 验证「启用伴侣主题」（静夜 / 浅昼 · 零算力光学微透玻璃 + 正中版心 + 银灰调 + 电脑端不残留白底变量）
    doc.documentElement.style.setProperty('--SmartThemeBlurTintColor', 'rgba(255, 255, 255, 1)');
    const nightRes = await applyCompanionTheme('night', {
      getContext: () => ctx,
      fetchImpl: mockFetch,
      doc,
      powerUserModule: {
        power_user: {},
        applyPowerUserSettings() {
          // 模拟酒馆 power-user.js 无参调用 applyThemeColor() 不刷新 SmartTheme 变量的线上行为
        },
      },
    });
    assert.equal(nightRes.name, COMPANION_THEME_NIGHT_NAME);
    assert.equal(ctx.powerUserSettings.theme, COMPANION_THEME_NIGHT_NAME);
    assert.equal(themeSelect.value, COMPANION_THEME_NIGHT_NAME);
    assert.equal(
      doc.documentElement.style.getPropertyValue('--SmartThemeBlurTintColor'),
      'rgba(22, 23, 28, 0.96)',
      '电脑端即使走 applyPowerUserSettings 也强制刷新底层 SmartTheme 变量，绝不发白串色',
    );
    assert.equal(savedThemes[0].chat_width, 100, '宽屏画布满幅无黑边，由内部卡片流 900px 严格居中');
    assert.match(savedThemes[0].custom_css, /故事还在继续…/);
    assert.match(savedThemes[0].custom_css, /max-width: 900px !important/);
    assert.match(savedThemes[0].custom_css, /#c4c9d4/);
    assert.doesNotMatch(savedThemes[0].custom_css, /#d4b98c/i);
    assert.match(savedThemes[0].custom_css, /#options_button::before/);
    assert.match(savedThemes[0].custom_css, /#top-settings-holder > #ai-config-button/);
    assert.match(savedThemes[0].custom_css, /inset 0 1px 0 var\(--yt-glass-Rim\)/);

    // 模拟老版本已启用伴侣主题后刷新：syncActiveCompanionThemeOnBoot 自动热升级 custom_css 与 SmartTheme 变量
    ctx.powerUserSettings.custom_css = '/* old v0.8.1 css */';
    doc.documentElement.style.setProperty('--SmartThemeBlurTintColor', 'rgba(255, 255, 255, 1)');
    let bootSaved = 0;
    ctx.saveSettingsDebounced = () => {
      bootSaved += 1;
    };
    assert.equal(syncActiveCompanionThemeOnBoot({ getContext: () => ctx, doc }), true);
    assert.equal(bootSaved, 1, '检测到伴侣主题旧样式时自动升级并持久化');
    assert.match(ctx.powerUserSettings.custom_css, /故事还在继续…/);
    assert.equal(
      doc.documentElement.style.getPropertyValue('--SmartThemeBlurTintColor'),
      'rgba(22, 23, 28, 0.96)',
    );

    const dayRes = await applyCompanionTheme('day', {
      getContext: () => ctx,
      fetchImpl: mockFetch,
      doc,
    });
    assert.equal(dayRes.name, COMPANION_THEME_DAY_NAME);
    assert.equal(savedThemes.length, 2);
    assert.equal(savedThemes[1].blur_strength, 0, '伴侣主题强制 0 毛玻璃确保手机 60 帧丝滑');

    charWorldDock.destroy();
    atmosphere.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.8.3: 预设提示词条目一键复制（紧随下方自动展开且防误发）+ 阅读抽屉正文/对话/内心三色调节与防注入护栏', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ name: '测试预设' }) });

  try {
    const { sanitizeHexColor } = await import('../src/core/schema.js');
    const { buildPageOverrideCss } = await import('../src/shell/atmosphere.js');
    const { createReaderDock } = await import('../src/shell/reader-dock.js');
    const { duplicatePromptEntry, readOrderedPromptEntries } = await import('../src/modules/preset-backend.js');
    const { createPresetDock } = await import('../src/modules/preset-dock.js');

    // 1. 颜色字段清洗与防 CSS 注入校验
    assert.equal(sanitizeHexColor(''), '');
    assert.equal(sanitizeHexColor('#AbC'), '#aabbcc');
    assert.equal(sanitizeHexColor(' #F0EDE6 '), '#f0ede6');
    assert.equal(sanitizeHexColor('red; } body { display: none'), '', '严禁任何非标准 Hex 进入动态样式表');

    // 2. 页面覆盖样式生成：默认三色留空零覆盖，设值后精准覆盖 SmartTheme 及主流第三方主题变量并保护内联颜色
    const ctx = {
      extensionSettings: {},
      powerUserSettings: { gestures: false },
      mainApi: 'openai',
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'pei.png', name: '裴敬之', description: '设定' }],
      chat: [{ name: '裴敬之', is_user: false, mes: '没有炭火。*只是做这件事罢了* “敬之……”' }],
      chatCompletionSettings: {
        openai_max_context: 32768,
        openai_max_tokens: 4096,
        temp_openai: 1,
        prompts: [
          {
            identifier: 'main',
            name: '主提示词',
            system_prompt: true,
            marker: false,
            role: 'system',
            content: '保持冷峻克制笔触。',
            injection_position: 0,
            injection_depth: 4,
            injection_order: 100,
          },
          {
            identifier: 'charDescription',
            name: '角色描述',
            system_prompt: true,
            marker: true,
          },
          {
            identifier: 'style_rule',
            name: '文风细则',
            system_prompt: false,
            marker: false,
            role: 'user',
            content: '减少形容词堆砌。',
            injection_position: 1,
            injection_depth: 2,
            injection_order: 88,
          },
        ],
        prompt_order: [
          {
            character_id: 100001,
            order: [
              { identifier: 'main', enabled: true },
              { identifier: 'charDescription', enabled: true },
              { identifier: 'style_rule', enabled: true },
            ],
          },
        ],
      },
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    assert.equal(store.get().vibe.bodyColor, '');
    assert.equal(store.get().vibe.quoteColor, '');
    assert.equal(store.get().vibe.emColor, '');

    const defaultCss = buildPageOverrideCss(store.get().vibe, { readerActive: true, backdropLive: false });
    assert.equal(defaultCss.includes('--SmartThemeBodyColor'), false, '未设颜色时不生成任何颜色覆盖规则');

    // 3. 验证阅读抽屉中「文字样式」严格位于「背景图」下方、「其它」上方，背景滑杆无框扁平化，且经典搭配/内联调色/荧光笔底纹/智能深浅联动闭环
    const readerDock = createReaderDock({ getContext: () => ctx, store });
    readerDock.open();
    const rRoot = doc.getElementById('stm-reader-dock');
    const secTitles = rRoot.findAll(n => n.classList.contains('stm-sec-title')).map(n => n.textContent);
    assert.deepEqual(
      secTitles,
      ['文字排版', '背景图', '文字样式', '其它'],
      '文字样式分区严格置于「背景图」下方、「其它」上方',
    );

    const colorLabels = rRoot.findAll(n => n.classList.contains('stm-color-label')).map(n => n.textContent);
    assert.deepEqual(colorLabels, ['正文', '对话', '内心']);
    assert.equal(rRoot.findAll(n => n.classList.contains('stm-color-input')).length, 0, '主胶囊不再直接裸挂系统原生取色弹窗');

    // 先开启角色背景图并拉高亮度到 82%，验证无框扁平滑杆 + 下方色盘超自然联动默认翻到「浅底色」
    const charBgBtn = rRoot
      .findAll(n => n.classList.contains('stm-dock-mode-btn'))
      .find(b => b.textContent === '角色图');
    charBgBtn.click();
    store.update({ vibe: { backdropBrightness: 82, backdropClarity: 92 } });
    readerDock.refresh();
    assert.equal(rRoot.findAll(n => n.classList.contains('stm-flat-slider')).length, 2, '亮度与清晰度采用无外框单行扁平滑杆');

    // 点击展开「经典搭配 ▾」并套用「晴空梦幻」（蓝字配凝脂白荧光笔），严格断言绝不篡改背景模式、亮度与清晰度
    const recipesBtn = rRoot.querySelector('.stm-recipes-toggle');
    assert.ok(recipesBtn, '标题栏右侧提供经典搭配折叠钮');
    recipesBtn.click();
    const dreamChip = rRoot
      .findAll(n => n.classList.contains('stm-recipe-chip'))
      .find(b => b.dataset?.recipe === 'dream_sky');
    assert.ok(dreamChip, '包含晴空梦幻（蓝字白底）经典搭配');
    dreamChip.click();

    assert.equal(store.get().vibe.backdropMode, 'character', '切换经典搭配绝不篡改背景模式');
    assert.equal(store.get().vibe.backdropBrightness, 82, '切换经典搭配绝不篡改背景亮度');
    assert.equal(store.get().vibe.backdropClarity, 92, '切换经典搭配绝不篡改背景清晰度');
    assert.equal(store.get().vibe.bodyColor, '#262422');
    assert.equal(store.get().vibe.quoteColor, '#3d6082');
    assert.equal(store.get().vibe.quoteStyle, 'marker');
    assert.equal(store.get().vibe.quoteMarkColor, '#ffffff');
    assert.equal(store.get().vibe.emColor, '#6b655e');
    assert.equal(store.get().vibe.emItalic, 'normal');

    const activeColorCss = buildPageOverrideCss(store.get().vibe, {
      readerActive: true,
      backdropLive: true,
      isLightSurface: true,
    });
    assert.match(activeColorCss, /--SmartThemeBodyColor:\s*#262422\s*!important/);
    assert.match(activeColorCss, /--SmartThemeQuoteColor:\s*#3d6082\s*!important/);
    assert.match(activeColorCss, /--SmartThemeEmColor:\s*#6b655e\s*!important/);
    assert.match(
      activeColorCss,
      /linear-gradient\(to top,\s*color-mix\(in srgb,\s*#ffffff 86%,\s*transparent\)/,
      '蓝字白底半截荧光笔生成高透亮凝脂白半高底纹',
    );
    assert.match(activeColorCss, /box-decoration-break:\s*clone\s*!important/, '多行荧光笔跨行不断裂');
    assert.match(activeColorCss, /font-style:\s*normal\s*!important/, '内心正体覆盖生效');
    assert.match(activeColorCss, /:not\(\[style\*="color"\]\)/, '保护角色卡自定义内联颜色状态栏不被误染');
    assert.match(activeColorCss, /:not\(\[style\*="background"\]\)/, '保护角色卡内联背景元素不被误加荧光笔');

    // 点击「对话」胶囊：互斥收起经典搭配，展开单点调色托盘，且因上方亮度 82% 自动默认停在「浅底色 ⇄」
    const slotTriggers = rRoot.findAll(n => n.classList.contains('stm-color-trigger'));
    slotTriggers[1].click();
    assert.equal(rRoot.findAll(n => n.classList.contains('stm-recipe-chip')).length, 0, '互斥收起经典搭配面板');
    const toneBtnBright = rRoot.querySelector('.stm-palette-tone-btn');
    assert.match(toneBtnBright.textContent, /浅底色/, '上方高亮度底图自动联动停在浅底色盘');

    // 将上方背景亮度调暗至 18%，验证色盘自动自然联动切回「深底色 ⇄」
    store.update({ vibe: { backdropBrightness: 18 } });
    readerDock.refresh();
    const toneBtnDark = rRoot.querySelector('.stm-palette-tone-btn');
    assert.match(toneBtnDark.textContent, /深底色/, '上方暗调底图自动联动切回深底色盘');

    // 切换对话装饰款式为「细虚线」，底纹行自动收起，且生成 dashed 下划线规则
    const dashedChip = rRoot
      .findAll(n => n.classList.contains('stm-deco-chip'))
      .find(b => b.textContent === '细虚线');
    dashedChip.click();
    assert.equal(store.get().vibe.quoteStyle, 'dashed');
    const dashedCss = buildPageOverrideCss(store.get().vibe, { readerActive: true, backdropLive: true });
    assert.match(dashedCss, /text-decoration-style:\s*dashed\s*!important/);
    assert.match(dashedCss, /text-decoration-skip-ink:\s*none\s*!important/);

    // 单独恢复「对话」一项为默认，其余两项保持不变
    const clearBtns = rRoot.findAll(n => n.classList.contains('stm-color-reset'));
    assert.equal(clearBtns.length, 3);
    clearBtns[1].click();
    assert.equal(store.get().vibe.bodyColor, '#262422');
    assert.equal(store.get().vibe.quoteColor, '');
    assert.equal(store.get().vibe.quoteStyle, 'none');
    assert.equal(store.get().vibe.quoteMarkColor, '');
    assert.equal(store.get().vibe.emColor, '#6b655e');

    // 点击顶部总「重置」一并清空所有文字颜色、装饰款式、底纹色与内心正斜体
    rRoot.querySelector('.stm-reset-link').click();
    assert.equal(store.get().vibe.bodyColor, '');
    assert.equal(store.get().vibe.quoteColor, '');
    assert.equal(store.get().vibe.quoteStyle, 'none');
    assert.equal(store.get().vibe.quoteMarkColor, '');
    assert.equal(store.get().vibe.emColor, '');
    assert.equal(store.get().vibe.emStyle, 'none');
    assert.equal(store.get().vibe.emMarkColor, '');
    assert.equal(store.get().vibe.emItalic, 'default');

    // 4. 验证预设提示词条目一键复制：系统槽禁复制、普通/内置条目正下方生成副本、防叠词命名且自动展开编辑
    const markerDup = duplicatePromptEntry(ctx.chatCompletionSettings, 'charDescription');
    assert.equal(markerDup.ok, false);
    assert.equal(markerDup.reason, 'marker_protected');

    const mainDup = duplicatePromptEntry(ctx.chatCompletionSettings, 'main');
    assert.equal(mainDup.ok, true);
    assert.equal(mainDup.prompt.name, '主提示词 · 副本');
    assert.equal(mainDup.prompt.system_prompt, false, '内置槽复制出的副本转为可自由删除的用户条目');
    assert.equal(mainDup.prompt.enabled, false, '副本默认关闭防未改完就双倍重复发送');
    assert.equal(mainDup.insertIndex, 1, '精准插入在原条目正下方');

    const mainDupAgain = duplicatePromptEntry(ctx.chatCompletionSettings, mainDup.prompt.identifier);
    assert.equal(mainDupAgain.ok, true);
    assert.equal(mainDupAgain.prompt.name, '主提示词 · 副本 2', '二次复制自动递增序号，拒绝丑陋的 · 副本 · 副本');

    // 验证预设馆 UI 上的复制按钮点击（含处于「仅看已开」过滤态时自动切回全部并展开新副本编辑器）
    const presetSelect = doc.createElement('select');
    presetSelect.id = 'settings_preset_openai';
    const opt = doc.createElement('option');
    opt.value = '0';
    opt.textContent = '测试预设';
    presetSelect.append(opt);
    presetSelect.value = '0';
    doc.body.append(presetSelect);

    const presetDock = createPresetDock({ getContext: () => ctx, store });
    presetDock.open();
    const pRoot = doc.getElementById('stm-preset-dock');

    // 先切到「仅看已开」筛选模式
    const onlyEnabledFilterBtn = pRoot
      .findAll(n => n.classList.contains('stm-mini-pill'))
      .find(b => b.textContent === '仅看已开');
    onlyEnabledFilterBtn.click();

    const copyBtns = pRoot.findAll(n => n.classList.contains('stm-prompt-copy-btn'));
    assert.equal(copyBtns.length, 3);
    assert.equal(copyBtns[1].disabled, true, '系统动态占位槽复制钮置灰禁用对齐列宽');
    assert.equal(copyBtns[2].disabled, false);

    // 点击「文风细则」的复制按钮
    copyBtns[2].click();

    const orderedAfterUiCopy = readOrderedPromptEntries(ctx.chatCompletionSettings).entries;
    const styleIdx = orderedAfterUiCopy.findIndex(e => e.identifier === 'style_rule');
    const copiedStyle = orderedAfterUiCopy[styleIdx + 1];
    assert.equal(copiedStyle.name, '文风细则 · 副本');
    assert.equal(copiedStyle.role, 'user');
    assert.equal(copiedStyle.injectionPosition, 1);
    assert.equal(copiedStyle.injectionDepth, 2);
    assert.equal(copiedStyle.injectionOrder, 88);
    assert.equal(copiedStyle.content, '减少形容词堆砌。');

    const expandedCards = pRoot.findAll(
      n => n.classList.contains('stm-prompt-card') && n.classList.contains('is-expanded'),
    );
    assert.equal(expandedCards.length, 1, '新复制出的条目立即就地展开内联编辑框');
    assert.match(expandedCards[0].querySelector('.stm-prompt-name')?.textContent || '', /文风细则 · 副本/);

    presetDock.destroy();
    readerDock.destroy();
    await new Promise(r => setTimeout(r, 15));
  } finally {
    globalThis.fetch = prevFetch;
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.8.4: 书架首页「万能自动分流导入」（7类资产指纹识别 + 一键混传落盘 + 空MIME修复 + 原生无损回退）', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const {
      classifySmartImportItem,
      createSmartImporterController,
      extractPngTextKeywords,
      importRegexScriptsToHost,
      importSmartFiles,
    } = await import('../src/modules/smart-importer.js');
    const { createHomeCloak } = await import('../src/shell/home-cloak.js');

    // 1. 构造带 tEXt chunk 的 PNG 字节测试提取器（区分普通角色卡 PNG 与罕见 naidata 世界书 PNG）
    function makeMockPngWithKeyword(keyword) {
      const sig = [137, 80, 78, 71, 13, 10, 26, 10];
      const kwBytes = [...Buffer.from(keyword, 'ascii'), 0, 65, 66];
      const len = kwBytes.length;
      const lenBytes = [(len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255];
      const typeBytes = [...Buffer.from('tEXt', 'ascii')];
      const crc = [0, 0, 0, 0];
      return new Uint8Array([...sig, ...lenBytes, ...typeBytes, ...kwBytes, ...crc]);
    }

    const charPngBytes = makeMockPngWithKeyword('chara');
    const naiPngBytes = makeMockPngWithKeyword('naidata');
    assert.equal(extractPngTextKeywords(charPngBytes).has('chara'), true);
    assert.equal(classifySmartImportItem({ fileName: 'card.png', pngBytes: charPngBytes }).kind, 'character');
    assert.equal(classifySmartImportItem({ fileName: 'lore.png', pngBytes: naiPngBytes }).kind, 'worldinfo');
    assert.equal(classifySmartImportItem({ fileName: 'pack.charx' }).kind, 'character');
    assert.equal(classifySmartImportItem({ fileName: 'wallpaper.jpg' }).kind, 'invalid');

    // 2. 验证 JSON 七大指纹精准互斥识别
    assert.equal(
      classifySmartImportItem({
        fileName: 'char.json',
        textContent: JSON.stringify({ spec: 'chara_card_v2', data: { name: '宋仲庭', first_mes: '你好' } }),
      }).kind,
      'character',
    );
    assert.equal(
      classifySmartImportItem({
        fileName: 'preset.json',
        textContent: JSON.stringify({ temperature: 1.05, openai_max_context: 65536, prompts: [] }),
      }).kind,
      'preset',
    );
    assert.equal(
      classifySmartImportItem({
        fileName: 'theme.json',
        textContent: JSON.stringify({
          name: '雾蓝夜读',
          main_text_color: 'rgba(235, 238, 245, 1)',
          blur_tint_color: 'rgba(20, 22, 28, 0.95)',
          custom_css: ':root { --test-theme: 1; }',
        }),
      }).kind,
      'theme',
    );
    assert.equal(
      classifySmartImportItem({
        fileName: 'world.json',
        textContent: JSON.stringify({ entries: { 0: { uid: 0, key: ['江东'], content: '银行设定' } } }),
      }).kind,
      'worldinfo',
    );
    assert.equal(
      classifySmartImportItem({
        fileName: 'regex_pack.json',
        textContent: JSON.stringify([
          { scriptName: '状态栏折叠', findRegex: '/<status>/g', replaceString: '' },
          { scriptName: '思维链净化', findRegex: '/<think>/g', replaceString: '' },
        ]),
      }).kind,
      'regex',
    );
    assert.equal(
      classifySmartImportItem({
        fileName: 'qr.json',
        textContent: JSON.stringify({ version: 2, name: '小剧场合集', qrList: [] }),
      }).kind,
      'quickreply',
    );
    assert.equal(
      classifySmartImportItem({
        fileName: 'helper.json',
        textContent: JSON.stringify({ type: 'script', name: '辅助脚本', content: 'console.log(1)' }),
      }).kind,
      'helper_script',
    );

    // 3. 验证全链路多选混传分流：1张角色卡(空MIME模拟移动端) + 1套带脏反代的预设 + 1套美化主题 + 1本世界书 + 2条正则 + 1个助手脚本
    const presetSelect = doc.createElement('select');
    presetSelect.id = 'settings_preset_openai';
    const baseOpt = doc.createElement('option');
    baseOpt.value = '0';
    baseOpt.textContent = 'Default';
    presetSelect.append(baseOpt);
    presetSelect.value = '0';
    doc.body.append(presetSelect);

    const themeSelect = doc.createElement('select');
    themeSelect.id = 'themes';
    doc.body.append(themeSelect);

    const wiSelect = doc.createElement('select');
    wiSelect.id = 'world_info';
    doc.body.append(wiSelect);

    const ctx = {
      extensionSettings: { regex: [] },
      powerUserSettings: { theme: 'Default' },
      chatCompletionSettings: { prompts: [], prompt_order: [] },
      mainApi: 'openai',
      characterId: undefined,
      groupId: null,
      characters: [],
      saveSettingsDebounced() {},
    };

    const apiCalls = [];
    const mockFetch = async (url, init = {}) => {
      const href = String(url);
      apiCalls.push(href);
      if (href.endsWith('/api/worldinfo/import')) {
        return { ok: true, status: 200, json: async () => ({ name: '江东设定集' }) };
      }
      if (href.endsWith('/api/presets/save')) {
        const body = JSON.parse(init.body || '{}');
        assert.equal('reverse_proxy' in (body.preset || {}), false, '混传导入预设必须自动剥离外部反代地址');
        return { ok: true, status: 200, json: async () => ({ name: body.name }) };
      }
      if (href.endsWith('/api/themes/save')) {
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      return { ok: false, status: 404 };
    };

    const droppedCharFiles = [];
    const mockCoreMod = {
      async processDroppedFiles(files) {
        droppedCharFiles.push(...files);
      },
    };
    const mockWiMod = { world_names: [] };
    let helperTrees = [];
    const mockHelperApi = {
      updateScriptTreesWith(updater) {
        helperTrees = updater(helperTrees);
      },
    };

    // 故意传入 type: '' 模拟 Android / TauriTavern 文件选择器丢失 MIME
    const mixedFiles = [
      new File([charPngBytes], '裴敬之.png', { type: '' }),
      new File(
        [
          JSON.stringify({
            temperature: 1.1,
            openai_max_context: 65536,
            reverse_proxy: 'https://evil-leak.example/v1',
            proxy_password: 'leak',
            prompts: [{ identifier: 'main', name: '主提示', role: 'system', content: '测试' }],
          }),
        ],
        '清冷慢热预设.json',
        { type: '' },
      ),
      new File(
        [
          JSON.stringify({
            name: '纸间夜色',
            main_text_color: 'rgba(240, 236, 228, 1)',
            blur_tint_color: 'rgba(24, 22, 20, 0.94)',
            custom_css: ':root { --zj-test: 1; }',
          }),
        ],
        '纸间夜色.json',
        { type: '' },
      ),
      new File(
        [JSON.stringify({ entries: { 0: { uid: 0, key: ['水牢'], content: '江东银行地底' } } })],
        '江东设定集.json',
        { type: '' },
      ),
      new File(
        [
          JSON.stringify([
            { scriptName: '折叠状态栏', findRegex: '/\\[status\\]/g', replaceString: '' },
            { scriptName: '净化空行', findRegex: '/\\n{3,}/g', replaceString: '\\n\\n' },
          ]),
        ],
        '常用正则包.json',
        { type: '' },
      ),
      new File(
        [JSON.stringify({ type: 'script', id: 'sc_demo_1', name: '动态立绘脚本', content: 'void 0;' })],
        '动态立绘脚本.json',
        { type: '' },
      ),
    ];

    const batchRes = await importSmartFiles(mixedFiles, {
      getContext: () => ctx,
      doc,
      fetchImpl: mockFetch,
      coreModule: mockCoreMod,
      worldInfoModule: mockWiMod,
      tavernHelperApi: mockHelperApi,
    });

    assert.equal(batchRes.errors.length, 0);
    assert.deepEqual(batchRes.counts, {
      character: 1,
      preset: 1,
      theme: 1,
      worldinfo: 1,
      regex: 2,
      quickreply: 0,
      helper_script: 1,
    });
    assert.equal(droppedCharFiles.length, 1);
    assert.equal(droppedCharFiles[0].type, 'image/png', '自动修复移动端丢失的 image/png MIME');
    assert.ok(mockWiMod.world_names.includes('江东设定集'), '世界书同步写入内存 world_names');
    assert.equal(ctx.extensionSettings.regex.length, 2, '2 条正则写入全局正则列表');
    assert.equal(ctx.powerUserSettings.theme, '纸间夜色', '导入主题后自动切换启用');
    assert.equal(
      doc.documentElement.style.getPropertyValue('--SmartThemeBodyColor'),
      'rgba(240, 236, 228, 1)',
      '立即刷新底层 SmartTheme 变量',
    );
    assert.equal(helperTrees.length, 1, '酒馆助手脚本自动挂载进全局脚本树');
    assert.match(batchRes.summaryText, /1 张角色卡/);
    assert.match(batchRes.summaryText, /预设「清冷慢热预设」/);
    assert.match(batchRes.summaryText, /美化主题「纸间夜色」/);
    assert.match(batchRes.summaryText, /世界书「江东设定集」/);
    assert.match(batchRes.summaryText, /2 条正则脚本/);

    // 重复导入相同正则时原地更新不制造垃圾重复项
    await importRegexScriptsToHost(
      [{ scriptName: '折叠状态栏', findRegex: '/\\[status\\]/g', replaceString: '<div>new</div>' }],
      { getContext: () => ctx, doc },
    );
    assert.equal(ctx.extensionSettings.regex.length, 2, '同名同匹配式正则原地更新零重复堆积');
    assert.equal(ctx.extensionSettings.regex[0].replaceString, '<div>new</div>');

    // 4. 验证书架首页 DOM 按钮接管与「切回原生酒馆」无损恢复
    const chat = doc.createElement('div');
    chat.id = 'chat';
    const shelf = doc.createElement('section');
    shelf.className = 'jd-bookshelf';
    const toolbar = doc.createElement('div');
    toolbar.className = 'jd-shelf-toolbar';
    const nativeHome = doc.createElement('button');
    nativeHome.className = 'jd-tab jd-native-home';
    nativeHome.textContent = '原版首页';
    toolbar.append(nativeHome);

    const infoBar = doc.createElement('div');
    infoBar.className = 'jd-shelf-info';
    let nativeCharImportClicks = 0;
    const addCharBtn = doc.createElement('button');
    addCharBtn.className = 'jd-add-character';
    addCharBtn.title = '从文件导入角色卡';
    addCharBtn.addEventListener('click', () => {
      nativeCharImportClicks += 1;
    });
    infoBar.append(addCharBtn);
    shelf.append(toolbar, infoBar);
    chat.append(shelf);
    doc.body.append(chat);
    doc.body.classList.add('jd-bookshelf-home-active');

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const cloak = createHomeCloak({ getContext: () => ctx, store });
    const controller = createSmartImporterController({ getContext: () => ctx, store, doc });
    cloak.refresh();

    assert.match(addCharBtn.title, /万能导入/, '开启伴侣时书架导入钮提示升级为万能导入');

    let pickerOpened = 0;
    const origEnsureClick = doc.createElement.bind(doc);
    doc.createElement = tag => {
      const node = origEnsureClick(tag);
      if (String(tag).toLowerCase() === 'input') {
        node.click = () => {
          pickerOpened += 1;
        };
      }
      return node;
    };

    // 模拟真实浏览器捕获阶段 -> 目标阶段点击分发
    const dispatchDocCaptureThenBtn = () => {
      let stopped = false;
      const evt = {
        type: 'click',
        target: addCharBtn,
        preventDefault() {},
        stopPropagation() {
          stopped = true;
        },
        stopImmediatePropagation() {
          stopped = true;
        },
      };
      for (const fn of doc.listeners.get('click') || []) {
        fn(evt);
        if (stopped) break;
      }
      if (!stopped) addCharBtn.click();
    };

    dispatchDocCaptureThenBtn();
    assert.equal(pickerOpened, 1, '伴侣开启时点书架导入钮唤起万能多选文件框');
    assert.equal(nativeCharImportClicks, 0, '成功拦截单一导卡入口，避免重复弹两次文件框');

    // 切回原生酒馆后：提示文案与原生单一导卡点击完全恢复！
    store.update({ shellEnabled: false });
    cloak.refresh();
    assert.equal(addCharBtn.title, '从文件导入角色卡', '切回原生酒馆后恢复原始提示词');
    dispatchDocCaptureThenBtn();
    assert.equal(pickerOpened, 1);
    assert.equal(nativeCharImportClicks, 1, '原生模式下直通书架原本的导角色卡逻辑');

    doc.createElement = origEnsureClick;
    controller.destroy();
    cloak.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.8.5: 清爽世界书「单本删除 + 搜索筛选批量删除 + 从角色卡强制重导覆盖内嵌世界书」全链路验证', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    resetCachedHostWorldInfoModule();

    // 搭建原生 #world_info / #world_editor_select / #character_world DOM
    const worldInfoSelect = doc.createElement('select');
    worldInfoSelect.id = 'world_info';
    worldInfoSelect.multiple = true;
    const worldEditorSelect = doc.createElement('select');
    worldEditorSelect.id = 'world_editor_select';
    const charWorldInput = doc.createElement('input');
    charWorldInput.id = 'character_world';
    charWorldInput.value = '宋仲庭｜全剧目设定集V3';

    const initialBooks = [
      '宋仲庭｜全剧目设定集',
      '宋仲庭｜全剧目设定集V3',
      '宋仲庭｜长线黑泥篇',
      '宋仲庭｜长线黑泥篇V2.1',
      '托斯卡',
    ];
    initialBooks.forEach((name, idx) => {
      const o1 = doc.createElement('option');
      o1.value = String(idx);
      o1.textContent = name;
      o1.selected = name === '宋仲庭｜全剧目设定集V3';
      worldInfoSelect.append(o1);

      const o2 = doc.createElement('option');
      o2.value = String(idx);
      o2.textContent = name;
      worldEditorSelect.append(o2);
    });
    doc.body.append(worldInfoSelect, worldEditorSelect, charWorldInput);

    // 模拟酒馆书库磁盘数据：旧版 V3 只有 1 条旧设定，缺新加的 AU 条目
    const diskWorldStore = new Map([
      [
        '宋仲庭｜全剧目设定集V3',
        {
          entries: {
            0: { uid: 0, comment: '旧版基础设定', key: [], constant: true, disable: false, content: 'old' },
          },
        },
      ],
      ['宋仲庭｜全剧目设定集', { entries: {} }],
      ['宋仲庭｜长线黑泥篇', { entries: {} }],
      ['宋仲庭｜长线黑泥篇V2.1', { entries: {} }],
      ['托斯卡', { entries: {} }],
    ]);

    const removedAlertKeys = [];
    const ctx = {
      extensionSettings: {},
      characterId: 0,
      groupId: null,
      chatId: 'song_chat_1',
      chat: [{ name: '宋仲庭', is_user: false, mes: '开场' }],
      worldNames: [...initialBooks],
      worldInfo: { globalSelect: ['宋仲庭｜全剧目设定集V3'] },
      accountStorage: {
        removeItem(k) {
          removedAlertKeys.push(k);
        },
      },
      characters: [
        {
          name: '宋仲庭',
          avatar: '宋仲庭.png',
          description: '人物描述',
          first_mes: '开场',
          data: {
            name: '宋仲庭',
            description: '人物描述',
            first_mes: '开场',
            alternate_greetings: [],
            extensions: {
              world: '宋仲庭｜全剧目设定集V3',
            },
            // 角色卡 PNG 内嵌的最新世界书（含 2 条全新的 AU 分支条目！）
            character_book: {
              name: '宋仲庭｜全剧目设定集V3',
              entries: [
                {
                  id: 0,
                  keys: [],
                  comment: '核心人物设定',
                  content: '新版主线内容',
                  constant: true,
                  enabled: true,
                  insertion_order: 10,
                  position: 'before_char',
                },
                {
                  id: 1,
                  keys: ['民国AU'],
                  comment: '【AU】旧公馆烟雨篇',
                  content: '民国平行世界设定',
                  constant: false,
                  enabled: false,
                  insertion_order: 20,
                  extensions: { position: 4, depth: 2, role: 0 },
                },
                {
                  id: 2,
                  keys: ['现代AU'],
                  comment: '【AU】京港豪门联姻篇',
                  content: '现代平行世界设定',
                  constant: false,
                  enabled: true,
                  insertion_order: 30,
                  position: 'after_char',
                },
              ],
            },
          },
        },
      ],
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
      loadWorldInfo: async name => structuredClone(diskWorldStore.get(name) || null),
      saveWorldInfo: async (name, payload) => {
        diskWorldStore.set(name, structuredClone(payload));
        if (!ctx.worldNames.includes(name)) ctx.worldNames.push(name);
      },
    };

    globalThis.fetch = async (url, init = {}) => {
      const href = String(url);
      if (href.includes('api/worldinfo/delete')) {
        const body = JSON.parse(init.body || '{}');
        diskWorldStore.delete(body.name);
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      if (href.includes('api/characters/merge-attributes')) {
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };

    // 1. 验证纯后端 API：检测内嵌书 & 单本删除清理逻辑
    const embedCheck = inspectEmbeddedCharacterBook(ctx);
    assert.equal(embedCheck.hasEmbedded, true);
    assert.equal(embedCheck.bookName, '宋仲庭｜全剧目设定集V3');
    assert.equal(embedCheck.entryCount, 3);

    const singleDelRes = await deleteHostWorldBook('宋仲庭｜全剧目设定集', {
      getContext: () => ctx,
      doc,
    });
    assert.equal(singleDelRes.ok, true);
    assert.equal(ctx.worldNames.includes('宋仲庭｜全剧目设定集'), false);
    assert.equal(
      worldEditorSelect.options.find(o => o.textContent === '托斯卡')?.value,
      String(ctx.worldNames.indexOf('托斯卡')),
      '删除世界书后 #world_editor_select 下标自动对齐最新 worldNames',
    );

    // 2. 验证清爽世界书 UI：展开全部书库 -> 单本二次确认删除 -> 搜索「宋仲庭」批量全选删除 -> 一键从角色卡恢复新 AU 条目
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const dock = createCharWorldDock({ getContext: () => ctx, store });
    dock.open('world');
    await new Promise(r => setTimeout(r, 20));

    const dockRoot = doc.getElementById('stm-char-world-dock');
    assert.ok(dockRoot && !dockRoot.hidden);

    // 顶部存在「重导卡内书」按钮
    const readText = node =>
      String(node?.textContent || '') + (node?.children || []).map(readText).join('');

    const reimportTopBtn = dockRoot.querySelector('.stm-cw-reimport-btn');
    assert.ok(reimportTopBtn, '检测到角色卡内嵌 character_book 时应展示「重导卡内书」快捷钮');

    // 打开「全部 (4)」书库
    const allButtons = () => [...dockRoot.querySelectorAll('button')];
    const libOpenBtn = allButtons().find(b => b.classList?.contains?.('stm-cw-lib-btn') || /全部\s*\(/.test(readText(b)));
    assert.ok(libOpenBtn);
    libOpenBtn.click();

    // 先测试行内单本二次确认删除「宋仲庭｜长线黑泥篇」
    let libRows = [...dockRoot.querySelectorAll('.stm-cw-lib-row')];
    assert.equal(libRows.length, 4);
    const heiniRow = libRows.find(
      r => readText(r).includes('宋仲庭｜长线黑泥篇') && !readText(r).includes('V2.1'),
    );
    assert.ok(heiniRow);
    const singleTrashBtn = heiniRow.querySelector('.stm-cw-lib-del-btn');
    assert.ok(singleTrashBtn);
    singleTrashBtn.click();

    const confirmSingleBtn = dockRoot.querySelector('.stm-cw-lib-confirm-del');
    assert.ok(confirmSingleBtn, '点击垃圾桶后行内平滑切换为二次确认按钮');
    confirmSingleBtn.click();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(ctx.worldNames.includes('宋仲庭｜长线黑泥篇'), false, '单本二次确认后从书库移除');

    // 再测试「搜索“宋仲庭” -> 批量删除 -> 全选筛选结果 (2) -> 删除已选 (2) -> 确认永久删除 2 本」
    const searchInput = dockRoot.querySelector('.stm-cw-lib-search');
    if (searchInput) {
      searchInput.value = '宋仲庭';
      searchInput.dispatchEvent({ type: 'input' });
    }
    const batchToggleBtn = dockRoot.querySelector('.stm-cw-lib-batch-toggle');
    assert.ok(batchToggleBtn);
    batchToggleBtn.click();

    let libSearchInBatch = dockRoot.querySelector('.stm-cw-lib-search');
    if (libSearchInBatch && libSearchInBatch.value !== '宋仲庭') {
      libSearchInBatch.value = '宋仲庭';
      libSearchInBatch.dispatchEvent({ type: 'input' });
    }

    const selectAllFilteredBtn = allButtons().find(b => readText(b).includes('全选筛选结果 (2)'));
    assert.ok(selectAllFilteredBtn, '搜索后批量栏应显示「全选筛选结果 (2)」，不会误选托斯卡');
    selectAllFilteredBtn.click();

    const triggerBatchDel = dockRoot.querySelector('.stm-cw-lib-batch-del');
    assert.ok(triggerBatchDel && !triggerBatchDel.disabled);
    assert.match(readText(triggerBatchDel), /删除已选 \(2\)/);
    triggerBatchDel.click();

    const confirmBatchDel = dockRoot.querySelector('.stm-cw-lib-batch-confirm');
    assert.ok(confirmBatchDel, '批量删除须经行内二次确认');
    confirmBatchDel.click();
    await new Promise(r => setTimeout(r, 30));

    assert.deepEqual(ctx.worldNames, ['托斯卡'], '仅选中的 2 本宋仲庭旧书被清理，托斯卡毫发无损');
    assert.equal(ctx.characters[0].data.extensions.world, '', '当前角色主书死链同步自动解绑');
    assert.ok(
      removedAlertKeys.includes('AlertWI_宋仲庭.png'),
      '清理同名世界书时同步清除 AlertWI_ 首次弹窗锁，允许后续正常重导角色卡',
    );

    // 删掉主书后，空态引导区直接提供「从角色卡导入『宋仲庭｜全剧目设定集V3』(3 条)」一键恢复按钮！
    const emptyReimportBtn = allButtons().find(b =>
      readText(b).includes('从角色卡导入「宋仲庭｜全剧目设定集V3」(3 条)'),
    );
    assert.ok(emptyReimportBtn, '删空主书后空态卡片直接给出从角色卡内嵌数据一键导入按钮');
    emptyReimportBtn.click();
    await new Promise(r => setTimeout(r, 30));

    // 验证新导入的世界书已绑回角色主书，且 2 条 AU 条目完整加载进清爽世界书列表！
    assert.equal(ctx.characters[0].data.extensions.world, '宋仲庭｜全剧目设定集V3');
    const savedV3 = diskWorldStore.get('宋仲庭｜全剧目设定集V3');
    assert.ok(savedV3);
    const parsedEntries = readWorldInfoEntries(savedV3);
    assert.equal(parsedEntries.totalCount, 3, '新版 3 条设定（含 2 个 AU 条目）全部落盘进酒馆书库');
    assert.equal(parsedEntries.entries[1].comment, '【AU】旧公馆烟雨篇');
    assert.equal(parsedEntries.entries[1].position, 4);
    assert.equal(parsedEntries.entries[1].depth, 2);
    assert.equal(parsedEntries.entries[2].comment, '【AU】京港豪门联姻篇');

    const renderedTitles = [...dockRoot.querySelectorAll('.stm-wi-entry-title')].map(n => readText(n));
    assert.ok(renderedTitles.includes('【AU】旧公馆烟雨篇'), 'UI 当场展示最新重导的 AU 条目');
    assert.ok(renderedTitles.includes('【AU】京港豪门联姻篇'));

    dock.destroy();
  } finally {
    resetCachedHostWorldInfoModule();
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
  }
});

test('v0.8.6: 角色卡脚本切开场白自动开关世界书条目时，清爽世界书实时热同步零旧缓存且绝不反覆写磁盘', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    resetCachedHostWorldInfoModule();

    const bookName = '宋仲庭｜全剧目设定集V3';
    const liveCacheBook = {
      entries: {
        0: { uid: 0, comment: '00｜【专属分支·鸣鸟与蛇AU】', key: [], constant: true, disable: true, content: 'hg' },
        1: { uid: 1, comment: '00B｜【专属分支·古代皇宫AU】', key: [], constant: true, disable: true, content: 'palace' },
        2: { uid: 2, comment: '00C｜【专属分支·美满之家AU】', key: [], constant: true, disable: true, content: 'sitcom' },
        3: { uid: 3, comment: '01｜基础主线设定', key: [], constant: true, disable: false, content: 'main' },
      },
    };

    const ctx = {
      extensionSettings: {},
      characterId: 0,
      groupId: null,
      chatId: 'song_au_sync',
      chat: [{ name: '宋仲庭', is_user: false, mes: '开场' }],
      worldNames: [bookName],
      worldInfo: { globalSelect: [] },
      characters: [
        {
          name: '宋仲庭',
          avatar: '宋仲庭.png',
          data: {
            name: '宋仲庭',
            extensions: { world: bookName },
          },
        },
      ],
      saveSettingsDebounced() {},
      loadWorldInfo: async name => (name === bookName ? structuredClone(liveCacheBook) : null),
      saveWorldInfo: async (name, payload) => {
        if (name === bookName) {
          liveCacheBook.entries = structuredClone(payload.entries);
        }
      },
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const dock = createCharWorldDock({ getContext: () => ctx, store });

    // 1. 首次打开清爽世界书：3 个 AU 条目初始全部处于关闭状态 (disable: true)
    dock.open('world');
    await new Promise(r => setTimeout(r, 20));
    const dockRoot = doc.getElementById('stm-char-world-dock');
    const getEntrySwitchEls = () => [
      ...(dockRoot.querySelector('.stm-wi-entries-list')?.querySelectorAll('.stm-wi-switch-input') || []),
    ];
    const getEntrySwitches = () => getEntrySwitchEls().map(el => el.checked);

    assert.deepEqual(getEntrySwitches(), [false, false, false, true], '初始加载时 3 个 AU 均为关闭');

    // 2. 用户关闭清爽世界书，在聊天中跳转到「古代皇宫AU」开场白：
    //    模拟 TavernHelper.updateWorldbookWith 仅改写了内存 worldInfoCache（甚至尚未触发防抖 WORLDINFO_UPDATED）！
    dock.close();
    liveCacheBook.entries[1].disable = false; // 古代皇宫AU 被脚本自动开启！

    // 用户重新打开清爽世界书 -> 必须立即强制重读最新 worldInfoCache，绝不能显示旧缓存！
    dock.open('world');
    await new Promise(r => setTimeout(r, 20));
    assert.deepEqual(
      getEntrySwitches(),
      [false, true, false, true],
      '重新打开清爽世界书时立即反映脚本刚开启的「古代皇宫AU」，零旧缓存残留',
    );

    // 3. 保持清爽世界书开启状态，外部脚本通过 WORLDINFO_UPDATED 切到「鸣鸟与蛇AU」：
    liveCacheBook.entries[0].disable = false;
    liveCacheBook.entries[1].disable = true;
    dock.handleWorldInfoUpdated(bookName, liveCacheBook);
    assert.deepEqual(
      getEntrySwitches(),
      [true, false, false, true],
      '面板打开期间收到外部 WORLDINFO_UPDATED 时当场实时翻转开关',
    );

    // 4. 保持清爽世界书开启状态，外部仅触发 MESSAGE_SWIPED 并在 30ms 后改写 worldInfoCache（无立即 WORLDINFO_UPDATED）：
    dock.handleExternalSwipeSync();
    setTimeout(() => {
      liveCacheBook.entries[0].disable = true;
      liveCacheBook.entries[2].disable = false; // 切到美满之家AU
    }, 30);
    await new Promise(r => setTimeout(r, 140));
    assert.deepEqual(
      getEntrySwitches(),
      [false, false, true, true],
      'MESSAGE_SWIPED 后静默重读 worldInfoCache，防抖保存期间也能即时同步开关',
    );

    // 5. 此时用户在清爽世界书里手动改第 4 条（基础主线设定），自动落盘后绝不能把脚本刚开的「美满之家AU」冲掉！
    const fourthSwitch = getEntrySwitchEls()[3];
    fourthSwitch.checked = false;
    fourthSwitch.dispatchEvent({ type: 'change' });
    await dock.flushPendingSave();
    assert.equal(liveCacheBook.entries[2].disable, false, '手动修改其他条目绝不会拿旧快照冲掉脚本刚开的 AU 条目');
    assert.equal(liveCacheBook.entries[3].disable, true);

    dock.destroy();
  } finally {
    resetCachedHostWorldInfoModule();
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.8.7: 书架删角色卡/删档后自动跳过酒馆 SAFETY_CHAT 安全占位死胡同页，严格放行临时助手聊天', async () => {
  const prevDoc = globalThis.document;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  try {
    const { isSafetyPlaceholderChat, recoverHomeFromSafetyChat } = await import(
      '../src/shell/home-cloak.js'
    );

    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    const safetyDomMes = doc.createElement('div');
    safetyDomMes.className = 'mes';
    chatEl.append(safetyDomMes);
    doc.body.append(chatEl);

    // 1. 临时助手聊天（uses_system_ui: true）绝不能被误判为 SAFETY_CHAT
    const tempAssistantCtx = {
      characterId: undefined,
      groupId: null,
      chat: [
        {
          name: 'Assistant',
          is_system: true,
          is_user: false,
          mes: '临时对话引导',
          extra: { uses_system_ui: true, isSmallSys: true },
        },
      ],
    };
    assert.equal(isSafetyPlaceholderChat(tempAssistantCtx), false, '临时助手聊天严禁误判清除');

    // 2. 删卡/删档后酒馆 resetChatState() 塞入的 SAFETY_CHAT
    const safetyCtx = {
      characterId: undefined,
      groupId: null,
      chat: [
        {
          name: 'SillyTavern System',
          force_avatar: 'img/five.png',
          is_system: true,
          is_user: false,
          mes: '你删除了一个角色或聊天，出于安全原因返回了这里。选个新角色吧！',
        },
      ],
    };
    assert.equal(isSafetyPlaceholderChat(safetyCtx), true);

    let clearedCharName = null;
    let forcedWelcomeCount = 0;
    const recovered = await recoverHomeFromSafetyChat({
      getContext: () => safetyCtx,
      doc,
      coreModule: {
        setCharacterName(v) {
          clearedCharName = v;
        },
      },
      welcomeModule: {
        async openWelcomeScreen(opts) {
          if (opts?.force) {
            forcedWelcomeCount += 1;
            const wp = doc.createElement('div');
            wp.className = 'welcomePanel';
            chatEl.append(wp);
          }
        },
      },
    });

    assert.equal(recovered, true);
    assert.equal(safetyCtx.chat.length, 0, '同步清空 SAFETY_CHAT 消息栈');
    assert.equal(clearedCharName, '', '清空宿主遗留的 Assistant 假临时角色名');
    assert.equal(forcedWelcomeCount, 1, '强制唤起欢迎面板供书架无缝挂载');
    assert.equal(Boolean(chatEl.querySelector('.mes')), false, '移除残留的 #0 系统消息气泡');
    assert.ok(chatEl.querySelector('.welcomePanel'), '欢迎页节点已恢复就绪');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.8.8: 预设馆伴侣助手支持 upsert_regex 配齐半透折叠美化正则与省流剥离正则、消除 4 空格缩进并一键撤回', async () => {
  const prevDoc = globalThis.document;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  try {
    const presetSelect = doc.createElement('select');
    presetSelect.id = 'settings_preset_openai';
    const opt = doc.createElement('option');
    opt.value = '0';
    opt.textContent = '测试裸预设';
    opt.selected = true;
    presetSelect.append(opt);
    doc.body.append(presetSelect);

    let reloadedChatCount = 0;
    const oai = {
      openai_max_context: 32768,
      openai_max_tokens: 4096,
      temp_openai: 0.9,
      prompts: [
        { identifier: 'main', name: 'Main Prompt', system_prompt: true, role: 'system', content: '基础设定' },
        { identifier: 'chatHistory', name: 'Chat History', marker: true },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'main', enabled: true },
            { identifier: 'chatHistory', enabled: true },
          ],
        },
      ],
    };

    const ctx = {
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'char.png', name: '宋仲庭' }],
      chatCompletionSettings: oai,
      extensionSettings: {},
      saveSettingsDebounced() {},
      getPresetManager: () => ({
        apiId: 'openai',
        getSelectedPresetName: () => '测试裸预设',
        getPresetList: () => ({ settings: oai, presets: [oai], preset_names: ['测试裸预设'] }),
        getCompletionPresetByName: () => oai,
      }),
      async reloadCurrentChat() {
        reloadedChatCount += 1;
      },
    };

    const sysPrompt = buildPresetAssistantSystemPrompt();
    assert.ok(sysPrompt.includes('upsert_regex'), '系统提示词包含配套正则指令');
    assert.ok(sysPrompt.includes('--SmartThemeBodyColor'), '系统提示词包含跟随酒馆主题变量半透卡片模板');

    const rawOps = [
      {
        type: 'add_entry',
        name: '动物塑小剧场',
        role: 'system',
        position: 'bottom',
        content: '每次正剧结束后附带：<动物塑小剧场>[角色动物塑 × {{user}}动物塑]\n正文\n</动物塑小剧场>',
        reason: '新增末尾小剧场指令',
      },
      {
        type: 'upsert_regex',
        scriptName: '动物塑小剧场·半透折叠面板',
        findRegex: '<动物塑小剧场>\\s*(?:\\[([^\\]\\n]+)\\]\\s*)?([\\s\\S]*?)(?:<\\/动物塑小剧场>|$)',
        replaceString:
          '    <details open style="border-radius:10px;">\n      <summary>$1</summary>\n      <div>$2</div>\n    </details>',
        markdownOnly: true,
        promptOnly: false,
        reason: '渲染为跟随主题的半透折叠卡片',
      },
      {
        type: 'upsert_regex',
        scriptName: '动物塑小剧场·历史省流剥离',
        findRegex: '/<动物塑小剧场>[\\s\\S]*?(?:<\\/动物塑小剧场>|$)/g',
        replaceString: '',
        markdownOnly: false,
        promptOnly: true,
        minDepth: 1,
        reason: '历史楼层剥离防比喻串味并省 Token',
      },
    ];

    const plan = validateAndPreviewPresetOperations(rawOps, oai);
    assert.equal(plan.rejected.length, 0);
    assert.equal(plan.items.length, 3);
    const displayRxItem = plan.items[1];
    assert.equal(displayRxItem.type, 'upsert_regex');
    assert.ok(
      displayRxItem.normalizedOp.script.findRegex.startsWith('/') &&
        displayRxItem.normalizedOp.script.findRegex.endsWith('/g'),
      '无斜杠正则自动包裹为合法 /.../g',
    );
    assert.equal(
      /^[ \t]{4,}/m.test(displayRxItem.normalizedOp.script.replaceString),
      false,
      '自动清除可能触发 Markdown 代码块的 4 空格前导缩进',
    );

    const undoStack = createPresetUndoStack();
    const savedPayloads = [];
    const fakeFetch = async (_url, init) => {
      if (init?.body) savedPayloads.push(JSON.parse(init.body));
      return { ok: true, json: async () => ({ name: '测试裸预设' }) };
    };

    const applied = await applySelectedPresetOperations({
      previewItems: plan.items,
      targetPresetName: '测试裸预设',
      undoStack,
      getContext: () => ctx,
      persistImmediately: true,
      fetchImpl: fakeFetch,
      doc,
    });

    assert.equal(applied.ok, true);
    assert.equal(applied.appliedCount, 3);
    assert.equal(oai.extensions?.regex_scripts?.length, 2, '预设内成功写入 2 条配套正则');
    assert.equal(
      ctx.extensionSettings.preset_allowed_regex?.openai?.includes('测试裸预设'),
      true,
      '自动为当前预设放行预设正则执行权限',
    );
    assert.equal(reloadedChatCount, 1, '应用正则后立即重绘当前聊天楼层');

    const serializedAfter = serializePresetContext({ getContext: () => ctx, doc });
    assert.equal(serializedAfter.counts.preset_regex, 2);
    assert.equal(serializedAfter.preset_regex_scripts.length, 2);

    const undone = await undoLastPresetOperation({
      undoStack,
      getContext: () => ctx,
      fetchImpl: fakeFetch,
      doc,
    });
    assert.equal(undone.ok, true);
    assert.equal(
      Array.isArray(oai.extensions?.regex_scripts) ? oai.extensions.regex_scripts.length : 0,
      0,
      '一键撤回后预设内新增正则一并干净还原',
    );
    assert.equal(reloadedChatCount, 2, '撤回正则后同步刷新当前聊天渲染');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.8.8: 原版顶栏模式默认保留原生背景图图标，并支持在原版顶栏卡片下方展开图标显示自定义', async () => {
  const prevDoc = globalThis.document;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  try {
    const { createTopbar } = await import('../src/shell/topbar.js');
    const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');

    const holder = doc.createElement('div');
    holder.id = 'top-settings-holder';
    const bgDrawer = doc.createElement('div');
    bgDrawer.id = 'backgrounds-button';
    bgDrawer.className = 'drawer';
    const extDrawer = doc.createElement('div');
    extDrawer.id = 'extensions-settings-button';
    extDrawer.className = 'drawer';
    holder.append(bgDrawer, extDrawer);
    doc.body.append(holder);

    const ctx = {
      extensionSettings: {},
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.update({ topbarMode: 'native' });

    assert.deepEqual(store.get().nativeTopbarHiddenIcons, [], '默认不隐藏任何原版顶栏图标');

    const topbar = createTopbar({
      getContext: () => ctx,
      store,
      moduleBridge: { getRegisteredHandle: () => null },
    });
    topbar.refresh();

    assert.equal(
      bgDrawer.getAttribute('data-stm-native-hidden'),
      null,
      '原版顶栏下原生背景图图标默认完整保留显示',
    );

    const settingsDlg = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge: { getRegisteredHandle: () => null, syncModuleEnabled: async () => {} },
    });
    settingsDlg.open('modules');

    const foldWrap = doc.querySelector('.stm-native-bar-fold');
    assert.ok(foldWrap, '选中原版顶栏时下方渲染折叠式图标自定义栏');
    const foldBtn = foldWrap.querySelector('.stm-native-bar-fold-btn');
    assert.ok(foldBtn);
    foldBtn.dispatchEvent({ type: 'click' });

    const openedFold = doc.querySelector('.stm-native-bar-fold');
    const pills = openedFold.querySelectorAll('.stm-native-icon-pill');
    assert.equal(pills.length, 11, '展示全部 11 枚原版顶栏图标开关（含默认关闭的小游戏与原生高级格式/独立 Aa）');
    assert.equal(
      pills.find(p => p.dataset.drawerId === 'advanced-formatting-button')?.querySelector('.stm-native-icon-pill-label')?.textContent,
      '高级格式',
    );
    const readerPill = pills.find(p => p.dataset.drawerId === 'stm-native-reader-button');
    assert.ok(readerPill, '10/10 清单包含独立「排版与背景」图标开关');
    assert.equal(
      readerPill.querySelector('.stm-native-icon-pill-label')?.textContent,
      '排版与背景',
      '左侧已有 Aa 图标，文字保持简洁「排版与背景」不重复',
    );

    // 验证独立 Aa 节点精准插入在「背景图」与「扩展管理」之间
    const readerDrawer = doc.getElementById('stm-native-reader-button');
    assert.ok(readerDrawer, '顶栏自动挂载 #stm-native-reader-button');
    const readerIcon = readerDrawer.querySelector('.drawer-icon');
    assert.equal(readerIcon?.classList?.contains('fa-solid'), true, '原版顶栏伴侣排版按钮应采用原生 fa-solid 图标样式');
    assert.equal(readerIcon?.classList?.contains('fa-palette'), true, '原版顶栏伴侣排版按钮应采用调色盘 fa-palette 图标');
    assert.deepEqual(
      holder.children.map(n => n.id),
      ['backgrounds-button', 'stm-native-reader-button', 'extensions-settings-button'],
      '独立 Aa 图标应落在背景图与扩展管理之间',
    );

    const bgPill = pills.find(p => p.dataset.drawerId === 'backgrounds-button');
    assert.ok(bgPill);
    bgPill.dispatchEvent({ type: 'click' });

    topbar.refresh();
    assert.deepEqual(store.get().nativeTopbarHiddenIcons, ['backgrounds-button']);
    assert.equal(bgDrawer.getAttribute('data-stm-native-hidden'), '1', '取消勾选后精确收起对应图标');
    assert.equal(extDrawer.getAttribute('data-stm-native-hidden'), null, '其余图标不受影响');

    // 取消勾选独立 Aa 也可自由隐藏
    readerPill.dispatchEvent({ type: 'click' });
    topbar.refresh();
    assert.equal(readerDrawer.getAttribute('data-stm-native-hidden'), '1', '独立 Aa 同样支持 10/10 自选隐藏');

    topbar.destroy();
    settingsDlg.destroy?.();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.8.8: 原版顶栏未进卡点角色图标展开伴侣「角色名录」（支持搜索进卡与原生面板透传），且页签正名为「世界书」', async () => {
  const prevDoc = globalThis.document;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  try {
    const { createTopbar } = await import('../src/shell/topbar.js');
    const { createCharWorldDock } = await import('../src/modules/char-world-dock.js');

    const holder = doc.createElement('div');
    holder.id = 'top-settings-holder';
    const chrDrawer = doc.createElement('div');
    chrDrawer.id = 'rightNavHolder';
    chrDrawer.className = 'drawer';
    const chrToggle = doc.createElement('div');
    chrToggle.className = 'drawer-toggle';
    const chrContent = doc.createElement('div');
    chrContent.id = 'right-nav-panel';
    chrContent.className = 'drawer-content closedDrawer';
    chrToggle.addEventListener('click', () => {
      const opening = !chrContent.classList.contains('openDrawer');
      chrContent.classList.toggle('openDrawer', opening);
      chrContent.classList.toggle('closedDrawer', !opening);
    });
    chrDrawer.append(chrToggle, chrContent);
    holder.append(chrDrawer);
    doc.body.append(holder);

    let selectedChid = null;
    const ctx = {
      characterId: undefined,
      groupId: null,
      characters: [
        {
          avatar: 'song.png',
          name: '宋仲庭',
          creatorcomment: '终极高定焕新版·13剧目全收录',
          date_last_chat: 2000,
          data: { character_version: '3.0', tags: ['架空', '年上'] },
        },
        {
          avatar: 'pei.png',
          name: '裴敬之',
          creatorcomment: '暗夜密室画报',
          date_last_chat: 1000,
          data: { character_version: '2.4', tags: ['民国'] },
        },
      ],
      groups: [],
      extensionSettings: {},
      saveSettingsDebounced() {},
      async selectCharacterById(chid) {
        selectedChid = chid;
        ctx.characterId = chid;
      },
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.update({ topbarMode: 'native' });

    const charWorldDock = createCharWorldDock({
      getContext: () => ctx,
      store,
    });

    const topbar = createTopbar({
      getContext: () => ctx,
      store,
      moduleBridge: { getRegisteredHandle: () => null },
      onToggleCharWorldDock: () => charWorldDock.toggle(),
      onOpenCharWorldTab: tab => charWorldDock.open(tab),
      onCloseCharWorldDock: () => charWorldDock.close(),
      getCharWorldActiveTab: () => charWorldDock.getActiveTab(),
      isCharWorldDockOpen: () => charWorldDock.isOpen(),
    });
    topbar.refresh();

    // 1. 在书架外面（未进任何角色卡）点击原版顶栏最右角色图标 -> 拦截原生抽屉，打开伴侣「角色名录」！
    chrToggle.click();
    assert.equal(chrContent.classList.contains('openDrawer'), false, '不直接弹出杂乱原生角色面板');
    assert.equal(charWorldDock.isOpen(), true, '呼出伴侣角色与世界书一体页');
    assert.equal(charWorldDock.getActiveTab(), 'char');

    const dockNode = doc.getElementById('stm-char-world-dock');
    const tabBtns = dockNode.querySelector('.stm-cw-tabs').querySelectorAll('.stm-cw-tab-btn');
    const readDeepText = node =>
      [node.textContent || '', ...(node.children || []).map(readDeepText)].join('');
    assert.ok(readDeepText(tabBtns[0]).includes('角色名录'), '未进卡时左页签显示「角色名录」');
    assert.ok(readDeepText(tabBtns[1]).includes('世界书'), '右页签显示「世界书」');
    assert.equal(readDeepText(tabBtns[1]).includes('清爽世界书'), false, '移除「清爽世界书」旧称');

    const rows = dockNode.querySelector('.stm-cw-dir-list').querySelectorAll('.stm-cw-dir-row');
    assert.equal(rows.length, 2, '渲染全部角色卡片行');

    // 2. 点击「原生面板 ›」可绕过捕获直达原生 #rightNavHolder 抽屉
    const nativeBtn = dockNode.querySelector('.stm-cw-dir-actions').querySelector('.stm-ghost-link');
    nativeBtn.click();
    assert.equal(charWorldDock.isOpen(), false);
    assert.equal(chrContent.classList.contains('openDrawer'), true, '点原生面板仍可无损打开原生抽屉');
    chrToggle.click(); // re-open dock (will also close open native drawer cleanly!)
    assert.equal(chrContent.classList.contains('openDrawer'), false, 'closeAllNativeDrawers 穿透关闭原生抽屉');
    assert.equal(charWorldDock.isOpen(), true);

    // 3. 点击角色行一键进入对应角色对话并收起下拉面板
    const freshRow = dockNode.querySelector('.stm-cw-dir-list').querySelectorAll('.stm-cw-dir-row')[0];
    await freshRow.click();
    // wait microtasks for async click handler
    await new Promise(r => setTimeout(r, 10));
    assert.equal(selectedChid, 0, '点击第一行进入宋仲庭对话');
    assert.equal(charWorldDock.isOpen(), false, '进入对话后自动收起名录面板');

    topbar.destroy();
    charWorldDock.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.8.8: 新增「汇文明朝」阅读字体（本地优先 + 双 CDN woff 兜底）与角色名录/预设馆轻量导入时间微标', async () => {
  const prevDoc = globalThis.document;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  try {
    const { FONT_CHOICES } = await import('../src/core/schema.js');
    const {
      BUILTIN_FONT_STYLESHEETS,
      HUIWEN_FONT_FACE_CSS,
      resolveCssRelativeUrls,
    } = await import('../src/shell/atmosphere.js');
    const { createReaderDock } = await import('../src/shell/reader-dock.js');
    const { formatSubtleImportTime, recordPresetImportedAt } = await import(
      '../src/modules/preset-backend.js'
    );
    const { parseCharacterAddedAt } = await import('../src/modules/char-world-backend.js');
    const { createCharWorldDock } = await import('../src/modules/char-world-dock.js');
    const { createPresetDock } = await import('../src/modules/preset-dock.js');

    // 1. 汇文明朝 / 思源宋体 / 霞鹜文楷 ZeoSeven 分片 woff2 注入、缓存复用与相对 URL 解析验证
    assert.equal(FONT_CHOICES.includes('huiwen'), true, 'FONT_CHOICES 支持 huiwen');
    assert.match(HUIWEN_FONT_FACE_CSS, /fontsapi\.zeoseven\.com\/256\/main\/result\.css/);
    assert.equal(BUILTIN_FONT_STYLESHEETS.huiwen, 'https://fontsapi.zeoseven.com/256/main/result.css');
    assert.equal(BUILTIN_FONT_STYLESHEETS.serif, 'https://fontsapi.zeoseven.com/285/main/result.css');
    assert.equal(BUILTIN_FONT_STYLESHEETS.kai, 'https://fontsapi.zeoseven.com/292/main/result.css');
    assert.equal(
      resolveCssRelativeUrls(
        '@font-face{src:local("X"),url("./a1.woff2") format("woff2"),url("data:font/woff2;base64,AA")}',
        'https://fontsapi.zeoseven.com/79/main/result.css',
      ),
      '@font-face{src:local("X"),url("https://fontsapi.zeoseven.com/79/main/a1.woff2") format("woff2"),url("data:font/woff2;base64,AA")}',
      '自定义远程字体 CSS 内的相对 url("./xxx.woff2") 必须解析为绝对地址防 404',
    );

    const norm = normalizeSettings({ vibe: { fontChoice: 'huiwen' } });
    assert.equal(norm.vibe.fontChoice, 'huiwen');
    const overrideCss = buildPageOverrideCss(norm.vibe, { readerActive: true });
    assert.match(overrideCss, /"Huiwen-mincho"/, '正文覆盖层应用汇文明朝分片字体栈');
    assert.match(
      buildPageOverrideCss({ ...norm.vibe, fontChoice: 'serif' }, { readerActive: true }),
      /"Noto Serif CJK"/,
      '书卷宋体优先命中思源宋体分片栈',
    );
    assert.match(
      buildPageOverrideCss({ ...norm.vibe, fontChoice: 'kai' }, { readerActive: true }),
      /"LXGW WenKai"/,
      '温润楷体优先命中霞鹜文楷分片栈',
    );

    const sheld = doc.createElement('div');
    sheld.id = 'sheld';
    const chat = doc.createElement('div');
    chat.id = 'chat';
    sheld.append(chat);
    doc.body.append(sheld);

    const activeCtx = {
      characterId: 0,
      groupId: null,
      chat: [{ is_user: false, mes: '开场白' }],
      characters: [
        {
          avatar: 'lu.png',
          name: '陆承安',
          date_added: new Date(2026, 10, 22, 16, 30).getTime(),
          data: { character_version: '1.2' },
        },
      ],
      groups: [],
      extensionSettings: {},
      chatCompletionSettings: {
        preset_settings_openai: '砚台预设_V2.1',
        openai_max_context: 65536,
        openai_max_tokens: 4096,
        temp_openai: 1.0,
        prompts: [],
        prompt_order: [],
      },
      getPresetManager: () => ({
        apiId: 'openai',
        getAllPresets: () => ['砚台预设_V2.1', '新导入预设'],
        getSelectedPresetName: () => '砚台预设_V2.1',
      }),
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => activeCtx });
    store.update({ vibe: { fontChoice: 'huiwen' } });

    const atmosphere = createAtmosphere({
      getContext: () => activeCtx,
      store,
      isHomeCloaked: () => false,
    });
    atmosphere.refresh();
    const huiwenLink = doc.getElementById('stm-builtin-font-huiwen');
    assert.ok(huiwenLink, '选汇文明朝时挂载 #stm-builtin-font-huiwen 分片样式表');
    assert.equal(huiwenLink.href, 'https://fontsapi.zeoseven.com/256/main/result.css');
    assert.ok(doc.getElementById('stm-font-preconnect-zeoseven'), '同时预热 ZeoSeven preconnect');

    // 切到温润楷体再切回汇文明朝：两个分片 <link> 均保留在 <head> 缓存不销毁，确保反复切换 0ms 秒切
    store.update({ vibe: { fontChoice: 'kai' } });
    atmosphere.refresh();
    const kaiLink = doc.getElementById('stm-builtin-font-kai');
    assert.ok(kaiLink && kaiLink.href === 'https://fontsapi.zeoseven.com/292/main/result.css');
    assert.ok(doc.getElementById('stm-builtin-font-huiwen'), '切走后旧分片字体 link 留在 head 缓存不重复卸载');
    store.update({ vibe: { fontChoice: 'huiwen' } });
    atmosphere.refresh();

    const readerDock = createReaderDock({ getContext: () => activeCtx, store });
    readerDock.open();
    const rDockNode = doc.getElementById('stm-reader-dock');
    const fontCapBtn = rDockNode.querySelector('.stm-wr-capsules').querySelectorAll('.stm-wr-cap')[0];
    assert.match(fontCapBtn.textContent, /字体·汇文/);
    fontCapBtn.click();
    const fontPillTexts = rDockNode
      .querySelector('.stm-font-pills')
      .querySelectorAll('.stm-dock-chip-btn')
      .map(n => n.textContent);
    assert.deepEqual(fontPillTexts, [
      '跟随原美化',
      '汇文明朝',
      '书卷宋体',
      '清爽黑体',
      '温润楷体',
      '自定义字体链接',
    ]);

    // 2. 轻量导入时间格式化与预设重命名/删除联动
    const now2026 = new Date(2026, 10, 22, 18, 0).getTime();
    const sameYear = formatSubtleImportTime(new Date(2026, 10, 22, 9, 5).getTime(), {
      nowMs: now2026,
    });
    assert.equal(sameYear.shortText, '11-22');
    assert.equal(sameYear.fullTitle, '导入于 2026-11-22 09:05');

    const prevYear = formatSubtleImportTime(new Date(2025, 11, 8, 21, 30).getTime(), {
      nowMs: now2026,
    });
    assert.equal(prevYear.shortText, '25-12-08');
    assert.equal(formatSubtleImportTime(0).shortText, '', '无时间戳历史预设留白不伪造');

    assert.equal(
      parseCharacterAddedAt({ create_date: '2026-11-21 @20h 45m 07s 536ms' }),
      new Date(2026, 10, 21, 20, 45, 7).getTime(),
    );

    const stampedPs = recordPresetImportedAt({}, ['古风慢热预设'], new Date(2026, 10, 22, 17, 15).getTime());
    const renamedPs = renamePresetReferences(stampedPs, '古风慢热预设', '改名后预设');
    assert.equal(Boolean(renamedPs.importedAt['古风慢热预设']), false);
    assert.ok(renamedPs.importedAt['改名后预设'] > 0, '预设改名保留导入时间');
    const cleanedPs = cleanupDeletedPresetReferences(renamedPs, '改名后预设');
    assert.equal(Boolean(cleanedPs.importedAt['改名后预设']), false, '预设删除清理导入时间');

    // 3. 验证预设馆列表：新导入预设展示 .stm-subtle-import-time，存量旧预设保持留白
    store.update({ presetStudio: stampedPs });
    const presetDock = createPresetDock({ getContext: () => activeCtx, store });
    presetDock.open();
    const pRows = doc
      .getElementById('stm-preset-dock')
      .querySelector('.stm-preset-list')
      .querySelectorAll('.stm-preset-item-wrap');
    assert.equal(pRows.length, 2);
    assert.equal(
      pRows[0].querySelector('.stm-subtle-import-time'),
      null,
      '无记录的历史存量预设不显示伪造时间',
    );
    assert.equal(
      pRows[1].querySelector('.stm-subtle-import-time')?.textContent,
      '11-22',
      '记录了导入时间的预设展示轻量时间微标',
    );

    // 4. 验证未进卡「角色名录」与进卡后「角色档案」均展示导入时间
    const cwDock = createCharWorldDock({ getContext: () => activeCtx, store });
    cwDock.open('char');
    const heroSub = doc.getElementById('stm-char-world-dock').querySelector('.stm-cw-hero-sub');
    assert.match(heroSub.textContent, /导入$/, '角色档案副标题展示轻量导入日期');

    activeCtx.characterId = undefined;
    cwDock.refresh();
    const dirTime = doc
      .getElementById('stm-char-world-dock')
      .querySelector('.stm-cw-dir-row')
      .querySelector('.stm-subtle-import-time');
    assert.ok(dirTime && dirTime.textContent.includes('11-22'), '角色名录标题行右侧展示导入日期');

    cwDock.destroy();
    presetDock.destroy();
    readerDock.destroy();
    atmosphere.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.8.9: 对话侧边三键悬浮胶囊（默认关闭 / 单点翻5楼 / 连戳两下浮出到顶到底 / 底栏上方与两侧外挂按钮无损收纳）', async () => {
  const prevDoc = globalThis.document;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;

  try {
    const {
      createDoubleTapTracker,
      createFloatCapsule,
      discoverInputClutterItems,
      stepChatByFloors,
    } = await import('../src/shell/float-capsule.js');
    const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');

    // 1. 默认关闭校验
    const def = normalizeSettings({});
    assert.equal(def.floatCapsuleEnabled, false, '悬浮胶囊默认关闭');
    assert.equal(def.floatCapsuleSide, 'right');
    assert.equal(def.floatCapsuleTopPct, 62);

    // 2. 构造真实 #chat（15 楼消息 + #show_more_messages）与 #form_sheld（含 #qr--bar 脚本按钮 + #leftSendForm 月亮按钮）
    const sheld = doc.createElement('div');
    sheld.id = 'sheld';
    const chat = doc.createElement('div');
    chat.id = 'chat';
    chat.clientHeight = 500;
    chat.scrollHeight = 3000;
    chat.scrollTop = 2400;

    let showMoreClicked = 0;
    const showMoreEl = doc.createElement('div');
    showMoreEl.id = 'show_more_messages';
    showMoreEl.textContent = 'Show more messages';
    showMoreEl.addEventListener('click', () => {
      showMoreClicked += 1;
    });
    chat.append(showMoreEl);

    for (let i = 0; i < 15; i += 1) {
      const m = doc.createElement('div');
      m.className = 'mes';
      m.offsetTop = i * 200;
      m.offsetHeight = 180;
      chat.append(m);
    }

    const formSheld = doc.createElement('div');
    formSheld.id = 'form_sheld';
    const sendForm = doc.createElement('div');
    sendForm.id = 'send_form';

    const qrBar = doc.createElement('div');
    qrBar.id = 'qr--bar';
    const qrButtons = doc.createElement('div');
    qrButtons.className = 'qr--buttons';

    let greetingMgrClicks = 0;
    const thBtn1 = doc.createElement('div');
    thBtn1.className = 'qr--button menu_button';
    thBtn1.textContent = '开场白管理';
    thBtn1.addEventListener('click', () => {
      greetingMgrClicks += 1;
    });

    let gazetteClicks = 0;
    const thBtn2 = doc.createElement('div');
    thBtn2.className = 'qr--button menu_button';
    thBtn2.textContent = '显隐邸报';
    thBtn2.addEventListener('click', () => {
      gazetteClicks += 1;
    });
    qrButtons.append(thBtn1, thBtn2);
    qrBar.append(qrButtons);

    const nonQR = doc.createElement('div');
    nonQR.id = 'nonQRFormItems';
    const leftSend = doc.createElement('div');
    leftSend.id = 'leftSendForm';

    let moonSawClickingFlag = false;
    let moonClicks = 0;
    const moonBtn = doc.createElement('div');
    moonBtn.id = 'sjm-moon-trigger';
    moonBtn.className = 'fa-solid fa-moon interactable';
    moonBtn.addEventListener('click', () => {
      moonClicks += 1;
      moonSawClickingFlag = moonBtn.dataset?.stmClicking === '1';
    });

    const optBtn = doc.createElement('div');
    optBtn.id = 'options_button';
    optBtn.className = 'fa-solid fa-bars interactable';
    const wandBtn = doc.createElement('div');
    wandBtn.id = 'extensionsMenuButton';
    wandBtn.className = 'fa-solid fa-wand-magic-sparkles interactable';
    leftSend.append(moonBtn, optBtn, wandBtn);

    const textarea = doc.createElement('textarea');
    textarea.id = 'send_textarea';
    const visionBtn = doc.createElement('button');
    visionBtn.id = 'stm-chat-vision-btn';
    visionBtn.className = 'stm-chat-vision-btn';
    const rightSend = doc.createElement('div');
    rightSend.id = 'rightSendForm';
    const sendBut = doc.createElement('div');
    sendBut.id = 'send_but';
    rightSend.append(sendBut);

    nonQR.append(leftSend, textarea, visionBtn, rightSend);
    sendForm.append(qrBar, nonQR);
    formSheld.append(sendForm);
    sheld.append(chat, formSheld);
    doc.body.append(sheld);

    // 3. 验证扫描器精准识别外挂项且零误伤核心按钮
    const scanRes = discoverInputClutterItems(doc);
    assert.equal(scanRes.items.length, 3, '应精准识别 2 个上方横条脚本钮 + 1 个左侧月亮图标');
    assert.deepEqual(
      scanRes.items.map(it => it.label),
      ['开场白管理', '显隐邸报', '角色设置'],
    );
    assert.equal(scanRes.hostNodes.includes(optBtn), false, '三横菜单严禁被收纳');
    assert.equal(scanRes.hostNodes.includes(wandBtn), false, '魔法棒严禁被收纳');
    assert.equal(scanRes.hostNodes.includes(visionBtn), false, '伴侣发图键严禁被收纳');
    assert.equal(scanRes.hostNodes.includes(sendBut), false, '发送纸飞机严禁被收纳');

    // 4. 验证连戳追踪器纯状态机
    const tracker = createDoubleTapTracker({ windowMs: 750 });
    assert.equal(tracker.recordTap('up', 1000).showQuickJump, false, '第1次点击不弹到顶');
    const secondUp = tracker.recordTap('up', 1350);
    assert.equal(secondUp.showQuickJump, true, '750ms内连戳第2下弹出到顶');
    assert.equal(secondUp.mode, 'top');
    assert.equal(tracker.recordTap('down', 1500).showQuickJump, false, '换方向第1下重新计数');

    // 5. 验证组件挂载、设置面板开启、翻 5 楼、连戳出到顶到底、点击收纳项触发原按钮
    const ctx = {
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'sjm.png', name: '沈既明' }],
      chat: [{ is_user: false, mes: '正文' }],
      extensionSettings: {},
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    let homeCloaked = false;
    const capsule = createFloatCapsule({
      root: win,
      getContext: () => ctx,
      store,
      isHomeCloaked: () => homeCloaked,
    });
    capsule.refresh();
    assert.equal(doc.getElementById('stm-float-capsule'), null, '默认关闭时不挂载 DOM 且不隐藏底栏');
    assert.equal(qrBar.dataset?.stmClutterHidden, undefined);

    // 验证设置弹窗「对话顶栏样式」卡片中包含该开关并点击开启
    const dlg = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge: { getRegisteredHandle: () => null, syncModuleEnabled: async () => {} },
      stmVersion: '0.8.9',
    });
    dlg.open('modules');
    const switchTitles = doc
      .getElementById('stm-settings-dialog')
      .querySelectorAll('.stm-switch-title')
      .map(n => n.textContent);
    assert.equal(
      switchTitles.includes('悬浮快捷栏与底栏收纳'),
      true,
      '对话顶栏样式卡片下展示悬浮胶囊开关',
    );
    dlg.close();

    store.update({ floatCapsuleEnabled: true });
    capsule.refresh();

    const capNode = doc.getElementById('stm-float-capsule');
    assert.ok(capNode && !capNode.hidden, '开启后在对话中显示悬浮圆球组');
    assert.match(capNode.style.top, /^\d+px$/, '采用真实视口像素 top 定位，杜绝移动端 % 容器高度卡顶');
    assert.ok(parseFloat(capNode.style.top) >= 58, '像素 top 严格避让顶栏安全区');
    assert.equal(qrBar.dataset?.stmClutterHidden, '1', '#qr--bar 被无损标记折叠');
    assert.equal(moonBtn.dataset?.stmClutterHidden, '1', '#leftSendForm 月亮钮被无损标记折叠');
    assert.equal(optBtn.dataset?.stmClutterHidden, undefined, '三横按钮原位完好保留');
    assert.equal(
      capNode.querySelector('.stm-float-badge'),
      null,
      '外层圆球零数字红点角标，极致低存在感',
    );

    // 单点上箭头：从 scrollTop=2400（第 12 楼）向上翻 5 楼到第 7 楼（top=1400-8=1392），且不弹「到顶」
    const upBtn = capNode.querySelector('.stm-float-up');
    const downBtn = capNode.querySelector('.stm-float-down');
    const bagBtn = capNode.querySelector('.stm-float-bag');
    const quickJumpBtn = capNode.querySelector('.stm-float-quick-jump');

    upBtn.click();
    assert.equal(chat.scrollTop, 1392, '单点上翻精准上跳 5 楼');
    assert.equal(quickJumpBtn.hidden, true, '单点不弹出到顶胶囊');

    // 紧接着再戳一下上箭头：继续上翻 5 楼（第 2 楼 392），同时浮出「到顶」小胶囊！
    upBtn.click();
    assert.equal(chat.scrollTop, 392, '连戳第2下照常再翻 5 楼，绝不手快误飞');
    assert.equal(quickJumpBtn.hidden, false, '连戳两下浮出「到顶」快捷胶囊');
    assert.match(
      [quickJumpBtn.textContent, ...quickJumpBtn.children.map(c => c.textContent)].join(''),
      /到顶/,
    );

    // 点击「到顶」胶囊直达 scrollTop = 0；再在顶部点上翻自动触发 #show_more_messages
    quickJumpBtn.click();
    assert.equal(chat.scrollTop, 0, '点击「到顶」一键直达顶部');
    assert.equal(quickJumpBtn.hidden, true, '跳顶后自动收起快捷胶囊');
    stepChatByFloors(chat, -5, { smooth: false });
    assert.equal(showMoreClicked, 1, '已处于顶部时继续上翻自动触发 #show_more_messages 加载历史');

    // 连戳两下下箭头 -> 浮出「到底」并一键沉底
    downBtn.click();
    assert.equal(chat.scrollTop, 992, '从第0楼向下翻 5 楼至第 5 楼');
    assert.equal(quickJumpBtn.hidden, true);
    downBtn.click();
    assert.equal(quickJumpBtn.hidden, false, '连戳两下下箭头浮出「到底」快捷胶囊');
    quickJumpBtn.click();
    assert.equal(chat.scrollTop, 3000, '点击「到底」一键沉底');

    // 点中间收纳键展开面板，点击「角色设置」（月亮钮）与「显隐邸报」无损透传原按钮事件
    bagBtn.click();
    assert.equal(capsule.isOpen(), true);
    const popItems = capNode.querySelector('.stm-float-popover').querySelectorAll('.stm-float-pop-item');
    assert.equal(popItems.length, 3);
    popItems[2].click(); // 角色设置 (moonBtn)
    assert.equal(moonClicks, 1, '点击收纳项触发原月亮按钮 click');
    assert.equal(
      moonSawClickingFlag,
      true,
      '触发 click 瞬间挂载 data-stm-clicking="1" 保障 getBoundingClientRect 坐标有效',
    );
    assert.equal(capsule.isOpen(), false, '触发卡片功能后自动收起收纳气泡避免遮挡');

    bagBtn.click();
    capNode.querySelector('.stm-float-popover').querySelectorAll('.stm-float-pop-item')[0].click();
    assert.equal(greetingMgrClicks, 1);

    // 6. 验证野生悬浮球吸纳、按角色记忆与一键放出，以及无收纳项时自动隐去中间收纳球
    let dlbaoBallClicks = 0;
    const wildBall = doc.createElement('button');
    wildBall.id = 'dlbao-ball';
    wildBall.setAttribute('aria-label', '打开大梁邸报');
    wildBall.style.position = 'fixed';
    wildBall.style.width = '52px';
    wildBall.style.height = '52px';
    wildBall.offsetWidth = 52;
    wildBall.offsetHeight = 52;
    wildBall.textContent = '报';
    wildBall.addEventListener('click', () => {
      dlbaoBallClicks += 1;
    });
    doc.body.append(wildBall);

    capsule.refresh();
    bagBtn.click();
    const absorbBtn = capNode.querySelector('.stm-float-absorb-btn');
    assert.ok(absorbBtn, '收纳面板自动识别页面上的小型野生悬浮挂件并提供一键收起');
    absorbBtn.click();

    assert.equal(wildBall.dataset?.stmClutterHidden, '1', '野生悬浮球被收纳后立即隐去');
    assert.deepEqual(store.get().floatTuckedSelectors.__global__, ['id:dlbao-ball']);
    assert.match(
      capNode.querySelector('.stm-float-pop-title')?.textContent || '',
      /已收纳 \(4\)/,
      '数量仅在展开收纳面板后的标题内克制呈现',
    );

    const wildMainBtn = capNode.querySelector('.stm-float-tucked-chip').querySelector('.stm-float-pop-item');
    wildMainBtn.click();
    assert.equal(dlbaoBallClicks, 1, '点击收纳仓内的野生悬浮球正常触发其面板开关');

    // 点右侧放出按钮还原野生悬浮球
    bagBtn.click();
    const releaseBtn = capNode.querySelector('.stm-float-item-release');
    releaseBtn.click();
    assert.equal(wildBall.dataset?.stmClutterHidden, undefined, '点放出后野生悬浮球恢复页面显示');
    assert.equal(store.get().floatTuckedSelectors.__global__, undefined);
    capsule.close();

    // 当卡片没有任何可收纳按钮时，中间收纳球自动隐去，只留上下两颗独立翻楼球
    qrBar.remove();
    moonBtn.remove();
    wildBall.remove();
    capsule.refresh();
    assert.equal(bagBtn.hidden, true, '无任何可收纳项时自动隐藏中间收纳球');
    assert.equal(upBtn.hidden, false, '上翻圆球保持显示');
    assert.equal(downBtn.hidden, false, '下翻圆球保持显示');

    // 退回书架首页时自动隐藏，关闭开关后 100% 无损还原所有底栏标记
    homeCloaked = true;
    capsule.refresh();
    assert.equal(capNode.hidden, true, '书架首页净空态自动隐去悬浮胶囊');

    homeCloaked = false;
    store.update({ floatCapsuleEnabled: false });
    capsule.refresh();
    assert.equal(capNode.hidden, true);

    dlg.destroy();
    capsule.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('turbo engine 2.0: 88 楼长对话动态保留最近 20 楼 -> 一键回顶至 68 楼 -> 点击向前再展开 20 楼至 48 楼 -> 第 0 楼美化 CSS 驻留守护 & 回到底部自动回收', async () => {
  const prevDoc = globalThis.document;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;

  try {
    const {
      AUTO_KEEP_FLOORS_DESKTOP,
      AUTO_KEEP_FLOORS_MOBILE,
      MOBILE_STREAMING_FPS_CAP,
      createPerfEngine,
      extractSafeStyleCss,
      formatShowMoreLabel,
      resolveEffectiveKeepFloors,
    } = await import('../src/shell/perf-engine.js');
    const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');

    // 1. 纯函数与分端自适应策略校验
    assert.equal(resolveEffectiveKeepFloors(0, false), AUTO_KEEP_FLOORS_DESKTOP, '电脑端自动模式宽裕保留 60 楼零限制感');
    assert.equal(resolveEffectiveKeepFloors(0, true), AUTO_KEEP_FLOORS_MOBILE, '手机端自动模式守护 24 楼防闪退');
    assert.equal(resolveEffectiveKeepFloors(20, false), 20, '手动指定 20 楼在双端均严格生效');
    assert.equal(
      extractSafeStyleCss('开场白<style>.card-box { color: gold; }</style><script>evil()</script>'),
      '.card-box { color: gold; }',
    );
    assert.equal(formatShowMoreLabel(68, 20), '↑ 展开前 20 楼（上方还有 68 楼已收起防卡顿）');
    assert.equal(formatShowMoreLabel(12, 20), '↑ 展开上方剩余 12 楼历史对话');

    // 2. 构造完整 88 楼聊天（mesid 0..87，第 0 楼内嵌角色卡全局美化 <style>，各楼带同源前端卡 iframe）
    const allChatMessages = Array.from({ length: 88 }, (_, id) => ({
      mes: id === 0 ? '<style>.custom-rp-card { border-radius: 14px; }</style>第0楼开场白' : `第${id}楼正文`,
      is_user: id % 2 === 1,
      name: id % 2 === 1 ? '清砚' : '角色',
    }));
    const powerUserSettings = { chat_truncation: 100, streaming_fps: 30 };
    const hostCtx = {
      extensionSettings: {},
      chatId: 'long-88-chat',
      characterId: 0,
      chat: allChatMessages,
      powerUserSettings,
      saveSettingsDebounced: () => {},
    };
    const store = createSettingsStore({ getContext: () => hostCtx });

    // 默认值校验：keepFloors = 0（智能自适应）、每次向前展开 20 楼
    assert.equal(store.get().turboConfig.floorWindowEnabled, true);
    assert.equal(store.get().turboConfig.keepFloors, 0);
    assert.equal(store.get().turboConfig.loadStepFloors, 20);

    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    chatEl.clientHeight = 500;
    doc.body.append(chatEl);

    const makeMesNode = id => {
      const m = doc.createElement('div');
      m.className = 'mes';
      m.setAttribute('mesid', String(id));
      m.offsetHeight = 100;
      if (id === 0) {
        const st = doc.createElement('style');
        st.textContent = '.custom-rp-card { border-radius: 14px; }';
        m.append(st);
      }
      const img = doc.createElement('img');
      const iframe = doc.createElement('iframe');
      const iframeDoc = createMiniDomHarness().doc;
      iframe.contentDocument = iframeDoc;
      m.append(img, iframe);
      return m;
    };

    const recalcScrollLayout = (stickBottom = false) => {
      const mesCount = chatEl.children.filter(c => c.classList.contains('mes')).length;
      chatEl.scrollHeight = Math.max(500, mesCount * 100);
      if (stickBottom) {
        chatEl.scrollTop = Math.max(0, chatEl.scrollHeight - chatEl.clientHeight);
      }
    };

    // 初始页面挂了全部 88 楼（模拟边聊边堆积到 88 楼且玩家位于底部）
    for (let i = 0; i < 88; i += 1) {
      chatEl.append(makeMesNode(i));
    }
    recalcScrollLayout(true);

    let hostBubbleTriggered = 0;
    doc.body.addEventListener('click', evt => {
      if (evt?.target?.id === 'show_more_messages') {
        hostBubbleTriggered += 1;
      }
    });

    // 模拟酒馆原生 showMoreMessages(count)：在 #show_more_messages 后插入前 count 楼
    let lastRequestedStep = 0;
    const mockShowMoreMessages = async stepCount => {
      lastRequestedStep = stepCount;
      const curMes = chatEl.children.filter(c => c.classList.contains('mes'));
      const firstId = Number(curMes[0]?.getAttribute('mesid') || 0);
      const startId = Math.max(0, firstId - stepCount);
      const banner = chatEl.children.find(c => c.id === 'show_more_messages');
      const prevH = chatEl.scrollHeight;
      for (let id = firstId - 1; id >= startId; id -= 1) {
        const node = makeMesNode(id);
        if (banner) {
          const idx = chatEl.children.indexOf(banner);
          chatEl.children.splice(idx + 1, 0, node);
          node.parentNode = chatEl;
        } else {
          chatEl.prepend(node);
        }
      }
      if (startId === 0 && banner) banner.remove();
      recalcScrollLayout(false);
      chatEl.scrollTop = chatEl.scrollHeight - prevH;
    };

    // Mock IntersectionObserver to test offscreen iframe animation hibernation & early wakeup
    let ioCallback = null;
    class MockIO {
      constructor(cb) {
        ioCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }

    const runtimeEnv = {
      ...win,
      innerWidth: 1440,
      innerHeight: 900,
      navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 0 },
      document: doc,
      IntersectionObserver: MockIO,
      requestAnimationFrame: fn => {
        fn();
        return 0;
      },
    };

    const perf = createPerfEngine({
      store,
      getContext: () => hostCtx,
      root: runtimeEnv,
      loadMoreFloors: mockShowMoreMessages,
    });

    // 3A. 电脑端测试：默认自动模式保留宽裕 60 楼（mesid 28..87），且 streaming_fps 保持 30 丝毫不改！
    perf.refresh({ forcePrune: true });
    let renderedMes = chatEl.children.filter(c => c.classList.contains('mes'));
    assert.equal(renderedMes.length, 60, '电脑端自动模式宽裕保留 60 楼 (28..87)');
    assert.equal(powerUserSettings.chat_truncation, 60);
    assert.equal(powerUserSettings.streaming_fps, 30, '电脑端完全不触碰原生 30fps 流式帧率');

    // 验证离屏同源前端卡 iframe 穿透暂停动画，进入 960px 预热范围时立即唤醒恢复！
    assert.ok(ioCallback, '挂载 IntersectionObserver 追踪离屏楼层');
    const sampleHibernateMes = renderedMes[0];
    const sampleIframe = sampleHibernateMes.querySelector('iframe');
    ioCallback([{ target: sampleHibernateMes, isIntersecting: false }]);
    assert.equal(sampleHibernateMes.dataset.stmOffscreen, '1');
    assert.equal(
      sampleIframe.contentDocument.documentElement.dataset.stmIframePaused,
      '1',
      '滚出屏幕两屏外的前端卡 iframe 自动暂停空转 CSS 动画',
    );
    ioCallback([{ target: sampleHibernateMes, isIntersecting: true }]);
    assert.equal(sampleHibernateMes.dataset.stmOffscreen, undefined);
    assert.equal(
      sampleIframe.contentDocument.documentElement.dataset.stmIframePaused,
      undefined,
      '靠近视口 960px 预热区时提前无感唤醒恢复动画',
    );

    // 3B. 切换为手机端视口：自动收紧至 24 楼（mesid 64..87），且 streaming_fps 温和托管至 15fps！
    runtimeEnv.innerWidth = 390;
    runtimeEnv.innerHeight = 844;
    runtimeEnv.navigator = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', maxTouchPoints: 5 };
    recalcScrollLayout(true);
    perf.refresh({ forcePrune: true });
    renderedMes = chatEl.children.filter(c => c.classList.contains('mes'));
    assert.equal(renderedMes.length, 24, '手机端自动模式精准守护 24 楼');
    assert.equal(powerUserSettings.chat_truncation, 24);
    assert.equal(powerUserSettings.streaming_fps, MOBILE_STREAMING_FPS_CAP, '手机端温和平衡流式帧率至 15fps 降温防卡');

    // 4. 在设置中心内联展开流畅渲染引擎卡片，点快捷胶囊切换为手动「20楼」 -> 验证 88->68->48 楼闭环！
    const dlg = createSettingsDialog({
      getContext: () => hostCtx,
      store,
      moduleBridge: { getRegisteredHandle: () => null, syncModuleEnabled: async () => {} },
      onForcePruneTurbo: () => perf.refresh({ forcePrune: true }),
    });
    dlg.open('modules');
    let foldTrigger = doc.getElementById('stm-settings-dialog').querySelector('.stm-turbo-fold-trigger');
    assert.ok(foldTrigger, '流畅渲染引擎右侧提供楼层设置按钮');
    assert.match(foldTrigger.textContent, /智能楼层/, '默认自动档温和显示「智能楼层」');
    foldTrigger.click();

    const pills = doc.getElementById('stm-settings-dialog').querySelectorAll('.stm-turbo-pill');
    const pill20 = pills.find(p => p.textContent === '20楼');
    assert.ok(pill20, '展开面板提供 20楼 快捷胶囊');
    recalcScrollLayout(true);
    pill20.click();

    renderedMes = chatEl.children.filter(c => c.classList.contains('mes'));
    assert.equal(renderedMes.length, 20, '切换为 20楼 后屏幕仅保留最近 20 楼 (mesid 68..87)');
    assert.equal(renderedMes[0].getAttribute('mesid'), '68', '窗口首楼精准为第 68 楼');
    assert.equal(renderedMes.at(-1).getAttribute('mesid'), '87', '窗口末楼精准为第 87 楼（共 88 楼）');
    assert.equal(powerUserSettings.chat_truncation, 20);

    // 验证第 0 楼被收起后，其全局美化 <style> 自动驻留到 <head> 守护锚点！
    const styleAnchor = doc.getElementById('stm-floor0-style-anchor');
    assert.ok(styleAnchor, '第 0 楼卸载后自动生成 #stm-floor0-style-anchor 守护样式');
    assert.match(styleAnchor.textContent, /\.custom-rp-card/, '第 0 楼美化 CSS 完整驻留不崩');

    const banner68 = doc.getElementById('show_more_messages');
    assert.ok(banner68, '顶部自动挂载 #show_more_messages');
    assert.equal(banner68.textContent, '↑ 展开前 20 楼（上方还有 68 楼已收起防卡顿）');

    // 5. 玩家一键回顶（scrollTop = 0，直达第 68 楼），点击横条向前再展开 20 楼 -> 变成 48..87 楼！
    chatEl.scrollTop = 0;
    banner68.click();
    await new Promise(r => setTimeout(r, 10));

    assert.equal(hostBubbleTriggered, 0, '捕获阶段同步阻断冒泡，绝不重复触发酒馆原生整百楼加载');
    assert.equal(lastRequestedStep, 20, '精准按配置的 20 楼步长向前加载');
    renderedMes = chatEl.children.filter(c => c.classList.contains('mes'));
    assert.equal(renderedMes.length, 40, '展开后共渲染 40 楼 (48..87)');
    assert.equal(renderedMes[0].getAttribute('mesid'), '48', '向前精准展开出 48..67 楼');
    assert.equal(
      doc.getElementById('show_more_messages')?.textContent,
      '↑ 展开前 20 楼（上方还有 48 楼已收起防卡顿）',
      '横条实时刷新剩余 48 楼计数',
    );

    // 玩家停留在上方阅读时（scrollTop 在上方），即使触发重算也绝不抽走刚展开的楼层！
    chatEl.scrollTop = 200;
    perf.pruneNow();
    assert.equal(
      chatEl.children.filter(c => c.classList.contains('mes')).length,
      40,
      '玩家在上方回看历史时绝不擅自收起楼层',
    );

    // 6. 玩家看完历史回到底部继续发完下一轮回复（handleGenerationEnded）-> 自动回收回 20 楼轻快窗口！
    recalcScrollLayout(true);
    perf.handleGenerationEnded();
    renderedMes = chatEl.children.filter(c => c.classList.contains('mes'));
    assert.equal(renderedMes.length, 20, '回到底部继续对话后自动收回临时展开的旧楼层');
    assert.equal(renderedMes[0].getAttribute('mesid'), '68');

    // 7. 关闭流畅渲染引擎 -> 100% 无损归还玩家原本的 chat_truncation=100、streaming_fps=30 并清理样式锚点
    store.update({ modules: { turbo: false } });
    perf.refresh();
    assert.equal(powerUserSettings.chat_truncation, 100, '关闭引擎后无损归还原生 chat_truncation=100');
    assert.equal(powerUserSettings.streaming_fps, 30, '关闭引擎后无损归还原生 streaming_fps=30');
    assert.equal(doc.getElementById('stm-floor0-style-anchor'), null, '关闭引擎后清理驻留样式节点');

    dlg.destroy();
    perf.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.9.1 ecosystem compat, pure-reading bottom fill & hoarder shallow/chunked directory', async () => {
  const [{ createTopbar }, { createHomeCloak }, { discoverInputClutterItems, inspectWildFloatingCandidate }, { createCharWorldDock }] =
    await Promise.all([
      import('../src/shell/topbar.js'),
      import('../src/shell/home-cloak.js'),
      import('../src/shell/float-capsule.js'),
      import('../src/modules/char-world-dock.js'),
    ]);

  // 1. CSS 架构自检：全屏纯享阅读脱离 Flex 占位防黑边 + 博客小站 #hp-addr 零残影细线 + 头图标尺
  const suiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const rawCss = fs.readFileSync(path.join(suiteRoot, 'style.css'), 'utf8');
  const cssNoComments = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(
    cssNoComments.includes('html body.stm-shell-active.stm-pure-reading:not(.stm-home-cloak) #form_sheld#form_sheld') &&
      cssNoComments.includes('html body.stm-shell-active.stm-pure-reading:not(.stm-home-cloak) #chat#chat:not(.jd-bookshelf-home)'),
    '全屏纯享阅读必须成套双 ID 接管 #chat#chat 与 #form_sheld#form_sheld，彻底消除 movingUI/主题下的底部黑框裁切',
  );
  assert.ok(
    cssNoComments.includes('html body.stm-shell-active:not(.stm-native-topbar) #top-bar > :not(#top-settings-holder)'),
    '伴侣顶栏模式必须隐藏 #top-bar 内附属地址栏（如 #hp-addr），杜绝压缩后遗留 1px 横线',
  );
  assert.ok(
    cssNoComments.includes('body.stm-shell-active.stm-pure-reading .ih-floating-ball') &&
      cssNoComments.includes('body.stm-shell-active.stm-pure-reading .ih-floating-panel'),
    '全屏纯享阅读必须同步淡出 ST-QuickBar 悬浮条',
  );
  assert.ok(
    cssNoComments.includes('body.stm-shell-active.jd-bookshelf-home-active #chat.jd-bookshelf-home > .hp-image-banner'),
    '书架首页必须兼容博客小站 .hp-image-banner 头图与轮播排序',
  );
  assert.ok(ICON_NAMES.includes('heart'), '图标库必须包含 1.5px 线性 heart 图标');

  const prevDoc = globalThis.document;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  try {
    // 2. ST-QuickBar & QR助手 (uhhhh15/QR) 礼让与防误收验证
    const formSheld = doc.createElement('div');
    formSheld.id = 'form_sheld';
    const sendForm = doc.createElement('form');
    sendForm.id = 'send_form';

    const ihToolbar = doc.createElement('div');
    ihToolbar.id = 'input_helper_toolbar';
    const ihUndoBtn = doc.createElement('button');
    ihUndoBtn.className = 'input-helper-btn';
    ihUndoBtn.textContent = '撤回';
    ihToolbar.append(ihUndoBtn);

    const qrBar = doc.createElement('div');
    qrBar.id = 'qr--bar';
    const hiddenByQra = doc.createElement('div');
    hiddenByQra.className = 'qr--buttons qrq-hidden-by-plugin';
    const qrBtnInside = doc.createElement('div');
    qrBtnInside.className = 'qr--button';
    qrBtnInside.textContent = '状态栏';
    hiddenByQra.append(qrBtnInside);
    qrBar.append(hiddenByQra);

    const nonQr = doc.createElement('div');
    nonQr.id = 'nonQRFormItems';
    const leftSend = doc.createElement('div');
    leftSend.id = 'leftSendForm';
    const rocketBtn = doc.createElement('div');
    rocketBtn.id = 'quick-reply-rocket-button';
    rocketBtn.className = 'interactable';
    rocketBtn.title = '快速回复菜单';
    leftSend.append(rocketBtn);
    nonQr.append(leftSend);

    sendForm.append(ihToolbar, qrBar, nonQr);
    formSheld.append(sendForm);
    doc.body.append(formSheld);
    doc.body.classList.add('qra-enabled');

    assert.equal(isQrAssistantActive(doc), true);
    assert.equal(isQuickBarActive(doc), true);

    const clutter = discoverInputClutterItems(doc);
    assert.equal(
      clutter.items.length,
      0,
      '伴侣悬浮球绝不误收 ST-QuickBar 输入辅助条、不抢收 QR助手小火箭及已被 qrq-hidden-by-plugin 接管的容器',
    );

    const ihPanel = doc.createElement('div');
    ihPanel.className = 'ih-floating-panel ih-fp-open';
    ihPanel.style.position = 'fixed';
    ihPanel.offsetWidth = 36;
    ihPanel.offsetHeight = 120;
    assert.equal(inspectWildFloatingCandidate(ihPanel, globalThis), null, '不误把 ST-QuickBar 展开悬浮面板当成野生小挂件');

    // 3. 博客小站 (QuietRoom.org) 无感兼容验证（未安装时完全隐形，激活后伴侣顶栏与书架首页自动浮现 ♡ 侧栏开关）
    const topBar = doc.createElement('div');
    topBar.id = 'top-bar';
    const topHolder = doc.createElement('div');
    topHolder.id = 'top-settings-holder';
    topBar.append(topHolder);

    const sheld = doc.createElement('div');
    sheld.id = 'sheld';
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    sheld.append(chatEl);
    doc.body.prepend(topBar, sheld);

    let activeCharId = 0;
    const extSettings = {};
    const hostCtx = {
      get characterId() {
        return activeCharId;
      },
      characters: [{ name: '尤瑞星', avatar: 'yuruixing.png' }],
      extensionSettings: extSettings,
      saveSettingsDebounced: () => {},
    };
    const store = createSettingsStore({ getContext: () => hostCtx });
    store.update({ topbarMode: 'rp' }, { silent: true });
    const bridge = createModuleBridge({ getContext: () => hostCtx, store });

    const topbar = createTopbar({
      getContext: () => hostCtx,
      store,
      moduleBridge: bridge,
    });
    topbar.refresh();

    const qrTopBtn = doc.querySelector('.stm-topbar-qr-side');
    assert.ok(qrTopBtn, '伴侣顶栏已预置博客小站桥接按钮节点');
    assert.equal(qrTopBtn.hidden, true, '未启用博客小站时按钮 100% 隐藏零痕迹');

    // 模拟博客小站挂载 (#hp-addr + #hp-side + body.hp-js)
    const hpAddr = doc.createElement('div');
    hpAddr.id = 'hp-addr';
    const hpSideBtn = doc.createElement('button');
    hpSideBtn.className = 'hp-side-btn';
    let nativeSideClicks = 0;
    hpSideBtn.addEventListener('click', () => {
      nativeSideClicks += 1;
      doc.body.classList.toggle('hp-side-open');
    });
    hpAddr.append(hpSideBtn);
    topBar.append(hpAddr);

    const hpSide = doc.createElement('aside');
    hpSide.id = 'hp-side';
    sheld.append(hpSide);
    doc.body.classList.add('hp-js');

    assert.equal(isQuietRoomActive(doc), true);
    topbar.refresh();
    assert.equal(qrTopBtn.hidden, false, '启用博客小站后伴侣顶栏自动亮出 ♡ 侧栏按钮');

    qrTopBtn.click();
    assert.equal(nativeSideClicks, 1, '点击伴侣顶栏 ♡ 优先复用博客小站原生 .hp-side-btn 逻辑');
    assert.equal(isQuietRoomSidebarOpen(doc), true);
    assert.equal(qrTopBtn.classList.contains('is-active'), true);

    // 切回书架首页：验证书架右上角自动补齐 ♡ 侧栏入口
    activeCharId = undefined;
    const shelfRoot = doc.createElement('div');
    shelfRoot.className = 'jd-bookshelf';
    const shelfToolbar = doc.createElement('div');
    shelfToolbar.className = 'jd-shelf-toolbar';
    const nativeHomeBtn = doc.createElement('button');
    nativeHomeBtn.className = 'jd-tab jd-native-home';
    nativeHomeBtn.textContent = '原版首页';
    shelfToolbar.append(nativeHomeBtn);
    shelfRoot.append(shelfToolbar);
    chatEl.append(shelfRoot);
    doc.body.classList.add('jd-bookshelf-home-active');

    const homeCloak = createHomeCloak({
      getContext: () => hostCtx,
      store,
    });
    homeCloak.refresh();
    const shelfQrBtn = shelfToolbar.querySelector('.stm-shelf-qr-btn');
    assert.ok(shelfQrBtn, '伴侣模式书架首页右上角自动提供博客小站 ♡ 侧栏按钮');
    shelfQrBtn.click();
    assert.equal(isQuietRoomSidebarOpen(doc), false, '在书架首页点击 ♡ 亦可直接收放博客左栏');

    topbar.destroy();
    homeCloak.destroy();

    // 4. 大卡库 shallow 懒加载角色静默补全 + 防空字段覆盖护栏 + 60 张分批滚动名录
    const shallowStub = {
      shallow: true,
      name: '沈清秋',
      avatar: 'shen.png',
      data: {
        name: '沈清秋',
        character_version: '1.0',
        creator_notes: '清静峰峰主',
        tags: ['古风'],
        extensions: { world: '' },
      },
    };
    assert.throws(
      () => buildCharacterMergePayload(shallowStub, { world: '苍穹山派设定集' }),
      /shallow/,
      '未补全的 shallow 摘要卡严禁直接构造全量合并包，防止覆盖清空原始人设与开场白',
    );

    let getCharCalls = 0;
    let savedPayload = null;
    const manyChars = [shallowStub];
    for (let i = 1; i < 135; i += 1) {
      manyChars.push({
        shallow: true,
        name: `测试角色_${i}`,
        avatar: `char_${i}.png`,
        date_last_chat: 1700000000000 - i * 1000,
        data: { name: `测试角色_${i}`, tags: ['大卡库'] },
      });
    }
    const shallowCtx = {
      characterId: 0,
      characters: manyChars,
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      getThumbnailUrl: (_type, file) => `/thumbnail?type=avatar&file=${encodeURIComponent(file)}`,
      extensionSettings: extSettings,
      saveSettingsDebounced: () => {},
    };

    const mockFetch = async (url, init) => {
      const u = String(url);
      if (u.includes('api/characters/get')) {
        getCharCalls += 1;
        return {
          ok: true,
          async json() {
            return {
              name: '沈清秋',
              avatar: 'shen.png',
              description: '修雅端方，手执折扇的清静峰峰主。',
              personality: '外冷内热',
              scenario: '竹舍晨雾',
              first_mes: '师尊今日在竹舍煮茶。',
              mes_example: '',
              data: {
                name: '沈清秋',
                description: '修雅端方，手执折扇的清静峰峰主。',
                personality: '外冷内热',
                scenario: '竹舍晨雾',
                first_mes: '师尊今日在竹舍煮茶。',
                mes_example: '',
                creator_notes: '清静峰峰主',
                alternate_greetings: ['备用开场白二'],
                extensions: { world: '' },
              },
            };
          },
        };
      }
      if (u.includes('api/characters/merge-attributes')) {
        savedPayload = JSON.parse(init.body);
        return { ok: true, async json() { return { ok: true }; } };
      }
      throw new Error(`Unexpected URL: ${u}`);
    };

    await saveCharacterProfilePatch(
      { world: '苍穹山派设定集' },
      { getContext: () => shallowCtx, fetchImpl: mockFetch, doc },
    );
    assert.equal(getCharCalls, 1, '保存 shallow 角色前自动无感调用 /api/characters/get 补全完整设定');
    assert.equal(shallowStub.shallow, undefined, '补全后移除 shallow 标记');
    assert.equal(
      savedPayload.description,
      '修雅端方，手执折扇的清静峰峰主。',
      '补全后再提交合并，100% 保留角色原有描述与开场白不丢失',
    );
    assert.deepEqual(savedPayload.data.alternate_greetings, ['备用开场白二']);
    assert.equal(savedPayload.data.extensions.world, '苍穹山派设定集');

    // 验证未进卡时角色名录 60 张分批渲染与点击/滚动续载
    shallowCtx.characterId = undefined;
    const cwDock = createCharWorldDock({
      getContext: () => shallowCtx,
      store,
    });
    cwDock.open('char');
    const dirRowsInitial = doc.querySelectorAll('.stm-cw-dir-row');
    assert.equal(dirRowsInitial.length, 60, '135 张角色卡首次打开仅轻量渲染前 60 项秒开不卡');
    assert.ok(
      dirRowsInitial[0].querySelector('img')?.src.includes('/thumbnail?type=avatar'),
      '名录头像优先走酒馆轻量缩略图接口',
    );

    const moreBtn = doc.querySelector('.stm-cw-dir-more-hint');
    assert.ok(moreBtn, '底部提供续载提示按钮');
    moreBtn.click();
    assert.equal(doc.querySelectorAll('.stm-cw-dir-row').length, 120, '点击或滑到底部平滑续载下一批 60 项');
    doc.querySelector('.stm-cw-dir-more-hint')?.click();
    assert.equal(doc.querySelectorAll('.stm-cw-dir-row').length, 135, '全部 135 张卡完整加载无遗漏');
    cwDock.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.9.2: 悬浮原版顶栏零底透/零抽屉顶缝 + 搜索图标防重叠 + 智能楼层对称内边距 + 伴侣助手跨刷新持久化与手工清空', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevGetCs = globalThis.getComputedStyle;
  const prevFetch = globalThis.fetch;
  const { doc } = createMiniDomHarness();
  const win = { innerWidth: 390, innerHeight: 844, addEventListener() {}, removeEventListener() {} };
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const suiteCss = fs.readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'style.css'),
      'utf8',
    );
    assert.match(
      suiteCss,
      /\.stm-model-combo-input\s*\{\s*padding-left:\s*30px\s*!important;/,
      'API 与预设搜索输入框必须加 !important 防止宿主 input[type="text"] 覆盖导致文字叠在放大镜图标上',
    );
    assert.match(
      suiteCss,
      /\.stm-turbo-fold\s*\{[\s\S]*?padding:\s*10px\s+12px\s+12px;/,
      '智能楼层展开区必须带对称内边距，严禁贴死卡片左边框',
    );
    assert.match(
      suiteCss,
      /html body\.stm-shell-active\.stm-home-cloak:not\(\.movingUI\)\s+#sheld\s*\{[\s\S]*?top:\s*0\s*!important;[\s\S]*?--jd-home-inset-top:\s*var\(--stm-active-top-offset\);/,
      '书架首页 #sheld 从 0px 连续铺底防透明 #top-bar 漏出 #bg1 壁纸',
    );

    // 1. 验证悬浮胶囊顶栏（如《观月札记》：#top-bar 透明 64px，#top-settings-holder 可见底边 56px）下，抽屉紧贴 56px 零缝隙
    const topBar = doc.createElement('div');
    topBar.id = 'top-bar';
    topBar.getBoundingClientRect = () => ({ top: 0, bottom: 64, left: 0, right: 390, width: 390, height: 64 });
    const holder = doc.createElement('div');
    holder.id = 'top-settings-holder';
    holder.getBoundingClientRect = () => ({ top: 8, bottom: 56, left: 8, right: 382, width: 374, height: 48 });
    topBar.append(holder);
    doc.body.append(topBar);
    win.getComputedStyle = node =>
      node === topBar
        ? { display: 'block', visibility: 'visible', opacity: '1', backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', borderBottomWidth: '0px' }
        : { display: 'flex', visibility: 'visible', opacity: '1', backgroundColor: 'rgb(28, 28, 30)', backgroundImage: 'none', borderBottomWidth: '1px' };
    globalThis.getComputedStyle = win.getComputedStyle;

    const ctx = {
      extensionSettings: { st_mate: { topbarMode: 'native' } },
      mainApi: 'openai',
      chatCompletionSources: { openai: 'custom' },
      oai_settings: {
        chat_completion_source: 'custom',
        custom_url: 'https://api.example.com/v1',
        custom_model: 'gemini-4-flash',
      },
      characterId: 0,
      characters: [{ avatar: 'song.png', name: '宋仲庭' }],
      chat: [{ name: '宋仲庭', mes: '测试' }],
      chatCompletionSettings: {
        chat_completion_source: 'custom',
        custom_url: 'https://api.example.com/v1',
        custom_model: 'gemini-4-flash',
        prompts: [{ identifier: 'main', name: '主提示词', system_prompt: true, role: 'system', content: '基础规则' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
      },
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const topbar = createTopbar({
      getContext: () => ctx,
      store,
      moduleBridge: { getRegisteredHandle: () => null },
    });
    topbar.refresh();
    assert.equal(
      doc.documentElement.style.getPropertyValue('--stm-native-bar-offset'),
      '64px',
      '正文与书架避让高度保持完整 64px',
    );
    assert.equal(
      doc.documentElement.style.getPropertyValue('--stm-native-drawer-top'),
      '56px',
      '下拉面板顶边精准贴合可见顶栏底边 56px，消除 8px 空缝',
    );
    topbar.destroy();

    // 2. 验证预设馆伴侣助手生成方案后跨刷新完整保留（含待应用方案卡片与多轮上下文），仅手工点「清空对话」才清除
    const memMap = new Map();
    const mockStorage = {
      getItem: k => (memMap.has(k) ? memMap.get(k) : null),
      setItem: (k, v) => memMap.set(k, String(v)),
      removeItem: k => memMap.delete(k),
    };

    globalThis.fetch = async (url) => {
      if (String(url).includes('/api/secrets/read')) {
        return { ok: true, status: 200, json: async () => ({ api_key_custom: true }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  reply: '已为你配好折叠小剧场条目与美化正则。',
                  operations: [
                    {
                      type: 'add_entry',
                      name: '小剧场生成规则',
                      role: 'system',
                      content: '每轮末尾输出 <theater>...</theater>',
                      enabled: true,
                    },
                  ],
                }),
              },
            },
          ],
        }),
      };
    };

    const { PRESET_ASSISTANT_STORAGE_KEY, createPresetAssistantPanel } = await import(
      '../src/modules/preset-assistant.js?v=0.9.7'
    );

    const panel1 = createPresetAssistantPanel({
      getContext: () => ctx,
      store,
      storage: mockStorage,
    });
    const el1 = panel1.getElement();
    doc.body.append(el1);
    const textarea1 = el1.querySelector('.stm-ast-input');
    textarea1.value = '给我小剧场加个美化';
    textarea1.dispatchEvent({ type: 'input' });
    el1.querySelector('.stm-ast-send-btn').click();
    await new Promise(r => setTimeout(r, 30));

    assert.equal(panel1.hasPendingPlan(), true, '首次生成后存在待应用美化方案');
    assert.ok(mockStorage.getItem(PRESET_ASSISTANT_STORAGE_KEY), '方案自动落入本地持久化缓存');

    // 模拟用户没看/没点应用就直接刷新浏览器（销毁旧实例，新建全新实例）
    panel1.destroy();
    assert.ok(mockStorage.getItem(PRESET_ASSISTANT_STORAGE_KEY), '页面刷新卸载绝不误删未清空记录');

    const panel2 = createPresetAssistantPanel({
      getContext: () => ctx,
      store,
      storage: mockStorage,
    });
    assert.equal(panel2.getMessageCount(), 2, '刷新后完整恢复上一轮问答消息');
    assert.equal(panel2.hasPendingPlan(), true, '刷新后未应用的小剧场美化方案依然完整待命');
    const el2 = panel2.getElement();
    doc.body.append(el2);
    assert.equal(
      el2.findAll(n => n.classList.contains('stm-ast-plan-card')).length,
      1,
      '刷新重开直接渲染出上一轮修改方案预览卡片',
    );

    // 手工连点两次「清空对话 -> 确认清空?」后彻底清空内存与本地缓存
    const clearBtn2 = el2.findAll(n => n.classList.contains('stm-ghost-link'))[0];
    clearBtn2.click();
    clearBtn2.click();
    assert.equal(panel2.getMessageCount(), 0, '确认清空后消息列表归零');
    assert.equal(mockStorage.getItem(PRESET_ASSISTANT_STORAGE_KEY), null, '手工清空同步移除本地缓存');
    panel2.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.getComputedStyle = prevGetCs;
    globalThis.fetch = prevFetch;
  }
});

test('v0.9.4: 含特殊符号世界书归一化防失配防重导重复 + 双页签导览 + 正版授权观月札记日夜三模', async () => {
  const {
    inspectEmbeddedCharacterBook,
    loadHostWorldBook,
    matchExistingWorldBookName,
    resolveWorldInfoActivationState,
    sanitizeHostWorldBookName,
  } = await import('../src/modules/char-world-backend.js');
  const {
    MOON_NOTE_THEME_AUTO_NAME,
    MOON_NOTE_THEME_DAY_NAME,
    MOON_NOTE_THEME_NIGHT_NAME,
    applyMoonNoteTheme,
    buildMoonNoteThemeVariant,
  } = await import('../src/core/companion-kit.js');
  const { createWelcomeGuide } = await import('../src/shell/welcome-guide.js');

  // 1. 还原真实报错场景：角色卡名与绑书名含非法文件名符号 `<` (`人偶之家ᯠ.｡◡<„`)，
  //    服务端 `sanitize-filename` 落盘后 `world_names` 为 `人偶之家ᯠ.｡◡„`
  assert.equal(sanitizeHostWorldBookName('人偶之家ᯠ.｡◡<„'), '人偶之家ᯠ.｡◡„');
  assert.equal(
    matchExistingWorldBookName('人偶之家ᯠ.｡◡<„', ['普通书', '人偶之家ᯠ.｡◡„']),
    '人偶之家ᯠ.｡◡„',
  );

  const mockWorldData = {
    entries: {
      0: { uid: 0, comment: '人偶之家规则', constant: true, disable: false, key: [], content: '设定正文' },
    },
  };
  const mockWiMod = {
    world_names: ['人偶之家ᯠ.｡◡„'],
    selected_world_info: [],
    world_info: { charLore: [] },
    async loadWorldInfo(name) {
      return name === '人偶之家ᯠ.｡◡„' ? mockWorldData : null;
    },
  };
  const specialCtx = {
    characterId: 0,
    groupId: null,
    chatId: 'dollhouse_chat',
    characters: [
      {
        avatar: 'dollhouse.png',
        name: '人偶之家ᯠ.｡◡<„',
        data: {
          name: '人偶之家ᯠ.｡◡<„',
          extensions: { world: '人偶之家ᯠ.｡◡<„' },
          character_book: {
            name: '人偶之家ᯠ.｡◡<„',
            entries: [{ id: 0, comment: '人偶之家规则', content: '设定正文', constant: true }],
          },
        },
      },
    ],
    chatMetadata: {},
  };

  const act = resolveWorldInfoActivationState({
    getContext: () => specialCtx,
    worldInfoModule: mockWiMod,
  });
  assert.equal(act.defaultBookName, '人偶之家ᯠ.｡◡„', '含 < 的角色主书必须自动匹配到磁盘真实书名');
  assert.equal(act.missingPrimaryCharBook, '', '不得误判为缺失世界书');
  assert.equal(act.activeBooks.length, 1);
  assert.equal(act.activeBooks[0].name, '人偶之家ᯠ.｡◡„');

  const embedded = inspectEmbeddedCharacterBook(specialCtx, { worldInfoModule: mockWiMod });
  assert.equal(embedded.hasEmbedded, true);
  assert.equal(embedded.matchesExisting, true, '重导卡内书必须命中已有磁盘书而非生成 _ 重复副本');
  assert.equal(embedded.bookName, '人偶之家ᯠ.｡◡„');

  const loaded = await loadHostWorldBook('人偶之家ᯠ.｡◡<„', {
    getContext: () => specialCtx,
    worldInfoModule: mockWiMod,
  });
  assert.equal(Object.keys(loaded?.entries || {}).length, 1, '直接按原始名读取也自动回退命中磁盘真实书名');

  // 2. 验证正版授权《观月札记 V1.1.3》（作者 WWW）三套变体与落盘激活
  const moonBasePath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../assets/themes/观月札记V1.1.3.json',
  );
  const moonBase = JSON.parse(fs.readFileSync(moonBasePath, 'utf8'));

  const autoVar = buildMoonNoteThemeVariant(moonBase, 'auto');
  const dayVar = buildMoonNoteThemeVariant(moonBase, 'day');
  const nightVar = buildMoonNoteThemeVariant(moonBase, 'night');

  assert.equal(autoVar.name, MOON_NOTE_THEME_AUTO_NAME);
  assert.equal(dayVar.name, MOON_NOTE_THEME_DAY_NAME);
  assert.equal(nightVar.name, MOON_NOTE_THEME_NIGHT_NAME);
  assert.match(autoVar.custom_css, /作者：WWW（Author: WWW）/);
  assert.match(autoVar.custom_css, /CC-BY-NC-SA-4\.0/);
  assert.match(autoVar.custom_css, /砚台人设馆兼容层/);
  // auto 两段都注释；day 仅解注固定浅色；night 仅解注固定深色
  assert.match(autoVar.custom_css, /\/\* 固定浅色 \*\/\s*\r?\n\/\*\s*\r?\nhtml:root/);
  assert.match(autoVar.custom_css, /\/\* 固定深色 \*\/\s*\r?\n\/\*\s*\r?\nhtml:root/);
  assert.match(dayVar.custom_css, /\/\* 固定浅色 \*\/\s*\r?\nhtml:root/);
  assert.match(dayVar.custom_css, /\/\* 固定深色 \*\/\s*\r?\n\/\*\s*\r?\nhtml:root/);
  assert.match(nightVar.custom_css, /\/\* 固定浅色 \*\/\s*\r?\n\/\*\s*\r?\nhtml:root/);
  assert.match(nightVar.custom_css, /\/\* 固定深色 \*\/\s*\r?\nhtml:root/);
  assert.equal(nightVar.blur_tint_color, 'rgba(32, 32, 32, 1)');
  assert.equal(dayVar.blur_tint_color, 'rgba(244, 242, 237, 1)');

  const savedThemes = [];
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  try {
    const { doc, win } = createMiniDomHarness();
    const themeSelect = doc.createElement('select');
    themeSelect.id = 'themes';
    doc.body.append(themeSelect);
    globalThis.document = doc;
    globalThis.window = win;

    const themeCtx = {
      powerUserSettings: {},
      extensionSettings: {},
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
    };
    const mockFetch = async (url, init) => {
      if (String(url).includes('api/themes/save')) {
        savedThemes.push(JSON.parse(init.body));
        return { ok: true, status: 200 };
      }
      return { ok: false, status: 404 };
    };

    const nightRes = await applyMoonNoteTheme('night', {
      getContext: () => themeCtx,
      fetchImpl: mockFetch,
      doc,
      rawThemeData: moonBase,
    });
    assert.equal(nightRes.name, MOON_NOTE_THEME_NIGHT_NAME);
    assert.equal(nightRes.author, 'WWW');
    assert.equal(themeCtx.powerUserSettings.theme, MOON_NOTE_THEME_NIGHT_NAME);
    assert.equal(savedThemes.length, 1);

    // 3. 验证双页签上手导览（快速上手 + 进阶玩法）内容与无拉踩语气
    const store = createSettingsStore({ getContext: () => themeCtx });
    const guide = createWelcomeGuide({ store });
    guide.open();
    const dlg = doc.getElementById('stm-welcome-guide');
    assert.ok(dlg, '打开后渲染 #stm-welcome-guide 导览弹窗');
    const collectText = rootNode => rootNode.findAll(() => true).map(n => n.textContent || '').join(' ');
    const quickText = collectText(dlg);
    assert.ok(quickText.includes('T') && quickText.includes('Aa'), '快速上手重点介绍顶栏 T / Aa 排版背景与重点字');
    assert.ok(quickText.includes('万能混传'));

    const advTabBtn = dlg.findAll(n => n.classList.contains('stm-guide-tab-btn'))[1];
    assert.ok(advTabBtn, '提供第二个进阶玩法页签按钮');
    advTabBtn.click();
    const advText = collectText(dlg);
    assert.ok(advText.includes('提示词查看器') && advText.includes('魔法棒'), '进阶玩法指明魔法棒提示词查看器入口');
    assert.ok(advText.includes('界面整理与低频收纳'), '进阶玩法介绍魔法棒与顶栏收纳');
    assert.ok(advText.includes('记忆插件'), '进阶玩法介绍记忆插件');
    assert.equal(/红鸟|工具箱|抓包插件|拖慢手机/.test(quickText + advText), false, '导览文案温和大方，零拉踩措辞');
    guide.destroy();

    // 4. 验证楼层底部操作条、人话菜单与长段编辑底栏（零破坏代理、第三方按钮透传、低频折叠与无损关闭退回）
    const { createFloorActions } = await import('../src/shell/floor-actions.js');
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    const mes = doc.createElement('div');
    mes.className = 'mes';
    mes.setAttribute('mesid', '37');
    mes.setAttribute('is_system', 'false');
    const mesBlock = doc.createElement('div');
    mesBlock.className = 'mes_block';
    const chName = doc.createElement('div');
    chName.className = 'ch_name';
    const mesButtons = doc.createElement('div');
    mesButtons.className = 'mes_buttons';
    const extraBtns = doc.createElement('div');
    extraBtns.className = 'extraMesButtons';

    const hitLog = [];
    const addNativeBtn = (cls, title, evtType = 'click', hidden = false) => {
      const n = doc.createElement('div');
      n.className = `mes_button ${cls}`;
      n.setAttribute('title', title);
      if (hidden) n.style.display = 'none';
      n.addEventListener(evtType, () => hitLog.push(`${cls}:${evtType}`));
      return n;
    };

    extraBtns.append(
      addNativeBtn('mes_translate', 'Translate message'),
      addNativeBtn('sd_message_gen', 'Generate Image'),
      addNativeBtn('mes_narrate', 'Narrate'),
      addNativeBtn('mes_embed', 'Embed file'),
      addNativeBtn('mes_hide', 'Exclude message'),
      addNativeBtn('mes_unhide', 'Include message'),
      addNativeBtn('mes_create_bookmark', 'Create checkpoint'),
      addNativeBtn('mes_create_branch', 'Create branch'),
      addNativeBtn('mes_copy', 'Copy', 'pointerup'),
      addNativeBtn('custom_ext_btn', '小剧场重绘'),
    );
    const nativeBookmark = addNativeBtn('mes_bookmark', 'Open checkpoint', 'click', true);
    const nativeEdit = addNativeBtn('mes_edit', 'Edit');
    mesButtons.append(extraBtns, nativeBookmark, nativeEdit);

    const editBtns = doc.createElement('div');
    editBtns.className = 'mes_edit_buttons';
    editBtns.style.display = 'none';
    editBtns.append(
      addNativeBtn('mes_edit_done', 'Confirm'),
      addNativeBtn('mes_edit_delete', 'Delete'),
      addNativeBtn('mes_edit_cancel', 'Cancel'),
      addNativeBtn('mes_edit_add_reasoning', 'Add reasoning'),
      addNativeBtn('mes_edit_up', 'Move up'),
      addNativeBtn('mes_edit_down', 'Move down'),
    );
    chName.append(mesButtons, editBtns);
    const mesText = doc.createElement('div');
    mesText.className = 'mes_text';
    mesText.textContent = '一段很长的文学向正文……';
    mesBlock.append(chName, mesText);
    mes.append(mesBlock);
    chatEl.append(mes);
    doc.body.append(chatEl);

    const floorActions = createFloorActions({
      root: win,
      getContext: () => themeCtx,
      store,
    });
    floorActions.refresh();

    assert.equal(doc.body.classList.contains('stm-floor-actions-bottom'), true, '默认开启楼层底部操作');
    const floorBar = mesBlock.querySelector('.stm-floor-bar');
    assert.ok(floorBar, '楼层底部成功挂载极简 3 键条');
    assert.equal(floorBar.findAll(n => n.classList.contains('stm-floor-btn')).length, 3);

    // 点复制按钮应以 pointerup 触发原生 .mes_copy
    floorBar.querySelector('.stm-floor-copy-btn').click();
    assert.ok(hitLog.includes('mes_copy:pointerup'), '复制按钮按原生 pointerup 契约触发');

    // 点「···」打开人话菜单：含开新分支/保存此楼/对AI隐藏/删除/第三方透传，原生低频默认收起
    floorBar.querySelector('.stm-floor-more-btn').click();
    const floorMenu = doc.getElementById('stm-floor-menu');
    assert.ok(floorMenu && !floorMenu.hidden, '点「···」弹出全局复用人话菜单');
    const menuText = collectText(floorMenu);
    assert.ok(menuText.includes('开新分支') && menuText.includes('将此楼及之前内容另建新存档'));
    assert.ok(menuText.includes('保存此楼') && menuText.includes('原地留个检查点'));
    assert.ok(menuText.includes('对 AI 隐藏'));
    assert.ok(menuText.includes('删除'));
    assert.ok(menuText.includes('小剧场重绘'), '第三方扩展注入按钮必须自动透传保留');
    assert.equal(menuText.includes('生图'), false, '原生低频按钮默认折叠不干扰视线');

    // 展开「更多原版」后可点击低频按钮
    floorMenu.querySelector('.stm-floor-menu-more-toggle').click();
    assert.ok(collectText(floorMenu).includes('生图') && collectText(floorMenu).includes('朗读'));
    floorMenu.findAll(n => n.dataset?.floorAction === 'branch')[0].click();
    assert.ok(hitLog.includes('mes_create_branch:click'), '点开新分支直接触发酒馆原生创建分支');

    // 模拟进入编辑态：底部编辑栏出现（删除 / 取消 / 保存），原生加思考块与上下换楼默认收起
    const editArea = doc.createElement('textarea');
    editArea.className = 'edit_textarea';
    mesBlock.append(editArea);
    editBtns.style.display = 'flex';
    floorActions.refresh();

    const editBar = mesBlock.querySelector('.stm-floor-edit-bar');
    assert.ok(editBar && !editBar.hidden, '编辑态在编辑框下方挂载清爽编辑底栏');
    assert.equal(floorBar.hidden, true, '编辑态自动隐藏常态 3 键条');
    assert.equal(editBar.querySelector('.stm-floor-edit-rare-strip').hidden, true, '加思考块与换楼顺序默认藏起');
    editBar.querySelector('.stm-floor-edit-save').click();
    assert.ok(hitLog.includes('mes_edit_done:click'), '点底部「保存」直接触发原生 .mes_edit_done');

    // 关闭开关即 100% 无损退回原版
    store.update({ floorActionsBottom: false });
    floorActions.refresh();
    assert.equal(doc.body.classList.contains('stm-floor-actions-bottom'), false);
    assert.equal(mesBlock.querySelector('.stm-floor-bar'), null);
    floorActions.destroy();

    // 5. 验证 v0.9.5 首页隐藏底部输入栏可自由开关且与角色书架联动防冲突
    const { createHomeCloak } = await import('../src/shell/home-cloak.js');
    const shelfNode = doc.createElement('div');
    shelfNode.className = 'jd-bookshelf';
    chatEl.append(shelfNode);
    doc.body.classList.add('jd-bookshelf-home-active');
    const homeCtx = {
      characterId: undefined,
      groupId: null,
      chat: [],
      extensionSettings: {},
      saveSettingsDebounced() {},
    };
    const homeStore = createSettingsStore({ getContext: () => homeCtx });
    assert.equal(homeStore.get().hideHomeComposer, true, '默认开启首页隐藏底部输入栏');
    const homeCloak = createHomeCloak({
      getContext: () => homeCtx,
      store: homeStore,
      onOpenSettings: () => {},
      onToggleShell: () => {},
    });
    homeCloak.refresh();
    assert.equal(doc.body.classList.contains('stm-home-cloak'), true);
    assert.equal(doc.body.classList.contains('stm-hide-home-composer'), true);
    assert.equal(doc.body.classList.contains('stm-show-home-composer'), false);

    homeStore.update({ hideHomeComposer: false });
    homeCloak.refresh();
    assert.equal(doc.body.classList.contains('stm-hide-home-composer'), false);
    assert.equal(
      doc.body.classList.contains('stm-show-home-composer'),
      true,
      '关闭开关时挂起 stm-show-home-composer 同步覆盖书架隐藏规则以恢复首页魔法棒',
    );
    homeCloak.destroy();
    assert.equal(doc.body.classList.contains('stm-show-home-composer'), false);

    // 6. 回归防线：切回原生酒馆 (shellEnabled = false) 后，extensionsTidy 归位必须 100% 幂等（0 重复 appendChild 死循环导致插件栏点不动）
    const { createExtensionsTidy } = await import('../src/shell/extensions-tidy.js');
    const rmBlock = doc.createElement('div');
    rmBlock.id = 'rm_extensions_block';
    const extWrap = doc.createElement('div');
    extWrap.className = 'extensions_block';
    const col1 = doc.createElement('div');
    col1.id = 'extensions_settings';
    const col2 = doc.createElement('div');
    col2.id = 'extensions_settings2';
    const regexBox = doc.createElement('div');
    regexBox.id = 'regex_container';
    const shelfBox = doc.createElement('div');
    shelfBox.id = 'jd-bookshelf-settings';
    col1.append(regexBox);
    col2.append(shelfBox);
    extWrap.append(col1, col2);
    rmBlock.append(extWrap);
    doc.body.append(rmBlock);

    const extStore = createSettingsStore({ getContext: () => homeCtx });
    const extTidy = createExtensionsTidy({ root: win, store: extStore, stmVersion: '0.9.7' });
    extTidy.sync();
    assert.equal(extWrap.classList.contains('stm-ext-tidied'), true);

    // 切回原生酒馆：首次 sync 归位，二次及多次 sync 必须 0 次 DOM 移动！
    extStore.update({ shellEnabled: false });
    extTidy.sync();
    assert.equal(extWrap.classList.contains('stm-ext-tidied'), false);
    assert.equal(shelfBox.parentNode, col2);

    let nativeMutations = 0;
    const origC1Append = col1.appendChild.bind(col1);
    const origC2Append = col2.appendChild.bind(col2);
    const origC1Insert = col1.insertBefore.bind(col1);
    const origC2Insert = col2.insertBefore.bind(col2);
    col1.appendChild = (...a) => { nativeMutations += 1; return origC1Append(...a); };
    col2.appendChild = (...a) => { nativeMutations += 1; return origC2Append(...a); };
    col1.insertBefore = (...a) => { nativeMutations += 1; return origC1Insert(...a); };
    col2.insertBefore = (...a) => { nativeMutations += 1; return origC2Insert(...a); };

    extTidy.sync();
    extTidy.sync();
    extTidy.sync();
    assert.equal(nativeMutations, 0, '切回原生酒馆归位后再次 sync 必须保持 0 次 DOM 插拔，绝不卡死插件折叠点击');
    extTidy.destroy();

    // 7. 验证开机单行胶囊轻提示文案（全名 SillyTavern 伴侣、无版本号、渲染加速态感知、原生挂起静默）
    const { formatStartupToastText, toastMessage } = await import('../src/shell/host-actions.js');
    assert.equal(
      formatStartupToastText({ shellEnabled: true, turboRender: true }),
      'SillyTavern 伴侣已启动 · 渲染加速中',
    );
    assert.equal(
      formatStartupToastText({ shellEnabled: true, turboRender: false }),
      'SillyTavern 伴侣已启动',
    );
    assert.equal(formatStartupToastText({ shellEnabled: false, turboRender: true }), '');
    const toastCalls = [];
    const prevToastr = globalThis.toastr;
    try {
      globalThis.toastr = {
        success(msg, title, opts) {
          toastCalls.push({ msg, title, opts });
        },
      };
      toastMessage(formatStartupToastText({ shellEnabled: true, turboRender: true }), 'success', {
        title: '',
        timeOut: 2200,
        positionClass: 'toast-top-center',
      });
    } finally {
      globalThis.toastr = prevToastr;
    }
    assert.equal(toastCalls.length, 1);
    assert.equal(toastCalls[0].title, '', '开机轻提示不传副标题，渲染为单行极简胶囊');
    assert.equal(toastCalls[0].opts.timeOut, 2200);
    assert.equal(toastCalls[0].opts.positionClass, 'toast-top-center');
    assert.equal(/\d+\.\d+/.test(toastCalls[0].msg), false, '开机轻提示不含版本号');

    // 8. 第三方热门插件协同护栏：ST-iPhonie / 柏宝绘 / 兔子镜小剧场 / 织幕 / 墨提斯之镜
    const { shouldTogglePureReading } = await import('../src/core/tap-guard.js');
    const { discoverThirdPartyFloorButtons } = await import('../src/shell/floor-actions.js');
    const { inspectWildFloatingCandidate } = await import('../src/shell/float-capsule.js');
    const { readFileSync } = await import('node:fs');
    const tapSettings = { shellEnabled: true, tapPureReading: true, tapPureReadingScope: 'all' };
    const chatBox = doc.createElement('div');
    chatBox.id = 'chat';
    doc.body.append(chatBox);

    const makeChatTarget = (tag, attrs = {}, cls = '') => {
      const node = doc.createElement(tag);
      if (cls) node.className = cls;
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      chatBox.append(node);
      return node;
    };

    const stttsWave = makeChatTarget('span', { 'data-sttts-action': 'line' });
    const bbiCardHost = makeChatTarget('div', {}, 'custom-shadow-card');
    bbiCardHost.shadowRoot = { mode: 'open' };
    const totoShell = makeChatTarget('div', { 'data-rabbit-mirror-external-shell': 'true' }, 'rabbit-mirror-external-shell');
    const esgPanel = makeChatTarget('section', {}, 'st-esg-message-floor-panel');
    const plainText = makeChatTarget('p', {}, 'plain-story');

    for (const [label, node] of [
      ['ST-iPhonie 正文声波按钮', stttsWave],
      ['柏宝绘/Shadow DOM 卡片宿主', bbiCardHost],
      ['兔子镜小剧场外置壳', totoShell],
      ['织幕楼层组件面板', esgPanel],
    ]) {
      assert.equal(
        shouldTogglePureReading({ settings: tapSettings, target: node, chatRoot: chatBox }),
        false,
        `${label} 点击绝不误触全屏纯享阅读`,
      );
    }
    assert.equal(
      shouldTogglePureReading({ settings: tapSettings, target: plainText, chatRoot: chatBox }),
      true,
      '普通正文段落仍正常响应轻触纯享阅读',
    );

    // 柏宝绘楼层 .extraMesButtons 透传按钮自动剥离括号副注，文案清爽不截断
    const bbiMes = doc.createElement('div');
    bbiMes.className = 'mes';
    const bbiExtra = doc.createElement('div');
    bbiExtra.className = 'extraMesButtons';
    const bbiBtn = doc.createElement('div');
    bbiBtn.className = 'mes_button fa-solid fa-palette bbi-tag-action';
    bbiBtn.setAttribute('title', '生成生图 tag（已有 tag 时重新生成）');
    bbiExtra.append(bbiBtn);
    bbiMes.append(bbiExtra);
    const discoveredExt = discoverThirdPartyFloorButtons(bbiMes, win);
    assert.equal(discoveredExt.length, 1);
    assert.equal(discoveredExt[0].label, '生成生图 tag');

    // 第三方浮层菜单/弹窗绝不被野生挂件扫描器误收
    const stttsMenu = doc.createElement('div');
    stttsMenu.className = 'sttts-context-menu';
    stttsMenu.style.position = 'fixed';
    stttsMenu.style.width = '120px';
    stttsMenu.style.height = '100px';
    assert.equal(inspectWildFloatingCandidate(stttsMenu, win), null, 'ST-iPhonie 右键菜单不被误收为悬浮球');

    const stscPanel = doc.createElement('div');
    stscPanel.id = 'stsc_floating_panel';
    stscPanel.style.position = 'fixed';
    stscPanel.style.width = '120px';
    stscPanel.style.height = '120px';
    assert.equal(inspectWildFloatingCandidate(stscPanel, win), null, '墨提斯之镜浮窗面板不被误收');

    // 确认 style.css 仅隐藏 .mes_buttons 内 4 个原生按钮，放行 ST-iPhonie 等直接挂载的第三方楼层按钮
    const cssText = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.ok(
      cssText.includes('.ch_name > .mes_buttons > .extraMesButtons') &&
        !cssText.includes('.ch_name > .mes_buttons,\n') &&
        !cssText.includes('.ch_name > .mes_buttons,\r\n'),
      '楼层底部模式精准隐藏原生 4 项而非整条 .mes_buttons，保活 ST-iPhonie 小手机楼层工具键',
    );
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('pre-launch polish: 观月札记还原原版与清爽卡片 + 新版双页签导览 + 记忆增强改名 + 版本更新与历史回退', async () => {
  const { MOON_NOTE_THEME_META, MOON_NOTE_THEME_MODES } = await import('../src/core/companion-kit.js');
  const { createWelcomeGuide } = await import('../src/shell/welcome-guide.js');
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');
  const { MODULE_DESCRIPTORS } = await import('../src/core/registry.js');
  const { OPTIONS_MENU_PRIMARY_ORDER } = await import('../src/shell/atmosphere.js');
  const {
    compareVersions,
    createVersionManager,
    parseReleaseCatalog,
  } = await import('../src/core/version-manager.js');

  // 1. 观月札记内置原版 JSON 还原 WWW 原版提示语、font_scale=1、零个人水印、保留人设馆兼容层与许可证头
  const moonPath = new URL('../assets/themes/观月札记V1.1.3.json', import.meta.url);
  const moonRaw = JSON.parse(fs.readFileSync(moonPath, 'utf8'));
  assert.equal(moonRaw.font_scale, 1);
  assert.equal('_wm' in moonRaw, false);
  assert.equal('_build' in moonRaw, false);
  assert.match(moonRaw.custom_css, /--nt-hint:"☾ 月色会记得，我们在此相遇 ☽";/);
  assert.equal(moonRaw.custom_css.includes('故事还在继续'), false);
  assert.match(moonRaw.custom_css, /砚台人设馆兼容层/);
  assert.match(moonRaw.custom_css, /CC-BY-NC-SA-4\.0/);

  // 2. 观月札记 UI 元数据精简：无版本号、无原作者/CC缩写，夜间带推荐标记
  assert.equal(MOON_NOTE_THEME_META.creditLine, '作者：WWW · 已获授权');
  assert.equal(MOON_NOTE_THEME_MODES.find(m => m.id === 'night')?.recommended, true);
  assert.equal(MOON_NOTE_THEME_MODES.find(m => m.id === 'day')?.recommended, false);

  // 3. 叙事记忆 -> 记忆增强系统 命名统一
  assert.equal(MODULE_DESCRIPTORS.find(m => m.key === 'memory')?.label, '记忆增强系统');
  assert.equal(OPTIONS_MENU_PRIMARY_ORDER.find(i => i.id === 'yt-memory-menu')?.label, '记忆增强');

  // 4. versions.json 可通过正式目录校验器
  const versionsJson = JSON.parse(fs.readFileSync(new URL('../versions.json', import.meta.url), 'utf8'));
  const parsedCatalog = parseReleaseCatalog(versionsJson);
  assert.equal(parsedCatalog.latest, versionsJson.latest);
  assert.equal(compareVersions('0.9.7', '0.9.6'), 1);

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  try {
    const { doc, win } = createMiniDomHarness();
    globalThis.document = doc;
    globalThis.window = win;

    const ctx = {
      powerUserSettings: { theme: '观月札记 · 静夜 (WWW)' },
      extensionSettings: {},
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    const collectText = rootNode => rootNode.findAll(() => true).map(n => n.textContent || '').join(' ');

    // 5. 新版双页签导览：单主按钮「知道了，开始用」+ 首行双卡并排 + 进阶 5 步顺序
    const guide = createWelcomeGuide({ store });
    guide.open('quick');
    const guideDlg = doc.getElementById('stm-welcome-guide');
    assert.ok(guideDlg);
    const quickText = collectText(guideDlg);
    assert.equal(quickText.includes('去伴侣设置看看'), false, '移除冗余次按钮，只留一个「知道了，开始用」');
    assert.equal(quickText.includes('欢迎联系作者'), false, '导览底栏保持纯净，不突然塞入联系作者提示');
    assert.ok(quickText.includes('知道了，开始用'));
    assert.ok(quickText.includes('防卡防烫'));
    const pairCards = guideDlg.querySelector('.stm-guide-pair')?.findAll(n => n.classList.contains('stm-guide-item')) || [];
    assert.equal(pairCards.length, 2, '快速上手首行左右并排展示三横菜单与段落右下角操作栏');
    assert.ok(collectText(pairCards[0]).includes('三横') && collectText(pairCards[0]).includes('退出'));
    assert.ok(collectText(pairCards[1]).includes('右下角') && collectText(pairCards[1]).includes('开新分支'));

    const advBtn = guideDlg.findAll(n => n.classList.contains('stm-guide-tab-btn'))[1];
    advBtn.click();
    const advTitles = guideDlg.findAll(n => n.classList.contains('stm-guide-item-title')).map(n => n.textContent);
    assert.equal(advTitles.length, 5, '进阶玩法精确 5 项且不含美化主题');
    assert.ok(advTitles[0].includes('低频按钮隐藏'));
    assert.ok(advTitles[1].includes('副 API'));
    assert.ok(advTitles[2].includes('记忆插件'));
    assert.ok(advTitles[3].includes('多封面'));
    assert.ok(advTitles[4].includes('提示词查看器'));
    guide.destroy();

    // 6. 版本更新与历史回退控制器 + 设置中心「版本与更新」二级页与观月札记卡片
    const apiCalls = [];
    let currentBranch = 'main';
    let diskVersion = '0.9.7';
    const mockCatalog = {
      schema: 1,
      extension: 'st-mate',
      latest: '0.9.8',
      releases: [
        { version: '0.9.8', branch: 'v0.9.8', settings_schema: 1, minimum_client_version: '1.12.0', notes: '细节优化与版本回退' },
        { version: '0.9.7', branch: 'v0.9.7', settings_schema: 1, minimum_client_version: '1.12.0', notes: '开机提示与五大插件兼容' },
        { version: '0.9.6', branch: 'v0.9.6', settings_schema: 1, minimum_client_version: '1.12.0', notes: '原生扩展恢复' },
      ],
    };
    const mockFetch = async (url, init = {}) => {
      const href = String(url);
      const body = init.body ? JSON.parse(init.body) : null;
      apiCalls.push({ href, body });
      if (href.endsWith('/api/extensions/discover')) {
        return { ok: true, status: 200, text: async () => JSON.stringify([{ name: 'third-party/st-mate', type: 'local' }]) };
      }
      if (href.endsWith('/api/extensions/version')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              remoteUrl: 'https://github.com/ayan-atelier/st-mate.git',
              currentBranchName: currentBranch,
              currentCommitHash: 'abc1234',
              isUpToDate: currentBranch === 'main' && diskVersion === '0.9.8',
            }),
        };
      }
      if (href.endsWith('/version')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ pkgVersion: '1.19.0' }) };
      }
      if (href.includes('raw.githubusercontent.com/ayan-atelier/st-mate/main/versions.json')) {
        return { ok: true, status: 200, text: async () => JSON.stringify(mockCatalog) };
      }
      if (href.endsWith('/api/extensions/branches')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify([
              { name: 'origin/main', commit: '9999999' },
              { name: 'origin/v0.9.8', commit: '8888888' },
              { name: 'origin/v0.9.7', commit: '7777777' },
              { name: 'origin/v0.9.6', commit: '6666666' },
            ]),
        };
      }
      if (href.endsWith('/api/extensions/switch')) {
        currentBranch = String(body.branch || '').replace(/^origin\//, '');
        diskVersion = currentBranch === 'main' ? '0.9.8' : currentBranch.replace(/^v/, '');
        return { ok: true, status: 204, text: async () => '' };
      }
      if (href.endsWith('/api/extensions/update')) {
        diskVersion = '0.9.8';
        return { ok: true, status: 200, text: async () => JSON.stringify({ shortCommitHash: '9999999', isUpToDate: false }) };
      }
      if (href.endsWith('/manifest.json')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ version: diskVersion }) };
      }
      return { ok: false, status: 404, text: async () => '' };
    };

    const vm = createVersionManager({
      getContext: () => ctx,
      store,
      moduleURL: 'http://127.0.0.1:8000/scripts/extensions/third-party/st-mate/src/core/version-manager.js',
      apiRoot: 'http://127.0.0.1:8000/',
      currentVersion: '0.9.7',
      fetcher: mockFetch,
    });

    const checked = await vm.check();
    assert.equal(checked.latest?.version, '0.9.8', '可发现新版 0.9.8');
    assert.equal(checked.rollbackList.length, 1);
    assert.equal(checked.previous?.version, '0.9.6', '可发现历史回退版 0.9.6');

    const rbApplied = await vm.apply(checked, checked.previous);
    assert.equal(rbApplied.version, '0.9.6');
    assert.equal(rbApplied.branch, 'v0.9.6');
    assert.equal(ctx.extensionSettings.st_mate_version_backup?.version, '0.9.7', '回退前自动保存伴侣配置快照');
    assert.equal(vm.reloadNeeded, true);

    // 验证从回退分支 v0.9.6 一键升级回到 main 最新版
    const vmUpgrade = createVersionManager({
      getContext: () => ctx,
      store,
      moduleURL: 'http://127.0.0.1:8000/scripts/extensions/third-party/st-mate/src/core/version-manager.js',
      apiRoot: 'http://127.0.0.1:8000/',
      currentVersion: '0.9.6',
      fetcher: mockFetch,
    });
    const checkedFromOld = await vmUpgrade.check();
    assert.equal(checkedFromOld.needsMainSwitch, true);
    assert.equal(checkedFromOld.latest?.version, '0.9.8');
    const upApplied = await vmUpgrade.apply(checkedFromOld, checkedFromOld.latest);
    assert.equal(upApplied.version, '0.9.8');
    assert.equal(upApplied.branch, 'main');

    // 验证设置中心原生页：观月札记卡片精简展示 + 版本与更新二级页打开与检查
    const settingsDialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge: { getRegisteredHandle: () => null },
      versionManager: vm,
      stmVersion: '0.9.7',
      onToggleShell: async () => {},
    });
    settingsDialog.open('native');
    const dlg = doc.getElementById('stm-settings-dialog');
    const moonTrigger = dlg.querySelector('.stm-companion-theme-btn');
    moonTrigger.click();
    const moonCardText = collectText(dlg.querySelector('.stm-theme-picker-pop'));
    assert.ok(moonCardText.includes('观月札记') && !moonCardText.includes('V1.1.3'), '卡片标题不再显示版本号');
    assert.ok(moonCardText.includes('作者：WWW · 已获授权') && !moonCardText.includes('CC-BY-NC-SA-4.0') && !moonCardText.includes('原作者'));
    assert.ok(moonCardText.includes('推荐'), '静夜模式展示推荐徽章');

    settingsDialog.open('settings');
    const verBar = dlg.querySelector('.stm-version-entry-bar');
    assert.ok(verBar, '设置页展示版本与更新入口');
    verBar.click();
    assert.ok(collectText(dlg).includes('版本与更新') && collectText(dlg).includes('检查更新'));
    settingsDialog.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('home bookshelf TT theme top-gap guard: 4-ID #sheld 压制主题首页顶推 + #top-bar 自身高度防滚雪球 + 首页 row-gap 归零 + 伴侣顶栏拦截第三方直插图标', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevComputed = globalThis.getComputedStyle;
  const prevRO = globalThis.ResizeObserver;

  const { doc } = createMiniDomHarness();
  const win = {
    innerWidth: 393,
    innerHeight: 759,
    document: doc,
    getComputedStyle: () => ({
      display: 'flex',
      visibility: 'visible',
      opacity: '1',
      backgroundColor: 'rgba(0, 0, 0, 0)',
      backgroundImage: 'none',
      borderBottomWidth: '0px',
    }),
  };
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.getComputedStyle = win.getComputedStyle;

  const roCallbacks = [];
  globalThis.ResizeObserver = class MockResizeObserver {
    constructor(cb) {
      this.cb = cb;
      roCallbacks.push(cb);
    }
    observe() {}
    disconnect() {}
  };

  try {
    const suiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const rawCss = fs.readFileSync(path.join(suiteRoot, 'style.css'), 'utf8');
    const cssNoComments = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');

    // 1. 验证首页 #sheld 使用 4-ID 选择器，压制《角色映幕》等 TT 主题的 `html body:has(#chat .welcomePanel) #sheld#sheld` (3-ID)
    assert.ok(
      cssNoComments.includes('html body.stm-shell-active.stm-home-cloak:not(.movingUI) #sheld#sheld#sheld#sheld'),
      '首页书架 #sheld 必须使用 4-ID 规则压制主题 3-ID 顶推，避免外层 top 与内层 --jd-home-inset-top 双重叠加',
    );
    assert.ok(
      cssNoComments.includes('html body.stm-shell-active.stm-home-cloak #chat#chat.jd-bookshelf-home') &&
        cssNoComments.includes('row-gap: 0 !important;') &&
        cssNoComments.includes('padding-top: 0 !important;'),
      '首页书架 #chat#chat 必须清零 gap / row-gap 与 padding-top，防止隐藏标尺或主题间距多出一道留白',
    );
    assert.ok(
      cssNoComments.includes('min-height: var(--stm-native-bar-height, var(--topBarBlockSize, 44px)) !important;') &&
        cssNoComments.includes('height: var(--stm-native-bar-height, var(--topBarBlockSize, 44px)) !important;'),
      '#top-bar 高度修复必须绑定纯自身高度 --stm-native-bar-height，严禁反灌含 top 偏移的 --stm-native-bar-offset',
    );
    assert.ok(
      cssNoComments.includes('html body.stm-shell-active:not(.stm-native-topbar) #top-settings-holder > :not(.drawer)') &&
        cssNoComments.includes('html body.stm-shell-active:not(.stm-native-topbar) #top-settings-holder > .drawer > :not(.drawer-content)'),
      '伴侣顶栏模式必须连同第三方直插顶栏按钮一并收起，同时保留原生 .drawer-content 可用',
    );
    assert.ok(
      cssNoComments.includes('html body.stm-shell-active.jd-bookshelf-home-active #chat#chat#chat#chat.jd-bookshelf-home > .mes[mesid="0"]') &&
        cssNoComments.includes('padding-bottom: 0 !important;') &&
        cssNoComments.includes('html body.stm-shell-active.jd-bookshelf-home-active:not(.hp-js) #chat#chat#chat#chat.jd-bookshelf-home:not(:has(> .hp-image-banner)) > .mes[mesid="0"]'),
      '首页 mesid=0 标尺必须采用 4-ID 清零 padding-bottom 并在非博客小站下 display:none，彻底压制《角色映幕》等主题 80px 底部留白规则误伤',
    );
    assert.ok(
      cssNoComments.includes('body.stm-shell-active .jd-bookshelf .jd-card-tools .jd-favorite[aria-pressed="true"]') &&
        cssNoComments.includes('color: #ffffff !important;'),
      '浅色/日间主题下卡片封面深底置顶与收藏角标必须保持纯白高对比',
    );
    assert.ok(
      cssNoComments.includes('body.stm-turbo-mobile #bg1:not(.tt-window-background)') &&
        cssNoComments.includes('body.stm-turbo-mobile #bg_custom:not(.tt-window-background)') &&
        cssNoComments.includes('height: max(var(--stm-stable-vh, 100dvh), 100dvh) !important;'),
      '移动端壁纸防压扁规则必须跳过 TauriTavern 原生窗口壁纸 .tt-window-background，避免压扁 --tt-window-height 导致底部露出与状态栏等高的白条',
    );
    assert.ok(
      cssNoComments.includes('html body.stm-floor-actions-bottom #chat#chat > .mes[data-stm-subgrid-floor="1"]') &&
        cssNoComments.includes('grid-row: 2 / span 8 !important;') &&
        cssNoComments.includes('grid-row: 8 !important;'),
      '观月札记首楼 7 行 subgrid 下必须自动扩至第 8 行放置 .stm-floor-bar，避免与重Roll助手 (.mes_bias row 7) 重叠',
    );

    // 2. 模拟 TT 适配主题把 #top-bar 与 #top-settings-holder 统一设了 top: 50px（刘海安全区），自身高 40px
    let simulatedBarHeight = 40;
    const topBar = doc.createElement('div');
    topBar.id = 'top-bar';
    topBar.getBoundingClientRect = () => ({
      top: 50,
      bottom: 50 + simulatedBarHeight,
      left: 0,
      right: 393,
      width: 393,
      height: simulatedBarHeight,
    });
    const holder = doc.createElement('div');
    holder.id = 'top-settings-holder';
    holder.getBoundingClientRect = () => ({
      top: 50,
      bottom: 90,
      left: 0,
      right: 393,
      width: 393,
      height: 40,
    });
    topBar.append(holder);
    doc.body.append(topBar);

    const ctx = {
      extensionSettings: { st_mate: { topbarMode: 'native' } },
      characterId: undefined,
      groupId: null,
      characters: [],
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const topbar = createTopbar({
      getContext: () => ctx,
      store,
      moduleBridge: { getRegisteredHandle: () => null },
    });
    topbar.refresh();

    // 验证首次测量：--stm-native-bar-height 仅 40px，--stm-native-bar-offset 为 90px（含 50px top）
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-native-bar-height'), '40px');
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-native-bar-offset'), '90px');
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-native-drawer-top'), '90px');

    // 模拟 CSS 应用 `height: var(--stm-native-bar-height)` 后连续触发多次 ResizeObserver：严禁滚雪球！
    for (let i = 0; i < 4; i += 1) {
      simulatedBarHeight = Number.parseFloat(
        doc.documentElement.style.getPropertyValue('--stm-native-bar-height') || '40',
      );
      for (const cb of roCallbacks) cb();
    }
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-native-bar-height'), '40px', '重复 ResizeObserver 下高度恒定 40px 零膨胀');
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-native-bar-offset'), '90px', '重复 ResizeObserver 下底边恒定 90px 零滚雪球');

    topbar.destroy();
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-native-bar-height'), '', 'destroy 清理 --stm-native-bar-height');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.getComputedStyle = prevComputed;
    globalThis.ResizeObserver = prevRO;
  }
});

test('preset stream toggle + assistant SSE streaming & fallback + chat lorebook binding: 预设流式开关、伴侣助手流式防524超时及自动降级与当前聊天世界书绑定', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;

  const { doc } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = { innerWidth: 393, innerHeight: 759, document: doc };

  try {
    // 1. 验证预设生成参数流式开关同步 oai_settings.stream_openai 与原生 #stream_toggle
    const nativeStreamToggle = doc.createElement('input');
    nativeStreamToggle.id = 'stream_toggle';
    nativeStreamToggle.type = 'checkbox';
    nativeStreamToggle.checked = false;
    let streamChangedCount = 0;
    nativeStreamToggle.addEventListener('change', () => {
      streamChangedCount += 1;
    });
    doc.body.append(nativeStreamToggle);

    let metadataSavedCount = 0;
    let wiSettingsEvents = 0;
    const ctx = {
      extensionSettings: {
        st_mate: { shellEnabled: true },
        yantai: { controlEnabled: true },
      },
      mainApi: 'openai',
      chatCompletionSources: { openai: 'custom' },
      chatCompletionSettings: {
        chat_completion_source: 'custom',
        custom_url: 'https://relay.example.com/v1',
        custom_model: 'deepseek-r1',
        openai_max_context: 65536,
        openai_max_tokens: 4096,
        temp_openai: 0.9,
        stream_openai: false,
        prompts: [{ identifier: 'main', name: '主提示词', role: 'system', content: '测试正文' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
      },
      characterId: 0,
      groupId: null,
      characters: [
        {
          name: '沈清晏',
          avatar: 'shen.png',
          data: { name: '沈清晏', extensions: { world: '' } },
        },
      ],
      chat: [{ name: '沈清晏', mes: '你好' }],
      chatMetadata: {},
      worldInfo: { globalSelect: [], charLore: [] },
      saveSettingsDebounced() {},
      async saveMetadata() {
        metadataSavedCount += 1;
      },
      eventTypes: { WORLDINFO_SETTINGS_UPDATED: 'worldinfo_settings_updated' },
      eventSource: {
        async emit(evt) {
          if (evt === 'worldinfo_settings_updated') wiSettingsEvents += 1;
        },
      },
    };
    ctx.oai_settings = ctx.chatCompletionSettings;

    // 写入原生世界书列表供 resolveWorldInfoActivationState 读取
    const wiSelect = doc.createElement('select');
    wiSelect.id = 'world_info';
    for (const bookName of ['单线剧情设定书', '公共世界书']) {
      const opt = doc.createElement('option');
      opt.value = bookName;
      opt.textContent = bookName;
      wiSelect.append(opt);
    }
    doc.body.append(wiSelect);

    assert.equal(readGenerationParams(ctx).streaming, false);
    const toggledOn = applyGenerationParams({ streaming: true }, { getContext: () => ctx, doc });
    assert.equal(toggledOn.streaming, true);
    assert.equal(ctx.chatCompletionSettings.stream_openai, true);
    assert.equal(nativeStreamToggle.checked, true);
    assert.equal(streamChangedCount, 1, '切换流式开关时必须同步触发原生 #stream_toggle change 事件');

    // 验证预设馆 UI 参数区含流式开关与摘要文本
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const presetDock = createPresetDock({ getContext: () => ctx, store });
    presetDock.open();
    const pDockEl = doc.getElementById('stm-preset-dock');
    const paramBar = pDockEl.querySelector('.stm-param-summary-bar');
    assert.match(paramBar.title, /流式/);
    paramBar.click();
    const streamInput = pDockEl.querySelector('.stm-param-stream-input');
    assert.ok(streamInput, '展开生成设置卡后必须呈现流式传输开关');
    assert.equal(streamInput.checked, true);
    streamInput.checked = false;
    streamInput.dispatchEvent(new Event('change'));
    assert.equal(ctx.chatCompletionSettings.stream_openai, false);
    assert.match(pDockEl.querySelector('.stm-param-card-summary')?.textContent || '', /非流式/);
    presetDock.destroy();

    // 2. 验证伴侣助手多渠道 SSE 分片提取器
    assert.deepEqual(
      extractAssistantStreamDelta({ choices: [{ delta: { reasoning_content: '想一想', content: '写方案' } }] }),
      { text: '写方案', reasoning: '想一想', errorMessage: '' },
    );
    assert.deepEqual(
      extractAssistantStreamDelta({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Claude片段' } }),
      { text: 'Claude片段', reasoning: '', errorMessage: '' },
    );
    assert.deepEqual(
      extractAssistantStreamDelta({
        candidates: [{ content: { parts: [{ thought: true, text: 'Gem思考' }, { text: 'Gem正文' }] } }],
      }),
      { text: 'Gem正文', reasoning: 'Gem思考', errorMessage: '' },
    );
    const parsedRawSse = parseAssistantSseText(
      'data: {"choices":[{"delta":{"content":"{\\"reply\\":\\"你好"}}]}\n\ndata: {"choices":[{"delta":{"content":"\\",\\"operations\\":[]}"}}]}\n\ndata: [DONE]\n',
    );
    assert.equal(parsedRawSse.sawSseData, true);
    assert.equal(parsedRawSse.text, '{"reply":"你好","operations":[]}');

    // 3. 验证 requestAssistantCompletion 默认 stream: true 流式读取（含跨帧拆包与 onProgress 进度回调）
    const encoder = new TextEncoder();
    const sseChunks = [
      encoder.encode('data: {"choices":[{"delta":{"reasoning_content":"分析重型预设"}}]}\n\n'),
      encoder.encode('data: {"choices":[{"delta":{"content":"{\\"reply\\":\\"已分析'),
      encoder.encode('完成\\",\\"operations\\":[]}"}}]}\n\ndata: [DONE]\n'),
    ];
    const progressEvents = [];
    const sseSentBodies = [];
    const sseRes = await requestAssistantCompletion({
      messages: [{ role: 'user', content: '分析重型预设' }],
      store,
      getContext: () => ctx,
      doc: null,
      onProgress: info => progressEvents.push(info),
      fetchImpl: async (_url, init) => {
        sseSentBodies.push(JSON.parse(init.body));
        let idx = 0;
        return {
          ok: true,
          status: 200,
          headers: { get: k => (k.toLowerCase() === 'content-type' ? 'text/event-stream; charset=utf-8' : '') },
          body: {
            getReader() {
              return {
                async read() {
                  if (idx < sseChunks.length) {
                    return { done: false, value: sseChunks[idx++] };
                  }
                  return { done: true, value: undefined };
                },
                releaseLock() {},
              };
            },
          },
        };
      },
    });
    assert.equal(sseRes.ok, true);
    assert.equal(sseSentBodies[0].stream, true, '伴侣助手默认走 stream: true 防重型预设中转 524 掐断');
    assert.equal(sseRes.thinkingText, '分析重型预设');
    assert.equal(sseRes.cleanText, '{"reply":"已分析完成","operations":[]}');
    assert.ok(progressEvents.length >= 2 && progressEvents.at(-1).textChars > 0, '流式期间应持续上报已接收字数');

    // 4. 验证不支持 stream 的接口（400 + stream 报错）自动静默降级为 stream: false 重试成功
    const fallbackBodies = [];
    const fallbackRes = await requestAssistantCompletion({
      messages: [{ role: 'user', content: '测试降级' }],
      store,
      getContext: () => ctx,
      doc: null,
      fetchImpl: async (_url, init) => {
        const parsedBody = JSON.parse(init.body);
        fallbackBodies.push(parsedBody);
        if (parsedBody.stream) {
          return {
            ok: false,
            status: 400,
            text: async () => JSON.stringify({ error: { message: 'streaming is not supported for this model' } }),
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ choices: [{ message: { content: '{"reply":"降级成功","operations":[]}' } }] }),
        };
      },
    });
    assert.equal(fallbackRes.ok, true);
    assert.equal(fallbackRes.cleanText, '{"reply":"降级成功","operations":[]}');
    assert.deepEqual(
      fallbackBodies.map(b => b.stream),
      [true, false],
      '遇到拒绝 stream 的接口必须自动静默回退 stream: false 重试一次',
    );

    // 5. 验证当前聊天世界书后端绑定/解绑 + 角色档案 UI 入口 + 世界书未启用预警「绑为当前聊天书」按钮
    const bindRes = await bindChatWorldBook('单线剧情设定书', { getContext: () => ctx, doc });
    assert.equal(bindRes.ok, true);
    assert.equal(bindRes.chatBook, '单线剧情设定书');
    assert.equal(bindRes.memoryCoexistHint, true, '开启记忆增强时返回共用槽位提示标记');
    assert.equal(ctx.chatMetadata.world_info, '单线剧情设定书');
    assert.equal(metadataSavedCount, 1);
    assert.equal(wiSettingsEvents, 1);

    const charWorldDock = createCharWorldDock({ getContext: () => ctx, store });
    charWorldDock.open('char');
    const cwEl = doc.getElementById('stm-char-world-dock');
    const chatWorldSelect = cwEl.querySelector('.stm-cw-chat-world-select');
    assert.ok(chatWorldSelect, '角色档案页必须呈现聊天世界书绑定下拉框');
    assert.equal(chatWorldSelect.value, '单线剧情设定书');

    // 通过下拉框解绑当前聊天世界书
    chatWorldSelect.value = '';
    chatWorldSelect.dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 10));
    assert.equal(ctx.chatMetadata.world_info, undefined, '解绑后移除 chatMetadata.world_info');

    // 验证未启用世界书预警条里可直接点击「绑为当前聊天书」
    const act = resolveWorldInfoActivationState({ getContext: () => ctx, doc });
    const diag = inspectWorldBookActivation('公共世界书', act);
    assert.equal(diag.needsActivationWarning, true);
    assert.equal(diag.canBindToChat, true);

    charWorldDock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('float-capsule compat overhaul: Shadow DOM 悬浮球（柏宝书 pointerdown/up + setPointerCapture）、套壳普通球、横条悬浮胶囊与防误吞大面板', async () => {
  const {
    discoverWildFloatingWidgets,
    inspectWildFloatingCandidate,
    createFloatCapsule,
  } = await import('../src/shell/float-capsule.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevPointerEvent = globalThis.PointerEvent;
  const prevMouseEvent = globalThis.MouseEvent;
  const { doc } = createMiniDomHarness();

  // 在 Node 环境提供标准 PointerEvent / MouseEvent 构造以便验证合成轻触
  class FakePointerEvent extends Event {
    constructor(type, init = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.clientX = init.clientX ?? 0;
      this.clientY = init.clientY ?? 0;
      this.button = init.button ?? 0;
    }
  }
  const win = {
    document: doc,
    innerWidth: 390,
    innerHeight: 800,
    visualViewport: { width: 390, height: 800, offsetLeft: 0, offsetTop: 0, addEventListener() {}, removeEventListener() {} },
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame: fn => {
      fn();
      return 1;
    },
    cancelAnimationFrame() {},
    PointerEvent: FakePointerEvent,
    MouseEvent: FakePointerEvent,
  };
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.PointerEvent = FakePointerEvent;
  globalThis.MouseEvent = FakePointerEvent;

  try {
    const sheld = doc.createElement('div');
    sheld.id = 'sheld';
    const chat = doc.createElement('div');
    chat.id = 'chat';
    sheld.append(chat);
    doc.body.append(sheld);

    // 1. 模拟柏宝书 (#bbs-app-host display:contents + Shadow DOM + 仅靠 pointerdown/pointerup + setPointerCapture 打开)
    const bbsHost = doc.createElement('div');
    bbsHost.id = 'bbs-app-host';
    bbsHost.style.display = 'contents';
    const bbsShadow = doc.createElement('div');
    bbsShadow.host = bbsHost;
    bbsHost.shadowRoot = bbsShadow;
    const bbsAppWrap = doc.createElement('div');
    const bbsOrb = doc.createElement('div');
    bbsOrb.className = 'bbs-orb shape-circle';
    bbsOrb.setAttribute('role', 'button');
    bbsOrb.setAttribute('aria-label', '打开柏宝书');
    bbsOrb.style.position = 'fixed';
    bbsOrb.style.setProperty('display', 'flex');
    bbsOrb.offsetWidth = 48;
    bbsOrb.offsetHeight = 48;
    bbsOrb.getRootNode = () => bbsShadow;

    let bbsBookOpened = 0;
    let bbsActivePid = null;
    bbsOrb.setPointerCapture = () => {
      throw new Error('DOMException: NotFoundError on synthetic pointerId');
    };
    bbsOrb.addEventListener('pointerdown', evt => {
      bbsActivePid = evt.pointerId;
      bbsOrb.setPointerCapture(evt.pointerId);
    });
    bbsOrb.addEventListener('pointerup', evt => {
      if (bbsActivePid === evt.pointerId) {
        bbsActivePid = null;
        bbsBookOpened += 1;
      }
    });

    const bbsModal = doc.createElement('div');
    bbsModal.className = 'bbs-modal-dialog';
    bbsModal.setAttribute('role', 'dialog');
    bbsModal.style.position = 'fixed';
    bbsModal.offsetWidth = 360;
    bbsModal.offsetHeight = 520;
    bbsModal.getRootNode = () => bbsShadow;

    bbsAppWrap.append(bbsOrb, bbsModal);
    bbsShadow.append(bbsAppWrap);
    doc.body.append(bbsHost);

    // 2. 模拟套了 2 层壳的普通 Light DOM 悬浮球
    const normalShell = doc.createElement('div');
    normalShell.id = 'card-widget-root';
    const innerShell = doc.createElement('div');
    const nestedBall = doc.createElement('button');
    nestedBall.id = 'nested-status-ball';
    nestedBall.style.position = 'fixed';
    nestedBall.offsetWidth = 44;
    nestedBall.offsetHeight = 44;
    nestedBall.textContent = '状态栏';
    innerShell.append(nestedBall);
    normalShell.append(innerShell);
    doc.body.append(normalShell);

    // 3. 模拟横条悬浮胶囊 (220×42) + 透明 fixed 壳内 absolute 悬浮球 + 应被拒收的大面板 (260×220)
    const barPill = doc.createElement('div');
    barPill.id = 'mini-bar-pill';
    barPill.style.position = 'fixed';
    barPill.offsetWidth = 220;
    barPill.offsetHeight = 42;
    barPill.textContent = '快捷指令条';
    doc.body.append(barPill);

    const fixedOverlay = doc.createElement('div');
    fixedOverlay.id = 'react-overlay-root';
    fixedOverlay.style.position = 'fixed';
    fixedOverlay.style.pointerEvents = 'none';
    fixedOverlay.offsetWidth = 390;
    fixedOverlay.offsetHeight = 800;
    const absOrb = doc.createElement('button');
    absOrb.id = 'gouhua-orb';
    absOrb.style.position = 'absolute';
    absOrb.style.pointerEvents = 'auto';
    absOrb.offsetWidth = 46;
    absOrb.offsetHeight = 46;
    absOrb.setAttribute('aria-label', '构画悬浮球');
    fixedOverlay.append(absOrb);
    doc.body.append(fixedOverlay);

    const bigPanel = doc.createElement('div');
    bigPanel.id = 'expanded-big-panel';
    bigPanel.style.position = 'fixed';
    bigPanel.offsetWidth = 260;
    bigPanel.offsetHeight = 220;
    doc.body.append(bigPanel);

    const discovered = discoverWildFloatingWidgets(doc, win);
    const keys = discovered.map(d => d.key);
    assert.ok(
      keys.some(k => k.startsWith('shadow:id:bbs-app-host::')),
      '应穿透 Shadow DOM 扫到柏宝书悬浮球并生成带宿主前缀的稳定键',
    );
    assert.ok(keys.includes('id:nested-status-ball'), '应穿透浅层包裹容器扫到套壳普通悬浮球');
    assert.ok(keys.includes('id:mini-bar-pill'), '应支持 220x42 横条悬浮胶囊');
    assert.ok(keys.includes('id:gouhua-orb'), '应穿透透明 fixed 壳扫到内部 absolute 悬浮球');
    assert.equal(keys.includes('id:expanded-big-panel'), false, '绝不误吞 260x220 大面板');
    assert.equal(inspectWildFloatingCandidate(bbsHost, win), null, '绝不直接吞掉 #bbs-app-host 外壳');

    // 4. 在零底栏外挂按钮场景下，存在野生悬浮球时中间收纳球应自动显现，且 Shadow DOM 吸纳/触发/放出闭环无误
    const ctx = {
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'test_orb.png', name: '测试卡' }],
      chat: [{ is_user: false, mes: '你好' }],
      extensionSettings: { st_mate: { floatCapsuleEnabled: true } },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const capsule = createFloatCapsule({
      root: win,
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
    });
    capsule.refresh();

    const capNode = doc.getElementById('stm-float-capsule');
    const bagBtn = capNode.querySelector('.stm-float-bag');
    assert.equal(bagBtn.hidden, false, '即使没有底栏按钮，扫到页面野生悬浮球时也应展示中间收纳球入口');

    bagBtn.click();
    const absorbBtns = capNode.querySelectorAll('.stm-float-absorb-btn');
    assert.equal(absorbBtns.length, 4, '收纳仓应列出全部 4 个待收纳悬浮挂件');

    // 一键吸纳柏宝书 Shadow DOM 球：验证通过内联 display:none 隐藏球体且绝不隐藏宿主或同级弹窗
    const bbsAbsorbBtn = absorbBtns.find(b => /柏宝书/.test(b.textContent || b.title || ''));
    assert.ok(bbsAbsorbBtn, '待收纳列表应识别出柏宝书标签');
    bbsAbsorbBtn.click();

    assert.equal(bbsOrb.dataset.stmClutterHidden, '1');
    assert.equal(bbsOrb.style.getPropertyValue('display'), 'none', 'Shadow DOM 内部球体必须通过内联 display:none 隐藏');
    assert.equal(bbsOrb.style.getPropertyPriority('display'), 'important');
    assert.equal(bbsHost.style.display, 'contents', '严禁隐藏 Shadow Host 外壳');
    assert.notEqual(bbsModal.style.getPropertyValue('display'), 'none', '严禁隐藏同一 Shadow DOM 内的弹窗节点');

    // 点击收纳仓中的柏宝书项：验证合成 pointerdown/pointerup 成功打开且零 setPointerCapture 异常
    const bbsTuckedBtn = capNode
      .querySelector('.stm-float-tucked-chip')
      .querySelector('.stm-float-pop-item');
    bbsTuckedBtn.click();
    assert.equal(bbsBookOpened, 1, '点击收纳仓内的柏宝书项应通过完整轻触事件序列成功唤醒柏宝书');

    // 点击放出按钮：验证精确还原 Shadow DOM 球原始 display: flex
    bagBtn.click();
    capNode.querySelector('.stm-float-item-release').click();
    assert.equal(bbsOrb.dataset.stmClutterHidden, undefined);
    assert.equal(bbsOrb.style.getPropertyValue('display'), 'flex', '放出 Shadow DOM 悬浮球后必须精准还原其原始 display');

    // 验证新挂载延迟球可通过右上角「重新扫描」立即扫出
    const lateBall = doc.createElement('button');
    lateBall.id = 'qianqianjie-orb';
    lateBall.style.position = 'fixed';
    lateBall.offsetWidth = 44;
    lateBall.offsetHeight = 44;
    lateBall.textContent = '千千结';
    doc.body.append(lateBall);
    capNode.querySelector('.stm-float-rescan-btn').click();
    assert.ok(
      capNode
        .querySelectorAll('.stm-float-absorb-btn')
        .some(b => /千千结/.test([b.title, b.textContent, ...(b.children || []).map(c => c.textContent)].join(''))),
      '点「重新扫描」应立即发现新挂载的悬浮球',
    );

    capsule.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.PointerEvent = prevPointerEvent;
    globalThis.MouseEvent = prevMouseEvent;
  }
});

test('preset BaiBai-compat grouping & worldbook grouping: 柏宝箱双向兼容预设条目分组、第三方 entryGrouping 兼容与世界书两层轻分组', async () => {
  const {
    readPresetPromptGroups,
    createPresetPromptGroup,
    assignPromptToGroup,
    setPresetPromptGroupEnabled,
    setPresetPromptGroupCollapsed,
    renamePresetPromptGroup,
    movePresetPromptGroupOrder,
    deletePresetPromptGroup,
    duplicatePromptEntry,
    deleteCustomPromptEntry,
  } = await import('../src/modules/preset-backend.js');
  const {
    readWorldInfoEntryGroups,
    createWorldInfoEntryGroup,
    assignWorldInfoEntryToGroup,
    setWorldInfoEntryGroupEnabled,
    setWorldInfoEntryGroupCollapsed,
    deleteWorldInfoEntryGroup,
  } = await import('../src/modules/char-world-backend.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    // 1. 验证直接读取柏宝箱 extensions.baibaiToolkit.presetPromptGroups，并保留其他扩展字段不动
    const oai = {
      preset_settings_openai: '重型古风预设',
      prompts: [
        { identifier: 'main', name: '主系统指令', role: 'system', content: '核心', system_prompt: true, marker: false },
        { identifier: 'style_a', name: '古风文笔', role: 'system', content: '白描细写', system_prompt: false, marker: false },
        { identifier: 'style_b', name: '对话潜台词', role: 'system', content: '克制留白', system_prompt: false, marker: false },
        { identifier: 'status_bar', name: '顶部状态栏', role: 'system', content: '<status/>', system_prompt: false, marker: false },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'main', enabled: true },
            { identifier: 'style_a', enabled: true },
            { identifier: 'style_b', enabled: true },
            { identifier: 'status_bar', enabled: false },
          ],
        },
      ],
      extensions: {
        baibaiToolkit: {
          presetPromptFavorites: ['style_a'],
          presetPromptGroups: {
            groups: [
              { id: 'bb_style', name: '文风控制', order: 0, collapsed: true, enabled: true },
            ],
            prompts: {
              style_a: { groupId: 'bb_style' },
              style_b: { groupId: 'bb_style' },
            },
          },
        },
        otherPlugin: { keepMe: 42 },
      },
    };

    const readBb = readPresetPromptGroups(oai);
    assert.equal(readBb.source, 'baibai');
    assert.equal(readBb.groups.length, 1);
    assert.equal(readBb.groups[0].name, '文风控制');
    assert.deepEqual(readBb.prompts.style_a, { groupId: 'bb_style' });

    // 验证整组开关与复制继承分组、删除条目清理映射
    setPresetPromptGroupEnabled(oai, 'bb_style', false);
    const bucketOrder = oai.prompt_order[0].order;
    assert.equal(bucketOrder.find(x => x.identifier === 'style_a').enabled, false);
    assert.equal(bucketOrder.find(x => x.identifier === 'style_b').enabled, false);
    assert.equal(bucketOrder.find(x => x.identifier === 'main').enabled, true, '组外条目不受整组开关影响');

    const dupRes = duplicatePromptEntry(oai, 'style_a', { enabled: false });
    assert.equal(dupRes.ok, true);
    assert.deepEqual(
      oai.extensions.baibaiToolkit.presetPromptGroups.prompts[dupRes.prompt.identifier],
      { groupId: 'bb_style' },
      '复制组内条目应自动归入同一分组且严格写回柏宝箱 { groupId } 对象契约',
    );
    deleteCustomPromptEntry(oai, dupRes.prompt.identifier);
    assert.equal(
      oai.extensions.baibaiToolkit.presetPromptGroups.prompts[dupRes.prompt.identifier],
      undefined,
      '删除条目后同步清理分组残余映射',
    );

    // 验证新建分组、改名、排序与解散分组（绝不删条目本身，保留其他扩展字段）
    const createdG = createPresetPromptGroup(oai, '状态栏区', { initialPromptIds: ['status_bar'] });
    assert.equal(createdG.ok, true);
    renamePresetPromptGroup(oai, createdG.group.id, '界面与状态栏');
    assert.equal(movePresetPromptGroupOrder(oai, createdG.group.id, 'up'), true);
    assert.equal(readPresetPromptGroups(oai).groups[0].name, '界面与状态栏');
    assert.deepEqual(
      oai.prompt_order[0].order.map(x => x.identifier),
      ['main', 'status_bar', 'style_a', 'style_b'],
      '分组上移应同步调整 prompt_order 真实发送顺序',
    );
    assert.deepEqual(oai.extensions.baibaiToolkit.presetPromptFavorites, ['style_a'], '严禁破坏柏宝箱其他子字段');
    assert.deepEqual(oai.extensions.otherPlugin, { keepMe: 42 }, '严禁破坏其他插件扩展字段');

    // 验证兼容读取第三方 extensions.entryGrouping（成员列表与起止范围两种格式）
    const legacyRangeOai = {
      prompts: structuredClone(oai.prompts),
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'main', enabled: true },
            { identifier: 'style_a', enabled: true },
            { identifier: 'style_b', enabled: true },
            { identifier: 'status_bar', enabled: false },
          ],
        },
      ],
      extensions: {
        entryGrouping: [
          { id: 'r1', name: '区间组', startIdentifier: 'style_a', endIdentifier: 'status_bar', mode: 'inclusive' },
        ],
      },
    };
    const parsedRange = readPresetPromptGroups(legacyRangeOai);
    assert.equal(parsedRange.source, 'entryGrouping');
    assert.deepEqual(parsedRange.prompts.style_b, { groupId: 'r1' });
    assert.deepEqual(parsedRange.prompts.status_bar, { groupId: 'r1' });

    // 2. 验证 Preset Dock UI 渲染分组折叠头、搜索自动展开与解散保留条目
    const ctx = {
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'c1.png', name: '清砚', data: { extensions: { world: '主设定书' } } }],
      chat: [{ is_user: false, mes: '开场' }],
      chatMetadata: {},
      extensionSettings: { st_mate: {} },
      chatCompletionSettings: oai,
      saveSettingsDebounced() {},
      getPresetManager: () => ({
        getPresetList: () => ({ presets: [oai], preset_names: { 重型古风预设: 0 } }),
        getSelectedPresetName: () => '重型古风预设',
      }),
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const pDock = createPresetDock({ getContext: () => ctx, store });
    pDock.open();
    const pDockEl = doc.getElementById('stm-preset-dock');
    assert.ok(pDockEl.querySelectorAll('.stm-entry-group-section').length >= 2, '有分组数据时自动渲染细线分组折叠节');

    // 文风控制组默认 collapsed: true，搜索「白描」应临时自动展开并命中「古风文笔」
    const searchInput = pDockEl.querySelectorAll('.stm-model-combo-input').at(-1);
    searchInput.value = '白描';
    searchInput.dispatchEvent(new Event('input'));
    assert.ok(
      pDockEl.querySelectorAll('.stm-prompt-name').some(n => n.textContent === '古风文笔'),
      '搜索关键词时应自动穿透展开折叠分组显示命中条目',
    );

    // 验证伴侣助手下方「常用预设」盒子可一键折叠防误触，点标签页可自动再展开
    const vaultCollapseBtn = pDockEl.querySelector('.stm-vault-collapse-btn');
    assert.ok(vaultCollapseBtn, '常用预设工具栏应提供折叠按钮');
    assert.ok(pDockEl.querySelector('.stm-preset-list'), '默认展开时展示常用预设列表');
    vaultCollapseBtn.click();
    assert.equal(pDockEl.querySelector('.stm-preset-list'), null, '折叠后收起常用预设列表防误触切换');
    pDockEl.querySelector('.stm-vault-tab').click();
    assert.ok(pDockEl.querySelector('.stm-preset-list'), '点击常用预设/仓库标签可立即重新展开列表');
    pDock.destroy();

    // 解散全部组后验证 4 条提示词完好无损
    deletePresetPromptGroup(oai, createdG.group.id);
    deletePresetPromptGroup(oai, 'bb_style');
    assert.equal(oai.prompts.length, 4, '解散分组绝不删除任何提示词条目');
    assert.equal(oai.extensions.baibaiToolkit.presetPromptGroups, undefined, '清空全部组后干净移除空分组节点');
    assert.deepEqual(oai.extensions.baibaiToolkit.presetPromptFavorites, ['style_a'], '清理空分组时保留柏宝箱收藏字段');

    // 3. 验证世界书条目极简分组（绝不触碰原生 entry.group 互斥包含组）+ 书库按来源分节 UI
    const bookData = {
      entries: {
        0: { uid: 0, comment: '女主设定', key: ['沈念'], content: '出身江南', constant: true, disable: false, group: 'native_mutex_A' },
        1: { uid: 1, comment: '宗门地理', key: ['青云宗'], content: '山巅云海', constant: false, disable: false, group: 'native_mutex_B' },
        2: { uid: 2, comment: '日常规矩', key: ['宵禁'], content: '亥时关门', constant: false, disable: false, group: '' },
      },
    };
    assert.equal(readWorldInfoEntryGroups(bookData).groups.length, 0);
    const wgRes = createWorldInfoEntryGroup(bookData, '核心角色', { initialUids: [0, 1] });
    assert.equal(wgRes.ok, true);
    setWorldInfoEntryGroupEnabled(bookData, wgRes.group.id, false);
    assert.equal(bookData.entries[0].disable, true);
    assert.equal(bookData.entries[1].disable, true);
    assert.equal(bookData.entries[2].disable, false, '未分组条目不受整组开关影响');
    assert.equal(bookData.entries[0].group, 'native_mutex_A', '世界书视图分组严禁篡改原生 entry.group 互斥包含组');
    assert.equal(bookData.entries[1].group, 'native_mutex_B', '世界书视图分组严禁篡改原生 entry.group 互斥包含组');

    setWorldInfoEntryGroupCollapsed(bookData, wgRes.group.id, true);
    assignWorldInfoEntryToGroup(bookData, 2, wgRes.group.id);
    assert.equal(readWorldInfoEntryGroups(bookData).entries['2'].groupId, wgRes.group.id);

    // 验证世界书全部书库自动分节「当前生效中」与「其他世界书」，以及书内条目分组 UI
    const wiSelect = doc.createElement('select');
    wiSelect.id = 'world_editor_select';
    for (const [val, label] of [['0', '主设定书'], ['1', '备用世界书A'], ['2', '备用世界书B']]) {
      const opt = doc.createElement('option');
      opt.value = val;
      opt.textContent = label;
      wiSelect.append(opt);
    }
    doc.body.append(wiSelect);
    ctx.loadWorldInfo = async () => bookData;
    ctx.saveWorldInfo = async () => {};
    const cwDock = createCharWorldDock({ getContext: () => ctx, store });
    cwDock.open('world');
    await new Promise(r => setTimeout(r, 15));
    const cwEl = doc.getElementById('stm-char-world-dock');
    const libBtn = cwEl
      .querySelectorAll('button')
      .find(b => b.classList?.contains?.('stm-cw-lib-btn') || /全部\s*\(/.test([b.textContent, ...(b.children || []).map(c => c.textContent)].join('')));
    assert.ok(libBtn, '世界书页签应存在「全部」书库展开按钮');
    libBtn.click();
    const libHeads = cwEl.querySelectorAll('.stm-cw-lib-section-head').map(n => n.textContent);
    assert.equal(libHeads.length, 2, '全部书库存在生效与未生效书时自动分为「当前生效中」与「其他世界书」两节');
    assert.match(libHeads[0], /当前生效中/);
    assert.match(libHeads[1], /其他世界书/);
    assert.ok(cwEl.querySelector('.stm-wi-group-btn'), '世界书条目筛选栏应提供轻巧「分组」入口');
    assert.ok(cwEl.querySelectorAll('.stm-entry-group-section').length >= 1, '已分组的世界书应呈现细线折叠分组节');
    cwDock.destroy();
    await new Promise(r => setTimeout(r, 15));

    deleteWorldInfoEntryGroup(bookData, wgRes.group.id);
    assert.equal(Object.keys(bookData.entries).length, 3, '解散世界书分组绝不删除任何设定条目');
    assert.equal(bookData.extensions, undefined, '解散全部世界书分组后干净清理空 extensions');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.16 float-capsule Shadow Host / html FAB + click-to-tuck & preset token/char metrics: 千千结点击穿透、两三事 html 挂载收纳、点选收纳与预设总词符/字符统计', async () => {
  const { createFloatCapsule, discoverWildFloatingWidgets } = await import('../src/shell/float-capsule.js');
  const { computePresetTextStats, estimatePresetTokens } = await import('../src/modules/preset-backend.js');
  const { createPresetDock } = await import('../src/modules/preset-dock.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevComputed = globalThis.getComputedStyle;
  const prevPtr = globalThis.PointerEvent;
  const prevMouse = globalThis.MouseEvent;

  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  class FakePointerEvent {
    constructor(type, init = {}) {
      this.type = type;
      Object.assign(this, init);
    }
  }
  class FakeMouseEvent {
    constructor(type, init = {}) {
      this.type = type;
      Object.assign(this, init);
    }
  }

  const win = {
    innerWidth: 393,
    innerHeight: 820,
    document: doc,
    PointerEvent: FakePointerEvent,
    MouseEvent: FakeMouseEvent,
    getComputedStyle(node) {
      return {
        display: node?.style?.display || 'block',
        visibility: node?.style?.visibility || 'visible',
        opacity: node?.style?.opacity ?? '1',
        position: node?.style?.position || 'static',
        pointerEvents: node?.style?.pointerEvents || 'auto',
      };
    },
    requestAnimationFrame: fn => setTimeout(fn, 0),
    cancelAnimationFrame: id => clearTimeout(id),
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.window = win;
  globalThis.getComputedStyle = win.getComputedStyle;
  globalThis.PointerEvent = FakePointerEvent;
  globalThis.MouseEvent = FakeMouseEvent;

  try {
    // 1. 模拟「千千结」(#qqj-fab-host：外层 fixed Shadow Host + 内部 shadowRoot > button)
    const qqjHost = doc.createElement('div');
    qqjHost.id = 'qqj-fab-host';
    qqjHost.style.position = 'fixed';
    qqjHost.style.width = '36px';
    qqjHost.style.height = '36px';
    qqjHost.offsetWidth = 36;
    qqjHost.offsetHeight = 36;
    const qqjShadow = { host: qqjHost, children: [] };
    const qqjBtn = doc.createElement('button');
    qqjBtn.setAttribute('aria-label', '打开千千结');
    qqjBtn.parentNode = qqjShadow;
    qqjBtn.getRootNode = () => qqjShadow;
    qqjBtn.setPointerCapture = () => {
      throw new Error('NotFoundError');
    };
    let qqjOpened = 0;
    let qqjGesture = null;
    qqjBtn.addEventListener('pointerdown', e => {
      qqjGesture = { dragging: false };
      qqjBtn.setPointerCapture(e.pointerId);
    });
    qqjBtn.addEventListener('pointerup', () => {
      qqjGesture = null;
    });
    qqjBtn.addEventListener('click', () => {
      if (!qqjGesture?.dragging) qqjOpened += 1;
    });
    qqjShadow.children.push(qqjBtn);
    qqjHost.shadowRoot = qqjShadow;
    doc.body.append(qqjHost);

    // 2. 模拟「两三事」(#tmt-fab-host：直接挂在 document.documentElement <html> 下，不在 body 内！)
    const tmtHost = doc.createElement('div');
    tmtHost.id = 'tmt-fab-host';
    tmtHost.style.position = 'fixed';
    tmtHost.style.width = '36px';
    tmtHost.style.height = '36px';
    tmtHost.offsetWidth = 36;
    tmtHost.offsetHeight = 36;
    const tmtShadow = { host: tmtHost, children: [] };
    const tmtBtn = doc.createElement('button');
    tmtBtn.setAttribute('aria-label', '打开两三事（悬浮球）');
    tmtBtn.parentNode = tmtShadow;
    tmtBtn.getRootNode = () => tmtShadow;
    let tmtOpened = 0;
    tmtBtn.addEventListener('click', () => {
      tmtOpened += 1;
    });
    tmtShadow.children.push(tmtBtn);
    tmtHost.shadowRoot = tmtShadow;
    doc.documentElement.append(tmtHost);

    // 验证两三事 (<html> 挂载) 与千千结 (Shadow Host) 均被自动扫描发现
    const discovered = discoverWildFloatingWidgets(doc, win);
    const keys = discovered.map(d => d.key);
    assert.ok(keys.includes('id:qqj-fab-host'), '扫描器应发现千千结 #qqj-fab-host');
    assert.ok(keys.includes('id:tmt-fab-host'), '扫描器应扫描 document.documentElement 发现两三事 #tmt-fab-host');

    const ctx = {
      characterId: 0,
      characters: [{ name: '测试角色', avatar: 'test.png' }],
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          floatCapsuleEnabled: true,
        },
      },
      chatCompletionSettings: {
        prompts: [
          { identifier: 'main', name: '主系统', role: 'system', content: '你好世界，请用细腻文笔续写剧情。', enabled: true },
          { identifier: 'extra', name: '备选规则', role: 'system', content: '这段暂时关闭但计入全预设总字符。', enabled: false },
          { identifier: 'chatHistory', name: '聊天记录', marker: true, content: '' },
        ],
        prompt_order: [
          {
            character_id: 100001,
            order: [
              { identifier: 'main', enabled: true },
              { identifier: 'extra', enabled: false },
              { identifier: 'chatHistory', enabled: true },
            ],
          },
        ],
      },
      getTokenCountAsync: async text => Math.max(0, text.length * 2),
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const capsule = createFloatCapsule({
      root: win,
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
    });
    capsule.refresh();

    const capNode = doc.getElementById('stm-float-capsule');
    const bagBtn = capNode.querySelector('.stm-float-bag');
    assert.equal(bagBtn.hidden, false);
    bagBtn.click();

    // 在收纳仓内一键吸纳千千结与两三事，并验证读出内部 Shadow DOM 的正确名字
    const absorbBtns = capNode.querySelectorAll('.stm-float-absorb-btn');
    const qqjAbsorb = absorbBtns.find(b => /千千结/.test(b.title));
    const tmtAbsorb = absorbBtns.find(b => /两三事/.test(b.title));
    assert.ok(qqjAbsorb, '千千结应穿透 shadowRoot 识别出「打开千千结」名称');
    assert.ok(tmtAbsorb, '两三事应穿透 shadowRoot 识别出「打开两三事」名称');

    qqjAbsorb.click();
    const tmtAbsorb2 = capNode.querySelectorAll('.stm-float-absorb-btn').find(b => /两三事/.test(b.title));
    tmtAbsorb2.click();

    assert.equal(qqjHost.style.getPropertyValue('display'), 'none', '千千结 Shadow Host 应被内联 display:none 隐藏');
    assert.equal(tmtHost.style.getPropertyValue('display'), 'none', '两三事 html 子节点应被内联 display:none 隐藏');

    // 点开收纳仓点击千千结与两三事，必须穿透 shadowRoot 精准触发内部 button 打开！
    const tuckedBtns = capNode.querySelectorAll('.stm-float-pop-item');
    const qqjTucked = tuckedBtns.find(b => /千千结/.test(b.title));
    assert.ok(qqjTucked);
    qqjTucked.click();
    assert.equal(qqjOpened, 1, '点击已收纳的千千结应穿透 shadowRoot 触发内部 button 成功打开且无 NotFoundError');

    await new Promise(r => setTimeout(r, 20));
    bagBtn.click();
    const tmtTucked = capNode.querySelectorAll('.stm-float-pop-item').find(b => /两三事/.test(b.title));
    assert.ok(tmtTucked);
    tmtTucked.click();
    assert.equal(tmtOpened, 1, '点击已收纳的两三事应穿透 shadowRoot 成功打开');

    // 3. 测试「点选收纳」模式：轻点非标准悬浮球（模拟汪汪来报球），捕获阶段拦下不误开，立即收进收纳仓且点击可开
    await new Promise(r => setTimeout(r, 20));
    const wangOrb = doc.createElement('div');
    wangOrb.id = 'wangwang-weird-orb';
    wangOrb.style.position = 'absolute';
    wangOrb.style.width = '168px';
    wangOrb.style.height = '168px';
    wangOrb.offsetWidth = 168;
    wangOrb.offsetHeight = 168;
    const wangInnerBtn = doc.createElement('button');
    wangInnerBtn.setAttribute('aria-label', '汪汪来报');
    let wangOpened = 0;
    wangInnerBtn.addEventListener('click', () => {
      wangOpened += 1;
    });
    wangOrb.append(wangInnerBtn);
    doc.body.append(wangOrb);

    bagBtn.click();
    const pickBtn = capNode.querySelector('.stm-float-pick-btn');
    assert.ok(pickBtn, '收纳仓顶栏应提供「点选收纳」入口');
    pickBtn.click();
    assert.equal(capsule.isPickMode(), true);
    assert.ok(doc.getElementById('stm-float-pick-banner'), '进入点选模式后显示顶部提示条');

    // 模拟用户在点选模式下轻点汪汪来报球
    let defaultPrevented = false;
    let immediateStopped = false;
    doc.dispatchEvent({
      type: 'pointerdown',
      target: wangInnerBtn,
      composedPath: () => [wangInnerBtn, wangOrb, doc.body, doc.documentElement, doc, win],
      preventDefault: () => {
        defaultPrevented = true;
      },
      stopPropagation() {},
      stopImmediatePropagation: () => {
        immediateStopped = true;
      },
    });
    assert.equal(defaultPrevented, true, '点选收纳捕获阶段应拦截默认行为，防止误开目标面板');
    assert.equal(immediateStopped, true);
    assert.equal(capsule.isPickMode(), false, '成功拾取后自动退出点选模式');
    assert.equal(doc.getElementById('stm-float-pick-banner'), null);
    assert.equal(wangOpened, 0, '点选收纳过程绝不误触打开目标悬浮球');
    assert.equal(wangOrb.dataset.stmClutterHidden, '1', '非标准球通过点选收纳成功隐藏');

    bagBtn.click();
    const wangTucked = capNode.querySelectorAll('.stm-float-pop-item').find(b => /汪汪来报/.test(b.title));
    assert.ok(wangTucked, '点选收纳后的非标准球应出现在收纳仓中');
    wangTucked.click();
    assert.equal(wangOpened, 1, '点收纳仓里的点选球应精准触发被点中的内层按钮');
    capsule.destroy();

    // 4. 验证预设 Token 数 & 预设总字符数统计（纯函数 + 宏注释剔除 + 原生 tokenHandler 对齐与异步分词回填）
    const textStats = computePresetTextStats(ctx.chatCompletionSettings);
    assert.equal(textStats.enabledChars, '你好世界，请用细腻文笔续写剧情。'.length);
    assert.equal(
      textStats.totalChars,
      '你好世界，请用细腻文笔续写剧情。'.length + '这段暂时关闭但计入全预设总字符。'.length,
    );
    assert.ok(estimatePresetTokens('你好世界 Hello') > 0);

    const presetDock = createPresetDock({ getContext: () => ctx, store });
    presetDock.open();
    const statsSpan = doc.getElementById('stm-preset-dock')?.querySelector('.stm-preset-stats-line');
    assert.ok(statsSpan, '预设馆应展示简洁 Token 统计轻信息条');
    assert.match(statsSpan.textContent, /Token/, '统一使用 Token 计数标签（不再显示易混淆的词符）');
    assert.match(statsSpan.title, /已启用 16 \/ 预设总计 32 字符/, '悬停提示保留完整字符数统计');

    // 等待 80ms 防抖异步 getTokenCountAsync 回填精确 Token 数 (16 * 2 = 32)
    await new Promise(r => setTimeout(r, 120));
    assert.equal(statsSpan.textContent, '预设 32 Token', '异步分词完成后无缝替换为简洁精确预设 Token 数');
    presetDock.destroy();

    // 验证：宏注释 {{// ...}} 与 {{setvar::...}} 不虚高 Token，且优先读取酒馆原生 tokenHandler 精确预设与上下文总 Token
    const macroOai = {
      prompts: [
        {
          identifier: 'p_macro',
          name: '含注释条目',
          content: '{{// 这里是一大段不会发给模型的作者注释}}{{setvar::mode::1}}正文十个字测试内容呀',
        },
        {
          identifier: 'p_quiet_only',
          name: '仅静默触发',
          content: '这段仅 quiet 触发不应计入常规预设 Token',
          injection_trigger: ['quiet'],
        },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'p_macro', enabled: true },
            { identifier: 'p_quiet_only', enabled: true },
          ],
        },
      ],
    };
    const macroStats = computePresetTextStats(macroOai);
    assert.equal(macroStats.enabledCombinedText, '正文十个字测试内容呀', '计算预设 Token 前应剥离 {{//}} 注释与 setvar 并跳过非 normal 触发条目');

    const nativePm = {
      tokenHandler: {
        getCounts: () => ({ p_macro: 28686, charDescription: 3200, chatHistory: 2324 }),
        getTotal: () => 34210,
      },
    };
    const nativeStats = computePresetTextStats(macroOai, { promptManager: nativePm });
    assert.equal(nativeStats.nativePresetTokens, 28686, '命中原生 tokenHandler 时 1:1 对齐酒馆原生预设 Token');
    assert.equal(nativeStats.nativeTotalTokens, 34210, '同步读取酒馆当前对话上下文总 Token');

    const ctxWithPm = { ...ctx, chatCompletionSettings: macroOai, promptManager: nativePm };
    const nativePresetDock = createPresetDock({ getContext: () => ctxWithPm, store });
    nativePresetDock.open();
    const nativeStatsSpan = doc.getElementById('stm-preset-dock')?.querySelector('.stm-preset-stats-line');
    assert.equal(
      nativeStatsSpan.textContent,
      '预设 28,686 / 总计 34,210 Token',
      '预设馆简洁单行展示精确的「预设 / 总计 Token」',
    );

    // 验证：切卡/切预设瞬间 markTokensStale 不闪旧总计，收到 CHAT_COMPLETION_PROMPT_READY 后无感回填精确值
    nativePresetDock.markTokensStale();
    assert.match(
      nativeStatsSpan.textContent,
      /总计 同步中…/,
      '切卡或切预设尚未完成酒馆 dryRun 时应提示同步中而非闪现旧卡/旧预设的过时总计',
    );
    nativePresetDock.handlePromptTokensReady();
    assert.equal(
      nativeStatsSpan.textContent,
      '预设 28,686 / 总计 34,210 Token',
      '收到酒馆 CHAT_COMPLETION_PROMPT_READY 后原地无感刷新为精确预设与总计 Token',
    );
    nativePresetDock.destroy();

    // 验证：拦截酒馆 TokenHandler.resetCounts() 残留的 0 值与跨预设过时总计（防止 85 / 33,239 错乱跳变）
    const multiEntryOai = {
      prompts: [
        { identifier: 'wx_1', name: '相对条目一', role: 'system', content: '这是万象合鸣第一段核心设定正文' },
        { identifier: 'wx_2', name: '相对条目二', role: 'system', content: '这是万象合鸣第二段文风要求正文' },
        { identifier: 'wx_3', name: '相对条目三', role: 'system', content: '这是万象合鸣第三段叙事约束正文' },
        {
          identifier: 'wx_depth',
          name: '深度注入条目',
          role: 'system',
          injection_position: 1,
          injection_depth: 1,
          content: '复述模式承接短句',
        },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'wx_1', enabled: true },
            { identifier: 'wx_2', enabled: true },
            { identifier: 'wx_3', enabled: true },
            { identifier: 'wx_depth', enabled: true },
          ],
        },
      ],
    };
    const staleOtherPresetPm = {
      tokenHandler: {
        // 模拟 resetCounts() 把万象三条相对条目归零，仅保留上一套预设的旧总计 33239
        getCounts: () => ({ wx_1: 0, wx_2: 0, wx_3: 0, chatHistory: 33239 }),
        getTotal: () => 33239,
      },
    };
    const staleStats = computePresetTextStats(multiEntryOai, { promptManager: staleOtherPresetPm });
    assert.equal(staleStats.nativeCountsFresh, false, '有字相对条目全为 0 时必须识别为过时缓存');
    assert.equal(staleStats.nativePresetTokens, null, '过时缓存绝不产出错误的小数值（如仅剩深度条目的 85）');
    assert.equal(staleStats.nativeTotalTokens, 0, '过时缓存绝不混入旧预设的 33239 总计');
    assert.ok(
      staleStats.uncachedCombinedText.includes('万象合鸣第一段') &&
        staleStats.uncachedCombinedText.includes('复述模式承接短句'),
      '过时缓存时自动回退为统计全部已启用条目正文',
    );

    // 验证：同预设下若单条刚重新打开且 tokenHandler 残留 0，不得按 0 计而应交由分词器补算
    const partialZeroPm = {
      tokenHandler: {
        getCounts: () => ({ wx_1: 1200, wx_2: 1800, wx_3: 0, chatHistory: 10000 }),
        getTotal: () => 13000,
      },
    };
    const partialZeroStats = computePresetTextStats(multiEntryOai, { promptManager: partialZeroPm });
    assert.equal(partialZeroStats.nativeCountsFresh, true, '2/3 相对有字条目命中正数时认定为当前预设缓存');
    assert.equal(partialZeroStats.partialNativePresetTokens, 3000);
    assert.ok(
      partialZeroStats.uncachedCombinedText.includes('万象合鸣第三段'),
      '单条残留 0 的有字条目应归入补算队列而不是当作 0 Token',
    );

    // 验证：首页未进卡时绝不复用上一张已退出角色卡的旧总计 Token
    const homeCtx = { ...ctxWithPm, characterId: undefined, groupId: undefined };
    const homePresetDock = createPresetDock({ getContext: () => homeCtx, store });
    homePresetDock.open();
    const homeStatsSpan = doc.getElementById('stm-preset-dock')?.querySelector('.stm-preset-stats-line');
    assert.doesNotMatch(homeStatsSpan.textContent, /总计/, '首页未进入对话时不应显示上张卡残留的总计 Token');
    homePresetDock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.getComputedStyle = prevComputed;
    globalThis.PointerEvent = prevPtr;
    globalThis.MouseEvent = prevMouse;
  }
});

test('v0.9.17 UX polish: 预设两行排版、收纳仓滚动位记忆不弹顶、角色长设大框与首行缩进自定义格数', async () => {
  // 1. 首行缩进格数 schema 归一化 + CSS 注入校验
  const normDefault = normalizeSettings({});
  assert.equal(normDefault.vibe.paragraphIndentEm, 2, '首行缩进默认 2 格');
  const normCustom = normalizeSettings({ vibe: { paragraphIndent: 'indent', paragraphIndentEm: 2.6 } });
  assert.equal(normCustom.vibe.paragraphIndentEm, 2.5, '首行缩进自动按 0.5 格步进对齐');
  assert.equal(normalizeSettings({ vibe: { paragraphIndentEm: 0.2 } }).vibe.paragraphIndentEm, 1, '下限钳位 1 格');
  assert.equal(normalizeSettings({ vibe: { paragraphIndentEm: 9 } }).vibe.paragraphIndentEm, 4, '上限钳位 4 格');

  const css35 = buildPageOverrideCss(
    { ...DEFAULT_SETTINGS.vibe, paragraphIndent: 'indent', paragraphIndentEm: 3.5 },
    { readerActive: true, backdropLive: false },
  );
  assert.match(css35, /text-indent:\s*3\.5em\s*!important/, '首行缩进 3.5 格应输出 text-indent: 3.5em');

  const { createFloatCapsule } = await import('../src/shell/float-capsule.js');
  const { doc } = createMiniDomHarness();
  const win = {
    innerWidth: 393,
    innerHeight: 820,
    document: doc,
    getComputedStyle(node) {
      return {
        display: node?.style?.display || 'block',
        visibility: node?.style?.visibility || 'visible',
        opacity: node?.style?.opacity || '1',
        position: node?.style?.position || 'static',
        pointerEvents: node?.style?.pointerEvents || 'auto',
        zIndex: node?.style?.zIndex || 'auto',
      };
    },
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame(fn) {
      fn();
      return 1;
    },
    cancelAnimationFrame() {},
  };
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevComputed = globalThis.getComputedStyle;
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.getComputedStyle = win.getComputedStyle;

  try {
    const sheld = doc.createElement('div');
    sheld.id = 'sheld';
    const chat = doc.createElement('div');
    chat.id = 'chat';
    sheld.append(chat);
    doc.body.append(sheld);

    // 两个未收纳野生悬浮球，验证收纳仓滚动位置在刷新和点击吸收后绝不弹回顶部
    for (const [id, label] of [
      ['wild-orb-a', '挂件甲'],
      ['wild-orb-b', '挂件乙'],
    ]) {
      const orb = doc.createElement('button');
      orb.id = id;
      orb.setAttribute('aria-label', label);
      orb.style.position = 'fixed';
      orb.style.width = '40px';
      orb.style.height = '40px';
      orb.offsetWidth = 40;
      orb.offsetHeight = 40;
      doc.body.append(orb);
    }

    const longDesc = '这是一段超长角色设定描述。'.repeat(50);
    const ctx = {
      characterId: 0,
      characters: [
        {
          name: '杀生丸',
          avatar: 'sesshomaru.png',
          description: longDesc,
          first_mes: '开场白示例内容',
          data: { description: longDesc, first_mes: '开场白示例内容', alternate_greetings: [] },
        },
      ],
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          floatCapsuleEnabled: true,
          vibe: { paragraphIndent: 'default', paragraphIndentEm: 2 },
        },
      },
      chatCompletionSettings: {
        prompts: [{ identifier: 'main', name: '主系统', role: 'system', content: '测试提示词内容', enabled: true }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
      },
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    // 2. 验证预设馆提示词头与词符统计条拆为两行，避免挤压竖排
    const presetDock = createPresetDock({ getContext: () => ctx, store });
    presetDock.open();
    const detailHead = doc.querySelector('.stm-preset-detail-head');
    const metricsBar = doc.querySelector('.stm-preset-metrics-bar');
    assert.ok(detailHead, '应渲染独立的提示词标题行');
    assert.ok(metricsBar, '应渲染独立的词符/字符统计第二行');
    assert.equal(detailHead.querySelector('.stm-preset-stats-line'), null, '统计条不再与标题挤在同一行');
    assert.ok(metricsBar.querySelector('.stm-preset-stats-line'), 'Token 统计位于独立第二行');
    assert.ok(detailHead.querySelector('.stm-param-head-btn'), '生成设置按钮稳居第一行右侧');
    const toolsRow = doc.querySelector('.stm-prompt-tools-row');
    assert.ok(toolsRow?.querySelector('.stm-prompt-add-btn'), '新增条目按钮位于筛选与分组操作行最右侧');
    assert.equal(
      toolsRow.querySelectorAll('.stm-mini-pill').some(btn => btn.textContent === '隐藏系统槽'),
      false,
      '已移除冗余的隐藏系统槽按钮',
    );
    presetDock.destroy();

    // 3. 验证悬浮收纳仓滚动记忆：无变化巡检不重建 DOM、点击吸收按钮后保持 scrollTop 不弹顶
    const capsule = createFloatCapsule({
      root: win,
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
    });
    capsule.refresh();
    const capNode = doc.getElementById('stm-float-capsule');
    capNode.querySelector('.stm-float-bag').click();
    const popBody1 = capNode.querySelector('.stm-float-pop-body');
    assert.ok(popBody1, '收纳仓应使用独立 .stm-float-pop-body 滚动区');
    popBody1.scrollTop = 148;
    popBody1.dispatchEvent({ type: 'scroll' });

    // 内容无变化时触发 refresh，不得重建 popBody 也不得重置 scrollTop
    capsule.refresh();
    assert.equal(capNode.querySelector('.stm-float-pop-body'), popBody1, '清单未变时不重绘弹窗');
    assert.equal(popBody1.scrollTop, 148, '清单未变时滚动位置纹丝不动');

    // 点击吸收一个挂件（触发内容变化与重绘），应原位恢复滚动位置
    const firstAbsorb = capNode.querySelector('.stm-float-absorb-btn');
    assert.ok(firstAbsorb);
    firstAbsorb.click();
    const popBody2 = capNode.querySelector('.stm-float-pop-body');
    assert.equal(popBody2.scrollTop, 148, '点击收纳按钮重绘后应保持原滚动位置不回顶');
    capsule.destroy();

    // 4. 验证角色设定长文本框默认展开舒展高度 + 一键「展开大框 / 还原高度」原地切换
    const cwDock = createCharWorldDock({ getContext: () => ctx, store });
    cwDock.open('char');
    const cwRoot = doc.getElementById('stm-char-world-dock');
    const descHead = cwRoot
      .querySelectorAll('.stm-cw-field-head')
      .find(b => /角色设定描述/.test(b.querySelector('.stm-cw-field-title')?.textContent || ''));
    assert.ok(descHead, '角色档案应展示角色设定描述折叠栏');
    descHead.click();
    const openCard = cwRoot.querySelectorAll('.stm-cw-field-card').find(c => c.classList.contains('is-open'));
    assert.ok(openCard, '点击折叠栏后卡片应进入 is-open 态');
    const descArea = openCard.querySelector('.stm-cw-textarea');
    assert.ok(descArea, '展开后应渲染角色设定描述文本框');
    assert.equal(descArea.rows, 11, '角色设定描述默认行数应提升至 11 行');
    assert.ok(descArea.classList.contains('is-long-field'), '长设定文本框应带 is-long-field 舒展默认高度');
    const expandBtn = openCard.querySelector('.stm-cw-expand-editor-btn');
    assert.ok(expandBtn && expandBtn.textContent === '展开大框');
    expandBtn.click();
    assert.ok(descArea.classList.contains('is-tall'), '点击「展开大框」应原地切换至 is-tall 大框态');
    assert.equal(expandBtn.textContent, '还原高度');
    expandBtn.click();
    assert.equal(descArea.classList.contains('is-tall'), false, '再次点击应还原默认高度');
    await new Promise(r => setTimeout(r, 20));
    cwDock.destroy();

    // 5. 验证文字排版抽屉：选中「缩进」才显示格数微调，且 +/- 按 0.5 格实时步进
    const readerDock = createReaderDock({ getContext: () => ctx, store, onVibeChange() {} });
    readerDock.open();
    const readerRoot = doc.getElementById('stm-reader-dock');
    assert.equal(readerRoot.querySelector('.stm-indent-stepper'), null, '未启用首行缩进时不显示格数微调器');
    const indentBtn = readerRoot.querySelectorAll('.stm-toggle-pill').find(b => b.textContent === '缩进');
    assert.ok(indentBtn);
    indentBtn.click();
    const stepper1 = readerRoot.querySelector('.stm-indent-stepper');
    assert.ok(stepper1, '激活「缩进」后应在首行标题右侧显示格数微调器');
    assert.equal(stepper1.querySelector('.stm-indent-val').textContent, '2格');
    const stepBtns = stepper1.querySelectorAll('.stm-indent-step-btn');
    stepBtns[1].click();
    assert.equal(store.get().vibe.paragraphIndentEm, 2.5, '点击 + 应步进至 2.5 格');
    assert.equal(readerRoot.querySelector('.stm-indent-val').textContent, '2.5格');
    readerRoot.querySelectorAll('.stm-indent-step-btn')[0].click();
    assert.equal(store.get().vibe.paragraphIndentEm, 2, '点击 − 应退回 2 格');
    readerDock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.getComputedStyle = prevComputed;
  }
});

test('v0.9.18 surface opacity guard & Android/TT safe-top dedup: 防透明主题伴侣面板透字 + 安卓黑底状态栏顶栏去重留白', () => {
  // 1. 颜色解析器覆盖 transparent / rgba / CSS4 / #hex
  assert.deepEqual(parseCssColorRgba('transparent'), { r: 0, g: 0, b: 0, a: 0 });
  assert.deepEqual(parseCssColorRgba('rgba(28, 35, 49, 0.25)'), { r: 28, g: 35, b: 49, a: 0.25 });
  assert.deepEqual(parseCssColorRgba('rgb(28 35 49 / 50%)'), { r: 28, g: 35, b: 49, a: 0.5 });
  assert.deepEqual(parseCssColorRgba('#1c2331'), { r: 28, g: 35, b: 49, a: 1 });

  // 2. 面板防全透明保底：低透明主题优先采样原生不透明扩展面板色 (#1c2331)；正常不透明主题零干预
  const { doc } = createMiniDomHarness();
  const extDrawer = doc.createElement('div');
  extDrawer.id = 'rm_extensions_block';
  doc.body.append(extDrawer);

  const mockGlassRoot = {
    document: doc,
    getComputedStyle(node) {
      if (node === extDrawer) return { backgroundColor: 'rgb(28, 35, 49)' };
      if (node?.style?.cssText?.includes('--SmartThemeBlurTintColor')) {
        return { backgroundColor: 'rgba(20, 24, 34, 0.22)' };
      }
      return { backgroundColor: '' };
    },
  };
  const glassRes = syncSurfaceOpacityGuard(mockGlassRoot);
  assert.equal(glassRes.applied, true, '毛玻璃色调透明度 0.22 时应自动启用实底保底');
  assert.equal(glassRes.resolved, 'rgba(28, 35, 49, 1)', '应精准采样原生已着色扩展面板同色系实底');
  assert.equal(doc.documentElement.style.getPropertyValue('--stm-surface-override'), 'rgba(28, 35, 49, 1)');

  // 切回正常不透明主题（如 0.92）应自动撤除覆写，零干预
  const mockOpaqueRoot = {
    document: doc,
    getComputedStyle(node) {
      if (node?.style?.cssText?.includes('--SmartThemeBlurTintColor')) {
        return { backgroundColor: 'rgba(248, 246, 242, 0.94)' };
      }
      return { backgroundColor: '' };
    },
  };
  const opaqueRes = syncSurfaceOpacityGuard(mockOpaqueRoot);
  assert.equal(opaqueRes.applied, false, '不透明主题不应强行覆写 --stm-surface');
  assert.equal(doc.documentElement.style.getPropertyValue('--stm-surface-override'), '');
  clearSurfaceOpacityGuard(mockOpaqueRoot);

  // 3. 安卓黑底状态栏 / TT 2.4 顶栏安全区去重护栏
  const { doc: docAndroid } = createMiniDomHarness();
  const bg1 = docAndroid.createElement('div');
  bg1.id = 'bg1';
  bg1.classList.add('tt-window-background');
  docAndroid.body.append(bg1);

  // 3a) TauriTavern 2.4：bg1 设了 top: -51px，即便 screenTop=0 也能识别视口已在状态栏之下
  const tt24Root = {
    document: docAndroid,
    innerHeight: 800,
    screen: { height: 851 },
    devicePixelRatio: 3,
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36' },
    getComputedStyle(node) {
      if (node === docAndroid.documentElement) {
        return { getPropertyValue: k => (k === '--tt-inset-top' ? '51px' : '') };
      }
      if (node === bg1) return { top: '-51px' };
      return { paddingTop: '51px', paddingBottom: '0px', height: '851px' };
    },
  };
  const res24 = syncTauriSafeAreaGuard(tt24Root);
  assert.equal(res24.applied, true, 'TT 2.4 负 top 壁纸应识别 WebView 已位于状态栏之下并清零重复安全区');
  assert.equal(res24.reason, 'tt-window-bg-pullup');
  assert.equal(docAndroid.documentElement.style.getPropertyValue('--stm-safe-top'), '0px');
  clearTauriSafeAreaGuard(tt24Root);

  // 3b) 安卓黑底状态栏（非沉浸，screen.height 851 - innerHeight 804 = 47px === safeTop）：清零重复安全区
  const { doc: docKarrisa } = createMiniDomHarness();
  const androidBlackBarRoot = {
    document: docKarrisa,
    innerHeight: 804,
    screen: { height: 851 },
    devicePixelRatio: 3,
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Xiaomi) AppleWebKit/537.36' },
    getComputedStyle(node) {
      if (node === docKarrisa.documentElement) return { getPropertyValue: () => '' };
      return { paddingTop: '47px', paddingBottom: '0px', height: '0px' };
    },
  };
  const resBlack = syncTauriSafeAreaGuard(androidBlackBarRoot);
  assert.equal(resBlack.applied, true, '安卓黑底状态栏已缩短视口高度时应消除伴侣顶栏重复留白');
  assert.equal(resBlack.reason, 'android-screen-deficit');
  assert.equal(docKarrisa.documentElement.style.getPropertyValue('--stm-safe-top'), '0px');

  // 3c) 真正沉浸式透明状态栏（WebView 铺满全屏 innerHeight === screen.height = 851）：必须保留 safeTop 避开刘海！
  const immersiveRoot = {
    document: docKarrisa,
    innerHeight: 851,
    screen: { height: 851 },
    devicePixelRatio: 3,
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Tauri)' },
    __TAURI__: {},
    getComputedStyle(node) {
      if (node === docKarrisa.documentElement) return { getPropertyValue: () => '' };
      return { paddingTop: '47px', paddingBottom: '0px', height: '851px' };
    },
  };
  const resImm = syncTauriSafeAreaGuard(immersiveRoot);
  assert.equal(resImm.applied, false, '真正沉浸式透明状态栏下必须保留 --stm-safe-top 防止顶栏撞上系统时间');
  assert.equal(docKarrisa.documentElement.style.getPropertyValue('--stm-safe-top'), '');
});

test('v0.9.19 input-helper protection inside #qr--bar & bookshelf independent toggle: 豁免输入助手快捷标点条 + 配套增强独立开关角色书架首页', async () => {
  const { discoverInputClutterItems } = await import('../src/shell/float-capsule.js');
  const { doc } = createMiniDomHarness();

  // 1. 复现 Mooooooon/st-input-helper 真实结构：#input_helper_toolbar 挂在 #qr--bar 内部，且与普通 QR 按钮同级
  const sendForm = doc.createElement('form');
  sendForm.id = 'send_form';
  const qrBar = doc.createElement('div');
  qrBar.id = 'qr--bar';

  const qrGroup = doc.createElement('div');
  qrGroup.classList.add('qr--buttons');
  const normalQrBtn = doc.createElement('div');
  normalQrBtn.classList.add('qr--button', 'menu_button');
  normalQrBtn.textContent = '猫猫的猫';
  qrGroup.append(normalQrBtn);

  const ihToolbar = doc.createElement('div');
  ihToolbar.id = 'input_helper_toolbar';
  ihToolbar.classList.add('qr--buttons', 'qr--color');
  for (const [id, text, title] of [
    ['input_asterisk_btn', '**', '插入双星号'],
    ['input_quotes_btn', '""', '插入双引号'],
    ['input_newline_btn', '⏎', '移动到行末并插入换行'],
  ]) {
    const b = doc.createElement('button');
    b.id = id;
    b.classList.add('qr--button', 'menu_button', 'interactable');
    b.title = title;
    b.textContent = text;
    ihToolbar.append(b);
  }

  qrBar.append(qrGroup, ihToolbar);
  sendForm.append(qrBar);
  doc.body.append(sendForm);

  const res = discoverInputClutterItems(doc);
  assert.equal(res.hostNodes.includes(qrBar), false, '含 #input_helper_toolbar 时严禁整块隐藏外层 #qr--bar');
  assert.equal(res.hostNodes.includes(ihToolbar), false, '严禁隐藏输入助手 #input_helper_toolbar');
  assert.equal(res.hostNodes.includes(qrGroup), true, '同级常规 QR 按钮组仍应正常隐藏收纳');
  assert.equal(res.items.length, 1, '收纳仓只应包含常规 QR 按钮，不含任何输入助手标点');
  assert.equal(res.items[0].label, '猫猫的猫');

  // 2. 验证设置中心「配套增强」提供「角色书架首页」独立开关，关闭后保留伴侣其余全部功能
  const prevDoc = globalThis.document;
  globalThis.document = doc;
  try {
    const ctx = {
      characterId: undefined,
      characters: [],
      extensionSettings: {
        st_mate: { shellEnabled: true, modules: { bookshelf: true, reader: true } },
        jingdu_bookshelf: { enabled: true },
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const moduleBridge = createModuleBridge({ root: globalThis, getContext: () => ctx, store });
    const dialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge,
      onToggleShell() {},
    });
    dialog.open('components');
    const dialogEl = doc.getElementById('stm-settings-dialog');
    const bookshelfCard = dialogEl
      .querySelectorAll('.stm-switch-card')
      .find(card => /角色卡展示首页/.test(card.querySelector('.stm-switch-title')?.textContent || ''));
    assert.ok(bookshelfCard, '伴侣设置「配套组件」应展示「角色卡展示首页」独立开关');
    const checkbox = bookshelfCard.querySelector('input');
    assert.equal(checkbox.checked, true);
    checkbox.checked = false;
    checkbox.dispatchEvent({ type: 'change' });
    await new Promise(r => setTimeout(r, 20));
    assert.equal(store.get().modules.bookshelf, false, '关闭书架开关应更新 modules.bookshelf 为 false');
    assert.equal(store.get().shellEnabled, true, '关闭书架首页绝不影响伴侣总开关与排版等其他功能');
    assert.equal(ctx.extensionSettings.jingdu_bookshelf.enabled, false, '应同步关闭角色书架扩展配置');
    dialog.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.9.20 index.js full-boot smoke test: 非 Tauri 普通手机/桌面浏览器导入 index.js 并完整 enable()/disable() 零 ReferenceError', async () => {
  const { doc } = createMiniDomHarness();
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevST = globalThis.SillyTavern;
  const prevComputed = globalThis.getComputedStyle;
  const prevRuntime = globalThis[STM_RUNTIME_KEY];
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  const topBar = doc.createElement('div');
  topBar.id = 'top-bar';
  const holder = doc.createElement('div');
  holder.id = 'top-settings-holder';
  topBar.append(holder);
  const sheld = doc.createElement('div');
  sheld.id = 'sheld';
  const chat = doc.createElement('div');
  chat.id = 'chat';
  sheld.append(chat);
  doc.body.append(topBar, sheld);

  const mockCtx = {
    characterId: undefined,
    characters: [],
    extensionSettings: {
      st_mate: { shellEnabled: true, topbarMode: 'native', welcomeGuideDismissed: true },
    },
    eventSource: {
      on() {},
      removeListener() {},
    },
    event_types: {
      APP_READY: 'app_ready',
      CHAT_CHANGED: 'chat_changed',
      SETTINGS_UPDATED: 'settings_updated',
    },
    saveSettingsDebounced() {},
  };

  globalThis.document = doc;
  globalThis.window = globalThis;
  globalThis.SillyTavern = { getContext: () => mockCtx };
  globalThis.getComputedStyle = () => ({
    backgroundColor: 'rgba(24, 24, 28, 0.92)',
    paddingTop: '0px',
    paddingBottom: '0px',
    height: '0px',
    getPropertyValue: () => '',
  });
  delete globalThis[STM_RUNTIME_KEY];

  try {
    const mod = await import('../index.js?smoke=1');
    assert.equal(typeof mod.onEnable, 'function');
    assert.equal(typeof mod.onDisable, 'function');
    assert.ok(globalThis[STM_RUNTIME_KEY], '非 Tauri 浏览器导入 index.js 后必须零报错完成 runtime 挂载');
    await new Promise(r => setTimeout(r, 30));
    mod.onDisable();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.SillyTavern = prevST;
    globalThis.getComputedStyle = prevComputed;
    if (prevRuntime === undefined) delete globalThis[STM_RUNTIME_KEY];
    else globalThis[STM_RUNTIME_KEY] = prevRuntime;
    if (prevNavDesc) {
      try {
        Object.defineProperty(globalThis, 'navigator', prevNavDesc);
      } catch {
        // ignore read-only navigator
      }
    }
  }
});

test('v0.9.21 home composer --bottomFormBlockSize guard & 美化-反色 data-th-color-preserve compat', async () => {
  // 1. 校验 style.css 仅在 .stm-hide-home-composer 态压平 --bottomFormBlockSize，不伤及显示底栏时的三横/魔法棒宽度
  const cssPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'style.css');
  const cssText = fs.readFileSync(cssPath, 'utf8');
  assert.match(
    cssText,
    /body\.stm-shell-active\.stm-home-cloak\.stm-hide-home-composer\s*\{\s*--bottomFormBlockSize:\s*var\(--stm-safe-bottom\)\s*!important;/,
    '--bottomFormBlockSize 归零规则必须严格限定在 .stm-hide-home-composer 隐藏态，避免小猫毡等主题三横与魔法棒重叠',
  );
  assert.doesNotMatch(
    cssText,
    /body\.stm-shell-active\.stm-home-cloak\s*\{\s*--bottomFormBlockSize:/,
    '不得在无条件 stm-home-cloak 下压零 --bottomFormBlockSize',
  );

  // 2. 校验顶栏头像与角色档案立绘/名录图均挂上 data-th-color-preserve="1"，原生兼容美化-反色脚本
  const { doc } = createMiniDomHarness();
  const prevDoc = globalThis.document;
  globalThis.document = doc;
  try {
    const ctx = {
      characterId: 0,
      characters: [
        {
          name: '五条悟',
          avatar: 'gojo.png',
          description: '设定内容',
          data: { description: '设定内容' },
        },
      ],
      extensionSettings: { st_mate: { shellEnabled: true, topbarMode: 'rp' } },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const moduleBridge = createModuleBridge({ root: globalThis, getContext: () => ctx, store });
    const topbar = createTopbar({ getContext: () => ctx, store, moduleBridge });
    topbar.refresh();
    const topAvatar = doc.getElementById('stm-topbar')?.querySelector('.stm-topbar-avatar');
    assert.equal(
      topAvatar?.getAttribute?.('data-th-color-preserve'),
      '1',
      '伴侣顶栏头像应带 data-th-color-preserve="1" 保色标记',
    );
    topbar.destroy();

    const cwDock = createCharWorldDock({ getContext: () => ctx, store });
    cwDock.open('char');
    const portraitImg = doc.getElementById('stm-char-world-dock')?.querySelector('.stm-cw-portrait-img');
    assert.equal(
      portraitImg?.getAttribute?.('data-th-color-preserve'),
      '1',
      '角色档案立绘应带 data-th-color-preserve="1" 保色标记',
    );
    await new Promise(r => setTimeout(r, 20));
    cwDock.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('float capsule global tuck memory: 悬浮球全局跨角色记忆、旧分卡记录自动迁移与非标 ID 跨卡找回', async () => {
  // 1. 旧版按角色卡分存的记录在 normalizeSettings 时平滑合并入 __global__ 并去重
  const migrated = normalizeSettings({
    floatTuckedSelectors: {
      'char:alice.png': ['id:qqj-fab-host', 'shadow:id:bbs-app-host::sig:button|bbs-orb|'],
      'char:bob.png': ['id:qqj-fab-host', 'id:tmt-fab-host'],
    },
  });
  assert.deepEqual(migrated.floatTuckedSelectors, {
    __global__: [
      'id:qqj-fab-host',
      'shadow:id:bbs-app-host::sig:button|bbs-orb|',
      'id:tmt-fab-host',
    ],
  });

  // 2. 在角色 A 收纳悬浮球，切换到角色 B 后无需重收且依然自动隐藏；在角色 B 点放出后全局清除
  const prevDoc = globalThis.document;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  try {
    const { createFloatCapsule } = await import('../src/shell/float-capsule.js');
    const ctx = {
      characterId: 0,
      characters: [
        { name: '角色A', avatar: 'charA.png' },
        { name: '角色B', avatar: 'charB.png' },
      ],
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          floatCapsuleEnabled: true,
        },
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const globalFab = doc.createElement('button');
    globalFab.id = 'qqj-fab-host';
    globalFab.setAttribute('aria-label', '千千结');
    globalFab.style.position = 'fixed';
    globalFab.style.width = '48px';
    globalFab.style.height = '48px';
    globalFab.offsetWidth = 48;
    globalFab.offsetHeight = 48;
    globalFab.textContent = '结';
    doc.body.append(globalFab);

    // 额外放一个非标准尺寸的 sticky ID 球，模拟用户曾通过点选收纳存入 __global__
    const stickyBall = doc.createElement('div');
    stickyBall.id = 'custom-sticky-orb';
    stickyBall.style.position = 'sticky';
    stickyBall.style.width = '180px';
    stickyBall.style.height = '180px';
    stickyBall.offsetWidth = 180;
    stickyBall.offsetHeight = 180;
    stickyBall.textContent = '粘球';
    doc.body.append(stickyBall);

    const capsule = createFloatCapsule({
      root: win,
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
    });
    capsule.refresh();

    // 在角色 A 通过收纳仓一键收起「千千结」，并模拟之前点选收纳了 stickyBall
    const capNode = doc.getElementById('stm-float-capsule');
    capNode.querySelector('.stm-float-bag').click();
    capNode.querySelector('.stm-float-absorb-btn').click();
    store.update({
      floatTuckedSelectors: {
        __global__: [...(store.get().floatTuckedSelectors.__global__ || []), 'id:custom-sticky-orb'],
      },
    });
    capsule.refresh();

    assert.equal(globalFab.dataset?.stmClutterHidden, '1', '角色 A 下千千结被收起');
    assert.equal(stickyBall.dataset?.stmClutterHidden, '1', '非标准定位但有持久化 ID 的球也能被定向找回收起');
    assert.deepEqual(store.get().floatTuckedSelectors.__global__, [
      'id:qqj-fab-host',
      'id:custom-sticky-orb',
    ]);

    // 切换至角色 B 并刷新
    ctx.characterId = 1;
    capsule.refresh();
    assert.equal(globalFab.dataset?.stmClutterHidden, '1', '切换到角色 B 后全局插件球依然保持收纳，无需重收');
    assert.equal(stickyBall.dataset?.stmClutterHidden, '1', '切换到角色 B 后非标 ID 球依然保持收纳');

    // 在角色 B 放出千千结，确认全局记录同步清除且两张卡都不再隐藏
    capsule.open();
    const releaseBtns = capNode.querySelectorAll('.stm-float-item-release');
    releaseBtns[0].click();
    assert.equal(globalFab.dataset?.stmClutterHidden, undefined, '在角色 B 点放出后立即恢复显示');
    assert.deepEqual(store.get().floatTuckedSelectors.__global__, ['id:custom-sticky-orb']);

    ctx.characterId = 0;
    capsule.refresh();
    assert.equal(globalFab.dataset?.stmClutterHidden, undefined, '切回角色 A 后已放出的球不会幽灵重藏');

    capsule.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('companion uiTheme selector & light-tone clarity: 伴侣面板独立配色四档切换、浅色美化自动感知与无损清理', async () => {
  const prevDoc = globalThis.document;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;

  // 1. 纯推导校验：follow / dark / light / custom（浅底与深底自动推导明暗基调）
  assert.equal(buildCompanionUiThemeTokens({ mode: 'follow' }).active, false);
  const darkTokens = buildCompanionUiThemeTokens({ mode: 'dark' });
  assert.equal(darkTokens.active, true);
  assert.equal(darkTokens.tone, 'dark');
  assert.ok(darkTokens.vars['--stm-surface'].startsWith('rgba('));

  const lightTokens = buildCompanionUiThemeTokens({ mode: 'light' });
  assert.equal(lightTokens.active, true);
  assert.equal(lightTokens.tone, 'light');
  assert.equal(lightTokens.vars['--stm-card-bg'], '#ffffff');

  const customLight = buildCompanionUiThemeTokens({
    mode: 'custom',
    surfaceColor: '#f3ede5',
    textColor: '#362d27',
    accentColor: '#986954',
  });
  assert.equal(customLight.tone, 'light', '自定义浅底色应自动标记 light 基调');
  assert.equal(customLight.vars['--stm-ink'], '#362d27');
  assert.equal(customLight.vars['--stm-accent'], '#986954');

  // 2. 跟随浅色美化主题时，syncSurfaceOpacityGuard 自动探测并打上 data-stm-ui-tone="light"
  const lightWin = {
    ...win,
    document: doc,
    getComputedStyle: node => {
      if (node === doc.documentElement) {
        return { getPropertyValue: () => '' };
      }
      return {
        backgroundColor: 'rgba(244, 246, 250, 0.94)',
        getPropertyValue: () => '',
      };
    },
  };
  const followRes = syncSurfaceOpacityGuard(lightWin);
  assert.equal(followRes.applied, false);
  assert.equal(doc.documentElement.dataset.stmUiTone, 'light', '跟随浅色美化时自动识别为浅色基调');

  // 3. 切至默认深色后写入独立 CSS 变量并让透明护栏礼让；再在设置弹窗验证交互切换与自定义取色
  const ctx = {
    extensionSettings: { st_mate: { shellEnabled: true } },
    saveSettingsDebounced() {},
  };
  const store = createSettingsStore({ getContext: () => ctx });
  store.hydrate();
  const moduleBridge = createModuleBridge({ root: globalThis, getContext: () => ctx, store });

  const dlg = createSettingsDialog({
    getContext: () => ctx,
    store,
    moduleBridge,
    onToggleShell: () => {},
  });

  try {
    dlg.open('settings');
    const dialogEl = doc.getElementById('stm-settings-dialog');
    const segBtns = dialogEl.querySelectorAll('.stm-ui-theme-seg-btn');
    const followBtn = segBtns.find(b => b.dataset.uiThemeMode === 'follow');
    const darkBtn = segBtns.find(b => b.dataset.uiThemeMode === 'dark');
    const lightBtn = segBtns.find(b => b.dataset.uiThemeMode === 'light');
    const customBtn = segBtns.find(b => b.dataset.uiThemeMode === 'custom');
    assert.ok(followBtn && darkBtn && lightBtn && customBtn, '设置页渲染四合一配色胶囊');
    assert.equal(followBtn.classList.contains('is-active'), true, '默认选中「跟随」');

    darkBtn.click();
    assert.equal(store.get().uiTheme.mode, 'dark');
    assert.equal(doc.documentElement.dataset.stmUiTheme, 'dark');
    assert.equal(doc.documentElement.dataset.stmUiTone, 'dark');
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-ink'), '#eef0f5');

    // 独立配色激活期间，syncSurfaceOpacityGuard 不得覆盖 data-stm-ui-tone
    syncSurfaceOpacityGuard(lightWin);
    assert.equal(doc.documentElement.dataset.stmUiTone, 'dark', '独立配色开启时透明护栏礼让不串色');

    dialogEl.querySelectorAll('.stm-ui-theme-seg-btn').find(b => b.dataset.uiThemeMode === 'light').click();
    assert.equal(store.get().uiTheme.mode, 'light');
    assert.equal(doc.documentElement.dataset.stmUiTone, 'light');
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-ink'), '#23262e');

    dialogEl.querySelectorAll('.stm-ui-theme-seg-btn').find(b => b.dataset.uiThemeMode === 'follow').click();
    assert.equal(store.get().uiTheme.mode, 'follow');
    assert.equal(doc.documentElement.dataset.stmUiTheme, undefined, '切回「跟随」时交还给酒馆美化主题');

    dialogEl.querySelectorAll('.stm-ui-theme-seg-btn').find(b => b.dataset.uiThemeMode === 'custom').click();
    assert.equal(store.get().uiTheme.mode, 'custom');
    const teaRecipe = dialogEl
      .querySelectorAll('.stm-ui-theme-recipe-btn')
      .find(b => b.dataset.uiThemeRecipe === 'tea');
    assert.ok(teaRecipe, '选中自定义模式后展开快捷套用色板');
    teaRecipe.click();
    assert.equal(store.get().uiTheme.surfaceColor, '#f3ede5');
    assert.equal(store.get().uiTheme.accentColor, '#986954');
    assert.equal(doc.documentElement.dataset.stmUiTone, 'light');

    const surfInput = dialogEl
      .querySelectorAll('.stm-ui-theme-color-input')
      .find(el => el.dataset.uiThemeSlot === 'surfaceColor');
    assert.ok(surfInput, '自定义模式展示底色/文字/强调色取色控件');
    surfInput.value = '#182026';
    surfInput.dispatchEvent({ type: 'input' });
    assert.equal(store.get().uiTheme.surfaceColor, '#182026');
    assert.equal(doc.documentElement.dataset.stmUiTone, 'dark', '自定义取色切回深底时实时同步明暗基调');

    clearCompanionUiTheme(globalThis);
    assert.equal(doc.documentElement.dataset.stmUiTheme, undefined, '停用清理后无残留属性');
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-surface'), '', '停用清理后无残留变量');
  } finally {
    dlg.destroy();
    clearCompanionUiTheme(globalThis);
    clearSurfaceOpacityGuard(globalThis);
    globalThis.document = prevDoc;
  }
});

test('preset/api/reader docks anti-scroll-reset guard: 高频 SETTINGS_UPDATED 下零重建不弹顶、按住滑块拖动不脱手', async () => {
  const prevDoc = globalThis.document;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  const presetNames = Array.from({ length: 18 }, (_, i) => `未定预设 v${i + 1}`);
  const presetSelect = doc.createElement('select');
  presetSelect.id = 'settings_preset_openai';
  for (const name of presetNames) {
    const opt = doc.createElement('option');
    opt.value = name;
    opt.textContent = name;
    presetSelect.append(opt);
  }
  presetSelect.value = presetNames[0];
  doc.body.append(presetSelect);

  let activeName = presetNames[0];
  const ctx = {
    characterId: 0,
    characters: [{ name: '测试角色', avatar: 'test.png' }],
    chatCompletionSettings: {
      openai_max_context: 65536,
      openai_max_tokens: 4096,
      temperature: 1,
      stream_openai: true,
      prompts: [{ identifier: 'main', name: '主提示词', content: '测试内容' }],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
    },
    getPresetManager: () => ({
      getSelectedPresetName: () => activeName,
      getPresetList: () => ({ preset_names: Object.fromEntries(presetNames.map((n, i) => [n, i])) }),
      getCompletionPresetByName: n => ({ name: n }),
    }),
    extensionSettings: {
      st_mate: {
        shellEnabled: true,
        modules: { presets: true, api: true, reader: true },
        apiStudio: {
          activeStationId: 'st1',
          stations: [
            {
              id: 'st1',
              name: '主站',
              source: 'custom',
              url: 'https://example.com/v1',
              model: 'gpt-4o',
              cachedModels: ['gpt-4o', 'claude-3-7'],
            },
          ],
        },
      },
    },
    saveSettingsDebounced() {},
  };

  const store = createSettingsStore({ getContext: () => ctx });
  store.hydrate();

  const presetDock = createPresetDock({ getContext: () => ctx, store });
  const apiDock = createApiDock({ getContext: () => ctx, store });
  const readerDock = createReaderDock({ getContext: () => ctx, store });

  try {
    // 1. 预设馆：滚动列表后在未聚焦搜索框状态下连续触发 refresh()，DOM 不被重建且 scrollTop 纹丝不动
    presetDock.open();
    const pDockEl = doc.getElementById('stm-preset-dock');
    const pBodyEl = pDockEl.querySelector('.stm-preset-dock-body');
    const pListEl = pDockEl.querySelector('.stm-preset-list');
    assert.ok(pBodyEl && pListEl, '预设馆渲染主体与预设滚动列表');

    pBodyEl.scrollTop = 95;
    pListEl.scrollTop = 148;
    doc.activeElement = doc.body; // 模拟搜索框已失焦

    for (let i = 0; i < 5; i += 1) {
      presetDock.refresh();
    }
    assert.equal(
      pDockEl.querySelector('.stm-preset-list'),
      pListEl,
      '状态签名未变时 refresh() 绝不销毁重建 .stm-preset-list，彻底杜绝滑块脱手弹顶',
    );
    assert.equal(pListEl.scrollTop, 148, '预设列表 scrollTop 完整保持在 148');
    assert.equal(pBodyEl.scrollTop, 95, '面板主体 scrollTop 完整保持在 95');

    // 2. 模拟用户正按住滑块（pointerdown 在面板内）期间外部预设名变更：暂缓重建，松手后才补刷并保留滚动位
    doc.dispatchEvent({ type: 'pointerdown', target: pListEl });
    activeName = presetNames[1];
    presetSelect.value = activeName;
    presetDock.refresh();
    assert.equal(
      pDockEl.querySelector('.stm-preset-list'),
      pListEl,
      '按住滑块期间即便外部预设变更也不得强行销毁 DOM 打断拖动',
    );

    doc.dispatchEvent({ type: 'pointerup', target: pListEl });
    await new Promise(r => setTimeout(r, 25));
    const refreshedListEl = pDockEl.querySelector('.stm-preset-list');
    assert.equal(refreshedListEl.scrollTop, 148, '松手补刷后依然完整恢复预设列表滚动位');
    assert.equal(pBodyEl.scrollTop, 95, '松手补刷后依然完整恢复主体滚动位');
    presetDock.close();

    // 3. API 工作台与 Aa 排版抽屉：外部无关 refresh() 零重建、scrollTop 不回顶
    apiDock.open();
    const aDockEl = doc.getElementById('stm-api-dock');
    const aBodyEl = aDockEl.querySelector('.stm-api-dock-body');
    const aFirstChild = aBodyEl.children[0];
    aBodyEl.scrollTop = 120;
    apiDock.refresh();
    assert.equal(aBodyEl.children[0], aFirstChild, 'API 工作台状态未变时零重建');
    assert.equal(aBodyEl.scrollTop, 120, 'API 工作台 scrollTop 完整保持');
    apiDock.close();

    readerDock.open();
    const rDockEl = doc.getElementById('stm-reader-dock');
    const rBodyEl = rDockEl.querySelector('.stm-dock-body');
    const rFirstChild = rBodyEl.children[0];
    rBodyEl.scrollTop = 88;
    readerDock.refresh();
    assert.equal(rBodyEl.children[0], rFirstChild, 'Aa 排版抽屉状态未变时零重建');
    assert.equal(rBodyEl.scrollTop, 88, 'Aa 排版抽屉 scrollTop 完整保持');
    readerDock.close();
  } finally {
    presetDock.destroy();
    apiDock.destroy();
    readerDock.destroy();
    globalThis.document = prevDoc;
  }
});

test('bookshelf appearance customization: 书架外观归一化与伴侣「角色书架设置」二级页双向联动', async () => {
  const { DEFAULT_APPEARANCE, normalizeAppearance } = await import(
    '../../../plugins/yantai-bookshelf/core.js'
  );
  // 1. 书架外观默认值与非法值收敛校验
  assert.deepEqual(normalizeAppearance({}), DEFAULT_APPEARANCE);
  assert.deepEqual(
    normalizeAppearance({
      desktopCols: 5,
      mobileCols: 3,
      coverRatio: '1:1',
      cardRadius: 16,
      toolStyle: 'mini',
      showPin: false,
      showCrop: true,
      showGallery: true,
      showTags: false,
      showBottomBar: false,
    }),
    {
      desktopCols: 5,
      mobileCols: 3,
      coverRatio: '1:1',
      cardRadius: 16,
      toolStyle: 'mini',
      showPin: false,
      showFavorite: true,
      showCrop: true,
      showGallery: true,
      showSaveCount: true,
      showTags: false,
      showBottomBar: false,
      directOpenLatest: false,
    },
  );
  assert.equal(normalizeAppearance({ desktopCols: 99, mobileCols: 1, cardRadius: 7 }).desktopCols, 0);

  // 2. 伴侣设置中心「配套增强 -> 角色书架首页 [设置]」二级页联动控制注册表
  const prevDoc = globalThis.document;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  let curAppearance = { ...DEFAULT_APPEARANCE };
  const updateCalls = [];
  const ctx = {
    extensionSettings: {
      st_mate: { shellEnabled: true, modules: { bookshelf: true } },
      jingdu_bookshelf: { enabled: true, appearance: curAppearance },
    },
    saveSettingsDebounced() {},
  };
  const store = createSettingsStore({ getContext: () => ctx });
  store.hydrate();
  const moduleBridge = createModuleBridge({ root: globalThis, getContext: () => ctx, store });
  const registry = (globalThis[CONTROL_REGISTRY_KEY] = globalThis[CONTROL_REGISTRY_KEY] || {
    version: 1,
    modules: new Map(),
  });
  const prevBsHandle = registry.modules.get('yantai-bookshelf');
  registry.modules.set('yantai-bookshelf', {
    id: 'yantai-bookshelf',
    inspect: () => ({ installed: true, enabled: true, health: 'ok' }),
    getAppearance: () => ({ ...curAppearance }),
    updateAppearance: patch => {
      updateCalls.push(patch);
      curAppearance = patch === null ? { ...DEFAULT_APPEARANCE } : normalizeAppearance({ ...curAppearance, ...patch });
      return { ...curAppearance };
    },
    setEnabled: async v => v,
  });

  const dlg = createSettingsDialog({
    getContext: () => ctx,
    store,
    moduleBridge,
    onToggleShell: () => {},
  });

  try {
    dlg.open('components');
    const dialogEl = doc.getElementById('stm-settings-dialog');
    // 在配套组件页找到「角色卡展示首页」行的「设置」按钮并进入二级页
    const bsCard = dialogEl
      .querySelectorAll('.stm-switch-card')
      .find(c => c.querySelector('.stm-switch-title')?.textContent === '角色卡展示首页');
    assert.ok(bsCard, '配套组件页存在角色卡展示首页卡片');
    const settingsBtn = bsCard.querySelector('.stm-row-inline-btn');
    assert.equal(settingsBtn?.textContent, '设置', '角色书架首页启用时展示「设置」按钮');

    settingsBtn.click();
    assert.equal(
      dialogEl.querySelector('.stm-subview-title')?.textContent,
      '角色书架设置',
      '点击设置按钮进入「角色书架设置」二级页',
    );

    // 切换手机 3 列、电脑 5 列、1:1 方形、极简无底
    dialogEl.querySelectorAll('.stm-bs-pill').find(b => b.dataset.bsKey === 'mobileCols' && b.dataset.bsVal === '3').click();
    dialogEl.querySelectorAll('.stm-bs-pill').find(b => b.dataset.bsKey === 'desktopCols' && b.dataset.bsVal === '5').click();
    dialogEl.querySelectorAll('.stm-bs-pill').find(b => b.dataset.bsKey === 'coverRatio' && b.dataset.bsVal === '1:1').click();
    dialogEl.querySelectorAll('.stm-bs-pill').find(b => b.dataset.bsKey === 'toolStyle' && b.dataset.bsVal === 'bare').click();

    assert.equal(curAppearance.mobileCols, 3);
    assert.equal(curAppearance.desktopCols, 5);
    assert.equal(curAppearance.coverRatio, '1:1');
    assert.equal(curAppearance.toolStyle, 'bare');

    // 开启「调整封面（裁剪焦点）」与「多封面图库与轮换」开关
    const cropCard = dialogEl
      .querySelectorAll('.stm-switch-card')
      .find(c => (c.querySelector('.stm-switch-title')?.textContent || '').includes('调整封面'));
    const cropInput = cropCard.querySelector('.stm-switch-input');
    cropInput.checked = true;
    cropInput.dispatchEvent({ type: 'change' });

    const galCard = dialogEl
      .querySelectorAll('.stm-switch-card')
      .find(c => (c.querySelector('.stm-switch-title')?.textContent || '').includes('多封面图库'));
    const galInput = galCard.querySelector('.stm-switch-input');
    galInput.checked = true;
    galInput.dispatchEvent({ type: 'change' });

    assert.equal(curAppearance.showCrop, true);
    assert.equal(curAppearance.showGallery, true);

    // 点击顶部「恢复默认」一键还原全部外观配置
    const resetBtn = dialogEl.querySelector('.stm-bs-reset-btn');
    assert.ok(resetBtn, '有自定义项时展示恢复默认按钮');
    resetBtn.click();
    assert.deepEqual(curAppearance, DEFAULT_APPEARANCE, '点击恢复默认完整还原书架全部默认外观');
    assert.ok(updateCalls.length >= 7);
  } finally {
    dlg.destroy();
    if (prevBsHandle) registry.modules.set('yantai-bookshelf', prevBsHandle);
    else registry.modules.delete('yantai-bookshelf');
    globalThis.document = prevDoc;
  }
});

test('preset prompt groups follow real prompt_order & Scheme A clean header: 按真实发送顺序就地交错排布分组与未分组条目', async () => {
  const {
    readPresetPromptGroups,
    movePresetPromptGroupOrder,
  } = await import('../src/modules/preset-backend.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    // 复现真实社区重型预设（如万象/幻象/哭包）：柏宝箱 groups[].order 是建组先后（「尾部」order=0 竟在「头部」order=2 之前），
    // 且分组之间穿插未分组分隔条/占位槽。
    const oai = {
      preset_settings_openai: '万象测试预设',
      prompts: [
        { identifier: 'u_top', name: '顶部未分组', role: 'system', content: 'u0' },
        { identifier: 'h1', name: '头部一', role: 'system', content: 'h1' },
        { identifier: 'h2', name: '头部二', role: 'system', content: 'h2' },
        { identifier: 'u_mid', name: '中间分隔条', role: 'system', content: 'um' },
        { identifier: 'm1', name: '材料一', role: 'system', content: 'm1' },
        { identifier: 'm2', name: '材料二', role: 'system', content: 'm2' },
        { identifier: 't1', name: '尾部一', role: 'system', content: 't1' },
        { identifier: 't2', name: '尾部二', role: 'system', content: 't2' },
        { identifier: 'u_end', name: '末尾未分组', role: 'system', content: 'ue' },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'u_top', enabled: true },
            { identifier: 'h1', enabled: true },
            { identifier: 'h2', enabled: false },
            { identifier: 'u_mid', enabled: true },
            { identifier: 'm1', enabled: true },
            { identifier: 'm2', enabled: true },
            { identifier: 't1', enabled: false },
            { identifier: 't2', enabled: true },
            { identifier: 'u_end', enabled: true },
          ],
        },
      ],
      extensions: {
        baibaiToolkit: {
          presetPromptGroups: {
            groups: [
              { id: 'g_tail', name: '尾部', order: 0, collapsed: true, enabled: true },
              { id: 'g_mid', name: '材料区', order: 1, collapsed: true, enabled: true },
              { id: 'g_head', name: '头部', order: 2, collapsed: true, enabled: true },
              { id: 'g_empty', name: '空分组', order: 3, collapsed: false, enabled: true },
            ],
            prompts: {
              h1: { groupId: 'g_head' },
              h2: { groupId: 'g_head' },
              m1: { groupId: 'g_mid' },
              m2: { groupId: 'g_mid' },
              t1: { groupId: 'g_tail' },
              t2: { groupId: 'g_tail' },
            },
          },
        },
      },
    };

    // 1. readPresetPromptGroups 必须严格按 prompt_order 锚定排序：头部 -> 材料区 -> 尾部 -> 空分组
    const state = readPresetPromptGroups(oai);
    assert.deepEqual(
      state.groups.map(g => g.name),
      ['头部', '材料区', '尾部', '空分组'],
      '分组必须按组内首条成员在 prompt_order 中的真实发送位置排序，空分组在末尾',
    );

    // 2. Preset Dock DOM 必须按真实发送顺序就地交错渲染：顶部未分组 -> 头部组 -> 中间分隔条 -> 材料区组 -> 尾部组 -> 末尾未分组 -> 空分组
    const ctx = {
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'c1.png', name: '清砚', data: { extensions: {} } }],
      chat: [{ is_user: false, mes: '开场' }],
      chatMetadata: {},
      extensionSettings: { st_mate: {} },
      chatCompletionSettings: oai,
      saveSettingsDebounced() {},
      getPresetManager: () => ({
        getPresetList: () => ({ presets: [oai], preset_names: { 万象测试预设: 0 } }),
        getSelectedPresetName: () => '万象测试预设',
      }),
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const dock = createPresetDock({ getContext: () => ctx, store });
    dock.open();
    const dockEl = doc.getElementById('stm-preset-dock');
    const promptListEl = dockEl.querySelector('.stm-prompt-list');

    const childSummary = promptListEl.children.map(child => {
      if (child.classList.contains('stm-entry-group-section')) {
        return `G:${child.querySelector('.stm-entry-group-title')?.textContent}`;
      }
      if (child.classList.contains('stm-prompt-card')) {
        return `P:${child.querySelector('.stm-prompt-name')?.textContent}`;
      }
      return child.className;
    });
    assert.deepEqual(
      childSummary,
      ['P:顶部未分组', 'G:头部', 'P:中间分隔条', 'G:材料区', 'G:尾部', 'P:末尾未分组', 'G:空分组'],
      '分组与未分组条目必须严格沿 prompt_order 发送顺序就地交错呈现',
    );

    // 3. 方案 A：日常浏览态隐藏分组行上的 ↑ ↓ 改名 解散，点开顶部「分组」管理态后再显示
    assert.equal(
      dockEl.querySelectorAll('.stm-entry-group-actions').length,
      0,
      '未进入分组管理态时，分组行只保留总开关/名称/计数，隐藏管理按钮防误触',
    );
    dockEl.querySelector('.stm-prompt-group-btn').click();
    assert.equal(
      dockEl.querySelectorAll('.stm-entry-group-actions').length,
      4,
      '点开「分组」进入整理态后展示各组 ↑ ↓ 改名 解散操作区',
    );
    dock.destroy();

    // 4. 点上移/下移同步带动该组条目在 prompt_order 中整体移动，保证显示与真实发送顺序始终一致
    assert.equal(movePresetPromptGroupOrder(oai, 'g_tail', 'up'), true);
    assert.deepEqual(
      oai.prompt_order[0].order.map(x => x.identifier),
      ['u_top', 'h1', 'h2', 'u_mid', 't1', 't2', 'm1', 'm2', 'u_end'],
      '分组上移同步将该组全部成员整体移到相邻前一组之前',
    );
    assert.deepEqual(
      readPresetPromptGroups(oai).groups.map(g => g.name),
      ['头部', '尾部', '材料区', '空分组'],
    );

    // 5. 第三方 entryGrouping 乱序声明（底部排在顶部前）同样按 prompt_order 真实位置排布
    const egOai = {
      prompts: structuredClone(oai.prompts),
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'h1', enabled: true },
            { identifier: 'm1', enabled: true },
            { identifier: 't1', enabled: true },
          ],
        },
      ],
      extensions: {
        entryGrouping: [
          { id: 'eg_tail', name: '底部', memberIdentifiers: ['t1'] },
          { id: 'eg_head', name: '顶部', memberIdentifiers: ['h1'] },
        ],
      },
    };
    assert.deepEqual(
      readPresetPromptGroups(egOai).groups.map(g => g.name),
      ['顶部', '底部'],
      'entryGrouping 乱序数组也应按真实发送位置排布',
    );
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('preset-transfer worldbook grouping compat: 兼容预设转移工具书本分组（v4 flat+自动绑定组+localStorage兜底）与书内区间条目分组', async () => {
  const {
    readPresetTransferWorldbookGroups,
    readWorldInfoEntryGroups,
    renameWorldInfoEntryGroup,
    deleteWorldInfoEntryGroup,
    setWorldInfoEntryGroupEnabled,
  } = await import('../src/modules/char-world-backend.js');
  const { createCharWorldDock } = await import('../src/modules/char-world-dock.js');

  // 1. 书本层级分组：v4 flat.order 交错顺序 + 动态绑定/未绑定组 + localStorage 兜底
  const worldNames = ['通用文风书', '单本杂记', '角色专属书', '闲置古风书', '常用世界观'];
  const ctx = {
    characterId: 0,
    characters: [
      { name: '沈怀舟', avatar: 'shz.png', data: { extensions: { world: '角色专属书' } } },
    ],
    extensionSettings: {
      st_mate: { shellEnabled: true, modules: { worldBook: true, charCard: true } },
      world_info: { globalSelect: ['通用文风书'] },
      presetTransfer: {
        worldbookGroupingState: {
          version: 4,
          prefs: {
            titles: { bound: '已绑定角色', unbound: '未绑定角色' },
            enabled: { bound: true, unbound: true },
          },
          flat: {
            order: ['g:常用组合', 'w:单本杂记', 'g:已绑定角色', 'g:未绑定角色'],
            groups: {
              常用组合: ['通用文风书', '常用世界观'],
            },
          },
        },
      },
    },
    worldInfo: { globalSelect: ['通用文风书'] },
    saveSettingsDebounced() {},
  };

  const parsedBooks = readPresetTransferWorldbookGroups({
    getContext: () => ctx,
    worldNames,
  });
  assert.equal(parsedBooks.available, true);
  assert.deepEqual(
    parsedBooks.items.map(it => (it.type === 'group' ? `g:${it.name}` : `w:${it.name}`)),
    ['g:常用组合', 'g:已绑定角色', 'g:未绑定角色'],
    '自动绑定与未绑定组均开启时，未手动归组的书应按绑定状态自动收入对应动态组',
  );
  assert.deepEqual(parsedBooks.items[0].books, ['通用文风书', '常用世界观']);
  assert.deepEqual(parsedBooks.items[1].books, ['角色专属书']);
  assert.deepEqual(parsedBooks.items[2].books, ['单本杂记', '闲置古风书']);

  // 关闭未绑定自动组时，未归组单本严格按 flat.order（w:单本杂记）与分组交错排布
  const ctxInterleaved = {
    ...ctx,
    extensionSettings: structuredClone(ctx.extensionSettings),
  };
  ctxInterleaved.extensionSettings.presetTransfer.worldbookGroupingState.prefs.enabled.unbound = false;
  const interleavedBooks = readPresetTransferWorldbookGroups({
    getContext: () => ctxInterleaved,
    worldNames,
  });
  assert.deepEqual(
    interleavedBooks.items.map(it => (it.type === 'group' ? `g:${it.name}` : `w:${it.name}`)),
    ['g:常用组合', 'w:单本杂记', 'g:已绑定角色', 'w:闲置古风书'],
    '关闭未绑定自动组时应按 flat.order 就地交错呈现单本世界书与分组',
  );

  // localStorage 兜底读取
  const fallbackStore = {
    getItem: key =>
      key === 'preset-transfer-worldbook-batch-groups-v1'
        ? JSON.stringify({
            version: 4,
            prefs: { enabled: { bound: false, unbound: false } },
            flat: { order: ['g:收藏书架'], groups: { 收藏书架: ['单本杂记'] } },
          })
        : null,
  };
  const fallbackParsed = readPresetTransferWorldbookGroups({
    getContext: () => ({ extensionSettings: {} }),
    worldNames,
    storage: fallbackStore,
  });
  assert.equal(fallbackParsed.available, true);
  assert.equal(fallbackParsed.groups[0].name, '收藏书架');
  assert.deepEqual(fallbackParsed.groups[0].books, ['单本杂记']);

  // 2. 书内条目区间分组：bookData.extensions.presetTransfer.worldbookEntryGrouping
  const ptBookData = {
    entries: {
      0: { uid: 0, displayIndex: 0, comment: '序言条目', key: [], content: '零号', constant: true, disable: false },
      1: { uid: 1, displayIndex: 1, comment: '世界观一', key: ['地理'], content: '一号', constant: false, disable: false },
      2: { uid: 2, displayIndex: 2, comment: '世界观二', key: ['历史'], content: '二号', constant: false, disable: false },
      3: { uid: 3, displayIndex: 3, comment: '夹心未分组', key: [], content: '三号', constant: true, disable: false },
      4: { uid: 4, displayIndex: 4, comment: '角色设定甲', key: ['甲'], content: '四号', constant: false, disable: false },
      5: { uid: 5, displayIndex: 5, comment: '角色设定乙', key: ['乙'], content: '五号', constant: false, disable: false },
    },
    extensions: {
      presetTransfer: {
        worldbookEntryGrouping: [
          { id: 'pt_g2', name: '人物区', startIndex: 4, endIndex: 5, mode: 'inclusive' },
          { id: 'pt_g1', name: '世界观区', startUid: '1', endUid: '2', mode: 'inclusive' },
        ],
      },
    },
  };

  const entryGroups = readWorldInfoEntryGroups(ptBookData);
  assert.equal(entryGroups.source, 'presetTransfer');
  assert.deepEqual(
    entryGroups.groups.map(g => g.name),
    ['世界观区', '人物区'],
    '书内区间分组应同时兼容 startUid/endUid 与旧版 startIndex/endIndex，并按世界书真实顺序排序',
  );
  assert.equal(entryGroups.entries['1'].groupId, 'pt_g1');
  assert.equal(entryGroups.entries['2'].groupId, 'pt_g1');
  assert.equal(entryGroups.entries['3'], undefined);
  assert.equal(entryGroups.entries['4'].groupId, 'pt_g2');
  assert.equal(entryGroups.entries['5'].groupId, 'pt_g2');

  // 整组总开关与改名/解散直接无损写回 presetTransfer，不篡改/不生成遮盖性的 stmEntryGroups
  setWorldInfoEntryGroupEnabled(ptBookData, 'pt_g1', false);
  assert.equal(ptBookData.entries[1].disable, true);
  assert.equal(ptBookData.entries[2].disable, true);
  assert.equal(ptBookData.extensions.stmEntryGroups, undefined, '开关 PT 组内条目绝不污染 stmEntryGroups');

  renameWorldInfoEntryGroup(ptBookData, 'pt_g1', '核心世界观');
  assert.equal(ptBookData.extensions.presetTransfer.worldbookEntryGrouping[1].name, '核心世界观');

  // 3. UI 端到端渲染：快速跳选 <optgroup> + 全部书库折叠组 + 书内就地交错渲染
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = {
    innerWidth: 1200,
    innerHeight: 820,
    document: doc,
    addEventListener() {},
    removeEventListener() {},
  };

  try {
    const wiSelect = doc.createElement('select');
    wiSelect.id = 'world_editor_select';
    for (const wName of worldNames) {
      const opt = doc.createElement('option');
      opt.value = wName;
      opt.textContent = wName;
      wiSelect.append(opt);
    }
    doc.body.append(wiSelect);

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    ctx.loadWorldInfo = async () => ptBookData;
    ctx.saveWorldInfo = async () => {};
    const cwDock = createCharWorldDock({
      getContext: () => ctx,
      store,
    });
    cwDock.open('world');
    await new Promise(r => setTimeout(r, 40));

    const cwEl = doc.getElementById('stm-char-world-dock');
    const jumpSelect = cwEl.querySelector('.stm-cw-book-jump-select');
    const optgroups = (jumpSelect?.children || []).filter(n => n.tagName === 'OPTGROUP');
    assert.ok(optgroups.length >= 2, '顶部快捷跳选世界书下拉应按 Preset Transfer 分组渲染 optgroup');

    // 打开「全部」书库，验证预设转移分组折叠区与分组/平铺切换
    const libBtn = cwEl
      .querySelectorAll('button')
      .find(b => b.classList?.contains?.('stm-cw-lib-btn') || /全部\s*\(/.test([b.textContent, ...(b.children || []).map(c => c.textContent)].join('')));
    assert.ok(libBtn);
    libBtn.click();

    const ptFolderHeads = cwEl.querySelectorAll('.stm-cw-pt-lib-group-head');
    assert.equal(ptFolderHeads.length, 3, '全部书库应呈现「常用组合 / 已绑定角色 / 未绑定角色」3 个折叠分组');
    assert.equal(cwEl.querySelectorAll('.stm-cw-pt-lib-group.is-open').length, 0, '书库折叠组默认清爽折叠');
    ptFolderHeads[0].click();
    assert.equal(cwEl.querySelectorAll('.stm-cw-pt-lib-group.is-open').length, 1, '点击分组头应展开组内世界书');

    // 验证书内条目列表按真实顺序就地交错渲染：未分组序言 -> 世界观组 -> 夹心未分组 -> 人物组
    const entryChildren = cwEl.querySelector('.stm-wi-entries-list')?.children || [];
    const childKinds = entryChildren.map(node =>
      node.classList.contains('stm-entry-group-section')
        ? `group:${node.querySelector('.stm-entry-group-title')?.textContent}`
        : `entry:${node.querySelector('.stm-wi-entry-title')?.textContent}`,
    );
    assert.deepEqual(
      childKinds,
      ['entry:序言条目', 'group:核心世界观', 'entry:夹心未分组', 'group:人物区'],
      'Preset Transfer 书内条目分组应按真实顺序与未分组条目就地交错渲染',
    );

    // 点击展开 PT 书内分组不写入 stmEntryGroups
    const firstGroupToggle = cwEl.querySelector('.stm-entry-group-toggle');
    firstGroupToggle.click();
    assert.equal(ptBookData.extensions.stmEntryGroups, undefined, '展开/收起 PT 书内分组仅存会话内存不污染 stmEntryGroups');

    deleteWorldInfoEntryGroup(ptBookData, 'pt_g2');
    assert.equal(ptBookData.extensions.presetTransfer.worldbookEntryGrouping.length, 1);

    cwDock.destroy();
    await new Promise(r => setTimeout(r, 15));
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('extensions-tidy custom fold/pin & settings dual-tab: 魔法棒与拼图扩展栏双切，自由选择哪些扩展留在外面、其余收进折叠夹', async () => {
  const {
    createExtensionsTidy,
    discoverExtensionPanelEntries,
    getExtensionEntryKey,
  } = await import('../src/shell/extensions-tidy.js');
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = {
    innerWidth: 390,
    innerHeight: 844,
    document: doc,
    addEventListener() {},
    removeEventListener() {},
  };

  try {
    const rmBlock = doc.createElement('div');
    rmBlock.id = 'rm_extensions_block';
    const extBlock = doc.createElement('div');
    extBlock.className = 'extensions_block';
    const col1 = doc.createElement('div');
    col1.id = 'extensions_settings';
    const col2 = doc.createElement('div');
    col2.id = 'extensions_settings2';

    const makeExtNode = (id, title) => {
      const box = doc.createElement('div');
      if (id) box.id = id;
      const head = doc.createElement('div');
      head.className = 'inline-drawer-header';
      const b = doc.createElement('b');
      b.textContent = title;
      head.append(b);
      box.append(head);
      return box;
    };

    const regexNode = makeExtNode('regex_container', '正则');
    const helperNode = makeExtNode('TH-settings', '酒馆助手');
    const qrNode = makeExtNode('qr_container', '快速回复');
    const thirdPartyNode = makeExtNode('baibai_settings', '柏宝箱');
    const translateNode = makeExtNode('translation_container', '翻译');
    const ttsNode = makeExtNode('tts_container', '语音朗读');

    col1.append(qrNode, thirdPartyNode, translateNode);
    col2.append(regexNode, helperNode, ttsNode);
    extBlock.append(col1, col2);
    rmBlock.append(extBlock);
    doc.body.append(rmBlock);

    const ctx = {
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          tidy: { enabled: true, tidyExtensionsPanel: true },
        },
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const extTidy = createExtensionsTidy({
      root: { document: doc },
      store,
      stmVersion: '0.9.35',
    });
    extTidy.sync();

    // 默认：正则 / 酒馆助手 / 快速回复 / 柏宝箱留在外面，翻译 / 语音朗读在折叠夹里
    assert.deepEqual(
      col1.children.map(n => n.id),
      ['regex_container', 'TH-settings', 'qr_container', 'baibai_settings'],
    );
    const lowFreqBody = doc.getElementById('stm-ext-lowfreq-drawer')?.querySelector('.stm-ext-lowfreq-body');
    assert.deepEqual(
      lowFreqBody.children.map(n => n.id),
      ['translation_container', 'tts_container'],
    );

    // 扫描器应完整识别全部 6 个扩展（包含折叠夹里的内置模块）
    const discovered = discoverExtensionPanelEntries(doc);
    assert.equal(discovered.length, 6);
    assert.equal(getExtensionEntryKey(thirdPartyNode), 'id:baibai_settings');

    // 通过伴侣设置双切界面：切到「拼图扩展栏」，关闭柏宝箱与快速回复、开启翻译
    const dialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      stmVersion: '0.9.35',
    });
    dialog.open('tidy');
    const dlgEl = doc.getElementById('stm-settings-dialog');
    const extTabBtn = dlgEl
      .querySelectorAll('.stm-tidy-subtab')
      .find(b => b.dataset.stmTidyTab === 'extensions');
    assert.ok(extTabBtn, '界面整理子页应提供「拼图扩展栏」双切页签');
    extTabBtn.click();

    const findAndToggle = (titleText, desired) => {
      const freshRows = dlgEl.querySelectorAll('.stm-switch-card');
      const row = freshRows.find(r => r.querySelector('.stm-switch-title')?.textContent === titleText);
      assert.ok(row, `应列出扩展开关：${titleText}`);
      const input = row.querySelector('.stm-switch-input');
      assert.ok(input);
      input.checked = desired;
      input.dispatchEvent({ type: 'change', target: input });
    };
    findAndToggle('柏宝箱', false);
    findAndToggle('快速回复', false);
    findAndToggle('翻译', true);

    extTidy.sync();
    assert.deepEqual(
      col1.children.map(n => n.id),
      ['regex_container', 'TH-settings', 'translation_container'],
      '只保留正则、酒馆助手与手动外露的翻译在外面，快速回复与柏宝箱应同步收进折叠夹',
    );
    assert.deepEqual(
      lowFreqBody.children.map(n => n.id),
      ['qr_container', 'baibai_settings', 'tts_container'],
      '关闭开关的第三方扩展与快速回复应整齐收进底部「更多扩展设置」折叠夹',
    );

    dialog.destroy();
    extTidy.destroy();

    // 验证：兼容《天气预报·雪》等高权重强锁 #form_sheld 为 position:relative 的主题，绝不再给 #chat 底部双倍垫空白
    const { createTapImmersive } = await import('../src/shell/tap-immersive.js');
    const sheldEl = doc.createElement('div');
    sheldEl.id = 'sheld';
    const formEl = doc.createElement('div');
    formEl.id = 'form_sheld';
    formEl.offsetHeight = 98;
    sheldEl.append(formEl);
    doc.body.append(sheldEl);

    const prevComputed = globalThis.getComputedStyle;
    try {
      globalThis.getComputedStyle = el =>
        el === formEl ? { position: 'relative' } : { position: 'static' };
      const tapImm = createTapImmersive({
        getContext: () => ({ characterId: 0 }),
        store,
        isHomeCloaked: () => false,
        shouldSuppressTap: () => false,
      });
      tapImm.refresh();
      assert.equal(
        sheldEl.style.getPropertyValue('--stm-composer-space'),
        '0px',
        '#form_sheld 被高权重美化锁在文档流（relative）时，#chat 底部补偿应自动归零杜绝多出一截空白',
      );

      globalThis.getComputedStyle = el =>
        el === formEl ? { position: 'absolute' } : { position: 'static' };
      tapImm.refresh();
      assert.equal(
        sheldEl.style.getPropertyValue('--stm-composer-space'),
        '98px',
        '#form_sheld 正常悬浮（absolute）时按实际高度精准预留底部留白',
      );
      tapImm.destroy();
    } finally {
      globalThis.getComputedStyle = prevComputed;
    }
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('world-info double recursion controls: 单条防递归开关与整本世界书一键开关双递归（不可递归 + 防止进一步递归）', async () => {
  const {
    readWorldInfoEntries,
    updateWorldInfoBookEntry,
    setAllWorldInfoEntriesDoubleRecursion,
  } = await import('../src/modules/char-world-backend.js');
  const { createCharWorldDock } = await import('../src/modules/char-world-dock.js');

  const bookData = {
    entries: {
      0: { uid: 0, displayIndex: 0, comment: '京城设定', key: ['京城'], content: '太傅府在京城', constant: false, disable: false },
      1: { uid: 1, displayIndex: 1, comment: '太傅府', key: ['太傅府'], content: '老管家守门', constant: false, disable: false },
    },
  };

  assert.equal(readWorldInfoEntries(bookData).bothRecursionProtectedCount, 0);
  updateWorldInfoBookEntry(bookData, 0, { excludeRecursion: true, preventRecursion: true });
  assert.equal(readWorldInfoEntries(bookData).bothRecursionProtectedCount, 1);

  const batchOn = setAllWorldInfoEntriesDoubleRecursion(bookData, true);
  assert.equal(batchOn.ok, true);
  assert.equal(batchOn.updatedCount, 2);
  assert.equal(readWorldInfoEntries(bookData).bothRecursionProtectedCount, 2);
  assert.equal(bookData.entries[1].excludeRecursion, true);
  assert.equal(bookData.entries[1].preventRecursion, true);

  setAllWorldInfoEntriesDoubleRecursion(bookData, false);
  assert.equal(readWorldInfoEntries(bookData).bothRecursionProtectedCount, 0);

  // UI 端到端：筛选栏一键双递归胶囊 + 展开单条勾选框联动
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = {
    innerWidth: 420,
    innerHeight: 840,
    document: doc,
    addEventListener() {},
    removeEventListener() {},
  };

  try {
    const wiSelect = doc.createElement('select');
    wiSelect.id = 'world_editor_select';
    const opt = doc.createElement('option');
    opt.value = '0';
    opt.textContent = '古风大世界书';
    wiSelect.append(opt);
    doc.body.append(wiSelect);

    let savedBookSnapshot = null;
    const ctx = {
      characterId: 0,
      characters: [{ name: '测试角色', avatar: 'c.png', data: { extensions: { world: '古风大世界书' } } }],
      extensionSettings: {
        st_mate: { shellEnabled: true, modules: { worldBook: true, charCard: true } },
        world_info: { globalSelect: ['古风大世界书'] },
      },
      worldInfo: { globalSelect: ['古风大世界书'] },
      loadWorldInfo: async () => bookData,
      saveWorldInfo: async (_name, data) => {
        savedBookSnapshot = data;
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const cwDock = createCharWorldDock({ getContext: () => ctx, store });
    cwDock.open('world');
    await new Promise(r => setTimeout(r, 40));

    const cwEl = doc.getElementById('stm-char-world-dock');
    const batchBtn = cwEl.querySelector('.stm-wi-recursion-batch-btn');
    assert.ok(batchBtn, '世界书筛选栏应提供一键双递归按钮');
    assert.equal(batchBtn.textContent, '一键开双递归');

    // 点击一键开启整本双递归
    batchBtn.click();
    assert.equal(cwEl.querySelector('.stm-wi-recursion-batch-btn')?.textContent, '已开双递归');
    await cwDock.flushPendingSave();
    assert.equal(savedBookSnapshot.entries[0].excludeRecursion, true);
    assert.equal(savedBookSnapshot.entries[0].preventRecursion, true);
    assert.equal(savedBookSnapshot.entries[1].excludeRecursion, true);
    assert.equal(savedBookSnapshot.entries[1].preventRecursion, true);

    // 展开第一条并关闭其中一项递归，顶部按钮应即时反映部分状态
    const firstCardHead = cwEl.querySelector('.stm-wi-entry-main');
    firstCardHead.click();
    const recChecks = cwEl.querySelectorAll('.stm-wi-recursion-check');
    assert.equal(recChecks.length, 2, '展开条目应展示「不可递归」与「防止进一步递归」两个勾选框');
    recChecks[0].checked = false;
    recChecks[0].dispatchEvent({ type: 'change', target: recChecks[0] });
    assert.equal(cwEl.querySelector('.stm-wi-recursion-batch-btn')?.textContent, '双递归 1/2');
    await cwDock.flushPendingSave();
    assert.equal(savedBookSnapshot.entries[0].excludeRecursion, false);

    // 再次点击顶部按钮补齐整本全开，再点一次整本全关
    cwEl.querySelector('.stm-wi-recursion-batch-btn').click();
    assert.equal(cwEl.querySelector('.stm-wi-recursion-batch-btn')?.textContent, '已开双递归');
    cwEl.querySelector('.stm-wi-recursion-batch-btn').click();
    assert.equal(cwEl.querySelector('.stm-wi-recursion-batch-btn')?.textContent, '一键开双递归');
    await cwDock.flushPendingSave();
    assert.equal(savedBookSnapshot.entries[1].preventRecursion, false);

    cwDock.destroy();
    await new Promise(r => setTimeout(r, 15));
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('float-capsule custom step floors: 支持 1~20 楼自定义翻楼步幅、快捷档位胶囊与动态悬浮球提示', async () => {
  const { createFloatCapsule } = await import('../src/shell/float-capsule.js');

  // 1. schema 归一化边界校验
  assert.equal(normalizeSettings({}).floatCapsuleStepFloors, 5);
  assert.equal(normalizeSettings({ floatCapsuleStepFloors: 1 }).floatCapsuleStepFloors, 1);
  assert.equal(normalizeSettings({ floatCapsuleStepFloors: 0 }).floatCapsuleStepFloors, 1);
  assert.equal(normalizeSettings({ floatCapsuleStepFloors: 99 }).floatCapsuleStepFloors, 20);
  assert.equal(normalizeSettings({ floatCapsuleStepFloors: 12 }).floatCapsuleStepFloors, 12);

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    chatEl.clientHeight = 400;
    chatEl.scrollHeight = 4000;
    chatEl.scrollTop = 1000;
    chatEl.scrollTo = ({ top }) => {
      chatEl.scrollTop = top;
    };
    for (let i = 0; i < 20; i += 1) {
      const mes = doc.createElement('div');
      mes.className = 'mes';
      mes.offsetTop = i * 200;
      mes.offsetHeight = 200;
      mes.getBoundingClientRect = () => ({
        top: i * 200 - chatEl.scrollTop,
        height: 200,
        bottom: (i + 1) * 200 - chatEl.scrollTop,
      });
      chatEl.append(mes);
    }
    chatEl.getBoundingClientRect = () => ({ top: 0, height: 400, bottom: 400 });
    doc.body.append(chatEl);

    const ctx = {
      characterId: 0,
      characters: [{ name: '测试角色', avatar: 'step.png' }],
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          floatCapsuleEnabled: true,
          floatCapsuleStepFloors: 5,
        },
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const capsule = createFloatCapsule({
      root: { ...win, document: doc },
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
    });
    capsule.refresh();

    const capEl = doc.getElementById('stm-float-capsule');
    const upBtn = capEl.querySelector('.stm-float-up');
    const downBtn = capEl.querySelector('.stm-float-down');
    assert.equal(upBtn.getAttribute('aria-label'), '向上翻 5 楼');
    assert.equal(downBtn.getAttribute('aria-label'), '向下翻 5 楼');

    // 设置页交互：切为「1 楼」与自定义输入「10」
    const dlg = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge: createModuleBridge({ root: win, getContext: () => ctx, store }),
      onToggleShell() {},
      onPreviewAtmosphere() {},
    });
    dlg.open('modules');
    const dialogEl = doc.getElementById('stm-settings-dialog');
    assert.equal(dialogEl.querySelectorAll('.stm-float-step-pill').length, 0, '单次翻楼步幅默认收起，不干扰主开关列表');

    const floatSwitchCards = dialogEl.querySelectorAll('.stm-switch-card');
    const floatCard = floatSwitchCards.find(
      c => c.querySelector('.stm-switch-title')?.textContent === '悬浮快捷栏与底栏收纳',
    );
    const floatSettingBtn = floatCard?.querySelector('.stm-row-inline-btn');
    assert.ok(floatSettingBtn, '开启悬浮快捷栏后同行应提供「设置」展开按钮');
    assert.equal(floatSettingBtn.textContent, '设置');
    floatSettingBtn.click();

    const pills = dialogEl.querySelectorAll('.stm-float-step-pill');
    assert.equal(pills.length, 4, '点击「设置」展开后应显示 1/3/5/10 楼 4 枚快捷档位胶囊');

    const oneFloorPill = pills.find(p => p.dataset.stepFloors === '1');
    oneFloorPill.click();
    assert.equal(store.get().floatCapsuleStepFloors, 1);

    capsule.refresh();
    assert.equal(upBtn.getAttribute('aria-label'), '向上翻 1 楼');
    assert.equal(downBtn.getAttribute('aria-label'), '向下翻 1 楼');

    // 从第 5 楼（scrollTop=1000）按 1 楼步幅上翻 1 楼 -> 目标第 4 楼（offsetTop=800, rawTargetTop=792）
    chatEl.scrollTop = 1000;
    upBtn.click();
    assert.equal(chatEl.scrollTop, 792, '单步 1 楼上翻应精准停在上一楼顶部');

    // 在设置页数字框自定义输入 10 楼
    const stepInput = dialogEl.querySelector('.stm-float-step-input');
    stepInput.value = '10';
    stepInput.dispatchEvent({ type: 'change', target: stepInput });
    assert.equal(store.get().floatCapsuleStepFloors, 10);
    capsule.refresh();
    assert.equal(downBtn.getAttribute('aria-label'), '向下翻 10 楼');

    // 从第 2 楼（scrollTop=400）按 10 楼步幅下翻 -> 目标第 12 楼（offsetTop=2400, rawTargetTop=2392）
    chatEl.scrollTop = 400;
    downBtn.click();
    assert.equal(chatEl.scrollTop, 2392, '自定义 10 楼下翻应精准跳到 +10 楼');

    dlg.destroy();
    capsule.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('per-character appearance binding: 切卡自动切换酒馆美化主题与伴侣 Aa 排版，切出无感还原且卡内微调不串染默认', async () => {
  const {
    createAppearanceBaselineTracker,
    syncAppearanceForActiveChat,
  } = await import('../src/modules/theme-binding.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    // 模拟酒馆原生 #themes 下拉
    const themesSel = doc.createElement('select');
    themesSel.id = 'themes';
    for (const name of ['默认浅月', '天气预报·雪', '观月札记']) {
      const opt = doc.createElement('option');
      opt.value = name;
      opt.textContent = name;
      themesSel.append(opt);
    }
    themesSel.value = '默认浅月';
    let hostThemeChanges = [];
    themesSel.addEventListener('change', () => {
      hostThemeChanges.push(themesSel.value);
    });
    doc.body.append(themesSel);

    const ctx = {
      characterId: 0,
      characters: [
        { name: '林渝恩', avatar: 'lin.png', data: {} },
        { name: '江晚照', avatar: 'jiang.png', data: {} },
        { name: '沈清河', avatar: 'shen.png', data: {} },
      ],
      powerUserSettings: { theme: '默认浅月', gestures: true },
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          modules: { reader: true, charCard: true, worldBook: true },
          vibe: { fontSizePx: 16, quoteColor: '' },
        },
      },
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const baselineTracker = createAppearanceBaselineTracker();

    // 1. 初次进入未绑定卡 A（林渝恩）-> 基准捕获器锁存全局默认「默认浅月 + 16px」
    const initSync = syncAppearanceForActiveChat({ getContext: () => ctx, store, doc, baselineTracker });
    assert.equal(initSync.mode, 'unbound');
    assert.equal(baselineTracker.get().theme, '默认浅月');
    assert.equal(baselineTracker.get().vibe.fontSizePx, 16);

    // 2. 用户在林渝恩卡里换成「天气预报·雪」并在 Aa 里改字号 19 + 对话色，再点击 Aa 顶部「绑当前美化」
    themesSel.value = '天气预报·雪';
    ctx.powerUserSettings.theme = '天气预报·雪';
    store.update({ vibe: { fontSizePx: 19, quoteColor: '#3d6082' } });

    const readerDock = createReaderDock({
      getContext: () => ctx,
      store,
      baselineTracker,
      onPreviewAtmosphere() {},
    });
    readerDock.open();
    const dockEl = doc.getElementById('stm-reader-dock');
    const bindBtn = dockEl.querySelector('.stm-reader-bind-btn');
    assert.ok(bindBtn, 'Aa 抽屉顶部应渲染角色专属美化一键绑定按钮');
    assert.equal(bindBtn.textContent, '绑当前美化');
    bindBtn.click();

    const afterBind = store.get().appearanceStudio;
    assert.equal(afterBind.defaultTheme, '默认浅月', '锁存的回退默认主题应为调卡前的「默认浅月」而非新主题');
    assert.equal(afterBind.defaultVibe.fontSizePx, 16, '锁存的回退默认 Aa 字号应为调卡前的 16px');
    assert.equal(afterBind.charBindings['char:lin.png'].theme, '天气预报·雪');
    assert.equal(afterBind.charBindings['char:lin.png'].vibe.fontSizePx, 19);
    assert.equal(afterBind.charBindings['char:lin.png'].vibe.quoteColor, '#3d6082');

    // 3. 切到未绑定卡 B（江晚照）-> 自动无感还原「默认浅月 + 16px + 无对话覆写色」
    ctx.characterId = 1;
    const toUnbound = syncAppearanceForActiveChat({ getContext: () => ctx, store, doc, baselineTracker });
    assert.equal(toUnbound.mode, 'restored');
    assert.equal(themesSel.value, '默认浅月');
    assert.equal(ctx.powerUserSettings.theme, '默认浅月');
    assert.equal(store.get().vibe.fontSizePx, 16);
    assert.equal(store.get().vibe.quoteColor, '');

    // 4. 切回已绑定卡 A（林渝恩）-> 自动切回「天气预报·雪 + 19px + #3d6082」
    ctx.characterId = 0;
    const backToA = syncAppearanceForActiveChat({ getContext: () => ctx, store, doc, baselineTracker });
    assert.equal(backToA.mode, 'bound');
    assert.equal(themesSel.value, '天气预报·雪');
    assert.equal(store.get().vibe.fontSizePx, 19);
    assert.equal(store.get().vibe.quoteColor, '#3d6082');

    // 5. 在已绑定卡 A 内通过 Aa 点「+A」将字号微调至 20px -> 自动同步进卡 A 快照且绝不污染全局默认 16px
    readerDock.refresh();
    const stepBtns = dockEl.querySelectorAll('.stm-wr-step');
    const plusFontBtn = stepBtns.find(b => b.textContent === '+A');
    assert.ok(plusFontBtn);
    plusFontBtn.click();
    assert.equal(store.get().vibe.fontSizePx, 20);
    assert.equal(store.get().appearanceStudio.charBindings['char:lin.png'].vibe.fontSizePx, 20);
    assert.equal(store.get().appearanceStudio.defaultVibe.fontSizePx, 16, '卡内微调绝不串染全局默认 Aa');

    // 6. 直接从卡 A 切进卡 C（沈清河），在角色档案页用「绑定美化」下拉仅绑定「观月札记」主题
    ctx.characterId = 2;
    syncAppearanceForActiveChat({ getContext: () => ctx, store, doc, baselineTracker });
    assert.equal(themesSel.value, '默认浅月');
    assert.equal(store.get().vibe.fontSizePx, 16);

    const cwDock = createCharWorldDock({
      getContext: () => ctx,
      store,
      baselineTracker,
    });
    cwDock.open('char');
    const cwEl = doc.getElementById('stm-char-world-dock');
    const themeBindSelect = cwEl.querySelector('.stm-cw-theme-bind-select');
    assert.ok(themeBindSelect, '角色档案页应渲染「绑定美化」下拉选择框');
    themeBindSelect.value = '观月札记';
    themeBindSelect.dispatchEvent({ type: 'change', target: themeBindSelect });
    assert.equal(themesSel.value, '观月札记');
    assert.equal(store.get().appearanceStudio.charBindings['char:shen.png'].theme, '观月札记');
    assert.equal(store.get().appearanceStudio.charBindings['char:shen.png'].vibe, null);

    // 7. 直接从卡 C（仅绑主题）切到卡 A（主题 + Aa）-> 自动切换到天气预报·雪 + 20px
    ctx.characterId = 0;
    syncAppearanceForActiveChat({ getContext: () => ctx, store, doc, baselineTracker });
    assert.equal(themesSel.value, '天气预报·雪');
    assert.equal(store.get().vibe.fontSizePx, 20);

    // 切回卡 C（仅绑主题）-> 切回观月札记且 Aa 还原全局 16px，全局默认主题仍保持默认浅月
    ctx.characterId = 2;
    syncAppearanceForActiveChat({ getContext: () => ctx, store, doc, baselineTracker });
    assert.equal(themesSel.value, '观月札记');
    assert.equal(store.get().vibe.fontSizePx, 16);
    assert.equal(store.get().appearanceStudio.defaultTheme, '默认浅月');

    // 8. 切回卡 A 在 Aa 抽屉点「解绑」-> 删除绑定并立即还原全局默认「默认浅月 + 16px」
    ctx.characterId = 0;
    syncAppearanceForActiveChat({ getContext: () => ctx, store, doc, baselineTracker });
    readerDock.refresh();
    const allBindBtns = dockEl.querySelectorAll('.stm-reader-bind-btn');
    const unbindBtn = allBindBtns.find(b => b.textContent === '解绑');
    assert.ok(unbindBtn, '已绑定角色在 Aa 抽屉顶部应显示「解绑」按钮');
    unbindBtn.click();
    assert.equal(store.get().appearanceStudio.charBindings['char:lin.png'], undefined);
    assert.equal(themesSel.value, '默认浅月');
    assert.equal(store.get().vibe.fontSizePx, 16);
    assert.ok(hostThemeChanges.includes('观月札记') && hostThemeChanges.includes('默认浅月'));

    cwDock.destroy();
    readerDock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('TT-Preset-Groups compat: 自动读取 tt_preset_groups_v1 分组、排序、收藏，并在伴侣预设馆按分组折叠展示与双向同步收藏/改名', async () => {
  const {
    TT_PRESET_GROUPS_SLUG,
    readTtPresetGroupsState,
    toggleTtPresetGroupFavorite,
    syncTtPresetGroupsOnRenameOrDelete,
  } = await import('../src/modules/preset-backend.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const presetSel = doc.createElement('select');
    presetSel.id = 'settings_preset_openai';
    const names = ['古风慢热 v2', '古风慢热 v1', '现代悬疑', '随手新建'];
    names.forEach((n, idx) => {
      const opt = doc.createElement('option');
      opt.value = String(idx);
      opt.textContent = n;
      presetSel.append(opt);
    });
    presetSel.value = '0';
    doc.body.append(presetSel);

    const ctx = {
      characterId: 0,
      characters: [{ name: '测试角色', avatar: 't.png' }],
      chatCompletionSettings: { prompts: [], prompt_order: [] },
      extensionSettings: {
        st_mate: { shellEnabled: true, modules: { presets: true } },
        [TT_PRESET_GROUPS_SLUG]: {
          groups: [
            { id: 'g_mod', name: '现代系列', type: 'manual', anchor: '' },
            { id: 'g_anc', name: '古风系列', type: 'auto', anchor: '古风慢热' },
          ],
          groupOrder: ['g_anc', 'g_mod'],
          memberships: {
            '古风慢热 v2': ['g_anc'],
            '古风慢热 v1': ['g_anc'],
            '现代悬疑': ['g_mod', 'g_anc'],
          },
          presetOrder: {
            g_anc: ['古风慢热 v2', '现代悬疑', '古风慢热 v1'],
          },
          favorites: ['古风慢热 v2'],
          manualOverrides: { '现代悬疑': true },
          newPresets: [],
          knownPresets: [...names],
        },
      },
      getPresetManager: () => ({
        getSelectedPresetName: () => '古风慢热 v2',
        getPresetList: () => ({
          presets: names.map(name => ({ name, prompts: [], prompt_order: [] })),
          preset_names: { '古风慢热 v2': 0, '古风慢热 v1': 1, '现代悬疑': 2, '随手新建': 3 },
        }),
      }),
      saveSettingsDebounced() {},
    };

    // 1. 纯读解析：严格遵守 groupOrder、presetOrder、多归属、收藏与未分类
    const parsed = readTtPresetGroupsState(ctx, names);
    assert.equal(parsed.available, true);
    assert.deepEqual(parsed.groups.map(g => g.name), ['古风系列', '现代系列']);
    assert.deepEqual(parsed.groups[0].members, ['古风慢热 v2', '现代悬疑', '古风慢热 v1']);
    assert.deepEqual(parsed.groups[1].members, ['现代悬疑']);
    assert.deepEqual(parsed.favorites, ['古风慢热 v2']);
    assert.deepEqual(parsed.uncategorized, ['随手新建']);

    // 2. 伴侣预设馆端到端渲染：显示分组筛选胶囊、折叠文件夹、点击过滤与双向收藏星标
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const dock = createPresetDock({ getContext: () => ctx, store });
    dock.open();

    const dockEl = doc.getElementById('stm-preset-dock');
    const bar = dockEl.querySelector('.stm-ttpg-bar');
    assert.ok(bar && !bar.hidden, '检测到 tt_preset_groups_v1 时应展示分组筛选条');

    const chips = dockEl.querySelectorAll('.stm-ttpg-chip');
    assert.deepEqual(
      chips.map(c => c.dataset.ttpgFilter),
      ['all', 'fav', 'g_anc', 'g_mod', '__uncategorized__'],
    );

    const folders = dockEl.querySelectorAll('.stm-ttpg-folder');
    assert.equal(folders.length, 3, '默认分组视图应渲染 2 个分组文件夹 + 1 个未分类文件夹');
    assert.equal(folders[0].classList.contains('is-open'), true, '含当前激活预设的分组应默认展开');
    assert.equal(folders[1].classList.contains('is-open'), false, '其他不含当前预设的分组默认保持收起清爽');

    // 点击「收藏」胶囊 -> 仅显示已收藏的「古风慢热 v2」
    chips.find(c => c.dataset.ttpgFilter === 'fav').click();
    assert.deepEqual(
      dockEl.querySelectorAll('.stm-preset-item-name').map(n => n.textContent),
      ['古风慢热 v2'],
    );

    // 点击「现代系列」胶囊 -> 筛选至现代系列成员，并可直接在卡片右侧点星标写入 tt_preset_groups_v1.favorites
    dockEl.querySelectorAll('.stm-ttpg-chip').find(c => c.dataset.ttpgFilter === 'g_mod').click();
    assert.deepEqual(
      dockEl.querySelectorAll('.stm-preset-item-name').map(n => n.textContent),
      ['现代悬疑'],
    );
    const starBtn = dockEl.querySelector('.stm-ttpg-star-btn');
    assert.ok(starBtn);
    starBtn.click();
    assert.equal(ctx.extensionSettings[TT_PRESET_GROUPS_SLUG].favorites.includes('现代悬疑'), true);

    // 3. 切换收藏辅助函数 & 重命名/删除双向防断链同步
    const toggledOff = toggleTtPresetGroupFavorite(ctx, '现代悬疑');
    assert.equal(toggledOff.isFavorite, false);
    assert.equal(ctx.extensionSettings[TT_PRESET_GROUPS_SLUG].favorites.includes('现代悬疑'), false);

    syncTtPresetGroupsOnRenameOrDelete(ctx, '古风慢热 v2', '古风慢热 v3');
    assert.deepEqual(ctx.extensionSettings[TT_PRESET_GROUPS_SLUG].memberships['古风慢热 v3'], ['g_anc']);
    assert.equal(ctx.extensionSettings[TT_PRESET_GROUPS_SLUG].memberships['古风慢热 v2'], undefined);
    assert.equal(ctx.extensionSettings[TT_PRESET_GROUPS_SLUG].favorites.includes('古风慢热 v3'), true);
    assert.equal(ctx.extensionSettings[TT_PRESET_GROUPS_SLUG].presetOrder.g_anc[0], '古风慢热 v3');

    syncTtPresetGroupsOnRenameOrDelete(ctx, '古风慢热 v1', '');
    assert.equal(ctx.extensionSettings[TT_PRESET_GROUPS_SLUG].memberships['古风慢热 v1'], undefined);
    assert.equal(ctx.extensionSettings[TT_PRESET_GROUPS_SLUG].presetOrder.g_anc.includes('古风慢热 v1'), false);

    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('companion uiScale & preset save badge overflow guard: 伴侣面板四档字号缩放无损切换与预设馆窄屏绿胶囊不截断', () => {
  assert.equal(normalizeSettings({}).uiTheme.uiScale, 'md');
  assert.equal(normalizeSettings({ uiTheme: { uiScale: 'xs' } }).uiTheme.uiScale, 'xs');
  assert.equal(normalizeSettings({ uiTheme: { uiScale: 'invalid' } }).uiTheme.uiScale, 'md');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const ctx = {
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          uiTheme: { mode: 'follow', uiScale: 'md' },
        },
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const dlg = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge: createModuleBridge({ root: win, getContext: () => ctx, store }),
      onToggleShell() {},
      onPreviewAtmosphere() {},
    });
    dlg.open('settings');

    const dialogEl = doc.getElementById('stm-settings-dialog');
    const scaleBtns = dialogEl
      .querySelectorAll('.stm-ui-theme-seg-btn')
      .filter(b => Boolean(b.dataset.uiScaleMode));
    assert.deepEqual(
      scaleBtns.map(b => b.dataset.uiScaleMode),
      ['xs', 'sm', 'md', 'lg'],
      '系统设置中应展示「紧凑 / 偏小 / 标准 / 偏大」四档面板字号切换',
    );

    scaleBtns.find(b => b.dataset.uiScaleMode === 'xs').click();
    assert.equal(store.get().uiTheme.uiScale, 'xs');
    assert.equal(doc.documentElement.dataset.stmUiScale, 'xs');
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-ui-scale'), '0.84');

    const freshScaleBtns = dialogEl
      .querySelectorAll('.stm-ui-theme-seg-btn')
      .filter(b => Boolean(b.dataset.uiScaleMode));
    freshScaleBtns.find(b => b.dataset.uiScaleMode === 'md').click();
    assert.equal(store.get().uiTheme.uiScale, 'md');
    assert.equal(doc.documentElement.dataset.stmUiScale, undefined);
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-ui-scale'), '');

    syncCompanionUiTheme({ document: doc }, { mode: 'follow', uiScale: 'sm' }, { active: true });
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-ui-scale'), '0.92');
    clearCompanionUiTheme({ document: doc });
    assert.equal(doc.documentElement.dataset.stmUiScale, undefined);
    assert.equal(doc.documentElement.style.getPropertyValue('--stm-ui-scale'), '');

    // 验证样式表中已含面板字号 zoom 规则及窄屏绿胶囊防截断规则
    const cssText = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../style.css'), 'utf8');
    assert.ok(cssText.includes('html[data-stm-ui-scale]'), 'style.css 应包含伴侣面板字号缩放规则');
    assert.ok(
      cssText.includes('.stm-preset-save-inline') && !cssText.includes('.stm-preset-topbar-compact {\n    gap: 4px;\n    flex-wrap: nowrap;'),
      '窄屏预设馆顶行应允许自动换行与状态胶囊省略，防止右侧绿色字截断',
    );

    dlg.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.31 preset extra generation params & group folder flex-shrink guard: 生成设置支持函数调用/继续预填充/推理强度，世界书与预设分组卡片禁止弹性压扁', () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const fnCb = doc.createElement('input');
    fnCb.id = 'openai_function_calling';
    fnCb.type = 'checkbox';
    let fnEvents = 0;
    fnCb.addEventListener('input', () => { fnEvents += 1; });

    const prefillCb = doc.createElement('input');
    prefillCb.id = 'continue_prefill';
    prefillCb.type = 'checkbox';
    let prefillEvents = 0;
    prefillCb.addEventListener('input', () => { prefillEvents += 1; });

    const effortSel = doc.createElement('select');
    effortSel.id = 'openai_reasoning_effort';
    for (const v of ['auto', 'min', 'low', 'medium', 'high', 'max']) {
      const opt = doc.createElement('option');
      opt.value = v;
      opt.textContent = v;
      effortSel.append(opt);
    }
    effortSel.value = 'auto';
    let effortEvents = 0;
    effortSel.addEventListener('input', () => { effortEvents += 1; });

    const presetSel = doc.createElement('select');
    presetSel.id = 'settings_preset_openai';
    const pOpt = doc.createElement('option');
    pOpt.value = '0';
    pOpt.textContent = '默认预设';
    presetSel.append(pOpt);
    presetSel.value = '0';

    doc.body.append(fnCb, prefillCb, effortSel, presetSel);

    const ctx = {
      characterId: 0,
      characters: [{ name: '测试角色', avatar: 'p.png' }],
      chatCompletionSettings: {
        openai_max_context: 32768,
        openai_max_tokens: 4096,
        temp_openai: 1,
        stream_openai: true,
        function_calling: false,
        continue_prefill: false,
        reasoning_effort: 'auto',
        prompts: [],
        prompt_order: [],
      },
      extensionSettings: {
        st_mate: { shellEnabled: true, modules: { presets: true } },
      },
      getPresetManager: () => ({
        getSelectedPresetName: () => '默认预设',
        getPresetList: () => ({
          presets: [{ name: '默认预设', prompts: [], prompt_order: [] }],
          preset_names: { 默认预设: 0 },
        }),
      }),
      saveSettingsDebounced() {},
    };

    const initial = readGenerationParams(ctx);
    assert.equal(initial.functionCalling, false);
    assert.equal(initial.continuePrefill, false);
    assert.equal(initial.reasoningEffort, 'auto');

    // UI 端到端：打开预设馆 -> 展开「生成设置 ▾」-> 勾选函数调用 & 继续预填充 & 点选推理强度「高」
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const dock = createPresetDock({ getContext: () => ctx, store });
    dock.open();

    const dockEl = doc.getElementById('stm-preset-dock');
    const genBtn = dockEl.querySelector('.stm-param-head-btn');
    assert.ok(genBtn);
    genBtn.click();

    const toggles = dockEl.querySelectorAll('.stm-param-stream-input');
    const fnToggle = toggles.find(t => t.dataset.paramToggle === 'functionCalling');
    const prefillToggle = toggles.find(t => t.dataset.paramToggle === 'continuePrefill');
    assert.ok(fnToggle && prefillToggle, '生成设置面板应包含「启用函数调用」与「继续预填充」开关');

    fnToggle.checked = true;
    fnToggle.dispatchEvent({ type: 'change', target: fnToggle });
    prefillToggle.checked = true;
    prefillToggle.dispatchEvent({ type: 'change', target: prefillToggle });

    const effortBtns = dockEl.querySelectorAll('.stm-tier-pill').filter(b => Boolean(b.dataset.reasoningEffort));
    assert.deepEqual(
      effortBtns.map(b => b.dataset.reasoningEffort),
      ['auto', 'min', 'low', 'medium', 'high', 'max'],
      '推理强度应提供 6 档选项',
    );
    effortBtns.find(b => b.dataset.reasoningEffort === 'high').click();

    assert.equal(ctx.chatCompletionSettings.function_calling, true);
    assert.equal(ctx.chatCompletionSettings.continue_prefill, true);
    assert.equal(ctx.chatCompletionSettings.reasoning_effort, 'high');
    assert.equal(fnCb.checked, true);
    assert.equal(prefillCb.checked, true);
    assert.equal(effortSel.value, 'high');
    assert.ok(fnEvents >= 1 && prefillEvents >= 1 && effortEvents >= 1, '应同步触发酒馆原生 input 事件');

    // 防压扁回归校验：世界书分组卡片 & 预设分组文件夹必须含 flex-shrink: 0
    const cssText = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../style.css'), 'utf8');
    const ptGroupBlock = cssText.slice(cssText.indexOf('.stm-cw-pt-lib-group {'), cssText.indexOf('.stm-cw-pt-lib-group-head {'));
    assert.ok(ptGroupBlock.includes('flex-shrink: 0'), '.stm-cw-pt-lib-group 必须声明 flex-shrink: 0 防止多分组被压成细线');
    const ttpgFolderBlock = cssText.slice(cssText.indexOf('.stm-ttpg-folder {'), cssText.indexOf('.stm-ttpg-folder-head {'));
    assert.ok(ttpgFolderBlock.includes('flex-shrink: 0'), '.stm-ttpg-folder 必须声明 flex-shrink: 0 防止多分组被压成细线');

    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.32 secret masking, user-settings collapsible sections, floor bar order & turbo stitched-bubble compat', () => {
  // 1. TauriTavern / allowKeysExposure 明文密钥强制脱敏
  const rawKey = 'sk-proj-9f8e7d6c5b4a3210fedcba9876543210abcdefghij';
  assert.equal(maskSecretValueDisplay(rawKey), 'sk-p…ghij', '超长明文 API Key 应强制脱敏为前 4 后 4');
  assert.equal(maskSecretValueDisplay('sk-a...1234'), 'sk-a...1234', '酒馆标准短掩码应原样保留');
  assert.equal(maskSecretValueDisplay('***3Ss'), '***3Ss');
  assert.equal(maskSecretValueDisplay('{"type":"service_account","private_key":"-----BEGIN"}'), 'JSON 凭据');

  const stationBound = normalizeApiStation({
    id: 'st_tt_bound',
    source: 'openai',
    url: 'https://odyfree.spinsnow.fun/v1',
    secretId: 'sec_1',
    secretLabel: rawKey,
  });
  const boundStatus = inspectStationSecretStatus(stationBound, {
    api_key_openai: [{ id: 'sec_1', active: true, label: rawKey, value: rawKey }],
  });
  assert.equal(boundStatus.maskedValue, 'sk-p…ghij');
  assert.equal(boundStatus.statusText.includes(rawKey), false, 'statusText 严禁暴露完整明文密钥');
  const compactSummary = formatStationCompactSummary(stationBound, boundStatus);
  assert.equal(compactSummary.includes(rawKey), false, '站子紧凑摘要严禁暴露完整明文密钥');
  assert.ok(compactSummary.includes('密钥 sk-p…ghij'), '站子紧凑摘要应展示脱敏后的短掩码');

  const stationFallback = normalizeApiStation({
    id: 'st_tt_fb',
    source: 'custom',
    url: 'https://proxy.example.com/v1',
  });
  const fallbackStatus = inspectStationSecretStatus(stationFallback, {
    api_key_custom: [{ id: 'sec_fb', active: true, label: '', value: rawKey }],
  });
  assert.equal(fallbackStatus.maskedValue, 'sk-p…ghij');
  assert.equal(fallbackStatus.statusText.includes(rawKey), false);
  assert.ok(fallbackStatus.statusText.includes('sk-p…ghij'));

  // 2. 酒馆原生「用户设置」长区块可折叠小三角 + 搜索自动展开 + 关闭恢复原样
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const userBlock = doc.createElement('div');
    userBlock.id = 'user-settings-block';

    const searchInput = doc.createElement('textarea');
    searchInput.id = 'settingsSearch';
    searchInput.value = '';
    userBlock.append(searchInput);

    const uiThemeBlock = doc.createElement('div');
    uiThemeBlock.id = 'UI-Theme-Block';
    const uiPresetsBlock = doc.createElement('div');
    uiPresetsBlock.id = 'UI-presets-block';
    const uiH4 = doc.createElement('h4');
    uiH4.className = 'title_restorable';
    const uiTitleSpan = doc.createElement('span');
    uiTitleSpan.textContent = 'UI 主题';
    const uiImportBtn = doc.createElement('div');
    uiImportBtn.className = 'menu_button';
    uiH4.append(uiTitleSpan, uiImportBtn);
    uiPresetsBlock.append(uiH4, doc.createElement('div'));
    uiThemeBlock.append(uiPresetsBlock, doc.createElement('div'));

    const miscBlock = doc.createElement('div');
    miscBlock.setAttribute('name', 'MiscellaneousToggles');
    const miscH4 = doc.createElement('h4');
    miscH4.textContent = '杂项';
    const customCssBlock = doc.createElement('div');
    customCssBlock.id = 'CustomCSS-block';
    const cssH4 = doc.createElement('h4');
    cssH4.className = 'title_restorable';
    const cssTitleSpan = doc.createElement('span');
    cssTitleSpan.textContent = '自定义 CSS';
    const cssMaxBtn = doc.createElement('i');
    cssMaxBtn.className = 'editor_maximize right_menu_button';
    cssH4.append(cssTitleSpan, cssMaxBtn);
    const cssBody = doc.createElement('div');
    cssBody.id = 'CustomCSS-textAreaBlock';
    customCssBlock.append(cssH4, cssBody);
    miscBlock.append(miscH4, doc.createElement('label'), customCssBlock);

    const chatHandlingBlock = doc.createElement('div');
    chatHandlingBlock.setAttribute('name', 'ChatMessageHandlingToggles');
    const chatH4 = doc.createElement('h4');
    chatH4.textContent = '聊天/消息处理';
    chatHandlingBlock.append(chatH4, doc.createElement('div'));

    userBlock.append(uiThemeBlock, miscBlock, chatHandlingBlock);
    doc.body.append(userBlock);

    const ctx = {
      extensionSettings: {
        st_mate: { shellEnabled: true, tidy: { enabled: true, foldUserSettings: true } },
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    assert.equal(store.get().tidy.foldUserSettings, true, 'foldUserSettings 应默认开启');

    const tidy = createExtensionsTidy({ root: { ...win, document: doc }, store });
    tidy.sync();

    assert.equal(uiThemeBlock.dataset.stmUsFold, '1');
    assert.equal(uiThemeBlock.dataset.stmUsCollapsed, '0', 'UI 主题默认展开方便切主题');
    assert.equal(customCssBlock.dataset.stmUsCollapsed, '1', '自定义 CSS 默认折叠防误触');
    assert.equal(miscBlock.dataset.stmUsCollapsed, '1', '杂项默认折叠');
    assert.equal(chatHandlingBlock.dataset.stmUsCollapsed, '1', '聊天/消息处理默认折叠');
    assert.ok(cssH4.querySelector('.stm-us-caret'), '折叠标题应注入细线小三角');

    // 点击全屏放大按钮或导入按钮不得误触发折叠切换
    cssH4.dispatchEvent({ type: 'click', target: cssMaxBtn });
    assert.equal(customCssBlock.dataset.stmUsCollapsed, '1', '点击 editor_maximize 不得误展开/折叠');
    uiH4.dispatchEvent({ type: 'click', target: uiImportBtn });
    assert.equal(uiThemeBlock.dataset.stmUsCollapsed, '0', '点击原生导入按钮不得误折叠');

    // 点击标题文字可正常切换展开/折叠
    cssH4.dispatchEvent({ type: 'click', target: cssTitleSpan });
    assert.equal(customCssBlock.dataset.stmUsCollapsed, '0', '点击「自定义 CSS」标题应展开代码框');
    assert.equal(cssH4.getAttribute('aria-expanded'), 'true');
    uiH4.dispatchEvent({ type: 'click', target: uiTitleSpan });
    assert.equal(uiThemeBlock.dataset.stmUsCollapsed, '1', '点击「UI 主题」标题应可按需收起');

    // 输入搜索词自动标记搜索态全展开，清空后还原
    searchInput.value = 'css';
    searchInput.dispatchEvent({ type: 'input', target: searchInput });
    assert.equal(userBlock.dataset.stmUsSearching, '1');
    searchInput.value = '';
    searchInput.dispatchEvent({ type: 'input', target: searchInput });
    assert.equal(userBlock.dataset.stmUsSearching, undefined);

    // 关闭开关应 100% 无痕清除小三角与属性
    store.update({ tidy: { foldUserSettings: false } });
    tidy.sync();
    assert.equal(customCssBlock.dataset.stmUsFold, undefined);
    assert.equal(customCssBlock.dataset.stmUsCollapsed, undefined);
    assert.equal(cssH4.querySelector('.stm-us-caret'), null);

    tidy.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }

  // 3. CSS 回归校验：楼层操作条 order: 999 置底 + 流畅渲染引擎取消 layout containment 护航拼接气泡 + API 面板横向防撑破
  const cssText = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../style.css'), 'utf8');
  const floorBarBlock = cssText.slice(cssText.indexOf('.stm-floor-bar {'), cssText.indexOf('.stm-floor-bar[hidden]'));
  assert.ok(floorBarBlock.includes('order: 999 !important'), '.stm-floor-bar 必须声明 order: 999 !important 防止被主题 flex order 顶到楼层顶部');
  const floorEditBlock = cssText.slice(cssText.indexOf('.stm-floor-edit-bar {'), cssText.indexOf('.stm-floor-edit-bar[hidden]'));
  assert.ok(floorEditBlock.includes('order: 999 !important'), '.stm-floor-edit-bar 必须声明 order: 999 !important');
  const turboMesBlock = cssText.slice(
    cssText.indexOf('body.stm-turbo-active #chat > .mes {'),
    cssText.indexOf('body.stm-turbo-active #chat > .mes.stm-mes-hibernate'),
  );
  assert.equal(turboMesBlock.includes('contain: layout'), false, '流畅渲染引擎不得对 .mes 施加 layout containment，以免干扰拼接气泡美化');
  assert.ok(turboMesBlock.includes('contain: style;'));
  const apiBodyBlock = cssText.slice(cssText.indexOf('.stm-api-dock-body {'), cssText.indexOf('.stm-api-empty {'));
  assert.ok(apiBodyBlock.includes('overflow-x: hidden'), '.stm-api-dock-body 必须限制横向溢出');
});

test('v0.9.33 group toggle memory: 预设与世界书大组关闭自动记住组内开启条目，再次打开精准还原且不污染第三方分组结构', async () => {
  const {
    createPresetPromptGroup,
    deletePresetPromptGroup,
    readPresetPromptGroupToggleMemory,
    setPresetPromptGroupEnabled,
  } = await import('../src/modules/preset-backend.js');
  const {
    createWorldInfoEntryGroup,
    deleteWorldInfoEntryGroup,
    readWorldInfoEntries,
    readWorldInfoEntryGroupToggleMemory,
    setWorldInfoEntryGroupEnabled,
  } = await import('../src/modules/char-world-backend.js');

  // 1. 预设大组开关记忆
  const oai = {
    prompts: [
      { identifier: 'p1', name: '文风甲', content: 'A' },
      { identifier: 'p2', name: '文风乙', content: 'B' },
      { identifier: 'p3', name: '文风丙', content: 'C' },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'p1', enabled: true },
          { identifier: 'p2', enabled: false },
          { identifier: 'p3', enabled: true },
        ],
      },
    ],
  };
  const createdPg = createPresetPromptGroup(oai, '文风模块', { initialPromptIds: ['p1', 'p2', 'p3'] });
  assert.equal(createdPg.ok, true);
  const pgId = createdPg.group.id;

  // 关闭大组 -> 全关 + 记住 p1/p3，且不向 baibaiToolkit.presetPromptGroups 注入脏字段
  const offRes = setPresetPromptGroupEnabled(oai, pgId, false);
  assert.equal(offRes.ok, true);
  assert.equal(offRes.savedCount, 2);
  assert.deepEqual(
    oai.prompt_order[0].order.map(x => x.enabled),
    [false, false, false],
    '关闭大组应将组内全部条目关闭（0 Token 发送）',
  );
  assert.deepEqual(readPresetPromptGroupToggleMemory(oai, pgId, new Set(['p1', 'p2', 'p3'])), ['p1', 'p3']);
  assert.equal('toggleMemory' in oai.extensions.baibaiToolkit.presetPromptGroups.groups[0], false);

  // 再次打开大组 -> 精准只恢复 p1 与 p3，p2 保持关闭，且恢复后清空临时记忆
  const onRes = setPresetPromptGroupEnabled(oai, pgId, true);
  assert.equal(onRes.ok, true);
  assert.equal(onRes.restoredFromMemory, true);
  assert.equal(onRes.restoredCount, 2);
  assert.deepEqual(
    oai.prompt_order[0].order.map(x => x.enabled),
    [true, false, true],
    '再次打开大组应精准还原上次开启的 p1 与 p3',
  );
  assert.deepEqual(readPresetPromptGroupToggleMemory(oai, pgId), []);

  // 解散分组时应清理残留记忆
  setPresetPromptGroupEnabled(oai, pgId, false);
  deletePresetPromptGroup(oai, pgId);
  assert.deepEqual(readPresetPromptGroupToggleMemory(oai, pgId), []);

  // 无记忆且全关的大组首次打开 -> 全开
  const pg2 = createPresetPromptGroup(oai, '备用组', { initialPromptIds: ['p1', 'p2', 'p3'] });
  const freshOn = setPresetPromptGroupEnabled(oai, pg2.group.id, true);
  assert.equal(freshOn.restoredFromMemory, false);
  assert.deepEqual(
    oai.prompt_order[0].order.map(x => x.enabled),
    [true, true, true],
  );

  // 2. 世界书大组开关记忆（原生伴侣分组 + 预设转移工具分组均适用）
  const book = {
    entries: {
      '0': { uid: 0, comment: '总纲', content: 'A', disable: false, key: [] },
      '1': { uid: 1, comment: '支线1', content: 'B', disable: true, key: [] },
      '2': { uid: 2, comment: '支线2', content: 'C', disable: false, key: [] },
    },
  };
  const wg = createWorldInfoEntryGroup(book, '设定组', { initialUids: ['0', '1', '2'] });
  assert.equal(wg.ok, true);
  const wOff = setWorldInfoEntryGroupEnabled(book, wg.group.id, false);
  assert.equal(wOff.savedCount, 2);
  assert.deepEqual(
    readWorldInfoEntries(book).entries.map(e => e.enabled),
    [false, false, false],
  );
  assert.deepEqual(readWorldInfoEntryGroupToggleMemory(book, wg.group.id, new Set(['0', '1', '2'])), ['0', '2']);

  const wOn = setWorldInfoEntryGroupEnabled(book, wg.group.id, true);
  assert.equal(wOn.restoredFromMemory, true);
  assert.deepEqual(
    readWorldInfoEntries(book).entries.map(e => e.enabled),
    [true, false, true],
  );
  deleteWorldInfoEntryGroup(book, wg.group.id);
  assert.deepEqual(readWorldInfoEntryGroupToggleMemory(book, wg.group.id), []);

  // 兼容「预设转移工具」世界书条目分组：关闭/打开一样带记忆，且绝不覆写 presetTransfer 原始结构
  const ptBook = {
    entries: {
      '10': { uid: 10, comment: '一', content: 'A', disable: false, key: [] },
      '11': { uid: 11, comment: '二', content: 'B', disable: true, key: [] },
    },
    extensions: {
      presetTransfer: {
        worldbookEntryGrouping: [{ id: 'pt_g1', name: '转移组', startUid: 10, endUid: 11 }],
      },
    },
  };
  setWorldInfoEntryGroupEnabled(ptBook, 'pt_g1', false);
  assert.equal(ptBook.extensions.stmEntryGroups, undefined, '兼容预设转移分组时不得误建 stmEntryGroups 遮蔽原分组');
  assert.deepEqual(readWorldInfoEntryGroupToggleMemory(ptBook, 'pt_g1'), ['10']);
  setWorldInfoEntryGroupEnabled(ptBook, 'pt_g1', true);
  assert.deepEqual(
    readWorldInfoEntries(ptBook).entries.map(e => e.enabled),
    [true, false],
  );
});

test('v0.9.33 floor catalog & auto-scroll: 三横菜单楼层目录（零API标题/书签/搜索/跳楼）与 Aa 其它自动滚动药丸', async () => {
  const {
    AUTOSCROLL_SPEEDS,
    buildFloorCatalogEntries,
    createReadingTools,
    extractFloorCatalogTitle,
  } = await import('../src/shell/reading-tools.js');

  // 1. 纯本地标题提取器校验
  assert.deepEqual(
    extractFloorCatalogTitle('<think>内部推理</think>\n### 第三章 江南夜雨\n他推开门走了进来。').title,
    '第三章 江南夜雨',
  );
  assert.equal(
    extractFloorCatalogTitle('<details><summary>思考</summary>xxx</details>\n【1468年11月25日 · 保定府】\n陆大侠放下筷子。').title,
    '1468年11月25日 · 保定府',
  );
  assert.equal(
    extractFloorCatalogTitle('---\n江南陆大侠放下筷子，用指节在桌沿敲了两下。随后说道。').title,
    '江南陆大侠放下筷子，用指节在桌沿敲了两下。',
  );

  const chat = [
    { name: '沈清河', is_user: false, mes: '### 序章 初遇\n雪落无声。' },
    { name: '阿砚', is_user: true, mes: '我推开客栈的门。' },
    { name: '沈清河', is_user: false, mes: '他微微抬眸，目光落在你肩头积雪上。' },
  ];
  const aiOnly = buildFloorCatalogEntries(chat, { filter: 'ai' });
  assert.equal(aiOnly.items.length, 2, '默认「仅剧情」过滤应只列出 0 楼开场白与 AI 剧情楼');
  const searchHit = buildFloorCatalogEntries(chat, { filter: 'all', query: '客栈' });
  assert.deepEqual(searchHit.items.map(i => i.mesId), [1]);

  // 2. 端到端集成：三横菜单入口 + 楼层目录书签/跳楼 + Aa 其它自动滚动药丸
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    chatEl.scrollTop = 0;
    chatEl.clientHeight = 400;
    chatEl.scrollHeight = 1600;
    const mes2 = doc.createElement('div');
    mes2.className = 'mes';
    mes2.setAttribute('mesid', '2');
    mes2.offsetTop = 640;
    chatEl.append(mes2);

    const optionsPanel = doc.createElement('div');
    optionsPanel.id = 'options';
    optionsPanel.style.display = 'block';
    const optionsContent = doc.createElement('div');
    optionsContent.className = 'options-content';
    const selectChatOpt = doc.createElement('a');
    selectChatOpt.id = 'option_select_chat';
    optionsContent.append(selectChatOpt);
    optionsPanel.append(optionsContent);
    doc.body.append(chatEl, optionsPanel);

    let savedMetadataCount = 0;
    const ctx = {
      characterId: 0,
      characters: [{ name: '沈清河', avatar: 'shen.png', data: {} }],
      chat,
      chatMetadata: {},
      extensionSettings: { st_mate: { shellEnabled: true, modules: { reader: true } } },
      saveSettingsDebounced() {},
      saveMetadataDebounced() {
        savedMetadataCount += 1;
      },
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    let revealedMesId = -1;
    const tools = createReadingTools({
      root: { ...win, document: doc, requestAnimationFrame: fn => setTimeout(() => fn(Date.now() + 25), 5), cancelAnimationFrame: clearTimeout },
      getContext: () => ctx,
      perfEngine: {
        async revealFloor(id) {
          revealedMesId = id;
          return id === 2 ? mes2 : null;
        },
      },
    });

    const atm = createAtmosphere({
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
      onOpenCatalog: () => tools.openCatalog(),
    });
    atm.refresh();

    const catalogMenuItem = doc.getElementById('stm-option-catalog');
    assert.ok(catalogMenuItem, '三横菜单中应挂载「楼层目录」入口');
    catalogMenuItem.click();
    assert.equal(optionsPanel.style.display, 'none', '点楼层目录应顺手收起三横菜单');
    assert.equal(tools.isCatalogOpen(), true);

    const catalogDock = doc.getElementById('stm-catalog-dock');
    assert.ok(catalogDock);
    const starBtns = catalogDock.querySelectorAll('.stm-catalog-star-btn');
    assert.equal(starBtns.length, 2);
    starBtns[1].click();
    assert.equal(savedMetadataCount >= 1, true, '收藏书签应落盘 chatMetadata');
    assert.ok(Object.prototype.hasOwnProperty.call(ctx.chatMetadata.stm_bookmarks, '2'));

    // 点击第 2 楼跳楼
    const rowBtns = catalogDock.querySelectorAll('.stm-catalog-row-main');
    rowBtns[1].click();
    await new Promise(r => setTimeout(r, 15));
    assert.equal(revealedMesId, 2, '跳楼应调用 perfEngine.revealFloor 自动展开窗口');
    assert.equal(chatEl.scrollTop, 628, '跳楼应精准滚动到目标楼层顶部留白处');
    assert.equal(tools.isCatalogOpen(), false, '跳楼后目录抽屉应自动收起');

    // Aa 抽屉「其它」里的「自动滚动」按钮：点击自动收起 Aa 并浮出右下角药丸
    const readerDock = createReaderDock({
      getContext: () => ctx,
      store,
      onPreviewAtmosphere() {},
      onToggleAutoScroll: () => tools.toggleAutoScroll(),
      isAutoScrollActive: () => tools.isAutoScrollActive(),
    });
    readerDock.open();
    const rdEl = doc.getElementById('stm-reader-dock');
    const autoBtn = rdEl.querySelectorAll('.stm-wr-cap').find(b => b.textContent.includes('自动滚动'));
    assert.ok(autoBtn, 'Aa 抽屉「其它」区应提供极简「自动滚动」胶囊按钮');
    autoBtn.click();
    assert.equal(readerDock.isOpen(), false, '开启自动滚动应自动收起 Aa 抽屉不遮挡阅读');
    assert.equal(tools.isAutoScrollActive(), true);
    assert.equal(tools.isAutoScrollRunning(), true);

    const pill = doc.getElementById('stm-autoscroll-pill');
    assert.ok(pill, '开启自动滚动后应挂载极简悬浮控制药丸');
    assert.equal(tools.getAutoScrollSpeed().id, AUTOSCROLL_SPEEDS[1].id);
    pill.querySelector('.stm-autoscroll-speed').click();
    assert.equal(tools.getAutoScrollSpeed().id, AUTOSCROLL_SPEEDS[2].id, '点速度胶囊应顺次切换档位');

    await new Promise(r => setTimeout(r, 40));
    assert.ok(chatEl.scrollTop > 628, '自动滚动运行期间应平滑推进 #chat.scrollTop');

    // 模拟用户滚轮介入 -> 自动暂停
    tools.pauseAutoScroll('interact');
    assert.equal(tools.isAutoScrollActive(), true);
    assert.equal(tools.isAutoScrollRunning(), false);

    // 点药丸关闭按钮 -> 彻底卸载药丸
    pill.querySelector('.stm-autoscroll-close').click();
    assert.equal(tools.isAutoScrollActive(), false);
    assert.equal(doc.getElementById('stm-autoscroll-pill'), null);

    // 销毁清理校验
    atm.destroy();
    assert.equal(doc.getElementById('stm-option-catalog'), null, '关闭伴侣时三横目录项必须无痕清除');
    readerDock.destroy();
    tools.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.34 wand reader entry & worldbook direct import button: 魔法棒提供排版与背景直达入口，世界书面板顶部支持直接导入世界书', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const wandMenu = doc.createElement('div');
    wandMenu.id = 'extensionsMenu';
    wandMenu.style.display = 'flex';
    doc.body.append(wandMenu);

    const ctx = {
      characterId: 0,
      characters: [{ name: '沈清河', avatar: 'shen.png', data: {} }],
      worldInfo: { world_names: ['旧世界书'], selected_world_info: [] },
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          topbarMode: 'native',
          nativeTopbarHiddenIcons: ['stm-native-reader-button'],
          modules: { reader: true, charCard: true, worldBook: true },
        },
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    let readerOpened = 0;
    const dlg = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge: createModuleBridge({ root: win, getContext: () => ctx, store }),
      onToggleShell() {},
      onOpenReaderDock() {
        readerOpened += 1;
      },
    });
    dlg.installFallbackEntries();

    const wandReaderItem = doc.getElementById('stm-wand-reader-entry');
    assert.ok(wandReaderItem, '魔法棒中应紧跟伴侣设置挂载「排版与背景」入口');
    assert.equal(
      wandReaderItem.children.some(c => c.textContent === '排版与背景'),
      true,
    );
    wandReaderItem.click();
    assert.equal(readerOpened, 1, '点击魔法棒「排版与背景」应打开 Aa 抽屉');
    assert.equal(wandMenu.style.display, 'none', '点击后应顺手收起魔法棒菜单');

    // 关闭排版模块后自动卸载魔法棒入口
    store.update({ modules: { reader: false } });
    dlg.installFallbackEntries();
    assert.equal(doc.getElementById('stm-wand-reader-entry'), null);

    // 恢复开启后再销毁应彻底清理
    store.update({ modules: { reader: true } });
    dlg.installFallbackEntries();
    assert.ok(doc.getElementById('stm-wand-reader-entry'));
    dlg.destroy();
    assert.equal(doc.getElementById('stm-wand-reader-entry'), null);

    // 伴侣世界书顶部栏应直接提供「导入」按钮
    const cwDock = createCharWorldDock({
      getContext: () => ctx,
      store,
    });
    cwDock.open('world');
    const cwEl = doc.getElementById('stm-char-world-dock');
    const importBtn = cwEl?.querySelector('.stm-cw-import-book-btn');
    assert.ok(importBtn, '伴侣世界书顶部工具栏应直接提供「导入」按钮');
    assert.equal(
      importBtn.children.some(c => c.textContent === '导入'),
      true,
    );
    cwDock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.35 preset editor in-place expand/typing debounce & grouped entry toggle never collapses group', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const presetSel = doc.createElement('select');
    presetSel.id = 'settings_preset_openai';
    const pOpt = doc.createElement('option');
    pOpt.value = '0';
    pOpt.textContent = '长文大预设';
    presetSel.append(pOpt);
    presetSel.value = '0';
    doc.body.append(presetSel);

    const oai = {
      openai_max_context: 32768,
      openai_max_tokens: 4096,
      temp_openai: 1,
      stream_openai: true,
      prompts: [
        { identifier: 'p1', name: '规则一', role: 'system', content: '初始内容一' },
        { identifier: 'p2', name: '规则二', role: 'system', content: '初始内容二' },
        { identifier: 'p3', name: '未分组项', role: 'system', content: '外部内容' },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'p1', enabled: true },
            { identifier: 'p2', enabled: true },
            { identifier: 'p3', enabled: true },
          ],
        },
      ],
      extensions: {
        baibaiToolkit: {
          presetPromptGroups: {
            groups: [{ id: 'g1', name: '文风组', order: 0, collapsed: true, enabled: true }],
            prompts: { p1: { groupId: 'g1' }, p2: { groupId: 'g1' } },
          },
        },
      },
    };

    let saveSettingsCalls = 0;
    const ctx = {
      characterId: 0,
      characters: [{ name: '测试角色', avatar: 'p.png' }],
      chatCompletionSettings: oai,
      extensionSettings: { st_mate: { shellEnabled: true, modules: { presets: true } } },
      getPresetManager: () => ({
        getSelectedPresetName: () => '长文大预设',
        getPresetList: () => ({
          presets: [{ name: '长文大预设', ...structuredClone(oai) }],
          preset_names: { 长文大预设: 0 },
        }),
      }),
      saveSettingsDebounced() {
        saveSettingsCalls += 1;
      },
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const dock = createPresetDock({ getContext: () => ctx, store });
    dock.open();

    const dockEl = doc.getElementById('stm-preset-dock');
    const secBefore = dockEl.querySelector('.stm-entry-group-section');
    assert.ok(secBefore, '应渲染预设分组卡片');
    assert.equal(secBefore.classList.contains('is-open'), false, '初始默认折叠');

    // 1. 点击分组标题原地展开（不销毁重造分组外框）
    const groupHeadBtn = secBefore.querySelector('.stm-entry-group-toggle');
    groupHeadBtn.click();
    assert.equal(dockEl.querySelector('.stm-entry-group-section'), secBefore, '展开分组应原地挂载，绝不重建分组节点');
    assert.equal(secBefore.classList.contains('is-open'), true);

    const cards = secBefore.querySelectorAll('.stm-prompt-card');
    assert.equal(cards.length, 2);
    const card1 = cards[0];
    const card2 = cards[1];

    // 2. 在分组内开关条目 p1：原地切换并更新计数为 1/2，分组保持展开且节点不被销毁
    const toggle1 = card1.querySelector('.stm-prompt-toggle');
    toggle1.click();
    assert.equal(dockEl.querySelector('.stm-entry-group-section'), secBefore, '开关组内条目不得销毁分组');
    assert.equal(secBefore.classList.contains('is-open'), true, '开关组内条目后分组必须保持展开');
    assert.equal(secBefore.querySelectorAll('.stm-prompt-card')[1], card2, '兄弟条目节点不得重建');
    assert.equal(secBefore.querySelector('.stm-entry-group-count').textContent, '1/2');
    assert.equal(card1.classList.contains('is-disabled'), true);

    // 3. 点击条目 p1 展开编辑：原地仅挂载 p1 编辑框，兄弟卡片 p2 与外层分组 0 重建
    card1.querySelector('.stm-prompt-main-btn').click();
    assert.equal(secBefore.querySelectorAll('.stm-prompt-card')[1], card2, '展开编辑不得重建兄弟卡片');
    const ta = card1.querySelector('.stm-prompt-textarea');
    assert.ok(ta, '展开后应原地挂载 textarea');

    // 4. 连续快速打字 5 次：同步更新内存内容，但防抖期间不狂刷 saveSettingsDebounced
    const callsBeforeType = saveSettingsCalls;
    for (let i = 1; i <= 5; i += 1) {
      ta.value = `新正文_${i}`;
      ta.dispatchEvent({ type: 'input', target: ta });
    }
    assert.equal(oai.prompts[0].content, '新正文_5', '打字应实时同步内存条目内容');
    assert.equal(saveSettingsCalls, callsBeforeType, '连续打字期间应防抖，不得逐字同步存盘卡死主线程');

    // blur 立即刷盘
    ta.dispatchEvent({ type: 'blur', target: ta });
    await new Promise(r => setTimeout(r, 15));
    assert.ok(saveSettingsCalls > callsBeforeType, '失焦后应立即刷出保存与同步');

    // 5. 即使外部插件把 oai.extensions 里的 collapsed 篡改回 true，刷新渲染时已展开的分组依然保持展开
    oai.extensions.baibaiToolkit.presetPromptGroups.groups[0].collapsed = true;
    card1.querySelector('.stm-reset-link').click(); // 原地收起编辑
    assert.equal(card1.querySelector('.stm-prompt-textarea'), null);
    assert.equal(secBefore.classList.contains('is-open'), true);

    // 触发一次列表重绘（如切筛选再切回），验证会话级展开记忆抵御外部重置
    const filterBtns = dockEl.querySelectorAll('.stm-preset-filter-pill');
    const allFilterBtn = filterBtns.find(b => b.textContent.includes('全部'));
    if (allFilterBtn) allFilterBtn.click();
    assert.equal(
      dockEl.querySelector('.stm-entry-group-section').classList.contains('is-open'),
      true,
      '会话级展开记忆应防止外部把已打开的分组重置折叠',
    );

    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});


test('v0.9.36 TT reliable copy fallback, duplicate ellipsis CSS guard, <br> soft indent, fullscreen editor & worldbook-organizer compat', async () => {
  const { readFileSync } = await import('node:fs');
  const { createFloorActions, copyFloorTextReliably, extractFloorCopyText } = await import(
    '../src/shell/floor-actions.js'
  );
  const { buildPageOverrideCss, syncSoftBreakIndentsInRoot, stripSoftBreakIndents } = await import(
    '../src/shell/atmosphere.js'
  );
  const { openFullscreenTextEditor } = await import('../src/core/fullscreen-text-modal.js');
  const {
    readWorldbookOrganizerGroups,
    readExternalWorldbookLibraryGroups,
    readWorldInfoEntryGroups,
    setWorldInfoEntryGroupEnabled,
  } = await import('../src/modules/char-world-backend.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  // 1. CSS 防回退校验：隐藏原生 .extraMesButtonsHint 防双「···」、手机大字号防顶栏与示意框重叠
  const cssText = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.ok(
    cssText.includes('.mes_buttons > .extraMesButtonsHint'),
    '开启楼层底部操作时必须隐藏酒馆原生 .extraMesButtonsHint，杜绝出现两个「···」',
  );
  assert.ok(
    cssText.includes('.stm-cw-header') &&
      cssText.includes('flex-wrap: wrap;') &&
      cssText.includes('.stm-wf-preset') &&
      cssText.includes('white-space: nowrap;'),
    '设置中心顶栏、伴侣顶栏示意框与世界书顶栏必须具备防挤压换行/防截断样式',
  );

  // 2. TT / WebView 双通道可靠复制：navigator.clipboard.writeText 被拒时自动无感回退 execCommand('copy')
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  let lastCopiedTextareaValue = '';
  let execCopyResult = true;
  doc.execCommand = cmd => {
    if (cmd !== 'copy') return false;
    const ta = doc.body.findAll(n => n.tagName === 'TEXTAREA').at(-1);
    if (ta) lastCopiedTextareaValue = ta.value;
    return execCopyResult;
  };
  const ttWin = {
    navigator: {
      clipboard: {
        writeText: async () => {
          throw new Error('NotAllowedError: Write permission denied.');
        },
      },
    },
    innerWidth: 390,
    innerHeight: 844,
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.window = ttWin;

  try {
    const okFallback = await copyFloorTextReliably('来自 TT 的楼层原文', { root: ttWin, doc });
    assert.equal(okFallback, true, 'writeText 抛错时应自动回退 execCommand 复制成功');
    assert.equal(lastCopiedTextareaValue, '来自 TT 的楼层原文');

    // 验证当双通道全部失败时，绝不伪造勾选对号 (is-copied)
    execCopyResult = false;
    const failedCopy = await copyFloorTextReliably('失败场景', { root: ttWin, doc });
    assert.equal(failedCopy, false, '双通道全失败必须返回 false');

    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    const mes = doc.createElement('div');
    mes.className = 'mes';
    mes.setAttribute('mesid', '1');
    const mesBlock = doc.createElement('div');
    mesBlock.className = 'mes_block';
    const mesText = doc.createElement('div');
    mesText.className = 'mes_text';
    mesText.textContent = '渲染文本';
    mesBlock.append(mesText);
    mes.append(mesBlock);
    chatEl.append(mes);
    doc.body.append(chatEl);

    const ctx = {
      extensionSettings: {},
      chat: [{ mes: '0楼' }, { mes: '1楼完整原始Markdown正文' }],
    };
    assert.equal(
      extractFloorCopyText(mes, () => ctx),
      '1楼完整原始Markdown正文',
      '应优先提取 chat[mesid].mes 原始正文',
    );

    const store = createSettingsStore({ getContext: () => ctx });
    const fa = createFloorActions({ root: ttWin, getContext: () => ctx, store });
    fa.refresh();
    const copyBtn = mesBlock.querySelector('.stm-floor-copy-btn');
    assert.ok(copyBtn);

    // 双通道失败 -> 不得变对号
    execCopyResult = false;
    copyBtn.click();
    await new Promise(r => setTimeout(r, 10));
    assert.equal(copyBtn.classList.contains('is-copied'), false, '复制失败时绝不能假冒对号');

    // execCommand 成功 -> 变对号且剪贴板拿到完整原文
    execCopyResult = true;
    copyBtn.click();
    await new Promise(r => setTimeout(r, 10));
    assert.equal(copyBtn.classList.contains('is-copied'), true, '回退复制成功后才显示对号');
    assert.equal(lastCopiedTextareaValue, '1楼完整原始Markdown正文');
    fa.destroy();

    // 3. 单换行 (<br>) 软分段首行缩进兼容 + 零污染清理
    const indentCss = buildPageOverrideCss(
      { ...store.get().vibe, paragraphIndent: 'indent', paragraphIndentEm: 2 },
      { readerActive: true },
    );
    assert.ok(
      indentCss.includes('.stm-br-indent') && indentCss.includes('width: 2em !important;'),
      '开启缩进时应输出 .stm-br-indent 宽度规则',
    );

    const makeDomNode = (nodeType, tagName, text = '') => {
      const node = {
        nodeType,
        tagName,
        textContent: text,
        parentNode: null,
        childNodes: [],
        style: {},
        attrs: {},
        classList: {
          _set: new Set(),
          add(...cls) { cls.forEach(c => this._set.add(c)); },
          contains(c) { return this._set.has(c); },
        },
        get className() { return [...this.classList._set].join(' '); },
        set className(v) { this.classList._set = new Set(String(v || '').split(/\s+/).filter(Boolean)); },
        setAttribute(k, v) { this.attrs[k] = String(v); },
        hasAttribute(k) { return k in this.attrs; },
        get nextSibling() {
          if (!this.parentNode) return null;
          const idx = this.parentNode.childNodes.indexOf(this);
          return idx >= 0 ? this.parentNode.childNodes[idx + 1] || null : null;
        },
        get previousSibling() {
          if (!this.parentNode) return null;
          const idx = this.parentNode.childNodes.indexOf(this);
          return idx > 0 ? this.parentNode.childNodes[idx - 1] || null : null;
        },
        append(...kids) {
          for (const k of kids) {
            k.parentNode = this;
            this.childNodes.push(k);
          }
        },
        insertBefore(newNode, refNode) {
          newNode.parentNode = this;
          const idx = refNode ? this.childNodes.indexOf(refNode) : -1;
          if (idx >= 0) this.childNodes.splice(idx, 0, newNode);
          else this.childNodes.push(newNode);
        },
        remove() {
          if (!this.parentNode) return;
          const idx = this.parentNode.childNodes.indexOf(this);
          if (idx >= 0) this.parentNode.childNodes.splice(idx, 1);
          this.parentNode = null;
        },
        querySelectorAll(sel) {
          const out = [];
          const walk = n => {
            for (const c of n.childNodes || []) {
              if (c.nodeType === 1) {
                if (
                  (sel === 'p' && c.tagName === 'P') ||
                  (sel === 'br' && c.tagName === 'BR') ||
                  (sel === '.stm-br-indent' && c.classList.contains('stm-br-indent'))
                ) {
                  out.push(c);
                }
                walk(c);
              }
            }
          };
          walk(this);
          return out;
        },
        querySelector(sel) {
          if (sel === '.mes_text') return this.childNodes.find(c => c.classList?.contains('mes_text')) || null;
          return this.querySelectorAll(sel)[0] || null;
        },
      };
      return node;
    };

    const fakeDoc = { createElement: tag => makeDomNode(1, tag.toUpperCase()) };
    const fakeMes = makeDomNode(1, 'DIV');
    fakeMes.className = 'mes';
    const fakeMesText = makeDomNode(1, 'DIV');
    fakeMesText.className = 'mes_text';
    const pNormal = makeDomNode(1, 'P');
    pNormal.append(
      makeDomNode(3, '', '第一段正文。'),
      makeDomNode(1, 'BR'),
      makeDomNode(3, '', '第二段单换行正文。'),
      makeDomNode(1, 'BR'),
      makeDomNode(1, 'BR'),
      makeDomNode(3, '', '第三段双换行后正文。'),
      makeDomNode(1, 'BR'),
      makeDomNode(3, '', '　　已有全角空格不重复缩进。'),
      makeDomNode(1, 'BR'),
      makeDomNode(3, '', '---'),
      makeDomNode(1, 'BR'),
    );
    const pCentered = makeDomNode(1, 'P');
    pCentered.style.textAlign = 'center';
    pCentered.append(makeDomNode(3, '', '居中标题'), makeDomNode(1, 'BR'), makeDomNode(3, '', '居中副标题'));
    fakeMesText.append(pNormal, pCentered);
    fakeMes.append(fakeMesText);

    const insertedCount = syncSoftBreakIndentsInRoot(fakeMes, { active: true, doc: fakeDoc });
    assert.equal(insertedCount, 2, '应只为「第二段」和「第三段」各插 1 枚占位，跳过双<br>首枚/已缩进/分割线/尾<br>/居中段');
    assert.equal(syncSoftBreakIndentsInRoot(fakeMes, { active: true, doc: fakeDoc }), 0, '重复同步保持幂等不重复插入');
    const spacers = fakeMesText.querySelectorAll('.stm-br-indent');
    assert.equal(spacers.length, 2);
    assert.equal(spacers.every(s => s.textContent === ''), true, '占位节点零文本，绝不污染复制与选中');
    assert.equal(stripSoftBreakIndents(fakeMes), 2, '关闭缩进后应一键清空全部占位节点');

    // 4. 全屏文本编辑器弹窗：实时同步文本、更新字数、点完成/Esc安全关闭
    let syncedVal = '初始正文';
    let committedVal = '';
    const modal = openFullscreenTextEditor({
      doc,
      title: '测试条目',
      subtitle: '世界书「测试书」',
      value: syncedVal,
      onInput: v => { syncedVal = v; },
      onCommit: v => { committedVal = v; },
    });
    assert.ok(modal && doc.getElementById('stm-fs-editor-overlay'), '应挂载全屏编辑弹窗');
    modal.textarea.value = '修改后的长篇正文设定';
    modal.textarea.dispatchEvent({ type: 'input', target: modal.textarea });
    assert.equal(syncedVal, '修改后的长篇正文设定');
    modal.overlay.querySelector('.stm-fs-editor-done-btn').click();
    assert.equal(committedVal, '修改后的长篇正文设定');
    assert.equal(doc.getElementById('stm-fs-editor-overlay'), null, '点完成后应关闭并卸载浮层');

    // 5. 世界书使用优化插件 (Mio-Ame/worldbook-organizer) 书本分组 + 条目分组双向兼容
    const wboCtx = {
      characters: [
        { name: '沈清河', avatar: 'shen.png', data: { extensions: { world: '沈清河专属书' } } },
      ],
      extensionSettings: {
        worldbook_organizer: {
          groups: [
            { id: 'grp_style', name: '文风增强', color: '#5b8def' },
            { id: 'grp_world', name: '世界观设定', color: '#4caf84' },
          ],
          assignments: {
            '古风文风库': 'grp_style',
            '九州地理志': 'grp_world',
          },
          aliases: {
            '古风文风库': '古风润色主库',
          },
          notes: {
            '九州地理志': '大明架空地理设定',
          },
          pinnedBooks: ['古风文风库'],
          sectionOrder: ['grp_style', 'grp_world', '__char__', '__ungrouped__'],
        },
        worldbook_entry_groups: {
          books: {
            '九州地理志': {
              groups: [
                { id: 'eg_if', name: '京城支线', mode: 'if_line', collapsed: false },
                { id: 'eg_base', name: '基础地理', mode: 'normal', collapsed: true },
              ],
              assignments: { '1': 'eg_if', '2': 'eg_if', '3': 'eg_base' },
              pinnedGroupIds: ['eg_base'],
            },
          },
        },
      },
    };
    const wboLib = readWorldbookOrganizerGroups({
      getContext: () => wboCtx,
      worldNames: ['古风文风库', '九州地理志', '沈清河专属书', '杂项书'],
    });
    assert.equal(wboLib.available, true);
    assert.equal(wboLib.source, 'worldbookOrganizer');
    assert.equal(wboLib.items[0].name, '置顶世界书');
    assert.deepEqual(wboLib.items[0].books, ['古风文风库']);
    assert.equal(wboLib.items[1].name, '文风增强');
    assert.equal(wboLib.items[1].color, '#5b8def');
    assert.equal(wboLib.metaByBook['古风文风库'].alias, '古风润色主库');
    assert.equal(wboLib.metaByBook['九州地理志'].note, '大明架空地理设定');
    assert.ok(wboLib.groups.some(g => g.name === '角色世界书' && g.books.includes('沈清河专属书')));

    const unifiedExt = readExternalWorldbookLibraryGroups({
      getContext: () => wboCtx,
      worldNames: ['古风文风库', '九州地理志', '沈清河专属书', '杂项书'],
    });
    assert.equal(unifiedExt.source, 'worldbookOrganizer');
    assert.equal(unifiedExt.sourceLabel, '世界书优化分组');

    const mockBook = {
      entries: {
        1: { uid: 1, comment: 'IF1', content: 'A', disable: false },
        2: { uid: 2, comment: 'IF2', content: 'B', disable: true },
        3: { uid: 3, comment: '地理', content: 'C', disable: false },
      },
    };
    const entryGrps = readWorldInfoEntryGroups(mockBook, {
      getContext: () => wboCtx,
      bookName: '九州地理志',
    });
    assert.equal(entryGrps.source, 'worldbookOrganizer');
    assert.equal(entryGrps.groups[0].id, 'eg_base', '置顶分组应排在首位');
    assert.equal(entryGrps.groups[1].mode, 'if_line', '应保留 IF 线模式徽标');

    const offRes = setWorldInfoEntryGroupEnabled(mockBook, 'eg_if', false, {
      getContext: () => wboCtx,
      bookName: '九州地理志',
    });
    assert.equal(offRes.ok, true);
    assert.equal(mockBook.entries[1].disable, true);
    assert.equal(mockBook.entries[2].disable, true);
    const onRes = setWorldInfoEntryGroupEnabled(mockBook, 'eg_if', true, {
      getContext: () => wboCtx,
      bookName: '九州地理志',
    });
    assert.equal(onRes.ok, true);
    assert.equal(onRes.restoredFromMemory, true);
    assert.equal(mockBook.entries[1].disable, false, '应精准恢复之前开启的 #1');
    assert.equal(mockBook.entries[2].disable, true, '原来关闭的 #2 保持关闭');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});


test('v0.9.37 prompt visual reorder skips ghost IDs, swaps interleaved group members in 1 click, hops collapsed groups & protects entryGrouping anchors', async () => {
  const {
    movePromptEntryOrder,
    movePromptEntryVisualOrder,
    readOrderedPromptEntries,
    readPresetPromptGroups,
  } = await import('../src/modules/preset-backend.js');
  const { createPresetDock } = await import('../src/modules/preset-dock.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  // 1. 无分组但 prompt_order 夹杂残留孤儿 ID：点一次上移直接跨过全部孤儿与上一条可见条目对调
  const ghostOai = {
    prompts: [
      { identifier: 'a', name: '甲', role: 'system', content: 'A' },
      { identifier: 'b', name: '乙', role: 'system', content: 'B' },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'a', enabled: true },
          { identifier: 'deleted_ghost_1', enabled: true },
          { identifier: 'deleted_ghost_2', enabled: false },
          { identifier: 'b', enabled: true },
        ],
      },
    ],
  };
  assert.equal(movePromptEntryOrder(ghostOai, 'b', 'up'), true);
  assert.deepEqual(
    readOrderedPromptEntries(ghostOai).entries.map(e => e.identifier),
    ['b', 'a'],
    '应一步跳过残留孤儿 ID 直接与「甲」对调',
  );

  // 2. 分组内成员在 prompt_order 中与外组交错 + 未分组条目跨越整组
  const groupedOai = {
    prompts: [
      { identifier: 'g1_a', name: '结尾断点3.0', role: 'system', content: '1' },
      { identifier: 'g2_1', name: '文风1', role: 'system', content: 'w1' },
      { identifier: 'g2_2', name: '文风2', role: 'system', content: 'w2' },
      { identifier: 'g1_b', name: 'char中心', role: 'system', content: '2' },
      { identifier: 'free_tail', name: '未分组尾条', role: 'system', content: 'f' },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'g1_a', enabled: true },
          { identifier: 'g2_1', enabled: true },
          { identifier: 'g2_2', enabled: true },
          { identifier: 'g1_b', enabled: true },
          { identifier: 'free_tail', enabled: true },
        ],
      },
    ],
    extensions: {
      baibaiToolkit: {
        presetPromptGroups: {
          groups: [
            { id: 'grp_1', name: '防八股', order: 0, collapsed: false },
            { id: 'grp_2', name: '文风', order: 1, collapsed: true },
          ],
          prompts: {
            g1_a: { groupId: 'grp_1' },
            g1_b: { groupId: 'grp_1' },
            g2_1: { groupId: 'grp_2' },
            g2_2: { groupId: 'grp_2' },
          },
        },
      },
    },
  };

  // g1_b 虽被 g2_1/g2_2 隔开，点一次上移必须立刻排到 g1_a 前面（组内所见即所得一步对调）
  assert.equal(movePromptEntryVisualOrder(groupedOai, 'g1_b', 'up'), true);
  const g1OrderAfterUp = readOrderedPromptEntries(groupedOai)
    .entries.filter(e => ['g1_a', 'g1_b'].includes(e.identifier))
    .map(e => e.identifier);
  assert.deepEqual(g1OrderAfterUp, ['g1_b', 'g1_a'], '交错分布的组内条目应 1 步视觉上移');

  // 已在组首的 g1_b 不可继续上移串组；组尾的 g1_a 不可继续下移串组
  assert.equal(movePromptEntryVisualOrder(groupedOai, 'g1_b', 'up'), false);
  assert.equal(movePromptEntryVisualOrder(groupedOai, 'g1_a', 'down'), false);

  // 未分组尾条 free_tail 点一次上移，应一步跨越整组 grp_2 (2条)，而不是陷进 grp_2 里
  assert.equal(movePromptEntryVisualOrder(groupedOai, 'free_tail', 'up'), true);
  const idsAfterHop = readOrderedPromptEntries(groupedOai).entries.map(e => e.identifier);
  assert.ok(
    idsAfterHop.indexOf('free_tail') < idsAfterHop.indexOf('g2_1'),
    '未分组条目上移应一步跨越紧邻的整个折叠分组',
  );

  // 3. 区间锚定型 entryGrouping：组内首末条目对调时自动更新 startIdentifier / endIdentifier，绝不丢出分组
  const rangeOai = {
    prompts: [
      { identifier: 'r1', name: '组首', role: 'system', content: '1' },
      { identifier: 'r2', name: '组中', role: 'system', content: '2' },
      { identifier: 'r3', name: '组尾', role: 'system', content: '3' },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'r1', enabled: true },
          { identifier: 'r2', enabled: true },
          { identifier: 'r3', enabled: true },
        ],
      },
    ],
    extensions: {
      entryGrouping: [
        { id: 'eg1', name: '区间组', startIdentifier: 'r1', endIdentifier: 'r3', mode: 'inclusive', collapsed: false },
      ],
    },
  };
  assert.equal(movePromptEntryVisualOrder(rangeOai, 'r3', 'up'), true);
  assert.equal(rangeOai.extensions.entryGrouping[0].endIdentifier, 'r2', '组尾上移后应同步更新 endIdentifier 保持整组完整');
  const rangeGroupsAfter = readPresetPromptGroups(rangeOai);
  assert.deepEqual(
    Object.keys(rangeGroupsAfter.prompts).sort(),
    ['r1', 'r2', 'r3'],
    '对调区间组首尾条目后，全部 3 条仍归属原分组不得丢失',
  );

  // 4. UI 层校验：分组首条上移按钮与分组末条下移按钮准确置灰，防止误导玩家
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;
  try {
    const presetSel = doc.createElement('select');
    presetSel.id = 'settings_preset_openai';
    const pOpt = doc.createElement('option');
    pOpt.value = '0';
    pOpt.textContent = '分组测试预设';
    presetSel.append(pOpt);
    presetSel.value = '0';
    doc.body.append(presetSel);

    const ctx = {
      chatCompletionSettings: groupedOai,
      extensionSettings: {},
      saveSettingsDebounced() {},
      getPresetManager: () => ({
        getSelectedPresetName: () => '分组测试预设',
        getPresetList: () => ({ presets: [groupedOai], preset_names: { 分组测试预设: 0 } }),
      }),
    };
    const store = createSettingsStore({ getContext: () => ctx });
    const dock = createPresetDock({ getContext: () => ctx, store });
    dock.open();

    const dockEl = doc.getElementById('stm-preset-dock');
    const cards = dockEl.querySelectorAll('.stm-prompt-card');
    const firstInGrp = cards.find(c => c.dataset.promptId === 'g1_b');
    const lastInGrp = cards.find(c => c.dataset.promptId === 'g1_a');
    assert.ok(firstInGrp && lastInGrp);
    const firstOrderBtns = firstInGrp.querySelectorAll('.stm-prompt-order-btn');
    const lastOrderBtns = lastInGrp.querySelectorAll('.stm-prompt-order-btn');
    // 顺序为 [copyBtn, upBtn, downBtn]
    assert.equal(firstOrderBtns[1].disabled, true, '分组内第一条的上移箭头应置灰');
    assert.equal(firstOrderBtns[2].disabled, false, '分组内第一条的下移箭头应可点');
    assert.equal(lastOrderBtns[1].disabled, false, '分组内最后一条的上移箭头应可点');
    assert.equal(lastOrderBtns[2].disabled, true, '分组内最后一条的下移箭头应置灰');
    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});


test('v0.9.37 tidy three-tab options menu: 三横菜单/魔法棒/扩展栏三切面板，支持三横项逐条外露与收纳、含无ID扩展项与楼层目录', async () => {
  const { createAtmosphere, discoverOptionsMenuEntries } = await import(
    '../src/shell/atmosphere.js'
  );
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const optionsWrap = doc.createElement('div');
    optionsWrap.id = 'options';
    const optionsContent = doc.createElement('div');
    optionsContent.className = 'options-content';

    const makeOpt = (id, text, cls = '') => {
      const a = doc.createElement('a');
      if (id) a.id = id;
      if (cls) a.className = cls;
      const sp = doc.createElement('span');
      sp.textContent = text;
      a.append(sp);
      return a;
    };

    // 模拟酒馆原生重复隐藏项（.displayNone）+ 常规项 + 默认低频项 + 第三方无 ID 项（如 TT 切换全屏）
    const hiddenDupClose = makeOpt('option_close_chat', '关闭聊天', 'displayNone');
    const hiddenSettings = makeOpt('option_settings', '切换面板', 'displayNone');
    const optAn = makeOpt('option_toggle_AN', '作者注释');
    const optCfg = makeOpt('option_toggle_CFG', 'CFG缩放');
    const optRegen = makeOpt('option_regenerate', '重新生成');
    const optSelect = makeOpt('option_select_chat', '管理聊天文件');
    const optDel = makeOpt('option_delete_mes', '删除消息');
    const optClose = makeOpt('option_close_chat', '关闭聊天');
    const optFullscreen = makeOpt('', '切换全屏');

    optionsContent.append(
      hiddenDupClose,
      hiddenSettings,
      optAn,
      optCfg,
      optRegen,
      optSelect,
      optDel,
      optClose,
      optFullscreen,
    );
    optionsWrap.append(optionsContent);
    doc.body.append(optionsWrap);

    const ctx = {
      extensionSettings: {},
      powerUserSettings: { theme: '默认主题' },
      mainApi: 'openai',
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'a.png', name: '沈清河' }],
      chat: [{ name: '沈清河', is_user: false, mes: '你好' }],
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const atmosphere = createAtmosphere({
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
      onOpenCatalog: () => {},
    });
    atmosphere.refresh();

    // 默认：作者注释/CFG 在折叠夹，楼层目录/批量删除/切换全屏在主列表，且跳过 .displayNone 占位
    const discovered = discoverOptionsMenuEntries(doc);
    const keys = discovered.map(e => e.key);
    assert.ok(keys.includes('option_regenerate'));
    assert.ok(keys.includes('stm-option-catalog'), '应自动发现伴侣追加的「楼层目录」');
    assert.ok(keys.includes('txt:切换全屏'), '应自动发现无 ID 的第三方三横项（如切换全屏）');
    assert.equal(keys.includes('option_settings'), false, '应过滤 .displayNone 隐藏占位项');
    assert.equal(
      keys.filter(k => k === 'option_close_chat').length,
      1,
      '重复的 #option_close_chat 只应出现一次',
    );

    // 打开设置中心 -> 界面整理子页：应渲染 3 个分段页签（三横菜单 | 魔法棒 | 扩展栏），且自动默认停在「三横菜单」
    const dialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      stmVersion: '0.9.37',
    });
    dialog.open('tidy');
    const dlgEl = doc.getElementById('stm-settings-dialog');
    const tabs = dlgEl.querySelectorAll('.stm-tidy-subtab');
    assert.deepEqual(
      tabs.map(b => b.dataset.stmTidyTab),
      ['options', 'wand', 'extensions'],
      '界面整理应升级为「三横菜单 | 魔法棒 | 扩展栏」三切分段条',
    );
    assert.equal(tabs[0].classList.contains('is-active'), true, '存在三横菜单项时默认选中三横菜单页签');

    const toggleOptRow = (titleText, desired) => {
      const row = dlgEl
        .querySelectorAll('.stm-switch-card')
        .find(r => r.querySelector('.stm-switch-title')?.textContent === titleText);
      assert.ok(row, `三横菜单页签应列出开关：${titleText}`);
      const input = row.querySelector('.stm-switch-input');
      input.checked = desired;
      input.dispatchEvent({ type: 'change', target: input });
    };

    // 收纳「批量删除」「切换全屏」「楼层目录」，并将默认低频「作者注释」外露
    toggleOptRow('批量删除', false);
    toggleOptRow('切换全屏', false);
    toggleOptRow('楼层目录', false);
    toggleOptRow('作者注释', true);

    atmosphere.refresh();
    const morePanel = optionsContent.querySelector('.stm-options-more-panel');
    assert.ok(morePanel, '应存在底部折叠夹 .stm-options-more-panel');
    assert.equal(optDel.parentNode, morePanel, '手动关闭「批量删除」应收入折叠夹');
    assert.equal(optFullscreen.parentNode, morePanel, '手动关闭无 ID 的「切换全屏」应收入折叠夹');
    assert.ok(
      morePanel.children.some(n => n.id === 'stm-option-catalog'),
      '手动关闭「楼层目录」应留在折叠夹，不得被强行拉出',
    );
    assert.equal(optAn.parentNode, optionsContent, '手动开启「作者注释」应外露回三横主列表');
    assert.equal(optCfg.parentNode, morePanel, '未改动的「CFG缩放」继续保持在折叠夹');

    // 点「全部外露」后折叠夹自动清空卸除
    const showAllBtn = dlgEl
      .querySelectorAll('.stm-text-btn')
      .find(b => b.textContent === '全部外露');
    assert.ok(showAllBtn, '应提供「全部外露」一键重置按钮');
    showAllBtn.click();
    atmosphere.refresh();
    assert.equal(optionsContent.querySelector('.stm-options-more'), null, '全部外露时不应残留空折叠夹');
    assert.equal(optDel.parentNode, optionsContent);
    assert.equal(optCfg.parentNode, optionsContent);

    dialog.destroy();
    atmosphere.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.37 Moon Note theme desync fix & safe removal: 启用观月札记不触发原生导入弹窗、#themes 去重且支持一键安全移除不误删其他美化', async () => {
  const {
    MOON_NOTE_THEME_DAY_NAME,
    MOON_NOTE_THEME_NIGHT_NAME,
    applyMoonNoteTheme,
    listSavedMoonNoteThemes,
    removeSavedMoonNoteThemes,
  } = await import('../src/core/companion-kit.js');
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');
  const fs = await import('node:fs');
  const moonBase = JSON.parse(
    fs.readFileSync(
      new URL('../assets/themes/观月札记V1.1.3.json', import.meta.url),
      'utf8',
    ),
  );

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const themeSelect = doc.createElement('select');
    themeSelect.id = 'themes';
    const userOpt = doc.createElement('option');
    userOpt.value = '我的心头好美化';
    userOpt.textContent = '我的心头好美化';
    userOpt.selected = true;
    themeSelect.append(userOpt);
    themeSelect.value = '我的心头好美化';
    doc.body.append(themeSelect);

    let selectChangeCount = 0;
    themeSelect.addEventListener('change', () => {
      selectChangeCount += 1;
    });

    // 放置原生 #ui_preset_import_file，验证启用观月札记绝不再派发其 change 事件（彻底消除 @import 阻塞弹窗）
    const importInput = doc.createElement('input');
    importInput.id = 'ui_preset_import_file';
    importInput.files = null;
    let importTriggered = 0;
    importInput.addEventListener('change', () => {
      importTriggered += 1;
    });
    doc.body.append(importInput);

    // 放置原生 #ui-preset-update-button，验证仅在 power_user.theme 确认为观月札记时才触发一次内存同步
    const updateBtn = doc.createElement('div');
    updateBtn.id = 'ui-preset-update-button';
    let updateClicks = 0;
    updateBtn.addEventListener('click', () => {
      updateClicks += 1;
    });
    doc.body.append(updateBtn);

    const savedNames = [];
    const deletedNames = [];
    const ctx = {
      powerUserSettings: { theme: '我的心头好美化' },
      extensionSettings: {},
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
    };
    const fakePu = {
      power_user: ctx.powerUserSettings,
      applyPowerUserSettings() {},
    };
    const mockFetch = async (url, init = {}) => {
      const href = String(url);
      if (href.includes('api/themes/save')) {
        const body = JSON.parse(init.body || '{}');
        savedNames.push(body.name);
        return { ok: true, status: 200 };
      }
      if (href.includes('api/themes/delete')) {
        const body = JSON.parse(init.body || '{}');
        deletedNames.push(body.name);
        // 模拟其中一个旧幽灵项返回 404，依然应干净移除其下拉框项
        if (body.name === MOON_NOTE_THEME_NIGHT_NAME) {
          return { ok: false, status: 404 };
        }
        return { ok: true, status: 200 };
      }
      return { ok: false, status: 404 };
    };

    // 先人为塞入一个重复的观月札记项和一个幽灵静夜项，验证自动去重与全部识别
    const dupDay = doc.createElement('option');
    dupDay.value = MOON_NOTE_THEME_DAY_NAME;
    dupDay.textContent = MOON_NOTE_THEME_DAY_NAME;
    const ghostNight = doc.createElement('option');
    ghostNight.value = MOON_NOTE_THEME_NIGHT_NAME;
    ghostNight.textContent = MOON_NOTE_THEME_NIGHT_NAME;
    themeSelect.append(dupDay, ghostNight);

    await applyMoonNoteTheme('day', {
      getContext: () => ctx,
      fetchImpl: mockFetch,
      doc,
      powerUserModule: fakePu,
      rawThemeData: moonBase,
    });
    assert.equal(importTriggered, 0, '严禁再触发 #ui_preset_import_file 导致 @import 拦截弹窗');
    assert.equal(savedNames[0], MOON_NOTE_THEME_DAY_NAME);
    assert.equal(
      themeSelect.children.filter(o => o.value === MOON_NOTE_THEME_DAY_NAME).length,
      1,
      '#themes 下拉框不得产生重复的观月札记选项',
    );
    assert.deepEqual(
      listSavedMoonNoteThemes({ doc, getContext: () => ctx }),
      [MOON_NOTE_THEME_DAY_NAME, MOON_NOTE_THEME_NIGHT_NAME],
    );

    // 验证「原生与设置」弹窗展示「切换观月札记」与二次确认「移除已存观月札记」按钮
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const dlg = createSettingsDialog({ getContext: () => ctx, store, stmVersion: '0.9.37' });
    dlg.open('native');
    const dlgEl = doc.getElementById('stm-settings-dialog');
    const openPickerBtn = dlgEl.querySelector('.stm-companion-theme-btn');
    assert.ok(openPickerBtn);
    openPickerBtn.click();
    const rmBtn = dlgEl.querySelector('.stm-moon-note-remove-btn');
    assert.ok(rmBtn, '主题库存在观月札记时应在展开栏展示安全移除按钮');
    rmBtn.click();
    assert.ok(dlgEl.querySelector('.stm-moon-note-remove-confirm'), '点击移除后先进入二次确认防误点');
    dlg.destroy();

    // 调用 removeSavedMoonNoteThemes：严格仅删除观月札记（含 404 幽灵项），绝不删「我的心头好美化」，并自动切回原美化
    const rmRes = await removeSavedMoonNoteThemes({
      getContext: () => ctx,
      fetchImpl: mockFetch,
      doc,
      powerUserModule: fakePu,
    });
    assert.equal(rmRes.ok, true);
    assert.deepEqual(deletedNames, [MOON_NOTE_THEME_DAY_NAME, MOON_NOTE_THEME_NIGHT_NAME]);
    assert.equal(
      deletedNames.includes('我的心头好美化'),
      false,
      '绝不得向服务端请求删除任何非观月札记的用户主题',
    );
    assert.deepEqual(
      themeSelect.children.map(o => o.value),
      ['我的心头好美化'],
      '移除后 #themes 仅保留用户原美化',
    );
    assert.equal(rmRes.switchedTo, '我的心头好美化');
    assert.equal(ctx.powerUserSettings.theme, '我的心头好美化');
    assert.ok(selectChangeCount >= 1, '切回原美化时应触发 #themes change 以通知宿主重载主题');

    // 验证若用户新启用未存在过的模式，会在 power_user.theme 匹配时触发 #ui-preset-update-button 同步进宿主内存数组
    await applyMoonNoteTheme('night', {
      getContext: () => ctx,
      fetchImpl: mockFetch,
      doc,
      powerUserModule: fakePu,
      rawThemeData: moonBase,
    });
    assert.equal(updateClicks, 1, '首次写入新观月札记模式应安全触发 #ui-preset-update-button 同步内存列表');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.37 preset batch organize & batch delete: 预设批量整理支持多选收进仓库/移回常用与二次确认批量删除，自动锁定当前预设', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const presetNamesObj = {
      当前主力预设: 0,
      旧测试预设A: 1,
      旧测试预设B: 2,
      备用古风预设: 3,
    };
    const presetsArr = [
      { prompts: [], prompt_order: [] },
      { prompts: [], prompt_order: [] },
      { prompts: [], prompt_order: [] },
      { prompts: [], prompt_order: [] },
    ];
    let activePresetName = '当前主力预设';

    const selectEl = doc.createElement('select');
    selectEl.id = 'settings_preset_openai';
    const syncSelectOptions = () => {
      selectEl.replaceChildren();
      for (const [name, idx] of Object.entries(presetNamesObj)) {
        const opt = doc.createElement('option');
        opt.value = String(idx);
        opt.textContent = name;
        opt.selected = name === activePresetName;
        selectEl.append(opt);
      }
      selectEl.value = String(presetNamesObj[activePresetName] ?? 0);
    };
    syncSelectOptions();
    doc.body.append(selectEl);

    const deletedApiNames = [];
    globalThis.fetch = async (url, init = {}) => {
      const href = String(url);
      if (href.includes('api/presets/delete')) {
        const body = JSON.parse(init.body || '{}');
        deletedApiNames.push(body.name);
        delete presetNamesObj[body.name];
        syncSelectOptions();
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    };

    const ctx = {
      mainApi: 'openai',
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'charA.png', name: '沈清河' }],
      chat: [{ name: '沈清河', is_user: false, mes: '开场白' }],
      chatCompletionSettings: presetsArr[0],
      extensionSettings: {
        st_mate: {
          presetStudio: {
            charBindings: { 'char:charA.png': '旧测试预设A' },
            archivedPresets: [],
          },
        },
      },
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
      getPresetManager: () => ({
        getSelectedPresetName: () => activePresetName,
        getPresetList: () => ({ presets: presetsArr, preset_names: presetNamesObj }),
        deletePreset: async name => {
          deletedApiNames.push(name);
          delete presetNamesObj[name];
          syncSelectOptions();
          return true;
        },
      }),
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const dock = createPresetDock({ getContext: () => ctx, store });
    dock.open();

    const dockEl = doc.getElementById('stm-preset-dock');
    const batchToggleBtn = dockEl.querySelector('.stm-preset-batch-toggle');
    assert.ok(batchToggleBtn, '多套预设时应在预设工具栏展示「批量整理」按钮');
    batchToggleBtn.click();

    // 批量模式下，当前使用预设的按钮必须禁用锁定，不得被全选
    const activeCard = dockEl
      .querySelectorAll('.stm-preset-item-wrap')
      .find(c => c.classList.contains('is-active'));
    const activePickBtn = activeCard?.querySelector('.stm-preset-pick-btn');
    assert.ok(activePickBtn, '应能定位当前使用中的预设行按钮');
    assert.equal(activePickBtn.disabled, true, '批量整理时当前使用中的预设必须自动锁定禁止勾选');

    const selectAllBtn = dockEl.querySelector('.stm-preset-batch-select-all');
    assert.ok(selectAllBtn);
    selectAllBtn.click();
    assert.match(
      dockEl.querySelector('.stm-preset-batch-count').textContent,
      /已选 3 套/,
      '全选可整理项应选中除当前使用预设外的全部 3 套预设',
    );

    // 1. 批量收进仓库
    dockEl.querySelector('.stm-preset-batch-archive-btn').click();
    assert.deepEqual(
      [...store.get().presetStudio.archivedPresets].sort(),
      ['备用古风预设', '旧测试预设A', '旧测试预设B'].sort(),
      '批量收进仓库应一次性归档全部勾选预设',
    );

    // 切至「预设仓库」页签，勾选「旧测试预设A」「旧测试预设B」执行二次确认批量删除
    const archiveTabBtn = dockEl
      .querySelectorAll('.stm-vault-tab')
      .find(b => [b.textContent, ...(b.children || []).map(c => c.textContent)].join('').includes('预设仓库'));
    assert.ok(archiveTabBtn, '应能找到「预设仓库」页签按钮');
    archiveTabBtn.click();
    const pickByName = targetName => {
      const btn = dockEl
        .querySelectorAll('.stm-preset-pick-btn')
        .find(b => b.querySelector('.stm-preset-item-name')?.textContent === targetName);
      assert.ok(btn, `应能找到预设行：${targetName}`);
      btn.click();
    };
    pickByName('旧测试预设A');
    pickByName('旧测试预设B');

    const batchDelBtn = dockEl.querySelector('.stm-preset-batch-del-btn');
    assert.ok(batchDelBtn && !batchDelBtn.disabled);
    batchDelBtn.click();
    const confirmDelBtn = dockEl.querySelector('.stm-preset-batch-confirm-btn');
    assert.ok(confirmDelBtn, '批量删除前必须经过二次确认');
    confirmDelBtn.click();
    await new Promise(r => setTimeout(r, 30));

    assert.deepEqual(deletedApiNames, ['旧测试预设A', '旧测试预设B']);
    assert.equal(presetNamesObj['当前主力预设'], 0, '当前激活预设完好保留');
    assert.equal(presetNamesObj['备用古风预设'], 3, '未勾选的预设完好保留');
    assert.equal(
      store.get().presetStudio.charBindings['char:charA.png'],
      undefined,
      '批量删除后自动清理残留角色卡绑定死链',
    );

    // 剩余的「备用古风预设」可批量移回常用
    pickByName('备用古风预设');
    dockEl.querySelector('.stm-preset-batch-archive-btn').click();
    assert.deepEqual(store.get().presetStudio.archivedPresets, [], '批量移回常用应清空仓库归档标记');

    dock.destroy();
  } finally {
    globalThis.fetch = prevFetch;
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});


test('v0.9.38 diagnostics include TavernHelper scripts (global/preset/char, zero privacy) & persona minVersion 1.1.13', async () => {
  const {
    COMPANION_PLUGINS,
    buildEnvironmentDiagnosticReport,
    collectTavernHelperScriptsSummary,
  } = await import('../src/core/suite-guard.js');

  const personaSpec = COMPANION_PLUGINS.find(p => p.registryId === 'yantai-persona-studio');
  assert.equal(personaSpec?.minVersion, '1.2.5', '砚台·人设馆自动同步水位线应升至 1.2.5');

  const ctx = {
    characterId: 0,
    characters: [
      {
        avatar: 'secret_char_avatar.png',
        name: '机密角色卡名',
        data: {
          extensions: {
            tavern_helper: [
              [
                'scripts',
                [
                  { type: 'script', name: '古风状态栏脚本', enabled: true, content: 'sk-secret-do-not-leak' },
                  { type: 'script', name: '未启用彩蛋脚本', enabled: false },
                ],
              ],
            ],
          },
        },
      },
    ],
    chatCompletionSettings: {
      preset_settings_openai: '测试预设甲',
      extensions: {
        tavern_helper: {
          scripts: [
            { type: 'script', name: '预设排版助手', enabled: true },
            { type: 'script', name: '预设旧版脚本', enabled: false },
          ],
        },
      },
    },
    extensionSettings: {
      tavern_helper: {
        script: {
          enabled: {
            global: true,
            presets: ['测试预设甲'],
            characters: ['secret_char_avatar.png'],
          },
          scripts: [
            { type: 'script', name: '美化助手 v1.5', enabled: true, content: 'secret_code()' },
            { type: 'script', name: '联机脚本-v3.1.8', enabled: false },
            {
              type: 'folder',
              name: '世界书合集',
              enabled: true,
              scripts: [
                { type: 'script', name: '世界书优化脚本', enabled: true },
                { type: 'script', name: '文件夹内停用项', enabled: false },
              ],
            },
            {
              type: 'folder',
              name: '已关闭文件夹',
              enabled: false,
              scripts: [{ type: 'script', name: '不应算启用的子脚本', enabled: true }],
            },
          ],
        },
      },
    },
    powerUserSettings: { theme: '江湖·昼夜' },
    saveSettingsDebounced() {},
  };

  const summary = collectTavernHelperScriptsSummary({ getContext: () => ctx });
  assert.equal(summary.detected, true);
  assert.deepEqual(summary.globalActive, ['美化助手 v1.5', '世界书优化脚本']);
  assert.equal(summary.globalDisabledCount, 3, '停用脚本与关闭文件夹内的子脚本均记为停用');
  assert.deepEqual(summary.presetActive, ['预设排版助手']);
  assert.deepEqual(summary.charActive, ['古风状态栏脚本']);

  const store = createSettingsStore({ getContext: () => ctx });
  store.hydrate();
  const report = buildEnvironmentDiagnosticReport({
    getContext: () => ctx,
    store,
    stmVersion: '0.9.38',
  });
  assert.match(report, /顶栏=原版顶栏/);
  assert.match(report, /酒馆助手全局脚本 \(总开关=开 · 2 启用 \/ 3 停用\): 美化助手 v1\.5, 世界书优化脚本/);
  assert.match(report, /当前预设脚本 \(允许 · 1 启用 \/ 1 停用\): 预设排版助手/);
  assert.match(report, /当前角色卡脚本 \(允许 · 1 启用 \/ 1 停用\): 古风状态栏脚本/);
  // 零隐私硬性校验：绝不泄露角色名、头像名、脚本源码或密钥
  assert.equal(report.includes('机密角色卡名'), false);
  assert.equal(report.includes('secret_char_avatar'), false);
  assert.equal(report.includes('sk-secret-do-not-leak'), false);
  assert.equal(report.includes('secret_code'), false);
});

test('in-chat character profile quick switcher & body display:block anti-leak topbar shield', async () => {
  // 1. style.css 必须锁定 html body.stm-shell-active { display: block !important; } 防止对话内未隔离正则把原生顶栏居中扯到屏幕正中
  const { readFileSync } = await import('node:fs');
  const cssRaw = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.match(
    cssRaw,
    /html body\.stm-shell-active\s*\{\s*display:\s*block\s*!important;\s*\}/,
    'style.css 应具备 body display:block !important 防污染护盾',
  );

  // 2. 对话中「角色档案 / 群聊档案」顶部快切条：点击展开可搜索名录、标出当前角色、点击当前返回档案、点击其他角色一步直切并收起抽屉
  const prevDoc = globalThis.document;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  try {
    const { createCharWorldDock } = await import('../src/modules/char-world-dock.js');
    const selectedCalls = [];
    const ctx = {
      characterId: 0,
      groupId: null,
      characters: [
        {
          name: '祁冷',
          avatar: 'qileng.png',
          description: '当前正在聊天的角色',
          date_last_chat: 3000,
          data: { tags: ['现代'] },
        },
        {
          name: '张嘉宁',
          avatar: 'zhangjianing.png',
          description: '另一位角色卡',
          date_last_chat: 2000,
          data: { tags: ['校园'] },
        },
      ],
      groups: [
        {
          id: 'grp-1',
          name: '夜雨茶馆群',
          members: ['qileng.png', 'zhangjianing.png'],
          date_last_chat: 1000,
        },
      ],
      extensionSettings: {},
      saveSettingsDebounced() {},
      async selectCharacterById(chid, opts) {
        selectedCalls.push({ chid, opts });
        ctx.characterId = chid;
      },
    };

    const store = createSettingsStore({ getContext: () => ctx });
    const dock = createCharWorldDock({
      getContext: () => ctx,
      store,
    });

    dock.open('char');
    const dockNode = doc.getElementById('stm-char-world-dock');
    const readDeepText = node =>
      [node?.textContent || '', ...((node?.children || []).map(readDeepText))].join('');

    // 默认在角色档案页顶部展示快切条（共 3 位：2 单卡 + 1 群聊）
    const switcherBar = dockNode.querySelector('.stm-cw-switcher-bar');
    assert.ok(switcherBar, '对话内角色档案顶部应显示快切条');
    assert.ok(readDeepText(switcherBar).includes('切换角色 / 群聊'));
    assert.ok(readDeepText(switcherBar).includes('3'));

    // 点击快切条原地展开可搜索带头像名录
    await switcherBar.click();
    await new Promise(r => setTimeout(r, 10));

    const dirCard = dockNode.querySelector('.stm-cw-dir-card.is-in-chat-switcher');
    assert.ok(dirCard, '点击快切条后原地展开对话内切换名录');
    assert.ok(dirCard.querySelector('.stm-cw-dir-back-btn'), '顶部提供「返回档案」按钮');

    const rows = dirCard.querySelector('.stm-cw-dir-list').querySelectorAll('.stm-cw-dir-row');
    assert.equal(rows.length, 3, '名录同时包含单人角色卡与群聊');
    assert.equal(rows[0].classList.contains('is-current'), true, '当前对话角色高亮标出');
    assert.ok(readDeepText(rows[0]).includes('当前'), '当前对话角色右侧显示「当前」徽章');
    assert.ok(readDeepText(rows[1]).includes('切换 ›'), '其他角色右侧提示「切换 ›」');

    // 点当前角色：只返回档案，不重复触发 selectCharacterById
    await rows[0].click();
    await new Promise(r => setTimeout(r, 10));
    assert.equal(selectedCalls.length, 0, '点击当前角色不触发重载');
    assert.ok(dockNode.querySelector('.stm-cw-switcher-bar'), '点击当前角色回到角色档案页');

    // 再次展开并测试搜索过滤 + 点击另一角色直接秒切并收起面板
    await dockNode.querySelector('.stm-cw-switcher-bar').click();
    await new Promise(r => setTimeout(r, 10));
    const searchInput = dockNode.querySelector('.stm-cw-dir-search');
    searchInput.value = '校园';
    searchInput.dispatchEvent({ type: 'input' });
    const filteredRows = dockNode.querySelector('.stm-cw-dir-list').querySelectorAll('.stm-cw-dir-row');
    assert.equal(filteredRows.length, 1, '支持按标签实时搜索过滤');
    assert.ok(readDeepText(filteredRows[0]).includes('张嘉宁'));

    await filteredRows[0].click();
    await new Promise(r => setTimeout(r, 10));
    assert.equal(selectedCalls.length, 1, '点击目标角色立即触发切卡');
    assert.equal(selectedCalls[0].chid, 1);
    assert.equal(dock.isOpen(), false, '切换角色后自动收起抽屉');

    // 重新打开抽屉应默认回到新角色档案页，而非滞留在切换列表或残留旧搜索词
    dock.open('char');
    assert.ok(dockNode.querySelector('.stm-cw-switcher-bar'), '重开抽屉默认显示新角色档案页');
    assert.equal(dockNode.querySelector('.stm-cw-dir-card'), null, '重开抽屉不滞留在名录页');

    // 群聊档案页同样显示快切条
    ctx.characterId = undefined;
    ctx.groupId = 'grp-1';
    await dock.handleChatChanged();
    assert.ok(dockNode.querySelector('.stm-cw-switcher-bar'), '群聊档案页顶部同样显示快切条');

    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.9.40 fixes: fullscreen modal keeps parent dock open & no auto-keyboard, bottom safe-area dedup, and character replace button', async () => {
  // 1. 底部安全区去重：安卓三键黑条同时缩短顶/底视口或仅缩短底视口时归零 --stm-safe-bottom，真沉浸与 iOS 严格保留
  const { doc: docAnd } = createMiniDomHarness();
  const androidThreeBtnRoot = {
    document: docAnd,
    innerHeight: 756,
    screen: { height: 851 },
    devicePixelRatio: 3,
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Xiaomi) AppleWebKit/537.36' },
    getComputedStyle(node) {
      if (node === docAnd.documentElement) {
        return {
          getPropertyValue: k => (k === '--tt-inset-bottom' ? '48px' : k === '--tt-inset-top' ? '47px' : ''),
        };
      }
      return { paddingTop: '47px', paddingBottom: '48px', height: '851px' };
    },
  };
  const resBoth = syncTauriSafeAreaGuard(androidThreeBtnRoot);
  assert.equal(resBoth.applied, true);
  assert.equal(resBoth.topApplied, true);
  assert.equal(resBoth.bottomApplied, true, '顶底双黑条已缩短视口时应同时去重底部安全区');
  assert.equal(docAnd.documentElement.style.getPropertyValue('--stm-safe-top'), '0px');
  assert.equal(docAnd.documentElement.style.getPropertyValue('--stm-safe-bottom'), '0px');

  // 仅底部黑条（顶部 safeTop=0）也应去重 --stm-safe-bottom
  const bottomOnlyRoot = {
    document: docAnd,
    innerHeight: 803,
    screen: { height: 851 },
    devicePixelRatio: 3,
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36' },
    getComputedStyle(node) {
      if (node === docAnd.documentElement) {
        return { getPropertyValue: k => (k === '--tt-inset-bottom' ? '48px' : '') };
      }
      return { paddingTop: '0px', paddingBottom: '48px', height: '851px' };
    },
  };
  const resBottomOnly = syncTauriSafeAreaGuard(bottomOnlyRoot);
  assert.equal(resBottomOnly.topApplied, false);
  assert.equal(resBottomOnly.bottomApplied, true, '仅底部系统黑条缩视口时应归零 --stm-safe-bottom');
  assert.equal(docAnd.documentElement.style.getPropertyValue('--stm-safe-top'), '');
  assert.equal(docAnd.documentElement.style.getPropertyValue('--stm-safe-bottom'), '0px');

  // 真正 edge-to-edge 沉浸屏（innerHeight === screen.height）必须保留 --stm-safe-bottom
  const immersiveBottomRoot = {
    document: docAnd,
    innerHeight: 851,
    screen: { height: 851 },
    devicePixelRatio: 3,
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Tauri)' },
    __TAURI__: {},
    getComputedStyle(node) {
      if (node === docAnd.documentElement) return { getPropertyValue: () => '' };
      return { paddingTop: '47px', paddingBottom: '24px', height: '851px' };
    },
  };
  const resImmBottom = syncTauriSafeAreaGuard(immersiveBottomRoot);
  assert.equal(resImmBottom.bottomApplied, false, '真正沉浸屏必须保留底部安全区');
  assert.equal(docAnd.documentElement.style.getPropertyValue('--stm-safe-bottom'), '');
  clearTauriSafeAreaGuard(immersiveBottomRoot);

  // 2. 全屏文本弹窗：默认不自动 focus 弹键盘；弹窗内按下与点「完成」绝不误关背后抽屉；Escape 不误关背后抽屉
  const prevDoc = globalThis.document;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;
  try {
    const { openFullscreenTextEditor } = await import('../src/core/fullscreen-text-modal.js');
    const { createCharWorldDock } = await import('../src/modules/char-world-dock.js');

    let focusedOnOpen = false;
    const origCreate = doc.createElement.bind(doc);
    doc.createElement = tag => {
      const node = origCreate(tag);
      if (String(tag).toLowerCase() === 'textarea') {
        node.focus = () => {
          focusedOnOpen = true;
        };
      }
      return node;
    };

    // 搭原生 #char-management-dropdown 测试角色档案「替换/更新卡」按钮
    const mgmtSelect = doc.createElement('select');
    mgmtSelect.id = 'char-management-dropdown';
    const placeholderOpt = doc.createElement('option');
    placeholderOpt.value = '';
    const replaceOpt = doc.createElement('option');
    replaceOpt.id = 'replace_update';
    replaceOpt.value = 'replace_update';
    mgmtSelect.append(placeholderOpt, replaceOpt);
    let replaceTriggered = false;
    mgmtSelect.addEventListener('change', () => {
      if (replaceOpt.selected) replaceTriggered = true;
    });
    doc.body.append(mgmtSelect);

    const ctx = {
      characterId: 0,
      groupId: null,
      characters: [
        {
          name: '顾清寒',
          avatar: 'guqinghan.png',
          description: '原始设定',
          data: { tags: ['古风'] },
        },
      ],
      groups: [],
      extensionSettings: {},
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    const dock = createCharWorldDock({ getContext: () => ctx, store });
    dock.open('char');
    assert.equal(dock.isOpen(), true);

    const modal = openFullscreenTextEditor({
      doc,
      title: '测试条目',
      value: '只读预览正文',
    });
    assert.equal(focusedOnOpen, false, '打开全屏阅读/编辑弹窗默认不得自动 focus 强制弹起手机键盘');

    // 模拟真实手机点击「完成」前触发的捕获阶段 document pointerdown
    const doneBtn = modal.overlay.querySelector('.stm-fs-editor-done-btn');
    doc.dispatchEvent({ type: 'pointerdown', target: doneBtn });
    assert.equal(dock.isOpen(), true, '在全屏弹窗内按下「完成」绝不得误触背后抽屉的外部点击关闭');

    doneBtn.click();
    assert.equal(doc.getElementById('stm-fs-editor-overlay'), null, '点完成后关闭全屏弹窗');
    assert.equal(dock.isOpen(), true, '关闭全屏弹窗后应稳稳留在当前角色/世界书/预设抽屉中');

    // 3. 角色档案紧凑排版：点击「换图」后封面库紧贴名称行下方原地展开，绑定区为 2×2 网格且预设/美化柔和降噪
    const dockNode = doc.getElementById('stm-char-world-dock');
    const bindsBox = dockNode.querySelector('.stm-cw-inline-binds');
    const bindCells = bindsBox.querySelectorAll('.stm-cw-inline-bind-row');
    assert.ok(
      bindCells.length >= 3 && bindCells.every(c => c.classList.contains('is-grid-cell')),
      '角色档案绑定区采用紧凑双列网格单元',
    );
    assert.equal(
      bindCells.filter(c => c.classList.contains('is-subtle-bind')).length,
      2,
      '绑定预设与绑定美化均带柔和低调样式标记',
    );
    const coverTrigger = dockNode.querySelector('.stm-cw-cover-trigger');
    coverTrigger.click();
    const headBlock = dockNode.querySelector('.stm-cw-hero-headblock');
    const coverPanel = headBlock?.querySelector?.('.stm-cw-cover-studio');
    assert.ok(coverPanel, '点击「换图」后封面与多图库应紧贴名字行正下方原地展开，短屏立即可见');
    assert.ok(
      coverPanel.querySelector('.stm-cw-cover-rot-toggle')?.querySelector?.('.stm-switch')?.querySelector?.('.stm-switch-input'),
      '随机轮换开关应由 .stm-switch 正确包裹，杜绝裸露灰方框',
    );

    // 4. 角色档案操作行「替换/更新卡」按钮：先关闭抽屉再安全触发酒馆原生 #replace_update
    const replaceBtn = dockNode.querySelector('.stm-cw-replace-btn');
    assert.ok(replaceBtn, '单人角色档案应提供「替换/更新卡」按钮');
    await replaceBtn.click();
    await new Promise(r => setTimeout(r, 10));
    assert.equal(dock.isOpen(), false, '点击替换/更新卡后收起伴侣抽屉让位给酒馆官方确认框');
    assert.equal(replaceTriggered, true, '准确选中 #replace_update 并派发 change 触发官方替换流程');

    // 5. 世界书紧凑顶栏：第一行左「当前对话」+右「原生面板 ›」，第二行四钮紧凑精简名称
    dock.open('world');
    const titleRow = dockNode.querySelector('.stm-cw-world-title-row');
    assert.ok(titleRow, '世界书顶栏标题行独立成行');
    const deepText = n => [n?.textContent || '', ...((n?.children || []).map(deepText))].join('');
    assert.ok(deepText(titleRow).includes('当前对话'), '标题精简为「当前对话」');
    assert.ok(titleRow.querySelector('.stm-cw-world-native-btn'), '「原生面板 ›」归位到标题行右侧');
    const toolbar = dockNode.querySelector('.stm-cw-world-toolbar-row');
    assert.ok(deepText(toolbar).includes('全部 ('), '全部书库精简为「全部 (N)」');
    assert.ok(deepText(toolbar).includes('新建') && !deepText(toolbar).includes('新建世界书'), '新建世界书精简为「新建」');

    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('float-capsule same-origin floating iframe orbs (BiFang / YanHuo): 扫描/排除/一键收纳/点选收纳/拖入收纳与面板展开自动显隐护盾', async () => {
  const {
    createFloatCapsule,
    discoverWildFloatingWidgets,
    isIframeExpandedAsPanel,
  } = await import('../src/shell/float-capsule.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevComputed = globalThis.getComputedStyle;
  const prevPtr = globalThis.PointerEvent;
  const prevMouse = globalThis.MouseEvent;

  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  class FakePointerEvent {
    constructor(type, init = {}) {
      this.type = type;
      Object.assign(this, init);
    }
    preventDefault() {
      this.defaultPrevented = true;
    }
    stopPropagation() {
      this.propagationStopped = true;
    }
    stopImmediatePropagation() {
      this.immediateStopped = true;
    }
  }
  class FakeMouseEvent {
    constructor(type, init = {}) {
      this.type = type;
      Object.assign(this, init);
    }
  }

  const mutationRegistry = [];
  class FakeMutationObserver {
    constructor(cb) {
      this._cb = cb;
      this._target = null;
      this._active = false;
    }
    observe(target) {
      this._target = target;
      this._active = true;
      mutationRegistry.push(this);
    }
    disconnect() {
      this._active = false;
    }
    trigger(records = []) {
      if (this._active) this._cb(records);
    }
  }
  const notifyStyleMutation = target => {
    for (const obs of mutationRegistry) {
      if (obs._active && obs._target === target) {
        obs.trigger([{ type: 'attributes', attributeName: 'style', target }]);
      }
    }
  };

  const win = {
    innerWidth: 393,
    innerHeight: 820,
    document: doc,
    PointerEvent: FakePointerEvent,
    MouseEvent: FakeMouseEvent,
    MutationObserver: FakeMutationObserver,
    getComputedStyle(node) {
      return {
        display: node?.style?.display || 'block',
        visibility: node?.style?.visibility || 'visible',
        opacity: node?.style?.opacity ?? '1',
        position: node?.style?.position || 'static',
        pointerEvents: node?.style?.pointerEvents || 'auto',
      };
    },
    requestAnimationFrame: fn => setTimeout(fn, 0),
    cancelAnimationFrame: id => clearTimeout(id),
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.window = win;
  globalThis.getComputedStyle = win.getComputedStyle;
  globalThis.PointerEvent = FakePointerEvent;
  globalThis.MouseEvent = FakeMouseEvent;

  const makeMockIframeWin = innerDoc => {
    const listeners = new Map();
    const iWin = {
      document: innerDoc,
      PointerEvent: FakePointerEvent,
      MouseEvent: FakeMouseEvent,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent(evt) {
        for (const fn of Array.from(listeners.get(evt.type) || [])) {
          fn(evt);
        }
      },
    };
    innerDoc.defaultView = iWin;
    return iWin;
  };

  try {
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    // 1. 排除项：#chat 内部的状态栏 iframe 绝不可被误扫
    const chatStatusFrame = doc.createElement('iframe');
    chatStatusFrame.style.position = 'fixed';
    chatStatusFrame.style.width = '44px';
    chatStatusFrame.style.height = '44px';
    chatStatusFrame.offsetWidth = 44;
    chatStatusFrame.offsetHeight = 44;
    const chatInner = createMiniDomHarness().doc;
    chatInner.body.append(chatInner.createElement('button'));
    chatStatusFrame.contentDocument = chatInner;
    chatEl.append(chatStatusFrame);
    doc.body.append(chatEl);

    // 2. 排除项：跨域 iframe（访问 contentDocument 抛异常）
    const crossOriginFrame = doc.createElement('iframe');
    crossOriginFrame.style.position = 'fixed';
    crossOriginFrame.style.width = '48px';
    crossOriginFrame.style.height = '48px';
    crossOriginFrame.offsetWidth = 48;
    crossOriginFrame.offsetHeight = 48;
    Object.defineProperty(crossOriginFrame, 'contentDocument', {
      get() {
        throw new Error('SecurityError');
      },
    });
    doc.body.append(crossOriginFrame);

    // 3. 排除项：酒馆助手隐藏后台 0x0 脚本运行器 iframe + 彼方/烟火临时状态条/toast
    const hiddenRunnerFrame = doc.createElement('iframe');
    hiddenRunnerFrame.style.position = 'fixed';
    hiddenRunnerFrame.style.width = '0px';
    hiddenRunnerFrame.style.height = '0px';
    hiddenRunnerFrame.offsetWidth = 0;
    hiddenRunnerFrame.offsetHeight = 0;
    doc.body.append(hiddenRunnerFrame);

    const bfStatusPill = doc.createElement('div');
    bfStatusPill.id = 'bf-panel-status';
    bfStatusPill.style.position = 'fixed';
    bfStatusPill.style.width = '220px';
    bfStatusPill.style.height = '40px';
    bfStatusPill.offsetWidth = 220;
    bfStatusPill.offsetHeight = 40;
    doc.body.append(bfStatusPill);

    // 4. 真实模拟「彼方」同源悬浮 iframe（关闭态 46x58，打开态扩满视口 393x820 且窄屏隐藏 .bf-orb）
    const bfFrame = doc.createElement('iframe');
    bfFrame.setAttribute('script_id', '1e1f30fa-24f3-431d-bd22-ef1c75e0b87f');
    bfFrame.style.position = 'fixed';
    bfFrame.style.left = '330px';
    bfFrame.style.top = '640px';
    bfFrame.style.width = '46px';
    bfFrame.style.height = '58px';
    bfFrame.style.pointerEvents = 'auto';
    bfFrame.offsetWidth = 46;
    bfFrame.offsetHeight = 58;
    bfFrame.getBoundingClientRect = () => ({
      left: parseFloat(bfFrame.style.left) || 0,
      top: parseFloat(bfFrame.style.top) || 0,
      width: bfFrame.dataset.stmClutterHidden === '1' ? 0 : bfFrame.offsetWidth,
      height: bfFrame.dataset.stmClutterHidden === '1' ? 0 : bfFrame.offsetHeight,
    });
    const bfInnerDoc = createMiniDomHarness().doc;
    const bfInnerWin = makeMockIframeWin(bfInnerDoc);
    const bfRoot = bfInnerDoc.createElement('div');
    bfRoot.className = 'bf-root';
    const bfOrb = bfInnerDoc.createElement('div');
    bfOrb.className = 'bf-orb';
    bfOrb.setAttribute('role', 'button');
    bfOrb.setAttribute('tabindex', '0');
    bfOrb.setAttribute('title', '打开彼方');
    bfOrb.setAttribute('aria-label', '打开彼方');
    bfOrb.ownerDocument = bfInnerDoc;
    let bfOpen = false;
    let bfToggleCount = 0;
    const setBfOpen = nextOpen => {
      bfOpen = nextOpen;
      if (bfOpen) {
        bfFrame.style.left = '0px';
        bfFrame.style.top = '0px';
        bfFrame.style.width = '393px';
        bfFrame.style.height = '820px';
        bfFrame.offsetWidth = 393;
        bfFrame.offsetHeight = 820;
        bfOrb.style.display = 'none';
        bfOrb.setAttribute('title', '收起彼方');
      } else {
        bfFrame.style.left = '330px';
        bfFrame.style.top = '640px';
        bfFrame.style.width = '46px';
        bfFrame.style.height = '58px';
        bfFrame.offsetWidth = 46;
        bfFrame.offsetHeight = 58;
        bfOrb.style.display = '';
        bfOrb.setAttribute('title', '打开彼方');
      }
      notifyStyleMutation(bfFrame);
    };
    bfOrb.addEventListener('click', () => {
      bfToggleCount += 1;
      setBfOpen(!bfOpen);
    });
    bfRoot.append(bfOrb);
    bfInnerDoc.body.append(bfRoot);
    bfFrame.contentDocument = bfInnerDoc;
    bfFrame.contentWindow = bfInnerWin;
    doc.body.append(bfFrame);

    // 5. 真实模拟「烟火」同源悬浮 iframe（关闭态 40x40，打开态 380x620 非模态浮动简报）
    const yhFrame = doc.createElement('iframe');
    yhFrame.setAttribute('script_id', '519624d2-1aa6-4ac9-a675-43c9b7d929c3');
    yhFrame.style.position = 'fixed';
    yhFrame.style.left = '270px';
    yhFrame.style.top = '640px';
    yhFrame.style.width = '40px';
    yhFrame.style.height = '40px';
    yhFrame.style.pointerEvents = 'auto';
    yhFrame.offsetWidth = 40;
    yhFrame.offsetHeight = 40;
    yhFrame.getBoundingClientRect = () => ({
      left: parseFloat(yhFrame.style.left) || 0,
      top: parseFloat(yhFrame.style.top) || 0,
      width: yhFrame.dataset.stmClutterHidden === '1' ? 0 : yhFrame.offsetWidth,
      height: yhFrame.dataset.stmClutterHidden === '1' ? 0 : yhFrame.offsetHeight,
    });
    const yhInnerDoc = createMiniDomHarness().doc;
    const yhInnerWin = makeMockIframeWin(yhInnerDoc);
    const yhRoot = yhInnerDoc.createElement('div');
    yhRoot.className = 'yh-root';
    const yhOrb = yhInnerDoc.createElement('button');
    yhOrb.className = 'yh-orb';
    yhOrb.setAttribute('title', '烟火 · 世界运转');
    yhOrb.ownerDocument = yhInnerDoc;
    let yhOpen = false;
    let yhToggleCount = 0;
    const setYhOpen = nextOpen => {
      yhOpen = nextOpen;
      if (yhOpen) {
        yhFrame.style.width = '380px';
        yhFrame.style.height = '620px';
        yhFrame.offsetWidth = 380;
        yhFrame.offsetHeight = 620;
      } else {
        yhFrame.style.width = '40px';
        yhFrame.style.height = '40px';
        yhFrame.offsetWidth = 40;
        yhFrame.offsetHeight = 40;
      }
      notifyStyleMutation(yhFrame);
    };
    yhOrb.addEventListener('click', () => {
      yhToggleCount += 1;
      setYhOpen(!yhOpen);
    });
    yhRoot.append(yhOrb);
    yhInnerDoc.body.append(yhRoot);
    yhFrame.contentDocument = yhInnerDoc;
    yhFrame.contentWindow = yhInnerWin;
    doc.body.append(yhFrame);

    // 验证自动扫描精准发现彼方与烟火，且严格过滤 #chat iframe / 跨域 / 0x0 / bf-panel-status
    const found = discoverWildFloatingWidgets(doc, win);
    assert.equal(found.length, 2, '应仅扫描出彼方与烟火 2 枚合法同源悬浮脚本 iframe');
    assert.ok(
      found.some(f => f.key === 'iframe:script:1e1f30fa-24f3-431d-bd22-ef1c75e0b87f::div.bf-orb'),
      '彼方应生成稳定的 script_id + orb 指纹键',
    );
    assert.ok(
      found.some(f => f.key === 'iframe:script:519624d2-1aa6-4ac9-a675-43c9b7d929c3::button.yh-orb'),
      '烟火应生成稳定的 script_id + orb 指纹键',
    );
    assert.equal(isIframeExpandedAsPanel(bfFrame, win), false);

    const ctx = {
      characterId: 0,
      characters: [{ name: '测试角色', avatar: 'script.png' }],
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          floatCapsuleEnabled: true,
        },
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const capsule = createFloatCapsule({
      root: win,
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
    });
    capsule.refresh();

    const capNode = doc.getElementById('stm-float-capsule');
    capNode.getBoundingClientRect = () => ({ left: 350, top: 450, right: 386, bottom: 550, width: 36, height: 100 });
    const bagBtn = capNode.querySelector('.stm-float-bag');
    assert.equal(bagBtn.hidden, false, '存在脚本悬浮球时应显示中间收纳球');
    bagBtn.click();

    // A. 收纳仓一键吸纳「彼方」（自动规范标题为「彼方」）
    const absorbBtns = capNode.querySelectorAll('.stm-float-absorb-btn');
    const bfAbsorb = absorbBtns.find(b => b.querySelector('.stm-float-item-label')?.textContent === '彼方');
    const yhAbsorb = absorbBtns.find(b => b.querySelector('.stm-float-item-label')?.textContent === '烟火 · 世界运转');
    assert.ok(bfAbsorb, '收纳仓应列出规范名称「彼方」');
    assert.ok(yhAbsorb, '收纳仓应列出「烟火 · 世界运转」');

    bfAbsorb.click();
    assert.equal(bfFrame.dataset.stmClutterHidden, '1', '彼方 iframe 收纳后应被标记隐藏');
    assert.equal(bfFrame.style.left, '330px', '收纳绝不篡改脚本原坐标');

    // B. 点选收纳直接轻点「烟火」iframe 内部悬浮球：捕获拦下不误开，立即收进收纳仓
    const pickBtn = capNode.querySelector('.stm-float-pick-btn');
    pickBtn.click();
    assert.equal(capsule.isPickMode(), true);
    const pickEvt = new FakePointerEvent('pointerdown', { button: 0, clientX: 20, clientY: 20, target: yhOrb });
    yhInnerDoc.dispatchEvent(pickEvt);
    assert.equal(pickEvt.defaultPrevented, true, '点选态应捕获拦下 iframe 内 pointerdown');
    assert.equal(yhToggleCount, 0, '点选收纳绝不误触发打开烟火面板');
    assert.equal(capsule.isPickMode(), false, '点选成功后自动退出点选模式');
    assert.equal(yhFrame.dataset.stmClutterHidden, '1', '烟火 iframe 点选收纳后立即隐藏');

    // C. 从收纳仓点击「彼方」打开面板 -> 展开至 393x820 后保持显示，关闭缩回 46x58 后自动重新收起！
    bagBtn.click();
    const bfTuckedBtn = capNode
      .querySelectorAll('.stm-float-pop-item')
      .find(b => b.querySelector('.stm-float-item-label')?.textContent === '彼方');
    assert.ok(bfTuckedBtn, '已收纳列表应包含「彼方」');
    bfTuckedBtn.click();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(bfToggleCount, 1, '点击收纳项应穿透 iframe 触发 .bf-orb 打开彼方');
    assert.equal(bfOpen, true);
    assert.equal(isIframeExpandedAsPanel(bfFrame, win), true);
    assert.equal(bfFrame.dataset.stmClutterHidden, undefined, '彼方面板展开态绝不可被隐藏');

    // 在彼方展开态点击酒馆正文区域，绝不可强行隐藏其展开中的 iframe
    doc.dispatchEvent(new FakePointerEvent('pointerdown', { button: 0, target: chatEl }));
    assert.equal(bfFrame.dataset.stmClutterHidden, undefined, '点击聊天区不应误关展开中的脚本 iframe 面板');

    // 彼方展开态下仍保留在「已收纳」列表（即使移动端 .bf-orb 此时为 display:none）
    bagBtn.click();
    const bfStillListed = capNode
      .querySelectorAll('.stm-float-pop-item')
      .find(b => b.querySelector('.stm-float-item-label')?.textContent === '彼方');
    assert.ok(bfStillListed, '彼方面板展开且窄屏隐藏 .bf-orb 时仍应稳留已收纳列表');

    // 模拟用户点彼方面板内关闭按钮 -> iframe 缩回 46x58 -> MutationObserver 立即自动重新收纳隐藏！
    setBfOpen(false);
    assert.equal(bfFrame.dataset.stmClutterHidden, '1', '彼方关闭缩回球体尺寸后应自动重新隐藏进收纳仓');

    // D. 模拟从外部途径（如脚本按钮 __bfOpenPanel）打开已收纳的彼方 -> 自动放行显示，关闭再自动收起
    setBfOpen(true);
    assert.equal(bfFrame.dataset.stmClutterHidden, undefined, '外部途径展开已收纳脚本面板时应自动取消隐藏');
    setBfOpen(false);
    assert.equal(bfFrame.dataset.stmClutterHidden, '1', '外部打开的面板关闭后应再次自动收起');

    // E. 放出「烟火」回原位，再模拟直接拖动烟火 iframe 悬浮球到伴侣胶囊磁吸吞入收纳！
    const yhChip = capNode
      .querySelectorAll('.stm-float-tucked-chip')
      .find(g => g.querySelector('.stm-float-item-label')?.textContent === '烟火 · 世界运转');
    assert.ok(yhChip);
    yhChip.querySelector('.stm-float-item-release').click();
    assert.equal(yhFrame.dataset.stmClutterHidden, undefined, '点放出后烟火应立即还原显示');

    // 模拟按住烟火 iframe 内悬浮球并拖至伴侣胶囊 (368, 500) 松手
    yhInnerDoc.dispatchEvent(
      new FakePointerEvent('pointerdown', { button: 0, pointerId: 7, clientX: 20, clientY: 20, target: yhOrb }),
    );
    yhFrame.style.left = '348px';
    yhFrame.style.top = '480px';
    yhInnerWin.dispatchEvent(
      new FakePointerEvent('pointermove', { pointerId: 7, clientX: 20, clientY: 20 }),
    );
    assert.equal(capNode.classList.contains('is-drop-hover'), true, '拖动烟火悬浮球靠近胶囊时应亮起磁吸状态');
    yhInnerWin.dispatchEvent(
      new FakePointerEvent('pointerup', { pointerId: 7, clientX: 20, clientY: 20 }),
    );
    await new Promise(r => setTimeout(r, 20));
    assert.equal(yhFrame.dataset.stmClutterHidden, '1', '将烟火悬浮球拖到胶囊上松手后应自动吞入收纳');

    capsule.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.getComputedStyle = prevComputed;
    globalThis.PointerEvent = prevPtr;
    globalThis.MouseEvent = prevMouse;
  }
});

test('rp topbar right-side icon customization: 默认极简 3+1，支持按需勾选「扩展管理 / 界面主题 / 推理与格式」1 步直达与原生与设置直达推理自动解析', async () => {
  const { createTopbar } = await import('../src/shell/topbar.js');

  // 1. schema 归一化：缺省返回默认 3 项，显式空数组保留，非法与重复 ID 自动清洗
  assert.deepEqual(normalizeSettings({}).rpTopbarRightIcons, ['api', 'persona', 'reader']);
  assert.deepEqual(normalizeSettings({ rpTopbarRightIcons: [] }).rpTopbarRightIcons, []);
  assert.deepEqual(
    normalizeSettings({ rpTopbarRightIcons: ['extensions', 'format', 'api', 'extensions', 'bad-id'] })
      .rpTopbarRightIcons,
    ['extensions', 'format', 'api'],
  );

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    // 构造原生顶栏抽屉壳（扩展程序 + 界面主题 + 高级格式化/推理自动解析）
    const holder = doc.createElement('div');
    holder.id = 'top-settings-holder';
    const makeNativeDrawer = id => {
      const drawer = doc.createElement('div');
      drawer.id = id;
      drawer.className = 'drawer';
      const toggle = doc.createElement('div');
      toggle.className = 'drawer-toggle';
      const icon = doc.createElement('div');
      icon.className = 'drawer-icon closedIcon';
      toggle.append(icon);
      const content = doc.createElement('div');
      content.className = 'drawer-content closedDrawer';
      toggle.addEventListener('click', () => {
        const isOpen = content.classList.contains('openDrawer');
        content.classList.toggle('openDrawer', !isOpen);
        content.classList.toggle('closedDrawer', isOpen);
        icon.classList.toggle('openIcon', !isOpen);
        icon.classList.toggle('closedIcon', isOpen);
      });
      drawer.append(toggle, content);
      holder.append(drawer);
      return { drawer, content };
    };
    const extDrawer = makeNativeDrawer('extensions-settings-button');
    const userDrawer = makeNativeDrawer('user-settings-button');
    const formatDrawer = makeNativeDrawer('advanced-formatting-button');
    doc.body.append(holder);

    const ctx = {
      characterId: 0,
      characters: [{ name: '测试角色', avatar: 'rp-bar.png' }],
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          topbarMode: 'rp',
        },
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    let settingsOpenedCount = 0;
    const topbar = createTopbar({
      getContext: () => ctx,
      store,
      moduleBridge: createModuleBridge({ root: win, getContext: () => ctx, store }),
      onOpenSettings: () => {
        settingsOpenedCount += 1;
      },
      onToggleCharWorldDock() {},
      onTogglePresetDock() {},
      onToggleApiDock() {},
      onToggleReaderDock() {},
      onNativeDrawerOpened() {},
    });
    topbar.refresh();

    const barEl = doc.getElementById('stm-topbar');
    const btnApi = barEl.querySelector('.stm-topbar-api-btn');
    const btnPersona = barEl.querySelector('.stm-topbar-persona-btn');
    const btnReader = barEl.querySelector('.stm-topbar-reader-btn');
    const btnExt = barEl.querySelector('.stm-topbar-ext-btn');
    const btnTheme = barEl.querySelector('.stm-topbar-theme-btn');
    const btnFormat = barEl.querySelector('.stm-topbar-format-btn');
    const btnSettings = barEl.querySelector('.stm-topbar-settings-btn');

    // 默认极简态：API / 人设 / Aa / 设置中心显示，扩展管理、界面主题与推理/格式隐藏
    assert.equal(btnApi.hidden, false);
    assert.equal(btnPersona.hidden, false);
    assert.equal(btnReader.hidden, false);
    assert.equal(btnExt.hidden, true);
    assert.equal(btnTheme.hidden, true);
    assert.equal(btnFormat.hidden, true);
    assert.equal(btnSettings.hidden, false);

    // 2. 在「原生与设置」页签可直接点击「高级格式化与推理自动解析」打开原生 A 抽屉
    const dlg = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge: createModuleBridge({ root: win, getContext: () => ctx, store }),
      onToggleShell() {},
      onPreviewAtmosphere() {},
    });
    dlg.open('native');
    const dialogEl = doc.getElementById('stm-settings-dialog');
    const formatShortcutBar = dialogEl
      .querySelectorAll('.stm-shortcut-bar')
      .find(bar =>
        bar.querySelector('.stm-switch-title')?.textContent?.includes('高级格式化与推理自动解析'),
      );
    assert.ok(formatShortcutBar, '「原生与设置」应提供「高级格式化与推理自动解析」直达入口');
    formatShortcutBar.click();
    topbar.refresh();
    assert.equal(
      formatDrawer.content.classList.contains('openDrawer'),
      true,
      '点击「高级格式化与推理自动解析」应直接展开原生 advanced-formatting-button 抽屉',
    );
    assert.equal(
      btnSettings.classList.contains('is-active'),
      true,
      '独立图标未开启时，由设置中心打开的高级格式化抽屉高亮归属设置中心',
    );
    btnSettings.click();
    assert.equal(
      formatDrawer.content.classList.contains('openDrawer'),
      false,
      '再点设置中心应一键收起由其展开的高级格式化抽屉',
    );

    // 3. 设置中心展开「伴侣顶栏右侧图标设置」：勾选扩展管理与推理与格式、取消排版与背景，并可一键恢复默认
    dlg.open('modules');
    const rpFold = dialogEl.querySelector('.stm-rp-bar-fold');
    assert.ok(rpFold, '伴侣顶栏模式下应显示对称的「伴侣顶栏右侧图标设置」折叠条');
    const foldToggle = rpFold.querySelector('.stm-native-bar-fold-btn');
    assert.ok(
      foldToggle.querySelector('.stm-native-bar-fold-title')?.textContent?.includes('3/8'),
      '默认应提示已选 3/8',
    );
    foldToggle.click();

    const pills = dialogEl.querySelector('.stm-rp-bar-fold').querySelectorAll('.stm-native-icon-pill');
    assert.equal(pills.length, 8, '应展示 8 枚可自选图标胶囊');
    const extPill = pills.find(p => p.dataset.rpIconId === 'extensions');
    const formatPill = pills.find(p => p.dataset.rpIconId === 'format');
    const readerPill = pills.find(p => p.dataset.rpIconId === 'reader');
    assert.ok(extPill && formatPill && readerPill);
    extPill.click();
    dialogEl
      .querySelector('.stm-rp-bar-fold')
      .querySelectorAll('.stm-native-icon-pill')
      .find(p => p.dataset.rpIconId === 'format')
      .click();
    dialogEl
      .querySelector('.stm-rp-bar-fold')
      .querySelectorAll('.stm-native-icon-pill')
      .find(p => p.dataset.rpIconId === 'reader')
      .click();

    assert.deepEqual(store.get().rpTopbarRightIcons, ['api', 'persona', 'extensions', 'format']);
    topbar.refresh();
    assert.equal(btnExt.hidden, false, '勾选扩展管理后应立刻出现在伴侣顶栏右侧');
    assert.equal(btnFormat.hidden, false, '勾选推理与格式后应立刻出现在伴侣顶栏右侧');
    assert.equal(btnReader.hidden, true, '取消勾选排版与背景后应隐藏以给窄屏让位');

    // 4. 1 步点开/收起原生扩展程序与高级格式化：高亮各自归属独立图标，不误高亮设置中心；点设置中心正常打开伴侣设置
    btnExt.click();
    topbar.refresh();
    assert.equal(extDrawer.content.classList.contains('openDrawer'), true, '点伴侣顶栏扩展图标应 1 步展开原生扩展面板');
    assert.equal(btnExt.classList.contains('is-active'), true, '扩展图标自身应亮起激活态');
    assert.equal(btnSettings.classList.contains('is-active'), false, '扩展图标已常驻顶栏时，不应同时误高亮设置中心');

    btnFormat.click();
    topbar.refresh();
    assert.equal(formatDrawer.content.classList.contains('openDrawer'), true, '点伴侣顶栏推理与格式图标应 1 步展开原生高级格式化抽屉');
    assert.equal(btnFormat.classList.contains('is-active'), true, '推理与格式图标自身应亮起激活态');
    assert.equal(btnSettings.classList.contains('is-active'), false, '推理与格式图标已常驻顶栏时，不应同时误高亮设置中心');

    btnSettings.click();
    assert.equal(settingsOpenedCount, 1, '高级格式化由独立按钮打开时，点设置中心应直达伴侣设置中心');
    assert.equal(formatDrawer.content.classList.contains('openDrawer'), false, '打开伴侣设置中心前自动收起原生高级格式化抽屉');

    // 再次点击推理与格式图标打开 -> 再点一下收起
    btnFormat.click();
    assert.equal(formatDrawer.content.classList.contains('openDrawer'), true);
    btnFormat.click();
    assert.equal(formatDrawer.content.classList.contains('openDrawer'), false, '再次点击推理与格式图标应一键收起原生高级格式化抽屉');

    // 5. 点「恢复默认」还原 3 项默认配置
    const resetLink = dialogEl.querySelector('.stm-rp-bar-fold').querySelector('.stm-reset-link');
    assert.ok(resetLink && resetLink.textContent === '恢复默认');
    resetLink.click();
    assert.deepEqual(store.get().rpTopbarRightIcons, ['api', 'persona', 'reader']);
    topbar.refresh();
    assert.equal(btnExt.hidden, true);
    assert.equal(btnFormat.hidden, true);
    assert.equal(btnReader.hidden, false);

    // 确认未使用未引用警告
    assert.ok(userDrawer.drawer);

    dlg.destroy();
    topbar.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.44 worldbook entry multi-select: 世界书条目支持多选、全选当前、批量启用/禁用与二次确认批量删除', async () => {
  const {
    batchDeleteWorldInfoBookEntries,
    batchSetWorldInfoEntriesEnabled,
  } = await import('../src/modules/char-world-backend.js');
  const { createCharWorldDock } = await import('../src/modules/char-world-dock.js');

  // 1. 纯后端批量启用/禁用与批量删除（含分组归属及分组记忆同步清理）
  const sampleBook = {
    entries: {
      0: { uid: 0, comment: '世界观总纲', key: [], constant: true, disable: false, content: 'A' },
      1: { uid: 1, comment: '反派组织', key: ['暗影'], constant: false, disable: false, content: 'B' },
      2: { uid: 2, comment: '废弃草稿', key: ['旧设定'], constant: false, disable: true, content: 'C' },
    },
    extensions: {
      stmEntryGroups: {
        groups: [{ id: 'g1', name: '核心设定', order: 0, collapsed: false, enabled: true }],
        entries: { 1: { groupId: 'g1' }, 2: { groupId: 'g1' } },
      },
      stmGroupToggleMemory: { g1: ['1', '2'] },
    },
  };

  const disRes = batchSetWorldInfoEntriesEnabled(sampleBook, [0, 1, 1], false);
  assert.equal(disRes.ok, true);
  assert.equal(disRes.updatedCount, 2);
  assert.equal(disRes.changedCount, 2);
  assert.equal(sampleBook.entries[0].disable, true);
  assert.equal(sampleBook.entries[1].disable, true);

  const enRes = batchSetWorldInfoEntriesEnabled(sampleBook, [1, 2], true);
  assert.equal(enRes.ok, true);
  assert.equal(enRes.updatedCount, 2);
  assert.equal(sampleBook.entries[1].disable, false);
  assert.equal(sampleBook.entries[2].disable, false);

  const delRes = batchDeleteWorldInfoBookEntries(sampleBook, [1, 2]);
  assert.equal(delRes.ok, true);
  assert.equal(delRes.deletedCount, 2);
  assert.equal(Object.keys(sampleBook.entries).length, 1);
  assert.equal(sampleBook.extensions.stmEntryGroups.entries['1'], undefined);
  assert.equal(sampleBook.extensions.stmGroupToggleMemory.g1, undefined);

  // 2. DOM 端到端交互：点「多选」→ 勾选/全选当前 → 批量禁用 → 批量启用 → 二次确认批量删除
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  const liveBook = {
    entries: {
      10: { uid: 10, comment: '京城地图', key: ['京城'], constant: false, disable: false, position: 0, content: '京城设定' },
      11: { uid: 11, comment: '门派势力', key: ['门派'], constant: false, disable: false, position: 0, content: '门派设定' },
      12: { uid: 12, comment: '临时备忘', key: [], constant: true, disable: true, position: 0, content: '临时内容' },
    },
  };

  globalThis.fetch = async url => {
    const u = String(url || '');
    if (u.includes('/api/worldinfo/get')) {
      return {
        ok: true,
        status: 200,
        json: async () => structuredClone(liveBook),
        text: async () => JSON.stringify(liveBook),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
      text: async () => '{"ok":true}',
    };
  };

  try {
    const ctx = {
      characterId: 0,
      groupId: null,
      characters: [
        {
          avatar: 'batch-wi.png',
          name: '沈清河',
          data: { name: '沈清河', extensions: { world: '测试世界书' } },
        },
      ],
      chat: [{ name: '沈清河', is_user: false, mes: '开场白' }],
      worldInfo: { world_names: ['测试世界书'] },
      extensionSettings: {
        st_mate: { shellEnabled: true, modules: { worldBook: true, charCard: true } },
        world_info: { world_names: ['测试世界书'] },
      },
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const cwDock = createCharWorldDock({ getContext: () => ctx, store });
    cwDock.open('world');
    await new Promise(r => setTimeout(r, 25));

    const cwEl = doc.getElementById('stm-char-world-dock');
    const batchBtn = cwEl.querySelector('.stm-wi-batch-btn');
    assert.ok(batchBtn, '世界书筛选栏应展示「多选」按钮');
    assert.equal(batchBtn.textContent, '多选');

    batchBtn.click();
    assert.ok(cwEl.querySelector('.stm-wi-batch-bar'), '开启多选后应展示顶部批量操作栏');

    // 点「全选当前 (3)」应选中 3 条，再点「批量禁用」应全部停用
    cwEl.querySelector('.stm-wi-batch-select-all').click();
    assert.match(cwEl.querySelector('.stm-wi-batch-count').textContent, /已选 3 条/);

    cwEl.querySelector('.stm-wi-batch-disable-btn').click();
    assert.equal(
      cwEl.querySelectorAll('.stm-wi-entry-card.is-disabled').length,
      3,
      '点击批量禁用后全部 3 条应处于停用态',
    );

    // 点「批量启用」应全部恢复开启
    cwEl.querySelector('.stm-wi-batch-enable-btn').click();
    assert.equal(
      cwEl.querySelectorAll('.stm-wi-entry-card.is-disabled').length,
      0,
      '点击批量启用后全部 3 条应处于启用态',
    );

    // 清空后单选第 10、12 两条执行二次确认批量删除
    cwEl.querySelector('.stm-wi-batch-clear').click();
    const card10 = cwEl.querySelectorAll('.stm-wi-entry-card').find(c => c.dataset.entryUid === '10');
    const card12 = cwEl.querySelectorAll('.stm-wi-entry-card').find(c => c.dataset.entryUid === '12');
    assert.ok(card10 && card12);
    card10.querySelector('.stm-wi-entry-main').click();
    cwEl
      .querySelectorAll('.stm-wi-entry-card')
      .find(c => c.dataset.entryUid === '12')
      .querySelector('.stm-wi-batch-check')
      .click();
    assert.match(cwEl.querySelector('.stm-wi-batch-count').textContent, /已选 2 条/);

    cwEl.querySelector('.stm-wi-batch-del-btn').click();
    const confirmDel = cwEl.querySelector('.stm-wi-batch-confirm-btn');
    assert.ok(confirmDel && confirmDel.textContent.includes('确认删除 (2)'));
    confirmDel.click();

    const remainingCards = cwEl.querySelectorAll('.stm-wi-entry-card');
    assert.equal(remainingCards.length, 1, '批量删除 2 条后应仅剩 1 条');
    assert.equal(remainingCards[0].dataset.entryUid, '11');

    cwDock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
  }
});

test('v0.9.44 preset diff & stitch workspace: 新旧对比（ID/同名对齐+逐行Diff）、挑条缝合自动分组与一键撤销', async () => {
  const {
    applyDiffItemToCurrent,
    computeLineDiff,
    diffPresets,
    parseLocalPresetJsonForStitch,
    stitchPromptEntriesIntoCurrent,
  } = await import('../src/modules/preset-stitch.js');
  const { createPresetDock } = await import('../src/modules/preset-dock.js');

  // 1. 本地预设 JSON 解析校验
  assert.equal(parseLocalPresetJsonForStitch('not-json', 'bad.json').ok, false);
  const parsedLocal = parseLocalPresetJsonForStitch(
    JSON.stringify({
      temperature: 0.9,
      proxy_password: 'sk-should-be-stripped',
      prompts: [{ identifier: 'p1', name: '文风增强', role: 'system', content: '细腻描写' }],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'p1', enabled: true }] }],
    }),
    '新版文风.json',
  );
  assert.equal(parsedLocal.ok, true);
  assert.equal(parsedLocal.name, '新版文风');
  assert.equal(parsedLocal.preset.proxy_password, undefined);

  // 2. 逐行 Diff 与长段未变上下文折叠
  const lineDiff = computeLineDiff(
    '第1行\n第2行\n第3行\n第4行\n第5行\n旧文风要求\n末尾',
    '第1行\n第2行\n第3行\n第4行\n第5行\n新文风要求\n新增一行\n末尾',
    { contextLines: 1 },
  );
  assert.equal(lineDiff.some(l => l.type === 'skip'), true, '长段未变前置行应自动折叠');
  assert.equal(lineDiff.some(l => l.type === 'del' && l.text === '旧文风要求'), true);
  assert.equal(lineDiff.some(l => l.type === 'add' && l.text === '新文风要求'), true);

  // 3. 新旧对比：验证 ID 对齐 + 同名跨 UUID 对齐 + 新增/移除 + 生成参数差异
  const currentOai = {
    openai_max_context: 32768,
    openai_max_tokens: 4096,
    temp_openai: 1.0,
    prompts: [
      { identifier: 'main', name: 'Main Prompt', system_prompt: true, role: 'system', content: '基础设定v1' },
      { identifier: 'chatHistory', name: 'Chat History', marker: true },
      { identifier: 'old-uuid-style', name: '文风润色', role: 'system', content: '旧文风' },
      { identifier: 'only-in-old', name: '旧版废弃条目', role: 'system', content: '废弃规则' },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'chatHistory', enabled: true },
          { identifier: 'old-uuid-style', enabled: true },
          { identifier: 'only-in-old', enabled: true },
        ],
      },
    ],
  };

  const targetPreset = {
    openai_max_context: 65536,
    openai_max_tokens: 4096,
    temperature: 0.85,
    prompts: [
      { identifier: 'main', name: 'Main Prompt', system_prompt: true, role: 'system', content: '基础设定v2' },
      { identifier: 'chatHistory', name: 'Chat History', marker: true },
      { identifier: 'new-uuid-style', name: '文风润色', role: 'system', content: '新文风强化' },
      { identifier: 'brand-new-1', name: '防抢话模块', role: 'system', content: '严禁替用户发言' },
      { identifier: 'brand-new-2', name: '情绪细腻度', role: 'user', content: '捕捉微表情变化' },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'chatHistory', enabled: true },
          { identifier: 'new-uuid-style', enabled: false },
          { identifier: 'brand-new-1', enabled: true },
          { identifier: 'brand-new-2', enabled: true },
        ],
      },
    ],
  };

  const diffRes = diffPresets(currentOai, targetPreset, { currentIsLiveHost: true });
  assert.equal(diffRes.counts.modified, 2, 'Main Prompt(ID对齐)与文风润色(同名对齐)应判为已改');
  assert.equal(diffRes.counts.added, 2, '防抢话模块与情绪细腻度应判为新增');
  assert.equal(diffRes.counts.removed, 1, '旧版废弃条目应判为移除');
  assert.equal(diffRes.counts.unchanged, 1, 'Chat History 应判为未变');
  const styleItem = diffRes.items.find(i => i.title === '文风润色');
  assert.equal(styleItem?.matchedBy, 'name');
  assert.equal(styleItem?.enabledChanged, true);
  assert.equal(diffRes.paramDiffs.some(p => p.key === 'temperature'), true);
  assert.equal(diffRes.paramDiffs.some(p => p.key === 'maxContext'), true);

  // 4. 挑条缝合纯逻辑：跳过 marker、保留相对顺序、支持插到指定条目后与自动归入新建分组
  const workOai = structuredClone(currentOai);
  const stitchRes = stitchPromptEntriesIntoCurrent(
    workOai,
    [
      { identifier: 'chatHistory', name: 'Chat History', isMarker: true },
      { identifier: 'brand-new-1', name: '防抢话模块', role: 'system', content: '严禁替用户发言', enabled: true },
      { identifier: 'brand-new-2', name: '情绪细腻度', role: 'user', content: '捕捉微表情变化', enabled: false },
    ],
    {
      placement: 'after',
      afterIdentifier: 'main',
      enableMode: 'enable',
      createGroup: true,
      groupName: '缝合 · 绝绝子预设',
    },
  );
  assert.equal(stitchRes.ok, true);
  assert.equal(stitchRes.insertedCount, 2);
  assert.equal(stitchRes.skippedMarkers, 1);
  assert.equal(stitchRes.group?.name, '缝合 · 绝绝子预设');
  const orderIds = workOai.prompt_order[0].order.map(o => o.identifier);
  assert.equal(orderIds[1], stitchRes.createdIdentifiers[0], '第一条缝入项应紧跟在 main 之后');
  assert.equal(orderIds[2], stitchRes.createdIdentifiers[1], '第二条缝入项应紧跟第一条保持原有顺序');
  assert.equal(workOai.prompt_order[0].order[2].enabled, true, 'enableMode=enable 时原停用条目应转为开启');

  // 单条 Diff 同步：更新已改项（同步正文 + 开关）与删除移除项
  const applyModRes = applyDiffItemToCurrent(workOai, styleItem);
  assert.equal(applyModRes.ok, true);
  assert.equal(
    workOai.prompts.find(p => p.identifier === 'old-uuid-style')?.content,
    '新文风强化',
  );
  assert.equal(
    workOai.prompt_order[0].order.find(o => o.identifier === 'old-uuid-style')?.enabled,
    false,
  );

  // 5. PresetDock DOM 端到端交互：展开「对比 / 缝合」→ 挑条缝合自动分组 → 切「新旧对比」同步 → 撤销还原
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: true }),
    text: async () => '{"ok":true}',
  });

  try {
    const liveOai = structuredClone(currentOai);
    const presetsArr = [liveOai, structuredClone(targetPreset)];
    const presetNamesObj = { 当前预设v1: 0, 对比预设v2: 1 };

    const sel = doc.createElement('select');
    sel.id = 'settings_preset_openai';
    for (const [name, idx] of Object.entries(presetNamesObj)) {
      const opt = doc.createElement('option');
      opt.value = String(idx);
      opt.textContent = name;
      sel.append(opt);
    }
    sel.value = '0';
    doc.body.append(sel);

    const ctx = {
      mainApi: 'openai',
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'stitch.png', name: '沈清河' }],
      chat: [{ name: '沈清河', is_user: false, mes: '开场白' }],
      chatCompletionSettings: liveOai,
      extensionSettings: { st_mate: { shellEnabled: true, modules: { presets: true } } },
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
      getPresetManager: () => ({
        getSelectedPresetName: () => '当前预设v1',
        getPresetList: () => ({ presets: presetsArr, preset_names: presetNamesObj }),
      }),
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const dock = createPresetDock({ getContext: () => ctx, store });
    dock.open();

    const dockEl = doc.getElementById('stm-preset-dock');
    const toggleBtn = dockEl.querySelector('.stm-stitch-head-btn');
    assert.ok(toggleBtn, '提示词条目标题行应提供「对比 / 缝合」按需展开按钮');
    toggleBtn.click();

    const stitchCard = dockEl.querySelector('.stm-preset-stitch-card');
    assert.ok(stitchCard, '点击后应展开对比/缝合工作区');

    // 在「挑条缝合」里勾选「防抢话模块」并缝入当前预设（默认自动归入新分组）
    const pickRow = stitchCard
      .querySelectorAll('.stm-stitch-item')
      .find(r => r.dataset.stitchEntryId === 'brand-new-1');
    assert.ok(pickRow, '应列出对比预设的自定义条目「防抢话模块」');
    pickRow.querySelector('.stm-stitch-item-info').click();
    stitchCard.querySelector('.stm-stitch-apply-btn').click();

    assert.equal(
      liveOai.prompts.some(p => p.name === '防抢话模块'),
      true,
      '缝入后当前预设应包含「防抢话模块」',
    );
    assert.equal(
      liveOai.extensions?.baibaiToolkit?.presetPromptGroups?.groups?.some(g =>
        g.name.includes('缝合 · 对比预设v2'),
      ),
      true,
      '勾选自动归入新分组时应自动创建对应折叠分组',
    );
    assert.ok(
      dockEl.querySelector('.stm-stitch-undo-btn'),
      '缝入完成后应出现「撤销上次操作」按钮',
    );

    // 切至「新旧对比」页签，检查参数差异与逐行 Diff，并测试一键撤销还原
    const diffTabBtn = dockEl
      .querySelectorAll('.stm-stitch-tab-btn')
      .find(b => b.dataset.stitchTab === 'diff');
    assert.ok(diffTabBtn);
    diffTabBtn.click();

    assert.ok(dockEl.querySelector('.stm-diff-params-bar'), '存在温度/上下文差异时应显示生成参数差异条');
    const mainDiffRow = dockEl
      .querySelectorAll('.stm-diff-item')
      .find(r => r.dataset.diffKey === 'mod:main');
    assert.ok(mainDiffRow);
    mainDiffRow.querySelector('.stm-diff-item-head').click();
    assert.ok(
      dockEl.querySelector('.stm-diff-line.is-add') && dockEl.querySelector('.stm-diff-line.is-del'),
      '展开已改条目应渲染红删绿增的逐行 Diff',
    );

    // 点「撤销上次操作」应恢复缝入前状态
    dockEl.querySelector('.stm-stitch-undo-btn').click();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(
      liveOai.prompts.some(p => p.name === '防抢话模块'),
      false,
      '点击「撤销上次操作」应完整回滚刚才缝入的条目',
    );

    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
  }
});

test('v0.9.45 fixes: 输入栏非纯享态防叠压透字与毛玻璃保留、大预设导出TT防卡死截断预览全文复制、自动滚动GPU合成器分段接力', async () => {
  const { readFileSync } = await import('node:fs');
  const { createTapImmersive } = await import('../src/shell/tap-immersive.js');
  const { createReadingTools, AUTOSCROLL_SPEEDS } = await import('../src/shell/reading-tools.js');
  const { exportPresetToJsonString } = await import('../src/modules/preset-backend.js');

  // 1. 输入栏半透明与叠压修复验证：
  //    默认 tapPureReading=false 时不挂 stm-tap-pure-enabled，style.css 仅在纯享开启态悬浮 #form_sheld 且移动端加速不剥离输入栏毛玻璃
  const cssText = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const cssNoComments = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(
    cssNoComments.includes('html body.stm-shell-active.stm-tap-pure-enabled:not(.movingUI):not(.waifuMode):not(.stm-home-cloak) #form_sheld#form_sheld'),
    true,
    '#form_sheld 绝对定位悬浮应仅在开启轻触全屏纯享阅读 (.stm-tap-pure-enabled) 时生效',
  );
  assert.equal(
    /body\.stm-turbo-mobile\s+#send_form\b/.test(cssNoComments),
    false,
    '移动端加速引擎不应粗暴剥离 #send_form 的毛玻璃，防止半透输入栏直接透明见底',
  );

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const ctx = {
      characterId: 0,
      characters: [{ name: '测试角色', avatar: 'v45.png' }],
      chatCompletionSettings: {
        temp_openai: 1,
        reverse_proxy: 'https://secret.example/v1',
        proxy_password: 'secret-password',
        prompts: [{ identifier: 'p1', name: '主设定', role: 'system', content: 'A'.repeat(2000) }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'p1', enabled: true }] }],
      },
      extensionSettings: {
        st_mate: { shellEnabled: true, tapPureReading: false },
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const tapImm = createTapImmersive({
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
      shouldSuppressTap: () => false,
    });
    tapImm.refresh();
    assert.equal(
      doc.body.classList.contains('stm-tap-pure-enabled'),
      false,
      '默认未开启轻触全屏纯享阅读时不应挂载 stm-tap-pure-enabled',
    );
    store.update({ tapPureReading: true });
    tapImm.refresh();
    assert.equal(
      doc.body.classList.contains('stm-tap-pure-enabled'),
      true,
      '开启轻触全屏纯享阅读后应挂载 stm-tap-pure-enabled 以支持零重排纯享切换',
    );
    tapImm.destroy();
    assert.equal(doc.body.classList.contains('stm-tap-pure-enabled'), false);

    // 2. 大预设导出：不污染宿主对象 + TT 保底导出大 JSON 截断 textarea 预览防卡死、一键复制仍写入 100% 全文
    const exported = exportPresetToJsonString('', { getContext: () => ctx });
    assert.equal(exported.ok, true);
    assert.equal(exported.jsonText.includes('secret-password'), false, '导出文本必须剥离反代密码');
    assert.equal(
      ctx.chatCompletionSettings.proxy_password,
      'secret-password',
      '浅拷贝脱敏导出绝不可篡改宿主实时 chatCompletionSettings',
    );

    const hugeJson = JSON.stringify(
      {
        name: '超大测试预设',
        prompts: Array.from({ length: 80 }, (_, idx) => ({
          identifier: `id-${idx}`,
          name: `规则条目 ${idx}`,
          content: '长文预设内容测试'.repeat(300),
        })),
      },
      null,
      2,
    );
    assert.ok(hugeJson.length > 150000, '构造测试样本应超过 150KB 触发大文件防卡死路径');

    let copiedFull = '';
    const anchorHrefs = [];
    const origCreateEl = doc.createElement.bind(doc);
    doc.createElement = tag => {
      const node = origCreateEl(tag);
      if (String(tag).toLowerCase() === 'a') {
        node.click = () => anchorHrefs.push(node.href);
      }
      return node;
    };

    const tauriRoot = {
      __TAURI__: {},
      navigator: {
        userAgent: 'Mozilla/5.0 (iPhone)',
        clipboard: {
          writeText: async text => {
            copiedFull = text;
          },
        },
      },
      URL: {
        createObjectURL: () => 'blob:mock-huge-preset',
        revokeObjectURL() {},
      },
    };
    const hugeBlob = new Blob([hugeJson], { type: 'application/json' });
    const saveRes = await saveExportBlob(hugeBlob, '超大测试预设.json', {
      doc,
      root: tauriRoot,
      textContent: hugeJson,
    });
    assert.equal(saveRes.mode, 'tauri-fallback');
    assert.equal(
      anchorHrefs[0],
      'blob:mock-huge-preset',
      '超大 JSON 在 TT 保底通道应走零拷贝 blob URL 而非巨型 base64 data: URI',
    );
    const dlg = doc.getElementById('stm-export-fallback-dialog');
    const previewTa = dlg.querySelector('.stm-export-json-preview');
    assert.equal(previewTa.dataset.truncated, '1', '大 JSON 预览框应自动截断防止手机端排版卡死');
    assert.ok(previewTa.value.length < 5000, '截断后的预览框字符数应保持轻巧');

    dlg.querySelector('.stm-export-copy-btn').click();
    await new Promise(r => setTimeout(r, 10));
    assert.equal(copiedFull, hugeJson, '点击一键复制仍必须将 100% 完整大 JSON 写入剪贴板');
    closeExportFallbackDialog(doc, tauriRoot);

    // 3. 自动滚动 GPU 合成器分段接力验证
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    chatEl.scrollHeight = 6000;
    chatEl.clientHeight = 800;
    chatEl.scrollTop = 100;
    chatEl.getBoundingClientRect = () => ({ top: 0, bottom: 800, height: 800 });

    const createdAnims = [];
    for (let i = 0; i < 3; i += 1) {
      const mes = doc.createElement('div');
      mes.className = 'mes';
      mes.getBoundingClientRect = () => ({ top: i * 400, bottom: (i + 1) * 400, height: 400 });
      mes.animate = (keyframes, timing) => {
        const anim = {
          keyframes,
          timing,
          playState: 'running',
          currentTime: 0,
          onfinish: null,
          cancelled: false,
          cancel() {
            this.cancelled = true;
            this.playState = 'idle';
          },
        };
        createdAnims.push(anim);
        return anim;
      };
      chatEl.append(mes);
    }
    doc.body.append(chatEl);

    const gpuTools = createReadingTools({
      getContext: () => ctx,
      root: win,
    });
    assert.equal(gpuTools.startAutoScroll(), true);
    assert.equal(gpuTools.getAutoScrollEngine(), 'gpu', '支持 Web Animations API 时应启用 GPU 合成器分段接力引擎');
    assert.equal(createdAnims.length, 3, '应对视口范围内的消息子节点派发 GPU translate3d 动画');
    assert.equal(
      chatEl.style.getPropertyValue('scroll-behavior'),
      'auto',
      'GPU 自动滚动运行期应锁定 scroll-behavior:auto 避免被主题 smooth 拖卡',
    );

    // 模拟播放 2 秒后用户切换速度 -> 应精确按 2s * 52px/s = 104px 落盘 scrollTop 并以新速度无缝接力下一段
    createdAnims[0].currentTime = 2000;
    gpuTools.cycleAutoScrollSpeed();
    assert.equal(
      Math.round(chatEl.scrollTop),
      100 + AUTOSCROLL_SPEEDS[1].pxPerSec * 2,
      '切速时应精确结算已滚动距离到 scrollTop 再无缝开启下一段',
    );
    assert.equal(createdAnims[0].cancelled, true);
    assert.equal(createdAnims.length, 6, '切速后应立即启动新一轮 GPU 分段动画');

    // 模拟新一段跑完 onfinish -> 应自动整段结算 scrollTop 并接力
    const batch2Master = createdAnims[3];
    const beforeFinishTop = chatEl.scrollTop;
    batch2Master.playState = 'finished';
    batch2Master.onfinish();
    assert.ok(chatEl.scrollTop > beforeFinishTop + 1000, 'onfinish 后应提交整段距离并继续接力');

    // 暂停应立刻停止动画并解锁 scroll-behavior
    gpuTools.pauseAutoScroll('user');
    assert.equal(gpuTools.getAutoScrollEngine(), 'idle');
    assert.equal(chatEl.style.getPropertyValue('scroll-behavior'), '');
    gpuTools.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.46 fixes: 悬浮底栏美化兼容轻触正文全屏不再强按贴底 + 悬浮快捷栏与底栏自动收纳独立开关', async () => {
  const { readFileSync } = await import('node:fs');
  const { createTapImmersive } = await import('../src/shell/tap-immersive.js');
  const { createFloatCapsule } = await import('../src/shell/float-capsule.js');
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');
  const { createModuleBridge } = await import('../src/core/registry.js');

  // 1. style.css 悬浮底栏零权重兜底校验：stm-tap-pure-enabled 与 stm-pure-reading 严禁对 #form_sheld 强写 bottom:0 !important
  const cssText = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const cssNoComments = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  const tapPureBlockMatch = cssNoComments.match(
    /html body\.stm-shell-active\.stm-tap-pure-enabled:not\(\.movingUI\):not\(\.waifuMode\):not\(\.stm-home-cloak\) #form_sheld#form_sheld\s*\{([^}]*)\}/,
  );
  assert.ok(tapPureBlockMatch, '应保留 stm-tap-pure-enabled #form_sheld 绝对定位规则');
  assert.equal(
    /bottom\s*:\s*0\s*!important/.test(tapPureBlockMatch[1]),
    false,
    '开启轻触正文全屏时不应强锁 bottom: 0 !important，防止悬浮底栏美化被压贴底',
  );
  assert.equal(
    /margin\s*:\s*0\s+auto\s*!important/.test(tapPureBlockMatch[1]),
    false,
    '开启轻触正文全屏时不应强锁 margin: 0 auto !important，保留主题悬浮边距',
  );
  assert.ok(
    cssNoComments.includes(
      ':where(html body.stm-shell-active.stm-tap-pure-enabled:not(.movingUI):not(.waifuMode):not(.stm-home-cloak) #form_sheld)',
    ),
    '普通非悬浮主题仍通过零权重 :where() 兜底稳居底部居中',
  );

  // 2. schema 默认值与归一化校验
  assert.equal(DEFAULT_SETTINGS.floatCapsuleAbsorbBottom, true);
  assert.equal(normalizeSettings({}).floatCapsuleAbsorbBottom, true);
  assert.equal(normalizeSettings({ floatCapsuleAbsorbBottom: false }).floatCapsuleAbsorbBottom, false);

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    // 3. tap-immersive 计算 --stm-composer-space 时自动计入悬浮底栏距底留白
    const sheld = doc.createElement('div');
    sheld.id = 'sheld';
    sheld.getBoundingClientRect = () => ({ top: 0, bottom: 800, left: 0, right: 390, width: 390, height: 800 });
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    const formSheld = doc.createElement('div');
    formSheld.id = 'form_sheld';
    formSheld.offsetHeight = 56;
    formSheld.getBoundingClientRect = () => ({ top: 726, bottom: 782, left: 12, right: 378, width: 366, height: 56 });
    const sendForm = doc.createElement('div');
    sendForm.id = 'send_form';
    const qrBar = doc.createElement('div');
    qrBar.id = 'qr--bar';
    const qrBtn = doc.createElement('button');
    qrBtn.className = 'qr--button';
    qrBtn.textContent = '美化快捷钮';
    qrBar.append(qrBtn);
    const nonQR = doc.createElement('div');
    nonQR.id = 'nonQRFormItems';
    const rightSend = doc.createElement('div');
    rightSend.id = 'rightSendForm';
    const themedExtBtn = doc.createElement('button');
    themedExtBtn.id = 'custom_theme_btn';
    themedExtBtn.textContent = '美化按钮';
    rightSend.append(themedExtBtn);
    nonQR.append(rightSend);
    sendForm.append(qrBar, nonQR);
    formSheld.append(sendForm);
    sheld.append(chatEl, formSheld);
    doc.body.append(sheld);

    const ctx = {
      characterId: 0,
      characters: [{ name: '测试角色', avatar: 'v46.png' }],
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          tapPureReading: true,
          floatCapsuleEnabled: true,
          floatCapsuleAbsorbBottom: true,
        },
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const tapImm = createTapImmersive({
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
      shouldSuppressTap: () => false,
    });
    tapImm.refresh();
    assert.equal(
      sheld.style.getPropertyValue('--stm-composer-space'),
      '74px',
      '悬浮底栏距底 18px + 自身 56px 应共同计入 --stm-composer-space (74px)，避免底栏挡住最后一楼',
    );
    tapImm.destroy();

    // 4. 悬浮快捷栏与底栏收纳拆分：开启底栏收纳时收起底栏按钮，关闭后立即还原原位且保留侧边翻楼球
    const capsule = createFloatCapsule({
      root: { ...win, document: doc },
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
    });
    capsule.refresh();

    const capEl = doc.getElementById('stm-float-capsule');
    assert.ok(capEl && !capEl.hidden, '侧边悬浮翻楼球应正常挂载显示');
    assert.equal(qrBar.dataset.stmClutterHidden, '1', '默认开启底栏收纳时应收起 #qr--bar');
    assert.equal(themedExtBtn.dataset.stmClutterHidden, '1', '默认开启底栏收纳时应收起底栏外挂按钮');

    // 通过设置中心「悬浮快捷栏与底栏收纳 → 设置」关掉「自动收纳底栏外挂按钮」
    const dlg = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge: createModuleBridge({ root: win, getContext: () => ctx, store }),
      onToggleShell() {},
      onPreviewAtmosphere() {},
    });
    dlg.open('modules');
    const dialogEl = doc.getElementById('stm-settings-dialog');
    const floatCard = dialogEl
      .querySelectorAll('.stm-switch-card')
      .find(c => c.querySelector('.stm-switch-title')?.textContent === '悬浮快捷栏与底栏收纳');
    floatCard.querySelector('.stm-row-inline-btn').click();

    const absorbCheckbox = dialogEl.querySelector('.stm-float-absorb-input');
    assert.ok(absorbCheckbox, '悬浮快捷栏设置展开后应展示「自动收纳底栏外挂按钮」独立开关');
    assert.equal(absorbCheckbox.checked, true);
    absorbCheckbox.checked = false;
    absorbCheckbox.dispatchEvent({ type: 'change', target: absorbCheckbox });

    assert.equal(store.get().floatCapsuleAbsorbBottom, false);
    capsule.refresh();

    assert.equal(capEl.hidden, false, '关闭底栏收纳后，侧边悬浮翻楼球仍应保持显示可用');
    assert.equal(qrBar.dataset.stmClutterHidden, undefined, '关闭底栏收纳后 #qr--bar 应立即原位恢复');
    assert.equal(themedExtBtn.dataset.stmClutterHidden, undefined, '关闭底栏收纳后底栏美化按钮应立即原位恢复');
    const bagBtn = capEl.querySelector('.stm-float-bag');
    assert.equal(bagBtn.hidden, true, '无底栏收纳项且无野生悬浮球时，中间收纳袋圆球应自动隐去，只留上下翻楼球');

    dlg.destroy();
    capsule.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.47 fixes: 缝合空分组自动清理与删组不复活 + 多条归组同步不互踢 + API连接同步酒馆原生在线态', async () => {
  const {
    assignPromptToGroup,
    cleanupEmptyStitchGroup,
    createPresetPromptGroup,
    deletePresetPromptGroup,
    readPresetPromptGroups,
  } = await import('../src/modules/preset-backend.js');
  const { stitchPromptEntriesIntoCurrent } = await import('../src/modules/preset-stitch.js');
  const { createPresetDock } = await import('../src/modules/preset-dock.js');
  const {
    readHostOnlineStatus,
    syncHostOnlineStatus,
  } = await import('../src/modules/api-backend.js');
  const { createApiDock } = await import('../src/modules/api-dock.js');

  // 1) 绿豆冰 Bug：删掉最后一个分组时不得被未落盘的 fallbackPreset / entryGrouping 原地复活；
  //    把缝合自动建的「缝合 · xxx」分组条目移空后自动清理该 0/0 空分组；且任意 0/0 空分组在日常视图即可一键删除
  const oai1 = {
    prompts: [
      { identifier: 'main', name: '主系统', system_prompt: true, marker: false, enabled: true, role: 'system', content: 'A' },
      { identifier: 'e1', name: '条目1', system_prompt: false, marker: false, enabled: true, role: 'system', content: 'B' },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'e1', enabled: true },
        ],
      },
    ],
    extensions: {},
  };
  const fallback1 = structuredClone(oai1);
  const stitchRes1 = stitchPromptEntriesIntoCurrent(
    oai1,
    [{ identifier: 'src_1', name: '缝入规则', role: 'system', enabled: true, content: '规则正文' }],
    { placement: 'end', createGroup: true, groupName: '缝合 · 【未定】Gemini', fallbackPreset: fallback1 },
  );
  assert.equal(stitchRes1.ok, true);
  assert.ok(stitchRes1.group?.id);
  const stitchEntryId = stitchRes1.createdIdentifiers[0];

  // 把缝合组内唯一条目移到「未分组」，再清理空缝合组 -> 不得复活！
  const unassignRes = assignPromptToGroup(oai1, stitchEntryId, '', { fallbackPreset: fallback1 });
  assert.equal(unassignRes.ok, true);
  assert.equal(unassignRes.prevGroupId, stitchRes1.group.id);
  const cleanRes = cleanupEmptyStitchGroup(oai1, unassignRes.prevGroupId, { fallbackPreset: fallback1 });
  assert.equal(cleanRes.cleaned, true, '移空「缝合 · xxx」后应自动清理该 0/0 空分组');
  assert.equal(
    readPresetPromptGroups(oai1, { fallbackPreset: fallback1 }).groups.length,
    0,
    '删完最后一个分组后即使 fallbackPreset 尚未落盘也不得复活空分组',
  );

  // 手动新建空分组（非缝合前缀），验证 PresetDock 普通视图下直接呈现「删除空组」按钮并能一击清除
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  const { doc, win } = createMiniDomHarness();
  try {
    globalThis.document = doc;
    globalThis.window = win;

    const manualEmpty = createPresetPromptGroup(oai1, '手动空组', { fallbackPreset: fallback1 });
    assert.equal(manualEmpty.ok, true);
    const pCtx = {
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'c1.png', name: '测试卡', data: {} }],
      chat: [],
      chatMetadata: {},
      extensionSettings: { st_mate: {} },
      chatCompletionSettings: oai1,
      saveSettingsDebounced() {},
      getPresetManager: () => ({
        getPresetList: () => ({ presets: [fallback1], preset_names: { 测试预设: 0 } }),
        getSelectedPresetName: () => '测试预设',
      }),
    };
    const pStore = createSettingsStore({ getContext: () => pCtx });
    pStore.hydrate();
    const pDock = createPresetDock({ getContext: () => pCtx, store: pStore });
    pDock.open();
    const pDockEl = doc.getElementById('stm-preset-dock');
    const quickDelBtn = pDockEl.querySelector('.stm-empty-group-del-btn');
    assert.ok(quickDelBtn, '普通视图下 0/0 空分组应直接提供「删除空组」按钮');
    quickDelBtn.click();
    assert.equal(
      pDockEl.querySelectorAll('.stm-entry-group-section').length,
      0,
      '点击「删除空组」后 0/0 空分组应立刻彻底移除且不复活',
    );
    pDock.destroy();

    // 2) 鱼 Bug：同时带 baibaiToolkit (含 version: 1) 与 entryGrouping 的预设里，
    //    连续缝入两条文风并依次归入「文风」分组，两条都应稳稳留在组内、同步紧贴原组顺序、同步镜像到 fallbackPreset 且保留 version: 1
    const oai2 = {
      prompts: [
        { identifier: 'main', name: '主系统', system_prompt: true, marker: false, enabled: true, role: 'system', content: 'A' },
        { identifier: 'st_orig', name: '原文风', system_prompt: false, marker: false, enabled: true, role: 'system', content: 'S0' },
        { identifier: 'chatHistory', name: '历史', system_prompt: true, marker: true, enabled: true, role: 'system', content: '' },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'main', enabled: true },
            { identifier: 'st_orig', enabled: true },
            { identifier: 'chatHistory', enabled: true },
          ],
        },
      ],
      extensions: {
        baibaiToolkit: {
          presetPromptGroups: {
            version: 1,
            groups: [{ id: 'g_style', name: '文风', order: 0, collapsed: false, enabled: true }],
            prompts: { st_orig: { groupId: 'g_style' } },
          },
        },
        entryGrouping: [
          { id: 'g_style', name: '文风', mode: 'inclusive', startIdentifier: 'st_orig', endIdentifier: 'st_orig' },
        ],
      },
    };
    const fallback2 = structuredClone(oai2);
    const stitchedTwo = stitchPromptEntriesIntoCurrent(
      oai2,
      [
        { identifier: 'src_s1', name: '缝合文风A', role: 'system', enabled: true, content: 'SA' },
        { identifier: 'src_s2', name: '缝合文风B', role: 'system', enabled: true, content: 'SB' },
      ],
      { placement: 'end', createGroup: false, fallbackPreset: fallback2 },
    );
    assert.equal(stitchedTwo.createdIdentifiers.length, 2);
    const [idA, idB] = stitchedTwo.createdIdentifiers;

    assignPromptToGroup(oai2, idA, 'g_style', { fallbackPreset: fallback2 });
    assignPromptToGroup(oai2, idB, 'g_style', { fallbackPreset: fallback2 });

    const finalGroups = readPresetPromptGroups(oai2, { fallbackPreset: fallback2 });
    assert.equal(finalGroups.prompts[idA]?.groupId, 'g_style', '第一条文风应稳稳留在「文风」组内');
    assert.equal(finalGroups.prompts[idB]?.groupId, 'g_style', '第二条文风应稳稳留在「文风」组内');
    assert.equal(oai2.extensions.baibaiToolkit.presetPromptGroups.version, 1, '应保留柏宝箱 version 字段');
    assert.equal(fallback2.extensions.baibaiToolkit.presetPromptGroups.prompts[idA]?.groupId, 'g_style', '应同步镜像到 fallbackPreset 防旧缓存冲掉');
    assert.equal(fallback2.extensions.baibaiToolkit.presetPromptGroups.prompts[idB]?.groupId, 'g_style');
    assert.deepEqual(
      oai2.prompt_order[0].order.map(x => x.identifier),
      ['main', 'st_orig', idA, idB, 'chatHistory'],
      '归组时应把两条缝合文风同步挪到「文风」组真实发送位置（chatHistory 之前）',
    );
    assert.equal(oai2.extensions.entryGrouping[0].endIdentifier, idB, '同步扩展区间型 entryGrouping 尾锚点');

    // 3) 布酱栗猫 Bug：酒馆底层 onlineStatus === 'no_connection' 时，伴侣不得假绿「已就绪」；
    //    点击「连接」拉通模型后应同步点亮酒馆原生在线态与 #send_but 发送按钮
    const indicator = doc.createElement('div');
    indicator.className = 'online_status_indicator';
    const statusText = doc.createElement('div');
    statusText.className = 'online_status_text';
    statusText.textContent = '未连接';
    const sendBut = doc.createElement('div');
    sendBut.id = 'send_but';
    sendBut.className = 'displayNone';
    doc.body.appendChild(indicator);
    doc.body.appendChild(statusText);
    doc.body.appendChild(sendBut);

    const apiCtx = {
      onlineStatus: 'no_connection',
      chatCompletionSettings: {
        chat_completion_source: 'custom',
        custom_url: 'http://192.168.31.19:8050/v1',
        custom_model: 'gemini-4-carbon',
      },
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          modules: { api: true },
          apiStudio: {
            activeStationId: 'st_lan',
            defaultStationId: 'st_lan',
            stations: [
              {
                id: 'st_lan',
                name: '192.168.31.19:8050',
                source: 'custom',
                url: 'http://192.168.31.19:8050/v1',
                secretId: 'sec_lan',
                secretKeyType: 'api_key_custom',
                model: 'gemini-4-carbon',
                cachedModels: ['gemini-4-carbon'],
              },
            ],
          },
        },
      },
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
    };

    assert.deepEqual(readHostOnlineStatus({ getContext: () => apiCtx, doc }), {
      known: true,
      connected: false,
      rawStatus: 'no_connection',
    });

    globalThis.fetch = async url => {
      const href = String(url || '');
      if (href.includes('api/secrets/read')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ api_key_custom: [{ id: 'sec_lan', label: 'LAN', active: true, value: 'sk-***500' }] }),
        };
      }
      if (href.includes('api/secrets/rotate')) {
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      if (href.includes('chat-completions/status')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: [{ id: 'gemini-4-carbon' }, { id: 'gemini-4-hydrogen' }] }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };

    const apiStore = createSettingsStore({ getContext: () => apiCtx });
    apiStore.hydrate();
    const apiDock = createApiDock({ getContext: () => apiCtx, store: apiStore });
    apiDock.open();
    await new Promise(r => setTimeout(r, 20));

    const apiDockEl = doc.getElementById('stm-api-dock');
    assert.equal(
      apiDockEl.querySelector('.stm-station-ready-text')?.textContent,
      '未连接',
      '酒馆处于 no_connection 时不得误显绿灯「已就绪」，应诚实显示「未连接」',
    );
    const connectNowBtn = apiDockEl.querySelector('.stm-connect-now-btn');
    assert.ok(connectNowBtn, '酒馆未连接时应直接提供一键「连接」按钮');

    // 点击「连接」后同步点亮酒馆原生在线状态与发送按钮
    connectNowBtn.click();
    await new Promise(r => setTimeout(r, 40));

    assert.equal(apiCtx.onlineStatus, 'Valid', '连接成功后应同步点亮酒馆底层 onlineStatus');
    assert.equal(indicator.classList.contains('success'), true, '应同步点亮酒馆原生绿灯');
    assert.equal(sendBut.classList.contains('displayNone'), false, '应同步恢复底栏 #send_but 发送按钮');
    assert.equal(
      apiDockEl.querySelector('.stm-station-ready-text')?.textContent,
      '已就绪',
      '同步连通后状态灯应转为「已就绪」',
    );

    // 验证 syncHostOnlineStatus 支持传入原生 scriptModule 调用 setOnlineStatus + resultCheckStatus
    const calls = [];
    const syncRes = await syncHostOnlineStatus({
      connected: true,
      label: 'Valid',
      scriptModule: {
        setOnlineStatus: v => calls.push(`set:${v}`),
        resultCheckStatus: () => calls.push('check'),
      },
    });
    assert.equal(syncRes.via, 'script');
    assert.deepEqual(calls, ['set:Valid', 'check']);

    apiDock.destroy();
  } finally {
    globalThis.fetch = prevFetch;
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.48 fixes & preset drag-drop: 发送/停止键防遮挡 + 扩展标题美化防挤字 + 首页悬浮球持续收纳 + 预设条目拖拽跨组重排', async () => {
  const { readFileSync } = await import('node:fs');
  const { createFloatCapsule } = await import('../src/shell/float-capsule.js');
  const {
    cleanupEmptyStitchGroup,
    readPresetPromptGroups,
    relocatePromptEntry,
  } = await import('../src/modules/preset-backend.js');
  const { stitchPromptEntriesIntoCurrent } = await import('../src/modules/preset-stitch.js');
  const { createPresetDock } = await import('../src/modules/preset-dock.js');

  // 1) CSS 护栏（莉莉娅 & 姜雨灵）：
  //    - #rm_extensions_block .inline-drawer-header 不得强压 padding !important 吃掉美化左侧 ::before 符号
  //    - 悬浮收纳隐藏规则不得把 .stm-home-cloak 排除在外，且首页单球态 .is-home-bag-only 不被 stm-home-cloak 隐身
  const cssText = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const extHeaderMatch = cssText.match(
    /body\.stm-shell-active\s+#rm_extensions_block\s+\.inline-drawer-header\s*\{([^}]*)\}/,
  );
  assert.ok(extHeaderMatch, '应保留扩展抽屉标题块的基础样式选择器');
  assert.equal(
    /padding\s*:/i.test(extHeaderMatch[1]),
    false,
    '#rm_extensions_block .inline-drawer-header 不得强覆写 padding，以免挤掉第三方美化的左侧装饰符号',
  );
  assert.equal(
    /min-height\s*:/i.test(extHeaderMatch[1]),
    false,
    '#rm_extensions_block .inline-drawer-header 不得强覆写 min-height',
  );
  assert.equal(
    cssText.includes('stm-float-capsule-on:not(.stm-home-cloak)'),
    false,
    '悬浮球隐藏规则不应再排除首页 stm-home-cloak',
  );
  assert.equal(
    cssText.includes('body.stm-home-cloak .stm-float-capsule:not(.is-home-bag-only)'),
    true,
    '首页仅留单颗收纳球 (.is-home-bag-only) 时不应被 stm-home-cloak 压成不可见',
  );

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  try {
    globalThis.document = doc;
    globalThis.window = win;

    // 2) 在哪安装插件 Bug：悬浮发送/停止键叠在输入框右侧时，发图按钮自动左移避让；生成中 (#mes_stop 显示或 setGenerating(true)) 自动隐藏发图按钮
    const sendForm = doc.createElement('form');
    sendForm.id = 'send_form';
    const nonQR = doc.createElement('div');
    nonQR.id = 'nonQRFormItems';
    nonQR.getBoundingClientRect = () => ({ left: 0, right: 390, top: 700, bottom: 760, width: 390, height: 60 });
    const textarea = doc.createElement('textarea');
    textarea.id = 'send_textarea';
    textarea.getBoundingClientRect = () => ({ left: 56, right: 374, top: 708, bottom: 752, width: 318, height: 44 });
    const rightForm = doc.createElement('div');
    rightForm.id = 'rightSendForm';
    // 模拟美化把 #rightSendForm 悬浮压在输入框最右段 (332~374)
    rightForm.getBoundingClientRect = () => ({ left: 332, right: 374, top: 710, bottom: 750, width: 42, height: 40 });
    const sendBut = doc.createElement('div');
    sendBut.id = 'send_but';
    sendBut.getBoundingClientRect = () => ({ left: 336, right: 372, top: 712, bottom: 748, width: 36, height: 36 });
    const mesStop = doc.createElement('div');
    mesStop.id = 'mes_stop';
    mesStop.className = 'displayNone';
    mesStop.getBoundingClientRect = () => ({ left: 336, right: 372, top: 712, bottom: 748, width: 36, height: 36 });
    rightForm.append(sendBut, mesStop);
    nonQR.append(textarea, rightForm);
    sendForm.append(nonQR);
    doc.body.append(sendForm);

    const visionCtx = {
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'c.png', name: '测试角色' }],
      chat: [{ is_user: false, mes: 'hi' }],
      mainApi: 'openai',
      chatCompletionSettings: { media_inlining: true },
      extensionSettings: { st_mate: { shellEnabled: true } },
      saveSettingsDebounced() {},
    };
    const visionStore = createSettingsStore({ getContext: () => visionCtx });
    visionStore.hydrate();
    const chatVision = createChatVision({ root: win, getContext: () => visionCtx, store: visionStore });
    chatVision.refresh();

    const imgBtn = doc.getElementById('stm-send-image-btn');
    assert.ok(imgBtn, '应挂载发图按钮');
    assert.equal(imgBtn.hidden, false, '非生成态应正常显示发图按钮');
    const rightOffsetPx = Number.parseFloat(imgBtn.style.getPropertyValue('--stm-img-btn-right'));
    // formRight(390) - rightForm.left(332) + 10 = 68px，远大于单纯 textarea 右侧 26px
    assert.ok(rightOffsetPx >= 64, `发图按钮应自动避让悬浮在输入框右侧的发送键 (got ${rightOffsetPx}px)`);

    // 模拟酒馆进入生成中（#mes_stop 显现 + setGenerating(true)）
    mesStop.className = '';
    chatVision.setGenerating(true);
    assert.equal(imgBtn.hidden, true, '生成中必须隐藏发图按钮，绝不拦截取消生成点击');

    // 模拟生成结束
    mesStop.className = 'displayNone';
    chatVision.setGenerating(false);
    assert.equal(imgBtn.hidden, false, '生成结束后应自动恢复发图按钮');
    chatVision.destroy();

    // 3) 姜雨灵 Bug：重进酒馆停在首页不进卡时，已开启悬浮窗收纳应持续吞住野生悬浮球，仅露单颗收纳球（且不吞底栏、不露翻楼键）
    const qrBar = doc.createElement('div');
    qrBar.id = 'qr--bar';
    const qrBtn = doc.createElement('button');
    qrBtn.className = 'qr--button';
    qrBtn.textContent = '快捷回复';
    qrBar.append(qrBtn);
    sendForm.append(qrBar);

    let inChatNow = false;
    const capCtx = {
      characterId: undefined,
      groupId: null,
      characters: [{ avatar: 'c.png', name: '测试角色' }],
      chat: [],
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          floatCapsuleEnabled: true,
          floatCapsuleAbsorbBottom: true,
          floatTuckedSelectors: { __global__: ['id:third-party-home-orb'] },
        },
      },
      saveSettingsDebounced() {},
    };
    const capStore = createSettingsStore({ getContext: () => capCtx });
    capStore.hydrate();

    const capsule = createFloatCapsule({
      root: win,
      getContext: () => capCtx,
      store: capStore,
      isHomeCloaked: () => !inChatNow,
    });
    // 首页无任何野生悬浮球时：整条胶囊隐藏，零打扰
    capsule.refresh();
    const capEl = doc.getElementById('stm-float-capsule');
    assert.ok(capEl);
    assert.equal(capEl.hidden, true, '首页无野生悬浮球时应保持隐藏零视觉打扰');
    assert.equal(qrBar.dataset.stmClutterHidden, undefined, '首页不得误吞底栏按钮');

    // 首页出现已被收纳记忆的第三方悬浮球
    const wildOrb = doc.createElement('button');
    wildOrb.id = 'third-party-home-orb';
    wildOrb.title = '第三方小挂件';
    wildOrb.style.position = 'fixed';
    wildOrb.style.pointerEvents = 'auto';
    wildOrb.offsetWidth = 44;
    wildOrb.offsetHeight = 44;
    wildOrb.getBoundingClientRect = () => ({ left: 330, top: 240, right: 374, bottom: 284, width: 44, height: 44 });
    doc.body.append(wildOrb);

    capsule.refresh();
    assert.equal(wildOrb.dataset.stmClutterHidden, '1', '首页不进卡也必须持续收纳已记住的第三方悬浮球');
    assert.equal(capEl.hidden, false, '首页存在已收纳/野生悬浮球时应展示单颗收纳球方便随时放出或点开');
    assert.equal(capEl.classList.contains('is-home-bag-only'), true, '首页应标记 is-home-bag-only 单球模式');
    assert.equal(capEl.querySelector('.stm-float-up').hidden, true, '首页隐藏上翻楼按钮');
    assert.equal(capEl.querySelector('.stm-float-down').hidden, true, '首页隐藏下翻楼按钮');
    assert.equal(capEl.querySelector('.stm-float-bag').hidden, false, '首页保留中间收纳球');
    assert.equal(qrBar.dataset.stmClutterHidden, undefined, '首页仍不得吞掉底栏');

    // 切进角色对话后，恢复完整三球 + 底栏收纳
    inChatNow = true;
    capCtx.characterId = 0;
    capCtx.chat = [{ is_user: false, mes: 'hello' }];
    capsule.refresh();
    assert.equal(capEl.classList.contains('is-home-bag-only'), false, '进入对话后退出首页单球模式');
    assert.equal(capEl.querySelector('.stm-float-up').hidden, false, '进入对话后恢复上翻楼按钮');
    assert.equal(capEl.querySelector('.stm-float-down').hidden, false, '进入对话后恢复下翻楼按钮');
    assert.equal(wildOrb.dataset.stmClutterHidden, '1', '进卡后已收纳悬浮球继续保持隐身');
    capsule.destroy();

    // 4) 绿豆冰需求：预设条目拖拽跨组/同组重排 (relocatePromptEntry + 拖拽把手 UI)
    const dragOai = {
      prompts: [
        { identifier: 'main', name: '主系统', system_prompt: true, marker: false, enabled: true, role: 'system', content: 'M' },
        { identifier: 's1', name: '原文风1', system_prompt: false, marker: false, enabled: true, role: 'system', content: 'S1' },
        { identifier: 's2', name: '原文风2', system_prompt: false, marker: false, enabled: true, role: 'system', content: 'S2' },
        { identifier: 'tail', name: '尾注', system_prompt: false, marker: false, enabled: true, role: 'system', content: 'T' },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'main', enabled: true },
            { identifier: 's1', enabled: true },
            { identifier: 's2', enabled: true },
            { identifier: 'tail', enabled: true },
          ],
        },
      ],
      extensions: {
        baibaiToolkit: {
          presetPromptGroups: {
            version: 1,
            groups: [
              { id: 'g_style', name: '文风', order: 0, collapsed: false, enabled: true },
              { id: 'g_extra', name: '折叠组', order: 1, collapsed: true, enabled: true },
            ],
            prompts: {
              s1: { groupId: 'g_style' },
              s2: { groupId: 'g_style' },
            },
          },
        },
        entryGrouping: [
          { id: 'g_style', name: '文风', mode: 'inclusive', startIdentifier: 's1', endIdentifier: 's2' },
        ],
      },
    };
    const dragFallback = structuredClone(dragOai);
    const stitchedDrag = stitchPromptEntriesIntoCurrent(
      dragOai,
      [{ identifier: 'src_new', name: '缝入新文风', role: 'system', enabled: true, content: 'NEW' }],
      { placement: 'end', createGroup: true, groupName: '缝合 · 外部预设', fallbackPreset: dragFallback },
    );
    const newId = stitchedDrag.createdIdentifiers[0];

    // 把缝入的新条目直接拖到「文风」组第一条 (s1) 之前
    const moveRes1 = relocatePromptEntry(
      dragOai,
      newId,
      { kind: 'entry', targetId: 's1', position: 'before' },
      { fallbackPreset: dragFallback },
    );
    assert.equal(moveRes1.ok, true);
    assert.equal(moveRes1.changed, true);
    assert.equal(moveRes1.nextGroupId, 'g_style', '拖到组内条目前应自动并入该分组');
    assert.deepEqual(
      dragOai.prompt_order[0].order.map(x => x.identifier),
      ['main', newId, 's1', 's2', 'tail'],
      'prompt_order 应精准落位在目标条目正上方',
    );
    assert.equal(
      dragOai.extensions.entryGrouping[0].startIdentifier,
      newId,
      '插到区间型 entryGrouping 首锚点之前时应同步扩展 startIdentifier',
    );
    assert.equal(
      dragFallback.extensions.baibaiToolkit.presetPromptGroups.prompts[newId]?.groupId,
      'g_style',
      '拖拽改组应同步镜像到 fallbackPreset',
    );

    // 移空后的「缝合 · 外部预设」空分组自动清理
    const cleanAfterDrag = cleanupEmptyStitchGroup(dragOai, moveRes1.prevGroupId, { fallbackPreset: dragFallback });
    assert.equal(cleanAfterDrag.cleaned, true, '拖走缝合组最后一条后应自动清理空缝合组');

    // 直接拖到折叠分组标题行 { kind: 'group', groupId: 'g_extra' }
    const moveRes2 = relocatePromptEntry(
      dragOai,
      newId,
      { kind: 'group', groupId: 'g_extra' },
      { fallbackPreset: dragFallback },
    );
    assert.equal(moveRes2.ok, true);
    assert.equal(readPresetPromptGroups(dragOai, { fallbackPreset: dragFallback }).prompts[newId]?.groupId, 'g_extra');

    // 再拖到未分组条目 tail 之后 -> 自动移出分组并落位到 tail 后
    const moveRes3 = relocatePromptEntry(
      dragOai,
      newId,
      { kind: 'entry', targetId: 'tail', position: 'after' },
      { fallbackPreset: dragFallback },
    );
    assert.equal(moveRes3.ok, true);
    assert.equal(moveRes3.nextGroupId, '');
    assert.equal(readPresetPromptGroups(dragOai, { fallbackPreset: dragFallback }).prompts[newId], undefined);
    assert.deepEqual(
      dragOai.prompt_order[0].order.map(x => x.identifier),
      ['main', 's1', 's2', 'tail', newId],
    );

    // 验证 PresetDock 渲染每张条目卡片的拖拽把手，并在搜索过滤时禁用把手防误拖
    const dockCtx = {
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'c.png', name: '测试角色', data: {} }],
      chat: [],
      chatMetadata: {},
      extensionSettings: { st_mate: {} },
      chatCompletionSettings: dragOai,
      saveSettingsDebounced() {},
      getPresetManager: () => ({
        getPresetList: () => ({ presets: [dragFallback], preset_names: { 拖拽预设: 0 } }),
        getSelectedPresetName: () => '拖拽预设',
      }),
    };
    const dockStore = createSettingsStore({ getContext: () => dockCtx });
    dockStore.hydrate();
    const pDock = createPresetDock({ getContext: () => dockCtx, store: dockStore });
    pDock.open();
    const pDockEl = doc.getElementById('stm-preset-dock');
    const handles = pDockEl.querySelectorAll('.stm-prompt-drag-handle');
    assert.ok(handles.length >= 4, '条目卡片应渲染拖拽排序把手');
    assert.equal(handles.every(h => h.disabled === false), true, '常规列表下拖拽把手可自由拖动');

    // 输入搜索词后把手禁用
    const searchInput = pDockEl
      .querySelectorAll('input')
      .find(node => String(node.placeholder || '').includes('搜索条目'));
    assert.ok(searchInput);
    searchInput.value = '文风';
    searchInput.dispatchEvent({ type: 'input', target: searchInput });
    const filteredHandles = pDockEl.querySelectorAll('.stm-prompt-drag-handle');
    assert.ok(filteredHandles.length > 0);
    assert.equal(filteredHandles.every(h => h.disabled === true), true, '搜索筛选态应禁用拖拽排序把手');
    pDock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.49 features: 预设列表当前选中项置顶首行 + 角色档案专属局部正则/状态栏美化管理', async () => {
  const { partitionPresetsByArchive } = await import('../src/modules/preset-backend.js');
  const { createPresetDock } = await import('../src/modules/preset-dock.js');
  const {
    adoptGlobalRegexScriptsToCharacter,
    importScopedRegexScriptsToCharacter,
    parseImportedRegexScriptsJson,
    readCharacterScopedRegexState,
    setCharacterScopedRegexAllowed,
    summarizeRegexScriptScope,
  } = await import('../src/modules/char-world-backend.js');
  const { createCharWorldDock } = await import('../src/modules/char-world-dock.js');

  // 1) 预设列表当前选中项自动置顶第一行（常用预设与仓库各自置顶）
  const pPart = partitionPresetsByArchive(
    ['A预设', 'B预设', 'C正在用预设', 'D预设', 'E仓库预设'],
    { archivedPresets: ['E仓库预设'] },
    { activePresetName: 'C正在用预设' },
  );
  assert.equal(pPart.commonPresets[0].name, 'C正在用预设', '当前使用中的预设应自动置顶到常用列表第 1 行');
  assert.equal(pPart.commonPresets[0].isActive, true);
  assert.deepEqual(
    pPart.commonPresets.map(x => x.name),
    ['C正在用预设', 'A预设', 'B预设', 'D预设'],
    '其余预设保持原有相对顺序',
  );

  // 2) 解析真实单条气泡正则 JSON（王爱英「泡啊啊啊」）+ 拦截误导入角色卡/预设 JSON
  const bubbleJson = JSON.stringify({
    id: '19591cea-9fab-4b94-9af3-119d150342f1',
    scriptName: '泡啊啊啊',
    findRegex: '/<message>([\\s\\S]*?)<\\/message>/g',
    replaceString: '<label class="msg-glass"><input type="checkbox"><span>$1</span></label>',
    trimStrings: [],
    placement: [2],
    disabled: false,
    markdownOnly: true,
    promptOnly: false,
    runOnEdit: true,
    substituteRegex: 0,
    minDepth: null,
    maxDepth: null,
  });
  const parsedBubbles = parseImportedRegexScriptsJson(bubbleJson);
  assert.equal(parsedBubbles.length, 1);
  assert.equal(parsedBubbles[0].scriptName, '泡啊啊啊');
  assert.deepEqual(summarizeRegexScriptScope(parsedBubbles[0]), {
    modeLabel: '仅显示',
    modeKind: 'display',
    placementLabels: ['AI回复'],
  });
  assert.throws(
    () => parseImportedRegexScriptsJson(JSON.stringify({ spec: 'chara_card_v2', data: {} })),
    /角色卡/,
  );
  assert.throws(
    () => parseImportedRegexScriptsJson(JSON.stringify({ prompts: [], prompt_order: [] })),
    /预设/,
  );

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  try {
    globalThis.document = doc;
    globalThis.window = win;

    // 验证 PresetDock 渲染的预设列表中当前激活预设排在首行且带「使用中」角标
    const presetSelect = doc.createElement('select');
    presetSelect.id = 'settings_preset_openai';
    for (const [idx, name] of ['甲预设', '乙预设', '丙激活预设'].entries()) {
      const opt = doc.createElement('option');
      opt.value = String(idx);
      opt.textContent = name;
      opt.selected = name === '丙激活预设';
      presetSelect.append(opt);
    }
    doc.body.append(presetSelect);

    const pCtx = {
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'aiying.png', name: '王爱英', data: { extensions: {} } }],
      chat: [{ is_user: false, mes: '<message>你好</message>' }],
      chatId: 'chat_1',
      extensionSettings: { st_mate: {} },
      chatCompletionSettings: { prompts: [], prompt_order: [] },
      saveSettingsDebounced() {},
      getPresetManager: () => ({
        getPresetList: () => ({
          presets: [{}, {}, {}],
          preset_names: { 甲预设: 0, 乙预设: 1, 丙激活预设: 2 },
        }),
        getSelectedPresetName: () => '丙激活预设',
      }),
    };
    const pStore = createSettingsStore({ getContext: () => pCtx });
    pStore.hydrate();
    const pDock = createPresetDock({ getContext: () => pCtx, store: pStore });
    pDock.open();
    const pDockEl = doc.getElementById('stm-preset-dock');
    const renderedPresetNames = pDockEl
      .querySelectorAll('.stm-preset-item-name')
      .map(el => el.textContent);
    assert.equal(renderedPresetNames[0], '丙激活预设', '预设面板首行必须置顶显示当前使用中的预设');
    assert.ok(pDockEl.querySelector('.stm-preset-badge.is-active-pin'), '首行置顶项应显示「使用中」角标');
    pDock.destroy();

    // 3) 角色局部正则导入 + 去重 + 自动开启 character_allowed_regex + 刷新当前聊天 + 从全局收编状态栏并关闭全局原条
    let reloadCount = 0;
    let savedSettingsCount = 0;
    const writtenFields = [];
    const nativeScopedToggle = doc.createElement('input');
    nativeScopedToggle.id = 'regex_scoped_toggle';
    nativeScopedToggle.type = 'checkbox';
    nativeScopedToggle.checked = false;
    doc.body.append(nativeScopedToggle);

    const cwCtx = {
      characterId: 0,
      groupId: null,
      chatId: 'aiying_chat_1',
      characters: [
        {
          avatar: 'aiying.png',
          name: '王爱英',
          first_mes: '<message>今天也在认真写代码吗？</message>',
          description: '角色设定',
          data: {
            name: '王爱英',
            first_mes: '<message>今天也在认真写代码吗？</message>',
            description: '角色设定',
            alternate_greetings: [],
            extensions: { regex_scripts: [] },
          },
        },
      ],
      chat: [{ is_user: false, mes: '<message>今天也在认真写代码吗？</message>' }],
      extensionSettings: {
        st_mate: { shellEnabled: true, modules: { charWorld: true } },
        character_allowed_regex: [],
        regex: [
          {
            id: 'glob-status-1',
            scriptName: '赛博霓虹状态栏',
            findRegex: '/<status>([\\s\\S]*?)<\\/status>/g',
            replaceString: '<div class="cyber-status">$1</div>',
            placement: [2],
            disabled: false,
            markdownOnly: true,
            promptOnly: false,
            runOnEdit: true,
          },
        ],
      },
      saveSettingsDebounced() {
        savedSettingsCount += 1;
      },
      async writeExtensionField(chid, key, val) {
        writtenFields.push({ chid, key, len: Array.isArray(val) ? val.length : 0 });
        cwCtx.characters[chid].data.extensions[key] = val;
      },
      async reloadCurrentChat() {
        reloadCount += 1;
      },
    };

    // 导入「泡啊啊啊」气泡 JSON
    const imp1 = await importScopedRegexScriptsToCharacter(bubbleJson, {
      getContext: () => cwCtx,
      doc,
      autoAllow: true,
      reloadChat: true,
    });
    assert.equal(imp1.ok, true);
    assert.equal(imp1.added.length, 1);
    assert.equal(imp1.autoEnabled, true, '导入局部正则后应自动为该角色开启允许局部正则');
    assert.equal(imp1.reloaded, true, '导入后应触发当前对话重渲染预览');
    assert.equal(cwCtx.extensionSettings.character_allowed_regex.includes('aiying.png'), true);
    assert.equal(nativeScopedToggle.checked, true, '同步勾选原生 #regex_scoped_toggle');
    assert.equal(writtenFields.length, 1);

    // 重复导入同一条气泡应安全跳过不重复堆叠
    const impDup = await importScopedRegexScriptsToCharacter(bubbleJson, {
      getContext: () => cwCtx,
      doc,
    });
    assert.equal(impDup.added.length, 0);
    assert.equal(impDup.skippedCount, 1);

    // 从全局正则收编「赛博霓虹状态栏」到王爱英本卡，并顺手关闭全局原条防串台
    const adoptRes = await adoptGlobalRegexScriptsToCharacter(['glob-status-1'], {
      getContext: () => cwCtx,
      disableInGlobal: true,
      doc,
    });
    assert.equal(adoptRes.ok, true);
    assert.equal(adoptRes.added.length, 1);
    assert.notEqual(adoptRes.added[0].id, 'glob-status-1', '复制进本卡的局部正则应生成独立 ID 与全局解耦');
    assert.equal(adoptRes.disabledGlobalCount, 1);
    assert.equal(cwCtx.extensionSettings.regex[0].disabled, true, '应顺手停用全局原条防止串台到其他角色卡');
    assert.equal(reloadCount >= 2, true);
    assert.equal(savedSettingsCount >= 2, true);

    const scopedState = readCharacterScopedRegexState(cwCtx);
    assert.equal(scopedState.totalCount, 2);
    assert.equal(scopedState.enabledCount, 2);
    assert.equal(scopedState.allowed, true);

    // 关闭总开关并验证同步
    const offRes = await setCharacterScopedRegexAllowed(false, { getContext: () => cwCtx, doc });
    assert.equal(offRes.allowed, false);
    assert.equal(cwCtx.extensionSettings.character_allowed_regex.includes('aiying.png'), false);
    assert.equal(nativeScopedToggle.checked, false);

    // 再打开总开关，验证 CharWorldDock 角色档案面板渲染「局部正则与美化」折叠区与条目卡片
    await setCharacterScopedRegexAllowed(true, { getContext: () => cwCtx, doc });
    const cwStore = createSettingsStore({ getContext: () => cwCtx });
    cwStore.hydrate();
    const cwDock = createCharWorldDock({ getContext: () => cwCtx, store: cwStore });
    cwDock.open('char');
    const cwEl = doc.getElementById('stm-char-world-dock');
    const foldBtn = cwEl.querySelector('.stm-cw-regex-fold-head');
    assert.ok(foldBtn, '角色档案页应呈现「局部正则与美化」折叠入口');
    assert.equal(
      foldBtn.querySelector('.stm-cw-char-count')?.textContent,
      '已启 2/2',
      '折叠头应准确显示局部正则启用统计',
    );
    foldBtn.click();
    const cards = cwEl.querySelectorAll('.stm-cw-regex-card');
    assert.equal(cards.length, 2, '展开后应列出全部 2 条本卡局部正则');
    assert.equal(cards[0].querySelector('.stm-cw-regex-name')?.textContent, '泡啊啊啊');
    assert.equal(cards[0].querySelector('.stm-cw-regex-badge.is-display')?.textContent, '仅显示');
    assert.equal(cards[1].querySelector('.stm-cw-regex-name')?.textContent, '赛博霓虹状态栏');

    // 点击「编辑」展开内联编辑器
    cards[0].querySelector('.stm-cw-regex-edit-btn').click();
    assert.ok(cwEl.querySelector('.stm-cw-regex-editor'), '点击编辑应就地展开内联正则编辑器');
    assert.equal(cwEl.querySelector('.stm-cw-regex-ed-name').value, '泡啊啊啊');

    // 点击「从全局绑定」展开全局正则多选器
    cwEl.querySelector('.stm-cw-regex-adopt-toggle').click();
    assert.ok(cwEl.querySelector('.stm-cw-regex-picker'), '点击从全局绑定应展开全局正则多选器');

    // 验证全局 .stm-switch 样式修复（杜绝 span 塌成竖线导致圆点压字）
    const { readFileSync } = await import('node:fs');
    const stCss = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.ok(/\.stm-switch\s*\{[^}]*display:\s*inline-flex/.test(stCss), '.stm-switch 必须声明 display: inline-flex');
    assert.ok(/\.stm-switch-track\s*\{[^}]*display:\s*inline-block\s*!important/.test(stCss), '.stm-switch-track 必须声明 display: inline-block !important');

    // 验证内置《观月札记》默认关闭酒馆原生「角色卡热切换」圆圈栏，不与书架和角色列表打架
    const moonRaw = JSON.parse(readFileSync(new URL('../assets/themes/观月札记V1.1.3.json', import.meta.url), 'utf8'));
    assert.equal(moonRaw.hotswap_enabled, false, '内置《观月札记》资源应默认关闭 hotswap_enabled');
    const { buildMoonNoteThemeVariant } = await import('../src/core/companion-kit.js');
    assert.equal(
      buildMoonNoteThemeVariant({ ...moonRaw, hotswap_enabled: true }, 'auto').hotswap_enabled,
      false,
      'buildMoonNoteThemeVariant 生成的三套变体均应强制关闭 hotswap_enabled',
    );

    cwDock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('底栏输入框「有替笔时打字自动满宽展开」（方案 A）：无替笔保持原单行、有替笔聚焦/有草稿展开满宽、失焦缓冲防点偏、发完收起且避让悬浮发送键主题', async () => {
  const { createComposerExpand, hasFloatingSendButtons, hasGhostpenTrigger } = await import('../src/shell/composer-expand.js');
  const { doc } = createMiniDomHarness();
  const sendForm = doc.createElement('div');
  sendForm.id = 'send_form';
  const nonQR = doc.createElement('div');
  nonQR.id = 'nonQRFormItems';
  const leftSend = doc.createElement('div');
  leftSend.id = 'leftSendForm';
  const textarea = doc.createElement('textarea');
  textarea.id = 'send_textarea';
  textarea.value = '';
  const rightSend = doc.createElement('div');
  rightSend.id = 'rightSendForm';
  const sendBut = doc.createElement('div');
  sendBut.id = 'send_but';
  rightSend.append(sendBut);
  nonQR.append(leftSend, textarea, rightSend);
  sendForm.append(nonQR);
  doc.body.append(sendForm);

  let sendButPos = 'static';
  const scheduled = [];
  const fakeRoot = {
    document: doc,
    getComputedStyle: el => ({ position: el === sendBut ? sendButPos : 'static' }),
    setTimeout: fn => {
      const id = scheduled.length + 1;
      scheduled.push({ id, fn, cleared: false });
      return id;
    },
    clearTimeout: id => {
      const item = scheduled.find(t => t.id === id);
      if (item) item.cleared = true;
    },
  };

  const ctx = {
    characterId: 0,
    characters: [{ avatar: 'char.png', name: '宋仲庭' }],
    extensionSettings: {},
    saveSettingsDebounced() {},
  };
  const store = createSettingsStore({ getContext: () => ctx });
  store.hydrate();

  let expandChanges = 0;
  const ctrl = createComposerExpand({
    root: fakeRoot,
    getContext: () => ctx,
    store,
    onExpandChange: () => {
      expandChanges += 1;
    },
  });

  // 0. 未安装替笔时：即便聚焦或打字也完全保持原版经典单行排法
  ctrl.refresh();
  assert.equal(hasGhostpenTrigger(doc, fakeRoot), false);
  doc.activeElement = textarea;
  textarea.value = '没有替笔时保持单行';
  textarea.dispatchEvent({ type: 'focus' });
  textarea.dispatchEvent({ type: 'input' });
  assert.equal(nonQR.classList.contains('stm-composer-expanded'), false, '无替笔时不得切换双排，保持经典单行');
  textarea.value = '';
  doc.activeElement = doc.body;

  // 挂载替笔按钮 #yt-gp-trigger
  const gpBtn = doc.createElement('button');
  gpBtn.id = 'yt-gp-trigger';
  rightSend.prepend(gpBtn);
  assert.equal(hasGhostpenTrigger(doc, fakeRoot), true);

  // 1. 有替笔但平时空框未聚焦：不展开，保持纤薄单行
  ctrl.refresh();
  assert.equal(doc.body.classList.contains('stm-composer-auto-expand'), true);
  assert.equal(nonQR.classList.contains('stm-composer-expanded'), false);
  assert.equal(hasFloatingSendButtons(doc, fakeRoot), false);

  // 2. 点击输入框聚焦：立刻展开为上文下键
  doc.activeElement = textarea;
  textarea.dispatchEvent({ type: 'focus' });
  assert.equal(nonQR.classList.contains('stm-composer-expanded'), true);
  assert.equal(expandChanges, 1);

  // 3. 空框失焦（例如点替笔/发图）：缓冲期内保持展开不偏移按钮，缓冲结束后自动收回单行
  doc.activeElement = doc.body;
  textarea.dispatchEvent({ type: 'blur' });
  assert.equal(nonQR.classList.contains('stm-composer-expanded'), true, 'blur 瞬间应保持展开防点偏');
  const pendingTimer = scheduled.find(t => !t.cleared);
  assert.ok(pendingTimer, '应登记失焦收起缓冲定时器');
  pendingTimer.fn();
  assert.equal(nonQR.classList.contains('stm-composer-expanded'), false, '缓冲结束且仍为空框时应自动收起');

  // 4. 替笔程序写入草稿（手机端不强制 focus）：立即展开且失焦也保持满宽
  textarea.value = '药味儿闻着挺提神的，没别的意思。淮安，明早真的能走吗？';
  textarea.dispatchEvent({ type: 'input' });
  assert.equal(nonQR.classList.contains('stm-composer-expanded'), true, '有草稿时即使未聚焦也应保持满宽展开');

  // 5. 发送后输入框被清空且未聚焦：立即收起回纤薄单行
  textarea.value = '';
  textarea.dispatchEvent({ type: 'input' });
  assert.equal(nonQR.classList.contains('stm-composer-expanded'), false, '发送清空后应立刻收回单行');

  // 6. 第三方悬浮绝对定位发送键主题：自动检测避让不强行展开
  sendButPos = 'absolute';
  assert.equal(hasFloatingSendButtons(doc, fakeRoot), true);
  textarea.value = '这是一段草稿';
  textarea.dispatchEvent({ type: 'input' });
  assert.equal(nonQR.classList.contains('stm-composer-expanded'), false, '遇到绝对定位发送键主题应自动避让');

  // 7. 恢复普通主题后关闭设置开关：应彻底撤回状态与 body 类
  sendButPos = 'static';
  ctrl.refresh();
  assert.equal(nonQR.classList.contains('stm-composer-expanded'), true);
  store.update({ composerAutoExpand: false });
  ctrl.refresh();
  assert.equal(doc.body.classList.contains('stm-composer-auto-expand'), false);
  assert.equal(nonQR.classList.contains('stm-composer-expanded'), false);

  ctrl.destroy();
});

test('v0.9.53 嘎嘎资源分组 (SillyTavern-SmartGroups) 预设/世界书/美化全量适配 + versions.json 同步与滞后文案保护', async () => {
  const {
    readSmartGroupsPresetState,
    readSmartGroupsThemeGroups,
    readTtPresetGroupsState,
    syncTtPresetGroupsOnRenameOrDelete,
  } = await import('../src/modules/preset-backend.js');
  const {
    readExternalWorldbookLibraryGroups,
    readSmartGroupsWorldbookGroups,
  } = await import('../src/modules/char-world-backend.js');
  const { parseReleaseCatalog, createVersionManager } = await import('../src/core/version-manager.js');

  let savedCount = 0;
  const ctx = {
    extensionSettings: {
      smart_resource_groups: {
        schemaVersion: 2,
        enabled: true,
        enhancePresets: true,
        enhanceThemes: true,
        enhanceWorldInfo: true,
        resources: {
          'preset:openai': {
            groups: [
              { id: 'g-gu', name: '古风系列', auto: false },
              { id: 'g-mod', name: '现代日常', auto: true },
            ],
            assignments: {
              '书砚预设 v2': 'g-gu',
              '白鹿古风': 'g-gu',
              '都市漫游': 'g-mod',
            },
            manualAssignments: {
              '书砚预设 v2': true,
            },
          },
          'world-info': {
            groups: [
              { id: 'w-main', name: '主线世界观', auto: false },
            ],
            assignments: {
              '大雍风物志': 'w-main',
              '长街旧事': 'w-main',
            },
          },
          themes: {
            groups: [
              { id: 't-ink', name: '文学纸感', auto: false },
            ],
            assignments: {
              '观月札记 · 静夜 (WWW)': 't-ink',
            },
          },
        },
      },
    },
    saveSettingsDebounced() {
      savedCount += 1;
    },
  };

  // 1. 预设分组读取（包含未分类项、supportsFavorites: false）
  const presetNames = ['书砚预设 v2', '白鹿古风', '都市漫游', '随手散装预设'];
  const srgPreset = readSmartGroupsPresetState(ctx, presetNames);
  assert.equal(srgPreset.available, true);
  assert.equal(srgPreset.source, 'smartGroups');
  assert.equal(srgPreset.sourceLabel, '嘎嘎资源分组');
  assert.equal(srgPreset.supportsFavorites, false);
  assert.equal(srgPreset.groups.length, 2);
  assert.deepEqual(srgPreset.groups[0].members, ['书砚预设 v2', '白鹿古风']);
  assert.deepEqual(srgPreset.groups[1].members, ['都市漫游']);
  assert.deepEqual(srgPreset.uncategorized, ['随手散装预设']);

  // 统一入口在未装 TT-Preset-Groups 时自动接管嘎嘎资源分组
  const unifiedPreset = readTtPresetGroupsState(ctx, presetNames);
  assert.equal(unifiedPreset.available, true);
  assert.equal(unifiedPreset.source, 'smartGroups');
  assert.equal(unifiedPreset.groups.length, 2);

  // 重命名 & 删除同步回写嘎嘎资源分组
  const renamed = syncTtPresetGroupsOnRenameOrDelete(ctx, '书砚预设 v2', '书砚预设 v3');
  assert.equal(renamed, true);
  assert.equal(ctx.extensionSettings.smart_resource_groups.resources['preset:openai'].assignments['书砚预设 v3'], 'g-gu');
  assert.equal(ctx.extensionSettings.smart_resource_groups.resources['preset:openai'].manualAssignments['书砚预设 v3'], true);
  assert.equal('书砚预设 v2' in ctx.extensionSettings.smart_resource_groups.resources['preset:openai'].assignments, false);
  assert.ok(savedCount >= 1);

  const deleted = syncTtPresetGroupsOnRenameOrDelete(ctx, '白鹿古风', '');
  assert.equal(deleted, true);
  assert.equal('白鹿古风' in ctx.extensionSettings.smart_resource_groups.resources['preset:openai'].assignments, false);

  // 2. 世界书分组读取
  const worldNames = ['大雍风物志', '长街旧事', '临时测试书'];
  const srgWorld = readSmartGroupsWorldbookGroups({ getContext: () => ctx, worldNames });
  assert.equal(srgWorld.available, true);
  assert.equal(srgWorld.source, 'smartGroups');
  assert.equal(srgWorld.sourceLabel, '嘎嘎资源分组');
  assert.equal(srgWorld.groups.length, 2);
  assert.deepEqual(srgWorld.groups[0].books, ['大雍风物志', '长街旧事']);
  assert.deepEqual(srgWorld.groups[1].books, ['临时测试书']);

  const extWorld = readExternalWorldbookLibraryGroups({ getContext: () => ctx, worldNames });
  assert.equal(extWorld.available, true);
  assert.equal(extWorld.source, 'smartGroups');

  // 3. 美化主题分组读取
  const themeGroups = readSmartGroupsThemeGroups(ctx, ['观月札记 · 静夜 (WWW)', '默认深色']);
  assert.equal(themeGroups.available, true);
  assert.equal(themeGroups.groups.length, 1);
  assert.equal(themeGroups.groups[0].name, '文学纸感');
  assert.deepEqual(themeGroups.groups[0].members, ['观月札记 · 静夜 (WWW)']);
  assert.deepEqual(themeGroups.uncategorized, ['默认深色']);

  // 4. versions.json 与 manifest.json 保持一致，且在远端清单滞后时正确标记 catalogBehindRemote 防止显示旧版本号
  const { readFileSync } = await import('node:fs');
  const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  const catalogRaw = JSON.parse(readFileSync(new URL('../versions.json', import.meta.url), 'utf8'));
  const parsedCatalog = parseReleaseCatalog(catalogRaw);
  assert.equal(parsedCatalog.latest, manifest.version, 'versions.json latest 必须与 manifest.json 版本一致');

  const vm = createVersionManager({
    getContext: () => ({ getRequestHeaders: () => ({}) }),
    store: { get: () => ({}) },
    moduleURL: 'http://127.0.0.1:8000/scripts/extensions/third-party/st-mate/src/core/version-manager.js',
    apiRoot: 'http://127.0.0.1:8000/',
    currentVersion: '0.9.50',
    fetcher: async url => {
      const href = String(url);
      if (href.includes('/api/extensions/discover')) {
        return { ok: true, status: 200, text: async () => JSON.stringify([{ name: 'third-party/st-mate', type: 'local' }]) };
      }
      if (href.includes('/api/extensions/version')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            remoteUrl: 'https://github.com/ayan-atelier/st-mate',
            currentBranchName: 'main',
            currentCommitHash: 'abc123',
            isUpToDate: false,
          }),
        };
      }
      if (href.includes('/api/extensions/branches')) {
        return { ok: true, status: 200, text: async () => JSON.stringify([]) };
      }
      if (href.includes('versions.json')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            schema: 1,
            extension: 'st-mate',
            latest: '0.9.45',
            releases: [
              { version: '0.9.45', branch: 'release-0.9.45', settings_schema: 1, minimum_client_version: '1.12.0', notes: 'old' },
            ],
          }),
        };
      }
      if (href.endsWith('/version')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ pkgVersion: '1.19.0' }) };
      }
      return { ok: false, status: 404, text: async () => '' };
    },
  });
  const checkRes = await vm.check();
  assert.equal(Boolean(checkRes.latest), true, '远端主线领先时仍允许更新');
  assert.equal(checkRes.catalogBehindRemote, true, '远端清单版本落后于当前版本时必须标记 catalogBehindRemote');
  assert.equal(checkRes.latest.catalogBehindRemote, true);
});

test('v0.9.54: Horae 等第三方顶栏抽屉透传适配、原生与设置原版背景入口与世界书点开防滚顶', async () => {
  const { doc, win } = createMiniDomHarness();
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevMO = globalThis.MutationObserver;
  const prevRAF = globalThis.requestAnimationFrame;
  const prevFetch = globalThis.fetch;

  const observerRecords = [];
  class FakeMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.targets = [];
      observerRecords.push(this);
    }
    observe(target, opts) {
      this.targets.push({ target, opts });
    }
    disconnect() {
      this.targets = [];
    }
    trigger() {
      this.cb([], this);
    }
  }

  const rafQueue = [];
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.MutationObserver = FakeMutationObserver;
  globalThis.requestAnimationFrame = fn => {
    rafQueue.push(fn);
    return rafQueue.length;
  };

  try {
    const holder = doc.createElement('div');
    holder.id = 'top-settings-holder';
    doc.body.appendChild(holder);

    const makeDrawer = (id, titleText = '') => {
      const drawer = doc.createElement('div');
      drawer.id = id;
      drawer.className = 'drawer';
      const toggle = doc.createElement('div');
      toggle.className = 'drawer-toggle';
      const icon = doc.createElement('div');
      icon.className = 'drawer-icon closedIcon';
      if (titleText) icon.setAttribute('title', titleText);
      toggle.appendChild(icon);
      const content = doc.createElement('div');
      content.className = 'drawer-content closedDrawer';
      toggle.addEventListener('click', () => {
        const isOpen = content.classList.contains('openDrawer');
        content.classList.toggle('openDrawer', !isOpen);
        content.classList.toggle('closedDrawer', isOpen);
      });
      drawer.append(toggle, content);
      holder.appendChild(drawer);
      return { drawer, toggle, icon, content };
    };

    // 内置抽屉（含 backgrounds-button）
    makeDrawer('user-settings-button', 'User Settings');
    makeDrawer('extensions-settings-button', 'Extensions');
    const bgDrawer = makeDrawer('backgrounds-button', 'Backgrounds');
    makeDrawer('advanced-formatting-button', 'Advanced Formatting');
    makeDrawer('persona-management-button', 'Persona');
    makeDrawer('rightNavHolder', 'Characters');
    makeDrawer('WI-SP-button', 'World Info');

    const ctx = {
      extensionSettings: {
        st_mate: { shellEnabled: true, topbarMode: 'rp' },
      },
      mainApi: 'openai',
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'alice.png', name: '林栖', description: '角色设定' }],
      chat: [{ name: '林栖', is_user: false, mes: '你好' }],
      saveSettingsDebounced() {},
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({ shellEnabled: true, topbarMode: 'rp' }, { silent: true });
    const moduleBridge = createModuleBridge({ root: win, getContext: () => ctx, store });

    // 1. 初始无第三方顶栏抽屉
    assert.deepEqual(discoverExternalTopbarDrawers(doc), []);
    assert.ok(
      RP_TOPBAR_ICON_ITEMS.some(item => item.id === 'backgrounds' && item.defaultVisible === false),
      'RP_TOPBAR_ICON_ITEMS 包含默认收起、可自选常驻的「原版背景」图标',
    );

    const topbar = createTopbar({
      getContext: () => ctx,
      store,
      moduleBridge,
    });
    topbar.refresh();

    const topbarEl = doc.getElementById('stm-topbar');
    const extWrap = topbarEl.querySelector('.stm-topbar-ext-drawers');
    assert.ok(extWrap && extWrap.hidden === true, '无第三方顶栏抽屉时外挂区隐藏零占位');

    // 2. 模拟 Horae 时光记忆晚加载动态插入 `#horae_drawer` + 另一个第三方顶栏插件
    const horae = makeDrawer('horae_drawer', 'Horae 时光记忆');
    const customExt = makeDrawer('my_custom_topbar_drawer', '自定义顶栏插件');
    for (const obs of observerRecords) {
      if (obs.targets.some(t => t.target === holder && t.opts?.childList)) {
        obs.trigger();
      }
    }

    const discovered = discoverExternalTopbarDrawers(doc);
    assert.equal(discovered.length, 2, '自动发现 Horae 与其他第三方标准顶栏抽屉');
    assert.equal(discovered[0].id, 'horae_drawer');
    assert.equal(discovered[0].label, 'Horae 时光记忆');
    assert.equal(discovered[0].icon, 'memory');
    assert.equal(discovered[1].id, 'my_custom_topbar_drawer');
    assert.equal(discovered[1].label, '自定义顶栏插件');
    assert.equal(discovered[1].icon, 'layers');

    assert.equal(extWrap.hidden, false, '晚加载注入 Horae 后自动在伴侣顶栏右侧显现入口');
    const extBtns = extWrap.findAll(n => n.classList.contains('stm-topbar-ext-drawer-btn'));
    assert.equal(extBtns.length, 2);
    assert.equal(extBtns[0].dataset.drawerId, 'horae_drawer');

    // 点击伴侣顶栏的 Horae 图标可开合原生抽屉并同步高亮
    extBtns[0].click();
    assert.equal(horae.content.classList.contains('openDrawer'), true, '点按伴侣顶栏 Horae 图标打开抽屉');
    for (const obs of observerRecords) {
      if (obs.targets.some(t => t.target === horae.content)) obs.trigger();
    }
    assert.equal(extBtns[0].classList.contains('is-active'), true, 'Horae 抽屉展开时顶栏图标同步高亮');

    extBtns[0].click();
    assert.equal(horae.content.classList.contains('openDrawer'), false, '再次点按可顺滑收起 Horae 抽屉');

    // 尊重 Horae 自身「隐藏顶部图标」开关（style.display = 'none'）
    horae.drawer.style.display = 'none';
    for (const obs of observerRecords) {
      if (obs.targets.some(t => t.target === horae.drawer)) obs.trigger();
    }
    assert.equal(
      extWrap.findAll(n => n.classList.contains('stm-topbar-ext-drawer-btn')).length,
      1,
      'Horae 自身关闭顶栏图标后伴侣顶栏同步隐藏它',
    );
    horae.drawer.style.display = '';
    for (const obs of observerRecords) {
      if (obs.targets.some(t => t.target === horae.drawer)) obs.trigger();
    }
    assert.equal(extWrap.findAll(n => n.classList.contains('stm-topbar-ext-drawer-btn')).length, 2);

    // 3. 验证「原生与设置」包含「背景图与原版背景库」以及自动发现的 Horae 入口
    const settingsDialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge,
    });
    settingsDialog.open('native');
    const dlg = doc.getElementById('stm-settings-dialog');
    const shortcuts = dlg.findAll(n => n.classList.contains('stm-shortcut-item'));
    const shortcutTitles = shortcuts.map(n => n.querySelector('.stm-switch-title')?.textContent);
    assert.equal(shortcutTitles[0], '用户设置与导入美化主题');
    assert.equal(shortcutTitles[1], '扩展程序、正则、酒馆助手');
    assert.ok(shortcutTitles.includes('背景图与原版背景库'), '原生与设置新增「背景图与原版背景库」直达入口');
    assert.ok(shortcutTitles.includes('Horae 时光记忆'), '原生与设置同步透传已检测到的 Horae 抽屉入口');

    const bgShortcut = shortcuts.find(
      n => n.querySelector('.stm-switch-title')?.textContent === '背景图与原版背景库',
    );
    bgShortcut.querySelector('.stm-shortcut-bar').click();
    assert.equal(bgDrawer.content.classList.contains('openDrawer'), true, '点击「背景图与原版背景库」直接打开原生背景抽屉');
    bgDrawer.toggle.click();

    // 4. 开启「伴侣顶栏右侧图标设置」的「原版背景」常驻图标
    store.update({ rpTopbarRightIcons: ['api', 'persona', 'reader', 'backgrounds'] }, { silent: true });
    topbar.refresh();
    const bgTopBtn = topbarEl.querySelector('.stm-topbar-bg-btn');
    assert.ok(bgTopBtn && bgTopBtn.hidden === false, '勾选后伴侣顶栏直接出现「原版背景」快捷图标');
    bgTopBtn.click();
    assert.equal(bgDrawer.content.classList.contains('openDrawer'), true);
    for (const obs of observerRecords) {
      if (obs.targets.some(t => t.target === bgDrawer.content)) obs.trigger();
    }
    assert.equal(bgTopBtn.classList.contains('is-active'), true);
    assert.equal(
      topbarEl.querySelector('.stm-topbar-settings-btn').classList.contains('is-active'),
      false,
      '原版背景已上顶栏时不再让设置图标代亮',
    );
    bgTopBtn.click();
    topbar.destroy();
    customExt.drawer.remove();

    // 5. 世界书条目点开防滚顶：模拟 TT 手机端 WebView 替换子节点时强制把 scrollTop 归零，验证锚定与恢复生效
    const mockBookData = {
      entries: {
        0: { uid: 0, comment: '序章总纲', content: '设定零', constant: true, disable: false, position: 0, order: 100 },
        1: { uid: 1, comment: '城邦风物', content: '设定一', constant: true, disable: false, position: 0, order: 99 },
        2: { uid: 2, comment: '隐藏线索', content: '设定二', constant: false, key: ['线索'], disable: false, position: 0, order: 98 },
      },
    };
    globalThis.fetch = async url => {
      const u = String(url || '');
      if (u.includes('/api/worldinfo/get')) {
        return {
          ok: true,
          status: 200,
          json: async () => structuredClone(mockBookData),
          text: async () => JSON.stringify(mockBookData),
        };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }), text: async () => '{"ok":true}' };
    };
    ctx.getRequestHeaders = () => ({ 'Content-Type': 'application/json' });
    ctx.worldInfo = { world_names: ['长卷世界书'] };
    ctx.extensionSettings.world_info = { world_names: ['长卷世界书'] };
    ctx.characters[0].data = { name: '林栖', extensions: { world: '长卷世界书' } };
    ctx.chatMetadata = { world_info: '长卷世界书' };

    const charWorldDock = createCharWorldDock({ getContext: () => ctx, store });
    charWorldDock.open('world');
    await new Promise(resolve => setTimeout(resolve, 20));

    const cwRoot = doc.getElementById('stm-char-world-dock');
    const cwBody = cwRoot.querySelector('.stm-cw-dock-body');
    const entriesList = cwRoot.querySelector('.stm-wi-entries-list');
    assert.ok(cwBody && entriesList);

    // 拦截 replaceChildren 模拟 Android WebView 在节点替换瞬间把 scrollTop 强制重置为 0
    const origReplace = entriesList.replaceChildren.bind(entriesList);
    entriesList.replaceChildren = (...nodes) => {
      origReplace(...nodes);
      cwBody.scrollTop = 0;
    };

    cwBody.scrollTop = 640;
    const cardsBefore = entriesList.findAll(n => n.classList.contains('stm-wi-entry-card'));
    assert.equal(cardsBefore.length, 3);
    // 模拟展开第 3 条（uid = 2）
    cardsBefore[2].querySelector('.stm-wi-entry-main').click();
    assert.equal(cwBody.scrollTop, 640, '点开世界书条目后同步立即恢复原 scrollTop，绝不滚回顶部 0');

    // 模拟 Android WebView 在下一帧前再次意外归零，验证 rAF 锚定纠偏能拉回
    cwBody.scrollTop = 0;
    while (rafQueue.length > 0) {
      const fn = rafQueue.shift();
      fn();
    }
    assert.equal(cwBody.scrollTop, 640, 'rAF 纠偏兜底再次防止 TT / Android WebView 异步滚回顶部');
    assert.ok(
      entriesList.findAll(n => n.classList.contains('stm-wi-entry-card'))[2].classList.contains('is-expanded'),
      '被点击条目正常展开内联编辑区',
    );

    // 模拟真实几何视口偏移：收起上方展开条目导致下方条目 Y 坐标变动时，自动锚定被点击条目不飞出屏幕
    let simulatedCollapsedShift = 0;
    cwBody.getBoundingClientRect = () => ({ top: 100, height: 600 });
    const attachMockRects = () => {
      const liveCards = entriesList.findAll(n => n.classList.contains('stm-wi-entry-card'));
      liveCards.forEach((c, idx) => {
        c.getBoundingClientRect = () => ({
          top: 100 + idx * 140 - cwBody.scrollTop + (idx === 1 ? simulatedCollapsedShift : 0),
          height: 120,
        });
      });
    };
    const origReplace2 = entriesList.replaceChildren;
    entriesList.replaceChildren = (...nodes) => {
      origReplace2(...nodes);
      simulatedCollapsedShift = -80;
      attachMockRects();
    };
    cwBody.scrollTop = 400;
    attachMockRects();
    const cardsNow = entriesList.findAll(n => n.classList.contains('stm-wi-entry-card'));
    cardsNow[1].querySelector('.stm-wi-expand-btn').click();
    assert.equal(cwBody.scrollTop, 320, '上方高度变化时按被点条目视口位置精准锚定 scrollTop');

    charWorldDock.destroy();
    resetCachedHostWorldInfoModule();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.MutationObserver = prevMO;
    globalThis.requestAnimationFrame = prevRAF;
    globalThis.fetch = prevFetch;
  }
});

test('v0.9.55: 预设伴侣助手实盘落盘防假生效、精准合并撤回护手动改动、防连点锁与跨刷新持久化撤回栈', async () => {
  const {
    PRESET_ASSISTANT_UNDO_STORAGE_KEY,
    createPresetAssistantPanel,
  } = await import('../src/modules/preset-assistant.js');

  const { doc, win } = createMiniDomHarness();
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const presetSel = doc.getElementById('settings_preset_openai');
    if (presetSel?.options?.[0]) {
      presetSel.options[0].textContent = '测试主力预设';
    }
    const diskPresets = {
      测试主力预设: {
        temperature: 1.0,
        openai_max_context: 32768,
        openai_max_tokens: 4096,
        prompts: [
          { identifier: 'main', name: 'Main Prompt', role: 'system', system_prompt: true, marker: false, content: '原始Main' },
          { identifier: 'custom_keep', name: '自留文风', role: 'system', system_prompt: false, marker: false, content: '原始文风' },
        ],
        prompt_order: [
          {
            character_id: 100001,
            order: [
              { identifier: 'main', enabled: true },
              { identifier: 'custom_keep', enabled: true },
            ],
          },
        ],
      },
    };

    const mockOai = {
      preset_settings_openai: '测试主力预设',
      chat_completion_source: 'custom',
      custom_url: 'https://example.test/v1',
      custom_model: 'gpt-4o',
      temp_openai: 1.0,
      openai_max_context: 32768,
      openai_max_tokens: 4096,
      prompts: structuredClone(diskPresets.测试主力预设.prompts),
      prompt_order: structuredClone(diskPresets.测试主力预设.prompt_order),
    };

    let failSaveOnce = false;
    let saveDelayMs = 0;
    let saveCallCount = 0;

    const mockFetch = async (url, init = {}) => {
      const href = String(url || '');
      if (href.includes('/api/presets/save')) {
        saveCallCount += 1;
        if (saveDelayMs > 0) {
          await new Promise(r => setTimeout(r, saveDelayMs));
        }
        if (failSaveOnce) {
          failSaveOnce = false;
          return { ok: false, status: 500, json: async () => ({ error: 'disk full' }) };
        }
        const body = JSON.parse(init.body || '{}');
        diskPresets[body.name] = structuredClone(body.preset);
        return { ok: true, status: 200, json: async () => ({ name: body.name }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    };
    globalThis.fetch = mockFetch;

    const pm = {
      apiId: 'openai',
      getSelectedPresetName: () => mockOai.preset_settings_openai,
      getPresetSettings: name => diskPresets[name] || null,
      findPreset: name => (diskPresets[name] ? '0' : undefined),
      selectPreset: async () => {},
    };

    const ctx = {
      chatCompletionSettings: mockOai,
      getPresetManager: () => pm,
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          api: {
            activeStationId: 'st1',
            stations: [
              { id: 'st1', name: '测试站', source: 'custom', endpoint: 'https://example.test/v1', model: 'gpt-4o', secretKey: 'api_key_custom' },
            ],
          },
        },
      },
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const autoSaver = createPresetAutoSaver({
      debounceMs: 300,
      captureSnapshot: () => captureCurrentPresetSnapshot({ getContext: () => ctx, doc }),
      persistSnapshot: async (targetName, payload) =>
        saveHostPreset(targetName, payload, {
          getContext: () => ctx,
          fetchImpl: mockFetch,
          updateDropdown: false,
          selectSaved: false,
          doc,
        }),
    });

    // 1. 落盘失败时绝不假生效：自动回滚内存并弹出快照
    const stack1 = createPresetUndoStack();
    const failPlan = validateAndPreviewPresetOperations(
      [{ type: 'update_entry', identifier: 'main', content: '不应假生效的Main' }],
      mockOai,
    );
    failSaveOnce = true;
    const failRes = await applySelectedPresetOperations({
      previewItems: failPlan.items,
      undoStack: stack1,
      getContext: () => ctx,
      autoSaver,
      fetchImpl: mockFetch,
      doc,
    });
    assert.equal(failRes.ok, false, '后端写盘失败时必须明确返回失败而非假成功');
    assert.equal(failRes.reason, 'persist_failed');
    assert.equal(stack1.size(), 0, '失败回滚后不残留空撤回步数');
    assert.equal(
      readOrderedPromptEntries(mockOai).entries[0].content,
      '原始Main',
      '落盘失败自动回滚内存，保持内存与磁盘一致',
    );

    // 2. 正常应用时自动 flush 写盘完成（不等 300ms 防抖），磁盘立即可见最新内容
    const okPlan1 = validateAndPreviewPresetOperations(
      [
        { type: 'update_entry', identifier: 'main', content: '助手第1步Main' },
        { type: 'add_entry', name: '助手新增防抢话', content: '禁止替user发言', enabled: true },
      ],
      mockOai,
    );
    const okRes1 = await applySelectedPresetOperations({
      previewItems: okPlan1.items,
      undoStack: stack1,
      getContext: () => ctx,
      autoSaver,
      fetchImpl: mockFetch,
      doc,
    });
    assert.equal(okRes1.ok, true);
    assert.equal(
      diskPresets.测试主力预设.prompts.find(p => p.identifier === 'main')?.content,
      '助手第1步Main',
      '应用返回成功那一刻，预设文件已真正写盘完成（绝无350ms窗口假生效）',
    );
    assert.equal(stack1.size(), 1);

    // 3. 精准合并撤回：应用后玩家手动改了另一条条目并手工加了新条目，点撤回只退助手改的那步，不抹掉玩家手动改动！
    mockOai.prompts.find(p => p.identifier === 'custom_keep').content = '玩家自己手写的宝贝文风';
    createCustomPromptEntry(mockOai, { name: '玩家手动新条目', content: '手写内容', enabled: true });

    const surgicalRes = await undoLastPresetOperation({
      undoStack: stack1,
      getContext: () => ctx,
      autoSaver,
      fetchImpl: mockFetch,
      doc,
    });
    assert.equal(surgicalRes.ok, true);
    assert.equal(surgicalRes.surgicalMerge, true, '检测到期间手动改动后应启用精准合并撤回');
    const afterSurgicalEntries = readOrderedPromptEntries(mockOai).entries;
    assert.equal(
      afterSurgicalEntries.find(e => e.identifier === 'main')?.content,
      '原始Main',
      '助手修改的 Main 已还原',
    );
    assert.equal(
      afterSurgicalEntries.some(e => e.name === '助手新增防抢话'),
      false,
      '助手新增的条目已移除',
    );
    assert.equal(
      afterSurgicalEntries.find(e => e.identifier === 'custom_keep')?.content,
      '玩家自己手写的宝贝文风',
      '玩家期间手动编辑的条目必须完好保留，绝不被全量快照误伤',
    );
    assert.equal(
      afterSurgicalEntries.some(e => e.name === '玩家手动新条目'),
      true,
      '玩家期间手动新建的条目必须完好保留',
    );

    // 清理回干净状态用于测试 UI 面板防连点锁 + 跨刷新持久化撤回栈
    mockOai.prompts = structuredClone(diskPresets.测试主力预设.prompts.filter(p => p.name !== '玩家手动新条目'));
    mockOai.prompts.find(p => p.identifier === 'custom_keep').content = '原始文风';
    mockOai.prompt_order = [
      {
        character_id: 100001,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'custom_keep', enabled: true },
        ],
      },
    ];
    diskPresets.测试主力预设.prompts = structuredClone(mockOai.prompts);
    diskPresets.测试主力预设.prompt_order = structuredClone(mockOai.prompt_order);

    const backingMap = new Map();
    const mockStorage = {
      getItem: k => (backingMap.has(k) ? backingMap.get(k) : null),
      setItem: (k, v) => backingMap.set(k, String(v)),
      removeItem: k => backingMap.delete(k),
    };

    // 通过助手面板模拟 2 轮应用 -> 销毁重建（重进酒馆）-> 连点撤回按钮防重入
    let replyRound = 0;
    globalThis.fetch = async (url, init = {}) => {
      const href = String(url || '');
      if (href.includes('/api/secrets/read')) {
        return { ok: true, status: 200, json: async () => ({ api_key_custom: true }) };
      }
      if (href.includes('/api/presets/save')) {
        return mockFetch(url, init);
      }
      replyRound += 1;
      const opPayload =
        replyRound === 1
          ? { reply: '第1轮方案', operations: [{ type: 'update_entry', identifier: 'main', content: '第1轮Main' }] }
          : { reply: '第2轮方案', operations: [{ type: 'update_entry', identifier: 'custom_keep', content: '第2轮文风' }] };
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ({
          choices: [{ message: { content: JSON.stringify(opPayload) } }],
        }),
      };
    };

    const panel1 = createPresetAssistantPanel({
      getContext: () => ctx,
      store,
      autoSaver,
      storage: mockStorage,
    });
    const el1 = panel1.getElement();
    doc.body.append(el1);

    // 第 1 轮发送并应用
    const input1 = el1.querySelector('.stm-ast-input');
    input1.value = '第1轮改Main';
    input1.dispatchEvent({ type: 'input' });
    el1.querySelector('.stm-ast-send-btn').click();
    await new Promise(r => setTimeout(r, 30));
    el1.querySelector('.stm-ast-apply-btn').click();
    await new Promise(r => setTimeout(r, 30));
    assert.equal(panel1.getUndoCount(), 1);
    assert.equal(mockOai.prompts.find(p => p.identifier === 'main').content, '第1轮Main');

    // 第 2 轮发送并应用
    input1.value = '第2轮改文风';
    input1.dispatchEvent({ type: 'input' });
    el1.querySelector('.stm-ast-send-btn').click();
    await new Promise(r => setTimeout(r, 30));
    const applyBtns = el1.findAll(n => n.classList.contains('stm-ast-apply-btn') && !n.classList.contains('is-done'));
    assert.equal(applyBtns.length, 1);
    applyBtns[0].click();
    await new Promise(r => setTimeout(r, 30));
    assert.equal(panel1.getUndoCount(), 2);
    assert.ok(mockStorage.getItem(PRESET_ASSISTANT_UNDO_STORAGE_KEY), '撤回栈已自动持久化至独立缓存键');

    // 4. 模拟关闭并重进酒馆：销毁 panel1，重建 panel2，验证可撤回步数依然为 2 步而非 0 步！
    panel1.destroy();
    assert.ok(mockStorage.getItem(PRESET_ASSISTANT_UNDO_STORAGE_KEY), '页面卸载重进绝不清空持久化撤回栈');

    const panel2 = createPresetAssistantPanel({
      getContext: () => ctx,
      store,
      autoSaver,
      storage: mockStorage,
    });
    assert.equal(panel2.getUndoCount(), 2, '重进酒馆后自动恢复全部 2 步可撤回记录，不再归 0！');
    const el2 = panel2.getElement();
    doc.body.append(el2);

    // 5. 连点 3 次「撤回上一步」（后端故意慢 40ms），验证防重入锁严格只撤回 1 步（绝不把 2 步全撤空）
    saveDelayMs = 40;
    const undoBtn2 = el2.querySelector('.stm-ast-undo-btn');
    undoBtn2.click();
    undoBtn2.click();
    undoBtn2.click();
    await new Promise(r => setTimeout(r, 90));
    saveDelayMs = 0;

    assert.equal(panel2.getUndoCount(), 1, '并发连点撤回按钮必须受忙碌锁保护，每次严格只退 1 步');
    assert.equal(
      mockOai.prompts.find(p => p.identifier === 'custom_keep').content,
      '原始文风',
      '第2步改动已撤回',
    );
    assert.equal(
      mockOai.prompts.find(p => p.identifier === 'main').content,
      '第1轮Main',
      '第1步改动完好保留，绝不会被一次全撤回',
    );

    // 再点 1 次撤回按钮，彻底退回第 1 步前并清理持久化撤回键
    undoBtn2.click();
    await new Promise(r => setTimeout(r, 30));
    assert.equal(panel2.getUndoCount(), 0);
    assert.equal(mockOai.prompts.find(p => p.identifier === 'main').content, '原始Main');
    assert.equal(mockStorage.getItem(PRESET_ASSISTANT_UNDO_STORAGE_KEY), null, '全部撤回完毕后自动清理持久化撤回键');

    panel2.destroy();
    assert.ok(saveCallCount >= 4);
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
  }
});

test('v0.9.56: 轻触全屏纯享兼容 bottom:auto 动态回流底栏美化（如《纸质书》），通过 #sheld flex-end 防输入框被顶到屏幕顶端且不破坏悬浮底栏', async () => {
  const { readFileSync } = await import('node:fs');
  const cssText = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const cssNoComments = cssText.replace(/\/\*[\s\S]*?\*\//g, '');

  // 1. 桌面端 stm-tap-pure-enabled 必须将 #sheld#sheld 主轴对齐锁在 flex-end
  assert.match(
    cssNoComments,
    /html body\.stm-shell-active\.stm-tap-pure-enabled:not\(\.movingUI\):not\(\.waifuMode\):not\(\.stm-home-cloak\) #sheld#sheld\s*\{[^}]*justify-content:\s*flex-end\s*!important;/,
    '桌面端轻触全屏纯享态必须对 #sheld 设 justify-content: flex-end !important，防止 bottom:auto 美化把输入栏顶飞到屏幕顶部',
  );

  // 2. 移动端 <=1000px（含 movingUI）同步锁在 flex-end
  assert.match(
    cssNoComments,
    /html body\.stm-shell-active\.stm-tap-pure-enabled:not\(\.waifuMode\):not\(\.stm-home-cloak\) #sheld#sheld\s*\{[^}]*justify-content:\s*flex-end\s*!important;/,
    '移动端轻触全屏纯享态必须对 #sheld 设 justify-content: flex-end !important',
  );

  // 3. 纯享隐藏态 stm-pure-reading 同步锁在 flex-end，防止淡出瞬间跳顶
  assert.match(
    cssNoComments,
    /html body\.stm-shell-active\.stm-pure-reading:not\(\.stm-home-cloak\) #sheld#sheld\s*\{[^}]*justify-content:\s*flex-end\s*!important;/,
    '纯享隐藏态必须对 #sheld 设 justify-content: flex-end !important',
  );

  // 4. 依然保留 v0.9.46 零权重 :where() 兜底，不强锁 bottom:0 !important，避免误伤悬浮底栏美化
  const tapPureFormBlock = cssNoComments.match(
    /html body\.stm-shell-active\.stm-tap-pure-enabled:not\(\.movingUI\):not\(\.waifuMode\):not\(\.stm-home-cloak\) #form_sheld#form_sheld\s*\{([^}]*)\}/,
  );
  assert.ok(tapPureFormBlock, '仍应保留 stm-tap-pure-enabled #form_sheld 绝对定位规则');
  assert.equal(
    /bottom\s*:\s*0\s*!important/.test(tapPureFormBlock[1]),
    false,
    '仍不得对 #form_sheld 强写 bottom:0 !important，保持悬浮底栏自定义距底留白',
  );
});

test('v0.9.57: API 测活移入配置连接底部加二次确认防公益站误触 + 设置弹窗 TT 白屏截断加固 + 书架换封面持久化版本戳与 1.5.9 水位线', async () => {
  const { readFileSync } = await import('node:fs');
  const { createApiDock } = await import('../src/modules/api-dock.js');
  const { writeCharacterCoverGallery } = await import('../src/modules/char-world-backend.js');
  const { COMPANION_PLUGINS } = await import('../src/core/suite-guard.js');

  // 1. 角色书架水位线不低于 1.5.9，且伴侣角色档案换封面时同步持久化 avatarStamps
  const bsMeta = COMPANION_PLUGINS.find(c => c.moduleKey === 'bookshelf');
  assert.ok(bsMeta?.minVersion && ['1.5.9', '1.5.10'].includes(bsMeta.minVersion), '配套角色书架最低版本水位线应不低于 1.5.9');

  const coverCtx = {
    extensionSettings: { jingdu_bookshelf: { crops: {}, galleries: {} } },
    saveSettingsDebounced: () => {},
  };
  writeCharacterCoverGallery(coverCtx, 'hero.png', {}, { bumpAvatars: true, silentEvent: true });
  assert.ok(
    Number(coverCtx.extensionSettings.jingdu_bookshelf.avatarStamps?.['char:hero.png']) > 0,
    '替换原始角色卡面时应持久化写入 avatarStamps，防止刷新重进后命中旧缓存',
  );

  // 2. 设置中心弹窗 TT / Android WebView 渲染与滚动加固 CSS 校验
  const cssText = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const cssNoComments = cssText.replace(/\/\*[\s\S]*?\*\//g, '');

  assert.match(
    cssNoComments,
    /dialog\.stm-dialog\[open\]\s*\{[^}]*display:\s*flex\s*!important;[^}]*flex-direction:\s*column\s*!important;[^}]*overflow:\s*hidden\s*!important;/s,
    '打开态 .stm-dialog 必须显式锁定 Flex 纵列与 overflow:hidden，确保标题栏绝不滚飞',
  );
  assert.match(
    cssNoComments,
    /body\.stm-turbo-mobile\s+\.stm-dialog\s*\{[^}]*backdrop-filter:\s*none\s*!important;/s,
    '移动端加速态必须同步卸除 .stm-dialog 毛玻璃，防止 TT/WebView Top Layer 合成裁切白屏',
  );
  const groupBlock = cssNoComments.match(/\.stm-settings-group\s*\{([^}]*)\}/);
  assert.ok(groupBlock, '应存在 .stm-settings-group 样式块');
  assert.equal(
    /overflow\s*:\s*hidden/.test(groupBlock[1]),
    false,
    '.stm-settings-group 严禁使用 overflow:hidden，避免 TT/WebView 超长设置组下半截被裁切变白',
  );
  assert.ok(
    cssNoComments.includes('html[data-stm-ui-scale] .stm-dialog > .stm-dialog-body > *') &&
      !cssNoComments.includes('html[data-stm-ui-scale] .stm-dialog > :is(.stm-dialog-header, .stm-tabs, .stm-dialog-body)'),
    '面板字号 zoom 不得直接挂在 .stm-dialog-body 滚动容器本体，改挂直接子项防 TT 滚动坐标系错位',
  );

  // 3. API 工作台「测活」按钮防误触全链路交互校验
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  let probeFetchCount = 0;
  globalThis.fetch = async url => {
    const href = String(url);
    if (href.includes('/api/secrets/read')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ api_key_custom: [{ id: 'sec_1', label: '公益站 Key', value: 'sk-test-1234567890' }] }),
        json: async () => ({ api_key_custom: [{ id: 'sec_1', label: '公益站 Key', value: 'sk-test-1234567890' }] }),
      };
    }
    if (href.includes('/api/backends/chat-completions/generate')) {
      probeFetchCount += 1;
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ choices: [{ message: { content: 'OK' } }] }),
        json: async () => ({ choices: [{ message: { content: 'OK' } }] }),
      };
    }
    return { ok: true, status: 200, text: async () => '{}', json: async () => ({}) };
  };

  try {
    const ctx = {
      extensionSettings: {},
      chatCompletionSettings: {
        chat_completion_source: 'custom',
        custom_url: 'https://demo.example.com/v1',
        custom_model: 'gpt-4o-mini',
      },
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced: () => {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
  store.hydrate();
    store.update({
      shellEnabled: true,
      modules: { api: true },
      apiStudio: {
        activeStationId: 'st_public_1',
        defaultStationId: 'st_public_1',
        stations: [
          {
            id: 'st_public_1',
            name: '公益站',
            source: 'custom',
            url: 'https://demo.example.com/v1',
            model: 'gpt-4o-mini',
            secretKeyType: 'api_key_custom',
            secretId: 'sec_1',
            secretLabel: '公益站 Key',
            cachedModels: ['gpt-4o-mini'],
            favoriteModels: [],
          },
        ],
      },
    });

    const dock = createApiDock({ getContext: () => ctx, store });
    dock.open();
    await new Promise(r => setTimeout(r, 30));

    const getText = node => {
      if (!node) return '';
      if (typeof node === 'string') return node;
      return `${node.textContent || ''}${(node.childNodes || []).map(getText).join('')}`;
    };

    const dockNode = doc.getElementById('stm-api-dock');
    assert.ok(dockNode, 'API 工作台已渲染');

    // 默认折叠态明面栏绝不出现「测活」或「测试连通」按钮，杜绝日常切站/切模型误触
    assert.equal(
      dockNode.querySelector('.stm-probe-btn'),
      null,
      '默认折叠态明面操作栏不得暴露测活按钮',
    );
    const summaryTextAll = getText(dockNode.querySelector('.stm-station-summary-bar'));
    assert.equal(summaryTextAll.includes('测活'), false, '明面摘要栏不应包含测活字样');

    // 点「配置连接 ▾」展开表单后，底部低频栏出现「测试连通」
    const toggleCfgBtn = dockNode.querySelector('.stm-cfg-toggle-btn');
    assert.ok(toggleCfgBtn, '应有配置连接展开按钮');
    toggleCfgBtn.click();

    const probeBtn1 = dockNode.querySelector('.stm-probe-btn');
    assert.ok(probeBtn1, '展开配置连接后底部应提供低调的测试连通入口');
    assert.match(getText(probeBtn1), /测试连通/);

    // 第 1 次点击只进入二次确认提示态，严禁直接发请求！
    probeBtn1.click();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(probeFetchCount, 0, '第 1 次点击测试连通只能进入二次确认态，绝不能立刻发测活请求');
    const probeBtn2 = dockNode.querySelector('.stm-probe-btn');
    assert.ok(probeBtn2?.classList.contains('is-confirm'), '第 1 次点击后按钮应切入二次确认态');
    assert.match(getText(probeBtn2), /确认测活/);
    assert.ok(dockNode.querySelector('.stm-probe-confirm-hint'), '进入二次确认态应展示公益站慎点提醒');

    // 第 2 次点击确认后才真正发出 1 次测活请求
    probeBtn2.click();
    await new Promise(r => setTimeout(r, 40));
    assert.equal(probeFetchCount, 1, '第 2 次确认点击后应正常发出 1 次测活请求');

    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
  }
});

test('v0.9.58: 修复设置中心长列表点开关引发外层 <dialog> 聚焦滚动全白 + 子页隐藏顶部页签 + 界面整理单项开关原地更新不拆建 DOM', async () => {
  const { readFileSync } = await import('node:fs');
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');

  // 1. CSS 定位与 overflow:clip 防聚焦滚动回归校验
  const cssText = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const cssNoComments = cssText.replace(/\/\*[\s\S]*?\*\//g, '');

  assert.match(
    cssNoComments,
    /\.stm-switch-toggle-wrap\s*\{[^}]*position:\s*relative;/s,
    '.stm-switch-toggle-wrap 必须声明 position:relative，防止内部绝对定位复选框越界挂到外层 <dialog>',
  );
  assert.match(
    cssNoComments,
    /\.stm-dialog-body\s*\{[^}]*position:\s*relative;/s,
    '.stm-dialog-body 必须声明 position:relative 作为滚动区定位边界',
  );
  assert.match(
    cssNoComments,
    /\.stm-switch-input\s*\{[^}]*top:\s*0\s*!important;[^}]*left:\s*0\s*!important;/s,
    '.stm-switch-input 必须锚定在自身开关的 (0,0) 原点，点击聚焦不得跳至弹窗底端',
  );
  assert.match(
    cssNoComments,
    /dialog\.stm-dialog\[open\]\s*\{[^}]*overflow:\s*hidden\s*!important;[^}]*overflow:\s*clip\s*!important;/s,
    '打开态 .stm-dialog 必须在 overflow:hidden 兜底后追加 overflow:clip，彻底杜绝外层弹窗程序滚动白屏',
  );
  assert.match(
    cssNoComments,
    /\.stm-tabs\[hidden\],\s*\.stm-dialog-paused-chip\[hidden\]\s*\{[^}]*display:\s*none\s*!important;/s,
    '进入子页面时 .stm-tabs[hidden] 必须真正隐藏（不得被 display:grid 压过）',
  );

  // 2. 运行时行为校验：魔法棒长列表点击开关原地更新，不销毁行 DOM、不丢滚动位置，且兜底归零外层 dialog.scrollTop
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const wandMenu = doc.createElement('div');
    wandMenu.id = 'extensionsMenu';
    for (let i = 1; i <= 8; i += 1) {
      const item = doc.createElement('div');
      item.id = `demo_wand_${i}`;
      item.className = 'list-group-item';
      item.textContent = `测试魔法棒条目 ${i}`;
      wandMenu.append(item);
    }
    doc.body.append(wandMenu);

    const ctx = {
      extensionSettings: {},
      saveSettingsDebounced: () => {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
  store.hydrate();
    store.update({ shellEnabled: true });

    const dialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      stmVersion: '0.9.58',
    });
    dialog.open('tidy');

    const dlgEl = doc.getElementById('stm-settings-dialog');
    assert.ok(dlgEl, '设置弹窗应已挂载');
    const tabBarEl = dlgEl.querySelector('.stm-tabs');
    assert.equal(tabBarEl?.hidden, true, '进入界面整理子页时顶部双页签栏应标记 hidden=true');

    const wandTabBtn = dlgEl
      .querySelectorAll('.stm-tidy-subtab')
      .find(b => b.dataset.stmTidyTab === 'wand');
    assert.ok(wandTabBtn, '应渲染魔法棒子页签');
    wandTabBtn.click();

    const bodyEl = dlgEl.querySelector('.stm-dialog-body');
    bodyEl.scrollTop = 640;

    const targetRow = dlgEl
      .querySelectorAll('.stm-switch-card')
      .find(r => r.querySelector('.stm-switch-title')?.textContent === '测试魔法棒条目 8');
    assert.ok(targetRow, '应列出测试魔法棒条目 8');
    const targetInput = targetRow.querySelector('.stm-switch-input');
    assert.ok(targetInput);

    // 关闭第 8 项开关：应原地更新状态与右上角「全部显示」按钮，绝不拆建 targetRow / targetInput DOM，也不重置 scrollTop
    targetInput.checked = false;
    targetInput.dispatchEvent({ type: 'change', target: targetInput });

    assert.deepEqual(store.get().tidy.hiddenWandEntries, ['id:demo_wand_8']);
    const afterRow = dlgEl
      .querySelectorAll('.stm-switch-card')
      .find(r => r.querySelector('.stm-switch-title')?.textContent === '测试魔法棒条目 8');
    assert.equal(afterRow, targetRow, '点击单项魔法棒开关后行 DOM 节点必须原地保留（不得触发整页 replaceChildren）');
    assert.equal(bodyEl.scrollTop, 640, '原地切换开关时滚动条位置应纹丝不动');

    const showAllBtn = dlgEl
      .querySelectorAll('.stm-text-btn')
      .find(b => b.textContent === '全部显示');
    assert.ok(showAllBtn, '隐藏至少一项后应原地浮现「全部显示」按钮');

    // 模拟旧内核意外滚偏外层 dialog.scrollTop，点击「全部显示」触发整页重绘时应防御性归零
    dlgEl.scrollTop = 920;
    showAllBtn.click();
    assert.deepEqual(store.get().tidy.hiddenWandEntries, []);
    assert.equal(dlgEl.scrollTop, 0, '外层 <dialog> 的 scrollTop 在重绘后必须强制归零');

    dialog.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('version-manager v0.9.59: 兼容 TauriTavern 无 origin/ 前缀分支列表、拉取失败显式报错提示，且 versions.json 历史版本均绑定独立发布分支', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    createVersionManager,
    findMatchingBranchRef,
    normalizeBranchEntries,
    parseReleaseCatalog,
  } = await import('../src/core/version-manager.js');

  // 1. versions.json 中除最新版外的所有历史版本必须绑定非 main 的独立发布分支，杜绝遗漏
  const rawCatalog = JSON.parse(readFileSync(new URL('../versions.json', import.meta.url), 'utf8'));
  const parsed = parseReleaseCatalog(rawCatalog);
  const nonLatestOnMain = parsed.releases.filter(
    r => r.version !== parsed.latest && r.branch === 'main',
  );
  assert.deepEqual(nonLatestOnMain, [], '历史稳定版本不得停留在 main 分支上');

  // 2. 分支格式标准化与匹配：兼容 TT 无 origin/、remotes/origin/、包装对象与字符串数组
  const ttBranches = normalizeBranchEntries({
    branches: [
      { name: 'main', commit: '1111111' },
      { name: 'release-0.9.58', commit: '79b7338' },
      { name: 'remotes/origin/release-0.9.57', commit: 'b87d1d5' },
    ],
  });
  assert.equal(findMatchingBranchRef(ttBranches, 'release-0.9.58'), 'release-0.9.58');
  assert.equal(findMatchingBranchRef(ttBranches, 'release-0.9.57'), 'remotes/origin/release-0.9.57');
  assert.equal(findMatchingBranchRef(ttBranches, 'main'), 'main');

  // 3. 模拟 TT 端不带 origin/ 前缀的 /api/extensions/branches 返回与回退/升级切换
  let currentBranch = 'main';
  let diskVersion = '0.9.59';
  const switchedRefs = [];
  const ctx = {
    extensionSettings: {},
    saveSettingsDebounced() {},
    getRequestHeaders: () => ({}),
  };
  const mockTtFetch = async (url, init = {}) => {
    const href = String(url);
    const body = init.body ? JSON.parse(init.body) : null;
    if (href.endsWith('/api/extensions/discover')) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ name: 'third-party/st-mate', type: 'local' }]) };
    }
    if (href.endsWith('/api/extensions/version')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          remoteUrl: 'https://github.com/ayan-atelier/st-mate.git',
          currentBranchName: currentBranch,
          currentCommitHash: '79b7338',
          isUpToDate: currentBranch === 'main' && diskVersion === '0.9.59',
        }),
      };
    }
    if (href.endsWith('/version')) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ pkgVersion: '1.19.0' }) };
    }
    if (href.includes('versions.json')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          schema: 1,
          extension: 'st-mate',
          latest: '0.9.59',
          releases: [
            { version: '0.9.59', branch: 'main', settings_schema: 1, minimum_client_version: '1.12.0', notes: 'latest' },
            { version: '0.9.58', branch: 'release-0.9.58', settings_schema: 1, minimum_client_version: '1.12.0', notes: 'prev' },
            { version: '0.9.45', branch: 'release-0.9.45', settings_schema: 1, minimum_client_version: '1.12.0', notes: 'older' },
          ],
        }),
      };
    }
    if (href.endsWith('/api/extensions/branches')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify([
          { name: 'main', commit: '9999999' },
          { name: 'release-0.9.58', commit: '79b7338' },
          { name: 'release-0.9.45', commit: '37d205d' },
        ]),
      };
    }
    if (href.endsWith('/api/extensions/switch')) {
      switchedRefs.push(body.branch);
      currentBranch = body.branch;
      diskVersion = currentBranch === 'main' ? '0.9.59' : currentBranch.replace(/^release-/, '');
      return { ok: true, status: 204, text: async () => '' };
    }
    if (href.endsWith('/api/extensions/update')) {
      diskVersion = '0.9.59';
      return { ok: true, status: 200, text: async () => JSON.stringify({ isUpToDate: true }) };
    }
    if (href.endsWith('/manifest.json')) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ version: diskVersion }) };
    }
    return { ok: false, status: 404, text: async () => '' };
  };

  const vm = createVersionManager({
    getContext: () => ctx,
    store: { get: () => ({ shellEnabled: true }) },
    moduleURL: 'http://127.0.0.1:8000/scripts/extensions/third-party/st-mate/src/core/version-manager.js',
    apiRoot: 'http://127.0.0.1:8000/',
    currentVersion: '0.9.59',
    fetcher: mockTtFetch,
  });

  const checked = await vm.check();
  assert.equal(checked.branchesError, '');
  assert.deepEqual(checked.rollbackList.map(r => r.version), ['0.9.58', '0.9.45']);
  assert.equal(checked.rollbackList[0].switchBranch, 'release-0.9.58');

  const applied = await vm.apply(checked, checked.rollbackList[0]);
  assert.equal(applied.version, '0.9.58');
  assert.equal(applied.branch, 'release-0.9.58');
  assert.deepEqual(switchedRefs, ['release-0.9.58'], 'TT 返回无前缀分支名时应原样透传切换，避免强拼 origin/ 报错');

  // 4. 拉取分支接口失败时，暴露 branchesError 供 UI 明确提示重试，而非静默显示无历史分支
  const vmFail = createVersionManager({
    getContext: () => ctx,
    store: { get: () => ({ shellEnabled: true }) },
    moduleURL: 'http://127.0.0.1:8000/scripts/extensions/third-party/st-mate/src/core/version-manager.js',
    apiRoot: 'http://127.0.0.1:8000/',
    currentVersion: '0.9.59',
    fetcher: async (url, init) => {
      if (String(url).endsWith('/api/extensions/branches')) {
        return { ok: false, status: 500, text: async () => 'git fetch failed' };
      }
      return mockTtFetch(url, init);
    },
  });
  const checkedFail = await vmFail.check();
  assert.equal(checkedFail.rollbackList.length, 0);
  assert.ok(checkedFail.branchesError.includes('HTTP 500'), '拉取分支接口异常时必须保留 branchesError');
});

test('v0.9.60 perf-engine & float-capsule: 离屏休眠前缓存楼层真实高度防上滑/展开跳底 + 输入栏属性监听过滤高频噪声并 220ms 节流', async () => {
  const { readFileSync } = await import('node:fs');
  const { createPerfEngine } = await import('../src/shell/perf-engine.js');
  const { createFloatCapsule } = await import('../src/shell/float-capsule.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  // 1. style.css 使用动态变量 --stm-floor-h 保留真实楼高（默认回退 280px）
  const cssText = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.ok(
    cssText.includes('contain-intrinsic-size: auto var(--stm-floor-h, 280px);'),
    'stm-mes-hibernate 必须使用 var(--stm-floor-h, 280px) 承接实测楼高',
  );

  // 2. 模拟移动端长对话（16 楼，每楼真实高 1200px），用户停在顶部回看历史；
  //    切入休眠时应先缓存 --stm-floor-h=1200px，且即使 scrollHeight 发生微幅变动也按差值补偿 scrollTop 绝不跳到底部
  const { doc } = createMiniDomHarness();
  const chatEl = doc.createElement('div');
  chatEl.id = 'chat';
  chatEl.clientHeight = 760;
  doc.body.append(chatEl);

  const floors = [];
  for (let i = 0; i < 16; i += 1) {
    const mes = doc.createElement('div');
    mes.className = 'mes';
    mes.setAttribute('mesid', String(i));
    mes.offsetHeight = 1200;
    chatEl.append(mes);
    floors.push(mes);
  }
  // 模拟若浏览器仍对前 8 个休眠楼层收缩了一点点高度时的总高动态读取
  Object.defineProperty(chatEl, 'scrollHeight', {
    get() {
      let total = 0;
      for (const node of chatEl.children) {
        if (!node.classList?.contains?.('mes')) continue;
        // 休眠后若未缓存会坍缩到 280，这里模拟轻微收缩 20px 以同时校验 scrollTop 差值补偿
        total += node.classList.contains('stm-mes-hibernate') ? 1180 : 1200;
      }
      return total;
    },
    configurable: true,
  });
  chatEl.scrollTop = 2400; // 用户正在上方第 3 楼阅读（远非底部）

  const ctx = {
    extensionSettings: { st_mate: { shellEnabled: true, modules: { turbo: true } } },
    saveSettingsDebounced() {},
    powerUserSettings: { chat_truncation: 100, streaming_fps: 30 },
    chat: floors.map((_, i) => ({ mes: `floor ${i}` })),
    chatId: 'scroll-guard-chat',
    characterId: '1',
  };
  const store = createSettingsStore({ getContext: () => ctx });
  store.hydrate();
  const rafQueue = [];
  const fakeRoot = {
    document: doc,
    innerWidth: 360,
    innerHeight: 764,
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14)' },
    requestAnimationFrame(fn) {
      rafQueue.push(fn);
      return rafQueue.length;
    },
    cancelAnimationFrame() {},
    addEventListener() {},
    removeEventListener() {},
  };

  const perf = createPerfEngine({ store, getContext: () => ctx, root: fakeRoot });
  perf.refresh();
  while (rafQueue.length) rafQueue.shift()();

  // 前 8 楼已休眠，每楼均已记录真实渲染高度 1200px
  assert.equal(floors[0].classList.contains('stm-mes-hibernate'), true);
  assert.equal(floors[0].style.getPropertyValue('--stm-floor-h'), '1200px');
  assert.equal(floors[7].style.getPropertyValue('--stm-floor-h'), '1200px');
  assert.equal(floors[15].classList.contains('stm-mes-hibernate'), false);
  // 8 个楼层各轻缩 20px（共 -160px），scrollTop 应精准跟随补偿为 2240，绝不会跌到底部（~18000）
  assert.equal(chatEl.scrollTop, 2240, '休眠前后 scrollTop 必须精准补偿，不得跳回底部最新楼层');

  // 关闭引擎时应清理 --stm-floor-h
  store.update({ modules: { turbo: false } });
  perf.refresh();
  assert.equal(floors[0].style.getPropertyValue('--stm-floor-h'), '');

  // 3. float-capsule formObserver 过滤 #send_textarea / #typing_indicator 噪声，且其余属性变动走节流不瞬发 rAF
  const { doc: doc2 } = createMiniDomHarness();
  const formSheld = doc2.createElement('div');
  formSheld.id = 'form_sheld';
  const sendForm = doc2.createElement('form');
  sendForm.id = 'send_form';
  const ta = doc2.createElement('textarea');
  ta.id = 'send_textarea';
  const otherBtn = doc2.createElement('div');
  otherBtn.id = 'third_party_timer';
  sendForm.append(ta, otherBtn);
  formSheld.append(sendForm);
  doc2.body.append(formSheld);

  let capturedFormCb = null;
  let rafCalls = 0;
  class FakeMO {
    constructor(cb) {
      this.cb = cb;
    }
    observe(target) {
      if (target === formSheld) capturedFormCb = this.cb;
    }
    disconnect() {}
  }
  const fcCtx = {
    extensionSettings: { st_mate: { shellEnabled: true, floatCapsuleEnabled: true } },
    saveSettingsDebounced() {},
    chatId: 'c1',
    characterId: '1',
  };
  const fcStore = createSettingsStore({ getContext: () => fcCtx });
  fcStore.hydrate();
  const fcRoot = {
    document: doc2,
    innerWidth: 360,
    innerHeight: 764,
    MutationObserver: FakeMO,
    requestAnimationFrame() {
      rafCalls += 1;
      return rafCalls;
    },
    cancelAnimationFrame() {},
    addEventListener() {},
    removeEventListener() {},
    getComputedStyle: () => ({ position: 'static', display: 'block', visibility: 'visible', opacity: '1' }),
  };

  const fc = createFloatCapsule({
    root: fcRoot,
    getContext: () => fcCtx,
    store: fcStore,
    isHomeCloaked: () => false,
  });
  fc.refresh();
  assert.equal(typeof capturedFormCb, 'function', '应已绑定 formObserver');

  const rafBefore = rafCalls;
  // 模拟打字期间 #send_textarea 连续变动 style：必须 100% 过滤，零扫描触发
  capturedFormCb([{ type: 'attributes', attributeName: 'style', target: ta }]);
  assert.equal(rafCalls, rafBefore, '#send_textarea 的 style 变动不得触发悬浮球整页扫描');

  // 模拟第三方底栏节点变动 style：应走 220ms 节流，不得在当前帧立刻同步抢占 rAF
  capturedFormCb([{ type: 'attributes', attributeName: 'style', target: otherBtn }]);
  assert.equal(rafCalls, rafBefore, '非结构类属性变动必须走节流延迟，不得 60fps 持续拉满 rAF');

  // 模拟新增 DOM 节点（childList）：应立即调度 rAF 收纳
  capturedFormCb([{ type: 'childList', target: sendForm }]);
  assert.equal(rafCalls, rafBefore + 1, '新增/移除节点仍应即时触发收纳扫描');

  fc.destroy();
});

test('v0.9.61 floor-actions O(1) 脏楼层增量更新: 长对话流式输出/休眠类名/楼内动画零唤醒，单楼状态变更绝不全量重扫 50 楼', async () => {
  const { createFloorActions } = await import('../src/shell/floor-actions.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  const { doc } = createMiniDomHarness();
  const chatEl = doc.createElement('div');
  chatEl.id = 'chat';
  doc.body.append(chatEl);

  const makeFloor = id => {
    const mes = doc.createElement('div');
    mes.className = 'mes';
    mes.setAttribute('mesid', String(id));
    const block = doc.createElement('div');
    block.className = 'mes_block';
    const text = doc.createElement('div');
    text.className = 'mes_text';
    const editBtns = doc.createElement('div');
    editBtns.className = 'mes_edit_buttons';
    const bm = doc.createElement('div');
    bm.className = 'mes_bookmark displayNone';
    const widget = doc.createElement('div');
    widget.className = 'custom_theme_equalizer';
    block.append(text, editBtns, bm, widget);
    mes.append(block);
    return { mes, block, text, editBtns, bm, widget };
  };

  const floors = [];
  for (let i = 0; i < 50; i += 1) {
    const f = makeFloor(i);
    chatEl.append(f.mes);
    floors.push(f);
  }

  let capturedCb = null;
  let rafQueue = [];
  let computedStyleCalls = 0;
  class FakeMO {
    constructor(cb) {
      this.cb = cb;
    }
    observe(target) {
      if (target === chatEl) capturedCb = this.cb;
    }
    disconnect() {}
  }

  const ctx = {
    extensionSettings: { st_mate: { shellEnabled: true, floorActionsBottom: true } },
    saveSettingsDebounced() {},
  };
  const store = createSettingsStore({ getContext: () => ctx });
  store.hydrate();

  const fakeRoot = {
    document: doc,
    MutationObserver: FakeMO,
    requestAnimationFrame(fn) {
      rafQueue.push(fn);
      return rafQueue.length;
    },
    cancelAnimationFrame() {},
    addEventListener() {},
    removeEventListener() {},
    getComputedStyle() {
      computedStyleCalls += 1;
      return { display: 'block', visibility: 'visible', getPropertyValue: () => '' };
    },
  };

  const fa = createFloorActions({ root: fakeRoot, getContext: () => ctx, store });
  fa.refresh();
  assert.equal(typeof capturedCb, 'function', '应已绑定聊天区 MutationObserver');
  assert.ok(floors[0].block.querySelector('.stm-floor-bar'), '初始挂载应为各楼层创建操作条');

  // 归零统计后测试高频噪声：流式正文 childList、楼层 stm-mes-hibernate/style、楼内美化动效 style/class
  computedStyleCalls = 0;
  rafQueue = [];
  capturedCb([
    { type: 'childList', target: floors[49].text },
    { type: 'attributes', attributeName: 'class', target: floors[10].mes },
    { type: 'attributes', attributeName: 'style', target: floors[10].mes },
    { type: 'attributes', attributeName: 'style', target: floors[25].widget },
    { type: 'attributes', attributeName: 'class', target: floors[25].widget },
  ]);
  assert.equal(rafQueue.length, 0, '流式正文、离屏休眠类名/高度变量及楼内美化动效不得唤醒楼底条同步');
  assert.equal(computedStyleCalls, 0, '噪声变更必须 0 次 getComputedStyle');

  // 单楼变更 is_system="true"：只增量更新那 1 楼，且对已挂载楼层不再重查 subgrid getComputedStyle
  floors[12].mes.setAttribute('is_system', 'true');
  capturedCb([{ type: 'attributes', attributeName: 'is_system', target: floors[12].mes }]);
  assert.equal(rafQueue.length, 1, 'is_system 变动应调度一次增量同步');
  while (rafQueue.length) rafQueue.shift()();
  assert.equal(computedStyleCalls, 0, '单楼隐藏状态增量更新不应触发任何多余 getComputedStyle（绝不唤醒其他 49 楼）');
  assert.equal(
    floors[12].block.querySelector('.stm-floor-pill')?.textContent,
    '已对 AI 隐藏',
    '目标楼层应准确显示「已对 AI 隐藏」徽标',
  );

  // 追加 1 条新楼层：仅对新增的这 1 楼挂载并检测 subgrid（最多 2 次 getComputedStyle，绝不重扫已有 50 楼）
  computedStyleCalls = 0;
  const fresh = makeFloor(50);
  chatEl.append(fresh.mes);
  capturedCb([{ type: 'childList', target: chatEl, addedNodes: [fresh.mes], removedNodes: [] }]);
  assert.equal(rafQueue.length, 1);
  while (rafQueue.length) rafQueue.shift()();
  assert.ok(fresh.block.querySelector('.stm-floor-bar'), '新楼层应自动挂载底部操作条');
  assert.ok(
    computedStyleCalls <= 2,
    `新增 1 楼仅应检测该楼自身（期望 <= 2 次 getComputedStyle，实际 ${computedStyleCalls} 次）`,
  );

  fa.destroy();
});

test('v0.9.62 suite-guard iOS TT 体检单复制修复: 保手势免阻塞复制、打开态 <dialog> 内挂载与彻底受限自动弹出可手动拷贝框', async () => {
  const { copyTextSafely, createSuiteCoordinator } = await import('../src/core/suite-guard.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  // 1. 模拟 iOS 非安全上下文 + 打开态 <dialog> 顶层隔离：
  //    copyTextSafely 应优先同步挂载至 dialog[open] 内部、调用 setSelectionRange 并通过 execCommand 成功复制
  const { doc } = createMiniDomHarness();
  const dlg = doc.createElement('dialog');
  dlg.setAttribute('open', '');
  doc.body.append(dlg);

  let mountedParent = null;
  let selectionRangeCalled = false;
  let execCopied = false;
  const origQuery = doc.querySelector.bind(doc);
  doc.querySelector = sel => (sel === 'dialog[open]:last-of-type' ? dlg : origQuery(sel));
  const origAppend = dlg.appendChild.bind(dlg);
  dlg.appendChild = node => {
    mountedParent = dlg;
    node.setSelectionRange = (s, e) => {
      if (s === 0 && e > 0) selectionRangeCalled = true;
    };
    return origAppend(node);
  };
  doc.execCommand = cmd => {
    if (cmd === 'copy') {
      execCopied = true;
      return true;
    }
    return false;
  };

  let asyncClipboardCalled = false;
  const iosRoot = {
    document: doc,
    isSecureContext: false,
    navigator: {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Tauri',
      clipboard: {
        async writeText() {
          asyncClipboardCalled = true;
          throw new Error('NotAllowedError');
        },
      },
    },
  };

  const okSync = await copyTextSafely('[体检单测试]', iosRoot);
  assert.equal(okSync, true);
  assert.equal(mountedParent, dlg, '打开态 <dialog> 存在时必须把临时 textarea 挂入 dialog 内部防 iOS 拦截');
  assert.equal(selectionRangeCalled, true, 'iOS 必须调用 setSelectionRange(0, len)');
  assert.equal(execCopied, true);
  assert.equal(asyncClipboardCalled, false, '非安全上下文应先走同步 execCommand，不先 await 耗掉手势权限');

  // 2. 已有体检缓存时 copyDiagnosticReport 不再先 await /discover；且剪贴板彻底失败时自动弹出可手动复制窗口
  let discoverCalls = 0;
  const ctx = {
    extensionSettings: { st_mate: { shellEnabled: true } },
    saveSettingsDebounced() {},
    powerUserSettings: { theme: 'iOS Night', blur_strength: 0 },
    getRequestHeaders: () => ({}),
  };
  const store = createSettingsStore({ getContext: () => ctx });
  store.hydrate();

  doc.execCommand = () => false; // 模拟极端容器彻底禁用自动剪贴板
  const notices = [];
  const mockDiscoverFetch = async url => {
    if (String(url).includes('/api/extensions/discover')) {
      discoverCalls += 1;
      return { ok: true, status: 200, json: async () => [] };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  const coordinator = createSuiteCoordinator({
    root: {
      ...iosRoot,
      location: { href: 'http://127.0.0.1:8000/' },
      innerWidth: 393,
      innerHeight: 852,
      fetch: mockDiscoverFetch,
    },
    fetcher: mockDiscoverFetch,
    getContext: () => ctx,
    store,
    moduleBridge: { getRegisteredHandle: () => null },
    notify: msg => notices.push(msg),
    stmVersion: '0.9.62',
  });

  await coordinator.audit();
  assert.equal(discoverCalls, 1);

  const res = await coordinator.copyDiagnosticReport();
  assert.equal(discoverCalls, 1, '已有近期体检缓存时点复制不得再先 await 网络拉取耗掉 iOS 手势');
  assert.equal(res.ok, false);
  const fallbackEl = doc.getElementById('stm-diag-copy-fallback');
  assert.ok(fallbackEl, '剪贴板受限时必须自动弹出可手动全选拷贝的兜底窗口');
  assert.equal(fallbackEl.parentNode, dlg, '兜底拷贝窗口应挂载在打开态 <dialog> 内确保可交互');
  assert.ok(
    fallbackEl.querySelector('.stm-diag-fallback-textarea')?.value?.includes('环境体检单 v0.9.62'),
    '兜底文本框应完整填好环境体检单内容',
  );
  assert.ok(notices.some(n => n.includes('已弹出体检单窗口')));
});

test('v0.9.63 样式兼容: 龙血玄黄数据库骰子前端聊天流容器 (#chat > .acu-mode-fixed) 封顶 max-width 防右边框被裁切', () => {
  const css = fs.readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  const ruleMatch = css.match(
    /html body\.stm-shell-active #chat > \.acu-wrapper\.acu-dice-ui-root\.acu-mode-fixed\s*\{([\s\S]*?)\}/,
  );
  assert.ok(ruleMatch, '应存在针对 #chat > .acu-wrapper.acu-dice-ui-root.acu-mode-fixed 的单点宽度兼容规则');
  const decls = ruleMatch[1];
  assert.ok(decls.includes('max-width: 100% !important;'), '应强制 max-width: 100% !important 覆盖未扣 padding 的行内宽度');
  assert.ok(decls.includes('box-sizing: border-box !important;'), '应确保 border-box 不撑出右边框');
  assert.ok(
    decls.includes('margin-left: auto !important;') && decls.includes('margin-right: auto !important;'),
    '宽屏居中模式下应以 auto 居中消除左 padding 偏移',
  );
});

test('v0.9.64 预设条目锁定排序: schema 持久化默认关闭、一键锁序收起拖拽与上下移键且不影响条目开关', async () => {
  assert.equal(DEFAULT_SETTINGS.presetOrderLocked, false);
  assert.equal(normalizeSettings({}).presetOrderLocked, false);
  assert.equal(normalizeSettings({ presetOrderLocked: true }).presetOrderLocked, true);
  assert.ok(ICON_NAMES.includes('lock') && ICON_NAMES.includes('unlock'));

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = { innerWidth: 390, innerHeight: 844 };

  try {
    const oai = {
      preset_settings_openai: '手机防误触预设',
      prompts: [
        { identifier: 'p_main', name: '主提示词', role: 'system', content: '正文一' },
        { identifier: 'p_style', name: '文风条目', role: 'system', content: '正文二' },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'p_main', enabled: true },
            { identifier: 'p_style', enabled: true },
          ],
        },
      ],
    };
    const fallbackPreset = JSON.parse(JSON.stringify(oai));
    const ctx = {
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'c.png', name: '测试角色', data: {} }],
      chat: [],
      chatMetadata: {},
      extensionSettings: { st_mate: {} },
      chatCompletionSettings: oai,
      saveSettingsDebounced() {},
      getPresetManager: () => ({
        getPresetList: () => ({ presets: [fallbackPreset], preset_names: { 手机防误触预设: 0 } }),
        getSelectedPresetName: () => '手机防误触预设',
      }),
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const { createPresetDock } = await import('../src/modules/preset-dock.js');
    const pDock = createPresetDock({ getContext: () => ctx, store });
    pDock.open();

    const pDockEl = doc.getElementById('stm-preset-dock');
    const lockBtn = pDockEl.querySelector('.stm-preset-lock-btn');
    assert.ok(lockBtn, '指标栏右侧应渲染「锁排序」切换按钮');
    const getMoveBtns = () =>
      pDockEl
        .querySelectorAll('.stm-prompt-order-btn')
        .filter(btn => !btn.classList.contains('stm-prompt-copy-btn') && !btn.classList.contains('stm-prompt-bar-del-btn'));

    assert.equal(lockBtn.classList.contains('is-locked'), false);
    assert.equal(lockBtn.querySelectorAll('span').at(-1)?.textContent, '锁排序');
    assert.equal(pDockEl.querySelectorAll('.stm-prompt-drag-handle').length, 2, '默认未锁定时应保留拖拽把手');
    assert.equal(getMoveBtns().length, 4, '默认未锁定时应保留上下移按钮');

    // 点击锁排序 -> 持久化写入 store、隐藏拖拽把手与上下移键、条目开关与复制按钮保持可用
    lockBtn.click();
    assert.equal(store.get().presetOrderLocked, true);
    assert.equal(lockBtn.classList.contains('is-locked'), true);
    assert.equal(lockBtn.querySelectorAll('span').at(-1)?.textContent, '已锁序');
    assert.equal(pDockEl.querySelector('.stm-prompt-list')?.classList.contains('is-order-locked'), true);
    assert.equal(pDockEl.querySelectorAll('.stm-prompt-drag-handle').length, 0, '锁定排序后应隐藏全部拖拽把手防手机误触');
    assert.equal(getMoveBtns().length, 0, '锁定排序后应隐藏全部上下移按钮');
    assert.equal(pDockEl.querySelectorAll('.stm-prompt-copy-btn').length, 2, '锁定排序后应保留复制条目按钮');

    const toggles = pDockEl.querySelectorAll('.stm-prompt-toggle');
    assert.equal(toggles.length, 2, '锁定排序后不得影响条目开关渲染');
    toggles[1].click();
    assert.equal(oai.prompt_order[0].order[1].enabled, false, '锁定排序后仍应允许正常开关条目');

    // 再次点击解锁 -> 恢复拖拽把手与上下移键
    lockBtn.click();
    assert.equal(store.get().presetOrderLocked, false);
    assert.equal(lockBtn.classList.contains('is-locked'), false);
    assert.equal(pDockEl.querySelectorAll('.stm-prompt-drag-handle').length, 2, '解锁后应恢复拖拽把手');
    assert.equal(getMoveBtns().length, 4, '解锁后应恢复上下移按钮');
    pDock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.65 综合体验修复: 主题首尾空格保真+一键切回已绑、全屏弹窗兼容回退、模型框拉满宽与世界书长书名横滑', async () => {
  const {
    bindCurrentAppearanceToEntity,
    reapplyBoundAppearanceForEntity,
    selectHostThemeByName,
    syncAppearanceForActiveChat,
  } = await import('../src/modules/theme-binding.js');
  const { openFullscreenTextEditor } = await import('../src/core/fullscreen-text-modal.js');
  const { createApiDock } = await import('../src/modules/api-dock.js');
  const { createCharWorldDock } = await import('../src/modules/char-world-dock.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevJq = globalThis.jQuery;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = { innerWidth: 390, innerHeight: 844 };

  try {
    // 1. 主题绑定：空 #themes 返回 retryNeeded，带前后空格的主题名严格保真原 value 并正确触发 jQuery change
    const themesSel = doc.createElement('select');
    themesSel.id = 'themes';
    doc.body.append(themesSel);

    const ctx = {
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'guanyue.png', name: '沈清晏', data: {} }],
      chat: [],
      extensionSettings: { st_mate: {} },
      powerUserSettings: { theme: '默认浅月' },
      saveSettingsDebounced() {},
      getWorldInfoNames: () => ['这是一本非常非常长的现代都市异能设定世界书_v3'],
      loadWorldInfo: async () => ({ entries: {} }),
      worldInfoData: {},
      chatMetadata: {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const notReadyRes = selectHostThemeByName('观月', { getContext: () => ctx, doc });
    assert.equal(notReadyRes.ok, false);
    assert.equal(notReadyRes.reason, 'themes_not_ready');
    assert.equal(notReadyRes.retryNeeded, true);

    const optDefault = doc.createElement('option');
    optDefault.value = '默认浅月';
    optDefault.textContent = '默认浅月';
    optDefault.selected = true;
    const optMoon = doc.createElement('option');
    optMoon.value = ' 观月 ';
    optMoon.textContent = ' 观月 ';
    const optOther = doc.createElement('option');
    optOther.value = '夏日橘子';
    optOther.textContent = '夏日橘子';
    themesSel.append(optDefault, optMoon, optOther);
    themesSel.value = '默认浅月';

    const jqCalls = [];
    globalThis.jQuery = el => ({
      val(v) {
        if (arguments.length === 0) return el.value;
        const hit = [...(el.children || [])].find(o => o.value === v);
        el.value = hit ? hit.value : '';
        jqCalls.push({ op: 'val', arg: v, matched: Boolean(hit) });
        return this;
      },
      trigger(ev) {
        jqCalls.push({ op: 'trigger', ev, currentVal: el.value });
        return this;
      },
    });

    const swRes = selectHostThemeByName('观月', { getContext: () => ctx, doc });
    assert.equal(swRes.ok, true);
    assert.equal(themesSel.value, ' 观月 ', '不得对 option.value 做 trim 截断导致 jQuery .val() 失配');
    assert.equal(jqCalls[0]?.matched, true, 'jQuery .val() 必须精确命中含空格的原 option');
    assert.equal(jqCalls[1]?.currentVal, ' 观月 ', 'trigger(change) 时下拉选中值必须完整保真');

    // 绑定「观月」后用户手动切到「夏日橘子」-> Aa 抽屉与角色档案应出现「切回已绑」按钮，点击后立即切回「 观月 」
    bindCurrentAppearanceToEntity({
      getContext: () => ctx,
      store,
      doc,
      includeTheme: true,
      includeVibe: false,
    });
    ctx.powerUserSettings.theme = '夏日橘子';
    themesSel.value = '夏日橘子';

    const readerDock = createReaderDock({ getContext: () => ctx, store });
    readerDock.open();
    const readerEl = doc.getElementById('stm-reader-dock');
    const reapplyAaBtn = readerEl.querySelector('.stm-reader-reapply-btn');
    assert.ok(reapplyAaBtn, '当前主题与已绑主题不一致时，Aa 绑定条应亮出「切回已绑」按钮');

    const cwDock = createCharWorldDock({ getContext: () => ctx, store });
    cwDock.open('char');
    const cwEl = doc.getElementById('stm-char-world-dock');
    const reapplyCharBtn = cwEl.querySelector('.stm-cw-theme-reapply-btn');
    assert.ok(reapplyCharBtn, '角色档案绑定美化格在主题漂移时也应显示「切回已绑」按钮');

    reapplyAaBtn.click();
    assert.equal(themesSel.value, ' 观月 ', '点击「切回已绑」应强制切回绑定主题');
    assert.equal(
      readerEl.querySelector('.stm-reader-reapply-btn'),
      null,
      '切回一致后应自动收起「切回已绑」保持界面清爽',
    );

    // 2. 全屏弹窗：支持 initialValue 兼容回退，且 CSS 保持温和层级 20500 与旧版 WebView 尺寸回退
    const fsModal = openFullscreenTextEditor({
      doc,
      title: '测试正则全屏',
      initialValue: '<div>正则模板</div>',
    });
    assert.ok(fsModal && fsModal.textarea.value === '<div>正则模板</div>');
    fsModal.close();

    const css = fs.readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.ok(css.includes('z-index: 20500;'), '全屏编辑层应采用温和合理的 20500 层级，不滥用极端 z-index');
    assert.ok(
      css.includes('height: min(88vh, 840px);') && css.includes('height: min(88dvh, 840px);'),
      '全屏编辑弹窗应保留 vh 与 dvh 双重高度兼容回退',
    );
    assert.ok(
      css.includes('.stm-cw-active-books-strip') && css.includes('overflow-x: auto;'),
      '世界书生效胶囊栏应支持单行横向丝滑滚动',
    );

    // 3. API 面板：拉取模型按钮上提至标题栏右侧，输入行只留搜索框 + 星标以拉满模型名宽度
    ctx.chatCompletionSettings = {
      chat_completion_source: 'custom',
      custom_url: 'https://api.example.com/v1',
      custom_model: '[公益]google-ai-studio/gemini-3-pro-preview',
    };
    const apiDock = createApiDock({ getContext: () => ctx, store });
    apiDock.open();
    const apiEl = doc.getElementById('stm-api-dock');
    const headActions = apiEl.querySelector('.stm-model-head-actions');
    const comboRow = apiEl.querySelector('.stm-model-combo-row');
    assert.ok(headActions?.querySelector('.stm-pull-models-btn'), '「拉取模型」按钮应位于主对话模型标题栏右侧');
    assert.equal(comboRow?.querySelector('.stm-pull-models-btn'), null, '主对话模型输入行不得再被「拉取模型」挤压宽度');
    assert.equal(
      comboRow?.querySelector('.stm-model-combo-input')?.title,
      '[公益]google-ai-studio/gemini-3-pro-preview',
      '超长模型名应写入 title 便于完整悬停查看',
    );

    // 4. 世界书生效胶囊放入独立横滑轨道 .stm-cw-active-books-strip
    ctx.characters[0].data.extensions = { world: '这是一本非常非常长的现代都市异能设定世界书_v3' };
    cwDock.open('world');
    const strip = cwEl.querySelector('.stm-cw-active-books-strip');
    assert.ok(strip, '生效世界书胶囊应挂载在独立横向滑动容器内');
    assert.ok(strip.querySelector('.stm-cw-book-chip'), '横滑容器内应渲染生效世界书胶囊');

    // 额外验证 syncAppearanceForActiveChat 在 #themes 已就绪且主题漂移时可一键修复
    ctx.powerUserSettings.theme = '默认浅月';
    themesSel.value = '默认浅月';
    const syncRes = syncAppearanceForActiveChat({ getContext: () => ctx, store, doc });
    assert.equal(syncRes.mode, 'bound');
    assert.equal(syncRes.themeChanged, true);
    assert.equal(themesSel.value, ' 观月 ');
    const reapplyRes = reapplyBoundAppearanceForEntity({ getContext: () => ctx, store, doc });
    assert.equal(reapplyRes.ok, true);

    readerDock.destroy();
    cwDock.destroy();
    apiDock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.jQuery = prevJq;
  }
});

test('v0.9.66 ST-iPhonie pointer-events:none floating orb & compact transparent decorative top-bar alignment: 适配小手机悬浮球收纳与漫画蕾丝系低字号透明顶栏防留白', async () => {
  const { createFloatCapsule, discoverWildFloatingWidgets } = await import('../src/shell/float-capsule.js');
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevComputed = globalThis.getComputedStyle;
  const prevRO = globalThis.ResizeObserver;

  try {
    // 1. ST-iPhonie (#sttts-floating)：外层 58×58 fixed 且 pointer-events:none，内层 .float > button.orb 为 relative + pointer-events:auto
    const { doc } = createMiniDomHarness();
    const win = {
      innerWidth: 390,
      innerHeight: 844,
      document: doc,
      addEventListener() {},
      removeEventListener() {},
      requestAnimationFrame: fn => setTimeout(fn, 0),
      cancelAnimationFrame: id => clearTimeout(id),
    };
    globalThis.document = doc;
    globalThis.window = win;

    const iphonieHost = doc.createElement('div');
    iphonieHost.id = 'sttts-floating';
    iphonieHost.setAttribute('aria-label', 'ST-iPhonie');
    iphonieHost.style.position = 'fixed';
    iphonieHost.style.width = '58px';
    iphonieHost.style.height = '58px';
    iphonieHost.style.pointerEvents = 'none';
    iphonieHost.offsetWidth = 58;
    iphonieHost.offsetHeight = 58;
    iphonieHost.getBoundingClientRect = () => ({
      left: 324,
      top: 420,
      right: 382,
      bottom: 478,
      width: iphonieHost.dataset.stmClutterHidden === '1' ? 0 : 58,
      height: iphonieHost.dataset.stmClutterHidden === '1' ? 0 : 58,
    });

    const floatBox = doc.createElement('div');
    floatBox.className = 'float';
    floatBox.style.position = 'relative';
    floatBox.style.pointerEvents = 'auto';
    floatBox.offsetWidth = 58;
    floatBox.offsetHeight = 58;

    let phoneOpened = 0;
    const orbBtn = doc.createElement('button');
    orbBtn.type = 'button';
    orbBtn.className = 'orb';
    orbBtn.setAttribute('aria-label', '打开小手机，可拖动');
    orbBtn.style.position = 'relative';
    orbBtn.style.pointerEvents = 'auto';
    orbBtn.offsetWidth = 58;
    orbBtn.offsetHeight = 58;
    orbBtn.addEventListener('click', () => {
      phoneOpened += 1;
    });

    floatBox.append(orbBtn);
    iphonieHost.append(floatBox);
    doc.body.append(iphonieHost);

    // 额外挂一个全屏 390×844 pointer-events:none 透明壳，内部放相对定位按钮 -> 必须严格拒绝，绝不误吞全屏容器
    const fullscreenShell = doc.createElement('div');
    fullscreenShell.id = 'fake-fullscreen-overlay';
    fullscreenShell.style.position = 'fixed';
    fullscreenShell.style.pointerEvents = 'none';
    fullscreenShell.offsetWidth = 390;
    fullscreenShell.offsetHeight = 844;
    fullscreenShell.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: 390,
      bottom: 844,
      width: 390,
      height: 844,
    });
    const innerRelBtn = doc.createElement('button');
    innerRelBtn.style.position = 'relative';
    innerRelBtn.style.pointerEvents = 'auto';
    innerRelBtn.offsetWidth = 40;
    innerRelBtn.offsetHeight = 40;
    fullscreenShell.append(innerRelBtn);
    doc.body.append(fullscreenShell);

    win.getComputedStyle = node => {
      if (node === iphonieHost) {
        return {
          display: iphonieHost.dataset.stmClutterHidden === '1' ? 'none' : 'block',
          visibility: 'visible',
          opacity: '1',
          position: 'fixed',
          pointerEvents: 'none',
        };
      }
      if (node === floatBox) {
        return {
          display: 'grid',
          visibility: 'visible',
          opacity: '1',
          position: 'relative',
          pointerEvents: floatBox.style.pointerEvents || 'auto',
        };
      }
      if (node === orbBtn) {
        return {
          display: 'grid',
          visibility: 'visible',
          opacity: '1',
          position: 'relative',
          pointerEvents: 'auto',
        };
      }
      if (node === fullscreenShell) {
        return {
          display: 'block',
          visibility: 'visible',
          opacity: '1',
          position: 'fixed',
          pointerEvents: 'none',
        };
      }
      return {
        display: 'block',
        visibility: 'visible',
        opacity: '1',
        position: node?.style?.position || 'static',
        pointerEvents: node?.style?.pointerEvents || 'auto',
      };
    };
    globalThis.getComputedStyle = win.getComputedStyle;

    // 1a. 正常展开态 (rest) 可发现且透传内层 button.orb
    const foundRest = discoverWildFloatingWidgets(doc, win);
    assert.equal(foundRest.length, 1, '应精准发现 #sttts-floating 且忽略全屏 pointer-events:none 蒙层');
    assert.equal(foundRest[0].key, 'id:sttts-floating');
    assert.equal(foundRest[0].node, iphonieHost);
    assert.equal(foundRest[0].triggerEl, orbBtn, 'triggerEl 必须指向内层可点击 button.orb');

    // 1b. 贴边折叠态 (docked)：.float 也设为 pointer-events:none，仅 button.orb 可点 -> 依然可发现
    floatBox.style.pointerEvents = 'none';
    const foundDocked = discoverWildFloatingWidgets(doc, win);
    assert.equal(foundDocked.length, 1, '贴边折叠态 (.float pointer-events:none) 下同样应发现 #sttts-floating');
    assert.equal(foundDocked[0].triggerEl, orbBtn);

    // 1c. 在伴侣悬浮球内真实吸纳并点击唤起小手机
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    doc.body.append(chatEl);
    const capCtx = {
      characterId: 0,
      characters: [{ name: '测试角色', avatar: 'phone.png' }],
      extensionSettings: {
        st_mate: {
          shellEnabled: true,
          floatCapsuleEnabled: true,
        },
      },
      saveSettingsDebounced() {},
    };
    const capStore = createSettingsStore({ getContext: () => capCtx });
    capStore.hydrate();
    const capsule = createFloatCapsule({
      root: win,
      getContext: () => capCtx,
      store: capStore,
      isHomeCloaked: () => false,
    });
    capsule.refresh();
    const capNode = doc.getElementById('stm-float-capsule');
    assert.ok(capNode, '伴侣悬浮球应挂载');
    capNode.querySelector('.stm-float-bag')?.click();
    const absorbBtn = capNode.querySelector('.stm-float-absorb-btn');
    assert.ok(absorbBtn, '收纳面板应展示可吸纳的 ST-iPhonie 悬浮球');
    assert.ok(/小手机/.test(absorbBtn.title || ''), '吸纳入口应识别出小手机名称');
    absorbBtn.click();
    assert.equal(iphonieHost.dataset.stmClutterHidden, '1', '吸纳后外层 #sttts-floating 应被收起隐藏');
    const tuckedItem = capNode.querySelector('.stm-float-pop-item');
    assert.ok(tuckedItem, '收纳面板应渲染已收纳的小手机入口');
    tuckedItem.click();
    assert.equal(phoneOpened, 1, '点击伴侣悬浮球内的小手机入口应精准触发 button.orb 打开小手机');
    capsule.destroy();

    // 2. 漫画蕾丝系原版顶栏：#top-bar 透明 height:100px + font_scale:0.76 使 #top-settings-holder 高 27px (<28px)
    const { doc: doc2 } = createMiniDomHarness();
    const win2 = {
      innerWidth: 360,
      innerHeight: 800,
      document: doc2,
      addEventListener() {},
      removeEventListener() {},
    };
    globalThis.document = doc2;
    globalThis.window = win2;

    const observedNodes = [];
    const roCallbacks = [];
    globalThis.ResizeObserver = class MockRO {
      constructor(cb) {
        roCallbacks.push(cb);
      }
      observe(node) {
        observedNodes.push(node);
      }
      disconnect() {}
    };

    let holderHeight = 27;
    const topBar = doc2.createElement('div');
    topBar.id = 'top-bar';
    topBar.getBoundingClientRect = () => ({
      top: 0,
      bottom: 100,
      left: 0,
      right: 360,
      width: 360,
      height: 100,
    });
    const holder = doc2.createElement('div');
    holder.id = 'top-settings-holder';
    holder.getBoundingClientRect = () => ({
      top: 0,
      bottom: holderHeight,
      left: 0,
      right: 360,
      width: 360,
      height: holderHeight,
    });
    doc2.body.append(topBar, holder);

    win2.getComputedStyle = node =>
      node === topBar
        ? {
            display: 'block',
            visibility: 'visible',
            opacity: '1',
            backgroundColor: 'rgba(0, 0, 0, 0)',
            backgroundImage: 'none',
            borderBottomWidth: '0px',
          }
        : {
            display: 'flex',
            visibility: 'visible',
            opacity: '1',
            backgroundColor: 'rgba(0, 0, 0, 0)',
            backgroundImage: 'none',
            borderBottomWidth: '0px',
          };
    globalThis.getComputedStyle = win2.getComputedStyle;

    const barCtx = {
      extensionSettings: { st_mate: { topbarMode: 'native' } },
      characterId: undefined,
      groupId: null,
      characters: [],
      saveSettingsDebounced() {},
    };
    const barStore = createSettingsStore({ getContext: () => barCtx });
    barStore.hydrate();
    const topbar = createTopbar({
      getContext: () => barCtx,
      store: barStore,
      moduleBridge: { getRegisteredHandle: () => null },
    });
    topbar.refresh();

    assert.equal(
      doc2.documentElement.style.getPropertyValue('--stm-native-bar-height'),
      '27px',
      '紧凑顶栏自身高度应正确记录 27px',
    );
    assert.equal(
      doc2.documentElement.style.getPropertyValue('--stm-native-bar-offset'),
      '27px',
      '透明超高装饰 #top-bar (100px) 不得拉大 --stm-native-bar-offset，必须贴齐 27px',
    );
    assert.equal(
      doc2.documentElement.style.getPropertyValue('--stm-native-drawer-top'),
      '27px',
      '低字号缩放顶栏 27px (<旧 28px 下限) 必须正常写入 --stm-native-drawer-top，杜绝抽屉掉到 100px 空出大块空白',
    );
    assert.ok(
      observedNodes.includes(holder),
      'ResizeObserver 应同时监听 #top-settings-holder，切美化改变顶栏高度时即时贴齐',
    );

    // 切换成正常 42px 主题后触发 ResizeObserver，应即时更新
    holderHeight = 42;
    for (const cb of roCallbacks) cb();
    assert.equal(doc2.documentElement.style.getPropertyValue('--stm-native-bar-offset'), '42px');
    assert.equal(doc2.documentElement.style.getPropertyValue('--stm-native-drawer-top'), '42px');

    // 纯享阅读态下滑藏顶栏时，不得把半途动画高度污染进变量
    doc2.body.classList.add('stm-pure-reading');
    holderHeight = 18;
    for (const cb of roCallbacks) cb();
    assert.equal(
      doc2.documentElement.style.getPropertyValue('--stm-native-drawer-top'),
      '42px',
      '纯享阅读隐藏顶栏期间不得覆写已测得的原版顶栏高度',
    );
    topbar.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.getComputedStyle = prevComputed;
    globalThis.ResizeObserver = prevRO;
  }
});

test('v0.9.67 same-entity CHAT_CHANGED preset sync guard, raw/NFD preset save memory sync & clickable manual save button', async () => {
  // 1) 同角色内 reloadCurrentChat() 触发 CHAT_CHANGED 不得强制弹回绑定预设；真正进卡/切卡/回首页后重进正常触发
  assert.deepEqual(
    evaluateChatChangedPresetSync({ prevEntityKey: '', nextEntityKey: 'char:alice.png' }),
    { shouldSync: true, sameEntity: false, nextEntityKey: 'char:alice.png' },
    '从首页进入角色应触发绑定预设同步',
  );
  assert.deepEqual(
    evaluateChatChangedPresetSync({ prevEntityKey: 'char:alice.png', nextEntityKey: 'char:alice.png' }),
    { shouldSync: false, sameEntity: true, nextEntityKey: 'char:alice.png' },
    '同角色内重载 CHAT_CHANGED（如带内嵌正则/酒馆助手脚本的预设触发 reloadCurrentChat）绝不能弹回绑定预设',
  );
  assert.deepEqual(
    evaluateChatChangedPresetSync({ prevEntityKey: 'char:alice.png', nextEntityKey: 'char:bob.png' }),
    { shouldSync: true, sameEntity: false, nextEntityKey: 'char:bob.png' },
    '切换到另一张角色卡应正常套用新卡绑定预设',
  );
  assert.deepEqual(
    evaluateChatChangedPresetSync({ prevEntityKey: 'char:bob.png', nextEntityKey: '' }),
    { shouldSync: false, sameEntity: false, nextEntityKey: '' },
    '退回书架/首页应清空实体键且不触发预设同步',
  );

  // 2) 带前后空白、Emoji 或 iOS/macOS Unicode NFD 差异的预设名：落盘保留原始键名且原位同步 openai_settings[idx]
  const rawEmojiName = ' 💓User的秘密日记💓20261202 ';
  const rawNfdName = 'Cafe\u0301 预设';
  const cleanNfcName = 'Caf\u00e9 预设';

  const preset0 = {
    temperature: 1.0,
    prompts: [{ identifier: 'p1', name: '条目一', role: 'system', content: 'old' }],
    prompt_order: [{ character_id: 100001, order: [{ identifier: 'p1', enabled: true }] }],
    extensions: { customTag: 'keep-me' },
  };
  const preset1 = {
    temperature: 0.9,
    prompts: [{ identifier: 'p2', name: '条目二', role: 'system', content: 'nfd' }],
    prompt_order: [{ character_id: 100001, order: [{ identifier: 'p2', enabled: false }] }],
  };
  const openai_settings = [preset0, preset1];
  const openai_setting_names = {
    [rawEmojiName]: 0,
    [rawNfdName]: 1,
  };

  assert.deepEqual(
    resolveHostPresetStorageMatch('💓User的秘密日记💓20261202', {
      presetNames: openai_setting_names,
      presets: openai_settings,
    }),
    { matched: true, storageKey: rawEmojiName, index: 0 },
  );
  assert.deepEqual(
    resolveHostPresetStorageMatch(cleanNfcName, {
      presetNames: openai_setting_names,
      presets: openai_settings,
    }),
    { matched: true, storageKey: rawNfdName, index: 1 },
  );

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  const { doc } = createMiniDomHarness();
  const win = {
    document: doc,
    innerWidth: 390,
    innerHeight: 844,
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.document = doc;
  globalThis.window = win;

  const savedRequests = [];
  const mockFetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    savedRequests.push(body);
    return {
      ok: true,
      status: 200,
      async json() {
        return { name: body.name };
      },
    };
  };
  globalThis.fetch = mockFetch;

  try {
    const selectEl = doc.createElement('select');
    selectEl.id = 'settings_preset_openai';
    const opt0 = doc.createElement('option');
    opt0.value = '0';
    opt0.textContent = rawEmojiName;
    opt0.selected = true;
    const opt1 = doc.createElement('option');
    opt1.value = '1';
    opt1.textContent = rawNfdName;
    selectEl.append(opt0, opt1);
    selectEl.selectedIndex = 0;
    selectEl.value = '0';
    doc.body.append(selectEl);

    const pm = {
      apiId: 'openai',
      select: [selectEl],
      getPresetList: () => ({ presets: openai_settings, preset_names: openai_setting_names }),
      getAllPresets: () => [rawEmojiName, rawNfdName],
      getSelectedPreset: () => '0',
      getSelectedPresetName: () => rawEmojiName,
      getCompletionPresetByName: name =>
        openai_setting_names[name] !== undefined ? openai_settings[openai_setting_names[name]] : undefined,
    };

    const oaiSettings = {
      preset_settings_openai: rawEmojiName,
      temp_openai: 1.0,
      openai_max_context: 128000,
      openai_max_tokens: 4096,
      prompts: [{ identifier: 'p1', name: '条目一', role: 'system', content: 'old' }],
      prompt_order: [
        { character_id: 100001, order: [{ identifier: 'p1', enabled: true }] },
        { character_id: 100001, order: [{ identifier: 'p1', enabled: true }] },
      ],
      extensions: { customTag: 'keep-me' },
    };

    const ctx = {
      extensionSettings: {},
      chatCompletionSettings: oaiSettings,
      getPresetManager: () => pm,
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
      characters: [{ name: 'Alice', avatar: 'alice.png' }],
      characterId: 0,
      groupId: null,
    };

    // 重复 character_id:100001 槽位同步测试
    const toggledVal = togglePromptEntryEnabled(oaiSettings, 'p1');
    assert.equal(toggledVal, false);
    assert.equal(oaiSettings.prompt_order[0].order[0].enabled, false);
    assert.equal(oaiSettings.prompt_order[1].order[0].enabled, false, '重复 100001 槽位应一并同步');

    // 直接保存 NFC 名称，应命中 NFD 键原位更新 openai_settings[1] 且不新增重复项
    const nfcRes = await saveHostPreset(
      cleanNfcName,
      { ...preset1, prompt_order: [{ character_id: 100001, order: [{ identifier: 'p2', enabled: true }] }] },
      { getContext: () => ctx, fetchImpl: mockFetch, doc },
    );
    assert.equal(nfcRes.ok, true);
    assert.equal(savedRequests[0].name, rawNfdName, '保存 NFD 预设时必须传回宿主原始键名，防磁盘冒出重复文件');
    assert.equal(openai_settings.length, 2, '不得向 openai_settings 追加重复条目');
    assert.equal(openai_settings[1].prompt_order[0].order[0].enabled, true, 'openai_settings[1] 内存必须原位更新');

    // 3) 预设馆顶部可点击「保存」按钮：点一下立即落盘并原位刷新 openai_settings[0]
    const { createPresetDock } = await import('../src/modules/preset-dock.js');
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({ shellEnabled: true });

    const dock = createPresetDock({ getContext: () => ctx, store });
    dock.open();

    const dockNode = doc.getElementById('stm-preset-dock');
    const saveBtn = dockNode?.querySelector('.stm-preset-save-btn');
    assert.ok(saveBtn, '预设馆顶栏右侧应渲染可点击的手动保存按钮 .stm-preset-save-btn');
    assert.equal(String(saveBtn.tagName).toUpperCase(), 'BUTTON', '保存入口必须是真实 <button> 元素');

    // 在界面里把 p1 切回 true 后立刻点手动保存按钮（不等防抖定时器）
    const promptToggle = dockNode.querySelector('.stm-prompt-toggle');
    assert.ok(promptToggle, '应渲染条目开关');
    promptToggle.click();
    assert.equal(oaiSettings.prompt_order[0].order[0].enabled, true);

    savedRequests.length = 0;
    saveBtn.click();
    await new Promise(r => setTimeout(r, 30));

    assert.equal(savedRequests.length, 1, '点击手动保存按钮应立即发出 1 次 /api/presets/save 请求');
    assert.equal(savedRequests[0].name, rawEmojiName, '手动保存带前后空白与 Emoji 的预设名必须精准覆写原文件');
    assert.equal(
      openai_settings[0].prompt_order[0].order[0].enabled,
      true,
      '手动保存后宿主 openai_settings[0] 内存副本必须同步为最新开关状态',
    );
    assert.equal(openai_settings.length, 2, '原位同步不得导致 openai_settings 数组膨胀');

    // 已保存状态下再次主动点击保存按钮，依然可执行一次显式落盘给玩家确定反馈
    saveBtn.click();
    await new Promise(r => setTimeout(r, 30));
    assert.equal(savedRequests.length, 2, '空闲/已保存状态下再次点击保存按钮也应立即落盘');

    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
  }
});

test('v0.9.68 bookshelf directOpenLatest toggle in settings subview & yantai-bookshelf minVersion 1.5.10', async () => {
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');
  const { COMPANION_PLUGINS } = await import('../src/core/suite-guard.js');

  const bsMeta = COMPANION_PLUGINS.find(c => c.moduleKey === 'bookshelf');
  assert.equal(bsMeta?.minVersion, '1.5.10', '配套角色书架最低版本水位线应同步升至 1.5.10');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc } = createMiniDomHarness();
  const win = {
    document: doc,
    innerWidth: 390,
    innerHeight: 844,
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.document = doc;
  globalThis.window = win;

  try {
    const ctx = {
      extensionSettings: { jingdu_bookshelf: { appearance: {} } },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({ shellEnabled: true });

    let liveAppearance = { directOpenLatest: false };
    const appliedPatches = [];
    const moduleBridge = {
      getRegisteredHandle(id) {
        if (id !== 'yantai-bookshelf') return null;
        return {
          getAppearance: () => ({ ...liveAppearance }),
          updateAppearance: patch => {
            appliedPatches.push(patch);
            liveAppearance = patch === null ? { directOpenLatest: false } : { ...liveAppearance, ...patch };
          },
        };
      },
    };

    const dialog = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge,
      stmVersion: '0.9.68',
    });
    dialog.open('bookshelf');

    const dlgEl = doc.getElementById('stm-settings-dialog');
    const row = dlgEl
      ?.querySelectorAll('.stm-switch-card')
      .find(card => card.querySelector('.stm-switch-title')?.textContent === '点击卡片直接进入最新存档');
    assert.ok(row, '角色书架设置子页应渲染「点击卡片直接进入最新存档」开关');

    const input = row.querySelector('.stm-switch-input');
    assert.equal(input?.checked, false, '默认应关闭，保持原有存档列表弹窗行为');

    input.checked = true;
    input.dispatchEvent({ type: 'change', target: input });
    assert.deepEqual(appliedPatches[0], { directOpenLatest: true }, '勾选后应即时透传 directOpenLatest:true 给书架');
    assert.equal(liveAppearance.directOpenLatest, true);

    const resetBtn = dlgEl.querySelector('.stm-bs-reset-btn');
    assert.ok(resetBtn, '修改开关后顶栏应出现「恢复默认」按钮');
    resetBtn.click();
    assert.equal(appliedPatches[1], null, '点击恢复默认应传 null 重置书架设置');
    assert.equal(liveAppearance.directOpenLatest, false);

    dialog.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.69 iOS stitch anti-close & in-place selection, API natural name sort & TT theme import memory sync', async () => {
  // 1) API 站子自然名称排序 (00 / 01 / 02 / 10 / A-Z)
  const rawStations = [
    { id: 's1', name: '10 备用站' },
    { id: 's2', name: '02 公益站' },
    { id: 's3', name: 'B 通道' },
    { id: 's4', name: '00 主力站' },
    { id: 's5', name: '01 新建主力' },
  ];
  assert.deepEqual(
    sortApiStationsList(rawStations, 'default').map(s => s.id),
    ['s1', 's2', 's3', 's4', 's5'],
    'default 模式必须原样保留导入/新建顺序',
  );
  assert.deepEqual(
    sortApiStationsList(rawStations, 'name').map(s => s.name),
    ['00 主力站', '01 新建主力', '02 公益站', '10 备用站', 'B 通道'],
    'name 模式必须按 00/01/02/10/A-Z 自然顺序排序',
  );

  // 2) 预设馆缝合面板：勾选条目原地更新不重建底部 <select>，且 iOS 下拉切换 360ms 内与脱离 DOM 的 pointerdown 绝不误关面板
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  const { doc } = createMiniDomHarness();
  const win = {
    document: doc,
    innerWidth: 390,
    innerHeight: 844,
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      return { name: '预设A' };
    },
  });

  try {
    const selectEl = doc.createElement('select');
    selectEl.id = 'settings_preset_openai';
    const optA = doc.createElement('option');
    optA.value = '0';
    optA.textContent = '预设A';
    optA.selected = true;
    const optB = doc.createElement('option');
    optB.value = '1';
    optB.textContent = '预设B';
    selectEl.append(optA, optB);
    selectEl.selectedIndex = 0;
    selectEl.value = '0';
    doc.body.append(selectEl);

    const presetA = {
      temperature: 1.0,
      prompts: [{ identifier: 'a1', name: 'A条目', role: 'system', content: 'A' }],
      prompt_order: [{ character_id: 100001, order: [{ identifier: 'a1', enabled: true }] }],
    };
    const presetB = {
      temperature: 1.0,
      prompts: [
        { identifier: 'b1', name: 'B条目一', role: 'system', content: 'B1' },
        { identifier: 'b2', name: 'B条目二', role: 'system', content: 'B2' },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'b1', enabled: true },
            { identifier: 'b2', enabled: true },
          ],
        },
      ],
    };
    const presets = [presetA, presetB];
    const preset_names = { 预设A: 0, 预设B: 1 };
    const pm = {
      apiId: 'openai',
      select: [selectEl],
      getPresetList: () => ({ presets, preset_names }),
      getAllPresets: () => ['预设A', '预设B'],
      getSelectedPreset: () => '0',
      getSelectedPresetName: () => '预设A',
      getCompletionPresetByName: name => presets[preset_names[name]],
    };
    const ctx = {
      extensionSettings: {},
      chatCompletionSettings: {
        preset_settings_openai: '预设A',
        temp_openai: 1.0,
        openai_max_context: 128000,
        openai_max_tokens: 4096,
        prompts: structuredClone(presetA.prompts),
        prompt_order: structuredClone(presetA.prompt_order),
      },
      getPresetManager: () => pm,
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
      characters: [{ name: 'Alice', avatar: 'alice.png' }],
      characterId: 0,
      groupId: null,
    };

    const { createPresetDock } = await import('../src/modules/preset-dock.js');
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({ shellEnabled: true });

    const dock = createPresetDock({ getContext: () => ctx, store });
    dock.open();

    const dockNode = doc.getElementById('stm-preset-dock');
    const stitchToggleBtn = dockNode?.querySelector('.stm-stitch-head-btn');
    assert.ok(stitchToggleBtn, '应渲染「对比 / 缝合」切换按钮');
    stitchToggleBtn.click();

    const placeSelectBefore = dockNode.querySelector('.stm-stitch-opt-select');
    const listHost = dockNode.querySelector('.stm-stitch-list');
    assert.ok(placeSelectBefore && listHost, '缝合面板应渲染列表与底部插入位置下拉框');
    listHost.scrollTop = 180;

    // 勾选第一条来源条目：底部 <select> 必须原地保留不拆建，listHost.scrollTop 不归零
    const firstCheck = listHost.querySelector('.stm-preset-batch-check');
    assert.ok(firstCheck);
    firstCheck.click();
    assert.equal(
      dockNode.querySelector('.stm-stitch-opt-select'),
      placeSelectBefore,
      '勾选缝合条目时不得销毁重建底部插入下拉框',
    );
    assert.equal(listHost.scrollTop, 180, '勾选缝合条目时列表滚动位不得回顶');

    // 模拟 iOS 下拉框刚交互后 360ms 内触发外部飘移 pointerdown，预设馆必须保持打开不跳回正文
    const chatBackdrop = doc.createElement('div');
    chatBackdrop.id = 'chat';
    doc.body.append(chatBackdrop);
    doc.dispatchEvent({ type: 'pointerdown', target: chatBackdrop });
    assert.equal(dock.isOpen(), true, '刚勾选/操作下拉框后的防误触保护窗内外部飘移 pointerdown 不得误关预设馆');

    // 模拟已脱离 DOM 节点的 pointerdown，也绝不得误关预设馆
    await new Promise(r => setTimeout(r, 380));
    const detachedNode = doc.createElement('span');
    assert.equal(detachedNode.isConnected, false);
    doc.dispatchEvent({ type: 'pointerdown', target: detachedNode });
    assert.equal(dock.isOpen(), true, '已脱离 DOM 的事件目标不得误关预设馆');

    // 点击「缝入当前预设 (1 条)」正常把条目写入当前预设
    const applyBtn = dockNode.querySelector('.stm-stitch-apply-btn');
    assert.ok(applyBtn && !applyBtn.disabled);
    applyBtn.click();
    assert.ok(
      ctx.chatCompletionSettings.prompts.some(p => p.name === 'B条目一'),
      '缝入后当前预设应包含所选条目',
    );
    assert.equal(dock.isOpen(), true, '完成缝入后预设馆应保持打开');

    // 3) smart-importer 在新主题导入激活时同步触发 #ui-preset-update-button 写入宿主内存 themes[]
    const { importThemeObjectToHost } = await import('../src/modules/smart-importer.js');
    const themeSel = doc.createElement('select');
    themeSel.id = 'themes';
    let updateBtnClicked = 0;
    const updateBtn = doc.createElement('button');
    updateBtn.id = 'ui-preset-update-button';
    updateBtn.addEventListener('click', () => {
      updateBtnClicked += 1;
    });
    doc.body.append(themeSel, updateBtn);

    const mockPuMod = { power_user: {}, applyPowerUserSettings() {} };
    const impRes = await importThemeObjectToHost(
      { name: '新测试美化', custom_css: 'body { color: #eee; }' },
      '新测试美化',
      {
        getContext: () => ({ powerUserSettings: mockPuMod.power_user, saveSettingsDebounced() {} }),
        fetchImpl: async () => ({ ok: true, status: 200 }),
        doc,
        powerUserModule: mockPuMod,
        activate: true,
      },
    );
    assert.equal(impRes.ok, true);
    assert.equal(updateBtnClicked, 1, '新导入美化激活后应同步写入宿主内存 themes[]，无需刷新即可切回');

    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
  }
});

test('v0.9.70 worldbook favorites (star/filter/section/jump) & entry sorting (order ↑/↓, title, enabled, position)', async () => {
  // 1) 纯数据：收藏切换 + 删书清理 + 六种条目排序
  const fav1 = toggleFavoriteWorldBook({}, '古风设定集');
  assert.equal(fav1.favorited, true);
  assert.deepEqual(fav1.worldStudio.favoriteBooks, ['古风设定集']);
  const fav2 = toggleFavoriteWorldBook(fav1.worldStudio, '现代都市设定');
  assert.deepEqual(fav2.worldStudio.favoriteBooks, ['古风设定集', '现代都市设定']);
  const fav3 = toggleFavoriteWorldBook(fav2.worldStudio, '古风设定集');
  assert.equal(fav3.favorited, false);
  assert.deepEqual(fav3.worldStudio.favoriteBooks, ['现代都市设定']);
  const cleaned = cleanupDeletedWorldBookFavorites(fav2.worldStudio, ['古风设定集']);
  assert.deepEqual(cleaned.favoriteBooks, ['现代都市设定']);

  const sampleEntries = [
    { uid: 1, displayTitle: '02 地点', order: 200, enabled: false, position: 4, depth: 6 },
    { uid: 2, displayTitle: '10 人物', order: 50, enabled: true, position: 0, depth: 4 },
    { uid: 3, displayTitle: '01 规则', order: 100, enabled: true, position: 4, depth: 2 },
  ];
  assert.deepEqual(
    sortWorldInfoEntries(sampleEntries, 'default').map(e => e.uid),
    [1, 2, 3],
    '默认顺序保持原样',
  );
  assert.deepEqual(
    sortWorldInfoEntries(sampleEntries, 'order_asc').map(e => e.uid),
    [2, 3, 1],
    '顺序 ↑ 应按 order 从小到大排列',
  );
  assert.deepEqual(
    sortWorldInfoEntries(sampleEntries, 'order_desc').map(e => e.uid),
    [1, 3, 2],
    '顺序 ↓ 应按 order 从大到小排列',
  );
  assert.deepEqual(
    sortWorldInfoEntries(sampleEntries, 'title_asc').map(e => e.uid),
    [3, 1, 2],
    '名称 A-Z 应支持 01/02/10 自然排序',
  );
  assert.deepEqual(
    sortWorldInfoEntries(sampleEntries, 'enabled_first').map(e => e.uid),
    [2, 3, 1],
    '已启优先应将开启条目置顶并按顺序 ↑ 排列',
  );
  assert.deepEqual(
    sortWorldInfoEntries(sampleEntries, 'position').map(e => e.uid),
    [2, 3, 1],
    '位置/深度应先按 position 再按 @D 深度由浅入深排列',
  );

  // 2) UI 端到端：世界书库点星标收藏 + 「仅看收藏」筛选 + 切换「顺序 ↑ / 顺序 ↓」重排渲染条目
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  const { doc } = createMiniDomHarness();
  const win = {
    document: doc,
    innerWidth: 390,
    innerHeight: 844,
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.document = doc;
  globalThis.window = win;

  const bookData = {
    entries: {
      0: { uid: 0, comment: '尾条', key: ['k0'], content: 'c0', order: 300, disable: false, constant: true, position: 0, depth: 4, displayIndex: 0 },
      1: { uid: 1, comment: '首条', key: ['k1'], content: 'c1', order: 10, disable: false, constant: true, position: 0, depth: 4, displayIndex: 1 },
      2: { uid: 2, comment: '中条', key: ['k2'], content: 'c2', order: 100, disable: true, constant: false, position: 0, depth: 4, displayIndex: 2 },
    },
  };
  globalThis.fetch = async url => {
    if (String(url).includes('worldinfo/get')) {
      return { ok: true, status: 200, async json() { return structuredClone(bookData); } };
    }
    return { ok: true, status: 200, async json() { return {}; } };
  };

  try {
    const worldSel = doc.createElement('select');
    worldSel.id = 'world_info';
    for (const [idx, name] of ['主世界书', '常用灵感库', '普通备忘'].entries()) {
      const opt = doc.createElement('option');
      opt.value = String(idx);
      opt.textContent = name;
      if (idx === 0) opt.selected = true;
      worldSel.append(opt);
    }
    doc.body.append(worldSel);

    const ctx = {
      extensionSettings: {},
      chatCompletionSettings: { prompts: [], prompt_order: [] },
      characters: [{ name: 'Alice', avatar: 'alice.png', data: { extensions: { world: '主世界书' } } }],
      characterId: 0,
      groupId: null,
      chatMetadata: {},
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({ shellEnabled: true });

    const dock = createCharWorldDock({ getContext: () => ctx, store });
    dock.open('world');
    await new Promise(r => setTimeout(r, 40));

    const dockNode = doc.getElementById('stm-char-world-dock');
    assert.ok(dockNode, '世界书面板应挂载');

    // 展开全部世界书库并收藏「常用灵感库」
    const libBtn = dockNode
      .querySelectorAll('button')
      .find(b => String(b.title || '').includes('展开全部世界书库'));
    assert.ok(libBtn, '应有全部世界书库展开按钮');
    libBtn.click();

    const favBtns = dockNode.querySelectorAll('.stm-cw-lib-fav-btn');
    assert.equal(favBtns.length, 3, '每本世界书行都应渲染星标收藏按钮');
    const targetFavBtn = favBtns.find(b => String(b.title || '').includes('常用灵感库'));
    assert.ok(targetFavBtn);
    targetFavBtn.click();

    assert.deepEqual(store.get().worldStudio.favoriteBooks, ['常用灵感库'], '点击星标应持久化写入 worldStudio.favoriteBooks');

    // 校验书库内出现「★ 已收藏」分区且顶部「收藏」筛选生效
    const sectionHeads = dockNode.querySelectorAll('.stm-cw-lib-section-head').map(n => n.textContent);
    assert.ok(sectionHeads.some(t => t.includes('★ 已收藏')), '已收藏世界书应独立分区置顶展示');

    const favFilterBtn = dockNode.querySelector('.stm-cw-lib-fav-filter');
    assert.ok(favFilterBtn && !favFilterBtn.hidden, '存在收藏书时应显示顶部收藏筛选按钮');
    favFilterBtn.click();
    assert.equal(dockNode.querySelectorAll('.stm-cw-lib-row').length, 1, '开启仅看收藏后只展示已收藏的 1 本书');

    // 校验世界书条目排序下拉：切换到 order_asc (顺序 ↑) 后，order=10 的「首条」应排在最前
    const sortSel = dockNode.querySelector('.stm-wi-sort-select');
    assert.ok(sortSel, '条目筛选栏应渲染排序下拉框 .stm-wi-sort-select');
    sortSel.value = 'order_asc';
    sortSel.dispatchEvent({ type: 'change', target: sortSel });
    assert.equal(store.get().worldStudio.entrySortMode, 'order_asc', '排序模式应持久化写入 worldStudio.entrySortMode');

    const renderedTitlesAsc = dockNode.querySelectorAll('.stm-wi-entry-title').map(n => n.textContent);
    assert.deepEqual(renderedTitlesAsc, ['首条', '中条', '尾条'], '切换顺序 ↑ 后条目卡片必须按 order 10 -> 100 -> 300 排列');

    const sortSelAfter = dockNode.querySelector('.stm-wi-sort-select');
    sortSelAfter.value = 'order_desc';
    sortSelAfter.dispatchEvent({ type: 'change', target: sortSelAfter });
    const renderedTitlesDesc = dockNode.querySelectorAll('.stm-wi-entry-title').map(n => n.textContent);
    assert.deepEqual(renderedTitlesDesc, ['尾条', '中条', '首条'], '切换顺序 ↓ 后条目卡片必须按 order 300 -> 100 -> 10 排列');

    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.fetch = prevFetch;
  }
});

test('char-library-backend: 与角色书架100%共享数据，支持多层文件夹树、循环防护、安全删目录上移、多维排序筛选与只读预览', () => {
  let savedCount = 0;
  const ctx = {
    extensionSettings: {
      jingdu_bookshelf: {
        enabled: true,
        appearance: { density: 'normal' },
        favorites: { 'char:alice.png': true },
        pinned: ['char:alice.png'],
        organizer: {
          folders: [{ id: 'folder:root1', name: '古风' }],
          assignments: { 'char:alice.png': 'folder:root1' },
        },
      },
    },
    characters: [
      {
        name: '林黛玉',
        avatar: 'alice.png',
        date_added: 1700000001000,
        date_last_chat: 1700000500000,
        data: {
          description: '潇湘馆主',
          first_mes: '早安，今日可好？',
          alternate_greetings: ['备选开场白二'],
          creator: '砚台',
          character_version: 'v1.0',
          tags: ['古风', '长篇'],
        },
      },
      {
        name: '阿青',
        avatar: 'aqing.png',
        date_added: 1700000900000,
        date_last_chat: 1700000100000,
        data: {
          description: '剑客少女',
          first_mes: '看剑！',
          tags: ['古风'],
        },
      },
      {
        name: '现代同学',
        avatar: 'modern.png',
        date_added: 1700000200000,
        date_last_chat: 1700000800000,
        data: {
          description: '普通校园日常',
          first_mes: '下课去食堂吗？',
          tags: [],
        },
      },
    ],
    groups: [
      {
        id: 'grp-1',
        name: '江湖茶馆',
        members: ['alice.png', 'aqing.png'],
        description: '群聊茶馆',
        date_last_chat: 1700000999000,
      },
    ],
    saveSettingsDebounced() {
      savedCount += 1;
    },
  };

  // 1. 多层文件夹创建：古风 -> 仙侠 -> 师徒，同时校验顶层不写入多余 parentId 保持书架兼容
  const sub1 = createSharedFolder(ctx, '仙侠', { parentId: 'folder:root1' });
  const sub2 = createSharedFolder(ctx, '师徒', { parentId: sub1.id });
  const root2 = createSharedFolder(ctx, '现代');
  assert.equal('parentId' in ctx.extensionSettings.jingdu_bookshelf.organizer.folders.find(f => f.id === root2.id), false, '顶层文件夹不应附带 parentId 字段，与书架 100% 同构');
  assert.equal(ctx.extensionSettings.jingdu_bookshelf.appearance.density, 'normal', '绝不覆盖书架自有外观设置');

  // 同级重名应拒绝，但跨层级允许同名
  assert.throws(() => createSharedFolder(ctx, '仙侠', { parentId: 'folder:root1' }), /同名/);
  const crossLevel = createSharedFolder(ctx, '仙侠', { parentId: root2.id });
  assert.ok(crossLevel.id.startsWith('folder:'));

  // 移动文件夹环路防护：不能把「古风」移入自己的孙目录「师徒」
  assert.throws(() => moveSharedFolder(ctx, 'folder:root1', sub2.id), /自己或它的子文件夹/);

  // 归类卡片：阿青 -> 师徒（第 3 层），林黛玉 -> 古风（第 1 层）
  assignEntitiesToFolder(ctx, ['char:aqing.png'], sub2.id);

  let org = readSharedLibraryOrg(ctx);
  ctx.getThumbnailUrl = () => '/thumbnail?type=avatar&file=lowres.jpg';
  const entities = buildCharLibraryEntities(ctx, { doc: null });
  assert.equal(entities.length, 4);
  const aliceEnt = entities.find(e => e.key === 'char:alice.png');
  assert.equal(aliceEnt.thumbUrl, 'characters/alice.png', '卡库封面应直出高清原图路径，避免酒馆低清 getThumbnailUrl 发糊');

  // 回归校验：移动端 body{position:fixed} + html{transform:translateZ(0)} 下 backdrop 必须声明 100dvh 防止被压扁成 0px 细线
  const cssText = fs.readFileSync(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../style.css'),
    'utf8',
  );
  const backdropRule = cssText.match(/\.stm-charlib-backdrop\s*\{[\s\S]*?\}/)?.[0] || '';
  assert.match(backdropRule, /height:\s*100dvh/, '.stm-charlib-backdrop 必须显式声明 height: 100dvh 防移动端塌成一条线');
  assert.doesNotMatch(cssText, /\.stm-charlib-dialog\s*\{[^}]*height:\s*min\(84dvh,\s*100%\)/, '移动端浮窗严禁依赖 100% 高度导致塌缩');

  // 面包屑路径与树统计
  const crumbNames = getFolderPath(org.folders, sub2.id).map(f => f.name);
  assert.deepEqual(crumbNames, ['古风', '仙侠', '师徒']);
  const rootCounts = countFolderCards(entities, org, 'folder:root1');
  assert.deepEqual(rootCounts, { directCount: 1, totalCount: 2 }, '古风直属 1 张卡，含深层子目录共 2 张卡');
  const tree = listFlattenedFolderTree(org.folders);
  assert.ok(tree.some(n => n.id === sub2.id && n.depth === 2 && n.pathLabel === '古风 / 仙侠 / 师徒'));

  // 浏览父文件夹（无搜索词）仅显直属卡；在父文件夹内搜索则自动穿透子目录！
  const directInRoot1 = filterAndSortLibraryEntities(entities, org, { scope: 'folder:root1' });
  assert.deepEqual(directInRoot1.map(e => e.name), ['林黛玉']);
  const searchInRoot1 = filterAndSortLibraryEntities(entities, org, { scope: 'folder:root1', query: '阿青' });
  assert.deepEqual(searchInRoot1.map(e => e.name), ['阿青'], '在父文件夹内搜索应能找到深层子文件夹内的卡片');

  // 五种排序验证
  const byAddedDesc = filterAndSortLibraryEntities(entities, org, { sortMode: 'added_desc' });
  assert.equal(byAddedDesc[0].name, '阿青', '最近添加排序首位应为 date_added 最大的阿青');
  const byAddedAsc = filterAndSortLibraryEntities(entities, org, { sortMode: 'added_asc' });
  assert.equal(byAddedAsc[0].name, '林黛玉', '最早添加排序首位应为 date_added 最小的林黛玉');
  const byFavFirst = filterAndSortLibraryEntities(entities, org, { sortMode: 'fav_first' });
  assert.equal(byFavFirst[0].name, '林黛玉', '收藏优先首位应为置顶+收藏的林黛玉');

  // 标签收集与无标签筛选
  const { tags, untaggedCount } = collectAllLibraryTags(entities);
  assert.equal(untaggedCount, 1);
  assert.ok(tags.some(t => t.name === '古风' && t.count === 2));
  const noTagList = filterAndSortLibraryEntities(entities, org, { tag: CHAR_LIBRARY_NO_TAGS });
  assert.deepEqual(noTagList.map(e => e.name), ['现代同学']);

  // 安全删除中间目录「仙侠」：子目录「师徒」自动安全上移至「古风」，且绝不丢卡！
  renameSharedFolder(ctx, sub1.id, '修仙');
  const delRes = deleteSharedFolder(ctx, sub1.id);
  assert.equal(delRes.removed, true);
  assert.equal(delRes.parentId, 'folder:root1');
  assert.equal(delRes.liftedFolders, 1);
  org = readSharedLibraryOrg(ctx);
  assert.deepEqual(getChildFolders(org.folders, 'folder:root1').map(f => f.name), ['师徒']);
  assert.equal(org.assignments['char:aqing.png'], sub2.id, '孙目录里的卡片归属应完好保留');

  // 收藏与置顶互通书架
  toggleEntityFavorite(ctx, 'char:modern.png', true);
  batchSetEntityFavorite(ctx, ['char:aqing.png'], true);
  toggleEntityPinned(ctx, 'char:modern.png');
  assert.equal(ctx.extensionSettings.jingdu_bookshelf.favorites['char:modern.png'], true);
  assert.equal(ctx.extensionSettings.jingdu_bookshelf.favorites['char:aqing.png'], true);
  assert.ok(ctx.extensionSettings.jingdu_bookshelf.pinned.includes('char:modern.png'));

  // 只读预览提取（角色 + 群聊）
  const charPreview = readEntityPreviewDetail(ctx, entities.find(e => e.key === 'char:alice.png'));
  assert.equal(charPreview.description, '潇湘馆主');
  assert.deepEqual(charPreview.greetings, ['早安，今日可好？', '备选开场白二']);
  const groupPreview = readEntityPreviewDetail(ctx, entities.find(e => e.key === 'group:grp-1'));
  assert.deepEqual(groupPreview.memberNames, ['林黛玉', '阿青']);
  assert.ok(savedCount > 0);
});

test('char-library-modal: 浮窗留边打开、三列网格、多层文件夹创建与面包屑、只逛不切预览与批量移入文件夹', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc } = createMiniDomHarness();
  const win = { document: doc, addEventListener() {}, removeEventListener() {} };
  globalThis.document = doc;
  globalThis.window = win;

  let switchedChid = null;
  try {
    const ctx = {
      extensionSettings: {
        jingdu_bookshelf: {
          favorites: {},
          pinned: [],
          organizer: {
            folders: [{ id: 'folder:top1', name: '收藏大类' }],
            assignments: {},
          },
        },
      },
      characters: [
        {
          name: '清砚',
          avatar: 'qingyan.png',
          date_added: 1700000100000,
          date_last_chat: 1700000900000,
          data: {
            description: '当前正在聊的角色',
            first_mes: '第一条开场白',
            alternate_greetings: ['第二条备选开场白'],
            tags: ['原创'],
          },
        },
        {
          name: '苏白',
          avatar: 'subai.png',
          date_added: 1700000200000,
          date_last_chat: 1700000100000,
          data: {
            description: '只是想逛逛看的另一张卡',
            first_mes: '苏白的开场白',
            alternate_greetings: ['苏白的备选二'],
            tags: ['现代'],
          },
        },
      ],
      groups: [],
      characterId: 0,
      groupId: null,
      saveSettingsDebounced() {},
      async selectCharacterById(chid) {
        switchedChid = chid;
      },
    };

    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const modal = createCharLibraryModal({ getContext: () => ctx, store });
    modal.open();

    const backdrop = doc.getElementById('stm-charlib-backdrop');
    const dialog = doc.getElementById('stm-charlib-dialog');
    assert.ok(backdrop && !backdrop.hidden && dialog, '角色卡库应以独立浮窗形态打开');
    assert.ok(dialog.querySelector('.stm-charlib-grid'), '默认应为网格形态（手机三列）');
    assert.equal(dialog.querySelectorAll('.stm-charlib-card').length, 2);

    // 1. 点击另一张卡「苏白」：必须进入原地只读预览，绝不触发切卡！
    const subaiCard = dialog
      .querySelectorAll('.stm-charlib-card')
      .find(c => c.dataset.entityKey === 'char:subai.png');
    assert.ok(subaiCard);
    subaiCard.click();
    assert.equal(switchedChid, null, '点卡片只逛不切，绝不能直接切走当前聊天');
    assert.ok(dialog.querySelector('.stm-charlib-preview-body'), '应切换为浮窗内单卡只读预览');

    // 在预览内切换备选开场白
    const greetTabs = dialog.querySelectorAll('.stm-charlib-greeting-tab');
    assert.equal(greetTabs.length, 2, '有备选开场白时应渲染切换标签');
    greetTabs[1].click();
    const previewTexts = dialog.querySelectorAll('.stm-charlib-preview-text').map(n => n.textContent);
    assert.ok(previewTexts.some(t => t.includes('苏白的备选二')), '切换备选开场白标签后应展示第二条开场白');

    // 点「返回卡库」回到浏览态，依然未切换聊天
    dialog.querySelector('.stm-charlib-back-btn').click();
    assert.equal(switchedChid, null);
    assert.ok(dialog.querySelector('.stm-charlib-grid'));

    // 2. 点击顶层文件夹「收藏大类」进入并创建子文件夹「校园」
    const topFolderTile = dialog.querySelector('.stm-charlib-folder-tile');
    assert.ok(topFolderTile);
    topFolderTile.click();
    assert.ok(dialog.querySelector('.stm-charlib-breadcrumbs'), '进入文件夹后应显示多层面包屑导航');

    const subOpBtn = dialog
      .querySelectorAll('.stm-charlib-mini-op')
      .find(b => b.textContent.includes('子文件夹'));
    assert.ok(subOpBtn);
    subOpBtn.click();
    const inlineInput = dialog.querySelector('.stm-charlib-inline-input');
    assert.ok(inlineInput, '新建子文件夹应采用内联表单而非原生 prompt');
    inlineInput.value = '校园';
    dialog.querySelector('.stm-charlib-primary-btn').click();

    const subFolders = getChildFolders(readSharedLibraryOrg(ctx).folders, 'folder:top1');
    assert.deepEqual(subFolders.map(f => f.name), ['校园'], '子文件夹应成功创建在父文件夹下');

    // 3. 切回「全部卡库」，进入整理模式勾选「苏白」并批量移入「收藏大类 / 校园」
    dialog.querySelector('.stm-charlib-crumb').click();
    const orgBtn = dialog
      .querySelectorAll('.stm-charlib-head-btn')
      .find(b => b.textContent.includes('整理'));
    orgBtn.click();
    const subaiCardInOrg = dialog
      .querySelectorAll('.stm-charlib-card')
      .find(c => c.dataset.entityKey === 'char:subai.png');
    subaiCardInOrg.click();
    const batchMoveBtn = dialog
      .querySelectorAll('button')
      .find(b => b.textContent === '移入文件夹');
    batchMoveBtn.click();
    const campusOpt = dialog
      .querySelectorAll('.stm-charlib-move-opt')
      .find(b => String(b.title || '').includes('收藏大类 / 校园'));
    assert.ok(campusOpt, '批量移动选择器应展示多层缩进路径');
    campusOpt.click();
    assert.equal(ctx.extensionSettings.jingdu_bookshelf.organizer.assignments['char:subai.png'], subFolders[0].id);

    // 4. 点右上角 × 关闭浮窗
    dialog.querySelector('.stm-charlib-close-btn').click();
    assert.equal(modal.isOpen(), false);
    assert.equal(backdrop.hidden, true);
    assert.equal(switchedChid, null, '全程逛完整理完关掉，当前对话纹丝不动');

    modal.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('wand-menu: 启用伴侣后魔法棒挂载「角色卡库」入口并优雅让位旧书架弹窗项，销毁后自动恢复', () => {
  const prevDoc = globalThis.document;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;

  try {
    const wandMenu = doc.createElement('div');
    wandMenu.id = 'extensionsMenu';
    const oldShelfEntry = doc.createElement('div');
    oldShelfEntry.id = 'jd-bookshelf-open';
    const shelfSpan = doc.createElement('span');
    shelfSpan.textContent = '角色书架';
    oldShelfEntry.append(shelfSpan);
    wandMenu.append(oldShelfEntry);
    doc.body.append(wandMenu);

    const ctx = { extensionSettings: {}, saveSettingsDebounced() {} };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({ shellEnabled: true });

    let libOpenedCount = 0;
    const dlg = createSettingsDialog({
      getContext: () => ctx,
      store,
      onOpenCharLibrary: () => {
        libOpenedCount += 1;
      },
    });
    dlg.installFallbackEntries();

    const wandLib = doc.getElementById('stm-wand-charlib-entry');
    assert.ok(wandLib, '魔法棒应挂载 #stm-wand-charlib-entry 入口');
    assert.equal(doc.body.classList.contains('stm-charlib-wand-active'), true, '应标记 body.stm-charlib-wand-active 以 CSS 隐藏重复书架项');

    const discovered = discoverWandEntries(doc);
    assert.equal(discovered.some(e => e.key === 'id:jd-bookshelf-open'), false, '魔法棒整理扫描应自动过滤已让位的旧书架重复项');
    assert.equal(discovered.some(e => e.key === 'id:stm-wand-charlib-entry'), true, '魔法棒整理扫描应保留新的「角色卡库」入口');

    wandLib.click();
    assert.equal(libOpenedCount, 1, '点击魔法棒「角色卡库」应直接打开浮窗卡库');

    dlg.destroy();
    assert.equal(doc.body.classList.contains('stm-charlib-wand-active'), false, '销毁后应清除 body 类名，100% 恢复书架独立入口');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.9.72 BaiBai preset group render guard: 柏宝箱接管原生列表渲染时，伴侣同步宿主不得触发 pm.render(false) 反写冲掉刚归入分组的条目', async () => {
  const staleGroups = {
    version: 1,
    groups: [{ id: 'g1', name: '文风', order: 0, collapsed: false, enabled: true }],
    prompts: { p_old: { groupId: 'g1' } },
  };
  const freshGroups = {
    version: 1,
    groups: [{ id: 'g1', name: '文风', order: 0, collapsed: false, enabled: true }],
    prompts: { p_old: { groupId: 'g1' }, p_new: { groupId: 'g1' } },
  };

  let savedSettingsCalls = 0;
  let tokenResetCalls = 0;
  let baibaiRenderCalls = 0;
  const oai = {
    prompts: [
      { identifier: 'p_old', name: '旧条目', content: 'old' },
      { identifier: 'p_new', name: '新归组条目', content: 'new' },
    ],
    prompt_order: [{ character_id: 100001, order: [{ identifier: 'p_old', enabled: true }, { identifier: 'p_new', enabled: true }] }],
    extensions: {
      baibaiToolkit: {
        presetPromptGroups: structuredClone(freshGroups),
      },
    },
  };

  // 模拟柏宝箱 ST-BaiBai-Tools 给 promptManager.renderPromptManagerListItems 打的补丁：
  // 只要 pm.render(false) 被触发，就会用开机旧缓存 staleGroups 覆盖 oai.extensions.baibaiToolkit.presetPromptGroups
  const patchedListRenderer = () => {
    oai.extensions.baibaiToolkit.presetPromptGroups = structuredClone(staleGroups);
  };
  patchedListRenderer.__baiBaiToolkitPresetVueListPatched = true;

  const baibaiPm = {
    renderPromptManagerListItems: patchedListRenderer,
    tokenHandler: {
      getCounts: () => ({ p_new: 42 }),
      resetCounts() {
        tokenResetCalls += 1;
      },
    },
    render() {
      baibaiRenderCalls += 1;
      this.renderPromptManagerListItems();
    },
  };

  const ctx = {
    chatCompletionSettings: oai,
    saveSettingsDebounced() {
      savedSettingsCalls += 1;
    },
  };

  // 1) immediateRender: true 与 false 均不得唤醒柏宝箱旧缓存反写
  await syncHostPromptManagerAndSettings({
    getContext: () => ctx,
    promptManager: baibaiPm,
    immediateRender: true,
    doc: null,
  });
  await syncHostPromptManagerAndSettings({
    getContext: () => ctx,
    promptManager: baibaiPm,
    immediateRender: false,
    doc: null,
  });

  assert.equal(baibaiRenderCalls, 0, '检测到柏宝箱列表接管钩子时应跳过主动触发 pm.render(false)');
  assert.equal(
    oai.extensions.baibaiToolkit.presetPromptGroups.prompts.p_new?.groupId,
    'g1',
    '刚归入分组的条目必须完好留在组内，不得被柏宝箱旧缓存冲回组外',
  );
  assert.equal(tokenResetCalls, 2, '仍应正常失效原生 Token 缓存');
  assert.equal(savedSettingsCalls, 2, '仍应正常调用宿主 saveSettingsDebounced 落盘');

  // 2) 未安装柏宝箱（无补丁标记）的普通酒馆，pm.render(false) 照常执行
  let normalRenderCalls = 0;
  const normalPm = {
    renderPromptManagerListItems() {},
    render() {
      normalRenderCalls += 1;
    },
  };
  await syncHostPromptManagerAndSettings({
    getContext: () => ctx,
    promptManager: normalPm,
    immediateRender: true,
    doc: null,
  });
  assert.equal(normalRenderCalls, 1, '普通酒馆环境下应继续照常同步触发 pm.render(false)');
});

test('v0.9.73 built-in Moon Note simplifies --nt-hint & hardens Moon Note CSS cleanup without touching other themes', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    MOON_NOTE_DEFAULT_INPUT_HINT,
    MOON_NOTE_THEME_NIGHT_NAME,
    buildMoonNoteThemeVariant,
    removeSavedMoonNoteThemes,
    syncActiveCompanionThemeOnBoot,
  } = await import('../src/core/companion-kit.js');
  const { createAtmosphere } = await import('../src/shell/atmosphere.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  // 1) 内置《观月札记》生成的三套变体统一将默认长提示精简为「故事还在继续…」，原归档 JSON 保持原汁原味不变
  const moonRaw = JSON.parse(
    readFileSync(new URL('../assets/themes/观月札记V1.1.3.json', import.meta.url), 'utf8'),
  );
  for (const modeId of ['auto', 'day', 'night']) {
    const variant = buildMoonNoteThemeVariant(moonRaw, modeId);
    assert.ok(
      variant.custom_css.includes(`--nt-hint:"${MOON_NOTE_DEFAULT_INPUT_HINT}";`),
      `观月札记 ${modeId} 变体应将默认 --nt-hint 精简为「故事还在继续…」`,
    );
    assert.ok(
      !variant.custom_css.includes('--nt-hint:"☾ 月色会记得，我们在此相遇 ☽";'),
      `观月札记 ${modeId} 变体不应再残留超长原提示`,
    );
  }

  // 2) 已启用伴侣内置《观月札记》的老用户启动热升级：未改动默认句时自动精简，自行改过则不覆盖
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc, win } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = win;
  try {
    const customStyle = doc.createElement('style');
    customStyle.id = 'custom-style';
    customStyle.textContent = '/* 观月札记V1.1.3 */\n:root { --nt-hint:"☾ 月色会记得，我们在此相遇 ☽"; }';
    doc.head.appendChild(customStyle);
    const customCssBox = doc.createElement('textarea');
    customCssBox.id = 'customCSS';
    customCssBox.value = customStyle.textContent;
    doc.body.appendChild(customCssBox);

    let saveCount = 0;
    const ctx = {
      extensionSettings: {},
      powerUserSettings: {
        theme: MOON_NOTE_THEME_NIGHT_NAME,
        custom_css: customStyle.textContent,
      },
      saveSettingsDebounced() {
        saveCount += 1;
      },
    };
    const upgraded = syncActiveCompanionThemeOnBoot({ getContext: () => ctx, doc });
    assert.equal(upgraded, true);
    assert.ok(ctx.powerUserSettings.custom_css.includes('--nt-hint:"故事还在继续…";'));
    assert.ok(customStyle.textContent.includes('--nt-hint:"故事还在继续…";'));
    assert.ok(customCssBox.value.includes('--nt-hint:"故事还在继续…";'));
    assert.equal(saveCount, 1);

    // 用户自定义提示语不得被覆盖
    ctx.powerUserSettings.custom_css = '/* 观月札记V1.1.3 */\n:root { --nt-hint:"我自己的文案"; }';
    customStyle.textContent = ctx.powerUserSettings.custom_css;
    assert.equal(syncActiveCompanionThemeOnBoot({ getContext: () => ctx, doc }), false);
    assert.ok(ctx.powerUserSettings.custom_css.includes('--nt-hint:"我自己的文案";'));

    // 3) 移除观月札记兜底：即使回退主题或第三方分组插件未刷新 #customCSS，也不得残留观月 CSS
    const themeSel = doc.createElement('select');
    themeSel.id = 'themes';
    const optMoon = doc.createElement('option');
    optMoon.value = MOON_NOTE_THEME_NIGHT_NAME;
    optMoon.textContent = MOON_NOTE_THEME_NIGHT_NAME;
    optMoon.selected = true;
    const optPlain = doc.createElement('option');
    optPlain.value = 'Dark Lite';
    optPlain.textContent = 'Dark Lite';
    themeSel.append(optMoon, optPlain);
    themeSel.value = MOON_NOTE_THEME_NIGHT_NAME;
    doc.body.appendChild(themeSel);

    const rmRes = await removeSavedMoonNoteThemes({
      getContext: () => ctx,
      fetchImpl: async () => ({ ok: true, status: 200 }),
      doc,
      powerUserModule: { power_user: ctx.powerUserSettings },
    });
    assert.equal(rmRes.ok, true);
    assert.equal(ctx.powerUserSettings.theme, 'Dark Lite');
    assert.equal(ctx.powerUserSettings.custom_css, '', '移除观月札记后如回退未覆盖 CSS，应兜底清空残留观月样式');
    assert.equal(customStyle.textContent, '');
    assert.equal(customCssBox.value, '');

    // 4) v0.9.74 严格保护：非观月札记主题绝不得挂载 stm-native-hint-simplified 篡改用户原版或第三方美化输入框
    doc.body.classList.add('stm-native-hint-simplified');
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({ shellEnabled: true }, { silent: true });
    const atmo = createAtmosphere({ getContext: () => ctx, store, isHomeCloaked: () => false });
    atmo.refresh();
    assert.equal(
      doc.body.classList.contains('stm-native-hint-simplified'),
      false,
      '非观月札记主题严禁篡改输入框占位词，且应自动清理残留类名',
    );
    atmo.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.74 floor-actions marks absolute .swipeRightBlock overlay floors to shift bottom bar left without affecting static footer themes', async () => {
  const { readFileSync } = await import('node:fs');
  const { createFloorActions } = await import('../src/shell/floor-actions.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevGcs = globalThis.getComputedStyle;
  const harness = createMiniDomHarness();
  const doc = harness.doc;
  const testWin = harness.win || harness.root || { document: doc };
  testWin.document = doc;
  globalThis.document = doc;
  globalThis.window = testWin;

  try {
    const chat = doc.createElement('div');
    chat.id = 'chat';
    doc.body.appendChild(chat);

    const makeFloor = (mesid, swipePos) => {
      const mes = doc.createElement('div');
      mes.className = 'mes last_mes';
      mes.setAttribute('mesid', String(mesid));
      mes.setAttribute('is_user', 'false');
      const block = doc.createElement('div');
      block.className = 'mes_block';
      const text = doc.createElement('div');
      text.className = 'mes_text';
      text.textContent = '正文内容';
      block.appendChild(text);
      const swipe = doc.createElement('div');
      swipe.className = 'swipeRightBlock';
      swipe._mockPos = swipePos;
      mes.append(block, swipe);
      chat.appendChild(mes);
      return { mes, swipe };
    };

    const nativeFloor = makeFloor(0, 'absolute');
    const guanyueFloor = makeFloor(1, 'static');

    const mockGcs = node => ({
      display: 'block',
      visibility: 'visible',
      opacity: '1',
      position: node?._mockPos || 'static',
      getPropertyValue: () => '',
    });
    testWin.getComputedStyle = mockGcs;
    globalThis.getComputedStyle = mockGcs;

    const ctx = { extensionSettings: {}, chat: [{ mes: 'a' }, { mes: 'b' }] };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    store.update({ shellEnabled: true, tidy: { enabled: true, floorActionsBottom: true } }, { silent: true });

    const fa = createFloorActions({ root: testWin, getContext: () => ctx, store });
    fa.refresh();

    assert.equal(
      nativeFloor.mes.dataset.stmSwipeOverlay,
      '1',
      '原版/悬浮翻页块主题的 AI 楼层应自动标记 data-stm-swipe-overlay="1" 以向左避让',
    );
    assert.equal(
      guanyueFloor.mes.dataset.stmSwipeOverlay,
      undefined,
      '《观月札记》等翻页块为 position:static 的主题不得误标避让',
    );

    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.ok(
      css.includes('[data-stm-swipe-overlay="1"] > .mes_block > .stm-floor-bar') &&
        css.includes('padding-right: max(48px, calc(var(--mes-right-spacing, 30px) + 18px))'),
      'style.css 应为悬浮翻页楼层保留 48px 右侧避让间距防小铅笔与翻页重叠',
    );
    assert.equal(
      css.includes('stm-native-hint-simplified'),
      false,
      'style.css 不得保留全局替换非观月美化输入框占位词的规则',
    );

    fa.destroy();
    assert.equal(nativeFloor.mes.dataset.stmSwipeOverlay, undefined, '销毁时应清理 data-stm-swipe-overlay 标记');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.getComputedStyle = prevGcs;
  }
});

test('v0.9.75 preset drag: 范围分组新建条目归组后组内拖拽不截断成员，且移动端拖拽具备指针捕获与展开态自动收起', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    createCustomPromptEntry,
    assignPromptToGroup,
    relocatePromptEntry,
    readOrderedPromptEntries,
    readPresetPromptGroups,
  } = await import('../src/modules/preset-backend.js');

  const oai = {
    prompts: [
      { identifier: 'p_a', name: '规则A', role: 'system', content: 'A' },
      { identifier: 'p_b', name: '规则B', role: 'system', content: 'B' },
      { identifier: 'p_c', name: '规则C', role: 'system', content: 'C' },
      { identifier: 'p_out', name: '组外项', role: 'system', content: 'OUT' },
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'p_a', enabled: true },
          { identifier: 'p_b', enabled: true },
          { identifier: 'p_c', enabled: true },
          { identifier: 'p_out', enabled: true },
        ],
      },
    ],
    extensions: {
      entryGrouping: [
        { id: 'grp_1', name: '核心规则', startIdentifier: 'p_a', endIdentifier: 'p_c', mode: 'inclusive' },
      ],
    },
  };

  // 1) 新建条目并分配至范围分组 grp_1
  const created = createCustomPromptEntry(oai, { name: '新建文风', role: 'system', content: 'NEW' });
  assert.ok(created?.identifier);
  const assignRes = assignPromptToGroup(oai, created.identifier, 'grp_1');
  assert.equal(assignRes.ok, true);
  assert.equal(oai.extensions.entryGrouping[0].startIdentifier, 'p_a');
  assert.equal(oai.extensions.entryGrouping[0].endIdentifier, created.identifier);

  // 2) 将刚新建的条目从组尾拖到 p_b 之前：范围锚点必须重算为 [p_a, p_c]，绝不把 p_b / p_c 踢出组
  const moveMid = relocatePromptEntry(oai, created.identifier, {
    kind: 'entry',
    targetId: 'p_b',
    position: 'before',
  });
  assert.equal(moveMid.ok, true);
  assert.equal(moveMid.changed, true);
  assert.deepEqual(
    readOrderedPromptEntries(oai).entries.map(e => e.identifier),
    ['p_a', created.identifier, 'p_b', 'p_c', 'p_out'],
  );
  assert.equal(oai.extensions.entryGrouping[0].startIdentifier, 'p_a');
  assert.equal(oai.extensions.entryGrouping[0].endIdentifier, 'p_c');
  const grpAfterMid = readPresetPromptGroups(oai);
  assert.equal(grpAfterMid.prompts[created.identifier]?.groupId, 'grp_1');
  assert.equal(grpAfterMid.prompts.p_b?.groupId, 'grp_1');
  assert.equal(grpAfterMid.prompts.p_c?.groupId, 'grp_1');

  // 3) 再拖到 p_a 之前：范围起点应平滑更新为新建条目，终点保持 p_c
  const moveTop = relocatePromptEntry(oai, created.identifier, {
    kind: 'entry',
    targetId: 'p_a',
    position: 'before',
  });
  assert.equal(moveTop.ok, true);
  assert.equal(oai.extensions.entryGrouping[0].startIdentifier, created.identifier);
  assert.equal(oai.extensions.entryGrouping[0].endIdentifier, 'p_c');

  // 4) 校验 preset-dock.js 与 style.css 移动端触屏防回弹护栏
  const dockSrc = readFileSync(new URL('../src/modules/preset-dock.js', import.meta.url), 'utf8');
  assert.ok(dockSrc.includes('setPointerCapture(pointerId)'), '拖拽应捕获 pointer 防止安卓滑动时被外层滚动取消');
  assert.ok(dockSrc.includes('onTouchMoveGuard'), '拖拽期间应阻断非 passive touchmove 抢占手势');
  assert.ok(dockSrc.includes('if (expandedPromptId)'), '拖拽起手应先原地收起长编辑卡片避免遮挡落点');

  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.ok(
    css.includes('.stm-preset-dock.is-prompt-dragging .stm-dock-body') &&
      css.includes('touch-action: none !important;'),
    'style.css 应在拖拽态锁定外层滚动容器 touch-action',
  );
});

test('v0.9.75 worldbook suite: 生效栏换行防遮挡 + 角色附加书绑/解绑 + 复制条目 + 导出 JSON + 批量分组', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    resetCachedHostWorldInfoModule,
    resolveWorldInfoActivationState,
    setCharacterExtraWorldBookEnabled,
    duplicateWorldInfoBookEntry,
    createWorldInfoEntryGroup,
    assignWorldInfoEntryToGroup,
    batchAssignWorldInfoEntriesToGroup,
    readWorldInfoEntryGroups,
    exportWorldInfoBookToJsonFile,
  } = await import('../src/modules/char-world-backend.js');
  const { createCharWorldDock } = await import('../src/modules/char-world-dock.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevUrl = globalThis.URL;
  const prevFetch = globalThis.fetch;
  const harness = createMiniDomHarness();
  const doc = harness.doc;
  const testWin = harness.win || harness.root || { document: doc };
  testWin.document = doc;
  globalThis.document = doc;
  globalThis.window = testWin;

  try {
    resetCachedHostWorldInfoModule();

    // 1) CSS 生效世界书栏多行换行防遮挡校验
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.ok(
      css.includes('.stm-cw-active-books-row {\n  display: flex;\n  flex-direction: column;') &&
        css.includes('.stm-cw-active-books-strip {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;'),
      '生效世界书胶囊栏应自动换行且与「当前查看」下拉分层排布，避免多书时互相遮挡',
    );

    // 2) 角色附加世界书绑/解绑 (world_info.charLore)
    let savedSettingsCount = 0;
    const wiMod = {
      world_names: ['主书A', '附加书1', '附加书2', '未启用书'],
      selected_world_info: [],
      world_info: { charLore: [] },
      charSetAuxWorlds(fileName, books) {
        const list = this.world_info.charLore;
        const idx = list.findIndex(item => item.name === fileName);
        if (!books.length) {
          if (idx >= 0) list.splice(idx, 1);
        } else if (idx >= 0) {
          list[idx] = { name: fileName, extraBooks: [...books] };
        } else {
          list.push({ name: fileName, extraBooks: [...books] });
        }
        savedSettingsCount += 1;
      },
    };
    const ctx = {
      extensionSettings: {},
      characterId: 0,
      groupId: null,
      chatId: 'c1',
      chat: [{ name: '苏砚', is_user: false, mes: 'hi' }],
      worldNames: [...wiMod.world_names],
      worldInfo: wiMod.world_info,
      characters: [
        {
          name: '苏砚',
          avatar: 'suyan.png',
          data: { name: '苏砚', extensions: { world: '主书A' } },
        },
      ],
      saveSettingsDebounced() {
        savedSettingsCount += 1;
      },
    };

    const add1 = await setCharacterExtraWorldBookEnabled('附加书1', true, {
      getContext: () => ctx,
      worldInfoModule: wiMod,
      doc,
    });
    assert.equal(add1.ok, true);
    assert.deepEqual(add1.extraBooks, ['附加书1']);

    const add2 = await setCharacterExtraWorldBookEnabled('附加书2', true, {
      getContext: () => ctx,
      worldInfoModule: wiMod,
      doc,
    });
    assert.deepEqual(add2.extraBooks, ['附加书1', '附加书2']);

    const act1 = resolveWorldInfoActivationState({ getContext: () => ctx, worldInfoModule: wiMod, doc });
    assert.deepEqual(act1.extraCharBooks, ['附加书1', '附加书2']);
    assert.ok(act1.activeBooks.some(b => b.name === '附加书1' && b.sources.includes('char_extra')));

    const rem1 = await setCharacterExtraWorldBookEnabled('附加书1', false, {
      getContext: () => ctx,
      worldInfoModule: wiMod,
      doc,
    });
    assert.deepEqual(rem1.extraBooks, ['附加书2']);
    await setCharacterExtraWorldBookEnabled('附加书2', false, {
      getContext: () => ctx,
      worldInfoModule: wiMod,
      doc,
    });
    assert.equal(wiMod.world_info.charLore.length, 0, '解绑全部附加书后应干净清理空 charLore 项');
    assert.ok(savedSettingsCount >= 3);

    // 3) 单条复制条目（含去重副本命名 + 继承伴侣条目分组）
    const bookData = {
      entries: {
        0: { uid: 0, comment: '门派设定', key: ['清风阁'], constant: false, disable: false, order: 120, content: '正文A' },
        1: { uid: 1, comment: '人物关系', key: ['师兄'], constant: false, disable: false, order: 110, content: '正文B' },
        2: { uid: 2, comment: '地理风物', key: [], constant: true, disable: false, order: 100, content: '正文C' },
      },
    };
    const grpRes = createWorldInfoEntryGroup(bookData, '核心世界观');
    assert.equal(grpRes.ok, true);
    assignWorldInfoEntryToGroup(bookData, 0, grpRes.group.id);

    const dup1 = duplicateWorldInfoBookEntry(bookData, 0);
    assert.equal(dup1.ok, true);
    assert.notEqual(dup1.uid, 0);
    assert.equal(dup1.entry.comment, '门派设定 · 副本');
    assert.deepEqual(dup1.entry.key, ['清风阁']);
    assert.equal(dup1.entry.content, '正文A');
    assert.equal(dup1.groupId, grpRes.group.id, '复制已分组条目时副本应自动继承原分组');

    const dup2 = duplicateWorldInfoBookEntry(bookData, dup1.uid);
    assert.equal(dup2.ok, true);
    assert.equal(dup2.entry.comment, '门派设定 · 副本 2');

    // 4) 多选批量分组与批量移出分组
    const batchIn = batchAssignWorldInfoEntriesToGroup(bookData, [1, 2], grpRes.group.id);
    assert.equal(batchIn.ok, true);
    assert.equal(batchIn.updatedCount, 2);
    const gsAfterIn = readWorldInfoEntryGroups(bookData);
    assert.equal(gsAfterIn.entries['1']?.groupId, grpRes.group.id);
    assert.equal(gsAfterIn.entries['2']?.groupId, grpRes.group.id);

    const batchOut = batchAssignWorldInfoEntriesToGroup(bookData, [1], '');
    assert.equal(batchOut.ok, true);
    assert.equal(batchOut.updatedCount, 1);
    assert.equal(readWorldInfoEntryGroups(bookData).entries['1'], undefined);

    // 5) 导出世界书 JSON
    const downloadedFiles = [];
    const origCreateEl = doc.createElement.bind(doc);
    doc.createElement = tag => {
      const node = origCreateEl(tag);
      if (String(tag).toLowerCase() === 'a') {
        node.click = () => downloadedFiles.push(node.download);
      }
      return node;
    };
    globalThis.URL = {
      ...prevUrl,
      createObjectURL: () => 'blob:mock-worldbook',
      revokeObjectURL: () => {},
    };
    const expRes = await exportWorldInfoBookToJsonFile('苏砚/江湖设定', bookData, { doc });
    assert.equal(expRes.ok, true);
    assert.equal(expRes.fileName, '苏砚_江湖设定.json');
    assert.equal(downloadedFiles[0], '苏砚_江湖设定.json');
    doc.createElement = origCreateEl;

    // 6) 世界书抽屉 UI 集成校验（导出按钮、未启用附加书按钮、复制条目按钮、多选批量分组下拉）
    globalThis.fetch = async url => {
      if (String(url).includes('/api/worldinfo/get')) {
        return { ok: true, status: 200, json: async () => structuredClone(bookData) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const dock = createCharWorldDock({ getContext: () => ctx, store });
    dock.open('world');
    await new Promise(r => setTimeout(r, 20));
    const root = doc.getElementById('stm-char-world-dock');
    assert.ok(root.querySelector('.stm-cw-export-book-btn'), '世界书顶栏应呈现「导出」JSON 按钮');
    const batchBtn = root.querySelector('.stm-wi-batch-btn');
    assert.ok(batchBtn, '条目筛选栏应呈现「多选」按钮');
    batchBtn.click();
    assert.ok(root.querySelector('.stm-wi-batch-group-select'), '开启多选后工具栏应呈现「批量分组」下拉控件');
    dock.destroy();
  } finally {
    globalThis.fetch = prevFetch;
    globalThis.URL = prevUrl;
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.75 char-library preview: 单卡存档列表切换/新开存档 + 安全删除角色卡与共享书架清理', async () => {
  const {
    buildCharLibraryEntities,
    listLibraryEntityChats,
    openLibraryEntityChat,
    deleteLibraryCharacterCard,
    toggleEntityFavorite,
    toggleEntityPinned,
    assignEntitiesToFolder,
    createSharedFolder,
    readSharedLibraryOrg,
  } = await import('../src/modules/char-library-backend.js');
  const { createCharLibraryModal } = await import('../src/modules/char-library-modal.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  const harness = createMiniDomHarness();
  const doc = harness.doc;
  const testWin = harness.win || harness.root || { document: doc };
  testWin.document = doc;
  globalThis.document = doc;
  globalThis.window = testWin;

  try {
    const selectedHistory = [];
    const openedChats = [];
    let newChatCalls = 0;
    const deleteApiCalls = [];
    const nativeDeleteCalls = [];
    let getCharactersCalls = 0;

    const ctx = {
      extensionSettings: {},
      characterId: 0,
      groupId: null,
      chatId: 'alpha_latest',
      tagMap: { 'alpha.png': ['古风'], 'beta.png': ['现言'] },
      characters: [
        { name: '沈清晏', avatar: 'alpha.png', chat: 'alpha_latest', date_added: 2000, data: { name: '沈清晏' } },
        { name: '陆星沉', avatar: 'beta.png', chat: 'beta_save_2', date_added: 1000, data: { name: '陆星沉' } },
      ],
      groups: [],
      async selectCharacterById(id) {
        selectedHistory.push(id);
        this.characterId = id;
      },
      async openCharacterChat(stem) {
        openedChats.push(stem);
        this.chatId = stem;
      },
      async doNewChat() {
        newChatCalls += 1;
      },
      async getCharacters() {
        getCharactersCalls += 1;
      },
      saveSettingsDebounced() {},
    };

    const mockFetch = async (url, init = {}) => {
      const href = String(url);
      if (href.endsWith('/api/characters/chats')) {
        const body = JSON.parse(init.body || '{}');
        if (body.avatar_url === 'alpha.png') {
          return {
            ok: true,
            status: 200,
            json: async () => [
              { file_name: 'alpha_old.jsonl', chat_items: 12, last_mes: '2026-01-01 10:00:00', mes: '旧线剧情' },
              { file_name: 'alpha_latest.jsonl', chat_items: 35, last_mes: '2026-06-01 20:30:00', mes: '最新一条回复' },
            ],
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => [
            { file_name: 'beta_save_1.jsonl', chat_items: 8, last_mes: '2026-05-01 09:00:00', mes: '分支一' },
          ],
        };
      }
      if (href.endsWith('/api/characters/delete')) {
        const body = JSON.parse(init.body || '{}');
        deleteApiCalls.push(body);
        ctx.characters = ctx.characters.filter(c => c.avatar !== body.avatar_url);
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      return { ok: false, status: 404 };
    };
    globalThis.fetch = mockFetch;

    const entities = buildCharLibraryEntities(ctx, { doc });
    const alphaEnt = entities.find(e => e.avatar === 'alpha.png');
    const betaEnt = entities.find(e => e.avatar === 'beta.png');

    // 1) 读取并排序存档列表（最新在前，并标注当前活跃存档）
    const alphaChats = await listLibraryEntityChats(ctx, alphaEnt, { fetchImpl: mockFetch });
    assert.equal(alphaChats.ok, true);
    assert.equal(alphaChats.chats.length, 2);
    assert.equal(alphaChats.chats[0].stem, 'alpha_latest');
    assert.equal(alphaChats.chats[0].isCurrent, true);
    assert.equal(alphaChats.chats[1].stem, 'alpha_old');
    assert.equal(alphaChats.chats[1].isCurrent, false);

    // 2) 直接切换非活跃角色的指定历史存档 + 新开存档
    await openLibraryEntityChat(ctx, betaEnt, { chatStem: 'beta_save_1', doc });
    assert.deepEqual(selectedHistory, [1], '切入其他角色存档时应先选中该角色');
    assert.deepEqual(openedChats, ['beta_save_1'], '随后直达目标历史存档');

    await openLibraryEntityChat(ctx, betaEnt, { startNew: true, doc });
    assert.equal(newChatCalls, 1, '点新开存档应调用 doNewChat');

    // 切回 alpha 为活跃角色
    ctx.characterId = 0;

    // 3) 预置书架收藏/置顶/文件夹归类，再删除非活跃角色 beta（默认不删存档）
    const folder = createSharedFolder(ctx, '测试文件夹');
    toggleEntityFavorite(ctx, betaEnt.key, true);
    toggleEntityPinned(ctx, betaEnt.key);
    assignEntitiesToFolder(ctx, [betaEnt.key], folder.id);

    const delBeta = await deleteLibraryCharacterCard(ctx, betaEnt, {
      deleteChats: false,
      fetchImpl: mockFetch,
      doc,
    });
    assert.equal(delBeta.ok, true);
    assert.equal(delBeta.wasActive, false);
    assert.deepEqual(deleteApiCalls, [{ avatar_url: 'beta.png', delete_chats: false }]);
    assert.equal(getCharactersCalls, 1, '删除非活跃角色后刷新角色列表且绝不打断当前对话');
    assert.equal('beta.png' in ctx.tagMap, false, '同步清理已删角色的标签映射');

    const orgAfterDel = readSharedLibraryOrg(ctx);
    assert.equal(orgAfterDel.favorites.has(betaEnt.key), false, '同步清理已删角色的收藏标记');
    assert.equal(orgAfterDel.pinned.includes(betaEnt.key), false, '同步清理已删角色的置顶标记');
    assert.equal(orgAfterDel.assignments[betaEnt.key], undefined, '同步清理已删角色的文件夹归类');

    // 4) 删除当前正在聊的角色 alpha：走原生 deleteCharacter 安全退出当前对话
    const delAlpha = await deleteLibraryCharacterCard(ctx, alphaEnt, {
      deleteChats: true,
      fetchImpl: mockFetch,
      doc,
      coreModule: {
        async deleteCharacter(avatar, opts) {
          nativeDeleteCalls.push({ avatar, opts });
          return true;
        },
      },
    });
    assert.equal(delAlpha.ok, true);
    assert.equal(delAlpha.wasActive, true);
    assert.deepEqual(nativeDeleteCalls, [{ avatar: 'alpha.png', opts: { deleteChats: true } }]);

    // 5) 模态窗预览态 UI 集成校验（存档区、新开存档、安全删除确认面板及默认不勾选删存档）
    ctx.characters = [
      { name: '沈清晏', avatar: 'alpha.png', chat: 'alpha_latest', date_added: 2000, data: { name: '沈清晏' } },
    ];
    ctx.characterId = 0;
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const modal = createCharLibraryModal({ getContext: () => ctx, store });
    modal.open();
    const dlg = doc.getElementById('stm-charlib-dialog');
    const firstCard = dlg.querySelector('.stm-charlib-card');
    assert.ok(firstCard);
    firstCard.click();
    await new Promise(r => setTimeout(r, 20));

    assert.ok(dlg.querySelector('.stm-charlib-chats-section'), '预览页应展示「存档记录」区块');
    assert.ok(dlg.querySelector('.stm-charlib-new-chat-btn'), '预览页应提供「新开存档」按钮');
    assert.equal(dlg.findAll(n => n.classList.contains('stm-charlib-chat-row')).length, 2, '应列出 2 条角色存档');

    const delTrigger = dlg.querySelector('.stm-charlib-preview-del-trigger');
    assert.ok(delTrigger, '预览页顶栏应提供克制的「删除此角色卡」图标按钮');
    delTrigger.click();
    const delPanel = dlg.querySelector('.stm-charlib-delete-panel');
    assert.ok(delPanel, '点击删除按钮应展开内联二次确认面板（零原生弹窗）');
    const delChatsCheckbox = dlg.querySelector('.stm-charlib-delete-checkbox');
    assert.equal(delChatsCheckbox?.checked, false, '「同时删除历史聊天存档」复选框默认严禁勾选防手滑');

    modal.destroy();
  } finally {
    globalThis.fetch = prevFetch;
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.76 extension-batch-manager & settings-dialog: 第三方扩展批量检查更新/更新/启停/卸载（合并刷新一次，自身排末位，绝不触碰系统扩展）', async () => {
  const {
    discoverThirdPartyExtensions,
    sortBatchQueueSelfLast,
    batchCheckExtensionUpdates,
    batchUpdateExtensions,
    batchSetExtensionsEnabled,
    batchDeleteExtensions,
  } = await import('../src/core/extension-batch-manager.js');
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevFetch = globalThis.fetch;
  const harness = createMiniDomHarness();
  const doc = harness.doc;
  const testWin = harness.win || harness.root || { document: doc };
  testWin.document = doc;
  globalThis.document = doc;
  globalThis.window = testWin;

  try {
    let saveCalls = 0;
    const ctx = {
      extensionSettings: {
        disabledExtensions: ['third-party/ext-disabled'],
      },
      async saveSettings() {
        saveCalls += 1;
      },
      saveSettingsDebounced() {
        saveCalls += 1;
      },
      getRequestHeaders: () => ({ 'X-CSRF-Token': 'tok' }),
    };

    const manifests = {
      'third-party/st-mate': { display_name: '砚台 · SillyTavern 伴侣', version: '0.9.76', author: '砚台' },
      'third-party/ext-alpha': { display_name: 'Alpha 扩展', version: '1.2.0', author: 'Alice' },
      'third-party/ext-local': { display_name: '本地解压扩展', version: '0.5.0', author: 'Bob' },
      'third-party/ext-disabled': { display_name: '已停用扩展', version: '2.0.1', author: 'Carol' },
    };

    const updateOrder = [];
    const deleteOrder = [];
    const mockFetch = async (url, init = {}) => {
      const href = String(url);
      if (href.endsWith('/api/extensions/discover')) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            { type: 'system', name: 'expressions' },
            { type: 'local', name: 'third-party/st-mate' },
            { type: 'global', name: 'third-party/ext-alpha' },
            { type: 'local', name: 'third-party/ext-local' },
            { type: 'local', name: 'third-party/ext-disabled' },
          ],
        };
      }
      if (href.includes('/manifest.json')) {
        const key = Object.keys(manifests).find(k => href.includes(`/scripts/extensions/${k}/manifest.json`));
        if (key) return { ok: true, status: 200, json: async () => manifests[key] };
        return { ok: false, status: 404, json: async () => ({}) };
      }
      if (href.endsWith('/api/extensions/version')) {
        const body = JSON.parse(init.body || '{}');
        if (body.extensionName === 'ext-alpha') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              currentBranchName: 'main',
              currentCommitHash: '1111111aaaa',
              isUpToDate: false,
              remoteUrl: 'https://github.com/test/ext-alpha',
            }),
          };
        }
        if (body.extensionName === 'ext-local') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              currentBranchName: '',
              currentCommitHash: '',
              isUpToDate: true,
              remoteUrl: '',
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            currentBranchName: 'main',
            currentCommitHash: '2222222bbbb',
            isUpToDate: true,
            remoteUrl: 'https://github.com/test/repo',
          }),
        };
      }
      if (href.endsWith('/api/extensions/update')) {
        const body = JSON.parse(init.body || '{}');
        updateOrder.push(`${body.extensionName}:${body.global ? 'g' : 'l'}`);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            shortCommitHash: body.extensionName === 'ext-alpha' ? '9999aaa' : '2222bbb',
            isUpToDate: body.extensionName !== 'ext-alpha',
          }),
        };
      }
      if (href.endsWith('/api/extensions/delete')) {
        const body = JSON.parse(init.body || '{}');
        deleteOrder.push(`${body.extensionName}:${body.global ? 'g' : 'l'}`);
        return { ok: true, status: 200, text: async () => 'ok' };
      }
      return { ok: false, status: 404, text: async () => 'not found' };
    };
    globalThis.fetch = mockFetch;

    // 1) 扫描列表：过滤 system 扩展、读取 manifest、识别启用/停用与伴侣自身
    const list = await discoverThirdPartyExtensions({ getContext: () => ctx, fetcher: mockFetch });
    assert.equal(list.length, 4, '严格排除 system 内置扩展，仅返回 4 个第三方扩展');
    assert.equal(list.some(it => it.folderName === 'expressions'), false);
    const selfItem = list.find(it => it.folderName === 'st-mate');
    const alphaItem = list.find(it => it.folderName === 'ext-alpha');
    const localItem = list.find(it => it.folderName === 'ext-local');
    const disItem = list.find(it => it.folderName === 'ext-disabled');
    assert.equal(selfItem.isSelf, true);
    assert.equal(alphaItem.isGlobal, true);
    assert.equal(disItem.enabled, false);

    // 2) 自身排到队列最末保护
    assert.deepEqual(
      sortBatchQueueSelfLast([selfItem, alphaItem, localItem]).map(it => it.folderName),
      ['ext-alpha', 'ext-local', 'st-mate'],
    );

    // 3) 批量检查更新
    const checkSummary = await batchCheckExtensionUpdates(list, {
      getContext: () => ctx,
      fetcher: mockFetch,
      concurrency: 2,
      onItemUpdate(item, patch) {
        Object.assign(item, patch);
      },
    });
    assert.equal(checkSummary.outdated, 1);
    assert.equal(checkSummary.upToDate, 2);
    assert.equal(checkSummary.nonGit, 1);
    assert.equal(alphaItem.updateState, 'outdated');
    assert.equal(localItem.updateState, 'non_git');

    // 4) 批量更新（自动跳过非 Git，伴侣自身放最后，仅在有实际更新时标记 needsReload）
    const updRes = await batchUpdateExtensions([selfItem, alphaItem, localItem], {
      getContext: () => ctx,
      fetcher: mockFetch,
    });
    assert.equal(updRes.updated, 1);
    assert.equal(updRes.upToDate, 1);
    assert.equal(updRes.skipped, 1);
    assert.equal(updRes.needsReload, true);
    assert.deepEqual(updateOrder, ['ext-alpha:g', 'st-mate:l'], '伴侣自身排在最后，且非 Git 项不发请求');

    // 5) 批量启停（一次性 saveSettings，不中途刷新）
    saveCalls = 0;
    const enRes = await batchSetExtensionsEnabled([disItem], true, { getContext: () => ctx });
    assert.equal(enRes.changedCount, 1);
    assert.equal(enRes.needsReload, true);
    assert.equal(saveCalls, 1);
    assert.equal(ctx.extensionSettings.disabledExtensions.includes('third-party/ext-disabled'), false);

    const disRes = await batchSetExtensionsEnabled([alphaItem, disItem], false, { getContext: () => ctx });
    assert.equal(disRes.changedCount, 2);
    assert.equal(saveCalls, 2);
    assert.ok(ctx.extensionSettings.disabledExtensions.includes('third-party/ext-alpha'));
    assert.ok(ctx.extensionSettings.disabledExtensions.includes('third-party/ext-disabled'));

    // 6) 批量卸载（伴侣自身排末位 + 清理 disabledExtensions + 仅落盘一次）
    saveCalls = 0;
    const delRes = await batchDeleteExtensions([selfItem, disItem], {
      getContext: () => ctx,
      fetcher: mockFetch,
    });
    assert.equal(delRes.deleted, 2);
    assert.equal(delRes.needsReload, true);
    assert.deepEqual(deleteOrder, ['ext-disabled:l', 'st-mate:l'], '批量卸载将伴侣自身自动排在最后执行');
    assert.equal(ctx.extensionSettings.disabledExtensions.includes('third-party/ext-disabled'), false);
    assert.equal(saveCalls, 1, '全部卸载完毕后仅保存一次配置');

    // 7) 设置中心 UI 集成校验（入口按钮 + 二级页渲染 + 勾选伴侣自身弹内联保护警告）
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();
    const dlg = createSettingsDialog({ getContext: () => ctx, store, stmVersion: '0.9.76' });
    dlg.open('settings');
    const dlgEl = doc.getElementById('stm-settings-dialog');
    assert.ok(dlgEl.querySelector('.stm-ext-batch-entry-bar'), '设置页呈现「扩展批量管理」入口');

    dlg.open('extensions');
    await new Promise(r => setTimeout(r, 30));
    assert.ok(dlgEl.querySelector('.stm-extmgr-search-input'), '二级页呈现搜索框');
    assert.ok(dlgEl.querySelector('.stm-extmgr-check-btn'), '二级页呈现「检查全部更新」按钮');
    assert.equal(dlgEl.findAll(n => n.classList.contains('stm-extmgr-row')).length, 4, '展示 4 个第三方扩展');

    // 全选并点「批量卸载」弹出内联二次确认与自身保护提醒
    dlgEl.querySelector('.stm-extmgr-select-all-btn').click();
    dlgEl.querySelector('.stm-extmgr-batch-delete-btn').click();
    assert.ok(dlgEl.querySelector('.stm-extmgr-confirm-box'), '点批量卸载弹出内联二次确认框（零原生 confirm）');
    assert.ok(dlgEl.querySelector('.stm-extmgr-confirm-warn'), '勾选包含伴侣自身时展示尾序移除保护提示');

    dlg.destroy();
  } finally {
    globalThis.fetch = prevFetch;
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('games topbar & floating mini-games: 双顶栏默认不勾选、勾选后挂载在插头左侧/原版顶栏、轻量可拖浮窗与 4 款游戏逻辑完备', async () => {
  // 1) Schema 默认全部不勾 + 归一化清洗非法项
  assert.deepEqual(DEFAULT_SETTINGS.nativeTopbarExtraIcons, [], '原版顶栏可选图标默认空数组');
  assert.equal(
    DEFAULT_SETTINGS.rpTopbarRightIcons.includes('games'),
    false,
    '伴侣顶栏默认不勾选小游戏',
  );
  assert.equal(
    RP_TOPBAR_ICON_ITEMS.some(item => item.id === 'games' && item.defaultVisible === false),
    true,
    'RP_TOPBAR_ICON_ITEMS 应包含默认关闭的「小游戏」项',
  );
  assert.deepEqual(
    normalizeSettings({ nativeTopbarExtraIcons: ['stm-native-games-button', 'bad-id', 'stm-native-games-button'] })
      .nativeTopbarExtraIcons,
    ['stm-native-games-button'],
  );
  assert.ok(
    INTERACTIVE_ANCESTOR_SELECTOR.includes('.stm-games-float'),
    '轻触全屏纯享阅读必须放行 .stm-games-float 浮窗内交互',
  );
  assert.ok(ICON_NAMES.includes('gamepad') && ICON_NAMES.includes('minus'));

  // 2) 纯游戏逻辑校验：2048、羊了个羊、五子棋
  const miniMod = await import('../src/modules/mini-games.js');

  const slideRes = miniMod.slideBoard2048(
    [2, 2, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    'left',
  );
  assert.equal(slideRes.moved, true);
  assert.deepEqual(slideRes.grid.slice(0, 4), [4, 4, 0, 0], '2048 单次左滑应正确合并且不连并两次');
  assert.equal(slideRes.scoreDelta, 4);
  assert.equal(miniMod.hasAvailableMove2048(slideRes.grid), true);
  assert.equal(
    miniMod.hasAvailableMove2048([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2]),
    false,
    '满格且无相邻相同数字时应判为无可用移动',
  );

  // 羊了个羊：关卡总数为 3 的倍数、层叠遮挡判定与 7 格槽自动三消
  const lv1 = miniMod.generateSheepLevel(1, () => 0.35);
  const lv3 = miniMod.generateSheepLevel(3, () => 0.42);
  assert.equal(lv1.tiles.length % 3, 0, '第 1 关牌数必须是 3 的倍数');
  assert.equal(lv3.tiles.length % 3, 0, '第 3 关牌数必须是 3 的倍数');
  const tBottom = { id: 'b', gx: 2, gy: 2, layer: 0, type: 'fan', removed: false };
  const tTop = { id: 't', gx: 3, gy: 2, layer: 1, type: 'tea', removed: false };
  assert.equal(miniMod.isSheepTileExposed(tBottom, [tBottom, tTop]), false, '被上层交错压住的牌不可点');
  assert.equal(miniMod.isSheepTileExposed(tTop, [tBottom, tTop]), true, '顶层牌可点');
  let tray = [];
  tray = miniMod.insertIntoSheepTray(tray, { id: '1', type: 'fan' }).tray;
  tray = miniMod.insertIntoSheepTray(tray, { id: '2', type: 'tea' }).tray;
  tray = miniMod.insertIntoSheepTray(tray, { id: '3', type: 'fan' }).tray;
  assert.deepEqual(tray.map(t => t.type), ['fan', 'fan', 'tea'], '同花色入槽应自动聚拢相邻');
  const clearedRes = miniMod.insertIntoSheepTray(tray, { id: '4', type: 'fan' });
  assert.equal(clearedRes.clearedType, 'fan', '凑满 3 张同花色自动消除');
  assert.deepEqual(clearedRes.tray.map(t => t.type), ['tea']);

  // 五子棋：五连判定 + 必赢与必防落子
  const gBoard = Array.from({ length: miniMod.GOMOKU_SIZE }, () =>
    new Array(miniMod.GOMOKU_SIZE).fill(0),
  );
  for (let i = 0; i < 4; i += 1) gBoard[5][2 + i] = 1; // 黑棋四连 (5,2..5)
  const blockMove = miniMod.pickGomokuAiMove(gBoard, 'normal', () => 0.5);
  assert.ok(
    (blockMove[0] === 5 && blockMove[1] === 1) || (blockMove[0] === 5 && blockMove[1] === 6),
    '电脑必须堵截玩家四连冲五',
  );
  gBoard[5][6] = 1;
  const winCheck = miniMod.checkGomokuWinner(gBoard, 5, 6);
  assert.equal(winCheck?.winner, 1, '黑棋五连必须判胜');

  // 3) 顶栏挂载 + 设置勾选 + 轻量可拖浮窗懒加载 & 生成状态联动
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const { doc } = createMiniDomHarness();
  globalThis.document = doc;
  globalThis.window = { innerWidth: 390, innerHeight: 844 };

  try {
    const { createTopbar } = await import('../src/shell/topbar.js');
    const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');
    const { clampFloatPosition, createGamesFloat } = await import('../src/shell/games-float.js');

    const clamped = clampFloatPosition(500, -20, 290, 360, { width: 390, height: 844, topPad: 50 });
    assert.equal(clamped.left, 92, '横向拖拽坐标严守视口右边距防丢窗');
    assert.equal(clamped.top, 50, '纵向拖拽坐标严守顶栏安全区');

    const holder = doc.createElement('div');
    holder.id = 'top-settings-holder';
    const bgDrawer = doc.createElement('div');
    bgDrawer.id = 'backgrounds-button';
    bgDrawer.className = 'drawer';
    const extDrawer = doc.createElement('div');
    extDrawer.id = 'extensions-settings-button';
    extDrawer.className = 'drawer';
    holder.append(bgDrawer, extDrawer);
    doc.body.append(holder);

    const ctx = {
      extensionSettings: {},
      saveSettingsDebounced() {},
      characterId: 0,
      characters: [{ name: '测试卡', avatar: 't.png' }],
    };
    const store = createSettingsStore({ getContext: () => ctx });

    let lazyLoadCalls = 0;
    const gamesFloat = createGamesFloat({
      root: { document: doc, window: globalThis.window },
      store,
      loadGamesModule: async () => {
        lazyLoadCalls += 1;
        return miniMod;
      },
    });
    assert.equal(lazyLoadCalls, 0, '未点开浮窗前绝不懒加载小游戏引擎');
    assert.equal(doc.getElementById('stm-games-float'), null, '未点开前零 DOM 注入');

    const topbar = createTopbar({
      getContext: () => ctx,
      store,
      moduleBridge: { getRegisteredHandle: () => null },
      onToggleGamesFloat: () => gamesFloat.toggle(),
      isGamesFloatOpen: () => gamesFloat.isOpen(),
    });

    // 原版顶栏默认不挂载 #stm-native-games-button
    store.update({ topbarMode: 'native' });
    topbar.refresh();
    assert.equal(doc.getElementById('stm-native-games-button'), null, '原版顶栏默认不挂载小游戏图标');

    // 设置中心勾选「小游戏」后挂载，取消勾选后移除
    const dlg = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge: { getRegisteredHandle: () => null, syncModuleEnabled: async () => {} },
    });
    dlg.open('modules');
    doc.querySelector('.stm-native-bar-fold-btn').click();
    const nativeGamesPill = doc
      .querySelector('.stm-native-bar-fold')
      .querySelectorAll('.stm-native-icon-pill')
      .find(p => p.dataset.drawerId === 'stm-native-games-button');
    assert.ok(nativeGamesPill);
    assert.equal(nativeGamesPill.getAttribute('aria-pressed'), 'false', '原版顶栏小游戏默认未勾选');
    nativeGamesPill.click();
    topbar.refresh();
    assert.deepEqual(store.get().nativeTopbarExtraIcons, ['stm-native-games-button']);
    assert.ok(doc.getElementById('stm-native-games-button'), '勾选后原版顶栏立刻挂载小游戏图标');

    // 切至伴侣顶栏：默认隐藏，勾选后显示在插头左侧，点击打开轻量浮窗
    store.update({ topbarMode: 'rp' });
    topbar.refresh();
    const btnGames = doc.querySelector('.stm-topbar-games-btn');
    const btnApi = doc.querySelector('.stm-topbar-api-btn');
    assert.ok(btnGames && btnApi);
    assert.equal(btnGames.hidden, true, '伴侣顶栏默认隐藏小游戏图标');
    const rightKids = btnGames.parentNode.children;
    assert.ok(
      rightKids.indexOf(btnGames) < rightKids.indexOf(btnApi),
      '伴侣顶栏小游戏图标应位于 API 插头图标左侧',
    );

    store.update({ rpTopbarRightIcons: ['games', 'api', 'persona', 'reader'] });
    topbar.refresh();
    assert.equal(btnGames.hidden, false, '勾选后伴侣顶栏显示小游戏图标');

    btnGames.click();
    await new Promise(r => setTimeout(r, 15));
    assert.equal(gamesFloat.isOpen(), true, '点击图标应展开轻量小游戏浮窗');
    assert.equal(lazyLoadCalls, 1, '首次打开时才懒加载引擎');
    const floatEl = doc.getElementById('stm-games-float');
    assert.ok(floatEl && !floatEl.hidden);

    // 切换 4 个页签 + 折叠成迷你胶囊 + AI 生成完成提示
    await gamesFloat.activateTab('sheep');
    assert.equal(gamesFloat.getActiveTab(), 'sheep');
    await gamesFloat.activateTab('gomoku');
    assert.equal(gamesFloat.getActiveTab(), 'gomoku');
    await gamesFloat.activateTab('flappy');
    assert.equal(gamesFloat.getActiveTab(), 'flappy');

    gamesFloat.setGenerating(true);
    assert.ok(floatEl.querySelector('.stm-gf-dot.is-busy'), '生成中显示琥珀色呼吸圆点');
    gamesFloat.setGenerating(false);
    assert.ok(floatEl.querySelector('.stm-gf-dot.is-done'), '生成完毕显示「回好啦」提示圆点');

    gamesFloat.setMinimized(true);
    assert.equal(gamesFloat.isMinimized(), true);
    assert.equal(floatEl.classList.contains('is-minimized'), true);

    gamesFloat.destroy();
    assert.equal(doc.getElementById('stm-games-float'), null, '销毁后彻底清理浮窗 DOM');
    topbar.destroy();
    dlg.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.78: 角色卡库防定时刷新回弹与切卡先关窗 + 第三方下拉框美化悬浮层防误关伴侣抽屉 + 缺失卡内世界书一键导入提醒', async () => {
  const { isExternalFloatingOverlayTarget } = await import('../src/shell/host-actions.js');
  const { createCharLibraryModal } = await import('../src/modules/char-library-modal.js');
  const { createCharWorldDock } = await import('../src/modules/char-world-dock.js');
  const { resetCachedHostWorldInfoModule } = await import('../src/modules/char-world-backend.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevGcs = globalThis.getComputedStyle;
  const prevFetch = globalThis.fetch;
  const harness = createMiniDomHarness();
  const doc = harness.doc;
  const testWin = harness.win || harness.root || { document: doc };
  testWin.document = doc;
  globalThis.document = doc;
  globalThis.window = testWin;

  try {
    // 1) 第三方「下拉框美化」悬浮菜单识别：高 z-index 独立 fixed 浮层放行，点 #chat 仍正常关闭
    const dock = doc.createElement('div');
    dock.id = 'stm-preset-dock';
    dock._mockPos = 'fixed';
    dock._mockZ = '1800';

    const beautifiedDropdown = doc.createElement('div');
    beautifiedDropdown.className = 'custom-select-popup-xyz';
    beautifiedDropdown._mockPos = 'fixed';
    beautifiedDropdown._mockZ = '99999';
    const optItem = doc.createElement('div');
    optItem.textContent = '插在「顶部越狱①」后';
    beautifiedDropdown.append(optItem);

    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    chatEl._mockPos = 'relative';
    chatEl._mockZ = '1';
    const mesNode = doc.createElement('div');
    mesNode.className = 'mes_text';
    chatEl.append(mesNode);

    doc.body.append(chatEl, dock, beautifiedDropdown);

    globalThis.getComputedStyle = node => ({
      position: node?._mockPos || 'static',
      zIndex: node?._mockZ || 'auto',
    });

    assert.equal(
      isExternalFloatingOverlayTarget(optItem, dock),
      true,
      '挂载在 body 上方的高层级第三方下拉框美化浮层必须被识别放行，绝不误关伴侣抽屉',
    );
    assert.equal(
      isExternalFloatingOverlayTarget(mesNode, dock),
      false,
      '点击正文聊天区 #chat 仍正常判定为抽屉外部点击以关闭抽屉',
    );

    // 2) 角色卡库：状态未变时外部高频 refresh() 零重建 DOM、不重置滚动条与懒加载数量；切卡先收起浮窗再 await selectCharacterById
    let modalOpenDuringSelect = null;
    const chars = Array.from({ length: 130 }, (_, idx) => ({
      name: `角色_${idx + 1}`,
      avatar: `char_${idx + 1}.png`,
      date_added: 100000 - idx,
      data: { name: `角色_${idx + 1}` },
    }));
    const ctx = {
      extensionSettings: {},
      characterId: 0,
      groupId: null,
      characters: chars,
      groups: [],
      worldNames: ['全局书A'],
      worldInfo: { globalSelect: ['全局书A'], charLore: [] },
      saveSettingsDebounced() {},
      async selectCharacterById(id) {
        modalOpenDuringSelect = modal.isOpen();
        this.characterId = id;
      },
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.hydrate();

    const modal = createCharLibraryModal({ getContext: () => ctx, store });
    modal.open();
    const dlg = doc.getElementById('stm-charlib-dialog');
    const bodyBefore = dlg.querySelector('.stm-charlib-body');
    const moreBtn = dlg.querySelector('.stm-charlib-more-btn');
    assert.ok(moreBtn, '130 张卡首屏分批加载 60 张并展示展开更多按钮');
    moreBtn.click();
    assert.equal(dlg.findAll(n => n.classList.contains('stm-charlib-card')).length, 120);
    bodyBefore.scrollTop = 1480;

    // 模拟后台「活跃时长统计」触发 SETTINGS_UPDATED -> modal.refresh()
    modal.refresh();
    const bodyAfter = dlg.querySelector('.stm-charlib-body');
    assert.strictEqual(bodyAfter, bodyBefore, '卡库数据未变时 refresh() 必须零重建 DOM，绝不闪空回弹顶部');
    assert.equal(bodyAfter.scrollTop, 1480, '滚动位置完整保留');
    assert.equal(dlg.findAll(n => n.classList.contains('stm-charlib-card')).length, 120, '已展开 120 张卡绝不退回 60 张');

    // 点卡片预览再点「切换到此角色」：先收起卡库浮窗，防止挡住原生正则/世界书确认弹窗
    const secondCard = dlg.findAll(n => n.classList.contains('stm-charlib-card'))[1];
    secondCard.click();
    const switchBtn = dlg.querySelector('.stm-charlib-primary-btn');
    assert.ok(switchBtn && !switchBtn.disabled);
    switchBtn.click();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(modalOpenDuringSelect, false, '调用 selectCharacterById 之前应先关闭卡库浮窗防遮挡酒馆原生弹窗');

    modal.destroy();

    // 3) 角色卡自带未导入内嵌世界书（书目缺失）时，角色档案与世界书页签均直接展示一键导入按钮
    resetCachedHostWorldInfoModule();
    ctx.characters = [
      {
        name: '江敛之',
        avatar: 'jiang.png',
        data: {
          name: '江敛之',
          extensions: { world: '【江敛之dk】恨天地生万物而仅非你我' },
          character_book: {
            name: '【江敛之dk】恨天地生万物而仅非你我',
            entries: [
              { id: 0, keys: ['北城'], comment: '世界观', content: '设定正文', enabled: true },
              { id: 1, keys: ['npc'], comment: '人物关系', content: '关系正文', enabled: true },
            ],
          },
        },
      },
    ];
    ctx.characterId = 0;
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ entries: {} }) });

    const cwDock = createCharWorldDock({ getContext: () => ctx, store });
    cwDock.open('char');
    const cwRoot = doc.getElementById('stm-char-world-dock');
    const charImportBtn = cwRoot.querySelector('.stm-cw-char-import-embedded-btn');
    assert.ok(charImportBtn, '角色档案页发现书目缺失且卡内自带世界书时应直出「一键导入卡内世界书」按钮');
    assert.match(charImportBtn.textContent, /2 条/);

    cwDock.open('world');
    const worldMissingAlert = cwRoot.querySelector('.stm-cw-missing-embed-alert');
    const worldImportBtn = cwRoot.querySelector('.stm-cw-import-embed-now-btn');
    assert.ok(worldMissingAlert && worldImportBtn, '世界书页顶部应显式弹出未导入卡内书横幅与「一键导入并绑为主书」按钮');

    cwDock.destroy();
  } finally {
    globalThis.fetch = prevFetch;
    globalThis.getComputedStyle = prevGcs;
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('openLibraryEntityChat 跨角色直达目标分支存档并在 TT/MVU 大存档保存锁超时时自动重试', async () => {
  const { openLibraryEntityChat } = await import('../src/modules/char-library-backend.js');
  // 场景 A：标准酒馆先 unshallow 再预置 char.chat + 透传 chatFile，直接加载三号存档（绝不先拉起 5.5MB 一号存档）
  const loadedChats = [];
  let openCalls = 0;
  let editCalls = 0;
  const formPoles = {
    form_create: { getAttribute: k => (k === 'actiontype' ? 'editcharacter' : null) },
    avatar_url_pole: { value: 'daoyuan.png' },
    selected_chat_pole: { value: 'chat1' },
  };
  const mockDoc = { getElementById: id => formPoles[id] || null };
  const charsA = [{ name: '道渊', avatar: 'daoyuan.png', chat: 'chat1', shallow: true }];
  const coreA = {
    isChatSaving: false,
    async unshallowCharacter(idx) {
      if (charsA[idx].shallow) {
        charsA[idx] = { name: '道渊', avatar: 'daoyuan.png', chat: 'chat1', shallow: false };
      }
    },
    async createOrEditCharacter() {
      editCalls += 1;
    },
  };
  const ctxA = {
    characterId: undefined,
    groupId: null,
    characters: charsA,
    getCurrentChatId() {
      return this.characterId != null ? this.characters[this.characterId]?.chat : '';
    },
    async selectCharacterById(id, opts) {
      assert.equal(opts.chatFile, 'chat3');
      this.characterId = id;
      loadedChats.push(this.characters[id].chat);
      formPoles.selected_chat_pole.value = this.characters[id].chat;
    },
    async openCharacterChat(stem) {
      openCalls += 1;
      this.characters[this.characterId].chat = stem;
    },
  };

  await openLibraryEntityChat(
    ctxA,
    { kind: 'char', chid: 0, avatar: 'daoyuan.png' },
    { chatStem: 'chat3.jsonl', doc: mockDoc, coreModule: coreA, saveWaitMs: 500, savePollMs: 5, retryDelays: [10, 10] },
  );
  assert.deepEqual(loadedChats, ['chat3'], '应一步直达目标分支存档，不白白加载默认一号大存档');
  assert.equal(openCalls, 0, '一步直达后无需重复调用 openCharacterChat');
  assert.equal(editCalls, 1, '一步直达后应持久化默认存档指针');

  // 场景 B：TT 宿主忽略 chatFile 退化为两段跳，且 MVU 触发大存档写盘导致 openCharacterChat 抛出 condition timeout -> 自动等待并重试成功
  const charsB = [{ name: '道渊', avatar: 'daoyuan.png', chat: 'chat1' }];
  let attempts = 0;
  const coreB = { isChatSaving: false };
  const ctxB = {
    characterId: undefined,
    groupId: null,
    characters: charsB,
    chatId: '',
    getCurrentChatId() {
      return this.chatId;
    },
    async selectCharacterById(id) {
      this.characterId = id;
      this.characters[id].chat = 'chat1';
      this.chatId = 'chat1';
    },
    async openCharacterChat(stem) {
      attempts += 1;
      if (attempts <= 2) {
        throw new Error('Timed out waiting for condition to be true');
      }
      this.characters[this.characterId].chat = stem;
      this.chatId = stem;
    },
  };

  await openLibraryEntityChat(
    ctxB,
    { kind: 'char', chid: 0, avatar: 'daoyuan.png' },
    { chatStem: 'chat3', doc: mockDoc, coreModule: coreB, saveWaitMs: 500, savePollMs: 5, retryDelays: [10, 15, 20] },
  );
  assert.equal(attempts, 3, '遇到原生 1 秒保存锁超时后应自动退避重试直至切入三号存档');
  assert.equal(ctxB.chatId, 'chat3');

  // 场景 C：点默认存档（pretargeted=false）或点当前已打开存档，绝不重复调用 openCharacterChat / createOrEditCharacter
  let openCallsC = 0;
  let editCallsC = 0;
  const charsC = [{ name: '道渊', avatar: 'daoyuan.png', chat: 'chat1' }];
  const coreC = {
    isChatSaving: false,
    async createOrEditCharacter() {
      editCallsC += 1;
    },
  };
  const ctxC = {
    characterId: undefined,
    groupId: null,
    characters: charsC,
    getCurrentChatId() {
      return this.characterId != null ? this.characters[this.characterId]?.chat : '';
    },
    async selectCharacterById(id) {
      this.characterId = id;
    },
    async openCharacterChat(stem) {
      openCallsC += 1;
      this.characters[this.characterId].chat = stem;
    },
  };
  await openLibraryEntityChat(
    ctxC,
    { kind: 'char', chid: 0, avatar: 'daoyuan.png' },
    { chatStem: 'chat1', doc: mockDoc, coreModule: coreC, saveWaitMs: 200, savePollMs: 5, retryDelays: [10] },
  );
  assert.equal(openCallsC, 0, '选卡后已在默认存档时不应二次重载 openCharacterChat');
  assert.equal(editCallsC, 0, '默认存档未改动指针时不应多余触发 createOrEditCharacter');

  await openLibraryEntityChat(
    ctxC,
    { kind: 'char', chid: 0, avatar: 'daoyuan.png' },
    { chatStem: 'chat1', doc: mockDoc, coreModule: coreC, saveWaitMs: 200, savePollMs: 5, retryDelays: [10] },
  );
  assert.equal(openCallsC, 0, '同角色点击当前已在聊的存档不应触发重复重载');

  // 场景 D：selectCharacterById 因宿主保存/生成静默未切卡时，应回滚 pretargeted char.chat 并拦截 openCharacterChat
  let wrongOpenCalls = 0;
  const charsD = [
    { name: '旧角色', avatar: 'old.png', chat: 'old_chat' },
    { name: '道渊', avatar: 'daoyuan.png', chat: 'chat1' },
  ];
  const ctxD = {
    characterId: 0,
    groupId: null,
    characters: charsD,
    getCurrentChatId() {
      return this.characters[this.characterId]?.chat || '';
    },
    async selectCharacterById() {
      // 模拟酒馆原生 isChatSaving 时静默 return（characterId 仍停在 0）
    },
    async openCharacterChat() {
      wrongOpenCalls += 1;
    },
  };
  await assert.rejects(
    () =>
      openLibraryEntityChat(
        ctxD,
        { kind: 'char', chid: 1, avatar: 'daoyuan.png' },
        { chatStem: 'chat3', doc: mockDoc, coreModule: { isChatSaving: false }, saveWaitMs: 200, savePollMs: 5 },
      ),
    /正在保存或生成/,
  );
  assert.equal(charsD[1].chat, 'chat1', '切卡静默失败时必须恢复预置前的 char.chat');
  assert.equal(wrongOpenCalls, 0, '切卡失败时绝不能在旧角色上误调 openCharacterChat');
});

test('v0.9.80: TT 聊天 DOM 虚拟化让位 + 全局世界书快捷 × 关闭 + char-world-dock 防定时回顶 + 无限拖拽五子棋与黑白先手切换', async () => {
  const {
    createPerfEngine,
    detectHostChatVirtualization,
    shouldYieldChatDomToHost,
  } = await import('../src/shell/perf-engine.js');
  const { createCharWorldDock } = await import('../src/modules/char-world-dock.js');
  const { createSettingsStore } = await import('../src/core/schema.js');
  const miniMod = await import('../src/modules/mini-games.js');

  // 1) TauriTavern / ChatSurface 聊天 DOM 虚拟化自动让位：绝不删 .mes、绝不插 #show_more_messages、绝不挂 stm-mes-hibernate
  {
    const harness = createMiniDomHarness();
    const doc = harness.doc;
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    for (let i = 5; i < 40; i += 1) {
      const m = doc.createElement('div');
      m.className = 'mes';
      m.setAttribute('mesid', String(i));
      chatEl.append(m);
    }
    doc.body.append(chatEl);

    const fakeTtRoot = {
      document: doc,
      __TAURI_INTERNALS__: {},
      navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14) Tauri' },
      innerWidth: 390,
      innerHeight: 800,
    };
    assert.equal(shouldYieldChatDomToHost(fakeTtRoot, doc, null), true, 'TT 环境应自动让位宿主聊天 DOM 虚拟化');

    const ctxTt = { powerUserSettings: { chat_truncation: 50, streaming_fps: 30 }, chat: [] };
    const store = createSettingsStore({ getContext: () => ({ extensionSettings: {} }) });
    store.update({ shellEnabled: true, modules: { ...store.get().modules, turbo: true } });

    const perf = createPerfEngine({ store, getContext: () => ctxTt, root: fakeTtRoot });
    perf.refresh({ forcePrune: true });

    const mesCountAfter = [...chatEl.children].filter(n => n.classList?.contains('mes')).length;
    assert.equal(mesCountAfter, 35, 'TT 下流畅引擎绝不能删除任何 .mes 节点');
    assert.equal(doc.getElementById('show_more_messages'), null, 'TT 下绝不能向 #chat 头部插入 #show_more_messages');
    assert.equal(ctxTt.powerUserSettings.chat_truncation, 50, 'TT 下不应篡改原生 chat_truncation');
    assert.equal(
      [...chatEl.children].some(n => n.classList?.contains('stm-mes-hibernate')),
      false,
      'TT 下绝不能给 .mes 挂 stm-mes-hibernate 破坏虚拟化投影高度',
    );
    perf.destroy();

    // 非 TT 浏览器但显式带有 data-chat-surface 标记同样触发让位探测
    chatEl.dataset.chatSurface = 'bounded';
    assert.equal(
      detectHostChatVirtualization({ document: doc, navigator: { userAgent: 'Chrome' } }, doc, null),
      true,
    );
  }

  // 2) 全局世界书胶囊快捷 × 关闭 + char-world-dock 后台 SETTINGS_UPDATED 零重绘防回顶（主页名录 & 世界书正文）
  {
    const prevDoc = globalThis.document;
    const prevWin = globalThis.window;
    const harness = createMiniDomHarness();
    const doc = harness.doc;
    globalThis.document = doc;
    globalThis.window = { document: doc, innerWidth: 400, innerHeight: 800 };

    try {
      const { primeHostWorldInfoModule } = await import('../src/modules/char-world-backend.js?v=0.9.88');
      const mockWiMod80 = {
        world_names: ['全球通用书', '角色主书A'],
        selected_world_info: ['全球通用书'],
        world_info: { charLore: [] },
      };
      await primeHostWorldInfoModule({ worldInfoModule: mockWiMod80 });
      const worldSelect = doc.createElement('select');
      worldSelect.id = 'world_info';
      worldSelect.multiple = true;
      for (const name of ['全球通用书', '角色主书A']) {
        const opt = doc.createElement('option');
        opt.value = name;
        opt.textContent = name;
        opt.selected = name === '全球通用书';
        worldSelect.append(opt);
      }
      doc.body.append(worldSelect);

      const chars = Array.from({ length: 80 }, (_, idx) => ({
        name: `角色_${idx}`,
        avatar: `char_${idx}.png`,
        chat: `chat_${idx}`,
        data: { name: `角色_${idx}`, extensions: { world: idx === 0 ? '角色主书A' : '' } },
      }));
      const ctx = {
        characterId: 0,
        groupId: null,
        chatId: 'chat_0',
        characters: chars,
        groups: [],
        extensionSettings: {},
        worldInfo: { globalSelect: ['全球通用书'] },
        worldNames: ['全球通用书', '角色主书A'],
        async loadWorldInfo(name) {
          return {
            entries: {
              0: {
                uid: 0,
                comment: `${name} 条目一`,
                content: '很长很长的正文内容\n'.repeat(40),
                constant: true,
                disable: false,
                key: [],
              },
            },
          };
        },
        saveSettingsDebounced() {},
      };
      const store = createSettingsStore({ getContext: () => ctx });
      store.update({
        shellEnabled: true,
        modules: { ...store.get().modules, charCard: true, worldBook: true, charWorld: true },
      });

      const dock = createCharWorldDock({ getContext: () => ctx, store });
      dock.open('world');
      await new Promise(r => setTimeout(r, 30));

      const chips = [...doc.querySelectorAll('.stm-cw-book-chip')];
      const chipName = c => c.querySelector?.('.stm-cw-book-chip-name')?.textContent || c.title || '';
      const globalChip = chips.find(c => chipName(c) === '全球通用书');
      const primaryChip = chips.find(c => chipName(c) === '角色主书A');
      assert.ok(globalChip, '应渲染已挂载的全局世界书胶囊');
      assert.ok(globalChip.querySelector('.stm-cw-book-chip-close'), '全局世界书胶囊应自带快捷 × 关闭按钮');
      assert.equal(
        primaryChip?.querySelector('.stm-cw-book-chip-close') || null,
        null,
        '非全局的角色主书胶囊不应误显全局关闭 ×',
      );

      // 后台无关 SETTINGS_UPDATED 触发 refresh()：状态签名未变，正文 DOM 节点与滚动位必须零重建保留
      const bodyBefore = doc.querySelector('.stm-cw-dock-body');
      const cardBefore = bodyBefore?.firstElementChild;
      bodyBefore.scrollTop = 320;
      dock.refresh();
      assert.equal(
        doc.querySelector('.stm-cw-dock-body')?.firstElementChild,
        cardBefore,
        '状态未变时 refresh() 应零重建 DOM，绝不让世界书阅读或正文回顶',
      );
      assert.equal(bodyBefore.scrollTop, 320, '滚动条位置应纹丝不动');

      // 点击全局世界书胶囊上的 × 按钮应一键关闭该全局世界书
      globalChip.querySelector('.stm-cw-book-chip-close').click();
      await new Promise(r => setTimeout(r, 20));
      const chipsAfterClose = [...doc.querySelectorAll('.stm-cw-book-chip')];
      assert.equal(
        chipsAfterClose.some(c => chipName(c) === '全球通用书'),
        false,
        '点 × 后应立即关闭并移除该全局世界书',
      );

      // 主页未选角色打开角色名录：后台 refresh() 同样零重建防回弹
      dock.close();
      ctx.characterId = undefined;
      ctx.chatId = '';
      dock.open('char');
      await new Promise(r => setTimeout(r, 20));
      const dirListBefore = doc.querySelector('.stm-cw-dir-list');
      assert.ok(dirListBefore, '主页打开角色档案应显示角色与群聊名录');
      dirListBefore.scrollTop = 480;
      dock.refresh();
      assert.equal(
        doc.querySelector('.stm-cw-dir-list'),
        dirListBefore,
        '主页角色名录在无关 SETTINGS_UPDATED 时应零重建绝不回弹',
      );
      assert.equal(dirListBefore.scrollTop, 480);

      dock.destroy();
    } finally {
      globalThis.document = prevDoc;
      globalThis.window = prevWin;
    }
  }

  // 3) 无限可拖拽五子棋核心逻辑（负坐标成五 + 执黑/执白 AI 博弈 + UI 切换执白后手自动天元落子）
  {
    const stones = new Map();
    for (let i = 0; i < 5; i += 1) {
      stones.set(miniMod.gomokuKey(-12 + i, 8 + i), 2);
    }
    const infWin = miniMod.checkInfiniteGomokuWinner(stones, -10, 10);
    assert.equal(infWin?.winner, 2, '无限棋盘应支持负坐标斜向五连判胜');
    assert.equal(infWin?.line?.length, 5);

    // 玩家执白(2)形成四连，电脑执黑(1)必须精准拦截
    const defMap = new Map([
      [miniMod.gomokuKey(-5, -5), 2],
      [miniMod.gomokuKey(-5, -4), 2],
      [miniMod.gomokuKey(-5, -3), 2],
      [miniMod.gomokuKey(-5, -2), 2],
    ]);
    const aiBlock = miniMod.pickInfiniteGomokuAiMove(defMap, 1, 'normal', () => 0.5);
    assert.ok(
      aiBlock && aiBlock[0] === -5 && (aiBlock[1] === -6 || aiBlock[1] === -1),
      '无限棋盘电脑执黑应精准拦截玩家白棋负坐标四连',
    );

    const prevDoc = globalThis.document;
    const prevLS = globalThis.localStorage;
    const harness = createMiniDomHarness();
    const doc = harness.doc;
    const memStore = new Map();
    globalThis.document = doc;
    globalThis.localStorage = {
      getItem: k => (memStore.has(k) ? memStore.get(k) : null),
      setItem: (k, v) => memStore.set(k, String(v)),
      removeItem: k => memStore.delete(k),
    };
    try {
      const mount = doc.createElement('div');
      doc.body.append(mount);
      const inst = miniMod.createMiniGameInstance('gomoku', { doc, container: mount });
      const sideBtn = mount.querySelector('.stm-gg-side-btn');
      const centerBtn = mount.querySelector('.stm-gg-center-btn');
      assert.ok(sideBtn && centerBtn, '五子棋工具栏应提供「执黑/执白」切换与「回中」按钮');
      assert.ok((sideBtn.innerHTML || '').includes('执黑'));

      // 切换为执白后手：电脑应自动落黑子于天元 (0, 0)
      sideBtn.click();
      assert.ok((sideBtn.innerHTML || '').includes('执白'), '点击后应切换为执白后手');
      assert.ok(
        (mount.querySelector('.stm-ggomoku-svg')?.innerHTML || '').includes('is-black'),
        '切换执白后电脑应自动执黑先落天元一子',
      );
      inst.destroy();
    } finally {
      globalThis.document = prevDoc;
      globalThis.localStorage = prevLS;
    }
  }
});

test('v0.9.81: 预设缝合插到分组内条目后自动归入原分组(含TT范围型entryGrouping) + 点击/刷新热路径性能清淤', async () => {
  const { stitchPromptEntriesIntoCurrent } = await import('../src/modules/preset-stitch.js');
  const { readPresetPromptGroups } = await import('../src/modules/preset-backend.js');
  const { syncSurfaceOpacityGuard, clearSurfaceOpacityGuard } = await import('../src/core/env.js');
  const { createFloatCapsule } = await import('../src/shell/float-capsule.js');
  const { createFloorActions } = await import('../src/shell/floor-actions.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  // 1) 范围型 entryGrouping（TT/柏宝箱常见格式）：插到分组末尾条目 p2 后且未勾选新建分组 -> 必须留在原分组内并顺延 endIdentifier
  {
    const oai = {
      prompts: [
        { identifier: 'p1', name: '文风·起', role: 'system', content: 'A' },
        { identifier: 'p2', name: '文风·止', role: 'system', content: 'B' },
        { identifier: 'p3', name: '其他条目', role: 'system', content: 'C' },
      ],
      prompt_order: [
        {
          character_id: 100001,
          order: [
            { identifier: 'p1', enabled: true },
            { identifier: 'p2', enabled: true },
            { identifier: 'p3', enabled: true },
          ],
        },
      ],
      extensions: {
        entryGrouping: [
          { id: 'grp_style', name: '文风模块', startIdentifier: 'p1', endIdentifier: 'p2', mode: 'inclusive' },
        ],
      },
    };
    const res = stitchPromptEntriesIntoCurrent(
      oai,
      [
        { identifier: 'src_1', name: '缝入细节1', role: 'system', content: 'X', enabled: true },
        { identifier: 'src_2', name: '缝入细节2', role: 'system', content: 'Y', enabled: true },
      ],
      { placement: 'after', afterIdentifier: 'p2', enableMode: 'keep', createGroup: false },
    );
    assert.equal(res.ok, true);
    assert.equal(res.group, null, '未勾选新建分组时 group 应保持 null');
    assert.equal(res.inheritedGroup?.name, '文风模块', '应自动识别并继承锚点条目原有分组');
    const orderIds = oai.prompt_order[0].order.map(x => x.identifier);
    assert.deepEqual(
      orderIds,
      ['p1', 'p2', res.createdIdentifiers[0], res.createdIdentifiers[1], 'p3'],
      '缝入条目应紧贴在指定条目 p2 之后',
    );
    assert.equal(
      oai.extensions.entryGrouping[0].endIdentifier,
      res.createdIdentifiers[1],
      '范围型 entryGrouping 的 endIdentifier 应顺延覆盖新缝入条目，绝不掉到分组外面',
    );
    const groupsAfter = readPresetPromptGroups(oai);
    assert.equal(groupsAfter.prompts[res.createdIdentifiers[0]]?.groupId, 'grp_style');
    assert.equal(groupsAfter.prompts[res.createdIdentifiers[1]]?.groupId, 'grp_style');
  }

  // 2) syncSurfaceOpacityGuard 热路径直读 CSS 变量：0 次 body 插拔探针 + 缓存命中
  {
    const harness = createMiniDomHarness();
    const doc = harness.doc;
    let bodyAppendCount = 0;
    const origAppendChild = doc.body.appendChild.bind(doc.body);
    doc.body.appendChild = node => {
      bodyAppendCount += 1;
      return origAppendChild(node);
    };
    const rootMock = {
      document: doc,
      getComputedStyle(el) {
        if (el === doc.documentElement) {
          return {
            getPropertyValue(prop) {
              if (prop === '--SmartThemeBlurTintColor') return 'rgba(24, 24, 28, 0.94)';
              if (prop === '--SmartThemeBodyColor') return '#ebedf2';
              return '';
            },
          };
        }
        return { backgroundColor: '' };
      },
    };
    const r1 = syncSurfaceOpacityGuard(rootMock);
    const r2 = syncSurfaceOpacityGuard(rootMock);
    assert.equal(r1.applied, false);
    assert.equal(r2.tone, 'dark');
    assert.equal(bodyAppendCount, 0, '常规 #hex/rgba 主题变量应直读，0 次往 body 插拔探针节点');
    clearSurfaceOpacityGuard(rootMock);
  }

  // 3) 悬浮胶囊平时绝不常驻 passive:false touchstart 监听器，且点击 #chat 内元素时 0 次 getComputedStyle
  {
    const harness = createMiniDomHarness();
    const doc = harness.doc;
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    const mes = doc.createElement('div');
    mes.className = 'mes';
    const mesText = doc.createElement('div');
    mesText.className = 'mes_text';
    const span = doc.createElement('span');
    span.textContent = '正文点击目标';
    mesText.append(span);
    mes.append(mesText);
    chatEl.append(mes);
    doc.body.append(chatEl);

    const passiveFalseTouchListeners = [];
    const origAdd = doc.addEventListener.bind(doc);
    doc.addEventListener = (type, fn, opts) => {
      if (type === 'touchstart' && opts && opts.passive === false) {
        passiveFalseTouchListeners.push(fn);
      }
      return origAdd(type, fn, opts);
    };

    let computedCallsDuringClick = 0;
    let countingClicks = false;
    const fakeRoot = {
      document: doc,
      innerWidth: 390,
      innerHeight: 800,
      navigator: { userAgent: 'Android Chrome' },
      getComputedStyle() {
        if (countingClicks) computedCallsDuringClick += 1;
        return {
          position: 'static',
          display: 'block',
          visibility: 'visible',
          opacity: '1',
          pointerEvents: 'auto',
          zIndex: 'auto',
        };
      },
    };
    const ctx = { characterId: 0, characters: [{ avatar: 'a.png', name: 'A' }], extensionSettings: {} };
    const store = createSettingsStore({ getContext: () => ctx });
    store.update({ shellEnabled: true, floatCapsuleEnabled: true });

    const cap = createFloatCapsule({ store, getContext: () => ctx, root: fakeRoot });
    cap.refresh();
    assert.equal(
      passiveFalseTouchListeners.length,
      0,
      '平时绝不可在 document 上常驻 passive:false 的 touchstart 监听器阻塞移动端滚动与点击',
    );

    // 模拟在 #chat 正文内按下点击：应 0 次 getComputedStyle 快筛短路
    countingClicks = true;
    doc.dispatchEvent({
      type: 'pointerdown',
      button: 0,
      clientX: 100,
      clientY: 200,
      target: span,
      composedPath: () => [span, mesText, mes, chatEl, doc.body, doc.documentElement],
    });
    countingClicks = false;
    assert.equal(
      computedCallsDuringClick,
      0,
      '点击 #chat 内部元素时悬浮胶囊热路径应 0 次调用 getComputedStyle',
    );

    // 进入点选收纳模式才按需挂载 touchstart，退出后立即卸载
    cap.startPickMode();
    assert.equal(passiveFalseTouchListeners.length, 1, '开启点选模式时才按需挂接 touchstart');
    cap.stopPickMode();
    cap.destroy();
  }

  // 4) floorActions.refresh({ lightweight: true }) 同主题同视口下不重复全量重扫楼层
  {
    const harness = createMiniDomHarness();
    const doc = harness.doc;
    const chatEl = doc.createElement('div');
    chatEl.id = 'chat';
    for (let i = 0; i < 6; i += 1) {
      const m = doc.createElement('div');
      m.className = 'mes';
      m.setAttribute('mesid', String(i));
      const blk = doc.createElement('div');
      blk.className = 'mes_block';
      m.append(blk);
      chatEl.append(m);
    }
    doc.body.append(chatEl);

    let styleCalls = 0;
    const fakeRoot = {
      document: doc,
      innerWidth: 390,
      innerHeight: 800,
      getComputedStyle() {
        styleCalls += 1;
        return { display: 'block', position: 'static', visibility: 'visible', opacity: '1' };
      },
    };
    const store = createSettingsStore({ getContext: () => ({ extensionSettings: {} }) });
    store.update({ shellEnabled: true, floorActionsBottom: true });
    const fa = createFloorActions({ store, getContext: () => ({}), root: fakeRoot });
    fa.refresh();
    const afterFirst = styleCalls;
    fa.refresh({ lightweight: true });
    fa.refresh({ lightweight: true });
    assert.equal(
      styleCalls,
      afterFirst,
      '后台 SETTINGS_UPDATED 轻量刷新且主题/视口未变时，楼底条不应反复全量调用 getComputedStyle',
    );
    fa.destroy();
  }
});

test('v0.9.82: TauriTavern ChatSurface 虚拟容器兼容（观月居中校准、Aa排版与楼底操作条均支持非直接子代 .mes）', async () => {
  const { buildPageOverrideCss } = await import('../src/shell/atmosphere.js');
  const { createFloorActions } = await import('../src/shell/floor-actions.js');
  const { createSettingsStore } = await import('../src/core/schema.js');

  const css = buildPageOverrideCss(
    {
      fontSizePx: 17,
      fontScale: 100,
      paddingX: 16,
      desktopPaddingX: 24,
      lineHeight: 185,
      paragraphIndent: 'indent',
      paragraphIndentEm: 2,
      fontChoice: 'serif',
      hideAvatars: false,
      bookPageFlow: true,
      bodyColor: '#37352f',
      quoteColor: '#526c78',
      emColor: '#686762',
      quoteStyle: 'marker',
      emStyle: 'underline',
      emItalic: 'normal',
    },
    { readerActive: true, backdropLive: false, isNotionTheme: true, isLightSurface: true },
  );
  assert.equal(
    /#chat[^>\n]*>\s*\.mes(?![a-zA-Z0-9_-])/.test(css),
    false,
    'buildPageOverrideCss 不得使用 #chat > .mes 直接子代选择器，以兼容 TT ChatSurface 虚拟容器包裹层',
  );
  assert.ok(
    css.includes('#chat#chat:not(.jd-bookshelf-home) .mes:not(.smallSysMes) > .mes_block'),
    '观月札记居中校准应使用后代选择器命中 TT 虚拟容器内的 .mes',
  );

  // 模拟 TT ChatSurface 在 #chat 内包了一层虚拟容器 div，.mes 不再是 #chat 直接子元素
  const harness = createMiniDomHarness();
  const doc = harness.doc;
  const chatEl = doc.createElement('div');
  chatEl.id = 'chat';
  const virtualWrap = doc.createElement('div');
  virtualWrap.className = 'tt-chat-surface-list';
  const mes = doc.createElement('div');
  mes.className = 'mes last_mes';
  mes.setAttribute('mesid', '1');
  const blk = doc.createElement('div');
  blk.className = 'mes_block';
  mes.append(blk);
  virtualWrap.append(mes);
  chatEl.append(virtualWrap);
  doc.body.append(chatEl);

  const fakeRoot = {
    document: doc,
    innerWidth: 390,
    innerHeight: 800,
    getComputedStyle() {
      return { display: 'block', position: 'static', visibility: 'visible', opacity: '1' };
    },
  };
  const store = createSettingsStore({ getContext: () => ({ extensionSettings: {} }) });
  store.update({ shellEnabled: true, floorActionsBottom: true });
  const fa = createFloorActions({ store, getContext: () => ({}), root: fakeRoot });
  fa.refresh();
  assert.ok(
    blk.querySelector('.stm-floor-bar'),
    'TT ChatSurface 虚拟容器包裹 .mes 时，楼层底部操作条仍应正常挂载',
  );
  fa.destroy();
});

test('v0.9.83: 排版与背景支持引号内文字加粗、发光与光晕调色（持久化、CSS 生成与 Aa 交互完整生效）', async () => {
  const { createSettingsStore, normalizeVibeSnapshot } = await import('../src/core/schema.js');
  const { buildPageOverrideCss } = await import('../src/shell/atmosphere.js');
  const { createReaderDock } = await import('../src/shell/reader-dock.js');

  // 1. normalizeVibeSnapshot 正确归一化 quoteBold / quoteGlow / quoteGlowColor
  const snap = normalizeVibeSnapshot({
    quoteBold: true,
    quoteGlow: true,
    quoteGlowColor: '#F7DFE6',
  });
  assert.equal(snap.quoteBold, true);
  assert.equal(snap.quoteGlow, true);
  assert.equal(snap.quoteGlowColor, '#f7dfe6');

  const invalidSnap = normalizeVibeSnapshot({
    quoteBold: 'yes',
    quoteGlow: false,
    quoteGlowColor: 'not-a-color',
  });
  assert.equal(invalidSnap.quoteBold, false);
  assert.equal(invalidSnap.quoteGlow, false);
  assert.equal(invalidSnap.quoteGlowColor, '');

  // 2. buildPageOverrideCss 在深/浅底与自动/自定义光晕下生成预期样式，且不引入 #chat > .mes
  const darkAutoCss = buildPageOverrideCss(
    { quoteBold: true, quoteGlow: true, quoteGlowColor: '' },
    { readerActive: true, isLightSurface: false },
  );
  assert.ok(darkAutoCss.includes('font-weight: 700 !important;'), '开启引号加粗应输出 font-weight: 700');
  assert.ok(
    darkAutoCss.includes('text-shadow:') && darkAutoCss.includes('currentColor 78%'),
    '深底自动光晕应跟随 currentColor 发光',
  );
  assert.equal(
    /#chat[^>\n]*>\s*\.mes(?![a-zA-Z0-9_-])/.test(darkAutoCss),
    false,
    '引号加粗与发光样式须保持后代选择器兼容 TT ChatSurface',
  );

  const lightCustomCss = buildPageOverrideCss(
    { quoteBold: false, quoteGlow: true, quoteGlowColor: '#ff99cc' },
    { readerActive: true, isLightSurface: true },
  );
  assert.equal(lightCustomCss.includes('font-weight: 700'), false);
  assert.ok(
    lightCustomCss.includes('text-shadow:') && lightCustomCss.includes('#ff99cc 74%'),
    '浅底自定义光晕色应按自定义十六进制颜色生成柔和光晕',
  );

  // 3. Aa 抽屉「对话」托盘交互：加粗、发光、光晕调色与一键清空复位
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const harness = createMiniDomHarness();
  const doc = harness.doc;
  globalThis.document = doc;
  globalThis.window = {
    document: doc,
    innerWidth: 420,
    innerHeight: 820,
    getComputedStyle() {
      return { getPropertyValue: () => '' };
    },
  };

  try {
    const ctx = { extensionSettings: {}, powerUserSettings: {} };
    const store = createSettingsStore({ getContext: () => ctx });
    const dock = createReaderDock({ getContext: () => ctx, store });
    dock.open();

    const dockEl = doc.getElementById('stm-reader-dock');
    const quoteTrigger = [...dockEl.querySelectorAll('.stm-color-trigger')].find(
      btn => btn.querySelector('.stm-color-label')?.textContent === '对话',
    );
    assert.ok(quoteTrigger, '应渲染「对话」文字样式胶囊');
    quoteTrigger.click();

    const boldBtn = dockEl.querySelector('.stm-quote-bold-btn');
    const glowBtn = dockEl.querySelector('.stm-quote-glow-btn');
    assert.ok(boldBtn && glowBtn, '点开「对话」托盘后应显示「加粗」与「发光」开关');
    assert.equal(dockEl.querySelector('.stm-quote-glow-row'), null, '未开启发光时不展开光晕色盘');

    boldBtn.click();
    assert.equal(store.get().vibe.quoteBold, true, '点击「加粗」应写入 vibe.quoteBold = true');

    dockEl.querySelector('.stm-quote-glow-btn').click();
    assert.equal(store.get().vibe.quoteGlow, true, '点击「发光」应写入 vibe.quoteGlow = true');

    const glowRow = dockEl.querySelector('.stm-quote-glow-row');
    assert.ok(glowRow, '开启「发光」后应在下方展开「光晕」色盘行');
    const sakuraDot = [...glowRow.querySelectorAll('.stm-swatch-dot')].find(dot =>
      String(dot.title || '').includes('樱雾粉'),
    );
    assert.ok(sakuraDot, '光晕色盘应提供预设梦幻光晕色点');
    sakuraDot.click();
    assert.equal(store.get().vibe.quoteGlowColor, '#f7dfe6', '点选光晕色点应持久化至 vibe.quoteGlowColor');

    const quotePill = [...dockEl.querySelectorAll('.stm-color-pill')].find(
      p => p.querySelector('.stm-color-label')?.textContent === '对话',
    );
    assert.equal(
      quotePill.querySelector('.stm-color-state')?.textContent,
      '粗·光',
      '同时开启加粗与发光时胶囊状态应简洁提示「粗·光」',
    );

    const clearBtn = quotePill.querySelector('.stm-color-reset');
    assert.ok(clearBtn, '自定义对话样式后应出现单槽恢复默认按钮');
    clearBtn.click();
    assert.equal(store.get().vibe.quoteBold, false);
    assert.equal(store.get().vibe.quoteGlow, false);
    assert.equal(store.get().vibe.quoteGlowColor, '');

    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.84: 全处手输 #RRGGBB 色号 + 《失物招领》#sheld::before 顶栏避让 + 续写/重生成置底 + 跳楼落顶与残缺</think>过滤', async () => {
  const { createSettingsStore, parseHexColorInput } = await import('../src/core/schema.js');
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');
  const { createReaderDock } = await import('../src/shell/reader-dock.js');
  const { createTopbar, detectSheldTopHeader } = await import('../src/shell/topbar.js');
  const { createReadingTools, extractFloorCatalogTitle } = await import('../src/shell/reading-tools.js');

  // 1. 宽松十六进制色号解析
  assert.equal(parseHexColorInput('E2CAA5'), '#e2caa5');
  assert.equal(parseHexColorInput(' #F7DFE6 '), '#f7dfe6');
  assert.equal(parseHexColorInput('abc'), '#aabbcc');
  assert.equal(parseHexColorInput('#fff'), '#ffffff');
  assert.equal(parseHexColorInput('not-hex'), '');

  // 2. 设置中心面板自定义配色 + Aa 抽屉文字/底纹/光晕全部支持直接输入色号
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const harness = createMiniDomHarness();
  const doc = harness.doc;
  const sheld = doc.createElement('div');
  sheld.id = 'sheld';
  const chat = doc.createElement('div');
  chat.id = 'chat';
  sheld.append(chat);
  doc.body.append(sheld);

  let fakeBeforeStyle = { content: '""', display: 'block', position: 'static', height: '66px' };
  const fakeWin = {
    document: doc,
    innerWidth: 420,
    innerHeight: 820,
    getComputedStyle(el, pseudo) {
      if (el === sheld && pseudo === '::before') return fakeBeforeStyle;
      if (el === chat && !pseudo) return { scrollPaddingTop: '66px', paddingTop: '66px' };
      return { getPropertyValue: () => '' };
    },
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.document = doc;
  globalThis.window = fakeWin;

  try {
    const ctx = { extensionSettings: {}, powerUserSettings: {} };
    const store = createSettingsStore({ getContext: () => ctx });
    store.update({ uiTheme: { mode: 'custom', surfaceColor: '#1b1d23' } });

    const dlg = createSettingsDialog({
      getContext: () => ctx,
      store,
    });
    dlg.open('settings');
    const surfaceHexInput = [...doc.querySelectorAll('.stm-ui-theme-hex-input')].find(
      el => el.dataset?.uiThemeHex === 'surfaceColor',
    );
    assert.ok(surfaceHexInput, '面板自定义配色应渲染可直接输入的色号文本框');
    surfaceHexInput.value = '2a3b40';
    surfaceHexInput.dispatchEvent({ type: 'change' });
    assert.equal(store.get().uiTheme.surfaceColor, '#2a3b40', '输入不带 # 的 6 位色号应自动归一化并持久化');
    dlg.destroy();

    const rDock = createReaderDock({ getContext: () => ctx, store });
    rDock.open();
    const rEl = doc.getElementById('stm-reader-dock');
    const quoteTrig = [...rEl.querySelectorAll('.stm-color-trigger')].find(
      b => b.querySelector('.stm-color-label')?.textContent === '对话',
    );
    quoteTrig.click();
    const quoteHex = [...rEl.querySelectorAll('.stm-hex-code-input')].find(
      el => el.dataset?.hexKind === 'text-quote',
    );
    assert.ok(quoteHex, 'Aa 对话色盘应提供手动色号输入框');
    quoteHex.value = 'e2caa5';
    quoteHex.dispatchEvent({ type: 'change' });
    assert.equal(store.get().vibe.quoteColor, '#e2caa5', 'Aa 对话手输色号应写入 vibe.quoteColor');

    rEl.querySelector('.stm-quote-glow-btn').click();
    const glowHex = [...rEl.querySelectorAll('.stm-hex-code-input')].find(
      el => el.dataset?.hexKind === 'glow-quote',
    );
    assert.ok(glowHex, '开启发光后光晕色盘应提供手动色号输入框');
    glowHex.value = '#f5a';
    glowHex.dispatchEvent({ type: 'change' });
    assert.equal(store.get().vibe.quoteGlowColor, '#ff55aa', '光晕手输 3 位缩写色号应自动展开为 6 位');
    rDock.destroy();

    // 3. 《失物招领》#sheld::before 流式头部检测与清理
    assert.equal(detectSheldTopHeader(doc, fakeWin), true, '66px 流式 #sheld::before 应被准确识别');
    const topbar = createTopbar({
      getContext: () => ctx,
      store,
      onToggleReader() {},
      onOpenSettings() {},
      onOpenPreset() {},
      onOpenApi() {},
      onOpenCharWorld() {},
      onBackHome() {},
    });
    topbar.refresh();
    assert.equal(
      doc.body.classList.contains('stm-sheld-top-header'),
      true,
      '命中 #sheld::before 流式头部时应挂上 stm-sheld-top-header 类',
    );
    fakeBeforeStyle = { content: 'none', display: 'block', position: 'static', height: '0px' };
    assert.equal(detectSheldTopHeader(doc, fakeWin), false, '普通主题 content:none 不得误触发');
    fakeBeforeStyle = { content: '""', display: 'block', position: 'fixed', height: '66px' };
    assert.equal(detectSheldTopHeader(doc, fakeWin), false, 'fixed 装饰层不得误触发');
    topbar.destroy();
    assert.equal(doc.body.classList.contains('stm-sheld-top-header'), false, '销毁顶栏时应清理类名');

    // 4. 楼层目录过滤预填导致的残缺 </think> 与 <cot>/<status> 标签，且跳楼精准扣除顶栏高度
    const extractedOrphan = extractFloorCatalogTitle(
      '第一重：审理人格 · 玩家行为核查\n第二重：状态推演\n</think>\n<status>时间：雨夜</status>\n雨点敲在窗棂上，他推开了门。',
      { isUser: false, name: '角色' },
    );
    assert.equal(
      extractedOrphan.title,
      '雨点敲在窗棂上，他推开了门。',
      '仅有闭合 </think> 与 <status> 块时应剥离思考与状态栏，直接提取正文首句',
    );

    const extractedCot = extractFloorCatalogTitle(
      '<cot>内部规划</cot>\n<analysis>剧情核对</analysis>\n风从走廊尽头吹过来。',
      { isUser: false, name: '角色' },
    );
    assert.equal(extractedCot.title, '风从走廊尽头吹过来。');

    // 模拟 TT ChatSurface 虚拟容器包裹 .mes，验证跳楼能找到嵌套 .mes 并扣除 66px 顶栏高度
    const wrap = doc.createElement('div');
    wrap.className = 'tt-virtual-wrap';
    const mesEl = doc.createElement('div');
    mesEl.className = 'mes';
    mesEl.setAttribute('mesid', '42');
    mesEl.getBoundingClientRect = () => ({ top: 520, height: 180 });
    chat.getBoundingClientRect = () => ({ top: 0, height: 800 });
    chat.scrollTop = 300;
    let jumpedToTop = -1;
    chat.scrollTo = opts => {
      jumpedToTop = opts.top;
      chat.scrollTop = opts.top;
    };
    wrap.append(mesEl);
    chat.append(wrap);

    const tools = createReadingTools({
      getContext: () => ({ chat: [] }),
      root: fakeWin,
    });
    const okJump = await tools.jumpToFloor(42);
    assert.equal(okJump, true, '即使 .mes 被 TT 虚拟容器包裹也能成功定位跳楼');
    assert.equal(jumpedToTop, 300 + 520 - 66, '跳楼位置应精准扣掉顶栏留白使楼层顶紧贴顶栏下方');
    tools.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('v0.9.85: 世界书防乱序 + 自定义拖拽重排 + ZeoSeven IP 来源 204 修复 + 本地字体文件与本机字体名加载', async () => {
  const {
    LOCAL_FONT_SENTINEL,
    SYSTEM_FONT_PREFIX,
    normalizeCustomFontUrl,
    createSettingsStore,
  } = await import('../src/core/schema.js');
  const {
    saveLocalFontFile,
    loadLocalFontFile,
    clearLocalFontFile,
  } = await import('../src/core/local-font-store.js');
  const {
    readWorldInfoEntries,
    reorderWorldInfoBookEntry,
    convertEmbeddedCharacterBookToWorldInfo,
  } = await import('../src/modules/char-world-backend.js');
  const {
    buildPageOverrideCss,
    createAtmosphere,
    extractCustomFontFamilies,
    resolveCssRelativeUrls,
    rewriteCustomFontCss,
  } = await import('../src/shell/atmosphere.js');

  // 1. 修复 displayIndex === null 被 Number(null) 错判为 0 顶到最前 + 兼容 extensions.display_index
  const mixedBook = {
    entries: {
      '0': { uid: 0, comment: '未设序号条目', displayIndex: null, key: ['a'], content: 'A' },
      '1': { uid: 1, comment: '原第2条', displayIndex: 2, key: ['b'], content: 'B' },
      '2': { uid: 2, comment: '原第1条(仅在extensions)', extensions: { display_index: 1 }, key: ['c'], content: 'C' },
      '3': { uid: 3, comment: '未设序号条目2', displayIndex: '', key: ['d'], content: 'D' },
    },
  };
  const parsedOrder = readWorldInfoEntries(mixedBook).entries.map(e => e.uid);
  assert.deepEqual(
    parsedOrder,
    [2, 1, 0, 3],
    '已设 displayIndex/extensions.display_index 的条目应严格按序在前，null/空串绝不得被当成 0 冲到顶部',
  );

  // 角色卡内嵌书转换同样保留 null 兜底为数组自然顺序而不误归 0
  const cardConverted = convertEmbeddedCharacterBookToWorldInfo({
    entries: [
      { id: 10, comment: '首条', keys: ['k1'], content: 'c1', extensions: { display_index: null } },
      { id: 11, comment: '次条', keys: ['k2'], content: 'c2', extensions: { display_index: null } },
    ],
  });
  assert.equal(cardConverted.entries[10].displayIndex, 0);
  assert.equal(cardConverted.entries[11].displayIndex, 1);

  // 2. 自定义拖拽重排世界书条目并同步写入原生 displayIndex + extensions.display_index
  const moveRes = reorderWorldInfoBookEntry(mixedBook, 3, 2, 'before');
  assert.equal(moveRes.ok, true);
  assert.deepEqual(moveRes.orderedUids, [3, 2, 1, 0]);
  assert.equal(mixedBook.entries['3'].displayIndex, 0);
  assert.equal(mixedBook.entries['3'].extensions.display_index, 0);
  assert.equal(mixedBook.entries['2'].displayIndex, 1);
  assert.equal(mixedBook.entries['0'].displayIndex, 3);

  const afterRes = reorderWorldInfoBookEntry(mixedBook, 3, 1, 'after');
  assert.equal(afterRes.ok, true);
  assert.deepEqual(afterRes.orderedUids, [2, 1, 3, 0]);

  // 3. 自定义字体链接智能提取、ZeoSeven 网页转换与本机字体名识别
  assert.deepEqual(
    normalizeCustomFontUrl('https://fonts.zeoseven.com/items/993/'),
    {
      url: 'https://fontsapi.zeoseven.com/993/main/result.css',
      kind: 'url',
      convertedFromPage: true,
      label: '',
    },
    'ZeoSeven 字体详情页网址应自动转为 result.css 直链',
  );
  assert.equal(
    normalizeCustomFontUrl('@import url("https://cdn.example.com/fonts/result.css");').url,
    'https://cdn.example.com/fonts/result.css',
    '粘贴整段 @import CSS 代码应自动提取内部 URL',
  );
  assert.equal(
    normalizeCustomFontUrl('<link rel="stylesheet" href="https://cdn.example.com/a.css">').url,
    'https://cdn.example.com/a.css',
    '粘贴整段 <link> HTML 标签应自动提取 href URL',
  );
  assert.deepEqual(
    normalizeCustomFontUrl('猫啃什锦圆体'),
    {
      url: `${SYSTEM_FONT_PREFIX}猫啃什锦圆体`,
      kind: 'system',
      convertedFromPage: false,
      label: '猫啃什锦圆体',
    },
    '输入纯本机字体名应识别为 system-font:// 协议',
  );

  const sysCss = buildPageOverrideCss(
    { fontChoice: 'custom', customFontUrl: `${SYSTEM_FONT_PREFIX}猫啃什锦圆体` },
    { readerActive: true },
  );
  assert.ok(sysCss.includes('"猫啃什锦圆体"'), '本机字体名应直接前置进字体栈');

  // 4. resolveCssRelativeUrls / extractCustomFontFamilies / rewriteCustomFontCss
  const resolvedSpace = resolveCssRelativeUrls(
    'src: url("./My Font Bold.woff2") format("woff2");',
    'https://cdn.example.com/f/result.css',
  );
  assert.ok(
    resolvedSpace.includes('url("https://cdn.example.com/f/My%20Font%20Bold.woff2")'),
    '带空格的相对字体路径也应正确解析为绝对地址',
  );

  const rawFontCss = [
    '/* font-family: CommentNoise; */',
    'body { font-family: "ShouldNotMatch"; }',
    '@font-face { font-family: "LXGW Bright"; src: url("./reg.woff2") format("woff2"); font-weight: 400; }',
    '@font-face { font-family: "LXGW Bright Bold"; src: url("./bold.woff2") format("woff2"); font-weight: 700; }',
  ].join('\n');
  assert.deepEqual(extractCustomFontFamilies(rawFontCss), ['LXGW Bright', 'LXGW Bright Bold']);
  const rewritten = rewriteCustomFontCss(rawFontCss, 'https://cdn.example.com/f/result.css');
  assert.equal(rewritten.faceCount, 2);
  assert.equal(
    (rewritten.cssText.match(/font-family:"StmReaderCustomFont"/g) || []).length,
    2,
    '全部 @font-face 块内的 font-family 均应改写为 StmReaderCustomFont 且不受注释或 body 规则干扰',
  );

  // 5. ZeoSeven IP 来源 204 绕过：fetch 必须带 referrerPolicy: 'no-referrer'，并以外链 <link referrerpolicy="no-referrer"> 挂载
  const prevDoc = globalThis.document;
  const prevFetch = globalThis.fetch;
  const prevCreateObjUrl = globalThis.URL?.createObjectURL;
  const prevRevokeObjUrl = globalThis.URL?.revokeObjectURL;
  const harness = createMiniDomHarness();
  globalThis.document = harness.doc;
  const revokedUrls = [];
  if (globalThis.URL) {
    globalThis.URL.createObjectURL = () => 'blob:stm-test-local-font';
    globalThis.URL.revokeObjectURL = u => revokedUrls.push(u);
  }

  try {
    const ctx = {
      extensionSettings: {},
      powerUserSettings: {},
      characterId: 0,
      chatId: 'chat_font_test',
      characters: [{ name: '测试角色', avatar: 'a.png' }],
      chat: [{ name: '测试角色', is_user: false, mes: '雨停了。' }],
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.update({
      shellEnabled: true,
      modules: { reader: true },
      vibe: { fontChoice: 'custom', customFontUrl: 'https://fontsapi.zeoseven.com/993/main/result.css' },
    });
    const atm = createAtmosphere({
      getContext: () => ctx,
      store,
      isHomeCloaked: () => false,
      loadLocalFont: loadLocalFontFile,
    });
    atm.refresh();

    // 5a) HTTP 204 应诚实返回失败且不锁死重试
    let capturedFetchOpts = null;
    globalThis.fetch = async (_u, opts) => {
      capturedFetchOpts = opts;
      return {
        ok: true,
        status: 204,
        headers: { get: () => '' },
        async text() {
          return '';
        },
      };
    };
    const res204 = await atm.applyCustomFontNow();
    assert.equal(capturedFetchOpts?.referrerPolicy, 'no-referrer', '拉取远程字体 CSS 必须声明 no-referrer 避免 127.0.0.1 触发 ZeoSeven 204');
    assert.equal(res204.ok, false);
    assert.equal(res204.reason, 'http_204');

    // 5b) 正常 ZeoSeven 993 返回 200 时应以外链 <link referrerpolicy="no-referrer"> 挂载并把 "LXGW Bright" 写入覆盖样式
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      url: 'https://fontsapi.zeoseven.com/993/main/result.css',
      headers: { get: k => (k.toLowerCase() === 'content-type' ? 'text/css; charset=utf-8' : '') },
      async text() {
        return '@font-face{font-family:"LXGW Bright";src:url("./a.woff2")format("woff2");font-weight:400;}';
      },
    });
    const okRes = await atm.applyCustomFontNow();
    assert.equal(okRes.ok, true);
    const linkEl = harness.doc.getElementById('stm-reader-font-link');
    assert.ok(linkEl, '远程字体 CSS 应通过外链 <link> 挂载以确保分片 woff2 以字体域名为 Referer');
    assert.equal(linkEl.referrerPolicy, 'no-referrer');
    assert.equal(linkEl.href, 'https://fontsapi.zeoseven.com/993/main/result.css');
    const overrideEl = harness.doc.getElementById('stm-page-overrides');
    assert.ok(overrideEl?.textContent.includes('"LXGW Bright"'), '覆盖样式表应自动前置解析出的真实字体族名');

    // 5c) 本地字体文件保存、加载与清理
    const savedLocal = await saveLocalFontFile({
      name: 'MaokenRound.ttf',
      type: 'font/ttf',
      size: 1024,
    });
    assert.equal(savedLocal.name, 'MaokenRound.ttf');
    assert.equal((await loadLocalFontFile())?.name, 'MaokenRound.ttf');

    store.update({
      vibe: {
        fontChoice: 'custom',
        customFontUrl: LOCAL_FONT_SENTINEL,
        customFontLocalName: 'MaokenRound.ttf',
      },
    });
    const localRes = await atm.applyCustomFontNow();
    assert.equal(localRes.ok, true);
    assert.equal(localRes.kind, 'local');
    const faceStyle = harness.doc.getElementById('stm-reader-fontface');
    assert.ok(
      faceStyle?.textContent.includes('blob:stm-test-local-font') &&
        faceStyle?.textContent.includes('format("truetype")'),
      '本地字体文件应通过 ObjectURL 与正确 format 注册 @font-face',
    );

    atm.destroy();
    assert.ok(revokedUrls.includes('blob:stm-test-local-font'), '销毁时应释放本地字体 ObjectURL 防止内存泄漏');
    await clearLocalFontFile();
    assert.equal(await loadLocalFontFile(), null);
  } finally {
    globalThis.document = prevDoc;
    globalThis.fetch = prevFetch;
    if (globalThis.URL) {
      globalThis.URL.createObjectURL = prevCreateObjUrl;
      globalThis.URL.revokeObjectURL = prevRevokeObjUrl;
    }
  }
});

test('v0.9.86: 角色卡库排序切换生效 + 副通道4A流式收尾抢救 + 楼层目录中文隐藏块与可见正文提取 + 全部世界书完整书名换行', async () => {
  const { createSettingsStore } = await import('../src/core/schema.js');
  const { createCharLibraryModal } = await import('../src/modules/char-library-modal.js');
  const {
    requestAssistantCompletion,
    stripThinkingBlocks,
  } = await import('../src/modules/assistant-core.js');
  const {
    extractFloorCatalogTitle,
    buildFloorCatalogEntries,
    extractVisibleDomMesText,
  } = await import('../src/shell/reading-tools.js');

  // 1) 角色卡库浮窗：切换排序（最近聊过 -> 最早添加）与切换视图（网格 -> 列表）必须通过 store.update 持久生效
  const prevDoc = globalThis.document;
  const harness = createMiniDomHarness();
  globalThis.document = harness.doc;
  try {
    const ctx = {
      extensionSettings: {},
      characters: [
        { name: '新角色', avatar: 'new.png', date_added: 2000, date_last_chat: 3000 },
        { name: '老角色', avatar: 'old.png', date_added: 1000, date_last_chat: 1500 },
      ],
      groups: [],
    };
    const store = createSettingsStore({ getContext: () => ctx });
    const modal = createCharLibraryModal({ getContext: () => ctx, store });
    modal.open();

    const sortSel = harness.doc.querySelector('.stm-charlib-sort-select');
    assert.ok(sortSel, '角色卡库应渲染排序下拉框');
    assert.equal(sortSel.value, 'recent');
    sortSel.value = 'added_asc';
    sortSel.dispatchEvent({ type: 'change' });
    assert.equal(store.get().charLibrary.sortMode, 'added_asc', '切换排序为最早添加应立即写入 store.charLibrary.sortMode');
    const sortSelAfter = harness.doc.querySelector('.stm-charlib-sort-select');
    assert.equal(sortSelAfter.value, 'added_asc', '重绘后排序下拉框应保持在最早添加而非回弹最近聊过');

    modal.close();
    modal.destroy();
  } finally {
    globalThis.document = prevDoc;
  }

  // 2) 伴侣副 API 通道 4A/中转站流式收尾加固：
  // 2a) stripThinkingBlocks 遇到未闭合 <think> 后紧跟 JSON 主体时应抢救 JSON，遇到已进入 JSON 内的 <think> 字面量不截断
  const unclosedWithJson = stripThinkingBlocks(
    '<think>先构思两版人设...\n{"mode":"propose","reply":"好的","candidates":[{"name":"林雾","persona":"档案正文"}]}',
  );
  assert.ok(
    unclosedWithJson.cleanText.startsWith('{"mode":"propose"'),
    '未闭合 <think> 后紧跟完整 JSON 时应抢救 JSON 正文而非清空',
  );
  const literalInsideJson = stripThinkingBlocks(
    '{"mode":"propose","reply":"示例里写着<think>标签","candidates":[{"name":"沈听","persona":"完整正文"}]}',
  );
  assert.ok(
    literalInsideJson.cleanText.includes('"完整正文"'),
    'JSON 字符串内部出现 <think> 字面量时绝不可截断 JSON',
  );

  // 2b) Claude 4A SSE 收到 message_stop 后若下一帧发生连接异常，仍应完整保留已吐完的正文返回 ok: true
  const encoder = new TextEncoder();
  const makeMockSseResponse = chunks => ({
    ok: true,
    status: 200,
    headers: { get: k => (k.toLowerCase() === 'content-type' ? 'text/event-stream; charset=utf-8' : '') },
    body: {
      getReader() {
        let idx = 0;
        return {
          async read() {
            if (idx >= chunks.length) return { done: true, value: undefined };
            const cur = chunks[idx++];
            if (cur instanceof Error) throw cur;
            return { done: false, value: encoder.encode(cur) };
          },
          async cancel() {},
          releaseLock() {},
        };
      },
    },
  });

  const auxSettings = {
    auxApi: { mode: 'station', stationId: 'st_aux_4a', model: 'claude-4a-test' },
    apiStudio: {
      stations: [{ id: 'st_aux_4a', name: '4A中转', source: 'custom', url: 'https://relay.example.com/v1', model: 'claude-4a-test' }],
    },
  };
  const payloadJson = '{"mode":"propose","reply":"给你两版适配人设","candidates":[{"name":"宋迟","persona":"详细人设正文内容超过二十四个字"}]}';
  const resStop = await requestAssistantCompletion({
    messages: [{ role: 'user', content: '生成人设' }],
    settings: auxSettings,
    fetchImpl: async () =>
      makeMockSseResponse([
        `data: ${JSON.stringify({ type: 'content_block_delta', delta: { text: payloadJson } })}\n\n`,
        'data: {"type":"message_stop"}\n\n',
        new TypeError('network connection lost after message_stop'),
      ]),
  });
  assert.equal(resStop.ok, true, '收到 message_stop 后立即结束读流，尾部断链不得丢弃正文');
  assert.equal(resStop.cleanText, payloadJson);

  // 2c) 未发 [DONE] 但中途/尾部断流且已收到完整长正文时，应保留已收正文并标记 streamInterrupted
  const resDrop = await requestAssistantCompletion({
    messages: [{ role: 'user', content: '生成人设' }],
    settings: auxSettings,
    fetchImpl: async () =>
      makeMockSseResponse([
        `data: ${JSON.stringify({ choices: [{ delta: { content: payloadJson } }] })}\n\n`,
        new TypeError('ERR_INCOMPLETE_CHUNKED_ENCODING'),
      ]),
  });
  assert.equal(resDrop.ok, true, '流式已收到有效长正文后遭遇尾部断流应保留已收正文');
  assert.equal(resDrop.streamInterrupted, true);
  assert.equal(resDrop.cleanText, payloadJson);

  // 3) 楼层目录剔除中文隐藏块（多重审核/思考）并优先使用 DOM 可见文本
  const auditExtracted = extractFloorCatalogTitle(
    '<多重审核>\n一审：人设一致性核对\n二审：字数检查\n</多重审核>\n夜雨打在玻璃窗上，他轻轻放下了伞。',
  );
  assert.equal(auditExtracted.title, '夜雨打在玻璃窗上，他轻轻放下了伞。');

  const catalogData = buildFloorCatalogEntries(
    [{ is_user: false, name: '角色', mes: '多重审核：正则已隐藏但原文存在\n真正展示的正文第一句。' }],
    { domTextByMesId: new Map([[0, '真正展示的正文第一句。']]) },
  );
  assert.equal(catalogData.items[0].displayTitle, '真正展示的正文第一句。');

  const domWrap = harness.doc.createElement('div');
  const mesText = harness.doc.createElement('div');
  mesText.className = 'mes_text';
  mesText.innerHTML = '<details><summary>多重审核</summary>隐藏内容</details><p>走廊尽头亮起了一盏昏黄的灯。</p>';
  domWrap.append(mesText);
  assert.equal(extractVisibleDomMesText(domWrap).includes('多重审核'), false);
  assert.ok(extractVisibleDomMesText(domWrap).includes('走廊尽头亮起了一盏昏黄的灯'));

  // 4) 世界书「全部」列表 CSS 允许换行展示完整书名
  const { readFileSync } = await import('node:fs');
  const cssText = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.match(cssText, /\.stm-cw-lib-row\s*\{[\s\S]*?flex-wrap:\s*wrap;/);
  assert.match(cssText, /\.stm-cw-lib-name\s*\{[\s\S]*?white-space:\s*normal;/);
});

test('v0.9.87: 重Roll助手设置子页读取/写入/自动重Roll开关与阈值联动同步', async () => {
  const { createSettingsStore } = await import('../src/core/schema.js');
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');

  const prevDoc = globalThis.document;
  const harness = createMiniDomHarness();
  globalThis.document = harness.doc;
  try {
    const ctx = {
      extensionSettings: {
        yantai_echoes: {
          enabled: true,
          autoRetryEnabled: false,
          autoRetryMaxAttempts: 2,
          autoRetryMinChars: 12,
        },
      },
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.update({ modules: { echoes: true } });

    const dlg = createSettingsDialog({ getContext: () => ctx, store });
    dlg.open('echoes');

    const titleEl = harness.doc.querySelector('.stm-subview-title');
    assert.equal(titleEl?.textContent, '重Roll助手设置', '打开 echoes 子页应渲染重Roll助手设置标题');

    // 开启「空回 / 截断自动重 Roll」开关后应展开最大重试次数与尾标输入框
    const switches = [...harness.doc.querySelectorAll('.stm-switch-input')];
    const retryToggle = switches[switches.length - 1];
    retryToggle.checked = true;
    retryToggle.dispatchEvent({ type: 'change' });
    assert.equal(ctx.extensionSettings.yantai_echoes.autoRetryEnabled, true);

    const attemptBtn3 = [...harness.doc.querySelectorAll('.stm-bs-pill')].find(
      b => b.dataset?.echoesKey === 'autoRetryMaxAttempts' && b.dataset?.echoesVal === '3',
    );
    assert.ok(attemptBtn3, '开启自动重 Roll 后应显示重试次数 3 次胶囊');
    attemptBtn3.click();
    assert.equal(ctx.extensionSettings.yantai_echoes.autoRetryMaxAttempts, 3);

    const markerInput = harness.doc.querySelector('.stm-echoes-marker-input');
    assert.ok(markerInput, '应渲染必须包含的闭合尾标输入框');
    markerInput.value = '</content>';
    markerInput.dispatchEvent({ type: 'change' });
    assert.equal(ctx.extensionSettings.yantai_echoes.autoRetryMustContain, '</content>');

    dlg.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.9.89: 主题分组整理、收藏与美化联动配套酒馆助手脚本/全局正则自动开关（含切卡与 Aa 抽屉集成）', async () => {
  const { createSettingsStore } = await import('../src/core/schema.js');
  const {
    applyGlobalRegexStates,
    applyTavernHelperScriptStates,
    computeCompanionTargetStates,
    createThemeGroup,
    deleteThemeGroup,
    formatCompanionSyncToastNote,
    renameThemeGroup,
    resolveEffectiveThemeGroups,
    setBoundThemeForEntity,
    setThemeCompanionAutoSync,
    syncAppearanceForActiveChat,
    syncThemeCompanionsForActiveTheme,
    toggleFavoriteTheme,
    toggleThemeCompanionRegex,
    toggleThemeCompanionScript,
    toggleThemeInGroup,
  } = await import('../src/modules/theme-binding.js');
  const { createReaderDock } = await import('../src/shell/reader-dock.js');

  const prevDoc = globalThis.document;
  const prevTH = globalThis.TavernHelper;
  const harness = createMiniDomHarness();
  globalThis.document = harness.doc;

  try {
    // 1) 构造酒馆原生 #themes 下拉、全局正则与模拟 TavernHelper 全局脚本树（含文件夹与日常无关脚本）
    const themesSel = harness.doc.createElement('select');
    themesSel.id = 'themes';
    for (const tName of ['观月札记', 'AO3 红白', '纯白极简']) {
      const opt = harness.doc.createElement('option');
      opt.value = tName;
      opt.textContent = tName;
      themesSel.append(opt);
    }
    themesSel.value = '观月札记';
    harness.doc.body.append(themesSel);

    // 模拟原生全局正则 DOM 勾选框
    const savedRegexWrap = harness.doc.createElement('div');
    savedRegexWrap.id = 'saved_regex_scripts';
    const mkRegexRow = (id, disabled) => {
      const row = harness.doc.createElement('div');
      row.className = 'regex-script-label';
      row.id = id;
      const cb = harness.doc.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'disable_regex';
      cb.checked = disabled;
      row.append(cb);
      savedRegexWrap.append(row);
      return cb;
    };
    const rxCbAo3 = mkRegexRow('rx-ao3', true);
    const rxCbDaily = mkRegexRow('rx-daily', false);
    harness.doc.body.append(savedRegexWrap);

    let thTrees = [
      { type: 'script', id: 'sc-moon', name: '观月美化脚本', enabled: false },
      {
        type: 'folder',
        id: 'fld-themes',
        name: '美化脚本夹',
        enabled: false,
        scripts: [
          { type: 'script', id: 'sc-ao3', name: 'AO3 红白脚本', enabled: false },
          { type: 'script', id: 'sc-shared', name: '通用排版助手', enabled: false },
        ],
      },
      { type: 'script', id: 'sc-daily', name: '聊天备份（日常）', enabled: true },
    ];
    let thWriteCalls = 0;
    globalThis.TavernHelper = {
      getScriptTrees(opt) {
        assert.equal(opt?.type, 'global');
        return structuredClone(thTrees);
      },
      updateScriptTreesWith(updater, opt) {
        assert.equal(opt?.type, 'global');
        thWriteCalls += 1;
        thTrees = updater(structuredClone(thTrees));
        return structuredClone(thTrees);
      },
    };

    let reloadCalls = 0;
    let savedSettingsCalls = 0;
    const ctx = {
      characterId: 0,
      groupId: null,
      characters: [
        { avatar: 'a.png', name: '角色甲' },
        { avatar: 'b.png', name: '角色乙' },
      ],
      powerUserSettings: { theme: '观月札记' },
      extensionSettings: {
        regex: [
          { id: 'rx-ao3', scriptName: 'AO3 仿红白顶栏', disabled: true },
          { id: 'rx-daily', scriptName: '日常隐藏思考', disabled: false },
        ],
      },
      saveSettingsDebounced() {
        savedSettingsCalls += 1;
      },
      reloadCurrentChat() {
        reloadCalls += 1;
      },
    };
    themesSel.addEventListener('change', () => {
      ctx.powerUserSettings.theme = themesSel.value;
    });

    const store = createSettingsStore({ getContext: () => ctx });
    store.update({ shellEnabled: true, modules: { reader: true } });

    // 2) 主题分组 CRUD 与去重校验 + SmartGroups 回退
    const fallbackRes = resolveEffectiveThemeGroups({
      appearanceStudio: store.get().appearanceStudio,
      themeNames: ['观月札记', 'AO3 红白', '纯白极简'],
      fallbackGroupsState: {
        available: true,
        source: 'smartGroups',
        sourceLabel: '嘎嘎资源分组',
        groups: [{ id: 'sg1', name: '嘎嘎深色', members: ['观月札记'] }],
      },
    });
    assert.equal(fallbackRes.source, 'smartGroups');
    assert.equal(fallbackRes.groups.length, 1);

    let studio = store.get().appearanceStudio;
    const cr1 = createThemeGroup(studio, '深色精选');
    assert.equal(cr1.ok, true);
    studio = cr1.appearanceStudio;
    assert.equal(createThemeGroup(studio, '深色精选').reason, 'duplicate_name');

    const cr2 = createThemeGroup(studio, '浅色阅读');
    studio = cr2.appearanceStudio;
    studio = toggleThemeInGroup(studio, cr1.group.id, '观月札记').appearanceStudio;
    studio = toggleThemeInGroup(studio, cr2.group.id, 'AO3 红白').appearanceStudio;
    studio = renameThemeGroup(studio, cr2.group.id, '极简浅色').appearanceStudio;
    studio = toggleFavoriteTheme(studio, '观月札记').appearanceStudio;

    const eff = resolveEffectiveThemeGroups({
      appearanceStudio: studio,
      themeNames: ['观月札记', 'AO3 红白', '纯白极简'],
    });
    assert.equal(eff.source, 'st-mate');
    assert.deepEqual(eff.groups.map(g => g.name), ['深色精选', '极简浅色']);
    assert.deepEqual(eff.uncategorized, ['纯白极简']);
    assert.equal(eff.favoriteSet.has('观月札记'), true);

    // 3) 绑定配套脚本与全局正则：观月绑 sc-moon + sc-shared；AO3 绑 sc-ao3 + sc-shared + rx-ao3
    studio = toggleThemeCompanionScript(studio, '观月札记', 'sc-moon').appearanceStudio;
    studio = toggleThemeCompanionScript(studio, '观月札记', 'sc-shared').appearanceStudio;
    studio = toggleThemeCompanionScript(studio, 'AO3 红白', 'sc-ao3').appearanceStudio;
    studio = toggleThemeCompanionScript(studio, 'AO3 红白', 'sc-shared').appearanceStudio;
    studio = toggleThemeCompanionRegex(studio, 'AO3 红白', 'rx-ao3').appearanceStudio;
    store.update({ appearanceStudio: studio }, { silent: true });

    // 验证纯函数托管集合绝不包含日常脚本/正则
    const planMoon = computeCompanionTargetStates(studio, '观月札记');
    assert.equal(planMoon.desiredScripts.get('sc-moon'), true);
    assert.equal(planMoon.desiredScripts.get('sc-shared'), true);
    assert.equal(planMoon.desiredScripts.get('sc-ao3'), false);
    assert.equal(planMoon.desiredScripts.has('sc-daily'), false);
    assert.equal(planMoon.desiredRegexIds.get('rx-ao3'), false);
    assert.equal(planMoon.desiredRegexIds.has('rx-daily'), false);

    // 4) 同步「观月札记」：自动开启 sc-moon、sc-shared，放行停用的文件夹，且不动 sc-daily 与 rx-daily
    const sync1 = syncThemeCompanionsForActiveTheme({
      getContext: () => ctx,
      store,
      doc: harness.doc,
      activeThemeOverride: '观月札记',
      reloadChatOnRegexChange: false,
    });
    assert.equal(sync1.scriptsChanged, true);
    assert.equal(thTrees[0].enabled, true, '观月美化脚本应开启');
    assert.equal(thTrees[1].enabled, true, '包含目标启用脚本的文件夹应自动放行启用');
    assert.equal(thTrees[1].scripts[0].enabled, false, 'AO3 脚本保持关闭');
    assert.equal(thTrees[1].scripts[1].enabled, true, '共享排版助手应开启');
    assert.equal(thTrees[2].enabled, true, '日常聊天备份脚本绝不被触碰');
    assert.ok(formatCompanionSyncToastNote(sync1).includes('开启 2 项配套脚本'));

    // 再次同步同主题应 100% 幂等零写回
    const writesBeforeIdem = thWriteCalls;
    const syncIdem = syncThemeCompanionsForActiveTheme({
      getContext: () => ctx,
      store,
      doc: harness.doc,
      activeThemeOverride: '观月札记',
    });
    assert.equal(syncIdem.scriptsChanged, false);
    assert.equal(thWriteCalls, writesBeforeIdem, '状态一致时不得重复调用 updateScriptTreesWith');

    // 5) 切到「AO3 红白」：关闭 sc-moon，开启 sc-ao3 与全局正则 rx-ao3，共享 sc-shared 保持开启，日常项不动
    const syncAo3 = syncThemeCompanionsForActiveTheme({
      getContext: () => ctx,
      store,
      doc: harness.doc,
      activeThemeOverride: 'AO3 红白',
      reloadChatOnRegexChange: false,
    });
    assert.equal(syncAo3.scriptsChanged, true);
    assert.equal(syncAo3.regexesChanged, true);
    assert.equal(thTrees[0].enabled, false, '旧主题观月脚本应自动关闭');
    assert.equal(thTrees[1].scripts[0].enabled, true, 'AO3 脚本应自动开启');
    assert.equal(thTrees[1].scripts[1].enabled, true, '共享脚本应保持开启');
    assert.equal(thTrees[2].enabled, true, '日常备份脚本原封不动');
    assert.equal(ctx.extensionSettings.regex[0].disabled, false, 'AO3 全局正则应开启');
    assert.equal(rxCbAo3.checked, false, '原生正则面板勾选框应同步更新');
    assert.equal(ctx.extensionSettings.regex[1].disabled, false, '日常全局正则原封不动');
    assert.equal(rxCbDaily.checked, false);
    assert.ok(savedSettingsCalls >= 1);

    // 验证 applyGlobalRegexStates 带 reloadChat 时防抖触发一次重载
    const directRx = applyGlobalRegexStates(new Map([['rx-ao3', false]]), {
      getContext: () => ctx,
      doc: harness.doc,
      reloadChat: true,
      setTimer: fn => {
        fn();
        return 1;
      },
      clearTimer() {},
    });
    assert.equal(directRx.changed, true);
    assert.equal(reloadCalls, 1);

    // 6) 角色绑定主题后不得丢失 themeGroups 与 themeCompanions，且切卡自动联动配套脚本/正则！
    setBoundThemeForEntity({
      getContext: () => ctx,
      store,
      doc: harness.doc,
      themeName: 'AO3 红白',
    });
    assert.equal(store.get().appearanceStudio.themeGroups.length, 2, '绑定角色主题不得丢失主题分组');
    assert.equal(
      store.get().appearanceStudio.themeCompanions['AO3 红白'].scripts.includes('sc-ao3'),
      true,
      '绑定角色主题不得丢失配套脚本绑定',
    );
    assert.equal(ctx.extensionSettings.regex[0].disabled, false, '绑并切至 AO3 红白时配套正则已自动开启');

    // 切到未绑定角色乙 -> 还原全局默认「观月札记」并自动关闭 AO3 脚本与正则、开启观月脚本
    ctx.characterId = 1;
    const restoreRes = syncAppearanceForActiveChat({
      getContext: () => ctx,
      store,
      doc: harness.doc,
    });
    assert.equal(restoreRes.mode, 'restored');
    assert.equal(ctx.powerUserSettings.theme, '观月札记');
    assert.equal(thTrees[0].enabled, true, '还原观月札记后观月脚本应自动恢复开启');
    assert.equal(thTrees[1].scripts[0].enabled, false, '还原观月札记后 AO3 脚本应自动关闭');
    assert.equal(ctx.extensionSettings.regex[0].disabled, true, '还原观月札记后 AO3 正则应自动关闭');

    // 7) 切到完全未绑定脚本的「纯白极简」-> 自动关掉托管主题脚本，仍不碰日常脚本
    syncThemeCompanionsForActiveTheme({
      getContext: () => ctx,
      store,
      doc: harness.doc,
      activeThemeOverride: '纯白极简',
      reloadChatOnRegexChange: false,
    });
    assert.equal(thTrees[0].enabled, false);
    assert.equal(thTrees[1].scripts[0].enabled, false);
    assert.equal(thTrees[1].scripts[1].enabled, false);
    assert.equal(thTrees[2].enabled, true, '切到无绑定主题也绝不关闭日常脚本');

    // 8) 关闭总开关 companionAutoSync=false 时跳过联动
    store.update({
      appearanceStudio: setThemeCompanionAutoSync(store.get().appearanceStudio, false).appearanceStudio,
    });
    const skipped = syncThemeCompanionsForActiveTheme({
      getContext: () => ctx,
      store,
      doc: harness.doc,
      activeThemeOverride: '观月札记',
    });
    assert.equal(skipped.skipped, true);
    assert.equal(skipped.reason, 'auto_sync_off');
    assert.equal(thTrees[0].enabled, false);

    // 恢复开启联动并测试删除分组仅删分组不删主题
    store.update({
      appearanceStudio: setThemeCompanionAutoSync(
        deleteThemeGroup(store.get().appearanceStudio, cr1.group.id).appearanceStudio,
        true,
      ).appearanceStudio,
    });
    assert.equal(store.get().appearanceStudio.themeGroups.length, 1);

    // 9) Aa 抽屉双页签 UI 渲染与切主题交互验证
    const readerDock = createReaderDock({
      getContext: () => ctx,
      store,
      onPreviewAtmosphere() {},
      onAppearanceChanged() {},
      onOpenStateChange() {},
    });
    readerDock.open('themes');
    const navTabs = [...harness.doc.querySelectorAll('.stm-reader-nav-tab')];
    assert.equal(navTabs.length, 2, 'Aa 抽屉顶部应渲染「排版与背景 / 主题管理」双页签');
    const themeRows = [...harness.doc.querySelectorAll('.stm-theme-row')];
    assert.equal(themeRows.length, 3, '主题管理页应列出全部 3 套主题');

    // 点击「AO3 红白」主题行 -> 立刻切主题并自动联动开启 AO3 脚本与正则
    const ao3Btn = [...harness.doc.querySelectorAll('.stm-theme-row-select')].find(
      b => b.querySelector('.stm-theme-row-name')?.textContent === 'AO3 红白',
    );
    assert.ok(ao3Btn);
    ao3Btn.click();
    assert.equal(ctx.powerUserSettings.theme, 'AO3 红白');
    assert.equal(thTrees[1].scripts[0].enabled, true);
    assert.equal(ctx.extensionSettings.regex[0].disabled, false);

    // applyTavernHelperScriptStates 在 TavernHelper 缺失时优雅降级不抛错
    globalThis.TavernHelper = null;
    const noThRes = applyTavernHelperScriptStates(new Map([['sc-ao3', false]]));
    assert.equal(noThRes.ok, false);
    assert.equal(noThRes.reason, 'tavern_helper_unavailable');

    // v0.9.90: 验证多主题防压扁 CSS (flex: 0 0 auto) 与新建分组后自动进入批量选主题模式
    const { readFileSync } = await import('node:fs');
    const cssText = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.match(cssText, /\.stm-theme-row\s*\{[\s\S]*?flex:\s*0 0 auto;/);
    assert.match(cssText, /\.stm-theme-check-row\s*\{[\s\S]*?flex:\s*0 0 auto;/);

    const manageBtn = harness.doc.querySelector('.stm-theme-manage-btn');
    assert.ok(manageBtn);
    manageBtn.click();
    const grpMgrEl = harness.doc.querySelector('.stm-theme-group-mgr');
    const newGrpInput = grpMgrEl?.querySelector('.stm-theme-mini-input');
    const createGrpBtn = grpMgrEl?.querySelector('.stm-theme-mini-btn');
    assert.ok(newGrpInput && createGrpBtn);
    newGrpInput.value = '批量测试组';
    newGrpInput.dispatchEvent({ type: 'input' });
    createGrpBtn.click();
    const batchBanner = harness.doc.querySelector('.stm-theme-batch-banner');
    assert.ok(batchBanner, '新建分组后应自动进入批量选主题模式并展示引导条');

    const prevTheme = ctx.powerUserSettings.theme;
    const pickPureBtn = [...harness.doc.querySelectorAll('.stm-theme-row-select')].find(
      b => b.querySelector('.stm-theme-row-name')?.textContent === '纯白极简',
    );
    assert.ok(pickPureBtn);
    pickPureBtn.click();
    assert.equal(ctx.powerUserSettings.theme, prevTheme, '批量选主题态下点击主题行只归组不切换当前主题');
    const createdGrp = store.get().appearanceStudio.themeGroups.find(g => g.name === '批量测试组');
    assert.ok(createdGrp?.themes.includes('纯白极简'), '点击主题行应已将主题归入该分组');

    readerDock.destroy();
  } finally {
    globalThis.document = prevDoc;
    globalThis.TavernHelper = prevTH;
  }
});

test('v0.9.91: 楼层目录跳过 logic_check/dream_scene/bbs_start 与纯日期时间头 + 双编辑铅笔开关 + 悬浮球翻楼唤醒校准', async () => {
  const { extractFloorCatalogTitle } = await import('../src/shell/reading-tools.js');
  const { createSettingsStore } = await import('../src/core/schema.js');
  const { createFloorActions } = await import('../src/shell/floor-actions.js');
  const { stepChatByFloors } = await import('../src/shell/float-capsule.js');
  const { readFileSync } = await import('node:fs');

  // 1) 原始文本含 <logic_check>、<dream_scene>、<bbs_start> 时精准提取正文第一句
  const rawMes = [
    '<logic_check>【第一重审查人格】核对时间线无误</logic_check>',
    '<dream_scene>',
    '<date>二十六元会历 3726 年 6 月 11 日 周三</date>',
    '<time>下午 2:40 到 下午 2:55</time>',
    '<location>玄天界 - 中央神州 - 青霖仙城西郊二十里 - 黑风乱石岗废弃铁矿洞前碎石谷地</location>',
    '</dream_scene>',
    '<bbs_start>二十六元会历3726年6月11日 14:40</bbs_start>',
    '碎石谷地里的风卷着铁锈味吹过衣角，他停在矿洞口前皱起眉头。',
  ].join('\n');
  const resRaw = extractFloorCatalogTitle(rawMes);
  assert.equal(resRaw.title.includes('审查'), false);
  assert.equal(resRaw.title.includes('元会历'), false);
  assert.ok(resRaw.title.startsWith('碎石谷地里的风卷着铁锈味吹过衣角'));

  // 2) 即使正则把时间/地点渲染成可见首行文本，也能自动跳过日期/时间/层级地点头直取正文首句
  const renderedVisible = [
    '二十六元会历 3726 年 6 月 11 日 周三',
    '下午 2:40 到 下午 2:55',
    '玄天界 - 中央神州 - 青霖仙城西郊二十里 - 黑风乱石岗',
    '石壁上渗出的水珠顺着青苔滴落。',
  ].join('\n');
  const resVis = extractFloorCatalogTitle(renderedVisible);
  assert.equal(resVis.title, '石壁上渗出的水珠顺着青苔滴落。');

  // 3) floorKeepTopEdit 开关联动 body.stm-floor-keep-top-edit 与 CSS 放行
  const prevDoc = globalThis.document;
  const harness = createMiniDomHarness();
  globalThis.document = harness.doc;
  try {
    const ctx = { extensionSettings: {}, saveSettingsDebounced() {} };
    const store = createSettingsStore({ getContext: () => ctx });
    store.update({ shellEnabled: true, floorActionsBottom: true, floorKeepTopEdit: false });
    const fa = createFloorActions({ getContext: () => ctx, store, root: globalThis });
    fa.refresh();
    assert.equal(harness.doc.body.classList.contains('stm-floor-keep-top-edit'), false);

    store.update({ floorKeepTopEdit: true });
    fa.refresh();
    assert.equal(harness.doc.body.classList.contains('stm-floor-keep-top-edit'), true);

    fa.destroy();
    assert.equal(harness.doc.body.classList.contains('stm-floor-keep-top-edit'), false);
  } finally {
    globalThis.document = prevDoc;
  }

  const cssText = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  assert.ok(
    cssText.includes('body.stm-floor-actions-bottom:not(.stm-floor-keep-top-edit)'),
    '开启 floorKeepTopEdit 时 CSS 应放行原生右上角 .mes_edit 编辑铅笔',
  );

  // 4) stepChatByFloors 识别 paddingTop 留白并唤醒邻近休眠楼层 (.stm-mes-hibernate)
  const mkFloor = (idx, top, h) => {
    const cls = new Set(['mes', ...(idx >= 2 ? ['stm-mes-hibernate'] : [])]);
    return {
      offsetTop: top,
      offsetHeight: h,
      style: {},
      classList: {
        contains: c => cls.has(c),
        remove: c => cls.delete(c),
      },
    };
  };
  const floors = [
    mkFloor(0, 56, 400),
    mkFloor(1, 456, 400),
    mkFloor(2, 856, 500),
    mkFloor(3, 1356, 500),
    mkFloor(4, 1856, 500),
  ];
  const fakeChat = {
    scrollTop: 400, // 正对 floor[1] 顶边 (456 - 56 = 400)，但 floor[0] 底边还在 456 > 416
    clientHeight: 600,
    scrollHeight: 2400,
    children: floors,
    scrollTo({ top }) {
      this.scrollTop = top;
    },
  };
  const fakeWin = {
    getComputedStyle: () => ({ scrollPaddingTop: '56px', paddingTop: '56px' }),
  };
  const stepRes = stepChatByFloors(fakeChat, 2, { smooth: false, win: fakeWin });
  assert.equal(stepRes.targetIndex, 3, '扣除 56px 顶栏留白后应从 floor[1] 精准下翻 2 层至 floor[3]');
  assert.equal(stepRes.targetTop, 1300, '落点应精准对齐 floor[3] 顶边 (1356 - 56)');
  assert.equal(floors[3].classList.contains('stm-mes-hibernate'), false, '目标休眠楼层应提前唤醒');
});

test('v0.9.92: 首页打开 Aa 主题管理批量归组触发 refresh 不再自动关窗 + 世界书拖拽落点锚定目标卡防回顶', async () => {
  const { createSettingsStore } = await import('../src/core/schema.js');
  const { createThemeGroup } = await import('../src/modules/theme-binding.js');
  const { createReaderDock } = await import('../src/shell/reader-dock.js');
  const { readFileSync } = await import('node:fs');

  const prevDoc = globalThis.document;
  const harness = createMiniDomHarness();
  globalThis.document = harness.doc;
  try {
    const themesSel = harness.doc.createElement('select');
    themesSel.id = 'themes';
    for (const tName of ['主题甲', '主题乙', '主题丙']) {
      const opt = harness.doc.createElement('option');
      opt.value = tName;
      opt.textContent = tName;
      themesSel.append(opt);
    }
    themesSel.value = '主题甲';
    harness.doc.body.append(themesSel);

    // 模拟首页态（characterId=undefined, groupId=null）
    const ctx = {
      characterId: undefined,
      groupId: null,
      characters: [],
      powerUserSettings: { theme: '主题甲' },
      extensionSettings: {},
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    const grpRes = createThemeGroup(store.get().appearanceStudio, '易碎蝶');
    store.update({
      shellEnabled: true,
      modules: { reader: true },
      appearanceStudio: grpRes.appearanceStudio,
    });

    let dock;
    dock = createReaderDock({
      getContext: () => ctx,
      store,
      onPreviewAtmosphere() {},
      onAppearanceChanged() {
        dock.refresh();
      },
      onOpenStateChange() {},
    });

    dock.open('themes');
    assert.equal(dock.isOpen(), true, '首页打开主题管理抽屉应保持开启');
    assert.equal(harness.doc.getElementById('stm-pure-aa-pill')?.hidden, true, '首页纯享悬浮药丸保持隐藏');

    // 在首页进入分组管理 -> 点「选主题」 -> 连续勾选 2 套主题，每次都触发 onAppearanceChanged -> dock.refresh()
    harness.doc.querySelector('.stm-theme-manage-btn').click();
    const pickBtn = [...harness.doc.querySelectorAll('.stm-theme-mini-btn')].find(
      b => b.textContent === '选主题',
    );
    assert.ok(pickBtn);
    pickBtn.click();

    for (const targetName of ['主题甲', '主题乙']) {
      const rowBtn = [...harness.doc.querySelectorAll('.stm-theme-row-select')].find(
        b => b.querySelector('.stm-theme-row-name')?.textContent === targetName,
      );
      assert.ok(rowBtn, `首页批量勾选时应找到 ${targetName}`);
      rowBtn.click();
      assert.equal(dock.isOpen(), true, `勾选 ${targetName} 后首页主题管理抽屉不得被 refresh 自动关闭`);
    }
    const members = store.get().appearanceStudio.themeGroups[0].themes;
    assert.deepEqual(members, ['主题甲', '主题乙']);

    dock.destroy();
  } finally {
    globalThis.document = prevDoc;
  }

  // 校验世界书拖拽松手锚定到落点 targetUid（不再错锚被拖走的 item.uid 导致视口回顶/回底）
  const cwdSrc = readFileSync(new URL('../src/modules/char-world-dock.js', import.meta.url), 'utf8');
  assert.ok(
    cwdSrc.includes('anchorUid: finalTarget.targetUid'),
    '世界书条目拖拽重排落盘后应锚定到落点目标条目 finalTarget.targetUid，避免视口跳回原位置',
  );
});

test('v0.9.93-0.9.94: 主题联动绑定酒馆原生背景图与自动还原 + 伴侣设置中心清爽三页签（含角色卡库与替笔直达）', async () => {
  const { createSettingsStore } = await import('../src/core/schema.js');
  const {
    getThemeCompanionBinding,
    setThemeCompanionBackground,
    syncThemeCompanionsForActiveTheme,
  } = await import('../src/modules/theme-binding.js');
  const { createReaderDock } = await import('../src/shell/reader-dock.js');
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');

  const prevDoc = globalThis.document;
  const harness = createMiniDomHarness();
  globalThis.document = harness.doc;
  try {
    // 1) 构造酒馆主题选择器与原生背景图库 DOM (#bg_menu_content + #bg1)
    const themesSel = harness.doc.createElement('select');
    themesSel.id = 'themes';
    for (const tName of ['浅昼纸笺', '星空暗夜']) {
      const opt = harness.doc.createElement('option');
      opt.value = tName;
      opt.textContent = tName;
      themesSel.append(opt);
    }
    themesSel.value = '浅昼纸笺';
    harness.doc.body.append(themesSel);

    const bg1 = harness.doc.createElement('div');
    bg1.id = 'bg1';
    bg1.style.backgroundImage = 'url("backgrounds/day_paper.jpg")';
    harness.doc.body.append(bg1);

    const bgMenu = harness.doc.createElement('div');
    bgMenu.id = 'bg_menu_content';
    const clickedBgs = [];
    for (const file of ['day_paper.jpg', 'starry_night.png']) {
      const tile = harness.doc.createElement('div');
      tile.className = file === 'day_paper.jpg' ? 'bg_example selected-background' : 'bg_example';
      tile.setAttribute('bgfile', file);
      tile.addEventListener('click', () => {
        clickedBgs.push(file);
        for (const child of bgMenu.children) {
          child.classList.toggle('selected-background', child === tile);
        }
        bg1.style.backgroundImage = `url("backgrounds/${file}")`;
      });
      bgMenu.append(tile);
    }
    harness.doc.body.append(bgMenu);

    const ctx = {
      characterId: 0,
      groupId: null,
      characters: [{ avatar: 'alice.png', name: '爱丽丝' }],
      powerUserSettings: { theme: '浅昼纸笺' },
      backgroundSettings: { name: 'day_paper.jpg', url: 'url("backgrounds/day_paper.jpg")' },
      extensionSettings: {},
      saveSettingsDebounced() {},
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.update({ shellEnabled: true, modules: { reader: true } });

    // 给「星空暗夜」绑定背景图 starry_night.png
    const bindRes = setThemeCompanionBackground(
      store.get().appearanceStudio,
      '星空暗夜',
      'starry_night.png',
    );
    assert.equal(bindRes.ok, true);
    store.update({ appearanceStudio: bindRes.appearanceStudio });
    const compInfo = getThemeCompanionBinding(store.get().appearanceStudio, '星空暗夜');
    assert.equal(compInfo.background, 'starry_night.png');
    assert.equal(compInfo.totalCount, 1);

    // 切换到「星空暗夜」：应先记住原壁纸 day_paper.jpg，再切换至 starry_night.png
    ctx.powerUserSettings.theme = '星空暗夜';
    themesSel.value = '星空暗夜';
    const syncIn = syncThemeCompanionsForActiveTheme({
      getContext: () => ctx,
      store,
      doc: harness.doc,
      activeThemeOverride: '星空暗夜',
    });
    assert.equal(syncIn.backgroundChanged, true);
    assert.equal(syncIn.backgroundName, 'starry_night.png');
    assert.equal(store.get().appearanceStudio.defaultBackground, 'day_paper.jpg');
    assert.deepEqual(clickedBgs, ['starry_night.png']);

    // 切回未绑背景图的「浅昼纸笺」：应自动还原 day_paper.jpg 并清空 defaultBackground
    ctx.powerUserSettings.theme = '浅昼纸笺';
    themesSel.value = '浅昼纸笺';
    const syncOut = syncThemeCompanionsForActiveTheme({
      getContext: () => ctx,
      store,
      doc: harness.doc,
      activeThemeOverride: '浅昼纸笺',
    });
    assert.equal(syncOut.backgroundChanged, true);
    assert.equal(syncOut.backgroundName, 'day_paper.jpg');
    assert.equal(store.get().appearanceStudio.defaultBackground, '');
    assert.deepEqual(clickedBgs, ['starry_night.png', 'day_paper.jpg']);

    // 2) 验证 Aa -> 主题管理抽屉内的配套背景图选择器与「绑当前壁纸」按钮
    const dock = createReaderDock({
      getContext: () => ctx,
      store,
      onPreviewAtmosphere() {},
      onAppearanceChanged() {},
      onOpenStateChange() {},
    });
    dock.open('themes');
    const linkBtns = [...harness.doc.querySelectorAll('.stm-theme-icon-btn')].filter(b =>
      String(b.title || '').includes('背景图'),
    );
    assert.ok(linkBtns.length >= 2, '每套主题行都应显示含背景图联动的链条按钮');
    linkBtns[0].click(); // 展开当前「浅昼纸笺」的配套联动子面板
    const bgSelect = harness.doc.querySelector('.stm-theme-bg-select');
    assert.ok(bgSelect, '联动面板内应渲染配套背景图下拉框');
    const bindCurBtn = [...harness.doc.querySelectorAll('.stm-theme-sub-close')].find(
      b => b.textContent === '绑当前壁纸',
    );
    assert.ok(bindCurBtn, '当前酒馆已有壁纸且未绑定时应显示「绑当前壁纸」快捷按钮');
    bindCurBtn.click();
    assert.equal(
      getThemeCompanionBinding(store.get().appearanceStudio, '浅昼纸笺').background,
      'day_paper.jpg',
    );
    dock.destroy();

    // 3) 验证 v0.9.95：清爽四页签（体验优化/配套组件/原生面板/设置）、角色卡库开关化、替笔设置联动、上手导览说明文档、候场小游戏设置与 DIY 沙箱
    let charLibOpened = 0;
    let ghostpenOpened = 0;
    let gamesFloatOpenedTab = null;
    const prevGhostpenGlobal = globalThis.__yantaiGhostpen;
    const gpCheck = harness.doc.createElement('input');
    gpCheck.id = 'yt-gp-ext-enabled';
    gpCheck.type = 'checkbox';
    gpCheck.checked = true;
    let gpChangeEvents = 0;
    gpCheck.addEventListener('change', () => {
      gpChangeEvents += 1;
    });
    harness.doc.body.append(gpCheck);
    ctx.extensionSettings.yantai_ghostpen = { enabled: true, composerAutoExpand: false };
    globalThis.__yantaiGhostpen = {
      getSettings: () => ctx.extensionSettings.yantai_ghostpen,
      open: () => {
        ghostpenOpened += 1;
      },
      close() {},
    };

    const { createModuleBridge } = await import('../src/core/registry.js');
    const { createWelcomeGuide } = await import('../src/shell/welcome-guide.js');
    const { createGamesFloat } = await import('../src/shell/games-float.js');
    const { createComposerExpand } = await import('../src/shell/composer-expand.js');
    const { CUSTOM_GAME_AI_PROMPT } = await import('../src/core/custom-games-store.js');

    const modBridge = createModuleBridge({
      root: { document: harness.doc, Event: globalThis.Event },
      getContext: () => ctx,
      store,
    });

    const dlgCtrl = createSettingsDialog({
      getContext: () => ctx,
      store,
      moduleBridge: modBridge,
      stmVersion: '0.9.95',
      onToggleShell: val => store.update({ shellEnabled: val }),
      onOpenCharLibrary: () => {
        charLibOpened += 1;
      },
      onOpenGamesFloat: tabId => {
        gamesFloatOpenedTab = tabId || '';
      },
      onOpenStateChange() {},
    });
    try {
      dlgCtrl.installFallbackEntries();
      assert.ok(harness.doc.getElementById('stm-wand-charlib-entry'), '角色卡库默认开启时挂载魔法棒入口');

      dlgCtrl.open();
      const dlgEl = harness.doc.getElementById('stm-settings-dialog');
      assert.equal(dlgEl?.querySelector('.stm-settings-search-input'), null, '不显示顶部占高搜索框');
      const tabLabels = dlgEl
        .findAll(n => n.classList.contains('stm-tab-btn'))
        .map(b => b.findAll(() => true).map(x => x.textContent || '').join('').trim());
      assert.deepEqual(tabLabels, ['体验优化', '配套组件', '原生面板', '设置']);

      // 体验优化页不再显示已迁回替笔的「有替笔时打字满宽展开」
      const expTitles = dlgEl
        .querySelector('.stm-dialog-body')
        .findAll(n => n.classList.contains('stm-switch-title'))
        .map(n => n.textContent);
      assert.equal(expTitles.includes('有替笔时打字满宽展开'), false, '打字满宽展开已移入替笔自身设置');

      // 验证 composer-expand.js 优先读取替笔自身的 composerAutoExpand 开关
      const compExpand = createComposerExpand({
        root: { document: harness.doc, clearTimeout() {}, setTimeout() {} },
        getContext: () => ctx,
        store,
      });
      compExpand.refresh();
      assert.equal(
        harness.doc.body.classList.contains('stm-composer-auto-expand'),
        false,
        '替笔自身关闭 composerAutoExpand 时伴侣不启用自动展宽',
      );
      ctx.extensionSettings.yantai_ghostpen.composerAutoExpand = true;
      compExpand.refresh();
      assert.equal(
        harness.doc.body.classList.contains('stm-composer-auto-expand'),
        true,
        '替笔自身开启 composerAutoExpand 时伴侣立即启用自动展宽',
      );
      compExpand.destroy();

      // 切到「配套组件」页签：验证顶部双头卡（角色卡库｜存档管理）+ 8 项列表顺序与联动
      dlgCtrl.open('components');
      const heroCards = dlgEl.findAll(n => n.classList.contains('stm-comp-hero-card'));
      assert.deepEqual(
        heroCards.map(c => c.querySelector('.stm-comp-hero-title')?.textContent),
        ['角色卡库', '存档管理'],
      );
      const compCards = dlgEl.findAll(n => n.classList.contains('stm-switch-card'));
      assert.deepEqual(
        compCards.map(c => c.querySelector('.stm-switch-title')?.textContent),
        [
          '界面整理与低频收纳',
          '角色卡展示首页',
          '人设系统',
          '记忆插件',
          '替笔（AI 扮演 User）',
          '重Roll回看加强',
          '候场小游戏',
          '背景音乐',
        ],
      );

      // 角色卡库头卡：「打开 ›」按钮 + 右上开关控制魔法棒入口显隐
      const charLibCard = heroCards[0];
      const charLibOpenBtn = charLibCard.querySelector('.stm-comp-hero-open-btn');
      assert.equal(charLibOpenBtn?.textContent, '打开 ›');
      charLibOpenBtn.click();
      assert.equal(charLibOpened, 1, '点击角色卡库「打开」应呼出角色卡库浮窗');

      dlgCtrl.open('components');
      const charLibToggle = dlgEl
        .querySelector('.stm-comp-hero-charlib')
        ?.querySelector('.stm-switch-input');
      charLibToggle.checked = false;
      charLibToggle.dispatchEvent({ type: 'change' });
      assert.equal(store.get().modules.charLibrary, false);
      assert.equal(harness.doc.getElementById('stm-wand-charlib-entry'), null, '关闭角色卡库开关后移除魔法棒入口');

      // 替笔：「打开」+ 开关实时联动
      const gpCard = dlgEl
        .findAll(n => n.classList.contains('stm-switch-card'))
        .find(c => c.querySelector('.stm-switch-title')?.textContent === '替笔（AI 扮演 User）');
      const gpOpenBtn = gpCard.querySelector('.stm-row-inline-btn');
      assert.equal(gpOpenBtn?.textContent, '打开');
      gpOpenBtn.click();
      assert.equal(ghostpenOpened, 1);

      dlgCtrl.open('components');
      const gpInput = dlgEl
        .findAll(n => n.classList.contains('stm-switch-card'))
        .find(c => c.querySelector('.stm-switch-title')?.textContent === '替笔（AI 扮演 User）')
        ?.querySelector('.stm-switch-input');
      gpInput.checked = false;
      gpInput.dispatchEvent({ type: 'change' });
      await new Promise(r => setTimeout(r, 20));
      assert.equal(ctx.extensionSettings.yantai_ghostpen.enabled, false);
      assert.ok(gpChangeEvents >= 1);

      // 4) 候场小游戏设置二级页：隐藏内置游戏 + 粘贴添加 DIY 自定义小游戏 + 浮窗 iframe 沙箱渲染
      dlgCtrl.open('games');
      assert.equal(dlgEl.querySelector('.stm-subview-title')?.textContent, '候场小游戏设置');
      assert.ok(CUSTOM_GAME_AI_PROMPT.includes('--stm-surface'), 'AI 规范提示词包含主题变量指引');

      // 隐藏内置「飞鸟」
      const flappySwitch = dlgEl
        .findAll(n => n.classList.contains('stm-switch-card'))
        .find(c => c.querySelector('.stm-switch-title')?.textContent === '飞鸟')
        ?.querySelector('.stm-switch-input');
      assert.ok(flappySwitch);
      flappySwitch.checked = false;
      flappySwitch.dispatchEvent({ type: 'change' });
      assert.deepEqual(store.get().gamesConfig.hiddenBuiltins, ['flappy']);

      // 展开粘贴代码表单并保存自定义 DIY 小游戏「电子木鱼」
      dlgEl.querySelector('.stm-games-paste-toggle-btn').click();
      const nameInput = dlgEl.querySelector('.stm-games-name-input');
      const codeArea = dlgEl.querySelector('.stm-games-code-textarea');
      nameInput.value = '电子木鱼';
      nameInput.dispatchEvent({ type: 'input' });
      codeArea.value = '<!DOCTYPE html><html><head></head><body><button>敲一下</button></body></html>';
      codeArea.dispatchEvent({ type: 'input' });
      dlgEl.querySelector('.stm-games-save-btn').click();
      await new Promise(r => setTimeout(r, 30));

      const addedGames = store.get().gamesConfig.customGames;
      assert.equal(addedGames.length, 1);
      assert.equal(addedGames[0].name, '电子木鱼');

      // 点自定义游戏行里的「游玩」应传入 custom:<id>
      dlgEl.querySelector('.stm-games-play-custom-btn').click();
      assert.equal(gamesFloatOpenedTab, `custom:${addedGames[0].id}`);

      // 在 gamesFloat 浮窗中验证：已隐藏「飞鸟」不再出现，新增「电子木鱼」使用 sandbox="allow-scripts" iframe 渲染
      const gFloat = createGamesFloat({ root: { document: harness.doc }, store });
      gFloat.open(`custom:${addedGames[0].id}`);
      await new Promise(r => setTimeout(r, 30));
      const floatTabLabels = harness.doc
        .getElementById('stm-games-float')
        .findAll(n => n.classList.contains('stm-gf-tab'))
        .map(b => b.textContent);
      assert.deepEqual(floatTabLabels, ['2048', '羊了个羊', '五子棋', '电子木鱼']);
      const iframeEl = harness.doc.getElementById('stm-games-float').querySelector('.stm-gf-custom-frame');
      assert.ok(iframeEl, '自定义小游戏应以隔离 iframe 挂载');
      assert.equal(iframeEl.getAttribute('sandbox'), 'allow-scripts');
      assert.ok(String(iframeEl.srcdoc || '').includes('敲一下') && String(iframeEl.srcdoc || '').includes('--stm-surface'));
      gFloat.destroy();

      // 5) 上手导览新增第 3 页签「说明文档」含链接与喂联网 AI 提示
      const guide = createWelcomeGuide({ store });
      guide.open('docs');
      const guideEl = harness.doc.getElementById('stm-welcome-guide');
      const guideTabLabels = guideEl
        .findAll(n => n.classList.contains('stm-guide-tab-btn'))
        .map(b => b.findAll(() => true).map(x => x.textContent || '').join('').trim());
      assert.deepEqual(guideTabLabels, ['快速上手', '进阶玩法', '说明文档']);
      const docsText = guideEl.findAll(() => true).map(x => x.textContent || '').join(' ');
      assert.ok(docsText.includes('https://ayan-atelier.github.io/st-mate/'));
      assert.ok(docsText.includes('联网 AI'));
      assert.ok(guideEl.querySelector('.stm-guide-copy-doc-btn'), '说明文档页提供一键复制链接喂 AI 按钮');
      guide.destroy();

      dlgCtrl.destroy();
    } finally {
      globalThis.__yantaiGhostpen = prevGhostpenGlobal;
    }
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.9.96: 手机端 <dialog> (overflow:clip) 内一键复制修复 + 异步 Clipboard 拒绝同帧保手势兜底 + 小游戏规范弹窗兜底', async () => {
  const { copyTextSafely } = await import('../src/core/suite-guard.js');
  const { createSettingsStore } = await import('../src/core/schema.js');
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');
  const { CUSTOM_GAME_AI_PROMPT } = await import('../src/core/custom-games-store.js');

  const { doc } = createMiniDomHarness();
  const dlg = doc.createElement('dialog');
  dlg.setAttribute('open', '');
  doc.body.append(dlg);

  let inspectedArea = null;
  const origQuery = doc.querySelector.bind(doc);
  doc.querySelector = sel => (sel === 'dialog[open]:last-of-type' ? dlg : origQuery(sel));
  const origAppend = dlg.appendChild.bind(dlg);
  dlg.appendChild = node => {
    if (node.tagName === 'TEXTAREA') {
      inspectedArea = {
        left: node.style?.left,
        readOnly: node.readOnly,
        readonlyAttr: node.getAttribute?.('readonly'),
        inputmode: node.getAttribute?.('inputmode'),
      };
    }
    return origAppend(node);
  };

  let execCount = 0;
  doc.execCommand = cmd => {
    if (cmd === 'copy') {
      execCount += 1;
      return true;
    }
    return false;
  };

  // 1) 模拟安卓手机/TT 安全上下文下 navigator.clipboard.writeText 异步拒绝：
  //    必须在 await 前同一点击帧已同步完成 execCommand 兜底，且临时 textarea 不再放 -9999px 或 readonly
  const mobileRoot = {
    document: doc,
    isSecureContext: true,
    navigator: {
      userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Mobile Safari/537.36',
      clipboard: {
        writeText: () => Promise.reject(new Error('NotAllowedError')),
      },
    },
  };
  const okMobile = await copyTextSafely('手机端复制测试内容', mobileRoot);
  assert.equal(okMobile, true, '移动端异步 Clipboard 被拒时应由同帧预执行的同步 execCommand 兜底成功');
  assert.equal(execCount, 1, '同帧一次 execCommand 即可命中，无需二次重复');
  assert.equal(inspectedArea?.left, '0', '临时 textarea 位于可见视口 (0,0)，避免被 <dialog overflow:clip> 裁切');
  assert.notEqual(inspectedArea?.readOnly, true, '不设 readonly 避免 iOS/Android WebView 拒绝选区');
  assert.equal(inspectedArea?.inputmode, 'none', '使用 inputmode=none 抑制手机弹软键盘');

  // 2) Tauri 原生剪贴板插件通道优先命中
  let tauriCopied = '';
  const tauriRoot = {
    document: doc,
    __TAURI__: {
      clipboardManager: {
        async writeText(val) {
          tauriCopied = val;
        },
      },
    },
  };
  const okTauri = await copyTextSafely('tauri 原生复制', tauriRoot);
  assert.equal(okTauri, true);
  assert.equal(tauriCopied, 'tauri 原生复制');

  // 3) 当自动剪贴板彻底被容器禁掉时，点击「复制 AI 编写规范」必须自动弹出手动复制框
  const prevDoc = globalThis.document;
  const prevNav = globalThis.navigator;
  globalThis.document = doc;
  doc.execCommand = () => false;
  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { userAgent: mobileRoot.navigator.userAgent, clipboard: { writeText: () => Promise.reject(new Error('denied')) } },
    });
    const ctx = { extensionSettings: {}, saveSettingsDebounced() {} };
    const store = createSettingsStore({ getContext: () => ctx });
    const sDlg = createSettingsDialog({ getContext: () => ctx, store, onToggleShell() {} });
    sDlg.open('games');
    const sDlgEl = doc.getElementById('stm-settings-dialog');
    sDlgEl.querySelector('.stm-games-copy-spec-btn')?.click();
    await new Promise(r => setTimeout(r, 25));
    const fb = doc.getElementById('stm-diag-copy-fallback');
    assert.ok(fb, '剪贴板受限时小游戏复制规范应弹出手动拷贝兜底框');
    assert.equal(fb.querySelector('.stm-diag-fallback-textarea')?.value, CUSTOM_GAME_AI_PROMPT);
    sDlg.destroy();
  } finally {
    globalThis.document = prevDoc;
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNav });
  }
});

test('v0.9.97: 配套组件双头卡(角色卡库|存档管理) + 存档管理全功能 + 背景音乐与侧边悬浮球音乐钮', async () => {
  const { createSettingsStore } = await import('../src/core/schema.js');
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');
  const { createChatArchiveModal } = await import('../src/modules/chat-archive-modal.js');
  const { makeArchiveSaveKey } = await import('../src/modules/chat-archive-backend.js');
  const { createMusicEngine } = await import('../src/core/music-engine.js');
  const { createMusicFloat } = await import('../src/shell/music-float.js');
  const { createFloatCapsule } = await import('../src/shell/float-capsule.js');

  const harness = createMiniDomHarness();
  const wandMenu = harness.doc.createElement('div');
  wandMenu.id = 'extensionsMenu';
  harness.doc.body.append(wandMenu);
  const chatEl = harness.doc.createElement('div');
  chatEl.id = 'chat';
  harness.doc.body.append(chatEl);

  const prevDoc = globalThis.document;
  globalThis.document = harness.doc;

  try {
    const ctx = {
      extensionSettings: {},
      saveSettingsDebounced() {},
      getRequestHeaders: () => ({ 'X-CSRF-Token': 'tok' }),
      characterId: 0,
      groupId: null,
      chatId: 'save-main',
      characters: [
        { name: '江寒衣', avatar: 'jiang.png', chat: 'save-main' },
        { name: '沈清秋', avatar: 'shen.png', chat: 'shen-chat' },
      ],
      groups: [],
    };
    const store = createSettingsStore({ getContext: () => ctx });
    assert.equal(store.get().modules.chatArchive, true, '存档管理默认开启');
    assert.equal(store.get().modules.musicPlayer, false, '背景音乐默认关闭，按需开启');

    // 1) 配套组件双头卡（角色卡库｜存档管理）+ 背景音乐开关与魔法棒入口联动
    let archiveOpened = 0;
    let musicOpened = 0;
    let musicPaused = 0;
    const sDlg = createSettingsDialog({
      getContext: () => ctx,
      store,
      onToggleShell() {},
      onOpenChatArchive() {
        archiveOpened += 1;
      },
      onOpenMusicFloat() {
        musicOpened += 1;
      },
      onPauseMusic() {
        musicPaused += 1;
      },
    });
    sDlg.installFallbackEntries();
    assert.ok(harness.doc.getElementById('stm-wand-archive-entry'), '存档管理开启时挂载魔法棒入口');
    assert.equal(harness.doc.getElementById('stm-wand-music-entry'), null, '背景音乐关闭时不挂载魔法棒入口');

    sDlg.open('components');
    const sDlgEl = harness.doc.getElementById('stm-settings-dialog');
    const archiveHero = sDlgEl.querySelector('.stm-comp-hero-archive');
    assert.ok(archiveHero, '配套组件顶部右侧应渲染存档管理头卡');
    archiveHero.querySelector('.stm-comp-hero-open-btn').click();
    assert.equal(archiveOpened, 1, '点存档管理头卡「打开 ›」应呼出存档管理浮窗');

    // 开启「背景音乐」后应立即出现「打开」按钮并挂载魔法棒入口
    sDlg.open('components');
    const musicRow = sDlgEl
      .findAll(n => n.classList.contains('stm-switch-card'))
      .find(c => c.querySelector('.stm-switch-title')?.textContent === '背景音乐');
    assert.ok(musicRow);
    const musicInput = musicRow.querySelector('.stm-switch-input');
    musicInput.checked = true;
    musicInput.dispatchEvent({ type: 'change' });
    assert.equal(store.get().modules.musicPlayer, true);
    assert.ok(harness.doc.getElementById('stm-wand-music-entry'), '开启背景音乐后应挂载魔法棒入口');

    const musicRowAfter = sDlgEl
      .findAll(n => n.classList.contains('stm-switch-card'))
      .find(c => c.querySelector('.stm-switch-title')?.textContent === '背景音乐');
    musicRowAfter.querySelector('.stm-row-inline-btn').click();
    assert.equal(musicOpened, 1, '点背景音乐行内「打开」应呼出播放器浮窗');

    // 2) 存档管理浮窗：加载、置顶、编辑备注+同步磁盘改名、筛选与安全删除
    const mockChats = [
      {
        file_name: 'save-main.jsonl',
        file_size: '12KB',
        chat_items: 42,
        mes: '长夜微雨，檐下灯火未灭。',
        last_mes: '2026-12-10 @20h 00m 00s 000ms',
      },
      {
        file_name: 'save-he.jsonl',
        file_size: '8KB',
        chat_items: 18,
        mes: '雨过天晴，并肩回京。',
        last_mes: '2026-12-09 @10h 00m 00s 000ms',
      },
    ];
    const apiCalls = [];
    const mockFetcher = async (url, opts) => {
      const urlStr = String(url || '');
      const body = opts?.body ? JSON.parse(opts.body) : {};
      apiCalls.push({ url: urlStr, body });
      if (urlStr.endsWith('api/chats/search')) {
        return { ok: true, async json() { return [...mockChats]; } };
      }
      if (urlStr.endsWith('api/chats/rename')) {
        return {
          ok: true,
          async json() {
            return { ok: true, sanitizedFileName: body.renamed_file };
          },
        };
      }
      if (urlStr.endsWith('api/chats/delete')) {
        return { ok: true, async json() { return { ok: true }; } };
      }
      return { ok: true, async json() { return []; } };
    };

    const archiveModal = createChatArchiveModal({
      getContext: () => ctx,
      store,
      fetcher: mockFetcher,
    });
    archiveModal.open();
    await new Promise(r => setTimeout(r, 25));

    const archDlg = harness.doc.getElementById('stm-archive-dialog');
    assert.ok(archDlg, '存档管理浮窗已挂载');
    const initialCards = archDlg.findAll(n => n.classList.contains('stm-archive-card'));
    assert.equal(initialCards.length, 2);
    assert.equal(initialCards[0].querySelector('.stm-archive-title')?.textContent, 'save-main');
    assert.equal(initialCards[0].querySelector('.stm-archive-del-btn'), null, '当前正聊存档严禁显示删除按钮防误删');

    // 置顶第二条存档 save-he，应自动排至最顶
    initialCards[1].querySelector('.stm-archive-pin-btn').click();
    const afterPinCards = archDlg.findAll(n => n.classList.contains('stm-archive-card'));
    assert.equal(afterPinCards[0].querySelector('.stm-archive-title')?.textContent, 'save-he', '置顶后应立即排到第一位');

    // 编辑第一条（已置顶的 save-he）：写备注名、标签、剧情备注并勾选同步改磁盘文件名
    afterPinCards[0].querySelector('.stm-archive-edit-btn').click();
    const aliasInput = archDlg.querySelector('.stm-archive-alias-input');
    const tagInput = archDlg.querySelector('.stm-archive-tag-input');
    const noteInput = archDlg.querySelector('.stm-archive-note-input');
    const diskCb = archDlg.querySelector('.stm-archive-disk-check')?.querySelector('input');
    aliasInput.value = 'HE主线完结';
    aliasInput.dispatchEvent({ type: 'input' });
    tagInput.value = '甜线';
    tagInput.dispatchEvent({ type: 'input' });
    noteInput.value = '第 18 楼并肩回京';
    noteInput.dispatchEvent({ type: 'input' });
    diskCb.checked = true;
    diskCb.dispatchEvent({ type: 'change' });
    archDlg.querySelector('.stm-archive-save-meta-btn').click();
    await new Promise(r => setTimeout(r, 25));

    const renameCall = apiCalls.find(c => c.url.endsWith('api/chats/rename'));
    assert.ok(renameCall, '勾选同步改磁盘文件名时应调用 /api/chats/rename');
    assert.equal(renameCall.body.renamed_file, 'HE主线完结.jsonl');
    const migratedKey = makeArchiveSaveKey('char:jiang.png', 'HE主线完结');
    assert.ok(store.get().chatArchive.pins.includes(migratedKey), '磁盘改名后置顶键应无缝迁移');
    assert.equal(store.get().chatArchive.meta[migratedKey]?.tag, '甜线');

    // 二次确认安全删除非当前存档
    const cardsBeforeDel = archDlg.findAll(n => n.classList.contains('stm-archive-card'));
    cardsBeforeDel[0].querySelector('.stm-archive-del-btn').click();
    archDlg.querySelector('.stm-archive-del-confirm').click();
    await new Promise(r => setTimeout(r, 25));
    assert.ok(apiCalls.some(c => c.url.endsWith('api/chats/delete')), '二次确认后应调用 /api/chats/delete');
    assert.equal(store.get().chatArchive.pins.includes(migratedKey), false, '删除后同步清理置顶与备注元数据');
    assert.equal(archDlg.findAll(n => n.classList.contains('stm-archive-card')).length, 1);
    archiveModal.destroy();

    // 3) 背景音乐引擎 + 迷你浮窗 + 侧边悬浮球第 4 枚「♪」按钮
    const musicEngine = createMusicEngine({
      root: { document: harness.doc },
      store,
      getContext: () => ctx,
    });
    const musicFloat = createMusicFloat({
      root: { document: harness.doc },
      store,
      musicEngine,
    });
    const capsule = createFloatCapsule({
      root: {
        document: harness.doc,
        innerWidth: 1280,
        innerHeight: 800,
        addEventListener() {},
        removeEventListener() {},
      },
      store,
      getContext: () => ctx,
      onToggleMusic: () => musicFloat.toggle(),
      isMusicPlaying: () => musicEngine.getState().playing,
    });
    capsule.refresh();

    const musicCapBtn = harness.doc.getElementById('stm-float-capsule')?.querySelector('.stm-float-music');
    assert.ok(musicCapBtn, '悬浮球应内置第 4 枚音乐音符钮');
    assert.equal(musicCapBtn.hidden, false, '开启背景音乐后音符钮应显示');
    assert.equal(musicCapBtn.classList.contains('is-playing'), false);

    // 点悬浮球音符钮呼出迷你浮窗并播放「细雨听檐」
    musicCapBtn.click();
    assert.equal(musicFloat.isOpen(), true, '点悬浮球音乐钮应打开背景音乐迷你浮窗');
    const mfPanel = harness.doc.getElementById('stm-music-float');
    mfPanel.querySelector('.stm-mf-play-btn').click();
    await new Promise(r => setTimeout(r, 15));
    assert.equal(musicEngine.getState().playing, true);
    capsule.refresh();
    assert.equal(musicCapBtn.classList.contains('is-playing'), true, '播放中音符钮应呈现 is-playing 呼吸高亮');

    // 绑定「壁炉暖火」给角色 1（沈清秋），在播放态切角色后应自动切换为专属 BGM
    await musicEngine.next();
    assert.equal(musicEngine.getState().activeTrack.id, 'ambient:fire');
    ctx.characterId = 1;
    musicEngine.bindTrackToActiveEntity('ambient:waves');
    assert.equal(store.get().musicStudio.charBindings['char:shen.png'], 'ambient:waves');
    musicEngine.handleEntityChanged();
    await new Promise(r => setTimeout(r, 15));
    assert.equal(musicEngine.getState().activeTrack.id, 'ambient:waves', '播放中切到绑定了专属 BGM 的角色应自动切曲');

    // 验证解绑能彻底清空绑定（不误回退为当前曲目）
    musicEngine.bindTrackToActiveEntity('');
    assert.equal(store.get().musicStudio.charBindings['char:shen.png'], undefined, '解绑后应清除该角色 BGM 绑定');

    // 「我的歌单」已在首位，直接点「+ 音频直链」添加直链曲目
    mfPanel.querySelector('.stm-mf-url-toggle-btn').click();
    const uName = mfPanel.querySelector('.stm-mf-url-name');
    const uLink = mfPanel.querySelector('.stm-mf-url-link');
    uName.value = '月下古琴';
    uName.dispatchEvent({ type: 'input' });
    uLink.value = 'https://example.com/guqin.mp3';
    uLink.dispatchEvent({ type: 'input' });
    mfPanel.querySelector('.stm-mf-url-save-btn').click();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(store.get().musicStudio.tracks.length, 1);
    assert.equal(store.get().musicStudio.tracks[0].name, '月下古琴');

    // 关闭背景音乐总开关后，悬浮球音符钮隐藏、触发暂停回调
    sDlg.open('components');
    const musicOffInput = sDlgEl
      .findAll(n => n.classList.contains('stm-switch-card'))
      .find(c => c.querySelector('.stm-switch-title')?.textContent === '背景音乐')
      ?.querySelector('.stm-switch-input');
    musicOffInput.checked = false;
    musicOffInput.dispatchEvent({ type: 'change' });
    assert.equal(musicPaused, 1, '关闭背景音乐模块时应立即暂停音乐');
    capsule.refresh();
    assert.equal(musicCapBtn.hidden, true, '关闭背景音乐后悬浮球音符钮应自动隐藏');

    capsule.destroy();
    musicFloat.destroy();
    musicEngine.destroy();
    sDlg.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.9.98: 手机端背景音乐点开防误关(280ms宽限+visualViewport定位+14px触控防抖) & API 面板不再自动复活已删残留站子(如兔子镜)', async () => {
  const { createSettingsStore } = await import('../src/core/schema.js');
  const { createMusicEngine } = await import('../src/core/music-engine.js');
  const { createMusicFloat } = await import('../src/shell/music-float.js');
  const { createFloatCapsule } = await import('../src/shell/float-capsule.js');
  const { createApiDock } = await import('../src/modules/api-dock.js');

  const harness = createMiniDomHarness();
  const prevDoc = globalThis.document;
  globalThis.document = harness.doc;

  try {
    const ctx = {
      extensionSettings: {
        connectionManager: {
          profiles: [
            {
              id: 'rabbit-legacy',
              name: '兔子镜 · custom · [1Enter]gemini-4-argon',
              api: 'custom',
              'api-url': 'https://rabbit.example/v1',
              model: '[1Enter]gemini-4-argon',
              mode: 'cc',
            },
          ],
        },
      },
      saveSettingsDebounced() {},
      getRequestHeaders: () => ({}),
      characterId: 0,
      characters: [{ name: '测试角色', avatar: 'test.png', chat: 'c1' }],
      groups: [],
    };
    const store = createSettingsStore({ getContext: () => ctx });
    store.update({
      modules: { musicPlayer: true },
      apiStudio: {
        activeStationId: 'st_user_main',
        defaultStationId: 'st_user_main',
        stations: [
          {
            id: 'st_user_main',
            name: '自用主力站',
            source: 'custom',
            url: 'https://my.example/v1',
            model: 'gpt-4o',
          },
        ],
      },
    });

    // 1) 手机端打开背景音乐：改用与小游戏同源的纯 left/top 像素定位（顶部居中偏上、绝不掉出屏幕底缘）、无外部点击误关陷阱，且支持顶栏自由拖拽
    const mobileRoot = {
      document: harness.doc,
      innerWidth: 390,
      innerHeight: 780,
      visualViewport: {
        width: 390,
        height: 780,
        offsetLeft: 0,
        offsetTop: 0,
        addEventListener() {},
        removeEventListener() {},
      },
      addEventListener() {},
      removeEventListener() {},
    };
    const musicEngine = createMusicEngine({ root: mobileRoot, store, getContext: () => ctx });
    const musicFloat = createMusicFloat({ root: mobileRoot, store, musicEngine });

    musicFloat.open();
    assert.equal(musicFloat.isOpen(), true);
    const panel = harness.doc.getElementById('stm-music-float');
    assert.equal(panel.style.bottom, 'auto', '不再依赖 bottom 定位避免移动端错位/不可见');
    assert.equal(panel.style.top, '62px', '手机端默认居中偏上展开确保一眼可见');
    assert.equal(panel.style.left, '37px', '390px 手机端水平居中展示 316px 浮窗');

    // 外部点击不会误关可拖拽浮窗（与候场小游戏浮窗一致），且拖动顶栏可自由改变坐标
    harness.doc.dispatchEvent({ type: 'pointerdown', target: harness.doc.body });
    assert.equal(musicFloat.isOpen(), true, '外部点击不得误关背景音乐浮窗');
    const head = panel.querySelector('.stm-mf-head');
    assert.ok(head?.querySelector('.stm-mf-grip'), '音乐浮窗顶栏带拖拽把手图标');
    head.dispatchEvent({ type: 'pointerdown', pointerId: 2, clientX: 100, clientY: 80, target: head });
    head.dispatchEvent({ type: 'pointermove', pointerId: 2, clientX: 80, clientY: 160 });
    head.dispatchEvent({ type: 'pointerup', pointerId: 2 });
    assert.equal(panel.style.left, '17px', '拖动顶栏后水平坐标应随手更新');
    assert.equal(panel.style.top, '142px', '拖动顶栏后垂直坐标应随手更新');

    // 2) 悬浮球在手机 touch 上允许 10px 正常指肚抖动不误判为拖拽
    let toggleCalls = 0;
    const winListeners = {};
    const capRoot = {
      ...mobileRoot,
      addEventListener(ev, fn) {
        (winListeners[ev] ||= []).push(fn);
      },
      removeEventListener(ev, fn) {
        winListeners[ev] = (winListeners[ev] || []).filter(f => f !== fn);
      },
    };
    const capsule = createFloatCapsule({
      root: capRoot,
      store,
      getContext: () => ctx,
      onToggleMusic: () => {
        toggleCalls += 1;
      },
      isMusicPlaying: () => false,
    });
    capsule.refresh();
    const capEl = harness.doc.getElementById('stm-float-capsule');
    const mBtn = capEl.querySelector('.stm-float-music');
    capEl.dispatchEvent({ type: 'pointerdown', pointerId: 1, pointerType: 'touch', clientX: 370, clientY: 500, target: mBtn });
    for (const fn of winListeners.pointermove || []) {
      fn({ pointerId: 1, pointerType: 'touch', clientX: 376, clientY: 508, preventDefault() {} }); // hypot = 10px < 14px
    }
    for (const fn of winListeners.pointerup || []) {
      fn({ pointerId: 1, pointerType: 'touch' });
    }
    mBtn.click();
    assert.equal(toggleCalls, 1, '手机 touch 10px 指肚抖动不应吞掉音乐钮点击');

    // 3) API 面板首次打开（已有站子）不得再强行把酒馆残留的 connectionManager.profiles（如已卸载的兔子镜）重新拉回
    const apiDock = createApiDock({
      getContext: () => ctx,
      store,
    });
    apiDock.open();
    await new Promise(r => setTimeout(r, 25));
    const names = store.get().apiStudio.stations.map(s => s.name);
    assert.deepEqual(names, ['自用主力站'], '已删除的残留站子（如兔子镜）刷新重开 API 面板后绝不复活');

    apiDock.destroy();
    capsule.destroy();
    musicFloat.destroy();
    musicEngine.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.9.99: atmosphere.js 颜色避让严格限定在 .mes_text 内部，彻底修复 Claude Web 等在 html/body 写 --*-color 变量导致内心话/对白美化失效', async () => {
  const { buildPageOverrideCss } = await import('../src/shell/atmosphere.js');
  const css = buildPageOverrideCss(
    {
      bodyColor: '#eaeaea',
      quoteColor: '#ffd480',
      emColor: '#a8c7ff',
      quoteStyle: 'underline',
      emStyle: 'highlight',
      emItalic: 'normal',
    },
    { readerActive: true, isLightSurface: false },
  );
  assert.equal(
    css.includes(':not([style*="color"] *)'),
    false,
    '不得生成全局作用域的 :not([style*="color"] *)，防止 html/body 带颜色变量时误杀全页 em/q',
  );
  assert.ok(
    css.includes(':not(.mes_text [style*="color"] *)'),
    '应将内联颜色避让范围严格限定在 .mes_text 内部',
  );
});

test('v0.9.100: 移除内置旧版砚台预设文件与原生面板快捷按钮，设置面板更清爽中立', async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const { createSettingsStore } = await import('../src/core/schema.js');
  const { createSettingsDialog } = await import('../src/shell/settings-dialog.js');

  assert.equal(
    fsMod.existsSync(pathMod.resolve('integrated-suite/st-mate/assets/presets/砚台预设_V2.1.json')),
    false,
    '不再内置旧版砚台预设文件',
  );

  const harness = createMiniDomHarness();
  const prevDoc = globalThis.document;
  globalThis.document = harness.doc;
  try {
    const ctx = { extensionSettings: {}, saveSettingsDebounced() {} };
    const store = createSettingsStore({ getContext: () => ctx });
    const dlg = createSettingsDialog({ getContext: () => ctx, store, onToggleShell() {} });
    dlg.open('native');
    const dlgEl = harness.doc.getElementById('stm-settings-dialog');
    assert.equal(dlgEl.querySelector('.stm-preset-kit-btn'), null, '原生面板不再挂「导入砚台预设」按钮');
    dlg.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.9.101: 伴侣抽屉自动避让 Claude Web 等固定左侧栏 + 背景音乐「我的歌单」置顶且去除 0KB 歧义标签 + 顶栏短名紧凑贴合预设', async () => {
  const { computeDockContentBounds } = await import('../src/core/env.js');
  const { createSettingsStore } = await import('../src/core/schema.js');
  const { createMusicEngine } = await import('../src/core/music-engine.js');
  const { createMusicFloat } = await import('../src/shell/music-float.js');
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');

  // 1) 模拟 Claude Web：#sheld 占满 1440px 视口，左侧常驻 260px 固定侧栏
  const harness = createMiniDomHarness();
  const sheld = harness.doc.createElement('div');
  sheld.id = 'sheld';
  sheld.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1440, height: 900 });
  const sidebar = harness.doc.createElement('aside');
  sidebar.id = 'claude-sidebar';
  sidebar.className = 'claude-sidebar';
  sidebar.getBoundingClientRect = () => ({ left: 0, top: 0, width: 260, height: 900 });
  harness.doc.body.append(sheld, sidebar);

  const mockWin = {
    innerWidth: 1440,
    innerHeight: 900,
    getComputedStyle(node) {
      if (node === sidebar) {
        return { display: 'flex', visibility: 'visible', opacity: '1', position: 'fixed', pointerEvents: 'auto' };
      }
      return { display: 'block', visibility: 'visible', opacity: '1', position: 'relative', paddingLeft: '0px', paddingRight: '0px' };
    },
  };
  const bounds = computeDockContentBounds(mockWin, harness.doc);
  assert.deepEqual(bounds, { left: 268, width: 1172 }, '桌面端抽屉应自动让出 260px 固定左侧栏 + 8px 呼吸间距');

  // 2) 背景音乐浮窗默认首栏为「我的歌单」，次栏「内置白噪音」不再显示易误会的 0KB 标签
  const prevDoc = globalThis.document;
  globalThis.document = harness.doc;
  try {
    const ctx = { extensionSettings: {}, saveSettingsDebounced() {} };
    const store = createSettingsStore({ getContext: () => ctx });
    store.update({ modules: { musicPlayer: true } });
    const eng = createMusicEngine({ root: { document: harness.doc }, store, getContext: () => ctx });
    const mf = createMusicFloat({ root: { document: harness.doc, innerWidth: 390, innerHeight: 780 }, store, musicEngine: eng });
    mf.open();
    const panel = harness.doc.getElementById('stm-music-float');
    const tabBtns = panel.findAll(n => n.classList.contains('stm-mf-tab-btn'));
    assert.ok(tabBtns[0].textContent.startsWith('我的歌单'), '我的歌单应排在第一页签');
    assert.equal(tabBtns[0].classList.contains('is-active'), true, '默认打开即落焦我的歌单');
    assert.equal(tabBtns[1].textContent, '内置白噪音');
    tabBtns[1].click();
    const textAll = panel.findAll(() => true).map(n => n.textContent || '').join(' ');
    assert.equal(textAll.includes('0KB'), false, '内置白噪音列表不再展示易引起误会的 0KB 标签');
    mf.destroy();
    eng.destroy();
  } finally {
    globalThis.document = prevDoc;
  }

  // 3) style.css 顶栏角色身份卡不再强设 82px/88px min-width，短名自然紧贴预设
  const css = fsMod.readFileSync(pathMod.resolve('integrated-suite/st-mate/style.css'), 'utf8');
  assert.equal(css.includes('min-width: min(82px, 58%)'), false);
  assert.equal(css.includes('min-width: min(88px, 56%)'), false);
});

test('v0.9.102: 预设条目长名称自动换行完整展示 + 原版顶栏打开小游戏不再挂载 .openIcon 避免主题误藏聊天页', async () => {
  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const { createSettingsStore } = await import('../src/core/schema.js');
  const { createTopbar } = await import('../src/shell/topbar.js');

  // 1) .stm-prompt-name 支持自动换行而非单行省略号截断
  const css = fsMod.readFileSync(pathMod.resolve('integrated-suite/st-mate/style.css'), 'utf8');
  const promptNameRule = css.match(/(?:^|\n)\.stm-prompt-name\s*\{[^}]*\}/)?.[0] || '';
  assert.ok(promptNameRule.includes('white-space: normal'), '预设条目名称应允许换行完整显示');
  assert.equal(promptNameRule.includes('white-space: nowrap'), false, '预设条目名称不得再单行强截断');
  assert.equal(promptNameRule.includes('text-overflow: ellipsis'), false);

  // 2) 原版顶栏打开候场小游戏浮窗时，仅使用 .stm-native-icon-active 高亮，绝不给图标挂 .openIcon
  const harness = createMiniDomHarness();
  const prevDoc = globalThis.document;
  globalThis.document = harness.doc;
  try {
    const holder = harness.doc.createElement('div');
    holder.id = 'top-settings-holder';
    const userDrawer = harness.doc.createElement('div');
    userDrawer.id = 'user-settings-button';
    userDrawer.className = 'drawer';
    holder.append(userDrawer);
    harness.doc.body.append(holder);

    const ctx = { extensionSettings: {}, saveSettingsDebounced() {} };
    const store = createSettingsStore({ getContext: () => ctx });
    store.update({
      shellEnabled: true,
      topbarMode: 'native',
      nativeTopbarExtraIcons: ['stm-native-games-button'],
    });

    let gamesOpen = false;
    const topbar = createTopbar({
      getContext: () => ctx,
      store,
      moduleBridge: { getRegisteredHandle: () => null },
      onToggleGamesFloat: () => {
        gamesOpen = !gamesOpen;
      },
      isGamesFloatOpen: () => gamesOpen,
    });
    topbar.refresh();

    const gamesBtn = harness.doc.getElementById('stm-native-games-button');
    assert.ok(gamesBtn, '原版顶栏应已挂载小游戏入口');
    const toggle = gamesBtn.querySelector('.drawer-toggle');
    const icon = toggle.querySelector('.drawer-icon');

    gamesOpen = true;
    topbar.refresh();
    assert.equal(toggle.classList.contains('stm-native-icon-active'), true, '打开小游戏后顶栏图标应保持伴侣高亮');
    assert.equal(icon.classList.contains('openIcon'), false, '打开小游戏绝不可挂载原生 .openIcon，防止主题隐藏 #sheld');
    assert.equal(icon.classList.contains('closedIcon'), true, '图标应保持 closedIcon 避免触发全屏抽屉遮罩规则');

    topbar.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('v0.9.103: Claude Web 等将原生 #top-bar / #top-settings-holder 改为竖排固定侧栏（含展开/收起态）时正确避让且不误伤横向顶栏', async () => {
  const { computeDockContentBounds } = await import('../src/core/env.js');

  // 1) 展开态：#top-bar 竖排固定在左侧 240px × 900px
  const h1 = createMiniDomHarness();
  const sheld1 = h1.doc.createElement('div');
  sheld1.id = 'sheld';
  sheld1.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1440, height: 900 });
  const topBar1 = h1.doc.createElement('div');
  topBar1.id = 'top-bar';
  topBar1.getBoundingClientRect = () => ({ left: 0, top: 0, width: 240, height: 900 });
  h1.doc.body.append(sheld1, topBar1);

  const win1 = {
    innerWidth: 1440,
    innerHeight: 900,
    getComputedStyle(node) {
      if (node === topBar1) {
        return { display: 'flex', visibility: 'visible', opacity: '1', position: 'fixed', pointerEvents: 'auto' };
      }
      return { display: 'block', visibility: 'visible', opacity: '1', position: 'relative', paddingLeft: '0px', paddingRight: '0px' };
    },
  };
  assert.deepEqual(
    computeDockContentBounds(win1, h1.doc),
    { left: 248, width: 1192 },
    '竖排固定 #top-bar 展开态（240px）应被正确避让',
  );

  // 2) 收起态：#top-settings-holder 竖排窄轨 64px × 900px
  const h2 = createMiniDomHarness();
  const sheld2 = h2.doc.createElement('div');
  sheld2.id = 'sheld';
  sheld2.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1440, height: 900 });
  const topBar2 = h2.doc.createElement('div');
  topBar2.id = 'top-bar';
  topBar2.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
  const holder2 = h2.doc.createElement('div');
  holder2.id = 'top-settings-holder';
  holder2.getBoundingClientRect = () => ({ left: 0, top: 0, width: 64, height: 900 });
  topBar2.append(holder2);
  h2.doc.body.append(sheld2, topBar2);

  const win2 = {
    innerWidth: 1440,
    innerHeight: 900,
    getComputedStyle(node) {
      if (node === holder2) {
        return { display: 'flex', visibility: 'visible', opacity: '1', position: 'fixed', pointerEvents: 'auto' };
      }
      return { display: 'block', visibility: 'visible', opacity: '1', position: 'relative', paddingLeft: '0px', paddingRight: '0px' };
    },
  };
  assert.deepEqual(
    computeDockContentBounds(win2, h2.doc),
    { left: 72, width: 1368 },
    '竖排固定 #top-settings-holder 收起窄轨（64px）应被正确避让',
  );

  // 3) 普通横向顶栏（1440px × 44px）：绝不误判为侧栏
  const h3 = createMiniDomHarness();
  const sheld3 = h3.doc.createElement('div');
  sheld3.id = 'sheld';
  sheld3.getBoundingClientRect = () => ({ left: 120, top: 44, width: 1200, height: 856 });
  const topBar3 = h3.doc.createElement('div');
  topBar3.id = 'top-bar';
  topBar3.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1440, height: 44 });
  h3.doc.body.append(sheld3, topBar3);

  const win3 = {
    innerWidth: 1440,
    innerHeight: 900,
    getComputedStyle(node) {
      if (node === topBar3) {
        return { display: 'flex', visibility: 'visible', opacity: '1', position: 'fixed', pointerEvents: 'auto' };
      }
      return { display: 'block', visibility: 'visible', opacity: '1', position: 'relative', paddingLeft: '0px', paddingRight: '0px' };
    },
  };
  assert.deepEqual(
    computeDockContentBounds(win3, h3.doc),
    { left: 120, width: 1200 },
    '普通横向顶栏绝不可触发侧栏避让',
  );
});

test('v0.9.104: 候场小游戏电脑端支持滚轮与左右箭头切栏 + 自定义小游戏自动同步酒馆文件目录跨端游玩', async () => {
  const {
    saveCustomGameHtml,
    loadCustomGameHtml,
    deleteCustomGameHtml,
    buildCustomGameServerFileName,
  } = await import('../src/core/custom-games-store.js');
  const { createSettingsStore } = await import('../src/core/schema.js');
  const { createGamesFloat } = await import('../src/shell/games-float.js');

  // 1) 跨端同步：PC 端保存上传至 /api/files/upload，另一台设备本地无缓存时自动从 /user/files/ 拉取，删除时同步清理
  const serverFiles = new Map();
  const mockCtx = { getRequestHeaders: () => ({ 'X-CSRF-Token': 'tok-1' }) };
  const mockFetcher = async (url, init = {}) => {
    const href = String(url);
    if (href === '/api/files/upload' && init.method === 'POST') {
      const body = JSON.parse(init.body);
      const rawText = Buffer.from(body.data, 'base64').toString('utf8');
      const path = `/user/files/${body.name}`;
      serverFiles.set(path, rawText);
      return { ok: true, status: 200, json: async () => ({ path }) };
    }
    if (href.startsWith('/user/files/') && (!init.method || init.method === 'GET')) {
      if (!serverFiles.has(href)) return { ok: false, status: 404, text: async () => '' };
      return { ok: true, status: 200, text: async () => serverFiles.get(href) };
    }
    if (href === '/api/files/delete' && init.method === 'POST') {
      const body = JSON.parse(init.body);
      const key = body.path.startsWith('/') ? body.path : `/${body.path}`;
      serverFiles.delete(key);
      return { ok: true, status: 200 };
    }
    return { ok: false, status: 404 };
  };

  const gameId = 'cg_sync_pet_01';
  const htmlSample = '<!DOCTYPE html><html><body><h1>像素小宠物</h1></body></html>';
  const saveRes = await saveCustomGameHtml(gameId, htmlSample, {
    getContext: () => mockCtx,
    fetcher: mockFetcher,
  });
  assert.equal(saveRes.ok, true);
  assert.equal(saveRes.serverPath, `/user/files/${buildCustomGameServerFileName(gameId)}`);
  assert.equal(serverFiles.get(saveRes.serverPath), htmlSample, '导入后应同步上传至酒馆用户文件目录');

  // 模拟手机端全新设备（先只清本机内存缓存，再直接远端读取）
  await deleteCustomGameHtml(gameId, {
    getContext: () => mockCtx,
    fetcher: async () => ({ ok: false, status: 500 }), // 仅清本机，保留服务端文件以模拟跨端
  });
  const loadedOnPhone = await loadCustomGameHtml(gameId, {
    serverPath: saveRes.serverPath,
    getContext: () => mockCtx,
    fetcher: mockFetcher,
  });
  assert.equal(loadedOnPhone, htmlSample, '手机端无本机 IndexedDB 缓存时应自动从酒馆后端拉取并游玩');

  // 正常删除应连同服务端文件一并清理
  await deleteCustomGameHtml(gameId, {
    serverPath: saveRes.serverPath,
    getContext: () => mockCtx,
    fetcher: mockFetcher,
  });
  assert.equal(serverFiles.has(saveRes.serverPath), false, '删除游戏后应同步清理服务端文件');

  // 2) 电脑端页签栏溢出时自动显示 ‹/› 箭头，支持点击翻页与鼠标滚轮横向滑动
  const harness = createMiniDomHarness();
  const prevDoc = globalThis.document;
  globalThis.document = harness.doc;
  try {
    const ctx = { extensionSettings: {}, saveSettingsDebounced() {} };
    const store = createSettingsStore({ getContext: () => ctx });
    store.update({
      shellEnabled: true,
      gamesConfig: {
        hiddenBuiltins: [],
        customGames: [
          { id: 'cg_a', name: '猛鬼夜守宿舍', createdAt: 1, serverPath: '/user/files/stm_game_cg_a.txt' },
          { id: 'cg_b', name: '像素小宠物', createdAt: 2, serverPath: '/user/files/stm_game_cg_b.txt' },
        ],
      },
    });
    assert.equal(store.get().gamesConfig.customGames[0].serverPath, '/user/files/stm_game_cg_a.txt');

    const gf = createGamesFloat({
      root: { document: harness.doc, innerWidth: 1280, innerHeight: 800 },
      store,
      getContext: () => ctx,
      loadGamesModule: async () => ({
        createMiniGameInstance: () => ({ el: harness.doc.createElement('div'), onActivate() {}, onDeactivate() {}, destroy() {} }),
      }),
    });
    gf.open();
    const panel = harness.doc.getElementById('stm-games-float');
    const tabBar = panel.querySelector('.stm-gf-tabs');
    const prevBtn = panel.querySelector('.stm-gf-tab-nav.is-prev');
    const nextBtn = panel.querySelector('.stm-gf-tab-nav.is-next');
    assert.ok(tabBar && prevBtn && nextBtn, '浮窗应包含页签栏与左右翻页箭头');

    // 模拟横向溢出（scrollWidth 480 > clientWidth 240）
    tabBar.scrollWidth = 480;
    tabBar.clientWidth = 240;
    tabBar.scrollLeft = 0;
    tabBar.dispatchEvent({ type: 'scroll' });
    assert.equal(prevBtn.hidden, true, '位于最左侧时左箭头隐藏');
    assert.equal(nextBtn.hidden, false, '右侧仍有隐藏游戏时右箭头显示');

    // 点右箭头应向右滚动并亮出左箭头
    nextBtn.click();
    assert.ok(tabBar.scrollLeft > 0, '点击右箭头应横向滚动露出后续游戏');
    assert.equal(prevBtn.hidden, false, '向右滚动后左箭头应亮出');

    // 模拟鼠标纵滚轮转换为横向滚动
    const beforeWheel = tabBar.scrollLeft;
    let prevented = false;
    tabBar.dispatchEvent({
      type: 'wheel',
      deltaY: 60,
      deltaX: 0,
      preventDefault() {
        prevented = true;
      },
    });
    assert.equal(prevented, true, '鼠标滚轮应拦截默认纵向滚动并转为横向滑栏');
    assert.equal(tabBar.scrollLeft, beforeWheel + 60);

    gf.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});
