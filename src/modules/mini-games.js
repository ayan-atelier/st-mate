/**
 * SillyTavern 伴侣 (st-mate) · 候场轻量小游戏合集引擎（按需懒加载）
 * 包含 4 款适配桌面与手机触屏、支持断点续玩、跟随伴侣主题配色的轻量游戏：
 * 1. 2048（4×4 滑屏/键盘、1 步悔棋、最高分与残局自动存档）
 * 2. Flappy 飞鸟（DPR 高清 Canvas、帧率无关物理、失焦/收起自动暂停）
 * 3. 叠叠乐 / 羊了个羊（多层交错压牌、10 款自绘矿物风 SVG 纹样、7 格卡槽 + 移出/撤回/洗牌三道具）
 * 4. 五子棋（11×11 移动端友好触控棋盘、轻松/进阶双难度启发式人机、悔棋与战绩记录）
 */

const STORAGE_2048 = 'stm_games_2048_v1';
const STORAGE_FLAPPY = 'stm_games_flappy_v1';
const STORAGE_SHEEP = 'stm_games_sheep_v1';
const STORAGE_GOMOKU = 'stm_games_gomoku_v1';

export const GAME_TABS = Object.freeze([
  { id: '2048', label: '2048' },
  { id: 'flappy', label: '飞鸟' },
  { id: 'sheep', label: '羊了个羊' },
  { id: 'gomoku', label: '五子棋' },
]);

function readStore(key, fallback) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota / private mode
  }
}

function isTypingElement(doc) {
  const active = doc?.activeElement;
  if (!active) return false;
  const tag = String(active.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (active.isContentEditable) return true;
  return false;
}

function parseRgbString(colorStr) {
  const str = String(colorStr || '').trim();
  const hexMatch = str.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const hex = hexMatch[1];
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    }
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  const rgbMatch = str.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  if (rgbMatch) {
    return [Number(rgbMatch[1]) || 0, Number(rgbMatch[2]) || 0, Number(rgbMatch[3]) || 0];
  }
  return null;
}

function readCanvasPalette(el) {
  const fallbackDark = {
    isLight: false,
    skyTop: '#1c232d',
    skyBot: '#29323e',
    ridge: 'rgba(255,255,255,0.06)',
    ground: '#242b35',
    groundLine: 'rgba(255,255,255,0.16)',
    pipe: '#5c8478',
    pipeCap: '#6e9a8c',
    pipeStroke: 'rgba(15,20,26,0.45)',
    bird: '#dfba78',
    birdWing: '#f4dfba',
    birdBeak: '#d97855',
    ink: '#eef1f6',
    muted: 'rgba(238,241,246,0.68)',
    accent: '#d4b98c',
  };
  const fallbackLight = {
    isLight: true,
    skyTop: '#eae4d8',
    skyBot: '#f5f1e8',
    ridge: 'rgba(54,48,40,0.07)',
    ground: '#ded6c6',
    groundLine: 'rgba(54,48,40,0.18)',
    pipe: '#5e8275',
    pipeCap: '#4e7165',
    pipeStroke: 'rgba(42,38,34,0.22)',
    bird: '#c98842',
    birdWing: '#ecd2a7',
    birdBeak: '#c45b3d',
    ink: '#2a2622',
    muted: 'rgba(42,38,34,0.65)',
    accent: '#8a6845',
  };

  try {
    const win = globalThis.window || globalThis;
    if (!el || typeof win.getComputedStyle !== 'function') return fallbackDark;
    const cs = win.getComputedStyle(el);
    const surfRgb = parseRgbString(cs.getPropertyValue('--stm-surface') || cs.backgroundColor);
    const accent = String(cs.getPropertyValue('--stm-accent') || '').trim();
    const ink = String(cs.getPropertyValue('--stm-ink') || '').trim();
    const lum = surfRgb ? (0.299 * surfRgb[0] + 0.587 * surfRgb[1] + 0.114 * surfRgb[2]) / 255 : 0.15;
    const base = lum > 0.58 ? { ...fallbackLight } : { ...fallbackDark };
    if (accent) base.accent = accent;
    if (ink) base.ink = ink;
    return base;
  } catch {
    return fallbackDark;
  }
}

/* ============================================================================
 * 1. 2048 纯逻辑与渲染控制器
 * ============================================================================ */

function slideLine2048(line) {
  const compact = line.filter(v => v > 0);
  const out = [];
  const mergedPos = [];
  let scoreDelta = 0;

  for (let i = 0; i < compact.length; i += 1) {
    if (i + 1 < compact.length && compact[i] === compact[i + 1]) {
      const merged = compact[i] * 2;
      out.push(merged);
      mergedPos.push(out.length - 1);
      scoreDelta += merged;
      i += 1;
    } else {
      out.push(compact[i]);
    }
  }
  while (out.length < 4) out.push(0);
  return { out, scoreDelta, mergedPos };
}

export function slideBoard2048(grid, dir) {
  const next = new Array(16).fill(0);
  let scoreDelta = 0;
  let moved = false;
  const mergedIndices = [];

  for (let i = 0; i < 4; i += 1) {
    const indices = [];
    for (let j = 0; j < 4; j += 1) {
      if (dir === 'left') indices.push(i * 4 + j);
      else if (dir === 'right') indices.push(i * 4 + (3 - j));
      else if (dir === 'up') indices.push(j * 4 + i);
      else indices.push((3 - j) * 4 + i);
    }
    const line = indices.map(idx => Number(grid[idx]) || 0);
    const { out, scoreDelta: delta, mergedPos } = slideLine2048(line);
    scoreDelta += delta;
    for (let j = 0; j < 4; j += 1) {
      next[indices[j]] = out[j];
      if (out[j] !== line[j]) moved = true;
    }
    for (const pos of mergedPos) {
      mergedIndices.push(indices[pos]);
    }
  }

  return { grid: next, scoreDelta, moved, mergedIndices };
}

export function hasAvailableMove2048(grid) {
  for (let i = 0; i < 16; i += 1) {
    const val = Number(grid[i]) || 0;
    if (val === 0) return true;
    const r = Math.floor(i / 4);
    const c = i % 4;
    if (c < 3 && val === grid[i + 1]) return true;
    if (r < 3 && val === grid[i + 4]) return true;
  }
  return false;
}

export function spawnTile2048(grid, rng = Math.random) {
  const empties = [];
  for (let i = 0; i < 16; i += 1) {
    if (!grid[i]) empties.push(i);
  }
  if (!empties.length) return { grid: [...grid], spawnedIndex: -1 };
  const idx = empties[Math.floor(rng() * empties.length)];
  const next = [...grid];
  next[idx] = rng() < 0.9 ? 2 : 4;
  return { grid: next, spawnedIndex: idx };
}

function createFresh2048State() {
  let grid = new Array(16).fill(0);
  grid = spawnTile2048(grid).grid;
  grid = spawnTile2048(grid).grid;
  return {
    grid,
    score: 0,
    prev: null,
    wonAck: false,
  };
}

