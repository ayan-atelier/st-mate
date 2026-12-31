/**
 * SillyTavern 伴侣 (st-mate) · 候场小游戏自定义 HTML 沙箱存储与 AI 规范提示词
 *
 * 设计准则：
 * 1. 所有玩家自定义单文件 HTML 小游戏正文同时缓存于本机浏览器 IndexedDB 并自动同步至
 *    酒馆原生用户文件目录（`/api/files/upload` → `/user/files/stm_game_<id>.txt`），
 *    零占用酒馆 settings.json，且同一酒馆后端下电脑导入后手机端也能直接同步游玩；
 * 2. 仅将轻量元数据（id / name / createdAt / serverPath）记入 st_mate.gamesConfig.customGames；
 * 3. 运行时通过 `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="...">` 严格隔离，
 *    绝不污染酒馆页面 DOM/CSS，并自动注入伴侣当前深浅配色 CSS 变量以融入当前主题。
 */

const DB_NAME = 'stm_custom_games_v1';
const DB_VERSION = 1;
const STORE_NAME = 'games';
const MAX_HTML_BYTES = 512 * 1024; // 单款自定义小游戏上限 512KB
const SERVER_FILE_PREFIX = 'stm_game_';
const SERVER_FILE_EXT = '.txt';

export const BUILTIN_MINI_GAMES = Object.freeze([
  { id: '2048', label: '2048', desc: '经典数字合成，随手划几步就能停下' },
  { id: 'flappy', label: '飞鸟', desc: '单指轻点穿柱子，节奏轻快' },
  { id: 'sheep', label: '羊了个羊', desc: '三消叠牌，候场杀时间利器' },
  { id: 'gomoku', label: '五子棋', desc: '可拖拽无限棋盘，支持选黑/白棋先手' },
]);

export const CUSTOM_GAME_AI_PROMPT = [
  '请帮我写一个可以直接放进「SillyTavern 伴侣 · 候场小游戏」浮窗里玩的【单文件 HTML 小游戏】。',
  '游戏主题/玩法：（在这里写你想玩的游戏，例如：极简扫雷 / 俄罗斯方块 / 贪吃蛇 / 电子木鱼 / 合成小水果 / 数独）',
  '',
  '请严格遵循以下技术规范，确保导入即用：',
  '1. 单文件零依赖：所有 HTML、CSS、JavaScript 全部写在一个完整的 <!DOCTYPE html> 文件里，禁止引入任何外部 CDN、网络字体或在线图片（图形用 CSS / SVG / Canvas 绘制，离线秒开）。',
  '2. 紧凑浮窗自适应：运行在约 280x350px 的小浮窗内，html/body 设为 width:100%; height:100%; margin:0; overflow:hidden; box-sizing:border-box;，顶部留一行紧凑分数与重开按钮，主体铺满剩余区域不溢出不出现双重滚动条。',
  '3. 双端顺手操作：同时支持桌面鼠标/键盘与手机单指触控（使用 pointer 事件或同时绑定 click/touch，核心区域设 touch-action:none 防误滑页面，按钮最小热区 >= 32px）。',
  '4. 自动跟随酒馆主题色：宿主会自动向 :root 注入以下 CSS 变量，请优先使用（带默认兜底色）：',
  '   - var(--stm-surface, #1d1f24) 窗口底色',
  '   - var(--stm-card-bg, #262932) 卡片/棋盘底色',
  '   - var(--stm-ink, #eceef2) 主文字色',
  '   - var(--stm-muted, #9aa2b1) 次要文字色',
  '   - var(--stm-accent, #7aa2d8) 强调色',
  '   - var(--stm-border, rgba(255,255,255,0.14)) 边框线色',
  '5. 沙箱安全兼容：运行在 sandbox="allow-scripts" 沙箱内，禁止强依赖 localStorage/cookie（如需读取本地记录请用 try/catch 包裹，失败时静默降级为内存状态），并在页面隐藏 (visibilitychange) 时自动暂停计时/动画。',
  '6. 输出要求：直接输出完整的单个 ```html 代码块，不要拆分文件。',
].join('\n');

