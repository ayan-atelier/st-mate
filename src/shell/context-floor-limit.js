/**
 * SillyTavern 伴侣 (st-mate) · 限制发给 AI 的上下文楼层（自动隐藏超限旧楼 · 省 Token）
 * 设计准则：
 * 1. 默认完全关闭，不开启绝不触碰任何历史楼层；
 * 2. 100% 走酒馆原生 `is_system = true` + 单次 `saveChat()`（绝不删除消息、不破坏存档，随时一键「恢复全部可见」）；
 * 3. 严禁反手取消用户自己在保留窗口内手动隐藏的单楼；默认保护第 0 楼（开场白与 0 楼卡片状态栏）；
 * 4. 支持「仅本对话」独立设置/豁免与「全局默认」两级规则，随配置备份自动迁移。
 */

import { createIconNode, svgMarkup } from '../core/icons.js?v=1.0.8';
import { closeAllNativeDrawers, toastMessage } from './host-actions.js?v=1.0.8';

export const CONTEXT_FLOOR_LIMIT_PRESETS = Object.freeze([10, 20, 30, 50]);

export function clampKeepLastFloors(raw, fallback = 20) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(500, Math.max(1, Math.round(num)));
}

/**
 * 为当前对话构造稳定唯一键，用于单对话独立开关/豁免。
 */
export function getContextLimitChatKey(ctx) {
  if (!ctx || typeof ctx !== 'object') return '';
  const chatId = typeof ctx.chatId === 'string' ? ctx.chatId.trim() : '';
  if (ctx.groupId) {
    const gid = String(ctx.groupId).trim();
    return chatId ? `group:${gid}:${chatId}` : `group:${gid}`;
  }
  const cid = ctx.characterId;
  if (cid !== undefined && cid !== null && cid !== '' && ctx.characters?.[cid]) {
    const ch = ctx.characters[cid];
    const avatar = String(ch?.avatar || cid).trim();
    return chatId ? `char:${avatar}:${chatId}` : `char:${avatar}`;
  }
  return '';
}

/**
 * 解析当前对话实际生效的楼层限制规则（单对话覆盖 > 全局默认）。
 */
export function resolveEffectiveContextLimit(rawCfg = {}, chatKey = '') {
  const cfg = rawCfg && typeof rawCfg === 'object' ? rawCfg : {};
  const overrides =
    cfg.chatOverrides && typeof cfg.chatOverrides === 'object' ? cfg.chatOverrides : {};
  const cleanKey = typeof chatKey === 'string' ? chatKey.trim() : '';
  const ov = cleanKey && overrides[cleanKey] && typeof overrides[cleanKey] === 'object'
    ? overrides[cleanKey]
    : null;

  const globalKeep = clampKeepLastFloors(cfg.keepLast, 20);
  const globalKeepFirst = cfg.keepFirstFloor !== false;
  const globalAuto = cfg.autoEnforce !== false;

  if (ov) {
    return {
      enabled: Boolean(ov.enabled),
      keepLast: ov.keepLast !== undefined ? clampKeepLastFloors(ov.keepLast, globalKeep) : globalKeep,
      keepFirstFloor:
        typeof ov.keepFirstFloor === 'boolean' ? ov.keepFirstFloor : globalKeepFirst,
      autoEnforce: globalAuto,
      isChatOverride: true,
      hasActiveChat: Boolean(cleanKey),
      chatKey: cleanKey,
    };
  }

  return {
    enabled: Boolean(cfg.enabled),
    keepLast: globalKeep,
    keepFirstFloor: globalKeepFirst,
    autoEnforce: globalAuto,
    isChatOverride: false,
    hasActiveChat: Boolean(cleanKey),
    chatKey: cleanKey,
  };
}

/**
 * 纯函数计算当前对话的隐藏方案：
 * - 保留最后 `keepLast` 楼（索引 `[total - keepLast, total - 1]`）
 * - 若 `keepFirstFloor === true`，额外始终保护第 0 楼（开场白 / 0 楼美化状态栏）
 * - 仅返回尚未隐藏 (`!msg.is_system`) 且应自动隐藏的旧楼索引，绝不触碰保留窗口内用户手动隐藏的楼层
 */
