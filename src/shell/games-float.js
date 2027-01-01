/**
 * SillyTavern 伴侣 (st-mate) · 候场小游戏轻量可拖拽浮窗控制器 (.stm-games-float)
 * 设计准则：
 * 1. 零常驻负担：未开启前绝不创建 DOM、不加载游戏引擎代码、不启动定时器；
 * 2. 桌面与手机统一为轻量可拖拽浮窗（无遮罩不挡聊天流，随时拖到一边看 AI 流式吐字）；
 * 3. 支持一键折叠为迷你胶囊 / 随时收起，切页签、折叠、关窗自动暂停动画并保存游戏进度；
 * 4. 联动酒馆生成状态：AI 生成中显示温和计时，生成完毕轻柔亮起「回好啦」提示（点击即收起看剧情）。
 */

import {
  BUILTIN_MINI_GAMES,
  CUSTOM_GAME_URL_LIMIT_NOTICE,
  buildCustomGameSrcdoc,
  loadCustomGameHtml,
  readCompanionThemeVars,
  sanitizeCustomGameUrl,
  syncLocalCustomGamesToServer,
} from '../core/custom-games-store.js?v=1.1.48';
import { createIconNode } from '../core/icons.js?v=1.1.50';

const STORE_TAB_KEY = 'stm_games_tab_v1';
const STORE_POS_KEY = 'stm_games_pos_v1';

const FALLBACK_TABS = BUILTIN_MINI_GAMES;

function readPref(key, fallback) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writePref(key, val) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage errors
  }
}

export function clampFloatPosition(left, top, width, height, viewport) {
  const vw = Math.max(240, Number(viewport?.width) || 390);
  const vh = Math.max(240, Number(viewport?.height) || 700);
  const minX = 8;
  const maxX = Math.max(minX, vw - width - 8);
  const minY = Math.max(8, Number(viewport?.topPad) || 52);
  const maxY = Math.max(minY, vh - height - 8);
  return {
    left: Math.round(Math.min(maxX, Math.max(minX, left))),
    top: Math.round(Math.min(maxY, Math.max(minY, top))),
  };
}

