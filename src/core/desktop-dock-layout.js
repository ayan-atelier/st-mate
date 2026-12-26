/**
 * ST伴侣 (st-mate) · 电脑端宽屏工作台停靠、钉住、自由拖动与边缘调宽控制器
 * - 仅在桌面宽屏 (>= 1200px) 激活；移动端/窄屏自动退回原样全宽下拉，零侵入零错位；
 * - 默认 mode = 'center'（保持老用户既有居中下拉习惯，升级零惊吓）；
 * - 支持一键「靠左 / 居中 / 靠右」停靠到聊天栏两侧空白区（不挡正文与输入框）、
 *   「钉住常驻」（点击聊天区打字不自动收起）、顶部拖拽条自由挪动并贴边自动吸附、
 *   左右边缘拖拽无级调宽（双击还原默认宽），以及 Ctrl+S / Cmd+S 拦截顺手存盘；
 * - 超宽屏 (>= 1440px) 支持左右双侧同时展开（如左预设馆 + 右角色/世界书），互不顶关。
 */

import { svgMarkup } from './icons.js?v=1.0.34';

export const DESKTOP_DOCK_MIN_VIEWPORT = 1200;
export const DESKTOP_DUAL_SIDE_MIN_VIEWPORT = 1200;
export const DESKTOP_DOCK_DEFAULT_WIDTH = 420;
export const DESKTOP_DOCK_MIN_WIDTH = 320;
export const DESKTOP_DOCK_MAX_WIDTH = 680;
export const DESKTOP_DOCK_MIN_HEIGHT = 240;
export const DESKTOP_DOCK_MAX_HEIGHT = 3000;
const DESKTOP_FLOAT_MIN_TOP = 8;
const EDGE_SNAP_THRESHOLD = 28;
const DRAG_START_THRESHOLD = 5;

function clamp(num, min, max) {
  const n = Number(num);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function getDesktopViewportSize(win = globalThis.window || globalThis, doc = globalThis.document) {
  const vw = Number(win?.innerWidth || doc?.documentElement?.clientWidth || 0);
  const vh = Number(win?.innerHeight || doc?.documentElement?.clientHeight || 0);
  return { vw, vh };
}

export function isDesktopDockViewport(win = globalThis.window || globalThis, doc = globalThis.document) {
  const { vw } = getDesktopViewportSize(win, doc);
  return vw >= DESKTOP_DOCK_MIN_VIEWPORT;
}

export function resolveDesktopDockLayout(
  dockId,
  settings,
  { win = globalThis.window || globalThis, doc = globalThis.document } = {},
) {
  const { vw, vh } = getDesktopViewportSize(win, doc);
  const active = vw >= DESKTOP_DOCK_MIN_VIEWPORT;
  const raw = settings?.desktopDockLayouts?.[dockId];
  const rawMode =
    raw && ['center', 'left', 'right', 'float'].includes(raw.mode) ? raw.mode : 'center';
  const mode = active ? rawMode : 'center';
  const pinned = Boolean(active && mode !== 'center' && raw?.pinned);
  const maxAllowedWidth =
    vw > 0
      ? Math.max(DESKTOP_DOCK_MIN_WIDTH, Math.min(DESKTOP_DOCK_MAX_WIDTH, Math.round(vw * 0.52)))
      : DESKTOP_DOCK_MAX_WIDTH;
  const width = clamp(
    Number.isFinite(Number(raw?.width)) ? Math.round(Number(raw.width)) : DESKTOP_DOCK_DEFAULT_WIDTH,
    DESKTOP_DOCK_MIN_WIDTH,
    maxAllowedWidth,
  );
  const topAnchor =
    mode === 'left' || mode === 'right'
      ? readSideDockTopPx(mode, width, doc, win)
      : mode === 'float'
        ? DESKTOP_FLOAT_MIN_TOP
        : readMinDrawerTopPx(doc, win);
  const maxAllowedHeight =
    vh > 0
      ? Math.max(DESKTOP_DOCK_MIN_HEIGHT, Math.min(DESKTOP_DOCK_MAX_HEIGHT, Math.round(vh - topAnchor - 10)))
      : DESKTOP_DOCK_MAX_HEIGHT;
  const height =
    active && raw && raw.height !== null && raw.height !== undefined && Number.isFinite(Number(raw.height))
      ? clamp(Math.round(Number(raw.height)), DESKTOP_DOCK_MIN_HEIGHT, maxAllowedHeight)
      : null;
  const left =
    raw && raw.left !== null && raw.left !== undefined && Number.isFinite(Number(raw.left))
      ? Math.round(Number(raw.left))
      : null;
  const top =
    raw && raw.top !== null && raw.top !== undefined && Number.isFinite(Number(raw.top))
      ? Math.round(Number(raw.top))
      : null;
  return { active, vw, vh, mode, pinned, width, height, left, top };
}

/**
 * 桌面宽屏多面板共存判定：
 * - 在 >= 1200px 桌面宽屏（兼容 125%/150% Windows 缩放笔记本）下：
 *   1) 若对方工作台已「钉住」(otherPinned && otherMode !== 'center')：除非新面板强行停靠在完全相同的左/右边缘墙，
 *      否则一律保留已钉住面板继续常驻（哪怕新面板居中打开或两者都拖成自由浮窗也互不顶关）；
 *   2) 未钉住时：只要两者分别位于互不重叠的左/右侧，或至少一方是自由浮窗（且双方均非居中），同样允许同时并排展开；
 * - 窄屏 (< 1200px) 或同侧重叠时一律互斥收起，绝不堆叠遮挡。
 */
export function shouldKeepOtherDockOpen({
  openingDockId,
  openingMode,
  otherDockId,
  otherMode,
  otherPinned = false,
  viewportWidth = 0,
} = {}) {
  if (!openingDockId || !otherDockId || openingDockId === otherDockId) return false;
  if (Number(viewportWidth) < DESKTOP_DUAL_SIDE_MIN_VIEWPORT) return false;
  if (!otherMode || otherMode === 'center') return false;
  if (otherPinned) {
    const sameAnchoredWall =
      (openingMode === 'left' && otherMode === 'left') ||
      (openingMode === 'right' && otherMode === 'right');
    return !sameAnchoredWall;
  }
  if (!openingMode || openingMode === 'center') return false;
  if (openingMode === 'left' && otherMode === 'right') return true;
  if (openingMode === 'right' && otherMode === 'left') return true;
  if (openingMode === 'float' || otherMode === 'float') return true;
  return false;
}

function readMinDrawerTopPx(doc, win) {
  const fallback = 50;
  if (!doc?.body || typeof win?.getComputedStyle !== 'function') return fallback;
  try {
    const raw = String(win.getComputedStyle(doc.body).getPropertyValue('--stm-drawer-top') || '').trim();
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 240) {
      return Math.max(8, Math.round(parsed) + 6);
    }
  } catch {
    // 忽略只读宿主样式异常
  }
  return fallback;
}

