/**
 * SillyTavern 伴侣 (st-mate) · 主题分组、配套脚本/全局正则联动与切卡自动绑定美化引擎
 * 设计准则：
 * 1. 每张角色卡（char:<avatar>）或群聊（group:<id>）可绑定：
 *    - 酒馆原生「界面美化主题」（#themes 下拉中的任意已保存主题，如《观月札记》《天气预报·雪》）；
 *    - 伴侣「Aa 页面排版与背景」专属快照（字体、字号/行高/间距、正文/对白/斜体颜色与样式、底图氛围等）；
 *    二者可一键双绑，也可单独绑定其中一项。
 * 2. 切进已绑定角色卡前自动保存当前全局默认主题与默认 Aa 排版；切到未绑定卡或返回首页时无缝还原全局默认，绝不串染；
 * 3. 在已绑定 Aa 排版的角色卡内微调滑块或配色时，自动同步更新该卡专属快照且绝不污染全局默认 Aa；
 * 4. 主题分组与配套联动：支持自定义主题分组与收藏，每个主题可绑定 1~N 个《酒馆助手》全局脚本与酒馆原生全局正则；
 *    切换主题时仅在「已被某主题绑定托管」的脚本/正则集合内做精确启停，绝不误伤未绑定的日常全局脚本与正则；
 * 5. 切卡调度器采用微延迟防重入 + 最新序号优先，极速连切多卡绝不乱闪。
 */

import {
  applySessionThemeObjectToHost,
  applySmartThemeVarsImmediate,
  getSessionImportedTheme,
  isSessionThemeRegisteredInHost,
  listSessionImportedThemes,
} from '../core/session-theme-store.js?v=1.1.27';
import { hasActiveChatSelection } from '../core/env.js?v=1.0.8';
import {
  MAX_THEME_GROUPS,
  normalizeAppearanceStudio,
  normalizeDayNightAuto,
  normalizeVibeSnapshot,
} from '../core/schema.js?v=1.1.69';

export { MAX_THEME_GROUPS };

/**
 * 为当前打开的角色卡或群聊生成稳定唯一键（与 preset-backend 保持同源格式）。
 */
export function buildAppearanceEntityKey(ctx) {
  if (!ctx || typeof ctx !== 'object') return '';
  if (ctx.groupId !== undefined && ctx.groupId !== null && String(ctx.groupId).trim() !== '') {
    return `group:${String(ctx.groupId).trim()}`;
  }
  const chid = ctx.characterId;
  if (chid !== undefined && chid !== null && chid !== '') {
    const idx = Number(chid);
    const ch = Array.isArray(ctx.characters) ? ctx.characters[idx] : null;
    const avatar = String(ch?.avatar || '').trim();
    if (avatar) return `char:${avatar}`;
    if (Number.isFinite(idx)) return `char:#${idx}`;
  }
  return '';
}

let cachedHostPowerUserMod = null;
let hostPowerUserModPromise = null;
let cachedHostThemeNames = [];
const cachedHostThemeObjects = new Map();

/**
 * 同步宿主主题目录缓存（供 TauriTavern 面板休眠摘除 `#user-settings-block` / `#themes` 时的完整列表与离线切主题兜底）。
 */