export function createGamesFloat({
  root = globalThis,
  store,
  getContext = null,
  onOpenStateChange = null,
  onOpenGamesSettings = null,
  loadGamesModule = null,
} = {}) {
  let rootEl = null;
  let headEl = null;
  let statusDotEl = null;
  let statusTextEl = null;
  let statusBtnEl = null;
  let fsBtnEl = null;
  let minBtnEl = null;
  let tabWrapEl = null;
  let tabPrevBtn = null;
  let tabNextBtn = null;
  let tabBarEl = null;
  let bodyEl = null;
  let tabButtons = new Map();
  let lastTabSignature = '';

  let opened = false;
  let minimized = false;
  let fullscreen = false;
  let activeTab = '2048';
  const savedTab = readPref(STORE_TAB_KEY, '2048');
  if (typeof savedTab === 'string' && savedTab.trim()) {
    activeTab = savedTab.trim();
  }

  function getVisibleTabs() {
    const cfg = store?.get?.()?.gamesConfig || {};
    const hiddenSet = new Set(Array.isArray(cfg.hiddenBuiltins) ? cfg.hiddenBuiltins : []);
    const list = [];
    for (const item of FALLBACK_TABS) {
      if (!hiddenSet.has(item.id)) {
        list.push({ id: item.id, label: item.label, custom: false });
      }
    }
    const customList = Array.isArray(cfg.customGames) ? cfg.customGames : [];
    for (const cg of customList) {
      if (!cg?.id || !cg?.name) continue;
      list.push({
        id: `custom:${cg.id}`,
        customId: cg.id,
        label: cg.name,
        kind: cg.kind === 'url' && cg.url ? 'url' : 'html',
        url: cg.kind === 'url' && cg.url ? cg.url : '',
        serverPath: cg.serverPath || '',
        custom: true,
      });
    }
    return list;
  }

  let gamesModPromise = null;
  let gamesMod = null;
  const mountedGames = new Map();

  // AI 生成状态追踪（不运行多余轮询，仅在浮窗打开且生成中跑 1 秒计时器）
  let isGenerating = false;
  let genStartedAt = 0;
  let justFinished = false;
  let genTickTimer = 0;

  // 拖拽定位状态
  let posLeft = null;
  let posTop = null;
  let dragState = null;

  function getDoc() {
    return root?.document || globalThis.document || null;
  }

  function getViewport() {
    const win = root?.window || root || globalThis;
    const vv = win?.visualViewport;
    const width = Number(vv?.width || win?.innerWidth || 390);
    const height = Number(vv?.height || win?.innerHeight || 720);
    return { width, height, topPad: 50 };
  }

  function isGameTabLive(gameId) {
    return Boolean(opened && !minimized && activeTab === gameId);
  }

  function stopGenTicker() {
    if (genTickTimer) {
      clearInterval(genTickTimer);
      genTickTimer = 0;
    }
  }

  function syncGenTicker() {
    if (opened && isGenerating) {
      if (!genTickTimer) {
        genTickTimer = setInterval(() => {
          syncStatusBadge();
        }, 1000);
      }
    } else {
      stopGenTicker();
    }
  }

  function syncStatusBadge() {
    if (!statusDotEl || !statusTextEl || !statusBtnEl) return;
    const activeLabel = getVisibleTabs().find(t => t.id === activeTab)?.label || '小游戏';
    if (isGenerating) {
      const secs = genStartedAt > 0 ? Math.max(0, Math.floor((Date.now() - genStartedAt) / 1000)) : 0;
      statusDotEl.className = 'stm-gf-dot is-busy';
      statusTextEl.textContent = minimized ? `${activeLabel} · ${secs}s` : `生成中 ${secs}s`;
      statusBtnEl.classList.remove('is-ready-btn');
      statusBtnEl.disabled = true;
      statusBtnEl.title = 'AI 正在生成回复';
    } else if (justFinished) {
      statusDotEl.className = 'stm-gf-dot is-done';
      statusTextEl.textContent = minimized ? `${activeLabel} · 回好啦` : '回好啦 · 点此收起';
      statusBtnEl.classList.add('is-ready-btn');
      statusBtnEl.disabled = false;
      statusBtnEl.title = 'AI 已回复完毕，点击收起小游戏窗口';
    } else {
      statusDotEl.className = 'stm-gf-dot is-idle';
      statusTextEl.textContent = minimized ? `${activeLabel}` : '候场小游戏';
      statusBtnEl.classList.remove('is-ready-btn');
      statusBtnEl.disabled = true;
      statusBtnEl.title = '按住顶栏可自由拖动浮窗';
    }
  }

  function applyClampedPosition({ useInitialIfUnset = false } = {}) {
    if (!rootEl || fullscreen) return;
    const vp = getViewport();
    const rect = typeof rootEl.getBoundingClientRect === 'function' ? rootEl.getBoundingClientRect() : null;
    const w = Math.max(140, Math.round(rect?.width || (minimized ? 156 : Math.min(304, vp.width - 16))));
    const h = Math.max(36, Math.round(rect?.height || (minimized ? 38 : 376)));

    if (posLeft === null || posTop === null) {
      const savedPos = readPref(STORE_POS_KEY, null);
      if (
        savedPos &&
        typeof savedPos.rx === 'number' &&
        typeof savedPos.ry === 'number' &&
        Number.isFinite(savedPos.rx) &&
        Number.isFinite(savedPos.ry)
      ) {
        posLeft = Math.round(savedPos.rx * Math.max(1, vp.width - w));
        posTop = Math.round(vp.topPad + savedPos.ry * Math.max(1, vp.height - vp.topPad - h));
      } else if (useInitialIfUnset) {
        if (vp.width > 640) {
          posLeft = vp.width - w - 18;
          posTop = 62;
        } else {
          // 手机端默认轻挂在上半区，方便下方直接盯住流式吐字，且随时可拖到任意位置
          posLeft = Math.round((vp.width - w) / 2);
          posTop = 58;
        }
      } else {
        posLeft = 12;
        posTop = 58;
      }
    }

    const clamped = clampFloatPosition(posLeft, posTop, w, h, vp);
    posLeft = clamped.left;
    posTop = clamped.top;
    rootEl.style.left = `${posLeft}px`;
    rootEl.style.top = `${posTop}px`;
  }

  function persistCurrentPosition() {
    if (!rootEl || posLeft === null || posTop === null) return;
    const vp = getViewport();
    const rect = typeof rootEl.getBoundingClientRect === 'function' ? rootEl.getBoundingClientRect() : null;
    const w = Math.max(140, Math.round(rect?.width || 296));
    const h = Math.max(36, Math.round(rect?.height || 376));
    const rx = Math.max(0, Math.min(1, posLeft / Math.max(1, vp.width - w)));
    const ry = Math.max(0, Math.min(1, (posTop - vp.topPad) / Math.max(1, vp.height - vp.topPad - h)));
    writePref(STORE_POS_KEY, { rx: Number(rx.toFixed(4)), ry: Number(ry.toFixed(4)) });
  }

  function bindHeaderDrag(handleEl) {
    handleEl.addEventListener('pointerdown', evt => {
      if (fullscreen) return;
      if (evt.button !== undefined && evt.button !== 0) return;
      const target = evt.target;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('.stm-gf-icon-btn, .stm-gf-status-btn.is-ready-btn')
      ) {
        return;
      }
      if (!rootEl) return;
      const rect = typeof rootEl.getBoundingClientRect === 'function' ? rootEl.getBoundingClientRect() : null;
      const startLeft = posLeft !== null ? posLeft : Math.round(rect?.left || 12);
      const startTop = posTop !== null ? posTop : Math.round(rect?.top || 58);
      dragState = {
        pointerId: evt.pointerId,
        startX: evt.clientX,
        startY: evt.clientY,
        originLeft: startLeft,
        originTop: startTop,
        moved: false,
      };
      rootEl.classList.add('is-dragging');
      handleEl.setPointerCapture?.(evt.pointerId);
    });

    handleEl.addEventListener('pointermove', evt => {
      if (!dragState || !rootEl) return;
      if (evt.pointerId !== undefined && dragState.pointerId !== undefined && evt.pointerId !== dragState.pointerId) {
        return;
      }
      const dx = evt.clientX - dragState.startX;
      const dy = evt.clientY - dragState.startY;
      if (!dragState.moved && Math.hypot(dx, dy) < 5) return;
      dragState.moved = true;

      const vp = getViewport();
      const rect = typeof rootEl.getBoundingClientRect === 'function' ? rootEl.getBoundingClientRect() : null;
      const w = Math.max(140, Math.round(rect?.width || 296));
      const h = Math.max(36, Math.round(rect?.height || 376));
      const clamped = clampFloatPosition(dragState.originLeft + dx, dragState.originTop + dy, w, h, vp);
      posLeft = clamped.left;
      posTop = clamped.top;
      rootEl.style.left = `${posLeft}px`;
      rootEl.style.top = `${posTop}px`;
    });

    const endDrag = () => {
      if (!dragState) return;
      const wasMoved = dragState.moved;
      dragState = null;
      rootEl?.classList.remove('is-dragging');
      if (wasMoved) {
        persistCurrentPosition();
      } else if (minimized) {
        setMinimized(false);
      }
    };

    handleEl.addEventListener('pointerup', endDrag);
    handleEl.addEventListener('pointercancel', endDrag);
  }

  function ensureDom() {
    const doc = getDoc();
    if (!doc || rootEl?.isConnected) return rootEl;

    rootEl = doc.getElementById('stm-games-float');
    if (rootEl) rootEl.remove();

    rootEl = doc.createElement('section');
    rootEl.id = 'stm-games-float';
    rootEl.className = 'stm-games-float';
    rootEl.setAttribute('aria-label', '候场小游戏浮窗');
    rootEl.hidden = true;

    // 防止点击浮窗冒泡触发酒馆原生抽屉自动关闭或轻触纯享阅读
    const stopProp = evt => evt.stopPropagation();
    rootEl.addEventListener('mousedown', stopProp);
    rootEl.addEventListener('touchstart', stopProp, { passive: true });

    headEl = doc.createElement('header');
    headEl.className = 'stm-gf-head';

    const headLeft = doc.createElement('div');
    headLeft.className = 'stm-gf-head-left';
    const grip = createIconNode(doc, 'grip', 'stm-gf-grip');
    statusBtnEl = doc.createElement('button');
    statusBtnEl.type = 'button';
    statusBtnEl.className = 'stm-gf-status-btn';
    statusDotEl = doc.createElement('span');
    statusDotEl.className = 'stm-gf-dot is-idle';
    statusTextEl = doc.createElement('span');
    statusTextEl.className = 'stm-gf-status-text';
    statusTextEl.textContent = '候场小游戏';
    statusBtnEl.append(statusDotEl, statusTextEl);
    statusBtnEl.addEventListener('click', evt => {
      evt.stopPropagation();
      if (justFinished) {
        justFinished = false;
        close();
      }
    });
    headLeft.append(grip, statusBtnEl);

    const headRight = doc.createElement('div');
    headRight.className = 'stm-gf-head-right';

    fsBtnEl = doc.createElement('button');
    fsBtnEl.type = 'button';
    fsBtnEl.className = 'stm-gf-icon-btn stm-gf-fs-btn';
    fsBtnEl.title = '全屏展开显示';
    fsBtnEl.setAttribute('aria-label', '全屏展开或还原小游戏浮窗');
    fsBtnEl.setAttribute('aria-pressed', 'false');
    fsBtnEl.append(createIconNode(doc, 'maximize', 'stm-gf-btn-svg'));
    fsBtnEl.addEventListener('click', evt => {
      evt.stopPropagation();
      setFullscreen(!fullscreen);
    });

    minBtnEl = doc.createElement('button');
    minBtnEl.type = 'button';
    minBtnEl.className = 'stm-gf-icon-btn stm-gf-min-btn';
    minBtnEl.title = '折叠为迷你胶囊';
    minBtnEl.setAttribute('aria-label', '折叠或展开浮窗');
    minBtnEl.append(createIconNode(doc, 'minus', 'stm-gf-btn-svg'));
    minBtnEl.addEventListener('click', evt => {
      evt.stopPropagation();
      setMinimized(!minimized);
    });

    const closeBtn = doc.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'stm-gf-icon-btn stm-gf-close-btn';
    closeBtn.title = '收起小游戏（进度自动保存）';
    closeBtn.setAttribute('aria-label', '收起小游戏');
    closeBtn.append(createIconNode(doc, 'close', 'stm-gf-btn-svg'));
    closeBtn.addEventListener('click', evt => {
      evt.stopPropagation();
      close();
    });

    headRight.append(fsBtnEl, minBtnEl, closeBtn);
    headEl.append(headLeft, headRight);
    bindHeaderDrag(headEl);

    tabWrapEl = doc.createElement('div');
    tabWrapEl.className = 'stm-gf-tabs-wrap';

    tabPrevBtn = doc.createElement('button');
    tabPrevBtn.type = 'button';
    tabPrevBtn.className = 'stm-gf-tab-nav is-prev';
    tabPrevBtn.title = '向左查看更多游戏';
    tabPrevBtn.setAttribute('aria-label', '向左查看更多游戏');
    tabPrevBtn.hidden = true;
    tabPrevBtn.append(createIconNode(doc, 'chevronleft', 'stm-gf-tab-nav-svg'));
    tabPrevBtn.addEventListener('click', evt => {
      evt.stopPropagation();
      scrollTabsBy(-1);
    });

    tabBarEl = doc.createElement('nav');
    tabBarEl.className = 'stm-gf-tabs';
    tabBarEl.setAttribute('role', 'tablist');
    tabBarEl.addEventListener('scroll', () => {
      syncTabNavArrows();
    }, { passive: true });
    tabBarEl.addEventListener('wheel', evt => {
      if (!tabBarEl) return;
      const maxScroll = Math.max(0, (tabBarEl.scrollWidth || 0) - (tabBarEl.clientWidth || 0));
      if (maxScroll <= 1) return;
      const delta = Math.abs(evt.deltaY) >= Math.abs(evt.deltaX) ? evt.deltaY : evt.deltaX;
      if (!delta) return;
      evt.preventDefault();
      tabBarEl.scrollLeft = Math.max(0, Math.min(maxScroll, (tabBarEl.scrollLeft || 0) + delta));
      syncTabNavArrows();
    }, { passive: false });

    tabNextBtn = doc.createElement('button');
    tabNextBtn.type = 'button';
    tabNextBtn.className = 'stm-gf-tab-nav is-next';
    tabNextBtn.title = '向右查看更多游戏';
    tabNextBtn.setAttribute('aria-label', '向右查看更多游戏');
    tabNextBtn.hidden = true;
    tabNextBtn.append(createIconNode(doc, 'chevronright', 'stm-gf-tab-nav-svg'));
    tabNextBtn.addEventListener('click', evt => {
      evt.stopPropagation();
      scrollTabsBy(1);
    });

    tabWrapEl.append(tabPrevBtn, tabBarEl, tabNextBtn);
    rebuildTabBar();

    bodyEl = doc.createElement('div');
    bodyEl.className = 'stm-gf-body';

    rootEl.append(headEl, tabWrapEl, bodyEl);
    doc.body?.append(rootEl);
    return rootEl;
  }

  function syncTabNavArrows() {
    if (!tabBarEl || !tabPrevBtn || !tabNextBtn) return;
    const sw = Number(tabBarEl.scrollWidth) || 0;
    const cw = Number(tabBarEl.clientWidth) || 0;
    const sl = Number(tabBarEl.scrollLeft) || 0;
    const maxScroll = Math.max(0, sw - cw);
    const hasOverflow = maxScroll > 2;
    tabPrevBtn.hidden = !hasOverflow || sl <= 2;
    tabNextBtn.hidden = !hasOverflow || sl >= maxScroll - 2;
    tabWrapEl?.classList?.toggle?.('has-overflow', hasOverflow);
  }

  function scheduleSyncTabNavArrows() {
    syncTabNavArrows();
    const win = root?.window || root || globalThis;
    if (typeof win?.requestAnimationFrame === 'function') {
      win.requestAnimationFrame(() => syncTabNavArrows());
    }
  }

  function scrollTabsBy(direction) {
    if (!tabBarEl) return;
    const step = Math.max(110, Math.round((Number(tabBarEl.clientWidth) || 200) * 0.65));
    const delta = direction < 0 ? -step : step;
    if (typeof tabBarEl.scrollBy === 'function') {
      tabBarEl.scrollBy({ left: delta, behavior: 'smooth' });
    } else {
      const maxScroll = Math.max(0, (tabBarEl.scrollWidth || 0) - (tabBarEl.clientWidth || 0));
      tabBarEl.scrollLeft = Math.max(0, Math.min(maxScroll, (tabBarEl.scrollLeft || 0) + delta));
    }
    scheduleSyncTabNavArrows();
  }

  function rebuildTabBar() {
    const doc = getDoc();
    if (!doc || !tabBarEl) return;
    const tabs = getVisibleTabs();
    const sig = tabs.map(t => `${t.id}:${t.label}`).join('|');
    if (sig === lastTabSignature && tabButtons.size === tabs.length) return;
    lastTabSignature = sig;

    const validIds = new Set(tabs.map(t => t.id));
    for (const [id, inst] of [...mountedGames.entries()]) {
      if (!validIds.has(id)) {
        try {
          inst?.destroy?.();
        } catch {
          // ignore
        }
        mountedGames.delete(id);
      }
    }

    tabBarEl.replaceChildren();
    tabButtons.clear();
    for (const tab of tabs) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = `stm-gf-tab${tab.custom ? ' is-custom' : ''}`;
      btn.dataset.gameId = tab.id;
      btn.setAttribute('role', 'tab');
      btn.textContent = tab.label;
      btn.title = tab.label;
      btn.addEventListener('click', () => {
        void activateTab(tab.id);
      });
      tabButtons.set(tab.id, btn);
      tabBarEl.append(btn);
    }
    const needsScrollable = tabs.length > 4 || tabs.some(t => t.custom && t.label.length >= 5);
    tabBarEl.classList.toggle('is-scrollable', needsScrollable);
    scheduleSyncTabNavArrows();
  }

  async function ensureGamesModule() {
    if (gamesMod) return gamesMod;
    if (!gamesModPromise) {
      const loader =
        typeof loadGamesModule === 'function'
          ? loadGamesModule
          : () => import('../modules/mini-games.js?v=1.0.53');
      gamesModPromise = Promise.resolve()
        .then(() => loader())
        .then(mod => {
          gamesMod = mod;
          return mod;
        })
        .catch(err => {
          gamesModPromise = null;
          console.warn('[ST伴侣] 懒加载小游戏引擎失败:', err);
          return null;
        });
    }
    return gamesModPromise;
  }

  function syncTabsUi() {
    let activeBtn = null;
    for (const [id, btn] of tabButtons.entries()) {
      const isOn = id === activeTab;
      btn.classList.toggle('is-active', isOn);
      btn.setAttribute('aria-selected', String(isOn));
      if (isOn) activeBtn = btn;
    }
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      try {
        activeBtn.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      } catch {
        // ignore mock DOM errors
      }
    }
    scheduleSyncTabNavArrows();
    for (const [id, inst] of mountedGames.entries()) {
      if (inst?.el) {
        inst.el.hidden = id !== activeTab;
      }
    }
  }

  function createCustomGameInstance(tabSpec) {
    const doc = getDoc();
    const wrap = doc.createElement('div');
    wrap.className = 'stm-gf-custom-wrap';
    wrap.dataset.customGameId = tabSpec.customId;

    const isUrlMode = tabSpec.kind === 'url' && Boolean(sanitizeCustomGameUrl(tabSpec.url));
    const safeUrl = isUrlMode ? sanitizeCustomGameUrl(tabSpec.url) : '';

    const toolbar = doc.createElement('div');
    toolbar.className = 'stm-gf-custom-bar';
    const nameEl = doc.createElement('span');
    nameEl.className = 'stm-gf-custom-name';
    nameEl.textContent = tabSpec.label;
    const barActions = doc.createElement('div');
    barActions.className = 'stm-gf-custom-actions';

    if (isUrlMode) {
      const openBtn = doc.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'stm-gf-custom-open';
      openBtn.textContent = '新窗口打开';
      openBtn.title = '部分站点拒绝 iframe 内嵌时可点此新窗口打开';
      openBtn.addEventListener('click', () => {
        try {
          root?.open?.(safeUrl, '_blank', 'noopener,noreferrer');
        } catch {
          // ignore
        }
      });
      barActions.append(openBtn);
    }

    const reloadBtn = doc.createElement('button');
    reloadBtn.type = 'button';
    reloadBtn.className = 'stm-gf-custom-reload';
    reloadBtn.textContent = isUrlMode ? '刷新' : '重开';
    barActions.append(reloadBtn);
    toolbar.append(nameEl, barActions);

    const frame = doc.createElement('iframe');
    frame.className = 'stm-gf-custom-frame';
    if (isUrlMode) {
      // 外链网页本身受浏览器跨源安全策略隔离，移除过严 sandbox 避免移动端/WebView 拦截站内点击、弹窗、登录与游戏交互
      frame.setAttribute('allow', 'fullscreen; autoplay; clipboard-read; clipboard-write; gamepad');
    } else {
      frame.setAttribute('sandbox', 'allow-scripts');
    }
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.setAttribute('title', tabSpec.label);

    if (isUrlMode) {
      const hintEl = doc.createElement('div');
      hintEl.className = 'stm-gf-url-hint';
      hintEl.textContent =
        '部分站点（如 B 站/小红书/微博等）禁止网页内嵌，若白屏或提示拒绝连接请点右上角「新窗口打开」';
      wrap.append(toolbar, hintEl, frame);
      bodyEl.append(wrap);

      const loadUrl = () => {
        frame.src = safeUrl;
      };
      reloadBtn.addEventListener('click', () => {
        frame.src = 'about:blank';
        setTimeout(loadUrl, 20);
      });
      loadUrl();

      return {
        el: wrap,
        onActivate() {},
        onDeactivate() {},
        destroy() {
          wrap.remove();
        },
      };
    }

    const statusEl = doc.createElement('div');
    statusEl.className = 'stm-gf-custom-status';
    statusEl.textContent = '正在加载小游戏…';

    wrap.append(toolbar, statusEl, frame);
    bodyEl.append(wrap);

    let destroyed = false;
    const loadAndMount = async () => {
      const rawHtml = await loadCustomGameHtml(tabSpec.customId, {
        serverPath: tabSpec.serverPath,
        getContext,
      });
      if (destroyed) return;
      if (!rawHtml) {
        statusEl.hidden = false;
        statusEl.textContent = '该自定义小游戏内容缺失，可在「设置 → 配套组件 → 候场小游戏」中重新导入。';
        frame.hidden = true;
        return;
      }
      statusEl.hidden = true;
      frame.hidden = false;
      const win = root?.window || root || globalThis;
      const themeVars = readCompanionThemeVars(doc, win);
      frame.srcdoc = buildCustomGameSrcdoc(rawHtml, themeVars);
    };

    reloadBtn.addEventListener('click', () => {
      void loadAndMount();
    });
    void loadAndMount();

    return {
      el: wrap,
      onActivate() {},
      onDeactivate() {},
      destroy() {
        destroyed = true;
        wrap.remove();
      },
    };
  }

  function renderEmptyGamesNotice() {
    const doc = getDoc();
    if (!doc || !bodyEl) return;
    let emptyEl = bodyEl.querySelector('.stm-gf-empty');
    if (!emptyEl) {
      emptyEl = doc.createElement('div');
      emptyEl.className = 'stm-gf-empty';
      const title = doc.createElement('strong');
      title.textContent = '当前没有可显示的小游戏';
      const desc = doc.createElement('p');
      desc.textContent = '你可以在设置里重新勾选内置小游戏，或导入自己用 AI 写的自定义 HTML 小游戏。';
      emptyEl.append(title, desc);
      if (typeof onOpenGamesSettings === 'function') {
        const goBtn = doc.createElement('button');
        goBtn.type = 'button';
        goBtn.className = 'stm-pill-btn';
        goBtn.textContent = '打开小游戏设置';
        goBtn.addEventListener('click', () => {
          onOpenGamesSettings();
        });
        emptyEl.append(goBtn);
      }
      bodyEl.append(emptyEl);
    }
    emptyEl.hidden = false;
  }

  async function activateTab(nextId) {
    rebuildTabBar();
    const visibleTabs = getVisibleTabs();
    const emptyEl = bodyEl?.querySelector?.('.stm-gf-empty');
    if (visibleTabs.length === 0) {
      const prevInst = mountedGames.get(activeTab);
      prevInst?.onDeactivate?.();
      activeTab = '';
      syncTabsUi();
      syncStatusBadge();
      if (opened && bodyEl) renderEmptyGamesNotice();
      return;
    }
    if (emptyEl) emptyEl.hidden = true;

    const matchedTab = visibleTabs.find(t => t.id === nextId) || visibleTabs[0];
    const validId = matchedTab.id;
    const prevInst = mountedGames.get(activeTab);
    if (prevInst && activeTab !== validId) {
      prevInst.onDeactivate?.();
    }
    activeTab = validId;
    writePref(STORE_TAB_KEY, activeTab);
    syncTabsUi();
    syncStatusBadge();

    if (!opened || !bodyEl) return;

    if (matchedTab.custom) {
      let inst = mountedGames.get(activeTab);
      if (!inst) {
        inst = createCustomGameInstance(matchedTab);
        mountedGames.set(activeTab, inst);
      }
      syncTabsUi();
      applyClampedPosition();
      return;
    }

    const mod = await ensureGamesModule();
    if (!mod || !opened || !bodyEl) return;

    let inst = mountedGames.get(activeTab);
    if (!inst) {
      const doc = getDoc();
      inst = mod.createMiniGameInstance(activeTab, {
        doc,
        container: bodyEl,
        isActive: () => isGameTabLive(activeTab),
      });
      mountedGames.set(activeTab, inst);
    }

    syncTabsUi();
    if (!minimized) {
      inst.onActivate?.();
    }
    applyClampedPosition();
  }

  function syncFullscreenButtonUi() {
    if (!fsBtnEl) return;
    const doc = getDoc();
    fsBtnEl.classList.toggle('is-active', fullscreen);
    fsBtnEl.title = fullscreen ? '退出全屏（还原浮窗）' : '全屏展开显示';
    fsBtnEl.setAttribute('aria-pressed', String(fullscreen));
    if (doc) {
      fsBtnEl.replaceChildren(createIconNode(doc, fullscreen ? 'minimize' : 'maximize', 'stm-gf-btn-svg'));
    }
  }

  function setFullscreen(nextFs) {
    const val = Boolean(nextFs);
    if (fullscreen === val) return;
    if (val && minimized) {
      setMinimized(false);
    }
    fullscreen = val;
    if (rootEl) {
      rootEl.classList.toggle('is-fullscreen', fullscreen);
      if (fullscreen) {
        dragState = null;
        rootEl.classList.remove('is-dragging');
        rootEl.style.left = '';
        rootEl.style.top = '';
      }
    }
    syncFullscreenButtonUi();
    if (!fullscreen) {
      applyClampedPosition({ useInitialIfUnset: true });
    }
    scheduleSyncTabNavArrows();
  }

  function setMinimized(nextMin) {
    const val = Boolean(nextMin);
    if (minimized === val) return;
    if (val && fullscreen) {
      setFullscreen(false);
    }
    minimized = val;
    if (rootEl) {
      rootEl.classList.toggle('is-minimized', minimized);
    }
    if (tabWrapEl) tabWrapEl.hidden = minimized;
    if (tabBarEl) tabBarEl.hidden = minimized;
    if (bodyEl) bodyEl.hidden = minimized;
    if (minBtnEl) {
      minBtnEl.title = minimized ? '展开小游戏浮窗' : '折叠为迷你胶囊';
    }
    const inst = mountedGames.get(activeTab);
    if (minimized) {
      inst?.onDeactivate?.();
    } else if (opened) {
      inst?.onActivate?.();
    }
    syncStatusBadge();
    applyClampedPosition();
  }

  const onViewportResize = () => {
    if (opened && rootEl) {
      if (!fullscreen) {
        applyClampedPosition();
      }
      scheduleSyncTabNavArrows();
    }
  };

  const onKeyDown = evt => {
    if (evt?.key === 'Escape' && opened && fullscreen) {
      evt.stopPropagation?.();
      setFullscreen(false);
    }
  };

  function bindViewportWatch() {
    const win = root?.window || root || globalThis;
    const doc = getDoc();
    win?.addEventListener?.('resize', onViewportResize, { passive: true });
    win?.visualViewport?.addEventListener?.('resize', onViewportResize, { passive: true });
    doc?.addEventListener?.('keydown', onKeyDown);
  }

  function unbindViewportWatch() {
    const win = root?.window || root || globalThis;
    const doc = getDoc();
    win?.removeEventListener?.('resize', onViewportResize);
    win?.visualViewport?.removeEventListener?.('resize', onViewportResize);
    doc?.removeEventListener?.('keydown', onKeyDown);
  }

  function open(preferredTab = '') {
    if (store && !store.get()?.shellEnabled) return;
    ensureDom();
    if (!rootEl) return;

    const wasOpen = opened;
    opened = true;
    justFinished = false;
    rootEl.hidden = false;

    if (minimized) {
      setMinimized(false);
    }

    if (!wasOpen) {
      bindViewportWatch();
    }

    syncStatusBadge();
    syncGenTicker();
    applyClampedPosition({ useInitialIfUnset: true });
    scheduleSyncTabNavArrows();
    void syncLocalCustomGamesToServer(store?.get?.()?.gamesConfig?.customGames || [], { getContext });
    void activateTab(preferredTab || activeTab);

    if (!wasOpen) {
      onOpenStateChange?.(true);
    }
  }

  function close() {
    if (!opened) return;
    if (fullscreen) {
      setFullscreen(false);
    }
    opened = false;
    justFinished = false;
    stopGenTicker();
    unbindViewportWatch();
    const inst = mountedGames.get(activeTab);
    inst?.onDeactivate?.();
    if (rootEl) {
      rootEl.hidden = true;
    }
    onOpenStateChange?.(false);
  }

  function toggle() {
    if (opened) close();
    else open();
  }

  function setGenerating(active) {
    const next = Boolean(active);
    if (next) {
      if (!isGenerating) {
        genStartedAt = Date.now();
      }
      isGenerating = true;
      justFinished = false;
    } else {
      const wasGenerating = isGenerating;
      isGenerating = false;
      genStartedAt = 0;
      if (wasGenerating && opened) {
        justFinished = true;
      }
    }
    syncStatusBadge();
    syncGenTicker();
  }

  function refresh() {
    if (store && !store.get()?.shellEnabled && opened) {
      close();
      return;
    }
    if (rootEl) {
      rebuildTabBar();
      const visibleTabs = getVisibleTabs();
      if (opened && (!activeTab || !visibleTabs.some(t => t.id === activeTab))) {
        void activateTab(visibleTabs[0]?.id || '');
        return;
      }
    }
    if (opened) {
      syncStatusBadge();
      applyClampedPosition();
    }
  }

  function destroy() {
    close();
    stopGenTicker();
    unbindViewportWatch();
    for (const inst of mountedGames.values()) {
      try {
        inst?.destroy?.();
      } catch {
        // ignore cleanup errors
      }
    }
    mountedGames.clear();
    tabButtons.clear();
    lastTabSignature = '';
    rootEl?.remove();
    rootEl = null;
    headEl = null;
    statusDotEl = null;
    statusTextEl = null;
    statusBtnEl = null;
    fsBtnEl = null;
    minBtnEl = null;
    tabBarEl = null;
    bodyEl = null;
  }

  return {
    open,
    close,
    toggle,
    isOpen: () => opened,
    isMinimized: () => minimized,
    isFullscreen: () => fullscreen,
    setMinimized,
    setFullscreen,
    getActiveTab: () => activeTab,
    activateTab,
    setGenerating,
    refresh,
    destroy,
  };
}
