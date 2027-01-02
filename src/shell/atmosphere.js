/**
 * ST伴侣 (st-mate) · 页面排版与背景渲染器 + 底栏低频项收纳
 * 核心机制：
 * 1. 底图直接挂载于 #sheld 阅读主栏内部最底层（z-index:0），几何尺寸恒定锁死（零二次缩放、零解码闪烁）；
 * 2. 手机端与电脑端左右边距独立记忆，自动校准《观月札记》电脑端 42px 左偏移与中文段落两端对齐（版心正中不偏）；
 * 3. 动态高优先级覆盖表 (#stm-page-overrides) 驻留于 document.head 末尾，未调项零覆盖，已调项破除主题锁定即刻生效。
 */

import { clarityToBlurPx, createBackdropCache } from '../core/backdrop-cache.js?v=1.1.27';
import { loadLocalFontFile } from '../core/local-font-store.js?v=1.1.1';
import {
  EM_ITALIC_MODES,
  LOCAL_FONT_SENTINEL,
  LOCAL_GLOBAL_FONT_SENTINEL,
  LOCAL_QUOTE_FONT_SENTINEL,
  LOCAL_SAVED_FONT_PREFIX,
  SYSTEM_FONT_PREFIX,
  TEXT_DECO_STYLES,
  hexLuminance,
  sanitizeHexColor,
  sanitizeSystemFontName,
} from '../core/schema.js?v=1.1.55';
import { closeNativeOptionsMenu, getCurrentEntityMeta, resolveAssetHref } from './host-actions.js?v=1.1.12';

export const LOW_FREQ_OPTION_IDS = Object.freeze([
  'option_toggle_AN',
  'option_toggle_CFG',
  'option_toggle_logprobs',
  'option_convert_to_group',
  'option_impersonate',
]);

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
  { id: 'yt-memory-menu', label: '记忆增强', group: 'chat' },
  { id: 'option_start_new_chat', label: '开启新对话', group: 'chat' },
  { id: 'option_new_bookmark', label: '保存', group: 'chat' },
  { id: 'option_select_chat', label: '存档管理', group: 'chat' },
  { id: 'option_back_to_main', label: '返回主分支', group: 'chat' },
  { id: 'option_close_chat', label: '退出', group: 'chat' },
  { id: 'option_delete_mes', label: '批量删除', group: 'gen' },
  { id: 'option_continue', label: '续写', group: 'gen' },
  { id: 'option_regenerate', label: '重新生成', group: 'gen' },
]);

export const BUILTIN_FONT_CDN_ORIGIN = 'https://fontsapi.zeoseven.com';

// 采用 ZeoSeven 按字分片 woff2 字体源（每片约 7~41KB，按屏幕当前出现的汉字按需加载，告别 9.9MB 整包慢加载；
// 同时让 iOS / 安卓手机在缺少系统宋体、楷体时也能秒切正版思源宋体与霞鹜文楷）
export const BUILTIN_FONT_STYLESHEETS = Object.freeze({
  huiwen: 'https://fontsapi.zeoseven.com/256/main/result.css',
  oldsong: 'https://fontsapi.zeoseven.com/309/main/result.css',
  serif: 'https://fontsapi.zeoseven.com/285/main/result.css',
  fangsong: 'https://fontsapi.zeoseven.com/7/main/result.css',
  kai: 'https://fontsapi.zeoseven.com/292/main/result.css',
  zhenkai: 'https://fontsapi.zeoseven.com/2/main/result.css',
  xihei: 'https://fontsapi.zeoseven.com/19/main/result.css',
  yuan: 'https://fontsapi.zeoseven.com/184/main/result.css',
  round: 'https://fontsapi.zeoseven.com/3/main/result.css',
  xiaolai: 'https://fontsapi.zeoseven.com/281/main/result.css',
  yozai: 'https://fontsapi.zeoseven.com/192/main/result.css',
  marker: 'https://fontsapi.zeoseven.com/134/main/result.css',
});

export const HUIWEN_FONT_FACE_CSS = `@import url("${BUILTIN_FONT_STYLESHEETS.huiwen}");`;

export const FONT_STACKS = Object.freeze({
  huiwen:
    '"Huiwen-mincho", "汇文明朝体", "StmHuiwenMincho", "Songti SC", "STSong", "Noto Serif CJK", "Noto Serif SC", serif',
  oldsong:
    '"KingHwaOldSong", "京华老宋体", "Songti SC", "STSong", "Noto Serif CJK", "Noto Serif SC", serif',
  serif:
    '"Noto Serif CJK", "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif',
  fangsong:
    '"Zhuque Fangsong (technical preview)", "Zhuque Fangsong", "朱雀仿宋", "FangSong", "STFangsong", "Songti SC", serif',
  kai: '"LXGW WenKai", "霞鹜文楷", "Kaiti SC", "STKaiti", "KaiTi", serif',
  zhenkai: '"LXGW ZhenKai GB", "LXGW ZhenKai", "霞鹜臻楷", "Kaiti SC", "STKaiti", "KaiTi", serif',
  sans: 'system-ui, -apple-system, "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif',
  xihei:
    '"LXGW Neo XiHei", "霞鹜新晰黑", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif',
  yuan: '"LXGW 975 Yuan SC 400W", "LXGW 975 Yuan", "霞鹜 975 圆体", "Yuanti SC", "PingFang SC", sans-serif',
  round: '"寒蝉全圆体", "ChillRoundF", "Yuanti SC", "PingFang SC", sans-serif',
  xiaolai: '"Xiaolai", "Xiaolai SC", "小赖字体", "Kaiti SC", "PingFang SC", sans-serif',
  yozai: '"Yozai", "Yozai Regular", "悠哉字体", "Kaiti SC", "PingFang SC", sans-serif',
  marker: '"LXGW Marker Gothic", "霞鹜漫黑", "PingFang SC", "Microsoft YaHei", sans-serif',
  custom: '"StmReaderCustomFont", "Noto Serif CJK", "Noto Serif SC", serif',
  customGlobal:
    '"StmGlobalCustomFont", system-ui, -apple-system, "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif',
  customQuote: '"StmQuoteCustomFont", "Noto Serif CJK", "Noto Serif SC", serif',
});

/**
 * 将远程字体 CSS（如 ZeoSeven result.css）里的相对地址 url("./xxx.woff2") 解析为绝对地址，
 * 避免注入内联 <style> 后相对路径按酒馆本地端口解析而全部 404。
 */
export function resolveCssRelativeUrls(cssText, baseUrl) {
  const raw = String(cssText || '');
  if (!raw || !baseUrl) return raw;
  const resolveHref = href => {
    const trimmed = String(href || '').trim();
    if (!trimmed || /^(?:data:|blob:|https?:|\/\/|#)/i.test(trimmed)) {
      return '';
    }
    try {
      return new URL(trimmed, baseUrl).href.replace(/["\\]/g, '\\$&');
    } catch {
      return '';
    }
  };
  let out = raw.replace(
    /url\(\s*(?:"([^"]+)"|'([^']+)'|([^)'"\s]+))\s*\)/gi,
    (full, dq, sq, bare) => {
      const resolved = resolveHref(dq ?? sq ?? bare);
      return resolved ? `url("${resolved}")` : full;
    },
  );
  out = out.replace(/@import\s+(?:"([^"]+)"|'([^']+)')/gi, (full, dq, sq) => {
    const resolved = resolveHref(dq ?? sq);
    return resolved ? `@import "${resolved}"` : full;
  });
  return out;
}

/**
 * 清洗并重写外部字体 CSS：
 * 1. 先解析相对资源地址并剔除注释，防止头部注释或 body 规则里的 font-family 干扰匹配；
 * 2. 将全部 @font-face 块内的 font-family 统一改写为 "StmReaderCustomFont"（兼容多字重/多族名/中文字体名）；
 * 3. 提取外层包装样式表中的 @import 地址供二级跟进拉取。
 */
export function rewriteCustomFontCss(cssText, baseUrl, targetFamily = 'StmReaderCustomFont') {
  const safeFamily = sanitizeSystemFontName(targetFamily) || 'StmReaderCustomFont';
  const absCss = resolveCssRelativeUrls(cssText, baseUrl);
  const noComments = absCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const importedUrls = [];
  for (const m of noComments.matchAll(
    /@import\s+(?:url\(\s*(?:"([^"]+)"|'([^']+)'|([^)'"\s]+))\s*\)|"([^"]+)"|'([^']+)')/gi,
  )) {
    const href = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5] ?? '').trim();
    if (href && /^https?:\/\//i.test(href) && !importedUrls.includes(href)) {
      importedUrls.push(href);
    }
  }

  let faceCount = 0;
  const rewritten = noComments.replace(/@font-face\s*\{([^}]*)\}/gi, (full, body) => {
    faceCount += 1;
    const hasFamily = /font-family\s*:/i.test(body);
    const nextBody = hasFamily
      ? body.replace(/font-family\s*:\s*[^;]+/gi, `font-family:"${safeFamily}"`)
      : `font-family:"${safeFamily}";${body}`;
    return `@font-face{${nextBody}}`;
  });

  return {
    cssText: rewritten,
    importedUrls,
    faceCount,
  };
}

/**
 * 从外部字体 CSS 中提取全部有效 @font-face 声明的 font-family 名称（先剔注释防误匹配）。
 */
export function extractCustomFontFamilies(cssText) {
  const noComments = String(cssText || '').replace(/\/\*[\s\S]*?\*\//g, '');
  const families = [];
  const seen = new Set();
  for (const m of noComments.matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
    const body = m[1] || '';
    const fm = body.match(/font-family\s*:\s*(?:"([^"]+)"|'([^']+)'|([^;'"\}]+))/i);
    const rawName = (fm?.[1] ?? fm?.[2] ?? fm?.[3] ?? '').trim();
    const clean = sanitizeSystemFontName(rawName);
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      families.push(clean);
    }
  }
  return families;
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
  link.referrerPolicy = 'no-referrer';
  link.setAttribute?.('referrerpolicy', 'no-referrer');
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

function resolveFontSlotStack(
  choice,
  customUrl,
  customFontFamilies = [],
  customFallbackKey = 'custom',
) {
  if (!choice || choice === 'default') return '';
  if (choice === 'custom') {
    if (!customUrl) return '';
    const baseStack = FONT_STACKS[customFallbackKey] || FONT_STACKS.custom;
    const extraFamilies = [];
    if (typeof customUrl === 'string' && customUrl.startsWith(SYSTEM_FONT_PREFIX)) {
      const sysName = sanitizeSystemFontName(customUrl.slice(SYSTEM_FONT_PREFIX.length));
      if (sysName) extraFamilies.push(sysName);
    }
    if (Array.isArray(customFontFamilies)) {
      for (const fam of customFontFamilies) {
        const clean = sanitizeSystemFontName(fam);
        if (clean && !extraFamilies.includes(clean)) extraFamilies.push(clean);
      }
    }
    if (extraFamilies.length > 0) {
      const quoted = extraFamilies.map(f => `"${f.replace(/["\\]/g, '\\$&')}"`).join(', ');
      return `${quoted}, ${baseStack}`;
    }
    return baseStack;
  }
  return FONT_STACKS[choice] || '';
}

/**
 * 运行态无损改写酒馆主题 CSS 中的 `(prefers-color-scheme: dark|light)` 媒体查询：
 * - 跳过注释与引号字符串，仅替换媒体特征表达式；
 * - 匹配目标模式改写为恒真 `(min-width: 0px)`，相反模式改写为恒假 `(min-width: 999999px)`，
 *   完整兼容 `and` 组合查询、无空格写法 `@media(prefers-color-scheme:dark)` 以及 `not (...)`；
 * - 绝不改动用户磁盘保存的 `power_user.custom_css` 源文本，切回 `auto` 或停用伴侣即刻原样还原。
 */
