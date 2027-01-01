/**
 * SillyTavern 伴侣 (st-mate) · 楼层底部操作与人话菜单模块 (floor-actions.js)
 * 设计理念：
 * 1. 长段 RP 阅读到底部无需滚回楼顶：每条普通消息底部挂载极简克制的「··· / 复制 / 编辑」3 颗细线图标；
 * 2. 编辑长段时「删除 / 取消 / 保存」直接跟在编辑框下方，顺手收起极低频的「加思考块 / 换楼顺序」按钮（仍留 `···` 折叠兜底）；
 * 3. 点开「···」弹出全局唯一复用的轻量人话中文浮层（开新分支、保存此楼、对 AI 隐藏、删除、自动透传提示词查看器与第三方插件按钮，原版低频的附文件/翻译/生图/朗读收进底部折叠行）；
 * 4. 100% 代理触发酒馆原生按钮事件与官方 `deleteMessage`，零 DOM 破坏、关闭开关即瞬间无损退回原版布局。
 */

import { createIconNode } from '../core/icons.js?v=1.0.8';
import { primeHostCoreModule } from '../core/host-bridge.js?v=1.1.27';
import { toastMessage } from './host-actions.js?v=1.0.8';

const BODY_ACTIVE_CLASS = 'stm-floor-actions-bottom';

const KNOWN_EXTRA_CLASSES = Object.freeze([
  'mes_translate',
  'sd_message_gen',
  'mes_narrate',
  'mes_prompt',
  'mes_hide',
  'mes_unhide',
  'mes_media_gallery',
  'mes_media_list',
  'mes_embed',
  'mes_swipe_picker',
  'mes_create_bookmark',
  'mes_create_branch',
  'mes_copy',
]);

const KNOWN_MES_BUTTON_CLASSES = Object.freeze([
  'mes_edit',
  'extraMesButtonsHint',
  'extraMesButtonsIcon',
  'extraMesButtonsToggle',
  'extraMesButtons',
  'mes_more_btn',
  'mes_bookmark',
  'mes_edit_buttons',
  'mes_edit_done',
  'mes_edit_cancel',
  'mes_edit_delete',
  'mes_edit_up',
  'mes_edit_down',
  'mes_edit_add_reasoning',
]);

const LOW_FREQ_NATIVE_DEFS = Object.freeze([
  { selector: '.mes_embed', label: '附文件', icon: 'file', eventType: 'click' },
  { selector: '.mes_translate', label: '翻译', icon: 'globe', eventType: 'click' },
  { selector: '.sd_message_gen', label: '生图', icon: 'image', eventType: 'click' },
  { selector: '.mes_narrate', label: '朗读', icon: 'spark', eventType: 'click' },
]);

function isNodeEffectivelyVisible(el, win) {
  if (!el) return false;
  if (el.hidden) return false;
  if (el.classList?.contains?.('displayNone') || el.classList?.contains?.('hidden')) {
    return false;
  }
  const inlineDisplay = String(el.style?.display || '').trim().toLowerCase();
  if (inlineDisplay === 'none') return false;
  if (typeof win?.getComputedStyle === 'function') {
    try {
      const cs = win.getComputedStyle(el);
      if (cs?.display === 'none' || cs?.visibility === 'hidden') return false;
    } catch {
      // ignore mock DOM
    }
  }
  return true;
}

/**
 * 判断位于 `.extraMesButtons` 或 `.mes_buttons` 内的按钮本身是否可用：
 * - 显式检查按钮自身的 `hidden` / `.displayNone` / `.hidden` / 内联 `display:none` / 内联 `visibility:hidden`；
 * - 避开从父容器 `.mes_buttons` / `.extraMesButtons` 继承而来的悬停隐藏 `visibility: hidden`
 *   （许多美化在悬停前把 `.mes_buttons` 设为 `visibility: hidden`，导致第三方楼层按钮如《柏宝绘》被误判隐藏而吞掉）；
 * - 对直接插入 `.mes_buttons` 的第三方带标签按钮，允许穿透主题对 `.mes_buttons > .mes_button:not(.mes_edit, ...)` 的一刀切 `display: none` 隐藏规则。
 */
function isFloorActionNodeVisible(
  el,
  container = null,
  win = globalThis,
  { allowThemeHiddenDirectButton = false } = {},
) {
  if (!el) return false;
  if (el.hidden) return false;
  if (
    el.classList?.contains?.('displayNone') ||
    el.classList?.contains?.('hidden') ||
    el.classList?.contains?.('is-hidden')
  ) {
    return false;
  }
  const inlineDisplay = String(el.style?.display || '').trim().toLowerCase();
  if (inlineDisplay === 'none') return false;
  const inlineVisibility = String(el.style?.visibility || '').trim().toLowerCase();
  if (inlineVisibility === 'hidden') return false;

  if (typeof win?.getComputedStyle === 'function') {
    try {
      const cs = win.getComputedStyle(el);
      if (cs?.display === 'none' && !allowThemeHiddenDirectButton) return false;
      if (cs?.visibility === 'hidden') {
        const parentCs = container ? win.getComputedStyle(container) : null;
        const mesBtnsEl = el.closest?.('.mes_buttons') || null;
        const mesBtnsCs =
          mesBtnsEl && mesBtnsEl !== container ? win.getComputedStyle(mesBtnsEl) : null;
        const inheritedHidden =
          parentCs?.visibility === 'hidden' || mesBtnsCs?.visibility === 'hidden';
        if (!inheritedHidden) return false;
      }
    } catch {
      // ignore mock DOM
    }
  }
  return true;
}

function isMessageHiddenFromAi(mesEl) {
  return String(mesEl?.getAttribute?.('is_system') || '').trim().toLowerCase() === 'true';
}

function isSystemNoticeFloor(mesEl) {
  if (!mesEl) return true;
  if (mesEl.classList?.contains('smallSysMes')) return true;
  const chName = String(mesEl.getAttribute?.('ch_name') || '').trim();
  if (chName === 'SillyTavern System') return true;
  return false;
}

function isMessageEditing(mesEl, win) {
  if (!mesEl) return false;
  if (mesEl.querySelector?.('.edit_textarea')) return true;
  const editBtns = mesEl.querySelector?.('.mes_edit_buttons');
  if (editBtns) {
    const inlineDisplay = String(editBtns.style?.display || '').trim().toLowerCase();
    if (inlineDisplay === 'flex' || inlineDisplay === 'block') {
      return true;
    }
    // 只有当宿主显式设置非 none 的内联 display 时才进一步用 getComputedStyle 复核，避免对常态 500 楼逐一触发强制样式计算
    if (inlineDisplay && inlineDisplay !== 'none' && isNodeEffectivelyVisible(editBtns, win)) {
      return true;
    }
  }
  return false;
}

/**
 * 按酒馆原生绑定方式精准触发原生楼层按钮：
 * - `.mes_copy` / `.mes_prompt` 在酒馆中监听 `pointerup`（部分宿主或第三方插件也可能绑定原生 `addEventListener('pointerup')` 或 `click`）；
 * - 优先派发真实冒泡的 `PointerEvent('pointerup')`（真浏览器下会同时命中 jQuery 委托与原生 DOM 监听，且携带 `button: 0` 与 `originalEvent`），
 *   仅在无 `PointerEvent` 的环境回退 `jQuery.trigger('pointerup')` 或通用事件。
 */
export function triggerNativeFloorButton(targetEl, eventType = 'click', win = globalThis) {
  if (!targetEl) return false;
  const normalizedType = eventType === 'pointerup' ? 'pointerup' : 'click';
  if (normalizedType === 'pointerup') {
    const canDispatchNativePointer =
      typeof targetEl.dispatchEvent === 'function' &&
      typeof win?.PointerEvent === 'function' &&
      targetEl.isConnected !== false;
    if (canDispatchNativePointer) {
      try {
        targetEl.dispatchEvent(
          new win.PointerEvent('pointerup', {
            bubbles: true,
            cancelable: true,
            composed: true,
            button: 0,
            buttons: 0,
            isPrimary: true,
            pointerId: 1,
            pointerType: 'mouse',
          }),
        );
        return true;
      } catch {
        // fallback below
      }
    }
    if (typeof win?.$ === 'function') {
      try {
        win.$(targetEl).trigger('pointerup');
        return true;
      } catch {
        // fallback below
      }
    }
    const EvtCtor = win?.PointerEvent || win?.MouseEvent || win?.Event;
    if (typeof EvtCtor === 'function') {
      targetEl.dispatchEvent(new EvtCtor('pointerup', { bubbles: true, cancelable: true }));
      return true;
    }
    targetEl.click?.();
    return true;
  }
  if (typeof targetEl.click === 'function') {
    targetEl.click();
    return true;
  }
  const EvtCtor = win?.MouseEvent || win?.Event;
  if (typeof EvtCtor === 'function') {
    targetEl.dispatchEvent(new EvtCtor('click', { bubbles: true, cancelable: true }));
    return true;
  }
  return false;
}

