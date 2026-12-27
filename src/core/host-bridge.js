/**
 * SillyTavern 伴侣 (st-mate) · 超轻量宿主启动桥接器 (host-bridge.js)
 * 职责边界：
 * - 集中承载启动期与常驻壳层所需的极简只读工具，彻底切断 `topbar.js` / `floor-actions.js` / `index.js`
 *   对数百 KB 重型工作台后端（`api-backend.js` / `char-world-backend.js` / `assistant-core.js` /
 *   `desktop-dock-layout.js` / `file-saver.js` / `companion-kit.js`）的静态导入耦合；
 * - 所有重型模块统一按需动态 `import()`，显著降低首屏冷启动 JS 解析与移动端内存峰值。
 */

import { normalizeApiStation } from './schema.js?v=1.1.25';

const FALLBACK_EXPORT_DIALOG_ID = 'stm-export-fallback-dialog';
const DESKTOP_DUAL_SIDE_MIN_VIEWPORT = 1200;

const COMPANION_BUILTIN_THEME_NAMES = new Set([
  '伴侣主题 · 静夜',
  '伴侣主题 · 浅昼',
  '观月札记 · 跟随系统 (WWW)',
  '观月札记 · 浅昼 (WWW)',
  '观月札记 · 静夜 (WWW)',
]);

const SOURCE_BRIEF_MAP = Object.freeze({
  custom: Object.freeze({ modelField: 'custom_model', shortLabel: '通用接口' }),
  vertexai: Object.freeze({ modelField: 'vertexai_model', shortLabel: 'Vertex AI' }),
  makersuite: Object.freeze({ modelField: 'google_model', shortLabel: 'AI Studio' }),
  claude: Object.freeze({ modelField: 'claude_model', shortLabel: 'Claude' }),
  openrouter: Object.freeze({ modelField: 'openrouter_model', shortLabel: 'OpenRouter' }),
  openai: Object.freeze({ modelField: 'openai_model', shortLabel: 'OpenAI' }),
  deepseek: Object.freeze({ modelField: 'deepseek_model', shortLabel: 'DeepSeek' }),
  xai: Object.freeze({ modelField: 'xai_model', shortLabel: 'xAI' }),
  mistralai: Object.freeze({ modelField: 'mistralai_model', shortLabel: 'Mistral' }),
  groq: Object.freeze({ modelField: 'groq_model', shortLabel: 'Groq' }),
  cohere: Object.freeze({ modelField: 'cohere_model', shortLabel: 'Cohere' }),
  perplexity: Object.freeze({ modelField: 'perplexity_model', shortLabel: 'Perplexity' }),
  ai21: Object.freeze({ modelField: 'ai21_model', shortLabel: 'AI21' }),
  aimlapi: Object.freeze({ modelField: 'aimlapi_model', shortLabel: 'AI/ML API' }),
  nanogpt: Object.freeze({ modelField: 'nanogpt_model', shortLabel: 'NanoGPT' }),
  fireworks: Object.freeze({ modelField: 'fireworks_model', shortLabel: 'Fireworks' }),
  moonshot: Object.freeze({ modelField: 'moonshot_model', shortLabel: 'Moonshot' }),
  zai: Object.freeze({ modelField: 'zai_model', shortLabel: '智谱 Z.AI' }),
  siliconflow: Object.freeze({ modelField: 'siliconflow_model', shortLabel: '硅基流动' }),
  chutes: Object.freeze({ modelField: 'chutes_model', shortLabel: 'Chutes' }),
  electronhub: Object.freeze({ modelField: 'electronhub_model', shortLabel: 'ElectronHub' }),
  cometapi: Object.freeze({ modelField: 'cometapi_model', shortLabel: 'CometAPI' }),
  azure_openai: Object.freeze({ modelField: 'azure_openai_model', shortLabel: 'Azure' }),
  pollinations: Object.freeze({ modelField: 'pollinations_model', shortLabel: 'Pollinations' }),
  volcengine: Object.freeze({ modelField: 'volcengine_model', shortLabel: '火山引擎' }),
  dashscope: Object.freeze({ modelField: 'dashscope_model', shortLabel: '通义千问' }),
});

let hostScriptModPromise = null;
let cachedHostScriptMod = null;
let hostCoreModPromise = null;
let cachedHostCoreMod = null;

