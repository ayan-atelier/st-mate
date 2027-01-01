/**
 * SillyTavern 伴侣 (st-mate) · 启动期魔法棒入口与纯享模式 Aa 药丸轻挂载器 (wand-entries.js)
 * 职责边界：
 * - 将启动期必须常驻 DOM 的魔法棒菜单项 (`#stm-wand-*`) 与全屏纯享模式悬浮 `Aa` 按钮 (`#stm-pure-aa-pill`)
 *   从 244KB 的 `settings-dialog.js` 与 183KB 的 `reader-dock.js` 中剥离为 ~5KB 轻模块；
 * - 真正点击入口时才按需动态加载完整工作台/设置弹窗，且无缝移交节点、杜绝重复绑定事件。
 */

import { hasActiveChatSelection } from '../core/env.js?v=1.1.11';
import { createIconNode, svgMarkup } from '../core/icons.js?v=1.0.8';

function createNode(doc, tag, className = '', text = '') {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function insertAfterNode(parent, anchor, node) {
  if (typeof anchor?.after === 'function') {
    anchor.after(node);
  } else if (typeof parent.insertBefore === 'function') {
    parent.insertBefore(node, anchor?.nextSibling || null);
  } else {
    parent.appendChild(node);
  }
}

function ensureWandEntry({ doc, wandMenu, id, iconName, label, onActivate, afterAnchor = null }) {
  let entry = doc.getElementById(id);
  const created = !entry;
  if (!entry) {
    entry = createNode(doc, 'div', 'list-group-item flex-container flexGap5 interactable');
    entry.id = id;
    entry.tabIndex = 0;
    entry.setAttribute('role', 'button');
    entry.append(
      createIconNode(doc, iconName, 'stm-inline-svg'),
      createNode(doc, 'span', '', label),
    );
  }

  entry.__stmWandAction = () => {
    if (wandMenu.style) wandMenu.style.display = 'none';
    onActivate?.();
  };

  if (!entry.__stmWandBound) {
    entry.__stmWandBound = true;
    entry.addEventListener('click', () => {
      entry.__stmWandAction?.();
    });
    entry.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        entry.__stmWandAction?.();
      }
    });
  }

  if (created) {
    if (afterAnchor) {
      insertAfterNode(wandMenu, afterAnchor, entry);
    } else if (typeof wandMenu.prepend === 'function') {
      wandMenu.prepend(entry);
    } else {
      wandMenu.appendChild(entry);
    }
  }
  return entry;
}

export function installWandFallbackEntries({
  doc = globalThis.document,
  store,
  onOpenSettings,
  onOpenReaderDock,
  onOpenCharLibrary,
  onOpenChatArchive,
  onOpenMusicFloat,
} = {}) {
  if (!doc || !store) return;

  const wandMenu = doc.getElementById('extensionsMenu');
  if (wandMenu) {
    const settingsEntry = ensureWandEntry({
      doc,
      wandMenu,
      id: 'stm-wand-entry',
      iconName: 'settings',
      label: 'SillyTavern 伴侣设置',
      onActivate: () => onOpenSettings?.(),
      afterAnchor: null,
    });

    const currentState = store.get();
    const shouldMountReaderWand = Boolean(
      currentState.shellEnabled &&
        currentState.modules?.reader !== false &&
        typeof onOpenReaderDock === 'function',
    );
    if (shouldMountReaderWand) {
      ensureWandEntry({
        doc,
        wandMenu,
        id: 'stm-wand-reader-entry',
        iconName: 'palette',
        label: '排版与背景',
        onActivate: () => onOpenReaderDock(),
        afterAnchor: settingsEntry,
      });
    } else {
      doc.getElementById('stm-wand-reader-entry')?.remove();
    }

    const shouldMountCharLibWand = Boolean(
      currentState.shellEnabled &&
        currentState.modules?.charLibrary !== false &&
        typeof onOpenCharLibrary === 'function',
    );
    doc.body?.classList?.toggle?.('stm-charlib-wand-active', shouldMountCharLibWand);
    if (shouldMountCharLibWand) {
      const anchor = doc.getElementById('stm-wand-reader-entry') || settingsEntry;
      ensureWandEntry({
        doc,
        wandMenu,
        id: 'stm-wand-charlib-entry',
        iconName: 'shelf',
        label: '角色卡库',
        onActivate: () => onOpenCharLibrary(),
        afterAnchor: anchor,
      });
    } else {
      doc.getElementById('stm-wand-charlib-entry')?.remove();
    }

    const shouldMountArchiveWand = Boolean(
      currentState.shellEnabled &&
        currentState.modules?.chatArchive !== false &&
        typeof onOpenChatArchive === 'function',
    );
    if (shouldMountArchiveWand) {
      const anchor =
        doc.getElementById('stm-wand-charlib-entry') ||
        doc.getElementById('stm-wand-reader-entry') ||
        settingsEntry;
      ensureWandEntry({
        doc,
        wandMenu,
        id: 'stm-wand-archive-entry',
        iconName: 'bookmark',
        label: '存档管理',
        onActivate: () => onOpenChatArchive(),
        afterAnchor: anchor,
      });
    } else {
      doc.getElementById('stm-wand-archive-entry')?.remove();
    }

    const shouldMountMusicWand = Boolean(
      currentState.shellEnabled &&
        currentState.modules?.musicPlayer === true &&
        typeof onOpenMusicFloat === 'function',
    );
    if (shouldMountMusicWand) {
      const anchor =
        doc.getElementById('stm-wand-archive-entry') ||
        doc.getElementById('stm-wand-charlib-entry') ||
        doc.getElementById('stm-wand-reader-entry') ||
        settingsEntry;
      ensureWandEntry({
        doc,
        wandMenu,
        id: 'stm-wand-music-entry',
        iconName: 'music',
        label: '背景音乐',
        onActivate: () => onOpenMusicFloat(),
        afterAnchor: anchor,
      });
    } else {
      doc.getElementById('stm-wand-music-entry')?.remove();
    }
  } else {
    doc.body?.classList?.remove?.('stm-charlib-wand-active');
  }

  // 扩展面板顶部的专属大横幅卡片统一由 extensions-tidy.js (#stm-ext-hero-card) 接管，清理旧折叠条防重复
  doc.getElementById('stm-ext-inline-drawer')?.remove();
}

