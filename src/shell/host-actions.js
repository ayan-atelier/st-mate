/**
 * ST伴侣 (st-mate) · 酒馆原生动作安全适配层
 * 封装返回首页、打开/关闭原生抽屉、读取当前角色/群聊头像与名称等标准动作。
 */

import { hasActiveChatSelection } from '../core/env.js?v=1.0.8';

let coreModulePromise = null;
let groupModulePromise = null;

function resolveAppAsset(relativePath) {
  const base = globalThis.document?.baseURI || globalThis.location?.origin || 'http://localhost/';
  return new URL(relativePath, base).href;
}

function loadCoreModule() {
  coreModulePromise ||= import(resolveAppAsset('script.js')).catch(err => {
    coreModulePromise = null;
    throw err;
  });
  return coreModulePromise;
}

function loadGroupModule() {
  groupModulePromise ||= import(resolveAppAsset('scripts/group-chats.js')).catch(err => {
    groupModulePromise = null;
    throw err;
  });
  return groupModulePromise;
}

export function closeNativeOptionsMenu(doc = globalThis.document, { includeWand = false } = {}) {
  let closedAny = false;
  const menu = doc?.getElementById?.('options');
  if (menu) {
    const inlineDisplay = String(menu.style?.display || '').trim().toLowerCase();
    let visible = inlineDisplay !== 'none';
    if (visible && typeof globalThis.getComputedStyle === 'function') {
      try {
        visible = globalThis.getComputedStyle(menu).display !== 'none';
      } catch {
        // ignore mock DOM
      }
    }
    if (visible) {
      const ae = doc?.activeElement;
      if (ae && (menu.contains?.(ae) || ae.id === 'options_button')) {
        try {
          ae.blur?.();
        } catch {
          // ignore
        }
      }
      // 优先经由 #options_button 触发酒馆原生 hideMenu()，保证其闭包内 isOptionsMenuVisible 同步归 false
      const btn = doc.getElementById?.('options_button');
      if (btn && typeof btn.click === 'function') {
        try {
          btn.click();
        } catch {
          // ignore
        }
      }
      try {
        globalThis.$?.(menu)?.stop?.(true, true)?.hide?.();
      } catch {
        // ignore
      }
      if (menu.style) {
        menu.style.display = 'none';
      }
      closedAny = true;
    }
  }
  if (includeWand) {
    const wand = doc?.getElementById?.('extensionsMenu');
    if (wand && String(wand.style?.display || '').trim().toLowerCase() !== 'none') {
      try {
        globalThis.$?.(wand)?.stop?.(true, true)?.hide?.();
      } catch {
        // ignore
      }
      if (wand.style) {
        wand.style.display = 'none';
      }
      closedAny = true;
    }
  }
  return closedAny;
}

export function resolveAssetHref(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  const cleanRel = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed;
  return resolveAppAsset(cleanRel);
}

const EXTERNAL_OVERLAY_FAST_SELECTOR = [
  '.select2-container',
  '.select2-dropdown',
  '.choices__list',
  '.ts-dropdown',
  '[role="listbox"]',
  '[role="option"]',
  '[role="menu"]',
  '[role="dialog"]',
  'dialog[open]',
  '.popup',
  '.swal2-container',
  '#toast-container',
  '.toast',
  '[class*="select-dropdown"]',
  '[class*="select_dropdown"]',
  '[class*="custom-select"]',
  '[class*="dropdown-menu"]',
  '[class*="dropdown-list"]',
  '[class*="dropdown-popup"]',
  '[id*="dropdown"]',
  '[id*="select-menu"]',
  '#quickPersona',
  '#quickPersonaMenu',
].join(', ');

const MAIN_HOST_SURFACE_IDS = new Set([
  'chat',
  'sheld',
  'top-bar',
  'top-settings-holder',
  'form_sheld',
  'send_form',
  'stm-topbar',
  'stm-float-capsule',
]);

/**
 * 识别第三方美化脚本（如「下拉框美化」/ Select2 / 自定义悬浮选择器）挂载在 body 下的独立浮层菜单，
 * 避免用户在伴侣抽屉内点开被脚本接管的下拉框后，滑动或点选悬浮菜单项时被误判为「点外部关闭抽屉」。
 */
