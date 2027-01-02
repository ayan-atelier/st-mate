/**
 * ST伴侣 (st-mate) · 清爽阅读小工具：楼层目录（零 API 标题提取 + 搜索 + 书签 + 跳楼）与自动滚动（平滑阅读药丸）
 * 设计准则：
 * 1. 楼层目录挂在底栏「☰ 三横」菜单中，平时 0 图标占用；全本地扫描 context.chat，0 Token 消耗，跳楼自动配合流畅渲染窗口按需展开；
 * 2. 自动滚动从顶栏「Aa → 其它」一键触发，仅在运行时于屏幕右下角浮出单颗极简半透明药丸（暂停/调速/关闭），触屏/滚轮/切后台/到底自动暂停，绝不抢手。
 */

import { saveExportBlob } from '../core/file-saver.js?v=1.1.40';
import {
  buildFloorSnapshotFilename,
  captureStyledFloorSnapshot,
  deleteFloorSnapshot,
  getFloorSnapshot,
  listFloorSnapshots,
  saveFloorSnapshot,
  updateFloorSnapshotNote,
} from '../core/floor-snapshot-store.js?v=1.1.55';
import { createIconNode, svgMarkup } from '../core/icons.js?v=1.0.8';
import { copyTextSafely } from '../core/suite-guard.js?v=1.0.23';
import { closeAllNativeDrawers, toastMessage } from './host-actions.js?v=1.0.8';
import { detectHostChatVirtualization } from './perf-engine.js?v=1.1.16';

export const AUTOSCROLL_SPEEDS = Object.freeze([
  { id: 'slow', label: '慢', pxPerSec: 28 },
  { id: 'normal', label: '适中', pxPerSec: 52 },
  { id: 'fast', label: '快', pxPerSec: 88 },
  { id: 'turbo', label: '较快', pxPerSec: 136 },
]);

const BOOKMARK_META_KEY = 'stm_bookmarks';
const AUTOSCROLL_SPEED_STORAGE_KEY = 'stm_autoscroll_speed_idx_v1';
const CATALOG_SORT_STORAGE_KEY = 'stm_catalog_sort_v1';
const CATALOG_PAGE_SIZE_STORAGE_KEY = 'stm_catalog_page_size_v1';
const AUTOSCROLL_GPU_SEGMENT_MAX_PX = 1800;

export const CATALOG_PAGE_SIZES = Object.freeze([30, 50, 100, 0]);

/**
 * 探测宿主（如 TauriTavern ChatSurface）是否开启聊天 DOM 虚拟化。
 * 复用 perf-engine 的完整宿主探测（含 DOM 标记、虚拟容器与 API 契约）：
 * 虚拟化开启时严禁改写 `.mes` 的 classList 或点击 `#show_more_messages`，避免触发「关闭虚拟化」异常弹窗。
 */
export function isHostChatVirtualized(root = globalThis, doc = root?.document, ctx = null) {
  return detectHostChatVirtualization(root, doc, ctx);
}

/**
 * 纯函数：对楼层目录条目执行正序/倒序排列与分页切片。
 * `pageSize === 0` 表示不分页（全部展示）。
 */
export function paginateFloorCatalogItems(
  items = [],
  { sortOrder = 'asc', page = 1, pageSize = 50 } = {},
) {
  const list = Array.isArray(items) ? items : [];
  const safeOrder = sortOrder === 'desc' ? 'desc' : 'asc';
  const ordered = safeOrder === 'desc' ? [...list].reverse() : list;
  const totalItems = ordered.length;
  const rawSize = Number(pageSize);
  const safePageSize = CATALOG_PAGE_SIZES.includes(rawSize) ? rawSize : 50;

  if (safePageSize === 0 || totalItems === 0) {
    return {
      items: ordered,
      totalItems,
      totalPages: 1,
      currentPage: 1,
      pageSize: safePageSize,
      sortOrder: safeOrder,
      startIndex: 0,
      endIndex: totalItems,
    };
  }

  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const rawPage = Number(page);
  const currentPage = Number.isFinite(rawPage)
    ? Math.min(totalPages, Math.max(1, Math.floor(rawPage)))
    : 1;
  const startIndex = (currentPage - 1) * safePageSize;
  const endIndex = Math.min(totalItems, startIndex + safePageSize);
  return {
    items: ordered.slice(startIndex, endIndex),
    totalItems,
    totalPages,
    currentPage,
    pageSize: safePageSize,
    sortOrder: safeOrder,
    startIndex,
    endIndex,
  };
}

function clampSnippet(text, maxChars = 34) {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars).trim()}…`;
}

/**
 * 直接从内存 `ctx.chat[mesId]` 秒级读取任意楼层（含重Roll分支 swipes）的完整原文，
 * 无需等待远楼层 DOM 滚动加载或虚拟列表挂载。
 */
export function readChatFloorEditorData(ctx, mesId) {
  const chat = Array.isArray(ctx?.chat) ? ctx.chat : [];
  const numId = Number(mesId);
  if (!Number.isInteger(numId) || numId < 0 || numId >= chat.length) return null;
  const msg = chat[numId];
  if (!msg || typeof msg !== 'object') return null;
  const rawSwipes = Array.isArray(msg.swipes) && msg.swipes.length > 0 ? msg.swipes : null;
  const swipeCount = rawSwipes ? rawSwipes.length : 1;
  const rawSwipeIdx = Number(msg.swipe_id);
  const swipeIndex =
    rawSwipes && Number.isInteger(rawSwipeIdx) && rawSwipeIdx >= 0 && rawSwipeIdx < rawSwipes.length
      ? rawSwipeIdx
      : 0;
  const text =
    rawSwipes && typeof rawSwipes[swipeIndex] === 'string'
      ? rawSwipes[swipeIndex]
      : String(msg.mes ?? '');

  return {
    mesId: numId,
    totalFloors: chat.length,
    name: String(msg.name || (msg.is_user ? '我' : 'AI')).trim(),
    isUser: Boolean(msg.is_user),
    isHidden: Boolean(msg.is_system),
    sendDate: String(msg.send_date || '').trim(),
    swipes: rawSwipes ? rawSwipes.map(s => String(s ?? '')) : null,
    swipeIndex,
    swipeCount,
    text,
  };
}

/**
 * 直接写回 `ctx.chat[mesId]` 原文（同步对应 swipe 分支），并在该楼层刚好挂在当前 DOM 时顺手刷新画面，最后落盘保存。
 */
export async function applyChatFloorTextEdit(
  ctx,
  mesId,
  nextText,
  { swipeIndex = null, doc = globalThis.document } = {},
) {
  const chat = Array.isArray(ctx?.chat) ? ctx.chat : [];
  const numId = Number(mesId);
  if (!Number.isInteger(numId) || numId < 0 || numId >= chat.length) {
    return { ok: false, reason: 'invalid_mes_id' };
  }
  const msg = chat[numId];
  if (!msg || typeof msg !== 'object') {
    return { ok: false, reason: 'missing_message' };
  }

  const text = String(nextText ?? '');
  msg.mes = text;

  let resolvedSwipeIdx = 0;
  if (Array.isArray(msg.swipes) && msg.swipes.length > 0) {
    if (Number.isInteger(swipeIndex) && swipeIndex >= 0 && swipeIndex < msg.swipes.length) {
      resolvedSwipeIdx = swipeIndex;
    } else if (
      Number.isInteger(msg.swipe_id) &&
      msg.swipe_id >= 0 &&
      msg.swipe_id < msg.swipes.length
    ) {
      resolvedSwipeIdx = msg.swipe_id;
    }
    msg.swipes[resolvedSwipeIdx] = text;
    msg.swipe_id = resolvedSwipeIdx;
  }

  // 仅当该楼层此刻已挂载在 #chat DOM 中时同步刷新节点，绝不强行翻页/加载远楼层
  let domSynced = false;
  try {
    const chatEl = doc?.getElementById?.('chat');
    let mesEl = null;
    if (chatEl?.children) {
      for (const child of chatEl.children) {
        if (child?.classList?.contains?.('mes') && Number(child.getAttribute?.('mesid')) === numId) {
          mesEl = child;
          break;
        }
      }
    }
    if (mesEl) {
      if (typeof ctx.updateMessageBlock === 'function') {
        ctx.updateMessageBlock(numId, msg);
        domSynced = true;
      } else {
        const mesTextEl = mesEl.querySelector?.('.mes_text');
        if (mesTextEl) {
          if (typeof ctx.messageFormatting === 'function') {
            mesTextEl.innerHTML = ctx.messageFormatting(
              text,
              msg.name,
              Boolean(msg.is_system),
              Boolean(msg.is_user),
              numId,
            );
          } else {
            mesTextEl.textContent = text;
          }
          domSynced = true;
        }
      }
      if (Array.isArray(msg.swipes) && msg.swipes.length > 0) {
        const counter = mesEl.querySelector?.('.swipes-counter');
        if (counter) {
          counter.textContent = `${resolvedSwipeIdx + 1}/${msg.swipes.length}`;
        }
      }
    }
  } catch {
    // ignore DOM sync errors
  }

  try {
    const evtName = ctx?.eventTypes?.MESSAGE_EDITED || 'message_edited';
    ctx?.eventSource?.emit?.(evtName, numId);
  } catch {
    // ignore emit errors
  }

  try {
    if (typeof ctx?.saveChatConditional === 'function') {
      await ctx.saveChatConditional();
    } else if (typeof ctx?.saveChat === 'function') {
      await ctx.saveChat();
    }
  } catch (err) {
    return { ok: false, reason: 'save_failed', error: err };
  }

  return {
    ok: true,
    mesId: numId,
    text,
    swipeIndex: resolvedSwipeIdx,
    domSynced,
  };
}

function stripNonNarrativeBlocks(rawText) {
  let s = String(rawText ?? '');
  if (!s) return '';
  s = s
    .replace(/<!--[\s\S]*?-->/g, '\n')
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '\n')
    .replace(/<thinking\b[^>]*>[\s\S]*?<\/thinking>/gi, '\n')
    .replace(/<thought\b[^>]*>[\s\S]*?<\/thought>/gi, '\n')
    .replace(/<inner_thoughts?\b[^>]*>[\s\S]*?<\/inner_thoughts?>/gi, '\n')
    .replace(/<reasoning\b[^>]*>[\s\S]*?<\/reasoning>/gi, '\n')
    .replace(/<cot(?:_[a-z0-9_-]+)?\b[^>]*>[\s\S]*?<\/cot(?:_[a-z0-9_-]+)?>/gi, '\n')
    .replace(/<analysis\b[^>]*>[\s\S]*?<\/analysis>/gi, '\n')
    .replace(/<reflection\b[^>]*>[\s\S]*?<\/reflection>/gi, '\n')
    .replace(/<scratchpad\b[^>]*>[\s\S]*?<\/scratchpad>/gi, '\n')
    .replace(/<review\b[^>]*>[\s\S]*?<\/review>/gi, '\n')
    .replace(/<audit\b[^>]*>[\s\S]*?<\/audit>/gi, '\n')
    .replace(/<check(?:list)?\b[^>]*>[\s\S]*?<\/check(?:list)?>/gi, '\n')
    .replace(/<(?:logic|self|quality|content|safety|persona|consistency)_check\b[^>]*>[\s\S]*?<\/(?:logic|self|quality|content|safety|persona|consistency)_check>/gi, '\n')
    .replace(/<verify\b[^>]*>[\s\S]*?<\/verify>/gi, '\n')
    .replace(/<planning?\b[^>]*>[\s\S]*?<\/planning?>/gi, '\n')
    .replace(/<status(?:bar)?\b[^>]*>[\s\S]*?<\/status(?:bar)?>/gi, '\n')
    .replace(/<dream_scene\b[^>]*>[\s\S]*?<\/dream_scene>/gi, '\n')
    .replace(/<scene_(?:info|meta|header)\b[^>]*>[\s\S]*?<\/scene_(?:info|meta|header)>/gi, '\n')
    .replace(/<bbs_start\b[^>]*>[\s\S]*?<\/bbs_start>/gi, '\n')
    .replace(/<(?:date|time|location|weather)\b[^>]*>[\s\S]*?<\/(?:date|time|location|weather)>/gi, '\n')
    .replace(/<meta\b[^>]*>[\s\S]*?<\/meta>/gi, '\n')
    .replace(/<ooc\b[^>]*>[\s\S]*?<\/ooc>/gi, '\n')
    .replace(/<details\b[^>]*>[\s\S]*?<\/details>/gi, '\n')
    .replace(/<summary\b[^>]*>[\s\S]*?<\/summary>/gi, '\n')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '\n')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '\n')
    .replace(/<(?:多重审核|自我审核|审核|审校|自检|核查|思考|思考过程|推理|推理过程|思维链|内心独白|状态栏|属性栏|人物状态|系统提示|系统日志|系统记录|旁白注释)\b[^>]*>[\s\S]*?<\/(?:多重审核|自我审核|审核|审校|自检|核查|思考|思考过程|推理|推理过程|思维链|内心独白|状态栏|属性栏|人物状态|系统提示|系统日志|系统记录|旁白注释)>/gi, '\n');

  // 兼容预填 <think> 或中文审核/思考标签导致原始文本开头缺少起始标签、仅有闭合标签的预设输出
  const orphanCloseMatch = s.match(
    /<\/(?:think|thinking|thought|reasoning|cot|review|audit|(?:logic|self|quality|content|safety|persona|consistency)_check|多重审核|自我审核|审核|审校|思考|推理|思维链)\s*>/i,
  );
  if (orphanCloseMatch && typeof orphanCloseMatch.index === 'number') {
    const afterClose = s.slice(orphanCloseMatch.index + orphanCloseMatch[0].length);
    if (afterClose.trim().length > 0) {
      s = afterClose;
    }
  }

  s = s
    .replace(/```[\s\S]*?```/g, '\n')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
  return s;
}

/**
 * 从当前已渲染的 `.mes` DOM 节点提取可见正文文本：
 * - 自动跳过被预设/正则隐藏的元素（details/style/script/display:none/hidden/mes_reasoning），
 *   彻底杜绝正则隐藏的「多重审核」「状态栏」「内部思考」等文本透进楼层目录。
 */
export function extractVisibleDomMesText(mesNode) {
  if (!mesNode || typeof mesNode.querySelector !== 'function') return '';
  const textBox = mesNode.querySelector('.mes_text');
  if (!textBox) return '';
  if (typeof textBox.cloneNode === 'function') {
    const clone = textBox.cloneNode(true);
    if (typeof clone.querySelectorAll === 'function') {
      const hiddenNodes = clone.querySelectorAll(
        'details, summary, style, script, noscript, template, iframe, .mes_reasoning, .reasoning_details, [hidden], [aria-hidden="true"]',
      );
      for (const node of hiddenNodes) {
        node?.remove?.();
      }
      const styledNodes = clone.querySelectorAll('[style]');
      for (const node of styledNodes) {
        const inlineStyle = String(node?.getAttribute?.('style') || '').toLowerCase();
        if (/(?:^|;)\s*display\s*:\s*none\b/.test(inlineStyle) || /(?:^|;)\s*visibility\s*:\s*hidden\b/.test(inlineStyle)) {
          node?.remove?.();
        }
      }
    }
    if (typeof clone.innerHTML === 'string' && clone.innerHTML.trim()) {
      return stripNonNarrativeBlocks(clone.innerHTML).trim();
    }
    return String(clone.textContent || '').trim();
  }
  if (typeof textBox.innerText === 'string' && textBox.innerText.trim()) {
    return stripNonNarrativeBlocks(textBox.innerText).trim();
  }
  if (typeof textBox.innerHTML === 'string' && textBox.innerHTML.trim()) {
    return stripNonNarrativeBlocks(textBox.innerHTML).trim();
  }
  return String(textBox.textContent || '').trim();
}

function cleanInlineMarkdown(line) {
  return String(line || '')
    .replace(/^>+\s*/, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isMetadataHeaderLine(cleaned) {
  if (!cleaned) return true;
  if (/^(?:日期|时间|地点|位置|场景|天气|坐标|状态|当前时间|当前地点|当前位置|Date|Time|Location|Weather|Scene)\s*[:：]/i.test(cleaned)) {
    return true;
  }
  if (/^\d{4}\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}\s*日?(?:\s|$)/.test(cleaned)) {
    return true;
  }
  if (/^[\u4e00-\u9fa5A-Za-z0-9\s]{0,14}\d{2,4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日/.test(cleaned)) {
    return true;
  }
  if (/^(?:凌晨|清晨|早晨|早上|上午|中午|正午|午后|下午|傍晚|黄昏|晚上|夜晚|深夜|子时|丑时|寅时|卯时|辰时|巳时|午时|未时|申时|酉时|戌时|亥时)?\s*\d{1,2}:\d{2}(?:\s*(?:[-~—到至]\s*(?:凌晨|清晨|早晨|早上|上午|中午|正午|午后|下午|傍晚|黄昏|晚上|夜晚|深夜)?\s*\d{1,2}:\d{2}))?$/.test(cleaned)) {
    return true;
  }
  if (!/[。！？!?“”「」]/.test(cleaned) && (cleaned.match(/\s+[-—/·>]\s+/g) || []).length >= 2) {
    return true;
  }
  return false;
}

/**
 * 纯本地提取单楼目录标题（零 API 消耗）：
 * 1. 优先识别开头前 8 行内的 Markdown 标题、章节号（第X章/回/幕/Chapter）或非纯日期方括号场景头；
 * 2. 否则跳过分割线、杂项与顶部纯日期/时间/地点状态头行，截取正文第一句有效叙事。
 */
export function extractFloorCatalogTitle(rawMes, { isUser = false, name = '' } = {}) {
  const stripped = stripNonNarrativeBlocks(rawMes);
  const rawLines = stripped
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  const probeLimit = Math.min(rawLines.length, 8);
  for (let i = 0; i < probeLimit; i += 1) {
    const line = rawLines[i];
    const mdHeading = line.match(/^#{1,4}\s+(.+)$/);
    if (mdHeading) {
      const cleaned = cleanInlineMarkdown(mdHeading[1]);
      if (cleaned.length >= 2 && !isMetadataHeaderLine(cleaned)) {
        return { title: clampSnippet(cleaned, 36), hasHeading: true, plainText: stripped };
      }
    }

    const cleaned = cleanInlineMarkdown(line);
    if (!cleaned || cleaned.length < 2) continue;
    if (
      /^(?:第\s*[0-9一二三四五六七八九十百千万零两]+\s*[章回节幕卷集篇]|Chapter\s+\d+|Scene\s+\d+|序章|楔子|尾声|番外)/i.test(
        cleaned,
      )
    ) {
      return { title: clampSnippet(cleaned, 36), hasHeading: true, plainText: stripped };
    }

    const bracketScene = cleaned.match(/^[【\[「『]([^】\]」』]{3,48})[】\]」』]$/);
    if (bracketScene) {
      const inner = bracketScene[1].trim();
      if (inner.length >= 3 && !/审查|审核|自检|思考/.test(inner)) {
        return { title: clampSnippet(inner, 36), hasHeading: true, plainText: stripped };
      }
    }
  }

  let fallbackMetaLine = '';
  for (const line of rawLines) {
    const cleaned = cleanInlineMarkdown(line);
    if (!cleaned || cleaned.length <= 1) continue;
    if (/^[-_=*~·•—─═.\s]+$/.test(cleaned)) continue;
    if (isMetadataHeaderLine(cleaned)) {
      if (!fallbackMetaLine) fallbackMetaLine = cleaned;
      continue;
    }
    const firstSentence = cleaned.split(/(?<=[。！？!?])\s*/)[0] || cleaned;
    const chosen = firstSentence.length >= 6 ? firstSentence : cleaned;
    return { title: clampSnippet(chosen, 34), hasHeading: false, plainText: stripped };
  }

  if (fallbackMetaLine) {
    return { title: clampSnippet(fallbackMetaLine, 34), hasHeading: false, plainText: stripped };
  }

  const fallbackName = String(name || '').trim();
  const fallback = isUser
    ? `${fallbackName || '我'}的发言`
    : `${fallbackName || '角色'}的回复（无纯文本）`;
  return { title: fallback, hasHeading: false, plainText: stripped };
}

export function readChatBookmarks(ctx) {
  const raw = ctx?.chatMetadata?.[BOOKMARK_META_KEY];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const out = {};
  for (const [key, val] of Object.entries(raw)) {
    const idx = Number(key);
    if (!Number.isInteger(idx) || idx < 0) continue;
    out[String(idx)] = typeof val === 'string' ? val.trim().slice(0, 40) : '';
  }
  return out;
}

/**
 * 构建楼层目录列表，支持「仅剧情 / 全部 / 书签」过滤与楼层号/标题/正文关键词检索。
 */
export function buildFloorCatalogEntries(
  chat = [],
  { bookmarks = {}, filter = 'ai', query = '', domTextByMesId = null } = {},
) {
  const list = Array.isArray(chat) ? chat : [];
  const cleanBookmarks = bookmarks && typeof bookmarks === 'object' ? bookmarks : {};
  const allItems = [];

  for (let idx = 0; idx < list.length; idx += 1) {
    const msg = list[idx];
    if (!msg || typeof msg !== 'object') continue;
    const rawMes = typeof msg.mes === 'string' ? msg.mes : '';
    const isHidden = Boolean(msg.is_system);
    if (isHidden && !rawMes.trim()) continue;
    const isUser = Boolean(msg.is_user);
    const name = String(msg.name || (isUser ? '我' : '角色')).trim();
    const domVisible =
      domTextByMesId instanceof Map
        ? domTextByMesId.get(idx) || ''
        : domTextByMesId && typeof domTextByMesId === 'object'
          ? domTextByMesId[idx] || domTextByMesId[String(idx)] || ''
          : '';
    const sourceMes = typeof domVisible === 'string' && domVisible.trim() ? domVisible : rawMes;
    const { title: autoTitle, hasHeading, plainText } = extractFloorCatalogTitle(sourceMes, {
      isUser,
      name,
    });
    const bmKey = String(idx);
    const bookmarked = Object.prototype.hasOwnProperty.call(cleanBookmarks, bmKey);
    const bookmarkNote = bookmarked ? String(cleanBookmarks[bmKey] || '').trim() : '';
    const displayTitle = bookmarkNote || autoTitle;
    const hiddenTokens = isHidden ? ' 已隐藏 隐藏 hidden' : '';
    const searchHaystack = `${idx} #${idx} ${name} ${displayTitle} ${autoTitle}${hiddenTokens} ${plainText.slice(0, 600)}`.toLowerCase();

    allItems.push({
      mesId: idx,
      isUser,
      isHidden,
      name,
      autoTitle,
      hasHeading,
      bookmarked,
      bookmarkNote,
      displayTitle,
      searchHaystack,
    });
  }

  const aiCount = allItems.filter(it => !it.isUser).length;
  const bookmarkCount = allItems.filter(it => it.bookmarked).length;
  const hiddenCount = allItems.filter(it => it.isHidden).length;
  const effectiveFilter = filter === 'ai' && aiCount === 0 && allItems.length > 0 ? 'all' : filter;

  let filtered = allItems;
  if (effectiveFilter === 'ai') {
    filtered = allItems.filter(it => !it.isUser);
  } else if (effectiveFilter === 'bookmarked') {
    filtered = allItems.filter(it => it.bookmarked);
  }

  const q = String(query || '').trim().toLowerCase();
  if (q) {
    const numMatch = q.match(/^#?(\d+)$/);
    if (numMatch) {
      const targetNum = Number(numMatch[1]);
      filtered = filtered.filter(
        it => it.mesId === targetNum || it.searchHaystack.includes(q),
      );
    } else {
      filtered = filtered.filter(it => it.searchHaystack.includes(q));
    }
  }

  return {
    items: filtered,
    totalCount: allItems.length,
    aiCount,
    bookmarkCount,
    hiddenCount,
    effectiveFilter,
  };
}