function create2048Game({ doc, container, isActive }) {
  const saved = readStore(STORAGE_2048, null);
  let best = Math.max(0, Number(saved?.best) || 0);
  let state =
    Array.isArray(saved?.grid) && saved.grid.length === 16 && saved.grid.some(v => Number(v) > 0)
      ? {
          grid: saved.grid.map(v => Math.max(0, Number(v) || 0)),
          score: Math.max(0, Number(saved.score) || 0),
          prev:
            saved.prev && Array.isArray(saved.prev.grid) && saved.prev.grid.length === 16
              ? { grid: saved.prev.grid.map(v => Math.max(0, Number(v) || 0)), score: Math.max(0, Number(saved.prev.score) || 0) }
              : null,
          wonAck: Boolean(saved.wonAck),
        }
      : createFresh2048State();

  let spawnedIdx = -1;
  let mergedSet = new Set();

  function persist() {
    writeStore(STORAGE_2048, {
      best,
      grid: state.grid,
      score: state.score,
      prev: state.prev,
      wonAck: state.wonAck,
    });
  }

  const wrap = doc.createElement('div');
  wrap.className = 'stm-g-pane stm-g2048-pane';

  const bar = doc.createElement('div');
  bar.className = 'stm-g-bar';
  const stats = doc.createElement('div');
  stats.className = 'stm-g-stats';
  const scoreEl = doc.createElement('span');
  scoreEl.className = 'stm-g-stat';
  const bestEl = doc.createElement('span');
  bestEl.className = 'stm-g-stat';
  stats.append(scoreEl, bestEl);

  const actions = doc.createElement('div');
  actions.className = 'stm-g-actions';
  const undoBtn = doc.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'stm-g-btn';
  undoBtn.textContent = '悔棋';
  const resetBtn = doc.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'stm-g-btn';
  resetBtn.textContent = '新局';
  actions.append(undoBtn, resetBtn);
  bar.append(stats, actions);

  const stage = doc.createElement('div');
  stage.className = 'stm-g2048-stage';
  const boardEl = doc.createElement('div');
  boardEl.className = 'stm-g2048-board';
  const cells = [];
  for (let i = 0; i < 16; i += 1) {
    const cell = doc.createElement('div');
    cell.className = 'stm-g2048-cell';
    boardEl.append(cell);
    cells.push(cell);
  }

  const overlay = doc.createElement('div');
  overlay.className = 'stm-g-overlay';
  overlay.hidden = true;
  const overlayTitle = doc.createElement('div');
  overlayTitle.className = 'stm-g-overlay-title';
  const overlayBtns = doc.createElement('div');
  overlayBtns.className = 'stm-g-overlay-btns';
  overlay.append(overlayTitle, overlayBtns);
  stage.append(boardEl, overlay);

  const hint = doc.createElement('div');
  hint.className = 'stm-g-hint';
  hint.textContent = '滑屏或方向键合并数字 · 进度自动保存';

  wrap.append(bar, stage, hint);
  container.append(wrap);

  function render() {
    scoreEl.textContent = `分数 ${state.score}`;
    bestEl.textContent = `最高 ${best}`;
    undoBtn.disabled = !state.prev;

    for (let i = 0; i < 16; i += 1) {
      const val = state.grid[i];
      const cell = cells[i];
      cell.textContent = val > 0 ? String(val) : '';
      cell.dataset.val = val > 2048 ? 'super' : String(val);
      cell.classList.toggle('is-filled', val > 0);
      cell.classList.toggle('is-new', i === spawnedIdx);
      cell.classList.toggle('is-merged', mergedSet.has(i));
    }

    const reached2048 = !state.wonAck && state.grid.some(v => v >= 2048);
    const lost = !hasAvailableMove2048(state.grid);

    if (reached2048) {
      overlay.hidden = false;
      overlayTitle.textContent = '达成 2048！';
      overlayBtns.replaceChildren();
      const contBtn = doc.createElement('button');
      contBtn.type = 'button';
      contBtn.className = 'stm-g-btn is-primary';
      contBtn.textContent = '继续挑战';
      contBtn.addEventListener('click', () => {
        state.wonAck = true;
        persist();
        render();
      });
      const againBtn = doc.createElement('button');
      againBtn.type = 'button';
      againBtn.className = 'stm-g-btn';
      againBtn.textContent = '再来一局';
      againBtn.addEventListener('click', restart);
      overlayBtns.append(contBtn, againBtn);
    } else if (lost) {
      overlay.hidden = false;
      overlayTitle.textContent = `本局结束 · ${state.score} 分`;
      overlayBtns.replaceChildren();
      if (state.prev) {
        const backBtn = doc.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'stm-g-btn';
        backBtn.textContent = '悔一步';
        backBtn.addEventListener('click', undo);
        overlayBtns.append(backBtn);
      }
      const againBtn = doc.createElement('button');
      againBtn.type = 'button';
      againBtn.className = 'stm-g-btn is-primary';
      againBtn.textContent = '再来一局';
      againBtn.addEventListener('click', restart);
      overlayBtns.append(againBtn);
    } else {
      overlay.hidden = true;
    }
  }

  function applyMove(dir) {
    if (!overlay.hidden) return;
    const res = slideBoard2048(state.grid, dir);
    if (!res.moved) return;
    state.prev = { grid: [...state.grid], score: state.score };
    const spawned = spawnTile2048(res.grid);
    state.grid = spawned.grid;
    state.score += res.scoreDelta;
    if (state.score > best) best = state.score;
    spawnedIdx = spawned.spawnedIndex;
    mergedSet = new Set(res.mergedIndices);
    persist();
    render();
  }

  function undo() {
    if (!state.prev) return;
    state.grid = [...state.prev.grid];
    state.score = state.prev.score;
    state.prev = null;
    spawnedIdx = -1;
    mergedSet = new Set();
    persist();
    render();
  }

  function restart() {
    state = createFresh2048State();
    spawnedIdx = -1;
    mergedSet = new Set();
    persist();
    render();
  }

  undoBtn.addEventListener('click', undo);
  resetBtn.addEventListener('click', restart);

  // Pointer swipe on board (touch & mouse drag both work effortlessly)
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let consumed = false;

  const onPointerDown = evt => {
    if (evt.button !== undefined && evt.button !== 0) return;
    pointerId = evt.pointerId ?? 'mouse';
    startX = evt.clientX;
    startY = evt.clientY;
    consumed = false;
    boardEl.setPointerCapture?.(evt.pointerId);
  };

  const onPointerMove = evt => {
    if (pointerId === null || consumed) return;
    if (evt.pointerId !== undefined && evt.pointerId !== pointerId) return;
    const dx = evt.clientX - startX;
    const dy = evt.clientY - startY;
    if (Math.abs(dx) < 26 && Math.abs(dy) < 26) return;
    consumed = true;
    if (Math.abs(dx) >= Math.abs(dy)) {
      applyMove(dx > 0 ? 'right' : 'left');
    } else {
      applyMove(dy > 0 ? 'down' : 'up');
    }
  };

  const onPointerUp = evt => {
    if (pointerId === null) return;
    if (!consumed) {
      const dx = (evt.clientX ?? startX) - startX;
      const dy = (evt.clientY ?? startY) - startY;
      if (Math.abs(dx) >= 18 || Math.abs(dy) >= 18) {
        if (Math.abs(dx) >= Math.abs(dy)) {
          applyMove(dx > 0 ? 'right' : 'left');
        } else {
          applyMove(dy > 0 ? 'down' : 'up');
        }
      }
    }
    pointerId = null;
    consumed = false;
  };

  boardEl.addEventListener('pointerdown', onPointerDown);
  boardEl.addEventListener('pointermove', onPointerMove);
  boardEl.addEventListener('pointerup', onPointerUp);
  boardEl.addEventListener('pointercancel', () => {
    pointerId = null;
    consumed = false;
  });

  const onKeyDown = evt => {
    if (!isActive() || isTypingElement(doc)) return;
    const keyMap = {
      ArrowLeft: 'left',
      ArrowRight: 'right',
      ArrowUp: 'up',
      ArrowDown: 'down',
      a: 'left',
      A: 'left',
      d: 'right',
      D: 'right',
      w: 'up',
      W: 'up',
      s: 'down',
      S: 'down',
    };
    const dir = keyMap[evt.key];
    if (!dir) return;
    evt.preventDefault();
    applyMove(dir);
  };
  doc.addEventListener('keydown', onKeyDown);

  render();

  return {
    el: wrap,
    onActivate: () => render(),
    onDeactivate: () => {},
    destroy: () => {
      doc.removeEventListener('keydown', onKeyDown);
      wrap.remove();
    },
  };
}

/* ============================================================================
 * 2. Flappy 飞鸟（Canvas DPR 渲染 + 帧率无关物理 + 离焦自动暂停）
 * ============================================================================ */

