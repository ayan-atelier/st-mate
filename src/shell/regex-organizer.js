/**
 * SillyTavern 伴侣 (st-mate) · 原生正则面板无损整理增强（三区折叠 + 检索 + 全局正则自定义分类与整组一键开关）
 *
 * 设计铁律：
 * 1. 100% 无损视图层增强：绝不搬动或包裹酒馆原生 `.regex-script-label` 节点，原生拖拽排序、批量编辑、正则预设与伴侣美化联动全部完好；
 * 2. 四大原生区（正则预设 / 全局正则 / 预设正则 / 局部正则）均可点击标题一键折叠并持久化状态，标题旁实时显示「已开 / 总数」；
 * 3. 全局正则支持自定义分类分组与「本组全开 / 本组全关」（复用 theme-binding 原子批写接口，合并保存与单次防抖重绘，绝不触发 N 次并发刷新）；
 * 4. 检测到第三方正则折叠扩展（如 RegexGlobalScriptsCollapser）时自动避让全局折叠不套娃；关闭开关或退出伴侣 100% 还原原生面板。
 */

import { createIconNode, svgMarkup } from '../core/icons.js?v=1.0.8';
import { applyGlobalRegexStates } from '../modules/theme-binding.js?v=1.1.59';

export const REGEX_SECTION_SPECS = Object.freeze([
  { key: 'presets', blockId: 'regex_presets_block', listId: '', isPresetSelect: true },
  { key: 'global', blockId: 'global_scripts_block', listId: 'saved_regex_scripts', isPresetSelect: false },
  { key: 'preset', blockId: 'preset_scripts_block', listId: 'saved_preset_scripts', isPresetSelect: false },
  { key: 'scoped', blockId: 'scoped_scripts_block', listId: 'saved_scoped_scripts', isPresetSelect: false },
]);

const VALID_SECTION_KEYS = new Set(REGEX_SECTION_SPECS.map(s => s.key));