/**
 * 读取楼层待复制的原始正文（优先与酒馆原生 `.mes_copy` 保持一致取 `chat[mesid].mes`，回退读取 `.mes_text`）。
 */
export function extractFloorCopyText(mesEl, getContext = null) {
  if (!mesEl) return '';
  const rawMesId = mesEl.getAttribute?.('mesid');
  if (rawMesId !== null && rawMesId !== undefined && String(rawMesId).trim() !== '') {
    const mesId = Number(rawMesId);
    const ctx = typeof getContext === 'function' ? getContext() : null;
    if (Number.isInteger(mesId) && mesId >= 0 && Array.isArray(ctx?.chat)) {
      const msg = ctx.chat[mesId];
      if (msg && typeof msg.mes === 'string') {
        return msg.mes;
      }
    }
  }
  const textNode = mesEl.querySelector?.('.mes_text');
  if (!textNode) return '';
  return String(textNode.innerText ?? textNode.textContent ?? '');
}

/**
 * 面向桌面浏览器、局域网非 HTTPS 与 TauriTavern (TT) 安卓 WebView 的双通道可靠复制：
 * - 先尝试 `navigator.clipboard.writeText`；
 * - 若 WebView / TT 权限拒绝或抛错（酒馆原生 `copyText` 在此处未做 catch 回退导致静默失败），
 *   立即无感回退到只读离屏 `<textarea>` + `setSelectionRange` + `document.execCommand('copy')`；
 * - 仅在确认写入成功时返回 `true`。
 */
export async function copyFloorTextReliably(
  text,
  { root = globalThis, doc = globalThis.document } = {},
) {
  const payload = String(text ?? '');
  if (!payload) return false;

  const clip = root?.navigator?.clipboard;
  if (clip && typeof clip.writeText === 'function') {
    try {
      await clip.writeText(payload);
      return true;
    } catch {
      // fall through to execCommand fallback (critical for TauriTavern / Android WebView)
    }
  }

  if (!doc?.createElement || !doc?.body) return false;
  let ta = null;
  try {
    const hostParent = doc.querySelector?.('dialog[open]:last-of-type') || doc.body;
    ta = doc.createElement('textarea');
    ta.value = payload;
    ta.setAttribute?.('readonly', '');
    ta.setAttribute?.('aria-hidden', 'true');
    if (ta.style) {
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      ta.style.opacity = '0';
      ta.style.fontSize = '16px';
      ta.style.pointerEvents = 'none';
    }
    hostParent.appendChild(ta);
    if (typeof ta.focus === 'function') {
      try {
        ta.focus({ preventScroll: true });
      } catch {
        ta.focus();
      }
    }
    ta.select?.();
    ta.setSelectionRange?.(0, payload.length);
    return Boolean(typeof doc.execCommand === 'function' && doc.execCommand('copy'));
  } catch {
    return false;
  } finally {
    ta?.remove?.();
  }
}

function extractThirdPartyFloorLabel(child) {
  let cleanLabel = String(
    child.getAttribute?.('title') ||
      child.getAttribute?.('aria-label') ||
      child.dataset?.tooltip ||
      child.getAttribute?.('data-tooltip') ||
      child.textContent ||
      child.dataset?.i18n ||
      child.getAttribute?.('data-i18n') ||
      '',
  )
    .replace(/\s+/g, ' ')
    .trim();
  if (cleanLabel.length > 14) {
    const stripped = cleanLabel.replace(/[（(][^）)]*[）)]\s*$/, '').trim();
    if (stripped.length >= 2) cleanLabel = stripped;
  }
  if (!cleanLabel && child.classList?.contains?.('bbi-tag-action')) {
    return '生成生图 tag';
  }
  return cleanLabel ? cleanLabel.slice(0, 18) : '扩展操作';
}

function resolveThirdPartyFloorIcon(child, label = '') {
  if (
    child?.classList?.contains?.('bbi-tag-action') ||
    child?.classList?.contains?.('fa-palette')
  ) {
    return 'palette';
  }
  if (
    child?.classList?.contains?.('fa-image') ||
    child?.classList?.contains?.('fa-images') ||
    /(?:生图|配图|插图|画图|image|draw)/i.test(String(label || ''))
  ) {
    return 'image';
  }
  return 'spark';
}

function isActionableDirectMesButton(child) {
  if (!child || !child.classList) return false;
  const tag = String(child.tagName || '').toUpperCase();
  if (tag === 'BUTTON' || tag === 'A') return true;
  if (String(child.getAttribute?.('role') || '').toLowerCase() === 'button') return true;
  if (
    child.classList.contains('mes_button') ||
    child.classList.contains('menu_button') ||
    child.classList.contains('bbi-tag-action')
  ) {
    return true;
  }
  const clsStr = String(child.className || '');
  if (/\bfa-(?:solid|regular|brands|light|thin|duotone)\b/.test(clsStr)) return true;
  if (
    child.getAttribute?.('title') ||
    child.getAttribute?.('aria-label') ||
    child.dataset?.tooltip ||
    child.getAttribute?.('data-tooltip')
  ) {
    return true;
  }
  return false;
}

/**
 * 探测当前楼层 `.extraMesButtons` 与 `.mes_buttons` 直系中由第三方扩展（如《柏宝绘》楼层生图）注入的自定义按钮：
 * - 自动排除酒馆已知原生按钮与伴侣自身节点，绝不重复也不吞掉外部扩展入口；
 * - 免疫美化主题对 `.mes_buttons` / `.extraMesButtons` 悬停前设置的继承 `visibility: hidden`，
 *   以及部分美化对 `.mes_buttons > .mes_button:not(.mes_edit, ...)` 的一刀切隐藏。
 */
export function discoverThirdPartyFloorButtons(mesEl, win = globalThis) {
  if (!mesEl) return [];
  const out = [];
  const seen = new Set();

  const collectFromContainer = (container, { isDirectMesButtons = false } = {}) => {
    if (!container) return;
    const children = container.children ? [...container.children] : [];
    for (const child of children) {
      if (!child || !child.classList || seen.has(child)) continue;
      const clsStr = String(child.className || '');
      if (/\bstm-[a-z0-9_-]+/i.test(clsStr)) continue;
      if (KNOWN_EXTRA_CLASSES.some(cls => child.classList.contains(cls))) continue;
      if (KNOWN_MES_BUTTON_CLASSES.some(cls => child.classList.contains(cls))) continue;

      if (isDirectMesButtons && !isActionableDirectMesButton(child)) continue;

      const hasExplicitLabel = Boolean(
        String(
          child.getAttribute?.('title') ||
            child.getAttribute?.('aria-label') ||
            child.dataset?.tooltip ||
            child.getAttribute?.('data-tooltip') ||
            '',
        ).trim(),
      );
      const visible = isFloorActionNodeVisible(child, container, win, {
        allowThemeHiddenDirectButton: Boolean(
          isDirectMesButtons &&
            hasExplicitLabel &&
            (child.classList.contains('mes_button') ||
              String(child.tagName || '').toUpperCase() === 'BUTTON' ||
              String(child.getAttribute?.('role') || '').toLowerCase() === 'button'),
        ),
      });
      if (!visible) continue;

      seen.add(child);
      const label = extractThirdPartyFloorLabel(child);
      const icon = resolveThirdPartyFloorIcon(child, label);
      out.push({ el: child, label, icon });
    }
  };

  collectFromContainer(mesEl.querySelector?.('.extraMesButtons'), { isDirectMesButtons: false });
  collectFromContainer(mesEl.querySelector?.('.mes_buttons'), { isDirectMesButtons: true });
  return out;
}

/**
 * 判断当前楼层是否支持通过楼底 `···` 菜单直接发起「重Roll此楼（另生成一条新分支）」：
 * 仅限最新一条非开场白 AI 回复（`last_mes` 且 `mesid > 0`、非用户楼、非系统楼）。
 */
export function canRerollFloor(mesEl, ctx = null) {
  if (!mesEl || isSystemNoticeFloor(mesEl)) return false;
  if (!mesEl.classList?.contains?.('last_mes')) return false;
  if (String(mesEl.getAttribute?.('is_user') || '').trim().toLowerCase() === 'true') {
    return false;
  }
  const rawMesId = mesEl.getAttribute?.('mesid') ?? mesEl.getAttribute?.('mesId');
  const mesId =
    rawMesId !== null && rawMesId !== undefined && String(rawMesId).trim() !== ''
      ? Number(rawMesId)
      : NaN;
  if (!Number.isInteger(mesId) || mesId <= 0) return false;
  const chat = Array.isArray(ctx?.chat) ? ctx.chat : null;
  if (chat) {
    const msg = chat[mesId];
    if (!msg || msg.is_user || msg.is_system) return false;
  }
  return true;
}

