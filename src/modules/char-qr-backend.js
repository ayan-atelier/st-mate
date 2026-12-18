/**
 * SillyTavern 伴侣 (st-mate) · 角色档案「快速回复 (QR)」后台适配层
 *
 * 设计准则：
 * 1. 全程基于酒馆原生内置 Quick Reply V2 扩展公开的 globalThis.quickReplyApi 与其底层
 *    settings.charConfig / settings.chatConfig 读写，100% 互通酒馆原生数据与按钮栏，绝不自建平行存储；
 * 2. 所有 DOM 同步调用均加空安全保护（兼容原生扩展抽屉尚未展开或无头单测环境），绝不抛异常；
 * 3. 导入 .json 支持 Quick Reply V2 集合、V1 旧格式集合以及单条/多条 QR 数组；遇同名集合自动追加序号，
 *    绝不静默覆盖其他角色正在使用的已有 QR 集合；
 * 4. 仅负责当前角色（切卡自动隔离）与当前聊天的 QR 集合绑定/解绑、显隐切换、导入导出及条目增删改执行。
 */

export function resolveQuickReplyApi(win = globalThis) {
  const api = win?.quickReplyApi;
  if (!api || typeof api !== 'object') return null;
  if (!api.settings || typeof api.listSets !== 'function' || typeof api.getSetByName !== 'function') {
    return null;
  }
  return api;
}

export function summarizeQrAutoTags(qr) {
  const tags = [];
  if (!qr || typeof qr !== 'object') return tags;
  if (qr.executeBeforeGeneration) tags.push('发前');
  if (qr.executeOnAi) tags.push('AI后');
  if (qr.executeOnUser) tags.push('用户后');
  if (qr.executeOnChatChange) tags.push('切聊');
  if (qr.executeOnNewChat) tags.push('新聊');
  if (qr.executeOnStartup) tags.push('启动');
  if (String(qr.automationId || '').trim()) tags.push('世界书触发');
  return tags;
}

export function summarizeQrItem(qr) {
  return {
    id: qr?.id,
    label: String(qr?.label ?? ''),
    title: String(qr?.title ?? ''),
    message: String(qr?.message ?? ''),
    icon: String(qr?.icon ?? ''),
    showLabel: Boolean(qr?.showLabel),
    isHidden: Boolean(qr?.isHidden),
    executeOnStartup: Boolean(qr?.executeOnStartup),
    executeOnUser: Boolean(qr?.executeOnUser),
    executeOnAi: Boolean(qr?.executeOnAi),
    executeOnChatChange: Boolean(qr?.executeOnChatChange),
    executeOnNewChat: Boolean(qr?.executeOnNewChat),
    executeBeforeGeneration: Boolean(qr?.executeBeforeGeneration),
    automationId: String(qr?.automationId ?? ''),
    autoTags: summarizeQrAutoTags(qr),
  };
}

function summarizeBoundSetLink(link, scope) {
  const set = link?.set;
  if (!set || set.isDeleted) return null;
  const name = String(set.name || '').trim();
  if (!name) return null;
  const rawList = Array.isArray(set.qrList) ? set.qrList : [];
  const items = rawList.map(summarizeQrItem);
  return {
    scope,
    name,
    isVisible: link.isVisible !== false,
    disableSend: Boolean(set.disableSend),
    placeBeforeInput: Boolean(set.placeBeforeInput),
    injectInput: Boolean(set.injectInput),
    itemCount: items.length,
    visibleItemCount: items.filter(it => !it.isHidden).length,
    items,
  };
}

