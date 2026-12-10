/**
 * SillyTavern 伴侣 (st-mate) · 候场小游戏轻量可拖拽浮窗控制器 (.stm-games-float)
 * 设计准则：
 * 1. 零常驻负担：未开启前绝不创建 DOM、不加载游戏引擎代码、不启动定时器；
 * 2. 桌面与手机统一为轻量可拖拽浮窗（无遮罩不挡聊天流，随时拖到一边看 AI 流式吐字）；
 * 3. 支持一键折叠为迷你胶囊 / 随时收起，切页签、折叠、关窗自动暂停动画并保存游戏进度；
 * 4. 联动酒馆生成状态：AI 生成中显示温和计时，生成完毕轻柔亮起「回好啦」提示（点击即收起看剧情）。
 */

import { createIconNode } from '../core/icons.js?v=0.9.94';

const STORE_TAB_KEY = 'stm_games_tab_v1';
const STORE_POS_KEY = 'stm_games_pos_v1';

const FALLBACK_TABS = Object.freeze([
  { id: '2048', label: '2048' },
  { id: 'flappy', label: '飞鸟' },
  { id: 'sheep', label: '羊了个羊' },
  { id: 'gomoku', label: '五子棋' },
]);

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
  onOpenStateChange = null,
  loadGamesModule = null,
} = {}) {
  let rootEl = null;
  let headEl = null;
  let statusDotEl = null;
  let statusTextEl = null;
  let statusBtnEl = null;
  let minBtnEl = null;
  let tabBarEl = null;
  let bodyEl = null;
  let tabButtons = new Map();

  let opened = false;
  let minimized = false;
  let activeTab = '2048';
  const savedTab = readPref(STORE_TAB_KEY, '2048');
  if (typeof savedTab === 'string' && FALLBACK_TABS.some(t => t.id === savedTab)) {
    activeTab = savedTab;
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
    const activeLabel = FALLBACK_TABS.find(t => t.id === activeTab)?.label || '小游戏';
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
    if (!rootEl) return;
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

    headRight.append(minBtnEl, closeBtn);
    headEl.append(headLeft, headRight);
    bindHeaderDrag(headEl);

    tabBarEl = doc.createElement('nav');
    tabBarEl.className = 'stm-gf-tabs';
    tabBarEl.setAttribute('role', 'tablist');
    tabButtons.clear();
    for (const tab of FALLBACK_TABS) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'stm-gf-tab';
      btn.dataset.gameId = tab.id;
      btn.setAttribute('role', 'tab');
      btn.textContent = tab.label;
      btn.addEventListener('click', () => {
        void activateTab(tab.id);
      });
      tabButtons.set(tab.id, btn);
      tabBarEl.append(btn);
    }

    bodyEl = doc.createElement('div');
    bodyEl.className = 'stm-gf-body';

    rootEl.append(headEl, tabBarEl, bodyEl);
    doc.body?.append(rootEl);
    return rootEl;
  }

  async function ensureGamesModule() {
    if (gamesMod) return gamesMod;
    if (!gamesModPromise) {
      const loader =
        typeof loadGamesModule === 'function'
          ? loadGamesModule
          : () => import('../modules/mini-games.js?v=0.9.94');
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
    for (const [id, btn] of tabButtons.entries()) {
      const isOn = id === activeTab;
      btn.classList.toggle('is-active', isOn);
      btn.setAttribute('aria-selected', String(isOn));
    }
    for (const [id, inst] of mountedGames.entries()) {
      if (inst?.el) {
        inst.el.hidden = id !== activeTab;
      }
    }
  }

  async function activateTab(nextId) {
    const validId = FALLBACK_TABS.some(t => t.id === nextId) ? nextId : '2048';
    const prevInst = mountedGames.get(activeTab);
    if (prevInst && activeTab !== validId) {
      prevInst.onDeactivate?.();
    }
    activeTab = validId;
    writePref(STORE_TAB_KEY, activeTab);
    syncTabsUi();
    syncStatusBadge();

    if (!opened || !bodyEl) return;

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

  function setMinimized(nextMin) {
    const val = Boolean(nextMin);
    if (minimized === val) return;
    minimized = val;
    if (rootEl) {
      rootEl.classList.toggle('is-minimized', minimized);
    }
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
      applyClampedPosition();
    }
  };

  function bindViewportWatch() {
    const win = root?.window || root || globalThis;
    win?.addEventListener?.('resize', onViewportResize, { passive: true });
    win?.visualViewport?.addEventListener?.('resize', onViewportResize, { passive: true });
  }

  function unbindViewportWatch() {
    const win = root?.window || root || globalThis;
    win?.removeEventListener?.('resize', onViewportResize);
    win?.visualViewport?.removeEventListener?.('resize', onViewportResize);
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
    void activateTab(preferredTab || activeTab);

    if (!wasOpen) {
      onOpenStateChange?.(true);
    }
  }

  function close() {
    if (!opened) return;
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
    rootEl?.remove();
    rootEl = null;
    headEl = null;
    statusDotEl = null;
    statusTextEl = null;
    statusBtnEl = null;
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
    setMinimized,
    getActiveTab: () => activeTab,
    activateTab,
    setGenerating,
    refresh,
    destroy,
  };
}