export function syncCachedHostThemeCatalog({ names = [], themesByName = null } = {}) {
  const seen = new Set();
  const nextNames = [];
  for (const raw of Array.isArray(names) ? names : []) {
    const clean = String(raw || '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    nextNames.push(clean);
  }
  if (themesByName instanceof Map) {
    for (const [k, obj] of themesByName.entries()) {
      const clean = String(k || obj?.name || '').trim();
      if (!clean) continue;
      if (obj && typeof obj === 'object') {
        cachedHostThemeObjects.set(clean, { ...obj, name: clean });
      }
      if (!seen.has(clean)) {
        seen.add(clean);
        nextNames.push(clean);
      }
    }
  }
  if (nextNames.length > 0) {
    cachedHostThemeNames = nextNames;
  }
}

export function removeCachedHostThemeName(themeName) {
  const clean = String(themeName || '').trim();
  if (!clean) return;
  cachedHostThemeNames = cachedHostThemeNames.filter(n => n !== clean);
  cachedHostThemeObjects.delete(clean);
}

export function resetCachedHostThemeRuntimeForTests() {
  cachedHostPowerUserMod = null;
  hostPowerUserModPromise = null;
  cachedHostThemeNames = [];
  cachedHostThemeObjects.clear();
  cachedHostBackgroundsMod = null;
  hostBackgroundsModPromise = null;
  cachedHostWindowBackdropMod = null;
  hostWindowBackdropModPromise = null;
}

/**
 * 预热酒馆 / TauriTavern 宿主 `scripts/power-user.js` 模块（获取 `applyGlobalTheme` 等官方入口，
 * 使 TauriTavern 开启面板休眠摘除 `#user-settings-block` 后仍可零 DOM 依赖切换主题）。
 */
export async function primeHostPowerUserModule({ doc = globalThis.document } = {}) {
  if (cachedHostPowerUserMod) return cachedHostPowerUserMod;
  const base = doc?.baseURI || globalThis.location?.href || '';
  if (!base || !/^(?:https?|tauri|capacitor|app):\/\//i.test(base)) return null;
  try {
    if (!hostPowerUserModPromise) {
      hostPowerUserModPromise = import(new URL('scripts/power-user.js', base).href)
        .then(mod => {
          if (
            mod &&
            (typeof mod.applyGlobalTheme === 'function' ||
              typeof mod.applyPowerUserSettings === 'function' ||
              typeof mod.getThemeObject === 'function')
          ) {
            cachedHostPowerUserMod = mod;
            return mod;
          }
          hostPowerUserModPromise = null;
          return null;
        })
        .catch(() => {
          hostPowerUserModPromise = null;
          return null;
        });
    }
    return await hostPowerUserModPromise;
  } catch {
    hostPowerUserModPromise = null;
    return null;
  }
}

/**
 * 同步读取酒馆 / TauriTavern 宿主内存 `themes[]` 名称清单（复用官方 `/theme` 斜杠指令枚举器，
 * 零网络、不依赖 `#themes` 是否挂载于 DOM，完美兼容 TT `top-settings-panel-parking` 面板休眠）。
 */
function readHostThemeNamesFromSlashCommand(ctx) {
  const cmd = ctx?.SlashCommandParser?.commands?.theme;
  const arg = Array.isArray(cmd?.unnamedArgumentList) ? cmd.unnamedArgumentList[0] : null;
  const provider = typeof arg?.enumProvider === 'function' ? arg.enumProvider : null;
  if (!provider) return [];
  try {
    const items = provider();
    if (!Array.isArray(items)) return [];
    const names = [];
    for (const item of items) {
      const raw =
        typeof item === 'string'
          ? item
          : typeof item?.value === 'string'
            ? item.value
            : typeof item?.name === 'string'
              ? item.name
              : '';
      const clean = raw.trim();
      if (clean) names.push(clean);
    }
    return names;
  } catch {
    return [];
  }
}

/**
 * 读取酒馆当前界面主题列表与当前生效主题名称。
 * 兼容 TauriTavern 面板休眠（`#user-settings-block` 关闭时 `#themes` 被摘离 DOM）：
 * 同步回退读取官方 `/theme` 内存枚举与目录缓存，确保主题列表不塌缩为仅剩当前 1 项。
 */
export function getHostThemeState({ getContext, doc = globalThis.document } = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const sel = doc?.getElementById?.('themes') || null;
  const themeNames = [];
  const seen = new Set();
  const pushName = raw => {
    const val = String(raw ?? '').trim();
    if (!val || seen.has(val)) return;
    seen.add(val);
    themeNames.push(val);
  };

  let domOptionCount = 0;
  if (sel) {
    const opts = sel.options ? [...sel.options] : [...(sel.children || [])];
    for (const opt of opts) {
      const val = String(opt?.value ?? opt?.textContent ?? '').trim();
      if (!val) continue;
      domOptionCount += 1;
      pushName(val);
    }
  }

  for (const name of readHostThemeNamesFromSlashCommand(ctx)) {
    pushName(name);
  }

  if (domOptionCount === 0) {
    for (const name of cachedHostThemeNames) {
      pushName(name);
    }
    for (const [name] of listSessionImportedThemes()) {
      pushName(name);
    }
  }

  let activeTheme = String(ctx?.powerUserSettings?.theme || '').trim();
  const selectTheme = sel ? String(sel.value || '').trim() : '';
  if (!activeTheme && selectTheme) {
    activeTheme = selectTheme;
  }
  if (activeTheme && !seen.has(activeTheme)) {
    themeNames.unshift(activeTheme);
  }

  return { activeTheme, selectTheme, themeNames };
}

let cachedHostSaveSettingsFn = null;
let hostSaveSettingsPromise = null;

/**
 * 立即落盘酒馆原生 `settings.json`（绕开 `saveSettingsDebounced` 约 2 秒防抖窗口），
 * 专门防止在 TauriTavern (TT) 等容易频繁刷新或挂起 WebView 的容器中，切完美化还没等满 2 秒就被刷新冲回旧主题。
 */
export async function flushHostSettingsNow({
  getContext,
  doc = globalThis.document,
  coreModule = null,
} = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  if (typeof coreModule?.saveSettings === 'function') {
    try {
      await Promise.resolve(coreModule.saveSettings());
      return true;
    } catch {
      // fall through
    }
  }
  if (typeof ctx?.saveSettings === 'function') {
    try {
      await Promise.resolve(ctx.saveSettings());
      return true;
    } catch {
      // fall through
    }
  }
  if (typeof cachedHostSaveSettingsFn === 'function') {
    try {
      await Promise.resolve(cachedHostSaveSettingsFn());
      return true;
    } catch {
      // fall through
    }
  }
  const base = doc?.baseURI || globalThis.location?.href || '';
  if (base && /^(?:https?|tauri|capacitor|app):\/\//i.test(base)) {
    try {
      if (!hostSaveSettingsPromise) {
        hostSaveSettingsPromise = import(new URL('script.js', base).href)
          .then(mod => (typeof mod?.saveSettings === 'function' ? mod.saveSettings : null))
          .catch(() => null);
      }
      const fn = await hostSaveSettingsPromise;
      if (typeof fn === 'function') {
        cachedHostSaveSettingsFn = fn;
        await Promise.resolve(fn());
        return true;
      }
    } catch {
      // ignore offline/unit-test import
    }
  }
  ctx?.saveSettingsDebounced?.();
  return false;
}

let lazyThemeSettleSeq = 0;

/**
 * 兼容 TauriTavern 2.51+ 新增的全局兜底字段 `power_user.theme_fallback`：
 * TT 在刷新（APP_READY）与进新卡/切聊（CHAT_CHANGED）时会以 `power_user.theme_fallback` 为准覆盖 `power_user.theme`。
 * 当第三方主题懒加载插件（如柏宝箱 `baibaitt`）或会话直出切换只更新了 `power_user.theme` 而漏更 `theme_fallback` 时，
 * 若宿主已存在 `theme_fallback` 字段则同步更新，彻底杜绝刷新后被弹回旧主题（仅在全局切换/未绑定态同步，单卡绑定不覆写全局兜底）。
 */
export function syncHostThemeFallbackIfPresent(ctx, themeName) {
  const pu = ctx?.powerUserSettings;
  const clean = String(themeName || '').trim();
  if (!pu || typeof pu !== 'object' || !clean) return false;
  if (!Object.prototype.hasOwnProperty.call(pu, 'theme_fallback')) return false;
  if (pu.theme_fallback === clean) return false;
  pu.theme_fallback = clean;
  return true;
}

/**
 * 当第三方主题懒加载优化插件（如《柏宝箱 / ST-BaiBai-Tools》）通过 `document` 捕获阶段监听
 * `#themes` 的 `change` 事件并 `event.preventDefault()` 接管异步拉取时，耐心等待其异步套用完成后
 * 再刷新伴侣外观与即时落盘 `settings.json`，避免提前把旧主题颜色与新主题名混写落盘。
 */
function scheduleLazyThemeSettlement({
  sel,
  ctx,
  targetTheme,
  getContext,
  doc,
  flush = true,
  updateFallback = true,
  onAsyncApplied = null,
  pollMs = 60,
  timeoutMs = 8000,
}) {
  const token = ++lazyThemeSettleSeq;
  const normalizedTarget = String(targetTheme || '').trim();
  const startedAt = Date.now();
  let sawBusy = Boolean(sel?.disabled);

  const finish = applied => {
    if (token !== lazyThemeSettleSeq) return;
    if (applied && updateFallback) {
      const settledName = String(ctx?.powerUserSettings?.theme || normalizedTarget).trim();
      syncHostThemeFallbackIfPresent(ctx, settledName);
    }
    try {
      if (typeof onAsyncApplied === 'function') {
        onAsyncApplied({ themeName: normalizedTarget, applied });
      }
    } catch {
      // ignore callback error
    }
    if (flush && applied) {
      void flushHostSettingsNow({ getContext, doc });
    }
  };

  const poll = () => {
    if (token !== lazyThemeSettleSeq) return;
    const isBusy = Boolean(sel?.disabled);
    if (isBusy) sawBusy = true;
    const activeNow = String(ctx?.powerUserSettings?.theme || '').trim();
    const matched = Boolean(normalizedTarget && activeNow === normalizedTarget);

    if (matched && !isBusy) {
      finish(true);
      return;
    }
    if (sawBusy && !isBusy) {
      // 懒加载已结束且解除禁用（可能成功或回滚），再给一次微任务缓冲确认最终值
      setTimeout(() => {
        if (token !== lazyThemeSettleSeq) return;
        const settledTheme = String(ctx?.powerUserSettings?.theme || '').trim();
        finish(Boolean(normalizedTarget && settledTheme === normalizedTarget));
      }, 20);
      return;
    }
    if (Date.now() - startedAt >= timeoutMs) {
      finish(matched);
      return;
    }
    setTimeout(poll, pollMs);
  };

  setTimeout(poll, pollMs);
}

/**
 * 通过酒馆原生 `#themes` 下拉与原生/jQuery 事件安全切换已保存的界面美化主题：
 * - 保留 `<option>` 原始未裁剪的 `value`（避免带前后空格的主题名被 `.trim()` 截断导致 jQuery `.val()` 失配静默不切）；
 * - 在真实浏览器 `<select>` 上派发原生 `Event('change', { bubbles: true, cancelable: true })`，与酒馆原生下拉框点击行为 100% 等价，
 *   可同时触发酒馆 jQuery `$('#themes').on('change')`、TauriTavern 原生监听，以及《柏宝箱 / ST-BaiBai-Tools》的美化主题懒加载捕获拦截；
 * - 派发前不提前改写 `power_user.theme`，保留真实旧主题名供懒加载快照缓存；若被懒加载异步接管（`defaultPrevented`），
 *   等待其异步应用完成后再回调刷新并即时落盘；常规同步切换则立即调用 `flushHostSettingsNow()` 同步落盘 `settings.json`。
 */
export function selectHostThemeByName(
  targetThemeName,
  {
    getContext,
    doc = globalThis.document,
    force = false,
    flush = true,
    updateFallback = true,
    onAsyncApplied = null,
    lazyPollMs = 60,
    lazyTimeoutMs = 8000,
    powerUserMod = null,
  } = {},
) {
  const rawTarget = String(targetThemeName ?? '');
  const target = rawTarget.trim();
  if (!target) return { ok: false, skipped: true, reason: 'empty_target' };

  const ctx = typeof getContext === 'function' ? getContext() : null;
  const hostState = getHostThemeState({ getContext, doc });
  const selectAligned = !hostState.selectTheme || hostState.selectTheme === target;
  if (!force && hostState.activeTheme === target && selectAligned) {
    if (updateFallback && syncHostThemeFallbackIfPresent(ctx, target)) {
      ctx?.saveSettingsDebounced?.();
      if (flush) {
        void flushHostSettingsNow({ getContext, doc });
      }
    }
    return { ok: true, skipped: true, themeName: target };
  }

  const sel = doc?.getElementById?.('themes') || null;
  if (!sel) {
    // 兼容 TauriTavern 面板休眠（top-settings-panel-parking.js）：
    // `#user-settings-block` 关闭时 `#themes` 被摘离 DOM，绕过 DOM 直接走宿主内存接口完成切换。
    const sessionObj = getSessionImportedTheme(target);
    if (sessionObj) {
      lazyThemeSettleSeq += 1;
      if (ctx?.powerUserSettings && typeof ctx.powerUserSettings === 'object') {
        const { name: _ignoredName, ...restFields } = sessionObj;
        Object.assign(ctx.powerUserSettings, restFields, { theme: target });
        if (updateFallback) {
          syncHostThemeFallbackIfPresent(ctx, target);
        }
      }
      applySmartThemeVarsImmediate(doc, sessionObj);
      void applySessionThemeObjectToHost(sessionObj, target, {
        getContext,
        doc,
        registerInHostMemory: true,
      }).then(() => {
        if (flush) void flushHostSettingsNow({ getContext, doc });
        onAsyncApplied?.({ themeName: target, applied: true });
      });
      return {
        ok: true,
        skipped: false,
        asyncPending: false,
        directSessionApplied: true,
        themeName: target,
      };
    }

    const pu = ctx?.powerUserSettings;
    const hasFallbackProp = Boolean(
      pu && typeof pu === 'object' && Object.prototype.hasOwnProperty.call(pu, 'theme_fallback'),
    );
    const prevFallback = hasFallbackProp ? pu.theme_fallback : undefined;
    const slashNames = readHostThemeNamesFromSlashCommand(ctx);
    const exactSlashMatch =
      slashNames.find(n => n === rawTarget) || slashNames.find(n => n === target) || '';

    // 1) 优先调用 TauriTavern `scripts/power-user.js` 导出的精确 `applyGlobalTheme(name)`
    const livePuMod = powerUserMod || cachedHostPowerUserMod;
    if (typeof livePuMod?.applyGlobalTheme === 'function') {
      try {
        livePuMod.applyGlobalTheme(exactSlashMatch || target);
        const appliedName = String(
          ctx?.powerUserSettings?.theme || livePuMod?.power_user?.theme || '',
        ).trim();
        if (!updateFallback && hasFallbackProp) {
          pu.theme_fallback = prevFallback;
        }
        if (appliedName === (exactSlashMatch || target)) {
          lazyThemeSettleSeq += 1;
          ctx?.saveSettingsDebounced?.();
          if (flush) void flushHostSettingsNow({ getContext, doc });
          return {
            ok: true,
            skipped: false,
            asyncPending: false,
            directHostApplied: true,
            method: 'host_apply_global_theme',
            themeName: appliedName,
          };
        }
      } catch (err) {
        if (!updateFallback && hasFallbackProp) {
          pu.theme_fallback = prevFallback;
        }
        if (/theme not found/i.test(String(err?.message || ''))) {
          return { ok: false, skipped: false, reason: 'theme_not_found' };
        }
      }
    }

    // 2) 回退调用酒馆 / TT 官方 `/theme` 斜杠指令回调（`setThemeCallback` 同步执行 `selectTheme` 无需 DOM）
    const slashThemeCmd = ctx?.SlashCommandParser?.commands?.theme;
    if (typeof slashThemeCmd?.callback === 'function' && slashNames.length > 0) {
      if (!exactSlashMatch) {
        return { ok: false, skipped: false, reason: 'theme_not_found' };
      }
      try {
        void Promise.resolve(slashThemeCmd.callback({}, exactSlashMatch)).catch(() => {});
        if (!updateFallback && hasFallbackProp) {
          pu.theme_fallback = prevFallback;
        } else if (updateFallback) {
          syncHostThemeFallbackIfPresent(ctx, exactSlashMatch);
        }
        const activeAfter = String(ctx?.powerUserSettings?.theme || '').trim();
        if (!activeAfter || activeAfter === exactSlashMatch) {
          lazyThemeSettleSeq += 1;
          ctx?.saveSettingsDebounced?.();
          if (flush) void flushHostSettingsNow({ getContext, doc });
          return {
            ok: true,
            skipped: false,
            asyncPending: false,
            directHostApplied: true,
            method: 'host_slash_theme',
            themeName: exactSlashMatch,
          };
        }
      } catch {
        if (!updateFallback && hasFallbackProp) {
          pu.theme_fallback = prevFallback;
        }
      }
    }

    // 3) 兜底使用目录缓存中已拉取的完整主题对象直接应用 SmartTheme 变量与 custom_css
    const cachedObj = cachedHostThemeObjects.get(target);
    if (cachedObj) {
      lazyThemeSettleSeq += 1;
      if (pu && typeof pu === 'object') {
        const { name: _ignoredName, ...restFields } = cachedObj;
        Object.assign(pu, restFields, { theme: target });
        if (updateFallback) {
          syncHostThemeFallbackIfPresent(ctx, target);
        }
      }
      applySmartThemeVarsImmediate(doc, cachedObj);
      void applySessionThemeObjectToHost(cachedObj, target, {
        getContext,
        doc,
        powerUserModule: livePuMod || null,
        registerInHostMemory: false,
      }).then(() => {
        if (flush) void flushHostSettingsNow({ getContext, doc });
        onAsyncApplied?.({ themeName: target, applied: true });
      });
      return {
        ok: true,
        skipped: false,
        asyncPending: false,
        directHostApplied: true,
        method: 'cached_theme_object',
        themeName: target,
      };
    }

    void primeHostPowerUserModule({ doc });
    return { ok: false, skipped: false, reason: 'no_theme_select', retryNeeded: true };
  }

  const opts = sel.options ? [...sel.options] : [...(sel.children || [])];
  if (opts.length === 0) {
    return { ok: false, skipped: false, reason: 'themes_not_ready', retryNeeded: true };
  }

  const matched =
    opts.find(o => String(o?.value ?? '') === rawTarget || String(o?.textContent ?? '') === rawTarget) ||
    opts.find(
      o => String(o?.value ?? '').trim() === target || String(o?.textContent ?? '').trim() === target,
    );
  if (!matched) {
    return { ok: false, skipped: false, reason: 'theme_not_found' };
  }

  const hasExplicitVal = matched.value !== undefined && matched.value !== null && String(matched.value) !== '';
  const rawVal = hasExplicitVal ? String(matched.value) : String(matched.textContent ?? rawTarget);
  for (const opt of opts) {
    if ('selected' in opt) opt.selected = opt === matched;
  }
  sel.value = rawVal;

  const finalThemeName = rawVal.trim() || target;

  // 若目标主题是本会话批量导入/新建但尚未注册进宿主 power-user.js 私有 themes[] 的主题：
  // 直接同步应用全部 SmartTheme 变量与 custom_css，并异步完成 applyPowerUserSettings + 内存注册，避免切了没反应
  const pendingSessionTheme = !isSessionThemeRegisteredInHost(finalThemeName)
    ? getSessionImportedTheme(finalThemeName)
    : null;
  if (pendingSessionTheme) {
    lazyThemeSettleSeq += 1;
    if (ctx?.powerUserSettings && typeof ctx.powerUserSettings === 'object') {
      const { name: _ignoredName, ...restFields } = pendingSessionTheme;
      Object.assign(ctx.powerUserSettings, restFields, { theme: finalThemeName });
      if (updateFallback) {
        syncHostThemeFallbackIfPresent(ctx, finalThemeName);
      }
    }
    applySmartThemeVarsImmediate(doc, pendingSessionTheme);
    void applySessionThemeObjectToHost(pendingSessionTheme, finalThemeName, {
      getContext,
      doc,
      registerInHostMemory: true,
    }).then(() => {
      if (flush) {
        void flushHostSettingsNow({ getContext, doc });
      }
      onAsyncApplied?.();
    });
    return {
      ok: true,
      skipped: false,
      asyncPending: false,
      directSessionApplied: true,
      themeName: finalThemeName,
    };
  }

  const isNativeBrowserSelect =
    typeof globalThis.HTMLSelectElement === 'function' && sel instanceof globalThis.HTMLSelectElement;
  const jq = globalThis.jQuery || globalThis.$ || null;
  let dispatched = false;
  let interceptedAsync = false;

  if (isNativeBrowserSelect && typeof sel.dispatchEvent === 'function' && typeof globalThis.Event === 'function') {
    try {
      const changeEvt = new globalThis.Event('change', { bubbles: true, cancelable: true });
      sel.dispatchEvent(changeEvt);
      dispatched = true;
      interceptedAsync = Boolean(changeEvt.defaultPrevented);
    } catch {
      dispatched = false;
    }
  }

  if (!dispatched && typeof jq === 'function') {
    try {
      const $sel = jq(sel);
      if (hasExplicitVal) {
        $sel.val(rawVal);
      }
      if ('selected' in matched) {
        matched.selected = true;
      }
      $sel.trigger('change');
      dispatched = true;
    } catch {
      dispatched = false;
    }
  }
  if (!dispatched && typeof sel.dispatchEvent === 'function') {
    try {
      const evt =
        typeof globalThis.Event === 'function'
          ? new globalThis.Event('change', { bubbles: true, cancelable: true })
          : {
              type: 'change',
              target: sel,
              defaultPrevented: false,
              preventDefault() {
                this.defaultPrevented = true;
              },
            };
      sel.dispatchEvent(evt);
      interceptedAsync = Boolean(evt.defaultPrevented);
    } catch {
      // ignore synthetic event error
    }
  }

  if (interceptedAsync) {
    scheduleLazyThemeSettlement({
      sel,
      ctx,
      targetTheme: finalThemeName,
      getContext,
      doc,
      flush,
      updateFallback,
      onAsyncApplied,
      pollMs: lazyPollMs,
      timeoutMs: lazyTimeoutMs,
    });
    return { ok: true, skipped: false, asyncPending: true, themeName: finalThemeName };
  }

  // 常规同步切换：兜底同步 powerUserSettings.theme（兼容离线单测/无宿主监听场景）并立即落盘
  lazyThemeSettleSeq += 1;
  if (ctx?.powerUserSettings && typeof ctx.powerUserSettings === 'object') {
    ctx.powerUserSettings.theme = rawVal;
    if (updateFallback) {
      syncHostThemeFallbackIfPresent(ctx, rawVal);
    }
  }

  ctx?.saveSettingsDebounced?.();
  if (flush) {
    void flushHostSettingsNow({ getContext, doc });
  }
  return { ok: true, skipped: false, asyncPending: false, themeName: finalThemeName };
}

/**
 * 玩家在「美化管理」或「Aa 排版抽屉」手动切换全局美化后同步记录为新的全局默认主题：
 * 若当前所在角色卡没有单独绑定主题（或正位于首页），同步刷新 `appearanceStudio.defaultTheme`、
 * 清理残留的 `activeBoundKey` 幽灵态并立即落盘，避免下次刷新或切卡时把玩家弹回旧美化。
 */
export function recordManualGlobalThemeSwitch({
  getContext,
  store,
  themeName,
  baselineTracker = null,
  doc = globalThis.document,
} = {}) {
  const cleanTheme = String(themeName || '').trim();
  if (!cleanTheme || !store?.get) return false;
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const current = store.get();
  const studio = normalizeAppearanceStudio(current?.appearanceStudio);
  const inChat = hasActiveChatSelection(ctx);
  const entityKey = inChat ? buildAppearanceEntityKey(ctx) : '';
  const binding = entityKey ? studio.charBindings[entityKey] || null : null;

  // 若当前角色卡本身已绑定专属主题，尊重单卡绑定不覆盖全局默认；否则视为玩家主动更换全局默认美化
  if (binding?.theme) {
    void flushHostSettingsNow({ getContext, doc });
    return false;
  }

  const nextActiveBoundKey = binding ? entityKey : '';
  const changed =
    studio.defaultTheme !== cleanTheme || studio.activeBoundKey !== nextActiveBoundKey;
  if (changed) {
    store.update(
      {
        appearanceStudio: normalizeAppearanceStudio({
          ...studio,
          defaultTheme: cleanTheme,
          activeBoundKey: nextActiveBoundKey,
        }),
      },
      { silent: true },
    );
  }
  syncHostThemeFallbackIfPresent(ctx, cleanTheme);
  baselineTracker?.capture?.({ themeName: cleanTheme });
  void flushHostSettingsNow({ getContext, doc });
  return changed;
}

/**
 * 读取指定角色/群聊当前已保存的专属美化绑定（未绑定返回 null）。
 */
export function getAppearanceBindingForEntity(appearanceStudio, ctx) {
  const key = buildAppearanceEntityKey(ctx);
  if (!key) return null;
  const studio = normalizeAppearanceStudio(appearanceStudio);
  return studio.charBindings[key] || null;
}

/**
 * 会话内未绑定基准捕获器：
 * 记录进入未绑定角色卡时的原始全局主题与 Aa 排版，这样用户在卡里调完主题和字体再点「绑当前美化」时，
 * 系统能把调之前原本的全局默认稳稳留作基准，切走后自动还原！
 */
export function createAppearanceBaselineTracker() {
  let theme = '';
  let vibe = null;
  let entityKey = '';

  return {
    capture({ themeName = '', vibeSnapshot = null, key = '' } = {}) {
      theme = String(themeName || '').trim();
      vibe = vibeSnapshot ? normalizeVibeSnapshot(vibeSnapshot, { omitLargeDataUrl: true }) : null;
      entityKey = String(key || '').trim();
    },
    get() {
      return { theme, vibe, entityKey };
    },
    clear() {
      theme = '';
      vibe = null;
      entityKey = '';
    },
  };
}

/**
 * 为当前角色/群聊绑定专属美化（支持双绑「酒馆主题 + Aa 排版」、仅绑主题、或仅绑 Aa 排版）。
 */
export function bindCurrentAppearanceToEntity({
  getContext,
  store,
  doc = globalThis.document,
  baselineTracker = null,
  includeTheme = true,
  includeVibe = true,
  explicitTheme = null,
} = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const key = buildAppearanceEntityKey(ctx);
  if (!key || !store) {
    return { ok: false, reason: 'no_active_entity' };
  }

  const currentSettings = store.get();
  const studio = normalizeAppearanceStudio(currentSettings.appearanceStudio);
  const hostState = getHostThemeState({ getContext, doc });
  const chosenTheme =
    includeTheme
      ? String(explicitTheme !== null && explicitTheme !== undefined ? explicitTheme : hostState.activeTheme).trim()
      : '';
  const chosenVibe = includeVibe
    ? normalizeVibeSnapshot(currentSettings.vibe, { omitLargeDataUrl: true })
    : null;

  if (!chosenTheme && !chosenVibe) {
    return { ok: false, reason: 'empty_binding' };
  }

  const nextBindings = { ...studio.charBindings, [key]: { theme: chosenTheme, vibe: chosenVibe } };
  const prevBinding = studio.activeBoundKey ? studio.charBindings[studio.activeBoundKey] || null : null;
  let nextDefaultTheme = studio.defaultTheme;
  let nextDefaultVibe = studio.defaultVibe;

  // 若此前尚未被某张卡覆写对应维度，顺手锁存切卡前的真实全局默认外观作为回退基准
  const base = baselineTracker?.get?.() || {};
  if (!studio.activeBoundKey || !prevBinding?.theme) {
    nextDefaultTheme = base.theme || hostState.activeTheme || studio.defaultTheme || '';
  }
  if (!studio.activeBoundKey || !prevBinding?.vibe) {
    nextDefaultVibe = base.vibe
      ? normalizeVibeSnapshot(base.vibe, { omitLargeDataUrl: true })
      : normalizeVibeSnapshot(currentSettings.vibe, { omitLargeDataUrl: true });
  }

  const nextStudio = normalizeAppearanceStudio({
    ...studio,
    defaultTheme: nextDefaultTheme,
    defaultVibe: nextDefaultVibe,
    activeBoundKey: key,
    charBindings: nextBindings,
  });
  store.update({ appearanceStudio: nextStudio }, { silent: true });

  let themeSwitchRes = null;
  let companionSyncRes = null;
  if (chosenTheme && chosenTheme !== hostState.activeTheme) {
    themeSwitchRes = selectHostThemeByName(chosenTheme, { getContext, doc });
  }
  if (chosenTheme) {
    companionSyncRes = syncThemeCompanionsForActiveTheme({
      getContext,
      store,
      doc,
      activeThemeOverride: chosenTheme,
    });
  }

  return {
    ok: true,
    entityKey: key,
    binding: nextStudio.charBindings[key],
    themeSwitchRes,
    companionSyncRes,
  };
}

/**
 * 单独修改当前角色的「专属酒馆主题」绑定（供角色档案页下拉框直接切选或解绑主题，保留其已绑的 Aa 排版）。
 */
export function setBoundThemeForEntity({
  getContext,
  store,
  doc = globalThis.document,
  baselineTracker = null,
  themeName = '',
} = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const key = buildAppearanceEntityKey(ctx);
  if (!key || !store) {
    return { ok: false, reason: 'no_active_entity' };
  }

  const currentSettings = store.get();
  const studio = normalizeAppearanceStudio(currentSettings.appearanceStudio);
  const existing = studio.charBindings[key] || { theme: '', vibe: null };
  const cleanTheme = String(themeName || '').trim();

  // 如果清空主题且该卡也没绑 Aa 排版 -> 等同于完整解绑并恢复默认主题
  if (!cleanTheme && !existing.vibe) {
    return unbindAppearanceForEntity({ getContext, store, doc, baselineTracker });
  }

  const hostState = getHostThemeState({ getContext, doc });
  const prevBinding = studio.activeBoundKey ? studio.charBindings[studio.activeBoundKey] || null : null;
  let nextDefaultTheme = studio.defaultTheme;
  let nextDefaultVibe = studio.defaultVibe;
  const base = baselineTracker?.get?.() || {};
  if (!studio.activeBoundKey || !prevBinding?.theme) {
    nextDefaultTheme = base.theme || hostState.activeTheme || studio.defaultTheme || '';
  }
  if (!studio.activeBoundKey || !prevBinding?.vibe) {
    nextDefaultVibe = base.vibe
      ? normalizeVibeSnapshot(base.vibe, { omitLargeDataUrl: true })
      : normalizeVibeSnapshot(currentSettings.vibe, { omitLargeDataUrl: true });
  }

  const nextBindings = {
    ...studio.charBindings,
    [key]: { theme: cleanTheme, vibe: existing.vibe || null },
  };
  const nextStudio = normalizeAppearanceStudio({
    ...studio,
    defaultTheme: nextDefaultTheme,
    defaultVibe: nextDefaultVibe,
    activeBoundKey: key,
    charBindings: nextBindings,
  });
  store.update({ appearanceStudio: nextStudio }, { silent: true });

  const targetThemeToApply = cleanTheme || nextStudio.defaultTheme || '';
  let themeSwitchRes = null;
  let companionSyncRes = null;
  if (targetThemeToApply) {
    themeSwitchRes = selectHostThemeByName(targetThemeToApply, { getContext, doc });
    companionSyncRes = syncThemeCompanionsForActiveTheme({
      getContext,
      store,
      doc,
      activeThemeOverride: targetThemeToApply,
    });
  }

  return {
    ok: true,
    entityKey: key,
    binding: nextStudio.charBindings[key] || null,
    themeSwitchRes,
    companionSyncRes,
  };
}

/**
 * 解除当前角色/群聊的专属美化绑定，并立即恢复全局默认主题与全局默认 Aa 排版。
 */
export function unbindAppearanceForEntity({
  getContext,
  store,
  doc = globalThis.document,
  baselineTracker = null,
} = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const key = buildAppearanceEntityKey(ctx);
  if (!key || !store) {
    return { ok: false, reason: 'no_active_entity' };
  }

  const currentSettings = store.get();
  const studio = normalizeAppearanceStudio(currentSettings.appearanceStudio);
  const prevBinding = studio.charBindings[key] || null;
  const nextBindings = { ...studio.charBindings };
  delete nextBindings[key];

  const wasActiveHere = studio.activeBoundKey === key;
  const nextStudio = normalizeAppearanceStudio({
    ...studio,
    defaultTheme: studio.defaultTheme,
    defaultVibe: studio.defaultVibe,
    activeBoundKey: wasActiveHere ? '' : studio.activeBoundKey,
    charBindings: nextBindings,
  });

  const patch = { appearanceStudio: nextStudio };
  if (wasActiveHere && prevBinding?.vibe && studio.defaultVibe) {
    patch.vibe = normalizeVibeSnapshot(studio.defaultVibe);
  }
  store.update(patch);

  let restoredTheme = '';
  let companionSyncRes = null;
  if (wasActiveHere && prevBinding?.theme && studio.defaultTheme) {
    const res = selectHostThemeByName(studio.defaultTheme, { getContext, doc });
    if (res.ok) restoredTheme = studio.defaultTheme;
    companionSyncRes = syncThemeCompanionsForActiveTheme({
      getContext,
      store,
      doc,
      activeThemeOverride: studio.defaultTheme,
    });
  }

  if (wasActiveHere) {
    const latestHost = getHostThemeState({ getContext, doc });
    baselineTracker?.capture?.({
      themeName: latestHost.activeTheme,
      vibeSnapshot: store.get().vibe,
      key,
    });
  }

  return {
    ok: true,
    entityKey: key,
    restoredTheme,
    restoredVibe: Boolean(wasActiveHere && prevBinding?.vibe && studio.defaultVibe),
    companionSyncRes,
  };
}

/**
 * 在当前角色卡内一键强制切回该卡已绑定的专属主题与 Aa 排版（适合卡内临时试看别的主题后一键还原）。
 */
export function reapplyBoundAppearanceForEntity({
  getContext,
  store,
  doc = globalThis.document,
} = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const key = buildAppearanceEntityKey(ctx);
  if (!key || !store) {
    return { ok: false, reason: 'no_active_entity' };
  }

  const current = store.get();
  const studio = normalizeAppearanceStudio(current.appearanceStudio);
  const binding = studio.charBindings[key] || null;
  if (!binding || (!binding.theme && !binding.vibe)) {
    return { ok: false, reason: 'not_bound' };
  }

  let themeSwitchRes = null;
  let companionSyncRes = null;
  if (binding.theme) {
    themeSwitchRes = selectHostThemeByName(binding.theme, { getContext, doc, force: true });
    companionSyncRes = syncThemeCompanionsForActiveTheme({
      getContext,
      store,
      doc,
      activeThemeOverride: binding.theme,
    });
  }

  const nextStudio = normalizeAppearanceStudio({
    ...studio,
    defaultTheme: studio.defaultTheme,
    defaultVibe: studio.defaultVibe,
    activeBoundKey: key,
    charBindings: studio.charBindings,
  });

  const patch = { appearanceStudio: nextStudio };
  let vibeApplied = false;
  if (binding.vibe) {
    patch.vibe = normalizeVibeSnapshot(binding.vibe);
    vibeApplied = true;
  }
  store.update(patch, { silent: !vibeApplied });

  const themeOk = !binding.theme || Boolean(themeSwitchRes?.ok);
  return {
    ok: themeOk || vibeApplied,
    entityKey: key,
    themeName: binding.theme || '',
    themeSwitchRes,
    companionSyncRes,
    themeMissing: themeSwitchRes?.reason === 'theme_not_found',
    vibeApplied,
  };
}

/**
 * 当用户正停留在已绑定专属 Aa 排版的角色卡里微调滑块或配色时，
 * 静默同步写入该卡专属快照，确保下次切回来仍保持微调后的效果且绝不污染全局默认 Aa。
 */
export function syncBoundVibeEditIfActive({ getContext, store } = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const key = buildAppearanceEntityKey(ctx);
  if (!key || !store) return false;

  const current = store.get();
  const studio = normalizeAppearanceStudio(current.appearanceStudio);
  if (studio.activeBoundKey !== key) return false;
  const binding = studio.charBindings[key];
  if (!binding) return false;

  const snap = normalizeVibeSnapshot(current.vibe, { omitLargeDataUrl: true });
  // 若该卡绑定了专属 Aa，则仅更新卡内快照（不污染全局默认）；若仅绑了酒馆主题，则顺手刷新全局默认 Aa
  const nextStudio = normalizeAppearanceStudio(
    binding.vibe
      ? {
          ...studio,
          charBindings: {
            ...studio.charBindings,
            [key]: {
              theme: binding.theme,
              vibe: snap,
            },
          },
        }
      : {
          ...studio,
          defaultVibe: snap,
        },
  );
  store.update({ appearanceStudio: nextStudio }, { silent: true });
  return true;
}

/**
 * 切卡 / 启动自动同步角色专属美化协调器（幂等执行）：
 * - 切入已绑定卡：先安全锁存未绑定时的全局默认外观，再自动应用该卡绑定的酒馆主题与 Aa 排版；
 * - 切入未绑定卡或退回首页：若此前处于绑定卡覆写态，自动无感还原回全局默认主题与全局默认 Aa 排版。
 */
export function syncAppearanceForActiveChat({
  getContext,
  store,
  doc = globalThis.document,
  baselineTracker = null,
  onApplied = null,
} = {}) {
  const current = store?.get?.();
  if (!current?.shellEnabled) {
    return { changed: false, reason: 'disabled' };
  }

  const ctx = typeof getContext === 'function' ? getContext() : null;
  const studio = normalizeAppearanceStudio(current.appearanceStudio);
  const inChat = hasActiveChatSelection(ctx);
  const entityKey = inChat ? buildAppearanceEntityKey(ctx) : '';
  const binding = entityKey ? studio.charBindings[entityKey] || null : null;
  const prevBinding = studio.activeBoundKey ? studio.charBindings[studio.activeBoundKey] || null : null;
  const hostState = getHostThemeState({ getContext, doc });

  // 场景 A：切到了已绑定专属美化的角色/群聊
  if (binding) {
    let nextDefaultTheme = studio.defaultTheme;
    let nextDefaultVibe = studio.defaultVibe;
    if (!studio.activeBoundKey || !prevBinding?.theme) {
      nextDefaultTheme = hostState.activeTheme || studio.defaultTheme || '';
    }
    if (!studio.activeBoundKey || !prevBinding?.vibe) {
      nextDefaultVibe = normalizeVibeSnapshot(current.vibe, { omitLargeDataUrl: true });
    }

    const desiredTheme = binding.theme || (prevBinding?.theme ? nextDefaultTheme : '');
    let themeChanged = false;
    let themeMissing = false;
    let retryNeeded = false;
    const selectDrifted = Boolean(desiredTheme && hostState.selectTheme && hostState.selectTheme !== desiredTheme);
    if (desiredTheme && (desiredTheme !== hostState.activeTheme || selectDrifted)) {
      const res = selectHostThemeByName(desiredTheme, {
        getContext,
        doc,
        force: selectDrifted,
        updateFallback: false,
      });
      if (res.ok && !res.skipped) themeChanged = true;
      else if (res.reason === 'theme_not_found') themeMissing = true;
      else if (res.retryNeeded) retryNeeded = true;
    }

    const desiredVibe = binding.vibe
      ? normalizeVibeSnapshot(binding.vibe)
      : prevBinding?.vibe && nextDefaultVibe
        ? normalizeVibeSnapshot(nextDefaultVibe)
        : null;

    const nextStudio = normalizeAppearanceStudio({
      ...studio,
      defaultTheme: nextDefaultTheme,
      defaultVibe: nextDefaultVibe,
      activeBoundKey: entityKey,
      charBindings: studio.charBindings,
    });

    const patch = { appearanceStudio: nextStudio };
    let vibeChanged = false;
    if (desiredVibe && JSON.stringify(desiredVibe) !== JSON.stringify(current.vibe)) {
      patch.vibe = desiredVibe;
      vibeChanged = true;
    }
    store.update(patch, { silent: !vibeChanged });

    const effectiveTheme = desiredTheme || hostState.activeTheme;
    const companionSyncRes = effectiveTheme
      ? syncThemeCompanionsForActiveTheme({
          getContext,
          store,
          doc,
          activeThemeOverride: effectiveTheme,
        })
      : null;

    const changed = Boolean(themeChanged || vibeChanged || studio.activeBoundKey !== entityKey);
    if (changed) {
      onApplied?.({
        mode: 'bound',
        entityKey,
        themeName: desiredTheme,
        themeChanged,
        themeMissing,
        retryNeeded,
        vibeChanged,
        companionSyncRes,
      });
    }
    return {
      changed,
      mode: 'bound',
      entityKey,
      themeName: desiredTheme,
      themeChanged,
      themeMissing,
      retryNeeded,
      vibeChanged,
      companionSyncRes,
    };
  }

  // 场景 B：切回未绑定角色卡或退回首页，且此前正处于某张绑定卡的外观覆写态 -> 无缝还原全局默认
  if (studio.activeBoundKey) {
    const shouldRestoreTheme = Boolean(!prevBinding || prevBinding.theme);
    const shouldRestoreVibe = Boolean(!prevBinding || prevBinding.vibe);
    let themeChanged = false;
    if (shouldRestoreTheme && studio.defaultTheme && studio.defaultTheme !== hostState.activeTheme) {
      const res = selectHostThemeByName(studio.defaultTheme, { getContext, doc });
      if (res.ok && !res.skipped) themeChanged = true;
    }

    const nextStudio = normalizeAppearanceStudio({
      ...studio,
      defaultTheme: studio.defaultTheme,
      defaultVibe: studio.defaultVibe,
      activeBoundKey: '',
      charBindings: studio.charBindings,
    });

    const patch = { appearanceStudio: nextStudio };
    let vibeChanged = false;
    if (shouldRestoreVibe && studio.defaultVibe && JSON.stringify(studio.defaultVibe) !== JSON.stringify(current.vibe)) {
      patch.vibe = normalizeVibeSnapshot(studio.defaultVibe);
      vibeChanged = true;
    }
    store.update(patch, { silent: !vibeChanged });

    const latestHost = getHostThemeState({ getContext, doc });
    const restoredThemeName = shouldRestoreTheme ? studio.defaultTheme || latestHost.activeTheme : latestHost.activeTheme;
    const companionSyncRes = restoredThemeName
      ? syncThemeCompanionsForActiveTheme({
          getContext,
          store,
          doc,
          activeThemeOverride: restoredThemeName,
        })
      : null;

    baselineTracker?.capture?.({
      themeName: latestHost.activeTheme,
      vibeSnapshot: store.get().vibe,
      key: entityKey,
    });

    onApplied?.({
      mode: 'restored',
      entityKey,
      themeName: restoredThemeName,
      themeChanged,
      vibeChanged,
      companionSyncRes,
    });
    return {
      changed: true,
      mode: 'restored',
      entityKey,
      themeName: restoredThemeName,
      themeChanged,
      vibeChanged,
      companionSyncRes,
    };
  }

  // 场景 C：普通未绑定态 -> 更新基准捕获器，留作用户后续点「绑当前美化」前的默认外观
  baselineTracker?.capture?.({
    themeName: hostState.activeTheme,
    vibeSnapshot: current.vibe,
    key: entityKey,
  });
  return { changed: false, mode: 'unbound', entityKey };
}

/**
 * 创建切卡美化同步防抖调度器（最新序号优先，杜绝极速连切多卡主题乱闪）。
 */
export function createActiveChatAppearanceSyncScheduler({
  runSync,
  isEnabled = () => true,
  setTimer = globalThis.setTimeout?.bind(globalThis) || setTimeout,
  clearTimer = globalThis.clearTimeout?.bind(globalThis) || clearTimeout,
} = {}) {
  let timerId = 0;
  let latestSeq = 0;

  function cancel() {
    latestSeq += 1;
    if (timerId) {
      clearTimer(timerId);
      timerId = 0;
    }
  }

  function schedule(delayMs = 45) {
    if (!isEnabled()) return;
    latestSeq += 1;
    const seq = latestSeq;
    if (timerId) {
      clearTimer(timerId);
      timerId = 0;
    }
    timerId = setTimer(() => {
      timerId = 0;
      if (!isEnabled() || seq !== latestSeq) return;
      try {
        runSync?.({ isCurrent: () => seq === latestSeq });
      } catch {
        // ignore transient sync error
      }
    }, Math.max(0, Number(delayMs) || 0));
  }

  return { schedule, cancel };
}

// =============================================================================
// 主题分组、收藏与「美化联动配套脚本 / 全局正则」自动开关引擎 (v0.9.89)
// =============================================================================

let pendingCompanionRegexReloadTimer = 0;

function makeThemeGroupId(existingIds = new Set()) {
  const base = `tg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  if (!existingIds.has(base)) return base;
  let n = 2;
  while (existingIds.has(`${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}

export function createThemeGroup(appearanceStudio, rawName) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const name = String(rawName || '').trim().slice(0, 60);
  if (!name) {
    return { ok: false, reason: 'empty_name', appearanceStudio: studio };
  }
  if (studio.themeGroups.length >= MAX_THEME_GROUPS) {
    return { ok: false, reason: 'max_groups', appearanceStudio: studio };
  }
  const lower = name.toLowerCase();
  if (studio.themeGroups.some(g => g.name.toLowerCase() === lower)) {
    return { ok: false, reason: 'duplicate_name', appearanceStudio: studio };
  }
  const existingIds = new Set(studio.themeGroups.map(g => g.id));
  const group = { id: makeThemeGroupId(existingIds), name, themes: [] };
  const nextStudio = normalizeAppearanceStudio({
    ...studio,
    themeGroups: [...studio.themeGroups, group],
  });
  return { ok: true, group, appearanceStudio: nextStudio };
}

export function renameThemeGroup(appearanceStudio, groupId, rawName) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const id = String(groupId || '').trim();
  const name = String(rawName || '').trim().slice(0, 60);
  if (!id || !name) {
    return { ok: false, reason: 'empty_name', appearanceStudio: studio };
  }
  const idx = studio.themeGroups.findIndex(g => g.id === id);
  if (idx === -1) {
    return { ok: false, reason: 'not_found', appearanceStudio: studio };
  }
  const lower = name.toLowerCase();
  if (studio.themeGroups.some(g => g.id !== id && g.name.toLowerCase() === lower)) {
    return { ok: false, reason: 'duplicate_name', appearanceStudio: studio };
  }
  const nextGroups = studio.themeGroups.map(g => (g.id === id ? { ...g, name } : g));
  return {
    ok: true,
    appearanceStudio: normalizeAppearanceStudio({ ...studio, themeGroups: nextGroups }),
  };
}

export function deleteThemeGroup(appearanceStudio, groupId) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const id = String(groupId || '').trim();
  if (!id) return { ok: false, appearanceStudio: studio };
  const nextGroups = studio.themeGroups.filter(g => g.id !== id);
  if (nextGroups.length === studio.themeGroups.length) {
    return { ok: false, appearanceStudio: studio };
  }
  return {
    ok: true,
    appearanceStudio: normalizeAppearanceStudio({ ...studio, themeGroups: nextGroups }),
  };
}

