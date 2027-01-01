/**
 * SillyTavern 伴侣 (st-mate) · 配置一键备份与跨酒馆迁移
 * 安全原则：
 * 1. 绝不导出任何 API 明文密钥、cookie 或大体积本地图片/音频二进制；
 * 2. 完整备份伴侣全部界面偏好、排版字体、条目库、美化分组/联动、预设绑卡、存档标签/置顶、API 站子结构（不含密钥）及书架外观与分类；
 * 3. 导入时全量经由 normalizeSettings() 校验归一化，保留当前设备的 suiteProvisioned / suiteSync 状态，绝不破坏宿主环境。
 */

import { STM_SCHEMA_VERSION, normalizeSettings } from './schema.js?v=1.1.59';

export const CONFIG_BACKUP_FORMAT = 'st-mate-config-backup-v1';

function sanitizeBookshelfBackup(rawShelf) {
  if (!rawShelf || typeof rawShelf !== 'object') return null;
  const out = {};
  if (typeof rawShelf.enabled === 'boolean') out.enabled = rawShelf.enabled;
  if (typeof rawShelf.hideHomeComposer === 'boolean') out.hideHomeComposer = rawShelf.hideHomeComposer;
  if (typeof rawShelf.sort === 'string') out.sort = rawShelf.sort;
  if (Number.isFinite(Number(rawShelf.pageSize))) out.pageSize = Number(rawShelf.pageSize);
  if (rawShelf.appearance && typeof rawShelf.appearance === 'object' && !Array.isArray(rawShelf.appearance)) {
    out.appearance = structuredClone(rawShelf.appearance);
  }
  if (Array.isArray(rawShelf.folders)) {
    out.folders = structuredClone(rawShelf.folders);
  }
  if (rawShelf.favorites && typeof rawShelf.favorites === 'object' && !Array.isArray(rawShelf.favorites)) {
    out.favorites = structuredClone(rawShelf.favorites);
  }
  if (Array.isArray(rawShelf.pinned)) {
    out.pinned = rawShelf.pinned.filter(k => typeof k === 'string');
  }
  if (rawShelf.aliases && typeof rawShelf.aliases === 'object' && !Array.isArray(rawShelf.aliases)) {
    out.aliases = structuredClone(rawShelf.aliases);
  }
  if (
    rawShelf.archiveFolders &&
    typeof rawShelf.archiveFolders === 'object' &&
    !Array.isArray(rawShelf.archiveFolders)
  ) {
    out.archiveFolders = structuredClone(rawShelf.archiveFolders);
  }
  return Object.keys(out).length > 0 ? out : null;
}

function stripSecretsFromSettings(rawSettings) {
  const copy = structuredClone(normalizeSettings(rawSettings));
  // 清理当前机器安装巡检态与运行态挂载跟踪，避免覆盖新设备上的检测与全局世界书状态
  copy.suiteProvisioned = [];
  copy.suiteSync = { lastCheckedVersion: '', lastCheckedAt: 0 };
  if (copy.worldStudio && Array.isArray(copy.worldStudio.managedGlobalBooks)) {
    copy.worldStudio.managedGlobalBooks = [];
  }
  // 确保 API 站子只保留地址/模型/收藏等结构，剥离一切潜在明文密钥与旧机器 secretId 引用
  if (copy.apiStudio && Array.isArray(copy.apiStudio.stations)) {
    copy.apiStudio.stations = copy.apiStudio.stations.map(st => {
      const next = { ...st };
      delete next.apiKey;
      delete next.key;
      delete next.password;
      delete next.token;
      return next;
    });
  }
  return copy;
}

