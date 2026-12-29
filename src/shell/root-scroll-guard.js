/**
 * SillyTavern 伴侣 (st-mate) · 根页面纵向滚动锁定护盾（可选开关，默认关闭）
 * 用途：当第三方扩展的 fixed 悬浮/快捷面板（如外挂快捷栏）溢出视口底部、把根文档 scrollHeight 撑高，
 * 导致在手机端拖动底栏时整个聊天页与输入框一起刚性平移时，提供一键锁死根滚动 + 轻量归零兜底。
 * 安全护栏：
 * 1. 默认关闭（lockRootScroll: false），关闭时零监听器、零 class 写入，完全保留安卓浏览器上滑自动隐藏地址栏体验；
 * 2. 开启后在可移动 UI (.movingUI)、原版首页 (.stm-native-home) 以及 iOS / 浮层软键盘聚焦打字期间自动放行，不遮挡输入框；
 * 3. JS 归零兜底走 rAF 合并并内置短窗熔断，杜绝任意 WebView 下的滚动事件死循环。
 */

import { detectPlatform, setClassIfChanged } from '../core/env.js?v=1.1.41';

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

function isTypingElement(el) {
  if (!el || typeof el !== 'object') return false;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = String(el.type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  if (el.isContentEditable) return true;
  const ce = typeof el.getAttribute === 'function' ? el.getAttribute('contenteditable') : '';
  return ce === '' || String(ce).toLowerCase() === 'true';
}

export function createRootScrollGuard({ root = globalThis, store } = {}) {
  let active = false;
  let cleanups = [];
  let clampRaf = 0;
  let focusOutTimer = 0;
  let recentClamps = [];
  let pausedUntil = 0;

  function clearScheduledWork() {
    if (clampRaf) {
      if (typeof root?.cancelAnimationFrame === 'function') {
        root.cancelAnimationFrame(clampRaf);
      } else {
        globalThis.clearTimeout(clampRaf);
      }
      clampRaf = 0;
    }
    if (focusOutTimer) {
      globalThis.clearTimeout(focusOutTimer);
      focusOutTimer = 0;
    }
  }

  function isBlockedByHostMode(doc) {
    const cls = doc?.body?.classList;
    if (!cls) return false;
    return Boolean(cls.contains?.('movingUI') || cls.contains?.('stm-native-home'));
  }

  function shouldYieldForOverlayKeyboard(doc) {
    if (!doc || !isTypingElement(doc.activeElement)) return false;
    const platform = detectPlatform(root);
    if (platform.isIOS) return true;
    const vvH = Number(root?.visualViewport?.height || 0);
    const innerH = Number(root?.innerHeight || doc?.documentElement?.clientHeight || 0);
    if (vvH > 0 && innerH > 0 && innerH - vvH > 48) {
      return true;
    }
    return false;
  }

  function syncClasses(doc) {
    if (!doc) return;
    const yieldNow = Boolean(active && shouldYieldForOverlayKeyboard(doc));
    setClassIfChanged(doc.body, 'stm-lock-root-scroll', active);
    setClassIfChanged(doc.documentElement, 'stm-lock-root-scroll', active);
    setClassIfChanged(doc.body, 'stm-root-scroll-typing-yield', yieldNow);
    setClassIfChanged(doc.documentElement, 'stm-root-scroll-typing-yield', yieldNow);
  }

  function clampRootScrollNow() {
    const doc = root?.document;
    if (!active || !doc) return false;
    syncClasses(doc);
    if (isBlockedByHostMode(doc) || shouldYieldForOverlayKeyboard(doc)) return false;

    const scrollY = Number(
      root?.scrollY || doc.documentElement?.scrollTop || doc.body?.scrollTop || 0,
    );
    if (scrollY <= 0) return false;

    const now = Date.now();
    if (pausedUntil > now) return false;
    recentClamps = recentClamps.filter(ts => now - ts <= 400);
    if (recentClamps.length >= 8) {
      pausedUntil = now + 1500;
      recentClamps = [];
      return false;
    }
    recentClamps.push(now);

    try {
      root?.scrollTo?.(0, 0);
    } catch {
      // ignore
    }
    if (doc.documentElement && Number(doc.documentElement.scrollTop) > 0) {
      doc.documentElement.scrollTop = 0;
    }
    if (doc.body && Number(doc.body.scrollTop) > 0) {
      doc.body.scrollTop = 0;
    }
    return true;
  }

  function scheduleClamp() {
    if (!active || clampRaf) return;
    const req =
      typeof root?.requestAnimationFrame === 'function'
        ? fn => root.requestAnimationFrame(fn)
        : fn => globalThis.setTimeout(fn, 16);
    clampRaf = req(() => {
      clampRaf = 0;
      clampRootScrollNow();
    });
  }

  function start() {
    if (active) {
      clampRootScrollNow();
      return;
    }
    active = true;
    recentClamps = [];
    pausedUntil = 0;
    const doc = root?.document;
    syncClasses(doc);

    const onScroll = () => {
      if (!active) return;
      scheduleClamp();
    };
    const onVvResize = () => {
      if (!active) return;
      syncClasses(root?.document);
      scheduleClamp();
    };
    const onFocusIn = () => {
      if (!active) return;
      if (focusOutTimer) {
        globalThis.clearTimeout(focusOutTimer);
        focusOutTimer = 0;
      }
      syncClasses(root?.document);
    };
    const onFocusOut = () => {
      if (!active) return;
      syncClasses(root?.document);
      if (focusOutTimer) globalThis.clearTimeout(focusOutTimer);
      focusOutTimer = globalThis.setTimeout(() => {
        focusOutTimer = 0;
        if (!active) return;
        syncClasses(root?.document);
        clampRootScrollNow();
      }, 80);
    };

    root?.addEventListener?.('scroll', onScroll, { passive: true });
    cleanups.push(() => root?.removeEventListener?.('scroll', onScroll));

    if (root?.visualViewport?.addEventListener) {
      root.visualViewport.addEventListener('scroll', onScroll, { passive: true });
      root.visualViewport.addEventListener('resize', onVvResize, { passive: true });
      cleanups.push(() => root.visualViewport?.removeEventListener?.('scroll', onScroll));
      cleanups.push(() => root.visualViewport?.removeEventListener?.('resize', onVvResize));
    }

    if (doc?.addEventListener) {
      doc.addEventListener('focusin', onFocusIn, true);
      doc.addEventListener('focusout', onFocusOut, true);
      cleanups.push(() => doc.removeEventListener('focusin', onFocusIn, true));
      cleanups.push(() => doc.removeEventListener('focusout', onFocusOut, true));
    }

    clampRootScrollNow();
  }

  function stop() {
    clearScheduledWork();
    recentClamps = [];
    pausedUntil = 0;
    if (!active) {
      syncClasses(root?.document);
      return;
    }
    active = false;
    while (cleanups.length) {
      const off = cleanups.pop();
      off?.();
    }
    syncClasses(root?.document);
  }

  function refresh() {
    const s = store?.get?.();
    const want = Boolean(s?.shellEnabled && s?.lockRootScroll);
    if (want) start();
    else stop();
  }

  return {
    isActive: () => active,
    clampNow: clampRootScrollNow,
    refresh,
    destroy: stop,
  };
}
