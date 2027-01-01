/**
 * SillyTavern 伴侣 (st-mate) · 带美化楼层收藏夹持久化仓库与保真快照引擎 (floor-snapshot-store.js)
 *
 * 设计准则：
 * 1. 全部收藏快照存放在浏览器 / TauriTavern 本地 IndexedDB (`stm_floor_snapshots_v1`)，0 字节写入 `settings.json`，绝不膨胀酒馆配置；
 * 2. 捕获时原地克隆目标 `.mes` DOM（含 `.mes_text` 与《酒馆助手》`.TH-streaming` / `.TH-render`），同步冻结同源嵌套状态栏 iframe 的实渲染画面，
 *    自动打包当下生效的酒馆美化主题 (`#custom-style` / `--SmartTheme*` 变量)、伴侣 `Aa` 排版与字体样式、外链字体表与底图背景；
 * 3. 彻底剥离 `<script>`、`on*` 内联事件与 `javascript:` 危险协议，仅输出 100% 静态无脚本的高保真独立单页 HTML（既可在隔离预览窗内原样重温，也可一键导出 `.html` 永久留档）。
 */

const DB_NAME = 'stm_floor_snapshots_v1';
const STORE_NAME = 'snapshots';
export const MAX_FLOOR_SNAPSHOTS = 200;
const MAX_COLLECTED_CSS_CHARS = 380 * 1024;
const MAX_HTML_DOC_CHARS = 2.5 * 1024 * 1024;

const MEM_FALLBACK_KEY = Symbol.for('stm.floorSnapshotsMemFallback');
const memFallbackRecords =
  globalThis[MEM_FALLBACK_KEY] || (globalThis[MEM_FALLBACK_KEY] = new Map());