const memoryCache = new Map();
const serverSyncedIds = new Set();

export const CUSTOM_GAME_URL_LIMIT_NOTICE =
  '仅支持允许网页内嵌（iframe）的站点（如自建页或开放小游戏站）；B 站、小红书、抖音、微博等大站因浏览器安全限制会拒接内嵌，遇白屏可点浮窗右上角「新窗口打开」。';

export function sanitizeCustomGameUrl(rawUrl) {
  let clean = String(rawUrl || '').trim();
  if (!clean || clean.length > 600) return '';
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(clean) && /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:[/:?#]|$)/.test(clean)) {
    clean = `https://${clean}`;
  }
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.href.slice(0, 600);
  } catch {
    return '';
  }
}

export function createCustomGameId() {
  const rand = Math.random().toString(36).slice(2, 7);
  return `cg_${Date.now().toString(36)}_${rand}`;
}

export function buildCustomGameServerFileName(id) {
  const safeId = String(id || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
  return safeId ? `${SERVER_FILE_PREFIX}${safeId}${SERVER_FILE_EXT}` : '';
}

export function normalizeCustomGameServerPath(rawPath, id = '') {
  const clean = String(rawPath || '').trim();
  if (/^\/?user\/files\/[a-zA-Z0-9_\-.]+$/.test(clean)) {
    return clean.startsWith('/') ? clean : `/${clean}`;
  }
  const fname = buildCustomGameServerFileName(id);
  return fname ? `/user/files/${fname}` : '';
}

function encodeUtf8Base64(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function resolveHostContext(options = {}) {
  if (typeof options?.getContext === 'function') {
    try {
      return options.getContext();
    } catch {
      return null;
    }
  }
  try {
    return globalThis.SillyTavern?.getContext?.() || null;
  } catch {
    return null;
  }
}

async function uploadCustomGameToServer(id, html, options = {}) {
  const fileName = buildCustomGameServerFileName(id);
  if (!fileName || !html) return '';
  const fetchFn = typeof options?.fetcher === 'function' ? options.fetcher : globalThis.fetch;
  if (typeof fetchFn !== 'function') return '';
  const ctx = resolveHostContext(options);
  if (!options?.fetcher && typeof ctx?.getRequestHeaders !== 'function') {
    return '';
  }
  try {
    const baseHeaders = typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders() || {} : {};
    const res = await fetchFn('/api/files/upload', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        ...baseHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: fileName,
        data: encodeUtf8Base64(html),
      }),
    });
    if (!res?.ok) return '';
    let remotePath = '';
    try {
      const json = await res.json();
      remotePath = normalizeCustomGameServerPath(json?.path || '', id);
    } catch {
      remotePath = normalizeCustomGameServerPath('', id);
    }
    if (remotePath) {
      serverSyncedIds.add(id);
    }
    return remotePath;
  } catch {
    return '';
  }
}

async function fetchCustomGameFromServer(id, options = {}) {
  const url = normalizeCustomGameServerPath(options?.serverPath || '', id);
  if (!url) return '';
  const fetchFn = typeof options?.fetcher === 'function' ? options.fetcher : globalThis.fetch;
  if (typeof fetchFn !== 'function') return '';
  const ctx = resolveHostContext(options);
  if (!options?.fetcher && !ctx) return '';
  try {
    const res = await fetchFn(url, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-cache',
    });
    if (!res?.ok) return '';
    const html = String((await res.text()) || '').trim();
    if (!html || html.length > MAX_HTML_BYTES) return '';
    serverSyncedIds.add(id);
    return html;
  } catch {
    return '';
  }
}