export function computeFloorHidePlan(chat, rule = {}) {
  const list = Array.isArray(chat) ? chat : [];
  const total = list.length;
  const keepLast = clampKeepLastFloors(rule.keepLast, 20);
  const keepFirstFloor = rule.keepFirstFloor !== false;

  let visibleCount = 0;
  let hiddenCount = 0;
  let restorableHiddenCount = 0;
  for (const msg of list) {
    if (!msg) continue;
    if (msg.is_system) {
      hiddenCount += 1;
      if (!msg.extra?.uses_system_ui) {
        restorableHiddenCount += 1;
      }
    } else {
      visibleCount += 1;
    }
  }

  const windowStart = Math.max(0, total - keepLast);
  const toHideIndices = [];
  const allOutOfWindowIndices = [];

  for (let i = 0; i < windowStart; i += 1) {
    const msg = list[i];
    if (!msg) continue;
    if (keepFirstFloor && i === 0) continue;
    allOutOfWindowIndices.push(i);
    if (!msg.is_system) {
      toHideIndices.push(i);
    }
  }

  const firstFloorHidden = Boolean(
    total > 0 && list[0] && list[0].is_system && !list[0].extra?.uses_system_ui,
  );
  const firstFloorProtectedButHidden = Boolean(keepFirstFloor && firstFloorHidden);

  return {
    total,
    visibleCount,
    hiddenCount,
    restorableHiddenCount,
    windowStart,
    keepLast,
    keepFirstFloor,
    firstFloorHidden,
    firstFloorProtectedButHidden,
    allOutOfWindowIndices,
    toHideIndices,
  };
}

function syncMesDomHiddenFlag(doc, mesId, hidden) {
  if (!doc) return;
  const chatEl = doc.getElementById?.('chat') || doc;
  const targetStr = String(mesId);
  let row = null;
  if (typeof chatEl.querySelector === 'function') {
    row = chatEl.querySelector(`.mes[mesid="${targetStr}"]`);
  }
  if (!row && typeof chatEl.querySelectorAll === 'function') {
    for (const el of chatEl.querySelectorAll('.mes')) {
      if (String(el?.getAttribute?.('mesid') ?? '') === targetStr) {
        row = el;
        break;
      }
    }
  }
  if (row && typeof row.setAttribute === 'function') {
    row.setAttribute('is_system', String(Boolean(hidden)));
  }
}

let hostHideChatRangePromise = null;

function resolveHostChatsModuleHref(doc) {
  try {
    const base = doc?.baseURI || globalThis.location?.href || '';
    if (!base || !/^https?:|^tauri:|^capacitor:/i.test(base)) return '';
    return new URL('scripts/chats.js', base).href;
  } catch {
    return '';
  }
}

async function loadHostHideChatMessageRange(doc) {
  const href = resolveHostChatsModuleHref(doc);
  if (!href) return null;
  if (!hostHideChatRangePromise) {
    hostHideChatRangePromise = import(href)
      .then(mod => (typeof mod?.hideChatMessageRange === 'function' ? mod.hideChatMessageRange : null))
      .catch(() => null);
  }
  return hostHideChatRangePromise;
}

export function groupContiguousFloorIndices(indices) {
  const sorted = [...new Set((indices || []).filter(n => Number.isInteger(n) && n >= 0))].sort(
    (a, b) => a - b,
  );
  if (sorted.length === 0) return [];
  const ranges = [];
  let start = sorted[0];
  let end = sorted[0];
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      ranges.push([start, end]);
      start = sorted[i];
      end = sorted[i];
    }
  }
  ranges.push([start, end]);
  return ranges;
}

