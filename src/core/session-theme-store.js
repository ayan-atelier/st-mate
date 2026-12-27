/**
 * SillyTavern 伴侣 (st-mate) · 会话级导入主题轻量注册表与即时应用桥 (session-theme-store.js)
 * 职责边界：
 * - 从 68KB 含内置整套 CSS 源码的 `companion-kit.js` 中拆出纯运行时薄层，
 *   让常驻启动链 (`theme-binding.js`) 无需在首屏冷启动时解析任何内置主题 CSS 字符串；
 * - 与 `companion-kit.js` 通过全局 `Symbol.for('st-mate.sessionImportedThemes.v1')` 共享同一注册表，100% 兼容外部导入。
 */

export function getActiveHostThemeName({ getContext, doc = globalThis.document } = {}) {
  const ctx = getContext?.();
  const fromPu = String(ctx?.powerUserSettings?.theme || '').trim();
  if (fromPu) return fromPu;
  const sel = doc?.getElementById?.('themes');
  return String(sel?.value || '').trim();
}

const SESSION_IMPORTED_THEMES_KEY = Symbol.for('st-mate.sessionImportedThemes.v1');

function getSessionThemeRegistry() {
  let reg = globalThis[SESSION_IMPORTED_THEMES_KEY];
  if (!reg || typeof reg !== 'object') {
    reg = {
      themes: new Map(),
      registered: new Set(),
      watchedSelects: typeof WeakSet === 'function' ? new WeakSet() : null,
    };
    globalThis[SESSION_IMPORTED_THEMES_KEY] = reg;
  }
  return reg;
}

export function registerSessionImportedTheme(
  themeObj,
  fallbackName = '',
  { registeredInHost = false } = {},
) {
  if (!themeObj || typeof themeObj !== 'object') return '';
  const cleanName = String(themeObj.name || fallbackName || '').trim();
  if (!cleanName) return '';
  const reg = getSessionThemeRegistry();
  reg.themes.set(cleanName, { ...themeObj, name: cleanName });
  if (registeredInHost) {
    reg.registered.add(cleanName);
  } else {
    reg.registered.delete(cleanName);
  }
  return cleanName;
}

export function getSessionImportedTheme(themeName) {
  const cleanName = String(themeName || '').trim();
  if (!cleanName) return null;
  return getSessionThemeRegistry().themes.get(cleanName) || null;
}

export function isSessionThemeRegisteredInHost(themeName) {
  const cleanName = String(themeName || '').trim();
  if (!cleanName) return false;
  return getSessionThemeRegistry().registered.has(cleanName);
}

export function markSessionThemeRegisteredInHost(themeName, registered = true) {
  const cleanName = String(themeName || '').trim();
  if (!cleanName) return;
  const reg = getSessionThemeRegistry();
  if (registered) reg.registered.add(cleanName);
  else reg.registered.delete(cleanName);
}

export function unregisterSessionImportedTheme(themeName) {
  const cleanName = String(themeName || '').trim();
  if (!cleanName) return;
  const reg = getSessionThemeRegistry();
  reg.themes.delete(cleanName);
  reg.registered.delete(cleanName);
}

export function listSessionImportedThemes() {
  return [...getSessionThemeRegistry().themes.entries()];
}

export function clearSessionImportedThemeCache() {
  const reg = getSessionThemeRegistry();
  reg.themes.clear();
  reg.registered.clear();
}

export function applySmartThemeVarsImmediate(doc, themeObj) {
  const rootStyle = doc?.documentElement?.style;
  if (rootStyle && themeObj && typeof themeObj === 'object') {
    const pairs = [
      ['--SmartThemeBodyColor', themeObj.main_text_color],
      ['--SmartThemeEmColor', themeObj.italics_text_color],
      ['--SmartThemeUnderlineColor', themeObj.underline_text_color],
      ['--SmartThemeQuoteColor', themeObj.quote_text_color],
      ['--SmartThemeBlurTintColor', themeObj.blur_tint_color],
      ['--SmartThemeChatTintColor', themeObj.chat_tint_color],
      ['--SmartThemeUserMesBlurTintColor', themeObj.user_mes_blur_tint_color],
      ['--SmartThemeBotMesBlurTintColor', themeObj.bot_mes_blur_tint_color],
      ['--SmartThemeShadowColor', themeObj.shadow_color],
      ['--SmartThemeBorderColor', themeObj.border_color],
      ['--sheldWidth', `${themeObj.chat_width || 100}vw`],
    ];
    if (themeObj.blur_strength !== undefined && themeObj.blur_strength !== null) {
      pairs.push(['--blurStrength', String(themeObj.blur_strength)]);
    }
    if (themeObj.shadow_width !== undefined && themeObj.shadow_width !== null) {
      pairs.push(['--shadowWidth', String(themeObj.shadow_width)]);
    }
    if (themeObj.font_scale !== undefined && themeObj.font_scale !== null) {
      pairs.push(['--fontScale', String(themeObj.font_scale)]);
    }
    for (const [cssVar, val] of pairs) {
      if (val !== undefined && val !== null && String(val) !== '') {
        rootStyle.setProperty?.(cssVar, String(val));
      }
    }
  }

  if (doc) {
    let customStyleEl = doc.getElementById?.('custom-style');
    if (!customStyleEl && doc.head && typeof doc.createElement === 'function') {
      customStyleEl = doc.createElement('style');
      customStyleEl.id = 'custom-style';
      doc.head.appendChild?.(customStyleEl);
    }
    if (customStyleEl) {
      customStyleEl.textContent = themeObj?.custom_css || '';
    }
    const customCssBox = doc.getElementById?.('customCSS');
    if (customCssBox && 'value' in customCssBox) {
      customCssBox.value = themeObj?.custom_css || '';
    }
  }
}

