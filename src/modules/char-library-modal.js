/**
 * ST伴侣 (st-mate) · 内置角色卡库浮窗（独立四周留边模态窗）
 *
 * 核心体验：
 * 1. 四周留呼吸边的居中浮窗 + 右上角清晰 `×`，聊天中途呼出绝不退出当前对话、不切断空间逻辑；
 * 2. 与「砚台 · 角色书架」100% 共享文件夹、收藏星标、置顶数据，并支持多层文件夹树与面包屑导航；
 * 3. 默认一行三张高密度 3:4 封面网格（宽屏自动 4–5 列，也可一键切紧凑列表），分批懒加载轻松承载 300+ 卡；
 * 4. 点击卡片原地只读预览（简介 / 开场白 / 备选开场白 / 备注 / 随手归类），想换人再点「切换到此角色」。
 */

import { createIconNode, svgMarkup } from '../core/icons.js?v=1.0.8';
import {
  ensureCharacterUnshallowed,
  refreshHostWorldInfoList,
} from './char-world-backend.js?v=1.0.45';
import {
  CHAR_LIBRARY_NO_TAGS,
  CHAR_LIBRARY_SORT_OPTIONS,
  assignEntitiesToFolder,
  batchDeleteLibraryCharacterCards,
  batchSetEntityFavorite,
  buildCharLibraryEntities,
  collectAllLibraryTags,
  countFolderCards,
  createSharedFolder,
  deleteLibraryCharacterCard,
  deleteSharedFolder,
  filterAndSortLibraryEntities,
  getChildFolders,
  getFolderDescendantIds,
  getFolderPath,
  inspectExclusiveCharacterWorldBooks,
  listFlattenedFolderTree,
  listLibraryEntityChats,
  moveSharedFolder,
  openLibraryEntityChat,
  readEntityPreviewDetail,
  readSharedLibraryOrg,
  renameSharedFolder,
  toggleEntityFavorite,
  toggleEntityPinned,
} from './char-library-backend.js?v=1.1.36';

function toastMessage(text, tone = 'info') {
  const toastr = globalThis.toastr;
  if (toastr && typeof toastr[tone] === 'function') {
    toastr[tone](text, 'SillyTavern 伴侣');
    return;
  }
  if (toastr && typeof toastr.info === 'function') {
    toastr.info(text, 'SillyTavern 伴侣');
  }
}

function formatCompactDate(ts) {
  const num = Number(ts);
  if (!Number.isFinite(num) || num <= 0) return '';
  const dt = new Date(num);
  if (Number.isNaN(dt.getTime())) return '';
  const now = new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return y === now.getFullYear() ? `${m}-${d}` : `${y}-${m}-${d}`;
}

function getActiveEntityKey(ctx) {
  if (!ctx) return '';
  if (ctx.groupId !== undefined && ctx.groupId !== null && String(ctx.groupId).trim() !== '') {
    return `group:${String(ctx.groupId)}`;
  }
  const chid = ctx.characterId;
  if (chid !== undefined && chid !== null && chid !== '') {
    const ch = Array.isArray(ctx.characters) ? ctx.characters[chid] : null;
    if (ch) {
      return `char:${String(ch.avatar || chid).trim()}`;
    }
  }
  return '';
}

function triggerCharacterImport(doc, onImportCharacter = null) {
  if (typeof onImportCharacter === 'function') {
    onImportCharacter();
    return;
  }
  const smartInput =
    doc?.getElementById?.('stm-universal-import-input') ||
    doc?.getElementById?.('stm-smart-import-input');
  if (smartInput && typeof smartInput.click === 'function') {
    smartInput.click();
    return;
  }
  const nativeBtn = doc?.getElementById?.('character_import_button');
  const nativeInput = doc?.getElementById?.('character_import_file');
  if (nativeBtn && typeof nativeBtn.click === 'function') nativeBtn.click();
  else if (nativeInput && typeof nativeInput.click === 'function') nativeInput.click();
  else toastMessage('未找到酒馆角色卡导入入口', 'warning');
}