async function deleteCustomGameFromServer(id, options = {}) {
  const serverPath = normalizeCustomGameServerPath(options?.serverPath || '', id);
  if (!serverPath) return false;
  const fetchFn = typeof options?.fetcher === 'function' ? options.fetcher : globalThis.fetch;
  if (typeof fetchFn !== 'function') return false;
  const ctx = resolveHostContext(options);
  if (!options?.fetcher && typeof ctx?.getRequestHeaders !== 'function') {
    return false;
  }
  try {
    const baseHeaders = typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders() || {} : {};
    const res = await fetchFn('/api/files/delete', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        ...baseHeaders,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        path: serverPath.replace(/^\/+/, ''),
      }),
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

function openDb() {
  const idb = globalThis.indexedDB;
  if (!idb || typeof idb.open !== 'function') {
    return Promise.resolve(null);
  }
  return new Promise(resolve => {
    try {
      const req = idb.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeLocalIdb(cleanId, html) {
  const db = await openDb();
  if (!db) return 'memory';
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ id: cleanId, html, updatedAt: Date.now() });
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve('idb');
      };
      tx.onerror = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve('memory');
      };
    } catch {
      resolve('memory');
    }
  });
}

async function readLocalIdb(cleanId) {
  const db = await openDb();
  if (!db) return '';
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(cleanId);
      req.onsuccess = () => {
        const html = typeof req.result?.html === 'string' ? req.result.html : '';
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve(html);
      };
      req.onerror = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve('');
      };
    } catch {
      resolve('');
    }
  });
}

export async function saveCustomGameHtml(id, rawHtml, options = {}) {
  const cleanId = String(id || '').trim();
  const html = String(rawHtml || '').trim();
  if (!cleanId || !html) {
    return { ok: false, reason: 'empty' };
  }
  if (html.length > MAX_HTML_BYTES) {
    return { ok: false, reason: 'too_large', maxBytes: MAX_HTML_BYTES };
  }
  memoryCache.set(cleanId, html);
  const [storage, serverPath] = await Promise.all([
    writeLocalIdb(cleanId, html),
    uploadCustomGameToServer(cleanId, html, options),
  ]);
  return {
    ok: true,
    id: cleanId,
    storage,
    serverPath,
  };
}

export async function loadCustomGameHtml(id, options = {}) {
  const cleanId = String(id || '').trim();
  if (!cleanId) return '';

  let html = '';
  if (memoryCache.has(cleanId)) {
    html = memoryCache.get(cleanId) || '';
  } else {
    html = await readLocalIdb(cleanId);
    if (html) {
      memoryCache.set(cleanId, html);
    }
  }

  if (html) {
    // 兼容老版本仅存于本机 IndexedDB 的游戏：在原设备首次读取时静默补传一份到酒馆用户文件目录，供手机/电脑跨端游玩
    if (!serverSyncedIds.has(cleanId) && !options?.localOnly) {
      void uploadCustomGameToServer(cleanId, html, options);
    }
    return html;
  }

  if (options?.localOnly) return '';

  const remoteHtml = await fetchCustomGameFromServer(cleanId, options);
  if (remoteHtml) {
    memoryCache.set(cleanId, remoteHtml);
    void writeLocalIdb(cleanId, remoteHtml);
    return remoteHtml;
  }
  return '';
}

/**
 * 静默将本机 IndexedDB 中尚未上传的旧版自定义小游戏镜像至酒馆用户文件目录，
 * 令同一酒馆后端下另一台设备（如电脑导入 → 手机游玩）无需重新导入即可直接打开。
 */
export async function syncLocalCustomGamesToServer(customGames = [], options = {}) {
  if (!Array.isArray(customGames) || customGames.length === 0) return 0;
  let uploaded = 0;
  for (const cg of customGames) {
    const cleanId = String(cg?.id || '').trim();
    if (!cleanId || serverSyncedIds.has(cleanId)) continue;
    const localHtml = memoryCache.get(cleanId) || (await readLocalIdb(cleanId));
    if (!localHtml) continue;
    const path = await uploadCustomGameToServer(cleanId, localHtml, options);
    if (path) uploaded++;
  }
  return uploaded;
}

