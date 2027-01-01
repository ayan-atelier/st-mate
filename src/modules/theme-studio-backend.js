/**
 * SillyTavern 伴侣 (st-mate) · 美化管理后台引擎、装前冲突体检器与角色写美化适配器
 *
 * 核心职责：
 * 1. 读取酒馆全部已保存美化主题完整 JSON（/api/settings/get + 当前实时 powerUserSettings 合并），提供配色提取、导入、导出、原子改名与安全删除；
 * 2. 零 Token 本地静态「装前 / 切前冲突体检器」：结合当前运行环境（伴侣顶栏/原版顶栏、TT/移动端、书架首页、已装扩展）用大白话识别顶栏接管、遮挡陷阱、全局 !important 扫射、TT 虚拟化不兼容、重特效发烫、外链依赖与半成品提示；
 * 3. 「让角色帮忙写美化」独立副通道适配器：读取当前或指定角色卡设定与头像主色调，注入伴侣防冲突护栏，输出 100% 合规 rgba 配色 + 轻量装饰 CSS，支持零风险实时预览与无损一键还原。
 */

import {
  applySmartThemeVarsImmediate,
  isMoonNoteThemeName,
  unregisterSessionImportedTheme,
} from '../core/companion-kit.js?v=1.0.98';
import { detectPlatform, parseCssColorRgba } from '../core/env.js?v=1.0.8';
import { saveExportBlob } from '../core/file-saver.js?v=1.1.40';
import { normalizeAppearanceStudio } from '../core/schema.js?v=1.1.55';
import {
  normalizeAssistantMessages,
  removeJsonTrailingCommas,
  stripThinkingBlocks,
} from './assistant-core.js?v=1.1.44';
import { importThemeObjectToHost } from './smart-importer.js?v=1.0.58';
import {
  buildAppearanceEntityKey,
  getHostThemeState,
  removeCachedHostThemeName,
  selectHostThemeByName,
  setBoundThemeForEntity,
  syncCachedHostThemeCatalog,
} from './theme-binding.js?v=1.1.58';

export const THEME_COLOR_KEYS = Object.freeze([
  'main_text_color',
  'italics_text_color',
  'underline_text_color',
  'quote_text_color',
  'blur_tint_color',
  'chat_tint_color',
  'user_mes_blur_tint_color',
  'bot_mes_blur_tint_color',
  'shadow_color',
  'border_color',
]);

export const DEFAULT_THEME_COLORS_DARK = Object.freeze({
  main_text_color: 'rgba(232, 228, 222, 1)',
  italics_text_color: 'rgba(182, 174, 165, 1)',
  underline_text_color: 'rgba(196, 176, 148, 1)',
  quote_text_color: 'rgba(224, 194, 148, 1)',
  blur_tint_color: 'rgba(22, 23, 27, 0.88)',
  chat_tint_color: 'rgba(18, 19, 23, 0.86)',
  user_mes_blur_tint_color: 'rgba(38, 41, 50, 0.68)',
  bot_mes_blur_tint_color: 'rgba(28, 30, 36, 0.72)',
  shadow_color: 'rgba(0, 0, 0, 0.45)',
  border_color: 'rgba(255, 255, 255, 0.12)',
});

export const DEFAULT_THEME_COLORS_LIGHT = Object.freeze({
  main_text_color: 'rgba(46, 42, 38, 1)',
  italics_text_color: 'rgba(116, 108, 98, 1)',
  underline_text_color: 'rgba(164, 96, 82, 1)',
  quote_text_color: 'rgba(124, 82, 62, 1)',
  blur_tint_color: 'rgba(244, 240, 232, 0.94)',
  chat_tint_color: 'rgba(250, 247, 241, 0.94)',
  user_mes_blur_tint_color: 'rgba(238, 231, 220, 0.86)',
  bot_mes_blur_tint_color: 'rgba(255, 253, 249, 0.88)',
  shadow_color: 'rgba(42, 36, 28, 0.14)',
  border_color: 'rgba(64, 56, 46, 0.18)',
});

export const CHARACTER_THEME_QUICK_PROMPTS = Object.freeze([
  '按你的气质和喜好，自由挑一套最像你的风格',
  '想要温暖一点的浅色系，带点纸感或手账味',
  '想要你的风格，但是深色杂志风主题',
  '想要甜一点、轻松可爱的风格',
]);

export const THEME_TONE_PREFERENCES = Object.freeze([
  { id: 'auto', label: '随角色' },
  { id: 'light', label: '浅色' },
  { id: 'dark', label: '深色' },
]);

export const DEFAULT_THEME_LAYOUT_ID = 'auto';

export const THEME_LAYOUT_TEMPLATES = Object.freeze([
  {
    id: 'auto',
    label: '随角色',
    shortDesc: '交给角色按世界观自由混搭（纸纹 / 双线框 / 气泡 / 手账 / 杂志等，仅内置居中防拉满护栏）',
    readingWidthPx: 820,
    aiHint:
      '系统仅保留了隐形电脑端居中护栏，完全开放视觉设计权给你！请打破千篇一律的“深色半透圆角卡片”，从纸纹底面（方格/点阵/宣纸）、古籍双细线框（outline-offset）、杂志锐利直角、手账虚线缝边+荧光笔对白、手绘硬偏移阴影（box-shadow: 3px 3px 0）、拍立得白边头像、独立对白气泡（p.stm-q-solo > q）与居中分隔符中，挑最贴合你世界观与用户心情的一派大胆发挥！',
  },
  {
    id: 'dialogue_bubbles',
    label: '独立气泡',
    shortDesc: '旁白无框落底 + 纯对白独立圆角气泡 + 混排句行内轻胶囊',
    readingWidthPx: 820,
    aiHint:
      '系统骨架已铺好旁白无框落底与 p.stm-q-solo > q 独立对白气泡；请重点调校整体配色氛围、对白气泡色温、角色名气质与输入框点缀。',
  },
  {
    id: 'ink_xuan',
    label: '水墨古风',
    shortDesc: '古籍双细线内框 + 宣纸/墨韵留白 + 居中 ◇ 分隔与印章感角色名',
    readingWidthPx: 800,
    aiHint:
      '系统骨架已铺好古籍双细线内框（outline-offset）与居中 ◇ 分隔；请搭配温润宣纸浅色或深墨山水深色，善用朱砂/黛青/松烟点缀，保持清雅留白。',
  },
  {
    id: 'magazine_folio',
    label: '杂志报刊',
    shortDesc: '锐利 0px 直角刊物框 + 报刊顶线与高对比社论留白',
    readingWidthPx: 820,
    aiHint:
      '系统骨架已铺好锐利直角 0px 刊物框与社论标头；请追求高对比、克制干净的印刷质感（黑白、灰银、纸白墨黑或深炭暖白都很出彩），不要加回大圆角。',
  },
  {
    id: 'journal_grid',
    label: '奶油手账',
    shortDesc: '纯 CSS 方格纸纹 + 虚线缝边 + 拍立得白边头像 + 荧光笔对白',
    readingWidthPx: 820,
    aiHint:
      '系统骨架已铺好方格手账纸底纹、虚线缝边、拍立得头像与荧光笔对白；请挑选温暖柔和或清新可爱的低饱和撞色（奶油红、淡雾蓝、抹茶、焦糖等）。',
  },
  {
    id: 'comic_window',
    label: '手绘漫画',
    shortDesc: '利落边框 + 硬边偏移阴影 (3px 3px 0) + 胶囊标签活泼质感',
    readingWidthPx: 820,
    aiHint:
      '系统骨架已铺好利落边框与硬偏移阴影；请选用明快有辨识度的主题色与高可读底色，营造轻松俏皮的手绘/复古桌面窗口感。',
  },
  {
    id: 'minimal_book',
    label: '极简书页',
    shortDesc: '无框双色静读 + 780px 书籍黄金版心 + 极轻细线分隔',
    readingWidthPx: 780,
    aiHint:
      '系统骨架已铺好 780px 书籍黄金阅读宽与极简无框双色排版；请极度克制，只用 2 种主色打磨高舒适度长文阅读体验。',
  },
]);

const LAYOUT_SKELETON_RE =
  /\/\*\s*===\s*STM_LAYOUT_SKELETON_START:([a-z0-9_]+)\s*===\s*\*\/[\s\S]*?\/\*\s*===\s*STM_LAYOUT_SKELETON_END\s*===\s*\*\//i;

function rgbaWithAlpha(rawColor, alpha, fallbackRgba) {
  const p = parseCssColorRgba(rawColor) || parseCssColorRgba(fallbackRgba) || { r: 180, g: 160, b: 130, a: 1 };
  const a = Math.round(Math.min(1, Math.max(0, Number(alpha))) * 100) / 100;
  return `rgba(${Math.round(p.r)}, ${Math.round(p.g)}, ${Math.round(p.b)}, ${a})`;
}

function mixRgbaColors(rawA, rawB, weightB = 0.2, finalAlpha = 0.72) {
  const a = parseCssColorRgba(rawA) || { r: 22, g: 24, b: 28, a: 1 };
  const b = parseCssColorRgba(rawB) || { r: 196, g: 164, b: 124, a: 1 };
  const w = Math.min(1, Math.max(0, Number(weightB)));
  const r = Math.round(a.r * (1 - w) + b.r * w);
  const g = Math.round(a.g * (1 - w) + b.g * w);
  const bl = Math.round(a.b * (1 - w) + b.b * w);
  const al = Math.round(Math.min(1, Math.max(0, Number(finalAlpha))) * 100) / 100;
  return `rgba(${r}, ${g}, ${bl}, ${al})`;
}

export function getThemeLayoutTemplate(layoutId) {
  return (
    THEME_LAYOUT_TEMPLATES.find(t => t.id === layoutId) ||
    THEME_LAYOUT_TEMPLATES[0]
  );
}

/**
 * 基于当前草稿配色与所选风格流派生成纯 CSS 骨架（零外链、深浅自适应、电脑端恒定居中且豁免书架首页）。
 */