export function rewriteColorSchemeMediaQueries(rawCss = '', mode = 'auto') {
  const css = typeof rawCss === 'string' ? rawCss : '';
  if (!css || (mode !== 'light' && mode !== 'dark')) return css;
  if (!/prefers-color-scheme/i.test(css)) return css;
  return css.replace(
    /(\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi,
    (full, passthrough, scheme) => {
      if (passthrough) return passthrough;
      const target = String(scheme || '').toLowerCase();
      return target === mode ? '(min-width: 0px)' : '(min-width: 999999px)';
    },
  );
}

export function buildPageOverrideCss(
  vibe,
  {
    readerActive = false,
    globalFontActive = readerActive,
    backdropLive = false,
    isNotionTheme = false,
    isLightSurface = false,
    colorSchemeLock = 'auto',
    customFontFamilies = [],
    globalCustomFontFamilies = [],
    quoteCustomFontFamilies = [],
  } = {},
) {
  const hasSchemeLock = colorSchemeLock === 'light' || colorSchemeLock === 'dark';
  if (!readerActive && !globalFontActive && !isNotionTheme && !hasSchemeLock) return '';
  const rules = [];

  const bodyFontStack = resolveFontSlotStack(
    vibe?.fontChoice,
    vibe?.customFontUrl,
    customFontFamilies,
    'custom',
  );
  const globalFontStack =
    vibe?.globalFontChoice === 'follow_body'
      ? bodyFontStack
      : resolveFontSlotStack(
          vibe?.globalFontChoice,
          vibe?.globalCustomFontUrl,
          globalCustomFontFamilies,
          'customGlobal',
        );
  const quoteFontStack = resolveFontSlotStack(
    vibe?.quoteFontChoice,
    vibe?.quoteCustomFontUrl,
    quoteCustomFontFamilies,
    'customQuote',
  );

  // Layer 1：全局界面字体（作用于酒馆顶栏、抽屉、菜单、输入框、伴侣工作台与角色名/时间等 UI 文本；
  // 严格避开 FontAwesome / Material 图标字体、SVG 与代码块，且不强压 .mes_text，让正文字体与对话字体自由分层覆盖）
  if (globalFontActive && globalFontStack) {
    const iconExclude =
      '.fa, .fas, .far, .fab, .fal, .fad, .fa-solid, .fa-regular, .fa-brands, .fa-light, .fa-thin, .fa-duotone, .fa-sharp, i[class*="fa-"], [class^="fa-"], [class*=" fa-"], .material-icons, .material-symbols-outlined, .material-symbols-rounded';
    const uiChildExclude = `pre, code, kbd, samp, .hljs, .hljs *, .monaco-editor, .monaco-editor *, .CodeMirror, .CodeMirror *, svg, svg *, ${iconExclude}`;
    rules.push(`
html,
html body {
  --mainFontFamily: ${globalFontStack} !important;
  --stm-font-sans: ${globalFontStack} !important;
  --nt-sans: ${globalFontStack} !important;
  --jd-font: ${globalFontStack} !important;
  font-family: ${globalFontStack} !important;
}
html body :is(button, input, textarea, select, optgroup, option):not(:is(${iconExclude})),
html body :is(#top-bar, #top-settings-holder, #form_sheld, #left-nav-panel, #right-nav-panel, .drawer-content, .popup, .popup_content, .list-group, .stm-topbar, .stm-dialog, .stm-dock, .stm-sheet, .stm-popover, .stm-float-popover, .stm-cfl-panel, .stm-cw-dock, .stm-preset-dock, .stm-api-dock, .stm-reader-dock, .jd-bookshelf-home, .yt-ps-root, .yt-ps-panel) :not(:is(${uiChildExclude})),
html body #chat .mes:not(.smallSysMes) :is(.ch_name, .name_text, .timestamp, .mesIDDisplay, .tokenCounterDisplay, .mes_buttons, .extraMesButtons, .stm-floor-bar, .stm-floor-bar *):not(:is(${iconExclude})) {
  font-family: ${globalFontStack} !important;
}`);
  }

  // 校准《观月札记》手机端关闭「紧凑输入区」(#send_form:not(.compact)) 时的真实非紧凑布局：
  // 主题原本无条件写了 flex-wrap:nowrap，导致关闭紧凑模式后不仅无法还原酒馆原生「左右双行竖叠 + 宽敞大输入区」，
  // 还会被 mobile-styles.css 的 width:1.15em 挤出第 2 列遮挡魔棒。
  // 严格限定仅在检测到《观月札记》(--nt-serif) 且未进入替笔满宽展开态 (.stm-composer-expanded) 时生效，
  // 切走其他主题自动清除，零波及其他美化。
  if (isNotionTheme) {
    rules.push(`
@media screen and (max-width: 1000px) {
  html body.stm-shell-active #send_form:not(.compact) #nonQRFormItems:not(.stm-composer-expanded) {
    align-items: stretch;
  }
  html body.stm-shell-active #send_form:not(.compact) #nonQRFormItems:not(.stm-composer-expanded) > #leftSendForm,
  html body.stm-shell-active #send_form:not(.compact) #nonQRFormItems:not(.stm-composer-expanded) > #rightSendForm {
    flex-direction: column !important;
    flex-wrap: nowrap !important;
    justify-content: center;
    align-items: center;
    width: auto !important;
    height: auto !important;
    position: relative;
    z-index: 2;
  }
  html body.stm-shell-active #send_form:not(.compact) #nonQRFormItems:not(.stm-composer-expanded) > #send_textarea {
    align-self: stretch;
    min-height: calc(var(--nt-control, 32px) * 2 + var(--nt-tool-gap, 2px));
  }
}`);
  }

  // 固定日夜外观：同步接管 :root color-scheme，使采用 CSS light-dark() 的现代主题与原生控件一并跟随锁定
  if (hasSchemeLock) {
    rules.push(`
:root {
  color-scheme: ${colorSchemeLock} !important;
}`);
  }

  if (!readerActive) {
    return rules.join('\n').trim();
  }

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
  } else if ((vibe?.backdropMode || 'theme') === 'theme') {
    const rawThemeBright = Number(vibe?.themeBackdropBrightness);
    const themeBright = Number.isFinite(rawThemeBright)
      ? Math.min(200, Math.max(15, Math.round(rawThemeBright)))
      : 100;
    const rawThemeClarity = Number(vibe?.themeBackdropClarity);
    const themeClarity = Number.isFinite(rawThemeClarity)
      ? Math.min(100, Math.max(0, Math.round(rawThemeClarity)))
      : 100;
    const themeBlurPx = clarityToBlurPx(themeClarity);
    if (themeBright !== 100 || themeBlurPx > 0.05) {
      const filters = [];
      if (themeBright < 100) {
        filters.push(`brightness(${(themeBright / 100).toFixed(2)})`);
      } else if (themeBright > 100) {
        const boost = 1 + ((themeBright - 100) / 100) * 0.5;
        filters.push(`brightness(${boost.toFixed(2)})`);
      }
      if (themeBlurPx > 0.05) {
        filters.push(`blur(${themeBlurPx}px)`);
      }
      rules.push(`
html body.stm-shell-active:not(.stm-home-cloak):not(.stm-backdrop-live) #bg1,
html body.stm-shell-active:not(.stm-home-cloak):not(.stm-backdrop-live) #bg_custom {
  filter: ${filters.join(' ')} !important;${
    themeBlurPx > 0.05
      ? '\n  transform: scale(1.04);\n  transform-origin: center center;'
      : ''
  }
}`);
      // 超过 100% 提亮时同步渐进淡化夜间主题压在壁纸上的深色色调幕布 (--SmartThemeChatTintColor)，
      // 不触碰任何主题的 background-image 或气泡框，100% 时零输出
      if (themeBright > 100) {
        const veilPct = Math.max(0, Math.round((1 - (themeBright - 100) / 100) * 100));
        rules.push(`
html body.stm-shell-active:not(.stm-home-cloak):not(.stm-backdrop-live) #sheld#sheld,
html body.stm-shell-active:not(.stm-home-cloak):not(.stm-backdrop-live) #chat#chat:not(.jd-bookshelf-home) {
  background-color: color-mix(in srgb, var(--SmartThemeChatTintColor, transparent) ${veilPct}%, transparent) !important;
}`);
      }
    }
  }

  // 校准《观月札记》电脑端 .mes_block 左侧硬编码 42px 偏移导致的整栏版心偏右问题（仅让标题行避让左上角圆头像）；
  // 使用后代选择器而非 > 直接子元素，确保 TauriTavern 开启 ChatSurface 虚拟化容器时依然精准命中居中！
  if (isNotionTheme && !vibe.hideAvatars) {
    rules.push(`
@media screen and (min-width: 601px) {
  ${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) > .mes_block {
    margin-left: 0 !important;
    width: 100% !important;
  }
  html body:not(.stm-home-cloak):not(.hideChatAvatars):not(.documentstyle) #chat#chat:not(.jd-bookshelf-home) .mes:not(.smallSysMes) .ch_name > .flex-container {
    margin-left: 38px !important;
    max-width: calc(100% - 38px) !important;
  }
  ${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) > .mesAvatarWrapper {
    margin-left: 0 !important;
  }
}`);
  }

  const TH_STREAMING_HOST = '.mes_text ~ .TH-streaming > div:not(.TH-render)';

  if (vibe.fontSizePx > 0) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) {
  --nt-body: ${vibe.fontSizePx}px !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text,
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text :is(p, li, q, blockquote),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST},
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} :is(p, li, q, blockquote) {
  font-size: ${vibe.fontSizePx}px !important;
}`);
  } else if (vibe.fontScale !== 100) {
    const scale = (vibe.fontScale / 100).toFixed(2);
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text,
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} {
  font-size: calc(var(--mainFontSize, 1rem) * ${scale}) !important;
}`);
  }

  // 铺满屏幕模式（穿透当前美化加在 #sheld / #chat / .mes / .mes_block / .mes_text / 正文段落上的窄版心与多层左右留白）
  if (vibe.fullWidth) {
    const mobileInset = vibe.paddingX > 0 ? vibe.paddingX : 8;
    const desktopInset = (vibe.desktopPaddingX || 0) > 0 ? vibe.desktopPaddingX : 20;
    rules.push(`
html body.stm-shell-active:not(.stm-home-cloak):not(.movingUI):not(.waifuMode) #sheld#sheld {
  width: 100% !important;
  max-width: 100vw !important;
  padding-left: 0 !important;
  padding-right: 0 !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  box-sizing: border-box !important;
}
@media screen and (max-width: 1000px) {
  html body.stm-shell-active:not(.stm-home-cloak):not(.waifuMode) #sheld#sheld {
    width: 100% !important;
    max-width: 100vw !important;
    padding-left: 0 !important;
    padding-right: 0 !important;
    margin-left: 0 !important;
    margin-right: 0 !important;
    box-sizing: border-box !important;
  }
}
${CHAT_OVERRIDE_SCOPE} {
  --nt-inset: 0px !important;
  --nt-mobile-inset: 0px !important;
  --mes-right-spacing: 0px !important;
  width: 100% !important;
  max-width: 100% !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  box-sizing: border-box !important;
}
@media screen and (max-width: 768px) {
  ${CHAT_OVERRIDE_SCOPE} {
    padding-left: ${mobileInset}px !important;
    padding-right: ${mobileInset}px !important;
  }
}
@media screen and (min-width: 769px) {
  ${CHAT_OVERRIDE_SCOPE} {
    padding-left: ${desktopInset}px !important;
    padding-right: ${desktopInset}px !important;
  }
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) {
  width: 100% !important;
  max-width: 100% !important;
  min-width: 0 !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  padding-left: 0 !important;
  padding-right: 0 !important;
  box-sizing: border-box !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) > .mesAvatarWrapper {
  margin-right: 8px !important;
  flex-shrink: 0 !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) > .mes_block {
  width: 100% !important;
  max-width: 100% !important;
  min-width: 0 !important;
  flex: 1 1 auto !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  padding-left: 0 !important;
  padding-right: 0 !important;
  box-sizing: border-box !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text {
  width: 100% !important;
  max-width: 100% !important;
  min-width: 0 !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  padding-left: 0 !important;
  padding-right: 0 !important;
  box-sizing: border-box !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text > p {
  max-width: 100% !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  padding-left: 0 !important;
  padding-right: 0 !important;
  box-sizing: border-box !important;
}`);
  } else {
    // 手机窄屏与电脑宽屏各自独立套用外侧边距，严格排除首页净空态与角色书架容器；
    // 不强清 .mes / .mes_block / .mes_text 内部留白，避免误伤 QuietRoom 等自带圆角边框气泡的美化主题（强穿透统一交给「铺满屏幕」开关控制）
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
  }

  if (vibe.lineHeight > 0) {
    const lh = (vibe.lineHeight / 100).toFixed(2);
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) {
  --nt-body-line-height: ${lh} !important;
  --jd-leading: ${lh} !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text,
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text p,
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST},
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} p {
  line-height: ${lh} !important;
}`);
  }

  if (vibe.paragraphIndent === 'indent') {
    const rawIndentEm = Number(vibe.paragraphIndentEm);
    const indentEm = Number.isFinite(rawIndentEm)
      ? Math.min(4, Math.max(1, Math.round(rawIndentEm * 2) / 2))
      : 2;
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text p:not(:is(blockquote p, details p, li p, td p, th p, figure p)):not(:has(> :is(img, picture, video, audio, canvas, iframe, figure, button, .mes_img, .mes_img_container):first-child)):not(:not(:has(br)):has(img, picture, video, audio, canvas, iframe, .mes_img, .mes_img_container)),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} p:not(:is(blockquote p, details p, li p, td p, th p, figure p)):not(:has(> :is(img, picture, video, audio, canvas, iframe, figure, button, .mes_img, .mes_img_container):first-child)):not(:not(:has(br)):has(img, picture, video, audio, canvas, iframe, .mes_img, .mes_img_container)) {
  text-indent: ${indentEm}em !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text :is(img, picture, video, audio, canvas, iframe, figure, button, [role="button"], .mes_img, .mes_img_container),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} :is(img, picture, video, audio, canvas, iframe, figure, button, [role="button"], .mes_img, .mes_img_container) {
  text-indent: 0 !important;
}
${CHAT_OVERRIDE_SCOPE}.stm-has-q-bubbles .mes:not(.smallSysMes) .mes_text p.stm-q-solo {
  text-indent: 0 !important;
}
${CHAT_OVERRIDE_SCOPE}.stm-has-q-bubbles .mes:not(.smallSysMes) ${TH_STREAMING_HOST} p.stm-q-solo {
  text-indent: 0 !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text q {
  text-indent: 0 !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} q {
  text-indent: 0 !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text .stm-br-indent,
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} .stm-br-indent {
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
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text p,
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} p {
  text-indent: 0 !important;
}`);
  }

  // 开启任意文字排版项时同步启用微信读书级中文两端对齐（自动豁免 .lx-bi / <lang> / <zh> 等双语行内块防字距拉裂），
  // 并支持用户在 Aa 面板手动切「左对齐」（压过主题自身 justify）或「跟随主题」
  const effectiveTextAlign = vibe.textAlign || 'justify';
  const hasTypographyAdjustment =
    vibe.fontSizePx > 0 ||
    vibe.paddingX > 0 ||
    (vibe.desktopPaddingX || 0) > 0 ||
    Boolean(vibe.fullWidth) ||
    vibe.lineHeight > 0 ||
    vibe.paragraphIndent !== 'default';
  if (effectiveTextAlign === 'left') {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text p:not([align]):not([style*="text-align"]):not(:is(blockquote p, details p, td p, th p)),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} p:not([align]):not([style*="text-align"]):not(:is(blockquote p, details p, td p, th p)) {
  text-align: left !important;
}`);
  } else if (effectiveTextAlign === 'justify' && hasTypographyAdjustment) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text p:not([align]):not([style*="text-align"]):not(:is(blockquote p, details p, td p, th p)):not(:has(.lx-bi, lang, zh)),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} p:not([align]):not([style*="text-align"]):not(:is(blockquote p, details p, td p, th p)):not(:has(.lx-bi, lang, zh)) {
  text-align: justify !important;
  text-justify: inter-ideograph;
}`);
  }

  if (backdropLive || hasTypographyAdjustment) {
    rules.push(`
@media screen and (max-width: 768px), (hover: none) and (pointer: coarse) {
  html, html body:not(.stm-home-cloak) {
    overflow-x: clip !important;
    scrollbar-width: none !important;
  }
  html body:not(.stm-home-cloak) #sheld#sheld {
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

  // Layer 2：正文字体
  if (bodyFontStack) {
    const stack = bodyFontStack;
    const followStatusBar = vibe.fontFollowStatusBar !== false;
    if (followStatusBar) {
      rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) {
  --mainFontFamily: ${stack} !important;
  --nt-serif: ${stack} !important;
  --jd-font: ${stack} !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text,
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text :not(:is(pre, code, kbd, samp, .fa, .fas, .far, .fab, .fa-solid, .fa-regular, .fa-brands, i[class*="fa-"])),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST},
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} :not(:is(pre, code, kbd, samp, .fa, .fas, .far, .fab, .fa-solid, .fa-regular, .fa-brands, i[class*="fa-"])) {
  font-family: ${stack} !important;
}`);
    } else {
      // 仅对正文段落、对白、内心、引用、列表与标题应用自定义字体；
      // 不覆盖 .mes 上的 --mainFontFamily，并用零权重 :where() 截断 HTML 状态栏/卡片/表格/折叠块的字体继承，
      // 既让自带 font-family 的状态栏 100% 保留专属字体，也让未显式写字体的状态栏回到原主题默认字体。
      rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text,
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text > :is(p, blockquote, ul, ol, h1, h2, h3, h4, h5, h6, q, em, strong, b, i, u, s, del, ins, mark, small, sub, sup, a, span):not(:is(.fa, .fas, .far, .fab, .fa-solid, .fa-regular, .fa-brands, i[class*="fa-"], [style*="font-family"])),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text > :is(p, blockquote, ul, ol, h1, h2, h3, h4, h5, h6) :not(:is(pre, code, kbd, samp, .fa, .fas, .far, .fab, .fa-solid, .fa-regular, .fa-brands, i[class*="fa-"], [style*="font-family"], div, div *, section, section *, article, article *, aside, aside *, header, header *, footer, footer *, nav, nav *, details, details *, summary, summary *, table, table *, figure, figure *, fieldset, fieldset *, form, form *)),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST},
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} > :is(p, blockquote, ul, ol, h1, h2, h3, h4, h5, h6, q, em, strong, b, i, u, s, del, ins, mark, small, sub, sup, a, span):not(:is(.fa, .fas, .far, .fab, .fa-solid, .fa-regular, .fa-brands, i[class*="fa-"], [style*="font-family"])),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} > :is(p, blockquote, ul, ol, h1, h2, h3, h4, h5, h6) :not(:is(pre, code, kbd, samp, .fa, .fas, .far, .fab, .fa-solid, .fa-regular, .fa-brands, i[class*="fa-"], [style*="font-family"], div, div *, section, section *, article, article *, aside, aside *, header, header *, footer, footer *, nav, nav *, details, details *, summary, summary *, table, table *, figure, figure *, fieldset, fieldset *, form, form *)) {
  font-family: ${stack} !important;
}
:where(${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text :is(div, section, article, aside, header, footer, nav, details, table, figure, fieldset, form)),
:where(${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} :is(div, section, article, aside, header, footer, nav, details, table, figure, fieldset, form)) {
  font-family: var(--mainFontFamily, system-ui, -apple-system, sans-serif);
}`);
    }
  }

  // Layer 3：对话字体（专门作用于酒馆引号包裹的 <q> 对白，选择器权重严格高于正文字体，并避开自带 font-family 的状态栏与图标/代码块）
  if (quoteFontStack) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text q:not([style*="font-family"]):not(.mes_text [style*="font-family"] *),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text q:not([style*="font-family"]):not(.mes_text [style*="font-family"] *) :not(:is(pre, code, kbd, samp, .fa, .fas, .far, .fab, .fa-solid, .fa-regular, .fa-brands, i[class*="fa-"], [style*="font-family"])),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} q:not([style*="font-family"]):not(.TH-streaming [style*="font-family"] *),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} q:not([style*="font-family"]):not(.TH-streaming [style*="font-family"] *) :not(:is(pre, code, kbd, samp, .fa, .fas, .far, .fab, .fa-solid, .fa-regular, .fa-brands, i[class*="fa-"], [style*="font-family"])) {
  font-family: ${quoteFontStack} !important;
}`);
  }

  if (vibe.hideAvatars) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) > .mesAvatarWrapper {
  display: none !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) > .mes_block {
  margin-left: 0 !important;
  padding-left: 0 !important;
  padding-top: 0 !important;
  width: 100% !important;
  max-width: 100% !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .ch_name > .flex-container {
  margin-left: 0 !important;
  max-width: 100% !important;
}
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes)::before,
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes)::after {
  display: none !important;
  content: none !important;
}`);
  }

  if (vibe.bookPageFlow) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) > .mes_block,
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: 0 !important;
  border-color: transparent !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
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
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) {
${mesVarLines.join('\n')}
}`);
  }

  if (bodyColor) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text,
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text > :is(p, ul, ol):not([style*="color"]),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text > :is(p, ul, ol) :is(strong, b):not([class]):not([style*="color"]):not(.mes_text [style*="color"] *):not(q *):not(em *):not(i *):not(font[color] *),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST},
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} > :is(p, ul, ol):not([style*="color"]),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} > :is(p, ul, ol) :is(strong, b):not([class]):not([style*="color"]):not(.TH-streaming [style*="color"] *):not(q *):not(em *):not(i *):not(font[color] *) {
  color: ${bodyColor} !important;
}`);
  }

  if (quoteColor) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text q:not([style*="color"]):not(.mes_text [style*="color"] *):not(font[color] *),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text q:not([style*="color"]):not(.mes_text [style*="color"] *):not(font[color] *) :is(em, i, strong, b):not([style*="color"]),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} q:not([style*="color"]):not(.TH-streaming [style*="color"] *):not(font[color] *),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} q:not([style*="color"]):not(.TH-streaming [style*="color"] *):not(font[color] *) :is(em, i, strong, b):not([style*="color"]) {
  color: ${quoteColor} !important;
}`);
  }

  if (emColor) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text :is(em, i):not(q *):not([class*="fa-"]):not(.fa):not(.fas):not(.far):not(.fab):not([style*="color"]):not(.mes_text [style*="color"] *):not(font[color] *),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} :is(em, i):not(q *):not([class*="fa-"]):not(.fa):not(.fas):not(.far):not(.fab):not([style*="color"]):not(.TH-streaming [style*="color"] *):not(font[color] *) {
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
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text q:not([style*="color"]):not([style*="background"]):not(.mes_text [style*="color"] *):not(font[color] *),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} q:not([style*="color"]):not([style*="background"]):not(.TH-streaming [style*="color"] *):not(font[color] *) {
${quoteDecoDecls}
}`);
  }

  if (vibe.quoteBold) {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text q:not([style*="font-weight"]),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} q:not([style*="font-weight"]) {
  font-weight: 700 !important;
}`);
  }

  if (vibe.quoteGlow) {
    const safeGlowColor = sanitizeHexColor(vibe.quoteGlowColor);
    const glowBase = safeGlowColor || 'currentColor';
    const glowShadow = !isLightSurface
      ? `0 0 6px color-mix(in srgb, ${glowBase} 78%, transparent), 0 0 14px color-mix(in srgb, ${glowBase} 44%, transparent)`
      : safeGlowColor
        ? `0 0 6px color-mix(in srgb, ${safeGlowColor} 74%, transparent), 0 0 13px color-mix(in srgb, ${safeGlowColor} 42%, transparent)`
        : `0 0 5px color-mix(in srgb, currentColor 48%, transparent), 0 0 11px color-mix(in srgb, currentColor 24%, transparent)`;
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text q:not([style*="text-shadow"]),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} q:not([style*="text-shadow"]) {
  text-shadow: ${glowShadow} !important;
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
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text :is(em, i):not(q *):not([class*="fa-"]):not(.fa):not(.fas):not(.far):not(.fab):not([style*="color"]):not([style*="background"]):not(.mes_text [style*="color"] *):not(font[color] *),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} :is(em, i):not(q *):not([class*="fa-"]):not(.fa):not(.fas):not(.far):not(.fab):not([style*="color"]):not([style*="background"]):not(.TH-streaming [style*="color"] *):not(font[color] *) {
${emDecoDecls}
}`);
  }

  const emItalic = EM_ITALIC_MODES.includes(vibe.emItalic) ? vibe.emItalic : 'default';
  if (emItalic !== 'default') {
    rules.push(`
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) .mes_text :is(em, i):not(q *):not([class*="fa-"]):not(.fa):not(.fas):not(.far):not(.fab):not([style*="font-style"]):not([style*="color"]):not(.mes_text [style*="color"] *):not(font[color] *),
${CHAT_OVERRIDE_SCOPE} .mes:not(.smallSysMes) ${TH_STREAMING_HOST} :is(em, i):not(q *):not([class*="fa-"]):not(.fa):not(.fas):not(.far):not(.fab):not([style*="font-style"]):not([style*="color"]):not(.TH-streaming [style*="color"] *):not(font[color] *) {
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
  'PICTURE',
  'FIGURE',
  'IFRAME',
  'STYLE',
  'SCRIPT',
  'SVG',
  'CANVAS',
  'VIDEO',
  'AUDIO',
  'BUTTON',
  'INPUT',
  'SELECT',
  'TEXTAREA',
]);

