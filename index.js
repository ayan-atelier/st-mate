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
} from './src/core/env.js?v=1.1.41';
import {
  closeExportFallbackDialog,
  inspectAuxChannelSummary,
  isCompanionBuiltInThemeName,
  isExportFallbackDialogOpen,
  shouldKeepOtherDockOpen,
} from './src/core/host-bridge.js?v=1.1.27';
import { STM_SCHEMA_VERSION, createSettingsStore } from './src/core/schema.js?v=1.1.69';
import { CONTROL_REGISTRY_KEY, STM_RUNTIME_KEY, createModuleBridge, ensureControlRegistry } from './src/core/registry.js?v=1.0.94';
import {
  createRuntimeErrorRecorder,
  createSuiteCoordinator,
  isSafeModeRequested,
} from './src/core/suite-guard.js?v=1.1.40';
import {
  closeAllNativeDrawers,
  closeNativeOptionsMenu,
  formatStartupToastText,
  getOpenNativeDrawerIds,
  installToastSwipeDismiss,
  toastMessage,
} from './src/shell/host-actions.js?v=1.1.12';
import {
  installWandFallbackEntries,
  removePureReaderPill,
  removeWandFallbackEntries,
  syncPureReaderPill,
} from './src/shell/wand-entries.js?v=1.1.54';
import { createDrawerBridge } from './src/shell/drawer-bridge.js?v=1.0.8';
import { createExtensionsTidy } from './src/shell/extensions-tidy.js?v=1.1.15';
import { createRegexOrganizer } from './src/shell/regex-organizer.js?v=1.1.64';
import { createChatVision } from './src/shell/chat-vision.js?v=1.0.8';
import { createComposerExpand } from './src/shell/composer-expand.js?v=1.0.8';
import { createMobileKeyboardGuard } from './src/shell/mobile-keyboard-guard.js?v=1.0.42';
import { createRootScrollGuard } from './src/shell/root-scroll-guard.js?v=1.1.41';
import { createFloorActions } from './src/shell/floor-actions.js?v=1.1.55';
import { createTopbar } from './src/shell/topbar.js?v=1.1.53';
import { createHomeCloak } from './src/shell/home-cloak.js?v=1.1.66';
import { createTapImmersive } from './src/shell/tap-immersive.js?v=1.1.40';
import { createAtmosphere } from './src/shell/atmosphere.js?v=1.1.68';
import { createPerfEngine, sanitizeStreamingReasoningHeadingIds } from './src/shell/perf-engine.js?v=1.1.16';
import {
  applyReasoningBindingForPreset,
  clearPresetPromptGroupGuard,
  createActiveChatPresetSyncScheduler,
  evaluateChatChangedPresetSync,
  flushDeferredNativePromptRender,
  getChatBindingKey,
  getEntityBindingKey,
  getHostPresetState,
  hasActivePresetPromptGroupGuard,
  isBaiBaiPromptGroupRuntimeActive,
  primeHostOpenAiModule,
  readStoredPresetByName,
  reconcileGuardedPresetPromptGroups,
  syncPresetForActiveChat,
} from './src/modules/preset-backend.js?v=1.1.49';
import {
  createActiveChatAppearanceSyncScheduler,
  createAppearanceBaselineTracker,
  formatCompanionSyncToastNote,
  getHostThemeState,
  primeHostBackgroundsModule,
  primeHostPowerUserModule,
  primeHostWindowBackdropModule,
  recordManualGlobalThemeSwitch,
  syncAppearanceForActiveChat,
  syncDayNightAppearanceIfNeeded,
  syncThemeCompanionsForActiveTheme,
} from './src/modules/theme-binding.js?v=1.1.66';

