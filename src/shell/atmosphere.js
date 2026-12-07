/**
 * ST伴侣 (st-mate) · 页面排版与背景渲染器 + 底栏低频项收纳
 * 核心机制：
 * 1. 底图直接挂载于 #sheld 阅读主栏内部最底层（z-index:0），几何尺寸恒定锁死（零二次缩放、零解码闪烁）；
 * 2. 手机端与电脑端左右边距独立记忆，自动校准《观月札记》电脑端 42px 左偏移与中文段落两端对齐（版心正中不偏）；
 * 3. 动态高优先级覆盖表 (#stm-page-overrides) 驻留于 document.head 末尾，未调项零覆盖，已调项破除主题锁定即刻生效。
 */

import { clarityToBlurPx, createBackdropCache } from '../core/backdrop-cache.js?v=0.9.73';
import {
  EM_ITALIC_MODES,
  TEXT_DECO_STYLES,
  hexLuminance,
  sanitizeHexColor,
} from '../core/schema.js?v=0.9.73';
import { getCurrentEntityMeta, resolveAssetHref } from './host-actions.js?v=0.9.73';

export const LOW_FREQ_OPTION_IDS = Object.freeze([
  'option_toggle_AN',
  'option_toggle_CFG',
  'option_toggle_logprobs',
  'option_convert_to_group',
  'option_impersonate',
]);

/**
 * 判断当前主题的自定义 CSS 是否未接管底部输入框提示语（例如酒馆原版默认主题或纯配色主题）。
 * 仅在未定义专属输入提示时返回 true，由伴侣将原生超长的「输入想发送的消息，或输入 /? 获取帮助」
 * 视觉精简为「故事还在继续…」，绝不与《观月札记》《伴侣主题》或其他第三方美化提示语叠字冲突。
 */
