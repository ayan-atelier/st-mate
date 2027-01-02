/**
 * ST伴侣 (st-mate) · 「角色档案与清爽世界书一体页」纯数据模型与持久化引擎
 * 职责边界：
 * 1. 角色档案读取（单人角色卡 & 群聊态）、V1 顶层 + V2 data.* 自动双写保存（数组全量替换防残尾/空洞，100% 通过 TavernCardValidator）；
 * 2. 开场白汇总预览、增删改备用开场白，以及「开局第 1 楼一键无损切换开场白」与导出前自动 flush 的 PNG/JSON 角色卡导出；
 * 3. 动态桥接官方 `scripts/world-info.js`（`loadWorldInfo` / `saveWorldInfo(name, cloned, true)`），四源聚合生效世界书（角色主书 / 角色附加书 / 当前聊天书 / 全局开启）；
 * 4. 根治假生效护栏：未启用世界书强预警一键绑定、预设 `worldInfoBefore` / `worldInfoAfter` 槽位双关自检一键修复、绿灯空触发词预警；
 * 5. 人话蓝绿灯切换、中英文逗号关键词解析、条目增删改搜与 300ms 锁死 `{ bookName, dataSnapshot }` 防串书自动落盘队列。
 */

import { hasActiveChatSelection } from '../core/env.js?v=1.0.8';
import { saveExportBlob } from '../core/file-saver.js?v=1.1.40';
import {
  captureCurrentPresetSnapshot,
  estimatePresetTokens,
  getChatBindingKey,
  getEntityBindingKey,
  getHostPresetState,
  primeHostOpenAiModule,
  readOrderedPromptEntries,
  saveHostPreset,
  syncHostPromptManagerAndSettings,
  togglePromptEntryEnabled,
} from './preset-backend.js?v=1.1.32';

export const WORLD_INFO_AUTO_SAVE_MS = 300;
export const CHAR_PROFILE_AUTO_SAVE_MS = 350;

export const WI_POSITION_OPTIONS = Object.freeze([
  { value: 0, key: 'before', label: '角色定义之前', shortLabel: '↑角色前' },
  { value: 1, key: 'after', label: '角色定义之后', shortLabel: '↓角色后' },
  { value: 4, key: 'atDepth', label: '聊天记录深度 @D', shortLabel: '@D 深度' },
  { value: 2, key: 'ANTop', label: '作者注释之前', shortLabel: '↑注释前' },
  { value: 3, key: 'ANBottom', label: '作者注释之后', shortLabel: '↓注释后' },
  { value: 5, key: 'EMTop', label: '示例对话之前', shortLabel: '↑示例前' },
  { value: 6, key: 'EMBottom', label: '示例对话之后', shortLabel: '↓示例后' },
  { value: 7, key: 'outlet', label: 'Outlet 插槽', shortLabel: 'Outlet', advancedOnly: true },
]);

export const WI_DEPTH_ROLE_OPTIONS = Object.freeze([
  { value: 0, label: 'System · 系统指令', shortLabel: 'SYS' },
  { value: 1, label: 'User · 用户口吻', shortLabel: 'USER' },
  { value: 2, label: 'Assistant · AI口吻', shortLabel: 'AI' },
]);

export const WI_SOURCE_LABELS = Object.freeze({
  char_primary: '角色主书',
  char_extra: '角色附加书',
  chat: '当前聊天书',
  chat_bound: '本档绑定',
  persona: '人设绑定书',
  global: '全局开启',
  group_member: '群成员书',
});

const WI_SOURCE_PRIORITY = Object.freeze([
  'char_primary',
  'char_extra',
  'chat',
  'chat_bound',
  'persona',
  'global',
  'group_member',
]);

/**
 * 与 SillyTavern `public/scripts/world-info.js` `newWorldInfoEntryTemplate` 1:1 对齐的完整默认条目骨架，
 * 确保离线/回退模式下新建的条目字段完备、100% 兼容原生世界书编辑器。
 */
export const DEFAULT_WI_ENTRY_TEMPLATE = Object.freeze({
  key: [],
  keysecondary: [],
  comment: '',
  content: '',
  constant: false,
  vectorized: false,
  selective: true,
  selectiveLogic: 0,
  addMemo: true,
  order: 100,
  position: 0,
  disable: false,
  ignoreBudget: false,
  excludeRecursion: false,
  preventRecursion: false,
  matchPersonaDescription: false,
  matchCharacterDescription: false,
  matchCharacterPersonality: false,
  matchCharacterDepthPrompt: false,
  matchScenario: false,
  matchCreatorNotes: false,
  delayUntilRecursion: 0,
  probability: 100,
  useProbability: true,
  depth: 4,
  outletName: '',
  group: '',
  groupOverride: false,
  groupWeight: 100,
  scanDepth: null,
  caseSensitive: null,
  matchWholeWords: null,
  useGroupScoring: null,
  automationId: '',
  role: 0,
  sticky: null,
  cooldown: null,
  delay: null,
  triggers: [],
});

import {
  getCachedHostCoreModule,
  primeHostCoreModule,
  resetCachedHostCoreModule,
} from '../core/host-bridge.js?v=1.1.27';

export { primeHostCoreModule };

let hostWorldInfoModPromise = null;
let cachedHostWorldInfoMod = null;
let hostRegexModPromise = null;
let cachedHostRegexMod = null;

function clampInt(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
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

function resolveRelativeAsset(relPath, doc = globalThis.document) {
  if (!relPath || typeof relPath !== 'string') return '';
  const trimmed = relPath.trim();
  if (!trimmed) return '';
  if (/^(?:https?:|blob:|data:)/i.test(trimmed)) return trimmed;
  const clean = trimmed.replace(/^\/+/, '');
  const base = resolveHostBaseHref(doc);
  if (base) {
    try {
      return new URL(clean, base).href;
    } catch {
      // fall through
    }
  }
  return clean;
}

/**
 * 动态桥接酒馆官方 `scripts/world-info.js` 模块（支持桌面 http(s) 与移动端 Tauri/Capacitor/App 协议，单测可显式注入）。
 */
export async function primeHostWorldInfoModule({
  worldInfoModule = null,
  doc = globalThis.document,
} = {}) {
  if (worldInfoModule !== undefined && worldInfoModule !== null) {
    cachedHostWorldInfoMod = worldInfoModule;
    return cachedHostWorldInfoMod;
  }
  if (cachedHostWorldInfoMod) return cachedHostWorldInfoMod;
  const base = resolveHostBaseHref(doc);
  if (!base) return null;
  hostWorldInfoModPromise ||= import(new URL('scripts/world-info.js', base).href)
    .then(mod => {
      cachedHostWorldInfoMod = mod || null;
      return cachedHostWorldInfoMod;
    })
    .catch(() => {
      hostWorldInfoModPromise = null;
      return null;
    });
  return hostWorldInfoModPromise;
}

export function getCachedHostWorldInfoModule() {
  return cachedHostWorldInfoMod;
}

export function resetCachedHostWorldInfoModule() {
  cachedHostWorldInfoMod = null;
  hostWorldInfoModPromise = null;
  resetCachedHostCoreModule();
  cachedHostRegexMod = null;
  hostRegexModPromise = null;
}

/**
 * 按需动态加载酒馆官方正则引擎 `scripts/extensions/regex/engine.js`（对齐 `script.js` `getFirstMessage` 存盘前 `AI_OUTPUT` 正则处理）。
 */
export async function primeHostRegexModule({
  regexModule = null,
  doc = globalThis.document,
} = {}) {
  if (regexModule !== undefined && regexModule !== null) {
    cachedHostRegexMod = regexModule;
    return cachedHostRegexMod;
  }
  if (cachedHostRegexMod) return cachedHostRegexMod;
  const base = resolveHostBaseHref(doc);
  if (!base) return null;
  hostRegexModPromise ||= import(new URL('scripts/extensions/regex/engine.js', base).href)
    .then(mod => {
      cachedHostRegexMod = mod || null;
      return cachedHostRegexMod;
    })
    .catch(() => {
      hostRegexModPromise = null;
      return null;
    });
  return hostRegexModPromise;
}

/**
 * 精准对齐酒馆 `script.js:1808` (`messageFormatting` 对 `messageId === 0` 的宏展开契约)：
 * 优先调用宿主官方 `ctx.substituteParams(text, undefined, charName)`；
 * 若离线/测试环境未挂载 `substituteParams`，则安全解析常见 `{{user}}` / `<USER>` 与 `{{char}}` / `<BOT>` 宏，确保第 1 楼绝不裸露未解析占位符。
 */
export function substituteOpeningGreetingMacros(rawText, { ctx = null, charName = '' } = {}) {
  const source = String(rawText ?? '');
  if (!source) return '';

  const effectiveCharName = String(charName || ctx?.name2 || '').trim();
  if (typeof ctx?.substituteParams === 'function') {
    try {
      const replaced = ctx.substituteParams(source, undefined, effectiveCharName || undefined);
      if (typeof replaced === 'string') {
        return replaced;
      }
    } catch {
      // fall through to safe fallback macro expansion
    }
  }

  let out = source;
  const userName = typeof ctx?.name1 === 'string' && ctx.name1.trim() ? ctx.name1.trim() : '';
  if (userName) {
    out = out.replace(/\{\{\s*user\s*\}\}|<USER>/gi, () => userName);
  }
  if (effectiveCharName) {
    out = out.replace(/\{\{\s*char\s*\}\}|<BOT>|<CHAR>/gi, () => effectiveCharName);
  }
  return out;
}

export function countUnicodeChars(text) {
  if (typeof text !== 'string' || !text) return 0;
  return Array.from(text).length;
}

/**
 * 提取角色卡在本机的导入时间戳（毫秒）：
 * - 优先读取酒馆服务端 `charStat.ctimeMs` 映射的 `char.date_added`；
 * - 兼容回退 ISO 日期或酒馆 `YYYY-MM-DD @HHh MMm SSs` 形态的 `create_date`。
 */
export function parseCharacterAddedAt(char) {
  if (!char || typeof char !== 'object') return 0;
  const rawAdded = char.date_added;
  if (rawAdded !== undefined && rawAdded !== null && rawAdded !== '') {
    const num = Number(rawAdded);
    if (Number.isFinite(num) && num > 0) {
      return num < 1e11 ? Math.round(num * 1000) : Math.round(num);
    }
    const parsed = Date.parse(String(rawAdded));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }

  const rawCreate = String(char.create_date || char.data?.create_date || '').trim();
  if (!rawCreate) return 0;
  const direct = Date.parse(rawCreate);
  if (Number.isFinite(direct) && direct > 0) return direct;

  const stMatch = rawCreate.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\s*@?\s*(\d{1,2})h\s*(\d{1,2})m(?:\s*(\d{1,2})s)?)?/i,
  );
  if (stMatch) {
    const dt = new Date(
      Number(stMatch[1]),
      Number(stMatch[2]) - 1,
      Number(stMatch[3]),
      Number(stMatch[4] || 0),
      Number(stMatch[5] || 0),
      Number(stMatch[6] || 0),
    );
    const ms = dt.getTime();
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return 0;
}

export function cleanWorldBookName(rawName) {
  if (typeof rawName !== 'string') return '';
  const cleaned = rawName
    .trim()
    .replace(/\.json$/i, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/[.\s]+$/g, '')
    .trim()
    .slice(0, 180);
  if (!cleaned || /^\.+$/.test(cleaned)) return '';
  return cleaned;
}

/**
 * 与 SillyTavern 服务端 `sanitize-filename` 严格对齐的世界书文件名归一化：
 * 服务端在 `/api/worldinfo/get`、`/api/worldinfo/edit` 及角色卡导入落盘时直接删除 `[\\/:*?"<>|]` 与控制字符
 * （而非替换为下划线 `_`），因此含 `<` 等特殊符号的卡名（如 `人偶之家ᯠ.｡◡<„`）在磁盘与 `world_names` 中会成为 `人偶之家ᯠ.｡◡„`。
 */
export function sanitizeHostWorldBookName(rawName) {
  if (typeof rawName !== 'string') return '';
  const cleaned = rawName
    .trim()
    .replace(/\.json$/i, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u0080-\u009f]/g, '')
    .replace(/[.\s]+$/g, '')
    .trim()
    .slice(0, 180);
  if (!cleaned || /^\.+$/.test(cleaned)) return '';
  return cleaned;
}

/**
 * 将角色卡/聊天记录/下拉菜单里的世界书名匹配回酒馆 `world_names` 中的真实磁盘书名（始终返回 `worldNames` 里的原始未裁剪字符串，
 * 防止含首尾空格、全角空格或连续空格的书名因 `.trim()` 丢失后向 `/api/worldinfo/get` 查到 `{ entries: {} }` 空壳）：
 * 依次尝试：精确原串 -> 去首尾空白等价 -> 去 `.json` 等价 -> 服务端 `sanitize-filename` 等价 -> 旧版 `_` 替换等价 -> 忽略大小写/空白折叠等价。
 */
export function matchExistingWorldBookName(rawName, worldNames = []) {
  const raw = typeof rawName === 'string' ? rawName : '';
  const clean = raw.trim();
  if (!clean || !Array.isArray(worldNames) || worldNames.length === 0) return '';

  const rawList = worldNames.filter(item => typeof item === 'string' && item.trim().length > 0);
  if (rawList.length === 0) return '';

  if (rawList.includes(raw)) return raw;

  const trimmedHit = rawList.find(name => name.trim() === clean);
  if (trimmedHit) return trimmedHit;

  const noExt = clean.replace(/\.json$/i, '').trim();
  if (noExt) {
    const noExtHit = rawList.find(
      name => name === noExt || name.trim() === noExt || name.replace(/\.json$/i, '').trim() === noExt,
    );
    if (noExtHit) return noExtHit;
  }

  const hostSanitized = sanitizeHostWorldBookName(clean);
  if (hostSanitized) {
    const exactSanitized = rawList.find(
      name => name === hostSanitized || sanitizeHostWorldBookName(name) === hostSanitized,
    );
    if (exactSanitized) return exactSanitized;
  }

  const underscoreCleaned = cleanWorldBookName(clean);
  if (underscoreCleaned) {
    const exactUnderscore = rawList.find(
      name => name === underscoreCleaned || cleanWorldBookName(name) === underscoreCleaned,
    );
    if (exactUnderscore) return exactUnderscore;
  }

  const lowerTarget = (hostSanitized || noExt || clean).toLowerCase();
  const ciHit = rawList.find(name => {
    const lowerName = name.trim().toLowerCase();
    return (
      lowerName === lowerTarget ||
      sanitizeHostWorldBookName(name).toLowerCase() === lowerTarget
    );
  });
  if (ciHit) return ciHit;

  const collapseWs = str => str.replace(/[\s\u3000\u00a0]+/g, ' ').trim().toLowerCase();
  const collapsedTarget = collapseWs(clean);
  if (collapsedTarget) {
    const wsHit = rawList.find(name => collapseWs(name) === collapsedTarget);
    if (wsHit) return wsHit;
  }

  return '';
}

let inFlightWorldListRefresh = null;

/**
 * 主动刷新宿主 `world_names` 名录（防止刚导入的新角色卡在未打开过原生世界书面板时内存名录滞后）。
 */
export async function refreshHostWorldInfoList({
  getContext,
  worldInfoModule = null,
  doc = globalThis.document,
} = {}) {
  if (inFlightWorldListRefresh) {
    return inFlightWorldListRefresh;
  }
  const run = (async () => {
    const ctx = getContext?.();
    const wiMod =
      worldInfoModule || cachedHostWorldInfoMod || (await primeHostWorldInfoModule({ doc }));
    const updateListFn =
      typeof wiMod?.updateWorldInfoList === 'function'
        ? wiMod.updateWorldInfoList.bind(wiMod)
        : typeof ctx?.updateWorldInfoList === 'function'
          ? ctx.updateWorldInfoList.bind(ctx)
          : null;
    if (!updateListFn) return false;
    try {
      await updateListFn();
      return true;
    } catch {
      return false;
    }
  })();

  inFlightWorldListRefresh = run;
  try {
    return await run;
  } finally {
    if (inFlightWorldListRefresh === run) {
      inFlightWorldListRefresh = null;
    }
  }
}

export function sanitizeExportFileStem(rawName, fallback = 'character') {
  const cleaned = String(rawName ?? '')
    .trim()
    .replace(/\.(?:png|webp|jpg|jpeg|json|charx)$/i, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/[.\s]+$/g, '')
    .trim()
    .slice(0, 140);
  if (!cleaned || /^\.+$/.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

// ============================================================================
// 一、角色档案读取、V1+V2 一致性双写保存、开场白管理与第 1 楼无损替换、PNG/JSON 导出
// ============================================================================

/**
 * 判断当前对话是否满足「开局第 1 楼直接替换开场白」的安全条件：
 * 仅单人角色对话且 `ctx.chat.length === 1 && !ctx.chat[0]?.is_user` 时返回 `allowed: true`。
 */
export function canReplaceOpeningGreetingInChat(ctx) {
  if (!ctx || !hasActiveChatSelection(ctx)) {
    return { allowed: false, reason: 'no_active_chat', hint: '当前未打开对话' };
  }
  if (ctx.groupId !== undefined && ctx.groupId !== null && String(ctx.groupId).trim() !== '') {
    return { allowed: false, reason: 'group_chat', hint: '群聊模式不支持单卡第1楼替换' };
  }
  if (!Array.isArray(ctx.chat) || ctx.chat.length === 0) {
    return { allowed: false, reason: 'empty_chat', hint: '当前对话尚无开局第1楼消息' };
  }
  if (ctx.chat.length > 1) {
    return {
      allowed: false,
      reason: 'beyond_first_floor',
      hint: '已进入后续对话（仅开局第1楼可直接替换）',
    };
  }
  if (ctx.chat[0]?.is_user) {
    return {
      allowed: false,
      reason: 'user_first_floor',
      hint: '第1楼为用户消息（仅角色开场楼层可替换）',
    };
  }
  return {
    allowed: true,
    reason: 'ok',
    hint: '当前处于开局第1楼，可一键无损切换开场白',
  };
}

function buildCharPortraitUrls(avatarFile, ctx, doc = globalThis.document) {
  const cleanAvatar = typeof avatarFile === 'string' ? avatarFile.trim() : '';
  if (!cleanAvatar) {
    const fallback = resolveRelativeAsset('img/ai4.png', doc);
    return { thumbUrl: fallback, portraitUrl: fallback };
  }
  const encoded = `characters/${encodeURIComponent(cleanAvatar)}`;
  const portraitUrl = resolveRelativeAsset(encoded, doc);
  let thumbUrl = portraitUrl;
  if (typeof ctx?.getThumbnailUrl === 'function') {
    try {
      thumbUrl = ctx.getThumbnailUrl('avatar', cleanAvatar) || portraitUrl;
    } catch {
      thumbUrl = portraitUrl;
    }
  }
  return { thumbUrl, portraitUrl };
}

/**
 * 读取当前活跃聊天实体的完整档案（支持单人角色卡详情与群聊成员速览）。
 */
export function readActiveCharacterProfile(ctx, { doc = globalThis.document } = {}) {
  if (!hasActiveChatSelection(ctx)) {
    return {
      active: false,
      kind: 'none',
      entityKey: '',
      name: '',
      thumbUrl: '',
      portraitUrl: '',
    };
  }

  const entityKey = getEntityBindingKey(ctx);

  // 1. 群聊模式：返回群头像、群名称、群专属绑定键与成员速览
  if (ctx.groupId !== undefined && ctx.groupId !== null && String(ctx.groupId).trim() !== '') {
    const groupId = String(ctx.groupId).trim();
    const group = (Array.isArray(ctx.groups) ? ctx.groups : []).find(
      g => g && String(g.id) === groupId,
    );
    const avatarUrl = group?.avatar_url
      ? resolveRelativeAsset(String(group.avatar_url), doc)
      : resolveRelativeAsset('img/five.png', doc);
    const rawMembers = Array.isArray(group?.members) ? group.members : [];
    const disabledSet = new Set(Array.isArray(group?.disabled_members) ? group.disabled_members : []);
    const characters = Array.isArray(ctx.characters) ? ctx.characters : [];

    const members = rawMembers.map(avatar => {
      const ch = characters.find(item => item && item.avatar === avatar) || null;
      const urls = buildCharPortraitUrls(avatar, ctx, doc);
      return {
        avatar: String(avatar || ''),
        name: String(ch?.name || String(avatar || '').replace(/\.[^/.]+$/, '') || '成员'),
        thumbUrl: urls.thumbUrl,
        primaryWorld: String(ch?.data?.extensions?.world || '').trim(),
        disabled: disabledSet.has(avatar),
      };
    });

    const groupTags = readEntityTagState(ctx, groupId).assigned.map(t => t.name);

    return {
      active: true,
      kind: 'group',
      groupId,
      entityKey,
      name: String(group?.name || '群聊'),
      thumbUrl: avatarUrl,
      portraitUrl: avatarUrl,
      tags: groupTags,
      members,
      canExport: false,
      canReplaceFirstFloor: false,
      firstFloorHint: '群聊模式不支持单卡第1楼替换',
    };
  }

  // 2. 单人角色卡模式
  const chid = ctx.characterId;
  const char = ctx.characters?.[chid];
  if (!char || typeof char !== 'object') {
    return {
      active: false,
      kind: 'none',
      entityKey: '',
      name: '',
      thumbUrl: '',
      portraitUrl: '',
    };
  }

  const avatar = typeof char.avatar === 'string' ? char.avatar.trim() : '';
  const { thumbUrl, portraitUrl } = buildCharPortraitUrls(avatar, ctx, doc);
  const data = char.data && typeof char.data === 'object' ? char.data : {};

  const name = String(char.name ?? data.name ?? ctx.name2 ?? '角色');
  const description = String(char.description ?? data.description ?? '');
  const personality = String(char.personality ?? data.personality ?? '');
  const scenario = String(char.scenario ?? data.scenario ?? '');
  const firstMes = String(char.first_mes ?? data.first_mes ?? '');
  const mesExample = String(char.mes_example ?? data.mes_example ?? '');
  const creatorNotes = String(data.creator_notes ?? char.creatorcomment ?? '');
  const systemPrompt = String(data.system_prompt ?? '');
  const postHistoryInstructions = String(data.post_history_instructions ?? '');
  const alternateGreetings = Array.isArray(data.alternate_greetings)
    ? data.alternate_greetings.map(item => String(item ?? ''))
    : [];
  const primaryWorld = String(data.extensions?.world ?? '').trim();

  // 读取角色卡标签：优先走酒馆标签管理库 (ctx.tags / ctx.tagMap)，离线或最小测试环境回退卡片内嵌 tags
  const rawTagList = Array.isArray(ctx?.tags)
    ? ctx.tags
    : Array.isArray(ctx?.powerUserSettings?.tags)
      ? ctx.powerUserSettings.tags
      : [];
  const rawTagMap =
    ctx?.tagMap && typeof ctx.tagMap === 'object'
      ? ctx.tagMap
      : ctx?.powerUserSettings?.tag_map && typeof ctx.powerUserSettings.tag_map === 'object'
        ? ctx.powerUserSettings.tag_map
        : null;
  let resolvedTags = [];
  if (rawTagMap && avatar && Array.isArray(rawTagMap[avatar])) {
    const tagById = new Map(rawTagList.map(t => [String(t?.id ?? ''), String(t?.name ?? '').trim()]));
    resolvedTags = rawTagMap[avatar].map(id => tagById.get(String(id)) || '').filter(Boolean);
  } else if (!rawTagMap) {
    const fallbackTags = Array.isArray(char.tags)
      ? char.tags
      : Array.isArray(data.tags)
        ? data.tags
        : [];
    resolvedTags = fallbackTags.map(t => String(t ?? '').trim()).filter(Boolean);
  }
  const tags = [...new Set(resolvedTags)];

  const greetings = [
    {
      index: 0,
      isPrimary: true,
      altIndex: -1,
      label: '#1 主开场白',
      shortLabel: '#1 主',
      content: firstMes,
    },
    ...alternateGreetings.map((txt, idx) => ({
      index: idx + 1,
      isPrimary: false,
      altIndex: idx,
      label: `#${idx + 2} 备用开场白`,
      shortLabel: `#${idx + 2}`,
      content: txt,
    })),
  ];

  const firstFloorCheck = canReplaceOpeningGreetingInChat(ctx);
  let activeFirstFloorIndex = -1;
  if (firstFloorCheck.allowed) {
    const msg0 = ctx.chat[0] || {};
    const currentMes = String(msg0.mes ?? '');
    const persistRegexFn =
      typeof ctx?.getRegexedString === 'function'
        ? ctx.getRegexedString.bind(ctx)
        : typeof cachedHostRegexMod?.getRegexedString === 'function'
          ? cachedHostRegexMod.getRegexedString.bind(cachedHostRegexMod)
          : null;
    const aiPlacement = Number.isInteger(cachedHostRegexMod?.regex_placement?.AI_OUTPUT)
      ? cachedHostRegexMod.regex_placement.AI_OUTPUT
      : 2;
    const toFloorMesCandidate = rawGreeting => {
      let step = String(rawGreeting ?? '');
      if (persistRegexFn) {
        try {
          step = String(persistRegexFn(step, aiPlacement) ?? step);
        } catch {
          // ignore regex error
        }
      }
      return substituteOpeningGreetingMacros(step, {
        ctx,
        charName: msg0.name || name,
      });
    };

    const matchedIndices = [];
    for (const g of greetings) {
      if (g.content === currentMes || toFloorMesCandidate(g.content) === currentMes) {
        matchedIndices.push(g.index);
      }
    }

    const rawSwipeId = Number(msg0.swipe_id);
    const hasShiftedEmptyFirst = greetings.length > 1 && !String(greetings[0]?.content ?? '').trim();
    const mappedIndexFromSwipe = Number.isInteger(rawSwipeId) && rawSwipeId >= 0
      ? hasShiftedEmptyFirst
        ? rawSwipeId + 1
        : rawSwipeId
      : -1;

    if (matchedIndices.length === 1) {
      activeFirstFloorIndex = matchedIndices[0];
    } else if (matchedIndices.length > 1 && matchedIndices.includes(mappedIndexFromSwipe)) {
      activeFirstFloorIndex = mappedIndexFromSwipe;
    } else if (matchedIndices.length > 0) {
      activeFirstFloorIndex = matchedIndices[0];
    } else if (
      mappedIndexFromSwipe >= 0 &&
      mappedIndexFromSwipe < greetings.length &&
      Array.isArray(msg0.swipes) &&
      msg0.swipes.length > 0
    ) {
      activeFirstFloorIndex = mappedIndexFromSwipe;
    }
  }

  return {
    active: true,
    kind: 'char',
    chid,
    avatar,
    entityKey,
    name,
    thumbUrl,
    portraitUrl,
    description,
    descriptionCharCount: countUnicodeChars(description),
    personality,
    scenario,
    firstMes,
    mesExample,
    creatorNotes,
    systemPrompt,
    postHistoryInstructions,
    alternateGreetings,
    greetings,
    primaryWorld,
    tags,
    addedAt: parseCharacterAddedAt(char),
    canExport: Boolean(avatar),
    canReplaceFirstFloor: firstFloorCheck.allowed,
    firstFloorReason: firstFloorCheck.reason,
    firstFloorHint: firstFloorCheck.hint,
    activeFirstFloorIndex,
  };
}

/**
 * 构造发往 `POST /api/characters/merge-attributes` 的 V1 + V2 一致性合并请求体（纯函数）。
 * 核对结论（对应 `D:\ST\SillyTavern\src\util.js:504` 与 `src/endpoints/characters.js:1292`）：
 * - 酒馆 `deepMerge` 中 `isObject(item)` 对 `Array` 返回 `false`，因此传入 `alternate_greetings: [...]` 会对原数组执行原子全量覆盖，
 *   缩短或清空备用开场白时不会残留旧末尾元素，也不会像数组下标 `__@@UNSET@@__` 那样产生稀疏 `null` 破坏 `TavernCardValidator` 校验！
 * - `data.extensions` 为纯对象，`deepMerge` 会保留该角色原有的 `depth_prompt`、`talkativeness` 等其余扩展字段，仅精准更新 `world`。
 */
export function buildCharacterMergePayload(char, patch = {}) {
  const srcChar = char && typeof char === 'object' ? char : {};
  if (srcChar.shallow === true) {
    throw new Error('角色卡尚处于懒加载摘要态 (shallow)，已拦截保存以防覆盖设定');
  }
  const srcData = srcChar.data && typeof srcChar.data === 'object' ? srcChar.data : {};
  const avatar = String(patch.avatar ?? srcChar.avatar ?? '').trim();
  if (!avatar) {
    throw new Error('缺少角色卡文件名 (avatar)，无法保存角色属性');
  }

  const fallbackName = String(srcChar.name ?? srcData.name ?? 'Character').trim() || 'Character';
  let name = fallbackName;
  if (patch.name !== undefined) {
    const candidate = String(patch.name).trim();
    name = candidate && candidate !== '.' ? candidate : fallbackName;
  }

  const pickStr = (patchCamel, patchSnake, curV1, curV2 = '') => {
    if (patch[patchCamel] !== undefined) return String(patch[patchCamel] ?? '');
    if (patchSnake && patch[patchSnake] !== undefined) return String(patch[patchSnake] ?? '');
    if (curV1 !== undefined && curV1 !== null) return String(curV1);
    return String(curV2 ?? '');
  };

  const description = pickStr('description', null, srcChar.description, srcData.description);
  const personality = pickStr('personality', null, srcChar.personality, srcData.personality);
  const scenario = pickStr('scenario', null, srcChar.scenario, srcData.scenario);
  const first_mes = pickStr('firstMes', 'first_mes', srcChar.first_mes, srcData.first_mes);
  const mes_example = pickStr('mesExample', 'mes_example', srcChar.mes_example, srcData.mes_example);
  const creator_notes = pickStr(
    'creatorNotes',
    'creator_notes',
    srcData.creator_notes,
    srcChar.creatorcomment,
  );
  const system_prompt = pickStr('systemPrompt', 'system_prompt', srcData.system_prompt, '');
  const post_history_instructions = pickStr(
    'postHistoryInstructions',
    'post_history_instructions',
    srcData.post_history_instructions,
    '',
  );

  const rawAlt =
    patch.alternateGreetings !== undefined
      ? patch.alternateGreetings
      : patch.alternate_greetings !== undefined
        ? patch.alternate_greetings
        : srcData.alternate_greetings;
  const alternate_greetings = Array.isArray(rawAlt) ? rawAlt.map(item => String(item ?? '')) : [];

  const world =
    patch.world !== undefined
      ? String(patch.world || '').trim()
      : patch.primaryWorld !== undefined
        ? String(patch.primaryWorld || '').trim()
        : String(srcData.extensions?.world ?? '').trim();

  return {
    avatar,
    name,
    description,
    personality,
    scenario,
    first_mes,
    mes_example,
    creatorcomment: creator_notes,
    data: {
      name,
      description,
      personality,
      scenario,
      first_mes,
      mes_example,
      creator_notes,
      system_prompt,
      post_history_instructions,
      alternate_greetings,
      extensions: {
        world,
      },
    },
  };
}

function syncNativeCharacterFormDom(payload, doc = globalThis.document) {
  if (!doc || typeof doc.getElementById !== 'function') return;
  const avatarPole = doc.getElementById('avatar_url_pole');
  if (avatarPole && avatarPole.value && avatarPole.value !== payload.avatar) {
    return;
  }

  const fieldPairs = [
    ['character_name_pole', payload.name],
    ['description_textarea', payload.description],
    ['personality_textarea', payload.personality],
    ['scenario_pole', payload.scenario],
    ['firstmessage_textarea', payload.first_mes],
    ['mes_example_textarea', payload.mes_example],
    ['creator_notes_textarea', payload.data.creator_notes],
    ['system_prompt_textarea', payload.data.system_prompt],
    ['post_history_instructions_textarea', payload.data.post_history_instructions],
    ['character_world', payload.data.extensions.world],
  ];

  for (const [elId, val] of fieldPairs) {
    const input = doc.getElementById(elId);
    if (input && input.value !== val) {
      input.value = val;
    }
  }

  const headerH3 = doc.getElementById('character_popup-button-h3');
  if (headerH3 && headerH3.textContent !== payload.name) {
    headerH3.textContent = payload.name;
  }
}

/**
 * 无感补全 `lazyLoadCharacters: true` 下的懒加载摘要态角色卡（`character.shallow === true`）：
 * - 优先调用宿主原生 `unshallowCharacter(String(chid))`；
 * - 若处于离线/独立上下文且仍为 `shallow === true`，自动请求 `POST /api/characters/get` 原地合并完整字段并清除 `shallow` 标记。
 */
export async function ensureCharacterUnshallowed({
  getContext,
  chid = null,
  avatar = '',
  fetchImpl = globalThis.fetch,
  doc = globalThis.document,
  force = false,
} = {}) {
  const ctx = getContext?.();
  const characters = Array.isArray(ctx?.characters) ? ctx.characters : [];
  let targetChid = chid !== null && chid !== undefined ? chid : ctx?.characterId;
  let char = targetChid !== undefined && targetChid !== null ? characters[targetChid] : null;

  if ((!char || (avatar && char.avatar !== avatar)) && avatar) {
    const foundIdx = characters.findIndex(item => item && item.avatar === avatar);
    if (foundIdx >= 0) {
      targetChid = foundIdx;
      char = characters[foundIdx];
    }
  }

  if (!char || typeof char !== 'object' || (!force && char.shallow !== true)) {
    return char || null;
  }

  // 1. 非强制刷新且处于 shallow 态时，优先尝试宿主 unshallowCharacter 接口
  if (!force) {
    if (typeof ctx?.unshallowCharacter === 'function' && targetChid !== undefined && targetChid !== null) {
      try {
        await ctx.unshallowCharacter(String(targetChid));
      } catch {
        // fall through to API fallback
      }
    } else {
      const base = doc?.baseURI || globalThis.location?.href || '';
      if (/^(?:https?|tauri|capacitor|app):\/\//i.test(base) && targetChid !== undefined && targetChid !== null) {
        try {
          const scriptMod = await import(new URL('script.js', base).href);
          if (typeof scriptMod?.unshallowCharacter === 'function') {
            await scriptMod.unshallowCharacter(String(targetChid));
          }
        } catch {
          // fall through to API fallback
        }
      }
    }

    char = targetChid !== undefined && targetChid !== null ? characters[targetChid] : char;
    if (!char || char.shallow !== true) {
      return char || null;
    }
  }

  // 2. 兜底（或 force=true 强制绕过旧缓存）直连 /api/characters/get 拉取磁盘最新完整卡片数据
  const targetAvatar = String(char.avatar || avatar || '').trim();
  if (targetAvatar && typeof fetchImpl === 'function') {
    const headers =
      typeof ctx?.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };
    try {
      const res = await fetchImpl(resolveEndpointHref('api/characters/get', doc), {
        method: 'POST',
        headers,
        body: JSON.stringify({ avatar_url: targetAvatar }),
        cache: 'no-store',
      });
      if (res?.ok) {
        const fullCard = await res.json().catch(() => null);
        if (
          fullCard &&
          typeof fullCard === 'object' &&
          (fullCard.data || fullCard.name || fullCard.avatar)
        ) {
          Object.assign(char, fullCard);
          delete char.shallow;
        }
      }
    } catch {
      // 忽略网络兜底失败，保留当前内存中已有字段
    }
  }

  return char;
}

/**
 * 将角色属性补丁提交至 `/api/characters/merge-attributes` 落盘，并同步更新宿主内存 `ctx.characters[chid]`、原生表单与 `CHARACTER_EDITED` 事件。
 */
export async function saveCharacterProfilePatch(
  patch = {},
  {
    getContext,
    chid = null,
    avatar = '',
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
  } = {},
) {
  await ensureCharacterUnshallowed({ getContext, chid, avatar, fetchImpl, doc });
  const ctx = getContext?.();
  const characters = Array.isArray(ctx?.characters) ? ctx.characters : [];
  let targetChid = chid !== null && chid !== undefined ? chid : ctx?.characterId;
  let char = targetChid !== undefined && targetChid !== null ? characters[targetChid] : null;

  if ((!char || (avatar && char.avatar !== avatar)) && avatar) {
    const foundIdx = characters.findIndex(item => item && item.avatar === avatar);
    if (foundIdx >= 0) {
      targetChid = foundIdx;
      char = characters[foundIdx];
    }
  }

  if (!char || typeof char !== 'object') {
    throw new Error('未找到目标角色卡数据，无法保存修改');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('当前环境缺少 fetch 接口，无法保存角色修改');
  }

  const payload = buildCharacterMergePayload(char, patch);
  const headers =
    typeof ctx?.getRequestHeaders === 'function'
      ? ctx.getRequestHeaders()
      : { 'Content-Type': 'application/json' };

  const res = await fetchImpl(resolveEndpointHref('api/characters/merge-attributes', doc), {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  if (!res?.ok) {
    let errDetail = '';
    try {
      const errJson = await res.json();
      errDetail = errJson?.error || errJson?.message || '';
    } catch {
      // ignore
    }
    throw new Error(
      `角色保存失败${errDetail ? `：${errDetail}` : ` (HTTP ${res?.status || 'ERR'})`}`,
    );
  }

  // 同步宿主内存角色对象（同时对齐 V1 顶层与 V2 data.*，保留 data.extensions 其余键）
  char.name = payload.name;
  char.description = payload.description;
  char.personality = payload.personality;
  char.scenario = payload.scenario;
  char.first_mes = payload.first_mes;
  char.mes_example = payload.mes_example;
  char.creatorcomment = payload.creatorcomment;
  if (!char.data || typeof char.data !== 'object') {
    char.data = {};
  }
  char.data.name = payload.data.name;
  char.data.description = payload.data.description;
  char.data.personality = payload.data.personality;
  char.data.scenario = payload.data.scenario;
  char.data.first_mes = payload.data.first_mes;
  char.data.mes_example = payload.data.mes_example;
  char.data.creator_notes = payload.data.creator_notes;
  char.data.system_prompt = payload.data.system_prompt;
  char.data.post_history_instructions = payload.data.post_history_instructions;
  char.data.alternate_greetings = [...payload.data.alternate_greetings];
  char.data.extensions = {
    ...(char.data.extensions && typeof char.data.extensions === 'object' ? char.data.extensions : {}),
    world: payload.data.extensions.world,
  };

  if (String(ctx?.characterId) === String(targetChid)) {
    try {
      ctx.name2 = payload.name;
    } catch {
      // ctx.name2 may be getter-only on host context
    }
    syncNativeCharacterFormDom(payload, doc);
  }

  const types = ctx?.eventTypes || ctx?.event_types;
  if (types?.CHARACTER_EDITED && typeof ctx?.eventSource?.emit === 'function') {
    try {
      await ctx.eventSource.emit(types.CHARACTER_EDITED, { id: targetChid, character: char });
    } catch {
      // ignore listener errors
    }
  }

  ctx?.saveSettingsDebounced?.();

  return {
    ok: true,
    chid: targetChid,
    avatar: payload.avatar,
    payload,
    character: char,
  };
}

/**
 * 角色档案编辑防串卡防抖保存器：
 * - 锁死修改时刻的 `{ chid, avatar }` 与累计 `patch`；
 * - 若切卡或导出前调用 `await flush()`，100% 保证草稿先落盘到对应角色 PNG，绝不串写或漏存！
 */
export function createCharacterProfileAutoSaver({
  debounceMs = CHAR_PROFILE_AUTO_SAVE_MS,
  persistPatch,
  onStateChange = null,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = id => clearTimeout(id),
} = {}) {
  let timerId = 0;
  let pendingRecord = null;
  let inFlightChain = Promise.resolve(true);
  let activeSavingCount = 0;

  function cancelTimer() {
    if (timerId) {
      clearTimer(timerId);
      timerId = 0;
    }
  }

  function enqueuePersist(record) {
    if (!record?.avatar || !record.patch) return inFlightChain;

    activeSavingCount += 1;
    onStateChange?.({
      tone: 'saving',
      text: '保存中…',
      saving: true,
      avatar: record.avatar,
    });

    const task = inFlightChain
      .catch(() => {})
      .then(async () => {
        try {
          await persistPatch(record);
          if (!pendingRecord && activeSavingCount <= 1) {
            onStateChange?.({
              tone: 'ok',
              text: '已保存',
              saving: false,
              avatar: record.avatar,
            });
          }
          return true;
        } catch (err) {
          onStateChange?.({
            tone: 'err',
            text: err?.message || '角色档案保存失败',
            saving: false,
            avatar: record.avatar,
            error: err,
          });
          return false;
        } finally {
          activeSavingCount = Math.max(0, activeSavingCount - 1);
        }
      });

    inFlightChain = task;
    return task;
  }

  function schedule({ chid = null, avatar = '', patch = {} } = {}) {
    const cleanAvatar = String(avatar || '').trim();
    if (!cleanAvatar || !patch || typeof patch !== 'object') {
      return false;
    }

    if (pendingRecord && pendingRecord.avatar !== cleanAvatar) {
      const previous = pendingRecord;
      pendingRecord = null;
      cancelTimer();
      void enqueuePersist(previous);
    }

    const mergedPatch = {
      ...(pendingRecord?.patch || {}),
      ...structuredClone(patch),
    };

    pendingRecord = {
      chid,
      avatar: cleanAvatar,
      patch: mergedPatch,
    };

    onStateChange?.({
      tone: 'warn',
      text: '待自动保存…',
      saving: activeSavingCount > 0,
      avatar: cleanAvatar,
    });

    cancelTimer();
    timerId = setTimer(() => {
      timerId = 0;
      if (!pendingRecord) return;
      const toSave = pendingRecord;
      pendingRecord = null;
      void enqueuePersist(toSave);
    }, debounceMs);

    return true;
  }

  async function flush() {
    cancelTimer();
    if (pendingRecord) {
      const toSave = pendingRecord;
      pendingRecord = null;
      await enqueuePersist(toSave);
    } else {
      await inFlightChain.catch(() => false);
    }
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
    getPendingAvatar: () => pendingRecord?.avatar || '',
  };
}

/**
 * 纯函数：生成修改某条开场白（`#1 主开场白` 或 `#2..#N 备用开场白`）后的角色属性补丁。
 */
export function buildGreetingEditPatch(profileOrChar, greetingIndex, nextText) {
  const text = String(nextText ?? '');
  const idx = Number(greetingIndex);
  const curAlts = Array.isArray(profileOrChar?.alternateGreetings)
    ? [...profileOrChar.alternateGreetings]
    : Array.isArray(profileOrChar?.data?.alternate_greetings)
      ? profileOrChar.data.alternate_greetings.map(x => String(x ?? ''))
      : [];

  if (!Number.isInteger(idx) || idx <= 0) {
    return { firstMes: text };
  }

  const altIdx = idx - 1;
  while (curAlts.length <= altIdx) {
    curAlts.push('');
  }
  curAlts[altIdx] = text;
  return { alternateGreetings: curAlts };
}

/**
 * 纯函数：新增一条备用开场白，返回补丁与新开场白序号 (`greetingIndex`)。
 */
export function buildAddAlternateGreetingPatch(profileOrChar, initialText = '') {
  const curAlts = Array.isArray(profileOrChar?.alternateGreetings)
    ? [...profileOrChar.alternateGreetings]
    : Array.isArray(profileOrChar?.data?.alternate_greetings)
      ? profileOrChar.data.alternate_greetings.map(x => String(x ?? ''))
      : [];
  const nextAlts = [...curAlts, String(initialText ?? '')];
  return {
    patch: { alternateGreetings: nextAlts },
    newGreetingIndex: nextAlts.length, // 0 为主开场白，备用最后一个对应 nextAlts.length
  };
}

/**
 * 纯函数：删除指定序号的备用开场白（禁止删除 `index === 0` 的主开场白）。
 */
export function buildDeleteAlternateGreetingPatch(profileOrChar, greetingIndex) {
  const idx = Number(greetingIndex);
  if (!Number.isInteger(idx) || idx <= 0) {
    return { ok: false, reason: 'primary_protected' };
  }
  const curAlts = Array.isArray(profileOrChar?.alternateGreetings)
    ? [...profileOrChar.alternateGreetings]
    : Array.isArray(profileOrChar?.data?.alternate_greetings)
      ? profileOrChar.data.alternate_greetings.map(x => String(x ?? ''))
      : [];
  const altIdx = idx - 1;
  if (altIdx < 0 || altIdx >= curAlts.length) {
    return { ok: false, reason: 'out_of_range' };
  }
  const nextAlts = curAlts.filter((_, i) => i !== altIdx);
  const nextGreetingIndex = Math.min(idx, nextAlts.length);
  return {
    ok: true,
    patch: { alternateGreetings: nextAlts },
    nextGreetingIndex,
  };
}

/**
 * 【开局一键换开场白】：在单人对话开局第 1 楼（`chat.length === 1 && !chat[0].is_user`）安全替换 `chat[0]` 的正文与 `swipes`，
 * 严格对齐酒馆 `public/script.js` 的 `getFirstMessage`（持久化级 `AI_OUTPUT` 正则，保护 `isMarkdown: true` 美化脚本）
 * 与 `messageFormatting`（第 0 楼 `substituteParams` 展开 `{{user}}` / `{{char}}` 并回写 `chat[0].mes`），无需删档重开聊天！
 */
export async function applyGreetingToFirstChatFloor(
  greetingIndex,
  {
    getContext,
    greetingTextOverride = null,
    coreModule = null,
    regexModule = null,
    doc = globalThis.document,
  } = {},
) {
  const ctx = getContext?.();
  const check = canReplaceOpeningGreetingInChat(ctx);
  if (!check.allowed) {
    return { ok: false, reason: check.reason, message: check.hint };
  }

  const profile = readActiveCharacterProfile(ctx, { doc });
  if (profile.kind !== 'char') {
    return { ok: false, reason: 'not_single_char', message: '仅单人角色对话支持替换开场白' };
  }

  const allGreetings = profile.greetings.map(g => g.content);
  const idx = clampInt(greetingIndex, 0, Math.max(0, allGreetings.length - 1), 0);
  const rawChosen =
    greetingTextOverride !== null && greetingTextOverride !== undefined
      ? String(greetingTextOverride)
      : String(allGreetings[idx] ?? '');

  // 对齐 script.js:7719 getFirstMessage()：优先加载官方 regex/engine.js（或 ctx 注入）执行持久化级 AI_OUTPUT 正则，
  // 注意此处不传 isMarkdown:true，以完整保护「仅格式显示 (markdownOnly)」的前端正则美化卡片留到 messageFormatting 阶段渲染！
  const loadedRegexMod =
    regexModule ||
    cachedHostRegexMod ||
    (typeof ctx?.getRegexedString !== 'function' && resolveHostBaseHref(doc)
      ? await primeHostRegexModule({ doc })
      : null);
  const persistRegexFn =
    typeof ctx?.getRegexedString === 'function'
      ? ctx.getRegexedString.bind(ctx)
      : typeof loadedRegexMod?.getRegexedString === 'function'
        ? loadedRegexMod.getRegexedString.bind(loadedRegexMod)
        : null;
  const aiPlacement = Number.isInteger(loadedRegexMod?.regex_placement?.AI_OUTPUT)
    ? loadedRegexMod.regex_placement.AI_OUTPUT
    : 2;

  const applyPersistAiRegex = text => {
    const str = String(text ?? '');
    if (persistRegexFn) {
      try {
        const res = persistRegexFn(str, aiPlacement);
        return typeof res === 'string' ? res : str;
      } catch {
        return str;
      }
    }
    return str;
  };

  const formattedGreetings = allGreetings.map((txt, i) =>
    applyPersistAiRegex(i === idx ? rawChosen : txt),
  );
  const chosenPreMacroText = formattedGreetings[idx] ?? applyPersistAiRegex(rawChosen);

  const msg0 = ctx.chat[0];
  const effectiveCharName = String(msg0.name || profile.name || ctx?.name2 || '').trim();
  const stamp = msg0.send_date || new Date().toISOString();

  // 同步 swipes 与 swipe_id（swipes 保留与 getFirstMessage 一致的模板，供日后左右切换时动态解析宏）
  let swipes = [];
  let targetSwipeId = 0;

  if (formattedGreetings.length > 1) {
    if (!formattedGreetings[0] && idx > 0) {
      swipes = formattedGreetings.slice(1);
      targetSwipeId = idx - 1;
    } else {
      swipes = formattedGreetings;
      targetSwipeId = idx;
    }
  } else {
    swipes = [chosenPreMacroText];
    targetSwipeId = 0;
  }

  // 先将 chosenPreMacroText 写入 msg0.mes（对齐 script.js:1806-1811 messageFormatting 对 messageId===0 的回写契约）
  msg0.mes = chosenPreMacroText;
  msg0.swipes = swipes;
  msg0.swipe_id = targetSwipeId;
  msg0.swipe_info = swipes.map((_, sIdx) => {
    const prevInfo = Array.isArray(msg0.swipe_info) ? msg0.swipe_info[sIdx] : null;
    return prevInfo && typeof prevInfo === 'object'
      ? { ...prevInfo }
      : { send_date: stamp, extra: {} };
  });
  if (msg0.extra && typeof msg0.extra === 'object' && 'display_text' in msg0.extra) {
    delete msg0.extra.display_text;
  }

  // 1. 优先调用酒馆宿主 updateMessageBlock(0, msg0, { rerenderMessage: true })
  //    宿主内部会自动调用 messageFormatting(..., 0) 完成 substituteParams 回写 msg0.mes + isMarkdown:true 正则美化与 HTML 净化
  let renderedViaHost = false;
  const hostCore = coreModule || getCachedHostCoreModule();
  const updateFn =
    typeof ctx?.updateMessageBlock === 'function'
      ? ctx.updateMessageBlock.bind(ctx)
      : typeof hostCore?.updateMessageBlock === 'function'
        ? hostCore.updateMessageBlock.bind(hostCore)
        : null;

  if (updateFn) {
    try {
      updateFn(0, msg0, { rerenderMessage: true });
      renderedViaHost = true;
    } catch {
      renderedViaHost = false;
    }
  } else if (resolveHostBaseHref(doc)) {
    const loadedCore = await primeHostCoreModule({ doc });
    if (typeof loadedCore?.updateMessageBlock === 'function') {
      try {
        loadedCore.updateMessageBlock(0, msg0, { rerenderMessage: true });
        renderedViaHost = true;
      } catch {
        renderedViaHost = false;
      }
    }
  }

  // 2. 宏解析双保险：若宿主未执行 updateMessageBlock 或未完成第 0 楼宏回写，显式执行 substituteOpeningGreetingMacros，
  //    确保 chat[0].mes 与当前选中 swipe 100% 消除未解析的 {{user}} / {{char}}！
  if (msg0.mes === chosenPreMacroText) {
    msg0.mes = substituteOpeningGreetingMacros(chosenPreMacroText, {
      ctx,
      charName: effectiveCharName,
    });
  }
  if (Array.isArray(msg0.swipes) && targetSwipeId >= 0 && targetSwipeId < msg0.swipes.length) {
    msg0.swipes[targetSwipeId] = msg0.mes;
  }

  // 3. 回退 DOM 渲染与原生翻页计数器同步
  const mesNode = doc?.querySelector?.('#chat .mes[mesid="0"]') || null;
  if (mesNode) {
    if (!renderedViaHost) {
      const textEl = mesNode.querySelector?.('.mes_text');
      if (textEl) {
        if (typeof ctx?.messageFormatting === 'function') {
          const formattedHtml = ctx.messageFormatting(
            chosenPreMacroText,
            effectiveCharName,
            Boolean(msg0.is_system),
            Boolean(msg0.is_user),
            0,
          );
          textEl.innerHTML = formattedHtml;
          if (msg0.mes === chosenPreMacroText) {
            msg0.mes = substituteOpeningGreetingMacros(chosenPreMacroText, {
              ctx,
              charName: effectiveCharName,
            });
          }
        } else {
          textEl.textContent = msg0.mes;
        }
      }
    }
    const counterEl = mesNode.querySelector?.('.swipes-counter');
    if (counterEl && swipes.length > 1) {
      counterEl.textContent = `${targetSwipeId + 1}/${swipes.length}`;
    }
  }

  if (typeof ctx?.swipe?.refresh === 'function') {
    try {
      ctx.swipe.refresh();
    } catch {
      // ignore
    }
  }

  const types = ctx?.eventTypes || ctx?.event_types;
  if (types?.MESSAGE_SWIPED && typeof ctx?.eventSource?.emit === 'function') {
    try {
      await ctx.eventSource.emit(types.MESSAGE_SWIPED, 0);
    } catch {
      // ignore
    }
  } else if (types?.MESSAGE_UPDATED && typeof ctx?.eventSource?.emit === 'function') {
    try {
      await ctx.eventSource.emit(types.MESSAGE_UPDATED, 0);
    } catch {
      // ignore
    }
  }

  if (typeof ctx?.saveChatConditional === 'function') {
    await ctx.saveChatConditional();
  } else if (typeof ctx?.saveChat === 'function') {
    await ctx.saveChat();
  }

  return {
    ok: true,
    greetingIndex: idx,
    swipeId: targetSwipeId,
    text: msg0.mes,
  };
}

export const BOUND_PERSONA_EXT_KEY = 'yantai_bound_persona';

const PNG_SIG_BYTES = [137, 80, 78, 71, 13, 10, 26, 10];
let cachedCrc32Table = null;

function getCrc32Table() {
  if (cachedCrc32Table) return cachedCrc32Table;
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  cachedCrc32Table = table;
  return table;
}

function computeCrc32(bytes) {
  const table = getCrc32Table();
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function encodeUtf8ToBase64(text) {
  const utf8 = new TextEncoder().encode(String(text || ''));
  if (typeof globalThis.Buffer === 'function') {
    return globalThis.Buffer.from(utf8).toString('base64');
  }
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < utf8.length; i += chunkSize) {
    bin += String.fromCharCode(...utf8.subarray(i, i + chunkSize));
  }
  return globalThis.btoa(bin);
}

function decodeBase64ToUtf8(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  if (!clean) return '';
  if (typeof globalThis.Buffer === 'function') {
    return globalThis.Buffer.from(clean, 'base64').toString('utf8');
  }
  const bin = globalThis.atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function encodeLatin1Bytes(str) {
  const s = String(str || '');
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) {
    out[i] = s.charCodeAt(i) & 0xff;
  }
  return out;
}

function decodeLatin1Bytes(bytes) {
  let out = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return out;
}

function encodeBytesToBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (arr.length === 0) return '';
  if (typeof globalThis.Buffer === 'function') {
    return globalThis.Buffer.from(arr).toString('base64');
  }
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < arr.length; i += chunkSize) {
    bin += String.fromCharCode(...arr.subarray(i, i + chunkSize));
  }
  return globalThis.btoa(bin);
}

function decodeBase64ToBytes(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  if (!clean) return new Uint8Array(0);
  if (typeof globalThis.Buffer === 'function') {
    const buf = globalThis.Buffer.from(clean, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = globalThis.atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

const MAX_EMBEDDED_PERSONA_AVATAR_DATA_URL_LEN = 520_000;

export function sanitizeEmbeddedPersonaAvatarDataUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_EMBEDDED_PERSONA_AVATAR_DATA_URL_LEN) return '';
  const match = trimmed.match(/^data:image\/(jpeg|jpg|png|gif|bmp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return '';
  const rawSubtype = match[1].toLowerCase();
  const mime = rawSubtype === 'jpg' ? 'image/jpeg' : `image/${rawSubtype}`;
  const cleanB64 = match[2].replace(/\s+/g, '');
  if (!cleanB64) return '';
  const normalized = `data:${mime};base64,${cleanB64}`;
  if (normalized.length > MAX_EMBEDDED_PERSONA_AVATAR_DATA_URL_LEN) return '';
  return normalized;
}

export function decodeEmbeddedPersonaAvatarDataUrl(rawDataUrl) {
  const safe = sanitizeEmbeddedPersonaAvatarDataUrl(rawDataUrl);
  if (!safe) return null;
  const commaIdx = safe.indexOf(',');
  if (commaIdx <= 0) return null;
  const header = safe.slice(0, commaIdx);
  const mimeMatch = header.match(/^data:(image\/[a-z]+);base64$/i);
  const mime = mimeMatch ? mimeMatch[1].toLowerCase() : 'image/jpeg';
  const b64 = safe.slice(commaIdx + 1);
  try {
    const bytes = decodeBase64ToBytes(b64);
    if (!bytes || bytes.length === 0) return null;
    const ext = mime === 'image/png' ? 'png' : mime === 'image/gif' ? 'gif' : mime === 'image/bmp' ? 'bmp' : 'jpg';
    const blob =
      typeof globalThis.Blob === 'function' ? new globalThis.Blob([bytes], { type: mime }) : null;
    return { mime, ext, bytes, blob };
  } catch {
    return null;
  }
}

async function compressPersonaAvatarBlobToDataUrl(
  blob,
  { doc = globalThis.document, root = globalThis } = {},
) {
  if (!blob || typeof blob.arrayBuffer !== 'function' || Number(blob.size || 0) <= 0) return '';
  const rawMime = String(blob.type || '').toLowerCase().trim();
  const isJimpSafeMime =
    rawMime === 'image/png' ||
    rawMime === 'image/jpeg' ||
    rawMime === 'image/jpg' ||
    rawMime === 'image/gif' ||
    rawMime === 'image/bmp';

  // 若原图已是紧凑的 PNG/JPEG/GIF/BMP（<= 120KB），无损保留原始画质与透明通道
  if (isJimpSafeMime && Number(blob.size || 0) <= 120_000) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const direct = sanitizeEmbeddedPersonaAvatarDataUrl(`data:${mime};base64,${encodeBytesToBase64(bytes)}`);
    if (direct) return direct;
  }

  // 浏览器环境：通过 Canvas 等比缩放至最长边 480px（必要时降档至 384px）并转为 Jimp 100% 兼容的高清 JPEG
  if (typeof doc?.createElement === 'function') {
    let sourceImg = null;
    let revokeUrl = '';
    let closeBitmap = false;
    try {
      if (typeof root?.createImageBitmap === 'function') {
        sourceImg = await root.createImageBitmap(blob);
        closeBitmap = true;
      } else if (typeof root?.Image === 'function' && typeof root?.URL?.createObjectURL === 'function') {
        revokeUrl = root.URL.createObjectURL(blob);
        sourceImg = await new Promise((resolve, reject) => {
          const img = new root.Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = revokeUrl;
        });
      }
      const srcW = Number(sourceImg?.width || sourceImg?.naturalWidth || 0);
      const srcH = Number(sourceImg?.height || sourceImg?.naturalHeight || 0);
      if (srcW > 0 && srcH > 0) {
        const attempts = [
          { maxSide: 480, quality: 0.86 },
          { maxSide: 384, quality: 0.78 },
          { maxSide: 288, quality: 0.72 },
        ];
        for (const { maxSide, quality } of attempts) {
          const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
          const targetW = Math.max(1, Math.round(srcW * scale));
          const targetH = Math.max(1, Math.round(srcH * scale));
          const canvas = doc.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx2d = canvas.getContext?.('2d');
          if (!ctx2d) break;
          ctx2d.fillStyle = '#ffffff';
          ctx2d.fillRect(0, 0, targetW, targetH);
          ctx2d.drawImage(sourceImg, 0, 0, targetW, targetH);
          const candidate = sanitizeEmbeddedPersonaAvatarDataUrl(
            canvas.toDataURL?.('image/jpeg', quality) || '',
          );
          if (candidate && candidate.length <= 320_000) {
            return candidate;
          }
          if (candidate && maxSide === 288) {
            return candidate;
          }
        }
      }
    } catch {
      // Canvas 不可用时继续尝试直转兜底
    } finally {
      if (closeBitmap && typeof sourceImg?.close === 'function') {
        try {
          sourceImg.close();
        } catch {
          // ignore
        }
      }
      if (revokeUrl && typeof root?.URL?.revokeObjectURL === 'function') {
        try {
          root.URL.revokeObjectURL(revokeUrl);
        } catch {
          // ignore
        }
      }
    }
  }

  // 非 Canvas / 离线环境保底：在安全体积内直接封装 Jimp 原生支持的 PNG/JPEG/GIF/BMP
  if (isJimpSafeMime && Number(blob.size || 0) <= 360_000) {
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      return sanitizeEmbeddedPersonaAvatarDataUrl(`data:${mime};base64,${encodeBytesToBase64(bytes)}`);
    } catch {
      return '';
    }
  }
  return '';
}

async function fetchBoundPersonaAvatarDataUrl(
  avatarId,
  { fetchImpl = globalThis.fetch, doc = globalThis.document, root = globalThis } = {},
) {
  const cleanId = String(avatarId || '').trim();
  if (!cleanId || cleanId === 'user-default.png' || typeof fetchImpl !== 'function') return '';
  try {
    const res = await fetchImpl(
      resolveEndpointHref(`User Avatars/${encodeURIComponent(cleanId)}`, doc),
      { cache: 'no-cache' },
    );
    if (!res?.ok) return '';
    const blob = await res.blob();
    return await compressPersonaAvatarBlobToDataUrl(blob, { doc, root });
  } catch {
    return '';
  }
}

function normalizeEmbeddedPersonaFields(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, 80);
  const description = String(raw.description ?? '');
  const title = String(raw.title || '').trim().slice(0, 120);
  const lorebook = String(raw.lorebook || '').trim().slice(0, 160);
  if (!name && !description.trim()) return null;
  const posNum = Number(raw.position);
  const depthNum = Number(raw.depth);
  const roleNum = Number(raw.role);
  const avatarDataUrl = sanitizeEmbeddedPersonaAvatarDataUrl(raw.avatarDataUrl);
  return {
    version: 1,
    name: name || '随卡 User 人设',
    title,
    description,
    position: Number.isFinite(posNum) ? Math.round(posNum) : 0,
    depth: Number.isFinite(depthNum) ? Math.max(0, Math.round(depthNum)) : 2,
    role: Number.isFinite(roleNum) ? Math.round(roleNum) : 0,
    lorebook,
    ...(avatarDataUrl ? { avatarDataUrl } : {}),
  };
}

/**
 * 读取当前角色已绑定的 User 人设（若未绑定则回退读取当前生效的 User 人设），
 * 供「导出角色卡时可选附带 User 人设」展示与打包。
 */
export function readBoundPersonaForCharacter(
  ctx,
  { avatar = '', doc = globalThis.document } = {},
) {
  const pu = ctx?.powerUserSettings;
  if (!pu || typeof pu !== 'object') {
    return { found: false, isBoundToChar: false, avatarId: '', name: '', title: '', description: '' };
  }
  const personas = pu.personas && typeof pu.personas === 'object' ? pu.personas : {};
  const descriptions =
    pu.persona_descriptions && typeof pu.persona_descriptions === 'object'
      ? pu.persona_descriptions
      : {};

  const targetAvatar = String(
    avatar || ctx?.characters?.[ctx?.characterId]?.avatar || '',
  ).trim();

  const matchesCharId = rawId => {
    const clean = String(rawId || '').trim();
    if (!clean || !targetAvatar) return false;
    return clean === targetAvatar;
  };

  let matchedAvatarId = '';
  let isBoundToChar = false;

  if (targetAvatar) {
    for (const [pId, desc] of Object.entries(descriptions)) {
      if (!desc || !Array.isArray(desc.connections)) continue;
      if (desc.connections.some(c => c && c.type === 'character' && matchesCharId(c.id))) {
        matchedAvatarId = pId;
        isBoundToChar = true;
        break;
      }
    }
  }

  if (!matchedAvatarId) {
    const domSelected =
      doc
        ?.querySelector?.('#user_avatar_block .avatar-container.selected')
        ?.getAttribute?.('data-avatar-id') || '';
    const activeId = String(
      ctx?.user_avatar || pu.user_avatar || domSelected || pu.default_persona || '',
    ).trim();
    if (activeId && (personas[activeId] || descriptions[activeId])) {
      matchedAvatarId = activeId;
    }
  }

  if (!matchedAvatarId) {
    return { found: false, isBoundToChar: false, avatarId: '', name: '', title: '', description: '' };
  }

  const descRec = descriptions[matchedAvatarId] || {};
  const rawName = String(personas[matchedAvatarId] || '').trim();
  const normalized = normalizeEmbeddedPersonaFields({
    name: rawName && rawName !== '[Unnamed Persona]' ? rawName : '',
    title: descRec.title || '',
    description: descRec.description ?? '',
    position: descRec.position,
    depth: descRec.depth,
    role: descRec.role,
    lorebook: descRec.lorebook || '',
  });
  if (!normalized) {
    return { found: false, isBoundToChar: false, avatarId: '', name: '', title: '', description: '' };
  }

  return {
    found: true,
    isBoundToChar,
    avatarId: matchedAvatarId,
    ...normalized,
  };
}

export function buildEmbeddedPersonaPayload(personaInfo) {
  const normalized = normalizeEmbeddedPersonaFields(personaInfo);
  if (!normalized) return null;
  return {
    ...normalized,
    exportedAt: Date.now(),
  };
}

function attachBoundPersonaToCardObject(cardObj, boundPersonaPayload) {
  if (!cardObj || typeof cardObj !== 'object') return cardObj;
  const cloned = { ...cardObj };
  if (cloned.data && typeof cloned.data === 'object') {
    cloned.data = {
      ...cloned.data,
      extensions: {
        ...(cloned.data.extensions && typeof cloned.data.extensions === 'object'
          ? cloned.data.extensions
          : {}),
        [BOUND_PERSONA_EXT_KEY]: boundPersonaPayload,
      },
    };
  } else {
    cloned.extensions = {
      ...(cloned.extensions && typeof cloned.extensions === 'object' ? cloned.extensions : {}),
      [BOUND_PERSONA_EXT_KEY]: boundPersonaPayload,
    };
  }
  return cloned;
}

/**
 * 将绑定的 User 人设无损写入角色卡 JSON 字符串的 `data.extensions.yantai_bound_persona`。
 */
export function injectBoundPersonaIntoCharacterJson(rawJsonText, boundPersonaPayload) {
  const cleanPayload = normalizeEmbeddedPersonaFields(boundPersonaPayload);
  if (!cleanPayload) return String(rawJsonText || '');
  const parsed = JSON.parse(String(rawJsonText || '{}'));
  const nextObj = attachBoundPersonaToCardObject(parsed, {
    ...cleanPayload,
    exportedAt: Number(boundPersonaPayload?.exportedAt) || Date.now(),
  });
  return JSON.stringify(nextObj, null, 2);
}

/**
 * 纯前端无损改写角色卡 PNG 的 `chara` / `ccv3` tEXt 文本块，写入 `data.extensions.yantai_bound_persona`：
 * - 逐字节保留 IHDR / IDAT / IEND 等全部图像数据块，画质 100% 零损耗；
 * - 严格按 IEEE 802.3 CRC32 重算修改后的 tEXt 校验码，未装伴侣的酒馆亦可正常无报错导入。
 */
export function injectBoundPersonaIntoCharacterPng(pngBytes, boundPersonaPayload) {
  const src = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes || []);
  const cleanPayload = normalizeEmbeddedPersonaFields(boundPersonaPayload);
  if (!cleanPayload || src.length < 16) return src;
  for (let i = 0; i < PNG_SIG_BYTES.length; i += 1) {
    if (src[i] !== PNG_SIG_BYTES[i]) return src;
  }

  const finalPayload = {
    ...cleanPayload,
    exportedAt: Number(boundPersonaPayload?.exportedAt) || Date.now(),
  };

  const outParts = [src.subarray(0, 8)];
  const view = new DataView(src.buffer, src.byteOffset, src.byteLength);
  let offset = 8;
  let patchedAny = false;

  while (offset + 12 <= src.length) {
    const chunkLen = view.getUint32(offset, false);
    const chunkEnd = offset + 12 + chunkLen;
    if (chunkEnd > src.length) break;

    const typeStr = String.fromCharCode(
      src[offset + 4],
      src[offset + 5],
      src[offset + 6],
      src[offset + 7],
    );

    let replacedChunk = null;
    if (typeStr === 'tEXt' && chunkLen > 2) {
      const dataStart = offset + 8;
      const dataSlice = src.subarray(dataStart, dataStart + chunkLen);
      const nulIdx = dataSlice.indexOf(0);
      if (nulIdx > 0) {
        const keyword = decodeLatin1Bytes(dataSlice.subarray(0, nulIdx)).toLowerCase();
        if (keyword === 'chara' || keyword === 'ccv3') {
          try {
            const b64Text = decodeLatin1Bytes(dataSlice.subarray(nulIdx + 1));
            const jsonStr = decodeBase64ToUtf8(b64Text);
            const parsed = JSON.parse(jsonStr);
            const updatedObj = attachBoundPersonaToCardObject(parsed, finalPayload);
            const nextB64 = encodeUtf8ToBase64(JSON.stringify(updatedObj));
            const kwBytes = dataSlice.subarray(0, nulIdx);
            const valBytes = encodeLatin1Bytes(nextB64);
            const newDataLen = kwBytes.length + 1 + valBytes.length;
            const fullChunk = new Uint8Array(12 + newDataLen);
            const chunkView = new DataView(fullChunk.buffer);
            chunkView.setUint32(0, newDataLen, false);
            fullChunk[4] = 0x74; // t
            fullChunk[5] = 0x45; // E
            fullChunk[6] = 0x58; // X
            fullChunk[7] = 0x74; // t
            fullChunk.set(kwBytes, 8);
            fullChunk[8 + kwBytes.length] = 0;
            fullChunk.set(valBytes, 8 + kwBytes.length + 1);
            const crcVal = computeCrc32(fullChunk.subarray(4, 8 + newDataLen));
            chunkView.setUint32(8 + newDataLen, crcVal, false);
            replacedChunk = fullChunk;
            patchedAny = true;
          } catch {
            // 若单个块解析失败，原样保留该块不破坏 PNG
          }
        }
      }
    }

    outParts.push(replacedChunk || src.subarray(offset, chunkEnd));
    offset = chunkEnd;
  }

  if (!patchedAny) return src;
  let totalLen = 0;
  for (const part of outParts) totalLen += part.length;
  const merged = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of outParts) {
    merged.set(part, pos);
    pos += part.length;
  }
  return merged;
}

/**
 * 检测当前单人角色卡是否附带随卡打包的 User 人设 (`data.extensions.yantai_bound_persona`)，
 * 并与本机已有 User 人设比对：若本机已存在同名同正文人设则直接复用绑定、绝不重复建档。
 */
export function detectEmbeddedCharacterPersona(ctx, { doc = globalThis.document } = {}) {
  const isGroup =
    ctx?.groupId !== undefined && ctx?.groupId !== null && String(ctx.groupId).trim() !== '';
  if (isGroup || !hasActiveChatSelection(ctx)) {
    return {
      hasEmbedded: false,
      alreadyBound: false,
      matchedExistingAvatarId: '',
      charAvatar: '',
      charName: '',
      persona: null,
    };
  }

  const char = ctx?.characters?.[ctx?.characterId];
  const rawEmbedded =
    char?.data?.extensions?.[BOUND_PERSONA_EXT_KEY] ||
    char?.extensions?.[BOUND_PERSONA_EXT_KEY] ||
    null;
  const persona = normalizeEmbeddedPersonaFields(rawEmbedded);
  const charAvatar = String(char?.avatar || '').trim();
  const charName = String(char?.data?.name || char?.name || '角色').trim() || '角色';

  if (!persona) {
    return {
      hasEmbedded: false,
      alreadyBound: false,
      matchedExistingAvatarId: '',
      charAvatar,
      charName,
      persona: null,
    };
  }

  const pu = ctx?.powerUserSettings || {};
  const personas = pu.personas && typeof pu.personas === 'object' ? pu.personas : {};
  const descriptions =
    pu.persona_descriptions && typeof pu.persona_descriptions === 'object'
      ? pu.persona_descriptions
      : {};

  let alreadyBound = false;
  let matchedExistingAvatarId = '';
  const targetDescTrim = persona.description.trim();

  for (const [pId, rawName] of Object.entries(personas)) {
    const pName = String(rawName || '').trim();
    const dRec = descriptions[pId] || {};
    const dDescTrim = String(dRec.description ?? '').trim();
    const isSameContent = pName === persona.name && dDescTrim === targetDescTrim;
    if (isSameContent && !matchedExistingAvatarId) {
      matchedExistingAvatarId = pId;
    }
    const isBoundHere =
      Array.isArray(dRec.connections) &&
      dRec.connections.some(c => c && c.type === 'character' && String(c.id || '').trim() === charAvatar);
    if (isSameContent && isBoundHere) {
      alreadyBound = true;
    }
  }

  return {
    hasEmbedded: true,
    alreadyBound,
    matchedExistingAvatarId,
    charAvatar,
    charName,
    persona,
  };
}

/**
 * 一键将角色卡内随卡携带的 User 人设导入当前酒馆并绑定给当前角色：
 * - 若本机已有同名同内容人设，直接复用绑定绝不重复创建；
 * - 否则自动上传默认占位头像并创建标准原生 User 人设、绑定给当前角色并立即切为当前生效人设。
 */
export async function importAndBindEmbeddedPersona({
  getContext,
  fetchImpl = globalThis.fetch,
  doc = globalThis.document,
  nativePersonaModule = null,
} = {}) {
  const ctx = getContext?.();
  const info = detectEmbeddedCharacterPersona(ctx, { doc });
  if (!info.hasEmbedded || !info.persona) {
    throw new Error('当前角色卡未附带随卡 User 人设');
  }
  if (!ctx?.powerUserSettings) {
    throw new Error('当前酒馆环境缺少 powerUserSettings，无法写入人设');
  }

  const pu = ctx.powerUserSettings;
  pu.personas = pu.personas && typeof pu.personas === 'object' ? pu.personas : {};
  pu.persona_descriptions =
    pu.persona_descriptions && typeof pu.persona_descriptions === 'object'
      ? pu.persona_descriptions
      : {};

  let nativeMod = nativePersonaModule;
  if (!nativeMod && typeof doc?.baseURI === 'string' && /^https?:\/\//i.test(doc.baseURI)) {
    try {
      nativeMod = await import(new URL('scripts/personas.js', doc.baseURI).href);
    } catch {
      nativeMod = null;
    }
  }

  let avatarId = info.matchedExistingAvatarId;
  const reused = Boolean(avatarId);
  let usedEmbeddedAvatar = false;

  if (!avatarId) {
    const slug =
      info.persona.name
        .replace(/[^a-zA-Z0-9]+/g, '')
        .slice(0, 32) || 'persona';
    avatarId = `${Date.now()}-${slug}.png`;
    while (pu.personas[avatarId]) {
      avatarId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${slug}.png`;
    }

    // 优先将随卡自带的 User 头像上传落盘；未携带头像或上传异常时自动回退酒馆默认占位头像
    if (typeof fetchImpl === 'function' && typeof globalThis.FormData === 'function') {
      const rawHeaders =
        typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : {};
      const uploadHeaders = {};
      for (const [k, v] of Object.entries(rawHeaders || {})) {
        if (k.toLowerCase() !== 'content-type') uploadHeaders[k] = v;
      }

      const uploadAvatarBlob = async (blobToSend, fileLabel) => {
        if (!blobToSend) return false;
        const fd = new globalThis.FormData();
        fd.append('avatar', blobToSend, fileLabel);
        fd.append('overwrite_name', avatarId);
        const upRes = await fetchImpl(resolveEndpointHref('api/avatars/upload', doc), {
          method: 'POST',
          headers: uploadHeaders,
          body: fd,
        });
        if (!upRes?.ok) return false;
        try {
          const upJson = typeof upRes.json === 'function' ? await upRes.json() : null;
          if (upJson && typeof upJson.path === 'string' && upJson.path.trim()) {
            avatarId = upJson.path.trim();
          }
        } catch {
          // 保留本地生成的 avatarId
        }
        return true;
      };

      const decodedAvatar = decodeEmbeddedPersonaAvatarDataUrl(info.persona.avatarDataUrl);
      if (decodedAvatar?.blob) {
        try {
          usedEmbeddedAvatar = await uploadAvatarBlob(
            decodedAvatar.blob,
            `avatar.${decodedAvatar.ext}`,
          );
        } catch {
          usedEmbeddedAvatar = false;
        }
      }

      if (!usedEmbeddedAvatar) {
        try {
          const defRes = await fetchImpl(resolveEndpointHref('img/user-default.png', doc), {
            cache: 'no-cache',
          });
          if (defRes?.ok) {
            const defBlob = await defRes.blob();
            await uploadAvatarBlob(defBlob, avatarId);
          }
        } catch {
          // 离线/单测环境跳过头像上传，继续落盘人设正文
        }
      }
    }

    pu.personas[avatarId] = info.persona.name;
    pu.persona_descriptions[avatarId] = {
      description: info.persona.description,
      title: info.persona.title,
      position: info.persona.position,
      depth: info.persona.depth,
      role: info.persona.role,
      lorebook: info.persona.lorebook,
      connections: [],
    };
  }

  // 解绑本角色此前绑定的其他人设，并将本角色干净绑定到目标人设
  if (info.charAvatar) {
    for (const [otherId, otherDesc] of Object.entries(pu.persona_descriptions)) {
      if (otherId === avatarId || !otherDesc || !Array.isArray(otherDesc.connections)) continue;
      otherDesc.connections = otherDesc.connections.filter(
        c => !(c && c.type === 'character' && String(c.id || '').trim() === info.charAvatar),
      );
    }
    const targetDesc = pu.persona_descriptions[avatarId] || {
      description: info.persona.description,
      title: info.persona.title,
      position: info.persona.position,
      depth: info.persona.depth,
      role: info.persona.role,
      lorebook: info.persona.lorebook,
      connections: [],
    };
    const prevConns = Array.isArray(targetDesc.connections) ? targetDesc.connections : [];
    const alreadyLinked = prevConns.some(
      c => c && c.type === 'character' && String(c.id || '').trim() === info.charAvatar,
    );
    targetDesc.connections = alreadyLinked
      ? prevConns
      : [...prevConns, { type: 'character', id: info.charAvatar }];
    pu.persona_descriptions[avatarId] = targetDesc;
  }

  // 立即切为当前生效人设并保存酒馆配置
  if (typeof nativeMod?.setUserAvatar === 'function') {
    try {
      await nativeMod.setUserAvatar(avatarId);
    } catch {
      // fallback below
    }
  }
  pu.persona_description = String(pu.persona_descriptions[avatarId]?.description ?? info.persona.description);
  pu.persona_description_position = pu.persona_descriptions[avatarId]?.position ?? info.persona.position;
  pu.persona_description_depth = pu.persona_descriptions[avatarId]?.depth ?? info.persona.depth;
  pu.persona_description_role = pu.persona_descriptions[avatarId]?.role ?? info.persona.role;
  if (pu.persona_descriptions[avatarId]?.lorebook !== undefined) {
    pu.persona_description_lorebook = String(pu.persona_descriptions[avatarId].lorebook || '');
  }
  if (typeof ctx.setUserName === 'function') {
    try {
      ctx.setUserName(info.persona.name);
    } catch {
      // ignore
    }
  }
  await nativeMod?.getUserAvatars?.(false, avatarId).catch?.(() => {});
  ctx.saveSettingsDebounced?.();

  return {
    ok: true,
    reused,
    includedAvatar: usedEmbeddedAvatar,
    avatarId,
    name: info.persona.name,
    charAvatar: info.charAvatar,
  };
}

/**
 * 将酒馆 World Info 词条映射表转换为 TavernCard V2 标准 `data.character_book` 对象
 * （严格对齐酒馆服务端 `src/endpoints/characters.js` 的 `convertWorldInfoToCharacterBook`）。
 */
export function convertWorldInfoToCharacterBook(name, entries) {
  const result = { entries: [], name: String(name || '') };
  if (!entries || typeof entries !== 'object') return result;

  for (const index of Object.keys(entries)) {
    const entry = entries[index];
    if (!entry || typeof entry !== 'object') continue;

    result.entries.push({
      id: entry.uid,
      keys: Array.isArray(entry.key) ? [...entry.key] : [],
      secondary_keys: Array.isArray(entry.keysecondary) ? [...entry.keysecondary] : [],
      comment: entry.comment ?? '',
      content: entry.content ?? '',
      constant: Boolean(entry.constant),
      selective: Boolean(entry.selective),
      insertion_order: entry.order ?? 100,
      enabled: !entry.disable,
      position: entry.position == 0 ? 'before_char' : 'after_char',
      use_regex: true,
      extensions: {
        ...(entry.extensions && typeof entry.extensions === 'object' ? entry.extensions : {}),
        position: entry.position,
        exclude_recursion: entry.excludeRecursion,
        display_index: entry.displayIndex,
        probability: entry.probability ?? null,
        useProbability: entry.useProbability ?? false,
        depth: entry.depth ?? 4,
        selectiveLogic: entry.selectiveLogic ?? 0,
        outlet_name: entry.outletName ?? '',
        group: entry.group ?? '',
        group_override: entry.groupOverride ?? false,
        group_weight: entry.groupWeight ?? null,
        prevent_recursion: entry.preventRecursion ?? false,
        delay_until_recursion: entry.delayUntilRecursion ?? false,
        scan_depth: entry.scanDepth ?? null,
        match_whole_words: entry.matchWholeWords ?? null,
        use_group_scoring: entry.useGroupScoring ?? false,
        case_sensitive: entry.caseSensitive ?? null,
        automation_id: entry.automationId ?? '',
        role: entry.role ?? 0,
        vectorized: entry.vectorized ?? false,
        sticky: entry.sticky ?? null,
        cooldown: entry.cooldown ?? null,
        delay: entry.delay ?? null,
        match_persona_description: entry.matchPersonaDescription ?? false,
        match_character_description: entry.matchCharacterDescription ?? false,
        match_character_personality: entry.matchCharacterPersonality ?? false,
        match_character_depth_prompt: entry.matchCharacterDepthPrompt ?? false,
        match_scenario: entry.matchScenario ?? false,
        match_creator_notes: entry.matchCreatorNotes ?? false,
        triggers: Array.isArray(entry.triggers) ? [...entry.triggers] : [],
        ignore_budget: entry.ignoreBudget ?? false,
      },
    });
  }

  return result;
}

function reconcileExportedCharacterJson(rawJsonText, liveChar, freshCharacterBook = null) {
  let parsed = null;
  try {
    parsed = JSON.parse(String(rawJsonText || ''));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const next = { ...parsed };
  if (next.data && typeof next.data === 'object' && !Array.isArray(next.data)) {
    next.data = { ...next.data };
  }

  if (liveChar && typeof liveChar === 'object' && liveChar.shallow !== true) {
    const merged = buildCharacterMergePayload(liveChar, {});
    next.name = merged.name;
    next.description = merged.description;
    next.personality = merged.personality;
    next.scenario = merged.scenario;
    next.first_mes = merged.first_mes;
    next.mes_example = merged.mes_example;
    next.creatorcomment = merged.creatorcomment;
    if (next.data && typeof next.data === 'object') {
      next.data.name = merged.data.name;
      next.data.description = merged.data.description;
      next.data.personality = merged.data.personality;
      next.data.scenario = merged.data.scenario;
      next.data.first_mes = merged.data.first_mes;
      next.data.mes_example = merged.data.mes_example;
      next.data.creator_notes = merged.data.creator_notes;
      next.data.system_prompt = merged.data.system_prompt;
      next.data.post_history_instructions = merged.data.post_history_instructions;
      next.data.alternate_greetings = [...merged.data.alternate_greetings];
      next.data.extensions = {
        ...(next.data.extensions && typeof next.data.extensions === 'object'
          ? next.data.extensions
          : {}),
        world: merged.data.extensions.world,
        fav: false,
      };
    }
  }

  if (freshCharacterBook && typeof freshCharacterBook === 'object') {
    if (!next.data || typeof next.data !== 'object') {
      next.data = {};
    }
    next.data.character_book = freshCharacterBook;
  }

  // 严格维持酒馆导出脱敏规则（不含私人 fav/chat）
  next.fav = false;
  delete next.chat;
  if (next.data?.extensions && typeof next.data.extensions === 'object') {
    next.data.extensions.fav = false;
  }

  return JSON.stringify(next, null, 4);
}

/**
 * 导出当前角色卡为 PNG 或 JSON 文件：
 * - 若有尚未落盘的角色字段或世界书编辑草稿，先自动 `await flushPendingSave()` 确保最新改动已写盘；
 * - 若角色绑定了主世界书，自动向服务端现拉最新版世界书并按酒馆官方 V2 规则同步回写 `data.character_book`
 *   （对齐原生导出前执行 `createOrEditCharacter` 的世界书重封行为，杜绝导出 JSON/PNG 仍停留在旧版世界书）；
 * - 调用酒馆标准 `POST /api/characters/export`（带 `cache: 'no-store'`），并对 JSON 导出额外核对最新内存字段与世界书，
 *   彻底免疫酒馆服务端 `readCharacterData` 同毫秒 `mtimeMs` 缓存命中导致的反复改卡仍导出旧版 JSON；
 * - 若用户显式勾选 `includeBoundPersona`，无损将绑定的 User 人设写入 `data.extensions.yantai_bound_persona`（默认 false 严防误泄隐私）。
 */
export async function exportActiveCharacterCard(
  format = 'png',
  {
    getContext,
    flushPendingSave = null,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    root = globalThis,
    triggerDownload = null,
    includeBoundPersona = false,
    boundPersonaOverride = null,
  } = {},
) {
  const fmt = String(format || 'png').trim().toLowerCase() === 'json' ? 'json' : 'png';

  if (typeof flushPendingSave === 'function') {
    await flushPendingSave();
  }

  await ensureCharacterUnshallowed({ getContext, fetchImpl, doc });
  const ctx = getContext?.();
  const profile = readActiveCharacterProfile(ctx, { doc });
  if (profile.kind !== 'char' || !profile.avatar) {
    throw new Error('当前未选中可导出的单人角色卡');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('当前环境缺少 fetch 接口，无法导出角色卡');
  }

  const headers =
    typeof ctx?.getRequestHeaders === 'function'
      ? ctx.getRequestHeaders()
      : { 'Content-Type': 'application/json' };

  const characters = Array.isArray(ctx?.characters) ? ctx.characters : [];
  const liveChar =
    (profile.chid !== null && profile.chid !== undefined ? characters[profile.chid] : null) ||
    characters.find(item => item && item.avatar === profile.avatar) ||
    null;

  // 同步最新绑定主世界书至角色卡内嵌 `data.character_book`（修复多次改卡/改世界书后导出仍为旧版的根因）
  let freshCharacterBook = null;
  const primaryWorld = String(profile.primaryWorld || '').trim();
  if (primaryWorld) {
    try {
      const wiRes = await fetchImpl(resolveEndpointHref('api/worldinfo/get', doc), {
        method: 'POST',
        headers,
        cache: 'no-store',
        body: JSON.stringify({ name: primaryWorld }),
      });
      if (wiRes?.ok) {
        const wiData = await wiRes.json();
        if (wiData && typeof wiData === 'object') {
          if (wiData.entries && typeof wiData.entries === 'object') {
            freshCharacterBook = convertWorldInfoToCharacterBook(primaryWorld, wiData.entries);
          } else if (wiData.originalData && typeof wiData.originalData === 'object') {
            freshCharacterBook = wiData.originalData;
          }
        }
      }
    } catch {
      // 远端拉取失败时不阻断后续标准导出流程
    }
  }

  if (freshCharacterBook) {
    try {
      const mergeRes = await fetchImpl(resolveEndpointHref('api/characters/merge-attributes', doc), {
        method: 'POST',
        headers,
        cache: 'no-store',
        body: JSON.stringify({
          avatar: profile.avatar,
          data: {
            character_book: freshCharacterBook,
          },
        }),
      });
      if (mergeRes?.ok && liveChar && typeof liveChar === 'object') {
        if (!liveChar.data || typeof liveChar.data !== 'object') {
          liveChar.data = {};
        }
        liveChar.data.character_book = freshCharacterBook;
      }
    } catch {
      // 服务端合并失败时仍会在 JSON 导出阶段做最终兜底合入
    }
  }

  const res = await fetchImpl(resolveEndpointHref('api/characters/export', doc), {
    method: 'POST',
    headers,
    cache: 'no-store',
    body: JSON.stringify({
      format: fmt,
      avatar_url: profile.avatar,
    }),
  });

  if (!res?.ok) {
    throw new Error(`导出角色卡失败 (HTTP ${res?.status || 'ERR'})`);
  }

  let blob = await res.blob();
  let includedPersonaName = '';
  let includedPersonaAvatar = false;

  // JSON 导出双保险：抵御酒馆服务端 readCharacterData() 同毫秒 mtimeMs 磁盘缓存命中返回旧快照
  if (fmt === 'json' && (liveChar || freshCharacterBook) && typeof blob?.text === 'function') {
    try {
      const rawJsonText = await blob.text();
      const reconciled = reconcileExportedCharacterJson(rawJsonText, liveChar, freshCharacterBook);
      if (reconciled) {
        blob = new globalThis.Blob([reconciled], { type: 'application/json;charset=utf-8' });
      }
    } catch {
      // 保留原始返回流
    }
  }

  if (includeBoundPersona) {
    const rawPersona =
      boundPersonaOverride || readBoundPersonaForCharacter(ctx, { avatar: profile.avatar, doc });
    let enrichedPersona = rawPersona;
    if (
      rawPersona &&
      typeof rawPersona === 'object' &&
      !sanitizeEmbeddedPersonaAvatarDataUrl(rawPersona.avatarDataUrl) &&
      rawPersona.avatarId
    ) {
      const avatarDataUrl = await fetchBoundPersonaAvatarDataUrl(rawPersona.avatarId, {
        fetchImpl,
        doc,
        root,
      });
      if (avatarDataUrl) {
        enrichedPersona = { ...rawPersona, avatarDataUrl };
      }
    }
    const personaPayload = buildEmbeddedPersonaPayload(enrichedPersona);
    if (personaPayload) {
      if (fmt === 'json') {
        const origText = await blob.text();
        const nextText = injectBoundPersonaIntoCharacterJson(origText, personaPayload);
        blob = new globalThis.Blob([nextText], { type: 'application/json;charset=utf-8' });
        includedPersonaName = personaPayload.name;
        includedPersonaAvatar = Boolean(personaPayload.avatarDataUrl);
      } else {
        const origBytes = new Uint8Array(await blob.arrayBuffer());
        const nextBytes = injectBoundPersonaIntoCharacterPng(origBytes, personaPayload);
        blob = new globalThis.Blob([nextBytes], { type: 'image/png' });
        includedPersonaName = personaPayload.name;
        includedPersonaAvatar = Boolean(personaPayload.avatarDataUrl);
      }
    }
  }

  const stem = sanitizeExportFileStem(profile.name || profile.avatar, 'character');
  const fileName = `${stem}.${fmt}`;

  let saveRes = null;
  if (typeof triggerDownload === 'function') {
    await triggerDownload(blob, fileName);
  } else {
    saveRes = await saveExportBlob(blob, fileName, { doc, root });
  }

  return {
    ok: true,
    cancelled: Boolean(saveRes?.cancelled),
    saveMode: saveRes?.mode || 'custom',
    format: fmt,
    fileName,
    avatar: profile.avatar,
    size: Number(blob?.size || 0),
    includedPersonaName,
    includedPersonaAvatar,
  };
}

// ============================================================================
// 二、世界书生效四源聚合、防假生效诊断、全局/角色绑定切换与预设槽位自检
// ============================================================================

function readWorldSelectStateFromDom(doc = globalThis.document) {
  const worldSelect = doc?.getElementById?.('world_info') || null;
  const editorSelect = doc?.getElementById?.('world_editor_select') || null;
  const names = [];
  const selectedGlobal = [];
  const seen = new Set();

  if (worldSelect?.options?.length) {
    for (let i = 0; i < worldSelect.options.length; i += 1) {
      const opt = worldSelect.options[i];
      const val = String(opt?.value ?? '');
      const rawText = String(opt?.textContent ?? opt?.text ?? '');
      if (val === '' || !rawText.trim()) continue;
      if (!seen.has(rawText)) {
        seen.add(rawText);
        names.push(rawText);
      }
      if (opt.selected && !selectedGlobal.includes(rawText)) {
        selectedGlobal.push(rawText);
      }
    }
  } else if (editorSelect?.options?.length) {
    for (let i = 0; i < editorSelect.options.length; i += 1) {
      const opt = editorSelect.options[i];
      const val = String(opt?.value ?? '');
      const rawText = String(opt?.textContent ?? opt?.text ?? '');
      if (val === '' || !rawText.trim() || seen.has(rawText)) continue;
      seen.add(rawText);
      names.push(rawText);
    }
  }

  return { worldSelect, editorSelect, names, selectedGlobal };
}

/**
 * 读取当前生效人设（User Persona）绑定的专属世界书：
 * 1. 首选酒馆 `getPersonaLore()` 实际发送给 AI 的运行态字段 `power_user.persona_description_lorebook`；
 * 2. 若运行态字段意外漂移为空，再回查当前选中人设的 `persona_descriptions[activeAvatarId].lorebook`，
 *    供自愈同步与世界书面板状态展示使用。
 */
export function resolveActivePersonaLorebook(ctx, { doc = globalThis.document } = {}) {
  const pu = ctx?.powerUserSettings;
  if (!pu || typeof pu !== 'object') {
    return {
      activeAvatarId: '',
      liveLorebook: '',
      descriptorLorebook: '',
      effectiveLorebook: '',
      drifted: false,
    };
  }
  const liveLorebook = String(pu.persona_description_lorebook || '').trim();
  const avatarBlock = doc?.getElementById?.('user_avatar_block');
  const selectedAvatarNode =
    avatarBlock?.querySelector?.('.avatar-container.selected') ||
    avatarBlock?.querySelector?.('.selected') ||
    doc?.querySelector?.('#user_avatar_block .avatar-container.selected');
  const domSelected = selectedAvatarNode?.getAttribute?.('data-avatar-id') || '';
  const activeAvatarId = String(
    ctx?.user_avatar || pu.user_avatar || domSelected || '',
  ).trim();
  const descriptions =
    pu.persona_descriptions && typeof pu.persona_descriptions === 'object'
      ? pu.persona_descriptions
      : null;
  const descriptor =
    activeAvatarId && descriptions && Object.prototype.hasOwnProperty.call(descriptions, activeAvatarId)
      ? descriptions[activeAvatarId]
      : null;
  const descriptorLorebook = String(descriptor?.lorebook || '').trim();
  const hasExplicitDescriptor = Boolean(descriptor && typeof descriptor === 'object');
  const effectiveLorebook = liveLorebook || descriptorLorebook;
  const drifted = Boolean(hasExplicitDescriptor && descriptorLorebook && liveLorebook !== descriptorLorebook);
  return {
    activeAvatarId,
    liveLorebook,
    descriptorLorebook,
    effectiveLorebook,
    drifted,
  };
}

/**
 * 兜底自愈：若当前活跃人设明确配置了 `lorebook` 而 `power_user.persona_description_lorebook` 漂移为空或旧值，
 * 立即同步到宿主 `power_user.persona_description_lorebook`，保证 SillyTavern `getPersonaLore()` 发给 AI 时绝不漏读。
 */
export function syncActivePersonaLorebookToHost({ getContext, doc = globalThis.document } = {}) {
  const ctx = getContext?.();
  const pu = ctx?.powerUserSettings;
  if (!pu || typeof pu !== 'object') {
    return { changed: false, lorebook: '', activeAvatarId: '' };
  }
  const info = resolveActivePersonaLorebook(ctx, { doc });
  if (!info.drifted || !info.descriptorLorebook) {
    return {
      changed: false,
      lorebook: info.effectiveLorebook,
      activeAvatarId: info.activeAvatarId,
    };
  }
  pu.persona_description_lorebook = info.descriptorLorebook;
  try {
    doc?.getElementById?.('persona_lore_button')?.classList?.toggle?.('world_set', true);
  } catch {
    // ignore
  }
  return {
    changed: true,
    lorebook: info.descriptorLorebook,
    activeAvatarId: info.activeAvatarId,
  };
}

/**
 * 五源智能聚合当前对话正在生效的全部世界书，并计算打开「世界书」页签时的默认选中书目。
 * 五大核心来源：
 * 1. `角色主书` (`char.data.extensions.world`)
 * 2. `角色附加书` (`world_info.charLore` 对应角色 `extraBooks`)
 * 3. `当前聊天书` (`ctx.chatMetadata.world_info`)
 * 4. `人设绑定书` (`power_user.persona_description_lorebook` / 当前人设 `lorebook`)
 * 5. `全局开启` (`selected_world_info` / `#world_info` 已勾选书目)
 * （群聊模式下额外识别未禁用群成员绑定的 `群成员书`）
 */
export function resolveWorldInfoActivationState({
  getContext,
  worldInfoModule = null,
  worldStudio = null,
  doc = globalThis.document,
} = {}) {
  const ctx = getContext?.();
  const wiMod = worldInfoModule || cachedHostWorldInfoMod;
  const domState = readWorldSelectStateFromDom(doc);

  // 1. 汇总全部可用世界书名称库（保留宿主原始未裁剪书名，防止含首尾空格的磁盘书名加载成 0 条目空壳）
  const worldNames = [];
  const seenNames = new Set();
  const pushWorldName = raw => {
    if (typeof raw !== 'string' || !raw.trim()) return;
    if (seenNames.has(raw)) return;
    seenNames.add(raw);
    worldNames.push(raw);
  };

  if (Array.isArray(wiMod?.world_names)) {
    for (const n of wiMod.world_names) pushWorldName(n);
  }
  if (typeof ctx?.getWorldInfoNames === 'function') {
    try {
      const hostNames = ctx.getWorldInfoNames();
      if (Array.isArray(hostNames)) {
        for (const n of hostNames) pushWorldName(n);
      }
    } catch {
      // ignore
    }
  }
  for (const n of domState.names) pushWorldName(n);
  if (Array.isArray(ctx?.worldNames)) {
    for (const n of ctx.worldNames) pushWorldName(n);
  }

  // 2. 汇总全局已开启世界书
  const globalBooks = [];
  const pushGlobal = raw => {
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (!name || globalBooks.includes(name)) return;
    globalBooks.push(name);
  };

  if (Array.isArray(wiMod?.selected_world_info)) {
    for (const n of wiMod.selected_world_info) pushGlobal(n);
  } else if (domState.selectedGlobal.length > 0) {
    for (const n of domState.selectedGlobal) pushGlobal(n);
  } else if (Array.isArray(ctx?.worldInfo?.globalSelect)) {
    for (const n of ctx.worldInfo.globalSelect) pushGlobal(n);
  }

  // 3. 角色主书 / 角色附加书 / 当前聊天书 / 群成员书
  const isGroup =
    ctx?.groupId !== undefined && ctx?.groupId !== null && String(ctx.groupId).trim() !== '';
  const isSingleChar = !isGroup && hasActiveChatSelection(ctx);

  let primaryCharBook = '';
  const extraCharBooks = [];
  const groupMemberBooks = [];

  const rawCharLore =
    (Array.isArray(wiMod?.world_info?.charLore) && wiMod.world_info.charLore) ||
    (Array.isArray(ctx?.worldInfo?.charLore) && ctx.worldInfo.charLore) ||
    [];

  if (isSingleChar) {
    const char = ctx?.characters?.[ctx?.characterId];
    primaryCharBook = String(char?.data?.extensions?.world || '').trim();
    const rawAvatar = String(char?.avatar || '').trim();
    const avatarStem = rawAvatar.replace(/\.[^/.]+$/, '');

    for (const entry of rawCharLore) {
      if (!entry || typeof entry.name !== 'string') continue;
      if (entry.name === avatarStem || (rawAvatar && entry.name === rawAvatar)) {
        for (const extra of Array.isArray(entry.extraBooks) ? entry.extraBooks : []) {
          const clean = typeof extra === 'string' ? extra.trim() : '';
          if (clean && !extraCharBooks.includes(clean)) {
            extraCharBooks.push(clean);
          }
        }
      }
    }
  } else if (isGroup) {
    const group = (Array.isArray(ctx?.groups) ? ctx.groups : []).find(
      g => g && String(g.id) === String(ctx.groupId),
    );
    const disabledSet = new Set(Array.isArray(group?.disabled_members) ? group.disabled_members : []);
    const characters = Array.isArray(ctx?.characters) ? ctx.characters : [];
    for (const avatar of Array.isArray(group?.members) ? group.members : []) {
      if (disabledSet.has(avatar)) continue;
      const ch = characters.find(item => item && item.avatar === avatar);
      const memberPrimary = String(ch?.data?.extensions?.world || '').trim();
      if (memberPrimary && !groupMemberBooks.includes(memberPrimary)) {
        groupMemberBooks.push(memberPrimary);
      }
      const stem = String(avatar || '').replace(/\.[^/.]+$/, '');
      const lore = rawCharLore.find(item => item && (item.name === stem || item.name === avatar));
      for (const extra of Array.isArray(lore?.extraBooks) ? lore.extraBooks : []) {
        const clean = typeof extra === 'string' ? extra.trim() : '';
        if (clean && !groupMemberBooks.includes(clean)) {
          groupMemberBooks.push(clean);
        }
      }
    }
  }

  const chatBook = String(ctx?.chatMetadata?.world_info || '').trim();
  const personaLoreInfo = resolveActivePersonaLorebook(ctx, { doc });
  const rawPersonaBook = personaLoreInfo.effectiveLorebook;
  const chatKey = getChatBindingKey(ctx);
  const chatBoundBooks = worldStudio && chatKey ? getChatWorldBooks(worldStudio, chatKey) : [];
  const managedGlobalBooks = Array.isArray(worldStudio?.managedGlobalBooks)
    ? [...new Set(worldStudio.managedGlobalBooks.map(s => String(s || '').trim()).filter(Boolean))]
    : [];

  // 4. 聚合生效世界书映射表（保留多来源徽章与最高优先级主标签）
  // 关键兼容：当角色卡/聊天记录里的书名含 `<`、`>`、`:` 等非法文件名字符时，服务端落盘与 `world_names`
  // 会按 `sanitize-filename` 自动剥离特殊符号，此处通过 `matchExistingWorldBookName` 归一化到真实磁盘名，
  // 杜绝原生面板可见而伴侣面板误判“缺失书目”不显示条目的问题。
  const activeMap = new Map();
  const hasKnownLibrary = seenNames.size > 0;
  const resolveCanonicalName = rawBookName => {
    const clean = typeof rawBookName === 'string' ? rawBookName.trim() : '';
    if (!clean) return '';
    if (!hasKnownLibrary) return clean;
    return matchExistingWorldBookName(clean, worldNames);
  };

  const rawPrimaryCharBook = primaryCharBook;
  const matchedPrimaryCharBook = rawPrimaryCharBook ? resolveCanonicalName(rawPrimaryCharBook) : '';
  primaryCharBook = matchedPrimaryCharBook || rawPrimaryCharBook;
  const matchedPersonaBook = rawPersonaBook ? resolveCanonicalName(rawPersonaBook) : '';
  const personaBook = matchedPersonaBook || rawPersonaBook;

  const canonicalChatBoundSet = new Set();
  for (const b of chatBoundBooks) {
    const c = resolveCanonicalName(b);
    if (c) canonicalChatBoundSet.add(c);
  }
  const canonicalManagedSet = new Set();
  for (const b of managedGlobalBooks) {
    const c = resolveCanonicalName(b) || b;
    if (c) canonicalManagedSet.add(c);
  }

  const recordActive = (bookName, sourceKey) => {
    const clean = typeof bookName === 'string' ? bookName.trim() : '';
    if (!clean) return;
    const canonical = resolveCanonicalName(clean);
    // 若世界书名录已加载且磁盘上根本不存在该书，不计入真生效列表（避免死链误导）
    if (hasKnownLibrary && !canonical) return;
    const finalName = canonical || clean;

    let item = activeMap.get(finalName);
    if (!item) {
      item = {
        name: finalName,
        sources: [],
      };
      activeMap.set(finalName, item);
    }
    if (!item.sources.includes(sourceKey)) {
      item.sources.push(sourceKey);
    }
  };

  if (rawPrimaryCharBook) recordActive(rawPrimaryCharBook, 'char_primary');
  for (const b of extraCharBooks) recordActive(b, 'char_extra');
  if (chatBook) recordActive(chatBook, 'chat');
  for (const b of chatBoundBooks) recordActive(b, 'chat_bound');
  if (rawPersonaBook) recordActive(rawPersonaBook, 'persona');
  for (const b of globalBooks) {
    const canonical = resolveCanonicalName(b) || b;
    // 若该书仅由伴侣「本档绑定」自动挂入全局槽位（并非玩家主动开启的全局常驻书），徽章只展示「本档绑定」不重复显示「全局开启」
    if (canonicalChatBoundSet.has(canonical) && canonicalManagedSet.has(canonical)) {
      continue;
    }
    recordActive(b, 'global');
  }
  for (const b of groupMemberBooks) recordActive(b, 'group_member');

  const activeBooks = Array.from(activeMap.values()).map(item => {
    const sortedSources = [...item.sources].sort(
      (a, b) => WI_SOURCE_PRIORITY.indexOf(a) - WI_SOURCE_PRIORITY.indexOf(b),
    );
    const primarySource = sortedSources[0] || 'global';
    const sourceLabels = sortedSources.map(src => WI_SOURCE_LABELS[src] || src);
    return {
      name: item.name,
      sources: sortedSources,
      primarySource,
      sourceLabels,
      badgeLabel: sourceLabels[0] || '生效中',
      isPrimaryCharBook: sortedSources.includes('char_primary'),
      isChatBound: sortedSources.includes('chat_bound'),
      isPersonaBook: sortedSources.includes('persona'),
      isGlobal: sortedSources.includes('global'),
    };
  });

  // 默认选中策略：角色主书（且存在于书库）> 第一本正在生效的世界书 > 空
  let defaultBookName = '';
  if (matchedPrimaryCharBook) {
    defaultBookName = matchedPrimaryCharBook;
  } else if (primaryCharBook && !hasKnownLibrary) {
    defaultBookName = primaryCharBook;
  } else if (activeBooks.length > 0) {
    defaultBookName = activeBooks[0].name;
  }

  const missingPrimaryCharBook =
    Boolean(rawPrimaryCharBook) && hasKnownLibrary && !matchedPrimaryCharBook
      ? rawPrimaryCharBook
      : '';

  const permanentGlobalBooks = globalBooks.filter(b => {
    const canonical = resolveCanonicalName(b) || b;
    return !canonicalManagedSet.has(canonical);
  });

  return {
    isSingleChar,
    isGroup,
    chatKey,
    worldNames,
    globalBooks,
    permanentGlobalBooks,
    managedGlobalBooks,
    chatBoundBooks,
    primaryCharBook,
    rawPrimaryCharBook,
    missingPrimaryCharBook,
    extraCharBooks,
    chatBook,
    personaBook,
    groupMemberBooks,
    activeBooks,
    activeBookNames: activeBooks.map(b => b.name),
    defaultBookName,
  };
}

/**
 * 诊断某本被选中查看的世界书当前是否真生效：
 * 若未绑定角色/聊天且未全局开启，立即产出防假生效琥珀色预警与一键启用动作建议。
 */
export function inspectWorldBookActivation(bookName, activationState) {
  const clean = typeof bookName === 'string' ? bookName.trim() : '';
  const hasActiveChat = Boolean(activationState?.isSingleChar || activationState?.isGroup);
  if (!clean) {
    return {
      bookName: '',
      isActive: false,
      needsActivationWarning: false,
      warningText: '',
      sources: [],
      sourceLabels: [],
      badgeLabel: '',
      isChatBook: false,
      canBindToChar: Boolean(activationState?.isSingleChar),
      canBindToChat: hasActiveChat,
      canEnableGlobal: false,
    };
  }

  const hit = (activationState?.activeBooks || []).find(item => item.name === clean) || null;
  if (hit) {
    const isChatBook = hit.sources.includes('chat');
    return {
      bookName: clean,
      isActive: true,
      needsActivationWarning: false,
      warningText: '',
      sources: hit.sources,
      sourceLabels: hit.sourceLabels,
      badgeLabel: hit.badgeLabel,
      isChatBook,
      canBindToChar: Boolean(activationState?.isSingleChar) && !hit.isPrimaryCharBook,
      canBindToChat: hasActiveChat && !isChatBook,
      canEnableGlobal: !hit.isGlobal,
    };
  }

  return {
    bookName: clean,
    isActive: false,
    needsActivationWarning: true,
    warningText: '该世界书当前未启用，修改内容不会发给 AI！',
    sources: [],
    sourceLabels: [],
    badgeLabel: '未启用',
    isChatBook: false,
    canBindToChar: Boolean(activationState?.isSingleChar),
    canBindToChat: hasActiveChat,
    canEnableGlobal: true,
  };
}

/**
 * 自检当前 OpenAI 对话预设的 `prompt_order` 中 `worldInfoBefore` 与 `worldInfoAfter` 占位槽是否双双被关闭。
 */
export function inspectPresetWorldInfoSlots({
  getContext,
  openAiModule = null,
} = {}) {
  const ctx = getContext?.();
  const mainApi = String(ctx?.mainApi || 'openai').trim().toLowerCase();
  const oai = ctx?.chatCompletionSettings;
  if (mainApi !== 'openai' || !oai || !Array.isArray(oai.prompts) || oai.prompts.length === 0) {
    return {
      applicable: false,
      beforeEnabled: true,
      afterEnabled: true,
      bothDisabled: false,
      warningText: '',
    };
  }

  const ordered = readOrderedPromptEntries(oai, {
    promptManager: openAiModule?.promptManager ?? undefined,
  });
  const beforeItem = ordered.entries.find(item => item.identifier === 'worldInfoBefore') || null;
  const afterItem = ordered.entries.find(item => item.identifier === 'worldInfoAfter') || null;

  if (!beforeItem && !afterItem) {
    return {
      applicable: false,
      beforeEnabled: true,
      afterEnabled: true,
      bothDisabled: false,
      warningText: '',
    };
  }

  const beforeEnabled = Boolean(beforeItem?.enabled);
  const afterEnabled = Boolean(afterItem?.enabled);
  const bothDisabled = !beforeEnabled && !afterEnabled;

  return {
    applicable: true,
    beforeExists: Boolean(beforeItem),
    afterExists: Boolean(afterItem),
    beforeEnabled,
    afterEnabled,
    bothDisabled,
    warningText: bothDisabled
      ? '当前预设关闭了「世界书」占位槽，前后置条目无法生效'
      : '',
  };
}

/**
 * 一键修复开启当前预设的 `worldInfoBefore` 与 `worldInfoAfter` 占位槽，并同步宿主 `promptManager` 与预设文件。
 */
export async function enablePresetWorldInfoSlots({
  getContext,
  openAiModule = null,
  fetchImpl = globalThis.fetch,
  doc = globalThis.document,
} = {}) {
  const ctx = getContext?.();
  const oai = ctx?.chatCompletionSettings;
  if (!oai || typeof oai !== 'object') {
    return { ok: false, reason: 'no_oai_settings' };
  }

  const mod = openAiModule || (await primeHostOpenAiModule({ doc }));
  const pm = mod?.promptManager || null;

  const toggledIds = [];
  for (const slotId of ['worldInfoBefore', 'worldInfoAfter']) {
    const exists = (oai.prompts || []).some(p => p && p.identifier === slotId);
    if (exists) {
      const res = togglePromptEntryEnabled(oai, slotId, true, { promptManager: pm });
      if (res === true) {
        toggledIds.push(slotId);
      }
    }
  }

  await syncHostPromptManagerAndSettings({
    getContext,
    promptManager: pm,
    openAiModule: mod,
    immediateRender: true,
    doc,
  });

  // 若当前处于正式命名预设，顺手落盘保存，避免切预设后又掉回关闭态
  const hostState = getHostPresetState({ getContext, openAiModule: mod, doc });
  if (!hostState.isGuiPreset && hostState.activePreset && typeof fetchImpl === 'function') {
    const snap = captureCurrentPresetSnapshot({ getContext, openAiModule: mod, doc });
    if (snap?.payload) {
      try {
        await saveHostPreset(hostState.activePreset, snap.payload, {
          getContext,
          openAiModule: mod,
          fetchImpl,
          updateDropdown: false,
          selectSaved: false,
          doc,
        });
      } catch {
        // 内存态已实时生效，忽略离线环境无后端时的落盘异常
      }
    }
  }

  return {
    ok: true,
    toggledIds,
  };
}

/**
 * 确保新创建或引用的世界书已在内存 `world_names` 与原生 `#world_info` / `#world_editor_select` 下拉框中建立一致下标，
 * 对齐 `D:\ST\SillyTavern\public\scripts\world-info.js` 中 `world_names.includes(name)` 与 `onWorldInfoChange` 下标查表契约。
 */
function findCanonicalWorldIndexAndName(target, { ctx = null, wiMod = null } = {}) {
  const clean = typeof target === 'string' ? target.trim() : '';
  if (!clean) return { worldIdx: -1, canonicalName: '' };

  const searchList = list => {
    if (!Array.isArray(list)) return null;
    const exactIdx = list.indexOf(clean);
    if (exactIdx !== -1) return { worldIdx: exactIdx, canonicalName: list[exactIdx] };
    for (let i = 0; i < list.length; i += 1) {
      if (typeof list[i] === 'string' && list[i].trim() === clean) {
        return { worldIdx: i, canonicalName: list[i] };
      }
    }
    return null;
  };

  const fromWiMod = searchList(wiMod?.world_names);
  if (fromWiMod) return fromWiMod;

  if (typeof ctx?.getWorldInfoNames === 'function') {
    try {
      const fromHost = searchList(ctx.getWorldInfoNames());
      if (fromHost) return fromHost;
    } catch {
      // ignore
    }
  }

  const fromCtx = searchList(ctx?.worldNames);
  if (fromCtx) return fromCtx;

  return { worldIdx: -1, canonicalName: clean };
}

function findMatchingWorldOption(selectEl, target, worldIdx = -1) {
  if (!selectEl?.options) return null;
  const idxStr = worldIdx >= 0 ? String(worldIdx) : '';
  let byText = null;
  for (let i = 0; i < selectEl.options.length; i += 1) {
    const opt = selectEl.options[i];
    const val = String(opt?.value ?? '');
    if (idxStr && val === idxStr) {
      return opt;
    }
    if (!byText) {
      const text = String(opt?.textContent ?? opt?.text ?? '').trim();
      if (text === target) {
        byText = opt;
      }
    }
  }
  return byText;
}

function syncGlobalSelectedArraysDirect(entries, { ctx = null, wiMod = null } = {}) {
  const syncArray = arr => {
    if (!Array.isArray(arr)) return false;
    let mutated = false;
    for (const { target, canonicalName, enabled } of entries) {
      const existingIndices = [];
      for (let i = 0; i < arr.length; i += 1) {
        if (String(arr[i] || '').trim() === target) {
          existingIndices.push(i);
        }
      }
      if (enabled && existingIndices.length === 0) {
        arr.push(canonicalName || target);
        mutated = true;
      } else if (!enabled && existingIndices.length > 0) {
        for (let k = existingIndices.length - 1; k >= 0; k -= 1) {
          arr.splice(existingIndices[k], 1);
        }
        mutated = true;
      }
    }
    return mutated;
  };

  let changed = false;
  if (Array.isArray(wiMod?.selected_world_info)) {
    changed = syncArray(wiMod.selected_world_info) || changed;
  }
  if (
    Array.isArray(wiMod?.world_info?.globalSelect) &&
    wiMod.world_info.globalSelect !== wiMod?.selected_world_info
  ) {
    changed = syncArray(wiMod.world_info.globalSelect) || changed;
  }
  if (
    Array.isArray(ctx?.worldInfo?.globalSelect) &&
    ctx.worldInfo.globalSelect !== wiMod?.selected_world_info &&
    ctx.worldInfo.globalSelect !== wiMod?.world_info?.globalSelect
  ) {
    changed = syncArray(ctx.worldInfo.globalSelect) || changed;
  }
  return changed;
}

function areEntriesAlignedInSelected(entries, wiMod) {
  if (!Array.isArray(wiMod?.selected_world_info)) return true;
  for (const { target, enabled } of entries) {
    const present = wiMod.selected_world_info.some(n => String(n || '').trim() === target);
    if (present !== Boolean(enabled)) return false;
  }
  return true;
}

function ensureWorldBookRegisteredInMemoryAndDom(
  bookName,
  { ctx = null, wiMod = null, doc = globalThis.document } = {},
) {
  const target = typeof bookName === 'string' ? bookName.trim() : '';
  if (!target) return -1;

  let { worldIdx, canonicalName } = findCanonicalWorldIndexAndName(target, { ctx, wiMod });

  if (worldIdx === -1) {
    if (Array.isArray(wiMod?.world_names)) {
      wiMod.world_names.push(target);
      worldIdx = wiMod.world_names.length - 1;
      canonicalName = target;
    }
    if (Array.isArray(ctx?.worldNames) && !ctx.worldNames.some(n => String(n || '').trim() === target)) {
      ctx.worldNames.push(canonicalName || target);
    }
  } else if (
    Array.isArray(ctx?.worldNames) &&
    !ctx.worldNames.some(n => String(n || '').trim() === target)
  ) {
    ctx.worldNames.push(canonicalName || target);
  }

  if (!doc || typeof doc.getElementById !== 'function' || typeof doc.createElement !== 'function') {
    return worldIdx;
  }

  for (const selectId of ['world_info', 'world_editor_select']) {
    const selectEl = doc.getElementById(selectId);
    if (!selectEl?.options) continue;
    let matchedOpt = findMatchingWorldOption(selectEl, target, worldIdx);
    let nonEmptyCount = 0;
    for (let i = 0; i < selectEl.options.length; i += 1) {
      const opt = selectEl.options[i];
      if (String(opt?.value ?? '') !== '') nonEmptyCount += 1;
    }
    const resolvedVal = String(worldIdx >= 0 ? worldIdx : nonEmptyCount);
    if (!matchedOpt) {
      const opt = doc.createElement('option');
      opt.value = resolvedVal;
      opt.textContent = canonicalName || target;
      opt.selected = false;
      selectEl.appendChild?.(opt);
    } else if (worldIdx >= 0 && String(matchedOpt.value) !== String(worldIdx)) {
      matchedOpt.value = String(worldIdx);
    }
  }

  return worldIdx;
}

/**
 * 一键勾选或取消某本世界书的「全局启用」状态：
 * 精准同步原生 `#world_info` `<select multiple>` 的 `<option selected>` 并触发 `change` 事件；
 * 触发后实时校验酒馆 `selected_world_info` 落盘结果，若第三方插件改写/拦截 `#world_info` 导致未生效，
 * 自动降级直调 `onWorldInfoChange` 或直写 `selected_world_info` + 落盘，彻底杜绝“点了没反应”！
 */
export function setGlobalWorldBookEnabled(
  bookName,
  enabled,
  {
    getContext,
    worldInfoModule = null,
    doc = globalThis.document,
  } = {},
) {
  const target = typeof bookName === 'string' ? bookName.trim() : '';
  if (!target) return { ok: false, reason: 'empty_name' };

  const nextFlag = Boolean(enabled);
  const ctx = getContext?.();
  const wiMod = worldInfoModule || cachedHostWorldInfoMod;
  const selectEl = doc?.getElementById?.('world_info') || null;
  const EventCtor =
    globalThis.Event ||
    class MockEvent {
      constructor(type) {
        this.type = type;
      }
    };

  if (nextFlag) {
    ensureWorldBookRegisteredInMemoryAndDom(target, { ctx, wiMod, doc });
  }

  const { worldIdx, canonicalName } = findCanonicalWorldIndexAndName(target, { ctx, wiMod });
  const matchedOption = findMatchingWorldOption(selectEl, target, worldIdx);
  if (matchedOption) {
    matchedOption.selected = nextFlag;
  }

  let handledByJQuery = false;
  if (selectEl && typeof globalThis.$ === 'function') {
    try {
      globalThis.$(selectEl).trigger('change');
      handledByJQuery = true;
    } catch {
      handledByJQuery = false;
    }
  }

  if (selectEl && !handledByJQuery) {
    selectEl.dispatchEvent?.(new EventCtor('change', { bubbles: true }));
  }

  const entries = [{ target, canonicalName, enabled: nextFlag }];
  let needsDirectSync = !handledByJQuery;

  // 写后实时核验：防止第三方世界书插件劫持/替换 #world_info 或拦截 change 导致假成功
  if (!needsDirectSync && Array.isArray(wiMod?.selected_world_info) && !areEntriesAlignedInSelected(entries, wiMod)) {
    if (matchedOption && typeof wiMod?.onWorldInfoChange === 'function') {
      try {
        wiMod.onWorldInfoChange('__notSlashCommand__');
      } catch {
        // fallback below
      }
    }
    if (!areEntriesAlignedInSelected(entries, wiMod)) {
      needsDirectSync = true;
    }
  }

  if (needsDirectSync) {
    const mutated = syncGlobalSelectedArraysDirect(entries, { ctx, wiMod });
    ctx?.saveSettingsDebounced?.();
    if (mutated && ctx?.eventTypes?.WORLDINFO_SETTINGS_UPDATED && typeof ctx?.eventSource?.emit === 'function') {
      try {
        void ctx.eventSource.emit(ctx.eventTypes.WORLDINFO_SETTINGS_UPDATED);
      } catch {
        // ignore
      }
    }
  }

  return {
    ok: true,
    bookName: target,
    enabled: nextFlag,
  };
}

/**
 * 批量勾选或取消多本世界书的「全局启用」状态：
 * 一次性同步原生 `#world_info` `<select multiple>` 的所有目标 `<option selected>`，仅触发一次 `change` 事件与落盘，
 * 并带写后核验与防第三方插件劫持兜底。
 */
export function setGlobalWorldBooksBatch(
  changes,
  {
    getContext,
    worldInfoModule = null,
    doc = globalThis.document,
  } = {},
) {
  const list = Array.isArray(changes) ? changes : [];
  const changeMap = new Map();
  for (const item of list) {
    const name = typeof item?.bookName === 'string' ? item.bookName.trim() : '';
    if (!name) continue;
    changeMap.set(name, Boolean(item.enabled));
  }
  if (changeMap.size === 0) {
    return { ok: false, reason: 'empty_batch', count: 0 };
  }

  const ctx = getContext?.();
  const wiMod = worldInfoModule || cachedHostWorldInfoMod;
  const selectEl = doc?.getElementById?.('world_info') || null;
  const EventCtor =
    globalThis.Event ||
    class MockEvent {
      constructor(type) {
        this.type = type;
      }
    };

  const entries = [];
  let matchedAnyOption = false;
  for (const [name, nextFlag] of changeMap.entries()) {
    if (nextFlag) {
      ensureWorldBookRegisteredInMemoryAndDom(name, { ctx, wiMod, doc });
    }
    const { worldIdx, canonicalName } = findCanonicalWorldIndexAndName(name, { ctx, wiMod });
    const matchedOpt = findMatchingWorldOption(selectEl, name, worldIdx);
    if (matchedOpt) {
      matchedOpt.selected = nextFlag;
      matchedAnyOption = true;
    }
    entries.push({ target: name, canonicalName, enabled: nextFlag });
  }

  let handledByJQuery = false;
  if (selectEl && typeof globalThis.$ === 'function') {
    try {
      globalThis.$(selectEl).trigger('change');
      handledByJQuery = true;
    } catch {
      handledByJQuery = false;
    }
  }

  if (selectEl && !handledByJQuery) {
    selectEl.dispatchEvent?.(new EventCtor('change', { bubbles: true }));
  }

  let needsDirectSync = !handledByJQuery;
  if (!needsDirectSync && Array.isArray(wiMod?.selected_world_info) && !areEntriesAlignedInSelected(entries, wiMod)) {
    if (matchedAnyOption && typeof wiMod?.onWorldInfoChange === 'function') {
      try {
        wiMod.onWorldInfoChange('__notSlashCommand__');
      } catch {
        // fallback below
      }
    }
    if (!areEntriesAlignedInSelected(entries, wiMod)) {
      needsDirectSync = true;
    }
  }

  if (needsDirectSync) {
    const mutated = syncGlobalSelectedArraysDirect(entries, { ctx, wiMod });
    ctx?.saveSettingsDebounced?.();
    if (mutated && ctx?.eventTypes?.WORLDINFO_SETTINGS_UPDATED && typeof ctx?.eventSource?.emit === 'function') {
      try {
        void ctx.eventSource.emit(ctx.eventTypes.WORLDINFO_SETTINGS_UPDATED);
      } catch {
        // ignore
      }
    }
  }

  return {
    ok: true,
    count: changeMap.size,
  };
}

/**
 * 为当前单人角色绑定或解绑「角色主世界书」（`bookName = ''` 表示解绑），实时落盘并同步原生表单与高亮状态。
 */
export async function bindCharacterPrimaryWorldBook(
  bookName,
  {
    getContext,
    chid = null,
    avatar = '',
    worldInfoModule = null,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
  } = {},
) {
  const targetWorld = String(bookName || '').trim();
  const ctx = getContext?.();
  const wiMod = worldInfoModule || cachedHostWorldInfoMod;
  if (targetWorld) {
    ensureWorldBookRegisteredInMemoryAndDom(targetWorld, { ctx, wiMod, doc });
  }

  const saveRes = await saveCharacterProfilePatch(
    { world: targetWorld },
    { getContext, chid, avatar, fetchImpl, doc },
  );

  if (
    typeof wiMod?.setWorldInfoButtonClass === 'function' &&
    String(ctx?.characterId) === String(saveRes.chid)
  ) {
    try {
      wiMod.setWorldInfoButtonClass(saveRes.chid, Boolean(targetWorld));
    } catch {
      // ignore
    }
  }

  return {
    ok: true,
    world: targetWorld,
    chid: saveRes.chid,
    avatar: saveRes.avatar,
  };
}

/**
 * 为当前单人角色绑定或解绑「角色附加世界书」（原生 `world_info.charLore[].extraBooks` 多槽位）。
 * 优先调用官方 `charSetAuxWorlds(fileName, nextBooks)`，并同步维护内存 `charLore` 与防抖落盘。
 */
export async function setCharacterExtraWorldBookEnabled(
  bookName,
  enabled,
  {
    getContext,
    chid = null,
    worldInfoModule = null,
    doc = globalThis.document,
  } = {},
) {
  const targetWorld = String(bookName || '').trim();
  if (!targetWorld) {
    throw new Error('未指定要操作的世界书名称');
  }

  const ctx = getContext?.();
  const isGroup =
    ctx?.groupId !== undefined && ctx?.groupId !== null && String(ctx.groupId).trim() !== '';
  const resolvedChid =
    chid !== null && chid !== undefined
      ? chid
      : !isGroup && hasActiveChatSelection(ctx)
        ? ctx?.characterId
        : null;
  const char =
    resolvedChid !== null && resolvedChid !== undefined ? ctx?.characters?.[resolvedChid] : null;
  const rawAvatar = String(char?.avatar || '').trim();
  const fileName = rawAvatar.replace(/\.[^/.]+$/, '');
  if (!fileName) {
    throw new Error('请先进入单人角色对话后再绑定或解绑角色附加世界书');
  }

  const nextFlag = Boolean(enabled);
  const wiMod = worldInfoModule || cachedHostWorldInfoMod;
  if (nextFlag) {
    ensureWorldBookRegisteredInMemoryAndDom(targetWorld, { ctx, wiMod, doc });
  }

  const readExtraBooksFromLore = loreList => {
    const out = [];
    if (!Array.isArray(loreList)) return out;
    for (const item of loreList) {
      if (!item || typeof item.name !== 'string') continue;
      if (item.name === fileName || (rawAvatar && item.name === rawAvatar)) {
        for (const extra of Array.isArray(item.extraBooks) ? item.extraBooks : []) {
          const clean = typeof extra === 'string' ? extra.trim() : '';
          if (clean && !out.includes(clean)) out.push(clean);
        }
      }
    }
    return out;
  };

  const currentBooks = readExtraBooksFromLore(
    Array.isArray(wiMod?.world_info?.charLore)
      ? wiMod.world_info.charLore
      : Array.isArray(ctx?.worldInfo?.charLore)
        ? ctx.worldInfo.charLore
        : [],
  );

  const nextBooks = nextFlag
    ? currentBooks.includes(targetWorld)
      ? [...currentBooks]
      : [...currentBooks, targetWorld]
    : currentBooks.filter(b => b !== targetWorld);

  const syncCharLoreTarget = hostObj => {
    if (!hostObj || typeof hostObj !== 'object') return;
    const list = Array.isArray(hostObj.charLore) ? hostObj.charLore : [];
    const filtered = list.filter(
      item => !(item && (item.name === fileName || (rawAvatar && item.name === rawAvatar))),
    );
    if (nextBooks.length > 0) {
      filtered.push({ name: fileName, extraBooks: [...nextBooks] });
    }
    hostObj.charLore = filtered;
  };

  let handledByNative = false;
  if (typeof wiMod?.charSetAuxWorlds === 'function') {
    try {
      wiMod.charSetAuxWorlds(fileName, nextBooks);
      handledByNative = true;
    } catch {
      handledByNative = false;
    }
  }

  if (!handledByNative) {
    if (wiMod?.world_info && typeof wiMod.world_info === 'object') {
      syncCharLoreTarget(wiMod.world_info);
    }
    if (ctx?.worldInfo && typeof ctx.worldInfo === 'object' && ctx.worldInfo !== wiMod?.world_info) {
      syncCharLoreTarget(ctx.worldInfo);
    }
    ctx?.saveSettingsDebounced?.();
  } else if (
    ctx?.worldInfo &&
    typeof ctx.worldInfo === 'object' &&
    ctx.worldInfo !== wiMod?.world_info
  ) {
    syncCharLoreTarget(ctx.worldInfo);
  }

  const hasPrimary = Boolean(String(char?.data?.extensions?.world || '').trim());
  if (typeof wiMod?.setWorldInfoButtonClass === 'function') {
    try {
      wiMod.setWorldInfoButtonClass(resolvedChid, hasPrimary || nextBooks.length > 0);
    } catch {
      // ignore
    }
  }

  const evtTypes = ctx?.eventTypes || ctx?.event_types;
  if (evtTypes?.WORLDINFO_SETTINGS_UPDATED && typeof ctx?.eventSource?.emit === 'function') {
    try {
      await ctx.eventSource.emit(evtTypes.WORLDINFO_SETTINGS_UPDATED);
    } catch {
      // ignore
    }
  }

  return {
    ok: true,
    bookName: targetWorld,
    enabled: nextFlag,
    extraBooks: nextBooks,
    chid: resolvedChid,
    fileName,
  };
}

/**
 * 为当前聊天存档绑定或解绑「聊天世界书」（`chat_metadata.world_info`，每条存档原生单槽位）。
 * 同步写入宿主 `ctx.chatMetadata.world_info`、调用 `saveMetadata()` 落盘并通知宿主世界书更新事件。
 */
export async function bindChatWorldBook(
  bookName,
  {
    getContext,
    worldInfoModule = null,
    scriptModule = null,
    doc = globalThis.document,
  } = {},
) {
  const ctx = getContext?.();
  if (!ctx || !hasActiveChatSelection(ctx)) {
    throw new Error('请先进入任意角色或群聊对话后再绑定聊天世界书');
  }

  const targetWorld = String(bookName || '').trim();
  const wiMod = worldInfoModule || cachedHostWorldInfoMod;
  if (targetWorld) {
    ensureWorldBookRegisteredInMemoryAndDom(targetWorld, { ctx, wiMod, doc });
  }

  if (!ctx.chatMetadata || typeof ctx.chatMetadata !== 'object') {
    ctx.chatMetadata = {};
  }

  if (targetWorld) {
    ctx.chatMetadata.world_info = targetWorld;
  } else {
    delete ctx.chatMetadata.world_info;
  }

  try {
    const loreBtns = doc?.querySelectorAll?.('.chat_lorebook_button');
    if (loreBtns) {
      for (const btn of loreBtns) {
        btn?.classList?.toggle?.('world_set', Boolean(targetWorld));
      }
    }
  } catch {
    // ignore DOM sync errors
  }

  let saved = false;
  if (typeof ctx.saveMetadata === 'function') {
    await ctx.saveMetadata();
    saved = true;
  } else if (typeof scriptModule?.saveMetadata === 'function') {
    await scriptModule.saveMetadata();
    saved = true;
  } else if (typeof ctx.saveMetadataDebounced === 'function') {
    ctx.saveMetadataDebounced();
    saved = true;
  } else {
    const href = resolveHostAssetUrl('script.js', doc);
    if (href && /^https?:\/\//i.test(href)) {
      try {
        const mod = await import(href);
        if (typeof mod?.saveMetadata === 'function') {
          await mod.saveMetadata();
          saved = true;
        }
      } catch {
        // ignore offline fallback
      }
    }
  }

  const evtTypes = ctx.eventTypes || ctx.event_types;
  if (evtTypes?.WORLDINFO_SETTINGS_UPDATED && typeof ctx.eventSource?.emit === 'function') {
    try {
      await ctx.eventSource.emit(evtTypes.WORLDINFO_SETTINGS_UPDATED);
    } catch {
      // ignore
    }
  }

  const memoryCoexistHint = Boolean(ctx?.extensionSettings?.yantai?.controlEnabled === true);
  return {
    ok: true,
    chatBook: targetWorld,
    saved,
    memoryCoexistHint,
  };
}

// ============================================================================
// 三、世界书读写落盘、新建世界书、蓝绿灯条目 CRUD 与防串书自动持久化队列
// ============================================================================

function hasNonEmptyWorldEntries(data) {
  return Boolean(
    data &&
      typeof data === 'object' &&
      data.entries &&
      typeof data.entries === 'object' &&
      Object.keys(data.entries).length > 0,
  );
}

function collectKnownHostWorldNames({ wiMod = null, ctx = null, doc = globalThis.document } = {}) {
  const names = [];
  const seen = new Set();
  const add = raw => {
    if (typeof raw !== 'string' || !raw.trim() || seen.has(raw)) return;
    seen.add(raw);
    names.push(raw);
  };
  if (Array.isArray(wiMod?.world_names)) {
    for (const n of wiMod.world_names) add(n);
  }
  if (typeof ctx?.getWorldInfoNames === 'function') {
    try {
      const hostNames = ctx.getWorldInfoNames();
      if (Array.isArray(hostNames)) {
        for (const n of hostNames) add(n);
      }
    } catch {
      // ignore
    }
  }
  const domState = readWorldSelectStateFromDom(doc);
  for (const n of domState.names) add(n);
  if (Array.isArray(ctx?.worldNames)) {
    for (const n of ctx.worldNames) add(n);
  }
  return names;
}

/**
 * 读取指定世界书数据（优先走官方 `loadWorldInfo(bookName)` 并深拷贝隔离工作副本，离线回退 `/api/worldinfo/get`）：
 * - 严格保留含首尾空格/全角空格/特殊符号的真实磁盘书名；
 * - 酒馆 `/api/worldinfo/get` 找不到文件时会返回 HTTP 200 `{ entries: {} }` 并写入 `worldInfoCache`，
 *   因此遇到 0 条目空壳时会继续尝试剩余候选书名，并在必要时绕过 `worldInfoCache` 直查一次 `/api/worldinfo/get` 防止假空！
 */
export async function loadHostWorldBook(
  bookName,
  {
    getContext,
    worldInfoModule = null,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    bypassCache = false,
  } = {},
) {
  const rawInput = typeof bookName === 'string' ? bookName : '';
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const ctx = getContext?.();
  const wiMod =
    worldInfoModule || cachedHostWorldInfoMod || (await primeHostWorldInfoModule({ doc }));

  const knownWorldNames = collectKnownHostWorldNames({ wiMod, ctx, doc });
  const matchedTarget = matchExistingWorldBookName(rawInput, knownWorldNames);
  const sanitizedTarget = sanitizeHostWorldBookName(trimmed);
  const loadCandidates = [];
  for (const cand of [matchedTarget, rawInput, trimmed, sanitizedTarget]) {
    if (cand && cand.trim() && !loadCandidates.includes(cand)) {
      loadCandidates.push(cand);
    }
  }

  if (bypassCache && wiMod?.worldInfoCache && typeof wiMod.worldInfoCache.delete === 'function') {
    for (const cand of loadCandidates) {
      try {
        wiMod.worldInfoCache.delete(cand);
      } catch {
        // ignore
      }
    }
  }

  const hostLoadFn =
    typeof wiMod?.loadWorldInfo === 'function'
      ? wiMod.loadWorldInfo.bind(wiMod)
      : typeof ctx?.loadWorldInfo === 'function'
        ? ctx.loadWorldInfo.bind(ctx)
        : null;

  let emptyFallback = null;

  if (hostLoadFn) {
    for (const cand of loadCandidates) {
      const loaded = await hostLoadFn(cand);
      if (loaded && typeof loaded === 'object') {
        const cloned = structuredClone(loaded);
        if (!cloned.entries || typeof cloned.entries !== 'object') {
          cloned.entries = {};
        }
        if (hasNonEmptyWorldEntries(cloned)) {
          return cloned;
        }
        if (!emptyFallback) {
          emptyFallback = cloned;
        }
      }
    }
  }

  // 若 hostLoadFn 未命中非空条目（可能是名称差异或宿主 worldInfoCache 曾缓存了 0 条目空壳），直查 `/api/worldinfo/get` 复核
  if (typeof fetchImpl === 'function') {
    const headers =
      typeof ctx?.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };

    for (const cand of loadCandidates.slice(0, 4)) {
      let res = null;
      try {
        res = await fetchImpl(resolveEndpointHref('api/worldinfo/get', doc), {
          method: 'POST',
          headers,
          body: JSON.stringify({ name: cand }),
          cache: 'no-cache',
        });
      } catch {
        continue;
      }
      if (!res?.ok) continue;

      let data = null;
      try {
        data = await res.json();
      } catch {
        continue;
      }
      if (!data || typeof data !== 'object') continue;
      if (!data.entries || typeof data.entries !== 'object') {
        data.entries = {};
      }
      if (hasNonEmptyWorldEntries(data)) {
        wiMod?.worldInfoCache?.set?.(cand, structuredClone(data));
        if (rawInput && rawInput !== cand && wiMod?.worldInfoCache?.has?.(rawInput)) {
          const cachedRaw = wiMod.worldInfoCache.get(rawInput);
          if (!hasNonEmptyWorldEntries(cachedRaw)) {
            wiMod.worldInfoCache.set(rawInput, structuredClone(data));
          }
        }
        return structuredClone(data);
      }
      if (!emptyFallback) {
        emptyFallback = structuredClone(data);
        wiMod?.worldInfoCache?.set?.(cand, structuredClone(data));
      }
    }
  }

  return emptyFallback;
}

/**
 * 判断保存世界书时抛出的错误是否属于 TauriTavern (TT) 乐观锁版本冲突（HTTP 409 Conflict）：
 * 典型场景为角色卡脚本（如开场白/变量「世界书开关」）在后台修改了同一本世界书，导致磁盘版本前推。
 */
export function isWorldBookConflictError(err) {
  if (!err) return false;
  const status = Number(err?.status ?? err?.cause?.status ?? err?.response?.status ?? 0);
  if (status === 409) return true;
  const msg = String(err?.message || err || '');
  return /\b409\b|\bconflict\b|changed\s+since\s+it\s+was\s+opened/i.test(msg);
}

function deepEqualWorldBookValue(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqualWorldBookValue(a[i], b[i])) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqualWorldBookValue(a[k], b[k])) return false;
  }
  return true;
}

const WORLD_BOOK_META_REVISION_KEY_RE = /^(?:revision|rev|etag|version|updatedAt|updated_at|mtime|hash|checksum)$/i;

/**
 * 世界书 409 乐观锁冲突三路增量合并：
 * - 以服务端刚拉回的 `freshBook` 为底稿，100% 保留 TT 内部版本号/revision 元数据及外部脚本刚改动过的其他条目；
 * - 仅对比 `baseBook → localBook` 中用户本次真改动过的条目（新增/删除/开关 `disable` 或字段编辑），精准合并到 `freshBook`。
 */
export function mergeWorldBookConflictPatch(baseBook, localBook, freshBook) {
  const merged =
    freshBook && typeof freshBook === 'object' ? structuredClone(freshBook) : { entries: {} };
  if (!merged.entries || typeof merged.entries !== 'object') {
    merged.entries = {};
  }

  const baseEntries =
    baseBook?.entries && typeof baseBook.entries === 'object' ? baseBook.entries : {};
  const localEntries =
    localBook?.entries && typeof localBook.entries === 'object' ? localBook.entries : {};

  let appliedChangeCount = 0;

  // 1. 删除用户本次删除的条目
  for (const uid of Object.keys(baseEntries)) {
    if (!Object.prototype.hasOwnProperty.call(localEntries, uid)) {
      if (Object.prototype.hasOwnProperty.call(merged.entries, uid)) {
        delete merged.entries[uid];
        appliedChangeCount += 1;
      }
    }
  }

  const findNextFreeNumericUid = () => {
    let maxUid = -1;
    for (const k of Object.keys(merged.entries)) {
      const n = Number(k);
      if (Number.isInteger(n) && n > maxUid) maxUid = n;
      const entryUid = Number(merged.entries[k]?.uid);
      if (Number.isInteger(entryUid) && entryUid > maxUid) maxUid = entryUid;
    }
    return maxUid + 1;
  };

  // 2. 新增用户本次新建的条目（若外部脚本恰好占用了同数字 uid，自动分配新 uid 避免互踩）
  for (const uid of Object.keys(localEntries)) {
    if (Object.prototype.hasOwnProperty.call(baseEntries, uid)) continue;
    const added = structuredClone(localEntries[uid]);
    if (Object.prototype.hasOwnProperty.call(merged.entries, uid)) {
      const nextUid = findNextFreeNumericUid();
      if (added && typeof added === 'object') {
        added.uid = nextUid;
      }
      merged.entries[String(nextUid)] = added;
    } else {
      merged.entries[uid] = added;
    }
    appliedChangeCount += 1;
  }

  // 3. 按字段粒度合并用户修改过的既有条目（例如用户仅切了单条 disable 开关，绝不冲掉脚本改动过的其他条目/字段）
  for (const uid of Object.keys(localEntries)) {
    if (!Object.prototype.hasOwnProperty.call(baseEntries, uid)) continue;
    const baseEntry = baseEntries[uid];
    const localEntry = localEntries[uid];
    if (!baseEntry || !localEntry || typeof baseEntry !== 'object' || typeof localEntry !== 'object') {
      continue;
    }
    const allFields = new Set([...Object.keys(baseEntry), ...Object.keys(localEntry)]);
    const changedFields = [];
    for (const field of allFields) {
      if (!deepEqualWorldBookValue(baseEntry[field], localEntry[field])) {
        changedFields.push(field);
      }
    }
    if (changedFields.length === 0) continue;

    if (
      Object.prototype.hasOwnProperty.call(merged.entries, uid) &&
      merged.entries[uid] &&
      typeof merged.entries[uid] === 'object'
    ) {
      for (const field of changedFields) {
        if (Object.prototype.hasOwnProperty.call(localEntry, field)) {
          merged.entries[uid][field] = structuredClone(localEntry[field]);
        } else {
          delete merged.entries[uid][field];
        }
      }
      appliedChangeCount += 1;
    } else if (changedFields.some(f => f !== 'disable')) {
      merged.entries[uid] = structuredClone(localEntry);
      appliedChangeCount += 1;
    }
  }

  // 4. 合并非 entries、非 revision 的顶层扩展字段改动（如世界书分组元数据）
  if (baseBook && typeof baseBook === 'object' && localBook && typeof localBook === 'object') {
    const topKeys = new Set([...Object.keys(baseBook), ...Object.keys(localBook)]);
    for (const k of topKeys) {
      if (k === 'entries' || WORLD_BOOK_META_REVISION_KEY_RE.test(k)) continue;
      if (!deepEqualWorldBookValue(baseBook[k], localBook[k])) {
        if (Object.prototype.hasOwnProperty.call(localBook, k)) {
          merged[k] = structuredClone(localBook[k]);
        } else {
          delete merged[k];
        }
        appliedChangeCount += 1;
      }
    }
  }

  return { merged, appliedChangeCount };
}

/**
 * 立即持久化保存指定世界书：
 * - 优先调用官方 `saveWorldInfo(bookName, clonedData, true)` 立即落盘并刷新宿主 `worldInfoCache`；
 * - 注意：按 `world-info.js` 官方契约，`saveWorldInfo` 内部 `worldInfoCache.set` 不做深拷贝，因此此处强制传入独立 `structuredClone` 副本！
 * - 兼容 TauriTavern (TT) 乐观锁 `409 Conflict`：若保存时撞上角色卡脚本并发改写导致的 409 冲突，
 *   自动清缓存拉取服务端最新版、用三路增量合并叠加本次用户修改并静默重试一次，杜绝旧快照死循环报错。
 */
export async function saveHostWorldBook(
  bookName,
  bookData,
  {
    getContext,
    worldInfoModule = null,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    baseSnapshot = null,
    onConflictMerged = null,
  } = {},
) {
  const rawInput = typeof bookName === 'string' ? bookName : '';
  const trimmed = rawInput.trim();
  if (!trimmed || !bookData || typeof bookData !== 'object') {
    throw new Error('无效的世界书名称或数据，无法保存');
  }

  const clonedPayload = structuredClone(bookData);
  if (!clonedPayload.entries || typeof clonedPayload.entries !== 'object') {
    clonedPayload.entries = {};
  }

  const ctx = getContext?.();
  const wiMod =
    worldInfoModule || cachedHostWorldInfoMod || (await primeHostWorldInfoModule({ doc }));

  const knownWorldNames = collectKnownHostWorldNames({ wiMod, ctx, doc });
  const target = matchExistingWorldBookName(rawInput, knownWorldNames) || rawInput;

  const hostSaveFn =
    typeof wiMod?.saveWorldInfo === 'function'
      ? wiMod.saveWorldInfo.bind(wiMod)
      : typeof ctx?.saveWorldInfo === 'function'
        ? ctx.saveWorldInfo.bind(ctx)
        : null;

  const performRawSave = async payload => {
    const safeCopy = structuredClone(payload);
    if (!safeCopy.entries || typeof safeCopy.entries !== 'object') {
      safeCopy.entries = {};
    }

    if (hostSaveFn) {
      await hostSaveFn(target, safeCopy, true);
      return safeCopy;
    }

    if (typeof fetchImpl !== 'function') {
      throw new Error('当前环境无法连接世界书保存接口');
    }

    const headers =
      typeof ctx?.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };

    const res = await fetchImpl(resolveEndpointHref('api/worldinfo/edit', doc), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: target,
        data: safeCopy,
      }),
    });

    if (!res?.ok) {
      const err = new Error(`保存世界书失败 (HTTP ${res?.status || 'ERR'})`);
      err.status = Number(res?.status || 0);
      throw err;
    }

    wiMod?.worldInfoCache?.set?.(target, safeCopy);
    const types = ctx?.eventTypes || ctx?.event_types;
    if (types?.WORLDINFO_UPDATED && typeof ctx?.eventSource?.emit === 'function') {
      try {
        await ctx.eventSource.emit(types.WORLDINFO_UPDATED, target, safeCopy);
      } catch {
        // ignore
      }
    }
    return safeCopy;
  };

  try {
    const savedData = await performRawSave(clonedPayload);
    return { ok: true, bookName: target, savedData };
  } catch (err) {
    if (!isWorldBookConflictError(err)) {
      throw err;
    }

    const freshBook = await loadHostWorldBook(target, {
      getContext,
      worldInfoModule: wiMod,
      fetchImpl,
      doc,
      bypassCache: true,
    }).catch(() => null);

    if (!freshBook || typeof freshBook !== 'object') {
      throw err;
    }

    if (baseSnapshot && typeof baseSnapshot === 'object') {
      const { merged, appliedChangeCount } = mergeWorldBookConflictPatch(
        baseSnapshot,
        clonedPayload,
        freshBook,
      );
      try {
        const retriedSaved = await performRawSave(merged);
        onConflictMerged?.(structuredClone(retriedSaved), {
          bookName: target,
          freshBook: structuredClone(freshBook),
          appliedChangeCount,
          resolved: true,
        });
        return {
          ok: true,
          bookName: target,
          conflictResolved: true,
          appliedChangeCount,
          savedData: retriedSaved,
        };
      } catch (retryErr) {
        onConflictMerged?.(structuredClone(freshBook), {
          bookName: target,
          freshBook: structuredClone(freshBook),
          appliedChangeCount: 0,
          resolved: false,
        });
        const friendly = new Error('世界书刚被角色卡脚本更新，已重新同步最新内容，请再操作一次');
        friendly.status = 409;
        friendly.cause = retryErr;
        throw friendly;
      }
    }

    onConflictMerged?.(structuredClone(freshBook), {
      bookName: target,
      freshBook: structuredClone(freshBook),
      appliedChangeCount: 0,
      resolved: false,
    });
    const friendly = new Error('世界书刚被外部脚本更新，已同步最新内容，请再操作一次');
    friendly.status = 409;
    friendly.cause = err;
    throw friendly;
  }
}

export function resolveUniqueWorldBookName(baseName, existingNames = []) {
  const stem = cleanWorldBookName(baseName) || '新建世界书';
  const lowerSet = new Set(
    (Array.isArray(existingNames) ? existingNames : []).map(n => String(n || '').trim().toLowerCase()),
  );
  if (!lowerSet.has(stem.toLowerCase())) {
    return stem;
  }
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${stem} (${i})`;
    if (!lowerSet.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return `${stem}_${Date.now().toString(36)}`;
}

/**
 * 新建一本世界书，优先调用官方 `createNewWorldInfo` / `updateWorldInfoList` 将书名正式注册进宿主内存 `world_names`
 * 及原生 `#world_info` / `#world_editor_select` 下拉框，确保无需刷新网页即可当场绑卡或开启全局被 `checkWorldInfo` 扫描生效！
 */
export async function createHostWorldBook(
  rawBookName = '',
  {
    bindToCurrentChar = false,
    bindToCurrentChat = false,
    enableGlobal = false,
    createStarterEntry = false,
    getContext,
    worldInfoModule = null,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
  } = {},
) {
  const ctx = getContext?.();
  const wiMod =
    worldInfoModule || cachedHostWorldInfoMod || (await primeHostWorldInfoModule({ doc }));
  const state = resolveWorldInfoActivationState({ getContext, worldInfoModule: wiMod, doc });
  const prevKnownSet = new Set(state.worldNames);

  const profile = readActiveCharacterProfile(ctx, { doc });
  const fallbackStem =
    profile.kind === 'char' && profile.name ? `${profile.name}设定集` : '新建世界书';
  let finalName = resolveUniqueWorldBookName(rawBookName || fallbackStem, state.worldNames);

  // 1. 优先走官方 createNewWorldInfo（内部自动执行 saveWorldInfo + updateWorldInfoList 写入模块级 world_names）
  let createdViaHost = false;
  if (typeof wiMod?.createNewWorldInfo === 'function') {
    try {
      createdViaHost = Boolean(await wiMod.createNewWorldInfo(finalName, { interactive: false }));
    } catch {
      createdViaHost = false;
    }
  }

  // 对齐后端可能发生的 getSanitizedFilename 规范化后真实注册书名
  const readLatestHostNames = () => {
    if (Array.isArray(wiMod?.world_names)) return wiMod.world_names;
    if (typeof ctx?.getWorldInfoNames === 'function') {
      try {
        const list = ctx.getWorldInfoNames();
        if (Array.isArray(list)) return list;
      } catch {
        // ignore
      }
    }
    return [];
  };

  if (createdViaHost) {
    const afterHostNames = readLatestHostNames();
    if (afterHostNames.length > 0 && !afterHostNames.includes(finalName)) {
      const newlyAdded = afterHostNames.find(n => n && !prevKnownSet.has(n));
      if (newlyAdded) {
        finalName = newlyAdded;
      }
    }
  }

  // 2. 准备初始条目并持久化（若尚未通过 createNewWorldInfo 注册，主动调用 updateWorldInfoList 刷新宿主 world_names）
  const initialData = { entries: {} };
  if (createStarterEntry) {
    createWorldInfoBookEntry(
      initialData,
      {
        comment: '核心世界观设定',
        constant: true,
        position: 0,
        content: '',
      },
      { worldInfoModule: wiMod },
    );
  }

  if (!createdViaHost || createStarterEntry) {
    await saveHostWorldBook(finalName, initialData, {
      getContext,
      worldInfoModule: wiMod,
      fetchImpl,
      doc,
    });

    if (!createdViaHost) {
      const updateListFn =
        typeof wiMod?.updateWorldInfoList === 'function'
          ? wiMod.updateWorldInfoList.bind(wiMod)
          : typeof ctx?.updateWorldInfoList === 'function'
            ? ctx.updateWorldInfoList.bind(ctx)
            : null;
      if (updateListFn) {
        try {
          await updateListFn();
          const refreshedNames = readLatestHostNames();
          if (refreshedNames.length > 0 && !refreshedNames.includes(finalName)) {
            const newlyAdded = refreshedNames.find(n => n && !prevKnownSet.has(n));
            if (newlyAdded) {
              finalName = newlyAdded;
            }
          }
        } catch {
          // ignore
        }
      }
    } else if (createStarterEntry && typeof ctx?.reloadWorldInfoEditor === 'function') {
      try {
        await ctx.reloadWorldInfoEditor(finalName, true);
      } catch {
        // ignore
      }
    }
  }

  // 3. 兜底确保内存 world_names 与原生 #world_info / #world_editor_select 下拉框 100% 同步注册
  ensureWorldBookRegisteredInMemoryAndDom(finalName, { ctx, wiMod, doc });

  if (bindToCurrentChar && profile.kind === 'char') {
    await bindCharacterPrimaryWorldBook(finalName, {
      getContext,
      chid: profile.chid,
      worldInfoModule: wiMod,
      fetchImpl,
      doc,
    });
  }

  if (bindToCurrentChat && hasActiveChatSelection(ctx)) {
    await bindChatWorldBook(finalName, {
      getContext,
      worldInfoModule: wiMod,
      doc,
    });
  }

  if (enableGlobal) {
    setGlobalWorldBookEnabled(finalName, true, {
      getContext,
      worldInfoModule: wiMod,
      doc,
    });
  }

  return {
    ok: true,
    bookName: finalName,
    boundToChar: Boolean(bindToCurrentChar && profile.kind === 'char'),
    boundToChat: Boolean(bindToCurrentChat && hasActiveChatSelection(ctx)),
    enabledGlobal: Boolean(enableGlobal),
  };
}

/**
 * 从内存 `world_names` / `selected_world_info` / `worldInfoCache`、原生 `#world_info` / `#world_editor_select`
 * 下拉框，以及受影响的角色主书绑定与 `AlertWI_` 导入锁中彻底清理已删除的世界书。
 */
function removeWorldBookFromMemoryAndDom(
  bookName,
  { ctx = null, wiMod = null, doc = globalThis.document } = {},
) {
  const target = typeof bookName === 'string' ? bookName.trim() : '';
  if (!target) return;

  wiMod?.worldInfoCache?.delete?.(target);

  if (Array.isArray(wiMod?.world_names)) {
    const idx = wiMod.world_names.indexOf(target);
    if (idx !== -1) wiMod.world_names.splice(idx, 1);
  }
  if (Array.isArray(ctx?.worldNames) && ctx.worldNames !== wiMod?.world_names) {
    const idx = ctx.worldNames.indexOf(target);
    if (idx !== -1) ctx.worldNames.splice(idx, 1);
  }
  if (Array.isArray(wiMod?.selected_world_info)) {
    const idx = wiMod.selected_world_info.indexOf(target);
    if (idx !== -1) wiMod.selected_world_info.splice(idx, 1);
  }
  if (Array.isArray(ctx?.worldInfo?.globalSelect) && ctx.worldInfo.globalSelect !== wiMod?.selected_world_info) {
    const idx = ctx.worldInfo.globalSelect.indexOf(target);
    if (idx !== -1) ctx.worldInfo.globalSelect.splice(idx, 1);
  }

  // 同步清理原生 #world_info / #world_editor_select 的 <option>，并对齐最新 world_names 下标
  if (doc && typeof doc.getElementById === 'function') {
    for (const selectId of ['world_info', 'world_editor_select']) {
      const selectEl = doc.getElementById(selectId);
      if (!selectEl?.options) continue;
      for (let i = selectEl.options.length - 1; i >= 0; i -= 1) {
        const opt = selectEl.options[i];
        const text = String(opt?.textContent ?? opt?.text ?? '').trim();
        if (text === target) {
          if (typeof opt.remove === 'function') {
            opt.remove();
          } else if (typeof selectEl.remove === 'function') {
            selectEl.remove(i);
          } else if (Array.isArray(selectEl.options)) {
            selectEl.options.splice(i, 1);
          }
        }
      }
      const latestNames = Array.isArray(wiMod?.world_names)
        ? wiMod.world_names
        : Array.isArray(ctx?.worldNames)
          ? ctx.worldNames
          : null;
      if (latestNames) {
        for (let i = 0; i < selectEl.options.length; i += 1) {
          const opt = selectEl.options[i];
          const text = String(opt?.textContent ?? opt?.text ?? '').trim();
          if (!text || String(opt?.value ?? '') === '') continue;
          const newIdx = latestNames.indexOf(text);
          if (newIdx >= 0) {
            opt.value = String(newIdx);
          }
        }
      }
    }

    const charWorldInput = doc.getElementById('character_world');
    if (charWorldInput && String(charWorldInput.value || '').trim() === target) {
      charWorldInput.value = '';
    }
  }

  // 若当前打开的角色在内存里仍挂着这本已删主书，立即清空内存字段，防重绘残影
  const activeChar =
    ctx?.characterId !== undefined && ctx?.characterId !== null
      ? ctx?.characters?.[ctx.characterId]
      : null;
  if (activeChar && String(activeChar?.data?.extensions?.world || '').trim() === target) {
    if (activeChar.data?.extensions) {
      activeChar.data.extensions.world = '';
    }
    if ('world' in activeChar) {
      activeChar.world = '';
    }
  }

  // 清理关联角色卡的 AlertWI_<avatar> 首次弹窗锁，确保用户后续重导角色卡时酒馆原生弹窗不再装聋作哑
  const clearAlertKeyForAvatar = avatar => {
    const cleanAvatar = typeof avatar === 'string' ? avatar.trim() : '';
    if (!cleanAvatar) return;
    const key = `AlertWI_${cleanAvatar}`;
    try {
      ctx?.accountStorage?.removeItem?.(key);
    } catch {
      // ignore
    }
    try {
      globalThis.localStorage?.removeItem?.(key);
    } catch {
      // ignore
    }
  };

  if (activeChar?.avatar) {
    clearAlertKeyForAvatar(activeChar.avatar);
  }
  if (Array.isArray(ctx?.characters)) {
    for (const ch of ctx.characters) {
      if (!ch?.avatar) continue;
      const linkedWorld = String(ch?.data?.extensions?.world || '').trim();
      const embeddedName = String(ch?.data?.character_book?.name || '').trim();
      if (linkedWorld === target || embeddedName === target) {
        clearAlertKeyForAvatar(ch.avatar);
      }
    }
  }
}

/**
 * 批量或单本从酒馆世界书库彻底删除世界书（优先走官方 `deleteWorldInfo`，离线回退 `/api/worldinfo/delete`），
 * 并自动解绑受影响的全局启用/当前角色主书内存态与 `AlertWI_` 导入锁。
 */
export async function deleteHostWorldBooks(
  bookNames,
  {
    getContext,
    worldInfoModule = null,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    preferDirectApi = false,
  } = {},
) {
  const rawList = Array.isArray(bookNames) ? bookNames : [bookNames];
  const targets = [];
  const seen = new Set();
  for (const item of rawList) {
    const clean = typeof item === 'string' ? item.trim() : '';
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    targets.push(clean);
  }

  if (targets.length === 0) {
    return { ok: false, deleted: [], failed: [] };
  }

  const ctx = getContext?.();
  const wiMod =
    worldInfoModule || cachedHostWorldInfoMod || (await primeHostWorldInfoModule({ doc }));

  const hostDeleteFn =
    typeof wiMod?.deleteWorldInfo === 'function'
      ? wiMod.deleteWorldInfo.bind(wiMod)
      : typeof ctx?.deleteWorldInfo === 'function'
        ? ctx.deleteWorldInfo.bind(ctx)
        : null;

  const deleted = [];
  const failed = [];
  let needSaveSettings = false;

  for (const target of targets) {
    const activeCharBefore =
      ctx?.characterId !== undefined && ctx?.characterId !== null
        ? ctx?.characters?.[ctx.characterId]
        : null;
    const wasPrimaryOnActiveChar =
      Boolean(activeCharBefore) &&
      String(activeCharBefore?.data?.extensions?.world || '').trim() === target;

    let ok = false;
    let handledByHostFn = false;
    const useDirectFirst = Boolean(preferDirectApi || targets.length > 1);

    // 伴侣世界书面板或批量删除时优先直调 /api/worldinfo/delete + 轻量精准内存/DOM 清理，避免每删一本就触发酒馆原生 deleteWorldInfo 的
    // 全量 /api/settings/get 拉取与 $('#world_editor_select').trigger('change') 隐藏抽屉暴涨重绘（批量删书在手机端易引发黑屏卡顿）
    if (useDirectFirst && typeof fetchImpl === 'function') {
      try {
        const headers =
          typeof ctx?.getRequestHeaders === 'function'
            ? ctx.getRequestHeaders()
            : { 'Content-Type': 'application/json' };
        const res = await fetchImpl(resolveEndpointHref('api/worldinfo/delete', doc), {
          method: 'POST',
          headers,
          body: JSON.stringify({ name: target }),
        });
        ok = Boolean(res?.ok);
      } catch {
        ok = false;
      }
    }

    if (!ok && hostDeleteFn) {
      try {
        ok = Boolean(await hostDeleteFn(target));
        handledByHostFn = ok;
      } catch {
        ok = false;
      }
    }

    if (!ok && !useDirectFirst && typeof fetchImpl === 'function') {
      try {
        const headers =
          typeof ctx?.getRequestHeaders === 'function'
            ? ctx.getRequestHeaders()
            : { 'Content-Type': 'application/json' };
        const res = await fetchImpl(resolveEndpointHref('api/worldinfo/delete', doc), {
          method: 'POST',
          headers,
          body: JSON.stringify({ name: target }),
        });
        ok = Boolean(res?.ok);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      removeWorldBookFromMemoryAndDom(target, { ctx, wiMod, doc });
      if (!handledByHostFn) {
        if (wasPrimaryOnActiveChar && typeof fetchImpl === 'function') {
          try {
            await saveCharacterProfilePatch(
              { world: '' },
              { getContext, chid: ctx.characterId, fetchImpl, doc },
            );
          } catch {
            // 内存已清空，忽略离线环境保存异常
          }
        }
        const pu = ctx?.powerUserSettings;
        if (pu && typeof pu === 'object') {
          if (String(pu.persona_description_lorebook || '').trim() === target) {
            pu.persona_description_lorebook = '';
          }
          if (pu.persona_descriptions && typeof pu.persona_descriptions === 'object') {
            for (const desc of Object.values(pu.persona_descriptions)) {
              if (desc && typeof desc === 'object' && String(desc.lorebook || '').trim() === target) {
                desc.lorebook = '';
              }
            }
          }
        }
        needSaveSettings = true;
      }
      deleted.push(target);
    } else {
      failed.push(target);
    }
  }

  if (needSaveSettings) {
    ctx?.saveSettingsDebounced?.();
  }

  return {
    ok: deleted.length > 0 && failed.length === 0,
    deleted,
    failed,
  };
}

/**
 * 重命名酒馆世界书并自动无损迁移全部关联引用：
 * 1. 先读取原世界书完整条目数据并以新书名落盘（确保落盘成功再删旧名，绝不丢条目）；
 * 2. 自动迁移全局启用列表、所有角色主世界书绑定（同步写盘 `/api/characters/merge-attributes`）、
 *    角色附加世界书 (`world_info.charLore`)、当前对话绑定 (`chat_metadata.world_info`)
 *    以及人设世界书 (`power_user.persona_description_lorebook` / `persona_descriptions`)；
 * 3. 删除旧书名文件并刷新宿主世界书列表。
 */
export async function renameHostWorldBook(
  oldBookName,
  rawNewBookName,
  {
    bookData = null,
    getContext,
    worldInfoModule = null,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
  } = {},
) {
  const oldName = String(oldBookName || '').trim();
  const newName = String(rawNewBookName || '')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '_')
    .slice(0, 120)
    .trim();

  if (!oldName) {
    return { ok: false, reason: 'missing_old', error: '未指定要重命名的世界书' };
  }
  if (!newName) {
    return { ok: false, reason: 'empty', error: '新名称不能为空' };
  }
  if (oldName === newName) {
    return { ok: false, reason: 'same', error: '新名称与原名称相同' };
  }
  if (oldName.toLowerCase() === newName.toLowerCase()) {
    return { ok: false, reason: 'same_ci', error: '不能仅修改大小写，请换一个区分度更高的名字' };
  }

  const ctx = getContext?.();
  const wiMod =
    worldInfoModule || cachedHostWorldInfoMod || (await primeHostWorldInfoModule({ doc }));
  const beforeState = resolveWorldInfoActivationState({ getContext, worldInfoModule: wiMod, doc });

  if (beforeState.worldNames.some(n => n.toLowerCase() === newName.toLowerCase())) {
    return { ok: false, reason: 'exists', error: `已存在名为「${newName}」的世界书` };
  }

  // 1. 读取原世界书完整数据（优先使用已加载的最新内存副本）
  let sourceData = bookData;
  if (!sourceData || typeof sourceData !== 'object') {
    sourceData = await loadHostWorldBook(oldName, { getContext, worldInfoModule: wiMod, fetchImpl, doc });
  }
  if (!sourceData || typeof sourceData !== 'object') {
    return { ok: false, reason: 'load_failed', error: `读取世界书「${oldName}」失败，已取消重命名` };
  }

  // 2. 以新名称保存副本（确保写入成功后再动旧书）
  const saveOk = await saveHostWorldBook(newName, sourceData, {
    getContext,
    worldInfoModule: wiMod,
    fetchImpl,
    doc,
  });
  if (!saveOk) {
    return { ok: false, reason: 'save_failed', error: `写入新世界书「${newName}」失败` };
  }

  // 立即将新名补进宿主内存列表（防止后续全局启用/绑卡时宿主尚未刷新）
  if (Array.isArray(wiMod?.world_names) && !wiMod.world_names.includes(newName)) {
    wiMod.world_names.push(newName);
  }

  // 3. 迁移全部关联引用
  const wasGlobal = beforeState.globalBooks.includes(oldName);
  let migratedPrimaryChars = 0;
  let migratedExtraChars = 0;

  // 3a. 全局启用列表
  if (wasGlobal) {
    try {
      setGlobalWorldBookEnabled(newName, true, { getContext, worldInfoModule: wiMod, doc });
    } catch {
      // ignore
    }
  }

  // 3b. 角色附加世界书 (world_info.charLore)
  const wiObj = wiMod?.world_info || ctx?.worldInfo || null;
  if (Array.isArray(wiObj?.charLore)) {
    let charLoreChanged = false;
    for (const cl of wiObj.charLore) {
      if (!cl || !Array.isArray(cl.extraBooks)) continue;
      if (cl.extraBooks.includes(oldName)) {
        cl.extraBooks = [...new Set(cl.extraBooks.map(b => (b === oldName ? newName : b)))];
        migratedExtraChars++;
        charLoreChanged = true;
      }
    }
    if (charLoreChanged) {
      ctx?.saveSettingsDebounced?.();
    }
  }

  // 3c. 人设世界书绑定
  const pu = ctx?.powerUserSettings;
  if (pu && typeof pu === 'object') {
    let puChanged = false;
    if (pu.persona_description_lorebook === oldName) {
      pu.persona_description_lorebook = newName;
      puChanged = true;
    }
    if (pu.persona_descriptions && typeof pu.persona_descriptions === 'object') {
      for (const desc of Object.values(pu.persona_descriptions)) {
        if (desc && typeof desc === 'object' && desc.lorebook === oldName) {
          desc.lorebook = newName;
          puChanged = true;
        }
      }
    }
    if (puChanged) {
      ctx?.saveSettingsDebounced?.();
    }
  }

  // 3d. 当前对话独立绑定世界书 (chat_metadata.world_info)
  if (ctx?.chatMetadata && typeof ctx.chatMetadata === 'object' && ctx.chatMetadata.world_info === oldName) {
    ctx.chatMetadata.world_info = newName;
    try {
      await ctx.saveMetadata?.();
    } catch {
      ctx.saveMetadataDebounced?.();
    }
  }

  // 3e. 所有以旧书为主世界书的角色卡（逐个同步更新内存 + 写盘）
  const chars = Array.isArray(ctx?.characters) ? ctx.characters : [];
  for (let chid = 0; chid < chars.length; chid++) {
    const ch = chars[chid];
    if (!ch || String(ch?.data?.extensions?.world || '').trim() !== oldName) continue;
    if (!ch.data) ch.data = {};
    if (!ch.data.extensions) ch.data.extensions = {};
    ch.data.extensions.world = newName;
    migratedPrimaryChars++;
    if (typeof fetchImpl === 'function' && ch.avatar) {
      try {
        const headers =
          typeof ctx?.getRequestHeaders === 'function'
            ? ctx.getRequestHeaders()
            : { 'Content-Type': 'application/json' };
        await fetchImpl(resolveEndpointHref('api/characters/merge-attributes', doc), {
          method: 'POST',
          headers,
          body: JSON.stringify({
            avatar: ch.avatar,
            data: { extensions: { world: newName } },
          }),
        });
      } catch {
        // 内存已更新，忽略单卡离线写盘异常
      }
    }
  }

  // 4. 删除旧世界书（此时全部引用已指向 newName，删旧名绝不会清掉任何有效绑定）
  const delRes = await deleteHostWorldBooks([oldName], {
    getContext,
    worldInfoModule: wiMod,
    fetchImpl,
    doc,
  });

  // 5. 刷新宿主世界书列表
  await refreshHostWorldInfoList({ getContext, worldInfoModule: wiMod, doc }).catch(() => {});

  return {
    ok: true,
    oldName,
    newName,
    deletedOld: Boolean(delRes?.deleted?.includes(oldName)),
    wasGlobal,
    migratedPrimaryChars,
    migratedExtraChars,
  };
}

export async function deleteHostWorldBook(bookName, options = {}) {
  const res = await deleteHostWorldBooks([bookName], options);
  return {
    ok: res.deleted.length === 1,
    bookName: res.deleted[0] || String(bookName || '').trim(),
    deleted: res.deleted,
    failed: res.failed,
  };
}

/**
 * 检测当前打开的单人角色卡 PNG/JSON 是否带有内嵌世界书 (`data.character_book`)。
 * 供 UI 提供「强制从角色卡内嵌数据重导覆盖」能力（根治酒馆遇到同名世界书静默跳过更新导致新条目打不开的痛点）。
 */
export function inspectEmbeddedCharacterBook(
  ctx,
  {
    worldNames = null,
    worldInfoModule = null,
    doc = globalThis.document,
    chid = null,
    avatar = '',
    preferEmbeddedName = false,
  } = {},
) {
  const hasExplicitTarget = (chid !== null && chid !== undefined) || Boolean(String(avatar || '').trim());
  const characters = Array.isArray(ctx?.characters) ? ctx.characters : [];
  let char = null;

  if (hasExplicitTarget) {
    let targetChid = chid !== null && chid !== undefined ? chid : null;
    if (targetChid !== null && targetChid !== undefined) {
      char = characters[targetChid] || null;
    }
    const cleanAv = String(avatar || '').trim();
    if ((!char || (cleanAv && char.avatar !== cleanAv)) && cleanAv) {
      const foundIdx = characters.findIndex(item => item && item.avatar === cleanAv);
      if (foundIdx >= 0) {
        char = characters[foundIdx];
      }
    }
  } else {
    const isGroup =
      ctx?.groupId !== undefined && ctx?.groupId !== null && String(ctx.groupId).trim() !== '';
    if (isGroup || !hasActiveChatSelection(ctx)) {
      return {
        hasEmbedded: false,
        bookName: '',
        charName: '',
        entryCount: 0,
        matchesExisting: false,
      };
    }
    char = characters[ctx?.characterId] || null;
  }

  const rawBook = char?.data?.character_book;
  if (!rawBook || typeof rawBook !== 'object') {
    return {
      hasEmbedded: false,
      bookName: '',
      charName: String(char?.name || '').trim(),
      entryCount: 0,
      matchesExisting: false,
    };
  }

  const rawEntries = Array.isArray(rawBook.entries)
    ? rawBook.entries
    : rawBook.entries && typeof rawBook.entries === 'object'
      ? Object.values(rawBook.entries)
      : [];

  if (rawEntries.length === 0) {
    return {
      hasEmbedded: false,
      bookName: '',
      charName: String(char?.name || '').trim(),
      entryCount: 0,
      matchesExisting: false,
    };
  }

  const charName = String(char?.data?.name || char?.name || '角色').trim() || '角色';
  const linkedWorld = String(char?.data?.extensions?.world || '').trim();
  const rawEmbeddedName = String(rawBook.name || '').trim();
  const fallbackName = linkedWorld || `${charName}'s Lorebook`;

  // 优先匹配书库中已存在的对应世界书（含 `<` 等特殊符号被酒馆 `sanitize-filename` 剥离后的磁盘名），
  // 确保点击「重导卡内书」时原地覆盖已有世界书，绝不会再生成多出一本的 `_` 重复副本！
  const knownWorldNames = Array.isArray(worldNames)
    ? worldNames
    : resolveWorldInfoActivationState({
        getContext: () => ctx,
        worldInfoModule,
        doc,
      }).worldNames;

  const matchCandidates = preferEmbeddedName
    ? [rawEmbeddedName, linkedWorld, fallbackName]
    : [linkedWorld, rawEmbeddedName, fallbackName];

  let matchedExisting = '';
  for (const cand of matchCandidates) {
    if (!cand) continue;
    const hit = matchExistingWorldBookName(cand, knownWorldNames);
    if (hit) {
      matchedExisting = hit;
      break;
    }
  }

  // 整包替换（preferEmbeddedName=true）且新卡显式起了不同于旧绑定的新世界书名时：
  // 只有当该新书名本身已存在才原地覆盖，绝不误把新版世界书名回落到旧的 linkedWorld！
  let bookName = '';
  if (preferEmbeddedName && rawEmbeddedName) {
    const exactEmbeddedHit = matchExistingWorldBookName(rawEmbeddedName, knownWorldNames);
    bookName =
      exactEmbeddedHit ||
      sanitizeHostWorldBookName(rawEmbeddedName) ||
      cleanWorldBookName(rawEmbeddedName) ||
      `${charName}设定集`;
    matchedExisting = exactEmbeddedHit;
  } else {
    const preferredRaw = rawEmbeddedName || fallbackName;
    bookName =
      matchedExisting ||
      sanitizeHostWorldBookName(preferredRaw) ||
      cleanWorldBookName(preferredRaw) ||
      `${charName}设定集`;
  }

  return {
    hasEmbedded: true,
    bookName,
    charName,
    entryCount: rawEntries.length,
    matchesExisting: Boolean(matchedExisting),
    rawEmbeddedName,
    linkedWorld,
  };
}

function parseOptionalDisplayIndex(entry, extObj = null) {
  const candidates = [entry?.displayIndex, extObj?.display_index, entry?.extensions?.display_index];
  for (const val of candidates) {
    if (val === null || val === undefined || val === '') continue;
    const num = Number(val);
    if (Number.isFinite(num)) return num;
  }
  return null;
}

/**
 * 将角色卡内嵌的 V2 `character_book` 转换为酒馆磁盘世界书结构（优先复用官方 `convertCharacterBook`，离线 1:1 兜底）。
 */
export function convertEmbeddedCharacterBookToWorldInfo(
  characterBook,
  { worldInfoModule = null } = {},
) {
  if (!characterBook || typeof characterBook !== 'object') {
    return { entries: {} };
  }

  const wiMod = worldInfoModule || cachedHostWorldInfoMod;
  if (typeof wiMod?.convertCharacterBook === 'function' && Array.isArray(characterBook.entries)) {
    try {
      const converted = wiMod.convertCharacterBook(structuredClone(characterBook));
      if (converted && typeof converted === 'object' && converted.entries) {
        return converted;
      }
    } catch {
      // 回退纯函数转换
    }
  }

  const rawList = Array.isArray(characterBook.entries)
    ? characterBook.entries
    : characterBook.entries && typeof characterBook.entries === 'object'
      ? Object.values(characterBook.entries)
      : [];

  const result = {
    entries: {},
    originalData: structuredClone(characterBook),
  };

  rawList.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    const rawId = entry.id ?? entry.uid ?? index;
    const uid = Number.isInteger(Number(rawId)) ? Number(rawId) : index;
    const ext = entry.extensions && typeof entry.extensions === 'object' ? entry.extensions : {};

    const keys = Array.isArray(entry.keys)
      ? [...entry.keys]
      : Array.isArray(entry.key)
        ? [...entry.key]
        : parseWorldInfoKeywords(entry.keys ?? entry.key ?? '');
    const secondaryKeys = Array.isArray(entry.secondary_keys)
      ? [...entry.secondary_keys]
      : Array.isArray(entry.keysecondary)
        ? [...entry.keysecondary]
        : parseWorldInfoKeywords(entry.secondary_keys ?? entry.keysecondary ?? '');

    const resolvedPos =
      ext.position !== undefined
        ? clampInt(ext.position, 0, 7, 0)
        : typeof entry.position === 'number'
          ? clampInt(entry.position, 0, 7, 0)
          : entry.position === 'before_char'
            ? 0
            : 1;

    const isDisabled =
      entry.disable !== undefined
        ? Boolean(entry.disable)
        : entry.enabled !== undefined
          ? !Boolean(entry.enabled)
          : false;

    result.entries[uid] = {
      ...structuredClone(DEFAULT_WI_ENTRY_TEMPLATE),
      uid,
      key: keys,
      keysecondary: secondaryKeys,
      comment: String(entry.comment ?? ''),
      content: String(entry.content ?? ''),
      constant: Boolean(entry.constant),
      selective: entry.selective !== undefined ? Boolean(entry.selective) : true,
      order: clampInt(entry.insertion_order ?? entry.order, -9999, 99999, 100),
      position: resolvedPos,
      excludeRecursion: Boolean(ext.exclude_recursion ?? entry.excludeRecursion ?? false),
      preventRecursion: Boolean(ext.prevent_recursion ?? entry.preventRecursion ?? false),
      delayUntilRecursion: ext.delay_until_recursion ?? entry.delayUntilRecursion ?? false,
      disable: isDisabled,
      addMemo: Boolean(entry.comment),
      displayIndex: parseOptionalDisplayIndex(entry, ext) ?? index,
      probability: clampInt(ext.probability ?? entry.probability, 0, 100, 100),
      useProbability: Boolean(ext.useProbability ?? entry.useProbability ?? true),
      depth: clampInt(ext.depth ?? entry.depth, 0, 999, 4),
      selectiveLogic: clampInt(ext.selectiveLogic ?? entry.selectiveLogic, 0, 3, 0),
      outletName: String(ext.outlet_name ?? entry.outletName ?? ''),
      group: String(ext.group ?? entry.group ?? ''),
      groupOverride: Boolean(ext.group_override ?? entry.groupOverride ?? false),
      groupWeight: clampInt(ext.group_weight ?? entry.groupWeight, 0, 10000, 100),
      scanDepth: ext.scan_depth ?? entry.scanDepth ?? null,
      caseSensitive: ext.case_sensitive ?? entry.caseSensitive ?? null,
      matchWholeWords: ext.match_whole_words ?? entry.matchWholeWords ?? null,
      useGroupScoring: ext.use_group_scoring ?? entry.useGroupScoring ?? null,
      automationId: String(ext.automation_id ?? entry.automationId ?? ''),
      role: clampInt(ext.role ?? entry.role, 0, 2, 0),
      vectorized: Boolean(ext.vectorized ?? entry.vectorized ?? false),
      sticky: ext.sticky ?? entry.sticky ?? null,
      cooldown: ext.cooldown ?? entry.cooldown ?? null,
      delay: ext.delay ?? entry.delay ?? null,
      matchPersonaDescription: Boolean(ext.match_persona_description ?? entry.matchPersonaDescription ?? false),
      matchCharacterDescription: Boolean(ext.match_character_description ?? entry.matchCharacterDescription ?? false),
      matchCharacterPersonality: Boolean(ext.match_character_personality ?? entry.matchCharacterPersonality ?? false),
      matchCharacterDepthPrompt: Boolean(ext.match_character_depth_prompt ?? entry.matchCharacterDepthPrompt ?? false),
      matchScenario: Boolean(ext.match_scenario ?? entry.matchScenario ?? false),
      matchCreatorNotes: Boolean(ext.match_creator_notes ?? entry.matchCreatorNotes ?? false),
      extensions: structuredClone(ext),
      triggers: Array.isArray(ext.triggers)
        ? [...ext.triggers]
        : Array.isArray(entry.triggers)
          ? [...entry.triggers]
          : [],
      ignoreBudget: Boolean(ext.ignore_budget ?? entry.ignoreBudget ?? false),
    };
  });

  return result;
}

/**
 * 强制从当前单人角色卡内嵌的 `data.character_book` 重新提取世界书并覆盖保存到酒馆书库，同时自动绑定为角色主世界书。
 */
export async function reimportEmbeddedCharacterBook({
  getContext,
  chid = null,
  avatar = '',
  worldInfoModule = null,
  fetchImpl = globalThis.fetch,
  doc = globalThis.document,
  preferEmbeddedName = false,
  forceUnshallow = false,
} = {}) {
  await ensureCharacterUnshallowed({ getContext, chid, avatar, fetchImpl, doc, force: forceUnshallow });
  const ctx = getContext?.();
  const characters = Array.isArray(ctx?.characters) ? ctx.characters : [];
  let targetChid = chid !== null && chid !== undefined ? chid : ctx?.characterId;
  let char = targetChid !== undefined && targetChid !== null ? characters[targetChid] : null;
  const cleanAv = String(avatar || '').trim();
  if ((!char || (cleanAv && char.avatar !== cleanAv)) && cleanAv) {
    const foundIdx = characters.findIndex(item => item && item.avatar === cleanAv);
    if (foundIdx >= 0) {
      targetChid = foundIdx;
      char = characters[foundIdx];
    }
  }

  const wiMod =
    worldInfoModule || cachedHostWorldInfoMod || (await primeHostWorldInfoModule({ doc }));

  let info = inspectEmbeddedCharacterBook(ctx, {
    chid: targetChid,
    avatar: char?.avatar || cleanAv,
    worldInfoModule: wiMod,
    doc,
    preferEmbeddedName,
  });
  if (info.hasEmbedded && !info.matchesExisting) {
    const refreshed = await refreshHostWorldInfoList({ getContext, worldInfoModule: wiMod, doc });
    if (refreshed) {
      info = inspectEmbeddedCharacterBook(ctx, {
        chid: targetChid,
        avatar: char?.avatar || cleanAv,
        worldInfoModule: wiMod,
        doc,
        preferEmbeddedName,
      });
    }
  }
  if (!info.hasEmbedded || !char?.data?.character_book) {
    throw new Error('当前角色卡内未检测到内嵌世界书数据');
  }

  const converted = convertEmbeddedCharacterBookToWorldInfo(char.data.character_book, {
    worldInfoModule: wiMod,
  });

  await saveHostWorldBook(info.bookName, converted, {
    getContext,
    worldInfoModule: wiMod,
    fetchImpl,
    doc,
  });

  const updateListFn =
    typeof wiMod?.updateWorldInfoList === 'function'
      ? wiMod.updateWorldInfoList.bind(wiMod)
      : typeof ctx?.updateWorldInfoList === 'function'
        ? ctx.updateWorldInfoList.bind(ctx)
        : null;
  if (updateListFn) {
    try {
      await updateListFn();
    } catch {
      // ignore offline
    }
  }

  ensureWorldBookRegisteredInMemoryAndDom(info.bookName, { ctx, wiMod, doc });

  await bindCharacterPrimaryWorldBook(info.bookName, {
    getContext,
    chid: targetChid,
    avatar: char.avatar || cleanAv,
    worldInfoModule: wiMod,
    fetchImpl,
    doc,
  });

  if (typeof ctx?.reloadWorldInfoEditor === 'function') {
    try {
      await ctx.reloadWorldInfoEditor(info.bookName, true);
    } catch {
      // ignore
    }
  }

  return {
    ok: true,
    bookName: info.bookName,
    entryCount: info.entryCount,
    chid: targetChid,
    avatar: char.avatar || cleanAv,
  };
}

/**
 * 友好解析世界书触发关键词输入（同时支持英文逗号 `,`、中文全角逗号 `，` 与换行分隔，保留 `/regex/i` 正则键完整性）。
 */
export function parseWorldInfoKeywords(rawInput) {
  if (Array.isArray(rawInput)) {
    const out = [];
    const seen = new Set();
    for (const item of rawInput) {
      const trimmed = String(item ?? '').trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      out.push(trimmed);
    }
    return out;
  }

  if (typeof rawInput !== 'string') return [];
  const text = rawInput.trim();
  if (!text) return [];

  // 保护形如 `/pattern/flags` 中可能包含的逗号不被误切碎
  const tokens = [];
  let buf = '';
  let inRegex = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (escaped) {
      buf += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      buf += ch;
      escaped = true;
      continue;
    }
    if (ch === '/' && !inRegex && buf.trim() === '') {
      inRegex = true;
      buf += ch;
      continue;
    }
    if (ch === '/' && inRegex) {
      inRegex = false;
      buf += ch;
      continue;
    }
    if (!inRegex && (ch === ',' || ch === '，' || ch === '\n' || ch === '\r')) {
      tokens.push(buf);
      buf = '';
      continue;
    }
    buf += ch;
  }
  if (buf) {
    tokens.push(buf);
  }

  const result = [];
  const seen = new Set();
  for (const raw of tokens) {
    const cleaned = raw.trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
  }
  return result;
}

export function formatWorldInfoKeywords(keys = []) {
  return parseWorldInfoKeywords(keys).join(', ');
}

export function getWorldInfoPositionMeta(positionValue) {
  const num = clampInt(positionValue, 0, 7, 0);
  return WI_POSITION_OPTIONS.find(opt => opt.value === num) || WI_POSITION_OPTIONS[0];
}

/**
 * 读取并归一化世界书中的全部条目，附带人话蓝绿灯状态与「绿灯空触发词（不会生效）」智能诊断。
 */
export function readWorldInfoEntries(bookData) {
  const rawEntries = bookData?.entries && typeof bookData.entries === 'object' ? bookData.entries : {};
  const list = [];

  for (const [dictKey, raw] of Object.entries(rawEntries)) {
    if (!raw || typeof raw !== 'object') continue;
    const parsedKeyNum = Number(raw.uid ?? dictKey);
    const uid = Number.isInteger(parsedKeyNum) ? parsedKeyNum : dictKey;
    const enabled = !Boolean(raw.disable);
    const constant = Boolean(raw.constant);
    const vectorized = !constant && Boolean(raw.vectorized);
    const keys = parseWorldInfoKeywords(raw.key);
    const secondaryKeys = parseWorldInfoKeywords(raw.keysecondary);
    const comment = String(raw.comment ?? '').trim();
    const content = String(raw.content ?? '');
    const position = clampInt(raw.position, 0, 7, 0);
    const posMeta = getWorldInfoPositionMeta(position);
    const depth = clampInt(raw.depth, 0, 999, 4);
    const role = clampInt(raw.role, 0, 2, 0);
    const roleMeta = WI_DEPTH_ROLE_OPTIONS.find(r => r.value === role) || WI_DEPTH_ROLE_OPTIONS[0];
    const order = clampInt(raw.order, -9999, 99999, 100);
    const displayIndex = parseOptionalDisplayIndex(raw);
    const excludeRecursion = Boolean(raw.excludeRecursion);
    const preventRecursion = Boolean(raw.preventRecursion);

    const triggerMode = constant ? 'constant' : vectorized ? 'vectorized' : 'keyword';
    const triggerLabel = constant
      ? '一直生效'
      : vectorized
        ? '向量触发'
        : '提到词触发';

    // 绿灯空词预警：条目处于开启状态且为「提到词触发」，但主触发关键词为空 -> 永远不会被触发！
    const hasEmptyKeywordWarning = enabled && triggerMode === 'keyword' && keys.length === 0;

    const displayTitle =
      comment ||
      (keys.length > 0 ? keys.slice(0, 3).join(' / ') : '') ||
      (content.trim() ? content.trim().slice(0, 24) : `未命名条目 #${uid}`);

    list.push({
      uid,
      dictKey: String(dictKey),
      displayIndex,
      enabled,
      constant,
      vectorized,
      triggerMode,
      triggerLabel,
      hasEmptyKeywordWarning,
      comment: String(raw.comment ?? ''),
      displayTitle,
      keys,
      keysText: keys.join(', '),
      secondaryKeys,
      content,
      contentCharCount: countUnicodeChars(content),
      position,
      positionLabel: posMeta.label,
      positionShortLabel:
        position === 4 ? `@D${depth} ${roleMeta.shortLabel}` : posMeta.shortLabel,
      depth,
      role,
      roleBadge: roleMeta.shortLabel,
      order,
      excludeRecursion,
      preventRecursion,
    });
  }

  // 稳定排序：优先遵循 displayIndex / extensions.display_index（未设 displayIndex 的条目排在已设项之后，再按 uid 升序），
  // 杜绝旧版 Number(null) === 0 将缺省条目误顶到最前导致导入乱序
  list.sort((a, b) => {
    const hasA = a.displayIndex !== null;
    const hasB = b.displayIndex !== null;
    if (hasA && hasB && a.displayIndex !== b.displayIndex) {
      return a.displayIndex - b.displayIndex;
    }
    if (hasA !== hasB) {
      return hasA ? -1 : 1;
    }
    const na = Number(a.uid);
    const nb = Number(b.uid);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
    return String(a.uid).localeCompare(String(b.uid));
  });

  let enabledCount = 0;
  let constantCount = 0;
  let keywordCount = 0;
  let emptyKeyWarnCount = 0;
  let bothRecursionProtectedCount = 0;

  for (const item of list) {
    if (item.excludeRecursion && item.preventRecursion) {
      bothRecursionProtectedCount += 1;
    }
    if (item.enabled) {
      enabledCount += 1;
      if (item.constant) constantCount += 1;
      else keywordCount += 1;
    }
    if (item.hasEmptyKeywordWarning) {
      emptyKeyWarnCount += 1;
    }
  }

  return {
    entries: list,
    totalCount: list.length,
    enabledCount,
    constantCount,
    keywordCount,
    disabledCount: list.length - enabledCount,
    emptyKeyWarnCount,
    bothRecursionProtectedCount,
  };
}

/**
 * 估算单条世界书条目的正文 Token 占用（复用伴侣统一中英文快估引擎，0ms 不阻塞列表渲染）。
 */
export function estimateWorldEntryTokens(entry) {
  const raw = typeof entry === 'string' ? entry : String(entry?.content || '');
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  return estimatePresetTokens(trimmed);
}

/**
 * 计算整本世界书各条目 Token 占用映射与汇总（供世界书列表按需展示单条 Token 与「按占用降序」排查大头）。
 */
export function computeWorldBookTokenStats(entries = []) {
  const byUid = new Map();
  let totalTokens = 0;
  let enabledTokens = 0;
  for (const item of Array.isArray(entries) ? entries : []) {
    if (!item || typeof item !== 'object') continue;
    const uidKey = String(item.uid ?? item.dictKey ?? '').trim();
    const tokens = estimateWorldEntryTokens(item);
    if (uidKey) byUid.set(uidKey, tokens);
    totalTokens += tokens;
    const isEnabled = item.enabled !== undefined ? Boolean(item.enabled) : !Boolean(item.disable);
    if (isEnabled) enabledTokens += tokens;
  }
  return { totalTokens, enabledTokens, byUid };
}

export const WORLD_ENTRY_SORT_OPTIONS = Object.freeze([
  { id: 'default', label: '排序：自定义' },
  { id: 'priority', label: '优先级' },
  { id: 'uid_asc', label: 'UID ↑' },
  { id: 'uid_desc', label: 'UID ↓' },
  { id: 'order_asc', label: '顺序 ↑' },
  { id: 'order_desc', label: '顺序 ↓' },
  { id: 'title_asc', label: '名称 A-Z' },
  { id: 'enabled_first', label: '已启优先' },
  { id: 'position', label: '位置 / 深度' },
]);

/**
 * 手动自定义重排世界书条目顺序：将 sourceUid 移动到 targetUid 之前或之后，
 * 并同步重编全部条目的原生 `displayIndex` 与 `extensions.display_index`（与酒馆原生「自定义排序」100% 互通）。
 */
export function reorderWorldInfoBookEntry(bookData, sourceUid, targetUid, position = 'before') {
  if (!bookData || typeof bookData !== 'object' || !bookData.entries || typeof bookData.entries !== 'object') {
    return { ok: false, orderedUids: [] };
  }
  const srcKey = String(sourceUid ?? '');
  const tgtKey = String(targetUid ?? '');
  if (!srcKey || !tgtKey || srcKey === tgtKey) {
    return { ok: false, orderedUids: [] };
  }

  const ordered = readWorldInfoEntries(bookData).entries;
  const srcIdx = ordered.findIndex(item => String(item.uid) === srcKey);
  const tgtIdx = ordered.findIndex(item => String(item.uid) === tgtKey);
  if (srcIdx < 0 || tgtIdx < 0) {
    return { ok: false, orderedUids: [] };
  }

  const nextList = [...ordered];
  const [moved] = nextList.splice(srcIdx, 1);
  let insertIdx = nextList.findIndex(item => String(item.uid) === tgtKey);
  if (insertIdx < 0) return { ok: false, orderedUids: [] };
  if (position === 'after') insertIdx += 1;
  nextList.splice(insertIdx, 0, moved);

  const origEntries = Array.isArray(bookData.originalData?.entries)
    ? bookData.originalData.entries
    : null;

  nextList.forEach((item, idx) => {
    const raw = bookData.entries[item.dictKey];
    if (!raw || typeof raw !== 'object') return;
    raw.displayIndex = idx;
    if (raw.extensions && typeof raw.extensions === 'object' && !Array.isArray(raw.extensions)) {
      raw.extensions.display_index = idx;
    } else {
      raw.extensions = { display_index: idx };
    }
    if (origEntries) {
      const origMatch = origEntries.find(e => e && String(e.id ?? e.uid) === String(item.uid));
      if (origMatch && typeof origMatch === 'object') {
        if (!origMatch.extensions || typeof origMatch.extensions !== 'object') {
          origMatch.extensions = {};
        }
        origMatch.extensions.display_index = idx;
      }
    }
  });

  return {
    ok: true,
    movedUid: moved.uid,
    orderedUids: nextList.map(item => item.uid),
  };
}

const WI_TITLE_COLLATOR =
  typeof Intl !== 'undefined' && typeof Intl.Collator === 'function'
    ? new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
    : null;

/**
 * 稳定排列世界书条目（绝不改动原数组或写入磁盘，仅控制面板阅读顺序）：
 * - `'default'`：默认顺序（displayIndex / uid）；
 * - `'uid_asc'`：条目原始 UID 升序（UID ↑）；
 * - `'uid_desc'`：条目原始 UID 降序（UID ↓）；
 * - `'order_asc'`：插入顺序权重升序（顺序 ↑）；
 * - `'priority'`：对齐酒馆原生「优先级」排序（蓝灯一直生效 → 绿灯/向量触发 → 已停用，同档按顺序 ↓、再按 UID ↑）；
 * - `'order_desc'`：插入顺序权重降序（顺序 ↓）；
 * - `'title_asc'`：按标题/备注自然顺序（00/01/A-Z/中文）；
 * - `'enabled_first'`：已启用条目置顶（同组内再按顺序 ↑）；
 * - `'position'`：按注入位置分组（同为 @D 深度时由浅入深，再按顺序 ↑）。
 */
export function sortWorldInfoEntries(entries = [], sortMode = 'default') {
  const list = Array.isArray(entries) ? [...entries] : [];
  if (!sortMode || sortMode === 'default' || list.length <= 1) return list;

  const indexed = list.map((item, idx) => ({ item, idx }));
  const cmpTitle = (a, b) => {
    const ta = String(a.item?.displayTitle || a.item?.comment || '').trim();
    const tb = String(b.item?.displayTitle || b.item?.comment || '').trim();
    return WI_TITLE_COLLATOR
      ? WI_TITLE_COLLATOR.compare(ta, tb)
      : ta.localeCompare(tb, undefined, { numeric: true, sensitivity: 'base' });
  };
  const parseUidNum = item => {
    const raw = item?.uid ?? item?.dictKey;
    const n = Number(raw);
    return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
  };
  const cmpUidAsc = (a, b) => {
    const na = parseUidNum(a.item);
    const nb = parseUidNum(b.item);
    if (na !== nb) return na - nb;
    return String(a.item?.uid ?? a.item?.dictKey ?? '').localeCompare(
      String(b.item?.uid ?? b.item?.dictKey ?? ''),
      undefined,
      { numeric: true },
    );
  };
  const cmpOrderAsc = (a, b) => (Number(a.item?.order ?? 100) || 0) - (Number(b.item?.order ?? 100) || 0);
  const priorityRank = item => {
    const isDisabled = item?.enabled === false || Boolean(item?.disable);
    if (isDisabled) return 2;
    return item?.constant ? 0 : 1;
  };

  indexed.sort((a, b) => {
    let cmp = 0;
    if (sortMode === 'priority') {
      cmp = priorityRank(a.item) - priorityRank(b.item);
      if (cmp === 0) cmp = cmpOrderAsc(b, a);
      if (cmp === 0) cmp = cmpUidAsc(a, b);
    } else if (sortMode === 'uid_asc') {
      cmp = cmpUidAsc(a, b);
    } else if (sortMode === 'uid_desc') {
      cmp = cmpUidAsc(b, a);
    } else if (sortMode === 'order_asc') {
      cmp = cmpOrderAsc(a, b);
    } else if (sortMode === 'order_desc') {
      cmp = cmpOrderAsc(b, a);
    } else if (sortMode === 'title_asc') {
      cmp = cmpTitle(a, b);
    } else if (sortMode === 'enabled_first') {
      cmp = (b.item?.enabled ? 1 : 0) - (a.item?.enabled ? 1 : 0);
      if (cmp === 0) cmp = cmpOrderAsc(a, b);
    } else if (sortMode === 'position') {
      cmp = (Number(a.item?.position ?? 0) || 0) - (Number(b.item?.position ?? 0) || 0);
      if (cmp === 0 && Number(a.item?.position) === 4) {
        cmp = (Number(a.item?.depth ?? 4) || 0) - (Number(b.item?.depth ?? 4) || 0);
      }
      if (cmp === 0) cmp = cmpOrderAsc(a, b);
    }
    return cmp !== 0 ? cmp : a.idx - b.idx;
  });

  return indexed.map(entry => entry.item);
}

/**
 * 切换某本世界书的星标收藏状态（纯函数，返回新 `worldStudio` 对象与当前收藏布尔态）。
 */
export function toggleFavoriteWorldBook(worldStudio = {}, bookName = '') {
  const cleanName = String(bookName || '').trim();
  const prevFavs = Array.isArray(worldStudio?.favoriteBooks)
    ? worldStudio.favoriteBooks.map(n => String(n || '').trim()).filter(Boolean)
    : [];
  if (!cleanName) {
    return {
      worldStudio: {
        ...worldStudio,
        favoriteBooks: prevFavs,
      },
      favorited: false,
    };
  }
  const exists = prevFavs.includes(cleanName);
  const nextFavs = exists ? prevFavs.filter(n => n !== cleanName) : [...prevFavs, cleanName];
  return {
    worldStudio: {
      ...worldStudio,
      favoriteBooks: nextFavs,
    },
    favorited: !exists,
  };
}

/**
 * 删除世界书后同步清理收藏夹、自定义书本分组、一档多世界书绑定与运行态托管记录里的失效书名。
 */
export function cleanupDeletedWorldBookFavorites(worldStudio = {}, deletedNames = []) {
  const delSet = new Set(
    (Array.isArray(deletedNames) ? deletedNames : [deletedNames])
      .map(n => String(n || '').trim())
      .filter(Boolean),
  );
  const prevFavs = Array.isArray(worldStudio?.favoriteBooks) ? worldStudio.favoriteBooks : [];
  const prevGroups = Array.isArray(worldStudio?.bookGroups) ? worldStudio.bookGroups : [];
  const prevChatBindings =
    worldStudio?.chatBindings && typeof worldStudio.chatBindings === 'object' && !Array.isArray(worldStudio.chatBindings)
      ? worldStudio.chatBindings
      : {};
  const prevManaged = Array.isArray(worldStudio?.managedGlobalBooks) ? worldStudio.managedGlobalBooks : [];
  if (delSet.size === 0) {
    return {
      ...worldStudio,
      favoriteBooks: [...prevFavs],
      bookGroups: prevGroups.map(g => ({ ...g, books: [...(g.books || [])] })),
      chatBindings: Object.fromEntries(
        Object.entries(prevChatBindings).map(([k, v]) => [k, Array.isArray(v) ? [...v] : []]),
      ),
      managedGlobalBooks: [...prevManaged],
    };
  }
  const nextChatBindings = {};
  for (const [k, rawList] of Object.entries(prevChatBindings)) {
    const kept = (Array.isArray(rawList) ? rawList : [])
      .map(n => String(n || '').trim())
      .filter(n => n && !delSet.has(n));
    if (kept.length > 0) {
      nextChatBindings[k] = kept;
    }
  }
  return {
    ...worldStudio,
    favoriteBooks: prevFavs.filter(n => !delSet.has(String(n || '').trim())),
    bookGroups: prevGroups.map(g => ({
      ...g,
      books: (Array.isArray(g.books) ? g.books : []).filter(n => !delSet.has(String(n || '').trim())),
    })),
    chatBindings: nextChatBindings,
    managedGlobalBooks: prevManaged.filter(n => !delSet.has(String(n || '').trim())),
  };
}

/**
 * 重命名世界书后同步迁移收藏夹、自定义书本分组、一档多世界书绑定与运行态托管记录中的旧书名。
 */
export function migrateRenamedWorldBookInStudio(worldStudio = {}, oldName = '', newName = '') {
  const from = String(oldName || '').trim();
  const to = String(newName || '').trim();
  const prevFavs = Array.isArray(worldStudio?.favoriteBooks) ? worldStudio.favoriteBooks : [];
  const prevGroups = Array.isArray(worldStudio?.bookGroups) ? worldStudio.bookGroups : [];
  const prevChatBindings =
    worldStudio?.chatBindings && typeof worldStudio.chatBindings === 'object' && !Array.isArray(worldStudio.chatBindings)
      ? worldStudio.chatBindings
      : {};
  const prevManaged = Array.isArray(worldStudio?.managedGlobalBooks) ? worldStudio.managedGlobalBooks : [];
  const prevSnapshots = Array.isArray(worldStudio?.toggleSnapshots) ? worldStudio.toggleSnapshots : [];
  const cloneSnapshots = list =>
    list.map(snap => ({
      ...snap,
      entryStates:
        snap?.entryStates && typeof snap.entryStates === 'object' ? { ...snap.entryStates } : {},
      globalBooks: Array.isArray(snap?.globalBooks) ? [...snap.globalBooks] : [],
    }));
  if (!from || !to || from === to) {
    return {
      ...worldStudio,
      favoriteBooks: [...prevFavs],
      bookGroups: prevGroups.map(g => ({ ...g, books: [...(g.books || [])] })),
      chatBindings: Object.fromEntries(
        Object.entries(prevChatBindings).map(([k, v]) => [k, Array.isArray(v) ? [...v] : []]),
      ),
      managedGlobalBooks: [...prevManaged],
      toggleSnapshots: cloneSnapshots(prevSnapshots),
    };
  }
  const renameList = list => [
    ...new Set(
      (Array.isArray(list) ? list : [])
        .map(n => {
          const clean = String(n || '').trim();
          return clean === from ? to : clean;
        })
        .filter(Boolean),
    ),
  ];
  const nextFavs = renameList(prevFavs);
  const nextGroups = prevGroups.map(g => ({
    ...g,
    books: renameList(g.books),
  }));
  const nextChatBindings = {};
  for (const [k, rawList] of Object.entries(prevChatBindings)) {
    const migrated = renameList(rawList);
    if (migrated.length > 0) {
      nextChatBindings[k] = migrated;
    }
  }
  const nextManaged = renameList(prevManaged);
  const nextSnapshots = prevSnapshots.map(snap => ({
    ...snap,
    bookName: String(snap?.bookName || '').trim() === from ? to : String(snap?.bookName || '').trim(),
    entryStates:
      snap?.entryStates && typeof snap.entryStates === 'object' ? { ...snap.entryStates } : {},
    globalBooks: renameList(snap?.globalBooks),
  }));
  return {
    ...worldStudio,
    favoriteBooks: nextFavs,
    bookGroups: nextGroups,
    chatBindings: nextChatBindings,
    managedGlobalBooks: nextManaged,
    toggleSnapshots: nextSnapshots,
  };
}

export const MAX_WORLD_TOGGLE_SNAPSHOTS = 30;

function formatSnapshotDefaultTime(ts) {
  const dt = new Date(Number.isFinite(Number(ts)) ? Number(ts) : Date.now());
  const pad = n => String(n).padStart(2, '0');
  return `${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

/**
 * 捕获当前世界书的条目开关状态（`entryStates`）与全部全局世界书开关列表（`globalBooks`），
 * 仅记录极轻量布尔表与书名数组，零正文冗余，不膨胀 `settings.json`。
 */
export function captureWorldToggleSnapshot({
  name = '',
  bookName = '',
  bookData = null,
  globalBooks = [],
  now = Date.now(),
} = {}) {
  const cleanBook = String(bookName || '').trim().slice(0, 200);
  const entryStates = {};
  if (cleanBook && bookData && typeof bookData === 'object' && bookData.entries && typeof bookData.entries === 'object') {
    let count = 0;
    for (const [dictKey, raw] of Object.entries(bookData.entries)) {
      if (!raw || typeof raw !== 'object') continue;
      const uidKey = String(raw.uid ?? dictKey).trim().slice(0, 64);
      if (!uidKey) continue;
      entryStates[uidKey] = !Boolean(raw.disable);
      count += 1;
      if (count >= 500) break;
    }
  }
  const cleanGlobal = [
    ...new Set(
      (Array.isArray(globalBooks) ? globalBooks : [])
        .map(n => String(n || '').trim())
        .filter(Boolean),
    ),
  ].slice(0, 200);
  const ts = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const baseLabel = cleanBook ? cleanBook.slice(0, 24) : '全局世界书';
  const cleanName =
    String(name || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 48) || `${baseLabel} · ${formatSnapshotDefaultTime(ts)}`;
  const id = `wsnap_${ts.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    name: cleanName,
    bookName: cleanBook,
    entryStates,
    globalBooks: cleanGlobal,
    updatedAt: ts,
  };
}

export function upsertWorldToggleSnapshot(worldStudio = {}, snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.id) {
    return { ok: false, worldStudio };
  }
  const prev = Array.isArray(worldStudio?.toggleSnapshots) ? worldStudio.toggleSnapshots : [];
  const filtered = prev.filter(s => s && s.id !== snapshot.id);
  const nextList = [snapshot, ...filtered].slice(0, MAX_WORLD_TOGGLE_SNAPSHOTS);
  return {
    ok: true,
    snapshot,
    worldStudio: {
      ...worldStudio,
      toggleSnapshots: nextList,
    },
  };
}

export function renameWorldToggleSnapshot(worldStudio = {}, snapshotId = '', nextName = '') {
  const id = String(snapshotId || '').trim();
  const cleanName = String(nextName || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  if (!id || !cleanName) return { ok: false, reason: 'invalid', worldStudio };
  const prev = Array.isArray(worldStudio?.toggleSnapshots) ? worldStudio.toggleSnapshots : [];
  let changed = false;
  const nextList = prev.map(s => {
    if (s && s.id === id) {
      changed = true;
      return { ...s, name: cleanName };
    }
    return s;
  });
  return {
    ok: changed,
    worldStudio: {
      ...worldStudio,
      toggleSnapshots: nextList,
    },
  };
}

export function deleteWorldToggleSnapshot(worldStudio = {}, snapshotId = '') {
  const id = String(snapshotId || '').trim();
  if (!id) return { ok: false, worldStudio };
  const prev = Array.isArray(worldStudio?.toggleSnapshots) ? worldStudio.toggleSnapshots : [];
  const nextList = prev.filter(s => s && s.id !== id);
  return {
    ok: nextList.length !== prev.length,
    worldStudio: {
      ...worldStudio,
      toggleSnapshots: nextList,
    },
  };
}

/**
 * 一键恢复世界书开关快照：
 * - `mode === 'entries'`：仅恢复快照记录的世界书条目开关（不影响全局世界书勾选）；
 * - `mode === 'global'`：仅恢复快照记录的全局世界书勾选状态（原子批写，不改动条目开关）；
 * - `mode === 'both'`：同时恢复目标世界书条目开关 + 全局世界书勾选状态。
 * 新增但快照里未记录的条目保持原状、已删除条目安全跳过，绝不破坏书内新增内容。
 */
export async function applyWorldToggleSnapshot(
  snapshot,
  {
    mode = 'both',
    getContext,
    worldInfoModule = null,
    doc = globalThis.document,
    loadedBookName = '',
    loadedBookData = null,
    loadBookImpl = null,
    saveBookImpl = null,
  } = {},
) {
  if (!snapshot || typeof snapshot !== 'object') {
    return { ok: false, reason: 'invalid_snapshot' };
  }
  const applyMode = mode === 'entries' || mode === 'global' ? mode : 'both';
  const wantEntries = applyMode === 'both' || applyMode === 'entries';
  const wantGlobal = applyMode === 'both' || applyMode === 'global';

  const snapBookName = String(snapshot.bookName || '').trim();
  const snapEntryStates =
    snapshot.entryStates && typeof snapshot.entryStates === 'object' ? snapshot.entryStates : {};
  const snapEntryKeys = Object.keys(snapEntryStates);

  let entriesChanged = 0;
  let entriesTotal = snapEntryKeys.length;
  let entriesSkippedMissing = 0;
  let bookMissing = false;
  let updatedBookData = null;

  if (wantEntries && snapBookName && snapEntryKeys.length > 0) {
    let targetBookData =
      loadedBookName === snapBookName && loadedBookData && typeof loadedBookData === 'object'
        ? loadedBookData
        : null;
    if (!targetBookData) {
      const loader =
        typeof loadBookImpl === 'function'
          ? loadBookImpl
          : name => loadHostWorldBook(name, { getContext, worldInfoModule, doc });
      targetBookData = await loader(snapBookName).catch(() => null);
    }

    if (!targetBookData || typeof targetBookData !== 'object' || !targetBookData.entries) {
      bookMissing = true;
    } else {
      const byUidKey = new Map();
      for (const [dictKey, raw] of Object.entries(targetBookData.entries)) {
        if (!raw || typeof raw !== 'object') continue;
        byUidKey.set(String(dictKey), raw);
        if (raw.uid !== undefined && raw.uid !== null) {
          byUidKey.set(String(raw.uid), raw);
        }
      }
      for (const [uidKey, desiredEnabled] of Object.entries(snapEntryStates)) {
        const entry = byUidKey.get(String(uidKey));
        if (!entry) {
          entriesSkippedMissing += 1;
          continue;
        }
        const nextDisable = !Boolean(desiredEnabled);
        if (Boolean(entry.disable) !== nextDisable) {
          entry.disable = nextDisable;
          entriesChanged += 1;
        }
      }
      if (entriesChanged > 0) {
        const saver =
          typeof saveBookImpl === 'function'
            ? saveBookImpl
            : (name, data) => saveHostWorldBook(name, data, { getContext, worldInfoModule, doc });
        await saver(snapBookName, targetBookData);
      }
      updatedBookData = targetBookData;
    }
  }

  let globalEnabledCount = 0;
  let globalDisabledCount = 0;
  const globalMissingBooks = [];

  if (wantGlobal) {
    const activation = resolveWorldInfoActivationState({ getContext, worldInfoModule, doc });
    const existingWorldSet = new Set(activation.worldNames || []);
    const currentGlobalSet = new Set(activation.globalBooks || []);
    const desiredGlobalList = Array.isArray(snapshot.globalBooks) ? snapshot.globalBooks : [];
    const desiredGlobalSet = new Set();

    for (const bName of desiredGlobalList) {
      const clean = String(bName || '').trim();
      if (!clean) continue;
      if (existingWorldSet.size > 0 && !existingWorldSet.has(clean)) {
        globalMissingBooks.push(clean);
        continue;
      }
      desiredGlobalSet.add(clean);
    }

    const batchChanges = [];
    for (const bName of desiredGlobalSet) {
      if (!currentGlobalSet.has(bName)) {
        batchChanges.push({ bookName: bName, enabled: true });
        globalEnabledCount += 1;
      }
    }
    for (const bName of currentGlobalSet) {
      if (!desiredGlobalSet.has(bName)) {
        batchChanges.push({ bookName: bName, enabled: false });
        globalDisabledCount += 1;
      }
    }
    if (batchChanges.length > 0) {
      setGlobalWorldBooksBatch(batchChanges, { getContext, worldInfoModule, doc });
    }
  }

  return {
    ok: !(wantEntries && !wantGlobal && bookMissing),
    mode: applyMode,
    bookName: snapBookName,
    bookMissing,
    updatedBookData,
    entriesChanged,
    entriesTotal,
    entriesSkippedMissing,
    globalEnabledCount,
    globalDisabledCount,
    globalMissingBooks,
  };
}

/**
 * 读取指定存档绑定的「一档多世界书」列表（纯函数）。
 */
export function getChatWorldBooks(worldStudio = {}, ctxOrKey) {
  const chatKey = getChatBindingKey(ctxOrKey);
  if (!chatKey) return [];
  const raw = worldStudio?.chatBindings?.[chatKey];
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map(n => String(n || '').trim()).filter(Boolean))];
}

/**
 * 为指定存档绑定或解绑一本专属世界书（支持同一存档同时绑定多本，不占用原生单槽聊天世界书 / 记忆槽位）。
 */
export function setChatWorldBookEnabled(worldStudio = {}, ctxOrKey, bookName = '', forceEnabled = null) {
  const chatKey = getChatBindingKey(ctxOrKey);
  const cleanBook = String(bookName || '').trim().slice(0, 200);
  const prevBindings =
    worldStudio?.chatBindings && typeof worldStudio.chatBindings === 'object' && !Array.isArray(worldStudio.chatBindings)
      ? worldStudio.chatBindings
      : {};

  if (!chatKey || !cleanBook) {
    return { ok: false, enabled: false, chatKey, books: [], worldStudio };
  }

  const prevList = getChatWorldBooks(worldStudio, chatKey);
  const exists = prevList.includes(cleanBook);
  const nextFlag = typeof forceEnabled === 'boolean' ? forceEnabled : !exists;
  const nextList = nextFlag
    ? exists
      ? prevList
      : [...prevList, cleanBook].slice(0, 24)
    : prevList.filter(b => b !== cleanBook);

  const nextBindings = {};
  for (const [k, v] of Object.entries(prevBindings)) {
    if (k === chatKey) continue;
    if (Array.isArray(v) && v.length > 0) {
      nextBindings[k] = [...v];
    }
  }
  if (nextList.length > 0) {
    nextBindings[chatKey] = nextList;
  }

  return {
    ok: true,
    enabled: nextFlag,
    chatKey,
    books: nextList,
    worldStudio: {
      ...worldStudio,
      chatBindings: nextBindings,
    },
  };
}

/**
 * 当玩家手动点击某本世界书的「全局启用」开关时，协调其与「本档绑定」及 `managedGlobalBooks` 的归属关系：
 * - 手动开启全局：从 `managedGlobalBooks` 移出，升级为玩家永久全局书（切档绝不误关）；
 * - 手动关闭全局：若当前存档仍绑定了此书，自动降级为仅本档托管（保持当前对话生效、切走自动卸载），否则彻底关闭。
 */
export function reconcileManualGlobalWorldBookToggle(
  worldStudio = {},
  ctxOrKey,
  bookName = '',
  nextGlobalEnabled = false,
) {
  const cleanBook = String(bookName || '').trim();
  const prevManaged = Array.isArray(worldStudio?.managedGlobalBooks)
    ? [...new Set(worldStudio.managedGlobalBooks.map(s => String(s || '').trim()).filter(Boolean))]
    : [];
  if (!cleanBook) {
    return {
      worldStudio,
      hostGlobalEnabled: Boolean(nextGlobalEnabled),
      demotedToChatOnly: false,
    };
  }

  if (nextGlobalEnabled) {
    return {
      worldStudio: {
        ...worldStudio,
        managedGlobalBooks: prevManaged.filter(b => b !== cleanBook),
      },
      hostGlobalEnabled: true,
      demotedToChatOnly: false,
    };
  }

  const currentChatBooks = getChatWorldBooks(worldStudio, ctxOrKey);
  if (currentChatBooks.includes(cleanBook)) {
    const nextManaged = prevManaged.includes(cleanBook) ? prevManaged : [...prevManaged, cleanBook];
    return {
      worldStudio: {
        ...worldStudio,
        managedGlobalBooks: nextManaged,
      },
      hostGlobalEnabled: true,
      demotedToChatOnly: true,
    };
  }

  return {
    worldStudio: {
      ...worldStudio,
      managedGlobalBooks: prevManaged.filter(b => b !== cleanBook),
    },
    hostGlobalEnabled: false,
    demotedToChatOnly: false,
  };
}

/**
 * 「一档多世界书」无损切档自动挂卸协调器：
 * - 切入已绑定世界书的存档：仅将当前尚未全局开启的绑定书挂入酒馆生效列表并记入 `managedGlobalBooks`；
 * - 切离到其他存档或首页（或伴侣挂起）：仅卸载 `managedGlobalBooks` 中不再属于新存档的书；
 * - 玩家自己原本开启的常驻全局世界书、角色主书/附加书，以及记忆插件占用的原生单槽聊天书，100% 零干扰、绝不误关！
 */
export function syncChatWorldBooksForActiveChat({
  getContext,
  store,
  worldInfoModule = null,
  doc = globalThis.document,
  forceUnmountAll = false,
} = {}) {
  const settings = store?.get?.();
  if (!settings) {
    return { changed: false, reason: 'no_store', mounted: [], unmounted: [], chatKey: '' };
  }
  const ws = settings.worldStudio || {};
  const prevManaged = Array.isArray(ws.managedGlobalBooks)
    ? [...new Set(ws.managedGlobalBooks.map(s => String(s || '').trim()).filter(Boolean))]
    : [];

  if (!forceUnmountAll && (!settings.shellEnabled || (!settings.modules?.worldBook && !settings.modules?.charWorld))) {
    return { changed: false, reason: 'disabled', mounted: [], unmounted: [], chatKey: '' };
  }

  const ctx = getContext?.();
  const chatKey = forceUnmountAll ? '' : getChatBindingKey(ctx);
  const rawDesired = chatKey ? getChatWorldBooks(ws, chatKey) : [];

  // 零开销快路径：既无已托管书也无本档绑定书时直接跳过
  if (prevManaged.length === 0 && rawDesired.length === 0) {
    return { changed: false, mounted: [], unmounted: [], managedGlobalBooks: [], chatKey };
  }

  const act = resolveWorldInfoActivationState({
    getContext,
    worldInfoModule,
    worldStudio: ws,
    doc,
  });

  if (rawDesired.length > 0 && act.worldNames.length === 0) {
    return {
      changed: false,
      retryNeeded: true,
      reason: 'no_worlds_loaded',
      mounted: [],
      unmounted: [],
      managedGlobalBooks: prevManaged,
      chatKey,
    };
  }

  const hasKnownLibrary = act.worldNames.length > 0;
  const desired = [
    ...new Set(
      rawDesired
        .map(b => (hasKnownLibrary ? matchExistingWorldBookName(b, act.worldNames) : b))
        .filter(Boolean),
    ),
  ];
  const desiredSet = new Set(desired);
  const prevManagedSet = new Set(prevManaged);
  const currentGlobalSet = new Set(act.globalBooks);

  const unmounted = [];
  const mounted = [];

  // 1) 卸载上一存档由伴侣自动挂载、但新存档不需要的书
  for (const book of prevManaged) {
    if (!desiredSet.has(book) && currentGlobalSet.has(book)) {
      setGlobalWorldBookEnabled(book, false, { getContext, worldInfoModule, doc });
      currentGlobalSet.delete(book);
      unmounted.push(book);
    }
  }

  // 2) 挂载当前存档绑定的世界书（仅把原本未在全局常驻开启的书纳入 nextManaged）
  const nextManaged = [];
  for (const book of desired) {
    if (prevManagedSet.has(book)) {
      if (!currentGlobalSet.has(book)) {
        setGlobalWorldBookEnabled(book, true, { getContext, worldInfoModule, doc });
        currentGlobalSet.add(book);
        mounted.push(book);
      }
      nextManaged.push(book);
    } else if (!currentGlobalSet.has(book)) {
      setGlobalWorldBookEnabled(book, true, { getContext, worldInfoModule, doc });
      currentGlobalSet.add(book);
      mounted.push(book);
      nextManaged.push(book);
    }
    // 若 book 本来就不在 prevManagedSet 且已在 currentGlobalSet（玩家自己的永久全局书），绝不纳入 nextManaged！
  }

  const managedChanged =
    nextManaged.length !== prevManaged.length ||
    nextManaged.some((b, idx) => b !== prevManaged[idx]);

  if (managedChanged) {
    store.update({
      worldStudio: {
        ...ws,
        managedGlobalBooks: nextManaged,
      },
    });
  }

  return {
    changed: mounted.length > 0 || unmounted.length > 0,
    mounted,
    unmounted,
    managedGlobalBooks: nextManaged,
    chatKey,
  };
}

/**
 * 新建世界书自定义书本分组（纯函数）。
 */
export function createWorldBookGroup(worldStudio = {}, rawName = '') {
  const name = String(rawName || '').trim().slice(0, 32);
  const prevGroups = Array.isArray(worldStudio?.bookGroups) ? worldStudio.bookGroups : [];
  if (!name) return { ok: false, reason: 'empty', worldStudio };
  if (prevGroups.some(g => String(g?.name || '').trim().toLowerCase() === name.toLowerCase())) {
    return { ok: false, reason: 'duplicate', worldStudio };
  }
  const id = `wbg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const group = { id, name, books: [] };
  return {
    ok: true,
    group,
    worldStudio: {
      ...worldStudio,
      bookGroups: [...prevGroups.map(g => ({ ...g, books: [...(g.books || [])] })), group],
    },
  };
}

/**
 * 重命名世界书自定义书本分组（纯函数）。
 */
export function renameWorldBookGroup(worldStudio = {}, groupId = '', rawName = '') {
  const gid = String(groupId || '').trim();
  const name = String(rawName || '').trim().slice(0, 32);
  const prevGroups = Array.isArray(worldStudio?.bookGroups) ? worldStudio.bookGroups : [];
  if (!gid || !name) return { ok: false, reason: 'empty', worldStudio };
  if (
    prevGroups.some(
      g => g?.id !== gid && String(g?.name || '').trim().toLowerCase() === name.toLowerCase(),
    )
  ) {
    return { ok: false, reason: 'duplicate', worldStudio };
  }
  let found = false;
  const nextGroups = prevGroups.map(g => {
    if (g?.id === gid) {
      found = true;
      return { ...g, name, books: [...(g.books || [])] };
    }
    return { ...g, books: [...(g.books || [])] };
  });
  return {
    ok: found,
    worldStudio: { ...worldStudio, bookGroups: nextGroups },
  };
}

/**
 * 删除世界书自定义书本分组（仅删除分组文件夹，不删除任何世界书）。
 */
export function deleteWorldBookGroup(worldStudio = {}, groupId = '') {
  const gid = String(groupId || '').trim();
  const prevGroups = Array.isArray(worldStudio?.bookGroups) ? worldStudio.bookGroups : [];
  const nextGroups = prevGroups
    .filter(g => g?.id !== gid)
    .map(g => ({ ...g, books: [...(g.books || [])] }));
  return {
    ok: nextGroups.length !== prevGroups.length,
    worldStudio: { ...worldStudio, bookGroups: nextGroups },
  };
}

/**
 * 将某本世界书加入或移出指定书本分组（纯函数，支持单书属于多个分组）。
 */
export function toggleBookInWorldBookGroup(worldStudio = {}, groupId = '', bookName = '') {
  const gid = String(groupId || '').trim();
  const cleanBook = String(bookName || '').trim();
  const prevGroups = Array.isArray(worldStudio?.bookGroups) ? worldStudio.bookGroups : [];
  if (!gid || !cleanBook) return { ok: false, inGroup: false, worldStudio };
  let found = false;
  let inGroup = false;
  const nextGroups = prevGroups.map(g => {
    const books = Array.isArray(g?.books) ? g.books.map(b => String(b || '').trim()).filter(Boolean) : [];
    if (g?.id !== gid) return { ...g, books };
    found = true;
    if (books.includes(cleanBook)) {
      inGroup = false;
      return { ...g, books: books.filter(b => b !== cleanBook) };
    }
    inGroup = true;
    return { ...g, books: [...books, cleanBook] };
  });
  return {
    ok: found,
    inGroup,
    worldStudio: { ...worldStudio, bookGroups: nextGroups },
  };
}

/**
 * 批量将多本世界书加入或移出指定书本分组（纯函数，自动去重，支持单书属于多个分组）。
 */
export function batchUpdateWorldBookGroupMembers(
  worldStudio = {},
  groupId = '',
  bookNames = [],
  { mode = 'add' } = {},
) {
  const gid = String(groupId || '').trim();
  const cleanBooks = [];
  const seenInput = new Set();
  for (const raw of Array.isArray(bookNames) ? bookNames : []) {
    const clean = String(raw || '').trim();
    if (!clean || seenInput.has(clean)) continue;
    seenInput.add(clean);
    cleanBooks.push(clean);
  }
  const prevGroups = Array.isArray(worldStudio?.bookGroups) ? worldStudio.bookGroups : [];
  if (!gid || cleanBooks.length === 0) {
    return { ok: false, changedCount: 0, groupName: '', worldStudio };
  }

  let found = false;
  let groupName = '';
  let changedCount = 0;
  const isRemove = mode === 'remove';

  const nextGroups = prevGroups.map(g => {
    const books = Array.isArray(g?.books)
      ? g.books.map(b => String(b || '').trim()).filter(Boolean)
      : [];
    if (g?.id !== gid) return { ...g, books };
    found = true;
    groupName = String(g?.name || '').trim();
    if (isRemove) {
      const removeSet = new Set(cleanBooks);
      const kept = [];
      for (const b of books) {
        if (removeSet.has(b)) changedCount += 1;
        else kept.push(b);
      }
      return { ...g, books: kept };
    }
    const existing = new Set(books);
    const merged = [...books];
    for (const b of cleanBooks) {
      if (!existing.has(b)) {
        existing.add(b);
        merged.push(b);
        changedCount += 1;
      }
    }
    return { ...g, books: merged };
  });

  return {
    ok: found,
    changedCount,
    groupName,
    worldStudio: found ? { ...worldStudio, bookGroups: nextGroups } : worldStudio,
  };
}

/**
 * 搜索与筛选世界书条目（支持 `all` / `constant` / `keyword` / `disabled` 四种模式及标题/关键词/正文实时检索）。
 */
export function filterWorldInfoEntries(
  entries = [],
  { query = '', filterMode = 'all' } = {},
) {
  const q = String(query || '').trim().toLowerCase();
  return (Array.isArray(entries) ? entries : []).filter(item => {
    if (filterMode === 'constant' && !(item.enabled && item.constant)) return false;
    if (filterMode === 'keyword' && !(item.enabled && !item.constant)) return false;
    if (filterMode === 'disabled' && item.enabled) return false;
    if (!q) return true;
    return (
      item.comment.toLowerCase().includes(q) ||
      item.displayTitle.toLowerCase().includes(q) ||
      item.keysText.toLowerCase().includes(q) ||
      item.secondaryKeys.join(', ').toLowerCase().includes(q) ||
      item.content.toLowerCase().includes(q)
    );
  });
}

function findRawEntryByUid(bookData, uid) {
  const entries = bookData?.entries;
  if (!entries || typeof entries !== 'object') return null;
  if (entries[uid] && typeof entries[uid] === 'object') {
    return { key: String(uid), entry: entries[uid] };
  }
  for (const [k, v] of Object.entries(entries)) {
    if (v && typeof v === 'object' && String(v.uid ?? k) === String(uid)) {
      return { key: k, entry: v };
    }
  }
  return null;
}

/**
 * 切换或设定单条世界书条目的总启用开关（`!entry.disable`）。
 */
export function toggleWorldInfoEntryEnabled(bookData, uid, forcedEnabled = null) {
  const hit = findRawEntryByUid(bookData, uid);
  if (!hit) return null;
  const curEnabled = !Boolean(hit.entry.disable);
  const nextEnabled = typeof forcedEnabled === 'boolean' ? forcedEnabled : !curEnabled;
  hit.entry.disable = !nextEnabled;
  return nextEnabled;
}

/**
 * 设定世界书条目的触发方式（`'constant'` 蓝灯一直生效 | `'keyword'` 绿灯提到词触发 | `'vectorized'` 向量触发）。
 */
export function setWorldInfoEntryTriggerMode(bookData, uid, mode) {
  const hit = findRawEntryByUid(bookData, uid);
  if (!hit) return null;
  if (mode === 'constant') {
    hit.entry.constant = true;
    hit.entry.vectorized = false;
    return 'constant';
  }
  if (mode === 'vectorized') {
    hit.entry.constant = false;
    hit.entry.vectorized = true;
    return 'vectorized';
  }
  hit.entry.constant = false;
  hit.entry.vectorized = false;
  if (hit.entry.selective === undefined) {
    hit.entry.selective = true;
  }
  return 'keyword';
}

/**
 * 点击行内蓝绿灯胶囊时，在「一直生效（蓝灯）」与「提到词触发（绿灯）」之间一键切换。
 */
export function cycleWorldInfoEntryTriggerMode(bookData, uid) {
  const hit = findRawEntryByUid(bookData, uid);
  if (!hit) return null;
  const nextMode = hit.entry.constant ? 'keyword' : 'constant';
  return setWorldInfoEntryTriggerMode(bookData, uid, nextMode);
}

function allocateFreeWorldEntryUid(bookData) {
  const entries = bookData?.entries && typeof bookData.entries === 'object' ? bookData.entries : {};
  for (let id = 0; id < 1000000; id += 1) {
    if (!(id in entries) && !(String(id) in entries)) {
      return id;
    }
  }
  return Date.now();
}

/**
 * 在世界书数据中新建一条标准世界书条目（优先复用官方 `createWorldInfoEntry`，离线回退完整模板）。
 */
export function createWorldInfoBookEntry(
  bookData,
  initial = {},
  { worldInfoModule = null } = {},
) {
  if (!bookData || typeof bookData !== 'object') return null;
  if (!bookData.entries || typeof bookData.entries !== 'object') {
    bookData.entries = {};
  }

  const wiMod = worldInfoModule || cachedHostWorldInfoMod;
  let created = null;

  if (typeof wiMod?.createWorldInfoEntry === 'function') {
    try {
      created = wiMod.createWorldInfoEntry('', bookData);
    } catch {
      created = null;
    }
  }

  if (!created) {
    const newUid = allocateFreeWorldEntryUid(bookData);
    created = {
      uid: newUid,
      ...structuredClone(DEFAULT_WI_ENTRY_TEMPLATE),
    };
    bookData.entries[newUid] = created;
  }

  // 默认采用最不易踩坑的清晰初始值：若传入了关键词则默认「提到词触发」，未传关键词可通过 initial.constant 指定（UI 默认提供清晰选择）
  const parsedKeys =
    initial.key !== undefined
      ? parseWorldInfoKeywords(initial.key)
      : initial.keys !== undefined
        ? parseWorldInfoKeywords(initial.keys)
        : [];

  created.comment = String(initial.comment ?? '').slice(0, 240);
  created.key = parsedKeys;
  created.constant =
    initial.constant !== undefined ? Boolean(initial.constant) : parsedKeys.length === 0;
  created.vectorized = false;
  created.disable = initial.disable !== undefined ? Boolean(initial.disable) : false;
  created.position = clampInt(initial.position, 0, 7, 0);
  created.depth = clampInt(initial.depth, 0, 999, 4);
  created.role = clampInt(initial.role, 0, 2, 0);
  created.order = clampInt(initial.order, -9999, 99999, 100);
  created.content = String(initial.content ?? '');

  return created;
}

/**
 * 一键复制单条世界书条目：
 * - 深拷贝源条目的全部原生字段（关键词、次要词、触发模式、插入位置、深度、排序、递归保护与正文等）；
 * - 分配全新唯一 UID，生成去重 ` · 副本` 标题；
 * - 若源条目归属于伴侣内置条目分组，自动将副本归入同一分组。
 */
export function duplicateWorldInfoBookEntry(bookData, sourceUid) {
  const hit = findRawEntryByUid(bookData, sourceUid);
  if (!hit) {
    return { ok: false, reason: 'not_found' };
  }
  if (!bookData.entries || typeof bookData.entries !== 'object') {
    bookData.entries = {};
  }

  const rawComments = Object.values(bookData.entries)
    .map(e => String(e?.comment || '').trim().toLowerCase())
    .filter(Boolean);
  const existingCommentsLower = new Set(rawComments);

  const rawBaseName = String(hit.entry.comment || '').trim() || `条目 #${hit.entry.uid ?? sourceUid}`;
  const cleanStem = rawBaseName.replace(/(?:\s*·\s*副本(?:\s+\d+)?)+$/u, '').trim() || rawBaseName;
  let copyComment = `${cleanStem} · 副本`.slice(0, 240);
  let seq = 2;
  while (existingCommentsLower.has(copyComment.toLowerCase())) {
    const suffix = ` · 副本 ${seq}`;
    copyComment = `${cleanStem.slice(0, Math.max(1, 240 - suffix.length))}${suffix}`;
    seq += 1;
  }

  const newUid = allocateFreeWorldEntryUid(bookData);
  const cloned = structuredClone(hit.entry);
  cloned.uid = newUid;
  cloned.comment = copyComment;
  bookData.entries[newUid] = cloned;

  let inheritedGroupId = '';
  const groupState = readWorldInfoEntryGroups(bookData);
  if (groupState.source === 'stm') {
    const srcGid = groupState.entries[String(hit.entry.uid ?? sourceUid)]?.groupId || '';
    if (srcGid && groupState.groups.some(g => g.id === srcGid)) {
      assignWorldInfoEntryToGroup(bookData, newUid, srcGid);
      inheritedGroupId = srcGid;
    }
  }

  return {
    ok: true,
    uid: newUid,
    entry: cloned,
    groupId: inheritedGroupId,
  };
}

/**
 * 更新指定世界书条目的字段（标题、触发方式、中英文逗号触发词、插入位置、@D 深度与角色、权重顺序、正文）。
 */
export function updateWorldInfoBookEntry(bookData, uid, patch = {}) {
  const hit = findRawEntryByUid(bookData, uid);
  if (!hit) return { ok: false, reason: 'not_found' };
  const entry = hit.entry;

  if (patch.comment !== undefined) {
    entry.comment = String(patch.comment ?? '').slice(0, 300);
  }
  if (patch.triggerMode !== undefined) {
    setWorldInfoEntryTriggerMode(bookData, uid, patch.triggerMode);
  } else if (patch.constant !== undefined) {
    setWorldInfoEntryTriggerMode(bookData, uid, patch.constant ? 'constant' : 'keyword');
  }
  if (patch.key !== undefined || patch.keys !== undefined) {
    entry.key = parseWorldInfoKeywords(patch.key ?? patch.keys);
  }
  if (patch.position !== undefined) {
    entry.position = clampInt(patch.position, 0, 7, entry.position ?? 0);
  }
  if (patch.depth !== undefined) {
    entry.depth = clampInt(patch.depth, 0, 999, entry.depth ?? 4);
  }
  if (patch.role !== undefined) {
    entry.role = clampInt(patch.role, 0, 2, entry.role ?? 0);
  }
  if (patch.order !== undefined) {
    entry.order = clampInt(patch.order, -9999, 99999, entry.order ?? 100);
  }
  if (patch.content !== undefined) {
    entry.content = String(patch.content ?? '');
  }
  if (patch.disable !== undefined) {
    entry.disable = Boolean(patch.disable);
  }
  if (patch.excludeRecursion !== undefined) {
    entry.excludeRecursion = Boolean(patch.excludeRecursion);
  }
  if (patch.preventRecursion !== undefined) {
    entry.preventRecursion = Boolean(patch.preventRecursion);
  }

  return { ok: true, entry };
}

/**
 * 批量为整本世界书的全部条目开启或关闭「双递归」（不可递归 excludeRecursion + 防止进一步递归 preventRecursion）。
 */
export function setAllWorldInfoEntriesDoubleRecursion(bookData, enabled) {
  const rawEntries = bookData?.entries && typeof bookData.entries === 'object' ? bookData.entries : null;
  if (!rawEntries) {
    return { ok: false, enabled: Boolean(enabled), updatedCount: 0 };
  }
  const nextVal = Boolean(enabled);
  let updatedCount = 0;
  for (const entry of Object.values(rawEntries)) {
    if (!entry || typeof entry !== 'object') continue;
    entry.excludeRecursion = nextVal;
    entry.preventRecursion = nextVal;
    updatedCount += 1;
  }
  return { ok: true, enabled: nextVal, updatedCount };
}

/**
 * 批量为指定世界书条目开启或关闭「双递归」（不可递归 excludeRecursion + 防止进一步递归 preventRecursion），
 * 同时记录每条改前的原始双递归状态快照，便于一键无损撤销恢复各自原设置。
 */
export function batchSetWorldInfoEntriesDoubleRecursion(bookData, uids = [], enabled = true) {
  const nextVal = Boolean(enabled);
  if (!bookData?.entries || typeof bookData.entries !== 'object') {
    return { ok: false, enabled: nextVal, updatedCount: 0, changedCount: 0, previousStates: [] };
  }
  const seen = new Set();
  const previousStates = [];
  let updatedCount = 0;
  let changedCount = 0;
  for (const rawUid of Array.isArray(uids) ? uids : []) {
    const uidKey = String(rawUid ?? '');
    if (!uidKey || seen.has(uidKey)) continue;
    seen.add(uidKey);
    const hit = findRawEntryByUid(bookData, rawUid);
    if (!hit) continue;
    const prevExclude = Boolean(hit.entry.excludeRecursion);
    const prevPrevent = Boolean(hit.entry.preventRecursion);
    previousStates.push({
      uid: hit.entry.uid ?? rawUid,
      excludeRecursion: prevExclude,
      preventRecursion: prevPrevent,
    });
    hit.entry.excludeRecursion = nextVal;
    hit.entry.preventRecursion = nextVal;
    updatedCount += 1;
    if (prevExclude !== nextVal || prevPrevent !== nextVal) {
      changedCount += 1;
    }
  }
  return { ok: true, enabled: nextVal, updatedCount, changedCount, previousStates };
}

/**
 * 按批量改动前保存的逐条快照，精准恢复世界书条目的原始双递归开关状态。
 */
export function restoreWorldInfoEntriesDoubleRecursion(bookData, previousStates = []) {
  if (!bookData?.entries || typeof bookData.entries !== 'object') {
    return { ok: false, restoredCount: 0 };
  }
  let restoredCount = 0;
  for (const snap of Array.isArray(previousStates) ? previousStates : []) {
    if (!snap || typeof snap !== 'object') continue;
    const hit = findRawEntryByUid(bookData, snap.uid);
    if (!hit) continue;
    hit.entry.excludeRecursion = Boolean(snap.excludeRecursion);
    hit.entry.preventRecursion = Boolean(snap.preventRecursion);
    restoredCount += 1;
  }
  return { ok: true, restoredCount };
}

/**
 * 删除指定世界书条目。
 */
export function deleteWorldInfoBookEntry(bookData, uid) {
  const hit = findRawEntryByUid(bookData, uid);
  if (!hit) return { ok: false, reason: 'not_found' };
  delete bookData.entries[hit.key];
  const wg = bookData?.extensions?.stmEntryGroups;
  if (wg?.entries && typeof wg.entries === 'object') {
    delete wg.entries[String(uid)];
    delete wg.entries[String(hit.key)];
  }
  const toggleMem = bookData?.extensions?.stmGroupToggleMemory;
  if (toggleMem && typeof toggleMem === 'object') {
    const uidStr = String(uid);
    const keyStr = String(hit.key);
    for (const [gid, uidList] of Object.entries(toggleMem)) {
      if (!Array.isArray(uidList)) continue;
      const filtered = uidList.filter(id => String(id) !== uidStr && String(id) !== keyStr);
      if (filtered.length > 0) {
        toggleMem[gid] = filtered;
      } else {
        delete toggleMem[gid];
      }
    }
  }
  return { ok: true, deletedUid: uid };
}

/**
 * 批量启用或禁用世界书内的指定多条条目。
 */
export function batchSetWorldInfoEntriesEnabled(bookData, uids = [], enabled = true) {
  if (!bookData?.entries || typeof bookData.entries !== 'object') {
    return { ok: false, enabled: Boolean(enabled), updatedCount: 0, changedCount: 0 };
  }
  const nextEnabled = Boolean(enabled);
  const seen = new Set();
  let updatedCount = 0;
  let changedCount = 0;
  for (const rawUid of Array.isArray(uids) ? uids : []) {
    const uidKey = String(rawUid ?? '');
    if (!uidKey || seen.has(uidKey)) continue;
    seen.add(uidKey);
    const hit = findRawEntryByUid(bookData, rawUid);
    if (!hit) continue;
    const prevEnabled = !Boolean(hit.entry.disable);
    hit.entry.disable = !nextEnabled;
    updatedCount += 1;
    if (prevEnabled !== nextEnabled) {
      changedCount += 1;
    }
  }
  return { ok: true, enabled: nextEnabled, updatedCount, changedCount };
}

/**
 * 批量切换世界书指定多条条目的触发方式（蓝灯 'constant' / 绿灯 'keyword' / 向量 'vectorized'）。
 * 返回受影响条目数、实际变更数，以及切为绿灯后当前暂无触发关键词的条目数（用于友好提醒补词）。
 */
export function batchSetWorldInfoEntriesTriggerMode(bookData, uids = [], mode = 'keyword') {
  const nextMode = mode === 'constant' ? 'constant' : mode === 'vectorized' ? 'vectorized' : 'keyword';
  if (!bookData?.entries || typeof bookData.entries !== 'object') {
    return { ok: false, triggerMode: nextMode, updatedCount: 0, changedCount: 0, missingKeysCount: 0 };
  }
  const seen = new Set();
  let updatedCount = 0;
  let changedCount = 0;
  let missingKeysCount = 0;
  for (const rawUid of Array.isArray(uids) ? uids : []) {
    const uidKey = String(rawUid ?? '');
    if (!uidKey || seen.has(uidKey)) continue;
    seen.add(uidKey);
    const hit = findRawEntryByUid(bookData, rawUid);
    if (!hit) continue;
    const prevMode = hit.entry.constant ? 'constant' : hit.entry.vectorized ? 'vectorized' : 'keyword';
    setWorldInfoEntryTriggerMode(bookData, rawUid, nextMode);
    updatedCount += 1;
    if (prevMode !== nextMode) {
      changedCount += 1;
    }
    if (nextMode === 'keyword') {
      const keys = Array.isArray(hit.entry.key)
        ? hit.entry.key.map(k => String(k ?? '').trim()).filter(Boolean)
        : [];
      if (keys.length === 0) {
        missingKeysCount += 1;
      }
    }
  }
  return { ok: true, triggerMode: nextMode, updatedCount, changedCount, missingKeysCount };
}

/**
 * 批量删除世界书内的指定多条条目，并同步清理分组归属与分组记忆。
 */
export function batchDeleteWorldInfoBookEntries(bookData, uids = []) {
  if (!bookData?.entries || typeof bookData.entries !== 'object') {
    return { ok: false, deletedUids: [], deletedCount: 0 };
  }
  const seen = new Set();
  const deletedUids = [];
  for (const rawUid of Array.isArray(uids) ? uids : []) {
    const uidKey = String(rawUid ?? '');
    if (!uidKey || seen.has(uidKey)) continue;
    seen.add(uidKey);
    const res = deleteWorldInfoBookEntry(bookData, rawUid);
    if (res.ok) {
      deletedUids.push(rawUid);
    }
  }
  return { ok: true, deletedUids, deletedCount: deletedUids.length };
}

function buildWorldEntryDedupSignature(entry) {
  const title = String(entry?.comment ?? '').trim();
  const body = String(entry?.content ?? '').replace(/\r\n/g, '\n').trim();
  return `${title}\u0000${body}`;
}

/**
 * 纯逻辑：将选中的多条世界书条目深拷贝合并进目标世界书数据中。
 * - 自动分配无冲突新 UID 与递增 displayIndex，100% 保留关键词、蓝绿灯、深度、递归、概率等全部原生字段；
 * - 可选自动跳过「标题 + 正文」与目标书完全一致的重复条目；
 * - 可选自动归入目标书内指定名称的条目分组（若同名分组已存在则直接并入）。
 */
export function mergeEntriesIntoWorldInfoBook(
  targetBookData,
  sourceEntries = [],
  { skipDuplicates = true, targetGroupName = '' } = {},
) {
  if (!targetBookData || typeof targetBookData !== 'object') {
    return {
      ok: false,
      reason: 'invalid_target',
      addedCount: 0,
      skippedCount: 0,
      addedUids: [],
      transferredSourceUids: [],
      group: null,
    };
  }
  if (!targetBookData.entries || typeof targetBookData.entries !== 'object' || Array.isArray(targetBookData.entries)) {
    const map = {};
    if (Array.isArray(targetBookData.entries)) {
      targetBookData.entries.forEach((e, i) => {
        if (e && typeof e === 'object') map[String(e.uid ?? i)] = e;
      });
    }
    targetBookData.entries = map;
  }

  const existingValues = Object.values(targetBookData.entries).filter(
    e => e && typeof e === 'object',
  );
  const existingSignatures = new Set(existingValues.map(buildWorldEntryDedupSignature));
  let maxDisplayIndex = -1;
  for (const e of existingValues) {
    const di = Number(e.displayIndex);
    if (Number.isFinite(di) && di > maxDisplayIndex) {
      maxDisplayIndex = di;
    }
  }

  const addedUids = [];
  const transferredSourceUids = [];
  let skippedCount = 0;

  for (const rawEntry of Array.isArray(sourceEntries) ? sourceEntries : []) {
    if (!rawEntry || typeof rawEntry !== 'object') continue;
    const sig = buildWorldEntryDedupSignature(rawEntry);
    if (skipDuplicates && existingSignatures.has(sig)) {
      skippedCount += 1;
      continue;
    }
    const newUid = allocateFreeWorldEntryUid(targetBookData);
    const cloned = structuredClone(rawEntry);
    cloned.uid = newUid;
    maxDisplayIndex += 1;
    cloned.displayIndex = maxDisplayIndex;
    targetBookData.entries[newUid] = cloned;
    existingSignatures.add(sig);
    addedUids.push(newUid);
    if (rawEntry.uid !== undefined && rawEntry.uid !== null) {
      transferredSourceUids.push(rawEntry.uid);
    }
  }

  let group = null;
  const cleanGroupName = String(targetGroupName || '').trim().slice(0, 60);
  if (cleanGroupName && addedUids.length > 0) {
    const existingState = readWorldInfoEntryGroups(targetBookData);
    const matched =
      existingState.source === 'stm'
        ? existingState.groups.find(
            g => String(g.name || '').trim().toLowerCase() === cleanGroupName.toLowerCase(),
          )
        : null;
    if (matched) {
      batchAssignWorldInfoEntriesToGroup(targetBookData, addedUids, matched.id);
      group = { id: matched.id, name: matched.name };
    } else {
      const createdGrp = createWorldInfoEntryGroup(targetBookData, cleanGroupName, {
        initialUids: addedUids,
      });
      if (createdGrp?.ok) {
        group = createdGrp.group;
      }
    }
  }

  return {
    ok: addedUids.length > 0,
    reason: addedUids.length > 0 ? '' : skippedCount > 0 ? 'all_duplicates' : 'empty_selection',
    addedCount: addedUids.length,
    skippedCount,
    addedUids,
    transferredSourceUids,
    group,
  };
}

/**
 * 原子化跨世界书批量缝合 / 搬运条目：
 * - 支持「复制 (copy)」或「剪切挪移 (move)」至任意已有世界书，或现场新建一本目标世界书；
 * - 严格先保存目标世界书成功落盘，再在 move 模式下从来源书删除并落盘，杜绝中途异常丢条目；
 * - 返回完整 undoToken 供用户一键无损撤回两本书到搬运前状态。
 */
export async function transferWorldInfoEntriesBetweenBooks({
  sourceBookName = '',
  sourceBookData = null,
  targetBookName = '',
  createNewTarget = false,
  selectedUids = [],
  mode = 'copy', // 'copy' | 'move'
  skipDuplicates = true,
  targetGroupName = '',
  getContext,
  worldInfoModule = null,
  fetchImpl = globalThis.fetch,
  doc = globalThis.document,
} = {}) {
  const srcName = String(sourceBookName || '').trim();
  const cleanMode = mode === 'move' ? 'move' : 'copy';
  if (!srcName || !sourceBookData || typeof sourceBookData !== 'object') {
    return { ok: false, reason: 'invalid_source', message: '来源世界书数据不可用' };
  }

  const uidSet = new Set((Array.isArray(selectedUids) ? selectedUids : []).map(u => String(u ?? '')));
  if (uidSet.size === 0) {
    return { ok: false, reason: 'empty_selection', message: '请先勾选要搬运的条目' };
  }

  // 按来源书当前呈现顺序收集选中的原始条目（保留顺序）
  const rawEntriesObj =
    sourceBookData.entries && typeof sourceBookData.entries === 'object' ? sourceBookData.entries : {};
  const orderedSourceItems = Object.entries(rawEntriesObj)
    .filter(([, e]) => e && typeof e === 'object')
    .sort(([, a], [, b]) => {
      const da = Number.isFinite(Number(a.displayIndex)) ? Number(a.displayIndex) : Number.MAX_SAFE_INTEGER;
      const db = Number.isFinite(Number(b.displayIndex)) ? Number(b.displayIndex) : Number.MAX_SAFE_INTEGER;
      if (da !== db) return da - db;
      return (Number(a.uid) || 0) - (Number(b.uid) || 0);
    });

  const pickedEntries = [];
  const pickedUidPairs = [];
  for (const [k, entry] of orderedSourceItems) {
    const uidKey = String(entry.uid ?? k);
    if (uidSet.has(uidKey) || uidSet.has(String(k))) {
      pickedEntries.push(entry);
      pickedUidPairs.push(entry.uid ?? k);
    }
  }

  if (pickedEntries.length === 0) {
    return { ok: false, reason: 'empty_selection', message: '未找到选中的世界书条目' };
  }

  const cleanTargetInput = String(targetBookName || '').trim();
  if (!createNewTarget && !cleanTargetInput) {
    return { ok: false, reason: 'missing_target', message: '请先选择目标世界书' };
  }
  if (!createNewTarget && cleanTargetInput === srcName) {
    return { ok: false, reason: 'same_book', message: '目标世界书不能与当前来源世界书相同' };
  }

  const sourceSnapshot = structuredClone(sourceBookData);
  let finalTargetName = cleanTargetInput;
  let targetData = null;
  let targetSnapshot = null;
  let createdNewBook = false;

  if (createNewTarget) {
    const created = await createHostWorldBook(cleanTargetInput || `${srcName} · 分册`, {
      createStarterEntry: false,
      getContext,
      worldInfoModule,
      fetchImpl,
      doc,
    });
    if (!created?.ok || !created.bookName) {
      return { ok: false, reason: 'create_target_failed', message: '新建目标世界书失败，请稍后重试' };
    }
    finalTargetName = created.bookName;
    createdNewBook = true;
    targetData = { entries: {} };
    targetSnapshot = null;
  } else {
    targetData = await loadHostWorldBook(finalTargetName, {
      getContext,
      worldInfoModule,
      fetchImpl,
      doc,
    });
    if (!targetData || typeof targetData !== 'object') {
      return { ok: false, reason: 'target_not_found', message: `未能读取目标世界书「${finalTargetName}」` };
    }
    targetSnapshot = structuredClone(targetData);
  }

  const mergeRes = mergeEntriesIntoWorldInfoBook(targetData, pickedEntries, {
    skipDuplicates: Boolean(skipDuplicates),
    targetGroupName,
  });

  if (!mergeRes.ok || mergeRes.addedCount === 0) {
    if (createdNewBook) {
      try {
        await deleteHostWorldBook(finalTargetName, { getContext, worldInfoModule, fetchImpl, doc });
      } catch {
        // ignore rollback cleanup failure
      }
    }
    return {
      ok: false,
      reason: mergeRes.reason || 'all_duplicates',
      skippedCount: mergeRes.skippedCount || 0,
      message:
        mergeRes.skippedCount > 0
          ? `目标世界书「${finalTargetName}」中已存在相同的 ${mergeRes.skippedCount} 条条目（如需强制复制可取消勾选「跳过重复」）`
          : '没有可搬运的条目',
    };
  }

  // 第一步：先持久化保存目标世界书（若失败直接中止，来源书零改动！）
  await saveHostWorldBook(finalTargetName, targetData, {
    getContext,
    worldInfoModule,
    fetchImpl,
    doc,
  });

  // 第二步：仅在剪切挪移模式且目标书已成功落盘后，才从来源书移除已搬运条目并落盘
  let removedFromSourceCount = 0;
  if (cleanMode === 'move') {
    const uidsToRemove =
      mergeRes.transferredSourceUids.length > 0 ? mergeRes.transferredSourceUids : pickedUidPairs;
    const delRes = batchDeleteWorldInfoBookEntries(sourceBookData, uidsToRemove);
    removedFromSourceCount = delRes.deletedCount || 0;
    await saveHostWorldBook(srcName, sourceBookData, {
      getContext,
      worldInfoModule,
      fetchImpl,
      doc,
    });
  }

  return {
    ok: true,
    mode: cleanMode,
    sourceBookName: srcName,
    targetBookName: finalTargetName,
    createdNewBook,
    addedCount: mergeRes.addedCount,
    skippedCount: mergeRes.skippedCount,
    removedFromSourceCount,
    addedUids: mergeRes.addedUids,
    group: mergeRes.group,
    targetData,
    undoToken: {
      sourceBookName: srcName,
      sourceSnapshot,
      targetBookName: finalTargetName,
      targetSnapshot,
      targetWasNew: createdNewBook,
      mode: cleanMode,
      addedCount: mergeRes.addedCount,
    },
  };
}

/**
 * 一键无损撤销最近一次跨世界书缝合/搬运（同时恢复来源书与目标书到搬运前快照）。
 */
export async function undoWorldInfoTransfer(
  undoToken,
  {
    getContext,
    worldInfoModule = null,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
  } = {},
) {
  if (!undoToken || !undoToken.sourceBookName || !undoToken.sourceSnapshot) {
    return { ok: false, reason: 'invalid_token' };
  }

  const restoredSource = structuredClone(undoToken.sourceSnapshot);
  await saveHostWorldBook(undoToken.sourceBookName, restoredSource, {
    getContext,
    worldInfoModule,
    fetchImpl,
    doc,
  });

  if (undoToken.targetWasNew) {
    try {
      await deleteHostWorldBook(undoToken.targetBookName, {
        getContext,
        worldInfoModule,
        fetchImpl,
        doc,
      });
    } catch {
      // fallback: leave empty if delete unavailable
      await saveHostWorldBook(undoToken.targetBookName, { entries: {} }, {
        getContext,
        worldInfoModule,
        fetchImpl,
        doc,
      }).catch(() => {});
    }
  } else if (undoToken.targetSnapshot) {
    await saveHostWorldBook(undoToken.targetBookName, structuredClone(undoToken.targetSnapshot), {
      getContext,
      worldInfoModule,
      fetchImpl,
      doc,
    });
  }

  return {
    ok: true,
    sourceBookName: undoToken.sourceBookName,
    targetBookName: undoToken.targetBookName,
    targetWasNew: Boolean(undoToken.targetWasNew),
    restoredSourceData: restoredSource,
  };
}

// =============================================================================
// 兼容「预设转移工具 (Preset Transfer)」世界书书本层级分组
// 优先读取 extensionSettings.presetTransfer.worldbookGroupingState，兜底读取 localStorage
// =============================================================================

const PT_WORLDBOOK_GROUPS_STORAGE_KEY = 'preset-transfer-worldbook-batch-groups-v1';
const PT_LEGACY_BOUND_TITLE = '已绑定角色';
const PT_LEGACY_UNBOUND_TITLE = '未绑定角色';

function parsePtOrderToken(raw) {
  const token = String(raw ?? '').trim();
  if (!token || token === '__ungrouped__') return { type: 'empty', value: '' };
  if (token.startsWith('g:')) return { type: 'group', value: token.slice(2).trim() };
  if (token.startsWith('w:')) return { type: 'item', value: token.slice(2).trim() };
  return { type: 'legacy_group', value: token };
}

function collectCharacterLinkedWorldbookSet(ctx) {
  const bound = new Set();
  if (!ctx || typeof ctx !== 'object') return bound;

  const ptNode = ctx.extensionSettings?.presetTransfer || ctx.extension_settings?.presetTransfer;
  const cachedByAvatar = ptNode?.worldbookCharacterWorldCache?.byAvatar;
  if (cachedByAvatar && typeof cachedByAvatar === 'object') {
    for (const val of Object.values(cachedByAvatar)) {
      const name = String(val ?? '').trim();
      if (name) bound.add(name);
    }
  }

  const chars = Array.isArray(ctx.characters) ? ctx.characters : [];
  for (const ch of chars) {
    const w = String(ch?.data?.extensions?.world ?? ch?.extensions?.world ?? '').trim();
    if (w) bound.add(w);
  }

  const wiExt = ctx.extensionSettings?.world_info || ctx.extension_settings?.world_info;
  const charLore = Array.isArray(wiExt?.charLore) ? wiExt.charLore : [];
  for (const item of charLore) {
    const extras = Array.isArray(item?.extraBooks) ? item.extraBooks : [];
    for (const b of extras) {
      const name = String(b ?? '').trim();
      if (name) bound.add(name);
    }
  }

  return bound;
}

/**
 * 自动扫描当前酒馆所有角色卡绑定的主世界书与角色附加书（charLore.extraBooks），
 * 返回 `{ bookSet, ownersByBook }` 供世界书书库自动归入「已绑定角色」分组与隐藏筛选使用。
 * 自动排除砚台记忆插件生成的聊天记忆书（记忆书由「记忆书」智能分组单独收纳）。
 */
export function collectCharacterBoundWorldbooksMap({ getContext, worldNames = [] } = {}) {
  const bookSet = new Set();
  const ownersByBook = new Map();
  const ctx = typeof getContext === 'function' ? getContext() : null;
  if (!ctx || typeof ctx !== 'object') {
    return { bookSet, ownersByBook };
  }

  const validSet =
    Array.isArray(worldNames) && worldNames.length > 0
      ? new Set(worldNames.map(n => String(n ?? '')).filter(Boolean))
      : null;

  const avatarToName = new Map();
  const stemToName = new Map();
  const chars = Array.isArray(ctx.characters) ? ctx.characters : [];
  for (const ch of chars) {
    if (!ch || typeof ch !== 'object') continue;
    const av = String(ch.avatar || '').trim();
    const displayName = String(ch.name || av.replace(/\.[^.]+$/, '') || '').trim();
    if (av && displayName) {
      avatarToName.set(av, displayName);
      stemToName.set(av.replace(/\.[^.]+$/, ''), displayName);
    }
  }

  const addEntry = (rawBook, ownerName = '') => {
    const book = String(rawBook ?? '').trim();
    if (!book) return;
    if (validSet && !validSet.has(book)) return;
    if (isYantaiMemoryWorldbookName(book)) return;
    bookSet.add(book);
    if (!ownersByBook.has(book)) ownersByBook.set(book, []);
    const cleanOwner = String(ownerName || '').trim();
    if (cleanOwner) {
      const list = ownersByBook.get(book);
      if (!list.includes(cleanOwner)) list.push(cleanOwner);
    }
  };

  // 1) 角色卡主绑定世界书（characters[*].data.extensions.world / extensions.world）
  for (const ch of chars) {
    if (!ch || typeof ch !== 'object') continue;
    const w = String(ch?.data?.extensions?.world ?? ch?.extensions?.world ?? '').trim();
    if (w) {
      const owner = String(ch.name || ch.avatar || '').replace(/\.[^.]+$/, '').trim();
      addEntry(w, owner);
    }
  }

  // 2) 角色附加世界书（world_info.charLore[*].extraBooks）
  const wiSources = [
    ctx.extensionSettings?.world_info?.charLore,
    ctx.extension_settings?.world_info?.charLore,
    ctx.worldInfo?.charLore,
  ];
  for (const charLore of wiSources) {
    if (!Array.isArray(charLore)) continue;
    for (const item of charLore) {
      if (!item || typeof item !== 'object') continue;
      const rawKey = String(item.name || '').trim();
      const owner =
        avatarToName.get(rawKey) ||
        stemToName.get(rawKey) ||
        stemToName.get(rawKey.replace(/\.[^.]+$/, '')) ||
        rawKey.replace(/\.[^.]+$/, '');
      const extras = Array.isArray(item.extraBooks) ? item.extraBooks : [];
      for (const b of extras) addEntry(b, owner);
    }
  }

  // 3) 兼容浅加载角色卡缓存（如 Preset Transfer 已缓存的角色主书映射）
  const ptNode = ctx.extensionSettings?.presetTransfer || ctx.extension_settings?.presetTransfer;
  const cachedByAvatar = ptNode?.worldbookCharacterWorldCache?.byAvatar;
  if (cachedByAvatar && typeof cachedByAvatar === 'object') {
    for (const [av, val] of Object.entries(cachedByAvatar)) {
      const owner = avatarToName.get(av) || stemToName.get(av.replace(/\.[^.]+$/, '')) || av.replace(/\.[^.]+$/, '');
      addEntry(val, owner);
    }
  }

  return { bookSet, ownersByBook };
}

/**
 * 读取并解析「预设转移工具 (Preset Transfer)」的世界书书本分组状态（v4 flat 交错顺序 + v3 binding 兼容 + 自动绑定/未绑定动态组）。
 * 未检测到预设转移工具分组数据时返回 `{ available: false, items: [], groups: [] }`，绝不干扰非用户。
 */
export function readPresetTransferWorldbookGroups({
  getContext,
  worldNames = [],
  storage = null,
} = {}) {
  const empty = { available: false, items: [], groups: [], source: 'none' };
  const cleanWorldNames = (Array.isArray(worldNames) ? worldNames : [])
    .map(n => String(n ?? '').trim())
    .filter(Boolean);
  if (cleanWorldNames.length === 0) return empty;

  const ctx = typeof getContext === 'function' ? getContext() : null;
  let rawState = null;

  try {
    const ptNode = ctx?.extensionSettings?.presetTransfer || ctx?.extension_settings?.presetTransfer;
    const shared = ptNode?.worldbookGroupingState ?? null;
    if (typeof shared === 'string' && shared.trim()) {
      rawState = JSON.parse(shared);
    } else if (shared && typeof shared === 'object') {
      rawState = shared;
    }
  } catch {
    rawState = null;
  }

  if (!rawState) {
    try {
      const storeObj =
        storage || (typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null);
      const rawStr = storeObj?.getItem?.(PT_WORLDBOOK_GROUPS_STORAGE_KEY);
      if (rawStr && typeof rawStr === 'string') {
        rawState = JSON.parse(rawStr);
      }
    } catch {
      rawState = null;
    }
  }

  if (!rawState || typeof rawState !== 'object') {
    return empty;
  }

  const worldSet = new Set(cleanWorldNames);
  const boundSet = collectCharacterLinkedWorldbookSet(ctx);

  const prefs = rawState.prefs && typeof rawState.prefs === 'object' ? rawState.prefs : {};
  const titles = prefs.titles && typeof prefs.titles === 'object' ? prefs.titles : {};
  const enabled = prefs.enabled && typeof prefs.enabled === 'object' ? prefs.enabled : {};

  const boundTitle = String(titles.bound ?? '').trim() || PT_LEGACY_BOUND_TITLE;
  const unboundTitle = String(titles.unbound ?? '').trim() || PT_LEGACY_UNBOUND_TITLE;
  const legacyMode = prefs.mode === 'flat' ? 'flat' : 'binding';
  const boundEnabled =
    typeof enabled.bound === 'boolean' ? enabled.bound : legacyMode !== 'flat';
  const unboundEnabled =
    typeof enabled.unbound === 'boolean' ? enabled.unbound : legacyMode !== 'flat';

  const autoGroupNames = new Set(
    [boundTitle, unboundTitle, PT_LEGACY_BOUND_TITLE, PT_LEGACY_UNBOUND_TITLE].filter(Boolean),
  );
  const boundGroupNames = new Set([boundTitle, PT_LEGACY_BOUND_TITLE].filter(Boolean));
  const unboundGroupNames = new Set([unboundTitle, PT_LEGACY_UNBOUND_TITLE].filter(Boolean));

  const normalizeAutoGroupName = rawName => {
    const name = String(rawName ?? '').trim();
    if (!name) return '';
    if (!autoGroupNames.has(name)) return name;
    if (boundGroupNames.has(name)) return boundTitle;
    if (unboundGroupNames.has(name)) return unboundTitle;
    return name;
  };

  // 合并 v4 flat 分组（优先）与 v3 legacy binding 分组（兜底）
  const flatBucket =
    rawState.flat && typeof rawState.flat === 'object' ? rawState.flat : { order: [], groups: {} };
  const flatGroups =
    flatBucket.groups && typeof flatBucket.groups === 'object' ? flatBucket.groups : {};
  const rawBucketGroups = { ...flatGroups };
  const rawBucketOrder = Array.isArray(flatBucket.order) ? [...flatBucket.order] : [];

  const legacyBinding =
    rawState.binding && typeof rawState.binding === 'object' ? rawState.binding : null;
  if (Object.keys(rawBucketGroups).length === 0 && legacyBinding) {
    for (const subKey of ['bound', 'unbound']) {
      const sub = legacyBinding[subKey];
      if (!sub || typeof sub !== 'object') continue;
      for (const [gName, members] of Object.entries(sub.groups || {})) {
        if (!rawBucketGroups[gName]) rawBucketGroups[gName] = members;
      }
      if (Array.isArray(sub.order)) {
        rawBucketOrder.push(...sub.order);
      }
    }
  }

  const normalizedGroups = {};
  const manualGroupedNames = new Set();

  for (const [rawName, members] of Object.entries(rawBucketGroups)) {
    const groupName = String(rawName ?? '').trim();
    if (!groupName || autoGroupNames.has(groupName)) continue;
    const seen = new Set();
    const filtered = (Array.isArray(members) ? members : [])
      .map(x => String(x ?? '').trim())
      .filter(x => {
        if (!x || seen.has(x) || !worldSet.has(x) || manualGroupedNames.has(x)) return false;
        seen.add(x);
        return true;
      });
    if (filtered.length === 0) continue;
    normalizedGroups[groupName] = filtered;
    for (const n of filtered) manualGroupedNames.add(n);
  }

  const buildAutoMembers = (isBound, isEnabled) => {
    if (!isEnabled) return [];
    const candidateGroupNames = isBound
      ? [boundTitle, PT_LEGACY_BOUND_TITLE, PT_LEGACY_UNBOUND_TITLE, unboundTitle]
      : [unboundTitle, PT_LEGACY_UNBOUND_TITLE, PT_LEGACY_BOUND_TITLE, boundTitle];
    const merged = [];
    const seen = new Set();

    for (const gName of candidateGroupNames) {
      const members = rawBucketGroups[gName];
      if (!Array.isArray(members)) continue;
      for (const raw of members) {
        const name = String(raw ?? '').trim();
        if (!name || seen.has(name) || !worldSet.has(name) || manualGroupedNames.has(name)) continue;
        if (boundSet.has(name) !== isBound) continue;
        seen.add(name);
        merged.push(name);
      }
    }
    for (const name of cleanWorldNames) {
      if (seen.has(name) || manualGroupedNames.has(name)) continue;
      if (boundSet.has(name) !== isBound) continue;
      seen.add(name);
      merged.push(name);
    }
    return merged;
  };

  const unboundAutoMembers = buildAutoMembers(false, unboundEnabled);
  const boundAutoMembers = buildAutoMembers(true, boundEnabled);
  if (unboundAutoMembers.length > 0) normalizedGroups[unboundTitle] = unboundAutoMembers;
  if (boundAutoMembers.length > 0) normalizedGroups[boundTitle] = boundAutoMembers;

  const groupedNames = new Set();
  for (const members of Object.values(normalizedGroups)) {
    for (const n of members) groupedNames.add(n);
  }
  const ungroupedNames = cleanWorldNames.filter(n => !groupedNames.has(n));

  const renderedGroups = new Set();
  const renderedItems = new Set();
  const items = [];

  for (const rawTok of rawBucketOrder) {
    const parsed = parsePtOrderToken(rawTok);
    if (parsed.type === 'group' || parsed.type === 'legacy_group') {
      const groupName = normalizeAutoGroupName(parsed.value);
      const members = normalizedGroups[groupName];
      if (!groupName || !members?.length || renderedGroups.has(groupName)) continue;
      renderedGroups.add(groupName);
      items.push({
        type: 'group',
        key: groupName,
        name: groupName,
        books: members,
        isAuto: autoGroupNames.has(groupName),
      });
    } else if (parsed.type === 'item') {
      const bookName = parsed.value;
      if (!bookName || renderedItems.has(bookName) || groupedNames.has(bookName) || !worldSet.has(bookName)) {
        continue;
      }
      renderedItems.add(bookName);
      items.push({ type: 'book', name: bookName });
    }
  }

  for (const groupName of Object.keys(normalizedGroups)) {
    if (renderedGroups.has(groupName)) continue;
    renderedGroups.add(groupName);
    items.push({
      type: 'group',
      key: groupName,
      name: groupName,
      books: normalizedGroups[groupName],
      isAuto: autoGroupNames.has(groupName),
    });
  }

  for (const bookName of ungroupedNames) {
    if (renderedItems.has(bookName)) continue;
    renderedItems.add(bookName);
    items.push({ type: 'book', name: bookName });
  }

  const groups = items.filter(it => it.type === 'group');
  if (groups.length === 0) {
    return empty;
  }

  return {
    available: true,
    items,
    groups,
    metaByBook: {},
    source: 'presetTransfer',
    sourceLabel: '预设转移分组',
  };
}

// =============================================================================
// 兼容「世界书使用优化插件 (Mio-Ame/worldbook-organizer)」书本层级分组、别名/备注与条目分组
// - 书本分组读取 `extensionSettings.worldbook_organizer`
// - 条目分组读取 `extensionSettings.worldbook_entry_groups.books[bookName]`
// =============================================================================

const WBO_MODULE_NAME = 'worldbook_organizer';
const WBO_ENTRY_GROUPS_MODULE_NAME = 'worldbook_entry_groups';
const WBO_SPECIAL_CHAR = '__char__';
const WBO_SPECIAL_UNGROUPED = '__ungrouped__';
const WBO_VALID_ENTRY_MODES = new Set(['normal', 'if_line', 'radio', 'scene']);

function sanitizeCssHexColor(raw) {
  const clean = String(raw ?? '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(clean) ? clean : '';
}

function orderBooksByCustomList(books, customOrder) {
  if (!Array.isArray(customOrder) || customOrder.length === 0) return [...books];
  const rank = new Map();
  customOrder.forEach((name, idx) => {
    const clean = String(name ?? '').trim();
    if (clean && !rank.has(clean)) rank.set(clean, idx);
  });
  return [...books].sort((a, b) => {
    const ra = rank.has(a) ? rank.get(a) : Number.MAX_SAFE_INTEGER;
    const rb = rank.has(b) ? rank.get(b) : Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    return 0;
  });
}

/**
 * 读取并解析「世界书使用优化插件 (worldbook-organizer)」的书本分组、置顶、别名与备注。
 * 未安装或无有效分组数据时返回 `{ available: false, items: [], groups: [], metaByBook: {}, source: 'none' }`。
 */
export function readWorldbookOrganizerGroups({
  getContext,
  worldNames = [],
} = {}) {
  const empty = {
    available: false,
    items: [],
    groups: [],
    metaByBook: {},
    source: 'none',
    sourceLabel: '',
  };
  const cleanWorldNames = (Array.isArray(worldNames) ? worldNames : [])
    .map(n => String(n ?? '').trim())
    .filter(Boolean);
  if (cleanWorldNames.length === 0) return empty;

  const ctx = typeof getContext === 'function' ? getContext() : null;
  const raw =
    ctx?.extensionSettings?.[WBO_MODULE_NAME] ||
    ctx?.extension_settings?.[WBO_MODULE_NAME] ||
    null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty;

  const rawGroups = Array.isArray(raw.groups) ? raw.groups : [];
  const rawAssignments =
    raw.assignments && typeof raw.assignments === 'object' && !Array.isArray(raw.assignments)
      ? raw.assignments
      : {};
  const rawAliases =
    raw.aliases && typeof raw.aliases === 'object' && !Array.isArray(raw.aliases)
      ? raw.aliases
      : {};
  const rawNotes =
    raw.notes && typeof raw.notes === 'object' && !Array.isArray(raw.notes)
      ? raw.notes
      : {};
  const rawPinned = Array.isArray(raw.pinnedBooks) ? raw.pinnedBooks : [];
  const rawBookOrders =
    raw.bookOrders && typeof raw.bookOrders === 'object' && !Array.isArray(raw.bookOrders)
      ? raw.bookOrders
      : {};
  const rawCachedCharBindings =
    raw.cachedCharBindings &&
    typeof raw.cachedCharBindings === 'object' &&
    !Array.isArray(raw.cachedCharBindings)
      ? raw.cachedCharBindings
      : {};
  const rawCharOverrides =
    raw.charBookOverrides &&
    typeof raw.charBookOverrides === 'object' &&
    !Array.isArray(raw.charBookOverrides)
      ? raw.charBookOverrides
      : {};

  const hasOrganizerData =
    rawGroups.length > 0 ||
    rawPinned.length > 0 ||
    Object.keys(rawAssignments).length > 0 ||
    Object.keys(rawAliases).length > 0 ||
    Object.keys(rawNotes).length > 0 ||
    Object.keys(rawCachedCharBindings).length > 0 ||
    Object.keys(rawCharOverrides).length > 0;
  if (!hasOrganizerData) return empty;

  const worldSet = new Set(cleanWorldNames);
  const pinnedList = [];
  const pinnedSet = new Set();
  for (const rawName of rawPinned) {
    const clean = String(rawName ?? '').trim();
    if (clean && worldSet.has(clean) && !pinnedSet.has(clean)) {
      pinnedSet.add(clean);
      pinnedList.push(clean);
    }
  }

  const metaByBook = {};
  for (const wName of cleanWorldNames) {
    const alias = String(rawAliases[wName] ?? '').trim();
    const note = String(rawNotes[wName] ?? '').trim();
    const pinned = pinnedSet.has(wName);
    if (alias || note || pinned) {
      metaByBook[wName] = { alias, note, pinned };
    }
  }

  const customGroups = [];
  const customGroupById = new Map();
  for (const g of rawGroups) {
    if (!g || typeof g !== 'object') continue;
    const id = String(g.id ?? '').trim();
    const name = String(g.name ?? '').trim();
    if (!id || !name || customGroupById.has(id)) continue;
    const norm = {
      id,
      name: name.slice(0, 60),
      color: sanitizeCssHexColor(g.color),
      collapsed: Boolean(g.collapsed),
    };
    customGroups.push(norm);
    customGroupById.set(id, norm);
  }

  // 合并酒馆内存角色绑定 + worldbook_organizer 懒加载缓存 + 手动覆写
  const charBoundSet = collectCharacterLinkedWorldbookSet(ctx);
  for (const entry of Object.values(rawCachedCharBindings)) {
    if (!entry || typeof entry !== 'object') continue;
    const p = String(entry.primary ?? '').trim();
    const emb = String(entry.embedded ?? '').trim();
    if (p) charBoundSet.add(p);
    if (emb) charBoundSet.add(emb);
  }
  for (const [bookName, flag] of Object.entries(rawCharOverrides)) {
    const clean = String(bookName ?? '').trim();
    if (!clean) continue;
    if (flag === true) charBoundSet.add(clean);
    else if (flag === false) charBoundSet.delete(clean);
  }

  const membersByGroupId = new Map();
  for (const g of customGroups) membersByGroupId.set(g.id, []);
  const assignedBooks = new Set();

  for (const wName of cleanWorldNames) {
    const gid = String(rawAssignments[wName] ?? '').trim();
    if (gid && membersByGroupId.has(gid)) {
      membersByGroupId.get(gid).push(wName);
      assignedBooks.add(wName);
    }
  }

  const charMembers = orderBooksByCustomList(
    cleanWorldNames.filter(n => !assignedBooks.has(n) && charBoundSet.has(n)),
    rawBookOrders[WBO_SPECIAL_CHAR],
  );
  const ungroupedMembers = orderBooksByCustomList(
    cleanWorldNames.filter(n => !assignedBooks.has(n) && !charBoundSet.has(n)),
    rawBookOrders[WBO_SPECIAL_UNGROUPED],
  );

  const items = [];
  if (pinnedList.length > 0) {
    items.push({
      type: 'group',
      key: '__wbo_pinned__',
      name: '置顶世界书',
      books: pinnedList,
      isAuto: true,
      isPinned: true,
    });
  }

  const sectionOrder = Array.isArray(raw.sectionOrder) ? raw.sectionOrder : [];
  const emittedSections = new Set();

  const emitSection = sectionId => {
    const cleanId = String(sectionId ?? '').trim();
    if (!cleanId || emittedSections.has(cleanId)) return;
    emittedSections.add(cleanId);

    if (cleanId === WBO_SPECIAL_CHAR) {
      if (charMembers.length > 0) {
        items.push({
          type: 'group',
          key: WBO_SPECIAL_CHAR,
          name: '角色世界书',
          books: charMembers,
          isAuto: true,
        });
      }
      return;
    }

    if (cleanId === WBO_SPECIAL_UNGROUPED) {
      if (ungroupedMembers.length > 0) {
        items.push({
          type: 'group',
          key: WBO_SPECIAL_UNGROUPED,
          name: '未分组',
          books: ungroupedMembers,
          isAuto: true,
        });
      }
      return;
    }

    const grp = customGroupById.get(cleanId);
    if (!grp) return;
    const members = orderBooksByCustomList(
      membersByGroupId.get(grp.id) || [],
      rawBookOrders[grp.id],
    );
    if (members.length === 0) return;
    items.push({
      type: 'group',
      key: grp.id,
      name: grp.name,
      color: grp.color,
      books: members,
      isAuto: false,
    });
  };

  for (const sid of sectionOrder) {
    emitSection(sid);
  }
  for (const g of customGroups) {
    emitSection(g.id);
  }
  emitSection(WBO_SPECIAL_CHAR);
  emitSection(WBO_SPECIAL_UNGROUPED);

  const groups = items.filter(it => it.type === 'group');
  const hasRealGrouping =
    groups.some(g => !g.isAuto || g.isPinned || g.key === WBO_SPECIAL_CHAR) ||
    Object.keys(metaByBook).length > 0;
  if (!hasRealGrouping || groups.length === 0) {
    return empty;
  }

  return {
    available: true,
    items,
    groups,
    metaByBook,
    source: 'worldbookOrganizer',
    sourceLabel: '世界书优化分组',
  };
}

export const SMART_RESOURCE_GROUPS_MODULE_NAME = 'smart_resource_groups';

function normalizeSmartGroupWorldKey(value) {
  return String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
}

/**
 * 读取并解析「嘎嘎资源分组 (SillyTavern-SmartGroups)」的世界书书库分组（纯读零篡改）。
 */
export function readSmartGroupsWorldbookGroups({
  getContext,
  worldNames = [],
} = {}) {
  const empty = {
    available: false,
    items: [],
    groups: [],
    metaByBook: {},
    source: 'none',
    sourceLabel: '',
  };
  const cleanWorldNames = (Array.isArray(worldNames) ? worldNames : [])
    .map(n => String(n ?? '').trim())
    .filter(Boolean);
  if (cleanWorldNames.length === 0) return empty;

  const ctx = typeof getContext === 'function' ? getContext() : null;
  const bag =
    ctx?.extensionSettings?.[SMART_RESOURCE_GROUPS_MODULE_NAME] ||
    ctx?.extension_settings?.[SMART_RESOURCE_GROUPS_MODULE_NAME] ||
    null;
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) return empty;
  if (bag.enabled === false || bag.enhanceWorldInfo === false) return empty;

  const res =
    bag.resources && typeof bag.resources === 'object' && !Array.isArray(bag.resources)
      ? bag.resources['world-info']
      : null;
  if (!res || typeof res !== 'object' || Array.isArray(res)) return empty;

  const rawGroups = Array.isArray(res.groups) ? res.groups : [];
  const customGroups = [];
  const groupById = new Map();
  for (const g of rawGroups) {
    if (!g || typeof g !== 'object') continue;
    const id = String(g.id ?? '').trim();
    const name = normalizeSmartGroupWorldKey(g.name).slice(0, 60);
    if (!id || !name || groupById.has(id)) continue;
    const norm = { id, name, isAuto: Boolean(g.auto) };
    customGroups.push(norm);
    groupById.set(id, norm);
  }
  if (customGroups.length === 0) return empty;

  const rawAssignments =
    res.assignments && typeof res.assignments === 'object' && !Array.isArray(res.assignments)
      ? res.assignments
      : {};
  const normalizedAssignments = new Map();
  for (const [rawKey, gid] of Object.entries(rawAssignments)) {
    const cleanGid = String(gid ?? '').trim();
    if (!cleanGid || !groupById.has(cleanGid)) continue;
    const normKey = normalizeSmartGroupWorldKey(rawKey);
    if (normKey && !normalizedAssignments.has(normKey)) {
      normalizedAssignments.set(normKey, cleanGid);
    }
  }

  const membersByGroupId = new Map();
  for (const g of customGroups) membersByGroupId.set(g.id, []);
  const ungrouped = [];

  for (const wName of cleanWorldNames) {
    const directGid = String(rawAssignments[wName] ?? '').trim();
    const gid =
      (directGid && groupById.has(directGid) ? directGid : '') ||
      normalizedAssignments.get(normalizeSmartGroupWorldKey(wName)) ||
      '';
    if (gid && membersByGroupId.has(gid)) {
      membersByGroupId.get(gid).push(wName);
    } else {
      ungrouped.push(wName);
    }
  }

  const items = [];
  for (const g of customGroups) {
    const books = membersByGroupId.get(g.id) || [];
    if (books.length === 0) continue;
    items.push({
      type: 'group',
      key: g.id,
      name: g.name,
      color: '',
      books,
      isAuto: false,
    });
  }
  if (items.length === 0) return empty;

  if (ungrouped.length > 0) {
    items.push({
      type: 'group',
      key: '__srg_ungrouped__',
      name: '未分组',
      books: ungrouped,
      isAuto: true,
    });
  }

  return {
    available: true,
    items,
    groups: items.filter(it => it.type === 'group'),
    metaByBook: {},
    source: 'smartGroups',
    sourceLabel: '嘎嘎资源分组',
  };
}

/**
 * 统一探测外部世界书书库分组来源：兼容「世界书使用优化插件 (worldbook-organizer)」、
 * 「嘎嘎资源分组 (SillyTavern-SmartGroups)」与「预设转移工具 (Preset Transfer)」。
 */
export function readExternalWorldbookLibraryGroups({
  getContext,
  worldNames = [],
  storage = null,
} = {}) {
  const wbo = readWorldbookOrganizerGroups({ getContext, worldNames });
  const srg = readSmartGroupsWorldbookGroups({ getContext, worldNames });
  if (wbo.available && srg.available) {
    const doc = globalThis.document;
    const srgMounted = Boolean(
      doc?.getElementById?.('srg-menu-entry') || doc?.getElementById?.('srg-settings'),
    );
    const wboMounted = Boolean(
      doc?.getElementById?.('wbo-settings-container') ||
        doc?.querySelector?.('[data-wbo-managed], .wbo-book-group, #wbo_panel'),
    );
    if (srgMounted && !wboMounted) return srg;
    return wbo;
  }
  if (wbo.available) return wbo;
  if (srg.available) return srg;
  const pt = readPresetTransferWorldbookGroups({ getContext, worldNames, storage });
  if (pt.available) return pt;
  return {
    available: false,
    items: [],
    groups: [],
    metaByBook: {},
    source: 'none',
    sourceLabel: '',
  };
}

function readWorldbookOrganizerEntryGroups({ getContext = null, bookName = '', validUids = null } = {}) {
  const cleanBook = String(bookName ?? '').trim();
  if (!cleanBook || typeof getContext !== 'function') return null;
  const ctx = getContext();
  const root =
    ctx?.extensionSettings?.[WBO_ENTRY_GROUPS_MODULE_NAME] ||
    ctx?.extension_settings?.[WBO_ENTRY_GROUPS_MODULE_NAME] ||
    null;
  const rawBook =
    root?.books && typeof root.books === 'object' && !Array.isArray(root.books)
      ? root.books[cleanBook]
      : null;
  if (!rawBook || typeof rawBook !== 'object' || !Array.isArray(rawBook.groups)) return null;

  const pinnedGroupIds = Array.isArray(rawBook.pinnedGroupIds)
    ? rawBook.pinnedGroupIds.map(id => String(id ?? '').trim()).filter(Boolean)
    : [];
  const pinnedRank = new Map();
  pinnedGroupIds.forEach((id, idx) => {
    if (!pinnedRank.has(id)) pinnedRank.set(id, idx);
  });

  const seenIds = new Set();
  const parsedGroups = [];
  for (let i = 0; i < rawBook.groups.length; i += 1) {
    const g = rawBook.groups[i];
    if (!g || typeof g !== 'object') continue;
    const id = String(g.id ?? '').trim();
    const name = String(g.name ?? '').trim().slice(0, 60);
    if (!id || !name || id === WBO_SPECIAL_UNGROUPED || seenIds.has(id)) continue;
    seenIds.add(id);
    const rawMode = String(g.mode ?? 'normal').trim();
    const mode = WBO_VALID_ENTRY_MODES.has(rawMode) ? rawMode : 'normal';
    parsedGroups.push({
      id,
      name,
      mode,
      collapsed: Boolean(g.collapsed),
      pinned: pinnedRank.has(id),
      rawOrder: i,
    });
  }
  if (parsedGroups.length === 0) return null;

  parsedGroups.sort((a, b) => {
    const pa = pinnedRank.has(a.id) ? pinnedRank.get(a.id) : Number.MAX_SAFE_INTEGER;
    const pb = pinnedRank.has(b.id) ? pinnedRank.get(b.id) : Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    return a.rawOrder - b.rawOrder;
  });

  const groups = parsedGroups.map((g, idx) => ({
    id: g.id,
    name: g.name,
    mode: g.mode,
    order: idx,
    collapsed: g.collapsed,
    pinned: g.pinned,
  }));

  const entries = {};
  const rawAssign =
    rawBook.assignments && typeof rawBook.assignments === 'object' && !Array.isArray(rawBook.assignments)
      ? rawBook.assignments
      : {};
  for (const [rawUid, rawGid] of Object.entries(rawAssign)) {
    const uidKey = String(rawUid ?? '').trim();
    const gid = String(rawGid ?? '').trim();
    if (!uidKey || !gid || !seenIds.has(gid)) continue;
    if (validUids instanceof Set && !validUids.has(uidKey)) continue;
    entries[uidKey] = { groupId: gid };
  }

  const pinnedEntryUids = Array.isArray(rawBook.pinnedEntryUids)
    ? rawBook.pinnedEntryUids
        .map(u => String(u ?? '').trim())
        .filter(u => u && (!(validUids instanceof Set) || validUids.has(u)))
    : [];

  return {
    groups,
    entries,
    pinnedEntryUids,
    ungroupedCollapsed: Boolean(rawBook.ungroupedCollapsed),
    source: 'worldbookOrganizer',
  };
}

// =============================================================================
// 世界书条目极简分组（存放在 `bookData.extensions.stmEntryGroups`，绝不篡改原生 `entry.group` 互斥包含组；
// 并自动兼容读取「预设转移工具」写入的 `bookData.extensions.presetTransfer.worldbookEntryGrouping`）
// =============================================================================

function normalizeWorldInfoEntryGroupState(rawState, validUids = null) {
  const rawGroups = Array.isArray(rawState?.groups) ? rawState.groups : [];
  const seen = new Set();
  const baseGroups = rawGroups
    .filter(g => g && typeof g === 'object' && String(g.id || '').trim())
    .map((g, idx) => ({
      id: String(g.id).trim(),
      name: String(g.name || '未命名分组').trim().slice(0, 60) || '未命名分组',
      order: Number.isFinite(Number(g.order)) ? Number(g.order) : idx,
      collapsed: Boolean(g.collapsed),
      rawParentId: typeof g.parentId === 'string' ? g.parentId.trim() : '',
    }))
    .sort((a, b) => a.order - b.order)
    .filter(g => {
      if (seen.has(g.id)) return false;
      seen.add(g.id);
      return true;
    });

  // 校验并收敛嵌套层级至最多 2 级（一级父组 -> 二级子组），防止自引用、循环或缺失父组造成分组丢失
  const byId = new Map(baseGroups.map(g => [g.id, g]));
  const groups = baseGroups.map((g, idx) => {
    let resolvedParentId = '';
    if (g.rawParentId && g.rawParentId !== g.id && byId.has(g.rawParentId)) {
      const parentObj = byId.get(g.rawParentId);
      // 仅允许挂在一级分组下；若目标父组本身也有有效父组，则自动归平至该顶级父组防 3 级过深
      if (parentObj && !parentObj.rawParentId) {
        resolvedParentId = parentObj.id;
      } else if (
        parentObj?.rawParentId &&
        parentObj.rawParentId !== g.id &&
        byId.has(parentObj.rawParentId) &&
        !byId.get(parentObj.rawParentId)?.rawParentId
      ) {
        resolvedParentId = parentObj.rawParentId;
      }
    }
    const clean = {
      id: g.id,
      name: g.name,
      order: idx,
      collapsed: g.collapsed,
    };
    if (resolvedParentId) {
      clean.parentId = resolvedParentId;
    }
    return clean;
  });

  const validGroupIds = new Set(groups.map(g => g.id));
  const entries = {};
  const rawMap = rawState?.entries && typeof rawState.entries === 'object' ? rawState.entries : {};
  for (const [uidKey, meta] of Object.entries(rawMap)) {
    const gid = typeof meta === 'string' ? meta.trim() : String(meta?.groupId || '').trim();
    if (!gid || !validGroupIds.has(gid)) continue;
    if (validUids instanceof Set && !validUids.has(String(uidKey))) continue;
    entries[String(uidKey)] = { groupId: gid };
  }
  return { groups, entries };
}

/**
 * 获取指定分组及其所有直系子分组的 ID 列表（包含自身，供整组开关与计数聚合使用）。
 */
export function getWorldInfoEntryGroupSubtreeIds(groupState, groupId) {
  const cleanId = String(groupId || '').trim();
  if (!cleanId) return [];
  const groups = Array.isArray(groupState?.groups) ? groupState.groups : [];
  if (!groups.some(g => g.id === cleanId)) return [];
  const out = [cleanId];
  for (const g of groups) {
    if (g.parentId === cleanId) {
      out.push(g.id);
    }
  }
  return out;
}

/**
 * 按树形层级顺序输出扁平分组选项列表（一级分组紧跟其全部二级子分组，带 `depth` 与 `displayPath`）。
 */
export function buildOrderedWorldInfoEntryGroupOptions(groupState) {
  const groups = Array.isArray(groupState?.groups) ? groupState.groups : [];
  const topGroups = groups.filter(g => !g.parentId);
  const childrenByParent = new Map();
  for (const g of groups) {
    if (!g.parentId) continue;
    if (!childrenByParent.has(g.parentId)) childrenByParent.set(g.parentId, []);
    childrenByParent.get(g.parentId).push(g);
  }
  const out = [];
  for (const parent of topGroups) {
    out.push({
      id: parent.id,
      name: parent.name,
      parentId: '',
      depth: 0,
      displayPath: parent.name,
    });
    for (const child of childrenByParent.get(parent.id) || []) {
      out.push({
        id: child.id,
        name: child.name,
        parentId: parent.id,
        depth: 1,
        displayPath: `${parent.name} / ${child.name}`,
      });
    }
  }
  return out;
}

function parsePresetTransferWorldEntryGroups(rawList, orderedUids = []) {
  const list = Array.isArray(rawList) ? rawList : rawList && typeof rawList === 'object' ? [rawList] : [];
  if (list.length === 0 || !Array.isArray(orderedUids) || orderedUids.length === 0) {
    return null;
  }

  const uidIndex = new Map();
  orderedUids.forEach((uid, idx) => uidIndex.set(String(uid), idx));

  const resolvedGroups = [];
  const entries = {};
  const seenIds = new Set();

  for (let i = 0; i < list.length; i += 1) {
    const raw = list[i];
    if (!raw || typeof raw !== 'object') continue;

    let startUid = raw.startUid != null ? String(raw.startUid).trim() : '';
    let endUid = raw.endUid != null ? String(raw.endUid).trim() : '';
    if ((!startUid || !endUid) && typeof raw.startIndex === 'number' && typeof raw.endIndex === 'number') {
      startUid = orderedUids[raw.startIndex] != null ? String(orderedUids[raw.startIndex]) : '';
      endUid = orderedUids[raw.endIndex] != null ? String(orderedUids[raw.endIndex]) : '';
    }
    if (!startUid || !endUid) continue;

    const sIdx = uidIndex.get(startUid);
    const eIdx = uidIndex.get(endUid);
    if (sIdx === undefined || eIdx === undefined) continue;

    const start = Math.min(sIdx, eIdx);
    const end = Math.max(sIdx, eIdx);
    const memberUids = orderedUids.slice(start, end + 1);
    if (memberUids.length === 0) continue;

    let id = String(raw.id || '').trim() || `pt_wi_eg_${i}`;
    while (seenIds.has(id)) id = `${id}_${i}`;
    seenIds.add(id);

    const name = String(raw.name || raw.groupName || '分组').trim().slice(0, 60) || '分组';
    resolvedGroups.push({
      id,
      name,
      order: start,
      collapsed: true,
      rawIndex: i,
    });
    for (const uid of memberUids) {
      entries[String(uid)] = { groupId: id };
    }
  }

  if (resolvedGroups.length === 0) return null;

  // 若存在区间重叠，遵循后覆盖先的规则后，仅保留仍有归属条目的有效组并按世界书真实顺序排序
  const usedGroupIds = new Set(Object.values(entries).map(meta => meta.groupId));
  const groups = resolvedGroups
    .filter(g => usedGroupIds.has(g.id))
    .sort((a, b) => a.order - b.order)
    .map((g, idx) => ({
      id: g.id,
      name: g.name,
      order: idx,
      collapsed: g.collapsed,
      rawIndex: g.rawIndex,
    }));

  if (groups.length === 0) return null;
  return { groups, entries, source: 'presetTransfer' };
}

export function readWorldInfoEntryGroups(bookData, { getContext = null, bookName = '' } = {}) {
  const orderedUids = readWorldInfoEntries(bookData).entries.map(item => String(item.uid));
  const validUids = new Set(orderedUids);

  const stmRaw = bookData?.extensions?.stmEntryGroups ?? null;
  if (stmRaw && typeof stmRaw === 'object') {
    const norm = normalizeWorldInfoEntryGroupState(stmRaw, validUids);
    if (norm.groups.length > 0) {
      return { ...norm, source: 'stm' };
    }
  }

  const wboEntryGroups = readWorldbookOrganizerEntryGroups({
    getContext,
    bookName,
    validUids,
  });
  if (wboEntryGroups && wboEntryGroups.groups.length > 0) {
    return wboEntryGroups;
  }

  const ptRaw = bookData?.extensions?.presetTransfer?.worldbookEntryGrouping ?? null;
  if (ptRaw) {
    const parsedPt = parsePresetTransferWorldEntryGroups(ptRaw, orderedUids);
    if (parsedPt && parsedPt.groups.length > 0) {
      return parsedPt;
    }
  }

  const legacyRaw =
    bookData?.extensions?.baibaiToolkit?.worldInfoEntryGroups ??
    bookData?.extensions?.entryGroups ??
    null;
  if (!legacyRaw || typeof legacyRaw !== 'object') {
    return { groups: [], entries: {}, source: 'none' };
  }
  const legacyNorm = normalizeWorldInfoEntryGroupState(legacyRaw, validUids);
  return { ...legacyNorm, source: legacyNorm.groups.length > 0 ? 'legacy' : 'none' };
}

export function writeWorldInfoEntryGroups(bookData, groupState) {
  if (!bookData || typeof bookData !== 'object') {
    return { groups: [], entries: {} };
  }
  const normalized = normalizeWorldInfoEntryGroupState(groupState);
  if (normalized.groups.length === 0) {
    if (bookData.extensions?.stmEntryGroups) {
      delete bookData.extensions.stmEntryGroups;
      if (Object.keys(bookData.extensions).length === 0) {
        delete bookData.extensions;
      }
    }
    return normalized;
  }
  if (!bookData.extensions || typeof bookData.extensions !== 'object') {
    bookData.extensions = {};
  }
  bookData.extensions.stmEntryGroups = structuredClone(normalized);
  return normalized;
}

export function createWorldInfoEntryGroup(
  bookData,
  name,
  { initialUids = [], parentId = '' } = {},
) {
  const cleanName = String(name || '').trim().slice(0, 60);
  if (!cleanName || !bookData || typeof bookData !== 'object') {
    return { ok: false, reason: 'invalid_name' };
  }
  const state = readWorldInfoEntryGroups(bookData);
  const cleanParentId = String(parentId || '').trim();
  let resolvedParent = null;
  if (cleanParentId) {
    const found = state.groups.find(g => g.id === cleanParentId) || null;
    if (found) {
      resolvedParent = found.parentId
        ? state.groups.find(g => g.id === found.parentId) || found
        : found;
      resolvedParent.collapsed = false;
    }
  }
  const id = `stm_wg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const group = {
    id,
    name: cleanName,
    order: state.groups.length,
    collapsed: false,
    ...(resolvedParent ? { parentId: resolvedParent.id } : {}),
  };
  state.groups.push(group);
  for (const uid of Array.isArray(initialUids) ? initialUids : []) {
    if (uid !== undefined && uid !== null && String(uid).trim() !== '') {
      state.entries[String(uid)] = { groupId: id };
    }
  }
  const saved = writeWorldInfoEntryGroups(bookData, state);
  const savedGroup = saved.groups.find(g => g.id === id) || group;
  return { ok: true, group: savedGroup, state: saved };
}

export function renameWorldInfoEntryGroup(bookData, groupId, newName) {
  const cleanName = String(newName || '').trim().slice(0, 60);
  if (!cleanName) return { ok: false, reason: 'invalid_name' };
  const state = readWorldInfoEntryGroups(bookData);
  const target = state.groups.find(g => g.id === groupId);
  if (!target) return { ok: false, reason: 'not_found' };

  if (state.source === 'presetTransfer') {
    const ptList = bookData?.extensions?.presetTransfer?.worldbookEntryGrouping;
    if (Array.isArray(ptList) && typeof target.rawIndex === 'number' && ptList[target.rawIndex]) {
      ptList[target.rawIndex].name = cleanName;
      target.name = cleanName;
      return { ok: true, group: target, state: readWorldInfoEntryGroups(bookData) };
    }
  }

  target.name = cleanName;
  const saved = writeWorldInfoEntryGroups(bookData, state);
  return { ok: true, group: target, state: saved };
}

export function readWorldInfoEntryGroupToggleMemory(bookData, groupId, validMemberUids = null) {
  const cleanGid = String(groupId || '').trim();
  if (!cleanGid) return [];
  const rawMap = bookData?.extensions?.stmEntryGroupToggleMemory;
  const rawList = rawMap && typeof rawMap === 'object' ? rawMap[cleanGid] : null;
  if (!Array.isArray(rawList) || rawList.length === 0) return [];
  const validSet = validMemberUids instanceof Set ? validMemberUids : null;
  const out = [];
  const seen = new Set();
  for (const item of rawList) {
    const uidKey = String(item ?? '').trim();
    if (!uidKey || seen.has(uidKey)) continue;
    if (validSet && !validSet.has(uidKey)) continue;
    seen.add(uidKey);
    out.push(uidKey);
  }
  return out;
}

function writeWorldInfoEntryGroupToggleMemory(bookData, groupId, enabledUids) {
  if (!bookData || typeof bookData !== 'object') return;
  const cleanGid = String(groupId || '').trim();
  if (!cleanGid) return;
  const cleanList = Array.isArray(enabledUids)
    ? [...new Set(enabledUids.map(v => String(v ?? '').trim()).filter(Boolean))]
    : [];
  if (cleanList.length === 0) {
    if (bookData.extensions?.stmEntryGroupToggleMemory) {
      delete bookData.extensions.stmEntryGroupToggleMemory[cleanGid];
      if (Object.keys(bookData.extensions.stmEntryGroupToggleMemory).length === 0) {
        delete bookData.extensions.stmEntryGroupToggleMemory;
        if (Object.keys(bookData.extensions).length === 0) {
          delete bookData.extensions;
        }
      }
    }
    return;
  }
  if (!bookData.extensions || typeof bookData.extensions !== 'object') {
    bookData.extensions = {};
  }
  if (
    !bookData.extensions.stmEntryGroupToggleMemory ||
    typeof bookData.extensions.stmEntryGroupToggleMemory !== 'object'
  ) {
    bookData.extensions.stmEntryGroupToggleMemory = {};
  }
  bookData.extensions.stmEntryGroupToggleMemory[cleanGid] = cleanList;
}

/**
 * 解散世界书条目分组（仅解除分组归属，绝不删除任何条目，亦不触碰原生 `entry.group`）。
 */
export function deleteWorldInfoEntryGroup(bookData, groupId) {
  const state = readWorldInfoEntryGroups(bookData);
  const target = state.groups.find(g => g.id === groupId);
  if (!target) {
    return { ok: false, reason: 'not_found' };
  }

  writeWorldInfoEntryGroupToggleMemory(bookData, groupId, []);

  if (state.source === 'presetTransfer') {
    const ptList = bookData?.extensions?.presetTransfer?.worldbookEntryGrouping;
    if (Array.isArray(ptList) && typeof target.rawIndex === 'number' && ptList[target.rawIndex]) {
      ptList.splice(target.rawIndex, 1);
      return { ok: true, state: readWorldInfoEntryGroups(bookData) };
    }
  }

  // 解散一级父组：旗下子分组自动安全提升为一级分组，直属条目退回未分组；
  // 解散二级子组：组内条目自动退回其上级父分组（绝不删除任何条目）
  const promotedChildren = [];
  const nextGroups = state.groups
    .filter(g => g.id !== groupId)
    .map(g => {
      if (g.parentId === groupId) {
        promotedChildren.push(g.id);
        const copy = { ...g };
        delete copy.parentId;
        return copy;
      }
      return g;
    });
  const fallbackParentId =
    target.parentId && nextGroups.some(g => g.id === target.parentId) ? target.parentId : '';
  const nextEntries = {};
  for (const [uidKey, meta] of Object.entries(state.entries)) {
    if (meta?.groupId === groupId) {
      if (fallbackParentId) {
        nextEntries[uidKey] = { groupId: fallbackParentId };
      }
    } else {
      nextEntries[uidKey] = meta;
    }
  }
  const saved = writeWorldInfoEntryGroups(bookData, { groups: nextGroups, entries: nextEntries });
  return {
    ok: true,
    state: saved,
    promotedChildrenCount: promotedChildren.length,
    returnedToParentId: fallbackParentId,
  };
}

export function setWorldInfoEntryGroupCollapsed(
  bookData,
  groupId,
  collapsed,
  { expandAncestors = false } = {},
) {
  const state = readWorldInfoEntryGroups(bookData);
  const target = state.groups.find(g => g.id === groupId);
  if (!target) return { ok: false, reason: 'not_found' };
  target.collapsed = Boolean(collapsed);
  if (expandAncestors && !target.collapsed && target.parentId) {
    const parent = state.groups.find(g => g.id === target.parentId);
    if (parent) parent.collapsed = false;
  }
  const saved = writeWorldInfoEntryGroups(bookData, state);
  return { ok: true, collapsed: target.collapsed, state: saved };
}

export function setAllWorldInfoEntryGroupsCollapsed(bookData, collapsed) {
  const state = readWorldInfoEntryGroups(bookData);
  if (state.groups.length === 0) return { ok: false, reason: 'empty' };
  for (const g of state.groups) {
    g.collapsed = Boolean(collapsed);
  }
  const saved = writeWorldInfoEntryGroups(bookData, state);
  return { ok: true, state: saved };
}

export function setWorldInfoEntryGroupEnabled(
  bookData,
  groupId,
  enabled,
  { getContext = null, bookName = '' } = {},
) {
  const state = readWorldInfoEntryGroups(bookData, { getContext, bookName });
  const subtreeIds = new Set(getWorldInfoEntryGroupSubtreeIds(state, groupId));
  if (subtreeIds.size === 0) {
    return { ok: false, reason: 'not_found' };
  }
  const nextEnabled = Boolean(enabled);
  const memberUids = [];
  for (const [uidKey, meta] of Object.entries(state.entries)) {
    if (subtreeIds.has(meta?.groupId)) {
      memberUids.push(uidKey);
    }
  }
  const memberSet = new Set(memberUids);

  if (!nextEnabled) {
    const entryList = readWorldInfoEntries(bookData).entries;
    const enabledByUid = new Map(entryList.map(item => [String(item.uid), Boolean(item.enabled)]));
    const prevEnabledUids = memberUids.filter(uidKey => enabledByUid.get(uidKey) === true);
    writeWorldInfoEntryGroupToggleMemory(bookData, groupId, prevEnabledUids);
    for (const uidKey of memberUids) {
      toggleWorldInfoEntryEnabled(bookData, uidKey, false);
    }
    return {
      ok: true,
      enabled: false,
      affectedUids: memberUids,
      savedCount: prevEnabledUids.length,
      restoredFromMemory: false,
    };
  }

  const rememberedUids = readWorldInfoEntryGroupToggleMemory(bookData, groupId, memberSet);
  const restoreSet = rememberedUids.length > 0 ? new Set(rememberedUids) : null;
  const affectedUids = [];
  for (const uidKey of memberUids) {
    const shouldOn = restoreSet ? restoreSet.has(uidKey) : true;
    toggleWorldInfoEntryEnabled(bookData, uidKey, shouldOn);
    if (shouldOn) affectedUids.push(uidKey);
  }
  writeWorldInfoEntryGroupToggleMemory(bookData, groupId, []);
  return {
    ok: true,
    enabled: true,
    affectedUids,
    restoredFromMemory: Boolean(restoreSet),
    restoredCount: affectedUids.length,
  };
}

export function assignWorldInfoEntryToGroup(bookData, uid, groupId) {
  if (uid === undefined || uid === null || String(uid).trim() === '') {
    return { ok: false, reason: 'invalid_uid' };
  }
  const state = readWorldInfoEntryGroups(bookData);
  const cleanGid = String(groupId || '').trim();
  if (!cleanGid) {
    delete state.entries[String(uid)];
  } else {
    if (!state.groups.some(g => g.id === cleanGid)) {
      return { ok: false, reason: 'group_not_found' };
    }
    state.entries[String(uid)] = { groupId: cleanGid };
  }
  const saved = writeWorldInfoEntryGroups(bookData, state);
  return { ok: true, state: saved };
}

/**
 * 批量将多条世界书条目归入指定伴侣分组，或移出至未分组（`groupId = ''`）。
 */
export function batchAssignWorldInfoEntriesToGroup(bookData, uids = [], groupId = '') {
  if (!bookData || typeof bookData !== 'object') {
    return { ok: false, reason: 'invalid_book', updatedCount: 0 };
  }
  const list = Array.isArray(uids)
    ? [...new Set(uids.map(v => String(v ?? '').trim()).filter(Boolean))]
    : [];
  if (list.length === 0) {
    return { ok: false, reason: 'empty_selection', updatedCount: 0 };
  }
  const state = readWorldInfoEntryGroups(bookData);
  const cleanGid = String(groupId || '').trim();
  if (cleanGid && !state.groups.some(g => g.id === cleanGid)) {
    return { ok: false, reason: 'group_not_found', updatedCount: 0 };
  }

  let updatedCount = 0;
  for (const uidKey of list) {
    const hit = findRawEntryByUid(bookData, uidKey);
    if (!hit) continue;
    const canonicalUid = String(hit.entry.uid ?? uidKey);
    if (!cleanGid) {
      delete state.entries[canonicalUid];
    } else {
      state.entries[canonicalUid] = { groupId: cleanGid };
    }
    updatedCount += 1;
  }

  if (updatedCount === 0) {
    return { ok: false, reason: 'none_matched', updatedCount: 0 };
  }

  const saved = writeWorldInfoEntryGroups(bookData, state);
  return { ok: true, updatedCount, groupId: cleanGid, state: saved };
}

export function moveWorldInfoEntryGroupOrder(bookData, groupId, direction = 'up') {
  const state = readWorldInfoEntryGroups(bookData);
  const target = state.groups.find(g => g.id === groupId);
  if (!target) return false;
  const targetParentId = target.parentId || '';
  const siblingIndices = [];
  state.groups.forEach((g, i) => {
    if ((g.parentId || '') === targetParentId) {
      siblingIndices.push(i);
    }
  });
  const posInSiblings = siblingIndices.findIndex(i => state.groups[i].id === groupId);
  if (posInSiblings < 0) return false;
  const nextPos = direction === 'down' ? posInSiblings + 1 : posInSiblings - 1;
  if (nextPos < 0 || nextPos >= siblingIndices.length) return false;
  const idxA = siblingIndices[posInSiblings];
  const idxB = siblingIndices[nextPos];
  [state.groups[idxA], state.groups[idxB]] = [state.groups[idxB], state.groups[idxA]];
  state.groups.forEach((g, i) => {
    g.order = i;
  });
  writeWorldInfoEntryGroups(bookData, state);
  return true;
}

/**
 * 【防串书自动落盘队列】（与 `createPresetAutoSaver` 同等级锁死快照设计）：
 * - 每次 `schedule(bookName, bookData)` 当场深拷贝锁死 `{ bookName, dataSnapshot }`；
 * - 若 300ms 防抖期内用户迅速切换到另一本世界书并产生修改，队列会先将上一本书的挂起快照独立落盘，绝不跨书覆写；
 * - 切书或关闭面板前调用 `await flush()` 即可确保 100% 落盘生效。
 */
export function createWorldBookAutoSaver({
  debounceMs = WORLD_INFO_AUTO_SAVE_MS,
  persistBook,
  onStateChange = null,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = id => clearTimeout(id),
} = {}) {
  let timerId = 0;
  let pendingRecord = null;
  let inFlightChain = Promise.resolve(true);
  let activeSavingCount = 0;

  function cancelTimer() {
    if (timerId) {
      clearTimer(timerId);
      timerId = 0;
    }
  }

  function enqueueRecordPersist(record) {
    if (!record?.bookName || !record.dataSnapshot) return inFlightChain;

    activeSavingCount += 1;
    onStateChange?.({
      tone: 'saving',
      text: '保存中…',
      saving: true,
      bookName: record.bookName,
    });

    const task = inFlightChain
      .catch(() => {})
      .then(async () => {
        try {
          await persistBook(record.bookName, record.dataSnapshot);
          if (!pendingRecord && activeSavingCount <= 1) {
            onStateChange?.({
              tone: 'ok',
              text: '已保存',
              saving: false,
              bookName: record.bookName,
            });
          }
          return true;
        } catch (err) {
          onStateChange?.({
            tone: 'err',
            text: err?.message || '世界书保存失败',
            saving: false,
            bookName: record.bookName,
            error: err,
          });
          return false;
        } finally {
          activeSavingCount = Math.max(0, activeSavingCount - 1);
        }
      });

    inFlightChain = task;
    return task;
  }

  function schedule(bookName, bookData) {
    const targetName = typeof bookName === 'string' ? bookName.trim() : '';
    if (!targetName || !bookData || typeof bookData !== 'object') {
      return false;
    }

    // 若防抖队列里尚有另一本世界书的未落盘快照，立即先将其独立落盘，严禁跨书串写！
    if (pendingRecord && pendingRecord.bookName !== targetName) {
      const previous = pendingRecord;
      pendingRecord = null;
      cancelTimer();
      void enqueueRecordPersist(previous);
    }

    pendingRecord = {
      bookName: targetName,
      dataSnapshot: structuredClone(bookData),
      capturedAt: Date.now(),
    };

    onStateChange?.({
      tone: 'warn',
      text: '待保存…',
      saving: activeSavingCount > 0,
      bookName: targetName,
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
      await enqueueRecordPersist(toSave);
    } else {
      await inFlightChain.catch(() => false);
    }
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
    getPendingBookName: () => pendingRecord?.bookName || '',
  };
}

// ============================================================================
// 四、角色封面焦点、原始立绘替换与多图随机轮换图库（与《砚台 · 角色书架》无损共享）
// ============================================================================

const BOOKSHELF_SETTINGS_NS = 'jingdu_bookshelf';
let coverCacheRevision = 0;

export function getCoverCacheRevision() {
  return coverCacheRevision;
}

function clampPct(val, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(100, Math.max(0, Math.round(num)));
}

function ensureBookshelfHostStore(ctx) {
  if (!ctx?.extensionSettings || typeof ctx.extensionSettings !== 'object') {
    return null;
  }
  if (
    !ctx.extensionSettings[BOOKSHELF_SETTINGS_NS] ||
    typeof ctx.extensionSettings[BOOKSHELF_SETTINGS_NS] !== 'object' ||
    Array.isArray(ctx.extensionSettings[BOOKSHELF_SETTINGS_NS])
  ) {
    ctx.extensionSettings[BOOKSHELF_SETTINGS_NS] = {};
  }
  const s = ctx.extensionSettings[BOOKSHELF_SETTINGS_NS];
  if (!s.crops || typeof s.crops !== 'object' || Array.isArray(s.crops)) {
    s.crops = {};
  }
  if (!s.galleries || typeof s.galleries !== 'object' || Array.isArray(s.galleries)) {
    s.galleries = {};
  }
  if (!s.avatarStamps || typeof s.avatarStamps !== 'object' || Array.isArray(s.avatarStamps)) {
    s.avatarStamps = {};
  }
  return s;
}

export function resolveGalleryImageHref(rawUrl, root = globalThis) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
  const trimmed = rawUrl.trim();
  if (/^(?:javascript|data|vbscript):/i.test(trimmed)) return '';
  try {
    const base = root?.document?.baseURI || root?.location?.origin || 'http://localhost/';
    const rel = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed;
    const parsed = new URL(rel, base);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

export function readCharacterCoverGallery(ctx, avatar) {
  const cleanAvatar = typeof avatar === 'string' ? avatar.trim() : '';
  if (!cleanAvatar) {
    return {
      entityKey: '',
      primaryCrop: { x: 50, y: 25 },
      randomCover: false,
      selectedId: 'primary',
      items: [],
    };
  }
  const entityKey = `char:${cleanAvatar}`;
  const shelf = ctx?.extensionSettings?.[BOOKSHELF_SETTINGS_NS];
  const rawCrop = shelf?.crops?.[entityKey] || {};
  const rawGal = shelf?.galleries?.[entityKey] || {};
  const rawItems = Array.isArray(rawGal.items) ? rawGal.items : [];

  const items = [];
  const seenIds = new Set();
  for (let i = 0; i < rawItems.length && items.length < 24; i += 1) {
    const it = rawItems[i];
    if (!it || typeof it !== 'object' || typeof it.url !== 'string' || !it.url.trim()) continue;
    const id = String(it.id || `cov_${i + 1}`).trim().slice(0, 64);
    if (!id || id === 'primary' || seenIds.has(id)) continue;
    seenIds.add(id);
    items.push({
      id,
      url: it.url.trim().slice(0, 500),
      x: clampPct(it.x, 50),
      y: clampPct(it.y, 25),
    });
  }

  const rawSelected = typeof rawGal.selectedId === 'string' ? rawGal.selectedId.trim() : 'primary';
  const selectedId =
    rawSelected !== 'primary' && items.some(it => it.id === rawSelected) ? rawSelected : 'primary';

  return {
    entityKey,
    primaryCrop: {
      x: clampPct(rawCrop.x, 50),
      y: clampPct(rawCrop.y, 25),
    },
    randomCover: Boolean(rawGal.randomCover),
    selectedId,
    items,
  };
}

export function writeCharacterCoverGallery(
  ctx,
  avatar,
  patch = {},
  { bumpAvatars = false, silentEvent = false } = {},
) {
  const cleanAvatar = typeof avatar === 'string' ? avatar.trim() : '';
  const shelf = ensureBookshelfHostStore(ctx);
  if (!cleanAvatar || !shelf) return null;

  const prev = readCharacterCoverGallery(ctx, cleanAvatar);
  const nextPrimaryCrop = patch.primaryCrop
    ? {
        x: clampPct(patch.primaryCrop.x, prev.primaryCrop.x),
        y: clampPct(patch.primaryCrop.y, prev.primaryCrop.y),
      }
    : prev.primaryCrop;

  const nextItems = Array.isArray(patch.items)
    ? patch.items
        .filter(it => it && typeof it === 'object' && typeof it.url === 'string' && it.url.trim())
        .slice(0, 24)
        .map((it, idx) => ({
          id: String(it.id || `cov_${Date.now()}_${idx}`).trim().slice(0, 64),
          url: it.url.trim().slice(0, 500),
          x: clampPct(it.x, 50),
          y: clampPct(it.y, 25),
        }))
    : prev.items;

  const requestedSel =
    typeof patch.selectedId === 'string' ? patch.selectedId.trim() : prev.selectedId;
  const nextSelectedId =
    requestedSel !== 'primary' && nextItems.some(it => it.id === requestedSel)
      ? requestedSel
      : 'primary';

  const nextRandom =
    typeof patch.randomCover === 'boolean' ? patch.randomCover : prev.randomCover;

  shelf.crops[prev.entityKey] = nextPrimaryCrop;
  shelf.galleries[prev.entityKey] = {
    randomCover: nextRandom,
    selectedId: nextSelectedId,
    items: nextItems,
  };

  if (bumpAvatars) {
    coverCacheRevision += 1;
    const prevStamp = Number(shelf.avatarStamps[prev.entityKey]) || 0;
    const nowStamp = Date.now();
    shelf.avatarStamps[prev.entityKey] = nowStamp > prevStamp ? nowStamp : prevStamp + 1;
  }

  ctx?.saveSettingsDebounced?.();
  if (!silentEvent) {
    globalThis.dispatchEvent?.(
      new CustomEvent('yantai:bookshelf:gallery-updated', {
        detail: { entityKey: prev.entityKey, bumpAvatars },
      }),
    );
  }

  return readCharacterCoverGallery(ctx, cleanAvatar);
}

async function fileToCompressedGalleryPayload(file) {
  const mime = String(file?.type || '').toLowerCase();
  const isGif = mime === 'image/gif' || /\.gif$/i.test(String(file?.name || ''));

  // 在支持 Canvas 的浏览器环境下，将超大图压缩为高清轻量 WebP（最长边 1440px），确保手机滑书架零卡顿
  if (
    !isGif &&
    typeof globalThis.createImageBitmap === 'function' &&
    typeof globalThis.document?.createElement === 'function'
  ) {
    try {
      const bitmap = await globalThis.createImageBitmap(file);
      const maxSide = 1440;
      const ratio = Math.min(1, maxSide / Math.max(bitmap.width || 1, bitmap.height || 1));
      const w = Math.max(1, Math.round(bitmap.width * ratio));
      const h = Math.max(1, Math.round(bitmap.height * ratio));
      const canvas = globalThis.document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx2d = canvas.getContext?.('2d');
      if (ctx2d) {
        ctx2d.drawImage(bitmap, 0, 0, w, h);
        bitmap.close?.();
        const dataUrl = canvas.toDataURL('image/webp', 0.88);
        if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/webp;base64,')) {
          return {
            base64: dataUrl.slice('data:image/webp;base64,'.length),
            format: 'webp',
          };
        }
      } else {
        bitmap.close?.();
      }
    } catch {
      // 回退原字节流编码
    }
  }

  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const base64 =
    typeof globalThis.btoa === 'function'
      ? globalThis.btoa(binary)
      : Buffer.from(bytes).toString('base64');
  const extMatch = String(file?.name || '').match(/\.([a-z0-9]+)$/i);
  const rawExt = extMatch ? extMatch[1].toLowerCase() : '';
  const format = ['webp', 'png', 'jpg', 'jpeg', 'gif'].includes(rawExt)
    ? rawExt === 'jpeg'
      ? 'jpg'
      : rawExt
    : mime.includes('png')
      ? 'png'
      : mime.includes('gif')
        ? 'gif'
        : mime.includes('webp')
          ? 'webp'
          : 'jpg';
  return { base64, format };
}

/**
 * 替换酒馆原始角色卡图片（角色设定与历史聊天存档 100% 保留）。
 */
export async function replacePrimaryCharacterAvatarFile(
  file,
  { getContext, avatar = '', fetchImpl = globalThis.fetch } = {},
) {
  if (!file) throw new Error('请选择要替换的角色图片文件');
  const ctx = getContext?.();
  const targetAvatar =
    (typeof avatar === 'string' && avatar.trim()) ||
    readActiveCharacterProfile(ctx)?.avatar ||
    '';
  if (!targetAvatar || targetAvatar === 'none') {
    throw new Error('当前角色无原始角色图片文件');
  }

  const form = new FormData();
  form.append('avatar', file, file.name || 'avatar.png');
  form.append('avatar_url', targetAvatar);

  const headers =
    ctx?.getRequestHeaders?.({ omitContentType: true }) || {};
  delete headers['Content-Type'];
  delete headers['content-type'];

  const base = globalThis.document?.baseURI || globalThis.location?.origin || 'http://localhost/';
  const endpoint = new URL('api/characters/edit-avatar', base).href;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: form,
    cache: 'no-store',
  });
  if (!res?.ok) {
    throw new Error(`更换原始角色封面失败 (HTTP ${res?.status || 0})`);
  }

  writeCharacterCoverGallery(ctx, targetAvatar, {}, { bumpAvatars: true });
  const freshStamp =
    Number(ctx?.extensionSettings?.[BOOKSHELF_SETTINGS_NS]?.avatarStamps?.[`char:${targetAvatar}`]) ||
    Date.now();
  bustLiveCharacterAvatarDom(targetAvatar, freshStamp, globalThis.document);
  if (typeof ctx?.getCharacters === 'function') {
    try {
      void Promise.resolve(ctx.getCharacters()).catch(() => {});
    } catch {
      // 忽略旧宿主刷新列表异常
    }
  }
  return { ok: true, avatar: targetAvatar, stamp: freshStamp };
}

const REPLACE_CARD_EXTENSIONS = new Set(['png', 'json', 'yaml', 'yml', 'charx', 'byaf']);

/**
 * 识别待替换角色卡的文件格式（兼容 iOS Safari 上 `.json` / `.charx` / `.yaml` 的 `file.type` 为空字符串的场景）。
 */
export function resolveCharacterCardFileFormat(file) {
  const rawName = String(file?.name || '').trim();
  const extMatch = rawName.match(/\.([A-Za-z0-9]+)$/);
  if (extMatch) {
    const ext = extMatch[1].toLowerCase();
    if (REPLACE_CARD_EXTENSIONS.has(ext)) return ext;
  }
  const mime = String(file?.type || '').toLowerCase();
  if (mime === 'image/png') return 'png';
  if (mime === 'application/json' || mime === 'text/json') return 'json';
  if (mime.includes('yaml')) return 'yaml';
  return '';
}

/**
 * 原地替换 / 更新单人角色卡（保留全部聊天存档、资源与群聊关系）。
 * 直接对接酒馆 `/api/characters/import`（携带 `preserved_name`），彻底绕开酒馆原生弹窗在 iOS Safari
 * 跨 `await Popup.show.confirm()` 后触发隐藏 `<input type="file">` 导致用户手势失效、点无反应的限制。
 */
export async function replaceCharacterCardFromFile(
  file,
  {
    getContext,
    avatar = '',
    fetchImpl = globalThis.fetch,
    openCharacterChatImpl = null,
    selectCharacterByIdImpl = null,
    worldInfoModule = null,
    syncEmbeddedWorldBook = true,
    doc = globalThis.document,
  } = {},
) {
  if (!file) throw new Error('请选择要替换的角色卡文件');
  const format = resolveCharacterCardFileFormat(file);
  if (!format) {
    throw new Error('仅支持 .png / .json / .yaml / .yml / .charx / .byaf 格式的角色卡文件');
  }

  const ctx = getContext?.();
  const profile = readActiveCharacterProfile(ctx);
  const targetAvatar =
    (typeof avatar === 'string' && avatar.trim()) ||
    (profile?.kind === 'char' ? profile.avatar : '') ||
    '';
  if (!targetAvatar || targetAvatar === 'none') {
    throw new Error('当前未选中可替换的单人角色卡');
  }

  const charsBefore = Array.isArray(ctx?.characters) ? ctx.characters : [];
  const chidBefore = Number(ctx?.characterId);
  const activeCharBefore =
    Number.isInteger(chidBefore) && charsBefore[chidBefore]?.avatar === targetAvatar
      ? charsBefore[chidBefore]
      : charsBefore.find(c => c?.avatar === targetAvatar) || null;
  const currentChatFile =
    (typeof activeCharBefore?.chat === 'string' && activeCharBefore.chat.trim()) ||
    (typeof ctx?.chatId === 'string' && ctx.chatId.trim()) ||
    '';
  const userName = String(ctx?.name1 || '').trim() || 'User';

  const form = new FormData();
  form.append('avatar', file, file.name || `character.${format}`);
  form.append('file_type', format);
  form.append('user_name', userName);
  form.append('preserved_name', targetAvatar);

  const headers = {
    ...(ctx?.getRequestHeaders?.({ omitContentType: true }) || {}),
  };
  delete headers['Content-Type'];
  delete headers['content-type'];

  const base = doc?.baseURI || globalThis.location?.origin || 'http://localhost/';
  const endpoint = new URL('api/characters/import', base).href;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: form,
    cache: 'no-store',
  });
  if (!res?.ok) {
    throw new Error(`替换角色卡失败 (HTTP ${res?.status || 0})`);
  }
  const payload = typeof res.json === 'function' ? await res.json().catch(() => null) : null;
  if (!payload || payload.error || !payload.file_name) {
    throw new Error('角色卡文件可能无效或已损坏，无法替换');
  }

  const rawFileName = String(payload.file_name).trim();
  const replacedAvatar = rawFileName.toLowerCase().endsWith('.png')
    ? rawFileName
    : `${rawFileName}.png`;

  writeCharacterCoverGallery(ctx, replacedAvatar, {}, { bumpAvatars: true });
  const freshStamp =
    Number(ctx?.extensionSettings?.[BOOKSHELF_SETTINGS_NS]?.avatarStamps?.[`char:${replacedAvatar}`]) ||
    Date.now();
  bustLiveCharacterAvatarDom(replacedAvatar, freshStamp, doc);

  const isIosLike = /iPhone|iPad|iPod/i.test(String(globalThis.navigator?.userAgent || ''));
  const yieldMemoryBreath = () =>
    isIosLike ? new Promise(resolve => setTimeout(resolve, 28)) : Promise.resolve();

  // iOS TT 内存瘦身：刚完成整卡 PNG 上传解码后，先留一小拍给宿主/Rust 回收瞬时缓冲，再刷角色列表
  await yieldMemoryBreath();

  if (typeof ctx?.getCharacters === 'function') {
    try {
      await Promise.resolve(ctx.getCharacters());
    } catch {
      // 忽略旧宿主刷新列表异常
    }
  }

  const charsAfter = Array.isArray(ctx?.characters) ? ctx.characters : [];
  const nextIdx = charsAfter.findIndex(c => c?.avatar === replacedAvatar);

  // 酒馆 /api/characters/import 只会覆盖角色卡文件本身，不会自动把新卡内嵌的 data.character_book 写进 worlds/；
  // 先于 selectCharacterById 完成内嵌世界书同步与绑定，确保后续若 selectCharacterById 内部已重载当前聊天时
  // 能直接拿到新版世界书，绝不需要再重复调用第二次 openCharacterChat 造成 iOS 双倍重载爆内存！
  let syncedWorldBook = '';
  let syncedWorldBookEntries = 0;
  let worldBookSyncError = '';
  if (syncEmbeddedWorldBook) {
    try {
      const freshCtx = getContext?.() || ctx;
      const freshChars = Array.isArray(freshCtx?.characters) ? freshCtx.characters : [];
      const freshIdx = freshChars.findIndex(c => c?.avatar === replacedAvatar);
      const targetChid = freshIdx >= 0 ? freshIdx : nextIdx >= 0 ? nextIdx : null;
      await ensureCharacterUnshallowed({
        getContext,
        chid: targetChid,
        avatar: replacedAvatar,
        fetchImpl,
        doc,
        force: true,
      });
      const embeddedInfo = inspectEmbeddedCharacterBook(getContext?.() || freshCtx, {
        chid: targetChid,
        avatar: replacedAvatar,
        worldInfoModule,
        doc,
        preferEmbeddedName: true,
      });
      if (embeddedInfo.hasEmbedded) {
        const wbRes = await reimportEmbeddedCharacterBook({
          getContext,
          chid: targetChid,
          avatar: replacedAvatar,
          worldInfoModule,
          fetchImpl,
          doc,
          preferEmbeddedName: true,
          forceUnshallow: false,
        });
        syncedWorldBook = wbRes?.bookName || embeddedInfo.bookName || '';
        syncedWorldBookEntries = Number(wbRes?.entryCount) || embeddedInfo.entryCount || 0;
      }
    } catch (err) {
      worldBookSyncError = String(err?.message || '同步内嵌世界书失败');
    }
  }

  const readLiveChatName = liveCtx => {
    const raw =
      (typeof liveCtx?.getCurrentChatId === 'function' ? liveCtx.getCurrentChatId() : '') ||
      (typeof liveCtx?.chatId === 'string' ? liveCtx.chatId : '');
    return String(raw || '').trim();
  };

  let selectReloadedSameChat = false;
  const selectCharFn =
    typeof selectCharacterByIdImpl === 'function'
      ? selectCharacterByIdImpl
      : typeof ctx?.selectCharacterById === 'function'
        ? ctx.selectCharacterById
        : null;
  if (selectCharFn && nextIdx >= 0) {
    let selectEmittedChatChanged = false;
    const liveCtxBeforeSelect = getContext?.() || ctx;
    const evtSource = liveCtxBeforeSelect?.eventSource;
    const chatChangedEvt =
      liveCtxBeforeSelect?.eventTypes?.CHAT_CHANGED ||
      liveCtxBeforeSelect?.event_types?.CHAT_CHANGED ||
      '';
    const onSelectChatChanged = () => {
      selectEmittedChatChanged = true;
    };
    if (evtSource && chatChangedEvt && typeof evtSource.on === 'function') {
      evtSource.on(chatChangedEvt, onSelectChatChanged);
    }
    try {
      await Promise.resolve(selectCharFn(nextIdx, { switchMenu: false }));
      const liveChatAfterSelect = readLiveChatName(getContext?.() || ctx);
      if (
        selectEmittedChatChanged &&
        currentChatFile &&
        liveChatAfterSelect &&
        liveChatAfterSelect === currentChatFile
      ) {
        selectReloadedSameChat = true;
      }
    } catch {
      // 忽略切卡异常
    } finally {
      if (evtSource && chatChangedEvt) {
        if (typeof evtSource.removeListener === 'function') {
          evtSource.removeListener(chatChangedEvt, onSelectChatChanged);
        } else if (typeof evtSource.off === 'function') {
          evtSource.off(chatChangedEvt, onSelectChatChanged);
        }
      }
    }
  }

  const openChatFn =
    typeof openCharacterChatImpl === 'function'
      ? openCharacterChatImpl
      : typeof ctx?.openCharacterChat === 'function'
        ? ctx.openCharacterChat
        : null;
  if (openChatFn && currentChatFile && !selectReloadedSameChat) {
    await yieldMemoryBreath();
    try {
      await Promise.resolve(openChatFn(currentChatFile));
    } catch {
      // 忽略重载原聊天异常
    }
  }

  // 缩略图破缓存预热延后到重型替换与聊天重载全部落定后再静默触发，避免和 /api/characters/import 撞在同一波峰值内存里
  try {
    const thumbUrl = new URL(
      `thumbnail?type=avatar&file=${encodeURIComponent(replacedAvatar)}`,
      base,
    ).href;
    if (isIosLike) {
      setTimeout(() => {
        void Promise.resolve(fetchImpl(thumbUrl, { cache: 'reload' })).catch(() => {});
      }, 240);
    } else {
      void Promise.resolve(fetchImpl(thumbUrl, { cache: 'reload' })).catch(() => {});
    }
  } catch {
    // 忽略缩略图预热异常
  }

  return {
    ok: true,
    avatar: replacedAvatar,
    fileName: rawFileName,
    restoredChat: currentChatFile,
    stamp: freshStamp,
    syncedWorldBook,
    syncedWorldBookEntries,
    worldBookSyncError,
    dedupedChatReload: selectReloadedSameChat,
  };
}

export function bustLiveCharacterAvatarDom(avatarFile, stamp, doc = globalThis.document) {
  const cleanAvatar = String(avatarFile || '').trim();
  const cleanStamp = Number(stamp) || 0;
  if (!cleanAvatar || !cleanStamp || !doc || typeof doc.querySelectorAll !== 'function') {
    return 0;
  }
  const encoded = encodeURIComponent(cleanAvatar);
  const lowerEncoded = encoded.toLowerCase();
  const lowerRaw = cleanAvatar.toLowerCase();
  let updated = 0;

  const imgs = doc.querySelectorAll('img');
  for (const img of imgs) {
    const rawSrc = String(img?.getAttribute?.('src') || img?.src || '').trim();
    if (!rawSrc || rawSrc.startsWith('data:') || rawSrc.startsWith('blob:')) continue;
    const low = rawSrc.toLowerCase();
    const matchesDirect =
      low.includes(`characters/${lowerEncoded}`) || low.includes(`characters/${lowerRaw}`);
    const matchesThumb =
      low.includes('type=avatar') &&
      (low.includes(`file=${lowerEncoded}`) || low.includes(`file=${lowerRaw}`));
    if (!matchesDirect && !matchesThumb) continue;

    const cleanedSrc = rawSrc.replace(/([?&])(v|t)=\d+(&?)/gi, (_m, sep, _k, trail) => {
      if (sep === '?' && trail) return '?';
      if (sep === '&' && trail) return '&';
      return '';
    });
    const joiner = cleanedSrc.includes('?') ? '&' : '?';
    const nextSrc = `${cleanedSrc}${joiner}v=${cleanStamp}`;
    if (nextSrc !== rawSrc) {
      if (typeof img.setAttribute === 'function') {
        img.setAttribute('src', nextSrc);
      } else {
        img.src = nextSrc;
      }
      updated += 1;
    }
  }
  return updated;
}

/**
 * 上传一张或多张备用角色立绘到酒馆服务端图库 (`api/images/upload`)，并挂载至角色封面池。
 */
export async function uploadCharacterGalleryFiles(
  files,
  { getContext, avatar = '', fetchImpl = globalThis.fetch } = {},
) {
  const fileList = Array.from(files || []).filter(Boolean);
  if (fileList.length === 0) return { added: [], gallery: null };

  const ctx = getContext?.();
  const targetAvatar =
    (typeof avatar === 'string' && avatar.trim()) ||
    readActiveCharacterProfile(ctx)?.avatar ||
    '';
  if (!targetAvatar || targetAvatar === 'none') {
    throw new Error('请先进入单人角色卡再上传多图封面');
  }

  const base = globalThis.document?.baseURI || globalThis.location?.origin || 'http://localhost/';
  const endpoint = new URL('api/images/upload', base).href;
  const headers = {
    'Content-Type': 'application/json',
    ...(typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : {}),
  };

  const stem = targetAvatar.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '_').slice(0, 32) || 'char';
  const current = readCharacterCoverGallery(ctx, targetAvatar);
  const nextItems = [...current.items];
  const added = [];

  for (let i = 0; i < fileList.length && nextItems.length < 24; i += 1) {
    const file = fileList[i];
    const { base64, format } = await fileToCompressedGalleryPayload(file);
    const stamp = `${Date.now()}_${i + 1}`;
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        image: base64,
        format,
        ch_name: '_yantai_covers',
        filename: `${stem}_${stamp}`,
      }),
    });
    if (!res?.ok) {
      throw new Error(`上传角色图失败 (HTTP ${res?.status || 0})`);
    }
    const payload = await res.json();
    const relPath = typeof payload?.path === 'string' ? payload.path.trim() : '';
    if (!relPath) {
      throw new Error('服务端未返回有效图片路径');
    }
    const entry = {
      id: `cov_${stamp}`,
      url: relPath,
      x: 50,
      y: 25,
    };
    nextItems.push(entry);
    added.push(entry);
  }

  const autoEnableRandom = current.items.length === 0 && added.length > 0 ? true : current.randomCover;
  const nextSelectedId =
    !autoEnableRandom && added.length > 0 ? added[added.length - 1].id : current.selectedId;

  const updated = writeCharacterCoverGallery(ctx, targetAvatar, {
    items: nextItems,
    randomCover: autoEnableRandom,
    selectedId: nextSelectedId,
  });

  return { added, gallery: updated };
}

/**
 * 从角色封面池移除一张备用图，并尽力通知酒馆清理对应磁盘图片文件。
 */
export async function deleteCharacterGalleryItem(
  itemId,
  { getContext, avatar = '', fetchImpl = globalThis.fetch } = {},
) {
  const ctx = getContext?.();
  const targetAvatar =
    (typeof avatar === 'string' && avatar.trim()) ||
    readActiveCharacterProfile(ctx)?.avatar ||
    '';
  if (!targetAvatar) return null;

  const current = readCharacterCoverGallery(ctx, targetAvatar);
  const target = current.items.find(it => it.id === itemId);
  const remaining = current.items.filter(it => it.id !== itemId);

  if (target?.url && typeof fetchImpl === 'function') {
    try {
      const base = globalThis.document?.baseURI || globalThis.location?.origin || 'http://localhost/';
      const headers = {
        'Content-Type': 'application/json',
        ...(typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : {}),
      };
      await fetchImpl(new URL('api/images/delete', base).href, {
        method: 'POST',
        headers,
        body: JSON.stringify({ path: target.url }),
      });
    } catch {
      // 忽略清理失败
    }
  }

  return writeCharacterCoverGallery(ctx, targetAvatar, {
    items: remaining,
    randomCover: remaining.length > 0 ? current.randomCover : false,
    selectedId: current.selectedId === itemId ? 'primary' : current.selectedId,
  });
}

// ============================================================================
// 六、角色专属「局部正则 / 状态栏美化」原生读写、导入、全局收编与实时预览引擎
// ============================================================================

export const REGEX_PLACEMENT_OPTIONS = Object.freeze([
  { value: 2, id: 'ai', label: 'AI回复' },
  { value: 1, id: 'user', label: '用户输入' },
  { value: 5, id: 'world', label: '世界书' },
  { value: 6, id: 'reasoning', label: '思考过程' },
  { value: 3, id: 'slash', label: '命令' },
]);

const VALID_REGEX_PLACEMENTS = new Set(REGEX_PLACEMENT_OPTIONS.map(o => o.value));

function generateRegexScriptId(usedIds = null) {
  const mkUuid = () => {
    try {
      if (typeof globalThis.crypto?.randomUUID === 'function') {
        return globalThis.crypto.randomUUID();
      }
    } catch {
      // fallback below
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
      const r = (Math.random() * 16) | 0;
      const v = ch === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  };
  let id = mkUuid();
  let guard = 0;
  while (usedIds?.has?.(id) && guard < 32) {
    id = mkUuid();
    guard += 1;
  }
  usedIds?.add?.(id);
  return id;
}

function normalizeRegexDepthValue(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.trunc(n));
}

export function normalizeRegexScriptEntry(
  raw = {},
  { fallbackName = '未命名正则', usedIds = null, forceNewId = false } = {},
) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawId = typeof src.id === 'string' ? src.id.trim() : '';
  let id = !forceNewId && rawId && !usedIds?.has?.(rawId) ? rawId : '';
  if (!id) {
    id = generateRegexScriptId(usedIds);
  } else {
    usedIds?.add?.(id);
  }

  const rawPlacement = Array.isArray(src.placement) ? src.placement : [];
  const placement = [];
  for (const val of rawPlacement) {
    const num = Number(val);
    if (VALID_REGEX_PLACEMENTS.has(num) && !placement.includes(num)) {
      placement.push(num);
    }
  }
  if (placement.length === 0) {
    placement.push(2);
  }

  const trimStrings = Array.isArray(src.trimStrings)
    ? src.trimStrings.map(s => String(s ?? ''))
    : [];

  const subRaw = Number(src.substituteRegex);
  const substituteRegex = subRaw === 1 || subRaw === 2 ? subRaw : 0;

  return {
    id,
    scriptName: String(src.scriptName ?? '').trim() || fallbackName,
    findRegex: String(src.findRegex ?? ''),
    replaceString: String(src.replaceString ?? ''),
    trimStrings,
    placement,
    disabled: Boolean(src.disabled),
    markdownOnly: src.markdownOnly !== undefined ? Boolean(src.markdownOnly) : true,
    promptOnly: Boolean(src.promptOnly),
    runOnEdit: src.runOnEdit !== undefined ? Boolean(src.runOnEdit) : true,
    substituteRegex,
    minDepth: normalizeRegexDepthValue(src.minDepth),
    maxDepth: normalizeRegexDepthValue(src.maxDepth),
  };
}

export function summarizeRegexScriptScope(script = {}) {
  const placement = Array.isArray(script?.placement) ? script.placement : [];
  const placementLabels = REGEX_PLACEMENT_OPTIONS.filter(o => placement.includes(o.value)).map(
    o => o.label,
  );
  if (placementLabels.length === 0) {
    placementLabels.push('AI回复');
  }

  let modeLabel = '显示+AI';
  let modeKind = 'both';
  if (script?.markdownOnly && !script?.promptOnly) {
    modeLabel = '仅显示';
    modeKind = 'display';
  } else if (script?.promptOnly && !script?.markdownOnly) {
    modeLabel = '仅发给AI';
    modeKind = 'prompt';
  }

  return {
    modeLabel,
    modeKind,
    placementLabels,
  };
}

function isLikelyRegexScriptObject(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const hasFind = typeof obj.findRegex === 'string';
  const hasName = typeof obj.scriptName === 'string';
  const hasReplace = typeof obj.replaceString === 'string';
  return hasFind || (hasName && (hasReplace || Array.isArray(obj.placement)));
}

/**
 * 解析导入的正则 JSON（兼容单条酒馆正则文件如 `regex-泡啊啊啊.json`、正则数组，或含 `regex_scripts`/`scripts` 包装对象）。
 */
export function parseImportedRegexScriptsJson(rawInput) {
  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim().replace(/^\uFEFF/, '');
    if (!trimmed) {
      throw new Error('导入的正则文件为空');
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('无法解析 JSON 格式，请确认导入的是酒馆正则 .json 文件');
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('文件内容不是有效的正则配置对象');
  }

  if (!Array.isArray(parsed)) {
    if (
      parsed.spec === 'chara_card_v2' ||
      parsed.spec === 'chara_card_v3' ||
      (typeof parsed.first_mes === 'string' && typeof parsed.description === 'string')
    ) {
      throw new Error('这是角色卡 JSON，不是正则脚本文件');
    }
    if (Array.isArray(parsed.prompts) && Array.isArray(parsed.prompt_order)) {
      throw new Error('这是预设 JSON，不是正则脚本文件（请在预设面板中导入）');
    }
    if (parsed.entries && typeof parsed.entries === 'object' && !Array.isArray(parsed.entries)) {
      throw new Error('这是世界书 JSON，不是正则脚本文件（请在世界书面板中导入）');
    }
  }

  let rawList = [];
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (Array.isArray(parsed.regex_scripts)) {
    rawList = parsed.regex_scripts;
  } else if (Array.isArray(parsed.scripts)) {
    rawList = parsed.scripts;
  } else if (isLikelyRegexScriptObject(parsed)) {
    rawList = [parsed];
  } else {
    throw new Error('未在文件中找到正则脚本字段（需包含 scriptName / findRegex）');
  }

  const validRaw = rawList.filter(isLikelyRegexScriptObject);
  if (validRaw.length === 0) {
    throw new Error('文件中没有有效的正则脚本条目');
  }

  const usedIds = new Set();
  return validRaw.map((item, idx) =>
    normalizeRegexScriptEntry(item, {
      fallbackName: `导入正则 #${idx + 1}`,
      usedIds,
    }),
  );
}

function resolveTargetCharacterForRegex(ctx, { chid = null, avatar = '' } = {}) {
  if (!ctx || typeof ctx !== 'object') return { supported: false, char: null, chid: null };
  if (ctx.groupId && chid === null && !avatar) {
    return { supported: false, char: null, chid: null, reason: 'group' };
  }
  const characters = Array.isArray(ctx.characters) ? ctx.characters : [];
  let targetChid = chid !== null && chid !== undefined ? chid : ctx.characterId;
  let char = targetChid !== undefined && targetChid !== null ? characters[targetChid] : null;

  if ((!char || (avatar && char.avatar !== avatar)) && avatar) {
    const foundIdx = characters.findIndex(item => item && item.avatar === avatar);
    if (foundIdx >= 0) {
      targetChid = foundIdx;
      char = characters[foundIdx];
    }
  }

  if (!char || typeof char !== 'object' || !char.avatar) {
    return { supported: false, char: null, chid: null, reason: 'no_char' };
  }

  return {
    supported: true,
    char,
    chid: targetChid,
    avatar: String(char.avatar),
    charName: String(char.name || char.avatar || '当前角色'),
  };
}

export function readCharacterScopedRegexState(ctx, { chid = null, avatar = '' } = {}) {
  const resolved = resolveTargetCharacterForRegex(ctx, { chid, avatar });
  if (!resolved.supported) {
    return {
      supported: false,
      reason: resolved.reason || 'no_char',
      chid: null,
      avatar: '',
      charName: '',
      allowed: false,
      scripts: [],
      enabledCount: 0,
      totalCount: 0,
    };
  }

  const rawAllowed = ctx?.extensionSettings?.character_allowed_regex;
  const allowed = Array.isArray(rawAllowed) && rawAllowed.includes(resolved.avatar);
  const rawScripts = resolved.char?.data?.extensions?.regex_scripts;
  const usedIds = new Set();
  const scripts = Array.isArray(rawScripts)
    ? rawScripts
        .filter(item => item && typeof item === 'object')
        .map((item, idx) =>
          normalizeRegexScriptEntry(item, { fallbackName: `局部正则 #${idx + 1}`, usedIds }),
        )
    : [];
  const enabledCount = scripts.filter(s => !s.disabled).length;

  return {
    supported: true,
    chid: resolved.chid,
    avatar: resolved.avatar,
    charName: resolved.charName,
    allowed,
    scripts,
    enabledCount,
    totalCount: scripts.length,
  };
}

export function readGlobalRegexScripts(ctx) {
  const raw = ctx?.extensionSettings?.regex;
  if (!Array.isArray(raw)) return [];
  const usedIds = new Set();
  return raw
    .filter(item => item && typeof item === 'object')
    .map((item, idx) =>
      normalizeRegexScriptEntry(item, { fallbackName: `全局正则 #${idx + 1}`, usedIds }),
    );
}

async function syncRegexRuntimeAndChat({
  ctx,
  targetChid,
  doc = globalThis.document,
  reloadChat = true,
  regexModule = null,
  coreModule = null,
} = {}) {
  try {
    const rMod = regexModule || cachedHostRegexMod || (await primeHostRegexModule({ doc }));
    rMod?.RegexProvider?.instance?.clear?.();
  } catch {
    // ignore regex cache clear error
  }

  if (!reloadChat) return false;
  const isCurrentActiveChar =
    ctx && !ctx.groupId && String(ctx.characterId) === String(targetChid);
  const hasChatNow = Boolean(
    ctx?.chatId ||
      (typeof ctx?.getCurrentChatId === 'function' && ctx.getCurrentChatId()) ||
      (Array.isArray(ctx?.chat) && ctx.chat.length > 0),
  );
  if (!isCurrentActiveChar || !hasChatNow) return false;

  try {
    if (typeof ctx?.reloadCurrentChat === 'function') {
      await ctx.reloadCurrentChat();
      return true;
    }
    const cMod = coreModule || getCachedHostCoreModule() || (await primeHostCoreModule({ doc }));
    if (typeof cMod?.reloadCurrentChat === 'function') {
      await cMod.reloadCurrentChat();
      return true;
    }
  } catch {
    // ignore reload failure in headless/test runtime
  }
  return false;
}

function applyScopedAllowedFlagToContext(ctx, avatar, allowed, doc = globalThis.document) {
  if (!ctx || !avatar) return false;
  if (!ctx.extensionSettings || typeof ctx.extensionSettings !== 'object') {
    ctx.extensionSettings = {};
  }
  if (!Array.isArray(ctx.extensionSettings.character_allowed_regex)) {
    ctx.extensionSettings.character_allowed_regex = [];
  }
  const list = ctx.extensionSettings.character_allowed_regex;
  const idx = list.indexOf(avatar);
  let changed = false;
  if (allowed && idx < 0) {
    list.push(avatar);
    changed = true;
  } else if (!allowed && idx >= 0) {
    list.splice(idx, 1);
    changed = true;
  }

  const nativeToggle = doc?.getElementById?.('regex_scoped_toggle');
  if (nativeToggle && 'checked' in nativeToggle) {
    nativeToggle.checked = Boolean(allowed);
  }
  if (changed) {
    ctx.saveSettingsDebounced?.();
  }
  return changed;
}

export async function setCharacterScopedRegexAllowed(
  allowed,
  {
    getContext,
    chid = null,
    avatar = '',
    doc = globalThis.document,
    reloadChat = true,
    regexModule = null,
    coreModule = null,
  } = {},
) {
  const ctx = getContext?.();
  const resolved = resolveTargetCharacterForRegex(ctx, { chid, avatar });
  if (!resolved.supported) {
    return { ok: false, reason: resolved.reason || 'no_char' };
  }

  const changed = applyScopedAllowedFlagToContext(ctx, resolved.avatar, Boolean(allowed), doc);
  const reloaded = await syncRegexRuntimeAndChat({
    ctx,
    targetChid: resolved.chid,
    doc,
    reloadChat,
    regexModule,
    coreModule,
  });

  return {
    ok: true,
    allowed: Boolean(allowed),
    changed,
    reloaded,
  };
}

export async function saveCharacterScopedRegexScripts(
  nextScripts = [],
  {
    getContext,
    chid = null,
    avatar = '',
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    ensureAllowed = false,
    reloadChat = true,
    regexModule = null,
    coreModule = null,
  } = {},
) {
  await ensureCharacterUnshallowed({ getContext, chid, avatar, fetchImpl, doc });
  const ctx = getContext?.();
  const resolved = resolveTargetCharacterForRegex(ctx, { chid, avatar });
  if (!resolved.supported) {
    throw new Error('当前未选中单人角色卡，无法保存局部正则');
  }

  const usedIds = new Set();
  const normalized = (Array.isArray(nextScripts) ? nextScripts : []).map((item, idx) =>
    normalizeRegexScriptEntry(item, { fallbackName: `局部正则 #${idx + 1}`, usedIds }),
  );

  if (typeof ctx?.writeExtensionField === 'function') {
    await ctx.writeExtensionField(resolved.chid, 'regex_scripts', normalized);
    if (!resolved.char.data || typeof resolved.char.data !== 'object') {
      resolved.char.data = {};
    }
    if (!resolved.char.data.extensions || typeof resolved.char.data.extensions !== 'object') {
      resolved.char.data.extensions = {};
    }
    resolved.char.data.extensions.regex_scripts = normalized;
  } else {
    if (typeof fetchImpl !== 'function') {
      throw new Error('当前环境缺少保存接口，无法写入局部正则');
    }
    const headers =
      typeof ctx?.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };
    const res = await fetchImpl(resolveEndpointHref('api/characters/merge-attributes', doc), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        avatar: resolved.avatar,
        data: {
          extensions: {
            regex_scripts: normalized,
          },
        },
      }),
    });
    if (!res?.ok) {
      throw new Error(`保存局部正则失败 (HTTP ${res?.status || 'ERR'})`);
    }
    if (!resolved.char.data || typeof resolved.char.data !== 'object') {
      resolved.char.data = {};
    }
    if (!resolved.char.data.extensions || typeof resolved.char.data.extensions !== 'object') {
      resolved.char.data.extensions = {};
    }
    resolved.char.data.extensions.regex_scripts = normalized;
  }

  let autoEnabled = false;
  if (ensureAllowed) {
    autoEnabled = applyScopedAllowedFlagToContext(ctx, resolved.avatar, true, doc);
  }

  const reloaded = await syncRegexRuntimeAndChat({
    ctx,
    targetChid: resolved.chid,
    doc,
    reloadChat,
    regexModule,
    coreModule,
  });

  return {
    ok: true,
    scripts: normalized,
    autoEnabled,
    reloaded,
  };
}

function buildRegexFingerprint(script) {
  return `${String(script?.scriptName || '').trim()}\u0000${String(script?.findRegex || '')}\u0000${String(script?.replaceString || '')}`;
}

export async function importScopedRegexScriptsToCharacter(
  rawInput,
  {
    getContext,
    chid = null,
    avatar = '',
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    autoAllow = true,
    reloadChat = true,
    regexModule = null,
    coreModule = null,
  } = {},
) {
  const incoming = parseImportedRegexScriptsJson(rawInput);
  const ctx = getContext?.();
  const state = readCharacterScopedRegexState(ctx, { chid, avatar });
  if (!state.supported) {
    throw new Error('请先打开一张单人角色卡后再导入局部正则');
  }

  const existingIds = new Set(state.scripts.map(s => s.id));
  const existingFingerprints = new Set(state.scripts.map(buildRegexFingerprint));
  const added = [];
  let skippedCount = 0;

  for (const item of incoming) {
    const fp = buildRegexFingerprint(item);
    if (existingFingerprints.has(fp)) {
      skippedCount += 1;
      continue;
    }
    const normalized = normalizeRegexScriptEntry(item, {
      fallbackName: item.scriptName || '导入正则',
      usedIds: existingIds,
      forceNewId: existingIds.has(item.id),
    });
    existingFingerprints.add(fp);
    added.push(normalized);
  }

  if (added.length === 0) {
    return {
      ok: true,
      added: [],
      skippedCount,
      totalCount: state.scripts.length,
      autoEnabled: false,
      reloaded: false,
    };
  }

  const nextScripts = [...state.scripts, ...added];
  const saveRes = await saveCharacterScopedRegexScripts(nextScripts, {
    getContext,
    chid: state.chid,
    avatar: state.avatar,
    fetchImpl,
    doc,
    ensureAllowed: autoAllow,
    reloadChat,
    regexModule,
    coreModule,
  });

  return {
    ok: true,
    added,
    skippedCount,
    totalCount: saveRes.scripts.length,
    autoEnabled: saveRes.autoEnabled,
    reloaded: saveRes.reloaded,
  };
}

/**
 * 从酒馆「全局正则」挑选指定条目复制到当前角色的「局部正则」（可选顺手关闭全局原条，杜绝串台到其他角色卡）。
 */
export async function adoptGlobalRegexScriptsToCharacter(
  globalIds = [],
  {
    getContext,
    chid = null,
    avatar = '',
    disableInGlobal = true,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    autoAllow = true,
    reloadChat = true,
    regexModule = null,
    coreModule = null,
  } = {},
) {
  const idSet = new Set(
    (Array.isArray(globalIds) ? globalIds : []).map(x => String(x || '').trim()).filter(Boolean),
  );
  if (idSet.size === 0) {
    return { ok: false, added: [], disabledGlobalCount: 0, skippedCount: 0 };
  }

  const ctx = getContext?.();
  const state = readCharacterScopedRegexState(ctx, { chid, avatar });
  if (!state.supported) {
    throw new Error('请先进入单人角色卡后再从全局正则绑定');
  }

  const rawGlobal = Array.isArray(ctx?.extensionSettings?.regex) ? ctx.extensionSettings.regex : [];
  const existingIds = new Set(state.scripts.map(s => s.id));
  const existingFingerprints = new Set(state.scripts.map(buildRegexFingerprint));
  const added = [];
  let skippedCount = 0;
  let disabledGlobalCount = 0;

  for (const rawItem of rawGlobal) {
    if (!rawItem || !idSet.has(String(rawItem.id || '').trim())) continue;
    const cloned = normalizeRegexScriptEntry(
      { ...rawItem, disabled: false },
      { fallbackName: rawItem.scriptName || '全局正则', usedIds: existingIds, forceNewId: true },
    );
    const fp = buildRegexFingerprint(cloned);
    if (existingFingerprints.has(fp)) {
      skippedCount += 1;
    } else {
      existingFingerprints.add(fp);
      added.push(cloned);
    }

    if (disableInGlobal && !rawItem.disabled) {
      rawItem.disabled = true;
      disabledGlobalCount += 1;
    }
  }

  if (disabledGlobalCount > 0) {
    ctx?.saveSettingsDebounced?.();
  }

  if (added.length === 0 && disabledGlobalCount === 0) {
    return {
      ok: true,
      added: [],
      skippedCount,
      disabledGlobalCount: 0,
      totalCount: state.scripts.length,
      autoEnabled: false,
      reloaded: false,
    };
  }

  const nextScripts = [...state.scripts, ...added];
  const saveRes = await saveCharacterScopedRegexScripts(nextScripts, {
    getContext,
    chid: state.chid,
    avatar: state.avatar,
    fetchImpl,
    doc,
    ensureAllowed: autoAllow,
    reloadChat,
    regexModule,
    coreModule,
  });

  return {
    ok: true,
    added,
    skippedCount,
    disabledGlobalCount,
    totalCount: saveRes.scripts.length,
    autoEnabled: saveRes.autoEnabled,
    reloaded: saveRes.reloaded,
  };
}

export async function exportRegexScriptToJsonFile(script, { doc = globalThis.document } = {}) {
  if (!script || typeof script !== 'object') {
    throw new Error('未找到要导出的正则脚本');
  }
  const normalized = normalizeRegexScriptEntry(script);
  const stem = sanitizeExportFileStem(normalized.scriptName, 'script');
  const fileName = `regex-${stem}.json`;
  const jsonText = JSON.stringify(normalized, null, 4);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const saveRes = await saveExportBlob(blob, fileName, {
    doc,
    title: `导出正则「${normalized.scriptName}」`,
  });
  return {
    ok: true,
    fileName,
    saveMode: saveRes?.mode || 'download',
    cancelled: Boolean(saveRes?.cancelled),
  };
}

/**
 * 导出当前世界书为标准酒馆 `.json` 文件（PC 直下载、移动端 / TauriTavern 自动适配分享保存）。
 */
export async function exportWorldInfoBookToJsonFile(
  bookName,
  bookData,
  { doc = globalThis.document } = {},
) {
  if (!bookData || typeof bookData !== 'object') {
    throw new Error('当前世界书尚未加载，无法导出');
  }
  const cleanName = String(bookName || '').trim() || 'worldbook';
  const stem = sanitizeExportFileStem(cleanName, 'worldbook');
  const fileName = `${stem}.json`;
  const jsonText = JSON.stringify(bookData, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const saveRes = await saveExportBlob(blob, fileName, {
    doc,
    title: `导出世界书「${cleanName}」`,
  });
  return {
    ok: true,
    fileName,
    saveMode: saveRes?.mode || 'download',
    cancelled: Boolean(saveRes?.cancelled),
  };
}

/**
 * 识别由「砚台 · 叙事记忆」（及早期静读记忆）自动生成的聊天记忆世界书名称。
 * 用于在世界书全部书库与快速切书下拉中自动归类收纳，避免与常规设定世界书混杂。
 */
export function isYantaiMemoryWorldbookName(bookName) {
  const raw = String(bookName || '').trim();
  if (!raw) return false;
  return /^(?:砚台记忆|静读记忆)[-\s_：:]/.test(raw);
}

// =============================================================================
// 角色卡 / 群聊酒馆原生标签（ctx.tags / ctx.tagMap）实时读写与宿主同步
// =============================================================================

let cachedHostTagsModulePromise = null;

function generateNativeTagId() {
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // fall through
  }
  return `tag_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function resolveNativeTagContainers(ctx, { createIfMissing = false } = {}) {
  if (!ctx || typeof ctx !== 'object') {
    return { tags: null, tagMap: null };
  }
  let tags = Array.isArray(ctx.tags)
    ? ctx.tags
    : Array.isArray(ctx.powerUserSettings?.tags)
      ? ctx.powerUserSettings.tags
      : null;
  let tagMap =
    ctx.tagMap && typeof ctx.tagMap === 'object'
      ? ctx.tagMap
      : ctx.powerUserSettings?.tag_map && typeof ctx.powerUserSettings.tag_map === 'object'
        ? ctx.powerUserSettings.tag_map
        : null;

  if (createIfMissing) {
    if (!tags) {
      tags = [];
      ctx.tags = tags;
    }
    if (!tagMap) {
      tagMap = {};
      ctx.tagMap = tagMap;
    }
  }
  return { tags, tagMap };
}

async function syncNativeTagsUiBestEffort(kind = 'character') {
  if (typeof globalThis.window === 'undefined' || !globalThis.SillyTavern) return;
  try {
    if (!cachedHostTagsModulePromise) {
      cachedHostTagsModulePromise = import('../../../../tags.js').catch(() => null);
    }
    const mod = await cachedHostTagsModulePromise;
    if (!mod) return;
    if (kind === 'group') {
      mod.applyTagsOnGroupSelect?.();
    } else {
      mod.applyTagsOnCharacterSelect?.();
    }
  } catch {
    // 宿主精简环境或测试环境忽略原生重绘
  }
}

/**
 * 读取指定角色卡（avatar）或群聊（groupId）的酒馆原生标签状态：
 * - assigned: 已挂载在该实体上的标签列表
 * - available: 酒馆标签库中尚未挂载的候选标签（按全库使用频次降序、再按名称排序）
 */
export function readEntityTagState(ctx, entityTagKey) {
  const key = String(entityTagKey ?? '').trim();
  const { tags, tagMap } = resolveNativeTagContainers(ctx, { createIfMissing: false });
  if (!key || !Array.isArray(tags) || !tagMap) {
    return { entityKey: key, assigned: [], available: [] };
  }

  const tagById = new Map();
  const normalizedTags = [];
  for (const item of tags) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id ?? '').trim();
    const name = String(item.name ?? '').trim();
    if (!id || !name || tagById.has(id)) continue;
    const norm = {
      id,
      name,
      color: typeof item.color === 'string' ? item.color : '',
      color2: typeof item.color2 === 'string' ? item.color2 : '',
    };
    tagById.set(id, norm);
    normalizedTags.push(norm);
  }

  const usageCount = new Map();
  for (const rawIds of Object.values(tagMap)) {
    if (!Array.isArray(rawIds)) continue;
    for (const rawId of rawIds) {
      const id = String(rawId ?? '').trim();
      if (!id) continue;
      usageCount.set(id, (usageCount.get(id) || 0) + 1);
    }
  }

  const assigned = [];
  const assignedIds = new Set();
  const entityIds = Array.isArray(tagMap[key]) ? tagMap[key] : [];
  for (const rawId of entityIds) {
    const id = String(rawId ?? '').trim();
    if (!id || assignedIds.has(id)) continue;
    const found = tagById.get(id);
    if (!found) continue;
    assignedIds.add(id);
    assigned.push(found);
  }

  const available = normalizedTags
    .filter(item => !assignedIds.has(item.id))
    .sort((a, b) => {
      const diff = (usageCount.get(b.id) || 0) - (usageCount.get(a.id) || 0);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, 'zh-Hans-CN');
    });

  return { entityKey: key, assigned, available };
}

/**
 * 给当前角色卡或群聊添加一个酒馆原生标签：
 * - 若标签库中已存在同名标签（忽略大小写），直接复用原标签（保留颜色与排序）；
 * - 若不存在，按酒馆标准 Tag 结构新建并入库；
 * - 写入 ctx.tagMap[entityTagKey] 并调用 saveSettingsDebounced 落盘。
 */
export function addTagToEntity(ctx, entityTagKey, rawNameOrId, { kind = 'character' } = {}) {
  const key = String(entityTagKey ?? '').trim();
  const cleanInput = String(rawNameOrId ?? '').trim().slice(0, 60);
  if (!key) return { ok: false, reason: 'missing_entity', message: '未识别到当前角色卡或群聊' };
  if (!cleanInput) return { ok: false, reason: 'empty_name', message: '请输入标签名称' };

  const { tags, tagMap } = resolveNativeTagContainers(ctx, { createIfMissing: true });
  if (!Array.isArray(tags) || !tagMap) {
    return { ok: false, reason: 'no_context', message: '当前环境暂不支持写入酒馆标签' };
  }

  const lowerInput = cleanInput.toLowerCase();
  let targetTag =
    tags.find(t => t && String(t.id ?? '').trim() === cleanInput) ||
    tags.find(t => t && String(t.name ?? '').trim().toLowerCase() === lowerInput) ||
    null;

  let createdNew = false;
  if (!targetTag) {
    const maxSortOrder = tags.reduce((max, item) => {
      const n = Number(item?.sort_order);
      return Number.isFinite(n) && n > max ? n : max;
    }, 0);
    targetTag = {
      id: generateNativeTagId(),
      name: cleanInput,
      folder_type: 'NONE',
      filter_state: 'UNDEFINED',
      sort_order: maxSortOrder + 1,
      is_hidden_on_character_card: false,
      color: '',
      color2: '',
      create_date: Date.now(),
    };
    tags.push(targetTag);
    createdNew = true;
  }

  if (!Array.isArray(tagMap[key])) {
    tagMap[key] = [];
  }
  const tagId = String(targetTag.id);
  const alreadyAttached = tagMap[key].some(id => String(id) === tagId);
  if (!alreadyAttached) {
    tagMap[key].push(tagId);
  }

  ctx.saveSettingsDebounced?.();
  void syncNativeTagsUiBestEffort(kind);

  return {
    ok: true,
    changed: !alreadyAttached || createdNew,
    alreadyAttached,
    createdNew,
    tag: {
      id: tagId,
      name: String(targetTag.name || cleanInput),
    },
  };
}

/**
 * 从当前角色卡或群聊移除一个酒馆原生标签（仅解绑该实体，不删除全局标签库定义，与酒馆原生行为一致）。
 */
export function removeTagFromEntity(ctx, entityTagKey, tagIdOrName, { kind = 'character' } = {}) {
  const key = String(entityTagKey ?? '').trim();
  const needle = String(tagIdOrName ?? '').trim();
  if (!key || !needle) return { ok: false, changed: false };

  const { tags, tagMap } = resolveNativeTagContainers(ctx, { createIfMissing: false });
  if (!tagMap || !Array.isArray(tagMap[key])) {
    return { ok: true, changed: false };
  }

  let resolvedId = needle;
  if (Array.isArray(tags)) {
    const lowerNeedle = needle.toLowerCase();
    const matched =
      tags.find(t => t && String(t.id ?? '').trim() === needle) ||
      tags.find(t => t && String(t.name ?? '').trim().toLowerCase() === lowerNeedle);
    if (matched) resolvedId = String(matched.id);
  }

  const prevLen = tagMap[key].length;
  tagMap[key] = tagMap[key].filter(id => String(id) !== resolvedId);
  const changed = tagMap[key].length !== prevLen;

  if (changed) {
    ctx.saveSettingsDebounced?.();
    void syncNativeTagsUiBestEffort(kind);
  }
  return { ok: true, changed, removedId: resolvedId };
}