let cachedHostBoundedJumpFn = null;
let hostBoundedJumpProbeDone = false;
let hostBoundedJumpProbePromise = null;

/**
 * 探测 TauriTavern (TT 2.5+) 宿主 `/script.js` 导出的官方虚拟化按楼层跳转入口
 * `jumpBoundedChatSurfaceToMessage(mesId)`（内部直连 ChatSurface.jumpToMessage -> virtual.force + scrollToIndex，
 * 且自动解除尾部跟随，彻底绕开超长楼层下 scrollHeight 动态膨胀导致比例估算不收敛的问题）。
 */
export async function resolveHostBoundedJumpFn({
  doc = globalThis.document,
  ctx = null,
  root = globalThis,
  coreModule = null,
} = {}) {
  if (typeof coreModule?.jumpBoundedChatSurfaceToMessage === 'function') {
    return coreModule.jumpBoundedChatSurfaceToMessage;
  }
  if (typeof ctx?.jumpBoundedChatSurfaceToMessage === 'function') {
    return ctx.jumpBoundedChatSurfaceToMessage;
  }
  const apiJump = root?.__TAURITAVERN__?.api?.chatSurface?.jumpToMessage;
  if (typeof apiJump === 'function') {
    return apiJump.bind(root.__TAURITAVERN__.api.chatSurface);
  }
  if (hostBoundedJumpProbeDone) {
    return cachedHostBoundedJumpFn;
  }
  if (!hostBoundedJumpProbePromise) {
    hostBoundedJumpProbePromise = (async () => {
      const candidates = [];
      const base = doc?.baseURI || root?.location?.href || globalThis.location?.href || '';
      if (base && /^(?:https?|tauri|capacitor|app):\/\//i.test(base)) {
        try {
          candidates.push(new URL('script.js', base).href);
        } catch {
          // ignore invalid base
        }
        candidates.push('/script.js');
      }
      const tried = new Set();
      for (const spec of candidates) {
        if (!spec || tried.has(spec)) continue;
        tried.add(spec);
        try {
          const mod = await import(spec);
          if (typeof mod?.jumpBoundedChatSurfaceToMessage === 'function') {
            cachedHostBoundedJumpFn = mod.jumpBoundedChatSurfaceToMessage;
            break;
          }
        } catch {
          // try next candidate
        }
      }
      hostBoundedJumpProbeDone = true;
      return cachedHostBoundedJumpFn;
    })();
  }
  return await hostBoundedJumpProbePromise;
}

function waitForFloorNodeMount(chatEl, numId, { root = globalThis, timeoutMs = 300 } = {}) {
  const immediate = queryFloorNodeInChat(chatEl, numId);
  if (immediate) return Promise.resolve(immediate);
  const win = root?.window || root || globalThis;
  const maxWait = Math.max(40, Number(timeoutMs) || 300);

  return new Promise(resolve => {
    let done = false;
    let observer = null;
    let pollTimer = 0;
    let stopTimer = 0;

    const finish = node => {
      if (done) return;
      done = true;
      observer?.disconnect?.();
      if (pollTimer) clearInterval(pollTimer);
      if (stopTimer) clearTimeout(stopTimer);
      resolve(node || queryFloorNodeInChat(chatEl, numId));
    };

    const check = () => {
      const hit = queryFloorNodeInChat(chatEl, numId);
      if (hit) finish(hit);
    };

    if (typeof win?.MutationObserver === 'function') {
      try {
        observer = new win.MutationObserver(check);
        observer.observe(chatEl, { childList: true, subtree: true });
      } catch {
        observer = null;
      }
    }

    pollTimer = setInterval(check, 20);
    stopTimer = setTimeout(() => finish(null), maxWait);
    if (typeof win?.requestAnimationFrame === 'function') {
      win.requestAnimationFrame(check);
    }
  });
}

function queryFloorNodeInChat(chatEl, numId) {
  if (!chatEl || !Number.isInteger(numId) || numId < 0) return null;
  const direct = chatEl.querySelector?.(`.mes[mesid="${numId}"]`);
  if (direct) return direct;
  const mesList =
    typeof chatEl.querySelectorAll === 'function'
      ? [...chatEl.querySelectorAll('.mes')]
      : chatEl.children
        ? [...chatEl.children]
        : [];
  return (
    mesList.find(
      n => n?.classList?.contains?.('mes') && Number(n?.getAttribute?.('mesid')) === numId,
    ) || null
  );
}

function resolveChatScrollContainer(chatEl) {
  if (!chatEl) return null;
  const selfMax = Math.round(Number(chatEl.scrollHeight || 0) - Number(chatEl.clientHeight || 0));
  if (selfMax > 2) return chatEl;
  if (chatEl.children && typeof chatEl.children.length === 'number') {
    for (let i = 0; i < chatEl.children.length; i += 1) {
      const child = chatEl.children[i];
      if (!child || child.classList?.contains?.('mes')) continue;
      const childMax = Math.round(Number(child.scrollHeight || 0) - Number(child.clientHeight || 0));
      if (childMax > 2) return child;
    }
  }
  return chatEl;
}

function writeChatScrollPosition(scrollEl, chatEl, ctx, top, behavior = 'auto') {
  const safeTop = Math.max(0, Math.round(Number(top) || 0));
  if (scrollEl === chatEl && typeof ctx?.scrollChatSurfaceTo === 'function') {
    try {
      ctx.scrollChatSurfaceTo({ top: safeTop, behavior });
      return;
    } catch {
      // fallback to standard scrollTo below
    }
  }
  if (typeof scrollEl?.scrollTo === 'function') {
    scrollEl.scrollTo({ top: safeTop, behavior });
  } else if (scrollEl) {
    scrollEl.scrollTop = safeTop;
  }
}