function cleanGroupName(raw) {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

export function normalizeRegexGroupsList(rawGroups) {
  const out = [];
  const seenIds = new Set();
  const seenNames = new Set();
  if (!Array.isArray(rawGroups)) return out;
  for (const item of rawGroups) {
    if (!item || typeof item !== 'object') continue;
    const name = cleanGroupName(item.name);
    if (!name) continue;
    const lowerName = name.toLowerCase();
    if (seenNames.has(lowerName)) continue;
    let id = String(item.id || '').trim().slice(0, 64);
    if (!id || seenIds.has(id)) {
      id = `rxg_${out.length + 1}_${Math.random().toString(36).slice(2, 7)}`;
    }
    seenIds.add(id);
    seenNames.add(lowerName);
    const members = [];
    const seenMembers = new Set();
    if (Array.isArray(item.members)) {
      for (const m of item.members) {
        const sid = String(m || '').trim().slice(0, 160);
        if (!sid || seenMembers.has(sid)) continue;
        seenMembers.add(sid);
        members.push(sid);
        if (members.length >= 500) break;
      }
    }
    out.push({ id, name, members });
    if (out.length >= 40) break;
  }
  return out;
}

export function createRegexGroup(groups, rawName) {
  const list = normalizeRegexGroupsList(groups);
  const name = cleanGroupName(rawName);
  if (!name) return { ok: false, reason: 'empty', groups: list };
  if (list.some(g => g.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, reason: 'duplicate', groups: list };
  }
  if (list.length >= 40) {
    return { ok: false, reason: 'limit', groups: list };
  }
  const id = `rxg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const group = { id, name, members: [] };
  return { ok: true, group, groups: [...list, group] };
}

export function renameRegexGroup(groups, groupId, rawName) {
  const list = normalizeRegexGroupsList(groups);
  const id = String(groupId || '').trim();
  const name = cleanGroupName(rawName);
  if (!id || !name) return { ok: false, reason: 'invalid', groups: list };
  if (list.some(g => g.id !== id && g.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, reason: 'duplicate', groups: list };
  }
  let found = false;
  const next = list.map(g => {
    if (g.id !== id) return g;
    found = true;
    return { ...g, name };
  });
  return found ? { ok: true, groups: next } : { ok: false, reason: 'not_found', groups: list };
}

export function deleteRegexGroup(groups, groupId) {
  const list = normalizeRegexGroupsList(groups);
  const id = String(groupId || '').trim();
  const next = list.filter(g => g.id !== id);
  return { ok: next.length !== list.length, groups: next };
}

export function toggleRegexInGroup(groups, groupId, scriptId) {
  const list = normalizeRegexGroupsList(groups);
  const gid = String(groupId || '').trim();
  const sid = String(scriptId || '').trim();
  if (!gid || !sid) return { ok: false, added: false, groups: list };
  let found = false;
  let added = false;
  const next = list.map(g => {
    if (g.id !== gid) return g;
    found = true;
    const exists = g.members.includes(sid);
    added = !exists;
    return {
      ...g,
      members: exists ? g.members.filter(x => x !== sid) : [...g.members, sid],
    };
  });
  return found ? { ok: true, added, groups: next } : { ok: false, added: false, groups: list };
}

export function resolveRegexGroupsState(rawGroups, scripts = []) {
  const groups = normalizeRegexGroupsList(rawGroups);
  const scriptMap = new Map();
  for (const s of scripts) {
    if (!s || !s.id) continue;
    scriptMap.set(s.id, s);
  }
  const groupedIds = new Set();
  const resolvedGroups = groups.map(g => {
    const existingMembers = g.members.filter(id => scriptMap.has(id));
    let enabledCount = 0;
    for (const id of existingMembers) {
      groupedIds.add(id);
      if (scriptMap.get(id)?.enabled) enabledCount += 1;
    }
    return {
      ...g,
      existingMembers,
      totalCount: existingMembers.length,
      enabledCount,
    };
  });
  const uncategorized = scripts.filter(s => s?.id && !groupedIds.has(s.id));
  return {
    groups: resolvedGroups,
    uncategorized,
    groupedIds,
  };
}

/**
 * 检测是否已安装第三方正则折叠插件（如 RegexGlobalScriptsCollapser），
 * 命中时自动避让全局正则块的标题折叠，防止双层折叠冲突。
 */
export function hasExternalRegexCollapser(doc) {
  if (!doc) return false;
  try {
    const roots = [doc.head, doc].filter(Boolean);
    for (const scope of roots) {
      if (typeof scope.querySelectorAll !== 'function') continue;
      for (const link of scope.querySelectorAll('link')) {
        const href = String(link?.getAttribute?.('href') || link?.href || '');
        if (/RegexGlobalScriptsCollapser/i.test(href)) return true;
      }
      for (const script of scope.querySelectorAll('script')) {
        const src = String(script?.getAttribute?.('src') || script?.src || '');
        if (/RegexGlobalScriptsCollapser/i.test(src)) return true;
      }
    }
    const globalBlock = doc.getElementById?.('global_scripts_block');
    if (globalBlock && typeof globalBlock.querySelectorAll === 'function') {
      for (const node of globalBlock.querySelectorAll('*')) {
        const id = String(node?.id || '');
        const cls = String(node?.className || '');
        if (/collapser|rgsc/i.test(id) || /collapser|rgsc/i.test(cls)) {
          return true;
        }
      }
    }
  } catch {
    // ignore selector errors on minimal DOM
  }
  return false;
}

export function hasExternalGlobalRegexGrouper(doc) {
  if (!doc) return false;
  try {
    const globalBlock = doc.getElementById?.('global_scripts_block');
    if (globalBlock && typeof globalBlock.querySelector === 'function') {
      if (
        globalBlock.querySelector('.bai-bai-regex-vue-list') ||
        globalBlock.querySelector('.bai-bai-regex-groups')
      ) {
        return true;
      }
    }
  } catch {
    // ignore selector errors on minimal DOM
  }
  return false;
}

function isInteractiveTarget(target, boundaryEl) {
  let node = target;
  while (node && node !== boundaryEl) {
    const tag = String(node.tagName || '').toUpperCase();
    if (
      tag === 'INPUT' ||
      tag === 'BUTTON' ||
      tag === 'SELECT' ||
      tag === 'TEXTAREA' ||
      tag === 'LABEL' ||
      tag === 'A'
    ) {
      return true;
    }
    const id = String(node.id || '');
    if (id === 'toggle_preset_regex' || id === 'toggle_scoped_regex') {
      return true;
    }
    node = node.parentElement || node.parentNode || null;
  }
  return false;
}

function readDomRegexList(listEl) {
  if (!listEl || typeof listEl.querySelectorAll !== 'function') return [];
  const rows = [...listEl.querySelectorAll('.regex-script-label')];
  const out = [];
  for (const row of rows) {
    const id = String(row?.id || '').trim();
    const nameEl = row.querySelector?.('.regex_script_name');
    const name = String(nameEl?.textContent || id || '').trim();
    const cb = row.querySelector?.('.disable_regex');
    // 酒馆原生 .disable_regex 勾选表示「已禁用」，未勾选表示「已启用」
    const disabled = Boolean(cb?.checked);
    out.push({ id, name, disabled, enabled: !disabled, rowEl: row, checkboxEl: cb });
  }
  return out;
}

function createEl(doc, tag, className = '', text = '') {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function createRegexOrganizer({
  root = globalThis,
  getContext,
  store,
  notify = null,
} = {}) {
  let searchQuery = '';
  let enabledOnly = false;
  let activeGroupFilter = 'all'; // 'all' | groupId | '__uncategorized__'
  let managerOpen = false;
  let assignGroupId = '';
  let assignSearch = '';
  let renamingGroupId = '';
  let confirmDeleteGroupId = '';

  let toolbarEl = null;
  let searchInputEl = null;
  let searchClearBtn = null;
  let enabledOnlyBtn = null;
  let foldAllBtn = null;
  let groupTrayEl = null;
  let emptyNoteMap = new Map();

  let boundRegexContainer = null;
  let containerInputHandler = null;
  const boundHeaderHandlers = new Map(); // headerEl -> handler

  let listObserver = null;
  let observedLists = new Set();
  let drawerObserver = null;
  let observedDrawerEl = null;
  let extSettingsObserver = null;
  let observedExtSettingsEl = null;
  let syncRaf = 0;
  let isInternalMutating = false;

  function scheduleSync() {
    if (syncRaf) return;
    const req =
      typeof root?.requestAnimationFrame === 'function'
        ? root.requestAnimationFrame.bind(root)
        : fn => setTimeout(fn, 16);
    syncRaf = req(() => {
      syncRaf = 0;
      syncNow();
    });
  }

  function getFoldedSet(settings) {
    const arr = Array.isArray(settings?.tidy?.regexFoldedSections)
      ? settings.tidy.regexFoldedSections
      : [];
    return new Set(arr.filter(k => VALID_SECTION_KEYS.has(k)));
  }

  function updateTidyPatch(patch) {
    store?.update?.({ tidy: patch });
  }

  function toggleSectionFold(sectionKey) {
    if (!VALID_SECTION_KEYS.has(sectionKey)) return;
    const folded = getFoldedSet(store?.get?.());
    if (folded.has(sectionKey)) folded.delete(sectionKey);
    else folded.add(sectionKey);
    updateTidyPatch({ regexFoldedSections: [...folded] });
    syncNow();
  }

  function toggleFoldAllSections(doc) {
    const extCollapser = hasExternalRegexCollapser(doc);
    const activeKeys = REGEX_SECTION_SPECS.filter(spec => {
      if (spec.key === 'global' && extCollapser) return false;
      return Boolean(doc?.getElementById?.(spec.blockId));
    }).map(s => s.key);
    if (activeKeys.length === 0) return;
    const folded = getFoldedSet(store?.get?.());
    const allFolded = activeKeys.every(k => folded.has(k));
    updateTidyPatch({ regexFoldedSections: allFolded ? [] : activeKeys });
    syncNow();
  }

  function ensureToolbar(doc, drawerContent) {
    if (!drawerContent) return null;
    if (toolbarEl && toolbarEl.isConnected && toolbarEl.parentNode === drawerContent) {
      return toolbarEl;
    }
    const stale = drawerContent.querySelector?.('.stm-rx-toolbar');
    if (stale && stale !== toolbarEl) stale.remove?.();

    const bar = createEl(doc, 'div', 'stm-rx-toolbar');

    const searchWrap = createEl(doc, 'div', 'stm-el-search-wrap stm-rx-search-wrap');
    searchWrap.append(createIconNode(doc, 'search', 'stm-el-search-icon'));

    const input = createEl(doc, 'input', 'stm-el-search-input stm-rx-search-input');
    input.type = 'search';
    input.placeholder = '搜正则名称…';
    input.value = searchQuery;
    input.addEventListener('input', () => {
      searchQuery = String(input.value || '');
      if (searchClearBtn) searchClearBtn.hidden = !searchQuery;
      applyFiltersAndUI(doc);
    });

    const clearBtn = createEl(doc, 'button', 'stm-rx-search-clear');
    clearBtn.type = 'button';
    clearBtn.title = '清空搜索';
    clearBtn.setAttribute('aria-label', '清空搜索');
    clearBtn.innerHTML = svgMarkup('close');
    clearBtn.hidden = !searchQuery;
    clearBtn.addEventListener('click', () => {
      searchQuery = '';
      input.value = '';
      clearBtn.hidden = true;
      applyFiltersAndUI(doc);
      input.focus?.();
    });
    searchWrap.append(input, clearBtn);

    const onlyBtn = createEl(doc, 'button', 'stm-rx-tool-btn stm-rx-enabled-only-btn', '仅看已开');
    onlyBtn.type = 'button';
    onlyBtn.addEventListener('click', () => {
      enabledOnly = !enabledOnly;
      applyFiltersAndUI(doc);
    });

    const foldBtn = createEl(doc, 'button', 'stm-rx-tool-btn stm-rx-fold-all-btn', '全收');
    foldBtn.type = 'button';
    foldBtn.addEventListener('click', () => {
      toggleFoldAllSections(doc);
    });

    bar.append(searchWrap, onlyBtn, foldBtn);

    const anchor =
      doc.getElementById?.('regex_presets_block') ||
      doc.getElementById?.('global_scripts_block') ||
      null;
    if (anchor && anchor.parentNode === drawerContent) {
      drawerContent.insertBefore(bar, anchor);
    } else {
      drawerContent.append(bar);
    }

    toolbarEl = bar;
    searchInputEl = input;
    searchClearBtn = clearBtn;
    enabledOnlyBtn = onlyBtn;
    foldAllBtn = foldBtn;
    return bar;
  }

  function findSectionHeaderRow(blockEl) {
    if (!blockEl) return null;
    const kids = blockEl.children ? [...blockEl.children] : [];
    for (const child of kids) {
      if (child?.classList?.contains?.('stm-rx-group-tray')) continue;
      if (child?.classList?.contains?.('stm-rx-empty-note')) continue;
      if (String(child?.tagName || '').toUpperCase() === 'DIV') {
        if (child.querySelector?.('strong')) return child;
      }
    }
    return kids[0] || null;
  }

  function enhanceSectionHeader(doc, spec, blockEl, skipFold) {
    if (!blockEl) return;
    const headRow = findSectionHeaderRow(blockEl);
    if (!headRow) return;

    if (blockEl.dataset) {
      blockEl.dataset.stmRxSection = spec.key;
    }

    if (skipFold) {
      if (blockEl.dataset) {
        delete blockEl.dataset.stmRxFolded;
        delete blockEl.dataset.stmRxForceOpen;
      }
      if (headRow.dataset) delete headRow.dataset.stmRxHead;
      headRow.querySelector?.('.stm-rx-caret')?.remove?.();
      const oldHandler = boundHeaderHandlers.get(headRow);
      if (oldHandler) {
        headRow.removeEventListener?.('click', oldHandler);
        boundHeaderHandlers.delete(headRow);
      }
      return;
    }

    if (headRow.dataset) {
      headRow.dataset.stmRxHead = '1';
    }

    if (!headRow.querySelector?.('.stm-rx-caret')) {
      const caret = createEl(doc, 'span', 'stm-rx-caret');
      caret.setAttribute?.('aria-hidden', 'true');
      caret.innerHTML = svgMarkup('chevron');
      if (typeof headRow.prepend === 'function') {
        headRow.prepend(caret);
      } else {
        headRow.insertBefore(caret, headRow.firstChild || null);
      }
    }

    if (!headRow.querySelector?.('.stm-rx-count')) {
      const badge = createEl(doc, 'span', 'stm-rx-count');
      const strongEl = headRow.querySelector?.('strong');
      if (strongEl && strongEl.parentNode === headRow) {
        strongEl.after ? strongEl.after(badge) : headRow.insertBefore(badge, strongEl.nextSibling || null);
      } else {
        headRow.append(badge);
      }
    }

    if (!boundHeaderHandlers.has(headRow)) {
      const handler = evt => {
        if (isInteractiveTarget(evt?.target, headRow)) return;
        toggleSectionFold(spec.key);
      };
      headRow.addEventListener?.('click', handler);
      boundHeaderHandlers.set(headRow, handler);
    }
  }

  function batchToggleGroupScripts(doc, group, targetEnabled) {
    const listEl = doc?.getElementById?.('saved_regex_scripts');
    const scripts = readDomRegexList(listEl);
    const memberSet = new Set(group?.members || []);
    const targetScripts = scripts.filter(s => s.id && memberSet.has(s.id));
    if (targetScripts.length === 0) {
      notify?.(`「${group?.name || '该分类'}」暂未分配全局正则`, 'info');
      return;
    }

    const desiredMap = new Map();
    for (const s of targetScripts) {
      desiredMap.set(s.id, Boolean(targetEnabled));
    }

    const res = applyGlobalRegexStates(desiredMap, {
      getContext,
      doc,
      reloadChat: true,
    });

    if (res.reason === 'no_regex_list') {
      // 兜底：若宿主未暴露 extensionSettings.regex，则同步 DOM 勾选框
      let touched = 0;
      for (const s of targetScripts) {
        const wantDisabled = !targetEnabled;
        if (s.checkboxEl && Boolean(s.checkboxEl.checked) !== wantDisabled) {
          s.checkboxEl.checked = wantDisabled;
          touched += 1;
        }
      }
      if (touched > 0) {
        notify?.(
          `已${targetEnabled ? '启用' : '关闭'}「${group.name}」组内 ${touched} 条正则`,
          'success',
        );
      } else {
        notify?.(
          `「${group.name}」组内正则已全部${targetEnabled ? '启用' : '关闭'}`,
          'info',
        );
      }
      applyFiltersAndUI(doc);
      return;
    }

    const changedCount = targetEnabled ? res.enabledNames.length : res.disabledNames.length;
    if (changedCount > 0) {
      notify?.(
        `已${targetEnabled ? '启用' : '关闭'}「${group.name}」组内 ${changedCount} 条全局正则`,
        'success',
      );
    } else {
      notify?.(
        `「${group.name}」组内正则已全部${targetEnabled ? '启用' : '关闭'}`,
        'info',
      );
    }
    applyFiltersAndUI(doc);
  }

  function renderGlobalGroupTray(doc, globalBlock, globalScripts, { force = false } = {}) {
    if (!globalBlock) return;
    const listEl = doc.getElementById?.('saved_regex_scripts');
    if (!listEl) return;

    const settings = store?.get?.() || {};
    const state = resolveRegexGroupsState(settings.tidy?.regexGroups, globalScripts);
    const { groups, uncategorized } = state;

    // 列表为空且未建过分类时保持原生极简，不额外占位
    if (globalScripts.length === 0 && groups.length === 0 && !managerOpen) {
      if (groupTrayEl) {
        groupTrayEl.remove?.();
        groupTrayEl = null;
      }
      return;
    }

    if (!groupTrayEl || !groupTrayEl.isConnected || groupTrayEl.parentNode !== globalBlock) {
      const stale = globalBlock.querySelector?.('.stm-rx-group-tray');
      if (stale && stale !== groupTrayEl) stale.remove?.();
      groupTrayEl = createEl(doc, 'div', 'stm-rx-group-tray');
      globalBlock.insertBefore(groupTrayEl, listEl);
    }

    // 校验当前筛选组是否还存在
    if (
      activeGroupFilter !== 'all' &&
      activeGroupFilter !== '__uncategorized__' &&
      !groups.some(g => g.id === activeGroupFilter)
    ) {
      activeGroupFilter = 'all';
    }
    if (assignGroupId && !groups.some(g => g.id === assignGroupId)) {
      assignGroupId = '';
    }
    if (renamingGroupId && !groups.some(g => g.id === renamingGroupId)) {
      renamingGroupId = '';
    }
    if (confirmDeleteGroupId && !groups.some(g => g.id === confirmDeleteGroupId)) {
      confirmDeleteGroupId = '';
    }

    // 避免中文输入法在分组新建/改名/分配搜索输入框内失焦：仅在后台同步时避让，显式交互操作则正常重绘
    const activeEl = doc.activeElement;
    if (
      !force &&
      activeEl &&
      typeof groupTrayEl.contains === 'function' &&
      groupTrayEl.contains(activeEl) &&
      String(activeEl.tagName || '').toUpperCase() === 'INPUT'
    ) {
      return;
    }

    groupTrayEl.replaceChildren();

    // 1. 顶部胶囊行（无分组时仅展示克制的「+ 新建分类」单行）
    const pillsRow = createEl(doc, 'div', 'stm-rx-group-pills');
    if (groups.length === 0) {
      const addBtn = createEl(
        doc,
        'button',
        `stm-rx-pill stm-rx-pill-add${managerOpen ? ' is-active' : ''}`,
      );
      addBtn.type = 'button';
      addBtn.append(createIconNode(doc, 'folderplus', 'stm-rx-pill-icon'), createEl(doc, 'span', '', '新建分类'));
      addBtn.addEventListener('click', () => {
        managerOpen = !managerOpen;
        renderGlobalGroupTray(doc, globalBlock, readDomRegexList(listEl), { force: true });
      });
      pillsRow.append(
        addBtn,
        createEl(doc, 'span', 'stm-rx-quiet-hint', '按用途分组，可一键整组开关'),
      );
    } else {
      const makePill = (filterId, label, countText, extraClass = '') => {
        const btn = createEl(
          doc,
          'button',
          `stm-rx-pill${activeGroupFilter === filterId ? ' is-active' : ''}${extraClass ? ` ${extraClass}` : ''}`,
        );
        btn.type = 'button';
        btn.dataset.rxFilter = filterId;
        btn.append(createEl(doc, 'span', 'stm-rx-pill-label', label));
        if (countText) {
          btn.append(createEl(doc, 'span', 'stm-rx-pill-num', countText));
        }
        btn.addEventListener('click', () => {
          activeGroupFilter = filterId;
          if (filterId === 'all' || filterId === '__uncategorized__') {
            assignGroupId = '';
          } else if (assignGroupId && assignGroupId !== filterId) {
            assignGroupId = filterId;
          }
          applyFiltersAndUI(doc);
        });
        return btn;
      };

      const totalEnabled = globalScripts.filter(s => s.enabled).length;
      pillsRow.append(makePill('all', '全部', `${totalEnabled}/${globalScripts.length}`));

      for (const grp of groups) {
        pillsRow.append(makePill(grp.id, grp.name, `${grp.enabledCount}/${grp.totalCount}`));
      }

      if (uncategorized.length > 0) {
        const uncEnabled = uncategorized.filter(s => s.enabled).length;
        pillsRow.append(
          makePill('__uncategorized__', '未分组', `${uncEnabled}/${uncategorized.length}`),
        );
      }

      const mgrBtn = createEl(
        doc,
        'button',
        `stm-rx-pill stm-rx-pill-mgr${managerOpen ? ' is-active' : ''}`,
      );
      mgrBtn.type = 'button';
      mgrBtn.append(createIconNode(doc, 'folder', 'stm-rx-pill-icon'), createEl(doc, 'span', '', '管理分组'));
      mgrBtn.addEventListener('click', () => {
        managerOpen = !managerOpen;
        if (!managerOpen) {
          renamingGroupId = '';
          confirmDeleteGroupId = '';
        }
        renderGlobalGroupTray(doc, globalBlock, readDomRegexList(listEl), { force: true });
      });
      pillsRow.append(mgrBtn);
    }
    groupTrayEl.append(pillsRow);

    // 2. 选中某个自定义分类时，亮出「本组全开 / 本组全关 / 分配正则」快捷条
    const activeGroup =
      activeGroupFilter !== 'all' && activeGroupFilter !== '__uncategorized__'
        ? groups.find(g => g.id === activeGroupFilter) || null
        : null;

    if (activeGroup) {
      const actionBar = createEl(doc, 'div', 'stm-rx-group-actions');
      actionBar.append(
        createEl(
          doc,
          'span',
          'stm-rx-group-stat',
          `${activeGroup.name} · 已开 ${activeGroup.enabledCount}/${activeGroup.totalCount}`,
        ),
      );

      const btnRow = createEl(doc, 'div', 'stm-rx-group-btns');
      const enableAllBtn = createEl(doc, 'button', 'stm-rx-act-btn stm-rx-group-enable-all', '本组全开');
      enableAllBtn.type = 'button';
      enableAllBtn.disabled = activeGroup.totalCount === 0;
      enableAllBtn.addEventListener('click', () => {
        batchToggleGroupScripts(doc, activeGroup, true);
      });

      const disableAllBtn = createEl(doc, 'button', 'stm-rx-act-btn stm-rx-group-disable-all', '本组全关');
      disableAllBtn.type = 'button';
      disableAllBtn.disabled = activeGroup.totalCount === 0;
      disableAllBtn.addEventListener('click', () => {
        batchToggleGroupScripts(doc, activeGroup, false);
      });

      const assignBtn = createEl(
        doc,
        'button',
        `stm-rx-act-btn stm-rx-group-assign-btn${assignGroupId === activeGroup.id ? ' is-active' : ''}`,
        assignGroupId === activeGroup.id ? '收起分配' : '分配正则',
      );
      assignBtn.type = 'button';
      assignBtn.addEventListener('click', () => {
        assignGroupId = assignGroupId === activeGroup.id ? '' : activeGroup.id;
        assignSearch = '';
        renderGlobalGroupTray(doc, globalBlock, readDomRegexList(listEl), { force: true });
      });

      btnRow.append(enableAllBtn, disableAllBtn, assignBtn);
      actionBar.append(btnRow);
      groupTrayEl.append(actionBar);
    }

    // 3. 内联「分配正则」多选勾选抽屉
    const assignTarget = assignGroupId ? groups.find(g => g.id === assignGroupId) || null : null;
    if (assignTarget) {
      const assignBox = createEl(doc, 'div', 'stm-rx-assign-box');
      const head = createEl(doc, 'div', 'stm-rx-assign-head');
      head.append(
        createEl(
          doc,
          'span',
          'stm-rx-assign-title',
          `勾选归入「${assignTarget.name}」的全局正则（已选 ${assignTarget.totalCount}）`,
        ),
      );
      const doneBtn = createEl(doc, 'button', 'stm-rx-act-btn', '完成');
      doneBtn.type = 'button';
      doneBtn.addEventListener('click', () => {
        assignGroupId = '';
        assignSearch = '';
        renderGlobalGroupTray(doc, globalBlock, readDomRegexList(listEl), { force: true });
      });
      head.append(doneBtn);
      assignBox.append(head);

      const listWrap = createEl(doc, 'div', 'stm-rx-assign-list');
      const renderAssignItems = () => {
        listWrap.replaceChildren();
        const q = assignSearch.trim().toLowerCase();
        const curGroups = normalizeRegexGroupsList(store?.get?.()?.tidy?.regexGroups);
        const curTarget = curGroups.find(g => g.id === assignTarget.id);
        const curMembers = new Set(curTarget?.members || []);
        const filtered = globalScripts.filter(s => !q || s.name.toLowerCase().includes(q));
        if (filtered.length === 0) {
          listWrap.append(createEl(doc, 'div', 'stm-rx-empty-note', '没有匹配的全局正则'));
          return;
        }
        for (const s of filtered) {
          if (!s.id) continue;
          const checked = curMembers.has(s.id);
          const chip = createEl(
            doc,
            'button',
            `stm-rx-assign-chip${checked ? ' is-checked' : ''}`,
          );
          chip.type = 'button';
          chip.dataset.scriptId = s.id;
          const mark = createEl(doc, 'span', 'stm-rx-assign-mark');
          if (checked) mark.innerHTML = svgMarkup('check');
          chip.append(mark, createEl(doc, 'span', 'stm-rx-assign-name', s.name || s.id));
          chip.addEventListener('click', () => {
            const res = toggleRegexInGroup(store?.get?.()?.tidy?.regexGroups, assignTarget.id, s.id);
            if (res.ok) {
              updateTidyPatch({ regexGroups: res.groups });
              applyFiltersAndUI(doc, { forceTray: true });
            }
          });
          listWrap.append(chip);
        }
      };

      if (globalScripts.length > 8) {
        const filterInput = createEl(doc, 'input', 'stm-el-search-input stm-rx-assign-search');
        filterInput.type = 'search';
        filterInput.placeholder = '筛选要勾选的全局正则…';
        filterInput.value = assignSearch;
        filterInput.addEventListener('input', () => {
          assignSearch = String(filterInput.value || '');
          renderAssignItems();
        });
        assignBox.append(filterInput);
      }

      renderAssignItems();
      assignBox.append(listWrap);
      groupTrayEl.append(assignBox);
    }

    // 4. 内联「管理分组」（新建 / 分配 / 改名 / 安全删除）
    if (managerOpen) {
      const mgrBox = createEl(doc, 'div', 'stm-rx-mgr-box');
      const createRow = createEl(doc, 'div', 'stm-rx-mgr-create');
      const nameInput = createEl(doc, 'input', 'stm-el-search-input stm-rx-mgr-input');
      nameInput.type = 'text';
      nameInput.placeholder = '输入分类名（如：美化配套 / 去思考 / 状态栏）';
      nameInput.maxLength = 24;

      const doCreate = () => {
        const res = createRegexGroup(store?.get?.()?.tidy?.regexGroups, nameInput.value);
        if (!res.ok) {
          notify?.(
            res.reason === 'duplicate'
              ? '已有同名正则分类'
              : res.reason === 'limit'
                ? '最多支持 40 个正则分类'
                : '请先输入分类名称',
            'warning',
          );
          return;
        }
        nameInput.blur?.();
        updateTidyPatch({ regexGroups: res.groups });
        activeGroupFilter = res.group.id;
        assignGroupId = res.group.id;
        managerOpen = false;
        notify?.(`已新建分类「${res.group.name}」，请勾选归入该类的全局正则`, 'success');
        applyFiltersAndUI(doc, { forceTray: true });
      };

      nameInput.addEventListener('keydown', evt => {
        if (evt.key === 'Enter') {
          evt.preventDefault();
          doCreate();
        }
      });

      const createBtn = createEl(doc, 'button', 'stm-rx-act-btn is-primary stm-rx-mgr-create-btn', '创建');
      createBtn.type = 'button';
      createBtn.addEventListener('click', doCreate);
      createRow.append(nameInput, createBtn);
      mgrBox.append(createRow);

      if (groups.length > 0) {
        const listElMgr = createEl(doc, 'div', 'stm-rx-mgr-list');
        for (const grp of groups) {
          const row = createEl(doc, 'div', 'stm-rx-mgr-row');
          if (renamingGroupId === grp.id) {
            const renameInput = createEl(doc, 'input', 'stm-el-search-input stm-rx-mgr-input');
            renameInput.type = 'text';
            renameInput.value = grp.name;
            renameInput.maxLength = 24;
            const saveRename = () => {
              const res = renameRegexGroup(store?.get?.()?.tidy?.regexGroups, grp.id, renameInput.value);
              if (!res.ok) {
                notify?.(res.reason === 'duplicate' ? '已有同名分类' : '请输入有效分类名', 'warning');
                return;
              }
              renameInput.blur?.();
              renamingGroupId = '';
              updateTidyPatch({ regexGroups: res.groups });
              applyFiltersAndUI(doc, { forceTray: true });
            };
            renameInput.addEventListener('keydown', evt => {
              if (evt.key === 'Enter') {
                evt.preventDefault();
                saveRename();
              } else if (evt.key === 'Escape') {
                renameInput.blur?.();
                renamingGroupId = '';
                renderGlobalGroupTray(doc, globalBlock, readDomRegexList(listEl), { force: true });
              }
            });
            const okBtn = createEl(doc, 'button', 'stm-rx-act-btn is-primary', '保存');
            okBtn.type = 'button';
            okBtn.addEventListener('click', saveRename);
            const cancelBtn = createEl(doc, 'button', 'stm-rx-act-btn', '取消');
            cancelBtn.type = 'button';
            cancelBtn.addEventListener('click', () => {
              renamingGroupId = '';
              renderGlobalGroupTray(doc, globalBlock, readDomRegexList(listEl), { force: true });
            });
            row.append(renameInput, okBtn, cancelBtn);
          } else {
            row.append(
              createEl(doc, 'span', 'stm-rx-mgr-name', `${grp.name}（${grp.totalCount} 条）`),
            );
            const ops = createEl(doc, 'div', 'stm-rx-mgr-ops');
            const pickBtn = createEl(doc, 'button', 'stm-rx-act-btn', '分配');
            pickBtn.type = 'button';
            pickBtn.addEventListener('click', () => {
              activeGroupFilter = grp.id;
              assignGroupId = grp.id;
              managerOpen = false;
              applyFiltersAndUI(doc);
            });
            const renBtn = createEl(doc, 'button', 'stm-rx-act-btn', '改名');
            renBtn.type = 'button';
            renBtn.addEventListener('click', () => {
              renamingGroupId = grp.id;
              confirmDeleteGroupId = '';
              renderGlobalGroupTray(doc, globalBlock, readDomRegexList(listEl), { force: true });
            });
            const delBtn = createEl(
              doc,
              'button',
              `stm-rx-act-btn is-danger${confirmDeleteGroupId === grp.id ? ' is-confirm' : ''}`,
              confirmDeleteGroupId === grp.id ? '确认删类' : '删除',
            );
            delBtn.type = 'button';
            delBtn.addEventListener('click', () => {
              if (confirmDeleteGroupId !== grp.id) {
                confirmDeleteGroupId = grp.id;
                renderGlobalGroupTray(doc, globalBlock, readDomRegexList(listEl), { force: true });
                return;
              }
              const res = deleteRegexGroup(store?.get?.()?.tidy?.regexGroups, grp.id);
              confirmDeleteGroupId = '';
              if (activeGroupFilter === grp.id) activeGroupFilter = 'all';
              if (assignGroupId === grp.id) assignGroupId = '';
              updateTidyPatch({ regexGroups: res.groups });
              notify?.(`已删除分类「${grp.name}」（正则条目本身不受影响）`, 'info');
              applyFiltersAndUI(doc);
            });
            ops.append(pickBtn, renBtn, delBtn);
            row.append(ops);
          }
          listElMgr.append(row);
        }
        mgrBox.append(listElMgr);
      }

      groupTrayEl.append(mgrBox);
    }
  }

  function syncSectionEmptyNote(doc, blockEl, listEl, text) {
    if (!blockEl) return;
    let noteEl = emptyNoteMap.get(blockEl) || blockEl.querySelector?.('.stm-rx-empty-note') || null;
    if (!text) {
      if (noteEl) {
        noteEl.remove?.();
        emptyNoteMap.delete(blockEl);
      }
      return;
    }
    if (!noteEl) {
      noteEl = createEl(doc, 'div', 'stm-rx-empty-note');
      emptyNoteMap.set(blockEl, noteEl);
    }
    noteEl.textContent = text;
    if (noteEl.parentNode !== blockEl) {
      if (listEl && listEl.parentNode === blockEl) {
        blockEl.insertBefore(noteEl, listEl);
      } else {
        blockEl.append(noteEl);
      }
    }
  }

  function applyFiltersAndUI(doc, { forceTray = false } = {}) {
    if (!doc) return;
    const settings = store?.get?.() || {};
    const foldedSet = getFoldedSet(settings);
    const extCollapser = hasExternalRegexCollapser(doc);
    const q = searchQuery.trim().toLowerCase();
    const isFiltering = Boolean(q || enabledOnly);

    if (enabledOnlyBtn) {
      enabledOnlyBtn.classList.toggle('is-active', enabledOnly);
    }

    const activeFoldKeys = [];
    for (const spec of REGEX_SECTION_SPECS) {
      const blockEl = doc.getElementById?.(spec.blockId);
      if (!blockEl) continue;
      const skipFold = spec.key === 'global' && extCollapser;
      enhanceSectionHeader(doc, spec, blockEl, skipFold);
      if (!skipFold) activeFoldKeys.push(spec.key);

      if (spec.isPresetSelect) {
        const sel = doc.getElementById?.('regex_presets');
        const count = sel?.options ? Math.max(0, sel.options.length - 1) : 0;
        const badge = blockEl.querySelector?.('.stm-rx-count');
        if (badge) badge.textContent = count > 0 ? `${count} 套` : '';
        if (blockEl.dataset && !skipFold) {
          blockEl.dataset.stmRxFolded = foldedSet.has(spec.key) ? '1' : '0';
          delete blockEl.dataset.stmRxForceOpen;
        }
        continue;
      }

      const listEl = doc.getElementById?.(spec.listId);
      const scripts = readDomRegexList(listEl);
      const enabledCount = scripts.filter(s => s.enabled).length;
      const scopeMasterToggleId =
        spec.key === 'scoped'
          ? 'regex_scoped_toggle'
          : spec.key === 'preset'
            ? 'regex_preset_toggle'
            : '';
      const scopeMasterToggleEl = scopeMasterToggleId
        ? doc.getElementById?.(scopeMasterToggleId)
        : null;
      const sectionAllowed = scopeMasterToggleEl ? Boolean(scopeMasterToggleEl.checked) : true;

      let groupMemberSet = null;
      let uncategorizedSet = null;
      let activeGroupName = '';

      if (spec.key === 'global') {
        if (hasExternalGlobalRegexGrouper(doc)) {
          if (groupTrayEl) {
            groupTrayEl.remove?.();
            groupTrayEl = null;
          }
          activeGroupFilter = 'all';
        } else {
          renderGlobalGroupTray(doc, blockEl, scripts, { force: forceTray });
          const groupsState = resolveRegexGroupsState(settings.tidy?.regexGroups, scripts);
          if (activeGroupFilter === '__uncategorized__') {
            uncategorizedSet = new Set(groupsState.uncategorized.map(s => s.id));
          } else if (activeGroupFilter !== 'all') {
            const grp = groupsState.groups.find(g => g.id === activeGroupFilter);
            if (grp) {
              groupMemberSet = new Set(grp.members);
              activeGroupName = grp.name;
            }
          }
        }
      }

      let visibleCount = 0;
      for (const item of scripts) {
        let match = true;
        if (q && !item.name.toLowerCase().includes(q)) match = false;
        if (match && enabledOnly && (!sectionAllowed || !item.enabled)) match = false;
        if (match && groupMemberSet && !groupMemberSet.has(item.id)) match = false;
        if (match && uncategorizedSet && !uncategorizedSet.has(item.id)) match = false;

        if (item.rowEl?.dataset) {
          if (match) {
            delete item.rowEl.dataset.stmRxHidden;
          } else {
            item.rowEl.dataset.stmRxHidden = '1';
          }
        }
        if (match) visibleCount += 1;
      }

      const badge = blockEl.querySelector?.('.stm-rx-count');
      if (badge) {
        const isPausedWithScripts = !sectionAllowed && scripts.length > 0;
        badge.textContent = isPausedWithScripts
          ? `总关 · 0/${scripts.length}`
          : `${enabledCount}/${scripts.length}`;
        badge.classList?.toggle?.('is-scope-off', isPausedWithScripts);
        badge.title = isPausedWithScripts
          ? '该分区整组总开关未开启，组内单条虽勾选但暂不生效'
          : '';
      }

      if (blockEl.dataset && !skipFold) {
        const isFolded = foldedSet.has(spec.key);
        blockEl.dataset.stmRxFolded = isFolded ? '1' : '0';
        const forceOpen = Boolean(isFolded && isFiltering && visibleCount > 0);
        if (forceOpen) {
          blockEl.dataset.stmRxForceOpen = '1';
        } else {
          delete blockEl.dataset.stmRxForceOpen;
        }
      }

      const headRow = findSectionHeaderRow(blockEl);
      if (headRow && !skipFold) {
        const effectiveOpen =
          blockEl.dataset?.stmRxFolded !== '1' || blockEl.dataset?.stmRxForceOpen === '1';
        headRow.setAttribute?.('aria-expanded', effectiveOpen ? 'true' : 'false');
      }

      // 空筛选提示
      let emptyMsg = '';
      if (scripts.length > 0 && visibleCount === 0) {
        if (activeGroupName && !isFiltering) {
          emptyMsg = `「${activeGroupName}」暂未分配全局正则，点上方「分配正则」即可勾选`;
        } else if (q) {
          emptyMsg = `该分区没有包含「${searchQuery.trim()}」的正则`;
        } else if (enabledOnly && !sectionAllowed) {
          emptyMsg = '该分区整组总开关未开启，组内正则当前均未生效';
        } else if (enabledOnly) {
          emptyMsg = '该分区当前暂无已启用的正则';
        } else if (activeGroupFilter === '__uncategorized__') {
          emptyMsg = '所有全局正则都已归类完成';
        }
      }
      syncSectionEmptyNote(doc, blockEl, listEl, emptyMsg);
    }

    if (foldAllBtn && activeFoldKeys.length > 0) {
      const allFolded = activeFoldKeys.every(k => foldedSet.has(k));
      foldAllBtn.textContent = allFolded ? '全展' : '全收';
    }
  }

  function attachObservers(doc, regexContainer) {
    if (typeof root?.MutationObserver !== 'function') return;

    const rmDrawer = doc?.getElementById?.('rm_extensions_block') || null;
    if (rmDrawer && rmDrawer !== observedDrawerEl) {
      drawerObserver?.disconnect();
      drawerObserver = new root.MutationObserver(() => {
        if (rmDrawer.classList?.contains?.('openDrawer')) {
          scheduleSync();
        }
      });
      drawerObserver.observe(rmDrawer, { attributes: true, attributeFilter: ['class'] });
      observedDrawerEl = rmDrawer;
    }

    const extSettings = doc?.getElementById?.('extensions_settings') || null;
    if (extSettings && extSettings !== observedExtSettingsEl) {
      extSettingsObserver?.disconnect();
      extSettingsObserver = new root.MutationObserver(() => {
        if (!isInternalMutating) scheduleSync();
      });
      extSettingsObserver.observe(extSettings, { childList: true, subtree: false });
      observedExtSettingsEl = extSettings;
    }

    if (!regexContainer) return;

    if (regexContainer !== boundRegexContainer) {
      if (boundRegexContainer && containerInputHandler) {
        boundRegexContainer.removeEventListener?.('input', containerInputHandler, true);
        boundRegexContainer.removeEventListener?.('change', containerInputHandler, true);
      }
      containerInputHandler = evt => {
        const target = evt?.target;
        if (!target) return;
        if (
          target.classList?.contains?.('disable_regex') ||
          target.id === 'regex_presets' ||
          target.id === 'regex_preset_toggle' ||
          target.id === 'regex_scoped_toggle'
        ) {
          scheduleSync();
        }
      };
      regexContainer.addEventListener?.('input', containerInputHandler, true);
      regexContainer.addEventListener?.('change', containerInputHandler, true);
      boundRegexContainer = regexContainer;
    }

    if (!listObserver) {
      listObserver = new root.MutationObserver(() => {
        if (!isInternalMutating) scheduleSync();
      });
    }
    for (const spec of REGEX_SECTION_SPECS) {
      if (!spec.listId) continue;
      const listEl = doc.getElementById?.(spec.listId);
      if (listEl && !observedLists.has(listEl)) {
        listObserver.observe(listEl, { childList: true, subtree: false });
        observedLists.add(listEl);
      }
    }
  }

  function restoreAll(doc) {
    isInternalMutating = true;
    try {
      toolbarEl?.remove?.();
      toolbarEl = null;
      searchInputEl = null;
      searchClearBtn = null;
      enabledOnlyBtn = null;
      foldAllBtn = null;

      groupTrayEl?.remove?.();
      groupTrayEl = null;

      for (const note of emptyNoteMap.values()) {
        note?.remove?.();
      }
      emptyNoteMap.clear();

      for (const [headRow, handler] of boundHeaderHandlers.entries()) {
        headRow?.removeEventListener?.('click', handler);
        if (headRow?.dataset) delete headRow.dataset.stmRxHead;
        headRow?.removeAttribute?.('aria-expanded');
        headRow?.querySelector?.('.stm-rx-caret')?.remove?.();
        headRow?.querySelector?.('.stm-rx-count')?.remove?.();
      }
      boundHeaderHandlers.clear();

      if (boundRegexContainer && containerInputHandler) {
        boundRegexContainer.removeEventListener?.('input', containerInputHandler, true);
        boundRegexContainer.removeEventListener?.('change', containerInputHandler, true);
      }
      boundRegexContainer = null;
      containerInputHandler = null;

      for (const spec of REGEX_SECTION_SPECS) {
        const blockEl = doc?.getElementById?.(spec.blockId);
        if (blockEl?.dataset) {
          delete blockEl.dataset.stmRxSection;
          delete blockEl.dataset.stmRxFolded;
          delete blockEl.dataset.stmRxForceOpen;
        }
        if (spec.listId) {
          const listEl = doc?.getElementById?.(spec.listId);
          if (listEl && typeof listEl.querySelectorAll === 'function') {
            for (const row of listEl.querySelectorAll('.regex-script-label')) {
              if (row?.dataset) delete row.dataset.stmRxHidden;
            }
          }
        }
      }
    } finally {
      isInternalMutating = false;
    }
  }

  function syncNow() {
    const doc = root?.document;
    if (!doc) return;
    const settings = store?.get?.() || {};
    const active = Boolean(
      settings.shellEnabled &&
        settings.tidy?.enabled !== false &&
        settings.tidy?.organizeRegex !== false,
    );

    if (!active) {
      restoreAll(doc);
      return;
    }

    const regexContainer = doc.getElementById?.('regex_container') || null;
    attachObservers(doc, regexContainer);
    if (!regexContainer) return;

    const drawerContent =
      regexContainer.querySelector?.('.regex_settings > .inline-drawer > .inline-drawer-content') ||
      regexContainer.querySelector?.('.inline-drawer-content') ||
      null;
    if (!drawerContent) return;

    isInternalMutating = true;
    try {
      ensureToolbar(doc, drawerContent);
      applyFiltersAndUI(doc);
    } finally {
      isInternalMutating = false;
    }
  }

  function destroy() {
    if (syncRaf) {
      if (typeof root?.cancelAnimationFrame === 'function') {
        root.cancelAnimationFrame(syncRaf);
      } else {
        clearTimeout(syncRaf);
      }
      syncRaf = 0;
    }
    listObserver?.disconnect();
    drawerObserver?.disconnect();
    extSettingsObserver?.disconnect();
    listObserver = null;
    drawerObserver = null;
    extSettingsObserver = null;
    observedLists = new Set();
    observedDrawerEl = null;
    observedExtSettingsEl = null;
    restoreAll(root?.document);
  }

  return {
    sync: syncNow,
    schedule: scheduleSync,
    destroy,
  };
}
