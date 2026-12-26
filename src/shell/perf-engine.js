/**
 * ST伴侣 (st-mate) · 「流畅渲染引擎 2.0」动态楼层窗口与后台静默加速控制器
 * 1. 动态楼层渲染窗口（默认仅在屏幕保留最近 20 楼 DOM，不改动聊天存档与世界书记忆；一键回顶直达当前窗口首楼，点击顶部横条或上翻按步长每次平滑展开 20 楼，回到底部继续对话时自动回收旧楼层与旧 iframe）；
 * 2. 第 0 楼美化全局 <style> 驻留守护（即使第 0 楼开场白被收起卸载，卡片内置全局美化 CSS 依然常驻生效不崩）；
 * 3. 长对话离屏楼层休眠与图片异步解码（底部最新 8 楼实时活跃，上方离屏楼层开启 content-visibility:auto、暂停离屏动画、图片自动补齐 decoding="async"）；
 * 4. 闭合原生抽屉（含数百张角色头像墙与世界书列表）渲染隔离，未点开时不占布局与解码；
 * 5. 移动端窄屏智能卸除酒馆 20+ 处高耗电多层高斯毛玻璃 + 软键盘弹出视口稳定锁。
 */

import { detectPlatform, setClassIfChanged } from '../core/env.js?v=1.1.11';

const AWAKE_TAIL_COUNT = 8;
const HIBERNATE_MIN_TOTAL = 12;
const FLOOR0_STYLE_ANCHOR_ID = 'stm-floor0-style-anchor';
const IFRAME_HIBERNATE_STYLE_ID = 'stm-iframe-hibernate-style';

export const MIN_KEEP_FLOORS = 3;
export const AUTO_KEEP_FLOORS_MOBILE = 24;
export const AUTO_KEEP_FLOORS_DESKTOP = 60;
export const DESKTOP_HIBERNATE_MIN_TOTAL = AUTO_KEEP_FLOORS_DESKTOP;
export const DESKTOP_AWAKE_TAIL_COUNT = 24;
export const MOBILE_STREAMING_FPS_CAP = 15;

/**
 * 判断当前是否为桌面鼠标滚轮滚动环境：
 * 即使桌面浏览器拉窄至 <= 768px 分屏，只要具备精细指针（鼠标/触控板）且非 iOS/Android，仍视为桌面滚动环境。
 */
export function isDesktopScrollEnvironment(root = globalThis) {
  const platform = detectPlatform(root);
  if (platform.isIOS || platform.isAndroid) return false;
  try {
    const mm = typeof root?.matchMedia === 'function' ? root.matchMedia.bind(root) : null;
    if (mm) {
      if (mm('(pointer: fine)')?.matches) return true;
      if (mm('(pointer: coarse)')?.matches) return false;
    }
  } catch {
    // ignore matchMedia errors in mock test runtimes
  }
  return !platform.isNarrowViewport;
}

/**
 * 计算离屏观察与 content-visibility 休眠策略：
 * - 桌面端浏览器默认窗口（<= 60 楼）完全关闭 content-visibility:auto 休眠，杜绝鼠标滚轮高速上滚闪白，
 *   仅保留轻量级 IntersectionObserver 暂停离屏前端卡 iframe/CSS 空转动画；
 * - 桌面端展开超 60 楼长聊时才按需启用休眠（尾部常亮 24 楼 + 2400px 预热缓冲）；
 * - 移动端浏览器继续保留 8 楼常亮 + 1200px 预热缓冲以保护内存。
 */
export function resolveHibernationPlan(messages, { isDesktop = false } = {}) {
  const list = Array.from(messages || []);
  if (isDesktop) {
    if (list.length <= DESKTOP_HIBERNATE_MIN_TOTAL) {
      const offscreenSplit = partitionChatMessages(list, AWAKE_TAIL_COUNT);
      return {
        allowContentVisibility: false,
        hibernate: [],
        observe: offscreenSplit.hibernate,
        awake: offscreenSplit.awake,
        rootMargin: '2400px 0px 2400px 0px',
      };
    }
    const split = partitionChatMessages(list, DESKTOP_AWAKE_TAIL_COUNT);
    return {
      allowContentVisibility: true,
      hibernate: split.hibernate,
      observe: split.hibernate,
      awake: split.awake,
      rootMargin: '2400px 0px 2400px 0px',
    };
  }

  const split = partitionChatMessages(list, AWAKE_TAIL_COUNT);
  return {
    allowContentVisibility: true,
    hibernate: split.hibernate,
    observe: split.hibernate,
    awake: split.awake,
    rootMargin: '1200px 0px 1200px 0px',
  };
}

export function resolveEffectiveKeepFloors(rawKeepFloors, isMobile = false) {
  const num = Math.round(Number(rawKeepFloors));
  if (Number.isFinite(num) && num >= MIN_KEEP_FLOORS) {
    return Math.min(200, num);
  }
  return isMobile ? AUTO_KEEP_FLOORS_MOBILE : AUTO_KEEP_FLOORS_DESKTOP;
}

/**
 * 探测宿主（如 TauriTavern 内置 ChatSurface 聊天 DOM 虚拟化）是否自行接管了 `#chat` 子节点投影。
 * 若宿主虚拟化开启，第三方扩展严禁增删 `#chat > .mes` / `#show_more_messages` 或改写楼层 `content-visibility`，
 * 否则会触发 `ChatSurface committed DOM projection is inconsistent` 导致虚拟化异常中止。
 */
export function detectHostChatVirtualization(root = globalThis, doc = root?.document, ctx = null) {
  try {
    if (ctx?.powerUserSettings?.chat_virtualization_enabled === true) return true;
    const rawFlag = root?.localStorage?.getItem?.('chat_virtualization_enabled');
    if (rawFlag === 'true' || rawFlag === '1') return true;
  } catch {
    // ignore storage access errors
  }

  try {
    if (root?.__TAURITAVERN__?.api?.chatSurface?.isManagedOwnershipRequired?.() === true) {
      return true;
    }
  } catch {
    // ignore host contract probe errors
  }

  if (
    root?.__TAURI_TAVERN__?.chatSurface ||
    root?.__TT_CHAT_SURFACE__
  ) {
    return true;
  }

  const chatEl = doc?.getElementById?.('chat');
  if (!chatEl) return false;

  if (
    chatEl.dataset?.chatSurface ||
    chatEl.dataset?.ttChatSurface ||
    chatEl.hasAttribute?.('data-tt-chat-surface') ||
    chatEl.dataset?.virtualized === 'true' ||
    chatEl.dataset?.virtualized === '1' ||
    chatEl.hasAttribute?.('data-tt-virtual') ||
    chatEl.classList?.contains?.('tt-chat-surface')
  ) {
    return true;
  }

  if (chatEl.children && typeof chatEl.children.length === 'number') {
    for (let i = 0; i < chatEl.children.length; i += 1) {
      const child = chatEl.children[i];
      if (!child || child.classList?.contains?.('mes')) continue;
      const cls = String(child.className || '');
      if (
        child.dataset?.chatSurface ||
        child.dataset?.ttChatSurface ||
        child.hasAttribute?.('data-tt-chat-surface') ||
        child.dataset?.ttVirtual ||
        /chat[-_]?surface|virtual[-_]?spacer/i.test(cls)
      ) {
        return true;
      }
    }
  }
  return false;
}

export function shouldYieldChatDomToHost(root = globalThis, doc = root?.document, ctx = null) {
  return Boolean(detectPlatform(root).isTauri || detectHostChatVirtualization(root, doc, ctx));
}