/**
 * 为最新一条 AI 回复直接发起一条新的重Roll 分支（保留现有回复绝不覆盖）：
 * - 即使当前正停留在历史分支（如 1/3）也能直达末尾新增第 4 条分支；
 * - 即使美化主题隐藏了原生 `>` 箭头或玩家关闭了右滑重Roll 手势依然 100% 可用。
 */
export function triggerFloorReroll(mesEl, { getContext = null, root = globalThis } = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  if (!canRerollFloor(mesEl, ctx)) return false;

  if (ctx?.swipe && typeof ctx.swipe.isAllowed === 'function' && !ctx.swipe.isAllowed()) {
    toastMessage('当前正在生成或暂不可重Roll，请稍后再试', 'info');
    return false;
  }

  const rawMesId = mesEl.getAttribute?.('mesid') ?? mesEl.getAttribute?.('mesId');
  const mesId = Number(rawMesId);
  const chat = Array.isArray(ctx?.chat) ? ctx.chat : null;
  const msg = chat && Number.isInteger(mesId) ? chat[mesId] : null;
  const swipesLen = Array.isArray(msg?.swipes) ? Math.max(1, msg.swipes.length) : 1;

  if (typeof ctx?.swipe?.to === 'function') {
    void ctx.swipe.to(null, 'right', {
      forceMesId: mesId,
      forceSwipeId: swipesLen,
    });
    return true;
  }
  if (typeof ctx?.swipe?.right === 'function') {
    void ctx.swipe.right();
    return true;
  }

  const rightBtn = mesEl.querySelector?.('.swipe_right') || null;
  if (rightBtn) {
    return triggerNativeFloorButton(rightBtn, 'click', root);
  }
  toastMessage('当前楼层暂未检测到酒馆重Roll 接口', 'warning');
  return false;
}