export function toggleThemeInGroup(appearanceStudio, groupId, themeName) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const id = String(groupId || '').trim();
  const theme = String(themeName || '').trim().slice(0, 160);
  if (!id || !theme) {
    return { ok: false, inGroup: false, appearanceStudio: studio };
  }
  let found = false;
  let inGroup = false;
  const nextGroups = studio.themeGroups.map(g => {
    if (g.id !== id) return g;
    found = true;
    const exists = g.themes.includes(theme);
    inGroup = !exists;
    return {
      ...g,
      themes: exists ? g.themes.filter(t => t !== theme) : [...g.themes, theme],
    };
  });
  if (!found) {
    return { ok: false, inGroup: false, appearanceStudio: studio };
  }
  return {
    ok: true,
    inGroup,
    appearanceStudio: normalizeAppearanceStudio({ ...studio, themeGroups: nextGroups }),
  };
}

export function toggleFavoriteTheme(appearanceStudio, themeName) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const theme = String(themeName || '').trim().slice(0, 160);
  if (!theme) {
    return { ok: false, favorited: false, appearanceStudio: studio };
  }
  const exists = studio.favoriteThemes.includes(theme);
  const nextFavs = exists
    ? studio.favoriteThemes.filter(t => t !== theme)
    : [...studio.favoriteThemes, theme];
  return {
    ok: true,
    favorited: !exists,
    appearanceStudio: normalizeAppearanceStudio({ ...studio, favoriteThemes: nextFavs }),
  };
}

