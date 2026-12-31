/**
 * ST伴侣 (st-mate) · 「预设馆面板」纯数据模型、角色双向绑定与酒馆预设持久化引擎
 * 职责边界：
 * 1. 全局默认预设 + 角色/群聊唯一键 (`char:<avatar>` / `group:<id>`) 专属预设双向绑定与切卡无感秒切；
 * 2. 常用预设与预设仓库（归档收纳）双视图分流，以及改名/删除时的引用无损自动联动；
 * 3. 预设 JSON 导入脱敏、纯净导出、另存副本，以及供「伴侣预设助手」与自动落盘队列共用的快照捕获/无损恢复接口；
 * 4. 核心生成参数（上下文自动破除锁定上限 / 最大回复 / 温度）与提示词条目 (`prompts` + `prompt_order`) 开关、排序、增删改与防白改自动落盘。
 */

import { hasActiveChatSelection } from '../core/env.js?v=1.0.8';
import { STM_NAMESPACE, normalizePresetStudio } from '../core/schema.js?v=1.0.66';

export const UNLOCKED_MAX_CONTEXT = 2000000;

export const CONTEXT_QUICK_TIERS = Object.freeze([
  { label: '16K', value: 16384, minMatch: 16000, maxMatch: 16500 },
  { label: '32K', value: 32768, minMatch: 32000, maxMatch: 33000 },
  { label: '64K', value: 65536, minMatch: 64000, maxMatch: 66000 },
  { label: '128K', value: 128000, minMatch: 127000, maxMatch: 132000 },
  { label: '200K', value: 200000, minMatch: 199000, maxMatch: 205000 },
  { label: '1M', value: 1000000, minMatch: 990000, maxMatch: 1060000 },
  { label: '2M', value: 2000000, minMatch: 1990000, maxMatch: 2050000 },
]);

export const MAX_TOKENS_QUICK_TIERS = Object.freeze([
  { label: '1K', value: 1024 },
  { label: '4K', value: 4096 },
  { label: '8K', value: 8192 },
  { label: '16K', value: 16384 },
  { label: '32K', value: 32768 },
  { label: '64K', value: 65535 },
]);

export const PROMPT_ROLE_OPTIONS = Object.freeze([
  { id: 'system', label: 'System · 系统指令', shortLabel: 'SYS' },
  { id: 'user', label: 'User · 用户口吻', shortLabel: 'USER' },
  { id: 'assistant', label: 'Assistant · AI口吻', shortLabel: 'AI' },
]);

export const MARKER_DESCRIPTIONS = Object.freeze({
  charDescription: '此处自动注入角色卡的「角色描述 (Description)」设定',
  charPersonality: '此处自动注入角色卡的「性格特征 (Personality)」设定',
  scenario: '此处自动注入角色卡的「场景背景 (Scenario)」设定',
  personaDescription: '此处自动注入你当前启用的「用户人设 (Persona)」描述',
  worldInfoBefore: '此处自动注入设为「角色定义前 (↑Char)」的世界书条目',
  worldInfoAfter: '此处自动注入设为「角色定义后 (↓Char)」的世界书条目',
  dialogueExamples: '此处自动注入角色卡的「对话示例 (Example Dialogue)」',
  chatHistory: '此处按上下文预算自动填入当前聊天的「历史对话记录」',
});

export const SYSTEM_PROTECTED_PROMPT_IDS = new Set([
  'main',
  'nsfw',
  'jailbreak',
  'enhanceDefinitions',
  ...Object.keys(MARKER_DESCRIPTIONS),
]);

/**
 * 外部预设导入/导出时需剥离的连接层敏感字段（与 SillyTavern public/scripts/openai.js sensitiveFields 对齐并增强）。
 */
export const PRESET_SENSITIVE_FIELDS = Object.freeze([
  'reverse_proxy',
  'proxy_password',
  'custom_url',
  'custom_include_body',
  'custom_exclude_body',
  'custom_include_headers',
  'vertexai_region',
  'vertexai_express_project_id',
  'azure_base_url',
  'azure_deployment_name',
  'workers_ai_account_id',
]);

const EXTRA_STRIP_KEYS = Object.freeze([
  'api_key',
  'apiKey',
  'rawKey',
  'secret_id',
  'secretId',
  'proxies',
]);

/**
 * 酒馆 Chat Completion 预设文件标准字段映射（presetKey -> oai_settings 内存字段名）。
 * 注意：唯独温度在预设 JSON 中叫 `temperature`，而在 oai_settings 内存中叫 `temp_openai`！
 */
const OAI_PRESET_KEY_PAIRS = Object.freeze([
  ['temperature', 'temp_openai'],
  ['frequency_penalty', 'freq_pen_openai'],
  ['presence_penalty', 'pres_pen_openai'],
  ['top_p', 'top_p_openai'],
  ['top_k', 'top_k_openai'],
  ['top_a', 'top_a_openai'],
  ['min_p', 'min_p_openai'],
  ['repetition_penalty', 'repetition_penalty_openai'],
  ['max_context_unlocked', 'max_context_unlocked'],
  ['openai_max_context', 'openai_max_context'],
  ['openai_max_tokens', 'openai_max_tokens'],
  ['names_behavior', 'names_behavior'],
  ['send_if_empty', 'send_if_empty'],
  ['impersonation_prompt', 'impersonation_prompt'],
  ['new_chat_prompt', 'new_chat_prompt'],
  ['new_group_chat_prompt', 'new_group_chat_prompt'],
  ['new_example_chat_prompt', 'new_example_chat_prompt'],
  ['continue_nudge_prompt', 'continue_nudge_prompt'],
  ['bias_preset_selected', 'bias_preset_selected'],
  ['wi_format', 'wi_format'],
  ['scenario_format', 'scenario_format'],
  ['personality_format', 'personality_format'],
  ['group_nudge_prompt', 'group_nudge_prompt'],
  ['stream_openai', 'stream_openai'],
  ['prompts', 'prompts'],
  ['prompt_order', 'prompt_order'],
  ['assistant_prefill', 'assistant_prefill'],
  ['assistant_impersonation', 'assistant_impersonation'],
  ['use_sysprompt', 'use_sysprompt'],
  ['squash_system_messages', 'squash_system_messages'],
  ['media_inlining', 'media_inlining'],
  ['inline_image_quality', 'inline_image_quality'],
  ['continue_prefill', 'continue_prefill'],
  ['continue_postfix', 'continue_postfix'],
  ['function_calling', 'function_calling'],
  ['tool_call_recurse_limit', 'tool_call_recurse_limit'],
  ['show_thoughts', 'show_thoughts'],
  ['reasoning_effort', 'reasoning_effort'],
  ['verbosity', 'verbosity'],
  ['enable_web_search', 'enable_web_search'],
  ['seed', 'seed'],
  ['n', 'n'],
  ['tool_reasoning_mode', 'tool_reasoning_mode'],
  ['request_images', 'request_images'],
  ['request_image_aspect_ratio', 'request_image_aspect_ratio'],
  ['request_image_resolution', 'request_image_resolution'],
  ['extensions', 'extensions'],
]);

let hostOpenAiModPromise = null;
let cachedHostOpenAiMod = null;
let hostPmRenderTimer = 0;
let nativePromptDomNeedsRender = false;
let deferredNativeRenderTimer = 0;

const PRESET_GROUP_ROLLBACK_GUARD_KEY = Symbol.for('st-mate.presetGroupRollbackGuard.v1');

function getPresetGroupRollbackGuardMap() {
  let map = globalThis[PRESET_GROUP_ROLLBACK_GUARD_KEY];
  if (!(map instanceof Map)) {
    map = new Map();
    globalThis[PRESET_GROUP_ROLLBACK_GUARD_KEY] = map;
  }
  return map;
}

