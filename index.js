/**
 * 砚台 · ST伴侣 (st-mate) · 主入口与生命周期协调器
 * 严格遵循单一实例、无损回退、TauriTavern 首帧异步挂载、移动端样式自动破缓存与标准 SillyTavern getContext() 规范。
 */

import {
  clearCompanionUiTheme,
  clearSurfaceOpacityGuard,
  clearTauriSafeAreaGuard,
  createTauriOverlayBackGuard,
  detectPlatform,
  getHostContext,
  hasActiveChatSelection,
  scheduleIdleBoot,
  setClassIfChanged,
  syncCompanionUiTheme,
  syncRootHtmlMirrorClasses,
  syncSurfaceOpacityGuard,
  syncTauriSafeAreaGuard,
} from './src/core/env.js?v=1.1.11';
import {
  closeExportFallbackDialog,
  isExportFallbackDialogOpen,
} from './src/core/file-saver.js?v=1.0.8';
import { shouldKeepOtherDockOpen } from './src/core/desktop-dock-layout.js?v=1.1.21';
import { STM_SCHEMA_VERSION, createSettingsStore } from './src/core/schema.js?v=1.1.25';
import { CONTROL_REGISTRY_KEY, STM_RUNTIME_KEY, createModuleBridge, ensureControlRegistry } from './src/core/registry.js?v=1.0.94';
import {
  createRuntimeErrorRecorder,
  createSuiteCoordinator,
  isSafeModeRequested,
} from './src/core/suite-guard.js?v=1.1.10';
import {
  closeAllNativeDrawers,
  closeNativeOptionsMenu,
  formatStartupToastText,
  getOpenNativeDrawerIds,
  installToastSwipeDismiss,
  toastMessage,
} from './src/shell/host-actions.js?v=1.1.12';
import { createDrawerBridge } from './src/shell/drawer-bridge.js?v=1.0.8';
import { createExtensionsTidy } from './src/shell/extensions-tidy.js?v=1.1.15';
import { createRegexOrganizer } from './src/shell/regex-organizer.js?v=1.0.15';
import { createChatVision } from './src/shell/chat-vision.js?v=1.0.8';
import { createComposerExpand } from './src/shell/composer-expand.js?v=1.0.8';
import { createMobileKeyboardGuard } from './src/shell/mobile-keyboard-guard.js?v=1.0.42';
import { createFloorActions } from './src/shell/floor-actions.js?v=1.1.14';
import { createFloatCapsule, scrollToLatestReplyTop } from './src/shell/float-capsule.js?v=1.1.11';
import { createGamesFloat } from './src/shell/games-float.js?v=1.0.53';
import { createMusicEngine } from './src/core/music-engine.js?v=1.0.8';
import { createGenerationKeepAlive } from './src/core/keep-alive.js?v=1.0.72';
import { createMusicFloat } from './src/shell/music-float.js?v=1.0.8';
import { createTopbar } from './src/shell/topbar.js?v=1.1.14';
import { createHomeCloak } from './src/shell/home-cloak.js?v=1.1.12';
import { createTapImmersive } from './src/shell/tap-immersive.js?v=1.1.23';
import { createRerollConfirmGuard } from './src/shell/reroll-confirm.js?v=1.1.25';
import { createAtmosphere } from './src/shell/atmosphere.js?v=1.1.16';
import { createPerfEngine, sanitizeStreamingReasoningHeadingIds } from './src/shell/perf-engine.js?v=1.1.16';
import { createReaderDock } from './src/shell/reader-dock.js?v=1.1.26';
import { createReadingTools } from './src/shell/reading-tools.js?v=1.0.13';
import { createContextFloorLimitController } from './src/shell/context-floor-limit.js?v=1.1.9';
import { readSecretsMap } from './src/modules/api-backend.js?v=1.0.89';
import {
  requestAssistantCompletion,
  resolveAssistantRuntimeChannel,
} from './src/modules/assistant-core.js?v=1.0.89';
import { createApiDock } from './src/modules/api-dock.js?v=1.1.21';
import {
  applyReasoningBindingForPreset,
  clearPresetPromptGroupGuard,
  createActiveChatPresetSyncScheduler,
  evaluateChatChangedPresetSync,
  flushDeferredNativePromptRender,
  getChatBindingKey,
  getEntityBindingKey,
  getHostPresetState,
  isBaiBaiPromptGroupRuntimeActive,
  primeHostOpenAiModule,
  reconcileGuardedPresetPromptGroups,
  syncPresetForActiveChat,
} from './src/modules/preset-backend.js?v=1.1.24';
import {
  createActiveChatAppearanceSyncScheduler,
  createAppearanceBaselineTracker,
  formatCompanionSyncToastNote,
  getHostThemeState,
  recordManualGlobalThemeSwitch,
  syncAppearanceForActiveChat,
  syncDayNightAppearanceIfNeeded,
  syncThemeCompanionsForActiveTheme,
} from './src/modules/theme-binding.js?v=1.1.26';
import { createPresetDock } from './src/modules/preset-dock.js?v=1.1.24';
import {
  primeHostWorldInfoModule,
  refreshHostWorldInfoList,
  syncChatWorldBooksForActiveChat,
} from './src/modules/char-world-backend.js?v=1.1.24';
import { createCharWorldDock } from './src/modules/char-world-dock.js?v=1.1.24';
import { createCharLibraryModal } from './src/modules/char-library-modal.js?v=1.0.88';
import { createChatArchiveModal } from './src/modules/chat-archive-modal.js?v=1.0.72';
import { createThemeStudioModal } from './src/modules/theme-studio-modal.js?v=1.1.26';
import { createSmartImporterController } from './src/modules/smart-importer.js?v=1.1.24';
import { syncActiveCompanionThemeOnBoot } from './src/core/companion-kit.js?v=1.0.98';
import { createSettingsDialog } from './src/shell/settings-dialog.js?v=1.1.25';
import { createWelcomeGuide } from './src/shell/welcome-guide.js?v=1.0.8';

const STM_VERSION = '1.1.26';
const STM_ASSET_REV = '1.1.26';

/**
 * 移动端浏览器无 Ctrl+F5 强刷能力：启动时自动为 st-mate/style.css 附加当前版本号参数，
 * 确保手机下拉普通刷新也能 100% 加载最新样式表。
 */
function ensureFreshStylesheet() {
  const doc = globalThis.document;
  if (!doc) return;
  for (const link of doc.querySelectorAll('link[rel="stylesheet"]')) {
    const href = link.getAttribute('href') || '';
    if (
      (href.includes('st-mate/style.css') || href.includes('yantai-bookshelf/style.css')) &&
      !href.includes(`v=${STM_ASSET_REV}`)
    ) {
      const baseHref = href.split('?')[0];
      link.setAttribute('href', `${baseHref}?v=${STM_ASSET_REV}`);
    }
  }
}