export function buildLayoutSkeletonCss(layoutId, themeObj = {}) {
  const tpl = getThemeLayoutTemplate(layoutId);
  const swatch = extractThemeColorSwatches(themeObj);
  const isLight = swatch.tone === 'light';

  const chatBg = themeObj.chat_tint_color || (isLight ? 'rgba(250, 247, 241, 0.94)' : 'rgba(18, 19, 23, 0.88)');
  const botBg = themeObj.bot_mes_blur_tint_color || chatBg;
  const userBg = themeObj.user_mes_blur_tint_color || botBg;
  const mainInk = themeObj.main_text_color || (isLight ? 'rgba(46, 42, 38, 1)' : 'rgba(232, 228, 222, 1)');
  const accentSrc = themeObj.underline_text_color || themeObj.quote_text_color || 'rgba(196, 176, 148, 1)';
  const quoteSrc = themeObj.quote_text_color || accentSrc;
  const borderSrc = themeObj.border_color || accentSrc;
  const shadowSrc = themeObj.shadow_color || (isLight ? 'rgba(40, 34, 28, 0.16)' : 'rgba(0, 0, 0, 0.45)');

  const widthPx = tpl.readingWidthPx || 820;
  const innerRim = isLight ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 255, 255, 0.05)';
  const softShadow = rgbaWithAlpha(shadowSrc, isLight ? 0.12 : 0.34, shadowSrc);
  const hairline = rgbaWithAlpha(borderSrc, isLight ? 0.24 : 0.18, borderSrc);
  const strongLine = rgbaWithAlpha(isLight ? mainInk : borderSrc, isLight ? 0.42 : 0.34, borderSrc);
  const accentLine = rgbaWithAlpha(accentSrc, isLight ? 0.62 : 0.54, accentSrc);
  const inputBg = mixRgbaColors(chatBg, botBg, 0.35, isLight ? 0.94 : 0.88);
  const inputBorder = rgbaWithAlpha(borderSrc, isLight ? 0.3 : 0.24, borderSrc);

  const quoteBubbleBg = isLight
    ? mixRgbaColors(chatBg, accentSrc, 0.12, 0.94)
    : mixRgbaColors(chatBg, accentSrc, 0.18, 0.64);
  const quoteBubbleBorder = rgbaWithAlpha(quoteSrc, isLight ? 0.34 : 0.3, accentSrc);
  const quoteInlineBg = rgbaWithAlpha(accentSrc, isLight ? 0.14 : 0.16, accentSrc);
  const quoteInlineBorder = rgbaWithAlpha(quoteSrc, isLight ? 0.24 : 0.22, accentSrc);

  const userCardBg = isLight
    ? mixRgbaColors(userBg, accentSrc, 0.12, 0.9)
    : mixRgbaColors(userBg, accentSrc, 0.14, 0.68);
  const userCardBorder = rgbaWithAlpha(accentSrc, isLight ? 0.32 : 0.26, borderSrc);
  const charCardBg = isLight
    ? mixRgbaColors(botBg, chatBg, 0.22, 0.94)
    : mixRgbaColors(botBg, chatBg, 0.2, 0.76);
  const charCardBorder = rgbaWithAlpha(borderSrc, isLight ? 0.28 : 0.2, borderSrc);

  // 隐形通用护栏：电脑端居中防拉满 + 书架全宽豁免 + 输入框防畸形角标 + 气泡内零缩进
  const universalGuard = `
/* 电脑端居中舒适阅读版心（保留 100% 全屏壁纸与书架首页舒展铺开） */
@media screen and (min-width: 769px) {
  #chat:not(.jd-bookshelf-home) .mes {
    width: min(${widthPx}px, calc(100% - 48px));
    max-width: ${widthPx}px;
    margin-left: auto;
    margin-right: auto;
    box-sizing: border-box;
  }
  body:not(.stm-home-cloak) #form_sheld {
    width: min(${widthPx}px, calc(100% - 48px));
    max-width: ${widthPx}px;
    margin-left: auto;
    margin-right: auto;
  }
}

#chat:not(.jd-bookshelf-home) .mes_text {
  line-height: 1.78;
}

#chat:not(.jd-bookshelf-home) .mes_text q,
#chat:not(.jd-bookshelf-home) .mes_text p.stm-q-solo {
  text-indent: 0;
}

#send_textarea {
  resize: none;
  line-height: 1.55;
}

#leftSendForm,
#rightSendForm {
  align-items: center;
}`.trim();

  // 随角色自由发挥：只留隐形居中与对齐护栏，不强加默认圆角盒子，把视觉舞台全交还给角色 CSS
  if (tpl.id === 'auto') {
    return `/* === STM_LAYOUT_SKELETON_START:auto === */\n${universalGuard}\n/* === STM_LAYOUT_SKELETON_END === */`;
  }

  let variantCss = '';
  if (tpl.id === 'dialogue_bubbles') {
    variantCss = `
/* 风格：独立气泡流（旁白无框落底 + 纯对白独立气泡） */
#chat:not(.jd-bookshelf-home) .mes {
  margin-top: 8px;
  margin-bottom: 10px;
  padding: 14px 16px;
  border-radius: 12px;
  background: transparent;
  border: none;
  border-bottom: 1px solid ${hairline};
  box-shadow: none;
}

#chat:not(.jd-bookshelf-home) .mes[is_user="true"] {
  background: ${userCardBg};
  border: 1px solid ${userCardBorder};
  box-shadow: 0 3px 14px ${softShadow};
  margin-top: 12px;
  margin-bottom: 12px;
}

#chat:not(.jd-bookshelf-home) .avatar img {
  border-radius: 10px;
  border: 1px solid ${hairline};
}

#chat:not(.jd-bookshelf-home) .mes_text p {
  margin: 0.72em 0;
}

#chat:not(.jd-bookshelf-home) .mes_text q {
  padding: 2px 7px;
  margin: 0 2px;
  border-radius: 7px;
  background: ${quoteInlineBg};
  border: 1px solid ${quoteInlineBorder};
  color: var(--SmartThemeQuoteColor);
  text-indent: 0;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
  quotes: none;
}

#chat:not(.jd-bookshelf-home) .mes_text p.stm-q-solo {
  text-indent: 0;
  margin: 11px 0;
}

#chat:not(.jd-bookshelf-home) .mes_text p.stm-q-solo > q {
  display: inline-block;
  max-width: 100%;
  box-sizing: border-box;
  padding: 8px 14px;
  margin: 2px 0;
  border-radius: 11px;
  background: ${quoteBubbleBg};
  border: 1px solid ${quoteBubbleBorder};
  box-shadow: 0 3px 12px ${softShadow}, inset 0 1px 0 ${innerRim};
  color: var(--SmartThemeQuoteColor);
  text-indent: 0;
  line-height: 1.66;
  quotes: none;
}

#send_form {
  background-color: ${inputBg};
  border: 1px solid ${inputBorder};
  border-radius: 14px;
  box-shadow: 0 4px 18px ${softShadow};
  margin-bottom: 6px;
}`.trim();
  } else if (tpl.id === 'ink_xuan') {
    const sealInk = rgbaWithAlpha(accentSrc, isLight ? 0.88 : 0.9, accentSrc);
    const innerRule = rgbaWithAlpha(borderSrc, isLight ? 0.34 : 0.24, borderSrc);
    variantCss = `
/* 风格：水墨古风 / 宣纸折子（古籍双细线框 + 居中 ◇ 分隔） */
#chat:not(.jd-bookshelf-home) .mes {
  position: relative;
  margin-top: 14px;
  margin-bottom: 18px;
  padding: 18px 22px 24px;
  border-radius: 2px;
  background: ${charCardBg};
  border: 1px solid ${strongLine};
  outline: 1px solid ${innerRule};
  outline-offset: -5px;
  box-shadow: 0 4px 16px ${softShadow};
}

#chat:not(.jd-bookshelf-home) .mes::after {
  content: "— ◇ —";
  position: absolute;
  left: 50%;
  bottom: 4px;
  transform: translateX(-50%);
  font-size: 10px;
  letter-spacing: 0.35em;
  color: ${accentLine};
  opacity: 0.72;
  pointer-events: none;
}

#chat:not(.jd-bookshelf-home) .mes[is_user="true"] {
  background: ${userCardBg};
  border-color: ${accentLine};
}

#chat:not(.jd-bookshelf-home) .avatar img {
  border-radius: 2px;
  padding: 2px;
  background: ${chatBg};
  border: 1px solid ${strongLine};
}

#chat:not(.jd-bookshelf-home) .ch_name {
  display: inline-block;
  padding: 1px 8px;
  border-left: 2.5px solid ${sealInk};
  letter-spacing: 0.14em;
  font-weight: 600;
}

#chat:not(.jd-bookshelf-home) .mes_text {
  line-height: 1.88;
  letter-spacing: 0.03em;
}

#chat:not(.jd-bookshelf-home) .mes_text p.stm-q-solo > q {
  display: inline-block;
  padding: 5px 12px;
  border-left: 2px solid ${sealInk};
  background: ${quoteInlineBg};
  color: var(--SmartThemeQuoteColor);
  text-indent: 0;
  quotes: none;
}

#send_form {
  background-color: ${inputBg};
  border: 1px solid ${strongLine};
  outline: 1px solid ${innerRule};
  outline-offset: -3px;
  border-radius: 2px;
  margin-bottom: 6px;
}`.trim();
  } else if (tpl.id === 'magazine_folio') {
    variantCss = `
/* 风格：杂志报刊 / Folio 社论风（锐利直角 0px + 刊物细框） */
#chat:not(.jd-bookshelf-home) .mes {
  margin-top: 12px;
  margin-bottom: 12px;
  padding: 16px 20px;
  border-radius: 0;
  background: ${charCardBg};
  border: 1px solid ${hairline};
  border-top: 2px solid ${strongLine};
  box-shadow: none;
}

#chat:not(.jd-bookshelf-home) .mes[is_user="true"] {
  background: ${userCardBg};
  border-top-color: ${accentLine};
}

#chat:not(.jd-bookshelf-home) .avatar img {
  border-radius: 0;
  border: 1px solid ${strongLine};
}

#chat:not(.jd-bookshelf-home) .ch_name {
  text-transform: uppercase;
  letter-spacing: 0.14em;
  font-size: 0.9em;
  font-weight: 700;
  padding-bottom: 3px;
  border-bottom: 1px solid ${hairline};
}

#chat:not(.jd-bookshelf-home) .mes_text p {
  margin: 0.72em 0;
}

#chat:not(.jd-bookshelf-home) .mes_text p.stm-q-solo > q {
  display: inline-block;
  padding: 6px 14px;
  border-left: 3px solid ${accentLine};
  background: ${quoteInlineBg};
  border-radius: 0;
  color: var(--SmartThemeQuoteColor);
  text-indent: 0;
  quotes: none;
}

#send_form {
  background-color: ${inputBg};
  border: 1px solid ${strongLine};
  border-radius: 0;
  box-shadow: none;
  margin-bottom: 6px;
}`.trim();
  } else if (tpl.id === 'journal_grid') {
    const gridLine = rgbaWithAlpha(isLight ? mainInk : borderSrc, isLight ? 0.06 : 0.07, borderSrc);
    const hlColor = rgbaWithAlpha(accentSrc, isLight ? 0.28 : 0.24, accentSrc);
    const polaroidBg = isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(242, 238, 232, 0.92)';
    variantCss = `
/* 风格：奶油手账 / 方格拼贴（纯 CSS 网格纸纹 + 虚线缝边 + 拍立得头像 + 荧光笔对白） */
#chat:not(.jd-bookshelf-home) {
  background-image:
    linear-gradient(${gridLine} 1px, transparent 1px),
    linear-gradient(90deg, ${gridLine} 1px, transparent 1px);
  background-size: 24px 24px;
}

#chat:not(.jd-bookshelf-home) .mes {
  margin-top: 12px;
  margin-bottom: 14px;
  padding: 15px 18px;
  border-radius: 14px;
  background: ${charCardBg};
  border: 1.5px dashed ${userCardBorder};
  box-shadow: 0 3px 12px ${softShadow};
}

#chat:not(.jd-bookshelf-home) .mes[is_user="true"] {
  background: ${userCardBg};
  border-style: dashed;
  border-color: ${accentLine};
}

#chat:not(.jd-bookshelf-home) .avatar img {
  border-radius: 4px;
  padding: 3px 3px 8px;
  background: ${polaroidBg};
  border: 1px solid ${hairline};
  box-shadow: 0 3px 8px ${softShadow};
}

#chat:not(.jd-bookshelf-home) .mes_text q {
  padding: 1px 4px;
  border-radius: 4px;
  background: linear-gradient(transparent 54%, ${hlColor} 54%);
  color: var(--SmartThemeQuoteColor);
  text-indent: 0;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
  quotes: none;
}

#chat:not(.jd-bookshelf-home) .mes_text p.stm-q-solo > q {
  display: inline-block;
  padding: 7px 14px;
  border-radius: 12px;
  background: ${quoteBubbleBg};
  border: 1px dashed ${quoteBubbleBorder};
  color: var(--SmartThemeQuoteColor);
  text-indent: 0;
  quotes: none;
}

#send_form {
  background-color: ${inputBg};
  border: 1.5px dashed ${inputBorder};
  border-radius: 16px;
  box-shadow: 0 3px 12px ${softShadow};
  margin-bottom: 6px;
}`.trim();
  } else if (tpl.id === 'comic_window') {
    const hardBorder = rgbaWithAlpha(isLight ? mainInk : accentSrc, isLight ? 0.72 : 0.62, borderSrc);
    const hardShadow = rgbaWithAlpha(isLight ? mainInk : shadowSrc, isLight ? 0.24 : 0.58, shadowSrc);
    variantCss = `
/* 风格：手绘漫画 / 复古窗口（利落细框 + 硬边偏移阴影 3px 3px 0） */
#chat:not(.jd-bookshelf-home) .mes {
  margin-top: 12px;
  margin-bottom: 14px;
  padding: 14px 18px;
  border-radius: 10px;
  background: ${charCardBg};
  border: 1.5px solid ${hardBorder};
  box-shadow: 3px 3px 0 ${hardShadow};
}

#chat:not(.jd-bookshelf-home) .mes[is_user="true"] {
  background: ${userCardBg};
  border-color: ${accentLine};
  box-shadow: 3px 3px 0 ${rgbaWithAlpha(accentSrc, 0.32, hardShadow)};
}

#chat:not(.jd-bookshelf-home) .avatar img {
  border-radius: 8px;
  border: 1.5px solid ${hardBorder};
  box-shadow: 2px 2px 0 ${hardShadow};
}

#chat:not(.jd-bookshelf-home) .ch_name {
  display: inline-block;
  padding: 1px 9px;
  border-radius: 999px;
  border: 1.5px solid ${hardBorder};
  background: ${quoteInlineBg};
  font-weight: 700;
  font-size: 0.9em;
}

#chat:not(.jd-bookshelf-home) .mes_text p.stm-q-solo > q {
  display: inline-block;
  padding: 7px 13px;
  border-radius: 10px;
  background: ${quoteBubbleBg};
  border: 1.5px solid ${hardBorder};
  box-shadow: 2px 2px 0 ${hardShadow};
  color: var(--SmartThemeQuoteColor);
  text-indent: 0;
  quotes: none;
}

#send_form {
  background-color: ${inputBg};
  border: 1.5px solid ${hardBorder};
  border-radius: 10px;
  box-shadow: 3px 3px 0 ${hardShadow};
  margin-bottom: 8px;
}`.trim();
  } else if (tpl.id === 'minimal_book') {
    variantCss = `
/* 风格：极简书页 / 双色静读 */
#chat:not(.jd-bookshelf-home) .mes {
  margin-top: 6px;
  margin-bottom: 6px;
  padding: 16px 18px;
  border-radius: 4px;
  background: transparent;
  border: none;
  border-bottom: 1px solid ${hairline};
  box-shadow: none;
}

#chat:not(.jd-bookshelf-home) .mes[is_user="true"] {
  background: ${rgbaWithAlpha(userBg, isLight ? 0.5 : 0.34, userBg)};
  border-radius: 8px;
  border-bottom-color: transparent;
}

#chat:not(.jd-bookshelf-home) .avatar img {
  border-radius: 50%;
  border: 1px solid ${hairline};
}

#chat:not(.jd-bookshelf-home) .mes_text {
  line-height: 1.84;
}

#chat:not(.jd-bookshelf-home) .mes_text p {
  margin: 0.78em 0;
}

#send_form {
  background-color: ${inputBg};
  border: 1px solid ${inputBorder};
  border-radius: 10px;
  box-shadow: none;
  margin-bottom: 6px;
}`.trim();
  }

  const combined = [variantCss, universalGuard].filter(Boolean).join('\n\n');
  return `/* === STM_LAYOUT_SKELETON_START:${tpl.id} === */\n${combined}\n/* === STM_LAYOUT_SKELETON_END === */`;
}