const MEDIA_WIDGET_SELECTOR =
  'img, picture, video, audio, canvas, iframe, button, input, select, textarea, [role="button"], .mes_img, .mes_img_container';

function isMediaOrWidgetNode(node) {
  if (!node || node.nodeType !== 1) return false;
  const tag = String(node.tagName || '').toUpperCase();
  if (BR_INDENT_BLOCK_NEXT_TAGS.has(tag)) return true;
  if (String(node.getAttribute?.('role') || '').toLowerCase() === 'button') return true;
  if (node.classList?.contains?.('mes_img') || node.classList?.contains?.('mes_img_container')) {
    return true;
  }
  return Boolean(typeof node.querySelector === 'function' && node.querySelector(MEDIA_WIDGET_SELECTOR));
}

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
    const textHosts = [];
    const primaryMesText = mesEl.querySelector?.('.mes_text');
    if (primaryMesText) textHosts.push(primaryMesText);
    if (typeof mesEl.querySelectorAll === 'function') {
      for (const streamRoot of mesEl.querySelectorAll('.TH-streaming')) {
        for (const child of streamRoot?.children || []) {
          if (
            String(child?.tagName || '').toUpperCase() === 'DIV' &&
            !child.classList?.contains?.('TH-render') &&
            !textHosts.includes(child)
          ) {
            textHosts.push(child);
          }
        }
      }
    }
    for (const mesText of textHosts) {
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

          const existingSpacer = isBrIndentElement(br.nextSibling) ? br.nextSibling : null;
          let next = existingSpacer ? existingSpacer.nextSibling : br.nextSibling;
          while (next && isPureAsciiBlankText(next)) {
            next = next.nextSibling;
          }
          if (!next) {
            existingSpacer?.remove?.();
            continue;
          }

          // 逐个 <br> 精准判断：仅跳过生图按钮/图片/媒体容器，或紧贴生图块之前的 [图片...] 图注行，
          // 绝不因同一 <p> 尾部带生图按钮而误伤整条 AI 回复的正文软分段缩进！
          let skipThisBreak = false;
          if (next.nodeType === 1) {
            if (isMediaOrWidgetNode(next) || isBrIndentElement(next)) {
              skipThisBreak = true;
            }
          }
          if (!skipThisBreak && shouldSkipIndentForNextText(next.textContent || '')) {
            skipThisBreak = true;
          }
          if (!skipThisBreak) {
            const leadText = String(next.textContent || '').trim();
            if (/^(?:\[图片[^\]]*\]|!\[[^\]]*\])/.test(leadText)) {
              let probe = next.nextSibling;
              let steps = 0;
              while (probe && steps < 4) {
                steps += 1;
                if (probe.nodeType === 1 && isMediaOrWidgetNode(probe)) {
                  skipThisBreak = true;
                  break;
                }
                probe = probe.nextSibling;
              }
            }
          }

          if (skipThisBreak) {
            existingSpacer?.remove?.();
            continue;
          }
          if (existingSpacer) continue;

          const spacer = doc.createElement('span');
          spacer.className = 'stm-br-indent';
          spacer.setAttribute('aria-hidden', 'true');
          br.parentNode.insertBefore(spacer, br.nextSibling);
          inserted += 1;
        }
      }
    }
  }
  return inserted;
}