const STM_VERSION = '1.1.73';
const STM_ASSET_REV = '1.1.73';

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
  let bootGeneration = 0;
  let cancelBoot = null;
  let bootPollTimer = 0;
  let autoProvisionTimer = 0;
  let bootAutoProvisionTriggered = false;
  const lateGuardTimers = [];
  const lazyPromises = new Map();
  let safeModeNotified = false;
  let startupNotified = false;
  let unsubscribeStore = null;
  const eventCleanups = [];
  let controlHandle = null;

  let cachedAssistantBackend = null;
  let cachedCharWorldBackend = null;
  let cachedCompanionKit = null;
  let floatCapsuleScrollHelper = null;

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
  let rootScrollGuard = null;
  let floorActions = null;
  let floatCapsule = null;
  let gamesFloat = null;
  let musicEngine = null;
  let generationKeepAlive = null;
  let replySoundNotifier = null;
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
    const doc = globalThis.document;
    const hostState = getHostPresetState({ getContext, doc });
    const fallbackPreset = hostState.activePreset
      ? readStoredPresetByName(hostState.activePreset, { pm: hostState.presetManager })
      : null;
    const res = reconcileGuardedPresetPromptGroups(oai, { fallbackPreset });
    if (!res?.restored) return false;
    if (allowPersist) {
      const now = Date.now();
      if (now - lastBaibaiGroupGuardSaveAt >= 2500) {
        lastBaibaiGroupGuardSaveAt = now;
        ctx?.saveSettingsDebounced?.();
        presetDock?.scheduleAutoPersistIfLive?.();
      }
    }
    presetDock?.refresh?.();
    return true;
  }

  function scheduleBaibaiGroupGuardCheck(delayMs = 320, { allowPersist = false, slot = 'fast' } = {}) {
    const oai = getContext?.()?.chatCompletionSettings;
    if (!enabled || (!isBaiBaiPromptGroupRuntimeActive() && !hasActivePresetPromptGroupGuard(oai))) {
      return;
    }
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
      if (floatCapsuleScrollHelper) {
        floatCapsuleScrollHelper(chatEl, { ctx: liveCtx, smooth: true, win: globalThis });
      } else {
        void ensureFloatCapsuleModule().then(mod => {
          if (!enabled) return;
          const liveNow = store?.get?.();
          if (!liveNow?.shellEnabled || !liveNow?.autoScrollReplyTop) return;
          const curChatEl = globalThis.document?.getElementById?.('chat');
          if (!curChatEl) return;
          mod?.scrollToLatestReplyTop?.(curChatEl, {
            ctx: getContext?.(),
            smooth: true,
            win: globalThis,
          });
        });
      }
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

  function hasAnyChatWorldBookBindings() {
    const ws = store.get()?.worldStudio;
    if (!ws || typeof ws !== 'object') return false;
    if (
      Array.isArray(ws.managedGlobalBooks) &&
      ws.managedGlobalBooks.some(b => String(b || '').trim())
    ) {
      return true;
    }
    const bindings = ws.chatBindings;
    if (bindings && typeof bindings === 'object') {
      for (const list of Object.values(bindings)) {
        if (Array.isArray(list) && list.some(b => String(b || '').trim())) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * 切档/启动时幂等挂卸当前存档绑定的「一档多世界书」（绝不干扰玩家永久全局书与记忆插件聊天书槽位）。
   * 若用户从未配置过任何存档专属世界书，零成本直接跳过，完全不触发 297KB `char-world-backend.js` 加载。
   */
  function scheduleActiveChatWorldBookSync(delayMs = 35) {
    if (worldBookSyncTimer) {
      globalThis.clearTimeout(worldBookSyncTimer);
      worldBookSyncTimer = 0;
    }
    if (!hasAnyChatWorldBookBindings()) {
      worldBookRetryUsed = false;
      return;
    }
    worldBookSyncTimer = globalThis.setTimeout(() => {
      worldBookSyncTimer = 0;
      if (!enabled || !hasAnyChatWorldBookBindings()) return;
      void ensureCharWorldBackendMod().then(mod => {
        if (!enabled || !mod?.syncChatWorldBooksForActiveChat) return;
        const res = mod.syncChatWorldBooksForActiveChat({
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
      });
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
      if (hasAnyChatWorldBookBindings()) {
        const cwMod = await ensureCharWorldBackendMod();
        cwMod?.syncChatWorldBooksForActiveChat?.({
          getContext,
          store,
          doc: globalThis.document,
          forceUnmountAll: true,
        });
      }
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

  function syncOptionalSubsystemsFromSettings({ lightweight = false } = {}) {
    const s = store.get();
    const active = Boolean(s?.shellEnabled);

    if (rerollConfirmGuard) {
      rerollConfirmGuard.refresh();
    } else if (active && s?.confirmReroll) {
      void ensureRerollConfirmGuard().then(ctrl => ctrl?.refresh?.());
    }

    if (generationKeepAlive) {
      generationKeepAlive.syncEnabled?.();
    } else if (active && s?.keepAliveDuringGeneration) {
      void ensureGenerationKeepAlive().then(ctrl => ctrl?.syncEnabled?.());
    }

    if (replySoundNotifier) {
      replySoundNotifier.refresh?.();
    } else if (active && s?.replySound?.enabled) {
      void ensureReplySoundNotifier().then(ctrl => ctrl?.refresh?.());
    }

    if (floatCapsule) {
      floatCapsule.refresh({ lightweight });
    } else if (active && s?.floatCapsuleEnabled) {
      void ensureFloatCapsule().then(ctrl => ctrl?.refresh?.({ lightweight }));
    }

    if (musicFloat) {
      musicFloat.refresh();
    } else if (active && s?.modules?.musicPlayer === true) {
      void ensureMusicSubsystem().then(sub => sub?.musicFloat?.refresh?.());
    }

    if (contextFloorLimit) {
      contextFloorLimit.refresh();
    } else if (active && s?.contextFloorLimit?.enabled) {
      void ensureContextFloorLimit().then(ctrl => ctrl?.refresh?.());
    }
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
    rootScrollGuard?.refresh();
    chatVision?.refresh();
    floorActions?.refresh({ lightweight });
    syncOptionalSubsystemsFromSettings({ lightweight });
    gamesFloat?.refresh();
    atmosphere?.refresh();
    if (readerDock) {
      readerDock.refresh();
    } else {
      syncPureReaderPill({
        doc: globalThis.document,
        getContext,
        store,
        onToggleReaderDock: () => toggleReaderDock(),
      });
    }
    apiDock?.refresh();
    presetDock?.refresh();
    charWorldDock?.refresh();
    charLibraryModal?.refresh();
    chatArchiveModal?.refresh();
    installWandFallbackEntries({
      doc: globalThis.document,
      store,
      onOpenSettings: () => openSettings(),
      onOpenReaderDock: () => openReaderDockFromWand(),
      onOpenCharLibrary: () => openCharLibrary(),
      onOpenChatArchive: () => openChatArchive(),
      onOpenMusicFloat: () => openMusicFloat(),
    });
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
        if (cachedAssistantBackend?.assistantCore?.resolveAssistantRuntimeChannel) {
          const ch = cachedAssistantBackend.assistantCore.resolveAssistantRuntimeChannel({
            store,
            getContext,
          });
          return {
            available: true,
            channelType: ch.channelType,
            mode: ch.mode,
            model: ch.model || '',
            badgeLabel: ch.badgeLabel,
            detailLabel: ch.detailLabel,
          };
        }
        return inspectAuxChannelSummary({ store, getContext });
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
        const backend = await ensureAssistantBackend();
        if (!backend) {
          throw new Error('副通道核心模块加载失败，请刷新页面后重试');
        }
        const { assistantCore, apiBackend } = backend;
        const preview = assistantCore.resolveAssistantRuntimeChannel({ store, getContext });
        const secretsMap = preview.station?.secretId
          ? {}
          : await apiBackend.readSecretsMap({ getContext });
        return assistantCore.requestAssistantCompletion({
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
          return openReaderDock();
        } else if (tabId === 'api-dock') {
          readerDock?.close();
          presetDock?.close();
          charWorldDock?.close();
          return openApiDock();
        } else if (tabId === 'preset-dock') {
          readerDock?.close();
          apiDock?.close();
          charWorldDock?.close();
          return openPresetDock();
        } else if (tabId === 'preset-assistant' || tabId === 'assistant') {
          readerDock?.close();
          apiDock?.close();
          charWorldDock?.close();
          return openPresetAssistant();
        } else if (tabId === 'char-world-dock' || tabId === 'char') {
          readerDock?.close();
          apiDock?.close();
          presetDock?.close();
          return openCharWorldDock('char');
        } else if (tabId === 'world-dock' || tabId === 'world') {
          readerDock?.close();
          apiDock?.close();
          presetDock?.close();
          return openCharWorldDock('world');
        } else {
          readerDock?.close();
          apiDock?.close();
          presetDock?.close();
          charWorldDock?.close();
          return openSettings(tabId);
        }
      },
      openWorldBook(bookName = '') {
        readerDock?.close();
        apiDock?.close();
        presetDock?.close();
        return openCharWorldDock('world', { bookName: String(bookName || '').trim() });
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
              void openWelcomeGuide();
            } else if (cmd === 'import') {
              void openSmartImporter();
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
              void openChatArchive();
            } else if (cmd === 'music' || cmd === 'bgm') {
              if (!store.get().modules?.musicPlayer) {
                store.update({ modules: { musicPlayer: true } });
              }
              void toggleMusicFloat();
            } else if (cmd === 'char' || cmd === 'character') {
              readerDock?.close();
              apiDock?.close();
              presetDock?.close();
              void openCharWorldDock('char');
            } else if (cmd === 'world' || cmd === 'wi' || cmd === 'lorebook') {
              readerDock?.close();
              apiDock?.close();
              presetDock?.close();
              void openCharWorldDock('world');
            } else if (cmd === 'assistant' || cmd === 'ai' || cmd === 'preset-assistant') {
              readerDock?.close();
              apiDock?.close();
              charWorldDock?.close();
              void openPresetAssistant();
            } else if (cmd === 'preset' || cmd === 'presets') {
              readerDock?.close();
              apiDock?.close();
              charWorldDock?.close();
              void togglePresetDock();
            } else if (cmd === 'api') {
              readerDock?.close();
              presetDock?.close();
              charWorldDock?.close();
              void toggleApiDock();
            } else if (cmd === 'reader' || cmd === 'aa') {
              apiDock?.close();
              presetDock?.close();
              charWorldDock?.close();
              void toggleReaderDock();
            } else if (cmd === 'limit' || cmd === 'floors') {
              readerDock?.close();
              apiDock?.close();
              presetDock?.close();
              charWorldDock?.close();
              void openContextLimit();
            } else if (cmd === 'scripts' || cmd === 'script') {
              void openSettings('scripts');
            } else if (cmd === 'theme' || cmd === 'themes') {
              apiDock?.close();
              presetDock?.close();
              charWorldDock?.close();
              void openReaderDock('themes');
            } else {
              readerDock?.close();
              apiDock?.close();
              presetDock?.close();
              charWorldDock?.close();
              void openSettings();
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

    const healActivePersonaLorebook = () => {
      const c = getContext?.();
      const pu = c?.powerUserSettings;
      if (!pu || typeof pu !== 'object') return;
      const avatarBlock = globalThis.document?.getElementById?.('user_avatar_block');
      const selectedAvatarNode =
        avatarBlock?.querySelector?.('.avatar-container.selected') ||
        avatarBlock?.querySelector?.('.selected') ||
        globalThis.document?.querySelector?.('#user_avatar_block .avatar-container.selected');
      const domSelected = selectedAvatarNode?.getAttribute?.('data-avatar-id') || '';
      const activeId = String(c?.user_avatar || pu.user_avatar || domSelected || '').trim();
      if (!activeId) return;
      const desc = pu.persona_descriptions?.[activeId];
      const expected = String(desc?.lorebook || '').trim();
      if (expected && String(pu.persona_description_lorebook || '').trim() !== expected) {
        pu.persona_description_lorebook = expected;
        globalThis.document
          ?.getElementById?.('persona_lore_button')
          ?.classList?.toggle?.('world_set', true);
      }
    };

    subscribe(types.APP_READY, () => {
      syncCompanionBuiltInThemeIfActive();
      void primeHostOpenAiModule();
      if (hasAnyChatWorldBookBindings()) {
        void ensureCharWorldBackendMod().then(mod => mod?.primeHostWorldInfoModule?.());
      }
      void moduleBridge.applyAllFromStore();
      refreshAll({ shouldHydrate: true });
      healActivePersonaLorebook();
      const anyThemeHasBg = Object.values(store.get()?.appearanceStudio?.themeCompanions || {}).some(
        entry => Boolean(entry?.background),
      );
      if (anyThemeHasBg) {
        void primeHostBackgroundsModule({ doc: globalThis.document });
        void primeHostWindowBackdropModule({ doc: globalThis.document });
      }
      const appStudio = store.get()?.appearanceStudio || {};
      const needsHostThemeMod =
        Boolean(appStudio?.dayNightAuto?.mode && appStudio.dayNightAuto.mode !== 'off') ||
        Object.keys(appStudio?.charBindings || {}).length > 0 ||
        !globalThis.document?.getElementById?.('themes');
      if (needsHostThemeMod) {
        void primeHostPowerUserModule({ doc: globalThis.document });
      }
      scheduleActiveChatPresetSync(40);
      worldBookRetryUsed = false;
      scheduleActiveChatWorldBookSync(50);
      scheduleActiveChatAppearanceSync(50);
      scheduleSuiteAutoProvision(1200);
      maybeOpenWelcomeGuideOnFirstBoot(900);
    });

    subscribe(types.PERSONA_CHANGED || 'persona_changed', () => {
      healActivePersonaLorebook();
      if (charWorldDock?.isOpen?.()) {
        charWorldDock.refresh();
      }
    });

    subscribe(types.PERSONA_UPDATED || 'persona_updated', () => {
      healActivePersonaLorebook();
      if (charWorldDock?.isOpen?.()) {
        charWorldDock.refresh();
      }
    });

    const maybePromptEmbeddedCharacterWorld = async ctxNow => {
      try {
        if (!ctxNow || ctxNow.groupId) return;
        const chid = Number(ctxNow.characterId);
        if (!Number.isInteger(chid) || chid < 0) return;
        let ch = ctxNow.characters?.[chid];
        const base = globalThis.document?.baseURI || globalThis.location?.href || '';
        if (ch?.shallow === true) {
          if (typeof ctxNow.unshallowCharacter === 'function') {
            await ctxNow.unshallowCharacter(String(chid)).catch(() => null);
          } else if (base && /^(?:https?|tauri|capacitor|app):\/\//i.test(base)) {
            const scriptMod = await import(new URL('script.js', base).href).catch(() => null);
            if (typeof scriptMod?.unshallowCharacter === 'function') {
              await scriptMod.unshallowCharacter(String(chid)).catch(() => null);
            }
          }
          ch = getContext()?.characters?.[chid] || ch;
        }
        const book = ch?.data?.character_book;
        const hasEntries = Boolean(
          book &&
            ((Array.isArray(book.entries) && book.entries.length > 0) ||
              (book.entries && typeof book.entries === 'object' && Object.keys(book.entries).length > 0)),
        );
        if (!hasEntries) return;
        const avatar = String(ch?.avatar || '').trim();
        if (!avatar) return;
        const worldName = String(ch?.data?.extensions?.world || '').trim();
        if (!base || !/^(?:https?|tauri|capacitor|app):\/\//i.test(base)) return;
        const wiMod = await import(new URL('scripts/world-info.js', base).href).catch(() => null);
        if (typeof wiMod?.checkEmbeddedWorld !== 'function') return;
        const knownNames = Array.isArray(wiMod.world_names) ? wiMod.world_names : [];
        if (worldName && knownNames.includes(worldName)) return;
        wiMod.checkEmbeddedWorld(chid);
      } catch {
        // ignore embedded world prompt errors
      }
    };

    subscribe(types.CHAT_CHANGED, () => {
      healActivePersonaLorebook();
      const ctxNow = getContext();
      if (store.get()?.shellEnabled && ctxNow?.powerUserSettings?.world_import_dialog !== false) {
        void maybePromptEmbeddedCharacterWorld(ctxNow);
      }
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
      if (generationKeepAlive) {
        generationKeepAlive.setGenerating?.(true);
      } else if (store.get()?.shellEnabled && store.get()?.keepAliveDuringGeneration) {
        void ensureGenerationKeepAlive().then(ctrl => ctrl?.setGenerating?.(true));
      }
      if (normalReplyGenPending) {
        if (replySoundNotifier) {
          replySoundNotifier.prime?.();
        } else if (store.get()?.shellEnabled && store.get()?.replySound?.enabled) {
          void ensureReplySoundNotifier().then(ctrl => ctrl?.prime?.());
        }
      }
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
        if (store.get()?.shellEnabled && store.get()?.replySound?.enabled) {
          if (replySoundNotifier) {
            replySoundNotifier.notifyReplyFinished?.();
          } else {
            void ensureReplySoundNotifier().then(ctrl => ctrl?.notifyReplyFinished?.());
          }
        }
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
      if (contextFloorLimit) {
        void contextFloorLimit.enforceIfActive?.({ silent: true });
      } else if (store.get()?.shellEnabled && store.get()?.contextFloorLimit?.enabled) {
        void ensureContextFloorLimit().then(ctrl => ctrl?.enforceIfActive?.({ silent: true }));
      }
    });

    subscribe(types.MESSAGE_RECEIVED || 'message_received', () => {
      if (contextFloorLimit) {
        void contextFloorLimit.enforceIfActive?.({ silent: true });
      } else if (store.get()?.shellEnabled && store.get()?.contextFloorLimit?.enabled) {
        void ensureContextFloorLimit().then(ctrl => ctrl?.enforceIfActive?.({ silent: true }));
      }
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
            stMateRaw.replySound,
            stMateRaw.confirmReroll,
            stMateRaw.floatCapsuleEnabled,
            stMateRaw.floorActionsBottom,
            stMateRaw.hideHomeComposer,
            stMateRaw.mobileKeyboardGuard,
            stMateRaw.lockRootScroll,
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
      // 若预设分组防回滚护盾处于激活态，必须在高频签名早退之前先核验自愈，
      // 避免第三方分组插件借 saveSettingsDebounced/SETTINGS_UPDATED 反手写回旧分组快照时被漏放。
      if (hasActivePresetPromptGroupGuard(getContext?.()?.chatCompletionSettings)) {
        reconcilePresetGroupsAfterHostEvent({ allowPersist: true });
        scheduleBaibaiGroupGuardCheck(380, { allowPersist: true });
      }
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
      void ensureCharWorldBackendMod()
        .then(mod => mod?.refreshHostWorldInfoList?.({ getContext, doc: globalThis.document }))
        .then(() => {
          if (enabled) refreshAll();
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

  function loadLazy(key, loaderFn) {
    if (!enabled) return Promise.resolve(null);
    if (lazyPromises.has(key)) return lazyPromises.get(key);
    const gen = bootGeneration;
    const job = Promise.resolve()
      .then(() => loaderFn(gen))
      .then(result => {
        lazyPromises.delete(key);
        if (!enabled || gen !== bootGeneration) {
          return null;
        }
        return result;
      })
      .catch(err => {
        lazyPromises.delete(key);
        console.warn(`[SillyTavern 伴侣] 按需加载模块失败 (${key}):`, err);
        return null;
      });
    lazyPromises.set(key, job);
    return job;
  }

  function invokeLazy(current, ensureFn, action) {
    if (current) {
      return action(current);
    }
    return ensureFn().then(ctrl => (ctrl ? action(ctrl) : undefined));
  }

  function toggleLazy(key, current, ensureFn, action) {
    if (current) {
      return action(current);
    }
    if (lazyPromises.has(key)) {
      return lazyPromises.get(key);
    }
    return ensureFn().then(ctrl => (ctrl ? action(ctrl) : undefined));
  }

  function openContextLens(options = {}) {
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
  }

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

  function ensureCompanionKitMod() {
    if (cachedCompanionKit) return Promise.resolve(cachedCompanionKit);
    return loadLazy('companionKit', async gen => {
      const mod = await import('./src/core/companion-kit.js?v=1.0.98');
      if (!enabled || gen !== bootGeneration) return null;
      cachedCompanionKit = mod;
      return cachedCompanionKit;
    });
  }

  function syncCompanionBuiltInThemeIfActive() {
    const ctx = getContext();
    const doc = globalThis.document;
    const activeName = String(
      ctx?.powerUserSettings?.theme || doc?.getElementById?.('themes')?.value || '',
    ).trim();
    if (!isCompanionBuiltInThemeName(activeName)) return;
    void ensureCompanionKitMod().then(mod => {
      if (!enabled || !mod?.syncActiveCompanionThemeOnBoot) return;
      mod.syncActiveCompanionThemeOnBoot({ getContext, doc });
    });
  }

  function ensureAssistantBackend() {
    if (cachedAssistantBackend) return Promise.resolve(cachedAssistantBackend);
    return loadLazy('assistantBackend', async gen => {
      const [assistantCore, apiBackend] = await Promise.all([
        import('./src/modules/assistant-core.js?v=1.1.44'),
        import('./src/modules/api-backend.js?v=1.1.27'),
      ]);
      if (!enabled || gen !== bootGeneration) return null;
      cachedAssistantBackend = { assistantCore, apiBackend };
      return cachedAssistantBackend;
    });
  }

  function ensureCharWorldBackendMod() {
    if (cachedCharWorldBackend) return Promise.resolve(cachedCharWorldBackend);
    return loadLazy('charWorldBackend', async gen => {
      const mod = await import('./src/modules/char-world-backend.js?v=1.1.73');
      if (!enabled || gen !== bootGeneration) return null;
      cachedCharWorldBackend = mod;
      return cachedCharWorldBackend;
    });
  }

  function ensureFloatCapsuleModule() {
    if (floatCapsuleScrollHelper) {
      return Promise.resolve({ scrollToLatestReplyTop: floatCapsuleScrollHelper });
    }
    return loadLazy('floatCapsuleMod', async gen => {
      const mod = await import('./src/shell/float-capsule.js?v=1.1.72');
      if (!enabled || gen !== bootGeneration) return null;
      if (typeof mod?.scrollToLatestReplyTop === 'function') {
        floatCapsuleScrollHelper = mod.scrollToLatestReplyTop;
      }
      return mod;
    });
  }

  function ensureFloatCapsule() {
    if (floatCapsule) return Promise.resolve(floatCapsule);
    return loadLazy('floatCapsule', async gen => {
      const mod = await import('./src/shell/float-capsule.js?v=1.1.72');
      if (!enabled || gen !== bootGeneration) return null;
      if (typeof mod?.scrollToLatestReplyTop === 'function') {
        floatCapsuleScrollHelper = mod.scrollToLatestReplyTop;
      }
      if (!floatCapsule) {
        floatCapsule = mod.createFloatCapsule({
          root: globalThis,
          getContext,
          store,
          isHomeCloaked: () => Boolean(homeCloak?.isHomeCloaked?.()),
          onToggleMusic: () => {
            void toggleMusicFloat();
          },
          isMusicPlaying: () => Boolean(musicEngine?.getState?.()?.playing),
          onJumpToFloor: async mesId => {
            const rt = await ensureReadingTools();
            return rt?.jumpToFloor?.(mesId);
          },
          onOpenStateChange: opened => {
            if (!opened) {
              lastDockDismissedAt = Date.now();
            }
            ttOverlayBackGuard?.sync();
          },
        });
      }
      return floatCapsule;
    });
  }

  function ensureGamesFloat() {
    if (gamesFloat) return Promise.resolve(gamesFloat);
    return loadLazy('gamesFloat', async gen => {
      const mod = await import('./src/shell/games-float.js?v=1.1.54');
      if (!enabled || gen !== bootGeneration) return null;
      if (!gamesFloat) {
        gamesFloat = mod.createGamesFloat({
          root: globalThis,
          store,
          getContext,
          onOpenGamesSettings: () => {
            void openSettings('games');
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
      }
      return gamesFloat;
    });
  }

  function ensureMusicSubsystem() {
    if (musicEngine && musicFloat) {
      return Promise.resolve({ musicEngine, musicFloat });
    }
    return loadLazy('musicSubsystem', async gen => {
      const [engineMod, floatMod] = await Promise.all([
        import('./src/core/music-engine.js?v=1.0.8'),
        import('./src/shell/music-float.js?v=1.0.8'),
      ]);
      if (!enabled || gen !== bootGeneration) return null;
      if (!musicEngine) {
        musicEngine = engineMod.createMusicEngine({
          root: globalThis,
          store,
          getContext,
        });
      }
      if (!musicFloat) {
        musicFloat = floatMod.createMusicFloat({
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
      }
      if (!unsubscribeMusic && musicEngine) {
        unsubscribeMusic = musicEngine.subscribe(() => {
          generationKeepAlive?.handleExternalAudioChanged?.();
          floatCapsule?.refresh?.({ lightweight: true });
        });
      }
      return { musicEngine, musicFloat };
    });
  }

  function ensureGenerationKeepAlive() {
    if (generationKeepAlive) return Promise.resolve(generationKeepAlive);
    return loadLazy('generationKeepAlive', async gen => {
      const mod = await import('./src/core/keep-alive.js?v=1.0.72');
      if (!enabled || gen !== bootGeneration) return null;
      if (!generationKeepAlive) {
        generationKeepAlive = mod.createGenerationKeepAlive({
          root: globalThis,
          isEnabled: () => {
            const s = store.get();
            return Boolean(s?.shellEnabled && s?.keepAliveDuringGeneration);
          },
          isExternalAudioPlaying: () => Boolean(musicEngine?.getState?.()?.playing),
        });
      }
      return generationKeepAlive;
    });
  }

  function ensureReplySoundNotifier() {
    if (replySoundNotifier) return Promise.resolve(replySoundNotifier);
    return loadLazy('replySoundNotifier', async gen => {
      const mod = await import('./src/shell/reply-sound.js?v=1.1.65');
      if (!enabled || gen !== bootGeneration) return null;
      if (!replySoundNotifier) {
        replySoundNotifier = mod.createReplySoundNotifier({
          root: globalThis,
          store,
        });
      }
      return replySoundNotifier;
    });
  }

  function ensureRerollConfirmGuard() {
    if (rerollConfirmGuard) return Promise.resolve(rerollConfirmGuard);
    return loadLazy('rerollConfirmGuard', async gen => {
      const mod = await import('./src/shell/reroll-confirm.js?v=1.1.37');
      if (!enabled || gen !== bootGeneration) return null;
      if (!rerollConfirmGuard) {
        rerollConfirmGuard = mod.createRerollConfirmGuard({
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
      }
      return rerollConfirmGuard;
    });
  }

  function ensureSmartImporter() {
    if (smartImporter) return Promise.resolve(smartImporter);
    return loadLazy('smartImporter', async gen => {
      const mod = await import('./src/modules/smart-importer.js?v=1.1.54');
      if (!enabled || gen !== bootGeneration) return null;
      if (!smartImporter) {
        smartImporter = mod.createSmartImporterController({
          getContext,
          store,
          onAfterImport: () => refreshAll(),
        });
      }
      return smartImporter;
    });
  }

  function ensureReadingTools() {
    if (readingTools) return Promise.resolve(readingTools);
    return loadLazy('readingTools', async gen => {
      const mod = await import('./src/shell/reading-tools.js?v=1.1.72');
      if (!enabled || gen !== bootGeneration) return null;
      if (!readingTools) {
        readingTools = mod.createReadingTools({
          root: globalThis,
          getContext,
          perfEngine,
          onFloorJumped: mesEl => {
            floorActions?.notifyFloorRevealed?.(mesEl);
          },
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
      }
      return readingTools;
    });
  }

  function ensureContextFloorLimit() {
    if (contextFloorLimit) return Promise.resolve(contextFloorLimit);
    return loadLazy('contextFloorLimit', async gen => {
      const mod = await import('./src/shell/context-floor-limit.js?v=1.1.9');
      if (!enabled || gen !== bootGeneration) return null;
      if (!contextFloorLimit) {
        contextFloorLimit = mod.createContextFloorLimitController({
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
      }
      return contextFloorLimit;
    });
  }

  function ensureReaderDock() {
    if (readerDock) return Promise.resolve(readerDock);
    return loadLazy('readerDock', async gen => {
      const mod = await import('./src/shell/reader-dock.js?v=1.1.69');
      if (!enabled || gen !== bootGeneration) return null;
      if (!readerDock) {
        readerDock = mod.createReaderDock({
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
          onOpenThemeStudio: options => {
            void openThemeStudio(options);
          },
          onToggleAutoScroll: () => {
            void toggleAutoScroll();
          },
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
      }
      return readerDock;
    });
  }

  function ensureApiDock() {
    if (apiDock) return Promise.resolve(apiDock);
    return loadLazy('apiDock', async gen => {
      const mod = await import('./src/modules/api-dock.js?v=1.1.55');
      if (!enabled || gen !== bootGeneration) return null;
      if (!apiDock) {
        apiDock = mod.createApiDock({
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
      }
      return apiDock;
    });
  }

  function ensurePresetDock() {
    if (presetDock) return Promise.resolve(presetDock);
    return loadLazy('presetDock', async gen => {
      const mod = await import('./src/modules/preset-dock.js?v=1.1.54');
      if (!enabled || gen !== bootGeneration) return null;
      if (!presetDock) {
        presetDock = mod.createPresetDock({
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
            void openApiDock();
          },
          onOpenContextLens: openContextLens,
        });
      }
      return presetDock;
    });
  }

  function ensureCharLibraryModal() {
    if (charLibraryModal) return Promise.resolve(charLibraryModal);
    return loadLazy('charLibraryModal', async gen => {
      const mod = await import('./src/modules/char-library-modal.js?v=1.1.36');
      if (!enabled || gen !== bootGeneration) return null;
      if (!charLibraryModal) {
        charLibraryModal = mod.createCharLibraryModal({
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
          onImportCharacter: () => {
            void openSmartImporter();
          },
        });
      }
      return charLibraryModal;
    });
  }

  function ensureChatArchiveModal() {
    if (chatArchiveModal) return Promise.resolve(chatArchiveModal);
    return loadLazy('chatArchiveModal', async gen => {
      const mod = await import('./src/modules/chat-archive-modal.js?v=1.1.68');
      if (!enabled || gen !== bootGeneration) return null;
      if (!chatArchiveModal) {
        chatArchiveModal = mod.createChatArchiveModal({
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
          onOpenNativeChats: () => {
            atmosphere?.openNativeChatHistory?.();
          },
        });
      }
      return chatArchiveModal;
    });
  }

  function ensureThemeStudioModal() {
    if (themeStudioModal) return Promise.resolve(themeStudioModal);
    return loadLazy('themeStudioModal', async gen => {
      const mod = await import('./src/modules/theme-studio-modal.js?v=1.1.66');
      if (!enabled || gen !== bootGeneration) return null;
      if (!themeStudioModal) {
        themeStudioModal = mod.createThemeStudioModal({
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
            void openApiDock();
          },
        });
      }
      return themeStudioModal;
    });
  }

  function ensureCharWorldDock() {
    if (charWorldDock) return Promise.resolve(charWorldDock);
    return loadLazy('charWorldDock', async gen => {
      const mod = await import('./src/modules/char-world-dock.js?v=1.1.73');
      if (!enabled || gen !== bootGeneration) return null;
      if (!charWorldDock) {
        charWorldDock = mod.createCharWorldDock({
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
          onOpenCharLibrary: () => {
            void openCharLibrary();
          },
          onImportCharacter: () => {
            void openSmartImporter();
          },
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
      }
      return charWorldDock;
    });
  }

  function ensureWelcomeGuide() {
    if (welcomeGuide) return Promise.resolve(welcomeGuide);
    return loadLazy('welcomeGuide', async gen => {
      const mod = await import('./src/shell/welcome-guide.js?v=1.0.8');
      if (!enabled || gen !== bootGeneration) return null;
      if (!welcomeGuide) {
        welcomeGuide = mod.createWelcomeGuide({
          store,
          isSafeMode: () => isSafeModeRequested(globalThis),
          hasBlockingModal: () => Boolean(settingsDialog?.isOpen?.()),
          onOpenStateChange: () => {
            ttOverlayBackGuard?.sync();
          },
        });
      }
      return welcomeGuide;
    });
  }

  function maybeOpenWelcomeGuideOnFirstBoot(delayMs = 1100) {
    if (!enabled || isSafeModeRequested(globalThis)) return;
    const cur = store.get();
    if (!cur?.shellEnabled || cur.welcomeGuideDismissed) return;
    void ensureWelcomeGuide().then(ctrl => {
      if (!enabled) return;
      ctrl?.maybeOpenOnFirstBoot?.(delayMs);
    });
  }

  function ensureSettingsDialog() {
    if (settingsDialog) return Promise.resolve(settingsDialog);
    return loadLazy('settingsDialog', async gen => {
      const mod = await import('./src/shell/settings-dialog.js?v=1.1.70');
      if (!enabled || gen !== bootGeneration) return null;
      if (!settingsDialog) {
        settingsDialog = mod.createSettingsDialog({
          getContext,
          store,
          moduleBridge,
          suiteCoordinator,
          stmVersion: STM_VERSION,
          onToggleShell: toggleShell,
          onForcePruneTurbo: () => perfEngine?.refresh?.({ forcePrune: true }),
          onOpenWelcomeGuide: () => {
            void openWelcomeGuide();
          },
          onBeforeVersionChange: async () => {
            apiDock?.flushPendingSave?.();
            await Promise.allSettled([
              presetDock?.flushPendingSave?.(),
              charWorldDock?.flushPendingSave?.(),
            ]);
          },
          onPreviewAtmosphere: () => atmosphere?.refresh(),
          onPreviewReplySound: opts => {
            void ensureReplySoundNotifier().then(ctrl => ctrl?.preview?.(opts));
          },
          onStopReplySound: () => {
            replySoundNotifier?.stop?.();
          },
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
            void openReaderDockFromWand();
          },
          onOpenCharLibrary: () => {
            void openCharLibrary();
          },
          onOpenContextLimit: () => {
            void openContextLimit();
          },
          onOpenChatArchive: () => {
            void openChatArchive();
          },
          onOpenThemeStudio: options => {
            void openThemeStudio(options);
          },
          onOpenGamesFloat: tabId => {
            void openGamesFloat(tabId);
          },
          onCloseGamesFloat: () => {
            gamesFloat?.close?.();
          },
          onOpenMusicFloat: () => {
            void openMusicFloat();
          },
          onPauseMusic: () => {
            musicEngine?.pause?.();
            musicFloat?.close?.();
          },
          onOpenApiDock: () => {
            void openApiDock();
          },
          onOpenPresetDock: () => {
            void openPresetDock();
          },
          onOpenPresetAssistant: () => {
            void openPresetAssistant();
          },
          onOpenCharWorldDock: tab => {
            void openCharWorldDock(tab);
          },
        });
      }
      return settingsDialog;
    });
  }

  function openSettings(tab) {
    return invokeLazy(settingsDialog, ensureSettingsDialog, ctrl => ctrl.open(tab));
  }
  function openWelcomeGuide() {
    return invokeLazy(welcomeGuide, ensureWelcomeGuide, ctrl => ctrl.open());
  }
  function openSmartImporter() {
    return invokeLazy(smartImporter, ensureSmartImporter, ctrl => ctrl.openPicker());
  }
  function openReaderDock(tab = '') {
    return invokeLazy(readerDock, ensureReaderDock, ctrl => ctrl.open(tab));
  }
  function openReaderDockFromWand() {
    apiDock?.close();
    presetDock?.close();
    charWorldDock?.close();
    charLibraryModal?.close();
    return openReaderDock();
  }
  function toggleReaderDock(tab = '') {
    return toggleLazy('readerDock', readerDock, ensureReaderDock, ctrl => ctrl.toggle(tab));
  }
  function openApiDock() {
    return invokeLazy(apiDock, ensureApiDock, ctrl => ctrl.open());
  }
  function toggleApiDock() {
    return toggleLazy('apiDock', apiDock, ensureApiDock, ctrl => ctrl.toggle());
  }
  function openPresetDock() {
    return invokeLazy(presetDock, ensurePresetDock, ctrl => ctrl.open());
  }
  function togglePresetDock() {
    return toggleLazy('presetDock', presetDock, ensurePresetDock, ctrl => ctrl.toggle());
  }
  function openPresetAssistant() {
    return invokeLazy(presetDock, ensurePresetDock, ctrl => ctrl.openAssistant());
  }
  function openCharWorldDock(tab, options) {
    return invokeLazy(charWorldDock, ensureCharWorldDock, ctrl => ctrl.open(tab, options));
  }
  function toggleCharWorldDock() {
    return toggleLazy('charWorldDock', charWorldDock, ensureCharWorldDock, ctrl => ctrl.toggle());
  }
  function openCharLibrary(options) {
    return invokeLazy(charLibraryModal, ensureCharLibraryModal, ctrl => ctrl.open(options));
  }
  function openChatArchive(options) {
    return invokeLazy(chatArchiveModal, ensureChatArchiveModal, ctrl => ctrl.open(options));
  }
  function openThemeStudio(options) {
    return invokeLazy(themeStudioModal, ensureThemeStudioModal, ctrl => ctrl.open(options));
  }
  function openCatalog() {
    return invokeLazy(readingTools, ensureReadingTools, ctrl => ctrl.openCatalog());
  }
  function toggleAutoScroll() {
    return toggleLazy('readingTools', readingTools, ensureReadingTools, ctrl => ctrl.toggleAutoScroll());
  }
  function openContextLimit(options) {
    return invokeLazy(contextFloorLimit, ensureContextFloorLimit, ctrl => ctrl.open(options));
  }
  function openGamesFloat(tabId) {
    return invokeLazy(gamesFloat, ensureGamesFloat, ctrl => ctrl.open?.(tabId));
  }
  function toggleGamesFloat() {
    return toggleLazy('gamesFloat', gamesFloat, ensureGamesFloat, ctrl => ctrl.toggle());
  }
  function openMusicFloat() {
    return invokeLazy(
      musicFloat ? { musicEngine, musicFloat } : null,
      ensureMusicSubsystem,
      sub => sub?.musicFloat?.open?.(),
    );
  }
  function toggleMusicFloat() {
    return toggleLazy(
      'musicSubsystem',
      musicFloat ? { musicEngine, musicFloat } : null,
      ensureMusicSubsystem,
      sub => sub?.musicFloat?.toggle?.(),
    );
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
      onOpenSettings: () => {
        void openSettings();
      },
      onToggleShell: toggleShell,
      onHomeStateChange: () => {
        tapImmersive?.refresh();
        topbar?.refresh();
      },
    });

    toastSwipeDismiss = installToastSwipeDismiss({
      doc: globalThis.document,
      win: globalThis.window,
      isEnabled: () => Boolean(enabled && !isSafeModeRequested(globalThis) && store.get().shellEnabled),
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

    atmosphere = createAtmosphere({
      getContext,
      store,
      isHomeCloaked: () => homeCloak.isHomeCloaked(),
      onOpenCatalog: () => {
        void openCatalog();
      },
      onOpenContextLimit: () => {
        void openContextLimit();
      },
      onOpenChatArchive: () => {
        void openChatArchive();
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
        void openSettings(tabId);
      },
      onOpenVersion: () => {
        readerDock?.close();
        apiDock?.close();
        presetDock?.close();
        charWorldDock?.close();
        void openSettings('version');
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

    rootScrollGuard = createRootScrollGuard({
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
      onCollectStyledFloor: mesEl => {
        return ensureReadingTools().then(ctrl => ctrl?.collectStyledFloorFromDom?.(mesEl));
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
        void openSettings();
      },
      onToggleCharWorldDock: () => {
        void toggleCharWorldDock();
      },
      onOpenCharWorldTab: (tab, opts) => {
        void openCharWorldDock(tab, opts);
      },
      onCloseCharWorldDock: () => charWorldDock?.close(),
      getCharWorldActiveTab: () => charWorldDock?.getActiveTab?.() || 'char',
      isCharWorldDockOpen: () => Boolean(charWorldDock?.isOpen()),
      onTogglePresetDock: () => {
        void togglePresetDock();
      },
      isPresetDockOpen: () => Boolean(presetDock?.isOpen()),
      onToggleApiDock: () => {
        void toggleApiDock();
      },
      isApiDockOpen: () => Boolean(apiDock?.isOpen()),
      onToggleReaderDock: (initialTab = '') => {
        void toggleReaderDock(initialTab);
      },
      isReaderDockOpen: () => Boolean(readerDock?.isOpen()),
      onToggleGamesFloat: () => {
        void toggleGamesFloat();
      },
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
        const res = runDayNightSync({ force: false, silentToast: true });
        if (res?.reason === 'already_in_period') {
          // 切回前台时顺手做一次幂等背景视觉校对：若之前在 iOS TT 异步竞态下丢了配套壁纸，立刻补齐
          syncThemeCompanionsForActiveTheme({
            getContext,
            store,
            doc: globalThis.document,
            forceBackground: false,
          });
        }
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
          Boolean(readingTools?.isFloorEditorOpen?.()) ||
          Boolean(readingTools?.isSnapshotViewerOpen?.()) ||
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
          if (readingTools?.isFloorEditorOpen?.()) {
            readingTools.closeFloorEditor();
            return true;
          }
          if (readingTools?.isSnapshotViewerOpen?.()) {
            readingTools.closeSnapshotViewer();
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
    bootGeneration += 1;
    lazyPromises.clear();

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
        syncCompanionBuiltInThemeIfActive();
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
        maybeOpenWelcomeGuideOnFirstBoot(1100);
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
    bootGeneration += 1;
    lazyPromises.clear();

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
    replySoundNotifier?.destroy();
    musicEngine?.destroy();
    composerExpand?.destroy();
    mobileKeyboardGuard?.destroy();
    rootScrollGuard?.destroy();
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
    removeWandFallbackEntries(globalThis.document);
    removePureReaderPill(globalThis.document);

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
    replySoundNotifier = null;
    musicEngine = null;
    composerExpand = null;
    mobileKeyboardGuard = null;
    rootScrollGuard = null;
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
    openSettings: tab => openSettings(tab),
    openWelcomeGuide: () => openWelcomeGuide(),
    openReaderDock: tab => openReaderDock(tab),
    openApiDock: () => openApiDock(),
    openPresetDock: () => openPresetDock(),
    openPresetAssistant: () => openPresetAssistant(),
    openCharWorldDock: (tab, options) => openCharWorldDock(tab, options),
    openWorldBook: bookName => {
      readerDock?.close();
      apiDock?.close();
      presetDock?.close();
      return openCharWorldDock('world', { bookName: String(bookName || '').trim() });
    },
    openCharLibrary: options => openCharLibrary(options),
    openChatArchive: options => openChatArchive(options),
    openThemeStudio: options => openThemeStudio(options),
    openCatalog: () => openCatalog(),
    openContextLimit: options => openContextLimit(options),
    openContextLens,
    toggleAutoScroll: () => toggleAutoScroll(),
    toggleGamesFloat: () => toggleGamesFloat(),
    toggleMusicFloat: () => toggleMusicFloat(),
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