const CORE_THEME_VARS = Object.freeze([
  '--SmartThemeBodyColor',
  '--SmartThemeEmColor',
  '--SmartThemeUnderlineColor',
  '--SmartThemeQuoteColor',
  '--SmartThemeFastUIBgColor',
  '--SmartThemeBlurTintColor',
  '--SmartThemeChatTintColor',
  '--SmartThemeUserMesBlurTintColor',
  '--SmartThemeBotMesBlurTintColor',
  '--SmartThemeShadowColor',
  '--SmartThemeBorderColor',
  '--mainFontSize',
  '--mainFontFamily',
  '--monoFontFamily',
  '--avatar-base-height',
  '--avatar-base-width',
  '--avatar-base-border-radius-round',
  '--blurStrength',
  '--shadowWidth',
  '--fontScale',
  '--nt-body',
  '--nt-serif',
  '--jd-font',
]);

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createSnapshotId() {
  return `snap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function openSnapshotDb() {
  const idb = globalThis.indexedDB;
  if (!idb || typeof idb.open !== 'function') {
    return Promise.resolve(null);
  }
  return new Promise(resolve => {
    try {
      const req = idb.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function sanitizeRecordSummary(rec) {
  if (!rec || typeof rec !== 'object' || !rec.id) return null;
  return {
    id: String(rec.id),
    createdAt: Number(rec.createdAt) || 0,
    charName: String(rec.charName || '').trim(),
    charAvatar: String(rec.charAvatar || '').trim(),
    chatId: String(rec.chatId || '').trim(),
    mesId: Number.isInteger(Number(rec.mesId)) ? Number(rec.mesId) : -1,
    isUser: Boolean(rec.isUser),
    themeName: String(rec.themeName || '').trim(),
    title: String(rec.title || '').trim() || '收藏楼层',
    note: String(rec.note || '').trim(),
    excerpt: String(rec.excerpt || '').trim(),
    byteSize: Number(rec.byteSize) || String(rec.htmlDoc || '').length,
  };
}

function sanitizeFullRecord(rec) {
  const summary = sanitizeRecordSummary(rec);
  if (!summary) return null;
  return {
    ...summary,
    htmlDoc: String(rec.htmlDoc || ''),
  };
}

function sortRecordsDesc(list) {
  return [...list].sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
}

const STRIP_CHROME_CLASSES = Object.freeze([
  'stm-floor-bar',
  'stm-floor-edit-bar',
  'mes_buttons',
  'extraMesButtons',
  'swipe_left',
  'swipe_right',
  'swipes-counter',
  'mes_edit_buttons',
]);

function sanitizeDomTreeForStaticSnapshot(rootNode, baseHref = '') {
  if (!rootNode) return;

  // 1) 解除流畅渲染引擎的离屏休眠类
  rootNode.classList?.remove?.('stm-mes-hibernate');
  if (rootNode.dataset?.stmOffscreen) {
    delete rootNode.dataset.stmOffscreen;
  }

  // 2) 单次 DFS 遍历：移除可执行脚本与伴侣/酒馆交互控制条，剥离内联事件与危险协议，并补全相对资源链接
  const shouldStripElement = el => {
    const tag = String(el?.tagName || '').toUpperCase();
    if (tag === 'SCRIPT' || tag === 'NOSCRIPT') return true;
    const cl = el?.classList;
    if (cl && typeof cl.contains === 'function') {
      for (const cls of STRIP_CHROME_CLASSES) {
        if (cl.contains(cls)) return true;
      }
    }
    return false;
  };

  const scrubElementAttrs = el => {
    const attrs = el?.attributes ? [...el.attributes] : [];
    for (const attr of attrs) {
      const name = Array.isArray(attr) ? String(attr[0] || '') : String(attr?.name || '');
      const lower = name.toLowerCase();
      const val = Array.isArray(attr) ? String(attr[1] || '') : String(attr?.value || '');
      if (lower.startsWith('on')) {
        el.removeAttribute?.(name);
        continue;
      }
      if (
        (lower === 'href' || lower === 'src' || lower === 'xlink:href' || lower === 'action') &&
        /^\s*(?:javascript|vbscript):/i.test(val)
      ) {
        el.removeAttribute?.(name);
        continue;
      }
      if (
        baseHref &&
        (lower === 'src' || lower === 'poster') &&
        val &&
        !/^(?:https?:|data:|blob:|#|\/\/)/i.test(val)
      ) {
        try {
          el.setAttribute?.(name, new URL(val, baseHref).href);
        } catch {
          // ignore malformed relative url
        }
      }
    }
  };

  const walk = node => {
    if (!node) return;
    scrubElementAttrs(node);
    const kids = [...(node.children || [])];
    for (const child of kids) {
      if (shouldStripElement(child)) {
        child?.remove?.();
        continue;
      }
      walk(child);
    }
  };

  walk(rootNode);
}

function freezeNestedSameOriginIframes(liveMesEl, clonedMesEl, baseHref = '') {
  if (
    !liveMesEl ||
    !clonedMesEl ||
    typeof liveMesEl.querySelectorAll !== 'function' ||
    typeof clonedMesEl.querySelectorAll !== 'function'
  ) {
    return;
  }
  const liveFrames = [...liveMesEl.querySelectorAll('iframe')];
  const clonedFrames = [...clonedMesEl.querySelectorAll('iframe')];
  const count = Math.min(liveFrames.length, clonedFrames.length);
  for (let i = 0; i < count; i += 1) {
    const liveFrame = liveFrames[i];
    const clonedFrame = clonedFrames[i];
    if (!liveFrame || !clonedFrame) continue;
    try {
      const rect = liveFrame.getBoundingClientRect?.();
      if (rect && rect.height > 20) {
        const h = Math.round(rect.height);
        const curStyle = clonedFrame.getAttribute?.('style') || '';
        clonedFrame.setAttribute?.(
          'style',
          `${curStyle}${curStyle && !curStyle.trim().endsWith(';') ? ';' : ''}height:${h}px;min-height:${h}px;width:100%;border:0;`,
        );
      }
      const innerDoc = liveFrame.contentDocument;
      if (innerDoc?.documentElement && typeof innerDoc.documentElement.cloneNode === 'function') {
        const innerClone = innerDoc.documentElement.cloneNode(true);
        sanitizeDomTreeForStaticSnapshot(innerClone, baseHref);
        const serialized = `<!doctype html>\n${innerClone.outerHTML || ''}`;
        clonedFrame.removeAttribute?.('src');
        clonedFrame.setAttribute?.('srcdoc', serialized);
        clonedFrame.setAttribute?.('sandbox', 'allow-same-origin');
      } else {
        // 无法读取跨域 iframe 时继续强制无脚本沙箱
        clonedFrame.setAttribute?.('sandbox', 'allow-same-origin');
      }
    } catch {
      clonedFrame.setAttribute?.('sandbox', 'allow-same-origin');
    }
  }
}

function collectStyleAndFontTags(doc, ctx, baseHref = '') {
  const fontLinks = [];
  const seenLinkHrefs = new Set();
  const styleChunks = [];
  let totalCssChars = 0;

  const pushCssChunk = (label, rawCss) => {
    const text = String(rawCss || '').trim();
    if (!text) return;
    if (totalCssChars >= MAX_COLLECTED_CSS_CHARS) return;
    const remaining = MAX_COLLECTED_CSS_CHARS - totalCssChars;
    const slice = text.length > remaining ? text.slice(0, remaining) : text;
    totalCssChars += slice.length;
    styleChunks.push(`/* ${label} */\n${slice}`);
  };

  // 1) 外链字体样式表（Google Fonts / ZeoSeven / 常见字体 CDN）
  const links = doc?.querySelectorAll?.('link[rel="stylesheet"]') || [];
  for (const link of links) {
    const rawHref = String(link?.getAttribute?.('href') || '').trim();
    if (!rawHref) continue;
    let absHref = rawHref;
    if (baseHref && !/^(?:https?:|data:|blob:)/i.test(rawHref)) {
      try {
        absHref = new URL(rawHref, baseHref).href;
      } catch {
        // ignore
      }
    }
    const isFontSheet =
      link?.id?.startsWith?.('stm-font-') ||
      /fonts\.googleapis\.com|fonts\.gstatic\.com|zeoseven|fontsapi|font/i.test(absHref);
    if (isFontSheet && !seenLinkHrefs.has(absHref)) {
      seenLinkHrefs.add(absHref);
      fontLinks.push(`<link rel="stylesheet" href="${escapeHtml(absHref)}">`);
    }
  }

  // 2) 酒馆主题自定义 CSS (#custom-style 或 powerUserSettings.custom_css)
  const customStyleEl = doc?.getElementById?.('custom-style');
  const hostThemeCss =
    String(customStyleEl?.textContent || '').trim() ||
    String(ctx?.powerUserSettings?.custom_css || '').trim();
  if (hostThemeCss) {
    pushCssChunk('host-theme-custom-css', hostThemeCss);
  }

  // 3) 伴侣 Aa 排版与自定义字体覆盖样式
  const stmStyleIds = [
    'stm-custom-font-style',
    'stm-custom-global-font-style',
    'stm-custom-quote-font-style',
    'stm-page-override-style',
  ];
  for (const sid of stmStyleIds) {
    const node = doc?.getElementById?.(sid);
    if (node?.textContent?.trim()) {
      pushCssChunk(sid, node.textContent);
    }
  }

  // 4) 第三方美化脚本或角色卡脚本在 <head>/<body> 注入的样式表（排除伴侣自身 UI 样式与重复项）
  const skipIds = new Set([
    'custom-style',
    ...stmStyleIds,
    'stm-ui-theme-style',
    'stm-surface-opacity-style',
    'stm-tauri-safe-area-style',
    'stm-home-cloak-style',
    'stm-root-scroll-guard-style',
  ]);
  const allStyles = doc?.querySelectorAll?.('head style, body > style') || [];
  for (const st of allStyles) {
    const id = String(st?.id || '').trim();
    if (id && (skipIds.has(id) || id.startsWith('stm-'))) continue;
    const text = String(st?.textContent || '').trim();
    if (!text) continue;
    // 只收纳和聊天正文/楼层/状态栏/字体相关的美化样式，跳过纯插件弹窗 CSS
    const looksRelevant =
      /\.mes\b|\.mes_text\b|\.mes_block\b|#chat\b|#sheld\b|\.TH-|@font-face|--SmartTheme|--nt-|--jd-/i.test(
        text,
      );
    if (!looksRelevant) continue;
    if (text === hostThemeCss) continue;
    pushCssChunk(id || 'injected-theme-style', text);
  }

  return { fontLinks, styleChunks };
}

function collectCssVariables(doc, win) {
  const vars = new Map();
  const rootEl = doc?.documentElement;
  const bodyEl = doc?.body;
  const rootComputed = typeof win?.getComputedStyle === 'function' && rootEl
    ? win.getComputedStyle(rootEl)
    : null;
  const bodyComputed = typeof win?.getComputedStyle === 'function' && bodyEl
    ? win.getComputedStyle(bodyEl)
    : null;

  for (const prop of CORE_THEME_VARS) {
    const v =
      rootComputed?.getPropertyValue?.(prop)?.trim() ||
      bodyComputed?.getPropertyValue?.(prop)?.trim() ||
      rootEl?.style?.getPropertyValue?.(prop)?.trim() ||
      bodyEl?.style?.getPropertyValue?.(prop)?.trim() ||
      '';
    if (v) vars.set(prop, v);
  }

  // 额外吸收内联写在 html/body 上的自定义美化变量（过滤伴侣自身 UI 变量）
  for (const target of [rootEl, bodyEl]) {
    const styleObj = target?.style;
    const len = Number(styleObj?.length) || 0;
    for (let i = 0; i < len; i += 1) {
      const prop = String(styleObj[i] || '');
      if (!prop.startsWith('--') || prop.startsWith('--stm-')) continue;
      if (vars.has(prop)) continue;
      const val = styleObj.getPropertyValue?.(prop)?.trim();
      if (val && val.length < 400) vars.set(prop, val);
    }
  }

  return vars;
}

function detectBackdropCss(doc, win) {
  const pickBgImage = el => {
    if (!el) return '';
    const inline = String(el.style?.backgroundImage || '').trim();
    const computed =
      typeof win?.getComputedStyle === 'function'
        ? String(win.getComputedStyle(el)?.backgroundImage || '').trim()
        : '';
    const chosen = inline && inline !== 'none' ? inline : computed;
    if (!chosen || chosen === 'none' || /__transparent\.png/i.test(chosen)) return '';
    return chosen;
  };

  const stmLayer = doc?.getElementById?.('stm-backdrop-layer');
  const stmBg = pickBgImage(stmLayer);
  if (stmBg) return stmBg;

  const bgCustom = doc?.getElementById?.('bg_custom');
  const customBg = pickBgImage(bgCustom);
  if (customBg) return customBg;

  const bg1 = doc?.getElementById?.('bg1');
  return pickBgImage(bg1);
}

function extractCleanExcerpt(mesEl, fallbackRawText = '') {
  const textBox =
    mesEl?.querySelector?.('.mes_text') ||
    mesEl?.querySelector?.('.TH-streaming > div:not(.TH-render)') ||
    mesEl;
  const raw = String(textBox?.textContent || fallbackRawText || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return '';
  return raw.length > 140 ? `${raw.slice(0, 140).trim()}…` : raw;
}

/**
 * 捕获当前已渲染楼层的高保真静态美化 HTML 快照（不依赖运行中脚本，可离线独立打开）。
 */
export function captureStyledFloorSnapshot(
  mesEl,
  {
    doc = globalThis.document,
    win = globalThis.window || globalThis,
    getContext = null,
    titleHint = '',
  } = {},
) {
  if (!mesEl || typeof mesEl.cloneNode !== 'function') {
    return { ok: false, reason: 'invalid_mes_node' };
  }
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const baseHref =
    typeof doc?.baseURI === 'string' && /^(?:https?|tauri|capacitor|app):\/\//i.test(doc.baseURI)
      ? doc.baseURI
      : typeof win?.location?.href === 'string' &&
          /^(?:https?|tauri|capacitor|app):\/\//i.test(win.location.href)
        ? win.location.href
        : '';

  const rawMesIdAttr = mesEl.getAttribute?.('mesid');
  const mesId =
    rawMesIdAttr !== null && rawMesIdAttr !== undefined && rawMesIdAttr !== ''
      ? Number(rawMesIdAttr)
      : -1;
  const msgObj =
    Number.isInteger(mesId) && mesId >= 0 && Array.isArray(ctx?.chat) ? ctx.chat[mesId] : null;
  const isUser =
    Boolean(msgObj?.is_user) ||
    String(mesEl.getAttribute?.('is_user') || '').toLowerCase() === 'true';

  const activeChar =
    ctx?.characters && ctx.characterId !== undefined && ctx.characterId !== null
      ? ctx.characters[ctx.characterId]
      : null;
  const charName =
    String(
      activeChar?.name ||
        ctx?.name2 ||
        msgObj?.name ||
        mesEl.querySelector?.('.name_text')?.textContent ||
        '',
    ).trim() || '未命名角色';
  const charAvatar = String(activeChar?.avatar || '').trim();
  const chatId = String(ctx?.chatId || '').trim();
  const themeName =
    String(ctx?.powerUserSettings?.theme || doc?.getElementById?.('themes')?.value || '').trim() ||
    '默认美化';

  const clonedMes = mesEl.cloneNode(true);
  freezeNestedSameOriginIframes(mesEl, clonedMes, baseHref);
  sanitizeDomTreeForStaticSnapshot(clonedMes, baseHref);

  const excerpt = extractCleanExcerpt(clonedMes, msgObj?.mes || '');
  const autoTitle =
    String(titleHint || '').trim() ||
    (excerpt ? (excerpt.length > 28 ? `${excerpt.slice(0, 28).trim()}…` : excerpt) : '') ||
    `${charName} #${mesId >= 0 ? mesId : '?'}`;

  const cssVars = collectCssVariables(doc, win);
  const { fontLinks, styleChunks } = collectStyleAndFontTags(doc, ctx, baseHref);
  const backdropImageCss = detectBackdropCss(doc, win);

  const bodyComputed =
    typeof win?.getComputedStyle === 'function' && doc?.body
      ? win.getComputedStyle(doc.body)
      : null;
  const chatEl = doc?.getElementById?.('chat');
  const chatComputed =
    typeof win?.getComputedStyle === 'function' && chatEl ? win.getComputedStyle(chatEl) : null;
  const mesComputed =
    typeof win?.getComputedStyle === 'function' ? win.getComputedStyle(mesEl) : null;

  const fallbackBgColor =
    chatComputed?.backgroundColor && chatComputed.backgroundColor !== 'rgba(0, 0, 0, 0)'
      ? chatComputed.backgroundColor
      : bodyComputed?.backgroundColor && bodyComputed.backgroundColor !== 'rgba(0, 0, 0, 0)'
        ? bodyComputed.backgroundColor
        : '#1e1f24';
  const fallbackTextColor =
    mesComputed?.color ||
    bodyComputed?.color ||
    cssVars.get('--SmartThemeBodyColor') ||
    '#e8e4dc';
  const fallbackFontFamily =
    mesComputed?.fontFamily ||
    bodyComputed?.fontFamily ||
    cssVars.get('--mainFontFamily') ||
    'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
  const fallbackFontSize =
    mesComputed?.fontSize || cssVars.get('--mainFontSize') || '15px';

  const varLines = [];
  for (const [k, v] of cssVars.entries()) {
    varLines.push(`  ${k}: ${v};`);
  }

  const readClassNames = node =>
    String(node?.className || '')
      .split(/\s+/)
      .filter(Boolean);
  const safeBodyClasses = readClassNames(doc?.body).filter(
    cls =>
      cls &&
      cls !== 'stm-home-cloak' &&
      cls !== 'stm-pure-reading' &&
      cls !== 'movingUI' &&
      cls !== 'stm-lock-root-scroll' &&
      !cls.startsWith('stm-dock-'),
  );
  const safeChatClasses = readClassNames(chatEl).filter(
    cls => cls && cls !== 'jd-bookshelf-home',
  );

  const savedAtLabel = new Date().toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const baseCss = `
:root {
${varLines.join('\n')}
}
* { box-sizing: border-box; }
html, body {
  margin: 0 !important;
  padding: 0 !important;
  min-height: 100% !important;
  height: auto !important;
  overflow-x: hidden !important;
  overflow-y: auto !important;
  background-color: ${fallbackBgColor};
  color: ${fallbackTextColor};
  font-family: ${fallbackFontFamily};
  font-size: ${fallbackFontSize};
  line-height: 1.72;
  -webkit-font-smoothing: antialiased;
}
${
  backdropImageCss
    ? `body::before {
  content: "";
  position: fixed;
  inset: 0;
  z-index: -1;
  background-image: ${backdropImageCss};
  background-size: cover;
  background-position: center center;
  background-repeat: no-repeat;
  pointer-events: none;
}`
    : ''
}
#sheld {
  position: static !important;
  inset: auto !important;
  width: min(100%, 860px) !important;
  max-width: 100% !important;
  height: auto !important;
  max-height: none !important;
  min-height: 100vh !important;
  margin: 0 auto !important;
  padding: 16px 14px 36px !important;
  overflow: visible !important;
  background: transparent;
}
#chat {
  position: static !important;
  width: 100% !important;
  height: auto !important;
  max-height: none !important;
  overflow: visible !important;
  padding: 0 !important;
  margin: 0 !important;
}
.mes {
  display: flex;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 10px;
  background-color: var(--SmartThemeBotMesBlurTintColor, rgba(255,255,255,0.04));
  color: var(--SmartThemeBodyColor, ${fallbackTextColor});
  overflow-wrap: break-word;
  word-break: break-word;
}
.mes[is_user="true"] {
  background-color: var(--SmartThemeUserMesBlurTintColor, rgba(255,255,255,0.03));
}
.mesAvatarWrapper {
  flex: 0 0 auto;
}
.avatar img {
  width: var(--avatar-base-width, 46px);
  height: var(--avatar-base-height, 46px);
  object-fit: cover;
  border-radius: var(--avatar-base-border-radius-round, 50%);
  display: block;
}
.mes_block {
  flex: 1 1 auto;
  min-width: 0;
}
.ch_name {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.name_text {
  font-weight: 600;
}
.mes_text {
  line-height: 1.75;
}
.mes_text p {
  margin: 0.45em 0;
}
.mes_text q {
  color: var(--SmartThemeQuoteColor, inherit);
}
.mes_text em, .mes_text i {
  color: var(--SmartThemeEmColor, inherit);
}
.mes_text img, .TH-streaming img {
  max-width: 100%;
  height: auto;
}
.stm-snap-meta-footer {
  margin-top: 18px;
  padding-top: 10px;
  border-top: 1px solid rgba(128, 128, 128, 0.22);
  font-size: 11.5px;
  opacity: 0.62;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px;
}
`;

  const mesOuterHtml = clonedMes.outerHTML || `<div class="mes">${clonedMes.innerHTML || ''}</div>`;

  const htmlDoc = [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    baseHref ? `<base href="${escapeHtml(baseHref)}">` : '',
    `<title>${escapeHtml(charName)} · #${mesId >= 0 ? mesId : '?'} · ${escapeHtml(autoTitle)}</title>`,
    ...fontLinks,
    `<style id="stm-snap-base-css">${baseCss}</style>`,
    styleChunks.length > 0
      ? `<style id="stm-snap-theme-css">${styleChunks.join('\n\n')}</style>`
      : '',
    '</head>',
    `<body class="${escapeHtml(safeBodyClasses.join(' '))}">`,
    '<div id="sheld">',
    `<div id="chat" class="${escapeHtml(safeChatClasses.join(' '))}">`,
    mesOuterHtml,
    '</div>',
    `<footer class="stm-snap-meta-footer"><span>${escapeHtml(charName)} · #${mesId >= 0 ? mesId : '?'} · 主题：${escapeHtml(themeName)}</span><span>收藏于 ${escapeHtml(savedAtLabel)} · SillyTavern 伴侣</span></footer>`,
    '</div>',
    '</body>',
    '</html>',
  ]
    .filter(Boolean)
    .join('\n');

  if (htmlDoc.length > MAX_HTML_DOC_CHARS) {
    return {
      ok: false,
      reason: 'snapshot_too_large',
      message: '该楼层内嵌资源超过 2.5MB 上限，暂无法打包收藏',
    };
  }

  const record = {
    id: createSnapshotId(),
    createdAt: Date.now(),
    charName,
    charAvatar,
    chatId,
    mesId,
    isUser,
    themeName,
    title: autoTitle.slice(0, 60),
    note: '',
    excerpt,
    htmlDoc,
    byteSize: htmlDoc.length,
  };

  return { ok: true, record };
}