function readRenderedMesSnapshot(chatEl) {
  const renderedNodes =
    typeof chatEl?.querySelectorAll === 'function'
      ? [...chatEl.querySelectorAll('.mes')]
      : chatEl?.children
        ? [...chatEl.children]
        : [];
  const ids = [];
  let heightSum = 0;
  let heightCount = 0;
  for (const node of renderedNodes) {
    if (!node?.classList?.contains?.('mes')) continue;
    const id = Number(node.getAttribute?.('mesid'));
    if (!Number.isInteger(id) || id < 0) continue;
    ids.push(id);
    const h =
      Number(node.offsetHeight || 0) ||
      Number(node.getBoundingClientRect?.().height || 0);
    if (Number.isFinite(h) && h > 0) {
      heightSum += h;
      heightCount += 1;
    }
  }
  if (ids.length === 0) {
    return {
      ids: [],
      minId: -1,
      maxId: -1,
      avgFloorPx: 0,
      signature: 'empty',
    };
  }
  const minId = Math.min(...ids);
  const maxId = Math.max(...ids);
  return {
    ids,
    minId,
    maxId,
    avgFloorPx: heightCount > 0 ? Math.max(40, heightSum / heightCount) : 0,
    signature: `${minId}:${maxId}:${ids.length}`,
  };
}

/**
 * 兼容 TauriTavern (TT 2.5+) 聊天 DOM 虚拟化（ChatSurface / TanStack Virtual）与截断分页：
 * 1. 优先走 TT 官方宿主契约 `ctx.scrollChatSurfaceTo({ top, behavior: 'auto' })` 写入滚动位置，绝不与 ChatScrollAdapter 抢权；
 * 2. 每次跳转后通过 MutationObserver + 短轮询等待虚拟列表真正把新切片投影进 DOM，再读 minId/maxId，
 *    彻底杜绝异步投影未完成时误读旧切片导致区间被压死到 scrollTop=0 跳回聊天开头顶部的问题；
 * 3. 若滚到顶边（scrollTop<=2）仍见 minId > targetId 且存在 `#show_more_messages`，自动触发展开旧楼层再重新收敛；
 * 4. 若最终仍未能命中目标楼层，自动恢复起跳前的原始滚动位置，绝不把玩家丢在顶部。
 */
export async function locateVirtualizedFloorNode({
  chatEl,
  mesId,
  totalFloors = 0,
  maxIterations = 18,
  waitFrame = null,
  ctx = null,
  showMoreFn = null,
  settleTimeoutMs = 240,
  root = globalThis,
} = {}) {
  const numId = Number(mesId);
  if (!chatEl || !Number.isInteger(numId) || numId < 0) return null;

  const immediate = queryFloorNodeInChat(chatEl, numId);
  if (immediate) return immediate;

  const win = root?.window || root || globalThis;
  const doc = root?.document || globalThis.document;
  const scrollEl = resolveChatScrollContainer(chatEl);
  const initialScrollTop = Math.max(0, Math.round(Number(scrollEl?.scrollTop || 0)));

  const readMaxScroll = () =>
    Math.max(0, Math.round(Number(scrollEl?.scrollHeight || 0) - Number(scrollEl?.clientHeight || 0)));

  const dispatchScrollHint = () => {
    try {
      if (typeof scrollEl?.dispatchEvent === 'function' && typeof win?.Event === 'function') {
        scrollEl.dispatchEvent(new win.Event('scroll'));
      }
    } catch {
      // ignore synthetic scroll errors
    }
  };

  const waitOneTick = () =>
    new Promise(resolve => {
      if (typeof win?.requestAnimationFrame === 'function') {
        win.requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 16);
      }
    });

  const waitForProjection = async (prevSig, prevMaxScroll) => {
    if (typeof waitFrame === 'function') {
      await waitFrame();
      const hitNow = queryFloorNodeInChat(chatEl, numId);
      const snapNow = readRenderedMesSnapshot(chatEl);
      return {
        hit: hitNow,
        snap: snapNow,
        changed: Boolean(hitNow || snapNow.signature !== prevSig || readMaxScroll() !== prevMaxScroll),
      };
    }

    const deadline = Date.now() + Math.max(60, Number(settleTimeoutMs) || 240);
    return await new Promise(resolve => {
      let done = false;
      let observer = null;
      let pollTimer = 0;
      let finishTimer = 0;

      const finish = changed => {
        if (done) return;
        done = true;
        observer?.disconnect?.();
        if (pollTimer) clearInterval(pollTimer);
        if (finishTimer) clearTimeout(finishTimer);
        const hit = queryFloorNodeInChat(chatEl, numId);
        const snap = readRenderedMesSnapshot(chatEl);
        resolve({ hit, snap, changed: Boolean(changed || hit || snap.signature !== prevSig) });
      };

      const checkNow = () => {
        const hit = queryFloorNodeInChat(chatEl, numId);
        if (hit) {
          finish(true);
          return true;
        }
        const snap = readRenderedMesSnapshot(chatEl);
        if (snap.signature !== prevSig || readMaxScroll() !== prevMaxScroll) {
          // 投影切片已切换：再等一帧让虚拟列表完成尺寸测量与重排
          waitOneTick().then(() => finish(true));
          return true;
        }
        if (Date.now() >= deadline) {
          finish(false);
          return true;
        }
        return false;
      };

      if (typeof win?.MutationObserver === 'function') {
        try {
          observer = new win.MutationObserver(() => {
            checkNow();
          });
          observer.observe(chatEl, { childList: true, subtree: true });
        } catch {
          observer = null;
        }
      }

      pollTimer = setInterval(checkNow, 24);
      finishTimer = setTimeout(() => finish(false), Math.max(80, Number(settleTimeoutMs) || 240) + 20);
      waitOneTick().then(() => checkNow());
    });
  };

  const tryExpandTruncatedHistory = async neededCount => {
    const prevMax = readMaxScroll();
    const prevSnap = readRenderedMesSnapshot(chatEl);
    let triggered = false;
    if (typeof showMoreFn === 'function') {
      try {
        await Promise.resolve(showMoreFn(Math.max(1, neededCount)));
        triggered = true;
      } catch {
        // fallback to button click below
      }
    }
    if (!triggered) {
      const btn =
        chatEl.querySelector?.('#show_more_messages') ||
        doc?.getElementById?.('show_more_messages') ||
        null;
      if (btn && typeof btn.click === 'function') {
        btn.click();
        triggered = true;
      }
    }
    if (!triggered) return false;
    const waited = await waitForProjection(prevSnap.signature, prevMax);
    return Boolean(waited.changed || readMaxScroll() > prevMax || readRenderedMesSnapshot(chatEl).minId < prevSnap.minId);
  };

  let maxScroll = readMaxScroll();
  if (maxScroll <= 0) {
    const snap0 = readRenderedMesSnapshot(chatEl);
    if (snap0.minId > numId) {
      await tryExpandTruncatedHistory(snap0.minId - numId + 2);
      maxScroll = readMaxScroll();
    }
    const afterHit = queryFloorNodeInChat(chatEl, numId);
    if (afterHit) return afterHit;
    if (maxScroll <= 0) return null;
  }

  const knownTotal = Math.max(Number(totalFloors) || 0, numId + 1);
  let lowScroll = 0;
  let highScroll = maxScroll;
  let lowId = 0;
  let highId = Math.max(1, knownTotal - 1);

  let nextScroll =
    numId === 0
      ? 0
      : knownTotal > 1 && numId >= knownTotal - 1
        ? maxScroll
        : Math.round((numId / Math.max(1, knownTotal - 1)) * maxScroll);

  let lastTriedScroll = -1;
  let staleRetries = 0;
  let showMoreAttempts = 0;
  const rounds = Math.max(1, Math.min(30, Number(maxIterations) || 18));

  for (let step = 0; step < rounds; step += 1) {
    const targetTop = Math.max(0, Math.min(maxScroll, Math.round(nextScroll)));
    if (targetTop === lastTriedScroll && step > 0) {
      // 已停在同一处：若停在顶边且目标更靠前，尝试点一次「加载更多」展开被截断的早期楼层
      const curSnap = readRenderedMesSnapshot(chatEl);
      if (targetTop <= 2 && curSnap.minId > numId && showMoreAttempts < 6) {
        showMoreAttempts += 1;
        const expanded = await tryExpandTruncatedHistory(curSnap.minId - numId + 2);
        if (expanded) {
          const hitAfterExpand = queryFloorNodeInChat(chatEl, numId);
          if (hitAfterExpand) return hitAfterExpand;
          maxScroll = readMaxScroll();
          lowScroll = 0;
          highScroll = maxScroll;
          lowId = 0;
          highId = Math.max(1, knownTotal - 1);
          lastTriedScroll = -1;
          nextScroll =
            numId === 0 ? 0 : Math.round((numId / Math.max(1, knownTotal - 1)) * maxScroll);
          continue;
        }
      }
      break;
    }

    const beforeScroll = Math.max(0, Math.round(Number(scrollEl?.scrollTop || 0)));
    const beforeSnap = readRenderedMesSnapshot(chatEl);
    const beforeMax = maxScroll;

    lastTriedScroll = targetTop;
    writeChatScrollPosition(scrollEl, chatEl, ctx, targetTop, 'auto');
    dispatchScrollHint();

    const projected = await waitForProjection(beforeSnap.signature, beforeMax);
    if (projected.hit) return projected.hit;

    const prevMaxScroll = maxScroll;
    maxScroll = readMaxScroll();
    if (maxScroll !== prevMaxScroll && prevMaxScroll > 0) {
      const ratio = maxScroll / prevMaxScroll;
      lowScroll = Math.max(0, Math.min(maxScroll, Math.round(lowScroll * ratio)));
      highScroll = Math.max(lowScroll, Math.min(maxScroll, Math.round(highScroll * ratio)));
    } else {
      highScroll = Math.min(highScroll, maxScroll);
      lowScroll = Math.min(lowScroll, highScroll);
    }

    const snap = projected.snap;
    const curScroll = Math.max(0, Math.min(maxScroll, Math.round(Number(scrollEl?.scrollTop ?? targetTop))));

    // 关键防误判护栏：大幅跳转后若 DOM 切片完全未变化（虚拟列表仍在异步渲染中），绝不据此错误夹死区间，先追加一拍等待再重读！
    if (
      !projected.changed &&
      snap.signature === beforeSnap.signature &&
      Math.abs(targetTop - beforeScroll) > 120 &&
      staleRetries < 2
    ) {
      staleRetries += 1;
      dispatchScrollHint();
      const retryProj = await waitForProjection(beforeSnap.signature, maxScroll);
      if (retryProj.hit) return retryProj.hit;
      if (retryProj.snap.signature === beforeSnap.signature) {
        // 依然停在原切片：若目标在顶边之外，优先检测是否被 chat_truncation 截断
        if (targetTop <= 2 && retryProj.snap.minId > numId && showMoreAttempts < 6) {
          showMoreAttempts += 1;
          const expanded = await tryExpandTruncatedHistory(retryProj.snap.minId - numId + 2);
          if (expanded) {
            const hitNow = queryFloorNodeInChat(chatEl, numId);
            if (hitNow) return hitNow;
            maxScroll = readMaxScroll();
            lowScroll = 0;
            highScroll = maxScroll;
            lowId = 0;
            lastTriedScroll = -1;
            continue;
          }
        }
        // 不夹死区间，跳到中位再探测或退出恢复原位
        const fallbackMid = Math.round((lowScroll + highScroll) / 2);
        if (fallbackMid !== targetTop) {
          nextScroll = fallbackMid;
          continue;
        }
        break;
      }
    }
    staleRetries = 0;

    if (snap.ids.length === 0) {
      nextScroll = Math.round((lowScroll + highScroll) / 2);
      continue;
    }

    const { minId, maxId } = snap;
    const avgFloorPx =
      snap.avgFloorPx > 0
        ? snap.avgFloorPx
        : Math.max(60, maxScroll / Math.max(1, knownTotal));

    if (numId < minId) {
      if (curScroll <= 2 && showMoreAttempts < 6) {
        showMoreAttempts += 1;
        const expanded = await tryExpandTruncatedHistory(minId - numId + 2);
        if (expanded) {
          const hitNow = queryFloorNodeInChat(chatEl, numId);
          if (hitNow) return hitNow;
          maxScroll = readMaxScroll();
          lowScroll = 0;
          highScroll = maxScroll;
          lowId = 0;
          highId = Math.max(1, knownTotal - 1);
          lastTriedScroll = -1;
          nextScroll =
            numId === 0 ? 0 : Math.round((numId / Math.max(1, knownTotal - 1)) * maxScroll);
          continue;
        }
      }
      highScroll = Math.min(highScroll, Math.max(0, curScroll - 1));
      highId = Math.min(highId, minId);
      if (numId === 0) {
        nextScroll = 0;
      } else {
        const spanIds = Math.max(1, minId - lowId);
        const ratioGuess = lowScroll + ((numId - lowId) / spanIds) * Math.max(0, curScroll - lowScroll);
        const heightGuess = curScroll - (minId - numId) * avgFloorPx;
        const blended = Math.round((ratioGuess + heightGuess) / 2);
        nextScroll = Math.max(lowScroll, Math.min(highScroll, blended));
        if (nextScroll >= curScroll) {
          nextScroll = Math.floor((lowScroll + highScroll) / 2);
        }
      }
    } else if (numId > maxId) {
      lowScroll = Math.max(lowScroll, Math.min(maxScroll, curScroll + 1));
      lowId = Math.max(lowId, maxId);
      if (knownTotal > 1 && numId >= knownTotal - 1) {
        nextScroll = maxScroll;
      } else {
        const spanIds = Math.max(1, highId - maxId);
        const ratioGuess = curScroll + ((numId - maxId) / spanIds) * Math.max(0, highScroll - curScroll);
        const heightGuess = curScroll + (numId - maxId) * avgFloorPx;
        const blended = Math.round((ratioGuess + heightGuess) / 2);
        nextScroll = Math.max(lowScroll, Math.min(highScroll, blended));
        if (nextScroll <= curScroll) {
          nextScroll = Math.ceil((lowScroll + highScroll) / 2);
        }
      }
    } else {
      // 目标楼层号已落在当前渲染区间 [minId, maxId] 内却无对应节点（例如空系统楼层），立即停止避免空转
      break;
    }

    if (lowScroll > highScroll) {
      break;
    }
  }

  const finalHit = queryFloorNodeInChat(chatEl, numId);
  if (finalHit) return finalHit;

  // 未能命中时主动退回起跳前的原位置，绝不把玩家意外丢在聊天开头顶部
  writeChatScrollPosition(scrollEl, chatEl, ctx, initialScrollTop, 'auto');
  return null;
}

