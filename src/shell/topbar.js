/**
 * ST伴侣 (st-mate) · 对话页极简顶栏控制器
 * - 活跃对话中左侧常驻：‹ 返回键 + [头像 + 角色名（点击打开角色档案与世界书）] + [预设名 ▾]
 * - 右侧常驻 4 个清爽 1.5px 纯色细线图标：插头 (API连接) · 用户 (人设馆) · Aa (页面排版) · 设置 (伴侣设置)
 * - 严守原生保活铁律：绝不对 #top-settings-holder 设 display:none，保障全部原生抽屉正常弹出；
 * - 性能铁律：窄屏（<= 1000px）跳过 #sheld 几何观察器，桌面宽屏采用 rAF 合批读取，杜绝强制同步回流。
 */

import { hasActiveChatSelection, setClassIfChanged, syncRootHtmlMirrorClasses } from '../core/env.js?v=1.1.11';
import {
  isQuietRoomActive,
  isQuietRoomSidebarOpen,
  toggleQuietRoomSidebar,
} from '../core/compat-bridges.js?v=1.0.8';
import { createIconNode, svgMarkup } from '../core/icons.js?v=1.0.8';
import {
  DEFAULT_RP_TOPBAR_RIGHT_ICONS,
  NATIVE_TOPBAR_DRAWER_ITEMS,
} from '../core/schema.js?v=1.0.57';
import {
  primeHostScriptModule,
  readHostOnlineStatus,
} from '../modules/api-backend.js?v=1.0.89';
import {
  closeAllNativeDrawers,
  getCurrentEntityMeta,
  getCurrentPresetMeta,
  getOpenNativeDrawerIds,
  openNativeDrawer,
  returnToHomeScreen,
  toastMessage,
} from './host-actions.js?v=1.0.63';

const PRESET_WATCH_IDS = new Set([
  'main_api',
  'settings_preset_openai',
  'settings_preset_textgenerationwebui',
  'settings_preset_novel',
  'settings_preset',
]);

const SETTINGS_LAUNCHED_DRAWER_IDS = new Set([
  'user-settings-button',
  'extensions-settings-button',
  'backgrounds-button',
  'advanced-formatting-button',
]);

const BUILTIN_TOPBAR_DRAWER_IDS = new Set([
  ...NATIVE_TOPBAR_DRAWER_ITEMS.map(item => item.id),
  'stm-native-reader-button',
  'stm-native-games-button',
]);

const KNOWN_EXTERNAL_TOPBAR_DRAWERS = Object.freeze({
  horae_drawer: {
    label: 'Horae 时光记忆',
    icon: 'memory',
    desc: '打开已安装的第三方顶栏插件「Horae 时光记忆」抽屉面板。',
  },
});

function isNodeExplicitlyHidden(node) {
  if (!node) return true;
  if (node.hidden || node.hasAttribute?.('hidden')) return true;
  if (node.classList?.contains?.('displayNone') || node.classList?.contains?.('hidden')) {
    return true;
  }
  const inlineDisplay = String(node.style?.display || '').trim().toLowerCase();
  if (inlineDisplay === 'none') return true;
  if (node.getAttribute?.('data-stm-native-hidden') === '1') return true;
  return false;
}

/**
 * 检测当前环境是否在 #sheld 顶部存在流式前置头栏：
 * 1) 第三方扩展直接插在 #sheld 顶部 #chat 之前的流式信息栏（如官方 Top Info Bar `#extensionTopBar`）；
 * 2) 美化主题在 #sheld::before 上绘制的流式顶栏装饰头（如《失物招领》的 3番線/通知头）。
 * 命中时，非纯享态下由 #sheld 自身退让顶栏高度并取消 #chat 重复顶距，避免 Top Info Bar / 装饰头被顶栏整条盖住；
 * 若主题已将 #extensionTopBar 设为 position: fixed/absolute（如《观月札记》），则自动放行避免双倍下移。
 */
export function detectSheldTopHeader(doc, win = globalThis.window || globalThis) {
  const sheld = doc?.getElementById?.('sheld');
  if (!sheld || typeof win?.getComputedStyle !== 'function') return false;

  const topInfoBar = doc?.getElementById?.('extensionTopBar');
  if (topInfoBar && topInfoBar.parentElement === sheld) {
    try {
      const barCs = win.getComputedStyle(topInfoBar);
      const barDisp = String(barCs?.display || '').trim().toLowerCase();
      const barPos = String(barCs?.position || 'static').trim().toLowerCase();
      if (barDisp && barDisp !== 'none' && barPos !== 'fixed' && barPos !== 'absolute') {
        return true;
      }
    } catch {
      // fall through to ::before check
    }
  }

  let cs = null;
  try {
    cs = win.getComputedStyle(sheld, '::before');
  } catch {
    return false;
  }
  if (!cs) return false;
  const content = String(cs.content || '').trim();
  if (!content || content === 'none' || content === 'normal') return false;
  const display = String(cs.display || '').trim().toLowerCase();
  if (!display || display === 'none') return false;
  const pos = String(cs.position || 'static').trim().toLowerCase();
  if (pos === 'fixed' || pos === 'absolute') return false;
  const height = parseFloat(cs.height || '0');
  return Number.isFinite(height) && height >= 16;
}

/**
 * 检测当前美化是否为 Kindle / 电子书 / 拟物机身框类主题（给 #sheld 或 #chat 自身加了圆角外框/上边框/顶部留白）：
 * 命中时伴侣自动退让对 #sheld 的 `top: 0; height: 100dvh` 满屏拉伸，完整保住机身上边框与圆角；
 * 仅读取伴侣自身绝不改写的几何属性（borderRadius / borderTopWidth / marginTop），彻底杜绝震荡循环。
 */
export function detectFramedSheldTheme(doc, win = globalThis.window || globalThis) {
  if (!doc || typeof win?.getComputedStyle !== 'function') return false;
  const parsePx = val => {
    const n = parseFloat(String(val || '0'));
    return Number.isFinite(n) ? n : 0;
  };
  const isVisibleBorder = (widthVal, styleVal) => {
    const st = String(styleVal || '').trim().toLowerCase();
    return Boolean(st && st !== 'none' && st !== 'hidden') && parsePx(widthVal) >= 1;
  };

  const sheld = doc.getElementById?.('sheld');
  if (sheld) {
    try {
      const cs = win.getComputedStyle(sheld);
      if (cs) {
        const rtl = parsePx(cs.borderTopLeftRadius);
        const rtr = parsePx(cs.borderTopRightRadius);
        if (rtl >= 6 && rtr >= 6) return true;
        if (isVisibleBorder(cs.borderTopWidth, cs.borderTopStyle)) return true;
        if (parsePx(cs.marginTop) >= 8) return true;
      }
    } catch {
      // ignore
    }
  }

  const chat = doc.getElementById?.('chat');
  if (chat) {
    try {
      const cs = win.getComputedStyle(chat);
      if (cs) {
        const rtl = parsePx(cs.borderTopLeftRadius);
        const rtr = parsePx(cs.borderTopRightRadius);
        const hasTopBorder = isVisibleBorder(cs.borderTopWidth, cs.borderTopStyle);
        const hasSideBorder =
          isVisibleBorder(cs.borderLeftWidth, cs.borderLeftStyle) &&
          isVisibleBorder(cs.borderRightWidth, cs.borderRightStyle);
        const boxShadow = String(cs.boxShadow || '').trim().toLowerCase();
        const hasBoxShadow = Boolean(boxShadow && boxShadow !== 'none');
        if (rtl >= 8 && rtr >= 8 && (hasTopBorder || hasSideBorder || hasBoxShadow)) {
          return true;
        }
      }
    } catch {
      // ignore
    }
  }

  return false;
}

/**
 * 发现第三方扩展直接挂载到 `#top-settings-holder` 的标准 `.drawer` 抽屉（如 Horae 时光记忆 `#horae_drawer`），
 * 以便在「伴侣顶栏」模式及「原生与设置」里自动透传清爽入口，不因切换布局而消失。
 */
export function discoverExternalTopbarDrawers(doc = globalThis.document) {
  const holder = doc?.getElementById?.('top-settings-holder');
  if (!holder || typeof holder.querySelectorAll !== 'function') return [];
  const results = [];
  const seen = new Set();
  for (const drawer of holder.querySelectorAll(':scope > .drawer')) {
    const id = String(drawer?.id || '').trim();
    if (!id || seen.has(id) || BUILTIN_TOPBAR_DRAWER_IDS.has(id)) continue;
    const toggle = drawer.querySelector?.(':scope > .drawer-toggle');
    const content = drawer.querySelector?.(':scope > .drawer-content');
    if (!toggle || !content) continue;
    if (isNodeExplicitlyHidden(drawer) || isNodeExplicitlyHidden(toggle)) continue;
    seen.add(id);

    const known = KNOWN_EXTERNAL_TOPBAR_DRAWERS[id];
    const iconEl = toggle.querySelector?.('.drawer-icon') || toggle;
    const rawTitle = String(
      iconEl?.getAttribute?.('title') ||
        iconEl?.title ||
        toggle?.getAttribute?.('title') ||
        toggle?.title ||
        drawer?.getAttribute?.('title') ||
        drawer?.getAttribute?.('aria-label') ||
        '',
    ).trim();
    const label = known?.label || rawTitle || id;
    const icon = known?.icon || 'layers';
    const desc =
      known?.desc || `打开第三方顶栏插件「${label}」的抽屉面板（由 SillyTavern 伴侣自动透传适配）。`;
    results.push({ id, label, icon, desc });
  }
  return results;
}

/**
 * 根据伴侣顶栏实际可用宽度与右侧工具图标占用宽度，计算左侧「角色名 + 预设」的四档自适应展示态：
 * - 宽屏充裕（对话态 >= 280px / 大厅态 >= 220px）：自动解除 7 字短名截断，在顶栏内将预设名完整展开（超长由 CSS 优雅省略）；
 * - 标准手机余量（168px ~ 279px）：角色名与 7 字紧凑预设名同排展示；
 * - 轻度拥挤（118px ~ 167px）：预设先优雅收成细线小图标，把宽度让给角色名防截断成单字；
 * - 高度拥挤（< 118px）：角色卡收成圆形头像小图标、预设保持细线小图标，告别「t / E...」挤压割裂感；
 * - 极端满载（< 74px，如 360px 窄屏同时开启 8~10 个图标）：微缩按钮尺寸与缝隙防右侧溢出。
 */
export function computeRpTopbarCompactState({
  barWidth = 0,
  rightWidth = 0,
  fixedLeftWidth = 0,
  showIdentity = true,
} = {}) {
  const total = Number(barWidth) || 0;
  if (total <= 0) {
    return {
      compactIdentity: false,
      compactPreset: false,
      widePreset: false,
      crowded: false,
      availableLeft: 0,
    };
  }
  const availableLeft = Math.max(
    0,
    Math.round(total - (Number(rightWidth) || 0) - (Number(fixedLeftWidth) || 0) - 24),
  );
  if (!showIdentity) {
    return {
      compactIdentity: false,
      compactPreset: availableLeft < 78,
      widePreset: availableLeft >= 220,
      crowded: availableLeft < 40,
      availableLeft,
    };
  }
  return {
    compactIdentity: availableLeft < 118,
    compactPreset: availableLeft < 168,
    widePreset: availableLeft >= 280,
    crowded: availableLeft < 74,
    availableLeft,
  };
}