/**
 * 兜底修复 TauriTavern 在流式思维链结束（`STREAM_REASONING_DONE` → `updateDom({ final: true })`）时，
 * 当开启「流式淡入 (`stream_fade_in`)」且思维链包含多个中文后缀 Markdown 标题（如 `## Phase 【...】`、`### Step 1. ...`）
 * 因按块 Showdown 生成重复 ASCII id（如 `id="phase"`、`id="step1"`）与全量 Showdown（`id="phase-1"`）碰撞、
 * 叠加 `stream-fadein.js` 未向 `morphdom` 传递 `{ getNodeKey: () => undefined }` 导致的顶部重复空标题堆叠：
 * - 仅在 `.mes_reasoning` 内确实存在重复标题 `id` 时，才在 `final: true` 前移除该思维链块内 `h1..h6` 的临时 `id`；
 * - 随后的 `updateDom({ final: true })` 会立即写入最终全量 Showdown 的唯一标题 `id`，零副作用、零闪烁。
 */
export function sanitizeStreamingReasoningHeadingIds(doc = globalThis.document, messageId = null) {
  if (!doc || typeof doc.querySelector !== 'function') return 0;
  const chatEl = doc.getElementById?.('chat') || doc;
  const safeId =
    messageId !== null && messageId !== undefined && String(messageId).trim() !== ''
      ? String(messageId).trim().replace(/[^0-9a-zA-Z_-]/g, '')
      : '';
  let mesEl = null;
  if (safeId) {
    mesEl = chatEl.querySelector?.(`.mes[mesid="${safeId}"]`) || null;
  }
  if (!mesEl && typeof chatEl.querySelectorAll === 'function') {
    const allMes = Array.from(chatEl.querySelectorAll('.mes'));
    if (safeId) {
      mesEl = allMes.find(n => String(n?.getAttribute?.('mesid') ?? '') === safeId) || null;
    }
    if (!mesEl) {
      mesEl = allMes.find(n => n?.classList?.contains?.('last_mes')) || null;
    }
  }
  if (!mesEl) {
    mesEl = chatEl.querySelector?.('.mes.last_mes') || null;
  }
  const reasoningEl = mesEl?.querySelector?.('.mes_reasoning') || null;
  if (!reasoningEl) return 0;

  let headings =
    typeof reasoningEl.querySelectorAll === 'function'
      ? Array.from(reasoningEl.querySelectorAll('h1, h2, h3, h4, h5, h6'))
      : [];
  if (headings.length === 0 && reasoningEl.children?.length > 0) {
    headings = Array.from(reasoningEl.children).filter(n =>
      /^H[1-6]$/.test(String(n?.tagName || '').toUpperCase()),
    );
  }
  if (headings.length < 2) return 0;

  const seenIds = new Set();
  let hasDuplicateId = false;
  for (const h of headings) {
    const id = String(h?.getAttribute?.('id') || '').trim();
    if (!id) continue;
    if (seenIds.has(id)) {
      hasDuplicateId = true;
      break;
    }
    seenIds.add(id);
  }
  if (!hasDuplicateId) return 0;

  let removed = 0;
  for (const h of headings) {
    if (h?.getAttribute?.('id') || h?.id) {
      if (typeof h.removeAttribute === 'function') {
        h.removeAttribute('id');
      }
      if (h.id) {
        h.id = '';
      }
      removed += 1;
    }
  }
  return removed;
}

export function partitionChatMessages(messages, awakeTail = AWAKE_TAIL_COUNT) {
  const list = Array.from(messages || []);
  if (list.length < HIBERNATE_MIN_TOTAL) {
    return { hibernate: [], awake: list };
  }
  const splitIdx = Math.max(0, list.length - Math.max(1, awakeTail));
  return {
    hibernate: list.slice(0, splitIdx),
    awake: list.slice(splitIdx),
  };
}

/**
 * 从 HTML 或消息原文中安全提取 <style>...</style> 纯 CSS 内容（剥除任何闭合逃逸标记）。
 */
export function extractSafeStyleCss(rawText = '') {
  const src = String(rawText || '');
  if (!src || !/<style\b/i.test(src)) return '';
  const blocks = [];
  const regex = /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi;
  let match;
  while ((match = regex.exec(src)) !== null) {
    const css = String(match[1] || '')
      .replace(/<\/style/gi, '')
      .trim();
    if (css) blocks.push(css);
  }
  return blocks.join('\n\n');
}

/**
 * 生成顶部「展开更早楼层」横条文案。
 */
export function formatShowMoreLabel(hiddenFloorCount, loadStepFloors = 20) {
  const remain = Math.max(0, Math.floor(Number(hiddenFloorCount) || 0));
  const step = Math.max(1, Math.floor(Number(loadStepFloors) || 20));
  if (remain <= 0) return '';
  if (remain <= step) {
    return `↑ 展开上方剩余 ${remain} 楼历史对话`;
  }
  return `↑ 展开前 ${step} 楼（上方还有 ${remain} 楼已收起防卡顿）`;
}

function getDirectMesNodes(chatEl) {
  if (!chatEl) return [];
  if (chatEl.children && typeof chatEl.children.length === 'number') {
    const out = [];
    for (let i = 0; i < chatEl.children.length; i += 1) {
      const child = chatEl.children[i];
      if (child?.classList?.contains?.('mes')) {
        out.push(child);
      }
    }
    return out;
  }
  return typeof chatEl.querySelectorAll === 'function'
    ? Array.from(chatEl.querySelectorAll(':scope > .mes'))
    : [];
}

function findDirectShowMoreEl(chatEl) {
  if (!chatEl) return null;
  if (chatEl.children && typeof chatEl.children.length === 'number') {
    for (let i = 0; i < chatEl.children.length; i += 1) {
      const child = chatEl.children[i];
      if (String(child?.id || '') === 'show_more_messages') {
        return child;
      }
    }
    return null;
  }
  return chatEl.querySelector?.('#show_more_messages') || null;
}

function isNearChatBottom(chatEl, threshold = 260) {
  if (!chatEl) return true;
  const scrollH = Number(chatEl.scrollHeight) || 0;
  const clientH = Number(chatEl.clientHeight) || 0;
  const scrollTop = Number(chatEl.scrollTop) || 0;
  if (scrollH <= 0 || clientH <= 0 || scrollH <= clientH + 4) return true;
  return scrollH - scrollTop - clientH <= threshold;
}

function isMesProtectedFromPrune(mesNode) {
  if (!mesNode) return false;
  if (mesNode.classList?.contains?.('selected') || mesNode.classList?.contains?.('last_mes')) {
    return true;
  }
  if (typeof mesNode.querySelector === 'function' && mesNode.querySelector('textarea')) {
    return true;
  }
  return false;
}

function measureMesRenderedHeight(mesNode) {
  if (!mesNode) return 0;
  let h = Number(mesNode.offsetHeight) || 0;
  if (!(h > 0) && typeof mesNode.getBoundingClientRect === 'function') {
    h = Number(mesNode.getBoundingClientRect()?.height) || 0;
  }
  const rounded = Math.round(h);
  return Number.isFinite(rounded) && rounded >= 40 ? rounded : 0;
}

function cacheMesIntrinsicHeight(mesNode, heightPx) {
  const rounded = Math.round(Number(heightPx) || 0);
  if (!mesNode || !Number.isFinite(rounded) || rounded < 40) return;
  const val = `${rounded}px`;
  if (typeof mesNode.style?.setProperty === 'function') {
    if (mesNode.style.getPropertyValue?.('--stm-floor-h') !== val) {
      mesNode.style.setProperty('--stm-floor-h', val);
    }
  }
}

