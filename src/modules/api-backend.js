/**
 * ST伴侣 (st-mate) · 「API 与模型工作台」纯数据模型与酒馆底层适配引擎
 * 职责边界：
 * 1. 维护酒馆全部 26 个聊天补全来源 (chat_completion_sources) 的中文人话分组、模型字段与原生 DOM 选择器映射；
 * 2. 对接酒馆原生加密保险箱 (/api/secrets/read | write | rotate)，实现每张站子卡片强绑定专属 secretId，绝不明文落盘密钥；
 * 3. 精准同步 ctx.chatCompletionSettings (oai_settings) 与原生表单节点，100% 零触碰对话预设；
 * 4. 支持首次打开自动接管当前连接、增量导入 Connection Manager 配置、URL /v1 检测补全、模型拉取与模糊搜索收藏。
 */

import {
  CHAT_COMPLETION_SOURCE_IDS,
  CUSTOM_API_FORMATS,
  POST_PROCESSING_IDS,
  normalizeApiStation,
  resolveDefaultSecretKey,
  sanitizeEndpointUrl,
} from '../core/schema.js?v=1.0.58';

export const CUSTOM_API_FORMAT_SPECS = Object.freeze({
  openai_compat: Object.freeze({
    id: 'openai_compat',
    variant: 'custom',
    label: '兼容 OpenAI (中转站 / 通用)',
    shortLabel: '通用接口',
    hint: '各类 API 站子 / 商业中转 / 公益站 / 兼容 OpenAI 接口',
    urlPlaceholder: 'https://接口或站子地址/v1',
  }),
  gemini_generate_content: Object.freeze({
    id: 'gemini_generate_content',
    variant: 'custom_gemini_generate_content',
    label: '兼容 Gemini (generateContent · TT)',
    shortLabel: '兼容 Gemini',
    hint: 'TauriTavern 原生自定义 Gemini 协议（支持 /v1 或 /v1beta，未填版本自动补 /v1beta）',
    urlPlaceholder: 'https://地址/v1beta',
  }),
  claude_messages: Object.freeze({
    id: 'claude_messages',
    variant: 'custom_claude_messages',
    label: '兼容 Claude (Messages · TT)',
    shortLabel: '兼容 Claude',
    hint: 'TauriTavern 原生自定义 Claude Messages 协议接口',
    urlPlaceholder: 'https://地址/v1',
  }),
  openai_responses: Object.freeze({
    id: 'openai_responses',
    variant: 'custom_openai_responses',
    label: '兼容 OpenAI Responses (TT)',
    shortLabel: 'OpenAI Responses',
    hint: 'TauriTavern 原生自定义 OpenAI Responses 协议接口',
    urlPlaceholder: 'https://地址/v1',
  }),
  gemini_interactions: Object.freeze({
    id: 'gemini_interactions',
    variant: 'custom_gemini_interactions',
    label: '兼容 Gemini Interactions (TT)',
    shortLabel: 'Gemini Interactions',
    hint: 'TauriTavern 原生自定义 Gemini Interactions 协议接口',
    urlPlaceholder: 'https://地址/v1beta',
  }),
});

export const CUSTOM_SOURCE_VARIANT_TO_FORMAT = Object.freeze({
  custom: 'openai_compat',
  custom_gemini_generate_content: 'gemini_generate_content',
  custom_claude_messages: 'claude_messages',
  custom_openai_responses: 'openai_responses',
  custom_gemini_interactions: 'gemini_interactions',
});

export const TT_CUSTOM_PRIMARY_VARIANTS = Object.freeze(['custom_gemini_generate_content']);
export const TT_CUSTOM_MORE_VARIANTS = Object.freeze([
  'custom_claude_messages',
  'custom_openai_responses',
  'custom_gemini_interactions',
]);

export const PRIMARY_SOURCE_IDS = Object.freeze([
  'custom',
  'vertexai',
  'makersuite',
  'claude',
  'openrouter',
]);

export const MORE_SOURCE_IDS = Object.freeze(
  CHAT_COMPLETION_SOURCE_IDS.filter(id => !PRIMARY_SOURCE_IDS.includes(id)),
);

/**
 * 全量 26 个酒馆聊天补全来源精确映射字典（与 SillyTavern public/scripts/openai.js 100% 对齐）
 */
export const API_SOURCES = Object.freeze({
  custom: Object.freeze({
    id: 'custom',
    label: '兼容 OpenAI (中转站 / 通用)',
    shortLabel: '通用接口',
    hint: '各类 API 站子 / 商业中转 / 公益站 / 兼容 OpenAI 接口',
    modelField: 'custom_model',
    modelSelectSelector: '#model_custom_select',
    modelInputSelector: '#custom_model_id',
    urlMode: 'custom_url',
    urlSelector: '#custom_api_url_text',
    urlPlaceholder: 'https://接口或站子地址/v1',
    secretKey: 'api_key_custom',
  }),
  vertexai: Object.freeze({
    id: 'vertexai',
    label: 'Google Vertex AI',
    shortLabel: 'Vertex AI',
    hint: 'Google 云 Vertex 通道：支持 Express API Key 或服务账号 JSON 与区域切换',
    modelField: 'vertexai_model',
    modelSelectSelector: '#model_vertexai_select',
    urlMode: 'reverse_proxy',
    urlSelector: '#openai_reverse_proxy',
    urlPlaceholder: '可选反代地址（官方直连留空即可）',
    secretKey: 'api_key_vertexai',
  }),
  makersuite: Object.freeze({
    id: 'makersuite',
    label: 'Google AI Studio',
    shortLabel: 'AI Studio',
    hint: 'Gemini 官方 AI Studio 密钥直连或原生格式反代',
    modelField: 'google_model',
    modelSelectSelector: '#model_google_select',
    urlMode: 'reverse_proxy',
    urlSelector: '#openai_reverse_proxy',
    urlPlaceholder: '可选反代地址（官方直连留空即可）',
    secretKey: 'api_key_makersuite',
  }),
  claude: Object.freeze({
    id: 'claude',
    label: 'Claude 直连/反代',
    shortLabel: 'Claude',
    hint: 'Anthropic 官方密钥或原生 Claude 格式反代（若是兼容 OpenAI 反代请选第一项「自定义」）',
    modelField: 'claude_model',
    modelSelectSelector: '#model_claude_select',
    urlMode: 'reverse_proxy',
    urlSelector: '#openai_reverse_proxy',
    urlPlaceholder: '可选 Claude 原生反代地址（官方直连留空）',
    secretKey: 'api_key_claude',
  }),
  openrouter: Object.freeze({
    id: 'openrouter',
    label: 'OpenRouter',
    shortLabel: 'OpenRouter',
    hint: 'OpenRouter 官方聚合平台，一键拉取全量模型与搜索',
    modelField: 'openrouter_model',
    modelSelectSelector: '#model_openrouter_select',
    urlMode: 'none',
    secretKey: 'api_key_openrouter',
  }),
  openai: Object.freeze({
    id: 'openai',
    label: 'OpenAI 官方',
    shortLabel: 'OpenAI',
    hint: 'OpenAI 官方接口或原生反代',
    modelField: 'openai_model',
    modelSelectSelector: '#model_openai_select',
    urlMode: 'reverse_proxy',
    urlSelector: '#openai_reverse_proxy',
    urlPlaceholder: '可选反代地址（默认 https://api.openai.com/v1）',
    secretKey: 'api_key_openai',
  }),
  deepseek: Object.freeze({
    id: 'deepseek',
    label: 'DeepSeek 官方',
    shortLabel: 'DeepSeek',
    hint: '深度求索官方 API（deepseek-chat / deepseek-reasoner）',
    modelField: 'deepseek_model',
    modelSelectSelector: '#model_deepseek_select',
    urlMode: 'reverse_proxy',
    urlSelector: '#openai_reverse_proxy',
    urlPlaceholder: '可选反代地址（官方直连留空即可）',
    secretKey: 'api_key_deepseek',
  }),
  siliconflow: Object.freeze({
    id: 'siliconflow',
    label: '硅基流动 (SiliconFlow)',
    shortLabel: '硅基流动',
    hint: 'SiliconFlow 官方模型平台',
    modelField: 'siliconflow_model',
    modelSelectSelector: '#model_siliconflow_select',
    urlMode: 'none',
    secretKey: 'api_key_siliconflow',
  }),
  xai: Object.freeze({
    id: 'xai',
    label: 'xAI Grok',
    shortLabel: 'xAI Grok',
    hint: 'xAI 官方 Grok 系列模型接口',
    modelField: 'xai_model',
    modelSelectSelector: '#model_xai_select',
    urlMode: 'reverse_proxy',
    urlSelector: '#openai_reverse_proxy',
    urlPlaceholder: '可选反代地址（官方直连留空即可）',
    secretKey: 'api_key_xai',
  }),
  moonshot: Object.freeze({
    id: 'moonshot',
    label: '月之暗面 (Kimi)',
    shortLabel: 'Kimi',
    hint: 'Moonshot Kimi 官方接口',
    modelField: 'moonshot_model',
    modelSelectSelector: '#model_moonshot_select',
    urlMode: 'reverse_proxy',
    urlSelector: '#openai_reverse_proxy',
    urlPlaceholder: '可选反代地址（官方直连留空即可）',
    secretKey: 'api_key_moonshot',
  }),
  minimax: Object.freeze({
    id: 'minimax',
    label: 'MiniMax',
    shortLabel: 'MiniMax',
    hint: 'MiniMax 官方对话模型接口',
    modelField: 'minimax_model',
    modelSelectSelector: '#model_minimax_select',
    urlMode: 'none',
    secretKey: 'api_key_minimax',
  }),
  zai: Object.freeze({
    id: 'zai',
    label: '智谱 Z.AI (GLM)',
    shortLabel: '智谱 Z.AI',
    hint: '智谱 GLM / Z.AI 官方接口',
    modelField: 'zai_model',
    modelSelectSelector: '#model_zai_select',
    urlMode: 'reverse_proxy',
    urlSelector: '#openai_reverse_proxy',
    urlPlaceholder: '可选反代地址（官方直连留空即可）',
    secretKey: 'api_key_zai',
  }),
  groq: Object.freeze({
    id: 'groq',
    label: 'Groq',
    shortLabel: 'Groq',
    hint: 'Groq 高速推理接口',
    modelField: 'groq_model',
    modelSelectSelector: '#model_groq_select',
    urlMode: 'none',
    secretKey: 'api_key_groq',
  }),
  nanogpt: Object.freeze({
    id: 'nanogpt',
    label: 'NanoGPT',
    shortLabel: 'NanoGPT',
    hint: 'NanoGPT 聚合模型接口',
    modelField: 'nanogpt_model',
    modelSelectSelector: '#model_nanogpt_select',
    urlMode: 'none',
    secretKey: 'api_key_nanogpt',
  }),
  chutes: Object.freeze({
    id: 'chutes',
    label: 'Chutes',
    shortLabel: 'Chutes',
    hint: 'Chutes AI 模型接口',
    modelField: 'chutes_model',
    modelSelectSelector: '#model_chutes_select',
    urlMode: 'none',
    secretKey: 'api_key_chutes',
  }),
  mistralai: Object.freeze({
    id: 'mistralai',
    label: 'Mistral AI',
    shortLabel: 'Mistral',
    hint: 'Mistral 官方或反代接口',
    modelField: 'mistralai_model',
    modelSelectSelector: '#model_mistralai_select',
    urlMode: 'reverse_proxy',
    urlSelector: '#openai_reverse_proxy',
    urlPlaceholder: '可选反代地址（官方直连留空即可）',
    secretKey: 'api_key_mistralai',
  }),
  cohere: Object.freeze({
    id: 'cohere',
    label: 'Cohere',
    shortLabel: 'Cohere',
    hint: 'Cohere Command 系列接口',
    modelField: 'cohere_model',
    modelSelectSelector: '#model_cohere_select',
    urlMode: 'none',
    secretKey: 'api_key_cohere',
  }),
  perplexity: Object.freeze({
    id: 'perplexity',
    label: 'Perplexity',
    shortLabel: 'Perplexity',
    hint: 'Perplexity Sonar 联网与推理模型',
    modelField: 'perplexity_model',
    modelSelectSelector: '#model_perplexity_select',
    urlMode: 'none',
    secretKey: 'api_key_perplexity',
  }),
  fireworks: Object.freeze({
    id: 'fireworks',
    label: 'Fireworks AI',
    shortLabel: 'Fireworks',
    hint: 'Fireworks Serverless 模型接口',
    modelField: 'fireworks_model',
    modelSelectSelector: '#model_fireworks_select',
    urlMode: 'none',
    secretKey: 'api_key_fireworks',
  }),
  cometapi: Object.freeze({
    id: 'cometapi',
    label: 'CometAPI',
    shortLabel: 'CometAPI',
    hint: 'CometAPI 聚合接口',
    modelField: 'cometapi_model',
    modelSelectSelector: '#model_cometapi_select',
    urlMode: 'none',
    secretKey: 'api_key_cometapi',
  }),
  azure_openai: Object.freeze({
    id: 'azure_openai',
    label: 'Azure OpenAI',
    shortLabel: 'Azure',
    hint: '微软 Azure OpenAI 企业部署端点',
    modelField: 'azure_openai_model',
    modelSelectSelector: '#azure_openai_model',
    urlMode: 'azure_base_url',
    urlSelector: '#azure_base_url',
    urlPlaceholder: 'https://你的资源名.openai.azure.com',
    secretKey: 'api_key_azure_openai',
  }),
  workers_ai: Object.freeze({
    id: 'workers_ai',
    label: 'Cloudflare Workers AI',
    shortLabel: 'Workers AI',
    hint: 'Cloudflare Workers AI 推理接口',
    modelField: 'workers_ai_model',
    modelSelectSelector: '#model_workers_ai_select',
    urlMode: 'none',
    secretKey: 'api_key_workers_ai',
  }),
  pollinations: Object.freeze({
    id: 'pollinations',
    label: 'Pollinations',
    shortLabel: 'Pollinations',
    hint: 'Pollinations 文本生成接口',
    modelField: 'pollinations_model',
    modelSelectSelector: '#model_pollinations_select',
    urlMode: 'none',
    secretKey: 'api_key_pollinations',
  }),
  ai21: Object.freeze({
    id: 'ai21',
    label: 'AI21',
    shortLabel: 'AI21',
    hint: 'AI21 Jamba 系列接口',
    modelField: 'ai21_model',
    modelSelectSelector: '#model_ai21_select',
    urlMode: 'none',
    secretKey: 'api_key_ai21',
  }),
  electronhub: Object.freeze({
    id: 'electronhub',
    label: 'ElectronHub',
    shortLabel: 'ElectronHub',
    hint: 'ElectronHub 聚合接口',
    modelField: 'electronhub_model',
    modelSelectSelector: '#model_electronhub_select',
    urlMode: 'none',
    secretKey: 'api_key_electronhub',
  }),
  aimlapi: Object.freeze({
    id: 'aimlapi',
    label: 'AI/ML API',
    shortLabel: 'AI/ML API',
    hint: 'AI/ML API 聚合接口',
    modelField: 'aimlapi_model',
    modelSelectSelector: '#model_aimlapi_select',
    urlMode: 'none',
    secretKey: 'api_key_aimlapi',
  }),
});