export function stripLayoutSkeletonCss(rawCss = '') {
  return String(rawCss || '').replace(LAYOUT_SKELETON_RE, '').trim();
}

/**
 * 为角色生成的草稿美化套用或瞬间切换版式骨架（保留 AI 配色与补充装饰 CSS，0ms 切换无需重问模型）。
 */
export function applyLayoutTemplateToTheme(themeObj, layoutId = DEFAULT_THEME_LAYOUT_ID) {
  if (!themeObj || typeof themeObj !== 'object') return themeObj;
  const tpl = getThemeLayoutTemplate(layoutId);
  const aiFlavorCss = stripLayoutSkeletonCss(themeObj.custom_css || '');
  const skeletonCss = buildLayoutSkeletonCss(tpl.id, themeObj);
  // 骨架放在 AI 装饰之后或借助高特异度 #chat:not(.jd-bookshelf-home) 居中护栏：
  // 放骨架在前让 AI 细节可温和微调，同时桌面版心规则保持高特异度绝不被 margin: 10px 8px 冲歪
  const mergedCss = aiFlavorCss ? `${skeletonCss}\n\n${aiFlavorCss}` : skeletonCss;
  return {
    ...themeObj,
    chat_width: 100,
    custom_css: mergedCss,
  };
}

function resolveEndpointHref(apiPath, doc = globalThis.document) {
  const clean = String(apiPath || '').replace(/^\/+/, '');
  const candidates = [doc?.baseURI, globalThis.location?.href];
  for (const base of candidates) {
    if (typeof base === 'string' && /^(?:https?|tauri|capacitor|app):\/\//i.test(base)) {
      try {
        return new URL(clean, base).href;
      } catch {
        // continue
      }
    }
  }
  return `/${clean}`;
}

export function cleanThemeFileName(rawName, fallback = '未命名美化') {
  const clean = String(rawName || '')
    .trim()
    .replace(/\.json$/i, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, 110)
    .trim();
  return clean || fallback;
}

/**
 * 将任意 CSS 颜色（#hex / rgb / rgba）规范化为 SillyTavern 原生 `applyThemeColor` 严格要求的 `rgba(r, g, b, a)` 字符串，
 * 彻底防止原生 `main_text_color.split('(')[1]` 解析崩溃。
 */
export function normalizeColorToRgba(rawColor, fallback = 'rgba(232, 228, 222, 1)') {
  const parsed = parseCssColorRgba(rawColor);
  if (!parsed) {
    return fallback;
  }
  const r = Math.min(255, Math.max(0, Math.round(parsed.r)));
  const g = Math.min(255, Math.max(0, Math.round(parsed.g)));
  const b = Math.min(255, Math.max(0, Math.round(parsed.b)));
  const aRaw = Number.isFinite(parsed.a) ? Math.min(1, Math.max(0, parsed.a)) : 1;
  const a = Math.round(aRaw * 100) / 100;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/**
 * 计算主题色调深浅（dark / light / unknown）与 4~5 枚迷你色板预览点。
 */
export function extractThemeColorSwatches(themeObj) {
  if (!themeObj || typeof themeObj !== 'object') {
    return { tone: 'unknown', toneLabel: '未加载', swatches: [] };
  }

  const keys = [
    { key: 'chat_tint_color', label: '聊天底色' },
    { key: 'bot_mes_blur_tint_color', label: '角色气泡' },
    { key: 'main_text_color', label: '正文色' },
    { key: 'quote_text_color', label: '对白色' },
    { key: 'italics_text_color', label: '斜体色' },
  ];

  const swatches = [];
  for (const item of keys) {
    const val = String(themeObj[item.key] || '').trim();
    const parsed = parseCssColorRgba(val);
    if (!parsed) continue;
    swatches.push({
      key: item.key,
      label: item.label,
      color: normalizeColorToRgba(val),
      rgba: parsed,
    });
  }

  const bgCandidate =
    parseCssColorRgba(themeObj.chat_tint_color) ||
    parseCssColorRgba(themeObj.blur_tint_color) ||
    parseCssColorRgba(themeObj.bot_mes_blur_tint_color);
  const textCandidate = parseCssColorRgba(themeObj.main_text_color);

  let tone = 'unknown';
  if (bgCandidate && bgCandidate.a >= 0.25) {
    const lum = (0.299 * bgCandidate.r + 0.587 * bgCandidate.g + 0.114 * bgCandidate.b) / 255;
    tone = lum >= 0.55 ? 'light' : 'dark';
  } else if (textCandidate) {
    const textLum = (0.299 * textCandidate.r + 0.587 * textCandidate.g + 0.114 * textCandidate.b) / 255;
    tone = textLum < 0.45 ? 'light' : 'dark';
  }

  return {
    tone,
    toneLabel: tone === 'light' ? '浅色系' : tone === 'dark' ? '深色系' : '混合色调',
    swatches: swatches.slice(0, 5),
  };
}

/**
 * 校验并解析本地导入的主题 JSON 文本，拒绝误传角色卡/预设/世界书文件并给出清晰提示。
 */
export function parseThemeJsonFileText(rawText, fileName = '') {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { ok: false, error: '文件内容为空，请重新选择美化主题 .json 文件' };
  }
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return { ok: false, error: 'JSON 语法格式损坏，无法解析这份文件' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '这份文件不是标准的酒馆美化主题对象' };
  }

  // 友好识别误传的其他酒馆文件类型
  if (Array.isArray(parsed.prompts) || Array.isArray(parsed.prompt_order)) {
    return { ok: false, error: '这看起来是一份「对话预设」文件，请前往「预设馆」导入' };
  }
  if (parsed.spec === 'chara_card_v2' || parsed.spec === 'chara_card_v3' || 'first_mes' in parsed) {
    return { ok: false, error: '这看起来是一张「角色卡」文件，请从书架或角色卡库导入' };
  }
  if (parsed.entries && typeof parsed.entries === 'object' && !('custom_css' in parsed)) {
    return { ok: false, error: '这看起来是一本「世界书」文件，请前往「世界书」导入' };
  }
  if (parsed.type === 'script' && typeof parsed.content === 'string') {
    return { ok: false, error: '这是「酒馆助手脚本」文件，请先导入到酒馆助手，再在主题卡片里点击链条绑定联动' };
  }
  if (typeof parsed.scriptName === 'string' && ('findRegex' in parsed || 'replaceString' in parsed)) {
    return { ok: false, error: '这是一条「正则脚本」，请先导入到酒馆正则，再在主题卡片里点击链条绑定联动' };
  }

  const looksLikeTheme =
    ('main_text_color' in parsed && 'blur_tint_color' in parsed) ||
    ('chat_tint_color' in parsed && 'user_mes_blur_tint_color' in parsed) ||
    (typeof parsed.custom_css === 'string' &&
      ('blur_strength' in parsed ||
        'main_text_color' in parsed ||
        'quote_text_color' in parsed ||
        'fast_ui_mode' in parsed ||
        'name' in parsed));

  if (!looksLikeTheme) {
    return { ok: false, error: '未检测到酒馆美化主题的配色或样式字段，请确认选择的是正确的主题 .json' };
  }

  const fallbackName = cleanThemeFileName(fileName, '导入美化');
  const name = cleanThemeFileName(parsed.name || fallbackName, fallbackName);
  const normalized = {
    ...parsed,
    name,
    custom_css: typeof parsed.custom_css === 'string' ? parsed.custom_css : '',
  };
  for (const key of THEME_COLOR_KEYS) {
    if (typeof normalized[key] === 'string' && normalized[key].trim()) {
      normalized[key] = normalizeColorToRgba(normalized[key], DEFAULT_THEME_COLORS_DARK[key]);
    }
  }

  return { ok: true, theme: normalized };
}

/**
 * 从当前宿主 powerUserSettings 构造当前实时主题对象快照。
 */
export function buildActiveThemeSnapshotFromContext({ getContext, doc = globalThis.document } = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const pu = ctx?.powerUserSettings;
  const hostState = getHostThemeState({ getContext, doc });
  const name = String(hostState.activeTheme || pu?.theme || '').trim();
  if (!name) return null;

  const customStyleEl = doc?.getElementById?.('custom-style');
  const customCss =
    typeof pu?.custom_css === 'string'
      ? pu.custom_css
      : typeof customStyleEl?.textContent === 'string'
        ? customStyleEl.textContent
        : '';

  const snapshot = { name, custom_css: customCss };
  if (pu && typeof pu === 'object') {
    const keys = [
      ...THEME_COLOR_KEYS,
      'blur_strength',
      'shadow_width',
      'font_scale',
      'fast_ui_mode',
      'waifuMode',
      'avatar_style',
      'chat_display',
      'toastr_position',
      'noShadows',
      'chat_width',
      'timer_enabled',
      'timestamps_enabled',
      'timestamp_model_icon',
      'mesIDDisplay_enabled',
      'hideChatAvatars_enabled',
      'message_token_count_enabled',
      'expand_message_actions',
      'enableZenSliders',
      'enableLabMode',
      'hotswap_enabled',
      'bogus_folders',
      'zoomed_avatar_magnification',
      'reduced_motion',
      'compact_input_area',
      'show_swipe_num_all_messages',
      'click_to_edit',
      'media_display',
    ];
    for (const k of keys) {
      if (pu[k] !== undefined) snapshot[k] = pu[k];
    }
  }
  return snapshot;
}

/**
 * 拉取酒馆全部已保存主题完整数据（服务端 /api/settings/get + 本地 #themes 下拉 + 当前实时主题）。
 */