/**
 * 统一解析生效的主题分组：优先使用伴侣内置 `appearanceStudio.themeGroups`，
 * 若尚未建立伴侣分组则平滑回退兼容外部「嘎嘎资源分组 (SillyTavern-SmartGroups)」。
 */
export function resolveEffectiveThemeGroups({
  appearanceStudio,
  themeNames = [],
  fallbackGroupsState = null,
} = {}) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const validList = [];
  const validSet = new Set();
  for (const raw of Array.isArray(themeNames) ? themeNames : []) {
    const clean = String(raw || '').trim();
    if (!clean || validSet.has(clean)) continue;
    validSet.add(clean);
    validList.push(clean);
  }
  const favoriteSet = new Set(studio.favoriteThemes.filter(t => validSet.has(t)));

  if (studio.themeGroups.length > 0) {
    const assignedSet = new Set();
    const groupsByTheme = new Map();
    const groups = studio.themeGroups.map(g => {
      const members = g.themes.filter(t => validSet.has(t));
      for (const m of members) {
        assignedSet.add(m);
        if (!groupsByTheme.has(m)) groupsByTheme.set(m, []);
        groupsByTheme.get(m).push({ id: g.id, name: g.name });
      }
      return {
        id: g.id,
        name: g.name,
        members,
        rawCount: g.themes.length,
      };
    });
    const uncategorized = validList.filter(t => !assignedSet.has(t));
    return {
      available: true,
      hasGroups: groups.length > 0,
      source: 'st-mate',
      sourceLabel: '伴侣主题分组',
      groups,
      uncategorized,
      favoriteSet,
      groupsByTheme,
    };
  }

  if (
    fallbackGroupsState?.available &&
    Array.isArray(fallbackGroupsState.groups) &&
    fallbackGroupsState.groups.length > 0
  ) {
    const assignedSet = new Set();
    const groupsByTheme = new Map();
    const groups = fallbackGroupsState.groups.map(g => {
      const members = (Array.isArray(g.members) ? g.members : []).filter(t => validSet.has(t));
      for (const m of members) {
        assignedSet.add(m);
        if (!groupsByTheme.has(m)) groupsByTheme.set(m, []);
        groupsByTheme.get(m).push({ id: g.id, name: g.name });
      }
      return { id: g.id, name: g.name, members, rawCount: members.length };
    });
    const uncategorized = validList.filter(t => !assignedSet.has(t));
    return {
      available: true,
      hasGroups: groups.length > 0,
      source: fallbackGroupsState.source || 'smartGroups',
      sourceLabel: fallbackGroupsState.sourceLabel || '嘎嘎资源分组',
      groups,
      uncategorized,
      favoriteSet,
      groupsByTheme,
    };
  }

  return {
    available: false,
    hasGroups: false,
    source: 'none',
    sourceLabel: '',
    groups: [],
    uncategorized: validList,
    favoriteSet,
    groupsByTheme: new Map(),
  };
}

export function getThemeCompanionBinding(appearanceStudio, themeName) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const theme = String(themeName || '').trim();
  const entry = theme ? studio.themeCompanions[theme] : null;
  const scripts = Array.isArray(entry?.scripts) ? [...entry.scripts] : [];
  const regexIds = Array.isArray(entry?.regexIds) ? [...entry.regexIds] : [];
  const background = typeof entry?.background === 'string' ? entry.background.trim() : '';
  return {
    scripts,
    regexIds,
    background,
    totalCount: scripts.length + regexIds.length + (background ? 1 : 0),
  };
}

export function toggleThemeCompanionScript(appearanceStudio, themeName, scriptId) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const theme = String(themeName || '').trim().slice(0, 160);
  const id = String(scriptId || '').trim().slice(0, 160);
  if (!theme || !id) {
    return { ok: false, bound: false, appearanceStudio: studio };
  }
  const cur = studio.themeCompanions[theme] || { scripts: [], regexIds: [], background: '' };
  const exists = cur.scripts.includes(id);
  const nextScripts = exists ? cur.scripts.filter(x => x !== id) : [...cur.scripts, id];
  const nextCompanions = { ...studio.themeCompanions };
  if (nextScripts.length === 0 && cur.regexIds.length === 0 && !cur.background) {
    delete nextCompanions[theme];
  } else {
    nextCompanions[theme] = {
      scripts: nextScripts,
      regexIds: [...cur.regexIds],
      background: cur.background || '',
    };
  }
  return {
    ok: true,
    bound: !exists,
    appearanceStudio: normalizeAppearanceStudio({
      ...studio,
      themeCompanions: nextCompanions,
    }),
  };
}

export function toggleThemeCompanionRegex(appearanceStudio, themeName, regexId) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const theme = String(themeName || '').trim().slice(0, 160);
  const id = String(regexId || '').trim().slice(0, 160);
  if (!theme || !id) {
    return { ok: false, bound: false, appearanceStudio: studio };
  }
  const cur = studio.themeCompanions[theme] || { scripts: [], regexIds: [], background: '' };
  const exists = cur.regexIds.includes(id);
  const nextRegexIds = exists ? cur.regexIds.filter(x => x !== id) : [...cur.regexIds, id];
  const nextCompanions = { ...studio.themeCompanions };
  if (cur.scripts.length === 0 && nextRegexIds.length === 0 && !cur.background) {
    delete nextCompanions[theme];
  } else {
    nextCompanions[theme] = {
      scripts: [...cur.scripts],
      regexIds: nextRegexIds,
      background: cur.background || '',
    };
  }
  return {
    ok: true,
    bound: !exists,
    appearanceStudio: normalizeAppearanceStudio({
      ...studio,
      themeCompanions: nextCompanions,
    }),
  };
}