async function applyHostFloorVisibilityIndices({
  ctx,
  doc,
  indices,
  hide,
  hideRangeFn = null,
}) {
  const chat = Array.isArray(ctx?.chat) ? ctx.chat : null;
  if (!chat || !indices.length) return false;
  const ranges = groupContiguousFloorIndices(indices);
  if (ranges.length === 0) return false;

  const targetHidden = Boolean(hide);
  const hostFn =
    typeof hideRangeFn === 'function'
      ? hideRangeFn
      : typeof ctx?.hideChatMessageRange === 'function'
        ? ctx.hideChatMessageRange
        : await loadHostHideChatMessageRange(doc);

  let usedHostRange = false;
  if (typeof hostFn === 'function') {
    try {
      for (const [start, end] of ranges) {
        await hostFn(start, end, !targetHidden);
      }
      usedHostRange = true;
    } catch {
      usedHostRange = false;
    }
  }

  let neededManualSync = !usedHostRange;
  for (const idx of indices) {
    const msg = chat[idx];
    if (!msg) continue;
    if (Boolean(msg.is_system) !== targetHidden) {
      msg.is_system = targetHidden;
      neededManualSync = true;
    }
    syncMesDomHiddenFlag(doc, idx, targetHidden);
  }

  if (neededManualSync && typeof ctx?.saveChat === 'function') {
    await ctx.saveChat();
  }
  return true;
}

/**
 * 将超出保留楼层数的旧楼设为酒馆原生隐藏（`is_system = true`）并单次保存聊天。
 * 优先走宿主/TauriTavern 原生 `hideChatMessageRange`，确保桌面端与 TT `ChatSurface` 完全同步。
 */
export async function applyContextFloorHidePlan({
  getContext,
  doc = globalThis.document,
  rule,
  hideRangeFn = null,
}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const chat = Array.isArray(ctx?.chat) ? ctx.chat : null;
  if (!chat || chat.length === 0) {
    return { ok: true, changed: false, hiddenCount: 0, total: 0 };
  }

  const plan = computeFloorHidePlan(chat, rule);
  if (plan.toHideIndices.length === 0) {
    return { ok: true, changed: false, hiddenCount: 0, total: plan.total };
  }

  await applyHostFloorVisibilityIndices({
    ctx,
    doc,
    indices: plan.toHideIndices,
    hide: true,
    hideRangeFn,
  });

  return {
    ok: true,
    changed: true,
    hiddenCount: plan.toHideIndices.length,
    firstHidden: plan.toHideIndices[0],
    lastHidden: plan.toHideIndices[plan.toHideIndices.length - 1],
    total: plan.total,
  };
}

/**
 * 恢复当前对话中指定楼层（默认为第 0 楼开场白）对 AI 可见。
 */
export async function unhideChatFloor({
  getContext,
  doc = globalThis.document,
  index = 0,
  hideRangeFn = null,
}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const chat = Array.isArray(ctx?.chat) ? ctx.chat : null;
  const targetIdx = Number.isInteger(index) ? index : Math.trunc(Number(index));
  if (!chat || targetIdx < 0 || targetIdx >= chat.length) {
    return { ok: true, changed: false, index: targetIdx };
  }
  const msg = chat[targetIdx];
  if (!msg || !msg.is_system || msg.extra?.uses_system_ui) {
    return { ok: true, changed: false, index: targetIdx };
  }
  await applyHostFloorVisibilityIndices({
    ctx,
    doc,
    indices: [targetIdx],
    hide: false,
    hideRangeFn,
  });
  return { ok: true, changed: true, index: targetIdx };
}

/**
 * 一键恢复当前对话所有已隐藏楼层对 AI 可见（跳过纯系统 UI 提示条目 `extra.uses_system_ui === true`）。
 * 优先走宿主/TauriTavern 原生 `hideChatMessageRange`，确保桌面端与 TT `ChatSurface` 彻底同步恢复。
 */
export async function unhideAllChatFloors({
  getContext,
  doc = globalThis.document,
  hideRangeFn = null,
}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const chat = Array.isArray(ctx?.chat) ? ctx.chat : null;
  if (!chat || chat.length === 0) {
    return { ok: true, changed: false, restoredCount: 0, total: 0 };
  }

  const restoreIndices = [];
  for (let i = 0; i < chat.length; i += 1) {
    const msg = chat[i];
    if (!msg || !msg.is_system) continue;
    if (msg.extra?.uses_system_ui) continue;
    restoreIndices.push(i);
  }

  if (restoreIndices.length > 0) {
    await applyHostFloorVisibilityIndices({
      ctx,
      doc,
      indices: restoreIndices,
      hide: false,
      hideRangeFn,
    });
  }

  return {
    ok: true,
    changed: restoreIndices.length > 0,
    restoredCount: restoreIndices.length,
    total: chat.length,
  };
}