export const POST_PROCESSING_OPTIONS = Object.freeze([
  { id: '', label: '无后处理 (默认)' },
  { id: 'merge', label: '合并同角色消息 (Merge)' },
  { id: 'merge_tools', label: '合并同角色 + 工具调用' },
  { id: 'semi', label: '半严格交替 (Semi-strict)' },
  { id: 'semi_tools', label: '半严格交替 + 工具调用' },
  { id: 'strict', label: '严格交替首条用户 (Strict)' },
  { id: 'strict_tools', label: '严格交替 + 工具调用' },
  { id: 'single', label: '合并为单条用户消息 (Single)' },
]);

export function normalizePostProcessingValue(raw) {
  const s = String(raw ?? '').trim();
  return POST_PROCESSING_IDS.includes(s) ? s : '';
}

export function readHostPostProcessing({ getContext, doc = globalThis.document } = {}) {
  const ctx = getContext?.();
  const oai = ctx?.chatCompletionSettings;
  if (oai && typeof oai === 'object' && typeof oai.custom_prompt_post_processing === 'string') {
    return normalizePostProcessingValue(oai.custom_prompt_post_processing);
  }
  const ppSelect = doc?.getElementById?.('custom_prompt_post_processing');
  if (ppSelect && typeof ppSelect.value === 'string') {
    return normalizePostProcessingValue(ppSelect.value);
  }
  return '';
}

/**
 * 所有原生酒馆模型/渠道控件 ID 集合（用于实时监听原生面板变更并反向同步伴侣工作台）。
 */
