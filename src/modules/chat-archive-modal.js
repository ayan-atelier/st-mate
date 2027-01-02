/**
 * SillyTavern 伴侣 (st-mate) · 存档管理浮窗 (#stm-archive-dialog)
 *
 * 体验准则：
 * 1. 支持「当前角色」与「全部最近」双视图一键切换，在首页自动切「全部最近」，进角色后自动切「当前角色」；
 * 2. 每条存档支持置顶、自定义备注名/支线标签/剧情备注、磁盘重命名、一键切入（跨角色与 TT/MVU 防保存锁重试）、导出 JSONL 与安全二次确认删除；
 * 3. 搜索框固定在列表容器之外，中文输入法打字绝不失焦；
 * 4. 全套 1.5px 纯色细线图标（零彩色 Emoji），100% 跟随伴侣/酒馆 SmartTheme 配色。
 */

import { createIconNode } from '../core/icons.js?v=1.0.8';
import { openLibraryEntityChat } from './char-library-backend.js?v=1.0.72';
import {
  deleteArchiveChatFile,
  exportArchiveChatFile,
  fetchAllRecentSaves,
  fetchCurrentEntitySaves,
  getActiveArchiveEntity,
  renameArchiveChatFile,
  sortAndFilterArchiveSaves,
  toggleArchivePin,
  updateArchiveMeta,
} from './chat-archive-backend.js?v=1.0.8';
import { toastMessage } from '../shell/host-actions.js?v=1.0.8';

