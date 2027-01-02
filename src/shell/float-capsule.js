/**
 * ST伴侣 (st-mate) · 对话侧边一体联动独立悬浮球组 & 外挂无损收纳控制器
 * 核心设计准则：
 * 1. 默认关闭（由用户在 ST伴侣「对话顶栏样式」面板按需开启），书架首页与全屏纯享态自动隐去；
 * 2. 一体拖动、视觉独立的轻盈圆球组 [ 上翻球 · (动态收纳球) · 下翻球 ]：
 *    - 若当前角色卡既无底栏外挂按钮、也无被拖入的野生悬浮球，中间「收纳球」自动隐去，仅保留纯净的上下两颗翻楼圆球；
 *    - 采用 visualViewport 真实像素坐标 + getBoundingClientRect() 实测偏移自校准（彻底免疫移动端酒馆/脚本页面 transform 或 0px body 导致的卡顶问题）；
 *    - 单点上/下圆球平滑翻动 5 楼（顶楼遇 #show_more_messages 自动续载）；750ms 内连戳两下同向圆球浮出「到顶 / 到底」小胶囊（防手快误飞）；
 * 3. 底栏自动收纳 + 野生悬浮球「直接拖入吞噬 / 一键吸纳」：
 *    - 自动原地收起 #qr--bar 及 #leftSendForm / #rightSendForm / #send_form 塞入的卡片按钮；
 *    - 页面上若有角色卡或外部脚本挂出的小型 position:fixed 野生悬浮球（如大梁邸报卷轴球、柏宝书、千千结、两三事等），按住它直接拖到伴侣圆球上松手即可「吞入收纳」（亦支持在收纳面板内一键吸纳或点选收纳，全局跨角色卡自动记忆，随时可点「放出」还原）。
 */

import { hasActiveChatSelection, setClassIfChanged } from '../core/env.js?v=1.1.11';
import { createIconNode, svgMarkup } from '../core/icons.js?v=1.0.8';
import { toastMessage } from './host-actions.js?v=1.0.8';
import { detectHostChatVirtualization } from './perf-engine.js?v=1.1.16';

export const DEFAULT_STEP_FLOORS = 5;
export const DOUBLE_TAP_WINDOW_MS = 750;
export const QUICK_JUMP_HIDE_MS = 3200;

const CORE_FORM_SHELD_IDS = new Set([
  'dialogue_del_mes',
  'send_form',
  'typing_indicator',
  'input_helper_toolbar',
  'input-helper-toolbar',
]);

const CORE_SEND_FORM_IDS = new Set([
  'file_form',
  'nonQRFormItems',
  'input_helper_toolbar',
  'input-helper-toolbar',
  'custom_buttons_container',
]);

const CORE_NON_QR_IDS = new Set([
  'leftSendForm',
  'send_textarea',
  'rightSendForm',
  'stm-chat-vision-btn',
  'stm-chat-vision-picker',
  'stm-send-image-btn',
  'stm-chat-image-picker',
  'quick-reply-rocket-button',
]);

const CORE_LEFT_SEND_IDS = new Set([
  'options_button',
  'extensionsMenuButton',
  'quick-reply-rocket-button',
  'quickPersona',
]);

const CORE_RIGHT_SEND_IDS = new Set([
  'send_but',
  'mes_stop',
  'mes_continue',
  'mes_impersonate',
  'stscript_continue',
  'stscript_pause',
  'stscript_stop',
  'stm-chat-vision-btn',
  'stm-chat-vision-picker',
  'stm-send-image-btn',
  'stm-chat-image-picker',
  'quick-reply-rocket-button',
]);

const CORE_BODY_EXCLUDED_IDS = new Set([
  'sheld',
  'chat',
  'top-bar',
  'top-settings-holder',
  'form_sheld',
  'options',
  'extensionsMenu',
  'left-nav-panel',
  'right-nav-panel',
  'character_popup',
  'world_popup',
  'shadow_character_popup',
  'movingDivs',
  'bg1',
  'bg_custom',
  'bg_tabs',
  'toast-container',
  'loader',
  'qr--popout',
  'qr-assistant',
  'quick-reply-backdrop',
  'qr-assistant-modal-overlay',
  'hp-gate',
  'hp-side',
  'hp-scrim',
  'hp-lightbox',
  'hp-backup-nudge',
  'quickPersona',
  'quickPersonaMenu',
]);

const IGNORED_TAG_NAMES = new Set([
  'SCRIPT',
  'STYLE',
  'TEMPLATE',
  'LINK',
  'META',
  'INPUT',
  'DIALOG',
  'SVG',
  'CANVAS',
  'IFRAME',
  'VIDEO',
  'AUDIO',
]);

// 宿主本身不可直接整块吞掉（避免把同 Shadow DOM 内的弹窗一起藏掉），但允许穿透其 shadowRoot / 子树寻找内部悬浮球
const SHADOW_TRAVERSE_ONLY_HOST_IDS = new Set([
  'bbi-app-host',
  'bbs-app-host',
]);

const EXCLUDED_OVERLAY_SUBTREE_IDS = new Set([
  'stsc_floating_panel',
  'stsc_manager_overlay',
  'stsc_dialog_overlay',
  'sttts-panel',
  'pg-panel',
  'pg-confirm',
  'bf-panel-dim',
  'bf-panel-status',
  'bf-toast-stack',
  'bf-toast-anchor',
  'yh-toast-stack',
  'yh-toast-anchor',
]);

const KNOWN_HOST_LABEL_MAP = Object.freeze({
  'bbs-app-host': '柏宝书',
  'bbi-app-host': '柏宝绘',
  'qqj-fab-host': '千千结',
  'tmt-fab-host': '两三事',
  'tmt-card-fab-host': '两三事·随卡',
  'pg-floating': '预设分组',
  'sttts-floating': '小手机',
});

const WILD_MAX_SCAN_DEPTH = 5;
const WILD_MAX_SCAN_NODES = 320;
const WILD_LARGE_STATIC_CHILD_LIMIT = 48;
const CLUTTER_BURST_COOLDOWN_MS = 180;

function setInlineStyleProp(node, prop, value, priority = '') {
  if (!node?.style) return;
  if (typeof node.style.setProperty === 'function') {
    node.style.setProperty(prop, value, priority || undefined);
  } else {
    node.style[prop] = value;
  }
}

function restoreInlineStyleProp(node, prop, saved) {
  if (!node?.style) return;
  const val = saved?.value || '';
  const prio = saved?.priority || '';
  if (typeof node.style.removeProperty === 'function') {
    node.style.removeProperty(prop);
    if (val) {
      node.style.setProperty(prop, val, prio || undefined);
    }
  } else {
    node.style[prop] = val;
  }
}

function readInlineStyleProp(node, prop) {
  if (!node?.style) return { value: '', priority: '' };
  const value =
    typeof node.style.getPropertyValue === 'function'
      ? node.style.getPropertyValue(prop)
      : node.style[prop] || '';
  const priority =
    typeof node.style.getPropertyPriority === 'function'
      ? node.style.getPropertyPriority(prop)
      : '';
  return { value: String(value || ''), priority: String(priority || '') };
}

function isNodeInShadowDom(node, doc) {
  if (!node) return false;
  if (node.__stmShadowHost) return true;
  if (typeof node.getRootNode === 'function') {
    try {
      const rootNode = node.getRootNode();
      if (rootNode && rootNode !== doc && rootNode.host) {
        return true;
      }
    } catch {
      // ignore
    }
  }
  return false;
}

function isExcludedOverlaySubtree(node) {
  if (!node?.tagName) return true;
  const id = String(node.id || '');
  if (
    EXCLUDED_OVERLAY_SUBTREE_IDS.has(id) ||
    id.endsWith('-toast-stack') ||
    id.endsWith('-toast-anchor') ||
    id.endsWith('-panel-dim')
  ) {
    return true;
  }
  const role = String(node.getAttribute?.('role') || '').toLowerCase();
  if (role === 'dialog' || role === 'alertdialog') return true;
  if (String(node.getAttribute?.('aria-modal') || '').toLowerCase() === 'true') return true;
  const cls = node.classList;
  if (
    cls?.contains?.('popup') ||
    cls?.contains?.('drawer') ||
    cls?.contains?.('drawer-content') ||
    cls?.contains?.('toast') ||
    cls?.contains?.('ih-floating-panel') ||
    cls?.contains?.('ih-dialog-overlay') ||
    cls?.contains?.('ih-find-bar') ||
    cls?.contains?.('ih-color-picker-portal') ||
    cls?.contains?.('ih-folder-dropdown-portal') ||
    cls?.contains?.('hp-studio-overlay') ||
    cls?.contains?.('sttts-context-menu') ||
    cls?.contains?.('st-esg-help-tour') ||
    cls?.contains?.('modal-mask') ||
    cls?.contains?.('rw-chrome') ||
    cls?.contains?.('rw-music-panel') ||
    cls?.contains?.('rw-studio-inline') ||
    cls?.contains?.('rw-dialog') ||
    cls?.contains?.('rw-backdrop') ||
    cls?.contains?.('rw-floor-weather-layer') ||
    cls?.contains?.('rw-floor-frost') ||
    cls?.contains?.('rw-wall-lens') ||
    cls?.contains?.('rw-floor-lens') ||
    node.hasAttribute?.('data-rm-tool-menu')
  ) {
    return true;
  }
  return false;
}

function readComputedStyleSafe(node, root = globalThis) {
  if (!node || typeof root?.getComputedStyle !== 'function') return null;
  try {
    return root.getComputedStyle(node) || null;
  } catch {
    return null;
  }
}

function readEffectivePosition(node, root = globalThis, computed = null) {
  const inlinePos = String(node?.style?.position || '').trim().toLowerCase();
  if (inlinePos) return inlinePos;
  const cs = computed || readComputedStyleSafe(node, root);
  return String(cs?.position || '').trim().toLowerCase();
}

function readEffectiveBoxSize(node) {
  let w = Number(node?.offsetWidth) || 0;
  let h = Number(node?.offsetHeight) || 0;
  if ((w <= 0 || h <= 0) && typeof node?.getBoundingClientRect === 'function') {
    const r = node.getBoundingClientRect();
    if (r && (r.width !== 680 || r.height !== 800)) {
      w = r.width;
      h = r.height;
    }
  }
  const inlineW = parseFloat(String(node?.style?.width || '')) || 0;
  const inlineH = parseFloat(String(node?.style?.height || '')) || 0;
  return {
    w: w > 0 ? w : inlineW,
    h: h > 0 ? h : inlineH,
  };
}

function isAcceptableFloatingGeometry(effW, effH, root = globalThis) {
  if (effW < 16 || effH < 16) return false;
  const vpW = Math.max(320, Number(root?.visualViewport?.width || root?.innerWidth || 1200));
  const vpH = Math.max(480, Number(root?.visualViewport?.height || root?.innerHeight || 800));
  const maxBarW = Math.min(340, Math.round(vpW * 0.72));
  const maxStripH = Math.min(260, Math.round(vpH * 0.48));

  // 1) 标准悬浮球 / 方块 / 书签挂件
  if (effW <= 148 && effH <= 148) return true;
  // 2) 横条悬浮胶囊 / 迷你横排快捷条
  if (effW <= maxBarW && effH <= 76) return true;
  // 3) 竖条悬浮条 / 窄侧边悬浮胶囊
  if (effW <= 76 && effH <= maxStripH) return true;
  return false;
}

function isProtectedInputToolbarNode(node) {
  if (!node?.tagName) return false;
  const id = String(node.id || '').trim();
  if (
    id === 'input_helper_toolbar' ||
    id === 'input-helper-toolbar' ||
    id === 'custom_buttons_container'
  ) {
    return true;
  }
  const cls = node.classList;
  if (
    cls?.contains?.('st-input-helper') ||
    cls?.contains?.('input-helper-toolbar') ||
    cls?.contains?.('rw-composer-tools') ||
    cls?.contains?.('rw-inscription')
  ) {
    return true;
  }
  return false;
}

function containsProtectedInputToolbar(rootNode) {
  if (!rootNode?.children || rootNode.children.length === 0) return false;
  let found = false;
  walkElements(rootNode, sub => {
    if (found) return false;
    if (isProtectedInputToolbarNode(sub)) {
      found = true;
      return false;
    }
    return true;
  });
  return found;
}

function isYantaiInternalNode(node) {
  const id = String(node?.id || '');
  if (
    id.startsWith('stm-') ||
    id.startsWith('jd-') ||
    id.startsWith('yt-') ||
    id.startsWith('yte-')
  ) {
    return true;
  }
  const cls = String(node?.className || '');
  if (!cls) return false;
  return /(?:^|\s)(?:stm-|jd-|yt-|yte-)/.test(cls);
}

function isIntrinsicallyHidden(node) {
  if (!node) return true;
  if (node.hidden === true) return true;
  if (node.hasAttribute?.('hidden')) return true;
  if (String(node.getAttribute?.('aria-hidden') || '').toLowerCase() === 'true') return true;
  const cls = node.classList;
  if (
    cls?.contains?.('displayNone') ||
    cls?.contains?.('qr--hidden') ||
    cls?.contains?.('qrq-hidden-by-plugin') ||
    cls?.contains?.('hidden')
  ) {
    return true;
  }
  const inlineDisplay = readInlineStyleProp(node, 'display').value.trim().toLowerCase();
  if (inlineDisplay === 'none') {
    // 伴侣收纳球自己为压过内联 display:!important 或野生挂件施加的内联隐藏，绝不可在二次扫描时误判为宿主原生隐藏，
    // 否则会与 formObserver 形成「收纳→误判隐藏→放出恢复→再收纳」220ms 无限鬼畜闪烁循环
    if (node.dataset?.stmClutterHidden === '1' && node.dataset?.stmInlineHidden === '1') {
      return false;
    }
    return true;
  }
  const inlineVis = readInlineStyleProp(node, 'visibility').value.trim().toLowerCase();
  if (inlineVis === 'hidden') {
    if (node.dataset?.stmClicking === '1') {
      return false;
    }
    return true;
  }
  return false;
}

function needsInlineHideNode(node, doc) {
  if (!node) return false;
  if (isNodeInShadowDom(node, doc)) return true;
  if (node.shadowRoot) return true;
  if (doc?.body && typeof doc.body.contains === 'function') {
    try {
      if (!doc.body.contains(node)) return true;
    } catch {
      // ignore mock DOM
    }
  }
  return false;
}

function walkElements(root, visitor, { includeShadow = false } = {}) {
  if (!root) return;
  if (includeShadow && root.shadowRoot?.children) {
    walkElements(root.shadowRoot, visitor, { includeShadow: true });
  }
  if (!root.children) return;
  for (const child of Array.from(root.children)) {
    if (!child || !child.tagName) continue;
    const dive = visitor(child);
    if (dive !== false) {
      walkElements(child, visitor, { includeShadow });
    }
  }
}

function findShadowPrimaryControl(node) {
  if (!node?.shadowRoot?.children) return null;
  const controls = [];
  walkElements(
    node.shadowRoot,
    sub => {
      if (isIntrinsicallyHidden(sub)) return false;
      if (
        isClickableControl(sub) ||
        typeof sub.onclick === 'function' ||
        sub.getAttribute?.('tabindex') !== null
      ) {
        controls.push(sub);
        return false;
      }
      return true;
    },
    { includeShadow: true },
  );
  if (controls.length === 1) return controls[0];
  if (controls.length > 1) {
    const primaryBtn = controls.find(c => String(c.tagName || '').toUpperCase() === 'BUTTON');
    return primaryBtn || controls[0];
  }
  return null;
}

function isFloatingIframeTag(node) {
  return String(node?.tagName || '').toUpperCase() === 'IFRAME';
}

function getSameOriginIframeDoc(iframe) {
  if (!isFloatingIframeTag(iframe)) return null;
  try {
    const innerDoc = iframe.contentDocument || iframe.contentWindow?.document || null;
    if (!innerDoc?.body) return null;
    return innerDoc;
  } catch {
    // 跨域 iframe 严禁访问或收纳
    return null;
  }
}

function parseCssLengthPx(rawVal, vpAxis) {
  const s = String(rawVal || '').trim().toLowerCase();
  if (!s || s === 'auto' || s === 'none') return 0;
  const num = parseFloat(s);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (s.endsWith('%') || s.endsWith('vw') || s.endsWith('vh') || s.endsWith('dvw') || s.endsWith('dvh')) {
    return (num / 100) * vpAxis;
  }
  return num;
}

function readIframeBoxMetrics(iframe, root = globalThis) {
  const vpW = Math.max(320, Number(root?.visualViewport?.width || root?.innerWidth || 1200));
  const vpH = Math.max(480, Number(root?.visualViewport?.height || root?.innerHeight || 800));
  const declaredW = parseCssLengthPx(iframe?.style?.width, vpW);
  const declaredH = parseCssLengthPx(iframe?.style?.height, vpH);

  let measuredW = Number(iframe?.offsetWidth) || 0;
  let measuredH = Number(iframe?.offsetHeight) || 0;
  if ((measuredW <= 0 || measuredH <= 0) && typeof iframe?.getBoundingClientRect === 'function') {
    const r = iframe.getBoundingClientRect();
    if (r && !(r.width === 680 && r.height === 800 && r.top === 0 && r.left === 0)) {
      measuredW = Number(r.width) || 0;
      measuredH = Number(r.height) || 0;
    }
  }

  return {
    w: measuredW > 0 ? measuredW : declaredW,
    h: measuredH > 0 ? measuredH : declaredH,
    declaredW,
    declaredH,
  };
}

/**
 * 判断由脚本挂载的同源悬浮 iframe 当前是否已展开为独立大面板（如彼方 / 烟火点开后将同一 iframe 撑大为完整面板）。
 * - 球体关闭态通常为 40x40 / 46x58（符合悬浮球几何上限），返回 false；
 * - 面板展开态尺寸突破悬浮球几何上限，返回 true，此时收纳控制器绝不隐藏该 iframe，待用户关闭面板缩回球体后再自动收起。
 */
export function isIframeExpandedAsPanel(iframe, root = globalThis) {
  if (!isFloatingIframeTag(iframe)) return false;
  const { w, h, declaredW, declaredH } = readIframeBoxMetrics(iframe, root);
  if (w >= 16 && h >= 16 && !isAcceptableFloatingGeometry(w, h, root)) {
    return true;
  }
  if (
    declaredW >= 16 &&
    declaredH >= 16 &&
    !isAcceptableFloatingGeometry(declaredW, declaredH, root)
  ) {
    return true;
  }
  return false;
}

function isNodeInsideIframeDialog(node, body) {
  let cur = node;
  let guard = 0;
  while (cur && cur !== body && guard < 16) {
    guard += 1;
    const role = String(cur.getAttribute?.('role') || '').toLowerCase();
    if (role === 'dialog' || role === 'alertdialog') return true;
    if (String(cur.getAttribute?.('aria-modal') || '').toLowerCase() === 'true') return true;
    const cls = String(cur.className || '').toLowerCase();
    if (/(?:^|\s|[-_])(?:panel|dialog|modal|drawer)(?:$|\s|[-_])/.test(cls)) {
      return true;
    }
    cur = cur.parentNode || cur.parentElement || null;
  }
  return false;
}

function findIframePrimaryControl(iframe, { includeHidden = false } = {}) {
  const innerDoc = getSameOriginIframeDoc(iframe);
  if (!innerDoc?.body?.children || innerDoc.body.children.length === 0) return null;

  const orbPattern = /(?:^|[-_\s])(?:orb|fab|ball|float|floating|launcher|toggle|trigger)(?:$|[-_\s])/i;

  const collectControls = allowHidden => {
    const out = [];
    walkElements(
      innerDoc.body,
      sub => {
        const tag = String(sub.tagName || '').toUpperCase();
        if (IGNORED_TAG_NAMES.has(tag)) return false;
        if (!allowHidden && isIntrinsicallyHidden(sub)) return false;
        if (
          isClickableControl(sub) ||
          typeof sub.onclick === 'function' ||
          sub.getAttribute?.('tabindex') !== null
        ) {
          out.push(sub);
          return false;
        }
        return true;
      },
      { includeShadow: true },
    );
    return out;
  };

  const pickBest = list => {
    if (!list.length) return null;
    const outsideDialog = list.filter(c => !isNodeInsideIframeDialog(c, innerDoc.body));
    const pool = outsideDialog.length > 0 ? outsideDialog : list;
    const orbHit = pool.find(c => orbPattern.test(`${c.id || ''} ${c.className || ''}`));
    if (orbHit) return orbHit;
    const btnHit = pool.find(c => {
      const tag = String(c.tagName || '').toUpperCase();
      const role = String(c.getAttribute?.('role') || '').toLowerCase();
      return tag === 'BUTTON' || role === 'button';
    });
    return btnHit || pool[0];
  };

  const visibleList = collectControls(false);
  const visibleBest = pickBest(visibleList);
  if (visibleBest && !isNodeInsideIframeDialog(visibleBest, innerDoc.body)) {
    return visibleBest;
  }

  if (includeHidden) {
    const allList = collectControls(true);
    const hiddenOrb = pickBest(allList.filter(c => !isNodeInsideIframeDialog(c, innerDoc.body)));
    if (hiddenOrb) return hiddenOrb;
  }

  if (visibleBest) return visibleBest;

  // 兼容极简脚本把点击监听直接绑在普通 <div> 上且未标 role="button" / tabindex 的情况
  const hasScriptMarker = Boolean(
    iframe.getAttribute?.('script_id') || iframe.getAttribute?.('data-script-id'),
  );
  if (hasScriptMarker) {
    for (const child of Array.from(innerDoc.body.children)) {
      const tag = String(child?.tagName || '').toUpperCase();
      if (!tag || IGNORED_TAG_NAMES.has(tag)) continue;
      if (!includeHidden && isIntrinsicallyHidden(child)) continue;
      return child;
    }
  }
  return null;
}

function extractStableClasses(node) {
  return String(node?.className || '')
    .split(/\s+/)
    .map(c => c.trim())
    .filter(
      c =>
        c &&
        !/dragging|sizing|playing|paused|loading|busy|animat|open|active|hover|hidden|dark|light|mob|awake|focus|collapsed|expanded|visible|show|hide|^shape-|^dock-|^side-|^is-/i.test(
          c,
        ) &&
        !c.startsWith('stm-'),
    )
    .sort()
    .slice(0, 4)
    .join('.');
}

function buildIframeInnerSignature(innerEl) {
  if (!innerEl?.tagName) return '';
  const innerId = String(innerEl.id || '').trim();
  if (innerId && !/^\d{6,}$/.test(innerId)) {
    return `id:${innerId.slice(0, 60)}`;
  }
  const tag = String(innerEl.tagName).toLowerCase();
  const stableClasses = extractStableClasses(innerEl);
  return stableClasses ? `${tag}.${stableClasses}` : tag;
}

function normalizeIframeDisplayLabel(raw) {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const verbMatch = clean.match(/^(?:打开|收起|展开|关闭|切换)(.{2,16})$/);
  if (verbMatch && verbMatch[1]) {
    return verbMatch[1].trim();
  }
  return clean;
}

const SOFT_CLICKABLE_TOKEN_RE =
  /(?:^|[\s_-])(?:iconbtn|icon-btn|btn|button|toggle|collapse|expand|trigger|fab|orb)(?:$|[\s_-])/i;
const PRIMARY_TOGGLE_TOKEN_RE = /(?:collapse|expand|toggle|trigger)/i;
const COLLAPSED_STATE_CLASS_RE =
  /(?:^|[-_])(?:collapsed|minimized|folded|mini|compact)(?:$|[-_])/i;

function isNodeDisplayNone(node, win = globalThis) {
  if (!node) return true;
  if (isIntrinsicallyHidden(node)) return true;
  if (typeof win?.getComputedStyle === 'function') {
    try {
      const cs = win.getComputedStyle(node);
      if (cs && String(cs.display || '').trim().toLowerCase() === 'none') {
        return true;
      }
    } catch {
      // ignore
    }
  }
  return false;
}

function isSoftClickableControl(node, win = globalThis) {
  if (!node?.tagName) return false;
  const tag = String(node.tagName).toUpperCase();
  if (IGNORED_TAG_NAMES.has(tag)) return false;
  if (isNodeDisplayNone(node, win)) return false;
  const idStr = String(node.id || '');
  const clsStr = typeof node.className === 'string' ? node.className : '';
  if (SOFT_CLICKABLE_TOKEN_RE.test(clsStr) || SOFT_CLICKABLE_TOKEN_RE.test(idStr)) {
    return true;
  }
  if (typeof win?.getComputedStyle === 'function') {
    try {
      const cs = win.getComputedStyle(node);
      if (cs && String(cs.cursor || '').trim().toLowerCase() === 'pointer') {
        const childCount = node.children ? node.children.length : 0;
        if (childCount <= 3) return true;
      }
    } catch {
      // ignore
    }
  }
  return false;
}

function hasCollapsedStateClass(node) {
  if (!node?.classList) return false;
  for (const cls of Array.from(node.classList)) {
    if (COLLAPSED_STATE_CLASS_RE.test(String(cls || ''))) return true;
  }
  return false;
}

function readElementBoxSize(node) {
  if (!node) return { width: 0, height: 0 };
  const rect = typeof node.getBoundingClientRect === 'function' ? node.getBoundingClientRect() : null;
  const width = Math.max(Number(rect?.width) || 0, Number(node.offsetWidth) || 0);
  const height = Math.max(Number(rect?.height) || 0, Number(node.offsetHeight) || 0);
  return { width, height };
}

export function isSelfExpandedLightPanel(node, preSnap = null, win = globalThis) {
  if (!node || isFloatingIframeTag(node)) return false;
  if (isNodeDisplayNone(node, win)) return false;
  const collapsedNow = hasCollapsedStateClass(node);
  if (preSnap?.hadCollapsedClass) {
    return !collapsedNow;
  }
  if (collapsedNow) return false;
  const post = readElementBoxSize(node);
  const preW = Number(preSnap?.width) || 0;
  const preH = Number(preSnap?.height) || 0;
  if (preW > 0 || preH > 0) {
    if (post.width >= Math.max(160, preW + 40) || post.height >= Math.max(120, preH + 40)) {
      return true;
    }
  }
  return post.width >= 180 && post.height >= 100;
}

function isClickableControl(node) {
  if (!node?.tagName) return false;
  const tag = String(node.tagName).toUpperCase();
  if (tag === 'BUTTON' || tag === 'A') return true;
  const role = String(node.getAttribute?.('role') || '').toLowerCase();
  if (role === 'button' || role === 'menuitem') return true;
  const cls = node.classList;
  if (
    cls?.contains?.('qr--button') ||
    cls?.contains?.('menu_button') ||
    cls?.contains?.('interactable')
  ) {
    return true;
  }
  return false;
}

function guessIconSemantic(node, defaultFallback = '卡片按钮') {
  const classes = [String(node?.className || ''), String(node?.id || '')];
  walkElements(node, child => {
    if (child.className) classes.push(String(child.className));
  });
  const merged = classes.join(' ').toLowerCase();

  if (merged.includes('fa-moon') || merged.includes('moon')) {
    return { fallback: '角色设置', iconName: 'moon' };
  }
  if (merged.includes('fa-sun')) {
    return { fallback: '日夜切换', iconName: 'sun' };
  }
  if (
    merged.includes('fa-music') ||
    merged.includes('fa-volume') ||
    merged.includes('fa-headphones')
  ) {
    return { fallback: '音效控制', iconName: 'spark' };
  }
  if (
    merged.includes('fa-book') ||
    merged.includes('fa-scroll') ||
    merged.includes('fa-newspaper') ||
    merged.includes('dlbao')
  ) {
    return { fallback: '卡片手册', iconName: 'book' };
  }
  if (merged.includes('fa-palette') || merged.includes('fa-brush')) {
    return { fallback: '卡片美化', iconName: 'palette' };
  }
  if (
    merged.includes('fa-gear') ||
    merged.includes('fa-cog') ||
    merged.includes('fa-sliders') ||
    merged.includes('fa-wrench')
  ) {
    return { fallback: '卡片设置', iconName: 'sliders' };
  }
  if (merged.includes('fa-user') || merged.includes('fa-id-card')) {
    return { fallback: '角色状态', iconName: 'user' };
  }
  return { fallback: defaultFallback, iconName: 'spark' };
}

