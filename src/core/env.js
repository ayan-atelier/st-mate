/**
 * ST伴侣 (st-mate) · 宿主环境与多端能力探测层
 * 兼容范围：SillyTavern 1.12 ~ 1.19+ · 桌面浏览器 · 手机局域网浏览器 · TauriTavern (TT) · iOS Safari
 */

export function getHostContext(root = globalThis) {
  try {
    const ctx = root?.SillyTavern?.getContext?.();
    return ctx && typeof ctx === 'object' ? ctx : null;
  } catch {
    return null;
  }
}

export function detectPlatform(root = globalThis) {
  const nav = root?.navigator || {};
  const ua = String(nav.userAgent || '');
  const platform = String(nav.platform || '');
  const maxTouchPoints = Number(nav.maxTouchPoints || 0);

  const isTauri = Boolean(
    root?.__TAURI__ ||
    root?.__TAURI_INTERNALS__ ||
    root?.__TAURI_IPC__ ||
    /Tauri/i.test(ua),
  );

  const isIOS = Boolean(
    /iPad|iPhone|iPod/i.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1) ||
    root?.CSS?.supports?.('-webkit-touch-callout', 'none'),
  );

  const isAndroid = /Android/i.test(ua);
  const width = Number(root?.innerWidth || 1024);
  const isNarrowViewport = width > 0 && width <= 768;

  return {
    isTauri,
    isIOS,
    isAndroid,
    isMobile: isIOS || isAndroid || isNarrowViewport,
    isNarrowViewport,
    userAgent: ua,
  };
}

export function hasActiveChatSelection(ctx) {
  if (!ctx || typeof ctx !== 'object') return false;
  const hasChar = ctx.characterId !== undefined && ctx.characterId !== null && ctx.characterId !== '';
  const hasGroup = ctx.groupId !== undefined && ctx.groupId !== null && ctx.groupId !== '';
  return hasChar || hasGroup;
}

/**
 * TauriTavern / 移动端 WebView 首帧保护调度器：
 * 让出主线程首屏绘制帧后再执行重挂载，避免开机白屏或卡顿。
 */
export function scheduleIdleBoot(task, root = globalThis) {
  let cancelled = false;
  let rafId = 0;
  let timerId = 0;

  const run = () => {
    if (cancelled) return;
    task();
  };

  if (typeof root?.requestAnimationFrame === 'function') {
    rafId = root.requestAnimationFrame(() => {
      timerId = root.setTimeout(run, 0);
    });
  } else {
    timerId = setTimeout(run, 0);
  }

  return () => {
    cancelled = true;
    if (rafId && typeof root?.cancelAnimationFrame === 'function') {
      root.cancelAnimationFrame(rafId);
    }
    if (timerId) {
      clearTimeout(timerId);
    }
  };
}

/**
 * 解析 CSS 颜色字符串为 { r, g, b, a }（支持 transparent / rgb / rgba / CSS4 空格语法 / #hex）。
 */
