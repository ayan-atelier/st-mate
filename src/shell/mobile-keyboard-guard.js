/**
 * SillyTavern 伴侣 (st-mate) · 移动端防键盘乱弹护盾
 *
 * 解决痛点（针对 SillyTavern 本体 script.js 两处移动端抢焦点逻辑）：
 * 1. 点击「发送 / 重生成 / 继续 / 扮演」后，酒馆本体会按 `S_TAPreviouslyFocused`
 *    代码调用 `$('#send_textarea').trigger('focus')`，导致手机端软键盘刚往下缩又被强行弹回（一伸一缩）；
 * 2. 打开或切换聊天后，酒馆本体会延迟约 300ms 自动 `$('#send_textarea').trigger('click').trigger('focus')`，
 *    导致刚进卡想看开场白时软键盘平白无故弹出挡住半屏。
 *
 * 安全红线：
 * - 仅在真实移动端/触控窄屏环境激活，桌面电脑端 100% 零干预；
 * - 用户手指一旦亲手触碰 `#send_textarea`，立刻清零屏蔽窗并原速放行，绝不拖慢或拦截主动打字；
 * - 仅拦截真实触控触发的发送/重生成/切卡短窗口，对蓝牙外接键盘合成事件与 QR/输入助手不误伤；
 * - 零 DOM 写入、零 MutationObserver，完全在捕获阶段轻量拦截并在停用时彻底卸载监听。
 */

import { detectPlatform } from '../core/env.js?v=1.0.8';

export const SEND_ACTION_SUPPRESS_MS = 900;
export const CHAT_OPEN_SUPPRESS_MS = 1200;
export const GENERATION_SUPPRESS_MS = 600;

const ACTION_TRIGGER_SELECTORS = [
  '#send_but',
  '#mes_stop',
  '#option_regenerate',
  '#option_continue',
  '#mes_continue',
  '#mes_impersonate',
  '[data-stm-floor-action="regenerate"]',
  '[data-stm-floor-action="continue"]',
].join(', ');

/**
 * 判断当前运行环境是否属于需要防软键盘乱弹的移动端/触控窄屏。
 * 桌面电脑端（即使窗口拉窄但无触控点）严格返回 false，保持原生键盘焦点体验。
 */
export function shouldEnableMobileKeyboardGuard(root = globalThis) {
  const platform = detectPlatform(root);
  if (platform.isIOS || platform.isAndroid) return true;
  const maxTouchPoints = Number(root?.navigator?.maxTouchPoints || 0);
  let coarsePointer = false;
  try {
    coarsePointer = Boolean(root?.matchMedia?.('(pointer: coarse)')?.matches);
  } catch {
    coarsePointer = false;
  }
  return Boolean(platform.isNarrowViewport && (maxTouchPoints > 0 || coarsePointer));
}

function isSendTextareaTarget(node) {
  if (!node) return false;
  if (node.id === 'send_textarea') return true;
  if (typeof node.closest === 'function') {
    return Boolean(node.closest('#send_textarea'));
  }
  return false;
}

function isActionTriggerTarget(node) {
  if (!node) return false;
  const id = String(node.id || '');
  if (
    id === 'send_but' ||
    id === 'mes_stop' ||
    id === 'option_regenerate' ||
    id === 'option_continue' ||
    id === 'mes_continue' ||
    id === 'mes_impersonate'
  ) {
    return true;
  }
  if (typeof node.closest === 'function') {
    try {
      return Boolean(node.closest(ACTION_TRIGGER_SELECTORS));
    } catch {
      return false;
    }
  }
  return false;
}