export async function fetchHostThemeCatalog({
  getContext,
  fetchImpl = globalThis.fetch,
  doc = globalThis.document,
} = {}) {
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const hostState = getHostThemeState({ getContext, doc });
  const themesByName = new Map();
  let fetchedFromServer = false;

  if (typeof fetchImpl === 'function') {
    try {
      const headers = {
        'Content-Type': 'application/json',
        ...(typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : {}),
      };
      const res = await fetchImpl(resolveEndpointHref('api/settings/get', doc), {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      if (res?.ok) {
        const data = await res.json();
        const rawThemes = Array.isArray(data?.themes) ? data.themes : [];
        for (const item of rawThemes) {
          if (!item || typeof item !== 'object') continue;
          const tName = String(item.name || '').trim();
          if (!tName) continue;
          themesByName.set(tName, {
            ...item,
            name: tName,
            custom_css: typeof item.custom_css === 'string' ? item.custom_css : '',
          });
        }
        fetchedFromServer = true;
      }
    } catch {
      // fallback to live DOM & powerUserSettings
    }
  }

  // 合并当前生效主题实时快照（防止刚改完尚未刷新或服务端未返回最新态）
  const activeSnap = buildActiveThemeSnapshotFromContext({ getContext, doc });
  if (activeSnap?.name) {
    const existing = themesByName.get(activeSnap.name);
    themesByName.set(activeSnap.name, existing ? { ...existing, ...activeSnap } : activeSnap);
  }

  const orderedNames = [];
  const seen = new Set();
  for (const name of hostState.themeNames) {
    const clean = String(name || '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    orderedNames.push(clean);
  }
  for (const name of themesByName.keys()) {
    if (seen.has(name)) continue;
    seen.add(name);
    orderedNames.push(name);
  }

  if (fetchedFromServer || orderedNames.length > 0) {
    syncCachedHostThemeCatalog({ names: orderedNames, themesByName });
  }

  return {
    activeTheme: hostState.activeTheme || activeSnap?.name || '',
    themeNames: orderedNames,
    themesByName,
    fetchedFromServer,
  };
}

/**
 * 列出当前有哪些角色卡/群聊绑定了指定主题（供主题库卡片直接展示「绑卡：角色名 ×」并一键解绑）。
 */
export function listBoundEntitiesForTheme(appearanceStudio, themeName, ctx = null) {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const target = String(themeName || '').trim();
  if (!target) return [];

  const chars = Array.isArray(ctx?.characters) ? ctx.characters : [];
  const groups = Array.isArray(ctx?.groups) ? ctx.groups : [];
  const activeKey = buildAppearanceEntityKey(ctx);
  const out = [];

  for (const [entityKey, binding] of Object.entries(studio.charBindings || {})) {
    if (!binding || binding.theme !== target) continue;
    let label = entityKey;
    if (entityKey.startsWith('char:')) {
      const ref = entityKey.slice(5);
      if (ref.startsWith('#')) {
        const ch = chars[Number(ref.slice(1))];
        label = String(ch?.name || ref).trim();
      } else {
        const ch = chars.find(c => String(c?.avatar || '').trim() === ref);
        label = String(ch?.name || ref.replace(/\.[^.]+$/, '')).trim();
      }
    } else if (entityKey.startsWith('group:')) {
      const gid = entityKey.slice(6);
      const grp = groups.find(g => String(g?.id || '').trim() === gid);
      label = String(grp?.name || `群聊 ${gid}`).trim();
    }
    out.push({
      entityKey,
      label: label || '未知角色',
      isCurrentActive: Boolean(activeKey && activeKey === entityKey),
    });
  }

  out.sort((a, b) => Number(b.isCurrentActive) - Number(a.isCurrentActive));
  return out;
}

/**
 * 解除指定角色/群聊（无论是不是当前正打开的卡）对专属主题的绑定。
 */
export function unbindThemeFromEntityKey(
  entityKey,
  { getContext, store, doc = globalThis.document, baselineTracker = null } = {},
) {
  const key = String(entityKey || '').trim();
  if (!key || !store) return { ok: false };

  const ctx = typeof getContext === 'function' ? getContext() : null;
  const activeKey = buildAppearanceEntityKey(ctx);
  if (activeKey && activeKey === key) {
    return setBoundThemeForEntity({
      getContext,
      store,
      doc,
      baselineTracker,
      themeName: '',
    });
  }

  const studio = normalizeAppearanceStudio(store.get().appearanceStudio);
  const existing = studio.charBindings[key];
  if (!existing || !existing.theme) return { ok: true, unchanged: true };

  const nextBindings = { ...studio.charBindings };
  if (existing.vibe) {
    nextBindings[key] = { theme: '', vibe: existing.vibe };
  } else {
    delete nextBindings[key];
  }
  store.update(
    {
      appearanceStudio: normalizeAppearanceStudio({
        ...studio,
        charBindings: nextBindings,
      }),
    },
    { silent: true },
  );
  return { ok: true, entityKey: key };
}

/**
 * 在重命名或删除主题时，纯函数同步迁移/清理 appearanceStudio 中的分组、收藏、联动与角色卡绑定引用。
 */
export function migrateAppearanceStudioThemeName(appearanceStudio, oldName, newName = '') {
  const studio = normalizeAppearanceStudio(appearanceStudio);
  const src = String(oldName || '').trim();
  const dst = String(newName || '').trim();
  if (!src || src === dst) return studio;

  const nextGroups = studio.themeGroups.map(g => {
    const nextList = [];
    const seen = new Set();
    for (const t of g.themes) {
      const mapped = t === src ? dst : t;
      if (!mapped || seen.has(mapped)) continue;
      seen.add(mapped);
      nextList.push(mapped);
    }
    return { ...g, themes: nextList };
  });

  const nextFavs = [];
  const favSeen = new Set();
  for (const t of studio.favoriteThemes) {
    const mapped = t === src ? dst : t;
    if (!mapped || favSeen.has(mapped)) continue;
    favSeen.add(mapped);
    nextFavs.push(mapped);
  }

  const nextCompanions = { ...studio.themeCompanions };
  if (nextCompanions[src]) {
    if (dst && !nextCompanions[dst]) {
      nextCompanions[dst] = nextCompanions[src];
    }
    delete nextCompanions[src];
  }

  const nextCharBindings = {};
  for (const [entityKey, binding] of Object.entries(studio.charBindings)) {
    if (binding?.theme === src) {
      if (dst) {
        nextCharBindings[entityKey] = { ...binding, theme: dst };
      } else if (binding.vibe) {
        nextCharBindings[entityKey] = { theme: '', vibe: binding.vibe };
      }
      // 若仅绑了被删主题且无 Aa 快照，则自动清理该悬空绑定
    } else {
      nextCharBindings[entityKey] = binding;
    }
  }

  const nextDefaultTheme = studio.defaultTheme === src ? dst : studio.defaultTheme;

  return normalizeAppearanceStudio({
    ...studio,
    defaultTheme: nextDefaultTheme,
    themeGroups: nextGroups,
    favoriteThemes: nextFavs,
    themeCompanions: nextCompanions,
    charBindings: nextCharBindings,
  });
}

/**
 * 保存/导入美化主题到酒馆磁盘（可选择立即激活或仅存入库中）。
 */
export async function saveThemeToHost(
  themeObj,
  {
    getContext,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    powerUserModule = null,
    activate = true,
  } = {},
) {
  const cleanName = cleanThemeFileName(themeObj?.name, '自定义美化');
  const payload = {
    ...themeObj,
    name: cleanName,
    custom_css: typeof themeObj?.custom_css === 'string' ? themeObj.custom_css : '',
  };
  for (const key of THEME_COLOR_KEYS) {
    if (typeof payload[key] === 'string' && payload[key].trim()) {
      payload[key] = normalizeColorToRgba(payload[key], DEFAULT_THEME_COLORS_DARK[key]);
    }
  }
  return importThemeObjectToHost(payload, cleanName, {
    getContext,
    fetchImpl,
    doc,
    powerUserModule,
    activate,
  });
}

/**
 * 原子化重命名已保存的主题：先存新名再删旧名，并自动同步分组/收藏/联动/角色绑定引用。
 */
export async function renameThemeInHost(
  oldName,
  rawNewName,
  {
    themeObj,
    existingNames = [],
    getContext,
    store,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
  } = {},
) {
  const srcName = String(oldName || '').trim();
  const nextName = cleanThemeFileName(rawNewName, '');
  if (!srcName) return { ok: false, error: '原主题名称无效' };
  if (!nextName) return { ok: false, error: '请输入新的主题名称' };
  if (srcName === nextName) return { ok: true, name: nextName, unchanged: true };

  const exists = (Array.isArray(existingNames) ? existingNames : []).some(
    n => String(n || '').trim().toLowerCase() === nextName.toLowerCase(),
  );
  if (exists) {
    return { ok: false, error: `主题「${nextName}」已存在，请换一个名称` };
  }
  if (!themeObj || typeof themeObj !== 'object') {
    return { ok: false, error: '尚未读取到该主题的完整数据，请刷新列表后重试' };
  }

  const hostState = getHostThemeState({ getContext, doc });
  const wasActive = hostState.activeTheme === srcName;

  // 1. 先保存新名文件（确保绝不丢数据）
  await saveThemeToHost(
    { ...themeObj, name: nextName },
    { getContext, fetchImpl, doc, activate: wasActive },
  );

  // 2. 删除旧名文件
  const ctx = typeof getContext === 'function' ? getContext() : null;
  if (typeof fetchImpl === 'function') {
    const headers = {
      'Content-Type': 'application/json',
      ...(typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : {}),
    };
    const delRes = await fetchImpl(resolveEndpointHref('api/themes/delete', doc), {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: srcName }),
    });
    if (!delRes?.ok && delRes?.status !== 404) {
      return {
        ok: false,
        error: `新主题已保存，但清理旧文件「${srcName}」失败 (HTTP ${delRes?.status || 0})`,
      };
    }
  }

  // 3. 移除 #themes 下拉旧 option
  const sel = doc?.getElementById?.('themes');
  if (sel) {
    const opts = sel.options ? [...sel.options] : [...(sel.children || [])];
    for (const opt of opts) {
      if (String(opt?.value ?? '').trim() === srcName) {
        opt.remove?.();
      }
    }
    if (wasActive) {
      sel.value = nextName;
    }
  }

  // 4. 同步迁移分组/收藏/联动/卡绑引用，以及 TauriTavern 全局兜底主题 (theme_fallback) 防悬空报错
  if (
    ctx?.powerUserSettings &&
    typeof ctx.powerUserSettings === 'object' &&
    String(ctx.powerUserSettings.theme_fallback || '').trim() === srcName
  ) {
    ctx.powerUserSettings.theme_fallback = nextName;
  }
  if (store) {
    const migrated = migrateAppearanceStudioThemeName(
      store.get().appearanceStudio,
      srcName,
      nextName,
    );
    store.update({ appearanceStudio: migrated }, { silent: true });
  }

  unregisterSessionImportedTheme(srcName);
  removeCachedHostThemeName(srcName);
  syncCachedHostThemeCatalog({
    names: [nextName],
    themesByName: new Map([[nextName, { ...themeObj, name: nextName }]]),
  });
  ctx?.saveSettingsDebounced?.();
  return { ok: true, oldName: srcName, name: nextName, wasActive };
}

/**
 * 安全删除已保存的主题（禁止删空最后一个主题；删除当前主题时自动平滑切回相邻主题）。
 */
export async function deleteThemeFromHost(
  themeName,
  {
    fallbackThemes = [],
    getContext,
    store,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
  } = {},
) {
  const target = String(themeName || '').trim();
  if (!target) return { ok: false, error: '无效的主题名称' };

  const hostState = getHostThemeState({ getContext, doc });
  const allNames = [...new Set([...hostState.themeNames, ...fallbackThemes].filter(Boolean))];
  const remaining = allNames.filter(n => n !== target);
  if (remaining.length === 0) {
    return { ok: false, error: '至少保留一套酒馆主题，无法删除最后一套' };
  }

  const ctx = typeof getContext === 'function' ? getContext() : null;
  if (typeof fetchImpl === 'function') {
    const headers = {
      'Content-Type': 'application/json',
      ...(typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : {}),
    };
    const res = await fetchImpl(resolveEndpointHref('api/themes/delete', doc), {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: target }),
    });
    if (!res?.ok && res?.status !== 404) {
      return { ok: false, error: `删除主题失败 (HTTP ${res?.status || 0})` };
    }
  }

  unregisterSessionImportedTheme(target);
  removeCachedHostThemeName(target);
  const wasActive = hostState.activeTheme === target;
  const sel = doc?.getElementById?.('themes');
  if (sel) {
    const opts = sel.options ? [...sel.options] : [...(sel.children || [])];
    for (const opt of opts) {
      if (String(opt?.value ?? '').trim() === target) {
        opt.remove?.();
      }
    }
  }

  let switchedTo = '';
  if (wasActive && remaining.length > 0) {
    const candidate = remaining[0];
    const swRes = selectHostThemeByName(candidate, { getContext, doc, force: true });
    if (swRes?.ok) {
      switchedTo = candidate;
    }
  }

  if (
    ctx?.powerUserSettings &&
    typeof ctx.powerUserSettings === 'object' &&
    String(ctx.powerUserSettings.theme_fallback || '').trim() === target
  ) {
    const nextFallback =
      switchedTo ||
      (String(ctx.powerUserSettings.theme || '').trim() !== target
        ? String(ctx.powerUserSettings.theme || '').trim()
        : '') ||
      remaining[0] ||
      '';
    ctx.powerUserSettings.theme_fallback = nextFallback;
  }

  if (store) {
    const cleaned = migrateAppearanceStudioThemeName(store.get().appearanceStudio, target, '');
    store.update({ appearanceStudio: cleaned }, { silent: true });
  }

  ctx?.saveSettingsDebounced?.();
  return { ok: true, deleted: target, wasActive, switchedTo };
}

