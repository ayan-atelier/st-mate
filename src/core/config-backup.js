/**
 * SillyTavern 伴侣 (st-mate) · 配置一键备份与跨酒馆迁移
 * 安全原则：
 * 1. 绝不导出任何 API 明文密钥、cookie 或大体积本地图片/音频二进制；
 * 2. 完整备份伴侣全部界面偏好、排版字体、条目库、美化分组/联动、预设绑卡、存档标签/置顶、API 站子结构（不含密钥）及书架外观与分类；
 * 3. 导入时全量经由 normalizeSettings() 校验归一化，保留当前设备的 suiteProvisioned / suiteSync 状态，绝不破坏宿主环境。
 */

import { STM_SCHEMA_VERSION, normalizeSettings } from './schema.js?v=1.0.72';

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

  // 整体写入 store，保留所有导入项
  store.update(normalized);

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
    restoredBookshelf,
  };

  return { ok: true, settings: normalized, summary };
}
