/**
 * SillyTavern 伴侣 (st-mate) · 重Roll 生成前二次确认守卫
 * - 默认关闭（零监听、零性能开销）；
 * - 开启后在最新一条 AI 回复的末页右滑（`swiped-left`）或点击 `.last_mes .swipe_right`（`>`）
 *   即将真正发起新一次 AI 重Roll 生成时弹出轻量二次确认，防止手机滑屏误触白烧 Token；
 * - 平时在已有分支间左右翻看（如 1/3 -> 2/3）、第 0 楼开场白切换、用户楼层以及程序自动重Roll（如重Roll助手）均 100% 放行零打扰。
 */

import { createIconNode } from '../core/icons.js?v=1.0.8';

function isNodeVisibleForSwipe(el) {
  if (!el) return false;
  if (el.hidden || el.style?.display === 'none' || el.style?.visibility === 'hidden') {
    return false;
  }
  if (typeof globalThis.getComputedStyle === 'function') {
    try {
      const cs = globalThis.getComputedStyle(el);
      if (cs?.display === 'none' || cs?.visibility === 'hidden' || cs?.opacity === '0') {
        return false;
      }
    } catch {
      // ignore
    }
  }
  return true;
}

/**
 * 纯判断函数：当前这次滑动或点击 `>` 是否会真正触发最新 AI 回复的新一次重Roll 生成。
 */
export function shouldPromptRerollConfirm({
  settings,
  ctx,
  triggerSource = 'click',
  targetEl = null,
  swipeBtnEl = null,
  doc = globalThis.document,
} = {}) {
  if (!settings?.shellEnabled || !settings?.confirmReroll) {
    return { shouldPrompt: false, reason: 'disabled' };
  }

  const chat = Array.isArray(ctx?.chat) ? ctx.chat : [];
  const lastIdx = chat.length - 1;
  if (lastIdx <= 0) {
    // 第 0 楼为开场白（或空聊天），翻开场白绝不调用模型接口
    return { shouldPrompt: false, reason: 'opening_or_empty' };
  }

  const lastMes = chat[lastIdx];
  if (!lastMes || lastMes.is_user || lastMes.is_system) {
    return { shouldPrompt: false, reason: 'not_ai_reply' };
  }

  if (triggerSource === 'swipe') {
    // 宿主原生滑动手势已关闭时，swiped-left 本身不会触发重Roll，无需弹窗
    if (ctx?.powerUserSettings?.gestures === false) {
      return { shouldPrompt: false, reason: 'gestures_disabled' };
    }
    if (doc?.getElementById?.('curEditTextarea')) {
      return { shouldPrompt: false, reason: 'editing' };
    }
    if (targetEl && typeof targetEl.closest === 'function' && !targetEl.closest('#sheld')) {
      return { shouldPrompt: false, reason: 'outside_sheld' };
    }
  }

  const rightBtn =
    swipeBtnEl ||
    doc?.querySelector?.('#chat .mes.last_mes .swipe_right') ||
    doc?.getElementById?.('chat')?.querySelector?.('.last_mes')?.querySelector?.('.swipe_right') ||
    null;
  if (!rightBtn || !isNodeVisibleForSwipe(rightBtn)) {
    return { shouldPrompt: false, reason: 'no_visible_swipe_btn' };
  }

  const swipesLen = Array.isArray(lastMes.swipes) ? lastMes.swipes.length : 0;
  const curSwipeId = Number.isInteger(lastMes.swipe_id) ? lastMes.swipe_id : 0;
  if (swipesLen > 1 && curSwipeId < swipesLen - 1) {
    // 仅在已有分支之间向后翻看（如 1/3 -> 2/3），不发起新生成，零打扰直接放行
    return {
      shouldPrompt: false,
      reason: 'browsing_existing_swipes',
      swipeIndex: curSwipeId,
      swipesLen,
    };
  }

  return {
    shouldPrompt: true,
    reason: 'new_swipe_generation',
    lastIdx,
    swipeIndex: curSwipeId,
    swipesLen: Math.max(1, swipesLen),
    rightBtn,
  };
}

