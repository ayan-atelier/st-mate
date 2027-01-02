/**
 * SillyTavern 伴侣 (st-mate) · 《酒馆助手 (TavernHelper / JS-Slash-Runner)》脚本批量管理后端
 * 设计准则：
 * 1. 全程走 TavernHelper 官方 `getScriptTrees / updateScriptTreesWith / replaceScriptTrees` 接口，完整支持「全局 / 预设 / 局部」三区；
 * 2. 严格遵守酒馆助手 Zod Schema，绝不向任何 Script 或 ScriptFolder 节点塞入多余字段；
 * 3. 批量启停、归入/新建文件夹、批量删除全部合并为单次原子写回，彻底避免逐条点开关引发的连环 iframe 重载与卡顿。
 */

export const TAVERN_HELPER_SCRIPT_SCOPES = Object.freeze([
  { id: 'global', label: '全局脚本' },
  { id: 'preset', label: '预设脚本' },
  { id: 'character', label: '局部脚本' },
]);

const VALID_SCOPE_SET = new Set(TAVERN_HELPER_SCRIPT_SCOPES.map(s => s.id));

function normalizeScope(scope) {
  return VALID_SCOPE_SET.has(scope) ? scope : 'global';
}

function generateSafeFolderId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `stm_fld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function isTavernHelperScriptApiAvailable(root = globalThis) {
  const th = root?.TavernHelper || null;
  const available = Boolean(th && typeof th.getScriptTrees === 'function');
  const writable = Boolean(
    available &&
      (typeof th.updateScriptTreesWith === 'function' || typeof th.replaceScriptTrees === 'function'),
  );
  return { available, writable };
}

function isFolderNode(node) {
  return Boolean(node && typeof node === 'object' && (node.type === 'folder' || Array.isArray(node.scripts)));
}

/**
 * 读取指定作用域（global / preset / character）的酒馆助手脚本与文件夹结构。
 */
export function readTavernHelperScopeScripts(scope = 'global', { root = globalThis, getContext } = {}) {
  const safeScope = normalizeScope(scope);
  const { available, writable } = isTavernHelperScriptApiAvailable(root);
  const ctx = typeof getContext === 'function' ? getContext() : null;

  if (!available) {
    return {
      available: false,
      writable: false,
      scope: safeScope,
      unavailableReason: 'not_installed',
      scripts: [],
      folders: [],
      rawTrees: [],
      enabledCount: 0,
      totalCount: 0,
    };
  }

  if (safeScope === 'character') {
    const hasChar =
      ctx &&
      (ctx.characterId !== undefined && ctx.characterId !== null && ctx.characterId !== '' && ctx.characters?.[ctx.characterId]);
    if (ctx && !hasChar) {
      return {
        available: true,
        writable,
        scope: safeScope,
        unavailableReason: 'no_character',
        scripts: [],
        folders: [],
        rawTrees: [],
        enabledCount: 0,
        totalCount: 0,
      };
    }
  }

  let rawTrees = [];
  try {
    const fetched = root.TavernHelper.getScriptTrees({ type: safeScope });
    rawTrees = Array.isArray(fetched) ? fetched : [];
  } catch (err) {
    return {
      available: true,
      writable,
      scope: safeScope,
      unavailableReason: safeScope === 'character' ? 'no_character' : 'read_failed',
      error: err?.message || '',
      scripts: [],
      folders: [],
      rawTrees: [],
      enabledCount: 0,
      totalCount: 0,
    };
  }

  const scripts = [];
  const folders = [];
  const seenIds = new Set();

  const pushScript = (node, folderMeta = null) => {
    if (!node || typeof node !== 'object') return;
    const id = String(node.id || '').trim();
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    const enabled = Boolean(node.enabled);
    const folderEnabled = folderMeta ? Boolean(folderMeta.enabled) : true;
    const buttons = Array.isArray(node.button?.buttons) ? node.button.buttons : [];
    scripts.push({
      id,
      name: String(node.name || id).trim(),
      enabled,
      effectiveEnabled: enabled && folderEnabled,
      folderId: folderMeta ? folderMeta.id : '',
      folderName: folderMeta ? folderMeta.name : '',
      folderEnabled,
      info: String(node.info || '').trim().slice(0, 120),
      buttonCount: buttons.length,
      scope: safeScope,
    });
  };

  for (const node of rawTrees) {
    if (!node || typeof node !== 'object') continue;
    if (isFolderNode(node)) {
      const folderId = String(node.id || '').trim();
      const folderName = String(node.name || '未命名文件夹').trim();
      const folderEnabled = node.enabled !== false;
      const children = Array.isArray(node.scripts) ? node.scripts : [];
      folders.push({
        id: folderId,
        name: folderName,
        enabled: folderEnabled,
        scriptCount: children.length,
      });
      for (const child of children) {
        pushScript(child, { id: folderId, name: folderName, enabled: folderEnabled });
      }
    } else {
      pushScript(node, null);
    }
  }

  const enabledCount = scripts.filter(s => s.effectiveEnabled).length;
  return {
    available: true,
    writable,
    scope: safeScope,
    unavailableReason: '',
    scripts,
    folders,
    rawTrees,
    enabledCount,
    totalCount: scripts.length,
  };
}

function commitScriptTreesTransform(scope, transformFn, { root = globalThis } = {}) {
  const safeScope = normalizeScope(scope);
  const { writable } = isTavernHelperScriptApiAvailable(root);
  if (!writable) {
    return { ok: false, reason: 'tavern_helper_unavailable' };
  }
  const th = root.TavernHelper;
  try {
    let resultMeta = null;
    if (typeof th.updateScriptTreesWith === 'function') {
      th.updateScriptTreesWith(
        freshTrees => {
          const out = transformFn(Array.isArray(freshTrees) ? freshTrees : []);
          resultMeta = out;
          return out.trees;
        },
        { type: safeScope },
      );
    } else {
      const current = th.getScriptTrees({ type: safeScope });
      const out = transformFn(Array.isArray(current) ? current : []);
      resultMeta = out;
      if (out.changed) {
        th.replaceScriptTrees(out.trees, { type: safeScope });
      }
    }
    return { ok: true, ...(resultMeta || {}) };
  } catch (err) {
    return { ok: false, reason: 'write_failed', error: err?.message || String(err) };
  }
}

/**
 * 单次原子批量启用 / 停用勾选脚本；若启用的脚本位于停用文件夹内，自动一并启用该父文件夹。
 */
export function batchToggleTavernHelperScripts(
  scope,
  targetIds,
  targetEnabled,
  { root = globalThis } = {},
) {
  const idSet = new Set(
    (Array.isArray(targetIds) ? targetIds : [...(targetIds || [])])
      .map(id => String(id || '').trim())
      .filter(Boolean),
  );
  if (idSet.size === 0) {
    return { ok: true, changed: false, affectedCount: 0, affectedNames: [], reason: 'empty' };
  }

  const wantEnabled = Boolean(targetEnabled);
  const res = commitScriptTreesTransform(
    scope,
    trees => {
      const affectedNames = [];
      let changed = false;

      const mapScript = node => {
        const id = String(node?.id || '').trim();
        if (!id || !idSet.has(id)) return node;
        if (Boolean(node.enabled) === wantEnabled) return node;
        changed = true;
        affectedNames.push(String(node.name || id).trim());
        return { ...node, enabled: wantEnabled };
      };

      const nextTrees = trees.map(node => {
        if (!node || typeof node !== 'object') return node;
        if (isFolderNode(node)) {
          const children = Array.isArray(node.scripts) ? node.scripts : [];
          let folderHasTargetEnable = false;
          const nextChildren = children.map(child => {
            const cid = String(child?.id || '').trim();
            if (wantEnabled && cid && idSet.has(cid)) folderHasTargetEnable = true;
            return mapScript(child);
          });
          const needsFolderOn = wantEnabled && folderHasTargetEnable && node.enabled === false;
          if (!needsFolderOn && nextChildren.every((c, idx) => c === children[idx])) {
            return node;
          }
          changed = true;
          return {
            ...node,
            enabled: needsFolderOn ? true : node.enabled,
            scripts: nextChildren,
          };
        }
        return mapScript(node);
      });

      return { trees: nextTrees, changed, affectedNames };
    },
    { root },
  );

  if (!res.ok) {
    return {
      ok: false,
      changed: false,
      affectedCount: 0,
      affectedNames: [],
      reason: res.reason || 'write_failed',
      error: res.error || '',
    };
  }
  const names = Array.isArray(res.affectedNames) ? res.affectedNames : [];
  return {
    ok: true,
    changed: Boolean(res.changed),
    affectedCount: names.length,
    affectedNames: names,
  };
}

/**
 * 单次原子批量删除勾选脚本（保留文件夹容器本身，防误删空夹结构）。
 */
export function batchDeleteTavernHelperScripts(scope, targetIds, { root = globalThis } = {}) {
  const idSet = new Set(
    (Array.isArray(targetIds) ? targetIds : [...(targetIds || [])])
      .map(id => String(id || '').trim())
      .filter(Boolean),
  );
  if (idSet.size === 0) {
    return { ok: true, changed: false, deletedCount: 0, deletedNames: [], reason: 'empty' };
  }

  const res = commitScriptTreesTransform(
    scope,
    trees => {
      const deletedNames = [];
      let changed = false;
      const nextTrees = [];

      for (const node of trees) {
        if (!node || typeof node !== 'object') continue;
        if (isFolderNode(node)) {
          const children = Array.isArray(node.scripts) ? node.scripts : [];
          const kept = [];
          for (const child of children) {
            const cid = String(child?.id || '').trim();
            if (cid && idSet.has(cid)) {
              changed = true;
              deletedNames.push(String(child.name || cid).trim());
            } else {
              kept.push(child);
            }
          }
          nextTrees.push(kept.length === children.length ? node : { ...node, scripts: kept });
        } else {
          const id = String(node.id || '').trim();
          if (id && idSet.has(id)) {
            changed = true;
            deletedNames.push(String(node.name || id).trim());
          } else {
            nextTrees.push(node);
          }
        }
      }

      return { trees: nextTrees, changed, deletedNames };
    },
    { root },
  );

  if (!res.ok) {
    return {
      ok: false,
      changed: false,
      deletedCount: 0,
      deletedNames: [],
      reason: res.reason || 'write_failed',
      error: res.error || '',
    };
  }
  const names = Array.isArray(res.deletedNames) ? res.deletedNames : [];
  return {
    ok: true,
    changed: Boolean(res.changed),
    deletedCount: names.length,
    deletedNames: names,
  };
}

/**
 * 单次原子将勾选脚本批量归入已有文件夹、现场新建文件夹或移出到根目录 (`targetFolderId === '__root__'`)。
 */
export function batchMoveTavernHelperScriptsToFolder(
  scope,
  targetIds,
  targetFolderId = '',
  { root = globalThis, newFolderName = '' } = {},
) {
  const idSet = new Set(
    (Array.isArray(targetIds) ? targetIds : [...(targetIds || [])])
      .map(id => String(id || '').trim())
      .filter(Boolean),
  );
  if (idSet.size === 0) {
    return { ok: false, reason: 'empty', movedCount: 0 };
  }

  const cleanNewName = String(newFolderName || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
  const wantRoot = targetFolderId === '__root__' && !cleanNewName;
  const wantFolderId = !cleanNewName && !wantRoot ? String(targetFolderId || '').trim() : '';

  if (!wantRoot && !wantFolderId && !cleanNewName) {
    return { ok: false, reason: 'no_target', movedCount: 0 };
  }

  const res = commitScriptTreesTransform(
    scope,
    trees => {
      const extracted = [];
      const stripped = [];

      for (const node of trees) {
        if (!node || typeof node !== 'object') continue;
        if (isFolderNode(node)) {
          const children = Array.isArray(node.scripts) ? node.scripts : [];
          const kept = [];
          for (const child of children) {
            const cid = String(child?.id || '').trim();
            if (cid && idSet.has(cid)) {
              extracted.push(child);
            } else {
              kept.push(child);
            }
          }
          stripped.push(kept.length === children.length ? node : { ...node, scripts: kept });
        } else {
          const id = String(node.id || '').trim();
          if (id && idSet.has(id)) {
            extracted.push(node);
          } else {
            stripped.push(node);
          }
        }
      }

      if (extracted.length === 0) {
        return { trees, changed: false, movedCount: 0, targetName: '' };
      }

      if (wantRoot) {
        return {
          trees: [...stripped, ...extracted],
          changed: true,
          movedCount: extracted.length,
          targetName: '根目录',
        };
      }

      if (cleanNewName) {
        const existingByName = stripped.find(
          n => isFolderNode(n) && String(n.name || '').trim().toLowerCase() === cleanNewName.toLowerCase(),
        );
        if (existingByName) {
          const nextTrees = stripped.map(n =>
            n === existingByName
              ? { ...n, scripts: [...(Array.isArray(n.scripts) ? n.scripts : []), ...extracted] }
              : n,
          );
          return {
            trees: nextTrees,
            changed: true,
            movedCount: extracted.length,
            targetName: existingByName.name,
            folderId: existingByName.id,
          };
        }
        const createdFolder = {
          type: 'folder',
          enabled: true,
          name: cleanNewName,
          id: generateSafeFolderId(),
          icon: 'fa-solid fa-folder',
          color: '',
          scripts: extracted,
        };
        return {
          trees: [...stripped, createdFolder],
          changed: true,
          movedCount: extracted.length,
          targetName: cleanNewName,
          folderId: createdFolder.id,
        };
      }

      let foundFolder = null;
      const nextTrees = stripped.map(n => {
        if (isFolderNode(n) && String(n.id || '').trim() === wantFolderId) {
          foundFolder = n;
          return {
            ...n,
            scripts: [...(Array.isArray(n.scripts) ? n.scripts : []), ...extracted],
          };
        }
        return n;
      });
      if (!foundFolder) {
        return { trees, changed: false, movedCount: 0, targetName: '' };
      }
      return {
        trees: nextTrees,
        changed: true,
        movedCount: extracted.length,
        targetName: String(foundFolder.name || wantFolderId).trim(),
        folderId: wantFolderId,
      };
    },
    { root },
  );

  if (!res.ok) {
    return { ok: false, reason: res.reason || 'write_failed', movedCount: 0 };
  }
  return {
    ok: Boolean(res.changed),
    movedCount: Number(res.movedCount) || 0,
    targetName: String(res.targetName || ''),
    folderId: String(res.folderId || ''),
  };
}

/**
 * 提取勾选脚本的原始对象列表，用于导出 JSON 备份或分享（完整保留酒馆助手脚本格式）。
 */
export function collectTavernHelperScriptsForExport(scope, targetIds, { root = globalThis } = {}) {
  const idSet = new Set(
    (Array.isArray(targetIds) ? targetIds : [...(targetIds || [])])
      .map(id => String(id || '').trim())
      .filter(Boolean),
  );
  if (idSet.size === 0) return [];
  const state = readTavernHelperScopeScripts(scope, { root });
  if (!state.available) return [];

  const out = [];
  for (const node of state.rawTrees) {
    if (!node || typeof node !== 'object') continue;
    if (isFolderNode(node)) {
      for (const child of Array.isArray(node.scripts) ? node.scripts : []) {
        if (idSet.has(String(child?.id || '').trim())) {
          out.push(structuredClone(child));
        }
      }
    } else if (idSet.has(String(node.id || '').trim())) {
      out.push(structuredClone(node));
    }
  }
  return out;
}

function normalizeImportedScriptNode(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const hasContent = typeof raw.content === 'string';
  const hasScriptType = raw.type === 'script';
  const hasName = typeof raw.name === 'string' && raw.name.trim().length > 0;
  if (!hasScriptType && !(hasContent && hasName)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateSafeFolderId();
  return {
    ...raw,
    type: 'script',
    id,
    name: String(raw.name || '导入脚本').trim(),
    content: typeof raw.content === 'string' ? raw.content : '',
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : true,
  };
}

/**
 * 解析导入的《酒馆助手》脚本 JSON（兼容单条脚本、文件夹节点、脚本数组、或 { scripts } 包装）。
 */
export function parseTavernHelperScriptImportPayload(rawInput) {
  let rawNodes = [];
  if (Array.isArray(rawInput)) {
    rawNodes = rawInput;
  } else if (rawInput && typeof rawInput === 'object') {
    if (isFolderNode(rawInput) && rawInput.type === 'folder') {
      rawNodes = [rawInput];
    } else if (Array.isArray(rawInput.scripts) && !rawInput.type && typeof rawInput.content !== 'string') {
      rawNodes = rawInput.scripts;
    } else {
      rawNodes = [rawInput];
    }
  }

  const nodes = [];
  let skipped = 0;
  for (const raw of rawNodes) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      skipped += 1;
      continue;
    }
    if (isFolderNode(raw) && raw.type === 'folder') {
      const children = [];
      for (const ch of Array.isArray(raw.scripts) ? raw.scripts : []) {
        const sc = normalizeImportedScriptNode(ch);
        if (sc) children.push(sc);
        else skipped += 1;
      }
      if (children.length > 0) {
        nodes.push({
          ...raw,
          type: 'folder',
          id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateSafeFolderId(),
          name: String(raw.name || '导入脚本夹').trim(),
          enabled: raw.enabled !== false,
          scripts: children,
        });
      }
      continue;
    }
    const sc = normalizeImportedScriptNode(raw);
    if (sc) nodes.push(sc);
    else skipped += 1;
  }
  return { nodes, skipped };
}

/**
 * 将解析后的《酒馆助手》脚本或文件夹原子导入指定作用域（global / preset / character）。
 */
export function importTavernHelperScriptsToScope(
  scope,
  rawPayload,
  { root = globalThis, getContext } = {},
) {
  const safeScope = normalizeScope(scope);
  const readSnap = readTavernHelperScopeScripts(safeScope, { root, getContext });
  if (!readSnap.available || !readSnap.writable || readSnap.unavailableReason) {
    return {
      ok: false,
      reason: readSnap.unavailableReason || 'tavern_helper_unavailable',
      added: 0,
      updated: 0,
      skipped: 0,
      total: 0,
      names: [],
    };
  }

  const parsed = parseTavernHelperScriptImportPayload(rawPayload);
  if (parsed.nodes.length === 0) {
    return {
      ok: false,
      reason: 'no_valid_scripts',
      added: 0,
      updated: 0,
      skipped: parsed.skipped,
      total: 0,
      names: [],
    };
  }

  const res = commitScriptTreesTransform(
    safeScope,
    trees => {
      let nextTrees = Array.isArray(trees) ? trees.map(n => (n && typeof n === 'object' ? { ...n } : n)) : [];
      let added = 0;
      let updated = 0;
      const names = [];

      const upsertSingleScript = incoming => {
        let replaced = false;
        nextTrees = nextTrees.map(node => {
          if (!node || typeof node !== 'object') return node;
          if (isFolderNode(node)) {
            let folderTouched = false;
            const mapped = (Array.isArray(node.scripts) ? node.scripts : []).map(ch => {
              if (
                !replaced &&
                ch &&
                ((incoming.id && String(ch.id || '').trim() === incoming.id) ||
                  (incoming.name && String(ch.name || '').trim() === incoming.name))
              ) {
                replaced = true;
                folderTouched = true;
                return { ...ch, ...incoming, id: String(ch.id || '').trim() || incoming.id };
              }
              return ch;
            });
            return folderTouched ? { ...node, scripts: mapped } : node;
          }
          if (
            !replaced &&
            ((incoming.id && String(node.id || '').trim() === incoming.id) ||
              (incoming.name && String(node.name || '').trim() === incoming.name))
          ) {
            replaced = true;
            return { ...node, ...incoming, id: String(node.id || '').trim() || incoming.id };
          }
          return node;
        });
        if (replaced) {
          updated += 1;
        } else {
          nextTrees.push(incoming);
          added += 1;
        }
        names.push(incoming.name);
      };

      for (const node of parsed.nodes) {
        if (isFolderNode(node)) {
          const targetIdx = nextTrees.findIndex(
            existing =>
              isFolderNode(existing) &&
              ((node.id && String(existing.id || '').trim() === node.id) ||
                String(existing.name || '').trim().toLowerCase() === node.name.toLowerCase()),
          );
          if (targetIdx >= 0) {
            const folder = nextTrees[targetIdx];
            const existingChildren = Array.isArray(folder.scripts) ? [...folder.scripts] : [];
            for (const ch of node.scripts) {
              const chIdx = existingChildren.findIndex(
                e =>
                  e &&
                  ((ch.id && String(e.id || '').trim() === ch.id) ||
                    (ch.name && String(e.name || '').trim() === ch.name)),
              );
              if (chIdx >= 0) {
                existingChildren[chIdx] = { ...existingChildren[chIdx], ...ch, id: String(existingChildren[chIdx].id || '').trim() || ch.id };
                updated += 1;
              } else {
                existingChildren.push(ch);
                added += 1;
              }
              names.push(ch.name);
            }
            nextTrees[targetIdx] = { ...folder, scripts: existingChildren };
          } else {
            nextTrees.push(node);
            added += node.scripts.length;
            for (const ch of node.scripts) names.push(ch.name);
          }
        } else {
          upsertSingleScript(node);
        }
      }

      return { trees: nextTrees, changed: added + updated > 0, added, updated, names };
    },
    { root },
  );

  if (!res.ok) {
    return {
      ok: false,
      reason: res.reason || 'write_failed',
      error: res.error || '',
      added: 0,
      updated: 0,
      skipped: parsed.skipped,
      total: 0,
      names: [],
    };
  }
  return {
    ok: true,
    added: Number(res.added) || 0,
    updated: Number(res.updated) || 0,
    skipped: parsed.skipped,
    total: (Number(res.added) || 0) + (Number(res.updated) || 0),
    names: Array.isArray(res.names) ? res.names : [],
  };
}