export function createFloorActions({
  root = globalThis,
  getContext = () => null,
  store,
  onOpenStateChange = null,
  onCollectStyledFloor = null,
} = {}) {
  let active = false;
  let observer = null;
  const observedChatContainers = new Set();
  let observedFloorSet = new WeakSet();
  const barRepositionGuard = new WeakMap();
  let syncRaf = 0;
  let fullScanNeeded = true;
  const dirtyFloors = new Set();
  let menuEl = null;
  let menuMesEl = null;
  let menuAnchorEl = null;
  let menuExtraOpen = false;
  let copyFlashTimers = new WeakMap();
  let docClickHandler = null;
  let keydownHandler = null;
  let scrollCloseHandler = null;
  let resizeCloseHandler = null;
  let lastFloorEnvSig = '';
  let lastKeepTopEdit = null;

  function computeFloorEnvSig(doc) {
    const themeVal = String(doc?.getElementById?.('themes')?.value || '').trim();
    const isNarrow = Number(root?.innerWidth || 1024) <= 768 ? 'm' : 'd';
    return `${themeVal}|${isNarrow}`;
  }

  function getDoc() {
    return root?.document || globalThis.document;
  }

  function el(tag, className = '', text = '') {
    const node = getDoc().createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function isMenuOpen() {
    return Boolean(menuEl && !menuEl.hidden && menuEl.isConnected);
  }

  function closeMenu() {
    const wasOpen = isMenuOpen();
    menuMesEl = null;
    menuAnchorEl = null;
    menuExtraOpen = false;
    if (menuEl) {
      menuEl.hidden = true;
      menuEl.replaceChildren();
    }
    if (wasOpen) {
      onOpenStateChange?.(false);
    }
  }

  async function triggerFloorPromptInspect(mesEl, fallbackPromptBtn = null) {
    const doc = getDoc();
    const btn = mesEl?.querySelector?.('.mes_prompt') || fallbackPromptBtn;
    const rawMesId = mesEl?.getAttribute?.('mesid') ?? mesEl?.getAttribute?.('mesId');
    const mesId = rawMesId !== null && rawMesId !== undefined && String(rawMesId).trim() !== ''
      ? Number(rawMesId)
      : NaN;

    const countOpenModals = () => {
      try {
        return (
          doc?.querySelectorAll?.(
            'dialog[open], .popup:not([hidden]), #rawPromptPopup, [role="dialog"]:not([hidden]):not(#stm-char-world-dock):not(#stm-preset-dock):not(#stm-api-dock)',
          )?.length || 0
        );
      } catch {
        return 0;
      }
    };
    const beforeModalCount = countOpenModals();

    const jq = root?.jQuery || root?.$;
    const docEvents =
      typeof jq?._data === 'function' && doc ? jq._data(doc, 'events') : null;
    const hasJqPromptPointerUp = Boolean(
      Array.isArray(docEvents?.pointerup) &&
        docEvents.pointerup.some(
          h => typeof h?.selector === 'string' && h.selector.includes('.mes_prompt'),
        ),
    );

    // 1. 还原真实点击全链路：pointerdown -> pointerup -> click
    //    - 原生酒馆通过冒泡 pointerup 命中 $(document).on('pointerup', '.mes_prompt', ...)，且 .mes_prompt 无 click 监听不会双弹窗；
    //    - TauriTavern / 原生 addEventListener / 第三方提示词查看插件监听 pointerdown+pointerup 或 click 时也能 100% 触发。
    if (btn) {
      if (typeof btn.dispatchEvent === 'function' && typeof root?.PointerEvent === 'function') {
        try {
          btn.dispatchEvent(
            new root.PointerEvent('pointerdown', {
              bubbles: true,
              cancelable: true,
              composed: true,
              button: 0,
              buttons: 1,
              isPrimary: true,
              pointerId: 1,
              pointerType: 'mouse',
            }),
          );
        } catch {
          // ignore
        }
      }
      triggerNativeFloorButton(btn, 'pointerup', root);
      triggerNativeFloorButton(btn, 'click', root);
    }

    // 2. 兜底直调官方 /script.js 导出的 promptItemize(itemizedPrompts, mesId)：
    //    仅当上述原生事件链未拉起任何弹窗时触发，兼容 jQuery 委托缺失、隐藏容器拦截或 mesId 字符串严格比较失配。
    if (!Number.isInteger(mesId) || mesId < 0) return;
    const waitMs = hasJqPromptPointerUp ? 420 : 120;
    await new Promise(resolve => setTimeout(resolve, waitMs));
    if (countOpenModals() > beforeModalCount) return;

    try {
      const coreMod = await primeHostCoreModule({ doc });
      const prompts = coreMod?.itemizedPrompts;
      if (typeof coreMod?.promptItemize === 'function' && Array.isArray(prompts) && prompts.length > 0) {
        const matched = prompts.find(x => Number(x?.mesId) === mesId);
        if (matched) {
          if (typeof matched.mesId !== 'number') {
            matched.mesId = mesId;
          }
          if (countOpenModals() <= beforeModalCount) {
            await coreMod.promptItemize(prompts, mesId);
          }
        }
      }
    } catch {
      // ignore fallback failure
    }
  }

  async function triggerFloorDelete(mesEl) {
    if (!mesEl) return;
    const mesIdAttr = mesEl.getAttribute?.('mesid');
    const mesId = Number(mesIdAttr);
    const ctx = getContext?.();
    const doc = getDoc();

    // 优先走酒馆官方 script.js 导出的 deleteMessage（带官方确认弹窗，不闪烁编辑框）
    if (Number.isInteger(mesId) && mesId >= 0) {
      try {
        const coreMod = await primeHostCoreModule({ doc });
        if (typeof coreMod?.deleteMessage === 'function') {
          const chatArr = Array.isArray(ctx?.chat) ? ctx.chat : [];
          const message = chatArr[mesId];
          const swipesArray = Array.isArray(message?.swipes) ? message.swipes : [];
          const selectedSwipe = message?.swipe_id ?? undefined;
          const confirmEnabled = ctx?.powerUserSettings?.confirm_message_delete !== false;
          const canDeleteSwipe =
            confirmEnabled &&
            message &&
            !message.is_user &&
            swipesArray.length > 1 &&
            mesId === chatArr.length - 1 &&
            selectedSwipe !== undefined;
          await coreMod.deleteMessage(
            mesId,
            canDeleteSwipe ? selectedSwipe : undefined,
            confirmEnabled,
          );
          return;
        }
      } catch {
        // 回退点击原生按钮
      }
    }

    // 兜底：若当前已在编辑态直接点 .mes_edit_delete，否则轻点 .mes_edit 后再触发 .mes_edit_delete
    const directDel = mesEl.querySelector?.('.mes_edit_delete');
    if (isMessageEditing(mesEl, root)) {
      triggerNativeFloorButton(directDel, 'click', root);
      return;
    }
    const editBtn = mesEl.querySelector?.('.mes_edit');
    if (editBtn) {
      triggerNativeFloorButton(editBtn, 'click', root);
      setTimeout(() => {
        const delAfter = mesEl.querySelector?.('.mes_edit_delete');
        triggerNativeFloorButton(delAfter, 'click', root);
      }, 24);
    }
  }

  function positionMenu() {
    if (!menuEl || menuEl.hidden || !menuAnchorEl) return;
    const vw = root?.innerWidth || 390;
    const vh = root?.innerHeight || 780;
    const pad = 10;

    const anchorRect =
      typeof menuAnchorEl.getBoundingClientRect === 'function'
        ? menuAnchorEl.getBoundingClientRect()
        : { left: 100, right: 130, top: 200, bottom: 230 };
    const menuRect =
      typeof menuEl.getBoundingClientRect === 'function'
        ? menuEl.getBoundingClientRect()
        : { width: 230, height: 240 };

    const mw = menuRect.width || 232;
    const mh = menuRect.height || 240;

    // 优先贴按钮右缘左对齐（防止顶出右侧屏幕）
    let left = anchorRect.right - mw;
    if (left < pad) left = Math.max(pad, anchorRect.left);
    if (left + mw > vw - pad) left = Math.max(pad, vw - mw - pad);

    // 优先向下展开，下方空间不足时优雅向上翻转
    const spaceBelow = vh - anchorRect.bottom - pad;
    const spaceAbove = anchorRect.top - pad;
    let top = anchorRect.bottom + 6;
    if (spaceBelow < mh && spaceAbove > spaceBelow) {
      top = Math.max(pad, anchorRect.top - mh - 6);
    } else if (top + mh > vh - pad) {
      top = Math.max(pad, vh - mh - pad);
    }

    menuEl.style.left = `${Math.round(left)}px`;
    menuEl.style.top = `${Math.round(top)}px`;
  }

  function renderMenuContents() {
    if (!menuEl || !menuMesEl) return;
    const doc = getDoc();
    const mesEl = menuMesEl;
    menuEl.replaceChildren();

    const hiddenFromAi = isMessageHiddenFromAi(mesEl);
    const ctx = getContext?.() || null;
    const extraBox = mesEl.querySelector?.('.extraMesButtons') || null;
    const canReroll = canRerollFloor(mesEl, ctx);
    const nativeBranch = mesEl.querySelector?.('.mes_create_branch');
    const nativeBookmarkCreate = mesEl.querySelector?.('.mes_create_bookmark');
    const nativeBookmarkOpen = mesEl.querySelector?.('.mes_bookmark');
    const hasBookmark = Boolean(
      nativeBookmarkOpen && isNodeEffectivelyVisible(nativeBookmarkOpen, root),
    );
    const nativeHide = mesEl.querySelector?.('.mes_hide');
    const nativeUnhide = mesEl.querySelector?.('.mes_unhide');
    const nativePrompt = mesEl.querySelector?.('.mes_prompt');
    const hasPrompt = Boolean(
      nativePrompt && isFloorActionNodeVisible(nativePrompt, extraBox, root),
    );
    const nativeSwipePicker = mesEl.querySelector?.('.mes_swipe_picker');
    const hasSwipePicker = Boolean(
      nativeSwipePicker && isFloorActionNodeVisible(nativeSwipePicker, extraBox, root),
    );

    const makeMenuItem = ({
      icon,
      label,
      sub = '',
      danger = false,
      actionKey = '',
      onClick,
    }) => {
      const btn = el(
        'button',
        `stm-floor-menu-item${danger ? ' is-danger' : ''}${sub ? ' has-sub' : ''}`,
      );
      btn.type = 'button';
      btn.setAttribute('role', 'menuitem');
      if (actionKey) btn.dataset.floorAction = actionKey;
      btn.append(createIconNode(doc, icon, 'stm-floor-menu-icon'));
      const copyWrap = el('span', 'stm-floor-menu-copy');
      copyWrap.append(el('span', 'stm-floor-menu-label', label));
      if (sub) {
        copyWrap.append(el('span', 'stm-floor-menu-sub', sub));
      }
      btn.append(copyWrap);
      btn.addEventListener('click', evt => {
        evt.preventDefault();
        evt.stopPropagation();
        const targetMes = mesEl;
        closeMenu();
        onClick?.(targetMes);
      });
      return btn;
    };

    const primaryList = el('div', 'stm-floor-menu-group');

    if (canReroll) {
      primaryList.append(
        makeMenuItem({
          icon: 'refresh',
          label: '重Roll此楼',
          sub: '保留当前回复，另生成一条新分支',
          actionKey: 'reroll',
          onClick: targetMes => {
            triggerFloorReroll(targetMes, { getContext, root });
          },
        }),
      );
    }

    if (nativeBranch) {
      primaryList.append(
        makeMenuItem({
          icon: 'branch',
          label: '开新分支',
          sub: '将此楼及之前内容另建新存档',
          actionKey: 'branch',
          onClick: () => triggerNativeFloorButton(nativeBranch, 'click', root),
        }),
      );
    }

    if (hasBookmark && nativeBookmarkOpen) {
      primaryList.append(
        makeMenuItem({
          icon: 'flag',
          label: '打开已存快照',
          sub: '跳转到此楼之前保存的检查点',
          actionKey: 'open_bookmark',
          onClick: () => triggerNativeFloorButton(nativeBookmarkOpen, 'click', root),
        }),
      );
    } else if (nativeBookmarkCreate) {
      primaryList.append(
        makeMenuItem({
          icon: 'flag',
          label: '保存此楼',
          sub: '原地留个检查点，不离开当前对话',
          actionKey: 'bookmark',
          onClick: () => triggerNativeFloorButton(nativeBookmarkCreate, 'click', root),
        }),
      );
    }

    if (typeof onCollectStyledFloor === 'function') {
      primaryList.append(
        makeMenuItem({
          icon: 'star',
          label: '带美化收藏此楼',
          sub: '留存当前美化排版与状态栏样式，换卡换主题也能重温',
          actionKey: 'collect_styled',
          onClick: targetMes => {
            void onCollectStyledFloor(targetMes);
          },
        }),
      );
    }

    if (hiddenFromAi ? nativeUnhide : nativeHide) {
      primaryList.append(
        makeMenuItem({
          icon: hiddenFromAi ? 'eye' : 'eyeoff',
          label: hiddenFromAi ? '恢复对 AI 可见' : '对 AI 隐藏',
          actionKey: hiddenFromAi ? 'unhide' : 'hide',
          onClick: () =>
            triggerNativeFloorButton(hiddenFromAi ? nativeUnhide : nativeHide, 'click', root),
        }),
      );
    }

    if (hasPrompt) {
      primaryList.append(
        makeMenuItem({
          icon: 'search',
          label: '查看提示词',
          actionKey: 'prompt',
          onClick: targetMes => {
            void triggerFloorPromptInspect(targetMes, nativePrompt);
          },
        }),
      );
    }

    if (hasSwipePicker) {
      primaryList.append(
        makeMenuItem({
          icon: 'layers',
          label: '重Roll列表',
          actionKey: 'swipe_picker',
          onClick: () => triggerNativeFloorButton(nativeSwipePicker, 'click', root),
        }),
      );
    }

    // 透传外部第三方扩展往 .extraMesButtons / .mes_buttons 注入的自定义按钮（如《柏宝绘》楼层生图）
    const thirdPartyButtons = discoverThirdPartyFloorButtons(mesEl, root);
    for (const extItem of thirdPartyButtons) {
      primaryList.append(
        makeMenuItem({
          icon: extItem.icon || 'spark',
          label: extItem.label,
          actionKey: 'third_party',
          onClick: () => triggerNativeFloorButton(extItem.el, 'click', root),
        }),
      );
    }

    menuEl.append(primaryList);

    // 危险操作独立分隔区：删除
    menuEl.append(el('div', 'stm-floor-menu-divider'));
    const dangerGroup = el('div', 'stm-floor-menu-group');
    dangerGroup.append(
      makeMenuItem({
        icon: 'trash',
        label: '删除',
        danger: true,
        actionKey: 'delete',
        onClick: targetMes => {
          void triggerFloorDelete(targetMes);
        },
      }),
    );
    menuEl.append(dangerGroup);

    // 原生低频老功能（附文件 / 翻译 / 生图 / 朗读）默认收起，点一下展开照常用
    const availableLowFreq = LOW_FREQ_NATIVE_DEFS.map(def => ({
      ...def,
      node: mesEl.querySelector?.(def.selector) || null,
    })).filter(item => item.node && isFloorActionNodeVisible(item.node, extraBox, root));

    if (availableLowFreq.length > 0) {
      menuEl.append(el('div', 'stm-floor-menu-divider'));
      const moreToggle = el(
        'button',
        `stm-floor-menu-more-toggle${menuExtraOpen ? ' is-open' : ''}`,
      );
      moreToggle.type = 'button';
      moreToggle.append(
        el('span', '', '更多原版'),
        createIconNode(doc, menuExtraOpen ? 'chevronup' : 'chevron', 'stm-floor-menu-chevron'),
      );
      moreToggle.addEventListener('click', evt => {
        evt.preventDefault();
        evt.stopPropagation();
        menuExtraOpen = !menuExtraOpen;
        renderMenuContents();
        positionMenu();
      });
      menuEl.append(moreToggle);

      if (menuExtraOpen) {
        const chipRow = el('div', 'stm-floor-menu-lowfreq-row');
        for (const item of availableLowFreq) {
          const chip = el('button', 'stm-floor-menu-chip');
          chip.type = 'button';
          chip.dataset.floorLowfreq = item.label;
          chip.append(
            createIconNode(doc, item.icon, 'stm-floor-chip-icon'),
            el('span', '', item.label),
          );
          chip.addEventListener('click', evt => {
            evt.preventDefault();
            evt.stopPropagation();
            closeMenu();
            triggerNativeFloorButton(item.node, item.eventType, root);
          });
          chipRow.append(chip);
        }
        menuEl.append(chipRow);
      }
    }
  }

  function openMenuForFloor(mesEl, anchorBtn) {
    const doc = getDoc();
    if (!doc || !mesEl || !anchorBtn) return;

    // 再点同一颗「···」即收起
    if (isMenuOpen() && menuMesEl === mesEl && menuAnchorEl === anchorBtn) {
      closeMenu();
      return;
    }

    if (!menuEl || !menuEl.isConnected) {
      menuEl = doc.getElementById('stm-floor-menu') || el('div', 'stm-floor-menu');
      menuEl.id = 'stm-floor-menu';
      menuEl.setAttribute('role', 'menu');
      doc.body.append(menuEl);
    }

    menuMesEl = mesEl;
    menuAnchorEl = anchorBtn;
    menuExtraOpen = false;
    renderMenuContents();
    menuEl.hidden = false;
    positionMenu();
    onOpenStateChange?.(true);
  }

  function findDirectChildByClass(parent, cls) {
    if (!parent?.children) return null;
    for (const child of parent.children) {
      if (child?.classList?.contains(cls)) return child;
    }
    return null;
  }

  function canRepositionFloorBar(mesEl) {
    if (!mesEl) return true;
    const now = Date.now();
    let rec = barRepositionGuard.get(mesEl);
    if (rec && rec.lockedUntil > now) {
      return false;
    }
    if (!rec || now - rec.windowStart > 2000) {
      rec = { windowStart: now, count: 1, lockedUntil: 0 };
      barRepositionGuard.set(mesEl, rec);
      return true;
    }
    rec.count += 1;
    if (rec.count > 3) {
      rec.lockedUntil = now + 15000;
      return false;
    }
    return true;
  }

  function probeFloorReadState(mesEl, { recheckSubgrid = false } = {}) {
    if (!mesEl || isSystemNoticeFloor(mesEl)) return null;
    const mesBlock =
      findDirectChildByClass(mesEl, 'mes_block') || mesEl.querySelector?.('.mes_block');
    if (!mesBlock) return null;

    const editing = isMessageEditing(mesEl, root);
    const hiddenFromAi = isMessageHiddenFromAi(mesEl);
    const nativeBookmarkOpen = mesEl.querySelector?.('.mes_bookmark');
    const hasBookmark = Boolean(
      nativeBookmarkOpen && isNodeEffectivelyVisible(nativeBookmarkOpen, root),
    );
    const bar = findDirectChildByClass(mesBlock, 'stm-floor-bar');

    // 兼容《观月札记》首楼 / 每楼封面 7 行 subgrid 及原生右下角悬浮翻页块 (.swipeRightBlock) 避让：
    // 仅在首次挂载楼底条或显式 refresh 时集中于纯读阶段探测一次，杜绝读写交替同步重排
    const shouldApplySubgridProbe = Boolean((!bar || recheckSubgrid) && typeof root?.getComputedStyle === 'function');
    let isNineRowSubgrid = false;
    let isSwipeOverlay = false;
    if (shouldApplySubgridProbe) {
      try {
        const blockCs = root.getComputedStyle(mesBlock);
        const mesCs = root.getComputedStyle(mesEl);
        const footerRow = String(mesCs?.getPropertyValue?.('--nt-footer-row') || '').trim();
        const alreadyMarked = mesEl.dataset?.stmSubgridFloor === '1';
        if (blockCs?.display === 'grid' && (footerRow === '9' || (alreadyMarked && footerRow === '10'))) {
          isNineRowSubgrid = true;
        }
        const swipeRightEl = mesEl.querySelector?.('.swipeRightBlock') || null;
        if (swipeRightEl) {
          const swipeCs = root.getComputedStyle(swipeRightEl);
          if (
            swipeCs &&
            (swipeCs.position === 'absolute' || swipeCs.position === 'fixed') &&
            swipeCs.display !== 'none'
          ) {
            isSwipeOverlay = true;
          }
        }
      } catch {
        // ignore mock DOM
      }
    }

    return {
      mesEl,
      mesBlock,
      bar,
      editing,
      hiddenFromAi,
      hasBookmark,
      shouldApplySubgridProbe,
      isNineRowSubgrid,
      isSwipeOverlay,
    };
  }

  function syncFloorTopEditIcon(mesEl, keepTopEdit, doc) {
    const nativeEdit = mesEl?.querySelector?.('.mes_edit');
    if (!nativeEdit) return;
    if (nativeEdit.parentNode?.classList && !nativeEdit.parentNode.classList.contains('mes_buttons')) {
      return;
    }
    const existingSvg = nativeEdit.querySelector?.('.stm-floor-top-edit-svg') || null;
    if (!keepTopEdit) {
      if (existingSvg) existingSvg.remove();
      if (nativeEdit.classList?.contains?.('stm-unified-edit-icon')) {
        nativeEdit.classList.remove('stm-unified-edit-icon');
      }
      return;
    }
    if (existingSvg) {
      if (!nativeEdit.classList?.contains?.('stm-unified-edit-icon')) {
        nativeEdit.classList?.add?.('stm-unified-edit-icon');
      }
      return;
    }
    // 仅接管酒馆标准纯字体图标 .mes_edit（不含自定义子元素或文字），避免覆盖主题定制图标
    const hasOtherChildren = Boolean(nativeEdit.children && nativeEdit.children.length > 0);
    const hasText = Boolean(String(nativeEdit.textContent || '').trim());
    if (hasOtherChildren || hasText) return;
    const iconWrap = createIconNode(doc, 'edit', 'stm-floor-svg stm-floor-top-edit-svg');
    nativeEdit.append(iconWrap);
    nativeEdit.classList?.add?.('stm-unified-edit-icon');
  }

  function applyFloorWritePlan(plan) {
    if (!plan) return;
    const {
      mesEl,
      mesBlock,
      editing,
      hiddenFromAi,
      hasBookmark,
      shouldApplySubgridProbe,
      isNineRowSubgrid,
      isSwipeOverlay,
    } = plan;
    let bar = plan.bar;
    const doc = getDoc();
    syncFloorTopEditIcon(mesEl, Boolean(store?.get?.()?.floorKeepTopEdit), doc);

    if (shouldApplySubgridProbe) {
      if (isNineRowSubgrid) {
        if (mesEl.dataset) {
          if (mesEl.dataset.stmSubgridFloor !== '1') mesEl.dataset.stmSubgridFloor = '1';
        } else if (mesEl.getAttribute?.('data-stm-subgrid-floor') !== '1') {
          mesEl.setAttribute?.('data-stm-subgrid-floor', '1');
        }
      } else if (mesEl.dataset?.stmSubgridFloor === '1') {
        delete mesEl.dataset.stmSubgridFloor;
      } else if (mesEl.getAttribute?.('data-stm-subgrid-floor') === '1') {
        mesEl.removeAttribute?.('data-stm-subgrid-floor');
      }

      if (isSwipeOverlay) {
        if (mesEl.dataset) {
          if (mesEl.dataset.stmSwipeOverlay !== '1') mesEl.dataset.stmSwipeOverlay = '1';
        } else if (mesEl.getAttribute?.('data-stm-swipe-overlay') !== '1') {
          mesEl.setAttribute?.('data-stm-swipe-overlay', '1');
        }
      } else if (mesEl.dataset?.stmSwipeOverlay === '1') {
        delete mesEl.dataset.stmSwipeOverlay;
      } else if (mesEl.getAttribute?.('data-stm-swipe-overlay') === '1') {
        mesEl.removeAttribute?.('data-stm-swipe-overlay');
      }
    }

    if (!bar) {
      bar = el('div', 'stm-floor-bar');

      const statusWrap = el('div', 'stm-floor-status');
      const actionsWrap = el('div', 'stm-floor-btns');

      const moreBtn = el('button', 'stm-floor-btn stm-floor-more-btn');
      moreBtn.type = 'button';
      moreBtn.title = '更多操作';
      moreBtn.setAttribute('aria-label', '更多操作');
      moreBtn.append(createIconNode(doc, 'more', 'stm-floor-svg'));
      moreBtn.addEventListener('click', evt => {
        evt.preventDefault();
        evt.stopPropagation();
        openMenuForFloor(mesEl, moreBtn);
      });

      const copyBtn = el('button', 'stm-floor-btn stm-floor-copy-btn');
      copyBtn.type = 'button';
      copyBtn.title = '复制';
      copyBtn.setAttribute('aria-label', '复制正文');
      copyBtn.append(createIconNode(doc, 'copy', 'stm-floor-svg'));
      copyBtn.addEventListener('click', evt => {
        evt.preventDefault();
        evt.stopPropagation();
        closeMenu();

        const flashCopied = () => {
          const prevTimer = copyFlashTimers.get(copyBtn);
          if (prevTimer) clearTimeout(prevTimer);
          copyBtn.classList.add('is-copied');
          copyBtn.replaceChildren(createIconNode(doc, 'check', 'stm-floor-svg'));
          const tid = setTimeout(() => {
            copyBtn.classList.remove('is-copied');
            copyBtn.replaceChildren(createIconNode(doc, 'copy', 'stm-floor-svg'));
            copyFlashTimers.delete(copyBtn);
          }, 1100);
          copyFlashTimers.set(copyBtn, tid);
        };

        const rawText = extractFloorCopyText(mesEl, getContext);
        const canDirectCopy =
          Boolean(rawText) &&
          (typeof root?.navigator?.clipboard?.writeText === 'function' ||
            typeof doc?.execCommand === 'function');

        if (!canDirectCopy) {
          const nativeCopy = mesEl.querySelector?.('.mes_copy');
          if (nativeCopy && triggerNativeFloorButton(nativeCopy, 'pointerup', root)) {
            flashCopied();
          } else {
            toastMessage('当前楼层没有可复制的正文内容', 'info');
          }
          return;
        }

        void copyFloorTextReliably(rawText, { root, doc }).then(copied => {
          if (copied) {
            flashCopied();
            return;
          }
          toastMessage('当前环境禁止自动写入剪贴板，请长按正文手动复制', 'warning');
        });
      });

      const editBtn = el('button', 'stm-floor-btn stm-floor-edit-btn');
      editBtn.type = 'button';
      editBtn.title = '编辑';
      editBtn.setAttribute('aria-label', '编辑正文');
      editBtn.append(createIconNode(doc, 'edit', 'stm-floor-svg'));
      editBtn.addEventListener('click', evt => {
        evt.preventDefault();
        evt.stopPropagation();
        closeMenu();
        const curDoc = getDoc();
        const mesIdAttr = mesEl?.getAttribute?.('mesid');
        const liveMes =
          evt.currentTarget?.closest?.('.mes') ||
          (mesEl?.isConnected !== false ? mesEl : null) ||
          (mesIdAttr !== null && mesIdAttr !== undefined
            ? curDoc?.querySelector?.(`#chat .mes[mesid="${mesIdAttr}"]`)
            : null) ||
          mesEl;
        if (liveMes) {
          liveMes.classList?.remove?.('stm-mes-hibernate');
          if (liveMes.dataset?.stmOffscreen) {
            delete liveMes.dataset.stmOffscreen;
          }
        }
        const nativeEdit = liveMes?.querySelector?.('.mes_edit');
        if (!nativeEdit) return;
        triggerNativeFloorButton(nativeEdit, 'click', root);
        // 兜底：部分移动端 WebView / 虚拟列表在楼层跳转后，对 display:none 节点调原生 .click() 可能被吞掉；
        // 若下一帧未进入编辑态且存在 jQuery，再补一次 jQuery 委托点击（绝不重复触发）
        const jq = root?.$ || root?.jQuery || globalThis.$ || globalThis.jQuery;
        if (typeof jq === 'function') {
          setTimeout(() => {
            if (!liveMes || liveMes.isConnected === false) return;
            if (!isFloorEditing(liveMes)) {
              try {
                jq(nativeEdit).trigger('click');
              } catch {
                // ignore
              }
              scheduleSync(liveMes);
            }
          }, 32);
        }
        scheduleSync(liveMes);
      });

      actionsWrap.append(moreBtn, copyBtn, editBtn);
      bar.append(statusWrap, actionsWrap);
      mesBlock.append(bar);
    }

    // 同步轻状态小徽标（仅当该楼已隐藏或已有检查点快照时显示）
    const statusWrap = bar.querySelector?.('.stm-floor-status');
    if (statusWrap) {
      const nextSig = `${hiddenFromAi ? 'H' : ''}|${hasBookmark ? 'B' : ''}`;
      if (statusWrap.dataset.sig !== nextSig) {
        statusWrap.dataset.sig = nextSig;
        statusWrap.replaceChildren();
        if (hiddenFromAi) {
          const hideTag = el('button', 'stm-floor-pill', '已对 AI 隐藏');
          hideTag.type = 'button';
          hideTag.title = '点击恢复对 AI 可见';
          hideTag.addEventListener('click', evt => {
            evt.preventDefault();
            evt.stopPropagation();
            triggerNativeFloorButton(mesEl.querySelector?.('.mes_unhide'), 'click', root);
          });
          statusWrap.append(hideTag);
        }
        if (hasBookmark) {
          const bmTag = el('button', 'stm-floor-pill is-flag');
          bmTag.type = 'button';
          bmTag.title = '点击打开已保存的检查点快照';
          bmTag.append(
            createIconNode(doc, 'flag', 'stm-floor-pill-svg'),
            el('span', '', '已保存'),
          );
          bmTag.addEventListener('click', evt => {
            evt.preventDefault();
            evt.stopPropagation();
            triggerNativeFloorButton(mesEl.querySelector?.('.mes_bookmark'), 'click', root);
          });
          statusWrap.append(bmTag);
        }
      }
    }

    bar.hidden = editing;

    if (!editing) {
      // 若第三方生图/语音/媒体插件异步往 .mes_block 末尾追加了新节点，确保 .stm-floor-bar 始终贴在正文与媒体最底部
      // 同时内建 2 秒内最多重排 3 次的防乒乓熔断，防止与抢占 .mes_block 末位的第三方脚本陷入 60fps 互抢循环
      const lastEl = mesBlock.lastElementChild;
      const trailingEditBar =
        lastEl && lastEl.classList?.contains?.('stm-floor-edit-bar') ? lastEl : null;
      const expectedPrev = trailingEditBar ? trailingEditBar.previousElementSibling : lastEl;
      if (expectedPrev !== bar && canRepositionFloorBar(mesEl)) {
        if (trailingEditBar) {
          mesBlock.insertBefore(bar, trailingEditBar);
        } else {
          mesBlock.append(bar);
        }
      }
    }

    // 2. 编辑态底部顺手操作栏（删除 ··· | 取消 [✓ 保存]），彻底免去长段滚回楼顶点勾勾的麻烦
    let editBar = findDirectChildByClass(mesBlock, 'stm-floor-edit-bar');
    if (editing) {
      if (!editBar) {
        editBar = el('div', 'stm-floor-edit-bar');
        let rareOpen = false;

        const leftGroup = el('div', 'stm-floor-edit-left');
        const delBtn = el('button', 'stm-floor-edit-btn-item is-danger');
        delBtn.type = 'button';
        delBtn.append(
          createIconNode(doc, 'trash', 'stm-floor-edit-svg'),
          el('span', '', '删除'),
        );
        delBtn.addEventListener('click', evt => {
          evt.preventDefault();
          evt.stopPropagation();
          triggerNativeFloorButton(mesEl.querySelector?.('.mes_edit_delete'), 'click', root);
        });

        const rareToggleBtn = el('button', 'stm-floor-edit-btn-item stm-floor-edit-rare-toggle');
        rareToggleBtn.type = 'button';
        rareToggleBtn.title = '更多原版编辑项（加思考块 / 移动楼层）';
        rareToggleBtn.setAttribute('aria-label', '更多原版编辑项');
        rareToggleBtn.append(createIconNode(doc, 'more', 'stm-floor-edit-svg'));

        const rareStrip = el('div', 'stm-floor-edit-rare-strip');
        rareStrip.hidden = true;
        for (const [sel, label, iconName] of [
          ['.mes_edit_add_reasoning', '加思考块', 'spark'],
          ['.mes_edit_up', '上移', 'arrowup'],
          ['.mes_edit_down', '下移', 'arrowdown'],
        ]) {
          const rBtn = el('button', 'stm-floor-edit-rare-chip');
          rBtn.type = 'button';
          rBtn.append(
            createIconNode(doc, iconName, 'stm-floor-chip-icon'),
            el('span', '', label),
          );
          rBtn.addEventListener('click', evt => {
            evt.preventDefault();
            evt.stopPropagation();
            triggerNativeFloorButton(mesEl.querySelector?.(sel), 'click', root);
          });
          rareStrip.append(rBtn);
        }

        rareToggleBtn.addEventListener('click', evt => {
          evt.preventDefault();
          evt.stopPropagation();
          rareOpen = !rareOpen;
          rareStrip.hidden = !rareOpen;
          rareToggleBtn.classList.toggle('is-active', rareOpen);
        });

        leftGroup.append(delBtn, rareToggleBtn);

        const rightGroup = el('div', 'stm-floor-edit-right');
        const cancelBtn = el('button', 'stm-floor-edit-btn-item stm-floor-edit-cancel', '取消');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', evt => {
          evt.preventDefault();
          evt.stopPropagation();
          triggerNativeFloorButton(mesEl.querySelector?.('.mes_edit_cancel'), 'click', root);
          scheduleSync(mesEl);
        });

        const saveBtn = el('button', 'stm-floor-edit-btn-item stm-floor-edit-save');
        saveBtn.type = 'button';
        saveBtn.append(
          createIconNode(doc, 'check', 'stm-floor-edit-svg'),
          el('span', '', '保存'),
        );
        saveBtn.addEventListener('click', evt => {
          evt.preventDefault();
          evt.stopPropagation();
          triggerNativeFloorButton(mesEl.querySelector?.('.mes_edit_done'), 'click', root);
          scheduleSync(mesEl);
        });

        rightGroup.append(cancelBtn, saveBtn);

        const mainRow = el('div', 'stm-floor-edit-main');
        mainRow.append(leftGroup, rightGroup);
        editBar.append(mainRow, rareStrip);
        mesBlock.append(editBar);
      }
      editBar.hidden = false;
      // 确保编辑栏始终处于 .mes_block 最底部（紧贴 textarea 下方）
      if (mesBlock.lastElementChild !== editBar) {
        mesBlock.append(editBar);
      }
    } else if (editBar) {
      editBar.hidden = true;
    }

    observeFloorShallow(mesEl, mesBlock);
  }

  function observeChatContainerShallow(container) {
    if (!container || !observer || observedChatContainers.has(container)) return;
    try {
      observer.observe(container, { childList: true });
      observedChatContainers.add(container);
    } catch {
      // ignore mock DOM
    }
  }

  function observeFloorShallow(mesEl, mesBlock) {
    if (!mesEl || !observer || observedFloorSet.has(mesEl)) return;
    observedFloorSet.add(mesEl);
    try {
      observer.observe(mesEl, {
        attributes: true,
        attributeFilter: ['is_system'],
      });
      if (mesBlock) {
        observer.observe(mesBlock, { childList: true });
      }
      const editBtns = mesEl.querySelector?.('.mes_edit_buttons');
      if (editBtns) {
        observer.observe(editBtns, {
          attributes: true,
          attributeFilter: ['style', 'class'],
        });
      }
      const bmEl = mesEl.querySelector?.('.mes_bookmark');
      if (bmEl) {
        observer.observe(bmEl, {
          attributes: true,
          attributeFilter: ['style', 'class'],
        });
      }
    } catch {
      // ignore mock DOM
    }
  }

  function collectFloorsFromChatShallow(chatEl) {
    const floors = [];
    const wrappers = [];
    if (!chatEl?.children) return { floors, wrappers };

    for (const child of Array.from(chatEl.children)) {
      if (!child?.classList) continue;
      if (child.classList.contains('mes')) {
        floors.push(child);
        continue;
      }
      // 兼容 TauriTavern ChatSurface 虚拟化外包容器（仅浅探最多 2 层，绝不向巨型脚本节点做全子树 querySelectorAll）
      if (child.children?.length > 0 && !child.classList.contains('mes_text')) {
        let foundInChild = false;
        for (const sub of Array.from(child.children)) {
          if (sub?.classList?.contains?.('mes')) {
            floors.push(sub);
            foundInChild = true;
          } else if (sub?.children?.length > 0 && !sub.classList?.contains?.('mes_text')) {
            let foundInSub = false;
            for (const leaf of Array.from(sub.children)) {
              if (leaf?.classList?.contains?.('mes')) {
                floors.push(leaf);
                foundInSub = true;
              }
            }
            if (foundInSub) wrappers.push(sub);
          }
        }
        if (foundInChild) wrappers.push(child);
      }
    }
    return { floors, wrappers };
  }

  function syncAllFloorsNow() {
    syncRaf = 0;
    const doc = getDoc();
    if (!doc) return;
    const current = store?.get?.();
    const shouldEnable = Boolean(
      current?.shellEnabled && current?.floorActionsBottom !== false,
    );

    if (!shouldEnable) {
      teardownActiveDom();
      return;
    }

    if (!active) {
      active = true;
      fullScanNeeded = true;
      doc.body?.classList?.add(BODY_ACTIVE_CLASS);
      ensureListenersAndObserver();
    }
    doc.body?.classList?.toggle('stm-floor-keep-top-edit', Boolean(current?.floorKeepTopEdit));

    const chatEl = doc.getElementById('chat');
    if (!chatEl) return;

    if (fullScanNeeded) {
      fullScanNeeded = false;
      dirtyFloors.clear();
      // 切卡/全扫时释放旧对话残留的底层观测槽，防止 iOS WKWebView 长期切卡后在内部观测表堆积离屏楼层引用
      if (observer) {
        observer.disconnect();
        observedChatContainers.clear();
        observedFloorSet = new WeakSet();
        observeChatContainerShallow(chatEl);
      }
      const { floors, wrappers } = collectFloorsFromChatShallow(chatEl);
      for (const wrap of wrappers) {
        observeChatContainerShallow(wrap);
      }
      // 两阶段批处理（先纯读全部样式、再统一写入 DOM），消除进卡首扫期间的读写交替强制同步重排
      const plans = [];
      for (const mesEl of floors) {
        const plan = probeFloorReadState(mesEl, { recheckSubgrid: true });
        if (plan) plans.push(plan);
      }
      for (const plan of plans) {
        applyFloorWritePlan(plan);
      }
    } else if (dirtyFloors.size > 0) {
      const batch = [...dirtyFloors];
      dirtyFloors.clear();
      const plans = [];
      for (const mesEl of batch) {
        if (!mesEl || mesEl.isConnected === false) continue;
        const plan = probeFloorReadState(mesEl, { recheckSubgrid: false });
        if (plan) plans.push(plan);
      }
      for (const plan of plans) {
        applyFloorWritePlan(plan);
      }
    }

    if (isMenuOpen() && menuMesEl && !menuMesEl.isConnected) {
      closeMenu();
    }
  }

  function scheduleSync(targetMes = null) {
    if (targetMes) {
      dirtyFloors.add(targetMes);
    } else {
      fullScanNeeded = true;
    }
    if (syncRaf) return;
    if (typeof root?.requestAnimationFrame === 'function') {
      syncRaf = root.requestAnimationFrame(syncAllFloorsNow);
    } else {
      syncRaf = setTimeout(syncAllFloorsNow, 16);
    }
  }

  function resolveEnclosingMes(target) {
    if (!target) return null;
    if (target.classList?.contains?.('mes')) return target;
    if (typeof target.closest === 'function') return target.closest('.mes');
    let cur = target.parentNode;
    while (cur) {
      if (cur.classList?.contains?.('mes')) return cur;
      cur = cur.parentNode;
    }
    return null;
  }

  function ensureListenersAndObserver() {
    const doc = getDoc();
    if (!doc) return;

    if (!docClickHandler) {
      docClickHandler = evt => {
        if (!isMenuOpen()) return;
        const t = evt.target;
        if (menuEl?.contains(t) || menuAnchorEl?.contains(t)) return;
        closeMenu();
      };
      doc.addEventListener('click', docClickHandler, true);
    }

    if (!keydownHandler) {
      keydownHandler = evt => {
        if (evt.key === 'Escape' && isMenuOpen()) {
          closeMenu();
        }
      };
      doc.addEventListener('keydown', keydownHandler, true);
    }

    if (!scrollCloseHandler) {
      scrollCloseHandler = evt => {
        if (!isMenuOpen()) return;
        if (menuEl?.contains(evt.target)) return;
        closeMenu();
      };
      const chatEl = doc.getElementById('chat');
      chatEl?.addEventListener('scroll', scrollCloseHandler, { passive: true });
    }

    if (!resizeCloseHandler && typeof root?.addEventListener === 'function') {
      resizeCloseHandler = () => {
        if (isMenuOpen()) positionMenu();
      };
      root.addEventListener('resize', resizeCloseHandler, { passive: true });
    }

    const chatEl = doc.getElementById('chat');
    if (chatEl && !observer && typeof root?.MutationObserver === 'function') {
      const triggerRafSync = () => {
        if (syncRaf) return;
        if (typeof root?.requestAnimationFrame === 'function') {
          syncRaf = root.requestAnimationFrame(syncAllFloorsNow);
        } else {
          syncRaf = setTimeout(syncAllFloorsNow, 16);
        }
      };

      // 单一浅层 MutationObserver（全程零 subtree:true！）：
      // 大前端卡脚本在 .mes_text 内渲染数千节点与动效时，WebKit C++ 底层零 MutationRecord 分配，消除 iOS / TT 内存峰值与闪退。
      // 仅精准浅层观测：#chat（及 TT ChatSurface 虚拟容器）childList、每层 .mes 的 is_system、.mes_block 的浅层 childList，以及编辑/书签两枚小按钮。
      observer = new root.MutationObserver(mutations => {
        let shouldSchedule = false;
        for (const m of mutations) {
          const target = m.target;
          if (!target) continue;

          if (target === chatEl || observedChatContainers.has(target)) {
            if (m.type === 'childList') {
              for (const added of Array.from(m.addedNodes || [])) {
                if (!added?.classList) continue;
                if (added.classList.contains('mes')) {
                  dirtyFloors.add(added);
                  shouldSchedule = true;
                } else if (added.children?.length > 0 && !added.classList.contains('mes_text')) {
                  let hasNestedMes = false;
                  for (const sub of Array.from(added.children)) {
                    if (sub?.classList?.contains?.('mes')) {
                      dirtyFloors.add(sub);
                      hasNestedMes = true;
                      shouldSchedule = true;
                    } else if (sub?.children?.length > 0 && !sub.classList?.contains?.('mes_text')) {
                      let subHasMes = false;
                      for (const leaf of Array.from(sub.children)) {
                        if (leaf?.classList?.contains?.('mes')) {
                          dirtyFloors.add(leaf);
                          subHasMes = true;
                          shouldSchedule = true;
                        }
                      }
                      if (subHasMes) observeChatContainerShallow(sub);
                    }
                  }
                  if (hasNestedMes) observeChatContainerShallow(added);
                }
              }
              if (isMenuOpen() && menuMesEl && !menuMesEl.isConnected) {
                shouldSchedule = true;
              }
            }
            continue;
          }

          if (
            target.classList?.contains?.('mes_text') ||
            target.closest?.('.mes_text, .stm-floor-bar, .stm-floor-edit-bar, .stm-floor-menu')
          ) {
            continue;
          }

          const mesEl = resolveEnclosingMes(target);
          if (!mesEl) continue;

          if (m.type === 'childList' && target.classList?.contains?.('mes_block')) {
            const touchedNodes = [
              ...Array.from(m.addedNodes || []),
              ...Array.from(m.removedNodes || []),
            ];
            if (
              touchedNodes.length > 0 &&
              touchedNodes.every(
                n =>
                  n?.classList?.contains?.('stm-floor-bar') ||
                  n?.classList?.contains?.('stm-floor-edit-bar'),
              )
            ) {
              continue;
            }
          }

          if (m.type === 'attributes') {
            if (target === mesEl) {
              if (m.attributeName !== 'is_system') continue;
            } else {
              const cl = target.classList;
              if (
                !cl?.contains?.('mes_edit_buttons') &&
                !cl?.contains?.('mes_bookmark') &&
                !cl?.contains?.('edit_textarea')
              ) {
                continue;
              }
            }
          }

          dirtyFloors.add(mesEl);
          shouldSchedule = true;
        }
        if (shouldSchedule) {
          triggerRafSync();
        }
      });
      observeChatContainerShallow(chatEl);
    }
  }

  function detachListenersAndObserver() {
    const doc = getDoc();
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    observedChatContainers.clear();
    observedFloorSet = new WeakSet();
    if (docClickHandler && doc) {
      doc.removeEventListener('click', docClickHandler, true);
      docClickHandler = null;
    }
    if (keydownHandler && doc) {
      doc.removeEventListener('keydown', keydownHandler, true);
      keydownHandler = null;
    }
    if (scrollCloseHandler && doc) {
      doc.getElementById('chat')?.removeEventListener('scroll', scrollCloseHandler);
      scrollCloseHandler = null;
    }
    if (resizeCloseHandler && typeof root?.removeEventListener === 'function') {
      root.removeEventListener('resize', resizeCloseHandler);
      resizeCloseHandler = null;
    }
  }

  function teardownActiveDom() {
    closeMenu();
    detachListenersAndObserver();
    if (syncRaf) {
      if (typeof root?.cancelAnimationFrame === 'function') {
        root.cancelAnimationFrame(syncRaf);
      } else {
        clearTimeout(syncRaf);
      }
      syncRaf = 0;
    }
    const doc = getDoc();
    if (doc) {
      doc.body?.classList?.remove(BODY_ACTIVE_CLASS);
      doc.body?.classList?.remove('stm-floor-keep-top-edit');
      for (const cls of ['.stm-floor-bar', '.stm-floor-edit-bar', '.stm-floor-top-edit-svg']) {
        for (const node of [...(doc.querySelectorAll?.(cls) || [])]) {
          node.remove();
        }
      }
      for (const node of [...(doc.querySelectorAll?.('.stm-unified-edit-icon') || [])]) {
        node.classList?.remove?.('stm-unified-edit-icon');
      }
      for (const node of [...(doc.querySelectorAll?.('[data-stm-subgrid-floor]') || [])]) {
        if (node.dataset && 'stmSubgridFloor' in node.dataset) {
          delete node.dataset.stmSubgridFloor;
        } else {
          node.removeAttribute?.('data-stm-subgrid-floor');
        }
      }
      const swipeNodes = new Set([
        ...(doc.querySelectorAll?.('[data-stm-swipe-overlay]') || []),
        ...(doc.querySelectorAll?.('.mes') || []),
      ]);
      for (const node of swipeNodes) {
        if (node.dataset && 'stmSwipeOverlay' in node.dataset) {
          delete node.dataset.stmSwipeOverlay;
        }
        node.removeAttribute?.('data-stm-swipe-overlay');
      }
      menuEl?.remove();
      menuEl = null;
    }
    dirtyFloors.clear();
    fullScanNeeded = true;
    lastFloorEnvSig = '';
    lastKeepTopEdit = null;
    active = false;
  }

  function refresh({ lightweight = false } = {}) {
    const doc = getDoc();
    const current = store?.get?.();
    const shouldEnable = Boolean(
      current?.shellEnabled && current?.floorActionsBottom !== false,
    );
    if (!shouldEnable) {
      teardownActiveDom();
      return;
    }

    const nextEnvSig = computeFloorEnvSig(doc);
    const keepTopEditNow = Boolean(current?.floorKeepTopEdit);
    // 后台 SETTINGS_UPDATED 且楼底条已活跃、主题与横竖屏宽度段及顶底铅笔开关均未变化时，
    // 仅处理待刷脏楼层，绝不对几十层楼反复执行全量 getComputedStyle 回流扫描！
    if (lightweight && active && nextEnvSig === lastFloorEnvSig && keepTopEditNow === lastKeepTopEdit) {
      doc?.body?.classList?.toggle('stm-floor-keep-top-edit', keepTopEditNow);
      if (dirtyFloors.size > 0 || fullScanNeeded) {
        syncAllFloorsNow();
      } else if (isMenuOpen() && menuMesEl && !menuMesEl.isConnected) {
        closeMenu();
      }
      return;
    }

    lastFloorEnvSig = nextEnvSig;
    lastKeepTopEdit = keepTopEditNow;
    fullScanNeeded = true;
    syncAllFloorsNow();
  }

  function notifyFloorRevealed(mesEl) {
    if (!active || !mesEl) return;
    mesEl.classList?.remove?.('stm-mes-hibernate');
    if (mesEl.dataset?.stmOffscreen) {
      delete mesEl.dataset.stmOffscreen;
    }
    dirtyFloors.add(mesEl);
    syncAllFloorsNow();
  }

  function destroy() {
    teardownActiveDom();
  }

  return {
    refresh,
    notifyFloorRevealed,
    closeMenu,
    isMenuOpen,
    destroy,
  };
}