export function removeWandFallbackEntries(doc = globalThis.document) {
  if (!doc) return;
  doc.getElementById('stm-wand-entry')?.remove();
  doc.getElementById('stm-wand-reader-entry')?.remove();
  doc.getElementById('stm-wand-charlib-entry')?.remove();
  doc.getElementById('stm-wand-archive-entry')?.remove();
  doc.getElementById('stm-wand-music-entry')?.remove();
  doc.body?.classList?.remove?.('stm-charlib-wand-active');
  doc.getElementById('stm-ext-inline-drawer')?.remove();
}

/**
 * 轻量维护全屏纯享模式悬浮 `Aa` 入口按钮 (`#stm-pure-aa-pill`)，无需提前解析 183KB `reader-dock.js`。
 */
export function syncPureReaderPill({
  doc = globalThis.document,
  getContext,
  store,
  onToggleReaderDock,
} = {}) {
  if (!doc?.body || !store) return null;
  const s = store.get();
  const hasChat = hasActiveChatSelection(getContext?.());
  const readerModuleEnabled = Boolean(s?.shellEnabled && s?.modules?.reader !== false);
  const showAaPill = Boolean(readerModuleEnabled && s?.pureReadingShowAaPill !== false);

  let purePillBtn = doc.getElementById('stm-pure-aa-pill');
  if (!showAaPill) {
    if (purePillBtn) purePillBtn.hidden = true;
    return purePillBtn || null;
  }

  if (!purePillBtn && !hasChat) {
    return null;
  }

  if (!purePillBtn) {
    purePillBtn = createNode(doc, 'button', 'stm-pure-aa-pill');
    purePillBtn.id = 'stm-pure-aa-pill';
    purePillBtn.type = 'button';
    purePillBtn.title = '页面排版与背景';
    purePillBtn.setAttribute('aria-label', '页面排版与背景');
    purePillBtn.innerHTML = svgMarkup('typography');
    doc.body.append(purePillBtn);
  }

  purePillBtn.hidden = !hasChat;
  purePillBtn.__stmOnToggle = onToggleReaderDock;
  if (!purePillBtn.__stmPurePillBound) {
    purePillBtn.__stmPurePillBound = true;
    purePillBtn.addEventListener('click', evt => {
      evt.preventDefault();
      evt.stopPropagation();
      purePillBtn.__stmOnToggle?.();
    });
  }
  return purePillBtn;
}

export function removePureReaderPill(doc = globalThis.document) {
  doc?.getElementById?.('stm-pure-aa-pill')?.remove();
}