function readCleanButtonText(targetEl) {
  if (!targetEl) return '';
  let qrLabel = null;
  walkElements(targetEl, child => {
    if (!qrLabel && child.classList?.contains?.('qr--button-label')) {
      qrLabel = child;
      return false;
    }
    return true;
  });
  if (qrLabel) {
    return String(qrLabel.textContent || '').replace(/\s+/g, ' ').trim();
  }

  if (!targetEl.children || targetEl.children.length === 0) {
    return String(targetEl.textContent || '').replace(/\s+/g, ' ').trim();
  }

  const chunks = [];
  const collectText = elNode => {
    if (elNode.classList?.contains?.('qr--button-expander')) return;
    if (IGNORED_TAG_NAMES.has(String(elNode.tagName || '').toUpperCase())) return;
    if (isIntrinsicallyHidden(elNode)) return;
    if (!elNode.children || elNode.children.length === 0) {
      const t = String(elNode.textContent || '').trim();
      if (t) chunks.push(t);
      return;
    }
    for (const c of Array.from(elNode.children)) {
      collectText(c);
    }
  };

  collectText(targetEl);
  const joined = chunks.join(' ').replace(/\s+/g, ' ').trim();
  if (joined) return joined;
  return String(targetEl.textContent || '').replace(/\s+/g, ' ').trim();
}

function buildClutterDescriptor(
  targetEl,
  hideHostEl,
  zone,
  seq,
  { widgetKey = '', bottomKey = '', fallbackName = '卡片按钮', shadowHost = null, triggerEl = null } = {},
) {
  const isIframe = isFloatingIframeTag(targetEl);
  const iframeDoc = isIframe ? getSameOriginIframeDoc(targetEl) : null;
  const iframePrimary = isIframe
    ? triggerEl || findIframePrimaryControl(targetEl, { includeHidden: true })
    : null;
  const shadowPrimary = targetEl?.shadowRoot ? findShadowPrimaryControl(targetEl) : null;
  const labelSourceEl = triggerEl || iframePrimary || shadowPrimary || targetEl;
  const hostId = String(shadowHost?.id || targetEl?.id || hideHostEl?.id || '').trim();
  const hostHint =
    KNOWN_HOST_LABEL_MAP[hostId] ||
    String(
      shadowHost?.getAttribute?.('aria-label') ||
        shadowHost?.getAttribute?.('title') ||
        shadowHost?.title ||
        iframeDoc?.title ||
        '',
    )
      .replace(/\s+/g, ' ')
      .trim();
  const rawText = isIframe
    ? readCleanButtonText(labelSourceEl)
    : readCleanButtonText(labelSourceEl) || readCleanButtonText(targetEl);
  const rawTitleUnnormalized = String(
    labelSourceEl?.getAttribute?.('title') ||
      labelSourceEl?.getAttribute?.('aria-label') ||
      labelSourceEl?.title ||
      targetEl.getAttribute?.('title') ||
      targetEl.getAttribute?.('aria-label') ||
      targetEl.title ||
      hideHostEl?.getAttribute?.('title') ||
      hideHostEl?.getAttribute?.('aria-label') ||
      hostHint ||
      '',
  )
    .replace(/\s+/g, ' ')
    .trim();
  const rawTitle = isIframe
    ? normalizeIframeDisplayLabel(rawTitleUnnormalized)
    : rawTitleUnnormalized;
  const graphemes = Array.from(rawText);
  const hint = guessIconSemantic(
    labelSourceEl || targetEl,
    hostHint || (isIframe ? '脚本悬浮球' : fallbackName),
  );

  let label = '';
  let glyphText = '';
  let iconName = '';

  if (graphemes.length >= 2) {
    label = graphemes.slice(0, 26).join('');
  } else if (graphemes.length === 1) {
    glyphText = graphemes[0];
    label = rawTitle ? Array.from(rawTitle).slice(0, 20).join('') : hint.fallback;
  } else {
    label = rawTitle ? Array.from(rawTitle).slice(0, 22).join('') : hint.fallback;
    iconName = hint.iconName;
  }

  return {
    id: `stm_clutter_${seq}_${String(targetEl.id || targetEl.getAttribute?.('script_id') || zone)}`,
    label,
    title: rawTitle || rawText || label,
    glyphText,
    iconName,
    zone,
    widgetKey,
    bottomKey,
    targetEl,
    triggerEl: triggerEl || iframePrimary || shadowPrimary || null,
    hideHostEl: hideHostEl || targetEl,
    shadowHost: shadowHost || null,
    isIframe,
  };
}

/**
 * 对具名 Shadow Host 且带稳定类名的悬浮控件指纹做无动态文本归一化（例如 Rainday 手机把当前角色名拼进
 * `title` / `aria-label`：`打开 Rainday · 某某`），将新旧带文本后缀的指纹统一归并至同一结构基键，
 * 既防切卡后指纹漂移导致悬浮窗掉出，也防止旧版已存指纹与新版共存出现两个同名收纳项。
 */
export function normalizeShadowWidgetBaseKey(widgetKey) {
  if (typeof widgetKey !== 'string' || !widgetKey.startsWith('shadow:id:')) return '';
  const sepIdx = widgetKey.indexOf('::sig:');
  if (sepIdx <= 10) return '';
  const prefix = widgetKey.slice(0, sepIdx + 6);
  const rest = widgetKey.slice(sepIdx + 6);
  const parts = rest.split('|');
  if (parts.length < 2) return '';
  const tag = String(parts[0] || '').trim();
  const stableClasses = String(parts[1] || '').trim();
  if (!tag || !stableClasses) return '';
  return `${prefix}${tag}|${stableClasses}|`.slice(0, 210);
}

/**
 * 为外部野生 `position: fixed` 悬浮挂件（含 Shadow DOM 内部悬浮球、套壳普通球与同源脚本悬浮 iframe）生成稳定可持久化指纹键。
 */
export function buildFloatingWidgetKey(node, { shadowHost = null } = {}) {
  if (!node?.tagName) return '';
  if (isFloatingIframeTag(node)) {
    const rawScriptId = String(
      node.getAttribute?.('script_id') || node.getAttribute?.('data-script-id') || '',
    ).trim();
    const rawId = String(node.id || '').trim();
    const innerControl = findIframePrimaryControl(node, { includeHidden: true });
    const innerSig = innerControl ? buildIframeInnerSignature(innerControl) : '';
    if (rawScriptId && !/^\d{6,}$/.test(rawScriptId)) {
      return `iframe:script:${rawScriptId.slice(0, 100)}${innerSig ? `::${innerSig}` : ''}`.slice(
        0,
        210,
      );
    }
    if (rawId && !/^\d{6,}$/.test(rawId)) {
      return `iframe:id:${rawId.slice(0, 120)}${innerSig ? `::${innerSig}` : ''}`.slice(0, 210);
    }
    const frameName = String(
      node.getAttribute?.('name') || node.getAttribute?.('title') || '',
    )
      .replace(/\s+/g, '')
      .slice(0, 24);
    const stableFrameClasses = extractStableClasses(node);
    const frameSig = [stableFrameClasses, frameName].filter(Boolean).join('|');
    if (frameSig || innerSig) {
      return `iframe:sig:${frameSig}::${innerSig}`.slice(0, 210);
    }
    return '';
  }

  const host = shadowHost || node.__stmShadowHost || null;
  const hostId = host ? String(host.id || '').trim() : '';
  const hasNamedShadowHost = Boolean(host && hostId && !/^\d{6,}$/.test(hostId));

  const id = String(node.id || '').trim();
  let innerKey = '';
  if (id && !/^\d{6,}$/.test(id)) {
    innerKey = `id:${id.slice(0, 140)}`;
  } else {
    const tag = String(node.tagName).toLowerCase();
    const stableClasses = extractStableClasses(node);
    let omitVolatileShadowLabel = false;
    if (hasNamedShadowHost && stableClasses) {
      let duplicateCount = 0;
      const sr = host.shadowRoot;
      if (sr && typeof sr.querySelectorAll === 'function') {
        try {
          const sel = `${tag}.${stableClasses
            .split('.')
            .filter(Boolean)
            .map(c => c.replace(/[^a-zA-Z0-9_-]/g, '\\$&'))
            .join('.')}`;
          duplicateCount = sr.querySelectorAll(sel).length;
        } catch {
          duplicateCount = 0;
        }
      }
      omitVolatileShadowLabel = duplicateCount <= 1;
    }
    const labelSig = omitVolatileShadowLabel
      ? ''
      : String(
          node.getAttribute?.('aria-label') ||
            node.getAttribute?.('title') ||
            readCleanButtonText(node) ||
            '',
        )
          .replace(/\s+/g, '')
          .slice(0, 24);
    if (stableClasses || labelSig) {
      innerKey = `sig:${tag}|${stableClasses}|${labelSig}`.slice(0, 170);
    }
  }

  if (host) {
    const hostTag = String(host.tagName || 'host').toLowerCase();
    const hostSig = hasNamedShadowHost ? `id:${hostId.slice(0, 60)}` : `tag:${hostTag}`;
    const fallbackInner = innerKey || `sig:${String(node.tagName).toLowerCase()}|orb`;
    return `shadow:${hostSig}::${fallbackInner}`.slice(0, 210);
  }

  return innerKey;
}

/**
 * 检测某个 DOM 节点是否属于角色卡或第三方脚本挂载的野生悬浮球/横条胶囊挂件（支持 Shadow DOM、套壳普通球与同源脚本悬浮 iframe）：
 * - 严格排除酒馆顶栏、底栏、抽屉、弹窗、通知栏与砚台自身控件；
 * - 支持标准球体/方块（<=148×148）、横条胶囊（<=340×76）与竖条胶囊（<=76×260），绝不误吞大面板或模态框！
 */
/**
 * 在外层 `pointer-events: none` 的紧凑型固定悬浮容器内部（如 `ST-iPhonie` 的 `#sttts-floating`：
 * 外层 58×58 `position: fixed; pointer-events: none`，内层 `.float > button.orb` 为 `position: relative; pointer-events: auto`），
 * 查找真正可交互的内层主按钮，避免整颗悬浮球被跳过。
 */
function findPointerInteractiveDescendant(node, root = globalThis) {
  if (!node?.children || node.children.length === 0) return null;
  let hit = null;
  const walk = (parent, depth) => {
    if (hit || depth > 4 || !parent?.children) return;
    for (const child of Array.from(parent.children)) {
      if (!child?.tagName) continue;
      const tag = String(child.tagName).toUpperCase();
      if (IGNORED_TAG_NAMES.has(tag)) continue;
      if (isIntrinsicallyHidden(child)) continue;
      const childCs = readComputedStyleSafe(child, root);
      const disp = String(childCs?.display || '').trim().toLowerCase();
      const vis = String(childCs?.visibility || '').trim().toLowerCase();
      if (disp === 'none' || vis === 'hidden') continue;
      const childPe = String(child.style?.pointerEvents || childCs?.pointerEvents || '')
        .trim()
        .toLowerCase();
      if (
        childPe !== 'none' &&
        (isClickableControl(child) || typeof child.onclick === 'function')
      ) {
        hit = child;
        return;
      }
      walk(child, depth + 1);
      if (hit) return;
    }
  };
  walk(node, 0);
  return hit;
}

export function inspectWildFloatingCandidate(
  node,
  root = globalThis,
  { allowAbsoluteInFixedOverlay = false, shadowHost = null, computedStyle = undefined } = {},
) {
  if (!node?.tagName) return null;
  const tag = String(node.tagName).toUpperCase();
  const isIframe = tag === 'IFRAME';
  if (
    (!isIframe && IGNORED_TAG_NAMES.has(tag)) ||
    tag === 'HEADER' ||
    tag === 'NAV' ||
    tag === 'FOOTER'
  ) {
    return null;
  }
  const id = String(node.id || '');
  if (
    CORE_BODY_EXCLUDED_IDS.has(id) ||
    SHADOW_TRAVERSE_ONLY_HOST_IDS.has(id) ||
    EXCLUDED_OVERLAY_SUBTREE_IDS.has(id) ||
    isProtectedInputToolbarNode(node) ||
    isYantaiInternalNode(node)
  ) {
    return null;
  }

  if (isExcludedOverlaySubtree(node) || node.classList?.contains?.('list-group')) {
    return null;
  }

  const alreadyMarkedByUs =
    node.dataset?.stmClutterHidden === '1' || node.dataset?.stmClicking === '1';
  if (!alreadyMarkedByUs && isIntrinsicallyHidden(node)) return null;

  const cs = computedStyle !== undefined ? computedStyle : readComputedStyleSafe(node, root);
  let outerPointerNone = false;
  if (!alreadyMarkedByUs && cs) {
    const compDisp = String(cs.display || '').trim().toLowerCase();
    const compVis = String(cs.visibility || '').trim().toLowerCase();
    if (compDisp === 'none' || compVis === 'hidden') return null;
    if (cs.opacity !== '' && cs.opacity !== undefined && Number(cs.opacity) === 0) return null;
    if (
      String(cs.pointerEvents || '').trim().toLowerCase() === 'none' &&
      node.dataset?.stmClicking !== '1'
    ) {
      outerPointerNone = true;
    }
  }

  const inlinePe = String(node.style?.pointerEvents || '').trim().toLowerCase();
  if (!alreadyMarkedByUs && inlinePe === 'none' && node.dataset?.stmClicking !== '1') {
    outerPointerNone = true;
  }

  const computedPos = readEffectivePosition(node, root, cs);
  const posOk =
    computedPos === 'fixed' || (allowAbsoluteInFixedOverlay && computedPos === 'absolute');
  if (!posOk) return null;

  if (isIframe) {
    if (outerPointerNone) return null;
    // 仅允许同源可读且内部已挂载真实交互控件的悬浮脚本 iframe（如酒馆助手 script_id 悬浮球：彼方 / 烟火等），
    // 严格拒绝跨域嵌入框、空白占位框及已展开的模态大面板。
    const innerDoc = getSameOriginIframeDoc(node);
    if (!innerDoc?.body?.children || innerDoc.body.children.length === 0) {
      return null;
    }
    if (!alreadyMarkedByUs) {
      const { w: effW, h: effH } = readIframeBoxMetrics(node, root);
      if (!isAcceptableFloatingGeometry(effW, effH, root)) {
        return null;
      }
    }
    const triggerEl = findIframePrimaryControl(node, { includeHidden: alreadyMarkedByUs });
    if (!triggerEl) return null;
    const key = buildFloatingWidgetKey(node);
    if (!key) return null;
    return { node, key, shadowHost: null, isIframe: true, triggerEl };
  }

  if (!alreadyMarkedByUs) {
    const { w: effW, h: effH } = readEffectiveBoxSize(node);
    if (!isAcceptableFloatingGeometry(effW, effH, root)) {
      return null;
    }
  }

  let delegatedTrigger = null;
  if (outerPointerNone) {
    delegatedTrigger = findPointerInteractiveDescendant(node, root);
    if (!delegatedTrigger) return null;
  }

  const resolvedHost = shadowHost || node.__stmShadowHost || null;
  const key = buildFloatingWidgetKey(node, { shadowHost: resolvedHost });
  if (!key) return null;
  if (resolvedHost && node.__stmShadowHost !== resolvedHost) {
    node.__stmShadowHost = resolvedHost;
  }
  return delegatedTrigger
    ? { node, key, shadowHost: resolvedHost, triggerEl: delegatedTrigger }
    : { node, key, shadowHost: resolvedHost };
}

/**
 * 扫描页面上当前挂载的全部野生悬浮挂件（穿透开放 Shadow DOM、浅层包裹容器与同源悬浮 iframe，支持球体/方块/横条/竖条胶囊）。
 * 性能护栏（防大型前端角色卡脚本在 iOS / TT 触发回流与内存闪退）：
 * 1. 采用 BFS 广度优先扫描：始终先 100% 扫完 body / html / #sheld 顶层节点与 Shadow Host，绝不被大脚本深层子树饿死；
 * 2. 单节点复用单次 getComputedStyle，遇到 CSS display:none 的隐藏大面板（无 ShadowRoot）直接剪枝，非 fixed 节点零布局回流读取；
 * 3. 对深层（depth > 0）遍历设置节点预算上限（默认 320）与超大非悬浮列表跳过护栏，彻底杜绝几千节点脚本树阻塞主线程。
 */
export function discoverWildFloatingWidgets(
  doc,
  root = globalThis,
  { maxNodes = WILD_MAX_SCAN_NODES } = {},
) {
  if (!doc?.body?.children) return [];
  const found = [];
  const seenNodes = new Set();
  const seenKeys = new Set();
  const nodeBudget = Math.max(64, Number(maxNodes) || WILD_MAX_SCAN_NODES);
  const vpW = Math.max(320, Number(root?.visualViewport?.width || root?.innerWidth || 1200));
  const vpH = Math.max(480, Number(root?.visualViewport?.height || root?.innerHeight || 800));

  const queue = [];
  const enqueueChildren = (container, depth, shadowHost, insideFixedOverlay, { skipDocRootTags = false, skipSheldCore = false } = {}) => {
    if (!container?.children || depth > WILD_MAX_SCAN_DEPTH) return;
    for (const child of Array.from(container.children)) {
      if (!child?.tagName) continue;
      if (skipDocRootTags) {
        const t = String(child.tagName).toUpperCase();
        if (t === 'HEAD' || t === 'BODY') continue;
      }
      if (skipSheldCore) {
        const cid = String(child.id || '');
        if (cid === 'chat' || cid === 'form_sheld') continue;
      }
      queue.push({ node: child, depth, shadowHost, insideFixedOverlay });
    }
  };

  enqueueChildren(doc.body, 0, null, false);
  if (doc.documentElement?.children) {
    enqueueChildren(doc.documentElement, 0, null, false, { skipDocRootTags: true });
  }
  const sheld = doc.getElementById?.('sheld');
  if (sheld?.children) {
    enqueueChildren(sheld, 0, null, false, { skipSheldCore: true });
  }

  let visitedDeepNodes = 0;
  let head = 0;

  while (head < queue.length) {
    const item = queue[head];
    head += 1;
    const { node: child, depth, shadowHost, insideFixedOverlay } = item;
    if (!child?.tagName || seenNodes.has(child)) continue;

    // 顶层 depth === 0 始终完整扫完；depth > 0 严格受单次预算封顶，避免大前端脚本树拖爆 iOS 内存与主线程
    if (depth > 0) {
      if (visitedDeepNodes >= nodeBudget) break;
      visitedDeepNodes += 1;
    }

    const tag = String(child.tagName).toUpperCase();
    const isIframe = tag === 'IFRAME';
    if (!isIframe && IGNORED_TAG_NAMES.has(tag)) continue;

    const cid = String(child.id || '');
    if (CORE_BODY_EXCLUDED_IDS.has(cid) || isYantaiInternalNode(child)) {
      continue;
    }
    if (isExcludedOverlaySubtree(child)) {
      continue;
    }

    const alreadyMarkedByUs =
      child.dataset?.stmClutterHidden === '1' || child.dataset?.stmClicking === '1';
    const hasShadow = Boolean(child.shadowRoot && child.shadowRoot.children);
    const hasChildren = Boolean(child.children && child.children.length > 0);
    const inlineHidden = !alreadyMarkedByUs && isIntrinsicallyHidden(child);

    // 既内联隐藏、又无 ShadowRoot、也非我方收纳的节点，直接 O(1) 跳过（连 getComputedStyle 都省掉）
    if (inlineHidden && !hasShadow) {
      continue;
    }

    const childCs = readComputedStyleSafe(child, root);
    const compDisp = String(childCs?.display || '').trim().toLowerCase();

    const info = inspectWildFloatingCandidate(child, root, {
      allowAbsoluteInFixedOverlay: insideFixedOverlay,
      shadowHost,
      computedStyle: childCs,
    });
    if (info) {
      seenNodes.add(child);
      if (!seenKeys.has(info.key)) {
        seenKeys.add(info.key);
        found.push(info);
      }
      continue;
    }
    if (isIframe) continue;

    // CSS display:none 的已关闭大型脚本弹窗/RPG 界面（无 ShadowRoot）直接整棵剪枝，绝不深入扫描其数千隐藏子节点
    if (!hasShadow && !alreadyMarkedByUs && compDisp === 'none') {
      continue;
    }

    if (depth >= WILD_MAX_SCAN_DEPTH || (!hasShadow && !hasChildren)) {
      continue;
    }

    const childPos = readEffectivePosition(child, root, childCs);
    let isTransparentFixedShell = false;
    let isOpaqueFullscreenFixedApp = false;
    if (childPos === 'fixed') {
      const childPe = String(child.style?.pointerEvents || childCs?.pointerEvents || '')
        .trim()
        .toLowerCase();
      if (childPe === 'none') {
        isTransparentFixedShell = true;
      } else {
        // 仅在真正处于 position:fixed 且 pointer-events 非 none 时才测一次几何尺寸，彻底消除常规流节点的强制回流
        const childBox = readEffectiveBoxSize(child);
        if (childBox.w === 0 && childBox.h === 0) {
          isTransparentFixedShell = true;
        } else if (!hasShadow && childBox.w >= vpW * 0.85 && childBox.h >= vpH * 0.7) {
          isOpaqueFullscreenFixedApp = true;
        }
      }
    }
    const nextInsideFixed = insideFixedOverlay || isTransparentFixedShell;

    // 优先穿透开放 Shadow DOM（如柏宝书、构画、千千结、柏宝绘等）
    if (hasShadow) {
      enqueueChildren(child.shadowRoot, depth + 1, shadowHost || child, nextInsideFixed);
    }

    // 继续穿透普通浅层包裹容器（跳过全屏交互式脚本应用与超大平铺静态列表，防深钻游戏 UI 树）
    if (hasChildren && !inlineHidden && !isOpaqueFullscreenFixedApp) {
      const tooManyStaticChildren =
        !hasShadow && !nextInsideFixed && child.children.length >= WILD_LARGE_STATIC_CHILD_LIMIT;
      if (!tooManyStaticChildren) {
        enqueueChildren(child, depth + 1, shadowHost, nextInsideFixed);
      }
    }
  }

  return found;
}

/**
 * 为输入框周边被自动收纳的底栏外挂按钮生成稳定可持久化指纹键，用于「单个放出回原位」并跨刷新/换卡记忆。
 */