export function createMobileKeyboardGuard({
  root = globalThis,
  store,
  now = () => Date.now(),
} = {}) {
  let active = false;
  let suppressStartedAt = 0;
  let suppressUntil = 0;
  let lastDirectUserTouchAt = 0;
  const cleanups = [];
  const pendingTimers = new Set();

  function setTimer(fn, delayMs) {
    const sched = typeof root?.setTimeout === 'function' ? root.setTimeout.bind(root) : setTimeout;
    const tid = sched(() => {
      pendingTimers.delete(tid);
      fn();
    }, delayMs);
    pendingTimers.add(tid);
    return tid;
  }

  function clearAllTimers() {
    const cancel = typeof root?.clearTimeout === 'function' ? root.clearTimeout.bind(root) : clearTimeout;
    for (const tid of pendingTimers) {
      try {
        cancel(tid);
      } catch {
        // ignore
      }
    }
    pendingTimers.clear();
  }

  function armSuppress(durationMs) {
    const t = now();
    suppressStartedAt = t;
    suppressUntil = Math.max(suppressUntil, t + durationMs);
  }

  function hasFreshUserTouch(t = now()) {
    return lastDirectUserTouchAt >= suppressStartedAt && t - lastDirectUserTouchAt <= 600;
  }

  function blurTextareaIfSuppressed(target) {
    const doc = root?.document;
    const textarea = target || doc?.getElementById?.('send_textarea') || null;
    if (!active || !textarea) return;
    const t = now();
    if (t >= suppressUntil || hasFreshUserTouch(t)) return;
    if (doc?.activeElement && doc.activeElement !== textarea) return;
    if (typeof textarea.blur === 'function') {
      try {
        textarea.blur();
      } catch {
        // ignore
      }
    }
  }

  function onUserPointerOrTouchCapture(evt) {
    if (!active) return;
    // 忽略脚本合成的 click/touch，只认用户真实手指交互
    if (evt?.isTrusted === false) return;
    const target = evt?.target;
    if (!target) return;

    if (isSendTextareaTarget(target)) {
      lastDirectUserTouchAt = now();
      suppressUntil = 0;
      return;
    }

    if (isActionTriggerTarget(target)) {
      armSuppress(SEND_ACTION_SUPPRESS_MS);
    }
  }

  function onDocClickCapture(evt) {
    if (!active) return;
    if (evt?.isTrusted === false) return;
    const target = evt?.target;
    if (!target) return;

    if (isSendTextareaTarget(target)) {
      lastDirectUserTouchAt = now();
      suppressUntil = 0;
      return;
    }

    if (isActionTriggerTarget(target)) {
      armSuppress(SEND_ACTION_SUPPRESS_MS);
      // 放行原生 click 同步读完草稿并发送消息后，在下一宏任务收起键盘，避免发送键留住光标导致键盘来回伸缩
      setTimer(() => blurTextareaIfSuppressed(null), 0);
    }
  }

  function onDocFocusCapture(evt) {
    if (!active) return;
    const target = evt?.target;
    if (!target || target.id !== 'send_textarea') return;
    const t = now();
    if (t >= suppressUntil) return;
    if (hasFreshUserTouch(t)) {
      suppressUntil = 0;
      return;
    }

    evt.stopImmediatePropagation?.();
    if (typeof target.blur === 'function') {
      try {
        target.blur();
      } catch {
        // ignore
      }
    }
    setTimer(() => blurTextareaIfSuppressed(target), 32);
  }

  function start() {
    if (active) return;
    const doc = root?.document;
    if (!doc || typeof doc.addEventListener !== 'function') return;

    active = true;
    doc.addEventListener('pointerdown', onUserPointerOrTouchCapture, { capture: true, passive: true });
    doc.addEventListener('touchstart', onUserPointerOrTouchCapture, { capture: true, passive: true });
    doc.addEventListener('click', onDocClickCapture, true);
    doc.addEventListener('focus', onDocFocusCapture, true);
    doc.addEventListener('focusin', onDocFocusCapture, true);

    cleanups.push(
      () => doc.removeEventListener('pointerdown', onUserPointerOrTouchCapture, { capture: true }),
      () => doc.removeEventListener('touchstart', onUserPointerOrTouchCapture, { capture: true }),
      () => doc.removeEventListener('click', onDocClickCapture, true),
      () => doc.removeEventListener('focus', onDocFocusCapture, true),
      () => doc.removeEventListener('focusin', onDocFocusCapture, true),
    );
  }

  function stop() {
    active = false;
    suppressStartedAt = 0;
    suppressUntil = 0;
    clearAllTimers();
    while (cleanups.length > 0) {
      const off = cleanups.pop();
      try {
        off?.();
      } catch {
        // ignore
      }
    }
  }

  function refresh() {
    const s = store?.get?.();
    const want = Boolean(
      s?.shellEnabled && s?.mobileKeyboardGuard !== false && shouldEnableMobileKeyboardGuard(root),
    );
    if (want) start();
    else stop();
  }

  function handleChatChanged() {
    if (!active) return;
    armSuppress(CHAT_OPEN_SUPPRESS_MS);
    setTimer(() => blurTextareaIfSuppressed(null), 0);
  }

  function handleGenerationStarted() {
    if (!active) return;
    const t = now();
    if (t - lastDirectUserTouchAt <= 600) return;
    armSuppress(GENERATION_SUPPRESS_MS);
    setTimer(() => blurTextareaIfSuppressed(null), 0);
  }

  function destroy() {
    stop();
  }

  return {
    isActive: () => active,
    refresh,
    handleChatChanged,
    handleGenerationStarted,
    destroy,
  };
}