export function isExternalFloatingOverlayTarget(elTarget, dockEl = null) {
  if (!elTarget || typeof elTarget.closest !== 'function') return false;
  if (elTarget.closest(EXTERNAL_OVERLAY_FAST_SELECTOR)) {
    return true;
  }

  const getStyle = globalThis.getComputedStyle;
  if (typeof getStyle !== 'function') return false;

  let dockZ = 1000;
  if (dockEl) {
    try {
      const parsed = Number.parseInt(getStyle(dockEl)?.zIndex || '', 10);
      if (Number.isFinite(parsed) && parsed > 0) dockZ = parsed;
    } catch {
      // ignore
    }
  }

  let cur = elTarget;
  let steps = 0;
  while (cur && steps < 18) {
    steps += 1;
    const tag = String(cur.tagName || '').toUpperCase();
    if (tag === 'BODY' || tag === 'HTML') break;
    if (cur === dockEl) return false;
    const id = String(cur.id || '');
    if (id && MAIN_HOST_SURFACE_IDS.has(id)) {
      return false;
    }
    try {
      const st = getStyle(cur);
      const pos = st?.position || '';
      if (pos === 'fixed' || pos === 'absolute') {
        const z = Number.parseInt(st?.zIndex || '', 10);
        if (Number.isFinite(z) && z >= Math.min(dockZ, 900)) {
          return true;
        }
      }
    } catch {
      // ignore
    }
    cur = cur.parentElement || cur.parentNode || null;
  }
  return false;
}

/**
 * 上传本地背景图到酒馆原生 backgrounds 目录，返回可跨局域网共用的相对路径 `backgrounds/<filename>`。
 */
export async function uploadBackgroundAsset(file, getContext) {
  if (!file || typeof file !== 'object') {
    throw new Error('请选择有效的图片文件');
  }
  const mime = String(file.type || '').toLowerCase();
  const extMap = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
  };
  const ext = extMap[mime];
  if (!ext) {
    throw new Error('仅支持 PNG、JPG、WebP 或 GIF 格式图片');
  }
  if (Number(file.size) > 20 * 1024 * 1024) {
    throw new Error('图片体积不能超过 20 MB');
  }

  const ctx = getContext?.();
  const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const formData = new globalThis.FormData();
  formData.append('avatar', file, `stm-bg-${stamp}.${ext}`);

  const rawHeaders =
    typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders({ omitContentType: true }) : {};
  const headers = new globalThis.Headers(rawHeaders || {});
  headers.delete('Content-Type');

  const response = await globalThis.fetch(resolveAppAsset('api/backgrounds/upload'), {
    method: 'POST',
    headers,
    body: formData,
    cache: 'no-cache',
  });

  if (!response.ok) {
    throw new Error(`上传背景失败（HTTP ${response.status}）`);
  }

  const filename = String(await response.text()).trim();
  if (!filename || /[\\/<>]/.test(filename)) {
    throw new Error('酒馆返回了无效的背景文件名');
  }

  return `backgrounds/${encodeURIComponent(filename)}`;
}

export function toastMessage(message, type = 'info', options = {}) {
  const toastr = globalThis.toastr;
  const title = options && options.title !== undefined ? options.title : 'ST伴侣';
  const timeOut = Number.isFinite(options?.timeOut) ? options.timeOut : 2400;
  const toastOpts = { timeOut };
  if (options && typeof options.positionClass === 'string' && options.positionClass) {
    toastOpts.positionClass = options.positionClass;
  }
  if (toastr && typeof toastr[type] === 'function') {
    toastr[type](message, title, toastOpts);
  } else {
    console.info('[ST伴侣]', message);
  }
}

export function formatStartupToastText(settings = {}) {
  if (!settings || settings.shellEnabled === false) return '';
  return settings.turboRender !== false
    ? 'SillyTavern 伴侣已启动 · 渲染加速中'
    : 'SillyTavern 伴侣已启动';
}

/**
 * 安全关闭当前角色/群聊并返回酒馆首页（书架页）。
 * 若正在生成或保存，给出温和中文提示，绝不强行截断存档写入。
 */