export function buildFloorSnapshotFilename(record) {
  const clean = s =>
    String(s || '')
      .replace(/[\\/:*?"<>|\r\n]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
  const charPart = clean(record?.charName) || '楼层收藏';
  const floorPart = Number.isInteger(Number(record?.mesId)) && Number(record?.mesId) >= 0
    ? `F${record.mesId}`
    : 'snap';
  const labelPart = clean(record?.note || record?.title);
  return `${charPart}_${floorPart}${labelPart ? `_${labelPart}` : ''}.html`;
}

export async function saveFloorSnapshot(rawRecord) {
  const record = sanitizeFullRecord(rawRecord);
  if (!record || !record.htmlDoc) {
    throw new Error('无效的楼层收藏快照');
  }
  memFallbackRecords.set(record.id, record);
  if (memFallbackRecords.size > MAX_FLOOR_SNAPSHOTS) {
    const sorted = sortRecordsDesc([...memFallbackRecords.values()]);
    for (const stale of sorted.slice(MAX_FLOOR_SNAPSHOTS)) {
      memFallbackRecords.delete(stale.id);
    }
  }

  const db = await openSnapshotDb();
  if (!db) {
    return { ...sanitizeRecordSummary(record), persisted: false };
  }

  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => {
        db.close?.();
        resolve({ ...sanitizeRecordSummary(record), persisted: true });
      };
      tx.onerror = () => {
        db.close?.();
        resolve({ ...sanitizeRecordSummary(record), persisted: false });
      };
    } catch {
      db.close?.();
      resolve({ ...sanitizeRecordSummary(record), persisted: false });
    }
  });
}

