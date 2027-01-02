/**
 * ST伴侣 (st-mate) · 配置模型与幂等迁移存储层
 * 严格隔离在 extensionSettings.st_mate 命名空间下，绝不污染酒馆全局或其他扩展配置。
 * 安全准则：API 密钥 100% 存入酒馆原生加密保险箱 secrets.json，此处仅记录 secretId 与掩码标签，绝不落盘明文密钥。
 */

export const STM_NAMESPACE = 'st_mate';
export const STM_SCHEMA_VERSION = 6;
export const MAX_THEME_GROUPS = 200;
export const MAX_THEMES_PER_GROUP = 1000;

export const TOPBAR_MODES = Object.freeze(['rp', 'native']);
export const UI_THEME_MODES = Object.freeze(['follow', 'dark', 'light', 'custom']);
export const UI_SCALE_MODES = Object.freeze(['xs', 'sm', 'md', 'lg']);
export const FLOAT_CAPSULE_SIDES = Object.freeze(['left', 'right']);
export const FLOAT_CAPSULE_BOTTOM_MODES = Object.freeze(['auto', 'manual']);
export const FLOAT_CAPSULE_JUMP_MODES = Object.freeze(['step', 'latest_floor']);
export const FLOAT_CAPSULE_VISUAL_STYLES = Object.freeze(['orb', 'pill', 'dot', 'drawer']);
export const FLOAT_POPOVER_SCALES = Object.freeze(['follow', 'lg', 'xl']);
export const DESKTOP_DOCK_IDS = Object.freeze(['api', 'preset', 'charWorld', 'reader']);
export const DESKTOP_DOCK_MODES = Object.freeze(['center', 'left', 'right', 'float']);
export const NATIVE_TOPBAR_DRAWER_ITEMS = Object.freeze([
  { id: 'ai-config-button', label: '预设与参数', icon: 'sliders' },
  { id: 'sys-settings-button', label: 'API 连接', icon: 'plug' },
  { id: 'advanced-formatting-button', label: '高级格式', icon: 'code' },
  { id: 'WI-SP-button', label: '世界书', icon: 'globe' },
  { id: 'user-settings-button', label: '界面主题', icon: 'settings' },
  { id: 'backgrounds-button', label: '背景图', icon: 'image' },
  { id: 'stm-native-reader-button', label: '排版与背景', icon: 'palette' },
  { id: 'stm-native-games-button', label: '小游戏', icon: 'gamepad', defaultVisible: false },
  { id: 'extensions-settings-button', label: '扩展管理', icon: 'grid' },
  { id: 'persona-management-button', label: '人设管理', icon: 'user' },
  { id: 'rightNavHolder', label: '角色管理', icon: 'idcard' },
]);
const NATIVE_TOPBAR_DRAWER_ID_SET = new Set(
  NATIVE_TOPBAR_DRAWER_ITEMS.filter(item => item.defaultVisible !== false).map(item => item.id),
);
export const NATIVE_TOPBAR_OPTIONAL_IDS = Object.freeze(
  NATIVE_TOPBAR_DRAWER_ITEMS.filter(item => item.defaultVisible === false).map(item => item.id),
);
const NATIVE_TOPBAR_OPTIONAL_ID_SET = new Set(NATIVE_TOPBAR_OPTIONAL_IDS);
export const RP_TOPBAR_ICON_ITEMS = Object.freeze([
  { id: 'games', label: '小游戏', icon: 'gamepad', defaultVisible: false },
  { id: 'api', label: 'API 连接', icon: 'plug', defaultVisible: true },
  { id: 'worldbook', label: '世界书', icon: 'globe', defaultVisible: false },
  { id: 'persona', label: '人设管理', icon: 'user', defaultVisible: true },
  { id: 'reader', label: '排版与背景', icon: 'typography', defaultVisible: true },
  { id: 'extensions', label: '扩展管理', icon: 'grid', defaultVisible: false },
  { id: 'userSettings', label: '界面主题', icon: 'palette', defaultVisible: false },
  { id: 'backgrounds', label: '原版背景', icon: 'image', defaultVisible: false },
  { id: 'format', label: '推理与格式', icon: 'code', defaultVisible: false },
]);
export const DEFAULT_RP_TOPBAR_RIGHT_ICONS = Object.freeze(
  RP_TOPBAR_ICON_ITEMS.filter(item => item.defaultVisible).map(item => item.id),
);
const RP_TOPBAR_ICON_ID_SET = new Set(RP_TOPBAR_ICON_ITEMS.map(item => item.id));
export const TAP_SCOPES = Object.freeze(['all']);
export const HOME_ENTRY_MODES = Object.freeze(['bookshelf-bar', 'floating']);
export const DRAWER_BRIDGE_MODES = Object.freeze(['inline-switch', 'popover']);
export const BACKDROP_MODES = Object.freeze(['theme', 'character', 'custom']);
export const PARAGRAPH_INDENTS = Object.freeze(['default', 'flush', 'indent']);
export const TEXT_ALIGNS = Object.freeze(['justify', 'left', 'theme']);
export const FONT_CHOICES = Object.freeze([
  'default',
  'huiwen',
  'oldsong',
  'serif',
  'fangsong',
  'kai',
  'zhenkai',
  'sans',
  'xihei',
  'yuan',
  'round',
  'xiaolai',
  'yozai',
  'marker',
  'custom',
]);
export const GLOBAL_FONT_CHOICES = Object.freeze([
  'default',
  'follow_body',
  'huiwen',
  'oldsong',
  'serif',
  'fangsong',
  'kai',
  'zhenkai',
  'sans',
  'xihei',
  'yuan',
  'round',
  'xiaolai',
  'yozai',
  'marker',
  'custom',
]);
export const TEXT_DECO_STYLES = Object.freeze(['none', 'marker', 'dashed', 'solid', 'wavy', 'mist']);
export const EM_ITALIC_MODES = Object.freeze(['default', 'normal', 'italic']);
export const VERTEX_AUTH_MODES = Object.freeze(['express', 'full']);
export const CUSTOM_API_FORMATS = Object.freeze([
  'openai_compat',
  'gemini_generate_content',
  'claude_messages',
  'openai_responses',
  'gemini_interactions',
]);
export const AUX_API_MODES = Object.freeze(['follow_main', 'station']);

export const CHAT_COMPLETION_SOURCE_IDS = Object.freeze([
  'custom',
  'vertexai',
  'makersuite',
  'claude',
  'openrouter',
  'openai',
  'deepseek',
  'siliconflow',
  'xai',
  'moonshot',
  'minimax',
  'zai',
  'groq',
  'nanogpt',
  'chutes',
  'mistralai',
  'cohere',
  'perplexity',
  'fireworks',
  'cometapi',
  'azure_openai',
  'workers_ai',
  'pollinations',
  'ai21',
  'electronhub',
  'aimlapi',
]);

export const POST_PROCESSING_IDS = Object.freeze([
  '',
  'merge',
  'merge_tools',
  'semi',
  'semi_tools',
  'strict',
  'strict_tools',
  'single',
  'claude',
]);

export const SECRET_KEY_BY_SOURCE = Object.freeze({
  custom: 'api_key_custom',
  vertexai: 'api_key_vertexai',
  makersuite: 'api_key_makersuite',
  claude: 'api_key_claude',
  openrouter: 'api_key_openrouter',
  openai: 'api_key_openai',
  deepseek: 'api_key_deepseek',
  siliconflow: 'api_key_siliconflow',
  xai: 'api_key_xai',
  moonshot: 'api_key_moonshot',
  minimax: 'api_key_minimax',
  zai: 'api_key_zai',
  groq: 'api_key_groq',
  nanogpt: 'api_key_nanogpt',
  chutes: 'api_key_chutes',
  mistralai: 'api_key_mistralai',
  cohere: 'api_key_cohere',
  perplexity: 'api_key_perplexity',
  fireworks: 'api_key_fireworks',
  cometapi: 'api_key_cometapi',
  azure_openai: 'api_key_azure_openai',
  workers_ai: 'api_key_workers_ai',
  pollinations: 'api_key_pollinations',
  ai21: 'api_key_ai21',
  electronhub: 'api_key_electronhub',
  aimlapi: 'api_key_aimlapi',
});

export function resolveDefaultSecretKey(source, vertexAuthMode = 'express') {
  if (source === 'vertexai') {
    return vertexAuthMode === 'full' ? 'vertexai_service_account_json' : 'api_key_vertexai';
  }
  return SECRET_KEY_BY_SOURCE[source] || 'api_key_custom';
}