export const HOST_MODEL_CONTROL_IDS = Object.freeze(
  new Set([
    'chat_completion_source',
    'custom_model_id',
    ...Object.values(API_SOURCES)
      .map(meta => String(meta?.modelSelectSelector || '').replace(/^#/, '').trim())
      .filter(Boolean),
  ]),
);

/**
 * 读取酒馆当前真实生效的聊天补全连接快照（只读，不修改宿主状态）。
 */
export function readHostActiveApiSnapshot({ getContext, doc = globalThis.document } = {}) {
  const ctx = getContext?.();
  const oai = ctx?.chatCompletionSettings;
  if (!oai || typeof oai !== 'object') return null;

  const mainApi = String(doc?.getElementById?.('main_api')?.value || ctx?.mainApi || 'openai')
    .trim()
    .toLowerCase();
  const rawSource = String(
    oai.chat_completion_source || doc?.getElementById?.('chat_completion_source')?.value || '',
  ).trim();
  if (!rawSource) return null;

  const parsed = parseStationSourceSelectValue(rawSource);
  const source = parsed.source;
  const rawCustomFmt =
    typeof oai.custom_api_format === 'string' && CUSTOM_API_FORMATS.includes(oai.custom_api_format.trim())
      ? oai.custom_api_format.trim()
      : '';
  const customApiFormat =
    source === 'custom'
      ? parsed.customApiFormat && parsed.customApiFormat !== 'openai_compat'
        ? parsed.customApiFormat
        : rawCustomFmt || 'openai_compat'
      : '';
  const meta = getSourceMeta(source);
  let url = getHostUrlForSource(oai, source);
  if (!url && meta.urlMode === 'custom_url') {
    url = sanitizeEndpointUrl(doc?.getElementById?.('custom_api_url_text')?.value || '');
  }
  let model = getHostModelForSource(oai, source);
  if (!model && meta.modelInputSelector) {
    model = String(doc?.querySelector?.(meta.modelInputSelector)?.value || '').trim();
  }
  if (!model && meta.modelSelectSelector) {
    const domVal = String(doc?.querySelector?.(meta.modelSelectSelector)?.value || '').trim();
    if (domVal && !(source === 'openrouter' && domVal === 'OR_Website')) {
      model = domVal;
    }
  }
  const postProcessing = readHostPostProcessing({ getContext, doc });
  return {
    mainApi: mainApi || 'openai',
    source,
    customApiFormat,
    url,
    model,
    postProcessing,
  };
}

function doesStationStrictlyMatchHostSnapshot(station, snap) {
  if (!station || !snap) return false;
  if (station.source !== snap.source) return false;
  if (snap.source === 'custom') {
    const stFmt = station.customApiFormat || 'openai_compat';
    const hostFmt = snap.customApiFormat || 'openai_compat';
    if (stFmt !== hostFmt) return false;
  }
  const meta = getSourceMeta(snap.source);
  if (meta.urlMode === 'custom_url' || meta.urlMode === 'azure_base_url') {
    const hostUrl = sanitizeEndpointUrl(snap.url || '');
    const stUrl = sanitizeEndpointUrl(station.url || '');
    if (!hostUrl && !stUrl) return true;
    return Boolean(hostUrl && stUrl && hostUrl === stUrl);
  }
  if (meta.urlMode === 'reverse_proxy') {
    const hostUrl = sanitizeEndpointUrl(snap.url || '');
    const stUrl = sanitizeEndpointUrl(station.url || '');
    return hostUrl === stUrl;
  }
  return true;
}

/**
 * 按酒馆当前真实生效的连接快照匹配伴侣站子列表：
 * - 优先保留当前已选中的匹配站子（防同地址多密钥站子乱跳）；
 * - 若当前选中站子不匹配但列表里有精确匹配项，自动定位到那张站子；
 * - 若列表里完全没有匹配站子，返回 matchedStation: null（绝不误覆盖用户现有站子）。
 */
export function findMatchingStationForHost(
  stations = [],
  { activeStationId = '', getContext, doc = globalThis.document } = {},
) {
  const snap = readHostActiveApiSnapshot({ getContext, doc });
  if (!snap || snap.mainApi !== 'openai') {
    return { snapshot: snap, matchedStation: null, exactMatch: false };
  }
  const list = Array.isArray(stations) ? stations : [];
  const active = list.find(st => st && st.id === activeStationId) || null;
  if (active && doesStationStrictlyMatchHostSnapshot(active, snap)) {
    return { snapshot: snap, matchedStation: active, exactMatch: true };
  }
  const candidates = list.filter(st => doesStationStrictlyMatchHostSnapshot(st, snap));
  if (candidates.length > 0) {
    const byModel = snap.model
      ? candidates.find(st => String(st.model || '').trim() === snap.model)
      : null;
    return {
      snapshot: snap,
      matchedStation: byModel || candidates[0],
      exactMatch: true,
    };
  }
  return { snapshot: snap, matchedStation: null, exactMatch: false };
}

/**
 * 判断某个站子当前是否与酒馆宿主正在生效的聊天补全连接一致（同来源，且通用接口时同 URL 或同模型），
 * 用于安全执行「原生面板 -> 伴侣活动站子」反向字段对齐，绝不误改未激活的其他站子。
 */
export function doesStationMatchHostApi(station, { getContext, doc = globalThis.document } = {}) {
  if (!station || typeof station !== 'object') return false;
  const ctx = getContext?.();
  const oai = ctx?.chatCompletionSettings;
  if (!oai || typeof oai !== 'object') return false;

  const hostSource = String(oai.chat_completion_source || '').trim();
  if (hostSource && hostSource !== station.source) return false;

  const meta = getSourceMeta(station.source);
  if (meta.urlMode === 'custom_url') {
    const hostUrl = sanitizeEndpointUrl(oai.custom_url || doc?.getElementById?.('custom_api_url_text')?.value || '');
    const stUrl = sanitizeEndpointUrl(station.url || '');
    if (hostUrl && stUrl && hostUrl !== stUrl) return false;
  } else if (meta.urlMode === 'reverse_proxy') {
    const hostUrl = sanitizeEndpointUrl(oai.reverse_proxy || '');
    const stUrl = sanitizeEndpointUrl(station.url || '');
    if (hostUrl && stUrl && hostUrl !== stUrl) return false;
  }
  return true;
}

/**
 * 同步「提示词后处理」到酒馆 `oai_settings.custom_prompt_post_processing` 与原生 `#custom_prompt_post_processing` 下拉，
 * 兼容 `<optgroup>` 嵌套选项、原生/jQuery 事件与 TauriTavern 懒挂载补对齐。
 */
export function syncHostPostProcessingControl(
  rawValue,
  { getContext, doc = globalThis.document, root = globalThis, forceTrigger = false } = {},
) {
  const val = normalizePostProcessingValue(rawValue);
  const ctx = getContext?.();
  const oai = ctx?.chatCompletionSettings;
  if (oai && typeof oai === 'object') {
    oai.custom_prompt_post_processing = val;
  }

  const ppSelect = doc?.getElementById?.('custom_prompt_post_processing');
  if (!ppSelect) {
    return { value: val, domSynced: false, changed: false };
  }

  const optNodes =
    typeof ppSelect.querySelectorAll === 'function'
      ? Array.from(ppSelect.querySelectorAll('option'))
      : Array.from(ppSelect.options || []);
  const changed = String(ppSelect.value ?? '') !== val;
  if (val && !optNodes.some(opt => opt && opt.value === val) && doc && typeof doc.createElement === 'function') {
    const opt = doc.createElement('option');
    opt.value = val;
    opt.textContent = val;
    if (typeof ppSelect.appendChild === 'function') ppSelect.appendChild(opt);
    else if (Array.isArray(ppSelect.options)) ppSelect.options.push(opt);
    optNodes.push(opt);
  }
  for (const opt of optNodes) {
    if (opt && 'selected' in opt) {
      opt.selected = String(opt.value ?? '') === val;
    }
  }
  ppSelect.value = val;

  const jq = root?.jQuery || root?.$ || globalThis.jQuery || globalThis.$;
  const isRealDomEl = typeof root?.HTMLElement === 'function' && ppSelect instanceof root.HTMLElement;
  if (typeof jq === 'function' && isRealDomEl) {
    try {
      jq(ppSelect).val(val);
    } catch {
      // ignore
    }
  }

  if (changed || forceTrigger) {
    dispatchDomEvent(ppSelect, 'change', root);
  }

  // 二次锁死内存值，防止原生或美化监听期间读到陈旧选项
  if (oai && typeof oai === 'object') {
    oai.custom_prompt_post_processing = val;
  }
  return { value: val, domSynced: true, changed };
}

/**
 * 酒馆后端 /status 未实现远程列表探测、而是依赖前端静态模型框的来源集合
 */
const STATIC_MODEL_SOURCES = new Set([
  'claude',
  'vertexai',
  'ai21',
  'perplexity',
  'zai',
  'minimax',
]);

const STATIC_FALLBACK_MODELS = Object.freeze({
  claude: [
    'claude-opus-4-6',
    'claude-sonnet-4-6',
    'claude-opus-4-5-20251101',
    'claude-sonnet-4-5-20250929',
    'claude-3-7-sonnet-20250219',
    'claude-3-5-sonnet-20241022',
    'claude-3-5-haiku-20241022',
  ],
  vertexai: [
    'gemini-2.5-pro',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.0-flash',
  ],
  zai: ['glm-5', 'glm-4.7', 'glm-4.5', 'glm-4-plus'],
  minimax: ['MiniMax-M2.5', 'MiniMax-M2.1', 'MiniMax-Text-01'],
  perplexity: ['sonar-pro', 'sonar-reasoning-pro', 'sonar-reasoning', 'sonar'],
  ai21: ['jamba-large', 'jamba-mini'],
});

const SLASH_API_SOURCE_ALIASES = Object.freeze({
  oai: 'openai',
  google: 'makersuite',
});

export function getSourceMeta(source) {
  return API_SOURCES[source] || API_SOURCES.custom;
}

export function getCustomApiFormatSpec(format = 'openai_compat') {
  return CUSTOM_API_FORMAT_SPECS[format] || CUSTOM_API_FORMAT_SPECS.openai_compat;
}

export function resolveStationSourceSelectValue(station) {
  if (!station || station.source !== 'custom') {
    return station?.source || 'custom';
  }
  return getCustomApiFormatSpec(station.customApiFormat || 'openai_compat').variant;
}

export function parseStationSourceSelectValue(rawValue) {
  const key = String(rawValue || '').trim();
  if (Object.prototype.hasOwnProperty.call(CUSTOM_SOURCE_VARIANT_TO_FORMAT, key)) {
    return {
      source: 'custom',
      customApiFormat: CUSTOM_SOURCE_VARIANT_TO_FORMAT[key],
    };
  }
  return {
    source: API_SOURCES[key] ? key : 'custom',
    customApiFormat: key === 'custom' ? 'openai_compat' : '',
  };
}

export function hostSupportsModelTargets({ getContext = null, root = globalThis } = {}) {
  const ctx = getContext?.();
  const existingCm = ctx?.extensionSettings?.connectionManager;
  return Boolean(
    Array.isArray(existingCm?.modelTargets) ||
      ctx?.eventTypes?.MODEL_TARGET_CREATED ||
      root?.__TAURITAVERN__?.api?.llmConnections,
  );
}

export function hostSupportsCustomApiFormats({
  getContext = null,
  doc = globalThis.document,
  root = globalThis,
} = {}) {
  if (hostSupportsModelTargets({ getContext, root }) || root?.__TAURITAVERN__) {
    return true;
  }
  const ctx = getContext?.();
  if (typeof ctx?.chatCompletionSettings?.custom_api_format === 'string') {
    return true;
  }
  const srcSelect = doc?.getElementById?.('chat_completion_source');
  if (srcSelect && srcSelect.options) {
    return Array.from(srcSelect.options).some(
      opt => opt && opt.value === 'custom_gemini_generate_content',
    );
  }
  return false;
}

export function resolveSecretKeyForStation(station) {
  const src = station?.source || 'custom';
  return resolveDefaultSecretKey(src, station?.vertexAuthMode || 'express');
}

export function generateStationId() {
  const rand = Math.random().toString(36).slice(2, 8);
  return `st_${Date.now().toString(36)}_${rand}`;
}

/**
 * 一键克隆当前站子卡片（方便同一个反代站快速派生不同模型或另一把分组密钥配置）。
 * 默认复用原站子的加密 secretId 与常用收藏模型；若后续在新卡片填入新 Key，writeStationSecret 会生成独立新 UUID 互不覆盖。
 */
export function duplicateApiStation(station, existingStations = []) {
  const base = normalizeApiStation(station || {});
  const usedNames = new Set(
    (Array.isArray(existingStations) ? existingStations : [])
      .map(item => String(item?.name || '').trim())
      .filter(Boolean),
  );
  const stem = base.name.replace(/\s*·\s*副本(?:\s*\d+)?$/, '').trim() || '站子';
  let candidateName = `${stem} · 副本`;
  let seq = 2;
  while (usedNames.has(candidateName)) {
    candidateName = `${stem} · 副本 ${seq}`;
    seq += 1;
  }

  return normalizeApiStation(
    {
      ...base,
      id: generateStationId(),
      name: candidateName,
      favoriteModels: [...(base.favoriteModels || [])],
      cachedModels: [...(base.cachedModels || [])],
    },
    Array.isArray(existingStations) ? existingStations.length : 0,
  );
}

const STATION_NAME_COLLATOR =
  typeof Intl !== 'undefined' && typeof Intl.Collator === 'function'
    ? new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
    : null;

/**
 * 按指定顺序排列 API 站子列表：
 * - `'default'`：保留原导入/新建先后顺序；
 * - `'name'`：按站子名称自然顺序（支持 00 / 01 / 02 / A-Z / 中文）稳定排序。
 */
export function sortApiStationsList(stations = [], mode = 'default') {
  const list = Array.isArray(stations) ? [...stations] : [];
  if (mode !== 'name' || list.length <= 1) return list;
  const indexed = list.map((item, idx) => ({ item, idx }));
  indexed.sort((a, b) => {
    const na = String(a.item?.name || '').trim();
    const nb = String(b.item?.name || '').trim();
    const cmp = STATION_NAME_COLLATOR
      ? STATION_NAME_COLLATOR.compare(na, nb)
      : na.localeCompare(nb, undefined, { numeric: true, sensitivity: 'base' });
    return cmp !== 0 ? cmp : a.idx - b.idx;
  });
  return indexed.map(entry => entry.item);
}

/**
 * 将用户选定的站子卡片设为默认主站并置顶排到第 1 位（纯函数返回新顺序与 defaultStationId）。
 */
export function setPrimaryDefaultStation(stations = [], targetStationId = '') {
  const list = Array.isArray(stations) ? stations.map((st, idx) => normalizeApiStation(st, idx)) : [];
  const targetId = String(targetStationId || '').trim();
  const hit = list.find(st => st.id === targetId);
  if (!hit) {
    return {
      defaultStationId: '',
      stations: list,
    };
  }
  return {
    defaultStationId: hit.id,
    stations: [hit, ...list.filter(st => st.id !== targetId)],
  };
}

/**
 * 对酒馆 / TauriTavern `/api/secrets/read` 返回的密钥预览做强制脱敏展示：
 * 部分环境（如开启 `allowKeysExposure` 或部分 TauriTavern 后端）会直接下发明文 API Key，
 * 此函数确保任何界面摘要与状态文案永不泄露完整明文密钥，同时防止超长字符串撑破窄屏面板。
 */
export function maskSecretValueDisplay(rawValue = '') {
  const val = String(rawValue ?? '').trim();
  if (!val) return '';
  if (val.length <= 18 && /(?:\.\.\.|…|\*{3,}|•{3,})/.test(val)) {
    return val;
  }
  if (val.startsWith('{') && val.length > 24) {
    return 'JSON 凭据';
  }
  if (val.length >= 10) {
    return `${val.slice(0, 4)}…${val.slice(-4)}`;
  }
  if (val.length >= 5) {
    return `${val.slice(0, 2)}…${val.slice(-2)}`;
  }
  return '••••';
}

function sanitizeSecretLabelForDisplay(rawLabel = '') {
  const trimmed = String(rawLabel ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 18 && /(?:\.\.\.|…|\*{3,}|•{3,})/.test(trimmed)) {
    return trimmed;
  }
  const looksLikeRawKey =
    (/^(?:sk-|AIza|gsk_|xai-|hf_|Bearer\s|ya29\.|eyJ)/i.test(trimmed) && trimmed.length > 18) ||
    (trimmed.length >= 28 && /^[A-Za-z0-9_\-.+=/:]+$/.test(trimmed));
  if (looksLikeRawKey) {
    return maskSecretValueDisplay(trimmed);
  }
  return trimmed;
}

/**
 * 生成当前选中站子的单行紧凑状态摘要（日常态默认收起表单时展示，消灭上下重复与大段灰字）。
 */
export function formatStationCompactSummary(station, secStatus = {}) {
  if (!station) return '';
  const meta = getSourceMeta(station.source);
  const parts = [];

  if (station.source === 'vertexai') {
    parts.push(`Vertex AI (${station.vertexRegion || 'global'})`);
  } else if (
    station.source === 'custom' &&
    station.customApiFormat &&
    station.customApiFormat !== 'openai_compat'
  ) {
    parts.push(getCustomApiFormatSpec(station.customApiFormat).shortLabel);
  } else {
    parts.push(meta.shortLabel);
  }

  if (station.url) {
    try {
      const parsed = new URL(station.url);
      const cleanHost = (parsed.host || parsed.hostname || '').replace(/^www\./i, '');
      if (cleanHost) parts.push(cleanHost);
    } catch {
      parts.push(station.url.slice(0, 32));
    }
  } else if (station.source === 'custom') {
    parts.push('待填地址');
  }

  if (secStatus?.valid) {
    const safeMasked = maskSecretValueDisplay(secStatus.maskedValue || '');
    parts.push(safeMasked ? `密钥 ${safeMasked}` : '密钥已绑');
  } else if (station.source !== 'pollinations') {
    parts.push('待填密钥');
  }

  if (station.postProcessing) {
    const ppHit = POST_PROCESSING_OPTIONS.find(opt => opt.id === station.postProcessing);
    const shortPp = ppHit ? ppHit.label.replace(/\s*\(.+?\)\s*/g, '') : station.postProcessing;
    parts.push(`后处理:${shortPp}`);
  }

  return parts.join(' · ');
}

/**
 * 判断自定义兼容 OpenAI 地址是否可以提示一键补全 `/v1`。
 * 仅当来源为 `custom`、URL 合法非空、且路径尚未以 `/v1` 或 `/v1/` 结尾时返回 true。
 */
export function needsV1Suffix(rawUrl, source = 'custom', customApiFormat = 'openai_compat') {
  if (source !== 'custom' || typeof rawUrl !== 'string') return false;
  if (
    customApiFormat === 'gemini_generate_content' ||
    customApiFormat === 'gemini_interactions'
  ) {
    return false;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.search || parsed.hash) return false;
    return !/\/v1\/?$/i.test(parsed.pathname || '');
  } catch {
    return false;
  }
}

/**
 * 为自定义地址智能补齐 `/v1` 尾缀（幂等不重复追加）。
 */
export function appendV1Suffix(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const withoutTrailingSlash = trimmed.replace(/\/+$/, '');
  if (/\/v1$/i.test(withoutTrailingSlash)) {
    return withoutTrailingSlash;
  }
  return `${withoutTrailingSlash}/v1`;
}

/**
 * 模糊搜索过滤模型列表：支持空格分隔多词同时命中，前缀/完整子串优先排序。
 */
export function filterModelsByQuery(models = [], query = '') {
  const list = Array.isArray(models) ? models.filter(m => typeof m === 'string' && m.trim()) : [];
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [...list];

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored = [];

  for (const modelId of list) {
    const lower = modelId.toLowerCase();
    if (!tokens.every(tok => lower.includes(tok))) continue;
    let score = 0;
    if (lower === q) score = 300;
    else if (lower.startsWith(q)) score = 200;
    else if (lower.includes(q)) score = 100;
    else if (tokens[0] && lower.startsWith(tokens[0])) score = 50;
    scored.push({ modelId, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map(item => item.modelId);
}

/**
 * 切换某个模型在当前站子收藏胶囊中的存在状态（纯函数）。
 */
export function toggleFavoriteModel(favoriteModels = [], modelId = '') {
  const target = String(modelId || '').trim();
  const base = Array.isArray(favoriteModels)
    ? favoriteModels.map(x => String(x || '').trim()).filter(Boolean)
    : [];
  if (!target) return [...new Set(base)];
  if (base.includes(target)) {
    return base.filter(x => x !== target);
  }
  return [...new Set([...base, target])];
}

/**
 * 从酒馆 chatCompletionSettings (oai_settings) 读取指定来源当前配置的模型名。
 */
export function getHostModelForSource(oaiSettings = {}, source = 'custom') {
  const meta = getSourceMeta(source);
  const val = oaiSettings?.[meta.modelField];
  if (typeof val !== 'string') return '';
  if (source === 'openrouter' && val === 'OR_Website') return '';
  return val.trim();
}

/**
 * 从酒馆 chatCompletionSettings 读取指定来源当前生效的地址或反代 URL。
 */
export function getHostUrlForSource(oaiSettings = {}, source = 'custom') {
  const meta = getSourceMeta(source);
  if (meta.urlMode === 'custom_url') {
    return sanitizeEndpointUrl(oaiSettings?.custom_url || '');
  }
  if (meta.urlMode === 'azure_base_url') {
    return sanitizeEndpointUrl(oaiSettings?.azure_base_url || '');
  }
  if (meta.urlMode === 'reverse_proxy') {
    return sanitizeEndpointUrl(oaiSettings?.reverse_proxy || '');
  }
  return '';
}

function resolveEndpointHref(apiPath) {
  const clean = String(apiPath || '').replace(/^\/+/, '');
  const base = globalThis.document?.baseURI;
  if (base && /^(?:https?|tauri|capacitor|app):\/\//i.test(base)) {
    try {
      return new URL(clean, base).href;
    } catch {
      // fall through
    }
  }
  return `/${clean}`;
}

let hostScriptModPromise = null;
let cachedHostScriptMod = null;
let hostOpenAiModPromise = null;
let cachedHostOpenAiMod = null;

function resolveHostBaseHref(doc = globalThis.document) {
  const candidates = [doc?.baseURI, globalThis.location?.href];
  for (const raw of candidates) {
    if (typeof raw === 'string' && /^(?:https?|tauri|capacitor|app):\/\//i.test(raw)) {
      return raw;
    }
  }
  return '';
}

/**
 * 惰性加载酒馆核心 `script.js`（用于读取/同步原生 `online_status`、`setOnlineStatus` 与 `resultCheckStatus`，
 * 让伴侣里的连接/拉取模型/测活与酒馆底栏发送按钮、原生 API 面板状态 100% 实时一致）。
 */
export async function primeHostScriptModule({ doc = globalThis.document } = {}) {
  if (cachedHostScriptMod) return cachedHostScriptMod;
  const base = resolveHostBaseHref(doc);
  if (!base) return null;
  hostScriptModPromise ||= import(new URL('script.js', base).href)
    .catch(() => import(new URL('scripts/script.js', base).href))
    .then(mod => {
      cachedHostScriptMod = mod || null;
      return cachedHostScriptMod;
    })
    .catch(() => {
      hostScriptModPromise = null;
      return null;
    });
  return hostScriptModPromise;
}

export function getCachedHostScriptModule() {
  return cachedHostScriptMod;
}

/**
 * 惰性加载酒馆原生 `scripts/openai.js`（用于同步 `proxies` 运行时数组，
 * 避免 `script.js` 仅序列化模块级 `proxies` 导致同步到连接库的反代预设丢失或报「Proxy preset not found」）。
 */
export async function primeHostOpenAiProxies({ doc = globalThis.document } = {}) {
  if (Array.isArray(cachedHostOpenAiMod?.proxies)) return cachedHostOpenAiMod.proxies;
  const base = resolveHostBaseHref(doc);
  if (!base) return null;
  hostOpenAiModPromise ||= import(new URL('scripts/openai.js', base).href)
    .then(mod => {
      cachedHostOpenAiMod = mod || null;
      return cachedHostOpenAiMod;
    })
    .catch(() => {
      hostOpenAiModPromise = null;
      return null;
    });
  const mod = await hostOpenAiModPromise;
  return Array.isArray(mod?.proxies) ? mod.proxies : null;
}

/**
 * 只读检测酒馆底层真实 API 在线状态（严格对照 `ctx.onlineStatus` / `script.online_status` / 原生状态灯），
 * 防止酒馆处于 `no_connection`（发送按钮被隐藏）时伴侣仍误显绿灯「已就绪」。
 */
export function readHostOnlineStatus({
  getContext = null,
  doc = globalThis.document,
  scriptModule = null,
} = {}) {
  const ctx = getContext?.();
  if (typeof ctx?.onlineStatus === 'string' && ctx.onlineStatus.trim()) {
    const raw = ctx.onlineStatus.trim();
    return {
      known: true,
      connected: raw !== 'no_connection',
      rawStatus: raw,
    };
  }

  const mod = scriptModule || cachedHostScriptMod;
  if (typeof mod?.online_status === 'string' && mod.online_status.trim()) {
    const raw = mod.online_status.trim();
    return {
      known: true,
      connected: raw !== 'no_connection',
      rawStatus: raw,
    };
  }

  const indicator = doc?.querySelector?.('.online_status_indicator');
  if (indicator && indicator.classList) {
    const isOnline = Boolean(indicator.classList.contains('success'));
    return {
      known: true,
      connected: isOnline,
      rawStatus: isOnline ? 'Valid' : 'no_connection',
    };
  }

  return { known: false, connected: true, rawStatus: '' };
}

/**
 * 将伴侣里的连接成功/失败结果同步写回酒馆原生在线状态：
 * - 成功时调用 `setOnlineStatus('Valid')` + `resultCheckStatus()`，立刻点亮原生绿灯并恢复聊天底栏 `#send_but`；
 * - 若运行环境无法动态导入 `script.js`，回退安全更新原生状态指示节点与 `#send_but` 的 `.displayNone`。
 */
export async function syncHostOnlineStatus({
  connected = true,
  label = 'Valid',
  getContext = null,
  doc = globalThis.document,
  scriptModule = null,
} = {}) {
  const nextStatus = connected ? String(label || '').trim() || 'Valid' : 'no_connection';
  const mod = scriptModule || cachedHostScriptMod || (await primeHostScriptModule({ doc }));

  if (typeof mod?.setOnlineStatus === 'function') {
    try {
      mod.setOnlineStatus(nextStatus);
      if (typeof mod.resultCheckStatus === 'function') {
        mod.resultCheckStatus();
      }
      return { ok: true, connected: Boolean(connected), status: nextStatus, via: 'script' };
    } catch {
      // fall through to DOM sync
    }
  }

  // 安全 DOM 兜底（用于老版宿主或离线测试环境）
  if (doc) {
    const indicators = doc.querySelectorAll?.('.online_status_indicator') || [];
    for (const el of indicators) {
      el?.classList?.toggle?.('success', Boolean(connected));
    }
    const texts = doc.querySelectorAll?.('.online_status_text') || [];
    const fallbackOfflineText =
      doc.getElementById?.('API-status-top')?.getAttribute?.('no_connection_text') || 'No connection';
    for (const el of texts) {
      if (el) el.textContent = connected ? nextStatus : fallbackOfflineText;
    }
    const sendBut = doc.getElementById?.('send_but');
    if (sendBut?.classList) {
      sendBut.classList.toggle('displayNone', !connected);
    }
    const ctx = getContext?.();
    if (ctx && 'onlineStatus' in ctx) {
      try {
        ctx.onlineStatus = nextStatus;
      } catch {
        // getter-only context property
      }
    }
  }

  return { ok: Boolean(doc), connected: Boolean(connected), status: nextStatus, via: 'dom' };
}

async function tryRefreshNativeSecretsMemory() {
  const base = globalThis.document?.baseURI;
  if (!base || !/^(?:https?|tauri|capacitor|app):\/\//i.test(base)) return;
  try {
    const secretsMod = await import(new URL('scripts/secrets.js', base).href);
    if (typeof secretsMod?.readSecretState === 'function') {
      await secretsMod.readSecretState();
    }
  } catch {
    // 离线测试或部分宿主版本忽略即可
  }
}

/**
 * 判断当前酒馆 `/api/secrets/read` 返回值是否为低于 1.13.1 的旧版布尔字典（如 `{ api_key_custom: true }`）。
 */
export function isLegacySecretsMap(secretsMap) {
  if (!secretsMap || typeof secretsMap !== 'object') return false;
  const values = Object.values(secretsMap);
  if (values.length === 0) return false;
  return values.some(val => typeof val === 'boolean') && !values.some(val => Array.isArray(val));
}

/**
 * 读取酒馆加密密钥状态字典 (`POST /api/secrets/read`)。
 */
export async function readSecretsMap({ getContext, fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== 'function') return {};
  try {
    const ctx = getContext?.();
    const headers =
      typeof ctx?.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders({ omitContentType: true })
        : {};
    const res = await fetchImpl(resolveEndpointHref('api/secrets/read'), {
      method: 'POST',
      headers,
    });
    if (!res?.ok) return {};
    const data = await res.json();
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

/**
 * 将新输入的密钥安全写入酒馆原生加密保险箱 (`POST /api/secrets/write`)，返回生成的专属 secretId。
 * 温和兼容低于 1.13.1 的旧版酒馆（HTTP 200 纯文本响应、无多密钥 UUID）。
 */
export async function writeStationSecret({
  key,
  value,
  label,
  getContext,
  fetchImpl = globalThis.fetch,
  syncNativeMemory = true,
} = {}) {
  const cleanVal = String(value || '').trim();
  if (!key || !cleanVal || typeof fetchImpl !== 'function') {
    return null;
  }

  const cleanLabel = String(label || 'ST伴侣站子').trim().slice(0, 80) || 'ST伴侣站子';
  const ctx = getContext?.();
  const headers =
    typeof ctx?.getRequestHeaders === 'function'
      ? ctx.getRequestHeaders()
      : { 'Content-Type': 'application/json' };

  const res = await fetchImpl(resolveEndpointHref('api/secrets/write'), {
    method: 'POST',
    headers,
    body: JSON.stringify({ key, value: cleanVal, label: cleanLabel }),
  });

  if (!res?.ok) {
    throw new Error(`密钥保存失败 (HTTP ${res?.status || 'ERR'})`);
  }

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  const id = typeof payload?.id === 'string' ? payload.id.trim() : '';
  if (!id && payload !== null && typeof payload === 'object') {
    throw new Error('酒馆未返回有效的密钥 ID');
  }

  if (syncNativeMemory) {
    await tryRefreshNativeSecretsMemory();
  }

  return id
    ? { id, label: cleanLabel }
    : { id: '', label: cleanLabel, legacySingleKey: true };
}

/**
 * 切换酒馆指定来源下当前激活的密钥 ID (`POST /api/secrets/rotate`)。
 * 旧版酒馆 (`< 1.13.1`) 无 `/api/secrets/rotate` 端点返回 `404` 时静默返回 `false`，保持布尔返回约定不变。
 */
export async function rotateStationSecret({
  key,
  id,
  getContext,
  fetchImpl = globalThis.fetch,
  syncNativeMemory = true,
} = {}) {
  if (!key || !id || typeof fetchImpl !== 'function') return false;
  try {
    const ctx = getContext?.();
    const headers =
      typeof ctx?.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };

    const res = await fetchImpl(resolveEndpointHref('api/secrets/rotate'), {
      method: 'POST',
      headers,
      body: JSON.stringify({ key, id }),
    });

    if (!res?.ok) return false;
    if (syncNativeMemory) {
      await tryRefreshNativeSecretsMemory();
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * 校验某张站子卡片的密钥绑定状态（用于面板实时徽章展示）。
 * 温和兼容低于 1.13.1 的旧版酒馆布尔型 `secretsMap`（如 `{ api_key_custom: true }`）。
 */
export function inspectStationSecretStatus(station, secretsMap = {}) {
  const secretKeyType = resolveSecretKeyForStation(station);
  const rawEntry = secretsMap?.[secretKeyType];

  if (rawEntry === true) {
    return {
      secretKeyType,
      bound: false,
      valid: true,
      active: true,
      missing: false,
      inherited: true,
      legacySingleKey: true,
      secretId: '',
      label: '',
      maskedValue: '',
      statusText: '已存密钥（当前酒馆低于 1.13.1，同类站子共用单密钥）',
    };
  }

  if (rawEntry === false && isLegacySecretsMap(secretsMap)) {
    return {
      secretKeyType,
      bound: false,
      valid: false,
      active: false,
      missing: false,
      inherited: false,
      legacySingleKey: true,
      secretId: '',
      label: '',
      maskedValue: '',
      statusText: '未绑定密钥',
    };
  }

  const list = Array.isArray(rawEntry) ? rawEntry : [];

  if (station?.secretId) {
    const matched = list.find(item => item && item.id === station.secretId);
    if (matched) {
      const maskedVal = maskSecretValueDisplay(matched.value || '');
      const label = sanitizeSecretLabelForDisplay(matched.label || station.secretLabel || '') || '专属密钥';
      const masked = maskedVal && maskedVal !== label ? ` (${maskedVal})` : '';
      return {
        secretKeyType,
        bound: true,
        valid: true,
        active: Boolean(matched.active),
        missing: false,
        inherited: false,
        secretId: matched.id,
        label,
        maskedValue: maskedVal,
        statusText: `已绑定专属密钥：${label}${masked}`,
      };
    }
    return {
      secretKeyType,
      bound: false,
      valid: false,
      active: false,
      missing: true,
      inherited: false,
      secretId: station.secretId,
      label: sanitizeSecretLabelForDisplay(station.secretLabel || ''),
      maskedValue: '',
      statusText: '原绑定密钥已在酒馆中移除，请重新填入密钥',
    };
  }

  const activeFallback = list.find(item => item?.active) || list[0] || null;
  if (activeFallback) {
    const maskedVal = maskSecretValueDisplay(activeFallback.value || '');
    const safeLabel = sanitizeSecretLabelForDisplay(activeFallback.label || '');
    const displayLabel = safeLabel || maskedVal || '已存密钥';
    const suffix = safeLabel && maskedVal && maskedVal !== safeLabel ? ` (${maskedVal})` : '';
    return {
      secretKeyType,
      bound: false,
      valid: true,
      active: Boolean(activeFallback.active),
      missing: false,
      inherited: true,
      secretId: activeFallback.id || '',
      label: safeLabel,
      maskedValue: maskedVal,
      statusText: `复用酒馆当前密钥：${displayLabel}${suffix}`,
    };
  }

  return {
    secretKeyType,
    bound: false,
    valid: false,
    active: false,
    missing: false,
    inherited: false,
    secretId: '',
    label: '',
    maskedValue: '',
    statusText: '未绑定密钥',
  };
}

function findSecretMetaById(secretsMap, secretId) {
  if (!secretId || !secretsMap || typeof secretsMap !== 'object') return null;
  for (const [keyType, entries] of Object.entries(secretsMap)) {
    if (!Array.isArray(entries)) continue;
    const hit = entries.find(item => item?.id === secretId);
    if (hit) {
      return { keyType, id: hit.id, label: hit.label || '' };
    }
  }
  return null;
}

export function guessFriendlyStationName(source, url, fallbackLabel = '') {
  const meta = getSourceMeta(source);
  if (fallbackLabel && !/^\d{1,4}[/-]\d{1,2}/.test(fallbackLabel)) {
    return fallbackLabel.slice(0, 40);
  }
  if (url) {
    try {
      const parsed = new URL(url);
      const host = (parsed.host || parsed.hostname || '').replace(/^www\./i, '');
      if (host) {
        return (source === 'custom' ? host : `${meta.shortLabel} · ${host}`).slice(0, 40);
      }
    } catch {
      // ignore
    }
  }
  return meta.shortLabel;
}

/**
 * 从酒馆当前生效的 `ctx.chatCompletionSettings` 生成一张站子卡片。
 */
export function buildStationFromCurrentHost(ctx, secretsMap = {}) {
  const oai = ctx?.chatCompletionSettings || {};
  const rawSource = typeof oai.chat_completion_source === 'string' ? oai.chat_completion_source.trim() : 'custom';
  const parsed = parseStationSourceSelectValue(rawSource);
  const source = parsed.source;
  const rawCustomFmt =
    typeof oai.custom_api_format === 'string' && CUSTOM_API_FORMATS.includes(oai.custom_api_format.trim())
      ? oai.custom_api_format.trim()
      : '';
  const customApiFormat =
    source === 'custom'
      ? parsed.customApiFormat && parsed.customApiFormat !== 'openai_compat'
        ? parsed.customApiFormat
        : rawCustomFmt || 'openai_compat'
      : '';
  const vertexAuthMode = oai.vertexai_auth_mode === 'full' ? 'full' : 'express';
  const secretKeyType = resolveDefaultSecretKey(source, vertexAuthMode);
  const url = getHostUrlForSource(oai, source);
  const model = getHostModelForSource(oai, source);

  const secretEntries = Array.isArray(secretsMap?.[secretKeyType]) ? secretsMap[secretKeyType] : [];
  const activeSecret = secretEntries.find(item => item?.active) || secretEntries[0] || null;

  return normalizeApiStation({
    id: generateStationId(),
    name: guessFriendlyStationName(source, url, activeSecret?.label || ''),
    source,
    customApiFormat,
    url,
    secretKeyType,
    secretId: activeSecret?.id || '',
    secretLabel: activeSecret?.label || '',
    model,
    favoriteModels: model ? [model] : [],
    cachedModels: [],
    postProcessing: oai.custom_prompt_post_processing || '',
    vertexAuthMode,
    vertexRegion: oai.vertexai_region || 'global',
    vertexProjectId: oai.vertexai_express_project_id || '',
  });
}

function resolveProfileChatSource(profileApi, ctx) {
  const key = String(profileApi || '').trim().toLowerCase();
  if (!key) return null;
  if (Object.prototype.hasOwnProperty.call(CUSTOM_SOURCE_VARIANT_TO_FORMAT, key)) {
    return 'custom';
  }
  const fromHostMap = ctx?.CONNECT_API_MAP?.[key];
  if (fromHostMap) {
    if (fromHostMap.selected === 'openai' && fromHostMap.source && API_SOURCES[fromHostMap.source]) {
      return fromHostMap.source;
    }
    return null;
  }
  const aliased = SLASH_API_SOURCE_ALIASES[key] || key;
  return API_SOURCES[aliased] ? aliased : null;
}

function resolveProfileCustomFormat(record, source) {
  if (source !== 'custom') return '';
  const explicit = String(record?.['custom-api-format'] || '').trim();
  if (explicit && CUSTOM_API_FORMATS.includes(explicit)) return explicit;
  const apiKey = String(record?.api || '').trim().toLowerCase();
  return CUSTOM_SOURCE_VARIANT_TO_FORMAT[apiKey] || 'openai_compat';
}

/**
 * 从酒馆原生 `extensionSettings.connectionManager.profiles` 与 TauriTavern `modelTargets` 提取所有聊天补全配置（保留 secret-id 与 custom-api-format）。
 */
export function extractStationsFromConnectionProfiles(ctx, secretsMap = {}) {
  const cm = ctx?.extensionSettings?.connectionManager;
  const profiles = Array.isArray(cm?.profiles) ? cm.profiles : [];
  const modelTargets = Array.isArray(cm?.modelTargets) ? cm.modelTargets : [];
  if (profiles.length === 0 && modelTargets.length === 0) return [];

  const proxies = Array.isArray(ctx?.chatCompletionSettings?.proxies)
    ? ctx.chatCompletionSettings.proxies
    : [];
  const extracted = [];

  const pushRecord = (p, idx, idPrefix) => {
    if (!p || typeof p !== 'object') return;
    if (p.mode && p.mode !== 'cc') return;

    const source = resolveProfileChatSource(p.api, ctx);
    if (!source) return;
    const customApiFormat = resolveProfileCustomFormat(p, source);

    let url = typeof p['api-url'] === 'string' ? p['api-url'].trim() : '';
    if (!url && typeof p.proxy === 'string' && p.proxy.trim() && p.proxy !== 'None') {
      const matchedProxy = proxies.find(pr => pr && pr.name === p.proxy);
      if (matchedProxy?.url) {
        url = String(matchedProxy.url).trim();
      }
    }

    const secretId =
      typeof p['secret-id'] === 'string' && p['secret-id'].trim()
        ? p['secret-id'].trim()
        : typeof p.secretRef?.id === 'string'
          ? p.secretRef.id.trim()
          : '';
    const secretHit = findSecretMetaById(secretsMap, secretId);
    const refKey = typeof p.secretRef?.key === 'string' ? p.secretRef.key.trim() : '';
    const model = typeof p.model === 'string' ? p.model.trim() : '';

    extracted.push(
      normalizeApiStation(
        {
          id: `${idPrefix}${String(p.id || idx + 1).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`,
          name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : guessFriendlyStationName(source, url),
          source,
          customApiFormat,
          url,
          secretKeyType: secretHit?.keyType || refKey || resolveDefaultSecretKey(source, 'express'),
          secretId,
          secretLabel: secretHit?.label || String(p.secretRef?.labelSnapshot || '').trim(),
          model,
          favoriteModels: model ? [model] : [],
          postProcessing: typeof p['prompt-post-processing'] === 'string' ? p['prompt-post-processing'] : '',
        },
        idx,
      ),
    );
  };

  for (let i = 0; i < modelTargets.length; i += 1) {
    pushRecord(modelTargets[i], i, 'ttm_');
  }
  for (let i = 0; i < profiles.length; i += 1) {
    pushRecord(profiles[i], i, 'cm_');
  }

  return extracted;
}

function stationFingerprint(st) {
  const fmt = st.source === 'custom' ? st.customApiFormat || 'openai_compat' : '';
  return `${st.source}|${fmt}|${(st.url || '').replace(/\/+$/, '').toLowerCase()}|${st.secretId || ''}`;
}

/**
 * 首次智能接管或增量导入酒馆已有连接：
 * - 若现有 `existingStations` 为空，优先接管当前活跃设置，并合并导入 `connectionManager.modelTargets / profiles`；
 * - 若已有站子，则增量合并不重复的新配置（不覆盖用户已编辑的站子）。
 */
export function mergeImportedStations({ existingStations = [], ctx, secretsMap = {} } = {}) {
  const nextList = existingStations.map((st, idx) => normalizeApiStation(st, idx));
  const seenIds = new Set(nextList.map(st => st.id));
  for (const st of nextList) {
    const managedPid = buildManagedConnectionProfileId(st.id);
    seenIds.add(`cm_${managedPid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`);
    const managedTid = buildManagedModelTargetId(st.id);
    seenIds.add(`ttm_${managedTid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`);
  }
  const seenPrints = new Set(nextList.map(stationFingerprint));
  let addedCount = 0;

  const tryPush = candidate => {
    if (!candidate) return;
    const fp = stationFingerprint(candidate);
    if (seenIds.has(candidate.id) || seenPrints.has(fp)) return;
    seenIds.add(candidate.id);
    seenPrints.add(fp);
    nextList.push(candidate);
    addedCount += 1;
  };

  // 当前宿主连接始终作为首优候选
  const currentHostStation = buildStationFromCurrentHost(ctx, secretsMap);
  tryPush(currentHostStation);

  // 合并原生 Connection Manager 里的聊天补全档案
  const cmStations = extractStationsFromConnectionProfiles(ctx, secretsMap);
  for (const item of cmStations) {
    tryPush(item);
  }

  return {
    stations: nextList,
    addedCount,
    currentHostStation,
  };
}

function dispatchDomEvent(el, eventName, root = globalThis) {
  if (!el || typeof el.dispatchEvent !== 'function') return;
  const EventCtor = root?.Event || globalThis.Event;
  if (typeof EventCtor === 'function') {
    el.dispatchEvent(new EventCtor(eventName, { bubbles: true }));
  }
}

function syncSelect2Visual(selectEl, value, root = globalThis) {
  if (!selectEl) return;
  const jq = root?.jQuery || root?.$ || globalThis.jQuery || globalThis.$;
  if (typeof jq !== 'function') return;
  const isRealDomEl = typeof root?.HTMLElement === 'function' ? selectEl instanceof root.HTMLElement : true;
  if (!isRealDomEl && !selectEl.__stmAllowJquerySync) return;
  try {
    const $el = jq(selectEl);
    $el?.val?.(value);
    if ($el?.data?.('select2') || selectEl.classList?.contains?.('select2-hidden-accessible')) {
      $el.trigger?.('change.select2');
    }
  } catch {
    // ignore host jQuery / select2 errors
  }
}

function collectSelectOptionNodes(selectEl) {
  if (!selectEl) return [];
  const queried =
    typeof selectEl.querySelectorAll === 'function'
      ? Array.from(selectEl.querySelectorAll('option'))
      : [];
  return queried.length > 0 ? queried : Array.from(selectEl.options || []);
}

function ensureSelectOptionAndValue(
  doc,
  selectEl,
  value,
  root = globalThis,
  { forceDispatch = false, silent = false } = {},
) {
  if (!selectEl) return false;
  const strVal = String(value ?? '');
  const optNodes = collectSelectOptionNodes(selectEl);
  if (strVal) {
    const exists = optNodes.some(opt => opt && opt.value === strVal);
    if (!exists && doc && typeof doc.createElement === 'function') {
      const opt = doc.createElement('option');
      opt.value = strVal;
      opt.textContent = strVal;
      if (typeof selectEl.appendChild === 'function') {
        selectEl.appendChild(opt);
      } else if (Array.isArray(selectEl.options)) {
        selectEl.options.push(opt);
      }
      optNodes.push(opt);
    }
  }
  for (const opt of optNodes) {
    if (opt && 'selected' in opt) {
      opt.selected = String(opt.value ?? '') === strVal;
    }
  }
  const changed = String(selectEl.value ?? '') !== strVal;
  selectEl.value = strVal;
  syncSelect2Visual(selectEl, strVal, root);
  if (!silent && (changed || forceDispatch)) {
    dispatchDomEvent(selectEl, 'change', root);
  }
  return changed || forceDispatch;
}

const STM_HOST_PROXY_PREFIX = '[ST伴侣] ';
const STM_MANAGED_PROFILE_PREFIX = 'stm-profile-';
const STM_MANAGED_MODEL_TARGET_PREFIX = 'stm-';
const TT_MODEL_TARGET_KIND = 'tauritavern.modelTarget';
const TT_REVERSE_PROXY_SOURCES = new Set([
  'openai',
  'claude',
  'makersuite',
  'vertexai',
  'deepseek',
  'moonshot',
  'zai',
  'xai',
]);
const DEFAULT_PROFILE_EXCLUDE_FIELDS = Object.freeze([
  'preset',
  'stop-strings',
  'start-reply-with',
  'reasoning-template',
  'regex-preset',
]);

function normalizeManagedSlug(stationId, maxLen = 64) {
  const cleaned = String(stationId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return cleaned || 'default';
}

export function buildManagedConnectionProfileId(stationId) {
  return `${STM_MANAGED_PROFILE_PREFIX}${normalizeManagedSlug(stationId, 64)}`;
}

export function buildManagedModelTargetId(stationId) {
  return `${STM_MANAGED_MODEL_TARGET_PREFIX}${normalizeManagedSlug(stationId, 72)}`;
}

export function buildHostProxyPresetName(stationId) {
  return `${STM_HOST_PROXY_PREFIX}${String(stationId || '').trim()}`;
}

function ensureUniqueConnectionName(list, baseName, ignoreIndex = -1) {
  const cleanBase = String(baseName || '').trim() || 'SillyTavern 伴侣连接';
  const taken = new Set();
  for (let i = 0; i < list.length; i += 1) {
    if (i === ignoreIndex) continue;
    const item = list[i];
    if (item && typeof item.name === 'string' && item.name.trim()) {
      taken.add(item.name.trim());
    }
  }
  if (!taken.has(cleanBase) && cleanBase !== '<None>') return cleanBase;
  const tagged = `${cleanBase} (伴侣)`;
  if (!taken.has(tagged)) return tagged;
  let seq = 2;
  while (taken.has(`${cleanBase} (伴侣 ${seq})`)) seq += 1;
  return `${cleanBase} (伴侣 ${seq})`;
}

function upsertProxyEntryInArray(arr, entry) {
  if (!Array.isArray(arr) || !entry?.name) return;
  const hit = arr.find(item => item && item.name === entry.name);
  if (hit) {
    hit.url = entry.url;
    if (typeof entry.password === 'string' && (!hit.password || entry.password)) {
      hit.password = entry.password;
    }
  } else {
    arr.push({ name: entry.name, url: entry.url, password: entry.password || '' });
  }
}

function ensureHostProxyPresetOptionInDom(doc, presetName) {
  const selectEl = doc?.getElementById?.('openai_proxy_preset');
  if (!selectEl || !presetName || typeof doc?.createElement !== 'function') return;
  const options = Array.from(selectEl.options || []);
  if (options.some(opt => opt && opt.value === presetName)) return;
  const opt = doc.createElement('option');
  opt.value = presetName;
  opt.textContent = presetName;
  if (typeof selectEl.appendChild === 'function') {
    selectEl.appendChild(opt);
  } else if (Array.isArray(selectEl.options)) {
    selectEl.options.push(opt);
  }
}

function ensureHostProxyPresetForStation(oai, station, { doc = null, hostProxies = null } = {}) {
  const meta = getSourceMeta(station?.source);
  if (meta.urlMode !== 'reverse_proxy' || !station?.url) return '';
  if (!oai || typeof oai !== 'object') return '';
  if (!Array.isArray(oai.proxies)) {
    oai.proxies = [{ name: 'None', url: '', password: '' }];
  }
  const slotName = buildHostProxyPresetName(station.id);
  const cleanUrl = station.url.replace(/\/+$/, '').toLowerCase();
  const liveList = Array.isArray(hostProxies) ? hostProxies : null;

  const findBySlot = arr => (Array.isArray(arr) ? arr.find(item => item && item.name === slotName) : null);
  const findByUrl = arr =>
    Array.isArray(arr)
      ? arr.find(
          item =>
            item &&
            item.name &&
            item.name !== 'None' &&
            typeof item.url === 'string' &&
            item.url.trim().replace(/\/+$/, '').toLowerCase() === cleanUrl,
        )
      : null;

  const existingSlot = findBySlot(liveList) || findBySlot(oai.proxies);
  if (existingSlot) {
    const entry = {
      name: existingSlot.name,
      url: station.url,
      password: typeof existingSlot.password === 'string' ? existingSlot.password : '',
    };
    upsertProxyEntryInArray(oai.proxies, entry);
    if (liveList && liveList !== oai.proxies) {
      upsertProxyEntryInArray(liveList, entry);
    }
    ensureHostProxyPresetOptionInDom(doc, entry.name);
    return entry.name;
  }

  const existingByUrl = findByUrl(liveList) || findByUrl(oai.proxies);
  if (existingByUrl) {
    const entry = {
      name: existingByUrl.name,
      url: existingByUrl.url,
      password: typeof existingByUrl.password === 'string' ? existingByUrl.password : '',
    };
    upsertProxyEntryInArray(oai.proxies, entry);
    if (liveList && liveList !== oai.proxies) {
      upsertProxyEntryInArray(liveList, entry);
    }
    ensureHostProxyPresetOptionInDom(doc, entry.name);
    return entry.name;
  }

  const hostReverseUrl = String(oai.reverse_proxy || '').trim().replace(/\/+$/, '').toLowerCase();
  const inheritedPwd =
    hostReverseUrl && hostReverseUrl === cleanUrl && typeof oai.proxy_password === 'string'
      ? oai.proxy_password
      : '';
  const created = { name: slotName, url: station.url, password: inheritedPwd };
  upsertProxyEntryInArray(oai.proxies, created);
  if (liveList && liveList !== oai.proxies) {
    upsertProxyEntryInArray(liveList, created);
  }
  ensureHostProxyPresetOptionInDom(doc, slotName);
  return slotName;
}

function syncNativeConnectionProfilesSelect(
  doc,
  profiles = [],
  { modelTargets = [], hasModelTargets = false, removedProfileIds = [] } = {},
) {
  const selectEl = doc?.getElementById?.('connection_profiles');
  if (!selectEl || typeof doc?.createElement !== 'function') return;

  const removedSet = new Set(removedProfileIds);
  const optgroups = Array.from(selectEl.querySelectorAll?.('optgroup') || []);

  if (hasModelTargets || optgroups.length > 0) {
    let profileGroup = null;
    let modelGroup = null;
    for (const grp of optgroups) {
      const firstOptVal = String(grp?.children?.[0]?.value || grp?.options?.[0]?.value || '');
      const lbl = String(grp?.label || '').toLowerCase();
      if (firstOptVal.startsWith('modelTarget:') || /\bmodels?\b|模型/.test(lbl)) {
        modelGroup = grp;
      } else if (firstOptVal.startsWith('profile:') || /profile|连接配置/.test(lbl)) {
        profileGroup = grp;
      }
    }

    const syncGroup = (groupEl, fallbackLabel, items, valuePrefix, removeIds) => {
      if (removeIds && removeIds.size > 0 && groupEl) {
        const children = Array.from(groupEl.children || []);
        for (const child of children) {
          const val = String(child?.value || '');
          const rawId = val.startsWith(valuePrefix) ? val.slice(valuePrefix.length) : val;
          if (removeIds.has(rawId)) {
            child.remove?.();
          }
        }
        if ((groupEl.children?.length || 0) === 0 && items.length === 0) {
          groupEl.remove?.();
          return;
        }
      }
      if (!Array.isArray(items) || items.length === 0) return;
      let targetGroup = groupEl;
      if (!targetGroup) {
        targetGroup = doc.createElement('optgroup');
        targetGroup.label = fallbackLabel;
        selectEl.appendChild?.(targetGroup);
      }
      const existing = Array.from(targetGroup.children || []);
      const byVal = new Map(existing.map(opt => [opt.value, opt]));
      for (const item of items) {
        if (!item?.id || !item?.name) continue;
        const val = `${valuePrefix}${item.id}`;
        const hit = byVal.get(val);
        if (hit) {
          if (hit.textContent !== item.name) hit.textContent = item.name;
        } else {
          const opt = doc.createElement('option');
          opt.value = val;
          opt.textContent = item.name;
          targetGroup.appendChild?.(opt);
        }
      }
    };

    syncGroup(profileGroup, 'Connection Profiles', profiles, 'profile:', removedSet);
    if (hasModelTargets) {
      syncGroup(modelGroup, 'Models', modelTargets, 'modelTarget:', null);
    }
    return;
  }

  const existingOptions = Array.from(selectEl.options || []);
  const byValue = new Map(existingOptions.map(opt => [opt.value, opt]));
  for (const rid of removedSet) {
    const stale = byValue.get(rid);
    stale?.remove?.();
  }
  for (const p of profiles) {
    if (!p?.id || !p?.name) continue;
    const hit = byValue.get(p.id);
    if (hit) {
      if (hit.textContent !== p.name) hit.textContent = p.name;
    } else {
      const opt = doc.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      selectEl.appendChild?.(opt);
    }
  }
}

/**
 * 将伴侣站子同步写入酒馆原生 Connection Manager 连接库：
 * 1. TauriTavern 环境下默认仅写入 `extensionSettings.connectionManager.modelTargets`（「模型」分组，单份不重复、零预设弹窗、供 TT AI 自查助手与原生切模型直接调用），并可按需传入 `includeProfiles: true` 同时写入传统 `profiles`；
 * 2. 标准 SillyTavern 环境下写入 `extensionSettings.connectionManager.profiles`（自动 exclude 预设字段防覆盖当前对话预设）；
 * 3. 反代类渠道自动同步注册代理预设到 `openai.js` 运行时 `proxies` 数组、`oai.proxies` 与 `#openai_proxy_preset` 下拉框，彻底消除「Proxy preset not found」报错；
 * 4. `onlyExistingManaged: true` 时仅刷新之前已同步过的条目，绝不擅自写入未同步过的站子。
 */
export async function syncStationsToHostConnectionLibrary(
  stations,
  {
    getContext,
    secretsMap = {},
    doc = globalThis.document,
    root = globalThis,
    onlyExistingManaged = false,
    includeProfiles = undefined,
    includeModelTargets = undefined,
    pruneManagedProfiles = undefined,
    hostProxies = undefined,
  } = {},
) {
  const ctx = getContext?.();
  if (!ctx?.extensionSettings || typeof ctx.extensionSettings !== 'object') {
    return {
      ok: false,
      syncedCount: 0,
      createdProfiles: 0,
      updatedProfiles: 0,
      prunedProfiles: 0,
      createdModelTargets: 0,
      updatedModelTargets: 0,
      skippedNoModel: 0,
      hasModelTargets: false,
    };
  }

  const list = Array.isArray(stations) ? stations : stations ? [stations] : [];
  const existingCm = ctx.extensionSettings.connectionManager;
  const hasModelTargets = hostSupportsModelTargets({ getContext, root });
  const shouldWriteModelTargets =
    typeof includeModelTargets === 'boolean' ? Boolean(includeModelTargets && hasModelTargets) : hasModelTargets;
  const shouldWriteProfiles =
    typeof includeProfiles === 'boolean' ? includeProfiles : !hasModelTargets;
  const shouldPruneManagedProfiles =
    typeof pruneManagedProfiles === 'boolean'
      ? pruneManagedProfiles
      : Boolean(hasModelTargets && !shouldWriteProfiles && !onlyExistingManaged);

  if (onlyExistingManaged) {
    const hasAnyProfiles = Array.isArray(existingCm?.profiles) && existingCm.profiles.length > 0;
    const hasAnyTargets = Array.isArray(existingCm?.modelTargets) && existingCm.modelTargets.length > 0;
    if (!hasAnyProfiles && !hasAnyTargets) {
      return {
        ok: true,
        syncedCount: 0,
        createdProfiles: 0,
        updatedProfiles: 0,
        prunedProfiles: 0,
        createdModelTargets: 0,
        updatedModelTargets: 0,
        skippedNoModel: 0,
        hasModelTargets,
      };
    }
  }

  if (!ctx.extensionSettings.connectionManager || typeof ctx.extensionSettings.connectionManager !== 'object') {
    ctx.extensionSettings.connectionManager = { profiles: [], selectedProfile: null };
  }
  const cm = ctx.extensionSettings.connectionManager;
  if (!Array.isArray(cm.profiles)) cm.profiles = [];
  if (hasModelTargets && !Array.isArray(cm.modelTargets)) cm.modelTargets = [];

  const oai = ctx.chatCompletionSettings;
  const customFormatSupported = hostSupportsCustomApiFormats({ getContext, doc, root });
  const liveHostProxies = Array.isArray(hostProxies)
    ? hostProxies
    : await primeHostOpenAiProxies({ doc });

  let syncedCount = 0;
  let createdProfiles = 0;
  let updatedProfiles = 0;
  let prunedProfiles = 0;
  let createdModelTargets = 0;
  let updatedModelTargets = 0;
  let skippedNoModel = 0;
  const removedProfileIds = [];

  for (let i = 0; i < list.length; i += 1) {
    const station = normalizeApiStation(list[i], i);
    const effectiveModel = String(station.model || station.favoriteModels?.[0] || '').trim();
    if (!effectiveModel) {
      skippedNoModel += 1;
      continue;
    }

    const managedProfileId = buildManagedConnectionProfileId(station.id);
    const managedTargetId = buildManagedModelTargetId(station.id);
    const cmOriginId = station.id.startsWith('cm_') ? station.id.slice(3) : '';
    const ttmOriginId = station.id.startsWith('ttm_') ? station.id.slice(4) : '';

    const profileIdx = cm.profiles.findIndex(
      p => p && (p.id === managedProfileId || (cmOriginId && p.id === cmOriginId)),
    );
    const targetIdx = hasModelTargets
      ? cm.modelTargets.findIndex(
          t => t && (t.id === managedTargetId || (ttmOriginId && t.id === ttmOriginId)),
        )
      : -1;

    if (onlyExistingManaged && profileIdx < 0 && targetIdx < 0) {
      continue;
    }

    const meta = getSourceMeta(station.source);
    const secStatus = inspectStationSecretStatus(station, secretsMap);
    const effectiveSecretId = String(secStatus.secretId || station.secretId || '').trim();
    const effectiveSecretKey = String(
      secStatus.secretKeyType || resolveSecretKeyForStation(station) || '',
    ).trim();
    const effectiveSecretLabel = String(secStatus.secretLabel || station.secretLabel || '').trim();
    const proxyPresetName = ensureHostProxyPresetForStation(oai, station, {
      doc,
      hostProxies: liveHostProxies,
    });
    const effectiveCustomFmt =
      station.source === 'custom' ? station.customApiFormat || 'openai_compat' : '';

    let apiUrl = '';
    if (meta.urlMode === 'custom_url' || meta.urlMode === 'azure_base_url') {
      apiUrl = station.url || '';
    } else if (station.source === 'vertexai' && station.vertexRegion) {
      apiUrl = station.vertexRegion;
    }

    let touchedStation = false;

    // 1. 写入 / 更新标准 SillyTavern Connection Manager Profile
    const writeProfileHere = onlyExistingManaged ? profileIdx >= 0 : shouldWriteProfiles;
    if (writeProfileHere) {
      const prevProfile = profileIdx >= 0 ? { ...cm.profiles[profileIdx] } : null;
      const profileName = ensureUniqueConnectionName(cm.profiles, station.name, profileIdx);
      const nextProfile = {
        id: prevProfile?.id || managedProfileId,
        mode: 'cc',
        name: profileName,
        api: station.source,
        model: effectiveModel,
        exclude: Array.isArray(prevProfile?.exclude)
          ? [...prevProfile.exclude]
          : [...DEFAULT_PROFILE_EXCLUDE_FIELDS],
      };
      if (effectiveCustomFmt && (customFormatSupported || effectiveCustomFmt !== 'openai_compat')) {
        nextProfile['custom-api-format'] = effectiveCustomFmt;
      }
      if (apiUrl) nextProfile['api-url'] = apiUrl;
      if (effectiveSecretId) nextProfile['secret-id'] = effectiveSecretId;
      if (proxyPresetName) nextProfile.proxy = proxyPresetName;
      if (station.postProcessing) nextProfile['prompt-post-processing'] = station.postProcessing;

      if (profileIdx >= 0) {
        cm.profiles[profileIdx] = nextProfile;
        updatedProfiles += 1;
        try {
          if (ctx.eventTypes?.CONNECTION_PROFILE_UPDATED) {
            await ctx.eventSource?.emit?.(
              ctx.eventTypes.CONNECTION_PROFILE_UPDATED,
              prevProfile,
              nextProfile,
            );
          }
        } catch {
          // ignore host listener errors
        }
      } else {
        cm.profiles.push(nextProfile);
        createdProfiles += 1;
        try {
          if (ctx.eventTypes?.CONNECTION_PROFILE_CREATED) {
            await ctx.eventSource?.emit?.(ctx.eventTypes.CONNECTION_PROFILE_CREATED, nextProfile);
          }
        } catch {
          // ignore host listener errors
        }
      }
      touchedStation = true;
    }

    // 2. 在 TauriTavern 环境下同步写入 / 更新 `tauritavern.modelTarget`
    const writeTargetHere =
      hasModelTargets && (onlyExistingManaged ? targetIdx >= 0 : shouldWriteModelTargets);
    if (writeTargetHere) {
      const prevTarget = targetIdx >= 0 ? { ...cm.modelTargets[targetIdx] } : null;
      const targetName = ensureUniqueConnectionName(cm.modelTargets, station.name, targetIdx);
      const nextTarget = {
        schemaVersion: 1,
        kind: TT_MODEL_TARGET_KIND,
        id: prevTarget?.id || managedTargetId,
        mode: 'cc',
        name: targetName,
        api: station.source,
        model: effectiveModel,
      };
      if (station.source === 'custom') {
        nextTarget['custom-api-format'] = effectiveCustomFmt || 'openai_compat';
        if (station.url) nextTarget['api-url'] = station.url;
      } else if (station.source === 'vertexai' && station.vertexRegion) {
        nextTarget['api-url'] = station.vertexRegion;
      } else if (meta.urlMode === 'azure_base_url' && station.url) {
        nextTarget['api-url'] = station.url;
      }
      if (TT_REVERSE_PROXY_SOURCES.has(station.source) && proxyPresetName) {
        nextTarget.proxy = proxyPresetName;
      }
      if (effectiveSecretKey && effectiveSecretId) {
        nextTarget.secretRef = {
          key: effectiveSecretKey,
          id: effectiveSecretId,
          ...(effectiveSecretLabel ? { labelSnapshot: effectiveSecretLabel } : {}),
        };
      }

      if (targetIdx >= 0) {
        cm.modelTargets[targetIdx] = nextTarget;
        updatedModelTargets += 1;
        try {
          if (ctx.eventTypes?.MODEL_TARGET_UPDATED) {
            await ctx.eventSource?.emit?.(ctx.eventTypes.MODEL_TARGET_UPDATED, prevTarget, nextTarget);
          }
        } catch {
          // ignore host listener errors
        }
      } else {
        cm.modelTargets.push(nextTarget);
        createdModelTargets += 1;
        try {
          if (ctx.eventTypes?.MODEL_TARGET_CREATED) {
            await ctx.eventSource?.emit?.(ctx.eventTypes.MODEL_TARGET_CREATED, nextTarget);
          }
        } catch {
          // ignore host listener errors
        }
      }
      touchedStation = true;
    }

    if (touchedStation) syncedCount += 1;
  }

  // 在 TT 仅同步「模型」模式时，自动清理此前由伴侣生成的重复 `stm-profile-*`（绝不触碰用户自建的连接配置）
  if (shouldPruneManagedProfiles && Array.isArray(cm.profiles) && cm.profiles.length > 0) {
    const kept = [];
    for (const p of cm.profiles) {
      if (p && typeof p.id === 'string' && p.id.startsWith(STM_MANAGED_PROFILE_PREFIX)) {
        prunedProfiles += 1;
        removedProfileIds.push(p.id);
        if (cm.selectedProfile === p.id) cm.selectedProfile = null;
        if (cm.selectedItem?.kind === 'profile' && cm.selectedItem?.id === p.id) {
          cm.selectedItem = null;
        }
        try {
          if (ctx.eventTypes?.CONNECTION_PROFILE_DELETED) {
            await ctx.eventSource?.emit?.(ctx.eventTypes.CONNECTION_PROFILE_DELETED, p);
          }
        } catch {
          // ignore host listener errors
        }
      } else {
        kept.push(p);
      }
    }
    if (prunedProfiles > 0) {
      cm.profiles = kept;
    }
  }

  if (syncedCount > 0 || prunedProfiles > 0) {
    syncNativeConnectionProfilesSelect(doc, cm.profiles, {
      modelTargets: hasModelTargets ? cm.modelTargets : [],
      hasModelTargets,
      removedProfileIds,
    });
    ctx.saveSettingsDebounced?.();
  }

  return {
    ok: true,
    syncedCount,
    createdProfiles,
    updatedProfiles,
    prunedProfiles,
    createdModelTargets,
    updatedModelTargets,
    skippedNoModel,
    hasModelTargets,
  };
}

function findMatchingHostProxyPassword(oai, station) {
  if (!oai || !station?.url || !Array.isArray(oai.proxies)) return null;
  const exactName = buildHostProxyPresetName(station.id);
  const byId = oai.proxies.find(item => item && item.name === exactName);
  if (byId && typeof byId.password === 'string') {
    return byId.password;
  }
  const cleanTargetUrl = station.url.replace(/\/+$/, '').toLowerCase();
  const byUrl = oai.proxies.find(
    item =>
      item &&
      typeof item.url === 'string' &&
      item.url.trim().replace(/\/+$/, '').toLowerCase() === cleanTargetUrl &&
      typeof item.password === 'string' &&
      item.password.length > 0,
  );
  return byUrl ? byUrl.password : null;
}

/**
 * 酒馆底层 `chat-completions.js` 在 `reverse_proxy` 非空时不读取 `secrets.json`，而只读取 `oai_settings.proxy_password`。
 * 为使 Claude / AI Studio / Vertex / DeepSeek 等原生格式反代 100% 通畅且不在 `st_mate` 落盘任何明文，
 * 将反代凭据同步维护在酒馆原生自身的 `oai_settings.proxies` 槽位中，切站子时自动还原对应的 `proxy_password`。
 */
export function syncReverseProxyCredentialToHost(
  station,
  rawSecret,
  { getContext, doc = globalThis.document, root = globalThis } = {},
) {
  const cleanVal = String(rawSecret || '').trim();
  const meta = getSourceMeta(station?.source);
  if (!station || meta.urlMode !== 'reverse_proxy' || !station.url || !cleanVal) {
    return false;
  }
  const ctx = getContext?.();
  const oai = ctx?.chatCompletionSettings;
  if (!oai || typeof oai !== 'object') return false;

  if (!Array.isArray(oai.proxies)) {
    oai.proxies = [{ name: 'None', url: '', password: '' }];
  }
  const slotName = buildHostProxyPresetName(station.id);
  const existingIdx = oai.proxies.findIndex(item => item && item.name === slotName);
  const nextEntry = { name: slotName, url: station.url, password: cleanVal };
  if (existingIdx >= 0) {
    oai.proxies[existingIdx] = nextEntry;
  } else {
    oai.proxies.push(nextEntry);
  }
  oai.proxy_password = cleanVal;

  const proxyPwdInput = doc?.getElementById?.('openai_proxy_access_key');
  if (proxyPwdInput && proxyPwdInput.value !== cleanVal) {
    proxyPwdInput.value = cleanVal;
    dispatchDomEvent(proxyPwdInput, 'input', root);
  }
  ctx?.saveSettingsDebounced?.();
  return true;
}

/**
 * 将站子配置精准同步到酒馆 `ctx.chatCompletionSettings` 与对应原生表单节点。
 * 铁律：
 * 1. 严禁修改 `preset_settings_openai` 或触发 `#settings_preset_openai` 预设切换；
 * 2. 先锁死 URL 与目标模型字段，再按需触发 `#chat_completion_source` change，最后二次补齐 `<option>` 并复核模型与地址，
 *    确保原生 `toggleChatCompletionForms` / `getStatusOpen` 绝不会吞空或覆盖刚设置的 `custom_url` 与 `custom_model`。
 */
export function applyStationToHost(station, { getContext, doc = globalThis.document, root = globalThis } = {}) {
  if (!station) return false;
  const ctx = getContext?.();
  const oai = ctx?.chatCompletionSettings;
  const meta = getSourceMeta(station.source);
  const preservedPreset = oai ? oai.preset_settings_openai : undefined;
  const targetUrl = station.url || '';
  const targetModel = String(station.model || '').trim();

  // 1. 确保主 API 切至聊天补全 ('openai')
  const mainApiSelect = doc?.getElementById?.('main_api');
  if (mainApiSelect && mainApiSelect.value !== 'openai') {
    ensureSelectOptionAndValue(doc, mainApiSelect, 'openai', root);
  }

  // 2. 先写入地址、反代密码槽、Vertex 参数、后处理与目标模型字段（确保后续 source change 读取到新值）
  let matchedProxyPwd = null;
  if (oai && typeof oai === 'object') {
    if (meta.urlMode === 'custom_url') {
      oai.custom_url = targetUrl;
      if (station.source === 'custom' && (isOpenCodeEndpoint(targetUrl) || openCodeLearnedUrls.has(normalizeOpenCodeUrlKey(targetUrl)))) {
        const nextHeaders = resolveCustomIncludeHeaders(station, oai, {
          sessionKey: `host:${station.id || targetUrl}`,
        });
        if (nextHeaders !== (oai.custom_include_headers || '')) {
          oai.custom_include_headers = nextHeaders;
          const headersInput = doc?.getElementById?.('custom_include_headers');
          if (headersInput && headersInput.value !== nextHeaders) {
            headersInput.value = nextHeaders;
            dispatchDomEvent(headersInput, 'input', root);
          }
        }
      }
    } else if (meta.urlMode === 'azure_base_url') {
      oai.azure_base_url = targetUrl;
    } else if (meta.urlMode === 'reverse_proxy') {
      oai.reverse_proxy = targetUrl;
      if (targetUrl) {
        matchedProxyPwd = findMatchingHostProxyPassword(oai, station);
        if (matchedProxyPwd !== null) {
          oai.proxy_password = matchedProxyPwd;
        }
      }
    }

    if (station.source === 'vertexai') {
      oai.vertexai_auth_mode = station.vertexAuthMode || 'express';
      oai.vertexai_region = station.vertexRegion || 'global';
      oai.vertexai_express_project_id = station.vertexProjectId || '';
    }

    oai.custom_prompt_post_processing = normalizePostProcessingValue(station.postProcessing);
    oai[meta.modelField] = targetModel;
  }

  // 同步 URL 与反代密码输入框 DOM
  if (meta.urlSelector && doc?.querySelector) {
    const urlInput = doc.querySelector(meta.urlSelector);
    if (urlInput && urlInput.value !== targetUrl) {
      urlInput.value = targetUrl;
      dispatchDomEvent(urlInput, 'input', root);
    }
  }
  if (meta.urlMode === 'reverse_proxy' && matchedProxyPwd !== null && doc?.getElementById) {
    const proxyPwdInput = doc.getElementById('openai_proxy_access_key');
    if (proxyPwdInput && proxyPwdInput.value !== matchedProxyPwd) {
      proxyPwdInput.value = matchedProxyPwd;
      dispatchDomEvent(proxyPwdInput, 'input', root);
    }
  }

  // 同步 Vertex AI 原生控件 DOM
  if (station.source === 'vertexai' && doc?.getElementById) {
    const authSelect = doc.getElementById('vertexai_auth_mode');
    if (authSelect) {
      ensureSelectOptionAndValue(doc, authSelect, station.vertexAuthMode || 'express', root);
    }
    const regionInput = doc.getElementById('vertexai_region');
    if (regionInput && regionInput.value !== (station.vertexRegion || 'global')) {
      regionInput.value = station.vertexRegion || 'global';
      dispatchDomEvent(regionInput, 'input', root);
    }
    const projInput = doc.getElementById('vertexai_express_project_id');
    if (projInput && projInput.value !== (station.vertexProjectId || '')) {
      projInput.value = station.vertexProjectId || '';
      dispatchDomEvent(projInput, 'input', root);
    }
  }

  // 预先把 option 补入模型下拉框（不抢先触发旧来源冲突，供 source change 内部 toggleChatCompletionForms 直接命中）
  // 务必先记录修改前的原生值，确保第 4 步不会因预填把 modelSelect.value 提前改齐而吞掉原生 change 与 Select2 刷新！
  let prevModelSelectVal = '';
  if (meta.modelSelectSelector && doc?.querySelector && targetModel) {
    const preSelect = doc.querySelector(meta.modelSelectSelector);
    if (preSelect) {
      prevModelSelectVal = String(preSelect.value ?? '');
      ensureSelectOptionAndValue(doc, preSelect, targetModel, root, { silent: true });
    }
  }

  // 3. 同步聊天补全来源与 TauriTavern 自定义协议格式（跨来源切换时原生监听器可能清空 .model_custom_select，由第 4 步立即补回）
  const effectiveCustomFmt =
    station.source === 'custom' ? station.customApiFormat || 'openai_compat' : '';
  if (oai && typeof oai === 'object') {
    oai.chat_completion_source = station.source;
    if (
      station.source === 'custom' &&
      (effectiveCustomFmt !== 'openai_compat' || typeof oai.custom_api_format === 'string')
    ) {
      oai.custom_api_format = effectiveCustomFmt;
    }
  }
  let sourceChanged = false;
  const sourceSelect = doc?.getElementById?.('chat_completion_source');
  if (sourceSelect) {
    const desiredVariant = resolveStationSourceSelectValue(station);
    const hasVariantOption = Array.from(sourceSelect.options || []).some(
      opt => opt && opt.value === desiredVariant,
    );
    const selectTargetVal = hasVariantOption ? desiredVariant : station.source;
    if (sourceSelect.value !== selectTargetVal) {
      sourceChanged = ensureSelectOptionAndValue(doc, sourceSelect, selectTargetVal, root);
    }
  }

  // 4. 同步对应来源模型（若原生 <select> 无该 option 或刚被 source change 清空，动态补齐再设值，并确保派发 change + Select2 视觉同步！）
  if (meta.modelSelectSelector && doc?.querySelector && targetModel) {
    const modelSelect = doc.querySelector(meta.modelSelectSelector);
    if (modelSelect) {
      ensureSelectOptionAndValue(doc, modelSelect, targetModel, root, {
        forceDispatch: sourceChanged || prevModelSelectVal !== targetModel,
      });
    }
  }
  if (meta.modelInputSelector && doc?.querySelector) {
    const modelInput = doc.querySelector(meta.modelInputSelector);
    if (modelInput && modelInput.value !== targetModel) {
      modelInput.value = targetModel;
      dispatchDomEvent(modelInput, 'input', root);
      dispatchDomEvent(modelInput, 'change', root);
    }
  }
  // 二次强制锁死 oai_settings[modelField] 与 URL / 自定义格式字段，彻底免疫原生异步/同步回写覆盖
  if (oai && typeof oai === 'object') {
    oai[meta.modelField] = targetModel;
    if (station.source === 'custom') {
      oai.custom_url = targetUrl;
      if (effectiveCustomFmt !== 'openai_compat' || typeof oai.custom_api_format === 'string') {
        oai.custom_api_format = effectiveCustomFmt;
      }
    } else if (meta.urlMode === 'azure_base_url') oai.azure_base_url = targetUrl;
    else if (meta.urlMode === 'reverse_proxy') oai.reverse_proxy = targetUrl;
  }

  // 5. 同步消息后处理下拉框（兼容 <optgroup>、jQuery 与懒挂载抽屉，并锁死内存字段）
  syncHostPostProcessingControl(station.postProcessing || '', {
    getContext,
    doc,
    root,
  });

  // 6. 守护预设字段绝不被改动，并防抖持久化
  if (oai && preservedPreset !== undefined && oai.preset_settings_openai !== preservedPreset) {
    oai.preset_settings_openai = preservedPreset;
  }
  ctx?.saveSettingsDebounced?.();
  return true;
}

function readStaticModelsFromDomOrFallback(source, doc = globalThis.document) {
  const meta = getSourceMeta(source);
  const selectEl = meta.modelSelectSelector ? doc?.querySelector?.(meta.modelSelectSelector) : null;
  if (selectEl && selectEl.options && selectEl.options.length > 0) {
    const domModels = Array.from(selectEl.options)
      .map(opt => String(opt?.value || '').trim())
      .filter(v => v && v !== 'OR_Website');
    if (domModels.length > 0) {
      return [...new Set(domModels)];
    }
  }
  return [...(STATIC_FALLBACK_MODELS[source] || [])];
}

/**
 * 仅对齐酒馆原生面板的模型控件 DOM 与 Select2 视觉文本，使其与内存 `oai_settings` 正在生效的模型 100% 一致
 * （供点击「原生面板 ›」或 TauriTavern 懒挂载后补齐使用，绝不篡改 `oai_settings` 或触发源重连）。
 */
export function alignHostModelControlsDom({
  getContext,
  doc = globalThis.document,
  root = globalThis,
} = {}) {
  const snap = readHostActiveApiSnapshot({ getContext, doc });
  if (!snap || snap.mainApi !== 'openai' || !snap.model) return false;
  const meta = getSourceMeta(snap.source);
  let aligned = false;
  if (meta.modelSelectSelector && doc?.querySelector) {
    const selectEl = doc.querySelector(meta.modelSelectSelector);
    if (selectEl) {
      ensureSelectOptionAndValue(doc, selectEl, snap.model, root, { silent: true });
      aligned = true;
    }
  }
  if (meta.modelInputSelector && doc?.querySelector) {
    const inputEl = doc.querySelector(meta.modelInputSelector);
    if (inputEl && inputEl.value !== snap.model) {
      inputEl.value = snap.model;
      aligned = true;
    }
  }
  return aligned;
}

function populateHostModelSelectOptions(
  source,
  models,
  selectedModel,
  doc = globalThis.document,
  root = globalThis,
) {
  if (!doc || !Array.isArray(models) || models.length === 0) return;
  const meta = getSourceMeta(source);
  const selectEl = meta.modelSelectSelector ? doc.querySelector?.(meta.modelSelectSelector) : null;
  if (!selectEl || typeof doc.createElement !== 'function') return;

  const existingValues = new Set(collectSelectOptionNodes(selectEl).map(o => o.value));
  for (const id of models) {
    if (!id || existingValues.has(id)) continue;
    const opt = doc.createElement('option');
    opt.value = id;
    opt.textContent = id;
    selectEl.appendChild?.(opt);
    existingValues.add(id);
  }
  const cleanSelected = String(selectedModel || '').trim();
  if (cleanSelected) {
    ensureSelectOptionAndValue(doc, selectEl, cleanSelected, root, { silent: true });
  }
}

const openCodeSessionIds = new Map();
const openCodeLearnedUrls = new Set();

function normalizeOpenCodeUrlKey(rawUrl) {
  const clean = sanitizeEndpointUrl(rawUrl);
  if (!clean) return '';
  try {
    const u = new URL(clean);
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}`.toLowerCase();
  } catch {
    return clean.toLowerCase();
  }
}

export function isOpenCodeEndpoint(rawUrl) {
  const clean = sanitizeEndpointUrl(rawUrl);
  if (!clean) return false;
  try {
    const host = new URL(clean).hostname.toLowerCase();
    return host === 'opencode.ai' || host.endsWith('.opencode.ai');
  } catch {
    return /(?:^|\/|\.)opencode\.ai(?:\/|:|$)/i.test(clean);
  }
}

export function isMissingOpenCodeSessionError(text) {
  const s = String(text || '');
  return /x-opencode-session|MissingSessionID/i.test(s);
}

export function markOpenCodeSessionRequired(rawUrl) {
  const key = normalizeOpenCodeUrlKey(rawUrl);
  if (key) openCodeLearnedUrls.add(key);
}

export function getOpenCodeSessionId(sessionKey = 'default') {
  const key = String(sessionKey || 'default').trim() || 'default';
  if (!openCodeSessionIds.has(key)) {
    let id = '';
    try {
      if (typeof globalThis.crypto?.randomUUID === 'function') {
        id = `ses_${globalThis.crypto.randomUUID().replace(/-/g, '')}`;
      }
    } catch {
      // fall through
    }
    if (!id) {
      id = `ses_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    }
    openCodeSessionIds.set(key, id);
  }
  return openCodeSessionIds.get(key);
}

/**
 * 合并 `custom_include_headers`：
 * - 保留用户已填写的 YAML / JSON 附加请求头；
 * - 命中 OpenCode Go (`*.opencode.ai`) 或运行时探测到需要 `x-opencode-session` 的代理站子时，
 *   若用户未手动写该请求头，自动注入稳定的每会话唯一 `x-opencode-session`。
 */
export function resolveCustomIncludeHeaders(
  station,
  oaiSettings = {},
  { substituteParams = null, sessionKey = '', forceOpenCodeSession = false } = {},
) {
  const raw = typeof oaiSettings?.custom_include_headers === 'string'
    ? oaiSettings.custom_include_headers
    : '';
  const expanded =
    raw && typeof substituteParams === 'function'
      ? String(substituteParams(raw) || '')
      : raw;

  const urlKey = normalizeOpenCodeUrlKey(station?.url);
  const needOpenCode =
    station?.source === 'custom' &&
    (Boolean(forceOpenCodeSession) || isOpenCodeEndpoint(station?.url) || (urlKey && openCodeLearnedUrls.has(urlKey)));

  if (!needOpenCode) return expanded;
  if (/(?:^|\n|\{|,)\s*["']?x-opencode-session["']?\s*:/i.test(expanded)) {
    return expanded;
  }

  const sid = getOpenCodeSessionId(sessionKey || station?.id || urlKey || 'opencode');
  const trimmed = expanded.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return JSON.stringify({ ...parsed, 'x-opencode-session': sid });
      }
    } catch {
      // fall back to YAML line append
    }
  }
  return trimmed ? `${trimmed}\nx-opencode-session: ${sid}` : `x-opencode-session: ${sid}`;
}

/**
 * 构造 `/api/backends/chat-completions/status` 请求体（与酒馆 openai.js 保持一致）。
 */
export function buildStatusRequestBody(station, oaiSettings = {}, { substituteParams = null, sessionKey = '', forceOpenCodeSession = false } = {}) {
  const meta = getSourceMeta(station?.source);
  const matchedProxyPwd =
    meta.urlMode === 'reverse_proxy' && station?.url
      ? findMatchingHostProxyPassword(oaiSettings, station)
      : null;
  const body = {
    chat_completion_source: station.source,
    reverse_proxy: meta.urlMode === 'reverse_proxy' ? station.url || '' : '',
    proxy_password: matchedProxyPwd !== null ? matchedProxyPwd : oaiSettings?.proxy_password || '',
  };

  if (station.secretId) {
    body.secret_id = station.secretId;
  }
  if (station.source === 'custom') {
    body.custom_url = station.url || '';
    const customFmt = station.customApiFormat || 'openai_compat';
    if (customFmt !== 'openai_compat' || typeof oaiSettings?.custom_api_format === 'string') {
      body.custom_api_format = customFmt;
    }
    body.custom_include_headers = resolveCustomIncludeHeaders(station, oaiSettings, {
      substituteParams,
      sessionKey: sessionKey || `status:${station.id || station.url || 'custom'}`,
      forceOpenCodeSession,
    });
  } else if (station.source === 'azure_openai') {
    body.azure_base_url = station.url || oaiSettings?.azure_base_url || '';
    body.azure_deployment_name = oaiSettings?.azure_deployment_name || '';
    body.azure_api_version = oaiSettings?.azure_api_version || '';
  } else if (station.source === 'siliconflow') {
    body.siliconflow_endpoint = oaiSettings?.siliconflow_endpoint || 'cn';
  } else if (station.source === 'minimax') {
    body.minimax_endpoint = oaiSettings?.minimax_endpoint || 'cn';
  } else if (station.source === 'workers_ai') {
    body.workers_ai_account_id = oaiSettings?.workers_ai_account_id || '';
  } else if (station.source === 'pollinations') {
    body.pollinations_endpoint = oaiSettings?.pollinations_endpoint || 'authenticated';
  }

  return body;
}

/**
 * 拉取当前站子的可用模型列表并检测连接状态。
 */
export async function fetchStationModels(
  station,
  {
    getContext,
    fetchImpl = globalThis.fetch,
    doc = globalThis.document,
    syncHostSelect = true,
    secretsMap = null,
  } = {},
) {
  if (!station) {
    return { ok: false, models: [], message: '未选择站子卡片' };
  }

  if (station.source === 'custom' && !sanitizeEndpointUrl(station.url)) {
    return { ok: false, models: [], message: '请先填写有效的 http(s) 接口地址' };
  }

  // 针对酒馆后端不提供远程 /status 列表的 6 个内置模型来源，直接读取宿主内置模型表
  if (STATIC_MODEL_SOURCES.has(station.source)) {
    const presetModels = readStaticModelsFromDomOrFallback(station.source, doc);
    return {
      ok: true,
      bypassed: true,
      models: presetModels,
      message:
        presetModels.length > 0
          ? `连接就绪 · 已载入 ${presetModels.length} 个内置可选模型`
          : '连接就绪（可直接手输模型名称）',
    };
  }

  if (typeof fetchImpl !== 'function') {
    return { ok: false, models: [], message: '当前环境不支持网络请求' };
  }

  try {
    const ctx = getContext?.();
    const headers =
      typeof ctx?.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };

    let effectiveStation = station;
    if (!station.secretId && secretsMap && typeof secretsMap === 'object') {
      const secStatus = inspectStationSecretStatus(station, secretsMap);
      if (secStatus.secretId) {
        effectiveStation = { ...station, secretId: secStatus.secretId };
      }
    }
    const reqBody = buildStatusRequestBody(effectiveStation, ctx?.chatCompletionSettings, {
      substituteParams: typeof ctx?.substituteParams === 'function' ? ctx.substituteParams : null,
    });

    const res = await fetchImpl(resolveEndpointHref('api/backends/chat-completions/status'), {
      method: 'POST',
      headers,
      body: JSON.stringify(reqBody),
      cache: 'no-cache',
    });

    if (!res?.ok) {
      return {
        ok: false,
        models: [],
        message: `连接失败 (HTTP ${res?.status || 'ERR'})，请检查地址或密钥`,
      };
    }

    const payload = await res.json();
    const rawArr = Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.data?.data)
        ? payload.data.data
        : [];

    const models = [];
    const seen = new Set();
    for (const item of rawArr) {
      const id = typeof item === 'string' ? item.trim() : typeof item?.id === 'string' ? item.id.trim() : '';
      if (!id || seen.has(id)) continue;
      seen.add(id);
      models.push(id);
    }

    if (payload?.error && models.length === 0) {
      if (payload?.bypass || station.source === 'custom') {
        return {
          ok: true,
          bypassed: true,
          models: [],
          message: '未拉取到 /models 列表（接口未公开，或请点「配置连接」核对地址 /v1 与密钥），可直接手输模型名对话',
        };
      }
      return {
        ok: false,
        models: [],
        message: payload?.message || '连接校验未通过，请检查地址或密钥是否正确',
      };
    }

    if (syncHostSelect) {
      populateHostModelSelectOptions(station.source, models, station.model, doc);
    }

    return {
      ok: true,
      bypassed: Boolean(payload?.bypass),
      models,
      message:
        models.length > 0
          ? `已连接 · 发现 ${models.length} 个可用模型`
          : '连接就绪（可直接手输模型名称）',
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      message: `连接失败，请检查接口地址或网络 (${err?.message || '网络异常'})`,
    };
  }
}

/**
 * 判断模型在原生或反代渠道下是否禁传 `temperature` 采样参数（对齐酒馆 chat-completions.js 最新列表）。
 */
export function isTemperatureUnsupportedModel(model = '') {
  const clean = String(model || '').trim();
  if (!clean) return false;
  return (
    /(?:^|\/)o[134](?:-|$)/i.test(clean) ||
    /claude-(?:fable|opus-4-[78]|opus-5|sonnet-5)/i.test(clean) ||
    /gemini-3\.(?:[67]-flash|5-flash-lite)/i.test(clean)
  );
}

/**
 * 构造真实最小对话测活请求体（对接 `/api/backends/chat-completions/generate`，零污染当前角色聊天记录）。
 */
export function buildProbeGenerateBody(station, oaiSettings = {}, { sessionKey = '', forceOpenCodeSession = false } = {}) {
  const meta = getSourceMeta(station?.source);
  const model = String(station?.model || '').trim();
  const body = {
    type: 'quiet',
    messages: [{ role: 'user', content: 'Reply with OK.' }],
    model,
    max_tokens: 16,
    stream: false,
    chat_completion_source: station.source,
    custom_prompt_post_processing: station.postProcessing || '',
  };

  // o1/o3/o4、Claude Opus 4.7+/5/Fable 及部分 Gemini 3 Flash 拒绝采样温度参数，其余渠道统一传温和合法值 1（兼容 MiniMax 禁 0 约束）
  if (!isTemperatureUnsupportedModel(model)) {
    body.temperature = 1;
  }

  if (station.secretId) {
    body.secret_id = station.secretId;
  }

  if (meta.urlMode === 'reverse_proxy' && station.url) {
    body.reverse_proxy = station.url;
    body.proxy_password = oaiSettings?.proxy_password || '';
  }

  if (station.source === 'custom') {
    body.custom_url = station.url || '';
    const customFmt = station.customApiFormat || 'openai_compat';
    if (customFmt !== 'openai_compat' || typeof oaiSettings?.custom_api_format === 'string') {
      body.custom_api_format = customFmt;
    }
    body.custom_include_headers = resolveCustomIncludeHeaders(station, oaiSettings, {
      sessionKey: sessionKey || `station:${station.id || station.url || 'custom'}`,
      forceOpenCodeSession,
    });
    body.custom_include_body = oaiSettings?.custom_include_body || '';
    body.custom_exclude_body = oaiSettings?.custom_exclude_body || '';
  } else if (station.source === 'vertexai') {
    body.vertexai_auth_mode = station.vertexAuthMode || 'express';
    body.vertexai_region = station.vertexRegion || 'global';
    body.vertexai_express_project_id = station.vertexProjectId || '';
    body.use_sysprompt = Boolean(oaiSettings?.use_sysprompt);
  } else if (station.source === 'makersuite' || station.source === 'claude') {
    body.use_sysprompt = Boolean(oaiSettings?.use_sysprompt);
  } else if (station.source === 'azure_openai') {
    body.azure_base_url = station.url || oaiSettings?.azure_base_url || '';
    body.azure_deployment_name = oaiSettings?.azure_deployment_name || '';
    body.azure_api_version = oaiSettings?.azure_api_version || '';
  } else if (station.source === 'siliconflow') {
    body.siliconflow_endpoint = oaiSettings?.siliconflow_endpoint || 'cn';
  } else if (station.source === 'minimax') {
    body.minimax_endpoint = oaiSettings?.minimax_endpoint || 'cn';
  } else if (station.source === 'zai') {
    body.zai_endpoint = oaiSettings?.zai_endpoint || 'common';
    body.top_p = 0.9;
  } else if (station.source === 'pollinations') {
    body.pollinations_endpoint = oaiSettings?.pollinations_endpoint || 'authenticated';
  } else if (station.source === 'workers_ai') {
    body.workers_ai_account_id = oaiSettings?.workers_ai_account_id || '';
  } else if (station.source === 'nanogpt') {
    body.nanogpt_provider = oaiSettings?.nanogpt_provider || '';
  }

  return body;
}

function extractProbeErrorDetail(payload, rawText = '') {
  const candidates = [
    payload?.error?.message,
    payload?.message,
    typeof payload?.error === 'string' ? payload.error : '',
    rawText,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim() && c.trim() !== 'true') {
      const clean = c.replace(/\s+/g, ' ').trim();
      if (!clean.startsWith('<!DOCTYPE') && !clean.startsWith('<html')) {
        return clean.slice(0, 90);
      }
    }
  }
  return '';
}

/**
 * 对齐酒馆后端 `chat-completions.js` 全量 26 渠道在 `stream: false` 下的真实响应结构：
 * - 优先解析顶层 `payload.content`（修复酒馆后端 `sendClaudeRequest` 在 Extended Thinking 下 `choices[0].message.content` 为空串的包装盲区）；
 * - 完整兼容 OpenAI 字符串/分段数组（含 Mistral thinking 数组）、DeepSeek/OpenRouter/xAI `reasoning_content`、
 *   Gemini/Vertex `candidates[0].content.parts` / `responseContent.parts`（过滤 `thought: true`）、Cohere V2 `message.content` 及 Workers AI 等网关格式。
 */
export function extractCompletionPayload(payload) {
  if (typeof payload === 'string') {
    return { text: payload, reasoningText: '' };
  }
  if (!payload || typeof payload !== 'object') {
    return { text: '', reasoningText: '' };
  }

  const reasoningParts = [];
  const pushReasoning = val => {
    if (typeof val === 'string' && val.trim()) {
      const trimmed = val.trim();
      if (!reasoningParts.includes(trimmed)) {
        reasoningParts.push(trimmed);
      }
    }
  };

  let resolvedText = '';

  // 1. Anthropic 原生 Messages 结构 & 酒馆 sendClaudeRequest 包装顶层 content 数组
  if (Array.isArray(payload.content)) {
    const claudeTexts = [];
    for (const block of payload.content) {
      if (!block || typeof block !== 'object') continue;
      if (block.type === 'thinking' && typeof block.thinking === 'string') {
        pushReasoning(block.thinking);
      } else if (block.type === 'text' && typeof block.text === 'string') {
        claudeTexts.push(block.text);
      }
    }
    const joined = claudeTexts.join('\n\n');
    if (joined.trim().length > 0) {
      resolvedText = joined;
    }
  }

  // 2. OpenAI / DeepSeek / OpenRouter / xAI / MistralAI / Custom 标准 choices[0].message
  const choiceMsg = payload?.choices?.[0]?.message;
  if (choiceMsg && typeof choiceMsg === 'object') {
    pushReasoning(choiceMsg.reasoning_content);
    pushReasoning(choiceMsg.reasoning);

    if (!resolvedText) {
      if (typeof choiceMsg.content === 'string' && choiceMsg.content.length > 0) {
        resolvedText = choiceMsg.content;
      } else if (Array.isArray(choiceMsg.content)) {
        const msgTexts = [];
        for (const part of choiceMsg.content) {
          if (!part) continue;
          if (typeof part === 'string') {
            msgTexts.push(part);
            continue;
          }
          if (part.type === 'redacted_thinking') continue;
          if (part.type === 'thinking' || part.type === 'reasoning' || part.thought === true) {
            if (typeof part.thinking === 'string') {
              pushReasoning(part.thinking);
            } else if (Array.isArray(part.thinking)) {
              for (const sub of part.thinking) {
                if (typeof sub?.text === 'string') pushReasoning(sub.text);
              }
            }
            if (typeof part.text === 'string') {
              pushReasoning(part.text);
            }
            continue;
          }
          if (typeof part.text === 'string') {
            msgTexts.push(part.text);
          }
        }
        const joined = msgTexts.join('');
        if (joined.length > 0) {
          resolvedText = joined;
        }
      }
    }
  }

  // 3. OpenAI Text Completion choices[0].text
  if (!resolvedText && typeof payload?.choices?.[0]?.text === 'string' && payload.choices[0].text.length > 0) {
    resolvedText = payload.choices[0].text;
  }

  // 4. Cohere V2 Chat 结构 (payload.message.content 数组)
  if (Array.isArray(payload?.message?.content)) {
    const cohereTexts = [];
    for (const part of payload.message.content) {
      if (!part || typeof part !== 'object') continue;
      if (part.type === 'thinking' && typeof part.thinking === 'string') {
        pushReasoning(part.thinking);
      } else if ((part.type === 'text' || !part.type) && typeof part.text === 'string') {
        cohereTexts.push(part.text);
      }
    }
    if (!resolvedText && cohereTexts.join('').length > 0) {
      resolvedText = cohereTexts.join('\n\n');
    }
  }
  if (!resolvedText && typeof payload?.message?.tool_plan === 'string' && payload.message.tool_plan.length > 0) {
    resolvedText = payload.message.tool_plan;
  }

  // 5. Google Makersuite / Vertex AI 原生 candidates[0].content.parts 及酒馆包装 responseContent.parts
  const geminiParts = Array.isArray(payload?.candidates?.[0]?.content?.parts)
    ? payload.candidates[0].content.parts
    : Array.isArray(payload?.responseContent?.parts)
      ? payload.responseContent.parts
      : null;
  if (geminiParts) {
    const geminiTexts = [];
    for (const part of geminiParts) {
      if (!part || typeof part !== 'object') continue;
      if (part.thought) {
        if (typeof part.text === 'string') pushReasoning(part.text);
      } else if (typeof part.text === 'string') {
        geminiTexts.push(part.text);
      }
    }
    if (!resolvedText && geminiTexts.join('').length > 0) {
      resolvedText = geminiTexts.join('\n\n');
    }
  }
  if (!resolvedText && typeof payload?.candidates?.[0]?.output === 'string' && payload.candidates[0].output.length > 0) {
    resolvedText = payload.candidates[0].output;
  }

  // 6. Workers AI / 各类网关直返字符串字段兜底
  if (!resolvedText) {
    const fallbacks = [
      payload?.text,
      payload?.response,
      payload?.result?.response,
      payload?.output_text,
      payload?.results?.[0]?.text,
    ];
    for (const candidate of fallbacks) {
      if (typeof candidate === 'string' && candidate.length > 0) {
        resolvedText = candidate;
        break;
      }
    }
  }

  return {
    text: resolvedText,
    reasoningText: reasoningParts.join('\n\n').trim(),
  };
}

export function extractProbeReplyText(payload) {
  const { text } = extractCompletionPayload(payload);
  if (typeof text !== 'string' || !text) return '';
  const withoutThink = text
    .replace(/<(think|thinking)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(?:think|thinking)\b[^>]*>[\s\S]*$/i, '');
  return withoutThink.replace(/\s+/g, ' ').trim().slice(0, 28);
}

/**
 * 向当前站子发送一条真实极简非流式测试请求（快速测活），返回端到端耗时与精准人话诊断。
 */
export async function testStationChatReply(
  station,
  { getContext, fetchImpl = globalThis.fetch, timeoutMs = 20000 } = {},
) {
  if (!station) {
    return { ok: false, latencyMs: 0, replyPreview: '', message: '未选择站子卡片' };
  }
  if (station.source === 'custom' && !sanitizeEndpointUrl(station.url)) {
    return { ok: false, latencyMs: 0, replyPreview: '', message: '请先填写有效的 http(s) 接口地址' };
  }
  if (!String(station.model || '').trim()) {
    return { ok: false, latencyMs: 0, replyPreview: '', message: '请先在下方选择或手输一个模型名称再测活' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, latencyMs: 0, replyPreview: '', message: '当前环境不支持网络请求' };
  }

  const startedAt = Date.now();
  const controller = typeof globalThis.AbortController === 'function' ? new globalThis.AbortController() : null;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => {
          controller.abort();
        }, timeoutMs)
      : 0;

  try {
    const ctx = getContext?.();
    const headers =
      typeof ctx?.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };
    const runProbe = async forceOpenCodeSession => {
      const reqBody = buildProbeGenerateBody(station, ctx?.chatCompletionSettings, {
        sessionKey: `probe:${station.id || station.url || 'custom'}`,
        forceOpenCodeSession,
      });
      const res = await fetchImpl(resolveEndpointHref('api/backends/chat-completions/generate'), {
        method: 'POST',
        headers,
        body: JSON.stringify(reqBody),
        ...(controller ? { signal: controller.signal } : {}),
      });
      let payload = null;
      let rawText = '';
      if (typeof res?.text === 'function') {
        rawText = await res.text();
        try {
          payload = rawText ? JSON.parse(rawText) : null;
        } catch {
          payload = null;
        }
      } else if (typeof res?.json === 'function') {
        payload = await res.json();
      }
      return { res, payload, rawText };
    };

    let { res, payload, rawText } = await runProbe(false);
    // 兼容经由自建反代转发的 OpenCode Go：若上游提示缺少 x-opencode-session，自动记忆并补头重试一次
    if (station.source === 'custom') {
      const probeDetail = !res?.ok || payload?.error
        ? extractProbeErrorDetail(payload, rawText)
        : extractCompletionPayload(payload).text;
      if (isMissingOpenCodeSessionError(probeDetail)) {
        markOpenCodeSessionRequired(station.url);
        ({ res, payload, rawText } = await runProbe(true));
      }
    }

    const latencyMs = Math.max(1, Date.now() - startedAt);

    if (!res?.ok || payload?.error) {
      const status = Number(res?.status || 0);
      const detail = extractProbeErrorDetail(payload, rawText);
      const tail = detail ? `（${detail}）` : '';

      if (status === 401 || status === 403) {
        return {
          ok: false,
          latencyMs,
          replyPreview: '',
          message: `测活未通过 (HTTP ${status})：密钥无效或无该模型权限${tail}`,
        };
      }
      if (status === 404) {
        const v1Tip = needsV1Suffix(station.url, station.source, station.customApiFormat)
          ? '建议点地址栏旁「补全 /v1」后再试'
          : '请检查接口地址路径或模型名拼写';
        return {
          ok: false,
          latencyMs,
          replyPreview: '',
          message: `测活未通过 (HTTP 404)：${v1Tip}${tail}`,
        };
      }
      if (status === 429) {
        return {
          ok: false,
          latencyMs,
          replyPreview: '',
          message: `测活受限 (HTTP 429)：当前密钥额度不足或请求过快${tail}`,
        };
      }
      return {
        ok: false,
        latencyMs,
        replyPreview: '',
        message: `测活未通过${status ? ` (HTTP ${status})` : ''}：${detail || '请检查地址、密钥与模型是否匹配'}`,
      };
    }

    const replyPreview = extractProbeReplyText(payload);
    const previewSuffix = replyPreview ? `「${replyPreview}」` : '';
    return {
      ok: true,
      latencyMs,
      replyPreview,
      message: `测活通过 (${latencyMs}ms) · 模型响应正常${previewSuffix ? `：${previewSuffix}` : ''}`,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const isAbort = err?.name === 'AbortError';
    return {
      ok: false,
      latencyMs,
      replyPreview: '',
      message: isAbort
        ? `测活超时 (${Math.round(timeoutMs / 1000)}s)：接口响应过慢或网络不通`
        : `测活连接异常：${err?.message || '请检查接口地址与网络'}`,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * 解析当前「伴侣助手副 API」通道配置（供第 3 单统一伴侣助手直接读取调用）。
 */
export function resolveAuxApiChannel(settings = {}) {
  const aux = settings?.auxApi || {};
  const stations = Array.isArray(settings?.apiStudio?.stations) ? settings.apiStudio.stations : [];

  if (aux.mode === 'station' && aux.stationId) {
    const matched = stations.find(st => st.id === aux.stationId);
    if (matched) {
      return {
        mode: 'station',
        station: matched,
        model: aux.model || matched.model || '',
      };
    }
  }

  return {
    mode: 'follow_main',
    station: null,
    model: '',
  };
}