function clampInt(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function clampFloat(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function resolveHostBaseHref(doc = globalThis.document) {
  const candidates = [doc?.baseURI, globalThis.location?.href];
  for (const raw of candidates) {
    if (typeof raw === 'string' && /^(?:https?|tauri|capacitor|app):\/\//i.test(raw)) {
      return raw;
    }
  }
  return '';
}

function resolveEndpointHref(apiPath, doc = globalThis.document) {
  const clean = String(apiPath || '').replace(/^\/+/, '');
  const base = resolveHostBaseHref(doc);
  if (base) {
    try {
      return new URL(clean, base).href;
    } catch {
      // fall through
    }
  }
  return `/${clean}`;
}

/**
 * 安全桥接酒馆宿主 `scripts/openai.js` 导出的实时引用（`promptManager` / `openai_settings` / `openai_setting_names` / `getChatCompletionPreset`）。
 * 兼容桌面浏览器与 TauriTavern 自定义协议，同时支持单测显式注入 `openAiModule`。
 */
export async function primeHostOpenAiModule({ openAiModule = null, doc = globalThis.document } = {}) {
  if (openAiModule !== undefined && openAiModule !== null) {
    cachedHostOpenAiMod = openAiModule;
    return cachedHostOpenAiMod;
  }
  if (cachedHostOpenAiMod) return cachedHostOpenAiMod;
  const base = resolveHostBaseHref(doc);
  if (!base) return null;
  hostOpenAiModPromise ||= import(new URL('scripts/openai.js', base).href)
    .then(mod => {
      cachedHostOpenAiMod = mod || null;
      return cachedHostOpenAiMod;
    })
    .catch(() => {
      hostOpenAiModPromise = null;
      return null;
    });
  return hostOpenAiModPromise;
}

export function getCachedHostOpenAiModule() {
  return cachedHostOpenAiMod;
}

function generateUuid() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * 清洗预设名称（剥离首尾空白与 .json/.settings/.preset 扩展名；过滤内置占位 'gui'）。
 */
export function cleanPresetName(rawName) {
  if (typeof rawName !== 'string') return '';
  const cleaned = rawName
    .trim()
    .replace(/\.(?:json|settings|preset)$/i, '')
    .trim()
    .slice(0, 200);
  if (!cleaned || /^gui(?:\s+koboldai\s+settings)?$/i.test(cleaned)) {
    return '';
  }
  return cleaned;
}

function normalizePresetLookupKey(rawName) {
  if (typeof rawName !== 'string') return '';
  let text = rawName;
  if (typeof text.normalize === 'function') {
    try {
      text = text.normalize('NFC');
    } catch {
      // ignore
    }
  }
  return cleanPresetName(text);
}

/**
 * 在宿主 `preset_names` 映射（对象 `{ name: idx }` 或数组 `[name0, name1]`）与 `<select>` 下拉项中，
 * 按「精确键名 -> 原始活跃键名 -> NFC/去首尾空白归一化键名 -> 当前选中 option 索引」顺序定位真实槽位，
 * 避免带首尾空白、Emoji 变体或 iOS/macOS Unicode NFD 差异的预设名在落盘时误建重复副本或漏更内存 `openai_settings[idx]`。
 */
export function resolveHostPresetStorageMatch(
  targetName,
  { presetNames = null, presets = null, selectEl = null, preferredRawName = '' } = {},
) {
  const candidates = [];
  if (typeof preferredRawName === 'string' && preferredRawName) {
    candidates.push(preferredRawName);
  }
  if (typeof targetName === 'string' && targetName && !candidates.includes(targetName)) {
    candidates.push(targetName);
  }
  const normalizedTarget = normalizePresetLookupKey(targetName || preferredRawName);
  if (normalizedTarget && !candidates.includes(normalizedTarget)) {
    candidates.push(normalizedTarget);
  }

  if (presetNames && typeof presetNames === 'object') {
    if (Array.isArray(presetNames)) {
      for (const key of candidates) {
        const idx = presetNames.indexOf(key);
        if (idx >= 0) {
          return { matched: true, storageKey: presetNames[idx], index: idx };
        }
      }
      if (normalizedTarget) {
        for (let i = 0; i < presetNames.length; i += 1) {
          if (normalizePresetLookupKey(presetNames[i]) === normalizedTarget) {
            return { matched: true, storageKey: presetNames[i], index: i };
          }
        }
      }
    } else {
      for (const key of candidates) {
        if (Object.prototype.hasOwnProperty.call(presetNames, key) && presetNames[key] !== undefined) {
          return { matched: true, storageKey: key, index: presetNames[key] };
        }
      }
      if (normalizedTarget) {
        for (const [rawKey, idx] of Object.entries(presetNames)) {
          if (idx === undefined) continue;
          if (normalizePresetLookupKey(rawKey) === normalizedTarget) {
            return { matched: true, storageKey: rawKey, index: idx };
          }
        }
      }
    }
  }

  if (selectEl?.options?.length && normalizedTarget) {
    let selectedOpt = selectEl.selectedOptions?.[0] || null;
    if (!selectedOpt && typeof selectEl.selectedIndex === 'number' && selectEl.selectedIndex >= 0) {
      selectedOpt = selectEl.options[selectEl.selectedIndex] || null;
    }
    const optsToCheck = selectedOpt
      ? [selectedOpt, ...Array.from(selectEl.options).filter(o => o !== selectedOpt)]
      : Array.from(selectEl.options);
    for (const opt of optsToCheck) {
      const optVal = String(opt?.value ?? '');
      if (!optVal || optVal === 'gui') continue;
      const optRawText = String(opt?.textContent ?? opt?.text ?? '');
      if (normalizePresetLookupKey(optRawText) !== normalizedTarget) continue;
      const numIdx = Number(optVal);
      if (Number.isInteger(numIdx) && numIdx >= 0 && (!Array.isArray(presets) || numIdx < presets.length)) {
        return { matched: true, storageKey: optRawText || targetName, index: numIdx };
      }
    }
  }

  return { matched: false, storageKey: '', index: -1 };
}

// ============================================================================
// 一、实体唯一键与角色⇄预设双向绑定引擎（同时供第 4 单「角色档案页」直接复用）
// ============================================================================

/**
 * 计算聊天实体（单人角色卡或群聊）的稳定唯一绑定键：
 * - 单人角色卡：`char:<avatar>`（如 `char:裴敬之.png`，改角色名或同名卡均不串台）
 * - 群聊：`group:<groupId>`
 * 支持直接传入已格式化的键字符串、酒馆 `ctx` 上下文、单张 `character` 对象或 `group` 对象。
 */
export function getEntityBindingKey(ctxOrChar) {
  if (!ctxOrChar) return '';

  if (typeof ctxOrChar === 'string') {
    const trimmed = ctxOrChar.trim();
    return /^(?:char|group):.+/.test(trimmed) ? trimmed : '';
  }

  if (typeof ctxOrChar !== 'object') return '';

  // 1. 宿主 getContext() 对象（含 groupId 或 characterId + characters）
  if ('groupId' in ctxOrChar || 'characterId' in ctxOrChar) {
    if (ctxOrChar.groupId !== undefined && ctxOrChar.groupId !== null && String(ctxOrChar.groupId).trim() !== '') {
      return `group:${String(ctxOrChar.groupId).trim()}`;
    }
    if (!hasActiveChatSelection(ctxOrChar)) return '';
    const char = ctxOrChar.characters?.[ctxOrChar.characterId];
    const avatar = typeof char?.avatar === 'string' ? char.avatar.trim() : '';
    if (avatar) return `char:${avatar}`;
    const fallbackName = String(char?.name || ctxOrChar.name2 || '').trim();
    return fallbackName ? `char:${fallbackName}` : '';
  }

  // 2. 群聊实体对象（如 ctx.groups[i]）
  if (
    (ctxOrChar.is_group === true || Array.isArray(ctxOrChar.members)) &&
    ctxOrChar.id !== undefined &&
    ctxOrChar.id !== null &&
    String(ctxOrChar.id).trim() !== ''
  ) {
    return `group:${String(ctxOrChar.id).trim()}`;
  }

  // 3. 单人角色对象（如 ctx.characters[i] 或 getCurrentEntityMeta 结果）
  if (typeof ctxOrChar.avatarKey === 'string' && /^(?:char|group):.+/.test(ctxOrChar.avatarKey.trim())) {
    return ctxOrChar.avatarKey.trim();
  }

  const avatar = typeof ctxOrChar.avatar === 'string' ? ctxOrChar.avatar.trim() : '';
  if (avatar) return `char:${avatar}`;

  const name = typeof ctxOrChar.name === 'string' ? ctxOrChar.name.trim() : '';
  return name ? `char:${name}` : '';
}

/**
 * 为「当前正在聊天的具体存档」生成稳定唯一键（`char:<avatar>::<chatStem>` 或 `group:<id>::<chatStem>`）。
 * 仅当既有有效角色/群聊实体、又有非空存档名时才返回非空键，用于实现「一档一预设 / 一档多世界书」。
 */
export function getChatBindingKey(ctxOrKey) {
  if (!ctxOrKey) return '';
  if (typeof ctxOrKey === 'string') {
    const trimmed = ctxOrKey.trim().slice(0, 360);
    return /^(?:char|group):.+::.+/.test(trimmed) ? trimmed : '';
  }
  if (typeof ctxOrKey !== 'object') return '';

  const entityKey = getEntityBindingKey(ctxOrKey);
  if (!entityKey) return '';

  let rawChatId = '';
  if (typeof ctxOrKey.getCurrentChatId === 'function') {
    try {
      rawChatId = String(ctxOrKey.getCurrentChatId() || '').trim();
    } catch {
      rawChatId = '';
    }
  }
  if (!rawChatId && typeof ctxOrKey.chatId === 'string') {
    rawChatId = ctxOrKey.chatId.trim();
  }
  if (!rawChatId) {
    if (entityKey.startsWith('group:')) {
      const gid = String(ctxOrKey.groupId ?? '').trim();
      const grp = Array.isArray(ctxOrKey.groups)
        ? ctxOrKey.groups.find(g => g && String(g.id) === gid)
        : null;
      rawChatId = String(grp?.chat_id || '').trim();
    } else if (
      ctxOrKey.characterId !== undefined &&
      ctxOrKey.characterId !== null &&
      ctxOrKey.characters?.[ctxOrKey.characterId]
    ) {
      rawChatId = String(ctxOrKey.characters[ctxOrKey.characterId]?.chat || '').trim();
    }
  }

  const cleanStem = rawChatId.replace(/\.jsonl$/i, '').trim();
  if (!cleanStem) return '';
  return `${entityKey}::${cleanStem}`.slice(0, 360);
}

/**
 * 查询某具体存档当前显式绑定的「本档专属预设」名称（未绑定返回空字符串）。
 */
export function getBoundPresetForChat(presetStudio, ctxOrKey) {
  const key = getChatBindingKey(ctxOrKey);
  if (!key) return '';
  return cleanPresetName(presetStudio?.chatBindings?.[key]);
}

/**
 * 为某具体存档设置或解除「本档专属预设」（纯函数，返回归一化后的新 `presetStudio`）。
 * 传入空字符串或 null 即解除本档绑定，回退遵循「本卡专属 > 全局默认」。
 */
export function setBoundPresetForChat(presetStudio, ctxOrKey, presetName) {
  const base = normalizePresetStudio(presetStudio);
  const key = getChatBindingKey(ctxOrKey);
  if (!key) return base;

  const nextChatBindings = { ...base.chatBindings };
  const target = cleanPresetName(presetName);
  if (target) {
    nextChatBindings[key] = target;
  } else {
    delete nextChatBindings[key];
  }

  return normalizePresetStudio({
    ...base,
    chatBindings: nextChatBindings,
  });
}

/**
 * 查询某实体（角色卡或群聊）当前显式绑定的专属预设名称（未绑定返回空字符串）。
 */
export function getBoundPresetForEntity(presetStudio, ctxOrChar) {
  const key = getEntityBindingKey(ctxOrChar);
  if (!key) return '';
  return cleanPresetName(presetStudio?.charBindings?.[key]);
}

/**
 * 为某实体设置或解除专属绑定预设（纯函数，返回归一化后的新 `presetStudio`）。
 * 传入空字符串或 null 即解除绑定，回退跟随全局默认预设。
 */
export function setBoundPresetForEntity(presetStudio, ctxOrChar, presetName) {
  const base = normalizePresetStudio(presetStudio);
  const key = getEntityBindingKey(ctxOrChar);
  if (!key) return base;

  const nextBindings = { ...base.charBindings };
  const target = cleanPresetName(presetName);
  if (target) {
    nextBindings[key] = target;
  } else {
    delete nextBindings[key];
  }

  return normalizePresetStudio({
    ...base,
    charBindings: nextBindings,
  });
}

/**
 * 设置或取消全局默认预设（纯函数，返回新 `presetStudio`）。
 */
export function setDefaultPresetName(presetStudio, presetName) {
  const base = normalizePresetStudio(presetStudio);
  return normalizePresetStudio({
    ...base,
    defaultPreset: cleanPresetName(presetName),
  });
}

/**
 * 一对多批量设定绑定到某预设的全部实体唯一键集合（纯函数）：
 * - 原本绑在该预设但不在 `entityKeys` 中的角色自动解除绑定（回退全局默认）；
 * - 原本绑在其他预设但被纳入 `entityKeys` 的角色自动平滑转移绑定到 `presetName`；
 * - 绑在其他预设且未被选中的角色保持原样不受影响。
 */
export function setEntitiesBoundToPreset(presetStudio, presetName, entityKeys = []) {
  const base = normalizePresetStudio(presetStudio);
  const target = cleanPresetName(presetName);
  if (!target) return base;

  const selectedSet = new Set(
    (Array.isArray(entityKeys) ? entityKeys : [])
      .map(item => getEntityBindingKey(item))
      .filter(Boolean),
  );

  const nextBindings = {};
  for (const [key, bound] of Object.entries(base.charBindings)) {
    if (bound === target) {
      if (selectedSet.has(key)) {
        nextBindings[key] = target;
      }
    } else if (!selectedSet.has(key)) {
      nextBindings[key] = bound;
    }
  }

  for (const key of selectedSet) {
    nextBindings[key] = target;
  }

  return normalizePresetStudio({
    ...base,
    charBindings: nextBindings,
  });
}

function buildThumbForCharAvatar(avatarFile, getThumbnailUrl) {
  if (!avatarFile) return '';
  if (typeof getThumbnailUrl === 'function') {
    try {
      return getThumbnailUrl('avatar', avatarFile);
    } catch {
      // ignore
    }
  }
  const base = globalThis.document?.baseURI;
  if (base && /^https?:\/\//i.test(base)) {
    try {
      return new URL(`characters/${encodeURIComponent(avatarFile)}`, base).href;
    } catch {
      // ignore
    }
  }
  return `characters/${encodeURIComponent(avatarFile)}`;
}

/**
 * 查询当前绑定到某套预设的全部角色/群聊实体详情列表。
 */
export function getEntitiesBoundToPreset(
  presetStudio,
  presetName,
  { characters = null, groups = null, getThumbnailUrl = null } = {},
) {
  const target = cleanPresetName(presetName);
  if (!target) return [];
  const bindings = presetStudio?.charBindings || {};
  const matchedKeys = Object.entries(bindings)
    .filter(([, val]) => cleanPresetName(val) === target)
    .map(([key]) => key);

  if (matchedKeys.length === 0) return [];

  const charMap = new Map();
  if (Array.isArray(characters)) {
    for (const ch of characters) {
      const k = getEntityBindingKey(ch);
      if (k) charMap.set(k, ch);
    }
  }

  const groupMap = new Map();
  if (Array.isArray(groups)) {
    for (const grp of groups) {
      const k = getEntityBindingKey({ ...grp, is_group: true });
      if (k) groupMap.set(k, grp);
    }
  }

  return matchedKeys.map(key => {
    if (key.startsWith('group:')) {
      const grp = groupMap.get(key);
      return {
        key,
        kind: 'group',
        name: String(grp?.name || key.slice(6)),
        avatar: String(grp?.avatar_url || ''),
        thumbUrl: String(grp?.avatar_url || ''),
        exists: groups ? Boolean(grp) : true,
      };
    }
    const rawAvatar = key.slice(5);
    const ch = charMap.get(key);
    const displayName = ch?.name
      ? String(ch.name)
      : rawAvatar.replace(/\.(?:png|webp|jpg|jpeg|gif)$/i, '');
    return {
      key,
      kind: 'char',
      name: displayName,
      avatar: ch?.avatar || rawAvatar,
      thumbUrl: buildThumbForCharAvatar(ch?.avatar || rawAvatar, getThumbnailUrl),
      exists: characters ? Boolean(ch) : true,
    };
  });
}

/**
 * 列出酒馆中全部可用于绑定预设的角色卡与群聊（供预设卡片展开的一对多绑卡面板渲染与搜索）。
 */
export function listBindableEntities(
  ctx,
  { presetStudio = null, query = '', includeGroups = true, pinnedKeys = null } = {},
) {
  const bindings = presetStudio?.charBindings || {};
  const q = String(query || '').trim().toLowerCase();
  const out = [];

  const characters = Array.isArray(ctx?.characters) ? ctx.characters : [];
  for (const ch of characters) {
    if (!ch) continue;
    const key = getEntityBindingKey(ch);
    if (!key) continue;
    const name = String(ch.name || ch.avatar || key.slice(5)).trim();
    const avatar = String(ch.avatar || '').trim();
    if (q && !name.toLowerCase().includes(q) && !avatar.toLowerCase().includes(q)) {
      continue;
    }
    out.push({
      key,
      kind: 'char',
      name,
      avatar,
      thumbUrl: buildThumbForCharAvatar(avatar, ctx?.getThumbnailUrl),
      boundPreset: cleanPresetName(bindings[key]),
    });
  }

  if (includeGroups && Array.isArray(ctx?.groups)) {
    for (const grp of ctx.groups) {
      if (!grp || grp.id === undefined || grp.id === null) continue;
      const key = `group:${String(grp.id).trim()}`;
      const name = `${String(grp.name || '群聊').trim()} (群聊)`;
      if (q && !name.toLowerCase().includes(q)) continue;
      out.push({
        key,
        kind: 'group',
        name,
        avatar: String(grp.avatar_url || ''),
        thumbUrl: String(grp.avatar_url || ''),
        boundPreset: cleanPresetName(bindings[key]),
      });
    }
  }

  if (Array.isArray(pinnedKeys) && pinnedKeys.length > 0) {
    const rankMap = new Map();
    pinnedKeys.forEach((k, idx) => {
      if (k && !rankMap.has(k)) rankMap.set(k, idx);
    });
    out.sort((a, b) => {
      const ra = rankMap.has(a.key) ? rankMap.get(a.key) : Number.MAX_SAFE_INTEGER;
      const rb = rankMap.has(b.key) ? rankMap.get(b.key) : Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
  }

  return out;
}

/**
 * 解析当前聊天实体应当生效的目标预设（严格遵循：本档专属绑定 > 本卡专属绑定 > 全局默认预设 > 保持自由态）。
 * 注意：即使某套预设被收进了 `archivedPresets`（预设仓库），只要它在酒馆预设列表 `availablePresets` 中存在，
 * 绑定了它的存档或角色卡依然会 100% 正常命中并自动切换！
 */
export function resolveTargetPresetForEntity(presetStudio, ctxOrChar, availablePresets = null) {
  const ps = normalizePresetStudio(presetStudio);
  const entityKey = getEntityBindingKey(ctxOrChar);
  const chatKey = getChatBindingKey(ctxOrChar);
  const chatBoundPreset = chatKey ? cleanPresetName(ps.chatBindings[chatKey]) : '';
  const boundPreset = entityKey ? cleanPresetName(ps.charBindings[entityKey]) : '';
  const defaultPreset = cleanPresetName(ps.defaultPreset);

  const hasAvailableConstraint = Array.isArray(availablePresets);
  const availableSet = hasAvailableConstraint
    ? new Set(availablePresets.map(cleanPresetName).filter(Boolean))
    : null;

  let chatBoundMissing = false;
  if (chatBoundPreset) {
    if (!availableSet || availableSet.has(chatBoundPreset)) {
      return {
        entityKey,
        chatKey,
        targetPreset: chatBoundPreset,
        source: 'chat_bound',
        chatBoundPreset,
        boundPreset,
        defaultPreset,
        chatBoundMissing: false,
        boundMissing: false,
        defaultMissing: false,
      };
    }
    chatBoundMissing = true;
  }

  let boundMissing = false;
  if (boundPreset) {
    if (!availableSet || availableSet.has(boundPreset)) {
      return {
        entityKey,
        chatKey,
        targetPreset: boundPreset,
        source: 'bound',
        chatBoundPreset,
        boundPreset,
        defaultPreset,
        chatBoundMissing,
        boundMissing: false,
        defaultMissing: false,
      };
    }
    boundMissing = true;
  }

  let defaultMissing = false;
  if (defaultPreset) {
    if (!availableSet || availableSet.has(defaultPreset)) {
      return {
        entityKey,
        chatKey,
        targetPreset: defaultPreset,
        source: 'default',
        chatBoundPreset,
        boundPreset,
        defaultPreset,
        chatBoundMissing,
        boundMissing,
        defaultMissing: false,
      };
    }
    defaultMissing = true;
  }

  return {
    entityKey,
    chatKey,
    targetPreset: '',
    source: 'none',
    chatBoundPreset,
    boundPreset,
    defaultPreset,
    chatBoundMissing,
    boundMissing,
    defaultMissing,
  };
}

/**
 * 将角色卡或预设的导入时间戳格式化为极简、不抢戏的微标文本：
 * - 同年展示 `MM-DD`（如 `11-22`），跨年展示 `YY-MM-DD`（如 `25-12-08`）；
 * - 悬停 `fullTitle` 展示精确到分钟的 `导入于 YYYY-MM-DD HH:mm`；
 * - 无效或 0 时间戳返回空字符串（历史存量无时间戳预设保持留白，不伪造时间）。
 */
export function formatSubtleImportTime(rawTs, { nowMs = Date.now() } = {}) {
  const num = Number(rawTs);
  if (!Number.isFinite(num) || num <= 0) {
    return { shortText: '', fullTitle: '' };
  }
  const ms = num < 1e11 ? Math.round(num * 1000) : Math.round(num);
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) {
    return { shortText: '', fullTitle: '' };
  }
  const nowDt = new Date(Number.isFinite(Number(nowMs)) && Number(nowMs) > 0 ? Number(nowMs) : Date.now());
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mi = String(dt.getMinutes()).padStart(2, '0');
  const shortText = yyyy === nowDt.getFullYear() ? `${mm}-${dd}` : `${String(yyyy).slice(-2)}-${mm}-${dd}`;
  return {
    shortText,
    fullTitle: `导入于 ${yyyy}-${mm}-${dd} ${hh}:${mi}`,
  };
}

/**
 * 记录一个或多个新导入/另存预设的导入时间戳（纯函数，返回归一化后的新 `presetStudio`）。
 */
export function recordPresetImportedAt(presetStudio, presetNames, ts = Date.now()) {
  const base = normalizePresetStudio(presetStudio);
  const list = Array.isArray(presetNames) ? presetNames : [presetNames];
  const validTs = Number.isFinite(Number(ts)) && Number(ts) > 0 ? Math.round(Number(ts)) : Date.now();
  const nextImportedAt = { ...base.importedAt };
  let changed = false;

  for (const raw of list) {
    const clean = cleanPresetName(raw);
    if (!clean) continue;
    nextImportedAt[clean] = validTs;
    changed = true;
  }

  if (!changed) return base;
  return normalizePresetStudio({
    ...base,
    importedAt: nextImportedAt,
  });
}

function stampHostPresetImportedAt(ctx, presetNames, ts = Date.now()) {
  const hostStore = ctx?.extensionSettings;
  if (!hostStore || typeof hostStore !== 'object') return;
  const current =
    hostStore[STM_NAMESPACE] && typeof hostStore[STM_NAMESPACE] === 'object'
      ? hostStore[STM_NAMESPACE]
      : (hostStore[STM_NAMESPACE] = {});
  current.presetStudio = recordPresetImportedAt(current.presetStudio, presetNames, ts);
  ctx.saveSettingsDebounced?.();
}

/**
 * 当预设重命名时，同步迁移 `defaultPreset`、`charBindings`、`chatBindings`、`archivedPresets`、`importedAt` 与 `reasoningBindings` 中的预设名引用，绝不断链。
 */
export function renamePresetReferences(presetStudio, oldName, newName) {
  const base = normalizePresetStudio(presetStudio);
  const from = cleanPresetName(oldName);
  const to = cleanPresetName(newName);
  if (!from || !to || from === to) return base;

  const nextDefault = base.defaultPreset === from ? to : base.defaultPreset;
  const nextBindings = {};
  for (const [k, v] of Object.entries(base.charBindings)) {
    nextBindings[k] = v === from ? to : v;
  }
  const nextChatBindings = {};
  for (const [k, v] of Object.entries(base.chatBindings || {})) {
    nextChatBindings[k] = v === from ? to : v;
  }
  const nextArchived = base.archivedPresets.map(name => (name === from ? to : name));
  const nextImportedAt = {};
  for (const [name, ts] of Object.entries(base.importedAt || {})) {
    nextImportedAt[name === from ? to : name] = ts;
  }
  const nextReasoningBindings = {};
  for (const [name, entry] of Object.entries(base.reasoningBindings || {})) {
    nextReasoningBindings[name === from ? to : name] = entry;
  }
  const nextSceneSnapshots = (base.sceneSnapshots || []).map(snap =>
    snap && snap.presetName === from ? { ...snap, presetName: to } : snap,
  );

  return normalizePresetStudio({
    ...base,
    defaultPreset: nextDefault,
    charBindings: nextBindings,
    chatBindings: nextChatBindings,
    archivedPresets: nextArchived,
    importedAt: nextImportedAt,
    reasoningBindings: nextReasoningBindings,
    sceneSnapshots: nextSceneSnapshots,
  });
}

/**
 * 当预设被物理删除时，自动清理残留在 `defaultPreset`、`charBindings`、`chatBindings`、`archivedPresets`、`importedAt` 与 `reasoningBindings` 中的死链。
 */
export function cleanupDeletedPresetReferences(presetStudio, deletedName) {
  const base = normalizePresetStudio(presetStudio);
  const target = cleanPresetName(deletedName);
  if (!target) return base;

  const nextDefault = base.defaultPreset === target ? '' : base.defaultPreset;
  const nextBindings = {};
  for (const [k, v] of Object.entries(base.charBindings)) {
    if (v !== target) {
      nextBindings[k] = v;
    }
  }
  const nextChatBindings = {};
  for (const [k, v] of Object.entries(base.chatBindings || {})) {
    if (v !== target) {
      nextChatBindings[k] = v;
    }
  }
  const nextArchived = base.archivedPresets.filter(name => name !== target);
  const nextImportedAt = { ...(base.importedAt || {}) };
  delete nextImportedAt[target];
  const nextReasoningBindings = { ...(base.reasoningBindings || {}) };
  delete nextReasoningBindings[target];

  return normalizePresetStudio({
    ...base,
    defaultPreset: nextDefault,
    charBindings: nextBindings,
    chatBindings: nextChatBindings,
    archivedPresets: nextArchived,
    importedAt: nextImportedAt,
    reasoningBindings: nextReasoningBindings,
  });
}

export const PRESET_REASONING_AUTOPARSE_OPTIONS = Object.freeze([
  { id: 'inherit', label: '跟随原生' },
  { id: 'on', label: '自动开启' },
  { id: 'off', label: '自动关闭' },
]);

/**
 * 读取指定预设绑定的「推理自动解析 & 推理格式化模板」联动规则。
 */
export function getPresetReasoningBinding(presetStudio, presetName) {
  const clean = cleanPresetName(presetName);
  if (!clean) {
    return { autoParse: 'inherit', templateName: '' };
  }
  const raw = presetStudio?.reasoningBindings?.[clean];
  if (!raw || typeof raw !== 'object') {
    return { autoParse: 'inherit', templateName: '' };
  }
  const rawMode = String(raw.autoParse || '').trim().toLowerCase();
  const autoParse = rawMode === 'on' || rawMode === 'off' ? rawMode : 'inherit';
  const templateName = typeof raw.templateName === 'string' ? raw.templateName.trim().slice(0, 160) : '';
  return { autoParse, templateName };
}

/**
 * 为指定预设写入或清空「推理自动解析 & 推理格式化模板」联动规则（纯函数，返回归一化后的新 `presetStudio`）。
 */
export function setPresetReasoningBinding(presetStudio, presetName, patch = {}) {
  const base = normalizePresetStudio(presetStudio);
  const clean = cleanPresetName(presetName);
  if (!clean) return base;

  const prev = getPresetReasoningBinding(base, clean);
  const nextAutoRaw =
    patch.autoParse !== undefined ? String(patch.autoParse || '').trim().toLowerCase() : prev.autoParse;
  const nextAutoParse = nextAutoRaw === 'on' || nextAutoRaw === 'off' ? nextAutoRaw : 'inherit';
  const nextTemplateName =
    patch.templateName !== undefined
      ? String(patch.templateName || '').trim().slice(0, 160)
      : prev.templateName;

  const nextReasoningBindings = { ...(base.reasoningBindings || {}) };
  if (nextAutoParse === 'inherit' && !nextTemplateName) {
    delete nextReasoningBindings[clean];
  } else {
    nextReasoningBindings[clean] = {
      autoParse: nextAutoParse,
      templateName: nextTemplateName,
    };
  }

  return normalizePresetStudio({
    ...base,
    reasoningBindings: nextReasoningBindings,
  });
}

/**
 * 读取酒馆当前「A（AI 回复格式化）-> 推理」状态与可用推理模板列表：
 * - 优先同时读取 `ctx.getPresetManager('reasoning')` 与原生 DOM `#reasoning_select` / `#reasoning_auto_parse`，
 *   兼容标准酒馆与 TauriTavern 懒挂载抽屉。
 */
export function getHostReasoningState({ getContext, doc = globalThis.document } = {}) {
  const ctx = getContext?.();
  const reasoningObj =
    ctx?.powerUserSettings?.reasoning && typeof ctx.powerUserSettings.reasoning === 'object'
      ? ctx.powerUserSettings.reasoning
      : null;

  const selectEl = doc?.getElementById?.('reasoning_select') || null;
  const autoParseEl = doc?.getElementById?.('reasoning_auto_parse') || null;

  let reasoningPm = null;
  if (typeof ctx?.getPresetManager === 'function') {
    try {
      reasoningPm = ctx.getPresetManager('reasoning') || null;
    } catch {
      reasoningPm = null;
    }
  }

  const templateMap = new Map();
  const templateNames = [];
  const pushTemplate = (name, obj = null) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    if (!templateMap.has(clean)) {
      templateNames.push(clean);
      templateMap.set(clean, obj || null);
    } else if (obj && !templateMap.get(clean)) {
      templateMap.set(clean, obj);
    }
  };

  if (typeof reasoningPm?.getPresetList === 'function') {
    try {
      const list = reasoningPm.getPresetList();
      const presetsArr = Array.isArray(list?.presets) ? list.presets : [];
      for (const tpl of presetsArr) {
        if (tpl && typeof tpl === 'object' && typeof tpl.name === 'string') {
          pushTemplate(tpl.name, tpl);
        }
      }
      if (Array.isArray(list?.preset_names)) {
        for (const n of list.preset_names) {
          pushTemplate(n);
        }
      } else if (list?.preset_names && typeof list.preset_names === 'object') {
        for (const n of Object.keys(list.preset_names)) {
          pushTemplate(n);
        }
      }
    } catch {
      // ignore host preset manager error
    }
  }

  if (selectEl?.options?.length) {
    for (const opt of Array.from(selectEl.options)) {
      const val = String(opt?.value ?? '').trim();
      const text = String(opt?.textContent ?? '').trim();
      pushTemplate(val || text);
    }
  }

  const activeTemplate = String(reasoningObj?.name || selectEl?.value || '').trim();
  if (activeTemplate) {
    pushTemplate(activeTemplate);
  }

  const autoParse =
    typeof reasoningObj?.auto_parse === 'boolean'
      ? reasoningObj.auto_parse
      : Boolean(autoParseEl?.checked);

  return {
    autoParse,
    activeTemplate,
    prefix: typeof reasoningObj?.prefix === 'string' ? reasoningObj.prefix : '',
    suffix: typeof reasoningObj?.suffix === 'string' ? reasoningObj.suffix : '',
    separator: typeof reasoningObj?.separator === 'string' ? reasoningObj.separator : '',
    templateNames,
    templateMap,
    selectEl,
    autoParseEl,
    reasoningObj,
    reasoningPm,
  };
}

/**
 * 切换预设或调整预设绑定时，将当前预设绑定的「自动解析开关 + 推理格式化模板」幂等同步至酒馆宿主：
 * - 未设置绑定的预设（`autoParse === 'inherit'` 且 `templateName === ''`）完全零干预；
 * - 若宿主当前状态已与绑定目标一致，幂等跳过且绝不派发冗余事件；
 * - 同时同步 `power_user.reasoning`（含 `prefix/suffix/separator`）与原生 `#reasoning_select` / `#reasoning_auto_parse` DOM。
 */
export function applyReasoningBindingForPreset(
  presetName,
  { store = null, getContext, doc = globalThis.document, bindingOverride = null } = {},
) {
  const cleanName = cleanPresetName(presetName);
  const binding =
    bindingOverride || getPresetReasoningBinding(store?.get?.()?.presetStudio, cleanName);
  if (binding.autoParse === 'inherit' && !binding.templateName) {
    return { applied: false, reason: 'inherit', presetName: cleanName };
  }

  const ctx = getContext?.();
  const host = getHostReasoningState({ getContext, doc });
  const EventCtor = globalThis.Event || class MockEvent { constructor(type) { this.type = type; } };

  let changedTemplate = false;
  let templateMissing = false;
  let appliedTemplateName = '';

  if (binding.templateName) {
    const targetLower = binding.templateName.toLowerCase();
    const matchedName =
      host.templateNames.find(n => n === binding.templateName) ||
      host.templateNames.find(n => n.toLowerCase() === targetLower) ||
      '';

    if (!matchedName) {
      templateMissing = true;
    } else {
      appliedTemplateName = matchedName;
      const tplObj = host.templateMap.get(matchedName) || null;
      const needSwitchTemplate =
        host.activeTemplate !== matchedName ||
        Boolean(host.selectEl && String(host.selectEl.value || '').trim() !== matchedName);

      if (needSwitchTemplate) {
        if (host.selectEl) {
          let optMatched = false;
          if (host.selectEl.options?.length) {
            for (const opt of Array.from(host.selectEl.options)) {
              const hit = String(opt?.value ?? '').trim() === matchedName;
              opt.selected = hit;
              if (hit) optMatched = true;
            }
          }
          if (optMatched || !host.selectEl.options?.length) {
            host.selectEl.value = matchedName;
            host.selectEl.dispatchEvent?.(new EventCtor('change', { bubbles: true }));
          }
        }

        if (host.reasoningObj) {
          host.reasoningObj.name = matchedName;
          if (tplObj) {
            if (typeof tplObj.prefix === 'string') host.reasoningObj.prefix = tplObj.prefix;
            if (typeof tplObj.suffix === 'string') host.reasoningObj.suffix = tplObj.suffix;
            if (typeof tplObj.separator === 'string') host.reasoningObj.separator = tplObj.separator;
          }
        }

        if (tplObj) {
          const prefixEl = doc?.getElementById?.('reasoning_prefix');
          const suffixEl = doc?.getElementById?.('reasoning_suffix');
          const sepEl = doc?.getElementById?.('reasoning_separator');
          if (prefixEl && typeof tplObj.prefix === 'string') prefixEl.value = tplObj.prefix;
          if (suffixEl && typeof tplObj.suffix === 'string') suffixEl.value = tplObj.suffix;
          if (sepEl && typeof tplObj.separator === 'string') sepEl.value = tplObj.separator;
        }
        changedTemplate = true;
      }
    }
  }

  let changedAutoParse = false;
  if (binding.autoParse === 'on' || binding.autoParse === 'off') {
    const want = binding.autoParse === 'on';
    const currentObjVal =
      typeof host.reasoningObj?.auto_parse === 'boolean' ? host.reasoningObj.auto_parse : null;
    const currentDomVal =
      host.autoParseEl && 'checked' in host.autoParseEl ? Boolean(host.autoParseEl.checked) : null;

    if (currentObjVal !== want || (currentDomVal !== null && currentDomVal !== want)) {
      if (host.reasoningObj) {
        host.reasoningObj.auto_parse = want;
      }
      if (host.autoParseEl && 'checked' in host.autoParseEl) {
        host.autoParseEl.checked = want;
        host.autoParseEl.dispatchEvent?.(new EventCtor('change', { bubbles: true }));
      }
      changedAutoParse = true;
    }
  }

  if (changedTemplate || changedAutoParse) {
    ctx?.saveSettingsDebounced?.();
  }

  return {
    applied: changedTemplate || changedAutoParse,
    changedTemplate,
    changedAutoParse,
    templateMissing,
    templateName: appliedTemplateName || binding.templateName,
    autoParse: binding.autoParse,
    presetName: cleanName,
  };
}

// ============================================================================
// 二、「常用预设」与「预设仓库（归档收纳）」分流与筛选
// ============================================================================

/**
 * 将某个预设收进「预设仓库」或移回「常用预设」（纯函数）。
 */
export function toggleArchivePreset(presetStudio, presetName, shouldArchive = null) {
  const base = normalizePresetStudio(presetStudio);
  const target = cleanPresetName(presetName);
  if (!target) return base;

  const currentlyArchived = base.archivedPresets.includes(target);
  const nextFlag = typeof shouldArchive === 'boolean' ? shouldArchive : !currentlyArchived;
  const nextArchived = nextFlag
    ? [...base.archivedPresets, target]
    : base.archivedPresets.filter(item => item !== target);

  return normalizePresetStudio({
    ...base,
    archivedPresets: nextArchived,
  });
}

/**
 * 将酒馆当前全部预设分流为「常用预设」与「预设仓库」，并附带激活态、全局默认态与绑卡数量统计。
 */
export function partitionPresetsByArchive(
  allPresetNames = [],
  presetStudio = {},
  { activePresetName = '', query = '' } = {},
) {
  const ps = normalizePresetStudio(presetStudio);
  const archivedSet = new Set(ps.archivedPresets);
  const activeClean = cleanPresetName(activePresetName);
  const q = String(query || '').trim().toLowerCase();

  // 预聚合每个预设绑定的实体键数组
  const boundKeysByPreset = new Map();
  for (const [entityKey, pName] of Object.entries(ps.charBindings)) {
    const clean = cleanPresetName(pName);
    if (!clean) continue;
    const arr = boundKeysByPreset.get(clean) || [];
    arr.push(entityKey);
    boundKeysByPreset.set(clean, arr);
  }

  const seen = new Set();
  const allCommon = [];
  const allArchived = [];

  for (const raw of Array.isArray(allPresetNames) ? allPresetNames : []) {
    const name = cleanPresetName(raw);
    if (!name || seen.has(name)) continue;
    seen.add(name);

    const boundKeys = boundKeysByPreset.get(name) || [];
    const item = {
      name,
      isActive: name === activeClean,
      isDefault: name === ps.defaultPreset,
      isArchived: archivedSet.has(name),
      boundCount: boundKeys.length,
      boundKeys,
      importedAt: Number(ps.importedAt?.[name]) || 0,
    };

    if (item.isArchived) {
      allArchived.push(item);
    } else {
      allCommon.push(item);
    }
  }

  const matchFn = item => (!q ? true : item.name.toLowerCase().includes(q));
  const pinActiveFirst = items => {
    const idx = items.findIndex(it => it.isActive);
    if (idx <= 0) return items;
    return [items[idx], ...items.slice(0, idx), ...items.slice(idx + 1)];
  };

  return {
    commonPresets: pinActiveFirst(allCommon.filter(matchFn)),
    archivedPresets: pinActiveFirst(allArchived.filter(matchFn)),
    totalCommonCount: allCommon.length,
    totalArchivedCount: allArchived.length,
    totalCount: allCommon.length + allArchived.length,
  };
}

// ============================================================================
// 三、宿主预设列表读取、无损连接保护切换 & 切卡自动切预设引擎
// ============================================================================

/**
 * 读取酒馆当前 Chat Completion (`openai`) 的全部预设列表与当前生效预设名。
 */
export function getHostPresetState({
  getContext,
  openAiModule = null,
  doc = globalThis.document,
} = {}) {
  const ctx = getContext?.();
  const openAiMod = openAiModule || cachedHostOpenAiMod;

  let pm = null;
  if (typeof ctx?.getPresetManager === 'function') {
    const explicitOaiPm = ctx.getPresetManager('openai');
    if (explicitOaiPm) {
      pm = explicitOaiPm;
    } else {
      const fallbackPm = ctx.getPresetManager();
      if (fallbackPm && (!fallbackPm.apiId || fallbackPm.apiId === 'openai')) {
        pm = fallbackPm;
      }
    }
  }

  const domSelectEl = doc?.getElementById?.('settings_preset_openai') || null;
  const pmSelectEl =
    pm?.select?.[0] ||
    (pm?.select && typeof pm.select === 'object' && 'options' in pm.select ? pm.select : null);
  const selectEl = domSelectEl || pmSelectEl || null;

  const optionEntries = [];
  const seen = new Set();

  if (selectEl?.options?.length) {
    for (let i = 0; i < selectEl.options.length; i += 1) {
      const opt = selectEl.options[i];
      const val = String(opt?.value ?? '');
      const rawName = String(opt?.textContent ?? opt?.text ?? '');
      const name = cleanPresetName(rawName);
      if (!name || val === 'gui' || seen.has(name)) continue;
      seen.add(name);
      optionEntries.push({ name, rawName, optionValue: val });
    }
  }

  if (optionEntries.length === 0 && pm) {
    const pmNames = typeof pm.getAllPresets === 'function' ? pm.getAllPresets() : [];
    const listInfo = typeof pm.getPresetList === 'function' ? pm.getPresetList('openai') : null;
    const nameMap = listInfo?.preset_names && typeof listInfo.preset_names === 'object' ? listInfo.preset_names : {};

    for (const raw of Array.isArray(pmNames) ? pmNames : []) {
      const rawName = String(raw ?? '');
      const name = cleanPresetName(rawName);
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const val =
        typeof pm.findPreset === 'function'
          ? pm.findPreset(rawName) ?? pm.findPreset(name)
          : nameMap[rawName] !== undefined
            ? String(nameMap[rawName])
            : nameMap[name] !== undefined
              ? String(nameMap[name])
              : name;
      optionEntries.push({ name, rawName, optionValue: val !== undefined ? String(val) : name });
    }

    if (optionEntries.length === 0 && nameMap && !Array.isArray(nameMap)) {
      for (const [rawKey, idx] of Object.entries(nameMap)) {
        const name = cleanPresetName(rawKey);
        if (!name || seen.has(name)) continue;
        seen.add(name);
        optionEntries.push({ name, rawName: rawKey, optionValue: String(idx) });
      }
    }
  }

  if (
    optionEntries.length === 0 &&
    openAiMod?.openai_setting_names &&
    typeof openAiMod.openai_setting_names === 'object' &&
    !Array.isArray(openAiMod.openai_setting_names)
  ) {
    for (const [rawKey, idx] of Object.entries(openAiMod.openai_setting_names)) {
      const name = cleanPresetName(rawKey);
      if (!name || seen.has(name)) continue;
      seen.add(name);
      optionEntries.push({ name, rawName: rawKey, optionValue: String(idx) });
    }
  }

  let activePreset = '';
  let activePresetRawName = '';
  let isGuiPreset = false;

  if (selectEl) {
    let selectedOpt = selectEl.selectedOptions?.[0] || null;
    if (!selectedOpt && typeof selectEl.selectedIndex === 'number' && selectEl.selectedIndex >= 0) {
      selectedOpt = selectEl.options?.[selectEl.selectedIndex] || null;
    }
    if (!selectedOpt && selectEl.value !== undefined && selectEl.options?.length) {
      selectedOpt = Array.from(selectEl.options).find(o => String(o.value) === String(selectEl.value)) || null;
    }
    if (selectedOpt) {
      if (String(selectedOpt.value) === 'gui') {
        isGuiPreset = true;
      } else {
        activePresetRawName = String(selectedOpt.textContent ?? selectedOpt.text ?? '');
      }
      activePreset = cleanPresetName(String(selectedOpt.textContent ?? selectedOpt.text ?? ''));
    }
  }

  if (!activePreset && !isGuiPreset && typeof pm?.getSelectedPresetName === 'function') {
    const selVal = typeof pm.getSelectedPreset === 'function' ? pm.getSelectedPreset() : '';
    if (selVal === 'gui') {
      isGuiPreset = true;
    } else {
      const rawSelected = String(pm.getSelectedPresetName() || '');
      activePresetRawName = rawSelected;
      activePreset = cleanPresetName(rawSelected);
    }
  }

  if (!activePreset && !isGuiPreset) {
    const fromOai = ctx?.chatCompletionSettings?.preset_settings_openai;
    if (fromOai === 'gui') isGuiPreset = true;
    else {
      const rawFromOai = String(fromOai || '');
      activePresetRawName = rawFromOai;
      activePreset = cleanPresetName(rawFromOai);
    }
  } else if (!isGuiPreset) {
    // 若底层 oai_settings.preset_settings_openai 明确指向书库中另一套真实预设，
    // 说明先前的 DOM <select> 失步（如被拦截脚本中断切换）导致下拉框名字与实际生效条目错位；
    // 仅当两者同在有效选项列表中且与当前 selectEl 冲突时，以真正驱动 prompts 的 oai_settings 为准
    const rawLiveOai = String(ctx?.chatCompletionSettings?.preset_settings_openai || '');
    const liveOai = cleanPresetName(rawLiveOai);
    if (liveOai && liveOai !== 'gui' && liveOai !== activePreset) {
      const liveHit = optionEntries.find(item => item.name === liveOai);
      if (liveHit) {
        activePreset = liveHit.name;
        activePresetRawName = liveHit.rawName || liveHit.name;
      }
    }
  }

  return {
    presetNames: optionEntries.map(item => item.name),
    optionEntries,
    activePreset,
    activePresetRawName: activePreset ? activePresetRawName || activePreset : '',
    isGuiPreset,
    presetManager: pm,
    selectEl,
  };
}

/**
 * 兼容 TauriTavern 面板休眠（`top-settings-panel-parking.js` 非 compat 档位）：
 * 当原版左侧预设抽屉 `#left-nav-panel` 关闭时，TT 会把包含 `#settings_preset_openai` 的子树从 `document` 摘除；
 * 此时直接触发 `change` 会令宿主 `onSettingsPresetChange()` 里的 `$('#settings_preset_openai').find(':selected').text()` 查到空串，
 * 进而让 `openai_settings[undefined]` 在 `migrateChatCompletionSettings` 抛 `strip_old_tool_calls` 异常并中断酒馆助手预设脚本/正则更新。
 * 桥接期间将原 `<select>` 临时挂入隐藏容器接入 `document`（保留全部 jQuery/原生监听，零破坏 TT 停放锚点），
 * 切完并在 `finally` 内 100% 原位放回其原始 `parentNode`/`nextSibling`。
 */
async function withConnectedPresetSelect(selectEl, doc, run) {
  const body = doc?.body || null;
  const hasSameIdInDoc = Boolean(
    selectEl?.id && typeof doc?.getElementById === 'function' && doc.getElementById(selectEl.id),
  );
  const isDetached = Boolean(
    selectEl &&
      body &&
      typeof body.appendChild === 'function' &&
      !hasSameIdInDoc &&
      (selectEl.isConnected === false ||
        (selectEl.isConnected === undefined &&
          selectEl.parentNode &&
          typeof doc?.contains === 'function' &&
          !doc.contains(selectEl))),
  );
  if (!isDetached) {
    return run(false);
  }

  const origParent = selectEl.parentNode || null;
  const origNext = selectEl.nextSibling || null;
  const bridge = doc.createElement('div');
  bridge.setAttribute('data-stm-tt-select-bridge', '1');
  bridge.setAttribute('aria-hidden', 'true');
  if (bridge.style) {
    bridge.style.display = 'none';
  }
  try {
    bridge.appendChild(selectEl);
    body.appendChild(bridge);
    return await run(true);
  } finally {
    try {
      if (selectEl.parentNode === bridge) {
        if (origParent && typeof origParent.insertBefore === 'function') {
          const refNode = origNext && origNext.parentNode === origParent ? origNext : null;
          origParent.insertBefore(selectEl, refNode);
        } else if (typeof bridge.removeChild === 'function') {
          bridge.removeChild(selectEl);
        }
      }
    } finally {
      if (bridge.parentNode && typeof bridge.parentNode.removeChild === 'function') {
        bridge.parentNode.removeChild(bridge);
      } else {
        bridge.remove?.();
      }
    }
  }
}

/**
 * 切换酒馆当前生效预设，并强制开启 API 连接保护（`bind_preset_to_connection = false`），
 * 100% 防止切换预设冲掉玩家在第 1 单「API 与模型工作台」配好的中转站地址、密钥与模型！
 */
export async function selectHostPresetByName(
  presetName,
  { getContext, store = null, doc = globalThis.document } = {},
) {
  const target = cleanPresetName(presetName);
  if (!target) {
    return { ok: false, reason: 'empty_name' };
  }

  const ctx = getContext?.();
  const state = getHostPresetState({ getContext, doc });
  const prevLivePreset = cleanPresetName(ctx?.chatCompletionSettings?.preset_settings_openai || '');
  // 只有当 DOM 下拉框与真实宿主 oai_settings.preset_settings_openai 均已对准目标预设时才跳过，
  // 防止先前异常切换遗留的 <select> 失步值导致再次点击同一预设被永久跳过（“切换预设没反应”）
  if (state.activePreset === target && (!prevLivePreset || prevLivePreset === target)) {
    return { ok: true, skipped: true, presetName: target };
  }

  const normalizedTarget = normalizePresetLookupKey(target);
  const hit = state.optionEntries.find(
    item =>
      item.name === target ||
      (normalizedTarget && normalizePresetLookupKey(item.rawName || item.name) === normalizedTarget),
  );
  let optionValue = hit?.optionValue;
  if (optionValue === undefined && typeof state.presetManager?.findPreset === 'function') {
    const found = state.presetManager.findPreset(target);
    if (found !== undefined && found !== null && found !== '') {
      optionValue = String(found);
    }
  }

  if (optionValue === undefined) {
    return { ok: false, reason: 'not_found', presetName: target };
  }

  // 核心保护：在触发预设切换前，强制关闭「将预设绑定至连接」，防止预设内旧连接覆盖当前站子！
  if (ctx?.chatCompletionSettings && typeof ctx.chatCompletionSettings === 'object') {
    ctx.chatCompletionSettings.bind_preset_to_connection = false;
  }
  const bindCheck = doc?.getElementById?.('bind_preset_to_connection');
  if (bindCheck && 'checked' in bindCheck) {
    bindCheck.checked = false;
  }

  const buildPromptsQuickSig = prompts => {
    if (!Array.isArray(prompts) || prompts.length === 0) return '';
    const firstId = String(prompts[0]?.identifier || prompts[0]?.name || '');
    const midId = String(prompts[Math.floor(prompts.length / 2)]?.identifier || '');
    const lastId = String(prompts[prompts.length - 1]?.identifier || prompts[prompts.length - 1]?.name || '');
    return `${prompts.length}:${firstId}:${midId}:${lastId}`;
  };
  const prevSelectValue = state.selectEl?.value;
  const prevSelectedIndex =
    state.selectEl && 'selectedIndex' in state.selectEl ? state.selectEl.selectedIndex : -1;
  const prevPromptsSig = buildPromptsQuickSig(ctx?.chatCompletionSettings?.prompts);
  const storedTargetPresetBefore = readStoredPresetByName(target, {
    pm: state.presetManager,
    selectEl: state.selectEl,
    preferredRawName: hit?.rawName || '',
  });
  const storedTargetSig = buildPromptsQuickSig(storedTargetPresetBefore?.prompts);

  const hasSelectOptions = Boolean(
    state.selectEl && (Array.isArray(state.selectEl.options) || state.selectEl.options?.length),
  );
  if (hasSelectOptions) {
    await withConnectedPresetSelect(state.selectEl, doc, async wasDetached => {
      const opts = Array.from(state.selectEl.options);
      let matchedIdx = -1;
      for (let i = 0; i < opts.length; i += 1) {
        const opt = opts[i];
        const isHit =
          optionValue !== ''
            ? String(opt?.value ?? '') === String(optionValue)
            : cleanPresetName(String(opt?.textContent ?? opt?.text ?? '')) === target;
        if (isHit && matchedIdx < 0) matchedIdx = i;
      }
      if (matchedIdx >= 0) {
        for (let i = 0; i < opts.length; i += 1) {
          opts[i].selected = i === matchedIdx;
        }
        if ('selectedIndex' in state.selectEl) {
          state.selectEl.selectedIndex = matchedIdx;
        }
        state.selectEl.value = String(opts[matchedIdx]?.value ?? optionValue);
      } else {
        state.selectEl.value = String(optionValue);
      }

      const jq = globalThis.jQuery || globalThis.$;
      const hasJqChangeHandler = Boolean(
        typeof jq?._data === 'function' &&
          Array.isArray(jq._data(state.selectEl, 'events')?.change) &&
          jq._data(state.selectEl, 'events').change.length > 0,
      );
      const prevAppPromise =
        typeof cachedHostOpenAiMod?.getPresetApplicationPromise === 'function'
          ? cachedHostOpenAiMod.getPresetApplicationPromise()
          : null;

      // 优先派发真实原生 DOM `change` 事件（与用户手点 #settings_preset_openai 下拉框 100% 等价）：
      // 既能触发 TauriTavern 与第三方插件的原生捕获监听（如懒加载水合），也能照常触发酒馆 jQuery onSettingsPresetChange
      // 并完整派发 OAI_PRESET_CHANGED_AFTER（酒馆助手预设脚本）与 PRESET_CHANGED（预设正则），
      // 彻底避免 PresetManager.selectPreset 内部 jQuery `.trigger('change')` 绕过原生捕获链导致预设未水合报错中断！
      const EventCtor =
        globalThis.Event ||
        class MockEvent {
          constructor(type, init = {}) {
            this.type = type;
            this.bubbles = Boolean(init?.bubbles);
            this.cancelable = Boolean(init?.cancelable);
            this.defaultPrevented = false;
          }
          preventDefault() {
            if (this.cancelable) this.defaultPrevented = true;
          }
        };
      const changeEvt = new EventCtor('change', { bubbles: true, cancelable: true });
      state.selectEl.dispatchEvent?.(changeEvt);

      const openAiMod = cachedHostOpenAiMod || (await primeHostOpenAiModule({ doc }));
      const nextAppPromise =
        typeof openAiMod?.getPresetApplicationPromise === 'function'
          ? openAiMod.getPresetApplicationPromise()
          : null;
      if (nextAppPromise && typeof nextAppPromise.then === 'function') {
        try {
          await nextAppPromise;
        } catch {
          // 避免宿主单次异常卡住伴侣收尾
        }
      }

      if (changeEvt.defaultPrevented) {
        const deadline = Date.now() + 2500;
        while (Date.now() < deadline) {
          const curName = cleanPresetName(ctx?.chatCompletionSettings?.preset_settings_openai || '');
          if (curName === target) break;
          await new Promise(resolve => setTimeout(resolve, 40));
        }
        if (typeof openAiMod?.getPresetApplicationPromise === 'function') {
          try {
            await openAiMod.getPresetApplicationPromise();
          } catch {
            // ignore
          }
        }
      }

      const liveAfterNative = cleanPresetName(ctx?.chatCompletionSettings?.preset_settings_openai || '');
      const hasTrackedLivePreset = Boolean(
        ctx?.chatCompletionSettings &&
          typeof ctx.chatCompletionSettings.preset_settings_openai === 'string' &&
          prevLivePreset,
      );
      // 真实酒馆中 onSettingsPresetChange 会同步改写 preset_settings_openai 并刷新 presetApplicationPromise；
      // 若宿主明确追踪了 preset_settings_openai 但仍停留在旧预设且无新应用 Promise，即便绑着 jQuery 监听或曾被拦住，也必须自动兜底走 presetManager.selectPreset！
      const nativeHandled = hasTrackedLivePreset
        ? Boolean(liveAfterNative === target || (nextAppPromise && nextAppPromise !== prevAppPromise))
        : Boolean(
            changeEvt.defaultPrevented ||
              hasJqChangeHandler ||
              (nextAppPromise && nextAppPromise !== prevAppPromise) ||
              liveAfterNative === target,
          );

      if (!nativeHandled) {
        if (typeof state.presetManager?.selectPreset === 'function') {
          await state.presetManager.selectPreset(optionValue);
          if (typeof openAiMod?.getPresetApplicationPromise === 'function') {
            try {
              await openAiMod.getPresetApplicationPromise();
            } catch {
              // ignore
            }
          }
        } else if (ctx?.chatCompletionSettings && typeof ctx.chatCompletionSettings === 'object') {
          ctx.chatCompletionSettings.preset_settings_openai = target;
        }
      }

      if (wasDetached && !nextAppPromise) {
        await Promise.resolve();
        await Promise.resolve();
      }
    });
  } else if (typeof state.presetManager?.selectPreset === 'function') {
    await withConnectedPresetSelect(state.selectEl, doc, async () => {
      await state.presetManager.selectPreset(optionValue);
    });
  } else if (ctx?.chatCompletionSettings && typeof ctx.chatCompletionSettings === 'object') {
    ctx.chatCompletionSettings.preset_settings_openai = target;
  }

  // 防“顶部名字切了、下面条目仍是旧预设”错位自愈校验：
  // 1) 若宿主明确追踪 preset_settings_openai 且最终仍停在旧预设（如被第三方未保存拦截脚本取消），回滚下拉框防错位；
  // 2) 若名字已切到目标预设、但 prompts 仍停留在旧预设快照而目标预设在酒馆仓库里有真实不同条目，立即从目标预设补水合 prompts 与 prompt_order！
  const finalLivePreset = cleanPresetName(ctx?.chatCompletionSettings?.preset_settings_openai || '');
  const hadTrackedLivePreset = Boolean(
    ctx?.chatCompletionSettings &&
      typeof ctx.chatCompletionSettings.preset_settings_openai === 'string' &&
      prevLivePreset,
  );
  if (hadTrackedLivePreset && finalLivePreset && finalLivePreset !== target) {
    if (state.selectEl) {
      try {
        if (prevSelectedIndex >= 0 && state.selectEl.options?.length > prevSelectedIndex) {
          for (let i = 0; i < state.selectEl.options.length; i += 1) {
            state.selectEl.options[i].selected = i === prevSelectedIndex;
          }
          if ('selectedIndex' in state.selectEl) state.selectEl.selectedIndex = prevSelectedIndex;
        }
        if (prevSelectValue !== undefined) state.selectEl.value = prevSelectValue;
      } catch {
        // ignore rollback error
      }
    }
    return {
      ok: false,
      skipped: false,
      reason: 'switch_blocked',
      presetName: target,
      activePreset: finalLivePreset,
    };
  }

  const promptsSigAfter = buildPromptsQuickSig(ctx?.chatCompletionSettings?.prompts);
  const storedTargetPreset =
    readStoredPresetByName(target, {
      pm: state.presetManager,
      selectEl: state.selectEl,
      preferredRawName: hit?.rawName || '',
    }) || storedTargetPresetBefore;
  const targetStoredSig = buildPromptsQuickSig(storedTargetPreset?.prompts) || storedTargetSig;
  if (
    ctx?.chatCompletionSettings &&
    Array.isArray(storedTargetPreset?.prompts) &&
    storedTargetPreset.prompts.length > 0 &&
    prevPromptsSig &&
    targetStoredSig &&
    targetStoredSig !== prevPromptsSig &&
    promptsSigAfter === prevPromptsSig
  ) {
    ctx.chatCompletionSettings.prompts = structuredClone(storedTargetPreset.prompts);
    if (Array.isArray(storedTargetPreset.prompt_order)) {
      ctx.chatCompletionSettings.prompt_order = structuredClone(storedTargetPreset.prompt_order);
    }
    syncHostPromptManagerAndSettings({ getContext, doc });
  }

  clearPresetPromptGroupGuard();
  let reasoningSync = null;
  if (store) {
    reasoningSync = applyReasoningBindingForPreset(target, { store, getContext, doc });
  }
  return { ok: true, skipped: false, presetName: target, reasoningSync };
}

/**
 * 判断本次 `CHAT_CHANGED` 是否属于「真正进入了聊天、切换了角色/群聊实体、或在同角色内切换了不同存档」，
 * 用于决定是否触发自动套用绑定预设：
 * - 从首页进入角色 (`'' -> 'char:a.png'`) 或切换不同角色 (`'char:a.png' -> 'char:b.png'`)：`shouldSync: true`；
 * - 退回首页/书架 (`'char:a.png' -> ''`)：`shouldSync: false, sameEntity: false`；
 * - 同角色内切换不同存档（`prevChatKey !== nextChatKey` 且两者非空）：`shouldSync: true, sameEntity: true, sameChat: false`；
 * - 同角色同存档内重载（如带内嵌正则或酒馆助手脚本的预设在切入时触发 `reloadCurrentChat()`）：
 *   严禁强制弹回绑定预设 (`shouldSync: false, sameEntity: true`)！
 */
export function evaluateChatChangedPresetSync({
  prevEntityKey = '',
  nextEntityKey = '',
  prevChatKey,
  nextChatKey,
} = {}) {
  const prev = getEntityBindingKey(prevEntityKey);
  const next = getEntityBindingKey(nextEntityKey);
  const trackChat = prevChatKey !== undefined || nextChatKey !== undefined;
  const prevC = trackChat ? getChatBindingKey(prevChatKey) : '';
  const nextC = trackChat ? getChatBindingKey(nextChatKey) : '';

  if (!next) {
    return trackChat
      ? { shouldSync: false, sameEntity: false, sameChat: false, nextEntityKey: '', nextChatKey: '' }
      : { shouldSync: false, sameEntity: false, nextEntityKey: '' };
  }
  if (prev && prev === next) {
    if (trackChat && prevC && nextC && prevC !== nextC) {
      return {
        shouldSync: true,
        sameEntity: true,
        sameChat: false,
        nextEntityKey: next,
        nextChatKey: nextC,
      };
    }
    return trackChat
      ? { shouldSync: false, sameEntity: true, sameChat: true, nextEntityKey: next, nextChatKey: nextC }
      : { shouldSync: false, sameEntity: true, nextEntityKey: next };
  }
  return trackChat
    ? { shouldSync: true, sameEntity: false, sameChat: false, nextEntityKey: next, nextChatKey: nextC }
    : { shouldSync: true, sameEntity: false, nextEntityKey: next };
}

/**
 * 切卡自动切换预设协调器（供 `index.js` 在 `CHAT_CHANGED` 与 `APP_READY` 时幂等调用）。
 */
export async function syncPresetForActiveChat({
  getContext,
  store,
  doc = globalThis.document,
  onSwitched = null,
  shouldAbort = null,
} = {}) {
  const settings = store?.get?.();
  if (!settings?.shellEnabled || !settings?.modules?.presets) {
    return { switched: false, reason: 'disabled' };
  }

  if (typeof shouldAbort === 'function' && shouldAbort()) {
    return { switched: false, superseded: true, reason: 'superseded' };
  }

  const ctx = getContext?.();
  if (!hasActiveChatSelection(ctx)) {
    return { switched: false, reason: 'no_active_chat' };
  }

  const mainApiEl = doc?.getElementById?.('main_api');
  const activeApi = String(mainApiEl?.value || ctx?.mainApi || ctx?.main_api || 'openai')
    .trim()
    .toLowerCase();
  if (activeApi && activeApi !== 'openai') {
    return { switched: false, reason: 'non_chat_completion_api' };
  }

  const hostState = getHostPresetState({ getContext, doc });
  if (hostState.presetNames.length === 0) {
    return { switched: false, reason: 'no_presets_loaded' };
  }

  const resolved = resolveTargetPresetForEntity(settings.presetStudio, ctx, hostState.presetNames);
  if (!resolved.targetPreset) {
    return {
      switched: false,
      reason: 'no_target',
      chatBoundMissing: resolved.chatBoundMissing,
      boundMissing: resolved.boundMissing,
      defaultMissing: resolved.defaultMissing,
    };
  }

  if (hostState.activePreset === resolved.targetPreset) {
    return {
      switched: false,
      skipped: true,
      presetName: resolved.targetPreset,
      source: resolved.source,
    };
  }

  if (typeof shouldAbort === 'function' && shouldAbort()) {
    return { switched: false, superseded: true, reason: 'superseded' };
  }

  const res = await selectHostPresetByName(resolved.targetPreset, { getContext, store, doc });
  if (res.ok && !res.skipped) {
    if (typeof shouldAbort !== 'function' || !shouldAbort()) {
      onSwitched?.({
        presetName: resolved.targetPreset,
        source: resolved.source,
        reasoningSync: res.reasoningSync || null,
      });
    }
    return {
      switched: true,
      presetName: resolved.targetPreset,
      source: resolved.source,
      reasoningSync: res.reasoningSync || null,
    };
  }

  return {
    switched: false,
    skipped: Boolean(res.skipped),
    reason: res.reason || 'noop',
  };
}

/**
 * 创建切卡预设同步的「防重入串行 + 最新序号优先」调度器：
 * 确保在玩家极速连点书架切换多张卡（卡1 -> 卡2 -> 卡3）时：
 * 1. 先执行 `beforeSync`（如 flush 切卡前未落盘的预设改动）；
 * 2. 严格等待正在执行中的前序 `selectPreset` 收尾，绝不并发交错污染 `oai_settings`；
 * 3. 自动丢弃被超越的中间卡片序号，100% 精准停留在最后一张卡片的目标预设上！
 */
export function createActiveChatPresetSyncScheduler({
  runSync,
  beforeSync = null,
  isEnabled = () => true,
  setTimer = globalThis.setTimeout?.bind(globalThis) || setTimeout,
  clearTimer = globalThis.clearTimeout?.bind(globalThis) || clearTimeout,
} = {}) {
  let timerId = 0;
  let latestSeq = 0;
  let inFlight = Promise.resolve(null);

  function schedule(delayMs = 30) {
    if (timerId) {
      clearTimer(timerId);
      timerId = 0;
    }
    const seq = ++latestSeq;
    return new Promise(resolve => {
      timerId = setTimer(() => {
        timerId = 0;
        const nextTask = inFlight
          .catch(() => null)
          .then(async () => {
            if (!isEnabled() || seq !== latestSeq) {
              return { switched: false, superseded: true };
            }
            if (typeof beforeSync === 'function') {
              await beforeSync();
            }
            if (!isEnabled() || seq !== latestSeq) {
              return { switched: false, superseded: true };
            }
            const isCurrent = () => isEnabled() && seq === latestSeq;
            return await runSync({ isCurrent, shouldAbort: () => !isCurrent(), seq });
          });
        inFlight = nextTask;
        nextTask.then(resolve, err => {
          console.warn('[ST伴侣] 切卡自动切换预设跳过:', err);
          resolve({ switched: false, reason: 'error' });
        });
      }, delayMs);
    });
  }

  function cancel() {
    latestSeq += 1;
    if (timerId) {
      clearTimer(timerId);
      timerId = 0;
    }
  }

  return {
    schedule,
    cancel,
    getLatestSeq: () => latestSeq,
  };
}

// ============================================================================
// 四、预设导入脱敏 / 导出备份 / 另存副本 / 重命名 / 删除 + 第 3 单快照接口
// ============================================================================

function looksLikeValidChatCompletionPreset(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  // 排除角色卡 V2/V3 与纯世界书文件，防止误导进预设列表
  if (obj.spec === 'chara_card_v2' || obj.spec === 'chara_card_v3') return false;
  if (obj.entries && typeof obj.entries === 'object' && !Array.isArray(obj.prompts) && obj.temperature === undefined) {
    return false;
  }
  return (
    Array.isArray(obj.prompts) ||
    Array.isArray(obj.prompt_order) ||
    typeof obj.temperature === 'number' ||
    typeof obj.temp_openai === 'number' ||
    obj.openai_max_context !== undefined ||
    obj.openai_max_tokens !== undefined ||
    typeof obj.main_prompt === 'string'
  );
}

/**
 * 清洗并脱敏任意预设对象（移除反代地址、反代密码、自定义 URL 与私钥字段）。
 */
export function stripSensitivePresetFields(rawObj = {}, { clone = true } = {}) {
  const target = clone ? structuredClone(rawObj) : rawObj;
  for (const field of PRESET_SENSITIVE_FIELDS) {
    delete target[field];
  }
  for (const extra of EXTRA_STRIP_KEYS) {
    delete target[extra];
  }
  return target;
}

/**
 * 校验并清洗导入的预设 JSON 数据，自动剥离外部预设可能夹带的 `reverse_proxy` / `proxy_password` 等敏感字段。
 */
export function sanitizePresetForImport(rawInput, fallbackFileName = '导入预设') {
  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput);
    } catch {
      throw new Error(`「${fallbackFileName}」不是合法的 JSON 格式文件`);
    }
  }

  if (!looksLikeValidChatCompletionPreset(parsed)) {
    throw new Error(`「${fallbackFileName}」不是有效的酒馆对话预设 JSON（请确认未误选角色卡或世界书文件）`);
  }

  const sanitized = stripSensitivePresetFields(parsed);

  // 兼容部分旧预设仅带 temp_openai 未带 temperature 的情况
  if (sanitized.temperature === undefined && typeof sanitized.temp_openai === 'number') {
    sanitized.temperature = sanitized.temp_openai;
  }
  delete sanitized.temp_openai;

  if (!Array.isArray(sanitized.prompts)) {
    sanitized.prompts = [];
  }
  if (!Array.isArray(sanitized.prompt_order)) {
    sanitized.prompt_order = [];
  }

  const derivedName =
    cleanPresetName(fallbackFileName.replace(/[\\/:*?"<>|]/g, '_')) || '导入预设';

  return {
    name: derivedName,
    preset: sanitized,
  };
}

/**
 * 将预设对象清洗为适合导出的纯净数据结构（剥离全部连接层敏感字段）。
 */
export function sanitizePresetForExport(rawPreset = {}, { clone = true } = {}) {
  if (!rawPreset || typeof rawPreset !== 'object' || Array.isArray(rawPreset)) {
    return {};
  }
  const clean = stripSensitivePresetFields(rawPreset, { clone });
  if (clean.temperature === undefined && typeof clean.temp_openai === 'number') {
    clean.temperature = clean.temp_openai;
  }
  delete clean.temp_openai;
  return clean;
}

/**
 * 生成不与现有预设列表冲突的安全唯一预设名（忽略大小写判重）。
 */
export function resolveUniquePresetName(desiredName, existingNames = [], suffixLabel = '副本') {
  const rawStem = cleanPresetName(String(desiredName || '').replace(/[\\/:*?"<>|]/g, '_')) || '新建预设';
  const lowerExisting = new Set(
    (Array.isArray(existingNames) ? existingNames : [])
      .map(n => cleanPresetName(n).toLowerCase())
      .filter(Boolean),
  );

  if (!lowerExisting.has(rawStem.toLowerCase())) {
    return rawStem;
  }

  const suffix = String(suffixLabel || '副本').trim();
  const cleanStem = rawStem.replace(new RegExp(`\\s*·\\s*${suffix}(?:\\s*\\d+)?$`, 'i'), '').trim() || rawStem;
  let candidate = `${cleanStem} · ${suffix}`;
  let seq = 2;
  while (lowerExisting.has(candidate.toLowerCase())) {
    candidate = `${cleanStem} · ${suffix} ${seq}`;
    seq += 1;
  }
  return candidate;
}

function resolveHostPresetListStorage({ pm = null, openAiMod = cachedHostOpenAiMod } = {}) {
  if (pm && typeof pm.getPresetList === 'function') {
    const info = pm.getPresetList('openai');
    if (info && Array.isArray(info.presets) && info.preset_names && typeof info.preset_names === 'object') {
      return { presets: info.presets, preset_names: info.preset_names };
    }
  }
  if (
    openAiMod &&
    Array.isArray(openAiMod.openai_settings) &&
    openAiMod.openai_setting_names &&
    typeof openAiMod.openai_setting_names === 'object'
  ) {
    return { presets: openAiMod.openai_settings, preset_names: openAiMod.openai_setting_names };
  }
  return { presets: null, preset_names: null };
}

/**
 * 按预设名精准读取宿主内存中存储的预设对象（优先读取 `getPresetList('openai')` / `openai_settings[openai_setting_names[name]]`，避免未命中时触发原生 `console.error`）。
 */
export function readStoredPresetByName(
  presetName,
  { pm = null, openAiMod = cachedHostOpenAiMod, selectEl = null, preferredRawName = '' } = {},
) {
  const target = cleanPresetName(presetName);
  if (!target) return null;

  const { presets, preset_names } = resolveHostPresetListStorage({ pm, openAiMod });
  if (presets && preset_names) {
    const match = resolveHostPresetStorageMatch(target, {
      presetNames: preset_names,
      presets,
      selectEl,
      preferredRawName,
    });
    if (match.matched && match.index >= 0) {
      const slot = presets[match.index];
      if (slot && typeof slot === 'object') {
        return slot;
      }
    }
  }

  if (typeof pm?.getCompletionPresetByName === 'function') {
    const found =
      (preferredRawName ? pm.getCompletionPresetByName(preferredRawName) : null) ||
      pm.getCompletionPresetByName(target);
    if (found && typeof found === 'object') {
      return found;
    }
  }

  return null;
}

function nextUniqueNumericOptionValue(selectEl) {
  let maxVal = -1;
  for (const opt of Array.from(selectEl?.options || [])) {
    const num = Number(opt?.value);
    if (Number.isInteger(num) && num > maxVal) {
      maxVal = num;
    }
  }
  return String(maxVal + 1);
}

function ensureSelectOptionForPreset(selectEl, savedName, optionValue, doc = globalThis.document) {
  if (!selectEl) return;
  const opts = Array.from(selectEl.options || []);
  const existing = opts.find(
    opt =>
      (optionValue !== undefined && optionValue !== '' && String(opt?.value) === String(optionValue)) ||
      cleanPresetName(String(opt?.textContent ?? opt?.text ?? '')) === savedName,
  );
  if (existing) {
    if (optionValue !== undefined && optionValue !== '') {
      existing.value = String(optionValue);
    }
    if (existing.textContent !== undefined) existing.textContent = savedName;
    if ('text' in existing) existing.text = savedName;
    return;
  }
  if (!doc?.createElement) return;
  const opt = doc.createElement('option');
  opt.value =
    optionValue !== undefined && optionValue !== ''
      ? String(optionValue)
      : nextUniqueNumericOptionValue(selectEl);
  opt.textContent = savedName;
  opt.text = savedName;
  opt.selected = false;
  selectEl.appendChild?.(opt);
}

function removeOptionFromSelect(selectEl, targetName, expectedOptionValue = '') {
  if (!selectEl?.options) return;
  const opts = Array.from(selectEl.options);
  const idx = opts.findIndex(opt => {
    if (expectedOptionValue !== '' && String(opt?.value) === String(expectedOptionValue)) {
      return true;
    }
    return cleanPresetName(String(opt?.textContent ?? opt?.text ?? '')) === targetName;
  });
  if (idx < 0) return;
  const beforeLen = selectEl.options.length;
  selectEl.options[idx]?.remove?.();
  if (Array.isArray(selectEl.options) && selectEl.options.length === beforeLen) {
    selectEl.options.splice(idx, 1);
  }
}

/**
 * 从酒馆 `ctx.chatCompletionSettings` 组装与原生 `getChatCompletionPreset` 100% 兼容的预设 JSON 体。
 */
export function buildPresetPayloadFromHost(
  ctx,
  basePreset = null,
  { openAiMod = cachedHostOpenAiMod, shallow = false } = {},
) {
  const oai = ctx?.chatCompletionSettings || {};
  const pm = openAiMod?.promptManager ?? cachedHostOpenAiMod?.promptManager ?? null;
  reconcileGuardedPresetPromptGroups(oai, {
    fallbackPreset: basePreset,
    promptManager: pm,
  });
  const baseExtensions =
    basePreset?.extensions && typeof basePreset.extensions === 'object' && !Array.isArray(basePreset.extensions)
      ? basePreset.extensions
      : null;
  const cloneVal = val => (shallow ? val : structuredClone(val));
  const rawPayload =
    basePreset && typeof basePreset === 'object' && !Array.isArray(basePreset)
      ? { ...basePreset }
      : {};

  if (typeof openAiMod?.getChatCompletionPreset === 'function' && ctx?.chatCompletionSettings) {
    try {
      const fromHostBuilder = openAiMod.getChatCompletionPreset(oai);
      if (fromHostBuilder && typeof fromHostBuilder === 'object') {
        Object.assign(rawPayload, fromHostBuilder);
      }
    } catch {
      // fall back to explicit OAI_PRESET_KEY_PAIRS below
    }
  }

  for (const [presetKey, oaiKey] of OAI_PRESET_KEY_PAIRS) {
    if (oai[oaiKey] !== undefined) {
      rawPayload[presetKey] = oai[oaiKey];
    }
  }

  const payload = shallow ? rawPayload : structuredClone(rawPayload);

  // 防柏宝箱/非分组保存冲掉预设扩展分组：若 oai.extensions 为空或退化为 0 成员空壳（且并非用户主动清空分组），
  // 自动无损保留 basePreset.extensions 中仍有效的 baibaiToolkit.presetPromptGroups 与 entryGrouping，杜绝条目库塞入等操作写坏磁盘分组。
  if (baseExtensions) {
    const livePresetName = resolveLiveGuardPresetName(oai);
    const guard = livePresetName ? getPresetGroupRollbackGuardMap().get(livePresetName) : null;
    const explicitlyCleared = Boolean(guard?.latestCleared);
    if (!explicitlyCleared) {
      const orderedIds = readOrderedPromptEntries(payload, { promptManager: pm }).entries.map(
        e => e.identifier,
      );
      const validSet = new Set(orderedIds);
      const hasPopulatedBaiBai = raw => {
        if (!raw || typeof raw !== 'object') return false;
        const norm = normalizePresetPromptGroupStateInternal(raw, validSet, null);
        return norm.groups.length > 0 && Object.keys(norm.prompts).length > 0;
      };
      const payloadBb = payload.extensions?.baibaiToolkit?.presetPromptGroups ?? null;
      const baseBb = baseExtensions?.baibaiToolkit?.presetPromptGroups ?? null;
      if (!hasPopulatedBaiBai(payloadBb) && hasPopulatedBaiBai(baseBb)) {
        if (!payload.extensions || typeof payload.extensions !== 'object' || Array.isArray(payload.extensions)) {
          payload.extensions = {};
        }
        if (
          !payload.extensions.baibaiToolkit ||
          typeof payload.extensions.baibaiToolkit !== 'object' ||
          Array.isArray(payload.extensions.baibaiToolkit)
        ) {
          payload.extensions.baibaiToolkit = {};
        }
        payload.extensions.baibaiToolkit.presetPromptGroups = cloneVal(baseBb);
      }
      if (!payload.extensions?.entryGrouping && baseExtensions.entryGrouping) {
        const convertedBaseEg = parseCompatEntryGroupingToBaiBaiState(baseExtensions.entryGrouping, orderedIds);
        if (convertedBaseEg && convertedBaseEg.groups.length > 0 && Object.keys(convertedBaseEg.prompts).length > 0) {
          if (!payload.extensions || typeof payload.extensions !== 'object' || Array.isArray(payload.extensions)) {
            payload.extensions = {};
          }
          payload.extensions.entryGrouping = cloneVal(baseExtensions.entryGrouping);
        }
      }
    }
  }

  if (payload.temperature === undefined && oai.temperature !== undefined) {
    payload.temperature = Number(oai.temperature);
  }

  return sanitizePresetForExport(payload, { clone: false });
}

/**
 * 供「伴侣预设助手」多步悔棋栈及自动保存队列共用：捕获当前生效预设的完整内存快照（携带锁定的目标预设名）。
 */
export function captureCurrentPresetSnapshot({
  getContext,
  openAiModule = null,
  doc = globalThis.document,
} = {}) {
  const ctx = getContext?.();
  const hostState = getHostPresetState({ getContext, doc });
  const openAiMod = openAiModule || cachedHostOpenAiMod;
  const basePreset = hostState.activePreset
    ? readStoredPresetByName(hostState.activePreset, {
        pm: hostState.presetManager,
        openAiMod,
        selectEl: hostState.selectEl,
        preferredRawName: hostState.activePresetRawName,
      })
    : null;
  const presetPayload = buildPresetPayloadFromHost(ctx, basePreset, { openAiMod });

  return {
    capturedAt: Date.now(),
    presetName: hostState.activePreset,
    rawPresetName: hostState.activePresetRawName || hostState.activePreset,
    isGuiPreset: hostState.isGuiPreset,
    payload: presetPayload,
  };
}

/**
 * 创建绑定「产生修改那一刻的目标预设名 + 内存快照」的防抖自动保存器：
 * - 彻底杜绝「在预设 A 修改条目后 100ms 内切到预设 B，防抖触发时误读预设 B 名字导致把 A 内容串写覆盖进 B」的高危竞态！
 * - 维护串行 `inFlightChain`，`await flush()` 保证在切换预设、重命名、另存或切卡前，旧预设 100% 完成落盘。
 */
export function createPresetAutoSaver({
  debounceMs = 350,
  captureSnapshot,
  persistSnapshot,
  onStateChange = null,
  setTimer = globalThis.setTimeout?.bind(globalThis) || setTimeout,
  clearTimer = globalThis.clearTimeout?.bind(globalThis) || clearTimeout,
} = {}) {
  let timerId = 0;
  let pendingRecord = null;
  let inFlightChain = Promise.resolve(false);
  let activeSavingCount = 0;

  function cancelTimer() {
    if (timerId) {
      clearTimer(timerId);
      timerId = 0;
    }
  }

  function enqueueRecordPersist(record) {
    if (!record?.presetName || !record?.payload) {
      return inFlightChain;
    }
    activeSavingCount += 1;
    onStateChange?.({
      tone: 'warn',
      text: '保存中…',
      saving: true,
      presetName: record.presetName,
    });

    const task = inFlightChain
      .catch(() => false)
      .then(async () => {
        try {
          const res = await persistSnapshot(record.presetName, record.payload, {
            rawPresetName: record.rawPresetName || '',
          });
          const ok = Boolean(res?.ok);
          if (activeSavingCount <= 1 && !pendingRecord) {
            onStateChange?.(
              ok
                ? { tone: 'ok', text: '已保存', saving: false, presetName: record.presetName }
                : { tone: 'idle', text: '保存', saving: false, presetName: record.presetName },
            );
          }
          return ok;
        } catch (err) {
          if (activeSavingCount <= 1 && !pendingRecord) {
            onStateChange?.({
              tone: 'err',
              text: '预设保存失败，请检查后端连接',
              saving: false,
              presetName: record.presetName,
              error: err,
            });
          }
          return false;
        } finally {
          activeSavingCount = Math.max(0, activeSavingCount - 1);
        }
      });

    inFlightChain = task;
    return task;
  }

  function schedule(explicitSnapshot = null) {
    const snap = explicitSnapshot || captureSnapshot?.();
    const targetName = cleanPresetName(snap?.presetName);
    if (!snap || snap.isGuiPreset || !targetName || !snap.payload) {
      onStateChange?.({
        tone: 'warn',
        text: '默认预设仅内存生效（点「另存副本」可保存为预设）',
        saving: activeSavingCount > 0,
        presetName: '',
      });
      return false;
    }

    // 若队列里尚有另一套旧预设的未发快照，立即先将旧预设独立落盘，严禁跨预设混写！
    if (pendingRecord && pendingRecord.presetName !== targetName) {
      const previous = pendingRecord;
      pendingRecord = null;
      cancelTimer();
      void enqueueRecordPersist(previous);
    }

    pendingRecord = {
      presetName: targetName,
      rawPresetName: typeof snap.rawPresetName === 'string' && snap.rawPresetName ? snap.rawPresetName : targetName,
      payload: explicitSnapshot ? structuredClone(snap.payload) : snap.payload,
      capturedAt: Date.now(),
    };

    onStateChange?.({
      tone: 'warn',
      text: '待保存…',
      saving: activeSavingCount > 0,
      presetName: targetName,
    });

    cancelTimer();
    timerId = setTimer(() => {
      timerId = 0;
      if (!pendingRecord) return;
      const toSave = pendingRecord;
      pendingRecord = null;
      void enqueueRecordPersist(toSave);
    }, debounceMs);

    return true;
  }

  async function flush() {
    cancelTimer();
    if (pendingRecord) {
      const toSave = pendingRecord;
      pendingRecord = null;
      return Boolean(await enqueueRecordPersist(toSave));
    }
    if (activeSavingCount > 0) {
      return Boolean(await inFlightChain.catch(() => false));
    }
    await inFlightChain.catch(() => false);
    return true;
  }

  function cancel() {
    cancelTimer();
    pendingRecord = null;
  }

  return {
    schedule,
    flush,
    cancel,
    hasPending: () => Boolean(pendingRecord) || activeSavingCount > 0,
    isSaving: () => activeSavingCount > 0,
    getPendingPresetName: () => pendingRecord?.presetName || '',
  };
}

/**
 * 供「伴侣预设助手」一键撤回共用：将捕获的快照无损回写至宿主内存、DOM 与预设磁盘文件。
 */
export async function applyPresetSnapshotToHost(
  snapshot,
  {
    getContext,
    persistToFile = true,
    openAiModule = null,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
  } = {},
) {
  if (!snapshot?.payload || typeof snapshot.payload !== 'object') {
    return { ok: false, reason: 'invalid_snapshot' };
  }
  const ctx = getContext?.();
  const oai = ctx?.chatCompletionSettings;
  if (!oai || typeof oai !== 'object') {
    return { ok: false, reason: 'no_host_settings' };
  }

  const p = snapshot.payload;
  for (const [presetKey, oaiKey] of OAI_PRESET_KEY_PAIRS) {
    if (p[presetKey] !== undefined) {
      oai[oaiKey] = structuredClone(p[presetKey]);
    } else if (presetKey === 'extensions') {
      oai[oaiKey] = {};
    }
  }

  recordTrustedPresetPromptGroupsState(oai, {
    promptManager: openAiModule?.promptManager ?? cachedHostOpenAiMod?.promptManager ?? null,
  });

  applyGenerationParams(
    {
      maxContext: oai.openai_max_context,
      maxTokens: oai.openai_max_tokens,
      temperature: oai.temp_openai,
    },
    { getContext, doc },
  );

  await syncHostPromptManagerAndSettings({
    getContext,
    openAiModule,
    immediateRender: true,
    structuralChange: true,
    doc,
  });

  if (persistToFile && snapshot.presetName) {
    await saveHostPreset(snapshot.presetName, p, {
      getContext,
      openAiModule,
      fetchImpl,
      updateDropdown: false,
      selectSaved: false,
      doc,
    });
  }

  return { ok: true, presetName: snapshot.presetName || '' };
}

/**
 * 底层保存预设到酒馆 `/api/presets/save` 并精准同步宿主 `openai_settings` / `openai_setting_names` 与 `<select>`：
 * - 静默原位更新或安全追加 `selected = false` 的 `<option>`，避免原生 `pm.updateList()` 无条件触发 `change` 冲掉当前正在使用的预设！
 * - 仅当 `selectSaved: true` 时显式调用 `selectHostPresetByName`（带 API 连接保护）切换至目标预设。
 */
export async function saveHostPreset(
  presetName,
  presetBody,
  {
    getContext,
    openAiModule = null,
    fetchImpl = globalThis.fetch,
    updateDropdown = false,
    selectSaved = false,
    rawPresetName = '',
    clonePayload = true,
    doc = globalThis.document,
  } = {},
) {
  const cleanName = cleanPresetName(presetName);
  if (!cleanName) {
    return { ok: false, reason: 'gui_or_empty' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, reason: 'no_fetch' };
  }

  const ctx = getContext?.();
  const headers =
    typeof ctx?.getRequestHeaders === 'function'
      ? ctx.getRequestHeaders()
      : { 'Content-Type': 'application/json' };

  const openAiMod = openAiModule || cachedHostOpenAiMod || (await primeHostOpenAiModule({ doc }));
  const hostState = getHostPresetState({ getContext, openAiModule: openAiMod, doc });
  const pm = hostState.presetManager;
  const selectEl = hostState.selectEl || pm?.select?.[0] || null;
  const { presets, preset_names } = resolveHostPresetListStorage({ pm, openAiMod });

  const preferredRaw =
    (typeof rawPresetName === 'string' && rawPresetName) ||
    (hostState.activePreset === cleanName ? hostState.activePresetRawName : '');
  const preMatch = resolveHostPresetStorageMatch(cleanName, {
    presetNames: preset_names,
    presets,
    selectEl,
    preferredRawName: preferredRaw,
  });
  const requestName = preMatch.matched && preMatch.storageKey ? preMatch.storageKey : cleanName;

  const cleanPayload = sanitizePresetForExport(presetBody, { clone: clonePayload });
  const res = await fetchImpl(resolveEndpointHref('api/presets/save', doc), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      apiId: 'openai',
      name: requestName,
      preset: cleanPayload,
    }),
  });

  if (!res?.ok) {
    throw new Error(`预设保存失败 (HTTP ${res?.status || 'ERR'})`);
  }

  const data = await res.json().catch(() => ({}));
  const rawSavedName = typeof data?.name === 'string' && data.name ? data.name : requestName;
  const savedName = cleanPresetName(rawSavedName) || cleanName;

  if (presets && preset_names) {
    const freshCopy = structuredClone(cleanPayload);
    const postMatch = resolveHostPresetStorageMatch(rawSavedName, {
      presetNames: preset_names,
      presets,
      selectEl,
      preferredRawName: preMatch.storageKey || requestName,
    });
    if (postMatch.matched && postMatch.index >= 0) {
      const idx = postMatch.index;
      if (presets[idx] && typeof presets[idx] === 'object') {
        for (const key of Object.keys(presets[idx])) {
          delete presets[idx][key];
        }
        Object.assign(presets[idx], freshCopy);
      } else {
        presets[idx] = freshCopy;
      }
      if (!Array.isArray(preset_names) && postMatch.storageKey && preset_names[postMatch.storageKey] === undefined) {
        preset_names[postMatch.storageKey] = idx;
      }
      if (updateDropdown) {
        ensureSelectOptionForPreset(selectEl, postMatch.storageKey || rawSavedName, String(idx), doc);
      }
    } else {
      presets.push(freshCopy);
      const newIdx = presets.length - 1;
      if (Array.isArray(preset_names)) {
        preset_names.push(rawSavedName);
      } else {
        preset_names[rawSavedName] = newIdx;
      }
      if (updateDropdown) {
        ensureSelectOptionForPreset(selectEl, rawSavedName, String(newIdx), doc);
      }
    }
  } else if (updateDropdown && selectEl) {
    ensureSelectOptionForPreset(selectEl, rawSavedName, '', doc);
  } else if (updateDropdown && selectSaved && typeof pm?.updateList === 'function') {
    if (ctx?.chatCompletionSettings) {
      ctx.chatCompletionSettings.bind_preset_to_connection = false;
    }
    pm.updateList(rawSavedName, structuredClone(cleanPayload));
  }

  if (selectSaved) {
    await selectHostPresetByName(savedName, { getContext, doc });
  }

  return { ok: true, name: savedName, rawName: rawSavedName };
}

/**
 * 将当前 `ctx.chatCompletionSettings` 里的最新参数与提示词条目落盘写回当前选中的预设文件（跳过 `gui`）。
 */
export async function persistCurrentHostPreset({
  getContext,
  openAiModule = null,
  fetchImpl = globalThis.fetch,
  doc = globalThis.document,
} = {}) {
  const ctx = getContext?.();
  const hostState = getHostPresetState({ getContext, doc });
  if (hostState.isGuiPreset || !hostState.activePreset) {
    return { ok: false, skipped: true, reason: 'gui_preset' };
  }

  const openAiMod = openAiModule || cachedHostOpenAiMod || (await primeHostOpenAiModule({ doc }));
  const basePreset = readStoredPresetByName(hostState.activePreset, {
    pm: hostState.presetManager,
    openAiMod,
    selectEl: hostState.selectEl,
    preferredRawName: hostState.activePresetRawName,
  });
  const payload = buildPresetPayloadFromHost(ctx, basePreset, { openAiMod });

  return saveHostPreset(hostState.activePreset, payload, {
    getContext,
    openAiModule: openAiMod,
    fetchImpl,
    rawPresetName: hostState.activePresetRawName,
    updateDropdown: false,
    selectSaved: false,
    doc,
  });
}

/**
 * 批量导入预设文件列表（支持 `{ name, content }` 数组或浏览器 `File` 对象数组）。
 */
export async function importPresetItems(
  items = [],
  {
    getContext,
    openAiModule = null,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    selectFirstImported = false,
  } = {},
) {
  const list = Array.from(items || []);
  const imported = [];
  const failed = [];

  const hostState = getHostPresetState({ getContext, doc });
  const workingNames = [...hostState.presetNames];

  for (const item of list) {
    const fileName = String(item?.name || '导入预设.json');
    try {
      const rawContent =
        typeof item?.text === 'function'
          ? await item.text()
          : item?.content !== undefined
            ? item.content
            : item;
      const { name: baseName, preset } = sanitizePresetForImport(rawContent, fileName);
      const uniqueName = resolveUniquePresetName(baseName, workingNames, '导入');

      const saved = await saveHostPreset(uniqueName, preset, {
        getContext,
        openAiModule,
        fetchImpl,
        updateDropdown: true,
        selectSaved: false,
        doc,
      });

      if (saved.ok) {
        workingNames.push(saved.name);
        imported.push(saved.name);
      }
    } catch (err) {
      failed.push({ fileName, error: err?.message || '解析或保存失败' });
    }
  }

  if (imported.length > 0) {
    stampHostPresetImportedAt(getContext?.(), imported);
  }

  if (selectFirstImported && imported.length > 0) {
    await selectHostPresetByName(imported[0], { getContext, doc });
  }

  return { imported, failed };
}

/**
 * 将指定预设（默认当前活跃预设）序列化为干净的导出 JSON 字符串与推荐下载文件名。
 * - 若指定的是非当前激活预设（如仓库/常用列表里的其他预设），严格从宿主内存列表读取该预设自身数据，绝不误导出当前正在使用的预设！
 */
export function exportPresetToJsonString(
  presetName = '',
  { getContext, openAiModule = null, doc = globalThis.document } = {},
) {
  const ctx = getContext?.();
  const hostState = getHostPresetState({ getContext, doc });
  const explicitName = cleanPresetName(presetName);
  const targetName = explicitName || hostState.activePreset;
  const openAiMod = openAiModule || cachedHostOpenAiMod;
  const pm = hostState.presetManager;

  let dataObj = null;
  const isExportingActive = !explicitName || explicitName === hostState.activePreset;

  if (isExportingActive) {
    const base = targetName ? readStoredPresetByName(targetName, { pm, openAiMod }) : null;
    dataObj = buildPresetPayloadFromHost(ctx, base, { openAiMod, shallow: true });
  } else {
    const stored = readStoredPresetByName(explicitName, { pm, openAiMod });
    if (!stored) {
      return {
        ok: false,
        reason: 'preset_not_found',
        presetName: explicitName,
        fileName: '',
        jsonText: '',
      };
    }
    dataObj = sanitizePresetForExport({ ...stored }, { clone: false });
  }

  const safeFileStem = (targetName || '默认预设').replace(/[\\/:*?"<>|]/g, '_');
  return {
    ok: true,
    presetName: targetName || '默认预设',
    fileName: `${safeFileStem}.json`,
    jsonText: JSON.stringify(dataObj, null, 2),
  };
}

/**
 * 将当前预设（或指定预设）一键另存为 `xxx · 副本`。
 */
export async function duplicateHostPreset(
  sourcePresetName = '',
  {
    getContext,
    openAiModule = null,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    selectDuplicate = true,
  } = {},
) {
  const ctx = getContext?.();
  const openAiMod = openAiModule || cachedHostOpenAiMod || (await primeHostOpenAiModule({ doc }));
  const hostState = getHostPresetState({ getContext, doc });
  const srcName = cleanPresetName(sourcePresetName) || hostState.activePreset;
  const pm = hostState.presetManager;

  let payload = null;
  if (srcName && srcName !== hostState.activePreset) {
    const existing = readStoredPresetByName(srcName, { pm, openAiMod });
    if (existing) payload = sanitizePresetForExport(existing);
  }
  if (!payload) {
    const base = srcName ? readStoredPresetByName(srcName, { pm, openAiMod }) : null;
    payload = buildPresetPayloadFromHost(ctx, base, { openAiMod });
  }

  const copyName = resolveUniquePresetName(srcName || '我的预设', hostState.presetNames, '副本');
  const saved = await saveHostPreset(copyName, payload, {
    getContext,
    openAiModule: openAiMod,
    fetchImpl,
    updateDropdown: true,
    selectSaved: selectDuplicate,
    doc,
  });

  if (
    saved?.ok &&
    saved.name &&
    Array.isArray(payload?.extensions?.regex_scripts) &&
    payload.extensions.regex_scripts.length > 0 &&
    ctx?.extensionSettings &&
    typeof ctx.extensionSettings === 'object'
  ) {
    const apiId = pm?.apiId || 'openai';
    const allowMap =
      ctx.extensionSettings.preset_allowed_regex &&
      typeof ctx.extensionSettings.preset_allowed_regex === 'object'
        ? ctx.extensionSettings.preset_allowed_regex
        : (ctx.extensionSettings.preset_allowed_regex = {});
    const list = Array.isArray(allowMap[apiId]) ? allowMap[apiId] : (allowMap[apiId] = []);
    const srcAllowed = !srcName || list.includes(srcName) || list.includes('gui');
    if (srcAllowed && !list.includes(saved.name)) {
      list.push(saved.name);
      ctx.saveSettingsDebounced?.();
    }
  }

  if (saved?.ok && saved.name) {
    stampHostPresetImportedAt(ctx, [saved.name]);
  }

  return saved;
}

/**
 * 按酒馆 `preset-manager.js` 标准规范删除指定预设（先确认后端删除成功，再清理 `openai_setting_names[name]` 与 `<option>`，
 * 严禁对 `openai_settings` 数组执行 `splice` 防止其余预设 `<option value="idx">` 映射错位！）。
 */
async function deletePresetFromBackendAndSyncMemory({
  target,
  ctx,
  hostState,
  openAiMod,
  fetchImpl,
  doc,
}) {
  const pm = hostState.presetManager;
  const selectEl = hostState.selectEl || pm?.select?.[0] || null;
  const { presets, preset_names } = resolveHostPresetListStorage({ pm, openAiMod });

  if (typeof fetchImpl === 'function') {
    const headers =
      typeof ctx?.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };
    const res = await fetchImpl(resolveEndpointHref('api/presets/delete', doc), {
      method: 'POST',
      headers,
      body: JSON.stringify({ apiId: 'openai', name: target }),
    });
    if (!res?.ok) {
      return false;
    }

    let expectedValue = '';
    if (preset_names && !Array.isArray(preset_names) && preset_names[target] !== undefined) {
      const idx = preset_names[target];
      expectedValue = String(idx);
      delete preset_names[target];
      if (Array.isArray(presets) && Number.isInteger(idx) && idx >= 0 && idx < presets.length) {
        presets[idx] = undefined;
      }
    }
    removeOptionFromSelect(selectEl, target, expectedValue);

    const types = ctx?.eventTypes || ctx?.event_types;
    if (types?.PRESET_DELETED && typeof ctx?.eventSource?.emit === 'function') {
      try {
        await ctx.eventSource.emit(types.PRESET_DELETED, { apiId: 'openai', name: target });
      } catch {
        // ignore
      }
    }
    ctx?.saveSettingsDebounced?.();
    return true;
  }

  if (pm && typeof pm.deletePreset === 'function') {
    return Boolean(await pm.deletePreset(target));
  }

  return false;
}

/**
 * 重命名预设，并无损联动更新 `store.presetStudio` 中的 `defaultPreset`、`charBindings` 与 `archivedPresets`。
 */
export async function renameHostPreset({
  oldName,
  newName,
  store,
  getContext,
  openAiModule = null,
  fetchImpl = globalThis.fetch,
  doc = globalThis.document,
} = {}) {
  const fromName = cleanPresetName(oldName);
  const toName = cleanPresetName(String(newName || '').replace(/[\\/:*?"<>|]/g, '_'));
  if (!fromName || !toName) {
    throw new Error('请输入有效的预设名称');
  }
  if (fromName === toName) {
    return { ok: true, skipped: true, name: toName };
  }

  const ctx = getContext?.();
  const openAiMod = openAiModule || cachedHostOpenAiMod || (await primeHostOpenAiModule({ doc }));
  const hostState = getHostPresetState({ getContext, doc });
  const conflict = hostState.presetNames.some(
    n => n !== fromName && n.toLowerCase() === toName.toLowerCase(),
  );
  if (conflict) {
    throw new Error(`已存在同名预设「${toName}」，请换一个名称`);
  }

  const pm = hostState.presetManager;
  const wasActive = hostState.activePreset === fromName;
  const base = readStoredPresetByName(fromName, { pm, openAiMod });
  const payload = wasActive
    ? buildPresetPayloadFromHost(ctx, base, { openAiMod })
    : base
      ? sanitizePresetForExport(base)
      : buildPresetPayloadFromHost(ctx, null, { openAiMod });

  // 1. 先保存新名称预设（若原本处于激活态则平滑切过去）
  const saved = await saveHostPreset(toName, payload, {
    getContext,
    openAiModule: openAiMod,
    fetchImpl,
    updateDropdown: true,
    selectSaved: wasActive,
    doc,
  });

  // 2. 删除旧名称预设并无错位清理 openai_setting_names 与 <option>
  const refreshedState = getHostPresetState({ getContext, doc });
  await deletePresetFromBackendAndSyncMemory({
    target: fromName,
    ctx,
    hostState: refreshedState,
    openAiMod,
    fetchImpl,
    doc,
  });

  // 3. 联动迁移绑定与归档引用
  if (store?.get && store?.update) {
    const nextStudio = renamePresetReferences(store.get().presetStudio, fromName, saved.name);
    store.update({ presetStudio: nextStudio }, { silent: true });
  }
  syncTtPresetGroupsOnRenameOrDelete(ctx, fromName, saved.name);
  clearPresetPromptGroupGuard(fromName);
  clearPresetPromptGroupGuard(saved.name);

  return { ok: true, oldName: fromName, name: saved.name };
}

/**
 * 安全删除指定预设（内置防误删保护：禁止删除当前正在使用的预设或酒馆仅剩的唯一预设），并清理残留绑定引用。
 */
export async function deleteHostPreset({
  presetName,
  store,
  getContext,
  openAiModule = null,
  fetchImpl = globalThis.fetch,
  doc = globalThis.document,
} = {}) {
  const target = cleanPresetName(presetName);
  if (!target) {
    return { ok: false, reason: 'invalid_name', message: '内置默认预设不可删除' };
  }

  const hostState = getHostPresetState({ getContext, doc });
  if (hostState.presetNames.length <= 1) {
    return { ok: false, reason: 'last_preset', message: '至少保留一套预设，不可删除唯一预设' };
  }
  if (hostState.activePreset === target) {
    return { ok: false, reason: 'active_preset', message: '该预设当前正在使用中，请先切换到其他预设后再删除' };
  }

  const ctx = getContext?.();
  const openAiMod = openAiModule || cachedHostOpenAiMod || (await primeHostOpenAiModule({ doc }));
  const deletedOk = await deletePresetFromBackendAndSyncMemory({
    target,
    ctx,
    hostState,
    openAiMod,
    fetchImpl,
    doc,
  });

  if (deletedOk && store?.get && store?.update) {
    const nextStudio = cleanupDeletedPresetReferences(store.get().presetStudio, target);
    store.update({ presetStudio: nextStudio }, { silent: true });
  }
  if (deletedOk) {
    syncTtPresetGroupsOnRenameOrDelete(ctx, target, '');
    clearPresetPromptGroupGuard(target);
  }

  return {
    ok: deletedOk,
    reason: deletedOk ? 'deleted' : 'request_failed',
    message: deletedOk ? `已删除预设「${target}」` : `删除预设「${target}」失败`,
  };
}

// ============================================================================
// 五、核心生成参数调节（上下文自动解锁 + 最大回复 + 温度）
// ============================================================================

export const REASONING_EFFORT_OPTIONS = Object.freeze([
  { id: 'auto', label: '自动' },
  { id: 'min', label: '最低' },
  { id: 'low', label: '低' },
  { id: 'medium', label: '中' },
  { id: 'high', label: '高' },
  { id: 'max', label: '最高' },
]);

const REASONING_EFFORT_SET = new Set(REASONING_EFFORT_OPTIONS.map(o => o.id));

/**
 * 读取当前生效的核心生成参数（上下文长度、最大回复、温度、流式传输、函数调用、继续预填充、推理强度）。
 */
export function readGenerationParams(ctx) {
  const oai = ctx?.chatCompletionSettings || {};
  const maxContext = clampInt(oai.openai_max_context, 512, UNLOCKED_MAX_CONTEXT, 32768);
  const maxTokens = clampInt(oai.openai_max_tokens, 16, 131072, 4096);
  const rawTemp = oai.temp_openai !== undefined ? oai.temp_openai : oai.temperature;
  const temperature = Math.round(clampFloat(rawTemp, 0, 2, 1) * 100) / 100;
  const rawTopP = oai.top_p_openai !== undefined ? oai.top_p_openai : oai.top_p;
  const topP = Math.round(clampFloat(rawTopP, 0, 1, 1) * 100) / 100;
  const rawTopK = oai.top_k_openai !== undefined ? oai.top_k_openai : oai.top_k;
  const topK = clampInt(rawTopK, 0, 500, 0);
  const rawMinP = oai.min_p_openai !== undefined ? oai.min_p_openai : oai.min_p;
  const minP = Math.round(clampFloat(rawMinP, 0, 1, 0) * 1000) / 1000;
  const rawFreqPen =
    oai.freq_pen_openai !== undefined ? oai.freq_pen_openai : oai.frequency_penalty;
  const frequencyPenalty = Math.round(clampFloat(rawFreqPen, -2, 2, 0) * 100) / 100;
  const rawPresPen =
    oai.pres_pen_openai !== undefined ? oai.pres_pen_openai : oai.presence_penalty;
  const presencePenalty = Math.round(clampFloat(rawPresPen, -2, 2, 0) * 100) / 100;
  const maxContextUnlocked = Boolean(oai.max_context_unlocked);
  const streaming = Boolean(oai.stream_openai);
  const functionCalling = Boolean(oai.function_calling);
  const continuePrefill = Boolean(oai.continue_prefill);
  const enableWebSearch = Boolean(oai.enable_web_search);
  const showThoughts = Boolean(oai.show_thoughts);
  const mediaInlining = Boolean(oai.media_inlining);
  const squashSystemMessages = Boolean(oai.squash_system_messages);
  const rawEffort = typeof oai.reasoning_effort === 'string' ? oai.reasoning_effort.trim().toLowerCase() : '';
  const reasoningEffort = REASONING_EFFORT_SET.has(rawEffort) ? rawEffort : 'auto';

  return {
    maxContext,
    maxTokens,
    temperature,
    topP,
    topK,
    minP,
    frequencyPenalty,
    presencePenalty,
    maxContextUnlocked,
    streaming,
    functionCalling,
    continuePrefill,
    enableWebSearch,
    showThoughts,
    mediaInlining,
    squashSystemMessages,
    reasoningEffort,
  };
}

/**
 * 实时应用生成参数到宿主 `ctx.chatCompletionSettings` 与原生 DOM 控件。
 * 若设置的 `maxContext` 超过原生当前锁定上限，自动开启 `max_context_unlocked = true` 并扩展 `#openai_max_context` 的 `max` 属性，
 * 避免被原生滑杆上限截断，同时避免误触发 `#chat_completion_source` change 冲掉自定义模型列表！
 */
export function applyGenerationParams(patch = {}, { getContext, doc = globalThis.document } = {}) {
  const ctx = getContext?.();
  const oai = ctx?.chatCompletionSettings;
  if (!oai || typeof oai !== 'object') {
    return readGenerationParams(ctx);
  }

  const EventCtor = globalThis.Event || class MockEvent { constructor(type) { this.type = type; } };

  if (patch.maxContext !== undefined) {
    const nextContext = clampInt(patch.maxContext, 512, UNLOCKED_MAX_CONTEXT, oai.openai_max_context || 32768);
    const contextInput = doc?.getElementById?.('openai_max_context');
    const counterInput = doc?.getElementById?.('openai_max_context_counter');
    const unlockCheck = doc?.getElementById?.('oai_max_context_unlocked');

    const currentDomMax = Number(contextInput?.getAttribute?.('max') || contextInput?.max || 0);
    const needsUnlock =
      (!oai.max_context_unlocked && nextContext > 128000) ||
      (currentDomMax > 0 && nextContext > currentDomMax);

    if (needsUnlock) {
      oai.max_context_unlocked = true;
      if (unlockCheck) {
        unlockCheck.checked = true;
      }
      if (contextInput) {
        contextInput.max = String(UNLOCKED_MAX_CONTEXT);
        contextInput.setAttribute?.('max', String(UNLOCKED_MAX_CONTEXT));
      }
      if (counterInput) {
        counterInput.max = String(UNLOCKED_MAX_CONTEXT);
        counterInput.setAttribute?.('max', String(UNLOCKED_MAX_CONTEXT));
      }
    }

    oai.openai_max_context = nextContext;
    if (contextInput) {
      if (Number(contextInput.max || 0) > 0 && Number(contextInput.max) < nextContext) {
        contextInput.max = String(UNLOCKED_MAX_CONTEXT);
        contextInput.setAttribute?.('max', String(UNLOCKED_MAX_CONTEXT));
      }
      contextInput.value = String(nextContext);
      contextInput.dispatchEvent?.(new EventCtor('input', { bubbles: true }));
    }
    if (counterInput) {
      counterInput.value = String(nextContext);
    }
  }

  if (patch.maxTokens !== undefined) {
    const nextTokens = clampInt(patch.maxTokens, 16, 131072, oai.openai_max_tokens || 4096);
    oai.openai_max_tokens = nextTokens;
    const tokensInput = doc?.getElementById?.('openai_max_tokens');
    if (tokensInput) {
      if (Number(tokensInput.max || 0) > 0 && Number(tokensInput.max) < nextTokens) {
        tokensInput.max = String(nextTokens);
        tokensInput.setAttribute?.('max', String(nextTokens));
      }
      tokensInput.value = String(nextTokens);
      tokensInput.dispatchEvent?.(new EventCtor('input', { bubbles: true }));
    }
  }

  if (patch.temperature !== undefined) {
    const nextTemp = Math.round(clampFloat(patch.temperature, 0, 2, oai.temp_openai ?? 1) * 100) / 100;
    oai.temp_openai = nextTemp;
    const tempInput = doc?.getElementById?.('temp_openai');
    const tempCounter = doc?.getElementById?.('temp_counter_openai');
    if (tempInput) {
      if (Number(tempInput.max || 0) > 0 && Number(tempInput.max) < nextTemp) {
        tempInput.max = '2';
        tempInput.setAttribute?.('max', '2');
      }
      tempInput.value = String(nextTemp);
      tempInput.dispatchEvent?.(new EventCtor('input', { bubbles: true }));
    }
    if (tempCounter) {
      tempCounter.value = nextTemp.toFixed(2);
    }
  }

  if (patch.streaming !== undefined) {
    const nextStreaming = Boolean(patch.streaming);
    oai.stream_openai = nextStreaming;
    const streamToggle = doc?.getElementById?.('stream_toggle');
    if (streamToggle) {
      streamToggle.checked = nextStreaming;
      streamToggle.dispatchEvent?.(new EventCtor('change', { bubbles: true }));
    }
  }

  if (patch.functionCalling !== undefined) {
    const nextFn = Boolean(patch.functionCalling);
    oai.function_calling = nextFn;
    const fnToggle = doc?.getElementById?.('openai_function_calling');
    if (fnToggle) {
      fnToggle.checked = nextFn;
      fnToggle.dispatchEvent?.(new EventCtor('input', { bubbles: true }));
      fnToggle.dispatchEvent?.(new EventCtor('change', { bubbles: true }));
    }
  }

  if (patch.continuePrefill !== undefined) {
    const nextPrefill = Boolean(patch.continuePrefill);
    oai.continue_prefill = nextPrefill;
    const prefillToggle = doc?.getElementById?.('continue_prefill');
    if (prefillToggle) {
      prefillToggle.checked = nextPrefill;
      prefillToggle.dispatchEvent?.(new EventCtor('input', { bubbles: true }));
      prefillToggle.dispatchEvent?.(new EventCtor('change', { bubbles: true }));
    }
  }

  if (patch.reasoningEffort !== undefined) {
    const cleanEffort = String(patch.reasoningEffort || '').trim().toLowerCase();
    const nextEffort = REASONING_EFFORT_SET.has(cleanEffort) ? cleanEffort : 'auto';
    oai.reasoning_effort = nextEffort;
    const effortSelect = doc?.getElementById?.('openai_reasoning_effort');
    if (effortSelect) {
      effortSelect.value = nextEffort;
      effortSelect.dispatchEvent?.(new EventCtor('input', { bubbles: true }));
      effortSelect.dispatchEvent?.(new EventCtor('change', { bubbles: true }));
    }
  }

  const syncRangeWithCounter = (rangeId, counterId, nextVal, fixedDigits = null) => {
    const rangeEl = doc?.getElementById?.(rangeId);
    const counterEl = doc?.getElementById?.(counterId);
    if (rangeEl) {
      rangeEl.value = String(nextVal);
      rangeEl.dispatchEvent?.(new EventCtor('input', { bubbles: true }));
    }
    if (counterEl) {
      counterEl.value = fixedDigits !== null ? Number(nextVal).toFixed(fixedDigits) : String(nextVal);
    }
  };

  if (patch.topP !== undefined) {
    const nextTopP = Math.round(clampFloat(patch.topP, 0, 1, oai.top_p_openai ?? 1) * 100) / 100;
    oai.top_p_openai = nextTopP;
    syncRangeWithCounter('top_p_openai', 'top_p_counter_openai', nextTopP, 2);
  }

  if (patch.topK !== undefined) {
    const nextTopK = clampInt(patch.topK, 0, 500, oai.top_k_openai ?? 0);
    oai.top_k_openai = nextTopK;
    syncRangeWithCounter('top_k_openai', 'top_k_counter_openai', nextTopK, null);
  }

  if (patch.minP !== undefined) {
    const nextMinP = Math.round(clampFloat(patch.minP, 0, 1, oai.min_p_openai ?? 0) * 1000) / 1000;
    oai.min_p_openai = nextMinP;
    syncRangeWithCounter('min_p_openai', 'min_p_counter_openai', nextMinP, 2);
  }

  if (patch.frequencyPenalty !== undefined) {
    const nextFreq = Math.round(clampFloat(patch.frequencyPenalty, -2, 2, oai.freq_pen_openai ?? 0) * 100) / 100;
    oai.freq_pen_openai = nextFreq;
    syncRangeWithCounter('freq_pen_openai', 'freq_pen_counter_openai', nextFreq, 2);
  }

  if (patch.presencePenalty !== undefined) {
    const nextPres = Math.round(clampFloat(patch.presencePenalty, -2, 2, oai.pres_pen_openai ?? 0) * 100) / 100;
    oai.pres_pen_openai = nextPres;
    syncRangeWithCounter('pres_pen_openai', 'pres_pen_counter_openai', nextPres, 2);
  }

  const syncCheckboxToggle = (field, domId, value) => {
    const nextBool = Boolean(value);
    oai[field] = nextBool;
    const toggleEl = doc?.getElementById?.(domId);
    if (toggleEl) {
      toggleEl.checked = nextBool;
      toggleEl.dispatchEvent?.(new EventCtor('input', { bubbles: true }));
      toggleEl.dispatchEvent?.(new EventCtor('change', { bubbles: true }));
    }
  };

  if (patch.enableWebSearch !== undefined) {
    syncCheckboxToggle('enable_web_search', 'openai_enable_web_search', patch.enableWebSearch);
  }
  if (patch.showThoughts !== undefined) {
    syncCheckboxToggle('show_thoughts', 'openai_show_thoughts', patch.showThoughts);
  }
  if (patch.mediaInlining !== undefined) {
    syncCheckboxToggle('media_inlining', 'openai_media_inlining', patch.mediaInlining);
  }
  if (patch.squashSystemMessages !== undefined) {
    syncCheckboxToggle('squash_system_messages', 'squash_system_messages', patch.squashSystemMessages);
  }

  ctx?.saveSettingsDebounced?.();
  return readGenerationParams(ctx);
}

// ============================================================================
// 六、提示词条目 (`prompts` + `prompt_order`) 读写增删改排引擎
// ============================================================================

/**
 * 解析当前生效的 `prompt_order` 槽位（优先匹配活跃 `promptManager.activeCharacter.id` -> `100001` -> `100000` -> 首项）。
 */
export function resolveActivePromptOrderBucket(
  oaiSettings,
  { promptManager = cachedHostOpenAiMod?.promptManager ?? null, ensureIfMissing = false } = {},
) {
  if (!oaiSettings || typeof oaiSettings !== 'object') return null;

  if (!Array.isArray(oaiSettings.prompts)) {
    oaiSettings.prompts = [];
  }
  if (!Array.isArray(oaiSettings.prompt_order)) {
    oaiSettings.prompt_order = [];
  }

  const list = oaiSettings.prompt_order;
  const pmCharId = promptManager?.activeCharacter?.id;
  const findBucketByCharId = targetId => {
    const matches = list.filter(item => item && String(item.character_id) === String(targetId));
    if (matches.length === 0) return null;
    return matches.find(item => Array.isArray(item.order) && item.order.length > 0) || matches[0];
  };

  let bucket = null;
  if (pmCharId !== undefined && pmCharId !== null) {
    bucket = findBucketByCharId(pmCharId);
  }
  if (!bucket) {
    bucket = findBucketByCharId(100001);
  }
  if (!bucket) {
    bucket = findBucketByCharId(100000);
  }
  if (!bucket && list.length > 0) {
    bucket = list.find(item => item && Array.isArray(item.order) && item.order.length > 0) || list[0];
  }

  if (!bucket && ensureIfMissing) {
    const defaultCharId = pmCharId !== undefined && pmCharId !== null ? pmCharId : 100001;
    bucket = {
      character_id: defaultCharId,
      order: oaiSettings.prompts
        .filter(p => p && typeof p.identifier === 'string')
        .map(p => ({
          identifier: p.identifier,
          enabled: p.enabled !== undefined ? Boolean(p.enabled) : true,
        })),
    };
    oaiSettings.prompt_order.push(bucket);
  }

  if (bucket && !Array.isArray(bucket.order)) {
    bucket.order = [];
  }

  return bucket;
}

/**
 * 按真实发送顺序读取当前预设的合并提示词条目列表与启用统计。
 */
export function readOrderedPromptEntries(
  oaiSettings,
  { promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const prompts = Array.isArray(oaiSettings?.prompts) ? oaiSettings.prompts : [];
  const promptById = new Map();
  for (const p of prompts) {
    if (p && typeof p.identifier === 'string') {
      promptById.set(p.identifier, p);
    }
  }

  const bucket = resolveActivePromptOrderBucket(oaiSettings, { promptManager, ensureIfMissing: false });
  const rawOrder =
    bucket && Array.isArray(bucket.order) && bucket.order.length > 0
      ? bucket.order
      : prompts
          .filter(p => p && typeof p.identifier === 'string')
          .map(p => ({ identifier: p.identifier, enabled: p.enabled !== undefined ? Boolean(p.enabled) : true }));

  const entries = [];
  let enabledCount = 0;
  let markerCount = 0;

  for (let i = 0; i < rawOrder.length; i += 1) {
    const ref = rawOrder[i];
    if (!ref || typeof ref.identifier !== 'string') continue;
    const prompt = promptById.get(ref.identifier);
    if (!prompt) continue;

    const identifier = prompt.identifier;
    const isMarker = Boolean(prompt.marker);
    const isSystemPrompt = Boolean(prompt.system_prompt) || SYSTEM_PROTECTED_PROMPT_IDS.has(identifier);
    const enabled = Boolean(ref.enabled);
    const role = ['system', 'user', 'assistant'].includes(prompt.role) ? prompt.role : 'system';
    const roleMeta = PROMPT_ROLE_OPTIONS.find(r => r.id === role) || PROMPT_ROLE_OPTIONS[0];
    const injectionPosition = Number(prompt.injection_position) === 1 ? 1 : 0;
    const injectionDepth = clampInt(prompt.injection_depth, 0, 999, 4);
    const injectionOrder = clampInt(prompt.injection_order, -999, 9999, 100);

    if (enabled) enabledCount += 1;
    if (isMarker) markerCount += 1;

    entries.push({
      index: entries.length,
      identifier,
      name: String(prompt.name || identifier),
      enabled,
      role,
      roleBadge: roleMeta.shortLabel,
      content: typeof prompt.content === 'string' ? prompt.content : '',
      isMarker,
      isSystemPrompt,
      canDelete: !isMarker && !isSystemPrompt,
      canEditContent: !isMarker,
      markerHint: isMarker
        ? MARKER_DESCRIPTIONS[identifier] || '系统动态占位槽：由酒馆在发送请求时自动注入对应上下文模块'
        : '',
      injectionPosition,
      injectionDepth,
      injectionOrder,
      injectionTrigger: Array.isArray(prompt.injection_trigger)
        ? prompt.injection_trigger.map(v => String(v || '').toLowerCase().trim()).filter(Boolean)
        : [],
    });
  }

  return {
    characterId: bucket?.character_id ?? 100001,
    entries,
    enabledCount,
    totalCount: entries.length,
    markerCount,
  };
}

function fastStringHash32(text) {
  const s = String(text || '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/**
 * 剔除酒馆发送前必求值为空的宏注释与无输出变量宏（零副作用，不执行真实 setvar），
 * 防止 {{// 注释}} 与 {{setvar::...}} 虚高预设 Token 计数。
 */
export function stripNonOutputPresetMacros(text) {
  return String(text || '')
    .replace(/\{\{\/\/[\s\S]*?\}\}/g, '')
    .replace(
      /\{\{(?:setvar|setglobalvar|addvar|addglobalvar|incvar|decvar|trim)(?:::[\s\S]*?)?\}\}/gi,
      '',
    );
}

/**
 * 轻量本地 Token 数快估（中文/全角约 0.68 token/字，英文与符号约 1 token / 3.8 字符），
 * 用于异步调用酒馆精确分词器前的 0ms 瞬时展示及离线兜底。
 */
export function estimatePresetTokens(text) {
  const s = String(text || '');
  if (!s) return 0;
  let cjkCount = 0;
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0x3400 && code <= 0x9fff) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      cjkCount += 1;
    }
  }
  const otherCount = s.length - cjkCount;
  return Math.max(1, Math.ceil(cjkCount * 0.68 + otherCount / 3.8));
}

function hasLiteralPromptText(cleanText) {
  return String(cleanText || '')
    .replace(/\{\{[\s\S]*?\}\}/g, '')
    .trim().length > 0;
}

/**
 * 统计当前预设的条目数、Token 数（优先读取酒馆原生 promptManager.tokenHandler 精确计数，
 * 自动拦截 resetCounts() 残留的 0 值与跨预设/跨卡过时缓存；未命中时剔除注释/无输出宏并跳过非正常触发条目后再交由酒馆分词器计算）与总字符数。
 */
export function computePresetTextStats(
  oaiSettings,
  {
    promptManager = cachedHostOpenAiMod?.promptManager ?? null,
    allowNativeCounts = true,
  } = {},
) {
  const ordered = readOrderedPromptEntries(oaiSettings, { promptManager });
  const rawCounts =
    allowNativeCounts && promptManager?.tokenHandler
      ? typeof promptManager.tokenHandler.getCounts === 'function'
        ? promptManager.tokenHandler.getCounts()
        : promptManager.tokenHandler.counts || null
      : null;
  const rawTotal =
    allowNativeCounts && promptManager
      ? typeof promptManager?.tokenHandler?.getTotal === 'function'
        ? Number(promptManager.tokenHandler.getTotal())
        : Number(promptManager?.tokenUsage || 0)
      : 0;

  let enabledChars = 0;
  let totalChars = 0;
  const enabledChunks = [];
  const activeEntries = [];
  const activeIdSet = new Set();

  for (const entry of ordered.entries) {
    if (!entry || entry.isMarker) continue;
    const text = typeof entry.content === 'string' ? entry.content : '';
    const len = text.length;
    totalChars += len;
    if (!entry.enabled) continue;
    // 对齐酒馆 PromptManager.shouldTrigger(prompt, 'normal')：仅用于 continue/quiet 等特殊触发的条目不计入常规预设 Token
    if (entry.injectionTrigger?.length > 0 && !entry.injectionTrigger.includes('normal')) {
      continue;
    }

    enabledChars += len;
    const cleanText = stripNonOutputPresetMacros(text).trim();
    if (cleanText.length > 0) {
      enabledChunks.push(cleanText);
    }
    const hasLiteral = hasLiteralPromptText(cleanText);
    const isRelative = entry.injectionPosition !== 1;
    activeIdSet.add(entry.identifier);
    activeEntries.push({
      identifier: entry.identifier,
      cleanText,
      hasLiteral,
      isRelative,
    });
  }

  // 新鲜度校验：SillyTavern 的 TokenHandler.resetCounts() 只把旧预设的键归零而不删除；
  // 若当前预设的常规有字条目里一半以上在 rawCounts 中缺失或为 0，说明 tokenHandler 尚未完成当前预设的 dryRun（仍为旧预设或未初始化），整批忽略防闪烁错误值（如 85 / 33,239）
  let relativeLiteralTotal = 0;
  let relativeLiteralPositive = 0;
  let anyActivePositive = false;
  if (rawCounts && typeof rawCounts === 'object') {
    for (const item of activeEntries) {
      const c = rawCounts[item.identifier];
      const isPositive = typeof c === 'number' && Number.isFinite(c) && c > 0;
      if (isPositive) anyActivePositive = true;
      if (item.isRelative && item.hasLiteral) {
        relativeLiteralTotal += 1;
        if (isPositive) relativeLiteralPositive += 1;
      }
    }
  }

  let nativeCountsFresh = false;
  if (allowNativeCounts && rawCounts && typeof rawCounts === 'object' && activeEntries.length > 0) {
    if (relativeLiteralTotal > 0) {
      nativeCountsFresh =
        relativeLiteralPositive > 0 && relativeLiteralPositive / relativeLiteralTotal >= 0.5;
    } else {
      nativeCountsFresh =
        anyActivePositive ||
        (Number.isFinite(rawTotal) &&
          rawTotal > 0 &&
          Object.keys(rawCounts).some(k => activeIdSet.has(k)));
    }
  }

  let nativeCachedPresetTokens = 0;
  let nativeMatchedEntries = 0;
  const uncachedChunks = [];

  if (nativeCountsFresh) {
    for (const item of activeEntries) {
      const rawVal = rawCounts[item.identifier];
      const isFiniteNonNeg = typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal >= 0;
      // 含实际字面正文的条目绝不采信 resetCounts() 残留的 0，交由分词器补算
      const usableNative = item.hasLiteral ? isFiniteNonNeg && rawVal > 0 : isFiniteNonNeg;
      if (usableNative) {
        nativeCachedPresetTokens += Math.round(rawVal);
        nativeMatchedEntries += 1;
      } else if (item.cleanText.length > 0) {
        uncachedChunks.push(item.cleanText);
      }
    }
  } else {
    for (const chunk of enabledChunks) {
      uncachedChunks.push(chunk);
    }
  }

  const nativeTotalTokens =
    nativeCountsFresh && Number.isFinite(rawTotal) && rawTotal > 0 ? Math.round(rawTotal) : 0;
  const enabledCombinedText = enabledChunks.join('\n');
  const uncachedCombinedText = uncachedChunks.join('\n');
  const nativePresetTokens =
    nativeCountsFresh && nativeMatchedEntries > 0 && uncachedChunks.length === 0
      ? nativeCachedPresetTokens
      : null;
  const estimatedEnabledTokens =
    nativePresetTokens !== null
      ? nativePresetTokens
      : nativeCachedPresetTokens + estimatePresetTokens(uncachedCombinedText);
  const signature = `${ordered.enabledCount}:${ordered.totalCount}:${enabledChars}:${totalChars}:${nativeCountsFresh ? 1 : 0}:${nativeCachedPresetTokens}:${nativeTotalTokens}:${fastStringHash32(enabledCombinedText)}`;

  return {
    enabledCount: ordered.enabledCount,
    totalCount: ordered.totalCount,
    markerCount: ordered.markerCount,
    enabledChars,
    totalChars,
    nativeCountsFresh,
    nativePresetTokens,
    partialNativePresetTokens: nativeCachedPresetTokens,
    nativeTotalTokens,
    estimatedEnabledTokens,
    enabledCombinedText,
    uncachedCombinedText,
    signature,
  };
}

/**
 * 按需计算当前预设中每条提示词的 Token 占用表（< 1ms 零网络请求）：
 * - 已启用且命中酒馆原生 `promptManager.tokenHandler.getCounts()` 新鲜缓存的条目返回 `exact: true` 精确值；
 * - 未启用、离线查看或尚未计入原生缓存的条目使用 `estimatePresetTokens` 剔除注释/无输出宏后本地快估（`exact: false`）。
 */
export function computePerPromptTokenMap(
  oaiSettings,
  {
    promptManager = cachedHostOpenAiMod?.promptManager ?? null,
    allowNativeCounts = true,
  } = {},
) {
  const ordered = readOrderedPromptEntries(oaiSettings, { promptManager });
  const rawCounts =
    allowNativeCounts && promptManager?.tokenHandler
      ? typeof promptManager.tokenHandler.getCounts === 'function'
        ? promptManager.tokenHandler.getCounts()
        : promptManager.tokenHandler.counts || null
      : null;
  const rawTotal =
    allowNativeCounts && promptManager
      ? typeof promptManager?.tokenHandler?.getTotal === 'function'
        ? Number(promptManager.tokenHandler.getTotal())
        : Number(promptManager?.tokenUsage || 0)
      : 0;

  const activeEntries = [];
  const activeIdSet = new Set();
  for (const entry of ordered.entries) {
    if (!entry || entry.isMarker || !entry.enabled) continue;
    if (entry.injectionTrigger?.length > 0 && !entry.injectionTrigger.includes('normal')) continue;
    const cleanText = stripNonOutputPresetMacros(entry.content || '').trim();
    activeIdSet.add(entry.identifier);
    activeEntries.push({
      identifier: entry.identifier,
      hasLiteral: hasLiteralPromptText(cleanText),
      isRelative: entry.injectionPosition !== 1,
    });
  }

  let relativeLiteralTotal = 0;
  let relativeLiteralPositive = 0;
  let anyActivePositive = false;
  if (rawCounts && typeof rawCounts === 'object') {
    for (const item of activeEntries) {
      const c = rawCounts[item.identifier];
      const isPositive = typeof c === 'number' && Number.isFinite(c) && c > 0;
      if (isPositive) anyActivePositive = true;
      if (item.isRelative && item.hasLiteral) {
        relativeLiteralTotal += 1;
        if (isPositive) relativeLiteralPositive += 1;
      }
    }
  }

  let nativeCountsFresh = false;
  if (allowNativeCounts && rawCounts && typeof rawCounts === 'object' && activeEntries.length > 0) {
    if (relativeLiteralTotal > 0) {
      nativeCountsFresh =
        relativeLiteralPositive > 0 && relativeLiteralPositive / relativeLiteralTotal >= 0.5;
    } else {
      nativeCountsFresh =
        anyActivePositive ||
        (Number.isFinite(rawTotal) &&
          rawTotal > 0 &&
          Object.keys(rawCounts).some(k => activeIdSet.has(k)));
    }
  }

  const map = new Map();
  for (const entry of ordered.entries) {
    if (!entry) continue;
    if (entry.isMarker) {
      map.set(entry.identifier, { tokens: 0, exact: false, empty: true });
      continue;
    }
    const cleanText = stripNonOutputPresetMacros(entry.content || '').trim();
    if (!cleanText) {
      map.set(entry.identifier, { tokens: 0, exact: true, empty: true });
      continue;
    }
    const hasLiteral = hasLiteralPromptText(cleanText);
    if (entry.enabled && nativeCountsFresh && rawCounts) {
      const rawVal = rawCounts[entry.identifier];
      const isFiniteNonNeg = typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal >= 0;
      const usableNative = hasLiteral ? isFiniteNonNeg && rawVal > 0 : isFiniteNonNeg;
      if (usableNative) {
        map.set(entry.identifier, { tokens: Math.round(rawVal), exact: true, empty: false });
        continue;
      }
    }
    map.set(entry.identifier, {
      tokens: estimatePresetTokens(cleanText),
      exact: false,
      empty: false,
    });
  }

  return map;
}

/**
 * 过滤提示词条目列表（支持名称/正文关键词秒搜 + `all` / `enabled` / `hide_markers` 模式）。
 */
export function filterPromptEntries(entries = [], { query = '', filterMode = 'all' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return (Array.isArray(entries) ? entries : []).filter(entry => {
    if (filterMode === 'enabled' && !entry.enabled) return false;
    if (filterMode === 'hide_markers' && entry.isMarker) return false;
    if (!q) return true;
    return (
      entry.name.toLowerCase().includes(q) ||
      entry.identifier.toLowerCase().includes(q) ||
      entry.content.toLowerCase().includes(q)
    );
  });
}

/**
 * 切换或指定某条提示词条目的启用状态 (`enabled`)。
 */
export function togglePromptEntryEnabled(
  oaiSettings,
  identifier,
  forcedState = null,
  { promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const bucket = resolveActivePromptOrderBucket(oaiSettings, { promptManager, ensureIfMissing: true });
  if (!bucket) return null;

  if (bucket.order.length === 0 && Array.isArray(oaiSettings?.prompts) && oaiSettings.prompts.length > 0) {
    for (const p of oaiSettings.prompts) {
      if (p && typeof p.identifier === 'string') {
        bucket.order.push({
          identifier: p.identifier,
          enabled: p.enabled !== undefined ? Boolean(p.enabled) : true,
        });
      }
    }
  }

  const targetRef = bucket.order.find(item => item && item.identifier === identifier);
  if (!targetRef) return null;

  const nextVal = typeof forcedState === 'boolean' ? forcedState : !targetRef.enabled;
  targetRef.enabled = nextVal;

  // 若预设损坏导致 `prompt_order` 内存在多个同 `character_id` 槽位，一并同步避免原生 PromptManager.find() 读到旧副本
  if (Array.isArray(oaiSettings?.prompt_order)) {
    for (const otherBucket of oaiSettings.prompt_order) {
      if (
        !otherBucket ||
        otherBucket === bucket ||
        String(otherBucket.character_id) !== String(bucket.character_id) ||
        !Array.isArray(otherBucket.order)
      ) {
        continue;
      }
      const dupRef = otherBucket.order.find(item => item && item.identifier === identifier);
      if (dupRef) {
        dupRef.enabled = nextVal;
      }
    }
  }

  const prompt = (oaiSettings?.prompts || []).find(p => p && p.identifier === identifier);
  if (prompt && 'enabled' in prompt) {
    prompt.enabled = nextVal;
  }

  return nextVal;
}

/**
 * 调整提示词条目在发送序列中的先后顺序（支持 `'up'`、`'down'` 或目标索引）。
 * 上下步进时自动跳过 `prompt_order` 中已被删去正文的残留孤儿 ID，避免点箭头原地不动。
 */
export function movePromptEntryOrder(
  oaiSettings,
  identifier,
  directionOrTargetIndex,
  { promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const bucket = resolveActivePromptOrderBucket(oaiSettings, { promptManager, ensureIfMissing: true });
  if (!bucket || bucket.order.length <= 1) return false;

  const fromIdx = bucket.order.findIndex(item => item && item.identifier === identifier);
  if (fromIdx < 0) return false;

  const validPromptIds = new Set(
    (Array.isArray(oaiSettings?.prompts) ? oaiSettings.prompts : [])
      .filter(p => p && typeof p.identifier === 'string')
      .map(p => p.identifier),
  );

  let toIdx = fromIdx;
  if (directionOrTargetIndex === 'up') {
    if (validPromptIds.size > 0) {
      let target = -1;
      for (let i = fromIdx - 1; i >= 0; i -= 1) {
        const ref = bucket.order[i];
        if (ref && validPromptIds.has(ref.identifier)) {
          target = i;
          break;
        }
      }
      if (target < 0) return false;
      toIdx = target;
    } else {
      toIdx = fromIdx - 1;
    }
  } else if (directionOrTargetIndex === 'down') {
    if (validPromptIds.size > 0) {
      let target = -1;
      for (let i = fromIdx + 1; i < bucket.order.length; i += 1) {
        const ref = bucket.order[i];
        if (ref && validPromptIds.has(ref.identifier)) {
          target = i;
          break;
        }
      }
      if (target < 0) return false;
      toIdx = target;
    } else {
      toIdx = fromIdx + 1;
    }
  } else if (typeof directionOrTargetIndex === 'number' && Number.isFinite(directionOrTargetIndex)) {
    toIdx = Math.max(0, Math.min(bucket.order.length - 1, Math.round(directionOrTargetIndex)));
  }

  if (toIdx < 0 || toIdx >= bucket.order.length || toIdx === fromIdx) {
    return false;
  }

  const [moved] = bucket.order.splice(fromIdx, 1);
  bucket.order.splice(toIdx, 0, moved);
  return true;
}

function getMutableEntryGroupingList(oaiSettings, fallbackPreset = null) {
  if (!oaiSettings || typeof oaiSettings !== 'object') return null;
  let raw = oaiSettings.extensions?.entryGrouping ?? null;
  if (!raw && fallbackPreset?.extensions?.entryGrouping) {
    if (!oaiSettings.extensions || typeof oaiSettings.extensions !== 'object') {
      oaiSettings.extensions = {};
    }
    oaiSettings.extensions.entryGrouping = structuredClone(fallbackPreset.extensions.entryGrouping);
    raw = oaiSettings.extensions.entryGrouping;
  }
  if (!raw) return null;
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'object') {
    for (const k of ['groups', 'entries', 'entryGroups', 'items']) {
      if (Array.isArray(raw[k])) return raw[k];
    }
  }
  return null;
}

/**
 * 面向分组视图的一键所见即所得调序：
 * 1. 分组内条目：直接与同组视觉紧邻的上一条/下一条在 `prompt_order` 中对调（自动跨过夹杂的孤儿 ID 或其他分组条目），
 *    并在首末位止步防串组；若预设使用区间锚定型 `entryGrouping`，同步更新起止锚点防条目脱组；
 * 2. 未分组顶层条目：相邻为单条则直接跨孤儿对调，相邻为整个分组则一键跃过整组（告别连点几十次跨不过大分组）。
 */
export function movePromptEntryVisualOrder(
  oaiSettings,
  identifier,
  direction = 'up',
  { fallbackPreset = null, promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const dir = direction === 'down' ? 'down' : 'up';
  const ordered = readOrderedPromptEntries(oaiSettings, { promptManager });
  const groupState = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });

  if (!groupState.groups.length) {
    return movePromptEntryOrder(oaiSettings, identifier, dir, { promptManager });
  }

  const bucket = resolveActivePromptOrderBucket(oaiSettings, { promptManager, ensureIfMissing: true });
  if (!bucket || bucket.order.length <= 1) return false;

  const fromIdx = bucket.order.findIndex(item => item && item.identifier === identifier);
  if (fromIdx < 0) return false;

  const groupById = new Map(groupState.groups.map(g => [g.id, g]));
  const gid = groupState.prompts[identifier]?.groupId || '';

  // 情况 A：位于某个分组内 —— 与同组视觉相邻条目精准一步对调
  if (gid && groupById.has(gid)) {
    const members = ordered.entries.filter(
      e => (groupState.prompts[e.identifier]?.groupId || '') === gid,
    );
    const pos = members.findIndex(e => e.identifier === identifier);
    if (pos < 0) return false;
    const neighbor = dir === 'up' ? members[pos - 1] : members[pos + 1];
    if (!neighbor) return false;

    const neighborExists = bucket.order.some(item => item && item.identifier === neighbor.identifier);
    if (!neighborExists) return false;

    const [moved] = bucket.order.splice(fromIdx, 1);
    const nIdx = bucket.order.findIndex(item => item && item.identifier === neighbor.identifier);
    if (nIdx < 0) {
      bucket.order.splice(fromIdx, 0, moved);
      return false;
    }
    bucket.order.splice(dir === 'up' ? nIdx : nIdx + 1, 0, moved);

    // 同步保护第三方区间/成员型 entryGrouping 的边界锚点，防止调换组首/组尾时把条目甩出分组
    if (groupState.source === 'entryGrouping') {
      const egList = getMutableEntryGroupingList(oaiSettings, fallbackPreset);
      if (Array.isArray(egList)) {
        for (const item of egList) {
          if (!item || typeof item !== 'object') continue;
          if (Array.isArray(item.memberIdentifiers)) {
            const a = item.memberIdentifiers.indexOf(identifier);
            const b = item.memberIdentifiers.indexOf(neighbor.identifier);
            if (a >= 0 && b >= 0) {
              const tmp = item.memberIdentifiers[a];
              item.memberIdentifiers[a] = item.memberIdentifiers[b];
              item.memberIdentifiers[b] = tmp;
            }
            continue;
          }
          const isExclusive = String(item.mode || 'inclusive').toLowerCase() === 'exclusive';
          if (isExclusive) continue;
          if (item.startIdentifier === identifier && pos === 0 && dir === 'down') {
            item.startIdentifier = neighbor.identifier;
          } else if (item.startIdentifier === neighbor.identifier && pos === 1 && dir === 'up') {
            item.startIdentifier = identifier;
          }
          if (item.endIdentifier === identifier && pos === members.length - 1 && dir === 'up') {
            item.endIdentifier = neighbor.identifier;
          } else if (
            item.endIdentifier === neighbor.identifier &&
            pos === members.length - 2 &&
            dir === 'down'
          ) {
            item.endIdentifier = identifier;
          }
        }
      }
    }
    return true;
  }

  // 情况 B：顶层未分组条目 —— 与相邻视觉块（单条或整组）一步跨越
  const seenGroups = new Set();
  const topBlocks = [];
  for (const e of ordered.entries) {
    const egid = groupState.prompts[e.identifier]?.groupId || '';
    if (egid && groupById.has(egid)) {
      if (seenGroups.has(egid)) continue;
      seenGroups.add(egid);
      const mIds = ordered.entries
        .filter(x => (groupState.prompts[x.identifier]?.groupId || '') === egid)
        .map(x => x.identifier);
      topBlocks.push({ type: 'group', groupId: egid, ids: mIds });
    } else {
      topBlocks.push({ type: 'entry', ids: [e.identifier] });
    }
  }

  const blockPos = topBlocks.findIndex(b => b.type === 'entry' && b.ids[0] === identifier);
  if (blockPos < 0) return false;
  const targetBlock = dir === 'up' ? topBlocks[blockPos - 1] : topBlocks[blockPos + 1];
  if (!targetBlock || !targetBlock.ids.length) return false;

  const targetIdSet = new Set(targetBlock.ids);
  const [moved] = bucket.order.splice(fromIdx, 1);

  let minIdx = -1;
  let maxIdx = -1;
  for (let i = 0; i < bucket.order.length; i += 1) {
    const ref = bucket.order[i];
    if (ref && targetIdSet.has(ref.identifier)) {
      if (minIdx < 0) minIdx = i;
      maxIdx = i;
    }
  }
  if (minIdx < 0) {
    bucket.order.splice(fromIdx, 0, moved);
    return false;
  }

  bucket.order.splice(dir === 'up' ? minIdx : maxIdx + 1, 0, moved);
  return true;
}

/**
 * 更新普通提示词条目的名称、角色、注入方式/深度与正文内容（自动保护 `marker: true` 系统占位槽不被误改坏）。
 */
export function updatePromptEntryFields(oaiSettings, identifier, patch = {}) {
  const prompts = Array.isArray(oaiSettings?.prompts) ? oaiSettings.prompts : [];
  const prompt = prompts.find(p => p && p.identifier === identifier);
  if (!prompt) return { ok: false, reason: 'not_found' };

  if (prompt.marker) {
    return { ok: false, reason: 'marker_protected' };
  }

  if (typeof patch.name === 'string') {
    const trimmedName = patch.name.trim();
    if (trimmedName) {
      prompt.name = trimmedName.slice(0, 160);
    }
  }

  if (patch.role !== undefined && ['system', 'user', 'assistant'].includes(patch.role)) {
    prompt.role = patch.role;
  }

  if (patch.injectionPosition !== undefined || patch.injection_position !== undefined) {
    const rawPos = patch.injectionPosition ?? patch.injection_position;
    prompt.injection_position = Number(rawPos) === 1 ? 1 : 0;
  }

  if (patch.injectionDepth !== undefined || patch.injection_depth !== undefined) {
    const rawDepth = patch.injectionDepth ?? patch.injection_depth;
    prompt.injection_depth = clampInt(rawDepth, 0, 999, 4);
  }

  if (patch.injectionOrder !== undefined || patch.injection_order !== undefined) {
    const rawOrd = patch.injectionOrder ?? patch.injection_order;
    prompt.injection_order = clampInt(rawOrd, -999, 9999, 100);
  }

  if (typeof patch.content === 'string') {
    prompt.content = patch.content;
  }

  return { ok: true, prompt };
}

/**
 * 新增一条用户自定义提示词条目，并挂载到活跃 `prompt_order` 发送序列中。
 */
export function createCustomPromptEntry(
  oaiSettings,
  initial = {},
  { insertIndex = -1, promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const bucket = resolveActivePromptOrderBucket(oaiSettings, { promptManager, ensureIfMissing: true });
  if (!bucket) return null;

  const usedIds = new Set((oaiSettings.prompts || []).map(p => p?.identifier).filter(Boolean));
  let identifier = typeof initial.identifier === 'string' && initial.identifier.trim() ? initial.identifier.trim() : generateUuid();
  while (usedIds.has(identifier)) {
    identifier = generateUuid();
  }

  const enabled = initial.enabled !== undefined ? Boolean(initial.enabled) : true;
  const role = ['system', 'user', 'assistant'].includes(initial.role) ? initial.role : 'system';

  const newPrompt = {
    identifier,
    name: String(initial.name || '新建提示词条目').trim().slice(0, 160) || '新建提示词条目',
    system_prompt: false,
    marker: false,
    enabled,
    role,
    content: typeof initial.content === 'string' ? initial.content : '',
    injection_position: Number(initial.injection_position ?? initial.injectionPosition) === 1 ? 1 : 0,
    injection_depth: clampInt(initial.injection_depth ?? initial.injectionDepth, 0, 999, 4),
    injection_order: clampInt(initial.injection_order ?? initial.injectionOrder, -999, 9999, 100),
    forbid_overrides: false,
    extension: false,
    injection_trigger: [],
  };

  oaiSettings.prompts.push(newPrompt);

  const orderItem = { identifier, enabled };
  if (typeof insertIndex === 'number' && insertIndex >= 0 && insertIndex <= bucket.order.length) {
    bucket.order.splice(insertIndex, 0, orderItem);
  } else {
    bucket.order.push(orderItem);
  }

  return newPrompt;
}

/**
 * 一键克隆指定提示词条目（系统动态占位槽 `marker: true` 不可复制；内置 `main`/`nsfw` 等可复制为独立自定义条目）：
 * - 自动剥离叠加的 `· 副本` 尾巴并生成唯一名称（`xxx · 副本`、`xxx · 副本 2`）；
 * - 默认置于原条目正下方（`srcOrderIdx + 1`），默认 `enabled: false` 防止玩家尚未编辑完就双倍重复发送。
 */
export function duplicatePromptEntry(
  oaiSettings,
  sourceIdentifier,
  {
    enabled = false,
    fallbackPreset = null,
    promptManager = cachedHostOpenAiMod?.promptManager ?? null,
  } = {},
) {
  const prompts = Array.isArray(oaiSettings?.prompts) ? oaiSettings.prompts : [];
  const srcPrompt = prompts.find(p => p && p.identifier === sourceIdentifier);
  if (!srcPrompt) {
    return { ok: false, reason: 'not_found' };
  }
  if (srcPrompt.marker) {
    return { ok: false, reason: 'marker_protected' };
  }

  const bucket = resolveActivePromptOrderBucket(oaiSettings, { promptManager, ensureIfMissing: true });
  if (!bucket) {
    return { ok: false, reason: 'no_bucket' };
  }

  const rawBaseName = String(srcPrompt.name || sourceIdentifier).trim() || '提示词条目';
  const cleanStem = rawBaseName.replace(/(?:\s*·\s*副本(?:\s+\d+)?)+$/u, '').trim() || rawBaseName;
  const existingNamesLower = new Set(
    prompts.map(p => String(p?.name || '').trim().toLowerCase()).filter(Boolean),
  );

  let copyName = `${cleanStem} · 副本`.slice(0, 160);
  let seq = 2;
  while (existingNamesLower.has(copyName.toLowerCase())) {
    const suffix = ` · 副本 ${seq}`;
    copyName = `${cleanStem.slice(0, Math.max(1, 160 - suffix.length))}${suffix}`;
    seq += 1;
  }

  const srcOrderIdx = bucket.order.findIndex(item => item && item.identifier === sourceIdentifier);
  const insertIndex = srcOrderIdx >= 0 ? srcOrderIdx + 1 : bucket.order.length;

  const created = createCustomPromptEntry(
    oaiSettings,
    {
      name: copyName,
      enabled: Boolean(enabled),
      role: srcPrompt.role,
      content: typeof srcPrompt.content === 'string' ? srcPrompt.content : '',
      injection_position: srcPrompt.injection_position,
      injection_depth: srcPrompt.injection_depth,
      injection_order: srcPrompt.injection_order,
    },
    { insertIndex, promptManager },
  );

  if (!created) {
    return { ok: false, reason: 'create_failed' };
  }

  created.forbid_overrides = Boolean(srcPrompt.forbid_overrides);
  created.injection_trigger = Array.isArray(srcPrompt.injection_trigger)
    ? [...srcPrompt.injection_trigger]
    : [];

  // 若原条目归属某个分组（含柏宝箱与第三方 entryGrouping），副本自动归入同一分组并保持紧贴原条目下方
  const existingGroups = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
  const srcGroupId = existingGroups.prompts[sourceIdentifier]?.groupId || '';
  if (srcGroupId) {
    assignPromptToGroup(oaiSettings, created.identifier, srcGroupId, {
      fallbackPreset,
      promptManager,
      syncPromptOrder: false,
    });
  }

  return { ok: true, prompt: created, insertIndex };
}

/**
 * 安全删除用户自建提示词条目（系统内置 `main` / `nsfw` / `jailbreak` / `enhanceDefinitions` 及 `marker` 严禁物理删除）。
 */
export function deleteCustomPromptEntry(
  oaiSettings,
  identifier,
  { fallbackPreset = null, promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const prompts = Array.isArray(oaiSettings?.prompts) ? oaiSettings.prompts : [];
  const idx = prompts.findIndex(p => p && p.identifier === identifier);
  if (idx < 0) {
    return { ok: false, reason: 'not_found' };
  }

  const target = prompts[idx];
  if (target.system_prompt || target.marker || SYSTEM_PROTECTED_PROMPT_IDS.has(identifier)) {
    return { ok: false, reason: 'system_protected' };
  }

  ensurePresetGroupGuardBaselineBeforeMutation(oaiSettings, { fallbackPreset, promptManager });

  prompts.splice(idx, 1);

  if (Array.isArray(oaiSettings?.prompt_order)) {
    for (const bucket of oaiSettings.prompt_order) {
      if (!Array.isArray(bucket?.order)) continue;
      bucket.order = bucket.order.filter(item => item && item.identifier !== identifier);
    }
  }

  let prevGroupId = '';
  const prunePromptFromGroupTarget = tgt => {
    const bb = tgt?.extensions?.baibaiToolkit?.presetPromptGroups;
    if (bb?.prompts && typeof bb.prompts === 'object' && identifier in bb.prompts) {
      if (!prevGroupId) {
        const rawMeta = bb.prompts[identifier];
        prevGroupId = typeof rawMeta === 'string' ? rawMeta.trim() : String(rawMeta?.groupId || '').trim();
      }
      delete bb.prompts[identifier];
    }
  };
  prunePromptFromGroupTarget(oaiSettings);
  if (fallbackPreset && fallbackPreset !== oaiSettings) {
    prunePromptFromGroupTarget(fallbackPreset);
  }
  if (promptManager?.serviceSettings && promptManager.serviceSettings !== oaiSettings) {
    prunePromptFromGroupTarget(promptManager.serviceSettings);
  }

  recordTrustedPresetPromptGroupsState(oaiSettings, { fallbackPreset, promptManager });

  const toggleMem = oaiSettings?.extensions?.stmGroupToggleMemory;
  if (toggleMem && typeof toggleMem === 'object') {
    for (const [gid, ids] of Object.entries(toggleMem)) {
      if (!Array.isArray(ids)) continue;
      const filtered = ids.filter(id => id !== identifier);
      if (filtered.length > 0) {
        toggleMem[gid] = filtered;
      } else {
        delete toggleMem[gid];
      }
    }
    if (Object.keys(toggleMem).length === 0) {
      delete oaiSettings.extensions.stmGroupToggleMemory;
    }
  }

  return { ok: true, deletedId: identifier, prevGroupId };
}

// =============================================================================
// 预设提示词条目分组（100% 双向兼容柏宝箱 `extensions.baibaiToolkit.presetPromptGroups`
// 并兼容读取第三方 `extensions.entryGrouping` 成员列表 / 起止范围两种格式）
// =============================================================================

function normalizePresetPromptGroupStateInternal(
  rawState,
  validPromptIds = null,
  orderedPromptIds = null,
) {
  const rawGroups = Array.isArray(rawState?.groups) ? rawState.groups : [];
  const seenGroupIds = new Set();
  let groups = rawGroups
    .filter(g => g && typeof g === 'object' && String(g.id || '').trim())
    .map((g, idx) => ({
      id: String(g.id).trim(),
      name: String(g.name || '未命名分组').trim().slice(0, 60) || '未命名分组',
      order: Number.isFinite(Number(g.order)) ? Number(g.order) : idx,
      collapsed: Boolean(g.collapsed),
      enabled: g.enabled !== false,
    }))
    .sort((a, b) => a.order - b.order)
    .filter(g => {
      if (seenGroupIds.has(g.id)) return false;
      seenGroupIds.add(g.id);
      return true;
    })
    .map((g, idx) => ({ ...g, order: idx }));

  const validGroupIds = new Set(groups.map(g => g.id));
  const prompts = {};
  const rawPrompts = rawState?.prompts && typeof rawState.prompts === 'object' ? rawState.prompts : {};
  for (const [promptId, meta] of Object.entries(rawPrompts)) {
    const gid = typeof meta === 'string' ? meta.trim() : String(meta?.groupId || '').trim();
    if (!gid || !validGroupIds.has(gid)) continue;
    if (validPromptIds instanceof Set && !validPromptIds.has(promptId)) continue;
    prompts[promptId] = { groupId: gid };
  }

  // 按提示词真实发送顺序 (`prompt_order`) 锚定每个分组的先后位置：
  // 柏宝箱与 entryGrouping 的原始 groups[].order 仅代表作者当初建组先后（常出现「底部」order 排在「顶部」前面），
  // 必须以组内首条成员在 prompt_order 中的真实下标排序，空分组按原 order 排在末尾。
  if (Array.isArray(orderedPromptIds) && orderedPromptIds.length > 0 && groups.length > 1) {
    const posById = new Map();
    for (let i = 0; i < orderedPromptIds.length; i += 1) {
      if (!posById.has(orderedPromptIds[i])) {
        posById.set(orderedPromptIds[i], i);
      }
    }
    const minPosByGroup = new Map();
    for (const [pid, meta] of Object.entries(prompts)) {
      const pos = posById.get(pid);
      if (pos === undefined) continue;
      const prev = minPosByGroup.get(meta.groupId);
      if (prev === undefined || pos < prev) {
        minPosByGroup.set(meta.groupId, pos);
      }
    }
    groups = groups
      .slice()
      .sort((a, b) => {
        const pa = minPosByGroup.has(a.id) ? minPosByGroup.get(a.id) : Number.POSITIVE_INFINITY;
        const pb = minPosByGroup.has(b.id) ? minPosByGroup.get(b.id) : Number.POSITIVE_INFINITY;
        if (pa !== pb) return pa - pb;
        return a.order - b.order;
      })
      .map((g, idx) => ({ ...g, order: idx }));
  }

  return { groups, prompts };
}

function parseCompatEntryGroupingToBaiBaiState(entryGrouping, orderedPromptIds = []) {
  if (!entryGrouping || !orderedPromptIds.length) return null;
  let list = [];
  if (Array.isArray(entryGrouping)) {
    list = entryGrouping;
  } else if (typeof entryGrouping === 'object') {
    for (const k of ['groups', 'entries', 'entryGroups', 'items']) {
      if (Array.isArray(entryGrouping[k])) {
        list = entryGrouping[k];
        break;
      }
    }
  }
  if (!list.length) return null;

  const validSet = new Set(orderedPromptIds);

  // 1) 优先尝试成员列表格式 (memberIdentifiers)
  const memberGroups = [];
  const memberPrompts = {};
  const memberAssigned = new Set();
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || typeof item !== 'object' || !Array.isArray(item.memberIdentifiers)) continue;
    const ids = item.memberIdentifiers
      .map(v => String(v || '').trim())
      .filter(id => id && validSet.has(id) && !memberAssigned.has(id));
    if (!ids.length) continue;
    const gid = String(item.id || `eg_m_${i + 1}`).trim();
    memberGroups.push({
      id: gid,
      name: String(item.name || '未命名分组').trim().slice(0, 60) || '未命名分组',
      order: i,
      collapsed: item.collapsed !== false,
      enabled: item.enabled !== false,
    });
    for (const id of ids) {
      memberAssigned.add(id);
      memberPrompts[id] = { groupId: gid };
    }
  }
  if (memberGroups.length > 0 && Object.keys(memberPrompts).length > 0) {
    return normalizePresetPromptGroupStateInternal(
      { groups: memberGroups, prompts: memberPrompts },
      validSet,
      orderedPromptIds,
    );
  }

  // 2) 回退起止范围格式 (startIdentifier / endIdentifier)
  const rangeGroups = [];
  const rangePrompts = {};
  const rangeAssigned = new Set();
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const startIdx = orderedPromptIds.indexOf(String(item.startIdentifier || ''));
    const endIdx = orderedPromptIds.indexOf(String(item.endIdentifier || ''));
    if (startIdx < 0 || endIdx < 0) continue;
    const exclusive = String(item.mode || 'inclusive').toLowerCase() === 'exclusive';
    const from = Math.min(startIdx, endIdx) + (exclusive ? 1 : 0);
    const to = Math.max(startIdx, endIdx) - (exclusive ? 1 : 0);
    if (from > to) continue;
    const gid = String(item.id || `eg_r_${i + 1}`).trim();
    rangeGroups.push({
      id: gid,
      name: String(item.name || '未命名分组').trim().slice(0, 60) || '未命名分组',
      order: i,
      collapsed: item.collapsed !== false,
      enabled: item.enabled !== false,
    });
    for (const pid of orderedPromptIds.slice(from, to + 1)) {
      if (!validSet.has(pid) || rangeAssigned.has(pid)) continue;
      rangeAssigned.add(pid);
      rangePrompts[pid] = { groupId: gid };
    }
  }
  if (rangeGroups.length > 0 && Object.keys(rangePrompts).length > 0) {
    return normalizePresetPromptGroupStateInternal(
      { groups: rangeGroups, prompts: rangePrompts },
      validSet,
      orderedPromptIds,
    );
  }

  return null;
}

function resolveEffectivePromptManager(promptManager) {
  if (promptManager && typeof promptManager === 'object') return promptManager;
  if (cachedHostOpenAiMod?.promptManager) return cachedHostOpenAiMod.promptManager;
  try {
    return globalThis.SillyTavern?.getContext?.()?.promptManager ?? null;
  } catch {
    return null;
  }
}

function hasThirdPartyPresetGroupingRuntime(promptManager) {
  const hasExplicitMockPm = Boolean(promptManager && typeof promptManager === 'object');
  const pm = resolveEffectivePromptManager(promptManager);
  if (pm?.renderPromptManagerListItems?.__baiBaiToolkitPresetVueListPatched) {
    return true;
  }
  const fnTargets = [pm?.renderPromptManagerListItems, pm?.render];
  for (const fn of fnTargets) {
    if (!fn || (typeof fn !== 'function' && typeof fn !== 'object')) continue;
    for (const k of Object.keys(fn)) {
      if (/baibai|preset.?group|entry.?group|wkwk/i.test(k) && fn[k]) {
        return true;
      }
    }
  }
  // 显式传入 mock promptManager 对象（例如单测中未装柏宝箱的 plainPm）时，不跨去探测宿主全局对象
  if (hasExplicitMockPm) {
    return false;
  }
  try {
    if (
      globalThis.__baiBaiToolkit ||
      globalThis.STBaiBaiTools ||
      globalThis.baibaiToolkit ||
      globalThis.document?.getElementById?.('baibai-toolkit-settings')
    ) {
      return true;
    }
    const ctx = globalThis.SillyTavern?.getContext?.();
    const ext = ctx?.extensionSettings;
    if (ext && typeof ext === 'object') {
      const disabled = new Set(
        Array.isArray(ext.disabledExtensions)
          ? ext.disabledExtensions.map(v => String(v || '').toLowerCase())
          : [],
      );
      const isEnabledByName = name => !disabled.has(`third-party/${name}`) && !disabled.has(name);
      if (
        (ext.baibaiToolkit && isEnabledByName('st-baibai-tools') && isEnabledByName('baibaitt')) ||
        (ext.ST_BaiBai_Tools && isEnabledByName('st-baibai-tools')) ||
        (ext.baibaitt && isEnabledByName('baibaitt')) ||
        (ext.wkwk_yushe && isEnabledByName('wkwk-yushe')) ||
        (ext.preset_stitcher && isEnabledByName('preset-stitcher'))
      ) {
        return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}

export function isBaiBaiPromptGroupRuntimeActive(promptManager = undefined) {
  return hasThirdPartyPresetGroupingRuntime(promptManager);
}

export function hasActivePresetPromptGroupGuard(oaiSettings) {
  const map = getPresetGroupRollbackGuardMap();
  if (map.size === 0) return false;
  if (!oaiSettings) return true;
  const presetName = resolveLiveGuardPresetName(oaiSettings);
  return Boolean(presetName && map.has(presetName));
}

function resolveLiveGuardPresetName(oaiSettings) {
  if (!oaiSettings || typeof oaiSettings !== 'object') return '';
  if (typeof oaiSettings.preset_settings_openai !== 'string') return '';
  return cleanPresetName(oaiSettings.preset_settings_openai);
}

function buildPresetGroupMembershipSignature(rawState, validPromptIds = null) {
  if (!rawState || typeof rawState !== 'object') return 'EMPTY';
  const normalized = normalizePresetPromptGroupStateInternal(rawState, validPromptIds, null);
  if (normalized.groups.length === 0) return 'EMPTY';
  // 忽略 group.enabled / collapsed 临时差异，避免仅因开关单条条目或外部重算组开关导致误弃护盾
  const groupsPart = normalized.groups
    .map(g => `${g.id}\u0001${g.name}`)
    .sort()
    .join('\u0002');
  const promptsPart = Object.entries(normalized.prompts)
    .map(([pid, meta]) => `${pid}=${meta.groupId}`)
    .sort()
    .join('\u0002');
  return `${groupsPart}\u0003${promptsPart}`;
}

function buildPresetGroupNameMembershipSignature(rawState, validPromptIds = null) {
  if (!rawState || typeof rawState !== 'object') return 'EMPTY';
  const normalized = normalizePresetPromptGroupStateInternal(rawState, validPromptIds, null);
  if (normalized.groups.length === 0) return 'EMPTY';
  const nameById = new Map(normalized.groups.map(g => [g.id, g.name]));
  const groupsPart = normalized.groups
    .map(g => g.name)
    .sort()
    .join('\u0002');
  const promptsPart = Object.entries(normalized.prompts)
    .map(([pid, meta]) => `${pid}=${nameById.get(meta.groupId) || ''}`)
    .sort()
    .join('\u0002');
  return `${groupsPart}\u0003${promptsPart}`;
}

function pushPriorGuardSnapshot(guard, rawState) {
  if (!guard) return;
  if (!Array.isArray(guard.priorRaws)) guard.priorRaws = [];
  const sig = buildPresetGroupMembershipSignature(rawState, null);
  if (guard.priorRaws.some(item => item.sig === sig)) return;
  guard.priorRaws.push({
    sig,
    raw: rawState && typeof rawState === 'object' ? structuredClone(rawState) : null,
  });
  if (guard.priorRaws.length > 12) {
    // 始终保留第 0 条最初基线 S0，仅淘汰中间最旧历史态
    guard.priorRaws.splice(1, guard.priorRaws.length - 12);
  }
}

function captureBaselineGroupStateForGuard(
  oaiSettings,
  { fallbackPreset = null, promptManager = undefined } = {},
) {
  const pm = resolveEffectivePromptManager(promptManager);
  const directRaw =
    oaiSettings?.extensions?.baibaiToolkit?.presetPromptGroups ??
    fallbackPreset?.extensions?.baibaiToolkit?.presetPromptGroups ??
    null;
  if (directRaw && typeof directRaw === 'object') {
    const normalized = normalizePresetPromptGroupStateInternal(directRaw, null, null);
    if (normalized.groups.length > 0) {
      return { raw: structuredClone(directRaw), source: 'baibai' };
    }
  }

  const compatRaw =
    oaiSettings?.extensions?.entryGrouping ?? fallbackPreset?.extensions?.entryGrouping ?? null;
  if (compatRaw) {
    const orderedIds = readOrderedPromptEntries(oaiSettings, { promptManager: pm }).entries.map(
      e => e.identifier,
    );
    const converted = parseCompatEntryGroupingToBaiBaiState(compatRaw, orderedIds);
    if (converted && converted.groups.length > 0) {
      return { raw: structuredClone(converted), source: 'entryGrouping' };
    }
  }

  return { raw: null, source: 'none' };
}

function ensurePresetGroupGuardBaselineBeforeMutation(
  oaiSettings,
  { fallbackPreset = null, promptManager = undefined } = {},
) {
  if (!isBaiBaiPromptGroupRuntimeActive(promptManager)) return null;
  const presetName = resolveLiveGuardPresetName(oaiSettings);
  if (!presetName) return null;

  const map = getPresetGroupRollbackGuardMap();
  const existing = map.get(presetName);
  if (existing) return existing;

  const baseline = captureBaselineGroupStateForGuard(oaiSettings, { fallbackPreset, promptManager });
  const entry = {
    presetName,
    baselineRaw: baseline.raw,
    baselineSource: baseline.source,
    priorRaws: [],
    assignedPrompts: new Map(),
    latestRaw: baseline.raw ? structuredClone(baseline.raw) : null,
    latestEntryGrouping:
      oaiSettings?.extensions?.entryGrouping !== undefined
        ? structuredClone(oaiSettings.extensions.entryGrouping)
        : null,
    latestCleared: !baseline.raw,
    updatedAt: Date.now(),
  };
  pushPriorGuardSnapshot(entry, baseline.raw);
  map.set(presetName, entry);
  return entry;
}

export function clearPresetPromptGroupGuard(presetName = '') {
  const map = getPresetGroupRollbackGuardMap();
  const clean = cleanPresetName(presetName);
  if (clean) {
    map.delete(clean);
  } else {
    map.clear();
  }
}

/**
 * 在伴侣主动改写分组或执行「撤回 / 快照还原」后同步更新防回滚护盾的最新可信快照。
 * 仅在检测到柏宝箱（ST-BaiBai-Tools / baibaitt）等外部预设分组运行态时激活，对纯原版用户零介入。
 */
export function recordTrustedPresetPromptGroupsState(
  oaiSettings,
  {
    fallbackPreset = null,
    promptManager = undefined,
    explicitPayload = undefined,
    cleared = false,
  } = {},
) {
  if (!isBaiBaiPromptGroupRuntimeActive(promptManager)) return false;
  const presetName = resolveLiveGuardPresetName(oaiSettings);
  if (!presetName) return false;

  const map = getPresetGroupRollbackGuardMap();
  let guard = map.get(presetName);
  if (!guard) {
    const baseline = captureBaselineGroupStateForGuard(oaiSettings, { fallbackPreset, promptManager });
    guard = {
      presetName,
      baselineRaw: baseline.raw,
      baselineSource: baseline.source,
      priorRaws: [],
      assignedPrompts: new Map(),
      latestRaw: baseline.raw ? structuredClone(baseline.raw) : null,
      latestEntryGrouping:
        oaiSettings?.extensions?.entryGrouping !== undefined
          ? structuredClone(oaiSettings.extensions.entryGrouping)
          : null,
      latestCleared: !baseline.raw,
      updatedAt: Date.now(),
    };
    pushPriorGuardSnapshot(guard, baseline.raw);
    map.set(presetName, guard);
  }

  // 把上一次的可信态也记入历史回滚集合，避免「先缝合(S0→S1) → 再拖拽入组(S1→S2)」两步操作中
  // 外部插件回写中间态 S1 时被误判为「用户在原生面板的新编辑」而误删护盾。
  const prevRaw = guard.latestCleared ? null : guard.latestRaw;
  pushPriorGuardSnapshot(guard, prevRaw);
  guard.latestEntryGrouping =
    oaiSettings?.extensions?.entryGrouping !== undefined
      ? structuredClone(oaiSettings.extensions.entryGrouping)
      : null;

  if (cleared) {
    guard.latestRaw = null;
    guard.latestCleared = true;
    guard.assignedPrompts?.clear?.();
    guard.updatedAt = Date.now();
    return true;
  }

  const nextRaw =
    explicitPayload !== undefined
      ? explicitPayload
      : (oaiSettings?.extensions?.baibaiToolkit?.presetPromptGroups ?? null);
  if (nextRaw && typeof nextRaw === 'object') {
    const normalized = normalizePresetPromptGroupStateInternal(nextRaw, null, null);
    if (normalized.groups.length > 0) {
      const prevNorm = normalizePresetPromptGroupStateInternal(prevRaw, null, null);
      const nextNameById = new Map(normalized.groups.map(g => [g.id, g.name]));
      if (!(guard.assignedPrompts instanceof Map)) {
        guard.assignedPrompts = new Map();
      }
      // 追踪本次由伴侣显式归入分组的条目（以及它归组前的旧归属），用于拦截“单条被抹回未分组”的局部回滚
      for (const [pid, meta] of Object.entries(normalized.prompts)) {
        const nextGid = meta?.groupId || '';
        const prevGid = prevNorm.prompts[pid]?.groupId || '';
        if (nextGid && nextGid !== prevGid) {
          const priorRec = guard.assignedPrompts.get(pid);
          guard.assignedPrompts.set(pid, {
            targetGroupId: nextGid,
            targetGroupName: nextNameById.get(nextGid) || '',
            prevGroupId: priorRec ? priorRec.prevGroupId : prevGid,
          });
        }
      }
      for (const pid of Array.from(guard.assignedPrompts.keys())) {
        if (!normalized.prompts[pid]?.groupId) {
          guard.assignedPrompts.delete(pid);
        }
      }
      guard.latestRaw = structuredClone(nextRaw);
      guard.latestCleared = false;
      guard.updatedAt = Date.now();
      return true;
    }
  }

  guard.latestRaw = null;
  guard.latestCleared = true;
  guard.assignedPrompts?.clear?.();
  guard.updatedAt = Date.now();
  return true;
}

/**
 * 防柏宝箱（ST-BaiBai-Tools / baibaitt）等第三方预设分组缓存反手回滚的自愈校验：
 * - 若检测到内存分组退回任一历史态（最初基线 S0 或「先缝合再拖拽」过程中的中间态 S1/S2…），自动自愈还原为最新态；
 * - 若检测到成员被清空成空壳，或伴侣刚刚归入分组的缝合条目被局部退回未分组/旧分组（且未把条目改去其他全新分组），自动自愈；
 * - 若检测到用户在酒馆原生面板真改出了全新分组归属（如把条目主动移到另一组），自动放行并释放护盾，绝不抢原生操作。
 */
export function reconcileGuardedPresetPromptGroups(
  oaiSettings,
  { fallbackPreset = null, promptManager = undefined } = {},
) {
  const map = getPresetGroupRollbackGuardMap();
  if (map.size === 0) return { restored: false, reason: 'inactive' };
  if (!isBaiBaiPromptGroupRuntimeActive(promptManager)) {
    return { restored: false, reason: 'no_baibai' };
  }

  const presetName = resolveLiveGuardPresetName(oaiSettings);
  if (!presetName) return { restored: false, reason: 'no_live_preset' };

  const guard = map.get(presetName);
  if (!guard) return { restored: false, reason: 'no_guard' };

  const pm = resolveEffectivePromptManager(promptManager);
  const orderedIds = readOrderedPromptEntries(oaiSettings, { promptManager: pm }).entries.map(
    e => e.identifier,
  );
  const validPromptIds = new Set(orderedIds);
  const liveRaw = oaiSettings?.extensions?.baibaiToolkit?.presetPromptGroups ?? null;
  const liveSig = buildPresetGroupMembershipSignature(liveRaw, validPromptIds);
  const latestSig = guard.latestCleared
    ? 'EMPTY'
    : buildPresetGroupMembershipSignature(guard.latestRaw, validPromptIds);

  if (liveSig === latestSig) {
    return { restored: false, reason: 'up_to_date', presetName };
  }

  const priorList = Array.isArray(guard.priorRaws) && guard.priorRaws.length > 0
    ? guard.priorRaws
    : [{ raw: guard.baselineRaw }];
  const liveNameSig = buildPresetGroupNameMembershipSignature(liveRaw, validPromptIds);
  const latestNameSig = guard.latestCleared
    ? 'EMPTY'
    : buildPresetGroupNameMembershipSignature(guard.latestRaw, validPromptIds);

  let isStaleRollback = priorList.some(
    item => buildPresetGroupMembershipSignature(item.raw, validPromptIds) === liveSig,
  );
  if (!isStaleRollback && liveNameSig !== latestNameSig) {
    isStaleRollback = priorList.some(
      item => buildPresetGroupNameMembershipSignature(item.raw, validPromptIds) === liveNameSig,
    );
  }

  if (!isStaleRollback && !guard.latestCleared && guard.latestRaw) {
    const latestNorm = normalizePresetPromptGroupStateInternal(guard.latestRaw, validPromptIds, null);
    const liveNorm = normalizePresetPromptGroupStateInternal(liveRaw, validPromptIds, null);
    if (Object.keys(latestNorm.prompts).length > 0 && Object.keys(liveNorm.prompts).length === 0) {
      isStaleRollback = true;
    }

    // 局部退化判定：若外部缓存仅把伴侣刚归组的条目抹回了未分组 / 归组前原组，且没有把任何条目改到全新分组，视为旧缓存回滚
    if (!isStaleRollback && guard.assignedPrompts instanceof Map && guard.assignedPrompts.size > 0) {
      let hasRegressedAssigned = false;
      for (const [pid, rec] of guard.assignedPrompts.entries()) {
        if (!validPromptIds.has(pid) || !rec?.targetGroupId) continue;
        const liveGid = liveNorm.prompts[pid]?.groupId || '';
        if (liveGid !== rec.targetGroupId && (liveGid === '' || liveGid === rec.prevGroupId)) {
          hasRegressedAssigned = true;
          break;
        }
      }
      if (hasRegressedAssigned) {
        const knownPromptGroups = new Map();
        const addKnownFromRaw = raw => {
          const n = normalizePresetPromptGroupStateInternal(raw, validPromptIds, null);
          const nmById = new Map(n.groups.map(g => [g.id, g.name]));
          for (const [pid, meta] of Object.entries(n.prompts)) {
            if (!knownPromptGroups.has(pid)) knownPromptGroups.set(pid, new Set());
            knownPromptGroups.get(pid).add(meta.groupId);
            const gnm = nmById.get(meta.groupId);
            if (gnm) knownPromptGroups.get(pid).add(`name:${gnm}`);
          }
        };
        addKnownFromRaw(guard.latestRaw);
        for (const item of priorList) addKnownFromRaw(item.raw);

        const liveNameById = new Map(liveNorm.groups.map(g => [g.id, g.name]));
        let hasGenuineNewAssignment = false;
        for (const [pid, meta] of Object.entries(liveNorm.prompts)) {
          const gid = meta?.groupId || '';
          if (!gid) continue;
          const known = knownPromptGroups.get(pid);
          const gnm = liveNameById.get(gid) || '';
          if (!known || (!known.has(gid) && (!gnm || !known.has(`name:${gnm}`)))) {
            hasGenuineNewAssignment = true;
            break;
          }
        }
        if (!hasGenuineNewAssignment) {
          isStaleRollback = true;
        }
      }
    }
  }

  if (!isStaleRollback) {
    map.delete(presetName);
    return { restored: false, reason: 'external_edit_accepted', presetName };
  }

  const restoreEntryGroupingIfSnapshotted = target => {
    if (!target || typeof target !== 'object' || !guard.latestEntryGrouping) return;
    if (!target.extensions || typeof target.extensions !== 'object') {
      target.extensions = {};
    }
    target.extensions.entryGrouping = structuredClone(guard.latestEntryGrouping);
  };

  if (guard.latestCleared || latestSig === 'EMPTY') {
    clearPromptGroupFieldOnTarget(oaiSettings, { clearEntryGrouping: false });
    if (pm?.serviceSettings && pm.serviceSettings !== oaiSettings) {
      clearPromptGroupFieldOnTarget(pm.serviceSettings, { clearEntryGrouping: false });
    }
    if (fallbackPreset && fallbackPreset !== oaiSettings) {
      clearPromptGroupFieldOnTarget(fallbackPreset, { clearEntryGrouping: false });
    }
    return { restored: true, reason: 'reverted_stale_baibai_snapshot', presetName };
  }

  const restoredNorm = normalizePresetPromptGroupStateInternal(guard.latestRaw, validPromptIds, null);
  const prevVersion = guard.latestRaw?.version;
  const payloadToRestore =
    prevVersion !== undefined
      ? { version: prevVersion, ...structuredClone(restoredNorm) }
      : structuredClone(restoredNorm);

  mirrorPromptGroupFieldOnTarget(oaiSettings, payloadToRestore);
  restoreEntryGroupingIfSnapshotted(oaiSettings);
  if (pm?.serviceSettings && pm.serviceSettings !== oaiSettings) {
    mirrorPromptGroupFieldOnTarget(pm.serviceSettings, payloadToRestore);
    restoreEntryGroupingIfSnapshotted(pm.serviceSettings);
  }
  if (fallbackPreset && fallbackPreset !== oaiSettings) {
    mirrorPromptGroupFieldOnTarget(fallbackPreset, payloadToRestore);
    restoreEntryGroupingIfSnapshotted(fallbackPreset);
  }
  return { restored: true, reason: 'reverted_stale_baibai_snapshot', presetName };
}

/**
 * 读取当前预设的提示词分组配置（优先读取柏宝箱 `extensions.baibaiToolkit.presetPromptGroups`，
 * 兼容读取第三方 `extensions.entryGrouping`），并严格按 `prompt_order` 真实发送位置排序。
 */
export function readPresetPromptGroups(
  oaiSettings,
  { fallbackPreset = null, promptManager = undefined } = {},
) {
  reconcileGuardedPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });

  const pm = resolveEffectivePromptManager(promptManager);
  const ordered = readOrderedPromptEntries(oaiSettings, { promptManager: pm });
  const orderedIds = ordered.entries.map(e => e.identifier);
  const validSet = new Set(orderedIds);

  const normalizeCandidate = raw => {
    if (!raw || typeof raw !== 'object') return null;
    const norm = normalizePresetPromptGroupStateInternal(raw, validSet, orderedIds);
    return norm.groups.length > 0 ? norm : null;
  };
  const hasMembers = norm => Boolean(norm && norm.groups.length > 0 && Object.keys(norm.prompts).length > 0);

  const isLiveHostTarget = Boolean(resolveLiveGuardPresetName(oaiSettings));
  const oaiRaw = oaiSettings?.extensions?.baibaiToolkit?.presetPromptGroups ?? null;
  const serviceRaw =
    isLiveHostTarget && promptManager?.serviceSettings && promptManager.serviceSettings !== oaiSettings
      ? (promptManager.serviceSettings?.extensions?.baibaiToolkit?.presetPromptGroups ?? null)
      : null;
  const fbRaw = fallbackPreset?.extensions?.baibaiToolkit?.presetPromptGroups ?? null;

  const oaiNorm = normalizeCandidate(oaiRaw);
  if (hasMembers(oaiNorm)) {
    return { ...oaiNorm, source: 'baibai' };
  }

  // 对齐柏宝箱 hasPresetPromptGroupStateData：当 oai_settings 中的分组退化为「有分组外壳但 0 成员」空壳时，
  // 优先回退读取分裂的 serviceSettings、预设库副本 fallbackPreset 与兼容 entryGrouping，避免把正常分组显示成 0/0。
  const serviceNorm = normalizeCandidate(serviceRaw);
  if (hasMembers(serviceNorm)) {
    return { ...serviceNorm, source: 'baibai' };
  }

  const fbNorm = normalizeCandidate(fbRaw);
  if (hasMembers(fbNorm)) {
    return { ...fbNorm, source: 'baibai' };
  }

  const compatRaw =
    oaiSettings?.extensions?.entryGrouping ?? fallbackPreset?.extensions?.entryGrouping ?? null;
  if (compatRaw) {
    const converted = parseCompatEntryGroupingToBaiBaiState(compatRaw, orderedIds);
    if (hasMembers(converted)) {
      return { ...converted, source: 'entryGrouping' };
    }
  }

  if (oaiNorm) {
    return { ...oaiNorm, source: 'baibai' };
  }
  if (serviceNorm) {
    return { ...serviceNorm, source: 'baibai' };
  }
  if (fbNorm) {
    return { ...fbNorm, source: 'baibai' };
  }

  return { groups: [], prompts: {}, source: 'none' };
}

function clearPromptGroupFieldOnTarget(target, { clearEntryGrouping = false } = {}) {
  if (!target || typeof target !== 'object') return;
  if (target.extensions?.baibaiToolkit) {
    delete target.extensions.baibaiToolkit.presetPromptGroups;
    if (Object.keys(target.extensions.baibaiToolkit).length === 0) {
      delete target.extensions.baibaiToolkit;
    }
  }
  if (clearEntryGrouping && target.extensions && 'entryGrouping' in target.extensions) {
    delete target.extensions.entryGrouping;
  }
}

function mirrorPromptGroupFieldOnTarget(target, payload) {
  if (!target || typeof target !== 'object') return;
  if (!target.extensions || typeof target.extensions !== 'object') {
    target.extensions = {};
  }
  if (!target.extensions.baibaiToolkit || typeof target.extensions.baibaiToolkit !== 'object') {
    target.extensions.baibaiToolkit = {};
  }
  target.extensions.baibaiToolkit.presetPromptGroups = structuredClone(payload);
}

function pruneGroupFromEntryGroupingTarget(target, groupId, groupName = '') {
  if (!target?.extensions?.entryGrouping) return;
  const raw = target.extensions.entryGrouping;
  const filterList = list =>
    list.filter((item, idx) => {
      if (!item || typeof item !== 'object') return true;
      const itemId = String(item.id || '').trim();
      if (itemId && itemId === groupId) return false;
      if (`eg_m_${idx + 1}` === groupId || `eg_r_${idx + 1}` === groupId) return false;
      if (groupName && String(item.name || '').trim() === groupName && !itemId) return false;
      return true;
    });
  if (Array.isArray(raw)) {
    const next = filterList(raw);
    if (next.length === 0) delete target.extensions.entryGrouping;
    else target.extensions.entryGrouping = next;
  } else if (typeof raw === 'object') {
    for (const k of ['groups', 'entries', 'entryGroups', 'items']) {
      if (Array.isArray(raw[k])) {
        raw[k] = filterList(raw[k]);
        break;
      }
    }
  }
}

function ensureEntryGroupingMirroredOnTarget(target, fallbackPreset) {
  if (!target || typeof target !== 'object') return;
  if (target.extensions?.entryGrouping !== undefined) return;
  if (!fallbackPreset || fallbackPreset === target) return;
  if (fallbackPreset.extensions?.entryGrouping === undefined) return;
  if (!target.extensions || typeof target.extensions !== 'object') {
    target.extensions = {};
  }
  target.extensions.entryGrouping = structuredClone(fallbackPreset.extensions.entryGrouping);
}

function syncEntryGroupingMembershipOnTarget(
  target,
  identifier,
  nextGroupId,
  orderedIds = [],
  promptsMap = null,
  groupNameById = null,
) {
  if (!target?.extensions?.entryGrouping || !identifier) return;
  const raw = target.extensions.entryGrouping;
  let list = null;
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'object') {
    for (const k of ['groups', 'entries', 'entryGroups', 'items']) {
      if (Array.isArray(raw[k])) {
        list = raw[k];
        break;
      }
    }
  }
  if (!Array.isArray(list) || list.length === 0) return;

  const resolvedNameById =
    groupNameById instanceof Map
      ? groupNameById
      : new Map(
          (Array.isArray(target?.extensions?.baibaiToolkit?.presetPromptGroups?.groups)
            ? target.extensions.baibaiToolkit.presetPromptGroups.groups
            : []
          )
            .filter(g => g && g.id)
            .map(g => [String(g.id).trim(), String(g.name || '').trim()]),
        );
  const nameCounts = new Map();
  for (const item of list) {
    const nm = String(item?.name || '').trim();
    if (nm) nameCounts.set(nm, (nameCounts.get(nm) || 0) + 1);
  }
  const idByUniqueName = new Map();
  for (const [gid, nm] of resolvedNameById.entries()) {
    if (nm && !idByUniqueName.has(nm)) {
      idByUniqueName.set(nm, gid);
    }
  }
  const nextGroupName = nextGroupId ? resolvedNameById.get(nextGroupId) || '' : '';

  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const itemId = String(item.id || (Array.isArray(item.memberIdentifiers) ? `eg_m_${i + 1}` : `eg_r_${i + 1}`)).trim();
    const itemName = String(item.name || '').trim();
    const isUniqueNameMatch =
      Boolean(nextGroupName && itemName && itemName === nextGroupName && nameCounts.get(itemName) === 1);
    const hasMemberOverlapMatch = Boolean(
      !isUniqueNameMatch &&
        nextGroupId &&
        promptsMap &&
        Array.isArray(item.memberIdentifiers) &&
        (!nextGroupName || !itemName || itemName === nextGroupName) &&
        item.memberIdentifiers.some(mid => {
          const cleanMid = String(mid || '').trim();
          return cleanMid && cleanMid !== identifier && promptsMap[cleanMid]?.groupId === nextGroupId;
        }),
    );
    const isTargetGroup = Boolean(
      nextGroupId && (itemId === nextGroupId || isUniqueNameMatch || hasMemberOverlapMatch),
    );

    if (Array.isArray(item.memberIdentifiers)) {
      item.memberIdentifiers = item.memberIdentifiers.filter(id => String(id || '').trim() !== identifier);
      if (isTargetGroup) {
        item.memberIdentifiers.push(identifier);
        if (orderedIds.length > 0) {
          const orderPos = new Map(orderedIds.map((pid, idx) => [pid, idx]));
          item.memberIdentifiers.sort((a, b) => {
            const pa = orderPos.has(a) ? orderPos.get(a) : Number.MAX_SAFE_INTEGER;
            const pb = orderPos.has(b) ? orderPos.get(b) : Number.MAX_SAFE_INTEGER;
            return pa - pb;
          });
        }
      }
      continue;
    }
    const isExclusive = String(item.mode || 'inclusive').toLowerCase() === 'exclusive';
    if (isExclusive) continue;

    // 当传入完整分组归属表 promptsMap 时，直接按当前真实发送顺序重算该范围组的起止锚点，
    // 避免新增条目归入末尾后再拖到组内中前段时把后续同组成员误截断出组；
    // 兼容双格式预设（baibaiToolkit 与 entryGrouping 使用不同 UUID 时按唯一同名兜底对齐）。
    if (promptsMap && typeof promptsMap === 'object') {
      const mappedBaibaiId =
        itemName && nameCounts.get(itemName) === 1 ? idByUniqueName.get(itemName) || '' : '';
      const membersInOrder = orderedIds.filter(pid => {
        const pgid = promptsMap[pid]?.groupId;
        return pgid === itemId || (mappedBaibaiId && pgid === mappedBaibaiId);
      });
      if (membersInOrder.length > 0) {
        item.startIdentifier = membersInOrder[0];
        item.endIdentifier = membersInOrder[membersInOrder.length - 1];
      }
      continue;
    }

    const startIdx = orderedIds.indexOf(String(item.startIdentifier || ''));
    const endIdx = orderedIds.indexOf(String(item.endIdentifier || ''));
    if (startIdx < 0 || endIdx < 0) continue;
    if (isTargetGroup) {
      const targetIdx = orderedIds.indexOf(identifier);
      const lo = Math.min(startIdx, endIdx);
      const hi = Math.max(startIdx, endIdx);
      if (targetIdx === hi + 1) {
        if (endIdx >= startIdx) item.endIdentifier = identifier;
        else item.startIdentifier = identifier;
      } else if (targetIdx >= 0 && targetIdx === lo - 1) {
        if (startIdx <= endIdx) item.startIdentifier = identifier;
        else item.endIdentifier = identifier;
      }
    } else if (item.startIdentifier === identifier || item.endIdentifier === identifier) {
      const lo = Math.min(startIdx, endIdx);
      const hi = Math.max(startIdx, endIdx);
      const remaining = orderedIds.slice(lo, hi + 1).filter(id => id !== identifier);
      if (remaining.length > 0) {
        item.startIdentifier = remaining[0];
        item.endIdentifier = remaining[remaining.length - 1];
      }
    }
  }
}

/**
 * 无损写回预设分组配置至柏宝箱同款字段 `oaiSettings.extensions.baibaiToolkit.presetPromptGroups`
 * （严守 `{ groups, prompts: { [id]: { groupId } } }` 契约，保留 `version` 与其他扩展字段不动；
 * 若传入 `fallbackPreset`，同步更新其内存副本以彻底杜绝 350ms 自动落盘窗口内旧快照回退复活）。
 */
export function writePresetPromptGroups(
  oaiSettings,
  groupState,
  {
    fallbackPreset = null,
    clearEntryGrouping = false,
    promptManager = undefined,
  } = {},
) {
  if (!oaiSettings || typeof oaiSettings !== 'object') {
    return { groups: [], prompts: {} };
  }
  const pm = resolveEffectivePromptManager(promptManager);
  ensurePresetGroupGuardBaselineBeforeMutation(oaiSettings, { fallbackPreset, promptManager });

  const normalized = normalizePresetPromptGroupStateInternal(groupState);
  if (normalized.groups.length === 0) {
    clearPromptGroupFieldOnTarget(oaiSettings, { clearEntryGrouping });
    if (pm?.serviceSettings && pm.serviceSettings !== oaiSettings) {
      clearPromptGroupFieldOnTarget(pm.serviceSettings, { clearEntryGrouping });
    }
    if (fallbackPreset && fallbackPreset !== oaiSettings) {
      clearPromptGroupFieldOnTarget(fallbackPreset, { clearEntryGrouping });
    }
    recordTrustedPresetPromptGroupsState(oaiSettings, {
      fallbackPreset,
      promptManager,
      cleared: true,
    });
    return normalized;
  }

  const prevVersion =
    oaiSettings?.extensions?.baibaiToolkit?.presetPromptGroups?.version ??
    fallbackPreset?.extensions?.baibaiToolkit?.presetPromptGroups?.version;
  const payloadToWrite =
    prevVersion !== undefined
      ? { version: prevVersion, ...structuredClone(normalized) }
      : structuredClone(normalized);

  mirrorPromptGroupFieldOnTarget(oaiSettings, payloadToWrite);
  if (pm?.serviceSettings && pm.serviceSettings !== oaiSettings) {
    mirrorPromptGroupFieldOnTarget(pm.serviceSettings, payloadToWrite);
    if (oaiSettings.extensions?.entryGrouping !== undefined) {
      pm.serviceSettings.extensions.entryGrouping = structuredClone(oaiSettings.extensions.entryGrouping);
    }
  }
  if (fallbackPreset && fallbackPreset !== oaiSettings) {
    mirrorPromptGroupFieldOnTarget(fallbackPreset, payloadToWrite);
  }
  recordTrustedPresetPromptGroupsState(oaiSettings, {
    fallbackPreset,
    promptManager,
    explicitPayload: payloadToWrite,
  });
  return normalized;
}

export function createPresetPromptGroup(
  oaiSettings,
  name,
  { initialPromptIds = [], fallbackPreset = null, promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const cleanName = String(name || '').trim().slice(0, 60);
  if (!cleanName || !oaiSettings || typeof oaiSettings !== 'object') {
    return { ok: false, reason: 'invalid_name' };
  }
  const state = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
  const id = `stm_pg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const group = {
    id,
    name: cleanName,
    order: state.groups.length,
    collapsed: false,
    enabled: true,
  };
  state.groups.push(group);
  for (const pid of Array.isArray(initialPromptIds) ? initialPromptIds : []) {
    const cleanId = String(pid || '').trim();
    if (cleanId) {
      state.prompts[cleanId] = { groupId: id };
    }
  }
  const saved = writePresetPromptGroups(oaiSettings, state, { fallbackPreset, promptManager });
  return { ok: true, group, state: saved };
}

export function renamePresetPromptGroup(
  oaiSettings,
  groupId,
  newName,
  { fallbackPreset = null, promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const cleanName = String(newName || '').trim().slice(0, 60);
  if (!cleanName) return { ok: false, reason: 'invalid_name' };
  const state = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
  const target = state.groups.find(g => g.id === groupId);
  if (!target) return { ok: false, reason: 'not_found' };
  target.name = cleanName;
  const saved = writePresetPromptGroups(oaiSettings, state, { fallbackPreset, promptManager });
  return { ok: true, group: target, state: saved };
}

export function readPresetPromptGroupToggleMemory(
  oaiSettings,
  groupId,
  validMemberIds = null,
  { fallbackPreset = null } = {},
) {
  const cleanGid = String(groupId || '').trim();
  if (!cleanGid) return [];
  const rawMap =
    oaiSettings?.extensions?.stmGroupToggleMemory ??
    fallbackPreset?.extensions?.stmGroupToggleMemory ??
    null;
  const rawList = rawMap && typeof rawMap === 'object' ? rawMap[cleanGid] : null;
  if (!Array.isArray(rawList) || rawList.length === 0) return [];
  const validSet = validMemberIds instanceof Set ? validMemberIds : null;
  const out = [];
  const seen = new Set();
  for (const item of rawList) {
    const pid = String(item || '').trim();
    if (!pid || seen.has(pid)) continue;
    if (validSet && !validSet.has(pid)) continue;
    seen.add(pid);
    out.push(pid);
  }
  return out;
}

function writePresetPromptGroupToggleMemory(oaiSettings, groupId, enabledIds) {
  if (!oaiSettings || typeof oaiSettings !== 'object') return;
  const cleanGid = String(groupId || '').trim();
  if (!cleanGid) return;
  const cleanList = Array.isArray(enabledIds)
    ? [...new Set(enabledIds.map(v => String(v || '').trim()).filter(Boolean))]
    : [];
  if (cleanList.length === 0) {
    if (oaiSettings.extensions?.stmGroupToggleMemory) {
      delete oaiSettings.extensions.stmGroupToggleMemory[cleanGid];
      if (Object.keys(oaiSettings.extensions.stmGroupToggleMemory).length === 0) {
        delete oaiSettings.extensions.stmGroupToggleMemory;
      }
    }
    return;
  }
  if (!oaiSettings.extensions || typeof oaiSettings.extensions !== 'object') {
    oaiSettings.extensions = {};
  }
  if (
    !oaiSettings.extensions.stmGroupToggleMemory ||
    typeof oaiSettings.extensions.stmGroupToggleMemory !== 'object'
  ) {
    oaiSettings.extensions.stmGroupToggleMemory = {};
  }
  oaiSettings.extensions.stmGroupToggleMemory[cleanGid] = cleanList;
}

/**
 * 解散指定预设分组（仅解除分组归属，所有提示词条目安全回到「未分组」，绝不删除任何条目本身）。
 * 同步清理 `fallbackPreset` 与兼容的 `entryGrouping` 节点，彻底杜绝删掉最后一组后被旧快照复活。
 */
export function deletePresetPromptGroup(
  oaiSettings,
  groupId,
  { fallbackPreset = null, promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const state = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
  const removedGroup = state.groups.find(g => g.id === groupId) || null;
  const nextGroups = state.groups.filter(g => g.id !== groupId);
  if (nextGroups.length === state.groups.length) {
    return { ok: false, reason: 'not_found' };
  }
  const nextPrompts = {};
  for (const [pid, meta] of Object.entries(state.prompts)) {
    if (meta?.groupId !== groupId) {
      nextPrompts[pid] = meta;
    }
  }
  writePresetPromptGroupToggleMemory(oaiSettings, groupId, []);
  pruneGroupFromEntryGroupingTarget(oaiSettings, groupId, removedGroup?.name || '');
  if (fallbackPreset && fallbackPreset !== oaiSettings) {
    pruneGroupFromEntryGroupingTarget(fallbackPreset, groupId, removedGroup?.name || '');
  }
  const saved = writePresetPromptGroups(
    oaiSettings,
    { groups: nextGroups, prompts: nextPrompts },
    { fallbackPreset, clearEntryGrouping: nextGroups.length === 0, promptManager },
  );
  return { ok: true, removedGroup, state: saved };
}

/**
 * 若指定分组是「预设缝合」自动生成的临时分组（名称以 `缝合 ·` 开头）且成员已被全部移走/删空，
 * 自动清理该 0/0 空分组，免去玩家手动再进分组管理态删除的困扰。
 */
export function cleanupEmptyStitchGroup(
  oaiSettings,
  groupId,
  { fallbackPreset = null, promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const cleanGid = String(groupId || '').trim();
  if (!cleanGid || !oaiSettings || typeof oaiSettings !== 'object') {
    return { cleaned: false };
  }
  const state = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
  const target = state.groups.find(g => g.id === cleanGid);
  if (!target) return { cleaned: false };
  if (!/^缝合\s*·/u.test(String(target.name || '').trim())) {
    return { cleaned: false };
  }
  const hasAnyMember = Object.values(state.prompts || {}).some(meta => meta?.groupId === cleanGid);
  if (hasAnyMember) {
    return { cleaned: false };
  }
  const delRes = deletePresetPromptGroup(oaiSettings, cleanGid, { fallbackPreset, promptManager });
  return delRes.ok
    ? { cleaned: true, groupId: cleanGid, groupName: target.name, state: delRes.state }
    : { cleaned: false };
}

export function setPresetPromptGroupCollapsed(
  oaiSettings,
  groupId,
  collapsed,
  { fallbackPreset = null, promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const state = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
  const target = state.groups.find(g => g.id === groupId);
  if (!target) return { ok: false, reason: 'not_found' };
  target.collapsed = Boolean(collapsed);
  const saved = writePresetPromptGroups(oaiSettings, state, { fallbackPreset, promptManager });
  return { ok: true, collapsed: target.collapsed, state: saved };
}

export function setAllPresetPromptGroupsCollapsed(
  oaiSettings,
  collapsed,
  { fallbackPreset = null, promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const state = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
  if (state.groups.length === 0) return { ok: false, reason: 'empty' };
  for (const g of state.groups) {
    g.collapsed = Boolean(collapsed);
  }
  const saved = writePresetPromptGroups(oaiSettings, state, { fallbackPreset, promptManager });
  return { ok: true, state: saved };
}

/**
 * 一键启用或停用指定分组内的提示词条目（支持关组自动记忆上次开启的小条目、再次开组精准还原）：
 * - 关组时：先记录组内当时处于开启状态的条目 IDs 至 `extensions.stmGroupToggleMemory`，再将组内全部条目关闭（0 Token 发送）；
 * - 开组时：若存在有效记忆快照，仅还原上次开启的那几条并清空该次记忆；若无记忆或记忆条目已失效，则开启组内全部条目。
 */
export function setPresetPromptGroupEnabled(
  oaiSettings,
  groupId,
  enabled,
  { fallbackPreset = null, promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const state = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
  const target = state.groups.find(g => g.id === groupId);
  if (!target) return { ok: false, reason: 'not_found' };
  const nextEnabled = Boolean(enabled);
  target.enabled = nextEnabled;

  const memberIds = [];
  for (const [pid, meta] of Object.entries(state.prompts)) {
    if (meta?.groupId === groupId) {
      memberIds.push(pid);
    }
  }
  const memberSet = new Set(memberIds);

  if (!nextEnabled) {
    const ordered = readOrderedPromptEntries(oaiSettings, { promptManager });
    const enabledById = new Map(ordered.entries.map(e => [e.identifier, Boolean(e.enabled)]));
    const prevEnabledIds = memberIds.filter(pid => enabledById.get(pid) === true);
    writePresetPromptGroupToggleMemory(oaiSettings, groupId, prevEnabledIds);
    for (const pid of memberIds) {
      togglePromptEntryEnabled(oaiSettings, pid, false, { promptManager });
    }
    const saved = writePresetPromptGroups(oaiSettings, state, { fallbackPreset, promptManager });
    return {
      ok: true,
      enabled: false,
      affectedIds: memberIds,
      savedCount: prevEnabledIds.length,
      restoredFromMemory: false,
      state: saved,
    };
  }

  const rememberedIds = readPresetPromptGroupToggleMemory(oaiSettings, groupId, memberSet, {
    fallbackPreset,
  });
  const restoreSet = rememberedIds.length > 0 ? new Set(rememberedIds) : null;
  const affectedIds = [];
  for (const pid of memberIds) {
    const shouldOn = restoreSet ? restoreSet.has(pid) : true;
    togglePromptEntryEnabled(oaiSettings, pid, shouldOn, { promptManager });
    if (shouldOn) affectedIds.push(pid);
  }
  writePresetPromptGroupToggleMemory(oaiSettings, groupId, []);
  const saved = writePresetPromptGroups(oaiSettings, state, { fallbackPreset, promptManager });
  return {
    ok: true,
    enabled: true,
    affectedIds,
    restoredFromMemory: Boolean(restoreSet),
    restoredCount: affectedIds.length,
    state: saved,
  };
}

export function assignPromptToGroup(
  oaiSettings,
  identifier,
  groupId,
  {
    fallbackPreset = null,
    promptManager = cachedHostOpenAiMod?.promptManager ?? null,
    syncPromptOrder = true,
  } = {},
) {
  const cleanPid = String(identifier || '').trim();
  if (!cleanPid) return { ok: false, reason: 'invalid_prompt' };
  const state = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
  const prevGroupId = state.prompts[cleanPid]?.groupId || '';
  const cleanGid = String(groupId || '').trim();
  let movedInOrder = false;

  if (!cleanGid) {
    delete state.prompts[cleanPid];
  } else {
    if (!state.groups.some(g => g.id === cleanGid)) {
      return { ok: false, reason: 'group_not_found' };
    }

    // 归入已有成员的目标分组时，同步把该条目在 prompt_order 中挪到目标分组最后一条成员之后，
    // 确保真实发送顺序与所见分组一致，同时兼容区间锚定型 entryGrouping 与柏宝箱位置判定。
    if (syncPromptOrder && cleanGid !== prevGroupId) {
      const bucket = resolveActivePromptOrderBucket(oaiSettings, { promptManager, ensureIfMissing: false });
      if (bucket && Array.isArray(bucket.order) && bucket.order.length > 1) {
        const fromIdx = bucket.order.findIndex(item => item && item.identifier === cleanPid);
        if (fromIdx >= 0) {
          const existingMemberIds = new Set();
          for (const [pid, meta] of Object.entries(state.prompts)) {
            if (pid !== cleanPid && meta?.groupId === cleanGid) {
              existingMemberIds.add(pid);
            }
          }
          if (existingMemberIds.size > 0) {
            const [movedItem] = bucket.order.splice(fromIdx, 1);
            let lastMemberIdx = -1;
            for (let i = 0; i < bucket.order.length; i += 1) {
              if (bucket.order[i] && existingMemberIds.has(bucket.order[i].identifier)) {
                lastMemberIdx = i;
              }
            }
            if (lastMemberIdx >= 0) {
              bucket.order.splice(lastMemberIdx + 1, 0, movedItem);
              movedInOrder = true;
            } else {
              bucket.order.splice(fromIdx, 0, movedItem);
            }
          }
        }
      }
    }

    state.prompts[cleanPid] = { groupId: cleanGid };
  }

  const orderedAfter = readOrderedPromptEntries(oaiSettings, { promptManager }).entries.map(e => e.identifier);
  const groupNameById = new Map(state.groups.map(g => [g.id, g.name]));
  ensureEntryGroupingMirroredOnTarget(oaiSettings, fallbackPreset);
  syncEntryGroupingMembershipOnTarget(oaiSettings, cleanPid, cleanGid, orderedAfter, state.prompts, groupNameById);
  if (fallbackPreset && fallbackPreset !== oaiSettings) {
    syncEntryGroupingMembershipOnTarget(fallbackPreset, cleanPid, cleanGid, orderedAfter, state.prompts, groupNameById);
  }

  const saved = writePresetPromptGroups(oaiSettings, state, { fallbackPreset, promptManager });
  return { ok: true, prevGroupId, nextGroupId: cleanGid, movedInOrder, state: saved };
}

/**
 * 批量将多条提示词条目一键归入指定分组或移出分组：
 * - 严格保持已选条目原本的相对发送顺序；
 * - 移入已有成员的目标分组时，整体紧跟目标分组最后一条成员之后；
 * - 移入空分组（如现场新建的分组）且包含 2 条以上条目时，以首条选中条目为锚点顺次收拢成连续区间，
 *   确保真实发送顺序、可视化分组与柏宝箱 / entryGrouping 格式 100% 一致，且全批只写盘一次。
 */
export function batchAssignPromptsToGroup(
  oaiSettings,
  identifiers = [],
  groupId = '',
  {
    fallbackPreset = null,
    promptManager = cachedHostOpenAiMod?.promptManager ?? null,
    syncPromptOrder = true,
  } = {},
) {
  if (!oaiSettings || typeof oaiSettings !== 'object') {
    return { ok: false, reason: 'invalid_preset', updatedCount: 0, skippedCount: 0, prevGroupIds: [] };
  }
  const rawList = Array.isArray(identifiers) ? identifiers : Array.from(identifiers || []);
  const targetSet = new Set();
  for (const raw of rawList) {
    const clean = String(raw || '').trim();
    if (clean) targetSet.add(clean);
  }
  if (targetSet.size === 0) {
    return { ok: false, reason: 'empty_selection', updatedCount: 0, skippedCount: 0, prevGroupIds: [] };
  }

  const state = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
  const cleanGid = String(groupId || '').trim();
  if (cleanGid && !state.groups.some(g => g.id === cleanGid)) {
    return { ok: false, reason: 'group_not_found', updatedCount: 0, skippedCount: 0, prevGroupIds: [] };
  }

  // 按当前真实发送顺序排列目标条目，确保批量归组不打乱原有相对顺序
  const currentOrdered = readOrderedPromptEntries(oaiSettings, { promptManager }).entries.map(
    e => e.identifier,
  );
  const orderedTargets = [];
  const seenTargets = new Set();
  for (const pid of currentOrdered) {
    if (targetSet.has(pid) && !seenTargets.has(pid)) {
      seenTargets.add(pid);
      orderedTargets.push(pid);
    }
  }
  for (const pid of targetSet) {
    if (!seenTargets.has(pid)) {
      seenTargets.add(pid);
      orderedTargets.push(pid);
    }
  }

  const prevGroupIds = new Set();
  const changedIds = [];
  const toMoveSet = new Set();
  for (const pid of orderedTargets) {
    const prevGid = state.prompts[pid]?.groupId || '';
    if (prevGid && prevGid !== cleanGid) {
      prevGroupIds.add(prevGid);
    }
    if (!cleanGid) {
      if (prevGid) {
        delete state.prompts[pid];
        changedIds.push(pid);
      }
    } else if (prevGid !== cleanGid) {
      toMoveSet.add(pid);
      changedIds.push(pid);
    }
  }

  let movedInOrder = false;
  if (cleanGid && syncPromptOrder && toMoveSet.size > 0) {
    const bucket = resolveActivePromptOrderBucket(oaiSettings, { promptManager, ensureIfMissing: false });
    if (bucket && Array.isArray(bucket.order) && bucket.order.length > 1) {
      const existingMemberIds = new Set();
      for (const [pid, meta] of Object.entries(state.prompts)) {
        if (!toMoveSet.has(pid) && meta?.groupId === cleanGid) {
          existingMemberIds.add(pid);
        }
      }

      if (existingMemberIds.size > 0) {
        // 目标分组已有成员：按原相对顺序抽出所有新入组条目，整体插到最后一条旧成员之后
        const movedItems = [];
        const remaining = [];
        for (const item of bucket.order) {
          if (item && toMoveSet.has(item.identifier)) {
            movedItems.push(item);
          } else {
            remaining.push(item);
          }
        }
        if (movedItems.length > 0) {
          let lastMemberIdx = -1;
          for (let i = 0; i < remaining.length; i += 1) {
            if (remaining[i] && existingMemberIds.has(remaining[i].identifier)) {
              lastMemberIdx = i;
            }
          }
          if (lastMemberIdx >= 0) {
            remaining.splice(lastMemberIdx + 1, 0, ...movedItems);
            bucket.order.splice(0, bucket.order.length, ...remaining);
            movedInOrder = true;
          }
        }
      } else if (toMoveSet.size > 1) {
        // 目标分组为空且一次归入多条：以第一条选中条目位置为锚点，其余选中条目按原顺序紧随其后形成连续块
        const firstIdx = bucket.order.findIndex(item => item && toMoveSet.has(item.identifier));
        if (firstIdx >= 0) {
          const anchorId = bucket.order[firstIdx].identifier;
          const followers = [];
          const remaining = [];
          for (const item of bucket.order) {
            if (item && toMoveSet.has(item.identifier) && item.identifier !== anchorId) {
              followers.push(item);
            } else {
              remaining.push(item);
            }
          }
          const newAnchorIdx = remaining.findIndex(item => item && item.identifier === anchorId);
          if (newAnchorIdx >= 0 && followers.length > 0) {
            remaining.splice(newAnchorIdx + 1, 0, ...followers);
            bucket.order.splice(0, bucket.order.length, ...remaining);
            movedInOrder = true;
          }
        }
      }
    }
  }

  if (cleanGid) {
    for (const pid of toMoveSet) {
      state.prompts[pid] = { groupId: cleanGid };
    }
  }

  if (changedIds.length > 0) {
    const orderedAfter = readOrderedPromptEntries(oaiSettings, { promptManager }).entries.map(
      e => e.identifier,
    );
    const groupNameById = new Map(state.groups.map(g => [g.id, g.name]));
    ensureEntryGroupingMirroredOnTarget(oaiSettings, fallbackPreset);
    for (const pid of changedIds) {
      syncEntryGroupingMembershipOnTarget(
        oaiSettings,
        pid,
        cleanGid,
        orderedAfter,
        state.prompts,
        groupNameById,
      );
      if (fallbackPreset && fallbackPreset !== oaiSettings) {
        syncEntryGroupingMembershipOnTarget(
          fallbackPreset,
          pid,
          cleanGid,
          orderedAfter,
          state.prompts,
          groupNameById,
        );
      }
    }
  }

  const saved = writePresetPromptGroups(oaiSettings, state, { fallbackPreset, promptManager });
  return {
    ok: true,
    updatedCount: changedIds.length,
    skippedCount: orderedTargets.length - changedIds.length,
    nextGroupId: cleanGid,
    prevGroupIds: Array.from(prevGroupIds),
    movedInOrder,
    state: saved,
  };
}

/**
 * 面向拖拽排序的一步落位引擎：
 * - 拖到某条提示词的上方/下方 (`{ kind: 'entry', targetId, position: 'before' | 'after' }`)：
 *   原子更新 `prompt_order` 真实发送位置，并自动继承目标条目的分组归属（如把缝入文风直接拖到「香气·止」上方即可一步入组＋精准落位）；
 * - 拖到某个分组标题栏上 (`{ kind: 'group', groupId }`)：直接归入该分组末尾并对齐发送位置。
 */
export function relocatePromptEntry(
  oaiSettings,
  sourceId,
  targetSpec,
  { fallbackPreset = null, promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const cleanSrc = String(sourceId || '').trim();
  if (!cleanSrc || !oaiSettings || typeof oaiSettings !== 'object' || !targetSpec) {
    return { ok: false, changed: false, reason: 'invalid_args' };
  }

  if (targetSpec.kind === 'group') {
    const targetGid = String(targetSpec.groupId || '').trim();
    if (!targetGid) return { ok: false, changed: false, reason: 'invalid_group' };
    const stateBefore = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
    const prevGid = stateBefore.prompts[cleanSrc]?.groupId || '';
    const res = assignPromptToGroup(oaiSettings, cleanSrc, targetGid, {
      fallbackPreset,
      promptManager,
      syncPromptOrder: true,
    });
    if (!res.ok) return { ok: false, changed: false, reason: res.reason };
    return {
      ok: true,
      changed: Boolean(prevGid !== targetGid || res.movedInOrder),
      prevGroupId: prevGid,
      nextGroupId: targetGid,
      state: res.state,
    };
  }

  const cleanTarget = String(targetSpec.targetId || '').trim();
  const position = targetSpec.position === 'before' ? 'before' : 'after';
  if (!cleanTarget || cleanTarget === cleanSrc) {
    return { ok: false, changed: false, reason: 'same_or_empty_target' };
  }

  const bucket = resolveActivePromptOrderBucket(oaiSettings, { promptManager, ensureIfMissing: true });
  if (!bucket || !Array.isArray(bucket.order) || bucket.order.length <= 1) {
    return { ok: false, changed: false, reason: 'no_bucket' };
  }

  const fromIdx = bucket.order.findIndex(item => item && item.identifier === cleanSrc);
  const rawTargetIdx = bucket.order.findIndex(item => item && item.identifier === cleanTarget);
  if (fromIdx < 0 || rawTargetIdx < 0) {
    return { ok: false, changed: false, reason: 'not_found' };
  }

  const state = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
  const hasGroups = state.groups.length > 0;
  const prevGroupId = hasGroups ? state.prompts[cleanSrc]?.groupId || '' : '';
  const nextGroupId = hasGroups ? state.prompts[cleanTarget]?.groupId || '' : '';

  const [movedItem] = bucket.order.splice(fromIdx, 1);
  const nextTargetIdx = bucket.order.findIndex(item => item && item.identifier === cleanTarget);
  const insertAt = nextTargetIdx >= 0 ? (position === 'before' ? nextTargetIdx : nextTargetIdx + 1) : fromIdx;
  bucket.order.splice(insertAt, 0, movedItem);
  const movedInOrder = insertAt !== fromIdx;

  if (hasGroups) {
    if (nextGroupId) {
      state.prompts[cleanSrc] = { groupId: nextGroupId };
    } else {
      delete state.prompts[cleanSrc];
    }
    const orderedAfter = readOrderedPromptEntries(oaiSettings, { promptManager }).entries.map(e => e.identifier);
    const groupNameById = new Map(state.groups.map(g => [g.id, g.name]));
    ensureEntryGroupingMirroredOnTarget(oaiSettings, fallbackPreset);
    syncEntryGroupingMembershipOnTarget(oaiSettings, cleanSrc, nextGroupId, orderedAfter, state.prompts, groupNameById);
    if (fallbackPreset && fallbackPreset !== oaiSettings) {
      syncEntryGroupingMembershipOnTarget(fallbackPreset, cleanSrc, nextGroupId, orderedAfter, state.prompts, groupNameById);
    }
    writePresetPromptGroups(oaiSettings, state, { fallbackPreset, promptManager });
  }

  return {
    ok: true,
    changed: Boolean(movedInOrder || prevGroupId !== nextGroupId),
    prevGroupId,
    nextGroupId,
  };
}

export function movePresetPromptGroupOrder(
  oaiSettings,
  groupId,
  direction = 'up',
  { fallbackPreset = null, promptManager = cachedHostOpenAiMod?.promptManager ?? null } = {},
) {
  const state = readPresetPromptGroups(oaiSettings, { fallbackPreset, promptManager });
  const idx = state.groups.findIndex(g => g.id === groupId);
  if (idx < 0) return false;
  const nextIdx = direction === 'down' ? idx + 1 : idx - 1;
  if (nextIdx < 0 || nextIdx >= state.groups.length) return false;

  const targetGroup = state.groups[idx];
  const neighborGroup = state.groups[nextIdx];

  // 若两组均含实际提示词成员，同步在 prompt_order 中整体移动目标分组条目，保持显示顺序与发送顺序 100% 一致
  const bucket = resolveActivePromptOrderBucket(oaiSettings, { promptManager, ensureIfMissing: false });
  if (bucket && Array.isArray(bucket.order) && bucket.order.length > 1) {
    const targetIds = new Set();
    const neighborIds = new Set();
    for (const [pid, meta] of Object.entries(state.prompts)) {
      if (meta?.groupId === targetGroup.id) targetIds.add(pid);
      else if (meta?.groupId === neighborGroup.id) neighborIds.add(pid);
    }

    if (targetIds.size > 0 && neighborIds.size > 0) {
      const extracted = [];
      const remaining = [];
      for (const item of bucket.order) {
        if (item && targetIds.has(item.identifier)) {
          extracted.push(item);
        } else {
          remaining.push(item);
        }
      }
      if (extracted.length > 0) {
        let insertAt = -1;
        if (direction === 'down') {
          for (let i = remaining.length - 1; i >= 0; i -= 1) {
            if (remaining[i] && neighborIds.has(remaining[i].identifier)) {
              insertAt = i + 1;
              break;
            }
          }
        } else {
          for (let i = 0; i < remaining.length; i += 1) {
            if (remaining[i] && neighborIds.has(remaining[i].identifier)) {
              insertAt = i;
              break;
            }
          }
        }
        if (insertAt >= 0) {
          remaining.splice(insertAt, 0, ...extracted);
          bucket.order.splice(0, bucket.order.length, ...remaining);
        }
      }
    }
  }

  const [moved] = state.groups.splice(idx, 1);
  state.groups.splice(nextIdx, 0, moved);
  state.groups.forEach((g, i) => {
    g.order = i;
  });
  writePresetPromptGroups(oaiSettings, state, { fallbackPreset, promptManager });
  return true;
}

export function markNativePromptDomDirty() {
  nativePromptDomNeedsRender = true;
}

export function isNativePromptDomDirty() {
  return nativePromptDomNeedsRender;
}

/**
 * 同步宿主原生 `promptManager`（Token 计数缓存清理、原生列表重绘、快捷编辑框 `main`/`nsfw`/`jailbreak`）与 `saveSettingsDebounced`。
 * - `immediateRender: false` 用于高频打字输入，自动合批防抖调用 `pm.render(false)` 避免逐字符重建原生 DOM 与 Sortable；
 * - 兼容 TauriTavern (TT) 原生顶栏面板卸载驻留 (`top-settings-panel-parking`)：若 `#left-nav-panel` 当前未展开或列表尚未挂载，
 *   自动记录脏标记 `nativePromptDomNeedsRender`，待用户打开原生预设面板并还原 DOM 后立即补刷最新内容与开关状态。
 */
export async function syncHostPromptManagerAndSettings({
  getContext,
  promptManager = null,
  openAiModule = null,
  changedPromptId = '',
  immediateRender = true,
  structuralChange = false,
  doc = globalThis.document,
} = {}) {
  const ctx = getContext?.();
  const oai = ctx?.chatCompletionSettings;

  let pm = promptManager;
  if (!pm) {
    const mod = openAiModule || cachedHostOpenAiMod || (await primeHostOpenAiModule({ doc }));
    pm = mod?.promptManager || ctx?.promptManager || null;
  }

  // 若宿主 promptManager 内部持有的 serviceSettings 引用与 ctx.chatCompletionSettings 发生分裂，安全对齐条目、顺序与扩展分组字段
  if (pm?.serviceSettings && oai && pm.serviceSettings !== oai) {
    if (Array.isArray(oai.prompts)) {
      pm.serviceSettings.prompts = oai.prompts;
    }
    if (Array.isArray(oai.prompt_order)) {
      pm.serviceSettings.prompt_order = oai.prompt_order;
    }
    if (oai.extensions && typeof oai.extensions === 'object') {
      pm.serviceSettings.extensions = oai.extensions;
    }
  }

  const leftNavEl = doc?.getElementById?.('left-nav-panel');
  const listEl = doc?.getElementById?.('completion_prompt_manager_list');
  const nativePanelMountedAndOpen = Boolean(
    leftNavEl?.classList?.contains?.('openDrawer') && listEl?.isConnected,
  );
  if (!nativePanelMountedAndOpen) {
    nativePromptDomNeedsRender = true;
  }

  // 1. 立即失效被修改条目的 Token 计数缓存，防止原生 #completion_prompt_manager_list 显示旧 Token 数
  if (pm?.tokenHandler) {
    try {
      const counts = pm.tokenHandler.getCounts?.();
      if (changedPromptId && counts && typeof counts === 'object') {
        counts[changedPromptId] = null;
      } else if (!changedPromptId && typeof pm.tokenHandler.resetCounts === 'function') {
        pm.tokenHandler.resetCounts();
      }
    } catch {
      // ignore
    }
  }

  // 2. 若发生条目新增/删除等结构变更，同步清理原生编辑弹窗缓存与孤儿引用
  if (pm && structuralChange) {
    try {
      pm.sanitizeServiceSettings?.();
      pm.hidePopup?.();
      pm.clearEditForm?.();
    } catch {
      // ignore
    }
  }

  // 3. 若修改了内置三大快捷框对应条目，立即同步原生隐藏 textarea 值（防原生 blur 反写旧内容）
  if (oai?.prompts && (!changedPromptId || ['main', 'nsfw', 'jailbreak'].includes(changedPromptId))) {
    for (const quickId of ['main', 'nsfw', 'jailbreak']) {
      if (changedPromptId && changedPromptId !== quickId) continue;
      const p = oai.prompts.find(item => item?.identifier === quickId);
      if (!p) continue;
      if (typeof pm?.updateQuickEdit === 'function') {
        try {
          pm.updateQuickEdit(quickId, p);
        } catch {
          // ignore
        }
      } else {
        const quickEl = doc?.getElementById?.(`${quickId}_prompt_quick_edit_textarea`);
        if (quickEl && typeof p.content === 'string') {
          quickEl.value = p.content;
        }
      }
    }
  }

  // 4. 同步原生 #completion_prompt_manager_list 列表视图
  // 兼容保护：若检测到柏宝箱（ST-BaiBai-Tools）已通过 __baiBaiToolkitPresetVueListPatched 接管原生列表渲染，
  // 主动调用 pm.render(false) 会唤醒其 syncCurrentPresetPromptGroupStateToPresetExtensionField，
  // 将其开机时私密缓存的旧分组快照反手覆盖回 oai_settings.extensions.baibaiToolkit.presetPromptGroups，
  // 导致用户在伴侣内归入分组的条目在 650ms 后无故掉落至组外并随后续存盘持久化；
  // 故此处跳过主动唤醒 pm.render(false)，仍照常完成 Token 缓存失效、快捷框同步与配置保存。
  const isBaiBaiPatchedRender = isBaiBaiPromptGroupRuntimeActive(pm || undefined);
  if (isBaiBaiPatchedRender) {
    if (hostPmRenderTimer) {
      clearTimeout(hostPmRenderTimer);
      hostPmRenderTimer = 0;
    }
  } else if (pm && typeof pm.render === 'function') {
    if (immediateRender) {
      if (hostPmRenderTimer) {
        clearTimeout(hostPmRenderTimer);
        hostPmRenderTimer = 0;
      }
      try {
        pm.render(false);
        if (nativePanelMountedAndOpen) {
          nativePromptDomNeedsRender = false;
        }
      } catch {
        nativePromptDomNeedsRender = true;
      }
    } else if (!nativePanelMountedAndOpen) {
      // 原生预设抽屉未打开时仅标脏，待用户真正打开原生面板再补渲一次，
      // 避免在伴侣内开关条目时 650ms 后仍在后台无意义拆建几百条隐藏原生 DOM 拖垮 iPad/iOS WKWebView
      if (hostPmRenderTimer) {
        clearTimeout(hostPmRenderTimer);
        hostPmRenderTimer = 0;
      }
      nativePromptDomNeedsRender = true;
    } else {
      if (hostPmRenderTimer) {
        clearTimeout(hostPmRenderTimer);
      }
      hostPmRenderTimer = setTimeout(() => {
        hostPmRenderTimer = 0;
        const curLeftNav = doc?.getElementById?.('left-nav-panel');
        const curList = doc?.getElementById?.('completion_prompt_manager_list');
        if (!curLeftNav?.classList?.contains?.('openDrawer') || !curList?.isConnected) {
          nativePromptDomNeedsRender = true;
          return;
        }
        try {
          pm.render(false);
          nativePromptDomNeedsRender = false;
        } catch {
          nativePromptDomNeedsRender = true;
        }
      }, 650);
    }
  }

  if (typeof ctx?.saveSettingsDebounced === 'function') {
    ctx.saveSettingsDebounced();
  } else if (typeof pm?.saveServiceSettings === 'function') {
    try {
      pm.saveServiceSettings();
    } catch {
      // ignore
    }
  }
}

/**
 * 原生预设面板（#left-nav-panel）展开时调用：
 * 若此前在面板关闭或被 TauriTavern 卸载驻留期间改过预设内容/开关，自动补刷一次原生提示词列表与快捷编辑框，
 * 并顺延 90ms 再补检一次以覆盖 TT 异步还原驻留 DOM 的时序，彻底消除“需切别的预设再切回来才生效”的现象。
 */
export async function flushDeferredNativePromptRender({
  getContext,
  promptManager = null,
  openAiModule = null,
  doc = globalThis.document,
  force = false,
  followUpDelayMs = 90,
} = {}) {
  if (!force && !nativePromptDomNeedsRender) {
    return false;
  }
  await syncHostPromptManagerAndSettings({
    getContext,
    promptManager,
    openAiModule,
    immediateRender: true,
    doc,
  });

  if (deferredNativeRenderTimer) {
    clearTimeout(deferredNativeRenderTimer);
    deferredNativeRenderTimer = 0;
  }
  if (followUpDelayMs > 0) {
    deferredNativeRenderTimer = setTimeout(() => {
      deferredNativeRenderTimer = 0;
      const leftNav = doc?.getElementById?.('left-nav-panel');
      if (leftNav && !leftNav.classList?.contains?.('openDrawer')) {
        return;
      }
      void syncHostPromptManagerAndSettings({
        getContext,
        promptManager,
        openAiModule,
        immediateRender: true,
        doc,
      });
    }, followUpDelayMs);
  }
  return true;
}

// ============================================================================
// 十、第三方「预设分组 (TT-Preset-Groups)」与「嘎嘎资源分组 (SillyTavern-SmartGroups)」无损只读/轻同步兼容层
// 仅在检测到 extensionSettings.tt_preset_groups_v1 或 extensionSettings.smart_resource_groups 存在分组时自动激活，
// 零侵入原始插件数据结构，重命名/删除/星标收藏保持同步。
// ============================================================================

export const TT_PRESET_GROUPS_SLUG = 'tt_preset_groups_v1';
export const SMART_RESOURCE_GROUPS_SLUG = 'smart_resource_groups';

const TT_PG_COLLATOR = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

function normalizeSmartGroupsName(value) {
  return String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function readSmartGroupsBag(ctx) {
  const raw =
    ctx?.extensionSettings?.[SMART_RESOURCE_GROUPS_SLUG] ||
    ctx?.extension_settings?.[SMART_RESOURCE_GROUPS_SLUG] ||
    null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.enabled === false) return null;
  return raw;
}

function readSmartGroupsResource(ctx, resourceKey, itemNames = [], { featureFlag = '' } = {}) {
  const empty = {
    available: false,
    hasGroups: false,
    groups: [],
    favorites: [],
    favoriteSet: new Set(),
    uncategorized: [],
    membershipsByPreset: {},
    source: 'none',
    sourceLabel: '',
    supportsFavorites: false,
  };

  const bag = readSmartGroupsBag(ctx);
  if (!bag) return empty;
  if (featureFlag && bag[featureFlag] === false) return empty;
  const res =
    bag.resources && typeof bag.resources === 'object' && !Array.isArray(bag.resources)
      ? bag.resources[resourceKey]
      : null;
  if (!res || typeof res !== 'object' || Array.isArray(res)) return empty;

  const validNames = [];
  const validSet = new Set();
  for (const name of Array.isArray(itemNames) ? itemNames : []) {
    const clean = typeof name === 'string' ? name.trim() : '';
    if (!clean || validSet.has(clean)) continue;
    validSet.add(clean);
    validNames.push(clean);
  }
  if (validNames.length === 0) return empty;

  const rawGroups = Array.isArray(res.groups) ? res.groups : [];
  const rawGroupMap = new Map();
  const orderedGroupIds = [];
  for (const g of rawGroups) {
    if (!g || typeof g !== 'object') continue;
    const id = typeof g.id === 'string' ? g.id.trim() : '';
    const name = normalizeSmartGroupsName(g.name);
    if (!id || !name || rawGroupMap.has(id)) continue;
    rawGroupMap.set(id, {
      id,
      name,
      type: g.auto ? 'auto' : 'manual',
      anchor: '',
    });
    orderedGroupIds.push(id);
  }
  if (orderedGroupIds.length === 0) return empty;

  const rawAssignments =
    res.assignments && typeof res.assignments === 'object' && !Array.isArray(res.assignments)
      ? res.assignments
      : {};
  const normalizedAssignments = new Map();
  for (const [rawKey, gid] of Object.entries(rawAssignments)) {
    const cleanGid = typeof gid === 'string' ? gid.trim() : '';
    if (!cleanGid || !rawGroupMap.has(cleanGid)) continue;
    const normKey = normalizeSmartGroupsName(rawKey);
    if (normKey && !normalizedAssignments.has(normKey)) {
      normalizedAssignments.set(normKey, cleanGid);
    }
  }

  const membersByGroup = new Map();
  for (const gid of orderedGroupIds) {
    membersByGroup.set(gid, []);
  }
  const membershipsByPreset = {};
  const uncategorized = [];

  for (const itemName of validNames) {
    const directGid = typeof rawAssignments[itemName] === 'string' ? rawAssignments[itemName].trim() : '';
    const gid =
      (directGid && rawGroupMap.has(directGid) ? directGid : '') ||
      normalizedAssignments.get(normalizeSmartGroupsName(itemName)) ||
      '';
    if (gid && membersByGroup.has(gid)) {
      membersByGroup.get(gid).push(itemName);
      membershipsByPreset[itemName] = [gid];
    } else {
      uncategorized.push(itemName);
    }
  }

  const groups = orderedGroupIds
    .map(gid => ({
      ...rawGroupMap.get(gid),
      members: membersByGroup.get(gid) || [],
    }))
    .filter(g => g.members.length > 0);

  if (groups.length === 0) return empty;

  return {
    available: true,
    hasGroups: true,
    groups,
    favorites: [],
    favoriteSet: new Set(),
    uncategorized,
    membershipsByPreset,
    source: 'smartGroups',
    sourceLabel: '嘎嘎资源分组',
    supportsFavorites: false,
  };
}

/**
 * 读取「嘎嘎资源分组 (SillyTavern-SmartGroups)」的 Chat Completion 预设分组（纯读零篡改）。
 */
export function readSmartGroupsPresetState(ctx, presetNames = []) {
  return readSmartGroupsResource(ctx, 'preset:openai', presetNames, {
    featureFlag: 'enhancePresets',
  });
}

/**
 * 读取「嘎嘎资源分组 (SillyTavern-SmartGroups)」的美化 / UI 主题分组（纯读零篡改）。
 */
export function readSmartGroupsThemeGroups(ctx, themeNames = []) {
  return readSmartGroupsResource(ctx, 'themes', themeNames, {
    featureFlag: 'enhanceThemes',
  });
}

/**
 * 统一读取外部预设分组状态：兼容「预设分组 (TT-Preset-Groups)」与「嘎嘎资源分组 (SillyTavern-SmartGroups)」（纯读零篡改）。
 */
export function readTtPresetGroupsState(ctx, presetNames = []) {
  const empty = {
    available: false,
    hasGroups: false,
    groups: [],
    favorites: [],
    favoriteSet: new Set(),
    uncategorized: [],
    membershipsByPreset: {},
    source: 'none',
    sourceLabel: '',
    supportsFavorites: false,
  };

  const srgState = readSmartGroupsPresetState(ctx, presetNames);
  const raw = ctx?.extensionSettings?.[TT_PRESET_GROUPS_SLUG];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return srgState.available ? srgState : empty;
  }

  const validNames = [];
  const validSet = new Set();
  for (const name of Array.isArray(presetNames) ? presetNames : []) {
    const clean = typeof name === 'string' ? name.trim() : '';
    if (!clean || validSet.has(clean)) continue;
    validSet.add(clean);
    validNames.push(clean);
  }

  const rawGroupMap = new Map();
  if (Array.isArray(raw.groups)) {
    for (const g of raw.groups) {
      if (!g || typeof g !== 'object') continue;
      const id = typeof g.id === 'string' ? g.id.trim() : '';
      const name = typeof g.name === 'string' ? g.name.trim() : '';
      if (!id || !name || rawGroupMap.has(id)) continue;
      rawGroupMap.set(id, {
        id,
        name,
        type: g.type === 'auto' ? 'auto' : 'manual',
        anchor: typeof g.anchor === 'string' ? g.anchor : '',
      });
    }
  }

  // 严格沿用 TT-Preset-Groups 的 groupOrder + 中文自然排序兜底
  const orderedGroupIds = [];
  const seenGroupIds = new Set();
  if (Array.isArray(raw.groupOrder)) {
    for (const gid of raw.groupOrder) {
      if (typeof gid === 'string' && rawGroupMap.has(gid) && !seenGroupIds.has(gid)) {
        seenGroupIds.add(gid);
        orderedGroupIds.push(gid);
      }
    }
  }
  const remainingGroups = [...rawGroupMap.values()]
    .filter(g => !seenGroupIds.has(g.id))
    .sort((a, b) => TT_PG_COLLATOR.compare(a.name, b.name));
  for (const g of remainingGroups) {
    orderedGroupIds.push(g.id);
  }

  const membershipsByPreset = {};
  const membersByGroup = new Map();
  for (const gid of orderedGroupIds) {
    membersByGroup.set(gid, []);
  }

  const rawMemberships =
    raw.memberships && typeof raw.memberships === 'object' && !Array.isArray(raw.memberships)
      ? raw.memberships
      : {};

  for (const pName of validNames) {
    const rawIds = Array.isArray(rawMemberships[pName]) ? rawMemberships[pName] : [];
    const validIds = [];
    const seen = new Set();
    for (const gid of rawIds) {
      if (typeof gid === 'string' && rawGroupMap.has(gid) && !seen.has(gid)) {
        seen.add(gid);
        validIds.push(gid);
        membersByGroup.get(gid)?.push(pName);
      }
    }
    if (validIds.length > 0) {
      membershipsByPreset[pName] = validIds;
    }
  }

  const rawPresetOrder =
    raw.presetOrder && typeof raw.presetOrder === 'object' && !Array.isArray(raw.presetOrder)
      ? raw.presetOrder
      : {};
  const freshSet = Array.isArray(raw.newPresets) ? raw.newPresets : [];

  const groups = orderedGroupIds.map(gid => {
    const meta = rawGroupMap.get(gid);
    const rawMembers = membersByGroup.get(gid) || [];
    const memberSet = new Set(rawMembers);
    const savedOrder = Array.isArray(rawPresetOrder[gid]) ? rawPresetOrder[gid] : [];
    const ordered = [];
    const added = new Set();
    for (const name of freshSet) {
      if (memberSet.has(name) && !savedOrder.includes(name) && !added.has(name)) {
        added.add(name);
        ordered.push(name);
      }
    }
    for (const name of savedOrder) {
      if (memberSet.has(name) && !added.has(name)) {
        added.add(name);
        ordered.push(name);
      }
    }
    for (const name of rawMembers) {
      if (!added.has(name)) {
        added.add(name);
        ordered.push(name);
      }
    }
    return {
      ...meta,
      members: ordered,
    };
  });

  const favorites = [];
  const favoriteSet = new Set();
  if (Array.isArray(raw.favorites)) {
    for (const favName of raw.favorites) {
      const clean = typeof favName === 'string' ? favName.trim() : '';
      if (!clean || !validSet.has(clean) || favoriteSet.has(clean)) continue;
      favoriteSet.add(clean);
      favorites.push(clean);
    }
  }

  const uncategorized = validNames.filter(name => !membershipsByPreset[name]?.length);
  const hasGroups = groups.length > 0;
  const available = Boolean(hasGroups || favorites.length > 0);

  if (!available) {
    return srgState.available ? srgState : empty;
  }

  // 若两者同时残留数据，优先采信当前实际挂载在页面中的那一个插件
  if (srgState.available) {
    const doc = globalThis.document;
    const srgMounted = Boolean(
      doc?.getElementById?.('srg-menu-entry') || doc?.getElementById?.('srg-settings'),
    );
    const ttpgMounted = Boolean(
      doc?.getElementById?.('pg-menu-entry') || doc?.getElementById?.('pg-floating'),
    );
    if (srgMounted && !ttpgMounted) {
      return srgState;
    }
  }

  return {
    available,
    hasGroups,
    groups,
    favorites,
    favoriteSet,
    uncategorized,
    membershipsByPreset,
    source: 'ttPresetGroups',
    sourceLabel: '预设分组',
    supportsFavorites: true,
  };
}

/**
 * 双向切换 TT-Preset-Groups 中的预设收藏星标，并触发宿主保存。
 */
export function toggleTtPresetGroupFavorite(ctx, presetName) {
  const clean = typeof presetName === 'string' ? presetName.trim() : '';
  const bag = ctx?.extensionSettings?.[TT_PRESET_GROUPS_SLUG];
  if (!clean || !bag || typeof bag !== 'object') {
    return { ok: false, isFavorite: false };
  }
  const current = Array.isArray(bag.favorites) ? bag.favorites : [];
  const set = new Set(current);
  let isFavorite = false;
  if (set.has(clean)) {
    set.delete(clean);
    isFavorite = false;
  } else {
    set.add(clean);
    isFavorite = true;
  }
  bag.favorites = [...set];
  ctx?.saveSettingsDebounced?.();
  return { ok: true, isFavorite };
}

/**
 * 在伴侣内重命名或删除预设时，顺手同步迁移/清理 TT-Preset-Groups 与「嘎嘎资源分组」的分组归属、收藏与排序，避免断链。
 */
export function syncTtPresetGroupsOnRenameOrDelete(ctx, oldName, newName = '') {
  const from = typeof oldName === 'string' ? oldName.trim() : '';
  const to = typeof newName === 'string' ? newName.trim() : '';
  if (!from) return false;

  let touched = false;
  const bag = ctx?.extensionSettings?.[TT_PRESET_GROUPS_SLUG];
  if (bag && typeof bag === 'object') {
    if (bag.memberships && typeof bag.memberships === 'object' && from in bag.memberships) {
      const ids = bag.memberships[from];
      delete bag.memberships[from];
      if (to) bag.memberships[to] = ids;
      touched = true;
    }

    if (bag.manualOverrides && typeof bag.manualOverrides === 'object' && from in bag.manualOverrides) {
      const val = bag.manualOverrides[from];
      delete bag.manualOverrides[from];
      if (to) bag.manualOverrides[to] = val;
      touched = true;
    }

    for (const arrKey of ['favorites', 'newPresets', 'knownPresets']) {
      if (Array.isArray(bag[arrKey]) && bag[arrKey].includes(from)) {
        const next = [];
        const seen = new Set();
        for (const item of bag[arrKey]) {
          const mapped = item === from ? to : item;
          if (!mapped || seen.has(mapped)) continue;
          seen.add(mapped);
          next.push(mapped);
        }
        bag[arrKey] = next;
        touched = true;
      }
    }

    if (bag.presetOrder && typeof bag.presetOrder === 'object') {
      for (const [gid, arr] of Object.entries(bag.presetOrder)) {
        if (!Array.isArray(arr) || !arr.includes(from)) continue;
        const next = [];
        const seen = new Set();
        for (const item of arr) {
          const mapped = item === from ? to : item;
          if (!mapped || seen.has(mapped)) continue;
          seen.add(mapped);
          next.push(mapped);
        }
        bag.presetOrder[gid] = next;
        touched = true;
      }
    }
  }

  // 同步迁移/清理「嘎嘎资源分组 (SillyTavern-SmartGroups)」中的 Chat Completion 预设归属
  const srgBag =
    ctx?.extensionSettings?.[SMART_RESOURCE_GROUPS_SLUG] ||
    ctx?.extension_settings?.[SMART_RESOURCE_GROUPS_SLUG] ||
    null;
  const srgPresetRes =
    srgBag?.resources && typeof srgBag.resources === 'object'
      ? srgBag.resources['preset:openai']
      : null;
  if (srgPresetRes && typeof srgPresetRes === 'object') {
    const normFrom = normalizeSmartGroupsName(from);
    const normTo = normalizeSmartGroupsName(to);
    for (const mapKey of ['assignments', 'manualAssignments']) {
      const mapObj = srgPresetRes[mapKey];
      if (!mapObj || typeof mapObj !== 'object' || Array.isArray(mapObj)) continue;
      const matchedKey =
        from in mapObj
          ? from
          : normFrom in mapObj
            ? normFrom
            : Object.keys(mapObj).find(k => normalizeSmartGroupsName(k) === normFrom) || '';
      if (matchedKey) {
        const val = mapObj[matchedKey];
        delete mapObj[matchedKey];
        if (normTo) {
          mapObj[normTo] = val;
        }
        touched = true;
      }
    }
    if (touched) {
      srgPresetRes.fingerprint = '';
    }
  }

  if (touched) {
    ctx?.saveSettingsDebounced?.();
  }
  return touched;
}