/**
 * 导出美化主题为标准 .json 文件（桌面直下，TauriTavern 自动调用原生分享/保底复制）。
 */
export async function exportThemeToFile(themeObj, { root = globalThis, doc = globalThis.document } = {}) {
  if (!themeObj || typeof themeObj !== 'object') {
    return { ok: false, error: '暂无可导出的主题数据' };
  }
  const cleanName = cleanThemeFileName(themeObj.name, 'theme');
  const jsonText = JSON.stringify({ ...themeObj, name: cleanName }, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  return saveExportBlob(blob, `${cleanName}.json`, {
    root,
    doc,
    textContent: jsonText,
  });
}

// =============================================================================
// 临时实时预览 & 无损一键还原（供「角色写美化」安全试看）
// =============================================================================

/**
 * 捕获当前页面的真实主题外观快照（仅驻留内存，用于取消预览时 100% 原样复原）。
 */
export function captureLiveThemeSnapshot({ getContext, doc = globalThis.document } = {}) {
  const rootStyle = doc?.documentElement?.style;
  const cssVars = {};
  const trackedVars = [
    '--SmartThemeBodyColor',
    '--SmartThemeEmColor',
    '--SmartThemeUnderlineColor',
    '--SmartThemeQuoteColor',
    '--SmartThemeBlurTintColor',
    '--SmartThemeChatTintColor',
    '--SmartThemeUserMesBlurTintColor',
    '--SmartThemeBotMesBlurTintColor',
    '--SmartThemeShadowColor',
    '--SmartThemeBorderColor',
    '--blurStrength',
    '--shadowWidth',
  ];
  if (rootStyle && typeof rootStyle.getPropertyValue === 'function') {
    for (const v of trackedVars) {
      cssVars[v] = rootStyle.getPropertyValue(v) || '';
    }
  }
  const customStyleEl = doc?.getElementById?.('custom-style');
  const customCssBox = doc?.getElementById?.('customCSS');
  const hostState = getHostThemeState({ getContext, doc });
  return {
    themeName: hostState.activeTheme || '',
    cssVars,
    customStyleText: typeof customStyleEl?.textContent === 'string' ? customStyleEl.textContent : '',
    customCssBoxValue:
      customCssBox && typeof customCssBox.value === 'string' ? customCssBox.value : '',
    capturedAt: Date.now(),
  };
}

/**
 * 仅在当前页面临时预览草稿美化（不落盘、不篡改 power_user.theme，随时可一键无损还原）。
 */
export function applyTemporaryThemePreview(themeDraft, { doc = globalThis.document } = {}) {
  if (!themeDraft || typeof themeDraft !== 'object' || !doc) return false;
  const safeDraft = { ...themeDraft };
  for (const key of THEME_COLOR_KEYS) {
    if (typeof safeDraft[key] === 'string' && safeDraft[key].trim()) {
      safeDraft[key] = normalizeColorToRgba(safeDraft[key], DEFAULT_THEME_COLORS_DARK[key]);
    }
  }
  applySmartThemeVarsImmediate(doc, safeDraft);
  const rootStyle = doc?.documentElement?.style;
  if (rootStyle) {
    if (Number.isFinite(Number(safeDraft.blur_strength))) {
      rootStyle.setProperty?.('--blurStrength', String(Number(safeDraft.blur_strength)));
    }
    if (Number.isFinite(Number(safeDraft.shadow_width))) {
      rootStyle.setProperty?.('--shadowWidth', String(Number(safeDraft.shadow_width)));
    }
  }
  if (typeof globalThis.CustomEvent === 'function') {
    globalThis.dispatchEvent?.(new globalThis.CustomEvent('resize'));
  }
  return true;
}

/**
 * 从内存快照 100% 还原预览前的真实主题外观。
 */
export function restoreLiveThemeSnapshot(snapshot, { getContext, doc = globalThis.document } = {}) {
  if (!snapshot || typeof snapshot !== 'object' || !doc) return false;
  const rootStyle = doc?.documentElement?.style;
  if (rootStyle && snapshot.cssVars) {
    for (const [k, v] of Object.entries(snapshot.cssVars)) {
      if (v) rootStyle.setProperty?.(k, v);
      else rootStyle.removeProperty?.(k);
    }
  }
  const customStyleEl = doc?.getElementById?.('custom-style');
  if (customStyleEl) {
    customStyleEl.textContent = snapshot.customStyleText || '';
  }
  const customCssBox = doc?.getElementById?.('customCSS');
  if (customCssBox && 'value' in customCssBox) {
    customCssBox.value = snapshot.customCssBoxValue || '';
  }
  if (snapshot.themeName) {
    selectHostThemeByName(snapshot.themeName, { getContext, doc, force: false });
  }
  if (typeof globalThis.CustomEvent === 'function') {
    globalThis.dispatchEvent?.(new globalThis.CustomEvent('resize'));
  }
  return true;
}

// =============================================================================
// 装前 / 切前静态冲突侦查器 (Zero-Token Pre-Flight Theme Conflict Scanner)
// =============================================================================

/**
 * 剥离 CSS 注释（/* ... *\/），避免被注释掉的废弃规则引发误报。
 */
export function stripCssComments(rawCss = '') {
  return String(rawCss || '').replace(/\/\*[\s\S]*?\*\//g, ' ');
}

/**
 * 轻量解析 CSS 规则块（提取每条规则的选择器与声明体，平滑穿透 @media / @supports 嵌套）。
 */
function extractCssRuleBlocks(cssNoComments = '') {
  const blocks = [];
  const src = String(cssNoComments || '');
  const len = src.length;
  let i = 0;

  function skipString(quote) {
    i += 1;
    while (i < len) {
      if (src[i] === '\\') {
        i += 2;
        continue;
      }
      if (src[i] === quote) {
        i += 1;
        break;
      }
      i += 1;
    }
  }

  function walkBlock(endPos) {
    let segStart = i;
    while (i < endPos) {
      const ch = src[i];
      if (ch === '"' || ch === "'") {
        skipString(ch);
        continue;
      }
      if (ch === ';') {
        i += 1;
        segStart = i;
        continue;
      }
      if (ch === '{') {
        const header = src.slice(segStart, i).trim();
        const bodyStart = i + 1;
        let depth = 1;
        i += 1;
        while (i < endPos && depth > 0) {
          const innerCh = src[i];
          if (innerCh === '"' || innerCh === "'") {
            skipString(innerCh);
            continue;
          }
          if (innerCh === '{') depth += 1;
          else if (innerCh === '}') depth -= 1;
          i += 1;
        }
        const bodyEnd = i - 1;
        if (/^@(?:media|supports|layer|container|document)\b/i.test(header)) {
          const prevI = i;
          i = bodyStart;
          walkBlock(bodyEnd);
          i = prevI;
        } else if (header && !header.startsWith('@')) {
          blocks.push({
            selector: header,
            body: src.slice(bodyStart, bodyEnd),
          });
        }
        segStart = i;
        continue;
      }
      i += 1;
    }
  }

  walkBlock(len);
  return blocks;
}

/**
 * 采集当前酒馆运行环境（用于让冲突体检给出因人而异的贴身提醒）。
 */
export function collectRuntimeConflictEnv({
  getContext,
  store,
  root = globalThis,
  doc = globalThis.document,
} = {}) {
  const settings = store?.get?.() || {};
  const ctx = typeof getContext === 'function' ? getContext() : null;
  const platform = detectPlatform(root);
  const disabledSet = new Set(
    Array.isArray(ctx?.extensionSettings?.disabledExtensions)
      ? ctx.extensionSettings.disabledExtensions.map(x => String(x || '').toLowerCase())
      : [],
  );

  const detectedPlugins = [];
  const domHints = [
    { id: 'Extension-TopInfoBar', label: 'TopInfoBar 顶栏扩展', present: () => Boolean(doc?.getElementById?.('extensionTopBar')) },
    { id: 'SillyTavern-ThemeEditor', label: 'ThemeEditor 美化编辑器', present: () => Boolean(doc?.querySelector?.('[id*="theme_editor"], [class*="theme-editor"]')) },
    { id: 'ZDM_ST-UI-Theme', label: '第三方 UI 主题壳子', present: () => Boolean(doc?.querySelector?.('[id*="zdm-"], [class*="zdm-theme"]')) },
  ];
  for (const h of domHints) {
    if (!disabledSet.has(h.id.toLowerCase()) && h.present()) {
      detectedPlugins.push(h.label);
    }
  }

  return {
    topbarMode: settings.topbarMode === 'rp' ? 'rp' : 'native',
    bookshelfEnabled: settings.modules?.bookshelf !== false,
    turboEnabled: settings.modules?.perfEngine !== false,
    isTauri: Boolean(platform?.isTauri),
    isMobile: Boolean(platform?.isMobile || (root?.innerWidth && root.innerWidth <= 768)),
    detectedPlugins,
  };
}

/**
 * 按顶层逗号拆分 CSS 选择器列表（自动跳过 :is(...) / :where(...) / :not(...) / [...] 内部逗号，杜绝误拆）。
 */
function splitTopLevelSelectors(selectorList = '') {
  const parts = [];
  const src = String(selectorList || '');
  let parenDepth = 0;
  let bracketDepth = 0;
  let start = 0;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '(') parenDepth += 1;
    else if (ch === ')' && parenDepth > 0) parenDepth -= 1;
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']' && bracketDepth > 0) bracketDepth -= 1;
    else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      const seg = src.slice(start, i).trim();
      if (seg) parts.push(seg);
      start = i + 1;
    }
  }
  const tail = src.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

/**
 * 装前 / 切前静态冲突体检（纯函数，0 Token，毫秒级出结果）。
 * 返回：
 * - level: 'safe' | 'caution' | 'conflict'
 * - badgeLabel: '很稳 · 放心用' | '轻微注意' | '容易打架'
 * - summaryLine: 一句话大白话总结
 * - findings: Array<{ id, level: 'danger'|'warn'|'info', title, summary, suggestion, detail }>
 * - stats: { cssBytes, cssLines, importCount, blurCount, tone, toneLabel }
 */