/**
 * 精准判断某个段落 `<p>` 是否为「纯独立对白段」（整段除了 `<q>` 与空白/换行外，没有任何旁白文字节点）。
 * 解决 CSS `:has(> q:only-child)` 忽略文本节点导致「“小域……”是蒋薇。」等混排句被误判成独立气泡的痛点。
 */
export function isStandaloneQuoteParagraph(p) {
  if (!p) return false;
  const nodes = p.childNodes ? [...p.childNodes] : p.children ? [...p.children] : [];
  if (nodes.length === 0) return false;
  let hasQuote = false;
  for (const node of nodes) {
    if (!node) continue;
    const nodeType = node.nodeType ?? (node.tagName ? 1 : 3);
    if (nodeType === 3) {
      const txt = String(node.nodeValue ?? node.textContent ?? '');
      if (/[^\s\u00A0\u3000]/.test(txt)) return false;
      continue;
    }
    if (nodeType === 1) {
      const tag = String(node.tagName || '').toUpperCase();
      if (tag === 'Q') {
        if (String(node.textContent || '').trim()) hasQuote = true;
        continue;
      }
      if (tag === 'BR' || node.classList?.contains?.('stm-br-indent')) {
        continue;
      }
      return false;
    }
  }
  return hasQuote;
}

function isVisibleCssBackgroundColor(rawBg) {
  const s = String(rawBg || '')
    .replace(/\s+/g, '')
    .toLowerCase();
  if (!s || s === 'transparent' || s === 'none' || s === 'rgba(0,0,0,0)') return false;
  const rgbaMatch = s.match(/^rgba?\([^,]+,[^,]+,[^,]+,([0-9.]+)\)$/);
  if (rgbaMatch) {
    const alpha = parseFloat(rgbaMatch[1]);
    return Number.isFinite(alpha) && alpha > 0.02;
  }
  return true;
}

function hasVisibleCssBorder(cs) {
  if (!cs) return false;
  for (const side of ['Left', 'Top', 'Right', 'Bottom']) {
    const styleVal = String(cs[`border${side}Style`] || '').trim().toLowerCase();
    const widthVal = parseFloat(cs[`border${side}Width`] || '0');
    if (styleVal && styleVal !== 'none' && styleVal !== 'hidden' && Number.isFinite(widthVal) && widthVal >= 0.5) {
      return true;
    }
  }
  return false;
}

/**
 * 判断纯对白段落 `p.stm-q-solo` 在当前主题下是否真正以「独立气泡 / 卡片盒子」样式呈现：
 * - 若主题给 `<q>` 设了非 inline 盒模型（如 inline-block / block / flex）、边框、或带内边距底色气泡，或给 `<p>` 自身加了底色/边框/阴影，返回 true（此时豁免首行缩进避免气泡前空 2 格）；
 * - 若只是普通小说风纯文字着色（`<q>` 为普通 inline 文本，仅改颜色或行内轻下划线），返回 false（让纯对白段与旁白段保持统一首行缩进）。
 */