export function createReadingTools({
  root = globalThis,
  getContext,
  perfEngine = null,
  coreModule = null,
  onBeforeOpenCatalog = null,
  onOpenStateChange = null,
  onAutoScrollStateChange = null,
  onFloorJumped = null,
} = {}) {
  let catalogOpen = false;
  let catalogDockEl = null;
  let catalogFilter = 'ai';
  let catalogQuery = '';
  let catalogSortOrder = (() => {
    try {
      return root?.localStorage?.getItem?.(CATALOG_SORT_STORAGE_KEY) === 'desc' ? 'desc' : 'asc';
    } catch {
      return 'asc';
    }
  })();
  let catalogPageSize = (() => {
    try {
      const saved = root?.localStorage?.getItem?.(CATALOG_PAGE_SIZE_STORAGE_KEY);
      if (saved !== null && saved !== undefined && saved !== '') {
        const num = Number(saved);
        if (CATALOG_PAGE_SIZES.includes(num)) return num;
      }
    } catch {
      // ignore
    }
    return 50;
  })();
  let catalogPage = 1;
  let lastCatalogChatKey = '';
  let editingBookmarkMesId = -1;
  let editingBookmarkDraft = '';
  let cachedSnapshots = [];
  let snapshotsLoaded = false;
  let snapshotScope = 'all'; // 'all' | 'char'
  let editingSnapshotId = '';
  let editingSnapshotNoteDraft = '';
  let confirmDeleteSnapshotId = '';
  let snapshotViewerEl = null;
  let activeViewerSnapshot = null;
  let viewerKeydownCleanup = null;
  let floorEditorEl = null;
  let floorEditorMesId = -1;
  let floorEditorSwipeIdx = 0;
  let floorEditorBaseline = '';
  let floorEditorDraft = '';
  let floorEditorSaving = false;
  let floorEditorKeyCleanup = null;
  let outsideCleanup = null;
  let flashTimer = 0;

  let autoScrollActive = false;
  let autoScrollPaused = false;
  let autoScrollSpeedIdx = (() => {
    try {
      const saved = Number(root?.localStorage?.getItem?.(AUTOSCROLL_SPEED_STORAGE_KEY));
      if (Number.isInteger(saved) && saved >= 0 && saved < AUTOSCROLL_SPEEDS.length) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 1; // 默认「适中」52px/s
  })();
  let autoScrollPillEl = null;
  let autoScrollRaf = 0;
  let autoScrollLastTs = 0;
  let autoScrollCarryPx = 0;
  let autoScrollCleanup = null;
  let autoScrollTargetEl = null;
  let autoScrollGpuAnims = [];
  let autoScrollSegStart = 0;
  let autoScrollSegDist = 0;
  let autoScrollSegSpeed = AUTOSCROLL_SPEEDS[1].pxPerSec;
  let autoScrollEngine = 'idle'; // 'idle' | 'gpu' | 'raf'

  function el(doc, tag, className = '', text = '') {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function persistBookmarks(ctx, nextMap) {
    if (!ctx || typeof ctx !== 'object') return;
    if (!ctx.chatMetadata || typeof ctx.chatMetadata !== 'object') {
      ctx.chatMetadata = {};
    }
    if (Object.keys(nextMap).length === 0) {
      delete ctx.chatMetadata[BOOKMARK_META_KEY];
    } else {
      ctx.chatMetadata[BOOKMARK_META_KEY] = { ...nextMap };
    }
    if (typeof ctx.saveMetadataDebounced === 'function') {
      ctx.saveMetadataDebounced();
    } else if (typeof ctx.saveMetadata === 'function') {
      void Promise.resolve(ctx.saveMetadata()).catch(() => {});
    }
  }

  function toggleBookmark(mesId) {
    const ctx = getContext?.();
    if (!ctx) return;
    const map = readChatBookmarks(ctx);
    const key = String(mesId);
    if (Object.prototype.hasOwnProperty.call(map, key)) {
      delete map[key];
      if (editingBookmarkMesId === mesId) {
        editingBookmarkMesId = -1;
        editingBookmarkDraft = '';
      }
    } else {
      map[key] = '';
    }
    persistBookmarks(ctx, map);
    renderCatalogListOnly();
  }

  function setBookmarkNote(mesId, note) {
    const ctx = getContext?.();
    if (!ctx) return;
    const map = readChatBookmarks(ctx);
    map[String(mesId)] = String(note || '').trim().slice(0, 40);
    persistBookmarks(ctx, map);
  }

  function computeFloorScrollTop(chatEl, targetEl) {
    const win = root?.window || root || globalThis;
    let padTop = 12;
    if (typeof win?.getComputedStyle === 'function') {
      try {
        const cs = win.getComputedStyle(chatEl);
        const spt = parseFloat(cs?.scrollPaddingTop || '0');
        const pt = parseFloat(cs?.paddingTop || '0');
        if (Number.isFinite(spt) && spt > 0) padTop = spt;
        else if (Number.isFinite(pt) && pt > 0) padTop = pt;
      } catch {
        // 忽略计算样式异常，沿用默认 12px 留白
      }
    }
    const rawTop = Number(targetEl.offsetTop);
    if (
      typeof targetEl.getBoundingClientRect === 'function' &&
      typeof chatEl.getBoundingClientRect === 'function'
    ) {
      const tRect = targetEl.getBoundingClientRect();
      const cRect = chatEl.getBoundingClientRect();
      const curScrollTop = Number(chatEl.scrollTop || 0);
      const hasValidRect =
        Number.isFinite(tRect?.top) &&
        Number.isFinite(cRect?.top) &&
        (tRect.top !== cRect.top || curScrollTop > 0 || !(Number.isFinite(rawTop) && rawTop > 0));
      if (hasValidRect) {
        return Math.max(0, Math.round(curScrollTop + (tRect.top - cRect.top) - padTop));
      }
    }
    return Number.isFinite(rawTop) ? Math.max(0, Math.round(rawTop - padTop)) : 0;
  }

  let settleJumpTimers = [];
  let settleJumpAbortCleanup = null;

  function clearJumpSettleTimer() {
    while (settleJumpTimers.length) {
      clearTimeout(settleJumpTimers.pop());
    }
    settleJumpAbortCleanup?.();
    settleJumpAbortCleanup = null;
  }

  function scrollChatToFloorNode(
    doc,
    targetEl,
    mesId = null,
    { fromHostBoundedJump = false, skipDomClassMutation = false } = {},
  ) {
    const chatEl = doc?.getElementById?.('chat');
    if (!chatEl || !targetEl) return;
    clearJumpSettleTimer();

    const ctx = getContext?.();
    const hostVirtualized = fromHostBoundedJump || skipDomClassMutation || isHostChatVirtualized(root, doc, ctx);
    const scrollEl = resolveChatScrollContainer(chatEl);
    const curScrollTop = Number(scrollEl.scrollTop || 0);
    const top = computeFloorScrollTop(scrollEl, targetEl);
    const longJump = fromHostBoundedJump || Math.abs(top - curScrollTop) > 1200;
    const behavior = longJump ? 'auto' : 'smooth';
    if (scrollEl === chatEl && typeof ctx?.scrollChatSurfaceTo === 'function') {
      writeChatScrollPosition(scrollEl, chatEl, ctx, top, behavior);
    } else if (typeof scrollEl.scrollTo === 'function') {
      scrollEl.scrollTo({ top, behavior });
    } else {
      scrollEl.scrollTop = top;
      targetEl.scrollIntoView?.({ behavior, block: 'start' });
    }

    // 多段温和重排校准：展开远古楼层或图片/content-visibility/虚拟列表解冻后，在滚动落定后精确对齐楼层顶部；
    // 用户一旦触屏/滚轮立刻释放，绝不抢手
    if (
      typeof targetEl.getBoundingClientRect === 'function' &&
      typeof scrollEl.getBoundingClientRect === 'function'
    ) {
      const cancelOnUser = () => clearJumpSettleTimer();
      const abortEvents = ['wheel', 'touchstart', 'pointerdown'];
      for (const evt of abortEvents) {
        scrollEl.addEventListener?.(evt, cancelOnUser, { passive: true, once: true });
      }
      settleJumpAbortCleanup = () => {
        for (const evt of abortEvents) {
          scrollEl.removeEventListener?.(evt, cancelOnUser);
        }
      };

      const parsedMesId = Number.isInteger(Number(mesId))
        ? Number(mesId)
        : Number(targetEl.getAttribute?.('mesid'));
      const checkDelays = fromHostBoundedJump ? [140] : longJump ? [90, 260, 520] : [280, 580];
      for (const delay of checkDelays) {
        const id = setTimeout(() => {
          settleJumpTimers = settleJumpTimers.filter(t => t !== id);
          if (!chatEl.isConnected) {
            clearJumpSettleTimer();
            return;
          }
          const liveTarget = targetEl.isConnected
            ? targetEl
            : Number.isInteger(parsedMesId) && parsedMesId >= 0
              ? queryFloorNodeInChat(chatEl, parsedMesId)
              : null;
          if (!liveTarget || !liveTarget.isConnected) {
            clearJumpSettleTimer();
            return;
          }
          const correctedTop = computeFloorScrollTop(scrollEl, liveTarget);
          const currentScrollTop = Number(scrollEl.scrollTop || 0);
          if (Math.abs(correctedTop - currentScrollTop) > (fromHostBoundedJump ? 24 : 16)) {
            writeChatScrollPosition(scrollEl, chatEl, getContext?.(), correctedTop, 'auto');
          }
          if (settleJumpTimers.length === 0) {
            settleJumpAbortCleanup?.();
            settleJumpAbortCleanup = null;
          }
        }, delay);
        settleJumpTimers.push(id);
      }
    }

    // 宿主开启虚拟化（TT ChatSurface）时绝不向受管 .mes 节点写入额外 class，防止破坏投影一致性触发「关闭虚拟化」
    if (!hostVirtualized) {
      if (flashTimer) {
        clearTimeout(flashTimer);
        flashTimer = 0;
      }
      targetEl.classList?.remove?.('stm-floor-jump-flash');
      targetEl.classList?.add?.('stm-floor-jump-flash');
      flashTimer = setTimeout(() => {
        flashTimer = 0;
        targetEl.classList?.remove?.('stm-floor-jump-flash');
      }, 1500);
    }
  }

  async function jumpToFloor(mesId) {
    const doc = root?.document;
    if (!doc) return false;
    const chatEl = doc.getElementById?.('chat');
    const numId = Number(mesId);
    const ctx = getContext?.();

    // 优先走 TauriTavern 2.5+ 官方虚拟化跳转入口 `jumpBoundedChatSurfaceToMessage(mesId)`：
    // 内部直连 ChatSurface.jumpToMessage -> virtual.force + scrollToIndex 并解除尾部跟随，
    // 一旦宿主接单（返回非 false），绝不再降级闯入 18 轮二分滚动或点击 #show_more_messages，彻底告别卡顿与「关闭虚拟化」弹窗！
    if (chatEl && Number.isInteger(numId) && numId >= 0) {
      const hostJumpFn = await resolveHostBoundedJumpFn({ doc, ctx, root, coreModule });
      if (typeof hostJumpFn === 'function') {
        closeCatalog();
        try {
          const jumpRet = await Promise.resolve(hostJumpFn(numId));
          if (jumpRet !== false) {
            const mountedNode = await waitForFloorNodeMount(chatEl, numId, {
              root,
              timeoutMs: 1200,
            });
            if (mountedNode) {
              const win = root?.window || root || globalThis;
              await new Promise(resolve => {
                if (typeof win?.requestAnimationFrame === 'function') {
                  win.requestAnimationFrame(() => resolve());
                } else {
                  setTimeout(resolve, 16);
                }
              });
              const liveNode = mountedNode.isConnected
                ? mountedNode
                : queryFloorNodeInChat(chatEl, numId) || mountedNode;
              scrollChatToFloorNode(doc, liveNode, numId, {
                fromHostBoundedJump: true,
                skipDomClassMutation: true,
              });
              onFloorJumped?.(liveNode, numId);
            }
            return true;
          }
        } catch {
          // 宿主入口异常时才降级到通用定位链路
        }
      }
    }

    let targetEl = null;
    if (typeof perfEngine?.revealFloor === 'function') {
      targetEl = await perfEngine.revealFloor(mesId);
    }
    if (!targetEl && chatEl) {
      targetEl = queryFloorNodeInChat(chatEl, numId);
    }
    if (!targetEl && chatEl && Number.isInteger(numId) && numId >= 0) {
      const totalFloors = Array.isArray(ctx?.chat) ? ctx.chat.length : 0;
      if (totalFloors === 0 || numId < totalFloors) {
        closeCatalog();
        targetEl = await locateVirtualizedFloorNode({
          chatEl,
          mesId: numId,
          totalFloors,
          ctx,
          root,
        });
      }
    }
    if (!targetEl) {
      toastMessage(`未能定位第 #${mesId} 楼，请稍后重试`, 'warning');
      return false;
    }
    closeCatalog();
    scrollChatToFloorNode(doc, targetEl, numId);
    onFloorJumped?.(targetEl, numId);
    return true;
  }

  function formatSnapshotTime(ts) {
    const num = Number(ts) || 0;
    if (!num) return '';
    try {
      const d = new Date(num);
      const pad = n => String(n).padStart(2, '0');
      return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch {
      return '';
    }
  }

  async function refreshSnapshotCache({ reRender = true } = {}) {
    try {
      cachedSnapshots = await listFloorSnapshots();
      snapshotsLoaded = true;
    } catch {
      // ignore read errors
    }
    if (reRender && catalogOpen) {
      renderCatalogListOnly();
    }
    return cachedSnapshots;
  }

  async function collectStyledFloorFromDom(mesEl, { titleHint = '' } = {}) {
    const doc = root?.document;
    if (!doc || !mesEl) {
      toastMessage('未能定位该楼层画面，请先滚动到该楼层再试', 'warning');
      return { ok: false, reason: 'missing_mes_el' };
    }
    // 解除离屏休眠态以确保完整捕获 DOM
    mesEl.classList?.remove?.('stm-mes-hibernate');
    if (mesEl.dataset?.stmOffscreen) {
      delete mesEl.dataset.stmOffscreen;
    }
    const captured = captureStyledFloorSnapshot(mesEl, {
      doc,
      win: root,
      getContext,
      titleHint,
    });
    if (!captured?.ok || !captured.record) {
      toastMessage(captured?.message || '带美化收藏失败，请稍后重试', 'warning');
      return { ok: false, reason: captured?.reason || 'capture_failed' };
    }
    try {
      const summary = await saveFloorSnapshot(captured.record);
      await refreshSnapshotCache({ reRender: true });
      const floorLabel =
        summary.mesId >= 0 ? `#${summary.mesId} 楼` : '当前楼层';
      toastMessage(
        `已带美化收藏 ${floorLabel}，可在「三横 → 楼层目录 → 美化收藏」重温或导出`,
        'success',
      );
      return { ok: true, summary };
    } catch (err) {
      toastMessage(err?.message || '保存带美化收藏失败', 'error');
      return { ok: false, reason: 'save_failed' };
    }
  }

  async function exportSnapshotRecord(record) {
    if (!record?.htmlDoc) {
      toastMessage('该收藏快照内容缺失，无法导出', 'warning');
      return false;
    }
    const filename = buildFloorSnapshotFilename(record);
    try {
      const BlobCtor = root?.Blob || globalThis.Blob;
      const blob = new BlobCtor([record.htmlDoc], { type: 'text/html;charset=utf-8' });
      const res = await saveExportBlob(blob, filename, {
        doc: root?.document,
        root,
        textContent: record.htmlDoc,
      });
      if (res?.ok !== false && !res?.cancelled && res?.mode !== 'tauri-fallback') {
        toastMessage(`已导出带美化楼层「${filename}」`, 'success');
      }
      return true;
    } catch (err) {
      toastMessage(err?.message || '导出带美化 HTML 失败', 'error');
      return false;
    }
  }

  function closeSnapshotViewer() {
    if (!snapshotViewerEl && !activeViewerSnapshot) return;
    viewerKeydownCleanup?.();
    viewerKeydownCleanup = null;
    snapshotViewerEl?.remove?.();
    snapshotViewerEl = null;
    activeViewerSnapshot = null;
    onOpenStateChange?.(catalogOpen || Boolean(floorEditorEl && floorEditorEl.isConnected));
  }

  function closeFloorEditor() {
    if (!floorEditorEl && floorEditorMesId < 0) return;
    floorEditorKeyCleanup?.();
    floorEditorKeyCleanup = null;
    floorEditorEl?.remove?.();
    floorEditorEl = null;
    floorEditorMesId = -1;
    floorEditorSwipeIdx = 0;
    floorEditorBaseline = '';
    floorEditorDraft = '';
    floorEditorSaving = false;
    onOpenStateChange?.(catalogOpen || Boolean(snapshotViewerEl && snapshotViewerEl.isConnected));
  }

  function openFloorEditor(mesId, { swipeIndex = null } = {}) {
    const doc = root?.document;
    const ctx = getContext?.();
    const data = readChatFloorEditorData(ctx, mesId);
    if (!doc || !data) {
      toastMessage(`未能读取第 #${mesId} 楼内容`, 'warning');
      return false;
    }

    closeSnapshotViewer();
    closeFloorEditor();

    floorEditorMesId = data.mesId;
    floorEditorSwipeIdx =
      data.swipes &&
      Number.isInteger(swipeIndex) &&
      swipeIndex >= 0 &&
      swipeIndex < data.swipes.length
        ? swipeIndex
        : data.swipeIndex;
    const initialText = data.swipes ? data.swipes[floorEditorSwipeIdx] ?? data.text : data.text;
    floorEditorBaseline = initialText;
    floorEditorDraft = initialText;
    floorEditorSaving = false;

    const overlay = el(doc, 'div', 'stm-floor-editor-overlay');
    overlay.id = 'stm-catalog-floor-editor';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', `第 #${data.mesId} 楼原文查看与编辑`);
    overlay.addEventListener('click', evt => {
      if (evt.target === overlay) {
        closeFloorEditor();
      }
    });

    const card = el(doc, 'div', 'stm-floor-editor-card');
    const head = el(doc, 'div', 'stm-floor-editor-head');
    const titleWrap = el(doc, 'div', 'stm-floor-editor-title-wrap');
    titleWrap.append(
      el(doc, 'span', 'stm-floor-editor-floor-tag', `#${data.mesId}`),
      el(doc, 'strong', 'stm-floor-editor-speaker', data.name || (data.isUser ? '我' : 'AI')),
      el(
        doc,
        'span',
        `stm-floor-editor-badge${data.isUser ? ' is-user' : ''}${data.isHidden ? ' is-hidden' : ''}`,
        data.isHidden ? '已隐藏' : data.isUser ? '我' : 'AI',
      ),
    );

    const headNav = el(doc, 'div', 'stm-floor-editor-nav');
    const prevFloorBtn = el(doc, 'button', 'stm-floor-editor-nav-btn stm-floor-editor-prev-btn');
    prevFloorBtn.type = 'button';
    prevFloorBtn.disabled = data.mesId <= 0;
    prevFloorBtn.title = '查看上一楼';
    prevFloorBtn.append(
      createIconNode(doc, 'chevronleft', 'stm-inline-svg'),
      el(doc, 'span', '', '上一楼'),
    );
    prevFloorBtn.addEventListener('click', () => {
      if (data.mesId > 0) openFloorEditor(data.mesId - 1);
    });

    const nextFloorBtn = el(doc, 'button', 'stm-floor-editor-nav-btn stm-floor-editor-next-btn');
    nextFloorBtn.type = 'button';
    nextFloorBtn.disabled = data.mesId >= data.totalFloors - 1;
    nextFloorBtn.title = '查看下一楼';
    nextFloorBtn.append(
      el(doc, 'span', '', '下一楼'),
      createIconNode(doc, 'chevronright', 'stm-inline-svg'),
    );
    nextFloorBtn.addEventListener('click', () => {
      if (data.mesId < data.totalFloors - 1) openFloorEditor(data.mesId + 1);
    });

    const closeBtn = el(doc, 'button', 'stm-floor-editor-close-btn');
    closeBtn.type = 'button';
    closeBtn.title = '关闭查看器';
    closeBtn.setAttribute('aria-label', '关闭查看器');
    closeBtn.innerHTML = svgMarkup('close');
    closeBtn.addEventListener('click', () => closeFloorEditor());

    headNav.append(prevFloorBtn, nextFloorBtn, closeBtn);
    head.append(titleWrap, headNav);
    card.append(head);

    if (data.swipes && data.swipeCount > 1) {
      const swipeBar = el(doc, 'div', 'stm-floor-editor-swipe-bar');
      const swipeLabel = el(
        doc,
        'span',
        'stm-floor-editor-swipe-label',
        `重Roll 分支 ${floorEditorSwipeIdx + 1} / ${data.swipeCount}${
          floorEditorSwipeIdx === data.swipeIndex ? '（当前生效）' : ''
        }`,
      );
      const swipeBtns = el(doc, 'div', 'stm-floor-editor-swipe-actions');
      const prevSwipeBtn = el(doc, 'button', 'stm-floor-editor-nav-btn stm-floor-editor-swipe-prev');
      prevSwipeBtn.type = 'button';
      prevSwipeBtn.disabled = floorEditorSwipeIdx <= 0;
      prevSwipeBtn.title = '查看上一个重Roll分支';
      prevSwipeBtn.innerHTML = svgMarkup('chevronleft');
      prevSwipeBtn.addEventListener('click', () => {
        if (floorEditorSwipeIdx > 0) {
          openFloorEditor(data.mesId, { swipeIndex: floorEditorSwipeIdx - 1 });
        }
      });

      const nextSwipeBtn = el(doc, 'button', 'stm-floor-editor-nav-btn stm-floor-editor-swipe-next');
      nextSwipeBtn.type = 'button';
      nextSwipeBtn.disabled = floorEditorSwipeIdx >= data.swipeCount - 1;
      nextSwipeBtn.title = '查看下一个重Roll分支';
      nextSwipeBtn.innerHTML = svgMarkup('chevronright');
      nextSwipeBtn.addEventListener('click', () => {
        if (floorEditorSwipeIdx < data.swipeCount - 1) {
          openFloorEditor(data.mesId, { swipeIndex: floorEditorSwipeIdx + 1 });
        }
      });

      swipeBtns.append(prevSwipeBtn, nextSwipeBtn);
      swipeBar.append(swipeLabel, swipeBtns);
      card.append(swipeBar);
    }

    const body = el(doc, 'div', 'stm-floor-editor-body');
    const textarea = el(doc, 'textarea', 'stm-floor-editor-textarea');
    textarea.rows = 14;
    textarea.placeholder = '该楼层正文为空…';
    textarea.value = floorEditorDraft;
    body.append(textarea);
    card.append(body);

    const foot = el(doc, 'div', 'stm-floor-editor-foot');
    const metaEl = el(doc, 'span', 'stm-floor-editor-meta');
    const actionsEl = el(doc, 'div', 'stm-floor-editor-actions');

    const copyBtn = el(doc, 'button', 'stm-floor-editor-btn stm-floor-editor-copy-btn');
    copyBtn.type = 'button';
    copyBtn.append(createIconNode(doc, 'copy', 'stm-inline-svg'), el(doc, 'span', '', '复制全文'));
    copyBtn.addEventListener('click', async () => {
      const ok = await copyTextSafely(textarea.value, { doc, root });
      toastMessage(ok ? `已复制第 #${data.mesId} 楼原文` : '复制失败，请手动全选复制', ok ? 'success' : 'warning');
    });

    const jumpBtn = el(doc, 'button', 'stm-floor-editor-btn stm-floor-editor-jump-btn', '跳到该楼');
    jumpBtn.type = 'button';
    jumpBtn.title = '关闭查看器并滚动定位到该楼层';
    jumpBtn.addEventListener('click', () => {
      const targetId = data.mesId;
      closeFloorEditor();
      void jumpToFloor(targetId);
    });

    const saveBtn = el(doc, 'button', 'stm-floor-editor-btn is-primary stm-floor-editor-save-btn');
    saveBtn.type = 'button';
    saveBtn.append(createIconNode(doc, 'check', 'stm-inline-svg'), el(doc, 'span', '', '保存修改'));

    const syncEditorFooterState = () => {
      const charCount = Array.from(String(textarea.value || '')).length;
      const dirty =
        textarea.value !== floorEditorBaseline ||
        Boolean(data.swipes && floorEditorSwipeIdx !== data.swipeIndex);
      metaEl.textContent = dirty
        ? `${charCount} 字 · 有未保存修改`
        : `${charCount} 字 · 直读内存（免跳转等待）`;
      saveBtn.disabled = floorEditorSaving || !dirty;
    };

    textarea.addEventListener('input', () => {
      floorEditorDraft = textarea.value;
      syncEditorFooterState();
    });

    const commitFloorSave = async () => {
      if (floorEditorSaving) return;
      floorEditorSaving = true;
      syncEditorFooterState();
      const res = await applyChatFloorTextEdit(getContext?.(), data.mesId, textarea.value, {
        swipeIndex: data.swipes ? floorEditorSwipeIdx : null,
        doc,
      });
      floorEditorSaving = false;
      if (res.ok) {
        floorEditorBaseline = res.text;
        floorEditorDraft = res.text;
        data.swipeIndex = res.swipeIndex;
        syncEditorFooterState();
        if (catalogOpen) {
          renderCatalogListOnly();
        }
        toastMessage(`已保存第 #${data.mesId} 楼修改`, 'success');
      } else {
        syncEditorFooterState();
        toastMessage('保存楼层修改失败，请稍后重试', 'error');
      }
    };

    saveBtn.addEventListener('click', () => {
      void commitFloorSave();
    });

    actionsEl.append(copyBtn, jumpBtn, saveBtn);
    foot.append(metaEl, actionsEl);
    card.append(foot);

    overlay.append(card);
    doc.body?.append(overlay);
    floorEditorEl = overlay;
    syncEditorFooterState();

    const onKeyDown = evt => {
      if (evt?.key === 'Escape') {
        evt.stopPropagation?.();
        closeFloorEditor();
      } else if ((evt?.ctrlKey || evt?.metaKey) && String(evt?.key || '').toLowerCase() === 's') {
        evt.preventDefault?.();
        if (!saveBtn.disabled) {
          void commitFloorSave();
        }
      }
    };
    doc.addEventListener?.('keydown', onKeyDown, true);
    floorEditorKeyCleanup = () => {
      doc.removeEventListener?.('keydown', onKeyDown, true);
    };
    onOpenStateChange?.(true);
    return true;
  }

  async function openSnapshotViewerById(id) {
    const doc = root?.document;
    if (!doc) return false;
    const record = await getFloorSnapshot(id);
    if (!record || !record.htmlDoc) {
      toastMessage('未找到该条美化收藏内容', 'warning');
      return false;
    }
    closeSnapshotViewer();
    activeViewerSnapshot = record;

    const overlay = el(doc, 'div', 'stm-snap-viewer-overlay');
    overlay.id = 'stm-floor-snapshot-viewer';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', `${record.charName} 美化楼层重温`);
    overlay.addEventListener('click', evt => {
      if (evt.target === overlay) {
        closeSnapshotViewer();
      }
    });

    const card = el(doc, 'div', 'stm-snap-viewer-card');
    const head = el(doc, 'div', 'stm-snap-viewer-head');
    const titleBox = el(doc, 'div', 'stm-snap-viewer-title-box');
    const titleMain = el(
      doc,
      'strong',
      'stm-snap-viewer-title',
      record.note || record.title || '美化楼层收藏',
    );
    const metaSub = el(
      doc,
      'span',
      'stm-snap-viewer-meta',
      `${record.charName || '角色'}${record.mesId >= 0 ? ` · #${record.mesId}` : ''}${record.themeName ? ` · ${record.themeName}` : ''}`,
    );
    titleBox.append(titleMain, metaSub);

    const headActions = el(doc, 'div', 'stm-snap-viewer-actions');
    const ctx = getContext?.();
    const canJumpBack = Boolean(
      record.mesId >= 0 &&
        record.chatId &&
        ctx?.chatId &&
        String(ctx.chatId) === String(record.chatId) &&
        Array.isArray(ctx?.chat) &&
        record.mesId < ctx.chat.length,
    );
    if (canJumpBack) {
      const jumpBtn = el(doc, 'button', 'stm-snap-viewer-btn', '跳回原楼');
      jumpBtn.type = 'button';
      jumpBtn.addEventListener('click', () => {
        closeSnapshotViewer();
        void jumpToFloor(record.mesId);
      });
      headActions.append(jumpBtn);
    }

    const expBtn = el(doc, 'button', 'stm-snap-viewer-btn stm-snap-viewer-export-btn');
    expBtn.type = 'button';
    expBtn.title = '导出为独立单页 HTML 文件永久保存';
    expBtn.append(
      createIconNode(doc, 'download', 'stm-inline-svg'),
      el(doc, 'span', '', '导出 .html'),
    );
    expBtn.addEventListener('click', () => {
      void exportSnapshotRecord(record);
    });

    const closeBtn = el(doc, 'button', 'stm-snap-viewer-close-btn');
    closeBtn.type = 'button';
    closeBtn.title = '关闭重温视图';
    closeBtn.setAttribute('aria-label', '关闭重温视图');
    closeBtn.innerHTML = svgMarkup('close');
    closeBtn.addEventListener('click', () => closeSnapshotViewer());

    headActions.append(expBtn, closeBtn);
    head.append(titleBox, headActions);

    const frame = el(doc, 'iframe', 'stm-snap-viewer-frame');
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.setAttribute('title', `${record.charName} 美化收藏预览`);
    frame.setAttribute('srcdoc', record.htmlDoc);

    const notice = el(
      doc,
      'div',
      'stm-snap-viewer-hint',
      '静态美化隔离重温（仅留存收藏当下的排版、主题与状态栏画面，不运行原卡脚本，存本地 IndexedDB 不占酒馆配置）。',
    );

    card.append(head, frame, notice);
    overlay.append(card);
    doc.body?.append(overlay);
    snapshotViewerEl = overlay;

    const onKey = evt => {
      if (evt?.key === 'Escape' && snapshotViewerEl) {
        evt.stopPropagation?.();
        closeSnapshotViewer();
      }
    };
    doc.addEventListener?.('keydown', onKey, true);
    viewerKeydownCleanup = () => {
      doc.removeEventListener?.('keydown', onKey, true);
    };
    onOpenStateChange?.(true);
    return true;
  }

  function renderSnapshotsTabContent(doc, ctx, listWrap) {
    const activeChar =
      ctx?.characters && ctx.characterId !== undefined && ctx.characterId !== null
        ? ctx.characters[ctx.characterId]
        : null;
    const curCharName = String(activeChar?.name || ctx?.name2 || '').trim();
    const curCharAvatar = String(activeChar?.avatar || '').trim();
    const isSameChar = rec => {
      if (curCharAvatar && rec.charAvatar) return rec.charAvatar === curCharAvatar;
      if (curCharName && rec.charName) return rec.charName === curCharName;
      return false;
    };

    const charMatchedCount = curCharName || curCharAvatar
      ? cachedSnapshots.filter(isSameChar).length
      : 0;

    if (curCharName || curCharAvatar) {
      const scopeBar = el(doc, 'div', 'stm-catalog-snap-scope-bar');
      const allBtn = el(
        doc,
        'button',
        `stm-catalog-snap-scope-btn${snapshotScope === 'all' ? ' is-active' : ''}`,
        `全部角色 (${cachedSnapshots.length})`,
      );
      allBtn.type = 'button';
      allBtn.addEventListener('click', () => {
        snapshotScope = 'all';
        renderCatalogListOnly();
      });
      const charBtn = el(
        doc,
        'button',
        `stm-catalog-snap-scope-btn${snapshotScope === 'char' ? ' is-active' : ''}`,
        `当前角色 (${charMatchedCount})`,
      );
      charBtn.type = 'button';
      charBtn.addEventListener('click', () => {
        snapshotScope = 'char';
        renderCatalogListOnly();
      });
      scopeBar.append(allBtn, charBtn);
      listWrap.append(scopeBar);
    }

    const q = String(catalogQuery || '').trim().toLowerCase();
    const scoped =
      snapshotScope === 'char' && (curCharName || curCharAvatar)
        ? cachedSnapshots.filter(isSameChar)
        : cachedSnapshots;
    const visible = q
      ? scoped.filter(rec => {
          const hay = [
            rec.charName,
            rec.themeName,
            rec.title,
            rec.note,
            rec.excerpt,
            rec.mesId >= 0 ? `#${rec.mesId}` : '',
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
      : scoped;

    if (!snapshotsLoaded && cachedSnapshots.length === 0) {
      listWrap.append(el(doc, 'div', 'stm-catalog-empty', '正在读取本地美化收藏…'));
      return;
    }

    if (visible.length === 0) {
      const emptyMsg =
        cachedSnapshots.length === 0
          ? '还没有带美化收藏的楼层：点任意楼层右下角「··· → 带美化收藏此楼」，或点目录里楼层旁的星标即可留存当下美化原貌。'
          : snapshotScope === 'char' && charMatchedCount === 0
            ? '当前角色暂无美化收藏，点上方「全部角色」可查看跨卡收藏。'
            : '没有匹配的美化收藏';
      listWrap.append(el(doc, 'div', 'stm-catalog-empty', emptyMsg));
      return;
    }

    for (const rec of visible) {
      const card = el(doc, 'div', 'stm-catalog-snap-card');
      card.dataset.snapshotId = rec.id;

      const mainBtn = el(doc, 'button', 'stm-catalog-snap-main');
      mainBtn.type = 'button';
      mainBtn.addEventListener('click', () => {
        void openSnapshotViewerById(rec.id);
      });

      const metaRow = el(doc, 'div', 'stm-catalog-snap-meta');
      metaRow.append(el(doc, 'span', 'stm-catalog-snap-char', rec.charName || '角色'));
      if (rec.mesId >= 0) {
        metaRow.append(el(doc, 'span', 'stm-catalog-floor-num', `#${rec.mesId}`));
      }
      if (rec.themeName) {
        metaRow.append(el(doc, 'span', 'stm-catalog-snap-theme', rec.themeName));
      }
      const timeText = formatSnapshotTime(rec.createdAt);
      if (timeText) {
        metaRow.append(el(doc, 'span', 'stm-catalog-snap-time', timeText));
      }

      const titleLine = el(
        doc,
        'div',
        'stm-catalog-snap-title',
        rec.note || rec.title || '美化楼层收藏',
      );
      mainBtn.append(metaRow, titleLine);
      if (rec.excerpt && rec.excerpt !== titleLine.textContent) {
        mainBtn.append(el(doc, 'div', 'stm-catalog-snap-excerpt', rec.excerpt));
      }

      const opsRow = el(doc, 'div', 'stm-catalog-snap-ops');
      const viewBtn = el(doc, 'button', 'stm-catalog-snap-op-btn is-primary', '重温');
      viewBtn.type = 'button';
      viewBtn.addEventListener('click', evt => {
        evt.stopPropagation();
        void openSnapshotViewerById(rec.id);
      });

      const noteBtn = el(doc, 'button', 'stm-catalog-snap-op-btn', '备注');
      noteBtn.type = 'button';
      noteBtn.addEventListener('click', evt => {
        evt.stopPropagation();
        if (editingSnapshotId === rec.id) {
          editingSnapshotId = '';
          editingSnapshotNoteDraft = '';
        } else {
          editingSnapshotId = rec.id;
          editingSnapshotNoteDraft = rec.note || '';
          confirmDeleteSnapshotId = '';
        }
        renderCatalogListOnly();
      });

      const expBtn = el(doc, 'button', 'stm-catalog-snap-op-btn', '导出');
      expBtn.type = 'button';
      expBtn.title = '导出独立带美化 .html 文件';
      expBtn.addEventListener('click', async evt => {
        evt.stopPropagation();
        const full = await getFloorSnapshot(rec.id);
        if (full) {
          void exportSnapshotRecord(full);
        }
      });

      const isConfirmDel = confirmDeleteSnapshotId === rec.id;
      const delBtn = el(
        doc,
        'button',
        `stm-catalog-snap-op-btn is-danger${isConfirmDel ? ' is-confirm' : ''}`,
        isConfirmDel ? '确认删?' : '删除',
      );
      delBtn.type = 'button';
      delBtn.addEventListener('click', async evt => {
        evt.stopPropagation();
        if (!isConfirmDel) {
          confirmDeleteSnapshotId = rec.id;
          editingSnapshotId = '';
          renderCatalogListOnly();
          return;
        }
        await deleteFloorSnapshot(rec.id);
        confirmDeleteSnapshotId = '';
        if (activeViewerSnapshot?.id === rec.id) {
          closeSnapshotViewer();
        }
        await refreshSnapshotCache({ reRender: true });
        toastMessage('已移除该条美化收藏', 'info');
      });

      opsRow.append(viewBtn, noteBtn, expBtn, delBtn);
      card.append(mainBtn, opsRow);

      if (editingSnapshotId === rec.id) {
        const noteRow = el(doc, 'div', 'stm-catalog-note-row');
        const noteInput = el(doc, 'input', 'stm-catalog-note-input');
        noteInput.type = 'text';
        noteInput.maxLength = 48;
        noteInput.placeholder = '输入收藏标题或备注（留空用自动标题）…';
        noteInput.value = editingSnapshotNoteDraft;
        noteInput.addEventListener('input', () => {
          editingSnapshotNoteDraft = noteInput.value;
        });
        const commitSnapNote = async () => {
          await updateFloorSnapshotNote(rec.id, editingSnapshotNoteDraft || noteInput.value);
          editingSnapshotId = '';
          editingSnapshotNoteDraft = '';
          await refreshSnapshotCache({ reRender: true });
        };
        noteInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter') {
            evt.preventDefault();
            void commitSnapNote();
          } else if (evt.key === 'Escape') {
            editingSnapshotId = '';
            editingSnapshotNoteDraft = '';
            renderCatalogListOnly();
          }
        });
        const saveBtn = el(doc, 'button', 'stm-catalog-note-save', '保存');
        saveBtn.type = 'button';
        saveBtn.addEventListener('click', () => void commitSnapNote());
        noteRow.append(noteInput, saveBtn);
        card.append(noteRow);
      }

      listWrap.append(card);
    }
  }

  function renderCatalogListOnly() {
    if (!catalogDockEl) return;
    const doc = root?.document;
    if (!doc) return;
    const ctx = getContext?.();
    const chat = Array.isArray(ctx?.chat) ? ctx.chat : [];
    const curChatKey = `${String(ctx?.characterId ?? ctx?.groupId ?? '')}:${String(
      typeof ctx?.getCurrentChatId === 'function' ? ctx.getCurrentChatId() : ctx?.chatId || '',
    )}`;
    if (curChatKey !== lastCatalogChatKey) {
      lastCatalogChatKey = curChatKey;
      catalogPage = 1;
    }
    const bookmarks = readChatBookmarks(ctx);
    const domTextByMesId = new Map();
    const domNodeByMesId = new Map();
    const chatEl = doc.getElementById?.('chat');
    if (chatEl && typeof chatEl.querySelectorAll === 'function') {
      const renderedNodes = chatEl.querySelectorAll('.mes[mesid]');
      for (const node of renderedNodes) {
        const mId = Number(node?.getAttribute?.('mesid'));
        if (!Number.isInteger(mId) || mId < 0) continue;
        domNodeByMesId.set(mId, node);
        const visible = extractVisibleDomMesText(node);
        if (visible) domTextByMesId.set(mId, visible);
      }
    }
    const isSnapshotsTab = catalogFilter === 'snapshots';
    const data = buildFloorCatalogEntries(chat, {
      bookmarks,
      filter: isSnapshotsTab ? 'all' : catalogFilter,
      query: isSnapshotsTab ? '' : catalogQuery,
      domTextByMesId,
    });

    const countEl = catalogDockEl._countEl;
    if (countEl) {
      countEl.textContent = isSnapshotsTab
        ? `共 ${cachedSnapshots.length} 条美化收藏`
        : data.hiddenCount > 0
          ? `共 ${data.totalCount} 楼 · ${data.hiddenCount} 隐藏`
          : `共 ${data.totalCount} 楼`;
    }

    const tabsWrap = catalogDockEl._tabsWrap;
    if (tabsWrap) {
      tabsWrap.replaceChildren();
      const tabDefs = [
        ['ai', `仅剧情 (${data.aiCount})`],
        ['all', `全部 (${data.totalCount})`],
        ['bookmarked', `书签 (${data.bookmarkCount})`],
        ['snapshots', `美化收藏 (${cachedSnapshots.length})`],
      ];
      for (const [id, label] of tabDefs) {
        const active = isSnapshotsTab ? id === 'snapshots' : data.effectiveFilter === id;
        const btn = el(doc, 'button', `stm-catalog-tab${active ? ' is-active' : ''}`, label);
        btn.type = 'button';
        btn.dataset.catalogFilter = id;
        btn.addEventListener('click', () => {
          catalogFilter = id;
          catalogPage = 1;
          confirmDeleteSnapshotId = '';
          editingSnapshotId = '';
          if (id === 'snapshots') {
            void refreshSnapshotCache({ reRender: true });
          }
          renderCatalogListOnly();
        });
        tabsWrap.append(btn);
      }

      if (!isSnapshotsTab) {
        const sortBtn = el(
          doc,
          'button',
          `stm-catalog-sort-btn${catalogSortOrder === 'desc' ? ' is-desc' : ''}`,
          catalogSortOrder === 'desc' ? '倒序 ↓' : '正序 ↑',
        );
        sortBtn.type = 'button';
        sortBtn.title =
          catalogSortOrder === 'desc'
            ? '当前按最新楼层在前（倒序）排列，点击切回正序'
            : '当前按从旧到新（正序）排列，点击切为倒序（最新楼在前）';
        sortBtn.addEventListener('click', () => {
          catalogSortOrder = catalogSortOrder === 'desc' ? 'asc' : 'desc';
          catalogPage = 1;
          try {
            root?.localStorage?.setItem?.(CATALOG_SORT_STORAGE_KEY, catalogSortOrder);
          } catch {
            // ignore storage errors
          }
          renderCatalogListOnly();
          if (catalogDockEl?._listWrap) catalogDockEl._listWrap.scrollTop = 0;
        });
        tabsWrap.append(sortBtn);

        const jumpEndBtn = el(doc, 'button', 'stm-catalog-end-btn', '最新楼顶');
        jumpEndBtn.type = 'button';
        jumpEndBtn.title = '跳到最新楼层的最开始';
        jumpEndBtn.addEventListener('click', () => {
          if (data.totalCount > 0) {
            void jumpToFloor(data.totalCount - 1);
          }
        });
        tabsWrap.append(jumpEndBtn);
      }
    }

    const listWrap = catalogDockEl._listWrap;
    const pagerWrap = catalogDockEl._pagerWrap;
    if (!listWrap) return;
    listWrap.replaceChildren();
    if (pagerWrap) {
      pagerWrap.replaceChildren();
      pagerWrap.hidden = true;
    }

    if (isSnapshotsTab) {
      renderSnapshotsTabContent(doc, ctx, listWrap);
      return;
    }

    if (data.items.length === 0) {
      const emptyText =
        data.totalCount === 0
          ? '当前还没有聊天楼层'
          : data.effectiveFilter === 'bookmarked'
            ? '还没有收藏书签，点楼层右侧星标即可加入'
            : '没有找到匹配的楼层';
      listWrap.append(el(doc, 'div', 'stm-catalog-empty', emptyText));
      return;
    }

    const paged = paginateFloorCatalogItems(data.items, {
      sortOrder: catalogSortOrder,
      page: catalogPage,
      pageSize: catalogPageSize,
    });
    catalogPage = paged.currentPage;

    if (pagerWrap && (paged.totalPages > 1 || paged.totalItems > 30)) {
      pagerWrap.hidden = false;
      const navGroup = el(doc, 'div', 'stm-catalog-pager-nav');
      const prevBtn = el(doc, 'button', 'stm-catalog-page-btn stm-catalog-page-prev', '上一页');
      prevBtn.type = 'button';
      prevBtn.disabled = paged.currentPage <= 1;
      prevBtn.addEventListener('click', () => {
        if (catalogPage <= 1) return;
        catalogPage -= 1;
        renderCatalogListOnly();
        listWrap.scrollTop = 0;
      });

      const pageInfo = el(
        doc,
        'span',
        'stm-catalog-page-info',
        `${paged.currentPage} / ${paged.totalPages} 页`,
      );

      const nextBtn = el(doc, 'button', 'stm-catalog-page-btn stm-catalog-page-next', '下一页');
      nextBtn.type = 'button';
      nextBtn.disabled = paged.currentPage >= paged.totalPages;
      nextBtn.addEventListener('click', () => {
        if (catalogPage >= paged.totalPages) return;
        catalogPage += 1;
        renderCatalogListOnly();
        listWrap.scrollTop = 0;
      });
      navGroup.append(prevBtn, pageInfo, nextBtn);

      const jumpGroup = el(doc, 'div', 'stm-catalog-page-jump');
      if (paged.totalPages > 1) {
        const pageInput = el(doc, 'input', 'stm-catalog-page-input');
        pageInput.type = 'number';
        pageInput.min = '1';
        pageInput.max = String(paged.totalPages);
        pageInput.inputMode = 'numeric';
        pageInput.placeholder = '页码';
        pageInput.setAttribute('aria-label', '输入要跳转的页码');
        const submitPageJump = () => {
          const wanted = parseInt(String(pageInput.value || '').trim(), 10);
          if (!Number.isFinite(wanted)) return;
          const clamped = Math.min(paged.totalPages, Math.max(1, wanted));
          catalogPage = clamped;
          renderCatalogListOnly();
          listWrap.scrollTop = 0;
        };
        pageInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter') {
            evt.preventDefault();
            submitPageJump();
          }
        });
        const goBtn = el(doc, 'button', 'stm-catalog-page-btn stm-catalog-page-go', '跳页');
        goBtn.type = 'button';
        goBtn.addEventListener('click', submitPageJump);
        jumpGroup.append(pageInput, goBtn);
      }

      const sizeSel = el(doc, 'select', 'stm-catalog-page-size-select');
      sizeSel.setAttribute('aria-label', '每页显示楼层数');
      for (const sz of CATALOG_PAGE_SIZES) {
        const opt = el(doc, 'option', '', sz === 0 ? '全部' : `${sz}条/页`);
        opt.value = String(sz);
        opt.selected = catalogPageSize === sz;
        sizeSel.append(opt);
      }
      sizeSel.value = String(catalogPageSize);
      sizeSel.addEventListener('change', () => {
        const nextSize = Number(sizeSel.value);
        catalogPageSize = CATALOG_PAGE_SIZES.includes(nextSize) ? nextSize : 50;
        catalogPage = 1;
        try {
          root?.localStorage?.setItem?.(CATALOG_PAGE_SIZE_STORAGE_KEY, String(catalogPageSize));
        } catch {
          // ignore
        }
        renderCatalogListOnly();
        listWrap.scrollTop = 0;
      });
      jumpGroup.append(sizeSel);
      pagerWrap.append(navGroup, jumpGroup);
    }

    for (const item of paged.items) {
      const row = el(
        doc,
        'div',
        `stm-catalog-row${item.bookmarked ? ' is-bookmarked' : ''}${item.hasHeading ? ' is-heading' : ''}${item.isHidden ? ' is-hidden-floor' : ''}`,
      );
      row.dataset.mesId = String(item.mesId);

      const mainBtn = el(doc, 'button', 'stm-catalog-row-main');
      mainBtn.type = 'button';
      mainBtn.addEventListener('click', () => {
        void jumpToFloor(item.mesId);
      });

      const floorTag = el(doc, 'span', 'stm-catalog-floor-num', `#${item.mesId}`);
      const titleSpan = el(doc, 'span', 'stm-catalog-row-title', item.displayTitle);
      mainBtn.append(floorTag);
      if (data.effectiveFilter === 'all' && item.isUser) {
        mainBtn.append(el(doc, 'span', 'stm-catalog-role-tag', '我'));
      }
      if (item.isHidden) {
        const hiddenTag = el(doc, 'span', 'stm-catalog-hidden-tag', '已隐藏');
        hiddenTag.title = '该楼层已隐藏（不会发给 AI）';
        mainBtn.append(hiddenTag);
      }
      mainBtn.append(titleSpan);

      const actionsWrap = el(doc, 'div', 'stm-catalog-row-actions');
      const inspectBtn = el(doc, 'button', 'stm-catalog-icon-btn stm-catalog-inspect-btn');
      inspectBtn.type = 'button';
      inspectBtn.title = '直查 / 编辑此楼原文（免跳转等待）';
      inspectBtn.setAttribute('aria-label', inspectBtn.title);
      inspectBtn.innerHTML = svgMarkup('file');
      inspectBtn.addEventListener('click', evt => {
        evt.stopPropagation();
        openFloorEditor(item.mesId);
      });
      actionsWrap.append(inspectBtn);

      if (item.bookmarked) {
        const noteBtn = el(doc, 'button', 'stm-catalog-icon-btn stm-catalog-note-btn');
        noteBtn.type = 'button';
        noteBtn.title = '给这条书签写短标题';
        noteBtn.setAttribute('aria-label', noteBtn.title);
        noteBtn.innerHTML = svgMarkup('edit');
        noteBtn.addEventListener('click', evt => {
          evt.stopPropagation();
          if (editingBookmarkMesId === item.mesId) {
            editingBookmarkMesId = -1;
            editingBookmarkDraft = '';
          } else {
            editingBookmarkMesId = item.mesId;
            editingBookmarkDraft = item.bookmarkNote || '';
          }
          renderCatalogListOnly();
        });
        actionsWrap.append(noteBtn);
      }

      const snapBtn = el(doc, 'button', 'stm-catalog-icon-btn stm-catalog-snapshot-btn');
      snapBtn.type = 'button';
      snapBtn.title = '带美化收藏此楼（留存当前美化排版与状态栏）';
      snapBtn.setAttribute('aria-label', snapBtn.title);
      snapBtn.innerHTML = svgMarkup('star');
      snapBtn.addEventListener('click', async evt => {
        evt.stopPropagation();
        let node = domNodeByMesId.get(item.mesId) || null;
        if (!node) {
          const liveChat = doc.getElementById?.('chat');
          node = queryFloorNodeInChat(liveChat, item.mesId);
        }
        if (!node) {
          toastMessage('该楼层尚未加载到画面，请先点楼层跳过去后再带美化收藏', 'info');
          return;
        }
        await collectStyledFloorFromDom(node, { titleHint: item.displayTitle });
      });
      actionsWrap.append(snapBtn);

      const starBtn = el(
        doc,
        'button',
        `stm-catalog-icon-btn stm-catalog-star-btn${item.bookmarked ? ' is-active' : ''}`,
      );
      starBtn.type = 'button';
      starBtn.title = item.bookmarked ? '取消书签' : '加入书签';
      starBtn.setAttribute('aria-label', starBtn.title);
      starBtn.innerHTML = svgMarkup('bookmark');
      starBtn.addEventListener('click', evt => {
        evt.stopPropagation();
        toggleBookmark(item.mesId);
      });
      actionsWrap.append(starBtn);

      row.append(mainBtn, actionsWrap);
      listWrap.append(row);

      if (item.bookmarked && editingBookmarkMesId === item.mesId) {
        const noteRow = el(doc, 'div', 'stm-catalog-note-row');
        const noteInput = el(doc, 'input', 'stm-catalog-note-input');
        noteInput.type = 'text';
        noteInput.maxLength = 40;
        noteInput.placeholder = '输入章节短标签（留空还原自动提取）…';
        noteInput.value = editingBookmarkDraft;
        noteInput.addEventListener('input', () => {
          editingBookmarkDraft = noteInput.value;
        });
        const commitNote = () => {
          setBookmarkNote(item.mesId, editingBookmarkDraft || noteInput.value);
          editingBookmarkMesId = -1;
          editingBookmarkDraft = '';
          renderCatalogListOnly();
        };
        noteInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter') {
            evt.preventDefault();
            commitNote();
          } else if (evt.key === 'Escape') {
            editingBookmarkMesId = -1;
            editingBookmarkDraft = '';
            renderCatalogListOnly();
          }
        });
        const saveBtn = el(doc, 'button', 'stm-catalog-note-save', '保存');
        saveBtn.type = 'button';
        saveBtn.addEventListener('click', commitNote);
        noteRow.append(noteInput, saveBtn);
        listWrap.append(noteRow);
      }
    }
  }

  function ensureCatalogDock(doc) {
    if (catalogDockEl && catalogDockEl.isConnected) return catalogDockEl;
    doc.getElementById?.('stm-catalog-dock')?.remove?.();

    const dock = el(doc, 'aside', 'stm-dock stm-catalog-dock');
    dock.id = 'stm-catalog-dock';
    dock.setAttribute('role', 'dialog');
    dock.setAttribute('aria-label', '楼层目录');

    const head = el(doc, 'div', 'stm-catalog-header');
    const titleWrap = el(doc, 'div', 'stm-catalog-title-wrap');
    titleWrap.append(
      createIconNode(doc, 'toc', 'stm-inline-svg'),
      el(doc, 'strong', 'stm-catalog-title', '楼层目录'),
    );
    const countEl = el(doc, 'span', 'stm-catalog-count', '');
    titleWrap.append(countEl);

    const closeBtn = el(doc, 'button', 'stm-catalog-close-btn');
    closeBtn.type = 'button';
    closeBtn.title = '关闭目录';
    closeBtn.setAttribute('aria-label', '关闭目录');
    closeBtn.innerHTML = svgMarkup('close');
    closeBtn.addEventListener('click', () => closeCatalog());
    head.append(titleWrap, closeBtn);

    const body = el(doc, 'div', 'stm-dock-body stm-catalog-body');

    const searchWrap = el(doc, 'div', 'stm-catalog-search-wrap');
    const searchInput = el(doc, 'input', 'stm-catalog-search-input');
    searchInput.type = 'search';
    searchInput.placeholder = '搜楼层号（如 #12）、标题或正文关键词…';
    searchInput.value = catalogQuery;
    searchInput.addEventListener('input', () => {
      catalogQuery = searchInput.value;
      catalogPage = 1;
      renderCatalogListOnly();
    });
    searchWrap.append(createIconNode(doc, 'search', 'stm-catalog-search-icon'), searchInput);

    const tabsWrap = el(doc, 'div', 'stm-catalog-tabs');
    const listWrap = el(doc, 'div', 'stm-catalog-list');
    const pagerWrap = el(doc, 'div', 'stm-catalog-pager');
    pagerWrap.hidden = true;

    body.append(searchWrap, tabsWrap, listWrap, pagerWrap);
    dock.append(head, body);
    dock._countEl = countEl;
    dock._searchInput = searchInput;
    dock._tabsWrap = tabsWrap;
    dock._listWrap = listWrap;
    dock._pagerWrap = pagerWrap;

    doc.body?.append(dock);
    catalogDockEl = dock;
    return dock;
  }

  function attachOutsideDismiss() {
    outsideCleanup?.();
    const doc = root?.document;
    if (!doc) return;
    const onPointerDown = evt => {
      if (!catalogOpen || !catalogDockEl) return;
      const target = evt?.target;
      if (snapshotViewerEl && target && snapshotViewerEl.contains?.(target)) return;
      if (floorEditorEl && target && floorEditorEl.contains?.(target)) return;
      if (target && catalogDockEl.contains?.(target)) return;
      if (target?.closest?.('#stm-option-catalog')) return;
      closeCatalog();
    };
    const onKeyDown = evt => {
      if (evt?.key === 'Escape' && catalogOpen) {
        if (floorEditorEl) {
          closeFloorEditor();
          return;
        }
        if (snapshotViewerEl) {
          closeSnapshotViewer();
          return;
        }
        closeCatalog();
      }
    };
    doc.addEventListener?.('pointerdown', onPointerDown, true);
    doc.addEventListener?.('keydown', onKeyDown);
    outsideCleanup = () => {
      doc.removeEventListener?.('pointerdown', onPointerDown, true);
      doc.removeEventListener?.('keydown', onKeyDown);
    };
  }

  function openCatalog(initialFilter = '') {
    const doc = root?.document;
    if (!doc) return;
    onBeforeOpenCatalog?.();
    closeAllNativeDrawers();
    ensureCatalogDock(doc);
    if (
      initialFilter === 'ai' ||
      initialFilter === 'all' ||
      initialFilter === 'bookmarked' ||
      initialFilter === 'snapshots'
    ) {
      catalogFilter = initialFilter;
    }
    catalogOpen = true;
    editingBookmarkMesId = -1;
    editingBookmarkDraft = '';
    editingSnapshotId = '';
    confirmDeleteSnapshotId = '';
    if (catalogDockEl._searchInput) {
      catalogDockEl._searchInput.value = catalogQuery;
    }
    catalogDockEl.classList.add('is-open');
    renderCatalogListOnly();
    void refreshSnapshotCache({ reRender: true });
    attachOutsideDismiss();
    onOpenStateChange?.(true);
  }

  function closeCatalog() {
    closeFloorEditor();
    closeSnapshotViewer();
    if (!catalogOpen && !catalogDockEl) return;
    catalogOpen = false;
    editingBookmarkMesId = -1;
    editingBookmarkDraft = '';
    editingSnapshotId = '';
    confirmDeleteSnapshotId = '';
    outsideCleanup?.();
    outsideCleanup = null;
    catalogDockEl?.classList?.remove?.('is-open');
    catalogDockEl?.remove?.();
    catalogDockEl = null;
    onOpenStateChange?.(false);
  }

  function toggleCatalog() {
    if (catalogOpen) closeCatalog();
    else openCatalog();
  }

  // ===========================================================================
  // 自动滚动（自动阅读）：GPU 合成器分段接力引擎（参考 @matt1tyahu 自动滚屏 V1.1 思路），
  // 绕过 JS 帧率与主线程 scrollTop 抖动，满帧适配 60/90/120Hz；不支持 WAAPI 时自动降级 rAF。
  // ===========================================================================

  function lockScrollTarget(el) {
    if (!el?.style) return;
    el.style.setProperty?.('scroll-behavior', 'auto', 'important');
    el.style.setProperty?.('scroll-snap-type', 'none', 'important');
    el.style.setProperty?.('overflow-anchor', 'none', 'important');
  }

  function unlockScrollTarget(el) {
    if (!el?.style) return;
    el.style.removeProperty?.('scroll-behavior');
    el.style.removeProperty?.('scroll-snap-type');
    el.style.removeProperty?.('overflow-anchor');
  }

  function bindAutoScrollTarget(el) {
    if (autoScrollTargetEl === el) return;
    if (autoScrollTargetEl) {
      unlockScrollTarget(autoScrollTargetEl);
    }
    autoScrollTargetEl = el || null;
    if (autoScrollTargetEl && autoScrollActive && !autoScrollPaused) {
      lockScrollTarget(autoScrollTargetEl);
    }
  }

  function syncAutoScrollPillUi() {
    if (!autoScrollPillEl) return;
    const speed = AUTOSCROLL_SPEEDS[autoScrollSpeedIdx] || AUTOSCROLL_SPEEDS[1];
    const toggleBtn = autoScrollPillEl._toggleBtn;
    const speedBtn = autoScrollPillEl._speedBtn;
    autoScrollPillEl.classList.toggle('is-paused', autoScrollPaused);
    if (toggleBtn) {
      toggleBtn.innerHTML = svgMarkup(autoScrollPaused ? 'play' : 'pause');
      toggleBtn.title = autoScrollPaused ? '继续自动滚动' : '暂停自动滚动';
      toggleBtn.setAttribute('aria-label', toggleBtn.title);
    }
    if (speedBtn) {
      speedBtn.textContent = autoScrollPaused ? `已暂停 · ${speed.label}` : `滚动 · ${speed.label}`;
    }
  }

  function cancelAutoScrollFrame() {
    if (autoScrollRaf) {
      if (typeof root?.cancelAnimationFrame === 'function') {
        root.cancelAnimationFrame(autoScrollRaf);
      } else {
        clearTimeout(autoScrollRaf);
      }
      autoScrollRaf = 0;
    }
  }

  function settleGpuSegment(continueNext = false) {
    if (autoScrollGpuAnims.length === 0) {
      autoScrollSegDist = 0;
      if (continueNext && autoScrollActive && !autoScrollPaused && !root?.document?.hidden) {
        startAutoScrollEngine();
      }
      return;
    }

    let moved = 0;
    const master = autoScrollGpuAnims[0];
    if (master) {
      if (master.playState === 'finished') {
        moved = autoScrollSegDist;
      } else if (typeof master.currentTime === 'number' && master.currentTime > 0) {
        moved = Math.min(autoScrollSegDist, (master.currentTime / 1000) * autoScrollSegSpeed);
      }
    }

    if (autoScrollTargetEl && moved > 0.5) {
      const maxScrollTop = Math.max(
        0,
        (Number(autoScrollTargetEl.scrollHeight) || 0) - (Number(autoScrollTargetEl.clientHeight) || 0),
      );
      const nextTop =
        maxScrollTop > 0
          ? Math.min(maxScrollTop, autoScrollSegStart + moved)
          : autoScrollSegStart + moved;
      autoScrollTargetEl.scrollTop = nextTop;
    }

    for (let i = 0; i < autoScrollGpuAnims.length; i += 1) {
      try {
        autoScrollGpuAnims[i].onfinish = null;
        autoScrollGpuAnims[i].cancel?.();
      } catch {
        // ignore cancel error
      }
    }
    autoScrollGpuAnims = [];
    autoScrollSegDist = 0;

    if (continueNext && autoScrollActive && !autoScrollPaused && !root?.document?.hidden) {
      startAutoScrollEngine();
    }
  }

  function pauseAutoScroll(reason = '') {
    if (!autoScrollActive || autoScrollPaused) return;
    autoScrollPaused = true;
    autoScrollCarryPx = 0;
    settleGpuSegment(false);
    cancelAutoScrollFrame();
    autoScrollEngine = 'idle';
    if (autoScrollTargetEl) {
      unlockScrollTarget(autoScrollTargetEl);
    }
    syncAutoScrollPillUi();
    if (reason === 'bottom') {
      toastMessage('已滚动至对话底部', 'info');
    }
    onAutoScrollStateChange?.(false);
  }

  function stepAutoScroll(nowTs) {
    autoScrollRaf = 0;
    if (!autoScrollActive || autoScrollPaused) return;
    const doc = root?.document;
    const chatEl = doc?.getElementById?.('chat');
    if (!chatEl) {
      stopAutoScroll();
      return;
    }

    const ts = Number.isFinite(nowTs) ? nowTs : Date.now();
    const dtMs = autoScrollLastTs > 0 ? Math.min(80, Math.max(0, ts - autoScrollLastTs)) : 16;
    autoScrollLastTs = ts;

    const maxScrollTop = Math.max(0, (Number(chatEl.scrollHeight) || 0) - (Number(chatEl.clientHeight) || 0));
    const curTop = Number(chatEl.scrollTop) || 0;
    if (maxScrollTop > 4 && curTop >= maxScrollTop - 2) {
      pauseAutoScroll('bottom');
      return;
    }

    const speed = AUTOSCROLL_SPEEDS[autoScrollSpeedIdx] || AUTOSCROLL_SPEEDS[1];
    autoScrollCarryPx += (speed.pxPerSec * dtMs) / 1000;
    const wholePx = Math.trunc(autoScrollCarryPx);
    if (wholePx >= 1) {
      autoScrollCarryPx -= wholePx;
      const nextTop = maxScrollTop > 0 ? Math.min(maxScrollTop, curTop + wholePx) : curTop + wholePx;
      chatEl.scrollTop = nextTop;
      if (maxScrollTop > 4 && nextTop >= maxScrollTop - 1) {
        pauseAutoScroll('bottom');
        return;
      }
    }

    const req = root?.requestAnimationFrame || (fn => setTimeout(() => fn(Date.now()), 16));
    autoScrollRaf = req(stepAutoScroll);
  }

  function tryStartGpuSegment(chatEl, speedPxPerSec) {
    if (!chatEl || typeof chatEl.getBoundingClientRect !== 'function') return false;
    const maxScrollTop = Math.max(0, (Number(chatEl.scrollHeight) || 0) - (Number(chatEl.clientHeight) || 0));
    const startTop = Number(chatEl.scrollTop) || 0;
    const remaining = maxScrollTop - startTop;
    if (maxScrollTop > 4 && remaining <= 1.5) {
      pauseAutoScroll('bottom');
      return true;
    }
    if (remaining <= 1) return false;

    const dist = Math.min(remaining, Math.max(AUTOSCROLL_GPU_SEGMENT_MAX_PX, speedPxPerSec * 8));
    const chatRect = chatEl.getBoundingClientRect();
    if (!chatRect || chatRect.height <= 0) return false;

    const minTop = chatRect.top - 250;
    const maxBottom = chatRect.bottom + dist + 250;
    const children = chatEl.children || [];
    const targets = [];

    for (let i = 0; i < children.length; i += 1) {
      const ch = children[i];
      if (!ch || ch.tagName === 'STYLE' || ch.tagName === 'SCRIPT') continue;
      if (typeof ch.animate !== 'function' || typeof ch.getBoundingClientRect !== 'function') continue;
      const r = ch.getBoundingClientRect();
      if (r && r.height > 0 && r.bottom >= minTop && r.top <= maxBottom) {
        targets.push(ch);
      }
    }

    if (targets.length === 0) return false;

    const durationMs = Math.max(16, (dist / speedPxPerSec) * 1000);
    const keyframes = [
      { transform: 'translate3d(0, 0, 0)' },
      { transform: `translate3d(0, -${dist}px, 0)` },
    ];
    const timing = {
      duration: durationMs,
      easing: 'linear',
      fill: 'forwards',
    };

    const anims = [];
    try {
      for (let i = 0; i < targets.length; i += 1) {
        const anim = targets[i].animate(keyframes, timing);
        if (!anim) continue;
        anims.push(anim);
      }
    } catch {
      for (const anim of anims) {
        try {
          anim.cancel?.();
        } catch {
          // ignore
        }
      }
      return false;
    }

    if (anims.length === 0) return false;

    autoScrollSegStart = startTop;
    autoScrollSegDist = dist;
    autoScrollSegSpeed = speedPxPerSec;
    autoScrollGpuAnims = anims;
    autoScrollEngine = 'gpu';

    anims[0].onfinish = () => {
      if (!autoScrollActive || autoScrollPaused || root?.document?.hidden) return;
      settleGpuSegment(true);
    };
    return true;
  }

  function startAutoScrollEngine() {
    if (!autoScrollActive || autoScrollPaused) return;
    const doc = root?.document;
    const chatEl = doc?.getElementById?.('chat');
    if (!chatEl) {
      stopAutoScroll();
      return;
    }

    bindAutoScrollTarget(chatEl);
    lockScrollTarget(chatEl);
    cancelAutoScrollFrame();

    const speed = AUTOSCROLL_SPEEDS[autoScrollSpeedIdx] || AUTOSCROLL_SPEEDS[1];
    if (tryStartGpuSegment(chatEl, speed.pxPerSec)) {
      return;
    }

    // 降级兜底：无 WAAPI 或无可见子节点时走平滑 rAF 推进
    autoScrollEngine = 'raf';
    autoScrollLastTs = 0;
    autoScrollCarryPx = 0;
    const req = root?.requestAnimationFrame || (fn => setTimeout(() => fn(Date.now()), 16));
    autoScrollRaf = req(stepAutoScroll);
  }

  function resumeAutoScroll() {
    if (!autoScrollActive) return;
    autoScrollPaused = false;
    autoScrollLastTs = 0;
    autoScrollCarryPx = 0;
    syncAutoScrollPillUi();
    settleGpuSegment(false);
    cancelAutoScrollFrame();
    startAutoScrollEngine();
    onAutoScrollStateChange?.(true);
  }

  function cycleAutoScrollSpeed() {
    autoScrollSpeedIdx = (autoScrollSpeedIdx + 1) % AUTOSCROLL_SPEEDS.length;
    try {
      root?.localStorage?.setItem?.(AUTOSCROLL_SPEED_STORAGE_KEY, String(autoScrollSpeedIdx));
    } catch {
      // ignore storage errors
    }
    syncAutoScrollPillUi();
    if (autoScrollActive && !autoScrollPaused && autoScrollGpuAnims.length > 0) {
      settleGpuSegment(true);
    }
  }

  function ensureAutoScrollPill(doc) {
    if (autoScrollPillEl && autoScrollPillEl.isConnected) return autoScrollPillEl;
    doc.getElementById?.('stm-autoscroll-pill')?.remove?.();

    const pill = el(doc, 'div', 'stm-autoscroll-pill');
    pill.id = 'stm-autoscroll-pill';
    pill.setAttribute('role', 'region');
    pill.setAttribute('aria-label', '自动滚动控制条');

    const toggleBtn = el(doc, 'button', 'stm-autoscroll-btn stm-autoscroll-toggle');
    toggleBtn.type = 'button';
    toggleBtn.addEventListener('click', evt => {
      evt.stopPropagation();
      if (autoScrollPaused) resumeAutoScroll();
      else pauseAutoScroll('user');
    });

    const speedBtn = el(doc, 'button', 'stm-autoscroll-speed');
    speedBtn.type = 'button';
    speedBtn.title = '点击切换滚动速度（慢 / 适中 / 快 / 较快）';
    speedBtn.addEventListener('click', evt => {
      evt.stopPropagation();
      cycleAutoScrollSpeed();
    });

    const closeBtn = el(doc, 'button', 'stm-autoscroll-btn stm-autoscroll-close');
    closeBtn.type = 'button';
    closeBtn.title = '结束自动滚动';
    closeBtn.setAttribute('aria-label', '结束自动滚动');
    closeBtn.innerHTML = svgMarkup('close');
    closeBtn.addEventListener('click', evt => {
      evt.stopPropagation();
      stopAutoScroll();
    });

    pill.append(toggleBtn, speedBtn, closeBtn);
    pill._toggleBtn = toggleBtn;
    pill._speedBtn = speedBtn;

    doc.body?.append(pill);
    autoScrollPillEl = pill;
    return pill;
  }

  function attachAutoScrollInterruptGuards(doc) {
    autoScrollCleanup?.();
    const onInteract = evt => {
      if (!autoScrollActive || autoScrollPaused) return;
      const target = evt?.target;
      if (target && autoScrollPillEl?.contains?.(target)) return;
      pauseAutoScroll('interact');
    };
    const onKeyDown = evt => {
      if (!autoScrollActive || autoScrollPaused) return;
      if (
        ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Escape'].includes(
          evt?.key,
        )
      ) {
        if (evt.key === 'Escape') {
          stopAutoScroll();
        } else {
          pauseAutoScroll('key');
        }
      }
    };
    const onVisibility = () => {
      if (doc.hidden && autoScrollActive && !autoScrollPaused) {
        pauseAutoScroll('hidden');
      }
    };

    root?.addEventListener?.('wheel', onInteract, { passive: true });
    root?.addEventListener?.('touchstart', onInteract, { passive: true });
    doc.addEventListener?.('keydown', onKeyDown);
    doc.addEventListener?.('visibilitychange', onVisibility);
    autoScrollCleanup = () => {
      root?.removeEventListener?.('wheel', onInteract);
      root?.removeEventListener?.('touchstart', onInteract);
      doc.removeEventListener?.('keydown', onKeyDown);
      doc.removeEventListener?.('visibilitychange', onVisibility);
    };
  }

  function startAutoScroll() {
    const doc = root?.document;
    if (!doc) return false;
    const chatEl = doc.getElementById?.('chat');
    if (!chatEl) {
      toastMessage('请先进入角色对话再开启自动滚动', 'info');
      return false;
    }
    autoScrollActive = true;
    ensureAutoScrollPill(doc);
    attachAutoScrollInterruptGuards(doc);
    resumeAutoScroll();
    return true;
  }

  function stopAutoScroll() {
    const wasActive = autoScrollActive;
    autoScrollActive = false;
    autoScrollPaused = false;
    autoScrollLastTs = 0;
    autoScrollCarryPx = 0;
    settleGpuSegment(false);
    cancelAutoScrollFrame();
    autoScrollEngine = 'idle';
    if (autoScrollTargetEl) {
      unlockScrollTarget(autoScrollTargetEl);
      autoScrollTargetEl = null;
    }
    autoScrollCleanup?.();
    autoScrollCleanup = null;
    autoScrollPillEl?.remove?.();
    autoScrollPillEl = null;
    if (wasActive) {
      onAutoScrollStateChange?.(false);
    }
  }

  function toggleAutoScroll() {
    if (autoScrollActive) {
      stopAutoScroll();
      return false;
    }
    return startAutoScroll();
  }

  function handleChatChanged() {
    clearJumpSettleTimer();
    closeFloorEditor();
    catalogQuery = '';
    editingBookmarkMesId = -1;
    editingBookmarkDraft = '';
    stopAutoScroll();
    if (catalogOpen) {
      renderCatalogListOnly();
    }
  }

  function destroy() {
    clearJumpSettleTimer();
    if (flashTimer) {
      clearTimeout(flashTimer);
      flashTimer = 0;
    }
    closeCatalog();
    stopAutoScroll();
  }

  return {
    openCatalog,
    closeCatalog,
    toggleCatalog,
    isCatalogOpen: () => catalogOpen,
    isSnapshotViewerOpen: () => Boolean(snapshotViewerEl && snapshotViewerEl.isConnected),
    closeSnapshotViewer,
    openFloorEditor,
    closeFloorEditor,
    isFloorEditorOpen: () => Boolean(floorEditorEl && floorEditorEl.isConnected),
    collectStyledFloorFromDom,
    jumpToFloor,
    startAutoScroll,
    pauseAutoScroll,
    resumeAutoScroll,
    stopAutoScroll,
    toggleAutoScroll,
    cycleAutoScrollSpeed,
    isAutoScrollActive: () => autoScrollActive,
    isAutoScrollRunning: () => autoScrollActive && !autoScrollPaused,
    getAutoScrollEngine: () => autoScrollEngine,
    getAutoScrollSpeed: () => AUTOSCROLL_SPEEDS[autoScrollSpeedIdx] || AUTOSCROLL_SPEEDS[1],
    handleChatChanged,
    destroy,
  };
}