export function scanThemeConflicts(themeObj, runtimeEnv = {}) {
  const env = {
    topbarMode: runtimeEnv.topbarMode === 'rp' ? 'rp' : 'native',
    bookshelfEnabled: runtimeEnv.bookshelfEnabled !== false,
    turboEnabled: runtimeEnv.turboEnabled !== false,
    isTauri: Boolean(runtimeEnv.isTauri),
    isMobile: Boolean(runtimeEnv.isMobile),
    detectedPlugins: Array.isArray(runtimeEnv.detectedPlugins) ? runtimeEnv.detectedPlugins : [],
  };

  const rawCss = typeof themeObj?.custom_css === 'string' ? themeObj.custom_css : '';
  const cssNoComments = stripCssComments(rawCss);
  const rules = extractCssRuleBlocks(cssNoComments);
  const swatchMeta = extractThemeColorSwatches(themeObj);
  const isOfficialAdaptedTheme = Boolean(
    isMoonNoteThemeName(themeObj?.name) || /^伴侣主题\b/.test(String(themeObj?.name || '').trim()),
  );
  const findings = [];
  const addedIds = new Set();
  const pushFinding = item => {
    if (!item || addedIds.has(item.id)) return;
    addedIds.add(item.id);
    findings.push(item);
  };

  // 1. 隐藏或锁死顶栏（danger，跳过仅在全屏阅读态生效的条件规则）
  const hidesTopbarRule = rules.find(r => {
    if (/fullscreen/i.test(r.selector)) return false;
    const parts = splitTopLevelSelectors(r.selector);
    const hitsTopbar = parts.some(part => {
      if (!/(^|[\s+~>])#(?:top-bar|top-settings-holder)\b/i.test(part)) return false;
      if (/(?:::before|::after|\.stm-|\.drawer-content|#top-bar(?:\s|>)\S|#top-settings-holder(?:\s|>)\S)/i.test(part)) {
        return false;
      }
      return true;
    });
    if (!hitsTopbar) return false;
    return /(?:display\s*:\s*none|visibility\s*:\s*hidden|height\s*:\s*0(?:px|%|vh|rem)?\s*(?:!important)?\s*(?:;|$))/i.test(
      r.body,
    );
  });
  if (hidesTopbarRule) {
    pushFinding({
      id: 'topbar_hidden',
      level: 'danger',
      title: '会把顶栏隐藏掉',
      summary: '这套美化里把酒馆顶栏设成了隐藏或 0 高度，可能导致伴侣顶栏或原生菜单找不到入口。',
      suggestion: '装完如果顶部按钮消失，可以直接在伴侣设置里切回「安全模式」或换回上一套主题。',
      detail: hidesTopbarRule.selector,
    });
  }

  // 2. 侧边栏 / 顶栏大改造（与伴侣顶栏的协作提醒）
  const sidebarRule = rules.find(r => {
    const sel = r.selector;
    const touchesTopHolder = /#(?:top-bar|top-settings-holder)\b/i.test(sel);
    const verticalSide =
      touchesTopHolder &&
      (/(?:flex-direction\s*:\s*column|writing-mode\s*:\s*vertical)/i.test(r.body) ||
        /(?:position\s*:\s*fixed[^;]*;[\s\S]*?(?:height\s*:\s*100(?:vh|dvh|%)|bottom\s*:\s*0))/i.test(
          r.body,
        ));
    const fixedZeroSheld =
      /(^|[\s,+~>])#sheld\b/i.test(sel) &&
      !/::before|::after/i.test(sel) &&
      /position\s*:\s*fixed/i.test(r.body) &&
      /top\s*:\s*0(?:\D|$)/i.test(r.body);
    return verticalSide || fixedZeroSheld;
  });
  if (sidebarRule) {
    const isRpTopbar = env.topbarMode === 'rp';
    pushFinding({
      id: 'sidebar_layout',
      level: isRpTopbar ? 'warn' : 'info',
      title: '自带侧边栏 / 重排顶栏结构',
      summary: isRpTopbar
        ? '这套美化把顶栏或聊天主窗口改成了独立侧栏/全高布局，和你现在开的「伴侣顶栏」容易互相挤占。'
        : '这套美化自带侧边栏或自定义顶栏排版；你当前正好用着「原版顶栏」，通常能自然兼容。',
      suggestion: isRpTopbar
        ? '如果装完后觉得顶栏重叠或被遮挡，在伴侣「体验优化 → 顶栏风格」切到「原版顶栏」就会顺很多。'
        : '如遇到左侧栏轻微压住抽屉，可以留意伴侣面板是否可拖动或收起侧栏。',
      detail: sidebarRule.selector,
    });
  }

  // 3. :has(.openIcon) 藏聊天区（danger/warn）
  const openIconHideRule = rules.find(
    r =>
      /:has\([^)]*\.openIcon[^)]*\)/i.test(r.selector) &&
      /(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\D|$))/i.test(r.body),
  );
  if (openIconHideRule) {
    pushFinding({
      id: 'has_open_icon_hide',
      level: 'warn',
      title: '打开菜单时会隐藏聊天区',
      summary: '检测到抽屉联动隐藏规则（:has(.openIcon)），打开酒馆顶栏抽屉或伴侣面板时可能导致聊天区突然变黑或消失。',
      suggestion: '这属于该美化的交互设计，如果觉得切面板时黑屏不习惯，可以随时换回其他美化。',
      detail: openIconHideRule.selector,
    });
  }

  // 4. 超高层级 z-index 遮挡弹窗/浮球（danger，放行原生放大头像/灯箱/弹窗/全屏态）
  const highZRule = rules.find(r => {
    if (/(?:modal|popup|dialog|toast|stm-|zoomed_avatar|lightbox|tooltip|popover|context-menu|fullscreen)/i.test(r.selector)) {
      return false;
    }
    const m = r.body.match(/z-index\s*:\s*(\d+)/i);
    return Boolean(m && Number(m[1]) >= 9999);
  });
  if (highZRule) {
    const zMatch = highZRule.body.match(/z-index\s*:\s*(\d+)/i);
    pushFinding({
      id: 'ultra_high_zindex',
      level: 'danger',
      title: '局部层级过高，可能挡住弹窗或浮球',
      summary: `有普通界面元素被设成了超高层级（z-index: ${zMatch?.[1] || '9999+'}），可能会盖住伴侣抽屉、楼层菜单或悬浮翻楼球。`,
      suggestion: '导入后如果发现某块按钮压在伴侣面板上面，点开右上角关闭即可切回原主题。',
      detail: highZRule.selector,
    });
  }

  // 5. 全局裸标签 !important 扫射全页（danger，严格按顶层逗号拆分，放行原生滑块/勾选框样式）
  const bareImportantRule = rules.find(r => {
    if (!/!important/i.test(r.body)) return false;
    if (/:not\([^)]*stm-/i.test(r.selector)) return false;
    const parts = splitTopLevelSelectors(r.selector);
    return parts.some(part => {
      if (/^input\s*\[\s*type\s*=\s*["']?(?:range|checkbox|radio)["']?\s*\]/i.test(part)) {
        return false;
      }
      if (/^(\*|button|input|select|textarea|label|dialog)\b/i.test(part)) {
        // 排除带具体 ID 或特定类名的限定选择器，例如 input#send_textarea
        return !/[#.]/.test(part.split(/[\s>+~]/)[0]);
      }
      return false;
    });
  });
  if (bareImportantRule) {
    pushFinding({
      id: 'bare_global_important',
      level: 'danger',
      title: '存在全页通配样式，容易把弹窗按钮冲花',
      summary: '这份美化对全页所有的按钮/输入框加了强行覆盖（!important），可能会把伴侣抽屉、设置开关或人设馆里的控件洗白或变透明。',
      suggestion: '伴侣「设置 → 面板配色」里可以切「深色 / 浅色」独立护盾，减少被外部美化冲花的影响。',
      detail: bareImportantRule.selector,
    });
  }

  // 6. TT 聊天虚拟化不兼容写法 `#chat > .mes`（warn；内置官方已深度适配主题降为 info）
  const directMesChildRule = rules.find(r => /#chat\s*>\s*\.mes\b/i.test(r.selector));
  if (directMesChildRule) {
    pushFinding({
      id: 'tt_direct_mes_child',
      level: isOfficialAdaptedTheme ? 'info' : env.isTauri ? 'warn' : 'info',
      title: isOfficialAdaptedTheme
        ? '伴侣已内置深度兼容适配'
        : env.isTauri
          ? 'TauriTavern 虚拟化下气泡排版可能失效'
          : '含 TT 虚拟化敏感写法（#chat > .mes）',
      summary: isOfficialAdaptedTheme
        ? '这套主题已由 SillyTavern 伴侣内置专门兼容与版心校准，桌面端与手机/TT 端均可放心使用。'
        : env.isTauri
          ? '你当前在 TauriTavern (TT) 中运行，这套美化写死了 `#chat > .mes`，在 TT 虚拟化聊天容器下可能会让气泡边距或版心不生效。'
          : '这套美化使用了 `#chat > .mes` 直接子代选择器；普通浏览器完全正常，但在 TauriTavern (TT) 开启聊天虚拟化时气泡排版可能失效。',
      suggestion: isOfficialAdaptedTheme
        ? '无需额外调整，直接切换使用即可。'
        : env.isTauri
          ? '若装完发现气泡没生效，可在 TT 设置里关闭聊天虚拟化，或换用兼容 TT 的美化。'
          : '如果你只在电脑或普通手机浏览器用，这条可以直接忽略。',
      detail: directMesChildRule.selector,
    });
  }

  // 7. 强锁正文排版 / 覆盖 Aa 调色（warn；精准匹配直接作用在 .mes_text / .mes_text p / html / body 的规则，不误伤卡内小组件）
  const locksMesTextRule = rules.find(r => {
    const parts = splitTopLevelSelectors(r.selector);
    const isTextTarget = parts.some(part => {
      if (/^(?:html|body)$/i.test(part)) return true;
      return /\.mes_text(?::[a-z-]+(?:\([^)]*\))?)*(?:\s*(?:>\s*)?(?:p|q|em|i|span))?$/i.test(part);
    });
    if (!isTextTarget) return false;
    return /(?:font-family|font-size|line-height|color)\s*:[^;]*!important/i.test(r.body);
  });
  if (locksMesTextRule) {
    pushFinding({
      id: 'locks_typography',
      level: 'warn',
      title: '强锁正文字体/字色，可能盖过 Aa 排版微调',
      summary: '这套美化用 !important 锁死了正文颜色或字体字号，切换后 Aa 面板里的部分字号、字体或对白改色可能不会生效。',
      suggestion: '如果喜欢这套美化的原装字体配色，直接用就行；想用 Aa 自由改字体时留意这一点。',
      detail: locksMesTextRule.selector,
    });
  }

  // 8. 手机 / TT 重毛玻璃或全局动画发烫警报（warn / info）
  const blurMatches = cssNoComments.match(/backdrop-filter\s*:\s*blur\s*\(/gi) || [];
  const blurStrength = Number(themeObj?.blur_strength || 0);
  const starTransition = rules.some(
    r => /(^|,)\s*\*\s*(?=$|,)/.test(r.selector) && /transition\s*:/i.test(r.body),
  );
  const heavyAnimCount = (cssNoComments.match(/@keyframes\b/gi) || []).length;
  if (blurMatches.length >= 4 || blurStrength >= 14 || starTransition || heavyAnimCount >= 4) {
    const reasons = [];
    if (blurMatches.length >= 4 || blurStrength >= 14) {
      reasons.push(`较多毛玻璃模糊（${Math.max(blurMatches.length, 1)} 处）`);
    }
    if (starTransition) reasons.push('全页通配过渡动画');
    if (heavyAnimCount >= 4) reasons.push(`${heavyAnimCount} 组持续动画`);
    pushFinding({
      id: 'heavy_gpu_effects',
      level: env.isMobile || env.isTauri ? 'warn' : 'info',
      title: '特效偏重，手机端可能稍耗电或掉帧',
      summary: `检测到${reasons.join('、')}，在手机浏览器或 TauriTavern 聊长文时可能容易发烫。`,
      suggestion: env.turboEnabled
        ? '你已开启伴侣「流畅加速引擎」，会自动帮忙卸载一部分离屏重特效。'
        : '如果切上后觉得滑动发涩，建议开启伴侣「流畅加速引擎」。',
      detail: reasons.join(' / '),
    });
  }

  // 9. 外链字体 / 外部 CSS 依赖（info）
  const importMatches = cssNoComments.match(/@import\b[^;]+/gi) || [];
  if (importMatches.length > 0) {
    pushFinding({
      id: 'external_imports',
      level: 'info',
      title: `包含 ${importMatches.length} 条外链字体 / 样式`,
      summary: '这份美化通过网络链接加载了外部字体或样式表，国内直连时首次打开可能会稍慢，或遇到外链失效导致字体回退。',
      suggestion: '属于常见做法，通常不影响功能；若字体没加载出来，可以在 Aa 里改选伴侣内置云端字体。',
      detail: importMatches[0].slice(0, 120),
    });
  }

  // 10. 书架首页窄版心提醒（info）
  if (env.bookshelfEnabled) {
    const narrowChatRule = rules.find(r => {
      const parts = splitTopLevelSelectors(r.selector);
      const targetsChatRoot = parts.some(
        part =>
          /(^|[\s+~>])#chat\b/i.test(part) &&
          !/:not\([^)]*jd-bookshelf/i.test(part) &&
          !/#chat(?:\s|>|\+|~)/i.test(part),
      );
      return (
        targetsChatRoot &&
        /(?:max-width|width)\s*:\s*(?:\d{2,3}px|[2-6]\d%)/i.test(r.body)
      );
    });
    if (narrowChatRule) {
      pushFinding({
        id: 'bookshelf_narrow_chat',
        level: 'info',
        title: '对 #chat 设了固定窄宽度',
        summary: '这份美化限制了聊天区宽度且未排除书架首页；伴侣已内置首页防变瘦护栏，正常情况下会自动兜底铺开。',
        suggestion: '回到书架首页如果仍觉得偏窄，再反馈排查即可。',
        detail: narrowChatRule.selector,
      });
    }
  }

  // 11. 极轻 CSS 疑似配套半成品提醒（info）
  const trimmedCssLen = cssNoComments.trim().length;
  if (trimmedCssLen < 60) {
    pushFinding({
      id: 'minimal_css_companion_hint',
      level: 'info',
      title: '以纯配色为主（自定义 CSS 很轻）',
      summary: '这份主题文件几乎只有酒馆配色参数、自定义样式极少——干净省电！但如果原作者预览图里有特殊顶栏或小组件，记得确认是否还有配套的《酒馆助手》脚本或全局正则需要一起装。',
      suggestion: '导入后可以点主题卡片上的链条按钮，把配套脚本/正则和背景图绑在一起自动开关。',
      detail: `custom_css 长度 ${trimmedCssLen} 字符`,
    });
  }

  // 12. 检测到当前运行着易重影的第三方顶栏/美化扩展
  if (env.detectedPlugins.length > 0 && (sidebarRule || trimmedCssLen > 1200)) {
    pushFinding({
      id: 'other_ui_plugins_active',
      level: 'info',
      title: '检测到已开启其他界面美化类扩展',
      summary: `当前同时启用了：${env.detectedPlugins.join('、')}。和复杂美化叠加使用时，偶尔会出现多余快捷条或样式重影。`,
      suggestion: '装完如果看到多出来的陌生浮条，先去扩展列表对照关掉对应扩展就能立刻清爽。',
      detail: env.detectedPlugins.join(', '),
    });
  }

  const order = { danger: 0, warn: 1, info: 2 };
  findings.sort((a, b) => (order[a.level] ?? 9) - (order[b.level] ?? 9));

  const dangerCount = findings.filter(f => f.level === 'danger').length;
  const warnCount = findings.filter(f => f.level === 'warn').length;
  const infoCount = findings.filter(f => f.level === 'info').length;

  let level = 'safe';
  let badgeLabel = '很稳 · 放心用';
  let summaryLine = '未发现和 SillyTavern 伴侣或常用功能明显打架的写法，可以放心使用。';

  if (dangerCount > 0) {
    level = 'conflict';
    badgeLabel = '容易打架';
    summaryLine = `发现 ${dangerCount} 项高风险样式冲突${warnCount ? `与 ${warnCount} 项注意项` : ''}，建议先看下方说明再决定是否启用。`;
  } else if (warnCount > 0) {
    level = 'caution';
    badgeLabel = '轻微注意';
    summaryLine = `整体可用，但有 ${warnCount} 处需要留意的兼容细节，点开看一眼心里更有底。`;
  } else if (infoCount > 0) {
    summaryLine = `未见明显冲突，仅附带 ${infoCount} 条常规小提示，可以安心尝试。`;
  }

  const cssBytes = rawCss ? new TextEncoder().encode(rawCss).length : 0;
  const cssLines = rawCss ? rawCss.split(/\r?\n/).length : 0;

  return {
    level,
    badgeLabel,
    summaryLine,
    dangerCount,
    warnCount,
    infoCount,
    findings,
    stats: {
      cssBytes,
      cssLines,
      importCount: importMatches.length,
      blurCount: blurMatches.length,
      tone: swatchMeta.tone,
      toneLabel: swatchMeta.toneLabel,
    },
  };
}

// =============================================================================
// 「让角色帮忙写美化」独立副通道适配器
// =============================================================================

/**
 * 列出可担任「美化设计师」的角色卡（当前正在聊的角色自动置顶，首页也可选任意角色或默认伴侣设计师）。
 */
export function listAvailableThemeCharacters(ctx) {
  const chars = Array.isArray(ctx?.characters) ? ctx.characters : [];
  const activeIdx =
    ctx?.characterId !== undefined && ctx?.characterId !== null && ctx?.characterId !== ''
      ? Number(ctx.characterId)
      : -1;

  const list = [];
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (!ch || typeof ch !== 'object') continue;
    const name = String(ch.name || ch.data?.name || '').trim();
    const avatar = String(ch.avatar || '').trim();
    if (!name && !avatar) continue;
    const desc = String(ch.description || ch.data?.description || '').trim();
    const personality = String(ch.personality || ch.data?.personality || '').trim();
    const firstMes = String(ch.first_mes || ch.data?.first_mes || '').trim();
    const avatarUrl = avatar ? `characters/${encodeURIComponent(avatar)}` : '';
    list.push({
      id: avatar ? `char:${avatar}` : `char:#${i}`,
      index: i,
      name: name || avatar.replace(/\.[^.]+$/, ''),
      avatar,
      avatarUrl,
      isActive: i === activeIdx,
      description: desc,
      personality,
      firstMes,
    });
  }

  // 当前正在聊的角色排第一位
  list.sort((a, b) => {
    if (a.isActive && !b.isActive) return -1;
    if (!a.isActive && b.isActive) return 1;
    return a.name.localeCompare(b.name, 'zh-CN');
  });

  // 永远附带一个零门槛默认角色（即使没导入角色卡也能用）
  list.push({
    id: '__companion_designer__',
    index: -1,
    name: '伴侣视觉设计师',
    avatar: '',
    avatarUrl: '',
    isActive: false,
    description: '温柔克制、懂排版与护眼阅读体验的界面视觉设计师，说话自然利落。',
    personality: '温和、细致、有审美眼光，擅长用低饱和高级配色与恰到好处的留白营造沉浸阅读氛围。',
    firstMes: '',
    isFallbackDesigner: true,
  });

  return list;
}

/**
 * 可选：从角色封面头像中提取 3 枚低噪点主色调（纯浏览器 Canvas，失败/离线单测静默返回空数组）。
 */
export async function extractAvatarPaletteColors(avatarUrl, { doc = globalThis.document } = {}) {
  if (!avatarUrl || !doc || typeof globalThis.Image !== 'function') return [];
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new globalThis.Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('load failed'));
      el.src = avatarUrl;
    });
    const canvas = doc.createElement('canvas');
    const size = 24;
    canvas.width = size;
    canvas.height = size;
    const ctx2d = canvas.getContext?.('2d');
    if (!ctx2d) return [];
    ctx2d.drawImage(img, 0, 0, size, size);
    const data = ctx2d.getImageData(0, 0, size, size).data;

    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 180) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // 跳过纯黑纯白噪点
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max < 24 || min > 238) continue;
      const qr = Math.round(r / 32) * 32;
      const qg = Math.round(g / 32) * 32;
      const qb = Math.round(b / 32) * 32;
      const key = `${qr},${qg},${qb}`;
      const sat = max - min;
      const cur = buckets.get(key) || { rSum: 0, gSum: 0, bSum: 0, count: 0, score: 0 };
      cur.rSum += r;
      cur.gSum += g;
      cur.bSum += b;
      cur.count += 1;
      cur.score += 1 + sat / 96;
      buckets.set(key, cur);
    }

    const sorted = [...buckets.values()].sort((a, b) => b.score - a.score);
    const picked = [];
    for (const b of sorted) {
      const r = Math.round(b.rSum / b.count);
      const g = Math.round(b.gSum / b.count);
      const bVal = Math.round(b.bSum / b.count);
      const tooClose = picked.some(
        p => Math.abs(p.r - r) + Math.abs(p.g - g) + Math.abs(p.b - bVal) < 75,
      );
      if (tooClose) continue;
      picked.push({ r, g, b: bVal });
      if (picked.length >= 3) break;
    }
    return picked.map(c => `rgb(${c.r}, ${c.g}, ${c.b})`);
  } catch {
    return [];
  }
}