function readSideDockTopPx(side, panelWidth, doc, win) {
  const { vw } = getDesktopViewportSize(win, doc);
  const fullTop = readMinDrawerTopPx(doc, win);
  if (!doc || vw < DESKTOP_DOCK_MIN_VIEWPORT) return fullTop;
  const selectors = ['.stm-topbar', '#top-settings-holder', '#top-bar'];
  let barRect = null;
  for (const sel of selectors) {
    const el = doc.querySelector?.(sel);
    if (!el || el.hidden || typeof el.getBoundingClientRect !== 'function') continue;
    if (typeof win?.getComputedStyle === 'function') {
      try {
        const cs = win.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      } catch {
        // ignore
      }
    }
    const r = el.getBoundingClientRect();
    if (r && r.width > 40 && r.height > 10 && r.height <= 140 && r.top <= 40) {
      barRect = r;
      break;
    }
  }
  if (!barRect) return 10;
  const dockLeft = side === 'left' ? 10 : Math.max(10, vw - panelWidth - 10);
  const dockRight = dockLeft + panelWidth;
  const overlapsTopBar = dockLeft < barRect.right + 6 && dockRight > barRect.left - 6;
  return overlapsTopBar ? fullTop : 10;
}

export function createDesktopDockController({
  dockId,
  title = '',
  preferredSide = 'right',
  store,
  getDockEl,
  isOpen,
  onLayoutChange,
  onQuickSave,
}) {
  let mountedDockEl = null;
  let barEl = null;
  let dragZoneEl = null;
  let modeBtns = {};
  let pinBtn = null;
  let resizeLeftEl = null;
  let resizeRightEl = null;
  let resizeBottomEl = null;
  let resizeCornerBLEl = null;
  let resizeCornerBREl = null;
  let dragState = null;
  let resizeState = null;
  const cleanups = [];
  let globalListenersBound = false;

  const safePreferredSide = preferredSide === 'left' ? 'left' : 'right';

  function getLayout() {
    return resolveDesktopDockLayout(dockId, store?.get?.(), {
      win: globalThis.window || globalThis,
      doc: globalThis.document,
    });
  }

  function persistPatch(patch) {
    const currentMap = store?.get?.()?.desktopDockLayouts || {};
    const prev = currentMap[dockId] || {};
    const nextEntry = {
      mode: prev.mode || 'center',
      pinned: Boolean(prev.pinned),
      width: Number.isFinite(Number(prev.width)) ? Number(prev.width) : DESKTOP_DOCK_DEFAULT_WIDTH,
      height:
        prev.height !== null && prev.height !== undefined && Number.isFinite(Number(prev.height))
          ? Number(prev.height)
          : null,
      left: prev.left ?? null,
      top: prev.top ?? null,
      ...patch,
    };
    if (nextEntry.mode === 'center') {
      nextEntry.pinned = false;
    }
    store?.update?.(
      {
        desktopDockLayouts: {
          ...currentMap,
          [dockId]: nextEntry,
        },
      },
      { silent: true },
    );
    applyGeometry();
    onLayoutChange?.(getLayout());
  }

  function setMode(nextMode) {
    if (!['center', 'left', 'right', 'float'].includes(nextMode)) return;
    if (nextMode === 'center') {
      persistPatch({ mode: 'center', pinned: false });
      return;
    }
    if (nextMode === 'left' || nextMode === 'right') {
      persistPatch({ mode: nextMode, left: null, top: null });
      return;
    }
    persistPatch({ mode: 'float' });
  }

  function togglePinned() {
    const layout = getLayout();
    if (!layout.active) return;
    if (layout.mode === 'center') {
      // 居中态直接点「钉住」：一步顺滑停靠到推荐侧并常驻锁定
      persistPatch({ mode: safePreferredSide, pinned: true, left: null, top: null });
      return;
    }
    persistPatch({ pinned: !layout.pinned });
  }

  function syncToolbarUi(layout) {
    if (!barEl) return;
    for (const key of ['left', 'center', 'right']) {
      const btn = modeBtns[key];
      if (!btn) continue;
      const active = layout.mode === key;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (pinBtn) {
      pinBtn.classList.toggle('is-active', Boolean(layout.pinned));
      pinBtn.setAttribute('aria-pressed', String(Boolean(layout.pinned)));
      const tip = layout.pinned
        ? '取消钉住（点击聊天区将自动收起）'
        : layout.mode === 'center'
          ? '停靠侧边并钉住常驻（点击聊天区打字不收起）'
          : '钉住常驻（点击聊天区打字时不自动收起）';
      pinBtn.title = tip;
      pinBtn.setAttribute('aria-label', tip);
    }
  }

  function bringToFront() {
    const selfDock = getDockEl?.() || mountedDockEl;
    const doc = globalThis.document;
    if (!selfDock || !doc) return;
    const all = doc.querySelectorAll?.(
      '.stm-api-dock, .stm-preset-dock, .stm-char-world-dock, .stm-reader-dock',
    );
    if (all) {
      for (const node of all) {
        node?.classList?.toggle?.('is-stm-front', node === selfDock);
      }
    }
  }

  function applyGeometry() {
    const dockEl = getDockEl?.() || mountedDockEl;
    const doc = globalThis.document;
    const win = globalThis.window || globalThis;
    if (!dockEl) return;

    const layout = getLayout();
    syncToolbarUi(layout);

    if (!layout.active) {
      delete dockEl.dataset.stmDesktopMode;
      delete dockEl.dataset.stmPinned;
      delete dockEl.dataset.stmCustomHeight;
      dockEl.style.removeProperty('--stm-side-width');
      dockEl.style.removeProperty('--stm-side-top');
      dockEl.style.removeProperty('--stm-dock-height');
      dockEl.style.removeProperty('--stm-float-left');
      dockEl.style.removeProperty('--stm-float-top');
      if (isOpen?.()) bringToFront();
      return;
    }

    if (layout.mode === 'center') {
      delete dockEl.dataset.stmDesktopMode;
      delete dockEl.dataset.stmPinned;
      dockEl.style.removeProperty('--stm-side-width');
      dockEl.style.removeProperty('--stm-side-top');
      dockEl.style.removeProperty('--stm-float-left');
      dockEl.style.removeProperty('--stm-float-top');
      if (layout.height !== null) {
        dockEl.dataset.stmCustomHeight = '1';
        dockEl.style.setProperty('--stm-dock-height', `${layout.height}px`);
      } else {
        delete dockEl.dataset.stmCustomHeight;
        dockEl.style.removeProperty('--stm-dock-height');
      }
      if (isOpen?.()) bringToFront();
      return;
    }

    dockEl.dataset.stmDesktopMode = layout.mode;
    dockEl.dataset.stmPinned = layout.pinned ? '1' : '0';
    dockEl.style.setProperty('--stm-side-width', `${layout.width}px`);

    if (layout.mode === 'float') {
      dockEl.style.removeProperty('--stm-side-top');
      const maxLeft = Math.max(8, layout.vw - layout.width - 8);
      const defaultLeft =
        safePreferredSide === 'left' ? 12 : Math.max(12, layout.vw - layout.width - 12);
      const clampedLeft = clamp(
        layout.left !== null ? layout.left : defaultLeft,
        8,
        maxLeft,
      );
      const defaultFloatTop = readSideDockTopPx(safePreferredSide, layout.width, doc, win);
      const maxTop = Math.max(DESKTOP_FLOAT_MIN_TOP, layout.vh - 180);
      const clampedTop = clamp(
        layout.top !== null ? layout.top : defaultFloatTop,
        DESKTOP_FLOAT_MIN_TOP,
        maxTop,
      );
      dockEl.style.setProperty('--stm-float-left', `${Math.round(clampedLeft)}px`);
      dockEl.style.setProperty('--stm-float-top', `${Math.round(clampedTop)}px`);
      if (layout.height !== null) {
        const floatMaxH =
          layout.vh > 0
            ? Math.max(DESKTOP_DOCK_MIN_HEIGHT, Math.round(layout.vh - clampedTop - 10))
            : DESKTOP_DOCK_MAX_HEIGHT;
        const clampedH = clamp(layout.height, DESKTOP_DOCK_MIN_HEIGHT, floatMaxH);
        dockEl.dataset.stmCustomHeight = '1';
        dockEl.style.setProperty('--stm-dock-height', `${clampedH}px`);
      } else {
        delete dockEl.dataset.stmCustomHeight;
        dockEl.style.removeProperty('--stm-dock-height');
      }
    } else {
      const sideTop = readSideDockTopPx(layout.mode, layout.width, doc, win);
      dockEl.style.setProperty('--stm-side-top', `${sideTop}px`);
      dockEl.style.removeProperty('--stm-float-left');
      dockEl.style.removeProperty('--stm-float-top');
      if (layout.height !== null) {
        const sideMaxH =
          layout.vh > 0
            ? Math.max(DESKTOP_DOCK_MIN_HEIGHT, Math.round(layout.vh - sideTop - 10))
            : DESKTOP_DOCK_MAX_HEIGHT;
        const clampedH = clamp(layout.height, DESKTOP_DOCK_MIN_HEIGHT, sideMaxH);
        dockEl.dataset.stmCustomHeight = '1';
        dockEl.style.setProperty('--stm-dock-height', `${clampedH}px`);
      } else {
        delete dockEl.dataset.stmCustomHeight;
        dockEl.style.removeProperty('--stm-dock-height');
      }
    }
    if (isOpen?.()) bringToFront();
  }

  function startDrag(evt) {
    if (evt.button !== undefined && evt.button !== 0) return;
    const layout = getLayout();
    if (!layout.active) return;
    const dockEl = getDockEl?.() || mountedDockEl;
    if (!dockEl || typeof dockEl.getBoundingClientRect !== 'function') return;
    const rect = dockEl.getBoundingClientRect();
    const startW =
      layout.mode === 'center'
        ? clamp(Math.round(rect.width || layout.width), DESKTOP_DOCK_MIN_WIDTH, DESKTOP_DOCK_MAX_WIDTH)
        : layout.width;
    dragState = {
      pointerId: evt.pointerId,
      startX: Number(evt.clientX || 0),
      startY: Number(evt.clientY || 0),
      originLeft: Number(rect.left || 0),
      originTop: Number(rect.top || readMinDrawerTopPx(globalThis.document, globalThis.window || globalThis)),
      width: startW,
      moved: false,
      lastLeft: Number(rect.left || 0),
      lastTop: Number(rect.top || 0),
    };
  }

  function startResize(edge, evt) {
    if (evt.button !== undefined && evt.button !== 0) return;
    const layout = getLayout();
    if (!layout.active) return;
    if (layout.mode === 'center' && edge !== 'bottom') return;
    const dockEl = getDockEl?.() || mountedDockEl;
    if (!dockEl) return;
    evt.preventDefault?.();
    evt.stopPropagation?.();
    const minTop = readMinDrawerTopPx(globalThis.document, globalThis.window || globalThis);
    const rect =
      typeof dockEl.getBoundingClientRect === 'function'
        ? dockEl.getBoundingClientRect()
        : { left: layout.left || 10, top: layout.top || minTop, width: layout.width, height: layout.height || 520 };
    const startHeight =
      layout.height !== null
        ? layout.height
        : Math.max(DESKTOP_DOCK_MIN_HEIGHT, Math.round(Number(rect.height) || 520));
    resizeState = {
      edge,
      startX: Number(evt.clientX || 0),
      startY: Number(evt.clientY || 0),
      startWidth: layout.width,
      startHeight,
      startLeft: Number(rect.left || 0),
      startTop: Number(rect.top || minTop),
      mode: layout.mode,
      lastWidth: layout.width,
      lastHeight: startHeight,
      lastLeft: Number(rect.left || 0),
    };
    dockEl.classList.add('is-stm-resizing');
  }

  function onGlobalPointerMove(evt) {
    const dockEl = getDockEl?.() || mountedDockEl;
    const win = globalThis.window || globalThis;
    const doc = globalThis.document;
    if (!dockEl) return;

    if (dragState) {
      const dx = Number(evt.clientX || 0) - dragState.startX;
      const dy = Number(evt.clientY || 0) - dragState.startY;
      if (!dragState.moved && Math.hypot(dx, dy) < DRAG_START_THRESHOLD) {
        return;
      }
      if (!dragState.moved) {
        dragState.moved = true;
        dockEl.classList.add('is-stm-dragging');
        dockEl.dataset.stmDesktopMode = 'float';
        dockEl.style.setProperty('--stm-side-width', `${dragState.width}px`);
      }
      const { vw, vh } = getDesktopViewportSize(win, doc);
      const nextLeft = clamp(dragState.originLeft + dx, 8, Math.max(8, vw - dragState.width - 8));
      const nextTop = clamp(
        dragState.originTop + dy,
        DESKTOP_FLOAT_MIN_TOP,
        Math.max(DESKTOP_FLOAT_MIN_TOP, vh - 160),
      );
      dragState.lastLeft = Math.round(nextLeft);
      dragState.lastTop = Math.round(nextTop);
      dockEl.style.setProperty('--stm-float-left', `${dragState.lastLeft}px`);
      dockEl.style.setProperty('--stm-float-top', `${dragState.lastTop}px`);
      return;
    }

    if (resizeState) {
      const dx = Number(evt.clientX || 0) - resizeState.startX;
      const dy = Number(evt.clientY || 0) - resizeState.startY;
      const { vw, vh } = getDesktopViewportSize(win, doc);
      const maxAllowedW = Math.max(
        DESKTOP_DOCK_MIN_WIDTH,
        Math.min(DESKTOP_DOCK_MAX_WIDTH, Math.round(vw * 0.56)),
      );
      const hasRight = resizeState.edge === 'right' || resizeState.edge === 'bottom-right';
      const hasLeft = resizeState.edge === 'left' || resizeState.edge === 'bottom-left';
      const hasBottom =
        resizeState.edge === 'bottom' ||
        resizeState.edge === 'bottom-left' ||
        resizeState.edge === 'bottom-right';

      if (hasRight) {
        const nextW = clamp(Math.round(resizeState.startWidth + dx), DESKTOP_DOCK_MIN_WIDTH, maxAllowedW);
        resizeState.lastWidth = nextW;
        dockEl.style.setProperty('--stm-side-width', `${nextW}px`);
      } else if (hasLeft) {
        const rawW = Math.round(resizeState.startWidth - dx);
        const nextW = clamp(rawW, DESKTOP_DOCK_MIN_WIDTH, maxAllowedW);
        resizeState.lastWidth = nextW;
        dockEl.style.setProperty('--stm-side-width', `${nextW}px`);
        if (resizeState.mode === 'float') {
          const deltaW = nextW - resizeState.startWidth;
          const nextLeft = clamp(
            Math.round(resizeState.startLeft - deltaW),
            8,
            Math.max(8, vw - nextW - 8),
          );
          resizeState.lastLeft = nextLeft;
          dockEl.style.setProperty('--stm-float-left', `${nextLeft}px`);
        }
      }

      if (hasBottom) {
        const maxAllowedH =
          vh > 0
            ? Math.max(
                DESKTOP_DOCK_MIN_HEIGHT,
                Math.min(DESKTOP_DOCK_MAX_HEIGHT, Math.round(vh - resizeState.startTop - 10)),
              )
            : DESKTOP_DOCK_MAX_HEIGHT;
        const nextH = clamp(
          Math.round(resizeState.startHeight + dy),
          DESKTOP_DOCK_MIN_HEIGHT,
          maxAllowedH,
        );
        resizeState.lastHeight = nextH;
        dockEl.dataset.stmCustomHeight = '1';
        dockEl.style.setProperty('--stm-dock-height', `${nextH}px`);
      }
    }
  }

  function onGlobalPointerUp() {
    const dockEl = getDockEl?.() || mountedDockEl;
    const win = globalThis.window || globalThis;
    const doc = globalThis.document;

    if (dragState) {
      const finished = dragState;
      dragState = null;
      dockEl?.classList?.remove?.('is-stm-dragging');
      if (finished.moved) {
        const { vw } = getDesktopViewportSize(win, doc);
        if (finished.lastLeft <= EDGE_SNAP_THRESHOLD) {
          persistPatch({ mode: 'left', width: finished.width, left: null, top: null });
        } else if (vw > 0 && vw - (finished.lastLeft + finished.width) <= EDGE_SNAP_THRESHOLD) {
          persistPatch({ mode: 'right', width: finished.width, left: null, top: null });
        } else {
          persistPatch({
            mode: 'float',
            width: finished.width,
            left: finished.lastLeft,
            top: finished.lastTop,
          });
        }
      }
      return;
    }

    if (resizeState) {
      const finished = resizeState;
      resizeState = null;
      dockEl?.classList?.remove?.('is-stm-resizing');
      const patch = {};
      const hasHoriz = finished.edge !== 'bottom';
      const hasVert =
        finished.edge === 'bottom' ||
        finished.edge === 'bottom-left' ||
        finished.edge === 'bottom-right';
      if (hasHoriz) {
        patch.width = finished.lastWidth;
        if (finished.mode === 'float') {
          patch.left = finished.lastLeft;
        }
      }
      if (hasVert) {
        patch.height = finished.lastHeight;
      }
      persistPatch(patch);
    }
  }

  function onGlobalKeyDown(evt) {
    if (!isOpen?.()) return;
    if (!(evt.ctrlKey || evt.metaKey) || evt.altKey) return;
    if (String(evt.key || '').toLowerCase() !== 's') return;
    const dockEl = getDockEl?.() || mountedDockEl;
    const doc = globalThis.document;
    if (!dockEl || !doc) return;
    // 全屏大框编辑器或弹窗激活时让位给它们自身处理
    if (doc.querySelector?.('.stm-fs-editor-overlay[open], dialog.stm-dialog[open]')) return;
    const activeEl = doc.activeElement;
    const focusInside = Boolean(activeEl && dockEl.contains?.(activeEl));
    const focusInChatInput = Boolean(
      activeEl &&
        (activeEl.id === 'send_textarea' || activeEl.closest?.('#form_sheld, #chat')),
    );
    // 焦点在当前工作台内，或当前工作台未钉住（是唯一前台工作台且焦点未落在聊天框内）时，拦截 Ctrl+S 立即存盘
    const layout = getLayout();
    if (!focusInside && (layout.pinned || focusInChatInput)) return;
    evt.preventDefault?.();
    evt.stopPropagation?.();
    void onQuickSave?.();
  }

  function onGlobalResize() {
    if (!mountedDockEl) return;
    applyGeometry();
  }

  function bindGlobalListeners() {
    if (globalListenersBound) return;
    const doc = globalThis.document;
    const win = globalThis.window || globalThis;
    if (!doc) return;
    globalListenersBound = true;
    doc.addEventListener('pointermove', onGlobalPointerMove, true);
    doc.addEventListener('pointerup', onGlobalPointerUp, true);
    doc.addEventListener('pointercancel', onGlobalPointerUp, true);
    doc.addEventListener('keydown', onGlobalKeyDown, true);
    win?.addEventListener?.('resize', onGlobalResize, { passive: true });
    cleanups.push(
      () => doc.removeEventListener('pointermove', onGlobalPointerMove, true),
      () => doc.removeEventListener('pointerup', onGlobalPointerUp, true),
      () => doc.removeEventListener('pointercancel', onGlobalPointerUp, true),
      () => doc.removeEventListener('keydown', onGlobalKeyDown, true),
      () => win?.removeEventListener?.('resize', onGlobalResize),
    );
  }

  function mountInto(dockEl) {
    const doc = globalThis.document;
    if (!doc || !dockEl) return;
    mountedDockEl = dockEl;
    bindGlobalListeners();
    if (!dockEl.dataset.stmFrontFocusBound) {
      dockEl.dataset.stmFrontFocusBound = '1';
      dockEl.addEventListener('pointerdown', () => {
        if (isOpen?.()) bringToFront();
      });
    }

    if (!barEl || barEl.parentNode !== dockEl) {
      barEl = doc.createElement('div');
      barEl.className = 'stm-dock-desktop-bar';
      barEl.dataset.dockId = dockId;

      dragZoneEl = doc.createElement('div');
      dragZoneEl.className = 'stm-dock-drag-zone';
      dragZoneEl.title = '按住拖动可自由挪动位置，拖到屏幕左右边缘自动贴边停靠（双击快捷停靠/还原）';
      const gripIcon = doc.createElement('span');
      gripIcon.className = 'stm-dock-grip-icon';
      gripIcon.innerHTML = svgMarkup('grip');
      const titleEl = doc.createElement('span');
      titleEl.className = 'stm-dock-desktop-title';
      titleEl.textContent = title;
      dragZoneEl.append(gripIcon, titleEl);
      dragZoneEl.addEventListener('pointerdown', startDrag);
      dragZoneEl.addEventListener('dblclick', () => {
        const cur = getLayout();
        setMode(cur.mode === 'center' ? safePreferredSide : 'center');
      });

      const tools = doc.createElement('div');
      tools.className = 'stm-dock-desktop-tools';

      const segGroup = doc.createElement('div');
      segGroup.className = 'stm-dock-mode-seg';
      segGroup.setAttribute('role', 'group');
      segGroup.setAttribute('aria-label', '桌面停靠位置');

      modeBtns = {};
      const modes = [
        { id: 'left', icon: 'dockleft', tip: '停靠到左侧（不挡中间聊天）' },
        { id: 'center', icon: 'dockcenter', tip: '居中对齐聊天栏' },
        { id: 'right', icon: 'dockright', tip: '停靠到右侧（不挡中间聊天）' },
      ];
      for (const m of modes) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'stm-dock-mode-btn';
        btn.dataset.dockMode = m.id;
        btn.title = m.tip;
        btn.setAttribute('aria-label', m.tip);
        btn.innerHTML = svgMarkup(m.icon);
        btn.addEventListener('click', evt => {
          evt.preventDefault?.();
          evt.stopPropagation?.();
          setMode(m.id);
        });
        modeBtns[m.id] = btn;
        segGroup.append(btn);
      }

      pinBtn = doc.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'stm-dock-pin-btn';
      pinBtn.innerHTML = svgMarkup('pin');
      pinBtn.addEventListener('click', evt => {
        evt.preventDefault?.();
        evt.stopPropagation?.();
        togglePinned();
      });

      tools.append(segGroup, pinBtn);
      barEl.append(dragZoneEl, tools);
      if (typeof dockEl.prepend === 'function') {
        dockEl.prepend(barEl);
      } else {
        dockEl.insertBefore?.(barEl, dockEl.firstChild || null);
      }
    }

    if (!resizeLeftEl || resizeLeftEl.parentNode !== dockEl) {
      resizeLeftEl = doc.createElement('div');
      resizeLeftEl.className = 'stm-dock-resize-handle is-left';
      resizeLeftEl.title = '左右拖动调整宽度（双击还原默认宽）';
      resizeLeftEl.addEventListener('pointerdown', evt => startResize('left', evt));
      resizeLeftEl.addEventListener('dblclick', () => persistPatch({ width: DESKTOP_DOCK_DEFAULT_WIDTH }));
      dockEl.append(resizeLeftEl);
    }

    if (!resizeRightEl || resizeRightEl.parentNode !== dockEl) {
      resizeRightEl = doc.createElement('div');
      resizeRightEl.className = 'stm-dock-resize-handle is-right';
      resizeRightEl.title = '左右拖动调整宽度（双击还原默认宽）';
      resizeRightEl.addEventListener('pointerdown', evt => startResize('right', evt));
      resizeRightEl.addEventListener('dblclick', () => persistPatch({ width: DESKTOP_DOCK_DEFAULT_WIDTH }));
      dockEl.append(resizeRightEl);
    }

    if (!resizeBottomEl || resizeBottomEl.parentNode !== dockEl) {
      resizeBottomEl = doc.createElement('div');
      resizeBottomEl.className = 'stm-dock-resize-handle is-bottom';
      resizeBottomEl.title = '上下拖动调整高度（双击还原默认高度）';
      resizeBottomEl.addEventListener('pointerdown', evt => startResize('bottom', evt));
      resizeBottomEl.addEventListener('dblclick', () => persistPatch({ height: null }));
      dockEl.append(resizeBottomEl);
    }

    if (!resizeCornerBLEl || resizeCornerBLEl.parentNode !== dockEl) {
      resizeCornerBLEl = doc.createElement('div');
      resizeCornerBLEl.className = 'stm-dock-resize-handle is-corner-bl';
      resizeCornerBLEl.title = '拖拽左下角同时调整宽高（双击还原默认）';
      resizeCornerBLEl.addEventListener('pointerdown', evt => startResize('bottom-left', evt));
      resizeCornerBLEl.addEventListener('dblclick', () =>
        persistPatch({ width: DESKTOP_DOCK_DEFAULT_WIDTH, height: null }),
      );
      dockEl.append(resizeCornerBLEl);
    }

    if (!resizeCornerBREl || resizeCornerBREl.parentNode !== dockEl) {
      resizeCornerBREl = doc.createElement('div');
      resizeCornerBREl.className = 'stm-dock-resize-handle is-corner-br';
      resizeCornerBREl.title = '拖拽右下角同时调整宽高（双击还原默认）';
      resizeCornerBREl.addEventListener('pointerdown', evt => startResize('bottom-right', evt));
      resizeCornerBREl.addEventListener('dblclick', () =>
        persistPatch({ width: DESKTOP_DOCK_DEFAULT_WIDTH, height: null }),
      );
      dockEl.append(resizeCornerBREl);
    }

    applyGeometry();
  }

  function shouldIgnoreOutsideDismiss() {
    const layout = getLayout();
    return Boolean(layout.active && layout.mode !== 'center' && layout.pinned);
  }

  function shouldIgnoreOutsidePointerDown(elTarget) {
    if (shouldIgnoreOutsideDismiss()) return true;
    const layout = getLayout();
    if (!layout.active || layout.vw < DESKTOP_DUAL_SIDE_MIN_VIEWPORT || layout.mode === 'center') {
      return false;
    }
    // 点击顶栏切换其他伴侣工作台按钮时，交由 onBeforeOpen -> closeConflictingDocks 决定是否并排共存，不在 pointerdown 抢先误杀
    if (
      elTarget?.closest?.(
        '#ai-config-button > .drawer-toggle, #sys-settings-button > .drawer-toggle, #rightNavHolder > .drawer-toggle, #WI-SP-button > .drawer-toggle, #stm-native-reader-button > .drawer-toggle, .stm-topbar-preset, .stm-topbar-api-btn, .stm-topbar-identity, .stm-topbar-reader-btn',
      )
    ) {
      return true;
    }
    const otherDock = elTarget?.closest?.(
      '.stm-api-dock, .stm-preset-dock, .stm-char-world-dock, .stm-reader-dock',
    );
    const selfDock = getDockEl?.() || mountedDockEl;
    if (otherDock && selfDock && otherDock !== selfDock) {
      const otherMode = otherDock.dataset?.stmDesktopMode || 'center';
      if (otherMode !== 'center' && (otherMode !== layout.mode || otherMode === 'float')) {
        return true;
      }
    }
    return false;
  }

  function shouldIgnoreEscapeKey(activeEl) {
    if (!shouldIgnoreOutsideDismiss()) return false;
    const selfDock = getDockEl?.() || mountedDockEl;
    if (activeEl && selfDock?.contains?.(activeEl)) return false;
    return true;
  }

  function destroy() {
    dragState = null;
    resizeState = null;
    while (cleanups.length) {
      const off = cleanups.pop();
      off?.();
    }
    globalListenersBound = false;
    barEl?.remove?.();
    resizeLeftEl?.remove?.();
    resizeRightEl?.remove?.();
    resizeBottomEl?.remove?.();
    resizeCornerBLEl?.remove?.();
    resizeCornerBREl?.remove?.();
    barEl = null;
    dragZoneEl = null;
    modeBtns = {};
    pinBtn = null;
    resizeLeftEl = null;
    resizeRightEl = null;
    resizeBottomEl = null;
    resizeCornerBLEl = null;
    resizeCornerBREl = null;
    if (mountedDockEl) {
      delete mountedDockEl.dataset.stmDesktopMode;
      delete mountedDockEl.dataset.stmPinned;
      delete mountedDockEl.dataset.stmCustomHeight;
      mountedDockEl.classList?.remove?.('is-stm-dragging', 'is-stm-resizing');
      mountedDockEl.style?.removeProperty?.('--stm-side-width');
      mountedDockEl.style?.removeProperty?.('--stm-side-top');
      mountedDockEl.style?.removeProperty?.('--stm-dock-height');
      mountedDockEl.style?.removeProperty?.('--stm-float-left');
      mountedDockEl.style?.removeProperty?.('--stm-float-top');
      mountedDockEl = null;
    }
  }

  return {
    dockId,
    mountInto,
    applyGeometry,
    bringToFront,
    getLayout,
    setMode,
    togglePinned,
    shouldIgnoreOutsideDismiss,
    shouldIgnoreOutsidePointerDown,
    shouldIgnoreEscapeKey,
    destroy,
  };
}