export async function listFloorSnapshots() {
  const db = await openSnapshotDb();
  if (!db) {
    return sortRecordsDesc(
      [...memFallbackRecords.values()].map(sanitizeRecordSummary).filter(Boolean),
    );
  }
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        const merged = new Map();
        for (const r of rows) {
          const full = sanitizeFullRecord(r);
          if (full) {
            memFallbackRecords.set(full.id, full);
            merged.set(full.id, sanitizeRecordSummary(full));
          }
        }
        for (const r of memFallbackRecords.values()) {
          if (!merged.has(r.id)) {
            const sum = sanitizeRecordSummary(r);
            if (sum) merged.set(r.id, sum);
          }
        }
        db.close?.();
        resolve(sortRecordsDesc([...merged.values()]));
      };
      req.onerror = () => {
        db.close?.();
        resolve(
          sortRecordsDesc(
            [...memFallbackRecords.values()].map(sanitizeRecordSummary).filter(Boolean),
          ),
        );
      };
    } catch {
      db.close?.();
      resolve(
        sortRecordsDesc(
          [...memFallbackRecords.values()].map(sanitizeRecordSummary).filter(Boolean),
        ),
      );
    }
  });
}

export async function getFloorSnapshot(id) {
  const cleanId = String(id || '').trim();
  if (!cleanId) return null;
  const db = await openSnapshotDb();
  if (!db) {
    return sanitizeFullRecord(memFallbackRecords.get(cleanId)) || null;
  }
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(cleanId);
      req.onsuccess = () => {
        const rec = sanitizeFullRecord(req.result || memFallbackRecords.get(cleanId));
        if (rec) memFallbackRecords.set(rec.id, rec);
        db.close?.();
        resolve(rec);
      };
      req.onerror = () => {
        db.close?.();
        resolve(sanitizeFullRecord(memFallbackRecords.get(cleanId)) || null);
      };
    } catch {
      db.close?.();
      resolve(sanitizeFullRecord(memFallbackRecords.get(cleanId)) || null);
    }
  });
}

export async function updateFloorSnapshotNote(id, rawNote) {
  const existing = await getFloorSnapshot(id);
  if (!existing) return null;
  const next = {
    ...existing,
    note: String(rawNote || '').trim().slice(0, 48),
  };
  await saveFloorSnapshot(next);
  return sanitizeRecordSummary(next);
}

export async function deleteFloorSnapshot(id) {
  const cleanId = String(id || '').trim();
  if (!cleanId) return false;
  memFallbackRecords.delete(cleanId);
  const db = await openSnapshotDb();
  if (!db) return true;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(cleanId);
      tx.oncomplete = () => {
        db.close?.();
        resolve(true);
      };
      tx.onerror = () => {
        db.close?.();
        resolve(false);
      };
    } catch {
      db.close?.();
      resolve(false);
    }
  });
}

export async function clearAllFloorSnapshots() {
  memFallbackRecords.clear();
  const db = await openSnapshotDb();
  if (!db) return true;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      tx.oncomplete = () => {
        db.close?.();
        resolve(true);
      };
      tx.onerror = () => {
        db.close?.();
        resolve(false);
      };
    } catch {
      db.close?.();
      resolve(false);
    }
  });
}