function resolveTargetCharConfig(api, avatar = '', { create = false } = {}) {
  const settings = api?.settings;
  if (!settings) return null;
  const cleanAvatar = String(avatar || '').trim();
  if (settings.charConfig) {
    return settings.charConfig;
  }
  if (cleanAvatar && settings.characterConfigs && settings.characterConfigs[cleanAvatar]) {
    const existing = settings.characterConfigs[cleanAvatar];
    existing.scope = 'character';
    existing.onUpdate = () => settings.save?.();
    settings.charConfig = existing;
    return existing;
  }
  if (!create || !cleanAvatar) return null;
  if (!settings.characterConfigs || typeof settings.characterConfigs !== 'object') {
    settings.characterConfigs = {};
  }
  const ConfigCtor = settings.config?.constructor;
  let cfg = null;
  if (ConfigCtor && typeof ConfigCtor.from === 'function') {
    cfg = ConfigCtor.from({ setList: [] });
  } else {
    cfg = {
      setList: [],
      scope: 'character',
      hasSet(qrs) {
        return this.setList.some(it => it?.set === qrs || it?.set?.name === qrs?.name);
      },
      update() {
        this.onUpdate?.(this);
      },
      toJSON() {
        return { setList: this.setList };
      },
    };
  }
  cfg.scope = 'character';
  cfg.onUpdate = () => settings.save?.();
  settings.characterConfigs[cleanAvatar] = cfg;
  settings.charConfig = cfg;
  if (api.settingsUi?.dom && typeof api.settingsUi.prepareCharacterSetList === 'function') {
    try {
      api.settingsUi.prepareCharacterSetList();
    } catch {
      // 忽略原生扩展未渲染时的同步异常
    }
  }
  return cfg;
}

function refreshNativeScopeListDom(api, scope) {
  const ui = api?.settingsUi;
  if (!ui?.dom) return;
  try {
    if (scope === 'chat' && typeof ui.prepareChatSetList === 'function') {
      ui.prepareChatSetList();
    } else if (scope === 'character' && typeof ui.prepareCharacterSetList === 'function') {
      ui.prepareCharacterSetList();
    }
  } catch {
    // 忽略原生 DOM 局部刷新异常
  }
}

function refreshNativeEditorIfSelected(api, setName) {
  const ui = api?.settingsUi;
  if (!ui?.dom) return;
  try {
    if (ui.currentQrSet?.name === setName && typeof ui.onQrSetChange === 'function') {
      ui.onQrSetChange();
    }
  } catch {
    // 忽略原生编辑器同步异常
  }
}

export function readCharacterQrState(ctx, { avatar = '', isGroup = false, win = globalThis } = {}) {
  const api = resolveQuickReplyApi(win);
  if (!api) {
    return {
      supported: false,
      isEnabled: false,
      canBindChar: false,
      canBindChat: false,
      charSets: [],
      chatSets: [],
      allSetNames: [],
      boundCount: 0,
    };
  }

  const cleanAvatar = String(avatar || '').trim();
  const isEnabled = Boolean(api.settings?.isEnabled);
  const rawNames = Array.isArray(api.listSets()) ? api.listSets() : [];
  const allSetNames = [...new Set(rawNames.map(n => String(n || '').trim()).filter(Boolean))].sort(
    (a, b) => a.localeCompare(b, 'zh-Hans-CN'),
  );

  const charConfig = !isGroup ? resolveTargetCharConfig(api, cleanAvatar, { create: false }) : null;
  const chatConfig = api.settings?.chatConfig || null;

  const charSets = !isGroup && Array.isArray(charConfig?.setList)
    ? charConfig.setList.map(link => summarizeBoundSetLink(link, 'character')).filter(Boolean)
    : [];
  const chatSets = Array.isArray(chatConfig?.setList)
    ? chatConfig.setList.map(link => summarizeBoundSetLink(link, 'chat')).filter(Boolean)
    : [];

  return {
    supported: true,
    isEnabled,
    canBindChar: !isGroup && Boolean(cleanAvatar || api.settings?.charConfig),
    canBindChat: Boolean(chatConfig),
    charSets,
    chatSets,
    allSetNames,
    boundCount: charSets.length + chatSets.length,
  };
}

export function setQuickReplyGlobalEnabled(enabled, { win = globalThis, doc = globalThis.document } = {}) {
  const api = resolveQuickReplyApi(win);
  if (!api) return { ok: false, reason: 'unavailable' };
  const next = Boolean(enabled);
  api.settings.isEnabled = next;
  if (api.settingsUi?.isEnabled) {
    api.settingsUi.isEnabled.checked = next;
  }
  const nativeCheckbox = doc?.getElementById?.('qr--isEnabled');
  if (nativeCheckbox) {
    nativeCheckbox.checked = next;
  }
  api.settings.save?.();
  return { ok: true, isEnabled: next };
}