export function createContextFloorLimitController({
  root = globalThis,
  getContext,
  store,
  notify = toastMessage,
  onOpenStateChange = null,
} = {}) {
  let dialogEl = null;
  let scopeTab = 'chat'; // 'chat' | 'global'
  let escHandler = null;
  let enforcing = false;

  function el(doc, tag, className = '', text = '') {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function isOpen() {
    return Boolean(dialogEl && dialogEl.isConnected);
  }

  function close() {
    if (!dialogEl) return;
    dialogEl.remove?.();
    dialogEl = null;
    if (escHandler) {
      root?.document?.removeEventListener?.('keydown', escHandler);
      escHandler = null;
    }
    onOpenStateChange?.(false);
  }

  async function enforceIfActive({ silent = true } = {}) {
    if (enforcing) return { ok: true, changed: false, hiddenCount: 0 };
    const settings = store?.get?.();
    if (!settings?.shellEnabled) return { ok: true, changed: false, hiddenCount: 0 };
    const ctx = getContext?.();
    const chatKey = getContextLimitChatKey(ctx);
    if (!chatKey || !Array.isArray(ctx?.chat) || ctx.chat.length === 0) {
      return { ok: true, changed: false, hiddenCount: 0 };
    }
    const effective = resolveEffectiveContextLimit(settings.contextFloorLimit, chatKey);
    if (!effective.enabled || !effective.autoEnforce) {
      return { ok: true, changed: false, hiddenCount: 0 };
    }
    enforcing = true;
    try {
      const res = await applyContextFloorHidePlan({
        getContext,
        doc: root?.document,
        rule: effective,
      });
      if (res.changed && !silent) {
        notify?.(
          `已自动隐藏超出最近 ${effective.keepLast} 楼的 ${res.hiddenCount} 条旧楼（不发给 AI）`,
          'info',
        );
      }
      if (res.changed && isOpen()) {
        renderDialog();
      }
      return res;
    } finally {
      enforcing = false;
    }
  }

  function writeGlobalPatch(patch) {
    const cur = store?.get?.()?.contextFloorLimit || {};
    store?.update?.({
      contextFloorLimit: {
        ...cur,
        ...patch,
      },
    });
  }

  function writeChatOverride(chatKey, nextOverrideOrNull) {
    if (!chatKey) return;
    const cur = store?.get?.()?.contextFloorLimit || {};
    const nextOverrides = { ...(cur.chatOverrides || {}) };
    if (nextOverrideOrNull === null) {
      delete nextOverrides[chatKey];
    } else {
      nextOverrides[chatKey] = nextOverrideOrNull;
    }
    store?.update?.({
      contextFloorLimit: {
        ...cur,
        chatOverrides: nextOverrides,
      },
    });
  }

  function renderDialog() {
    const doc = root?.document;
    if (!doc || !dialogEl) return;

    const settings = store?.get?.() || {};
    const cfg = settings.contextFloorLimit || {};
    const ctx = getContext?.();
    const chat = Array.isArray(ctx?.chat) ? ctx.chat : [];
    const chatKey = getContextLimitChatKey(ctx);
    const hasChat = Boolean(chatKey && chat.length > 0);
    const effective = resolveEffectiveContextLimit(cfg, chatKey);

    if (!hasChat && scopeTab === 'chat') {
      scopeTab = 'global';
    }

    const panel = dialogEl.querySelector?.('.stm-cfl-panel');
    if (!panel) return;
    panel.replaceChildren();

    // 1. 头部
    const head = el(doc, 'div', 'stm-dialog-header');
    const titleWrap = el(doc, 'div', 'stm-cfl-head-left');
    titleWrap.append(
      createIconNode(doc, 'eyeoff', 'stm-row-icon'),
      el(doc, 'strong', 'stm-dialog-title', '限制发给 AI 的楼层'),
    );
    const closeBtn = el(doc, 'button', 'stm-dialog-close stm-cfl-close-btn');
    closeBtn.type = 'button';
    closeBtn.title = '关闭';
    closeBtn.setAttribute('aria-label', '关闭');
    closeBtn.innerHTML = svgMarkup('close');
    closeBtn.addEventListener('click', close);
    head.append(titleWrap, closeBtn);
    panel.append(head);

    const body = el(doc, 'div', 'stm-dialog-body stm-cfl-body');

    body.append(
      el(
        doc,
        'p',
        'stm-cfl-intro',
        '仅保留最近 N 楼发给 AI，更早的旧楼自动设为酒馆原生隐藏（省 Token、控上下文，绝不删除存档，随时可一键恢复可见）。',
      ),
    );

    // 2. 当前对话实况条
    const planNow = computeFloorHidePlan(chat, effective);
    const statCard = el(doc, 'div', 'stm-cfl-stat-card');
    if (hasChat) {
      statCard.append(
        el(
          doc,
          'div',
          'stm-cfl-stat-main',
          `当前对话共 ${planNow.total} 楼 · 对 AI 可见 ${planNow.visibleCount} 楼 · 已隐藏 ${planNow.hiddenCount} 楼`,
        ),
      );
      const statusText = effective.enabled
        ? `当前生效：${effective.isChatOverride ? '本对话独立规则' : '跟随全局默认'}（保留最近 ${effective.keepLast} 楼${effective.keepFirstFloor ? ' + 第 0 楼' : ''}）`
        : `当前未开启限制${effective.isChatOverride ? '（本对话已单独豁免）' : ''}`;
      statCard.append(el(doc, 'div', 'stm-cfl-stat-sub', statusText));
    } else {
      statCard.append(
        el(doc, 'div', 'stm-cfl-stat-main', '当前未进入对话'),
        el(doc, 'div', 'stm-cfl-stat-sub', '可先配置全局默认规则，进入任意对话后自动按规则生效'),
      );
    }
    body.append(statCard);

    // 3. 作用域双页签（仅本对话 | 全局默认）
    if (hasChat) {
      const scopeRow = el(doc, 'div', 'stm-tidy-subtabs stm-cfl-scope-tabs');
      for (const [id, label] of [
        ['chat', effective.isChatOverride ? '仅本对话 · 已独立' : '仅本对话'],
        ['global', cfg.enabled ? '全局默认 · 已开' : '全局默认'],
      ]) {
        const btn = el(
          doc,
          'button',
          `stm-tidy-subtab stm-cfl-scope-btn${scopeTab === id ? ' is-active' : ''}`,
          label,
        );
        btn.type = 'button';
        btn.dataset.cflScope = id;
        btn.addEventListener('click', () => {
          scopeTab = id;
          renderDialog();
        });
        scopeRow.append(btn);
      }
      body.append(scopeRow);
    }

    const editingChat = scopeTab === 'chat' && hasChat;
    const activeRule = editingChat
      ? effective
      : {
          enabled: Boolean(cfg.enabled),
          keepLast: clampKeepLastFloors(cfg.keepLast, 20),
          keepFirstFloor: cfg.keepFirstFloor !== false,
          autoEnforce: cfg.autoEnforce !== false,
        };

    const commitRuleChange = patch => {
      if (editingChat) {
        const next = {
          enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : activeRule.enabled,
          keepLast:
            patch.keepLast !== undefined
              ? clampKeepLastFloors(patch.keepLast, activeRule.keepLast)
              : activeRule.keepLast,
          keepFirstFloor:
            patch.keepFirstFloor !== undefined
              ? Boolean(patch.keepFirstFloor)
              : activeRule.keepFirstFloor,
        };
        writeChatOverride(chatKey, next);
      } else {
        writeGlobalPatch(patch);
      }
      renderDialog();
    };

    // 4. 规则配置卡片
    const formCard = el(doc, 'div', 'stm-cfl-card');

    // 开关行
    const enableRow = el(doc, 'div', 'stm-cfl-row');
    const enableCopy = el(doc, 'div', 'stm-cfl-row-copy');
    enableCopy.append(
      el(doc, 'strong', 'stm-cfl-row-title', editingChat ? '为本对话开启楼层限制' : '全局默认开启楼层限制'),
      el(
        doc,
        'span',
        'stm-cfl-row-desc',
        editingChat
          ? '只影响当前这条存档，关闭可单独豁免全局规则'
          : '对未单独设置的所有对话生效（默认关闭）',
      ),
    );
    const enableWrap = el(doc, 'label', 'stm-switch-toggle-wrap');
    const enableInput = el(doc, 'input', 'stm-switch-input stm-cfl-enable-input');
    enableInput.type = 'checkbox';
    enableInput.checked = Boolean(activeRule.enabled);
    enableInput.addEventListener('change', () => {
      commitRuleChange({ enabled: enableInput.checked });
    });
    enableWrap.append(enableInput, el(doc, 'span', 'stm-switch-track'));
    enableRow.append(enableCopy, enableWrap);
    formCard.append(enableRow);

    if (editingChat && effective.isChatOverride) {
      const resetOvRow = el(doc, 'div', 'stm-cfl-inline-note');
      resetOvRow.append(el(doc, 'span', '', '本对话当前使用独立设置'));
      const followBtn = el(doc, 'button', 'stm-text-btn stm-cfl-follow-global-btn', '改回跟随全局');
      followBtn.type = 'button';
      followBtn.addEventListener('click', () => {
        writeChatOverride(chatKey, null);
        renderDialog();
      });
      resetOvRow.append(followBtn);
      formCard.append(resetOvRow);
    }

    // 保留楼层数快捷档 + 自定义输入
    const numBlock = el(doc, 'div', 'stm-cfl-num-block');
    numBlock.append(
      el(doc, 'div', 'stm-cfl-row-title', `保留最近发给 AI 的楼层数（当前 ${activeRule.keepLast} 楼）`),
    );
    const ctrlRow = el(doc, 'div', 'stm-cfl-presets-row');
    for (const preset of CONTEXT_FLOOR_LIMIT_PRESETS) {
      const pBtn = el(
        doc,
        'button',
        `stm-pill-btn stm-cfl-preset-btn${activeRule.keepLast === preset ? ' is-active' : ''}`,
        `${preset} 楼`,
      );
      pBtn.type = 'button';
      pBtn.dataset.keepLast = String(preset);
      pBtn.addEventListener('click', () => {
        commitRuleChange({ keepLast: preset });
      });
      ctrlRow.append(pBtn);
    }
    const customInput = el(doc, 'input', 'stm-el-search-input stm-cfl-custom-input');
    customInput.type = 'number';
    customInput.min = '1';
    customInput.max = '500';
    customInput.step = '1';
    customInput.value = String(activeRule.keepLast);
    customInput.setAttribute('aria-label', '自定义保留楼层数');
    customInput.addEventListener('change', () => {
      commitRuleChange({ keepLast: clampKeepLastFloors(customInput.value, activeRule.keepLast) });
    });
    ctrlRow.append(customInput);
    numBlock.append(ctrlRow);
    formCard.append(numBlock);

    // 始终保留第 0 楼开场白
    const keep0Row = el(doc, 'div', 'stm-cfl-row');
    const keep0Copy = el(doc, 'div', 'stm-cfl-row-copy');
    keep0Copy.append(
      el(doc, 'strong', 'stm-cfl-row-title', '始终保留第 0 楼（开场白）'),
      el(doc, 'span', 'stm-cfl-row-desc', '推荐开启，避免角色开局设定或 0 楼卡片状态栏被藏掉'),
    );
    const keep0Wrap = el(doc, 'label', 'stm-switch-toggle-wrap');
    const keep0Input = el(doc, 'input', 'stm-switch-input stm-cfl-keep0-input');
    keep0Input.type = 'checkbox';
    keep0Input.checked = activeRule.keepFirstFloor !== false;
    keep0Input.addEventListener('change', () => {
      commitRuleChange({ keepFirstFloor: keep0Input.checked });
    });
    keep0Wrap.append(keep0Input, el(doc, 'span', 'stm-switch-track'));
    keep0Row.append(keep0Copy, keep0Wrap);
    formCard.append(keep0Row);

    // 自动执行开关（全局行为）
    const autoRow = el(doc, 'div', 'stm-cfl-row');
    const autoCopy = el(doc, 'div', 'stm-cfl-row-copy');
    autoCopy.append(
      el(doc, 'strong', 'stm-cfl-row-title', '发新消息时自动隐藏超限旧楼'),
      el(doc, 'span', 'stm-cfl-row-desc', '关闭后仅在你手动点下方按钮时才整理楼层'),
    );
    const autoWrap = el(doc, 'label', 'stm-switch-toggle-wrap');
    const autoInput = el(doc, 'input', 'stm-switch-input stm-cfl-auto-input');
    autoInput.type = 'checkbox';
    autoInput.checked = cfg.autoEnforce !== false;
    autoInput.addEventListener('change', () => {
      writeGlobalPatch({ autoEnforce: autoInput.checked });
      renderDialog();
    });
    autoWrap.append(autoInput, el(doc, 'span', 'stm-switch-track'));
    autoRow.append(autoCopy, autoWrap);
    formCard.append(autoRow);

    body.append(formCard);

    // 5. 当前对话即时预览 + 第 0 楼隐藏提醒 + 立即应用 / 恢复全部可见
    if (hasChat) {
      const previewPlan = computeFloorHidePlan(chat, activeRule);
      if (previewPlan.firstFloorProtectedButHidden) {
        const floor0Alert = el(doc, 'div', 'stm-cfl-floor0-alert');
        floor0Alert.append(
          el(
            doc,
            'div',
            'stm-cfl-floor0-alert-text',
            '检测到第 0 楼当前处于隐藏状态（可能是手动或由其他楼层隐藏插件藏掉的）。「始终保留第 0 楼」不会自动翻出已隐藏楼层，因此第 0 楼目前不会发给 AI。',
          ),
        );
        const unhide0Btn = el(
          doc,
          'button',
          'stm-pill-btn stm-cfl-unhide0-btn',
          '恢复第 0 楼可见',
        );
        unhide0Btn.type = 'button';
        unhide0Btn.addEventListener('click', async () => {
          const res = await unhideChatFloor({ getContext, doc, index: 0 });
          if (res.changed) {
            notify?.(
              '已恢复第 0 楼对 AI 可见（如同时装有其他自动隐藏旧楼插件，请先关闭其隐藏开关以免下轮再次藏掉）',
              'success',
            );
          } else {
            notify?.('第 0 楼当前已是对 AI 可见状态', 'info');
          }
          renderDialog();
        });
        floor0Alert.append(unhide0Btn);
        body.append(floor0Alert);
      }

      const previewBox = el(doc, 'div', 'stm-cfl-preview');
      if (previewPlan.toHideIndices.length > 0) {
        const firstIdx = previewPlan.toHideIndices[0];
        const lastIdx = previewPlan.toHideIndices[previewPlan.toHideIndices.length - 1];
        previewBox.textContent = `按此规则立即整理，将新隐藏第 ${firstIdx}～${lastIdx} 楼（共 ${previewPlan.toHideIndices.length} 楼）`;
      } else {
        previewBox.textContent =
          previewPlan.total <= previewPlan.keepLast
            ? `当前共 ${previewPlan.total} 楼，尚未超出最近 ${previewPlan.keepLast} 楼上限`
            : '当前超出范围的旧楼均已隐藏，无需再处理';
      }
      body.append(previewBox);

      const actionBar = el(doc, 'div', 'stm-cfl-actions');
      const applyNowBtn = el(
        doc,
        'button',
        'stm-pill-btn is-primary stm-cfl-apply-now-btn',
        previewPlan.toHideIndices.length > 0
          ? `立即隐藏旧楼 (${previewPlan.toHideIndices.length})`
          : '立即按规则整理',
      );
      applyNowBtn.type = 'button';
      applyNowBtn.disabled = previewPlan.toHideIndices.length === 0;
      applyNowBtn.addEventListener('click', async () => {
        const res = await applyContextFloorHidePlan({
          getContext,
          doc,
          rule: activeRule,
        });
        if (res.changed) {
          notify?.(
            `已隐藏第 ${res.firstHidden}～${res.lastHidden} 楼（共 ${res.hiddenCount} 楼不发给 AI）`,
            'success',
          );
        } else {
          notify?.('当前没有需要新隐藏的旧楼', 'info');
        }
        renderDialog();
      });

      const restorableHidden = Number.isFinite(planNow.restorableHiddenCount)
        ? planNow.restorableHiddenCount
        : planNow.hiddenCount;
      const unhideAllBtn = el(
        doc,
        'button',
        'stm-pill-btn stm-cfl-unhide-all-btn',
        restorableHidden > 0 ? `恢复全部可见 (${restorableHidden})` : '恢复全部可见',
      );
      unhideAllBtn.type = 'button';
      unhideAllBtn.disabled = restorableHidden === 0;
      unhideAllBtn.addEventListener('click', async () => {
        const res = await unhideAllChatFloors({ getContext, doc });
        // 恢复全部可见时同步暂停本对话自动隐藏，避免下轮一发消息又瞬间把旧楼重新藏回去
        const latestCfg = store?.get?.()?.contextFloorLimit || {};
        const latestEff = resolveEffectiveContextLimit(latestCfg, chatKey);
        let pausedAuto = false;
        if (chatKey && latestEff.enabled) {
          if (latestCfg.enabled) {
            writeChatOverride(chatKey, {
              enabled: false,
              keepLast: latestEff.keepLast,
              keepFirstFloor: latestEff.keepFirstFloor,
            });
          } else {
            writeChatOverride(chatKey, null);
          }
          pausedAuto = true;
        }
        if (res.changed) {
          notify?.(
            pausedAuto
              ? `已恢复本对话 ${res.restoredCount} 楼对 AI 可见，并已暂停本对话自动藏旧楼`
              : `已恢复本对话 ${res.restoredCount} 楼对 AI 可见`,
            'success',
          );
        } else {
          notify?.(
            pausedAuto ? '当前没有被隐藏的楼层，已暂停本对话自动藏旧楼' : '当前没有被隐藏的楼层',
            'info',
          );
        }
        renderDialog();
      });

      actionBar.append(applyNowBtn, unhideAllBtn);
      body.append(actionBar);
    }

    panel.append(body);
  }

  function open(opts = {}) {
    const doc = root?.document;
    if (!doc?.body) return;
    closeAllNativeDrawers?.();

    const ctx = getContext?.();
    const hasChat = Boolean(getContextLimitChatKey(ctx) && Array.isArray(ctx?.chat) && ctx.chat.length > 0);
    scopeTab = opts.scope === 'global' || !hasChat ? 'global' : 'chat';

    if (!dialogEl || !dialogEl.isConnected) {
      doc.getElementById?.('stm-context-limit-dialog')?.remove?.();
      dialogEl = el(doc, 'div', 'stm-modal-backdrop stm-cfl-backdrop');
      dialogEl.id = 'stm-context-limit-dialog';
      const panel = el(doc, 'div', 'stm-dialog stm-cfl-panel');
      dialogEl.append(panel);
      dialogEl.addEventListener('click', evt => {
        if (evt.target === dialogEl) close();
      });
      doc.body.append(dialogEl);

      escHandler = evt => {
        if (evt.key === 'Escape' && isOpen()) {
          close();
        }
      };
      doc.addEventListener?.('keydown', escHandler);
      onOpenStateChange?.(true);
    }
    renderDialog();
  }

  function handleChatChanged() {
    if (isOpen()) renderDialog();
  }

  function refresh() {
    if (isOpen()) renderDialog();
  }

  function destroy() {
    close();
  }

  return {
    open,
    close,
    isOpen,
    enforceIfActive,
    handleChatChanged,
    refresh,
    destroy,
  };
}
