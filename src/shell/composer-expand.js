/**
 * SillyTavern 伴侣 (st-mate) · 底栏输入框「打字自动满宽展开」控制器（方案 A · 动静分离）
 *
 * 行为准则：
 * 1. 未打字且输入框为空时，完全保持原版单行瘦身底栏（零多占正文阅读空间）；
 * 2. 一旦点击聚焦输入框，或框内存在草稿文本（包括替笔自动填入 / 粘贴长段），自动加上
 *    `#nonQRFormItems.stm-composer-expanded`，切换为：
 *      上排：#send_textarea 100% 满宽打字区
 *      下排：左 #leftSendForm（菜单 + 魔法棒） | 右侧对齐发图微标 + #rightSendForm（替笔 + 发送）
 * 3. 若检测到第三方美化把 #leftSendForm / #rightSendForm / #send_but / #mes_stop 设为
 *    `position: absolute / fixed`（悬浮胶囊类主题），自动退让不接管排版；
 * 4. 失焦收起自带 220ms 缓冲窗，防止展开状态下点击替笔/发图/发送键时因 blur 提前塌缩导致点偏。
 */

import { hasActiveChatSelection } from '../core/env.js?v=0.9.108';

export const COLLAPSE_GRACE_MS = 220;

/**
 * 判断当前页面是否已启用「砚台 · 替笔」触发按钮 (#yt-gp-trigger)。
 * 仅在检测到可见的替笔按钮时自动切换为「上文下键」满宽展开；未装替笔时保持原版经典单行排法。
 */
export function hasGhostpenTrigger(doc, root = globalThis) {
  const btn = doc?.getElementById?.('yt-gp-trigger') || null;
  if (!btn || btn.hidden === true) return false;
  if (btn.classList?.contains?.('displayNone')) return false;
  const inlineDisp = String(btn.style?.display || '').trim().toLowerCase();
  if (inlineDisp === 'none') return false;
  if (typeof root?.getComputedStyle === 'function') {
    try {
      const comp = root.getComputedStyle(btn);
      if (comp && (comp.display === 'none' || comp.visibility === 'hidden')) {
        return false;
      }
    } catch {
      // ignore
    }
  }
  return true;
}

/**
 * 判断当前主题是否使用绝对/固定定位的悬浮发送按钮布局。
 * 若是，则自动避让不强行接管 #nonQRFormItems 的 Grid 排布。
 */
export function hasFloatingSendButtons(doc, root = globalThis) {
  if (!doc || typeof root?.getComputedStyle !== 'function') return false;
  const ids = ['rightSendForm', 'leftSendForm', 'send_but', 'mes_stop'];
  for (const id of ids) {
    const node = doc.getElementById?.(id);
    if (!node) continue;
    try {
      const comp = root.getComputedStyle(node);
      const pos = String(comp?.position || '').trim().toLowerCase();
      if (pos === 'absolute' || pos === 'fixed') {
        return true;
      }
    } catch {
      // ignore
    }
  }
  return false;
}