export const DEFAULT_SETTINGS = Object.freeze({
  schemaVersion: STM_SCHEMA_VERSION,
  shellEnabled: true,
  topbarMode: 'native',
  welcomeGuideDismissed: false,
  nativeTopbarHiddenIcons: Object.freeze([]), // 默认全部显示（含原生背景图图标），玩家可在原版顶栏下方按需勾选隐藏
  nativeTopbarExtraIcons: Object.freeze([]), // 原版顶栏默认关闭、按需勾选开启的可选图标（如「小游戏」）
  rpTopbarRightIcons: DEFAULT_RP_TOPBAR_RIGHT_ICONS, // 伴侣顶栏右侧自选图标（默认保持 API / 人设 / 排版 3 项 + 最右侧固定设置中心；可按需勾选「小游戏 / 扩展管理 / 界面主题 / 推理与格式」1 步直达）
  hideHomeComposer: true, // 默认开启：在角色书架首页隐藏酒馆原生底部输入栏，关闭即可在首页使用底部魔法棒与快捷指令
  chatImageButton: true,
  composerAutoExpand: true, // 默认开启：平时保持单行瘦身底栏，点进打字或框内有草稿时自动展开为上排满宽输入框 + 下排图标行
  mobileKeyboardGuard: true, // 默认开启（仅移动端生效）：拦截酒馆发送/重生成/切卡后的程序自动抢焦点，告别手机软键盘一伸一缩乱弹
  lockRootScroll: false, // 默认关闭：开启后在移动端也锁定根页面纵向滚动并归零偏移，防止第三方外挂 fixed 面板溢出撑高页面导致底栏整页滑动（可移动 UI 与浮层软键盘打字时自动放行）
  autoScrollReplyTop: false, // 默认关闭：开启后每当 AI 回复生成结束，自动平滑滚回本条最新回复正文开头，长回复阅读免手动上翻
  replySound: Object.freeze({
    enabled: false, // 默认关闭：开启后每次 AI 回复生成完毕播放提示音（内置 Web Audio 合成或自定义短音频，未开启零后台负担）
    tone: 'chime', // chime | bell | crystal | ping | musicbox | melody | custom
    repeat: 1, // 1 | 2 | 3（提醒遍数，怕走神错过可设 2~3 遍自动连响）
    volume: 140, // 20 ~ 200（百分比，>100% 走柔和限幅增幅，解决自带提示音太小听不见）
    onlyWhenHidden: false, // false = 每次回复完成都响；true = 仅切出标签页或页面在后台时响
    customSource: 'none', // none | local | url（local 二进制存本机 IndexedDB，不膨胀 settings.json）
    customName: '', // 自定义提示音显示名称
    customUrl: '', // 自定义音频直链 URL（仅允许 http/https 或站点相对路径）
  }),
  confirmReroll: false, // 默认关闭：开启后在最新一条 AI 回复的末页右滑或点击「>」即将发起新一次重Roll 生成前弹出轻量二次确认，防止滑屏误触白烧 Token
  keepAliveDuringGeneration: false, // 默认关闭：开启后仅在 AI 生成期间启用轻量静音保活与防息屏，降低手机切后台/息屏断连概率，生成完自动释放
  floorActionsBottom: true, // 默认开启：将每楼顶部「··· / 编辑」与长段编辑保存栏挪至楼层底部，并升级为手机看得懂的人话菜单
  floorKeepTopEdit: false, // 默认关闭：开启后在保留楼层底部操作条的同时，也在每楼右上角保留酒馆原版编辑小铅笔
  floatCapsuleEnabled: false, // 默认关闭：对话侧边独立圆球快捷组（上翻 N 楼 / 动态收纳球 / 下翻 N 楼，连戳两下浮出到顶到底）
  floatCapsuleAbsorbBottom: true, // 默认开启：开启悬浮快捷栏时收纳底栏外挂按钮；关闭后仅保留侧边翻楼球，不触碰底栏美化按钮
  floatCapsuleBottomMode: 'auto', // 底栏收纳方式：auto（自动全收，个别可放回）| manual（默认不自动收，在收纳仓按需点 + 挑收）
  floatCapsuleDragTuck: true, // 默认开启：拖动外部悬浮挂件靠近圆球时自动吸附收纳；关闭后仅可通过收纳仓手动收起或点选收纳，避免窄屏拖动误吸
  floatCapsuleSide: 'right',
  floatCapsuleTopPct: 62,
  floatCapsuleStepFloors: 5, // 单次点击悬浮球上下翻楼步幅（1 ~ 20 楼，默认 5 楼）
  floatCapsuleJumpMode: 'step', // 悬浮球单点翻楼模式：step（按步幅翻楼）| latest_floor（回最新楼顶 / 最新楼底）
  floatCapsuleVisualStyle: 'orb', // 悬浮栏外观样式：orb（冰透圆球，默认）| pill（磨砂胶囊）| dot（贴边微点）| drawer（贴边抽屉）
  floatPopoverScale: 'follow', // 收纳仓大小：follow（跟随面板字号）| lg（偏大，适合平板）| xl（大号）
  presetOrderLocked: false, // 锁定预设条目排序（隐藏拖拽把手与上下移按钮，防手机误触打乱顺序）
  worldOrderLocked: false, // 锁定世界书条目排序（隐藏拖拽把手与分组上下移按钮，防手机误触打乱顺序）
  floatTuckedSelectors: Object.freeze({}), // 全局记忆被玩家拖入/点选收纳的野生悬浮挂件标识（跨角色卡生效）
  floatPinnedBottomKeys: Object.freeze([]), // 全局记忆被玩家从底栏收纳仓单独放出、保留在输入框原位的外挂按钮标识
  floatTuckedBottomKeys: Object.freeze([]), // 全局记忆「默认不收 · 按需挑收」模式下玩家手动勾选收纳的底栏快捷按钮白名单标识
  floatFavoriteKeys: Object.freeze([]), // 全局记忆收纳仓第一层「常用置顶」项标识（其余已收纳项折进次级收纳抽屉）
  floatCustomLabels: Object.freeze({}), // 全局记忆玩家在收纳仓内为已收纳悬浮球 / 底栏按钮设置的自定义名称
  desktopDockLayouts: Object.freeze({}), // 电脑端宽屏工作台停靠布局记忆（左/中/右/自由浮窗、钉住常驻、宽度与坐标）
  uiTheme: Object.freeze({
    mode: 'follow', // follow (跟随美化) | dark (默认深色) | light (默认浅色) | custom (自定义配色)
    uiScale: 'md', // xs (紧凑 84%) | sm (偏小 92%) | md (标准 100%) | lg (偏大 108%)
    surfaceColor: '#1b1d23',
    textColor: '#eef0f5',
    accentColor: '#88a8d8',
  }),
  tapPureReading: false, // 新用户默认关闭防误触，已存储的老用户状态原样保留
  tapPureReadingScope: 'all',
  pureReadingShowAaPill: true, // 全屏纯享阅读时右下角半透明 Aa 入口球（默认开启，可在设置中心关闭防遮挡）
  homeEntryMode: 'bookshelf-bar',
  drawerBridgeMode: 'inline-switch',
  modules: Object.freeze({
    turbo: true, // 默认静默开启：底图离屏缓存、屏幕外历史楼层休眠、移动端毛玻璃与软键盘减负
    reader: true, // 默认开启：页面排版与背景调整抽屉（顶栏 Aa 键）
    bookshelf: true,
    presets: true,
    api: true,
    persona: true,
    charCard: true,
    worldBook: true,
    charWorld: true, // 兼容聚合态：charCard || worldBook
    echoes: false, // 默认关闭，玩家需要查看楼上重Roll或平行分支时按需开启
    memory: false, // 默认关闭，完全不注册拦截器，避免与其他记忆插件冲突
    contextLens: true, // 默认开启：Token 查看器（0 费用发前预检、前缀缓存健康度与条目精简；平时零存在感）
    ghostpen: false, // 可选配套插件：替笔（点开按需安装，已装用户以替笔自身配置为准）
    charLibrary: true, // 默认开启：伴侣内置角色卡库浮窗（在魔法棒与角色档案页挂载入口，可随时关闭让位给其他卡库插件）
    chatArchive: true, // 默认开启：伴侣内置存档管理浮窗（置顶、备注标签、跨角色切档、导出与安全删除）
    musicPlayer: false, // 默认关闭：沉浸背景音乐与白噪音播放器（开启后在侧边悬浮球挂载低调音符键并支持角色专属 BGM 绑定）
  }),
  turboConfig: Object.freeze({
    floorWindowEnabled: true, // 默认开启：智能分端维护轻量 DOM 窗口（自动驻留 0 楼美化样式，不改存档），回顶按步长分段展开
    keepFloors: 0, // 0 = 智能自适应（手机端保留 24 楼防卡闪退，电脑端宽裕保留 60 楼零限制感）；3 ~ 200 = 手动指定固定楼层数
    loadStepFloors: 20, // 到顶回看时每次向前展开几楼（5 ~ 100，默认 20 楼）
  }),
  contextFloorLimit: Object.freeze({
    enabled: false, // 默认关闭：不开启绝不触碰任何历史楼层；开启后自动隐藏超出保留数的旧楼（不发给 AI，省 Token）
    keepLast: 20, // 保留最近 N 楼发给 AI（1 ~ 500，默认 20）
    keepFirstFloor: true, // 默认开启：始终保留第 0 楼（开场白与 0 楼卡片状态栏）
    autoEnforce: true, // 发新消息/回复完自动隐藏超限旧楼
    chatOverrides: Object.freeze({}), // { [chatKey]: { enabled, keepLast, keepFirstFloor } }
  }),
  vibe: Object.freeze({
    backdropMode: 'theme', // theme (原版) | character (角色图) | custom (自定义)
    backdropBrightness: 42,
    backdropClarity: 100, // 默认 100% 满清晰度原画质感，需柔焦虚化时再往左拉
    themeBackdropBrightness: 100, // 原版背景亮度调节（15~200，默认 100%=原样零干预；超过 100% 同步淡化聊天区暗色幕布）
    themeBackdropClarity: 100, // 原版背景清晰度调节（0~100，默认 100%=原样零模糊）
    backdropBlur: 18,
    backdropDim: 55,
    customBackdropUrl: '',
    customBackdropName: '',
    fontScale: 100,
    fontSizePx: 0, // 0 表示跟随原美化字号；13~26 表示精确字号
    paddingX: 0, // 手机端左右边距（0=跟随原美化；4~48px）
    desktopPaddingX: 0, // 电脑端左右边距（0=跟随原美化；8~96px，与手机端独立记忆互不干扰）
    lineHeight: 0, // 0 表示跟随原美化行距；140~240 表示 1.40~2.40 倍行高
    paragraphIndent: 'default', // default (跟随原版) | flush (顶格) | indent (首行缩进)
    paragraphIndentEm: 2, // 1 ~ 4 格（步进 0.5，默认 2 格），仅首行设为「缩进」时生效
    textAlign: 'justify', // justify (两端对齐，自动豁免双语行内块) | left (强制左对齐) | theme (跟随原美化)
    hideAvatars: false,
    bookPageFlow: false,
    fullWidth: false, // true 时穿透当前美化的窄版心与多层左右留白，让正文铺满整个屏幕
    fontChoice: 'default', // default | huiwen | oldsong | serif | fangsong | kai | zhenkai | sans | xihei | yuan | round | xiaolai | yozai | marker | custom
    fontFollowStatusBar: true, // true: 整条消息含 HTML 状态栏跟随字体；false: 仅正文段落换字体，状态栏保持原样
    customFontUrl: '',
    customFontLocalName: '', // 导入本地字体文件时记录显示文件名（二进制存在本机 IndexedDB）
    globalFontChoice: 'default', // default (跟随原美化) | follow_body (跟随正文字体) | 内置字体 | custom
    globalCustomFontUrl: '',
    globalCustomFontLocalName: '',
    quoteFontChoice: 'default', // default (跟随正文字体) | 内置字体 | custom
    quoteCustomFontUrl: '',
    quoteCustomFontLocalName: '',
    bodyColor: '', // '' 跟随原美化主题，或 '#rrggbb' 覆盖叙述正文颜色
    quoteColor: '', // '' 跟随原美化主题，或 '#rrggbb' 覆盖引号对话颜色
    quoteStyle: 'none', // 'none' | 'marker' | 'dashed' | 'solid' | 'wavy' | 'mist'
    quoteMarkColor: '', // '' 跟随字色自动柔化，或 '#rrggbb' 自定义荧光笔/柔雾底纹色
    quoteBold: false, // true 时将引号对话（<q>）内文字加粗
    quoteGlow: false, // true 时为引号对话（<q>）内文字添加柔和发光晕染
    quoteGlowColor: '', // '' 跟随对话字色发光，或 '#rrggbb' 自定义光晕颜色
    emColor: '', // '' 跟随原美化主题，或 '#rrggbb' 覆盖内心独白/斜体颜色
    emStyle: 'none', // 'none' | 'marker' | 'dashed' | 'solid' | 'wavy' | 'mist'
    emMarkColor: '', // '' 跟随字色自动柔化，或 '#rrggbb' 自定义内心底纹色
    emItalic: 'default', // 'default' (跟随原美化) | 'normal' (正体) | 'italic' (斜体)
  }),
  customTextRecipes: Object.freeze([]),
  savedCustomFonts: Object.freeze([]),
  tidy: Object.freeze({
    enabled: true,
    optimizeOptionsMenu: true,
    foldOptionsMenu: true,
    tidyExtensionsPanel: true,
    foldUserSettings: true,
    organizeRegex: true,
    regexFoldedSections: Object.freeze([]),
    regexGroups: Object.freeze([]),
    foldedOptions: Object.freeze([]),
    pinnedOptions: Object.freeze([]),
    hiddenWandEntries: Object.freeze([]),
    pinnedExtensions: Object.freeze([]),
    foldedExtensions: Object.freeze([]),
  }),
  apiStudio: Object.freeze({
    activeStationId: '',
    defaultStationId: '',
    stations: Object.freeze([]),
  }),
  auxApi: Object.freeze({
    mode: 'follow_main', // follow_main (跟随主对话 API) | station (指定已保存站子卡片)
    enabled: false,
    stationId: '',
    model: '',
    endpoint: '',
  }),
  presetStudio: Object.freeze({
    defaultPreset: '',
    charBindings: Object.freeze({}),
    chatBindings: Object.freeze({}),
    archivedPresets: Object.freeze([]),
    importedAt: Object.freeze({}),
    reasoningBindings: Object.freeze({}),
    showEntryTokens: false, // 是否在预设条目右侧常显单条 Token（默认隐藏保持极简，点顶部 Token 统计即可切换并记住）
    sceneSnapshots: Object.freeze([]), // 预设场景快照（预设条目/内置正则 + 可选全局世界书/全局正则/酒馆助手脚本开关，最多 30 份）
  }),
  appearanceStudio: Object.freeze({
    defaultTheme: '',
    defaultBackground: '',
    defaultVibe: null,
    activeBoundKey: '',
    charBindings: Object.freeze({}),
    themeGroups: Object.freeze([]),
    favoriteThemes: Object.freeze([]),
    themeCompanions: Object.freeze({}),
    themeIllustrationBackups: Object.freeze({}),
    companionAutoSync: true,
    hideMoonNoteFeatured: false,
    colorSchemeLock: 'auto', // auto (跟随系统) | light (固定白天) | dark (固定夜间)
    dayNightAuto: Object.freeze({
      mode: 'off', // off (关闭) | system (跟随系统深浅) | schedule (定时切换)
      dayStartHour: 7, // 0 ~ 23，默认早上 07:00 切白天方案
      nightStartHour: 19, // 0 ~ 23，默认晚上 19:00 切夜间方案
      dayProfile: null, // null | { theme, vibe, colorSchemeLock }
      nightProfile: null, // null | { theme, vibe, colorSchemeLock }
    }),
  }),
  worldStudio: Object.freeze({
    favoriteBooks: Object.freeze([]),
    entrySortMode: 'default', // default | priority | uid_asc | uid_desc | order_asc | order_desc | title_asc | enabled_first | position
    entryPageSize: 0, // 世界书条目分页每页条数：0=全部（默认不改变老用户习惯）| 25 | 50 | 100
    bookGroups: Object.freeze([]),
    chatBindings: Object.freeze({}), // { [chatKey]: string[] } 一档多世界书专属绑定（不占记忆槽位）
    managedGlobalBooks: Object.freeze([]), // 运行态：当前由「本档绑定」自动挂入全局槽位的书名列表
    toggleSnapshots: Object.freeze([]), // 世界书条目开关与全局世界书开关轻量快照（最多 30 份）
    showEntryTokens: false, // 是否在世界书条目右侧常显单条 Token（默认隐藏保持极简，点「Token」胶囊切换并记住）
    keepBookPickerOpen: false, // 世界书选书/分组列表是否在切书后保持展开（方便连续浏览多本书，默认切书即收起）
  }),
  charLibrary: Object.freeze({
    sortMode: 'recent', // recent | chat_size_desc | chat_size_asc | added_desc | added_asc | name_asc | fav_first
    viewMode: 'grid', // grid | list
  }),
  gamesConfig: Object.freeze({
    hiddenBuiltins: Object.freeze([]),
    customGames: Object.freeze([]),
  }),
  chatArchive: Object.freeze({
    pins: Object.freeze([]),
    meta: Object.freeze({}),
    sortMode: 'recent', // recent | messages | name
  }),
  musicStudio: Object.freeze({
    volume: 0.45,
    loopMode: 'list', // list | one | shuffle
    autoPlayBound: true,
    activeTrackId: 'ambient:rain',
    tracks: Object.freeze([]), // [{ id, name, source: 'local' | 'url', url, createdAt }]
    charBindings: Object.freeze({}), // { 'char:<avatar>' | 'group:<id>': trackId }
  }),
  entryLibrary: Object.freeze({
    items: Object.freeze([]), // 预设条目与世界书条目通用收藏库（支持四向混缝）
  }),
  suiteProvisioned: Object.freeze([]),
  suiteSync: Object.freeze({
    lastCheckedVersion: '',
    lastCheckedAt: 0,
  }),
});