export function shouldSimplifyNativeInputHint(customCss = '') {
  const css = String(customCss || '');
  if (!css.trim()) return true;
  if (/(?:--nt-hint|--yt-input-hint)/i.test(css)) return false;
  if (/#(?:nonQRFormItems|send_form|form_sheld)\b[^}]*::(?:after|before)/i.test(css)) return false;
  if (/#send_textarea\b[^}]*::placeholder\s*\{[^}]*transparent/i.test(css)) return false;
  return true;
}

const LOW_FREQ_OPTION_ID_SET = new Set(LOW_FREQ_OPTION_IDS);

function getOptionsContentEl(doc) {
  return (
    doc?.getElementById?.('options')?.querySelector?.('.options-content') ||
    doc?.querySelector?.('#options .options-content') ||
    null
  );
}

function isSkippableOptionChild(node) {
  if (!node || typeof node !== 'object') return true;
  const tag = String(node.tagName || '').toUpperCase();
  if (!tag || tag === 'HR' || tag === 'SCRIPT' || tag === 'STYLE') return true;
  if (
    node.id === 'yt-interface-more' ||
    node.classList?.contains?.('stm-options-more') ||
    node.classList?.contains?.('stm-options-more-toggle') ||
    node.classList?.contains?.('stm-options-more-panel') ||
    node.classList?.contains?.('stm-options-divider') ||
    node.classList?.contains?.('displayNone')
  ) {
    return true;
  }
  return false;
}

function getOptionMenuEntryLabel(node) {
  if (!node) return '';
  const span =
    typeof node.querySelector === 'function'
      ? node.querySelector('span')
      : node.children?.find?.(c => String(c?.tagName || '').toUpperCase() === 'SPAN');
  const rawText = (span?.textContent || node.textContent || '').replace(/\s+/g, ' ').trim();
  if (rawText) return rawText;
  const titleAttr = typeof node.getAttribute === 'function' ? node.getAttribute('title') : '';
  return String(titleAttr || node.id || '').trim();
}

function getOptionMenuEntryKey(node) {
  if (!node) return '';
  const id = typeof node.id === 'string' ? node.id.trim() : '';
  if (id) return id;
  const label = getOptionMenuEntryLabel(node);
  return label ? `txt:${label.slice(0, 60)}` : '';
}

export function isOptionEntryFolded(key, tidy = {}) {
  const k = typeof key === 'string' ? key.trim() : '';
  if (!k) return false;
  const defaultFolded = LOW_FREQ_OPTION_ID_SET.has(k);
  const foldedArr = Array.isArray(tidy?.foldedOptions) ? tidy.foldedOptions : [];
  const pinnedArr = Array.isArray(tidy?.pinnedOptions) ? tidy.pinnedOptions : [];
  if (defaultFolded) {
    return !pinnedArr.includes(k);
  }
  return foldedArr.includes(k);
}

/**
 * 扫描底栏「☰ 三横」菜单内所有可管理条目（涵盖原生项、伴侣「楼层目录」及第三方扩展追加项，包含已收进折叠夹的条目）。
 */
export function discoverOptionsMenuEntries(doc = globalThis.document) {
  const container = getOptionsContentEl(doc);
  if (!container) return [];
  const results = [];
  const seenKeys = new Set();

  const visitNodes = list => {
    for (const node of list) {
      if (isSkippableOptionChild(node)) continue;
      const key = getOptionMenuEntryKey(node);
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);
      const label = getOptionMenuEntryLabel(node) || key;
      const defaultVisible = !LOW_FREQ_OPTION_ID_SET.has(key);
      results.push({
        key,
        label,
        defaultVisible,
        isLowFreq: !defaultVisible,
      });
    }
  };

  const directKids = container.children ? [...container.children] : [];
  visitNodes(directKids);

  const morePanel =
    typeof container.querySelector === 'function'
      ? container.querySelector('.stm-options-more-panel')
      : directKids
          .find(c => c?.classList?.contains?.('stm-options-more'))
          ?.children?.find?.(c => c?.classList?.contains?.('stm-options-more-panel'));
  if (morePanel?.children) {
    visitNodes([...morePanel.children]);
  }

  return results;
}

export const OPTIONS_MENU_PRIMARY_ORDER = Object.freeze([
  { id: 'option_regenerate', label: '重新生成', group: 'gen' },
  { id: 'option_continue', label: '续写', group: 'gen' },
  { id: 'yt-memory-menu', label: '记忆增强', group: 'chat' },
  { id: 'option_start_new_chat', label: '开启新对话', group: 'chat' },
  { id: 'option_new_bookmark', label: '保存', group: 'chat' },
  { id: 'option_select_chat', label: '存档管理', group: 'chat' },
  { id: 'option_delete_mes', label: '批量删除', group: 'chat' },
  { id: 'option_back_to_main', label: '返回主分支', group: 'chat' },
  { id: 'option_close_chat', label: '退出', group: 'chat' },
]);

export const BUILTIN_FONT_CDN_ORIGIN = 'https://fontsapi.zeoseven.com';

// 采用 ZeoSeven 按字分片 woff2 字体源（每片约 7~41KB，按屏幕当前出现的汉字按需加载，告别 9.9MB 整包慢加载；
// 同时让 iOS / 安卓手机在缺少系统宋体、楷体时也能秒切正版思源宋体与霞鹜文楷）
export const BUILTIN_FONT_STYLESHEETS = Object.freeze({
  huiwen: 'https://fontsapi.zeoseven.com/256/main/result.css',
  serif: 'https://fontsapi.zeoseven.com/285/main/result.css',
  kai: 'https://fontsapi.zeoseven.com/292/main/result.css',
});

export const HUIWEN_FONT_FACE_CSS = `@import url("${BUILTIN_FONT_STYLESHEETS.huiwen}");`;

export const FONT_STACKS = Object.freeze({
  huiwen:
    '"Huiwen-mincho", "汇文明朝体", "StmHuiwenMincho", "Songti SC", "STSong", "Noto Serif CJK", "Noto Serif SC", serif',
  serif:
    '"Noto Serif CJK", "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif',
  sans: 'system-ui, -apple-system, "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif',
  kai: '"LXGW WenKai", "霞鹜文楷", "Kaiti SC", "STKaiti", "KaiTi", serif',
  custom: '"StmReaderCustomFont", "Noto Serif CJK", "Noto Serif SC", serif',
});

/**
 * 将远程字体 CSS（如 ZeoSeven result.css）里的相对地址 url("./xxx.woff2") 解析为绝对地址，
 * 避免注入内联 <style> 后相对路径按酒馆本地端口解析而全部 404。
 */
export function resolveCssRelativeUrls(cssText, baseUrl) {
  const raw = String(cssText || '');
  if (!raw || !baseUrl) return raw;
  return raw.replace(/url\(\s*(['"]?)([^)'"\s]+)\1\s*\)/gi, (full, _quote, href) => {
    const trimmed = String(href || '').trim();
    if (
      !trimmed ||
      /^(?:data:|blob:|https?:|\/\/|#)/i.test(trimmed)
    ) {
      return full;
    }
    try {
      const resolved = new URL(trimmed, baseUrl).href.replace(/["\\]/g, '\\$&');
      return `url("${resolved}")`;
    } catch {
      return full;
    }
  });
}

/**
 * 在玩家点开字体选单或启用内置云端字体时预热 ZeoSeven TLS 连接，零首屏打扰。
 */
export function warmBuiltinFontPreconnect(doc = globalThis.document) {
  if (!doc?.head || typeof doc.createElement !== 'function') return null;
  const id = 'stm-font-preconnect-zeoseven';
  let link = doc.getElementById?.(id);
  if (link && link.isConnected) return link;
  link = doc.createElement('link');
  link.id = id;
  link.rel = 'preconnect';
  link.href = BUILTIN_FONT_CDN_ORIGIN;
  link.crossOrigin = 'anonymous';
  doc.head.append(link);
  return link;
}

const CHAT_OVERRIDE_SCOPE = 'html body:not(.stm-home-cloak) #chat#chat:not(.jd-bookshelf-home)';

function buildInlineDecoDecls({ styleId, markColor, textColor, isLightSurface = false }) {
  const style = TEXT_DECO_STYLES.includes(styleId) ? styleId : 'none';
  if (style === 'none') return '';

  const textLum = hexLuminance(textColor);
  const textIsDark = textLum >= 0 ? textLum < 0.52 : Boolean(isLightSurface);

  if (style === 'marker' || style === 'mist') {
    const safeMark = sanitizeHexColor(markColor);
    let fillCss = '';
    if (!safeMark) {
      const pct = style === 'marker' ? (textIsDark ? '22%' : '28%') : textIsDark ? '14%' : '18%';
      fillCss = `color-mix(in srgb, currentColor ${pct}, transparent)`;
    } else {
      const markLum = hexLuminance(safeMark);
      if (textIsDark && markLum >= 0.68) {
        fillCss = `color-mix(in srgb, ${safeMark} ${style === 'marker' ? '86%' : '76%'}, transparent)`;
      } else {
        const pct = style === 'marker' ? (textIsDark ? '30%' : '26%') : textIsDark ? '20%' : '18%';
        fillCss = `color-mix(in srgb, ${safeMark} ${pct}, transparent)`;
      }
    }

    if (style === 'marker') {
      return [
        '  background-color: transparent !important;',
        `  background-image: linear-gradient(to top, ${fillCss} 0% 45%, transparent 45%) !important;`,
        '  -webkit-box-decoration-break: clone !important;',
        '  box-decoration-break: clone !important;',
        '  padding-inline: 2px !important;',
        '  border-radius: 2px !important;',
        '  text-decoration-line: none !important;',
      ].join('\n');
    }

    return [
      `  background-color: ${fillCss} !important;`,
      '  background-image: none !important;',
      '  -webkit-box-decoration-break: clone !important;',
      '  box-decoration-break: clone !important;',
      '  padding: 1px 4px !important;',
      '  border-radius: 4px !important;',
      '  text-decoration-line: none !important;',
    ].join('\n');
  }

  return [
    '  background-color: transparent !important;',
    '  background-image: none !important;',
    '  text-decoration-line: underline !important;',
    `  text-decoration-style: ${style} !important;`,
    '  text-decoration-thickness: 1px !important;',
    `  text-underline-offset: ${style === 'wavy' ? '3px' : '4px'} !important;`,
    '  text-decoration-skip-ink: none !important;',
    '  text-decoration-color: color-mix(in srgb, currentColor 60%, transparent) !important;',
  ].join('\n');
}

export function buildPageOverrideCss(
  vibe,
  { readerActive = false, backdropLive = false, isNotionTheme = false, isLightSurface = false } = {},
) {
  if (!readerActive) return '';
  const rules = [];

  if (backdropLive) {
    rules.push(`
html body.stm-shell-active.stm-backdrop-live:not(.stm-home-cloak) #sheld#sheld {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
}
html body.stm-shell-active.stm-backdrop-live:not(.stm-home-cloak) #chat#chat:not(.jd-bookshelf-home),
html body.stm-shell-active.stm-backdrop-live:not(.stm-home-cloak) #form_sheld#form_sheld {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}`);
  }

  // 校准《观月札记》电脑端 .mes_block 左侧硬编码 42px 偏移导致的整栏版心偏右问题（仅让标题行避让左上角圆头像）
  if (isNotionTheme && !vibe.hideAvatars) {
    rules.push(`
@media screen and (min-width: 601px) {
  ${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) > .mes_block {
    margin-left: 0 !important;
    width: 100% !important;
  }
  html body:not(.stm-home-cloak):not(.hideChatAvatars):not(.documentstyle) #chat#chat:not(.jd-bookshelf-home) > .mes:not(.smallSysMes) .ch_name > .flex-container {
    margin-left: 38px !important;
    max-width: calc(100% - 38px) !important;
  }
  ${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) > .mesAvatarWrapper {
    margin-left: 0 !important;
  }
}`);
  }

  if (vibe.fontSizePx > 0) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) {
  --nt-body: ${vibe.fontSizePx}px !important;
}
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text,
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text :is(p, li, q, blockquote) {
  font-size: ${vibe.fontSizePx}px !important;
}`);
  } else if (vibe.fontScale !== 100) {
    const scale = (vibe.fontScale / 100).toFixed(2);
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text {
  font-size: calc(var(--mainFontSize, 1rem) * ${scale}) !important;
}`);
  }

  // 手机窄屏与电脑宽屏各自独立套用边距，严格排除首页净空态与角色书架容器
  if (vibe.paddingX > 0) {
    rules.push(`
@media screen and (max-width: 768px) {
  ${CHAT_OVERRIDE_SCOPE} {
    --nt-inset: 0px !important;
    --nt-mobile-inset: 0px !important;
    padding-left: ${vibe.paddingX}px !important;
    padding-right: ${vibe.paddingX}px !important;
    box-sizing: border-box !important;
  }
}`);
  }

  if ((vibe.desktopPaddingX || 0) > 0) {
    rules.push(`
@media screen and (min-width: 769px) {
  ${CHAT_OVERRIDE_SCOPE} {
    --nt-inset: 0px !important;
    padding-left: ${vibe.desktopPaddingX}px !important;
    padding-right: ${vibe.desktopPaddingX}px !important;
    box-sizing: border-box !important;
  }
}`);
  }

  if (vibe.lineHeight > 0) {
    const lh = (vibe.lineHeight / 100).toFixed(2);
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) {
  --nt-body-line-height: ${lh} !important;
  --jd-leading: ${lh} !important;
}
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text,
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text p {
  line-height: ${lh} !important;
}`);
  }

  if (vibe.paragraphIndent === 'indent') {
    const rawIndentEm = Number(vibe.paragraphIndentEm);
    const indentEm = Number.isFinite(rawIndentEm)
      ? Math.min(4, Math.max(1, Math.round(rawIndentEm * 2) / 2))
      : 2;
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text p:not(:is(blockquote p, details p, li p, td p, th p)) {
  text-indent: ${indentEm}em !important;
}
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text .stm-br-indent {
  display: inline-block !important;
  width: ${indentEm}em !important;
  height: 0 !important;
  line-height: 0 !important;
  vertical-align: baseline !important;
  user-select: none !important;
  -webkit-user-select: none !important;
  pointer-events: none !important;
}`);
  } else if (vibe.paragraphIndent === 'flush') {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text p {
  text-indent: 0 !important;
}`);
  }

  // 开启任意文字排版项时同步启用微信读书级中文两端对齐，消除右侧换行余白导致的视觉偏左
  const hasTypographyAdjustment =
    vibe.fontSizePx > 0 ||
    vibe.paddingX > 0 ||
    (vibe.desktopPaddingX || 0) > 0 ||
    vibe.lineHeight > 0 ||
    vibe.paragraphIndent !== 'default';
  if (hasTypographyAdjustment) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text p:not([align]):not([style*="text-align"]):not(:is(blockquote p, details p, td p, th p)) {
  text-align: justify !important;
  text-justify: inter-ideograph;
}`);
  }

  if (backdropLive || hasTypographyAdjustment) {
    rules.push(`
@media screen and (max-width: 1000px), (pointer: coarse) {
  html, html body:not(.stm-home-cloak), html body:not(.stm-home-cloak) #sheld#sheld {
    overflow: hidden !important;
    scrollbar-width: none !important;
  }
  ${CHAT_OVERRIDE_SCOPE} {
    scrollbar-width: none !important;
    scrollbar-gutter: auto !important;
  }
  html::-webkit-scrollbar,
  html body:not(.stm-home-cloak)::-webkit-scrollbar,
  html body:not(.stm-home-cloak) #sheld#sheld::-webkit-scrollbar,
  ${CHAT_OVERRIDE_SCOPE}::-webkit-scrollbar,
  ${CHAT_OVERRIDE_SCOPE}:hover::-webkit-scrollbar {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
  }
}`);
  }

  const useFont =
    vibe.fontChoice !== 'default' &&
    FONT_STACKS[vibe.fontChoice] &&
    (vibe.fontChoice !== 'custom' || vibe.customFontUrl);
  if (useFont) {
    const stack = FONT_STACKS[vibe.fontChoice];
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) {
  --mainFontFamily: ${stack} !important;
  --nt-serif: ${stack} !important;
  --jd-font: ${stack} !important;
}
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text,
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text :not(:is(pre, code, kbd, samp, .fa, .fas, .far, .fab, .fa-solid, .fa-regular, .fa-brands, i[class*="fa-"])) {
  font-family: ${stack} !important;
}`);
  }

  if (vibe.hideAvatars) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) > .mesAvatarWrapper {
  display: none !important;
}
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) > .mes_block {
  margin-left: 0 !important;
  padding-left: 0 !important;
  padding-top: 0 !important;
  width: 100% !important;
  max-width: 100% !important;
}
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .ch_name > .flex-container {
  margin-left: 0 !important;
  max-width: 100% !important;
}
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes)::before,
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes)::after {
  display: none !important;
  content: none !important;
}`);
  }

  if (vibe.bookPageFlow) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes),
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) > .mes_block,
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: 0 !important;
  border-color: transparent !important;
  box-shadow: none !important;
}`);
  }

  const bodyColor = sanitizeHexColor(vibe.bodyColor);
  const quoteColor = sanitizeHexColor(vibe.quoteColor);
  const emColor = sanitizeHexColor(vibe.emColor);

  if (bodyColor || quoteColor || emColor) {
    const mesVarLines = [];
    if (bodyColor) {
      mesVarLines.push(
        `  --SmartThemeBodyColor: ${bodyColor} !important;`,
        `  --yt-ink: ${bodyColor} !important;`,
        `  --nt-text: ${bodyColor} !important;`,
        `  --jd-ink: ${bodyColor} !important;`,
        `  --jd-emphasis: ${bodyColor} !important;`,
        `  --zj-ink: ${bodyColor} !important;`,
        `  --lcat-emphasis: ${bodyColor} !important;`,
      );
    }
    if (quoteColor) {
      mesVarLines.push(
        `  --SmartThemeQuoteColor: ${quoteColor} !important;`,
        `  --yt-quote: ${quoteColor} !important;`,
        `  --jd-quote: ${quoteColor} !important;`,
      );
    }
    if (emColor) {
      mesVarLines.push(
        `  --SmartThemeEmColor: ${emColor} !important;`,
        `  --yt-em: ${emColor} !important;`,
        `  --jd-italic: ${emColor} !important;`,
      );
    }
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) {
${mesVarLines.join('\n')}
}`);
  }

  if (bodyColor) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text,
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text > :is(p, ul, ol):not([style*="color"]),
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text > :is(p, ul, ol) :is(strong, b):not([class]):not([style*="color"]):not([style*="color"] *):not(q *):not(em *):not(i *):not(font[color] *) {
  color: ${bodyColor} !important;
}`);
  }

  if (quoteColor) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text q:not([style*="color"]):not([style*="color"] *):not(font[color] *),
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text q:not([style*="color"]):not([style*="color"] *):not(font[color] *) :is(em, i, strong, b):not([style*="color"]) {
  color: ${quoteColor} !important;
}`);
  }

  if (emColor) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text :is(em, i):not(q *):not([class*="fa-"]):not(.fa):not(.fas):not(.far):not(.fab):not([style*="color"]):not([style*="color"] *):not(font[color] *) {
  color: ${emColor} !important;
}`);
  }

  const quoteDecoDecls = buildInlineDecoDecls({
    styleId: vibe.quoteStyle,
    markColor: vibe.quoteMarkColor,
    textColor: quoteColor,
    isLightSurface,
  });
  if (quoteDecoDecls) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text q:not([style*="color"]):not([style*="background"]):not([style*="color"] *):not(font[color] *) {
${quoteDecoDecls}
}`);
  }

  const emDecoDecls = buildInlineDecoDecls({
    styleId: vibe.emStyle,
    markColor: vibe.emMarkColor,
    textColor: emColor,
    isLightSurface,
  });
  if (emDecoDecls) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text :is(em, i):not(q *):not([class*="fa-"]):not(.fa):not(.fas):not(.far):not(.fab):not([style*="color"]):not([style*="background"]):not([style*="color"] *):not(font[color] *) {
${emDecoDecls}
}`);
  }

  const emItalic = EM_ITALIC_MODES.includes(vibe.emItalic) ? vibe.emItalic : 'default';
  if (emItalic !== 'default') {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} > .mes:not(.smallSysMes) .mes_text :is(em, i):not(q *):not([class*="fa-"]):not(.fa):not(.fas):not(.far):not(.fab):not([style*="font-style"]):not([style*="color"]):not([style*="color"] *):not(font[color] *) {
  font-style: ${emItalic} !important;
}`);
  }

  return rules.join('\n');
}