export async function deleteCustomGameHtml(id, options = {}) {
  const cleanId = String(id || '').trim();
  if (!cleanId) return;
  memoryCache.delete(cleanId);
  serverSyncedIds.delete(cleanId);
  const db = await openDb();
  const idbTask = db
    ? new Promise(resolve => {
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).delete(cleanId);
          tx.oncomplete = () => {
            try {
              db.close();
            } catch {
              // ignore
            }
            resolve();
          };
          tx.onerror = () => {
            try {
              db.close();
            } catch {
              // ignore
            }
            resolve();
          };
        } catch {
          resolve();
        }
      })
    : Promise.resolve();
  await Promise.all([idbTask, deleteCustomGameFromServer(cleanId, options)]);
}

/**
 * 读取当前伴侣/酒馆配色令牌，供自定义 HTML 小游戏沙箱自动继承当前主题外观。
 */
export function readCompanionThemeVars(doc = globalThis.document, win = globalThis.window) {
  const fallback = {
    surface: '#1d1f24',
    cardBg: '#262932',
    ink: '#eceef2',
    muted: '#9aa2b1',
    accent: '#7aa2d8',
    border: 'rgba(255,255,255,0.14)',
  };
  if (!doc?.documentElement || typeof win?.getComputedStyle !== 'function') {
    return fallback;
  }
  try {
    const cs = win.getComputedStyle(doc.documentElement);
    const pick = (name, def) => {
      const v = String(cs.getPropertyValue(name) || '').trim();
      return v || def;
    };
    return {
      surface: pick('--stm-surface', fallback.surface),
      cardBg: pick('--stm-card-bg', fallback.cardBg),
      ink: pick('--stm-ink', fallback.ink),
      muted: pick('--stm-muted', fallback.muted),
      accent: pick('--stm-accent', fallback.accent),
      border: pick('--stm-border', fallback.border),
    };
  } catch {
    return fallback;
  }
}

/**
 * 将用户导入的单文件 HTML 包装注入宿主主题变量，生成可直接赋值给 iframe.srcdoc 的纯净文档。
 */
export function buildCustomGameSrcdoc(rawHtml, themeVars = {}) {
  const safeVal = (v, def) => String(v || def).replace(/[<>;"']/g, '').trim() || def;
  const surface = safeVal(themeVars.surface, '#1d1f24');
  const cardBg = safeVal(themeVars.cardBg, '#262932');
  const ink = safeVal(themeVars.ink, '#eceef2');
  const muted = safeVal(themeVars.muted, '#9aa2b1');
  const accent = safeVal(themeVars.accent, '#7aa2d8');
  const border = String(themeVars.border || 'rgba(255,255,255,0.14)')
    .replace(/[<>;]/g, '')
    .trim();

  const themeStyle =
    `<style id="stm-custom-game-theme">` +
    `:root{--stm-surface:${surface};--stm-card-bg:${cardBg};--stm-ink:${ink};--stm-muted:${muted};--stm-accent:${accent};--stm-border:${border};}` +
    `html,body{margin:0;padding:0;width:100%;height:100%;box-sizing:border-box;background:var(--stm-surface);color:var(--stm-ink);}` +
    `</style>`;

  const src = String(rawHtml || '')
    .trim()
    .replace(/<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '');

  if (!src) {
    return `<!DOCTYPE html><html><head><meta charset="utf-8">${themeStyle}</head><body></body></html>`;
  }
  if (/<head[^>]*>/i.test(src)) {
    return src.replace(/<head[^>]*>/i, match => `${match}\n${themeStyle}`);
  }
  if (/<html[^>]*>/i.test(src)) {
    return src.replace(/<html[^>]*>/i, match => `${match}\n<head><meta charset="utf-8">${themeStyle}</head>`);
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${themeStyle}</head><body>${src}</body></html>`;
}