export function isStandaloneQuoteStyledAsBubble(pEl, win = globalThis.window || globalThis) {
  if (!pEl || typeof win?.getComputedStyle !== 'function') return false;
  const qEl =
    pEl.querySelector?.(':scope > q') ||
    pEl.querySelector?.('q') ||
    (Array.isArray(pEl.childNodes)
      ? pEl.childNodes.find(n => String(n?.tagName || '').toUpperCase() === 'Q')
      : null);
  try {
    if (qEl) {
      const qCs = win.getComputedStyle(qEl);
      if (qCs) {
        const disp = String(qCs.display || 'inline').trim().toLowerCase();
        if (disp && disp !== 'inline' && disp !== 'contents') {
          return true;
        }
        if (hasVisibleCssBorder(qCs)) return true;
        const padLeft = parseFloat(qCs.paddingLeft || '0');
        if (Number.isFinite(padLeft) && padLeft >= 6 && isVisibleCssBackgroundColor(qCs.backgroundColor)) {
          return true;
        }
      }
    }
    const pCs = win.getComputedStyle(pEl);
    if (pCs) {
      if (isVisibleCssBackgroundColor(pCs.backgroundColor)) return true;
      if (hasVisibleCssBorder(pCs)) return true;
      const pBgImg = String(pCs.backgroundImage || '').trim().toLowerCase();
      if (pBgImg && pBgImg !== 'none') return true;
      const pShadow = String(pCs.boxShadow || '').trim().toLowerCase();
      if (pShadow && pShadow !== 'none') return true;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * 判断当前主题的自定义 CSS 是否引用了伴侣的纯对白段选择器 `stm-q-solo`（如角色写美化生成的独立对白气泡流）。
 * 绝大多数常规美化主题不使用该选择器，且未开「首行缩进」时无需扫描或监听 `#chat`，实现流式与状态栏期零开销。
 */
export function doesThemeUseSoloQuoteRules(doc = globalThis.document, ctx = null) {
  const customCss = String(ctx?.powerUserSettings?.custom_css || '');
  if (customCss.includes('stm-q-solo')) return true;
  const styleEl = doc?.getElementById?.('custom-style');
  const liveCss = String(styleEl?.textContent || '');
  if (liveCss.includes('stm-q-solo')) return true;
  return false;
}

export function stripStandaloneQuoteMarks(rootEl) {
  if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
  for (const node of [...rootEl.querySelectorAll('p.stm-q-solo')]) {
    node.classList?.remove?.('stm-q-solo');
  }
  rootEl.classList?.remove?.('stm-has-q-bubbles');
  const chatEl = globalThis.document?.getElementById?.('chat');
  if (chatEl && chatEl !== rootEl) {
    chatEl.classList?.remove?.('stm-has-q-bubbles');
  }
}

export function syncStandaloneQuoteParagraphsInRoot(
  rootEl,
  { active = false, win = globalThis.window || globalThis, skipBubbleProbe = false } = {},
) {
  if (!rootEl) return 0;
  if (!active) {
    stripStandaloneQuoteMarks(rootEl);
    return 0;
  }
  if (typeof rootEl.querySelectorAll !== 'function') return 0;
  const isSingleMes = Boolean(rootEl.classList?.contains?.('mes'));
  const mesList = isSingleMes
    ? [rootEl]
    : [...rootEl.querySelectorAll('.mes:not(.smallSysMes)')];

  let marked = 0;
  let sampleSoloP = null;
  for (const mesEl of mesList) {
    if (!mesEl || mesEl.classList?.contains?.('smallSysMes')) continue;
    const mesText = mesEl.querySelector?.('.mes_text');
    if (!mesText || typeof mesText.querySelectorAll !== 'function') continue;
    for (const p of [...mesText.querySelectorAll('p')]) {
      if (!p || hasSkippedBrIndentAncestor(p, mesText)) continue;
      const solo = isStandaloneQuoteParagraph(p);
      if (solo) {
        if (!p.classList?.contains?.('stm-q-solo')) p.classList?.add?.('stm-q-solo');
        if (!sampleSoloP) sampleSoloP = p;
        marked += 1;
      } else if (p.classList?.contains?.('stm-q-solo')) {
        p.classList?.remove?.('stm-q-solo');
      }
    }
  }

  if (!skipBubbleProbe) {
    const chatHost =
      rootEl.id === 'chat'
        ? rootEl
        : rootEl.closest?.('#chat') || globalThis.document?.getElementById?.('chat') || null;
    if (chatHost?.classList) {
      const probeP = sampleSoloP || chatHost.querySelector?.('.mes:not(.smallSysMes) .mes_text p.stm-q-solo') || null;
      const hasBubbleStyle = probeP ? isStandaloneQuoteStyledAsBubble(probeP, win) : false;
      if (chatHost.classList.contains('stm-has-q-bubbles') !== hasBubbleStyle) {
        chatHost.classList.toggle('stm-has-q-bubbles', hasBubbleStyle);
      }
    }
  }

  return marked;
}

export function createAtmosphere({
  getContext,
  store,
  isHomeCloaked,
  onOpenCatalog = null,
  onOpenContextLimit = null,
  onOpenChatArchive = null,
  loadLocalFont = loadLocalFontFile,
}) {
  const backdropCache = createBackdropCache({ root: globalThis });

  let backdropEl = null;
  let artEl = null;
  let shadeEl = null;
  let pageOverrideStyleEl = null;
  let lastOverrideCtx = null;

  let activeRawUrl = '';
  let activeDisplayUrl = '';
  let imageReqId = 0;

  const fontSlots = {
    body: {
      id: 'body',
      familyName: 'StmReaderCustomFont',
      localSentinel: LOCAL_FONT_SENTINEL,
      localSlot: 'reader',
      styleElId: 'stm-reader-fontface',
      linkElId: 'stm-reader-font-link',
      styleEl: null,
      linkEl: null,
      localObjectUrl: '',
      loadedUrl: '',
      abort: null,
      activeFamilies: [],
    },
    global: {
      id: 'global',
      familyName: 'StmGlobalCustomFont',
      localSentinel: LOCAL_GLOBAL_FONT_SENTINEL,
      localSlot: 'global',
      styleElId: 'stm-global-fontface',
      linkElId: 'stm-global-font-link',
      styleEl: null,
      linkEl: null,
      localObjectUrl: '',
      loadedUrl: '',
      abort: null,
      activeFamilies: [],
    },
    quote: {
      id: 'quote',
      familyName: 'StmQuoteCustomFont',
      localSentinel: LOCAL_QUOTE_FONT_SENTINEL,
      localSlot: 'quote',
      styleElId: 'stm-quote-fontface',
      linkElId: 'stm-quote-font-link',
      styleEl: null,
      linkEl: null,
      localObjectUrl: '',
      loadedUrl: '',
      abort: null,
      activeFamilies: [],
    },
  };
  const builtinFontLinks = new Map();

  let lastRawCustomCss = null;
  let lastAppliedCustomCss = null;
  let brIndentObserver = null;
  let brIndentObservedChat = null;
  let brIndentTimer = null;
  let brIndentFullScanPending = false;
  const brIndentPendingMes = new Set();

  let menuExpanded = false;
  let menuExtraWrap = null;
  let menuToggleBtn = null;
  let menuExtraPanel = null;
  let menuDividerEl = null;
  let catalogOptionItem = null;
  let contextLimitOptionItem = null;
  let boundSelectChatHost = null;
  let bypassingArchiveIntercept = false;

  function isSelectChatTarget(node) {
    let cur = node;
    while (cur && cur.nodeType !== 9) {
      if (cur.id === 'option_select_chat') return true;
      cur = cur.parentNode || null;
    }
    return false;
  }

  const onSelectChatIntercept = event => {
    if (bypassingArchiveIntercept || event?.isTrusted === false) return;
    if (event?.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
    if (!isSelectChatTarget(event?.target)) return;
    const current = store.get();
    if (
      !current.shellEnabled ||
      current.modules?.chatArchive === false ||
      typeof onOpenChatArchive !== 'function'
    ) {
      return;
    }
    const doc = globalThis.document;
    event.preventDefault?.();
    event.stopPropagation?.();
    event.stopImmediatePropagation?.();
    closeNativeOptionsMenu(doc);
    onOpenChatArchive();
  };

  function syncSelectChatArchiveIntercept(doc, active) {
    const targetHost = active
      ? doc?.getElementById?.('options') || (doc?.addEventListener ? doc : null)
      : null;
    if (boundSelectChatHost === targetHost) return;
    if (boundSelectChatHost) {
      boundSelectChatHost.removeEventListener?.('click', onSelectChatIntercept, true);
      boundSelectChatHost.removeEventListener?.('keydown', onSelectChatIntercept, true);
      boundSelectChatHost = null;
    }
    if (targetHost) {
      // 挂在 #options 祖先节点捕获阶段，严格先于酒馆注册在 #option_select_chat 或冒泡阶段的原生监听触发
      targetHost.addEventListener?.('click', onSelectChatIntercept, true);
      targetHost.addEventListener?.('keydown', onSelectChatIntercept, true);
      boundSelectChatHost = targetHost;
    }
  }

  function openNativeChatHistory() {
    const doc = globalThis.document;
    const selectChatEl = doc?.getElementById?.('option_select_chat');
    if (!selectChatEl) return false;
    bypassingArchiveIntercept = true;
    try {
      const jq = globalThis.jQuery || globalThis.$ || null;
      if (typeof jq === 'function') {
        jq(selectChatEl).trigger('click');
      } else if (typeof selectChatEl.click === 'function') {
        selectChatEl.click();
      }
    } finally {
      bypassingArchiveIntercept = false;
    }
    return true;
  }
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
    if (
      doc?.body?.classList &&
      (typeof doc.body.classList.contains !== 'function' || doc.body.classList.contains('stm-backdrop-live'))
    ) {
      doc.body.classList.remove('stm-backdrop-live');
    }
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

  const MAX_MOUNTED_BUILTIN_FONT_LINKS = 2;

  function ensureBuiltinFontStylesheet(doc, choiceId, protectedKeys = null) {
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
      linkEl.referrerPolicy = 'no-referrer';
      linkEl.setAttribute?.('referrerpolicy', 'no-referrer');
      linkEl.href = href;
      linkEl.dataset.stmBuiltinFont = choiceId;
      doc.head.append(linkEl);
    } else if (linkEl.href !== href && linkEl.getAttribute?.('href') !== href) {
      linkEl.referrerPolicy = 'no-referrer';
      linkEl.setAttribute?.('referrerpolicy', 'no-referrer');
      linkEl.href = href;
    }
    // LRU 刷新最近使用顺序并动态封顶常驻云端字体样式表数量：
    // 平时仅保留最近 2 套释放 iOS CoreText 内存；当用户同时为全局 / 正文 / 对话启用 3 套不同云端字体时，自动放宽至当前激活槽位数绝不互相驱逐。
    builtinFontLinks.delete(choiceId);
    builtinFontLinks.set(choiceId, linkEl);
    const maxMounted = Math.max(MAX_MOUNTED_BUILTIN_FONT_LINKS, protectedKeys?.size || 0);
    while (builtinFontLinks.size > maxMounted) {
      let victimKey = '';
      for (const candidate of builtinFontLinks.keys()) {
        if (candidate === choiceId) continue;
        if (protectedKeys?.has?.(candidate)) continue;
        victimKey = candidate;
        break;
      }
      if (!victimKey) break;
      const oldEl = builtinFontLinks.get(victimKey);
      builtinFontLinks.delete(victimKey);
      oldEl?.remove?.();
      doc.getElementById?.(`stm-builtin-font-${victimKey}`)?.remove?.();
    }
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

  function inferFontFormatHint(url) {
    const clean = String(url || '').toLowerCase();
    if (/\.woff2(?:$|[?#])/.test(clean)) return ' format("woff2")';
    if (/\.woff(?:$|[?#])/.test(clean)) return ' format("woff")';
    if (/\.ttf(?:$|[?#])/.test(clean)) return ' format("truetype")';
    if (/\.otf(?:$|[?#])/.test(clean)) return ' format("opentype")';
    return '';
  }

  function revokeSlotLocalFontBlobUrl(slot) {
    if (slot.localObjectUrl) {
      try {
        globalThis.URL?.revokeObjectURL?.(slot.localObjectUrl);
      } catch {
        // ignore
      }
      slot.localObjectUrl = '';
    }
  }

  function clearSlotCustomFontNodes(doc, slot) {
    slot.styleEl?.remove?.();
    slot.styleEl = null;
    doc?.getElementById?.(slot.styleElId)?.remove?.();
    slot.linkEl?.remove?.();
    slot.linkEl = null;
    doc?.getElementById?.(slot.linkElId)?.remove?.();
    revokeSlotLocalFontBlobUrl(slot);
    slot.activeFamilies = [];
  }

  function clearAllCustomFontNodes(doc) {
    for (const slot of Object.values(fontSlots)) {
      slot.abort?.abort?.();
      slot.abort = null;
      slot.loadedUrl = '';
      clearSlotCustomFontNodes(doc, slot);
    }
  }

  function refreshOverrideWithActiveFamilies(doc) {
    if (!doc || !lastOverrideCtx) return;
    const current = store.get();
    const overrideCss = buildPageOverrideCss(current.vibe, {
      ...lastOverrideCtx,
      customFontFamilies: fontSlots.body.activeFamilies,
      globalCustomFontFamilies: fontSlots.global.activeFamilies,
      quoteCustomFontFamilies: fontSlots.quote.activeFamilies,
    });
    syncOverrideStyleSheet(doc, overrideCss);
  }

  function ensureSlotStyleEl(doc, slot) {
    if (!slot.styleEl || !slot.styleEl.isConnected) {
      slot.styleEl = doc.getElementById(slot.styleElId) || doc.createElement('style');
      slot.styleEl.id = slot.styleElId;
      doc.head.append(slot.styleEl);
    }
    return slot.styleEl;
  }

  function mountSlotExternalFontLink(doc, slot, href) {
    slot.styleEl?.remove?.();
    slot.styleEl = null;
    revokeSlotLocalFontBlobUrl(slot);
    if (!slot.linkEl || !slot.linkEl.isConnected) {
      slot.linkEl = doc.getElementById?.(slot.linkElId) || doc.createElement('link');
      slot.linkEl.id = slot.linkElId;
      slot.linkEl.rel = 'stylesheet';
      slot.linkEl.crossOrigin = 'anonymous';
      slot.linkEl.referrerPolicy = 'no-referrer';
      slot.linkEl.setAttribute?.('referrerpolicy', 'no-referrer');
      doc.head.append(slot.linkEl);
    }
    if (slot.linkEl.href !== href && slot.linkEl.getAttribute?.('href') !== href) {
      slot.linkEl.referrerPolicy = 'no-referrer';
      slot.linkEl.setAttribute?.('referrerpolicy', 'no-referrer');
      slot.linkEl.href = href;
    }
  }

  async function syncSingleCustomFontSlot(
    doc,
    slot,
    { allowCustom = false, choice = 'default', rawCustomUrl = '', forceReload = false } = {},
  ) {
    const wantCustom = Boolean(allowCustom && choice === 'custom' && rawCustomUrl);
    if (!wantCustom) {
      slot.abort?.abort?.();
      slot.abort = null;
      if (slot.loadedUrl || slot.activeFamilies.length > 0 || slot.linkEl || slot.styleEl) {
        slot.loadedUrl = '';
        clearSlotCustomFontNodes(doc, slot);
      }
      return { ok: true, kind: BUILTIN_FONT_STYLESHEETS[choice] ? 'builtin' : 'none' };
    }

    const rawRef = String(rawCustomUrl || '').trim();
    if (!rawRef) return { ok: false, reason: 'invalid_url', message: '字体链接格式无效' };

    // 1) 本机系统已装字体名（system-font://<字体名>）
    if (rawRef.startsWith(SYSTEM_FONT_PREFIX)) {
      const sysName = sanitizeSystemFontName(rawRef.slice(SYSTEM_FONT_PREFIX.length));
      if (!sysName) {
        return { ok: false, reason: 'invalid_url', message: '请输入有效的本机字体名称' };
      }
      slot.abort?.abort?.();
      slot.abort = null;
      clearSlotCustomFontNodes(doc, slot);
      slot.loadedUrl = rawRef;
      slot.activeFamilies = [sysName];
      refreshOverrideWithActiveFamilies(doc);
      return { ok: true, kind: 'system', name: sysName };
    }

    // 2) 导入的本地字体文件（local-font://reader|global|quote 或 local-font://saved/<id> -> IndexedDB Blob ObjectURL）
    const isSavedLocalRef = rawRef.startsWith(LOCAL_SAVED_FONT_PREFIX);
    if (rawRef === slot.localSentinel || isSavedLocalRef) {
      if (!forceReload && slot.loadedUrl === rawRef && slot.styleEl?.isConnected && slot.styleEl.textContent) {
        return { ok: true, kind: 'local_cached' };
      }
      slot.abort?.abort?.();
      slot.abort = null;
      slot.loadedUrl = rawRef;
      const localStoreSlot = isSavedLocalRef
        ? `saved:${rawRef.slice(LOCAL_SAVED_FONT_PREFIX.length)}`
        : slot.localSlot;
      const rec = await loadLocalFont(localStoreSlot);
      if (slot.loadedUrl !== rawRef) {
        return { ok: false, reason: 'aborted', message: '' };
      }
      if (!rec?.blob) {
        slot.loadedUrl = '';
        clearSlotCustomFontNodes(doc, slot);
        return {
          ok: false,
          reason: 'local_missing',
          message: '未找到本机缓存的本地字体文件，请重新点击「导入本地字体」选择文件',
        };
      }
      slot.linkEl?.remove?.();
      slot.linkEl = null;
      slot.activeFamilies = [];
      revokeSlotLocalFontBlobUrl(slot);
      const createObjUrl = globalThis.URL?.createObjectURL;
      if (typeof createObjUrl !== 'function') {
        slot.loadedUrl = '';
        return { ok: false, reason: 'unsupported', message: '当前环境不支持本地字体文件加载' };
      }
      slot.localObjectUrl = createObjUrl(rec.blob);
      const styleNode = ensureSlotStyleEl(doc, slot);
      const fmt = inferFontFormatHint(rec.name || '');
      const safeBlobUrl = slot.localObjectUrl.replace(/["\\]/g, '\\$&');
      styleNode.textContent = `@font-face{font-family:"${slot.familyName}";src:url("${safeBlobUrl}")${fmt};font-display:swap;}`;
      refreshOverrideWithActiveFamilies(doc);
      return { ok: true, kind: 'local', name: rec.name || '' };
    }

    // 3) 远程字体链接（支持 ZeoSeven / Google Fonts CSS 与 .woff2/.ttf/.otf 直链）
    const url = resolveAssetHref(rawRef);
    if (!url) return { ok: false, reason: 'invalid_url', message: '字体链接格式无效' };
    const alreadyMounted =
      url === slot.loadedUrl &&
      ((slot.linkEl?.isConnected && slot.activeFamilies.length > 0) ||
        (slot.styleEl?.isConnected && Boolean(slot.styleEl.textContent)));
    if (!forceReload && alreadyMounted) {
      return { ok: true, kind: 'cached' };
    }
    slot.loadedUrl = url;

    slot.abort?.abort?.();
    slot.abort = typeof globalThis.AbortController === 'function' ? new globalThis.AbortController() : null;

    const mountDirectFontFace = (fontHref, nameHint = '') => {
      slot.linkEl?.remove?.();
      slot.linkEl = null;
      slot.activeFamilies = [];
      const styleNode = ensureSlotStyleEl(doc, slot);
      const safe = fontHref.replace(/["\\]/g, '\\$&');
      const fmt = inferFontFormatHint(nameHint || fontHref);
      styleNode.textContent = `@font-face{font-family:"${slot.familyName}";src:url("${safe}")${fmt};font-display:swap;}`;
      refreshOverrideWithActiveFamilies(doc);
      return { ok: true, kind: 'font_file' };
    };

    const isExplicitFontBinary = /\.(?:woff2?|ttf|otf|eot)(?:$|[?#])/i.test(url);
    if (isExplicitFontBinary) {
      try {
        const binRes = await globalThis.fetch(url, {
          signal: slot.abort?.signal,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        if (slot.loadedUrl !== url) return { ok: false, reason: 'aborted', message: '' };
        if (binRes?.status === 204 || !binRes?.ok) {
          slot.loadedUrl = '';
          clearSlotCustomFontNodes(doc, slot);
          return {
            ok: false,
            reason: 'http_error',
            message: `字体文件访问失败（HTTP ${binRes?.status || 0}），请确认直链有效或改用本地导入`,
          };
        }
        const blob = typeof binRes.blob === 'function' ? await binRes.blob() : null;
        if (slot.loadedUrl !== url) return { ok: false, reason: 'aborted', message: '' };
        if (blob && typeof globalThis.URL?.createObjectURL === 'function') {
          revokeSlotLocalFontBlobUrl(slot);
          slot.localObjectUrl = globalThis.URL.createObjectURL(blob);
          return mountDirectFontFace(slot.localObjectUrl, url);
        }
      } catch (err) {
        if (err?.name === 'AbortError') return { ok: false, reason: 'aborted', message: '' };
        // 若远端未开 CORS，降级直接由浏览器 @font-face 尝试加载
      }
      return mountDirectFontFace(url, url);
    }

    const fetchAndAnalyzeCss = async (targetUrl, depth = 0) => {
      // 必须声明 referrerPolicy: 'no-referrer'：ZeoSeven 等国内字体 CDN 会对 http://127.0.0.1 / 局域网 IP 的 Referer 静默返回 HTTP 204 空响应！
      const res = await globalThis.fetch(targetUrl, {
        signal: slot.abort?.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (res?.status === 204) {
        return {
          ok: false,
          reason: 'http_204',
          message: '字体源返回了空内容（HTTP 204，常见于防盗链限制），可尝试更换链接或改用本地字体导入',
        };
      }
      if (!res?.ok) {
        return {
          ok: false,
          reason: 'http_error',
          message: `字体链接访问失败（HTTP ${res?.status || 0}），请确认链接可直接访问`,
        };
      }
      const ctype = String(res.headers?.get?.('content-type') || '').toLowerCase();
      if (
        ctype.includes('font/') ||
        ctype.includes('application/font') ||
        ctype.includes('application/x-font') ||
        ctype.includes('application/octet-stream')
      ) {
        return { ok: true, kind: 'font_file', directUrl: res.url || targetUrl };
      }

      const rawText = await res.text();
      if (slot.loadedUrl !== url) {
        return { ok: false, reason: 'aborted', message: '' };
      }
      if (
        ctype.includes('text/html') ||
        /^\s*(?:<!doctype\s+html|<html\b)/i.test(rawText)
      ) {
        return {
          ok: false,
          reason: 'html_page',
          message: '该链接返回的是网页而非字体文件或 CSS，请粘贴 .css / .woff2 / .ttf 直链',
        };
      }

      const finalUrl = res.url || targetUrl;
      const families = extractCustomFontFamilies(rawText);
      const parsed = rewriteCustomFontCss(rawText, finalUrl, slot.familyName);
      if (families.length > 0 && parsed.faceCount > 0) {
        return {
          ok: true,
          kind: 'external_css',
          href: finalUrl,
          families,
          cssText: parsed.cssText,
        };
      }
      if (parsed.faceCount > 0) {
        return { ok: true, kind: 'inline_css', cssText: parsed.cssText };
      }
      if (depth < 1 && parsed.importedUrls.length > 0) {
        for (const subUrl of parsed.importedUrls.slice(0, 3)) {
          const subRes = await fetchAndAnalyzeCss(subUrl, depth + 1);
          if (subRes.ok) return subRes;
        }
      }
      return {
        ok: false,
        reason: 'no_font_face',
        message: '该 CSS 中未找到有效的 @font-face 字体定义，请确认链接是否正确',
      };
    };

    try {
      const result = await fetchAndAnalyzeCss(url, 0);
      if (slot.loadedUrl !== url) {
        return { ok: false, reason: 'aborted', message: '' };
      }
      if (!result.ok) {
        slot.loadedUrl = '';
        clearSlotCustomFontNodes(doc, slot);
        return result;
      }
      if (result.kind === 'font_file') {
        return mountDirectFontFace(result.directUrl || url, url);
      }
      if (result.kind === 'external_css') {
        // 以外链 <link referrerpolicy="no-referrer"> 挂载：
        // 1) CSS 本体不带本地 IP Referer 避免 204；
        // 2) 分片 .woff2 自动以该 CSS 自身域名作 Referer，彻底绕开 127.0.0.1 / 局域网 IP 防盗链 204；
        // 3) 避免把几百 KB 的 CSS 文本塞进内联 <style> 拖慢页面，同时享受浏览器原生 HTTP 缓存。
        mountSlotExternalFontLink(doc, slot, result.href);
        slot.activeFamilies = result.families;
        refreshOverrideWithActiveFamilies(doc);
        return { ok: true, kind: 'css', families: result.families };
      }
      slot.linkEl?.remove?.();
      slot.linkEl = null;
      slot.activeFamilies = [];
      const styleNode = ensureSlotStyleEl(doc, slot);
      styleNode.textContent = result.cssText;
      refreshOverrideWithActiveFamilies(doc);
      return { ok: true, kind: 'css' };
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { ok: false, reason: 'aborted', message: '' };
      }
      slot.loadedUrl = '';
      clearSlotCustomFontNodes(doc, slot);
      return {
        ok: false,
        reason: 'network_or_cors',
        message: '字体链接拉取失败（可能跨域受限或网络不通），建议改用 ZeoSeven result.css 或导入本地字体文件',
      };
    }
  }

  async function syncCustomFontFace(
    doc,
    readerActive,
    vibe,
    {
      allowBodyCustom = readerActive,
      allowGlobalCustom = readerActive,
      allowQuoteCustom = readerActive,
      forceReloadSlot = '',
    } = {},
  ) {
    if (readerActive) {
      const activeBuiltinChoices = new Set();
      for (const ch of [vibe?.fontChoice, vibe?.globalFontChoice, vibe?.quoteFontChoice]) {
        if (ch && BUILTIN_FONT_STYLESHEETS[ch]) {
          activeBuiltinChoices.add(ch);
        }
      }
      for (const ch of activeBuiltinChoices) {
        ensureBuiltinFontStylesheet(doc, ch, activeBuiltinChoices);
      }
    }

    const [bodyRes, globalRes, quoteRes] = await Promise.all([
      syncSingleCustomFontSlot(doc, fontSlots.body, {
        allowCustom: allowBodyCustom,
        choice: vibe?.fontChoice || 'default',
        rawCustomUrl: vibe?.customFontUrl || '',
        forceReload: forceReloadSlot === 'body' || forceReloadSlot === 'all',
      }),
      syncSingleCustomFontSlot(doc, fontSlots.global, {
        allowCustom: allowGlobalCustom && vibe?.globalFontChoice !== 'follow_body',
        choice: vibe?.globalFontChoice === 'follow_body' ? 'default' : vibe?.globalFontChoice || 'default',
        rawCustomUrl: vibe?.globalCustomFontUrl || '',
        forceReload: forceReloadSlot === 'global' || forceReloadSlot === 'all',
      }),
      syncSingleCustomFontSlot(doc, fontSlots.quote, {
        allowCustom: allowQuoteCustom,
        choice: vibe?.quoteFontChoice || 'default',
        rawCustomUrl: vibe?.quoteCustomFontUrl || '',
        forceReload: forceReloadSlot === 'quote' || forceReloadSlot === 'all',
      }),
    ]);

    if (forceReloadSlot === 'global') return globalRes;
    if (forceReloadSlot === 'quote') return quoteRes;
    return bodyRes;
  }

  let bubbleProbeThemeSig = '';
  let bubbleProbeCachedValue = false;

  function computeThemeStyleSignature(doc) {
    const ctx = getContext?.();
    const themeName = String(ctx?.powerUserSettings?.theme || '');
    const customLen = String(ctx?.powerUserSettings?.custom_css || '').length;
    const liveLen = String(doc?.getElementById?.('custom-style')?.textContent || '').length;
    return `${themeName}|${customLen}|${liveLen}`;
  }

  function syncBubbleClassCached(chatEl, doc, { forceReprobe = false } = {}) {
    if (!chatEl?.classList) return;
    const sig = computeThemeStyleSignature(doc);
    if (!forceReprobe && bubbleProbeThemeSig === sig) {
      if (chatEl.classList.contains('stm-has-q-bubbles') !== bubbleProbeCachedValue) {
        chatEl.classList.toggle('stm-has-q-bubbles', bubbleProbeCachedValue);
      }
      return;
    }
    const probeP = chatEl.querySelector?.('.mes:not(.smallSysMes) .mes_text p.stm-q-solo') || null;
    if (!probeP) {
      if (chatEl.classList.contains('stm-has-q-bubbles')) {
        chatEl.classList.remove('stm-has-q-bubbles');
      }
      return;
    }
    bubbleProbeThemeSig = sig;
    bubbleProbeCachedValue = isStandaloneQuoteStyledAsBubble(probeP, globalThis.window || globalThis);
    if (chatEl.classList.contains('stm-has-q-bubbles') !== bubbleProbeCachedValue) {
      chatEl.classList.toggle('stm-has-q-bubbles', bubbleProbeCachedValue);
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
      const inChatReaderNow = Boolean(
        cur?.shellEnabled && cur?.modules?.reader && !isHomeCloaked?.(),
      );
      const indentActiveNow = Boolean(inChatReaderNow && cur?.vibe?.paragraphIndent === 'indent');
      const themeUsesSoloQuote = inChatReaderNow && doesThemeUseSoloQuoteRules(doc, getContext?.());
      if (!indentActiveNow && !themeUsesSoloQuote) {
        disconnectBrIndentObserver();
        return;
      }
      const chatEl = doc?.getElementById?.('chat');
      if (!chatEl) return;
      if (brIndentFullScanPending) {
        brIndentFullScanPending = false;
        brIndentPendingMes.clear();
        syncStandaloneQuoteParagraphsInRoot(chatEl, { active: true, skipBubbleProbe: true });
        if (indentActiveNow) {
          syncSoftBreakIndentsInRoot(chatEl, { active: true, doc });
          syncBubbleClassCached(chatEl, doc);
        }
        return;
      }
      const targets = [...brIndentPendingMes];
      brIndentPendingMes.clear();
      for (const mesEl of targets) {
        if (mesEl?.isConnected) {
          syncStandaloneQuoteParagraphsInRoot(mesEl, { active: true, skipBubbleProbe: true });
          if (indentActiveNow) {
            syncSoftBreakIndentsInRoot(mesEl, { active: true, doc });
          }
        }
      }
      if (indentActiveNow && targets.length > 0) {
        syncBubbleClassCached(chatEl, doc);
      }
    }, 120);
  }

  function syncBrIndentLifecycle(doc, { readerActive = false, indentActive = false } = {}) {
    const chatEl = doc?.getElementById?.('chat');
    const themeUsesSoloQuote = Boolean(readerActive && doesThemeUseSoloQuoteRules(doc, getContext?.()));
    const needScan = Boolean(readerActive && (indentActive || themeUsesSoloQuote));

    if (!needScan) {
      disconnectBrIndentObserver();
      bubbleProbeThemeSig = '';
      bubbleProbeCachedValue = false;
      if (chatEl) {
        if (chatEl.querySelector?.('.stm-br-indent')) {
          stripSoftBreakIndents(chatEl);
        }
        if (chatEl.classList?.contains?.('stm-has-q-bubbles') || chatEl.querySelector?.('p.stm-q-solo')) {
          stripStandaloneQuoteMarks(chatEl);
        }
      }
      return;
    }
    if (!chatEl) return;
    syncStandaloneQuoteParagraphsInRoot(chatEl, { active: true, skipBubbleProbe: true });
    if (indentActive) {
      syncSoftBreakIndentsInRoot(chatEl, { active: true, doc });
      syncBubbleClassCached(chatEl, doc, { forceReprobe: true });
    } else {
      if (chatEl.querySelector?.('.stm-br-indent')) {
        stripSoftBreakIndents(chatEl);
      }
      if (chatEl.classList?.contains?.('stm-has-q-bubbles')) {
        chatEl.classList.remove('stm-has-q-bubbles');
      }
    }

    if (typeof globalThis.MutationObserver !== 'function') return;
    if (brIndentObserver && brIndentObservedChat === chatEl) return;

    disconnectBrIndentObserver();
    brIndentObservedChat = chatEl;
    // 严格仅观测 #chat 直接子楼层增删（零 subtree:true！），彻底杜绝 AI 流式吐字与角色卡动态状态栏频繁触发回调及强制回流；
    // 单楼内容渲染完成 / 编辑 / 翻页由宿主事件 notifyMessageRendered 精准按需补扫。
    brIndentObserver = new globalThis.MutationObserver(records => {
      let hasNewMes = false;
      for (const rec of records) {
        if (rec.type !== 'childList') continue;
        for (const node of rec.addedNodes || []) {
          if (node?.nodeType === 1 && node.classList?.contains?.('mes')) {
            brIndentPendingMes.add(node);
            hasNewMes = true;
          }
        }
      }
      if (hasNewMes) {
        scheduleBrIndentFlush(doc);
      }
    });
    brIndentObserver.observe(chatEl, { childList: true, subtree: false });
  }

  function notifyMessageRendered(mesId = null) {
    const doc = globalThis.document;
    if (!doc) return;
    const cur = store.get();
    const inChatReaderNow = Boolean(
      cur?.shellEnabled && cur?.modules?.reader && !isHomeCloaked?.(),
    );
    if (!inChatReaderNow) return;
    const indentActiveNow = cur?.vibe?.paragraphIndent === 'indent';
    const themeUsesSoloQuote = doesThemeUseSoloQuoteRules(doc, getContext?.());
    if (!indentActiveNow && !themeUsesSoloQuote) return;

    const chatEl = doc.getElementById?.('chat');
    if (!chatEl) return;
    if (mesId !== null && mesId !== undefined && String(mesId).trim() !== '') {
      const targetMes = chatEl.querySelector?.(`.mes[mesid="${String(mesId).trim()}"]`);
      if (targetMes) {
        brIndentPendingMes.add(targetMes);
        scheduleBrIndentFlush(doc);
        return;
      }
    }
    const lastMes = chatEl.querySelector?.('.mes.last_mes');
    if (lastMes) {
      brIndentPendingMes.add(lastMes);
    } else {
      brIndentFullScanPending = true;
    }
    scheduleBrIndentFlush(doc);
  }

  function syncCustomStyleColorSchemeLock(doc, mode = 'auto', { shellEnabled = true } = {}) {
    const styleEl = doc?.getElementById?.('custom-style') || null;
    if (!styleEl) return;
    const ctx = getContext?.();
    const pu = ctx?.powerUserSettings;
    const hasHostSource = Boolean(pu && typeof pu.custom_css === 'string');
    const currentText = String(styleEl.textContent || '');
    let rawCss = '';
    if (hasHostSource) {
      rawCss = pu.custom_css_enabled === false ? '' : pu.custom_css;
    } else if (lastAppliedCustomCss !== null && currentText === lastAppliedCustomCss) {
      rawCss = lastRawCustomCss ?? currentText;
    } else {
      rawCss = currentText;
    }
    lastRawCustomCss = rawCss;

    const effectiveMode = shellEnabled && (mode === 'light' || mode === 'dark') ? mode : 'auto';
    if (effectiveMode === 'auto') {
      if (styleEl.dataset?.stmSchemeLocked) {
        if (styleEl.textContent !== rawCss) {
          styleEl.textContent = rawCss;
        }
        delete styleEl.dataset.stmSchemeLocked;
      }
      lastAppliedCustomCss = null;
      return;
    }

    const rewritten = rewriteColorSchemeMediaQueries(rawCss, effectiveMode);
    if (rewritten !== rawCss) {
      if (styleEl.textContent !== rewritten) {
        styleEl.textContent = rewritten;
      }
      if (styleEl.dataset) styleEl.dataset.stmSchemeLocked = effectiveMode;
      lastAppliedCustomCss = rewritten;
    } else {
      if (styleEl.dataset?.stmSchemeLocked) {
        if (styleEl.textContent !== rawCss) {
          styleEl.textContent = rawCss;
        }
        delete styleEl.dataset.stmSchemeLocked;
      }
      lastAppliedCustomCss = null;
    }
  }

  function applyBackdropAndTypography() {
    const doc = globalThis.document;
    if (!doc) return;

    const current = store.get();
    const rawSchemeLock = current.appearanceStudio?.colorSchemeLock;
    const colorSchemeLock =
      current.shellEnabled && (rawSchemeLock === 'light' || rawSchemeLock === 'dark')
        ? rawSchemeLock
        : 'auto';
    // 先于主题亮度采样执行日夜锁定，确保随后 detectLightInkTheme / 伴侣面板自适应立即读到锁定后的真实配色
    syncCustomStyleColorSchemeLock(doc, colorSchemeLock, {
      shellEnabled: Boolean(current.shellEnabled),
    });

    const readerActive = Boolean(current.shellEnabled && current.modules.reader);
    const vibe = current.vibe;
    const ctx = getContext?.();
    const meta = getCurrentEntityMeta(ctx);
    const inChat = Boolean(meta.active && !isHomeCloaked?.());

    const useReaderJustify = Boolean(
      readerActive && inChat && (vibe.textAlign || 'justify') === 'justify',
    );
    const bodyCl = doc.body?.classList;
    if (bodyCl) {
      if (typeof bodyCl.contains !== 'function' || bodyCl.contains('stm-reader-justify') !== useReaderJustify) {
        bodyCl.toggle('stm-reader-justify', useReaderJustify);
      }
      if (typeof bodyCl.contains !== 'function' || bodyCl.contains('stm-native-hint-simplified')) {
        bodyCl.remove('stm-native-hint-simplified');
      }
    }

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
          if (
            doc.body?.classList &&
            (typeof doc.body.classList.contains !== 'function' || !doc.body.classList.contains('stm-backdrop-live'))
          ) {
            doc.body.classList.add('stm-backdrop-live');
          }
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
    // 对已选定的内置分片云端字体（全局/正文/对话）在伴侣就绪时提前挂载 <link>，
    // 浏览器仅在界面/正文出现对应汉字时按片拉取（约 7~41KB/片），进聊天第 0 帧即就绪不迟滞
    const allowBodyCustom = Boolean(
      inChatReaderActive || (readerActive && vibe.globalFontChoice === 'follow_body'),
    );
    void syncCustomFontFace(doc, readerActive, vibe, {
      allowBodyCustom,
      allowGlobalCustom: readerActive,
      allowQuoteCustom: inChatReaderActive,
    });
    const isNotionTheme = current.shellEnabled ? detectNotionTheme(doc) : false;
    const isLightTheme = inChatReaderActive ? detectLightInkTheme(doc) : false;
    const isLightSurface =
      isLightTheme || Boolean(backdropLive && Number(vibe.backdropBrightness) >= 68);
    lastOverrideCtx = {
      readerActive: inChatReaderActive,
      globalFontActive: readerActive,
      backdropLive,
      isNotionTheme,
      isLightSurface,
      colorSchemeLock,
    };
    const overrideCss = buildPageOverrideCss(vibe, {
      ...lastOverrideCtx,
      customFontFamilies: fontSlots.body.activeFamilies,
      globalCustomFontFamilies: fontSlots.global.activeFamilies,
      quoteCustomFontFamilies: fontSlots.quote.activeFamilies,
    });
    syncOverrideStyleSheet(doc, overrideCss);
    syncBrIndentLifecycle(doc, {
      readerActive: inChatReaderActive,
      indentActive: Boolean(inChatReaderActive && vibe.paragraphIndent === 'indent'),
    });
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
          node !== contextLimitOptionItem &&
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

  function removeContextLimitOptionItem(doc = globalThis.document) {
    if (contextLimitOptionItem) {
      movedMenuNodes.delete(contextLimitOptionItem);
    }
    contextLimitOptionItem?.remove?.();
    contextLimitOptionItem = null;
    doc?.getElementById?.('stm-option-context-limit')?.remove?.();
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
        closeNativeOptionsMenu(doc);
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

  function ensureContextLimitOptionItem(doc, container, shellEnabled) {
    if (!shellEnabled || typeof onOpenContextLimit !== 'function' || !container) {
      removeContextLimitOptionItem(doc);
      return null;
    }
    if (!contextLimitOptionItem || !isNodeAttached(contextLimitOptionItem)) {
      doc.getElementById?.('stm-option-context-limit')?.remove?.();
      contextLimitOptionItem = doc.createElement('a');
      contextLimitOptionItem.id = 'stm-option-context-limit';
      contextLimitOptionItem.className = 'interactable stm-option-context-limit-item';
      contextLimitOptionItem.tabIndex = 0;
      contextLimitOptionItem.setAttribute('role', 'button');
      const iconEl = doc.createElement('i');
      iconEl.className = 'fa-lg fa-solid fa-eye-slash';
      iconEl.setAttribute('aria-hidden', 'true');
      const labelSpan = doc.createElement('span');
      labelSpan.textContent = '限制发给 AI 楼层';
      contextLimitOptionItem.append(iconEl, labelSpan);
      const triggerOpen = event => {
        event.preventDefault();
        event.stopPropagation();
        closeNativeOptionsMenu(doc);
        onOpenContextLimit();
      };
      contextLimitOptionItem.addEventListener('click', triggerOpen);
      contextLimitOptionItem.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          triggerOpen(event);
        }
      });
    }
    return contextLimitOptionItem;
  }

  function syncContextLimitOptionItem(doc, container, shellEnabled) {
    const item = ensureContextLimitOptionItem(doc, container, shellEnabled);
    if (!item) return;
    if (menuExtraPanel && item.parentNode === menuExtraPanel) {
      return;
    }

    const anchorEl =
      (catalogOptionItem && catalogOptionItem.parentNode === container && !menuExtraPanel?.contains?.(catalogOptionItem)
        ? catalogOptionItem
        : null) || doc.getElementById?.('option_select_chat');

    if (anchorEl && anchorEl.parentNode === container && !menuExtraPanel?.contains?.(anchorEl)) {
      const nextSib = anchorEl.nextSibling || null;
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
        n =>
          n !== menuExtraWrap &&
          n !== menuDividerEl &&
          n !== catalogOptionItem &&
          n !== contextLimitOptionItem,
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

    const hasItemsAboveGen =
      chatNodes.length > 0 ||
      (container.children ? [...container.children] : []).some(
        n =>
          n &&
          !genNodes.includes(n) &&
          n !== menuDividerEl &&
          !n.classList?.contains?.('stm-options-hr-hidden'),
      );

    if (genNodes.length > 0 && hasItemsAboveGen) {
      if (!menuDividerEl) {
        menuDividerEl = doc.createElement('hr');
        menuDividerEl.className = 'stm-options-divider';
      }
    } else if (menuDividerEl) {
      menuDividerEl.remove();
      menuDividerEl = null;
    }

    // 1) 会话类主项置顶排齐（其余外露项与「更多原生工具」居中）
    const chatSet = new Set(chatNodes);
    const tailSet = new Set([...(menuDividerEl ? [menuDividerEl] : []), ...genNodes]);
    const middleAnchor =
      (container.children ? [...container.children] : []).find(
        n => !chatSet.has(n) && !tailSet.has(n),
      ) || null;

    let nextRef = middleAnchor;
    for (let i = chatNodes.length - 1; i >= 0; i -= 1) {
      const target = chatNodes[i];
      if (!target) continue;
      if (typeof container.insertBefore === 'function') {
        container.insertBefore(target, nextRef);
      } else {
        container.append(target);
      }
      nextRef = target;
    }

    // 2) 因左下角菜单向上弹出，将高频「续写 / 重新生成」稳稳锚定在最底端（离手指/鼠标最近）
    const desiredTail = [...(menuDividerEl ? [menuDividerEl] : []), ...genNodes];
    for (const target of desiredTail) {
      if (!target) continue;
      if (typeof container.appendChild === 'function') {
        container.appendChild(target);
      } else {
        container.append(target);
      }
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

    const cfl = current.contextFloorLimit || {};
    const hasEnabledCflOverride = Boolean(
      cfl.chatOverrides &&
        typeof cfl.chatOverrides === 'object' &&
        Object.values(cfl.chatOverrides).some(ov => Boolean(ov?.enabled)),
    );
    const showContextLimitOption = Boolean(
      current.shellEnabled && (cfl.enabled || hasEnabledCflOverride),
    );

    if (!tidyActive) {
      restoreOptionsMenu();
      syncCatalogOptionItem(doc, container, Boolean(current.shellEnabled));
      syncContextLimitOptionItem(doc, container, showContextLimitOption);
      return;
    }

    if (!container) return;

    // 1. 先记录初始顺序，避免折叠抽走节点后再快照漏项
    if (!originalOptionOrder && container.children) {
      originalOptionOrder = [...container.children].filter(
        n =>
          n !== menuExtraWrap &&
          n !== menuDividerEl &&
          n !== catalogOptionItem &&
          n !== contextLimitOptionItem,
      );
    }

    // 1.5 确保「楼层目录」（及已开启时的「限制发给 AI 楼层」）先就位，使其同样支持在「三横菜单」列表中按需收纳/外露
    const catalogNode = ensureCatalogOptionItem(doc, container, Boolean(current.shellEnabled));
    if (catalogNode && !catalogNode.parentNode) {
      container.appendChild(catalogNode);
    }
    const ctxLimitNode = ensureContextLimitOptionItem(doc, container, showContextLimitOption);
    if (ctxLimitNode && !ctxLimitNode.parentNode) {
      container.appendChild(ctxLimitNode);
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
              item !== contextLimitOptionItem &&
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

    // 3. 主操作区排序与人话命名优化（会话操作 -> 更多原生工具 -> 横线 -> 续写/重新生成置底贴近 ☰ 按钮）
    if (current.tidy?.optimizeOptionsMenu !== false) {
      if (menuExtraWrap?.parentNode === container && container.lastElementChild !== menuExtraWrap) {
        container.appendChild(menuExtraWrap);
      }
      applyOptionsMenuOptimize(doc, container);
    } else {
      restoreOptionsMenuNamesAndOrder(doc);
    }

    syncCatalogOptionItem(doc, container, Boolean(current.shellEnabled));
    syncContextLimitOptionItem(doc, container, showContextLimitOption);
    syncSelectChatArchiveIntercept(
      doc,
      Boolean(
        current.shellEnabled &&
          current.modules?.chatArchive !== false &&
          typeof onOpenChatArchive === 'function',
      ),
    );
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
    disconnectBrIndentObserver();
    stripSoftBreakIndents(globalThis.document?.getElementById?.('chat'));
    stripStandaloneQuoteMarks(globalThis.document?.getElementById?.('chat'));
    clearAllCustomFontNodes(globalThis.document);
    clearBuiltinFontStylesheets(globalThis.document);
    pageOverrideStyleEl?.remove();
    pageOverrideStyleEl = null;
    lastOverrideCtx = null;
    syncCustomStyleColorSchemeLock(globalThis.document, 'auto', { shellEnabled: false });
    lastRawCustomCss = null;
    lastAppliedCustomCss = null;

    restoreOptionsMenu();
    syncSelectChatArchiveIntercept(globalThis.document, false);
    removeCatalogOptionItem(globalThis.document);
    removeContextLimitOptionItem(globalThis.document);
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

  async function applyCustomFontNow(slotId = 'body') {
    const doc = globalThis.document;
    if (!doc) return { ok: false, reason: 'no_doc', message: '当前环境不可用' };
    const current = store.get();
    const readerActive = Boolean(current.shellEnabled && current.modules.reader);
    const targetSlot = slotId === 'global' || slotId === 'quote' ? slotId : 'body';
    return syncCustomFontFace(doc, readerActive, current.vibe, {
      allowBodyCustom: readerActive,
      allowGlobalCustom: readerActive,
      allowQuoteCustom: readerActive,
      forceReloadSlot: targetSlot,
    });
  }

  return {
    refresh,
    notifyMessageRendered,
    applyCustomFontNow,
    invalidateCurrentEntityBackdrop,
    openNativeChatHistory,
    destroy,
  };
}
