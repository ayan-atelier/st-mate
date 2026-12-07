/**
 * SillyTavern 伴侣 (st-mate) · 切卡自动绑定美化引擎（酒馆界面美化主题 + 伴侣 Aa 排版配色二合一）
 * 设计准则：
 * 1. 每张角色卡（char:<avatar>）或群聊（group:<id>）可绑定：
 *    - 酒馆原生「界面美化主题」（#themes 下拉中的任意已保存主题，如《观月札记》《天气预报·雪》）；
 *    - 伴侣「Aa 页面排版与背景」专属快照（字体、字号/行高/间距、正文/对白/斜体颜色与样式、底图氛围等）；
 *    二者可一键双绑，也可单独绑定其中一项。
 * 2. 切进已绑定角色卡前自动保存当前全局默认主题与默认 Aa 排版；切到未绑定卡或返回首页时无缝还原全局默认，绝不串染；
 * 3. 在已绑定 Aa 排版的角色卡内微调滑块或配色时，自动同步更新该卡专属快照且绝不污染全局默认 Aa；
 * 4. 切卡调度器采用微延迟防重入 + 最新序号优先，极速连切多卡绝不乱闪。
 */

import { hasActiveChatSelection } from '../core/env.js?v=0.9.70';
import {
  normalizeAppearanceStudio,
  normalizeVibeSnapshot,
} from '../core/schema.js?v=0.9.70';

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

/**
 * 读取酒馆当前界面主题列表与当前生效主题名称。
 */
export function getHostThemeState({ getContext, doc = globalThis.document } = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const sel = doc?.getElementById?.('themes') || null;
  const themeNames = [];
  const seen = new Set();

  if (sel) {
    const opts = sel.options ? [...sel.options] : [...(sel.children || [])];
    for (const opt of opts) {
      const val = String(opt?.value ?? opt?.textContent ?? '').trim();
      if (!val || seen.has(val)) continue;
      seen.add(val);
      themeNames.push(val);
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

/**
 * 通过酒馆原生 `#themes` 下拉与 jQuery/DOM 事件安全切换已保存的界面美化主题。
 * 保留 `<option>` 原始未裁剪的 `value`（避免带前后空格的主题名被 `.trim()` 截断导致 jQuery `.val()` 失配静默不切）。
 */
export function selectHostThemeByName(
  targetThemeName,
  { getContext, doc = globalThis.document, force = false } = {},
) {
  const rawTarget = String(targetThemeName ?? '');
  const target = rawTarget.trim();
  if (!target) return { ok: false, skipped: true, reason: 'empty_target' };

  const ctx = typeof getContext === 'function' ? getContext() : null;
  const hostState = getHostThemeState({ getContext, doc });
  const selectAligned = !hostState.selectTheme || hostState.selectTheme === target;
  if (!force && hostState.activeTheme === target && selectAligned) {
    return { ok: true, skipped: true, themeName: target };
  }

  const sel = doc?.getElementById?.('themes') || null;
  if (!sel) {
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

  if (ctx?.powerUserSettings && typeof ctx.powerUserSettings === 'object') {
    ctx.powerUserSettings.theme = rawVal;
  }

  const jq = globalThis.jQuery || globalThis.$ || null;
  let dispatchedViaJq = false;
  if (typeof jq === 'function') {
    try {
      const $sel = jq(sel);
      if (hasExplicitVal) {
        $sel.val(rawVal);
      }
      if ('selected' in matched) {
        matched.selected = true;
      }
      $sel.trigger('change');
      dispatchedViaJq = true;
    } catch {
      dispatchedViaJq = false;
    }
  }
  if (!dispatchedViaJq && typeof sel.dispatchEvent === 'function') {
    try {
      const evt =
        typeof globalThis.Event === 'function'
          ? new globalThis.Event('change', { bubbles: true })
          : { type: 'change', target: sel };
      sel.dispatchEvent(evt);
    } catch {
      // ignore synthetic event error
    }
  }

  ctx?.saveSettingsDebounced?.();
  return { ok: true, skipped: false, themeName: rawVal.trim() || target };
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
    defaultTheme: nextDefaultTheme,
    defaultVibe: nextDefaultVibe,
    activeBoundKey: key,
    charBindings: nextBindings,
  });
  store.update({ appearanceStudio: nextStudio }, { silent: true });

  let themeSwitchRes = null;
  if (chosenTheme && chosenTheme !== hostState.activeTheme) {
    themeSwitchRes = selectHostThemeByName(chosenTheme, { getContext, doc });
  }

  return {
    ok: true,
    entityKey: key,
    binding: nextStudio.charBindings[key],
    themeSwitchRes,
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
    defaultTheme: nextDefaultTheme,
    defaultVibe: nextDefaultVibe,
    activeBoundKey: key,
    charBindings: nextBindings,
  });
  store.update({ appearanceStudio: nextStudio }, { silent: true });

  const targetThemeToApply = cleanTheme || nextStudio.defaultTheme || '';
  let themeSwitchRes = null;
  if (targetThemeToApply) {
    themeSwitchRes = selectHostThemeByName(targetThemeToApply, { getContext, doc });
  }

  return {
    ok: true,
    entityKey: key,
    binding: nextStudio.charBindings[key] || null,
    themeSwitchRes,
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
  if (wasActiveHere && prevBinding?.theme && studio.defaultTheme) {
    const res = selectHostThemeByName(studio.defaultTheme, { getContext, doc });
    if (res.ok) restoredTheme = studio.defaultTheme;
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
  if (binding.theme) {
    themeSwitchRes = selectHostThemeByName(binding.theme, { getContext, doc, force: true });
  }

  const nextStudio = normalizeAppearanceStudio({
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
    baselineTracker?.capture?.({
      themeName: latestHost.activeTheme,
      vibeSnapshot: store.get().vibe,
      key: entityKey,
    });

    onApplied?.({
      mode: 'restored',
      entityKey,
      themeName: shouldRestoreTheme ? studio.defaultTheme : latestHost.activeTheme,
      themeChanged,
      vibeChanged,
    });
    return {
      changed: true,
      mode: 'restored',
      entityKey,
      themeName: shouldRestoreTheme ? studio.defaultTheme : latestHost.activeTheme,
      themeChanged,
      vibeChanged,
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