export function parseCssColorRgba(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

  const hexMatch = s.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3 || h.length === 4) {
      const r = Number.parseInt(h[0] + h[0], 16);
      const g = Number.parseInt(h[1] + h[1], 16);
      const b = Number.parseInt(h[2] + h[2], 16);
      const a = h.length === 4 ? Number.parseInt(h[3] + h[3], 16) / 255 : 1;
      return { r, g, b, a };
    }
    const r = Number.parseInt(h.slice(0, 2), 16);
    const g = Number.parseInt(h.slice(2, 4), 16);
    const b = Number.parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? Number.parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }

  const rgbMatch = s.match(
    /^rgba?\(\s*([\d.]+%?)\s*[\s,]\s*([\d.]+%?)\s*[\s,]\s*([\d.]+%?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/,
  );
  if (rgbMatch) {
    const parseCh = token => {
      if (token.endsWith('%')) {
        return Math.min(255, Math.max(0, Math.round((Number.parseFloat(token) / 100) * 255)));
      }
      return Math.min(255, Math.max(0, Math.round(Number.parseFloat(token))));
    };
    const r = parseCh(rgbMatch[1]);
    const g = parseCh(rgbMatch[2]);
    const b = parseCh(rgbMatch[3]);
    let a = 1;
    if (rgbMatch[4] !== undefined) {
      a = rgbMatch[4].endsWith('%')
        ? Number.parseFloat(rgbMatch[4]) / 100
        : Number.parseFloat(rgbMatch[4]);
      if (!Number.isFinite(a)) a = 1;
      a = Math.min(1, Math.max(0, a));
    }
    if ([r, g, b].every(Number.isFinite)) {
      return { r, g, b, a };
    }
  }
  return null;
}

function probeResolvedCssColor(root, doc, cssValue, cssVarName = '') {
  // 热路径快查：绝大多数酒馆主题把 --SmartTheme* 直接设为 #hex / rgb() / rgba()，
  // 直接从 documentElement 计算样式解析即可，无需向 body 插拔临时探针 <div> 触发强制同步回流与 MutationObserver！
  if (cssVarName && doc?.documentElement) {
    const directRaw = String(
      root?.getComputedStyle?.(doc.documentElement)?.getPropertyValue?.(cssVarName) || '',
    ).trim();
    const directParsed = parseCssColorRgba(directRaw);
    if (directParsed) {
      return directParsed;
    }
  }

  let raw = '';
  if (doc?.body && typeof doc.createElement === 'function') {
    const probe = doc.createElement('div');
    probe.setAttribute?.('aria-hidden', 'true');
    probe.setAttribute?.('data-stm-internal-probe', '1');
    if (probe.style) {
      probe.style.cssText = `position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;z-index:-1;background-color:${cssValue};`;
    }
    doc.body.appendChild?.(probe);
    try {
      raw = String(root?.getComputedStyle?.(probe)?.backgroundColor || '').trim();
    } finally {
      probe.remove?.();
    }
  }
  return parseCssColorRgba(raw);
}

/**
 * 伴侣面板独立配色方案（仅作用于 SillyTavern 伴侣自身面板、抽屉与顶栏，绝不改动聊天正文与玩家主题）。
 */
export const COMPANION_UI_PRESETS = Object.freeze({
  dark: Object.freeze({
    tone: 'dark',
    surfaceColor: '#1b1d23',
    textColor: '#eef0f5',
    accentColor: '#88a8d8',
    vars: Object.freeze({
      '--stm-surface': 'rgba(25, 27, 34, 0.96)',
      '--stm-card-bg': '#22252e',
      '--stm-sub-bg': 'rgba(255, 255, 255, 0.045)',
      '--stm-field-bg': 'rgba(0, 0, 0, 0.28)',
      '--stm-ink': '#eef0f5',
      '--stm-muted': '#a5acb9',
      '--stm-border': 'rgba(255, 255, 255, 0.14)',
      '--stm-accent': '#88a8d8',
    }),
  }),
  light: Object.freeze({
    tone: 'light',
    surfaceColor: '#f7f5f0',
    textColor: '#23262e',
    accentColor: '#4a6fa5',
    vars: Object.freeze({
      '--stm-surface': 'rgba(247, 245, 240, 0.97)',
      '--stm-card-bg': '#ffffff',
      '--stm-sub-bg': '#eeebe4',
      '--stm-field-bg': '#ffffff',
      '--stm-ink': '#23262e',
      '--stm-muted': '#5d6574',
      '--stm-border': 'rgba(35, 38, 46, 0.15)',
      '--stm-accent': '#4a6fa5',
    }),
  }),
});

export const COMPANION_UI_VAR_KEYS = Object.freeze([
  '--stm-surface',
  '--stm-card-bg',
  '--stm-sub-bg',
  '--stm-field-bg',
  '--stm-ink',
  '--stm-muted',
  '--stm-border',
  '--stm-accent',
]);

function normalizeHexOrFallback(raw, fallback) {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  const shortMatch = trimmed.match(/^#([0-9a-f]{3})$/i);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].toLowerCase().split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return /^#[0-9a-f]{6}$/i.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

function rgbLuminance(rgb) {
  if (!rgb) return 0;
  return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
}

function mixRgb(a, b, weightA) {
  const wa = Math.min(1, Math.max(0, weightA));
  const wb = 1 - wa;
  return {
    r: Math.round(a.r * wa + b.r * wb),
    g: Math.round(a.g * wa + b.g * wb),
    b: Math.round(a.b * wa + b.b * wb),
  };
}

/**
 * 根据伴侣面板配色配置推导完整的 CSS 变量集合与明暗基调（follow 模式返回 active:false 交还给美化主题）。
 */
export function buildCompanionUiThemeTokens(uiTheme = null) {
  const mode = typeof uiTheme?.mode === 'string' ? uiTheme.mode : 'follow';
  if (mode === 'dark' || mode === 'light') {
    const preset = COMPANION_UI_PRESETS[mode];
    return {
      active: true,
      mode,
      tone: preset.tone,
      vars: { ...preset.vars },
    };
  }
  if (mode !== 'custom') {
    return { active: false, mode: 'follow', tone: '', vars: {} };
  }

  const surfaceHex = normalizeHexOrFallback(uiTheme?.surfaceColor, '#1b1d23');
  const textHex = normalizeHexOrFallback(uiTheme?.textColor, '#eef0f5');
  const accentHex = normalizeHexOrFallback(uiTheme?.accentColor, '#88a8d8');

  const surfRgb = parseCssColorRgba(surfaceHex) || { r: 27, g: 29, b: 35, a: 1 };
  const textRgb = parseCssColorRgba(textHex) || { r: 238, g: 240, b: 245, a: 1 };
  const isLight = rgbLuminance(surfRgb) >= 0.54;
  const whiteRgb = { r: 255, g: 255, b: 255 };
  const blackRgb = { r: 0, g: 0, b: 0 };

  const mutedRgb = mixRgb(textRgb, surfRgb, isLight ? 0.68 : 0.66);
  const cardRgb = isLight ? mixRgb(whiteRgb, surfRgb, 0.72) : mixRgb(whiteRgb, surfRgb, 0.06);
  const subRgb = isLight ? mixRgb(textRgb, surfRgb, 0.055) : mixRgb(blackRgb, surfRgb, 0.2);
  const fieldRgb = isLight ? mixRgb(whiteRgb, surfRgb, 0.86) : mixRgb(blackRgb, surfRgb, 0.28);

  return {
    active: true,
    mode: 'custom',
    tone: isLight ? 'light' : 'dark',
    vars: {
      '--stm-surface': `rgba(${surfRgb.r}, ${surfRgb.g}, ${surfRgb.b}, ${isLight ? 0.97 : 0.96})`,
      '--stm-card-bg': `rgb(${cardRgb.r}, ${cardRgb.g}, ${cardRgb.b})`,
      '--stm-sub-bg': `rgb(${subRgb.r}, ${subRgb.g}, ${subRgb.b})`,
      '--stm-field-bg': `rgb(${fieldRgb.r}, ${fieldRgb.g}, ${fieldRgb.b})`,
      '--stm-ink': textHex,
      '--stm-muted': `rgb(${mutedRgb.r}, ${mutedRgb.g}, ${mutedRgb.b})`,
      '--stm-border': `rgba(${textRgb.r}, ${textRgb.g}, ${textRgb.b}, ${isLight ? 0.16 : 0.15})`,
      '--stm-accent': accentHex,
    },
  };
}

const COMPANION_UI_SCALE_MAP = Object.freeze({
  xs: '0.84',
  sm: '0.92',
  md: '1',
  lg: '1.08',
});

const companionUiThemeCache = new WeakMap();

export function setClassIfChanged(el, className, active) {
  if (!el?.classList) return false;
  const want = Boolean(active);
  const has = Boolean(el.classList.contains?.(className));
  if (has === want) return false;
  if (want) el.classList.add(className);
  else el.classList.remove(className);
  return true;
}

const ROOT_MIRROR_CLASSES = Object.freeze([
  'stm-shell-active',
  'stm-native-home',
  'stm-native-drawer-open',
  'stm-dock-open',
  'stm-composer-scroll-lock',
  'stm-edit-textarea-focus',
  'stm-lock-root-scroll',
  'stm-root-scroll-typing-yield',
  'stm-float-capsule-on',
  'stm-ios-device',
  'movingUI',
]);

/**
 * 将核心根态 class 按需镜像至 <html>（documentElement），
 * 以直接的 `html.stm-*` 选择器替代高开销的 `html:has(> body.stm-...)` 与 `:has(:focus)`，
 * 避免安卓/移动端 Blink 引擎在每次聚焦输入框或微调 body 类名时触发整树样式重算。
 */
export function syncRootHtmlMirrorClasses(doc = globalThis.document) {
  const body = doc?.body;
  const html = doc?.documentElement;
  if (!body?.classList || !html?.classList) return false;
  let changed = false;
  for (const cls of ROOT_MIRROR_CLASSES) {
    const want = Boolean(body.classList.contains?.(cls));
    if (setClassIfChanged(html, cls, want)) {
      changed = true;
    }
  }
  return changed;
}

/**
 * 将伴侣独立面板配色与面板字号缩放同步至 documentElement（仅影响 .stm-* 面板变量）；
 * 当停用伴侣或处于 follow（跟随美化）模式时，清除自定义覆盖并交还给美化主题与透明保底护栏。
 * 内置签名缓存：配置无变化时 0 次触碰 :root 内联样式，杜绝高频 SETTINGS_UPDATED 引发全文档样式重算。
 */
export function syncCompanionUiTheme(root = globalThis, uiTheme = null, { active = true } = {}) {
  const docEl = root?.document?.documentElement;
  if (!docEl) {
    return { applied: false, mode: 'follow', tone: '', uiScale: 'md' };
  }

  const rawScale = typeof uiTheme?.uiScale === 'string' ? uiTheme.uiScale : 'md';
  const resolvedScale = Object.prototype.hasOwnProperty.call(COMPANION_UI_SCALE_MAP, rawScale)
    ? rawScale
    : 'md';
  const tokens = active ? buildCompanionUiThemeTokens(uiTheme) : { active: false, mode: 'follow', tone: '', vars: {} };

  const expectedScaleDs = active && resolvedScale !== 'md' ? resolvedScale : '';
  const expectedThemeDs = tokens.active ? tokens.mode : '';
  const expectedToneDs = tokens.active ? tokens.tone : (active ? String(docEl.dataset?.stmUiTone || '') : '');
  const sig = JSON.stringify([
    Boolean(active),
    resolvedScale,
    Boolean(tokens.active),
    tokens.mode,
    tokens.tone,
    tokens.vars,
  ]);
  const cached = companionUiThemeCache.get(docEl);
  if (
    cached &&
    cached.sig === sig &&
    String(docEl.dataset?.stmUiScale || '') === expectedScaleDs &&
    String(docEl.dataset?.stmUiTheme || '') === expectedThemeDs &&
    (!tokens.active || String(docEl.dataset?.stmUiTone || '') === expectedToneDs)
  ) {
    return cached.result;
  }

  const hasGetter = typeof docEl.style?.getPropertyValue === 'function';
  const setPropIfChanged = (key, val) => {
    const nextVal = String(val);
    if (hasGetter && docEl.style.getPropertyValue(key).trim() === nextVal.trim()) return;
    docEl.style?.setProperty?.(key, nextVal);
  };
  const removePropIfPresent = key => {
    if (hasGetter && !docEl.style.getPropertyValue(key)) return;
    docEl.style?.removeProperty?.(key);
  };

  if (active && resolvedScale !== 'md') {
    setPropIfChanged('--stm-ui-scale', COMPANION_UI_SCALE_MAP[resolvedScale]);
    if (docEl.dataset && docEl.dataset.stmUiScale !== resolvedScale) {
      docEl.dataset.stmUiScale = resolvedScale;
    }
  } else {
    removePropIfPresent('--stm-ui-scale');
    if (docEl.dataset && 'stmUiScale' in docEl.dataset) delete docEl.dataset.stmUiScale;
  }

  if (!tokens.active) {
    for (const key of COMPANION_UI_VAR_KEYS) {
      removePropIfPresent(key);
    }
    if (docEl.dataset) {
      if ('stmUiTheme' in docEl.dataset) delete docEl.dataset.stmUiTheme;
      if (!active && 'stmUiTone' in docEl.dataset) {
        delete docEl.dataset.stmUiTone;
      }
    }
    const result = { applied: false, mode: 'follow', tone: docEl.dataset?.stmUiTone || '', uiScale: resolvedScale };
    companionUiThemeCache.set(docEl, { sig, result });
    return result;
  }

  // 独立配色接管时移除透明保底覆盖，避免双重覆盖冲突
  removePropIfPresent('--stm-surface-override');
  if (docEl.dataset) {
    if ('stmSurfaceGuarded' in docEl.dataset) delete docEl.dataset.stmSurfaceGuarded;
    if (docEl.dataset.stmUiTheme !== tokens.mode) docEl.dataset.stmUiTheme = tokens.mode;
    if (docEl.dataset.stmUiTone !== tokens.tone) docEl.dataset.stmUiTone = tokens.tone;
  }
  for (const [key, val] of Object.entries(tokens.vars)) {
    setPropIfChanged(key, val);
  }
  const result = { applied: true, mode: tokens.mode, tone: tokens.tone, uiScale: resolvedScale, vars: tokens.vars };
  companionUiThemeCache.set(docEl, { sig, result });
  return result;
}

/**
 * 清理伴侣独立面板配色写入的全部内联变量与明暗标记。
 */
export function clearCompanionUiTheme(root = globalThis) {
  const docEl = root?.document?.documentElement;
  if (!docEl) return;
  companionUiThemeCache.delete(docEl);
  for (const key of COMPANION_UI_VAR_KEYS) {
    docEl.style?.removeProperty?.(key);
  }
  docEl.style?.removeProperty?.('--stm-ui-scale');
  if (docEl.dataset) {
    delete docEl.dataset.stmUiTheme;
    delete docEl.dataset.stmUiTone;
    delete docEl.dataset.stmUiScale;
  }
}

/**
 * 伴侣面板防全透明保底护栏 + 跟随美化明暗自动感知：
 * 部分酒馆美化主题把 `--SmartThemeBlurTintColor` 设成全透明或极低透明度（只给原生抽屉单写实色），
 * 导致伴侣的预设馆、Aa 排版抽屉与悬浮菜单透出底下聊天正文难以阅读。
 * 当检测到 `--SmartThemeBlurTintColor` 透明度 < 0.84 时，按「原生已着色抽屉 -> ChatTintColor -> 原色提实 -> 文字明暗实底」
 * 依次采样同色系实底写入 `--stm-surface-override`；主题本身已不透明 (>= 0.84) 时零干预；
 * 同时自动识别当前有效面板底色的亮暗写入 `data-stm-ui-tone`，令浅色美化下的卡片与输入框告别脏灰暗底。
 */
const surfaceGuardCacheByRoot = new WeakMap();

export function syncSurfaceOpacityGuard(root = globalThis) {
  const doc = root?.document;
  const docEl = doc?.documentElement;
  if (!doc?.body || !docEl) {
    return { applied: false, alpha: 1, resolved: '' };
  }

  // 若用户已选用伴侣独立配色（默认深色 / 默认浅色 / 自定义），直接礼让不干扰
  if (docEl.dataset?.stmUiTheme && docEl.dataset.stmUiTheme !== 'follow') {
    return {
      applied: false,
      alpha: 1,
      resolved: '',
      tone: docEl.dataset.stmUiTone || 'dark',
    };
  }

  const rootComp = root?.getComputedStyle?.(docEl);
  const rawBlurVar = String(rootComp?.getPropertyValue?.('--SmartThemeBlurTintColor') || '').trim();
  const rawBodyVar = String(rootComp?.getPropertyValue?.('--SmartThemeBodyColor') || '').trim();
  const activeThemeVal = String(doc.getElementById?.('themes')?.value || '').trim();
  const cacheKey = rawBlurVar
    ? `${activeThemeVal}|${rawBlurVar}|${rawBodyVar}|${docEl.dataset?.stmSurfaceGuarded || ''}|${docEl.dataset?.stmUiTone || ''}`
    : '';
  if (cacheKey && root && typeof root === 'object') {
    const cached = surfaceGuardCacheByRoot.get(root);
    if (cached && cached.key === cacheKey) {
      return cached.result;
    }
  }
  const cacheAndReturn = result => {
    if (cacheKey && root && typeof root === 'object') {
      const postKey = `${activeThemeVal}|${rawBlurVar}|${rawBodyVar}|${docEl.dataset?.stmSurfaceGuarded || ''}|${docEl.dataset?.stmUiTone || ''}`;
      surfaceGuardCacheByRoot.set(root, { key: postKey, result });
    }
    return result;
  };

  const blurColor =
    parseCssColorRgba(rawBlurVar) ||
    probeResolvedCssColor(
      root,
      doc,
      'var(--SmartThemeBlurTintColor, rgba(24, 24, 28, 0.92))',
      '--SmartThemeBlurTintColor',
    );

  const syncFollowTone = sampleBg => {
    let isLight = false;
    if (sampleBg && sampleBg.a >= 0.45) {
      isLight = rgbLuminance(sampleBg) >= 0.56;
    } else {
      const bodyText =
        parseCssColorRgba(rawBodyVar) ||
        probeResolvedCssColor(
          root,
          doc,
          'var(--SmartThemeBodyColor, #ebedf2)',
          '--SmartThemeBodyColor',
        );
      if (bodyText) {
        isLight = rgbLuminance(bodyText) < 0.48;
      }
    }
    const tone = isLight ? 'light' : 'dark';
    if (docEl.dataset) {
      docEl.dataset.stmUiTone = tone;
    }
    return tone;
  };

  if (!blurColor || blurColor.a >= 0.84) {
    if (docEl.dataset?.stmSurfaceGuarded === '1') {
      docEl.style?.removeProperty?.('--stm-surface-override');
      delete docEl.dataset.stmSurfaceGuarded;
    }
    const tone = syncFollowTone(blurColor);
    return cacheAndReturn({ applied: false, alpha: blurColor?.a ?? 1, resolved: '', tone });
  }

  let picked = null;
  for (const drawerId of ['rm_extensions_block', 'user-settings-block', 'left-nav-panel', 'WorldInfo']) {
    const node = doc.getElementById?.(drawerId);
    if (!node) continue;
    const bgStr = String(root?.getComputedStyle?.(node)?.backgroundColor || '').trim();
    const parsed = parseCssColorRgba(bgStr);
    if (parsed && parsed.a >= 0.72) {
      picked = { r: parsed.r, g: parsed.g, b: parsed.b, a: Math.max(parsed.a, 0.95) };
      break;
    }
  }

  if (!picked) {
    const chatTint = probeResolvedCssColor(
      root,
      doc,
      'var(--SmartThemeChatTintColor, transparent)',
      '--SmartThemeChatTintColor',
    );
    if (chatTint && chatTint.a >= 0.55) {
      picked = { r: chatTint.r, g: chatTint.g, b: chatTint.b, a: 0.95 };
    }
  }

  if (!picked && (blurColor.a >= 0.05 || blurColor.r + blurColor.g + blurColor.b > 0)) {
    picked = { r: blurColor.r, g: blurColor.g, b: blurColor.b, a: 0.95 };
  }

  if (!picked) {
    const bodyText = probeResolvedCssColor(
      root,
      doc,
      'var(--SmartThemeBodyColor, #ebedf2)',
      '--SmartThemeBodyColor',
    );
    const lum = bodyText
      ? (0.299 * bodyText.r + 0.587 * bodyText.g + 0.114 * bodyText.b) / 255
      : 0.9;
    picked = lum > 0.52 ? { r: 24, g: 26, b: 34, a: 0.95 } : { r: 248, g: 247, b: 244, a: 0.96 };
  }

  const resolved = `rgba(${picked.r}, ${picked.g}, ${picked.b}, ${Number(picked.a.toFixed(2))})`;
  docEl.style?.setProperty?.('--stm-surface-override', resolved);
  if (docEl.dataset) {
    docEl.dataset.stmSurfaceGuarded = '1';
  }
  const tone = syncFollowTone(picked);
  return cacheAndReturn({ applied: true, alpha: blurColor.a, resolved, tone });
}

/**
 * 清理 `syncSurfaceOpacityGuard` 写入的内联面板底色覆盖变量。
 */
export function clearSurfaceOpacityGuard(root = globalThis) {
  if (root && typeof root === 'object') {
    surfaceGuardCacheByRoot.delete(root);
  }
  const docEl = root?.document?.documentElement;
  if (!docEl) return;
  docEl.style?.removeProperty?.('--stm-surface-override');
  if (docEl.dataset) {
    delete docEl.dataset.stmSurfaceGuarded;
    if (!docEl.dataset.stmUiTheme) {
      delete docEl.dataset.stmUiTone;
    }
  }
}

/**
 * TauriTavern / 安卓 WebView 刘海屏双层安全区去重护栏：
 * 普通桌面浏览器零开销直接跳过；在 TauriTavern、安卓或 iOS 全屏壳下，若实测顶部安全区 > 0 且满足以下任一实证，
 * 则覆写 `--stm-safe-top: 0px` 消除伴侣顶栏在系统黑底状态栏下方多垫一层空白的问题：
 * 0. 新版 TauriTavern 官方布局契约 `window.__TAURITAVERN__.api.layout.snapshot().safeInsets` 已明确声明宿主扣除安全区 (`top === 0` / `bottom === 0`)；
 * 1. 外层容器已下移视口顶边（screenTop / visualViewport.offsetTop / documentElement.top > 16px）；
 * 2. TauriTavern 窗口壁纸 `#bg1.tt-window-background` 已设负 top（< -12px）说明 WebView 顶边本身已在状态栏之下；
 * 3. TauriTavern `--tt-window-height` 高于当前视口 `innerHeight` 至少一个安全区高度（且非软键盘弹起）；
 * 4. 安卓/TT 实测 `screen.height - innerHeight >= safeTop + safeBottom - 8`（排除软键盘态），证实系统状态栏已占位而非沉浸叠层。
 */
export function syncTauriSafeAreaGuard(root = globalThis) {
  const platform = detectPlatform(root);
  const isStandaloneShell = Boolean(platform.isIOS && root?.navigator?.standalone === true);
  const doc = root?.document;
  const docEl = doc?.documentElement;
  if (!doc?.body || !docEl) {
    return { applied: false, safeTop: 0, hostOffsetTop: 0 };
  }

  let ttLayoutSafeInsets = null;
  try {
    const ttLayoutApi = root?.__TAURITAVERN__?.api?.layout;
    if (ttLayoutApi && typeof ttLayoutApi.snapshot === 'function') {
      const snap = ttLayoutApi.snapshot();
      if (snap && typeof snap.safeInsets === 'object' && snap.safeInsets !== null) {
        ttLayoutSafeInsets = snap.safeInsets;
      }
    }
  } catch {
    ttLayoutSafeInsets = null;
  }

  const rootStyle = root?.getComputedStyle?.(docEl);
  const rawTtInsetTop = String(rootStyle?.getPropertyValue?.('--tt-inset-top') || '').trim();
  const rawTtInsetBottom = String(rootStyle?.getPropertyValue?.('--tt-inset-bottom') || '').trim();
  const bg1El = doc.getElementById?.('bg1');
  const hasTtWindowBg = Boolean(bg1El?.classList?.contains?.('tt-window-background'));
  const hasTtShellHints = Boolean(
    ttLayoutSafeInsets ||
      hasTtWindowBg ||
      (rawTtInsetTop && Number.parseFloat(rawTtInsetTop) > 0) ||
      (rawTtInsetBottom && Number.parseFloat(rawTtInsetBottom) > 0),
  );

  if (!platform.isTauri && !isStandaloneShell && !platform.isAndroid && !hasTtShellHints) {
    return { applied: false, bottomApplied: false, safeTop: 0, safeBottom: 0, hostOffsetTop: 0 };
  }

  const probe = doc.createElement('div');
  probe.className = 'stm-safe-area-probe';
  probe.setAttribute('aria-hidden', 'true');
  probe.setAttribute('data-stm-internal-probe', '1');
  if (probe.style) {
    probe.style.cssText =
      'position:fixed;top:0;left:0;width:0;height:0;padding-top:max(env(safe-area-inset-top, 0px), var(--tt-inset-top, 0px));padding-bottom:max(env(safe-area-inset-bottom, 0px), var(--tt-inset-bottom, 0px));height:var(--tt-window-height, 0px);visibility:hidden;pointer-events:none;z-index:-1;';
  }
  doc.body.appendChild(probe);

  let safeTop = 0;
  let safeBottom = 0;
  let ttWindowHeight = 0;
  try {
    const computed = root?.getComputedStyle?.(probe);
    safeTop = Number.parseFloat(computed?.paddingTop || '0') || 0;
    safeBottom = Number.parseFloat(computed?.paddingBottom || '0') || 0;
    ttWindowHeight = Number.parseFloat(computed?.height || '0') || 0;
  } finally {
    probe.remove?.();
  }

  const screenTopVal = Number(root?.screenTop ?? root?.screenY ?? 0) || 0;
  const vvOffsetTop = Number(root?.visualViewport?.offsetTop ?? 0) || 0;
  const docRectTop = Number(docEl.getBoundingClientRect?.()?.top ?? 0) || 0;
  const hostOffsetTop = Math.max(screenTopVal, vvOffsetTop, docRectTop);

  const innerH = Number(root?.innerHeight || 0);
  const maxNonKeyboardDeficit = Math.max(180, safeTop + safeBottom + 60);
  const rawScreenH = Number(root?.screen?.height || 0);
  const dpr = Number(root?.devicePixelRatio || 1);
  const screenH =
    rawScreenH > 0
      ? rawScreenH > innerH * 1.45 && dpr > 1.2
        ? Math.round(rawScreenH / dpr)
        : rawScreenH
      : 0;

  const ttApiTopZero =
    ttLayoutSafeInsets !== null &&
    Number.isFinite(Number(ttLayoutSafeInsets.top)) &&
    Number(ttLayoutSafeInsets.top) === 0;
  const ttApiBottomZero =
    ttLayoutSafeInsets !== null &&
    Number.isFinite(Number(ttLayoutSafeInsets.bottom)) &&
    Number(ttLayoutSafeInsets.bottom) === 0;

  let topReason = '';
  if (safeTop > 0) {
    if (ttApiTopZero) {
      topReason = 'tt-layout-api-zero-inset';
    }

    if (!topReason && hostOffsetTop > 16) {
      topReason = 'host-offset';
    }

    if (!topReason && hasTtWindowBg && bg1El) {
      const bgTop = Number.parseFloat(root?.getComputedStyle?.(bg1El)?.top || '0') || 0;
      if (bgTop < -12) {
        topReason = 'tt-window-bg-pullup';
      }
    }

    if (!topReason && ttWindowHeight > 0 && innerH > 0) {
      const ttDeficit = ttWindowHeight - innerH;
      if (
        innerH >= ttWindowHeight * 0.72 &&
        ttDeficit >= safeTop - 4 &&
        ttDeficit <= maxNonKeyboardDeficit
      ) {
        topReason = 'tt-window-height-deficit';
      }
    }

    if (!topReason && (platform.isAndroid || platform.isTauri || hasTtShellHints) && innerH > 0 && screenH > 0) {
      const deficit = screenH - innerH;
      const minExpectedInset = Math.max(safeTop - 4, safeTop + safeBottom - 8);
      if (
        innerH >= screenH * 0.72 &&
        deficit >= minExpectedInset &&
        deficit <= maxNonKeyboardDeficit
      ) {
        topReason = 'android-screen-deficit';
      }
    }
  }

  // 底部安全区去重：当安卓黑底三大金刚导航栏或非沉浸 TT 壳已缩短视口高度时，
  // 消除 #form_sheld 重复叠加的 padding-bottom（避免输入框悬空露出底下楼层）；
  // 严格豁免 iPhone 全面屏小白条与真正 edge-to-edge 沉浸式安卓视口（deficit === 0）。
  let bottomReason = '';
  if (safeBottom > 0 && ttApiBottomZero) {
    bottomReason = 'tt-layout-api-zero-inset';
  }
  if (!bottomReason && safeBottom > 0 && !platform.isIOS && (platform.isAndroid || platform.isTauri || hasTtShellHints)) {
    const requiredDeficit =
      safeTop > 0 && topReason ? safeTop + safeBottom - 8 : safeBottom - 4;

    if (ttWindowHeight > 0 && innerH > 0) {
      const ttDeficit = ttWindowHeight - innerH;
      if (
        innerH >= ttWindowHeight * 0.72 &&
        ttDeficit >= requiredDeficit &&
        ttDeficit <= maxNonKeyboardDeficit
      ) {
        bottomReason = 'tt-window-height-deficit';
      }
    }

    if (!bottomReason && innerH > 0 && screenH > 0) {
      const deficit = screenH - innerH;
      if (
        innerH >= screenH * 0.72 &&
        deficit >= requiredDeficit &&
        deficit <= maxNonKeyboardDeficit
      ) {
        bottomReason = 'android-screen-deficit';
      }
    }
  }

  if (topReason) {
    docEl.style?.setProperty?.('--stm-safe-top', '0px');
    if (docEl.dataset) {
      docEl.dataset.stmSafeTopGuarded = '1';
    }
  } else if (docEl.dataset?.stmSafeTopGuarded === '1') {
    docEl.style?.removeProperty?.('--stm-safe-top');
    delete docEl.dataset.stmSafeTopGuarded;
  }

  if (bottomReason) {
    docEl.style?.setProperty?.('--stm-safe-bottom', '0px');
    if (docEl.dataset) {
      docEl.dataset.stmSafeBottomGuarded = '1';
    }
  } else if (docEl.dataset?.stmSafeBottomGuarded === '1') {
    docEl.style?.removeProperty?.('--stm-safe-bottom');
    delete docEl.dataset.stmSafeBottomGuarded;
  }

  const applied = Boolean(topReason || bottomReason);
  return {
    applied,
    topApplied: Boolean(topReason),
    bottomApplied: Boolean(bottomReason),
    safeTop,
    safeBottom,
    hostOffsetTop,
    reason: topReason || bottomReason,
    bottomReason,
  };
}

/**
 * 清理 `syncTauriSafeAreaGuard` 写入的内联安全区变量。
 */
export function clearTauriSafeAreaGuard(root = globalThis) {
  const docEl = root?.document?.documentElement;
  if (!docEl) return;
  docEl.style?.removeProperty?.('--stm-safe-top');
  docEl.style?.removeProperty?.('--stm-safe-bottom');
  if (docEl.dataset) {
    delete docEl.dataset.stmSafeTopGuarded;
    delete docEl.dataset.stmSafeBottomGuarded;
  }
}

/**
 * 仅在 `isTauri` 环境下启用的安卓/移动端侧滑返回手势收起浮层守卫：
 * - 普通桌面浏览器与普通手机浏览器 (`!isTauri`) 100% 零监听、零调用 `history.pushState`；
 * - TT 环境下维护单一布尔锁 `ttOverlayHistoryPushed`，当浮层打开时压入唯一一条守卫历史，
 *   侧滑触发 `popstate` 时优先收起最上层伴侣浮层并消费此次返回，防止误退 TT App。
 */
export function createTauriOverlayBackGuard({
  root = globalThis,
  hasAnyOverlayOpen,
  closeTopmostOverlay,
} = {}) {
  if (!detectPlatform(root).isTauri) {
    return {
      active: false,
      isHistoryPushed: () => false,
      sync() {},
      destroy() {},
    };
  }

  let ttOverlayHistoryPushed = false;
  let destroyed = false;

  function pushGuardStateIfNeeded() {
    if (destroyed || ttOverlayHistoryPushed) return;
    if (typeof hasAnyOverlayOpen === 'function' && hasAnyOverlayOpen()) {
      try {
        root?.history?.pushState?.({ stmOverlayGuard: true }, '');
        ttOverlayHistoryPushed = true;
      } catch {
        // 部分受限沙箱环境静默忽略
      }
    }
  }

  function onPopState() {
    if (destroyed) return;
    ttOverlayHistoryPushed = false;
    const closed = typeof closeTopmostOverlay === 'function' ? Boolean(closeTopmostOverlay()) : false;
    if (closed) {
      pushGuardStateIfNeeded();
    }
  }

  function onOverlayChange() {
    pushGuardStateIfNeeded();
  }

  root?.addEventListener?.('popstate', onPopState);
  root?.addEventListener?.('stm:overlay-change', onOverlayChange);

  return {
    active: true,
    isHistoryPushed: () => ttOverlayHistoryPushed,
    sync: pushGuardStateIfNeeded,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      ttOverlayHistoryPushed = false;
      root?.removeEventListener?.('popstate', onPopState);
      root?.removeEventListener?.('stm:overlay-change', onOverlayChange);
    },
  };
}

const DOCK_SIDEBAR_SKIP_IDS = new Set([
  'sheld',
  'chat',
  'form_sheld',
  'bg1',
  'bg_custom',
  'movingDivs',
]);

/**
 * 计算桌面端伴侣顶栏下拉抽屉（Aa / API / 预设 / 角色与世界书）的实际可用水平区域：
 * - 普通主题下与 `#sheld` 100% 保持原样对齐；
 * - 遇到 Claude Web / ChatGPT 等「`#sheld` 铺满整窗 + 左侧/右侧常驻固定侧栏」美化主题时，
 *   自动扣减 `#sheld` 侧栏预留内边距、`#chat` 内缩边与可见高侧栏占位，彻底避免侧栏遮挡抽屉面板。
 */
export function computeDockContentBounds(win = globalThis, doc = globalThis.document) {
  if (!doc) return null;
  const vw = Number(win?.innerWidth || 0);
  const vh = Number(win?.innerHeight || 0);
  if (vw > 0 && vw <= 1000) return null;

  const sheld = doc.getElementById?.('sheld');
  const sheldRect = sheld?.getBoundingClientRect?.();
  if (!sheldRect || sheldRect.width <= 0) return null;

  const rawLeft = Number(sheldRect.left) || 0;
  const rawRight = rawLeft + Number(sheldRect.width);
  let left = rawLeft;
  let right = rawRight;

  const getCs = node => {
    try {
      return typeof win?.getComputedStyle === 'function' ? win.getComputedStyle(node) : null;
    } catch {
      return null;
    }
  };

  // 1) 若主题通过 #sheld 的大额 padding-left / padding-right 给固定侧栏留位，优先扣减
  const sheldCs = getCs(sheld);
  if (sheldCs) {
    const padL = Number.parseFloat(sheldCs.paddingLeft) || 0;
    const padR = Number.parseFloat(sheldCs.paddingRight) || 0;
    if (padL >= 48 && right - (rawLeft + padL) >= 340) {
      left = Math.max(left, rawLeft + padL);
    }
    if (padR >= 48 && rawRight - padR - left >= 340) {
      right = Math.min(right, rawRight - padR);
    }
  }

  // 2) 若 #sheld 满宽而 #chat 被推到侧栏右侧/左侧，按 #chat 的可用内缩边对齐
  const chatEl = doc.getElementById?.('chat');
  const chatRect = chatEl?.getBoundingClientRect?.();
  if (chatRect && chatRect.width >= 300) {
    const cLeft = Number(chatRect.left) || 0;
    const cRight = cLeft + Number(chatRect.width);
    if (cLeft > left + 40 && right - cLeft >= 340) {
      left = cLeft;
    }
    if (cRight < right - 40 && cRight - left >= 340) {
      right = cRight;
    }
  }

  // 3) 检测贴靠左/右视口边缘的独立高侧栏浮层（如 Claude Web 固定左侧栏），确保抽屉贴在侧栏外侧不被遮挡
  if (vw > 1000 && vh > 0 && doc.body?.children) {
    const candidateSet = new Set(Array.from(doc.body.children));
    const topBarEl = doc.getElementById?.('top-bar');
    if (topBarEl) candidateSet.add(topBarEl);
    const topSettingsEl = doc.getElementById?.('top-settings-holder');
    if (topSettingsEl) candidateSet.add(topSettingsEl);
    if (sheld?.children) {
      for (const ch of Array.from(sheld.children)) candidateSet.add(ch);
    }
    if (typeof doc.querySelectorAll === 'function') {
      try {
        for (const extra of doc.querySelectorAll(
          'aside, nav, #hp-side, [id*="sidebar"], [class*="sidebar"]',
        )) {
          candidateSet.add(extra);
          if (candidateSet.size >= 40) break;
        }
      } catch {
        // mock DOM 忽略复合选择器
      }
    }
    for (const node of candidateSet) {
      if (!node || typeof node.getBoundingClientRect !== 'function') continue;
      const id = String(node.id || '');
      const cls = String(node.className || '');
      if (
        DOCK_SIDEBAR_SKIP_IDS.has(id) ||
        id.startsWith('stm-') ||
        id.startsWith('jd-') ||
        /(?:^|\s)(?:stm-|jd-|yt-)/.test(cls)
      ) {
        continue;
      }
      if (node.hidden || node.hasAttribute?.('hidden')) continue;
      const cs = getCs(node);
      if (cs) {
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        if (cs.opacity !== '' && cs.opacity !== undefined && Number(cs.opacity) <= 0.05) continue;
        if (String(cs.pointerEvents || '').toLowerCase() === 'none') continue;
        const pos = String(cs.position || '').toLowerCase();
        if (pos !== 'fixed' && pos !== 'sticky' && pos !== 'absolute') continue;
      }
      const r = node.getBoundingClientRect();
      // 兼容展开态（如 240px）与折叠态图标轨（如 56px~72px）的竖排固定侧栏，普通横向顶栏高度远低于 55% 视口绝不会误判
      if (!r || r.width < 48 || r.width > vw * 0.45 || r.height < vh * 0.55) continue;
      const rLeft = Number(r.left) || 0;
      const rRight = rLeft + Number(r.width);
      // 左侧常驻侧栏
      if (rLeft <= 12 && rRight > left && right - (rRight + 8) >= 340) {
        left = Math.max(left, rRight + 8);
      } else if (rRight >= vw - 12 && rLeft < right && rLeft - 8 - left >= 340) {
        // 右侧常驻侧栏
        right = Math.min(right, rLeft - 8);
      }
    }
  }

  const finalWidth = Math.round(right - left);
  if (finalWidth < 280) {
    return { left: Math.round(rawLeft), width: Math.round(sheldRect.width) };
  }
  return { left: Math.round(left), width: finalWidth };
}