export async function returnToHomeScreen(getContext) {
  const ctx = getContext?.();
  if (!hasActiveChatSelection(ctx)) {
    closeAllNativeDrawers();
    return true;
  }

  try {
    const [core, groups] = await Promise.all([
      loadCoreModule(),
      loadGroupModule().catch(() => ({})),
    ]);

    if (core?.is_send_press || groups?.is_group_generating) {
      toastMessage('酒馆正在生成回复，请先停止生成后再返回首页。', 'warning');
      return false;
    }
    if (core?.isChatSaving) {
      const deadline = Date.now() + 2500;
      while (core?.isChatSaving && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 80));
      }
      if (core?.isChatSaving) {
        toastMessage('酒馆仍在保存当前存档（长聊天或后台脚本写盘时较慢），请稍候再试。', 'info');
        return false;
      }
    }

    closeAllNativeDrawers();
    if (typeof core?.closeCurrentChat === 'function') {
      return Boolean(await core.closeCurrentChat());
    }
  } catch (err) {
    console.warn('[ST伴侣] 调用原生 closeCurrentChat 失败，尝试回退指令:', err);
  }

  // 跨版本兜底：通过官方 Slash Command /closechat 关闭当前聊天
  try {
    if (typeof ctx?.executeSlashCommandsWithOptions === 'function') {
      closeAllNativeDrawers();
      await ctx.executeSlashCommandsWithOptions('/closechat', { handleParserErrors: false });
      return true;
    }
  } catch (err) {
    console.warn('[ST伴侣] /closechat 兜底失败:', err);
  }

  toastMessage('当前酒馆版本暂不支持自动关闭聊天，请稍后重试。', 'error');
  return false;
}

export function isNativeDrawerOpen(drawerId) {
  const holder = globalThis.document?.getElementById(drawerId);
  const content = holder?.querySelector(':scope > .drawer-content');
  return Boolean(content?.classList.contains('openDrawer'));
}

export function getOpenNativeDrawerIds() {
  const doc = globalThis.document;
  if (!doc) return [];
  return [...doc.querySelectorAll('#top-settings-holder > .drawer')]
    .filter(drawer => {
      const content = drawer.querySelector(':scope > .drawer-content.openDrawer');
      return Boolean(content && !content.classList.contains('pinnedOpen'));
    })
    .map(drawer => drawer.id)
    .filter(Boolean);
}

export function closeAllNativeDrawers() {
  const doc = globalThis.document;
  if (!doc) return;
  const openDrawers = doc.querySelectorAll('#top-settings-holder > .drawer');
  const prevBypass = globalThis.__stmBypassNativeCapture;
  globalThis.__stmBypassNativeCapture = true;
  try {
    for (const drawer of openDrawers) {
      const content = drawer.querySelector(':scope > .drawer-content');
      if (!content || !content.classList.contains('openDrawer') || content.classList.contains('pinnedOpen')) {
        continue;
      }
      const toggle = drawer.querySelector(':scope > .drawer-toggle');
      toggle?.click();
    }
  } finally {
    globalThis.__stmBypassNativeCapture = prevBypass;
  }
}

/**
 * 打开或切换指定的原生抽屉（如 ai-config-button, sys-settings-button, rightNavHolder, WI-SP-button）。
 */
export function openNativeDrawer(drawerId, { toggleIfOpen = false, getContext = null } = {}) {
  const doc = globalThis.document;
  const drawer = doc?.getElementById(drawerId);
  if (!drawer) {
    toastMessage('未找到对应的酒馆面板，可能被其他插件移除。', 'warning');
    return false;
  }

  const content = drawer.querySelector(':scope > .drawer-content');
  const toggle = drawer.querySelector(':scope > .drawer-toggle');
  if (!content || !toggle) return false;

  const prevBypass = globalThis.__stmBypassNativeCapture;
  globalThis.__stmBypassNativeCapture = true;
  try {
    const alreadyOpen = content.classList.contains('openDrawer');
    if (alreadyOpen) {
      if (toggleIfOpen) {
        toggle.click();
        return false;
      }
      return true;
    }

    toggle.click();
  } finally {
    globalThis.__stmBypassNativeCapture = prevBypass;
  }

  // 打开右侧角色抽屉时，若当前正在单人角色卡对话中，自动切到「当前角色详情」页签，省去二次点击
  if (drawerId === 'rightNavHolder') {
    const ctx = getContext?.();
    if (ctx && ctx.groupId == null && ctx.characterId !== undefined && ctx.characterId !== null && ctx.characterId !== '') {
      setTimeout(() => {
        const selectedBtn = doc.getElementById('rm_button_selected_ch');
        const detailBlock = doc.getElementById('rm_ch_create_block');
        if (selectedBtn && detailBlock && globalThis.getComputedStyle(detailBlock).display === 'none') {
          selectedBtn.click();
        }
      }, 30);
    }
  }

  return true;
}

/**
 * 读取当前聊天对象（单人角色或群聊）的名称、缩略头像与高清立绘地址。
 */
