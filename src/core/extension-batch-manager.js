/**
 * SillyTavern 伴侣 (st-mate) · 第三方扩展批量管理内核
 *
 * 设计原则：
 * 1. 严格仅管理第三方扩展（`type === 'local' | 'global'`），绝不触碰酒馆内置系统扩展（`type === 'system'`）；
 * 2. 直连酒馆原生 `/api/extensions/discover`、`/version`、`/update`、`/delete` 与 `disabledExtensions`，
 *    批量操作期间绝不中途触发 `location.reload()`，全部完成后由用户一次性统一刷新生效；
 * 3. 若勾选列表包含伴侣自身（`st-mate`），自动排至队列末尾执行，避免半途自改中断后续操作。
 */

import { STM_EXTENSION_ID } from './version-manager.js?v=1.0.94';

export function stripThirdPartyPrefix(rawName) {
  return String(rawName || '')
    .trim()
    .replace(/^third-party\//i, '')
    .replace(/^\/+/, '');
}

export function toThirdPartyFullName(rawName) {
  const folder = stripThirdPartyPrefix(rawName);
  return folder ? `third-party/${folder}` : '';
}

export function isSelfCompanionExtension(itemOrName) {
  const raw = typeof itemOrName === 'string' ? itemOrName : itemOrName?.folderName || itemOrName?.fullName;
  return stripThirdPartyPrefix(raw).toLowerCase() === STM_EXTENSION_ID;
}

/**
 * 将队列中伴侣自身（st-mate）自动挪到最后，避免更新/卸载自身影响同一批剩余扩展。
 */
export function sortBatchQueueSelfLast(items = []) {
  const list = Array.isArray(items) ? [...items] : [];
  const others = [];
  const selfItems = [];
  for (const item of list) {
    if (isSelfCompanionExtension(item)) selfItems.push(item);
    else others.push(item);
  }
  return [...others, ...selfItems];
}

function buildApiUrl(pathName, apiRoot = globalThis.location?.href || 'http://127.0.0.1:8000/') {
  try {
    return new URL(pathName, apiRoot).toString();
  } catch {
    return pathName;
  }
}

function buildJsonHeaders(getContext) {
  const ctx = getContext?.();
  const base = typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders() || {} : {};
  return {
    'Content-Type': 'application/json',
    ...base,
  };
}

function readDisabledSet(getContext) {
  const ctx = getContext?.();
  const list = Array.isArray(ctx?.extensionSettings?.disabledExtensions)
    ? ctx.extensionSettings.disabledExtensions
    : [];
  return new Set(list.map(x => String(x || '').trim()).filter(Boolean));
}

async function tryImportHostModule(relPath, apiRoot) {
  try {
    const href = buildApiUrl(relPath, apiRoot);
    if (!/^https?:\/\//i.test(href)) return null;
    return await import(href);
  } catch {
    return null;
  }
}

async function persistHostSettingsOnce(getContext, coreModule = null, apiRoot = '') {
  const ctx = getContext?.();
  if (typeof ctx?.saveSettings === 'function') {
    await ctx.saveSettings();
    return;
  }
  if (typeof coreModule?.saveSettings === 'function') {
    await coreModule.saveSettings();
    return;
  }
  if (apiRoot) {
    const mod = await tryImportHostModule('/script.js', apiRoot);
    if (typeof mod?.saveSettings === 'function') {
      await mod.saveSettings();
      return;
    }
  }
  ctx?.saveSettingsDebounced?.();
}

async function fetchManifestSafe(fullName, { fetcher, apiRoot, extensionsModule }) {
  if (typeof extensionsModule?.getExtensionManifest === 'function') {
    try {
      const cached = extensionsModule.getExtensionManifest(fullName);
      if (cached && typeof cached === 'object') return cached;
    } catch {
      // fallback to HTTP manifest fetch
    }
  }
  try {
    const resp = await fetcher(buildApiUrl(`/scripts/extensions/${fullName}/manifest.json`, apiRoot), {
      method: 'GET',
      cache: 'no-cache',
    });
    if (!resp?.ok) return null;
    const data = await resp.json();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

/**
 * 扫描酒馆所有已安装的第三方扩展（local + global），补充 manifest 显示名、版本号、作者与启停状态。
 */
export async function discoverThirdPartyExtensions({
  getContext,
  fetcher = (...args) => globalThis.fetch(...args),
  apiRoot = globalThis.location?.href || 'http://127.0.0.1:8000/',
  extensionsModule = null,
} = {}) {
  const extMod = extensionsModule || (await tryImportHostModule('/scripts/extensions.js', apiRoot));
  const resp = await fetcher(buildApiUrl('/api/extensions/discover', apiRoot), {
    method: 'GET',
    cache: 'no-cache',
  });
  if (!resp?.ok) {
    throw new Error(`读取已装扩展列表失败（HTTP ${resp?.status || '未知'}）`);
  }
  const rawList = await resp.json();
  if (!Array.isArray(rawList)) {
    return [];
  }

  const thirdParty = rawList.filter(
    item => item && (item.type === 'local' || item.type === 'global') && typeof item.name === 'string',
  );
  const disabledSet = readDisabledSet(getContext);

  const enriched = await Promise.all(
    thirdParty.map(async item => {
      const fullName = item.name.startsWith('third-party/')
        ? item.name
        : toThirdPartyFullName(item.name);
      const folderName = stripThirdPartyPrefix(fullName);
      const manifest = await fetchManifestSafe(fullName, {
        fetcher,
        apiRoot,
        extensionsModule: extMod,
      });
      const displayName = String(manifest?.display_name || folderName).trim() || folderName;
      const version = String(manifest?.version || '').trim();
      const author = String(manifest?.author || '').trim();
      const homePage = String(manifest?.homePage || '').trim();
      const enabled = !disabledSet.has(fullName) && !disabledSet.has(folderName);
      return {
        fullName,
        folderName,
        type: item.type, // 'local' | 'global'
        isGlobal: item.type === 'global',
        isSelf: isSelfCompanionExtension(folderName),
        displayName,
        version,
        author,
        homePage,
        enabled,
        updateState: 'idle', // 'idle' | 'checking' | 'up_to_date' | 'outdated' | 'non_git' | 'error'
        branchName: '',
        commitHash: '',
        remoteUrl: '',
        statusText: '',
      };
    }),
  );

  enriched.sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    return a.displayName.localeCompare(b.displayName, 'zh-CN', {
      numeric: true,
      sensitivity: 'base',
    });
  });

  return enriched;
}

function mapHttpErrorMessage(status, rawText = '', actionLabel = '操作') {
  if (status === 403) {
    return '无权限操作全局扩展（需管理员权限）';
  }
  if (status === 404) {
    return '扩展目录不存在或已被移除';
  }
  const clean = String(rawText || '').trim();
  if (clean && clean.length <= 120 && !clean.startsWith('<')) {
    return clean;
  }
  return `${actionLabel}失败（HTTP ${status || '未知'}）`;
}

/**
 * 检查单个扩展的 Git 版本与远端更新状态（零副作用，不修改文件）。
 */
export async function checkExtensionUpdateStatus(
  extItem,
  {
    getContext,
    fetcher = (...args) => globalThis.fetch(...args),
    apiRoot = globalThis.location?.href || 'http://127.0.0.1:8000/',
    timeoutMs = 25000,
    signal = null,
  } = {},
) {
  const folderName = stripThirdPartyPrefix(extItem?.folderName || extItem?.fullName);
  const isGlobal = Boolean(extItem?.isGlobal ?? extItem?.type === 'global');
  if (!folderName) {
    return { updateState: 'error', statusText: '扩展名无效' };
  }

  const controller = new AbortController();
  const onOuterAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onOuterAbort, { once: true });
  }
  const timer = timeoutMs > 0 ? globalThis.setTimeout(() => controller.abort(), timeoutMs) : 0;

  try {
    const resp = await fetcher(buildApiUrl('/api/extensions/version', apiRoot), {
      method: 'POST',
      headers: buildJsonHeaders(getContext),
      body: JSON.stringify({ extensionName: folderName, global: isGlobal }),
      signal: controller.signal,
    });
    if (!resp?.ok) {
      const txt = await resp?.text?.().catch(() => '');
      return {
        updateState: 'error',
        statusText: mapHttpErrorMessage(resp?.status, txt, '检查更新'),
      };
    }
    const data = await resp.json();
    const remoteUrl = String(data?.remoteUrl || '').trim();
    const commitHash = String(data?.currentCommitHash || '').trim();
    const branchName = String(data?.currentBranchName || '').trim();

    if (!remoteUrl && !commitHash) {
      return {
        updateState: 'non_git',
        branchName: '',
        commitHash: '',
        remoteUrl: '',
        statusText: '本地安装（非 Git）',
      };
    }
    if (data?.isUpToDate === false) {
      return {
        updateState: 'outdated',
        branchName,
        commitHash: commitHash.slice(0, 7),
        remoteUrl,
        statusText: branchName ? `有可用更新 (${branchName})` : '有可用更新',
      };
    }
    return {
      updateState: 'up_to_date',
      branchName,
      commitHash: commitHash.slice(0, 7),
      remoteUrl,
      statusText: '已是最新',
    };
  } catch (err) {
    if (err?.name === 'AbortError') {
      return {
        updateState: 'error',
        statusText: signal?.aborted ? '已取消' : '检查超时',
      };
    }
    return {
      updateState: 'error',
      statusText: err?.message || '网络异常',
    };
  } finally {
    if (timer) globalThis.clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onOuterAbort);
  }
}

