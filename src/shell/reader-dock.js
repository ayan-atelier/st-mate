/**
 * ST伴侣 (st-mate) · 与酒馆主栏等宽的顶栏下拉「页面排版与背景」抽屉 (.stm-reader-dock)
 * 严格遵循用户四段式清爽结构（零多余标题栏、少即是多）：
 * 1. 文字排版：字号 (A- 16 +A) · 边距 (小 - 6 + 大) · 首行 (顶格 / 缩进) · 行距 (紧 - 2.0 + 松)
 * 2. 背景图：角色图 · 自定义（支持本地图库自由框选裁切 + 图床直链）· 原版 + 无框扁平亮度 / 清晰度双滑杆
 * 3. 文字样式：经典搭配按需展开（深底/浅底成套美学配方，绝不篡改背景）+ 正文 · 对话 · 内心内联低饱和调色、荧光笔/虚线装饰款式与底纹自选色
 * 4. 其它：字体切换 · 隐去头像 · 无框书页 · 右滑重Roll开关（直连酒馆底层 power_user.gestures）
 */

import { computeDockContentBounds, hasActiveChatSelection } from '../core/env.js?v=1.0.8';
import { createDesktopDockController } from '../core/desktop-dock-layout.js?v=1.1.21';
import { svgMarkup } from '../core/icons.js?v=1.0.34';
import { clearLocalFontFile, saveLocalFontFile } from '../core/local-font-store.js?v=1.1.1';
import {
  LOCAL_FONT_SENTINEL,
  LOCAL_GLOBAL_FONT_SENTINEL,
  LOCAL_QUOTE_FONT_SENTINEL,
  LOCAL_SAVED_FONT_PREFIX,
  MAX_SAVED_CUSTOM_FONTS,
  MAX_THEME_GROUPS,
  SYSTEM_FONT_PREFIX,
  hexLuminance,
  inferSavedFontLabel,
  normalizeCustomFontUrl,
  normalizeDayNightAuto,
  parseHexColorInput,
  sanitizeAssetUrl,
  sanitizeHexColor,
} from '../core/schema.js?v=1.1.69';
import { warmBuiltinFontPreconnect } from './atmosphere.js?v=1.1.55';
import {
  closeAllNativeDrawers,
  getCurrentEntityMeta,
  getSwipeGesturesEnabled,
  isExternalFloatingOverlayTarget,
  setSwipeGesturesEnabled,
  toastMessage,
  uploadBackgroundAsset,
} from './host-actions.js?v=1.0.64';
import { openImageCropDialog } from './image-cropper.js?v=1.1.54';
import {
  HOST_TRANSPARENT_BACKGROUND_FILE,
  applyDayNightProfileNow,
  bindCurrentAppearanceToEntity,
  buildHostBackgroundThumbUrl,
  buildHostBackgroundUrlPath,
  captureDayNightProfile,
  clearDayNightProfile,
  collectOtherThemesUsingCompanion,
  createThemeGroup,
  deleteThemeGroup,
  fetchHostBackgroundLibrary,
  formatCompanionSyncToastNote,
  formatHostBackgroundLabel,
  getAppearanceBindingForEntity,
  getHostThemeState,
  getThemeCompanionBinding,
  isTransparentPlaceholderBackground,
  primeHostBackgroundsModule,
  primeHostPowerUserModule,
  primeHostWindowBackdropModule,
  readCurrentHostBackground,
  readHostBackgroundLibraryFromDom,
  readHostGlobalRegexScripts,
  readHostTavernHelperGlobalScripts,
  reapplyBoundAppearanceForEntity,
  recordManualGlobalThemeSwitch,
  renameThemeGroup,
  resolveDayNightPeriod,
  resolveEffectiveThemeGroups,
  selectHostThemeByName,
  setBoundThemeForEntity,
  setThemeCompanionAutoSync,
  setThemeCompanionBackground,
  syncBoundVibeEditIfActive,
  syncThemeCompanionsForActiveTheme,
  toggleFavoriteTheme,
  toggleThemeCompanionRegex,
  toggleThemeCompanionScript,
  toggleThemeInGroup,
  unbindAppearanceForEntity,
} from '../modules/theme-binding.js?v=1.1.66';
import {
  buildActiveThemeSnapshotFromContext,
  deleteThemeFromHost,
  exportThemeToFile,
  fetchHostThemeCatalog,
  parseThemeJsonFileText,
  renameThemeInHost,
  saveThemeToHost,
} from '../modules/theme-studio-backend.js?v=1.1.69';
import {
  TRANSPARENT_PIXEL_DATA_URI,
  applyIllustrationReplacements,
  clearThemeIllustrationBackup,
  readThemeIllustrationBackups,
  recordThemeIllustrationBackup,
  sanitizeIllustrationUrl,
  scanThemeCssIllustrations,
  uploadThemeIllustrationFile,
} from '../modules/theme-illustrations.js?v=1.1.69';
import { readSmartGroupsThemeGroups } from '../modules/preset-backend.js?v=1.1.24';

const FONT_OPTIONS = Object.freeze([
  { id: 'default', shortLabel: '默认', label: '跟随原美化', hint: '使用当前酒馆美化主题自带字体' },
  { id: 'huiwen', shortLabel: '汇文', label: '汇文明朝', hint: '民国铅字复古明朝，古风与书卷长文皆宜' },
  { id: 'oldsong', shortLabel: '老宋', label: '京华老宋', hint: '复古旧书铅印老宋体，古风奇幻与厚重叙事出众' },
  { id: 'serif', shortLabel: '宋体', label: '书卷宋体', hint: '思源宋体，经典端庄的现代出版长文宋体' },
  { id: 'fangsong', shortLabel: '仿宋', label: '朱雀仿宋', hint: '清秀雅致的开源仿宋体，适合古风、书信与公文感' },
  { id: 'kai', shortLabel: '楷体', label: '温润楷体', hint: '霞鹜文楷，温润柔和的手写感书卷楷体' },
  { id: 'zhenkai', shortLabel: '臻楷', label: '霞鹜臻楷', hint: '秀逸传统书法风楷书，古意更浓' },
  { id: 'sans', shortLabel: '黑体', label: '清爽黑体', hint: '零等待调用系统无衬线黑体，清爽利落' },
  { id: 'xihei', shortLabel: '晰黑', label: '霞鹜新晰黑', hint: '精致现代无衬线阅读黑体，都市科幻耐看不累眼' },
  { id: 'yuan', shortLabel: '圆体', label: '霞鹜圆体', hint: '霞鹜 975 圆体，小屏清晰护眼的柔和圆体' },
  { id: 'round', shortLabel: '全圆', label: '寒蝉全圆', hint: '软萌饱满的全圆字形，轻松日常与甜文很搭' },
  { id: 'xiaolai', shortLabel: '小赖', label: '小赖手写', hint: '温暖可爱的手写笔记体，校园与手帐感十足' },
  { id: 'yozai', shortLabel: '悠哉', label: '悠哉手写', hint: '清秀细笔日常手写体，轻柔自然不花哨' },
  { id: 'marker', shortLabel: '漫黑', label: '霞鹜漫黑', hint: '清朗活泼的手绘漫黑体，适合轻小说与现代对话' },
  { id: 'custom', shortLabel: '自定义', label: '自定义字体', hint: '支持在线字体链接、导入本地 .ttf/.otf/.woff2 或系统字体名' },
]);

const GLOBAL_FONT_OPTIONS = Object.freeze([
  { id: 'default', shortLabel: '默认', label: '跟随原美化', hint: '使用当前酒馆美化主题自带界面字体' },
  { id: 'follow_body', shortLabel: '同正文', label: '跟随正文', hint: '让酒馆顶栏、抽屉、菜单与输入框自动跟随上方正文字体' },
  ...FONT_OPTIONS.slice(1),
]);

const QUOTE_FONT_OPTIONS = Object.freeze([
  { id: 'default', shortLabel: '同正文', label: '跟随正文', hint: '引号对话默认沿用正文字体或原美化字体' },
  ...FONT_OPTIONS.slice(1),
]);

export const TEXT_COLOR_SLOTS = Object.freeze([
  {
    id: 'body',
    key: 'bodyColor',
    label: '正文',
    cssVar: '--SmartThemeBodyColor',
    fallbackHex: '#ece8df',
    supportsDeco: false,
    hint: '点击展开叙述正文低饱和色板',
  },
  {
    id: 'quote',
    key: 'quoteColor',
    styleKey: 'quoteStyle',
    markKey: 'quoteMarkColor',
    boldKey: 'quoteBold',
    glowKey: 'quoteGlow',
    glowColorKey: 'quoteGlowColor',
    label: '对话',
    cssVar: '--SmartThemeQuoteColor',
    fallbackHex: '#d4b98c',
    supportsDeco: true,
    hint: '点击展开引号对话（“…”）调色、加粗、发光、荧光笔与下划线款式',
  },
  {
    id: 'em',
    key: 'emColor',
    styleKey: 'emStyle',
    markKey: 'emMarkColor',
    italicKey: 'emItalic',
    label: '内心',
    cssVar: '--SmartThemeEmColor',
    fallbackHex: '#a6a095',
    supportsDeco: true,
    hint: '点击展开内心独白（*…*）调色、装饰款式与正斜体切换',
  },
]);

export const TEXT_PALETTE_GROUPS = Object.freeze({
  dark: Object.freeze([
    { hex: '#ece8df', name: '柔霜白' },
    { hex: '#e2caa5', name: '暖杏金' },
    { hex: '#9db4c4', name: '雾霭蓝' },
    { hex: '#a5bda8', name: '鼠尾草' },
    { hex: '#cfa5a5', name: '干枯玫瑰' },
    { hex: '#b8aac9', name: '浅檀紫' },
    { hex: '#c8b89d', name: '燕麦米' },
    { hex: '#9da3ae', name: '月影灰' },
  ]),
  light: Object.freeze([
    { hex: '#262422', name: '浓墨黑' },
    { hex: '#3d6082', name: '晴空雾蓝' },
    { hex: '#5d6b54', name: '草木灰绿' },
    { hex: '#7a4b3a', name: '檀木褐' },
    { hex: '#845659', name: '豆沙胭脂' },
    { hex: '#635975', name: '暮山紫' },
    { hex: '#6b655e', name: '松烟灰' },
    { hex: '#4b6b66', name: '青瓷绿' },
  ]),
});

export const TEXT_DECO_OPTIONS = Object.freeze([
  { id: 'none', shortLabel: '', label: '纯色' },
  { id: 'marker', shortLabel: '荧光', label: '半截荧光笔' },
  { id: 'dashed', shortLabel: '虚线', label: '细虚线' },
  { id: 'solid', shortLabel: '实线', label: '微距实线' },
  { id: 'wavy', shortLabel: '波浪', label: '柔和波浪' },
  { id: 'mist', shortLabel: '柔雾', label: '柔雾底框' },
]);

export const TEXT_MARKER_SWATCHES = Object.freeze([
  { hex: '', name: '同字色' },
  { hex: '#ffffff', name: '凝脂白' },
  { hex: '#dcebf7', name: '冰透蓝' },
  { hex: '#f7dfe6', name: '樱雾粉' },
  { hex: '#f5ebd1', name: '奶油杏' },
  { hex: '#dfece2', name: '薄荷雾' },
  { hex: '#e6dff2', name: '烟熏紫' },
]);

export const TEXT_STYLE_RECIPES = Object.freeze([
  {
    id: 'night_gold',
    tone: 'dark',
    label: '静夜暖金',
    title: '深底经典：柔霜白正文 · 暖杏金对话 · 月影灰内心',
    bodyColor: '#ece8df',
    quoteColor: '#e2caa5',
    quoteStyle: 'none',
    quoteMarkColor: '',
    emColor: '#9da3ae',
    emStyle: 'none',
    emMarkColor: '',
    emItalic: 'default',
  },
  {
    id: 'night_glow',
    tone: 'dark',
    label: '暗夜流萤',
    title: '深底清冷：柔霜白正文 · 雾霭蓝荧光对话 · 浅檀紫虚线内心',
    bodyColor: '#ece8df',
    quoteColor: '#9db4c4',
    quoteStyle: 'marker',
    quoteMarkColor: '',
    emColor: '#b8aac9',
    emStyle: 'dashed',
    emMarkColor: '',
    emItalic: 'normal',
  },
  {
    id: 'night_rose',
    tone: 'dark',
    label: '晚樱微醺',
    title: '深底温柔：柔霜白正文 · 干枯玫瑰细虚线对话 · 月影灰正体内心',
    bodyColor: '#ece8df',
    quoteColor: '#cfa5a5',
    quoteStyle: 'dashed',
    quoteMarkColor: '',
    emColor: '#9da3ae',
    emStyle: 'none',
    emMarkColor: '',
    emItalic: 'normal',
  },
  {
    id: 'night_sage',
    tone: 'dark',
    label: '竹影清霜',
    title: '深底护眼：柔霜白正文 · 鼠尾草荧光对话 · 燕麦米正体内心',
    bodyColor: '#ece8df',
    quoteColor: '#a5bda8',
    quoteStyle: 'marker',
    quoteMarkColor: '',
    emColor: '#c8b89d',
    emStyle: 'none',
    emMarkColor: '',
    emItalic: 'normal',
  },
  {
    id: 'dream_sky',
    tone: 'light',
    label: '晴空梦幻',
    title: '浅雾底图绝配：浓墨正文 · 晴空雾蓝字配凝脂白荧光笔 · 松烟灰正体内心',
    bodyColor: '#262422',
    quoteColor: '#3d6082',
    quoteStyle: 'marker',
    quoteMarkColor: '#ffffff',
    emColor: '#6b655e',
    emStyle: 'none',
    emMarkColor: '',
    emItalic: 'normal',
  },
  {
    id: 'summer_sage',
    tone: 'light',
    label: '草木盛夏',
    title: '清新书页：浓墨正文 · 草木灰绿半截荧光对话 · 松烟灰正体内心',
    bodyColor: '#262422',
    quoteColor: '#5d6b54',
    quoteStyle: 'marker',
    quoteMarkColor: '',
    emColor: '#6b655e',
    emStyle: 'none',
    emMarkColor: '',
    emItalic: 'normal',
  },
  {
    id: 'rain_book',
    tone: 'light',
    label: '雨夜书卷',
    title: '文艺纸书：浓墨正文 · 晴空雾蓝细虚线对话 · 松烟灰正体内心',
    bodyColor: '#262422',
    quoteColor: '#3d6082',
    quoteStyle: 'dashed',
    quoteMarkColor: '',
    emColor: '#6b655e',
    emStyle: 'none',
    emMarkColor: '',
    emItalic: 'normal',
  },
  {
    id: 'sakura_note',
    tone: 'light',
    label: '樱雾手账',
    title: '温柔手账：浓墨正文 · 豆沙胭脂字配樱雾粉荧光笔 · 暮山紫细虚线内心',
    bodyColor: '#262422',
    quoteColor: '#845659',
    quoteStyle: 'marker',
    quoteMarkColor: '#f7dfe6',
    emColor: '#635975',
    emStyle: 'dashed',
    emMarkColor: '',
    emItalic: 'normal',
  },
]);

export const TEXT_COLOR_PRESETS = TEXT_STYLE_RECIPES;

function cssColorToHex(raw, fallbackHex = '#ece8df') {
  const direct = sanitizeHexColor(raw);
  if (direct) return direct;
  if (typeof raw === 'string') {
    const m = raw.match(/rgba?\(\s*(\d+)\D+(\d+)\D+(\d+)/i);
    if (m) {
      const toHex = n =>
        Math.min(255, Math.max(0, Math.round(Number(n) || 0)))
          .toString(16)
          .padStart(2, '0');
      return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
    }
  }
  return fallbackHex;
}

function resolveThemeColorHex(doc, cssVar, fallbackHex) {
  try {
    const rootVal =
      globalThis.getComputedStyle?.(doc.documentElement)?.getPropertyValue?.(cssVar)?.trim() ||
      doc?.documentElement?.style?.getPropertyValue?.(cssVar)?.trim();
    if (rootVal) return cssColorToHex(rootVal, fallbackHex);
    const bodyVal =
      globalThis.getComputedStyle?.(doc.body)?.getPropertyValue?.(cssVar)?.trim() ||
      doc?.body?.style?.getPropertyValue?.(cssVar)?.trim();
    if (bodyVal) return cssColorToHex(bodyVal, fallbackHex);
  } catch {
    // ignore
  }
  return fallbackHex;
}

function detectDocLightInk(doc) {
  try {
    const sample = doc?.getElementById?.('chat') || doc?.body;
    const color = globalThis.getComputedStyle?.(sample)?.color || '';
    const m = color.match(/rgba?\(\s*(\d+)\D+(\d+)\D+(\d+)/i);
    if (!m) return false;
    const lum = (0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3])) / 255;
    return lum < 0.42;
  } catch {
    return false;
  }
}

export function inferSmartPaletteTone(doc, vibe) {
  const isLightTheme = detectDocLightInk(doc);
  if (vibe.backdropMode !== 'theme') {
    if (Number(vibe.backdropBrightness) >= 68) return 'light';
    if (!isLightTheme && Number(vibe.backdropBrightness) <= 58) return 'dark';
  }
  const bodyLum = hexLuminance(vibe.bodyColor);
  if (bodyLum >= 0) {
    return bodyLum < 0.45 ? 'light' : 'dark';
  }
  return isLightTheme ? 'light' : 'dark';
}

function matchStyleRecipeFields(vibe, r) {
  return (
    (vibe.bodyColor || '') === (r.bodyColor || '') &&
    (vibe.quoteColor || '') === (r.quoteColor || '') &&
    (vibe.quoteStyle || 'none') === (r.quoteStyle || 'none') &&
    (vibe.quoteMarkColor || '') === (r.quoteMarkColor || '') &&
    Boolean(vibe.quoteBold) === Boolean(r.quoteBold) &&
    Boolean(vibe.quoteGlow) === Boolean(r.quoteGlow) &&
    (vibe.quoteGlow ? vibe.quoteGlowColor || '' : '') ===
      (r.quoteGlow ? r.quoteGlowColor || '' : '') &&
    (vibe.emColor || '') === (r.emColor || '') &&
    (vibe.emStyle || 'none') === (r.emStyle || 'none') &&
    (vibe.emMarkColor || '') === (r.emMarkColor || '') &&
    (vibe.emItalic || 'default') === (r.emItalic || 'default')
  );
}

function matchActiveStyleRecipe(vibe, customRecipes = []) {
  const customList = Array.isArray(customRecipes) ? customRecipes : [];
  return (
    customList.find(r => r && matchStyleRecipeFields(vibe, r)) ||
    TEXT_STYLE_RECIPES.find(r => matchStyleRecipeFields(vibe, r)) ||
    null
  );
}

/**
 * 将当前 Aa「文字样式」捕获为可复用的深底/浅底自定义搭配对象。
 * 若用户尚未单调过任何文字样式（全字段默认），自动采样当前美化主题的实渲染字色，方便直接把心仪主题的文字配色存下来跨主题复用。
 */
