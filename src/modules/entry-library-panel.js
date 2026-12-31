/**
 * SillyTavern 伴侣 (st-mate) · 通用「条目库」轻量内嵌面板
 * 遵循「绝不铺满屏、即用即收」交互原则：
 * 1. 左右两列清晰切换「预设条目 | 世界书条目」，每条下方用小字展示原预设名/世界书名（无冗余前缀）；
 * 2. 支持单条一键「塞进预设 / 塞进本书」、可选多选批量塞入与最近一次一键撤销；
 * 3. 支持原位展开预览/修改/删除、手写新建条目，以及 JSON 导出备份与导入分享。
 */

import { saveExportBlob } from '../core/file-saver.js?v=1.1.40';
import { createIconNode } from '../core/icons.js?v=1.0.8';
import { toastMessage } from '../shell/host-actions.js?v=1.0.8';
import {
  buildEntryLibraryExportPayload,
  deleteEntryLibraryItem,
  deleteEntryLibraryItemsBatch,
  formatLibraryItemMeta,
  importEntryLibraryPayload,
  readEntryLibraryItems,
  updateEntryLibraryItem,
  upsertEntryLibraryItem,
} from './entry-library-backend.js?v=1.1.52';

export function createEntryLibraryPanel({
  doc = globalThis.document,
  store,
  targetMode = 'preset', // 'preset' | 'world'
  getTargetLabel = () => (targetMode === 'world' ? '当前世界书' : '当前预设'),
  canInsert = () => true,
  cannotInsertReason = () => (targetMode === 'world' ? '请先打开或新建一本世界书' : '当前未加载预设'),
  onInsertItems = () => ({ ok: false }),
  onUndoLastInsert = null,
}) {
  let activeKind = targetMode === 'world' ? 'world' : 'preset';
  let searchQuery = '';
  let expandedItemId = '';
  let confirmDeleteId = '';
  let createOpen = false;
  let createTitle = '';
  let createContent = '';
  let createSource = '';
  let batchMode = false;
  let confirmBatchDelete = false;
  const selectedIds = new Set();
  let lastUndoInfo = null; // { summary, token }
  let activeHostEl = null;

  const el = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function renderInto(hostEl) {
    if (!hostEl) return;
    activeHostEl = hostEl;
    const prevList = hostEl.querySelector?.('.stm-el-list');
    const savedScroll = prevList ? prevList.scrollTop : 0;
    hostEl.replaceChildren();

    const allItems = readEntryLibraryItems(store);
    const presetItems = allItems.filter(it => it.kind !== 'world');
    const worldItems = allItems.filter(it => it.kind === 'world');

    const root = el('div', 'stm-el-panel');

    // 1. 左右两列清晰分栏：预设条目 | 世界书条目
    const kindTabs = el('div', 'stm-el-kind-tabs');
    for (const [kindKey, iconName, labelText] of [
      ['preset', 'sliders', `预设条目 (${presetItems.length})`],
      ['world', 'book', `世界书条目 (${worldItems.length})`],
    ]) {
      const btn = el(
        'button',
        `stm-el-kind-tab${activeKind === kindKey ? ' is-active' : ''}`,
      );
      btn.type = 'button';
      btn.append(createIconNode(doc, iconName, 'stm-inline-svg'), el('span', '', labelText));
      btn.addEventListener('click', () => {
        if (activeKind === kindKey) return;
        activeKind = kindKey;
        expandedItemId = '';
        confirmDeleteId = '';
        confirmBatchDelete = false;
        selectedIds.clear();
        renderInto(hostEl);
      });
      kindTabs.append(btn);
    }
    root.append(kindTabs);

    // 2. 紧凑工具条：搜索 + 新建 + 多选 + 导入/导出
    const toolsRow = el('div', 'stm-el-tools');
    const searchWrap = el('div', 'stm-el-search-wrap');
    searchWrap.append(createIconNode(doc, 'search', 'stm-el-search-icon'));
    const searchInput = el('input', 'stm-el-search-input');
    searchInput.type = 'text';
    searchInput.placeholder = activeKind === 'world' ? '搜世界书条目、正文或书名…' : '搜预设条目、正文或预设名…';
    searchInput.value = searchQuery;
    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value;
      renderListOnly();
    });
    searchWrap.append(searchInput);

    const newBtn = el('button', `stm-el-tool-btn${createOpen ? ' is-active' : ''}`);
    newBtn.type = 'button';
    newBtn.title = `手动新建一条${activeKind === 'world' ? '世界书' : '预设'}收藏条目`;
    newBtn.append(createIconNode(doc, 'plus', 'stm-inline-svg'), el('span', '', '新建'));
    newBtn.addEventListener('click', () => {
      createOpen = !createOpen;
      if (createOpen) {
        expandedItemId = '';
        confirmDeleteId = '';
      }
      renderInto(hostEl);
    });

    const batchBtn = el('button', `stm-el-tool-btn${batchMode ? ' is-active' : ''}`);
    batchBtn.type = 'button';
    batchBtn.title = batchMode ? '退出多选模式' : '勾选多条一次性批量塞入或批量删除';
    batchBtn.append(createIconNode(doc, 'check', 'stm-inline-svg'), el('span', '', batchMode ? '完成' : '多选'));
    batchBtn.addEventListener('click', () => {
      batchMode = !batchMode;
      confirmBatchDelete = false;
      selectedIds.clear();
      renderInto(hostEl);
    });

    const importBtn = el('button', 'stm-el-tool-btn stm-el-icon-btn');
    importBtn.type = 'button';
    importBtn.title = '从 JSON 文件导入条目库';
    importBtn.setAttribute('aria-label', '导入条目库');
    importBtn.append(createIconNode(doc, 'upload', 'stm-inline-svg'));
    importBtn.addEventListener('click', () => {
      const picker = doc.createElement('input');
      picker.type = 'file';
      picker.accept = '.json,application/json';
      picker.style.display = 'none';
      picker.addEventListener('change', async () => {
        const file = picker.files?.[0];
        picker.remove();
        if (!file) return;
        try {
          const text = await file.text();
          const res = importEntryLibraryPayload(store, text, { doc });
          if (!res.ok) {
            toastMessage('文件不是有效的条目库 JSON 格式', 'warning');
            return;
          }
          toastMessage(
            res.added > 0
              ? `已导入 ${res.added} 条收藏条目${res.skipped > 0 ? `（跳过 ${res.skipped} 条重复）` : ''}`
              : '未新增条目（均已存在）',
            res.added > 0 ? 'success' : 'info',
          );
          renderInto(hostEl);
        } catch (err) {
          toastMessage(err?.message || '读取条目库文件失败', 'error');
        }
      });
      doc.body?.append(picker);
      picker.click?.();
    });

    const exportBtn = el('button', 'stm-el-tool-btn stm-el-icon-btn');
    exportBtn.type = 'button';
    exportBtn.disabled = allItems.length === 0;
    exportBtn.title = '将全部条目库导出为 JSON 备份或分享';
    exportBtn.setAttribute('aria-label', '导出条目库');
    exportBtn.append(createIconNode(doc, 'download', 'stm-inline-svg'));
    exportBtn.addEventListener('click', async () => {
      if (allItems.length === 0) return;
      const payload = buildEntryLibraryExportPayload(allItems);
      const jsonText = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const stamp = new Date().toISOString().slice(0, 10);
      const res = await saveExportBlob(blob, `st-mate-条目库-${stamp}.json`, { doc });
      if (!res?.cancelled) {
        toastMessage(`已导出 ${allItems.length} 条收藏条目`, 'success');
      }
    });

    toolsRow.append(searchWrap, newBtn, batchBtn, importBtn, exportBtn);
    root.append(toolsRow);

    // 3. 可选内联新建微表单（保持轻巧，不弹全屏）
    if (createOpen) {
      const form = el('div', 'stm-el-create-box');
      const titleInput = el('input', 'stm-el-input');
      titleInput.type = 'text';
      titleInput.maxLength = 160;
      titleInput.placeholder = activeKind === 'world' ? '条目标题（如：防抢话与去机械腔）' : '条目标题（如：细腻文风润色）';
      titleInput.value = createTitle;
      titleInput.addEventListener('input', () => {
        createTitle = titleInput.value;
      });

      const srcInput = el('input', 'stm-el-input stm-el-input-sub');
      srcInput.type = 'text';
      srcInput.maxLength = 120;
      srcInput.placeholder = '出处备注（可选，如原预设名/世界书名）';
      srcInput.value = createSource;
      srcInput.addEventListener('input', () => {
        createSource = srcInput.value;
      });

      const contentArea = el('textarea', 'stm-el-textarea');
      contentArea.rows = 4;
      contentArea.placeholder = '粘贴或输入提示词 / 世界书条目正文…';
      contentArea.value = createContent;
      contentArea.addEventListener('input', () => {
        createContent = contentArea.value;
      });

      const formFoot = el('div', 'stm-el-create-foot');
      const cancelBtn = el('button', 'stm-el-tool-btn', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        createOpen = false;
        renderInto(hostEl);
      });
      const saveBtn = el('button', 'stm-el-insert-btn', `存入${activeKind === 'world' ? '世界书条目' : '预设条目'}`);
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', () => {
        if (!createTitle.trim() && !createContent.trim()) {
          toastMessage('请至少填写标题或正文', 'warning');
          return;
        }
        const res = upsertEntryLibraryItem(
          store,
          {
            kind: activeKind,
            title: createTitle.trim() || '未命名条目',
            content: createContent,
            sourceName: createSource.trim(),
          },
          { doc },
        );
        if (res.ok) {
          createOpen = false;
          createTitle = '';
          createContent = '';
          createSource = '';
          toastMessage('已存入条目库', 'success');
          renderInto(hostEl);
        }
      });
      formFoot.append(cancelBtn, saveBtn);
      form.append(titleInput, srcInput, contentArea, formFoot);
      root.append(form);
    }

    // 4. 最近一次一键撤销条
    if (lastUndoInfo && typeof onUndoLastInsert === 'function') {
      const undoBar = el('div', 'stm-el-undo-bar');
      undoBar.append(el('span', 'stm-el-undo-text', lastUndoInfo.summary));
      const undoBtn = el('button', 'stm-el-undo-btn');
      undoBtn.type = 'button';
      undoBtn.append(createIconNode(doc, 'undo', 'stm-inline-svg'), el('span', '', '撤销'));
      undoBtn.addEventListener('click', async () => {
        const info = lastUndoInfo;
        lastUndoInfo = null;
        await onUndoLastInsert(info.token);
        renderInto(activeHostEl || hostEl);
      });
      undoBar.append(undoBtn);
      root.append(undoBar);
    }

    // 5. 多选批量操作条
    const batchBarSlot = el('div', 'stm-el-batch-bar');
    batchBarSlot.hidden = !batchMode;
    root.append(batchBarSlot);

    // 6. 限高滚动列表（绝不铺满屏）
    const listWrap = el('div', 'stm-el-list');
    root.append(listWrap);

    const doInsert = async itemsToInsert => {
      if (!Array.isArray(itemsToInsert) || itemsToInsert.length === 0) return;
      if (!canInsert()) {
        toastMessage(cannotInsertReason(), 'warning');
        return;
      }
      const res = await onInsertItems(itemsToInsert);
      if (res?.ok) {
        const targetText = getTargetLabel();
        const summary =
          itemsToInsert.length === 1
            ? `已塞进${targetText}：${itemsToInsert[0].title}`
            : `已批量塞进${targetText}（共 ${itemsToInsert.length} 条）`;
        lastUndoInfo = res.undoToken !== undefined ? { summary, token: res.undoToken } : null;
        selectedIds.clear();
        if (batchMode) batchMode = false;
        renderInto(activeHostEl || hostEl);
      }
    };

    const renderBatchBar = visibleItems => {
      batchBarSlot.hidden = !batchMode;
      if (!batchMode) return;
      batchBarSlot.replaceChildren();
      const chosen = visibleItems.filter(it => selectedIds.has(it.id));
      if (chosen.length === 0 && confirmBatchDelete) {
        confirmBatchDelete = false;
      }
      const info = el('span', 'stm-el-batch-info', `已选 ${chosen.length} 条`);
      const actionsWrap = el('div', 'stm-el-batch-actions');
      const allBtn = el(
        'button',
        'stm-el-tool-btn',
        visibleItems.length > 0 && chosen.length === visibleItems.length ? '取消全选' : '全选',
      );
      allBtn.type = 'button';
      allBtn.addEventListener('click', () => {
        confirmBatchDelete = false;
        if (chosen.length === visibleItems.length) {
          for (const it of visibleItems) selectedIds.delete(it.id);
        } else {
          for (const it of visibleItems) selectedIds.add(it.id);
        }
        renderListOnly();
      });

      const delBtn = el(
        'button',
        `stm-el-tool-btn stm-el-batch-del-btn${confirmBatchDelete ? ' is-confirm' : ''}`,
        confirmBatchDelete ? `确认删除 (${chosen.length})` : `批量删除 (${chosen.length})`,
      );
      delBtn.type = 'button';
      delBtn.disabled = chosen.length === 0;
      delBtn.title = confirmBatchDelete
        ? `再次点击确认从条目库删除所选 ${chosen.length} 条`
        : '批量从条目库删除已勾选条目';
      delBtn.addEventListener('click', () => {
        if (chosen.length === 0) return;
        if (!confirmBatchDelete) {
          confirmBatchDelete = true;
          toastMessage(`再次点击「确认删除」即可批量移除所选 ${chosen.length} 条条目`, 'info');
          renderBatchBar(visibleItems);
          return;
        }
        const idsToRemove = chosen.map(it => it.id);
        const res = deleteEntryLibraryItemsBatch(store, idsToRemove, { doc });
        confirmBatchDelete = false;
        if (res.ok) {
          for (const id of idsToRemove) selectedIds.delete(id);
          if (expandedItemId && idsToRemove.includes(expandedItemId)) {
            expandedItemId = '';
          }
          if (confirmDeleteId && idsToRemove.includes(confirmDeleteId)) {
            confirmDeleteId = '';
          }
          toastMessage(`已从条目库批量删除 ${res.deletedCount} 条条目`, 'info');
          renderInto(activeHostEl || hostEl);
        }
      });

      const goBtn = el(
        'button',
        'stm-el-insert-btn',
        targetMode === 'world' ? `批量塞进本书 (${chosen.length})` : `批量塞进预设 (${chosen.length})`,
      );
      goBtn.type = 'button';
      goBtn.disabled = chosen.length === 0 || !canInsert();
      goBtn.addEventListener('click', () => {
        confirmBatchDelete = false;
        void doInsert(chosen);
      });
      actionsWrap.append(allBtn, delBtn, goBtn);
      batchBarSlot.append(info, actionsWrap);
    };

    const renderListOnly = () => {
      const keepTop = listWrap.scrollTop;
      listWrap.replaceChildren();
      const sourcePool = activeKind === 'world' ? worldItems : presetItems;
      const q = searchQuery.trim().toLowerCase();
      const filtered = q
        ? sourcePool.filter(
            it =>
              it.title.toLowerCase().includes(q) ||
              it.sourceName.toLowerCase().includes(q) ||
              it.content.toLowerCase().includes(q),
          )
        : sourcePool;

      renderBatchBar(filtered);

      if (filtered.length === 0) {
        const empty = el(
          'div',
          'stm-el-empty',
          q
            ? `未找到匹配「${searchQuery.trim()}」的收藏条目`
            : activeKind === 'world'
              ? '还没有收藏的世界书条目 · 点开任意世界书条目即可点「存进条目库」，也可直接点上方「新建」'
              : '还没有收藏的预设条目 · 点开任意预设条目即可点「存进条目库」，也可直接点上方「新建」',
        );
        listWrap.append(empty);
        return;
      }

      const insertAllowed = canInsert();
      const insertBtnText = targetMode === 'world' ? '+ 塞进本书' : '+ 塞进预设';
      const crossHint =
        targetMode === 'world' && activeKind === 'preset'
          ? '自动转为蓝灯世界书条目塞入当前书'
          : targetMode === 'preset' && activeKind === 'world'
            ? '自动转为预设提示词条目塞入当前预设'
            : `直接塞入${getTargetLabel()}`;

      for (const item of filtered) {
        const isExpanded = expandedItemId === item.id;
        const card = el('div', `stm-el-card${isExpanded ? ' is-expanded' : ''}`);
        const row = el('div', 'stm-el-row');

        if (batchMode) {
          const cb = doc.createElement('input');
          cb.type = 'checkbox';
          cb.className = 'stm-el-check';
          cb.checked = selectedIds.has(item.id);
          cb.addEventListener('change', () => {
            confirmBatchDelete = false;
            if (cb.checked) selectedIds.add(item.id);
            else selectedIds.delete(item.id);
            renderBatchBar(filtered);
          });
          row.append(cb);
        }

        const mainInfo = el('button', 'stm-el-main');
        mainInfo.type = 'button';
        mainInfo.title = isExpanded ? '收起预览' : '展开查看或编辑条目内容';
        mainInfo.append(
          el('span', 'stm-el-title', item.title),
          el('span', 'stm-el-sub', formatLibraryItemMeta(item)),
        );
        mainInfo.addEventListener('click', () => {
          expandedItemId = isExpanded ? '' : item.id;
          confirmDeleteId = '';
          renderListOnly();
        });

        const rowActions = el('div', 'stm-el-row-actions');
        const insertBtn = el('button', 'stm-el-insert-btn', insertBtnText);
        insertBtn.type = 'button';
        insertBtn.disabled = !insertAllowed;
        insertBtn.title = insertAllowed ? crossHint : cannotInsertReason();
        insertBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          void doInsert([item]);
        });

        const chevBtn = el('button', `stm-el-chev-btn${isExpanded ? ' is-open' : ''}`);
        chevBtn.type = 'button';
        chevBtn.title = isExpanded ? '收起' : '查看或编辑';
        chevBtn.setAttribute('aria-label', isExpanded ? '收起条目详情' : '展开条目详情');
        chevBtn.append(createIconNode(doc, 'chevron', 'stm-inline-svg'));
        chevBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          expandedItemId = isExpanded ? '' : item.id;
          confirmDeleteId = '';
          renderListOnly();
        });

        rowActions.append(insertBtn, chevBtn);
        row.append(mainInfo, rowActions);
        card.append(row);

        if (isExpanded) {
          const detail = el('div', 'stm-el-detail');
          let editTitle = item.title;
          let editSource = item.sourceName;
          let editContent = item.content;

          const tInput = el('input', 'stm-el-input');
          tInput.type = 'text';
          tInput.maxLength = 160;
          tInput.value = editTitle;
          tInput.placeholder = '条目标题';
          tInput.addEventListener('input', () => {
            editTitle = tInput.value;
          });

          const sInput = el('input', 'stm-el-input stm-el-input-sub');
          sInput.type = 'text';
          sInput.maxLength = 120;
          sInput.value = editSource;
          sInput.placeholder = '出处名（预设名或世界书名）';
          sInput.addEventListener('input', () => {
            editSource = sInput.value;
          });

          const cArea = el('textarea', 'stm-el-textarea');
          cArea.rows = 5;
          cArea.value = editContent;
          cArea.addEventListener('input', () => {
            editContent = cArea.value;
          });

          const detailFoot = el('div', 'stm-el-detail-foot');
          const isDelConfirm = confirmDeleteId === item.id;
          const delBtn = el('button', `stm-el-tool-btn${isDelConfirm ? ' is-danger' : ''}`);
          delBtn.type = 'button';
          delBtn.append(
            createIconNode(doc, 'trash', 'stm-inline-svg'),
            el('span', '', isDelConfirm ? '确认移出条目库' : '移出条目库'),
          );
          delBtn.addEventListener('click', () => {
            if (confirmDeleteId !== item.id) {
              confirmDeleteId = item.id;
              renderListOnly();
              return;
            }
            deleteEntryLibraryItem(store, item.id, { doc });
            expandedItemId = '';
            confirmDeleteId = '';
            toastMessage(`已移出条目库：${item.title}`, 'info');
            renderInto(hostEl);
          });

          const saveEditBtn = el('button', 'stm-el-insert-btn', '保存修改');
          saveEditBtn.type = 'button';
          saveEditBtn.addEventListener('click', () => {
            const res = updateEntryLibraryItem(
              store,
              item.id,
              {
                title: editTitle.trim() || item.title,
                sourceName: editSource.trim(),
                content: editContent,
              },
              { doc },
            );
            if (res.ok) {
              toastMessage('已更新条目库内容', 'success');
              renderInto(hostEl);
            }
          });

          detailFoot.append(delBtn, saveEditBtn);
          detail.append(tInput, sInput, cArea, detailFoot);
          card.append(detail);
        }

        listWrap.append(card);
      }

      if (keepTop > 0) listWrap.scrollTop = keepTop;
    };

    renderListOnly();
    hostEl.append(root);
    if (savedScroll > 0) listWrap.scrollTop = savedScroll;
  }

  return {
    renderInto,
    setActiveKind(kind) {
      if (kind === 'preset' || kind === 'world') activeKind = kind;
    },
    getActiveKind() {
      return activeKind;
    },
  };
}