export function getCurrentEntityMeta(ctx) {
  if (!hasActiveChatSelection(ctx)) {
    return { active: false, kind: 'none', avatarKey: '', name: '', thumbUrl: '', portraitUrl: '' };
  }

  if (ctx.groupId !== undefined && ctx.groupId !== null && ctx.groupId !== '') {
    const group = (ctx.groups || []).find(item => String(item.id) === String(ctx.groupId));
    const avatarUrl = group?.avatar_url || resolveAppAsset('img/five.png');
    return {
      active: true,
      kind: 'group',
      avatarKey: `group:${ctx.groupId}`,
      name: String(group?.name || '群聊'),
      thumbUrl: avatarUrl,
      portraitUrl: avatarUrl,
    };
  }

  const char = ctx.characters?.[ctx.characterId];
  const name = String(char?.name || ctx.name2 || '角色');
  const avatarFile = typeof char?.avatar === 'string' && char.avatar.trim() ? char.avatar.trim() : '';

  if (!avatarFile) {
    const fallback = resolveAppAsset('img/ai4.png');
    return { active: true, kind: 'char', avatarKey: `char:${name}`, name, thumbUrl: fallback, portraitUrl: '' };
  }

  const rawThumbUrl = typeof ctx.getThumbnailUrl === 'function'
    ? ctx.getThumbnailUrl('avatar', avatarFile)
    : resolveAppAsset(`characters/${encodeURIComponent(avatarFile)}`);
  const rawPortraitUrl = resolveAppAsset(`characters/${encodeURIComponent(avatarFile)}`);
  const avatarStamp = Number(ctx?.extensionSettings?.yantai_bookshelf?.avatarStamps?.[`char:${avatarFile}`]) || 0;
  const appendStamp = url => {
    if (!url || !avatarStamp) return url;
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}v=${avatarStamp}`;
  };
  const thumbUrl = appendStamp(rawThumbUrl);
  const portraitUrl = appendStamp(rawPortraitUrl);

  return {
    active: true,
    kind: 'char',
    avatarKey: `char:${avatarFile}`,
    name,
    thumbUrl,
    portraitUrl,
  };
}

const PRESET_SELECT_BY_API = Object.freeze({
  openai: 'settings_preset_openai',
  textgenerationwebui: 'settings_preset_textgenerationwebui',
  novel: 'settings_preset_novel',
  kobold: 'settings_preset',
  koboldhorde: 'settings_preset',
});

/**
 * 将原始预设文件名裁剪为适合角色名右侧展示的轻盈短名（纯函数，便于单元测试）。
 */
export function formatShortPresetName(rawName, maxChars = 7) {
  const cleaned = String(rawName ?? '')
    .trim()
    .replace(/\.(?:json|settings|preset)$/i, '')
    .trim();

  if (!cleaned || /^gui(?:\s+koboldai\s+settings)?$/i.test(cleaned)) {
    return { fullName: '默认预设', shortName: '默认预设' };
  }

  const chars = Array.from(cleaned);
  const limit = Math.max(3, Number(maxChars) || 7);
  const shortName = chars.length > limit ? `${chars.slice(0, limit).join('')}…` : cleaned;
  return { fullName: cleaned, shortName };
}

/**
 * 读取酒馆当前主 API 正在生效的对话预设名称（支持 Chat Completion / Text Completion / NovelAI / Kobold）。
 */
export function getCurrentPresetMeta(ctx) {
  const doc = globalThis.document;
  const mainApiSelect = doc?.getElementById('main_api');
  const apiId = String(mainApiSelect?.value || ctx?.mainApi || 'openai').trim().toLowerCase();

  let rawLabel = '';
  const selectId = PRESET_SELECT_BY_API[apiId] || 'settings_preset_openai';
  const presetSelect = doc?.getElementById(selectId);

  if (presetSelect && presetSelect.selectedOptions?.length > 0) {
    const opt = presetSelect.selectedOptions[0];
    rawLabel = String(opt?.textContent || opt?.value || '').trim();
  } else if (presetSelect && typeof presetSelect.selectedIndex === 'number' && presetSelect.selectedIndex >= 0) {
    const opt = presetSelect.options?.[presetSelect.selectedIndex];
    rawLabel = String(opt?.textContent || opt?.value || '').trim();
  }

  if (!rawLabel && typeof ctx?.getPresetManager === 'function') {
    try {
      const pm = ctx.getPresetManager();
      rawLabel = String(pm?.getSelectedPresetName?.() || '').trim();
    } catch {
      rawLabel = '';
    }
  }

  return {
    apiId,
    ...formatShortPresetName(rawLabel, 7),
  };
}

/**
 * 读取酒馆原生「左/右滑动消息切换与重Roll手势」(power_user.gestures) 当前状态。
 * 酒馆原生默认为 true（手机端极易滑屏误触导致重Roll）。
 */
export function getSwipeGesturesEnabled(getContext) {
  const ctx = getContext?.();
  if (typeof ctx?.powerUserSettings?.gestures === 'boolean') {
    return ctx.powerUserSettings.gestures;
  }
  const checkbox = globalThis.document?.getElementById('gestures-checkbox');
  if (checkbox && typeof checkbox.checked === 'boolean') {
    return checkbox.checked;
  }
  return true;
}

/**
 * 双向同步设置酒馆原生「滑动手势切换/重Roll」(power_user.gestures + #gestures-checkbox)。
 */
export function setSwipeGesturesEnabled(enabled, getContext) {
  const target = Boolean(enabled);
  const ctx = getContext?.();
  if (ctx?.powerUserSettings && typeof ctx.powerUserSettings === 'object') {
    ctx.powerUserSettings.gestures = target;
  }

  const doc = globalThis.document;
  const checkbox = doc?.getElementById('gestures-checkbox');
  if (checkbox) {
    checkbox.checked = target;
    checkbox.dispatchEvent(new globalThis.Event('change', { bubbles: true }));
  } else {
    ctx?.saveSettingsDebounced?.();
  }
  return target;
}

/**
 * 为酒馆顶部消息通知（#toast-container .toast）补齐左右滑动秒关手势。
 * - 不修改酒馆原生 toastr.options，保留原生轻点关闭与按钮交互；
 * - 横向拖动超过阈值或轻快一划即可顺着滑动方向平滑划走，并立即放开 pointer-events 让下方顶栏零等待可点；
 * - 卸载或进入安全模式时自动清理全部事件监听与定时器。
 */
export function installToastSwipeDismiss({
  doc = globalThis.document,
  win = globalThis.window,
  isEnabled = () => true,
  dismissDelayMs = 160,
} = {}) {
  if (!doc || !win) {
    return { destroy() {} };
  }

  let active = null;
  let suppressClickUntil = 0;
  let suppressedToast = null;
  const timers = new Set();

  function scheduleTimer(fn, ms) {
    const id = win.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  }

  function removeToastNode(toast) {
    if (!toast) return;
    let removed = false;
    try {
      const jq = win.jQuery;
      const toastr = win.toastr;
      if (jq && toastr && typeof toastr.remove === 'function') {
        const $t = jq(toast);
        if ($t && $t.length) {
          $t.stop?.(true, true)?.hide?.();
          toastr.remove($t);
          removed = !toast.isConnected;
        }
      }
    } catch {
      // ignore jQuery/toastr error and fallback to native DOM removal
    }

    if (toast.isConnected) {
      const container = toast.closest?.('#toast-container') || toast.parentElement;
      toast.remove?.();
      removed = true;
      if (container && container.id === 'toast-container' && container.children?.length === 0) {
        container.remove?.();
      }
    }

    if (removed) {
      try {
        if (typeof win.toastr?.options?.onHidden === 'function') {
          win.toastr.options.onHidden();
        }
      } catch {
        // ignore host onHidden callback error
      }
    }
  }

  function detachMoveListeners() {
    win.removeEventListener?.('pointermove', onPointerMove);
    win.removeEventListener?.('pointerup', onPointerEnd);
    win.removeEventListener?.('pointercancel', onPointerCancel);
  }

  function resetToastVisual(toast, animateBack) {
    if (!toast || !toast.style) return;
    if (animateBack) {
      toast.style.transition = 'transform 180ms ease-out, opacity 180ms ease-out';
      toast.style.transform = '';
      toast.style.opacity = '';
      scheduleTimer(() => {
        if (!toast.dataset || toast.dataset.stmToastDismissing !== '1') {
          toast.classList?.remove?.('stm-toast-swiping');
          if (toast.style) {
            toast.style.transition = '';
          }
        }
      }, 200);
    } else {
      toast.classList?.remove?.('stm-toast-swiping');
      toast.style.transition = '';
      toast.style.transform = '';
      toast.style.opacity = '';
    }
  }

  function onPointerDown(e) {
    if (!isEnabled()) return;
    if (active) return;
    if (typeof e.button === 'number' && e.button !== 0) return;
    const toast = e.target?.closest?.('#toast-container .toast');
    if (!toast || toast.dataset?.stmToastDismissing === '1') return;

    active = {
      toast,
      pointerId: e.pointerId,
      startX: Number(e.clientX) || 0,
      startY: Number(e.clientY) || 0,
      lastDx: 0,
      startTime: Date.now(),
      swiping: false,
    };
    win.addEventListener?.('pointermove', onPointerMove, { passive: true });
    win.addEventListener?.('pointerup', onPointerEnd);
    win.addEventListener?.('pointercancel', onPointerCancel);
  }

  function onPointerMove(e) {
    if (!active) return;
    if (active.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== active.pointerId) {
      return;
    }
    const dx = (Number(e.clientX) || 0) - active.startX;
    const dy = (Number(e.clientY) || 0) - active.startY;
    active.lastDx = dx;

    if (!active.swiping) {
      if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
        detachMoveListeners();
        active = null;
        return;
      }
      if (Math.abs(dx) >= 12 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        active.swiping = true;
        active.toast.classList?.add?.('stm-toast-swiping');
        if (active.toast.style) {
          active.toast.style.transition = 'none';
        }
      } else {
        return;
      }
    }

    const width = Math.max(180, Number(active.toast.offsetWidth) || 280);
    const ratio = Math.min(1, Math.abs(dx) / (width * 0.65));
    if (active.toast.style) {
      active.toast.style.transform = `translate3d(${Math.round(dx)}px, 0, 0)`;
      active.toast.style.opacity = String(Math.max(0.18, Number((1 - ratio * 0.85).toFixed(3))));
    }
  }

  function finishSwipe(cancelled) {
    if (!active) return;
    const state = active;
    active = null;
    detachMoveListeners();

    if (!state.swiping) return;

    const { toast, lastDx, startTime } = state;
    const absDx = Math.abs(lastDx);
    const elapsed = Math.max(1, Date.now() - startTime);
    const velocity = absDx / elapsed;
    const width = Math.max(180, Number(toast.offsetWidth) || 280);
    const distanceThreshold = Math.min(72, Math.max(44, width * 0.25));
    const shouldDismiss = !cancelled && (absDx >= distanceThreshold || (absDx >= 28 && velocity >= 0.45));

    suppressClickUntil = Date.now() + 300;
    suppressedToast = toast;

    if (!shouldDismiss) {
      resetToastVisual(toast, true);
      return;
    }

    if (toast.dataset) {
      toast.dataset.stmToastDismissing = '1';
    }
    const dir = lastDx >= 0 ? 1 : -1;
    const exitX = dir * Math.max(260, width + 48);
    if (toast.style) {
      toast.style.pointerEvents = 'none';
      toast.style.transition = `transform ${dismissDelayMs}ms ease-out, opacity ${dismissDelayMs}ms ease-out`;
      toast.style.transform = `translate3d(${exitX}px, 0, 0)`;
      toast.style.opacity = '0';
    }

    if (dismissDelayMs <= 0) {
      removeToastNode(toast);
    } else {
      scheduleTimer(() => removeToastNode(toast), dismissDelayMs);
    }
  }

  function onPointerEnd(e) {
    if (!active) return;
    if (active.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== active.pointerId) {
      return;
    }
    if (typeof e.clientX === 'number') {
      active.lastDx = e.clientX - active.startX;
    }
    finishSwipe(false);
  }

  function onPointerCancel(e) {
    if (!active) return;
    if (active.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== active.pointerId) {
      return;
    }
    finishSwipe(true);
  }

  function onClickCapture(e) {
    if (!suppressedToast || Date.now() > suppressClickUntil) {
      suppressedToast = null;
      return;
    }
    const targetToast = e.target?.closest?.('#toast-container .toast');
    if (targetToast && targetToast === suppressedToast) {
      e.preventDefault?.();
      e.stopPropagation?.();
      e.stopImmediatePropagation?.();
      suppressedToast = null;
    }
  }

  doc.addEventListener?.('pointerdown', onPointerDown, true);
  doc.addEventListener?.('click', onClickCapture, true);

  return {
    destroy() {
      detachMoveListeners();
      doc.removeEventListener?.('pointerdown', onPointerDown, true);
      doc.removeEventListener?.('click', onClickCapture, true);
      for (const id of timers) {
        win.clearTimeout?.(id);
      }
      timers.clear();
      if (active?.toast) {
        resetToastVisual(active.toast, false);
      }
      active = null;
      suppressedToast = null;
      suppressClickUntil = 0;
    },
  };
}