export function setThemeCompanionBackground(appearanceStudio, themeName, bgFile = '') {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const theme = String(themeName || '').trim().slice(0, 160);
  const cleanBg = String(bgFile || '').trim().slice(0, 240);
  if (!theme) {
    return { ok: false, appearanceStudio: studio };
  }
  const cur = studio.themeCompanions[theme] || { scripts: [], regexIds: [], background: '' };
  const nextCompanions = { ...studio.themeCompanions };
  if (cur.scripts.length === 0 && cur.regexIds.length === 0 && !cleanBg) {
    delete nextCompanions[theme];
  } else {
    nextCompanions[theme] = {
      scripts: [...cur.scripts],
      regexIds: [...cur.regexIds],
      background: cleanBg,
    };
  }
  return {
    ok: true,
    background: cleanBg,
    appearanceStudio: normalizeAppearanceStudio({
      ...studio,
      themeCompanions: nextCompanions,
    }),
  };
}

export function setThemeCompanionAutoSync(appearanceStudio, enabled) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  return {
    appearanceStudio: normalizeAppearanceStudio({
      ...studio,
      companionAutoSync: Boolean(enabled),
    }),
  };
}

export function collectOtherThemesUsingCompanion(
  appearanceStudio,
  { kind = 'script', id = '', excludeTheme = '' } = {},
) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const targetId = String(id || '').trim();
  const skip = String(excludeTheme || '').trim();
  if (!targetId) return [];
  const field = kind === 'regex' ? 'regexIds' : 'scripts';
  const out = [];
  for (const [themeName, entry] of Object.entries(studio.themeCompanions)) {
    if (themeName === skip) continue;
    if (Array.isArray(entry?.[field]) && entry[field].includes(targetId)) {
      out.push(themeName);
    }
  }
  return out;
}

/**
 * 纯函数：基于全部已配置主题的「托管配套集合」计算当前主题应生效的脚本/正则目标开关态。
 * 铁律：只操作「至少被某主题绑定过」或本次显式指定关闭的条目，绝不触碰用户未绑定的其他日常全局脚本与正则。
 */
export function computeCompanionTargetStates(
  appearanceStudio,
  activeThemeName = '',
  { explicitDisableScriptIds = [], explicitDisableRegexIds = [] } = {},
) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const activeTheme = String(activeThemeName || '').trim();
  const managedScriptIds = new Set();
  const managedRegexIds = new Set();

  for (const entry of Object.values(studio.themeCompanions)) {
    for (const sid of entry.scripts || []) managedScriptIds.add(sid);
    for (const rid of entry.regexIds || []) managedRegexIds.add(rid);
  }

  const activeEntry = activeTheme ? studio.themeCompanions[activeTheme] : null;
  const activeScriptSet = new Set(activeEntry?.scripts || []);
  const activeRegexSet = new Set(activeEntry?.regexIds || []);

  const desiredScripts = new Map();
  for (const sid of managedScriptIds) {
    desiredScripts.set(sid, activeScriptSet.has(sid));
  }
  for (const sid of Array.isArray(explicitDisableScriptIds) ? explicitDisableScriptIds : []) {
    const clean = String(sid || '').trim();
    if (clean && !activeScriptSet.has(clean)) {
      desiredScripts.set(clean, false);
    }
  }

  const desiredRegexIds = new Map();
  for (const rid of managedRegexIds) {
    desiredRegexIds.set(rid, activeRegexSet.has(rid));
  }
  for (const rid of Array.isArray(explicitDisableRegexIds) ? explicitDisableRegexIds : []) {
    const clean = String(rid || '').trim();
    if (clean && !activeRegexSet.has(clean)) {
      desiredRegexIds.set(clean, false);
    }
  }

  return {
    managedScriptIds,
    managedRegexIds,
    desiredScripts,
    desiredRegexIds,
  };
}

function flattenTavernHelperScriptTrees(trees, out = [], { folderName = '', folderEnabled = true } = {}) {
  if (!Array.isArray(trees)) return out;
  for (const node of trees) {
    if (!node || typeof node !== 'object') continue;
    const isFolder = node.type === 'folder' || Array.isArray(node.scripts);
    if (isFolder) {
      const fName = String(node.name || '').trim();
      const fEnabled = folderEnabled && node.enabled !== false;
      flattenTavernHelperScriptTrees(node.scripts, out, {
        folderName: folderName ? `${folderName} / ${fName}` : fName,
        folderEnabled: fEnabled,
      });
      continue;
    }
    const id = String(node.id || '').trim();
    if (!id) continue;
    const name = String(node.name || '未命名脚本').trim();
    const enabled = Boolean(node.enabled);
    out.push({
      id,
      name,
      enabled,
      folderName,
      folderEnabled,
      effectiveEnabled: Boolean(enabled && folderEnabled),
    });
  }
  return out;
}

/**
 * 读取《酒馆助手 (TavernHelper / JS-Slash-Runner)》全局脚本清单。
 */
export function readHostTavernHelperGlobalScripts({ root = globalThis, getContext } = {}) {
  const th = root?.TavernHelper || null;
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const settingsBlock = ctx?.extensionSettings?.tavern_helper?.script || null;
  const globalToggle = settingsBlock ? settingsBlock.enabled !== false : true;

  let rawTrees = null;
  let viaApi = false;
  if (th && typeof th.getScriptTrees === 'function') {
    try {
      rawTrees = th.getScriptTrees({ type: 'global' });
      viaApi = Array.isArray(rawTrees);
    } catch {
      rawTrees = null;
    }
  }
  if (!viaApi && Array.isArray(settingsBlock?.scripts)) {
    rawTrees = settingsBlock.scripts;
  }

  const writable = Boolean(
    th &&
      typeof th.getScriptTrees === 'function' &&
      (typeof th.updateScriptTreesWith === 'function' || typeof th.replaceScriptTrees === 'function'),
  );
  const available = Boolean(th || Array.isArray(rawTrees));
  const scripts = flattenTavernHelperScriptTrees(rawTrees, []);

  return {
    available,
    writable,
    globalToggle,
    scripts,
  };
}

/**
 * 幂等写回《酒馆助手》全局脚本开关：仅修改 `desiredScripts` 中存在状态差异的节点，
 * 绝不往节点上写入额外字段（严格遵守 TavernHelper Zod Schema），且若目标启用脚本位于停用文件夹内则顺带放行该文件夹。
 */
export function applyTavernHelperScriptStates(desiredScripts, { root = globalThis } = {}) {
  if (!(desiredScripts instanceof Map) || desiredScripts.size === 0) {
    return { ok: true, changed: false, enabledNames: [], disabledNames: [], reason: 'empty' };
  }
  const th = root?.TavernHelper || null;
  if (
    !th ||
    typeof th.getScriptTrees !== 'function' ||
    (typeof th.updateScriptTreesWith !== 'function' && typeof th.replaceScriptTrees !== 'function')
  ) {
    return {
      ok: false,
      changed: false,
      enabledNames: [],
      disabledNames: [],
      reason: 'tavern_helper_unavailable',
    };
  }

  let currentTrees;
  try {
    currentTrees = th.getScriptTrees({ type: 'global' });
  } catch {
    return {
      ok: false,
      changed: false,
      enabledNames: [],
      disabledNames: [],
      reason: 'read_failed',
    };
  }
  if (!Array.isArray(currentTrees)) {
    return { ok: true, changed: false, enabledNames: [], disabledNames: [], reason: 'empty_trees' };
  }

  const transformTrees = (trees, log) => {
    let anyChanged = false;
    let hasDesiredEnabled = false;
    const nextTrees = trees.map(node => {
      if (!node || typeof node !== 'object') return node;
      const isFolder = node.type === 'folder' || Array.isArray(node.scripts);
      if (isFolder) {
        const inner = transformTrees(Array.isArray(node.scripts) ? node.scripts : [], log);
        if (inner.hasDesiredEnabled) hasDesiredEnabled = true;
        const needsFolderEnable = node.enabled === false && inner.hasDesiredEnabled;
        if (!inner.changed && !needsFolderEnable) return node;
        anyChanged = true;
        return {
          ...node,
          enabled: needsFolderEnable ? true : node.enabled,
          scripts: inner.trees,
        };
      }
      const id = String(node.id || '').trim();
      if (!id || !desiredScripts.has(id)) return node;
      const targetEnabled = Boolean(desiredScripts.get(id));
      if (targetEnabled) hasDesiredEnabled = true;
      const curEnabled = Boolean(node.enabled);
      if (curEnabled === targetEnabled) return node;
      anyChanged = true;
      if (log) {
        const label = String(node.name || id).trim();
        if (targetEnabled) log.enabledNames.push(label);
        else log.disabledNames.push(label);
      }
      return {
        ...node,
        enabled: targetEnabled,
      };
    });
    return { trees: nextTrees, changed: anyChanged, hasDesiredEnabled };
  };

  const probeLog = { enabledNames: [], disabledNames: [] };
  const probe = transformTrees(currentTrees, probeLog);
  if (!probe.changed) {
    return { ok: true, changed: false, enabledNames: [], disabledNames: [], reason: 'already_aligned' };
  }

  try {
    const appliedLog = { enabledNames: [], disabledNames: [] };
    if (typeof th.updateScriptTreesWith === 'function') {
      th.updateScriptTreesWith(
        freshTrees => transformTrees(Array.isArray(freshTrees) ? freshTrees : [], appliedLog).trees,
        { type: 'global' },
      );
    } else {
      th.replaceScriptTrees(probe.trees, { type: 'global' });
      appliedLog.enabledNames = probeLog.enabledNames;
      appliedLog.disabledNames = probeLog.disabledNames;
    }
    return {
      ok: true,
      changed: true,
      enabledNames: [...new Set(appliedLog.enabledNames)],
      disabledNames: [...new Set(appliedLog.disabledNames)],
    };
  } catch (err) {
    console.warn('[ST伴侣] 联动更新酒馆助手脚本开关失败:', err);
    return {
      ok: false,
      changed: false,
      enabledNames: [],
      disabledNames: [],
      reason: 'write_failed',
    };
  }
}

/**
 * 读取酒馆原生「全局正则」条目列表（`extension_settings.regex`）。
 */
export function readHostGlobalRegexScripts({ getContext } = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const rawList = ctx?.extensionSettings?.regex;
  if (!Array.isArray(rawList)) {
    return { available: Boolean(ctx?.extensionSettings), regexes: [] };
  }
  const regexes = [];
  const seen = new Set();
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    regexes.push({
      id,
      name: String(item.scriptName || '未命名全局正则').trim(),
      enabled: !item.disabled,
    });
  }
  return { available: true, regexes };
}

/**
 * 幂等写回酒馆原生「全局正则」开关，仅同步变更项的 DOM 勾选态并至多合并触发一次温和的重载聊天。
 */
export function applyGlobalRegexStates(
  desiredRegexIds,
  {
    getContext,
    doc = globalThis.document,
    reloadChat = true,
    setTimer = globalThis.setTimeout?.bind(globalThis) || setTimeout,
    clearTimer = globalThis.clearTimeout?.bind(globalThis) || clearTimeout,
  } = {},
) {
  if (!(desiredRegexIds instanceof Map) || desiredRegexIds.size === 0) {
    return { ok: true, changed: false, enabledNames: [], disabledNames: [], reason: 'empty' };
  }
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const rawList = ctx?.extensionSettings?.regex;
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return { ok: true, changed: false, enabledNames: [], disabledNames: [], reason: 'no_regex_list' };
  }

  const enabledNames = [];
  const disabledNames = [];
  const changedIds = new Map();

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || '').trim();
    if (!id || !desiredRegexIds.has(id)) continue;
    const targetEnabled = Boolean(desiredRegexIds.get(id));
    const targetDisabled = !targetEnabled;
    if (Boolean(item.disabled) === targetDisabled) continue;
    item.disabled = targetDisabled;
    changedIds.set(id, targetDisabled);
    const label = String(item.scriptName || id).trim();
    if (targetEnabled) enabledNames.push(label);
    else disabledNames.push(label);
  }

  if (changedIds.size === 0) {
    return { ok: true, changed: false, enabledNames: [], disabledNames: [], reason: 'already_aligned' };
  }

  // 无感同步原生正则面板勾选框（避免逐条触发 input 引发多次 reloadCurrentChat）
  try {
    const container = doc?.getElementById?.('saved_regex_scripts');
    if (container && typeof container.querySelectorAll === 'function') {
      const rows = container.querySelectorAll('.regex-script-label');
      for (const row of rows) {
        const rid = String(row?.id || '').trim();
        if (!changedIds.has(rid)) continue;
        const cb = row.querySelector?.('.disable_regex');
        if (cb && 'checked' in cb) {
          cb.checked = Boolean(changedIds.get(rid));
        }
      }
    }
  } catch {
    // ignore native DOM sync error
  }

  ctx?.saveSettingsDebounced?.();

  if (reloadChat && hasActiveChatSelection(ctx) && typeof ctx?.reloadCurrentChat === 'function') {
    if (pendingCompanionRegexReloadTimer) {
      clearTimer(pendingCompanionRegexReloadTimer);
      pendingCompanionRegexReloadTimer = 0;
    }
    pendingCompanionRegexReloadTimer = setTimer(() => {
      pendingCompanionRegexReloadTimer = 0;
      try {
        const freshCtx = typeof getContext === 'function' ? getContext() : ctx;
        if (hasActiveChatSelection(freshCtx) && typeof freshCtx?.reloadCurrentChat === 'function') {
          void freshCtx.reloadCurrentChat();
        }
      } catch {
        // ignore reload error
      }
    }, 80);
  }

  return {
    ok: true,
    changed: true,
    enabledNames,
    disabledNames,
  };
}