export function createComposerExpand({
  root = globalThis,
  getContext,
  store,
  onExpandChange = null,
} = {}) {
  let boundTextarea = null;
  let boundSendForm = null;
  let boundGhostpenEvt = false;
  let expanded = false;
  let collapseTimer = 0;

  function clearCollapseTimer() {
    if (collapseTimer) {
      root?.clearTimeout?.(collapseTimer);
      collapseTimer = 0;
    }
  }

  function isFeatureEnabled() {
    const s = store?.get?.();
    if (!s?.shellEnabled) return false;
    const gpCfg = getContext?.()?.extensionSettings?.yantai_ghostpen;
    if (gpCfg && typeof gpCfg === 'object' && typeof gpCfg.composerAutoExpand === 'boolean') {
      return gpCfg.composerAutoExpand;
    }
    return s?.composerAutoExpand !== false;
  }

  const onGhostpenSettingsChanged = () => {
    const doc = root?.document;
    if (doc) evaluateNow(doc, { allowGrace: false });
  };

  function applyExpanded(next, doc = root?.document) {
    const nonQR = doc?.getElementById?.('nonQRFormItems') || null;
    const normalized = Boolean(next && nonQR);
    const prev = expanded;
    expanded = normalized;
    if (nonQR?.classList) {
      nonQR.classList.toggle('stm-composer-expanded', normalized);
    }
    if (prev !== normalized) {
      try {
        onExpandChange?.(normalized);
      } catch {
        // ignore
      }
    }
  }

  function evaluateNow(doc = root?.document, { allowGrace = false } = {}) {
    if (!doc) return;
    const featureOn = isFeatureEnabled();
    doc.body?.classList?.toggle?.('stm-composer-auto-expand', featureOn);

    if (!featureOn || !hasActiveChatSelection(getContext?.())) {
      clearCollapseTimer();
      applyExpanded(false, doc);
      return;
    }

    const nonQR = doc.getElementById?.('nonQRFormItems') || null;
    const textarea = doc.getElementById?.('send_textarea') || null;
    if (!nonQR || !textarea) {
      clearCollapseTimer();
      applyExpanded(false, doc);
      return;
    }

    if (!hasGhostpenTrigger(doc, root) || hasFloatingSendButtons(doc, root)) {
      clearCollapseTimer();
      applyExpanded(false, doc);
      return;
    }

    const hasText = String(textarea.value || '').length > 0;
    const isTextareaFocused = doc.activeElement === textarea;

    if (hasText || isTextareaFocused) {
      clearCollapseTimer();
      applyExpanded(true, doc);
      return;
    }

    if (expanded && allowGrace) {
      clearCollapseTimer();
      const setTimer = typeof root?.setTimeout === 'function' ? root.setTimeout.bind(root) : setTimeout;
      collapseTimer = setTimer(() => {
        collapseTimer = 0;
        evaluateNow(doc, { allowGrace: false });
      }, COLLAPSE_GRACE_MS);
      return;
    }

    clearCollapseTimer();
    applyExpanded(false, doc);
  }

  function onTextareaFocus() {
    evaluateNow(root?.document, { allowGrace: false });
  }

  function onTextareaBlur() {
    evaluateNow(root?.document, { allowGrace: true });
  }

  function onTextareaInput() {
    const doc = root?.document;
    const textarea = doc?.getElementById?.('send_textarea') || boundTextarea;
    const hasText = String(textarea?.value || '').length > 0;
    if (hasText) {
      evaluateNow(doc, { allowGrace: false });
    } else if (doc?.activeElement !== textarea) {
      // 发送后输入框被程序清空且焦点已离开，立即收起恢复纤薄单行
      evaluateNow(doc, { allowGrace: false });
    }
  }

  function onSendFormFocusOut() {
    if (!expanded) return;
    evaluateNow(root?.document, { allowGrace: true });
  }

  function bindListeners(doc) {
    const textarea = doc?.getElementById?.('send_textarea') || null;
    if (textarea !== boundTextarea) {
      if (boundTextarea) {
        boundTextarea.removeEventListener?.('focus', onTextareaFocus, true);
        boundTextarea.removeEventListener?.('blur', onTextareaBlur, true);
        boundTextarea.removeEventListener?.('input', onTextareaInput, true);
        boundTextarea.removeEventListener?.('change', onTextareaInput);
        boundTextarea.removeEventListener?.('compositionend', onTextareaInput);
      }
      if (textarea) {
        textarea.addEventListener?.('focus', onTextareaFocus, true);
        textarea.addEventListener?.('blur', onTextareaBlur, true);
        textarea.addEventListener?.('input', onTextareaInput, true);
        textarea.addEventListener?.('change', onTextareaInput);
        textarea.addEventListener?.('compositionend', onTextareaInput);
      }
      boundTextarea = textarea;
    }

    const sendForm = doc?.getElementById?.('send_form') || null;
    if (sendForm !== boundSendForm) {
      if (boundSendForm) {
        boundSendForm.removeEventListener?.('focusout', onSendFormFocusOut);
      }
      if (sendForm) {
        sendForm.addEventListener?.('focusout', onSendFormFocusOut);
      }
      boundSendForm = sendForm;
    }

    if (!boundGhostpenEvt && typeof root?.addEventListener === 'function') {
      root.addEventListener('yantai-ghostpen:settings-changed', onGhostpenSettingsChanged);
      boundGhostpenEvt = true;
    }
  }

  function refresh() {
    const doc = root?.document;
    if (!doc) return;
    bindListeners(doc);
    evaluateNow(doc, { allowGrace: false });
  }

  function setGenerating(isGen) {
    if (!isGen) return;
    const doc = root?.document;
    const textarea = doc?.getElementById?.('send_textarea') || boundTextarea;
    if (String(textarea?.value || '').length === 0 && doc?.activeElement !== textarea) {
      evaluateNow(doc, { allowGrace: false });
    }
  }

  function handleChatChanged() {
    clearCollapseTimer();
    refresh();
  }

  function destroy() {
    clearCollapseTimer();
    const doc = root?.document;
    if (boundTextarea) {
      boundTextarea.removeEventListener?.('focus', onTextareaFocus, true);
      boundTextarea.removeEventListener?.('blur', onTextareaBlur, true);
      boundTextarea.removeEventListener?.('input', onTextareaInput, true);
      boundTextarea.removeEventListener?.('change', onTextareaInput);
      boundTextarea.removeEventListener?.('compositionend', onTextareaInput);
      boundTextarea = null;
    }
    if (boundSendForm) {
      boundSendForm.removeEventListener?.('focusout', onSendFormFocusOut);
      boundSendForm = null;
    }
    if (boundGhostpenEvt && typeof root?.removeEventListener === 'function') {
      root.removeEventListener('yantai-ghostpen:settings-changed', onGhostpenSettingsChanged);
      boundGhostpenEvt = false;
    }
    applyExpanded(false, doc);
    doc?.body?.classList?.remove?.('stm-composer-auto-expand');
  }

  return {
    refresh,
    setGenerating,
    handleChatChanged,
    isExpanded: () => expanded,
    destroy,
  };
}