/**
 * 构造「让角色帮忙写美化」的 System Prompt（角色口吻 + 酒馆标准主题结构 + 伴侣防冲突硬护栏）。
 */
export function buildCharacterThemeWriterSystemPrompt({
  character,
  userName = '你',
  currentThemeName = '',
  avatarPalette = [],
  layoutId = DEFAULT_THEME_LAYOUT_ID,
  tonePref = 'auto',
} = {}) {
  const charName = String(character?.name || '伴侣视觉设计师').trim();
  const isCustomChar = Boolean(character && !character.isFallbackDesigner);
  const layoutTpl = getThemeLayoutTemplate(layoutId);
  const toneGuide =
    tonePref === 'light'
      ? '【基调指定：护眼浅色系】请务必设计浅色底面（如暖米宣纸、淡雾蓝、奶油白、浅羊皮纸）配深墨高对比文字，绝不要做成暗黑灰底。'
      : tonePref === 'dark'
        ? '【基调指定：沉浸深色系】请设计深色氛围底面（如深墨、夜蓝、墨绿、黑金、暗酒红）配柔亮护眼正文。'
        : '【基调自由】请根据你的角色世界观与用户描述大胆决定浅色护眼纸感或深色氛围——千万不要盲目默认做成千篇一律的“深灰半透 + 暗金边”！';
  const descExcerpt = String(character?.description || '').trim().slice(0, 900);
  const persExcerpt = String(character?.personality || '').trim().slice(0, 400);
  const sampleExcerpt = String(character?.firstMes || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);

  const personaBlock = isCustomChar
    ? [
        `你现在扮演角色「${charName}」，正在陪用户（${userName}）一起为 SillyTavern 聊天界面挑选并定制一套专属美化主题。`,
        descExcerpt ? `【角色设定摘录】\n${descExcerpt}` : '',
        persExcerpt ? `【性格与气质】\n${persExcerpt}` : '',
        sampleExcerpt ? `【说话口吻参考】\n${sampleExcerpt}` : '',
        avatarPalette.length > 0
          ? `【角色封面提取参考色】${avatarPalette.join('、')}（可作为氛围点缀灵感，不必生搬硬套，务必保证正文阅读对比度舒适）`
          : '',
        `要求：在 reply 字段里用「${charName}」本人自然、鲜活的口吻回应用户（2~4 句话，说明你为什么挑了这套色调与气质，绝对不要用机器人/客服腔！）。`,
      ]
        .filter(Boolean)
        .join('\n')
    : [
        '你是一位温柔克制、审美高级的 SillyTavern 界面视觉设计师，擅长打造耐看护眼的阅读主题。',
        '在 reply 字段里用自然亲切的中文简要介绍这套美化的配色灵感与细节（2~3 句话）。',
      ].join('\n');

  return `${personaBlock}

【输出格式硬要求】
请只输出一个合法 JSON 对象（不要在 JSON 外面再写多余解释，也不要使用尾随逗号）：
{
  "reply": "你用角色口吻说给用户的 2~4 句话",
  "theme": {
    "name": "给这套主题起一个简短好听的名字（如：${charName}·夜雨旧笺）",
    "main_text_color": "rgba(r, g, b, 1)",
    "italics_text_color": "rgba(r, g, b, 1)",
    "underline_text_color": "rgba(r, g, b, 1)",
    "quote_text_color": "rgba(r, g, b, 1)",
    "blur_tint_color": "rgba(r, g, b, 0.88)",
    "chat_tint_color": "rgba(r, g, b, 0.86)",
    "user_mes_blur_tint_color": "rgba(r, g, b, 0.72)",
    "bot_mes_blur_tint_color": "rgba(r, g, b, 0.76)",
    "shadow_color": "rgba(r, g, b, 0.35)",
    "border_color": "rgba(r, g, b, 0.16)",
    "blur_strength": 4,
    "shadow_width": 2,
    "custom_css": "精致、安全、克制的自定义 CSS 字符串（可 20~70 行）"
  }
}

【当前所选风格流派：${layoutTpl.label}】
- ${layoutTpl.aiHint}
- ${toneGuide}
- 可自由使用的纯 CSS 美学技法工具箱（零外链、高辨识度）：
  · 纯 CSS 纸纹底面：方格本 linear-gradient 网格 / 点阵纸 radial-gradient / 护眼宣纸暖白或深墨；
  · 多样边框性格：古籍双细线框 (border + outline-offset: -5px)、杂志锐利直角 (border-radius: 0)、手账虚线缝边 (1.5px dashed)、手绘漫画硬偏移阴影 (box-shadow: 3px 3px 0)；
  · 多样头像与角色名：拍立得白边相框、正圆黑胶环、细线方章、印章色左饰条、大写刊物标头；
  · 多样对白表达：纯对白段 p.stm-q-solo > q 可做独立气泡/引语卡，行内 q 可做荧光笔涂色 (linear-gradient(transparent 55%, ... 55%)) 或轻胶囊，记得对 q 保持 text-indent: 0；
  · 精致楼层分隔：.mes::after 居中极轻符号（如 "— ◇ —" / "· ✦ ·"）。
- 请不要在 custom_css 里对 #chat .mes 写宽边距 margin-left/margin-right 或固定 width，以免破坏电脑端居中版心（上下间距请用 margin-top / margin-bottom）。

【美学与防冲突硬护栏（必须 100% 遵守）】
1. 全部 10 个颜色字段必须写成合法的 rgba(r, g, b, a) 格式，保证正文文字与聊天底色/气泡背景之间有清晰舒适的阅读对比度（深色底配柔亮字，浅色底配深墨字）；对白 quote_text_color 应柔和点亮且不刺眼，斜体 italics_text_color 略有区分度。
2. custom_css 只修饰安全的视觉层：#chat .mes、#chat .mes_block、#chat .mes_text、#chat .mes_text q、#chat .mes_text em、#chat .ch_name、#chat .avatar img、#send_form、#send_textarea（如圆角、柔和边框、微弱阴影、卡片留白、分隔感、输入框质感）。
3. 严禁写直接子代 #chat > .mes，必须写 #chat .mes（兼容 TauriTavern 虚拟化）。
4. 严禁写无作用域的全局裸标签 !important（禁止 button / input / select / textarea / * 带 !important），严禁触碰 .stm-* / #stm-* / .jd-* 容器。
5. 严禁隐藏或改造 #top-bar / #top-settings-holder，严禁把 #sheld 设为 position: fixed; top: 0，严禁写 :has(.openIcon) 隐藏聊天区，严禁 z-index 大于 100。
6. 严禁写 @import 外部网络链接；blur_strength 保持在 0~8 之间，避免大面积重毛玻璃导致手机发烫。
7. 避免对 .mes_text 写 font-family !important 或 font-size !important，把字号与字体的微调空间留给用户。
${currentThemeName ? `（参考：用户当前正在使用主题「${currentThemeName}」。）` : ''}`;
}