const BR_INDENT_SKIP_ANCESTOR_TAGS = new Set([
  'BLOCKQUOTE',
  'DETAILS',
  'LI',
  'TD',
  'TH',
  'PRE',
  'CODE',
  'KBD',
  'SAMP',
  'TABLE',
  'FORM',
  'BUTTON',
  'SCRIPT',
  'STYLE',
]);

const BR_INDENT_BLOCK_NEXT_TAGS = new Set([
  'BR',
  'DIV',
  'P',
  'HR',
  'UL',
  'OL',
  'LI',
  'TABLE',
  'BLOCKQUOTE',
  'DETAILS',
  'PRE',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'IMG',
  'FIGURE',
  'IFRAME',
  'STYLE',
  'SCRIPT',
  'SVG',
  'CANVAS',
  'VIDEO',
  'AUDIO',
]);

function hasSkippedBrIndentAncestor(node, boundaryEl) {
  let cur = node?.parentNode || null;
  while (cur && cur !== boundaryEl) {
    const tag = String(cur.tagName || '').toUpperCase();
    if (BR_INDENT_SKIP_ANCESTOR_TAGS.has(tag)) return true;
    if (cur.classList?.contains?.('stm-no-indent')) return true;
    cur = cur.parentNode || null;
  }
  return false;
}

