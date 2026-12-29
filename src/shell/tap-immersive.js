/**
 * ST伴侣 (st-mate) · 轻触正文空白处「全屏纯享阅读」控制器
 * - 轻点正文普通文字或留白区域 -> 顶栏与底栏输入区 (#form_sheld) 同步平滑隐身；
 * - 再次轻点任意普通位置（或按 Esc） -> 顶栏与底栏同步恢复；
 * - 性能铁律：100% 走 GPU 合成层 translate3d + opacity，不改动 #sheld/#chat 宽高，不派发全局 resize，
 *   确保切换时文字 0 像素跳动、百楼长聊天与前端美化卡片 60fps 零重排！
 */

import { hasActiveChatSelection } from '../core/env.js?v=1.0.8';
import { shouldTogglePureReading } from '../core/tap-guard.js?v=1.0.64';

const COMPOSER_DEBOUNCE_MS = 100;
const COMPOSER_INFLOW_OVERLAP_MIN_PX = 6;
const COMPOSER_HEIGHT_DELTA_MIN_PX = 4;
const COMPOSER_PINGPONG_WINDOW_MS = 1500;
const COMPOSER_PINGPONG_MAX_WRITES = 4;
const COMPOSER_PINGPONG_LOCK_MS = 12000;

export function createTapImmersive({ getContext, store, isHomeCloaked, shouldSuppressTap }) {
  let active = false;
  let pointerState = null;
  let composerObserver = null;
  let composerRaf = 0;
  let composerDebounceTimer = 0;
  let observedComposer = null;
  let observedSendForm = null;
  let lastComposerHeight = 0;
  let composerWriteWindowStart = 0;
  let composerWriteCount = 0;
  let prevComposerStateSig = '';
  let lastComposerStateSig = '';
  let composerLockUntil = 0;
  const cleanups = [];

  function dismissFloatingMenus(doc) {
    for (const id of ['options', 'extensionsMenu']) {
      const menu = doc.getElementById(id);
      if (menu && menu.style.display !== 'none') {
        menu.style.display = 'none';
      }
    }
  }

  function setBodyClassIfChanged(doc, className, enabled) {
    const cl = doc?.body?.classList;
    if (!cl) return;
    const next = Boolean(enabled);
    if (typeof cl.contains === 'function' && cl.contains(className) === next) return;
    cl.toggle(className, next);
  }

  function isOnHomeView(doc = globalThis.document) {
    return Boolean(isHomeCloaked?.() || doc?.body?.classList?.contains?.('stm-native-home'));
  }

  function resetComposerOscillationGuard() {
    composerWriteWindowStart = 0;
    composerWriteCount = 0;
    prevComposerStateSig = '';
    lastComposerStateSig = '';
    composerLockUntil = 0;
  }

  function clearScheduledComposerSync() {
    if (composerDebounceTimer) {
      clearTimeout(composerDebounceTimer);
      composerDebounceTimer = 0;
    }
    if (composerRaf) {
      if (typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(composerRaf);
      } else {
        clearTimeout(composerRaf);
      }
      composerRaf = 0;
    }
  }

  function syncComposerClearance({ fromObserver = false } = {}) {
    const doc = globalThis.document;
    if (!doc) return;
    const sheld = doc.getElementById('sheld');
    const formSheld = doc.getElementById('form_sheld');
    if (!sheld || !formSheld) return;

    if (
      !store.get().shellEnabled ||
      isOnHomeView(doc) ||
      doc.body?.classList?.contains?.('movingUI')
    ) {
      setBodyClassIfChanged(doc, 'stm-composer-overlap', false);
      setBodyClassIfChanged(doc, 'stm-composer-inflow', false);
      if (lastComposerHeight !== 0) {
        lastComposerHeight = 0;
        sheld.style.removeProperty('--stm-composer-space');
      }
      resetComposerOscillationGuard();
      return;
    }

    const now = Date.now();
    if (fromObserver && composerLockUntil > now) {
      return;
    }

    const getPos = el =>
      el && typeof globalThis.getComputedStyle === 'function'
        ? String(globalThis.getComputedStyle(el)?.position || '').toLowerCase()
        : '';
    const sendForm = doc.getElementById('send_form');
    const chatEl = doc.getElementById('chat');
    const pos = getPos(formSheld);
    const sendPos = getPos(sendForm);
    const isFormInFlow = pos === 'relative' || pos === 'static';
    const isSendFloating = sendPos === 'fixed' || sendPos === 'absolute';

    const sheldRect =
      typeof sheld.getBoundingClientRect === 'function' ? sheld.getBoundingClientRect() : null;
    const formRect =
      typeof formSheld.getBoundingClientRect === 'function' ? formSheld.getBoundingClientRect() : null;
    const sendRect =
      sendForm && typeof sendForm.getBoundingClientRect === 'function'
        ? sendForm.getBoundingClientRect()
        : null;
    const chatRect =
      chatEl && typeof chatEl.getBoundingClientRect === 'function'
        ? chatEl.getBoundingClientRect()
        : null;

    // 计算本轮目标态：
    // - 文档流底栏（未悬浮）：仅当底栏切实侵入 #chat 底边 >= 6px 时才垫高，否则严格 0px；
    // - 悬浮底栏：按实际覆盖高度垫足 --stm-composer-space。
    let nextOverlap = false;
    let nextInflow = false;
    let nextSpaceVal = null; // null = 不改写；number >= 0 = 写入 px
    let nextHeightMarker = lastComposerHeight;

    if (isFormInFlow && !isSendFloating) {
      let overlap = 0;
      if (chatRect?.height > 0) {
        const composerTop =
          sendRect?.height > 0 && formRect?.height > 0
            ? Math.min(formRect.top, sendRect.top)
            : sendRect?.height > 0
              ? sendRect.top
              : formRect?.height > 0
                ? formRect.top
                : Infinity;
        if (Number.isFinite(composerTop)) {
          const rawOverlap = Math.round(chatRect.bottom - composerTop);
          if (rawOverlap >= COMPOSER_INFLOW_OVERLAP_MIN_PX && rawOverlap < 260) {
            overlap = rawOverlap;
          }
        }
      }
      if (overlap > 0) {
        nextOverlap = true;
        nextInflow = false;
        if (lastComposerHeight <= 0 || Math.abs(overlap - lastComposerHeight) >= COMPOSER_HEIGHT_DELTA_MIN_PX) {
          nextSpaceVal = overlap;
          nextHeightMarker = overlap;
        }
      } else {
        nextOverlap = false;
        nextInflow = true;
        if (lastComposerHeight !== -1) {
          nextSpaceVal = 0;
          nextHeightMarker = -1;
        }
      }
    } else {
      const activeRect = isSendFloating && sendRect?.height > 0 ? sendRect : formRect;
      let h = Math.round(
        (isSendFloating && sendForm?.offsetHeight) || formSheld.offsetHeight || activeRect?.height || 0,
      );
      if (sheldRect?.height > 0 && activeRect?.height > 0) {
        const bottomGap = Math.max(0, Math.round(sheldRect.bottom - activeRect.bottom));
        if (bottomGap > 0 && bottomGap < 240) {
          h = Math.max(h, Math.round(activeRect.height + bottomGap));
        }
        if (sendRect?.height > 0) {
          const sendCover = Math.round(sheldRect.bottom - sendRect.top);
          if (sendCover > h && sendCover < 260) {
            h = sendCover;
          }
        }
      }
      nextInflow = false;
      nextOverlap = h > 0;
      if (h > 0 && (lastComposerHeight <= 0 || Math.abs(h - lastComposerHeight) >= COMPOSER_HEIGHT_DELTA_MIN_PX)) {
        nextSpaceVal = h;
        nextHeightMarker = h;
      }
    }

    const curOverlap = Boolean(doc.body?.classList?.contains?.('stm-composer-overlap'));
    const curInflow = Boolean(doc.body?.classList?.contains?.('stm-composer-inflow'));
    const willMutate =
      curOverlap !== nextOverlap || curInflow !== nextInflow || nextSpaceVal !== null;
    if (!willMutate) return;

    const nextSig = `${nextOverlap ? 1 : 0}:${nextInflow ? 1 : 0}:${nextHeightMarker}`;

    // 防乒乓振荡熔断：当第三方扩展（如 LittleWhiteBox / 小白X）向 #chat / #form_sheld 注入元素
    // 导致修改 padding-bottom 后反向触发 ResizeObserver 构成 A -> B -> A 不收敛振荡环时，
    // 立即锁定稳定态（文档流锁回 0px，悬浮态锁住较大高度），彻底杜绝底栏反复上下滑动。
    if (fromObserver) {
      if (!composerWriteWindowStart || now - composerWriteWindowStart > COMPOSER_PINGPONG_WINDOW_MS) {
        composerWriteWindowStart = now;
        composerWriteCount = 0;
      }
      const isBounceBack =
        Boolean(prevComposerStateSig) &&
        nextSig === prevComposerStateSig &&
        nextSig !== lastComposerStateSig;
      composerWriteCount += 1;
      if (isBounceBack || composerWriteCount >= COMPOSER_PINGPONG_MAX_WRITES) {
        composerLockUntil = now + COMPOSER_PINGPONG_LOCK_MS;
        if (isFormInFlow && !isSendFloating) {
          setBodyClassIfChanged(doc, 'stm-composer-overlap', false);
          setBodyClassIfChanged(doc, 'stm-composer-inflow', true);
          lastComposerHeight = -1;
          sheld.style.setProperty('--stm-composer-space', '0px');
        }
        return;
      }
    }

    prevComposerStateSig = lastComposerStateSig;
    lastComposerStateSig = nextSig;

    setBodyClassIfChanged(doc, 'stm-composer-overlap', nextOverlap);
    setBodyClassIfChanged(doc, 'stm-composer-inflow', nextInflow);
    if (nextSpaceVal !== null) {
      lastComposerHeight = nextHeightMarker;
      sheld.style.setProperty('--stm-composer-space', `${nextSpaceVal}px`);
    }
  }

  function scheduleComposerClearance() {
    if (composerLockUntil > Date.now()) return;
    if (composerDebounceTimer) {
      clearTimeout(composerDebounceTimer);
      composerDebounceTimer = 0;
    }
    composerDebounceTimer = setTimeout(() => {
      composerDebounceTimer = 0;
      if (composerRaf) return;
      const req = globalThis.requestAnimationFrame || (fn => setTimeout(fn, 16));
      composerRaf = req(() => {
        composerRaf = 0;
        syncComposerClearance({ fromObserver: true });
      });
    }, COMPOSER_DEBOUNCE_MS);
  }

  function observeComposer() {
    const doc = globalThis.document;
    const formSheld = doc?.getElementById('form_sheld');
    const sendForm = doc?.getElementById('send_form');
    if (!formSheld || typeof globalThis.ResizeObserver !== 'function') {
      syncComposerClearance();
      return;
    }

    if (observedComposer !== formSheld || observedSendForm !== sendForm) {
      composerObserver?.disconnect();
      composerObserver = new globalThis.ResizeObserver(() => {
        scheduleComposerClearance();
      });
      composerObserver.observe(formSheld);
      if (sendForm && sendForm !== formSheld) {
        composerObserver.observe(sendForm);
      }
      observedComposer = formSheld;
      observedSendForm = sendForm;
    }
    syncComposerClearance();
  }

  function setPureReading(nextValue) {
    const doc = globalThis.document;
    if (!doc) return;
    const normalized = Boolean(nextValue && store.get().shellEnabled && !isOnHomeView(doc));
    if (active === normalized) {
      if (doc.body.classList.contains('stm-pure-reading') !== normalized) {
        doc.body.classList.toggle('stm-pure-reading', normalized);
      }
      return;
    }
    active = normalized;
    if (active) {
      dismissFloatingMenus(doc);
    }
    doc.body.classList.toggle('stm-pure-reading', active);
  }

  function onPointerDown(event) {
    if (event.isPrimary === false) {
      pointerState = null;
      return;
    }
    pointerState = {
      x: event.clientX,
      y: event.clientY,
      time: Date.now(),
      button: event.button ?? 0,
    };
  }

  function onChatClick(event) {
    if (shouldSuppressTap?.()) {
      pointerState = null;
      return;
    }

    const doc = globalThis.document;
    const chatRoot = doc?.getElementById('chat');
    if (!chatRoot) return;

    const ctx = getContext?.();
    if (!hasActiveChatSelection(ctx)) return;

    const now = Date.now();
    const gesture = pointerState
      ? {
          dx: event.clientX - pointerState.x,
          dy: event.clientY - pointerState.y,
          durationMs: Math.max(0, now - pointerState.time),
          button: event.button ?? pointerState.button ?? 0,
        }
      : {
          dx: 0,
          dy: 0,
          durationMs: 80,
          button: event.button ?? 0,
        };
    pointerState = null;

    let selectionText = '';
    try {
      selectionText = String(globalThis.getSelection?.()?.toString?.() || '');
    } catch {
      selectionText = '';
    }

    const ok = shouldTogglePureReading({
      settings: store.get(),
      isHomeView: isOnHomeView(doc),
      target: event.target,
      chatRoot,
      gesture,
      selectionText,
    });

    if (ok) {
      setPureReading(!active);
    }
  }

  function onKeyDown(event) {
    if (active && event.key === 'Escape') {
      setPureReading(false);
    }
  }

  function mount() {
    const doc = globalThis.document;
    if (!doc || cleanups.length > 0) return;

    doc.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
    doc.addEventListener('click', onChatClick, false);
    doc.addEventListener('keydown', onKeyDown, false);

    cleanups.push(
      () => doc.removeEventListener('pointerdown', onPointerDown, { capture: true }),
      () => doc.removeEventListener('click', onChatClick, false),
      () => doc.removeEventListener('keydown', onKeyDown, false),
    );
  }

  function syncTapPureEnabledClass() {
    const doc = globalThis.document;
    if (!doc?.body) return;
    const current = store.get();
    const canFloatForPureReading = Boolean(
      current.shellEnabled &&
        current.tapPureReading &&
        !isOnHomeView(doc) &&
        !(current.tapPureReadingScope === 'reading' && current.topbarMode !== 'reading'),
    );
    doc.body.classList.toggle('stm-tap-pure-enabled', canFloatForPureReading);
  }

  function refresh() {
    mount();
    syncTapPureEnabledClass();
    resetComposerOscillationGuard();
    observeComposer();
    const current = store.get();
    if (!current.shellEnabled || !current.tapPureReading || isOnHomeView(globalThis.document)) {
      setPureReading(false);
    } else if (current.tapPureReadingScope === 'reading' && current.topbarMode !== 'reading') {
      setPureReading(false);
    }
  }

  function destroy() {
    clearScheduledComposerSync();
    resetComposerOscillationGuard();
    composerObserver?.disconnect();
    composerObserver = null;
    observedComposer = null;
    observedSendForm = null;
    lastComposerHeight = 0;
    const bodyClassList = globalThis.document?.body?.classList;
    bodyClassList?.remove('stm-tap-pure-enabled');
    bodyClassList?.remove('stm-composer-overlap');
    bodyClassList?.remove('stm-composer-inflow');
    globalThis.document?.getElementById('sheld')?.style.removeProperty('--stm-composer-space');

    while (cleanups.length) {
      const off = cleanups.pop();
      off?.();
    }
    setPureReading(false);
  }

  return {
    isActive: () => active,
    exit: () => setPureReading(false),
    refresh,
    destroy,
  };
}