export function resolveHostBaseHref(doc = globalThis.document) {
  const candidates = [doc?.baseURI, globalThis.location?.href];
  for (const raw of candidates) {
    if (typeof raw === 'string' && /^(?:https?|tauri|capacitor|app):\/\//i.test(raw)) {
      return raw;
    }
  }
  return '';
}

/**
 * 惰性加载酒馆核心 `script.js`（用于读取/同步原生 `online_status`、`setOnlineStatus` 与 `resultCheckStatus`）。
 */
export async function primeHostScriptModule({ doc = globalThis.document } = {}) {
  if (cachedHostScriptMod) return cachedHostScriptMod;
  const base = resolveHostBaseHref(doc);
  if (!base) return null;
  hostScriptModPromise ||= import(new URL('script.js', base).href)
    .catch(() => import(new URL('scripts/script.js', base).href))
    .then(mod => {
      cachedHostScriptMod = mod || null;
      return cachedHostScriptMod;
    })
    .catch(() => {
      hostScriptModPromise = null;
      return null;
    });
  return hostScriptModPromise;
}

export function getCachedHostScriptModule() {
  return cachedHostScriptMod;
}

/**
 * 只读检测酒馆底层真实 API 在线状态（严格对照 `ctx.onlineStatus` / `script.online_status` / 原生状态灯）。
 */
export function readHostOnlineStatus({
  getContext = null,
  doc = globalThis.document,
  scriptModule = null,
} = {}) {
  const ctx = getContext?.();
  if (typeof ctx?.onlineStatus === 'string' && ctx.onlineStatus.trim()) {
    const raw = ctx.onlineStatus.trim();
    return {
      known: true,
      connected: raw !== 'no_connection',
      rawStatus: raw,
    };
  }

  const mod = scriptModule || cachedHostScriptMod;
  if (typeof mod?.online_status === 'string' && mod.online_status.trim()) {
    const raw = mod.online_status.trim();
    return {
      known: true,
      connected: raw !== 'no_connection',
      rawStatus: raw,
    };
  }

  const indicator = doc?.querySelector?.('.online_status_indicator');
  if (indicator && indicator.classList) {
    const isOnline = Boolean(indicator.classList.contains('success'));
    return {
      known: true,
      connected: isOnline,
      rawStatus: isOnline ? 'Valid' : 'no_connection',
    };
  }

  return { known: false, connected: true, rawStatus: '' };
}

/**
 * 按需动态加载酒馆核心 `script.js`（供楼层操作/角色卡热更新原位调用 `updateMessageBlock` / `deleteMessage`）。
 */
export async function primeHostCoreModule({
  coreModule = null,
  doc = globalThis.document,
} = {}) {
  if (coreModule !== undefined && coreModule !== null) {
    cachedHostCoreMod = coreModule;
    return cachedHostCoreMod;
  }
  if (cachedHostCoreMod) return cachedHostCoreMod;
  const base = resolveHostBaseHref(doc);
  if (!base) return null;
  hostCoreModPromise ||= import(new URL('script.js', base).href)
    .then(mod => {
      cachedHostCoreMod = mod || null;
      return cachedHostCoreMod;
    })
    .catch(() => {
      hostCoreModPromise = null;
      return null;
    });
  return hostCoreModPromise;
}

export function getCachedHostCoreModule() {
  return cachedHostCoreMod;
}

export function resetCachedHostCoreModule() {
  cachedHostCoreMod = null;
  hostCoreModPromise = null;
}

function notifyExportOverlayChange(root = globalThis) {
  try {
    if (typeof root?.CustomEvent === 'function') {
      root.dispatchEvent?.(new root.CustomEvent('stm:overlay-change'));
    }
  } catch {
    // ignore in minimal test runtimes
  }
}

export function isExportFallbackDialogOpen(doc = globalThis.document) {
  const dlg = doc?.getElementById?.(FALLBACK_EXPORT_DIALOG_ID);
  if (!dlg) return false;
  return Boolean(dlg.open || dlg.hasAttribute?.('open') || dlg.isConnected);
}

export function closeExportFallbackDialog(doc = globalThis.document, root = globalThis) {
  const dlg = doc?.getElementById?.(FALLBACK_EXPORT_DIALOG_ID);
  if (!dlg) return false;
  try {
    if (dlg.open && typeof dlg.close === 'function') {
      dlg.close();
    }
  } catch {
    // ignore
  }
  dlg.remove?.();
  notifyExportOverlayChange(root);
  return true;
}