function getScopeConfig(api, scope, { avatar = '', create = false } = {}) {
  if (scope === 'chat') {
    return api.settings?.chatConfig || null;
  }
  return resolveTargetCharConfig(api, avatar, { create });
}

function findBoundLinkIndex(config, set) {
  if (!config || !Array.isArray(config.setList)) return -1;
  return config.setList.findIndex(
    it => it?.set === set || (it?.set?.name && it.set.name === set.name),
  );
}

export function bindQrSetToScope(
  scope,
  setName,
  { isVisible = true, avatar = '', win = globalThis } = {},
) {
  const api = resolveQuickReplyApi(win);
  if (!api) return { ok: false, reason: 'unavailable' };
  const cleanName = String(setName || '').trim();
  const set = api.getSetByName(cleanName);
  if (!set) return { ok: false, reason: 'set_not_found' };

  const config = getScopeConfig(api, scope, { avatar, create: scope === 'character' });
  if (!config) return { ok: false, reason: 'scope_unavailable' };

  const existingIdx = findBoundLinkIndex(config, set);
  if (existingIdx > -1) {
    const existing = config.setList[existingIdx];
    if (existing && existing.isVisible !== Boolean(isVisible)) {
      existing.isVisible = Boolean(isVisible);
      config.update?.();
      if (!config.onUpdate) api.settings.save?.();
      refreshNativeScopeListDom(api, scope);
    }
    return { ok: true, alreadyBound: true, setName: set.name };
  }

  if (!config.setListDom && api.settingsUi?.dom) {
    refreshNativeScopeListDom(api, scope);
  }

  if (config.setListDom && typeof config.addSet === 'function') {
    config.addSet(set, Boolean(isVisible));
  } else {
    const link = {
      set,
      isVisible: Boolean(isVisible),
      toJSON() {
        return { set: this.set.name, isVisible: this.isVisible };
      },
    };
    if (typeof config.hookQuickReplyLink === 'function') {
      config.hookQuickReplyLink(link);
    }
    config.setList.push(link);
    if (typeof config.update === 'function') {
      config.update();
    }
    if (!config.onUpdate) {
      api.settings.save?.();
    }
    refreshNativeScopeListDom(api, scope);
  }

  return { ok: true, alreadyBound: false, setName: set.name };
}

export function unbindQrSetFromScope(scope, setName, { avatar = '', win = globalThis } = {}) {
  const api = resolveQuickReplyApi(win);
  if (!api) return { ok: false, reason: 'unavailable' };
  const cleanName = String(setName || '').trim();
  const set = api.getSetByName(cleanName);
  const config = getScopeConfig(api, scope, { avatar, create: false });
  if (!config || !Array.isArray(config.setList)) return { ok: false, reason: 'scope_unavailable' };

  const idx = set
    ? findBoundLinkIndex(config, set)
    : config.setList.findIndex(it => it?.set?.name === cleanName);
  if (idx === -1) return { ok: false, reason: 'not_bound' };

  if (set && config.setListDom && typeof config.removeSet === 'function') {
    config.removeSet(set);
  } else {
    config.setList.splice(idx, 1);
    if (typeof config.update === 'function') {
      config.update();
    }
    if (!config.onUpdate) {
      api.settings.save?.();
    }
    refreshNativeScopeListDom(api, scope);
  }

  return { ok: true, setName: cleanName };
}

export function setBoundQrSetVisible(
  scope,
  setName,
  isVisible,
  { avatar = '', win = globalThis } = {},
) {
  const api = resolveQuickReplyApi(win);
  if (!api) return { ok: false, reason: 'unavailable' };
  const cleanName = String(setName || '').trim();
  const config = getScopeConfig(api, scope, { avatar, create: false });
  if (!config || !Array.isArray(config.setList)) return { ok: false, reason: 'scope_unavailable' };

  const link = config.setList.find(it => it?.set?.name === cleanName);
  if (!link) return { ok: false, reason: 'not_bound' };

  link.isVisible = Boolean(isVisible);
  if (typeof config.update === 'function') {
    config.update();
  }
  if (!config.onUpdate) {
    api.settings.save?.();
  }
  if (config.setListDom && typeof config.updateSetListDom === 'function') {
    try {
      config.updateSetListDom();
    } catch {
      refreshNativeScopeListDom(api, scope);
    }
  } else {
    refreshNativeScopeListDom(api, scope);
  }
  return { ok: true, isVisible: link.isVisible };
}