export function createChatArchiveModal({
  getContext,
  store,
  onOpenStateChange = null,
  onBeforeSwitchChat = null,
  onOpenNativeChats = null,
  fetcher = (...args) => globalThis.fetch?.(...args),
} = {}) {
  let dialogEl = null;
  let scopeCurrentBtn = null;
  let scopeRecentBtn = null;
  let nativeChatsBtn = null;
  let newChatBtn = null;
  let searchInputEl = null;
  let filterBarEl = null;
  let sortSelectEl = null;
  let batchToggleBtn = null;
  let listSlotEl = null;

  let activeScope = 'current'; // 'current' | 'recent'
  let activeFilter = 'all'; // 'all' | 'pinned' | 'tagged'
  let searchQuery = '';
  let loading = false;
  let errorText = '';
  let currentEntity = null;
  let rawSaves = [];
  let editingSaveKey = '';
  let editDraft = { alias: '', tag: '', note: '', renameDisk: false };
  let confirmDeleteKey = '';
  let batchMode = false;
  const selectedSaveKeys = new Set();
  let confirmBatchDelete = false;
  let batchDeleting = false;
  let batchDeleteProgress = '';
  let busyKey = '';
  let loadSeq = 0;

  function el(tag, className = '', text = '') {
    const node = globalThis.document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function isOpen() {
    return Boolean(dialogEl && (dialogEl.open || dialogEl.hasAttribute?.('open')));
  }

  function close() {
    const wasOpen = isOpen();
    editingSaveKey = '';
    confirmDeleteKey = '';
    if (dialogEl?.open) {
      try {
        dialogEl.close();
      } catch {
        dialogEl.removeAttribute('open');
      }
    } else if (dialogEl) {
      dialogEl.removeAttribute('open');
    }
    listSlotEl?.replaceChildren?.();
    if (wasOpen) {
      onOpenStateChange?.(false);
    }
  }

  function formatRelativeTime(ts, fallbackText = '') {
    if (!ts || !Number.isFinite(ts)) {
      return fallbackText ? fallbackText.slice(0, 16) : '';
    }
    const diff = Date.now() - ts;
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前`;
    if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前`;
    const d = new Date(ts);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function buildTargetEntity(save) {
    if (save.kind === 'group') {
      return { kind: 'group', groupId: save.groupId, name: save.entityName };
    }
    return {
      kind: 'char',
      avatar: save.avatar,
      charIndex: save.charIndex,
      name: save.entityName,
    };
  }

  async function reloadSaves() {
    const seq = ++loadSeq;
    loading = true;
    errorText = '';
    renderListOnly();
    try {
      const ctx = getContext?.();
      currentEntity = getActiveArchiveEntity(ctx);
      if (activeScope === 'current' && !currentEntity) {
        activeScope = 'recent';
      }
      if (activeScope === 'current') {
        const res = await fetchCurrentEntitySaves({ getContext, store, fetcher });
        if (seq !== loadSeq) return;
        currentEntity = res.entity;
        rawSaves = res.saves;
      } else {
        const list = await fetchAllRecentSaves({ getContext, store, fetcher });
        if (seq !== loadSeq) return;
        rawSaves = list;
      }
    } catch (err) {
      if (seq !== loadSeq) return;
      errorText = err?.message || '读取存档列表失败';
      rawSaves = [];
    } finally {
      if (seq === loadSeq) {
        loading = false;
        syncHeaderControls();
        renderListOnly();
      }
    }
  }

  function applyLocalArchivePatch(nextArchive) {
    store.update({ chatArchive: nextArchive }, { silent: true });
    const pinList = nextArchive.pins || [];
    const metaMap = nextArchive.meta || {};
    rawSaves = rawSaves.map(item => {
      const pinIdx = pinList.indexOf(item.saveKey);
      const m = metaMap[item.saveKey] || { alias: '', note: '', tag: '' };
      return {
        ...item,
        isPinned: pinIdx >= 0,
        pinOrder: pinIdx,
        alias: m.alias || '',
        note: m.note || '',
        tag: m.tag || '',
        displayTitle: m.alias || item.chatStem,
      };
    });
    renderListOnly();
  }

  function syncHeaderControls() {
    const hasCurrent = Boolean(getActiveArchiveEntity(getContext?.()));
    if (scopeCurrentBtn) {
      scopeCurrentBtn.disabled = !hasCurrent;
      scopeCurrentBtn.classList.toggle('is-active', activeScope === 'current');
    }
    if (scopeRecentBtn) {
      scopeRecentBtn.classList.toggle('is-active', activeScope === 'recent');
    }
    if (nativeChatsBtn) {
      nativeChatsBtn.hidden = !hasCurrent;
    }
    if (newChatBtn) {
      newChatBtn.hidden = !hasCurrent;
    }
    if (sortSelectEl) {
      sortSelectEl.value = store.get().chatArchive?.sortMode || 'recent';
    }
    if (filterBarEl) {
      for (const btn of filterBarEl.children) {
        btn.classList.toggle('is-active', btn.dataset?.filter === activeFilter);
      }
    }
    if (batchToggleBtn) {
      batchToggleBtn.classList.toggle('is-active', batchMode);
      batchToggleBtn.textContent = batchMode ? '退出多选' : '多选';
      batchToggleBtn.setAttribute('aria-pressed', String(batchMode));
      batchToggleBtn.disabled = batchDeleting;
    }
  }

  function renderListOnly() {
    if (!listSlotEl) return;
    const doc = globalThis.document;
    listSlotEl.replaceChildren();

    if (loading) {
      listSlotEl.append(el('div', 'stm-archive-state', '正在读取存档列表…'));
      return;
    }
    if (errorText) {
      const errBox = el('div', 'stm-archive-state is-error');
      errBox.append(el('span', '', errorText));
      const retryBtn = el('button', 'stm-pill-btn', '重试');
      retryBtn.type = 'button';
      retryBtn.addEventListener('click', () => {
        void reloadSaves();
      });
      errBox.append(retryBtn);
      listSlotEl.append(errBox);
      return;
    }

    const sortMode = store.get().chatArchive?.sortMode || 'recent';
    const visible = sortAndFilterArchiveSaves(rawSaves, {
      query: searchQuery,
      filter: activeFilter,
      sortMode,
    });

    if (visible.length === 0) {
      const emptyMsg = searchQuery.trim()
        ? `没有找到包含「${searchQuery.trim()}」的存档`
        : activeFilter === 'pinned'
          ? '还没有置顶任何存档，点卡片上的置顶按钮即可把常玩分支钉在最前面'
          : activeFilter === 'tagged'
            ? '还没有给存档写过备注或标签，点「编辑」就能给每条支线起好记的名字'
            : '当前还没有可展示的聊天存档';
      listSlotEl.append(el('div', 'stm-archive-state', emptyMsg));
      return;
    }

    // 清理已失效或当前正在使用的选中键（当前对话严禁被批量误删）
    const deletableByKey = new Map();
    for (const item of rawSaves) {
      if (!item.isActive) deletableByKey.set(item.saveKey, item);
    }
    for (const key of [...selectedSaveKeys]) {
      if (!deletableByKey.has(key)) selectedSaveKeys.delete(key);
    }

    if (batchMode) {
      const visibleDeletable = visible.filter(item => !item.isActive);
      const allVisiblePicked =
        visibleDeletable.length > 0 && visibleDeletable.every(item => selectedSaveKeys.has(item.saveKey));
      const selectedCount = selectedSaveKeys.size;

      const batchBar = el('div', 'stm-archive-batch-bar');
      const batchLeft = el('div', 'stm-archive-batch-left');
      batchLeft.append(el('span', 'stm-archive-batch-count', `已选 ${selectedCount} 份`));

      const selectAllBtn = el(
        'button',
        'stm-row-inline-btn stm-archive-batch-select-all',
        allVisiblePicked ? '取消全选' : `全选可见 (${visibleDeletable.length})`,
      );
      selectAllBtn.type = 'button';
      selectAllBtn.disabled = batchDeleting || visibleDeletable.length === 0;
      selectAllBtn.addEventListener('click', () => {
        confirmBatchDelete = false;
        if (allVisiblePicked) {
          for (const item of visibleDeletable) selectedSaveKeys.delete(item.saveKey);
        } else {
          for (const item of visibleDeletable) selectedSaveKeys.add(item.saveKey);
        }
        renderListOnly();
      });
      batchLeft.append(selectAllBtn);

      const batchRight = el('div', 'stm-archive-batch-right');
      if (confirmBatchDelete && selectedCount > 0) {
        const confirmDelBtn = el(
          'button',
          'stm-row-inline-btn is-danger stm-archive-batch-del-confirm',
          batchDeleting ? batchDeleteProgress || '正在删除…' : `确认删 ${selectedCount} 份`,
        );
        confirmDelBtn.type = 'button';
        confirmDelBtn.disabled = batchDeleting;
        confirmDelBtn.addEventListener('click', async () => {
          if (batchDeleting) return;
          const targets = rawSaves.filter(item => !item.isActive && selectedSaveKeys.has(item.saveKey));
          if (targets.length === 0) {
            confirmBatchDelete = false;
            renderListOnly();
            return;
          }
          batchDeleting = true;
          syncHeaderControls();
          let deletedCount = 0;
          let failedCount = 0;
          try {
            for (let i = 0; i < targets.length; i += 1) {
              const target = targets[i];
              batchDeleteProgress = `正在删除 (${i + 1}/${targets.length})…`;
              renderListOnly();
              try {
                await deleteArchiveChatFile({ getContext, store, save: target, fetcher });
                selectedSaveKeys.delete(target.saveKey);
                rawSaves = rawSaves.filter(item => item.saveKey !== target.saveKey);
                deletedCount += 1;
              } catch {
                failedCount += 1;
              }
            }
            confirmBatchDelete = false;
            if (deletedCount > 0 && failedCount === 0) {
              toastMessage(`已批量删除 ${deletedCount} 份存档`, 'info');
            } else if (deletedCount > 0 && failedCount > 0) {
              toastMessage(`已删除 ${deletedCount} 份存档，另有 ${failedCount} 份删除失败`, 'warning');
            } else if (failedCount > 0) {
              toastMessage(`批量删除失败（${failedCount} 份未能删除）`, 'error');
            }
          } finally {
            batchDeleting = false;
            batchDeleteProgress = '';
            syncHeaderControls();
            renderListOnly();
          }
        });
        const cancelBatchBtn = el('button', 'stm-row-inline-btn', '取消');
        cancelBatchBtn.type = 'button';
        cancelBatchBtn.disabled = batchDeleting;
        cancelBatchBtn.addEventListener('click', () => {
          confirmBatchDelete = false;
          renderListOnly();
        });
        batchRight.append(confirmDelBtn, cancelBatchBtn);
      } else {
        const delSelectedBtn = el(
          'button',
          'stm-row-inline-btn is-danger stm-archive-batch-del-btn',
          selectedCount > 0 ? `删除所选 (${selectedCount})` : '删除所选',
        );
        delSelectedBtn.type = 'button';
        delSelectedBtn.disabled = batchDeleting || selectedCount === 0;
        delSelectedBtn.addEventListener('click', () => {
          if (selectedSaveKeys.size === 0) return;
          confirmBatchDelete = true;
          renderListOnly();
        });
        batchRight.append(delSelectedBtn);
      }

      batchBar.append(batchLeft, batchRight);
      listSlotEl.append(batchBar);
    }

    const listWrap = el('div', 'stm-archive-list');
    for (const save of visible) {
      const isEditing = !batchMode && editingSaveKey === save.saveKey;
      const isConfirmDel = !batchMode && confirmDeleteKey === save.saveKey;
      const isBusy = busyKey === save.saveKey;
      const isBatchPicked = batchMode && !save.isActive && selectedSaveKeys.has(save.saveKey);

      const card = el(
        'div',
        `stm-archive-card${save.isActive ? ' is-active' : ''}${save.isPinned ? ' is-pinned' : ''}${isBatchPicked ? ' is-selected' : ''}${batchMode ? ' is-batch-mode' : ''}`,
      );
      card.dataset.saveKey = save.saveKey;

      const topRow = el('div', 'stm-archive-card-top');
      if (batchMode) {
        const checkBtn = el(
          'button',
          `stm-archive-batch-check${isBatchPicked ? ' is-checked' : ''}`,
          isBatchPicked ? '✓' : '',
        );
        checkBtn.type = 'button';
        checkBtn.disabled = save.isActive || batchDeleting;
        checkBtn.setAttribute('aria-pressed', String(isBatchPicked));
        checkBtn.setAttribute(
          'aria-label',
          save.isActive ? '当前正在使用的存档不可批量删除' : `勾选存档「${save.displayTitle}」`,
        );
        checkBtn.title = save.isActive ? '当前正在使用，自动保护不参与批量删除' : '勾选或取消勾选';
        const togglePick = () => {
          if (save.isActive || batchDeleting) return;
          confirmBatchDelete = false;
          if (selectedSaveKeys.has(save.saveKey)) selectedSaveKeys.delete(save.saveKey);
          else selectedSaveKeys.add(save.saveKey);
          renderListOnly();
        };
        checkBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          togglePick();
        });
        card.addEventListener('click', () => {
          if (batchMode) togglePick();
        });
        topRow.append(checkBtn);
      }
      if (activeScope === 'recent' && save.avatarUrl) {
        const av = el('img', 'stm-archive-avatar');
        av.src = save.avatarUrl;
        av.alt = save.entityName;
        av.loading = 'lazy';
        av.addEventListener('error', () => {
          av.hidden = true;
        });
        topRow.append(av);
      }

      const info = el('div', 'stm-archive-info');
      const titleLine = el('div', 'stm-archive-title-line');
      if (save.isPinned) {
        titleLine.append(createIconNode(doc, 'pin', 'stm-archive-pin-mark'));
      }
      titleLine.append(el('strong', 'stm-archive-title', save.displayTitle));
      if (save.isActive) {
        titleLine.append(el('span', 'stm-archive-badge is-live', '当前'));
      }
      if (save.tag) {
        titleLine.append(el('span', 'stm-archive-badge is-tag', save.tag));
      }
      info.append(titleLine);

      const metaBits = [];
      if (activeScope === 'recent') metaBits.push(save.entityName);
      if (save.messageCount > 0) metaBits.push(`${save.messageCount} 楼`);
      if (save.fileSize) metaBits.push(save.fileSize);
      const timeStr = formatRelativeTime(save.lastMesTs, save.lastMesText);
      if (timeStr) metaBits.push(timeStr);
      if (save.alias && save.alias !== save.chatStem) {
        metaBits.push(`原档: ${save.chatStem}`);
      }
      info.append(el('div', 'stm-archive-meta', metaBits.join(' · ')));

      if (save.note) {
        info.append(el('div', 'stm-archive-note', save.note));
      } else if (save.preview) {
        info.append(el('div', 'stm-archive-preview', save.preview));
      }

      topRow.append(info);
      card.append(topRow);

      // 多选模式下隐藏单条操作行，防止误点切入存档
      if (batchMode) {
        if (save.isActive) {
          card.append(el('div', 'stm-archive-batch-protected', '当前正在使用的存档已自动保护，切到其他档后再删'));
        }
        listWrap.append(card);
        continue;
      }

      // 操作行
      const actRow = el('div', 'stm-archive-actions');
      const openBtn = el(
        'button',
        `stm-row-inline-btn stm-archive-open-btn${save.isActive ? '' : ' is-primary'}`,
        isBusy ? '切换中…' : save.isActive ? '继续看' : '切入',
      );
      openBtn.type = 'button';
      openBtn.disabled = Boolean(busyKey);
      openBtn.addEventListener('click', async () => {
        if (save.isActive) {
          close();
          return;
        }
        busyKey = save.saveKey;
        renderListOnly();
        try {
          await onBeforeSwitchChat?.();
          const ctx = getContext?.();
          close();
          await openLibraryEntityChat(ctx, buildTargetEntity(save), {
            chatStem: save.chatStem,
          });
          toastMessage(`已切入存档「${save.displayTitle}」`, 'success');
        } catch (err) {
          toastMessage(err?.message || '切换存档失败', 'error');
        } finally {
          busyKey = '';
        }
      });

      const pinBtn = el(
        'button',
        `stm-row-inline-btn stm-archive-pin-btn${save.isPinned ? ' is-active' : ''}`,
        save.isPinned ? '取消置顶' : '置顶',
      );
      pinBtn.type = 'button';
      pinBtn.addEventListener('click', () => {
        const res = toggleArchivePin(store.get().chatArchive, save.saveKey);
        if (!res.ok) return;
        applyLocalArchivePatch(res.chatArchive);
        toastMessage(res.pinned ? `已置顶「${save.displayTitle}」` : '已取消置顶', 'info');
      });

      const editBtn = el(
        'button',
        `stm-row-inline-btn stm-archive-edit-btn${isEditing ? ' is-active' : ''}`,
        isEditing ? '收起' : '编辑',
      );
      editBtn.type = 'button';
      editBtn.addEventListener('click', () => {
        if (isEditing) {
          editingSaveKey = '';
        } else {
          editingSaveKey = save.saveKey;
          confirmDeleteKey = '';
          editDraft = {
            alias: save.alias || '',
            tag: save.tag || '',
            note: save.note || '',
            renameDisk: false,
          };
        }
        renderListOnly();
      });

      const exportBtn = el('button', 'stm-row-inline-btn stm-archive-export-btn', '导出');
      exportBtn.type = 'button';
      exportBtn.disabled = Boolean(busyKey);
      exportBtn.addEventListener('click', async () => {
        try {
          await exportArchiveChatFile({ getContext, save, fetcher });
        } catch (err) {
          toastMessage(err?.message || '导出失败', 'error');
        }
      });

      actRow.append(openBtn, pinBtn, editBtn, exportBtn);

      if (!save.isActive) {
        if (isConfirmDel) {
          const sureBtn = el('button', 'stm-row-inline-btn is-danger stm-archive-del-confirm', '确认删');
          sureBtn.type = 'button';
          sureBtn.disabled = Boolean(busyKey);
          sureBtn.addEventListener('click', async () => {
            busyKey = save.saveKey;
            renderListOnly();
            try {
              await deleteArchiveChatFile({ getContext, store, save, fetcher });
              confirmDeleteKey = '';
              rawSaves = rawSaves.filter(item => item.saveKey !== save.saveKey);
              toastMessage(`已删除存档「${save.displayTitle}」`, 'info');
            } catch (err) {
              toastMessage(err?.message || '删除存档失败', 'error');
            } finally {
              busyKey = '';
              renderListOnly();
            }
          });
          const cancelDelBtn = el('button', 'stm-row-inline-btn', '取消');
          cancelDelBtn.type = 'button';
          cancelDelBtn.addEventListener('click', () => {
            confirmDeleteKey = '';
            renderListOnly();
          });
          actRow.append(sureBtn, cancelDelBtn);
        } else {
          const delBtn = el('button', 'stm-row-inline-btn is-danger stm-archive-del-btn', '删除');
          delBtn.type = 'button';
          delBtn.addEventListener('click', () => {
            confirmDeleteKey = save.saveKey;
            editingSaveKey = '';
            renderListOnly();
          });
          actRow.append(delBtn);
        }
      }

      card.append(actRow);

      // 内联编辑区：备注名、支线标签、剧情备注与可选磁盘改名
      if (isEditing) {
        const form = el('div', 'stm-archive-edit-form');
        const row1 = el('div', 'stm-archive-edit-grid');
        const aliasInput = el('input', 'stm-archive-input stm-archive-alias-input');
        aliasInput.type = 'text';
        aliasInput.maxLength = 80;
        aliasInput.placeholder = '备注名（如：HE 主线 / 雨夜分支）';
        aliasInput.value = editDraft.alias;
        aliasInput.addEventListener('input', () => {
          editDraft.alias = aliasInput.value;
        });

        const tagInput = el('input', 'stm-archive-input stm-archive-tag-input');
        tagInput.type = 'text';
        tagInput.maxLength = 24;
        tagInput.placeholder = '小标签（如：糖 / 刀 / 完结）';
        tagInput.value = editDraft.tag;
        tagInput.addEventListener('input', () => {
          editDraft.tag = tagInput.value;
        });
        row1.append(aliasInput, tagInput);

        const noteInput = el('textarea', 'stm-archive-textarea stm-archive-note-input');
        noteInput.rows = 2;
        noteInput.maxLength = 300;
        noteInput.placeholder = '剧情进度备注（可选，比如：刚进王府、第 38 楼表白后…）';
        noteInput.value = editDraft.note;
        noteInput.addEventListener('input', () => {
          editDraft.note = noteInput.value;
        });

        const foot = el('div', 'stm-archive-edit-foot');
        const diskLabel = el('label', 'stm-archive-disk-check');
        const diskCb = el('input');
        diskCb.type = 'checkbox';
        diskCb.checked = editDraft.renameDisk;
        diskCb.addEventListener('change', () => {
          editDraft.renameDisk = diskCb.checked;
        });
        diskLabel.append(diskCb, el('span', '', '同步改磁盘文件名'));

        const saveBtn = el('button', 'stm-pill-btn is-primary stm-archive-save-meta-btn', '保存');
        saveBtn.type = 'button';
        saveBtn.addEventListener('click', async () => {
          let targetSaveKey = save.saveKey;
          if (editDraft.renameDisk && editDraft.alias.trim() && editDraft.alias.trim() !== save.chatStem) {
            try {
              const rnRes = await renameArchiveChatFile({
                getContext,
                store,
                save,
                newStem: editDraft.alias.trim(),
                fetcher,
              });
              if (rnRes.ok && rnRes.newSaveKey) {
                targetSaveKey = rnRes.newSaveKey;
                save.saveKey = rnRes.newSaveKey;
                save.chatStem = rnRes.newStem;
                save.fileName = `${rnRes.newStem}.jsonl`;
              }
            } catch (err) {
              toastMessage(err?.message || '磁盘改名失败，已仅保存显示备注', 'warning');
            }
          }
          const res = updateArchiveMeta(store.get().chatArchive, targetSaveKey, {
            alias: editDraft.alias,
            tag: editDraft.tag,
            note: editDraft.note,
          });
          editingSaveKey = '';
          applyLocalArchivePatch(res.chatArchive);
          toastMessage('已保存存档备注', 'success');
        });

        foot.append(diskLabel, saveBtn);
        form.append(row1, noteInput, foot);
        card.append(form);
      }

      listWrap.append(card);
    }

    listSlotEl.append(listWrap);
  }

  function ensureDialog() {
    const doc = globalThis.document;
    if (!doc?.body) return null;
    if (dialogEl?.isConnected) return dialogEl;

    dialogEl = doc.getElementById('stm-archive-dialog') || el('dialog', 'stm-dialog stm-archive-dialog');
    dialogEl.id = 'stm-archive-dialog';
    dialogEl.replaceChildren();

    const header = el('header', 'stm-dialog-header');
    const titleWrap = el('div', 'stm-dialog-title-wrap');
    titleWrap.append(
      createIconNode(doc, 'bookmark', 'stm-row-icon'),
      el('h2', 'stm-dialog-title', '存档管理'),
    );

    const headerRight = el('div', 'stm-dialog-header-actions');
    if (typeof onOpenNativeChats === 'function') {
      nativeChatsBtn = el('button', 'stm-row-inline-btn stm-archive-native-btn', '原版记录');
      nativeChatsBtn.type = 'button';
      nativeChatsBtn.title = '切换到酒馆原生聊天记录弹窗（可用于导入聊天或查看备份）';
      nativeChatsBtn.addEventListener('click', () => {
        close();
        onOpenNativeChats();
      });
      headerRight.append(nativeChatsBtn);
    } else {
      nativeChatsBtn = null;
    }

    newChatBtn = el('button', 'stm-pill-btn stm-archive-new-btn', '+ 新开存档');
    newChatBtn.type = 'button';
    newChatBtn.addEventListener('click', async () => {
      const ent = getActiveArchiveEntity(getContext?.());
      if (!ent) return;
      try {
        await onBeforeSwitchChat?.();
        close();
        await openLibraryEntityChat(getContext?.(), ent, { startNew: true });
        toastMessage(`已为「${ent.name}」新开一条存档`, 'success');
      } catch (err) {
        toastMessage(err?.message || '新开存档失败', 'error');
      }
    });

    const closeBtn = el('button', 'stm-dialog-close', '×');
    closeBtn.type = 'button';
    closeBtn.title = '关闭';
    closeBtn.addEventListener('click', close);
    headerRight.append(newChatBtn, closeBtn);
    header.append(titleWrap, headerRight);

    // 视图切换 + 工具条（放在列表容器外，输入搜索绝不失焦）
    const controls = el('div', 'stm-archive-toolbar');
    const scopeTabs = el('div', 'stm-archive-scope-tabs');
    scopeCurrentBtn = el('button', 'stm-archive-scope-btn', '当前角色');
    scopeCurrentBtn.type = 'button';
    scopeCurrentBtn.addEventListener('click', () => {
      if (activeScope === 'current') return;
      activeScope = 'current';
      editingSaveKey = '';
      confirmDeleteKey = '';
      batchMode = false;
      selectedSaveKeys.clear();
      confirmBatchDelete = false;
      syncHeaderControls();
      void reloadSaves();
    });
    scopeRecentBtn = el('button', 'stm-archive-scope-btn', '全部最近');
    scopeRecentBtn.type = 'button';
    scopeRecentBtn.addEventListener('click', () => {
      if (activeScope === 'recent') return;
      activeScope = 'recent';
      editingSaveKey = '';
      confirmDeleteKey = '';
      batchMode = false;
      selectedSaveKeys.clear();
      confirmBatchDelete = false;
      syncHeaderControls();
      void reloadSaves();
    });
    scopeTabs.append(scopeCurrentBtn, scopeRecentBtn);

    searchInputEl = el('input', 'stm-archive-search-input');
    searchInputEl.type = 'search';
    searchInputEl.placeholder = '搜备注名、标签、剧情备注或角色名…';
    searchInputEl.autocomplete = 'off';
    searchInputEl.addEventListener('input', () => {
      searchQuery = String(searchInputEl.value || '');
      renderListOnly();
    });

    const subRow = el('div', 'stm-archive-subbar');
    filterBarEl = el('div', 'stm-archive-filters');
    for (const f of [
      { id: 'all', label: '全部' },
      { id: 'pinned', label: '已置顶' },
      { id: 'tagged', label: '有备注' },
    ]) {
      const fBtn = el('button', 'stm-archive-filter-pill', f.label);
      fBtn.type = 'button';
      fBtn.dataset.filter = f.id;
      fBtn.addEventListener('click', () => {
        activeFilter = f.id;
        syncHeaderControls();
        renderListOnly();
      });
      filterBarEl.append(fBtn);
    }

    sortSelectEl = el('select', 'stm-archive-sort-select');
    for (const opt of [
      { value: 'recent', label: '最近游玩' },
      { value: 'messages', label: '楼层最多' },
      { value: 'name', label: '名称排序' },
    ]) {
      const o = el('option', '', opt.label);
      o.value = opt.value;
      sortSelectEl.append(o);
    }
    sortSelectEl.addEventListener('change', () => {
      store.update({ chatArchive: { ...store.get().chatArchive, sortMode: sortSelectEl.value } });
      renderListOnly();
    });

    batchToggleBtn = el('button', 'stm-archive-filter-pill stm-archive-batch-toggle', '多选');
    batchToggleBtn.type = 'button';
    batchToggleBtn.title = '批量勾选多余存档一键删除（自动保护当前正在使用的存档）';
    batchToggleBtn.addEventListener('click', () => {
      if (batchDeleting) return;
      batchMode = !batchMode;
      editingSaveKey = '';
      confirmDeleteKey = '';
      confirmBatchDelete = false;
      if (!batchMode) selectedSaveKeys.clear();
      syncHeaderControls();
      renderListOnly();
    });

    const subRight = el('div', 'stm-archive-subright');
    subRight.append(batchToggleBtn, sortSelectEl);
    subRow.append(filterBarEl, subRight);
    controls.append(scopeTabs, searchInputEl, subRow);

    listSlotEl = el('div', 'stm-dialog-body stm-archive-body');

    dialogEl.append(header, controls, listSlotEl);
    dialogEl.addEventListener('click', evt => {
      if (evt.target === dialogEl) close();
    });
    doc.body.append(dialogEl);
    return dialogEl;
  }

  function open({ scope = '' } = {}) {
    const dlg = ensureDialog();
    if (!dlg) return;
    const hasCurrent = Boolean(getActiveArchiveEntity(getContext?.()));
    if (scope === 'recent') activeScope = 'recent';
    else if (scope === 'current' && hasCurrent) activeScope = 'current';
    else activeScope = hasCurrent ? 'current' : 'recent';

    editingSaveKey = '';
    confirmDeleteKey = '';
    batchMode = false;
    selectedSaveKeys.clear();
    confirmBatchDelete = false;
    batchDeleting = false;
    batchDeleteProgress = '';
    syncHeaderControls();
    if (!isOpen()) {
      try {
        dlg.showModal();
      } catch {
        dlg.setAttribute('open', '');
      }
      onOpenStateChange?.(true);
    }
    void reloadSaves();
  }

  function destroy() {
    close();
    dialogEl?.remove();
    dialogEl = null;
    scopeCurrentBtn = null;
    scopeRecentBtn = null;
    newChatBtn = null;
    searchInputEl = null;
    filterBarEl = null;
    sortSelectEl = null;
    batchToggleBtn = null;
    listSlotEl = null;
  }

  return {
    open,
    close,
    isOpen,
    refresh: () => {
      if (isOpen()) void reloadSaves();
    },
    destroy,
  };
}