/**
 * 将本会话已导入但尚未进入酒馆 `power-user.js` 私有 `themes[]` 数组的主题对象直接套用生效，
 * 并主动同步进宿主内存列表，确保无论从美化管理、Aa 抽屉、角色卡绑定还是原生 `#themes` 切换都能立即生效无需刷新。
 */
export async function applySessionThemeObjectToHost(
  rawTheme,
  fallbackName = '导入主题',
  {
    getContext,
    doc = globalThis.document,
    powerUserModule = null,
    registerInHostMemory = true,
  } = {},
) {
  if (!rawTheme || typeof rawTheme !== 'object') {
    return { ok: false, reason: 'invalid_theme' };
  }
  const cleanName = String(rawTheme.name || fallbackName || '').trim();
  if (!cleanName) {
    return { ok: false, reason: 'empty_name' };
  }

  const payload = { ...rawTheme, name: cleanName };
  const ctx = typeof getContext === 'function' ? getContext() : null;

  const themeSelect = doc?.getElementById?.('themes');
  if (themeSelect) {
    const opts = themeSelect.options ? [...themeSelect.options] : [...(themeSelect.children || [])];
    let opt = opts.find(o => String(o?.value ?? '').trim() === cleanName);
    if (!opt && typeof doc?.createElement === 'function') {
      opt = doc.createElement('option');
      opt.value = cleanName;
      opt.textContent = cleanName;
      themeSelect.appendChild?.(opt) || themeSelect.append?.(opt);
    }
    if (opt) opt.selected = true;
    themeSelect.value = opt ? String(opt.value) : cleanName;
  }

  if (ctx?.powerUserSettings && typeof ctx.powerUserSettings === 'object') {
    const { name, ...restFields } = payload;
    Object.assign(ctx.powerUserSettings, restFields, { theme: name });
  }

  let puMod = powerUserModule || null;
  if (!puMod) {
    const base = doc?.baseURI || globalThis.location?.href || '';
    if (base && /^(?:https?|tauri|capacitor|app):\/\//i.test(base)) {
      const candidates = [];
      try {
        candidates.push(new URL('scripts/power-user.js', base).href);
      } catch {
        // ignore
      }
      try {
        const rootHref = new URL('/scripts/power-user.js', base).href;
        if (!candidates.includes(rootHref)) candidates.push(rootHref);
      } catch {
        // ignore
      }
      for (const href of candidates) {
        try {
          puMod = await import(href);
          if (puMod) break;
        } catch {
          // try next candidate
        }
      }
    }
  }

  try {
    if (puMod?.power_user && typeof puMod.power_user === 'object') {
      const { name, ...restFields } = payload;
      Object.assign(puMod.power_user, restFields, { theme: name });
    }
    if (typeof puMod?.applyPowerUserSettings === 'function') {
      puMod.applyPowerUserSettings();
    }
  } catch {
    // ignore
  }

  const activeMatches =
    puMod?.power_user?.theme === cleanName || ctx?.powerUserSettings?.theme === cleanName;
  if (registerInHostMemory && !isSessionThemeRegisteredInHost(cleanName) && activeMatches) {
    const updateBtn = doc?.getElementById?.('ui-preset-update-button');
    if (updateBtn && typeof updateBtn.click === 'function') {
      try {
        updateBtn.click();
        markSessionThemeRegisteredInHost(cleanName, true);
      } catch {
        // ignore
      }
    }
  }

  applySmartThemeVarsImmediate(doc, payload);
  if (typeof globalThis.CustomEvent === 'function') {
    globalThis.dispatchEvent?.(new globalThis.CustomEvent('resize'));
  }
  ctx?.saveSettingsDebounced?.();
  return { ok: true, name: cleanName };
}

/**
 * 为原生 `#themes` 下拉挂载一次幂等补丁监听：当玩家在伴侣批量导入美化后，
 * 直接去酒馆原生美化下拉框选中刚导入的主题时，也能免刷新立即生效并注册进内存。
 */
export function ensureNativeThemeSelectSessionBridge(
  themeSelect,
  { getContext, doc = globalThis.document } = {},
) {
  if (!themeSelect || typeof themeSelect.addEventListener !== 'function') return;
  const reg = getSessionThemeRegistry();
  if (reg.watchedSelects?.has?.(themeSelect)) return;
  reg.watchedSelects?.add?.(themeSelect);

  themeSelect.addEventListener('change', () => {
    const selected = String(themeSelect.value || '').trim();
    if (!selected || isSessionThemeRegisteredInHost(selected)) return;
    const cached = getSessionImportedTheme(selected);
    if (!cached) return;
    applySmartThemeVarsImmediate(doc, cached);
    void applySessionThemeObjectToHost(cached, selected, {
      getContext,
      doc,
      registerInHostMemory: true,
    });
  });
}