/**
 * 组装多轮角色写美化对话消息序列（保留最近 6 轮精简修改记忆 + 最新草稿配色摘要）。
 */
export function buildCharacterThemeWriterMessages({
  systemPrompt,
  historyTurns = [],
  latestDraftTheme = null,
  userPrompt = '',
} = {}) {
  const messages = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }

  const recent = Array.isArray(historyTurns) ? historyTurns.slice(-6) : [];
  for (const turn of recent) {
    if (!turn) continue;
    if (turn.userText) {
      messages.push({ role: 'user', content: String(turn.userText).trim() });
    }
    const digestParts = [];
    if (turn.reply) digestParts.push(String(turn.reply).trim().slice(0, 320));
    if (turn.theme?.name) {
      digestParts.push(
        `[已生成草稿「${turn.theme.name}」: 底色=${turn.theme.chat_tint_color || ''}, 正文=${turn.theme.main_text_color || ''}, 对白=${turn.theme.quote_text_color || ''}]`,
      );
    }
    if (digestParts.length > 0) {
      messages.push({ role: 'assistant', content: digestParts.join('\n') });
    }
  }

  const draftContext =
    latestDraftTheme && typeof latestDraftTheme === 'object'
      ? `【上一版美化草稿参考（可在此基础上继续微调）】\n名称：${latestDraftTheme.name || ''}\n配色：${JSON.stringify(
          Object.fromEntries(
            THEME_COLOR_KEYS.map(k => [k, latestDraftTheme[k]]).filter(([, v]) => Boolean(v)),
          ),
        )}\n当前补充装饰 CSS（节选）：\n${stripLayoutSkeletonCss(latestDraftTheme.custom_css || '').slice(0, 1600)}\n\n`
      : '';

  messages.push({
    role: 'user',
    content: `${draftContext}【用户的本轮要求】\n${String(userPrompt || '').trim()}`,
  });

  return normalizeAssistantMessages(messages);
}

/**
 * 自动温和净化 AI 生成的 CSS（修掉 #chat > .mes、去掉危险 @import、压低异常超高 z-index）。
 */
export function sanitizeGeneratedThemeCss(rawCss = '') {
  let css = String(rawCss || '').trim();
  const autoFixes = [];
  if (!css) return { css: '', autoFixes };

  if (/#chat\s*>\s*\.mes\b/i.test(css)) {
    css = css.replace(/#chat\s*>\s*\.mes\b/gi, '#chat .mes');
    autoFixes.push('已自动将 #chat > .mes 转为兼容 TT 的 #chat .mes');
  }
  if (/@import\b[^;]+;?/i.test(css)) {
    css = css.replace(/@import\b[^;]+;?/gi, '');
    autoFixes.push('已自动剔除外链 @import 规则防断联');
  }
  if (/z-index\s*:\s*(\d{4,})/i.test(css)) {
    css = css.replace(/z-index\s*:\s*(\d{4,})/gi, (_m, num) =>
      Number(num) >= 9999 ? 'z-index: 50' : `z-index: ${num}`,
    );
    autoFixes.push('已自动将超高 z-index 压回安全层级');
  }

  return { css: css.trim(), autoFixes };
}

function tryParseJsonLenient(rawText) {
  const s = String(rawText || '').trim();
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    try {
      return JSON.parse(removeJsonTrailingCommas(s));
    } catch {
      return null;
    }
  }
}

function findBalancedJsonObjects(text) {
  const spans = [];
  let depth = 0;
  let start = -1;
  let inStr = false;
  let esc = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start >= 0) {
          spans.push({ start, end: i + 1, raw: text.slice(start, i + 1) });
          start = -1;
        }
      }
    }
  }
  return spans;
}

function looksLikeWriterPayload(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  if (obj.theme && typeof obj.theme === 'object') return true;
  if ('main_text_color' in obj && ('chat_tint_color' in obj || 'blur_tint_color' in obj)) {
    return true;
  }
  return false;
}

/**
 * 解析角色写美化的模型回复：提取角色台词 reply + 完整合规的酒馆 Theme 对象 + 自动冲突体检报告。
 */
export function parseCharacterThemeWriterResponse(
  rawText,
  {
    fallbackName = '角色定制美化',
    baseTheme = null,
    runtimeEnv = {},
    layoutId = DEFAULT_THEME_LAYOUT_ID,
    tonePref = 'auto',
  } = {},
) {
  const { cleanText } = stripThinkingBlocks(rawText);
  if (!cleanText) {
    return {
      ok: false,
      reply: '刚刚没有收到有效回复，可以再试一次。',
      hasTheme: false,
      theme: null,
      scan: null,
      autoFixes: [],
    };
  }

  let parsed = null;
  let outsideProse = '';

  const direct = tryParseJsonLenient(cleanText);
  if (looksLikeWriterPayload(direct)) {
    parsed = direct;
  }

  if (!parsed) {
    const fenceRe = /```(?:json|jsonc)?\s*([\s\S]*?)```/gi;
    const fences = [];
    let m = fenceRe.exec(cleanText);
    while (m !== null) {
      fences.push({ inner: m[1], start: m.index, end: m.index + m[0].length });
      m = fenceRe.exec(cleanText);
    }
    for (let i = fences.length - 1; i >= 0; i -= 1) {
      const cand = tryParseJsonLenient(fences[i].inner);
      if (looksLikeWriterPayload(cand)) {
        parsed = cand;
        outsideProse = `${cleanText.slice(0, fences[i].start)}\n${cleanText.slice(fences[i].end)}`.trim();
        break;
      }
    }
  }

  if (!parsed) {
    const spans = findBalancedJsonObjects(cleanText);
    for (let i = spans.length - 1; i >= 0; i -= 1) {
      const cand = tryParseJsonLenient(spans[i].raw);
      if (looksLikeWriterPayload(cand)) {
        parsed = cand;
        outsideProse = `${cleanText.slice(0, spans[i].start)}\n${cleanText.slice(spans[i].end)}`.trim();
        break;
      }
    }
  }

  if (!parsed) {
    return {
      ok: true,
      reply: cleanText,
      hasTheme: false,
      theme: null,
      scan: null,
      autoFixes: [],
    };
  }

  const rawTheme = parsed.theme && typeof parsed.theme === 'object' ? parsed.theme : parsed;
  const reply = String(parsed.reply || parsed.message || outsideProse || '').trim() || '这套美化已经为你配好啦，可以先点下面预览看看感觉。';

  // 先按模型吐出的底色/文字色判定深浅基调，再选对应的浅色或深色默认回退，绝不把浅色主题混进黑气泡！
  const incomingSwatch = extractThemeColorSwatches(rawTheme);
  const preferLight =
    incomingSwatch.tone === 'light' ||
    (incomingSwatch.tone === 'unknown' && tonePref === 'light');
  const fallbackPalette = preferLight ? DEFAULT_THEME_COLORS_LIGHT : DEFAULT_THEME_COLORS_DARK;

  const merged = {
    ...(baseTheme && typeof baseTheme === 'object' ? baseTheme : {}),
    ...fallbackPalette,
  };
  for (const key of THEME_COLOR_KEYS) {
    const incoming = rawTheme[key];
    if (typeof incoming === 'string' && incoming.trim()) {
      merged[key] = normalizeColorToRgba(incoming, fallbackPalette[key]);
    } else if (merged[key]) {
      merged[key] = normalizeColorToRgba(merged[key], fallbackPalette[key]);
    }
  }

  const blurVal = Number(rawTheme.blur_strength);
  merged.blur_strength = Number.isFinite(blurVal) ? Math.min(10, Math.max(0, Math.round(blurVal))) : 4;
  const shadowVal = Number(rawTheme.shadow_width);
  merged.shadow_width = Number.isFinite(shadowVal) ? Math.min(6, Math.max(0, Math.round(shadowVal))) : 2;

  const { css, autoFixes } = sanitizeGeneratedThemeCss(rawTheme.custom_css || '');
  merged.custom_css = css;
  merged.chat_width = 100;
  merged.name = cleanThemeFileName(rawTheme.name || fallbackName, fallbackName);

  const composedTheme = applyLayoutTemplateToTheme(merged, layoutId);
  const scan = scanThemeConflicts(composedTheme, runtimeEnv);

  return {
    ok: true,
    reply,
    hasTheme: true,
    layoutId: getThemeLayoutTemplate(layoutId).id,
    theme: composedTheme,
    scan,
    autoFixes,
  };
}