export function createPerfEngine({
  store,
  getContext = null,
  root = globalThis,
  loadMoreFloors = null,
}) {
  let active = false;
  let chatChildObserver = null;
  let observedChatEl = null;
  let intersectionObserver = null;
  let intersectionObserverMode = '';
  let contentVisibilityHibernationEnabled = false;
  let syncRaf = 0;
  let scrollSettleTimer = 0;
  let keyboardSettleTimers = [];
  let dockRepaintRaf = 0;
  let stableViewportHeight = 0;
  let liveVhApplied = false;
  let mutatingInternal = false;
  let expandingBusy = false;
  let userExpandedHistory = false;
  let lastExpandAt = 0;
  let savedHostTruncation = null;
  let savedHostStreamingFps = null;
  let cachedZeroChatKey = '';
  let cachedZeroCss = '';
  let hostScriptBridgePromise = null;
  let cachedShowMoreFn = typeof loadMoreFloors === 'function' ? loadMoreFloors : null;

  let trackedOffscreenNodes = new WeakSet();
  let awakeIntersectingNodes = new WeakSet();
  const decodedImgDoneNodes = new WeakSet();
  const cleanups = [];
  let chatBoundCleanup = null;

  const resolveCtx = () => {
    if (typeof getContext === 'function') return getContext();
    return root?.SillyTavern?.getContext?.() || null;
  };

  function currentChatIdentity() {
    const ctx = resolveCtx();
    if (!ctx) return '';
    const chatId = ctx.chatId ?? ctx.getCurrentChatId?.() ?? '';
    const entity = ctx.groupId || ctx.characterId || '';
    return `${entity}::${chatId}`;
  }

  async function warmHostShowMoreFn() {
    if (typeof cachedShowMoreFn === 'function') return cachedShowMoreFn;
    try {
      hostScriptBridgePromise ||= import('/script.js');
      const mod = await hostScriptBridgePromise;
      if (typeof mod?.showMoreMessages === 'function') {
        cachedShowMoreFn = mod.showMoreMessages;
        return cachedShowMoreFn;
      }
    } catch {
      // ignore dynamic import fallback in isolated test runtimes
    }
    return null;
  }

  function getTurboWindowSettings() {
    const s = store.get();
    const tc = s?.turboConfig || {};
    const yieldedToHost = shouldYieldChatDomToHost(root, root?.document, resolveCtx());
    const enabled = Boolean(
      active &&
        !yieldedToHost &&
        s?.shellEnabled &&
        s?.modules?.turbo &&
        tc.floorWindowEnabled !== false,
    );
    const isMobile = Boolean(detectPlatform(root).isMobile);
    const keepFloors = resolveEffectiveKeepFloors(tc.keepFloors, isMobile);
    const loadStepFloors = Math.max(5, Math.min(100, Math.round(Number(tc.loadStepFloors) || 20)));
    return {
      enabled,
      yieldedToHost,
      keepFloors,
      loadStepFloors,
      isMobile,
      isAutoKeep: !(Number(tc.keepFloors) >= MIN_KEEP_FLOORS),
    };
  }

  function syncHostPerfSettings() {
    const ctx = resolveCtx();
    const pu = ctx?.powerUserSettings;
    if (!pu || typeof pu !== 'object') return;

    const { enabled, keepFloors, yieldedToHost } = getTurboWindowSettings();
    if (enabled) {
      if (savedHostTruncation === null) {
        savedHostTruncation = pu.chat_truncation;
      }
      if (pu.chat_truncation !== keepFloors) {
        pu.chat_truncation = keepFloors;
      }
    } else if (savedHostTruncation !== null) {
      pu.chat_truncation = savedHostTruncation;
      savedHostTruncation = null;
    }

    // 仅在普通手机浏览器温和节流过高流式重排帧率（30fps -> 15fps）；
    // 电脑端与 TauriTavern（TT 已自带原生 streaming-render-policy 调度器）100% 零改动！
    const isMobile = Boolean(detectPlatform(root).isMobile);
    if (active && isMobile && !yieldedToHost) {
      const curFps = Number(pu.streaming_fps);
      if (Number.isFinite(curFps) && curFps > MOBILE_STREAMING_FPS_CAP) {
        if (savedHostStreamingFps === null) {
          savedHostStreamingFps = curFps;
        }
        pu.streaming_fps = MOBILE_STREAMING_FPS_CAP;
      }
    } else if (savedHostStreamingFps !== null) {
      pu.streaming_fps = savedHostStreamingFps;
      savedHostStreamingFps = null;
    }
  }

  function removeFloorZeroStyleAnchor() {
    const doc = root?.document;
    doc?.getElementById?.(FLOOR0_STYLE_ANCHOR_ID)?.remove?.();
  }

  function captureRenderedFloorZeroStyle(mesZeroNode) {
    if (!mesZeroNode || typeof mesZeroNode.querySelectorAll !== 'function') return '';
    const styleEls = mesZeroNode.querySelectorAll('style');
    if (!styleEls || !styleEls.length) return '';
    const parts = [];
    for (const st of styleEls) {
      const css = String(st.textContent || '')
        .replace(/<\/style/gi, '')
        .trim();
      if (css) parts.push(css);
    }
    return parts.join('\n\n');
  }

  function syncFloorZeroStyleAnchor(chatEl) {
    const doc = root?.document;
    if (!doc || !active) {
      removeFloorZeroStyleAnchor();
      return;
    }

    const chatKey = currentChatIdentity();
    if (chatKey !== cachedZeroChatKey) {
      cachedZeroChatKey = chatKey;
      cachedZeroCss = '';
    }

    const mesNodes = getDirectMesNodes(chatEl);
    const mesZero = mesNodes.find(n => String(n?.getAttribute?.('mesid') ?? '') === '0') || null;
    if (mesZero) {
      const renderedCss = captureRenderedFloorZeroStyle(mesZero);
      if (renderedCss) {
        cachedZeroCss = renderedCss;
      }
      // 第 0 楼本身已在 DOM 内，移除驻留副本避免重复叠加
      removeFloorZeroStyleAnchor();
      return;
    }

    if (!mesNodes.length) {
      removeFloorZeroStyleAnchor();
      return;
    }

    let cssToPin = cachedZeroCss;
    if (!cssToPin) {
      const rawZeroMes = resolveCtx()?.chat?.[0]?.mes;
      if (typeof rawZeroMes === 'string' && rawZeroMes) {
        cssToPin = extractSafeStyleCss(rawZeroMes);
        if (cssToPin) cachedZeroCss = cssToPin;
      }
    }

    if (!cssToPin) {
      removeFloorZeroStyleAnchor();
      return;
    }

    let anchor = doc.getElementById?.(FLOOR0_STYLE_ANCHOR_ID);
    if (!anchor) {
      anchor = doc.createElement('style');
      anchor.id = FLOOR0_STYLE_ANCHOR_ID;
      anchor.setAttribute('data-stm-floor0-guard', '1');
      (doc.head || doc.documentElement || doc.body)?.append?.(anchor);
    }
    if (anchor.textContent !== cssToPin) {
      anchor.textContent = cssToPin;
    }
  }

  function syncShowMoreBanner(chatEl) {
    if (!chatEl) return;
    const { enabled, yieldedToHost, loadStepFloors } = getTurboWindowSettings();
    if (yieldedToHost) return;
    const mesNodes = getDirectMesNodes(chatEl);
    const showMoreEl = findDirectShowMoreEl(chatEl);

    if (!mesNodes.length) return;
    const firstMesId = Number(mesNodes[0]?.getAttribute?.('mesid'));
    if (!Number.isFinite(firstMesId) || firstMesId <= 0) {
      if (showMoreEl && enabled) {
        mutatingInternal = true;
        try {
          showMoreEl.remove?.();
        } finally {
          mutatingInternal = false;
        }
      }
      return;
    }

    if (!enabled) {
      if (showMoreEl && showMoreEl.dataset?.stmManagedBanner === '1') {
        delete showMoreEl.dataset.stmManagedBanner;
        showMoreEl.textContent = 'Show more messages';
      }
      return;
    }

    const label = formatShowMoreLabel(firstMesId, loadStepFloors);
    let banner = showMoreEl;
    mutatingInternal = true;
    try {
      if (!banner) {
        const doc = root?.document;
        if (!doc) return;
        banner = doc.createElement('div');
        banner.id = 'show_more_messages';
        if (typeof chatEl.prepend === 'function') {
          chatEl.prepend(banner);
        } else if (typeof chatEl.insertBefore === 'function') {
          chatEl.insertBefore(banner, chatEl.firstChild || null);
        }
      }
      if (banner.dataset) {
        banner.dataset.stmManagedBanner = '1';
      }
      if (banner.textContent !== label) {
        banner.textContent = label;
      }
    } finally {
      mutatingInternal = false;
    }
  }

  function pruneOverflowFloorsNow({ force = false } = {}) {
    const doc = root?.document;
    const chatEl = doc?.getElementById?.('chat');
    if (!chatEl || !active) return 0;

    const { enabled, yieldedToHost, keepFloors } = getTurboWindowSettings();
    if (yieldedToHost) {
      // TauriTavern / 宿主自带聊天 DOM 虚拟化（ChatSurface）时绝不增删 #chat 子节点，仅只读守护第 0 楼美化 <style>
      syncFloorZeroStyleAnchor(chatEl);
      return 0;
    }
    if (!enabled) {
      syncShowMoreBanner(chatEl);
      syncFloorZeroStyleAnchor(chatEl);
      return 0;
    }

    // 用户刚点过向上展开历史，或当前滚动条正在上方回看旧文时，绝不抽走正在阅读的楼层！
    if (!force && (expandingBusy || userExpandedHistory || !isNearChatBottom(chatEl, 260))) {
      syncShowMoreBanner(chatEl);
      syncFloorZeroStyleAnchor(chatEl);
      return 0;
    }

    const mesNodes = getDirectMesNodes(chatEl);
    if (mesNodes.length <= keepFloors) {
      syncShowMoreBanner(chatEl);
      syncFloorZeroStyleAnchor(chatEl);
      return 0;
    }

    const wantRemove = mesNodes.length - keepFloors;
    let safeRemoveCount = 0;
    for (let i = 0; i < wantRemove; i += 1) {
      if (isMesProtectedFromPrune(mesNodes[i])) break;
      safeRemoveCount += 1;
    }

    if (safeRemoveCount <= 0) {
      syncShowMoreBanner(chatEl);
      syncFloorZeroStyleAnchor(chatEl);
      return 0;
    }

    const prevScrollH = Number(chatEl.scrollHeight) || 0;
    const prevTop = Number(chatEl.scrollTop) || 0;
    const wasAtVeryBottom = isNearChatBottom(chatEl, 48);

    mutatingInternal = true;
    try {
      for (let i = 0; i < safeRemoveCount; i += 1) {
        const node = mesNodes[i];
        if (String(node?.getAttribute?.('mesid') ?? '') === '0') {
          const renderedZeroCss = captureRenderedFloorZeroStyle(node);
          if (renderedZeroCss) cachedZeroCss = renderedZeroCss;
        }
        if (intersectionObserver && trackedOffscreenNodes.has(node)) {
          intersectionObserver.unobserve(node);
          trackedOffscreenNodes.delete(node);
        }
        awakeIntersectingNodes.delete(node);
        node?.remove?.();
      }
    } finally {
      mutatingInternal = false;
    }

    syncShowMoreBanner(chatEl);
    syncFloorZeroStyleAnchor(chatEl);

    // 滚动高度无感补偿，确保底栏阅读视线 0 像素跳动
    const nextScrollH = Number(chatEl.scrollHeight) || 0;
    if (wasAtVeryBottom && nextScrollH > 0) {
      chatEl.scrollTop = Math.max(0, nextScrollH - (Number(chatEl.clientHeight) || 0));
    } else if (prevScrollH > nextScrollH && prevTop > 0) {
      chatEl.scrollTop = Math.max(0, prevTop - (prevScrollH - nextScrollH));
    }

    return safeRemoveCount;
  }

  function optimizeOffscreenImages(mesNode) {
    if (!mesNode || decodedImgDoneNodes.has(mesNode) || typeof mesNode.querySelectorAll !== 'function') {
      return;
    }
    decodedImgDoneNodes.add(mesNode);
    const imgs = mesNode.querySelectorAll('img');
    for (const img of imgs) {
      if (!img.getAttribute?.('decoding')) {
        img.setAttribute?.('decoding', 'async');
      }
    }
  }

  function isTypingElement(el) {
    if (!el) return false;
    const tag = String(el.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return true;
    if (el.isContentEditable) return true;
    if (typeof el.matches === 'function') {
      return el.matches('input, textarea, [contenteditable="true"], [role="textbox"]');
    }
    return false;
  }

  function clearKeyboardSettleTimers() {
    while (keyboardSettleTimers.length > 0) {
      const tid = keyboardSettleTimers.pop();
      clearTimeout(tid);
    }
    if (dockRepaintRaf) {
      if (typeof root?.cancelAnimationFrame === 'function') {
        root.cancelAnimationFrame(dockRepaintRaf);
      } else {
        clearTimeout(dockRepaintRaf);
      }
      dockRepaintRaf = 0;
    }
  }

  function hasOpenMobileOverlay(doc) {
    return Boolean(
      doc?.body?.classList?.contains?.('stm-native-drawer-open') ||
        doc?.body?.classList?.contains?.('stm-dock-open'),
    );
  }

  function nudgeOpenFixedDocksRepaint(doc) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return;
    const docks = Array.from(
      doc.querySelectorAll(
        '.stm-api-dock:not([hidden]), .stm-preset-dock:not([hidden]), .stm-reader-dock:not([hidden]), .stm-char-world-dock:not([hidden])',
      ),
    );
    if (docks.length === 0) return;
    const touched = [];
    for (const d of docks) {
      if (!d?.style) continue;
      if (!d.style.transform) {
        d.style.transform = 'translate3d(0, 0, 0)';
        touched.push(d);
      }
    }
    if (touched.length === 0) return;
    const req = root?.requestAnimationFrame || (fn => setTimeout(fn, 16));
    if (dockRepaintRaf) {
      if (typeof root?.cancelAnimationFrame === 'function') root.cancelAnimationFrame(dockRepaintRaf);
      else clearTimeout(dockRepaintRaf);
    }
    dockRepaintRaf = req(() => {
      dockRepaintRaf = 0;
      for (const d of touched) {
        if (d?.style && d.style.transform === 'translate3d(0, 0, 0)') {
          d.style.transform = '';
        }
      }
    });
  }

  function isEditingChatMessage(doc) {
    const activeEl = doc?.activeElement;
    if (!activeEl) return false;
    if (activeEl.classList?.contains?.('edit_textarea')) return true;
    try {
      return Boolean(activeEl.closest?.('#chat .edit_textarea'));
    } catch {
      return false;
    }
  }

  function isChatComposerFocused(doc) {
    const activeEl = doc?.activeElement;
    if (!activeEl) return false;
    if (activeEl.id === 'send_textarea') return true;
    try {
      return Boolean(activeEl.closest?.('#send_textarea'));
    } catch {
      return false;
    }
  }

  function measureSheldHeight(doc) {
    const sheldEl = doc?.getElementById?.('sheld');
    if (!sheldEl || typeof sheldEl.getBoundingClientRect !== 'function') return 0;
    try {
      return Math.round(Number(sheldEl.getBoundingClientRect()?.height || 0));
    } catch {
      return 0;
    }
  }

  // 仅当设备为非 iOS 移动端、软键盘已真实压矮布局视口（stableViewportHeight - innerHeight >= 100，即真 adjustResize），
  // 非浮层视觉视口键盘（innerHeight - visualViewport.height <= 48），且 #sheld 实际高度确实已随键盘收缩时，
  // 才允许在聚焦主输入栏 / 聊天编辑框期间锁定根滚动并归零 scrollY；
  // 刚 focusin 瞬间、iOS Safari、以及 GeckoView/SillyDroid 中 100dvh 未随键盘收缩的场景必须放行，防止软键盘遮挡输入框。
  function canClampChatInputRootScroll(platform) {
    if (!platform?.isMobile || platform.isIOS) return false;
    const vvH = Number(root?.visualViewport?.height || 0);
    const innerH = Number(root?.innerHeight || root?.document?.documentElement?.clientHeight || 0);
    if (innerH <= 0) return false;
    if (vvH > 0 && innerH - vvH > 48) {
      return false;
    }
    if (stableViewportHeight <= 0 || stableViewportHeight - innerH < 100) {
      return false;
    }
    const sheldH = measureSheldHeight(root?.document);
    if (sheldH > 0 && sheldH > innerH + 24 && !liveVhApplied) {
      return false;
    }
    return true;
  }

  function syncComposerScrollLockClass(doc, platform) {
    if (!doc?.body?.classList) return;
    const canClamp = Boolean(active && canClampChatInputRootScroll(platform));
    const shouldLockComposer = Boolean(canClamp && isChatComposerFocused(doc));
    const shouldLockEdit = Boolean(canClamp && isEditingChatMessage(doc));
    setClassIfChanged(doc.body, 'stm-composer-scroll-lock', shouldLockComposer);
    setClassIfChanged(doc.documentElement, 'stm-composer-scroll-lock', shouldLockComposer);
    setClassIfChanged(doc.body, 'stm-edit-textarea-focus', shouldLockEdit);
    setClassIfChanged(doc.documentElement, 'stm-edit-textarea-focus', shouldLockEdit);
  }

  function resetMobileOverlayRootScroll({
    forceDockRepaint = false,
    allowChatEdit = false,
    allowChatComposer = false,
  } = {}) {
    const doc = root?.document;
    if (!doc || !active) return false;
    const platform = detectPlatform(root);
    const inOverlay = hasOpenMobileOverlay(doc);
    const canClampChatInput = canClampChatInputRootScroll(platform);
    const inChatEdit = allowChatEdit && canClampChatInput && isEditingChatMessage(doc);
    const inChatComposer = allowChatComposer && canClampChatInput && isChatComposerFocused(doc);
    if (!platform.isMobile || (!inOverlay && !inChatEdit && !inChatComposer)) return false;

    const rootScrollY = Number(root?.scrollY || doc.documentElement?.scrollTop || doc.body?.scrollTop || 0);
    const vvOffsetTop = Number(root?.visualViewport?.offsetTop || 0);
    const hasDrift = rootScrollY > 0 || vvOffsetTop > 0;
    if (hasDrift || (forceDockRepaint && inOverlay)) {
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
      if (inOverlay && (platform.isIOS || hasDrift)) {
        nudgeOpenFixedDocksRepaint(doc);
      }
      return true;
    }
    return false;
  }

  function syncStableViewportHeight() {
    const doc = root?.document;
    if (!doc || !active) return;

    const vv = root?.visualViewport;
    const rawHeight = Math.round(
      Number(root?.innerHeight || doc.documentElement?.clientHeight || vv?.height || 0),
    );
    if (rawHeight <= 0) return;

    const platform = detectPlatform(root);
    const typing = isTypingElement(doc.activeElement);

    // 移动端弹起软键盘时保持唤醒前的完整屏幕高度，防止底图与原生 #bg1 被压扁闪烁
    if (!platform.isMobile || !typing || rawHeight > stableViewportHeight || stableViewportHeight === 0) {
      if (Math.abs(rawHeight - stableViewportHeight) >= 2) {
        stableViewportHeight = rawHeight;
        doc.documentElement.style.setProperty('--stm-stable-vh', `${stableViewportHeight}px`);
      }
    }

    // 兼容 SillyDroid / GeckoView（adjustResize 已收缩 window.innerHeight，但 CSS 100dvh 仍卡在全屏高度）：
    // 实测 #sheld 仍比收缩后的 innerHeight 高出 24px 以上时，仅在输入期间同步 --stm-live-vh 把 #sheld 优雅收在键盘上方，
    // 失焦或键盘收起立即移除，对正常 100dvh 浏览器与 iOS 零干预。
    const vvH = Number(vv?.height || 0);
    const isShrunkLayoutKb = Boolean(
      platform.isMobile &&
        !platform.isIOS &&
        typing &&
        stableViewportHeight > 0 &&
        rawHeight > 200 &&
        stableViewportHeight - rawHeight >= 100 &&
        !(vvH > 0 && rawHeight - vvH > 48),
    );
    const sheldH = isShrunkLayoutKb ? measureSheldHeight(doc) : 0;
    if (isShrunkLayoutKb && (liveVhApplied || (sheldH > 0 && sheldH > rawHeight + 24))) {
      liveVhApplied = true;
      doc.documentElement.style.setProperty('--stm-live-vh', `${rawHeight}px`);
    } else if (liveVhApplied) {
      liveVhApplied = false;
      doc.documentElement.style.removeProperty('--stm-live-vh');
    }

    syncComposerScrollLockClass(doc, platform);

    // 移动端在原生抽屉、伴侣工作台，或安卓缩视口键盘聚焦聊天编辑框/主输入框时归零误滚偏移；
    // iOS Safari 聚焦聊天输入时自动放行，让系统顺利把输入框顶至键盘上方
    const canClampChatInput = canClampChatInputRootScroll(platform);
    if (
      platform.isMobile &&
      (hasOpenMobileOverlay(doc) ||
        (canClampChatInput && (isEditingChatMessage(doc) || isChatComposerFocused(doc))))
    ) {
      resetMobileOverlayRootScroll({
        forceDockRepaint: !typing && platform.isIOS,
        allowChatEdit: canClampChatInput,
        allowChatComposer: canClampChatInput,
      });
    }
  }

  function syncMobileTurboClass() {
    const doc = root?.document;
    if (!doc) return;
    if (!active) {
      for (const cls of [
        'stm-turbo-active',
        'stm-turbo-mobile',
        'stm-ios-device',
        'stm-composer-scroll-lock',
        'stm-edit-textarea-focus',
      ]) {
        setClassIfChanged(doc.body, cls, false);
      }
      setClassIfChanged(doc.documentElement, 'stm-ios-device', false);
      setClassIfChanged(doc.documentElement, 'stm-composer-scroll-lock', false);
      setClassIfChanged(doc.documentElement, 'stm-edit-textarea-focus', false);
      return;
    }
    const platform = detectPlatform(root);
    setClassIfChanged(doc.body, 'stm-turbo-active', true);
    setClassIfChanged(doc.body, 'stm-turbo-mobile', Boolean(platform.isMobile));
    setClassIfChanged(doc.body, 'stm-ios-device', Boolean(platform.isIOS));
    setClassIfChanged(doc.documentElement, 'stm-ios-device', Boolean(platform.isIOS));
    syncComposerScrollLockClass(doc, platform);
  }

  function setMesIframesPaused(mesNode, paused) {
    if (!mesNode || typeof mesNode.querySelectorAll !== 'function') return;
    const iframes = mesNode.querySelectorAll('iframe');
    if (!iframes || !iframes.length) return;
    for (const frame of iframes) {
      try {
        const idoc = frame?.contentDocument;
        const rootEl = idoc?.documentElement;
        if (!idoc || !rootEl) continue;
        if (paused) {
          if (!idoc.getElementById?.(IFRAME_HIBERNATE_STYLE_ID)) {
            const st = idoc.createElement('style');
            st.id = IFRAME_HIBERNATE_STYLE_ID;
            st.textContent =
              'html[data-stm-iframe-paused="1"] *, html[data-stm-iframe-paused="1"] *::before, html[data-stm-iframe-paused="1"] *::after { animation-play-state: paused !important; transition: none !important; }';
            (idoc.head || rootEl)?.append?.(st);
          }
          if (rootEl.dataset) rootEl.dataset.stmIframePaused = '1';
          else rootEl.setAttribute?.('data-stm-iframe-paused', '1');
        } else if (rootEl.dataset && 'stmIframePaused' in rootEl.dataset) {
          delete rootEl.dataset.stmIframePaused;
        } else {
          rootEl.removeAttribute?.('data-stm-iframe-paused');
        }
      } catch {
        // 跨域 iframe 静默跳过，零报错
      }
    }
  }

  function resetIntersectionObserver() {
    intersectionObserver?.disconnect();
    intersectionObserver = null;
    intersectionObserverMode = '';
    trackedOffscreenNodes = new WeakSet();
    awakeIntersectingNodes = new WeakSet();
  }

  function ensureIntersectionObserver(chatEl, { isDesktop = false, rootMargin = '1200px 0px 1200px 0px' } = {}) {
    if (typeof root?.IntersectionObserver !== 'function' || !chatEl) return null;
    const nextMode = isDesktop ? 'desktop' : 'mobile';
    if (intersectionObserver && intersectionObserverMode === nextMode) return intersectionObserver;
    if (intersectionObserver) {
      resetIntersectionObserver();
    }

    intersectionObserverMode = nextMode;
    intersectionObserver = new root.IntersectionObserver(
      entries => {
        for (const entry of entries) {
          const node = entry.target;
          if (!node?.dataset) continue;
          if (entry.isIntersecting) {
            awakeIntersectingNodes.add(node);
            delete node.dataset.stmOffscreen;
            // 进入预热缓冲区即提前唤醒楼层，杜绝向上翻看旧消息时进入视口瞬间因 content-visibility 解冻闪白
            node.classList?.remove?.('stm-mes-hibernate');
            setMesIframesPaused(node, false);
            const rectH = Math.round(Number(entry.boundingClientRect?.height) || 0);
            if (rectH >= 40) {
              cacheMesIntrinsicHeight(node, rectH);
            }
          } else {
            awakeIntersectingNodes.delete(node);
            node.dataset.stmOffscreen = '1';
            setMesIframesPaused(node, true);
            const rectH = Math.round(Number(entry.boundingClientRect?.height) || 0);
            if (rectH >= 40) {
              cacheMesIntrinsicHeight(node, rectH);
            }
            if (
              contentVisibilityHibernationEnabled &&
              !node.classList?.contains?.('last_mes') &&
              !node.classList?.contains?.('selected')
            ) {
              node.classList?.add?.('stm-mes-hibernate');
            }
          }
        }
      },
      {
        root: chatEl,
        rootMargin,
        threshold: 0,
      },
    );
    return intersectionObserver;
  }

  function applyChatHibernationNow() {
    syncRaf = 0;
    const doc = root?.document;
    const chatEl = doc?.getElementById?.('chat');
    if (!chatEl || !active) return;

    const { yieldedToHost } = getTurboWindowSettings();
    if (yieldedToHost) {
      // 宿主（如 TauriTavern ChatSurface）接管聊天 DOM 虚拟化时，不注入 content-visibility / --stm-floor-h，
      // 仅保留零侵入的第 0 楼 <style> 守护与离屏图片异步解码，彻底杜绝 DOM projection 冲突
      contentVisibilityHibernationEnabled = false;
      syncFloorZeroStyleAnchor(chatEl);
      for (const mes of getDirectMesNodes(chatEl)) {
        optimizeOffscreenImages(mes);
      }
      return;
    }

    pruneOverflowFloorsNow();

    const allMes = getDirectMesNodes(chatEl);
    const isDesktop = isDesktopScrollEnvironment(root);
    const { allowContentVisibility, hibernate, observe, awake, rootMargin } = resolveHibernationPlan(
      allMes,
      { isDesktop },
    );
    contentVisibilityHibernationEnabled = allowContentVisibility;

    const io = observe.length > 0 ? ensureIntersectionObserver(chatEl, { isDesktop, rootMargin }) : null;

    if (!allowContentVisibility) {
      for (const mes of allMes) {
        if (mes.classList.contains('stm-mes-hibernate')) {
          mes.classList.remove('stm-mes-hibernate');
        }
      }
    }

    // 批量预读待休眠楼层的真实渲染高度，杜绝移动端长楼层切入 content-visibility:auto 时
    // 瞬间塌缩为默认 280px 导致 scrollHeight 骤缩、滚动位置被顶穿到底部最新楼层；
    // 若楼层已被 IntersectionObserver / 跳楼器唤醒在当前视口预热区内，SETTINGS_UPDATED 等后台刷新绝不重新压回休眠！
    const newlyHibernating = [];
    if (allowContentVisibility) {
      for (const mes of hibernate) {
        if (mes.classList.contains('stm-mes-hibernate')) continue;
        if (awakeIntersectingNodes.has(mes)) continue;
        if (io && trackedOffscreenNodes.has(mes) && mes.dataset?.stmOffscreen !== '1') continue;
        newlyHibernating.push([mes, measureMesRenderedHeight(mes)]);
      }
    }

    const needScrollGuard = newlyHibernating.length > 0;
    const prevScrollH = needScrollGuard ? Number(chatEl.scrollHeight) || 0 : 0;
    const prevScrollTop = needScrollGuard ? Number(chatEl.scrollTop) || 0 : 0;
    const wasAtBottom = needScrollGuard ? isNearChatBottom(chatEl, 48) : true;

    for (const [mes, measuredH] of newlyHibernating) {
      if (measuredH > 0) {
        cacheMesIntrinsicHeight(mes, measuredH);
      }
      mes.classList.add('stm-mes-hibernate');
    }

    for (const mes of observe) {
      optimizeOffscreenImages(mes);
      if (io && !trackedOffscreenNodes.has(mes)) {
        trackedOffscreenNodes.add(mes);
        io.observe(mes);
      }
    }

    for (const mes of awake) {
      if (mes.classList.contains('stm-mes-hibernate')) {
        mes.classList.remove('stm-mes-hibernate');
      }
      if (mes.dataset?.stmOffscreen) {
        delete mes.dataset.stmOffscreen;
      }
      setMesIframesPaused(mes, false);
      awakeIntersectingNodes.delete(mes);
      if (intersectionObserver && trackedOffscreenNodes.has(mes)) {
        intersectionObserver.unobserve(mes);
        trackedOffscreenNodes.delete(mes);
      }
    }

    if (needScrollGuard && prevScrollH > 0) {
      const nextScrollH = Number(chatEl.scrollHeight) || 0;
      const delta = nextScrollH - prevScrollH;
      if (wasAtBottom && nextScrollH > 0) {
        if (Math.abs(delta) >= 4 || !isNearChatBottom(chatEl, 24)) {
          chatEl.scrollTop = Math.max(0, nextScrollH - (Number(chatEl.clientHeight) || 0));
        }
      } else if (!wasAtBottom && nextScrollH > 0 && Math.abs(delta) >= 4) {
        chatEl.scrollTop = Math.max(0, prevScrollTop + delta);
      }
    }
  }

  function scheduleChatHibernation() {
    if (!active || syncRaf) return;
    const req = root?.requestAnimationFrame || (fn => setTimeout(fn, 16));
    syncRaf = req(applyChatHibernationNow);
  }

  function bindChatListeners(chatEl) {
    chatBoundCleanup?.();
    chatBoundCleanup = null;
    if (!chatEl || typeof chatEl.addEventListener !== 'function') return;

    const onChatClickCapture = evt => {
      if (!active) return;
      const { enabled, loadStepFloors } = getTurboWindowSettings();
      if (!enabled) return;

      const target = evt?.target;
      const hitBanner =
        String(target?.id || '') === 'show_more_messages' ||
        (typeof target?.closest === 'function' && target.closest('#show_more_messages'));
      if (!hitBanner) return;

      // 标记用户正在主动展开回看历史，防止展开出的旧楼层被立即收回
      userExpandedHistory = true;
      lastExpandAt = Date.now();

      if (typeof cachedShowMoreFn !== 'function') {
        void warmHostShowMoreFn();
        return;
      }

      // 必须在捕获阶段同步阻断冒泡，防止酒馆原生无参监听重复加载整百楼
      evt.preventDefault?.();
      evt.stopPropagation?.();
      evt.stopImmediatePropagation?.();
      if (expandingBusy) return;

      expandingBusy = true;
      void Promise.resolve(cachedShowMoreFn(loadStepFloors)).finally(() => {
        expandingBusy = false;
        lastExpandAt = Date.now();
        syncShowMoreBanner(chatEl);
        syncFloorZeroStyleAnchor(chatEl);
        scheduleChatHibernation();
      });
    };

    const onChatScroll = () => {
      if (!active || !userExpandedHistory) return;
      if (scrollSettleTimer) {
        clearTimeout(scrollSettleTimer);
      }
      scrollSettleTimer = setTimeout(() => {
        scrollSettleTimer = 0;
        if (!active || !userExpandedHistory || expandingBusy) return;
        if (Date.now() - lastExpandAt < 1800) return;
        if (isNearChatBottom(chatEl, 56)) {
          userExpandedHistory = false;
          pruneOverflowFloorsNow();
        }
      }, 420);
    };

    chatEl.addEventListener('click', onChatClickCapture, true);
    chatEl.addEventListener('scroll', onChatScroll, { passive: true });
    chatBoundCleanup = () => {
      chatEl.removeEventListener?.('click', onChatClickCapture, true);
      chatEl.removeEventListener?.('scroll', onChatScroll);
    };
  }

  function bindChatObserver() {
    const doc = root?.document;
    const chatEl = doc?.getElementById?.('chat');
    if (!chatEl) return;

    if (observedChatEl === chatEl && (chatChildObserver || typeof root?.MutationObserver !== 'function')) {
      scheduleChatHibernation();
      return;
    }

    chatChildObserver?.disconnect();
    resetIntersectionObserver();
    observedChatEl = chatEl;

    bindChatListeners(chatEl);

    if (typeof root?.MutationObserver === 'function') {
      // 严格仅监听 #chat 直接子楼层增删，绝不开 subtree:true，流式逐字输出零回调开销！
      chatChildObserver = new root.MutationObserver(() => {
        if (mutatingInternal) return;
        scheduleChatHibernation();
      });
      chatChildObserver.observe(chatEl, { childList: true, subtree: false });
    }
    scheduleChatHibernation();
  }

  function clearHibernationMarks() {
    const doc = root?.document;
    if (!doc) return;
    const chatEl = doc.getElementById?.('chat');
    for (const mes of getDirectMesNodes(chatEl)) {
      mes.classList?.remove?.('stm-mes-hibernate');
      mes.style?.removeProperty?.('--stm-floor-h');
      if (mes.dataset?.stmOffscreen) {
        delete mes.dataset.stmOffscreen;
      }
      setMesIframesPaused(mes, false);
    }
    const banner = findDirectShowMoreEl(chatEl);
    if (banner?.dataset?.stmManagedBanner === '1') {
      delete banner.dataset.stmManagedBanner;
      banner.textContent = 'Show more messages';
    }
    removeFloorZeroStyleAnchor();
  }

  function startEngine() {
    void warmHostShowMoreFn();
    if (active) {
      syncHostPerfSettings();
      syncMobileTurboClass();
      syncStableViewportHeight();
      bindChatObserver();
      return;
    }
    active = true;
    syncHostPerfSettings();
    syncMobileTurboClass();
    syncStableViewportHeight();
    bindChatObserver();

    const onResize = () => {
      syncHostPerfSettings();
      syncMobileTurboClass();
      syncStableViewportHeight();
      const nextMode = isDesktopScrollEnvironment(root) ? 'desktop' : 'mobile';
      if (intersectionObserverMode && intersectionObserverMode !== nextMode) {
        scheduleChatHibernation();
      }
    };
    root?.addEventListener?.('resize', onResize, { passive: true });
    cleanups.push(() => root?.removeEventListener?.('resize', onResize));

    if (root?.visualViewport) {
      const onVvScroll = () => {
        const d = root?.document;
        if (!d || !active) return;
        const platform = detectPlatform(root);
        syncComposerScrollLockClass(d, platform);
        if (canClampChatInputRootScroll(platform) && (isEditingChatMessage(d) || isChatComposerFocused(d))) {
          resetMobileOverlayRootScroll({
            forceDockRepaint: false,
            allowChatEdit: true,
            allowChatComposer: true,
          });
          return;
        }
        if (isTypingElement(d.activeElement)) return;
        resetMobileOverlayRootScroll({ forceDockRepaint: false });
      };
      root.visualViewport.addEventListener('resize', syncStableViewportHeight, { passive: true });
      root.visualViewport.addEventListener('scroll', onVvScroll, { passive: true });
      cleanups.push(() => root.visualViewport.removeEventListener('resize', syncStableViewportHeight));
      cleanups.push(() => root.visualViewport.removeEventListener('scroll', onVvScroll));
    }

    const doc = root?.document;
    if (doc && typeof doc.addEventListener === 'function') {
      const onOverlayFocusIn = evt => {
        clearKeyboardSettleTimers();
        if (!active) return;
        const platform = detectPlatform(root);
        syncStableViewportHeight();
        const t = evt?.target;
        const composerOrEdit =
          t?.id === 'send_textarea' ||
          t?.classList?.contains?.('edit_textarea') ||
          isChatComposerFocused(doc) ||
          isEditingChatMessage(doc);
        if (!platform.isMobile || platform.isIOS || !composerOrEdit) return;
        if (canClampChatInputRootScroll(platform)) {
          resetMobileOverlayRootScroll({
            forceDockRepaint: false,
            allowChatEdit: true,
            allowChatComposer: true,
          });
        }
        for (const delayMs of [80, 240]) {
          const tid = setTimeout(() => {
            keyboardSettleTimers = keyboardSettleTimers.filter(id => id !== tid);
            if (!active) return;
            syncStableViewportHeight();
          }, delayMs);
          keyboardSettleTimers.push(tid);
        }
      };
      const onOverlayFocusOut = evt => {
        if (!active || !isTypingElement(evt?.target)) return;
        const platform = detectPlatform(root);
        syncComposerScrollLockClass(doc, platform);
        if (liveVhApplied) {
          const tid = setTimeout(() => {
            keyboardSettleTimers = keyboardSettleTimers.filter(id => id !== tid);
            if (active) syncStableViewportHeight();
          }, 80);
          keyboardSettleTimers.push(tid);
        }
        if (!platform.isMobile || !hasOpenMobileOverlay(doc)) return;
        clearKeyboardSettleTimers();
        for (const delayMs of [80, 260]) {
          const tid = setTimeout(() => {
            keyboardSettleTimers = keyboardSettleTimers.filter(id => id !== tid);
            if (!active || isTypingElement(doc.activeElement)) return;
            resetMobileOverlayRootScroll({ forceDockRepaint: true });
          }, delayMs);
          keyboardSettleTimers.push(tid);
        }
      };
      doc.addEventListener('focusin', onOverlayFocusIn, true);
      doc.addEventListener('focusout', onOverlayFocusOut, true);
      cleanups.push(() => doc.removeEventListener('focusin', onOverlayFocusIn, true));
      cleanups.push(() => doc.removeEventListener('focusout', onOverlayFocusOut, true));
    }
  }

  function stopEngine() {
    if (!active) {
      syncHostPerfSettings();
      return;
    }
    active = false;
    userExpandedHistory = false;
    expandingBusy = false;
    lastExpandAt = 0;

    if (syncRaf) {
      if (typeof root?.cancelAnimationFrame === 'function') {
        root.cancelAnimationFrame(syncRaf);
      } else {
        clearTimeout(syncRaf);
      }
      syncRaf = 0;
    }
    if (scrollSettleTimer) {
      clearTimeout(scrollSettleTimer);
      scrollSettleTimer = 0;
    }
    clearKeyboardSettleTimers();

    chatBoundCleanup?.();
    chatBoundCleanup = null;

    chatChildObserver?.disconnect();
    chatChildObserver = null;
    observedChatEl = null;

    resetIntersectionObserver();
    contentVisibilityHibernationEnabled = false;

    while (cleanups.length) {
      const off = cleanups.pop();
      off?.();
    }

    syncHostPerfSettings();
    clearHibernationMarks();
    const doc = root?.document;
    if (doc) {
      doc.body?.classList?.remove?.(
        'stm-turbo-active',
        'stm-turbo-mobile',
        'stm-ios-device',
        'stm-composer-scroll-lock',
        'stm-edit-textarea-focus',
      );
      doc.documentElement?.classList?.remove?.(
        'stm-ios-device',
        'stm-composer-scroll-lock',
        'stm-edit-textarea-focus',
      );
      doc.documentElement?.style?.removeProperty?.('--stm-stable-vh');
      doc.documentElement?.style?.removeProperty?.('--stm-live-vh');
    }
    stableViewportHeight = 0;
    liveVhApplied = false;
  }

  function handleChatChanged() {
    userExpandedHistory = false;
    cachedZeroChatKey = '';
    cachedZeroCss = '';
    if (!active) return;
    syncHostPerfSettings();
    pruneOverflowFloorsNow({ force: true });
    scheduleChatHibernation();
  }

  function handleGenerationEnded() {
    if (!active) return;
    const doc = root?.document;
    const chatEl = doc?.getElementById?.('chat');
    if (chatEl && isNearChatBottom(chatEl, 260)) {
      userExpandedHistory = false;
    }
    pruneOverflowFloorsNow();
    scheduleChatHibernation();
  }

  function refresh({ forcePrune = false } = {}) {
    const s = store.get();
    const shouldRun = Boolean(s.shellEnabled && s.modules.turbo);
    if (shouldRun) {
      startEngine();
      if (forcePrune) {
        userExpandedHistory = false;
        pruneOverflowFloorsNow({ force: true });
      }
    } else {
      stopEngine();
    }
  }

  async function revealFloor(targetMesId) {
    const id = Number(targetMesId);
    if (!Number.isInteger(id) || id < 0) return null;
    const doc = root?.document;
    const chatEl = doc?.getElementById?.('chat');
    if (!chatEl) return null;

    const findRendered = () => {
      const direct = getDirectMesNodes(chatEl).find(n => Number(n?.getAttribute?.('mesid')) === id);
      if (direct) return direct;
      if (typeof chatEl.querySelectorAll === 'function') {
        const all = [...chatEl.querySelectorAll('.mes')];
        return all.find(n => Number(n?.getAttribute?.('mesid')) === id) || null;
      }
      return null;
    };

    // TauriTavern (TT 2.5+) ChatSurface 开启 DOM 虚拟化时，绝不盲调 showMoreMessages 循环或改写 #chat 子节点/休眠类，
    // 仅做只读查找；若目标楼层当前不在视口切片内，交由 reading-tools 的虚拟化滚动定位器接管。
    if (detectHostChatVirtualization(root, doc, getContext?.())) {
      return findRendered();
    }

    const wakeAroundHit = targetNode => {
      if (!targetNode) return;
      const nodes = getDirectMesNodes(chatEl);
      const pos = nodes.indexOf(targetNode);
      if (pos < 0) {
        awakeIntersectingNodes.add(targetNode);
        if (targetNode.dataset?.stmOffscreen) {
          delete targetNode.dataset.stmOffscreen;
        }
        targetNode.classList?.remove?.('stm-mes-hibernate');
        return;
      }
      const start = Math.max(0, pos - 3);
      const end = Math.min(nodes.length - 1, pos + 2);
      for (let i = start; i <= end; i += 1) {
        const node = nodes[i];
        if (!node) continue;
        awakeIntersectingNodes.add(node);
        if (node.dataset?.stmOffscreen) {
          delete node.dataset.stmOffscreen;
        }
        node.classList?.remove?.('stm-mes-hibernate');
      }
    };

    let hit = findRendered();
    if (hit) {
      wakeAroundHit(hit);
      return hit;
    }

    userExpandedHistory = true;
    if (typeof cachedShowMoreFn !== 'function') {
      await warmHostShowMoreFn();
    }
    if (typeof cachedShowMoreFn !== 'function') {
      return findRendered();
    }

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const mesNodes = getDirectMesNodes(chatEl);
      const firstId = mesNodes.length > 0 ? Number(mesNodes[0]?.getAttribute?.('mesid')) : -1;
      if (!Number.isFinite(firstId) || firstId <= id) break;
      const needed = Math.max(1, firstId - id + 2);
      expandingBusy = true;
      try {
        await Promise.resolve(cachedShowMoreFn(needed));
      } catch {
        break;
      } finally {
        expandingBusy = false;
      }
      syncShowMoreBanner(chatEl);
      syncFloorZeroStyleAnchor(chatEl);
      hit = findRendered();
      if (hit) break;
    }

    scheduleChatHibernation();
    if (hit) {
      wakeAroundHit(hit);
    }
    return hit;
  }

  function destroy() {
    stopEngine();
  }

  return {
    isActive: () => active,
    canClampKeyboardScroll: () => Boolean(active && canClampChatInputRootScroll(detectPlatform(root))),
    pruneNow: opts => pruneOverflowFloorsNow(opts),
    revealFloor,
    handleChatChanged,
    handleGenerationEnded,
    refresh,
    destroy,
  };
}