function makeUniqueQrSetName(rawName, existingNames = []) {
  const base = String(rawName || '').trim().slice(0, 80) || '新快速回复集';
  const existingLower = new Set(existingNames.map(n => String(n || '').trim().toLowerCase()));
  if (!existingLower.has(base.toLowerCase())) return base;
  let n = 2;
  while (existingLower.has(`${base} (${n})`.toLowerCase()) && n < 999) {
    n += 1;
  }
  return `${base} (${n})`;
}

export function parseQrSetImportJson(rawText, fallbackName = '') {
  let parsed;
  try {
    parsed = JSON.parse(String(rawText || '').trim());
  } catch {
    throw new Error('文件内容不是有效的 JSON 格式');
  }

  const cleanFallback =
    String(fallbackName || '')
      .replace(/\.json$/i, '')
      .trim()
      .slice(0, 80) || '导入的快速回复';

  const normalizeSingleQr = (raw, idx = 0) => {
    if (!raw || typeof raw !== 'object') return null;
    // 兼容 V1 quickReplySlots 结构
    if ('mes' in raw || 'autoExecute_aiMessage' in raw || 'autoExecute_botMessage' in raw) {
      return {
        label: String(raw.label ?? '').trim() || `按钮 ${idx + 1}`,
        title: String(raw.title ?? ''),
        message: String(raw.mes ?? raw.message ?? ''),
        icon: String(raw.icon ?? ''),
        showLabel: Boolean(raw.showLabel),
        isHidden: Boolean(raw.hidden ?? raw.isHidden),
        executeOnStartup: Boolean(raw.autoExecute_appStartup ?? raw.executeOnStartup),
        executeOnUser: Boolean(raw.autoExecute_userMessage ?? raw.executeOnUser),
        executeOnAi: Boolean(raw.autoExecute_botMessage ?? raw.executeOnAi),
        executeOnChatChange: Boolean(raw.autoExecute_chatLoad ?? raw.executeOnChatChange),
        executeOnGroupMemberDraft: Boolean(
          raw.autoExecute_groupMemberDraft ?? raw.executeOnGroupMemberDraft,
        ),
        executeOnNewChat: Boolean(raw.autoExecute_newChat ?? raw.executeOnNewChat),
        executeBeforeGeneration: Boolean(
          raw.autoExecute_beforeGeneration ?? raw.executeBeforeGeneration,
        ),
        automationId: String(raw.automationId ?? ''),
      };
    }
    if (raw.label === undefined && raw.message === undefined) return null;
    return {
      label: String(raw.label ?? '').trim() || `按钮 ${idx + 1}`,
      title: String(raw.title ?? ''),
      message: String(raw.message ?? ''),
      icon: String(raw.icon ?? ''),
      showLabel: Boolean(raw.showLabel),
      isHidden: Boolean(raw.isHidden),
      executeOnStartup: Boolean(raw.executeOnStartup),
      executeOnUser: Boolean(raw.executeOnUser),
      executeOnAi: Boolean(raw.executeOnAi),
      executeOnChatChange: Boolean(raw.executeOnChatChange),
      executeOnGroupMemberDraft: Boolean(raw.executeOnGroupMemberDraft),
      executeOnNewChat: Boolean(raw.executeOnNewChat),
      executeBeforeGeneration: Boolean(raw.executeBeforeGeneration),
      automationId: String(raw.automationId ?? ''),
    };
  };

  if (Array.isArray(parsed)) {
    const items = parsed.map((it, idx) => normalizeSingleQr(it, idx)).filter(Boolean);
    if (items.length === 0) {
      throw new Error('JSON 数组中未找到有效的快速回复条目');
    }
    return {
      name: cleanFallback,
      disableSend: false,
      placeBeforeInput: false,
      injectInput: false,
      color: 'transparent',
      onlyBorderColor: false,
      qrList: items,
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('无法识别该快速回复 JSON 结构');
  }

  // V2 集合或 V1 集合
  if (Array.isArray(parsed.qrList) || Array.isArray(parsed.quickReplySlots)) {
    const rawItems = Array.isArray(parsed.qrList) ? parsed.qrList : parsed.quickReplySlots;
    const items = rawItems.map((it, idx) => normalizeSingleQr(it, idx)).filter(Boolean);
    return {
      name: String(parsed.name || '').trim().slice(0, 80) || cleanFallback,
      disableSend: Boolean(parsed.disableSend ?? parsed.quickActionEnabled),
      placeBeforeInput: Boolean(parsed.placeBeforeInput ?? parsed.placeBeforeInputEnabled),
      injectInput: Boolean(parsed.injectInput ?? parsed.AutoInputInject),
      color: typeof parsed.color === 'string' && parsed.color.trim() ? parsed.color : 'transparent',
      onlyBorderColor: Boolean(parsed.onlyBorderColor),
      qrList: items,
    };
  }

  // 单条 QR 对象
  const single = normalizeSingleQr(parsed, 0);
  if (single) {
    return {
      name: cleanFallback,
      disableSend: false,
      placeBeforeInput: false,
      injectInput: false,
      color: 'transparent',
      onlyBorderColor: false,
      qrList: [single],
    };
  }

  throw new Error('该 JSON 不是有效的 Quick Reply 集合或条目文件');
}

export async function createAndBindQrSet(
  rawName,
  { scope = 'character', avatar = '', isVisible = true, win = globalThis } = {},
) {
  const api = resolveQuickReplyApi(win);
  if (!api) throw new Error('酒馆快速回复扩展未就绪');
  const cleanName = String(rawName || '').trim().slice(0, 80);
  if (!cleanName) throw new Error('请先输入快速回复集合名称');
  if (api.getSetByName(cleanName)) {
    throw new Error(`已存在名为「${cleanName}」的快速回复集合`);
  }
  const created = await api.createSet(cleanName, {
    disableSend: false,
    placeBeforeInput: false,
    injectInput: false,
  });
  const bindRes = bindQrSetToScope(scope, created?.name || cleanName, {
    isVisible,
    avatar,
    win,
  });
  return {
    setName: created?.name || cleanName,
    bound: Boolean(bindRes.ok),
  };
}

export async function importQrSetAndBind(
  rawText,
  {
    fileName = '',
    scope = 'character',
    avatar = '',
    autoEnable = true,
    win = globalThis,
    doc = globalThis.document,
  } = {},
) {
  const api = resolveQuickReplyApi(win);
  if (!api) throw new Error('酒馆快速回复扩展未就绪');

  const parsed = parseQrSetImportJson(rawText, fileName);
  const existingNames = Array.isArray(api.listSets()) ? api.listSets() : [];
  const uniqueName = makeUniqueQrSetName(parsed.name, existingNames);
  const renamedFrom = uniqueName !== parsed.name ? parsed.name : '';

  const set = await api.createSet(uniqueName, {
    disableSend: parsed.disableSend,
    placeBeforeInput: parsed.placeBeforeInput,
    injectInput: parsed.injectInput,
  });
  if (set) {
    if (parsed.color && parsed.color !== 'transparent') {
      set.color = parsed.color;
      set.onlyBorderColor = Boolean(parsed.onlyBorderColor);
    }
    for (const item of parsed.qrList) {
      if (typeof api.createQuickReply === 'function') {
        api.createQuickReply(uniqueName, item.label, {
          icon: item.icon,
          showLabel: item.showLabel,
          message: item.message,
          title: item.title,
          isHidden: item.isHidden,
          executeOnStartup: item.executeOnStartup,
          executeOnUser: item.executeOnUser,
          executeOnAi: item.executeOnAi,
          executeOnChatChange: item.executeOnChatChange,
          executeOnGroupMemberDraft: item.executeOnGroupMemberDraft,
          executeOnNewChat: item.executeOnNewChat,
          executeBeforeGeneration: item.executeBeforeGeneration,
          automationId: item.automationId,
        });
      } else if (typeof set.addQuickReply === 'function') {
        set.addQuickReply({ ...item });
      }
    }
    await set.save?.();
  }
  api.settingsUi?.rerender?.();

  const bindRes = bindQrSetToScope(scope, uniqueName, { isVisible: true, avatar, win });
  let autoEnabled = false;
  if (autoEnable && !api.settings.isEnabled) {
    setQuickReplyGlobalEnabled(true, { win, doc });
    autoEnabled = true;
  }

  return {
    setName: uniqueName,
    renamedFrom,
    itemCount: parsed.qrList.length,
    bound: Boolean(bindRes.ok),
    autoEnabled,
  };
}

export async function executeQrItem(setName, qrIdOrLabel, { win = globalThis } = {}) {
  const api = resolveQuickReplyApi(win);
  if (!api) throw new Error('酒馆快速回复扩展未就绪');
  return api.executeQuickReply(setName, qrIdOrLabel);
}

export function createQrItem(setName, fields = {}, { win = globalThis } = {}) {
  const api = resolveQuickReplyApi(win);
  if (!api) throw new Error('酒馆快速回复扩展未就绪');
  const label = String(fields.label || '').trim();
  if (!label) throw new Error('请填写按钮名称');
  const qr = api.createQuickReply(setName, label, {
    title: String(fields.title || ''),
    message: String(fields.message || ''),
    isHidden: Boolean(fields.isHidden),
    executeOnStartup: Boolean(fields.executeOnStartup),
    executeOnUser: Boolean(fields.executeOnUser),
    executeOnAi: Boolean(fields.executeOnAi),
    executeOnChatChange: Boolean(fields.executeOnChatChange),
    executeOnNewChat: Boolean(fields.executeOnNewChat),
    executeBeforeGeneration: Boolean(fields.executeBeforeGeneration),
  });
  refreshNativeEditorIfSelected(api, setName);
  return summarizeQrItem(qr);
}

export function updateQrItem(setName, qrIdOrLabel, patch = {}, { win = globalThis } = {}) {
  const api = resolveQuickReplyApi(win);
  if (!api) throw new Error('酒馆快速回复扩展未就绪');
  const payload = {};
  if (patch.label !== undefined) payload.newLabel = String(patch.label).trim();
  if (patch.title !== undefined) payload.title = String(patch.title);
  if (patch.message !== undefined) payload.message = String(patch.message);
  if (patch.isHidden !== undefined) payload.isHidden = Boolean(patch.isHidden);
  if (patch.executeOnStartup !== undefined) payload.executeOnStartup = Boolean(patch.executeOnStartup);
  if (patch.executeOnUser !== undefined) payload.executeOnUser = Boolean(patch.executeOnUser);
  if (patch.executeOnAi !== undefined) payload.executeOnAi = Boolean(patch.executeOnAi);
  if (patch.executeOnChatChange !== undefined) {
    payload.executeOnChatChange = Boolean(patch.executeOnChatChange);
  }
  if (patch.executeOnNewChat !== undefined) payload.executeOnNewChat = Boolean(patch.executeOnNewChat);
  if (patch.executeBeforeGeneration !== undefined) {
    payload.executeBeforeGeneration = Boolean(patch.executeBeforeGeneration);
  }
  const qr = api.updateQuickReply(setName, qrIdOrLabel, payload);
  refreshNativeEditorIfSelected(api, setName);
  return summarizeQrItem(qr);
}

export function deleteQrItem(setName, qrIdOrLabel, { win = globalThis } = {}) {
  const api = resolveQuickReplyApi(win);
  if (!api) throw new Error('酒馆快速回复扩展未就绪');
  api.deleteQuickReply(setName, qrIdOrLabel);
  refreshNativeEditorIfSelected(api, setName);
  return { ok: true };
}

export function serializeQrSetExport(setName, { win = globalThis } = {}) {
  const api = resolveQuickReplyApi(win);
  if (!api) return null;
  const set = api.getSetByName(setName);
  if (!set) return null;
  const payload =
    typeof set.toJSON === 'function'
      ? set.toJSON()
      : {
          version: 2,
          name: set.name,
          disableSend: Boolean(set.disableSend),
          placeBeforeInput: Boolean(set.placeBeforeInput),
          injectInput: Boolean(set.injectInput),
          color: set.color || 'transparent',
          onlyBorderColor: Boolean(set.onlyBorderColor),
          qrList: Array.isArray(set.qrList) ? set.qrList.map(summarizeQrItem) : [],
        };
  const safeName = String(set.name || 'quick-reply')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();
  return {
    fileName: `${safeName || 'quick-reply'}.json`,
    content: JSON.stringify(payload, null, 2),
  };
}