function extractBgFileFromCssUrl(cssBgImage) {
  const raw = String(cssBgImage || '').trim();
  if (!raw || raw === 'none') return '';
  const match = raw.match(/backgrounds\/([^"')?#]+)/i);
  if (match) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  const urlMatch = raw.match(/url\(\s*["']?([^"')]+?)["']?\s*\)/i);
  if (urlMatch) {
    const inner = String(urlMatch[1] || '').trim();
    if (inner.startsWith('user/') || inner.startsWith('/user/')) {
      const cleaned = inner.replace(/^\/+/, '');
      try {
        return decodeURIComponent(cleaned).trim();
      } catch {
        return cleaned.trim();
      }
    }
  }
  return '';
}

export const HOST_TRANSPARENT_BACKGROUND_FILE = '__transparent.png';

export function isTransparentPlaceholderBackground(bgFile) {
  const clean = String(bgFile || '').trim().toLowerCase();
  return !clean || clean === HOST_TRANSPARENT_BACKGROUND_FILE || clean.endsWith('/__transparent.png');
}

export function formatHostBackgroundLabel(bgFile) {
  const clean = String(bgFile || '').trim();
  if (!clean) return '';
  if (isTransparentPlaceholderBackground(clean)) {
    return '透明背景（__transparent.png · 酒馆内置）';
  }
  return clean;
}

export function buildHostBackgroundUrlPath(bgFile, { backgroundsMod = null } = {}) {
  const target = String(bgFile || '').trim();
  if (!target) return '';
  if (/^(?:https?:|data:|blob:)/i.test(target)) {
    return target;
  }
  if (target.startsWith('user/') || target.startsWith('/')) {
    return encodeURI(target);
  }
  const stripped = target.replace(/^backgrounds\//i, '');
  if (typeof globalThis.__TAURITAVERN_BACKGROUND_PATH__ === 'function') {
    try {
      const ttPath = String(globalThis.__TAURITAVERN_BACKGROUND_PATH__(stripped) || '').trim();
      if (ttPath) return ttPath;
    } catch {
      // fall through
    }
  }
  const bgMod = backgroundsMod || cachedHostBackgroundsMod;
  if (typeof bgMod?.getBackgroundPath === 'function') {
    try {
      const modPath = String(bgMod.getBackgroundPath(stripped) || '').trim();
      if (modPath) return modPath;
    } catch {
      // fall through
    }
  }
  const encoded = stripped
    .split('/')
    .map(seg => encodeURIComponent(seg))
    .join('/');
  return `backgrounds/${encoded}`;
}

export function buildHostBackgroundThumbUrl(bgFile, { backgroundsMod = null } = {}) {
  const target = String(bgFile || '').trim();
  if (!target) return '';
  if (/^(?:https?:|data:|blob:)/i.test(target) || target.startsWith('user/') || target.startsWith('/')) {
    return buildHostBackgroundUrlPath(target, { backgroundsMod });
  }
  const stripped = target.replace(/^backgrounds\//i, '');
  if (typeof globalThis.__TAURITAVERN_THUMBNAIL__ === 'function') {
    try {
      const ttThumb = String(globalThis.__TAURITAVERN_THUMBNAIL__('bg', stripped) || '').trim();
      if (ttThumb) return ttThumb;
    } catch {
      // fall through
    }
  }
  return `/thumbnail?type=bg&file=${encodeURIComponent(stripped)}`;
}

export function buildHostBackgroundCssUrl(bgFile, { backgroundsMod = null } = {}) {
  const pathUrl = buildHostBackgroundUrlPath(bgFile, { backgroundsMod });
  return pathUrl ? `url("${pathUrl}")` : '';
}

let hostBackgroundsModPromise = null;
let cachedHostBackgroundsMod = null;
let hostWindowBackdropModPromise = null;
let cachedHostWindowBackdropMod = null;
let bgFallbackSyncSeq = 0;
let bgPostReloadGuardSeq = 0;
let bgPostReloadGuardTimers = [];

function clearBgPostReloadGuards() {
  while (bgPostReloadGuardTimers.length > 0) {
    clearTimeout(bgPostReloadGuardTimers.pop());
  }
}

export async function primeHostBackgroundsModule({ doc = globalThis.document } = {}) {
  if (cachedHostBackgroundsMod) return cachedHostBackgroundsMod;
  const base = doc?.baseURI || globalThis.location?.href || '';
  if (!base || !/^(?:https?|tauri|capacitor|app):\/\//i.test(base)) return null;
  try {
    if (!hostBackgroundsModPromise) {
      hostBackgroundsModPromise = import(new URL('scripts/backgrounds.js', base).href)
        .then(mod => {
          if (mod && typeof mod.background_settings === 'object') {
            cachedHostBackgroundsMod = mod;
            return mod;
          }
          hostBackgroundsModPromise = null;
          return null;
        })
        .catch(() => {
          hostBackgroundsModPromise = null;
          return null;
        });
    }
    return await hostBackgroundsModPromise;
  } catch {
    hostBackgroundsModPromise = null;
    return null;
  }
}

/**
 * 预热 TauriTavern 宿主 `scripts/window-backdrop.js`（Rust 原生窗口壁纸统一写入入口 `applyWindowBackdrop`），
 * 防止在 iOS / 桌面 TT 中仅改 `#bg1.style.backgroundImage` 时底层原生壁纸未收到刷新指令。
 */
export async function primeHostWindowBackdropModule({ doc = globalThis.document } = {}) {
  if (cachedHostWindowBackdropMod) return cachedHostWindowBackdropMod;
  const base = doc?.baseURI || globalThis.location?.href || '';
  if (!base || !/^(?:https?|tauri|capacitor|app):\/\//i.test(base)) return null;
  try {
    if (!hostWindowBackdropModPromise) {
      hostWindowBackdropModPromise = import(new URL('scripts/window-backdrop.js', base).href)
        .then(mod => {
          if (mod && typeof mod.applyWindowBackdrop === 'function') {
            cachedHostWindowBackdropMod = mod;
            return mod;
          }
          hostWindowBackdropModPromise = null;
          return null;
        })
        .catch(() => {
          hostWindowBackdropModPromise = null;
          return null;
        });
    }
    return await hostWindowBackdropModPromise;
  } catch {
    hostWindowBackdropModPromise = null;
    return null;
  }
}

/**
 * 读取当前酒馆生效的原生全局背景图文件名（优先读取实际渲染中的 #bg1，避免被过期高亮缩略图误导；默认过滤酒馆空白占位 `__transparent.png`）。
 */
export function readCurrentHostBackground({
  getContext,
  doc = globalThis.document,
  includeTransparent = false,
} = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const accept = name => {
    const clean = String(name || '').trim();
    if (!clean) return '';
    if (!includeTransparent && isTransparentPlaceholderBackground(clean)) return '';
    return clean;
  };

  const bg1 = doc?.getElementById?.('bg1');
  const rawBg1Style = String(bg1?.style?.backgroundImage || '').trim();
  const fromBg1 = extractBgFileFromCssUrl(rawBg1Style);
  if (fromBg1) {
    if (accept(fromBg1)) return fromBg1;
    // #bg1 明确处于空白透明占位时直接返回空，不回退到旧缩略图高亮导致误判“仍显示旧壁纸”
    if (!includeTransparent && isTransparentPlaceholderBackground(fromBg1)) return '';
  }

  try {
    for (const menuId of ['bg_menu_content', 'bg_custom_content']) {
      const bgMenu = doc?.getElementById?.(menuId);
      const nodes = bgMenu?.querySelectorAll?.('.bg_example') || [];
      const selectedEl = Array.from(nodes).find(n =>
        n?.classList?.contains?.('selected-background'),
      );
      const selectedFile = accept(selectedEl?.getAttribute?.('bgfile'));
      if (selectedFile) return selectedFile;
    }
  } catch {
    // ignore DOM query error
  }

  const fromMod = accept(cachedHostBackgroundsMod?.background_settings?.name);
  if (fromMod) return fromMod;
  return accept(ctx?.backgroundSettings?.name || ctx?.background_settings?.name);
}

/**
 * 从原生 `#bg_menu_content` / `#bg_custom_content` DOM、TT 内存系统背景缓存与当前聊天自定义背景列表同步读取背景文件名。
 */
export function readHostBackgroundLibraryFromDom({
  doc = globalThis.document,
  getContext = null,
  backgroundsMod = null,
} = {}) {
  const out = [];
  const seen = new Set();
  const pushFile = raw => {
    const file = String(raw || '').trim();
    if (!file || seen.has(file)) return;
    seen.add(file);
    out.push(file);
  };
  try {
    for (const menuId of ['bg_menu_content', 'bg_custom_content']) {
      const bgMenu = doc?.getElementById?.(menuId);
      const nodes = bgMenu?.querySelectorAll?.('.bg_example') || [];
      for (const node of nodes) {
        pushFile(node?.getAttribute?.('bgfile'));
      }
    }
  } catch {
    // ignore DOM query error
  }
  const bgMod = backgroundsMod || cachedHostBackgroundsMod;
  if (typeof bgMod?.getSystemBackgroundEntries === 'function') {
    try {
      for (const entry of bgMod.getSystemBackgroundEntries() || []) {
        pushFile(typeof entry === 'string' ? entry : entry?.filename || entry?.name || '');
      }
    } catch {
      // ignore
    }
  }
  try {
    const ctx = typeof getContext === 'function' ? getContext() : null;
    for (const rawList of [
      ctx?.chatMetadata?.chat_backgrounds,
      ctx?.chatMetadata?.custom_background_list,
    ]) {
      if (Array.isArray(rawList)) {
        for (const item of rawList) {
          pushFile(typeof item === 'string' ? item : item?.filename || item?.path || '');
        }
      }
    }
  } catch {
    // ignore
  }
  return out;
}

/**
 * 拉取酒馆完整图库背景列表（合并 DOM、TT `backgrounds.js` 原生缓存/刷新、`/api/backgrounds/all` 相对与绝对双路径及聊天自定义背景）。
 */
export async function fetchHostBackgroundLibrary({
  getContext,
  doc = globalThis.document,
  fetchImpl = globalThis.fetch,
  backgroundsMod = null,
} = {}) {
  const seen = new Set();
  const list = [];
  const pushFile = raw => {
    const clean = String(raw || '').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    list.push(clean);
  };

  for (const f of readHostBackgroundLibraryFromDom({ doc, getContext, backgroundsMod })) {
    pushFile(f);
  }
  const curBg = readCurrentHostBackground({ getContext, doc, includeTransparent: true });
  if (curBg) pushFile(curBg);

  // 1) 优先复用 TauriTavern `scripts/backgrounds.js` 的原生系统背景刷新接口（同步更新 TT 内部 cachedSystemBackgrounds）
  let fetchedViaHostMod = false;
  try {
    const bgMod = backgroundsMod || (await primeHostBackgroundsModule({ doc }));
    if (typeof bgMod?.refreshSystemBackgroundEntries === 'function') {
      const entries = await bgMod.refreshSystemBackgroundEntries();
      if (Array.isArray(entries) && entries.length > 0) {
        for (const entry of entries) {
          pushFile(typeof entry === 'string' ? entry : entry?.filename || entry?.name || '');
        }
        fetchedViaHostMod = true;
      }
    } else if (typeof bgMod?.getSystemBackgroundEntries === 'function') {
      const entries = bgMod.getSystemBackgroundEntries();
      if (Array.isArray(entries)) {
        for (const entry of entries) {
          pushFile(typeof entry === 'string' ? entry : entry?.filename || entry?.name || '');
        }
      }
    }
  } catch {
    // fall through to direct /api/backgrounds/all fetch
  }

  // 2) 直接请求官方 `/api/backgrounds/all`（兼容标准酒馆与未导出刷新接口的容器，支持相对路径与完整 URL 双兜底）
  if (!fetchedViaHostMod && typeof fetchImpl === 'function') {
    const ctx = typeof getContext === 'function' ? getContext() : null;
    const headers =
      typeof ctx?.getRequestHeaders === 'function'
        ? { ...ctx.getRequestHeaders(), 'Content-Type': 'application/json' }
        : { 'Content-Type': 'application/json' };
    const base =
      typeof doc?.baseURI === 'string' && /^(?:https?|tauri|capacitor|app):\/\//i.test(doc.baseURI)
        ? doc.baseURI
        : globalThis.location?.href || 'http://localhost/';
    const urlsToTry = [];
    try {
      urlsToTry.push(new URL('api/backgrounds/all', base).href);
    } catch {
      // ignore
    }
    if (!urlsToTry.includes('/api/backgrounds/all')) {
      urlsToTry.push('/api/backgrounds/all');
    }

    for (const url of urlsToTry) {
      try {
        const resp = await fetchImpl(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({}),
        });
        if (!resp?.ok) continue;
        const data = await resp.json();
        const rawArr = Array.isArray(data)
          ? data
          : Array.isArray(data?.images)
            ? data.images
            : [];
        for (const item of rawArr) {
          if (typeof item === 'string') pushFile(item);
          else if (item && typeof item === 'object') {
            pushFile(item.filename || item.name || item.path || '');
          }
        }
        break;
      } catch {
        // try next URL candidate
      }
    }
  }

  return list;
}

/**
 * 幂等切换酒馆原生全局背景图：优先复用原生 `.bg_example[bgfile]` 点击流程并校验实际生效，
 * 兜底调用 TauriTavern 官方 `applyGlobalBackground` / `applyWindowBackdrop`（Rust 原生壁纸渲染层）与原版 `showBackgroundImage`，
 * 并同步宿主 `background_settings` 与 `#bg1`（杜绝 TT 面板休眠摘除 `#bg_tabs` 时背景切不动或被重载刷回白屏）。
 */
export function selectHostBackgroundByFile(
  bgFile,
  {
    getContext,
    doc = globalThis.document,
    force = false,
    backgroundsMod = null,
    windowBackdropMod = null,
  } = {},
) {
  const target = String(bgFile || '').trim();
  if (!target) {
    return { ok: false, changed: false, skipped: true, reason: 'empty_target', background: '' };
  }

  const ctx = typeof getContext === 'function' ? getContext() : null;
  const chatLocked = Boolean(ctx?.chatMetadata?.custom_background);
  const bg1 = doc?.getElementById?.('bg1');
  const normalizedTarget = target.replace(/^backgrounds\//i, '');

  const currentBg = readCurrentHostBackground({
    getContext,
    doc,
    includeTransparent: isTransparentPlaceholderBackground(target),
  });
  const bg1VisualFile = extractBgFileFromCssUrl(bg1?.style?.backgroundImage);
  const bg1VisuallyAligned =
    !bg1?.style ||
    chatLocked ||
    bg1VisualFile === target ||
    bg1VisualFile === normalizedTarget;
  if (!force && currentBg && currentBg === target && bg1VisuallyAligned) {
    return { ok: true, changed: false, skipped: true, background: target };
  }

  clearBgPostReloadGuards();

  const activeBgMod = backgroundsMod || cachedHostBackgroundsMod;
  const cssUrl = buildHostBackgroundCssUrl(target, { backgroundsMod: activeBgMod });
  const isCustomOrUrl =
    target.startsWith('user/') ||
    target.startsWith('/') ||
    /^(?:https?:|data:|blob:)/i.test(target);

  // 1) 优先匹配酒馆原生图库缩略图触发官方选图逻辑（同步 background_settings、#bg1、高亮与落盘）
  try {
    let matched = null;
    for (const menuId of ['bg_menu_content', 'bg_custom_content']) {
      const bgMenu = doc?.getElementById?.(menuId);
      const nodes = bgMenu?.querySelectorAll?.('.bg_example') || [];
      matched =
        Array.from(nodes).find(
          node => String(node?.getAttribute?.('bgfile') || '').trim() === target,
        ) || null;
      if (matched) break;
    }
    if (matched) {
      const jq = globalThis.jQuery || globalThis.$ || null;
      if (typeof jq === 'function') {
        jq(matched).trigger('click');
      } else if (typeof matched.click === 'function') {
        matched.click();
      }
      // 校验原生点击是否真的更新了 #bg1（若酒馆处于批量勾选模式或懒加载缩略图缺失 data-url，则自动走下方兜底补全）
      const appliedBg = extractBgFileFromCssUrl(bg1?.style?.backgroundImage);
      const clickTookEffect =
        chatLocked ||
        !bg1?.style ||
        bg1.style.backgroundImage === cssUrl ||
        appliedBg === target ||
        appliedBg === normalizedTarget;
      if (clickTookEffect) {
        return {
          ok: true,
          changed: true,
          skipped: false,
          background: target,
          method: 'native_tile',
          chatLocked,
        };
      }
    }
  } catch {
    // fallback below
  }

  // 2) 兜底：若目标背景在文件夹内、TT 面板休眠摘除了 #bg_tabs、或原生缩略图点击未生效，
  //    接入 TT 官方 applyGlobalBackground / applyWindowBackdrop 与原版 showBackgroundImage
  if (chatLocked) {
    return {
      ok: true,
      changed: false,
      skipped: true,
      reason: 'chat_background_locked',
      background: target,
      method: 'fallback_bg1',
      chatLocked: true,
    };
  }
  if (bg1?.style) {
    bg1.style.backgroundImage = cssUrl;
  }

  // 严禁在此提前改写 ctx.backgroundSettings：在酒馆/TT 中它与 scripts/backgrounds.js 的 background_settings
  // 是同一对象引用，提前写入会导致 TT 官方 applyGlobalBackground() 命中“已是当前壁纸”早退而跳过 Rust 换壁纸！
  const syncCtxBackgroundSettings = effectiveCssUrl => {
    const bgSettings = ctx?.backgroundSettings || ctx?.background_settings || null;
    if (bgSettings && typeof bgSettings === 'object') {
      bgSettings.name = target;
      bgSettings.url = effectiveCssUrl;
    }
  };

  const seq = ++bgFallbackSyncSeq;

  const pushWindowBackdrop = (imageCssUrl, wbMod = null) => {
    const wb = wbMod || windowBackdropMod || cachedHostWindowBackdropMod;
    if (typeof wb?.applyWindowBackdrop === 'function') {
      try {
        wb.applyWindowBackdrop({ image: imageCssUrl });
        return true;
      } catch {
        return false;
      }
    }
    return false;
  };

  const syncDomAndEvents = (effectiveCssUrl, { flushSettings = false } = {}) => {
    if (bg1?.style && bg1.style.backgroundImage !== effectiveCssUrl) {
      bg1.style.backgroundImage = effectiveCssUrl;
    }
    try {
      for (const menuId of ['bg_menu_content', 'bg_custom_content']) {
        const bgMenu = doc?.getElementById?.(menuId);
        const nodes = bgMenu?.querySelectorAll?.('.bg_example') || [];
        for (const node of nodes) {
          const isMatch = String(node?.getAttribute?.('bgfile') || '').trim() === target;
          node?.classList?.toggle?.('selected-background', isMatch);
        }
      }
    } catch {
      // ignore highlight error
    }
    try {
      const bgEvt = ctx?.eventTypes?.BACKGROUND_CHANGED || 'background_changed';
      ctx?.eventSource?.emit?.(bgEvt, effectiveCssUrl);
    } catch {
      // ignore event emit error
    }
    ctx?.saveSettingsDebounced?.();
    if (flushSettings) {
      void flushHostSettingsNow({ getContext, doc });
    }
  };

  const syncHostBgModState = mod => {
    const effectiveCssUrl = buildHostBackgroundCssUrl(target, { backgroundsMod: mod });
    const applyFallbackWrite = () => {
      syncCtxBackgroundSettings(effectiveCssUrl);
      const hostSettings = mod?.background_settings;
      if (hostSettings && typeof hostSettings === 'object') {
        hostSettings.name = target;
        hostSettings.url = effectiveCssUrl;
      }
      if (typeof mod?.showBackgroundImage === 'function') {
        try {
          mod.showBackgroundImage(effectiveCssUrl);
        } catch {
          // ignore
        }
      }
      if (!pushWindowBackdrop(effectiveCssUrl)) {
        void primeHostWindowBackdropModule({ doc }).then(wb => {
          if (!wb || seq !== bgFallbackSyncSeq) return;
          pushWindowBackdrop(effectiveCssUrl, wb);
        });
      }
      syncDomAndEvents(effectiveCssUrl, { flushSettings: true });
    };

    // TT 专属快车道：在未改动 background_settings 的干净状态下调用 TT 官方 `applyGlobalBackground`，
    // 确保触发其内部 `setBackground()` -> `applyWindowBackdrop()`（Rust set_window_backdrop）。
    if (!isCustomOrUrl && typeof mod?.applyGlobalBackground === 'function') {
      const runTtApply = async () => {
        try {
          const entries =
            typeof mod.getSystemBackgroundEntries === 'function'
              ? mod.getSystemBackgroundEntries()
              : [];
          const hasEntry =
            Array.isArray(entries) &&
            entries.some(e => (typeof e === 'string' ? e : e?.filename) === normalizedTarget);
          if (!hasEntry && typeof mod.refreshSystemBackgroundEntries === 'function') {
            await mod.refreshSystemBackgroundEntries();
          }
          if (seq !== bgFallbackSyncSeq) return;
          await mod.applyGlobalBackground(normalizedTarget);
          if (seq !== bgFallbackSyncSeq) return;
          const effectiveAfter = mod?.background_settings?.url || effectiveCssUrl;
          syncCtxBackgroundSettings(effectiveAfter);
          // 无论 applyGlobalBackground 是否因同 name/url 早退，始终补推 showBackgroundImage 与 Rust window-backdrop，
          // 避免 iOS TauriTavern 切昼夜/切主题时原生壁纸渲染层未立即刷新（直到切后台重进才生效）
          if (typeof mod?.showBackgroundImage === 'function') {
            try {
              mod.showBackgroundImage(effectiveAfter);
            } catch {
              // ignore
            }
          }
          if (!pushWindowBackdrop(effectiveAfter)) {
            const wb = await primeHostWindowBackdropModule({ doc });
            if (wb && seq === bgFallbackSyncSeq) {
              pushWindowBackdrop(effectiveAfter, wb);
            }
          }
          syncDomAndEvents(effectiveAfter, { flushSettings: true });
          // 360ms 二次核验：防止主题异步 applyTheme 晚到冲刷掉 #bg1 或 window-backdrop
          const verifyTid = setTimeout(() => {
            if (seq !== bgFallbackSyncSeq) return;
            const liveCtx = typeof getContext === 'function' ? getContext() : null;
            if (liveCtx?.chatMetadata?.custom_background) return;
            const liveBg1 = doc?.getElementById?.('bg1');
            const liveFile = extractBgFileFromCssUrl(liveBg1?.style?.backgroundImage);
            if (liveBg1?.style && liveFile !== target && liveFile !== normalizedTarget) {
              liveBg1.style.backgroundImage = effectiveAfter;
              if (typeof mod?.showBackgroundImage === 'function') {
                try {
                  mod.showBackgroundImage(effectiveAfter);
                } catch {
                  // ignore
                }
              }
              pushWindowBackdrop(effectiveAfter);
            }
          }, 360);
          bgPostReloadGuardTimers.push(verifyTid);
        } catch {
          if (seq !== bgFallbackSyncSeq) return;
          applyFallbackWrite();
        }
      };
      void runTtApply();
      return;
    }

    applyFallbackWrite();
  };

  const syncMod = activeBgMod;
  if (syncMod) {
    syncHostBgModState(syncMod);
  } else {
    if (!pushWindowBackdrop(cssUrl)) {
      void primeHostWindowBackdropModule({ doc }).then(wb => {
        if (!wb || seq !== bgFallbackSyncSeq) return;
        pushWindowBackdrop(cssUrl, wb);
      });
    }
    void primeHostBackgroundsModule({ doc }).then(mod => {
      if (seq !== bgFallbackSyncSeq) return;
      if (mod) {
        syncHostBgModState(mod);
      } else {
        syncCtxBackgroundSettings(cssUrl);
        syncDomAndEvents(cssUrl, { flushSettings: true });
      }
    });
  }

  return {
    ok: true,
    changed: true,
    skipped: false,
    background: target,
    method: 'fallback_bg1',
    chatLocked,
  };
}

/**
 * 为当前生效主题执行配套《酒馆助手》全局脚本、酒馆原生全局正则与酒馆原生背景图的联动同步（完全幂等，无变化时零副作用）。
 */
export function syncThemeCompanionsForActiveTheme({
  getContext,
  store,
  doc = globalThis.document,
  root = globalThis,
  activeThemeOverride = '',
  force = false,
  forceBackground = false,
  explicitDisableScriptIds = [],
  explicitDisableRegexIds = [],
  explicitRestoreBackground = false,
  reloadChatOnRegexChange = true,
} = {}) {
  const current = store?.get?.();
  if (!current?.shellEnabled) {
    return {
      ok: true,
      skipped: true,
      reason: 'disabled',
      activeTheme: '',
      scriptsChanged: false,
      enabledScriptNames: [],
      disabledScriptNames: [],
      regexesChanged: false,
      enabledRegexNames: [],
      disabledRegexNames: [],
      backgroundChanged: false,
      backgroundName: '',
    };
  }

  const studio = normalizeAppearanceStudio(current.appearanceStudio);
  if (!force && !studio.companionAutoSync) {
    return {
      ok: true,
      skipped: true,
      reason: 'auto_sync_off',
      activeTheme: '',
      scriptsChanged: false,
      enabledScriptNames: [],
      disabledScriptNames: [],
      regexesChanged: false,
      enabledRegexNames: [],
      disabledRegexNames: [],
      backgroundChanged: false,
      backgroundName: '',
    };
  }

  const hostState = getHostThemeState({ getContext, doc });
  const activeTheme = String(activeThemeOverride || hostState.activeTheme || '').trim();
  const plan = computeCompanionTargetStates(studio, activeTheme, {
    explicitDisableScriptIds,
    explicitDisableRegexIds,
  });
  const activeCompanion = activeTheme ? studio.themeCompanions[activeTheme] || null : null;
  const desiredBg = String(activeCompanion?.background || '').trim();
  const anyThemeHasBg = Object.values(studio.themeCompanions).some(e => Boolean(e?.background));
  const shouldHandleBg = Boolean(
    desiredBg ||
      (studio.defaultBackground && (anyThemeHasBg || explicitRestoreBackground)),
  );

  if (plan.desiredScripts.size === 0 && plan.desiredRegexIds.size === 0 && !shouldHandleBg) {
    return {
      ok: true,
      skipped: true,
      reason: 'no_companions',
      activeTheme,
      scriptsChanged: false,
      enabledScriptNames: [],
      disabledScriptNames: [],
      regexesChanged: false,
      enabledRegexNames: [],
      disabledRegexNames: [],
      backgroundChanged: false,
      backgroundName: '',
    };
  }

  const scriptRes = applyTavernHelperScriptStates(plan.desiredScripts, { root });
  const regexRes = applyGlobalRegexStates(plan.desiredRegexIds, {
    getContext,
    doc,
    reloadChat: reloadChatOnRegexChange,
  });

  let backgroundChanged = false;
  let backgroundName = '';
  let backgroundRestored = false;
  let backgroundChatLocked = false;
  const backdropOverriddenByVibe = Boolean(
    current?.vibe?.backdropMode && current.vibe.backdropMode !== 'theme',
  );
  // 允许用户显式为纯 CSS / 透明系主题绑定酒馆内置透明背景 `__transparent.png`；
  // 而 defaultBackground 仍过滤透明占位，避免切到未绑背景的主题时误把脚本背景刷成空白。
  const validDesiredBg = desiredBg;
  const validDefaultBg = !isTransparentPlaceholderBackground(studio.defaultBackground)
    ? studio.defaultBackground
    : '';

  const scheduleBgPostReloadGuard = targetFile => {
    clearBgPostReloadGuards();
    if (!targetFile || !doc) return;
    const expectedUrl = buildHostBackgroundCssUrl(targetFile);
    const normalizedExpected = targetFile.replace(/^backgrounds\//i, '');
    const guardSeq = ++bgPostReloadGuardSeq;
    for (const delay of [260, 760]) {
      const tid = setTimeout(() => {
        if (guardSeq !== bgPostReloadGuardSeq) return;
        const liveCtx = typeof getContext === 'function' ? getContext() : null;
        if (liveCtx?.chatMetadata?.custom_background) return;
        const liveBg1 = doc?.getElementById?.('bg1');
        const curFile = extractBgFileFromCssUrl(liveBg1?.style?.backgroundImage);
        const drifted =
          !curFile ||
          isTransparentPlaceholderBackground(curFile) ||
          (curFile !== targetFile && curFile !== normalizedExpected);
        if (drifted) {
          if (liveBg1?.style) {
            liveBg1.style.backgroundImage = expectedUrl;
          }
          if (cachedHostBackgroundsMod?.background_settings) {
            cachedHostBackgroundsMod.background_settings.name = targetFile;
            cachedHostBackgroundsMod.background_settings.url = expectedUrl;
          }
          if (typeof cachedHostBackgroundsMod?.showBackgroundImage === 'function') {
            try {
              cachedHostBackgroundsMod.showBackgroundImage(expectedUrl);
            } catch {
              // ignore
            }
          }
          if (typeof cachedHostWindowBackdropMod?.applyWindowBackdrop === 'function') {
            try {
              cachedHostWindowBackdropMod.applyWindowBackdrop({ image: expectedUrl });
            } catch {
              // ignore
            }
          }
        }
      }, delay);
      bgPostReloadGuardTimers.push(tid);
    }
  };

  if (validDesiredBg) {
    const curBg = readCurrentHostBackground({ getContext, doc });
    if (!validDefaultBg && curBg && curBg !== validDesiredBg) {
      store.update(
        { appearanceStudio: normalizeAppearanceStudio({ ...studio, defaultBackground: curBg }) },
        { silent: true },
      );
    }
    const bgRes = selectHostBackgroundByFile(validDesiredBg, {
      getContext,
      doc,
      force: Boolean(forceBackground),
    });
    backgroundChatLocked = Boolean(bgRes.chatLocked);
    if (bgRes.ok && bgRes.changed) {
      backgroundChanged = true;
      backgroundName = validDesiredBg;
      if (
        !backgroundChatLocked &&
        !isTransparentPlaceholderBackground(validDesiredBg) &&
        (scriptRes.changed || regexRes.changed || forceBackground)
      ) {
        scheduleBgPostReloadGuard(validDesiredBg);
      }
    }
  } else if (studio.defaultBackground && (anyThemeHasBg || explicitRestoreBackground)) {
    clearBgPostReloadGuards();
    if (validDefaultBg) {
      const bgRes = selectHostBackgroundByFile(validDefaultBg, {
        getContext,
        doc,
        force: Boolean(forceBackground),
      });
      backgroundChatLocked = Boolean(bgRes.chatLocked);
      if (bgRes.ok && bgRes.changed) {
        backgroundChanged = true;
        backgroundName = validDefaultBg;
        backgroundRestored = true;
      }
    }
    // 无论原记录是有效壁纸还是旧版残留的 `__transparent.png`，还原/清理后一律清空 defaultBackground
    store.update(
      { appearanceStudio: normalizeAppearanceStudio({ ...studio, defaultBackground: '' }) },
      { silent: true },
    );
  }

  return {
    ok: Boolean(scriptRes.ok || regexRes.ok || backgroundChanged),
    skipped: false,
    activeTheme,
    scriptsChanged: Boolean(scriptRes.changed),
    enabledScriptNames: scriptRes.enabledNames || [],
    disabledScriptNames: scriptRes.disabledNames || [],
    scriptsUnavailable: scriptRes.reason === 'tavern_helper_unavailable',
    regexesChanged: Boolean(regexRes.changed),
    enabledRegexNames: regexRes.enabledNames || [],
    disabledRegexNames: regexRes.disabledNames || [],
    backgroundChanged,
    backgroundName,
    backgroundRestored,
    backgroundChatLocked,
    backgroundOverriddenByVibe: Boolean(validDesiredBg && backdropOverriddenByVibe),
  };
}

/**
 * 格式化联动提示短句（仅在实际发生脚本/正则/背景图切换变化时返回非空文本）。
 */
export function formatCompanionSyncToastNote(syncRes) {
  if (!syncRes || syncRes.skipped) return '';
  const parts = [];
  const sOn = syncRes.enabledScriptNames?.length || 0;
  const sOff = syncRes.disabledScriptNames?.length || 0;
  const rOn = syncRes.enabledRegexNames?.length || 0;
  const rOff = syncRes.disabledRegexNames?.length || 0;

  if (sOn > 0 && sOff > 0) parts.push(`开启 ${sOn} / 关闭 ${sOff} 项脚本`);
  else if (sOn > 0) parts.push(`开启 ${sOn} 项配套脚本`);
  else if (sOff > 0) parts.push(`关闭 ${sOff} 项旧主题脚本`);

  if (rOn > 0 && rOff > 0) parts.push(`开启 ${rOn} / 关闭 ${rOff} 条正则`);
  else if (rOn > 0) parts.push(`开启 ${rOn} 条配套正则`);
  else if (rOff > 0) parts.push(`关闭 ${rOff} 条旧主题正则`);

  if (syncRes.backgroundChanged) {
    const bgLabel = syncRes.backgroundRestored
      ? '已还原原默认背景图'
      : isTransparentPlaceholderBackground(syncRes.backgroundName)
        ? '已切换为透明背景'
        : '同步切换配套背景图';
    if (syncRes.backgroundOverriddenByVibe) {
      parts.push(`${bgLabel}（注意：Aa 排版已开独立背景，会盖住原生背景）`);
    } else if (syncRes.backgroundChatLocked) {
      parts.push(`${bgLabel}（当前对话已锁背景）`);
    } else {
      parts.push(bgLabel);
    }
  } else if (syncRes.backgroundChatLocked) {
    parts.push('本对话已锁定酒馆专属背景，未覆盖配套背景');
  }

  return parts.join('，');
}

/**
 * 解析当前应生效的日夜时段（'' 表示关闭，'day' 表示白天，'night' 表示夜间）。
 * 兼容常规白昼区间（如 07:00~19:00）与跨午夜区间（如夜间 02:00~14:00）。
 */
export function resolveDayNightPeriod(dayNightAuto, { now = new Date(), prefersDark = false } = {}) {
  const cfg = normalizeDayNightAuto(dayNightAuto);
  if (cfg.mode === 'off') return '';
  if (cfg.mode === 'system') return prefersDark ? 'night' : 'day';
  const dt = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
  const hour = dt.getHours();
  const { dayStartHour, nightStartHour } = cfg;
  if (dayStartHour === nightStartHour) return 'day';
  if (dayStartHour < nightStartHour) {
    return hour >= dayStartHour && hour < nightStartHour ? 'day' : 'night';
  }
  return hour >= nightStartHour && hour < dayStartHour ? 'night' : 'day';
}

/**
 * 将当前正在使用的「酒馆主题 + Aa 排版配色 + 日夜外观锁」存为白天或夜间方案。
 */
export function captureDayNightProfile({
  period = 'day',
  getContext,
  store,
  doc = globalThis.document,
} = {}) {
  const slot = period === 'night' ? 'night' : period === 'day' ? 'day' : '';
  if (!slot || !store) return { ok: false, reason: 'invalid_period' };

  const current = store.get();
  const studio = normalizeAppearanceStudio(current.appearanceStudio);
  const hostState = getHostThemeState({ getContext, doc });
  const profile = {
    theme: hostState.activeTheme || '',
    vibe: normalizeVibeSnapshot(current.vibe, { omitLargeDataUrl: true }),
    colorSchemeLock: studio.colorSchemeLock || 'auto',
  };
  const field = slot === 'night' ? 'nightProfile' : 'dayProfile';
  const nextStudio = normalizeAppearanceStudio({
    ...studio,
    dayNightAuto: {
      ...studio.dayNightAuto,
      [field]: profile,
    },
  });
  store.update({ appearanceStudio: nextStudio }, { silent: true });
  return {
    ok: true,
    period: slot,
    profile: nextStudio.dayNightAuto[field],
    appearanceStudio: nextStudio,
  };
}

/**
 * 清空已录入的白天或夜间方案。
 */
export function clearDayNightProfile({ period = 'day', store } = {}) {
  const slot = period === 'night' ? 'night' : period === 'day' ? 'day' : '';
  if (!slot || !store) return { ok: false, reason: 'invalid_period' };

  const current = store.get();
  const studio = normalizeAppearanceStudio(current.appearanceStudio);
  const field = slot === 'night' ? 'nightProfile' : 'dayProfile';
  const nextStudio = normalizeAppearanceStudio({
    ...studio,
    dayNightAuto: {
      ...studio.dayNightAuto,
      [field]: null,
    },
  });
  store.update({ appearanceStudio: nextStudio }, { silent: true });
  return { ok: true, period: slot, appearanceStudio: nextStudio };
}

/**
 * 立即应用已录入的白天或夜间方案：
 * - 当 `respectCharBinding` 为 true（自动切换态）且当前角色卡已绑定专属主题或专属 Aa 排版时，
 *   对应维度尊重角色专属不被覆盖，但会静默刷新全局默认基线（切回未绑卡时即刻衔接最新日夜方案）；
 * - 若两套方案中任一套保存了显式「日夜外观锁」(light/dark)，切换时一并同步；否则不触碰用户手动日夜锁。
 */
export function applyDayNightProfileNow({
  period = 'day',
  getContext,
  store,
  doc = globalThis.document,
  baselineTracker = null,
  respectCharBinding = true,
  force = false,
  onAsyncApplied = null,
} = {}) {
  const slot = period === 'night' ? 'night' : period === 'day' ? 'day' : '';
  if (!slot || !store) {
    return { ok: false, applied: false, period: '', reason: 'invalid_period' };
  }

  const current = store.get();
  const studio = normalizeAppearanceStudio(current.appearanceStudio);
  const cfg = studio.dayNightAuto;
  const profile = slot === 'night' ? cfg.nightProfile : cfg.dayProfile;
  if (!profile) {
    return { ok: false, applied: false, period: slot, reason: 'profile_missing' };
  }

  const ctx = typeof getContext === 'function' ? getContext() : null;
  const inChat = hasActiveChatSelection(ctx);
  const entityKey = inChat ? buildAppearanceEntityKey(ctx) : '';
  const charBinding = entityKey ? studio.charBindings[entityKey] || null : null;
  const skipTheme = Boolean(respectCharBinding && charBinding?.theme);
  const skipVibe = Boolean(respectCharBinding && charBinding?.vibe);

  const dayLock = cfg.dayProfile?.colorSchemeLock || 'auto';
  const nightLock = cfg.nightProfile?.colorSchemeLock || 'auto';
  const managesSchemeLock = dayLock !== 'auto' || nightLock !== 'auto';
  const desiredLock = profile.colorSchemeLock || 'auto';
  const nextColorSchemeLock =
    managesSchemeLock && !skipTheme ? desiredLock : studio.colorSchemeLock;
  const schemeChanged = nextColorSchemeLock !== studio.colorSchemeLock;

  const hostState = getHostThemeState({ getContext, doc });
  let themeChanged = false;
  let themeMissing = false;
  let retryNeeded = false;
  let companionSyncRes = null;

  if (!skipTheme && profile.theme) {
    const selectDrifted = Boolean(hostState.selectTheme && hostState.selectTheme !== profile.theme);
    let themeAsyncPending = false;
    let deferredCompanionDone = false;
    let deferredFallbackTimer = 0;

    const runDeferredCompanions = () => {
      if (deferredCompanionDone) return;
      deferredCompanionDone = true;
      if (deferredFallbackTimer) {
        clearTimeout(deferredFallbackTimer);
        deferredFallbackTimer = 0;
      }
      syncThemeCompanionsForActiveTheme({
        getContext,
        store,
        doc,
        activeThemeOverride: profile.theme,
        forceBackground: true,
      });
    };

    if (force || profile.theme !== hostState.activeTheme || selectDrifted) {
      const res = selectHostThemeByName(profile.theme, {
        getContext,
        doc,
        force: Boolean(force || selectDrifted),
        onAsyncApplied: info => {
          if (info?.applied !== false) {
            if (themeAsyncPending) {
              runDeferredCompanions();
            } else {
              syncThemeCompanionsForActiveTheme({
                getContext,
                store,
                doc,
                activeThemeOverride: profile.theme,
                forceBackground: true,
              });
            }
          }
          onAsyncApplied?.(info);
        },
      });
      if (res.ok && !res.skipped) {
        themeChanged = true;
        themeAsyncPending = Boolean(res.asyncPending);
      } else if (res.reason === 'theme_not_found') {
        themeMissing = true;
      } else if (res.retryNeeded) {
        retryNeeded = true;
      }
    }
    if (!themeMissing && !retryNeeded) {
      if (themeAsyncPending) {
        // 异步加载主题时延后同步配套壁纸，杜绝 seq=1 与 onAsyncApplied 的 seq=2 互抢把壁纸取消掉
        deferredFallbackTimer = setTimeout(() => {
          deferredFallbackTimer = 0;
          runDeferredCompanions();
        }, 650);
      } else {
        companionSyncRes = syncThemeCompanionsForActiveTheme({
          getContext,
          store,
          doc,
          activeThemeOverride: profile.theme,
          forceBackground: Boolean(force || themeChanged),
        });
      }
    }
  }

  // 重读最新 appearanceStudio，保留刚刚 syncThemeCompanionsForActiveTheme 写入的 defaultBackground，杜绝旧快照覆写抹掉默认壁纸
  const latestStudio = normalizeAppearanceStudio(store.get().appearanceStudio);
  const nextStudio = normalizeAppearanceStudio({
    ...latestStudio,
    defaultTheme: profile.theme || latestStudio.defaultTheme,
    defaultVibe: profile.vibe
      ? normalizeVibeSnapshot(profile.vibe, { omitLargeDataUrl: true })
      : latestStudio.defaultVibe,
    colorSchemeLock: nextColorSchemeLock,
  });

  const patch = { appearanceStudio: nextStudio };
  let vibeChanged = false;
  if (!skipVibe && profile.vibe) {
    const desiredVibe = normalizeVibeSnapshot(profile.vibe);
    if (JSON.stringify(desiredVibe) !== JSON.stringify(current.vibe)) {
      patch.vibe = desiredVibe;
      vibeChanged = true;
    }
  }

  store.update(patch, { silent: !(vibeChanged || schemeChanged) });

  if (!skipTheme && !skipVibe) {
    const latestHost = getHostThemeState({ getContext, doc });
    baselineTracker?.capture?.({
      themeName: profile.theme || latestHost.activeTheme,
      vibeSnapshot: store.get().vibe,
      key: entityKey,
    });
  }

  return {
    ok: !themeMissing && !retryNeeded,
    applied: Boolean(themeChanged || vibeChanged || schemeChanged),
    period: slot,
    themeChanged,
    vibeChanged,
    schemeChanged,
    themeMissing,
    retryNeeded,
    skippedByCharBinding: Boolean(skipTheme || skipVibe),
    companionSyncRes,
    profile,
  };
}

/**
 * 按当前时间或系统深浅色检测是否需要触发日夜自动切换（幂等且不干扰同一时段内的手动切主题）。
 */
export function syncDayNightAppearanceIfNeeded({
  getContext,
  store,
  doc = globalThis.document,
  root = globalThis,
  baselineTracker = null,
  now = new Date(),
  force = false,
  lastAppliedPeriod = '',
} = {}) {
  const current = store?.get?.();
  if (!current?.shellEnabled) {
    return { ok: false, applied: false, period: '', reason: 'disabled' };
  }
  const studio = normalizeAppearanceStudio(current.appearanceStudio);
  const cfg = studio.dayNightAuto;
  if (cfg.mode === 'off') {
    return { ok: false, applied: false, period: '', reason: 'mode_off' };
  }

  let prefersDark = false;
  try {
    prefersDark = Boolean(root?.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
  } catch {
    prefersDark = false;
  }

  const period = resolveDayNightPeriod(cfg, { now, prefersDark });
  if (!period) {
    return { ok: false, applied: false, period: '', reason: 'mode_off' };
  }
  if (!force && lastAppliedPeriod && lastAppliedPeriod === period) {
    return { ok: true, applied: false, period, reason: 'already_in_period' };
  }

  return applyDayNightProfileNow({
    period,
    getContext,
    store,
    doc,
    baselineTracker,
    respectCharBinding: true,
  });
}