function isBrIndentElement(node) {
  return Boolean(node && node.nodeType === 1 && node.classList?.contains?.('stm-br-indent'));
}

function isPureAsciiBlankText(node) {
  if (!node || node.nodeType !== 3) return false;
  return /^[ \t\r\n]*$/.test(String(node.textContent || ''));
}

function shouldSkipIndentForNextText(rawText) {
  const cleaned = String(rawText || '').replace(/^[\r\n]+/, '');
  if (!cleaned || /^[ \t]*$/.test(cleaned)) return true;
  // 跳过已手打全角空格 / 多重不间断空格的段落，防止双倍缩进
  if (/^[ \t]*\u3000/.test(cleaned) || /^\u00a0{2,}/.test(cleaned)) return true;
  // 跳过纯分割线（如 --- / *** / ───）
  const firstLine = cleaned.split(/\r?\n/, 1)[0].trim();
  if (/^[-_=*~·•─━═]{3,}$/.test(firstLine)) return true;
  return false;
}

/**
 * 清理指定容器内全部单换行缩进占位节点（无损还原 DOM）。
 */
export function stripSoftBreakIndents(rootEl) {
  if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return 0;
  const spans = [...rootEl.querySelectorAll('.stm-br-indent')];
  for (const span of spans) {
    span.remove?.();
  }
  return spans.length;
}

/**
 * 为单换行卡片（同一 `<p>` 内使用 `<br>` 软分段）补齐视觉首行缩进：
 * - 插入零文本的 `<span class="stm-br-indent" aria-hidden="true"></span>`（复制/选中零污染）；
 * - 严格跳过双 `<br>` 中间行、尾部 `<br>`、已手打全角空格的段落、代码块/引用/表格/居中文本；
 * - 关闭缩进时立即一键清理全部占位节点。
 */
export function syncSoftBreakIndentsInRoot(
  rootEl,
  { active = false, doc = globalThis.document } = {},
) {
  if (!rootEl) return 0;
  if (!active) {
    stripSoftBreakIndents(rootEl);
    return 0;
  }
  if (!doc?.createElement || typeof rootEl.querySelectorAll !== 'function') return 0;

  let inserted = 0;
  const isSingleMes = Boolean(rootEl.classList?.contains?.('mes'));
  const mesList = isSingleMes
    ? [rootEl]
    : [...rootEl.querySelectorAll(':scope > .mes:not(.smallSysMes)')];

  for (const mesEl of mesList) {
    if (!mesEl || mesEl.classList?.contains?.('smallSysMes')) continue;
    const mesText = mesEl.querySelector?.('.mes_text');
    if (!mesText || typeof mesText.querySelectorAll !== 'function') continue;

    // 清理已被宿主重绘/正则剥离原 <br> 的孤儿占位节点
    const existingSpans = [...mesText.querySelectorAll('.stm-br-indent')];
    for (const span of existingSpans) {
      const prevTag = String(span.previousSibling?.tagName || '').toUpperCase();
      if (prevTag !== 'BR') {
        span.remove?.();
      }
    }

    const paragraphs = [...mesText.querySelectorAll('p')];
    for (const p of paragraphs) {
      if (!p || hasSkippedBrIndentAncestor(p, mesText)) continue;
      if (p.hasAttribute?.('align')) continue;
      const inlineAlign = String(p.style?.textAlign || '').trim().toLowerCase();
      if (inlineAlign === 'center' || inlineAlign === 'right') continue;

      const brs = typeof p.querySelectorAll === 'function' ? [...p.querySelectorAll('br')] : [];
      if (brs.length === 0) continue;

      for (const br of brs) {
        if (!br?.parentNode || hasSkippedBrIndentAncestor(br, p)) continue;
        if (isBrIndentElement(br.nextSibling)) continue;

        let next = br.nextSibling;
        while (next && isPureAsciiBlankText(next)) {
          next = next.nextSibling;
        }
        if (!next) continue;
        if (next.nodeType === 1) {
          const nextTag = String(next.tagName || '').toUpperCase();
          if (BR_INDENT_BLOCK_NEXT_TAGS.has(nextTag) || isBrIndentElement(next)) continue;
        }
        if (shouldSkipIndentForNextText(next.textContent || '')) continue;

        const spacer = doc.createElement('span');
        spacer.className = 'stm-br-indent';
        spacer.setAttribute('aria-hidden', 'true');
        br.parentNode.insertBefore(spacer, br.nextSibling);
        inserted += 1;
      }
    }
  }
  return inserted;
}