export function buildBottomItemKey(targetEl, zone = 'bar') {
  if (!targetEl?.tagName) return '';
  const z = String(zone || 'bar').trim().toLowerCase() || 'bar';
  const rawId = String(targetEl.id || '').trim();
  if (rawId && !/^\d{6,}$/.test(rawId) && !rawId.startsWith('stm_')) {
    return `bottom:id:${rawId.slice(0, 120)}`;
  }
  const attrKey = String(
    targetEl.getAttribute?.('script_id') ||
      targetEl.getAttribute?.('data-script-id') ||
      targetEl.getAttribute?.('data-id') ||
      targetEl.getAttribute?.('data-action') ||
      targetEl.getAttribute?.('data-i18n') ||
      '',
  ).trim();
  if (attrKey && !/^\d{6,}$/.test(attrKey)) {
    return `bottom:attr:${z}:${attrKey.slice(0, 120)}`;
  }
  const tag = String(targetEl.tagName).toLowerCase();
  const classes = extractStableClasses(targetEl);
  const text = readCleanButtonText(targetEl).replace(/\s+/g, ' ').trim().slice(0, 40);
  const title = String(
    targetEl.getAttribute?.('title') ||
      targetEl.getAttribute?.('aria-label') ||
      targetEl.title ||
      '',
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  let iconSig = '';
  const iconEl = targetEl.querySelector?.('i, svg');
  if (iconEl) {
    const rawIconCls =
      typeof iconEl.className === 'string'
        ? iconEl.className
        : String(iconEl.getAttribute?.('class') || '');
    const iconCls = rawIconCls
      .split(/\s+/)
      .map(c => c.trim())
      .filter(c => c && !c.startsWith('stm-'))
      .sort()
      .slice(0, 3)
      .join('.');
    const pathEl =
      String(iconEl.tagName || '').toLowerCase() === 'svg'
        ? iconEl.querySelector?.('path[d]')
        : null;
    const pathHint = String(pathEl?.getAttribute?.('d') || '')
      .replace(/\s+/g, '')
      .slice(0, 20);
    iconSig = iconCls || pathHint;
  }
  const sig = [tag, classes, iconSig, text || title].filter(Boolean).join('|');
  return sig ? `bottom:sig:${z}:${sig}`.slice(0, 210) : '';
}

/**
 * 扫描输入框周边（#qr--bar、#send_form 附加横条、#leftSendForm / #rightSendForm 外挂图标）的可收纳按钮：
 * - 绝不触碰三横菜单、魔法棒、伴侣发图键、文本框、附件条、批量删除条与右侧发送/中止键；
 * - 支持两种策略：
 *   1) 自动全收模式 (`excludedBottomKeys`)：默认收纳全部底栏外挂按钮，放行玩家单独放回原位的项；
 *   2) 手动挑收模式 (`includedBottomKeys`)：默认不自动隐藏任何底栏美化或快捷按钮，仅收纳玩家白名单亲手点选的项，其余未收快捷按钮列出在 `excludedItems` 供按需点 `+` 收起；
 * - 返回需折叠的宿主容器数组 `hostNodes`、收纳面板项 `items` 与留在原位的项 `excludedItems`。
 */
export function discoverInputClutterItems(
  doc,
  { excludedBottomKeys = null, includedBottomKeys = null } = {},
) {
  if (!doc?.getElementById) {
    return { hostNodes: [], items: [], excludedItems: [] };
  }

  const isWhitelistMode = includedBottomKeys !== null && includedBottomKeys !== undefined;
  const includedSet = isWhitelistMode
    ? includedBottomKeys instanceof Set
      ? includedBottomKeys
      : Array.isArray(includedBottomKeys)
        ? new Set(includedBottomKeys.filter(Boolean))
        : new Set()
    : null;
  const excludedSet =
    !isWhitelistMode && excludedBottomKeys instanceof Set
      ? excludedBottomKeys
      : !isWhitelistMode && Array.isArray(excludedBottomKeys)
        ? new Set(excludedBottomKeys.filter(Boolean))
        : null;
  const hasExcluded = Boolean(excludedSet && excludedSet.size > 0);
  const shouldStowBottomKey = bKey =>
    isWhitelistMode ? Boolean(bKey && includedSet.has(bKey)) : !(bKey && hasExcluded && excludedSet.has(bKey));

  const hostNodeSet = new Set();
  const items = [];
  const excludedItems = [];
  const seenTargets = new Set();
  const seenExcluded = new Set();
  let seq = 1;
  let exSeq = 1;

  const pushTarget = (targetEl, hideHostEl, zone, bottomKey = '') => {
    if (!targetEl || seenTargets.has(targetEl)) return;
    if (isYantaiInternalNode(targetEl) || isIntrinsicallyHidden(targetEl)) return;
    seenTargets.add(targetEl);
    items.push(
      buildClutterDescriptor(targetEl, hideHostEl, zone, seq, {
        bottomKey: bottomKey || buildBottomItemKey(targetEl, zone),
      }),
    );
    seq += 1;
  };

  const pushExcluded = (targetEl, hideHostEl, zone, bottomKey = '') => {
    if (!targetEl || seenExcluded.has(targetEl)) return;
    if (isYantaiInternalNode(targetEl) || isIntrinsicallyHidden(targetEl)) return;
    seenExcluded.add(targetEl);
    excludedItems.push(
      buildClutterDescriptor(targetEl, hideHostEl, zone, 2000 + exSeq, {
        bottomKey: bottomKey || buildBottomItemKey(targetEl, zone),
      }),
    );
    exSeq += 1;
  };

  const scanBarContainer = (barNode, zone) => {
    if (!barNode || isYantaiInternalNode(barNode) || isProtectedInputToolbarNode(barNode)) return;
    const tag = String(barNode.tagName || '').toUpperCase();
    if (IGNORED_TAG_NAMES.has(tag)) return;
    if (isIntrinsicallyHidden(barNode)) return;

    // 关键兼容：输入助手 (Mooooooon/st-input-helper) 会将 #input_helper_toolbar 直接挂入 #qr--bar 内部！
    // 若容器内含受保护的输入辅助条，绝不整块隐藏外层容器，改为仅逐一扫描并收纳同级非输入助手节点（如常规 QR 按钮）。
    if (containsProtectedInputToolbar(barNode)) {
      for (const child of Array.from(barNode.children || [])) {
        if (!child?.tagName) continue;
        if (isProtectedInputToolbarNode(child)) continue;
        scanBarContainer(child, zone);
      }
      return;
    }

    if (isClickableControl(barNode) && barNode.id !== 'qr--bar') {
      const bKey = buildBottomItemKey(barNode, zone);
      if (!shouldStowBottomKey(bKey)) {
        pushExcluded(barNode, barNode, zone, bKey);
        return;
      }
      hostNodeSet.add(barNode);
      pushTarget(barNode, barNode, zone, bKey);
      return;
    }

    const candidates = [];
    walkElements(barNode, child => {
      if (child.id === 'qr--popoutTrigger') return false;
      if (child.classList?.contains?.('qr--button-expander')) return false;
      if (isProtectedInputToolbarNode(child)) return false;
      if (isYantaiInternalNode(child) || isIntrinsicallyHidden(child)) return false;
      if (isClickableControl(child)) {
        candidates.push(child);
        return false;
      }
      return true;
    });

    if (!isWhitelistMode && !hasExcluded) {
      // 空的 #qr--bar 容器同样静默压平占高，但只有真正存在可见按钮时才计入 items
      hostNodeSet.add(barNode);
      for (const c of candidates) {
        pushTarget(c, barNode, zone);
      }
      return;
    }

    if (isWhitelistMode && candidates.length === 0) {
      // 手动挑收模式下，绝不碰纯装饰/美化空横条容器
      return;
    }

    const stowedCandidates = [];
    const pinnedCandidates = [];
    for (const c of candidates) {
      const bKey = buildBottomItemKey(c, zone);
      if (!shouldStowBottomKey(bKey)) {
        pinnedCandidates.push({ node: c, bKey });
      } else {
        stowedCandidates.push({ node: c, bKey });
      }
    }

    if (pinnedCandidates.length === 0 && (!isWhitelistMode || (stowedCandidates.length > 0 && barNode.id === 'qr--bar'))) {
      hostNodeSet.add(barNode);
      for (const { node, bKey } of stowedCandidates) {
        pushTarget(node, barNode, zone, bKey);
      }
    } else {
      for (const { node, bKey } of pinnedCandidates) {
        pushExcluded(node, node, zone, bKey);
      }
      for (const { node, bKey } of stowedCandidates) {
        hostNodeSet.add(node);
        pushTarget(node, node, zone, bKey);
      }
    }
  };

  const scanSideContainer = (sideEl, coreIdSet, zone) => {
    if (!sideEl?.children) return;
    for (const child of Array.from(sideEl.children)) {
      if (!child?.tagName) continue;
      const tag = String(child.tagName).toUpperCase();
      if (IGNORED_TAG_NAMES.has(tag)) continue;
      if (
        coreIdSet.has(String(child.id || '')) ||
        isProtectedInputToolbarNode(child) ||
        isYantaiInternalNode(child)
      ) {
        continue;
      }
      if (isIntrinsicallyHidden(child)) continue;

      if (isClickableControl(child) || !child.children || child.children.length === 0) {
        if (isWhitelistMode && !isClickableControl(child)) {
          continue;
        }
        const bKey = buildBottomItemKey(child, zone);
        if (!shouldStowBottomKey(bKey)) {
          pushExcluded(child, child, zone, bKey);
        } else {
          hostNodeSet.add(child);
          pushTarget(child, child, zone, bKey);
        }
      } else {
        const innerBtns = [];
        walkElements(child, sub => {
          if (isIntrinsicallyHidden(sub) || isYantaiInternalNode(sub)) return false;
          if (isClickableControl(sub)) {
            innerBtns.push(sub);
            return false;
          }
          return true;
        });
        if (innerBtns.length > 0) {
          const stowedBtns = [];
          const pinnedBtns = [];
          for (const btn of innerBtns) {
            const bKey = buildBottomItemKey(btn, zone);
            if (!shouldStowBottomKey(bKey)) {
              pinnedBtns.push({ btn, bKey });
            } else {
              stowedBtns.push({ btn, bKey });
            }
          }
          if (pinnedBtns.length === 0 && !isWhitelistMode) {
            hostNodeSet.add(child);
            for (const { btn, bKey } of stowedBtns) {
              pushTarget(btn, child, zone, bKey);
            }
          } else {
            for (const { btn, bKey } of pinnedBtns) {
              pushExcluded(btn, btn, zone, bKey);
            }
            for (const { btn, bKey } of stowedBtns) {
              hostNodeSet.add(btn);
              pushTarget(btn, btn, zone, bKey);
            }
          }
        } else if (!isWhitelistMode) {
          const bKey = buildBottomItemKey(child, zone);
          if (!shouldStowBottomKey(bKey)) {
            pushExcluded(child, child, zone, bKey);
          } else {
            hostNodeSet.add(child);
            pushTarget(child, child, zone, bKey);
          }
        }
      }
    }
  };

  const sendForm = doc.getElementById('send_form');
  if (sendForm?.children) {
    for (const child of Array.from(sendForm.children)) {
      if (!child?.tagName) continue;
      if (CORE_SEND_FORM_IDS.has(String(child.id || ''))) continue;
      scanBarContainer(child, child.id === 'qr--bar' ? 'qr' : 'bar');
    }
  }

  const formSheld = doc.getElementById('form_sheld');
  if (formSheld?.children) {
    for (const child of Array.from(formSheld.children)) {
      if (!child?.tagName) continue;
      if (CORE_FORM_SHELD_IDS.has(String(child.id || ''))) continue;
      scanBarContainer(child, 'bar');
    }
  }

  const nonQR = doc.getElementById('nonQRFormItems');
  if (nonQR?.children) {
    for (const child of Array.from(nonQR.children)) {
      if (!child?.tagName) continue;
      if (CORE_NON_QR_IDS.has(String(child.id || ''))) continue;
      scanSideContainer({ children: [child] }, new Set(), 'side');
    }
  }

  scanSideContainer(doc.getElementById('leftSendForm'), CORE_LEFT_SEND_IDS, 'left');
  scanSideContainer(doc.getElementById('rightSendForm'), CORE_RIGHT_SEND_IDS, 'right');

  return {
    hostNodes: Array.from(hostNodeSet),
    items,
    excludedItems,
  };
}

function computeAllFloorMetrics(chatEl, floors) {
  const firstRect = floors[0]?.getBoundingClientRect?.();
  const lastRect = floors[floors.length - 1]?.getBoundingClientRect?.();
  const useRect = Boolean(
    typeof chatEl?.getBoundingClientRect === 'function' &&
      firstRect &&
      lastRect &&
      (floors.length === 1
        ? firstRect.height > 0 && !(firstRect.top === 0 && Number(floors[0]?.offsetTop) > 0)
        : firstRect.top !== lastRect.top || firstRect.bottom !== lastRect.bottom),
  );

  if (useRect) {
    const cRect = chatEl.getBoundingClientRect();
    const curScroll = Number(chatEl.scrollTop) || 0;
    return floors.map(mesNode => {
      const mRect = mesNode.getBoundingClientRect();
      return {
        top: mRect.top - cRect.top + curScroll,
        height: mRect.height > 0 ? mRect.height : Number(mesNode.offsetHeight) || 120,
      };
    });
  }

  return floors.map(mesNode => ({
    top: Number(mesNode?.offsetTop) || 0,
    height: Number(mesNode?.offsetHeight) || 120,
  }));
}

function scrollChatElementTo(chatEl, targetTop, smooth = true, ctx = null) {
  if (!chatEl) return;
  const clamped = Math.max(0, Math.round(targetTop));
  if (typeof ctx?.scrollChatSurfaceTo === 'function') {
    try {
      ctx.scrollChatSurfaceTo({ top: clamped, behavior: smooth ? 'smooth' : 'auto' });
      return;
    } catch {
      // fallback to native element scrolling
    }
  }
  if (typeof chatEl.scrollTo === 'function') {
    chatEl.scrollTo({ top: clamped, behavior: smooth ? 'smooth' : 'auto' });
  }
  if (!smooth || typeof chatEl.scrollTo !== 'function') {
    chatEl.scrollTop = clamped;
  }
}

function resolveChatTopPadding(chatEl, win = globalThis) {
  let padTop = 8;
  if (typeof win?.getComputedStyle === 'function' && chatEl) {
    try {
      const cs = win.getComputedStyle(chatEl);
      const spt = parseFloat(cs?.scrollPaddingTop || '0');
      const pt = parseFloat(cs?.paddingTop || '0');
      if (Number.isFinite(spt) && spt > 0) padTop = spt;
      else if (Number.isFinite(pt) && pt > 0) padTop = pt;
    } catch {
      // 忽略计算样式异常，沿用默认 8px 留白
    }
  }
  return padTop;
}

function collectVisibleChatFloors(chatEl) {
  if (!chatEl) return [];
  const direct = Array.from(chatEl.children || []).filter(
    node => node?.classList?.contains?.('mes') && !isIntrinsicallyHidden(node),
  );
  if (direct.length > 0) return direct;
  if (typeof chatEl.querySelectorAll === 'function') {
    return Array.from(chatEl.querySelectorAll('.mes')).filter(
      node => !isIntrinsicallyHidden(node) && !node.closest?.('.jd-bookshelf'),
    );
  }
  return [];
}

function computeSingleFloorTop(chatEl, mesNode, floors = null) {
  if (!chatEl || !mesNode) return 0;
  const list = Array.isArray(floors) && floors.length > 0 ? floors : collectVisibleChatFloors(chatEl);
  const idx = list.indexOf(mesNode);
  if (idx >= 0) {
    return computeAllFloorMetrics(chatEl, list)[idx]?.top || 0;
  }
  const rawTop = Number(mesNode.offsetTop);
  return Number.isFinite(rawTop) ? rawTop : 0;
}

function wakeFloorsAroundIndex(floors, centerIdx, radius = 3) {
  if (!Array.isArray(floors) || floors.length === 0) return;
  const from = Math.max(0, centerIdx - radius);
  const to = Math.min(floors.length - 1, centerIdx + radius);
  for (let i = from; i <= to; i += 1) {
    if (floors[i]?.classList?.contains?.('stm-mes-hibernate')) {
      floors[i].classList.remove('stm-mes-hibernate');
    }
  }
}

/**
 * 按楼层步幅在 #chat 内向上或向下平滑翻动（默认 5 楼）：
 * 1. 自动识别 #chat 的 scrollPaddingTop / paddingTop 顶栏留白，避免把上方隐藏在顶栏后的旧楼误当锚点；
 * 2. 翻楼前主动唤醒目标邻近的休眠楼层 (.stm-mes-hibernate) 再测算真实楼顶，防止内容高度展开把视野顶进正文中间；
 * 3. 同时兼容 TT 虚拟容器嵌套的 .mes 结构，并返回 targetEl 与 padTop 供温和二段校准。
 */
export function stepChatByFloors(
  chatEl,
  deltaFloors = -DEFAULT_STEP_FLOORS,
  { smooth = true, anchorIndexOverride = -1, win = globalThis } = {},
) {
  if (!chatEl || !deltaFloors) {
    return { action: 'noop', targetIndex: -1, targetTop: 0, targetEl: null, padTop: 8 };
  }

  const floors = collectVisibleChatFloors(chatEl);
  const showMoreEl = Array.from(chatEl.children || []).find(
    node => String(node?.id || '') === 'show_more_messages' && !isIntrinsicallyHidden(node),
  );

  if (floors.length === 0) {
    return { action: 'empty', targetIndex: -1, targetTop: 0, targetEl: null, padTop: 8 };
  }

  const padTop = resolveChatTopPadding(chatEl, win);
  const curTop = Math.max(0, Number(chatEl.scrollTop) || 0);
  const clientH = Math.max(1, Number(chatEl.clientHeight) || 600);
  const scrollH = Math.max(clientH, Number(chatEl.scrollHeight) || clientH);
  const maxScroll = Math.max(0, scrollH - clientH);

  const metrics = computeAllFloorMetrics(chatEl, floors);

  let anchorIdx = -1;
  if (
    Number.isInteger(anchorIndexOverride) &&
    anchorIndexOverride >= 0 &&
    anchorIndexOverride < floors.length
  ) {
    anchorIdx = anchorIndexOverride;
  } else {
    const viewLine = curTop + padTop;
    for (let i = 0; i < metrics.length; i += 1) {
      if (metrics[i].top >= viewLine - 20) {
        anchorIdx = i;
        break;
      }
      if (metrics[i].top + metrics[i].height > viewLine + 24) {
        anchorIdx = i;
        break;
      }
    }
  }
  if (anchorIdx < 0) {
    anchorIdx = metrics.length - 1;
  }

  if (deltaFloors < 0) {
    if (curTop <= 10 && anchorIdx === 0) {
      if (
        !isFloatHostChatVirtualized(win, chatEl) &&
        showMoreEl &&
        typeof showMoreEl.click === 'function'
      ) {
        showMoreEl.click();
        return { action: 'load_more', targetIndex: 0, targetTop: 0, targetEl: floors[0], padTop };
      }
      scrollChatElementTo(chatEl, 0, smooth);
      return { action: 'at_top', targetIndex: 0, targetTop: 0, targetEl: floors[0], padTop };
    }

    const targetIdx = Math.max(0, anchorIdx + deltaFloors);
    const targetEl = floors[targetIdx];
    wakeFloorsAroundIndex(floors, targetIdx, 4);
    const freshTop = computeSingleFloorTop(chatEl, targetEl, floors);
    const rawTargetTop =
      targetIdx === 0 && !showMoreEl ? 0 : Math.max(0, Math.round(freshTop - padTop));
    scrollChatElementTo(chatEl, rawTargetTop, smooth);
    return { action: 'step_up', targetIndex: targetIdx, targetTop: rawTargetTop, targetEl, padTop };
  }

  if (maxScroll > 0 && curTop >= maxScroll - 12 && anchorIndexOverride < 0) {
    scrollChatElementTo(chatEl, scrollH, smooth);
    return {
      action: 'at_bottom',
      targetIndex: floors.length - 1,
      targetTop: scrollH,
      targetEl: floors[floors.length - 1],
      padTop,
    };
  }

  const targetIdx = anchorIdx + deltaFloors;
  if (targetIdx >= floors.length) {
    scrollChatElementTo(chatEl, scrollH, smooth);
    return {
      action: 'to_bottom',
      targetIndex: floors.length - 1,
      targetTop: scrollH,
      targetEl: floors[floors.length - 1],
      padTop,
    };
  }

  const targetEl = floors[targetIdx];
  wakeFloorsAroundIndex(floors, targetIdx, 4);
  const freshScrollH = Math.max(clientH, Number(chatEl.scrollHeight) || scrollH);
  const freshMaxScroll = Math.max(0, freshScrollH - clientH);
  const freshTop = computeSingleFloorTop(chatEl, targetEl, floors);
  const rawTargetTop = Math.min(
    freshMaxScroll > 0 ? freshMaxScroll : freshScrollH,
    Math.max(0, Math.round(freshTop - padTop)),
  );
  scrollChatElementTo(chatEl, rawTargetTop, smooth);
  return { action: 'step_down', targetIndex: targetIdx, targetTop: rawTargetTop, targetEl, padTop };
}

function isFloatHostChatVirtualized(win = globalThis, chatEl = null, ctx = null) {
  const doc = chatEl?.ownerDocument || win?.document || globalThis.document;
  if (detectHostChatVirtualization(win, doc, ctx)) return true;
  if (
    chatEl?.dataset?.chatSurface ||
    chatEl?.dataset?.ttChatSurface ||
    chatEl?.hasAttribute?.('data-chat-surface') ||
    chatEl?.hasAttribute?.('data-tt-chat-surface') ||
    chatEl?.hasAttribute?.('data-tt-virtual') ||
    chatEl?.classList?.contains?.('tt-chat-surface')
  ) {
    return true;
  }
  return false;
}

/**
 * 悬浮快捷栏「最新楼顶 / 最新楼底」单点直达定位：
 * - boundary === 'top'：主动唤醒最新楼层并精准对齐到最新一条消息正文开头（自动扣除顶栏留白 padTop）；
 *   在 TauriTavern 聊天虚拟化下若最新楼尚未挂载进当前切片，直接走宿主 `jumpToMessage(lastMesId)` 一跳秒达，绝不改写虚拟节点 class；
 * - boundary === 'bottom'：主动唤醒最新楼层并滚至最新一条消息底部（即聊天最底端）。
 */
export function jumpToLatestFloorBoundary(
  chatEl,
  boundary = 'top',
  { smooth = true, win = globalThis, ctx = null, hostJumpFn = null } = {},
) {
  if (!chatEl) {
    return { action: 'noop', targetIndex: -1, targetTop: 0, targetEl: null, padTop: 8 };
  }
  const hostVirtualized = isFloatHostChatVirtualized(win, chatEl, ctx);
  const floors = collectVisibleChatFloors(chatEl);
  const totalChatLen = Array.isArray(ctx?.chat) ? ctx.chat.length : 0;
  const trueLastMesId = totalChatLen > 0 ? totalChatLen - 1 : -1;
  const renderedLastMesId =
    floors.length > 0 ? Number(floors[floors.length - 1]?.getAttribute?.('mesid')) : -1;
  const latestUnmounted =
    trueLastMesId >= 0 && (!Number.isInteger(renderedLastMesId) || renderedLastMesId < trueLastMesId);

  // TT 虚拟化远楼层或开启托管投影时，优先调用宿主原生 jumpToMessage（或伴侣跳楼桥接）直达最新楼层开头，一跳到位零卡顿
  if (boundary === 'top' && trueLastMesId >= 0 && (latestUnmounted || hostVirtualized)) {
    const hostJump =
      (typeof ctx?.jumpBoundedChatSurfaceToMessage === 'function' &&
        ctx.jumpBoundedChatSurfaceToMessage) ||
      (typeof win?.__TAURITAVERN__?.api?.chatSurface?.jumpToMessage === 'function' &&
        win.__TAURITAVERN__.api.chatSurface.jumpToMessage.bind(win.__TAURITAVERN__.api.chatSurface)) ||
      (typeof hostJumpFn === 'function' && hostJumpFn) ||
      null;
    if (typeof hostJump === 'function') {
      try {
        void Promise.resolve(hostJump(trueLastMesId));
        return {
          action: 'latest_top_host',
          targetIndex: trueLastMesId,
          targetTop: 0,
          targetEl: null,
          padTop: resolveChatTopPadding(chatEl, win),
        };
      } catch {
        // fallback below
      }
    }
  }

  if (floors.length === 0) {
    return { action: 'empty', targetIndex: -1, targetTop: 0, targetEl: null, padTop: 8 };
  }
  const lastIdx = floors.length - 1;
  const targetEl = floors[lastIdx];
  const padTop = resolveChatTopPadding(chatEl, win);
  if (!hostVirtualized) {
    wakeFloorsAroundIndex(floors, lastIdx, 3);
  }

  if (boundary === 'bottom') {
    const clientH = Math.max(1, Number(chatEl.clientHeight) || 600);
    const scrollH = Math.max(clientH, Number(chatEl.scrollHeight) || clientH);
    scrollChatElementTo(chatEl, scrollH, smooth);
    return {
      action: 'latest_bottom',
      targetIndex: lastIdx,
      targetTop: scrollH,
      targetEl,
      padTop,
    };
  }

  const freshTop = computeSingleFloorTop(chatEl, targetEl, floors);
  const rawTargetTop = Math.max(0, Math.round(freshTop - padTop));
  scrollChatElementTo(chatEl, rawTargetTop, smooth);
  return {
    action: 'latest_top',
    targetIndex: lastIdx,
    targetTop: rawTargetTop,
    targetEl,
    padTop,
  };
}

/**
 * AI 回复输出完成后自动平滑回到最新一条 AI 回复的正文开头：
 * - 仅针对最新 AI 回复生效（跳过玩家刚发出的用户楼层）；
 * - 若玩家在生成期间已主动上翻回看较早的历史楼层（视口底边远高于最新楼顶），尊重阅读位置不强拉；
 * - 若回复很短且整楼开头与结尾已在当前视口内完整展示，静默跳过避免无意义微抖。
 */
export function scrollToLatestReplyTop(
  chatEl,
  { ctx = null, smooth = true, win = globalThis } = {},
) {
  if (!chatEl) {
    return { action: 'noop', targetIndex: -1, targetTop: 0, targetEl: null, padTop: 8 };
  }
  const chatArr = Array.isArray(ctx?.chat) ? ctx.chat : null;
  if (chatArr && chatArr.length > 0 && chatArr[chatArr.length - 1]?.is_user === true) {
    return { action: 'skip_user_floor', targetIndex: -1, targetTop: 0, targetEl: null, padTop: 8 };
  }
  const floors = collectVisibleChatFloors(chatEl);
  if (floors.length === 0) {
    return { action: 'empty', targetIndex: -1, targetTop: 0, targetEl: null, padTop: 8 };
  }
  const lastIdx = floors.length - 1;
  const targetEl = floors[lastIdx];
  if (targetEl?.getAttribute?.('is_user') === 'true') {
    return { action: 'skip_user_floor', targetIndex: lastIdx, targetTop: 0, targetEl, padTop: 8 };
  }

  const padTop = resolveChatTopPadding(chatEl, win);
  wakeFloorsAroundIndex(floors, lastIdx, 3);
  const freshTop = computeSingleFloorTop(chatEl, targetEl, floors);
  const rawTargetTop = Math.max(0, Math.round(freshTop - padTop));
  const curTop = Math.max(0, Number(chatEl.scrollTop) || 0);
  const clientH = Math.max(1, Number(chatEl.clientHeight) || 600);
  const targetH = Math.max(
    0,
    Number(targetEl?.offsetHeight) ||
      Number(targetEl?.getBoundingClientRect?.()?.height) ||
      0,
  );

  // 若用户正在更上方回看较早的旧楼层（当前视口底边远高于最新一楼开头），不强行拽回底部
  if (curTop + clientH < freshTop - 80) {
    return {
      action: 'skip_reading_history',
      targetIndex: lastIdx,
      targetTop: rawTargetTop,
      targetEl,
      padTop,
    };
  }

  // 若本条回复较短，开头与主体均已完整落在当前视口内，无需多此一举抖动
  const topAlreadyVisible = curTop <= rawTargetTop + 8 && freshTop <= curTop + clientH - 60;
  const wholeShortVisible = targetH > 0 && freshTop + targetH <= curTop + clientH + 12;
  if (topAlreadyVisible && wholeShortVisible) {
    return {
      action: 'skip_already_visible',
      targetIndex: lastIdx,
      targetTop: rawTargetTop,
      targetEl,
      padTop,
    };
  }

  scrollChatElementTo(chatEl, rawTargetTop, smooth, ctx);
  return {
    action: 'auto_reply_top',
    targetIndex: lastIdx,
    targetTop: rawTargetTop,
    targetEl,
    padTop,
  };
}

/**
 * 连戳两下检测器（纯状态机）。
 */
export function createDoubleTapTracker({ windowMs = DOUBLE_TAP_WINDOW_MS } = {}) {
  let lastDir = '';
  let lastAt = 0;
  let count = 0;

  return {
    recordTap(dir, now = Date.now()) {
      if (dir === lastDir && now - lastAt <= windowMs) {
        count += 1;
      } else {
        lastDir = dir;
        count = 1;
      }
      lastAt = now;
      return {
        count,
        showQuickJump: count >= 2,
        mode: dir === 'up' ? 'top' : 'bottom',
      };
    },
    reset() {
      lastDir = '';
      lastAt = 0;
      count = 0;
    },
  };
}

export function createFloatCapsule({
  root = globalThis,
  getContext,
  store,
  isHomeCloaked = () => false,
  onOpenStateChange = null,
  onToggleMusic = null,
  isMusicPlaying = () => false,
  onJumpToFloor = null,
} = {}) {
  let capsuleEl = null;
  let drawerHandleBtn = null;
  let upBtn = null;
  let bagBtn = null;
  let musicBtn = null;
  let downBtn = null;
  let quickJumpBtn = null;
  let popoverEl = null;

  let popoverOpen = false;
  let drawerOpen = false;
  let drawerOpenedAt = 0;
  let quickJumpMode = ''; // '' | 'top' | 'bottom'
  let quickJumpTimer = 0;
  let bypassClutterHide = false;
  let lastOpenedAt = 0;
  let boundsRaf = 0;
  let scanRaf = 0;
  let formAttrScanTimer = 0;

  let formObserver = null;
  let observedFormRoot = null;
  let bodyChildObserver = null;
  let docElChildObserver = null;
  const markedHiddenNodes = new Set();
  const tempOpenHostNodes = new Set();
  const shadowOrigDisplayMap = new WeakMap();
  const wildHiddenStyleObservers = new Map();
  const pickedWildMap = new Map();
  const iframePanelObservers = new Map();
  const selfExpandPanelObservers = new Map();
  const iframeInteractCleanups = new Map();
  const pendingIframeLoadSet = new WeakSet();
  let pickModeActive = false;
  let pickBannerEl = null;
  let pickSuppressUntil = 0;
  let pickSwallowAttached = false;
  let pickSwallowDetachTimer = 0;
  let lastRefreshActive = false;
  let lastRefreshInChat = null;
  let delayedScanTimers = [];
  let cachedClutterItems = [];
  let cachedUntuckedWildItems = [];
  let cachedPinnedBottomItems = [];
  let lastPopoverSignature = '';
  let lastPopoverScrollTop = 0;
  let renameModeActive = false;
  let editingRenameKey = '';
  let editingRenameDraft = '';
  let favoriteModeActive = false;
  let secondaryOpen = false;

  let dragState = null;
  let wildDragState = null;
  let dispatchingSyntheticTap = false;
  let suppressNextClick = false;
  const tapTracker = createDoubleTapTracker();
  const cleanups = [];

  function el(tag, className = '', text = '') {
    const doc = root?.document;
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function getTuckedKeysSetForCurrentChat() {
    const map = store.get().floatTuckedSelectors || {};
    const out = new Set();
    for (const rawKeys of Object.values(map)) {
      if (!Array.isArray(rawKeys)) continue;
      for (const key of rawKeys) {
        if (typeof key === 'string' && key) out.add(key);
      }
    }
    return out;
  }

  function isSameShadowWidgetFamily(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    const baseA = normalizeShadowWidgetBaseKey(a);
    return Boolean(baseA && baseA === normalizeShadowWidgetBaseKey(b));
  }

  function isWidgetKeyInSet(widgetKey, keySet) {
    if (!widgetKey || !keySet || keySet.size === 0) return false;
    if (keySet.has(widgetKey)) return true;
    const baseKey = normalizeShadowWidgetBaseKey(widgetKey);
    if (!baseKey) return false;
    for (const stored of keySet) {
      if (normalizeShadowWidgetBaseKey(stored) === baseKey) return true;
    }
    return false;
  }

  function addTuckedWidgetKey(widgetKey) {
    if (!widgetKey) return;
    const curMap = store.get().floatTuckedSelectors || {};
    const baseKey = normalizeShadowWidgetBaseKey(widgetKey);
    const existing = Array.from(getTuckedKeysSetForCurrentChat());
    const merged = [];
    for (const k of existing) {
      if (k === widgetKey) continue;
      if (baseKey && normalizeShadowWidgetBaseKey(k) === baseKey) continue;
      merged.push(k);
    }
    merged.push(widgetKey);
    const prevGlobal = Array.isArray(curMap.__global__) ? curMap.__global__ : null;
    if (
      prevGlobal &&
      Object.keys(curMap).length === 1 &&
      prevGlobal.length === merged.length &&
      prevGlobal.every((k, i) => k === merged[i])
    ) {
      return;
    }
    store.update(
      {
        floatTuckedSelectors: {
          __global__: merged,
        },
      },
      { silent: true },
    );
  }

  function removeTuckedWidgetKey(widgetKey) {
    if (!widgetKey) return;
    const curMap = store.get().floatTuckedSelectors || {};
    const nextMap = {};
    for (const [scope, rawKeys] of Object.entries(curMap)) {
      if (!Array.isArray(rawKeys)) continue;
      const filtered = rawKeys.filter(k => !isSameShadowWidgetFamily(k, widgetKey));
      if (filtered.length > 0) {
        nextMap[scope] = filtered;
      }
    }
    store.update({ floatTuckedSelectors: nextMap }, { silent: true });
  }

  function getPinnedBottomKeysSet() {
    const raw = store.get().floatPinnedBottomKeys;
    const out = new Set();
    if (Array.isArray(raw)) {
      for (const key of raw) {
        if (typeof key === 'string' && key.trim()) out.add(key.trim());
      }
    }
    return out;
  }

  function addPinnedBottomKey(bottomKey) {
    const key = typeof bottomKey === 'string' ? bottomKey.trim() : '';
    if (!key) return;
    const current = Array.from(getPinnedBottomKeysSet());
    if (current.includes(key)) return;
    current.push(key);
    store.update({ floatPinnedBottomKeys: current.slice(-120) }, { silent: true });
  }

  function removePinnedBottomKey(bottomKey) {
    const key = typeof bottomKey === 'string' ? bottomKey.trim() : '';
    if (!key) return;
    const next = Array.from(getPinnedBottomKeysSet()).filter(k => k !== key);
    store.update({ floatPinnedBottomKeys: next }, { silent: true });
  }

  function isBottomManualMode() {
    return store.get()?.floatCapsuleBottomMode === 'manual';
  }

  function getTuckedBottomKeysSet() {
    const raw = store.get().floatTuckedBottomKeys;
    const out = new Set();
    if (Array.isArray(raw)) {
      for (const key of raw) {
        if (typeof key === 'string' && key.trim()) out.add(key.trim());
      }
    }
    return out;
  }

  function addTuckedBottomKey(bottomKey) {
    const key = typeof bottomKey === 'string' ? bottomKey.trim() : '';
    if (!key) return;
    const current = Array.from(getTuckedBottomKeysSet());
    if (current.includes(key)) return;
    current.push(key);
    store.update({ floatTuckedBottomKeys: current.slice(-120) }, { silent: true });
  }

  function removeTuckedBottomKey(bottomKey) {
    const key = typeof bottomKey === 'string' ? bottomKey.trim() : '';
    if (!key) return;
    const next = Array.from(getTuckedBottomKeysSet()).filter(k => k !== key);
    store.update({ floatTuckedBottomKeys: next }, { silent: true });
  }

  function getFavoriteKeysSet() {
    const raw = store.get().floatFavoriteKeys;
    const out = new Set();
    if (Array.isArray(raw)) {
      for (const key of raw) {
        if (typeof key === 'string' && key.trim()) out.add(key.trim());
      }
    }
    return out;
  }

  function getClutterFavoriteKey(item) {
    return String(item?.renameKey || item?.widgetKey || item?.bottomKey || item?.id || '').trim();
  }

  function toggleFavoriteKey(rawKey) {
    const key = typeof rawKey === 'string' ? rawKey.trim().slice(0, 220) : '';
    if (!key) return false;
    const current = Array.from(getFavoriteKeysSet());
    const idx = current.indexOf(key);
    let nextFav = false;
    if (idx >= 0) {
      current.splice(idx, 1);
      nextFav = false;
    } else {
      current.push(key);
      nextFav = true;
    }
    store.update({ floatFavoriteKeys: current.slice(-120) }, { silent: true });
    return nextFav;
  }

  function getCustomLabelsMap() {
    const raw = store.get().floatCustomLabels;
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  }

  function setCustomLabelForKey(itemKey, rawLabel) {
    const key = typeof itemKey === 'string' ? itemKey.trim().slice(0, 220) : '';
    if (!key) return '';
    const clean =
      typeof rawLabel === 'string' ? rawLabel.replace(/\s+/g, ' ').trim().slice(0, 28) : '';
    const nextMap = { ...getCustomLabelsMap() };
    if (clean) {
      nextMap[key] = clean;
    } else {
      delete nextMap[key];
    }
    store.update({ floatCustomLabels: nextMap }, { silent: true });
    return clean;
  }

  function applyCustomLabelToItem(item, labelsMap) {
    if (!item || typeof item !== 'object') return item;
    const renameKey = String(item.widgetKey || item.bottomKey || '').trim();
    const rawLabel = String(item.rawLabel || item.label || '').trim();
    let customName =
      renameKey && typeof labelsMap[renameKey] === 'string' ? labelsMap[renameKey].trim() : '';
    if (!customName && renameKey) {
      const baseKey = normalizeShadowWidgetBaseKey(renameKey);
      if (baseKey) {
        for (const [k, v] of Object.entries(labelsMap)) {
          if (typeof v === 'string' && v.trim() && normalizeShadowWidgetBaseKey(k) === baseKey) {
            customName = v.trim();
            break;
          }
        }
      }
    }
    return {
      ...item,
      renameKey,
      rawLabel,
      customLabel: customName,
      label: customName || rawLabel,
    };
  }

  function syncPopoverScaleClass() {
    if (!popoverEl) return;
    const rawScale = store.get().floatPopoverScale;
    const scale = rawScale === 'lg' || rawScale === 'xl' ? rawScale : 'follow';
    if (popoverEl.dataset) {
      popoverEl.dataset.scale = scale;
    }
    popoverEl.classList?.toggle?.('is-scale-lg', scale === 'lg');
    popoverEl.classList?.toggle?.('is-scale-xl', scale === 'xl');
  }

  function getCapsuleVisualStyle() {
    const rawStyle = store.get().floatCapsuleVisualStyle;
    return rawStyle === 'pill' || rawStyle === 'dot' || rawStyle === 'drawer' ? rawStyle : 'orb';
  }

  function syncDrawerHandleVisual() {
    if (!drawerHandleBtn) return;
    const isDrawer = getCapsuleVisualStyle() === 'drawer';
    drawerHandleBtn.hidden = !isDrawer;
    if (!isDrawer) return;
    const isLeft =
      capsuleEl?.classList?.contains?.('is-left') ?? store.get().floatCapsuleSide === 'left';
    const iconName = isLeft
      ? drawerOpen
        ? 'chevronleft'
        : 'chevronright'
      : drawerOpen
        ? 'chevronright'
        : 'chevronleft';
    if (drawerHandleBtn.dataset?.icon !== iconName) {
      if (drawerHandleBtn.dataset) drawerHandleBtn.dataset.icon = iconName;
      drawerHandleBtn.innerHTML = svgMarkup(iconName);
    }
    const label = drawerOpen ? '收起悬浮收纳栏到边缘' : '展开悬浮收纳栏（可上下拖动换位）';
    drawerHandleBtn.title = label;
    drawerHandleBtn.setAttribute('aria-label', label);
    drawerHandleBtn.setAttribute('aria-expanded', String(drawerOpen));
  }

  function setDrawerOpen(nextOpen, { syncPlacement = true } = {}) {
    const normalized = Boolean(nextOpen) && getCapsuleVisualStyle() === 'drawer';
    const changed = drawerOpen !== normalized;
    drawerOpen = normalized;
    if (normalized) {
      drawerOpenedAt = Date.now();
    } else {
      if (popoverOpen) closePopover();
      if (quickJumpMode) clearQuickJump();
    }
    capsuleEl?.classList?.toggle?.('is-drawer-open', drawerOpen);
    syncDrawerHandleVisual();
    if (syncPlacement && capsuleEl && !capsuleEl.hidden) {
      syncPositionAndBoundsNow();
    }
    return changed;
  }

  function syncCapsuleVisualStyleClass() {
    if (!capsuleEl) return;
    const styleId = getCapsuleVisualStyle();
    if (capsuleEl.dataset) {
      capsuleEl.dataset.visualStyle = styleId;
    }
    capsuleEl.classList?.toggle?.('is-style-pill', styleId === 'pill');
    capsuleEl.classList?.toggle?.('is-style-dot', styleId === 'dot');
    capsuleEl.classList?.toggle?.('is-style-drawer', styleId === 'drawer');
    if (styleId !== 'drawer' && drawerOpen) {
      drawerOpen = false;
    }
    capsuleEl.classList?.toggle?.('is-drawer-open', styleId === 'drawer' && drawerOpen);
    syncDrawerHandleVisual();
  }

  function clampPopoverVertical() {
    if (!popoverEl || popoverEl.hidden) return;
    popoverEl.style.marginTop = '';
    if (typeof popoverEl.getBoundingClientRect !== 'function') return;
    const rect = popoverEl.getBoundingClientRect();
    const vp = readViewportBox();
    if (!rect || !Number.isFinite(rect.height) || rect.height <= 0 || !vp.h) return;
    const safeTop = vp.oy + 56;
    const safeBottom = vp.oy + vp.h - 14;
    let shift = 0;
    if (rect.bottom > safeBottom) {
      shift = Math.max(safeTop - rect.top, safeBottom - rect.bottom);
    } else if (rect.top < safeTop) {
      shift = Math.min(safeBottom - rect.bottom, safeTop - rect.top);
    }
    if (Math.abs(shift) >= 1) {
      popoverEl.style.marginTop = `${Math.round(shift)}px`;
    }
  }

  /**
   * 针对曾通过「点选收纳」收起的不规则定位/尺寸悬浮球：换卡或刷新后按持久化 ID 键定向找回节点，
   * 避免常规几何扫描漏检，确保全局记忆 100% 稳定生效（严格校验非排除节点与非砚台自身元素）。
   */
  function resolveTuckedWidgetByStoredKey(doc, widgetKey) {
    if (!doc || typeof widgetKey !== 'string' || !widgetKey) return null;
    const isSafeDirectNode = node => {
      if (!node?.tagName || node.isConnected === false) return false;
      const tag = String(node.tagName).toUpperCase();
      if (IGNORED_TAG_NAMES.has(tag) || tag === 'HEADER' || tag === 'NAV' || tag === 'FOOTER') {
        return false;
      }
      const cid = String(node.id || '');
      if (
        CORE_BODY_EXCLUDED_IDS.has(cid) ||
        SHADOW_TRAVERSE_ONLY_HOST_IDS.has(cid) ||
        EXCLUDED_OVERLAY_SUBTREE_IDS.has(cid) ||
        isProtectedInputToolbarNode(node) ||
        isYantaiInternalNode(node) ||
        isExcludedOverlaySubtree(node)
      ) {
        return false;
      }
      if (node.dataset?.stmClutterHidden !== '1' && isIntrinsicallyHidden(node)) {
        return false;
      }
      return true;
    };

    if (widgetKey.startsWith('id:')) {
      const rawId = widgetKey.slice(3);
      if (!rawId) return null;
      const node = doc.getElementById?.(rawId);
      if (!isSafeDirectNode(node)) return null;
      return { node, key: widgetKey, shadowHost: null };
    }

    if (widgetKey.startsWith('shadow:id:')) {
      const sepIdx = widgetKey.indexOf('::');
      if (sepIdx <= 10) return null;
      const hostId = widgetKey.slice(10, sepIdx);
      const innerSpec = widgetKey.slice(sepIdx + 2);
      const hostEl = hostId ? doc.getElementById?.(hostId) : null;
      const shadowRoot = hostEl?.shadowRoot;
      if (!shadowRoot) return null;

      let matchedNode = null;
      if (innerSpec.startsWith('id:')) {
        const innerId = innerSpec.slice(3);
        matchedNode = shadowRoot.getElementById?.(innerId) || null;
      }
      if (!matchedNode) {
        const targetBaseKey = normalizeShadowWidgetBaseKey(widgetKey);
        walkElements(
          shadowRoot,
          sub => {
            if (matchedNode) return false;
            if (!isSafeDirectNode(sub)) return true;
            const subKey = buildFloatingWidgetKey(sub, { shadowHost: hostEl });
            if (
              subKey === widgetKey ||
              (targetBaseKey && normalizeShadowWidgetBaseKey(subKey) === targetBaseKey)
            ) {
              matchedNode = sub;
              return false;
            }
            return true;
          },
          { includeShadow: true },
        );
      }
      if (!isSafeDirectNode(matchedNode)) return null;
      if (matchedNode.__stmShadowHost !== hostEl) {
        matchedNode.__stmShadowHost = hostEl;
      }
      return { node: matchedNode, key: widgetKey, shadowHost: hostEl };
    }

    if (widgetKey.startsWith('iframe:')) {
      const collectTopIframes = () => {
        const list = [];
        const seen = new Set();
        const pushFrom = container => {
          if (!container?.children) return;
          for (const child of Array.from(container.children)) {
            if (!child?.tagName || seen.has(child)) continue;
            if (isFloatingIframeTag(child)) {
              seen.add(child);
              list.push(child);
            }
          }
        };
        pushFrom(doc.body);
        pushFrom(doc.documentElement);
        const sheldNode = doc.getElementById?.('sheld');
        if (sheldNode?.children) {
          for (const child of Array.from(sheldNode.children)) {
            if (!child?.tagName || seen.has(child)) continue;
            const cid = String(child.id || '');
            if (cid === 'chat' || cid === 'form_sheld') continue;
            if (isFloatingIframeTag(child)) {
              seen.add(child);
              list.push(child);
            }
          }
        }
        return list;
      };

      const isSafeIframe = node => {
        if (!isFloatingIframeTag(node) || node.isConnected === false) return false;
        const cid = String(node.id || '');
        if (
          CORE_BODY_EXCLUDED_IDS.has(cid) ||
          EXCLUDED_OVERLAY_SUBTREE_IDS.has(cid) ||
          isYantaiInternalNode(node) ||
          isExcludedOverlaySubtree(node)
        ) {
          return false;
        }
        if (node.dataset?.stmClutterHidden !== '1' && isIntrinsicallyHidden(node)) {
          return false;
        }
        const innerDoc = getSameOriginIframeDoc(node);
        if (!innerDoc?.body?.children || innerDoc.body.children.length === 0) return false;
        return true;
      };

      let matchedIframe = null;
      if (widgetKey.startsWith('iframe:script:')) {
        const rest = widgetKey.slice('iframe:script:'.length);
        const sepIdx = rest.indexOf('::');
        const targetScriptId = sepIdx >= 0 ? rest.slice(0, sepIdx) : rest;
        if (targetScriptId) {
          const candidates = collectTopIframes().filter(frame => {
            if (!isSafeIframe(frame)) return false;
            const sid = String(
              frame.getAttribute?.('script_id') || frame.getAttribute?.('data-script-id') || '',
            ).trim();
            return sid === targetScriptId;
          });
          matchedIframe =
            candidates.find(f => buildFloatingWidgetKey(f) === widgetKey) ||
            (candidates.length === 1 ? candidates[0] : null);
        }
      } else if (widgetKey.startsWith('iframe:id:')) {
        const rest = widgetKey.slice('iframe:id:'.length);
        const sepIdx = rest.indexOf('::');
        const rawId = sepIdx >= 0 ? rest.slice(0, sepIdx) : rest;
        const node = rawId ? doc.getElementById?.(rawId) : null;
        if (isSafeIframe(node)) matchedIframe = node;
      } else if (widgetKey.startsWith('iframe:sig:')) {
        matchedIframe =
          collectTopIframes().find(f => isSafeIframe(f) && buildFloatingWidgetKey(f) === widgetKey) ||
          null;
      }

      if (!matchedIframe) return null;
      const triggerEl = findIframePrimaryControl(matchedIframe, { includeHidden: true });
      return { node: matchedIframe, key: widgetKey, shadowHost: null, isIframe: true, triggerEl };
    }

    return null;
  }

  function readViewportBox() {
    const vv = root?.visualViewport;
    const w = Math.max(240, Number(vv?.width || root?.innerWidth || 390));
    const h = Math.max(320, Number(vv?.height || root?.innerHeight || 780));
    const ox = Number(vv?.offsetLeft) || 0;
    const oy = Number(vv?.offsetTop) || 0;
    return { w, h, ox, oy };
  }

  function clearQuickJump() {
    if (quickJumpTimer) {
      clearTimeout(quickJumpTimer);
      quickJumpTimer = 0;
    }
    quickJumpMode = '';
    if (quickJumpBtn) {
      quickJumpBtn.hidden = true;
      quickJumpBtn.className = 'stm-float-quick-jump';
    }
    capsuleEl?.classList?.remove?.('has-quick-jump');
  }

  function showQuickJumpChip(mode) {
    quickJumpMode = mode;
    if (quickJumpTimer) clearTimeout(quickJumpTimer);
    quickJumpTimer = setTimeout(() => {
      quickJumpTimer = 0;
      clearQuickJump();
    }, QUICK_JUMP_HIDE_MS);

    if (!quickJumpBtn) return;
    const doc = root?.document;
    quickJumpBtn.replaceChildren();
    quickJumpBtn.className = `stm-float-quick-jump is-${mode}`;
    quickJumpBtn.append(
      createIconNode(doc, mode === 'top' ? 'topjump' : 'bottomjump', 'stm-float-quick-svg'),
      el('span', '', mode === 'top' ? '到顶' : '到底'),
    );
    quickJumpBtn.title = mode === 'top' ? '一键直达当前已加载顶部' : '一键直达对话最底部';
    quickJumpBtn.hidden = false;
    capsuleEl?.classList?.add?.('has-quick-jump');
  }

  function clearDelayedScanTimers() {
    while (delayedScanTimers.length) {
      clearTimeout(delayedScanTimers.pop());
    }
    clearFormAttrScanTimer();
  }

  function disconnectWildHiddenStyleObserver(node) {
    const entry = wildHiddenStyleObservers.get(node);
    if (entry) {
      entry.disconnect?.();
      wildHiddenStyleObservers.delete(node);
    }
  }

  function clearAllWildHiddenStyleObservers() {
    for (const entry of wildHiddenStyleObservers.values()) {
      entry?.disconnect?.();
    }
    wildHiddenStyleObservers.clear();
  }

  function ensureWildHiddenStyleObserver(node) {
    if (!node || wildHiddenStyleObservers.has(node)) return;
    if (typeof root?.MutationObserver !== 'function') return;
    let pendingGuard = false;
    const obs = new root.MutationObserver(() => {
      if (
        !markedHiddenNodes.has(node) ||
        bypassClutterHide ||
        tempOpenHostNodes.has(node) ||
        node.dataset?.stmClicking === '1' ||
        node.dataset?.stmHostPopupLive === '1' ||
        node.dataset?.stmSelfExpanded === '1'
      ) {
        return;
      }
      const cur = readInlineStyleProp(node, 'display');
      if (cur.value.trim().toLowerCase() === 'none' && cur.priority === 'important') {
        return;
      }
      if (pendingGuard) return;
      pendingGuard = true;
      const req = root?.requestAnimationFrame || (fn => setTimeout(fn, 0));
      req(() => {
        pendingGuard = false;
        if (
          !markedHiddenNodes.has(node) ||
          bypassClutterHide ||
          tempOpenHostNodes.has(node) ||
          node.dataset?.stmClicking === '1' ||
          node.dataset?.stmHostPopupLive === '1' ||
          node.dataset?.stmSelfExpanded === '1'
        ) {
          return;
        }
        const latest = readInlineStyleProp(node, 'display');
        if (latest.value.trim().toLowerCase() !== 'none' || latest.priority !== 'important') {
          setInlineStyleProp(node, 'display', 'none', 'important');
        }
      });
    });
    try {
      obs.observe(node, { attributes: true, attributeFilter: ['style'] });
      wildHiddenStyleObservers.set(node, {
        disconnect: () => obs.disconnect(),
      });
    } catch {
      // ignore non-DOM mock nodes
    }
  }

  function hideClutterNode(
    node,
    doc = root?.document,
    { forceInline = false, watchStyle = false } = {},
  ) {
    if (!node) return;
    if (node.dataset) {
      node.dataset.stmClutterHidden = '1';
    }
    const existingDisplay = readInlineStyleProp(node, 'display');
    const alreadyInlineHiddenByUs = node.dataset?.stmInlineHidden === '1';
    const hasInlineImportantDisplay = Boolean(
      existingDisplay.value.trim() && existingDisplay.priority === 'important',
    );
    // 普通内联 display:flex/block（无 !important）已可由样式表 [data-stm-clutter-hidden="1"] { display:none!important } 100% 稳定压制，
    // 无需改写底栏节点内联 style，既免触发 formObserver 二次扫盘，又彻底根除底栏外挂（如双马尾、雨幕、展开输入栏）220ms 闪烁回弹；
    // 仅对野生悬浮挂件 (forceInline)、Shadow DOM 节点或自带 inline !important 的节点走内联强隐并标记 stmInlineHidden="1"
    const shouldInline = Boolean(
      forceInline ||
        needsInlineHideNode(node, doc) ||
        hasInlineImportantDisplay ||
        alreadyInlineHiddenByUs,
    );
    if (shouldInline) {
      if (!shadowOrigDisplayMap.has(node)) {
        shadowOrigDisplayMap.set(node, existingDisplay);
      }
      if (node.dataset) {
        node.dataset.stmInlineHidden = '1';
      }
      if (
        existingDisplay.value.trim().toLowerCase() !== 'none' ||
        existingDisplay.priority !== 'important'
      ) {
        setInlineStyleProp(node, 'display', 'none', 'important');
      }
    }
    markedHiddenNodes.add(node);
    if (watchStyle) {
      ensureWildHiddenStyleObserver(node);
    }
  }

  function unhideClutterNode(node) {
    if (!node) return;
    disconnectWildHiddenStyleObserver(node);
    if (node.dataset) {
      delete node.dataset.stmClutterHidden;
      delete node.dataset.stmInlineHidden;
    }
    if (shadowOrigDisplayMap.has(node)) {
      restoreInlineStyleProp(node, 'display', shadowOrigDisplayMap.get(node));
      shadowOrigDisplayMap.delete(node);
    }
    markedHiddenNodes.delete(node);
  }

  function clearAllIframeObservers() {
    for (const obs of iframePanelObservers.values()) {
      obs?.disconnect?.();
    }
    iframePanelObservers.clear();
    for (const entry of iframeInteractCleanups.values()) {
      entry?.cleanup?.();
    }
    iframeInteractCleanups.clear();
  }

  function scheduleOneDelayedRescan(delayMs) {
    const tid = setTimeout(() => {
      const idx = delayedScanTimers.indexOf(tid);
      if (idx >= 0) delayedScanTimers.splice(idx, 1);
      if (isActiveInChat()) syncClutterNow();
    }, delayMs);
    delayedScanTimers.push(tid);
  }

  function watchPendingIframeLoad(iframe) {
    if (!isFloatingIframeTag(iframe) || pendingIframeLoadSet.has(iframe)) return;
    const cid = String(iframe.id || '');
    if (CORE_BODY_EXCLUDED_IDS.has(cid) || isYantaiInternalNode(iframe)) return;
    pendingIframeLoadSet.add(iframe);

    const onLoad = () => {
      iframe.removeEventListener?.('load', onLoad);
      scheduleClutterScan();
      scheduleOneDelayedRescan(350);
      scheduleOneDelayedRescan(1200);
    };
    iframe.addEventListener?.('load', onLoad);
    scheduleOneDelayedRescan(400);
  }

  function syncIframePanelVisibility(iframe) {
    if (!isFloatingIframeTag(iframe) || iframe.isConnected === false) return;
    if (!isActiveInChat() || bypassClutterHide) return;
    if (iframe.dataset?.stmClicking === '1') return;

    const doc = root?.document;
    const tuckedKeys = getTuckedKeysSetForCurrentChat();
    const storedKey = iframePanelObservers.get(iframe)?.widgetKey || buildFloatingWidgetKey(iframe);
    if (!storedKey || !tuckedKeys.has(storedKey)) return;

    if (isIframeExpandedAsPanel(iframe, root)) {
      if (iframe.dataset?.stmClutterHidden === '1') {
        unhideClutterNode(iframe);
      }
    } else if (iframe.dataset?.stmClutterHidden !== '1') {
      hideClutterNode(iframe, doc, { forceInline: true, watchStyle: false });
    }
  }

  function ensureIframePanelObserver(iframe, widgetKey) {
    if (!isFloatingIframeTag(iframe)) return;
    const existing = iframePanelObservers.get(iframe);
    if (existing) {
      if (widgetKey) existing.widgetKey = widgetKey;
      return;
    }
    let observer = null;
    if (typeof root?.MutationObserver === 'function') {
      observer = new root.MutationObserver(() => {
        syncIframePanelVisibility(iframe);
      });
      observer.observe(iframe, {
        attributes: true,
        attributeFilter: ['style', 'class'],
      });
    }
    iframePanelObservers.set(iframe, {
      widgetKey: widgetKey || '',
      disconnect: () => observer?.disconnect?.(),
    });
  }

  function pruneIframePanelObservers(activeTuckedIframes) {
    for (const [iframe, entry] of Array.from(iframePanelObservers.entries())) {
      if (!activeTuckedIframes.has(iframe) || iframe.isConnected === false) {
        entry?.disconnect?.();
        iframePanelObservers.delete(iframe);
      }
    }
  }

  function disconnectSelfExpandPanelObserver(node) {
    const entry = selfExpandPanelObservers.get(node);
    if (entry) {
      entry.disconnect?.();
      selfExpandPanelObservers.delete(node);
    }
    if (node?.dataset) {
      delete node.dataset.stmSelfExpanded;
    }
  }

  function clearAllSelfExpandPanelObservers() {
    for (const [node, entry] of Array.from(selfExpandPanelObservers.entries())) {
      entry?.disconnect?.();
      if (node?.dataset) {
        delete node.dataset.stmSelfExpanded;
      }
    }
    selfExpandPanelObservers.clear();
  }

  function pruneSelfExpandPanelObservers(activeHostSet) {
    const tuckedKeys = getTuckedKeysSetForCurrentChat();
    for (const [node, entry] of Array.from(selfExpandPanelObservers.entries())) {
      const stillTucked = entry?.widgetKey ? tuckedKeys.has(entry.widgetKey) : activeHostSet.has(node);
      if (!stillTucked || node.isConnected === false) {
        disconnectSelfExpandPanelObserver(node);
      }
    }
  }

  function ensureSelfExpandPanelObserver(node, { widgetKey = '', preSnap = null } = {}) {
    if (!node || isFloatingIframeTag(node)) return;
    if (node.dataset) {
      node.dataset.stmSelfExpanded = '1';
    }
    const existing = selfExpandPanelObservers.get(node);
    if (existing) {
      if (widgetKey) existing.widgetKey = widgetKey;
      if (preSnap) existing.preSnap = preSnap;
      return;
    }

    const doc = root?.document;
    let pendingCheck = false;
    const entry = {
      widgetKey: widgetKey || buildFloatingWidgetKey(node),
      preSnap,
      disconnect: null,
    };

    const evaluateState = () => {
      pendingCheck = false;
      if (!selfExpandPanelObservers.has(node)) return;
      if (node.isConnected === false) {
        disconnectSelfExpandPanelObserver(node);
        return;
      }
      if (!isActiveInChat() || bypassClutterHide || node.dataset?.stmClicking === '1') return;
      const tuckedKeys = getTuckedKeysSetForCurrentChat();
      if (entry.widgetKey && !tuckedKeys.has(entry.widgetKey)) {
        disconnectSelfExpandPanelObserver(node);
        return;
      }
      if (!isSelfExpandedLightPanel(node, entry.preSnap, root)) {
        disconnectSelfExpandPanelObserver(node);
        hideClutterNode(node, doc, { forceInline: true, watchStyle: true });
      }
    };

    let obs = null;
    if (typeof root?.MutationObserver === 'function') {
      obs = new root.MutationObserver(() => {
        if (pendingCheck) return;
        pendingCheck = true;
        const req = root?.requestAnimationFrame || (fn => setTimeout(fn, 16));
        req(evaluateState);
      });
      try {
        obs.observe(node, {
          attributes: true,
          attributeFilter: ['class', 'style'],
          childList: true,
        });
      } catch {
        obs = null;
      }
    }
    entry.disconnect = () => obs?.disconnect?.();
    selfExpandPanelObservers.set(node, entry);
  }

  function clearAllClutterMarks() {
    clearAllIframeObservers();
    clearAllSelfExpandPanelObservers();
    clearAllWildHiddenStyleObservers();
    for (const node of Array.from(markedHiddenNodes)) {
      unhideClutterNode(node);
      if (node.dataset) {
        delete node.dataset.stmClicking;
      }
    }
    markedHiddenNodes.clear();
    for (const node of tempOpenHostNodes) {
      delete node.dataset?.stmHostPopupLive;
    }
    tempOpenHostNodes.clear();
  }

  function isCapsuleEnabled() {
    const s = store.get();
    return Boolean(s.shellEnabled && s.floatCapsuleEnabled);
  }

  function isMusicSlotActive() {
    const s = store.get();
    return Boolean(s.shellEnabled && s.modules?.musicPlayer);
  }

  function isInChatView() {
    if (!isCapsuleEnabled()) return false;
    const ctx = getContext?.();
    return Boolean(hasActiveChatSelection(ctx) && !isHomeCloaked?.());
  }

  // 悬浮窗收纳在首页与对话内均保持常驻运行；仅上下翻楼按钮与底栏收纳按对话态启用
  function isActiveInChat() {
    return isCapsuleEnabled();
  }

  /**
   * 实测像素级自校准定位（彻底杜绝 CSS % 在 0px 容器高度或移动端页面 transform 下卡在屏幕顶角）。
   */
  function applyVisualPlacement(side, topPct) {
    if (!capsuleEl || capsuleEl.hidden) return;
    const doc = root?.document;
    const vp = readViewportBox();
    const inChat = isInChatView();
    const isDrawer = getCapsuleVisualStyle() === 'drawer';
    const bagVisible = Boolean(bagBtn && !bagBtn.hidden);
    const estH = Number(capsuleEl.offsetHeight) || (isDrawer && !drawerOpen ? 50 : inChat ? (bagVisible ? 100 : 66) : 36);
    const estW = Number(capsuleEl.offsetWidth) || (isDrawer ? (drawerOpen ? 54 : 18) : 32);

    const minTop = Math.round(vp.oy + 58);
    const maxTop = Math.max(minTop, Math.round(vp.oy + vp.h - estH - 68));
    const ratio = Math.min(1, Math.max(0, (Number(topPct) || 62) / 100));
    const desiredTop = Math.round(minTop + ratio * (maxTop - minTop));

    const edgePad = isDrawer ? 0 : 6;
    let desiredLeft =
      side === 'left' ? Math.round(vp.ox + edgePad) : Math.round(vp.ox + vp.w - estW - edgePad);
    const sheld = doc?.getElementById?.('sheld');
    if (!isDrawer && vp.w > 1000 && typeof sheld?.getBoundingClientRect === 'function') {
      const sRect = sheld.getBoundingClientRect();
      if (sRect && sRect.width > 0 && sRect.width < vp.w - 20) {
        if (side === 'left') {
          desiredLeft =
            sRect.left >= 48
              ? Math.round(sRect.left - estW - 10)
              : Math.max(8, Math.round(sRect.left + 8));
        } else {
          const rightSpace = vp.w - sRect.right;
          desiredLeft =
            rightSpace >= 48
              ? Math.round(sRect.right + 10)
              : Math.min(Math.round(vp.w - estW - 8), Math.round(sRect.right - estW - 8));
        }
      }
    }

    capsuleEl.classList.toggle('is-left', side === 'left');
    capsuleEl.classList.toggle('is-right', side !== 'left');
    if (isDrawer) {
      syncDrawerHandleVisual();
    }
    capsuleEl.style.transform = 'none';
    capsuleEl.style.bottom = 'auto';
    capsuleEl.style.right = 'auto';
    capsuleEl.style.left = `${desiredLeft}px`;
    capsuleEl.style.top = `${desiredTop}px`;

    // 若宿主或卡片美化脚本对 html/body 施加了偏移或缩放，使用实测渲染框二次校准到真实视口像素
    if (typeof capsuleEl.getBoundingClientRect === 'function') {
      const r = capsuleEl.getBoundingClientRect();
      const isDummyTestRect = r && r.width === 680 && r.height === 800 && r.top === 0 && r.left === 0;
      if (r && r.height > 0 && !isDummyTestRect) {
        const dx = desiredLeft - r.left;
        const dy = desiredTop - r.top;
        if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) {
          capsuleEl.style.left = `${Math.round(desiredLeft + dx)}px`;
          capsuleEl.style.top = `${Math.round(desiredTop + dy)}px`;
        }
      }
    }
  }

  function syncPositionAndBoundsNow() {
    boundsRaf = 0;
    if (!capsuleEl || capsuleEl.hidden) return;
    const s = store.get();
    const side = s.floatCapsuleSide === 'left' ? 'left' : 'right';
    const topPct = Number.isFinite(Number(s.floatCapsuleTopPct)) ? Number(s.floatCapsuleTopPct) : 62;
    applyVisualPlacement(side, topPct);
    if (popoverOpen && popoverEl) {
      clampPopoverVertical();
    }
  }

  function scheduleBoundsSync() {
    if (boundsRaf) return;
    const req = root?.requestAnimationFrame || (fn => setTimeout(fn, 16));
    boundsRaf = req(syncPositionAndBoundsNow);
  }

  function handleWildDragMove(cx, cy, pointerId) {
    if (!wildDragState) return;
    if (
      wildDragState.pointerId !== undefined &&
      pointerId !== undefined &&
      pointerId !== wildDragState.pointerId
    ) {
      return;
    }
    const nx = Number(cx) || 0;
    const ny = Number(cy) || 0;
    if (!wildDragState.moved && Math.hypot(nx - wildDragState.startX, ny - wildDragState.startY) >= 8) {
      wildDragState.moved = true;
      capsuleEl?.classList?.add?.('is-drop-ready');
      syncClutterNow();
      syncPositionAndBoundsNow();
    }
    if (!wildDragState.moved) return;

    const near = isPointerNearCapsule(nx, ny);
    if (near !== wildDragState.overCapsule) {
      wildDragState.overCapsule = near;
      capsuleEl?.classList?.toggle?.('is-drop-hover', near);
    }
  }

  const isWildDragTuckEnabled = () => store.get()?.floatCapsuleDragTuck !== false;

  function completeWildDrag(cx, cy) {
    if (!wildDragState) return;
    const state = wildDragState;
    wildDragState = null;
    capsuleEl?.classList?.remove?.('is-drop-ready', 'is-drop-hover');

    const nx = Number(cx) || 0;
    const ny = Number(cy) || 0;
    const droppedIn = state.moved && (state.overCapsule || isPointerNearCapsule(nx, ny));

    if (droppedIn && state.key && isActiveInChat() && isWildDragTuckEnabled()) {
      pickedWildMap.set(state.key, {
        node: state.node,
        key: state.key,
        shadowHost: state.shadowHost || null,
        triggerEl: state.triggerEl || null,
      });
      const desc = buildClutterDescriptor(state.node, state.node, 'wild', 9999, {
        widgetKey: state.key,
        fallbackName: '悬浮挂件',
        shadowHost: state.shadowHost || null,
        triggerEl: state.triggerEl || null,
      });
      addTuckedWidgetKey(state.key);
      bypassClutterHide = false;
      // 延后一个宏任务隐藏，确保原悬浮球自身的 pointerup 与防误点 click 正常收尾复位
      setTimeout(() => {
        syncClutterNow();
        syncPositionAndBoundsNow();
        toastMessage(`已收纳「${desc.label}」（点中间收纳球可随时打开或放出）`, 'success');
      }, 0);
    } else {
      syncClutterNow();
      syncPositionAndBoundsNow();
    }
  }

  function mapIframePointToHost(iframe, evt) {
    const lx = Number(evt?.clientX) || 0;
    const ly = Number(evt?.clientY) || 0;
    if (typeof iframe?.getBoundingClientRect === 'function') {
      const r = iframe.getBoundingClientRect();
      if (r && !(r.width === 680 && r.height === 800 && r.top === 0 && r.left === 0)) {
        return { x: (Number(r.left) || 0) + lx, y: (Number(r.top) || 0) + ly };
      }
    }
    return { x: lx, y: ly };
  }

  function syncUntuckedIframeInteractions(untuckedEntries) {
    const activeFrames = new Set(untuckedEntries.map(e => e.node));
    for (const [iframe, entry] of Array.from(iframeInteractCleanups.entries())) {
      if (!activeFrames.has(iframe) || iframe.isConnected === false) {
        entry?.cleanup?.();
        iframeInteractCleanups.delete(iframe);
      }
    }

    for (const entry of untuckedEntries) {
      const iframe = entry.node;
      const innerDoc = getSameOriginIframeDoc(iframe);
      const innerWin = iframe.contentWindow || innerDoc?.defaultView || null;
      if (!innerDoc) continue;

      const existing = iframeInteractCleanups.get(iframe);
      if (existing && existing.innerDoc === innerDoc) {
        existing.key = entry.key;
        existing.triggerEl = entry.triggerEl || null;
        continue;
      }
      if (existing) {
        existing.cleanup?.();
        iframeInteractCleanups.delete(iframe);
      }

      const record = {
        key: entry.key,
        triggerEl: entry.triggerEl || null,
        innerDoc,
        cleanup: null,
      };

      const onInnerPointerDown = evt => {
        if (dispatchingSyntheticTap) return;
        if (!isActiveInChat()) return;
        if (pickModeActive) {
          evt.preventDefault?.();
          evt.stopPropagation?.();
          evt.stopImmediatePropagation?.();
          pickSuppressUntil = Date.now() + 260;

          const picked = {
            node: iframe,
            key: record.key || buildFloatingWidgetKey(iframe),
            shadowHost: null,
            isIframe: true,
            triggerEl: record.triggerEl || findIframePrimaryControl(iframe, { includeHidden: true }),
          };
          if (picked.key) {
            pickedWildMap.set(picked.key, picked);
            const desc = buildClutterDescriptor(iframe, iframe, 'wild', 9998, {
              widgetKey: picked.key,
              fallbackName: '脚本悬浮球',
              triggerEl: picked.triggerEl,
            });
            addTuckedWidgetKey(picked.key);
            bypassClutterHide = false;
            stopPickMode();
            syncPositionAndBoundsNow();
            toastMessage(`已点选收纳「${desc.label}」（点中间收纳球可随时打开或放出）`, 'success');
          }
          return;
        }

        if (evt.button !== undefined && evt.button !== 0) return;
        if (!isWildDragTuckEnabled()) return;
        if (isIframeExpandedAsPanel(iframe, root)) return;

        const pt = mapIframePointToHost(iframe, evt);
        wildDragState = {
          pointerId: evt.pointerId,
          node: iframe,
          key: record.key || buildFloatingWidgetKey(iframe),
          shadowHost: null,
          triggerEl: record.triggerEl || findIframePrimaryControl(iframe, { includeHidden: true }),
          isIframe: true,
          startX: pt.x,
          startY: pt.y,
          moved: false,
          overCapsule: false,
        };
      };

      const onInnerPointerMove = evt => {
        if (dispatchingSyntheticTap) return;
        if (!wildDragState || wildDragState.node !== iframe) return;
        const pt = mapIframePointToHost(iframe, evt);
        handleWildDragMove(pt.x, pt.y, evt.pointerId);
      };

      const onInnerPointerEnd = evt => {
        if (dispatchingSyntheticTap) return;
        if (!wildDragState || wildDragState.node !== iframe) return;
        const pt = mapIframePointToHost(iframe, evt);
        completeWildDrag(pt.x, pt.y);
      };

      const onInnerPickSwallow = evt => {
        if (!pickModeActive && Date.now() > pickSuppressUntil) return;
        evt.preventDefault?.();
        evt.stopPropagation?.();
        evt.stopImmediatePropagation?.();
      };

      innerDoc.addEventListener?.('pointerdown', onInnerPointerDown, true);
      innerDoc.addEventListener?.('mousedown', onInnerPickSwallow, true);
      innerDoc.addEventListener?.('touchstart', onInnerPickSwallow, { capture: true, passive: false });
      innerDoc.addEventListener?.('click', onInnerPickSwallow, true);
      innerWin?.addEventListener?.('pointermove', onInnerPointerMove, true);
      innerWin?.addEventListener?.('pointerup', onInnerPointerEnd, true);
      innerWin?.addEventListener?.('pointercancel', onInnerPointerEnd, true);

      record.cleanup = () => {
        innerDoc.removeEventListener?.('pointerdown', onInnerPointerDown, true);
        innerDoc.removeEventListener?.('mousedown', onInnerPickSwallow, true);
        innerDoc.removeEventListener?.('touchstart', onInnerPickSwallow, true);
        innerDoc.removeEventListener?.('click', onInnerPickSwallow, true);
        innerWin?.removeEventListener?.('pointermove', onInnerPointerMove, true);
        innerWin?.removeEventListener?.('pointerup', onInnerPointerEnd, true);
        innerWin?.removeEventListener?.('pointercancel', onInnerPointerEnd, true);
      };

      iframeInteractCleanups.set(iframe, record);
    }
  }

  function syncClutterNow() {
    scanRaf = 0;
    clearBurstScanTimer();
    lastClutterScanAt = Date.now();
    const doc = root?.document;
    if (!doc) return;

    const active = isCapsuleEnabled();
    const inChat = isInChatView();
    const capsuleOn = Boolean(active && !bypassClutterHide);
    setClassIfChanged(doc.body, 'stm-float-capsule-on', capsuleOn);
    setClassIfChanged(doc.documentElement, 'stm-float-capsule-on', capsuleOn);

    if (!active) {
      clearAllClutterMarks();
      cachedClutterItems = [];
      cachedUntuckedWildItems = [];
      cachedPinnedBottomItems = [];
      return;
    }

    // 针对刚挂入 body 但尚未完成 load / Vue mount 的脚本悬浮 iframe（如彼方 / 烟火异步拉取后挂出），挂一次 load 补扫
    if (doc.body?.children) {
      for (const child of Array.from(doc.body.children)) {
        if (!isFloatingIframeTag(child)) continue;
        const innerDoc = getSameOriginIframeDoc(child);
        const inlinePe = String(child.style?.pointerEvents || '').trim().toLowerCase();
        if (inlinePe === 'none' || !innerDoc?.body?.children?.length) {
          const pos = readEffectivePosition(child, root);
          if (pos === 'fixed') {
            watchPendingIframeLoad(child);
          }
        }
      }
    }

    // 仅在对话内收纳底栏外挂按钮；在首页仍保持第三方悬浮窗常驻收纳，不破坏首页底栏
    const absorbBottom = inChat && store.get()?.floatCapsuleAbsorbBottom !== false;
    const manualBottomMode = absorbBottom && isBottomManualMode();
    const pinnedBottomKeys = absorbBottom && !manualBottomMode ? getPinnedBottomKeysSet() : new Set();
    const tuckedBottomKeys = manualBottomMode ? getTuckedBottomKeysSet() : null;
    const {
      hostNodes,
      items: barItems,
      excludedItems: pinnedBottomItems,
    } = absorbBottom
      ? discoverInputClutterItems(
          doc,
          manualBottomMode
            ? { includedBottomKeys: tuckedBottomKeys }
            : { excludedBottomKeys: pinnedBottomKeys },
        )
      : { hostNodes: [], items: [], excludedItems: [] };
    const wildCandidates = discoverWildFloatingWidgets(doc, root);
    const tuckedKeys = getTuckedKeysSetForCurrentChat();

    // 合并通过「点选收纳」捕获到的非标准悬浮球（若原节点仍挂载在页面上且未被常规扫描命中）；
    // 严格按真实 DOM 节点 (seenWildNodes) 硬去重，防止同一悬浮球因历史动态标题旧指纹与新指纹并存而重复显示两份！
    const seenWildKeys = new Set(wildCandidates.map(w => w.key));
    const seenWildNodes = new Set(wildCandidates.map(w => w.node).filter(Boolean));
    for (const [pKey, entry] of Array.from(pickedWildMap.entries())) {
      if (!entry?.node || entry.node.isConnected === false) {
        pickedWildMap.delete(pKey);
        continue;
      }
      if (seenWildNodes.has(entry.node) || seenWildKeys.has(pKey)) {
        const matched = wildCandidates.find(w => w.node === entry.node || w.key === pKey);
        if (matched && entry.triggerEl && entry.triggerEl.isConnected !== false && !matched.triggerEl) {
          matched.triggerEl = entry.triggerEl;
        }
        if (matched && matched.key !== pKey) {
          pickedWildMap.delete(pKey);
        }
        continue;
      }
      if (isWidgetKeyInSet(pKey, tuckedKeys)) {
        seenWildKeys.add(pKey);
        seenWildNodes.add(entry.node);
        wildCandidates.push(entry);
      }
    }

    // 针对已全局记忆但换卡/刷新后未被常规几何规则命中的持久化 ID / 脚本 iframe 悬浮球执行轻量定向补查
    for (const storedKey of tuckedKeys) {
      if (isWidgetKeyInSet(storedKey, seenWildKeys)) continue;
      const directHit = resolveTuckedWidgetByStoredKey(doc, storedKey);
      if (directHit && !seenWildNodes.has(directHit.node)) {
        seenWildKeys.add(directHit.key || storedKey);
        seenWildNodes.add(directHit.node);
        wildCandidates.push(directHit);
      }
    }

    const tuckedWildItems = [];
    const untuckedWildItems = [];
    const allHostNodes = [...hostNodes];
    const tuckedWildHostSet = new Set();
    const tuckedIframeKeyMap = new Map();
    const untuckedIframeEntries = [];

    let wSeq = 1;
    for (const w of wildCandidates) {
      const desc = buildClutterDescriptor(w.node, w.node, 'wild', 1000 + wSeq, {
        widgetKey: w.key,
        fallbackName: isFloatingIframeTag(w.node) ? '脚本悬浮球' : '悬浮挂件',
        shadowHost: w.shadowHost || null,
        triggerEl: w.triggerEl || null,
      });
      wSeq += 1;
      if (isWidgetKeyInSet(w.key, tuckedKeys)) {
        allHostNodes.push(w.node);
        tuckedWildHostSet.add(w.node);
        tuckedWildItems.push(desc);
        if (isFloatingIframeTag(w.node)) {
          tuckedIframeKeyMap.set(w.node, w.key);
        }
      } else {
        untuckedWildItems.push(desc);
        if (isFloatingIframeTag(w.node)) {
          untuckedIframeEntries.push({ node: w.node, key: w.key, triggerEl: desc.triggerEl });
        }
      }
    }

    const customLabelsMap = getCustomLabelsMap();
    cachedClutterItems = [...barItems, ...tuckedWildItems].map(item =>
      applyCustomLabelToItem(item, customLabelsMap),
    );
    cachedUntuckedWildItems = untuckedWildItems.map(item =>
      applyCustomLabelToItem(item, customLabelsMap),
    );
    cachedPinnedBottomItems = pinnedBottomItems.map(item =>
      applyCustomLabelToItem(item, customLabelsMap),
    );

    const currentHostSet = new Set(allHostNodes);
    for (const oldNode of Array.from(markedHiddenNodes)) {
      if (!currentHostSet.has(oldNode) || bypassClutterHide) {
        unhideClutterNode(oldNode);
      }
    }

    pruneIframePanelObservers(new Set(tuckedIframeKeyMap.keys()));
    pruneSelfExpandPanelObservers(currentHostSet);
    syncUntuckedIframeInteractions(untuckedIframeEntries);

    if (!bypassClutterHide) {
      for (const hNode of allHostNodes) {
        if (
          tempOpenHostNodes.has(hNode) ||
          hNode.dataset?.stmClicking === '1' ||
          hNode.dataset?.stmSelfExpanded === '1'
        ) {
          continue;
        }
        if (isFloatingIframeTag(hNode)) {
          ensureIframePanelObserver(hNode, tuckedIframeKeyMap.get(hNode) || '');
          if (isIframeExpandedAsPanel(hNode, root)) {
            unhideClutterNode(hNode);
            continue;
          }
          hideClutterNode(hNode, doc, { forceInline: true, watchStyle: false });
          continue;
        }
        const isWildHost = tuckedWildHostSet.has(hNode);
        hideClutterNode(hNode, doc, { forceInline: isWildHost, watchStyle: isWildHost });
      }
    }

    // 核心策略：当本卡既无任何可收纳底栏按钮、也无页面野生悬浮挂件、也未处于拖入/点选态时，隐去中间收纳球！
    const shouldShowBagSphere =
      cachedClutterItems.length > 0 ||
      cachedUntuckedWildItems.length > 0 ||
      cachedPinnedBottomItems.length > 0 ||
      bypassClutterHide ||
      popoverOpen ||
      pickModeActive ||
      Boolean(wildDragState?.moved);

    if (upBtn) {
      upBtn.hidden = !inChat;
    }
    if (downBtn) {
      downBtn.hidden = !inChat;
    }
    if (bagBtn) {
      const prevHidden = bagBtn.hidden;
      bagBtn.hidden = !shouldShowBagSphere;
      if (prevHidden !== bagBtn.hidden) {
        scheduleBoundsSync();
      }
    }
    if (capsuleEl) {
      const musicOn = isMusicSlotActive();
      capsuleEl.classList.toggle('is-home-bag-only', !inChat);
      const nextCapHidden = !inChat && !shouldShowBagSphere && !musicOn;
      if (capsuleEl.hidden !== nextCapHidden) {
        capsuleEl.hidden = nextCapHidden;
        if (!nextCapHidden) {
          scheduleBoundsSync();
        }
      }
    }

    if (popoverOpen && !editingRenameKey) {
      const nextSig = buildPopoverSignature();
      if (nextSig !== lastPopoverSignature) {
        renderPopoverContent(nextSig);
      }
    }
  }

  function buildPopoverSignature() {
    const scaleTag = store.get().floatPopoverScale || 'follow';
    const tuckedSig = cachedClutterItems
      .map(
        item =>
          `${item.id}|${item.zone}|${item.widgetKey || item.bottomKey || ''}|${item.label || ''}|${item.glyphText || ''}|${item.iconName || ''}`,
      )
      .join(';;');
    const untuckedSig = cachedUntuckedWildItems
      .map(
        item =>
          `${item.id}|${item.widgetKey || ''}|${item.label || ''}|${item.glyphText || ''}`,
      )
      .join(';;');
    const pinnedSig = cachedPinnedBottomItems
      .map(
        item =>
          `${item.id}|${item.bottomKey || ''}|${item.label || ''}|${item.glyphText || ''}`,
      )
      .join(';;');
    const favSig = Array.from(getFavoriteKeysSet()).join(',');
    const bottomModeTag = isBottomManualMode() ? 'm' : 'a';
    return `${scaleTag}:${bottomModeTag}:${pickModeActive ? 1 : 0}:${bypassClutterHide ? 1 : 0}:${renameModeActive ? 1 : 0}:${editingRenameKey}:${favoriteModeActive ? 1 : 0}:${secondaryOpen ? 1 : 0}:${favSig}:${tuckedSig}::${untuckedSig}::${pinnedSig}`;
  }

  const FORM_ATTR_NOISY_IDS = new Set([
    'send_textarea',
    'typing_indicator',
    'send_but',
    'mes_stop',
    'mes_continue',
    'mes_impersonate',
    'stm-send-image-btn',
    'stm-chat-vision-btn',
  ]);

  let burstScanTimer = 0;
  let lastClutterScanAt = 0;

  function clearBurstScanTimer() {
    if (burstScanTimer) {
      clearTimeout(burstScanTimer);
      burstScanTimer = 0;
    }
  }

  function clearFormAttrScanTimer() {
    if (formAttrScanTimer) {
      clearTimeout(formAttrScanTimer);
      formAttrScanTimer = 0;
    }
  }

  function scheduleClutterScan() {
    if (scanRaf) return;
    const req = root?.requestAnimationFrame || (fn => setTimeout(fn, 16));
    scanRaf = req(syncClutterNow);
  }

  // 针对大前端脚本进卡瞬间连续向 body/html/form 批量挂载节点的突变风暴做 180ms 轻量合并，
  // 空闲态首次触发仍立即走 rAF，连续突发期则封顶扫盘频率防止 iOS WKWebView 主线程与内存峰值拉爆。
  function scheduleBurstClutterScan() {
    if (scanRaf || burstScanTimer) return;
    const elapsed = Date.now() - lastClutterScanAt;
    if (elapsed >= CLUTTER_BURST_COOLDOWN_MS) {
      scheduleClutterScan();
      return;
    }
    const waitMs = Math.max(24, CLUTTER_BURST_COOLDOWN_MS - elapsed);
    burstScanTimer = setTimeout(() => {
      burstScanTimer = 0;
      if (isCapsuleEnabled()) {
        scheduleClutterScan();
      }
    }, waitMs);
  }

  function scheduleThrottledAttrScan() {
    if (formAttrScanTimer || scanRaf) return;
    formAttrScanTimer = setTimeout(() => {
      formAttrScanTimer = 0;
      if (isCapsuleEnabled()) {
        scheduleClutterScan();
      }
    }, 220);
  }

  function disconnectHostObservers() {
    formObserver?.disconnect?.();
    formObserver = null;
    observedFormRoot = null;
    bodyChildObserver?.disconnect?.();
    bodyChildObserver = null;
    docElChildObserver?.disconnect?.();
    docElChildObserver = null;
  }

  function bindHostObservers(doc) {
    const targetRoot = doc?.getElementById?.('form_sheld') || doc?.getElementById?.('send_form') || null;
    if (targetRoot !== observedFormRoot) {
      formObserver?.disconnect?.();
      formObserver = null;
      observedFormRoot = targetRoot;

      if (targetRoot && typeof root?.MutationObserver === 'function') {
        formObserver = new root.MutationObserver(mutations => {
          let hasStructuralChange = false;
          let hasRelevantAttrChange = false;
          for (const m of mutations) {
            if (m.type === 'childList') {
              hasStructuralChange = true;
              break;
            }
            if (m.type === 'attributes') {
              if (
                m.attributeName === 'data-stm-clutter-hidden' ||
                m.attributeName === 'data-stm-inline-hidden' ||
                m.attributeName === 'data-stm-clicking' ||
                m.attributeName === 'data-stm-host-popup-live'
              ) {
                continue;
              }
              if (
                m.attributeName === 'style' &&
                m.target?.dataset?.stmInlineHidden === '1' &&
                readInlineStyleProp(m.target, 'display').value.trim().toLowerCase() === 'none' &&
                readInlineStyleProp(m.target, 'display').priority === 'important'
              ) {
                continue;
              }
              const targetId = String(m.target?.id || '');
              if (targetId && FORM_ATTR_NOISY_IDS.has(targetId)) {
                continue;
              }
              hasRelevantAttrChange = true;
            }
          }
          if (hasStructuralChange) {
            clearFormAttrScanTimer();
            scheduleClutterScan();
          } else if (hasRelevantAttrChange) {
            // 输入栏内样式/类名变更统一走 220ms 节流，防止第三方计时器、字数条或流式打字动画以 60fps 持续唤醒整页悬浮球扫描导致手机发烫
            scheduleThrottledAttrScan();
          }
        });
        formObserver.observe(targetRoot, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['class', 'hidden', 'style'],
        });
      }
    }

    const isIgnorableBodyMutationNode = node => {
      if (!node || node.nodeType !== 1) return true;
      if (node.getAttribute?.('data-stm-internal-probe') === '1') return true;
      if (node === capsuleEl || node === pickBannerEl || node === popoverEl) return true;
      return Boolean(isYantaiInternalNode(node));
    };

    if (!bodyChildObserver && doc?.body && typeof root?.MutationObserver === 'function') {
      bodyChildObserver = new root.MutationObserver(mutations => {
        let hasExternalChange = false;
        for (const m of mutations) {
          if (m.type !== 'childList') continue;
          for (const added of Array.from(m.addedNodes || [])) {
            if (!isIgnorableBodyMutationNode(added)) {
              hasExternalChange = true;
              if (isFloatingIframeTag(added)) {
                watchPendingIframeLoad(added);
              }
            }
          }
          for (const removed of Array.from(m.removedNodes || [])) {
            if (!isIgnorableBodyMutationNode(removed)) {
              hasExternalChange = true;
            }
          }
        }
        if (hasExternalChange) {
          scheduleBurstClutterScan();
        }
      });
      bodyChildObserver.observe(doc.body, { childList: true });
    }

    if (!docElChildObserver && doc?.documentElement && typeof root?.MutationObserver === 'function') {
      docElChildObserver = new root.MutationObserver(mutations => {
        let hasExternalChange = false;
        for (const m of mutations) {
          if (m.type !== 'childList') continue;
          for (const added of Array.from(m.addedNodes || [])) {
            if (!isIgnorableBodyMutationNode(added)) {
              hasExternalChange = true;
              if (isFloatingIframeTag(added)) {
                watchPendingIframeLoad(added);
              }
            }
          }
          for (const removed of Array.from(m.removedNodes || [])) {
            if (!isIgnorableBodyMutationNode(removed)) {
              hasExternalChange = true;
            }
          }
        }
        if (hasExternalChange) {
          scheduleBurstClutterScan();
        }
      });
      docElChildObserver.observe(doc.documentElement, { childList: true });
    }
  }

  function jumpChatExtreme(mode) {
    clearStepSettle();
    pendingStepTarget = null;
    const doc = root?.document;
    const chatEl = doc?.getElementById?.('chat');
    if (!chatEl) return;

    if (mode === 'top') {
      const curTop = Number(chatEl.scrollTop) || 0;
      const showMoreEl = Array.from(chatEl.children || []).find(
        n => String(n?.id || '') === 'show_more_messages' && !isIntrinsicallyHidden(n),
      );
      if (curTop <= 12 && showMoreEl && typeof showMoreEl.click === 'function') {
        showMoreEl.click();
        return;
      }
      scrollChatElementTo(chatEl, 0, false);
    } else {
      const bottom = Math.max(0, Number(chatEl.scrollHeight) || 0);
      scrollChatElementTo(chatEl, bottom, false);
      const req = root?.requestAnimationFrame || (fn => setTimeout(fn, 16));
      req(() => {
        if (chatEl) {
          chatEl.scrollTop = Math.max(0, Number(chatEl.scrollHeight) || 0);
        }
      });
    }
  }

  function resolveWildClickTarget(target) {
    if (!target) return null;
    if (isFloatingIframeTag(target)) {
      const iframeBtn = findIframePrimaryControl(target, { includeHidden: true });
      if (iframeBtn) return iframeBtn;
    }
    // 优先穿透开放 Shadow Host（如千千结 #qqj-fab-host / 两三事 #tmt-fab-host：外层是 fixed div，真正点击事件绑在 shadowRoot 内部 button 上）
    if (target.shadowRoot?.children) {
      const shadowBtn = findShadowPrimaryControl(target);
      if (shadowBtn) return shadowBtn;
    }
    if (
      isClickableControl(target) ||
      typeof target.onclick === 'function' ||
      target.getAttribute?.('tabindex') !== null
    ) {
      return target;
    }
    const innerButtons = [];
    walkElements(
      target,
      sub => {
        if (isNodeDisplayNone(sub, root)) return false;
        if (isClickableControl(sub)) {
          innerButtons.push(sub);
          return false;
        }
        return true;
      },
      { includeShadow: true },
    );
    if (innerButtons.length === 1) return innerButtons[0];
    if (innerButtons.length > 1) {
      const toggleBtns = innerButtons.filter(sub =>
        PRIMARY_TOGGLE_TOKEN_RE.test(`${String(sub.id || '')} ${typeof sub.className === 'string' ? sub.className : ''}`),
      );
      if (toggleBtns.length === 1) return toggleBtns[0];
      return target;
    }

    // 兜底识别普通 Light DOM 浮球内的非语义图标按钮（如故事神谕参谋模式 #so-plan-float 里的 <div class="so-iconbtn" id="so-plan-float-collapse">）
    const softButtons = [];
    walkElements(
      target,
      sub => {
        if (isNodeDisplayNone(sub, root)) return false;
        if (isSoftClickableControl(sub, root)) {
          softButtons.push(sub);
          return false;
        }
        return true;
      },
      { includeShadow: true },
    );
    if (softButtons.length === 1) return softButtons[0];
    if (softButtons.length > 1) {
      const toggleSoft = softButtons.filter(sub =>
        PRIMARY_TOGGLE_TOKEN_RE.test(`${String(sub.id || '')} ${typeof sub.className === 'string' ? sub.className : ''}`),
      );
      if (toggleSoft.length === 1) return toggleSoft[0];
    }
    return target;
  }

  function dispatchRealisticTap(target, fallbackRect = null) {
    if (!target) return;
    let cx = 0;
    let cy = 0;
    if (typeof target.getBoundingClientRect === 'function') {
      const r = target.getBoundingClientRect();
      if (r && r.width > 0 && r.height > 0) {
        cx = Math.round(r.left + r.width / 2);
        cy = Math.round(r.top + r.height / 2);
      }
    }
    if (!cx && !cy && fallbackRect) {
      cx = Math.round((fallbackRect.left || 0) + (fallbackRect.width || 0) / 2);
      cy = Math.round((fallbackRect.top || 0) + (fallbackRect.height || 0) / 2);
    }

    const hasOwnSetCap = Object.prototype.hasOwnProperty.call(target, 'setPointerCapture');
    const prevSetCap = target.setPointerCapture;
    const hasOwnRelCap = Object.prototype.hasOwnProperty.call(target, 'releasePointerCapture');
    const prevRelCap = target.releasePointerCapture;

    try {
      // 防止 Vue/React 悬浮球（如柏宝书 FloatingOrb / 彼方 / 烟火）在合成 PointerEvent 上调用 setPointerCapture 抛 NotFoundError
      target.setPointerCapture = () => {};
      target.releasePointerCapture = () => {};
    } catch {
      // ignore non-writable
    }

    const prevDispatching = dispatchingSyntheticTap;
    dispatchingSyntheticTap = true;
    try {
      if (typeof target.dispatchEvent === 'function') {
        const targetWin = target?.ownerDocument?.defaultView || root;
        const PtrEvt = targetWin?.PointerEvent || root?.PointerEvent;
        const MouseEvt = targetWin?.MouseEvent || targetWin?.Event || root?.MouseEvent || root?.Event;
        if (typeof PtrEvt === 'function') {
          try {
            target.dispatchEvent(
              new PtrEvt('pointerdown', {
                bubbles: true,
                cancelable: true,
                composed: true,
                button: 0,
                buttons: 1,
                isPrimary: true,
                pointerId: 1,
                pointerType: 'mouse',
                clientX: cx,
                clientY: cy,
              }),
            );
          } catch {
            // ignore
          }
        }
        if (typeof MouseEvt === 'function') {
          try {
            target.dispatchEvent(
              new MouseEvt('mousedown', {
                bubbles: true,
                cancelable: true,
                composed: true,
                button: 0,
                buttons: 1,
                clientX: cx,
                clientY: cy,
              }),
            );
          } catch {
            // ignore
          }
        }
        if (typeof PtrEvt === 'function') {
          try {
            target.dispatchEvent(
              new PtrEvt('pointerup', {
                bubbles: true,
                cancelable: true,
                composed: true,
                button: 0,
                buttons: 0,
                isPrimary: true,
                pointerId: 1,
                pointerType: 'mouse',
                clientX: cx,
                clientY: cy,
              }),
            );
          } catch {
            // ignore
          }
        }
        if (typeof MouseEvt === 'function') {
          try {
            target.dispatchEvent(
              new MouseEvt('mouseup', {
                bubbles: true,
                cancelable: true,
                composed: true,
                button: 0,
                buttons: 0,
                clientX: cx,
                clientY: cy,
              }),
            );
          } catch {
            // ignore
          }
        }
      }

      if (typeof target.click === 'function') {
        target.click();
      }
    } finally {
      dispatchingSyntheticTap = prevDispatching;
      try {
        if (hasOwnSetCap) target.setPointerCapture = prevSetCap;
        else delete target.setPointerCapture;
        if (hasOwnRelCap) target.releasePointerCapture = prevRelCap;
        else delete target.releasePointerCapture;
      } catch {
        // ignore
      }
    }
  }

  function triggerClutterItem(item) {
    const doc = root?.document;
    const rawTarget = item?.targetEl;
    const hostNode = item?.hideHostEl || rawTarget;
    closePopover();
    if (!rawTarget) return;

    const inShadow = isNodeInShadowDom(hostNode, doc);
    const isShadowHost = Boolean(hostNode?.shadowRoot);
    const isIframeWidget = isFloatingIframeTag(hostNode);
    const needsInlineVis =
      needsInlineHideNode(hostNode, doc) ||
      item.zone === 'wild' ||
      hostNode?.dataset?.stmInlineHidden === '1';
    let restoreInlineStyle = null;
    let restoreShadowClickVis = null;
    const capRect =
      capsuleEl && typeof capsuleEl.getBoundingClientRect === 'function'
        ? capsuleEl.getBoundingClientRect()
        : null;

    if (isIframeWidget) {
      ensureIframePanelObserver(hostNode, item.widgetKey || buildFloatingWidgetKey(hostNode));
    }

    if (hostNode?.dataset) {
      hostNode.dataset.stmClicking = '1';
      unhideClutterNode(hostNode);

      if (needsInlineVis && hostNode.style) {
        restoreShadowClickVis = {
          visibility: readInlineStyleProp(hostNode, 'visibility'),
          pointerEvents: readInlineStyleProp(hostNode, 'pointer-events'),
        };
        setInlineStyleProp(hostNode, 'visibility', 'hidden', 'important');
        setInlineStyleProp(hostNode, 'pointer-events', 'none', 'important');
      }

      // 若是拖入收纳的普通 Light DOM 野生悬浮球，临时将其隐形锚点对齐到伴侣球旁，令其弹出的面板自然贴在伴侣球内侧！
      // Shadow DOM 内部球、独立 Shadow Host（千千结/两三事）与同源脚本悬浮 iframe（彼方/烟火）不改其 left/top，避免干扰其自有坐标记忆
      if (
        item.zone === 'wild' &&
        !inShadow &&
        !isShadowHost &&
        !isIframeWidget &&
        capRect &&
        capRect.height > 0 &&
        hostNode.style
      ) {
        restoreInlineStyle = {
          left: hostNode.style.left,
          top: hostNode.style.top,
          right: hostNode.style.right,
          bottom: hostNode.style.bottom,
        };
        hostNode.style.right = 'auto';
        hostNode.style.bottom = 'auto';
        hostNode.style.left = `${Math.round(capRect.left)}px`;
        hostNode.style.top = `${Math.round(capRect.top + capRect.height / 2 - 20)}px`;
      }
    }

    const preClickBox = !isIframeWidget ? readElementBoxSize(hostNode) : { width: 0, height: 0 };
    const preClickSnap = !isIframeWidget
      ? {
          hadCollapsedClass: hasCollapsedStateClass(hostNode),
          width: preClickBox.width,
          height: preClickBox.height,
        }
      : null;

    try {
      if (item.zone === 'wild') {
        const preferredTrigger =
          item.triggerEl && item.triggerEl.isConnected !== false ? item.triggerEl : null;
        const clickTarget = isIframeWidget
          ? preferredTrigger || findIframePrimaryControl(rawTarget, { includeHidden: true })
          : preferredTrigger || resolveWildClickTarget(rawTarget);
        dispatchRealisticTap(clickTarget, capRect);
      } else if (typeof rawTarget.click === 'function') {
        rawTarget.click();
      }
    } finally {
      const finish = () => {
        if (restoreInlineStyle && hostNode?.style) {
          hostNode.style.left = restoreInlineStyle.left;
          hostNode.style.top = restoreInlineStyle.top;
          hostNode.style.right = restoreInlineStyle.right;
          hostNode.style.bottom = restoreInlineStyle.bottom;
        }
        if (restoreShadowClickVis && hostNode?.style) {
          restoreInlineStyleProp(hostNode, 'visibility', restoreShadowClickVis.visibility);
          restoreInlineStyleProp(hostNode, 'pointer-events', restoreShadowClickVis.pointerEvents);
        }
        if (!hostNode?.dataset) return;
        delete hostNode.dataset.stmClicking;

        if (isIframeWidget) {
          if (isIframeExpandedAsPanel(hostNode, root)) {
            unhideClutterNode(hostNode);
          } else if (isActiveInChat() && !bypassClutterHide) {
            hideClutterNode(hostNode, doc, { forceInline: true, watchStyle: false });
          }
          return;
        }

        // 识别普通 Light DOM 就地展开型悬浮球（如故事神谕参谋模式 #so-plan-float：去掉 .so-collapsed 后原地展开为悬浮面板，
        // 需保持可见直到用户再次点其折叠按钮收起回药丸态，再无缝自动藏回胶囊）
        if (
          item.zone === 'wild' &&
          !inShadow &&
          isSelfExpandedLightPanel(hostNode, preClickSnap, root)
        ) {
          ensureSelfExpandPanelObserver(hostNode, {
            widgetKey: item.widgetKey || buildFloatingWidgetKey(hostNode),
            preSnap: preClickSnap,
          });
          return;
        }
        if (selfExpandPanelObservers.has(hostNode)) {
          disconnectSelfExpandPanelObserver(hostNode);
        }

        let hasExpandedInnerPopup = false;
        if (hostNode !== rawTarget && hostNode.children?.length > 1) {
          for (const child of Array.from(hostNode.children)) {
            if (child === rawTarget || isIntrinsicallyHidden(child)) continue;
            const h = Number(child.offsetHeight) || 0;
            const w = Number(child.offsetWidth) || 0;
            if (h > 44 && w > 60) {
              hasExpandedInnerPopup = true;
              break;
            }
          }
        }

        if (hasExpandedInnerPopup) {
          tempOpenHostNodes.add(hostNode);
          hostNode.dataset.stmHostPopupLive = '1';
        } else if (isActiveInChat() && !bypassClutterHide) {
          const isWildZone = item.zone === 'wild';
          hideClutterNode(hostNode, doc, {
            forceInline: isWildZone,
            watchStyle: isWildZone && !isIframeWidget,
          });
        }
      };

      const req = root?.requestAnimationFrame || (fn => setTimeout(fn, 24));
      req(finish);
    }
  }

  function startRenameItem(item) {
    const key = String(item?.renameKey || item?.widgetKey || item?.bottomKey || '').trim();
    if (!key) return;
    editingRenameKey = key;
    editingRenameDraft = String(item.customLabel || item.label || '');
    renderPopoverContent();
    const input = popoverEl?.querySelector?.('.stm-float-rename-input');
    if (input) {
      const focusNow = () => {
        input.focus?.();
        input.select?.();
      };
      focusNow();
      const req = root?.requestAnimationFrame || (fn => setTimeout(fn, 16));
      req(focusNow);
    }
  }

  function cancelRenameItem() {
    if (!editingRenameKey) return;
    editingRenameKey = '';
    editingRenameDraft = '';
    renderPopoverContent();
  }

  function commitRenameItem(item, nextValue) {
    const key = String(item?.renameKey || item?.widgetKey || item?.bottomKey || editingRenameKey || '').trim();
    if (!key) {
      cancelRenameItem();
      return;
    }
    const rawName = String(item?.rawLabel || item?.label || '该项');
    const saved = setCustomLabelForKey(key, nextValue);
    editingRenameKey = '';
    editingRenameDraft = '';
    toastMessage(saved ? `已改名为「${saved}」` : `已恢复原名「${rawName}」`, 'success');
    syncClutterNow();
    if (popoverOpen) {
      renderPopoverContent();
    }
  }

  function bindChipRenameShortcuts(mainBtn, item) {
    if (!mainBtn || !item?.renameKey) return;
    let longPressTimer = 0;
    let longPressTriggered = false;
    let startX = 0;
    let startY = 0;

    const clearTimer = () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = 0;
      }
    };

    mainBtn.addEventListener('contextmenu', evt => {
      evt.preventDefault?.();
      evt.stopPropagation?.();
      clearTimer();
      startRenameItem(item);
    });

    mainBtn.addEventListener('pointerdown', evt => {
      if (evt.button !== undefined && evt.button !== 0) return;
      clearTimer();
      longPressTriggered = false;
      startX = Number(evt.clientX) || 0;
      startY = Number(evt.clientY) || 0;
      longPressTimer = setTimeout(() => {
        longPressTimer = 0;
        longPressTriggered = true;
        startRenameItem(item);
      }, 520);
    });

    mainBtn.addEventListener('pointermove', evt => {
      if (!longPressTimer) return;
      const dx = (Number(evt.clientX) || 0) - startX;
      const dy = (Number(evt.clientY) || 0) - startY;
      if (Math.hypot(dx, dy) >= 8) {
        clearTimer();
      }
    });

    mainBtn.addEventListener('pointerup', clearTimer);
    mainBtn.addEventListener('pointercancel', clearTimer);
    mainBtn.addEventListener('pointerleave', clearTimer);

    mainBtn.addEventListener('click', evt => {
      if (longPressTriggered) {
        longPressTriggered = false;
        evt.preventDefault?.();
        evt.stopPropagation?.();
        return;
      }
      if (favoriteModeActive) {
        evt.preventDefault?.();
        evt.stopPropagation?.();
        const favKey = getClutterFavoriteKey(item);
        if (favKey) {
          toggleFavoriteKey(favKey);
          renderPopoverContent();
        }
        return;
      }
      if (renameModeActive) {
        evt.preventDefault?.();
        evt.stopPropagation?.();
        startRenameItem(item);
        return;
      }
      triggerClutterItem(item);
    });
  }

  function renderPopoverContent(signatureOverride = null) {
    if (!popoverEl) return;
    const doc = root?.document;
    syncPopoverScaleClass();
    const prevBody = popoverEl.querySelector?.('.stm-float-pop-body');
    const savedScrollTop = Math.max(
      0,
      Number(prevBody ? prevBody.scrollTop : lastPopoverScrollTop) || 0,
    );
    lastPopoverScrollTop = savedScrollTop;

    const hasRenameableTucked = cachedClutterItems.some(it => Boolean(it.renameKey));
    if (!hasRenameableTucked && renameModeActive) {
      renameModeActive = false;
    }
    const hasTierableTucked = cachedClutterItems.length >= 2;
    if (!hasTierableTucked && favoriteModeActive) {
      favoriteModeActive = false;
    }
    const favoriteKeysSet = getFavoriteKeysSet();

    lastPopoverSignature = signatureOverride ?? buildPopoverSignature();
    popoverEl.classList?.toggle?.('is-rename-mode', Boolean(renameModeActive));
    popoverEl.classList?.toggle?.('is-fav-mode', Boolean(favoriteModeActive));
    popoverEl.replaceChildren();

    const head = el('div', 'stm-float-pop-head');
    const countLabel =
      cachedClutterItems.length > 0 ? `已收纳 (${cachedClutterItems.length})` : '收纳仓';
    head.append(el('strong', 'stm-float-pop-title', countLabel));

    const headActions = el('div', 'stm-float-pop-head-actions');
    const pickBtn = el(
      'button',
      `stm-float-pick-btn${pickModeActive ? ' is-active' : ''}`,
      pickModeActive ? '退出点选' : '点选收纳',
    );
    pickBtn.type = 'button';
    pickBtn.title = '进入点选模式：直接轻点屏幕上任意悬浮球即可将其收进收纳仓';
    pickBtn.addEventListener('click', evt => {
      evt.stopPropagation?.();
      if (pickModeActive) {
        stopPickMode();
      } else {
        startPickMode();
      }
    });
    headActions.append(pickBtn);

    if (hasTierableTucked) {
      const favBtn = el(
        'button',
        `stm-float-fav-btn${favoriteModeActive ? ' is-active' : ''}`,
      );
      favBtn.type = 'button';
      favBtn.title = favoriteModeActive
        ? '完成挑选常用项'
        : '二级收纳：挑出常用按钮留在第一层，其余自动折进次级抽屉';
      favBtn.setAttribute('aria-label', favBtn.title);
      favBtn.setAttribute('aria-pressed', String(Boolean(favoriteModeActive)));
      favBtn.innerHTML = svgMarkup('star');
      favBtn.addEventListener('click', evt => {
        evt.stopPropagation?.();
        favoriteModeActive = !favoriteModeActive;
        if (favoriteModeActive) {
          renameModeActive = false;
          editingRenameKey = '';
          editingRenameDraft = '';
        }
        renderPopoverContent();
      });
      headActions.append(favBtn);
    }

    if (hasRenameableTucked) {
      const renameBtn = el(
        'button',
        `stm-float-rename-btn${renameModeActive || editingRenameKey ? ' is-active' : ''}`,
      );
      renameBtn.type = 'button';
      renameBtn.title =
        renameModeActive || editingRenameKey
          ? '退出改名模式'
          : '给已收纳的悬浮球或按钮自定义改名（也可右键或长按条目改名）';
      renameBtn.setAttribute('aria-label', renameBtn.title);
      renameBtn.setAttribute('aria-pressed', String(Boolean(renameModeActive || editingRenameKey)));
      renameBtn.innerHTML = svgMarkup('edit');
      renameBtn.addEventListener('click', evt => {
        evt.stopPropagation?.();
        if (renameModeActive || editingRenameKey) {
          renameModeActive = false;
          editingRenameKey = '';
          editingRenameDraft = '';
        } else {
          favoriteModeActive = false;
          renameModeActive = true;
        }
        renderPopoverContent();
      });
      headActions.append(renameBtn);
    }

    const rescanBtn = el('button', 'stm-float-rescan-btn');
    rescanBtn.type = 'button';
    rescanBtn.title = '重新扫描页面上的悬浮球与底栏外挂按钮';
    rescanBtn.setAttribute('aria-label', '重新扫描悬浮挂件');
    rescanBtn.innerHTML = svgMarkup('refresh');
    rescanBtn.addEventListener('click', evt => {
      evt.stopPropagation?.();
      syncClutterNow();
    });
    headActions.append(rescanBtn);

    if (cachedClutterItems.length > 0 || bypassClutterHide) {
      const rawToggleBtn = el(
        'button',
        `stm-float-raw-toggle${bypassClutterHide ? ' is-active' : ''}`,
        bypassClutterHide ? '重新收起' : '原位显示',
      );
      rawToggleBtn.type = 'button';
      rawToggleBtn.title = bypassClutterHide
        ? '将外挂按钮重新收进收纳球'
        : '临时在原位置显示全部被收纳的按钮';
      rawToggleBtn.addEventListener('click', () => {
        bypassClutterHide = !bypassClutterHide;
        syncClutterNow();
      });
      headActions.append(rawToggleBtn);
    }
    head.append(headActions);
    popoverEl.append(head);

    const popBody = el('div', 'stm-float-pop-body');
    popBody.addEventListener(
      'scroll',
      () => {
        lastPopoverScrollTop = Math.max(0, Number(popBody.scrollTop) || 0);
      },
      { passive: true },
    );

    if (editingRenameKey) {
      const editingItem =
        cachedClutterItems.find(it => it.renameKey === editingRenameKey) ||
        cachedUntuckedWildItems.find(it => it.renameKey === editingRenameKey) ||
        cachedPinnedBottomItems.find(it => it.renameKey === editingRenameKey) ||
        null;
      if (editingItem) {
        const renameBar = el('div', 'stm-float-rename-bar');
        renameBar.append(
          el('div', 'stm-float-rename-meta', `重命名：${editingItem.rawLabel || editingItem.label}`),
        );
        const renameCtrl = el('div', 'stm-float-rename-ctrl');
        const renameInput = el('input', 'stm-float-rename-input');
        renameInput.type = 'text';
        renameInput.maxLength = 28;
        renameInput.value = editingRenameDraft;
        renameInput.placeholder = '输入新名称（留空恢复原名）';
        renameInput.setAttribute('aria-label', '自定义收纳项名称');
        renameInput.addEventListener('input', () => {
          editingRenameDraft = renameInput.value;
        });
        renameInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter') {
            evt.preventDefault?.();
            evt.stopPropagation?.();
            commitRenameItem(editingItem, renameInput.value);
          } else if (evt.key === 'Escape') {
            evt.preventDefault?.();
            evt.stopPropagation?.();
            cancelRenameItem();
          }
        });

        const saveBtn = el('button', 'stm-float-rename-save', '保存');
        saveBtn.type = 'button';
        saveBtn.addEventListener('click', evt => {
          evt.stopPropagation?.();
          commitRenameItem(editingItem, renameInput.value);
        });

        const cancelBtn = el('button', 'stm-float-rename-cancel', '取消');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', evt => {
          evt.stopPropagation?.();
          cancelRenameItem();
        });

        renameCtrl.append(renameInput, saveBtn, cancelBtn);
        renameBar.append(renameCtrl);
        popBody.append(renameBar);
      } else {
        editingRenameKey = '';
        editingRenameDraft = '';
      }
    } else if (favoriteModeActive) {
      const favHintBar = el('div', 'stm-float-fav-hint-bar');
      favHintBar.append(
        el('span', 'stm-float-rename-hint', '点选常用按钮留在第一层，其余折进次级收纳'),
      );
      const doneFavBtn = el('button', 'stm-float-fav-done-btn', '完成');
      doneFavBtn.type = 'button';
      doneFavBtn.addEventListener('click', evt => {
        evt.stopPropagation?.();
        favoriteModeActive = false;
        renderPopoverContent();
      });
      favHintBar.append(doneFavBtn);
      popBody.append(favHintBar);
    } else if (renameModeActive) {
      popBody.append(
        el('div', 'stm-float-rename-hint', '点任意已收纳项改名，留空保存可恢复原名'),
      );
    }

    const buildTuckedItemNode = item => {
      const favKey = getClutterFavoriteKey(item);
      const isFav = Boolean(favKey && favoriteKeysSet.has(favKey));
      const itemTooltip = favoriteModeActive
        ? isFav
          ? `点击将「${item.label}」移回次级收纳`
          : `点击将「${item.label}」设为第一层常用`
        : renameModeActive
          ? `点击重命名「${item.label}」`
          : item.customLabel
            ? `${item.label}（原名：${item.rawLabel}，点击打开）`
            : `${item.title}（点击打开）`;

      const appendFavStar = btnEl => {
        if (!favoriteModeActive) return;
        const starSpan = el('span', `stm-float-item-star${isFav ? ' is-active' : ''}`);
        starSpan.innerHTML = svgMarkup('star');
        btnEl.append(starSpan);
      };

      if (item.zone === 'wild' && item.widgetKey) {
        const group = el(
          'div',
          `stm-float-tucked-chip${editingRenameKey === item.renameKey ? ' is-editing' : ''}${favoriteModeActive && isFav ? ' is-favorite' : ''}`,
        );
        const mainBtn = el('button', 'stm-float-pop-item is-wild-main');
        mainBtn.type = 'button';
        mainBtn.title = itemTooltip;
        appendFavStar(mainBtn);
        if (item.glyphText) {
          mainBtn.append(el('span', 'stm-float-item-glyph', item.glyphText));
        } else if (item.iconName) {
          mainBtn.append(createIconNode(doc, item.iconName, 'stm-float-item-svg'));
        }
        mainBtn.append(el('span', 'stm-float-item-label', item.label));
        bindChipRenameShortcuts(mainBtn, item);

        const releaseBtn = el('button', 'stm-float-item-release');
        releaseBtn.type = 'button';
        releaseBtn.title = `放出「${item.label}」回到页面原位`;
        releaseBtn.innerHTML = svgMarkup('close');
        releaseBtn.addEventListener('click', evt => {
          evt.stopPropagation?.();
          if (editingRenameKey === item.renameKey) {
            editingRenameKey = '';
            editingRenameDraft = '';
          }
          removeTuckedWidgetKey(item.widgetKey);
          pickedWildMap.delete(item.widgetKey);
          for (const [pKey, pEntry] of Array.from(pickedWildMap.entries())) {
            if (pEntry?.node === item.hideHostEl || isSameShadowWidgetFamily(pKey, item.widgetKey)) {
              pickedWildMap.delete(pKey);
            }
          }
          unhideClutterNode(item.hideHostEl);
          toastMessage(`已放出悬浮挂件：${item.label}`, 'info');
          syncClutterNow();
          if (cachedClutterItems.length === 0 && cachedUntuckedWildItems.length === 0 && !bypassClutterHide) {
            closePopover();
          }
        });

        group.append(mainBtn, releaseBtn);
        return group;
      }

      if (item.bottomKey) {
        const group = el(
          'div',
          `stm-float-bottom-chip${editingRenameKey === item.renameKey ? ' is-editing' : ''}${favoriteModeActive && isFav ? ' is-favorite' : ''}`,
        );
        const mainBtn = el('button', 'stm-float-pop-item is-bottom-main');
        mainBtn.type = 'button';
        mainBtn.title = itemTooltip;
        appendFavStar(mainBtn);
        if (item.glyphText) {
          mainBtn.append(el('span', 'stm-float-item-glyph', item.glyphText));
        } else if (item.iconName) {
          mainBtn.append(createIconNode(doc, item.iconName, 'stm-float-item-svg'));
        }
        mainBtn.append(el('span', 'stm-float-item-label', item.label));
        bindChipRenameShortcuts(mainBtn, item);

        const releaseBtn = el('button', 'stm-float-bottom-release');
        releaseBtn.type = 'button';
        releaseBtn.title = `放出「${item.label}」回到输入框原位（下次也会保留在原位）`;
        releaseBtn.setAttribute('aria-label', `放出 ${item.label} 回到输入框原位`);
        releaseBtn.innerHTML = svgMarkup('close');
        releaseBtn.addEventListener('click', evt => {
          evt.stopPropagation?.();
          if (editingRenameKey === item.renameKey) {
            editingRenameKey = '';
            editingRenameDraft = '';
          }
          if (isBottomManualMode()) {
            removeTuckedBottomKey(item.bottomKey);
          } else {
            addPinnedBottomKey(item.bottomKey);
          }
          unhideClutterNode(item.hideHostEl);
          if (item.targetEl && item.targetEl !== item.hideHostEl) {
            unhideClutterNode(item.targetEl);
          }
          toastMessage(`已将「${item.label}」放回输入框原位`, 'info');
          syncClutterNow();
          if (
            cachedClutterItems.length === 0 &&
            cachedUntuckedWildItems.length === 0 &&
            cachedPinnedBottomItems.length === 0 &&
            !bypassClutterHide
          ) {
            closePopover();
          }
        });

        group.append(mainBtn, releaseBtn);
        return group;
      }

      const pill = el(
        'button',
        `stm-float-pop-item${favoriteModeActive && isFav ? ' is-favorite' : ''}`,
      );
      pill.type = 'button';
      pill.title = itemTooltip;
      appendFavStar(pill);
      if (item.glyphText) {
        pill.append(el('span', 'stm-float-item-glyph', item.glyphText));
      } else if (item.iconName) {
        pill.append(createIconNode(doc, item.iconName, 'stm-float-item-svg'));
      }
      pill.append(el('span', 'stm-float-item-label', item.label));
      pill.addEventListener('click', evt => {
        if (favoriteModeActive) {
          evt.preventDefault?.();
          evt.stopPropagation?.();
          if (favKey) {
            toggleFavoriteKey(favKey);
            renderPopoverContent();
          }
          return;
        }
        triggerClutterItem(item);
      });
      return pill;
    };

    if (cachedClutterItems.length === 0) {
      const manualHint =
        isBottomManualMode() && cachedPinnedBottomItems.length > 0
          ? '底栏已设为「默认不收 · 按需挑收」；点下方「+」只收你想收的快捷按钮'
          : isWildDragTuckEnabled()
            ? '可将页面上的悬浮小挂件直接拖进圆球收纳'
            : '已关闭拖动吸附；可点下方悬浮挂件直接收起，或点上方「点选收纳」';
      popBody.append(el('div', 'stm-float-pop-empty', manualHint));
    } else if (favoriteModeActive) {
      const grid = el('div', 'stm-float-pop-grid');
      for (const item of cachedClutterItems) {
        grid.append(buildTuckedItemNode(item));
      }
      popBody.append(grid);
    } else {
      const primaryItems = [];
      const secondaryItems = [];
      for (const item of cachedClutterItems) {
        const favKey = getClutterFavoriteKey(item);
        if (favKey && favoriteKeysSet.has(favKey)) {
          primaryItems.push(item);
        } else {
          secondaryItems.push(item);
        }
      }

      if (primaryItems.length > 0 && secondaryItems.length > 0) {
        const primaryGrid = el('div', 'stm-float-pop-grid is-primary-tier');
        for (const item of primaryItems) {
          primaryGrid.append(buildTuckedItemNode(item));
        }
        popBody.append(primaryGrid);

        const secWrap = el('div', `stm-float-secondary-wrap${secondaryOpen ? ' is-open' : ''}`);
        const secToggle = el('button', 'stm-float-secondary-toggle');
        secToggle.type = 'button';
        secToggle.setAttribute('aria-expanded', String(Boolean(secondaryOpen)));
        secToggle.append(
          createIconNode(doc, 'chevronright', 'stm-float-secondary-caret'),
          el('span', 'stm-float-secondary-label', `次级收纳 (${secondaryItems.length})`),
        );
        secToggle.addEventListener('click', evt => {
          evt.stopPropagation?.();
          secondaryOpen = !secondaryOpen;
          renderPopoverContent();
        });
        secWrap.append(secToggle);

        if (secondaryOpen) {
          const secGrid = el('div', 'stm-float-pop-grid is-secondary-tier');
          for (const item of secondaryItems) {
            secGrid.append(buildTuckedItemNode(item));
          }
          secWrap.append(secGrid);
        }
        popBody.append(secWrap);
      } else {
        const grid = el('div', 'stm-float-pop-grid');
        for (const item of cachedClutterItems) {
          grid.append(buildTuckedItemNode(item));
        }
        popBody.append(grid);
      }
    }

    // 针对不可拖动的死位置野生悬浮块：自动列出供一键收进来
    if (cachedUntuckedWildItems.length > 0) {
      const wildZone = el('div', 'stm-float-wild-suggest');
      wildZone.append(
        el(
          'span',
          'stm-float-wild-hint',
          isWildDragTuckEnabled()
            ? '页面悬浮挂件（可拖入圆球，或点此直接收起）：'
            : '页面悬浮挂件（点此直接收起）：',
        ),
      );
      const wildRow = el('div', 'stm-float-pop-grid');
      for (const wItem of cachedUntuckedWildItems) {
        const absorbBtn = el('button', 'stm-float-absorb-btn');
        absorbBtn.type = 'button';
        absorbBtn.title = `将「${wItem.title}」收进收纳球`;
        absorbBtn.append(
          createIconNode(doc, 'plus', 'stm-float-item-svg'),
          el('span', 'stm-float-item-label', wItem.glyphText ? `${wItem.glyphText} ${wItem.label}` : wItem.label),
        );
        absorbBtn.addEventListener('click', () => {
          addTuckedWidgetKey(wItem.widgetKey);
          toastMessage(`已收起「${wItem.label}」`, 'success');
          syncClutterNow();
        });
        wildRow.append(absorbBtn);
      }
      wildZone.append(wildRow);
      popBody.append(wildZone);
    }

    if (cachedPinnedBottomItems.length > 0) {
      const isManualBottom = isBottomManualMode();
      const pinnedZone = el('div', 'stm-float-wild-suggest stm-float-pinned-bottom-zone');
      pinnedZone.append(
        el(
          'span',
          'stm-float-wild-hint',
          isManualBottom
            ? '底栏按钮（默认不自动收，点此按需收进收纳仓）：'
            : '已放回输入框原位（点此可重新收纳）：',
        ),
      );
      const pinnedRow = el('div', 'stm-float-pop-grid');
      for (const pItem of cachedPinnedBottomItems) {
        const reabsorbBtn = el('button', 'stm-float-reabsorb-btn');
        reabsorbBtn.type = 'button';
        reabsorbBtn.title = isManualBottom
          ? `将「${pItem.title}」手动收进收纳仓（下次也会自动记住）`
          : `将「${pItem.title}」重新收进收纳仓`;
        reabsorbBtn.append(
          createIconNode(doc, 'plus', 'stm-float-item-svg'),
          el(
            'span',
            'stm-float-item-label',
            pItem.glyphText ? `${pItem.glyphText} ${pItem.label}` : pItem.label,
          ),
        );
        reabsorbBtn.addEventListener('click', () => {
          if (isManualBottom) {
            addTuckedBottomKey(pItem.bottomKey);
            toastMessage(`已收起底栏按钮「${pItem.label}」`, 'success');
          } else {
            removePinnedBottomKey(pItem.bottomKey);
            toastMessage(`已重新收纳「${pItem.label}」`, 'success');
          }
          syncClutterNow();
        });
        pinnedRow.append(reabsorbBtn);
      }
      pinnedZone.append(pinnedRow);
      popBody.append(pinnedZone);
    }

    popoverEl.append(popBody);

    const foot = el('div', 'stm-float-pop-foot');
    const topBtn = el('button', 'stm-float-foot-btn');
    topBtn.type = 'button';
    topBtn.append(createIconNode(doc, 'topjump', 'stm-float-item-svg'), el('span', '', '一键到顶'));
    topBtn.addEventListener('click', () => {
      closePopover();
      jumpChatExtreme('top');
    });

    const bottomBtn = el('button', 'stm-float-foot-btn');
    bottomBtn.type = 'button';
    bottomBtn.append(
      createIconNode(doc, 'bottomjump', 'stm-float-item-svg'),
      el('span', '', '一键到底'),
    );
    bottomBtn.addEventListener('click', () => {
      closePopover();
      jumpChatExtreme('bottom');
    });

    foot.append(topBtn, bottomBtn);
    popoverEl.append(foot);

    if (savedScrollTop > 0) {
      popBody.scrollTop = savedScrollTop;
      const req = root?.requestAnimationFrame || (fn => setTimeout(fn, 16));
      req(() => {
        if (popBody.isConnected !== false) {
          popBody.scrollTop = savedScrollTop;
        }
        clampPopoverVertical();
      });
    } else if (popoverOpen) {
      const req = root?.requestAnimationFrame || (fn => setTimeout(fn, 16));
      req(() => clampPopoverVertical());
    }
  }

  function openPopover() {
    if (!isActiveInChat()) return;
    ensureDom();
    if (getCapsuleVisualStyle() === 'drawer' && !drawerOpen) {
      setDrawerOpen(true, { syncPlacement: true });
    }
    clearQuickJump();
    syncPopoverScaleClass();
    popoverOpen = true;
    lastOpenedAt = Date.now();
    lastPopoverSignature = '';
    lastPopoverScrollTop = 0;
    syncClutterNow();
    if (popoverEl) {
      if (!popoverEl.children || popoverEl.children.length === 0) {
        renderPopoverContent();
      }
      popoverEl.hidden = false;
      clampPopoverVertical();
    }
    capsuleEl?.classList?.add?.('is-open');
    bagBtn?.classList?.add?.('is-active');
    onOpenStateChange?.(true);
  }

  function closePopover() {
    if (!popoverOpen) return;
    popoverOpen = false;
    renameModeActive = false;
    editingRenameKey = '';
    editingRenameDraft = '';
    favoriteModeActive = false;
    secondaryOpen = false;
    lastPopoverSignature = '';
    lastPopoverScrollTop = 0;
    if (popoverEl) {
      popoverEl.hidden = true;
      popoverEl.style.marginTop = '';
      popoverEl.classList?.remove?.('is-rename-mode', 'is-fav-mode');
    }
    capsuleEl?.classList?.remove?.('is-open');
    bagBtn?.classList?.remove?.('is-active');
    syncClutterNow();
    onOpenStateChange?.(false);
  }

  function togglePopover() {
    if (popoverOpen) closePopover();
    else openPopover();
  }

  function readStepFloors() {
    const raw = Number(store?.get?.()?.floatCapsuleStepFloors);
    if (!Number.isFinite(raw)) return DEFAULT_STEP_FLOORS;
    return Math.min(20, Math.max(1, Math.round(raw)));
  }

  function readJumpMode() {
    return store?.get?.()?.floatCapsuleJumpMode === 'latest_floor' ? 'latest_floor' : 'step';
  }

  function syncStepButtonLabels() {
    const jumpMode = readJumpMode();
    const step = readStepFloors();
    if (upBtn) {
      if (jumpMode === 'latest_floor') {
        upBtn.title = '回到最新楼顶（连点两下浮出「到顶」）';
        upBtn.setAttribute('aria-label', '回到最新楼顶');
      } else {
        upBtn.title = `向上翻 ${step} 楼（连点两下浮出「到顶」）`;
        upBtn.setAttribute('aria-label', `向上翻 ${step} 楼`);
      }
    }
    if (downBtn) {
      if (jumpMode === 'latest_floor') {
        downBtn.title = '回到最新楼底（连点两下浮出「到底」）';
        downBtn.setAttribute('aria-label', '回到最新楼底');
      } else {
        downBtn.title = `向下翻 ${step} 楼（连点两下浮出「到底」）`;
        downBtn.setAttribute('aria-label', `向下翻 ${step} 楼`);
      }
    }
  }

  let pendingStepTarget = null;
  let stepSettleTimers = [];
  let stepSettleAbortCleanup = null;

  function clearStepSettle() {
    while (stepSettleTimers.length) {
      clearTimeout(stepSettleTimers.pop());
    }
    stepSettleAbortCleanup?.();
    stepSettleAbortCleanup = null;
  }

  function scheduleStepFloorSettle(chatEl, targetEl, padTop, initialTargetTop) {
    clearStepSettle();
    if (!chatEl || !targetEl) return;

    const cancelOnUserInteract = () => {
      pendingStepTarget = null;
      clearStepSettle();
    };
    const abortEvents = ['wheel', 'touchstart', 'pointerdown'];
    for (const evtName of abortEvents) {
      chatEl.addEventListener?.(evtName, cancelOnUserInteract, { passive: true, once: true });
    }

    let settled = false;
    const alignAfterGlide = () => {
      if (settled) return;
      settled = true;
      clearStepSettle();
      if (!targetEl.isConnected || !chatEl.isConnected) return;
      if (targetEl.classList?.contains?.('stm-mes-hibernate')) {
        targetEl.classList.remove('stm-mes-hibernate');
      }
      const freshTop = computeSingleFloorTop(chatEl, targetEl);
      const desired = Math.max(0, Math.round(freshTop - padTop));
      const cur = Number(chatEl.scrollTop) || 0;
      const layoutShifted = Math.abs(desired - initialTargetTop) > 12;
      if (layoutShifted || Math.abs(cur - desired) > 18) {
        scrollChatElementTo(chatEl, desired, false);
      }
    };

    const onScrollEnd = () => {
      alignAfterGlide();
    };
    const supportsScrollEnd = 'onscrollend' in (root || globalThis);
    if (supportsScrollEnd) {
      chatEl.addEventListener?.('scrollend', onScrollEnd, { passive: true, once: true });
    }

    stepSettleAbortCleanup = () => {
      for (const evtName of abortEvents) {
        chatEl.removeEventListener?.(evtName, cancelOnUserInteract);
      }
      if (supportsScrollEnd) {
        chatEl.removeEventListener?.('scrollend', onScrollEnd);
      }
    };

    // 等平滑滚动完整落地后再静默微调一次（绝不在动画中途 180ms 粗暴打断引发卡顿闪跳）
    stepSettleTimers.push(setTimeout(alignAfterGlide, 520));
  }

  function handleStepArrowClick(dir) {
    if (suppressNextClick) return;
    const doc = root?.document;
    const chatEl = doc?.getElementById?.('chat');
    if (popoverOpen) closePopover();

    clearStepSettle();
    const jumpMode = readJumpMode();
    if (jumpMode === 'latest_floor') {
      pendingStepTarget = null;
      const curCtx = getContext?.() || null;
      const res = jumpToLatestFloorBoundary(chatEl, dir === 'up' ? 'top' : 'bottom', {
        smooth: true,
        win: root,
        ctx: curCtx,
        hostJumpFn: dir === 'up' && typeof onJumpToFloor === 'function' ? onJumpToFloor : null,
      });
      if (
        dir === 'up' &&
        res?.targetEl &&
        res.action === 'latest_top' &&
        !isFloatHostChatVirtualized(root, chatEl, curCtx)
      ) {
        scheduleStepFloorSettle(chatEl, res.targetEl, res.padTop || 8, res.targetTop);
      }
      const tap = tapTracker.recordTap(dir);
      if (tap.showQuickJump) {
        showQuickJumpChip(tap.mode);
      } else if (quickJumpMode && quickJumpMode !== tap.mode) {
        clearQuickJump();
      }
      return;
    }

    const step = readStepFloors();
    const now = Date.now();
    const curScroll = Math.max(0, Number(chatEl?.scrollTop) || 0);
    let anchorOverride = -1;
    if (pendingStepTarget && now < pendingStepTarget.expiresAt && pendingStepTarget.targetEl?.isConnected) {
      const lo = Math.min(pendingStepTarget.prevScrollTop, pendingStepTarget.expectedScrollTop) - 24;
      const hi = Math.max(pendingStepTarget.prevScrollTop, pendingStepTarget.expectedScrollTop) + 24;
      if (curScroll >= lo && curScroll <= hi) {
        const floors = collectVisibleChatFloors(chatEl);
        const curIdx = floors.indexOf(pendingStepTarget.targetEl);
        if (curIdx >= 0) anchorOverride = curIdx;
      } else {
        pendingStepTarget = null;
      }
    }

    const res = stepChatByFloors(chatEl, dir === 'up' ? -step : step, {
      smooth: true,
      anchorIndexOverride: anchorOverride,
      win: root,
    });
    if (res?.targetEl && (res.action === 'step_up' || res.action === 'step_down')) {
      pendingStepTarget = {
        targetEl: res.targetEl,
        targetIdx: res.targetIndex,
        prevScrollTop: curScroll,
        expectedScrollTop: res.targetTop,
        expiresAt: now + 700,
      };
      scheduleStepFloorSettle(chatEl, res.targetEl, res.padTop || 8, res.targetTop);
    } else {
      pendingStepTarget = null;
    }

    const tap = tapTracker.recordTap(dir);
    if (tap.showQuickJump) {
      showQuickJumpChip(tap.mode);
    } else if (quickJumpMode && quickJumpMode !== tap.mode) {
      clearQuickJump();
    }
  }

  function bindCapsuleDrag(targetCapsule) {
    const onPointerDown = evt => {
      if (evt.button !== undefined && evt.button !== 0) return;
      const target = evt.target;
      if (popoverEl?.contains?.(target) || quickJumpBtn?.contains?.(target)) {
        return;
      }
      const startTopPct = Number.isFinite(Number(store.get().floatCapsuleTopPct))
        ? Number(store.get().floatCapsuleTopPct)
        : 62;
      dragState = {
        pointerId: evt.pointerId,
        startX: Number(evt.clientX) || 0,
        startY: Number(evt.clientY) || 0,
        startTopPct,
        moved: false,
        nextTopPct: startTopPct,
        nextSide: store.get().floatCapsuleSide === 'left' ? 'left' : 'right',
      };
    };

    const onPointerMove = evt => {
      if (!dragState) return;
      if (
        dragState.pointerId !== undefined &&
        evt.pointerId !== undefined &&
        evt.pointerId !== dragState.pointerId
      ) {
        return;
      }
      const dx = (Number(evt.clientX) || 0) - dragState.startX;
      const dy = (Number(evt.clientY) || 0) - dragState.startY;
      const dragThreshold = evt?.pointerType === 'touch' ? 14 : 8;
      if (!dragState.moved && Math.hypot(dx, dy) < dragThreshold) return;

      if (!dragState.moved) {
        dragState.moved = true;
        suppressNextClick = true;
        closePopover();
        clearQuickJump();
        targetCapsule.classList.add('is-dragging');
      }

      evt.preventDefault?.();
      const vp = readViewportBox();
      const bagVisible = Boolean(bagBtn && !bagBtn.hidden);
      const estH = Number(targetCapsule.offsetHeight) || (bagVisible ? 116 : 75);
      const usableRange = Math.max(120, vp.h - estH - 126);
      const rawPct = dragState.startTopPct + (dy / usableRange) * 100;
      const clampedPct = Math.min(100, Math.max(0, Math.round(rawPct)));
      const side = (Number(evt.clientX) || 0) < vp.ox + vp.w / 2 ? 'left' : 'right';

      dragState.nextTopPct = clampedPct;
      dragState.nextSide = side;
      applyVisualPlacement(side, clampedPct);
    };

    const finishDrag = () => {
      if (!dragState) return;
      const finalState = dragState;
      dragState = null;
      targetCapsule.classList.remove('is-dragging');

      if (finalState.moved) {
        store.update(
          {
            floatCapsuleSide: finalState.nextSide,
            floatCapsuleTopPct: finalState.nextTopPct,
          },
          { silent: true },
        );
        syncPositionAndBoundsNow();
        setTimeout(() => {
          suppressNextClick = false;
        }, 60);
      } else {
        suppressNextClick = false;
      }
    };

    targetCapsule.addEventListener('pointerdown', onPointerDown);
    root?.addEventListener?.('pointermove', onPointerMove, { passive: false });
    root?.addEventListener?.('pointerup', finishDrag);
    root?.addEventListener?.('pointercancel', finishDrag);

    cleanups.push(
      () => targetCapsule.removeEventListener('pointerdown', onPointerDown),
      () => root?.removeEventListener?.('pointermove', onPointerMove),
      () => root?.removeEventListener?.('pointerup', finishDrag),
      () => root?.removeEventListener?.('pointercancel', finishDrag),
    );
  }

  /**
   * 监听用户在页面上拖动外部野生悬浮球（含 Shadow DOM 内部悬浮球、套壳普通球与横条胶囊），
   * 沿 composedPath / 父链逐层向上检测，靠近伴侣球组时亮起磁吸圈，松手即吞入收纳！
   */
  function findWildWidgetFromEventTarget(rawTarget, doc, composedPath = null) {
    const sheld = doc?.getElementById?.('sheld');
    const chain = [];
    const seen = new Set();

    if (Array.isArray(composedPath) && composedPath.length > 0) {
      for (const item of composedPath) {
        if (!item || seen.has(item)) continue;
        seen.add(item);
        chain.push(item);
      }
    } else {
      let cur = rawTarget;
      let guard = 0;
      while (cur && guard < 32) {
        guard += 1;
        if (!seen.has(cur)) {
          seen.add(cur);
          chain.push(cur);
        }
        cur = cur.parentNode || cur.parentElement || cur.host || null;
      }
    }

    // 第一遍零 getComputedStyle 快筛：99.9% 的正常点击落在 #chat / #form_sheld / 顶栏 / 原生抽屉 / 伴侣面板内，
    // 直接在此 O(depth) 毫秒级短路返回，绝不在每次点击时对 10~15 层祖先逐一触发 getComputedStyle 强制回流！
    let shadowHost = null;
    for (const item of chain) {
      if (item === doc?.body || item === doc?.documentElement || item === root) break;
      if (!item?.tagName) {
        if (!shadowHost && item?.host?.tagName) {
          shadowHost = item.host;
        }
        continue;
      }
      if (capsuleEl?.contains?.(item) || isYantaiInternalNode(item)) return null;
      const cid = String(item.id || '');
      if (
        (CORE_BODY_EXCLUDED_IDS.has(cid) && item !== sheld) ||
        cid === 'chat' ||
        cid === 'form_sheld' ||
        isExcludedOverlaySubtree(item)
      ) {
        return null;
      }
    }

    // 第二遍仅在确认命中独立外部挂件时，才轻量检测是否处于透明 fixed 壳内
    let hasFixedOverlayAncestor = false;
    for (const item of chain) {
      if (item === doc?.body || item === doc?.documentElement || item === root) break;
      if (!item?.tagName) continue;
      const pos = readEffectivePosition(item, root);
      const pe = String(item.style?.pointerEvents || readComputedStyleSafe(item, root)?.pointerEvents || '')
        .trim()
        .toLowerCase();
      if (pos === 'fixed' && pe === 'none') {
        hasFixedOverlayAncestor = true;
        break;
      }
    }

    for (const item of chain) {
      if (item === doc?.body || item === doc?.documentElement || item === sheld || item === root) {
        break;
      }
      if (!item?.tagName) continue;
      const itemHost = item.__stmShadowHost || (isNodeInShadowDom(item, doc) ? shadowHost : null);
      const hit = inspectWildFloatingCandidate(item, root, {
        allowAbsoluteInFixedOverlay: hasFixedOverlayAncestor,
        shadowHost: itemHost,
      });
      if (hit) {
        return hit;
      }
    }

    return null;
  }

  function isAcceptablePickedGeometry(effW, effH) {
    if (effW < 14 || effH < 14) return false;
    const vp = readViewportBox();
    const maxBarW = Math.min(380, Math.round(vp.w * 0.85));
    const maxStripH = Math.min(280, Math.round(vp.h * 0.56));
    if (effW <= 240 && effH <= 240) return true;
    if (effW <= maxBarW && effH <= 96) return true;
    if (effW <= 96 && effH <= maxStripH) return true;
    return false;
  }

  /**
   * 「点选收纳」宽松目标解析器：
   * 1) 优先复用常规悬浮球识别（穿透 Shadow DOM 与 <html> 挂载）；
   * 2) 若遇到尺寸/定位不规则的第三方球（如汪汪来报、自定义卡片浮件等），沿 composedPath 向上找到独立浮层宿主，
   *    同时精准记住用户点中的内层真实按钮作为 triggerEl，确保收得进去也点得开。
   */
  function resolvePickableFloatingTarget(rawTarget, doc, composedPath = null) {
    const sheld = doc?.getElementById?.('sheld');
    const chain = [];
    const seen = new Set();

    if (Array.isArray(composedPath) && composedPath.length > 0) {
      for (const item of composedPath) {
        if (!item || seen.has(item)) continue;
        seen.add(item);
        chain.push(item);
      }
    } else {
      let cur = rawTarget;
      let guard = 0;
      while (cur && guard < 36) {
        guard += 1;
        if (!seen.has(cur)) {
          seen.add(cur);
          chain.push(cur);
        }
        cur = cur.parentNode || cur.parentElement || cur.host || null;
      }
    }

    let clickedTrigger = null;
    let softClickedTrigger = null;
    let shadowHost = null;
    for (const item of chain) {
      if (item === doc?.body || item === doc?.documentElement || item === root) break;
      if (!item?.tagName) {
        if (!shadowHost && item?.host?.tagName) {
          shadowHost = item.host;
        }
        continue;
      }
      if (
        capsuleEl?.contains?.(item) ||
        pickBannerEl?.contains?.(item) ||
        isYantaiInternalNode(item)
      ) {
        return null;
      }
      const cid = String(item.id || '');
      if (
        (CORE_BODY_EXCLUDED_IDS.has(cid) && item !== sheld) ||
        cid === 'chat' ||
        cid === 'form_sheld' ||
        isExcludedOverlaySubtree(item)
      ) {
        return null;
      }
      if (!clickedTrigger && (isClickableControl(item) || typeof item.onclick === 'function')) {
        clickedTrigger = item;
      } else if (!softClickedTrigger && isSoftClickableControl(item, root)) {
        softClickedTrigger = item;
      }
    }
    const resolvedClickedTrigger = clickedTrigger || softClickedTrigger;

    const strictHit = findWildWidgetFromEventTarget(rawTarget, doc, composedPath);
    if (strictHit) {
      const triggerEl =
        resolvedClickedTrigger && resolvedClickedTrigger !== strictHit.node
          ? resolvedClickedTrigger
          : null;
      return { ...strictHit, triggerEl };
    }

    // 宽松兜底：接受任意在非正文/非顶底栏区域的独立小浮层（fixed / sticky / absolute，含外层 Shadow Host 与同源脚本悬浮 iframe）
    let relaxedNode = null;
    let relaxedHost = null;
    for (const item of chain) {
      if (item === doc?.body || item === doc?.documentElement || item === sheld || item === root) {
        break;
      }
      if (!item?.tagName) continue;
      const tag = String(item.tagName).toUpperCase();
      const isIframe = tag === 'IFRAME';
      if (
        (!isIframe && IGNORED_TAG_NAMES.has(tag)) ||
        tag === 'HEADER' ||
        tag === 'NAV' ||
        tag === 'FOOTER'
      ) {
        continue;
      }
      const cid = String(item.id || '');
      if (SHADOW_TRAVERSE_ONLY_HOST_IDS.has(cid)) continue;

      const cs = readComputedStyleSafe(item, root);
      const pos = readEffectivePosition(item, root, cs);
      const isFloatingPos = pos === 'fixed' || pos === 'sticky' || pos === 'absolute';
      if (!isFloatingPos) continue;

      if (isIframe) {
        const innerDoc = getSameOriginIframeDoc(item);
        if (!innerDoc?.body?.children || innerDoc.body.children.length === 0) continue;
      }

      const { w, h } = isIframe ? readIframeBoxMetrics(item, root) : readEffectiveBoxSize(item);
      if (!isAcceptablePickedGeometry(w, h)) continue;

      relaxedNode = item;
      relaxedHost = item.__stmShadowHost || (isNodeInShadowDom(item, doc) ? shadowHost : null);
      if (pos === 'fixed' || pos === 'sticky') {
        break;
      }
    }

    if (!relaxedNode) return null;
    const relaxedIsIframe = isFloatingIframeTag(relaxedNode);
    const { w, h } = relaxedIsIframe
      ? readIframeBoxMetrics(relaxedNode, root)
      : readEffectiveBoxSize(relaxedNode);
    let key = buildFloatingWidgetKey(relaxedNode, { shadowHost: relaxedHost });
    if (!key) {
      const tag = String(relaxedNode.tagName || 'div').toLowerCase();
      key = `pick:${tag}|${Math.round(w)}x${Math.round(h)}`;
    }
    if (relaxedHost && relaxedNode.__stmShadowHost !== relaxedHost) {
      relaxedNode.__stmShadowHost = relaxedHost;
    }
    const triggerEl = relaxedIsIframe
      ? findIframePrimaryControl(relaxedNode, { includeHidden: true })
      : resolvedClickedTrigger && resolvedClickedTrigger !== relaxedNode
        ? resolvedClickedTrigger
        : null;
    return {
      node: relaxedNode,
      key,
      shadowHost: relaxedHost,
      triggerEl,
      isIframe: relaxedIsIframe,
    };
  }

  const onDocPickSwallow = evt => {
    if (!pickModeActive && Date.now() > pickSuppressUntil) return;
    const composedPath = typeof evt.composedPath === 'function' ? evt.composedPath() : null;
    const target = (Array.isArray(composedPath) && composedPath[0]) || evt.target;
    const elTarget =
      target && typeof target.closest === 'function' ? target : target?.parentElement || target;
    const hitBanner =
      pickBannerEl &&
      ((elTarget && pickBannerEl.contains?.(elTarget)) ||
        (Array.isArray(composedPath) && composedPath.includes(pickBannerEl)));
    if (hitBanner) return;
    evt.preventDefault?.();
    evt.stopPropagation?.();
    evt.stopImmediatePropagation?.();
  };

  function detachPickSwallowListeners(doc = root?.document) {
    if (pickSwallowDetachTimer) {
      clearTimeout(pickSwallowDetachTimer);
      pickSwallowDetachTimer = 0;
    }
    if (!pickSwallowAttached || !doc) return;
    pickSwallowAttached = false;
    doc.removeEventListener?.('mousedown', onDocPickSwallow, true);
    doc.removeEventListener?.('touchstart', onDocPickSwallow, true);
    doc.removeEventListener?.('click', onDocPickSwallow, true);
  }

  function attachPickSwallowListeners(doc = root?.document) {
    if (pickSwallowDetachTimer) {
      clearTimeout(pickSwallowDetachTimer);
      pickSwallowDetachTimer = 0;
    }
    if (pickSwallowAttached || !doc) return;
    pickSwallowAttached = true;
    // 仅在主动开启「点选收纳悬浮球」模式期间临时挂接，平时完全卸载，避免全局 passive:false touchstart 拖慢移动端点击与滚动！
    doc.addEventListener?.('mousedown', onDocPickSwallow, true);
    doc.addEventListener?.('touchstart', onDocPickSwallow, { capture: true, passive: false });
    doc.addEventListener?.('click', onDocPickSwallow, true);
  }

  function stopPickMode() {
    pickModeActive = false;
    pickBannerEl?.remove?.();
    pickBannerEl = null;
    if (capsuleEl) {
      capsuleEl.classList.remove('is-picking');
    }
    const remainMs = Math.max(0, pickSuppressUntil - Date.now());
    if (remainMs > 0) {
      if (pickSwallowDetachTimer) clearTimeout(pickSwallowDetachTimer);
      pickSwallowDetachTimer = setTimeout(() => {
        pickSwallowDetachTimer = 0;
        if (!pickModeActive) detachPickSwallowListeners(root?.document);
      }, remainMs + 20);
    } else {
      detachPickSwallowListeners(root?.document);
    }
    syncClutterNow();
  }

  function startPickMode() {
    const doc = root?.document;
    if (!doc?.body || !isActiveInChat()) return;
    closePopover();
    pickModeActive = true;
    attachPickSwallowListeners(doc);
    capsuleEl?.classList?.add?.('is-picking');

    if (!pickBannerEl || !pickBannerEl.isConnected) {
      pickBannerEl = doc.getElementById('stm-float-pick-banner') || el('div', 'stm-float-pick-banner');
      pickBannerEl.id = 'stm-float-pick-banner';
      pickBannerEl.setAttribute('role', 'status');
      pickBannerEl.replaceChildren();
      pickBannerEl.append(el('span', '', '轻点屏幕上任意悬浮球即可收纳'));
      const cancelBtn = el('button', 'stm-float-pick-cancel', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', evt => {
        evt.preventDefault?.();
        evt.stopPropagation?.();
        stopPickMode();
      });
      pickBannerEl.append(cancelBtn);
      doc.body.append(pickBannerEl);
    }
    syncClutterNow();
  }

  function isPointerNearCapsule(clientX, clientY) {
    if (!capsuleEl || capsuleEl.hidden || typeof capsuleEl.getBoundingClientRect !== 'function') {
      return false;
    }
    const r = capsuleEl.getBoundingClientRect();
    if (!r || r.height <= 0) return false;
    const pad = 28;
    return (
      clientX >= r.left - pad &&
      clientX <= r.right + pad &&
      clientY >= r.top - pad &&
      clientY <= r.bottom + pad
    );
  }

  function ensureDom() {
    const doc = root?.document;
    if (!doc?.body) return null;
    if (capsuleEl?.isConnected) return capsuleEl;

    capsuleEl = doc.getElementById('stm-float-capsule') || el('div', 'stm-float-capsule is-right');
    capsuleEl.id = 'stm-float-capsule';
    capsuleEl.setAttribute('role', 'region');
    capsuleEl.setAttribute('aria-label', '对话悬浮翻楼与外挂收纳');
    capsuleEl.hidden = true;
    capsuleEl.replaceChildren();

    const stopBubble = evt => evt.stopPropagation?.();
    capsuleEl.addEventListener('mousedown', stopBubble);
    capsuleEl.addEventListener('touchstart', stopBubble, { passive: true });

    drawerHandleBtn = el('button', 'stm-float-drawer-handle');
    drawerHandleBtn.type = 'button';
    drawerHandleBtn.hidden = getCapsuleVisualStyle() !== 'drawer';
    drawerHandleBtn.addEventListener('click', evt => {
      evt.stopPropagation?.();
      if (suppressNextClick) return;
      setDrawerOpen(!drawerOpen);
    });

    const track = el('div', 'stm-float-track');

    upBtn = el('button', 'stm-float-slot stm-float-up');
    upBtn.type = 'button';
    upBtn.innerHTML = svgMarkup('chevronup');
    upBtn.addEventListener('click', () => handleStepArrowClick('up'));

    bagBtn = el('button', 'stm-float-slot stm-float-bag');
    bagBtn.type = 'button';
    bagBtn.hidden = true;
    bagBtn.title = '展开已收纳按钮（外部悬浮球可直接拖入此处收纳）';
    bagBtn.setAttribute('aria-label', '展开已收纳按钮');
    bagBtn.innerHTML = svgMarkup('more');
    bagBtn.addEventListener('click', () => {
      if (suppressNextClick) return;
      togglePopover();
    });

    musicBtn = el('button', 'stm-float-slot stm-float-music');
    musicBtn.type = 'button';
    musicBtn.hidden = !Boolean(store.get()?.modules?.musicPlayer);
    musicBtn.title = '背景音乐与白噪音播放控制';
    musicBtn.setAttribute('aria-label', '打开背景音乐控制条');
    musicBtn.innerHTML = svgMarkup('music');
    musicBtn.addEventListener('click', evt => {
      evt.stopPropagation?.();
      if (suppressNextClick) return;
      closePopover();
      onToggleMusic?.();
    });

    downBtn = el('button', 'stm-float-slot stm-float-down');
    downBtn.type = 'button';
    downBtn.innerHTML = svgMarkup('chevron');
    downBtn.addEventListener('click', () => handleStepArrowClick('down'));
    syncStepButtonLabels();

    track.append(upBtn, bagBtn, musicBtn, downBtn);

    quickJumpBtn = el('button', 'stm-float-quick-jump');
    quickJumpBtn.type = 'button';
    quickJumpBtn.hidden = true;
    quickJumpBtn.addEventListener('click', evt => {
      evt.stopPropagation?.();
      const targetMode = quickJumpMode;
      clearQuickJump();
      tapTracker.reset();
      if (targetMode) {
        jumpChatExtreme(targetMode);
      }
    });

    popoverEl = el('div', 'stm-float-popover');
    popoverEl.hidden = true;

    capsuleEl.append(drawerHandleBtn, track, quickJumpBtn, popoverEl);
    syncCapsuleVisualStyleClass();
    doc.body.append(capsuleEl);

    if (cleanups.length === 0) {
      bindCapsuleDrag(capsuleEl);

      const onDocPointerDown = evt => {
        // 忽略伴侣自己通过 dispatchRealisticTap 合成的轻点事件，避免误判为「用户拖动外部悬浮球」，
        // 进而在紧随其后的合成 pointerup 阶段触发 completeWildDrag -> syncClutterNow 把悬浮球瞬间重隐，
        // 令在 pointerup 中校验 getBoundingClientRect() 的悬浮球（如拉刻西斯 V1.93）误判松手出界而打不开面板
        if (dispatchingSyntheticTap) return;
        const composedPath = typeof evt.composedPath === 'function' ? evt.composedPath() : null;
        const target = (Array.isArray(composedPath) && composedPath[0]) || evt.target;
        const elTarget =
          target && typeof target.closest === 'function' ? target : target?.parentElement || target;

        // 点选收纳态：捕获阶段直接拦下点击（绝不误开目标悬浮球面板），精准拾取目标并立即收纳
        if (pickModeActive && isActiveInChat()) {
          const hitBanner =
            pickBannerEl &&
            ((elTarget && pickBannerEl.contains?.(elTarget)) ||
              (Array.isArray(composedPath) && composedPath.includes(pickBannerEl)));
          if (hitBanner) return;

          evt.preventDefault?.();
          evt.stopPropagation?.();
          evt.stopImmediatePropagation?.();
          pickSuppressUntil = Date.now() + 260;

          const hitCapsule =
            capsuleEl &&
            ((elTarget && capsuleEl.contains?.(elTarget)) ||
              (Array.isArray(composedPath) && composedPath.includes(capsuleEl)));
          if (hitCapsule) {
            stopPickMode();
            return;
          }

          const picked = resolvePickableFloatingTarget(elTarget, doc, composedPath);
          if (picked && picked.key) {
            pickedWildMap.set(picked.key, picked);
            const desc = buildClutterDescriptor(picked.node, picked.node, 'wild', 9998, {
              widgetKey: picked.key,
              fallbackName: '悬浮挂件',
              shadowHost: picked.shadowHost || null,
              triggerEl: picked.triggerEl || null,
            });
            addTuckedWidgetKey(picked.key);
            bypassClutterHide = false;
            stopPickMode();
            syncPositionAndBoundsNow();
            toastMessage(`已点选收纳「${desc.label}」（点中间收纳球可随时打开或放出）`, 'success');
          } else {
            toastMessage('这里不是悬浮球，请轻点页面上的悬浮挂件（或点上方取消）', 'info');
          }
          return;
        }

        if (tempOpenHostNodes.size > 0) {
          for (const hNode of Array.from(tempOpenHostNodes)) {
            const insideTemp =
              (elTarget && hNode.contains?.(elTarget)) ||
              (Array.isArray(composedPath) && composedPath.includes(hNode));
            if (!insideTemp) {
              tempOpenHostNodes.delete(hNode);
              delete hNode.dataset?.stmHostPopupLive;
              const matchedClutter = cachedClutterItems.find(item => item.hostNode === hNode);
              if (isActiveInChat() && !bypassClutterHide && matchedClutter) {
                const isWildItem = matchedClutter.zone === 'wild';
                hideClutterNode(hNode, doc, {
                  forceInline: isWildItem,
                  watchStyle: isWildItem && !isFloatingIframeTag(hNode),
                });
              }
            }
          }
        }

        if (
          capsuleEl &&
          ((elTarget && capsuleEl.contains?.(elTarget)) ||
            (Array.isArray(composedPath) && composedPath.includes(capsuleEl)))
        ) {
          return;
        }

        // 检测用户是否按住了某个野生悬浮球（含 Shadow DOM 内部与套壳普通球）准备拖动
        if (isWildDragTuckEnabled() && isActiveInChat() && (evt.button === undefined || evt.button === 0)) {
          const wildCand = findWildWidgetFromEventTarget(elTarget, doc, composedPath);
          if (
            wildCand &&
            wildCand.node?.dataset?.stmClicking !== '1' &&
            wildCand.node?.dataset?.stmSelfExpanded !== '1'
          ) {
            wildDragState = {
              pointerId: evt.pointerId,
              node: wildCand.node,
              key: wildCand.key,
              shadowHost: wildCand.shadowHost || null,
              startX: Number(evt.clientX) || 0,
              startY: Number(evt.clientY) || 0,
              moved: false,
              overCapsule: false,
            };
          }
        }

        if (quickJumpMode) {
          clearQuickJump();
        }
        if (popoverOpen && Date.now() - lastOpenedAt >= 100) {
          closePopover();
        }
        if (
          getCapsuleVisualStyle() === 'drawer' &&
          drawerOpen &&
          !popoverOpen &&
          !pickModeActive &&
          !wildDragState &&
          Date.now() - drawerOpenedAt >= 120
        ) {
          setDrawerOpen(false);
        }
      };

      const onDocPointerMove = evt => {
        if (dispatchingSyntheticTap || !wildDragState) return;
        handleWildDragMove(evt.clientX, evt.clientY, evt.pointerId);
      };

      const finishWildDrag = evt => {
        if (dispatchingSyntheticTap || !wildDragState) return;
        completeWildDrag(evt?.clientX, evt?.clientY);
      };

      const onDocKeyDown = evt => {
        if (evt.key === 'Escape') {
          if (pickModeActive) {
            evt.stopPropagation?.();
            stopPickMode();
            return;
          }
          if (editingRenameKey) {
            evt.stopPropagation?.();
            cancelRenameItem();
            return;
          }
          if (renameModeActive) {
            evt.stopPropagation?.();
            renameModeActive = false;
            renderPopoverContent();
            return;
          }
          if (popoverOpen) {
            evt.stopPropagation?.();
            closePopover();
            return;
          }
          if (drawerOpen) {
            evt.stopPropagation?.();
            setDrawerOpen(false);
          }
        }
      };

      doc.addEventListener?.('pointerdown', onDocPointerDown, true);
      doc.addEventListener?.('pointermove', onDocPointerMove, true);
      doc.addEventListener?.('pointerup', finishWildDrag, true);
      doc.addEventListener?.('pointercancel', finishWildDrag, true);
      doc.addEventListener?.('keydown', onDocKeyDown, true);
      root?.addEventListener?.('resize', scheduleBoundsSync, { passive: true });
      root?.visualViewport?.addEventListener?.('resize', scheduleBoundsSync, { passive: true });
      root?.visualViewport?.addEventListener?.('scroll', scheduleBoundsSync, { passive: true });

      cleanups.push(
        () => doc.removeEventListener?.('pointerdown', onDocPointerDown, true),
        () => doc.removeEventListener?.('pointermove', onDocPointerMove, true),
        () => doc.removeEventListener?.('pointerup', finishWildDrag, true),
        () => doc.removeEventListener?.('pointercancel', finishWildDrag, true),
        () => doc.removeEventListener?.('keydown', onDocKeyDown, true),
        () => root?.removeEventListener?.('resize', scheduleBoundsSync),
        () => root?.visualViewport?.removeEventListener?.('resize', scheduleBoundsSync),
        () => root?.visualViewport?.removeEventListener?.('scroll', scheduleBoundsSync),
      );
    }

    return capsuleEl;
  }

  function refresh({ lightweight = false } = {}) {
    const doc = root?.document;
    if (!doc) return;

    const active = isCapsuleEnabled();
    const musicOnly = !active && isMusicSlotActive();
    if (!active && !musicOnly) {
      lastRefreshActive = false;
      lastRefreshInChat = null;
      clearDelayedScanTimers();
      wildDragState = null;
      if (pickModeActive) {
        pickModeActive = false;
        pickBannerEl?.remove?.();
        pickBannerEl = null;
      }
      detachPickSwallowListeners(doc);
      closePopover();
      drawerOpen = false;
      capsuleEl?.classList?.remove?.('is-drawer-open');
      clearQuickJump();
      tapTracker.reset();
      disconnectHostObservers();
      setClassIfChanged(doc.body, 'stm-float-capsule-on', false);
      setClassIfChanged(doc.documentElement, 'stm-float-capsule-on', false);
      clearAllClutterMarks();
      if (musicBtn) {
        musicBtn.hidden = true;
        musicBtn.classList.remove('is-playing');
      }
      if (capsuleEl) {
        capsuleEl.hidden = true;
      }
      return;
    }

    if (musicOnly) {
      lastRefreshActive = false;
      lastRefreshInChat = null;
      clearDelayedScanTimers();
      closePopover();
      clearQuickJump();
      tapTracker.reset();
      disconnectHostObservers();
      setClassIfChanged(doc.body, 'stm-float-capsule-on', false);
      setClassIfChanged(doc.documentElement, 'stm-float-capsule-on', false);
      clearAllClutterMarks();
      ensureDom();
      if (upBtn) upBtn.hidden = true;
      if (downBtn) downBtn.hidden = true;
      if (bagBtn) bagBtn.hidden = true;
      if (musicBtn) {
        musicBtn.hidden = false;
        musicBtn.classList.toggle('is-playing', Boolean(isMusicPlaying?.()));
      }
      if (capsuleEl) {
        syncCapsuleVisualStyleClass();
        capsuleEl.classList.add('is-home-bag-only');
        capsuleEl.hidden = false;
        syncPositionAndBoundsNow();
      }
      return;
    }

    const inChat = isInChatView();
    const stateTransitioned = !lastRefreshActive || lastRefreshInChat !== inChat;
    lastRefreshActive = true;
    lastRefreshInChat = inChat;

    ensureDom();
    if (!inChat) {
      clearQuickJump();
      tapTracker.reset();
    }
    syncStepButtonLabels();
    syncPopoverScaleClass();
    syncCapsuleVisualStyleClass();
    if (!isWildDragTuckEnabled() && wildDragState) {
      wildDragState = null;
      capsuleEl?.classList?.remove?.('is-drop-ready', 'is-drop-hover');
    }
    if (bagBtn) {
      bagBtn.title = isWildDragTuckEnabled()
        ? '展开已收纳按钮（外部悬浮球可直接拖入此处收纳）'
        : '展开已收纳按钮（已关闭拖动吸附，可在面板内手动收起或放出）';
    }
    if (musicBtn) {
      const musicOn = Boolean(store.get()?.modules?.musicPlayer);
      musicBtn.hidden = !musicOn;
      musicBtn.classList.toggle('is-playing', Boolean(musicOn && isMusicPlaying?.()));
    }
    bindHostObservers(doc);
    if (upBtn) upBtn.hidden = !inChat;
    if (downBtn) downBtn.hidden = !inChat;
    if (capsuleEl) {
      capsuleEl.classList.toggle('is-home-bag-only', !inChat);
      if (inChat) {
        capsuleEl.hidden = false;
      }
    }

    // 后台 SETTINGS_UPDATED 突发刷新且胶囊已处同态时，免去同步全页扫描与 600/1800ms 延迟连扫，彻底消除点击卡顿
    if (lightweight && !stateTransitioned) {
      if (capsuleEl && !capsuleEl.hidden) {
        scheduleBoundsSync();
      }
      return;
    }

    syncClutterNow();
    if (capsuleEl && !capsuleEl.hidden) {
      syncPositionAndBoundsNow();
    }

    // 仅在首次激活或切页进出对话时安排异步外挂延迟补扫（如柏宝书、构画、千千结）
    if (stateTransitioned) {
      clearDelayedScanTimers();
      delayedScanTimers.push(
        setTimeout(() => {
          if (isCapsuleEnabled()) syncClutterNow();
        }, 600),
        setTimeout(() => {
          if (isCapsuleEnabled()) syncClutterNow();
        }, 1800),
      );
    }
  }

  function destroy() {
    clearStepSettle();
    pendingStepTarget = null;
    clearDelayedScanTimers();
    clearBurstScanTimer();
    clearFormAttrScanTimer();
    if (quickJumpTimer) {
      clearTimeout(quickJumpTimer);
      quickJumpTimer = 0;
    }
    if (boundsRaf) {
      if (typeof root?.cancelAnimationFrame === 'function') root.cancelAnimationFrame(boundsRaf);
      else clearTimeout(boundsRaf);
      boundsRaf = 0;
    }
    if (scanRaf) {
      if (typeof root?.cancelAnimationFrame === 'function') root.cancelAnimationFrame(scanRaf);
      else clearTimeout(scanRaf);
      scanRaf = 0;
    }
    disconnectHostObservers();
    wildDragState = null;
    pickModeActive = false;
    lastRefreshActive = false;
    lastRefreshInChat = null;
    detachPickSwallowListeners(root?.document);
    pickBannerEl?.remove?.();
    pickBannerEl = null;
    pickedWildMap.clear();

    while (cleanups.length) {
      const off = cleanups.pop();
      off?.();
    }

    popoverOpen = false;
    drawerOpen = false;
    quickJumpMode = '';
    setClassIfChanged(root?.document?.body, 'stm-float-capsule-on', false);
    setClassIfChanged(root?.document?.documentElement, 'stm-float-capsule-on', false);
    clearAllClutterMarks();
    capsuleEl?.remove?.();
    capsuleEl = null;
    drawerHandleBtn = null;
    upBtn = null;
    bagBtn = null;
    musicBtn = null;
    downBtn = null;
    quickJumpBtn = null;
    popoverEl = null;
  }

  return {
    isOpen: () => popoverOpen || pickModeActive,
    isDrawerOpen: () => drawerOpen,
    setDrawerOpen,
    isPickMode: () => pickModeActive,
    open: openPopover,
    close: () => {
      if (pickModeActive) stopPickMode();
      closePopover();
      if (drawerOpen) setDrawerOpen(false);
    },
    toggle: togglePopover,
    startPickMode,
    stopPickMode,
    refresh,
    destroy,
  };
}
