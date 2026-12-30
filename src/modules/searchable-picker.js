/**
 * ST伴侣 (st-mate) · 通用轻量原地可搜索选择器 (.stm-spicker)
 * 设计目的：
 * 1. 彻底替代条目数动辄数十至数百项的原生 <select>（避免安卓/TT/iOS 弹出占满全屏、无法搜索的系统单选菜单）；
 * 2. 展开时不自动聚焦输入框，绝不强行弹起手机软键盘；想筛选时再轻点搜索框即可按多关键词即时检索；
 * 3. 限高局部滚动、零外部依赖，兼容桌面端与窄屏移动端，也 100% 兼容 MiniDom 单测环境。
 */

import { createIconNode, svgMarkup } from '../core/icons.js?v=1.0.34';

export function createSearchablePicker({
  doc = globalThis.document,
  value = '',
  options = [],
  displayText = '',
  placeholder = '输入关键词筛选…',
  emptyText = '没有找到匹配项',
  ariaLabel = '选择项目',
  wrapperClassName = '',
  triggerClassName = '',
  disabled = false,
  onSelect = null,
  onInteract = null,
} = {}) {
  const el = (tag, cls = '', text = '') => {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text !== '') node.textContent = text;
    return node;
  };

  let currentValue = String(value ?? '');
  let panelOpen = false;
  let query = '';

  const normalizedOptions = (Array.isArray(options) ? options : []).map((opt, idx) => {
    const val = String(opt?.value ?? '');
    const label = String(opt?.label ?? val);
    const prefix = String(opt?.prefix ?? '');
    const badge = String(opt?.badge ?? '');
    const badgeTone = String(opt?.badgeTone ?? '');
    const group = String(opt?.group ?? '');
    const dotTone = String(opt?.dotTone ?? '');
    const haystack = [label, prefix, badge, group, String(opt?.searchText ?? '')]
      .join(' ')
      .toLowerCase();
    return {
      value: val,
      label,
      prefix,
      badge,
      badgeTone,
      group,
      dotTone,
      haystack,
      idx,
      raw: opt,
    };
  });

  const root = el('div', `stm-spicker${wrapperClassName ? ` ${wrapperClassName}` : ''}`);

  const triggerBtn = el(
    'button',
    `stm-spicker-trigger${triggerClassName ? ` ${triggerClassName}` : ''}`,
  );
  triggerBtn.type = 'button';
  triggerBtn.disabled = Boolean(disabled);
  triggerBtn.setAttribute('aria-label', ariaLabel);
  triggerBtn.setAttribute('aria-expanded', 'false');

  const selectedOption = normalizedOptions.find(o => o.value === currentValue) || null;
  const triggerTextEl = el(
    'span',
    'stm-spicker-trigger-text',
    displayText || selectedOption?.label || ariaLabel,
  );
  const caretWrap = el('span', 'stm-spicker-trigger-caret');
  caretWrap.setAttribute('aria-hidden', 'true');
  caretWrap.append(createIconNode(doc, 'chevron', 'stm-inline-svg'));
  triggerBtn.append(triggerTextEl, caretWrap);

  const panel = el('div', 'stm-spicker-panel');
  panel.hidden = true;

  const searchBar = el('div', 'stm-spicker-search-bar');
  const searchInput = el('input', 'stm-spicker-search-input');
  searchInput.type = 'search';
  searchInput.placeholder = placeholder;
  searchInput.setAttribute('aria-label', placeholder);

  const clearBtn = el('button', 'stm-spicker-clear', '清空');
  clearBtn.type = 'button';
  clearBtn.hidden = true;

  const countEl = el('span', 'stm-spicker-count');
  searchBar.append(searchInput, clearBtn, countEl);

  const listEl = el('div', 'stm-spicker-list');
  listEl.setAttribute('role', 'listbox');

  panel.append(searchBar, listEl);
  root.append(triggerBtn, panel);

  const setOpen = nextOpen => {
    panelOpen = Boolean(nextOpen) && !disabled;
    panel.hidden = !panelOpen;
    root.classList.toggle('is-open', panelOpen);
    triggerBtn.setAttribute('aria-expanded', String(panelOpen));
    if (panelOpen) {
      renderOptions();
    } else {
      query = '';
      searchInput.value = '';
    }
  };

  const renderOptions = () => {
    const rawQ = String(query || '').trim().toLowerCase();
    const tokens = rawQ ? rawQ.split(/\s+/).filter(Boolean) : [];
    const matched =
      tokens.length === 0
        ? normalizedOptions
        : normalizedOptions.filter(opt => tokens.every(tk => opt.haystack.includes(tk)));

    clearBtn.hidden = !rawQ;
    countEl.textContent = rawQ
      ? `命中 ${matched.length} / ${normalizedOptions.length}`
      : `共 ${normalizedOptions.length} 项`;

    listEl.replaceChildren();
    if (matched.length === 0) {
      listEl.append(el('div', 'stm-spicker-empty', emptyText));
      return;
    }

    for (const opt of matched) {
      const isSelected = opt.value === currentValue;
      const itemBtn = el('button', `stm-spicker-item${isSelected ? ' is-selected' : ''}`);
      itemBtn.type = 'button';
      itemBtn.setAttribute('role', 'option');
      itemBtn.setAttribute('aria-selected', String(isSelected));
      itemBtn.dataset.pickerValue = opt.value;

      const mainWrap = el('span', 'stm-spicker-item-main');
      if (opt.dotTone) {
        mainWrap.append(el('span', `stm-spicker-dot is-${opt.dotTone}`));
      }
      if (opt.prefix) {
        mainWrap.append(el('span', 'stm-spicker-item-prefix', opt.prefix));
      }
      mainWrap.append(el('span', 'stm-spicker-item-label', opt.label));

      const metaWrap = el('span', 'stm-spicker-item-meta');
      if (opt.group) {
        metaWrap.append(el('span', 'stm-spicker-tag', opt.group));
      }
      if (opt.badge) {
        metaWrap.append(
          el(
            'span',
            `stm-spicker-tag${opt.badgeTone ? ` is-${opt.badgeTone}` : ''}`,
            opt.badge,
          ),
        );
      }
      if (isSelected) {
        const checkWrap = el('span', 'stm-spicker-check');
        checkWrap.setAttribute('aria-hidden', 'true');
        checkWrap.innerHTML = svgMarkup('check');
        metaWrap.append(checkWrap);
      }

      itemBtn.append(mainWrap, metaWrap);
      itemBtn.addEventListener('click', evt => {
        evt?.stopPropagation?.();
        onInteract?.();
        currentValue = opt.value;
        triggerTextEl.textContent = opt.raw?.selectedDisplayText || opt.label;
        setOpen(false);
        onSelect?.(opt.value, opt.raw);
      });
      listEl.append(itemBtn);
    }
  };

  triggerBtn.addEventListener('click', evt => {
    evt?.stopPropagation?.();
    onInteract?.();
    setOpen(!panelOpen);
  });

  searchInput.addEventListener('click', evt => {
    evt?.stopPropagation?.();
    onInteract?.();
  });
  searchInput.addEventListener('input', () => {
    onInteract?.();
    query = searchInput.value || '';
    renderOptions();
  });
  searchInput.addEventListener('keydown', evt => {
    if (evt.key === 'Escape') {
      evt.preventDefault?.();
      evt.stopPropagation?.();
      setOpen(false);
    }
  });

  clearBtn.addEventListener('click', evt => {
    evt?.stopPropagation?.();
    onInteract?.();
    query = '';
    searchInput.value = '';
    renderOptions();
  });

  return {
    root,
    triggerBtn,
    panel,
    isOpen: () => panelOpen,
    close: () => setOpen(false),
    open: () => setOpen(true),
    getValue: () => currentValue,
  };
}
