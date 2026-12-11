/**
 * SillyTavern 伴侣 (st-mate) · 通用长文本全屏阅读/编辑弹窗 (fullscreen-text-modal.js)
 * 用途：
 * - 保持世界书条目正文与预设提示词正文在列表内的原位输入框固定高度（避免拉得过长滑回顶部痛苦）；
 * - 点击右上角「全屏」按钮弹出高专注大屏编辑浮层，实时双向同步回原位输入框与自动落盘队列；
 * - 兼容中文输入法组合态 (IME composition)、Esc 快捷退出、点击遮罩安全关闭。
 */

import { createIconNode } from './icons.js?v=0.9.109';

function countChars(text) {
  return [...String(text ?? '')].length;
}

/**
 * 打开全屏文本编辑弹窗，返回 `{ overlay, textarea, close }` 句柄。
 */
export function openFullscreenTextEditor({
  doc = globalThis.document,
  title = '全屏编辑',
  subtitle = '',
  value = undefined,
  initialValue = '',
  placeholder = '',
  unitLabel = '字',
  autoFocus = false,
  onInput = null,
  onCommit = null,
  onClose = null,
} = {}) {
  if (!doc?.body) return null;
  const resolvedValue = String(value !== undefined && value !== null ? value : initialValue ?? '');

  const existing = doc.getElementById?.('stm-fs-editor-overlay');
  if (existing) {
    try {
      if (typeof existing.close === 'function' && existing.open) {
        existing.close();
      }
    } catch {
      // ignore
    }
    existing.remove();
  }

  const el = (tag, className = '', text = '') => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  // 使用原生 <dialog>（showModal 顶层渲染），彻底免疫主题 z-index、body transform 与移动端毛玻璃合成层吞显问题
  const overlay = el('dialog', 'stm-fs-editor-overlay');
  overlay.id = 'stm-fs-editor-overlay';
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', title || '全屏编辑');
  const openedAt = Date.now();

  const sheet = el('div', 'stm-fs-editor-sheet');

  const head = el('header', 'stm-fs-editor-head');
  const titleBox = el('div', 'stm-fs-editor-title-box');
  titleBox.append(el('strong', 'stm-fs-editor-title', title || '全屏编辑'));
  if (subtitle) {
    titleBox.append(el('span', 'stm-fs-editor-sub', subtitle));
  }

  const headRight = el('div', 'stm-fs-editor-head-right');
  const countSpan = el('span', 'stm-fs-editor-count', `${countChars(resolvedValue)} ${unitLabel}`);
  const doneBtn = el('button', 'stm-fs-editor-done-btn');
  doneBtn.type = 'button';
  doneBtn.append(
    createIconNode(doc, 'check', 'stm-inline-svg'),
    el('span', '', '完成'),
  );
  headRight.append(countSpan, doneBtn);
  head.append(titleBox, headRight);

  const textarea = el('textarea', 'stm-fs-editor-textarea');
  textarea.value = resolvedValue;
  if (placeholder) textarea.placeholder = placeholder;
  textarea.setAttribute('aria-label', title || '正文内容');

  let composing = false;
  let closed = false;

  const updateCount = () => {
    countSpan.textContent = `${countChars(textarea.value)} ${unitLabel}`;
  };

  const emitInput = ({ force = false } = {}) => {
    updateCount();
    if (!force && composing) return;
    onInput?.(textarea.value);
  };

  textarea.addEventListener('compositionstart', () => {
    composing = true;
  });
  textarea.addEventListener('compositionend', () => {
    composing = false;
    emitInput({ force: true });
  });
  textarea.addEventListener('input', () => {
    emitInput({ force: false });
  });

  const onKeyDown = evt => {
    if (evt.key === 'Escape') {
      evt.preventDefault();
      evt.stopPropagation();
      close();
    }
  };

  const close = () => {
    if (closed) return;
    closed = true;
    doc.removeEventListener?.('keydown', onKeyDown, true);
    try {
      textarea.blur?.();
    } catch {
      // ignore blur errors in headless DOM
    }
    emitInput({ force: true });
    onCommit?.(textarea.value);
    try {
      if (typeof overlay.close === 'function' && overlay.open) {
        overlay.close();
      }
    } catch {
      // ignore
    }
    overlay.remove();
    onClose?.(textarea.value);
  };
  overlay.__stmCloseFullscreenEditor = close;

  overlay.addEventListener?.('cancel', evt => {
    evt.preventDefault?.();
    close();
  });

  doneBtn.addEventListener('click', evt => {
    evt.preventDefault();
    evt.stopPropagation();
    close();
  });

  overlay.addEventListener?.('touchstart', evt => evt.stopPropagation(), { passive: true });
  overlay.addEventListener?.('mousedown', evt => evt.stopPropagation());
  overlay.addEventListener?.('pointerdown', evt => evt.stopPropagation());
  overlay.addEventListener('click', evt => {
    evt.stopPropagation();
    if (Date.now() - openedAt < 240) return;
    if (evt.target === overlay) {
      close();
    }
  });

  doc.addEventListener?.('keydown', onKeyDown, true);

  sheet.append(head, textarea);
  overlay.append(sheet);
  doc.body.append(overlay);

  if (typeof overlay.showModal === 'function') {
    try {
      overlay.showModal();
    } catch {
      overlay.setAttribute?.('open', '');
    }
  } else {
    overlay.setAttribute?.('open', '');
  }

  if (autoFocus) {
    try {
      textarea.focus?.();
    } catch {
      // ignore focus errors in headless DOM
    }
  }

  return { overlay, textarea, close };
}