function createFlappyGame({ doc, container, isActive }) {
  const W = 272;
  const H = 228;
  const GROUND_H = 24;
  const BIRD_X = 72;
  const BIRD_R = 9;
  const PIPE_W = 36;
  const PIPE_SPACING = 148;
  const GRAVITY = 910;
  const FLAP_VY = -278;
  const MAX_VY = 380;

  const saved = readStore(STORAGE_FLAPPY, null);
  let best = Math.max(0, Number(saved?.best) || 0);
  let bestDirty = false;
  let cachedPalette = null;
  let cachedSkyGrad = null;
  let cachedSkyGradKey = '';
  let cachedDpr = 0;

  let mode = 'ready'; // 'ready' | 'playing' | 'paused' | 'over'
  let score = 0;
  let birdY = H * 0.44;
  let birdVy = 0;
  let pipes = [];
  let particles = [];
  let groundOffset = 0;
  let bobPhase = 0;
  let overAt = 0;
  let rafId = 0;
  let lastTs = 0;

  const wrap = doc.createElement('div');
  wrap.className = 'stm-g-pane stm-gflappy-pane';

  const bar = doc.createElement('div');
  bar.className = 'stm-g-bar';
  const stats = doc.createElement('div');
  stats.className = 'stm-g-stats';
  const scoreEl = doc.createElement('span');
  scoreEl.className = 'stm-g-stat';
  const bestEl = doc.createElement('span');
  bestEl.className = 'stm-g-stat';
  stats.append(scoreEl, bestEl);

  const actions = doc.createElement('div');
  actions.className = 'stm-g-actions';
  const pauseBtn = doc.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.className = 'stm-g-btn';
  pauseBtn.textContent = '暂停';
  const resetBtn = doc.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'stm-g-btn';
  resetBtn.textContent = '重开';
  actions.append(pauseBtn, resetBtn);
  bar.append(stats, actions);

  const stage = doc.createElement('div');
  stage.className = 'stm-gflappy-stage';
  const canvas = doc.createElement('canvas');
  canvas.className = 'stm-gflappy-canvas';
  canvas.width = W;
  canvas.height = H;
  const ctx2d = canvas.getContext?.('2d') || null;
  stage.append(canvas);

  const hint = doc.createElement('div');
  hint.className = 'stm-g-hint';
  hint.textContent = '点画面或按空格起飞 · 收起窗口自动暂停';

  wrap.append(bar, stage, hint);
  container.append(wrap);

  function syncHeader() {
    scoreEl.textContent = `得分 ${score}`;
    bestEl.textContent = `最高 ${best}`;
    pauseBtn.disabled = mode !== 'playing' && mode !== 'paused';
    pauseBtn.textContent = mode === 'paused' ? '继续' : '暂停';
  }

  function stopLoop() {
    if (rafId) {
      if (typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(rafId);
      } else {
        clearTimeout(rafId);
      }
      rafId = 0;
    }
    lastTs = 0;
  }

  function refreshPaletteCache() {
    const nextPal = readCanvasPalette(wrap);
    if (!cachedPalette || cachedPalette.skyTop !== nextPal.skyTop || cachedPalette.skyBot !== nextPal.skyBot) {
      cachedSkyGrad = null;
      cachedSkyGradKey = '';
    }
    cachedPalette = nextPal;
  }

  function flushBestScoreIfDirty() {
    if (!bestDirty) return;
    bestDirty = false;
    writeStore(STORAGE_FLAPPY, { best });
  }

  function startLoop() {
    if (rafId || mode !== 'playing') return;
    refreshPaletteCache();
    lastTs = 0;
    const req = globalThis.requestAnimationFrame || (fn => setTimeout(() => fn(Date.now()), 16));
    const tick = ts => {
      rafId = 0;
      if (mode !== 'playing' || !isActive()) {
        drawFrame();
        return;
      }
      const now = Number(ts) || Date.now();
      // 主线程偶发被后台流式吐字/正则占满后，把单帧步长温柔压在 33ms 内，避免小鸟瞬移撞管
      const dt = lastTs ? Math.min(0.033, Math.max(0.001, (now - lastTs) / 1000)) : 0.016;
      lastTs = now;
      stepPhysics(dt);
      drawFrame();
      if (mode === 'playing') {
        rafId = req(tick);
      }
    };
    rafId = req(tick);
  }

  function spawnPipe(xPos) {
    const gap = Math.max(66, 84 - Math.floor(score / 7) * 2);
    const minTop = 26;
    const maxTop = H - GROUND_H - gap - 26;
    const gapY = minTop + Math.random() * Math.max(20, maxTop - minTop);
    pipes.push({ x: xPos, gapY, gap, passed: false });
  }

  function resetToReady() {
    stopLoop();
    mode = 'ready';
    score = 0;
    birdY = H * 0.44;
    birdVy = 0;
    pipes = [];
    particles = [];
    groundOffset = 0;
    bobPhase = 0;
    syncHeader();
    drawFrame();
  }

  function flap() {
    if (mode === 'over') {
      if (Date.now() - overAt < 300) return;
      resetToReady();
    }
    if (mode === 'ready' || mode === 'paused') {
      if (mode === 'ready') {
        pipes = [];
        spawnPipe(W + 64);
      }
      mode = 'playing';
      syncHeader();
    }
    if (mode === 'playing') {
      birdVy = FLAP_VY;
      for (let i = 0; i < 3; i += 1) {
        particles.push({
          x: BIRD_X - 6,
          y: birdY + (Math.random() - 0.5) * 6,
          vx: -28 - Math.random() * 24,
          vy: (Math.random() - 0.5) * 36,
          life: 1,
        });
      }
      startLoop();
    }
  }

  function pauseGame() {
    if (mode !== 'playing') return;
    mode = 'paused';
    stopLoop();
    flushBestScoreIfDirty();
    syncHeader();
    drawFrame();
  }

  function triggerGameOver() {
    mode = 'over';
    overAt = Date.now();
    stopLoop();
    if (score > best) {
      best = score;
      bestDirty = true;
    }
    flushBestScoreIfDirty();
    syncHeader();
    drawFrame();
  }

  function stepPhysics(dt) {
    const speed = Math.min(138, 102 + score * 1.15);
    groundOffset = (groundOffset + speed * dt) % 18;
    bobPhase += dt * 7;

    birdVy = Math.min(MAX_VY, birdVy + GRAVITY * dt);
    birdY += birdVy * dt;

    if (birdY - BIRD_R < 2) {
      birdY = BIRD_R + 2;
      birdVy = 0;
    }
    if (birdY + BIRD_R >= H - GROUND_H) {
      birdY = H - GROUND_H - BIRD_R;
      triggerGameOver();
      return;
    }

    for (const p of pipes) {
      p.x -= speed * dt;
      if (!p.passed && p.x + PIPE_W < BIRD_X) {
        p.passed = true;
        score += 1;
        if (score > best) {
          best = score;
          bestDirty = true;
        }
        syncHeader();
      }
    }
    if (pipes.length === 0 || pipes[pipes.length - 1].x <= W - PIPE_SPACING) {
      spawnPipe(W + 24);
    }
    if (pipes.length > 0 && pipes[0].x + PIPE_W < -20) {
      pipes.shift();
    }

    // Forgiving circular hitbox
    const hitR = BIRD_R * 0.78;
    for (const p of pipes) {
      if (BIRD_X + hitR > p.x && BIRD_X - hitR < p.x + PIPE_W) {
        if (birdY - hitR < p.gapY || birdY + hitR > p.gapY + p.gap) {
          triggerGameOver();
          return;
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt * 2.6;
      if (pt.life <= 0) particles.splice(i, 1);
    }
  }

  function drawFrame() {
    const ctx = ctx2d || canvas.getContext?.('2d');
    if (!ctx) return;

    const dpr = Math.min(2, Math.max(1, Number(globalThis.devicePixelRatio) || 1));
    if (cachedDpr !== dpr || canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      cachedDpr = dpr;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      cachedSkyGrad = null;
      cachedSkyGradKey = '';
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 游玩循环中严禁每帧 60Hz 调用 getComputedStyle（后台流式吐字改 DOM 时会强迫全页同步样式重算导致周期性掉帧卡顿）
    const pal = cachedPalette || (cachedPalette = readCanvasPalette(wrap));

    // Sky gradient（按色板复用渐变对象，避免 60Hz 反复创建 CanvasGradient）
    const gradKey = `${pal.skyTop}|${pal.skyBot}`;
    if (!cachedSkyGrad || cachedSkyGradKey !== gradKey) {
      const sky = ctx.createLinearGradient(0, 0, 0, H - GROUND_H);
      sky.addColorStop(0, pal.skyTop);
      sky.addColorStop(1, pal.skyBot);
      cachedSkyGrad = sky;
      cachedSkyGradKey = gradKey;
    }
    ctx.fillStyle = cachedSkyGrad;
    ctx.fillRect(0, 0, W, H);

    // Distant minimalist hills
    ctx.fillStyle = pal.ridge;
    ctx.beginPath();
    ctx.moveTo(0, H - GROUND_H);
    ctx.quadraticCurveTo(54, H - GROUND_H - 36, 118, H - GROUND_H - 12);
    ctx.quadraticCurveTo(188, H - GROUND_H - 44, W, H - GROUND_H - 16);
    ctx.lineTo(W, H - GROUND_H);
    ctx.closePath();
    ctx.fill();

    // Pipes
    for (const p of pipes) {
      const topH = Math.max(0, p.gapY);
      const botY = p.gapY + p.gap;
      const botH = Math.max(0, H - GROUND_H - botY);

      ctx.fillStyle = pal.pipe;
      ctx.strokeStyle = pal.pipeStroke;
      ctx.lineWidth = 1;

      if (topH > 0) {
        ctx.fillRect(p.x, 0, PIPE_W, topH);
        ctx.fillStyle = pal.pipeCap;
        ctx.fillRect(p.x - 2, Math.max(0, topH - 11), PIPE_W + 4, 11);
        ctx.strokeRect(p.x - 2, Math.max(0, topH - 11), PIPE_W + 4, 11);
      }
      if (botH > 0) {
        ctx.fillStyle = pal.pipe;
        ctx.fillRect(p.x, botY, PIPE_W, botH);
        ctx.fillStyle = pal.pipeCap;
        ctx.fillRect(p.x - 2, botY, PIPE_W + 4, 11);
        ctx.strokeRect(p.x - 2, botY, PIPE_W + 4, 11);
      }
    }

    // Ground strip
    ctx.fillStyle = pal.ground;
    ctx.fillRect(0, H - GROUND_H, W, GROUND_H);
    ctx.strokeStyle = pal.groundLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, H - GROUND_H + 0.5);
    ctx.lineTo(W, H - GROUND_H + 0.5);
    ctx.stroke();

    // Moving subtle ticks on ground
    ctx.strokeStyle = pal.ridge;
    for (let x = -groundOffset; x < W + 18; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, H - GROUND_H + 6);
      ctx.lineTo(x - 6, H - 4);
      ctx.stroke();
    }

    // Flap particles
    for (const pt of particles) {
      ctx.globalAlpha = Math.max(0, pt.life * 0.65);
      ctx.fillStyle = pal.birdWing;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Bird
    const angle = mode === 'ready' ? 0 : Math.max(-0.48, Math.min(1.05, birdVy / 340));
    ctx.save();
    ctx.translate(BIRD_X, birdY);
    ctx.rotate(angle);

    // Body
    ctx.fillStyle = pal.bird;
    ctx.beginPath();
    ctx.ellipse(0, 0, BIRD_R + 1.5, BIRD_R - 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wing
    const wingY = Math.sin(bobPhase) * 2.2;
    ctx.fillStyle = pal.birdWing;
    ctx.beginPath();
    ctx.ellipse(-2.5, 1 + wingY, 5.2, 3.2, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Beak
    ctx.fillStyle = pal.birdBeak;
    ctx.beginPath();
    ctx.moveTo(8, -1.5);
    ctx.lineTo(14.5, 1);
    ctx.lineTo(8, 3.5);
    ctx.closePath();
    ctx.fill();

    // Eye
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(4.2, -2.5, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1d22';
    ctx.beginPath();
    ctx.arc(4.8, -2.5, 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Center score during play
    if (mode === 'playing' || mode === 'paused') {
      ctx.fillStyle = pal.ink;
      ctx.font = '600 22px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(score), W / 2, 32);
    }

    // Overlay prompt text
    if (mode !== 'playing') {
      ctx.fillStyle = pal.isLight ? 'rgba(246,243,237,0.72)' : 'rgba(16,20,27,0.58)';
      ctx.fillRect(46, H / 2 - 32, W - 92, 64);
      ctx.strokeStyle = pal.groundLine;
      ctx.lineWidth = 1;
      ctx.strokeRect(46.5, H / 2 - 31.5, W - 93, 63);

      ctx.fillStyle = pal.ink;
      ctx.font = '600 13.5px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      const title =
        mode === 'ready'
          ? '轻点画面起飞'
          : mode === 'paused'
            ? '已暂停'
            : `坠落 · 得分 ${score}`;
      ctx.fillText(title, W / 2, H / 2 - 6);

      ctx.fillStyle = pal.muted;
      ctx.font = '11.5px system-ui, -apple-system, sans-serif';
      const sub =
        mode === 'ready'
          ? '穿越缝隙得 1 分'
          : mode === 'paused'
            ? '点画面或继续键恢复'
            : `最高纪录 ${best} · 点画面再来`;
      ctx.fillText(sub, W / 2, H / 2 + 16);
    }
  }

  canvas.addEventListener('pointerdown', evt => {
    evt.preventDefault();
    flap();
  });

  pauseBtn.addEventListener('click', () => {
    if (mode === 'playing') pauseGame();
    else if (mode === 'paused') {
      mode = 'playing';
      syncHeader();
      startLoop();
    }
  });

  resetBtn.addEventListener('click', resetToReady);

  const onKeyDown = evt => {
    if (!isActive() || isTypingElement(doc)) return;
    if (evt.code === 'Space' || evt.key === ' ' || evt.key === 'ArrowUp' || evt.key === 'w' || evt.key === 'W') {
      evt.preventDefault();
      flap();
    } else if (evt.key === 'p' || evt.key === 'P') {
      if (mode === 'playing') pauseGame();
      else if (mode === 'paused') {
        mode = 'playing';
        syncHeader();
        startLoop();
      }
    }
  };
  doc.addEventListener('keydown', onKeyDown);

  const onVisibility = () => {
    if (doc.hidden && mode === 'playing') {
      pauseGame();
    }
  };
  doc.addEventListener('visibilitychange', onVisibility);

  syncHeader();
  drawFrame();

  return {
    el: wrap,
    onActivate: () => {
      refreshPaletteCache();
      syncHeader();
      drawFrame();
    },
    onDeactivate: () => {
      pauseGame();
      flushBestScoreIfDirty();
    },
    destroy: () => {
      stopLoop();
      flushBestScoreIfDirty();
      doc.removeEventListener('keydown', onKeyDown);
      doc.removeEventListener('visibilitychange', onVisibility);
      wrap.remove();
    },
  };
}

/* ============================================================================
 * 3. 羊了个羊 / 叠叠乐（多层压牌三消 + 10 款精绘矿物风 SVG 纹样 + 3 道具）
 * ============================================================================ */

export const SHEEP_TYPES = Object.freeze([
  {
    id: 'fan',
    label: '折扇',
    color: '#d4a654',
    svg: '<path d="M4 16a9.5 9.5 0 0 1 16 0l-8 4z"/><line x1="12" y1="20" x2="12" y2="9"/><line x1="12" y1="20" x2="7.5" y2="11.5"/><line x1="12" y1="20" x2="16.5" y2="11.5"/>',
  },
  {
    id: 'bamboo',
    label: '青竹',
    color: '#5fa982',
    svg: '<line x1="12" y1="4" x2="12" y2="20"/><line x1="9.5" y1="10" x2="14.5" y2="10"/><line x1="9.5" y1="15.5" x2="14.5" y2="15.5"/><path d="M12 8c3-2.5 6-2 7-1-1 2.2-3.5 3.5-7 1z"/><path d="M12 13c-3-2-5.5-1.5-6.5-.5 1 2 3.2 3 6.5.5z"/>',
  },
  {
    id: 'tea',
    label: '茶盏',
    color: '#5c9bb8',
    svg: '<path d="M5 10h11v4.5a5.5 5.5 0 0 1-11 0V10z"/><path d="M16 11h2a2 2 0 0 1 0 4h-2"/><line x1="7" y1="20" x2="14" y2="20"/><path d="M8.5 7c0-1.2 1-1.5 1-2.5M12.5 7c0-1.2 1-1.5 1-2.5"/>',
  },
  {
    id: 'blossom',
    label: '桃花',
    color: '#d67b8e',
    svg: '<circle cx="12" cy="7" r="2.6"/><circle cx="16.8" cy="10.5" r="2.6"/><circle cx="15" cy="16" r="2.6"/><circle cx="9" cy="16" r="2.6"/><circle cx="7.2" cy="10.5" r="2.6"/><circle cx="12" cy="12" r="1.4"/>',
  },
  {
    id: 'moon',
    label: '新月',
    color: '#9b89c7',
    svg: '<path d="M18.5 14.5A7.5 7.5 0 0 1 9.5 5.5a7.5 7.5 0 1 0 9 9z"/><circle cx="16" cy="7.5" r="1"/>',
  },
  {
    id: 'lantern',
    label: '花灯',
    color: '#d4745b',
    svg: '<line x1="12" y1="3.5" x2="12" y2="6"/><rect x="7" y="6" width="10" height="11" rx="4.5"/><line x1="7.5" y1="11.5" x2="16.5" y2="11.5"/><line x1="12" y1="17" x2="12" y2="20.5"/>',
  },
  {
    id: 'cloud',
    label: '祥云',
    color: '#6b8ec4',
    svg: '<path d="M6.5 16.5h10.5a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.6-1.2A3.5 3.5 0 0 0 6.5 16.5z"/>',
  },
  {
    id: 'jade',
    label: '玉佩',
    color: '#4ea89b',
    svg: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.6"/><line x1="12" y1="2.5" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="21.5"/>',
  },
  {
    id: 'koi',
    label: '锦鲤',
    color: '#d48d52',
    svg: '<path d="M4.5 12c3.2-4.2 8.2-4.8 12.2-1.5L20 8.5v7l-3.3-2c-4 3.3-9 2.7-12.2-1.5z"/><circle cx="8.5" cy="11.2" r="0.9"/>',
  },
  {
    id: 'scroll',
    label: '书卷',
    color: '#9c866d',
    svg: '<rect x="5" y="5.5" width="14" height="13" rx="2"/><line x1="8.5" y1="5.5" x2="8.5" y2="18.5"/><line x1="11.5" y1="9.5" x2="16" y2="9.5"/><line x1="11.5" y1="13" x2="15" y2="13"/>',
  },
]);

const SHEEP_TYPE_MAP = new Map(SHEEP_TYPES.map(t => [t.id, t]));

export function isSheepTileExposed(tile, aliveTiles) {
  if (!tile || tile.removed) return false;
  for (const other of aliveTiles) {
    if (!other || other.removed || other.id === tile.id) continue;
    if (other.layer > tile.layer) {
      if (Math.abs(other.gx - tile.gx) < 2 && Math.abs(other.gy - tile.gy) < 2) {
        return false;
      }
    }
  }
  return true;
}

export function insertIntoSheepTray(tray, tile) {
  const next = Array.isArray(tray) ? [...tray] : [];
  let insertIdx = next.length;
  for (let i = next.length - 1; i >= 0; i -= 1) {
    if (next[i].type === tile.type) {
      insertIdx = i + 1;
      break;
    }
  }
  next.splice(insertIdx, 0, tile);

  let clearedType = null;
  let clearedTiles = [];
  for (let i = 0; i <= next.length - 3; i += 1) {
    if (next[i].type === next[i + 1].type && next[i].type === next[i + 2].type) {
      clearedType = next[i].type;
      clearedTiles = next.splice(i, 3);
      break;
    }
  }

  return {
    tray: next,
    clearedType,
    clearedTiles,
    overflow: next.length >= 7,
  };
}

function shuffleInPlace(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildSheepSlots(levelNum) {
  const slots = [];
  const pushGrid = (layer, xs, ys) => {
    for (const y of ys) {
      for (const x of xs) {
        slots.push({ gx: x, gy: y, layer });
      }
    }
  };

  if (levelNum === 1) {
    // 30 张（10 组三消 · 热身局）
    pushGrid(0, [1, 3, 5, 7, 9], [1, 3, 5]); // 15
    pushGrid(1, [2, 4, 6, 8], [2, 4]); // 8
    pushGrid(2, [3, 5, 7], [3]); // 3
    slots.push({ gx: 1, gy: 7, layer: 1 }, { gx: 5, gy: 7, layer: 1 }, { gx: 9, gy: 7, layer: 1 }); // +3 = 29
    slots.push({ gx: 5, gy: 1, layer: 2 }); // +1 = 30
  } else if (levelNum === 2) {
    // 48 张（16 组三消 · 渐入佳境）
    pushGrid(0, [1, 3, 5, 7, 9], [0, 2, 4, 6]); // 20
    pushGrid(1, [2, 4, 6, 8], [1, 3, 5]); // 12
    pushGrid(2, [1, 3, 5, 7, 9], [2, 4]); // 10
    pushGrid(3, [3, 5, 7], [1, 5]); // 6 => 48
  } else {
    // 第 3 关及以后：66 ~ 78 张（5 层交错 + 两侧叠牌堆）
    const extraTriples = Math.min(4, Math.max(0, levelNum - 3));
    pushGrid(0, [1, 3, 5, 7, 9], [0, 2, 4, 6]); // 20
    pushGrid(1, [2, 4, 6, 8], [1, 3, 5, 7]); // 16
    pushGrid(2, [1, 3, 5, 7, 9], [1, 3, 5]); // 15
    pushGrid(3, [2, 4, 6, 8], [2, 4]); // 8
    pushGrid(4, [3, 5, 7], [3]); // 3 => 62
    // 顶部与左右小叠堆补至 66 + extraTriples * 3
    const extras = [
      { gx: 1, gy: 7, layer: 2 },
      { gx: 9, gy: 7, layer: 2 },
      { gx: 5, gy: 1, layer: 4 },
      { gx: 5, gy: 5, layer: 4 },
      { gx: 0, gy: 3, layer: 3 },
      { gx: 10, gy: 3, layer: 3 },
      { gx: 4, gy: 3, layer: 5 },
      { gx: 6, gy: 3, layer: 5 },
      { gx: 5, gy: 2, layer: 5 },
      { gx: 5, gy: 4, layer: 5 },
      { gx: 2, gy: 6, layer: 3 },
      { gx: 8, gy: 6, layer: 3 },
      { gx: 3, gy: 1, layer: 4 },
      { gx: 7, gy: 1, layer: 4 },
      { gx: 5, gy: 6, layer: 4 },
      { gx: 5, gy: 0, layer: 3 },
    ];
    const need = 4 + extraTriples * 3;
    for (let i = 0; i < need && i < extras.length; i += 1) {
      slots.push(extras[i]);
    }
  }

  // 严格保证总数是 3 的倍数
  while (slots.length % 3 !== 0) slots.pop();
  return slots;
}

export function generateSheepLevel(levelNum = 1, rng = Math.random) {
  const safeLevel = Math.max(1, Math.round(Number(levelNum) || 1));
  const slots = buildSheepSlots(safeLevel);
  const typeCount = safeLevel === 1 ? 5 : safeLevel === 2 ? 7 : Math.min(SHEEP_TYPES.length, 7 + safeLevel - 2);
  const activeTypes = SHEEP_TYPES.slice(0, typeCount).map(t => t.id);

  const triples = slots.length / 3;
  const deck = [];
  for (let i = 0; i < triples; i += 1) {
    const typeId = activeTypes[i % activeTypes.length];
    deck.push(typeId, typeId, typeId);
  }

  // 分层均衡洗牌：避免同花色全部埋在最底层死锁，同时保持叠牌趣味
  const byLayer = [...slots].sort((a, b) => b.layer - a.layer);
  const chunkSize = Math.max(9, Math.floor(deck.length / 3));
  const balancedDeck = [];
  const shuffledTriples = [];
  for (let i = 0; i < triples; i += 1) {
    shuffledTriples.push(activeTypes[i % activeTypes.length]);
  }
  shuffleInPlace(shuffledTriples, rng);
  for (const tId of shuffledTriples) {
    balancedDeck.push(tId, tId, tId);
  }
  for (let start = 0; start < balancedDeck.length; start += chunkSize) {
    const slice = balancedDeck.slice(start, start + chunkSize);
    shuffleInPlace(slice, rng);
    for (let k = 0; k < slice.length; k += 1) {
      balancedDeck[start + k] = slice[k];
    }
  }

  const tiles = byLayer.map((slot, idx) => ({
    id: `st_${safeLevel}_${idx}`,
    gx: slot.gx,
    gy: slot.gy,
    layer: slot.layer,
    type: balancedDeck[idx],
    removed: false,
  }));

  return {
    level: safeLevel,
    tiles,
    tray: [],
    staging: [],
    props: { remove: 1, undo: 2, shuffle: 1 },
    history: [],
    status: 'playing', // 'playing' | 'won' | 'lost'
  };
}

function renderSheepGlyphSvg(typeId) {
  const meta = SHEEP_TYPE_MAP.get(typeId) || SHEEP_TYPES[0];
  return (
    `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="${meta.color}" ` +
    `stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${meta.svg}</svg>`
  );
}

function createSheepGame({ doc, container }) {
  const saved = readStore(STORAGE_SHEEP, null);
  let clearedLevels = Math.max(0, Number(saved?.clearedLevels) || 0);
  let state =
    saved?.state && Array.isArray(saved.state.tiles) && saved.state.tiles.length > 0
      ? saved.state
      : generateSheepLevel(1);

  function persist() {
    writeStore(STORAGE_SHEEP, {
      clearedLevels,
      state: {
        level: state.level,
        tiles: state.tiles,
        tray: state.tray,
        staging: state.staging,
        props: state.props,
        history: (state.history || []).slice(-12),
        status: state.status,
      },
    });
  }

  const wrap = doc.createElement('div');
  wrap.className = 'stm-g-pane stm-gsheep-pane';

  const bar = doc.createElement('div');
  bar.className = 'stm-g-bar';
  const stats = doc.createElement('div');
  stats.className = 'stm-g-stats';
  const levelEl = doc.createElement('span');
  levelEl.className = 'stm-g-stat';
  const remainEl = doc.createElement('span');
  remainEl.className = 'stm-g-stat';
  stats.append(levelEl, remainEl);

  const actions = doc.createElement('div');
  actions.className = 'stm-g-actions';
  const prevLvBtn = doc.createElement('button');
  prevLvBtn.type = 'button';
  prevLvBtn.className = 'stm-g-btn';
  prevLvBtn.textContent = '重玩本关';
  const nextLvBtn = doc.createElement('button');
  nextLvBtn.type = 'button';
  nextLvBtn.className = 'stm-g-btn';
  nextLvBtn.textContent = '换关';
  actions.append(prevLvBtn, nextLvBtn);
  bar.append(stats, actions);

  const stage = doc.createElement('div');
  stage.className = 'stm-gsheep-stage';
  const boardEl = doc.createElement('div');
  boardEl.className = 'stm-gsheep-board';

  const overlay = doc.createElement('div');
  overlay.className = 'stm-g-overlay';
  overlay.hidden = true;
  const overlayTitle = doc.createElement('div');
  overlayTitle.className = 'stm-g-overlay-title';
  const overlayBtns = doc.createElement('div');
  overlayBtns.className = 'stm-g-overlay-btns';
  overlay.append(overlayTitle, overlayBtns);
  stage.append(boardEl, overlay);

  const stagingEl = doc.createElement('div');
  stagingEl.className = 'stm-gsheep-staging';
  stagingEl.hidden = true;

  const trayEl = doc.createElement('div');
  trayEl.className = 'stm-gsheep-tray';

  const propsBar = doc.createElement('div');
  propsBar.className = 'stm-gsheep-props';
  const btnRemove = doc.createElement('button');
  btnRemove.type = 'button';
  btnRemove.className = 'stm-g-btn';
  const btnUndo = doc.createElement('button');
  btnUndo.type = 'button';
  btnUndo.className = 'stm-g-btn';
  const btnShuffle = doc.createElement('button');
  btnShuffle.type = 'button';
  btnShuffle.className = 'stm-g-btn';
  propsBar.append(btnRemove, btnUndo, btnShuffle);

  wrap.append(bar, stage, stagingEl, trayEl, propsBar);
  container.append(wrap);

  function countAliveBoard() {
    let n = 0;
    for (const t of state.tiles) {
      if (!t.removed) n += 1;
    }
    return n;
  }

  function checkVictory() {
    if (countAliveBoard() === 0 && state.tray.length === 0 && state.staging.length === 0) {
      state.status = 'won';
      clearedLevels = Math.max(clearedLevels, state.level);
    }
  }

  function pickBoardTile(tile) {
    if (state.status !== 'playing') return;
    const alive = state.tiles.filter(t => !t.removed);
    if (!isSheepTileExposed(tile, alive)) return;

    const prevTray = [...state.tray];
    tile.removed = true;
    const res = insertIntoSheepTray(state.tray, { id: tile.id, type: tile.type });
    state.tray = res.tray;
    state.history = (state.history || []).concat([
      {
        source: 'board',
        tileId: tile.id,
        cleared: Boolean(res.clearedType),
        prevTray,
      },
    ]);

    if (res.overflow) {
      state.status = 'lost';
    } else {
      checkVictory();
    }
    persist();
    render();
  }

  function pickStagedTile(index) {
    if (state.status !== 'playing') return;
    if (index < 0 || index >= state.staging.length) return;
    const prevTray = [...state.tray];
    const [picked] = state.staging.splice(index, 1);
    const res = insertIntoSheepTray(state.tray, picked);
    state.tray = res.tray;
    state.history = (state.history || []).concat([
      {
        source: 'staging',
        tile: picked,
        index,
        cleared: Boolean(res.clearedType),
        prevTray,
      },
    ]);
    if (res.overflow) {
      state.status = 'lost';
    } else {
      checkVictory();
    }
    persist();
    render();
  }

  function useRemoveProp() {
    if (state.props.remove <= 0 || state.tray.length === 0) return;
    const room = Math.max(0, 3 - state.staging.length);
    if (room <= 0) return;
    const moveCount = Math.min(room, 3, state.tray.length);
    const moved = state.tray.splice(0, moveCount);
    state.staging.push(...moved);
    state.props.remove -= 1;
    if (state.status === 'lost' && state.tray.length < 7) {
      state.status = 'playing';
    }
    state.history = []; // 移出后重置撤回链避免错位
    persist();
    render();
  }

  function useUndoProp() {
    if (state.props.undo <= 0 || !state.history?.length) return;
    const last = state.history[state.history.length - 1];
    if (last.cleared) return; // 已经三消掉的不撤回
    state.history.pop();
    state.tray = [...last.prevTray];
    if (last.source === 'board') {
      const target = state.tiles.find(t => t.id === last.tileId);
      if (target) target.removed = false;
    } else if (last.source === 'staging') {
      state.staging.splice(Math.min(last.index, state.staging.length), 0, last.tile);
    }
    state.props.undo -= 1;
    if (state.status === 'lost' && state.tray.length < 7) {
      state.status = 'playing';
    }
    persist();
    render();
  }

  function useShuffleProp() {
    if (state.status !== 'playing' || state.props.shuffle <= 0) return;
    const alive = state.tiles.filter(t => !t.removed);
    if (alive.length <= 1) return;
    const types = alive.map(t => t.type);
    shuffleInPlace(types);
    alive.forEach((t, idx) => {
      t.type = types[idx];
    });
    state.props.shuffle -= 1;
    persist();
    render();
  }

  function startLevel(lv) {
    state = generateSheepLevel(lv);
    persist();
    render();
  }

  function render() {
    const alive = state.tiles.filter(t => !t.removed);
    const totalLeft = alive.length + state.staging.length + state.tray.length;
    levelEl.textContent = `第 ${state.level} 关`;
    remainEl.textContent = `余 ${totalLeft} 张`;

    // Render layered board
    boardEl.replaceChildren();
    const sorted = [...alive].sort((a, b) => a.layer - b.layer || a.gy - b.gy || a.gx - b.gx);
    const cellW = 21; // 12 units * 21 = 252px; each tile = 2 units = 38px (with 4px breathing gap)
    const cellH = 20; // 10 units * 20 = 200px; each tile = 36px
    for (const tile of sorted) {
      const exposed = isSheepTileExposed(tile, alive);
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = `stm-gsheep-tile${exposed ? ' is-open' : ' is-covered'}`;
      btn.style.left = `${Math.round(tile.gx * cellW + 4)}px`;
      btn.style.top = `${Math.round(tile.gy * cellH + 4)}px`;
      btn.style.zIndex = String(tile.layer * 10 + 1);
      btn.disabled = !exposed || state.status !== 'playing';
      btn.title = SHEEP_TYPE_MAP.get(tile.type)?.label || '';
      btn.innerHTML = renderSheepGlyphSvg(tile.type);
      if (exposed) {
        btn.addEventListener('click', () => pickBoardTile(tile));
      }
      boardEl.append(btn);
    }

    // Staging shelf (only shown when tiles moved out)
    stagingEl.replaceChildren();
    stagingEl.hidden = state.staging.length === 0;
    if (state.staging.length > 0) {
      const tag = doc.createElement('span');
      tag.className = 'stm-gsheep-stage-tag';
      tag.textContent = '移出区';
      stagingEl.append(tag);
      state.staging.forEach((item, idx) => {
        const sBtn = doc.createElement('button');
        sBtn.type = 'button';
        sBtn.className = 'stm-gsheep-mini-tile is-staged';
        sBtn.title = `点此取回「${SHEEP_TYPE_MAP.get(item.type)?.label || ''}」`;
        sBtn.innerHTML = renderSheepGlyphSvg(item.type);
        sBtn.addEventListener('click', () => pickStagedTile(idx));
        stagingEl.append(sBtn);
      });
    }

    // 7-slot Tray
    trayEl.replaceChildren();
    for (let i = 0; i < 7; i += 1) {
      const slot = doc.createElement('div');
      slot.className = 'stm-gsheep-slot';
      const item = state.tray[i];
      if (item) {
        slot.classList.add('is-filled');
        slot.innerHTML = renderSheepGlyphSvg(item.type);
      }
      trayEl.append(slot);
    }

    // Props state
    const canUndo =
      state.props.undo > 0 &&
      state.history?.length > 0 &&
      !state.history[state.history.length - 1].cleared;
    btnRemove.textContent = `移出 (${state.props.remove})`;
    btnRemove.disabled = state.props.remove <= 0 || state.tray.length === 0 || state.staging.length >= 3;
    btnUndo.textContent = `撤回 (${state.props.undo})`;
    btnUndo.disabled = !canUndo;
    btnShuffle.textContent = `洗牌 (${state.props.shuffle})`;
    btnShuffle.disabled = state.status !== 'playing' || state.props.shuffle <= 0 || alive.length <= 1;

    // Overlay for win / overflow
    if (state.status === 'won') {
      overlay.hidden = false;
      overlayTitle.textContent = `第 ${state.level} 关清空！`;
      overlayBtns.replaceChildren();
      const nextBtn = doc.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'stm-g-btn is-primary';
      nextBtn.textContent = `挑战第 ${state.level + 1} 关`;
      nextBtn.addEventListener('click', () => startLevel(state.level + 1));
      overlayBtns.append(nextBtn);
    } else if (state.status === 'lost') {
      overlay.hidden = false;
      overlayTitle.textContent = '卡槽满啦';
      overlayBtns.replaceChildren();
      if (state.props.remove > 0 && state.staging.length < 3) {
        const rescueBtn = doc.createElement('button');
        rescueBtn.type = 'button';
        rescueBtn.className = 'stm-g-btn is-primary';
        rescueBtn.textContent = '移出 3 张续命';
        rescueBtn.addEventListener('click', useRemoveProp);
        overlayBtns.append(rescueBtn);
      } else if (canUndo) {
        const rescueUndo = doc.createElement('button');
        rescueUndo.type = 'button';
        rescueUndo.className = 'stm-g-btn is-primary';
        rescueUndo.textContent = '撤回一步';
        rescueUndo.addEventListener('click', useUndoProp);
        overlayBtns.append(rescueUndo);
      }
      const retryBtn = doc.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'stm-g-btn';
      retryBtn.textContent = '重开本关';
      retryBtn.addEventListener('click', () => startLevel(state.level));
      overlayBtns.append(retryBtn);
    } else {
      overlay.hidden = true;
    }
  }

  prevLvBtn.addEventListener('click', () => startLevel(state.level));
  nextLvBtn.addEventListener('click', () => startLevel(state.level >= 5 ? 1 : state.level + 1));
  btnRemove.addEventListener('click', useRemoveProp);
  btnUndo.addEventListener('click', useUndoProp);
  btnShuffle.addEventListener('click', useShuffleProp);

  render();

  return {
    el: wrap,
    onActivate: () => render(),
    onDeactivate: () => {},
    destroy: () => {
      wrap.remove();
    },
  };
}

/* ============================================================================
 * 4. 五子棋（无限可拖拽棋盘 · 自选执黑先手/执白后手 · 轻松/进阶双难度启发式 AI）
 * ============================================================================ */

export const GOMOKU_SIZE = 11;
const GOMOKU_DIRS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

export function gomokuKey(r, c) {
  return `${r},${c}`;
}

export function parseGomokuKey(key) {
  const [r, c] = String(key || '').split(',').map(Number);
  return [Number.isFinite(r) ? r : 0, Number.isFinite(c) ? c : 0];
}

export function checkInfiniteGomokuWinner(stones, lastR, lastC) {
  const stone = stones?.get?.(gomokuKey(lastR, lastC));
  if (!stone) return null;

  for (const [dr, dc] of GOMOKU_DIRS) {
    const line = [[lastR, lastC]];
    for (let step = 1; step < 5; step += 1) {
      const r = lastR + dr * step;
      const c = lastC + dc * step;
      if (stones.get(gomokuKey(r, c)) !== stone) break;
      line.push([r, c]);
    }
    for (let step = 1; step < 5; step += 1) {
      const r = lastR - dr * step;
      const c = lastC - dc * step;
      if (stones.get(gomokuKey(r, c)) !== stone) break;
      line.unshift([r, c]);
    }
    if (line.length >= 5) {
      return { winner: stone, line };
    }
  }
  return null;
}

export function checkGomokuWinner(board, lastR, lastC) {
  if (board instanceof Map) {
    return checkInfiniteGomokuWinner(board, lastR, lastC);
  }
  const stone = board[lastR]?.[lastC];
  if (!stone) return null;
  const n = board.length;

  for (const [dr, dc] of GOMOKU_DIRS) {
    const line = [[lastR, lastC]];
    for (let step = 1; step < 5; step += 1) {
      const r = lastR + dr * step;
      const c = lastC + dc * step;
      if (r < 0 || r >= n || c < 0 || c >= n || board[r][c] !== stone) break;
      line.push([r, c]);
    }
    for (let step = 1; step < 5; step += 1) {
      const r = lastR - dr * step;
      const c = lastC - dc * step;
      if (r < 0 || r >= n || c < 0 || c >= n || board[r][c] !== stone) break;
      line.unshift([r, c]);
    }
    if (line.length >= 5) {
      return { winner: stone, line };
    }
  }
  return null;
}

function scoreAxisForStone(board, r, c, dr, dc, stone) {
  const n = board.length;
  let count = 1;
  let openEnds = 0;

  let i = 1;
  while (true) {
    const nr = r + dr * i;
    const nc = c + dc * i;
    if (nr < 0 || nr >= n || nc < 0 || nc >= n) break;
    if (board[nr][nc] === stone) {
      count += 1;
      i += 1;
    } else {
      if (board[nr][nc] === 0) openEnds += 1;
      break;
    }
  }

  let j = 1;
  while (true) {
    const nr = r - dr * j;
    const nc = c - dc * j;
    if (nr < 0 || nr >= n || nc < 0 || nc >= n) break;
    if (board[nr][nc] === stone) {
      count += 1;
      j += 1;
    } else {
      if (board[nr][nc] === 0) openEnds += 1;
      break;
    }
  }

  if (count >= 5) return 1000000;
  if (count === 4) return openEnds === 2 ? 120000 : openEnds === 1 ? 15000 : 0;
  if (count === 3) return openEnds === 2 ? 11000 : openEnds === 1 ? 1200 : 0;
  if (count === 2) return openEnds === 2 ? 750 : openEnds === 1 ? 140 : 0;
  return openEnds === 2 ? 35 : 8;
}

function scoreInfiniteAxisForStone(stones, r, c, dr, dc, stone) {
  let count = 1;
  let openEnds = 0;

  let i = 1;
  while (i <= 5) {
    const val = stones.get(gomokuKey(r + dr * i, c + dc * i)) || 0;
    if (val === stone) {
      count += 1;
      i += 1;
    } else {
      if (val === 0) openEnds += 1;
      break;
    }
  }

  let j = 1;
  while (j <= 5) {
    const val = stones.get(gomokuKey(r - dr * j, c - dc * j)) || 0;
    if (val === stone) {
      count += 1;
      j += 1;
    } else {
      if (val === 0) openEnds += 1;
      break;
    }
  }

  if (count >= 5) return 1000000;
  if (count === 4) return openEnds === 2 ? 120000 : openEnds === 1 ? 15000 : 0;
  if (count === 3) return openEnds === 2 ? 11000 : openEnds === 1 ? 1200 : 0;
  if (count === 2) return openEnds === 2 ? 750 : openEnds === 1 ? 140 : 0;
  return openEnds === 2 ? 35 : 8;
}

function evaluateGomokuCell(board, r, c, aiStone = 2, playerStone = 1) {
  let atk = 0;
  let def = 0;
  let atkThreats = 0;
  let defThreats = 0;

  for (const [dr, dc] of GOMOKU_DIRS) {
    const a = scoreAxisForStone(board, r, c, dr, dc, aiStone);
    const d = scoreAxisForStone(board, r, c, dr, dc, playerStone);
    atk += a;
    def += d;
    if (a >= 11000) atkThreats += 1;
    if (d >= 11000) defThreats += 1;
  }

  // 双活三 / 冲四活三 额外加权
  if (atkThreats >= 2) atk += 45000;
  if (defThreats >= 2) def += 38000;

  const center = (board.length - 1) / 2;
  const centerBonus = Math.max(0, 12 - (Math.abs(r - center) + Math.abs(c - center)) * 1.5);
  return atk * 1.08 + def * 0.96 + centerBonus;
}

function evaluateInfiniteGomokuCell(stones, r, c, aiStone, playerStone, centroidR, centroidC) {
  let atk = 0;
  let def = 0;
  let atkThreats = 0;
  let defThreats = 0;

  for (const [dr, dc] of GOMOKU_DIRS) {
    const a = scoreInfiniteAxisForStone(stones, r, c, dr, dc, aiStone);
    const d = scoreInfiniteAxisForStone(stones, r, c, dr, dc, playerStone);
    atk += a;
    def += d;
    if (a >= 11000) atkThreats += 1;
    if (d >= 11000) defThreats += 1;
  }

  if (atkThreats >= 2) atk += 45000;
  if (defThreats >= 2) def += 38000;

  const clusterBonus = Math.max(0, 12 - (Math.abs(r - centroidR) + Math.abs(c - centroidC)) * 1.2);
  return atk * 1.08 + def * 0.96 + clusterBonus;
}

function listGomokuCandidates(board) {
  const n = board.length;
  let hasAny = false;
  const cands = [];
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (board[r][c] !== 0) {
        hasAny = true;
        continue;
      }
      let near = false;
      for (let dr = -2; dr <= 2 && !near; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < n && nc >= 0 && nc < n && board[nr][nc] !== 0) {
            near = true;
            break;
          }
        }
      }
      if (near) cands.push([r, c]);
    }
  }
  if (!hasAny) {
    const mid = Math.floor(n / 2);
    return [[mid, mid]];
  }
  return cands;
}

function listInfiniteGomokuCandidates(stones) {
  if (!stones || stones.size === 0) {
    return { cands: [[0, 0]], centroidR: 0, centroidC: 0 };
  }
  const seen = new Set();
  const cands = [];
  let sumR = 0;
  let sumC = 0;
  for (const key of stones.keys()) {
    const [r, c] = parseGomokuKey(key);
    sumR += r;
    sumC += c;
    for (let dr = -2; dr <= 2; dr += 1) {
      for (let dc = -2; dc <= 2; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        const nk = gomokuKey(nr, nc);
        if (stones.has(nk) || seen.has(nk)) continue;
        seen.add(nk);
        cands.push([nr, nc]);
      }
    }
  }
  return {
    cands,
    centroidR: sumR / stones.size,
    centroidC: sumC / stones.size,
  };
}

export function pickInfiniteGomokuAiMove(
  stones,
  aiStone = 2,
  difficulty = 'normal',
  rng = Math.random,
) {
  const playerStone = aiStone === 1 ? 2 : 1;
  const { cands, centroidR, centroidC } = listInfiniteGomokuCandidates(stones);
  if (!cands.length) return [0, 0];
  if (stones.size === 0) return [0, 0];

  // 1. 绝杀优先（己方成五）
  for (const [r, c] of cands) {
    const k = gomokuKey(r, c);
    stones.set(k, aiStone);
    const win = checkInfiniteGomokuWinner(stones, r, c);
    stones.delete(k);
    if (win) return [r, c];
  }

  // 2. 必防对手成五
  for (const [r, c] of cands) {
    const k = gomokuKey(r, c);
    stones.set(k, playerStone);
    const oppWin = checkInfiniteGomokuWinner(stones, r, c);
    stones.delete(k);
    if (oppWin) return [r, c];
  }

  const scored = cands.map(([r, c]) => ({
    r,
    c,
    score: evaluateInfiniteGomokuCell(stones, r, c, aiStone, playerStone, centroidR, centroidC),
  }));
  scored.sort((a, b) => b.score - a.score);

  if (difficulty === 'easy') {
    const pool = scored.slice(0, Math.min(4, scored.length));
    if (pool[0].score >= 80000) return [pool[0].r, pool[0].c];
    const pick = pool[Math.floor(rng() * pool.length)];
    return [pick.r, pick.c];
  }

  // 进阶模式：对前 8 个候选做一步对手反击预判
  const top = scored.slice(0, Math.min(8, scored.length));
  let bestMove = top[0];
  let bestVal = -Infinity;

  for (const cand of top) {
    const ck = gomokuKey(cand.r, cand.c);
    stones.set(ck, aiStone);
    let maxOppReply = 0;
    const { cands: replyCands } = listInfiniteGomokuCandidates(stones);
    for (const [rr, cc] of replyCands) {
      let oppAtk = 0;
      for (const [dr, dc] of GOMOKU_DIRS) {
        oppAtk += scoreInfiniteAxisForStone(stones, rr, cc, dr, dc, playerStone);
      }
      if (oppAtk > maxOppReply) maxOppReply = oppAtk;
    }
    stones.delete(ck);

    const total = cand.score - maxOppReply * 0.42 + (rng() - 0.5) * 6;
    if (total > bestVal) {
      bestVal = total;
      bestMove = cand;
    }
  }

  return [bestMove.r, bestMove.c];
}

export function pickGomokuAiMove(board, difficulty = 'normal', rng = Math.random, aiStone = 2) {
  if (board instanceof Map) {
    return pickInfiniteGomokuAiMove(board, aiStone, difficulty, rng);
  }
  const playerStone = aiStone === 1 ? 2 : 1;
  const cands = listGomokuCandidates(board);
  if (!cands.length) return null;

  // 1. 绝杀优先
  for (const [r, c] of cands) {
    board[r][c] = aiStone;
    const win = checkGomokuWinner(board, r, c);
    board[r][c] = 0;
    if (win) return [r, c];
  }

  // 2. 必防对手成五
  for (const [r, c] of cands) {
    board[r][c] = playerStone;
    const oppWin = checkGomokuWinner(board, r, c);
    board[r][c] = 0;
    if (oppWin) return [r, c];
  }

  const scored = cands.map(([r, c]) => ({
    r,
    c,
    score: evaluateGomokuCell(board, r, c, aiStone, playerStone),
  }));
  scored.sort((a, b) => b.score - a.score);

  if (difficulty === 'easy') {
    const pool = scored.slice(0, Math.min(4, scored.length));
    // 明显活四仍拦，否则柔和随机
    if (pool[0].score >= 80000) return [pool[0].r, pool[0].c];
    const pick = pool[Math.floor(rng() * pool.length)];
    return [pick.r, pick.c];
  }

  // 进阶模式：对前 8 个候选做一步对手反击预判
  const top = scored.slice(0, Math.min(8, scored.length));
  let bestMove = top[0];
  let bestVal = -Infinity;

  for (const cand of top) {
    board[cand.r][cand.c] = aiStone;
    let maxOppReply = 0;
    const replyCands = listGomokuCandidates(board);
    for (const [rr, cc] of replyCands) {
      let oppAtk = 0;
      for (const [dr, dc] of GOMOKU_DIRS) {
        oppAtk += scoreAxisForStone(board, rr, cc, dr, dc, playerStone);
      }
      if (oppAtk > maxOppReply) maxOppReply = oppAtk;
    }
    board[cand.r][cand.c] = 0;

    const total = cand.score - maxOppReply * 0.42 + (rng() - 0.5) * 6;
    if (total > bestVal) {
      bestVal = total;
      bestMove = cand;
    }
  }

  return [bestMove.r, bestMove.c];
}

function hydrateGomokuMoves(saved) {
  if (!saved || typeof saved !== 'object') return [];
  const rawMoves = Array.isArray(saved.moves) ? saved.moves : [];
  if (saved.version === 2) {
    const clean = [];
    const seen = new Set();
    for (const m of rawMoves) {
      if (!Array.isArray(m) || m.length < 3) continue;
      const r = Math.round(Number(m[0]));
      const c = Math.round(Number(m[1]));
      const s = m[2] === 1 || m[2] === 2 ? m[2] : 0;
      if (!Number.isFinite(r) || !Number.isFinite(c) || !s) continue;
      const k = gomokuKey(r, c);
      if (seen.has(k)) continue;
      seen.add(k);
      clean.push([r, c, s]);
    }
    return clean;
  }
  // 兼容旧版 11×11 存档：将旧中心 (5, 5) 平移到新无限棋盘天元 (0, 0)
  const offset = Math.floor(GOMOKU_SIZE / 2);
  const migrated = [];
  const seen = new Set();
  for (const m of rawMoves) {
    if (!Array.isArray(m) || m.length < 3) continue;
    const r = Math.round(Number(m[0])) - offset;
    const c = Math.round(Number(m[1])) - offset;
    const s = m[2] === 1 || m[2] === 2 ? m[2] : 0;
    if (!Number.isFinite(r) || !Number.isFinite(c) || !s) continue;
    const k = gomokuKey(r, c);
    if (seen.has(k)) continue;
    seen.add(k);
    migrated.push([r, c, s]);
  }
  return migrated;
}

function createGomokuGame({ doc, container }) {
  const saved = readStore(STORAGE_GOMOKU, null);
  let wins = Math.max(0, Number(saved?.wins) || 0);
  let losses = Math.max(0, Number(saved?.losses) || 0);
  let difficulty = saved?.difficulty === 'easy' ? 'easy' : 'normal';
  let playerStone = saved?.playerStone === 2 ? 2 : 1; // 1 = 黑棋先手，2 = 白棋后手
  const getAiStone = () => (playerStone === 1 ? 2 : 1);

  let moves = hydrateGomokuMoves(saved);
  const stones = new Map();
  for (const [r, c, s] of moves) {
    stones.set(gomokuKey(r, c), s);
  }
  let winLine =
    saved?.version === 2 && Array.isArray(saved?.winLine)
      ? saved.winLine
      : null;
  let winner = saved?.winner === 1 || saved?.winner === 2 ? saved.winner : 0;
  if (winner && !winLine && moves.length > 0) {
    const last = moves[moves.length - 1];
    const check = checkInfiniteGomokuWinner(stones, last[0], last[1]);
    winLine = check?.line || null;
  }
  // 若玩家上次执白但旧档为空局，自动补上电脑黑棋首手天元 (0, 0)
  if (playerStone === 2 && moves.length === 0 && !winner) {
    stones.set(gomokuKey(0, 0), 1);
    moves.push([0, 0, 1]);
  }

  let viewX = Number.isFinite(Number(saved?.viewX)) ? Number(saved.viewX) : 0;
  let viewY = Number.isFinite(Number(saved?.viewY)) ? Number(saved.viewY) : 0;
  let cellPx = Math.max(18, Math.min(32, Math.round(Number(saved?.cellPx) || 24)));
  let aiThinking = false;
  let aiTimer = 0;
  let panState = null;
  let panRaf = 0;

  function persist() {
    writeStore(STORAGE_GOMOKU, {
      version: 2,
      wins,
      losses,
      difficulty,
      playerStone,
      moves,
      winLine,
      winner,
      viewX: Number(viewX.toFixed(3)),
      viewY: Number(viewY.toFixed(3)),
      cellPx,
    });
  }

  const wrap = doc.createElement('div');
  wrap.className = 'stm-g-pane stm-ggomoku-pane';

  const bar = doc.createElement('div');
  bar.className = 'stm-g-bar stm-gg-bar';
  const stats = doc.createElement('div');
  stats.className = 'stm-g-stats';
  const statusEl = doc.createElement('span');
  statusEl.className = 'stm-g-stat';
  const recordEl = doc.createElement('span');
  recordEl.className = 'stm-g-stat';
  stats.append(statusEl, recordEl);

  const actions = doc.createElement('div');
  actions.className = 'stm-g-actions stm-gg-actions';
  const sideBtn = doc.createElement('button');
  sideBtn.type = 'button';
  sideBtn.className = 'stm-g-btn stm-gg-side-btn';
  const diffBtn = doc.createElement('button');
  diffBtn.type = 'button';
  diffBtn.className = 'stm-g-btn';
  const centerBtn = doc.createElement('button');
  centerBtn.type = 'button';
  centerBtn.className = 'stm-g-btn stm-gg-center-btn';
  centerBtn.textContent = '回中';
  centerBtn.title = '镜头回到最新一子或天元';
  const undoBtn = doc.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'stm-g-btn';
  undoBtn.textContent = '悔棋';
  const resetBtn = doc.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'stm-g-btn';
  resetBtn.textContent = '新局';
  actions.append(sideBtn, diffBtn, centerBtn, undoBtn, resetBtn);
  bar.append(stats, actions);

  const stage = doc.createElement('div');
  stage.className = 'stm-ggomoku-stage';

  const svgNS = 'http://www.w3.org/2000/svg';
  const BOARD_PX = 272;
  const HALF_PX = BOARD_PX / 2;

  const svg = doc.createElementNS
    ? doc.createElementNS(svgNS, 'svg')
    : doc.createElement('svg');
  svg.setAttribute('class', 'stm-ggomoku-svg');
  svg.setAttribute('viewBox', `0 0 ${BOARD_PX} ${BOARD_PX}`);
  svg.setAttribute('width', String(BOARD_PX));
  svg.setAttribute('height', String(BOARD_PX));
  stage.append(svg);

  const hint = doc.createElement('div');
  hint.className = 'stm-g-hint';

  wrap.append(bar, stage, hint);
  container.append(wrap);

  function cancelAiTimer() {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = 0;
    }
    aiThinking = false;
  }

  function gridToPx(col, row) {
    return [HALF_PX + (col - viewX) * cellPx, HALF_PX + (row - viewY) * cellPx];
  }

  function ensureMoveInView(r, c) {
    const safeSpan = (BOARD_PX * 0.4) / cellPx;
    if (Math.abs(c - viewX) > safeSpan || Math.abs(r - viewY) > safeSpan) {
      viewX = c;
      viewY = r;
    }
  }

  function renderBoardSvg() {
    const halfCells = HALF_PX / cellPx + 1.2;
    const minC = Math.floor(viewX - halfCells);
    const maxC = Math.ceil(viewX + halfCells);
    const minR = Math.floor(viewY - halfCells);
    const maxR = Math.ceil(viewY + halfCells);

    const parts = [];
    // Infinite grid lines inside current viewport
    for (let c = minC; c <= maxC; c += 1) {
      const x = (HALF_PX + (c - viewX) * cellPx).toFixed(1);
      parts.push(
        `<line x1="${x}" y1="0" x2="${x}" y2="${BOARD_PX}" class="stm-gg-line${c === 0 ? ' is-axis' : ''}"/>`,
      );
    }
    for (let r = minR; r <= maxR; r += 1) {
      const y = (HALF_PX + (r - viewY) * cellPx).toFixed(1);
      parts.push(
        `<line x1="0" y1="${y}" x2="${BOARD_PX}" y2="${y}" class="stm-gg-line${r === 0 ? ' is-axis' : ''}"/>`,
      );
    }

    // Periodic reference stars every 4 intersections + TianYuan (0, 0) double ring
    const startStarR = Math.floor(minR / 4) * 4;
    const startStarC = Math.floor(minC / 4) * 4;
    for (let sr = startStarR; sr <= maxR; sr += 4) {
      for (let sc = startStarC; sc <= maxC; sc += 4) {
        const [sx, sy] = gridToPx(sc, sr);
        if (sx < -6 || sx > BOARD_PX + 6 || sy < -6 || sy > BOARD_PX + 6) continue;
        if (sr === 0 && sc === 0) {
          parts.push(
            `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="4.6" class="stm-gg-origin-ring"/>`,
            `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="2.2" class="stm-gg-star"/>`,
          );
        } else {
          parts.push(
            `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="2" class="stm-gg-star"/>`,
          );
        }
      }
    }

    // Winning highlight line
    if (Array.isArray(winLine) && winLine.length >= 2) {
      const first = winLine[0];
      const last = winLine[winLine.length - 1];
      const [x1, y1] = gridToPx(first[1], first[0]);
      const [x2, y2] = gridToPx(last[1], last[0]);
      parts.push(
        `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="stm-gg-winline"/>`,
      );
    }

    // Visible stones
    const stoneR = Math.max(6.5, cellPx * 0.43);
    const lastMove = moves.length > 0 ? moves[moves.length - 1] : null;
    for (const [key, stone] of stones.entries()) {
      const [r, c] = parseGomokuKey(key);
      if (r < minR - 1 || r > maxR + 1 || c < minC - 1 || c > maxC + 1) continue;
      const [cx, cy] = gridToPx(c, r);
      parts.push(
        `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${stoneR.toFixed(1)}" class="stm-gg-stone is-${stone === 1 ? 'black' : 'white'}"/>`,
      );
      if (lastMove && lastMove[0] === r && lastMove[1] === c) {
        parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="2.8" class="stm-gg-last"/>`);
      }
    }

    svg.innerHTML = parts.join('');
  }

  function render() {
    const aiStone = getAiStone();
    const colorText = s => (s === 1 ? '黑棋' : '白棋');
    if (winner === playerStone) statusEl.textContent = `你赢了(${colorText(winner)})`;
    else if (winner === aiStone) statusEl.textContent = `电脑胜(${colorText(winner)})`;
    else if (aiThinking) statusEl.textContent = '电脑落子中…';
    else statusEl.textContent = playerStone === 1 ? '轮到你落黑子' : '轮到你落白子';

    recordEl.textContent = `${wins}胜 ${losses}负`;
    sideBtn.innerHTML = `<span class="stm-gg-side-dot is-${playerStone === 1 ? 'black' : 'white'}" aria-hidden="true"></span><span>${playerStone === 1 ? '执黑' : '执白'}</span>`;
    sideBtn.title = playerStone === 1 ? '当前执黑先手，点击切换为执白后手并开新局' : '当前执白后手，点击切换为执黑先手并开新局';
    diffBtn.textContent = difficulty === 'easy' ? '轻松' : '进阶';
    diffBtn.title = '切换电脑棋力（轻松 / 进阶）';
    const minKeepMoves = playerStone === 2 ? 1 : 0;
    undoBtn.disabled = aiThinking || moves.length <= minKeepMoves;
    hint.textContent =
      playerStone === 1
        ? '无限棋盘 · 轻点落子、按住拖拽平移，滚轮可缩放'
        : '你执白后手（电脑先落天元）· 轻点落子、拖拽平移';

    renderBoardSvg();
  }

  function startNewMatch({ nextPlayerStone = playerStone } = {}) {
    cancelAiTimer();
    playerStone = nextPlayerStone === 2 ? 2 : 1;
    stones.clear();
    moves = [];
    winLine = null;
    winner = 0;
    viewX = 0;
    viewY = 0;
    if (playerStone === 2) {
      // 玩家选白棋后手时，电脑自动执黑先落天元 (0, 0)
      stones.set(gomokuKey(0, 0), 1);
      moves.push([0, 0, 1]);
    }
    persist();
    render();
  }

  function playAt(r, c) {
    if (winner || aiThinking) return;
    const key = gomokuKey(r, c);
    if (stones.has(key)) return;

    stones.set(key, playerStone);
    moves.push([r, c, playerStone]);
    const res = checkInfiniteGomokuWinner(stones, r, c);
    if (res) {
      winner = playerStone;
      winLine = res.line;
      wins += 1;
      persist();
      render();
      return;
    }

    aiThinking = true;
    persist();
    render();

    aiTimer = setTimeout(() => {
      aiTimer = 0;
      aiThinking = false;
      const aiStone = getAiStone();
      const move = pickInfiniteGomokuAiMove(stones, aiStone, difficulty);
      if (move) {
        const [ar, ac] = move;
        stones.set(gomokuKey(ar, ac), aiStone);
        moves.push([ar, ac, aiStone]);
        ensureMoveInView(ar, ac);
        const aiRes = checkInfiniteGomokuWinner(stones, ar, ac);
        if (aiRes) {
          winner = aiStone;
          winLine = aiRes.line;
          losses += 1;
        }
      }
      persist();
      render();
    }, 180);
  }

  function schedulePanRender() {
    if (panRaf) return;
    const req = globalThis.requestAnimationFrame || (fn => setTimeout(fn, 16));
    panRaf = req(() => {
      panRaf = 0;
      renderBoardSvg();
    });
  }

  svg.addEventListener('pointerdown', evt => {
    if (evt.button !== undefined && evt.button !== 0) return;
    if (typeof svg.getBoundingClientRect !== 'function') return;
    const rect = svg.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    evt.preventDefault?.();
    panState = {
      pointerId: evt.pointerId,
      startX: evt.clientX,
      startY: evt.clientY,
      originViewX: viewX,
      originViewY: viewY,
      rectW: rect.width,
      rectH: rect.height,
      moved: false,
    };
    svg.setPointerCapture?.(evt.pointerId);
  });

  svg.addEventListener('pointermove', evt => {
    if (!panState) return;
    if (evt.pointerId !== undefined && panState.pointerId !== undefined && evt.pointerId !== panState.pointerId) {
      return;
    }
    const dx = evt.clientX - panState.startX;
    const dy = evt.clientY - panState.startY;
    if (!panState.moved && Math.hypot(dx, dy) < 6) return;
    if (!panState.moved) {
      panState.moved = true;
      svg.classList.add('is-panning');
    }
    const scaleX = BOARD_PX / Math.max(1, panState.rectW);
    const scaleY = BOARD_PX / Math.max(1, panState.rectH);
    viewX = panState.originViewX - (dx * scaleX) / cellPx;
    viewY = panState.originViewY - (dy * scaleY) / cellPx;
    schedulePanRender();
  });

  const finishPointer = (evt, cancelled = false) => {
    if (!panState) return;
    const state = panState;
    panState = null;
    svg.classList.remove('is-panning');
    if (state.pointerId !== undefined) {
      try {
        svg.releasePointerCapture?.(state.pointerId);
      } catch {}
    }
    if (cancelled) return;
    if (state.moved) {
      persist();
      renderBoardSvg();
      return;
    }
    if (typeof svg.getBoundingClientRect !== 'function') return;
    const rect = svg.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const px = ((evt.clientX - rect.left) / rect.width) * BOARD_PX;
    const py = ((evt.clientY - rect.top) / rect.height) * BOARD_PX;
    const exactC = viewX + (px - HALF_PX) / cellPx;
    const exactR = viewY + (py - HALF_PX) / cellPx;
    const c = Math.round(exactC);
    const r = Math.round(exactR);
    if (Math.hypot(exactC - c, exactR - r) <= 0.48) {
      playAt(r, c);
    }
  };

  svg.addEventListener('pointerup', evt => finishPointer(evt, false));
  svg.addEventListener('pointercancel', evt => finishPointer(evt, true));

  svg.addEventListener(
    'wheel',
    evt => {
      evt.preventDefault?.();
      const delta = evt.deltaY > 0 ? -2 : 2;
      const nextPx = Math.max(18, Math.min(32, cellPx + delta));
      if (nextPx !== cellPx) {
        cellPx = nextPx;
        persist();
        renderBoardSvg();
      }
    },
    { passive: false },
  );

  sideBtn.addEventListener('click', () => {
    startNewMatch({ nextPlayerStone: playerStone === 1 ? 2 : 1 });
  });

  diffBtn.addEventListener('click', () => {
    difficulty = difficulty === 'easy' ? 'normal' : 'easy';
    persist();
    render();
  });

  centerBtn.addEventListener('click', () => {
    const last = moves.length > 0 ? moves[moves.length - 1] : null;
    viewX = last ? last[1] : 0;
    viewY = last ? last[0] : 0;
    persist();
    renderBoardSvg();
  });

  undoBtn.addEventListener('click', () => {
    const minKeepMoves = playerStone === 2 ? 1 : 0;
    if (aiThinking || moves.length <= minKeepMoves) return;
    const aiStone = getAiStone();
    const lastStone = moves[moves.length - 1][2];
    const desiredSteps = lastStone === aiStone ? 2 : 1;
    const steps = Math.min(desiredSteps, moves.length - minKeepMoves);
    for (let i = 0; i < steps; i += 1) {
      const m = moves.pop();
      if (m) stones.delete(gomokuKey(m[0], m[1]));
    }
    winner = 0;
    winLine = null;
    const prevLast = moves.length > 0 ? moves[moves.length - 1] : null;
    if (prevLast) ensureMoveInView(prevLast[0], prevLast[1]);
    persist();
    render();
  });

  resetBtn.addEventListener('click', () => {
    startNewMatch({ nextPlayerStone: playerStone });
  });

  render();

  return {
    el: wrap,
    onActivate: () => render(),
    onDeactivate: () => {},
    destroy: () => {
      cancelAiTimer();
      if (panRaf) {
        if (typeof globalThis.cancelAnimationFrame === 'function') {
          globalThis.cancelAnimationFrame(panRaf);
        } else {
          clearTimeout(panRaf);
        }
        panRaf = 0;
      }
      wrap.remove();
    },
  };
}

export function createMiniGameInstance(gameId, opts) {
  if (gameId === 'flappy') return createFlappyGame(opts);
  if (gameId === 'sheep') return createSheepGame(opts);
  if (gameId === 'gomoku') return createGomokuGame(opts);
  return create2048Game(opts);
}