function clampInt(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function pickEnum(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function pickBool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function cleanStringList(rawList, maxItems = 60, maxLen = 200) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  const seen = new Set();
  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxLen);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function sanitizeEndpointUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim().slice(0, 500);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return '';
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

export function sanitizeHexColor(rawColor) {
  if (typeof rawColor !== 'string') return '';
  const trimmed = rawColor.trim();
  if (!trimmed) return '';
  const shortMatch = trimmed.match(/^#([0-9a-f]{3})$/i);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].toLowerCase().split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return '';
}

/**
 * 宽松解析用户手动输入/粘贴的十六进制色号（支持 #RRGGBB、RRGGBB、#RGB、RGB）。
 */
export function parseHexColorInput(rawColor) {
  if (typeof rawColor !== 'string') return '';
  const clean = rawColor.trim().replace(/^#+/, '');
  if (!clean) return '';
  return sanitizeHexColor(`#${clean}`);
}

export function hexLuminance(rawColor) {
  const safe = sanitizeHexColor(rawColor);
  if (!safe) return -1;
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function sanitizeAssetUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim().slice(0, 600);
  if (!trimmed) return '';
  // 允许酒馆相对背景目录（兼容桌面 localhost 与手机局域网 / TauriTavern）
  if (/^\/?backgrounds\/[^/?#<>"'\\]+(?:\?[^#<>"']*)?$/i.test(trimmed)) {
    return trimmed.startsWith('/') ? trimmed.slice(1) : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return '';
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

export const LOCAL_FONT_SENTINEL = 'local-font://reader';
export const LOCAL_GLOBAL_FONT_SENTINEL = 'local-font://global';
export const LOCAL_QUOTE_FONT_SENTINEL = 'local-font://quote';
export const LOCAL_SAVED_FONT_PREFIX = 'local-font://saved/';
export const MAX_SAVED_CUSTOM_FONTS = 20;
const LOCAL_SAVED_FONT_RE = /^local-font:\/\/saved\/[a-zA-Z0-9_-]{1,64}$/;
const LOCAL_FONT_SENTINEL_SET = new Set([
  LOCAL_FONT_SENTINEL,
  LOCAL_GLOBAL_FONT_SENTINEL,
  LOCAL_QUOTE_FONT_SENTINEL,
]);
export const SYSTEM_FONT_PREFIX = 'system-font://';

export function sanitizeSystemFontName(rawName) {
  if (typeof rawName !== 'string') return '';
  return rawName
    .trim()
    .replace(/['"`\\;{}<>()\r\n]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/**
 * 校验并归一化自定义字体引用：支持 https:// 远程字体、local-font://reader|global|quote|saved/<id> 本地文件与 system-font://<本机字体名>。
 */
export function sanitizeCustomFontRef(rawRef) {
  if (typeof rawRef !== 'string') return '';
  const trimmed = rawRef.trim();
  if (!trimmed) return '';
  if (LOCAL_FONT_SENTINEL_SET.has(trimmed) || LOCAL_SAVED_FONT_RE.test(trimmed)) return trimmed;
  if (trimmed.startsWith(SYSTEM_FONT_PREFIX)) {
    const cleanName = sanitizeSystemFontName(trimmed.slice(SYSTEM_FONT_PREFIX.length));
    return cleanName ? `${SYSTEM_FONT_PREFIX}${cleanName}` : '';
  }
  return sanitizeAssetUrl(trimmed);
}

/**
 * 为待收藏的自定义字体生成简明易读的默认名称（可由用户二次自定义修改）。
 */
export function inferSavedFontLabel(rawRef, fallbackName = '') {
  const cleanFallback = String(fallbackName || '')
    .trim()
    .replace(/\.(?:woff2?|ttf|otf|eot)$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
  if (cleanFallback) return cleanFallback;

  const ref = typeof rawRef === 'string' ? rawRef.trim() : '';
  if (!ref) return '自定义字体';
  if (ref.startsWith(SYSTEM_FONT_PREFIX)) {
    return sanitizeSystemFontName(ref.slice(SYSTEM_FONT_PREFIX.length)).slice(0, 32) || '系统字体';
  }
  const zeoMatch = ref.match(/fontsapi\.zeoseven\.com\/(\d+)\//i);
  if (zeoMatch?.[1]) {
    return `ZeoSeven #${zeoMatch[1]}`;
  }
  try {
    const parsed = new URL(ref);
    const familyParam = parsed.searchParams.get('family');
    if (familyParam) {
      const fam = familyParam.split(':')[0].replace(/\+/g, ' ').trim().slice(0, 32);
      if (fam) return fam;
    }
    const segs = parsed.pathname.split('/').filter(Boolean);
    const lastSeg = decodeURIComponent(segs[segs.length - 1] || '');
    const stripped = lastSeg.replace(/\.(?:css|woff2?|ttf|otf|eot)$/i, '').trim();
    if (stripped && !/^(?:result|main|css2?|font|style|index)$/i.test(stripped)) {
      return stripped.slice(0, 32);
    }
    if (parsed.hostname) return parsed.hostname.replace(/^www\./i, '').slice(0, 32);
  } catch {
    // ignore URL parse error
  }
  return '自定义字体';
}

/**
 * 归一化「我的自定义字体」常用收藏库（支持在线链接、系统字体名与本地 IndexedDB 字体，三槽通用，最多 20 款）。
 */
export function normalizeSavedCustomFonts(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  const seenIds = new Set();
  const seenRefs = new Set();
  for (let i = 0; i < rawList.length && out.length < MAX_SAVED_CUSTOM_FONTS; i += 1) {
    const item = rawList[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const ref = sanitizeCustomFontRef(item.ref);
    if (!ref || seenRefs.has(ref)) continue;

    let kind = '';
    let derivedId = '';
    if (ref.startsWith(LOCAL_SAVED_FONT_PREFIX)) {
      kind = 'local';
      derivedId = ref.slice(LOCAL_SAVED_FONT_PREFIX.length);
    } else if (ref.startsWith(SYSTEM_FONT_PREFIX)) {
      kind = 'system';
    } else if (/^https?:\/\//i.test(ref)) {
      kind = 'url';
    } else {
      continue;
    }

    const rawId = typeof item.id === 'string' ? item.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) : '';
    let id = derivedId || rawId || `cf_${i + 1}`;
    if (seenIds.has(id)) {
      let suffix = 2;
      while (seenIds.has(`${id}_${suffix}`)) suffix += 1;
      id = `${id}_${suffix}`;
    }
    seenIds.add(id);
    seenRefs.add(ref);

    const rawName = typeof item.name === 'string' ? item.name.replace(/\s+/g, ' ').trim().slice(0, 36) : '';
    const name = rawName || inferSavedFontLabel(ref);
    out.push({ id, name, kind, ref });
  }
  return out;
}

/**
 * 智能提取并归一化用户输入的自定义字体内容：
 * 1. 自动剥离 `@import url("...")`、`url(...)` 或 `<link ... href="...">` 外壳；
 * 2. 自动将 ZeoSeven 字体详情页网址 `https://fonts.zeoseven.com/items/256/` 转为可用直链 `https://fontsapi.zeoseven.com/256/main/result.css`；
 * 3. 若输入的是纯字体名（如 `猫啃什锦圆体` / `PingFang SC`，不含 URL 特征），自动识别为本机已装系统字体 `system-font://<字体名>`。
 */
export function normalizeCustomFontUrl(rawInput) {
  if (typeof rawInput !== 'string') {
    return { url: '', kind: 'invalid', convertedFromPage: false, label: '' };
  }
  let candidate = rawInput.trim();
  if (!candidate) {
    return { url: '', kind: 'invalid', convertedFromPage: false, label: '' };
  }

  const hrefMatch = candidate.match(/href\s*=\s*(['"])(https?:\/\/[^'"]+)\1/i);
  if (hrefMatch?.[2]) {
    candidate = hrefMatch[2].trim();
  } else {
    const cssUrlMatch =
      candidate.match(/url\(\s*(['"]?)(https?:\/\/[^)'"\s]+)\1\s*\)/i) ||
      candidate.match(/@import\s+(['"])(https?:\/\/[^'"]+)\1/i);
    if (cssUrlMatch?.[2]) {
      candidate = cssUrlMatch[2].trim();
    }
  }

  let convertedFromPage = false;
  const zeoItemMatch = candidate.match(
    /^https?:\/\/(?:www\.)?fonts\.zeoseven\.com\/items\/(\d+)(?:\/.*)?$/i,
  );
  if (zeoItemMatch?.[1]) {
    candidate = `https://fontsapi.zeoseven.com/${zeoItemMatch[1]}/main/result.css`;
    convertedFromPage = true;
  }

  const safeUrl = sanitizeAssetUrl(candidate);
  if (safeUrl) {
    return {
      url: safeUrl,
      kind: 'url',
      convertedFromPage,
      label: '',
    };
  }

  if (!/[:/<>@]/.test(candidate) && !/\.(?:css|woff2?|ttf|otf|html?)$/i.test(candidate)) {
    const sysName = sanitizeSystemFontName(candidate);
    if (sysName) {
      return {
        url: `${SYSTEM_FONT_PREFIX}${sysName}`,
        kind: 'system',
        convertedFromPage: false,
        label: sysName,
      };
    }
  }

  return {
    url: '',
    kind: 'invalid',
    convertedFromPage: false,
    label: '',
  };
}

/**
 * 归一化单张 API 站子卡片数据（严禁保留任何 apiKey / rawKey 明文字段）。
 */
export function normalizeApiStation(raw = {}, fallbackIndex = 0) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const source = pickEnum(src.source, CHAT_COMPLETION_SOURCE_IDS, 'custom');
  const customApiFormat =
    source === 'custom'
      ? pickEnum(src.customApiFormat, CUSTOM_API_FORMATS, 'openai_compat')
      : '';
  const vertexAuthMode = pickEnum(src.vertexAuthMode, VERTEX_AUTH_MODES, 'express');
  const derivedSecretType = resolveDefaultSecretKey(source, vertexAuthMode);
  const rawSecretKeyType = typeof src.secretKeyType === 'string' ? src.secretKeyType.trim().slice(0, 80) : '';
  const secretKeyType =
    source === 'vertexai'
      ? derivedSecretType
      : rawSecretKeyType && Object.values(SECRET_KEY_BY_SOURCE).includes(rawSecretKeyType)
        ? rawSecretKeyType
        : derivedSecretType;

  const rawId = typeof src.id === 'string' ? src.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) : '';
  const id = rawId || `stm_station_${fallbackIndex + 1}`;
  const rawName = typeof src.name === 'string' ? src.name.trim() : '';
  const migratedName = rawName
    .replace(/^默认\s*·\s*自定义反代$/i, '通用接口')
    .replace(
      /^默认\s*·\s*(Vertex AI|通用接口|AI Studio|Claude|OpenRouter|OpenAI|DeepSeek|硅基流动|xAI Grok|Kimi|MiniMax|智谱 Z\.AI|Groq|NanoGPT|Chutes|Mistral|Cohere|Perplexity|Fireworks|CometAPI|Azure|Workers AI|Pollinations|AI21|ElectronHub|AI\/ML API)$/i,
      '$1',
    );
  const name = migratedName ? migratedName.slice(0, 60) : `站子 ${fallbackIndex + 1}`;

  return {
    id,
    name,
    source,
    customApiFormat,
    url: sanitizeEndpointUrl(src.url),
    secretKeyType,
    secretId: typeof src.secretId === 'string' ? src.secretId.trim().slice(0, 120) : '',
    secretLabel: typeof src.secretLabel === 'string' ? src.secretLabel.trim().slice(0, 120) : '',
    model: typeof src.model === 'string' ? src.model.trim().slice(0, 200) : '',
    favoriteModels: cleanStringList(src.favoriteModels, 60, 200),
    cachedModels: cleanStringList(src.cachedModels, 800, 200),
    postProcessing: pickEnum(src.postProcessing, POST_PROCESSING_IDS, ''),
    vertexAuthMode,
    vertexRegion:
      typeof src.vertexRegion === 'string' && src.vertexRegion.trim()
        ? src.vertexRegion.trim().slice(0, 60)
        : 'global',
    vertexProjectId: typeof src.vertexProjectId === 'string' ? src.vertexProjectId.trim().slice(0, 120) : '',
  };
}

function sanitizeStoredPresetName(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw
    .trim()
    .replace(/\.(?:json|settings|preset)$/i, '')
    .trim()
    .slice(0, 200);
  if (!trimmed || /^gui(?:\s+koboldai\s+settings)?$/i.test(trimmed)) return '';
  return trimmed;
}

/**
 * 归一化预设馆配置（全局默认预设 + 角色/群聊唯一键绑定映射 + 预设仓库归档列表）。
 */
export function normalizePresetStudio(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const defaultPreset = sanitizeStoredPresetName(src.defaultPreset);

  const charBindings = {};
  if (src.charBindings && typeof src.charBindings === 'object' && !Array.isArray(src.charBindings)) {
    const entries = Object.entries(src.charBindings);
    let count = 0;
    for (const [rawKey, rawVal] of entries) {
      if (count >= 2000) break;
      const key = typeof rawKey === 'string' ? rawKey.trim().slice(0, 260) : '';
      if (!/^(?:char|group):.+/.test(key)) continue;
      const val = sanitizeStoredPresetName(rawVal);
      if (!val) continue;
      charBindings[key] = val;
      count += 1;
    }
  }

  const chatBindings = {};
  if (src.chatBindings && typeof src.chatBindings === 'object' && !Array.isArray(src.chatBindings)) {
    const entries = Object.entries(src.chatBindings);
    let count = 0;
    for (const [rawKey, rawVal] of entries) {
      if (count >= 2000) break;
      const key = typeof rawKey === 'string' ? rawKey.trim().slice(0, 360) : '';
      if (!/^(?:char|group):.+::.+/.test(key)) continue;
      const val = sanitizeStoredPresetName(rawVal);
      if (!val) continue;
      chatBindings[key] = val;
      count += 1;
    }
  }

  const archivedPresets = [];
  const seenArchived = new Set();
  if (Array.isArray(src.archivedPresets)) {
    for (const item of src.archivedPresets) {
      const cleaned = sanitizeStoredPresetName(item);
      if (!cleaned || seenArchived.has(cleaned)) continue;
      seenArchived.add(cleaned);
      archivedPresets.push(cleaned);
      if (archivedPresets.length >= 500) break;
    }
  }

  const importedAt = {};
  if (src.importedAt && typeof src.importedAt === 'object' && !Array.isArray(src.importedAt)) {
    let tsCount = 0;
    for (const [rawName, rawTs] of Object.entries(src.importedAt)) {
      if (tsCount >= 1000) break;
      const cleaned = sanitizeStoredPresetName(rawName);
      if (!cleaned) continue;
      const num = Number(rawTs);
      if (!Number.isFinite(num) || num <= 0) continue;
      importedAt[cleaned] = Math.round(num);
      tsCount += 1;
    }
  }

  const reasoningBindings = {};
  if (
    src.reasoningBindings &&
    typeof src.reasoningBindings === 'object' &&
    !Array.isArray(src.reasoningBindings)
  ) {
    let rbCount = 0;
    for (const [rawName, rawEntry] of Object.entries(src.reasoningBindings)) {
      if (rbCount >= 500) break;
      const cleaned = sanitizeStoredPresetName(rawName);
      if (!cleaned || !rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
        continue;
      }
      const rawAutoParse = String(rawEntry.autoParse || '').trim().toLowerCase();
      const autoParse =
        rawAutoParse === 'on' || rawAutoParse === 'off' ? rawAutoParse : 'inherit';
      const templateName =
        typeof rawEntry.templateName === 'string'
          ? rawEntry.templateName.trim().slice(0, 160)
          : '';
      if (autoParse === 'inherit' && !templateName) continue;
      reasoningBindings[cleaned] = { autoParse, templateName };
      rbCount += 1;
    }
  }

  const normalizeBoolStateMap = (rawMap, maxEntries = 300, maxKeyLen = 120) => {
    const out = {};
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return out;
    let count = 0;
    for (const [k, v] of Object.entries(rawMap)) {
      const cleanKey = String(k || '').trim().slice(0, maxKeyLen);
      if (!cleanKey) continue;
      out[cleanKey] = Boolean(v);
      count += 1;
      if (count >= maxEntries) break;
    }
    return out;
  };

  const sceneSnapshots = [];
  const seenSnapIds = new Set();
  if (Array.isArray(src.sceneSnapshots)) {
    for (const item of src.sceneSnapshots) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim().slice(0, 64);
      const name = String(item.name || '').trim().slice(0, 48);
      if (!id || !name || seenSnapIds.has(id)) continue;
      seenSnapIds.add(id);
      const presetName = sanitizeStoredPresetName(item.presetName);
      const promptStates = normalizeBoolStateMap(item.promptStates, 600, 120);
      const presetRegexStates = normalizeBoolStateMap(item.presetRegexStates, 200, 120);
      const includeGlobalWorlds = Boolean(item.includeGlobalWorlds);
      const globalBooks = includeGlobalWorlds ? cleanStringList(item.globalBooks, 200, 200) : [];
      const includeGlobalRegex = Boolean(item.includeGlobalRegex);
      const globalRegexStates = includeGlobalRegex
        ? normalizeBoolStateMap(item.globalRegexStates, 300, 120)
        : {};
      const includeGlobalScripts = Boolean(item.includeGlobalScripts);
      const globalScriptStates = includeGlobalScripts
        ? normalizeBoolStateMap(item.globalScriptStates, 300, 120)
        : {};
      const updatedAt = Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : 0;
      sceneSnapshots.push({
        id,
        name,
        presetName,
        promptStates,
        presetRegexStates,
        includeGlobalWorlds,
        globalBooks,
        includeGlobalRegex,
        globalRegexStates,
        includeGlobalScripts,
        globalScriptStates,
        updatedAt,
      });
      if (sceneSnapshots.length >= 30) break;
    }
  }

  return {
    defaultPreset,
    charBindings,
    chatBindings,
    archivedPresets,
    importedAt,
    reasoningBindings,
    showEntryTokens: Boolean(src.showEntryTokens),
    sceneSnapshots,
  };
}

/**
 * 归一化单份 Aa 排版与背景快照（用于主配置 `vibe` 及角色卡专属美化绑定快照）。
 */
export function normalizeVibeSnapshot(rawVibe = {}, { omitLargeDataUrl = false } = {}) {
  const rv = rawVibe && typeof rawVibe === 'object' && !Array.isArray(rawVibe) ? rawVibe : {};
  const backdropBlur = clampInt(rv.backdropBlur, 0, 48, DEFAULT_SETTINGS.vibe.backdropBlur);
  const backdropDim = clampInt(rv.backdropDim, 0, 88, DEFAULT_SETTINGS.vibe.backdropDim);

  const derivedBrightness =
    rv.backdropBrightness !== undefined
      ? clampInt(rv.backdropBrightness, 8, 100, DEFAULT_SETTINGS.vibe.backdropBrightness)
      : rv.backdropDim !== undefined
        ? clampInt(100 - backdropDim, 8, 100, DEFAULT_SETTINGS.vibe.backdropBrightness)
        : DEFAULT_SETTINGS.vibe.backdropBrightness;

  const derivedClarity =
    rv.backdropClarity !== undefined
      ? clampInt(rv.backdropClarity, 0, 100, DEFAULT_SETTINGS.vibe.backdropClarity)
      : rv.backdropBlur !== undefined
        ? clampInt(Math.round(100 - backdropBlur * 2.1), 0, 100, DEFAULT_SETTINGS.vibe.backdropClarity)
        : DEFAULT_SETTINGS.vibe.backdropClarity;

  const derivedThemeBrightness = clampInt(
    rv.themeBackdropBrightness,
    15,
    200,
    DEFAULT_SETTINGS.vibe.themeBackdropBrightness,
  );
  const derivedThemeClarity = clampInt(
    rv.themeBackdropClarity,
    0,
    100,
    DEFAULT_SETTINGS.vibe.themeBackdropClarity,
  );

  const fontScale = clampInt(rv.fontScale, 85, 140, DEFAULT_SETTINGS.vibe.fontScale);
  const derivedFontSizePx =
    rv.fontSizePx !== undefined
      ? rv.fontSizePx === 0
        ? 0
        : clampInt(rv.fontSizePx, 13, 26, 0)
      : fontScale !== 100
        ? clampInt(Math.round((15 * fontScale) / 100), 13, 26, 15)
        : 0;

  const derivedLineHeight =
    rv.lineHeight !== undefined
      ? rv.lineHeight === 0
        ? 0
        : clampInt(rv.lineHeight, 130, 240, 0)
      : 0;

  const derivedParagraphIndent =
    rv.paragraphIndent === true
      ? 'indent'
      : pickEnum(rv.paragraphIndent, PARAGRAPH_INDENTS, DEFAULT_SETTINGS.vibe.paragraphIndent);

  const rawIndentEm = Number(rv.paragraphIndentEm);
  const derivedParagraphIndentEm = Number.isFinite(rawIndentEm)
    ? Math.min(4, Math.max(1, Math.round(rawIndentEm * 2) / 2))
    : DEFAULT_SETTINGS.vibe.paragraphIndentEm;

  let customBackdropUrl = sanitizeAssetUrl(rv.customBackdropUrl);
  if (omitLargeDataUrl && customBackdropUrl.startsWith('data:') && customBackdropUrl.length > 65536) {
    customBackdropUrl = '';
  }

  return {
    backdropMode: pickEnum(rv.backdropMode, BACKDROP_MODES, DEFAULT_SETTINGS.vibe.backdropMode),
    backdropBrightness: derivedBrightness,
    backdropClarity: derivedClarity,
    themeBackdropBrightness: derivedThemeBrightness,
    themeBackdropClarity: derivedThemeClarity,
    backdropBlur,
    backdropDim,
    customBackdropUrl,
    customBackdropName:
      typeof rv.customBackdropName === 'string'
        ? rv.customBackdropName.trim().slice(0, 120)
        : '',
    fontScale,
    fontSizePx: derivedFontSizePx,
    paddingX: clampInt(rv.paddingX, 0, 64, DEFAULT_SETTINGS.vibe.paddingX),
    desktopPaddingX: clampInt(rv.desktopPaddingX, 0, 120, DEFAULT_SETTINGS.vibe.desktopPaddingX),
    lineHeight: derivedLineHeight,
    paragraphIndent: derivedParagraphIndent,
    paragraphIndentEm: derivedParagraphIndentEm,
    textAlign: pickEnum(rv.textAlign, TEXT_ALIGNS, DEFAULT_SETTINGS.vibe.textAlign),
    hideAvatars: pickBool(rv.hideAvatars, DEFAULT_SETTINGS.vibe.hideAvatars),
    bookPageFlow: pickBool(rv.bookPageFlow, DEFAULT_SETTINGS.vibe.bookPageFlow),
    fullWidth: pickBool(rv.fullWidth, DEFAULT_SETTINGS.vibe.fullWidth),
    fontChoice: pickEnum(rv.fontChoice, FONT_CHOICES, DEFAULT_SETTINGS.vibe.fontChoice),
    fontFollowStatusBar: pickBool(
      rv.fontFollowStatusBar,
      DEFAULT_SETTINGS.vibe.fontFollowStatusBar,
    ),
    customFontUrl: sanitizeCustomFontRef(rv.customFontUrl),
    customFontLocalName:
      typeof rv.customFontLocalName === 'string'
        ? rv.customFontLocalName.trim().slice(0, 120)
        : '',
    globalFontChoice: pickEnum(
      rv.globalFontChoice,
      GLOBAL_FONT_CHOICES,
      DEFAULT_SETTINGS.vibe.globalFontChoice,
    ),
    globalCustomFontUrl: sanitizeCustomFontRef(rv.globalCustomFontUrl),
    globalCustomFontLocalName:
      typeof rv.globalCustomFontLocalName === 'string'
        ? rv.globalCustomFontLocalName.trim().slice(0, 120)
        : '',
    quoteFontChoice: pickEnum(
      rv.quoteFontChoice,
      FONT_CHOICES,
      DEFAULT_SETTINGS.vibe.quoteFontChoice,
    ),
    quoteCustomFontUrl: sanitizeCustomFontRef(rv.quoteCustomFontUrl),
    quoteCustomFontLocalName:
      typeof rv.quoteCustomFontLocalName === 'string'
        ? rv.quoteCustomFontLocalName.trim().slice(0, 120)
        : '',
    bodyColor: sanitizeHexColor(rv.bodyColor),
    quoteColor: sanitizeHexColor(rv.quoteColor),
    quoteStyle: pickEnum(rv.quoteStyle, TEXT_DECO_STYLES, DEFAULT_SETTINGS.vibe.quoteStyle),
    quoteMarkColor: sanitizeHexColor(rv.quoteMarkColor),
    quoteBold: pickBool(rv.quoteBold, DEFAULT_SETTINGS.vibe.quoteBold),
    quoteGlow: pickBool(rv.quoteGlow, DEFAULT_SETTINGS.vibe.quoteGlow),
    quoteGlowColor: sanitizeHexColor(rv.quoteGlowColor),
    emColor: sanitizeHexColor(rv.emColor),
    emStyle: pickEnum(rv.emStyle, TEXT_DECO_STYLES, DEFAULT_SETTINGS.vibe.emStyle),
    emMarkColor: sanitizeHexColor(rv.emMarkColor),
    emItalic: pickEnum(rv.emItalic, EM_ITALIC_MODES, DEFAULT_SETTINGS.vibe.emItalic),
  };
}

export const TEXT_RECIPE_TONES = Object.freeze(['dark', 'light']);

/**
 * 归一化「文字样式 -> 经典搭配」用户自定义深底/浅底配色方案列表（最多保留 40 套）。
 */
export function normalizeCustomTextRecipes(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seenIds = new Set();
  const out = [];
  for (let i = 0; i < rawList.length && out.length < 40; i += 1) {
    const item = rawList[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const label = typeof item.label === 'string' ? item.label.trim().slice(0, 24) : '';
    if (!label) continue;
    const rawId = typeof item.id === 'string' ? item.id.trim() : '';
    const id = /^[a-z0-9_-]{1,64}$/i.test(rawId) ? rawId : `usr_recipe_${i + 1}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    out.push({
      id,
      tone: pickEnum(item.tone, TEXT_RECIPE_TONES, 'dark'),
      label,
      bodyColor: sanitizeHexColor(item.bodyColor),
      quoteColor: sanitizeHexColor(item.quoteColor),
      quoteStyle: pickEnum(item.quoteStyle, TEXT_DECO_STYLES, 'none'),
      quoteMarkColor: sanitizeHexColor(item.quoteMarkColor),
      quoteBold: pickBool(item.quoteBold, false),
      quoteGlow: pickBool(item.quoteGlow, false),
      quoteGlowColor: sanitizeHexColor(item.quoteGlowColor),
      emColor: sanitizeHexColor(item.emColor),
      emStyle: pickEnum(item.emStyle, TEXT_DECO_STYLES, 'none'),
      emMarkColor: sanitizeHexColor(item.emMarkColor),
      emItalic: pickEnum(item.emItalic, EM_ITALIC_MODES, 'default'),
    });
  }
  return out;
}

export const WORLD_ENTRY_SORT_MODES = Object.freeze([
  'default',
  'priority',
  'uid_asc',
  'uid_desc',
  'order_asc',
  'order_desc',
  'title_asc',
  'enabled_first',
  'position',
]);
export const WORLD_ENTRY_PAGE_SIZES = Object.freeze([0, 25, 50, 100]);
export const REPLY_SOUND_TONES = Object.freeze([
  'chime',
  'bell',
  'crystal',
  'ping',
  'musicbox',
  'melody',
  'custom',
]);
export const REPLY_SOUND_REPEATS = Object.freeze([1, 2, 3]);
const REPLY_SOUND_CUSTOM_SOURCES = Object.freeze(['none', 'local', 'url']);

export const CHAR_LIBRARY_SORT_MODES = Object.freeze([
  'recent',
  'chat_size_desc',
  'chat_size_asc',
  'added_desc',
  'added_asc',
  'name_asc',
  'fav_first',
]);

export const CHAR_LIBRARY_VIEW_MODES = Object.freeze(['grid', 'list']);

/**
 * 归一化「内置角色卡库」视图与排序偏好。
 */
export function normalizeCharLibrary(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    sortMode: pickEnum(
      src.sortMode,
      CHAR_LIBRARY_SORT_MODES,
      DEFAULT_SETTINGS.charLibrary.sortMode,
    ),
    viewMode: pickEnum(
      src.viewMode,
      CHAR_LIBRARY_VIEW_MODES,
      DEFAULT_SETTINGS.charLibrary.viewMode,
    ),
  };
}

const ENTRY_LIBRARY_KINDS = Object.freeze(['preset', 'world']);
const ENTRY_LIBRARY_ROLES = Object.freeze(['system', 'user', 'assistant']);

/**
 * 归一化单条「条目库」收藏项（支持预设条目与世界书条目双向保存与混缝元数据）。
 */
export function normalizeEntryLibraryItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim().slice(0, 80);
  const title = String(raw.title || '').trim().slice(0, 160);
  const content = typeof raw.content === 'string' ? raw.content.slice(0, 120000) : '';
  if (!id || (!title && !content.trim())) return null;
  const kind = pickEnum(raw.kind, ENTRY_LIBRARY_KINDS, 'preset');
  const sourceName = String(raw.sourceName || '').trim().slice(0, 160);
  const savedAtNum = Number(raw.savedAt);
  const savedAt = Number.isFinite(savedAtNum) && savedAtNum > 0 ? Math.round(savedAtNum) : 0;

  const rawPreset = raw.presetMeta && typeof raw.presetMeta === 'object' ? raw.presetMeta : {};
  const presetMeta = {
    role: pickEnum(rawPreset.role, ENTRY_LIBRARY_ROLES, 'system'),
    injectionPosition: Number(rawPreset.injectionPosition ?? rawPreset.injection_position) === 1 ? 1 : 0,
    injectionDepth: clampInt(rawPreset.injectionDepth ?? rawPreset.injection_depth, 0, 999, 4),
    injectionOrder: clampInt(rawPreset.injectionOrder ?? rawPreset.injection_order, -999, 9999, 100),
  };

  const rawWorld = raw.worldMeta && typeof raw.worldMeta === 'object' ? raw.worldMeta : {};
  const worldMeta = {
    constant: rawWorld.constant !== undefined ? Boolean(rawWorld.constant) : true,
    selective: rawWorld.selective !== undefined ? Boolean(rawWorld.selective) : true,
    keys: cleanStringList(rawWorld.keys ?? rawWorld.key, 60, 120),
    secondaryKeys: cleanStringList(rawWorld.secondaryKeys ?? rawWorld.keysecondary, 40, 120),
    position: clampInt(rawWorld.position, 0, 7, 1),
    depth: clampInt(rawWorld.depth, 0, 999, 4),
    order: clampInt(rawWorld.order, -9999, 99999, 100),
    role: clampInt(rawWorld.role, 0, 2, 0),
    probability: clampInt(rawWorld.probability, 0, 100, 100),
    excludeRecursion: Boolean(rawWorld.excludeRecursion),
    preventRecursion: Boolean(rawWorld.preventRecursion),
  };

  return {
    id,
    kind,
    title: title || '未命名条目',
    content,
    sourceName,
    savedAt,
    presetMeta,
    worldMeta,
  };
}

/**
 * 归一化跨面板共享的「条目库」收藏列表（上限 300 条）。
 */
export function normalizeEntryLibrary(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const items = [];
  const seen = new Set();
  if (Array.isArray(src.items)) {
    for (const rawItem of src.items) {
      const normalized = normalizeEntryLibraryItem(rawItem);
      if (!normalized || seen.has(normalized.id)) continue;
      seen.add(normalized.id);
      items.push(normalized);
      if (items.length >= 300) break;
    }
  }
  return { items };
}

const VALID_BUILTIN_GAME_IDS = Object.freeze(['2048', 'flappy', 'sheep', 'gomoku']);

/**
 * 归一化「候场小游戏」内置显隐与自定义 DIY 小游戏元数据列表（HTML 正文存于 IndexedDB，绝不膨胀 settings.json）。
 */
export function normalizeGamesConfig(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const hiddenBuiltins = Array.isArray(src.hiddenBuiltins)
    ? [
        ...new Set(
          src.hiddenBuiltins
            .map(id => String(id || '').trim())
            .filter(id => VALID_BUILTIN_GAME_IDS.includes(id)),
        ),
      ]
    : [];
  const customGames = [];
  const seenIds = new Set();
  if (Array.isArray(src.customGames)) {
    for (const item of src.customGames) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim().slice(0, 64);
      const name = String(item.name || '').trim().slice(0, 32);
      if (!id || !name || seenIds.has(id)) continue;
      seenIds.add(id);
      const createdAt = Number(item.createdAt);
      const rawKind = String(item.kind || '').trim().toLowerCase();
      const rawUrl = String(item.url || '').trim().slice(0, 600);
      let safeUrl = '';
      if (rawUrl) {
        try {
          const parsed = new URL(rawUrl);
          if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            safeUrl = parsed.href.slice(0, 600);
          }
        } catch {
          safeUrl = '';
        }
      }
      const kind = rawKind === 'url' && safeUrl ? 'url' : 'html';
      const rawServerPath = String(item.serverPath || '').trim().slice(0, 180);
      const serverPath =
        kind === 'html' && /^\/?user\/files\/[a-zA-Z0-9_\-.]+$/.test(rawServerPath)
          ? rawServerPath.startsWith('/')
            ? rawServerPath
            : `/${rawServerPath}`
          : '';
      const entry = {
        id,
        name,
        createdAt: Number.isFinite(createdAt) && createdAt > 0 ? Math.round(createdAt) : 0,
      };
      if (kind === 'url') {
        entry.kind = 'url';
        entry.url = safeUrl;
      } else if (serverPath) {
        entry.serverPath = serverPath;
      }
      customGames.push(entry);
      if (customGames.length >= 30) break;
    }
  }
  return {
    hiddenBuiltins,
    customGames,
  };
}

const CHAT_ARCHIVE_SORT_MODES = Object.freeze(['recent', 'messages', 'name']);

/**
 * 归一化「存档管理」置顶清单、备注名/剧情标签元数据与排序偏好。
 */
export function normalizeChatArchive(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const pins = cleanStringList(src.pins, 300, 320);
  const meta = {};
  if (src.meta && typeof src.meta === 'object' && !Array.isArray(src.meta)) {
    let count = 0;
    for (const [rawKey, rawVal] of Object.entries(src.meta)) {
      const key = String(rawKey || '').trim().slice(0, 320);
      if (!key || !rawVal || typeof rawVal !== 'object') continue;
      const alias = typeof rawVal.alias === 'string' ? rawVal.alias.trim().slice(0, 80) : '';
      const note = typeof rawVal.note === 'string' ? rawVal.note.trim().slice(0, 300) : '';
      const tag = typeof rawVal.tag === 'string' ? rawVal.tag.trim().slice(0, 24) : '';
      if (!alias && !note && !tag) continue;
      meta[key] = { alias, note, tag };
      count += 1;
      if (count >= 400) break;
    }
  }
  return {
    pins,
    meta,
    sortMode: pickEnum(src.sortMode, CHAT_ARCHIVE_SORT_MODES, DEFAULT_SETTINGS.chatArchive.sortMode),
  };
}

const MUSIC_LOOP_MODES = Object.freeze(['list', 'one', 'shuffle']);

/**
 * 归一化「背景音乐与白噪音」音量、循环模式、歌单元数据（本地音频本体存 IndexedDB）与角色 BGM 绑定。
 */
export function normalizeMusicStudio(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const rawVol = Number(src.volume);
  const volume = Number.isFinite(rawVol)
    ? Math.max(0, Math.min(1, Math.round(rawVol * 100) / 100))
    : DEFAULT_SETTINGS.musicStudio.volume;
  const tracks = [];
  const seenIds = new Set();
  if (Array.isArray(src.tracks)) {
    for (const item of src.tracks) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim().slice(0, 64);
      const name = String(item.name || '').trim().slice(0, 60);
      const source = item.source === 'local' ? 'local' : item.source === 'url' ? 'url' : '';
      const url = source === 'url' && typeof item.url === 'string' ? item.url.trim().slice(0, 1200) : '';
      if (!id || !name || !source || (source === 'url' && !url) || seenIds.has(id)) continue;
      seenIds.add(id);
      const createdAt = Number(item.createdAt);
      tracks.push({
        id,
        name,
        source,
        url,
        createdAt: Number.isFinite(createdAt) && createdAt > 0 ? Math.round(createdAt) : 0,
      });
      if (tracks.length >= 60) break;
    }
  }
  const charBindings = {};
  if (src.charBindings && typeof src.charBindings === 'object' && !Array.isArray(src.charBindings)) {
    let count = 0;
    for (const [k, v] of Object.entries(src.charBindings)) {
      const entityKey = String(k || '').trim().slice(0, 240);
      const trackId = String(v || '').trim().slice(0, 80);
      if (!entityKey || !trackId) continue;
      charBindings[entityKey] = trackId;
      count += 1;
      if (count >= 240) break;
    }
  }
  const activeTrackId =
    typeof src.activeTrackId === 'string' && src.activeTrackId.trim()
      ? src.activeTrackId.trim().slice(0, 80)
      : DEFAULT_SETTINGS.musicStudio.activeTrackId;
  return {
    volume,
    loopMode: pickEnum(src.loopMode, MUSIC_LOOP_MODES, DEFAULT_SETTINGS.musicStudio.loopMode),
    autoPlayBound: pickBool(src.autoPlayBound, DEFAULT_SETTINGS.musicStudio.autoPlayBound),
    activeTrackId,
    tracks,
    charBindings,
  };
}

/**
 * 归一化「世界书收藏、书本分组与条目排序」工作台配置。
 */
export function normalizeWorldStudio(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const favoriteBooks = cleanStringList(src.favoriteBooks, 200, 200);
  const entrySortMode = pickEnum(
    src.entrySortMode,
    WORLD_ENTRY_SORT_MODES,
    DEFAULT_SETTINGS.worldStudio.entrySortMode,
  );
  const bookGroups = [];
  const seenGroupIds = new Set();
  if (Array.isArray(src.bookGroups)) {
    for (const grp of src.bookGroups) {
      if (!grp || typeof grp !== 'object') continue;
      const id = String(grp.id || '').trim().slice(0, 64);
      const name = String(grp.name || '').trim().slice(0, 32);
      if (!id || !name || seenGroupIds.has(id)) continue;
      seenGroupIds.add(id);
      bookGroups.push({
        id,
        name,
        books: cleanStringList(grp.books, 200, 200),
      });
      if (bookGroups.length >= 60) break;
    }
  }
  const chatBindings = {};
  if (src.chatBindings && typeof src.chatBindings === 'object' && !Array.isArray(src.chatBindings)) {
    let count = 0;
    for (const [rawKey, rawBooks] of Object.entries(src.chatBindings)) {
      if (count >= 600) break;
      const key = typeof rawKey === 'string' ? rawKey.trim().slice(0, 360) : '';
      if (!/^(?:char|group):.+::.+/.test(key)) continue;
      const books = cleanStringList(rawBooks, 24, 200);
      if (books.length === 0) continue;
      chatBindings[key] = books;
      count += 1;
    }
  }
  const managedGlobalBooks = cleanStringList(src.managedGlobalBooks, 60, 200);
  const toggleSnapshots = [];
  const seenSnapIds = new Set();
  if (Array.isArray(src.toggleSnapshots)) {
    for (const item of src.toggleSnapshots) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || '').trim().slice(0, 64);
      const name = String(item.name || '').trim().slice(0, 48);
      if (!id || !name || seenSnapIds.has(id)) continue;
      seenSnapIds.add(id);
      const bookName = String(item.bookName || '').trim().slice(0, 200);
      const entryStates = {};
      if (item.entryStates && typeof item.entryStates === 'object' && !Array.isArray(item.entryStates)) {
        let count = 0;
        for (const [uidKey, val] of Object.entries(item.entryStates)) {
          const cleanUid = String(uidKey || '').trim().slice(0, 64);
          if (!cleanUid) continue;
          entryStates[cleanUid] = Boolean(val);
          count += 1;
          if (count >= 500) break;
        }
      }
      const globalBooks = cleanStringList(item.globalBooks, 200, 200);
      const updatedAt = Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : 0;
      toggleSnapshots.push({
        id,
        name,
        bookName,
        entryStates,
        globalBooks,
        updatedAt,
      });
      if (toggleSnapshots.length >= 30) break;
    }
  }

  const rawPageSize = Number(src.entryPageSize);
  const entryPageSize = WORLD_ENTRY_PAGE_SIZES.includes(rawPageSize)
    ? rawPageSize
    : DEFAULT_SETTINGS.worldStudio.entryPageSize;

  return {
    favoriteBooks,
    entrySortMode,
    entryPageSize,
    bookGroups,
    chatBindings,
    managedGlobalBooks,
    toggleSnapshots,
    showEntryTokens: Boolean(src.showEntryTokens),
    keepBookPickerOpen: Boolean(src.keepBookPickerOpen),
  };
}

/**
 * 归一化「切卡绑定美化」工作台配置（酒馆界面美化主题 + 伴侣 Aa 排版快照二合一，支持切回未绑卡自动还原全局默认）。
 */
export function normalizeAppearanceStudio(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const defaultTheme =
    typeof src.defaultTheme === 'string' ? src.defaultTheme.trim().slice(0, 160) : '';
  const defaultBackground =
    typeof src.defaultBackground === 'string' ? src.defaultBackground.trim().slice(0, 240) : '';
  const defaultVibe =
    src.defaultVibe && typeof src.defaultVibe === 'object' && !Array.isArray(src.defaultVibe)
      ? normalizeVibeSnapshot(src.defaultVibe, { omitLargeDataUrl: true })
      : null;
  const activeBoundKey =
    typeof src.activeBoundKey === 'string' ? src.activeBoundKey.trim().slice(0, 240) : '';

  const charBindings = {};
  if (src.charBindings && typeof src.charBindings === 'object' && !Array.isArray(src.charBindings)) {
    let count = 0;
    for (const [rawKey, rawVal] of Object.entries(src.charBindings)) {
      if (count >= 240) break;
      const key = String(rawKey || '').trim().slice(0, 240);
      if (!key || !rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
      const theme = typeof rawVal.theme === 'string' ? rawVal.theme.trim().slice(0, 160) : '';
      const vibe =
        rawVal.vibe && typeof rawVal.vibe === 'object' && !Array.isArray(rawVal.vibe)
          ? normalizeVibeSnapshot(rawVal.vibe, { omitLargeDataUrl: true })
          : null;
      if (!theme && !vibe) continue;
      charBindings[key] = { theme, vibe };
      count += 1;
    }
  }

  const themeGroups = [];
  if (Array.isArray(src.themeGroups)) {
    const seenGroupIds = new Set();
    for (let i = 0; i < src.themeGroups.length && themeGroups.length < MAX_THEME_GROUPS; i += 1) {
      const rawGroup = src.themeGroups[i];
      if (!rawGroup || typeof rawGroup !== 'object' || Array.isArray(rawGroup)) continue;
      const name = typeof rawGroup.name === 'string' ? rawGroup.name.trim().slice(0, 60) : '';
      if (!name) continue;
      let id = typeof rawGroup.id === 'string' ? rawGroup.id.trim().slice(0, 64) : '';
      if (!id) id = `tg_${i + 1}`;
      if (seenGroupIds.has(id)) {
        let suffix = 2;
        while (seenGroupIds.has(`${id}_${suffix}`)) suffix += 1;
        id = `${id}_${suffix}`;
      }
      seenGroupIds.add(id);
      themeGroups.push({
        id,
        name,
        themes: cleanStringList(rawGroup.themes, MAX_THEMES_PER_GROUP, 160),
      });
    }
  }

  const favoriteThemes = cleanStringList(src.favoriteThemes, 120, 160);

  const themeCompanions = {};
  if (src.themeCompanions && typeof src.themeCompanions === 'object' && !Array.isArray(src.themeCompanions)) {
    let compCount = 0;
    for (const [rawTheme, rawEntry] of Object.entries(src.themeCompanions)) {
      if (compCount >= 240) break;
      const themeName = String(rawTheme || '').trim().slice(0, 160);
      if (!themeName || !rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue;
      const scripts = cleanStringList(rawEntry.scripts, 48, 160);
      const regexIds = cleanStringList(rawEntry.regexIds, 48, 160);
      const background =
        typeof rawEntry.background === 'string' ? rawEntry.background.trim().slice(0, 240) : '';
      if (scripts.length === 0 && regexIds.length === 0 && !background) continue;
      themeCompanions[themeName] = { scripts, regexIds, background };
      compCount += 1;
    }
  }

  const themeIllustrationBackups = {};
  if (
    src.themeIllustrationBackups &&
    typeof src.themeIllustrationBackups === 'object' &&
    !Array.isArray(src.themeIllustrationBackups)
  ) {
    let themeCount = 0;
    for (const [rawTheme, rawMap] of Object.entries(src.themeIllustrationBackups)) {
      if (themeCount >= 30) break;
      const themeName = typeof rawTheme === 'string' ? rawTheme.trim().slice(0, 160) : '';
      if (!themeName || !rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) continue;
      const cleanedSlots = {};
      let slotCount = 0;
      for (const [rawSlot, rawOrig] of Object.entries(rawMap)) {
        if (slotCount >= 48) break;
        const slotKey = typeof rawSlot === 'string' ? rawSlot.trim().slice(0, 180) : '';
        const origUrl = typeof rawOrig === 'string' ? rawOrig.trim() : '';
        if (!slotKey || !origUrl || origUrl.length > 600) continue;
        cleanedSlots[slotKey] = origUrl;
        slotCount += 1;
      }
      if (slotCount > 0) {
        themeIllustrationBackups[themeName] = cleanedSlots;
        themeCount += 1;
      }
    }
  }

  const companionAutoSync = pickBool(src.companionAutoSync, true);
  const hideMoonNoteFeatured = pickBool(src.hideMoonNoteFeatured, false);
  const colorSchemeLock =
    src.colorSchemeLock === 'light' || src.colorSchemeLock === 'dark' ? src.colorSchemeLock : 'auto';
  const dayNightAuto = normalizeDayNightAuto(src.dayNightAuto);

  return {
    defaultTheme,
    defaultBackground,
    defaultVibe,
    activeBoundKey,
    charBindings,
    themeGroups,
    favoriteThemes,
    themeCompanions,
    themeIllustrationBackups,
    companionAutoSync,
    hideMoonNoteFeatured,
    colorSchemeLock,
    dayNightAuto,
  };
}

export const DAY_NIGHT_AUTO_MODES = Object.freeze(['off', 'system', 'schedule']);

function normalizeDayNightProfile(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const theme = typeof raw.theme === 'string' ? raw.theme.trim().slice(0, 160) : '';
  const vibe =
    raw.vibe && typeof raw.vibe === 'object' && !Array.isArray(raw.vibe)
      ? normalizeVibeSnapshot(raw.vibe, { omitLargeDataUrl: true })
      : null;
  const colorSchemeLock =
    raw.colorSchemeLock === 'light' || raw.colorSchemeLock === 'dark' ? raw.colorSchemeLock : 'auto';
  if (!theme && !vibe) return null;
  return { theme, vibe, colorSchemeLock };
}

/**
 * 归一化「日夜自动切换」配置（支持跟随系统深浅或按小时定时，自动成套切换酒馆美化主题与 Aa 排版配色）。
 */
export function normalizeDayNightAuto(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    mode: pickEnum(src.mode, DAY_NIGHT_AUTO_MODES, 'off'),
    dayStartHour: clampInt(src.dayStartHour, 0, 23, 7),
    nightStartHour: clampInt(src.nightStartHour, 0, 23, 19),
    dayProfile: normalizeDayNightProfile(src.dayProfile),
    nightProfile: normalizeDayNightProfile(src.nightProfile),
  };
}

const VALID_REGEX_SECTION_KEYS = Object.freeze(['presets', 'global', 'preset', 'scoped']);

function normalizeRegexGroups(rawGroups) {
  if (!Array.isArray(rawGroups)) return [];
  const out = [];
  const seenIds = new Set();
  const seenNames = new Set();
  for (let i = 0; i < rawGroups.length && out.length < 40; i += 1) {
    const item = rawGroups[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const name = String(item.name || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 24);
    if (!name) continue;
    const lower = name.toLowerCase();
    if (seenNames.has(lower)) continue;
    let id = String(item.id || '').trim().slice(0, 64);
    if (!id || seenIds.has(id)) {
      let idx = i + 1;
      id = `rxg_${idx}`;
      while (seenIds.has(id)) {
        idx += 1;
        id = `rxg_${idx}`;
      }
    }
    seenIds.add(id);
    seenNames.add(lower);
    out.push({
      id,
      name,
      members: cleanStringList(item.members, 500, 160),
    });
  }
  return out;
}

/**
 * 归一化「限制发给 AI 的上下文楼层」全局默认与单对话独立覆盖配置。
 */
export function normalizeContextFloorLimit(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const enabled = pickBool(src.enabled, DEFAULT_SETTINGS.contextFloorLimit.enabled);
  const keepLast = clampInt(src.keepLast, 1, 500, DEFAULT_SETTINGS.contextFloorLimit.keepLast);
  const keepFirstFloor = pickBool(
    src.keepFirstFloor,
    DEFAULT_SETTINGS.contextFloorLimit.keepFirstFloor,
  );
  const autoEnforce = pickBool(src.autoEnforce, DEFAULT_SETTINGS.contextFloorLimit.autoEnforce);
  const chatOverrides = {};
  if (src.chatOverrides && typeof src.chatOverrides === 'object' && !Array.isArray(src.chatOverrides)) {
    let count = 0;
    for (const [rawKey, rawVal] of Object.entries(src.chatOverrides)) {
      if (count >= 300) break;
      const key = String(rawKey || '').trim().slice(0, 320);
      if (!key || !rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
      chatOverrides[key] = {
        enabled: pickBool(rawVal.enabled, false),
        keepLast: clampInt(rawVal.keepLast, 1, 500, keepLast),
        keepFirstFloor: pickBool(rawVal.keepFirstFloor, keepFirstFloor),
      };
      count += 1;
    }
  }
  return {
    enabled,
    keepLast,
    keepFirstFloor,
    autoEnforce,
    chatOverrides,
  };
}

function sanitizeReplySoundUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 1000);
  if (!trimmed) return '';
  if (/^(?:https?:\/\/|\/(?!\/))/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function normalizeReplySound(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const rawVol = Math.round(Number(src.volume));
  const volume = Number.isFinite(rawVol)
    ? Math.min(200, Math.max(20, rawVol))
    : DEFAULT_SETTINGS.replySound.volume;
  const rawRepeat = Math.round(Number(src.repeat));
  const repeat = REPLY_SOUND_REPEATS.includes(rawRepeat)
    ? rawRepeat
    : DEFAULT_SETTINGS.replySound.repeat;
  const customSource = pickEnum(
    src.customSource,
    REPLY_SOUND_CUSTOM_SOURCES,
    DEFAULT_SETTINGS.replySound.customSource,
  );
  const customName =
    typeof src.customName === 'string' ? src.customName.trim().slice(0, 80) : '';
  const customUrl = sanitizeReplySoundUrl(src.customUrl);
  const resolvedCustomSource =
    customSource === 'url' && !customUrl ? 'none' : customSource;
  return {
    enabled: pickBool(src.enabled, DEFAULT_SETTINGS.replySound.enabled),
    tone: pickEnum(src.tone, REPLY_SOUND_TONES, DEFAULT_SETTINGS.replySound.tone),
    repeat,
    volume,
    onlyWhenHidden: pickBool(src.onlyWhenHidden, DEFAULT_SETTINGS.replySound.onlyWhenHidden),
    customSource: resolvedCustomSource,
    customName,
    customUrl,
  };
}

export function normalizeSettings(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const rawModules = src.modules && typeof src.modules === 'object' ? src.modules : {};
  const rawTurboConfig = src.turboConfig && typeof src.turboConfig === 'object' ? src.turboConfig : {};
  const rawUiTheme = src.uiTheme && typeof src.uiTheme === 'object' ? src.uiTheme : {};
  const rawVibe = src.vibe && typeof src.vibe === 'object' ? src.vibe : {};
  const rawTidy = src.tidy && typeof src.tidy === 'object' ? src.tidy : {};
  const rawStudio = src.apiStudio && typeof src.apiStudio === 'object' ? src.apiStudio : {};
  const rawAux = src.auxApi && typeof src.auxApi === 'object' ? src.auxApi : {};
  const rawPresetStudio = src.presetStudio && typeof src.presetStudio === 'object' ? src.presetStudio : {};
  const rawAppearanceStudio =
    src.appearanceStudio && typeof src.appearanceStudio === 'object' ? src.appearanceStudio : {};
  const rawSuiteSync = src.suiteSync && typeof src.suiteSync === 'object' ? src.suiteSync : {};

  const foldedOptions = cleanStringList(rawTidy.foldedOptions, 80, 120);
  const pinnedOptions = cleanStringList(rawTidy.pinnedOptions, 80, 120);
  const hiddenWandEntries = cleanStringList(rawTidy.hiddenWandEntries, 80, 120);
  const pinnedExtensions = cleanStringList(rawTidy.pinnedExtensions, 80, 120);
  const foldedExtensions = cleanStringList(rawTidy.foldedExtensions, 120, 120);
  const regexFoldedSections = Array.isArray(rawTidy.regexFoldedSections)
    ? [
        ...new Set(
          rawTidy.regexFoldedSections
            .filter(k => typeof k === 'string' && VALID_REGEX_SECTION_KEYS.includes(k.trim()))
            .map(k => k.trim()),
        ),
      ]
    : [];
  const regexGroups = normalizeRegexGroups(rawTidy.regexGroups);

  const normalizedVibe = normalizeVibeSnapshot(rawVibe);

  // 归一化 API 站子卡片列表（确保 ID 唯一、最多保留 50 张）
  const stations = [];
  const usedIds = new Set();
  if (Array.isArray(rawStudio.stations)) {
    for (let i = 0; i < rawStudio.stations.length && stations.length < 50; i += 1) {
      const st = normalizeApiStation(rawStudio.stations[i], i);
      let uniqueId = st.id;
      let suffix = 2;
      while (usedIds.has(uniqueId)) {
        uniqueId = `${st.id}_${suffix}`;
        suffix += 1;
      }
      usedIds.add(uniqueId);
      stations.push(uniqueId === st.id ? st : { ...st, id: uniqueId });
    }
  }

  const requestedActiveId = typeof rawStudio.activeStationId === 'string' ? rawStudio.activeStationId.trim() : '';
  const activeStationId =
    stations.length === 0
      ? ''
      : stations.some(st => st.id === requestedActiveId)
        ? requestedActiveId
        : stations[0].id;

  const requestedDefaultId =
    typeof rawStudio.defaultStationId === 'string' ? rawStudio.defaultStationId.trim() : '';
  const defaultStationId = stations.some(st => st.id === requestedDefaultId) ? requestedDefaultId : '';

  // 伴侣助手副 API 归一化（兼容旧版 enabled 布尔开关与新版 mode 枚举）
  let auxMode = 'follow_main';
  if (AUX_API_MODES.includes(rawAux.mode)) {
    auxMode = rawAux.mode;
  } else if (rawAux.enabled === true) {
    auxMode = 'station';
  }
  const rawAuxStationId = typeof rawAux.stationId === 'string' ? rawAux.stationId.trim().slice(0, 80) : '';

  const fallbackCharWorld = pickBool(rawModules.charWorld, DEFAULT_SETTINGS.modules.charWorld);
  const resolvedCharCard = pickBool(rawModules.charCard, fallbackCharWorld);
  const resolvedWorldBook = pickBool(rawModules.worldBook, fallbackCharWorld);

  const rawSyncAt = Number(rawSuiteSync.lastCheckedAt);
  const normalizedSyncAt =
    Number.isFinite(rawSyncAt) && rawSyncAt >= 0 ? Math.round(rawSyncAt) : 0;

  const nativeTopbarHiddenIcons = Array.isArray(src.nativeTopbarHiddenIcons)
    ? [
        ...new Set(
          src.nativeTopbarHiddenIcons
            .filter(id => typeof id === 'string' && NATIVE_TOPBAR_DRAWER_ID_SET.has(id.trim()))
            .map(id => id.trim()),
        ),
      ]
    : [];

  const nativeTopbarExtraIcons = Array.isArray(src.nativeTopbarExtraIcons)
    ? [
        ...new Set(
          src.nativeTopbarExtraIcons
            .filter(id => typeof id === 'string' && NATIVE_TOPBAR_OPTIONAL_ID_SET.has(id.trim()))
            .map(id => id.trim()),
        ),
      ]
    : [];

  const rpTopbarRightIcons = Array.isArray(src.rpTopbarRightIcons)
    ? [
        ...new Set(
          src.rpTopbarRightIcons
            .filter(id => typeof id === 'string' && RP_TOPBAR_ICON_ID_SET.has(id.trim()))
            .map(id => id.trim()),
        ),
      ]
    : [...DEFAULT_RP_TOPBAR_RIGHT_ICONS];

  const floatTuckedSelectors = {};
  if (
    src.floatTuckedSelectors &&
    typeof src.floatTuckedSelectors === 'object' &&
    !Array.isArray(src.floatTuckedSelectors)
  ) {
    // 全局跨角色卡记忆：自动合并旧版按角色/群聊分存的记录至 __global__，换卡无需重收，放出时彻底清理
    const mergedGlobalKeys = [];
    const seenTucked = new Set();
    const collectKeys = rawKeys => {
      for (const k of cleanStringList(rawKeys, 64, 220)) {
        if (seenTucked.has(k)) continue;
        seenTucked.add(k);
        mergedGlobalKeys.push(k);
        if (mergedGlobalKeys.length >= 64) break;
      }
    };
    if (Array.isArray(src.floatTuckedSelectors.__global__)) {
      collectKeys(src.floatTuckedSelectors.__global__);
    }
    let scopeCount = 0;
    for (const [rawScope, rawKeys] of Object.entries(src.floatTuckedSelectors)) {
      if (scopeCount >= 200 || mergedGlobalKeys.length >= 64) break;
      const scope = typeof rawScope === 'string' ? rawScope.trim().slice(0, 260) : '';
      if (!scope || scope === '__global__' || !/^(?:char|group):.+/.test(scope)) continue;
      collectKeys(rawKeys);
      scopeCount += 1;
    }
    if (mergedGlobalKeys.length > 0) {
      floatTuckedSelectors.__global__ = mergedGlobalKeys;
    }
  }

  const floatPinnedBottomKeys = cleanStringList(src.floatPinnedBottomKeys, 120, 220);
  const floatTuckedBottomKeys = cleanStringList(src.floatTuckedBottomKeys, 120, 220);
  const floatFavoriteKeys = cleanStringList(src.floatFavoriteKeys, 120, 220);

  const floatCustomLabels = {};
  if (
    src.floatCustomLabels &&
    typeof src.floatCustomLabels === 'object' &&
    !Array.isArray(src.floatCustomLabels)
  ) {
    let labelCount = 0;
    for (const [rawKey, rawVal] of Object.entries(src.floatCustomLabels)) {
      if (labelCount >= 120) break;
      const cleanKey = typeof rawKey === 'string' ? rawKey.trim().slice(0, 220) : '';
      const cleanVal =
        typeof rawVal === 'string' ? rawVal.replace(/\s+/g, ' ').trim().slice(0, 28) : '';
      if (!cleanKey || !cleanVal) continue;
      floatCustomLabels[cleanKey] = cleanVal;
      labelCount += 1;
    }
  }

  const uiTheme = {
    mode: pickEnum(rawUiTheme.mode, UI_THEME_MODES, DEFAULT_SETTINGS.uiTheme.mode),
    uiScale: pickEnum(rawUiTheme.uiScale, UI_SCALE_MODES, DEFAULT_SETTINGS.uiTheme.uiScale),
    surfaceColor: sanitizeHexColor(rawUiTheme.surfaceColor) || DEFAULT_SETTINGS.uiTheme.surfaceColor,
    textColor: sanitizeHexColor(rawUiTheme.textColor) || DEFAULT_SETTINGS.uiTheme.textColor,
    accentColor: sanitizeHexColor(rawUiTheme.accentColor) || DEFAULT_SETTINGS.uiTheme.accentColor,
  };

  const desktopDockLayouts = {};
  if (src.desktopDockLayouts && typeof src.desktopDockLayouts === 'object') {
    for (const dockId of DESKTOP_DOCK_IDS) {
      const entry = src.desktopDockLayouts[dockId];
      if (!entry || typeof entry !== 'object') continue;
      const mode = pickEnum(entry.mode, DESKTOP_DOCK_MODES, 'center');
      const pinned = mode !== 'center' && Boolean(entry.pinned);
      const width = clampInt(entry.width, 320, 680, 420);
      const height =
        entry.height !== null && entry.height !== undefined && Number.isFinite(Number(entry.height))
          ? clampInt(entry.height, 240, 3000, 480)
          : null;
      const left =
        entry.left !== null && entry.left !== undefined && Number.isFinite(Number(entry.left))
          ? clampInt(entry.left, 0, 10000, 0)
          : null;
      const top =
        entry.top !== null && entry.top !== undefined && Number.isFinite(Number(entry.top))
          ? clampInt(entry.top, 0, 10000, 0)
          : null;
      if (mode !== 'center' || width !== 420 || height !== null || left !== null || top !== null) {
        desktopDockLayouts[dockId] = { mode, pinned, width, height, left, top };
      }
    }
  }

  const hasSavedObject = Boolean(raw && typeof raw === 'object' && Object.keys(raw).length > 0);
  const welcomeGuideDismissed =
    typeof src.welcomeGuideDismissed === 'boolean'
      ? src.welcomeGuideDismissed
      : hasSavedObject;

  return {
    schemaVersion: STM_SCHEMA_VERSION,
    shellEnabled: pickBool(src.shellEnabled, DEFAULT_SETTINGS.shellEnabled),
    topbarMode:
      src.topbarMode === 'reading'
        ? 'rp'
        : pickEnum(src.topbarMode, TOPBAR_MODES, DEFAULT_SETTINGS.topbarMode),
    welcomeGuideDismissed,
    nativeTopbarHiddenIcons,
    nativeTopbarExtraIcons,
    rpTopbarRightIcons,
    hideHomeComposer: pickBool(src.hideHomeComposer, DEFAULT_SETTINGS.hideHomeComposer),
    chatImageButton: pickBool(src.chatImageButton, DEFAULT_SETTINGS.chatImageButton),
    composerAutoExpand: pickBool(src.composerAutoExpand, DEFAULT_SETTINGS.composerAutoExpand),
    mobileKeyboardGuard: pickBool(src.mobileKeyboardGuard, DEFAULT_SETTINGS.mobileKeyboardGuard),
    lockRootScroll: pickBool(src.lockRootScroll, DEFAULT_SETTINGS.lockRootScroll),
    autoScrollReplyTop: pickBool(src.autoScrollReplyTop, DEFAULT_SETTINGS.autoScrollReplyTop),
    replySound: normalizeReplySound(src.replySound),
    confirmReroll: pickBool(src.confirmReroll, DEFAULT_SETTINGS.confirmReroll),
    keepAliveDuringGeneration: pickBool(
      src.keepAliveDuringGeneration,
      DEFAULT_SETTINGS.keepAliveDuringGeneration,
    ),
    floorActionsBottom: pickBool(src.floorActionsBottom, DEFAULT_SETTINGS.floorActionsBottom),
    floorKeepTopEdit: pickBool(src.floorKeepTopEdit, DEFAULT_SETTINGS.floorKeepTopEdit),
    floatCapsuleEnabled: pickBool(src.floatCapsuleEnabled, DEFAULT_SETTINGS.floatCapsuleEnabled),
    floatCapsuleAbsorbBottom: pickBool(
      src.floatCapsuleAbsorbBottom,
      DEFAULT_SETTINGS.floatCapsuleAbsorbBottom,
    ),
    floatCapsuleBottomMode: pickEnum(
      src.floatCapsuleBottomMode,
      FLOAT_CAPSULE_BOTTOM_MODES,
      DEFAULT_SETTINGS.floatCapsuleBottomMode,
    ),
    floatCapsuleDragTuck: pickBool(
      src.floatCapsuleDragTuck,
      DEFAULT_SETTINGS.floatCapsuleDragTuck,
    ),
    floatCapsuleSide: pickEnum(src.floatCapsuleSide, FLOAT_CAPSULE_SIDES, DEFAULT_SETTINGS.floatCapsuleSide),
    floatCapsuleTopPct: clampInt(src.floatCapsuleTopPct, 0, 100, DEFAULT_SETTINGS.floatCapsuleTopPct),
    floatCapsuleStepFloors: clampInt(
      src.floatCapsuleStepFloors,
      1,
      20,
      DEFAULT_SETTINGS.floatCapsuleStepFloors,
    ),
    floatCapsuleJumpMode: pickEnum(
      src.floatCapsuleJumpMode,
      FLOAT_CAPSULE_JUMP_MODES,
      DEFAULT_SETTINGS.floatCapsuleJumpMode,
    ),
    floatCapsuleVisualStyle: pickEnum(
      src.floatCapsuleVisualStyle,
      FLOAT_CAPSULE_VISUAL_STYLES,
      DEFAULT_SETTINGS.floatCapsuleVisualStyle,
    ),
    floatPopoverScale: pickEnum(
      src.floatPopoverScale,
      FLOAT_POPOVER_SCALES,
      DEFAULT_SETTINGS.floatPopoverScale,
    ),
    presetOrderLocked: pickBool(src.presetOrderLocked, DEFAULT_SETTINGS.presetOrderLocked),
    worldOrderLocked: pickBool(src.worldOrderLocked, DEFAULT_SETTINGS.worldOrderLocked),
    floatTuckedSelectors,
    floatPinnedBottomKeys,
    floatTuckedBottomKeys,
    floatFavoriteKeys,
    floatCustomLabels,
    desktopDockLayouts,
    uiTheme,
    tapPureReading: pickBool(src.tapPureReading, DEFAULT_SETTINGS.tapPureReading),
    tapPureReadingScope: 'all',
    pureReadingShowAaPill: pickBool(
      src.pureReadingShowAaPill,
      DEFAULT_SETTINGS.pureReadingShowAaPill,
    ),
    homeEntryMode: pickEnum(src.homeEntryMode, HOME_ENTRY_MODES, DEFAULT_SETTINGS.homeEntryMode),
    drawerBridgeMode: pickEnum(src.drawerBridgeMode, DRAWER_BRIDGE_MODES, DEFAULT_SETTINGS.drawerBridgeMode),
    modules: {
      turbo: pickBool(rawModules.turbo, DEFAULT_SETTINGS.modules.turbo),
      reader: pickBool(rawModules.reader, DEFAULT_SETTINGS.modules.reader),
      bookshelf: pickBool(rawModules.bookshelf, DEFAULT_SETTINGS.modules.bookshelf),
      presets: pickBool(rawModules.presets, DEFAULT_SETTINGS.modules.presets),
      api: pickBool(rawModules.api, DEFAULT_SETTINGS.modules.api),
      persona: pickBool(rawModules.persona, DEFAULT_SETTINGS.modules.persona),
      charCard: resolvedCharCard,
      worldBook: resolvedWorldBook,
      charWorld: Boolean(resolvedCharCard || resolvedWorldBook),
      echoes: pickBool(rawModules.echoes, DEFAULT_SETTINGS.modules.echoes),
      memory: pickBool(rawModules.memory, DEFAULT_SETTINGS.modules.memory),
      contextLens: pickBool(rawModules.contextLens, DEFAULT_SETTINGS.modules.contextLens),
      ghostpen: pickBool(rawModules.ghostpen, DEFAULT_SETTINGS.modules.ghostpen),
      charLibrary: pickBool(rawModules.charLibrary, DEFAULT_SETTINGS.modules.charLibrary),
      chatArchive: pickBool(rawModules.chatArchive, DEFAULT_SETTINGS.modules.chatArchive),
      musicPlayer: pickBool(rawModules.musicPlayer, DEFAULT_SETTINGS.modules.musicPlayer),
    },
    turboConfig: {
      floorWindowEnabled: pickBool(
        rawTurboConfig.floorWindowEnabled,
        DEFAULT_SETTINGS.turboConfig.floorWindowEnabled,
      ),
      keepFloors:
        rawTurboConfig.keepFloors === 0 ||
        rawTurboConfig.keepFloors === '0' ||
        rawTurboConfig.keepFloors === undefined ||
        rawTurboConfig.keepFloors === null
          ? 0
          : clampInt(rawTurboConfig.keepFloors, 3, 200, 0),
      loadStepFloors: clampInt(
        rawTurboConfig.loadStepFloors,
        5,
        100,
        DEFAULT_SETTINGS.turboConfig.loadStepFloors,
      ),
    },
    contextFloorLimit: normalizeContextFloorLimit(src.contextFloorLimit),
    vibe: normalizedVibe,
    customTextRecipes: normalizeCustomTextRecipes(src.customTextRecipes),
    savedCustomFonts: normalizeSavedCustomFonts(src.savedCustomFonts),
    tidy: {
      enabled: pickBool(rawTidy.enabled, DEFAULT_SETTINGS.tidy.enabled),
      optimizeOptionsMenu: pickBool(rawTidy.optimizeOptionsMenu, DEFAULT_SETTINGS.tidy.optimizeOptionsMenu),
      foldOptionsMenu: pickBool(rawTidy.foldOptionsMenu, DEFAULT_SETTINGS.tidy.foldOptionsMenu),
      tidyExtensionsPanel: pickBool(rawTidy.tidyExtensionsPanel, DEFAULT_SETTINGS.tidy.tidyExtensionsPanel),
      foldUserSettings: pickBool(rawTidy.foldUserSettings, DEFAULT_SETTINGS.tidy.foldUserSettings),
      organizeRegex: pickBool(rawTidy.organizeRegex, DEFAULT_SETTINGS.tidy.organizeRegex),
      regexFoldedSections,
      regexGroups,
      foldedOptions,
      pinnedOptions,
      hiddenWandEntries,
      pinnedExtensions,
      foldedExtensions,
    },
    apiStudio: {
      activeStationId,
      defaultStationId,
      stations,
    },
    auxApi: {
      mode: auxMode,
      enabled: auxMode === 'station',
      stationId: rawAuxStationId,
      model: typeof rawAux.model === 'string' ? rawAux.model.trim().slice(0, 200) : '',
      endpoint: typeof rawAux.endpoint === 'string' ? rawAux.endpoint.trim().slice(0, 500) : '',
    },
    presetStudio: normalizePresetStudio(rawPresetStudio),
    appearanceStudio: normalizeAppearanceStudio(rawAppearanceStudio),
    worldStudio: normalizeWorldStudio(src.worldStudio),
    charLibrary: normalizeCharLibrary(src.charLibrary),
    gamesConfig: normalizeGamesConfig(src.gamesConfig),
    chatArchive: normalizeChatArchive(src.chatArchive),
    musicStudio: normalizeMusicStudio(src.musicStudio),
    entryLibrary: normalizeEntryLibrary(src.entryLibrary),
    suiteProvisioned: Array.isArray(src.suiteProvisioned)
      ? [
          ...new Set(
            src.suiteProvisioned
              .filter(item => typeof item === 'string' && /^[a-z0-9_-]{1,64}$/i.test(item.trim()))
              .map(item => item.trim())
              .slice(0, 20),
          ),
        ]
      : [],
    suiteSync: {
      lastCheckedVersion:
        typeof rawSuiteSync.lastCheckedVersion === 'string'
          ? rawSuiteSync.lastCheckedVersion.trim().slice(0, 40)
          : '',
      lastCheckedAt: normalizedSyncAt,
    },
  };
}

export function createSettingsStore({ getContext }) {
  const subscribers = new Set();
  let cache = normalizeSettings({});

  function hydrate() {
    const ctx = getContext?.();
    const hostStore = ctx?.extensionSettings;
    if (hostStore && typeof hostStore === 'object') {
      cache = normalizeSettings(hostStore[STM_NAMESPACE]);
      hostStore[STM_NAMESPACE] = cache;
    }
    return cache;
  }

  function get() {
    return cache;
  }

  function update(patch = {}, { silent = false } = {}) {
    const modPatch = patch?.modules && typeof patch.modules === 'object' ? { ...patch.modules } : {};
    if (
      typeof modPatch.charWorld === 'boolean' &&
      modPatch.charCard === undefined &&
      modPatch.worldBook === undefined
    ) {
      modPatch.charCard = modPatch.charWorld;
      modPatch.worldBook = modPatch.charWorld;
    }
    const nextRaw = {
      ...cache,
      ...patch,
      modules: { ...cache.modules, ...modPatch },
      turboConfig: patch?.turboConfig
        ? { ...cache.turboConfig, ...patch.turboConfig }
        : cache.turboConfig,
      replySound: patch?.replySound
        ? { ...cache.replySound, ...patch.replySound }
        : cache.replySound,
      contextFloorLimit: patch?.contextFloorLimit
        ? { ...cache.contextFloorLimit, ...patch.contextFloorLimit }
        : cache.contextFloorLimit,
      uiTheme: patch?.uiTheme ? { ...cache.uiTheme, ...patch.uiTheme } : cache.uiTheme,
      vibe: { ...cache.vibe, ...(patch?.vibe || {}) },
      tidy: { ...cache.tidy, ...(patch?.tidy || {}) },
      apiStudio: patch?.apiStudio ? { ...cache.apiStudio, ...patch.apiStudio } : cache.apiStudio,
      auxApi: { ...cache.auxApi, ...(patch?.auxApi || {}) },
      presetStudio: patch?.presetStudio ? { ...cache.presetStudio, ...patch.presetStudio } : cache.presetStudio,
      appearanceStudio: patch?.appearanceStudio
        ? { ...cache.appearanceStudio, ...patch.appearanceStudio }
        : cache.appearanceStudio,
      worldStudio: patch?.worldStudio ? { ...cache.worldStudio, ...patch.worldStudio } : cache.worldStudio,
      charLibrary: patch?.charLibrary ? { ...cache.charLibrary, ...patch.charLibrary } : cache.charLibrary,
      gamesConfig: patch?.gamesConfig ? { ...cache.gamesConfig, ...patch.gamesConfig } : cache.gamesConfig,
      chatArchive: patch?.chatArchive ? { ...cache.chatArchive, ...patch.chatArchive } : cache.chatArchive,
      musicStudio: patch?.musicStudio ? { ...cache.musicStudio, ...patch.musicStudio } : cache.musicStudio,
      entryLibrary: patch?.entryLibrary
        ? { ...cache.entryLibrary, ...patch.entryLibrary }
        : cache.entryLibrary,
      desktopDockLayouts: patch?.desktopDockLayouts
        ? { ...cache.desktopDockLayouts, ...patch.desktopDockLayouts }
        : cache.desktopDockLayouts,
      suiteSync: patch?.suiteSync ? { ...cache.suiteSync, ...patch.suiteSync } : cache.suiteSync,
    };
    cache = normalizeSettings(nextRaw);

    const ctx = getContext?.();
    if (ctx?.extensionSettings && typeof ctx.extensionSettings === 'object') {
      ctx.extensionSettings[STM_NAMESPACE] = cache;
      ctx.saveSettingsDebounced?.();
    }

    if (!silent) {
      for (const listener of subscribers) {
        try {
          listener(cache);
        } catch (err) {
          console.warn('[ST伴侣] 设置监听回调异常:', err);
        }
      }
    }
    return cache;
  }

  function replace(nextRaw = {}, { silent = false } = {}) {
    cache = normalizeSettings(nextRaw);

    const ctx = getContext?.();
    if (ctx?.extensionSettings && typeof ctx.extensionSettings === 'object') {
      ctx.extensionSettings[STM_NAMESPACE] = cache;
      ctx.saveSettingsDebounced?.();
    }

    if (!silent) {
      for (const listener of subscribers) {
        try {
          listener(cache);
        } catch (err) {
          console.warn('[ST伴侣] 设置监听回调异常:', err);
        }
      }
    }
    return cache;
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  }

  hydrate();
  return { hydrate, get, update, replace, subscribe };
}