export function buildCompanionConfigBackup({ store, getContext, stmVersion = '' } = {}) {
  const current = store?.get?.() || {};
  const ctx = getContext?.();
  const bookshelf = sanitizeBookshelfBackup(ctx?.extensionSettings?.jingdu_bookshelf);
  const stMate = stripSecretsFromSettings(current);

  return {
    format: CONFIG_BACKUP_FORMAT,
    schemaVersion: STM_SCHEMA_VERSION,
    stmVersion: String(stmVersion || ''),
    exportedAt: new Date().toISOString(),
    stMate,
    ...(bookshelf ? { bookshelf } : {}),
  };
}

export function applyCompanionConfigBackup(rawInput, { store, getContext } = {}) {
  if (!store) {
    return { ok: false, error: '配置存储尚未就绪' };
  }
  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput);
    } catch {
      return { ok: false, error: '文件不是有效的 JSON 格式' };
    }
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    parsed.format !== CONFIG_BACKUP_FORMAT ||
    !parsed.stMate ||
    typeof parsed.stMate !== 'object'
  ) {
    return { ok: false, error: '该文件不是有效的 SillyTavern 伴侣配置备份文件' };
  }

  const prev = store.get();
  const prevManagedBooks = Array.isArray(prev?.worldStudio?.managedGlobalBooks)
    ? [...prev.worldStudio.managedGlobalBooks]
    : [];
  const normalized = normalizeSettings({
    ...parsed.stMate,
    suiteProvisioned: prev.suiteProvisioned,
    suiteSync: prev.suiteSync,
    worldStudio: {
      ...(parsed.stMate.worldStudio && typeof parsed.stMate.worldStudio === 'object'
        ? parsed.stMate.worldStudio
        : {}),
      managedGlobalBooks: prevManagedBooks,
    },
  });

  // 整体写入 store（优先整包替换避免残留旧嵌套键），保留所有导入项
  if (typeof store.replace === 'function') {
    store.replace(normalized);
  } else {
    store.update(normalized);
  }

  let restoredBookshelf = false;
  const ctx = getContext?.();
  if (parsed.bookshelf && typeof parsed.bookshelf === 'object' && ctx?.extensionSettings) {
    const cleanShelf = sanitizeBookshelfBackup(parsed.bookshelf);
    if (cleanShelf) {
      if (!ctx.extensionSettings.jingdu_bookshelf || typeof ctx.extensionSettings.jingdu_bookshelf !== 'object') {
        ctx.extensionSettings.jingdu_bookshelf = {};
      }
      Object.assign(ctx.extensionSettings.jingdu_bookshelf, cleanShelf);
      ctx.saveSettingsDebounced?.();
      restoredBookshelf = true;
    }
  }

  const summary = {
    stationsCount: normalized.apiStudio?.stations?.length || 0,
    entryLibraryCount: normalized.entryLibrary?.items?.length || 0,
    themeGroupsCount: normalized.appearanceStudio?.themeGroups?.length || 0,
    presetBindingsCount:
      Object.keys(normalized.presetStudio?.charBindings || {}).length +
      Object.keys(normalized.presetStudio?.chatBindings || {}).length,
    chatWorldBindingsCount: Object.keys(normalized.worldStudio?.chatBindings || {}).length,
    presetSnapshotsCount: normalized.presetStudio?.sceneSnapshots?.length || 0,
    worldSnapshotsCount: normalized.worldStudio?.toggleSnapshots?.length || 0,
    restoredBookshelf,
  };

  return { ok: true, settings: normalized, summary };
}

/**
 * 构建 SillyTavern 伴侣「恢复默认设置 / 初始化」后的标准配置快照（纯函数）。
 * - `preserveCollections = true`（推荐默认）：将所有界面偏好、顶栏布局、悬浮球收纳、Aa 排版配色、
 *   加速/楼层窗口、菜单整理开关、日夜模式锁定与模块开关还原为出厂默认；完整保留用户积累的
 *   API 站子、副通道、预设绑卡与仓库、条目收藏库、世界书分组与本档绑定、美化主题分组/收藏/绑卡、
 *   正则分组、已保存字体/文字配方、存档置顶备注、歌单与 DIY 小游戏。
 * - `preserveCollections = false`（彻底初始化）：清空全部伴侣侧配置，回到全新安装态。
 * 两种模式均保留设备巡检状态与运行态全局世界书追踪，绝不触碰酒馆自身的角色卡、存档、预设、世界书与密钥。
 */