export function createTopbar({
  getContext,
  store,
  moduleBridge,
  onOpenSettings,
  onToggleCharWorldDock,
  onOpenCharWorldTab,
  onCloseCharWorldDock,
  getCharWorldActiveTab,
  isCharWorldDockOpen,
  onTogglePresetDock,
  isPresetDockOpen,
  onToggleApiDock,
  isApiDockOpen,
  onToggleReaderDock,
  isReaderDockOpen,
  onToggleGamesFloat,
  isGamesFloatOpen,
  onNativeDrawerOpened,
  onNativeDrawerStateChange,
  onExitPureReading,
  isExtraOverlayOpen,
  onCollapseHomeTopbar,
  onHomeTopbarPeekChange,
  onNativePresetDrawerOpened,
}) {
  let rootEl = null;
  let backBtn = null;
  let btnHomeCollapse = null;
  let identityBtn = null;
  let btnWorld = null;
  let avatarImg = null;
  let nameSpan = null;
  let presetBtn = null;
  let presetTextSpan = null;
  let btnQuietSide = null;
  let btnGames = null;
  let btnApi = null;
  let btnApiAlert = null;
  let btnRightWorld = null;
  let btnPersona = null;
  let btnReader = null;
  let btnExtensions = null;
  let btnUserSettings = null;
  let btnBackgrounds = null;
  let btnFormat = null;
  let extDrawersWrap = null;
  let extDrawerButtons = new Map();
  let lastExtDrawerSig = '';
  let btnSettings = null;
  let drawerObserver = null;
  let holderChildrenObserver = null;
  let extDrawerAttrObserver = null;
  let observedDrawerContents = new WeakSet();
  let observedExtDrawers = new WeakSet();
  let presetSelectObserver = null;
  let apiOnlineObserver = null;
  let bodyCompatObserver = null;
  let topBarResizeObserver = null;
  let sheldResizeObserver = null;
  let sheldAttrObserver = null;
  let sheldChildrenObserver = null;
  let boundsRaf = 0;
  let desktopBoundsActive = false;
  let boundHolder = null;
  let lastCharDrawerId = 'rightNavHolder';
  let lastHadOpenNativeDrawer = false;
  let lastAiConfigDrawerOpen = false;
  let lastNativeDrawerOpenAt = 0;
  let homeTopbarPeek = false;
  let lastPeekOpenedAt = 0;
  let lastChatNonTopScrollAt = 0;
  let pullGesture = null;
  let topbarSwipeStart = null;
  let homeListenersDoc = null;

  function syncRpTopbarCompactLayout({ barWidthOverride = 0 } = {}) {
    if (!rootEl || rootEl.hidden || rootEl.dataset?.mode !== 'rp') return;
    const win = globalThis.window || globalThis;
    const innerEl = rootEl.querySelector?.('.stm-topbar-inner') || rootEl;
    const rightEl = rootEl.querySelector?.('.stm-topbar-right') || null;
    const winW = Math.round(Number(win?.innerWidth || 0));
    const overrideW = Math.round(Number(barWidthOverride || 0));
    const rectW =
      overrideW > 0
        ? overrideW
        : typeof innerEl?.getBoundingClientRect === 'function'
          ? Number(innerEl.getBoundingClientRect()?.width || 0)
          : 0;
    let barWidth = Math.round(
      rectW > 0
        ? rectW
        : Number(innerEl?.clientWidth || rootEl.clientWidth || winW || 0),
    );
    if (winW > 0 && winW <= 1000 && (barWidth <= 0 || barWidth > winW)) {
      barWidth = winW;
    }
    if (barWidth <= 0) return;

    const baseBtnW = barWidth <= 420 ? 32 : 36;
    const btnGap = 2;

    let visibleRightCount = 0;
    if (rightEl?.children) {
      for (const ch of Array.from(rightEl.children)) {
        if (!ch || ch.hidden) continue;
        if (ch === extDrawersWrap) {
          for (const extBtn of Array.from(ch.children || [])) {
            if (extBtn && !extBtn.hidden) visibleRightCount += 1;
          }
        } else {
          visibleRightCount += 1;
        }
      }
    }

    let visibleFixedLeftCount = 0;
    for (const fixedBtn of [backBtn, btnHomeCollapse, btnWorld]) {
      if (fixedBtn && !fixedBtn.hidden) visibleFixedLeftCount += 1;
    }

    const wasCrowded = rootEl.dataset?.crowded === '1';
    const estimatedRightW =
      visibleRightCount > 0 ? visibleRightCount * baseBtnW + (visibleRightCount - 1) * btnGap : 0;
    const measuredRightW =
      !wasCrowded && Number(rightEl?.offsetWidth || 0) > 0 ? Number(rightEl.offsetWidth) : 0;
    const effectiveRightW = Math.max(estimatedRightW, measuredRightW);
    const fixedLeftWidth =
      visibleFixedLeftCount > 0
        ? visibleFixedLeftCount * baseBtnW + (visibleFixedLeftCount - 1) * btnGap
        : 0;
    const showIdentity = Boolean(identityBtn && !identityBtn.hidden);

    const state = computeRpTopbarCompactState({
      barWidth,
      rightWidth: effectiveRightW,
      fixedLeftWidth,
      showIdentity,
    });

    const nextIdentity = state.compactIdentity ? '1' : '0';
    const nextPreset = state.compactPreset ? '1' : '0';
    const nextWidePreset = state.widePreset ? '1' : '0';
    const nextCrowded = state.crowded ? '1' : '0';
    if (rootEl.dataset.compactIdentity !== nextIdentity) {
      rootEl.dataset.compactIdentity = nextIdentity;
    }
    if (rootEl.dataset.compactPreset !== nextPreset) {
      rootEl.dataset.compactPreset = nextPreset;
    }
    const widePresetChanged = rootEl.dataset.widePreset !== nextWidePreset;
    if (widePresetChanged) {
      rootEl.dataset.widePreset = nextWidePreset;
    }
    if (rootEl.dataset.crowded !== nextCrowded) {
      rootEl.dataset.crowded = nextCrowded;
    }
    if (widePresetChanged) {
      syncPresetBadge();
    }
  }

  function applySheldBoundsNow() {
    boundsRaf = 0;
    const doc = globalThis.document;
    if (!doc) return;

    const current = store.get();
    if (current.shellEnabled && current.topbarMode === 'native') {
      syncNativeBarOffsetNow(doc);
    }

    if (!rootEl || rootEl.hidden) return;
    const win = globalThis.window || globalThis;

    const isNarrow = typeof win.innerWidth === 'number' && win.innerWidth <= 1000;
    if (isNarrow) {
      if (desktopBoundsActive) {
        desktopBoundsActive = false;
        sheldResizeObserver?.disconnect();
        sheldAttrObserver?.disconnect();
        sheldResizeObserver = null;
        sheldAttrObserver = null;
        rootEl.style.removeProperty('--stm-sheld-left');
        rootEl.style.removeProperty('--stm-sheld-right');
        rootEl.style.removeProperty('--stm-sheld-width');
        rootEl.style.removeProperty('--stm-sheld-margin');
      }
      syncRpTopbarCompactLayout();
      return;
    }

    ensureDesktopSheldObservers(doc);
    let sheldInnerWidth = 0;
    const sheld = doc.getElementById('sheld');
    if (sheld && typeof sheld.getBoundingClientRect === 'function') {
      const rect = sheld.getBoundingClientRect();
      if (rect && rect.width > 0) {
        const w = Math.round(rect.width);
        rootEl.style.setProperty('--stm-sheld-left', `${Math.round(rect.left)}px`);
        rootEl.style.setProperty('--stm-sheld-right', 'auto');
        rootEl.style.setProperty('--stm-sheld-width', `${w}px`);
        rootEl.style.setProperty('--stm-sheld-margin', '0');
        sheldInnerWidth = Math.max(0, w - 16);
      }
    }
    syncRpTopbarCompactLayout({ barWidthOverride: sheldInnerWidth });
  }

  let lastResizeViewportWidth = 0;

  function onWindowResize() {
    const curW = Number(globalThis.innerWidth || 0) || 0;
    const ua = String(globalThis.navigator?.userAgent || '');
    const isMobileLike = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    if (isMobileLike && lastResizeViewportWidth > 0 && curW > 0 && Math.abs(curW - lastResizeViewportWidth) < 12) {
      return;
    }
    if (curW > 0) lastResizeViewportWidth = curW;
    scheduleSheldBounds();
  }

  function scheduleSheldBounds() {
    if (boundsRaf) return;
    const req = globalThis.requestAnimationFrame || (fn => setTimeout(fn, 16));
    boundsRaf = req(applySheldBoundsNow);
  }

  function ensureDesktopSheldObservers(doc) {
    if (desktopBoundsActive) return;
    const sheld = doc?.getElementById('sheld');
    if (!sheld) return;
    desktopBoundsActive = true;

    if (typeof globalThis.ResizeObserver === 'function') {
      sheldResizeObserver = new globalThis.ResizeObserver(scheduleSheldBounds);
      sheldResizeObserver.observe(sheld);
    }
    if (typeof globalThis.MutationObserver === 'function') {
      sheldAttrObserver = new globalThis.MutationObserver(scheduleSheldBounds);
      sheldAttrObserver.observe(sheld, { attributes: true, attributeFilter: ['style', 'class'] });
    }
  }

  function makeIconBtn(iconName, label, onClick) {
    const doc = globalThis.document;
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'stm-topbar-btn';
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.innerHTML = svgMarkup(iconName);
    btn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      onExitPureReading?.();
      onClick(event);
    });
    return btn;
  }

  function toggleDirectNativeDrawer(drawerId) {
    const openIds = getOpenNativeDrawerIds();
    if (openIds.includes(drawerId)) {
      closeAllNativeDrawers();
      syncActiveDrawerHighlights();
      return;
    }
    onNativeDrawerOpened?.();
    openNativeDrawer(drawerId, { toggleIfOpen: false, getContext });
  }

  function isDrawerOwnedBySettingsBtn(drawerId) {
    if (!SETTINGS_LAUNCHED_DRAWER_IDS.has(drawerId)) return false;
    if (drawerId === 'extensions-settings-button' && btnExtensions && !btnExtensions.hidden) {
      return false;
    }
    if (drawerId === 'user-settings-button' && btnUserSettings && !btnUserSettings.hidden) {
      return false;
    }
    if (drawerId === 'backgrounds-button' && btnBackgrounds && !btnBackgrounds.hidden) {
      return false;
    }
    if (drawerId === 'advanced-formatting-button' && btnFormat && !btnFormat.hidden) {
      return false;
    }
    return true;
  }

  function handlePresetClick() {
    const current = store.get();
    if (typeof onTogglePresetDock === 'function' && current.shellEnabled && current.modules.presets) {
      closeAllNativeDrawers();
      onTogglePresetDock();
      return;
    }
    onNativeDrawerOpened?.();
    const openIds = getOpenNativeDrawerIds();
    if (openIds.includes('ai-config-button')) {
      closeAllNativeDrawers();
      return;
    }
    openNativeDrawer('ai-config-button', { toggleIfOpen: false, getContext });
  }

  function handleApiClick() {
    const current = store.get();
    if (typeof onToggleApiDock === 'function' && current.shellEnabled && current.modules.api !== false) {
      closeAllNativeDrawers();
      onToggleApiDock();
      return;
    }
    onNativeDrawerOpened?.();
    const openIds = getOpenNativeDrawerIds();
    if (openIds.includes('sys-settings-button')) {
      closeAllNativeDrawers();
      return;
    }
    openNativeDrawer('sys-settings-button', { toggleIfOpen: false, getContext });
  }

  function setInlineImportant(node, prop, keyVal, keyPrio, value) {
    if (!node?.style) return;
    if (node.dataset && !Object.prototype.hasOwnProperty.call(node.dataset, keyVal)) {
      node.dataset[keyVal] = node.style.getPropertyValue?.(prop) || '';
      node.dataset[keyPrio] = node.style.getPropertyPriority?.(prop) || '';
    }
    if (typeof node.style.setProperty === 'function') {
      node.style.setProperty(prop, value, 'important');
    } else {
      node.style[prop] = value;
    }
  }

  function restoreInlineProp(node, prop, keyVal, keyPrio) {
    if (!node?.style || !node.dataset || !Object.prototype.hasOwnProperty.call(node.dataset, keyVal)) {
      return;
    }
    const origVal = node.dataset[keyVal] || '';
    const origPrio = node.dataset[keyPrio] || '';
    if (typeof node.style.removeProperty === 'function') {
      node.style.removeProperty(prop);
      if (origVal) {
        node.style.setProperty(prop, origVal, origPrio || undefined);
      }
    } else {
      node.style[prop] = origVal;
    }
    delete node.dataset[keyVal];
    delete node.dataset[keyPrio];
  }

  function syncOpenDrawerGeometry(doc, shouldLock) {
    const holder = doc?.getElementById?.('top-settings-holder');
    if (!holder || typeof holder.querySelectorAll !== 'function') return;

    const win = globalThis.window || globalThis;
    const isNarrow = typeof win.innerWidth === 'number' && win.innerWidth <= 1000;
    const movingDesktop = Boolean(!isNarrow && doc.body?.classList?.contains?.('movingUI'));
    const personaBlockTakeover = Boolean(
      doc.getElementById?.('persona-management-block')?.classList?.contains?.('ytps-takeover'),
    );

    for (const content of holder.querySelectorAll(':scope > .drawer > .drawer-content')) {
      if (!content?.style) continue;
      const isPersonaTakeover =
        content.id === 'PersonaManagement' &&
        (Boolean(content.classList?.contains?.('ytps-drawer-takeover')) || personaBlockTakeover);
      const isOpen = Boolean(
        content.classList?.contains?.('openDrawer') && !content.classList?.contains?.('pinnedOpen'),
      );
      const manuallyDraggedOnDesktop = Boolean(
        movingDesktop && content.getAttribute?.('data-dragged') === 'true',
      );
      const lockThis = Boolean(
        shouldLock &&
          (isOpen || isPersonaTakeover) &&
          (!movingDesktop || (isPersonaTakeover && !manuallyDraggedOnDesktop)),
      );

      if (lockThis) {
        setInlineImportant(content, 'top', 'stmOrigTop', 'stmOrigTopPrio', 'var(--stm-drawer-top)');
        setInlineImportant(content, 'margin-top', 'stmOrigMarginTop', 'stmOrigMarginTopPrio', '0px');
        setInlineImportant(content, 'transform', 'stmOrigTransform', 'stmOrigTransformPrio', 'none');
      } else {
        restoreInlineProp(content, 'top', 'stmOrigTop', 'stmOrigTopPrio');
        restoreInlineProp(content, 'margin-top', 'stmOrigMarginTop', 'stmOrigMarginTopPrio');
        restoreInlineProp(content, 'transform', 'stmOrigTransform', 'stmOrigTransformPrio');
      }
    }
  }

  function syncPersonaTakeoverChrome(doc, shouldSuppress) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    const ws = doc.getElementById?.('yt-persona-native-workspace');
    const wsActive = Boolean(
      shouldSuppress &&
        ws &&
        !ws.hidden &&
        !ws.hasAttribute?.('hidden') &&
        doc.getElementById?.('persona-management-block')?.classList?.contains?.('ytps-takeover'),
    );
    const targets = doc.querySelectorAll(
      '#PersonaManagement .user_stats_button, #PersonaManagement #personas_backup, #PersonaManagement #personas_restore, #PersonaManagement > .flex-container:first-child > .flex-container:first-child',
    );
    for (const node of targets) {
      if (!node?.style) continue;
      if (wsActive) {
        if (node.dataset && !Object.prototype.hasOwnProperty.call(node.dataset, 'stmOrigDisplay')) {
          node.dataset.stmOrigDisplay = node.style.getPropertyValue?.('display') || node.style.display || '';
        }
        if (typeof node.style.setProperty === 'function') {
          node.style.setProperty('display', 'none', 'important');
        } else {
          node.style.display = 'none';
        }
      } else if (node.dataset && Object.prototype.hasOwnProperty.call(node.dataset, 'stmOrigDisplay')) {
        const orig = node.dataset.stmOrigDisplay || '';
        if (typeof node.style.removeProperty === 'function') {
          node.style.removeProperty('display');
          if (orig) node.style.display = orig;
        } else {
          node.style.display = orig;
        }
        delete node.dataset.stmOrigDisplay;
      }
    }
    syncOpenDrawerGeometry(doc, Boolean(shouldSuppress));
  }

  function openPersonaStudio({ toggleIfAlreadyOpen = true } = {}) {
    onNativeDrawerOpened?.();
    const openIds = getOpenNativeDrawerIds();
    if (openIds.includes('persona-management-button')) {
      if (toggleIfAlreadyOpen) {
        closeAllNativeDrawers();
        return;
      }
    }

    const opened =
      openIds.includes('persona-management-button') ||
      openNativeDrawer('persona-management-button', { toggleIfOpen: false, getContext });
    const settings = store.get();
    if (opened && settings.modules.persona) {
      const handle = moduleBridge.getRegisteredHandle('yantai-persona-studio');
      if (handle && typeof handle.open === 'function') {
        void Promise.resolve(handle.open({ ensureNative: false, tab: 'current' }))
          .then(() => {
            syncPersonaTakeoverChrome(globalThis.document, true);
          })
          .catch(err => {
            console.warn('[ST伴侣] 唤醒人设馆工作区异常:', err);
          });
      }
      setTimeout(() => {
        syncPersonaTakeoverChrome(globalThis.document, Boolean(store.get().shellEnabled && store.get().modules.persona));
      }, 20);
    }
  }

  function handlePersonaClick() {
    openPersonaStudio({ toggleIfAlreadyOpen: true });
  }

  function handleCharWorldClick() {
    const current = store.get();
    const charEnabled = Boolean(current.modules.charCard ?? current.modules.charWorld);
    if (
      typeof onToggleCharWorldDock === 'function' &&
      current.shellEnabled &&
      charEnabled
    ) {
      closeAllNativeDrawers();
      onToggleCharWorldDock();
      return;
    }
    onNativeDrawerOpened?.();
    const openIds = getOpenNativeDrawerIds();
    if (openIds.includes('rightNavHolder') || openIds.includes('WI-SP-button')) {
      closeAllNativeDrawers();
      return;
    }
    openNativeDrawer(charEnabled ? lastCharDrawerId : 'rightNavHolder', { toggleIfOpen: false, getContext });
  }

  function handleWorldClick() {
    const current = store.get();
    const worldEnabled = Boolean(current.modules.worldBook ?? current.modules.charWorld);
    if (
      current.shellEnabled &&
      worldEnabled &&
      (typeof onOpenCharWorldTab === 'function' || typeof onToggleCharWorldDock === 'function')
    ) {
      closeAllNativeDrawers();
      const alreadyWorld =
        Boolean(isCharWorldDockOpen?.()) && (getCharWorldActiveTab?.() || 'char') === 'world';
      if (alreadyWorld) {
        if (typeof onCloseCharWorldDock === 'function') onCloseCharWorldDock();
        else onToggleCharWorldDock?.();
      } else if (typeof onOpenCharWorldTab === 'function') {
        onOpenCharWorldTab('world');
      } else {
        onToggleCharWorldDock?.();
      }
      syncActiveDrawerHighlights();
      return;
    }
    onNativeDrawerOpened?.();
    const openIds = getOpenNativeDrawerIds();
    if (openIds.includes('WI-SP-button')) {
      closeAllNativeDrawers();
      return;
    }
    openNativeDrawer('WI-SP-button', { toggleIfOpen: false, getContext });
  }

  function isTargetInsideProtectedSurface(target) {
    const el = target && typeof target.closest === 'function' ? target : target?.parentElement;
    if (!el || typeof el.closest !== 'function') return false;
    return Boolean(
      el.closest(
        'input, textarea, select, [contenteditable="true"], .stm-dock, .stm-dialog, .stm-dialog-backdrop, .stm-modal-backdrop, .stm-charlib-backdrop, .stm-theme-studio-backdrop, .stm-archive-backdrop, .stm-float-popover, .stm-topbar, .drawer-content, .jd-modal, .jd-pop, .jd-sheet, .popup, dialog',
      ),
    );
  }

  function canPeekHomeTopbar(doc = globalThis.document) {
    if (!doc?.body) return false;
    const current = store.get();
    if (!current?.shellEnabled || current.topbarMode === 'native') return false;
    if (hasActiveChatSelection(getContext?.())) return false;
    return Boolean(doc.body.classList?.contains?.('stm-home-cloak'));
  }

  function isAnyLobbyPanelOpen(doc = globalThis.document) {
    if (getOpenNativeDrawerIds().length > 0) return true;
    if (
      Boolean(isCharWorldDockOpen?.()) ||
      Boolean(isPresetDockOpen?.()) ||
      Boolean(isApiDockOpen?.()) ||
      Boolean(isReaderDockOpen?.()) ||
      Boolean(isGamesFloatOpen?.()) ||
      Boolean(isExtraOverlayOpen?.())
    ) {
      return true;
    }
    if (
      doc?.querySelector?.(
        '.stm-dialog-backdrop.is-open, .stm-modal-backdrop.is-open, .stm-charlib-backdrop.is-open, .stm-theme-studio-backdrop.is-open, .stm-archive-backdrop.is-open, .stm-dock.is-open, .jd-modal.is-open, .jd-sheet.is-open, dialog[open]',
      )
    ) {
      return true;
    }
    return false;
  }

  function resetPullVisual() {
    pullGesture = null;
  }

  function syncHomeTopbarPeekUi(doc = globalThis.document) {
    if (!doc?.body) return;
    const eligible = canPeekHomeTopbar(doc);
    if (!eligible && homeTopbarPeek) {
      homeTopbarPeek = false;
      resetPullVisual();
    }
    const activePeek = Boolean(eligible && homeTopbarPeek);
    setBodyClassIfChanged(doc, 'stm-home-topbar-peek', activePeek);
    if (btnHomeCollapse) {
      const hasOpenDrawer = getOpenNativeDrawerIds().length > 0;
      btnHomeCollapse.hidden = !(activePeek && !hasOpenDrawer);
    }
  }

  function setHomeTopbarPeek(next, { closePanels = false } = {}) {
    const doc = globalThis.document;
    const want = Boolean(next) && canPeekHomeTopbar(doc);
    if (!want && closePanels) {
      closeAllNativeDrawers();
      onCollapseHomeTopbar?.();
    }
    const changed = homeTopbarPeek !== want;
    homeTopbarPeek = want;
    if (want) {
      lastPeekOpenedAt = Date.now();
    }
    resetPullVisual();
    syncHomeTopbarPeekUi(doc);
    if (changed) {
      applySheldBoundsNow();
      if (want) {
        syncPresetBadge(getContext?.());
        syncApiOnlineBadge(doc);
      }
      syncActiveDrawerHighlights();
      onHomeTopbarPeekChange?.(homeTopbarPeek);
    }
    return homeTopbarPeek;
  }

  function onHomeTouchStart(event) {
    const doc = globalThis.document;
    if (!canPeekHomeTopbar(doc) || homeTopbarPeek || isAnyLobbyPanelOpen(doc)) {
      resetPullVisual();
      return;
    }
    if (event?.touches && event.touches.length !== 1) {
      resetPullVisual();
      return;
    }
    const touch = event?.touches?.[0];
    if (!touch) return;
    const target = event.target;
    if (isTargetInsideProtectedSurface(target)) return;
    const chat = doc.getElementById?.('chat');
    const sheld = doc.getElementById?.('sheld');
    const inLobbySurface = Boolean(
      (chat && (target === chat || chat.contains?.(target))) ||
        (sheld && (target === sheld || sheld.contains?.(target))),
    );
    if (!inLobbySurface) return;
    if ((chat?.scrollTop || 0) > 2) return;
    pullGesture = {
      startX: Number(touch.clientX) || 0,
      startY: Number(touch.clientY) || 0,
      active: true,
    };
  }

  function onHomeTouchMove(event) {
    if (!pullGesture?.active) return;
    const doc = globalThis.document;
    if (!canPeekHomeTopbar(doc) || homeTopbarPeek || isAnyLobbyPanelOpen(doc)) {
      resetPullVisual();
      return;
    }
    if (event?.touches && event.touches.length !== 1) {
      resetPullVisual();
      return;
    }
    const touch = event?.touches?.[0];
    if (!touch) return;
    const dx = (Number(touch.clientX) || 0) - pullGesture.startX;
    const dy = (Number(touch.clientY) || 0) - pullGesture.startY;
    if (dy < -6) {
      resetPullVisual();
      return;
    }
    const chat = doc?.getElementById?.('chat');
    if ((chat?.scrollTop || 0) > 2) {
      resetPullVisual();
      return;
    }
    if (dy >= 38 && dy > Math.abs(dx) * 1.35) {
      setHomeTopbarPeek(true);
    }
  }

  function onHomeTouchEnd() {
    resetPullVisual();
  }

  function onHomeWheel(event) {
    if (event?.ctrlKey || event?.metaKey) return;
    const doc = globalThis.document;
    if (!canPeekHomeTopbar(doc) || isAnyLobbyPanelOpen(doc)) return;
    if (isTargetInsideProtectedSurface(event?.target)) return;
    const deltaY = Number(event?.deltaY) || 0;
    const chat = doc.getElementById?.('chat');
    const chatScrollTop = chat?.scrollTop || 0;
    if (!homeTopbarPeek) {
      if (deltaY < -18 && chatScrollTop <= 2 && Date.now() - lastChatNonTopScrollAt >= 320) {
        const target = event?.target;
        const sheld = doc.getElementById?.('sheld');
        const inLobbySurface = Boolean(
          (chat && (target === chat || chat.contains?.(target))) ||
            (sheld && (target === sheld || sheld.contains?.(target))),
        );
        if (inLobbySurface) {
          setHomeTopbarPeek(true);
        }
      }
      return;
    }
    if (deltaY > 24) {
      setHomeTopbarPeek(false);
    }
  }

  function onHomeScrollCapture(event) {
    const target = event?.target;
    if (!target || target.id !== 'chat') return;
    const st = target.scrollTop || 0;
    if (st > 2) {
      lastChatNonTopScrollAt = Date.now();
    }
    if (homeTopbarPeek && st > 24 && !isAnyLobbyPanelOpen(globalThis.document)) {
      setHomeTopbarPeek(false);
    }
  }

  function onHomeOutsidePointerDown(event) {
    if (!homeTopbarPeek) return;
    if (Date.now() - lastPeekOpenedAt < 200) return;
    const doc = globalThis.document;
    if (isAnyLobbyPanelOpen(doc)) return;
    const target = event?.target;
    if (rootEl && (target === rootEl || rootEl.contains?.(target))) return;
    const el = target && typeof target.closest === 'function' ? target : target?.parentElement;
    if (
      el?.closest?.(
        '.stm-dock, .stm-float-capsule, .stm-float-popover, .stm-dialog, .stm-dialog-backdrop, .stm-modal-backdrop, .drawer-content',
      )
    ) {
      return;
    }
    setHomeTopbarPeek(false);
  }

  function onHomeKeyDown(event) {
    if (event?.key !== 'Escape') return;
    if (!homeTopbarPeek) return;
    if (isAnyLobbyPanelOpen(globalThis.document)) return;
    setHomeTopbarPeek(false);
  }

  function bindHomePeekListeners(doc) {
    if (!doc || homeListenersDoc === doc) return;
    unbindHomePeekListeners();
    homeListenersDoc = doc;
    doc.addEventListener?.('touchstart', onHomeTouchStart, { passive: true });
    doc.addEventListener?.('touchmove', onHomeTouchMove, { passive: true });
    doc.addEventListener?.('touchend', onHomeTouchEnd, { passive: true });
    doc.addEventListener?.('touchcancel', onHomeTouchEnd, { passive: true });
    doc.addEventListener?.('wheel', onHomeWheel, { passive: true });
    doc.addEventListener?.('scroll', onHomeScrollCapture, { capture: true, passive: true });
    doc.addEventListener?.('pointerdown', onHomeOutsidePointerDown, { passive: true });
    doc.addEventListener?.('keydown', onHomeKeyDown);
  }

  function unbindHomePeekListeners() {
    if (!homeListenersDoc) return;
    const doc = homeListenersDoc;
    homeListenersDoc = null;
    doc.removeEventListener?.('touchstart', onHomeTouchStart);
    doc.removeEventListener?.('touchmove', onHomeTouchMove);
    doc.removeEventListener?.('touchend', onHomeTouchEnd);
    doc.removeEventListener?.('touchcancel', onHomeTouchEnd);
    doc.removeEventListener?.('wheel', onHomeWheel);
    doc.removeEventListener?.('scroll', onHomeScrollCapture, true);
    doc.removeEventListener?.('pointerdown', onHomeOutsidePointerDown);
    doc.removeEventListener?.('keydown', onHomeKeyDown);
  }

  function syncPresetBadge(ctx = getContext?.()) {
    if (!presetBtn || !presetTextSpan) return;
    const presetMeta = getCurrentPresetMeta(ctx);
    const inLobby = rootEl?.dataset?.lobby === '1';
    const isWidePreset = rootEl?.dataset?.widePreset === '1';
    const nextText = inLobby || isWidePreset ? presetMeta.fullName : presetMeta.shortName;
    if (presetTextSpan.textContent !== nextText) {
      presetTextSpan.textContent = nextText;
    }
    const actionHint = store.get().modules.presets ? '点击展开预设馆' : '点击切换预设';
    const tip = `当前对话预设：${presetMeta.fullName}（${actionHint}）`;
    if (presetBtn.title !== tip) {
      presetBtn.title = tip;
      presetBtn.setAttribute('aria-label', tip);
    }
  }

  function onHolderChange(event) {
    const target = event?.target;
    if (target && PRESET_WATCH_IDS.has(target.id)) {
      syncPresetBadge();
    }
  }

  function isStylePaintingBox(cs) {
    if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) {
      return false;
    }
    const bg = String(cs.backgroundColor || '')
      .replace(/\s+/g, '')
      .toLowerCase();
    const hasBgColor =
      Boolean(bg) &&
      bg !== 'transparent' &&
      bg !== 'rgba(0,0,0,0)' &&
      !bg.endsWith(',0)');
    const hasBgImg = Boolean(cs.backgroundImage && cs.backgroundImage !== 'none');
    const hasBorderBottom = parseFloat(cs.borderBottomWidth || '0') > 0;
    const backdrop = String(cs.backdropFilter || cs.webkitBackdropFilter || '')
      .trim()
      .toLowerCase();
    const hasBackdrop = Boolean(backdrop && backdrop !== 'none');
    return hasBgColor || hasBgImg || hasBorderBottom || hasBackdrop;
  }

  function isBarElementPaintingBox(win, node) {
    if (!node || typeof win?.getComputedStyle !== 'function') return false;
    try {
      return isStylePaintingBox(win.getComputedStyle(node));
    } catch {
      return false;
    }
  }

  /**
   * 测量 `#top-bar` / `#top-settings-holder` 上由顶栏美化主题挂载的 `::before` / `::after` 可见装饰底边
   * （如玉桂狗/蕾丝丝带顶栏垂在图标行下方的波浪装饰边），避免下拉工作台顶部按钮被蕾丝垂边遮挡或截断。
   * 仅作用于工作台顶距 `--stm-native-drawer-top`，绝不反向撑高 `--stm-native-bar-height`，彻底杜绝膨胀循环。
   */
  function measureDecoratedPseudoBottom(win, node, nodeBox) {
    if (!node || !nodeBox || typeof win?.getComputedStyle !== 'function') return 0;
    let maxBottom = 0;
    for (const pseudo of ['::before', '::after']) {
      let pcs = null;
      try {
        pcs = win.getComputedStyle(node, pseudo);
      } catch {
        continue;
      }
      if (!pcs) continue;
      const content = String(pcs.content || '').trim().toLowerCase();
      if (!content || content === 'none' || content === 'normal') continue;
      if (!isStylePaintingBox(pcs)) continue;

      const h = parseFloat(pcs.height || '0');
      if (!Number.isFinite(h) || h < 4 || h > 180) continue;

      const pos = String(pcs.position || '').trim().toLowerCase();
      const rawTop = String(pcs.top || '').trim();
      const rawBottom = String(pcs.bottom || '').trim();
      const topPx = /^-?\d+(?:\.\d+)?px$/i.test(rawTop) ? parseFloat(rawTop) : NaN;
      const bottomPx = /^-?\d+(?:\.\d+)?px$/i.test(rawBottom) ? parseFloat(rawBottom) : NaN;

      let pseudoBottom = 0;
      if (pos === 'fixed') {
        if (Number.isFinite(topPx) && topPx >= -20 && topPx <= 180) {
          pseudoBottom = topPx + h;
        }
      } else if (pos === 'absolute') {
        if (Number.isFinite(topPx)) {
          pseudoBottom = nodeBox.top + topPx + h;
        } else if (Number.isFinite(bottomPx)) {
          pseudoBottom = nodeBox.bottom - bottomPx;
        }
      } else {
        pseudoBottom = nodeBox.bottom;
      }

      if (pseudoBottom > nodeBox.top && pseudoBottom <= 220 && pseudoBottom > maxBottom) {
        maxBottom = pseudoBottom;
      }
    }
    return maxBottom;
  }

  function setBodyClassIfChanged(doc, className, active) {
    const changed = setClassIfChanged(doc?.body, className, active);
    if (
      className === 'stm-shell-active' ||
      className === 'stm-native-drawer-open' ||
      className === 'stm-native-home' ||
      className === 'stm-dock-open'
    ) {
      setClassIfChanged(doc?.documentElement, className, active);
    }
    return changed;
  }

  function setRootVarIfChanged(doc, prop, value) {
    const style = doc?.documentElement?.style;
    if (!style) return false;
    const next = String(value);
    if (typeof style.getPropertyValue === 'function' && style.getPropertyValue(prop) === next) {
      return false;
    }
    style.setProperty(prop, next);
    return true;
  }

  function syncSheldTopHeaderClass(doc, active) {
    if (!doc?.body?.classList) return;
    const win = globalThis.window || globalThis;
    const hasHeader = Boolean(active && detectSheldTopHeader(doc, win));
    setBodyClassIfChanged(doc, 'stm-sheld-top-header', hasHeader);
    const hasFramedSheld = Boolean(active && detectFramedSheldTheme(doc, win));
    setBodyClassIfChanged(doc, 'stm-sheld-framed', hasFramedSheld);
  }

  function isStyleHidden(win, node) {
    if (!node || typeof win?.getComputedStyle !== 'function') return false;
    try {
      const cs = win.getComputedStyle(node);
      if (!cs) return false;
      if (cs.display === 'none' || cs.visibility === 'hidden') return true;
      const op = Number(cs.opacity);
      if (Number.isFinite(op) && op === 0) return true;
    } catch {
      // 忽略只读宿主样式异常
    }
    return false;
  }

  function readRectBox(rect) {
    if (!rect || typeof rect !== 'object') return null;
    const top = Number(rect.top || 0);
    const bottom = Number(rect.bottom || 0);
    const height = Number(rect.height || Math.max(0, bottom - top) || 0);
    const hasHoriz =
      rect.left !== undefined || rect.right !== undefined || rect.width !== undefined;
    const left = hasHoriz ? Number(rect.left ?? 0) : NaN;
    const right = hasHoriz
      ? rect.right !== undefined
        ? Number(rect.right)
        : rect.width !== undefined
          ? left + Number(rect.width)
          : NaN
      : NaN;
    const width = hasHoriz
      ? rect.width !== undefined
        ? Number(rect.width)
        : Number.isFinite(right) && Number.isFinite(left)
          ? Math.max(0, right - left)
          : NaN
      : NaN;
    return { top, bottom, height, hasHoriz, left, right, width };
  }

  function isBoxSlidOffscreenHoriz(box, vw) {
    if (!box || !box.hasHoriz) return false;
    const slidLeft =
      Number.isFinite(box.right) &&
      box.right <= 1 &&
      ((Number.isFinite(box.left) && box.left < -1) ||
        (Number.isFinite(box.width) && box.width >= 8));
    const slidRight = vw > 0 && Number.isFinite(box.left) && box.left >= vw - 1;
    return slidLeft || slidRight;
  }

  function isHorizontallyOffscreen(box, vw) {
    if (!box || !box.hasHoriz) return false;
    if (Number.isFinite(box.width) && box.width < 8) return true;
    return isBoxSlidOffscreenHoriz(box, vw);
  }

  function detectVerticalSidebarHolder(win, holder, holderBox, vw) {
    if (!holder) return { isSidebar: false, isHiddenOrOffscreen: false };
    if (isStyleHidden(win, holder)) {
      return { isSidebar: false, isHiddenOrOffscreen: true };
    }
    if (!holderBox) return { isSidebar: false, isHiddenOrOffscreen: false };
    // 侧边栏美化收起时常将整个 #top-settings-holder 通过 left:-260px / translateX(-100%) 移出视口外
    if (isBoxSlidOffscreenHoriz(holderBox, vw)) {
      return { isSidebar: true, isHiddenOrOffscreen: true };
    }
    // 展开态或常驻窄列侧边栏（高度 > 220px 且宽度小于视口 65%）
    if (
      holderBox.height > 220 &&
      vw > 0 &&
      holderBox.hasHoriz &&
      Number.isFinite(holderBox.width) &&
      holderBox.width >= 8 &&
      holderBox.width < vw * 0.65
    ) {
      return { isSidebar: true, isHiddenOrOffscreen: false };
    }
    return { isSidebar: false, isHiddenOrOffscreen: false };
  }

  function measureVisibleNativeToggleBottom(doc, win, holder, holderStateOverride = null) {
    if (!holder?.children) return { bottom: 0, isVerticalStack: false };
    const vw = Number(win?.innerWidth || doc?.documentElement?.clientWidth || 0);
    const vh = Number(win?.innerHeight || doc?.documentElement?.clientHeight || 0);
    const maxTopZone = vh > 0 ? Math.min(220, Math.round(vh * 0.42)) : 220;

    const holderBox =
      typeof holder.getBoundingClientRect === 'function'
        ? readRectBox(holder.getBoundingClientRect())
        : null;
    const holderState =
      holderStateOverride || detectVerticalSidebarHolder(win, holder, holderBox, vw);
    if (holderState.isSidebar || holderState.isHiddenOrOffscreen) {
      return { bottom: 0, isVerticalStack: holderState.isSidebar };
    }

    const collected = [];
    const kids = Array.from(holder.children || []);
    for (const drawer of kids) {
      if (!drawer || drawer.getAttribute?.('data-stm-native-hidden') === '1') continue;
      if (isStyleHidden(win, drawer)) continue;
      const drawerKids = Array.from(drawer.children || []);
      const toggle =
        drawerKids.find(c => c?.classList?.contains?.('drawer-toggle')) ||
        drawer.querySelector?.('.drawer-toggle') ||
        drawer;
      if (!toggle || typeof toggle.getBoundingClientRect !== 'function') continue;
      if (toggle !== drawer && isStyleHidden(win, toggle)) continue;

      // 若父 .drawer 已整体移出屏幕水平范围，跳过（避免侧边栏美化离屏按钮被误算进顶栏高度）
      if (toggle !== drawer && typeof drawer.getBoundingClientRect === 'function') {
        const dBox = readRectBox(drawer.getBoundingClientRect());
        if (isBoxSlidOffscreenHoriz(dBox, vw)) {
          continue;
        }
      }

      const box = readRectBox(toggle.getBoundingClientRect());
      if (!box) continue;
      if (box.height < 8 || box.bottom <= 0) continue;
      if (isHorizontallyOffscreen(box, vw)) continue;
      // 忽略移到底栏/侧栏中下部的图标，只采集位于顶部可见视口区域内的原生顶栏按钮真实底边
      if (box.top > maxTopZone || box.bottom > maxTopZone) continue;
      collected.push(box);
    }

    if (collected.length === 0) {
      return { bottom: 0, isVerticalStack: false };
    }

    // 若 3 个及以上顶部按钮全部挤在极窄的竖直一列（跨度 <= 110px、总高 > 110px），属于侧边栏竖排按钮，绝不当作顶栏高度
    if (collected.length >= 3) {
      let minLeft = Infinity;
      let maxRight = -Infinity;
      let minTop = Infinity;
      let maxBottom = -Infinity;
      let horizCount = 0;
      for (const b of collected) {
        if (b.top < minTop) minTop = b.top;
        if (b.bottom > maxBottom) maxBottom = b.bottom;
        if (b.hasHoriz && Number.isFinite(b.left) && Number.isFinite(b.right)) {
          horizCount += 1;
          if (b.left < minLeft) minLeft = b.left;
          if (b.right > maxRight) maxRight = b.right;
        }
      }
      if (horizCount >= 3 && maxRight - minLeft <= 110 && maxBottom - minTop > 110) {
        return { bottom: 0, isVerticalStack: true };
      }
    }

    let maxBottom = 0;
    for (const b of collected) {
      if (b.bottom > maxBottom) maxBottom = b.bottom;
    }
    return { bottom: maxBottom, isVerticalStack: false };
  }

  function syncNativeBarOffsetNow(doc) {
    if (!doc?.documentElement?.style) return;
    if (doc.body?.classList?.contains?.('stm-pure-reading')) return;
    syncSheldTopHeaderClass(doc, true);
    const win = globalThis.window || globalThis;
    const vw = Number(win?.innerWidth || doc?.documentElement?.clientWidth || 0);
    const holder = doc.getElementById?.('top-settings-holder');
    const topBar = doc.getElementById?.('top-bar');
    const holderBox =
      typeof holder?.getBoundingClientRect === 'function'
        ? readRectBox(holder.getBoundingClientRect())
        : null;
    const barBox =
      typeof topBar?.getBoundingClientRect === 'function'
        ? readRectBox(topBar.getBoundingClientRect())
        : null;

    const holderState = detectVerticalSidebarHolder(win, holder, holderBox, vw);
    const toggleMeasure = measureVisibleNativeToggleBottom(doc, win, holder, holderState);
    const toggleBottom = toggleMeasure.bottom;
    const isSidebarLayout =
      holderState.isSidebar || holderState.isHiddenOrOffscreen || toggleMeasure.isVerticalStack;

    const topBarHidden = isStyleHidden(win, topBar) || isBoxSlidOffscreenHoriz(barBox, vw);

    // 侧边栏美化或主题已将顶栏移至屏外/隐藏：不再硬撑 #top-bar 高度或抬升压正文，全部安全归零放行
    if (isSidebarLayout) {
      setBodyClassIfChanged(doc, 'stm-native-topbar-sidebar', true);
      setBodyClassIfChanged(doc, 'stm-native-topbar-detached', false);
      setRootVarIfChanged(doc, '--stm-native-bar-height', '0px');
      setRootVarIfChanged(doc, '--stm-native-bar-offset', '0px');
      setRootVarIfChanged(doc, '--stm-native-drawer-top', '0px');
      return;
    }

    const holderBottom = holderBox ? holderBox.bottom : 0;
    const holderHeight = holderBox ? holderBox.height : 0;
    const holderTop = holderBox ? holderBox.top : 0;
    const barTop = barBox ? barBox.top : 0;
    const barBottom = barBox ? barBox.bottom : 0;
    const barHeight = barBox ? barBox.height : 0;

    // 主题主动隐藏了 #top-bar 且顶部视口内完全没有可见顶栏图标时，同样判定为无顶栏/侧栏模式
    if (topBarHidden && toggleBottom === 0 && holderHeight < 16) {
      setBodyClassIfChanged(doc, 'stm-native-topbar-sidebar', true);
      setBodyClassIfChanged(doc, 'stm-native-topbar-detached', false);
      setRootVarIfChanged(doc, '--stm-native-bar-height', '0px');
      setRootVarIfChanged(doc, '--stm-native-bar-offset', '0px');
      setRootVarIfChanged(doc, '--stm-native-drawer-top', '0px');
      return;
    }

    setBodyClassIfChanged(doc, 'stm-native-topbar-sidebar', false);

    const topBarPaints = isBarElementPaintingBox(win, topBar);
    const holderPaints = isBarElementPaintingBox(win, holder);
    // 识别「离顶原版顶栏」美化（如部分 TT 适配主题对 #top-bar 写 top: env(safe-area-inset-top) / var(--tt-inset-top)，
    // 使可见顶栏从 y >= 12px 起绘而在顶部留出未涂色空带）：让 #sheld 退回从顶栏下沿起算（与酒馆原生一致），
    // 彻底避免伴侣将 #sheld 拉到 top:0 后导致滚动聊天正文从顶栏上方的空隙漏出；
    // 观月札记等 #top-bar { top:0; background:transparent } + 居中窄胶囊悬浮顶栏绝不会误命中。
    const isDetachedTopBar = Boolean(
      !topBarHidden && topBarPaints && barHeight >= 16 && barTop >= 12 && barTop <= 160,
    );
    const isDetachedFullWidthHolder = Boolean(
      (topBarHidden || !topBarPaints) &&
        holderPaints &&
        holderHeight >= 16 &&
        holderTop >= 18 &&
        holderTop <= 160 &&
        (vw <= 0 || (holderBox?.width || 0) >= vw - 4),
    );
    setBodyClassIfChanged(
      doc,
      'stm-native-topbar-detached',
      isDetachedTopBar || isDetachedFullWidthHolder,
    );

    const effectiveHolderBottom = Math.max(holderBottom, toggleBottom);

    // 给 #top-bar 修复塌缩用的纯自身高度 (--stm-native-bar-height) 严禁取含 top 偏移的 barBottom，
    // 否则在主题设了 `#top-bar { top: var(--sl-tauri-top) }` (top > 0) 时会触发 ResizeObserver 滚雪球膨胀。
    const holderSpanFromBarTop =
      effectiveHolderBottom > 0 ? Math.max(0, effectiveHolderBottom - Math.max(0, barTop)) : 0;
    const barOwnHeightPx = Math.round(
      effectiveHolderBottom > 0 ? Math.max(holderHeight, holderSpanFromBarTop) : barHeight,
    );
    // 兼容字号缩放较小（如 font_scale: 0.76 时 --topBarBlockSize ≈ 26.6px）的紧凑原版顶栏，统一下限至 16px，上限放宽至 220px 适配双行高顶栏
    if (barOwnHeightPx >= 16 && barOwnHeightPx <= 220) {
      setRootVarIfChanged(doc, '--stm-native-bar-height', `${barOwnHeightPx}px`);
    }

    const topBarPseudoBottom = topBarHidden
      ? 0
      : measureDecoratedPseudoBottom(win, topBar, barBox);
    const holderPseudoBottom = measureDecoratedPseudoBottom(win, holder, holderBox);
    const rawPseudoBottom = Math.max(topBarPseudoBottom, holderPseudoBottom);
    // 装饰蕾丝/丝带 PNG 底部常自带较长透明留白或渐变尾（如高 100px 但实心蕾丝仅垂出 ~20px）；
    // 配合样式层对顶栏伪元素放行 pointer-events:none，此处将伪元素额外退让上限温柔收敛在 +26px，
    // 既完整避开蕾丝实心垂边不遮挡首行按钮，又避免工作台与顶栏之间裂开一条过宽的空缝。
    const MAX_PSEUDO_OVERHANG_PX = 26;
    const decoratedPseudoBottom =
      effectiveHolderBottom > 0 && rawPseudoBottom > effectiveHolderBottom + MAX_PSEUDO_OVERHANG_PX
        ? effectiveHolderBottom + MAX_PSEUDO_OVERHANG_PX
        : rawPseudoBottom;
    const visibleBarBottom = topBarPaints
      ? Math.max(effectiveHolderBottom, barBottom)
      : effectiveHolderBottom > 0
        ? effectiveHolderBottom
        : barBottom;
    // 透明 #top-bar 的区分策略：
    // 1) 悬浮胶囊顶栏（如观月札记，#top-bar 仅比 #top-settings-holder 下沿多出 <=16px 呼吸边距）：正文/书架保留完整呼吸边距；
    // 2) 超高透明装饰层（如漫画蕾丝系 `background: none; pointer-events: none; height: 100px` 且无可见伪元素底边，超出 >16px）：
    //    不再把超额透明高度算入避让偏移，避免顶部空出一大块；
    // 3) 若顶栏通过 `::before` / `::after` 绘制了可见垂坠蕾丝/丝带，抽屉顶边自动退让到可见装饰底边下方，防止盖住工作台首行按钮。
    const transparentOverhang =
      !topBarPaints && effectiveHolderBottom > 0 ? barBottom - effectiveHolderBottom : 0;
    const clearancePx = Math.round(
      transparentOverhang > 16 ? visibleBarBottom : Math.max(effectiveHolderBottom, barBottom),
    );
    const drawerTopPx = Math.round(Math.max(visibleBarBottom, decoratedPseudoBottom));

    if (clearancePx >= 16 && clearancePx <= 220) {
      setRootVarIfChanged(doc, '--stm-native-bar-offset', `${clearancePx}px`);
    }
    if (drawerTopPx >= 16 && drawerTopPx <= 220) {
      setRootVarIfChanged(doc, '--stm-native-drawer-top', `${drawerTopPx}px`);
    }
  }

  function clearNativeBarOffset(doc) {
    setBodyClassIfChanged(doc, 'stm-native-topbar-sidebar', false);
    setBodyClassIfChanged(doc, 'stm-native-topbar-detached', false);
    doc?.documentElement?.style?.removeProperty?.('--stm-native-bar-height');
    doc?.documentElement?.style?.removeProperty?.('--stm-native-bar-offset');
    doc?.documentElement?.style?.removeProperty?.('--stm-native-drawer-top');
  }

  function ensureNativeReaderButton(doc, current) {
    if (!doc) return null;
    const holder = doc.getElementById?.('top-settings-holder');
    const existing = doc.getElementById?.('stm-native-reader-button');
    const hiddenSet = new Set(
      Array.isArray(current?.nativeTopbarHiddenIcons) ? current.nativeTopbarHiddenIcons : [],
    );
    const shouldMount = Boolean(
      current?.shellEnabled &&
        current?.topbarMode === 'native' &&
        current?.modules?.reader &&
        !hiddenSet.has('stm-native-reader-button') &&
        holder,
    );

    if (!shouldMount) {
      existing?.remove?.();
      return null;
    }

    let drawer = existing;
    if (!drawer) {
      drawer = doc.createElement('div');
      drawer.id = 'stm-native-reader-button';
      drawer.className = 'drawer stm-native-reader-drawer';

      const toggle = doc.createElement('div');
      toggle.className = 'drawer-toggle stm-native-reader-toggle';
      toggle.setAttribute('role', 'button');
      toggle.setAttribute('tabindex', '0');
      toggle.title = '页面排版与美化 (Aa)';
      toggle.setAttribute('aria-label', '页面排版与美化 (Aa)');

      const icon = doc.createElement('div');
      icon.className = 'drawer-icon fa-solid fa-palette fa-fw closedIcon interactable stm-native-reader-icon';
      icon.title = '页面排版与美化 (Aa)';

      toggle.addEventListener('keydown', evt => {
        if (evt.key === 'Enter' || evt.key === ' ') {
          evt.preventDefault?.();
          toggle.click?.();
        }
      });

      toggle.append(icon);
      drawer.append(toggle);
    }

    // 稳妥安放在「背景图」与「扩展管理」之间（紧邻界面主题/背景图，逻辑归位自然）
    const isAlreadyRightBefore = (parent, node, ref) => {
      if (node.parentNode !== parent) return false;
      if (ref && node.nextSibling === ref) return true;
      const kids = parent.children;
      if (kids && typeof kids.length === 'number') {
        for (let i = 0; i < kids.length; i += 1) {
          if (kids[i] === node) {
            return ref ? kids[i + 1] === ref : i === kids.length - 1;
          }
        }
      }
      return false;
    };
    const extBtn = doc.getElementById?.('extensions-settings-button');
    const bgBtn = doc.getElementById?.('backgrounds-button');
    if (extBtn && extBtn.parentNode === holder) {
      if (!isAlreadyRightBefore(holder, drawer, extBtn)) {
        holder.insertBefore(drawer, extBtn);
      }
    } else if (bgBtn && bgBtn.parentNode === holder) {
      const targetRef = bgBtn.nextSibling || null;
      if (!isAlreadyRightBefore(holder, drawer, targetRef)) {
        holder.insertBefore(drawer, targetRef);
      }
    } else if (drawer.parentNode !== holder) {
      holder.append(drawer);
    }

    return drawer;
  }

  function ensureNativeGamesButton(doc, current) {
    if (!doc) return null;
    const holder = doc.getElementById?.('top-settings-holder');
    const existing = doc.getElementById?.('stm-native-games-button');
    const extraSet = new Set(
      Array.isArray(current?.nativeTopbarExtraIcons) ? current.nativeTopbarExtraIcons : [],
    );
    const shouldMount = Boolean(
      current?.shellEnabled &&
        current?.topbarMode === 'native' &&
        extraSet.has('stm-native-games-button') &&
        holder,
    );

    if (!shouldMount) {
      existing?.remove?.();
      return null;
    }

    let drawer = existing;
    if (!drawer) {
      drawer = doc.createElement('div');
      drawer.id = 'stm-native-games-button';
      drawer.className = 'drawer stm-native-games-drawer';

      const toggle = doc.createElement('div');
      toggle.className = 'drawer-toggle stm-native-games-toggle';
      toggle.setAttribute('role', 'button');
      toggle.setAttribute('tabindex', '0');
      toggle.title = '候场小游戏';
      toggle.setAttribute('aria-label', '候场小游戏');

      const icon = doc.createElement('div');
      icon.className = 'drawer-icon fa-solid fa-gamepad fa-fw closedIcon interactable stm-native-games-icon';
      icon.title = '候场小游戏';

      toggle.addEventListener('keydown', evt => {
        if (evt.key === 'Enter' || evt.key === ' ') {
          evt.preventDefault?.();
          toggle.click?.();
        }
      });

      toggle.append(icon);
      drawer.append(toggle);
    }

    const isAlreadyRightBefore = (parent, node, ref) => {
      if (node.parentNode !== parent) return false;
      if (ref && node.nextSibling === ref) return true;
      const kids = parent.children;
      if (kids && typeof kids.length === 'number') {
        for (let i = 0; i < kids.length; i += 1) {
          if (kids[i] === node) {
            return ref ? kids[i + 1] === ref : i === kids.length - 1;
          }
        }
      }
      return false;
    };

    const extBtn = doc.getElementById?.('extensions-settings-button');
    const readerBtn = doc.getElementById?.('stm-native-reader-button');
    const bgBtn = doc.getElementById?.('backgrounds-button');
    if (extBtn && extBtn.parentNode === holder) {
      if (!isAlreadyRightBefore(holder, drawer, extBtn)) {
        holder.insertBefore(drawer, extBtn);
      }
    } else if (readerBtn && readerBtn.parentNode === holder) {
      const targetRef = readerBtn.nextSibling || null;
      if (!isAlreadyRightBefore(holder, drawer, targetRef)) {
        holder.insertBefore(drawer, targetRef);
      }
    } else if (bgBtn && bgBtn.parentNode === holder) {
      const targetRef = bgBtn.nextSibling || null;
      if (!isAlreadyRightBefore(holder, drawer, targetRef)) {
        holder.insertBefore(drawer, targetRef);
      }
    } else if (drawer.parentNode !== holder) {
      holder.append(drawer);
    }

    return drawer;
  }

  function syncNativeTopbarHiddenDrawers(doc, current) {
    if (!doc) return;
    const isNativeBar = Boolean(current?.shellEnabled && current?.topbarMode === 'native');
    const hiddenSet = new Set(
      isNativeBar && Array.isArray(current?.nativeTopbarHiddenIcons)
        ? current.nativeTopbarHiddenIcons
        : [],
    );
    const extraSet = new Set(
      isNativeBar && Array.isArray(current?.nativeTopbarExtraIcons)
        ? current.nativeTopbarExtraIcons
        : [],
    );
    let visibleCount = 0;
    for (const item of NATIVE_TOPBAR_DRAWER_ITEMS) {
      if (item.defaultVisible === false) {
        if (isNativeBar && extraSet.has(item.id) && doc.getElementById?.(item.id)) {
          visibleCount += 1;
        }
        continue;
      }
      const drawerEl = doc.getElementById?.(item.id);
      if (!drawerEl) continue;
      if (hiddenSet.has(item.id)) {
        if (drawerEl.dataset) drawerEl.dataset.stmNativeHidden = '1';
        drawerEl.setAttribute?.('data-stm-native-hidden', '1');
      } else {
        if (drawerEl.dataset) delete drawerEl.dataset.stmNativeHidden;
        drawerEl.removeAttribute?.('data-stm-native-hidden');
        visibleCount += 1;
      }
    }
    const readerMountedAndVisible = Boolean(
      isNativeBar &&
        current?.modules?.reader &&
        doc.getElementById?.('stm-native-reader-button') &&
        !hiddenSet.has('stm-native-reader-button'),
    );
    const gamesMountedAndVisible = Boolean(
      isNativeBar &&
        extraSet.has('stm-native-games-button') &&
        doc.getElementById?.('stm-native-games-button'),
    );
    doc.body?.classList?.toggle?.(
      'stm-native-topbar-10',
      Boolean((readerMountedAndVisible || gamesMountedAndVisible) && visibleCount >= 10),
    );
  }

  function syncNativeFormatIconTitle(doc) {
    const icon = doc?.getElementById?.('advanced-formatting-button')?.querySelector?.('.drawer-icon');
    if (!icon) return;
    if (icon.dataset && Object.prototype.hasOwnProperty.call(icon.dataset, 'stmOrigTitle')) {
      const orig = icon.dataset.stmOrigTitle || '';
      icon.title = orig;
      if (orig) icon.setAttribute?.('title', orig);
      else icon.removeAttribute?.('title');
      delete icon.dataset.stmOrigTitle;
    }
  }

  function syncNativeTopbarIconHighlights(doc, current) {
    const holder = doc?.getElementById?.('top-settings-holder');
    if (!holder) return;
    const activeNativeMode = Boolean(current.shellEnabled && current.topbarMode === 'native');

    const charEnabled = Boolean(current.modules?.charCard ?? current.modules?.charWorld);
    const worldEnabled = Boolean(current.modules?.worldBook ?? current.modules?.charWorld);
    const apiEnabled = Boolean(current.modules?.api !== false);

    const map = [
      ['ai-config-button', activeNativeMode && Boolean(current.modules?.presets && isPresetDockOpen?.())],
      ['sys-settings-button', activeNativeMode && Boolean(apiEnabled && isApiDockOpen?.())],
      ['stm-native-reader-button', activeNativeMode && Boolean(current.modules?.reader && isReaderDockOpen?.())],
      ['stm-native-games-button', activeNativeMode && Boolean(isGamesFloatOpen?.())],
      [
        'WI-SP-button',
        activeNativeMode &&
          Boolean(
            worldEnabled &&
              isCharWorldDockOpen?.() &&
              (getCharWorldActiveTab?.() || 'char') === 'world',
          ),
      ],
      [
        'rightNavHolder',
        activeNativeMode &&
          Boolean(
            charEnabled &&
              isCharWorldDockOpen?.() &&
              (getCharWorldActiveTab?.() || 'char') === 'char',
          ),
      ],
    ];

    for (const [drawerId, highlighted] of map) {
      const toggle = doc.getElementById?.(drawerId)?.querySelector?.('.drawer-toggle');
      toggle?.classList?.toggle?.('stm-native-icon-active', highlighted);
      if (drawerId === 'stm-native-reader-button') {
        const icon = toggle?.querySelector?.('.drawer-icon');
        icon?.classList?.toggle?.('openIcon', highlighted);
        icon?.classList?.toggle?.('closedIcon', !highlighted);
      } else if (drawerId === 'stm-native-games-button') {
        // 小游戏是独立浮窗而非全屏原生抽屉：切勿挂载原生 .openIcon，
        // 避免带 :has(.openIcon) #sheld 规则的美化主题误将背后聊天页隐藏
        const icon = toggle?.querySelector?.('.drawer-icon');
        icon?.classList?.remove?.('openIcon');
        icon?.classList?.add?.('closedIcon');
      }
    }
  }

  function resolveClickedNativeToggle(target, holder) {
    if (!target || !holder) return null;
    if (typeof target.closest === 'function') {
      const viaClosest = target.closest('#top-settings-holder > .drawer > .drawer-toggle');
      if (viaClosest) return viaClosest;
    }
    let cur = target;
    while (cur && cur !== holder) {
      if (cur.classList?.contains?.('drawer-toggle') && cur.parentNode?.parentNode === holder) {
        return cur;
      }
      cur = cur.parentNode;
    }
    return null;
  }

  function onNativeHolderClickCapture(event) {
    if (globalThis.__stmBypassNativeCapture) return;
    const current = store.get();
    if (!current.shellEnabled || current.topbarMode !== 'native') return;
    if (!boundHolder) return;

    const toggleEl = resolveClickedNativeToggle(event.target, boundHolder);
    const drawerId = toggleEl?.parentNode?.id || '';
    if (!drawerId) return;

    const consume = () => {
      event.preventDefault?.();
      event.stopPropagation?.();
      event.stopImmediatePropagation?.();
      onExitPureReading?.();
      syncNativeBarOffsetNow(globalThis.document);
    };

    if (drawerId === 'ai-config-button' && current.modules.presets && typeof onTogglePresetDock === 'function') {
      consume();
      closeAllNativeDrawers();
      onTogglePresetDock();
      syncActiveDrawerHighlights();
      return;
    }

    if (drawerId === 'sys-settings-button' && current.modules.api !== false && typeof onToggleApiDock === 'function') {
      consume();
      closeAllNativeDrawers();
      onToggleApiDock();
      syncActiveDrawerHighlights();
      return;
    }

    if (drawerId === 'stm-native-reader-button' && current.modules.reader && typeof onToggleReaderDock === 'function') {
      consume();
      closeAllNativeDrawers();
      if (hasActiveChatSelection(getContext?.())) {
        onToggleReaderDock(hasActiveChatSelection(getContext?.()) ? '' : 'themes');
      } else {
        toastMessage('请先进入任意角色对话后再调整页面排版与背景', 'info');
      }
      syncActiveDrawerHighlights();
      return;
    }

    if (drawerId === 'stm-native-games-button' && typeof onToggleGamesFloat === 'function') {
      consume();
      closeAllNativeDrawers();
      onToggleGamesFloat();
      syncActiveDrawerHighlights();
      return;
    }

    const worldEnabled = Boolean(current.modules.worldBook ?? current.modules.charWorld);
    if (drawerId === 'WI-SP-button' && worldEnabled) {
      consume();
      closeAllNativeDrawers();
      const alreadyWorld =
        Boolean(isCharWorldDockOpen?.()) && (getCharWorldActiveTab?.() || 'char') === 'world';
      if (alreadyWorld) {
        if (typeof onCloseCharWorldDock === 'function') onCloseCharWorldDock();
        else onToggleCharWorldDock?.();
      } else if (typeof onOpenCharWorldTab === 'function') {
        onOpenCharWorldTab('world');
      } else {
        onToggleCharWorldDock?.();
      }
      syncActiveDrawerHighlights();
      return;
    }

    const charEnabled = Boolean(current.modules.charCard ?? current.modules.charWorld);
    if (drawerId === 'rightNavHolder' && charEnabled) {
      consume();
      closeAllNativeDrawers();
      const alreadyChar =
        Boolean(isCharWorldDockOpen?.()) && (getCharWorldActiveTab?.() || 'char') === 'char';
      if (alreadyChar) {
        if (typeof onCloseCharWorldDock === 'function') onCloseCharWorldDock();
        else onToggleCharWorldDock?.();
      } else if (typeof onOpenCharWorldTab === 'function') {
        onOpenCharWorldTab('char');
      } else {
        onToggleCharWorldDock?.();
      }
      syncActiveDrawerHighlights();
      return;
    }

    // 其余原生图标（齿轮美化主题、背景图、拼图扩展、人设馆）：先收起伴侣下拉面板，再放行原生抽屉开合
    onExitPureReading?.();
    onNativeDrawerOpened?.();
    if (drawerId === 'persona-management-button' && current.modules.persona) {
      setTimeout(() => {
        const openIds = getOpenNativeDrawerIds();
        if (openIds.includes('persona-management-button')) {
          const handle = moduleBridge.getRegisteredHandle('yantai-persona-studio');
          if (handle && typeof handle.open === 'function') {
            void Promise.resolve(handle.open({ ensureNative: false, tab: 'current' }))
              .then(() => syncPersonaTakeoverChrome(globalThis.document, true))
              .catch(() => {});
          }
          syncPersonaTakeoverChrome(globalThis.document, true);
        }
      }, 20);
    }
  }

  /**
   * 兼容原生角色卡面板（#right-nav-panel）内的世界书地球图标 (#world_button)：
   * 当用户启用伴侣「清爽世界书」但处于原生角色卡面板点该图标时，
   * 模拟原生 openWorldInfoEditor(worldName) 语义，直接切到伴侣世界书界面并定位展示该角色的绑定世界书。
   * 若按住 Shift/Alt（原生换绑弹窗）或角色未绑书/需导入内嵌书，则 100% 放行原生逻辑。
   */
  function onNativeWorldButtonClickCapture(event) {
    if (globalThis.__stmBypassNativeCapture) return;
    if (event?.shiftKey || event?.altKey) return;
    const current = store.get();
    if (!current.shellEnabled) return;
    const worldEnabled = Boolean(current.modules.worldBook ?? current.modules.charWorld);
    if (!worldEnabled) return;

    const rawTarget = event?.target;
    const elTarget =
      rawTarget && typeof rawTarget.closest === 'function' ? rawTarget : rawTarget?.parentElement;
    const worldBtn = elTarget?.closest?.('#world_button');
    if (!worldBtn) return;

    const doc = globalThis.document;
    const ctx = getContext?.();
    const setWorldEl = doc?.getElementById?.('set_character_world');
    const jqChid = globalThis.jQuery?.('#set_character_world')?.data?.('chid');
    const rawChid =
      jqChid !== undefined && jqChid !== null && jqChid !== ''
        ? jqChid
        : setWorldEl?.dataset?.chid !== undefined && setWorldEl.dataset.chid !== ''
          ? setWorldEl.dataset.chid
          : ctx?.characterId;
    const chid = Number(rawChid);
    if (!Number.isInteger(chid) || chid < 0) return;

    const worldName = String(ctx?.characters?.[chid]?.data?.extensions?.world || '').trim();
    if (!worldName) return;

    const knownWorldNames = Array.isArray(ctx?.worldNames) ? ctx.worldNames : [];
    const editorSelect = doc?.getElementById?.('world_editor_select');
    const selectHasBook = editorSelect
      ? Array.from(editorSelect.options || []).some(
          opt => String(opt.textContent || '').trim() === worldName,
        )
      : false;
    if (!knownWorldNames.includes(worldName) && !selectHasBook) {
      return;
    }

    event.preventDefault?.();
    event.stopPropagation?.();
    event.stopImmediatePropagation?.();
    closeAllNativeDrawers();
    if (typeof onOpenCharWorldTab === 'function') {
      onOpenCharWorldTab('world', { bookName: worldName });
    } else {
      onToggleCharWorldDock?.();
    }
    syncActiveDrawerHighlights();
  }

  function mountDom() {
    const doc = globalThis.document;
    if (!doc || rootEl?.isConnected) return;

    rootEl = doc.getElementById('stm-topbar');
    if (!rootEl || rootEl.tagName !== 'DIV') {
      rootEl?.remove();
      rootEl = doc.createElement('div');
    }
    rootEl.id = 'stm-topbar';
    rootEl.className = 'stm-topbar';
    rootEl.setAttribute('role', 'navigation');
    rootEl.setAttribute('aria-label', 'ST伴侣顶栏');
    rootEl.replaceChildren();

    const stopEarlyDrawerAutoClose = event => {
      event.stopPropagation();
    };
    rootEl.addEventListener('mousedown', stopEarlyDrawerAutoClose);
    rootEl.addEventListener(
      'touchstart',
      event => {
        stopEarlyDrawerAutoClose(event);
        if (homeTopbarPeek && !isAnyLobbyPanelOpen(doc) && event?.touches?.length === 1) {
          const t = event.touches[0];
          topbarSwipeStart = { x: Number(t.clientX) || 0, y: Number(t.clientY) || 0 };
        } else {
          topbarSwipeStart = null;
        }
      },
      { passive: true },
    );
    rootEl.addEventListener(
      'touchmove',
      event => {
        if (!topbarSwipeStart) return;
        if (!homeTopbarPeek || isAnyLobbyPanelOpen(doc) || event?.touches?.length !== 1) {
          topbarSwipeStart = null;
          return;
        }
        const t = event.touches[0];
        const dx = (Number(t.clientX) || 0) - topbarSwipeStart.x;
        const dy = (Number(t.clientY) || 0) - topbarSwipeStart.y;
        if (dy <= -22 && Math.abs(dy) > Math.abs(dx) * 1.2) {
          topbarSwipeStart = null;
          setHomeTopbarPeek(false);
        }
      },
      { passive: true },
    );
    const clearTopbarSwipe = () => {
      topbarSwipeStart = null;
    };
    rootEl.addEventListener('touchend', clearTopbarSwipe, { passive: true });
    rootEl.addEventListener('touchcancel', clearTopbarSwipe, { passive: true });

    const inner = doc.createElement('div');
    inner.className = 'stm-topbar-inner';

    const left = doc.createElement('div');
    left.className = 'stm-topbar-left';

    backBtn = makeIconBtn('back', '返回书架首页', () => {
      if (getOpenNativeDrawerIds().length > 0) {
        closeAllNativeDrawers();
        syncActiveDrawerHighlights();
        return;
      }
      onNativeDrawerOpened?.();
      void returnToHomeScreen(getContext);
    });
    backBtn.classList.add('stm-topbar-back');

    btnHomeCollapse = makeIconBtn('chevronup', '收起伴侣顶栏', () => {
      setHomeTopbarPeek(false, { closePanels: true });
    });
    btnHomeCollapse.classList.add('stm-topbar-home-collapse');
    btnHomeCollapse.hidden = true;

    identityBtn = doc.createElement('button');
    identityBtn.type = 'button';
    identityBtn.className = 'stm-topbar-identity';
    identityBtn.title = '查看当前角色档案与世界书';
    identityBtn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      onExitPureReading?.();
      handleCharWorldClick();
    });

    avatarImg = doc.createElement('img');
    avatarImg.className = 'stm-topbar-avatar';
    avatarImg.alt = '';
    avatarImg.decoding = 'async';
    avatarImg.setAttribute('data-th-color-preserve', '1');

    nameSpan = doc.createElement('span');
    nameSpan.className = 'stm-topbar-name';

    identityBtn.append(avatarImg, nameSpan);

    btnWorld = makeIconBtn('globe', '世界书工作台', handleWorldClick);
    btnWorld.classList.add('stm-topbar-world-btn');
    btnWorld.hidden = true;

    presetBtn = doc.createElement('button');
    presetBtn.type = 'button';
    presetBtn.className = 'stm-topbar-preset';
    const presetIconSpan = createIconNode(doc, 'layers', 'stm-topbar-preset-icon');
    presetTextSpan = doc.createElement('span');
    presetTextSpan.className = 'stm-topbar-preset-text';
    const presetCaret = doc.createElement('span');
    presetCaret.className = 'stm-topbar-preset-caret';
    presetCaret.setAttribute('aria-hidden', 'true');
    presetCaret.textContent = '▾';
    presetBtn.append(presetIconSpan, presetTextSpan, presetCaret);
    presetBtn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      onExitPureReading?.();
      handlePresetClick();
    });

    left.append(backBtn, btnHomeCollapse, identityBtn, btnWorld, presetBtn);

    const right = doc.createElement('div');
    right.className = 'stm-topbar-right';

    btnQuietSide = makeIconBtn('heart', '展开 / 收起博客小站侧边栏', () => {
      closeAllNativeDrawers();
      toggleQuietRoomSidebar(globalThis.document);
      syncQuietRoomTopbarBtn(globalThis.document);
    });
    btnQuietSide.classList.add('stm-topbar-qr-side');
    btnQuietSide.hidden = true;

    btnGames = makeIconBtn('gamepad', '候场小游戏', () => {
      closeAllNativeDrawers();
      onToggleGamesFloat?.();
    });
    btnGames.classList.add('stm-topbar-games-btn');
    btnGames.hidden = true;

    btnApi = makeIconBtn('plug', 'API连接与模型配置', handleApiClick);
    btnApi.classList.add('stm-topbar-api-btn');
    btnApiAlert = doc.createElement('span');
    btnApiAlert.className = 'stm-topbar-api-alert';
    btnApiAlert.setAttribute('aria-hidden', 'true');
    btnApiAlert.textContent = '!';
    btnApiAlert.hidden = true;
    btnApi.append(btnApiAlert);
    btnRightWorld = makeIconBtn('globe', '世界书工作台', handleWorldClick);
    btnRightWorld.classList.add('stm-topbar-right-world-btn');
    btnRightWorld.hidden = true;
    btnPersona = makeIconBtn('user', '人设馆与用户设定', handlePersonaClick);
    btnPersona.classList.add('stm-topbar-persona-btn');
    btnReader = makeIconBtn('typography', '页面排版与背景', () => {
      closeAllNativeDrawers();
      onToggleReaderDock?.(hasActiveChatSelection(getContext?.()) ? '' : 'themes');
    });
    btnReader.classList.add('stm-topbar-reader-btn');
    btnExtensions = makeIconBtn('grid', '扩展程序、正则与酒馆助手', () => {
      toggleDirectNativeDrawer('extensions-settings-button');
    });
    btnExtensions.classList.add('stm-topbar-ext-btn');
    btnExtensions.hidden = true;
    btnUserSettings = makeIconBtn('palette', '酒馆界面主题与用户设置', () => {
      toggleDirectNativeDrawer('user-settings-button');
    });
    btnUserSettings.classList.add('stm-topbar-theme-btn');
    btnUserSettings.hidden = true;
    btnBackgrounds = makeIconBtn('image', '背景图与原版背景库', () => {
      toggleDirectNativeDrawer('backgrounds-button');
    });
    btnBackgrounds.classList.add('stm-topbar-bg-btn');
    btnBackgrounds.hidden = true;
    btnFormat = makeIconBtn('code', '高级格式化与推理自动解析', () => {
      toggleDirectNativeDrawer('advanced-formatting-button');
    });
    btnFormat.classList.add('stm-topbar-format-btn');
    btnFormat.hidden = true;
    extDrawersWrap = doc.createElement('div');
    extDrawersWrap.className = 'stm-topbar-ext-drawers';
    extDrawersWrap.hidden = true;
    extDrawerButtons = new Map();
    lastExtDrawerSig = '';
    btnSettings = makeIconBtn('settings', 'ST伴侣设置中心', () => {
      const openIds = getOpenNativeDrawerIds();
      if (openIds.some(id => isDrawerOwnedBySettingsBtn(id))) {
        closeAllNativeDrawers();
        syncActiveDrawerHighlights();
        return;
      }
      closeAllNativeDrawers();
      onOpenSettings?.();
    });
    btnSettings.classList.add('stm-topbar-settings-btn');

    right.append(
      btnQuietSide,
      btnGames,
      btnApi,
      btnRightWorld,
      btnPersona,
      btnReader,
      btnExtensions,
      btnUserSettings,
      btnBackgrounds,
      btnFormat,
      extDrawersWrap,
      btnSettings,
    );
    inner.append(left, right);
    rootEl.append(inner);

    const anchor = doc.getElementById('top-settings-holder') || doc.body.firstChild;
    if (anchor?.parentNode) {
      anchor.parentNode.insertBefore(rootEl, anchor);
    } else {
      doc.body.prepend(rootEl);
    }

    doc.getElementById('stm-home-topbar-handle')?.remove?.();
    bindHomePeekListeners(doc);
    observeNativeDrawersAndPresets();
    syncExternalTopbarDrawers(doc);
  }

  function observeHolderDrawerNodes(holder) {
    if (!holder || typeof holder.querySelectorAll !== 'function') return;
    if (drawerObserver) {
      for (const content of holder.querySelectorAll(':scope > .drawer > .drawer-content')) {
        if (content && !observedDrawerContents.has(content)) {
          observedDrawerContents.add(content);
          drawerObserver.observe(content, { attributes: true, attributeFilter: ['class'] });
        }
      }
      const charPopup = globalThis.document?.getElementById?.('character_popup');
      if (charPopup && !observedDrawerContents.has(charPopup)) {
        observedDrawerContents.add(charPopup);
        drawerObserver.observe(charPopup, { attributes: true, attributeFilter: ['class'] });
      }
    }
    if (extDrawerAttrObserver) {
      for (const drawer of holder.querySelectorAll(':scope > .drawer')) {
        const id = String(drawer?.id || '').trim();
        if (!id || BUILTIN_TOPBAR_DRAWER_IDS.has(id)) continue;
        if (!observedExtDrawers.has(drawer)) {
          observedExtDrawers.add(drawer);
          extDrawerAttrObserver.observe(drawer, {
            attributes: true,
            attributeFilter: ['style', 'class', 'hidden'],
          });
        }
      }
    }
  }

  function syncExternalTopbarDrawers(doc = globalThis.document) {
    if (!doc) return;
    const holder = doc.getElementById?.('top-settings-holder');
    if (holder) {
      observeHolderDrawerNodes(holder);
    }
    if (!extDrawersWrap) return;

    const extItems = discoverExternalTopbarDrawers(doc);
    const sig = extItems.map(item => `${item.id}::${item.label}::${item.icon}`).join('|');
    if (sig !== lastExtDrawerSig) {
      lastExtDrawerSig = sig;
      extDrawerButtons.clear();
      extDrawersWrap.replaceChildren();
      for (const item of extItems) {
        const btn = makeIconBtn(item.icon, item.label, () => {
          toggleDirectNativeDrawer(item.id);
        });
        btn.classList.add('stm-topbar-ext-drawer-btn');
        btn.dataset.drawerId = item.id;
        extDrawersWrap.append(btn);
        extDrawerButtons.set(item.id, btn);
      }
      extDrawersWrap.hidden = extItems.length === 0;
      syncRpTopbarCompactLayout();
    }
  }

  function syncQuietRoomTopbarBtn(doc = globalThis.document) {
    if (!btnQuietSide || !doc) return;
    const current = store.get();
    const show = Boolean(
      current?.shellEnabled &&
        current?.topbarMode !== 'native' &&
        isQuietRoomActive(doc),
    );
    btnQuietSide.hidden = !show;
    if (show) {
      const sideOpen = isQuietRoomSidebarOpen(doc);
      btnQuietSide.classList.toggle('is-active', sideOpen);
      btnQuietSide.setAttribute('aria-pressed', String(sideOpen));
    } else {
      btnQuietSide.classList.remove('is-active');
      btnQuietSide.removeAttribute('aria-pressed');
    }
  }

  function syncApiOnlineBadge(doc = globalThis.document) {
    if (!btnApi) return;
    const status = readHostOnlineStatus({ getContext, doc });
    const disconnected = Boolean(status.known && !status.connected);
    btnApi.classList.toggle('is-disconnected', disconnected);
    if (btnApiAlert) {
      btnApiAlert.hidden = !disconnected;
    }
    const nextLabel = disconnected
      ? 'API 未连接 · 点击打开 API 与模型配置'
      : 'API连接与模型配置';
    if (btnApi.title !== nextLabel) {
      btnApi.title = nextLabel;
      btnApi.setAttribute('aria-label', nextLabel);
    }
  }

  function findDirectNativeDrawerCloseBar(contentEl) {
    if (!contentEl) return null;
    const kids = contentEl.children || contentEl.childNodes || [];
    for (let i = 0; i < kids.length; i += 1) {
      if (kids[i]?.classList?.contains?.('stm-native-drawer-close-bar')) {
        return kids[i];
      }
    }
    return null;
  }

  function syncNativeDrawerCloseBars(doc, showBars) {
    if (!doc) return;
    if (!showBars) {
      for (const stale of doc.querySelectorAll?.('.stm-native-drawer-close-bar') || []) {
        stale?.remove?.();
      }
      return;
    }
    const holder = doc.getElementById?.('top-settings-holder');
    if (!holder) return;
    const contents = holder.querySelectorAll?.('.drawer > .drawer-content') || [];
    for (const content of contents) {
      if (!content) continue;
      const isTakeover =
        content.classList?.contains?.('ytps-drawer-takeover') ||
        Boolean(content.querySelector?.('#persona-management-block.ytps-takeover'));
      const eligible = Boolean(
        content.classList?.contains?.('openDrawer') &&
          !content.classList?.contains?.('pinnedOpen') &&
          !isTakeover,
      );
      const existing = findDirectNativeDrawerCloseBar(content);
      if (!eligible) {
        existing?.remove?.();
        continue;
      }
      if (existing) continue;

      const bar = doc.createElement('div');
      bar.className = 'stm-native-drawer-close-bar';
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'stm-native-drawer-close-btn';
      btn.title = '收起当前面板';
      btn.setAttribute('aria-label', '收起当前面板');
      const lbl = doc.createElement('span');
      lbl.textContent = '收起面板';
      const ico = createIconNode(doc, 'close');
      btn.append(lbl, ico);
      btn.addEventListener('click', evt => {
        evt.preventDefault?.();
        evt.stopPropagation?.();
        const drawerEl = content.parentElement;
        const toggleEl = drawerEl?.querySelector?.('.drawer-toggle');
        if (toggleEl && typeof toggleEl.click === 'function') {
          const prevBypass = globalThis.__stmBypassNativeCapture;
          globalThis.__stmBypassNativeCapture = true;
          try {
            toggleEl.click();
          } finally {
            globalThis.__stmBypassNativeCapture = prevBypass;
          }
        } else {
          closeAllNativeDrawers();
        }
        syncActiveDrawerHighlights();
      });
      bar.append(btn);
      if (typeof content.prepend === 'function') {
        content.prepend(bar);
      } else if (content.firstChild) {
        content.insertBefore?.(bar, content.firstChild);
      } else {
        content.appendChild?.(bar);
      }
    }
  }

  function onDocClickCloseNativeDrawer(event) {
    const doc = globalThis.document;
    const current = store.get();
    if (!doc || !current?.shellEnabled || current.topbarMode === 'native') return;
    if (Date.now() - lastNativeDrawerOpenAt < 250) return;
    if (getOpenNativeDrawerIds().length === 0) return;

    const rawTarget = event?.target;
    const el =
      rawTarget && typeof rawTarget.closest === 'function' ? rawTarget : rawTarget?.parentElement;
    if (!el || el.isConnected === false) return;

    if (
      el.closest(
        '#top-settings-holder, .drawer-content, .stm-topbar, .stm-dock, .stm-dialog, .stm-dialog-backdrop, .stm-modal-backdrop, .stm-charlib-backdrop, .stm-theme-studio-backdrop, .stm-archive-backdrop, .stm-float-popover, .stm-float-capsule, .stm-float-secondary, .stm-native-drawer-close-bar, #completion_prompt_manager_popup, #world_popup, #character_popup, .popup, .popup_content, dialog, .select2-container, .select2-dropdown, [role="listbox"], [role="menu"], .context-menu, .tippy-box, .toast, #toast-container, .jd-modal, .jd-pop, .jd-sheet, .yt-ps-panel, .yt-memory-dialog',
      )
    ) {
      return;
    }

    // 仅在点击聊天主区、背景层或空白 body 时收起未固定原生抽屉，避免误伤直接挂在 body 下的第三方下拉浮层
    const onDismissSurface =
      el === doc.body ||
      el === doc.documentElement ||
      Boolean(el.closest('#sheld, #chat, #bg1, #bg_custom, #stm-vibe-backdrop'));
    if (!onDismissSurface) return;

    closeAllNativeDrawers();
    syncActiveDrawerHighlights();
  }

  function observeNativeDrawersAndPresets() {
    drawerObserver?.disconnect();
    holderChildrenObserver?.disconnect();
    extDrawerAttrObserver?.disconnect();
    presetSelectObserver?.disconnect();
    apiOnlineObserver?.disconnect();
    bodyCompatObserver?.disconnect();
    topBarResizeObserver?.disconnect();
    sheldResizeObserver?.disconnect();
    sheldAttrObserver?.disconnect();
    holderChildrenObserver = null;
    extDrawerAttrObserver = null;
    apiOnlineObserver = null;
    observedDrawerContents = new WeakSet();
    observedExtDrawers = new WeakSet();
    bodyCompatObserver = null;
    topBarResizeObserver = null;
    desktopBoundsActive = false;
    globalThis.removeEventListener?.('resize', onWindowResize);
    if (boundHolder) {
      boundHolder.removeEventListener('change', onHolderChange);
      boundHolder.removeEventListener('click', onNativeHolderClickCapture, true);
      boundHolder = null;
    }

    const doc = globalThis.document;
    doc?.removeEventListener?.('click', onNativeWorldButtonClickCapture, true);
    doc?.addEventListener?.('click', onNativeWorldButtonClickCapture, true);
    doc?.removeEventListener?.('click', onDocClickCloseNativeDrawer, false);
    doc?.addEventListener?.('click', onDocClickCloseNativeDrawer, false);
    lastResizeViewportWidth = Number(globalThis.innerWidth || 0) || 0;
    globalThis.addEventListener?.('resize', onWindowResize, { passive: true });

    const topBarEl = doc?.getElementById?.('top-bar');
    const holder = doc?.getElementById('top-settings-holder');
    if ((topBarEl || holder) && typeof globalThis.ResizeObserver === 'function') {
      topBarResizeObserver = new globalThis.ResizeObserver(() => {
        const cur = store.get();
        if (cur?.shellEnabled && cur?.topbarMode === 'native') {
          syncNativeBarOffsetNow(doc);
        }
      });
      if (topBarEl) topBarResizeObserver.observe(topBarEl);
      if (holder && holder !== topBarEl) topBarResizeObserver.observe(holder);
    }

    if (doc?.body && typeof globalThis.MutationObserver === 'function') {
      bodyCompatObserver = new globalThis.MutationObserver(() => {
        syncRootHtmlMirrorClasses(doc);
        syncQuietRoomTopbarBtn(doc);
        const cur = store.get();
        if (cur?.shellEnabled && cur?.topbarMode === 'native') {
          // 必须经由 rAF 合并调度，绝不在 body class MutationObserver 微任务内同步写 classList，
          // 彻底杜绝 Chromium/Blink/TT 下 classList.add/remove 无变更仍派发 MutationRecord 引发的无限微任务卡死！
          scheduleSheldBounds();
        }
      });
      bodyCompatObserver.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
    }

    if (!holder) return;

    holder.addEventListener('change', onHolderChange);
    holder.addEventListener('click', onNativeHolderClickCapture, true);
    boundHolder = holder;

    if (typeof globalThis.MutationObserver !== 'function') return;

    drawerObserver = new globalThis.MutationObserver(() => {
      syncActiveDrawerHighlights();
    });

    extDrawerAttrObserver = new globalThis.MutationObserver(() => {
      syncExternalTopbarDrawers(doc);
      syncActiveDrawerHighlights();
    });

    holderChildrenObserver = new globalThis.MutationObserver(() => {
      syncExternalTopbarDrawers(doc);
      syncActiveDrawerHighlights();
    });
    holderChildrenObserver.observe(holder, { childList: true });
    observeHolderDrawerNodes(holder);

    const sheldEl = doc.getElementById('sheld');
    if (sheldEl && !sheldChildrenObserver) {
      sheldChildrenObserver = new globalThis.MutationObserver(() => {
        syncSheldTopHeaderClass(doc, Boolean(store.get().shellEnabled));
      });
      sheldChildrenObserver.observe(sheldEl, { childList: true });
    }

    presetSelectObserver = new globalThis.MutationObserver(() => {
      syncPresetBadge();
    });
    for (const id of PRESET_WATCH_IDS) {
      const selectEl = doc.getElementById(id);
      if (selectEl) {
        presetSelectObserver.observe(selectEl, { childList: true, attributes: true });
      }
    }

    const onlineIndicator = doc.querySelector?.('.online_status_indicator');
    if (onlineIndicator) {
      apiOnlineObserver = new globalThis.MutationObserver(() => {
        syncApiOnlineBadge(doc);
      });
      apiOnlineObserver.observe(onlineIndicator, { attributes: true, attributeFilter: ['class'] });
    }
    void primeHostScriptModule().then(mod => {
      if (mod && rootEl) {
        syncApiOnlineBadge(globalThis.document);
      }
    });
  }

  function syncActiveDrawerHighlights() {
    if (!rootEl) return;
    const doc = globalThis.document;
    const curSettings = store.get();
    const shellActive = Boolean(curSettings.shellEnabled);
    const openIds = getOpenNativeDrawerIds();
    const hasOpenDrawer = Boolean(shellActive && openIds.length > 0);

    if (hasOpenDrawer) {
      onExitPureReading?.();
    }

    setBodyClassIfChanged(doc, 'stm-native-drawer-open', hasOpenDrawer);
    const holderEl = doc?.getElementById?.('top-settings-holder');
    const drawerContents = holderEl?.querySelectorAll?.(':scope > .drawer > .drawer-content') || [];
    let hasElevatedNativeDrawer = false;
    let hasUnpinnedOpenDrawer = false;
    if (shellActive) {
      for (const dc of drawerContents) {
        const cl = dc?.classList;
        if (!cl) continue;
        if (cl.contains('maximized') || cl.contains('open')) {
          hasElevatedNativeDrawer = true;
        }
        if (cl.contains('openDrawer') && !cl.contains('fillLeft') && !cl.contains('fillRight')) {
          hasUnpinnedOpenDrawer = true;
        }
      }
      if (!hasElevatedNativeDrawer && doc?.getElementById?.('character_popup')?.classList?.contains?.('open')) {
        hasElevatedNativeDrawer = true;
      }
    }
    setBodyClassIfChanged(doc, 'stm-native-drawer-elevated', hasElevatedNativeDrawer);
    if (holderEl?.classList) {
      if (holderEl.classList.contains('stm-has-open-drawer') !== hasUnpinnedOpenDrawer) {
        holderEl.classList.toggle('stm-has-open-drawer', hasUnpinnedOpenDrawer);
      }
    }
    if (shellActive && curSettings.topbarMode === 'native' && hasOpenDrawer) {
      syncNativeBarOffsetNow(doc);
    }
    syncOpenDrawerGeometry(doc, shellActive);
    syncNativeDrawerCloseBars(doc, Boolean(shellActive && curSettings.topbarMode !== 'native' && hasOpenDrawer));

    if (openIds.includes('rightNavHolder')) lastCharDrawerId = 'rightNavHolder';
    if (openIds.includes('WI-SP-button')) lastCharDrawerId = 'WI-SP-button';

    if (hasOpenDrawer) {
      if (!lastHadOpenNativeDrawer) {
        lastNativeDrawerOpenAt = Date.now();
      }
      onNativeDrawerOpened?.();
    }

    const aiConfigOpenNow = Boolean(shellActive && openIds.includes('ai-config-button'));
    if (aiConfigOpenNow && !lastAiConfigDrawerOpen) {
      onNativePresetDrawerOpened?.();
    }
    lastAiConfigDrawerOpen = aiConfigOpenNow;

    if (backBtn) {
      const hasChat = hasActiveChatSelection(getContext?.());
      backBtn.hidden = !(hasChat || hasOpenDrawer);
      const backLabel = hasOpenDrawer ? '收起当前面板' : '返回书架首页';
      if (backBtn.title !== backLabel) {
        backBtn.title = backLabel;
        backBtn.setAttribute('aria-label', backLabel);
      }
    }

    if (btnHomeCollapse) {
      btnHomeCollapse.hidden = !(
        homeTopbarPeek &&
        canPeekHomeTopbar(doc) &&
        !hasOpenDrawer
      );
    }

    const worldOpen =
      (Boolean(isCharWorldDockOpen?.()) && (getCharWorldActiveTab?.() || 'char') === 'world') ||
      openIds.includes('WI-SP-button');
    const rightWorldVisible = Boolean(btnRightWorld && !btnRightWorld.hidden);
    identityBtn?.classList.toggle(
      'is-active',
      rightWorldVisible
        ? (Boolean(isCharWorldDockOpen?.()) && (getCharWorldActiveTab?.() || 'char') !== 'world') ||
          openIds.includes('rightNavHolder')
        : Boolean(isCharWorldDockOpen?.()) ||
          openIds.includes('rightNavHolder') ||
          openIds.includes('WI-SP-button'),
    );
    btnWorld?.classList.toggle('is-active', worldOpen);
    btnRightWorld?.classList.toggle('is-active', worldOpen);
    presetBtn?.classList.toggle(
      'is-active',
      Boolean(isPresetDockOpen?.()) || openIds.includes('ai-config-button'),
    );
    btnGames?.classList.toggle('is-active', Boolean(isGamesFloatOpen?.()));
    btnApi?.classList.toggle(
      'is-active',
      Boolean(isApiDockOpen?.()) || openIds.includes('sys-settings-button'),
    );
    btnPersona?.classList.toggle('is-active', openIds.includes('persona-management-button'));
    btnReader?.classList.toggle('is-active', Boolean(isReaderDockOpen?.()));
    btnExtensions?.classList.toggle('is-active', openIds.includes('extensions-settings-button'));
    btnUserSettings?.classList.toggle('is-active', openIds.includes('user-settings-button'));
    btnBackgrounds?.classList.toggle('is-active', openIds.includes('backgrounds-button'));
    btnFormat?.classList.toggle('is-active', openIds.includes('advanced-formatting-button'));
    for (const [extId, extBtn] of extDrawerButtons.entries()) {
      extBtn?.classList?.toggle?.('is-active', openIds.includes(extId));
    }
    btnSettings?.classList.toggle(
      'is-active',
      openIds.some(id => isDrawerOwnedBySettingsBtn(id)),
    );
    syncNativeTopbarIconHighlights(doc, store.get());

    if (hasOpenDrawer !== lastHadOpenNativeDrawer) {
      lastHadOpenNativeDrawer = hasOpenDrawer;
      onNativeDrawerStateChange?.(hasOpenDrawer, openIds);
    } else if (hasOpenDrawer) {
      onNativeDrawerStateChange?.(true, openIds);
    }
  }

  function refresh() {
    const doc = globalThis.document;
    if (!doc) return;

    const current = store.get();
    const isNativeBar = Boolean(current.shellEnabled && current.topbarMode === 'native');
    setBodyClassIfChanged(doc, 'stm-shell-active', Boolean(current.shellEnabled));
    setBodyClassIfChanged(doc, 'stm-native-topbar', isNativeBar);

    if (!current.shellEnabled) {
      homeTopbarPeek = false;
      resetPullVisual();
      for (const cls of [
        'stm-native-drawer-open',
        'stm-native-topbar',
        'stm-native-topbar-10',
        'stm-home-topbar-peek',
      ]) {
        setBodyClassIfChanged(doc, cls, false);
      }
      clearNativeBarOffset(doc);
      ensureNativeReaderButton(doc, current);
      ensureNativeGamesButton(doc, current);
      syncNativeTopbarHiddenDrawers(doc, current);
      syncNativeFormatIconTitle(doc);
      syncNativeTopbarIconHighlights(doc, current);
      syncPersonaTakeoverChrome(doc, false);
      syncOpenDrawerGeometry(doc, false);
      syncNativeDrawerCloseBars(doc, false);
      syncSheldTopHeaderClass(doc, false);
      if (lastHadOpenNativeDrawer) {
        lastHadOpenNativeDrawer = false;
        onNativeDrawerStateChange?.(false, []);
      }
      if (rootEl) rootEl.hidden = true;
      return;
    }

    syncPersonaTakeoverChrome(doc, Boolean(current.modules.persona));
    ensureNativeReaderButton(doc, current);
    ensureNativeGamesButton(doc, current);
    syncNativeTopbarHiddenDrawers(doc, current);
    syncNativeFormatIconTitle(doc);

    mountDom();
    if (isNativeBar) {
      homeTopbarPeek = false;
      resetPullVisual();
      setBodyClassIfChanged(doc, 'stm-home-topbar-peek', false);
      rootEl.hidden = true;
      rootEl.dataset.mode = 'native';
      syncNativeBarOffsetNow(doc);
      syncActiveDrawerHighlights();
      return;
    }

    clearNativeBarOffset(doc);
    syncSheldTopHeaderClass(doc, true);
    rootEl.hidden = false;
    rootEl.dataset.mode = 'rp';

    const ctx = getContext?.();
    const hasChat = hasActiveChatSelection(ctx);
    const visibleRpIcons = new Set(
      Array.isArray(current.rpTopbarRightIcons)
        ? current.rpTopbarRightIcons
        : DEFAULT_RP_TOPBAR_RIGHT_ICONS,
    );
    backBtn.hidden = !hasChat;
    if (btnGames) {
      btnGames.hidden = !visibleRpIcons.has('games');
    }
    if (btnApi) {
      btnApi.hidden = !visibleRpIcons.has('api');
    }
    if (btnPersona) {
      btnPersona.hidden = !visibleRpIcons.has('persona');
    }
    if (btnReader) {
      btnReader.hidden = !(current.modules.reader && visibleRpIcons.has('reader'));
    }
    if (btnExtensions) {
      btnExtensions.hidden = !visibleRpIcons.has('extensions');
    }
    if (btnUserSettings) {
      btnUserSettings.hidden = !visibleRpIcons.has('userSettings');
    }
    if (btnBackgrounds) {
      btnBackgrounds.hidden = !visibleRpIcons.has('backgrounds');
    }
    if (btnFormat) {
      btnFormat.hidden = !visibleRpIcons.has('format');
    }
    syncExternalTopbarDrawers(doc);

    const meta = getCurrentEntityMeta(ctx);
    const showIdentity = hasChat && meta.active;
    rootEl.dataset.lobby = showIdentity ? '0' : '1';
    identityBtn.hidden = !showIdentity;
    if (btnWorld) {
      btnWorld.hidden = showIdentity;
    }
    if (btnRightWorld) {
      btnRightWorld.hidden = !(showIdentity && visibleRpIcons.has('worldbook'));
    }
    presetBtn.hidden = false;
    if (showIdentity) {
      if (avatarImg.getAttribute('src') !== meta.thumbUrl) {
        avatarImg.src = meta.thumbUrl;
      }
      if (nameSpan.textContent !== meta.name) {
        nameSpan.textContent = meta.name;
      }
      const nextTitle = `${meta.name} · 点击查看角色档案与世界书`;
      if (identityBtn.title !== nextTitle) {
        identityBtn.title = nextTitle;
      }
    }
    syncPresetBadge(ctx);
    syncHomeTopbarPeekUi(doc);

    syncQuietRoomTopbarBtn(doc);
    syncApiOnlineBadge(doc);
    applySheldBoundsNow();
    syncActiveDrawerHighlights();
  }

  function destroy() {
    if (boundsRaf) {
      if (typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(boundsRaf);
      } else {
        clearTimeout(boundsRaf);
      }
      boundsRaf = 0;
    }
    desktopBoundsActive = false;
    lastHadOpenNativeDrawer = false;
    lastAiConfigDrawerOpen = false;
    drawerObserver?.disconnect();
    holderChildrenObserver?.disconnect();
    extDrawerAttrObserver?.disconnect();
    presetSelectObserver?.disconnect();
    apiOnlineObserver?.disconnect();
    bodyCompatObserver?.disconnect();
    topBarResizeObserver?.disconnect();
    sheldResizeObserver?.disconnect();
    sheldAttrObserver?.disconnect();
    sheldChildrenObserver?.disconnect();
    drawerObserver = null;
    holderChildrenObserver = null;
    extDrawerAttrObserver = null;
    observedDrawerContents = new WeakSet();
    observedExtDrawers = new WeakSet();
    extDrawerButtons.clear();
    lastExtDrawerSig = '';
    extDrawersWrap = null;
    btnGames = null;
    btnApi = null;
    btnApiAlert = null;
    btnRightWorld = null;
    btnBackgrounds = null;
    presetSelectObserver = null;
    apiOnlineObserver = null;
    bodyCompatObserver = null;
    topBarResizeObserver = null;
    sheldResizeObserver = null;
    sheldAttrObserver = null;
    sheldChildrenObserver = null;
    globalThis.removeEventListener?.('resize', onWindowResize);
    if (boundHolder) {
      boundHolder.removeEventListener('change', onHolderChange);
      boundHolder.removeEventListener('click', onNativeHolderClickCapture, true);
      boundHolder = null;
    }
    const doc = globalThis.document;
    unbindHomePeekListeners();
    homeTopbarPeek = false;
    resetPullVisual();
    topbarSwipeStart = null;
    doc?.removeEventListener?.('click', onNativeWorldButtonClickCapture, true);
    doc?.removeEventListener?.('click', onDocClickCloseNativeDrawer, false);
    clearNativeBarOffset(doc);
    ensureNativeReaderButton(doc, { shellEnabled: false });
    ensureNativeGamesButton(doc, { shellEnabled: false });
    syncNativeTopbarHiddenDrawers(doc, { shellEnabled: false });
    syncNativeFormatIconTitle(doc);
    syncNativeTopbarIconHighlights(doc, { shellEnabled: false });
    syncPersonaTakeoverChrome(doc, false);
    syncOpenDrawerGeometry(doc, false);
    syncNativeDrawerCloseBars(doc, false);
    doc?.getElementById?.('top-settings-holder')?.classList?.remove?.('stm-has-open-drawer');
    doc?.body.classList.remove(
      'stm-shell-active',
      'stm-native-drawer-open',
      'stm-native-drawer-elevated',
      'stm-native-topbar',
      'stm-native-topbar-10',
      'stm-home-topbar-peek',
      'stm-sheld-top-header',
      'stm-sheld-framed',
    );
    btnHomeCollapse = null;
    btnWorld = null;
    rootEl?.remove();
    rootEl = null;
  }

  return {
    openPersona: () => openPersonaStudio({ toggleIfAlreadyOpen: false }),
    isHomeTopbarPeekOpen: () => Boolean(homeTopbarPeek),
    collapseHomeTopbar: () => setHomeTopbarPeek(false, { closePanels: true }),
    syncNativeBarOffset: () => {
      const cur = store.get();
      if (cur?.shellEnabled && cur?.topbarMode === 'native') {
        syncNativeBarOffsetNow(globalThis.document);
      }
    },
    syncSheldLayoutClasses: () => {
      syncSheldTopHeaderClass(globalThis.document, Boolean(store.get()?.shellEnabled));
    },
    refresh,
    destroy,
  };
}