export function createAtmosphere({ getContext, store, isHomeCloaked, onOpenCatalog = null }) {
  const backdropCache = createBackdropCache({ root: globalThis });

  let backdropEl = null;
  let artEl = null;
  let shadeEl = null;
  let pageOverrideStyleEl = null;

  let activeRawUrl = '';
  let activeDisplayUrl = '';
  let imageReqId = 0;

  let fontStyleEl = null;
  let loadedCustomFontUrl = '';
  let customFontAbort = null;
  const builtinFontLinks = new Map();

  let brIndentObserver = null;
  let brIndentObservedChat = null;
  let brIndentTimer = null;
  let brIndentFullScanPending = false;
  const brIndentPendingMes = new Set();

  let customStyleObserver = null;
  let observedCustomStyleEl = null;

  function syncNativeInputHintSimplify(doc, shellEnabled) {
    if (!doc?.body?.classList) return;
    const styleEl = doc.getElementById?.('custom-style') || null;
    if (!shellEnabled) {
      if (customStyleObserver) {
        customStyleObserver.disconnect();
        customStyleObserver = null;
        observedCustomStyleEl = null;
      }
      doc.body.classList.remove('stm-native-hint-simplified');
      return;
    }
    const rawCss = String(
      styleEl?.textContent || getContext?.()?.powerUserSettings?.custom_css || '',
    );
    doc.body.classList.toggle('stm-native-hint-simplified', shouldSimplifyNativeInputHint(rawCss));

    if (styleEl && styleEl !== observedCustomStyleEl && typeof globalThis.MutationObserver === 'function') {
      customStyleObserver?.disconnect();
      observedCustomStyleEl = styleEl;
      customStyleObserver = new globalThis.MutationObserver(() => {
        const activeNow = Boolean(store.get()?.shellEnabled);
        const latestCss = String(
          styleEl.textContent || getContext?.()?.powerUserSettings?.custom_css || '',
        );
        doc.body?.classList?.toggle?.(
          'stm-native-hint-simplified',
          activeNow && shouldSimplifyNativeInputHint(latestCss),
        );
      });
      customStyleObserver.observe(styleEl, { childList: true, characterData: true, subtree: true });
    }
  }

  let menuExpanded = false;
  let menuExtraWrap = null;
  let menuToggleBtn = null;
  let menuExtraPanel = null;
  let menuDividerEl = null;
  let catalogOptionItem = null;
  let boundOptionsBtn = null;
  const onOptionsBtnClick = () => {
    applyOptionsMenuFold();
  };
  const movedMenuNodes = new Map();
  let originalOptionOrder = null; // Array<Node> 初始节点顺序快照
  const originalSpanMeta = new WeakMap(); // span -> { text, i18n }

  function cssSafeUrl(url) {
    return `url("${String(url || '').replace(/["\\]/g, '\\$&')}")`;
  }

  function detectLightInkTheme(doc) {
    try {
      const sample = doc.getElementById('chat') || doc.body;
      const color = globalThis.getComputedStyle?.(sample)?.color || '';
      const m = color.match(/rgba?\(\s*(\d+)\D+(\d+)\D+(\d+)/i);
      if (!m) return false;
      const lum = (0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3])) / 255;
      return lum < 0.42;
    } catch {
      return false;
    }
  }

  function detectNotionTheme(doc) {
    try {
      return Boolean(
        globalThis.getComputedStyle?.(doc.documentElement)?.getPropertyValue?.('--nt-serif')?.trim(),
      );
    } catch {
      return false;
    }
  }

  function ensureBackdropEl() {
    const doc = globalThis.document;
    if (!doc) return null;

    const sheld = doc.getElementById('sheld');
    const hostParent = sheld || doc.body;

    if (!backdropEl || !artEl || !shadeEl) {
      backdropEl = doc.getElementById('stm-vibe-backdrop') || doc.createElement('div');
      backdropEl.id = 'stm-vibe-backdrop';
      backdropEl.className = 'stm-vibe-backdrop';
      backdropEl.setAttribute('aria-hidden', 'true');
      backdropEl.replaceChildren();

      artEl = doc.createElement('div');
      artEl.className = 'stm-vibe-art';
      shadeEl = doc.createElement('div');
      shadeEl.className = 'stm-vibe-shade';
      backdropEl.append(artEl, shadeEl);
    }

    if (backdropEl.parentElement !== hostParent || hostParent.firstElementChild !== backdropEl) {
      hostParent.prepend(backdropEl);
    }
    backdropEl.dataset.host = sheld ? 'sheld' : 'body';
    return backdropEl;
  }

  function syncOverrideStyleSheet(doc, cssText) {
    if (!cssText) {
      pageOverrideStyleEl?.remove();
      pageOverrideStyleEl = null;
      return;
    }
    if (!pageOverrideStyleEl || !pageOverrideStyleEl.isConnected) {
      pageOverrideStyleEl = doc.getElementById('stm-page-overrides') || doc.createElement('style');
      pageOverrideStyleEl.id = 'stm-page-overrides';
    }
    if (doc.head.lastElementChild !== pageOverrideStyleEl) {
      doc.head.append(pageOverrideStyleEl);
    }
    if (pageOverrideStyleEl.textContent !== cssText) {
      pageOverrideStyleEl.textContent = cssText;
    }
  }

  function hideBackdrop(doc) {
    imageReqId += 1;
    activeRawUrl = '';
    activeDisplayUrl = '';
    if (backdropEl) {
      backdropEl.hidden = true;
    }
    doc?.body?.classList.remove('stm-backdrop-live');
  }

  function applyImageBackdrop(doc, el, { rawUrl, brightness, clarity, turboEnabled }) {
    const blurPx = clarityToBlurPx(clarity);
    const dimAlpha = ((100 - brightness) / 100).toFixed(2);
    const isLightTheme = detectLightInkTheme(doc);

    el.dataset.tone = isLightTheme ? 'light' : 'dark';
    el.dataset.sharp = blurPx <= 0.05 ? '1' : '0';
    el.style.setProperty('--stm-backdrop-dim', dimAlpha);
    el.style.setProperty('--stm-backdrop-blur', `${blurPx}px`);

    // 同一角色内调节亮度/清晰度时绝不重设 background-image，零闪烁
    if (rawUrl === activeRawUrl && activeDisplayUrl) {
      el.hidden = false;
      return;
    }

    activeRawUrl = rawUrl;
    const reqId = ++imageReqId;

    // 若内存 LRU 已命中压缩版，第 0 帧直接同步挂入，彻底消灭二次切图闪烁
    const memEntry = turboEnabled ? backdropCache.peekCompressedBase(rawUrl) : null;
    const initialUrl = memEntry?.objectUrl || rawUrl;
    activeDisplayUrl = initialUrl;
    el.style.setProperty('--stm-backdrop-image', cssSafeUrl(initialUrl));
    el.hidden = false;

    if (!turboEnabled || memEntry?.objectUrl) return;

    void backdropCache.resolveCompressedBase(rawUrl).then(entry => {
      if (reqId !== imageReqId || activeRawUrl !== rawUrl || !backdropEl || backdropEl.hidden) return;
      if (entry?.objectUrl && entry.objectUrl !== activeDisplayUrl) {
        activeDisplayUrl = entry.objectUrl;
        backdropEl.style.setProperty('--stm-backdrop-image', cssSafeUrl(entry.objectUrl));
      }
    });
  }

  function ensureBuiltinFontStylesheet(doc, choiceId) {
    const href = BUILTIN_FONT_STYLESHEETS[choiceId];
    if (!href || !doc?.head) return null;
    warmBuiltinFontPreconnect(doc);

    const linkId = `stm-builtin-font-${choiceId}`;
    let linkEl = builtinFontLinks.get(choiceId) || doc.getElementById?.(linkId) || null;
    if (!linkEl || !linkEl.isConnected) {
      linkEl = doc.createElement('link');
      linkEl.id = linkId;
      linkEl.rel = 'stylesheet';
      linkEl.crossOrigin = 'anonymous';
      linkEl.href = href;
      linkEl.dataset.stmBuiltinFont = choiceId;
      doc.head.append(linkEl);
    } else if (linkEl.href !== href && linkEl.getAttribute?.('href') !== href) {
      linkEl.href = href;
    }
    builtinFontLinks.set(choiceId, linkEl);
    return linkEl;
  }

  function clearBuiltinFontStylesheets(doc) {
    for (const linkEl of builtinFontLinks.values()) {
      linkEl?.remove?.();
    }
    builtinFontLinks.clear();
    if (doc?.getElementById) {
      for (const choiceId of Object.keys(BUILTIN_FONT_STYLESHEETS)) {
        doc.getElementById(`stm-builtin-font-${choiceId}`)?.remove?.();
      }
      doc.getElementById('stm-font-preconnect-zeoseven')?.remove?.();
    }
  }

  async function syncCustomFontFace(doc, readerActive, vibe, { allowCustom = readerActive } = {}) {
    const builtinHref = readerActive ? BUILTIN_FONT_STYLESHEETS[vibe.fontChoice] : '';
    if (builtinHref) {
      customFontAbort?.abort?.();
      customFontAbort = null;
      if (loadedCustomFontUrl) {
        loadedCustomFontUrl = '';
        fontStyleEl?.remove();
        fontStyleEl = null;
      }
      // 保留已挂载的内置分片字体 <link> 在 <head> 缓存，反复在汇文/宋体/楷体之间切换实现 0ms 秒切
      ensureBuiltinFontStylesheet(doc, vibe.fontChoice);
      return;
    }

    const wantCustom = Boolean(allowCustom && vibe.fontChoice === 'custom' && vibe.customFontUrl);
    if (!wantCustom) {
      customFontAbort?.abort?.();
      customFontAbort = null;
      loadedCustomFontUrl = '';
      fontStyleEl?.remove();
      fontStyleEl = null;
      return;
    }

    const url = resolveAssetHref(vibe.customFontUrl);
    if (!url || url === loadedCustomFontUrl) return;
    loadedCustomFontUrl = url;

    customFontAbort?.abort?.();
    customFontAbort = typeof globalThis.AbortController === 'function' ? new globalThis.AbortController() : null;

    if (!fontStyleEl || !fontStyleEl.isConnected) {
      fontStyleEl = doc.getElementById('stm-reader-fontface') || doc.createElement('style');
      fontStyleEl.id = 'stm-reader-fontface';
      doc.head.append(fontStyleEl);
    }

    const isCssSheet = /\.css(?:$|[?#])/i.test(url) || /\/css2?(?:$|[?#])/i.test(url);
    if (!isCssSheet) {
      const safe = url.replace(/["\\]/g, '\\$&');
      fontStyleEl.textContent = `@font-face{font-family:"StmReaderCustomFont";src:url("${safe}");font-weight:100 900;font-display:swap;}`;
      return;
    }

    try {
      const res = await globalThis.fetch(url, {
        signal: customFontAbort?.signal,
        credentials: 'omit',
      });
      if (!res.ok) return;
      const cssText = await res.text();
      if (loadedCustomFontUrl !== url || !fontStyleEl) return;

      const absCssText = resolveCssRelativeUrls(cssText, url);
      const familyMatch = absCssText.match(/font-family\s*:\s*(['"]?)([^;'"\}]+)\1/i);
      if (familyMatch?.[2]) {
        const escapedOrig = familyMatch[2].trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const rewritten = absCssText.replace(
          new RegExp(`font-family\\s*:\\s*(['"]?)${escapedOrig}\\1`, 'gi'),
          'font-family:"StmReaderCustomFont"',
        );
        fontStyleEl.textContent = rewritten;
      } else {
        fontStyleEl.textContent = absCssText;
      }
    } catch {
      // 网络离线或被取消时静默回退
    }
  }

  function disconnectBrIndentObserver() {
    if (brIndentTimer) {
      clearTimeout(brIndentTimer);
      brIndentTimer = null;
    }
    brIndentObserver?.disconnect?.();
    brIndentObserver = null;
    brIndentObservedChat = null;
    brIndentFullScanPending = false;
    brIndentPendingMes.clear();
  }

  function scheduleBrIndentFlush(doc) {
    if (brIndentTimer) return;
    brIndentTimer = setTimeout(() => {
      brIndentTimer = null;
      const cur = store.get();
      const activeNow = Boolean(
        cur?.shellEnabled && cur?.modules?.reader && cur?.vibe?.paragraphIndent === 'indent' && !isHomeCloaked?.(),
      );
      if (!activeNow) {
        disconnectBrIndentObserver();
        return;
      }
      const chatEl = doc?.getElementById?.('chat');
      if (!chatEl) return;
      if (brIndentFullScanPending) {
        brIndentFullScanPending = false;
        brIndentPendingMes.clear();
        syncSoftBreakIndentsInRoot(chatEl, { active: true, doc });
        return;
      }
      const targets = [...brIndentPendingMes];
      brIndentPendingMes.clear();
      for (const mesEl of targets) {
        if (mesEl?.isConnected) {
          syncSoftBreakIndentsInRoot(mesEl, { active: true, doc });
        }
      }
    }, 80);
  }

  function syncBrIndentLifecycle(doc, active) {
    const chatEl = doc?.getElementById?.('chat');
    if (!active) {
      disconnectBrIndentObserver();
      if (chatEl) stripSoftBreakIndents(chatEl);
      return;
    }
    if (!chatEl) return;
    syncSoftBreakIndentsInRoot(chatEl, { active: true, doc });

    if (typeof globalThis.MutationObserver !== 'function') return;
    if (brIndentObserver && brIndentObservedChat === chatEl) return;

    disconnectBrIndentObserver();
    brIndentObservedChat = chatEl;
    brIndentObserver = new globalThis.MutationObserver(records => {
      let hasRealChange = false;
      for (const rec of records) {
        if (rec.type !== 'childList') continue;
        const added = rec.addedNodes ? [...rec.addedNodes] : [];
        const removed = rec.removedNodes ? [...rec.removedNodes] : [];
        const allSpacers =
          added.every(isBrIndentElement) && removed.every(isBrIndentElement);
        if (allSpacers) continue;
        hasRealChange = true;
        const targetEl = rec.target?.nodeType === 1 ? rec.target : rec.target?.parentElement;
        const mesEl = targetEl?.closest?.('.mes');
        if (mesEl) {
          brIndentPendingMes.add(mesEl);
        } else {
          brIndentFullScanPending = true;
        }
      }
      if (hasRealChange) {
        scheduleBrIndentFlush(doc);
      }
    });
    brIndentObserver.observe(chatEl, { childList: true, subtree: true });
  }

  function applyBackdropAndTypography() {
    const doc = globalThis.document;
    if (!doc) return;

    const current = store.get();
    const readerActive = Boolean(current.shellEnabled && current.modules.reader);
    const vibe = current.vibe;
    const ctx = getContext?.();
    const meta = getCurrentEntityMeta(ctx);
    const inChat = Boolean(meta.active && !isHomeCloaked?.());

    doc.body.classList.toggle('stm-reader-justify', Boolean(readerActive && inChat));
    syncNativeInputHintSimplify(doc, Boolean(current.shellEnabled));

    let backdropLive = false;

    if (!readerActive || !inChat || vibe.backdropMode === 'theme') {
      hideBackdrop(doc);
    } else {
      const rawUrl =
        vibe.backdropMode === 'character'
          ? meta.portraitUrl || meta.thumbUrl
          : vibe.customBackdropUrl
            ? resolveAssetHref(vibe.customBackdropUrl)
            : '';

      if (!rawUrl) {
        hideBackdrop(doc);
      } else {
        const el = ensureBackdropEl();
        if (el) {
          backdropLive = true;
          doc.body.classList.add('stm-backdrop-live');
          applyImageBackdrop(doc, el, {
            rawUrl,
            brightness: vibe.backdropBrightness,
            clarity: vibe.backdropClarity,
            turboEnabled: Boolean(current.modules.turbo),
          });
        }
      }
    }

    const inChatReaderActive = Boolean(readerActive && inChat);
    if (!current.shellEnabled) {
      clearBuiltinFontStylesheets(doc);
    }
    // 对已选定的内置分片云端字体（汇文/宋体/楷体）在伴侣就绪时提前挂载 <link>，
    // 浏览器仅在正文出现对应汉字时按片拉取（约 7~41KB/片），进聊天第 0 帧即就绪不迟滞
    void syncCustomFontFace(doc, readerActive, vibe, { allowCustom: inChatReaderActive });
    const isNotionTheme = inChatReaderActive ? detectNotionTheme(doc) : false;
    const isLightTheme = inChatReaderActive ? detectLightInkTheme(doc) : false;
    const isLightSurface =
      isLightTheme || Boolean(backdropLive && Number(vibe.backdropBrightness) >= 68);
    const overrideCss = buildPageOverrideCss(vibe, {
      readerActive: inChatReaderActive,
      backdropLive,
      isNotionTheme,
      isLightSurface,
    });
    syncOverrideStyleSheet(doc, overrideCss);
    syncBrIndentLifecycle(doc, Boolean(inChatReaderActive && vibe.paragraphIndent === 'indent'));
  }

  function syncOptionsBtnListener(doc, active) {
    const btn = active ? doc?.getElementById?.('options_button') || null : null;
    if (boundOptionsBtn && boundOptionsBtn !== btn) {
      boundOptionsBtn.removeEventListener?.('click', onOptionsBtnClick);
      boundOptionsBtn = null;
    }
    if (btn && btn !== boundOptionsBtn && typeof btn.addEventListener === 'function') {
      btn.addEventListener('click', onOptionsBtnClick);
      boundOptionsBtn = btn;
    }
  }

  function restoreOptionsMenuNamesAndOrder(doc) {
    const container = getOptionsContentEl(doc);
    menuDividerEl?.remove();
    menuDividerEl = null;

    if (!container) return;

    const allKids = [
      ...(container.children ? [...container.children] : []),
      ...(menuExtraPanel?.children ? [...menuExtraPanel.children] : []),
    ];
    for (const child of allKids) {
      if (String(child?.tagName || '').toUpperCase() === 'HR') {
        child.classList?.remove?.('stm-options-hr-hidden');
      }
      const spans =
        typeof child.querySelectorAll === 'function'
          ? [...child.querySelectorAll('span')]
          : child.children?.filter?.(c => String(c?.tagName || '').toUpperCase() === 'SPAN') || [];
      for (const span of spans) {
        if (originalSpanMeta.has(span)) {
          const orig = originalSpanMeta.get(span);
          span.textContent = orig.text;
          if (orig.i18n !== null) {
            span.setAttribute?.('data-i18n', orig.i18n);
          }
          originalSpanMeta.delete(span);
        }
      }
    }

    if (Array.isArray(originalOptionOrder) && originalOptionOrder.length > 0) {
      for (const node of originalOptionOrder) {
        if (
          node &&
          node !== menuExtraWrap &&
          node !== menuDividerEl &&
          node !== catalogOptionItem &&
          node.parentNode === container
        ) {
          container.appendChild(node);
        }
      }
      if (menuExtraWrap?.parentNode === container) {
        container.appendChild(menuExtraWrap);
      }
    }
  }

  function removeCatalogOptionItem(doc = globalThis.document) {
    if (catalogOptionItem) {
      movedMenuNodes.delete(catalogOptionItem);
    }
    catalogOptionItem?.remove?.();
    catalogOptionItem = null;
    doc?.getElementById?.('stm-option-catalog')?.remove?.();
  }

  function isNodeAttached(node) {
    if (!node) return false;
    if (typeof node.isConnected === 'boolean') return node.isConnected;
    return Boolean(node.parentNode);
  }

  function ensureCatalogOptionItem(doc, container, shellEnabled) {
    if (!shellEnabled || typeof onOpenCatalog !== 'function' || !container) {
      removeCatalogOptionItem(doc);
      return null;
    }
    if (!catalogOptionItem || !isNodeAttached(catalogOptionItem)) {
      doc.getElementById?.('stm-option-catalog')?.remove?.();
      catalogOptionItem = doc.createElement('a');
      catalogOptionItem.id = 'stm-option-catalog';
      catalogOptionItem.className = 'interactable stm-option-catalog-item';
      catalogOptionItem.tabIndex = 0;
      catalogOptionItem.setAttribute('role', 'button');
      const iconEl = doc.createElement('i');
      iconEl.className = 'fa-lg fa-solid fa-list-ul';
      iconEl.setAttribute('aria-hidden', 'true');
      const labelSpan = doc.createElement('span');
      labelSpan.textContent = '楼层目录';
      catalogOptionItem.append(iconEl, labelSpan);
      const triggerOpen = event => {
        event.preventDefault();
        event.stopPropagation();
        const optionsPanel = doc.getElementById?.('options');
        if (optionsPanel?.style) {
          optionsPanel.style.display = 'none';
        }
        onOpenCatalog();
      };
      catalogOptionItem.addEventListener('click', triggerOpen);
      catalogOptionItem.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          triggerOpen(event);
        }
      });
    }
    return catalogOptionItem;
  }

  function syncCatalogOptionItem(doc, container, shellEnabled) {
    const item = ensureCatalogOptionItem(doc, container, shellEnabled);
    if (!item) return;
    // 若用户已在「三横菜单」里手动收纳了「楼层目录」，保持留在折叠夹内不强行拉出
    if (menuExtraPanel && item.parentNode === menuExtraPanel) {
      return;
    }

    const selectChatEl = doc.getElementById?.('option_select_chat');
    if (
      selectChatEl &&
      selectChatEl.parentNode === container &&
      !menuExtraPanel?.contains?.(selectChatEl)
    ) {
      const nextSib = selectChatEl.nextSibling || null;
      if (nextSib !== item) {
        if (typeof container.insertBefore === 'function') {
          container.insertBefore(item, nextSib);
        } else {
          container.appendChild(item);
        }
      }
    } else if (menuExtraWrap && menuExtraWrap.parentNode === container) {
      if (item.nextSibling !== menuExtraWrap) {
        if (typeof container.insertBefore === 'function') {
          container.insertBefore(item, menuExtraWrap);
        } else {
          container.appendChild(item);
        }
      }
    } else if (item.parentNode !== container) {
      container.appendChild(item);
    }
  }

  function restoreSingleMovedOption(node, placeholder, container) {
    if (placeholder && placeholder.isConnected && typeof placeholder.replaceWith === 'function') {
      placeholder.replaceWith(node);
    } else if (menuExtraWrap?.isConnected && typeof menuExtraWrap.before === 'function') {
      menuExtraWrap.before(node);
    } else if (container) {
      container.appendChild(node);
    }
  }

  function restoreOptionsMenuFold() {
    const container = getOptionsContentEl(globalThis.document);
    for (const [node, placeholder] of movedMenuNodes) {
      restoreSingleMovedOption(node, placeholder, container);
    }
    movedMenuNodes.clear();
    menuExtraWrap?.remove();
    menuExtraWrap = null;
    menuToggleBtn = null;
    menuExtraPanel = null;
  }

  function restoreOptionsMenu() {
    restoreOptionsMenuFold();
    restoreOptionsMenuNamesAndOrder(globalThis.document);
  }

  function syncMenuFoldState() {
    if (!menuExtraPanel || !menuToggleBtn) return;
    menuExtraPanel.hidden = !menuExpanded;
    menuToggleBtn.setAttribute('aria-expanded', String(menuExpanded));
    menuToggleBtn.innerHTML = `<i class="fa-lg fa-solid fa-ellipsis" aria-hidden="true"></i><span>${
      menuExpanded ? '收起低频工具 ▴' : '更多原生工具 ▾'
    }</span>`;
  }

  function applyOptionsMenuOptimize(doc, container) {
    if (!originalOptionOrder && container.children) {
      originalOptionOrder = [...container.children].filter(
        n => n !== menuExtraWrap && n !== menuDividerEl && n !== catalogOptionItem,
      );
    }

    // 隐藏原生杂乱 <hr>，统一替换为「生成区 / 会话区」之间的干净单线
    const kids = container.children ? [...container.children] : [];
    for (const child of kids) {
      if (String(child?.tagName || '').toUpperCase() === 'HR' && child !== menuDividerEl) {
        child.classList?.add?.('stm-options-hr-hidden');
      }
    }

    const genNodes = [];
    const chatNodes = [];
    const renameOptionSpan = (anchor, label) => {
      const span =
        typeof anchor.querySelector === 'function'
          ? anchor.querySelector('span')
          : anchor.children?.find?.(c => String(c?.tagName || '').toUpperCase() === 'SPAN');
      if (!span) return;
      if (!originalSpanMeta.has(span)) {
        originalSpanMeta.set(span, {
          text: span.textContent || '',
          i18n: span.getAttribute?.('data-i18n') ?? null,
        });
      }
      if (span.hasAttribute?.('data-i18n')) {
        span.removeAttribute('data-i18n');
      }
      if (span.textContent !== label) {
        span.textContent = label;
      }
    };

    for (const spec of OPTIONS_MENU_PRIMARY_ORDER) {
      const currentKids = container.children ? [...container.children] : [];
      const matched = currentKids.filter(k => k?.id === spec.id);
      for (const anchor of matched) {
        if (!anchor || menuExtraPanel?.contains?.(anchor)) continue;
        renameOptionSpan(anchor, spec.label);
        if (spec.group === 'gen') genNodes.push(anchor);
        else chatNodes.push(anchor);
      }
      const foldedKids = menuExtraPanel?.children ? [...menuExtraPanel.children] : [];
      for (const foldedAnchor of foldedKids) {
        if (foldedAnchor?.id === spec.id) {
          renameOptionSpan(foldedAnchor, spec.label);
        }
      }
    }

    if (genNodes.length > 0 && chatNodes.length > 0) {
      if (!menuDividerEl) {
        menuDividerEl = doc.createElement('hr');
        menuDividerEl.className = 'stm-options-divider';
      }
    } else if (menuDividerEl) {
      menuDividerEl.remove();
      menuDividerEl = null;
    }

    const desiredHead = [
      ...genNodes,
      ...(menuDividerEl ? [menuDividerEl] : []),
      ...chatNodes,
    ];
    const headSet = new Set(desiredHead);
    const tailAnchor =
      (container.children ? [...container.children] : []).find(n => !headSet.has(n)) || null;

    let nextRef = tailAnchor;
    for (let i = desiredHead.length - 1; i >= 0; i -= 1) {
      const target = desiredHead[i];
      if (!target) continue;
      if (typeof container.insertBefore === 'function') {
        container.insertBefore(target, nextRef);
      } else {
        container.append(target);
      }
      nextRef = target;
    }
  }

  function applyOptionsMenuFold() {
    const doc = globalThis.document;
    if (!doc) return;

    const current = store.get();
    const container = getOptionsContentEl(doc);
    const tidyActive = Boolean(
      current.shellEnabled &&
        current.tidy?.enabled !== false &&
        !doc.getElementById('yt-interface-more'),
    );

    syncOptionsBtnListener(doc, tidyActive);

    if (!tidyActive) {
      restoreOptionsMenu();
      syncCatalogOptionItem(doc, container, Boolean(current.shellEnabled));
      return;
    }

    if (!container) return;

    // 1. 先记录初始顺序，避免折叠抽走节点后再快照漏项
    if (!originalOptionOrder && container.children) {
      originalOptionOrder = [...container.children].filter(
        n => n !== menuExtraWrap && n !== menuDividerEl && n !== catalogOptionItem,
      );
    }

    // 1.5 确保「楼层目录」先就位，使其同样支持在「三横菜单」列表中按需收纳/外露
    const catalogNode = ensureCatalogOptionItem(doc, container, Boolean(current.shellEnabled));
    if (catalogNode && !catalogNode.parentNode) {
      container.appendChild(catalogNode);
    }

    // 2. 低频项及用户自定义项动态收纳进底部「更多原生工具」（支持随时单条外露/收回）
    if (current.tidy?.foldOptionsMenu) {
      const candidateNodes = [
        ...(container.children ? [...container.children] : []),
        ...(menuExtraPanel?.children ? [...menuExtraPanel.children] : []),
      ].filter(node => !isSkippableOptionChild(node));

      const wantFoldNodes = [];
      const wantFoldSet = new Set();
      for (const node of candidateNodes) {
        const key = getOptionMenuEntryKey(node);
        if (!key) continue;
        if (isOptionEntryFolded(key, current.tidy)) {
          wantFoldNodes.push(node);
          wantFoldSet.add(node);
        }
      }

      // 将此前已收进折叠夹、但现在被用户切回「外露」的条目原位恢复
      for (const [node, placeholder] of [...movedMenuNodes.entries()]) {
        if (!wantFoldSet.has(node)) {
          restoreSingleMovedOption(node, placeholder, container);
          movedMenuNodes.delete(node);
        }
      }

      if (wantFoldNodes.length === 0) {
        restoreOptionsMenuFold();
      } else {
        if (!isNodeAttached(menuExtraWrap)) {
          menuExtraWrap = doc.createElement('div');
          menuExtraWrap.className = 'stm-options-more';

          menuToggleBtn = doc.createElement('a');
          menuToggleBtn.className = 'stm-options-more-toggle interactable';
          menuToggleBtn.tabIndex = 0;
          menuToggleBtn.setAttribute('role', 'button');
          menuToggleBtn.addEventListener('click', event => {
            event.preventDefault();
            event.stopImmediatePropagation();
            menuExpanded = !menuExpanded;
            syncMenuFoldState();
          });
          menuToggleBtn.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              menuToggleBtn.click();
            }
          });

          menuExtraPanel = doc.createElement('div');
          menuExtraPanel.className = 'stm-options-more-panel';

          menuExtraWrap.append(menuToggleBtn, menuExtraPanel);
          container.append(menuExtraWrap);
        }

        for (const item of wantFoldNodes) {
          if (item.parentNode !== menuExtraPanel) {
            let marker = movedMenuNodes.get(item) || null;
            if (
              !marker &&
              item !== catalogOptionItem &&
              typeof doc.createComment === 'function' &&
              typeof item.before === 'function'
            ) {
              marker = doc.createComment('stm-original-option');
              item.before(marker);
            }
            movedMenuNodes.set(item, marker);
            menuExtraPanel.append(item);
          }
        }
        syncMenuFoldState();
      }
    } else {
      restoreOptionsMenuFold();
    }

    // 3. 主操作区排序与人话命名优化（重新生成/续写置顶 -> 横线 -> 开启新对话/保存/存档管理/批量删除/退出）
    if (current.tidy?.optimizeOptionsMenu !== false) {
      applyOptionsMenuOptimize(doc, container);
      if (menuExtraWrap?.parentNode === container && container.lastElementChild !== menuExtraWrap) {
        container.appendChild(menuExtraWrap);
      }
    } else {
      restoreOptionsMenuNamesAndOrder(doc);
    }

    syncCatalogOptionItem(doc, container, Boolean(current.shellEnabled));
  }

  function invalidateCurrentEntityBackdrop() {
    const meta = getCurrentEntityMeta(getContext?.());
    if (meta.portraitUrl) backdropCache.invalidate(meta.portraitUrl);
    if (meta.thumbUrl) backdropCache.invalidate(meta.thumbUrl);
    activeRawUrl = '';
    activeDisplayUrl = '';
  }

  function refresh() {
    applyBackdropAndTypography();
    applyOptionsMenuFold();
  }

  function destroy() {
    syncOptionsBtnListener(globalThis.document, false);
    if (customStyleObserver) {
      customStyleObserver.disconnect();
      customStyleObserver = null;
      observedCustomStyleEl = null;
    }
    disconnectBrIndentObserver();
    stripSoftBreakIndents(globalThis.document?.getElementById?.('chat'));
    customFontAbort?.abort?.();
    customFontAbort = null;
    fontStyleEl?.remove();
    fontStyleEl = null;
    clearBuiltinFontStylesheets(globalThis.document);
    pageOverrideStyleEl?.remove();
    pageOverrideStyleEl = null;
    loadedCustomFontUrl = '';

    restoreOptionsMenu();
    removeCatalogOptionItem(globalThis.document);
    backdropCache.destroy();
    backdropEl?.remove();
    backdropEl = null;
    artEl = null;
    shadeEl = null;
    activeRawUrl = '';
    activeDisplayUrl = '';

    globalThis.document?.body?.classList.remove(
      'stm-backdrop-live',
      'stm-reader-justify',
      'stm-native-hint-simplified',
    );
  }

  return {
    refresh,
    invalidateCurrentEntityBackdrop,
    destroy,
  };
}