/**
 * 并发受控地批量检查多个扩展的更新状态。
 */
export async function batchCheckExtensionUpdates(
  items = [],
  {
    getContext,
    fetcher = (...args) => globalThis.fetch(...args),
    apiRoot = globalThis.location?.href || 'http://127.0.0.1:8000/',
    concurrency = 3,
    timeoutMs = 25000,
    signal = null,
    onItemUpdate = null,
  } = {},
) {
  const queue = Array.isArray(items) ? [...items] : [];
  const total = queue.length;
  let completed = 0;
  let cursor = 0;
  const summary = { total, outdated: 0, upToDate: 0, nonGit: 0, failed: 0, results: new Map() };

  const workerCount = Math.max(1, Math.min(Number(concurrency) || 3, total || 1));
  const runWorker = async () => {
    while (cursor < total) {
      if (signal?.aborted) break;
      const idx = cursor;
      cursor += 1;
      const item = queue[idx];
      onItemUpdate?.(item, { updateState: 'checking', statusText: '检查中…' }, { completed, total });
      const res = await checkExtensionUpdateStatus(item, {
        getContext,
        fetcher,
        apiRoot,
        timeoutMs,
        signal,
      });
      completed += 1;
      summary.results.set(item.fullName, res);
      if (res.updateState === 'outdated') summary.outdated += 1;
      else if (res.updateState === 'up_to_date') summary.upToDate += 1;
      else if (res.updateState === 'non_git') summary.nonGit += 1;
      else summary.failed += 1;
      onItemUpdate?.(item, res, { completed, total });
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return summary;
}

/**
 * 批量拉取更新选中的第三方扩展（自动将伴侣自身排到最后，绝不中途重载页面）。
 */
export async function batchUpdateExtensions(
  items = [],
  {
    getContext,
    fetcher = (...args) => globalThis.fetch(...args),
    apiRoot = globalThis.location?.href || 'http://127.0.0.1:8000/',
    timeoutMs = 90000,
    signal = null,
    onItemUpdate = null,
  } = {},
) {
  const queue = sortBatchQueueSelfLast(items);
  const total = queue.length;
  const summary = {
    total,
    updated: 0,
    upToDate: 0,
    skipped: 0,
    failed: 0,
    cancelled: 0,
    aborted: false,
    needsReload: false,
    results: [],
  };

  for (let i = 0; i < queue.length; i += 1) {
    if (signal?.aborted) {
      summary.aborted = true;
      break;
    }
    const item = queue[i];
    const folderName = stripThirdPartyPrefix(item?.folderName || item?.fullName);
    const isGlobal = Boolean(item?.isGlobal ?? item?.type === 'global');

    if (item?.updateState === 'non_git') {
      const entry = {
        fullName: item.fullName,
        folderName,
        outcome: 'skipped',
        statusText: '非 Git 安装已跳过',
      };
      summary.skipped += 1;
      summary.results.push(entry);
      onItemUpdate?.(item, entry, { index: i + 1, total });
      continue;
    }

    onItemUpdate?.(item, { outcome: 'running', statusText: '正在更新…' }, { index: i + 1, total });

    const controller = new AbortController();
    let timedOut = false;
    const onOuterAbort = () => controller.abort();
    if (signal) signal.addEventListener('abort', onOuterAbort, { once: true });
    const timer =
      timeoutMs > 0
        ? globalThis.setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : 0;

    try {
      const resp = await fetcher(buildApiUrl('/api/extensions/update', apiRoot), {
        method: 'POST',
        headers: buildJsonHeaders(getContext),
        body: JSON.stringify({ extensionName: folderName, global: isGlobal }),
        signal: controller.signal,
      });
      if (!resp?.ok) {
        const txt = await resp?.text?.().catch(() => '');
        const entry = {
          fullName: item.fullName,
          folderName,
          outcome: 'failed',
          statusText: mapHttpErrorMessage(resp?.status, txt, '更新'),
        };
        summary.failed += 1;
        summary.results.push(entry);
        onItemUpdate?.(item, entry, { index: i + 1, total });
      } else {
        const data = await resp.json();
        const shortHash = String(data?.shortCommitHash || '').trim();
        if (data?.isUpToDate) {
          const entry = {
            fullName: item.fullName,
            folderName,
            outcome: 'up_to_date',
            shortCommitHash: shortHash,
            statusText: '已是最新',
          };
          summary.upToDate += 1;
          summary.results.push(entry);
          onItemUpdate?.(item, entry, { index: i + 1, total });
        } else {
          const entry = {
            fullName: item.fullName,
            folderName,
            outcome: 'updated',
            shortCommitHash: shortHash,
            statusText: shortHash ? `已更新 (${shortHash})` : '已更新',
          };
          summary.updated += 1;
          summary.needsReload = true;
          summary.results.push(entry);
          onItemUpdate?.(item, entry, { index: i + 1, total });
        }
      }
    } catch (err) {
      if (signal?.aborted && !timedOut) {
        const entry = {
          fullName: item.fullName,
          folderName,
          outcome: 'cancelled',
          statusText: '已停止等待',
        };
        summary.cancelled += 1;
        summary.aborted = true;
        summary.results.push(entry);
        onItemUpdate?.(item, entry, { index: i + 1, total });
        break;
      }
      const entry = {
        fullName: item.fullName,
        folderName,
        outcome: 'failed',
        statusText: timedOut || err?.name === 'AbortError' ? '更新超时' : err?.message || '更新失败',
      };
      summary.failed += 1;
      summary.results.push(entry);
      onItemUpdate?.(item, entry, { index: i + 1, total });
    } finally {
      if (timer) globalThis.clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onOuterAbort);
    }
  }

  return summary;
}

/**
 * 批量启用或停用选中的第三方扩展（一次性落盘，不中途重载页面）。
 */
export async function batchSetExtensionsEnabled(
  items = [],
  enabled,
  {
    getContext,
    coreModule = null,
    apiRoot = globalThis.location?.href || 'http://127.0.0.1:8000/',
  } = {},
) {
  const ctx = getContext?.();
  if (!ctx) {
    throw new Error('酒馆上下文未就绪，无法修改扩展启停状态');
  }
  if (!ctx.extensionSettings || typeof ctx.extensionSettings !== 'object') {
    ctx.extensionSettings = {};
  }
  if (!Array.isArray(ctx.extensionSettings.disabledExtensions)) {
    ctx.extensionSettings.disabledExtensions = [];
  }

  const nextEnabled = Boolean(enabled);
  const queue = sortBatchQueueSelfLast(items);
  let changedCount = 0;

  const currentDisabled = new Set(
    ctx.extensionSettings.disabledExtensions.map(x => String(x || '').trim()).filter(Boolean),
  );

  for (const item of queue) {
    const fullName = item?.fullName || toThirdPartyFullName(item?.folderName);
    const folderName = stripThirdPartyPrefix(fullName);
    if (!fullName) continue;
    const wasDisabled = currentDisabled.has(fullName) || currentDisabled.has(folderName);
    if (nextEnabled) {
      if (wasDisabled) {
        currentDisabled.delete(fullName);
        currentDisabled.delete(folderName);
        changedCount += 1;
      }
    } else if (!wasDisabled) {
      currentDisabled.add(fullName);
      changedCount += 1;
    }
  }

  ctx.extensionSettings.disabledExtensions = Array.from(currentDisabled);
  if (changedCount > 0) {
    await persistHostSettingsOnce(getContext, coreModule, apiRoot);
  }

  return {
    ok: true,
    enabled: nextEnabled,
    changedCount,
    needsReload: changedCount > 0,
  };
}

/**
 * 批量卸载选中的第三方扩展（自动将伴侣自身排到最后、同步清理 disabledExtensions，最后只保存一次配置、不中途重载）。
 */
export async function batchDeleteExtensions(
  items = [],
  {
    getContext,
    fetcher = (...args) => globalThis.fetch(...args),
    apiRoot = globalThis.location?.href || 'http://127.0.0.1:8000/',
    coreModule = null,
    onItemUpdate = null,
  } = {},
) {
  const queue = sortBatchQueueSelfLast(items);
  const total = queue.length;
  const summary = {
    total,
    deleted: 0,
    failed: 0,
    deletedFullNames: [],
    needsReload: false,
    results: [],
  };

  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    const fullName = item?.fullName || toThirdPartyFullName(item?.folderName);
    const folderName = stripThirdPartyPrefix(fullName);
    const isGlobal = Boolean(item?.isGlobal ?? item?.type === 'global');

    onItemUpdate?.(item, { outcome: 'running', statusText: '正在卸载…' }, { index: i + 1, total });

    try {
      const resp = await fetcher(buildApiUrl('/api/extensions/delete', apiRoot), {
        method: 'POST',
        headers: buildJsonHeaders(getContext),
        body: JSON.stringify({ extensionName: folderName, global: isGlobal }),
      });
      if (!resp?.ok) {
        const txt = await resp?.text?.().catch(() => '');
        const entry = {
          fullName,
          folderName,
          outcome: 'failed',
          statusText: mapHttpErrorMessage(resp?.status, txt, '卸载'),
        };
        summary.failed += 1;
        summary.results.push(entry);
        onItemUpdate?.(item, entry, { index: i + 1, total });
      } else {
        const entry = {
          fullName,
          folderName,
          outcome: 'deleted',
          statusText: '已卸载',
        };
        summary.deleted += 1;
        summary.deletedFullNames.push(fullName);
        summary.needsReload = true;
        summary.results.push(entry);
        onItemUpdate?.(item, entry, { index: i + 1, total });
      }
    } catch (err) {
      const entry = {
        fullName,
        folderName,
        outcome: 'failed',
        statusText: err?.message || '卸载请求异常',
      };
      summary.failed += 1;
      summary.results.push(entry);
      onItemUpdate?.(item, entry, { index: i + 1, total });
    }
  }

  // 清理 disabledExtensions 中已被卸载的残留名称并落盘一次
  if (summary.deletedFullNames.length > 0) {
    const ctx = getContext?.();
    if (Array.isArray(ctx?.extensionSettings?.disabledExtensions)) {
      const removedFull = new Set(summary.deletedFullNames);
      const removedFolders = new Set(summary.deletedFullNames.map(stripThirdPartyPrefix));
      ctx.extensionSettings.disabledExtensions = ctx.extensionSettings.disabledExtensions.filter(
        name => !removedFull.has(name) && !removedFolders.has(stripThirdPartyPrefix(name)),
      );
    }
    await persistHostSettingsOnce(getContext, coreModule, apiRoot);
  }

  return summary;
}