export function buildCustomTextRecipeSnapshot(
  doc,
  vibe = {},
  { label = '', tone = 'dark', id = '' } = {},
) {
  const cleanLabel = String(label || '').trim().slice(0, 24);
  if (!cleanLabel) return null;
  const cleanTone = tone === 'light' ? 'light' : 'dark';
  const cleanId =
    typeof id === 'string' && /^[a-z0-9_-]{1,64}$/i.test(id.trim())
      ? id.trim()
      : `usr_recipe_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const fromDefault = isDefaultTextStyle(vibe);
  const bodyColor = fromDefault
    ? resolveThemeColorHex(doc, '--SmartThemeBodyColor', cleanTone === 'light' ? '#262422' : '#ece8df')
    : sanitizeHexColor(vibe.bodyColor);
  const quoteColor = fromDefault
    ? resolveThemeColorHex(doc, '--SmartThemeQuoteColor', cleanTone === 'light' ? '#3d6082' : '#e2caa5')
    : sanitizeHexColor(vibe.quoteColor);
  const emColor = fromDefault
    ? resolveThemeColorHex(doc, '--SmartThemeEmColor', cleanTone === 'light' ? '#6b655e' : '#9da3ae')
    : sanitizeHexColor(vibe.emColor);

  return {
    id: cleanId,
    tone: cleanTone,
    label: cleanLabel,
    bodyColor,
    quoteColor,
    quoteStyle: vibe.quoteStyle || 'none',
    quoteMarkColor: sanitizeHexColor(vibe.quoteMarkColor),
    quoteBold: Boolean(vibe.quoteBold),
    quoteGlow: Boolean(vibe.quoteGlow),
    quoteGlowColor: sanitizeHexColor(vibe.quoteGlowColor),
    emColor,
    emStyle: vibe.emStyle || 'none',
    emMarkColor: sanitizeHexColor(vibe.emMarkColor),
    emItalic: vibe.emItalic || 'default',
  };
}

export function upsertCustomTextRecipe(existingList = [], nextRecipe = null) {
  if (!nextRecipe || !nextRecipe.label) {
    return { recipes: Array.isArray(existingList) ? [...existingList] : [], saved: null, action: 'noop' };
  }
  const list = Array.isArray(existingList) ? existingList.map(r => ({ ...r })) : [];
  const normLabel = nextRecipe.label.trim().toLowerCase();
  const matchIdx = list.findIndex(
    r => r && r.tone === nextRecipe.tone && String(r.label || '').trim().toLowerCase() === normLabel,
  );
  if (matchIdx >= 0) {
    const updated = { ...nextRecipe, id: list[matchIdx].id };
    list[matchIdx] = updated;
    return { recipes: list.slice(0, 40), saved: updated, action: 'updated' };
  }
  const nextList = [...list, { ...nextRecipe }].slice(-40);
  return { recipes: nextList, saved: nextRecipe, action: 'added' };
}

export function removeCustomTextRecipe(existingList = [], recipeId = '') {
  const cleanId = String(recipeId || '').trim();
  const list = Array.isArray(existingList) ? existingList : [];
  if (!cleanId) return { recipes: [...list], removed: null };
  let removed = null;
  const next = [];
  for (const item of list) {
    if (item && item.id === cleanId) {
      removed = item;
    } else if (item) {
      next.push({ ...item });
    }
  }
  return { recipes: next, removed };
}

function isDefaultTextStyle(vibe) {
  return (
    !vibe.bodyColor &&
    !vibe.quoteColor &&
    (!vibe.quoteStyle || vibe.quoteStyle === 'none') &&
    !vibe.quoteMarkColor &&
    !vibe.quoteBold &&
    !vibe.quoteGlow &&
    !vibe.emColor &&
    (!vibe.emStyle || vibe.emStyle === 'none') &&
    !vibe.emMarkColor &&
    (!vibe.emItalic || vibe.emItalic === 'default')
  );
}

export function createReaderDock({
  getContext,
  store,
  baselineTracker = null,
  onPreviewAtmosphere,
  onApplyCustomFont = null,
  onAppearanceChanged = null,
  onDayNightConfigChanged = null,
  onOpenThemeStudio = null,
  onOpenStateChange,
  onToggleAutoScroll = null,
  isAutoScrollActive = null,
  onDesktopLayoutChange = null,
}) {
  let dockEl = null;
  let bodyEl = null;
  let purePillBtn = null;
  let isOpen = false;

  const desktopLayout = createDesktopDockController({
    dockId: 'reader',
    title: '排版与背景',
    preferredSide: 'right',
    store,
    getDockEl: () => dockEl,
    isOpen: () => isOpen,
    onLayoutChange: layout => onDesktopLayoutChange?.(layout),
    onQuickSave: () => {
      toastMessage('排版与美化设置已实时保存', 'info');
    },
  });
  let activeTab = 'vibe'; // 'vibe' (排版与背景) | 'themes' (主题管理)
  let lastOpenedAt = 0;
  let fontDrawerOpen = false;
  let fontSplitDrawerOpen = false;
  const customFontSaveDrafts = {};
  let dayNightCardOpen = false;
  let styleTrayMode = 'none'; // 'none' | 'recipes' | 'body' | 'quote' | 'em'
  let manualPaletteTone = ''; // '' 跟随上方背景与主题智能联动 | 'dark' | 'light'
  let recipeCreateOpen = false;
  let recipeDraftName = '';
  let recipeDraftTone = ''; // '' 自动跟随当前明暗 | 'dark' | 'light'
  let showUrlInput = false;
  let busyUploading = false;
  let bindIncludeTheme = true;
  let bindIncludeVibe = true;
  // 主题管理页局部状态
  let themeSearchQuery = '';
  let activeThemeGroupFilter = 'all'; // 'all' | 'fav' | 'linked' | '__uncategorized__' | <groupId>
  let themeGroupManageOpen = false;
  let newThemeGroupDraft = '';
  let renamingThemeGroupId = '';
  let renameThemeGroupDraft = '';
  let batchAssignGroupId = '';
  let expandedGroupTheme = '';
  let quickNewGroupDraft = '';
  let expandedCompanionTheme = '';
  let expandedMoreTheme = '';
  let renamingThemeName = '';
  let renameThemeDraft = '';
  let confirmDeleteTheme = '';
  let themeImporting = false;
  const THEME_IMPORT_AUTO_APPLY_STORAGE_KEY = 'stm_theme_import_auto_apply_v1';
  let themeImportAutoApply = (() => {
    try {
      const saved = globalThis.localStorage?.getItem?.(THEME_IMPORT_AUTO_APPLY_STORAGE_KEY);
      if (saved === '0' || saved === 'false') return false;
    } catch {
      // ignore storage read error
    }
    return true;
  })();
  let cachedThemeCatalogMap = new Map();
  let companionScriptFilter = '';
  let companionRegexFilter = '';
  let cachedHostBgFiles = [];
  let hostBgFetchInFlight = false;
  // 美化插图一键替换面板状态
  let illustrationPanelOpen = false;
  let illustrationBusyKey = '';
  let illustrationDraftUrls = {};
  let illustrationCopyOpen = false;
  let illustrationCopyDraft = '';
  let themeBgPreloadAttempted = false;
  let themeCatalogFallbackInFlight = false;
  let themeCatalogFallbackAttempted = false;
  let themeListWrapEl = null;
  let previewRaf = 0;
  let boundsRaf = 0;
  let lastRenderedSignature = '';
  let pointerInsideDown = false;
  let pendingRefreshAfterPointerUp = false;
  const cleanups = [];

  function el(tag, className = '', text = '') {
    const node = globalThis.document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function scheduleLiveVibe(vibePatch) {
    store.update({ vibe: vibePatch }, { silent: true });
    syncBoundVibeEditIfActive({ getContext, store });
    if (!previewRaf) {
      const req = globalThis.requestAnimationFrame || (fn => setTimeout(fn, 16));
      previewRaf = req(() => {
        previewRaf = 0;
        onPreviewAtmosphere?.();
      });
    }
  }

  function commitVibe(vibePatch, { reRender = true, revealSelector = '' } = {}) {
    store.update({ vibe: vibePatch });
    syncBoundVibeEditIfActive({ getContext, store });
    if (reRender && isOpen) {
      renderBodyPreservingScroll({ revealSelector });
    }
  }

  /**
   * 与酒馆聊天主栏 (#sheld) 严格等宽居中对齐（与人设馆/原生抽屉视觉秩序完全一致；窄屏 <=1000px 自动铺满 100vw）。
   */
  function syncBoundsToSheldNow() {
    boundsRaf = 0;
    if (!dockEl || dockEl.hidden) return;
    const win = globalThis.window || globalThis;
    const doc = globalThis.document;
    if (!doc) return;

    const isNarrow = typeof win.innerWidth === 'number' && win.innerWidth <= 1000;
    if (isNarrow) {
      dockEl.style.removeProperty('--stm-dock-left');
      dockEl.style.removeProperty('--stm-dock-width');
      return;
    }

    const bounds = computeDockContentBounds(win, doc);
    if (bounds && bounds.width > 0) {
      dockEl.style.setProperty('--stm-dock-left', `${bounds.left}px`);
      dockEl.style.setProperty('--stm-dock-width', `${bounds.width}px`);
    }
    desktopLayout.applyGeometry();
  }

  function scheduleSheldBounds() {
    if (!isOpen || boundsRaf) return;
    const req = globalThis.requestAnimationFrame || (fn => setTimeout(fn, 16));
    boundsRaf = req(syncBoundsToSheldNow);
  }

  /**
   * 手绘稿同款步进滑轨控件：左步进键 (A- / 小- / 紧-) + 中间带实时数值的胶囊滑轨 + 右步进键 (+A / +大 / +松)
   */
  function makeStepPillControl({
    title,
    leftLabel,
    rightLabel,
    min,
    max,
    step,
    value,
    formatBadge,
    onStepLeft,
    onStepRight,
    onInput,
  }) {
    const cell = el('div', 'stm-type-cell');
    const head = el('div', 'stm-cell-head');
    head.append(el('span', 'stm-cell-label', title));
    cell.append(head);

    const pill = el('div', 'stm-wr-pill');

    const leftBtn = el('button', 'stm-wr-step', leftLabel);
    leftBtn.type = 'button';
    leftBtn.addEventListener('click', onStepLeft);

    const trackWrap = el('div', 'stm-wr-track-wrap');
    const range = el('input', 'stm-wr-range');
    range.type = 'range';
    range.min = String(min);
    range.max = String(max);
    range.step = String(step);
    range.value = String(value);
    range.setAttribute('aria-label', title);

    const badge = el('span', 'stm-wr-thumb-badge');
    const syncVisual = num => {
      const pct = max > min ? ((num - min) / (max - min)) * 100 : 0;
      trackWrap.style.setProperty('--stm-wr-pct', `${Math.min(100, Math.max(0, pct)).toFixed(1)}%`);
      badge.textContent = formatBadge(num);
    };
    syncVisual(value);

    range.addEventListener('input', () => {
      const num = Number(range.value);
      syncVisual(num);
      onInput(num);
    });

    trackWrap.append(range, badge);

    const rightBtn = el('button', 'stm-wr-step', rightLabel);
    rightBtn.type = 'button';
    rightBtn.addEventListener('click', onStepRight);

    pill.append(leftBtn, trackWrap, rightBtn);
    cell.append(pill);
    return cell;
  }

  function makePercentSlider({ label, min, max, value, onInput, onChange }) {
    const row = el('div', 'stm-flat-slider');
    const lblSpan = el('span', 'stm-mufy-label stm-flat-label', label);
    const valSpan = el('span', 'stm-mufy-val stm-flat-val', `${value}%`);

    const input = el('input', 'stm-mufy-range stm-flat-range');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = '1';
    input.value = String(value);
    input.setAttribute('aria-label', label);

    const syncFill = num => {
      const pct = max > min ? ((num - min) / (max - min)) * 100 : 0;
      input.style.setProperty('--stm-fill', `${pct.toFixed(1)}%`);
      valSpan.textContent = `${num}%`;
    };
    syncFill(value);

    input.addEventListener('input', () => {
      const num = Number(input.value);
      syncFill(num);
      onInput(num);
    });

    if (typeof onChange === 'function') {
      input.addEventListener('change', () => {
        onChange(Number(input.value));
      });
    }

    row.append(lblSpan, input, valSpan);
    return row;
  }

  async function handleCustomPickAndCrop(rawFile) {
    if (!rawFile || busyUploading) return;
    const doc = globalThis.document;
    const sheld = doc?.getElementById('sheld');
    const sRect = sheld?.getBoundingClientRect?.();
    const currentAspect =
      sRect && sRect.width > 0 && sRect.height > 0 ? sRect.width / sRect.height : 0.62;

    const isGif = String(rawFile.type || '').toLowerCase() === 'image/gif';
    const chosenFile = isGif
      ? rawFile
      : await openImageCropDialog({ file: rawFile, aspectRatio: currentAspect });

    if (!chosenFile) return;

    busyUploading = true;
    if (isOpen) renderBodyPreservingScroll();
    try {
      const relUrl = await uploadBackgroundAsset(chosenFile, getContext);
      const shortName = String(rawFile.name || '自定义背景').slice(0, 60);
      const curClarity = store.get().vibe.backdropClarity;
      commitVibe({
        backdropMode: 'custom',
        customBackdropUrl: relUrl,
        customBackdropName: shortName,
        // 若仍停留在旧版初始 55% 柔焦值，上传自定义新图时自动拉满 100% 原画清晰度
        ...(curClarity === 55 ? { backdropClarity: 100 } : {}),
      });
      toastMessage('自定义高清底图已生效', 'success');
    } catch (err) {
      toastMessage(err?.message || '底图上传失败', 'error');
    } finally {
      busyUploading = false;
      if (isOpen) renderBodyPreservingScroll();
    }
  }

  function makeInlineUrlRow({ initialValue = '', placeholder, buttonText = '确定', onApply }) {
    const row = el('div', 'stm-dock-url-row');
    const input = el('input', 'stm-dock-url-input');
    input.type = 'url';
    input.value = initialValue;
    input.placeholder = placeholder;
    const btn = el('button', 'stm-dock-url-btn', buttonText);
    btn.type = 'button';
    btn.addEventListener('click', () => onApply(input.value));
    input.addEventListener('keydown', evt => {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        onApply(input.value);
      }
    });
    row.append(input, btn);
    return row;
  }

  function updateAppearanceStudio(nextStudio, { reRender = true, silent = true } = {}) {
    store.update({ appearanceStudio: nextStudio }, { silent });
    onAppearanceChanged?.();
    if (reRender && isOpen) {
      renderBodyPreservingScroll();
    }
  }

  function renderTopNavTabs(doc, current, ctx) {
    const hostTheme = getHostThemeState({ getContext, doc });
    const nav = el('div', 'stm-reader-nav-tabs');
    nav.setAttribute('role', 'tablist');

    const tabs = [
      { id: 'vibe', icon: 'typography', label: '排版与背景', badge: '' },
      {
        id: 'themes',
        icon: 'palette',
        label: '主题管理',
        badge: hostTheme.themeNames.length > 0 ? String(hostTheme.themeNames.length) : '',
      },
    ];

    for (const tab of tabs) {
      const btn = el(
        'button',
        `stm-reader-nav-tab${activeTab === tab.id ? ' is-active' : ''}`,
      );
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(activeTab === tab.id));
      const iconSpan = el('span', 'stm-reader-nav-icon');
      iconSpan.innerHTML = svgMarkup(tab.icon);
      btn.append(iconSpan, el('span', '', tab.label));
      if (tab.badge) {
        btn.append(el('span', 'stm-reader-nav-count', tab.badge));
      }
      btn.addEventListener('click', () => {
        if (activeTab === tab.id) return;
        activeTab = tab.id;
        if (activeTab !== 'themes') {
          batchAssignGroupId = '';
        }
        renderBody();
        if (bodyEl) bodyEl.scrollTop = 0;
      });
      nav.append(btn);
    }

    const navRow = el('div', 'stm-reader-nav-row');
    const closeBtn = el('button', 'stm-dock-close-btn stm-reader-dock-close');
    closeBtn.type = 'button';
    closeBtn.title = '收起面板';
    closeBtn.setAttribute('aria-label', '收起页面排版与背景');
    closeBtn.innerHTML = svgMarkup('close');
    closeBtn.addEventListener('click', () => close());
    navRow.append(nav, closeBtn);
    return navRow;
  }

  function renderThemeListOnly() {
    const wrap = themeListWrapEl;
    const doc = globalThis.document;
    if (!wrap || !doc) return;
    wrap.replaceChildren();

    const current = store.get();
    const ctx = getContext?.();
    const studio = current.appearanceStudio || {};
    const hostTheme = getHostThemeState({ getContext, doc });
    const entityMeta = getCurrentEntityMeta(ctx);
    const charBinding = entityMeta?.active ? getAppearanceBindingForEntity(studio, ctx) : null;
    const smartGroupsFallback = readSmartGroupsThemeGroups(ctx, hostTheme.themeNames);
    const groupsState = resolveEffectiveThemeGroups({
      appearanceStudio: studio,
      themeNames: hostTheme.themeNames,
      fallbackGroupsState: smartGroupsFallback,
    });

    const query = String(themeSearchQuery || '').trim().toLowerCase();
    const groupById = new Map(groupsState.groups.map(g => [g.id, g]));
    const uncatSet = new Set(groupsState.uncategorized || []);
    const batchGroup = batchAssignGroupId
      ? (Array.isArray(studio.themeGroups) ? studio.themeGroups : []).find(
          g => g.id === batchAssignGroupId,
        ) || null
      : null;
    const batchMemberSet = batchGroup ? new Set(batchGroup.themes || []) : null;

    let filtered = hostTheme.themeNames.filter(name => {
      if (query && !name.toLowerCase().includes(query)) return false;
      if (batchGroup) return true;
      if (activeThemeGroupFilter === 'fav') {
        return groupsState.favoriteSet.has(name);
      }
      if (activeThemeGroupFilter === 'linked') {
        return getThemeCompanionBinding(studio, name).totalCount > 0;
      }
      if (activeThemeGroupFilter === '__uncategorized__') {
        return uncatSet.has(name);
      }
      if (activeThemeGroupFilter !== 'all') {
        const grp = groupById.get(activeThemeGroupFilter);
        return grp ? grp.members.includes(name) : true;
      }
      return true;
    });

    // 排序：批量选主题态已勾选优先；普通态当前生效主题置顶 -> 星标收藏优先 -> 原顺序
    filtered = [...filtered].sort((a, b) => {
      if (batchMemberSet) {
        const aIn = batchMemberSet.has(a) ? 1 : 0;
        const bIn = batchMemberSet.has(b) ? 1 : 0;
        if (aIn !== bIn) return bIn - aIn;
      }
      const aActive = a === hostTheme.activeTheme ? 1 : 0;
      const bActive = b === hostTheme.activeTheme ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      const aFav = groupsState.favoriteSet.has(a) ? 1 : 0;
      const bFav = groupsState.favoriteSet.has(b) ? 1 : 0;
      if (aFav !== bFav) return bFav - aFav;
      return 0;
    });

    if (filtered.length === 0) {
      const emptyMsg =
        hostTheme.themeNames.length === 0
          ? '未读取到已保存的酒馆 UI 主题'
          : query
            ? `没有找到包含「${themeSearchQuery.trim()}」的主题`
            : '当前分组下暂无主题，可点击主题右侧文件夹图标将其归入此分组';
      wrap.append(el('div', 'stm-theme-empty', emptyMsg));
      return;
    }

    const thInfo = expandedCompanionTheme
      ? readHostTavernHelperGlobalScripts({ getContext })
      : null;
    const rxInfo = expandedCompanionTheme
      ? readHostGlobalRegexScripts({ getContext })
      : null;

    for (const themeName of filtered) {
      const isActive = themeName === hostTheme.activeTheme;
      const isFav = groupsState.favoriteSet.has(themeName);
      const isCharBound = Boolean(charBinding?.theme && charBinding.theme === themeName);
      const assignedGroups = groupsState.groupsByTheme?.get(themeName) || [];
      const companion = getThemeCompanionBinding(studio, themeName);
      const isGroupOpen = !batchGroup && expandedGroupTheme === themeName;
      const isCompOpen = !batchGroup && expandedCompanionTheme === themeName;
      const isMoreOpen = !batchGroup && expandedMoreTheme === themeName;
      const isBatchPicked = Boolean(batchMemberSet?.has(themeName));

      const card = el(
        'div',
        `stm-theme-row${isActive ? ' is-active' : ''}${isBatchPicked ? ' is-batch-picked' : ''}`,
      );
      const mainRow = el('div', 'stm-theme-row-main');

      const selectBtn = el('button', 'stm-theme-row-select');
      selectBtn.type = 'button';
      selectBtn.title = batchGroup
        ? isBatchPicked
          ? `点击将「${themeName}」移出分组「${batchGroup.name}」`
          : `点击将「${themeName}」归入分组「${batchGroup.name}」`
        : isActive
          ? `当前正在使用「${themeName}」`
          : `点击切换到主题「${themeName}」`;

      const titleLine = el('div', 'stm-theme-row-title-line');
      if (batchGroup) {
        const pickBox = el(
          'span',
          `stm-theme-batch-box${isBatchPicked ? ' is-checked' : ''}`,
          isBatchPicked ? '✓' : '',
        );
        pickBox.setAttribute('aria-hidden', 'true');
        titleLine.append(pickBox);
      }
      titleLine.append(el('span', 'stm-theme-row-name', themeName));
      if (isActive) {
        titleLine.append(el('span', 'stm-theme-pill is-current', '当前'));
      }
      if (isCharBound) {
        titleLine.append(el('span', 'stm-theme-pill is-char', '本卡专属'));
      }
      selectBtn.append(titleLine);

      if (assignedGroups.length > 0 || companion.totalCount > 0) {
        const metaLine = el('div', 'stm-theme-row-meta');
        for (const grp of assignedGroups.slice(0, 3)) {
          metaLine.append(el('span', 'stm-theme-meta-tag', grp.name));
        }
        if (assignedGroups.length > 3) {
          metaLine.append(el('span', 'stm-theme-meta-tag', `+${assignedGroups.length - 3}`));
        }
        if (companion.totalCount > 0) {
          const compParts = [];
          if (companion.background) compParts.push('背景图');
          if (companion.scripts.length > 0) compParts.push(`${companion.scripts.length} 脚本`);
          if (companion.regexIds.length > 0) compParts.push(`${companion.regexIds.length} 正则`);
          metaLine.append(el('span', 'stm-theme-meta-tag is-companion', `联动 ${compParts.join(' · ')}`));
        }
        selectBtn.append(metaLine);
      }

      selectBtn.addEventListener('click', () => {
        if (batchGroup) {
          const res = toggleThemeInGroup(store.get().appearanceStudio, batchGroup.id, themeName);
          if (res.ok) {
            updateAppearanceStudio(res.appearanceStudio);
          }
          return;
        }
        const switchRes = selectHostThemeByName(themeName, {
          getContext,
          doc,
          force: isActive,
          onAsyncApplied: () => {
            onAppearanceChanged?.();
            renderBodyPreservingScroll();
          },
        });
        if (!switchRes?.ok) {
          toastMessage(`切换主题「${themeName}」失败，请检查酒馆主题列表`, 'warning');
          return;
        }
        recordManualGlobalThemeSwitch({
          getContext,
          store,
          themeName,
          baselineTracker,
          doc,
        });
        const syncRes = syncThemeCompanionsForActiveTheme({
          getContext,
          store,
          doc,
          activeThemeOverride: themeName,
        });
        onAppearanceChanged?.();
        const note = formatCompanionSyncToastNote(syncRes);
        if (isActive) {
          toastMessage(
            note ? `已重新校准「${themeName}」并${note}` : `当前已处于主题「${themeName}」`,
            'info',
          );
        } else {
          toastMessage(
            note ? `已切换至「${themeName}」，并${note}` : `已切换至主题「${themeName}」`,
            'success',
          );
        }
        renderBodyPreservingScroll();
      });

      if (batchGroup) {
        mainRow.append(selectBtn);
        card.append(mainRow);
        wrap.append(card);
        continue;
      }

      const actions = el('div', 'stm-theme-row-actions');

      // 收藏按钮
      const favBtn = el('button', `stm-theme-icon-btn${isFav ? ' is-fav' : ''}`);
      favBtn.type = 'button';
      favBtn.title = isFav ? '取消收藏' : '收藏并靠前展示';
      favBtn.setAttribute('aria-pressed', String(isFav));
      favBtn.innerHTML = svgMarkup('star');
      favBtn.addEventListener('click', evt => {
        evt.stopPropagation();
        const res = toggleFavoriteTheme(store.get().appearanceStudio, themeName);
        if (res.ok) {
          updateAppearanceStudio(res.appearanceStudio);
        }
      });

      // 分组按钮
      const grpBtn = el(
        'button',
        `stm-theme-icon-btn${isGroupOpen || assignedGroups.length > 0 ? ' is-active' : ''}`,
      );
      grpBtn.type = 'button';
      grpBtn.title = '设置此主题所属分组';
      grpBtn.setAttribute('aria-expanded', String(isGroupOpen));
      grpBtn.innerHTML = svgMarkup('folder');
      grpBtn.addEventListener('click', evt => {
        evt.stopPropagation();
        expandedGroupTheme = isGroupOpen ? '' : themeName;
        if (expandedGroupTheme) {
          expandedCompanionTheme = '';
          expandedMoreTheme = '';
          confirmDeleteTheme = '';
        }
        quickNewGroupDraft = '';
        renderBodyPreservingScroll();
      });

      // 配套背景图、脚本与正则联动按钮
      const linkBtn = el(
        'button',
        `stm-theme-icon-btn${isCompOpen || companion.totalCount > 0 ? ' is-linked' : ''}`,
      );
      linkBtn.type = 'button';
      linkBtn.title =
        companion.totalCount > 0
          ? `已绑定 ${companion.totalCount} 项配套联动（背景图/脚本/正则，点击管理）`
          : '绑定此主题配套的背景图、酒馆助手脚本或全局正则';
      linkBtn.setAttribute('aria-expanded', String(isCompOpen));
      linkBtn.innerHTML = svgMarkup('link');
      linkBtn.addEventListener('click', evt => {
        evt.stopPropagation();
        expandedCompanionTheme = isCompOpen ? '' : themeName;
        if (expandedCompanionTheme) {
          expandedGroupTheme = '';
          expandedMoreTheme = '';
          confirmDeleteTheme = '';
        }
        companionScriptFilter = '';
        companionRegexFilter = '';
        if (expandedCompanionTheme && !hostBgFetchInFlight) {
          hostBgFetchInFlight = true;
          const domList = readHostBackgroundLibraryFromDom({ doc, getContext });
          if (domList.length > 0 && cachedHostBgFiles.length === 0) {
            cachedHostBgFiles = domList;
          }
          const prevSig = cachedHostBgFiles.join('\n');
          void fetchHostBackgroundLibrary({ getContext, doc })
            .then(list => {
              if (Array.isArray(list) && list.length > 0) {
                cachedHostBgFiles = list;
                const nextSig = list.join('\n');
                if (isOpen && expandedCompanionTheme === themeName && nextSig !== prevSig) {
                  renderBodyPreservingScroll();
                }
              }
            })
            .finally(() => {
              hostBgFetchInFlight = false;
            });
        }
        renderBodyPreservingScroll();
      });

      // 更多操作按钮（导出 .json / 删除此美化）
      const moreBtn = el(
        'button',
        `stm-theme-icon-btn${isMoreOpen ? ' is-active' : ''}`,
      );
      moreBtn.type = 'button';
      moreBtn.title = '导出或删除此美化';
      moreBtn.setAttribute('aria-expanded', String(isMoreOpen));
      moreBtn.innerHTML = svgMarkup('more');
      moreBtn.addEventListener('click', evt => {
        evt.stopPropagation();
        expandedMoreTheme = isMoreOpen ? '' : themeName;
        if (expandedMoreTheme) {
          expandedGroupTheme = '';
          expandedCompanionTheme = '';
        }
        confirmDeleteTheme = '';
        renderBodyPreservingScroll();
      });

      actions.append(favBtn, grpBtn, linkBtn, moreBtn);
      mainRow.append(selectBtn, actions);
      card.append(mainRow);

      // 展开抽屉 1：内联分组归类
      if (isGroupOpen) {
        const sub = el('div', 'stm-theme-subdrawer');
        const subHead = el('div', 'stm-theme-subdrawer-head');
        subHead.append(el('span', 'stm-theme-subdrawer-title', '归入分组（支持多选）'));
        const closeSubBtn = el('button', 'stm-theme-sub-close', '收起');
        closeSubBtn.type = 'button';
        closeSubBtn.addEventListener('click', () => {
          expandedGroupTheme = '';
          renderBodyPreservingScroll();
        });
        subHead.append(closeSubBtn);
        sub.append(subHead);

        const nativeGroups = Array.isArray(studio.themeGroups) ? studio.themeGroups : [];
        if (nativeGroups.length > 0) {
          const chipsWrap = el('div', 'stm-theme-assign-chips');
          for (const g of nativeGroups) {
            const checked = g.themes.includes(themeName);
            const chip = el('button', `stm-theme-assign-chip${checked ? ' is-active' : ''}`);
            chip.type = 'button';
            chip.setAttribute('aria-pressed', String(checked));
            chip.textContent = checked ? `${g.name} ✓` : g.name;
            chip.addEventListener('click', () => {
              const res = toggleThemeInGroup(store.get().appearanceStudio, g.id, themeName);
              if (res.ok) {
                updateAppearanceStudio(res.appearanceStudio);
              }
            });
            chipsWrap.append(chip);
          }
          sub.append(chipsWrap);
        } else {
          sub.append(el('div', 'stm-theme-sub-hint', '还没有自定义分组，直接在下方新建即可归入'));
        }

        const quickRow = el('div', 'stm-theme-quick-group-row');
        const quickInput = el('input', 'stm-theme-mini-input');
        quickInput.type = 'text';
        quickInput.placeholder = '新建分组并直接归入（如：深色 / 古风）…';
        quickInput.value = quickNewGroupDraft;
        quickInput.addEventListener('input', () => {
          quickNewGroupDraft = quickInput.value;
        });
        const doQuickCreate = () => {
          const clean = String(quickNewGroupDraft || quickInput.value || '').trim();
          if (!clean) {
            toastMessage('请先输入分组名称', 'warning');
            return;
          }
          const created = createThemeGroup(store.get().appearanceStudio, clean);
          if (!created.ok) {
            toastMessage(
              created.reason === 'duplicate_name' ? `分组「${clean}」已存在` : '创建分组失败',
              'warning',
            );
            return;
          }
          const assigned = toggleThemeInGroup(created.appearanceStudio, created.group.id, themeName);
          quickNewGroupDraft = '';
          updateAppearanceStudio(assigned.appearanceStudio);
          toastMessage(`已新建分组「${created.group.name}」并归入当前主题`, 'success');
        };
        quickInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter') {
            evt.preventDefault();
            doQuickCreate();
          }
        });
        const quickBtn = el('button', 'stm-theme-mini-btn', '+ 新建并归入');
        quickBtn.type = 'button';
        quickBtn.addEventListener('click', doQuickCreate);
        quickRow.append(quickInput, quickBtn);
        sub.append(quickRow);

        card.append(sub);
      }

      // 展开抽屉 2：配套背景图、酒馆助手脚本 & 全局正则联动
      if (isCompOpen) {
        const sub = el('div', 'stm-theme-subdrawer is-companion');
        const subHead = el('div', 'stm-theme-subdrawer-head');
        subHead.append(el('span', 'stm-theme-subdrawer-title', '配套背景图、脚本与全局正则联动'));
        const closeSubBtn = el('button', 'stm-theme-sub-close', '收起');
        closeSubBtn.type = 'button';
        closeSubBtn.addEventListener('click', () => {
          expandedCompanionTheme = '';
          renderBodyPreservingScroll();
        });
        subHead.append(closeSubBtn);
        sub.append(subHead);

        sub.append(
          el(
            'div',
            'stm-theme-sub-hint',
            `切到「${themeName}」时自动套用配套背景图并开启已勾选项，切离时自动还原与关闭；未绑定的日常脚本与正则绝不受影响。`,
          ),
        );

        // --- 子区 0：酒馆原生配套背景图 ---
        const bgBlock = el('div', 'stm-theme-comp-block');
        const curHostBg = readCurrentHostBackground({
          getContext,
          doc,
          includeTransparent: true,
        });
        const bgChoices = [...new Set([
          HOST_TRANSPARENT_BACKGROUND_FILE,
          ...readHostBackgroundLibraryFromDom({ doc, getContext }),
          ...cachedHostBgFiles,
          ...(curHostBg ? [curHostBg] : []),
          ...(companion.background ? [companion.background] : []),
        ])].filter(Boolean);
        const bgHead = el('div', 'stm-theme-comp-head');
        const bgCountText =
          bgChoices.length > 0
            ? `共 ${bgChoices.length} 张`
            : hostBgFetchInFlight
              ? '图库加载中…'
              : '暂无壁纸';
        bgHead.append(
          el(
            'span',
            'stm-theme-comp-title',
            `酒馆图库 · 配套背景图（${bgCountText}${companion.background ? ' · 已绑定' : ''}）`,
          ),
        );
        if (curHostBg && curHostBg !== companion.background) {
          const curHostBgLabel = formatHostBackgroundLabel(curHostBg);
          const bindCurBgBtn = el('button', 'stm-theme-sub-close', '绑当前壁纸');
          bindCurBgBtn.type = 'button';
          bindCurBgBtn.title = `一键绑定酒馆当前正在显示的壁纸：${curHostBgLabel}`;
          bindCurBgBtn.addEventListener('click', () => {
            const next = setThemeCompanionBackground(
              store.get().appearanceStudio,
              themeName,
              curHostBg,
            );
            if (!next.ok) return;
            updateAppearanceStudio(next.appearanceStudio);
            toastMessage(`已为「${themeName}」绑定配套背景图：${curHostBgLabel}`, 'success');
          });
          bgHead.append(bindCurBgBtn);
        }
        bgBlock.append(bgHead);

        const bgRow = el('div', 'stm-theme-bg-bind-row');
        const bgSelect = el('select', 'stm-theme-mini-input stm-theme-bg-select');
        bgSelect.setAttribute('aria-label', '选择配套酒馆背景图');
        const noneOpt = el('option', '', '不绑定背景图（跟随酒馆当前壁纸）');
        noneOpt.value = '';
        noneOpt.selected = !companion.background;
        bgSelect.append(noneOpt);

        for (const bgName of bgChoices) {
          const bgLabel = formatHostBackgroundLabel(bgName);
          const opt = el(
            'option',
            '',
            bgName === curHostBg ? `${bgLabel}（当前壁纸）` : bgLabel,
          );
          opt.value = bgName;
          opt.selected = companion.background === bgName;
          bgSelect.append(opt);
        }

        bgSelect.addEventListener('change', () => {
          const chosen = bgSelect.value;
          const next = setThemeCompanionBackground(
            store.get().appearanceStudio,
            themeName,
            chosen,
          );
          if (!next.ok) return;
          store.update({ appearanceStudio: next.appearanceStudio }, { silent: true });
          if (isActive && next.appearanceStudio.companionAutoSync) {
            syncThemeCompanionsForActiveTheme({
              getContext,
              store,
              doc,
              activeThemeOverride: themeName,
              explicitRestoreBackground: !chosen,
              forceBackground: Boolean(chosen),
            });
          }
          onAppearanceChanged?.();
          toastMessage(
            chosen
              ? `已为「${themeName}」绑定配套背景图：${formatHostBackgroundLabel(chosen)}`
              : `已取消「${themeName}」的背景图绑定`,
            chosen ? 'success' : 'info',
          );
          renderBodyPreservingScroll();
        });
        bgRow.append(bgSelect);

        if (companion.background) {
          if (isTransparentPlaceholderBackground(companion.background)) {
            const swatch = el('span', 'stm-theme-bg-thumb is-transparent-swatch');
            swatch.title = formatHostBackgroundLabel(companion.background);
            swatch.setAttribute('aria-label', swatch.title);
            bgRow.prepend(swatch);
          } else {
            const thumb = el('img', 'stm-theme-bg-thumb');
            const thumbUrl = buildHostBackgroundThumbUrl(companion.background);
            const rawUrl = buildHostBackgroundUrlPath(companion.background);
            let thumbFallbackUsed = false;
            thumb.src = thumbUrl || rawUrl;
            thumb.alt = companion.background;
            thumb.loading = 'lazy';
            thumb.decoding = 'async';
            thumb.addEventListener('error', () => {
              if (!thumbFallbackUsed && rawUrl && thumb.src !== rawUrl) {
                thumbFallbackUsed = true;
                thumb.src = rawUrl;
                return;
              }
              thumb.hidden = true;
            });
            bgRow.prepend(thumb);
          }

          const clearBgBtn = el('button', 'stm-theme-sub-close', '解绑');
          clearBgBtn.type = 'button';
          clearBgBtn.addEventListener('click', () => {
            const next = setThemeCompanionBackground(store.get().appearanceStudio, themeName, '');
            if (!next.ok) return;
            store.update({ appearanceStudio: next.appearanceStudio }, { silent: true });
            if (isActive && next.appearanceStudio.companionAutoSync) {
              syncThemeCompanionsForActiveTheme({
                getContext,
                store,
                doc,
                activeThemeOverride: themeName,
                explicitRestoreBackground: true,
              });
            }
            onAppearanceChanged?.();
            toastMessage(`已取消「${themeName}」的背景图绑定`, 'info');
            renderBodyPreservingScroll();
          });
          bgRow.append(clearBgBtn);
        }

        bgBlock.append(bgRow);
        sub.append(bgBlock);

        // --- 子区 1：酒馆助手全局脚本 ---
        const scriptBlock = el('div', 'stm-theme-comp-block');
        const scriptHead = el('div', 'stm-theme-comp-head');
        scriptHead.append(
          el(
            'span',
            'stm-theme-comp-title',
            `酒馆助手 · 全局脚本${companion.scripts.length > 0 ? `（已选 ${companion.scripts.length}）` : ''}`,
          ),
        );
        scriptBlock.append(scriptHead);

        const availableScripts = thInfo?.scripts || [];
        const scriptById = new Map(availableScripts.map(s => [s.id, s]));

        if (!thInfo?.available) {
          scriptBlock.append(
            el('div', 'stm-theme-sub-hint', '未检测到《酒馆助手》，安装并启用后即可在此绑定配套全局脚本。'),
          );
        } else if (availableScripts.length === 0) {
          scriptBlock.append(
            el('div', 'stm-theme-sub-hint', '《酒馆助手》全局脚本库目前为空。'),
          );
        } else {
          if (!thInfo.writable) {
            scriptBlock.append(
              el('div', 'stm-theme-sub-hint is-warn', '当前《酒馆助手》版本不支持自动开关接口，建议更新后再使用联动。'),
            );
          }

          const scriptListEl = el('div', 'stm-theme-check-list');
          const renderScriptChecks = () => {
            scriptListEl.replaceChildren();
            const q = String(companionScriptFilter || '').trim().toLowerCase();
            const curComp = getThemeCompanionBinding(store.get().appearanceStudio, themeName);
            const curSet = new Set(curComp.scripts);
            const rows = availableScripts
              .filter(s => {
                if (!q) return true;
                return (
                  s.name.toLowerCase().includes(q) ||
                  (s.folderName && s.folderName.toLowerCase().includes(q))
                );
              })
              .sort((a, b) => Number(curSet.has(b.id)) - Number(curSet.has(a.id)));

            if (rows.length === 0) {
              scriptListEl.append(el('div', 'stm-theme-sub-hint', '没有匹配的全局脚本'));
              return;
            }
            for (const sc of rows) {
              const checked = curSet.has(sc.id);
              const others = collectOtherThemesUsingCompanion(store.get().appearanceStudio, {
                kind: 'script',
                id: sc.id,
                excludeTheme: themeName,
              });
              const row = el('label', `stm-theme-check-row${checked ? ' is-checked' : ''}`);
              const cb = el('input', 'stm-theme-checkbox');
              cb.type = 'checkbox';
              cb.checked = checked;
              cb.addEventListener('change', () => {
                const toggled = toggleThemeCompanionScript(
                  store.get().appearanceStudio,
                  themeName,
                  sc.id,
                );
                if (!toggled.ok) return;
                store.update({ appearanceStudio: toggled.appearanceStudio }, { silent: true });
                if (isActive && toggled.appearanceStudio.companionAutoSync) {
                  const syncRes = syncThemeCompanionsForActiveTheme({
                    getContext,
                    store,
                    doc,
                    activeThemeOverride: themeName,
                    explicitDisableScriptIds: toggled.bound ? [] : [sc.id],
                  });
                  const note = formatCompanionSyncToastNote(syncRes);
                  toastMessage(
                    toggled.bound
                      ? note
                        ? `已绑定「${sc.name}」并立即开启`
                        : `已绑定「${sc.name}」（当前已处于开启状态）`
                      : note
                        ? `已取消绑定「${sc.name}」并同步关闭`
                        : `已取消绑定「${sc.name}」`,
                    toggled.bound ? 'success' : 'info',
                  );
                } else {
                  toastMessage(
                    toggled.bound
                      ? `已为「${themeName}」绑定脚本：${sc.name}`
                      : `已从「${themeName}」移除脚本：${sc.name}`,
                    'info',
                  );
                }
                onAppearanceChanged?.();
                renderBodyPreservingScroll();
              });

              const nameWrap = el('span', 'stm-theme-check-name-wrap');
              if (sc.folderName) {
                nameWrap.append(el('span', 'stm-theme-check-folder', `${sc.folderName} /`));
              }
              nameWrap.append(el('span', 'stm-theme-check-name', sc.name));
              if (others.length > 0) {
                nameWrap.append(
                  el(
                    'span',
                    'stm-theme-check-shared',
                    `亦绑: ${others.slice(0, 2).join('、')}${others.length > 2 ? ' 等' : ''}`,
                  ),
                );
              }
              const stateBadge = el(
                'span',
                `stm-theme-live-state${sc.effectiveEnabled ? ' is-on' : ''}`,
                sc.effectiveEnabled ? '运行中' : '已关',
              );
              row.append(cb, nameWrap, stateBadge);
              scriptListEl.append(row);
            }
          };

          if (availableScripts.length > 6) {
            const filterInput = el('input', 'stm-theme-mini-input stm-theme-comp-filter');
            filterInput.type = 'text';
            filterInput.placeholder = `筛选 ${availableScripts.length} 项全局脚本…`;
            filterInput.value = companionScriptFilter;
            filterInput.addEventListener('input', () => {
              companionScriptFilter = filterInput.value;
              renderScriptChecks();
            });
            scriptBlock.append(filterInput);
          }
          renderScriptChecks();
          scriptBlock.append(scriptListEl);
        }

        // 失效脚本清理项
        const missingScriptIds = companion.scripts.filter(id => !scriptById.has(id));
        if (missingScriptIds.length > 0) {
          const staleRow = el('div', 'stm-theme-stale-row');
          staleRow.append(
            el('span', 'stm-theme-sub-hint', `含 ${missingScriptIds.length} 项已不存在的旧脚本绑定`),
          );
          const cleanBtn = el('button', 'stm-theme-sub-close', '清理失效项');
          cleanBtn.type = 'button';
          cleanBtn.addEventListener('click', () => {
            let nextStudio = store.get().appearanceStudio;
            for (const mid of missingScriptIds) {
              nextStudio = toggleThemeCompanionScript(nextStudio, themeName, mid).appearanceStudio;
            }
            updateAppearanceStudio(nextStudio);
            toastMessage('已清理失效的脚本绑定', 'info');
          });
          staleRow.append(cleanBtn);
          scriptBlock.append(staleRow);
        }

        sub.append(scriptBlock);

        // --- 子区 2：酒馆原生全局正则 ---
        const regexBlock = el('div', 'stm-theme-comp-block');
        const regexHead = el('div', 'stm-theme-comp-head');
        regexHead.append(
          el(
            'span',
            'stm-theme-comp-title',
            `酒馆原生 · 全局正则${companion.regexIds.length > 0 ? `（已选 ${companion.regexIds.length}）` : ''}`,
          ),
        );
        regexBlock.append(regexHead);

        const availableRegexes = rxInfo?.regexes || [];
        const regexById = new Map(availableRegexes.map(r => [r.id, r]));

        if (availableRegexes.length === 0) {
          regexBlock.append(el('div', 'stm-theme-sub-hint', '当前酒馆暂无全局正则条目。'));
        } else {
          const regexListEl = el('div', 'stm-theme-check-list');
          const renderRegexChecks = () => {
            regexListEl.replaceChildren();
            const q = String(companionRegexFilter || '').trim().toLowerCase();
            const curComp = getThemeCompanionBinding(store.get().appearanceStudio, themeName);
            const curSet = new Set(curComp.regexIds);
            const rows = availableRegexes
              .filter(r => (!q ? true : r.name.toLowerCase().includes(q)))
              .sort((a, b) => Number(curSet.has(b.id)) - Number(curSet.has(a.id)));

            if (rows.length === 0) {
              regexListEl.append(el('div', 'stm-theme-sub-hint', '没有匹配的全局正则'));
              return;
            }
            for (const rx of rows) {
              const checked = curSet.has(rx.id);
              const others = collectOtherThemesUsingCompanion(store.get().appearanceStudio, {
                kind: 'regex',
                id: rx.id,
                excludeTheme: themeName,
              });
              const row = el('label', `stm-theme-check-row${checked ? ' is-checked' : ''}`);
              const cb = el('input', 'stm-theme-checkbox');
              cb.type = 'checkbox';
              cb.checked = checked;
              cb.addEventListener('change', () => {
                const toggled = toggleThemeCompanionRegex(
                  store.get().appearanceStudio,
                  themeName,
                  rx.id,
                );
                if (!toggled.ok) return;
                store.update({ appearanceStudio: toggled.appearanceStudio }, { silent: true });
                if (isActive && toggled.appearanceStudio.companionAutoSync) {
                  const syncRes = syncThemeCompanionsForActiveTheme({
                    getContext,
                    store,
                    doc,
                    activeThemeOverride: themeName,
                    explicitDisableRegexIds: toggled.bound ? [] : [rx.id],
                  });
                  const note = formatCompanionSyncToastNote(syncRes);
                  toastMessage(
                    toggled.bound
                      ? note
                        ? `已绑定全局正则「${rx.name}」并立即开启`
                        : `已绑定全局正则「${rx.name}」（当前已处于开启状态）`
                      : note
                        ? `已取消绑定全局正则「${rx.name}」并同步关闭`
                        : `已取消绑定全局正则「${rx.name}」`,
                    toggled.bound ? 'success' : 'info',
                  );
                } else {
                  toastMessage(
                    toggled.bound
                      ? `已为「${themeName}」绑定全局正则：${rx.name}`
                      : `已从「${themeName}」移除全局正则：${rx.name}`,
                    'info',
                  );
                }
                onAppearanceChanged?.();
                renderBodyPreservingScroll();
              });

              const nameWrap = el('span', 'stm-theme-check-name-wrap');
              nameWrap.append(el('span', 'stm-theme-check-name', rx.name));
              if (others.length > 0) {
                nameWrap.append(
                  el(
                    'span',
                    'stm-theme-check-shared',
                    `亦绑: ${others.slice(0, 2).join('、')}${others.length > 2 ? ' 等' : ''}`,
                  ),
                );
              }
              const stateBadge = el(
                'span',
                `stm-theme-live-state${rx.enabled ? ' is-on' : ''}`,
                rx.enabled ? '启用中' : '已停用',
              );
              row.append(cb, nameWrap, stateBadge);
              regexListEl.append(row);
            }
          };

          if (availableRegexes.length > 6) {
            const filterInput = el('input', 'stm-theme-mini-input stm-theme-comp-filter');
            filterInput.type = 'text';
            filterInput.placeholder = `筛选 ${availableRegexes.length} 条全局正则…`;
            filterInput.value = companionRegexFilter;
            filterInput.addEventListener('input', () => {
              companionRegexFilter = filterInput.value;
              renderRegexChecks();
            });
            regexBlock.append(filterInput);
          }
          renderRegexChecks();
          regexBlock.append(regexListEl);
        }

        const missingRegexIds = companion.regexIds.filter(id => !regexById.has(id));
        if (missingRegexIds.length > 0) {
          const staleRow = el('div', 'stm-theme-stale-row');
          staleRow.append(
            el('span', 'stm-theme-sub-hint', `含 ${missingRegexIds.length} 条已不存在的旧正则绑定`),
          );
          const cleanBtn = el('button', 'stm-theme-sub-close', '清理失效项');
          cleanBtn.type = 'button';
          cleanBtn.addEventListener('click', () => {
            let nextStudio = store.get().appearanceStudio;
            for (const mid of missingRegexIds) {
              nextStudio = toggleThemeCompanionRegex(nextStudio, themeName, mid).appearanceStudio;
            }
            updateAppearanceStudio(nextStudio);
            toastMessage('已清理失效的正则绑定', 'info');
          });
          staleRow.append(cleanBtn);
          regexBlock.append(staleRow);
        }

        sub.append(regexBlock);
        card.append(sub);
      }

      // 展开抽屉 3：重命名、导出 .json 与安全删除美化
      if (isMoreOpen) {
        const sub = el('div', 'stm-theme-subdrawer is-more');
        const subHead = el('div', 'stm-theme-subdrawer-head');
        subHead.append(el('span', 'stm-theme-subdrawer-title', '美化文件操作'));
        const closeSubBtn = el('button', 'stm-theme-sub-close', '收起');
        closeSubBtn.type = 'button';
        closeSubBtn.addEventListener('click', () => {
          expandedMoreTheme = '';
          renamingThemeName = '';
          renameThemeDraft = '';
          confirmDeleteTheme = '';
          renderBodyPreservingScroll();
        });
        subHead.append(closeSubBtn);
        sub.append(subHead);

        const moreRow = el('div', 'stm-theme-more-actions');

        const renBtn = el('button', 'stm-theme-mini-btn');
        renBtn.type = 'button';
        renBtn.title = `重命名美化「${themeName}」（自动同步迁移分组、收藏、脚本联动与绑卡）`;
        const renIcon = el('span', 'stm-theme-btn-icon');
        renIcon.innerHTML = svgMarkup('edit');
        renBtn.append(renIcon, el('span', '', '重命名'));
        renBtn.addEventListener('click', () => {
          renamingThemeName = renamingThemeName === themeName ? '' : themeName;
          renameThemeDraft = themeName;
          confirmDeleteTheme = '';
          renderBodyPreservingScroll();
        });

        const expBtn = el('button', 'stm-theme-mini-btn');
        expBtn.type = 'button';
        expBtn.title = `将「${themeName}」导出为 .json 备份文件`;
        const expIcon = el('span', 'stm-theme-btn-icon');
        expIcon.innerHTML = svgMarkup('download');
        expBtn.append(expIcon, el('span', '', '导出 .json'));
        expBtn.addEventListener('click', async () => {
          if (expBtn.disabled) return;
          expBtn.disabled = true;
          try {
            let themeObj =
              cachedThemeCatalogMap.get(themeName) ||
              (isActive ? buildActiveThemeSnapshotFromContext({ getContext, doc }) : null);
            if (!themeObj) {
              const catalog = await fetchHostThemeCatalog({ getContext, doc });
              if (catalog?.themesByName instanceof Map) {
                cachedThemeCatalogMap = catalog.themesByName;
              }
              themeObj = cachedThemeCatalogMap.get(themeName) || null;
            }
            if (!themeObj) {
              toastMessage('尚未读取到该美化的完整数据，请刷新后重试', 'warning');
              return;
            }
            const res = await exportThemeToFile(themeObj, { doc });
            if (res?.ok !== false) {
              toastMessage(`已导出「${themeName}.json」`, 'success');
            }
          } catch (err) {
            toastMessage(err?.message || '导出美化失败', 'error');
          } finally {
            expBtn.disabled = false;
          }
        });

        const delBtn = el('button', 'stm-theme-mini-btn is-danger');
        delBtn.type = 'button';
        delBtn.disabled = hostTheme.themeNames.length <= 1;
        delBtn.title =
          hostTheme.themeNames.length <= 1
            ? '至少保留一套酒馆主题，无法删除最后一套'
            : `从酒馆删除美化「${themeName}」`;
        const delIcon = el('span', 'stm-theme-btn-icon');
        delIcon.innerHTML = svgMarkup('trash');
        delBtn.append(delIcon, el('span', '', '删除美化'));
        delBtn.addEventListener('click', () => {
          confirmDeleteTheme = confirmDeleteTheme === themeName ? '' : themeName;
          renamingThemeName = '';
          renameThemeDraft = '';
          renderBodyPreservingScroll();
        });

        moreRow.append(renBtn, expBtn, delBtn);
        sub.append(moreRow);

        if (renamingThemeName === themeName) {
          const renBox = el('div', 'stm-theme-rename-box');
          const renInput = el('input', 'stm-theme-mini-input');
          renInput.type = 'text';
          renInput.value = renameThemeDraft;
          renInput.placeholder = '输入新的美化名称…';
          renInput.addEventListener('input', () => {
            renameThemeDraft = renInput.value;
          });
          const renBtns = el('div', 'stm-theme-del-confirm-btns');
          const okRenBtn = el('button', 'stm-theme-mini-btn is-active', '确认改名');
          okRenBtn.type = 'button';
          const doRename = async () => {
            if (okRenBtn.disabled) return;
            okRenBtn.disabled = true;
            try {
              let themeObj =
                cachedThemeCatalogMap.get(themeName) ||
                (isActive ? buildActiveThemeSnapshotFromContext({ getContext, doc }) : null);
              if (!themeObj) {
                const catalog = await fetchHostThemeCatalog({ getContext, doc });
                if (catalog?.themesByName instanceof Map) {
                  cachedThemeCatalogMap = catalog.themesByName;
                }
                themeObj = cachedThemeCatalogMap.get(themeName) || null;
              }
              if (!themeObj) {
                toastMessage('尚未读取到该美化的完整数据，请刷新后重试', 'warning');
                return;
              }
              const res = await renameThemeInHost(themeName, renameThemeDraft || renInput.value, {
                themeObj,
                existingNames: hostTheme.themeNames,
                getContext,
                store,
                doc,
              });
              if (!res?.ok) {
                toastMessage(res?.error || '重命名失败', 'warning');
                return;
              }
              if (!res.unchanged) {
                cachedThemeCatalogMap.delete(themeName);
                cachedThemeCatalogMap.set(res.name, { ...themeObj, name: res.name });
                expandedMoreTheme = res.name;
                onAppearanceChanged?.();
                toastMessage(`已重命名为「${res.name}」`, 'success');
              }
              renamingThemeName = '';
              renameThemeDraft = '';
              renderBodyPreservingScroll();
            } catch (err) {
              toastMessage(err?.message || '重命名失败', 'error');
            } finally {
              okRenBtn.disabled = false;
            }
          };
          okRenBtn.addEventListener('click', () => {
            void doRename();
          });
          renInput.addEventListener('keydown', evt => {
            if (evt.key === 'Enter') {
              evt.preventDefault();
              void doRename();
            } else if (evt.key === 'Escape') {
              renamingThemeName = '';
              renameThemeDraft = '';
              renderBodyPreservingScroll();
            }
          });
          const cancelRenBtn = el('button', 'stm-theme-mini-btn', '取消');
          cancelRenBtn.type = 'button';
          cancelRenBtn.addEventListener('click', () => {
            renamingThemeName = '';
            renameThemeDraft = '';
            renderBodyPreservingScroll();
          });
          renBtns.append(okRenBtn, cancelRenBtn);
          renBox.append(renInput, renBtns);
          sub.append(renBox);
        }

        if (confirmDeleteTheme === themeName) {
          const confirmBox = el('div', 'stm-theme-del-confirm');
          confirmBox.append(
            el(
              'span',
              'stm-theme-del-confirm-text',
              `确认从酒馆永久删除「${themeName}」？此操作不可撤回。`,
            ),
          );
          const confirmBtns = el('div', 'stm-theme-del-confirm-btns');
          const okDelBtn = el('button', 'stm-theme-mini-btn is-danger-solid', '确认删除');
          okDelBtn.type = 'button';
          okDelBtn.addEventListener('click', async () => {
            if (okDelBtn.disabled) return;
            okDelBtn.disabled = true;
            try {
              const res = await deleteThemeFromHost(themeName, {
                fallbackThemes: hostTheme.themeNames,
                getContext,
                store,
                doc,
              });
              if (!res?.ok) {
                toastMessage(res?.error || '删除美化失败', 'error');
                return;
              }
              cachedThemeCatalogMap.delete(themeName);
              confirmDeleteTheme = '';
              expandedMoreTheme = '';
              onAppearanceChanged?.();
              renderBodyPreservingScroll();
              toastMessage(
                res.switchedTo
                  ? `已删除「${themeName}」，并切回「${res.switchedTo}」`
                  : `已删除「${themeName}」`,
                'success',
              );
            } catch (err) {
              toastMessage(err?.message || '删除美化失败', 'error');
            } finally {
              okDelBtn.disabled = false;
            }
          });
          const cancelDelBtn = el('button', 'stm-theme-mini-btn', '取消');
          cancelDelBtn.type = 'button';
          cancelDelBtn.addEventListener('click', () => {
            confirmDeleteTheme = '';
            renderBodyPreservingScroll();
          });
          confirmBtns.append(okDelBtn, cancelDelBtn);
          confirmBox.append(confirmBtns);
          sub.append(confirmBox);
        }

        card.append(sub);
      }

      wrap.append(card);
    }
  }

  function renderThemesTab(doc, current, ctx) {
    const studio = current.appearanceStudio || {};
    const hostTheme = getHostThemeState({ getContext, doc });
    const entityMeta = getCurrentEntityMeta(ctx);
    const charBinding = entityMeta?.active ? getAppearanceBindingForEntity(studio, ctx) : null;
    const smartGroupsFallback = readSmartGroupsThemeGroups(ctx, hostTheme.themeNames);
    const groupsState = resolveEffectiveThemeGroups({
      appearanceStudio: studio,
      themeNames: hostTheme.themeNames,
      fallbackGroupsState: smartGroupsFallback,
    });
    const nativeGroups = Array.isArray(studio.themeGroups) ? studio.themeGroups : [];
    const autoSyncOn = studio.companionAutoSync !== false;

    // 校验当前筛选分组是否仍有效
    if (
      activeThemeGroupFilter !== 'all' &&
      activeThemeGroupFilter !== 'fav' &&
      activeThemeGroupFilter !== 'linked' &&
      activeThemeGroupFilter !== '__uncategorized__' &&
      !groupsState.groups.some(g => g.id === activeThemeGroupFilter)
    ) {
      activeThemeGroupFilter = 'all';
    }

    const secThemes = el('section', 'stm-dock-section stm-theme-manager-sec');

    // 1. 当前主题 + 联动总开关条
    const statusBar = el('div', 'stm-theme-status-bar');
    const statusLeft = el('div', 'stm-theme-status-left');
    statusLeft.append(el('span', 'stm-theme-status-label', '当前主题'));
    statusLeft.append(
      el('strong', 'stm-theme-status-name', hostTheme.activeTheme || '未检测到主题'),
    );
    statusBar.append(statusLeft);

    const statusRight = el('div', 'stm-theme-status-actions');
    if (entityMeta?.active && hostTheme.activeTheme) {
      const alreadyBound = charBinding?.theme === hostTheme.activeTheme;
      const bindCharBtn = el(
        'button',
        `stm-theme-mini-btn${alreadyBound ? ' is-active' : ''}`,
        alreadyBound ? '已绑本卡' : '绑给当前卡',
      );
      bindCharBtn.type = 'button';
      bindCharBtn.title = alreadyBound
        ? `当前角色「${entityMeta.name}」已绑定此主题`
        : `将「${hostTheme.activeTheme}」设为「${entityMeta.name}」的专属美化主题`;
      bindCharBtn.addEventListener('click', () => {
        if (alreadyBound) return;
        const res = setBoundThemeForEntity({
          getContext,
          store,
          doc,
          baselineTracker,
          themeName: hostTheme.activeTheme,
        });
        if (res?.ok) {
          onAppearanceChanged?.();
          toastMessage(`已将「${hostTheme.activeTheme}」绑给「${entityMeta.name}」`, 'success');
          renderBodyPreservingScroll();
        }
      });
      statusRight.append(bindCharBtn);
    }

    const syncToggleBtn = el(
      'button',
      `stm-theme-autosync-btn${autoSyncOn ? ' is-on' : ''}`,
    );
    syncToggleBtn.type = 'button';
    syncToggleBtn.setAttribute('aria-pressed', String(autoSyncOn));
    syncToggleBtn.title =
      '切换主题时自动开启该主题绑定的酒馆助手脚本与全局正则，并自动关闭上一套主题的配套项（绝不误伤未绑定的日常脚本）';
    const syncIcon = el('span', 'stm-theme-btn-icon');
    syncIcon.innerHTML = svgMarkup('link');
    syncToggleBtn.append(syncIcon, el('span', '', autoSyncOn ? '联动：开' : '联动：关'));
    syncToggleBtn.addEventListener('click', () => {
      const next = setThemeCompanionAutoSync(store.get().appearanceStudio, !autoSyncOn);
      updateAppearanceStudio(next.appearanceStudio);
      if (!autoSyncOn) {
        const syncRes = syncThemeCompanionsForActiveTheme({ getContext, store, doc });
        const note = formatCompanionSyncToastNote(syncRes);
        toastMessage(note ? `已开启主题配套联动，并${note}` : '已开启主题配套脚本与正则联动', 'success');
      } else {
        toastMessage('已暂停主题切换时的脚本/正则自动联动', 'info');
      }
    });
    statusRight.append(syncToggleBtn);

    const activeThemeSnapForIllu = hostTheme.activeTheme
      ? buildActiveThemeSnapshotFromContext({ getContext, doc })
      : null;
    const illuScan = activeThemeSnapForIllu
      ? scanThemeCssIllustrations(activeThemeSnapForIllu.custom_css)
      : { items: [], totalOccurrences: 0, hasExternalImport: false };

    if (hostTheme.activeTheme) {
      const illuCount = illuScan.items.length;
      const illuBtn = el(
        'button',
        `stm-theme-mini-btn stm-theme-illu-toggle${illustrationPanelOpen ? ' is-active' : ''}`,
        illuCount > 0 ? `插图 (${illuCount})` : '插图',
      );
      illuBtn.type = 'button';
      illuBtn.setAttribute('aria-expanded', String(illustrationPanelOpen));
      illuBtn.title = '识别当前美化自定义 CSS 中的装饰插图位置，支持一键粘贴链接、传本地图、隐藏或还原原图';
      illuBtn.addEventListener('click', () => {
        illustrationPanelOpen = !illustrationPanelOpen;
        if (!illustrationPanelOpen) {
          illustrationCopyOpen = false;
        }
        renderBodyPreservingScroll();
      });
      statusRight.append(illuBtn);
    }

    if (typeof onOpenThemeStudio === 'function') {
      const openStudioBtn = el('button', 'stm-theme-mini-btn is-studio', '完整美化管理 ›');
      openStudioBtn.type = 'button';
      openStudioBtn.title = '打开完整美化管理（装前冲突体检、导入导出改名、让角色写美化）';
      openStudioBtn.addEventListener('click', () => {
        close();
        onOpenThemeStudio();
      });
      statusRight.append(openStudioBtn);
    }
    statusBar.append(statusRight);
    secThemes.append(statusBar);

    if (illustrationPanelOpen && hostTheme.activeTheme && activeThemeSnapForIllu) {
      const activeThemeName = hostTheme.activeTheme;
      const activeCss = activeThemeSnapForIllu.custom_css || '';
      const backups = readThemeIllustrationBackups(studio, activeThemeName);
      const restorableItems = illuScan.items.filter(item => {
        const orig = backups[item.slotKey];
        return Boolean(orig && orig !== item.url);
      });

      const persistThemeCss = async (nextCss, { nextStudio = null, successText = '美化插图已更新并保存' } = {}) => {
        const freshSnap = buildActiveThemeSnapshotFromContext({ getContext, doc });
        if (!freshSnap) {
          toastMessage('未检测到当前主题，无法保存改动', 'warning');
          return false;
        }
        await saveThemeToHost(
          { ...freshSnap, custom_css: nextCss },
          { getContext, doc, activate: true },
        );
        if (nextStudio) {
          updateAppearanceStudio(nextStudio, { reRender: false });
        } else {
          onAppearanceChanged?.();
        }
        toastMessage(successText, 'success');
        if (isOpen) renderBodyPreservingScroll();
        return true;
      };

      const illuPanel = el('div', 'stm-theme-illu-panel');
      const illuHead = el('div', 'stm-theme-illu-head');
      const illuTitleWrap = el('div', 'stm-theme-illu-title-wrap');
      illuTitleWrap.append(el('strong', 'stm-theme-illu-title', '美化插图替换'));
      illuTitleWrap.append(
        el(
          'span',
          'stm-theme-illu-count',
          illuScan.items.length > 0 ? `${illuScan.items.length} 处可换` : '未检测到',
        ),
      );
      illuHead.append(illuTitleWrap);

      const illuHeadActs = el('div', 'stm-theme-illu-head-acts');
      const copyBtn = el(
        'button',
        `stm-theme-sub-close${illustrationCopyOpen ? ' is-active' : ''}`,
        '存为副本',
      );
      copyBtn.type = 'button';
      copyBtn.title = '把当前换图后的美化另存为一个新主题副本，不覆盖原作者原版';
      copyBtn.disabled = Boolean(illustrationBusyKey);
      copyBtn.addEventListener('click', () => {
        illustrationCopyOpen = !illustrationCopyOpen;
        if (illustrationCopyOpen && !illustrationCopyDraft.trim()) {
          illustrationCopyDraft = `${activeThemeName} · 换图版`;
        }
        renderBodyPreservingScroll();
      });
      illuHeadActs.append(copyBtn);

      if (restorableItems.length > 0) {
        const restoreAllBtn = el('button', 'stm-theme-sub-close is-restore', '全部还原');
        restoreAllBtn.type = 'button';
        restoreAllBtn.disabled = Boolean(illustrationBusyKey);
        restoreAllBtn.title = `将已改动/隐藏的 ${restorableItems.length} 处插图全部恢复为原美化原图`;
        restoreAllBtn.addEventListener('click', async () => {
          if (illustrationBusyKey) return;
          illustrationBusyKey = '__all__';
          renderBodyPreservingScroll();
          try {
            const patches = restorableItems.map(item => ({
              occurrences: item.occurrences,
              nextUrl: backups[item.slotKey],
            }));
            const applied = applyIllustrationReplacements(activeCss, patches);
            if (!applied.ok) {
              toastMessage(applied.error || '还原失败', 'error');
              return;
            }
            const cleared = clearThemeIllustrationBackup(
              store.get().appearanceStudio,
              activeThemeName,
            );
            illustrationDraftUrls = {};
            await persistThemeCss(applied.css, {
              nextStudio: cleared.changed ? cleared.appearanceStudio : null,
              successText: `已还原 ${restorableItems.length} 处美化原图`,
            });
          } catch (err) {
            toastMessage(err?.message || '还原插图失败', 'error');
          } finally {
            illustrationBusyKey = '';
            if (isOpen) renderBodyPreservingScroll();
          }
        });
        illuHeadActs.append(restoreAllBtn);
      }

      const closeIlluBtn = el('button', 'stm-theme-sub-close', '收起');
      closeIlluBtn.type = 'button';
      closeIlluBtn.addEventListener('click', () => {
        illustrationPanelOpen = false;
        illustrationCopyOpen = false;
        renderBodyPreservingScroll();
      });
      illuHeadActs.append(closeIlluBtn);
      illuHead.append(illuHeadActs);
      illuPanel.append(illuHead);

      illuPanel.append(
        el(
          'div',
          'stm-theme-sub-hint',
          '自动识别当前主题自定义 CSS 中的装饰插图；换图后立即生效并保留原图记录，随时可点「还原」或先「存为副本」保护原美化。',
        ),
      );

      if (illustrationCopyOpen) {
        const copyRow = el('div', 'stm-theme-quick-group-row stm-theme-illu-copy-row');
        const copyInput = el('input', 'stm-theme-mini-input');
        copyInput.type = 'text';
        copyInput.value = illustrationCopyDraft || `${activeThemeName} · 换图版`;
        copyInput.placeholder = '输入新主题副本名称…';
        copyInput.addEventListener('input', () => {
          illustrationCopyDraft = copyInput.value;
        });
        const doSaveCopy = async () => {
          const nextName = String(copyInput.value || '').trim();
          if (!nextName) {
            toastMessage('请输入副本主题名称', 'warning');
            return;
          }
          if (illustrationBusyKey) return;
          illustrationBusyKey = '__copy__';
          renderBodyPreservingScroll();
          try {
            const freshSnap = buildActiveThemeSnapshotFromContext({ getContext, doc });
            if (!freshSnap) {
              toastMessage('未检测到当前主题', 'warning');
              return;
            }
            await saveThemeToHost(
              { ...freshSnap, name: nextName },
              { getContext, doc, activate: true },
            );
            illustrationCopyOpen = false;
            illustrationCopyDraft = '';
            onAppearanceChanged?.();
            toastMessage(`已另存并切换到新美化「${nextName}」`, 'success');
          } catch (err) {
            toastMessage(err?.message || '另存副本失败', 'error');
          } finally {
            illustrationBusyKey = '';
            if (isOpen) renderBodyPreservingScroll();
          }
        };
        copyInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter') {
            evt.preventDefault();
            void doSaveCopy();
          }
        });
        const copySaveBtn = el(
          'button',
          'stm-theme-mini-btn is-active',
          illustrationBusyKey === '__copy__' ? '保存中…' : '保存并切换',
        );
        copySaveBtn.type = 'button';
        copySaveBtn.disabled = Boolean(illustrationBusyKey);
        copySaveBtn.addEventListener('click', () => void doSaveCopy());
        copyRow.append(copyInput, copySaveBtn);
        illuPanel.append(copyRow);
      }

      if (illuScan.items.length === 0) {
        const emptyText = illuScan.hasExternalImport
          ? `当前主题「${activeThemeName}」的自定义 CSS 中未直接写明插图链接（检测到外部 @import 样式表，写在远程 CSS 或角色卡脚本中的插图暂不支持直接替换）。`
          : `当前主题「${activeThemeName}」的自定义 CSS 中暂未检测到可替换的装饰插图（若插图来自角色卡正则或外部脚本，暂不支持直接替换）。`;
        illuPanel.append(el('div', 'stm-theme-illu-empty', emptyText));
      } else {
        const illuList = el('div', 'stm-theme-illu-list');
        for (const item of illuScan.items) {
          const origUrl = backups[item.slotKey] || '';
          const hasBackup = Boolean(origUrl && origUrl !== item.url);
          const isBusy = illustrationBusyKey === item.slotKey;

          const card = el(
            'div',
            `stm-theme-illu-card${item.isHidden ? ' is-hidden' : ''}${hasBackup ? ' is-modified' : ''}`,
          );

          // 左侧棋盘格缩略图（方便看清透明底 PNG 贴纸）
          const thumbBox = el('div', 'stm-theme-illu-thumb');
          if (item.isHidden) {
            thumbBox.classList.add('is-hidden-box');
            thumbBox.append(el('span', 'stm-theme-illu-thumb-label', '已隐藏'));
          } else {
            const img = el('img', 'stm-theme-illu-img');
            img.src = item.url;
            img.alt = item.locationLabel;
            img.loading = 'lazy';
            img.decoding = 'async';
            img.addEventListener('error', () => {
              thumbBox.classList.add('is-broken');
              if (!thumbBox.querySelector('.stm-theme-illu-broken-badge')) {
                thumbBox.append(el('span', 'stm-theme-illu-broken-badge', '失效'));
              }
            });
            thumbBox.append(img);
          }

          const bodyCol = el('div', 'stm-theme-illu-body');

          // 位置标题 + 作者注释提示 + 状态徽标
          const metaRow = el('div', 'stm-theme-illu-meta');
          metaRow.append(el('span', 'stm-theme-illu-loc', item.locationLabel));
          if (item.commentHint) {
            metaRow.append(el('span', 'stm-theme-illu-comment', `「${item.commentHint}」`));
          }
          if (item.count > 1) {
            metaRow.append(el('span', 'stm-theme-illu-pill', `共 ${item.count} 处`));
          }
          if (item.isHidden) {
            metaRow.append(el('span', 'stm-theme-illu-pill is-warn', '已隐藏'));
          } else if (hasBackup) {
            metaRow.append(el('span', 'stm-theme-illu-pill is-changed', '已替换'));
          }
          bodyCol.append(metaRow);

          const urlPreviewText = item.isHidden
            ? '当前已隐藏（点击「显示原图」可随时恢复）'
            : item.isDataUri
              ? `内嵌图片 (data:image · ${Math.max(1, Math.round(item.url.length / 1024))} KB)`
              : item.url;
          const subLine = el(
            'div',
            'stm-theme-illu-sub',
            `${item.selectorHint ? `${item.selectorHint} · ` : ''}${urlPreviewText}`,
          );
          subLine.title = item.isDataUri ? item.selectorHint : `${item.selectorHint}\n${item.url}`;
          bodyCol.append(subLine);

          const replaceSlotWithUrl = async (rawNextUrl, successMsg) => {
            const safeNext = sanitizeIllustrationUrl(rawNextUrl);
            if (!safeNext) {
              toastMessage('请输入有效的图片链接（支持 https://、/user/... 或本地传图）', 'warning');
              return;
            }
            if (safeNext === item.url) {
              toastMessage('新图片与当前一致，无需重复替换', 'info');
              return;
            }
            if (illustrationBusyKey) return;
            illustrationBusyKey = item.slotKey;
            renderBodyPreservingScroll();
            try {
              const applied = applyIllustrationReplacements(activeCss, [
                { occurrences: item.occurrences, nextUrl: safeNext },
              ]);
              if (!applied.ok) {
                toastMessage(applied.error || '替换插图失败', 'error');
                return;
              }
              const rec = recordThemeIllustrationBackup(
                store.get().appearanceStudio,
                activeThemeName,
                item.slotKey,
                item.url,
              );
              delete illustrationDraftUrls[item.slotKey];
              await persistThemeCss(applied.css, {
                nextStudio: rec.changed ? rec.appearanceStudio : null,
                successText: successMsg || `已更换「${item.locationLabel}」插图`,
              });
            } catch (err) {
              toastMessage(err?.message || '替换插图失败', 'error');
            } finally {
              illustrationBusyKey = '';
              if (isOpen) renderBodyPreservingScroll();
            }
          };

          const restoreSlot = async () => {
            if (!origUrl || illustrationBusyKey) return;
            illustrationBusyKey = item.slotKey;
            renderBodyPreservingScroll();
            try {
              const applied = applyIllustrationReplacements(activeCss, [
                { occurrences: item.occurrences, nextUrl: origUrl },
              ]);
              if (!applied.ok) {
                toastMessage(applied.error || '还原插图失败', 'error');
                return;
              }
              const cleared = clearThemeIllustrationBackup(
                store.get().appearanceStudio,
                activeThemeName,
                item.slotKey,
              );
              delete illustrationDraftUrls[item.slotKey];
              await persistThemeCss(applied.css, {
                nextStudio: cleared.changed ? cleared.appearanceStudio : null,
                successText: `已将「${item.locationLabel}」还原为原图`,
              });
            } catch (err) {
              toastMessage(err?.message || '还原插图失败', 'error');
            } finally {
              illustrationBusyKey = '';
              if (isOpen) renderBodyPreservingScroll();
            }
          };

          // 输入链接 + 操作按钮
          const controlsRow = el('div', 'stm-theme-illu-controls');
          const urlInput = el('input', 'stm-theme-mini-input stm-theme-illu-url');
          urlInput.type = 'text';
          urlInput.placeholder = '粘贴新图链接，或点「传本地图」…';
          const defaultInputVal =
            illustrationDraftUrls[item.slotKey] !== undefined
              ? illustrationDraftUrls[item.slotKey]
              : !item.isHidden && !item.isDataUri
                ? item.url
                : '';
          urlInput.value = defaultInputVal;
          urlInput.disabled = isBusy;
          urlInput.addEventListener('input', () => {
            illustrationDraftUrls[item.slotKey] = urlInput.value;
          });
          urlInput.addEventListener('keydown', evt => {
            if (evt.key === 'Enter') {
              evt.preventDefault();
              void replaceSlotWithUrl(urlInput.value);
            }
          });

          const btnGroup = el('div', 'stm-theme-illu-btns');

          const applyBtn = el('button', 'stm-theme-mini-btn', isBusy ? '处理中…' : '应用');
          applyBtn.type = 'button';
          applyBtn.disabled = Boolean(illustrationBusyKey);
          applyBtn.addEventListener('click', () => void replaceSlotWithUrl(urlInput.value));
          btnGroup.append(applyBtn);

          const fileInput = el('input', 'stm-theme-illu-file-input');
          fileInput.type = 'file';
          fileInput.accept = 'image/png,image/webp,image/gif,image/jpeg,image/bmp,image/svg+xml,image/*';
          fileInput.hidden = true;
          fileInput.addEventListener('change', async () => {
            const chosen = fileInput.files?.[0];
            fileInput.value = '';
            if (!chosen || illustrationBusyKey) return;
            illustrationBusyKey = item.slotKey;
            renderBodyPreservingScroll();
            try {
              const uploaded = await uploadThemeIllustrationFile(chosen, { getContext, doc });
              illustrationBusyKey = '';
              await replaceSlotWithUrl(
                uploaded.url,
                `已上传并更换「${item.locationLabel}」插图`,
              );
            } catch (err) {
              toastMessage(err?.message || '上传本地插图失败', 'error');
              illustrationBusyKey = '';
              if (isOpen) renderBodyPreservingScroll();
            }
          });

          const uploadBtn = el('button', 'stm-theme-mini-btn is-upload', '传本地图');
          uploadBtn.type = 'button';
          uploadBtn.disabled = Boolean(illustrationBusyKey);
          uploadBtn.title = '选择本机图片上传至酒馆持久化目录（保留透明底 PNG 与 GIF 动图）';
          uploadBtn.addEventListener('click', () => fileInput.click());
          btnGroup.append(uploadBtn, fileInput);

          if (item.isHidden) {
            if (hasBackup) {
              const showBtn = el('button', 'stm-theme-mini-btn is-restore', '显示原图');
              showBtn.type = 'button';
              showBtn.disabled = Boolean(illustrationBusyKey);
              showBtn.addEventListener('click', () => void restoreSlot());
              btnGroup.append(showBtn);
            }
          } else {
            const hideBtn = el('button', 'stm-theme-mini-btn', '隐藏');
            hideBtn.type = 'button';
            hideBtn.disabled = Boolean(illustrationBusyKey);
            hideBtn.title = '隐藏此处的装饰插图（随时可点「显示原图」恢复）';
            hideBtn.addEventListener('click', () =>
              void replaceSlotWithUrl(
                TRANSPARENT_PIXEL_DATA_URI,
                `已隐藏「${item.locationLabel}」装饰插图`,
              ),
            );
            btnGroup.append(hideBtn);

            if (hasBackup) {
              const restoreBtn = el('button', 'stm-theme-mini-btn is-restore', '还原');
              restoreBtn.type = 'button';
              restoreBtn.disabled = Boolean(illustrationBusyKey);
              restoreBtn.title = '还原为此位置原来的美化插图';
              restoreBtn.addEventListener('click', () => void restoreSlot());
              btnGroup.append(restoreBtn);
            }
          }

          controlsRow.append(urlInput, btnGroup);
          bodyCol.append(controlsRow);
          card.append(thumbBox, bodyCol);
          illuList.append(card);
        }
        illuPanel.append(illuList);
      }

      secThemes.append(illuPanel);
    }

    // 1.5 日夜外观锁定条（无损改写随系统切换日夜的美化媒体查询 + :root color-scheme，不修改主题原文件）
    const activeSchemeLock =
      studio.colorSchemeLock === 'light' || studio.colorSchemeLock === 'dark'
        ? studio.colorSchemeLock
        : 'auto';
    const schemeBar = el('div', 'stm-theme-scheme-bar');
    const schemeLabel = el('span', 'stm-theme-scheme-label', '日夜外观');
    schemeLabel.title =
      '固定随浏览器自动切换日夜的美化主题（仅作用于自适应日夜美化，绝不修改主题原文件；固定单色主题不受影响）';
    const schemeSeg = el('div', 'stm-theme-scheme-seg');
    schemeSeg.setAttribute('role', 'radiogroup');
    schemeSeg.setAttribute('aria-label', '美化日夜锁定');
    const schemeOptions = [
      { id: 'auto', label: '跟随系统', icon: '' },
      { id: 'light', label: '固定白天', icon: 'sun' },
      { id: 'dark', label: '固定夜间', icon: 'moon' },
    ];
    for (const opt of schemeOptions) {
      const checked = activeSchemeLock === opt.id;
      const btn = el('button', `stm-theme-scheme-btn${checked ? ' is-active' : ''}`);
      btn.type = 'button';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(checked));
      if (opt.icon) {
        const ico = el('span', 'stm-theme-btn-icon');
        ico.innerHTML = svgMarkup(opt.icon);
        btn.append(ico);
      }
      btn.append(el('span', '', opt.label));
      btn.addEventListener('click', () => {
        if (activeSchemeLock === opt.id) return;
        const nextStudio = { ...store.get().appearanceStudio, colorSchemeLock: opt.id };
        updateAppearanceStudio(nextStudio);
        toastMessage(
          opt.id === 'light'
            ? '已固定白天外观（仅对随系统切换日夜的美化生效）'
            : opt.id === 'dark'
              ? '已固定夜间外观（仅对随系统切换日夜的美化生效）'
              : '已恢复跟随系统日夜外观',
          'info',
        );
      });
      schemeSeg.append(btn);
    }
    schemeBar.append(schemeLabel, schemeSeg);
    secThemes.append(schemeBar);

    // 1.6 日夜自动切换（默认收起零干扰，支持跟随系统深浅或按小时定时，自动成套切换「酒馆主题 + Aa 排版配色」）
    void primeHostBackgroundsModule({ doc });
    void primeHostWindowBackdropModule({ doc });
    void primeHostPowerUserModule({ doc });
    if (!hostBgFetchInFlight && !themeBgPreloadAttempted) {
      hostBgFetchInFlight = true;
      themeBgPreloadAttempted = true;
      const prevBgSig = cachedHostBgFiles.join('\n');
      void fetchHostBackgroundLibrary({ getContext, doc })
        .then(list => {
          if (Array.isArray(list) && list.length > 0) {
            cachedHostBgFiles = list;
            if (isOpen && activeTab === 'themes' && expandedCompanionTheme && list.join('\n') !== prevBgSig) {
              renderBodyPreservingScroll();
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          hostBgFetchInFlight = false;
        });
    }
    if (!doc?.getElementById?.('themes') && hostTheme.themeNames.length <= 1 && !themeCatalogFallbackInFlight && !themeCatalogFallbackAttempted) {
      themeCatalogFallbackInFlight = true;
      themeCatalogFallbackAttempted = true;
      const beforeCount = hostTheme.themeNames.length;
      void fetchHostThemeCatalog({ getContext, doc })
        .then(catalog => {
          if (catalog?.themesByName instanceof Map) {
            cachedThemeCatalogMap = catalog.themesByName;
          }
          if (isOpen && (catalog?.themeNames?.length || 0) > beforeCount) {
            renderBodyPreservingScroll();
          }
        })
        .catch(() => {})
        .finally(() => {
          themeCatalogFallbackInFlight = false;
        });
    }
    const dayNightCfg = normalizeDayNightAuto(studio.dayNightAuto);
    const padHour = h => `${String(h).padStart(2, '0')}:00`;
    let prefersDarkNow = false;
    try {
      prefersDarkNow = Boolean(globalThis.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
    } catch {
      prefersDarkNow = false;
    }
    const activeDayNightPeriod = resolveDayNightPeriod(dayNightCfg, { prefersDark: prefersDarkNow });
    const dayNightStatusText =
      dayNightCfg.mode === 'system'
        ? `跟随系统 · ${activeDayNightPeriod === 'night' ? '当前夜间' : '当前白天'}`
        : dayNightCfg.mode === 'schedule'
          ? `定时 ${padHour(dayNightCfg.dayStartHour)}–${padHour(dayNightCfg.nightStartHour)}`
          : '已关闭';

    const dayNightCard = el(
      'div',
      `stm-theme-daynight-card${dayNightCardOpen ? ' is-open' : ''}${dayNightCfg.mode !== 'off' ? ' is-enabled' : ''}`,
    );
    const dayNightHead = el('button', 'stm-theme-daynight-head');
    dayNightHead.type = 'button';
    dayNightHead.dataset.daynightToggle = '1';
    dayNightHead.setAttribute('aria-expanded', String(dayNightCardOpen));
    const dnLeft = el('span', 'stm-theme-daynight-head-left');
    const dnIco = el('span', 'stm-theme-btn-icon');
    dnIco.innerHTML = svgMarkup(activeDayNightPeriod === 'night' ? 'moon' : 'sun');
    dnLeft.append(dnIco, el('span', 'stm-theme-daynight-title', '日夜自动切换'));
    const dnRight = el('span', 'stm-theme-daynight-head-right');
    dnRight.append(
      el(
        'span',
        `stm-theme-daynight-badge${dayNightCfg.mode !== 'off' ? ' is-on' : ''}`,
        dayNightStatusText,
      ),
      el('span', 'stm-theme-daynight-caret', dayNightCardOpen ? '▴' : '▾'),
    );
    dayNightHead.append(dnLeft, dnRight);
    dayNightHead.addEventListener('click', () => {
      dayNightCardOpen = !dayNightCardOpen;
      renderBodyPreservingScroll();
    });
    dayNightCard.append(dayNightHead);

    if (dayNightCardOpen) {
      const dnBody = el('div', 'stm-theme-daynight-body');

      // 模式三选一
      const modeRow = el('div', 'stm-theme-daynight-row');
      modeRow.append(el('span', 'stm-theme-daynight-label', '触发方式'));
      const modeSeg = el('div', 'stm-theme-scheme-seg');
      modeSeg.setAttribute('role', 'radiogroup');
      modeSeg.setAttribute('aria-label', '日夜自动切换方式');
      const dnModes = [
        { id: 'off', label: '关闭' },
        { id: 'system', label: '跟随系统' },
        { id: 'schedule', label: '定时切换' },
      ];
      for (const m of dnModes) {
        const checked = dayNightCfg.mode === m.id;
        const mBtn = el('button', `stm-theme-scheme-btn${checked ? ' is-active' : ''}`, m.label);
        mBtn.type = 'button';
        mBtn.dataset.daynightMode = m.id;
        mBtn.setAttribute('role', 'radio');
        mBtn.setAttribute('aria-checked', String(checked));
        mBtn.addEventListener('click', () => {
          if (dayNightCfg.mode === m.id) return;
          const curStudio = store.get().appearanceStudio || {};
          const curDn = normalizeDayNightAuto(curStudio.dayNightAuto);
          const nextStudio = {
            ...curStudio,
            dayNightAuto: { ...curDn, mode: m.id },
          };
          updateAppearanceStudio(nextStudio);
          onDayNightConfigChanged?.({ force: m.id !== 'off' });
          if (m.id === 'off') {
            toastMessage('已关闭日夜自动切换', 'info');
          } else if (!curDn.dayProfile && !curDn.nightProfile) {
            toastMessage(
              `已开启「${m.label}」，请先在下方分别点「存当前为白天 / 夜间」录入两套方案`,
              'info',
            );
          } else {
            toastMessage(`已开启日夜自动切换（${m.label}）`, 'success');
          }
        });
        modeSeg.append(mBtn);
      }
      modeRow.append(modeSeg);
      dnBody.append(modeRow);

      // 定时模式小时选择
      if (dayNightCfg.mode === 'schedule') {
        const timeRow = el('div', 'stm-theme-daynight-row stm-theme-daynight-time-row');
        timeRow.append(el('span', 'stm-theme-daynight-label', '切换时段'));
        const pickers = el('div', 'stm-theme-daynight-hours');

        const buildHourPicker = (labelText, fieldKey, currentVal) => {
          const wrap = el('label', 'stm-theme-daynight-hour-item');
          wrap.append(el('span', 'stm-theme-daynight-hour-lbl', labelText));
          const sel = el('select', 'stm-theme-daynight-select');
          sel.dataset.daynightHour = fieldKey;
          for (let h = 0; h < 24; h += 1) {
            const opt = el('option', '', padHour(h));
            opt.value = String(h);
            if (h === currentVal) opt.selected = true;
            sel.append(opt);
          }
          sel.addEventListener('change', () => {
            const nextHour = Number(sel.value);
            if (!Number.isFinite(nextHour)) return;
            const curStudio = store.get().appearanceStudio || {};
            const curDn = normalizeDayNightAuto(curStudio.dayNightAuto);
            updateAppearanceStudio({
              ...curStudio,
              dayNightAuto: { ...curDn, [fieldKey]: nextHour },
            });
            onDayNightConfigChanged?.({ force: true });
          });
          wrap.append(sel);
          return wrap;
        };

        pickers.append(
          buildHourPicker('白天', 'dayStartHour', dayNightCfg.dayStartHour),
          buildHourPicker('夜间', 'nightStartHour', dayNightCfg.nightStartHour),
        );
        timeRow.append(pickers);
        dnBody.append(timeRow);
      }

      // 白天 / 夜间两套方案卡片
      const slotsGrid = el('div', 'stm-theme-daynight-slots');
      const slotDefs = [
        {
          period: 'day',
          title: '白天方案',
          icon: 'sun',
          profile: dayNightCfg.dayProfile,
          captureText: '存当前为白天',
        },
        {
          period: 'night',
          title: '夜间方案',
          icon: 'moon',
          profile: dayNightCfg.nightProfile,
          captureText: '存当前为夜间',
        },
      ];
      for (const def of slotDefs) {
        const isCurrentPeriod = dayNightCfg.mode !== 'off' && activeDayNightPeriod === def.period;
        const slotCard = el(
          'div',
          `stm-theme-daynight-slot${isCurrentPeriod ? ' is-current' : ''}${def.profile ? ' is-filled' : ''}`,
        );
        const slotTop = el('div', 'stm-theme-daynight-slot-top');
        const slotTitleWrap = el('span', 'stm-theme-daynight-slot-title');
        const sIco = el('span', 'stm-theme-btn-icon');
        sIco.innerHTML = svgMarkup(def.icon);
        slotTitleWrap.append(sIco, el('span', '', def.title));
        slotTop.append(slotTitleWrap);
        if (isCurrentPeriod) {
          slotTop.append(el('span', 'stm-theme-pill is-current', '当前时段'));
        }
        slotCard.append(slotTop);

        const summaryText = def.profile
          ? def.profile.theme || '仅 Aa 排版配色'
          : '未设置（切好主题与文字色后点下方录入）';
        const sumEl = el(
          'div',
          `stm-theme-daynight-slot-summary${def.profile ? '' : ' is-empty'}`,
          summaryText,
        );
        sumEl.title = summaryText;
        slotCard.append(sumEl);

        if (def.profile) {
          const tags = ['含 Aa 排版配色'];
          if (def.profile.colorSchemeLock === 'light') tags.push('锁白天');
          else if (def.profile.colorSchemeLock === 'dark') tags.push('锁夜间');
          slotCard.append(el('div', 'stm-theme-daynight-slot-meta', tags.join(' · ')));
        }

        const btnRow = el('div', 'stm-theme-daynight-slot-actions');
        const capBtn = el('button', 'stm-theme-mini-btn is-primary', def.captureText);
        capBtn.type = 'button';
        capBtn.dataset.daynightCapture = def.period;
        capBtn.title = `把当前正在用的酒馆美化主题与 Aa 排版配色保存为「${def.title}」`;
        capBtn.addEventListener('click', () => {
          const res = captureDayNightProfile({
            period: def.period,
            getContext,
            store,
            doc,
          });
          if (res?.ok) {
            onAppearanceChanged?.();
            toastMessage(
              `已将当前「${res.profile?.theme || '当前主题'} + Aa 排版配色」存为${def.title}`,
              'success',
            );
            renderBodyPreservingScroll();
          }
        });
        btnRow.append(capBtn);

        if (def.profile) {
          const previewBtn = el('button', 'stm-theme-mini-btn', '试看');
          previewBtn.type = 'button';
          previewBtn.dataset.daynightPreview = def.period;
          previewBtn.title = `立即切换预览已保存的「${def.title}」`;
          previewBtn.addEventListener('click', () => {
            const res = applyDayNightProfileNow({
              period: def.period,
              getContext,
              store,
              doc,
              baselineTracker,
              respectCharBinding: false,
              force: true,
              onAsyncApplied: () => {
                onAppearanceChanged?.();
                renderBodyPreservingScroll();
              },
            });
            if (res?.themeMissing) {
              toastMessage(
                `未找到${def.title}绑定的主题「${def.profile?.theme || ''}」，请重新保存该方案`,
                'warning',
              );
              return;
            }
            if (res?.retryNeeded || !res?.ok) {
              toastMessage(`切换${def.title}失败，酒馆主题列表尚未就绪，请稍后再试`, 'warning');
              return;
            }
            onAppearanceChanged?.();
            const note = formatCompanionSyncToastNote(res.companionSyncRes);
            toastMessage(note ? `已切换至${def.title}，并${note}` : `已切换至${def.title}`, 'success');
            renderBodyPreservingScroll();
          });

          const clearBtn = el('button', 'stm-theme-mini-btn is-danger', '清空');
          clearBtn.type = 'button';
          clearBtn.dataset.daynightClear = def.period;
          clearBtn.addEventListener('click', () => {
            const res = clearDayNightProfile({ period: def.period, store });
            if (res?.ok) {
              onAppearanceChanged?.();
              toastMessage(`已清空${def.title}`, 'info');
              renderBodyPreservingScroll();
            }
          });
          btnRow.append(previewBtn, clearBtn);
        }

        slotCard.append(btnRow);
        slotsGrid.append(slotCard);
      }
      dnBody.append(slotsGrid);

      dnBody.append(
        el(
          'div',
          'stm-theme-daynight-hint',
          '两套方案均同时保存「酒馆美化主题 + Aa 排版/文字色」；若角色卡已设专属美化，自动切换时不会覆盖该卡专属设置。',
        ),
      );
      dayNightCard.append(dnBody);
    }
    secThemes.append(dayNightCard);

    // 2. 搜索 + 导入美化 + 管理分组栏
    const toolbar = el('div', 'stm-theme-toolbar');
    const searchBox = el('div', 'stm-theme-search-box');
    const sIcon = el('span', 'stm-theme-search-icon');
    sIcon.innerHTML = svgMarkup('search');
    const searchInput = el('input', 'stm-theme-search-input');
    searchInput.type = 'text';
    searchInput.placeholder = '搜索主题名称…';
    searchInput.value = themeSearchQuery;
    searchInput.addEventListener('input', () => {
      themeSearchQuery = searchInput.value;
      renderThemeListOnly();
    });
    searchBox.append(sIcon, searchInput);

    // 原生 label 包裹 file input（桌面 / 安卓 / iOS Safari / iOS TT 全平台 0 手势拦截，支持单选或批量多选 .json）
    const importLabel = el(
      'label',
      `stm-theme-import-btn${themeImporting ? ' is-busy' : ''}`,
    );
    importLabel.title = '直接导入一套或多套酒馆美化主题（.json）';
    const impIcon = el('span', 'stm-theme-btn-icon');
    impIcon.innerHTML = svgMarkup('upload');
    const importTextSpan = el('span', '', themeImporting ? '导入中…' : '导入');
    const importInput = el('input', 'stm-theme-file-input');
    importInput.type = 'file';
    importInput.accept = '.json,application/json';
    importInput.multiple = true;
    importInput.disabled = themeImporting;
    importInput.addEventListener('change', async () => {
      const files = Array.from(importInput.files || []);
      importInput.value = '';
      if (files.length === 0 || themeImporting) return;
      themeImporting = true;
      renderBodyPreservingScroll();
      let importedCount = 0;
      let lastImportedName = '';
      const failedNames = [];
      const activateEach = Boolean(themeImportAutoApply && files.length === 1);
      try {
        for (const file of files) {
          const fileName = String(file?.name || 'theme.json');
          try {
            const text = await file.text();
            const parsedRes = parseThemeJsonFileText(text, fileName);
            if (!parsedRes?.ok || !parsedRes.theme) {
              failedNames.push(fileName);
              continue;
            }
            const saveRes = await saveThemeToHost(parsedRes.theme, {
              getContext,
              doc,
              activate: activateEach,
            });
            const savedName = saveRes?.name || parsedRes.theme.name;
            cachedThemeCatalogMap.set(savedName, { ...parsedRes.theme, name: savedName });
            lastImportedName = savedName;
            importedCount += 1;
          } catch {
            failedNames.push(fileName);
          }
        }
      } finally {
        themeImporting = false;
      }
      if (importedCount > 0) {
        onAppearanceChanged?.();
        if (importedCount === 1 && failedNames.length === 0) {
          toastMessage(
            activateEach
              ? `已导入并应用美化「${lastImportedName}」`
              : `已导入美化「${lastImportedName}」至主题库（保持当前主题不变）`,
            'success',
          );
        } else if (failedNames.length > 0) {
          toastMessage(
            `已导入 ${importedCount} 套美化，跳过 ${failedNames.length} 个无效文件`,
            'warning',
          );
        } else {
          toastMessage(`已批量导入 ${importedCount} 套美化主题`, 'success');
        }
      } else if (failedNames.length > 0) {
        toastMessage('未能识别为有效的酒馆美化主题（.json）', 'warning');
      }
      renderBodyPreservingScroll();
    });
    importLabel.append(impIcon, importTextSpan, importInput);

    const manageGrpBtn = el(
      'button',
      `stm-theme-manage-btn${themeGroupManageOpen ? ' is-active' : ''}`,
    );
    manageGrpBtn.type = 'button';
    const gIcon = el('span', 'stm-theme-btn-icon');
    gIcon.innerHTML = svgMarkup('folderplus');
    manageGrpBtn.append(
      gIcon,
      el('span', '', nativeGroups.length > 0 ? `分组 (${nativeGroups.length})` : '新建分组'),
    );
    manageGrpBtn.addEventListener('click', () => {
      themeGroupManageOpen = !themeGroupManageOpen;
      renamingThemeGroupId = '';
      renderBodyPreservingScroll();
    });

    toolbar.append(searchBox, importLabel, manageGrpBtn);
    secThemes.append(toolbar);

    const importOptRow = el('div', 'stm-theme-import-opt-row');
    const importOptLabel = el('label', 'stm-theme-import-opt-label');
    const importOptCb = el('input', 'stm-theme-import-opt-cb');
    importOptCb.type = 'checkbox';
    importOptCb.checked = themeImportAutoApply;
    importOptCb.dataset.themeImportAutoApply = '1';
    importOptCb.addEventListener('change', () => {
      themeImportAutoApply = Boolean(importOptCb.checked);
      try {
        globalThis.localStorage?.setItem?.(
          THEME_IMPORT_AUTO_APPLY_STORAGE_KEY,
          themeImportAutoApply ? '1' : '0',
        );
      } catch {
        // ignore storage write error
      }
      lastRenderedSignature = buildRefreshSignature();
    });
    importOptLabel.append(
      importOptCb,
      el('span', '', '单文件导入后立即切换（取消则仅入库，保持当前主题不变）'),
    );
    importOptRow.append(importOptLabel);
    secThemes.append(importOptRow);

    // 2.1 分组管理轻量展开栏
    if (themeGroupManageOpen) {
      const mgrBox = el('div', 'stm-theme-group-mgr');
      const createRow = el('div', 'stm-theme-quick-group-row');
      const grpInput = el('input', 'stm-theme-mini-input');
      grpInput.type = 'text';
      grpInput.placeholder = '输入新分组名称（如：深色 / 浅色 / 极简）…';
      grpInput.value = newThemeGroupDraft;
      grpInput.addEventListener('input', () => {
        newThemeGroupDraft = grpInput.value;
      });
      const doCreate = () => {
        const clean = String(newThemeGroupDraft || grpInput.value || '').trim();
        if (!clean) {
          toastMessage('请先输入分组名称', 'warning');
          return;
        }
        const res = createThemeGroup(store.get().appearanceStudio, clean);
        if (!res.ok) {
          toastMessage(
            res.reason === 'duplicate_name'
              ? `分组「${clean}」已存在`
              : res.reason === 'max_groups'
                ? `最多支持 ${MAX_THEME_GROUPS} 个主题分组`
                : '新建分组失败',
            'warning',
          );
          return;
        }
        newThemeGroupDraft = '';
        themeGroupManageOpen = false;
        batchAssignGroupId = res.group.id;
        expandedGroupTheme = '';
        expandedCompanionTheme = '';
        updateAppearanceStudio(res.appearanceStudio);
        toastMessage(`已新建分组「${res.group.name}」，直接点下方主题即可批量勾选归入`, 'success');
      };
      grpInput.addEventListener('keydown', evt => {
        if (evt.key === 'Enter') {
          evt.preventDefault();
          doCreate();
        }
      });
      const createBtn = el('button', 'stm-theme-mini-btn is-primary', '+ 新建分组');
      createBtn.type = 'button';
      createBtn.addEventListener('click', doCreate);
      createRow.append(grpInput, createBtn);
      mgrBox.append(createRow);

      // 若用户装了嘎嘎资源分组且尚无伴侣自建分组，提供一键导入
      if (nativeGroups.length === 0 && smartGroupsFallback?.available && smartGroupsFallback.groups.length > 0) {
        const importRow = el('div', 'stm-theme-stale-row');
        importRow.append(
          el(
            'span',
            'stm-theme-sub-hint',
            `检测到「${smartGroupsFallback.sourceLabel}」含 ${smartGroupsFallback.groups.length} 个主题分组`,
          ),
        );
        const importBtn = el('button', 'stm-theme-mini-btn', '一键导入为伴侣分组');
        importBtn.type = 'button';
        importBtn.addEventListener('click', () => {
          let nextStudio = store.get().appearanceStudio;
          let count = 0;
          for (const g of smartGroupsFallback.groups) {
            const cr = createThemeGroup(nextStudio, g.name);
            if (!cr.ok) continue;
            nextStudio = cr.appearanceStudio;
            count += 1;
            for (const m of g.members || []) {
              nextStudio = toggleThemeInGroup(nextStudio, cr.group.id, m).appearanceStudio;
            }
          }
          if (count > 0) {
            updateAppearanceStudio(nextStudio);
            toastMessage(`已导入 ${count} 个主题分组`, 'success');
          }
        });
        importRow.append(importBtn);
        mgrBox.append(importRow);
      }

      if (nativeGroups.length > 0) {
        const mgrList = el('div', 'stm-theme-group-mgr-list');
        for (const g of nativeGroups) {
          const item = el('div', 'stm-theme-group-mgr-item');
          const memberCount = g.themes.filter(t => hostTheme.themeNames.includes(t)).length;
          if (renamingThemeGroupId === g.id) {
            const editInput = el('input', 'stm-theme-mini-input');
            editInput.type = 'text';
            editInput.value = renameThemeGroupDraft;
            editInput.addEventListener('input', () => {
              renameThemeGroupDraft = editInput.value;
            });
            const doSaveRename = () => {
              const res = renameThemeGroup(
                store.get().appearanceStudio,
                g.id,
                renameThemeGroupDraft || editInput.value,
              );
              if (!res.ok) {
                toastMessage(
                  res.reason === 'duplicate_name' ? '已有同名分组' : '分组名不能为空',
                  'warning',
                );
                return;
              }
              renamingThemeGroupId = '';
              renameThemeGroupDraft = '';
              updateAppearanceStudio(res.appearanceStudio);
            };
            editInput.addEventListener('keydown', evt => {
              if (evt.key === 'Enter') {
                evt.preventDefault();
                doSaveRename();
              } else if (evt.key === 'Escape') {
                renamingThemeGroupId = '';
                renderBodyPreservingScroll();
              }
            });
            const saveBtn = el('button', 'stm-theme-mini-btn is-primary', '保存');
            saveBtn.type = 'button';
            saveBtn.addEventListener('click', doSaveRename);
            const cancelBtn = el('button', 'stm-theme-mini-btn', '取消');
            cancelBtn.type = 'button';
            cancelBtn.addEventListener('click', () => {
              renamingThemeGroupId = '';
              renderBodyPreservingScroll();
            });
            item.append(editInput, saveBtn, cancelBtn);
          } else {
            item.append(
              el('span', 'stm-theme-mgr-name', `${g.name}`),
              el('span', 'stm-theme-mgr-count', `${memberCount} 套`),
            );
            const mgrBtns = el('div', 'stm-theme-mgr-btns');
            const pickBtn = el(
              'button',
              `stm-theme-mini-btn${batchAssignGroupId === g.id ? ' is-primary' : ''}`,
              batchAssignGroupId === g.id ? '正在选' : '选主题',
            );
            pickBtn.type = 'button';
            pickBtn.title = `批量勾选主题归入或移出「${g.name}」`;
            pickBtn.addEventListener('click', () => {
              batchAssignGroupId = batchAssignGroupId === g.id ? '' : g.id;
              if (batchAssignGroupId) {
                themeGroupManageOpen = false;
                expandedGroupTheme = '';
                expandedCompanionTheme = '';
              }
              renderBodyPreservingScroll();
            });
            const editBtn = el('button', 'stm-theme-icon-btn');
            editBtn.type = 'button';
            editBtn.title = '重命名分组';
            editBtn.innerHTML = svgMarkup('edit');
            editBtn.addEventListener('click', () => {
              renamingThemeGroupId = g.id;
              renameThemeGroupDraft = g.name;
              renderBodyPreservingScroll();
            });
            const delBtn = el('button', 'stm-theme-icon-btn is-danger');
            delBtn.type = 'button';
            delBtn.title = '删除分组（不会删除主题本身）';
            delBtn.innerHTML = svgMarkup('trash');
            delBtn.addEventListener('click', () => {
              const res = deleteThemeGroup(store.get().appearanceStudio, g.id);
              if (res.ok) {
                if (activeThemeGroupFilter === g.id) activeThemeGroupFilter = 'all';
                if (batchAssignGroupId === g.id) batchAssignGroupId = '';
                updateAppearanceStudio(res.appearanceStudio);
                toastMessage(`已删除分组「${g.name}」（主题本身已保留）`, 'info');
              }
            });
            mgrBtns.append(pickBtn, editBtn, delBtn);
            item.append(mgrBtns);
          }
          mgrList.append(item);
        }
        mgrBox.append(mgrList);
      }
      secThemes.append(mgrBox);
    }

    // 3. 批量归组引导条 或 分组筛选胶囊条
    const activeBatchGroup = batchAssignGroupId
      ? nativeGroups.find(g => g.id === batchAssignGroupId) || null
      : null;
    if (!activeBatchGroup && batchAssignGroupId) {
      batchAssignGroupId = '';
    }

    if (activeBatchGroup) {
      const pickedCount = activeBatchGroup.themes.filter(t => hostTheme.themeNames.includes(t)).length;
      const batchBar = el('div', 'stm-theme-batch-banner');
      const batchCopy = el('div', 'stm-theme-batch-copy');
      batchCopy.append(
        el('strong', 'stm-theme-batch-title', `正在为「${activeBatchGroup.name}」挑选主题（已选 ${pickedCount} 套）`),
        el('span', 'stm-theme-sub-hint', '直接点击下方任意主题勾选归入或取消，选完点右侧「完成」'),
      );
      const doneBtn = el('button', 'stm-theme-mini-btn is-primary', '完成');
      doneBtn.type = 'button';
      doneBtn.addEventListener('click', () => {
        activeThemeGroupFilter = activeBatchGroup.id;
        batchAssignGroupId = '';
        renderBodyPreservingScroll();
      });
      batchBar.append(batchCopy, doneBtn);
      secThemes.append(batchBar);
    } else {
      const pillsRow = el('div', 'stm-theme-filter-pills');
      const linkedCount = hostTheme.themeNames.filter(
        n => getThemeCompanionBinding(studio, n).totalCount > 0,
      ).length;

      const filterEntries = [{ key: 'all', label: `全部 (${hostTheme.themeNames.length})` }];
      if (groupsState.favoriteSet.size > 0) {
        filterEntries.push({ key: 'fav', label: `收藏 (${groupsState.favoriteSet.size})` });
      }
      if (linkedCount > 0) {
        filterEntries.push({ key: 'linked', label: `已绑联动 (${linkedCount})` });
      }
      for (const grp of groupsState.groups) {
        filterEntries.push({ key: grp.id, label: `${grp.name} (${grp.members.length})` });
      }
      if (groupsState.groups.length > 0 && groupsState.uncategorized.length > 0) {
        filterEntries.push({
          key: '__uncategorized__',
          label: `未分组 (${groupsState.uncategorized.length})`,
        });
      }

      const buildPill = entry => {
        const btn = el(
          'button',
          `stm-theme-filter-pill${activeThemeGroupFilter === entry.key ? ' is-active' : ''}`,
          entry.label,
        );
        btn.type = 'button';
        btn.addEventListener('click', () => {
          activeThemeGroupFilter =
            activeThemeGroupFilter === entry.key && entry.key !== 'all' ? 'all' : entry.key;
          renderBodyPreservingScroll();
        });
        return btn;
      };

      const manyFilters = filterEntries.length > 8;
      pillsRow.classList.toggle('is-many', manyFilters);
      if (manyFilters) {
        const selectEl = el('select', 'stm-theme-group-select');
        selectEl.setAttribute('aria-label', '按分组筛选主题');
        for (const entry of filterEntries) {
          const opt = el('option', '', entry.label);
          opt.value = entry.key;
          selectEl.append(opt);
        }
        selectEl.value = activeThemeGroupFilter;
        selectEl.addEventListener('change', () => {
          activeThemeGroupFilter = selectEl.value || 'all';
          renderBodyPreservingScroll();
        });

        const stripEl = el('div', 'stm-theme-filter-strip');
        let activeNode = null;
        for (const entry of filterEntries) {
          const btn = buildPill(entry);
          if (activeThemeGroupFilter === entry.key) activeNode = btn;
          stripEl.append(btn);
        }
        pillsRow.append(selectEl, stripEl);
        if (activeNode && typeof activeNode.scrollIntoView === 'function') {
          try {
            activeNode.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          } catch {
            // 忽略低版本 WebView 参数不支持
          }
        }
      } else {
        for (const entry of filterEntries) {
          pillsRow.append(buildPill(entry));
        }
      }
      secThemes.append(pillsRow);
    }

    // 4. 主题列表容器（供搜索时局部无抖动刷新）
    themeListWrapEl = el('div', 'stm-theme-list');
    secThemes.append(themeListWrapEl);
    renderThemeListOnly();

    bodyEl.append(secThemes);
  }

  function renderBody() {
    const doc = globalThis.document;
    if (!doc || !bodyEl) return;
    bodyEl.replaceChildren();
    themeListWrapEl = null;

    const current = store.get();
    const vibe = current.vibe;
    const ctx = getContext?.();
    const entityMeta = getCurrentEntityMeta(ctx);

    // 顶部双页签：排版与背景 | 主题管理
    dockEl?.classList?.toggle?.('is-themes-tab', activeTab === 'themes');
    bodyEl.append(renderTopNavTabs(doc, current, ctx));

    if (activeTab === 'themes') {
      renderThemesTab(doc, current, ctx);
      lastRenderedSignature = buildRefreshSignature();
      return;
    }

    // =========================================================================
    // 0. 角色专属美化一键绑定条（酒馆界面美化主题 + 伴侣 Aa 排版配色）
    // =========================================================================
    if (entityMeta?.active) {
      const binding = getAppearanceBindingForEntity(current.appearanceStudio, ctx);
      const hostTheme = getHostThemeState({ getContext, doc });
      const bindBar = el('section', `stm-reader-bind-bar${binding ? ' is-bound' : ''}`);
      const bindHead = el('div', 'stm-reader-bind-head');

      const titleGroup = el('div', 'stm-reader-bind-title-group');
      const iconSpan = el('span', 'stm-reader-bind-icon');
      iconSpan.innerHTML = svgMarkup('palette');
      const titleText = el('span', 'stm-reader-bind-title', `${entityMeta.name || '当前角色'} · 专属美化`);
      const badgeText = !binding
        ? '未绑定'
        : binding.theme && binding.vibe
          ? '主题 + Aa'
          : binding.theme
            ? '仅主题'
            : '仅 Aa';
      const badge = el('span', `stm-reader-bind-badge${binding ? ' is-bound' : ''}`, badgeText);
      titleGroup.append(iconSpan, titleText, badge);

      const actionWrap = el('div', 'stm-reader-bind-actions');
      if (!binding) {
        const bindBtn = el('button', 'stm-reader-bind-btn is-primary', '绑当前美化');
        bindBtn.type = 'button';
        bindBtn.title = '将当前勾选的酒馆主题 / Aa 排版绑定到此角色，切卡自动切换与还原';
        bindBtn.addEventListener('click', () => {
          if (!bindIncludeTheme && !bindIncludeVibe) {
            toastMessage('请至少保留「酒馆主题」或「Aa 排版」其中一项', 'info');
            return;
          }
          const useTheme = Boolean(bindIncludeTheme && hostTheme.activeTheme);
          const useVibe = Boolean(bindIncludeVibe);
          if (!useTheme && !useVibe) {
            toastMessage('当前未检测到可绑定的酒馆主题，可勾选「Aa 排版」或先在酒馆保存主题', 'info');
            return;
          }
          const res = bindCurrentAppearanceToEntity({
            getContext,
            store,
            doc,
            baselineTracker,
            includeTheme: useTheme,
            includeVibe: useVibe,
          });
          if (res.ok) {
            onAppearanceChanged?.();
            const parts = [];
            if (res.binding?.theme) parts.push(`主题「${res.binding.theme}」`);
            if (res.binding?.vibe) parts.push('Aa 排版配色');
            toastMessage(`已为「${entityMeta.name}」绑定专属美化：${parts.join(' + ')}`, 'success');
            renderBodyPreservingScroll();
          }
        });
        actionWrap.append(bindBtn);
      } else {
        const themeDrifted = Boolean(
          binding.theme && hostTheme.activeTheme && binding.theme !== hostTheme.activeTheme,
        );
        if (themeDrifted) {
          const reapplyBtn = el('button', 'stm-reader-bind-btn is-primary stm-reader-reapply-btn', '切回已绑');
          reapplyBtn.type = 'button';
          reapplyBtn.title = `立即切回本卡已绑定的美化主题「${binding.theme}」`;
          reapplyBtn.addEventListener('click', () => {
            const res = reapplyBoundAppearanceForEntity({
              getContext,
              store,
              doc,
            });
            if (res?.themeMissing) {
              toastMessage(`酒馆主题列表中找不到「${binding.theme}」，请检查是否已改名或删除`, 'warning');
            } else if (res?.ok) {
              onAppearanceChanged?.();
              toastMessage(`已切回「${entityMeta.name}」绑定的主题：${binding.theme}`, 'success');
              renderBodyPreservingScroll();
            } else {
              toastMessage(`切回绑定主题「${binding.theme}」未生效，请检查酒馆主题列表`, 'warning');
            }
          });
          actionWrap.append(reapplyBtn);
        }

        const updateBtn = el('button', 'stm-reader-bind-btn', '更新为当前');
        updateBtn.type = 'button';
        updateBtn.title = '将当前酒馆主题与 Aa 排版重新保存到此角色专属美化';
        updateBtn.addEventListener('click', () => {
          const wantTheme = Boolean(binding.theme || (bindIncludeTheme && hostTheme.activeTheme));
          const wantVibe = Boolean(binding.vibe || bindIncludeVibe);
          const res = bindCurrentAppearanceToEntity({
            getContext,
            store,
            doc,
            baselineTracker,
            includeTheme: wantTheme,
            includeVibe: wantVibe,
          });
          if (res.ok) {
            onAppearanceChanged?.();
            const parts = [];
            if (res.binding?.theme) parts.push(`主题「${res.binding.theme}」`);
            if (res.binding?.vibe) parts.push('Aa 排版配色');
            toastMessage(`已更新「${entityMeta.name}」的专属美化：${parts.join(' + ')}`, 'success');
            renderBodyPreservingScroll();
          }
        });

        const unbindBtn = el('button', 'stm-reader-bind-btn is-ghost', '解绑');
        unbindBtn.type = 'button';
        unbindBtn.title = '解除当前角色的专属美化，并立即还原全局默认外观';
        unbindBtn.addEventListener('click', () => {
          const res = unbindAppearanceForEntity({
            getContext,
            store,
            doc,
            baselineTracker,
          });
          if (res.ok) {
            onAppearanceChanged?.();
            toastMessage(`已解除「${entityMeta.name}」专属美化并还原默认外观`, 'info');
            renderBodyPreservingScroll();
          }
        });
        actionWrap.append(updateBtn, unbindBtn);
      }

      bindHead.append(titleGroup, actionWrap);
      bindBar.append(bindHead);

      if (!binding) {
        const scopeRow = el('div', 'stm-reader-bind-scopes');
        const themeScopeBtn = el(
          'button',
          `stm-reader-scope-chip${bindIncludeTheme ? ' is-active' : ''}`,
          hostTheme.activeTheme ? `酒馆主题：${hostTheme.activeTheme}` : '酒馆主题',
        );
        themeScopeBtn.type = 'button';
        themeScopeBtn.dataset.bindScope = 'theme';
        themeScopeBtn.setAttribute('aria-pressed', bindIncludeTheme ? 'true' : 'false');
        themeScopeBtn.addEventListener('click', () => {
          bindIncludeTheme = !bindIncludeTheme;
          renderBodyPreservingScroll();
        });

        const vibeScopeBtn = el(
          'button',
          `stm-reader-scope-chip${bindIncludeVibe ? ' is-active' : ''}`,
          'Aa 排版与配色',
        );
        vibeScopeBtn.type = 'button';
        vibeScopeBtn.dataset.bindScope = 'vibe';
        vibeScopeBtn.setAttribute('aria-pressed', bindIncludeVibe ? 'true' : 'false');
        vibeScopeBtn.addEventListener('click', () => {
          bindIncludeVibe = !bindIncludeVibe;
          renderBodyPreservingScroll();
        });

        scopeRow.append(themeScopeBtn, vibeScopeBtn);
        bindBar.append(scopeRow);
      } else {
        const descParts = [];
        if (binding.theme) {
          const drifted = Boolean(hostTheme.activeTheme && binding.theme !== hostTheme.activeTheme);
          descParts.push(
            drifted
              ? `已绑主题：${binding.theme}（当前正显示：${hostTheme.activeTheme}）`
              : `已绑主题：${binding.theme}`,
          );
        }
        if (binding.vibe) descParts.push('卡内调 Aa 自动同步到此卡');
        else descParts.push('Aa 跟随全局默认');
        bindBar.append(el('div', 'stm-reader-bind-sub', descParts.join(' · ')));
      }

      bodyEl.append(bindBar);
    }

    // =========================================================================
    // 1. 文字排版（字号 · 边距 · 首行 · 行距）
    // =========================================================================
    const secType = el('section', 'stm-dock-section');
    const secTypeHead = el('div', 'stm-sec-head');
    secTypeHead.append(el('span', 'stm-sec-title', '文字排版'));

    const resetBtn = el('button', 'stm-reset-link', '重置');
    resetBtn.type = 'button';
    resetBtn.title = '将页面排版与背景全部恢复默认';
    resetBtn.addEventListener('click', () => {
      showUrlInput = false;
      fontDrawerOpen = false;
      fontSplitDrawerOpen = false;
      styleTrayMode = 'none';
      manualPaletteTone = '';
      commitVibe({
        backdropMode: 'theme',
        backdropBrightness: 42,
        backdropClarity: 100,
        themeBackdropBrightness: 100,
        themeBackdropClarity: 100,
        fontSizePx: 0,
        fontScale: 100,
        paddingX: 0,
        desktopPaddingX: 0,
        lineHeight: 0,
        paragraphIndent: 'default',
        paragraphIndentEm: 2,
        textAlign: 'theme',
        hideAvatars: false,
        bookPageFlow: false,
        fullWidth: false,
        fontChoice: 'default',
        fontFollowStatusBar: true,
        globalFontChoice: 'default',
        quoteFontChoice: 'default',
        bodyColor: '',
        quoteColor: '',
        quoteStyle: 'none',
        quoteMarkColor: '',
        quoteBold: false,
        quoteGlow: false,
        quoteGlowColor: '',
        emColor: '',
        emStyle: 'none',
        emMarkColor: '',
        emItalic: 'default',
      });
    });
    secTypeHead.append(resetBtn);
    secType.append(secTypeHead);

    const typeGrid = el('div', 'stm-type-grid');

    // 1-1 字号：A- 16 +A
    typeGrid.append(
      makeStepPillControl({
        title: '字号',
        leftLabel: 'A−',
        rightLabel: '+A',
        min: 12,
        max: 26,
        step: 1,
        value: vibe.fontSizePx > 0 ? vibe.fontSizePx : 12,
        formatBadge: n => (n <= 12 ? '默认' : `${n}`),
        onStepLeft: () => {
          const cur = store.get().vibe.fontSizePx;
          const next = cur <= 0 ? 15 : cur <= 13 ? 0 : cur - 1;
          commitVibe({ fontSizePx: next });
        },
        onStepRight: () => {
          const cur = store.get().vibe.fontSizePx;
          const next = cur <= 0 ? 17 : Math.min(26, cur + 1);
          commitVibe({ fontSizePx: next });
        },
        onInput: n => scheduleLiveVibe({ fontSizePx: n <= 12 ? 0 : n }),
      }),
    );

    // 1-2 边距：小 - 6 + 大（手机窄屏与电脑宽屏自动独立读写，互不串扰）
    const isMobileWidth = Number(globalThis.innerWidth || 1024) <= 768;
    const padKey = isMobileWidth ? 'paddingX' : 'desktopPaddingX';
    const padMax = isMobileWidth ? 48 : 96;
    const padStep = isMobileWidth ? 2 : 4;
    const curPadVal = vibe[padKey] || 0;

    typeGrid.append(
      makeStepPillControl({
        title: '边距',
        leftLabel: '小−',
        rightLabel: '+大',
        min: 0,
        max: padMax,
        step: padStep,
        value: curPadVal,
        formatBadge: n => (n <= 0 ? (vibe.fullWidth ? '满屏' : '默认') : `${n}`),
        onStepLeft: () => {
          const cur = store.get().vibe[padKey] || 0;
          const next =
            cur <= 0
              ? isMobileWidth
                ? 4
                : 12
              : cur <= padStep
                ? 0
                : Math.max(padStep, cur - padStep * 2);
          commitVibe({ [padKey]: next });
        },
        onStepRight: () => {
          const cur = store.get().vibe[padKey] || 0;
          commitVibe({ [padKey]: Math.min(padMax, cur === 0 ? (isMobileWidth ? 12 : 24) : cur + padStep * 2) });
        },
        onInput: n => scheduleLiveVibe({ [padKey]: n }),
      }),
    );

    // 1-3 首行：[顶格] [缩进]（选中「缩进」时在标题行右侧亮出 1~4 格微调，再次点击已激活项退回原版默认）
    const indentCell = el('div', 'stm-type-cell');
    const indentHead = el('div', 'stm-cell-head');
    indentHead.append(el('span', 'stm-cell-label', '首行'));

    if (vibe.paragraphIndent === 'indent') {
      const curIndentEm = Number.isFinite(Number(vibe.paragraphIndentEm))
        ? Math.min(4, Math.max(1, Math.round(Number(vibe.paragraphIndentEm) * 2) / 2))
        : 2;
      const stepper = el('div', 'stm-indent-stepper');
      const decBtn = el('button', 'stm-indent-step-btn', '−');
      decBtn.type = 'button';
      decBtn.title = '减少缩进 0.5 格';
      decBtn.setAttribute('aria-label', '减少首行缩进格数');
      decBtn.disabled = curIndentEm <= 1;
      decBtn.addEventListener('click', () => {
        const cur = Number(store.get().vibe.paragraphIndentEm) || 2;
        const next = Math.max(1, Math.round((cur - 0.5) * 2) / 2);
        commitVibe({ paragraphIndent: 'indent', paragraphIndentEm: next });
      });

      const valSpan = el('span', 'stm-indent-val', `${curIndentEm}格`);

      const incBtn = el('button', 'stm-indent-step-btn', '+');
      incBtn.type = 'button';
      incBtn.title = '增加缩进 0.5 格';
      incBtn.setAttribute('aria-label', '增加首行缩进格数');
      incBtn.disabled = curIndentEm >= 4;
      incBtn.addEventListener('click', () => {
        const cur = Number(store.get().vibe.paragraphIndentEm) || 2;
        const next = Math.min(4, Math.round((cur + 0.5) * 2) / 2);
        commitVibe({ paragraphIndent: 'indent', paragraphIndentEm: next });
      });

      stepper.append(decBtn, valSpan, incBtn);
      indentHead.append(stepper);
    }
    indentCell.append(indentHead);

    const indentPair = el('div', 'stm-dual-toggle');
    for (const [modeId, modeText] of [
      ['flush', '顶格'],
      ['indent', '缩进'],
    ]) {
      const btn = el(
        'button',
        `stm-toggle-pill${vibe.paragraphIndent === modeId ? ' is-active' : ''}`,
        modeText,
      );
      btn.type = 'button';
      btn.addEventListener('click', () => {
        const next = vibe.paragraphIndent === modeId ? 'default' : modeId;
        commitVibe({ paragraphIndent: next });
      });
      indentPair.append(btn);
    }
    indentCell.append(indentPair);
    typeGrid.append(indentCell);

    // 1-4 行距：紧 - 2.0 + 松
    typeGrid.append(
      makeStepPillControl({
        title: '行距',
        leftLabel: '紧−',
        rightLabel: '+松',
        min: 135,
        max: 240,
        step: 5,
        value: vibe.lineHeight > 0 ? vibe.lineHeight : 135,
        formatBadge: n => (n <= 135 ? '默认' : (n / 100).toFixed(2).replace(/0$/, '')),
        onStepLeft: () => {
          const cur = store.get().vibe.lineHeight;
          const next = cur <= 0 ? 170 : cur <= 140 ? 0 : cur - 5;
          commitVibe({ lineHeight: next });
        },
        onStepRight: () => {
          const cur = store.get().vibe.lineHeight;
          const next = cur <= 0 ? 185 : Math.min(240, cur + 5);
          commitVibe({ lineHeight: next });
        },
        onInput: n => scheduleLiveVibe({ lineHeight: n <= 135 ? 0 : n }),
      }),
    );

    secType.append(typeGrid);

    // 1-5 对齐：[两端对齐] [左对齐] [跟随主题]（两端对齐自动豁免 .lx-bi 等双语行内块；遇到美化自带 justify 导致字距拉宽时可一键切左对齐）
    const curTextAlign = vibe.textAlign || 'justify';
    const alignRow = el('div', 'stm-align-row');
    alignRow.append(el('span', 'stm-cell-label', '对齐'));
    const alignGroup = el('div', 'stm-triple-toggle');
    for (const [alignId, alignLabel, alignTip] of [
      ['justify', '两端对齐', '中文阅读级两端对齐（自动豁免双语行内块防止拉宽）'],
      ['left', '左对齐', '强制左对齐（可覆盖美化主题自带的两端对齐）'],
      ['theme', '跟随主题', '完全不干预对齐方式，保持当前美化原样'],
    ]) {
      const btn = el(
        'button',
        `stm-toggle-pill stm-align-pill${curTextAlign === alignId ? ' is-active' : ''}`,
        alignLabel,
      );
      btn.type = 'button';
      btn.dataset.textAlign = alignId;
      btn.title = alignTip;
      btn.addEventListener('click', () => {
        if (curTextAlign === alignId) return;
        commitVibe({ textAlign: alignId });
      });
      alignGroup.append(btn);
    }
    alignRow.append(alignGroup);
    secType.append(alignRow);
    bodyEl.append(secType);

    // =========================================================================
    // 2. 背景图（角色图 · 自定义 · 原版 + 亮度 / 清晰度）
    // =========================================================================
    const secBg = el('section', 'stm-dock-section');
    const secBgHead = el('div', 'stm-sec-head');
    secBgHead.append(el('span', 'stm-sec-title', '背景图'));
    secBg.append(secBgHead);

    const bgTabs = el('div', 'stm-dock-mode-tabs is-three');
    for (const [modeId, modeLabel] of [
      ['character', '角色图'],
      ['custom', '自定义'],
      ['theme', '原版'],
    ]) {
      const btn = el(
        'button',
        `stm-dock-mode-btn${vibe.backdropMode === modeId ? ' is-active' : ''}`,
        modeLabel,
      );
      btn.type = 'button';
      btn.addEventListener('click', () => {
        showUrlInput = false;
        commitVibe({ backdropMode: modeId });
      });
      bgTabs.append(btn);
    }
    secBg.append(bgTabs);

    if (vibe.backdropMode === 'custom') {
      const customBar = el('div', 'stm-dock-subbar');
      const fileInput = el('input');
      fileInput.type = 'file';
      fileInput.accept = 'image/png,image/jpeg,image/webp,image/gif';
      fileInput.hidden = true;
      fileInput.addEventListener('change', () => {
        const f = fileInput.files?.[0];
        fileInput.value = '';
        if (f) void handleCustomPickAndCrop(f);
      });

      const subActs = el('div', 'stm-dock-subactions');
      const pickBtn = el(
        'button',
        'stm-dock-chip-btn',
        busyUploading ? '处理中…' : '从图库选图裁切',
      );
      pickBtn.type = 'button';
      pickBtn.disabled = busyUploading;
      pickBtn.addEventListener('click', () => fileInput.click());

      const linkBtn = el(
        'button',
        `stm-dock-chip-btn${showUrlInput ? ' is-active' : ''}`,
        '粘贴图床直链',
      );
      linkBtn.type = 'button';
      linkBtn.addEventListener('click', () => {
        showUrlInput = !showUrlInput;
        renderBodyPreservingScroll({ revealSelector: showUrlInput ? '.stm-dock-url-row' : '' });
      });

      subActs.append(fileInput, pickBtn, linkBtn);
      customBar.append(subActs);

      if (vibe.customBackdropUrl) {
        customBar.append(
          el('span', 'stm-dock-subhint', vibe.customBackdropName || '已设自定义图'),
        );
      }
      secBg.append(customBar);

      if (showUrlInput) {
        secBg.append(
          makeInlineUrlRow({
            initialValue: vibe.customBackdropUrl.startsWith('http') ? vibe.customBackdropUrl : '',
            placeholder: '粘贴 https:// 图床图片直链…',
            onApply: raw => {
              const safe = sanitizeAssetUrl(raw);
              if (!safe) {
                toastMessage('请粘贴有效的 http(s) 图片直链', 'warning');
                return;
              }
              showUrlInput = false;
              commitVibe({ customBackdropUrl: safe, customBackdropName: '图床直链' });
            },
          }),
        );
      }
    }

    const isThemeBackdrop = vibe.backdropMode === 'theme';
    const slidersRow = el('div', 'stm-mufy-grid');
    if (isThemeBackdrop) {
      const themeBrightVal = Number.isFinite(Number(vibe.themeBackdropBrightness))
        ? Number(vibe.themeBackdropBrightness)
        : 100;
      const themeClarityVal = Number.isFinite(Number(vibe.themeBackdropClarity))
        ? Number(vibe.themeBackdropClarity)
        : 100;
      slidersRow.append(
        makePercentSlider({
          label: '亮度',
          min: 15,
          max: 200,
          value: themeBrightVal,
          onInput: val => scheduleLiveVibe({ themeBackdropBrightness: val }),
          onChange: val => commitVibe({ themeBackdropBrightness: val }, { reRender: false }),
        }),
        makePercentSlider({
          label: '清晰度',
          min: 0,
          max: 100,
          value: themeClarityVal,
          onInput: val => scheduleLiveVibe({ themeBackdropClarity: val }),
          onChange: val => commitVibe({ themeBackdropClarity: val }, { reRender: false }),
        }),
      );
    } else {
      slidersRow.append(
        makePercentSlider({
          label: '亮度',
          min: 8,
          max: 100,
          value: vibe.backdropBrightness,
          onInput: val => {
            manualPaletteTone = '';
            scheduleLiveVibe({ backdropBrightness: val });
          },
          onChange: val => {
            manualPaletteTone = '';
            commitVibe({ backdropBrightness: val }, { reRender: styleTrayMode !== 'none' });
          },
        }),
        makePercentSlider({
          label: '清晰度',
          min: 0,
          max: 100,
          value: vibe.backdropClarity,
          onInput: val => scheduleLiveVibe({ backdropClarity: val }),
          onChange: val => commitVibe({ backdropClarity: val }, { reRender: false }),
        }),
      );
    }
    secBg.append(slidersRow);

    bodyEl.append(secBg);

    // =========================================================================
    // 3. 文字样式（经典搭配按需展开 + 正文 · 对话 · 内心内联低饱和调色与荧光笔/虚线装饰）
    // =========================================================================
    const secColor = el('section', 'stm-dock-section');
    const secColorHead = el('div', 'stm-sec-head');
    secColorHead.append(el('span', 'stm-sec-title', '文字样式'));

    const colorPresetsBar = el('div', 'stm-color-presets');
    const customRecipes = Array.isArray(current.customTextRecipes) ? current.customTextRecipes : [];
    const matchedRecipe = matchActiveStyleRecipe(vibe, customRecipes);
    const recipesOpen = styleTrayMode === 'recipes';
    const recipesBtn = el(
      'button',
      `stm-color-preset-btn stm-recipes-toggle${matchedRecipe ? ' is-active' : ''}${recipesOpen ? ' is-open' : ''}`,
      matchedRecipe
        ? `搭配·${matchedRecipe.label} ${recipesOpen ? '▴' : '▾'}`
        : `经典搭配 ${recipesOpen ? '▴' : '▾'}`,
    );
    recipesBtn.type = 'button';
    recipesBtn.title = '展开深色底/浅色底精选与自定义成套文字搭配（只改文字样式，绝不改动背景图与亮度）';
    recipesBtn.addEventListener('click', () => {
      styleTrayMode = recipesOpen ? 'none' : 'recipes';
      if (styleTrayMode !== 'recipes') {
        recipeCreateOpen = false;
      }
      renderBodyPreservingScroll({ revealSelector: styleTrayMode === 'recipes' ? '.stm-style-tray' : '' });
    });
    colorPresetsBar.append(recipesBtn);

    const isDefaultStyles = isDefaultTextStyle(vibe);
    const defaultColorBtn = el(
      'button',
      `stm-color-preset-btn${isDefaultStyles ? ' is-active' : ''}`,
      '默认',
    );
    defaultColorBtn.type = 'button';
    defaultColorBtn.title = '恢复原美化主题的默认文字颜色与装饰样式';
    defaultColorBtn.addEventListener('click', () => {
      if (isDefaultStyles && styleTrayMode === 'none') return;
      styleTrayMode = 'none';
      manualPaletteTone = '';
      commitVibe({
        bodyColor: '',
        quoteColor: '',
        quoteStyle: 'none',
        quoteMarkColor: '',
        quoteBold: false,
        quoteGlow: false,
        quoteGlowColor: '',
        emColor: '',
        emStyle: 'none',
        emMarkColor: '',
        emItalic: 'default',
      });
    });
    colorPresetsBar.append(defaultColorBtn);

    secColorHead.append(colorPresetsBar);
    secColor.append(secColorHead);

    const colorGrid = el('div', 'stm-color-grid');
    for (const slot of TEXT_COLOR_SLOTS) {
      const customHex = sanitizeHexColor(vibe[slot.key]);
      const effectiveHex = customHex || resolveThemeColorHex(doc, slot.cssVar, slot.fallbackHex);
      const curStyle = slot.styleKey ? vibe[slot.styleKey] || 'none' : 'none';
      const curMark = slot.markKey ? sanitizeHexColor(vibe[slot.markKey]) : '';
      const curItalic = slot.italicKey ? vibe[slot.italicKey] || 'default' : 'default';
      const curBold = Boolean(slot.boldKey && vibe[slot.boldKey]);
      const curGlow = Boolean(slot.glowKey && vibe[slot.glowKey]);
      const hasCustom = Boolean(
        customHex || curStyle !== 'none' || curMark || curItalic !== 'default' || curBold || curGlow,
      );
      const slotOpen = styleTrayMode === slot.id;

      let stateText = '默认';
      if (hasCustom) {
        const decoOpt = TEXT_DECO_OPTIONS.find(d => d.id === curStyle);
        if (decoOpt?.shortLabel) {
          stateText = decoOpt.shortLabel;
        } else if (curBold && curGlow) {
          stateText = '粗·光';
        } else if (curBold) {
          stateText = '加粗';
        } else if (curGlow) {
          stateText = '发光';
        } else if (slot.italicKey && curItalic !== 'default') {
          stateText = curItalic === 'normal' ? '正体' : '斜体';
        } else {
          stateText = '';
        }
      }

      const pill = el(
        'div',
        `stm-color-pill${hasCustom ? ' is-active' : ''}${slotOpen ? ' is-open' : ''}`,
      );
      const trigger = el('button', 'stm-color-trigger');
      trigger.type = 'button';
      trigger.title = slot.hint;
      trigger.setAttribute('aria-expanded', slotOpen ? 'true' : 'false');

      const swatch = el('span', 'stm-color-swatch');
      swatch.style.setProperty('--stm-swatch', effectiveHex);

      const nameSpan = el('span', 'stm-color-label', slot.label);
      const stateSpan = el('span', 'stm-color-state', stateText);

      trigger.addEventListener('click', () => {
        styleTrayMode = slotOpen ? 'none' : slot.id;
        renderBodyPreservingScroll({ revealSelector: styleTrayMode !== 'none' ? '.stm-style-tray' : '' });
      });

      trigger.append(swatch, nameSpan, stateSpan);
      pill.append(trigger);

      if (hasCustom) {
        const clearBtn = el('button', 'stm-color-reset');
        clearBtn.type = 'button';
        clearBtn.title = `恢复${slot.label}默认样式`;
        clearBtn.setAttribute('aria-label', `恢复${slot.label}默认样式`);
        clearBtn.innerHTML = svgMarkup('close');
        clearBtn.addEventListener('click', evt => {
          evt.preventDefault();
          evt.stopPropagation();
          const patch = { [slot.key]: '' };
          if (slot.styleKey) patch[slot.styleKey] = 'none';
          if (slot.markKey) patch[slot.markKey] = '';
          if (slot.italicKey) patch[slot.italicKey] = 'default';
          if (slot.boldKey) patch[slot.boldKey] = false;
          if (slot.glowKey) patch[slot.glowKey] = false;
          if (slot.glowColorKey) patch[slot.glowColorKey] = '';
          commitVibe(patch);
        });
        pill.append(clearBtn);
      }

      colorGrid.append(pill);
    }
    secColor.append(colorGrid);

    // 互斥展开内联托盘：经典搭配面板（内置 + 用户自定义深底/浅底方案）或 单项调色/装饰/底纹面板
    if (styleTrayMode === 'recipes') {
      const tray = el('div', 'stm-style-tray is-recipes');
      const smartTone = inferSmartPaletteTone(doc, vibe);
      const groups = [
        { tone: 'dark', title: '深底推荐' },
        { tone: 'light', title: '浅底推荐' },
      ];
      const applyRecipe = recipe => {
        manualPaletteTone = '';
        commitVibe({
          bodyColor: recipe.bodyColor || '',
          quoteColor: recipe.quoteColor || '',
          quoteStyle: recipe.quoteStyle || 'none',
          quoteMarkColor: recipe.quoteMarkColor || '',
          quoteBold: Boolean(recipe.quoteBold),
          quoteGlow: Boolean(recipe.quoteGlow),
          quoteGlowColor: recipe.quoteGlowColor || '',
          emColor: recipe.emColor || '',
          emStyle: recipe.emStyle || 'none',
          emMarkColor: recipe.emMarkColor || '',
          emItalic: recipe.emItalic || 'default',
        });
      };

      for (const grp of groups) {
        const grpRow = el(
          'div',
          `stm-recipe-group${smartTone === grp.tone ? ' is-recommended' : ''}`,
        );
        const grpLabel = el('span', 'stm-tray-sublabel', grp.title);
        if (smartTone === grp.tone) {
          grpLabel.title = '根据当前底图亮度或主题明暗自动匹配的适读方向';
        }
        grpRow.append(grpLabel);

        const chipsWrap = el('div', 'stm-recipe-chips');
        const builtinList = TEXT_STYLE_RECIPES.filter(r => r.tone === grp.tone);
        const userList = customRecipes.filter(r => r.tone === grp.tone);

        for (const recipe of builtinList) {
          const isMatched = matchedRecipe?.id === recipe.id;
          const chip = el(
            'button',
            `stm-recipe-chip${isMatched ? ' is-active' : ''}`,
          );
          chip.type = 'button';
          chip.dataset.recipe = recipe.id;
          chip.title = recipe.title;

          const dot = el('span', 'stm-recipe-dot');
          dot.style.setProperty('--stm-dot-color', recipe.quoteColor);
          if (recipe.quoteMarkColor) {
            dot.style.setProperty('--stm-dot-ring', recipe.quoteMarkColor);
            dot.classList.add('has-mark');
          }
          chip.append(dot, el('span', 'stm-recipe-name', recipe.label));
          chip.addEventListener('click', () => applyRecipe(recipe));
          chipsWrap.append(chip);
        }

        for (const recipe of userList) {
          const isMatched = matchedRecipe?.id === recipe.id;
          const wrap = el(
            'span',
            `stm-recipe-chip-wrap is-custom${isMatched ? ' is-active' : ''}`,
          );
          wrap.dataset.customRecipeId = recipe.id;

          const chip = el(
            'button',
            `stm-recipe-chip is-custom${isMatched ? ' is-active' : ''}`,
          );
          chip.type = 'button';
          chip.dataset.recipe = recipe.id;
          chip.dataset.customRecipe = 'true';
          chip.title = `自定义${grp.tone === 'light' ? '浅底' : '深底'}搭配：${recipe.label}（点击一键套用，绝不改动背景）`;

          const dot = el('span', 'stm-recipe-dot');
          dot.style.setProperty(
            '--stm-dot-color',
            recipe.quoteColor || recipe.bodyColor || (grp.tone === 'light' ? '#3d6082' : '#d4b98c'),
          );
          if (recipe.quoteMarkColor) {
            dot.style.setProperty('--stm-dot-ring', recipe.quoteMarkColor);
            dot.classList.add('has-mark');
          }
          chip.append(dot, el('span', 'stm-recipe-name', recipe.label));
          chip.addEventListener('click', () => applyRecipe(recipe));

          const delBtn = el('button', 'stm-recipe-del');
          delBtn.type = 'button';
          delBtn.dataset.deleteRecipe = recipe.id;
          delBtn.title = `删除自定义搭配「${recipe.label}」`;
          delBtn.setAttribute('aria-label', `删除自定义搭配「${recipe.label}」`);
          delBtn.innerHTML = svgMarkup('close');
          delBtn.addEventListener('click', evt => {
            evt.preventDefault();
            evt.stopPropagation();
            const curList = Array.isArray(store.get().customTextRecipes)
              ? store.get().customTextRecipes
              : [];
            const res = removeCustomTextRecipe(curList, recipe.id);
            store.update({ customTextRecipes: res.recipes });
            if (res.removed) {
              toastMessage(`已删除自定义搭配「${res.removed.label}」`, 'info');
            }
            if (isOpen) {
              renderBodyPreservingScroll();
            }
          });

          wrap.append(chip, delBtn);
          chipsWrap.append(wrap);
        }

        grpRow.append(chipsWrap);
        tray.append(grpRow);
      }

      // 底部轻量「存当前样式为自定义深底/浅底搭配」入口
      const saveBar = el('div', 'stm-recipe-save-bar');
      if (!recipeCreateOpen) {
        const addBtn = el('button', 'stm-recipe-add-toggle', '+ 存当前文字样式为自定义搭配');
        addBtn.type = 'button';
        addBtn.title = '把当前调好的正文/对话/内心颜色与样式存进「深底推荐」或「浅底推荐」，方便跨主题一键复用';
        addBtn.addEventListener('click', () => {
          recipeCreateOpen = true;
          recipeDraftTone = smartTone;
          recipeDraftName = '';
          renderBodyPreservingScroll({ revealSelector: '.stm-recipe-save-bar' });
          setTimeout(() => {
            dockEl?.querySelector?.('.stm-recipe-name-input')?.focus?.();
          }, 0);
        });
        saveBar.append(addBtn);
      } else {
        const chosenTone = recipeDraftTone === 'light' || recipeDraftTone === 'dark' ? recipeDraftTone : smartTone;
        const form = el('div', 'stm-recipe-save-form');

        const nameInput = el('input', 'stm-recipe-name-input');
        nameInput.type = 'text';
        nameInput.maxLength = 20;
        nameInput.placeholder = '输入搭配名（如：雾蓝夜读）…';
        nameInput.value = recipeDraftName;
        nameInput.setAttribute('aria-label', '自定义文字样式搭配名称');
        nameInput.addEventListener('input', () => {
          recipeDraftName = nameInput.value;
        });

        const toneSeg = el('div', 'stm-recipe-tone-seg');
        toneSeg.setAttribute('role', 'radiogroup');
        toneSeg.setAttribute('aria-label', '选择自定义搭配归属面板');
        for (const [toneVal, toneLabel] of [
          ['dark', '深底'],
          ['light', '浅底'],
        ]) {
          const isSel = chosenTone === toneVal;
          const tBtn = el('button', `stm-recipe-tone-btn${isSel ? ' is-active' : ''}`, toneLabel);
          tBtn.type = 'button';
          tBtn.dataset.recipeTone = toneVal;
          tBtn.setAttribute('role', 'radio');
          tBtn.setAttribute('aria-checked', String(isSel));
          tBtn.addEventListener('click', () => {
            recipeDraftTone = toneVal;
            renderBodyPreservingScroll({ revealSelector: '.stm-recipe-save-bar' });
          });
          toneSeg.append(tBtn);
        }

        const commitSaveRecipe = () => {
          const cleanName = String(recipeDraftName || nameInput.value || '').trim();
          if (!cleanName) {
            toastMessage('请先给这套文字样式起个名字', 'warning');
            nameInput.focus?.();
            return;
          }
          const latestState = store.get();
          const snap = buildCustomTextRecipeSnapshot(doc, latestState.vibe || vibe, {
            label: cleanName,
            tone: chosenTone,
          });
          if (!snap) return;
          const existing = Array.isArray(latestState.customTextRecipes)
            ? latestState.customTextRecipes
            : [];
          const res = upsertCustomTextRecipe(existing, snap);
          store.update({ customTextRecipes: res.recipes });
          recipeCreateOpen = false;
          recipeDraftName = '';
          const toneName = chosenTone === 'light' ? '浅底' : '深底';
          toastMessage(
            res.action === 'updated'
              ? `已更新${toneName}自定义搭配「${snap.label}」`
              : `已保存至${toneName}搭配「${snap.label}」`,
            'success',
          );
          if (isOpen) {
            renderBodyPreservingScroll({ revealSelector: '.stm-style-tray' });
          }
        };

        nameInput.addEventListener('keydown', evt => {
          if (evt.key === 'Enter') {
            evt.preventDefault();
            commitSaveRecipe();
          } else if (evt.key === 'Escape') {
            evt.preventDefault();
            recipeCreateOpen = false;
            recipeDraftName = '';
            renderBodyPreservingScroll();
          }
        });

        const okBtn = el('button', 'stm-recipe-save-confirm', '保存');
        okBtn.type = 'button';
        okBtn.addEventListener('click', commitSaveRecipe);

        const cancelBtn = el('button', 'stm-recipe-save-cancel', '取消');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', () => {
          recipeCreateOpen = false;
          recipeDraftName = '';
          renderBodyPreservingScroll();
        });

        form.append(nameInput, toneSeg, okBtn, cancelBtn);
        saveBar.append(form);
      }
      tray.append(saveBar);
      secColor.append(tray);
    } else if (styleTrayMode !== 'none') {
      const activeSlot = TEXT_COLOR_SLOTS.find(s => s.id === styleTrayMode);
      if (activeSlot) {
        const tray = el('div', 'stm-style-tray');
        const smartTone = inferSmartPaletteTone(doc, vibe);
        const effectiveTone = manualPaletteTone || smartTone;
        const curCustomHex = sanitizeHexColor(vibe[activeSlot.key]);
        const curEffectiveHex =
          curCustomHex || resolveThemeColorHex(doc, activeSlot.cssVar, activeSlot.fallbackHex);

        // 第一行：深/浅底低饱和精选色点 + 末尾自定义取色兜底
        const colorRow = el('div', 'stm-tray-row');
        const toneBtn = el(
          'button',
          'stm-palette-tone-btn',
          effectiveTone === 'light' ? '浅底色 ⇄' : '深底色 ⇄',
        );
        toneBtn.type = 'button';
        toneBtn.title = '切换深色背景适读 / 浅色背景适读低饱和色盘';
        toneBtn.addEventListener('click', () => {
          manualPaletteTone = effectiveTone === 'light' ? 'dark' : 'light';
          renderBodyPreservingScroll();
        });
        colorRow.append(toneBtn);

        const swatchList = el('div', 'stm-swatch-list');
        const paletteItems = TEXT_PALETTE_GROUPS[effectiveTone] || TEXT_PALETTE_GROUPS.dark;
        for (const item of paletteItems) {
          const selected = curCustomHex.toLowerCase() === item.hex.toLowerCase();
          const dotBtn = el('button', `stm-swatch-dot${selected ? ' is-selected' : ''}`);
          dotBtn.type = 'button';
          dotBtn.title = item.name;
          dotBtn.setAttribute('aria-label', `${activeSlot.label}·${item.name}`);
          dotBtn.style.setProperty('--stm-swatch', item.hex);
          dotBtn.addEventListener('click', () => {
            commitVibe({ [activeSlot.key]: item.hex });
          });
          swatchList.append(dotBtn);
        }

        const isCustomNonPreset = Boolean(
          curCustomHex &&
            ![...TEXT_PALETTE_GROUPS.dark, ...TEXT_PALETTE_GROUPS.light].some(
              p => p.hex.toLowerCase() === curCustomHex.toLowerCase(),
            ),
        );
        const makeHexCodeInput = ({
          currentHex,
          vibeKey,
          swatchWrap,
          colorInput,
          ariaLabel,
          title,
          dataKind,
        }) => {
          const hexInput = el('input', 'stm-hex-code-input');
          hexInput.type = 'text';
          hexInput.maxLength = 7;
          hexInput.spellcheck = false;
          hexInput.autocomplete = 'off';
          hexInput.placeholder = '#色号';
          hexInput.value = currentHex ? currentHex.toUpperCase() : '';
          hexInput.title = title;
          hexInput.dataset.hexKind = dataKind;
          hexInput.setAttribute('aria-label', ariaLabel);

          hexInput.addEventListener('input', () => {
            const raw = String(hexInput.value || '').trim().replace(/^#+/, '');
            if (/^[0-9a-f]{6}$/i.test(raw)) {
              const parsed = `#${raw.toLowerCase()}`;
              swatchWrap.classList.add('is-selected');
              swatchWrap.style.setProperty('--stm-swatch', parsed);
              colorInput.value = parsed;
              scheduleLiveVibe({ [vibeKey]: parsed });
            }
          });
          const commitTextHex = () => {
            const rawStr = String(hexInput.value || '').trim();
            if (!rawStr) {
              if (currentHex) {
                commitVibe({ [vibeKey]: '' });
              }
              return;
            }
            const parsed = parseHexColorInput(rawStr);
            if (!parsed) {
              hexInput.value = currentHex ? currentHex.toUpperCase() : '';
              return;
            }
            hexInput.value = parsed.toUpperCase();
            colorInput.value = parsed;
            commitVibe({ [vibeKey]: parsed });
          };
          hexInput.addEventListener('change', commitTextHex);
          hexInput.addEventListener('keydown', evt => {
            if (evt.key === 'Enter') {
              evt.preventDefault();
              commitTextHex();
              hexInput.blur?.();
            }
          });
          return hexInput;
        };

        const customWrap = el(
          'label',
          `stm-swatch-custom${isCustomNonPreset ? ' is-selected' : ''}`,
        );
        customWrap.title = `自由取色（${activeSlot.label}）`;
        if (isCustomNonPreset) {
          customWrap.style.setProperty('--stm-swatch', curCustomHex);
        }
        const plusSpan = el('span', 'stm-swatch-plus', '+');
        const customInput = el('input', 'stm-tray-color-input');
        customInput.type = 'color';
        customInput.value = curEffectiveHex;
        customInput.setAttribute('aria-label', `自由选择${activeSlot.label}颜色`);
        const textHexInput = makeHexCodeInput({
          currentHex: curCustomHex,
          vibeKey: activeSlot.key,
          swatchWrap: customWrap,
          colorInput: customInput,
          ariaLabel: `手动输入${activeSlot.label}色号`,
          title: `直接输入或粘贴${activeSlot.label}十六进制色号（如 #E2CAA5；清空回车恢复默认）`,
          dataKind: `text-${activeSlot.id}`,
        });
        customInput.addEventListener('input', () => {
          const picked = sanitizeHexColor(customInput.value);
          if (!picked) return;
          customWrap.classList.add('is-selected');
          customWrap.style.setProperty('--stm-swatch', picked);
          textHexInput.value = picked.toUpperCase();
          scheduleLiveVibe({ [activeSlot.key]: picked });
        });
        customInput.addEventListener('change', () => {
          const picked = sanitizeHexColor(customInput.value);
          if (!picked) return;
          textHexInput.value = picked.toUpperCase();
          commitVibe({ [activeSlot.key]: picked });
        });
        customWrap.append(plusSpan, customInput);
        swatchList.append(customWrap, textHexInput);
        colorRow.append(swatchList);
        tray.append(colorRow);

        // 第二行（对话 & 内心）：经典装饰款式 + 内心正/斜体切换
        if (activeSlot.supportsDeco && activeSlot.styleKey) {
          const curStyle = vibe[activeSlot.styleKey] || 'none';
          const decoRow = el('div', 'stm-tray-row is-bordered');
          const decoList = el('div', 'stm-deco-list');
          for (const opt of TEXT_DECO_OPTIONS) {
            const dBtn = el(
              'button',
              `stm-deco-chip${curStyle === opt.id ? ' is-active' : ''}`,
              opt.label,
            );
            dBtn.type = 'button';
            dBtn.addEventListener('click', () => {
              commitVibe({ [activeSlot.styleKey]: opt.id });
            });
            decoList.append(dBtn);
          }
          decoRow.append(decoList);

          if (activeSlot.boldKey || activeSlot.glowKey) {
            const curBold = Boolean(activeSlot.boldKey && vibe[activeSlot.boldKey]);
            const curGlow = Boolean(activeSlot.glowKey && vibe[activeSlot.glowKey]);
            const fxPair = el('div', 'stm-italic-pair stm-quote-fx-pair');

            if (activeSlot.boldKey) {
              const boldBtn = el(
                'button',
                `stm-deco-chip is-compact stm-quote-bold-btn${curBold ? ' is-active' : ''}`,
                '加粗',
              );
              boldBtn.type = 'button';
              boldBtn.setAttribute('aria-pressed', curBold ? 'true' : 'false');
              boldBtn.title = '加粗引号内对话文字（再次点击恢复默认字重）';
              boldBtn.addEventListener('click', () => {
                commitVibe({ [activeSlot.boldKey]: !curBold });
              });
              fxPair.append(boldBtn);
            }

            if (activeSlot.glowKey) {
              const glowBtn = el(
                'button',
                `stm-deco-chip is-compact stm-quote-glow-btn${curGlow ? ' is-active' : ''}`,
                '发光',
              );
              glowBtn.type = 'button';
              glowBtn.setAttribute('aria-pressed', curGlow ? 'true' : 'false');
              glowBtn.title = '为引号内对话文字添加柔和光晕（开启后可在下方选择光晕颜色）';
              glowBtn.addEventListener('click', () => {
                commitVibe({ [activeSlot.glowKey]: !curGlow });
              });
              fxPair.append(glowBtn);
            }

            decoRow.append(fxPair);
          }

          if (activeSlot.italicKey) {
            const curItalic = vibe[activeSlot.italicKey] || 'default';
            const italicPair = el('div', 'stm-italic-pair');
            for (const [modeId, modeLabel] of [
              ['normal', '正体'],
              ['italic', '斜体'],
            ]) {
              const iBtn = el(
                'button',
                `stm-deco-chip is-compact${curItalic === modeId ? ' is-active' : ''}`,
                modeLabel,
              );
              iBtn.type = 'button';
              iBtn.title =
                modeId === 'normal'
                  ? '将内心独白强制设为端正正体（解决中文斜体发虚歪斜；再次点击恢复默认）'
                  : '将内心独白强制设为斜体（再次点击恢复默认）';
              iBtn.addEventListener('click', () => {
                const next = curItalic === modeId ? 'default' : modeId;
                commitVibe({ [activeSlot.italicKey]: next });
              });
              italicPair.append(iBtn);
            }
            decoRow.append(italicPair);
          }
          tray.append(decoRow);

          // 第三行（仅选中「半截荧光笔」或「柔雾底框」时浮现）：底纹自选色（如蓝字配凝脂白梦幻底纹）
          if (activeSlot.markKey && (curStyle === 'marker' || curStyle === 'mist')) {
            const curMark = sanitizeHexColor(vibe[activeSlot.markKey]);
            const markRow = el('div', 'stm-tray-row is-bordered');
            markRow.append(el('span', 'stm-tray-sublabel', '底纹'));

            const markList = el('div', 'stm-swatch-list');
            for (const mItem of TEXT_MARKER_SWATCHES) {
              if (!mItem.hex) {
                const autoChip = el(
                  'button',
                  `stm-deco-chip is-compact${!curMark ? ' is-active' : ''}`,
                  mItem.name,
                );
                autoChip.type = 'button';
                autoChip.title = '自动跟随当前文字颜色做半透明柔化底纹';
                autoChip.addEventListener('click', () => {
                  commitVibe({ [activeSlot.markKey]: '' });
                });
                markList.append(autoChip);
              } else {
                const selected = curMark.toLowerCase() === mItem.hex.toLowerCase();
                const mDot = el(
                  'button',
                  `stm-swatch-dot is-marker-dot${selected ? ' is-selected' : ''}`,
                );
                mDot.type = 'button';
                mDot.title = `底纹·${mItem.name}`;
                mDot.setAttribute('aria-label', `${activeSlot.label}底纹·${mItem.name}`);
                mDot.style.setProperty('--stm-swatch', mItem.hex);
                mDot.addEventListener('click', () => {
                  commitVibe({ [activeSlot.markKey]: mItem.hex });
                });
                markList.append(mDot);
              }
            }

            const isCustomMark = Boolean(
              curMark &&
                !TEXT_MARKER_SWATCHES.some(
                  m => m.hex && m.hex.toLowerCase() === curMark.toLowerCase(),
                ),
            );
            const customMarkWrap = el(
              'label',
              `stm-swatch-custom${isCustomMark ? ' is-selected' : ''}`,
            );
            customMarkWrap.title = `自选任意${activeSlot.label}底纹颜色`;
            if (isCustomMark) {
              customMarkWrap.style.setProperty('--stm-swatch', curMark);
            }
            const mPlus = el('span', 'stm-swatch-plus', '+');
            const mInput = el('input', 'stm-tray-color-input');
            mInput.type = 'color';
            mInput.value = curMark || '#ffffff';
            mInput.setAttribute('aria-label', `自由选择${activeSlot.label}底纹颜色`);
            const markHexInput = makeHexCodeInput({
              currentHex: curMark,
              vibeKey: activeSlot.markKey,
              swatchWrap: customMarkWrap,
              colorInput: mInput,
              ariaLabel: `手动输入${activeSlot.label}底纹色号`,
              title: `直接输入或粘贴${activeSlot.label}底纹色号（如 #F7DFE6；清空回车恢复同字色）`,
              dataKind: `mark-${activeSlot.id}`,
            });
            mInput.addEventListener('input', () => {
              const picked = sanitizeHexColor(mInput.value);
              if (!picked) return;
              customMarkWrap.classList.add('is-selected');
              customMarkWrap.style.setProperty('--stm-swatch', picked);
              markHexInput.value = picked.toUpperCase();
              scheduleLiveVibe({ [activeSlot.markKey]: picked });
            });
            mInput.addEventListener('change', () => {
              const picked = sanitizeHexColor(mInput.value);
              if (!picked) return;
              markHexInput.value = picked.toUpperCase();
              commitVibe({ [activeSlot.markKey]: picked });
            });
            customMarkWrap.append(mPlus, mInput);
            markList.append(customMarkWrap, markHexInput);

            markRow.append(markList);
            tray.append(markRow);
          }

          // 光晕颜色行（仅在引号「发光」开启时浮现）：同字色自动光晕 + 梦幻光晕色点 + 自由取色
          if (activeSlot.glowKey && activeSlot.glowColorKey && vibe[activeSlot.glowKey]) {
            const curGlowColor = sanitizeHexColor(vibe[activeSlot.glowColorKey]);
            const glowRow = el('div', 'stm-tray-row is-bordered stm-quote-glow-row');
            glowRow.append(el('span', 'stm-tray-sublabel', '光晕'));

            const glowList = el('div', 'stm-swatch-list');
            for (const gItem of TEXT_MARKER_SWATCHES) {
              if (!gItem.hex) {
                const autoGlowChip = el(
                  'button',
                  `stm-deco-chip is-compact${!curGlowColor ? ' is-active' : ''}`,
                  gItem.name,
                );
                autoGlowChip.type = 'button';
                autoGlowChip.title = '自动跟随当前对话文字颜色散发柔和光晕';
                autoGlowChip.addEventListener('click', () => {
                  commitVibe({ [activeSlot.glowColorKey]: '' });
                });
                glowList.append(autoGlowChip);
              } else {
                const selected = curGlowColor.toLowerCase() === gItem.hex.toLowerCase();
                const gDot = el(
                  'button',
                  `stm-swatch-dot is-marker-dot${selected ? ' is-selected' : ''}`,
                );
                gDot.type = 'button';
                gDot.title = `光晕·${gItem.name}`;
                gDot.setAttribute('aria-label', `${activeSlot.label}光晕·${gItem.name}`);
                gDot.style.setProperty('--stm-swatch', gItem.hex);
                gDot.addEventListener('click', () => {
                  commitVibe({ [activeSlot.glowColorKey]: gItem.hex });
                });
                glowList.append(gDot);
              }
            }

            const isCustomGlow = Boolean(
              curGlowColor &&
                !TEXT_MARKER_SWATCHES.some(
                  g => g.hex && g.hex.toLowerCase() === curGlowColor.toLowerCase(),
                ),
            );
            const customGlowWrap = el(
              'label',
              `stm-swatch-custom${isCustomGlow ? ' is-selected' : ''}`,
            );
            customGlowWrap.title = `自选任意${activeSlot.label}光晕颜色`;
            if (isCustomGlow) {
              customGlowWrap.style.setProperty('--stm-swatch', curGlowColor);
            }
            const gPlus = el('span', 'stm-swatch-plus', '+');
            const gInput = el('input', 'stm-tray-color-input');
            gInput.type = 'color';
            gInput.value = curGlowColor || curEffectiveHex || '#ffffff';
            gInput.setAttribute('aria-label', `自由选择${activeSlot.label}光晕颜色`);
            const glowHexInput = makeHexCodeInput({
              currentHex: curGlowColor,
              vibeKey: activeSlot.glowColorKey,
              swatchWrap: customGlowWrap,
              colorInput: gInput,
              ariaLabel: `手动输入${activeSlot.label}光晕色号`,
              title: `直接输入或粘贴${activeSlot.label}光晕色号（如 #F7DFE6；清空回车恢复同字色）`,
              dataKind: `glow-${activeSlot.id}`,
            });
            gInput.addEventListener('input', () => {
              const picked = sanitizeHexColor(gInput.value);
              if (!picked) return;
              customGlowWrap.classList.add('is-selected');
              customGlowWrap.style.setProperty('--stm-swatch', picked);
              glowHexInput.value = picked.toUpperCase();
              scheduleLiveVibe({ [activeSlot.glowColorKey]: picked });
            });
            gInput.addEventListener('change', () => {
              const picked = sanitizeHexColor(gInput.value);
              if (!picked) return;
              glowHexInput.value = picked.toUpperCase();
              commitVibe({ [activeSlot.glowColorKey]: picked });
            });
            customGlowWrap.append(gPlus, gInput);
            glowList.append(customGlowWrap, glowHexInput);

            glowRow.append(glowList);
            tray.append(glowRow);
          }
        }

        secColor.append(tray);
      }
    }

    bodyEl.append(secColor);

    // =========================================================================
    // 4. 其它（字体 · 隐去头像 · 无框书页 · 右滑重Roll）
    // =========================================================================
    const secOther = el('section', 'stm-dock-section');
    const secOtherHead = el('div', 'stm-sec-head');
    secOtherHead.append(el('span', 'stm-sec-title', '其它'));
    secOther.append(secOtherHead);

    const capsGrid = el('div', 'stm-wr-capsules');

    const activeFont = FONT_OPTIONS.find(f => f.id === vibe.fontChoice) || FONT_OPTIONS[0];
    const activeGlobalFont =
      GLOBAL_FONT_OPTIONS.find(f => f.id === vibe.globalFontChoice) || GLOBAL_FONT_OPTIONS[0];
    const activeQuoteFont =
      QUOTE_FONT_OPTIONS.find(f => f.id === vibe.quoteFontChoice) || QUOTE_FONT_OPTIONS[0];
    const hasSplitFont =
      (vibe.globalFontChoice && vibe.globalFontChoice !== 'default') ||
      (vibe.quoteFontChoice && vibe.quoteFontChoice !== 'default');
    const fontBtnLabel =
      vibe.fontChoice !== 'default'
        ? `字体·${activeFont.shortLabel}${hasSplitFont ? '+' : ''} ▾`
        : hasSplitFont
          ? '字体·细分 ▾'
          : `字体·${activeFont.shortLabel} ▾`;
    const fontBtn = el(
      'button',
      `stm-wr-cap${vibe.fontChoice !== 'default' || hasSplitFont || fontDrawerOpen ? ' is-active' : ''}`,
      fontBtnLabel,
    );
    fontBtn.type = 'button';
    fontBtn.addEventListener('click', () => {
      fontDrawerOpen = !fontDrawerOpen;
      if (fontDrawerOpen) {
        warmBuiltinFontPreconnect(globalThis.document);
      }
      renderBodyPreservingScroll({ revealSelector: fontDrawerOpen ? '.stm-font-drawer' : '' });
    });

    const hideAvatarBtn = el(
      'button',
      `stm-wr-cap${vibe.hideAvatars ? ' is-active' : ''}`,
      '隐去头像',
    );
    hideAvatarBtn.type = 'button';
    hideAvatarBtn.addEventListener('click', () => {
      commitVibe({ hideAvatars: !vibe.hideAvatars });
    });

    const bookFlowBtn = el(
      'button',
      `stm-wr-cap${vibe.bookPageFlow ? ' is-active' : ''}`,
      '无框书页',
    );
    bookFlowBtn.type = 'button';
    bookFlowBtn.addEventListener('click', () => {
      commitVibe({ bookPageFlow: !vibe.bookPageFlow });
    });

    const fullWidthBtn = el(
      'button',
      `stm-wr-cap${vibe.fullWidth ? ' is-active' : ''}`,
      '铺满屏幕',
    );
    fullWidthBtn.type = 'button';
    fullWidthBtn.title = '穿透当前美化主题自带的窄版心与多层左右留白，让正文铺满整个屏幕（配合上方「边距」可微调贴边留白）';
    fullWidthBtn.addEventListener('click', () => {
      commitVibe({ fullWidth: !vibe.fullWidth });
    });

    const gesturesOn = getSwipeGesturesEnabled(getContext);
    const gestureBtn = el(
      'button',
      `stm-wr-cap${gesturesOn ? ' is-active' : ''}`,
      `右滑重Roll·${gesturesOn ? '开启' : '关闭'}`,
    );
    gestureBtn.type = 'button';
    gestureBtn.title = '开关酒馆原生的左右滑动切换消息/重Roll手势（建议手机端关闭防误触）';
    gestureBtn.addEventListener('click', () => {
      const next = setSwipeGesturesEnabled(!gesturesOn, getContext);
      toastMessage(
        next ? '已开启左右滑动消息重Roll手势' : '已关闭左右滑动重Roll手势（防滑屏误触）',
        'info',
      );
      renderBodyPreservingScroll();
    });

    const confirmRerollOn = Boolean(store.get().confirmReroll);
    const confirmRerollBtn = el(
      'button',
      `stm-wr-cap${confirmRerollOn ? ' is-active' : ''}`,
      confirmRerollOn ? '重Roll确认·开启' : '重Roll确认',
    );
    confirmRerollBtn.type = 'button';
    confirmRerollBtn.title =
      '在最新一条 AI 回复末页右滑或点「>」即将新生成一条重Roll 前弹出二次确认，防止误触白耗 Token（翻看已有分支不弹窗）';
    confirmRerollBtn.addEventListener('click', () => {
      const next = !Boolean(store.get().confirmReroll);
      store.update({ confirmReroll: next });
      toastMessage(
        next
          ? '已开启重Roll 生成前二次确认（翻看已有分支不会弹窗）'
          : '已关闭重Roll 生成前二次确认',
        'info',
      );
      renderBodyPreservingScroll();
    });

    capsGrid.append(fontBtn, hideAvatarBtn, bookFlowBtn, fullWidthBtn, gestureBtn, confirmRerollBtn);
    if (typeof onToggleAutoScroll === 'function') {
      const autoScrollOn = Boolean(isAutoScrollActive?.());
      const autoScrollBtn = el(
        'button',
        `stm-wr-cap${autoScrollOn ? ' is-active' : ''}`,
        autoScrollOn ? '自动滚动·进行中' : '自动滚动',
      );
      autoScrollBtn.type = 'button';
      autoScrollBtn.title = '自动平滑向下滚动正文（触屏/滚轮/到底自动暂停，右下角可调速或关闭）';
      autoScrollBtn.addEventListener('click', () => {
        const wasOn = Boolean(isAutoScrollActive?.());
        if (!wasOn) {
          close();
          onToggleAutoScroll();
        } else {
          onToggleAutoScroll();
          renderBodyPreservingScroll();
        }
      });
      capsGrid.append(autoScrollBtn);
    }
    secOther.append(capsGrid);

    if (fontDrawerOpen) {
      const applySavedCustomFontItem = async (item, { choiceField, urlField, localNameField, slotKey, slotLabel }) => {
        if (!item?.ref) return;
        commitVibe({
          [choiceField]: 'custom',
          [urlField]: item.ref,
          [localNameField]: item.kind === 'local' ? item.name : '',
        });
        if (typeof onApplyCustomFont === 'function') {
          const res = await onApplyCustomFont(item.ref, slotKey);
          if (res && res.ok === false && res.reason !== 'aborted' && res.message) {
            toastMessage(res.message, 'warning');
            return;
          }
        }
        toastMessage(`已应用${slotLabel ? `${slotLabel}` : ''}常用字体「${item.name}」`, 'success');
      };

      const saveFontToLibrary = ({ ref, name = '', kind = 'url' }) => {
        const currentList = Array.isArray(store.get().savedCustomFonts)
          ? store.get().savedCustomFonts
          : [];
        const existingIdx = currentList.findIndex(item => item.ref === ref);
        const displayName = String(name || '').trim().slice(0, 36) || inferSavedFontLabel(ref);
        if (existingIdx >= 0) {
          const next = currentList.map((item, idx) =>
            idx === existingIdx ? { ...item, name: displayName } : item,
          );
          store.update({ savedCustomFonts: next });
          return { ok: true, updated: true, item: next[existingIdx] };
        }
        if (currentList.length >= MAX_SAVED_CUSTOM_FONTS) {
          return { ok: false, reason: 'max_reached' };
        }
        const id =
          kind === 'local' && ref.startsWith(LOCAL_SAVED_FONT_PREFIX)
            ? ref.slice(LOCAL_SAVED_FONT_PREFIX.length)
            : `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const entry = { id, name: displayName, kind, ref };
        store.update({ savedCustomFonts: [...currentList, entry] });
        return { ok: true, updated: false, item: entry };
      };

      const removeSavedFontItem = async item => {
        if (!item?.id) return;
        const cur = store.get();
        const currentList = Array.isArray(cur.savedCustomFonts) ? cur.savedCustomFonts : [];
        const nextList = currentList.filter(x => x.id !== item.id);
        if (item.kind === 'local' && item.ref?.startsWith(LOCAL_SAVED_FONT_PREFIX)) {
          await clearLocalFontFile(`saved:${item.id}`);
        }
        const vibePatch = {};
        if (cur.vibe?.customFontUrl === item.ref) {
          vibePatch.fontChoice = 'default';
          vibePatch.customFontUrl = '';
          vibePatch.customFontLocalName = '';
        }
        if (cur.vibe?.globalCustomFontUrl === item.ref) {
          vibePatch.globalFontChoice = 'default';
          vibePatch.globalCustomFontUrl = '';
          vibePatch.globalCustomFontLocalName = '';
        }
        if (cur.vibe?.quoteCustomFontUrl === item.ref) {
          vibePatch.quoteFontChoice = 'default';
          vibePatch.quoteCustomFontUrl = '';
          vibePatch.quoteCustomFontLocalName = '';
        }
        const storePatch = { savedCustomFonts: nextList };
        if (Object.keys(vibePatch).length > 0) {
          storePatch.vibe = vibePatch;
        }
        store.update(storePatch);
        if (Object.keys(vibePatch).length > 0) {
          syncBoundVibeEditIfActive({ getContext, store });
        }
        toastMessage(`已移除常用字体「${item.name}」`, 'info');
        if (isOpen) renderBodyPreservingScroll();
      };

      const renderCustomFontEditor = ({
        slotKey,
        choiceField,
        urlField,
        localNameField,
        sentinel,
        localSlot,
        clearResetPatch,
        slotLabel = '',
      }) => {
        const wrap = el('div', 'stm-font-custom-box');
        const currentUrl = vibe[urlField] || '';
        const currentLocalName = vibe[localNameField] || '';
        const savedFonts = Array.isArray(current.savedCustomFonts) ? current.savedCustomFonts : [];
        const isLegacyLocalFile = currentUrl === sentinel;
        const isSavedLocalFile =
          typeof currentUrl === 'string' && currentUrl.startsWith(LOCAL_SAVED_FONT_PREFIX);
        const isLocalFile = isLegacyLocalFile || isSavedLocalFile;
        const isSystemFont =
          typeof currentUrl === 'string' && currentUrl.startsWith(SYSTEM_FONT_PREFIX);
        const isAlreadySaved = Boolean(currentUrl && savedFonts.some(item => item.ref === currentUrl));
        const inputInitVal = isLocalFile
          ? ''
          : isSystemFont
            ? currentUrl.slice(SYSTEM_FONT_PREFIX.length)
            : currentUrl || '';

        // 1) 已保存的常用自定义字体库（正文 / 全局 / 对话三槽通用，支持多款一键切换与删除）
        if (savedFonts.length > 0) {
          const savedWrap = el('div', 'stm-saved-fonts-wrap');
          const savedHead = el('div', 'stm-saved-fonts-head');
          savedHead.append(
            el('span', 'stm-saved-fonts-title', `已保存字体 (${savedFonts.length}/${MAX_SAVED_CUSTOM_FONTS})`),
            el('span', 'stm-saved-fonts-hint', '点选即用 · 三槽通用'),
          );
          savedWrap.append(savedHead);

          const pillList = el('div', 'stm-saved-fonts-list');
          for (const item of savedFonts) {
            const active = currentUrl === item.ref;
            const kindLabel = item.kind === 'local' ? '本地' : item.kind === 'system' ? '本机' : '在线';
            const pill = el('div', `stm-saved-font-pill${active ? ' is-active' : ''}`);
            pill.dataset.savedFontId = item.id;

            const useBtn = el('button', 'stm-saved-font-use');
            useBtn.type = 'button';
            useBtn.title = `点击应用「${item.name}」（${kindLabel}）`;
            useBtn.append(
              el('span', 'stm-saved-font-name', item.name),
              el('span', 'stm-saved-font-kind', kindLabel),
            );
            useBtn.addEventListener('click', () => {
              void applySavedCustomFontItem(item, {
                choiceField,
                urlField,
                localNameField,
                slotKey,
                slotLabel,
              });
            });

            const delBtn = el('button', 'stm-saved-font-del', '×');
            delBtn.type = 'button';
            delBtn.title = `删除「${item.name}」`;
            delBtn.setAttribute('aria-label', `删除常用字体 ${item.name}`);
            delBtn.addEventListener('click', evt => {
              evt.stopPropagation();
              void removeSavedFontItem(item);
            });

            pill.append(useBtn, delBtn);
            pillList.append(pill);
          }
          savedWrap.append(pillList);
          wrap.append(savedWrap);
        }

        wrap.append(
          makeInlineUrlRow({
            initialValue: inputInitVal,
            placeholder: '粘贴 ZeoSeven / CSS / woff2 链接，或填本机已装字体名…',
            buttonText: '应用字体',
            onApply: async raw => {
              const { url: safe, kind, convertedFromPage, label } = normalizeCustomFontUrl(raw);
              if (!safe) {
                toastMessage('请粘贴有效的 https:// 字体链接，或输入本机已装字体名称', 'warning');
                return;
              }
              customFontSaveDrafts[slotKey] = inferSavedFontLabel(safe, label);
              commitVibe({ [choiceField]: 'custom', [urlField]: safe, [localNameField]: '' });
              if (typeof onApplyCustomFont === 'function') {
                const res = await onApplyCustomFont(safe, slotKey);
                if (res && res.ok === false) {
                  if (res.reason !== 'aborted' && res.message) {
                    toastMessage(res.message, 'warning');
                  }
                  return;
                }
              }
              const prefix = slotLabel ? `${slotLabel}` : '';
              if (kind === 'system') {
                toastMessage(`已切换${prefix}至本机字体「${label}」`, 'success');
              } else {
                toastMessage(
                  convertedFromPage
                    ? `已自动转为 ZeoSeven 字体直链并加载${prefix}`
                    : `已加载${prefix}自定义字体`,
                  'success',
                );
              }
            },
          }),
        );

        // 2) 若当前填了在线/系统自定义字体且尚未存进常用库，提供一行免弹窗命名收藏条
        if (currentUrl && !isLocalFile && !isAlreadySaved) {
          const saveRow = el('div', 'stm-font-save-row');
          const defaultLabel = inferSavedFontLabel(currentUrl);
          if (typeof customFontSaveDrafts[slotKey] !== 'string' || !customFontSaveDrafts[slotKey].trim()) {
            customFontSaveDrafts[slotKey] = defaultLabel;
          }
          const nameInput = el('input', 'stm-font-save-input');
          nameInput.type = 'text';
          nameInput.maxLength = 36;
          nameInput.placeholder = '起个好记的名字…';
          nameInput.value = customFontSaveDrafts[slotKey];
          nameInput.addEventListener('input', () => {
            customFontSaveDrafts[slotKey] = nameInput.value;
          });
          const doSave = () => {
            const kind = isSystemFont ? 'system' : 'url';
            const res = saveFontToLibrary({
              ref: currentUrl,
              name: nameInput.value,
              kind,
            });
            if (!res.ok) {
              toastMessage(`最多可保存 ${MAX_SAVED_CUSTOM_FONTS} 款常用字体，请先删除不需要的旧字体`, 'warning');
              return;
            }
            customFontSaveDrafts[slotKey] = '';
            toastMessage(`已将「${res.item.name}」保存到常用字体`, 'success');
            renderBodyPreservingScroll();
          };
          nameInput.addEventListener('keydown', evt => {
            if (evt.key === 'Enter') {
              evt.preventDefault();
              doSave();
            }
          });
          const saveBtn = el('button', 'stm-dock-chip-btn stm-font-save-btn', '+ 存到常用');
          saveBtn.type = 'button';
          saveBtn.dataset.saveCustomFont = slotKey;
          saveBtn.title = '把当前自定义字体存入常用字体库，后续切换无需重贴链接';
          saveBtn.addEventListener('click', doSave);
          saveRow.append(nameInput, saveBtn);
          wrap.append(saveRow);
        }

        const localFontRow = el('div', 'stm-font-local-row');
        const localFileInput = el('input', 'stm-font-local-input');
        localFileInput.type = 'file';
        localFileInput.accept = '.ttf,.otf,.woff2,.woff,font/ttf,font/otf,font/woff2,font/woff';
        localFileInput.hidden = true;
        localFileInput.addEventListener('change', async () => {
          const file = localFileInput.files?.[0];
          localFileInput.value = '';
          if (!file) return;
          try {
            const existingSaved = Array.isArray(store.get().savedCustomFonts)
              ? store.get().savedCustomFonts
              : [];
            const canAddToLibrary = existingSaved.length < MAX_SAVED_CUSTOM_FONTS;
            if (canAddToLibrary) {
              const savedId = `lf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
              const savedRef = `${LOCAL_SAVED_FONT_PREFIX}${savedId}`;
              const saved = await saveLocalFontFile(file, `saved:${savedId}`);
              const niceName = inferSavedFontLabel(savedRef, saved.name);
              store.update({
                savedCustomFonts: [
                  ...existingSaved,
                  { id: savedId, name: niceName, kind: 'local', ref: savedRef },
                ],
                vibe: {
                  [choiceField]: 'custom',
                  [urlField]: savedRef,
                  [localNameField]: niceName,
                },
              });
              syncBoundVibeEditIfActive({ getContext, store });
              if (typeof onApplyCustomFont === 'function') {
                const res = await onApplyCustomFont(savedRef, slotKey);
                if (res && res.ok === false && res.message) {
                  toastMessage(res.message, 'warning');
                  return;
                }
              }
              if (isOpen) renderBodyPreservingScroll();
              toastMessage(
                `已导入并保存${slotLabel}本地字体「${niceName}」（本机离线缓存）`,
                'success',
              );
              return;
            }

            const saved = await saveLocalFontFile(file, localSlot);
            commitVibe({
              [choiceField]: 'custom',
              [urlField]: sentinel,
              [localNameField]: saved.name,
            });
            if (typeof onApplyCustomFont === 'function') {
              const res = await onApplyCustomFont(sentinel, slotKey);
              if (res && res.ok === false && res.message) {
                toastMessage(res.message, 'warning');
                return;
              }
            }
            toastMessage(
              `已加载「${saved.name}」（常用字体已满 ${MAX_SAVED_CUSTOM_FONTS} 个，删掉旧项即可自动收录）`,
              'info',
            );
          } catch (err) {
            toastMessage(err?.message || '导入本地字体失败', 'warning');
          }
        });

        const pickLocalBtn = el(
          'button',
          `stm-dock-chip-btn stm-font-local-btn${isLocalFile ? ' is-active' : ''}`,
          isLocalFile ? '再导入本地字体' : '导入本地字体 (.ttf/.otf/.woff2)',
        );
        pickLocalBtn.type = 'button';
        pickLocalBtn.title = '选择本地字体文件，存入当前设备浏览器离线生效并自动加入常用字体列表，不占酒馆配置空间';
        pickLocalBtn.addEventListener('click', () => {
          localFileInput.click();
        });
        localFontRow.append(localFileInput, pickLocalBtn);

        if (isLegacyLocalFile && currentLocalName) {
          localFontRow.append(el('span', 'stm-font-local-name', currentLocalName));
          const clearLocalBtn = el('button', 'stm-dock-chip-btn stm-font-local-clear', '清除');
          clearLocalBtn.type = 'button';
          clearLocalBtn.title = '移除本机缓存的本地字体文件';
          clearLocalBtn.addEventListener('click', async () => {
            await clearLocalFontFile(localSlot);
            commitVibe(clearResetPatch);
            toastMessage(`已清除${slotLabel}本地字体`, 'info');
          });
          localFontRow.append(clearLocalBtn);
        }

        wrap.append(localFontRow);
        return wrap;
      };

      const fontBox = el('div', 'stm-font-drawer');
      if (fontSplitDrawerOpen) {
        const bodyHead = el('div', 'stm-font-split-head');
        bodyHead.append(
          el('span', 'stm-font-split-title', '正文字体'),
          el('span', 'stm-font-split-hint', '聊天故事正文与段落'),
        );
        fontBox.append(bodyHead);
      }

      const fontPills = el('div', 'stm-font-pills');
      for (const opt of FONT_OPTIONS) {
        const p = el(
          'button',
          `stm-dock-chip-btn${vibe.fontChoice === opt.id ? ' is-active' : ''}`,
          opt.label,
        );
        p.type = 'button';
        p.title = opt.hint || opt.label;
        p.addEventListener('click', () => {
          commitVibe(
            { fontChoice: opt.id },
            { revealSelector: opt.id === 'custom' ? '.stm-font-drawer' : '' },
          );
        });
        fontPills.append(p);
      }
      fontBox.append(fontPills);

      const followStatusBar = vibe.fontFollowStatusBar !== false;
      const scopeRow = el('div', 'stm-font-scope-row');
      const scopeLabel = el('span', 'stm-font-scope-label', '状态栏字体');
      scopeLabel.title =
        '控制 HTML 正则状态栏、折叠面板与卡片是否跟着正文更换字体；选择「保持原样」时仅正文更换字体';
      const scopePair = el('div', 'stm-font-scope-pair');
      const followBtn = el(
        'button',
        `stm-deco-chip is-compact${followStatusBar ? ' is-active' : ''}`,
        '跟随正文',
      );
      followBtn.type = 'button';
      followBtn.dataset.fontStatusFollow = '1';
      followBtn.title = '正文与 HTML 状态栏一起使用所选字体';
      followBtn.addEventListener('click', () => {
        if (followStatusBar) return;
        commitVibe({ fontFollowStatusBar: true });
      });

      const keepBtn = el(
        'button',
        `stm-deco-chip is-compact${!followStatusBar ? ' is-active' : ''}`,
        '保持原样',
      );
      keepBtn.type = 'button';
      keepBtn.dataset.fontStatusFollow = '0';
      keepBtn.title = '仅故事正文更换字体，状态栏/卡片/表格/折叠块保留各自原字体';
      keepBtn.addEventListener('click', () => {
        if (!followStatusBar) return;
        commitVibe({ fontFollowStatusBar: false });
      });

      scopePair.append(followBtn, keepBtn);
      scopeRow.append(scopeLabel, scopePair);
      fontBox.append(scopeRow);

      if (vibe.fontChoice === 'custom') {
        fontBox.append(
          renderCustomFontEditor({
            slotKey: 'body',
            choiceField: 'fontChoice',
            urlField: 'customFontUrl',
            localNameField: 'customFontLocalName',
            sentinel: LOCAL_FONT_SENTINEL,
            localSlot: 'reader',
            clearResetPatch: {
              fontChoice: 'default',
              fontFollowStatusBar: true,
              customFontUrl: '',
              customFontLocalName: '',
            },
          }),
        );
      }

      // 分级折叠：细分字体（全局界面 / 引号对话），默认收起保持界面清爽，点开即可独立配三套字体
      const splitSummaryParts = [];
      if (vibe.globalFontChoice && vibe.globalFontChoice !== 'default') {
        splitSummaryParts.push(`全局·${activeGlobalFont.shortLabel}`);
      }
      if (vibe.quoteFontChoice && vibe.quoteFontChoice !== 'default') {
        splitSummaryParts.push(`对话·${activeQuoteFont.shortLabel}`);
      }
      const splitSummaryText =
        splitSummaryParts.length > 0 ? splitSummaryParts.join(' / ') : '默认跟随';

      const splitToggleBtn = el(
        'button',
        `stm-font-split-toggle${hasSplitFont || fontSplitDrawerOpen ? ' is-active' : ''}`,
      );
      splitToggleBtn.type = 'button';
      splitToggleBtn.dataset.fontSplitToggle = '1';
      splitToggleBtn.setAttribute('aria-expanded', fontSplitDrawerOpen ? 'true' : 'false');
      splitToggleBtn.title =
        '可分别独立指定「全局界面字体」与「对话（引号内）字体」，与上方正文字体互不干扰';
      splitToggleBtn.append(
        el('span', 'stm-font-split-toggle-label', '细分字体（全局 / 对话）'),
        el(
          'span',
          'stm-font-split-summary',
          `${splitSummaryText} ${fontSplitDrawerOpen ? '▴' : '▾'}`,
        ),
      );
      splitToggleBtn.addEventListener('click', () => {
        fontSplitDrawerOpen = !fontSplitDrawerOpen;
        if (fontSplitDrawerOpen) {
          warmBuiltinFontPreconnect(globalThis.document);
        }
        renderBodyPreservingScroll({
          revealSelector: fontSplitDrawerOpen ? '.stm-font-split-panel' : '',
        });
      });
      fontBox.append(splitToggleBtn);

      if (fontSplitDrawerOpen) {
        const splitPanel = el('div', 'stm-font-split-panel');

        // 1) 全局界面字体
        const globalGroup = el('div', 'stm-font-split-group');
        globalGroup.dataset.fontSplitSlot = 'global';
        const globalHead = el('div', 'stm-font-split-head');
        globalHead.append(
          el('span', 'stm-font-split-title', '全局界面字体'),
          el('span', 'stm-font-split-hint', '顶栏、菜单、抽屉与输入框（不含图标/代码）'),
        );
        globalGroup.append(globalHead);
        const globalPills = el('div', 'stm-font-pills');
        for (const opt of GLOBAL_FONT_OPTIONS) {
          const p = el(
            'button',
            `stm-dock-chip-btn${(vibe.globalFontChoice || 'default') === opt.id ? ' is-active' : ''}`,
            opt.label,
          );
          p.type = 'button';
          p.dataset.globalFontChoice = opt.id;
          p.title = opt.hint || opt.label;
          p.addEventListener('click', () => {
            commitVibe(
              { globalFontChoice: opt.id },
              { revealSelector: opt.id === 'custom' ? '[data-font-split-slot="global"]' : '' },
            );
          });
          globalPills.append(p);
        }
        globalGroup.append(globalPills);
        if (vibe.globalFontChoice === 'custom') {
          globalGroup.append(
            renderCustomFontEditor({
              slotKey: 'global',
              choiceField: 'globalFontChoice',
              urlField: 'globalCustomFontUrl',
              localNameField: 'globalCustomFontLocalName',
              sentinel: LOCAL_GLOBAL_FONT_SENTINEL,
              localSlot: 'global',
              slotLabel: '全局界面',
              clearResetPatch: {
                globalFontChoice: 'default',
                globalCustomFontUrl: '',
                globalCustomFontLocalName: '',
              },
            }),
          );
        }
        splitPanel.append(globalGroup);

        // 2) 对话字体（引号内）
        const quoteGroup = el('div', 'stm-font-split-group');
        quoteGroup.dataset.fontSplitSlot = 'quote';
        const quoteHead = el('div', 'stm-font-split-head');
        quoteHead.append(
          el('span', 'stm-font-split-title', '对话字体（引号内）'),
          el('span', 'stm-font-split-hint', '单独美化「“……”」对白，默认跟随正文'),
        );
        quoteGroup.append(quoteHead);
        const quotePills = el('div', 'stm-font-pills');
        for (const opt of QUOTE_FONT_OPTIONS) {
          const p = el(
            'button',
            `stm-dock-chip-btn${(vibe.quoteFontChoice || 'default') === opt.id ? ' is-active' : ''}`,
            opt.label,
          );
          p.type = 'button';
          p.dataset.quoteFontChoice = opt.id;
          p.title = opt.hint || opt.label;
          p.addEventListener('click', () => {
            commitVibe(
              { quoteFontChoice: opt.id },
              { revealSelector: opt.id === 'custom' ? '[data-font-split-slot="quote"]' : '' },
            );
          });
          quotePills.append(p);
        }
        quoteGroup.append(quotePills);
        if (vibe.quoteFontChoice === 'custom') {
          quoteGroup.append(
            renderCustomFontEditor({
              slotKey: 'quote',
              choiceField: 'quoteFontChoice',
              urlField: 'quoteCustomFontUrl',
              localNameField: 'quoteCustomFontLocalName',
              sentinel: LOCAL_QUOTE_FONT_SENTINEL,
              localSlot: 'quote',
              slotLabel: '对话',
              clearResetPatch: {
                quoteFontChoice: 'default',
                quoteCustomFontUrl: '',
                quoteCustomFontLocalName: '',
              },
            }),
          );
        }
        splitPanel.append(quoteGroup);

        fontBox.append(splitPanel);
      }

      secOther.append(fontBox);
    }

    bodyEl.append(secOther);
    lastRenderedSignature = buildRefreshSignature();
  }

  function buildRefreshSignature() {
    const s = store.get();
    const ctx = getContext?.();
    const entity = getCurrentEntityMeta(ctx);
    const binding = getAppearanceBindingForEntity(s.appearanceStudio, ctx);
    const hostTheme = getHostThemeState({ getContext, doc: globalThis.document });
    const appStudio = s.appearanceStudio || {};
    return [
      activeTab,
      JSON.stringify(s.vibe || {}),
      JSON.stringify(s.customTextRecipes || []),
      JSON.stringify(s.savedCustomFonts || []),
      JSON.stringify(binding || null),
      hostTheme.activeTheme,
      String(hostTheme.themeNames.length),
      JSON.stringify(appStudio.themeGroups || []),
      JSON.stringify(appStudio.favoriteThemes || []),
      JSON.stringify(appStudio.themeCompanions || {}),
      appStudio.companionAutoSync === false ? '0' : '1',
      appStudio.colorSchemeLock || 'auto',
      JSON.stringify(appStudio.dayNightAuto || {}),
      dayNightCardOpen ? '1' : '0',
      activeThemeGroupFilter,
      themeGroupManageOpen ? '1' : '0',
      renamingThemeGroupId,
      batchAssignGroupId,
      expandedGroupTheme,
      expandedCompanionTheme,
      expandedMoreTheme,
      confirmDeleteTheme,
      themeImporting ? '1' : '0',
      themeImportAutoApply ? '1' : '0',
      String(cachedHostBgFiles.length),
      entity?.active ? `${entity.name || ''}|${entity.thumbUrl || ''}` : '',
      bindIncludeTheme ? '1' : '0',
      bindIncludeVibe ? '1' : '0',
      fontDrawerOpen ? '1' : '0',
      fontSplitDrawerOpen ? '1' : '0',
      styleTrayMode,
      manualPaletteTone,
      recipeCreateOpen ? '1' : '0',
      recipeDraftTone,
      showUrlInput ? '1' : '0',
      busyUploading ? '1' : '0',
      isAutoScrollActive?.() ? '1' : '0',
    ].join('\u0003');
  }

  function renderBodyPreservingScroll({ revealSelector = '' } = {}) {
    const prevTop = bodyEl ? bodyEl.scrollTop : 0;
    renderBody();
    if (!bodyEl) return;

    const revealTargetIfNeeded = () => {
      if (!isOpen || !bodyEl || !revealSelector) return;
      const target = bodyEl.querySelector?.(revealSelector);
      if (!target) return;
      const bodyRect = bodyEl.getBoundingClientRect?.();
      const targetRect = target.getBoundingClientRect?.();
      if (bodyRect && targetRect && bodyRect.height > 0 && targetRect.height > 0) {
        const overflowBottom = targetRect.bottom - bodyRect.bottom + 12;
        if (overflowBottom > 0) {
          bodyEl.scrollTop += overflowBottom;
        }
      } else if (typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ block: 'nearest' });
      }
    };

    if (prevTop > 0) {
      bodyEl.scrollTop = prevTop;
    }
    revealTargetIfNeeded();

    const req = globalThis.requestAnimationFrame;
    if (typeof req === 'function') {
      req(() => {
        if (!isOpen || !bodyEl || pointerInsideDown) return;
        if (prevTop > 0 && bodyEl.scrollTop < prevTop) {
          bodyEl.scrollTop = prevTop;
        }
        revealTargetIfNeeded();
      });
    }
  }

  function ensureDom() {
    const doc = globalThis.document;
    if (!doc) return null;
    if (dockEl?.isConnected && purePillBtn?.isConnected) return dockEl;

    dockEl = doc.getElementById('stm-reader-dock') || el('aside', 'stm-reader-dock');
    dockEl.id = 'stm-reader-dock';
    dockEl.setAttribute('role', 'region');
    dockEl.setAttribute('aria-label', '页面排版与背景调整');
    dockEl.hidden = !isOpen;
    dockEl.replaceChildren();

    const stopBubble = evt => evt.stopPropagation();
    dockEl.addEventListener('mousedown', stopBubble);
    dockEl.addEventListener('touchstart', stopBubble, { passive: true });

    bodyEl = el('div', 'stm-dock-body');
    dockEl.append(bodyEl);
    desktopLayout.mountInto(dockEl);
    doc.body.append(dockEl);

    purePillBtn = doc.getElementById('stm-pure-aa-pill') || el('button', 'stm-pure-aa-pill');
    purePillBtn.id = 'stm-pure-aa-pill';
    purePillBtn.type = 'button';
    purePillBtn.hidden =
      !hasActiveChatSelection(getContext?.()) || store.get()?.pureReadingShowAaPill === false;
    purePillBtn.title = '页面排版与背景';
    purePillBtn.setAttribute('aria-label', '页面排版与背景');
    purePillBtn.innerHTML = svgMarkup('typography');
    purePillBtn.__stmOnToggle = () => toggle();
    if (!purePillBtn.__stmPurePillBound) {
      purePillBtn.__stmPurePillBound = true;
      purePillBtn.addEventListener('click', evt => {
        evt.preventDefault();
        evt.stopPropagation();
        purePillBtn.__stmOnToggle?.();
      });
    }
    if (!purePillBtn.isConnected) {
      doc.body.append(purePillBtn);
    }

    if (cleanups.length === 0) {
      const onDocPointerDown = evt => {
        if (!isOpen || !dockEl) return;
        const target = evt.target;
        const elTarget =
          target && typeof target.closest === 'function' ? target : target?.parentElement;
        if (elTarget && dockEl.contains(elTarget)) {
          pointerInsideDown = true;
          return;
        }
        if (Date.now() - lastOpenedAt < 120) return;
        if (!elTarget || typeof elTarget.closest !== 'function') return;
        if (
          elTarget.closest(
            '#stm-pure-aa-pill, .stm-topbar-reader-btn, #stm-native-reader-button > .drawer-toggle, .stm-crop-dialog, .stm-fs-editor-overlay',
          ) ||
          isExternalFloatingOverlayTarget(elTarget, dockEl) ||
          desktopLayout.shouldIgnoreOutsidePointerDown(elTarget)
        ) {
          return;
        }
        close();
      };
      const onDocPointerUp = () => {
        if (!pointerInsideDown) return;
        pointerInsideDown = false;
        if (pendingRefreshAfterPointerUp && isOpen) {
          pendingRefreshAfterPointerUp = false;
          setTimeout(() => {
            if (isOpen && !pointerInsideDown) refresh();
          }, 0);
        }
      };
      const onDocKeyDown = evt => {
        if (isOpen && evt.key === 'Escape' && !doc.querySelector('.stm-crop-dialog[open]')) {
          if (desktopLayout.shouldIgnoreEscapeKey(doc.activeElement)) return;
          evt.stopPropagation();
          close();
        }
      };
      doc.addEventListener('pointerdown', onDocPointerDown, true);
      doc.addEventListener('pointerup', onDocPointerUp, true);
      doc.addEventListener('pointercancel', onDocPointerUp, true);
      doc.addEventListener('keydown', onDocKeyDown, true);
      globalThis.addEventListener?.('resize', scheduleSheldBounds, { passive: true });
      cleanups.push(
        () => doc.removeEventListener('pointerdown', onDocPointerDown, true),
        () => doc.removeEventListener('pointerup', onDocPointerUp, true),
        () => doc.removeEventListener('pointercancel', onDocPointerUp, true),
        () => doc.removeEventListener('keydown', onDocKeyDown, true),
        () => globalThis.removeEventListener?.('resize', scheduleSheldBounds),
      );
    }

    return dockEl;
  }

  function open(initialTab = '') {
    const s = store.get();
    if (!s.shellEnabled || !s.modules.reader) return;
    if (initialTab === 'vibe' || initialTab === 'themes') {
      activeTab = initialTab;
    }
    closeAllNativeDrawers();
    ensureDom();
    isOpen = true;
    lastOpenedAt = Date.now();
    if (dockEl) {
      dockEl.hidden = false;
    }
    syncBoundsToSheldNow();
    renderBody();
    onOpenStateChange?.(true);
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    pointerInsideDown = false;
    pendingRefreshAfterPointerUp = false;
    showUrlInput = false;
    styleTrayMode = 'none';
    manualPaletteTone = '';
    recipeCreateOpen = false;
    recipeDraftName = '';
    recipeDraftTone = '';
    fontDrawerOpen = false;
    renamingThemeGroupId = '';
    batchAssignGroupId = '';
    expandedMoreTheme = '';
    confirmDeleteTheme = '';
    themeBgPreloadAttempted = false;
    themeCatalogFallbackAttempted = false;
    lastRenderedSignature = '';
    if (dockEl) dockEl.hidden = true;
    bodyEl?.replaceChildren?.();
    onOpenStateChange?.(false);
  }

  function toggle(initialTab = '') {
    if (isOpen) close();
    else open(initialTab);
  }

  function refresh() {
    const s = store.get();
    const ctx = getContext?.();
    const hasChat = hasActiveChatSelection(ctx);
    const readerModuleEnabled = Boolean(s.shellEnabled && s.modules.reader);

    if (!readerModuleEnabled) {
      close();
      if (purePillBtn) purePillBtn.hidden = true;
      return;
    }

    if (hasChat || isOpen) {
      ensureDom();
    }
    if (purePillBtn) {
      purePillBtn.hidden = !hasChat || s.pureReadingShowAaPill === false;
    }
    if (isOpen) {
      syncBoundsToSheldNow();
      const doc = globalThis.document;
      const activeEl = doc?.activeElement;
      const isTypingInside =
        activeEl &&
        dockEl?.contains(activeEl) &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT');
      if (!isTypingInside && !busyUploading) {
        if (buildRefreshSignature() === lastRenderedSignature) {
          return;
        }
        if (pointerInsideDown) {
          pendingRefreshAfterPointerUp = true;
          return;
        }
        renderBodyPreservingScroll();
      }
    }
  }

  function destroy() {
    if (previewRaf) {
      if (typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(previewRaf);
      } else {
        clearTimeout(previewRaf);
      }
      previewRaf = 0;
    }
    if (boundsRaf) {
      if (typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(boundsRaf);
      } else {
        clearTimeout(boundsRaf);
      }
      boundsRaf = 0;
    }
    while (cleanups.length) {
      const off = cleanups.pop();
      off?.();
    }
    desktopLayout.destroy();
    isOpen = false;
    dockEl?.remove();
    purePillBtn?.remove();
    dockEl = null;
    bodyEl = null;
    purePillBtn = null;
  }

  return {
    isOpen: () => isOpen,
    getDesktopLayout: () => desktopLayout.getLayout(),
    open,
    close,
    toggle,
    refresh,
    destroy,
  };
}