export function createCharLibraryModal({
  getContext,
  store,
  onBeforeOpen = null,
  onOpenStateChange = null,
  onFlushPendingSaves = null,
  onCharacterSwitched = null,
  onImportCharacter = null,
} = {}) {
  let backdropEl = null;
  let dialogEl = null;
  let isOpen = false;
  let internalMutating = false;
  let openingEntityBusy = false;
  let refreshingBusy = false;

  // 浏览态状态
  let activeScope = 'all'; // 'all' | 'favorites' | 'unfiled' | 'folder:...'
  let activeTag = ''; // '' | tagName | CHAR_LIBRARY_NO_TAGS
  let tagBarOpen = false;
  let searchQuery = '';
  let organizeMode = false;
  const selectedKeys = new Set();
  const CHUNK_STEP = 60;
  let browseScrollTop = 0;
  let browseVisibleLimit = CHUNK_STEP;
  let lastBrowseScrollAt = 0;
  let lastRenderedSignature = '';
  let deferredRefreshTimer = 0;

  // 上下文内联面板（无阻塞 prompt/confirm）：
  // null | { type: 'create-folder', parentId: string, error?: string, moveKeys?: string[] }
  //      | { type: 'rename-folder', folderId: string, error?: string }
  //      | { type: 'move-folder', folderId: string, error?: string }
  //      | { type: 'delete-folder', folderId: string }
  //      | { type: 'batch-move' }
  let inlinePanel = null;

  // 单卡只读预览态
  let previewEntityKey = '';
  let previewGreetingIndex = 0;
  let previewLoadingKey = '';
  const previewChatsCache = new Map();
  let previewChatsExpanded = false;
  let previewDeleteOpen = false;
  let previewDeleteWithChats = false;
  let previewDeleteWithWorld = false;
  let previewDeleteBusy = false;

  let bodyScrollEl = null;
  const cleanups = [];

  function el(tag, className = '', text = '') {
    const node = globalThis.document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function getPrefs() {
    const cur = store?.get?.()?.charLibrary || {};
    return {
      sortMode: cur.sortMode || 'recent',
      viewMode: cur.viewMode === 'list' ? 'list' : 'grid',
    };
  }

  function updatePrefs(patch) {
    const updater =
      typeof store?.update === 'function'
        ? store.update.bind(store)
        : typeof store?.patch === 'function'
          ? store.patch.bind(store)
          : null;
    if (!updater) return;
    const prev = getPrefs();
    updater({
      charLibrary: {
        ...prev,
        ...patch,
      },
    });
  }

  function runSharedMutation(fn) {
    internalMutating = true;
    try {
      return fn();
    } finally {
      internalMutating = false;
    }
  }

  function ensureDom() {
    const doc = globalThis.document;
    if (!doc) return null;
    if (backdropEl?.isConnected && dialogEl?.isConnected) return dialogEl;

    backdropEl = doc.getElementById('stm-charlib-backdrop') || el('div', 'stm-charlib-backdrop');
    backdropEl.id = 'stm-charlib-backdrop';
    backdropEl.className = 'stm-charlib-backdrop';
    backdropEl.hidden = true;
    backdropEl.replaceChildren();

    dialogEl = el('section', 'stm-charlib-dialog');
    dialogEl.id = 'stm-charlib-dialog';
    dialogEl.setAttribute('role', 'dialog');
    dialogEl.setAttribute('aria-modal', 'true');
    dialogEl.setAttribute('aria-label', '角色卡库');
    backdropEl.append(dialogEl);
    doc.body.append(backdropEl);

    if (cleanups.length === 0) {
      const onBackdropClick = evt => {
        if (!isOpen) return;
        if (evt.target === backdropEl) {
          close();
        }
      };
      const onDocKeyDown = evt => {
        if (!isOpen || evt.key !== 'Escape') return;
        evt.stopPropagation();
        evt.preventDefault();
        closeTopmost();
      };
      const onExternalBookshelfUpdated = () => {
        if (!isOpen || internalMutating) return;
        refresh();
      };

      backdropEl.addEventListener('click', onBackdropClick);
      doc.addEventListener('keydown', onDocKeyDown, true);
      globalThis.addEventListener?.('yantai:bookshelf:gallery-updated', onExternalBookshelfUpdated);
      cleanups.push(
        () => backdropEl?.removeEventListener('click', onBackdropClick),
        () => doc.removeEventListener('keydown', onDocKeyDown, true),
        () =>
          globalThis.removeEventListener?.(
            'yantai:bookshelf:gallery-updated',
            onExternalBookshelfUpdated,
          ),
      );
    }

    return dialogEl;
  }

  async function switchToEntity(entity, triggerBtn = null) {
    const ctx = getContext?.();
    const doc = globalThis.document;
    if (!entity || openingEntityBusy) return;
    openingEntityBusy = true;
    if (triggerBtn) triggerBtn.disabled = true;
    try {
      await onFlushPendingSaves?.();
      // 先收起卡库浮窗再触发酒馆切卡，防止「是否启用内置正则 / 导入内嵌世界书」等酒馆原生确认弹窗被卡库浮窗遮挡夹层
      close();
      if (entity.kind === 'group') {
        const base = doc?.baseURI || globalThis.location?.href;
        const grpMod = base ? await import(new URL('scripts/group-chats.js', base).href) : null;
        if (typeof grpMod?.openGroupById === 'function') {
          await grpMod.openGroupById(entity.groupId);
        } else {
          throw new Error('未找到群聊打开接口');
        }
      } else if (typeof ctx?.selectCharacterById === 'function') {
        await ctx.selectCharacterById(entity.chid, { switchMenu: false });
      } else {
        throw new Error('当前酒馆未提供角色选择接口');
      }
      onCharacterSwitched?.(entity);
    } catch (err) {
      toastMessage(err?.message || '切换角色失败，请稍后重试', 'warning');
      if (triggerBtn && triggerBtn.isConnected) triggerBtn.disabled = false;
    } finally {
      openingEntityBusy = false;
    }
  }

  function loadPreviewChats(entity, { force = false } = {}) {
    if (!entity) return;
    const key = entity.key;
    const cached = previewChatsCache.get(key);
    if (!force && cached && (cached.loading || cached.loaded)) return;

    const ctx = getContext?.();
    previewChatsCache.set(key, { loading: true, loaded: false, chats: [], error: '' });
    void listLibraryEntityChats(ctx, entity)
      .then(res => {
        previewChatsCache.set(key, {
          loading: false,
          loaded: true,
          chats: Array.isArray(res?.chats) ? res.chats : [],
          error: '',
        });
      })
      .catch(err => {
        previewChatsCache.set(key, {
          loading: false,
          loaded: true,
          chats: [],
          error: err?.message || '读取存档列表失败',
        });
      })
      .finally(() => {
        if (isOpen && previewEntityKey === key) {
          render();
        }
      });
  }

  async function openEntityChatAction(entity, { chatStem = '', startNew = false } = {}, triggerBtn = null) {
    const ctx = getContext?.();
    const doc = globalThis.document;
    if (!entity || openingEntityBusy) return;
    openingEntityBusy = true;
    if (triggerBtn) triggerBtn.disabled = true;
    try {
      await onFlushPendingSaves?.();
      close();
      await openLibraryEntityChat(ctx, entity, { chatStem, startNew, doc });
      onCharacterSwitched?.(entity);
      toastMessage(
        startNew
          ? `已为「${entity.name}」新开对话存档`
          : `已切换至存档「${chatStem}」`,
        'success',
      );
    } catch (err) {
      toastMessage(err?.message || (startNew ? '新开存档失败' : '切换存档失败'), 'warning');
      if (triggerBtn && triggerBtn.isConnected) triggerBtn.disabled = false;
    } finally {
      openingEntityBusy = false;
    }
  }

  function openPreview(entity) {
    if (!entity) return;
    if (bodyScrollEl) {
      browseScrollTop = bodyScrollEl.scrollTop || 0;
    }
    inlinePanel = null;
    previewEntityKey = entity.key;
    previewGreetingIndex = 0;
    previewChatsExpanded = false;
    previewDeleteOpen = false;
    previewDeleteWithChats = false;
    previewDeleteWithWorld = false;
    previewDeleteBusy = false;
    loadPreviewChats(entity, { force: true });
    render();

    // 若开启了酒馆懒加载角色卡，后台无感拉取完整详情供预览（绝不切换当前聊天）
    if (entity.kind === 'char' && entity.shallow && previewLoadingKey !== entity.key) {
      previewLoadingKey = entity.key;
      void ensureCharacterUnshallowed({
        getContext,
        chid: entity.chid,
        avatar: entity.avatar,
      })
        .catch(() => null)
        .finally(() => {
          if (previewLoadingKey === entity.key) {
            previewLoadingKey = '';
          }
          if (isOpen && previewEntityKey === entity.key) {
            render();
          }
        });
    }
  }

  function exitPreview() {
    previewEntityKey = '';
    previewGreetingIndex = 0;
    previewChatsExpanded = false;
    previewDeleteOpen = false;
    previewDeleteWithChats = false;
    previewDeleteWithWorld = false;
    previewDeleteBusy = false;
    render();
    if (browseScrollTop > 0 && bodyScrollEl) {
      queueMicrotask(() => {
        if (bodyScrollEl?.isConnected) {
          bodyScrollEl.scrollTop = browseScrollTop;
        }
      });
    }
  }

  function buildCloseButton(label = '关闭角色卡库') {
    const closeBtn = el('button', 'stm-dock-close-btn stm-charlib-close-btn');
    closeBtn.type = 'button';
    closeBtn.title = label;
    closeBtn.setAttribute('aria-label', label);
    closeBtn.innerHTML = svgMarkup('close');
    closeBtn.addEventListener('click', () => close());
    return closeBtn;
  }

  // ==========================================================================
  // 视图 B：单卡只读预览（只逛不切，随时点「返回卡库」或「×」留在当前聊天）
  // ==========================================================================

  function renderPreviewView(ctx, entities, org) {
    const doc = globalThis.document;
    const entity = entities.find(e => e.key === previewEntityKey);
    if (!entity) {
      previewEntityKey = '';
      renderBrowseView(ctx, entities, org);
      return;
    }

    const detail = readEntityPreviewDetail(ctx, entity);
    const activeKey = getActiveEntityKey(ctx);
    const isCurrent = activeKey && activeKey === entity.key;
    const isFav = org.favorites.has(entity.key);
    const isPinned = org.pinned.includes(entity.key);
    const currentFolderId = org.assignments[entity.key] || '';
    const flattenedFolders = listFlattenedFolderTree(org.folders);

    // 1. 顶栏
    const header = el('div', 'stm-charlib-header');
    const left = el('div', 'stm-charlib-header-left');
    const backBtn = el('button', 'stm-pill-btn stm-charlib-back-btn');
    backBtn.type = 'button';
    backBtn.append(createIconNode(doc, 'back', 'stm-inline-svg'), el('span', '', '返回卡库'));
    backBtn.addEventListener('click', () => exitPreview());

    const titleSpan = el('strong', 'stm-charlib-title', entity.name);
    left.append(backBtn, titleSpan);

    const right = el('div', 'stm-charlib-header-actions');
    const favBtn = el('button', `stm-charlib-icon-btn${isFav ? ' is-fav' : ''}`);
    favBtn.type = 'button';
    favBtn.title = isFav ? '取消收藏' : '收藏此卡（与书架同步）';
    favBtn.setAttribute('aria-pressed', String(isFav));
    favBtn.append(createIconNode(doc, 'star', 'stm-inline-svg'));
    favBtn.addEventListener('click', () => {
      const next = runSharedMutation(() => toggleEntityFavorite(ctx, entity.key));
      toastMessage(next ? `已收藏「${entity.name}」` : `已取消收藏「${entity.name}」`, 'info');
      render();
    });

    if (entity.kind === 'char') {
      const delTriggerBtn = el(
        'button',
        `stm-charlib-icon-btn stm-charlib-preview-del-trigger${previewDeleteOpen ? ' is-danger-active' : ''}`,
      );
      delTriggerBtn.type = 'button';
      delTriggerBtn.title = '删除此角色卡';
      delTriggerBtn.setAttribute('aria-label', '删除此角色卡');
      delTriggerBtn.setAttribute('aria-pressed', String(previewDeleteOpen));
      delTriggerBtn.append(createIconNode(doc, 'trash', 'stm-inline-svg'));
      delTriggerBtn.addEventListener('click', () => {
        if (previewDeleteBusy) return;
        previewDeleteOpen = !previewDeleteOpen;
        previewDeleteWithChats = false;
        previewDeleteWithWorld = false;
        render();
      });
      right.append(favBtn, delTriggerBtn, buildCloseButton());
    } else {
      right.append(favBtn, buildCloseButton());
    }
    header.append(left, right);
    dialogEl.append(header);

    // 2. 正文滚动区
    const body = el('div', 'stm-charlib-body stm-charlib-preview-body');
    bodyScrollEl = body;

    if (previewDeleteOpen && entity.kind === 'char') {
      const delBox = el('div', 'stm-charlib-delete-panel');
      delBox.append(
        el('div', 'stm-charlib-delete-title', `确认删除角色卡「${entity.name}」？`),
        el(
          'div',
          'stm-charlib-delete-desc',
          isCurrent
            ? '当前正在与该角色对话，确认删除后将安全退出当前对话并刷新角色列表。'
            : '此操作会从酒馆移除该角色卡文件，不会打断你当前正在进行的聊天。',
        ),
      );

      const delChatsLabel = el('label', 'stm-charlib-delete-check');
      const delChatsInput = el('input', 'stm-charlib-delete-checkbox');
      delChatsInput.type = 'checkbox';
      delChatsInput.checked = previewDeleteWithChats;
      delChatsInput.disabled = previewDeleteBusy;
      delChatsInput.addEventListener('change', () => {
        previewDeleteWithChats = delChatsInput.checked;
      });
      delChatsLabel.append(
        delChatsInput,
        el('span', '', '同时删除该角色的所有历史聊天存档（默认不勾选，保留存档文件）'),
      );
      delBox.append(delChatsLabel);

      const worldDiag = inspectExclusiveCharacterWorldBooks(ctx, [entity], { doc });
      if (worldDiag.exclusiveBooks.length > 0) {
        const wName = worldDiag.exclusiveBooks[0];
        const delWorldLabel = el('label', 'stm-charlib-delete-check');
        const delWorldInput = el('input', 'stm-charlib-delete-checkbox stm-charlib-delete-world-checkbox');
        delWorldInput.type = 'checkbox';
        delWorldInput.checked = previewDeleteWithWorld;
        delWorldInput.disabled = previewDeleteBusy;
        delWorldInput.addEventListener('change', () => {
          previewDeleteWithWorld = delWorldInput.checked;
        });
        delWorldLabel.append(
          delWorldInput,
          el('span', '', `同时删除该卡专属主世界书《${wName}》（仅此卡绑定）`),
        );
        delBox.append(delWorldLabel);
      } else if (worldDiag.sharedBooks.length > 0) {
        delBox.append(
          el(
            'div',
            'stm-charlib-delete-desc',
            `注：主世界书《${worldDiag.sharedBooks[0]}》仍被其他角色或全局使用，本次保留不删。`,
          ),
        );
      }

      const delActions = el('div', 'stm-charlib-delete-actions');
      const confirmDelBtn = el(
        'button',
        'stm-pill-btn is-danger stm-charlib-delete-confirm-btn',
        previewDeleteBusy ? '正在删除…' : '确认删除角色卡',
      );
      confirmDelBtn.type = 'button';
      confirmDelBtn.disabled = previewDeleteBusy;
      confirmDelBtn.addEventListener('click', async () => {
        if (previewDeleteBusy) return;
        previewDeleteBusy = true;
        render();
        try {
          await onFlushPendingSaves?.();
          const delRes = await runSharedMutation(() =>
            deleteLibraryCharacterCard(ctx, entity, {
              deleteChats: previewDeleteWithChats,
              deleteWorld: previewDeleteWithWorld,
              doc,
              store,
            }),
          );
          if (delRes?.cancelled) {
            previewDeleteBusy = false;
            render();
            return;
          }
          previewChatsCache.delete(entity.key);
          selectedKeys.delete(entity.key);
          const worldNote =
            Array.isArray(delRes?.deletedWorlds) && delRes.deletedWorlds.length > 0
              ? `及专属世界书「${delRes.deletedWorlds[0]}」`
              : '';
          toastMessage(
            previewDeleteWithChats
              ? `已删除角色卡「${entity.name}」、聊天存档${worldNote}`
              : worldNote
                ? `已删除角色卡「${entity.name}」${worldNote}（已保留历史存档）`
                : `已删除角色卡「${entity.name}」（已保留历史存档）`,
            'success',
          );
          exitPreview();
        } catch (err) {
          previewDeleteBusy = false;
          toastMessage(err?.message || '删除角色卡失败，请稍后重试', 'error');
          render();
        }
      });

      const cancelDelBtn = el('button', 'stm-pill-btn', '取消');
      cancelDelBtn.type = 'button';
      cancelDelBtn.disabled = previewDeleteBusy;
      cancelDelBtn.addEventListener('click', () => {
        previewDeleteOpen = false;
        previewDeleteWithChats = false;
        previewDeleteWithWorld = false;
        render();
      });

      delActions.append(confirmDelBtn, cancelDelBtn);
      delBox.append(delActions);
      body.append(delBox);
    }

    const hero = el('div', 'stm-charlib-preview-hero');
    const cover = el('div', 'stm-charlib-preview-cover');
    cover.append(el('span', 'stm-charlib-cover-letter', [...entity.name][0] || '角'));
    const coverSrc = entity.fullPortraitUrl || entity.thumbUrl;
    if (coverSrc) {
      const img = el('img', 'stm-charlib-cover-img');
      img.alt = entity.name;
      img.decoding = 'async';
      img.setAttribute('data-th-color-preserve', '1');
      img.src = coverSrc;
      img.addEventListener('error', () => img.remove());
      cover.append(img);
    }

    const metaCol = el('div', 'stm-charlib-preview-meta');
    const nameRow = el('div', 'stm-charlib-preview-namerow');
    nameRow.append(el('h3', 'stm-charlib-preview-name', detail?.name || entity.name));
    if (isCurrent) {
      nameRow.append(el('span', 'stm-charlib-badge is-accent', '当前对话'));
    }
    if (entity.kind === 'group') {
      nameRow.append(el('span', 'stm-charlib-badge', `群聊 · ${detail?.memberNames?.length || entity.memberCount || 0} 人`));
    }
    metaCol.append(nameRow);

    const subBits = [];
    if (detail?.creator) subBits.push(`作者：${detail.creator}`);
    if (detail?.version) subBits.push(`版本：${detail.version}`);
    const dateStr = formatCompactDate(entity.addedAt);
    if (dateStr) subBits.push(`导入：${dateStr}`);
    if (subBits.length > 0) {
      metaCol.append(el('div', 'stm-charlib-preview-sub', subBits.join(' · ')));
    }

    // 随手归类文件夹 + 置顶快捷控制
    const quickControls = el('div', 'stm-charlib-preview-controls');
    const folderWrap = el('label', 'stm-charlib-preview-folder-wrap');
    folderWrap.append(createIconNode(doc, 'folder', 'stm-inline-svg'));
    const folderSel = el('select', 'stm-charlib-select stm-charlib-preview-folder-select');
    folderSel.setAttribute('aria-label', '所属文件夹');
    const unfiledOpt = el('option', '', '未分类');
    unfiledOpt.value = '';
    folderSel.append(unfiledOpt);
    for (const f of flattenedFolders) {
      const opt = el('option', '', f.indentLabel);
      opt.value = f.id;
      folderSel.append(opt);
    }
    folderSel.value = currentFolderId;
    folderSel.addEventListener('change', () => {
      try {
        const nextFolderId = folderSel.value;
        runSharedMutation(() => assignEntitiesToFolder(ctx, [entity.key], nextFolderId));
        const targetName =
          flattenedFolders.find(f => f.id === nextFolderId)?.pathLabel || '未分类';
        toastMessage(`已移入「${targetName}」`, 'success');
        render();
      } catch (err) {
        toastMessage(err?.message || '移动失败', 'warning');
      }
    });
    folderWrap.append(folderSel);

    const pinBtn = el('button', `stm-pill-btn stm-charlib-pin-btn${isPinned ? ' is-active' : ''}`);
    pinBtn.type = 'button';
    pinBtn.append(
      createIconNode(doc, 'pin', 'stm-inline-svg'),
      el('span', '', isPinned ? '已置顶' : '置顶'),
    );
    pinBtn.addEventListener('click', () => {
      const next = runSharedMutation(() => toggleEntityPinned(ctx, entity.key));
      toastMessage(next ? '已置顶（同步至书架）' : '已取消置顶', 'info');
      render();
    });

    quickControls.append(folderWrap, pinBtn);
    metaCol.append(quickControls);

    if (entity.tags.length > 0) {
      const tagRow = el('div', 'stm-charlib-preview-tags');
      for (const tg of entity.tags) {
        const chip = el('button', 'stm-charlib-tag-pill', `#${tg}`);
        chip.type = 'button';
        chip.title = `按标签「${tg}」筛选卡库`;
        chip.addEventListener('click', () => {
          activeTag = tg;
          tagBarOpen = true;
          previewEntityKey = '';
          render();
        });
        tagRow.append(chip);
      }
      metaCol.append(tagRow);
    }

    hero.append(cover, metaCol);
    body.append(hero);

    // 存档记录与快捷新开存档（直接选择历史存档切入，无需先切卡再翻菜单）
    const chatState = previewChatsCache.get(entity.key) || {
      loading: false,
      loaded: false,
      chats: [],
      error: '',
    };
    const chatsSec = el('div', 'stm-charlib-preview-section stm-charlib-chats-section');
    const chatsHead = el('div', 'stm-charlib-preview-sec-head');
    const chatsTitle = el(
      'div',
      'stm-charlib-preview-sec-title',
      chatState.loaded && !chatState.error
        ? `存档记录 (${chatState.chats.length})`
        : '存档记录',
    );
    const chatsHeadRight = el('div', 'stm-charlib-chats-actions');
    const newChatBtn = el('button', 'stm-pill-btn stm-charlib-new-chat-btn');
    newChatBtn.type = 'button';
    newChatBtn.title = `为「${entity.name}」新开一条空白存档`;
    newChatBtn.disabled = openingEntityBusy;
    newChatBtn.append(
      createIconNode(doc, 'plus', 'stm-inline-svg'),
      el('span', '', '新开存档'),
    );
    newChatBtn.addEventListener('click', () => {
      void openEntityChatAction(entity, { startNew: true }, newChatBtn);
    });
    chatsHeadRight.append(newChatBtn);
    chatsHead.append(chatsTitle, chatsHeadRight);
    chatsSec.append(chatsHead);

    if (chatState.loading) {
      chatsSec.append(el('div', 'stm-charlib-chats-hint', '正在读取该角色的存档记录…'));
    } else if (chatState.error) {
      const errRow = el('div', 'stm-charlib-chats-hint');
      errRow.append(el('span', '', `${chatState.error} `));
      const retryBtn = el('button', 'stm-ghost-link', '重试');
      retryBtn.type = 'button';
      retryBtn.addEventListener('click', () => {
        loadPreviewChats(entity, { force: true });
        render();
      });
      errRow.append(retryBtn);
      chatsSec.append(errRow);
    } else if (chatState.chats.length === 0) {
      chatsSec.append(
        el('div', 'stm-charlib-chats-hint', '暂无历史存档，可点右上角「新开存档」或底部按钮直接开始对话。'),
      );
    } else {
      const MAX_VISIBLE_CHATS = 5;
      const visibleChats = previewChatsExpanded
        ? chatState.chats
        : chatState.chats.slice(0, MAX_VISIBLE_CHATS);
      const chatList = el('div', 'stm-charlib-chat-list');
      for (const slot of visibleChats) {
        const slotBtn = el(
          'button',
          `stm-charlib-chat-row${slot.isCurrent ? ' is-current' : ''}`,
        );
        slotBtn.type = 'button';
        slotBtn.disabled = openingEntityBusy;
        slotBtn.title = slot.isCurrent
          ? `当前正在聊的存档：${slot.stem}`
          : `点击切换到存档「${slot.stem}」`;

        const rowTop = el('div', 'stm-charlib-chat-row-top');
        rowTop.append(
          createIconNode(doc, 'chat', 'stm-inline-svg'),
          el('span', 'stm-charlib-chat-name', slot.stem),
        );
        if (slot.isCurrent) {
          rowTop.append(el('span', 'stm-charlib-badge is-accent', '当前'));
        }

        const metaBits = [];
        if (slot.messageCount > 0) metaBits.push(`${slot.messageCount} 条`);
        const slotDate = formatCompactDate(slot.lastMesMs);
        if (slotDate) metaBits.push(slotDate);
        if (metaBits.length > 0) {
          rowTop.append(el('span', 'stm-charlib-chat-meta', metaBits.join(' · ')));
        }
        slotBtn.append(rowTop);

        if (slot.preview) {
          slotBtn.append(el('div', 'stm-charlib-chat-preview', slot.preview));
        }

        slotBtn.addEventListener('click', () => {
          if (slot.isCurrent) {
            close();
            return;
          }
          void openEntityChatAction(entity, { chatStem: slot.stem }, slotBtn);
        });
        chatList.append(slotBtn);
      }
      chatsSec.append(chatList);

      if (chatState.chats.length > MAX_VISIBLE_CHATS) {
        const moreBtn = el(
          'button',
          'stm-ghost-link stm-charlib-chats-more-btn',
          previewChatsExpanded
            ? '收起部分存档'
            : `展开全部 ${chatState.chats.length} 个存档`,
        );
        moreBtn.type = 'button';
        moreBtn.addEventListener('click', () => {
          previewChatsExpanded = !previewChatsExpanded;
          render();
        });
        chatsSec.append(moreBtn);
      }
    }
    body.append(chatsSec);

    if (detail?.shallow && previewLoadingKey === entity.key) {
      body.append(el('div', 'stm-charlib-preview-loading', '正在读取完整设定与开场白…'));
    }

    // 群聊成员列表
    if (entity.kind === 'group' && detail?.memberNames?.length > 0) {
      const sec = el('div', 'stm-charlib-preview-section');
      sec.append(el('div', 'stm-charlib-preview-sec-title', `群聊成员 (${detail.memberNames.length})`));
      const chips = el('div', 'stm-charlib-preview-tags');
      for (const memberName of detail.memberNames) {
        chips.append(el('span', 'stm-charlib-tag-pill is-static', memberName));
      }
      sec.append(chips);
      body.append(sec);
    }

    // 简介 / 设定摘要
    const descText = detail?.description || detail?.personality || detail?.scenario || '';
    if (descText) {
      const sec = el('div', 'stm-charlib-preview-section');
      sec.append(el('div', 'stm-charlib-preview-sec-title', entity.kind === 'group' ? '群聊简介' : '角色设定 / 简介'));
      sec.append(el('div', 'stm-charlib-preview-text', descText));
      body.append(sec);
    }

    // 开场白（支持切换备选开场白只读浏览）
    const greetings = Array.isArray(detail?.greetings) ? detail.greetings : [];
    if (greetings.length > 0) {
      const safeIdx = Math.max(0, Math.min(greetings.length - 1, previewGreetingIndex));
      previewGreetingIndex = safeIdx;
      const sec = el('div', 'stm-charlib-preview-section');
      const secHead = el('div', 'stm-charlib-preview-sec-head');
      secHead.append(
        el(
          'div',
          'stm-charlib-preview-sec-title',
          greetings.length > 1 ? `开场白（共 ${greetings.length} 条）` : '开场白',
        ),
      );
      if (greetings.length > 1) {
        const pager = el('div', 'stm-charlib-greeting-pager');
        const maxQuick = Math.min(greetings.length, 8);
        for (let i = 0; i < maxQuick; i += 1) {
          const gBtn = el(
            'button',
            `stm-charlib-greeting-tab${i === safeIdx ? ' is-active' : ''}`,
            i === 0 ? '默认' : `#${i + 1}`,
          );
          gBtn.type = 'button';
          gBtn.addEventListener('click', () => {
            previewGreetingIndex = i;
            render();
          });
          pager.append(gBtn);
        }
        if (greetings.length > maxQuick) {
          const nextBtn = el('button', 'stm-charlib-greeting-tab', `${safeIdx + 1}/${greetings.length} ›`);
          nextBtn.type = 'button';
          nextBtn.addEventListener('click', () => {
            previewGreetingIndex = (safeIdx + 1) % greetings.length;
            render();
          });
          pager.append(nextBtn);
        }
        secHead.append(pager);
      }
      sec.append(secHead, el('div', 'stm-charlib-preview-text', greetings[safeIdx]));
      body.append(sec);
    }

    // 作者备注
    if (detail?.creatorNotes) {
      const sec = el('div', 'stm-charlib-preview-section');
      sec.append(el('div', 'stm-charlib-preview-sec-title', '作者备注'));
      sec.append(el('div', 'stm-charlib-preview-text is-muted', detail.creatorNotes));
      body.append(sec);
    }

    if (!descText && greetings.length === 0 && !detail?.creatorNotes && entity.kind === 'char') {
      body.append(
        el(
          'div',
          'stm-charlib-preview-loading',
          detail?.shallow ? '该卡片为懒加载摘要，点下方切换即可载入完整内容。' : '该角色卡暂未填写简介或开场白。',
        ),
      );
    }

    dialogEl.append(body);

    // 3. 底部固定动作栏
    const footer = el('div', 'stm-charlib-footer');
    const stayBtn = el('button', 'stm-pill-btn stm-charlib-stay-btn', '留在当前聊天');
    stayBtn.type = 'button';
    stayBtn.addEventListener('click', () => close());

    const enterBtn = el(
      'button',
      `stm-pill-btn stm-charlib-primary-btn${isCurrent ? ' is-disabled' : ''}`,
      isCurrent ? '当前正在聊' : entity.kind === 'group' ? '进入此群聊' : '切换到此角色',
    );
    enterBtn.type = 'button';
    enterBtn.disabled = Boolean(isCurrent);
    if (!isCurrent) {
      enterBtn.addEventListener('click', () => void switchToEntity(entity, enterBtn));
    }

    footer.append(stayBtn, enterBtn);
    dialogEl.append(footer);
  }

  // ==========================================================================
  // 上下文内联面板：新建/重命名/移动/删除文件夹 + 批量移入文件夹（零原生弹窗）
  // ==========================================================================

  function buildInlinePanel(ctx, org, entities) {
    if (!inlinePanel) return null;
    const doc = globalThis.document;
    const box = el('div', 'stm-charlib-inline-panel');

    if (inlinePanel.type === 'create-folder' || inlinePanel.type === 'rename-folder') {
      const isCreate = inlinePanel.type === 'create-folder';
      const parentChain =
        isCreate && inlinePanel.parentId ? getFolderPath(org.folders, inlinePanel.parentId) : [];
      const currentFolder = !isCreate ? org.folderMap.get(inlinePanel.folderId) : null;
      const headingText = isCreate
        ? parentChain.length > 0
          ? `在「${parentChain.map(f => f.name).join(' / ')}」下新建子文件夹`
          : '新建顶层文件夹'
        : `重命名「${currentFolder?.name || ''}」`;

      box.append(el('div', 'stm-charlib-inline-title', headingText));

      const row = el('div', 'stm-charlib-inline-form');
      const input = el('input', 'stm-api-input stm-compact-input stm-charlib-inline-input');
      input.type = 'text';
      input.maxLength = 40;
      input.placeholder = isCreate ? '输入文件夹名称（1—40 字）' : '输入新名称';
      input.value = isCreate ? '' : currentFolder?.name || '';

      const submitBtn = el('button', 'stm-pill-btn stm-charlib-primary-btn', isCreate ? '创建' : '保存');
      submitBtn.type = 'button';
      const cancelBtn = el('button', 'stm-pill-btn', '取消');
      cancelBtn.type = 'button';

      const commit = () => {
        try {
          if (isCreate) {
            const created = runSharedMutation(() =>
              createSharedFolder(ctx, input.value, { parentId: inlinePanel.parentId || '' }),
            );
            const pendingMoveKeys = Array.isArray(inlinePanel.moveKeys) ? inlinePanel.moveKeys : [];
            if (pendingMoveKeys.length > 0) {
              const moved = runSharedMutation(() =>
                assignEntitiesToFolder(ctx, pendingMoveKeys, created.id),
              );
              selectedKeys.clear();
              toastMessage(`已新建「${created.name}」并移入 ${moved} 张卡`, 'success');
            } else {
              toastMessage(`已新建文件夹「${created.name}」`, 'success');
            }
          } else {
            const renamed = runSharedMutation(() =>
              renameSharedFolder(ctx, inlinePanel.folderId, input.value),
            );
            toastMessage(`已重命名为「${renamed.name}」`, 'success');
          }
          inlinePanel = null;
          render();
        } catch (err) {
          inlinePanel = { ...inlinePanel, error: err?.message || '保存失败' };
          render();
        }
      };

      submitBtn.addEventListener('click', commit);
      cancelBtn.addEventListener('click', () => {
        inlinePanel = null;
        render();
      });
      input.addEventListener('keydown', evt => {
        if (evt.key === 'Enter' && !evt.isComposing) {
          evt.preventDefault();
          commit();
        } else if (evt.key === 'Escape') {
          evt.preventDefault();
          evt.stopPropagation();
          inlinePanel = null;
          render();
        }
      });

      row.append(input, submitBtn, cancelBtn);
      box.append(row);
      if (inlinePanel.error) {
        box.append(el('div', 'stm-charlib-inline-error', inlinePanel.error));
      }
      queueMicrotask(() => {
        if (input.isConnected) input.focus?.({ preventScroll: true });
      });
      return box;
    }

    if (inlinePanel.type === 'move-folder') {
      const folder = org.folderMap.get(inlinePanel.folderId);
      if (!folder) return null;
      const excludeIds = getFolderDescendantIds(org.folders, folder.id);
      const candidates = listFlattenedFolderTree(org.folders, { excludeIds });

      const head = el('div', 'stm-charlib-inline-head');
      head.append(el('div', 'stm-charlib-inline-title', `移动文件夹「${folder.name}」到…`));
      const cancelBtn = el('button', 'stm-pill-btn', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        inlinePanel = null;
        render();
      });
      head.append(cancelBtn);
      box.append(head);

      const list = el('div', 'stm-charlib-move-list');
      const rootBtn = el(
        'button',
        `stm-charlib-move-opt${!folder.parentId ? ' is-current' : ''}`,
        '顶层目录（全部卡库）',
      );
      rootBtn.type = 'button';
      rootBtn.addEventListener('click', () => {
        try {
          runSharedMutation(() => moveSharedFolder(ctx, folder.id, ''));
          toastMessage(`已将「${folder.name}」移至顶层`, 'success');
          inlinePanel = null;
          render();
        } catch (err) {
          inlinePanel = { ...inlinePanel, error: err?.message || '移动失败' };
          render();
        }
      });
      list.append(rootBtn);

      for (const cand of candidates) {
        const opt = el(
          'button',
          `stm-charlib-move-opt${folder.parentId === cand.id ? ' is-current' : ''}`,
          cand.indentLabel,
        );
        opt.type = 'button';
        opt.title = cand.pathLabel;
        opt.addEventListener('click', () => {
          try {
            runSharedMutation(() => moveSharedFolder(ctx, folder.id, cand.id));
            toastMessage(`已将「${folder.name}」移入「${cand.pathLabel}」`, 'success');
            inlinePanel = null;
            render();
          } catch (err) {
            inlinePanel = { ...inlinePanel, error: err?.message || '移动失败' };
            render();
          }
        });
        list.append(opt);
      }

      box.append(list);
      if (inlinePanel.error) {
        box.append(el('div', 'stm-charlib-inline-error', inlinePanel.error));
      }
      return box;
    }

    if (inlinePanel.type === 'delete-folder') {
      const folder = org.folderMap.get(inlinePanel.folderId);
      if (!folder) return null;
      const stats = countFolderCards(entities, org, folder.id);
      const childCount = getChildFolders(org.folders, folder.id).length;
      const destHint = folder.parentId ? '上级文件夹' : '顶层 / 未分类';
      box.append(
        el('div', 'stm-charlib-inline-title', `删除文件夹「${folder.name}」？`),
        el(
          'div',
          'stm-charlib-inline-desc',
          `里面的 ${stats.directCount} 张直属卡${childCount > 0 ? `与 ${childCount} 个子文件夹` : ''}会自动安全上移到${destHint}，绝不会删除任何角色卡或聊天记录。`,
        ),
      );
      const actions = el('div', 'stm-charlib-inline-actions');
      const cancelBtn = el('button', 'stm-pill-btn', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        inlinePanel = null;
        render();
      });
      const delBtn = el('button', 'stm-pill-btn stm-charlib-danger-btn', '确认删除');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => {
        const res = runSharedMutation(() => deleteSharedFolder(ctx, folder.id));
        if (activeScope === folder.id) {
          activeScope = res.parentId || 'all';
        }
        inlinePanel = null;
        toastMessage(`已删除文件夹「${folder.name}」`, 'info');
        render();
      });
      actions.append(cancelBtn, delBtn);
      box.append(actions);
      return box;
    }

    if (inlinePanel.type === 'batch-move') {
      const keys = [...selectedKeys];
      const flattened = listFlattenedFolderTree(org.folders);
      const head = el('div', 'stm-charlib-inline-head');
      head.append(el('div', 'stm-charlib-inline-title', `将已选 ${keys.length} 张卡移入…`));
      const cancelBtn = el('button', 'stm-pill-btn', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => {
        inlinePanel = null;
        render();
      });
      head.append(cancelBtn);
      box.append(head);

      const list = el('div', 'stm-charlib-move-list');
      const unfiledBtn = el('button', 'stm-charlib-move-opt', '未分类（移出文件夹）');
      unfiledBtn.type = 'button';
      unfiledBtn.addEventListener('click', () => {
        const count = runSharedMutation(() => assignEntitiesToFolder(ctx, keys, ''));
        selectedKeys.clear();
        inlinePanel = null;
        toastMessage(`已将 ${count} 张卡移回「未分类」`, 'success');
        render();
      });
      list.append(unfiledBtn);

      for (const f of flattened) {
        const opt = el('button', 'stm-charlib-move-opt', f.indentLabel);
        opt.type = 'button';
        opt.title = f.pathLabel;
        opt.addEventListener('click', () => {
          const count = runSharedMutation(() => assignEntitiesToFolder(ctx, keys, f.id));
          selectedKeys.clear();
          inlinePanel = null;
          toastMessage(`已将 ${count} 张卡移入「${f.pathLabel}」`, 'success');
          render();
        });
        list.append(opt);
      }

      const newAndMoveBtn = el('button', 'stm-charlib-move-opt is-create');
      newAndMoveBtn.type = 'button';
      newAndMoveBtn.append(
        createIconNode(doc, 'folderplus', 'stm-inline-svg'),
        el('span', '', '新建文件夹并移入…'),
      );
      newAndMoveBtn.addEventListener('click', () => {
        inlinePanel = {
          type: 'create-folder',
          parentId: activeScope.startsWith('folder:') ? activeScope : '',
          moveKeys: keys,
        };
        render();
      });
      list.append(newAndMoveBtn);
      box.append(list);
      return box;
    }

    if (inlinePanel.type === 'batch-delete') {
      const entityMap = new Map(entities.map(e => [e.key, e]));
      const chosen = [...selectedKeys].map(k => entityMap.get(k)).filter(Boolean);
      const charTargets = chosen.filter(e => e.kind === 'char' && e.avatar);
      const groupTargets = chosen.filter(e => e.kind === 'group');
      const activeKey = getActiveEntityKey(ctx);
      const includesActive = Boolean(activeKey && charTargets.some(e => e.key === activeKey));

      box.classList.add('is-danger');

      if (charTargets.length === 0) {
        box.append(
          el('div', 'stm-charlib-inline-title', '暂无法批量删除所选项'),
          el(
            'div',
            'stm-charlib-inline-desc',
            '当前仅选中了群聊，角色卡库暂仅支持批量删除单人角色卡。',
          ),
        );
        const actions = el('div', 'stm-charlib-inline-actions');
        const closeBtn = el('button', 'stm-pill-btn', '知道了');
        closeBtn.type = 'button';
        closeBtn.addEventListener('click', () => {
          inlinePanel = null;
          render();
        });
        actions.append(closeBtn);
        box.append(actions);
        return box;
      }

      const previewNames = charTargets
        .slice(0, 6)
        .map(e => `「${e.name}」`)
        .join('、');
      const moreSuffix = charTargets.length > 6 ? ` 等共 ${charTargets.length} 张` : '';
      const notes = [`待删除：${previewNames}${moreSuffix}。删除后不可撤销。`];
      if (groupTargets.length > 0) {
        notes.push(`已自动跳过 ${groupTargets.length} 个群聊。`);
      }
      if (includesActive) {
        notes.push('包含当前正在聊的角色卡，删除后会自动安全退回首页。');
      }

      box.append(
        el('div', 'stm-charlib-inline-title', `确认批量删除这 ${charTargets.length} 张角色卡？`),
        el('div', 'stm-charlib-inline-desc', notes.join(' ')),
      );

      const checkLabel = el('label', 'stm-charlib-delete-opt');
      const checkInput = el('input', 'stm-charlib-delete-check');
      checkInput.type = 'checkbox';
      checkInput.checked = Boolean(inlinePanel.deleteChats);
      checkInput.addEventListener('change', () => {
        if (inlinePanel && inlinePanel.type === 'batch-delete') {
          inlinePanel.deleteChats = checkInput.checked;
        }
      });
      checkLabel.append(
        checkInput,
        el('span', '', '同时删除这些角色卡的全部聊天存档（不勾选则仅删卡、保留聊天记录）'),
      );
      box.append(checkLabel);

      const batchWorldDiag = inspectExclusiveCharacterWorldBooks(ctx, charTargets, { doc });
      let worldCheckInput = null;
      if (batchWorldDiag.exclusiveBooks.length > 0) {
        const previewBooks = batchWorldDiag.exclusiveBooks
          .slice(0, 3)
          .map(n => `《${n}》`)
          .join('、');
        const moreBooks =
          batchWorldDiag.exclusiveBooks.length > 3
            ? ` 等 ${batchWorldDiag.exclusiveBooks.length} 本`
            : '';
        const worldCheckLabel = el('label', 'stm-charlib-delete-opt');
        worldCheckInput = el('input', 'stm-charlib-delete-check stm-charlib-batch-delete-world-check');
        worldCheckInput.type = 'checkbox';
        worldCheckInput.checked = Boolean(inlinePanel.deleteWorlds);
        worldCheckInput.addEventListener('change', () => {
          if (inlinePanel && inlinePanel.type === 'batch-delete') {
            inlinePanel.deleteWorlds = worldCheckInput.checked;
          }
        });
        worldCheckLabel.append(
          worldCheckInput,
          el(
            'span',
            '',
            `同时删除这批卡独享的主世界书：${previewBooks}${moreBooks}（被保留卡或全局使用的世界书不受影响）`,
          ),
        );
        box.append(worldCheckLabel);
      } else if (batchWorldDiag.sharedBooks.length > 0) {
        box.append(
          el(
            'div',
            'stm-charlib-inline-desc',
            `注：所选卡关联的 ${batchWorldDiag.sharedBooks.length} 本主世界书仍被其他角色或全局复用，本次将全部保留。`,
          ),
        );
      }

      const actions = el('div', 'stm-charlib-inline-actions');
      const cancelBtn = el('button', 'stm-pill-btn', '取消');
      cancelBtn.type = 'button';
      const confirmBtn = el(
        'button',
        'stm-pill-btn stm-charlib-danger-btn stm-charlib-batch-delete-confirm-btn',
        `确认删除 (${charTargets.length})`,
      );
      confirmBtn.type = 'button';

      let batchDeleting = false;
      cancelBtn.addEventListener('click', () => {
        if (batchDeleting) return;
        inlinePanel = null;
        render();
      });
      confirmBtn.addEventListener('click', async () => {
        if (batchDeleting) return;
        batchDeleting = true;
        cancelBtn.disabled = true;
        checkInput.disabled = true;
        if (worldCheckInput) worldCheckInput.disabled = true;
        confirmBtn.disabled = true;
        confirmBtn.textContent = `正在删除 (0/${charTargets.length})…`;
        try {
          const result = await batchDeleteLibraryCharacterCards(ctx, charTargets, {
            deleteChats: checkInput.checked,
            deleteWorlds: Boolean(worldCheckInput?.checked),
            doc,
            store,
            onProgress: ({ done, total }) => {
              if (confirmBtn.isConnected) {
                confirmBtn.textContent = `正在删除 (${done}/${total})…`;
              }
            },
          });
          for (const k of result.deletedKeys) {
            selectedKeys.delete(k);
          }
          inlinePanel = null;
          if (selectedKeys.size === 0) {
            organizeMode = false;
          }
          const worldCountNote =
            Array.isArray(result.deletedWorlds) && result.deletedWorlds.length > 0
              ? `、同步清理 ${result.deletedWorlds.length} 本专属世界书`
              : '';
          if (result.failed.length > 0 && result.deletedCount > 0) {
            toastMessage(
              `已删除 ${result.deletedCount} 张角色卡${worldCountNote}，${result.failed.length} 张未能删除`,
              'warning',
            );
          } else if (result.deletedCount > 0) {
            toastMessage(
              `已批量删除 ${result.deletedCount} 张角色卡${worldCountNote}${
                checkInput.checked ? '（含聊天存档）' : '（聊天存档已保留）'
              }`,
              'success',
            );
          } else {
            toastMessage(result.failed[0]?.error || '未能删除所选角色卡', 'warning');
          }
          render();
        } catch (err) {
          batchDeleting = false;
          if (cancelBtn.isConnected) cancelBtn.disabled = false;
          if (checkInput.isConnected) checkInput.disabled = false;
          if (worldCheckInput?.isConnected) worldCheckInput.disabled = false;
          if (confirmBtn.isConnected) {
            confirmBtn.disabled = false;
            confirmBtn.textContent = `确认删除 (${charTargets.length})`;
          }
          toastMessage(err?.message || '批量删除失败，请刷新后重试', 'error');
        }
      });

      actions.append(cancelBtn, confirmBtn);
      box.append(actions);
      return box;
    }

    return null;
  }

  // ==========================================================================
  // 视图 A：角色卡库主浏览与多层整理视图
  // ==========================================================================

  function renderBrowseView(ctx, entities, org) {
    const doc = globalThis.document;
    const prefs = getPrefs();
    const activeKey = getActiveEntityKey(ctx);

    // 若当前所在的文件夹已在别处被删，安全回退至「全部」
    if (activeScope.startsWith('folder:') && !org.folderMap.has(activeScope)) {
      activeScope = 'all';
    }

    // 1. 顶栏（标题 + 快捷管理 + 视图切换 + 关闭 ×）
    const header = el('div', 'stm-charlib-header');
    const headerLeft = el('div', 'stm-charlib-header-left');
    headerLeft.append(
      createIconNode(doc, 'shelf', 'stm-charlib-title-icon'),
      el('strong', 'stm-charlib-title', '角色卡库'),
      el('span', 'stm-chip stm-charlib-count', `${entities.length}`),
    );

    const headerActions = el('div', 'stm-charlib-header-actions');

    const newFolderBtn = el('button', 'stm-pill-btn stm-charlib-head-btn');
    newFolderBtn.type = 'button';
    newFolderBtn.title = activeScope.startsWith('folder:')
      ? '在当前文件夹下新建子文件夹'
      : '新建文件夹（与角色书架同步）';
    newFolderBtn.append(
      createIconNode(doc, 'folderplus', 'stm-inline-svg'),
      el('span', 'stm-charlib-btn-label', '新建'),
    );
    newFolderBtn.addEventListener('click', () => {
      const parentId = activeScope.startsWith('folder:') ? activeScope : '';
      if (inlinePanel?.type === 'create-folder' && inlinePanel.parentId === parentId) {
        inlinePanel = null;
      } else {
        inlinePanel = { type: 'create-folder', parentId };
      }
      render();
    });

    const organizeBtn = el(
      'button',
      `stm-pill-btn stm-charlib-head-btn${organizeMode ? ' is-active' : ''}`,
      organizeMode ? '完成' : '整理',
    );
    organizeBtn.type = 'button';
    organizeBtn.title = '批量勾选角色卡移入文件夹或收藏';
    organizeBtn.addEventListener('click', () => {
      organizeMode = !organizeMode;
      if (!organizeMode) {
        selectedKeys.clear();
        if (inlinePanel?.type === 'batch-move') inlinePanel = null;
      }
      render();
    });

    const viewToggleBtn = el('button', 'stm-charlib-icon-btn');
    viewToggleBtn.type = 'button';
    viewToggleBtn.title = prefs.viewMode === 'grid' ? '切换为紧凑列表' : '切换为三列网格';
    viewToggleBtn.setAttribute('aria-label', viewToggleBtn.title);
    viewToggleBtn.append(
      createIconNode(doc, prefs.viewMode === 'grid' ? 'list' : 'grid', 'stm-inline-svg'),
    );
    viewToggleBtn.addEventListener('click', () => {
      updatePrefs({ viewMode: prefs.viewMode === 'grid' ? 'list' : 'grid' });
      render();
    });

    const refreshBtn = el(
      'button',
      `stm-charlib-icon-btn stm-charlib-refresh-btn${refreshingBusy ? ' is-spinning' : ''}`,
    );
    refreshBtn.type = 'button';
    refreshBtn.disabled = refreshingBusy;
    refreshBtn.title = '刷新角色卡库列表（同步最新导入或修改的角色卡）';
    refreshBtn.setAttribute('aria-label', '刷新角色卡库');
    refreshBtn.append(createIconNode(doc, 'refresh', 'stm-inline-svg'));
    refreshBtn.addEventListener('click', () => {
      void reloadCharacterLibraryFromHost();
    });

    const importBtn = el('button', 'stm-charlib-icon-btn');
    importBtn.type = 'button';
    importBtn.title = '导入角色卡（PNG / JSON / CHARX）';
    importBtn.setAttribute('aria-label', '导入角色卡');
    importBtn.append(createIconNode(doc, 'plus', 'stm-inline-svg'));
    importBtn.addEventListener('click', () => triggerCharacterImport(doc, onImportCharacter));

    headerActions.append(
      newFolderBtn,
      organizeBtn,
      viewToggleBtn,
      refreshBtn,
      importBtn,
      buildCloseButton(),
    );
    header.append(headerLeft, headerActions);
    dialogEl.append(header);

    // 2. 搜索 + 排序 + 标签筛选工具条
    const toolbar = el('div', 'stm-charlib-toolbar');

    const searchWrap = el('div', 'stm-charlib-search-wrap');
    searchWrap.append(createIconNode(doc, 'search', 'stm-charlib-search-icon'));
    const searchInput = el('input', 'stm-api-input stm-compact-input stm-charlib-search-input');
    searchInput.type = 'text';
    searchInput.placeholder = '搜索角色名、标签、备注或文件夹…';
    searchInput.value = searchQuery;

    const clearSearchBtn = el('button', 'stm-charlib-search-clear');
    clearSearchBtn.type = 'button';
    clearSearchBtn.title = '清空搜索';
    clearSearchBtn.setAttribute('aria-label', '清空搜索');
    clearSearchBtn.innerHTML = svgMarkup('close');
    clearSearchBtn.hidden = !searchQuery;
    searchWrap.append(searchInput, clearSearchBtn);

    const sortSel = el('select', 'stm-charlib-select stm-charlib-sort-select');
    sortSel.setAttribute('aria-label', '角色排序方式');
    for (const optDef of CHAR_LIBRARY_SORT_OPTIONS) {
      const opt = el('option', '', optDef.label);
      opt.value = optDef.value;
      sortSel.append(opt);
    }
    sortSel.value = prefs.sortMode;
    sortSel.addEventListener('change', () => {
      updatePrefs({ sortMode: sortSel.value });
      browseScrollTop = 0;
      render();
    });

    const { tags: allTags, untaggedCount } = collectAllLibraryTags(entities);
    const hasTagOptions = allTags.length > 0 || untaggedCount > 0;
    const tagToggleBtn = el(
      'button',
      `stm-pill-btn stm-charlib-tag-toggle${activeTag || tagBarOpen ? ' is-active' : ''}`,
      activeTag
        ? activeTag === CHAR_LIBRARY_NO_TAGS
          ? '无标签 ▾'
          : `#${activeTag} ▾`
        : '标签',
    );
    tagToggleBtn.type = 'button';
    tagToggleBtn.title = '按酒馆原生标签筛选';
    tagToggleBtn.hidden = !hasTagOptions;
    tagToggleBtn.addEventListener('click', () => {
      tagBarOpen = !tagBarOpen;
      render();
    });

    toolbar.append(searchWrap, sortSel);
    if (hasTagOptions) toolbar.append(tagToggleBtn);
    dialogEl.append(toolbar);

    // 可展开的酒馆标签筛选条
    if (hasTagOptions && tagBarOpen) {
      const tagStrip = el('div', 'stm-charlib-tag-strip');
      const allTagBtn = el(
        'button',
        `stm-charlib-chip${!activeTag ? ' is-active' : ''}`,
        '全部标签',
      );
      allTagBtn.type = 'button';
      allTagBtn.addEventListener('click', () => {
        activeTag = '';
        browseScrollTop = 0;
        render();
      });
      tagStrip.append(allTagBtn);

      for (const tg of allTags) {
        const btn = el(
          'button',
          `stm-charlib-chip${activeTag === tg.name ? ' is-active' : ''}`,
          `#${tg.name} (${tg.count})`,
        );
        btn.type = 'button';
        btn.addEventListener('click', () => {
          activeTag = activeTag === tg.name ? '' : tg.name;
          browseScrollTop = 0;
          render();
        });
        tagStrip.append(btn);
      }

      if (untaggedCount > 0) {
        const noneBtn = el(
          'button',
          `stm-charlib-chip${activeTag === CHAR_LIBRARY_NO_TAGS ? ' is-active' : ''}`,
          `无标签 (${untaggedCount})`,
        );
        noneBtn.type = 'button';
        noneBtn.addEventListener('click', () => {
          activeTag = activeTag === CHAR_LIBRARY_NO_TAGS ? '' : CHAR_LIBRARY_NO_TAGS;
          browseScrollTop = 0;
          render();
        });
        tagStrip.append(noneBtn);
      }
      dialogEl.append(tagStrip);
    }

    // 3. 范围快捷栏 / 多层文件夹面包屑导航
    const navBar = el('div', 'stm-charlib-nav');
    const favCount = entities.filter(e => org.favorites.has(e.key)).length;
    const unfiledCount = countFolderCards(entities, org, '').directCount;

    if (activeScope.startsWith('folder:')) {
      const pathChain = getFolderPath(org.folders, activeScope);
      const currentFolder = pathChain[pathChain.length - 1];

      const crumbRow = el('div', 'stm-charlib-breadcrumbs');
      const rootCrumb = el('button', 'stm-charlib-crumb', '全部卡库');
      rootCrumb.type = 'button';
      rootCrumb.addEventListener('click', () => {
        activeScope = 'all';
        inlinePanel = null;
        browseScrollTop = 0;
        render();
      });
      crumbRow.append(rootCrumb);

      for (let i = 0; i < pathChain.length; i += 1) {
        const node = pathChain[i];
        crumbRow.append(createIconNode(doc, 'chevronright', 'stm-charlib-crumb-sep'));
        const isLast = i === pathChain.length - 1;
        const crumbBtn = el(
          'button',
          `stm-charlib-crumb${isLast ? ' is-current' : ''}`,
          node.name,
        );
        crumbBtn.type = 'button';
        if (!isLast) {
          crumbBtn.addEventListener('click', () => {
            activeScope = node.id;
            inlinePanel = null;
            browseScrollTop = 0;
            render();
          });
        }
        crumbRow.append(crumbBtn);
      }

      const folderOps = el('div', 'stm-charlib-folder-ops');
      const subBtn = el('button', 'stm-charlib-mini-op', '+ 子文件夹');
      subBtn.type = 'button';
      subBtn.addEventListener('click', () => {
        inlinePanel = { type: 'create-folder', parentId: currentFolder.id };
        render();
      });

      const renameBtn = el('button', 'stm-charlib-mini-op', '改名');
      renameBtn.type = 'button';
      renameBtn.addEventListener('click', () => {
        inlinePanel = { type: 'rename-folder', folderId: currentFolder.id };
        render();
      });

      const moveBtn = el('button', 'stm-charlib-mini-op', '移动');
      moveBtn.type = 'button';
      moveBtn.title = '调整该文件夹所在上级目录';
      moveBtn.addEventListener('click', () => {
        inlinePanel = { type: 'move-folder', folderId: currentFolder.id };
        render();
      });

      const delBtn = el('button', 'stm-charlib-mini-op is-danger', '删除');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => {
        inlinePanel = { type: 'delete-folder', folderId: currentFolder.id };
        render();
      });

      folderOps.append(subBtn, renameBtn, moveBtn, delBtn);
      navBar.append(crumbRow, folderOps);
    } else {
      const scopeTabs = el('div', 'stm-charlib-scope-tabs');
      const defs = [
        { id: 'all', label: `全部 (${entities.length})` },
        { id: 'favorites', label: `★ 收藏 (${favCount})` },
        { id: 'unfiled', label: `未分类 (${unfiledCount})` },
      ];
      for (const def of defs) {
        const btn = el(
          'button',
          `stm-charlib-scope-tab${activeScope === def.id ? ' is-active' : ''}`,
          def.label,
        );
        btn.type = 'button';
        btn.addEventListener('click', () => {
          activeScope = def.id;
          inlinePanel = null;
          browseScrollTop = 0;
          render();
        });
        scopeTabs.append(btn);
      }
      navBar.append(scopeTabs);
    }
    dialogEl.append(navBar);

    // 上下文内联面板（新建/改名/移动/删除文件夹/批量移动）
    const inlineEl = buildInlinePanel(ctx, org, entities);
    if (inlineEl) {
      dialogEl.append(inlineEl);
    }

    // 4. 主体滚动区（子文件夹瓷砖 + 角色卡网格/列表，带 60 项分批懒加载）
    const body = el('div', 'stm-charlib-body');
    bodyScrollEl = body;

    const subfoldersHost = el('div', 'stm-charlib-subfolders-host');
    const cardsHost = el('div', 'stm-charlib-cards-host');
    body.append(subfoldersHost, cardsHost);
    dialogEl.append(body);

    let currentFiltered = [];
    let renderedCount = 0;
    let moreBtnEl = null;

    // 批量整理底栏动态同步函数
    let batchCountEl = null;
    let batchMoveBtn = null;
    let batchFavBtn = null;
    let batchDeleteBtn = null;
    const entityByKeyMap = new Map(entities.map(e => [e.key, e]));
    const syncBatchBarState = () => {
      const count = selectedKeys.size;
      let charCount = 0;
      for (const k of selectedKeys) {
        const hit = entityByKeyMap.get(k);
        if (hit && hit.kind === 'char' && hit.avatar) charCount += 1;
      }
      if (batchCountEl) batchCountEl.textContent = `已选 ${count} 张`;
      if (batchMoveBtn) batchMoveBtn.disabled = count === 0;
      if (batchFavBtn) batchFavBtn.disabled = count === 0;
      if (batchDeleteBtn) {
        batchDeleteBtn.disabled = charCount === 0;
        batchDeleteBtn.title =
          count > 0 && charCount === 0
            ? '仅支持批量删除单人角色卡'
            : '批量删除选中的角色卡（需二次确认）';
      }
    };

    const createGridCardNode = item => {
      const isCurrent = Boolean(activeKey && activeKey === item.key);
      const isFav = org.favorites.has(item.key);
      const isSelected = selectedKeys.has(item.key);

      const card = el(
        'div',
        `stm-charlib-card${isCurrent ? ' is-current' : ''}${isSelected ? ' is-selected' : ''}`,
      );
      card.dataset.entityKey = item.key;
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', item.name);

      const cover = el('div', 'stm-charlib-card-cover');
      cover.append(el('span', 'stm-charlib-cover-letter', [...item.name][0] || '角'));
      if (item.thumbUrl) {
        const img = el('img', 'stm-charlib-cover-img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.setAttribute('data-th-color-preserve', '1');
        img.src = item.thumbUrl;
        img.addEventListener('error', () => {
          if (item.fallbackThumbUrl && !img.dataset.stmThumbTried && img.src !== item.fallbackThumbUrl) {
            img.dataset.stmThumbTried = '1';
            img.src = item.fallbackThumbUrl;
            return;
          }
          img.remove();
        });
        cover.append(img);
      }

      // 左上角：整理态显示勾选圆圈；浏览态仅当前对话显示极小「当前」标签
      if (organizeMode) {
        const checkBadge = el('span', `stm-charlib-select-dot${isSelected ? ' is-checked' : ''}`);
        checkBadge.innerHTML = isSelected ? svgMarkup('check') : '';
        cover.append(checkBadge);
      } else if (isCurrent) {
        cover.append(el('span', 'stm-charlib-card-current', '当前'));
      } else if (item.kind === 'group') {
        cover.append(el('span', 'stm-charlib-card-kind', '群'));
      }

      // 右上角：轻星标（浏览态一键收藏/取消，不触发预览）
      if (!organizeMode) {
        const starBtn = el('button', `stm-charlib-card-star${isFav ? ' is-fav' : ''}`);
        starBtn.type = 'button';
        starBtn.title = isFav ? '取消收藏' : '收藏';
        starBtn.setAttribute('aria-label', starBtn.title);
        starBtn.setAttribute('aria-pressed', String(isFav));
        starBtn.innerHTML = svgMarkup('star');
        starBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          const nextFav = runSharedMutation(() => toggleEntityFavorite(ctx, item.key));
          if (nextFav) org.favorites.add(item.key);
          else org.favorites.delete(item.key);
          starBtn.classList.toggle('is-fav', nextFav);
          starBtn.setAttribute('aria-pressed', String(nextFav));
          starBtn.title = nextFav ? '取消收藏' : '收藏';
          if (activeScope === 'favorites' && !nextFav) {
            render();
          }
        });
        cover.append(starBtn);
      }

      const caption = el('div', 'stm-charlib-card-name', item.name);
      card.append(cover, caption);

      const activateCard = () => {
        if (organizeMode) {
          if (selectedKeys.has(item.key)) selectedKeys.delete(item.key);
          else selectedKeys.add(item.key);
          const nowSel = selectedKeys.has(item.key);
          card.classList.toggle('is-selected', nowSel);
          const dot = card.querySelector('.stm-charlib-select-dot');
          if (dot) {
            dot.classList.toggle('is-checked', nowSel);
            dot.innerHTML = nowSel ? svgMarkup('check') : '';
          }
          syncBatchBarState();
          return;
        }
        openPreview(item);
      };

      card.addEventListener('click', activateCard);
      card.addEventListener('keydown', evt => {
        if (evt.key === 'Enter' || evt.key === ' ') {
          evt.preventDefault();
          activateCard();
        }
      });

      return card;
    };

    const createListRowNode = item => {
      const isCurrent = Boolean(activeKey && activeKey === item.key);
      const isFav = org.favorites.has(item.key);
      const isSelected = selectedKeys.has(item.key);
      const assignedFolderId = org.assignments[item.key] || '';
      const folderChain = assignedFolderId ? getFolderPath(org.folders, assignedFolderId) : [];

      const row = el(
        'div',
        `stm-charlib-list-row${isCurrent ? ' is-current' : ''}${isSelected ? ' is-selected' : ''}`,
      );
      row.dataset.entityKey = item.key;
      row.tabIndex = 0;
      row.setAttribute('role', 'button');

      if (organizeMode) {
        const checkDot = el('span', `stm-charlib-list-check${isSelected ? ' is-checked' : ''}`);
        checkDot.innerHTML = isSelected ? svgMarkup('check') : '';
        row.append(checkDot);
      }

      const thumb = el('div', 'stm-charlib-list-thumb');
      thumb.append(el('span', 'stm-charlib-cover-letter', [...item.name][0] || '角'));
      if (item.thumbUrl) {
        const img = el('img', 'stm-charlib-cover-img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.setAttribute('data-th-color-preserve', '1');
        img.src = item.thumbUrl;
        img.addEventListener('error', () => {
          if (item.fallbackThumbUrl && !img.dataset.stmThumbTried && img.src !== item.fallbackThumbUrl) {
            img.dataset.stmThumbTried = '1';
            img.src = item.fallbackThumbUrl;
            return;
          }
          img.remove();
        });
        thumb.append(img);
      }

      const main = el('div', 'stm-charlib-list-main');
      const titleLine = el('div', 'stm-charlib-list-titleline');
      titleLine.append(el('strong', 'stm-charlib-list-name', item.name));
      if (isCurrent) {
        titleLine.append(el('span', 'stm-charlib-badge is-accent', '当前'));
      }
      if (folderChain.length > 0) {
        titleLine.append(
          el('span', 'stm-charlib-folder-badge', folderChain.map(f => f.name).join(' / ')),
        );
      }
      const dateTxt = formatCompactDate(item.addedAt);
      if (dateTxt) {
        titleLine.append(el('span', 'stm-charlib-list-date', dateTxt));
      }
      main.append(titleLine);

      if (item.note) {
        main.append(el('div', 'stm-charlib-list-note', item.note));
      }
      if (item.tags.length > 0) {
        const tagsWrap = el('div', 'stm-charlib-list-tags');
        for (const tg of item.tags.slice(0, 4)) {
          tagsWrap.append(el('span', 'stm-charlib-list-tag', `#${tg}`));
        }
        if (item.tags.length > 4) {
          tagsWrap.append(el('span', 'stm-charlib-list-tag', `+${item.tags.length - 4}`));
        }
        main.append(tagsWrap);
      }

      row.append(thumb, main);

      if (!organizeMode) {
        const actions = el('div', 'stm-charlib-list-actions');
        const starBtn = el('button', `stm-charlib-icon-btn stm-charlib-list-star${isFav ? ' is-fav' : ''}`);
        starBtn.type = 'button';
        starBtn.title = isFav ? '取消收藏' : '收藏';
        starBtn.innerHTML = svgMarkup('star');
        starBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          const nextFav = runSharedMutation(() => toggleEntityFavorite(ctx, item.key));
          if (nextFav) org.favorites.add(item.key);
          else org.favorites.delete(item.key);
          starBtn.classList.toggle('is-fav', nextFav);
          if (activeScope === 'favorites' && !nextFav) render();
        });

        const goBtn = el('button', 'stm-pill-btn stm-charlib-quick-go', isCurrent ? '当前' : '切换');
        goBtn.type = 'button';
        goBtn.disabled = isCurrent;
        goBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          void switchToEntity(item, goBtn);
        });

        actions.append(starBtn, goBtn);
        row.append(actions);
      }

      const activateRow = () => {
        if (organizeMode) {
          if (selectedKeys.has(item.key)) selectedKeys.delete(item.key);
          else selectedKeys.add(item.key);
          const nowSel = selectedKeys.has(item.key);
          row.classList.toggle('is-selected', nowSel);
          const dot = row.querySelector('.stm-charlib-list-check');
          if (dot) {
            dot.classList.toggle('is-checked', nowSel);
            dot.innerHTML = nowSel ? svgMarkup('check') : '';
          }
          syncBatchBarState();
          return;
        }
        openPreview(item);
      };

      row.addEventListener('click', activateRow);
      row.addEventListener('keydown', evt => {
        if (evt.key === 'Enter' || evt.key === ' ') {
          evt.preventDefault();
          activateRow();
        }
      });

      return row;
    };

    const gridOrListEl = el(
      'div',
      prefs.viewMode === 'list' ? 'stm-charlib-list' : 'stm-charlib-grid',
    );

    const appendNextChunk = () => {
      if (renderedCount >= currentFiltered.length) {
        moreBtnEl?.remove();
        moreBtnEl = null;
        return;
      }
      moreBtnEl?.remove();
      moreBtnEl = null;
      const targetEnd = Math.min(currentFiltered.length, browseVisibleLimit);
      for (let i = renderedCount; i < targetEnd; i += 1) {
        gridOrListEl.append(
          prefs.viewMode === 'list'
            ? createListRowNode(currentFiltered[i])
            : createGridCardNode(currentFiltered[i]),
        );
      }
      renderedCount = targetEnd;

      if (renderedCount < currentFiltered.length) {
        const moreBtn = el(
          'button',
          'stm-ghost-link stm-charlib-more-btn',
          `已显示 ${renderedCount} / ${currentFiltered.length} 张 · 下滑续载或点击展开更多`,
        );
        moreBtn.type = 'button';
        moreBtn.addEventListener('click', () => {
          browseVisibleLimit += CHUNK_STEP;
          appendNextChunk();
        });
        moreBtnEl = moreBtn;
        cardsHost.append(moreBtn);
      }
    };

    const renderDirectoryContent = ({ resetLimit = false } = {}) => {
      subfoldersHost.replaceChildren();
      cardsHost.replaceChildren();
      gridOrListEl.replaceChildren();
      moreBtnEl = null;
      renderedCount = 0;
      if (resetLimit || browseScrollTop <= 0) {
        browseVisibleLimit = CHUNK_STEP;
      } else {
        browseVisibleLimit = Math.max(CHUNK_STEP, browseVisibleLimit);
      }

      const trimmedQuery = searchQuery.trim();
      const showSubfolders =
        !trimmedQuery && !activeTag && (activeScope === 'all' || activeScope.startsWith('folder:'));

      const childFolders = showSubfolders
        ? getChildFolders(org.folders, activeScope.startsWith('folder:') ? activeScope : '')
        : [];

      if (childFolders.length > 0) {
        const folderGrid = el('div', 'stm-charlib-folder-grid');
        for (const folder of childFolders) {
          const stats = countFolderCards(entities, org, folder.id);
          const subCount = getChildFolders(org.folders, folder.id).length;
          const tile = el('button', 'stm-charlib-folder-tile');
          tile.type = 'button';
          tile.dataset.folderId = folder.id;
          tile.title = `${folder.name}（${stats.totalCount} 张卡${subCount > 0 ? ` · ${subCount} 个子文件夹` : ''}）`;

          const tileLeft = el('span', 'stm-charlib-folder-tile-left');
          tileLeft.append(
            createIconNode(doc, 'folder', 'stm-charlib-folder-icon'),
            el('span', 'stm-charlib-folder-name', folder.name),
          );
          const tileCount = el(
            'span',
            'stm-charlib-folder-count',
            subCount > 0 ? `${stats.totalCount} · ${subCount}夹` : `${stats.totalCount}`,
          );
          tile.append(tileLeft, tileCount);
          tile.addEventListener('click', () => {
            activeScope = folder.id;
            inlinePanel = null;
            browseScrollTop = 0;
            render();
          });
          folderGrid.append(tile);
        }
        subfoldersHost.append(folderGrid);
      }

      currentFiltered = filterAndSortLibraryEntities(entities, org, {
        scope: activeScope,
        tag: activeTag,
        query: trimmedQuery,
        sortMode: prefs.sortMode,
      });

      if (entities.length === 0) {
        cardsHost.append(
          el('div', 'stm-charlib-empty', '当前还没有导入任何角色卡，点右上角「＋」即可导入。'),
        );
        return;
      }

      if (currentFiltered.length === 0) {
        if (childFolders.length > 0 && activeScope.startsWith('folder:')) {
          cardsHost.append(
            el('div', 'stm-charlib-empty is-subtle', '当前目录直属卡片为空，点上方子文件夹进入查看，或用「整理」移入卡片。'),
          );
          return;
        }
        const emptyMsg = trimmedQuery
          ? `没有匹配「${trimmedQuery}」的角色或群聊`
          : activeScope === 'favorites'
            ? '还没有收藏任何角色卡，点卡片右上角星标即可收藏'
            : activeScope === 'unfiled'
              ? '所有角色卡都已经分好文件夹啦'
              : '这个分类下还没有角色卡';
        cardsHost.append(el('div', 'stm-charlib-empty', emptyMsg));
        return;
      }

      cardsHost.append(gridOrListEl);
      appendNextChunk();
    };

    body.addEventListener(
      'scroll',
      () => {
        browseScrollTop = body.scrollTop || 0;
        lastBrowseScrollAt = Date.now();
        if (
          renderedCount < currentFiltered.length &&
          body.scrollHeight > 0 &&
          body.scrollTop + body.clientHeight >= body.scrollHeight - 240
        ) {
          browseVisibleLimit += CHUNK_STEP;
          appendNextChunk();
        }
      },
      { passive: true },
    );

    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value;
      clearSearchBtn.hidden = !searchQuery;
      browseScrollTop = 0;
      renderDirectoryContent({ resetLimit: true });
    });

    clearSearchBtn.addEventListener('click', () => {
      searchQuery = '';
      searchInput.value = '';
      clearSearchBtn.hidden = true;
      browseScrollTop = 0;
      renderDirectoryContent({ resetLimit: true });
      searchInput.focus?.({ preventScroll: true });
    });

    renderDirectoryContent();

    // 5. 批量整理底部操作条（仅整理态显示）
    if (organizeMode) {
      const batchBar = el('div', 'stm-charlib-batch-bar');
      batchCountEl = el('span', 'stm-charlib-batch-count', `已选 ${selectedKeys.size} 张`);

      const batchActions = el('div', 'stm-charlib-batch-actions');
      const selectAllBtn = el('button', 'stm-pill-btn', '全选当前');
      selectAllBtn.type = 'button';
      selectAllBtn.addEventListener('click', () => {
        const allSelected =
          currentFiltered.length > 0 && currentFiltered.every(it => selectedKeys.has(it.key));
        if (allSelected) {
          for (const it of currentFiltered) selectedKeys.delete(it.key);
        } else {
          for (const it of currentFiltered) selectedKeys.add(it.key);
        }
        render();
      });

      batchMoveBtn = el('button', 'stm-pill-btn stm-charlib-primary-btn', '移入文件夹');
      batchMoveBtn.type = 'button';
      batchMoveBtn.disabled = selectedKeys.size === 0;
      batchMoveBtn.addEventListener('click', () => {
        if (selectedKeys.size === 0) return;
        inlinePanel = inlinePanel?.type === 'batch-move' ? null : { type: 'batch-move' };
        render();
      });

      batchFavBtn = el('button', 'stm-pill-btn', '批量收藏');
      batchFavBtn.type = 'button';
      batchFavBtn.disabled = selectedKeys.size === 0;
      batchFavBtn.addEventListener('click', () => {
        const keys = [...selectedKeys];
        if (keys.length === 0) return;
        const allFav = keys.every(k => org.favorites.has(k));
        const changed = runSharedMutation(() => batchSetEntityFavorite(ctx, keys, !allFav));
        toastMessage(
          !allFav
            ? `已批量收藏 ${changed || keys.length} 张卡`
            : `已取消收藏 ${changed || keys.length} 张卡`,
          'success',
        );
        render();
      });

      batchDeleteBtn = el(
        'button',
        'stm-pill-btn stm-charlib-danger-btn stm-charlib-batch-delete-btn',
        '批量删卡',
      );
      batchDeleteBtn.type = 'button';
      batchDeleteBtn.addEventListener('click', () => {
        if (selectedKeys.size === 0) return;
        inlinePanel =
          inlinePanel?.type === 'batch-delete'
            ? null
            : { type: 'batch-delete', deleteChats: false, deleteWorlds: false };
        render();
      });

      batchActions.append(selectAllBtn, batchFavBtn, batchMoveBtn, batchDeleteBtn);
      batchBar.append(batchCountEl, batchActions);
      syncBatchBarState();
      dialogEl.append(batchBar);
    }

    if (browseScrollTop > 0) {
      queueMicrotask(() => {
        if (body.isConnected) {
          body.scrollTop = browseScrollTop;
        }
      });
    }
  }

  function buildLibraryStateSignature(ctx, entities, org) {
    const prefs = getPrefs();
    const activeKey = getActiveEntityKey(ctx);
    const entSig = entities
      .map(e => `${e.key}|${e.name}|${e.lastTs || 0}|${e.addedAt || 0}|${(e.tags || []).join(',')}`)
      .join('\n');
    const folderSig = org.folders.map(f => `${f.id}:${f.parentId || ''}:${f.name}`).join('|');
    const favSig = [...org.favorites].sort().join(',');
    const pinSig = org.pinned.join(',');
    const assignSig = Object.entries(org.assignments)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(',');
    return [
      activeKey,
      previewEntityKey,
      prefs.sortMode,
      prefs.viewMode,
      folderSig,
      favSig,
      pinSig,
      assignSig,
      entSig,
    ].join('\u001f');
  }

  function render() {
    if (!dialogEl) return;
    const ctx = getContext?.();
    const entities = buildCharLibraryEntities(ctx, { doc: globalThis.document });
    const org = readSharedLibraryOrg(ctx);
    lastRenderedSignature = buildLibraryStateSignature(ctx, entities, org);

    dialogEl.replaceChildren();
    bodyScrollEl = null;

    if (previewEntityKey) {
      renderPreviewView(ctx, entities, org);
    } else {
      renderBrowseView(ctx, entities, org);
    }
  }

  function open(options = {}) {
    onBeforeOpen?.();
    ensureDom();
    if (!backdropEl || !dialogEl) return;

    if (typeof options?.scope === 'string' && options.scope) {
      activeScope = options.scope;
    }
    if (options?.resetPreview !== false) {
      previewEntityKey = '';
      previewGreetingIndex = 0;
    }
    inlinePanel = null;
    browseScrollTop = 0;
    browseVisibleLimit = CHUNK_STEP;
    isOpen = true;
    backdropEl.hidden = false;
    render();
    onOpenStateChange?.(true);
  }

  function close() {
    if (deferredRefreshTimer) {
      globalThis.clearTimeout(deferredRefreshTimer);
      deferredRefreshTimer = 0;
    }
    if (!isOpen) return;
    isOpen = false;
    inlinePanel = null;
    previewEntityKey = '';
    previewGreetingIndex = 0;
    previewChatsCache.clear();
    previewChatsExpanded = false;
    previewDeleteOpen = false;
    previewDeleteWithChats = false;
    previewDeleteWithWorld = false;
    previewDeleteBusy = false;
    organizeMode = false;
    selectedKeys.clear();
    lastRenderedSignature = '';
    if (backdropEl) {
      backdropEl.hidden = true;
    }
    dialogEl?.replaceChildren?.();
    bodyScrollEl = null;
    onOpenStateChange?.(false);
  }

  function closeTopmost() {
    if (!isOpen) return false;
    if (inlinePanel) {
      inlinePanel = null;
      render();
      return true;
    }
    if (previewDeleteOpen) {
      previewDeleteOpen = false;
      previewDeleteWithChats = false;
      render();
      return true;
    }
    if (previewEntityKey) {
      exitPreview();
      return true;
    }
    close();
    return true;
  }

  async function reloadCharacterLibraryFromHost() {
    if (refreshingBusy) return;
    refreshingBusy = true;
    const doc = globalThis.document;
    const btn = dialogEl?.querySelector?.('.stm-charlib-refresh-btn');
    if (btn) {
      btn.disabled = true;
      btn.classList.add('is-spinning');
    }
    try {
      const ctx = getContext?.();
      if (typeof ctx?.getCharacters === 'function') {
        await ctx.getCharacters();
      } else {
        const base = doc?.baseURI || globalThis.location?.href;
        if (base && /^https?:/i.test(base)) {
          const coreMod = await import(new URL('script.js', base).href).catch(() => null);
          if (typeof coreMod?.getCharacters === 'function') {
            await coreMod.getCharacters();
          }
        }
      }
      if (typeof ctx?.getGroups === 'function') {
        await ctx.getGroups().catch(() => {});
      }
      await refreshHostWorldInfoList({ getContext, doc }).catch(() => {});
      previewChatsCache.clear();
      lastRenderedSignature = '';
      const latestCtx = getContext?.();
      const latestEntities = buildCharLibraryEntities(latestCtx, { doc });
      if (isOpen && dialogEl) {
        render();
      }
      toastMessage(`已刷新角色卡库（共 ${latestEntities.length} 张）`, 'success');
    } catch (err) {
      toastMessage(err?.message || '刷新角色卡库失败，请稍后重试', 'warning');
    } finally {
      refreshingBusy = false;
      const curBtn = dialogEl?.querySelector?.('.stm-charlib-refresh-btn');
      if (curBtn) {
        curBtn.disabled = false;
        curBtn.classList.remove('is-spinning');
      }
    }
  }

  function refresh({ force = false } = {}) {
    if (!isOpen || !dialogEl) return;
    const doc = globalThis.document;
    const activeEl = doc?.activeElement;
    // 中文输入法焦点铁律：正在弹窗内输入搜索或新建文件夹名称时绝不打断焦点
    if (
      activeEl &&
      dialogEl.contains?.(activeEl) &&
      (activeEl.tagName === 'INPUT' ||
        activeEl.tagName === 'TEXTAREA' ||
        activeEl.tagName === 'SELECT')
    ) {
      return;
    }

    const ctx = getContext?.();
    const entities = buildCharLibraryEntities(ctx, { doc });
    const org = readSharedLibraryOrg(ctx);
    const nextSig = buildLibraryStateSignature(ctx, entities, org);
    // 状态签名未变时零重建：彻底杜绝「活跃时长统计 / 聊天统计」等后台定时触发 SETTINGS_UPDATED 导致 900+ 角色卡库浏览途中被清空重置并回弹顶部！
    if (!force && nextSig === lastRenderedSignature) {
      return;
    }

    // 正在手指惯性滚动列表时延后重绘，避免打断滑动手势
    if (!force && !previewEntityKey && Date.now() - lastBrowseScrollAt < 480) {
      if (!deferredRefreshTimer) {
        deferredRefreshTimer = globalThis.setTimeout(() => {
          deferredRefreshTimer = 0;
          refresh();
        }, 500);
      }
      return;
    }

    render();
  }

  function destroy() {
    close();
    while (cleanups.length) {
      const off = cleanups.pop();
      off?.();
    }
    backdropEl?.remove();
    backdropEl = null;
    dialogEl = null;
    bodyScrollEl = null;
  }

  return {
    isOpen: () => isOpen,
    open,
    close,
    closeTopmost,
    toggle: options => (isOpen ? close() : open(options)),
    refresh,
    destroy,
  };
}