export function buildResetSettingsSnapshot(currentSettings = {}, { preserveCollections = true } = {}) {
  const prev = normalizeSettings(currentSettings || {});
  const base = normalizeSettings({});

  const deviceGuard = {
    welcomeGuideDismissed: Boolean(prev.welcomeGuideDismissed),
    suiteProvisioned: [...(prev.suiteProvisioned || [])],
    suiteSync: structuredClone(prev.suiteSync || base.suiteSync),
  };
  const managedGlobalBooks = Array.isArray(prev.worldStudio?.managedGlobalBooks)
    ? [...prev.worldStudio.managedGlobalBooks]
    : [];

  if (!preserveCollections) {
    return normalizeSettings({
      ...base,
      ...deviceGuard,
      worldStudio: {
        ...base.worldStudio,
        managedGlobalBooks,
      },
    });
  }

  return normalizeSettings({
    ...base,
    ...deviceGuard,
    customTextRecipes: structuredClone(prev.customTextRecipes || []),
    savedCustomFonts: structuredClone(prev.savedCustomFonts || []),
    tidy: {
      ...base.tidy,
      regexGroups: structuredClone(prev.tidy?.regexGroups || []),
    },
    apiStudio: structuredClone(prev.apiStudio || base.apiStudio),
    auxApi: structuredClone(prev.auxApi || base.auxApi),
    presetStudio: structuredClone(prev.presetStudio || base.presetStudio),
    appearanceStudio: {
      ...base.appearanceStudio,
      charBindings: structuredClone(prev.appearanceStudio?.charBindings || {}),
      themeGroups: structuredClone(prev.appearanceStudio?.themeGroups || []),
      favoriteThemes: structuredClone(prev.appearanceStudio?.favoriteThemes || []),
      themeCompanions: structuredClone(prev.appearanceStudio?.themeCompanions || {}),
    },
    worldStudio: {
      ...base.worldStudio,
      favoriteBooks: structuredClone(prev.worldStudio?.favoriteBooks || []),
      bookGroups: structuredClone(prev.worldStudio?.bookGroups || []),
      chatBindings: structuredClone(prev.worldStudio?.chatBindings || {}),
      managedGlobalBooks,
      toggleSnapshots: structuredClone(prev.worldStudio?.toggleSnapshots || []),
    },
    gamesConfig: {
      ...base.gamesConfig,
      customGames: structuredClone(prev.gamesConfig?.customGames || []),
    },
    chatArchive: {
      ...base.chatArchive,
      pins: structuredClone(prev.chatArchive?.pins || []),
      meta: structuredClone(prev.chatArchive?.meta || {}),
    },
    musicStudio: {
      ...base.musicStudio,
      tracks: structuredClone(prev.musicStudio?.tracks || []),
      charBindings: structuredClone(prev.musicStudio?.charBindings || {}),
    },
    entryLibrary: structuredClone(prev.entryLibrary || base.entryLibrary),
  });
}

export function resetCompanionSettings({ store, getContext, preserveCollections = true } = {}) {
  if (!store) {
    return { ok: false, error: '配置存储尚未就绪' };
  }
  const prev = store.get?.() || {};
  const next = buildResetSettingsSnapshot(prev, { preserveCollections });
  if (typeof store.replace === 'function') {
    store.replace(next);
  } else {
    store.update(next);
  }
  try {
    getContext?.()?.saveSettingsDebounced?.();
  } catch {
    // ignore host save errors
  }
  return {
    ok: true,
    mode: preserveCollections ? 'ui' : 'full',
    settings: next,
  };
}