/**
 * 通过酒馆原生 `/api/extensions/install` 接口从 Git 仓库链接安装第三方扩展。
 */
export async function installThirdPartyExtension({
  url,
  branch = '',
  global = false,
  getContext,
  fetcher = (...args) => globalThis.fetch(...args),
  apiRoot = globalThis.location?.href || 'http://127.0.0.1:8000/',
} = {}) {
  const cleanUrl = String(url || '').trim();
  const cleanBranch = String(branch || '').trim();
  if (!cleanUrl) {
    return { ok: false, error: '请先输入扩展的 Git 仓库链接（如 https://github.com/作者/仓库）' };
  }
  let parsed;
  try {
    parsed = new URL(cleanUrl);
  } catch {
    return { ok: false, error: '仓库链接格式无效，请填写完整的 http:// 或 https:// 地址' };
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, error: '仅支持 http:// 或 https:// 协议的扩展仓库链接' };
  }

  const body = { url: cleanUrl, global: Boolean(global) };
  if (cleanBranch) body.branch = cleanBranch;

  try {
    const resp = await fetcher(buildApiUrl('/api/extensions/install', apiRoot), {
      method: 'POST',
      headers: buildJsonHeaders(getContext),
      body: JSON.stringify(body),
    });
    if (!resp?.ok) {
      const txt = await resp?.text?.().catch(() => '');
      if (resp?.status === 403) {
        return {
          ok: false,
          error: '当前账号没有安装全局扩展的权限，请取消勾选「全局安装」或使用管理员账号',
        };
      }
      if (/already exists|已存在/i.test(txt)) {
        return {
          ok: false,
          error: '该扩展目录已存在，请刷新列表查看或先卸载旧目录后再重新安装',
        };
      }
      return {
        ok: false,
        error: mapHttpErrorMessage(resp?.status, txt, '安装'),
      };
    }

    let payload = {};
    try {
      payload = await resp.json();
    } catch {
      payload = {};
    }
    const rawName = String(
      payload?.display_name ||
        payload?.extensionName ||
        parsed.pathname.split('/').filter(Boolean).pop()?.replace(/\.git$/i, '') ||
        '新扩展',
    ).trim();

    return {
      ok: true,
      displayName: rawName,
      folderName: stripThirdPartyPrefix(payload?.extensionName || rawName),
      global: Boolean(global),
      branch: cleanBranch,
      needsReload: true,
      payload,
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || '安装请求异常，请检查网络或代理设置后重试',
    };
  }
}