export function createRerollConfirmGuard({
  getContext,
  store,
  isBlockedByOverlay = null,
} = {}) {
  let mounted = false;
  let bypassNextTrigger = false;
  let activeOverlay = null;
  let keydownHandler = null;

  function closeModal() {
    if (keydownHandler && globalThis.document) {
      globalThis.document.removeEventListener('keydown', keydownHandler, true);
      keydownHandler = null;
    }
    if (activeOverlay) {
      activeOverlay.remove?.();
      activeOverlay = null;
    }
  }

  function triggerConfirmedReroll(rightBtn) {
    const ctx = getContext?.();
    bypassNextTrigger = true;
    try {
      if (typeof ctx?.swipe?.right === 'function') {
        void ctx.swipe.right();
        return;
      }
      if (rightBtn && typeof rightBtn.click === 'function') {
        rightBtn.click();
      }
    } finally {
      setTimeout(() => {
        bypassNextTrigger = false;
      }, 60);
    }
  }

  function openConfirmModal({ triggerSource, rightBtn, swipesLen }) {
    const doc = globalThis.document;
    if (!doc?.body) return;
    closeModal();

    const overlay = doc.createElement('div');
    overlay.className = 'stm-reroll-confirm-backdrop';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '重Roll 生成前确认');

    const card = doc.createElement('div');
    card.className = 'stm-reroll-confirm-card';

    const head = doc.createElement('div');
    head.className = 'stm-reroll-confirm-head';
    const iconWrap = doc.createElement('span');
    iconWrap.className = 'stm-reroll-confirm-icon';
    iconWrap.append(createIconNode(doc, 'spark', 'stm-inline-svg'));
    const title = doc.createElement('strong');
    title.className = 'stm-reroll-confirm-title';
    title.textContent = '要发起新的重Roll 生成吗？';
    head.append(iconWrap, title);

    const desc = doc.createElement('p');
    desc.className = 'stm-reroll-confirm-desc';
    const nextNum = Math.max(2, (Number(swipesLen) || 1) + 1);
    desc.textContent =
      triggerSource === 'swipe'
        ? `刚刚触发了右滑重Roll，确认后将向模型请求生成第 ${nextNum} 条回复（翻看已有分支不会弹出此提示）。`
        : `当前已在最后一条分支，确认后将向模型请求生成第 ${nextNum} 条回复（翻看已有分支不会弹出此提示）。`;

    const actions = doc.createElement('div');
    actions.className = 'stm-reroll-confirm-actions';

    const cancelBtn = doc.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'stm-reroll-confirm-btn stm-reroll-confirm-cancel';
    cancelBtn.textContent = '取消';
    cancelBtn.addEventListener('click', () => {
      closeModal();
    });

    const okBtn = doc.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'stm-reroll-confirm-btn stm-reroll-confirm-ok';
    okBtn.textContent = '确认重Roll';
    okBtn.addEventListener('click', () => {
      closeModal();
      triggerConfirmedReroll(rightBtn);
    });

    actions.append(cancelBtn, okBtn);
    card.append(head, desc, actions);
    overlay.append(card);

    overlay.addEventListener('click', evt => {
      if (evt.target === overlay) {
        closeModal();
      }
    });

    keydownHandler = evt => {
      if (evt.key === 'Escape') {
        evt.preventDefault();
        evt.stopPropagation();
        closeModal();
      }
    };
    doc.addEventListener('keydown', keydownHandler, true);

    doc.body.appendChild(overlay);
    activeOverlay = overlay;
    cancelBtn.focus?.();
  }

  function hasHostPopupOpen(doc) {
    if (!doc) return false;
    if (isBlockedByOverlay?.()) return true;
    const openDialog = doc.querySelector?.('dialog[open], .popup[open], .stm-reroll-confirm-backdrop');
    return Boolean(openDialog);
  }

  function onSwipedLeftCapture(event) {
    if (bypassNextTrigger) return;
    const doc = globalThis.document;
    if (!doc || hasHostPopupOpen(doc)) return;

    const decision = shouldPromptRerollConfirm({
      settings: store.get(),
      ctx: getContext?.(),
      triggerSource: 'swipe',
      targetEl: event.target,
      doc,
    });
    if (!decision.shouldPrompt) return;

    event.preventDefault?.();
    event.stopImmediatePropagation?.();
    event.stopPropagation?.();
    openConfirmModal({
      triggerSource: 'swipe',
      rightBtn: decision.rightBtn,
      swipesLen: decision.swipesLen,
    });
  }

  function onClickCapture(event) {
    if (bypassNextTrigger) return;
    // 放行浏览器内脚本/重Roll助手派发的程序合成点击（isTrusted === false），只拦截真人手动点击或单测触发
    if (event.isTrusted === false) return;
    const doc = globalThis.document;
    if (!doc || hasHostPopupOpen(doc)) return;

    const target = event.target;
    const rightBtn = target?.closest?.('.last_mes .swipe_right') || null;
    if (!rightBtn) return;

    const decision = shouldPromptRerollConfirm({
      settings: store.get(),
      ctx: getContext?.(),
      triggerSource: 'click',
      targetEl: target,
      swipeBtnEl: rightBtn,
      doc,
    });
    if (!decision.shouldPrompt) return;

    event.preventDefault?.();
    event.stopImmediatePropagation?.();
    event.stopPropagation?.();
    openConfirmModal({
      triggerSource: 'click',
      rightBtn: decision.rightBtn,
      swipesLen: decision.swipesLen,
    });
  }

  function mount() {
    const doc = globalThis.document;
    if (!doc || mounted) return;
    doc.addEventListener('swiped-left', onSwipedLeftCapture, true);
    doc.addEventListener('click', onClickCapture, true);
    mounted = true;
  }

  function unmount() {
    closeModal();
    const doc = globalThis.document;
    if (!doc || !mounted) return;
    doc.removeEventListener('swiped-left', onSwipedLeftCapture, true);
    doc.removeEventListener('click', onClickCapture, true);
    mounted = false;
  }

  function refresh() {
    const cur = store.get();
    if (cur?.shellEnabled && cur?.confirmReroll) {
      mount();
    } else {
      unmount();
    }
  }

  function destroy() {
    unmount();
    bypassNextTrigger = false;
  }

  return {
    isOpen: () => Boolean(activeOverlay),
    close: closeModal,
    refresh,
    destroy,
  };
}