function createStMateRuntime() {
  let enabled = false;
  let cancelBoot = null;
  let bootPollTimer = 0;
  let autoProvisionTimer = 0;
  let bootAutoProvisionTriggered = false;
  const lateGuardTimers = [];
  let safeModeNotified = false;
  let startupNotified = false;
  let unsubscribeStore = null;
  const eventCleanups = [];
  let controlHandle = null;

  const getContext = () => getHostContext(globalThis);
  const store = createSettingsStore({ getContext });
  const moduleBridge = createModuleBridge({ root: globalThis, getContext, store });

  let suiteCoordinator = null;
  let runtimeErrorRecorder = null;
  let settingsDialog = null;
  let welcomeGuide = null;
  let homeCloak = null;
  let smartImporter = null;
  let tapImmersive = null;
  let rerollConfirmGuard = null;
  let drawerBridge = null;
  let extensionsTidy = null;
  let regexOrganizer = null;
  let chatVision = null;
  let composerExpand = null;
  let mobileKeyboardGuard = null;
  let floorActions = null;
  let floatCapsule = null;
  let gamesFloat = null;
  let musicEngine = null;
  let generationKeepAlive = null;
  let musicFloat = null;
  let unsubscribeMusic = null;
  let topbar = null;
  let atmosphere = null;
  let perfEngine = null;
  let readingTools = null;
  let contextFloorLimit = null;
  let readerDock = null;
  let apiDock = null;
  let presetDock = null;
  let charWorldDock = null;
  let charLibraryModal = null;
  let chatArchiveModal = null;
  let themeStudioModal = null;
  let toastSwipeDismiss = null;
  let ttOverlayBackGuard = null;
  let lastDockDismissedAt = 0;
  let appearanceFollowupTimer = 0;
  let appearanceRetryUsed = false;
  let dayNightTimer = 0;
  let dayNightRetryTimer = 0;
  let dayNightMql = null;
  let dayNightMqlListener = null;
  let activeDayNightWatcherKey = '';
  let lastDayNightPeriod = '';
  let refreshAllRaf = 0;
  let pendingRefreshOpts = null;
  let nativeThemeChangeTimer = 0;
  let normalReplyGenPending = false;
  let autoReplyTopTimer = 0;
  let baibaiGroupFastTimer = 0;
  let baibaiGroupDebouncedTimer = 0;
  let lastBaibaiGroupGuardSaveAt = 0;
  const appearanceBaselineTracker = createAppearanceBaselineTracker();

  function cancelPendingBaibaiGroupGuard() {
    if (baibaiGroupFastTimer) {
      globalThis.clearTimeout(baibaiGroupFastTimer);
      baibaiGroupFastTimer = 0;
    }
    if (baibaiGroupDebouncedTimer) {
      globalThis.clearTimeout(baibaiGroupDebouncedTimer);
      baibaiGroupDebouncedTimer = 0;
    }
  }

  function reconcilePresetGroupsAfterHostEvent({ allowPersist = false } = {}) {
    if (!enabled) return false;
    const ctx = getContext?.();
    const oai = ctx?.chatCompletionSettings;
    if (!oai) return false;
    const res = reconcileGuardedPresetPromptGroups(oai);
    if (!res?.restored) return false;
    if (allowPersist && typeof ctx?.saveSettingsDebounced === 'function') {
      const now = Date.now();
      if (now - lastBaibaiGroupGuardSaveAt >= 3000) {
        lastBaibaiGroupGuardSaveAt = now;
        ctx.saveSettingsDebounced();
      }
    }
    presetDock?.refresh?.();
    return true;
  }

  function scheduleBaibaiGroupGuardCheck(delayMs = 320, { allowPersist = false, slot = 'fast' } = {}) {
    if (!enabled || !isBaiBaiPromptGroupRuntimeActive()) return;
    if (slot === 'debounced') {
      if (baibaiGroupDebouncedTimer) {
        globalThis.clearTimeout(baibaiGroupDebouncedTimer);
      }
      baibaiGroupDebouncedTimer = globalThis.setTimeout(() => {
        baibaiGroupDebouncedTimer = 0;
        reconcilePresetGroupsAfterHostEvent({ allowPersist });
      }, delayMs);
      return;
    }
    if (baibaiGroupFastTimer) {
      globalThis.clearTimeout(baibaiGroupFastTimer);
    }
    baibaiGroupFastTimer = globalThis.setTimeout(() => {
      baibaiGroupFastTimer = 0;
      reconcilePresetGroupsAfterHostEvent({ allowPersist });
    }, delayMs);
  }

  function cancelPendingAutoReplyTop() {
    if (autoReplyTopTimer) {
      globalThis.clearTimeout(autoReplyTopTimer);
      autoReplyTopTimer = 0;
    }
  }

  function scheduleAutoScrollReplyTopIfEnabled() {
    cancelPendingAutoReplyTop();
    if (!enabled) return;
    const settings = store?.get?.();
    if (!settings?.shellEnabled || !settings?.autoScrollReplyTop) return;
    if (homeCloak?.isHomeCloaked?.()) return;
    const ctx = getContext?.();
    if (!hasActiveChatSelection(ctx)) return;
    // 延后 140ms 待酒馆原生末尾滚底完成后再平滑回到本条最新回复开头
    autoReplyTopTimer = globalThis.setTimeout(() => {
      autoReplyTopTimer = 0;
      if (!enabled) return;
      const curSettings = store?.get?.();
      if (!curSettings?.shellEnabled || !curSettings?.autoScrollReplyTop) return;
      if (homeCloak?.isHomeCloaked?.()) return;
      const liveCtx = getContext?.();
      if (!hasActiveChatSelection(liveCtx)) return;
      const chatEl = globalThis.document?.getElementById?.('chat');
      if (!chatEl) return;
      scrollToLatestReplyTop(chatEl, { ctx: liveCtx, smooth: true, win: globalThis });
    }, 140);
  }

  function handleAppearanceChanged() {
    if (!enabled) return;
    atmosphere?.refresh();
    syncUiThemeAndSurface();
    topbar?.syncSheldLayoutClasses?.();
    tapImmersive?.refresh();
    floorActions?.refresh();
    readerDock?.refresh();
    charWorldDock?.refresh();
    themeStudioModal?.refresh();
    if (appearanceFollowupTimer) {
      globalThis.clearTimeout(appearanceFollowupTimer);
    }
    appearanceFollowupTimer = globalThis.setTimeout(() => {
      appearanceFollowupTimer = 0;
      if (!enabled) return;
      atmosphere?.refresh();
      syncUiThemeAndSurface();
      topbar?.syncSheldLayoutClasses?.();
      tapImmersive?.refresh();
    }, 90);
  }

  const appearanceSyncScheduler = createActiveChatAppearanceSyncScheduler({
    isEnabled: () => enabled,
    runSync: ({ isCurrent }) => {
      const res = syncAppearanceForActiveChat({
        getContext,
        store,
        doc: globalThis.document,
        baselineTracker: appearanceBaselineTracker,
        onApplied: () => {
          if (isCurrent()) {
            handleAppearanceChanged();
          }
        },
      });
      if (res?.changed && isCurrent()) {
        handleAppearanceChanged();
      }
      if (res?.retryNeeded && !appearanceRetryUsed && isCurrent()) {
        appearanceRetryUsed = true;
        appearanceSyncScheduler.schedule(450);
      } else if (!res?.retryNeeded) {
        appearanceRetryUsed = false;
      }
      return res;
    },
  });

  function scheduleActiveChatAppearanceSync(delayMs = 45) {
    appearanceSyncScheduler.schedule(delayMs);
  }

  function clearDayNightWatchers() {
    if (dayNightTimer) {
      globalThis.clearInterval(dayNightTimer);
      dayNightTimer = 0;
    }
    if (dayNightRetryTimer) {
      globalThis.clearTimeout(dayNightRetryTimer);
      dayNightRetryTimer = 0;
    }
    if (dayNightMql && dayNightMqlListener) {
      try {
        if (typeof dayNightMql.removeEventListener === 'function') {
          dayNightMql.removeEventListener('change', dayNightMqlListener);
        } else if (typeof dayNightMql.removeListener === 'function') {
          dayNightMql.removeListener(dayNightMqlListener);
        }
      } catch {
        // ignore media listener cleanup error
      }
    }
    dayNightMql = null;
    dayNightMqlListener = null;
    activeDayNightWatcherKey = '';
  }

  function runDayNightSync({ force = false, silentToast = true, allowRetry = true } = {}) {
    if (!enabled) return null;
    const res = syncDayNightAppearanceIfNeeded({
      getContext,
      store,
      doc: globalThis.document,
      root: globalThis,
      baselineTracker: appearanceBaselineTracker,
      force,
      lastAppliedPeriod: lastDayNightPeriod,
    });
    if (res?.retryNeeded && allowRetry) {
      if (dayNightRetryTimer) globalThis.clearTimeout(dayNightRetryTimer);
      dayNightRetryTimer = globalThis.setTimeout(() => {
        dayNightRetryTimer = 0;
        runDayNightSync({ force: true, silentToast, allowRetry: false });
      }, 450);
      return res;
    }
    if (res?.period && (res.ok || res.reason === 'profile_missing')) {
      lastDayNightPeriod = res.period;
    }
    if (res?.applied) {
      handleAppearanceChanged();
      if (!silentToast) {
        toastMessage(
          res.period === 'night' ? '已自动切换至夜间方案' : '已自动切换至白天方案',
          'info',
        );
      }
    }
    return res;
  }

  function syncDayNightWatchers() {
    if (!enabled) {
      clearDayNightWatchers();
      lastDayNightPeriod = '';
      return;
    }
    const settings = store.get();
    const mode = settings?.appearanceStudio?.dayNightAuto?.mode || 'off';
    const nextKey = !settings?.shellEnabled || mode === 'off' ? 'off' : mode;
    if (nextKey === activeDayNightWatcherKey) return;
    clearDayNightWatchers();
    activeDayNightWatcherKey = nextKey;
    if (nextKey === 'off') {
      lastDayNightPeriod = '';
      return;
    }
    if (nextKey === 'system') {
      try {
        const mql = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
        if (mql) {
          const onSchemeChange = () => {
            if (!enabled) return;
            runDayNightSync({ force: false, silentToast: false });
          };
          if (typeof mql.addEventListener === 'function') {
            mql.addEventListener('change', onSchemeChange);
          } else if (typeof mql.addListener === 'function') {
            mql.addListener(onSchemeChange);
          }
          dayNightMql = mql;
          dayNightMqlListener = onSchemeChange;
        }
      } catch {
        // ignore matchMedia error
      }
    } else if (nextKey === 'schedule') {
      dayNightTimer = globalThis.setInterval(() => {
        if (!enabled) return;
        runDayNightSync({ force: false, silentToast: false });
      }, 60_000);
    }
  }

  let lastSyncedPresetEntityKey = '';
  let lastSyncedPresetChatKey = '';
  let worldBookSyncTimer = 0;
  let worldBookRetryUsed = false;

  const presetSyncScheduler = createActiveChatPresetSyncScheduler({
    isEnabled: () => enabled,
    beforeSync: () => presetDock?.flushPendingSave?.(),
    runSync: async ({ isCurrent, shouldAbort }) => {
      const res = await syncPresetForActiveChat({
        getContext,
        store,
        shouldAbort,
        onSwitched: () => {
          if (isCurrent()) {
            topbar?.refresh();
            presetDock?.refresh();
            charWorldDock?.refresh();
          }
        },
      });
      if (
        isCurrent() &&
        res &&
        !res.superseded &&
        res.reason !== 'no_presets_loaded' &&
        res.reason !== 'disabled' &&
        res.reason !== 'no_active_chat'
      ) {
        const ctxNow = getContext();
        const syncedKey = getEntityBindingKey(ctxNow);
        const syncedChatKey = getChatBindingKey(ctxNow);
        if (syncedKey) {
          lastSyncedPresetEntityKey = syncedKey;
          lastSyncedPresetChatKey = syncedChatKey;
        }
      }
      if (res?.switched && isCurrent()) {
        topbar?.refresh();
        presetDock?.refresh();
        charWorldDock?.refresh();
      }
      return res;
    },
  });

  /**
   * 在酒馆原生 CHAT_CHANGED autoSelectPreset 执行后的短微延迟内，串行且按最新序号幂等同步当前存档/角色绑定的预设。
   */
  function scheduleActiveChatPresetSync(delayMs = 30) {
    void presetSyncScheduler.schedule(delayMs);
  }

  /**
   * 切档/启动时幂等挂卸当前存档绑定的「一档多世界书」（绝不干扰玩家永久全局书与记忆插件聊天书槽位）。
   */
  function scheduleActiveChatWorldBookSync(delayMs = 35) {
    if (worldBookSyncTimer) {
      globalThis.clearTimeout(worldBookSyncTimer);
    }
    worldBookSyncTimer = globalThis.setTimeout(() => {
      worldBookSyncTimer = 0;
      if (!enabled) return;
      const res = syncChatWorldBooksForActiveChat({
        getContext,
        store,
        doc: globalThis.document,
      });
      if (res?.changed) {
        charWorldDock?.refresh();
      }
      if (res?.retryNeeded && !worldBookRetryUsed) {
        worldBookRetryUsed = true;
        scheduleActiveChatWorldBookSync(450);
      } else if (!res?.retryNeeded) {
        worldBookRetryUsed = false;
      }
    }, delayMs);
  }

  function scheduleSuiteAutoProvision(delayMs = 1800, { force = false } = {}) {
    if (!force && bootAutoProvisionTriggered) return;
    if (autoProvisionTimer) {
      globalThis.clearTimeout(autoProvisionTimer);
    }
    autoProvisionTimer = globalThis.setTimeout(() => {
      autoProvisionTimer = 0;
      if (!enabled || !suiteCoordinator) return;
      if (!force) {
        if (bootAutoProvisionTriggered) return;
        bootAutoProvisionTriggered = true;
      }
      void suiteCoordinator.autoProvisionIfNeeded({ skipDiscoverIfSteady: !force });
    }, delayMs);
  }

  async function toggleShell(nextEnabled) {
    const normalized = Boolean(nextEnabled);
    if (normalized) {
      store.update({ shellEnabled: true }, { silent: true });
      await moduleBridge.applyAllFromStore();
      scheduleActiveChatWorldBookSync(40);
      scheduleSuiteAutoProvision(600, { force: true });
    } else {
      apiDock?.flushPendingSave?.();
      await Promise.allSettled([
        presetDock?.flushPendingSave?.(),
        charWorldDock?.flushPendingSave?.(),
      ]);
      syncChatWorldBooksForActiveChat({
        getContext,
        store,
        doc: globalThis.document,
        forceUnmountAll: true,
      });
      readerDock?.close();
      apiDock?.close();
      presetDock?.close();
      charWorldDock?.close();
      charLibraryModal?.close();
      contextFloorLimit?.close();
      floorActions?.closeMenu();
      floatCapsule?.close();
      gamesFloat?.close();
      globalThis.document?.getElementById?.('stm-portrait-lightbox')?.remove?.();
      tapImmersive?.exit();
      closeAllNativeDrawers();
      store.update({ shellEnabled: false }, { silent: true });
      await moduleBridge.suspendAllForNative();
    }
    syncDayNightWatchers();
    refreshAll();
    // 立即落盘总开关切换（避免安卓 PWA/手机浏览器用户刚点完开关就杀进程导致防抖未写入弹回）
    try {
      void getContext?.()?.saveSettings?.();
    } catch {
      // ignore host save errors
    }
    toastMessage(
      normalized
        ? '已恢复 ST伴侣界面与个人模块配置'
        : '已切回纯原生酒馆（点首页或底栏魔法棒「ST伴侣设置」可一键恢复）',
    );
  }

  function syncUiThemeAndSurface() {
    syncCompanionUiTheme(globalThis, store.get().uiTheme, { active: true });
    syncSurfaceOpacityGuard(globalThis);
  }

  function refreshAll({ shouldHydrate = false, skipExtensionReorder = false, lightweight = false } = {}) {
    if (!enabled) return;
    if (shouldHydrate) {
      store.hydrate();
    }
    if (!lightweight) {
      syncTauriSafeAreaGuard(globalThis);
    }
    syncUiThemeAndSurface();
    perfEngine?.refresh();
    homeCloak?.refresh();
    tapImmersive?.refresh();
    rerollConfirmGuard?.refresh();
    topbar?.refresh();
    drawerBridge?.sync();
    if (skipExtensionReorder) {
      extensionsTidy?.refreshHeroStatus?.();
    } else {
      extensionsTidy?.sync();
    }
    regexOrganizer?.sync();
    composerExpand?.refresh();
    mobileKeyboardGuard?.refresh();
    generationKeepAlive?.syncEnabled?.();
    chatVision?.refresh();
    floorActions?.refresh({ lightweight });
    floatCapsule?.refresh({ lightweight });
    gamesFloat?.refresh();
    musicFloat?.refresh();
    atmosphere?.refresh();
    readerDock?.refresh();
    apiDock?.refresh();
    presetDock?.refresh();
    charWorldDock?.refresh();
    charLibraryModal?.refresh();
    chatArchiveModal?.refresh();
    contextFloorLimit?.refresh();
    settingsDialog?.installFallbackEntries();
    settingsDialog?.renderIfOpen();
    syncRootHtmlMirrorClasses(globalThis.document);
  }

  function scheduleRefreshAll(opts = {}) {
    if (!enabled) return;
    const next = {
      shouldHydrate: Boolean(opts.shouldHydrate),
      skipExtensionReorder: Boolean(opts.skipExtensionReorder),
      lightweight: Boolean(opts.lightweight),
    };
    if (!pendingRefreshOpts) {
      pendingRefreshOpts = next;
    } else {
      pendingRefreshOpts = {
        shouldHydrate: pendingRefreshOpts.shouldHydrate || next.shouldHydrate,
        skipExtensionReorder: pendingRefreshOpts.skipExtensionReorder && next.skipExtensionReorder,
        lightweight: pendingRefreshOpts.lightweight && next.lightweight,
      };
    }
    if (refreshAllRaf) return;
    const req = globalThis.requestAnimationFrame || (fn => setTimeout(fn, 16));
    refreshAllRaf = req(() => {
      refreshAllRaf = 0;
      const merged = pendingRefreshOpts || {};
      pendingRefreshOpts = null;
      refreshAll(merged);
    });
  }

  function registerSelfInControlRegistry() {
    const registry = ensureControlRegistry(globalThis);
    controlHandle = {
      id: 'st-mate',
      label: 'SillyTavern 伴侣',
      version: STM_VERSION,
      schemaVersion: STM_SCHEMA_VERSION,
      namespace: 'st_mate',
      inspect() {
        const s = store.get();
        return {
          installed: true,
          enabled: Boolean(s.shellEnabled),
          health: 'ok',
          topbarMode: s.topbarMode,
          modules: { ...s.modules },
        };
      },
      inspectAuxChannel() {
        const ch = resolveAssistantRuntimeChannel({ store, getContext });
        return {
          available: true,
          channelType: ch.channelType,
          mode: ch.mode,
          model: ch.model || '',
          badgeLabel: ch.badgeLabel,
          detailLabel: ch.detailLabel,
        };
      },
      async requestAuxCompletion({
        messages = [],
        temperature = 0.25,
        maxTokens = 8192,
        signal = null,
        timeoutMs = 180000,
        stream = true,
        onProgress = null,
      } = {}) {
        const preview = resolveAssistantRuntimeChannel({ store, getContext });
        const secretsMap = preview.station?.secretId ? {} : await readSecretsMap({ getContext });
        return requestAssistantCompletion({
          messages,
          store,
          getContext,
          secretsMap,
          signal,
          timeoutMs,
          maxTokens,
          temperature,
          stream,
          onProgress,
        });
      },
      open(tabId) {
        if (tabId === 'reader-dock') {
          apiDock?.close();
          presetDock?.close();
          charWorldDock?.close();
          readerDock?.open();
        } else if (tabId === 'api-dock') {
          readerDock?.close();
          presetDock?.close();
          charWorldDock?.close();
          apiDock?.open();
        } else if (tabId === 'preset-dock') {
          readerDock?.close();
          apiDock?.close();
          charWorldDock?.close();
          presetDock?.open();
        } else if (tabId === 'preset-assistant' || tabId === 'assistant') {
          readerDock?.close();
          apiDock?.close();
          charWorldDock?.close();
          presetDock?.openAssistant();
        } else if (tabId === 'char-world-dock' || tabId === 'char') {
          readerDock?.close();
          apiDock?.close();
          presetDock?.close();
          charWorldDock?.open('char');
        } else if (tabId === 'world-dock' || tabId === 'world') {
          readerDock?.close();
          apiDock?.close();
          presetDock?.close();
          charWorldDock?.open('world');
        } else {
          readerDock?.close();
          apiDock?.close();
          presetDock?.close();
          charWorldDock?.close();
          settingsDialog?.open(tabId);
        }
      },
      openWorldBook(bookName = '') {
        readerDock?.close();
        apiDock?.close();
        presetDock?.close();
        charWorldDock?.open('world', { bookName: String(bookName || '').trim() });
      },
      async setEnabled(val) {
        await toggleShell(Boolean(val));
        return Boolean(val);
      },
      async setModuleEnabled(moduleKey, val) {
        if (!['bookshelf', 'persona', 'echoes', 'memory', 'ghostpen'].includes(moduleKey)) {
          return false;
        }
        const next = Boolean(val);
        store.update({ modules: { [moduleKey]: next } });
        await moduleBridge.syncModuleEnabled(moduleKey, next);
        settingsDialog?.renderIfOpen();
        homeCloak?.schedule();
        topbar?.refresh();
        return next;
      },
    };
    registry.modules.set('st-mate', controlHandle);
    globalThis.dispatchEvent?.(new CustomEvent('yantai:control:updated'));
  }

  function unregisterSelfFromControlRegistry() {
    const registry = globalThis[CONTROL_REGISTRY_KEY];
    if (registry?.modules instanceof Map && registry.modules.get('st-mate') === controlHandle) {
      registry.modules.delete('st-mate');
      globalThis.dispatchEvent?.(new CustomEvent('yantai:control:updated'));
    }
    controlHandle = null;
  }

  function registerSlashCommand(ctx) {
    try {
      const parser = ctx?.SlashCommandParser;
      const SlashCommand = ctx?.SlashCommand;
      if (!parser?.addCommandObject || !SlashCommand?.fromProps) return;
      if (parser.commands && parser.commands['stmate']) return;

      parser.addCommandObject(
        SlashCommand.fromProps({
          name: 'stmate',
          helpString:
            '打开 ST伴侣设置中心（传入 guide 查看快速上手导览，import 呼出万能自动分流导入，char 打开角色档案，world 打开世界书，assistant 打开预设伴侣助手，preset 打开预设馆，api 打开API工作台，reader 打开页面排版面板，topbar 切换伴侣/原版顶栏，diag 复制环境排障体检单，toggle 切换原生酒馆/伴侣界面）',
          callback: (_args, value) => {
            const cmd = String(value || '').trim().toLowerCase();
            if (cmd === 'toggle') {
              void toggleShell(!store.get().shellEnabled);
            } else if (cmd === 'guide' || cmd === 'help') {
              readerDock?.close();
              apiDock?.close();
              presetDock?.close();
              charWorldDock?.close();
              settingsDialog?.close();
              welcomeGuide?.open();
            } else if (cmd === 'import') {
              smartImporter?.openPicker();
            } else if (cmd === 'topbar' || cmd === 'bar') {
              const nextMode = store.get().topbarMode === 'native' ? 'rp' : 'native';
              store.update({ topbarMode: nextMode });
              toastMessage(
                nextMode === 'native' ? '已切换为酒馆原版顶栏模式' : '已切换为 ST伴侣极简顶栏模式',
                'info',
              );
            } else if (cmd === 'diag' || cmd === 'doctor') {
              void suiteCoordinator?.copyDiagnosticReport?.();
            } else if (cmd === 'archive' || cmd === 'saves' || cmd === 'chats') {
              readerDock?.close();
              apiDock?.close();
              presetDock?.close();
              charWorldDock?.close();
              charLibraryModal?.close();
              chatArchiveModal?.open();
            } else if (cmd === 'music' || cmd === 'bgm') {
              if (!store.get().modules?.musicPlayer) {
                store.update({ modules: { musicPlayer: true } });
              }
              musicFloat?.toggle();
            } else if (cmd === 'char' || cmd === 'character') {
              readerDock?.close();
              apiDock?.close();
              presetDock?.close();
              charWorldDock?.open('char');
            } else if (cmd === 'world' || cmd === 'wi' || cmd === 'lorebook') {
              readerDock?.close();
              apiDock?.close();
              presetDock?.close();
              charWorldDock?.open('world');
            } else if (cmd === 'assistant' || cmd === 'ai' || cmd === 'preset-assistant') {
              readerDock?.close();
              apiDock?.close();
              charWorldDock?.close();
              presetDock?.openAssistant();
            } else if (cmd === 'preset' || cmd === 'presets') {
              readerDock?.close();
              apiDock?.close();
              charWorldDock?.close();
              presetDock?.toggle();
            } else if (cmd === 'api') {
              readerDock?.close();
              presetDock?.close();
              charWorldDock?.close();
              apiDock?.toggle();
            } else if (cmd === 'reader' || cmd === 'aa') {
              apiDock?.close();
              presetDock?.close();
              charWorldDock?.close();
              readerDock?.toggle();
            } else if (cmd === 'limit' || cmd === 'floors') {
              readerDock?.close();
              apiDock?.close();
              presetDock?.close();
              charWorldDock?.close();
              contextFloorLimit?.open();
            } else if (cmd === 'scripts' || cmd === 'script') {
              settingsDialog?.open('scripts');
            } else if (cmd === 'theme' || cmd === 'themes') {
              apiDock?.close();
              presetDock?.close();
              charWorldDock?.close();
              readerDock?.open('themes');
            } else {
              readerDock?.close();
              apiDock?.close();
              presetDock?.close();
              charWorldDock?.close();
              settingsDialog?.open();
            }
            return '';
          },
        }),
      );
    } catch (err) {
      console.warn('[ST伴侣] Slash Command 注册跳过:', err);
    }
  }

  function bindHostEvents() {
    const ctx = getContext();
    const eventSource = ctx?.eventSource;
    const types = ctx?.eventTypes || ctx?.event_types;
    if (!eventSource || !types) return false;

    const subscribe = (evtName, handler) => {
      if (!evtName || typeof eventSource.on !== 'function') return;
      eventSource.on(evtName, handler);
      eventCleanups.push(() => {
        if (typeof eventSource.removeListener === 'function') {
          eventSource.removeListener(evtName, handler);
        } else if (typeof eventSource.off === 'function') {
          eventSource.off(evtName, handler);
        }
      });
    };

    subscribe(types.APP_READY, () => {
      syncActiveCompanionThemeOnBoot({ getContext, doc: globalThis.document });
      void primeHostOpenAiModule();
      void primeHostWorldInfoModule();
      void moduleBridge.applyAllFromStore();
      refreshAll({ shouldHydrate: true });
      scheduleActiveChatPresetSync(40);
      worldBookRetryUsed = false;
      scheduleActiveChatWorldBookSync(50);
      scheduleActiveChatAppearanceSync(50);
      scheduleSuiteAutoProvision(1200);
      welcomeGuide?.maybeOpenOnFirstBoot(900);
    });

    subscribe(types.CHAT_CHANGED, () => {
      const ctxNow = getContext();
      const presetSyncDecision = evaluateChatChangedPresetSync({
        prevEntityKey: lastSyncedPresetEntityKey,
        nextEntityKey: getEntityBindingKey(ctxNow),
        prevChatKey: lastSyncedPresetChatKey,
        nextChatKey: getChatBindingKey(ctxNow),
      });
      if (!presetSyncDecision.nextEntityKey) {
        lastSyncedPresetEntityKey = '';
        lastSyncedPresetChatKey = '';
      }
      apiDock?.flushPendingSave?.();
      void presetDock?.flushPendingSave?.();
      presetDock?.markTokensStale?.();
      if (!presetSyncDecision.sameEntity) {
        presetDock?.close();
        apiDock?.close();
        readerDock?.close();
        charLibraryModal?.close();
        chatArchiveModal?.close();
        tapImmersive?.exit();
      }
      closeNativeOptionsMenu(globalThis.document, { includeWand: true });
      cancelPendingAutoReplyTop();
      normalReplyGenPending = false;
      generationKeepAlive?.setGenerating?.(false);
      readingTools?.handleChatChanged?.();
      contextFloorLimit?.handleChatChanged?.();
      floorActions?.closeMenu();
      void charWorldDock?.handleChatChanged?.();
      composerExpand?.handleChatChanged?.();
      mobileKeyboardGuard?.handleChatChanged?.();
      chatVision?.handleChatChanged?.();
      perfEngine?.handleChatChanged?.();
      musicEngine?.handleEntityChanged?.();
      regexOrganizer?.schedule?.();
      refreshAll();
      if (presetSyncDecision.shouldSync) {
        scheduleActiveChatPresetSync(30);
      }
      worldBookRetryUsed = false;
      scheduleActiveChatWorldBookSync(35);
      appearanceRetryUsed = false;
      scheduleActiveChatAppearanceSync(45);
    });

    subscribe(types.CHAT_COMPLETION_PROMPT_READY || 'chat_completion_prompt_ready', () => {
      presetDock?.handlePromptTokensReady?.();
    });

    const syncReasoningBindingForHostPreset = (explicitPresetName = '') => {
      const settingsNow = store.get();
      if (!settingsNow?.shellEnabled || !settingsNow?.modules?.presets) return;
      const targetName =
        String(explicitPresetName || '').trim() ||
        getHostPresetState({ getContext, doc: globalThis.document }).activePreset;
      if (!targetName) return;
      applyReasoningBindingForPreset(targetName, {
        store,
        getContext,
        doc: globalThis.document,
      });
    };

    subscribe(types.OAI_PRESET_CHANGED_AFTER || 'oai_preset_changed_after', () => {
      cancelPendingBaibaiGroupGuard();
      clearPresetPromptGroupGuard();
      syncReasoningBindingForHostPreset();
      presetDock?.markTokensStale?.();
      // 切预设时宿主正集中重建原生条目与预设正则/酒馆助手脚本：统一合并到轻量 rAF 补刷，
      // 绝不同步重排全部扩展/正则 DOM 或全页扫描悬浮挂件，避免手机端切预设叠加反复卡顿
      scheduleRefreshAll({ skipExtensionReorder: true, lightweight: true });
    });

    subscribe(types.GENERATION_STARTED || 'generation_started', (type, _opts, dryRun) => {
      if (dryRun || type === 'quiet') return;
      cancelPendingAutoReplyTop();
      normalReplyGenPending = type !== 'impersonate';
      composerExpand?.setGenerating?.(true);
      mobileKeyboardGuard?.handleGenerationStarted?.();
      generationKeepAlive?.setGenerating?.(true);
      chatVision?.setGenerating?.(true);
      gamesFloat?.setGenerating?.(true);
      scheduleBaibaiGroupGuardCheck(120, { allowPersist: false });
    });

    subscribe(types.GENERATION_STOPPED || 'generation_stopped', () => {
      cancelPendingAutoReplyTop();
      normalReplyGenPending = false;
      generationKeepAlive?.setGenerating?.(false);
      chatVision?.setGenerating?.(false);
      gamesFloat?.setGenerating?.(false);
    });

    // TauriTavern 思维链流式结束兜底护盾：在 TT 调用 updateDom({ final: true }) -> applyStreamFadeIn(morphdom)
    // 之前，若检测到按块 Showdown 产生的重复标题 id（如多个中文后缀 Phase/Step 撞 id="phase"），先行清理临时 id 防顶部堆叠重复空标题
    subscribe(types.STREAM_REASONING_DONE || 'stream_reasoning_done', (_reasoning, _duration, messageId) => {
      if (!enabled || !store.get()?.shellEnabled) return;
      if (!detectPlatform(globalThis).isTauri) return;
      const liveCtx = getContext?.();
      const doc = globalThis.document;
      const fadeInActive = Boolean(
        liveCtx?.powerUserSettings?.stream_fade_in === true ||
          doc?.getElementById?.('stream_fade_in')?.checked,
      );
      if (!fadeInActive) return;
      sanitizeStreamingReasoningHeadingIds(doc, messageId);
    });

    subscribe(types.GENERATION_ENDED, () => {
      const wasNormalReply = normalReplyGenPending;
      normalReplyGenPending = false;
      generationKeepAlive?.setGenerating?.(false);
      chatVision?.setGenerating?.(false);
      gamesFloat?.setGenerating?.(false);
      perfEngine?.handleGenerationEnded?.();
      atmosphere?.notifyMessageRendered?.();
      reconcilePresetGroupsAfterHostEvent({ allowPersist: true });
      scheduleBaibaiGroupGuardCheck(1150, { allowPersist: true, slot: 'debounced' });
      if (wasNormalReply) {
        scheduleAutoScrollReplyTopIfEnabled();
      }
    });

    const onUserInterruptAutoReplyTop = event => {
      if (!autoReplyTopTimer) return;
      const chatEl = globalThis.document?.getElementById?.('chat');
      const t = event?.target;
      if (chatEl && (t === chatEl || chatEl.contains?.(t))) {
        cancelPendingAutoReplyTop();
      }
    };
    globalThis.document?.addEventListener?.('touchstart', onUserInterruptAutoReplyTop, { passive: true });
    globalThis.document?.addEventListener?.('wheel', onUserInterruptAutoReplyTop, { passive: true });
    eventCleanups.push(() => {
      globalThis.document?.removeEventListener?.('touchstart', onUserInterruptAutoReplyTop);
      globalThis.document?.removeEventListener?.('wheel', onUserInterruptAutoReplyTop);
    });

    subscribe(types.MESSAGE_SENT || 'message_sent', () => {
      void contextFloorLimit?.enforceIfActive?.({ silent: true });
    });

    subscribe(types.MESSAGE_RECEIVED || 'message_received', () => {
      void contextFloorLimit?.enforceIfActive?.({ silent: true });
      reconcilePresetGroupsAfterHostEvent({ allowPersist: true });
      scheduleBaibaiGroupGuardCheck(1150, { allowPersist: true, slot: 'debounced' });
    });

    let lastHostSettingsSig = '';
    const readHostSettingsSig = () => {
      const c = getContext?.();
      const pu = c?.powerUserSettings || {};
      const stMateRaw = c?.extensionSettings?.st_mate;
      let stMateDigest = '';
      if (stMateRaw && typeof stMateRaw === 'object') {
        try {
          stMateDigest = JSON.stringify([
            stMateRaw.shellEnabled,
            stMateRaw.topbarMode,
            stMateRaw.uiTheme,
            stMateRaw.modules,
            stMateRaw.vibe,
            stMateRaw.autoScrollReplyTop,
            stMateRaw.confirmReroll,
            stMateRaw.floatCapsuleEnabled,
            stMateRaw.floorActionsBottom,
            stMateRaw.hideHomeComposer,
            stMateRaw.mobileKeyboardGuard,
            stMateRaw.appearanceStudio?.colorSchemeLock,
            stMateRaw.appearanceStudio?.dayNightAuto?.mode,
          ]);
        } catch {
          stMateDigest = '';
        }
      }
      const doc = globalThis.document;
      const presetSel =
        doc?.getElementById?.('settings_preset_openai')?.value ||
        ctx?.chatCompletionSettings?.preset_settings_openai ||
        '';
      const themeSel = doc?.getElementById?.('themes')?.value || pu.theme || '';
      return `${themeSel}|${pu.blur_strength ?? ''}|${pu.font_scale ?? ''}|${pu.movingUI ? 1 : 0}|${pu.fast_ui_mode ? 1 : 0}|${presetSel}|${stMateDigest}`;
    };

    subscribe(types.SETTINGS_UPDATED, () => {
      const nextSig = readHostSettingsSig();
      if (lastHostSettingsSig && nextSig === lastHostSettingsSig) {
        // 过滤 chat-companion-stats / 潮汐月报 / 活跃时长统计 等高频后台计时扩展的空转 SETTINGS_UPDATED，
        // 避免每数秒全量触发 27 个子模块 refreshAll 拖垮手机端交互流畅度
        return;
      }
      lastHostSettingsSig = nextSig;
      reconcilePresetGroupsAfterHostEvent({ allowPersist: false });
      scheduleBaibaiGroupGuardCheck(320, { allowPersist: false });
      scheduleRefreshAll({ shouldHydrate: true, skipExtensionReorder: true, lightweight: true });
    });

    let lastNativeSyncedTheme = String(
      getHostThemeState({ getContext, doc: globalThis.document }).activeTheme || '',
    ).trim();
    let nativeThemeSyncSeq = 0;

    function runNativeThemeCompanionSync(
      selectedTheme,
      { fromThemeSelect = false, recordAsManualGlobal = false } = {},
    ) {
      if (!enabled) return;
      const doc = globalThis.document;
      const sel = doc?.getElementById?.('themes') || null;
      const hostState = getHostThemeState({ getContext, doc });
      const resolvedTheme = String(
        selectedTheme || hostState.selectTheme || hostState.activeTheme || '',
      ).trim();
      if (!resolvedTheme) return;

      // 若是纯 THEME_UPDATED 兜底且主题名较上次已同步的相同，则避免重复弹窗或空转
      if (!fromThemeSelect && resolvedTheme === lastNativeSyncedTheme) {
        return;
      }
      lastNativeSyncedTheme = resolvedTheme;

      const syncRes = syncThemeCompanionsForActiveTheme({
        getContext,
        store,
        doc,
        activeThemeOverride: resolvedTheme,
      });
      if (recordAsManualGlobal && sel) {
        recordManualGlobalThemeSwitch({
          getContext,
          store,
          themeName: resolvedTheme,
          baselineTracker: appearanceBaselineTracker,
          doc,
        });
      }
      handleAppearanceChanged();
      const note = formatCompanionSyncToastNote(syncRes);
      if (note) {
        toastMessage(`主题已切至「${resolvedTheme}」，自动${note}`, 'info');
      }
    }

    function scheduleNativeThemeCompanionSync(
      selectedTheme = '',
      { fromThemeSelect = false, recordAsManualGlobal = false } = {},
    ) {
      if (!enabled) return;
      if (nativeThemeChangeTimer) {
        globalThis.clearTimeout(nativeThemeChangeTimer);
        nativeThemeChangeTimer = 0;
      }
      const seq = ++nativeThemeSyncSeq;
      const targetTheme = String(selectedTheme || '').trim();
      const startedAt = Date.now();

      const attempt = () => {
        if (!enabled || seq !== nativeThemeSyncSeq) return;
        const doc = globalThis.document;
        const sel = doc?.getElementById?.('themes') || null;
        const elapsed = Date.now() - startedAt;
        const hostState = getHostThemeState({ getContext, doc });
        const lazyBusy = Boolean(sel?.disabled);
        const hostSettled = Boolean(targetTheme && hostState.activeTheme === targetTheme);

        // 若第三方美化懒加载正在异步拉取 JSON（#themes 禁用，或 power_user.theme 尚未追上新选值），
        // 耐心等待其落定后再同步配套脚本/正则，避免 70ms 提前读回旧主题名导致原版切换不联动。
        if (lazyBusy && elapsed < 3200) {
          nativeThemeChangeTimer = globalThis.setTimeout(attempt, 80);
          return;
        }
        if (fromThemeSelect && targetTheme && !hostSettled && elapsed < 480) {
          nativeThemeChangeTimer = globalThis.setTimeout(attempt, 80);
          return;
        }
        nativeThemeChangeTimer = 0;
        const finalTheme =
          hostSettled
            ? hostState.activeTheme
            : targetTheme || hostState.selectTheme || hostState.activeTheme;
        runNativeThemeCompanionSync(finalTheme, { fromThemeSelect, recordAsManualGlobal });
      };

      nativeThemeChangeTimer = globalThis.setTimeout(attempt, 70);
    }

    subscribe(types.THEME_UPDATED || 'theme_updated', () => {
      if (!enabled) return;
      atmosphere?.refresh();
      syncUiThemeAndSurface();
      const hostState = getHostThemeState({ getContext, doc: globalThis.document });
      if (hostState.activeTheme && hostState.activeTheme !== lastNativeSyncedTheme) {
        scheduleNativeThemeCompanionSync(hostState.activeTheme, { fromThemeSelect: false });
      }
    });

    subscribe(types.CHARACTER_EDITED, () => {
      atmosphere?.invalidateCurrentEntityBackdrop();
      reconcilePresetGroupsAfterHostEvent({ allowPersist: true });
      scheduleBaibaiGroupGuardCheck(1150, { allowPersist: true, slot: 'debounced' });
      scheduleRefreshAll({ skipExtensionReorder: true, lightweight: true });
    });

    subscribe(types.WORLDINFO_UPDATED, (bookName, bookData) => {
      charWorldDock?.handleWorldInfoUpdated?.(bookName, bookData);
      scheduleRefreshAll({ skipExtensionReorder: true, lightweight: true });
    });

    subscribe(types.MESSAGE_SWIPED, mesId => {
      charWorldDock?.handleExternalSwipeSync?.();
      atmosphere?.notifyMessageRendered?.(mesId);
    });

    subscribe(types.CHARACTER_MESSAGE_RENDERED || 'character_message_rendered', mesId => {
      atmosphere?.notifyMessageRendered?.(mesId);
    });

    subscribe(types.USER_MESSAGE_RENDERED || 'user_message_rendered', mesId => {
      atmosphere?.notifyMessageRendered?.(mesId);
    });

    subscribe(types.MESSAGE_EDITED || 'message_edited', mesId => {
      atmosphere?.notifyMessageRendered?.(mesId);
    });

    subscribe(types.CHARACTERS_IMPORTED, () => {
      void refreshHostWorldInfoList({ getContext, doc: globalThis.document }).then(() => {
        refreshAll();
      });
    });

    if (types.CHARACTER_PAGE_LOADED) {
      subscribe(types.CHARACTER_PAGE_LOADED, () => {
        scheduleRefreshAll({ skipExtensionReorder: true, lightweight: true });
      });
    }

    subscribe(types.PRESET_CHANGED, payload => {
      cancelPendingBaibaiGroupGuard();
      clearPresetPromptGroupGuard();
      if (!payload?.apiId || payload.apiId === 'openai') {
        syncReasoningBindingForHostPreset(payload?.name || '');
      }
      presetDock?.markTokensStale?.();
      scheduleRefreshAll({ skipExtensionReorder: true, lightweight: true });
    });

    for (const evt of [
      types.MAIN_API_CHANGED,
      types.ONLINE_STATUS_CHANGED || 'online_status_changed',
      types.CHARACTER_DELETED,
      types.GROUP_UPDATED,
      types.WORLDINFO_SETTINGS_UPDATED,
    ]) {
      subscribe(evt, () => {
        if (evt === types.WORLDINFO_SETTINGS_UPDATED) {
          reconcilePresetGroupsAfterHostEvent({ allowPersist: true });
          scheduleBaibaiGroupGuardCheck(1150, { allowPersist: true });
        }
        scheduleRefreshAll({ skipExtensionReorder: true, lightweight: true });
      });
    }

    const onControlUpdated = evt => {
      const syncResult = moduleBridge.handleControlUpdatedEvent(evt);
      settingsDialog?.renderIfOpen();
      homeCloak?.schedule();
      if (syncResult?.adopted?.length) {
        topbar?.refresh();
      }
    };
    const onDocThemeSelectChange = evt => {
      if (!enabled) return;
      const target = evt?.target;
      if (!target || target.id !== 'themes') return;
      const selectedTheme = String(target.value || '').trim();
      scheduleNativeThemeCompanionSync(selectedTheme, {
        fromThemeSelect: true,
        recordAsManualGlobal: evt?.isTrusted !== false,
      });
    };
    // 挂在 window 捕获阶段（先于 document 捕获），确保第三方美化懒加载插件在 document 捕获中
    // 调用 stopImmediatePropagation() 拦截 #themes 时，伴侣依然能 100% 感知原版切换并联动脚本/正则。
    const themeEventTarget =
      typeof globalThis.addEventListener === 'function' ? globalThis : globalThis.document;
    themeEventTarget?.addEventListener?.('change', onDocThemeSelectChange, true);
    eventCleanups.push(() =>
      themeEventTarget?.removeEventListener?.('change', onDocThemeSelectChange, true),
    );

    globalThis.addEventListener?.('yantai:control:updated', onControlUpdated);
    eventCleanups.push(() => globalThis.removeEventListener?.('yantai:control:updated', onControlUpdated));

    registerSlashCommand(ctx);
    return true;
  }

  function initSubsystems() {
    suiteCoordinator = createSuiteCoordinator({
      root: globalThis,
      getContext,
      store,
      moduleBridge,
      stmVersion: STM_VERSION,
      getRecentErrors: () => runtimeErrorRecorder?.getEntries?.() || [],
      notify: toastMessage,
      onStateChange: () => {
        if (!enabled) return;
        settingsDialog?.renderIfOpen();
        homeCloak?.schedule();
      },
    });

    perfEngine = createPerfEngine({
      store,
      getContext,
      root: globalThis,
    });

    homeCloak = createHomeCloak({
      getContext,
      store,
      onOpenSettings: () => settingsDialog?.open(),
      onToggleShell: toggleShell,
      onHomeStateChange: () => {
        tapImmersive?.refresh();
        topbar?.refresh();
      },
    });

    regexOrganizer = createRegexOrganizer({
      root: globalThis,
      getContext,
      store,
      notify: toastMessage,
    });

    toastSwipeDismiss = installToastSwipeDismiss({
      doc: globalThis.document,
      win: globalThis.window,
      isEnabled: () => Boolean(enabled && !isSafeModeRequested(globalThis) && store.get().shellEnabled),
    });

    smartImporter = createSmartImporterController({
      getContext,
      store,
      onAfterImport: () => refreshAll(),
    });

    tapImmersive = createTapImmersive({
      getContext,
      store,
      isHomeCloaked: () => homeCloak.isHomeCloaked(),
      shouldSuppressTap: () =>
        Boolean(charLibraryModal?.isOpen?.()) ||
        Boolean(themeStudioModal?.isOpen?.()) ||
        Boolean(charWorldDock?.isOpen()) ||
        Boolean(presetDock?.isOpen()) ||
        Boolean(apiDock?.isOpen()) ||
        Boolean(readerDock?.isOpen()) ||
        Boolean(readingTools?.isCatalogOpen?.()) ||
        Boolean(floatCapsule?.isOpen()) ||
        getOpenNativeDrawerIds().length > 0 ||
        Date.now() - lastDockDismissedAt < 320,
    });

    rerollConfirmGuard = createRerollConfirmGuard({
      getContext,
      store,
      isBlockedByOverlay: () =>
        Boolean(charLibraryModal?.isOpen?.()) ||
        Boolean(themeStudioModal?.isOpen?.()) ||
        Boolean(charWorldDock?.isOpen()) ||
        Boolean(presetDock?.isOpen()) ||
        Boolean(apiDock?.isOpen()) ||
        Boolean(readerDock?.isOpen()) ||
        Boolean(readingTools?.isCatalogOpen?.()) ||
        Boolean(floatCapsule?.isOpen()) ||
        getOpenNativeDrawerIds().length > 0,
    });

    readingTools = createReadingTools({
      root: globalThis,
      getContext,
      perfEngine,
      onBeforeOpenCatalog: () => {
        syncUiThemeAndSurface();
        readerDock?.close();
        apiDock?.close();
        presetDock?.close();
        charWorldDock?.close();
        charLibraryModal?.close();
        floatCapsule?.close();
      },
      onOpenStateChange: opened => {
        if (!opened) {
          lastDockDismissedAt = Date.now();
        }
        ttOverlayBackGuard?.sync();
      },
      onAutoScrollStateChange: () => {
        readerDock?.refresh();
      },
    });

    contextFloorLimit = createContextFloorLimitController({
      root: globalThis,
      getContext,
      store,
      notify: toastMessage,
      onOpenStateChange: opened => {
        if (opened) {
          syncUiThemeAndSurface();
        } else {
          lastDockDismissedAt = Date.now();
        }
        ttOverlayBackGuard?.sync();
      },
    });

    atmosphere = createAtmosphere({
      getContext,
      store,
      isHomeCloaked: () => homeCloak.isHomeCloaked(),
      onOpenCatalog: () => readingTools?.openCatalog(),
      onOpenContextLimit: () => contextFloorLimit?.open(),
    });

    function closeConflictingDocks(openingDockId) {
      const dockEntries = [
        { id: 'reader', ctrl: readerDock },
        { id: 'api', ctrl: apiDock },
        { id: 'preset', ctrl: presetDock },
        { id: 'charWorld', ctrl: charWorldDock },
      ];
      const openingEntry = dockEntries.find(e => e.id === openingDockId);
      const openingLayout = openingEntry?.ctrl?.getDesktopLayout?.() || {
        mode: 'center',
        vw: Number(globalThis.window?.innerWidth || 0),
      };
      for (const entry of dockEntries) {
        if (entry.id === openingDockId || !entry.ctrl?.isOpen?.()) continue;
        const otherLayout = entry.ctrl.getDesktopLayout?.() || { mode: 'center', pinned: false };
        const keep = shouldKeepOtherDockOpen({
          openingDockId,
          openingMode: openingLayout.mode,
          otherDockId: entry.id,
          otherMode: otherLayout.mode,
          otherPinned: otherLayout.pinned,
          viewportWidth: openingLayout.vw,
        });
        if (!keep) {
          entry.ctrl.close();
        }
      }
    }

    function syncCompanionDockOpenBodyClass() {
      const anyOpen = Boolean(
        readerDock?.isOpen?.() ||
          apiDock?.isOpen?.() ||
          presetDock?.isOpen?.() ||
          charWorldDock?.isOpen?.(),
      );
      const doc = globalThis.document;
      if (doc?.body?.classList && doc.body.classList.contains('stm-dock-open') !== anyOpen) {
        doc.body.classList?.toggle?.('stm-dock-open', anyOpen);
      }
      setClassIfChanged(doc?.documentElement, 'stm-dock-open', anyOpen);
    }

    function closeUnpinnedDocks() {
      for (const ctrl of [readerDock, apiDock, presetDock, charWorldDock]) {
        if (!ctrl?.isOpen?.()) continue;
        const layout = ctrl.getDesktopLayout?.();
        if (layout?.active && layout.mode !== 'center' && layout.pinned) continue;
        ctrl.close();
      }
    }

    readerDock = createReaderDock({
      getContext,
      store,
      baselineTracker: appearanceBaselineTracker,
      onPreviewAtmosphere: () => atmosphere?.refresh(),
      onApplyCustomFont: (url, slot = 'body') => atmosphere?.applyCustomFontNow?.(slot),
      onAppearanceChanged: handleAppearanceChanged,
      onDayNightConfigChanged: ({ force = false } = {}) => {
        syncDayNightWatchers();
        if (force) {
          lastDayNightPeriod = '';
          runDayNightSync({ force: true, silentToast: true });
        }
      },
      onOpenThemeStudio: options => themeStudioModal?.open(options),
      onToggleAutoScroll: () => readingTools?.toggleAutoScroll(),
      isAutoScrollActive: () => Boolean(readingTools?.isAutoScrollActive?.()),
      onDesktopLayoutChange: () => {
        closeConflictingDocks('reader');
      },
      onOpenStateChange: opened => {
        if (opened) {
          topbar?.syncNativeBarOffset?.();
          syncUiThemeAndSurface();
          closeConflictingDocks('reader');
          charLibraryModal?.close();
          readingTools?.closeCatalog();
          floatCapsule?.close();
        } else {
          lastDockDismissedAt = Date.now();
        }
        syncCompanionDockOpenBodyClass();
        ttOverlayBackGuard?.sync();
        topbar?.refresh();
      },
    });

    apiDock = createApiDock({
      getContext,
      store,
      onDesktopLayoutChange: () => {
        closeConflictingDocks('api');
      },
      onBeforeOpen: () => {
        tapImmersive?.exit();
        topbar?.syncNativeBarOffset?.();
        syncUiThemeAndSurface();
        closeConflictingDocks('api');
        charLibraryModal?.close();
        readingTools?.closeCatalog();
        floatCapsule?.close();
      },
      onOpenStateChange: opened => {
        if (!opened) {
          lastDockDismissedAt = Date.now();
        }
        syncCompanionDockOpenBodyClass();
        ttOverlayBackGuard?.sync();
        topbar?.refresh();
      },
    });

    const openContextLens = (options = {}) => {
      const handle = moduleBridge?.getRegisteredHandle?.('st-context-lens');
      if (handle && typeof handle.open === 'function') {
        handle.open(options);
        return true;
      }
      const wandEntry = globalThis.document?.getElementById?.('scl-wand-entry');
      if (wandEntry && typeof wandEntry.click === 'function') {
        wandEntry.click();
        return true;
      }
      toastMessage('「Token 查看器」尚未加载，请在伴侣设置 → 配套组件中确认已安装并刷新页面', 'info');
      return false;
    };

    presetDock = createPresetDock({
      getContext,
      store,
      onDesktopLayoutChange: () => {
        closeConflictingDocks('preset');
      },
      onBeforeOpen: () => {
        tapImmersive?.exit();
        topbar?.syncNativeBarOffset?.();
        syncUiThemeAndSurface();
        closeConflictingDocks('preset');
        charLibraryModal?.close();
        readingTools?.closeCatalog();
        floatCapsule?.close();
      },
      onOpenStateChange: opened => {
        if (!opened) {
          lastDockDismissedAt = Date.now();
        }
        syncCompanionDockOpenBodyClass();
        ttOverlayBackGuard?.sync();
        topbar?.refresh();
      },
      onPresetChanged: () => {
        topbar?.refresh();
        charWorldDock?.refresh();
      },
      onOpenApiDock: () => {
        readerDock?.close();
        charWorldDock?.close();
        apiDock?.open();
      },
      onOpenContextLens: openContextLens,
    });

    charLibraryModal = createCharLibraryModal({
      getContext,
      store,
      onBeforeOpen: () => {
        syncUiThemeAndSurface();
        readerDock?.close();
        apiDock?.close();
        presetDock?.close();
        charWorldDock?.close();
        readingTools?.closeCatalog();
        floatCapsule?.close();
        closeAllNativeDrawers();
      },
      onOpenStateChange: opened => {
        if (!opened) {
          lastDockDismissedAt = Date.now();
        }
        ttOverlayBackGuard?.sync();
        topbar?.refresh();
      },
      onFlushPendingSaves: async () => {
        apiDock?.flushPendingSave?.();
        await Promise.allSettled([
          presetDock?.flushPendingSave?.(),
          charWorldDock?.flushPendingSave?.(),
        ]);
      },
      onCharacterSwitched: () => {
        atmosphere?.invalidateCurrentEntityBackdrop();
        topbar?.refresh();
      },
      onImportCharacter: () => smartImporter?.openPicker?.(),
    });

    chatArchiveModal = createChatArchiveModal({
      getContext,
      store,
      onOpenStateChange: opened => {
        if (opened) {
          syncUiThemeAndSurface();
        } else {
          lastDockDismissedAt = Date.now();
        }
        ttOverlayBackGuard?.sync();
      },
      onBeforeSwitchChat: async () => {
        apiDock?.flushPendingSave?.();
        await Promise.allSettled([
          presetDock?.flushPendingSave?.(),
          charWorldDock?.flushPendingSave?.(),
        ]);
      },
    });

    themeStudioModal = createThemeStudioModal({
      getContext,
      store,
      baselineTracker: appearanceBaselineTracker,
      onBeforeOpen: () => {
        syncUiThemeAndSurface();
        readerDock?.close();
        apiDock?.close();
        presetDock?.close();
        charWorldDock?.close();
        charLibraryModal?.close();
        chatArchiveModal?.close();
        readingTools?.closeCatalog();
        floatCapsule?.close();
        closeAllNativeDrawers();
      },
      onOpenStateChange: opened => {
        if (opened) {
          syncUiThemeAndSurface();
        } else {
          lastDockDismissedAt = Date.now();
        }
        ttOverlayBackGuard?.sync();
        topbar?.refresh();
      },
      onAppearanceChanged: handleAppearanceChanged,
      onOpenApiDock: () => {
        apiDock?.open();
      },
    });

    musicEngine = createMusicEngine({
      root: globalThis,
      store,
      getContext,
    });

    generationKeepAlive = createGenerationKeepAlive({
      root: globalThis,
      isEnabled: () => {
        const s = store.get();
        return Boolean(s?.shellEnabled && s?.keepAliveDuringGeneration);
      },
      isExternalAudioPlaying: () => Boolean(musicEngine?.getState?.()?.playing),
    });

    musicFloat = createMusicFloat({
      root: globalThis,
      store,
      musicEngine,
      onOpenStateChange: opened => {
        if (opened) {
          syncUiThemeAndSurface();
        } else {
          lastDockDismissedAt = Date.now();
        }
        ttOverlayBackGuard?.sync();
      },
    });

    unsubscribeMusic = musicEngine.subscribe(() => {
      generationKeepAlive?.handleExternalAudioChanged?.();
      floatCapsule?.refresh?.({ lightweight: true });
    });

    charWorldDock = createCharWorldDock({
      getContext,
      store,
      baselineTracker: appearanceBaselineTracker,
      onDesktopLayoutChange: () => {
        closeConflictingDocks('charWorld');
      },
      onBeforeOpen: () => {
        tapImmersive?.exit();
        topbar?.syncNativeBarOffset?.();
        syncUiThemeAndSurface();
        closeConflictingDocks('charWorld');
        charLibraryModal?.close();
        readingTools?.closeCatalog();
        floatCapsule?.close();
      },
      onOpenCharLibrary: () => charLibraryModal?.open(),
      onImportCharacter: () => smartImporter?.openPicker?.(),
      onOpenContextLens: openContextLens,
      onOpenStateChange: opened => {
        if (!opened) {
          lastDockDismissedAt = Date.now();
        }
        syncCompanionDockOpenBodyClass();
        ttOverlayBackGuard?.sync();
        topbar?.refresh();
      },
      onPresetChanged: () => {
        topbar?.refresh();
        presetDock?.refresh();
      },
      onAppearanceChanged: handleAppearanceChanged,
      onCharacterChanged: () => {
        atmosphere?.invalidateCurrentEntityBackdrop();
        topbar?.refresh();
        presetDock?.refresh();
        charLibraryModal?.refresh();
      },
    });

    welcomeGuide = createWelcomeGuide({
      store,
      isSafeMode: () => isSafeModeRequested(globalThis),
      hasBlockingModal: () => Boolean(settingsDialog?.isOpen?.()),
      onOpenStateChange: () => {
        ttOverlayBackGuard?.sync();
      },
    });

    settingsDialog = createSettingsDialog({
      getContext,
      store,
      moduleBridge,
      suiteCoordinator,
      stmVersion: STM_VERSION,
      onToggleShell: toggleShell,
      onForcePruneTurbo: () => perfEngine?.refresh?.({ forcePrune: true }),
      onOpenWelcomeGuide: () => welcomeGuide?.open(),
      onBeforeVersionChange: async () => {
        apiDock?.flushPendingSave?.();
        await Promise.allSettled([
          presetDock?.flushPendingSave?.(),
          charWorldDock?.flushPendingSave?.(),
        ]);
      },
      onPreviewAtmosphere: () => atmosphere?.refresh(),
      onConfigImported: () => {
        syncUiThemeAndSurface();
        syncDayNightWatchers();
        void moduleBridge.applyAllFromStore();
        refreshAll();
        try {
          void getContext?.()?.saveSettings?.();
        } catch {
          // ignore host save errors
        }
      },
      onOpenStateChange: () => {
        ttOverlayBackGuard?.sync();
      },
      onAfterOpenNativeDrawer: () => {
        topbar?.refresh();
        ttOverlayBackGuard?.sync();
      },
      onOpenPersonaStudio: () => {
        readerDock?.close();
        apiDock?.close();
        presetDock?.close();
        charWorldDock?.close();
        topbar?.openPersona?.();
        topbar?.refresh();
        ttOverlayBackGuard?.sync();
      },
      onOpenReaderDock: () => {
        apiDock?.close();
        presetDock?.close();
        charWorldDock?.close();
        charLibraryModal?.close();
        readerDock?.open();
      },
      onOpenCharLibrary: () => {
        charLibraryModal?.open();
      },
      onOpenContextLimit: () => {
        contextFloorLimit?.open();
      },
      onOpenChatArchive: () => {
        chatArchiveModal?.open();
      },
      onOpenThemeStudio: options => {
        themeStudioModal?.open(options);
      },
      onOpenGamesFloat: tabId => {
        gamesFloat?.open?.(tabId);
      },
      onCloseGamesFloat: () => {
        gamesFloat?.close?.();
      },
      onOpenMusicFloat: () => {
        musicFloat?.open?.();
      },
      onPauseMusic: () => {
        musicEngine?.pause?.();
        musicFloat?.close?.();
      },
      onOpenApiDock: () => {
        apiDock?.open();
      },
      onOpenPresetDock: () => {
        presetDock?.open();
      },
      onOpenPresetAssistant: () => {
        presetDock?.openAssistant();
      },
      onOpenCharWorldDock: tab => {
        charWorldDock?.open(tab);
      },
    });

    drawerBridge = createDrawerBridge();

    extensionsTidy = createExtensionsTidy({
      root: globalThis,
      store,
      stmVersion: STM_VERSION,
      onOpenSettings: tabId => {
        readerDock?.close();
        apiDock?.close();
        presetDock?.close();
        charWorldDock?.close();
        settingsDialog?.open(tabId);
      },
      onOpenVersion: () => {
        readerDock?.close();
        apiDock?.close();
        presetDock?.close();
        charWorldDock?.close();
        settingsDialog?.open('version');
      },
      onToggleShell: toggleShell,
    });

    regexOrganizer = createRegexOrganizer({
      root: globalThis,
      getContext,
      store,
      notify: toastMessage,
    });

    chatVision = createChatVision({
      root: globalThis,
      getContext,
      store,
      notify: toastMessage,
    });

    composerExpand = createComposerExpand({
      root: globalThis,
      getContext,
      store,
      onExpandChange: () => {
        chatVision?.refresh?.();
      },
    });

    mobileKeyboardGuard = createMobileKeyboardGuard({
      root: globalThis,
      store,
    });

    floorActions = createFloorActions({
      root: globalThis,
      getContext,
      store,
      onOpenStateChange: () => {
        ttOverlayBackGuard?.sync();
      },
    });

    floatCapsule = createFloatCapsule({
      root: globalThis,
      getContext,
      store,
      isHomeCloaked: () => homeCloak.isHomeCloaked(),
      onToggleMusic: () => {
        musicFloat?.toggle?.();
      },
      isMusicPlaying: () => Boolean(musicEngine?.getState?.()?.playing),
      onOpenStateChange: opened => {
        if (!opened) {
          lastDockDismissedAt = Date.now();
        }
        ttOverlayBackGuard?.sync();
      },
    });

    gamesFloat = createGamesFloat({
      root: globalThis,
      store,
      getContext,
      onOpenGamesSettings: () => {
        settingsDialog?.open?.('games');
      },
      onOpenStateChange: opened => {
        if (opened) {
          syncUiThemeAndSurface();
        } else {
          lastDockDismissedAt = Date.now();
        }
        ttOverlayBackGuard?.sync();
        topbar?.refresh();
      },
    });

    topbar = createTopbar({
      getContext,
      store,
      moduleBridge,
      onOpenSettings: () => {
        readerDock?.close();
        apiDock?.close();
        presetDock?.close();
        charWorldDock?.close();
        charLibraryModal?.close();
        settingsDialog.open();
      },
      onToggleCharWorldDock: () => charWorldDock?.toggle(),
      onOpenCharWorldTab: (tab, opts) => {
        charWorldDock?.open(tab, opts);
      },
      onCloseCharWorldDock: () => charWorldDock?.close(),
      getCharWorldActiveTab: () => charWorldDock?.getActiveTab?.() || 'char',
      isCharWorldDockOpen: () => Boolean(charWorldDock?.isOpen()),
      onTogglePresetDock: () => presetDock?.toggle(),
      isPresetDockOpen: () => Boolean(presetDock?.isOpen()),
      onToggleApiDock: () => apiDock?.toggle(),
      isApiDockOpen: () => Boolean(apiDock?.isOpen()),
      onToggleReaderDock: (initialTab = '') => {
        readerDock?.toggle(initialTab);
      },
      isReaderDockOpen: () => Boolean(readerDock?.isOpen()),
      onToggleGamesFloat: () => gamesFloat?.toggle(),
      isGamesFloatOpen: () => Boolean(gamesFloat?.isOpen()),
      onNativeDrawerOpened: () => {
        closeUnpinnedDocks();
        charLibraryModal?.close();
        readingTools?.closeCatalog();
        floatCapsule?.close();
      },
      onNativeDrawerStateChange: opened => {
        if (!opened) {
          lastDockDismissedAt = Date.now();
        }
        ttOverlayBackGuard?.sync();
      },
      onExitPureReading: () => tapImmersive.exit(),
      isExtraOverlayOpen: () =>
        Boolean(settingsDialog?.isOpen?.()) ||
        Boolean(charLibraryModal?.isOpen?.()) ||
        Boolean(themeStudioModal?.isOpen?.()) ||
        Boolean(chatArchiveModal?.isOpen?.()) ||
        Boolean(welcomeGuide?.isOpen?.()),
      onCollapseHomeTopbar: () => {
        readerDock?.close();
        apiDock?.close();
        presetDock?.close();
        charWorldDock?.close();
      },
      onHomeTopbarPeekChange: () => {
        ttOverlayBackGuard?.sync();
      },
      onNativePresetDrawerOpened: () => {
        void flushDeferredNativePromptRender({ getContext });
      },
    });

    unsubscribeStore = store.subscribe(() => {
      syncDayNightWatchers();
      refreshAll();
    });

    const onDayNightVisibility = () => {
      if (!enabled || globalThis.document?.hidden) return;
      const mode = store.get()?.appearanceStudio?.dayNightAuto?.mode || 'off';
      if (mode !== 'off') {
        runDayNightSync({ force: false, silentToast: true });
      }
    };
    globalThis.document?.addEventListener?.('visibilitychange', onDayNightVisibility);
    eventCleanups.push(() => {
      globalThis.document?.removeEventListener?.('visibilitychange', onDayNightVisibility);
    });

    const platform = detectPlatform(globalThis);
    // 用 O(1) 捕获阶段聚焦监听替代根级 CSS `html:has(... #chat .edit_textarea:focus)`，
    // 彻底杜绝安卓浏览器每次点击搜索框/输入框/按钮时触发整树样式重算；
    // 仅当 perfEngine 实测布局视口已被键盘真实收缩（真 adjustResize）时才锁根溢出，
    // 刚 focusin 瞬间与 SillyDroid 等浮层/平移键盘安卓容器绝不提前锁死 html 溢出导致键盘挡输入框。
    const setEditTextareaFocusLock = active => {
      const doc = globalThis.document;
      const canClamp = Boolean(perfEngine?.canClampKeyboardScroll?.());
      const want = Boolean(active && enabled && store.get().shellEnabled && !platform.isIOS && canClamp);
      setClassIfChanged(doc?.body, 'stm-edit-textarea-focus', want);
      setClassIfChanged(doc?.documentElement, 'stm-edit-textarea-focus', want);
    };
    const onEditTextareaFocusIn = evt => {
      const t = evt?.target;
      if (!t || !t.classList?.contains?.('edit_textarea')) return;
      setEditTextareaFocusLock(true);
    };
    const onEditTextareaFocusOut = evt => {
      const t = evt?.target;
      if (!t || !t.classList?.contains?.('edit_textarea')) return;
      globalThis.setTimeout?.(() => {
        const ae = globalThis.document?.activeElement;
        if (!ae || !ae.classList?.contains?.('edit_textarea')) {
          setEditTextareaFocusLock(false);
        }
      }, 0);
    };
    globalThis.document?.addEventListener?.('focusin', onEditTextareaFocusIn, true);
    globalThis.document?.addEventListener?.('focusout', onEditTextareaFocusOut, true);
    eventCleanups.push(() => {
      globalThis.document?.removeEventListener?.('focusin', onEditTextareaFocusIn, true);
      globalThis.document?.removeEventListener?.('focusout', onEditTextareaFocusOut, true);
      setEditTextareaFocusLock(false);
    });

    // 仅在 isTauri 下挂载安卓 TT 侧滑返回手势守卫（普通浏览器 100% 零监听、零调用 history.pushState）
    if (platform.isTauri) {
      ttOverlayBackGuard = createTauriOverlayBackGuard({
        root: globalThis,
        hasAnyOverlayOpen: () =>
          Boolean(globalThis.document?.getElementById?.('stm-fs-editor-overlay')) ||
          isExportFallbackDialogOpen(globalThis.document) ||
          Boolean(charWorldDock?.isLightboxOpen?.()) ||
          Boolean(charLibraryModal?.isOpen?.()) ||
          Boolean(chatArchiveModal?.isOpen?.()) ||
          Boolean(themeStudioModal?.isOpen?.()) ||
          Boolean(welcomeGuide?.isOpen?.()) ||
          Boolean(settingsDialog?.isOpen?.()) ||
          Boolean(readerDock?.isOpen?.()) ||
          Boolean(readingTools?.isCatalogOpen?.()) ||
          Boolean(contextFloorLimit?.isOpen?.()) ||
          Boolean(apiDock?.isOpen?.()) ||
          Boolean(presetDock?.isOpen?.()) ||
          Boolean(charWorldDock?.isOpen?.()) ||
          Boolean(floorActions?.isMenuOpen?.()) ||
          Boolean(floatCapsule?.isOpen?.()) ||
          Boolean(gamesFloat?.isOpen?.()) ||
          Boolean(musicFloat?.isOpen?.()) ||
          Boolean(store.get().shellEnabled && getOpenNativeDrawerIds().length > 0) ||
          Boolean(topbar?.isHomeTopbarPeekOpen?.()),
        closeTopmostOverlay: () => {
          const fsOverlay = globalThis.document?.getElementById?.('stm-fs-editor-overlay');
          if (fsOverlay) {
            if (typeof fsOverlay.__stmCloseFullscreenEditor === 'function') {
              fsOverlay.__stmCloseFullscreenEditor();
            } else {
              fsOverlay.remove?.();
            }
            return true;
          }
          if (isExportFallbackDialogOpen(globalThis.document)) {
            closeExportFallbackDialog(globalThis.document, globalThis);
            return true;
          }
          if (charWorldDock?.isLightboxOpen?.()) {
            charWorldDock.closeLightbox();
            return true;
          }
          if (musicFloat?.isOpen?.()) {
            musicFloat.close();
            return true;
          }
          if (chatArchiveModal?.isOpen?.()) {
            chatArchiveModal.close();
            return true;
          }
          if (themeStudioModal?.isOpen?.()) {
            themeStudioModal.close();
            return true;
          }
          if (charLibraryModal?.isOpen?.()) {
            return charLibraryModal.closeTopmost();
          }
          if (welcomeGuide?.isOpen?.()) {
            welcomeGuide.close({ persistDismiss: true });
            return true;
          }
          if (settingsDialog?.isOpen?.()) {
            settingsDialog.close();
            return true;
          }
          if (readerDock?.isOpen?.()) {
            readerDock.close();
            return true;
          }
          if (readingTools?.isCatalogOpen?.()) {
            readingTools.closeCatalog();
            return true;
          }
          if (contextFloorLimit?.isOpen?.()) {
            contextFloorLimit.close();
            return true;
          }
          if (apiDock?.isOpen?.()) {
            apiDock.close();
            return true;
          }
          if (presetDock?.isOpen?.()) {
            presetDock.close();
            return true;
          }
          if (charWorldDock?.isOpen?.()) {
            charWorldDock.close();
            return true;
          }
          if (floorActions?.isMenuOpen?.()) {
            floorActions.closeMenu();
            return true;
          }
          if (floatCapsule?.isOpen?.()) {
            floatCapsule.close();
            return true;
          }
          if (gamesFloat?.isOpen?.()) {
            gamesFloat.close();
            return true;
          }
          if (store.get().shellEnabled && getOpenNativeDrawerIds().length > 0) {
            closeAllNativeDrawers();
            topbar?.refresh();
            return true;
          }
          if (topbar?.isHomeTopbarPeekOpen?.()) {
            topbar.collapseHomeTopbar();
            return true;
          }
          return false;
        },
      });

      const onViewportSafeAreaCheck = () => {
        syncTauriSafeAreaGuard(globalThis);
        syncUiThemeAndSurface();
      };
      globalThis.addEventListener?.('resize', onViewportSafeAreaCheck, { passive: true });
      globalThis.visualViewport?.addEventListener?.('resize', onViewportSafeAreaCheck, { passive: true });
      eventCleanups.push(() => {
        globalThis.removeEventListener?.('resize', onViewportSafeAreaCheck);
        globalThis.visualViewport?.removeEventListener?.('resize', onViewportSafeAreaCheck);
      });
    } else if (platform.isAndroid || platform.isMobile) {
      const onMobileViewportSafeAreaCheck = () => {
        syncTauriSafeAreaGuard(globalThis);
      };
      globalThis.addEventListener?.('resize', onMobileViewportSafeAreaCheck, { passive: true });
      globalThis.visualViewport?.addEventListener?.('resize', onMobileViewportSafeAreaCheck, { passive: true });
      eventCleanups.push(() => {
        globalThis.removeEventListener?.('resize', onMobileViewportSafeAreaCheck);
        globalThis.visualViewport?.removeEventListener?.('resize', onMobileViewportSafeAreaCheck);
      });
    }
  }

  function enable() {
    if (enabled) return;
    enabled = true;

    runtimeErrorRecorder = createRuntimeErrorRecorder({ root: globalThis, maxEntries: 5 });
    runtimeErrorRecorder.install();

    ensureFreshStylesheet();
    syncTauriSafeAreaGuard(globalThis);
    syncUiThemeAndSurface();
    initSubsystems();
    registerSelfInControlRegistry();

    for (const delayMs of [450, 1600]) {
      const tid = globalThis.setTimeout(() => {
        if (!enabled) return;
        syncTauriSafeAreaGuard(globalThis);
        syncUiThemeAndSurface();
      }, delayMs);
      lateGuardTimers.push(tid);
    }

    cancelBoot = scheduleIdleBoot(() => {
      const boot = () => {
        if (!enabled) return true;
        ensureFreshStylesheet();
        syncTauriSafeAreaGuard(globalThis);
        syncUiThemeAndSurface();
        const ctx = getContext();
        if (!ctx?.extensionSettings) return false;

        store.hydrate();
        syncActiveCompanionThemeOnBoot({ getContext, doc: globalThis.document });
        if (!safeModeNotified && isSafeModeRequested(globalThis)) {
          safeModeNotified = true;
          if (store.get().shellEnabled) {
            store.update({ shellEnabled: false }, { silent: true });
          }
          void moduleBridge.suspendAllForNative();
          toastMessage('已通过 ?stm_safe=1 安全模式挂起 ST伴侣界面接管，方便排查冲突', 'info');
        }
        const bound = bindHostEvents();
        void moduleBridge.applyAllFromStore();
        refreshAll();
        if (!startupNotified && !safeModeNotified && bound) {
          startupNotified = true;
          const startupText = formatStartupToastText(store.get());
          if (startupText) {
            toastMessage(startupText, 'success', {
              title: '',
              timeOut: 2200,
              positionClass: 'toast-top-center',
            });
          }
        }
        scheduleActiveChatPresetSync(40);
        worldBookRetryUsed = false;
        scheduleActiveChatWorldBookSync(65);
        scheduleActiveChatAppearanceSync(60);
        syncDayNightWatchers();
        const dnBootTid = globalThis.setTimeout(() => {
          if (!enabled) return;
          runDayNightSync({ force: false, silentToast: true });
        }, 120);
        lateGuardTimers.push(dnBootTid);
        scheduleSuiteAutoProvision(4500);
        welcomeGuide?.maybeOpenOnFirstBoot(1100);
        return bound;
      };

      if (!boot()) {
        let attempts = 0;
        bootPollTimer = globalThis.setInterval(() => {
          attempts += 1;
          if (boot() || attempts >= 40) {
            globalThis.clearInterval(bootPollTimer);
            bootPollTimer = 0;
          }
        }, 250);
      }
    }, globalThis);
  }

  function disable() {
    if (!enabled) return;
    enabled = false;

    cancelBoot?.();
    cancelBoot = null;
    if (bootPollTimer) {
      globalThis.clearInterval(bootPollTimer);
      bootPollTimer = 0;
    }
    if (autoProvisionTimer) {
      globalThis.clearTimeout(autoProvisionTimer);
      autoProvisionTimer = 0;
    }
    bootAutoProvisionTriggered = false;
    while (lateGuardTimers.length) {
      globalThis.clearTimeout(lateGuardTimers.pop());
    }
    if (appearanceFollowupTimer) {
      globalThis.clearTimeout(appearanceFollowupTimer);
      appearanceFollowupTimer = 0;
    }
    clearDayNightWatchers();
    lastDayNightPeriod = '';
    if (nativeThemeChangeTimer) {
      globalThis.clearTimeout(nativeThemeChangeTimer);
      nativeThemeChangeTimer = 0;
    }
    if (worldBookSyncTimer) {
      globalThis.clearTimeout(worldBookSyncTimer);
      worldBookSyncTimer = 0;
    }
    worldBookRetryUsed = false;
    presetSyncScheduler.cancel();
    lastSyncedPresetEntityKey = '';
    lastSyncedPresetChatKey = '';
    appearanceSyncScheduler.cancel();
    appearanceBaselineTracker.clear();
    runtimeErrorRecorder?.destroy();
    runtimeErrorRecorder = null;

    unsubscribeStore?.();
    unsubscribeStore = null;

    if (refreshAllRaf) {
      if (typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(refreshAllRaf);
      } else {
        globalThis.clearTimeout(refreshAllRaf);
      }
      refreshAllRaf = 0;
    }
    pendingRefreshOpts = null;

    cancelPendingAutoReplyTop();
    cancelPendingBaibaiGroupGuard();
    clearPresetPromptGroupGuard();
    normalReplyGenPending = false;
    ttOverlayBackGuard?.destroy();
    ttOverlayBackGuard = null;
    closeExportFallbackDialog(globalThis.document, globalThis);
    clearTauriSafeAreaGuard(globalThis);
    clearCompanionUiTheme(globalThis);
    clearSurfaceOpacityGuard(globalThis);

    while (eventCleanups.length) {
      const off = eventCleanups.pop();
      try {
        off?.();
      } catch {
        // ignore cleanup error
      }
    }

    unregisterSelfFromControlRegistry();

    unsubscribeMusic?.();
    unsubscribeMusic = null;

    chatArchiveModal?.destroy();
    themeStudioModal?.destroy();
    charLibraryModal?.destroy();
    charWorldDock?.destroy();
    presetDock?.destroy();
    apiDock?.destroy();
    readerDock?.destroy();
    setClassIfChanged(globalThis.document?.body, 'stm-dock-open', false);
    setClassIfChanged(globalThis.document?.body, 'stm-edit-textarea-focus', false);
    syncRootHtmlMirrorClasses(globalThis.document);
    readingTools?.destroy();
    contextFloorLimit?.destroy();
    atmosphere?.destroy();
    perfEngine?.destroy();
    topbar?.destroy();
    floorActions?.destroy();
    floatCapsule?.destroy();
    gamesFloat?.destroy();
    musicFloat?.destroy();
    generationKeepAlive?.destroy();
    musicEngine?.destroy();
    composerExpand?.destroy();
    mobileKeyboardGuard?.destroy();
    chatVision?.destroy();
    extensionsTidy?.destroy();
    regexOrganizer?.destroy();
    drawerBridge?.destroy();
    tapImmersive?.destroy();
    rerollConfirmGuard?.destroy();
    smartImporter?.destroy();
    homeCloak?.destroy();
    toastSwipeDismiss?.destroy();
    welcomeGuide?.destroy();
    settingsDialog?.destroy();

    chatArchiveModal = null;
    themeStudioModal = null;
    charLibraryModal = null;
    charWorldDock = null;
    presetDock = null;
    apiDock = null;
    readerDock = null;
    readingTools = null;
    contextFloorLimit = null;
    atmosphere = null;
    perfEngine = null;
    topbar = null;
    floorActions = null;
    floatCapsule = null;
    gamesFloat = null;
    musicFloat = null;
    generationKeepAlive = null;
    musicEngine = null;
    composerExpand = null;
    mobileKeyboardGuard = null;
    chatVision = null;
    extensionsTidy = null;
    regexOrganizer = null;
    drawerBridge = null;
    tapImmersive = null;
    rerollConfirmGuard = null;
    smartImporter = null;
    homeCloak = null;
    toastSwipeDismiss = null;
    welcomeGuide = null;
    settingsDialog = null;
    suiteCoordinator = null;
  }

  return {
    enable,
    disable,
    refresh: refreshAll,
    openSettings: tab => settingsDialog?.open(tab),
    openWelcomeGuide: () => welcomeGuide?.open(),
    openReaderDock: tab => readerDock?.open(tab),
    openApiDock: () => apiDock?.open(),
    openPresetDock: () => presetDock?.open(),
    openPresetAssistant: () => presetDock?.openAssistant(),
    openCharWorldDock: (tab, options) => charWorldDock?.open(tab, options),
    openWorldBook: bookName => {
      readerDock?.close();
      apiDock?.close();
      presetDock?.close();
      charWorldDock?.open('world', { bookName: String(bookName || '').trim() });
    },
    openCharLibrary: options => charLibraryModal?.open(options),
    openChatArchive: options => chatArchiveModal?.open(options),
    openThemeStudio: options => themeStudioModal?.open(options),
    openCatalog: () => readingTools?.openCatalog(),
    openContextLimit: options => contextFloorLimit?.open(options),
    openContextLens: options => {
      const handle = moduleBridge?.getRegisteredHandle?.('st-context-lens');
      if (handle && typeof handle.open === 'function') {
        handle.open(options);
        return true;
      }
      const wandEntry = globalThis.document?.getElementById?.('scl-wand-entry');
      if (wandEntry && typeof wandEntry.click === 'function') {
        wandEntry.click();
        return true;
      }
      return false;
    },
    toggleAutoScroll: () => readingTools?.toggleAutoScroll(),
    toggleGamesFloat: () => gamesFloat?.toggle(),
    toggleMusicFloat: () => musicFloat?.toggle(),
  };
}

const existingRuntime = globalThis[STM_RUNTIME_KEY];
if (existingRuntime && typeof existingRuntime.disable === 'function') {
  try {
    existingRuntime.disable();
  } catch (err) {
    console.warn('[ST伴侣] 清理旧实例异常:', err);
  }
}

const runtime = createStMateRuntime();
globalThis[STM_RUNTIME_KEY] = runtime;

export function onEnable() {
  runtime.enable();
}

export function onDisable() {
  if (typeof document !== 'undefined') {
    document.removeEventListener('DOMContentLoaded', onEnable);
  }
  runtime.disable();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onEnable, { once: true });
  } else {
    onEnable();
  }
}