/**
 * 桌面宽屏多面板共存判定（与 desktop-dock-layout.js 共享同一纯逻辑，避免 index.js 静态加载整个布局引擎）。
 */
export function shouldKeepOtherDockOpen({
  openingDockId,
  openingMode,
  otherDockId,
  otherMode,
  otherPinned = false,
  viewportWidth = 0,
} = {}) {
  if (!openingDockId || !otherDockId || openingDockId === otherDockId) return false;
  if (Number(viewportWidth) < DESKTOP_DUAL_SIDE_MIN_VIEWPORT) return false;
  if (!otherMode || otherMode === 'center') return false;
  if (otherPinned) {
    const sameAnchoredWall =
      (openingMode === 'left' && otherMode === 'left') ||
      (openingMode === 'right' && otherMode === 'right');
    return !sameAnchoredWall;
  }
  if (!openingMode || openingMode === 'center') return false;
  if (openingMode === 'left' && otherMode === 'right') return true;
  if (openingMode === 'right' && otherMode === 'left') return true;
  if (openingMode === 'float' || otherMode === 'float') return true;
  return false;
}

/**
 * 快速判断某主题名是否属于伴侣内置主题（含《观月札记》），用于启动期零成本跳过 68KB `companion-kit.js` 解析。
 */
export function isCompanionBuiltInThemeName(name = '') {
  return COMPANION_BUILTIN_THEME_NAMES.has(String(name || '').trim());
}

/**
 * 超轻量同步副通道状态摘要（供 `controlHandle.inspectAuxChannel()` 在 `assistant-core.js` 尚未加载时零成本返回精确状态）。
 */
export function inspectAuxChannelSummary({
  store = null,
  settings = null,
  getContext = null,
} = {}) {
  const effectiveSettings = settings || store?.get?.() || {};
  const ctx = getContext?.();
  const oai = ctx?.chatCompletionSettings || {};
  const stations = Array.isArray(effectiveSettings?.apiStudio?.stations)
    ? effectiveSettings.apiStudio.stations
    : [];
  const aux = effectiveSettings?.auxApi && typeof effectiveSettings.auxApi === 'object'
    ? effectiveSettings.auxApi
    : {};

  if (aux.mode === 'station' && aux.stationId) {
    const rawStation = stations.find(item => item && item.id === aux.stationId) || null;
    if (rawStation) {
      const station = normalizeApiStation(rawStation);
      const spec = SOURCE_BRIEF_MAP[station.source] || SOURCE_BRIEF_MAP.custom;
      const model = String(aux.model || station.model || '').trim();
      return {
        available: true,
        channelType: 'aux',
        mode: 'station',
        model,
        badgeLabel: `副通道 · ${model || station.name || spec.shortLabel}`,
        detailLabel: `副通道（${station.name} · ${model || '未选模型'}）`,
      };
    }
  }

  const activeStationId = String(effectiveSettings?.apiStudio?.activeStationId || '').trim();
  const matchedActive = activeStationId
    ? stations.find(item => item && item.id === activeStationId) || null
    : null;
  const hostLiveSource =
    typeof oai.chat_completion_source === 'string' && oai.chat_completion_source.trim()
      ? oai.chat_completion_source.trim()
      : '';
  const sourceId = matchedActive && (!hostLiveSource || hostLiveSource === matchedActive.source)
    ? normalizeApiStation(matchedActive).source
    : hostLiveSource || 'custom';
  const spec = SOURCE_BRIEF_MAP[sourceId] || SOURCE_BRIEF_MAP.custom;
  const hostModel = String(oai?.[spec.modelField] || oai?.custom_model || '').trim();
  const stationName = matchedActive && (!hostLiveSource || hostLiveSource === matchedActive.source)
    ? normalizeApiStation(matchedActive).name || spec.shortLabel
    : spec.shortLabel;
  const model =
    matchedActive && (!hostLiveSource || hostLiveSource === matchedActive.source)
      ? hostModel || String(matchedActive.model || '').trim()
      : hostModel;

  return {
    available: true,
    channelType: 'main',
    mode: 'follow_main',
    model,
    badgeLabel: `主通道 · ${model || spec.shortLabel}`,
    detailLabel: `主通道（${stationName} · ${model || '未选模型'}）`,
  };
}
