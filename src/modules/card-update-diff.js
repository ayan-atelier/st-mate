/**
 * SillyTavern 伴侣 (st-mate) · 角色卡更新对比与自选局部合并引擎
 * 核心能力：
 * 1. 零依赖前端解析 `.png`（优先 `ccv3`、兜底 `chara`，支持 tEXt / iTXt / zTXt）与 `.json` 角色卡文件；
 * 2. 将新旧角色卡拆解为 6 块人话模块（封面图 / 基础设定 / 开场白 / 内嵌世界书 / 局部正则 / 局部脚本），
 *    智能匹配世界书/正则/脚本条目，默认仅勾选有变动的项、自动保留玩家本地独有的私设与修改；
 * 3. 无损局部合并写回酒馆后端（保留聊天存档、群聊关系与未勾选模块），同时保留「直接整包替换」一键退路。
 */

import { createIconNode } from '../core/icons.js?v=1.0.3';
import {
  addTagToEntity,
  bindCharacterPrimaryWorldBook,
  convertEmbeddedCharacterBookToWorldInfo,
  ensureCharacterUnshallowed,
  loadHostWorldBook,
  readActiveCharacterProfile,
  readEntityTagState,
  replaceCharacterCardFromFile,
  replacePrimaryCharacterAvatarFile,
  resolveCharacterCardFileFormat,
  saveCharacterScopedRegexScripts,
  saveHostWorldBook,
} from './char-world-backend.js?v=1.1.73';

const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const PROFILE_FIELD_SPECS = Object.freeze([
  { key: 'name', label: '角色名', multiline: false },
  { key: 'description', label: '角色描述', multiline: true },
  { key: 'personality', label: '性格摘要', multiline: true },
  { key: 'scenario', label: '场景设定', multiline: true },
  { key: 'mes_example', label: '对话示例', multiline: true },
  { key: 'system_prompt', label: '系统提示词', multiline: true },
  { key: 'post_history_instructions', label: '历史后指令', multiline: true },
  { key: 'depth_prompt', label: '角色备注 (Depth)', multiline: true },
  { key: 'creator_notes', label: '作者备注', multiline: true },
  { key: 'creator', label: '作者', multiline: false },
  { key: 'character_version', label: '卡版本号', multiline: false },
  { key: 'tags', label: '标签', multiline: false },
]);

function resolveEndpointHref(apiPath, doc = globalThis.document) {
  const base = doc?.baseURI || globalThis.location?.origin || 'http://localhost/';
  return new URL(apiPath, base).href;
}

function normStr(val) {
  return typeof val === 'string' ? val.replace(/\r\n/g, '\n') : String(val ?? '').replace(/\r\n/g, '\n');
}

function trimStr(val) {
  return normStr(val).trim();
}

function decodeBase64Utf8(rawBase64) {
  const clean = String(rawBase64 || '').replace(/\s+/g, '');
  if (!clean) return '';
  if (typeof globalThis.Buffer === 'function') {
    return globalThis.Buffer.from(clean, 'base64').toString('utf8');
  }
  const binary = globalThis.atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

async function inflateZlibBytes(compressed) {
  if (typeof globalThis.DecompressionStream === 'function') {
    const ds = new globalThis.DecompressionStream('deflate');
    const writer = ds.writable.getWriter();
    writer.write(compressed);
    writer.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(out);
  }
  return null;
}

function decodeLatin1(bytes, start, end) {
  let out = '';
  for (let i = start; i < end; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * 从 PNG 二进制中提取 `ccv3` / `chara` 文本块并解码为角色卡 JSON 对象（零外部依赖）。
 */
export async function extractCharacterJsonFromPngBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 24) {
    return null;
  }
  for (let i = 0; i < PNG_SIG.length; i += 1) {
    if (bytes[i] !== PNG_SIG[i]) return null;
  }

  const found = {};
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length =
      ((bytes[offset] << 24) >>> 0) +
      ((bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7],
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;

    if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      let nulPos = -1;
      const scanEnd = Math.min(dataEnd, dataStart + 80);
      for (let j = dataStart; j < scanEnd; j += 1) {
        if (bytes[j] === 0) {
          nulPos = j;
          break;
        }
      }
      if (nulPos > dataStart) {
        const kw = decodeLatin1(bytes, dataStart, nulPos).toLowerCase();
        if (kw === 'ccv3' || kw === 'chara') {
          let payloadText = '';
          try {
            if (type === 'tEXt') {
              payloadText = decodeLatin1(bytes, nulPos + 1, dataEnd);
            } else if (type === 'zTXt' && nulPos + 2 < dataEnd) {
              const compBytes = bytes.slice(nulPos + 2, dataEnd);
              const inflated = await inflateZlibBytes(compBytes);
              if (inflated) {
                payloadText = new TextDecoder('utf-8').decode(inflated);
              }
            } else if (type === 'iTXt' && nulPos + 3 < dataEnd) {
              const compFlag = bytes[nulPos + 1];
              let cursor = nulPos + 3;
              // skip language tag + NUL
              while (cursor < dataEnd && bytes[cursor] !== 0) cursor += 1;
              cursor += 1;
              // skip translated keyword + NUL
              while (cursor < dataEnd && bytes[cursor] !== 0) cursor += 1;
              cursor += 1;
              if (cursor < dataEnd) {
                if (compFlag === 1) {
                  const inflated = await inflateZlibBytes(bytes.slice(cursor, dataEnd));
                  if (inflated) payloadText = new TextDecoder('utf-8').decode(inflated);
                } else {
                  payloadText = new TextDecoder('utf-8').decode(bytes.slice(cursor, dataEnd));
                }
              }
            }
          } catch {
            payloadText = '';
          }
          if (payloadText) {
            found[kw] = payloadText;
          }
        }
      }
    }

    if (type === 'IEND') break;
    offset = dataEnd + 4;
  }

  for (const key of ['ccv3', 'chara']) {
    const raw = found[key];
    if (!raw) continue;
    try {
      const jsonStr = raw.trim().startsWith('{') ? raw : decodeBase64Utf8(raw);
      const parsed = JSON.parse(jsonStr);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // try fallback chunk
    }
  }
  return null;
}

/**
 * 解析待替换角色卡文件（`.png` / `.json` 支持逐项对比；`.charx` / `.yaml` 等返回可整包替换提示）。
 */
export async function parseCharacterCardFile(file) {
  if (!file) {
    return { ok: false, parseable: false, error: '未选择角色卡文件' };
  }
  const format = resolveCharacterCardFileFormat(file);
  const fileName = String(file.name || `character.${format || 'png'}`).trim();
  if (!format) {
    return {
      ok: false,
      parseable: false,
      format: '',
      fileName,
      error: '仅支持 .png / .json / .yaml / .yml / .charx / .byaf 格式的角色卡文件',
    };
  }

  if (format === 'png') {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const cardObj = await extractCharacterJsonFromPngBytes(bytes);
    if (!cardObj) {
      return {
        ok: true,
        parseable: false,
        format,
        fileName,
        reason: '未从该 PNG 中识别到标准 V2/V3 角色卡文本块，可选择直接整包替换或确认文件无误。',
      };
    }
    return {
      ok: true,
      parseable: true,
      format,
      fileName,
      hasCoverImage: true,
      rawCard: cardObj,
      snapshot: normalizeCardSnapshot(cardObj),
    };
  }

  if (format === 'json') {
    const text = await file.text();
    let cardObj = null;
    try {
      cardObj = JSON.parse(text);
    } catch {
      return {
        ok: false,
        parseable: false,
        format,
        fileName,
        error: 'JSON 角色卡格式有误，无法解析',
      };
    }
    if (!cardObj || typeof cardObj !== 'object' || Array.isArray(cardObj)) {
      return {
        ok: false,
        parseable: false,
        format,
        fileName,
        error: '该 JSON 文件不是有效的角色卡结构',
      };
    }
    return {
      ok: true,
      parseable: true,
      format,
      fileName,
      hasCoverImage: false,
      rawCard: cardObj,
      snapshot: normalizeCardSnapshot(cardObj),
    };
  }

  return {
    ok: true,
    parseable: false,
    format,
    fileName,
    reason: `.${format} 压缩/YAML 卡包暂不支持逐项对比，可直接一键整包原地替换（完整保留聊天存档与群聊关系）。`,
  };
}

function normalizeDepthPrompt(rawDp) {
  if (!rawDp || typeof rawDp !== 'object') {
    return { prompt: '', depth: 4, role: 'system' };
  }
  const prompt = normStr(rawDp.prompt ?? '');
  const depthNum = Number(rawDp.depth);
  const depth = Number.isFinite(depthNum) ? Math.max(0, Math.round(depthNum)) : 4;
  const role = typeof rawDp.role === 'string' && rawDp.role.trim() ? rawDp.role.trim() : 'system';
  return { prompt, depth, role };
}

function formatDepthPromptForDisplay(dp) {
  const norm = normalizeDepthPrompt(dp);
  if (!norm.prompt.trim()) return '';
  return `[深度 @D${norm.depth} · ${norm.role}]\n${norm.prompt}`;
}

function normalizeTagsArray(rawTags) {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set();
  const out = [];
  for (const item of rawTags) {
    const s = String(item ?? '').trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

function normalizeStringArray(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map(v => String(v ?? '').trim()).filter(Boolean);
}

function normalizeWorldEntry(raw, fallbackIdx = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const ext = raw.extensions && typeof raw.extensions === 'object' ? raw.extensions : {};
  const keys = normalizeStringArray(Array.isArray(raw.keys) ? raw.keys : raw.key);
  const secondaryKeys = normalizeStringArray(
    Array.isArray(raw.secondary_keys) ? raw.secondary_keys : raw.keysecondary,
  );
  const comment = trimStr(raw.comment ?? raw.name ?? '');
  const content = normStr(raw.content ?? '');
  const enabled =
    raw.disable !== undefined
      ? !Boolean(raw.disable)
      : raw.enabled !== undefined
        ? Boolean(raw.enabled)
        : true;
  const constant = Boolean(raw.constant);
  const selective = raw.selective !== undefined ? Boolean(raw.selective) : true;
  const posRaw = ext.position !== undefined ? ext.position : raw.position;
  let position = 0;
  if (typeof posRaw === 'number' && Number.isFinite(posRaw)) {
    position = posRaw;
  } else if (posRaw === 'before_char') {
    position = 0;
  } else if (posRaw === 'after_char') {
    position = 1;
  } else if (posRaw === 'at_depth') {
    position = 4;
  }
  const depthRaw = ext.depth !== undefined ? ext.depth : raw.depth;
  const depth = Number.isFinite(Number(depthRaw)) ? Number(depthRaw) : 4;
  const orderRaw = raw.order !== undefined ? raw.order : raw.insertion_order;
  const order = Number.isFinite(Number(orderRaw)) ? Number(orderRaw) : 100;
  const uid = raw.uid !== undefined ? raw.uid : raw.id !== undefined ? raw.id : fallbackIdx;

  return {
    uid,
    comment,
    keys,
    secondaryKeys,
    content,
    enabled,
    constant,
    selective,
    position,
    depth,
    order,
    raw: structuredClone(raw),
  };
}

function normalizeWorldBookEntries(rawBookOrDiskData) {
  if (!rawBookOrDiskData || typeof rawBookOrDiskData !== 'object') return [];
  const rawEntries = rawBookOrDiskData.entries;
  const list = Array.isArray(rawEntries)
    ? rawEntries
    : rawEntries && typeof rawEntries === 'object'
      ? Object.values(rawEntries)
      : [];
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    const norm = normalizeWorldEntry(list[i], i);
    if (norm) out.push(norm);
  }
  return out;
}

function extractTavernHelperContainer(rawTh) {
  if (!rawTh) {
    return { format: 'none', scripts: [], variables: null, raw: null };
  }
  if (Array.isArray(rawTh)) {
    const scriptsPair = rawTh.find(
      item => Array.isArray(item) && item[0] === 'scripts' && Array.isArray(item[1]),
    );
    const varsPair = rawTh.find(
      item => Array.isArray(item) && item[0] === 'variables' && item[1] && typeof item[1] === 'object',
    );
    const scripts = scriptsPair
      ? scriptsPair[1].filter(s => s && typeof s === 'object')
      : rawTh.filter(s => s && typeof s === 'object' && !Array.isArray(s));
    return {
      format: scriptsPair ? 'tuple' : 'array',
      scripts: structuredClone(scripts),
      variables: varsPair ? structuredClone(varsPair[1]) : null,
      raw: structuredClone(rawTh),
    };
  }
  if (typeof rawTh === 'object') {
    const scripts = Array.isArray(rawTh.scripts)
      ? rawTh.scripts.filter(s => s && typeof s === 'object')
      : [];
    const variables =
      rawTh.variables && typeof rawTh.variables === 'object' ? structuredClone(rawTh.variables) : null;
    return {
      format: 'object',
      scripts: structuredClone(scripts),
      variables,
      raw: structuredClone(rawTh),
    };
  }
  return { format: 'none', scripts: [], variables: null, raw: null };
}

/**
 * 将酒馆内存角色对象或解析后的 V1/V2/V3 角色卡 JSON 归一化为统一快照结构。
 */
export function normalizeCardSnapshot(rawCard, { currentTagNames = null } = {}) {
  const root = rawCard && typeof rawCard === 'object' ? rawCard : {};
  const data = root.data && typeof root.data === 'object' ? root.data : {};
  const ext = data.extensions && typeof data.extensions === 'object' ? data.extensions : {};

  const pick = (dVal, rVal = '') =>
    dVal !== undefined && dVal !== null ? normStr(dVal) : normStr(rVal ?? '');

  const rawAlts = Array.isArray(data.alternate_greetings)
    ? data.alternate_greetings
    : Array.isArray(root.alternate_greetings)
      ? root.alternate_greetings
      : [];
  const alternate_greetings = rawAlts.map(item => normStr(item ?? ''));

  const tags = Array.isArray(currentTagNames)
    ? normalizeTagsArray(currentTagNames)
    : normalizeTagsArray(data.tags ?? root.tags);

  const rawBook = data.character_book && typeof data.character_book === 'object'
    ? data.character_book
    : root.character_book && typeof root.character_book === 'object'
      ? root.character_book
      : null;
  const bookName = trimStr(rawBook?.name || ext.world || '');

  const rawRegex = Array.isArray(ext.regex_scripts)
    ? ext.regex_scripts.filter(item => item && typeof item === 'object')
    : [];

  const th = extractTavernHelperContainer(ext.tavern_helper);

  return {
    fields: {
      name: trimStr(data.name ?? root.name ?? ''),
      description: pick(data.description, root.description),
      personality: pick(data.personality, root.personality),
      scenario: pick(data.scenario, root.scenario),
      mes_example: pick(data.mes_example, root.mes_example),
      system_prompt: pick(data.system_prompt, root.system_prompt),
      post_history_instructions: pick(
        data.post_history_instructions,
        root.post_history_instructions,
      ),
      depth_prompt: normalizeDepthPrompt(ext.depth_prompt),
      creator_notes: pick(data.creator_notes, root.creatorcomment ?? root.creator_notes),
      creator: trimStr(data.creator ?? root.creator ?? ''),
      character_version: trimStr(data.character_version ?? root.character_version ?? ''),
      tags,
    },
    greetings: {
      first_mes: pick(data.first_mes, root.first_mes),
      alternate_greetings,
    },
    worldbook: {
      name: bookName,
      rawBook: rawBook ? structuredClone(rawBook) : null,
      entries: normalizeWorldBookEntries(rawBook),
    },
    regexScripts: structuredClone(rawRegex),
    tavernHelper: th,
  };
}

/**
 * 轻量行级差异摘要生成器：仅抽取改动片段（含上下各 1 行语境），防大卡超长文本卡顿手机。
 */
export function buildCompactTextDiff(oldText, newText, { maxLines = 40 } = {}) {
  const oldStr = normStr(oldText);
  const newStr = normStr(newText);
  if (oldStr === newStr) return [];

  const a = oldStr ? oldStr.split('\n') : [];
  const b = newStr ? newStr.split('\n') : [];

  // 找公共前后缀，大幅加速大文本对比
  let prefix = 0;
  const minLen = Math.min(a.length, b.length);
  while (prefix < minLen && a[prefix] === b[prefix]) prefix += 1;

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const aMid = a.slice(prefix, a.length - suffix);
  const bMid = b.slice(prefix, b.length - suffix);

  const lines = [];
  if (prefix > 0) {
    lines.push({ kind: 'ctx', text: a[prefix - 1] });
  }

  // 若中间变动段不大（<= 160 行乘积 <= 12000），使用精确 LCS 行对比
  if (aMid.length > 0 && bMid.length > 0 && aMid.length * bMid.length <= 12000) {
    const m = aMid.length;
    const n = bMid.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i -= 1) {
      for (let j = n - 1; j >= 0; j -= 1) {
        if (aMid[i] === bMid[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
        else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
    let i = 0;
    let j = 0;
    while (i < m || j < n) {
      if (i < m && j < n && aMid[i] === bMid[j]) {
        lines.push({ kind: 'ctx', text: aMid[i] });
        i += 1;
        j += 1;
      } else if (i < m && (j === n || dp[i + 1][j] >= dp[i][j + 1])) {
        lines.push({ kind: 'del', text: aMid[i] });
        i += 1;
      } else {
        lines.push({ kind: 'add', text: bMid[j] });
        j += 1;
      }
    }
  } else {
    for (const ln of aMid) lines.push({ kind: 'del', text: ln });
    for (const ln of bMid) lines.push({ kind: 'add', text: ln });
  }

  if (suffix > 0) {
    lines.push({ kind: 'ctx', text: a[a.length - suffix] });
  }

  // 折叠连续超过 2 行的未变语境行
  const compact = [];
  let ctxRun = 0;
  for (const row of lines) {
    if (row.kind === 'ctx') {
      ctxRun += 1;
      if (ctxRun <= 1) compact.push(row);
      else if (ctxRun === 2) compact.push({ kind: 'sep', text: '…' });
    } else {
      ctxRun = 0;
      compact.push(row);
    }
    if (compact.length >= maxLines) {
      compact.push({ kind: 'sep', text: '… 其余改动已折叠' });
      break;
    }
  }
  return compact;
}

function formatCharDelta(oldStr, newStr) {
  const diff = normStr(newStr).length - normStr(oldStr).length;
  if (diff === 0) return '字数相同';
  return diff > 0 ? `+${diff} 字` : `${diff} 字`;
}

function snippetOf(text, maxLen = 52) {
  const clean = normStr(text).replace(/\s+/g, ' ').trim();
  if (!clean) return '（空）';
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
}

function worldEntryDisplayTitle(entry, idx = 0) {
  if (entry?.comment) return entry.comment;
  if (entry?.keys?.length) return entry.keys.slice(0, 3).join(' / ');
  return `未命名条目 #${idx + 1}`;
}

function worldEntryKeysSig(entry) {
  return [...(entry?.keys || [])]
    .map(k => k.toLowerCase())
    .sort()
    .join('|');
}

function describeWorldEntryChanges(oldEntry, newEntry) {
  const changes = [];
  if (oldEntry.content !== newEntry.content) changes.push('正文');
  if (worldEntryKeysSig(oldEntry) !== worldEntryKeysSig(newEntry)) changes.push('关键词');
  if (oldEntry.comment !== newEntry.comment) changes.push('标题');
  if (oldEntry.enabled !== newEntry.enabled) changes.push(newEntry.enabled ? '改为启用' : '改为停用');
  if (oldEntry.constant !== newEntry.constant) changes.push(newEntry.constant ? '改为蓝灯' : '改为绿灯');
  if (oldEntry.position !== newEntry.position || (oldEntry.position === 4 && oldEntry.depth !== newEntry.depth)) {
    changes.push('插入位置');
  }
  if (oldEntry.order !== newEntry.order) changes.push('顺序');
  return changes;
}

function regexSignature(item) {
  return JSON.stringify({
    scriptName: trimStr(item?.scriptName),
    findRegex: normStr(item?.findRegex),
    replaceString: normStr(item?.replaceString),
    disabled: Boolean(item?.disabled),
    placement: Array.isArray(item?.placement) ? item.placement : [],
    markdownOnly: Boolean(item?.markdownOnly),
    promptOnly: Boolean(item?.promptOnly),
    runOnEdit: Boolean(item?.runOnEdit),
    substituteRegex: Number(item?.substituteRegex || 0),
    minDepth: item?.minDepth ?? null,
    maxDepth: item?.maxDepth ?? null,
  });
}

function scriptSignature(item) {
  return JSON.stringify({
    name: trimStr(item?.name),
    enabled: item?.enabled !== false,
    content: normStr(item?.content),
    info: normStr(item?.info),
    button: item?.button ?? null,
    data: item?.data ?? null,
    type: item?.type ?? 'script',
    scripts: Array.isArray(item?.scripts) ? item.scripts : undefined,
  });
}

/**
 * 对比当前角色卡与待导入新卡，生成 6 大模块的结构化差异模型与默认勾选集合。
 */
export function computeCharacterCardDiff(
  currentSnap,
  incomingSnap,
  {
    hasCoverImage = false,
    currentWorldBookData = null,
    currentWorldBookName = '',
  } = {},
) {
  const cur = currentSnap || normalizeCardSnapshot({});
  const inc = incomingSnap || normalizeCardSnapshot({});
  const modules = [];

  // 1. 封面图
  modules.push({
    id: 'cover',
    title: '封面图',
    changed: Boolean(hasCoverImage),
    defaultChecked: Boolean(hasCoverImage),
    summary: hasCoverImage ? '新卡包含封面图（若已自换立绘可取消勾选）' : 'JSON 文件不含封面图',
    unchangedCount: 0,
    items: hasCoverImage
      ? [
          {
            id: 'cover:image',
            label: '替换角色卡原始封面图',
            status: 'modified',
            meta: 'PNG 立绘',
            defaultChecked: true,
          },
        ]
      : [],
  });

  // 2. 基础设定与元数据
  const profileItems = [];
  let profileUnchanged = 0;
  for (const spec of PROFILE_FIELD_SPECS) {
    let oldVal = '';
    let newVal = '';
    let isDiff = false;
    if (spec.key === 'depth_prompt') {
      const oldDp = cur.fields.depth_prompt;
      const newDp = inc.fields.depth_prompt;
      oldVal = formatDepthPromptForDisplay(oldDp);
      newVal = formatDepthPromptForDisplay(newDp);
      isDiff =
        oldDp.prompt !== newDp.prompt ||
        (Boolean(oldDp.prompt.trim() || newDp.prompt.trim()) &&
          (oldDp.depth !== newDp.depth || oldDp.role !== newDp.role));
    } else if (spec.key === 'tags') {
      const oldTags = cur.fields.tags || [];
      const newTags = inc.fields.tags || [];
      oldVal = oldTags.join(', ');
      newVal = newTags.join(', ');
      isDiff =
        oldTags.length !== newTags.length || oldTags.some((t, idx) => newTags[idx] !== t);
    } else {
      oldVal = normStr(cur.fields[spec.key] ?? '');
      newVal = normStr(inc.fields[spec.key] ?? '');
      isDiff = oldVal !== newVal;
    }

    if (!isDiff) {
      profileUnchanged += 1;
      continue;
    }
    const status = !oldVal.trim() && newVal.trim() ? 'added' : oldVal.trim() && !newVal.trim() ? 'removed' : 'modified';
    profileItems.push({
      id: `profile:${spec.key}`,
      fieldKey: spec.key,
      label: spec.label,
      status,
      meta: spec.key === 'tags' ? `${(inc.fields.tags || []).length} 个标签` : formatCharDelta(oldVal, newVal),
      oldText: oldVal,
      newText: newVal,
      defaultChecked: true,
    });
  }
  modules.push({
    id: 'profile',
    title: '基础设定与备注',
    changed: profileItems.length > 0,
    defaultChecked: profileItems.length > 0,
    summary:
      profileItems.length > 0
        ? `变动 ${profileItems.length} 项（${profileItems.slice(0, 3).map(it => it.label).join('、')}${profileItems.length > 3 ? ' 等' : ''}）`
        : '全部基础设定一致',
    unchangedCount: profileUnchanged,
    items: profileItems,
  });

  // 3. 开场白与备选开场白
  const greetingItems = [];
  let greetingUnchanged = 0;
  if (cur.greetings.first_mes !== inc.greetings.first_mes) {
    greetingItems.push({
      id: 'greetings:first_mes',
      kind: 'first_mes',
      label: '默认开场白',
      status: !cur.greetings.first_mes.trim() ? 'added' : 'modified',
      meta: formatCharDelta(cur.greetings.first_mes, inc.greetings.first_mes),
      oldText: cur.greetings.first_mes,
      newText: inc.greetings.first_mes,
      defaultChecked: true,
    });
  } else {
    greetingUnchanged += 1;
  }

  const curAlts = cur.greetings.alternate_greetings || [];
  const incAlts = inc.greetings.alternate_greetings || [];
  const maxAltLen = Math.max(curAlts.length, incAlts.length);
  for (let i = 0; i < maxAltLen; i += 1) {
    const hasCur = i < curAlts.length;
    const hasInc = i < incAlts.length;
    if (hasCur && hasInc) {
      if (curAlts[i] === incAlts[i]) {
        greetingUnchanged += 1;
      } else {
        greetingItems.push({
          id: `greetings:alt:${i}`,
          kind: 'alt_modified',
          index: i,
          label: `备选开场白 #${i + 1}`,
          status: 'modified',
          meta: formatCharDelta(curAlts[i], incAlts[i]),
          oldText: curAlts[i],
          newText: incAlts[i],
          defaultChecked: true,
        });
      }
    } else if (hasInc && !hasCur) {
      greetingItems.push({
        id: `greetings:alt:${i}`,
        kind: 'alt_added',
        index: i,
        label: `备选开场白 #${i + 1}`,
        status: 'added',
        meta: snippetOf(incAlts[i], 28),
        oldText: '',
        newText: incAlts[i],
        defaultChecked: true,
      });
    } else if (hasCur && !hasInc) {
      greetingItems.push({
        id: `greetings:alt:${i}`,
        kind: 'alt_local',
        index: i,
        label: `备选开场白 #${i + 1}（仅本地）`,
        status: 'localOnly',
        meta: '默认保留本地',
        oldText: curAlts[i],
        newText: '',
        defaultChecked: false,
      });
    }
  }
  const greetAdded = greetingItems.filter(it => it.status === 'added').length;
  const greetMod = greetingItems.filter(it => it.status === 'modified').length;
  const greetLocal = greetingItems.filter(it => it.status === 'localOnly').length;
  const greetParts = [];
  if (greetMod) greetParts.push(`修改 ${greetMod} 条`);
  if (greetAdded) greetParts.push(`新增 ${greetAdded} 条`);
  if (greetLocal) greetParts.push(`保留本地 ${greetLocal} 条`);
  modules.push({
    id: 'greetings',
    title: '开场白与备选',
    changed: greetingItems.length > 0,
    defaultChecked: greetingItems.some(it => it.defaultChecked),
    summary: greetParts.length > 0 ? greetParts.join(' · ') : '开场白完全一致',
    unchangedCount: greetingUnchanged,
    items: greetingItems,
  });

  // 4. 内嵌世界书（优先对比用户当前真实绑定的磁盘世界书，兜底对比卡内 character_book）
  const curBookEntries = currentWorldBookData
    ? normalizeWorldBookEntries(currentWorldBookData)
    : cur.worldbook.entries;
  const incBookEntries = inc.worldbook.entries;
  const targetWorldBookName = trimStr(currentWorldBookName || cur.worldbook.name || inc.worldbook.name);
  const wbItems = [];
  let wbUnchanged = 0;

  if (incBookEntries.length > 0) {
    const matchedCurIndices = new Set();

    const findCurMatch = incEntry => {
      // 1) 同名 comment 精确匹配
      if (incEntry.comment) {
        for (let ci = 0; ci < curBookEntries.length; ci += 1) {
          if (matchedCurIndices.has(ci)) continue;
          if (curBookEntries[ci].comment === incEntry.comment) return ci;
        }
      }
      // 2) 同关键词集合匹配
      const incKSig = worldEntryKeysSig(incEntry);
      if (incKSig) {
        for (let ci = 0; ci < curBookEntries.length; ci += 1) {
          if (matchedCurIndices.has(ci)) continue;
          if (worldEntryKeysSig(curBookEntries[ci]) === incKSig) return ci;
        }
      }
      // 3) 同正文内容匹配（改名未改文）
      if (incEntry.content.trim()) {
        for (let ci = 0; ci < curBookEntries.length; ci += 1) {
          if (matchedCurIndices.has(ci)) continue;
          if (curBookEntries[ci].content === incEntry.content) return ci;
        }
      }
      return -1;
    };

    for (let ii = 0; ii < incBookEntries.length; ii += 1) {
      const incEntry = incBookEntries[ii];
      const matchIdx = findCurMatch(incEntry);
      if (matchIdx >= 0) {
        matchedCurIndices.add(matchIdx);
        const curEntry = curBookEntries[matchIdx];
        const diffs = describeWorldEntryChanges(curEntry, incEntry);
        if (diffs.length === 0) {
          wbUnchanged += 1;
        } else {
          wbItems.push({
            id: `wb:mod:${ii}:${matchIdx}`,
            kind: 'modified',
            incomingIndex: ii,
            currentIndex: matchIdx,
            currentUid: curEntry.uid,
            label: worldEntryDisplayTitle(incEntry, ii),
            status: 'modified',
            meta: diffs.slice(0, 3).join(' · '),
            oldText: curEntry.content,
            newText: incEntry.content,
            incomingEntry: incEntry,
            currentEntry: curEntry,
            defaultChecked: true,
          });
        }
      } else {
        wbItems.push({
          id: `wb:add:${ii}`,
          kind: 'added',
          incomingIndex: ii,
          label: worldEntryDisplayTitle(incEntry, ii),
          status: 'added',
          meta: incEntry.constant ? '蓝灯常驻' : incEntry.keys.length ? `绿灯 · ${incEntry.keys[0]}` : '新条目',
          oldText: '',
          newText: incEntry.content,
          incomingEntry: incEntry,
          defaultChecked: true,
        });
      }
    }

    for (let ci = 0; ci < curBookEntries.length; ci += 1) {
      if (matchedCurIndices.has(ci)) continue;
      const curEntry = curBookEntries[ci];
      wbItems.push({
        id: `wb:local:${ci}`,
        kind: 'localOnly',
        currentIndex: ci,
        currentUid: curEntry.uid,
        label: worldEntryDisplayTitle(curEntry, ci),
        status: 'localOnly',
        meta: '默认保留本地条目（勾选才移除）',
        oldText: curEntry.content,
        newText: '',
        currentEntry: curEntry,
        defaultChecked: false,
      });
    }
  }

  const wbAdded = wbItems.filter(it => it.status === 'added').length;
  const wbMod = wbItems.filter(it => it.status === 'modified').length;
  const wbLocal = wbItems.filter(it => it.status === 'localOnly').length;
  const wbParts = [];
  if (wbAdded) wbParts.push(`新增 ${wbAdded} 条`);
  if (wbMod) wbParts.push(`修改 ${wbMod} 条`);
  if (wbLocal) wbParts.push(`保留本地 ${wbLocal} 条`);
  modules.push({
    id: 'worldbook',
    title: targetWorldBookName ? `内嵌世界书 · ${targetWorldBookName}` : '内嵌世界书',
    changed: wbItems.length > 0,
    defaultChecked: wbItems.some(it => it.defaultChecked),
    summary:
      incBookEntries.length === 0
        ? '新卡不含内嵌世界书'
        : wbParts.length > 0
          ? wbParts.join(' · ')
          : `全部 ${wbUnchanged} 条世界书条目一致`,
    unchangedCount: wbUnchanged,
    targetWorldBookName,
    usingLiveDiskBook: Boolean(currentWorldBookData),
    items: wbItems,
  });

  // 5. 局部正则
  const curRegex = cur.regexScripts || [];
  const incRegex = inc.regexScripts || [];
  const rxItems = [];
  let rxUnchanged = 0;
  if (incRegex.length > 0 || curRegex.length > 0) {
    const matchedCurRx = new Set();
    const findCurRx = incItem => {
      const incId = trimStr(incItem?.id);
      if (incId) {
        for (let ci = 0; ci < curRegex.length; ci += 1) {
          if (matchedCurRx.has(ci)) continue;
          if (trimStr(curRegex[ci]?.id) === incId) return ci;
        }
      }
      const incName = trimStr(incItem?.scriptName);
      if (incName) {
        for (let ci = 0; ci < curRegex.length; ci += 1) {
          if (matchedCurRx.has(ci)) continue;
          if (trimStr(curRegex[ci]?.scriptName) === incName) return ci;
        }
      }
      return -1;
    };

    for (let ii = 0; ii < incRegex.length; ii += 1) {
      const incItem = incRegex[ii];
      const ci = findCurRx(incItem);
      const label = trimStr(incItem?.scriptName) || `局部正则 #${ii + 1}`;
      if (ci >= 0) {
        matchedCurRx.add(ci);
        if (regexSignature(curRegex[ci]) === regexSignature(incItem)) {
          rxUnchanged += 1;
        } else {
          rxItems.push({
            id: `rx:mod:${ii}:${ci}`,
            kind: 'modified',
            incomingIndex: ii,
            currentIndex: ci,
            label,
            status: 'modified',
            meta: '规则或替换内容已更新',
            oldText: `匹配: ${normStr(curRegex[ci].findRegex)}\n替换:\n${normStr(curRegex[ci].replaceString)}`,
            newText: `匹配: ${normStr(incItem.findRegex)}\n替换:\n${normStr(incItem.replaceString)}`,
            incomingItem: incItem,
            defaultChecked: true,
          });
        }
      } else {
        rxItems.push({
          id: `rx:add:${ii}`,
          kind: 'added',
          incomingIndex: ii,
          label,
          status: 'added',
          meta: incItem.disabled ? '新增（默认停用）' : '新增正则',
          oldText: '',
          newText: `匹配: ${normStr(incItem.findRegex)}\n替换:\n${normStr(incItem.replaceString)}`,
          incomingItem: incItem,
          defaultChecked: true,
        });
      }
    }

    if (incRegex.length > 0) {
      for (let ci = 0; ci < curRegex.length; ci += 1) {
        if (matchedCurRx.has(ci)) continue;
        const curItem = curRegex[ci];
        rxItems.push({
          id: `rx:local:${ci}`,
          kind: 'localOnly',
          currentIndex: ci,
          label: trimStr(curItem?.scriptName) || `局部正则 #${ci + 1}`,
          status: 'localOnly',
          meta: '默认保留本地正则（勾选才移除）',
          oldText: `匹配: ${normStr(curItem.findRegex)}\n替换:\n${normStr(curItem.replaceString)}`,
          newText: '',
          defaultChecked: false,
        });
      }
    }
  }
  const rxAdded = rxItems.filter(it => it.status === 'added').length;
  const rxMod = rxItems.filter(it => it.status === 'modified').length;
  const rxLocal = rxItems.filter(it => it.status === 'localOnly').length;
  const rxParts = [];
  if (rxAdded) rxParts.push(`新增 ${rxAdded} 条`);
  if (rxMod) rxParts.push(`修改 ${rxMod} 条`);
  if (rxLocal) rxParts.push(`保留本地 ${rxLocal} 条`);
  modules.push({
    id: 'regex',
    title: '局部正则',
    changed: rxItems.length > 0,
    defaultChecked: rxItems.some(it => it.defaultChecked),
    summary: rxParts.length > 0 ? rxParts.join(' · ') : '局部正则无变化',
    unchangedCount: rxUnchanged,
    items: rxItems,
  });

  // 6. 局部酒馆助手脚本（状态栏 / 小手机 / MVU 等）
  const curScripts = cur.tavernHelper.scripts || [];
  const incScripts = inc.tavernHelper.scripts || [];
  const scItems = [];
  let scUnchanged = 0;
  if (incScripts.length > 0 || curScripts.length > 0) {
    const matchedCurSc = new Set();
    const findCurSc = incItem => {
      const incId = trimStr(incItem?.id);
      if (incId) {
        for (let ci = 0; ci < curScripts.length; ci += 1) {
          if (matchedCurSc.has(ci)) continue;
          if (trimStr(curScripts[ci]?.id) === incId) return ci;
        }
      }
      const incName = trimStr(incItem?.name);
      if (incName) {
        for (let ci = 0; ci < curScripts.length; ci += 1) {
          if (matchedCurSc.has(ci)) continue;
          if (trimStr(curScripts[ci]?.name) === incName) return ci;
        }
      }
      return -1;
    };

    for (let ii = 0; ii < incScripts.length; ii += 1) {
      const incItem = incScripts[ii];
      const ci = findCurSc(incItem);
      const label = trimStr(incItem?.name) || `角色脚本 #${ii + 1}`;
      if (ci >= 0) {
        matchedCurSc.add(ci);
        if (scriptSignature(curScripts[ci]) === scriptSignature(incItem)) {
          scUnchanged += 1;
        } else {
          scItems.push({
            id: `sc:mod:${ii}:${ci}`,
            kind: 'modified',
            incomingIndex: ii,
            currentIndex: ci,
            label,
            status: 'modified',
            meta: formatCharDelta(curScripts[ci]?.content || '', incItem?.content || ''),
            oldText: normStr(curScripts[ci]?.content || JSON.stringify(curScripts[ci], null, 2)),
            newText: normStr(incItem?.content || JSON.stringify(incItem, null, 2)),
            incomingItem: incItem,
            defaultChecked: true,
          });
        }
      } else {
        scItems.push({
          id: `sc:add:${ii}`,
          kind: 'added',
          incomingIndex: ii,
          label,
          status: 'added',
          meta: '新增局部脚本',
          oldText: '',
          newText: normStr(incItem?.content || JSON.stringify(incItem, null, 2)),
          incomingItem: incItem,
          defaultChecked: true,
        });
      }
    }

    if (incScripts.length > 0) {
      for (let ci = 0; ci < curScripts.length; ci += 1) {
        if (matchedCurSc.has(ci)) continue;
        const curItem = curScripts[ci];
        scItems.push({
          id: `sc:local:${ci}`,
          kind: 'localOnly',
          currentIndex: ci,
          label: trimStr(curItem?.name) || `角色脚本 #${ci + 1}`,
          status: 'localOnly',
          meta: '默认保留本地脚本（勾选才移除）',
          oldText: normStr(curItem?.content || ''),
          newText: '',
          defaultChecked: false,
        });
      }
    }
  }

  // 脚本初始变量（若新卡带变量且与旧卡不同）
  const curVarsStr = cur.tavernHelper.variables ? JSON.stringify(cur.tavernHelper.variables) : '';
  const incVarsStr = inc.tavernHelper.variables ? JSON.stringify(inc.tavernHelper.variables) : '';
  if (incVarsStr && curVarsStr !== incVarsStr) {
    scItems.push({
      id: 'sc:variables',
      kind: 'variables',
      label: '酒馆助手脚本变量 (variables)',
      status: curVarsStr ? 'modified' : 'added',
      meta: '扩展变量配置变化',
      oldText: cur.tavernHelper.variables ? JSON.stringify(cur.tavernHelper.variables, null, 2) : '',
      newText: JSON.stringify(inc.tavernHelper.variables, null, 2),
      defaultChecked: true,
    });
  }

  const scAdded = scItems.filter(it => it.status === 'added').length;
  const scMod = scItems.filter(it => it.status === 'modified').length;
  const scLocal = scItems.filter(it => it.status === 'localOnly').length;
  const scParts = [];
  if (scAdded) scParts.push(`新增 ${scAdded} 项`);
  if (scMod) scParts.push(`修改 ${scMod} 项`);
  if (scLocal) scParts.push(`保留本地 ${scLocal} 项`);
  modules.push({
    id: 'scripts',
    title: '局部脚本（酒馆助手）',
    changed: scItems.length > 0,
    defaultChecked: scItems.some(it => it.defaultChecked),
    summary: scParts.length > 0 ? scParts.join(' · ') : '局部脚本无变化',
    unchangedCount: scUnchanged,
    items: scItems,
  });

  const defaultSelectedIds = new Set();
  for (const mod of modules) {
    for (const item of mod.items) {
      if (item.defaultChecked) defaultSelectedIds.add(item.id);
    }
  }

  const changedModulesCount = modules.filter(m => m.changed).length;
  return {
    modules,
    defaultSelectedIds,
    changedModulesCount,
    oldVersion: cur.fields.character_version,
    newVersion: inc.fields.character_version,
    oldName: cur.fields.name,
    newName: inc.fields.name,
  };
}

function buildDiskEntryFromIncoming(incEntry, uid) {
  const raw = incEntry?.raw && typeof incEntry.raw === 'object' ? incEntry.raw : {};
  const ext = raw.extensions && typeof raw.extensions === 'object' ? raw.extensions : {};
  // 若已是标准酒馆磁盘条目形态则保留其全部高级字段
  if ('key' in raw && 'disable' in raw && !('keys' in raw)) {
    return {
      ...structuredClone(raw),
      uid,
      key: [...incEntry.keys],
      keysecondary: [...incEntry.secondaryKeys],
      comment: incEntry.comment,
      content: incEntry.content,
      constant: incEntry.constant,
      selective: incEntry.selective,
      order: incEntry.order,
      position: incEntry.position,
      depth: incEntry.depth,
      disable: !incEntry.enabled,
    };
  }
  // 将 V2 character_book 单条转为标准酒馆世界书条目
  const converted = convertEmbeddedCharacterBookToWorldInfo({ entries: [raw] });
  const first = Object.values(converted?.entries || {})[0] || {};
  return {
    ...first,
    uid,
    key: [...incEntry.keys],
    keysecondary: [...incEntry.secondaryKeys],
    comment: incEntry.comment,
    content: incEntry.content,
    constant: incEntry.constant,
    selective: incEntry.selective,
    order: incEntry.order,
    position: incEntry.position,
    depth: ext.depth !== undefined ? Number(ext.depth) : incEntry.depth,
    disable: !incEntry.enabled,
  };
}

function diskBookToEmbeddedV2Book(diskBook, bookName) {
  const entriesObj = diskBook?.entries && typeof diskBook.entries === 'object' ? diskBook.entries : {};
  const v2Entries = Object.values(entriesObj).map((entry, idx) => ({
    id: Number.isFinite(Number(entry?.uid)) ? Number(entry.uid) : idx,
    keys: Array.isArray(entry?.key) ? [...entry.key] : [],
    secondary_keys: Array.isArray(entry?.keysecondary) ? [...entry.keysecondary] : [],
    comment: String(entry?.comment ?? ''),
    content: String(entry?.content ?? ''),
    constant: Boolean(entry?.constant),
    selective: entry?.selective !== false,
    insertion_order: Number.isFinite(Number(entry?.order)) ? Number(entry.order) : 100,
    enabled: !Boolean(entry?.disable),
    position: Number(entry?.position) === 1 ? 'after_char' : 'before_char',
    extensions: {
      position: Number.isFinite(Number(entry?.position)) ? Number(entry.position) : 0,
      exclude_recursion: Boolean(entry?.excludeRecursion),
      display_index: Number.isFinite(Number(entry?.displayIndex)) ? Number(entry.displayIndex) : idx,
      probability: Number.isFinite(Number(entry?.probability)) ? Number(entry.probability) : 100,
      useProbability: entry?.useProbability !== false,
      depth: Number.isFinite(Number(entry?.depth)) ? Number(entry.depth) : 4,
      selectiveLogic: Number.isFinite(Number(entry?.selectiveLogic)) ? Number(entry.selectiveLogic) : 0,
      group: String(entry?.group ?? ''),
      group_override: Boolean(entry?.groupOverride),
      group_weight: Number.isFinite(Number(entry?.groupWeight)) ? Number(entry.groupWeight) : 100,
      prevent_recursion: Boolean(entry?.preventRecursion),
      delay_until_recursion: Boolean(entry?.delayUntilRecursion),
      scan_depth: entry?.scanDepth ?? null,
      match_whole_words: entry?.matchWholeWords ?? null,
      use_group_scoring: entry?.useGroupScoring ?? false,
      case_sensitive: entry?.caseSensitive ?? null,
      automation_id: String(entry?.automationId ?? ''),
      role: Number.isFinite(Number(entry?.role)) ? Number(entry.role) : 0,
      vectorized: Boolean(entry?.vectorized),
      sticky: Number.isFinite(Number(entry?.sticky)) ? Number(entry.sticky) : 0,
      cooldown: Number.isFinite(Number(entry?.cooldown)) ? Number(entry.cooldown) : 0,
      delay: Number.isFinite(Number(entry?.delay)) ? Number(entry.delay) : 0,
    },
  }));
  return {
    name: bookName || '',
    entries: v2Entries,
  };
}

function rebuildTavernHelperPayload(existingTh, mergedScripts, mergedVariables) {
  if (existingTh?.format === 'tuple' && Array.isArray(existingTh.raw)) {
    const next = structuredClone(existingTh.raw);
    const scIdx = next.findIndex(item => Array.isArray(item) && item[0] === 'scripts');
    if (scIdx >= 0) next[scIdx] = ['scripts', mergedScripts];
    else next.push(['scripts', mergedScripts]);
    if (mergedVariables !== null) {
      const varIdx = next.findIndex(item => Array.isArray(item) && item[0] === 'variables');
      if (varIdx >= 0) next[varIdx] = ['variables', mergedVariables];
      else next.push(['variables', mergedVariables]);
    }
    return next;
  }
  const baseObj =
    existingTh?.format === 'object' && existingTh.raw && typeof existingTh.raw === 'object'
      ? structuredClone(existingTh.raw)
      : {};
  baseObj.scripts = mergedScripts;
  if (mergedVariables !== null) {
    baseObj.variables = mergedVariables;
  }
  return baseObj;
}

/**
 * 按玩家勾选结果无损局部合并更新当前角色卡（不覆盖未勾选项，保留全部聊天存档与群聊）。
 */
export async function applySelectiveCharacterCardUpdate({
  file = null,
  diffModel,
  selectedIds,
  incomingSnap,
  currentWorldBookData = null,
  getContext,
  avatar = '',
  fetchImpl = globalThis.fetch,
  doc = globalThis.document,
} = {}) {
  const sel = selectedIds instanceof Set ? selectedIds : new Set(Array.isArray(selectedIds) ? selectedIds : []);
  if (sel.size === 0) {
    throw new Error('请至少勾选一项要更新的内容');
  }

  await ensureCharacterUnshallowed({ getContext, avatar, fetchImpl, doc });
  const ctx = getContext?.();
  const profile = readActiveCharacterProfile(ctx, { doc });
  const targetAvatar =
    (typeof avatar === 'string' && avatar.trim()) ||
    (profile?.kind === 'char' ? profile.avatar : '') ||
    '';
  const chars = Array.isArray(ctx?.characters) ? ctx.characters : [];
  let chid = Number(ctx?.characterId);
  let char = Number.isInteger(chid) && chars[chid]?.avatar === targetAvatar ? chars[chid] : null;
  if (!char && targetAvatar) {
    const idx = chars.findIndex(c => c && c.avatar === targetAvatar);
    if (idx >= 0) {
      chid = idx;
      char = chars[idx];
    }
  }
  if (!char || !targetAvatar) {
    throw new Error('未找到当前角色卡，无法应用局部更新');
  }

  const appliedModules = [];
  const mergePayload = { avatar: targetAvatar, data: {} };
  let hasMergePayload = false;

  const byMod = Object.fromEntries((diffModel?.modules || []).map(m => [m.id, m]));

  // 1) 基础设定与元数据
  const profMod = byMod.profile;
  const checkedProfile = (profMod?.items || []).filter(it => sel.has(it.id));
  if (checkedProfile.length > 0) {
    appliedModules.push('基础设定');
    hasMergePayload = true;
    for (const item of checkedProfile) {
      const k = item.fieldKey;
      if (k === 'name') {
        const nextName = incomingSnap.fields.name || char.name;
        mergePayload.name = nextName;
        mergePayload.data.name = nextName;
      } else if (k === 'description' || k === 'personality' || k === 'scenario' || k === 'mes_example') {
        mergePayload[k] = incomingSnap.fields[k];
        mergePayload.data[k] = incomingSnap.fields[k];
      } else if (k === 'creator_notes') {
        mergePayload.creatorcomment = incomingSnap.fields.creator_notes;
        mergePayload.data.creator_notes = incomingSnap.fields.creator_notes;
      } else if (k === 'system_prompt' || k === 'post_history_instructions' || k === 'creator' || k === 'character_version') {
        mergePayload.data[k] = incomingSnap.fields[k];
      } else if (k === 'depth_prompt') {
        mergePayload.data.extensions = mergePayload.data.extensions || {};
        mergePayload.data.extensions.depth_prompt = structuredClone(incomingSnap.fields.depth_prompt);
      } else if (k === 'tags') {
        mergePayload.data.tags = [...(incomingSnap.fields.tags || [])];
        mergePayload.tags = [...(incomingSnap.fields.tags || [])];
        // 同步到酒馆原生标签表
        for (const tagName of incomingSnap.fields.tags || []) {
          try {
            addTagToEntity(ctx, targetAvatar, tagName, { kind: 'character' });
          } catch {
            // ignore
          }
        }
      }
    }
  }

  // 2) 开场白与备选开场白
  const greetMod = byMod.greetings;
  const checkedGreet = (greetMod?.items || []).filter(it => sel.has(it.id));
  if (checkedGreet.length > 0) {
    appliedModules.push('开场白');
    hasMergePayload = true;
    const firstChecked = checkedGreet.some(it => it.kind === 'first_mes');
    if (firstChecked) {
      mergePayload.first_mes = incomingSnap.greetings.first_mes;
      mergePayload.data.first_mes = incomingSnap.greetings.first_mes;
    }
    const altItems = checkedGreet.filter(it => it.kind !== 'first_mes');
    if (altItems.length > 0) {
      const curAlts = Array.isArray(char.data?.alternate_greetings)
        ? [...char.data.alternate_greetings]
        : [];
      const incAlts = incomingSnap.greetings.alternate_greetings || [];
      const removedLocalIndices = new Set();
      for (const item of altItems) {
        if (item.kind === 'alt_modified' && item.index < curAlts.length) {
          curAlts[item.index] = incAlts[item.index] ?? '';
        } else if (item.kind === 'alt_added') {
          curAlts.push(incAlts[item.index] ?? '');
        } else if (item.kind === 'alt_local') {
          removedLocalIndices.add(item.index);
        }
      }
      const finalAlts = curAlts.filter((_, idx) => !removedLocalIndices.has(idx));
      mergePayload.data.alternate_greetings = finalAlts;
    }
  }

  // 3) 内嵌世界书（先合并并保存至酒馆磁盘世界书，再同步写入角色卡内嵌 character_book）
  const wbMod = byMod.worldbook;
  const checkedWb = (wbMod?.items || []).filter(it => sel.has(it.id));
  let savedWorldBookName = '';
  if (checkedWb.length > 0) {
    appliedModules.push('内嵌世界书');
    const targetBookName =
      wbMod.targetWorldBookName ||
      trimStr(char.data?.extensions?.world) ||
      trimStr(incomingSnap.worldbook.name) ||
      `${trimStr(char.name || incomingSnap.fields.name || 'Character')} 世界书`;

    let diskBook = null;
    if (currentWorldBookData && typeof currentWorldBookData === 'object') {
      diskBook = structuredClone(currentWorldBookData);
    } else if (char.data?.character_book) {
      diskBook = convertEmbeddedCharacterBookToWorldInfo(char.data.character_book);
    } else {
      diskBook = { entries: {} };
    }
    if (!diskBook.entries || typeof diskBook.entries !== 'object') {
      diskBook.entries = {};
    }

    const existingEntriesArr = Object.entries(diskBook.entries);
    const findDiskKeyForItem = item => {
      const uidStr = String(item.currentUid ?? '');
      if (uidStr && diskBook.entries[uidStr]) return uidStr;
      for (const [k, entry] of existingEntriesArr) {
        if (String(entry?.uid ?? '') === uidStr && uidStr !== '') return k;
      }
      const curList = normalizeWorldBookEntries(diskBook);
      const target = curList[item.currentIndex];
      if (!target) return '';
      for (const [k, entry] of Object.entries(diskBook.entries)) {
        if (
          trimStr(entry?.comment) === target.comment &&
          normStr(entry?.content) === target.content
        ) {
          return k;
        }
      }
      return '';
    };

    let nextUid = 0;
    for (const [k, entry] of Object.entries(diskBook.entries)) {
      const n = Number(entry?.uid ?? k);
      if (Number.isFinite(n) && n >= nextUid) nextUid = n + 1;
    }

    for (const item of checkedWb) {
      if (item.kind === 'modified') {
        const diskKey = findDiskKeyForItem(item);
        const targetUid = diskKey
          ? Number.isFinite(Number(diskBook.entries[diskKey]?.uid))
            ? Number(diskBook.entries[diskKey].uid)
            : Number.isFinite(Number(diskKey))
              ? Number(diskKey)
              : nextUid++
          : nextUid++;
        const mergedEntry = buildDiskEntryFromIncoming(item.incomingEntry, targetUid);
        diskBook.entries[diskKey || String(targetUid)] = mergedEntry;
      } else if (item.kind === 'added') {
        const uid = nextUid++;
        diskBook.entries[String(uid)] = buildDiskEntryFromIncoming(item.incomingEntry, uid);
      } else if (item.kind === 'localOnly') {
        const diskKey = findDiskKeyForItem(item);
        if (diskKey) delete diskBook.entries[diskKey];
      }
    }

    await saveHostWorldBook(targetBookName, diskBook, {
      getContext,
      fetchImpl,
      doc,
    });
    savedWorldBookName = targetBookName;

    if (!trimStr(char.data?.extensions?.world)) {
      try {
        await bindCharacterPrimaryWorldBook(targetBookName, {
          getContext,
          chid,
          fetchImpl,
          doc,
        });
      } catch {
        // ignore bind failure if host offline
      }
    }

    mergePayload.data.character_book = diskBookToEmbeddedV2Book(diskBook, targetBookName);
    mergePayload.data.extensions = mergePayload.data.extensions || {};
    mergePayload.data.extensions.world = trimStr(char.data?.extensions?.world) || targetBookName;
    hasMergePayload = true;
  }

  // 4) 提交角色属性局部合并（先于换封面执行，确保新封面内嵌最新 JSON）
  if (hasMergePayload) {
    const headers =
      typeof ctx?.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };
    const res = await fetchImpl(resolveEndpointHref('api/characters/merge-attributes', doc), {
      method: 'POST',
      headers,
      body: JSON.stringify(mergePayload),
    });
    if (!res?.ok) {
      throw new Error(`局部更新角色设定失败 (HTTP ${res?.status || 0})`);
    }
    // 同步内存中的 char（V1 + V2）
    if (!char.data || typeof char.data !== 'object') char.data = {};
    for (const k of ['name', 'description', 'personality', 'scenario', 'first_mes', 'mes_example', 'creatorcomment', 'tags']) {
      if (mergePayload[k] !== undefined) char[k] = structuredClone(mergePayload[k]);
    }
    for (const [k, v] of Object.entries(mergePayload.data)) {
      if (k === 'extensions' && v && typeof v === 'object') {
        char.data.extensions = {
          ...(char.data.extensions && typeof char.data.extensions === 'object' ? char.data.extensions : {}),
          ...structuredClone(v),
        };
      } else {
        char.data[k] = structuredClone(v);
      }
    }
  }

  // 5) 局部正则合并保存
  const rxMod = byMod.regex;
  const checkedRx = (rxMod?.items || []).filter(it => sel.has(it.id));
  if (checkedRx.length > 0) {
    appliedModules.push('局部正则');
    const curList = Array.isArray(char.data?.extensions?.regex_scripts)
      ? structuredClone(char.data.extensions.regex_scripts)
      : [];
    const removedIdx = new Set();
    for (const item of checkedRx) {
      if (item.kind === 'modified' && item.currentIndex < curList.length) {
        curList[item.currentIndex] = structuredClone(item.incomingItem);
      } else if (item.kind === 'added') {
        curList.push(structuredClone(item.incomingItem));
      } else if (item.kind === 'localOnly') {
        removedIdx.add(item.currentIndex);
      }
    }
    const mergedRegex = curList.filter((_, idx) => !removedIdx.has(idx));
    await saveCharacterScopedRegexScripts(mergedRegex, {
      getContext,
      chid,
      avatar: targetAvatar,
      fetchImpl,
      doc,
    });
  }

  // 6) 局部酒馆助手脚本合并保存
  const scMod = byMod.scripts;
  const checkedSc = (scMod?.items || []).filter(it => sel.has(it.id));
  if (checkedSc.length > 0) {
    appliedModules.push('局部脚本');
    const curTh = extractTavernHelperContainer(char.data?.extensions?.tavern_helper);
    const curScripts = structuredClone(curTh.scripts || []);
    const removedIdx = new Set();
    let mergedVars = curTh.variables;
    for (const item of checkedSc) {
      if (item.kind === 'modified' && item.currentIndex < curScripts.length) {
        curScripts[item.currentIndex] = structuredClone(item.incomingItem);
      } else if (item.kind === 'added') {
        curScripts.push(structuredClone(item.incomingItem));
      } else if (item.kind === 'localOnly') {
        removedIdx.add(item.currentIndex);
      } else if (item.kind === 'variables') {
        mergedVars = structuredClone(incomingSnap.tavernHelper.variables);
      }
    }
    const finalScripts = curScripts.filter((_, idx) => !removedIdx.has(idx));
    const nextThPayload = rebuildTavernHelperPayload(curTh, finalScripts, mergedVars);

    if (typeof ctx?.writeExtensionField === 'function') {
      await ctx.writeExtensionField(chid, 'tavern_helper', nextThPayload);
    } else {
      const headers =
        typeof ctx?.getRequestHeaders === 'function'
          ? ctx.getRequestHeaders()
          : { 'Content-Type': 'application/json' };
      const res = await fetchImpl(resolveEndpointHref('api/characters/merge-attributes', doc), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          avatar: targetAvatar,
          data: { extensions: { tavern_helper: nextThPayload } },
        }),
      });
      if (!res?.ok) {
        throw new Error(`更新角色局部脚本失败 (HTTP ${res?.status || 0})`);
      }
    }
    if (!char.data || typeof char.data !== 'object') char.data = {};
    if (!char.data.extensions || typeof char.data.extensions !== 'object') char.data.extensions = {};
    char.data.extensions.tavern_helper = nextThPayload;
  }

  // 7) 封面图替换（最后执行：酒馆后端 /edit-avatar 会把刚写盘的最新 JSON 无损嵌回新 PNG！）
  if (sel.has('cover:image') && file) {
    appliedModules.push('封面图');
    await replacePrimaryCharacterAvatarFile(file, {
      getContext,
      avatar: targetAvatar,
      fetchImpl,
    });
  }

  const types = ctx?.eventTypes || ctx?.event_types;
  if (types?.CHARACTER_EDITED && typeof ctx?.eventSource?.emit === 'function') {
    try {
      await ctx.eventSource.emit(types.CHARACTER_EDITED, { id: chid, character: char });
    } catch {
      // ignore
    }
  }
  ctx?.saveSettingsDebounced?.();

  return {
    ok: true,
    appliedModules,
    appliedCount: sel.size,
    worldBookName: savedWorldBookName,
  };
}

/**
 * 打开「角色卡更新对比与自选合并」弹窗：
 * - 支持逐项浏览变动、查看改前/改后紧凑文本差异、自由勾选模块或单条；
 * - 同时保留「直接整包替换」一键退路。
 */
export async function openCardUpdateDiffModal({
  file,
  getContext,
  avatar = '',
  doc = globalThis.document,
  toastMessage = () => {},
  onCompleted = null,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!file || !doc?.body) return null;

  const parsed = await parseCharacterCardFile(file);
  if (!parsed.ok) {
    toastMessage(parsed.error || '无法读取该角色卡文件', 'error');
    return null;
  }

  await ensureCharacterUnshallowed({ getContext, avatar, fetchImpl, doc });
  const ctx = getContext?.();
  const profile = readActiveCharacterProfile(ctx, { doc });
  const targetAvatar =
    (typeof avatar === 'string' && avatar.trim()) ||
    (profile?.kind === 'char' ? profile.avatar : '') ||
    '';
  const chars = Array.isArray(ctx?.characters) ? ctx.characters : [];
  const char =
    (Number.isInteger(Number(ctx?.characterId)) && chars[ctx.characterId]?.avatar === targetAvatar
      ? chars[ctx.characterId]
      : chars.find(c => c && c.avatar === targetAvatar)) || null;

  if (!char || !targetAvatar) {
    toastMessage('当前未选中可更新的单人角色卡', 'warning');
    return null;
  }

  // 加载当前绑定的实时磁盘世界书，用于准确识别玩家本地修改与私设条目
  const boundWorldName = trimStr(char.data?.extensions?.world || '');
  let liveWorldBookData = null;
  if (parsed.parseable && boundWorldName && parsed.snapshot?.worldbook?.entries?.length > 0) {
    try {
      liveWorldBookData = await loadHostWorldBook(boundWorldName, { getContext, fetchImpl, doc });
    } catch {
      liveWorldBookData = null;
    }
  }

  const currentTagNames = readEntityTagState(ctx, targetAvatar).assigned.map(t => t.name);
  const currentSnap = normalizeCardSnapshot(char, { currentTagNames });
  const diffModel = parsed.parseable
    ? computeCharacterCardDiff(currentSnap, parsed.snapshot, {
        hasCoverImage: parsed.hasCoverImage,
        currentWorldBookData: liveWorldBookData,
        currentWorldBookName: boundWorldName,
      })
    : null;
  // 差异模型与快照已构造完毕，立即释放整份原始 rawCard 引用以压低 iOS TT 内存常驻峰值
  if (parsed && 'rawCard' in parsed) {
    parsed.rawCard = null;
  }

  const selectedIds = new Set(diffModel ? diffModel.defaultSelectedIds : []);
  const expandedModIds = new Set();
  const expandedItemIds = new Set();
  let busy = false;
  let newCoverObjectUrl = '';
  const hasCoverModule = Boolean(
    parsed.hasCoverImage && diffModel?.modules?.some(m => m.id === 'cover'),
  );
  if (hasCoverModule && typeof globalThis.URL?.createObjectURL === 'function') {
    try {
      newCoverObjectUrl = globalThis.URL.createObjectURL(file);
    } catch {
      newCoverObjectUrl = '';
    }
  }
  const oldCoverThumbUrl = resolveEndpointHref(
    `thumbnail?type=avatar&file=${encodeURIComponent(targetAvatar)}`,
    doc,
  );

  // 移除旧实例防叠层
  doc.getElementById('stm-card-diff-dialog')?.remove?.();

  const el = (tag, cls = '', text = '') => {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };

  const dlg = el('dialog', 'stm-dialog stm-card-diff-dialog');
  dlg.id = 'stm-card-diff-dialog';

  const revokePreviewImagesNow = () => {
    try {
      const imgs = dlg.querySelectorAll?.('img') || [];
      for (const img of imgs) {
        try {
          img.removeAttribute?.('src');
          img.src = '';
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
    if (newCoverObjectUrl && typeof globalThis.URL?.revokeObjectURL === 'function') {
      try {
        globalThis.URL.revokeObjectURL(newCoverObjectUrl);
      } catch {
        // ignore
      }
      newCoverObjectUrl = '';
    }
  };

  const renderLightweightBusyView = statusText => {
    revokePreviewImagesNow();
    dlg.replaceChildren();
    const head = el('div', 'stm-dialog-head stm-cdiff-head');
    head.append(el('div', 'stm-dialog-title', '正在更新角色卡'));
    const body = el('div', 'stm-dialog-body stm-cdiff-body');
    body.append(el('p', 'stm-cdiff-fallback-desc', statusText || '正在处理中，请稍候…'));
    dlg.append(head, body);
  };

  const yieldForIosMemoryRelease = () => {
    const ua = String(globalThis.navigator?.userAgent || '');
    const isIosLike = /iPhone|iPad|iPod/i.test(ua);
    if (!isIosLike) return Promise.resolve();
    return new Promise(resolve => setTimeout(resolve, 36));
  };

  const cleanupAndClose = () => {
    revokePreviewImagesNow();
    try {
      if (dlg.open && typeof dlg.close === 'function') dlg.close();
    } catch {
      // ignore
    }
    dlg.remove?.();
  };

  const renderDiffView = () => {
    const prevScroll = dlg.querySelector?.('.stm-cdiff-body')?.scrollTop || 0;
    dlg.replaceChildren();

    // Header
    const head = el('div', 'stm-dialog-head stm-cdiff-head');
    const titleWrap = el('div', 'stm-cdiff-title-wrap');
    titleWrap.append(el('h3', 'stm-dialog-title', '角色卡更新对比'));
    const subParts = [char.name || targetAvatar, parsed.fileName];
    if (diffModel?.oldVersion || diffModel?.newVersion) {
      if (diffModel.oldVersion !== diffModel.newVersion) {
        subParts.push(`${diffModel.oldVersion || '未标注'} → ${diffModel.newVersion || '未标注'}`);
      }
    }
    titleWrap.append(el('span', 'stm-cdiff-sub', subParts.join(' · ')));

    const closeBtn = el('button', 'stm-icon-btn');
    closeBtn.type = 'button';
    closeBtn.disabled = busy;
    closeBtn.setAttribute('aria-label', '关闭');
    closeBtn.append(createIconNode(doc, 'close', 'stm-inline-svg'));
    closeBtn.addEventListener('click', cleanupAndClose);
    head.append(titleWrap, closeBtn);
    dlg.append(head);

    // Body
    const body = el('div', 'stm-cdiff-body');

    if (!parsed.parseable) {
      const notice = el('div', 'stm-cdiff-fallback-box');
      notice.append(
        el('div', 'stm-cdiff-fallback-title', `待替换文件：${parsed.fileName}`),
        el('p', 'stm-cdiff-fallback-desc', parsed.reason || '该文件暂不支持逐项对比，可直接一键整包替换。'),
      );
      body.append(notice);
    } else {
      const changedMods = diffModel.modules.filter(m => m.changed);
      const unchangedMods = diffModel.modules.filter(m => !m.changed);

      // 顶部状态汇总条 + 快捷全选/清空
      const summaryBar = el('div', 'stm-cdiff-summary-bar');
      const summaryText =
        changedMods.length > 0
          ? `检测到 ${changedMods.length} 项模块有差异 · 未勾选的本地修改将完整保留`
          : '新旧角色卡各项设定完全一致，未检测到差异';
      summaryBar.append(el('span', 'stm-cdiff-summary-text', summaryText));

      if (changedMods.length > 0) {
        const quickActs = el('div', 'stm-cdiff-quick-acts');
        const allDiffBtn = el('button', 'stm-ghost-link', '全选变动');
        allDiffBtn.type = 'button';
        allDiffBtn.disabled = busy;
        allDiffBtn.addEventListener('click', () => {
          selectedIds.clear();
          for (const id of diffModel.defaultSelectedIds) selectedIds.add(id);
          renderDiffView();
        });
        const clearSelBtn = el('button', 'stm-ghost-link', '全不选');
        clearSelBtn.type = 'button';
        clearSelBtn.disabled = busy;
        clearSelBtn.addEventListener('click', () => {
          selectedIds.clear();
          renderDiffView();
        });
        quickActs.append(allDiffBtn, clearSelBtn);
        summaryBar.append(quickActs);
      }
      body.append(summaryBar);

      for (const mod of changedMods) {
        const selectableItems = mod.items || [];
        const checkedCount = selectableItems.filter(it => selectedIds.has(it.id)).length;
        const modChecked = checkedCount > 0;
        const isExpanded = expandedModIds.has(mod.id);

        const card = el('section', `stm-cdiff-card${modChecked ? ' is-selected' : ''}`);
        const cardHead = el('div', 'stm-cdiff-card-head');

        const chkLabel = el('label', 'stm-cdiff-mod-check');
        const chk = el('input', 'stm-cdiff-checkbox');
        chk.type = 'checkbox';
        chk.checked = modChecked;
        chk.disabled = busy;
        chk.indeterminate = checkedCount > 0 && checkedCount < selectableItems.filter(it => it.defaultChecked).length;
        chk.addEventListener('change', () => {
          if (chk.checked) {
            // 勾选模块时只选中默认应更新项（不误勾「仅本地保留」的删除项）
            const defaults = selectableItems.filter(it => it.defaultChecked);
            const toCheck = defaults.length > 0 ? defaults : selectableItems;
            for (const it of toCheck) selectedIds.add(it.id);
          } else {
            for (const it of selectableItems) selectedIds.delete(it.id);
          }
          renderDiffView();
        });
        const modMetaWrap = el('span', 'stm-cdiff-mod-meta');
        modMetaWrap.append(
          el('strong', 'stm-cdiff-mod-title', mod.title),
          el('span', 'stm-cdiff-mod-summary', mod.summary),
        );
        chkLabel.append(chk, modMetaWrap);
        cardHead.append(chkLabel);

        if (mod.id !== 'cover' && selectableItems.length > 0) {
          const expandBtn = el(
            'button',
            `stm-cdiff-expand-btn${isExpanded ? ' is-open' : ''}`,
            isExpanded ? '收起明细' : `查看明细 (${selectableItems.length})`,
          );
          expandBtn.type = 'button';
          expandBtn.disabled = busy;
          expandBtn.addEventListener('click', () => {
            if (expandedModIds.has(mod.id)) expandedModIds.delete(mod.id);
            else expandedModIds.add(mod.id);
            renderDiffView();
          });
          cardHead.append(expandBtn);
        }
        card.append(cardHead);

        // 封面图模块直接内联展示新旧缩略图对比，一眼看清
        if (mod.id === 'cover' && newCoverObjectUrl) {
          const coverRow = el('div', 'stm-cdiff-cover-compare');
          const oldBox = el('div', 'stm-cdiff-thumb-col');
          const oldImg = el('img', 'stm-cdiff-thumb');
          oldImg.decoding = 'async';
          oldImg.src = oldCoverThumbUrl;
          oldImg.alt = '当前封面';
          oldBox.append(oldImg, el('span', 'stm-cdiff-thumb-cap', '当前封面'));

          const arrow = el('span', 'stm-cdiff-thumb-arrow', '→');

          const newBox = el('div', 'stm-cdiff-thumb-col');
          const newImg = el('img', 'stm-cdiff-thumb');
          newImg.decoding = 'async';
          newImg.src = newCoverObjectUrl;
          newImg.alt = '新卡封面';
          newBox.append(newImg, el('span', 'stm-cdiff-thumb-cap', '新卡封面'));

          coverRow.append(oldBox, arrow, newBox);
          card.append(coverRow);
        }

        // 展开后的逐项勾选与文本差异预览
        if (mod.id !== 'cover' && isExpanded) {
          const itemList = el('div', 'stm-cdiff-item-list');
          for (const item of selectableItems) {
            const itemChecked = selectedIds.has(item.id);
            const itemRow = el('div', `stm-cdiff-item${itemChecked ? ' is-checked' : ''}`);
            const itemTop = el('div', 'stm-cdiff-item-top');

            const itemChkWrap = el('label', 'stm-cdiff-item-label');
            const itemChk = el('input', 'stm-cdiff-checkbox');
            itemChk.type = 'checkbox';
            itemChk.checked = itemChecked;
            itemChk.disabled = busy;
            itemChk.addEventListener('change', () => {
              if (itemChk.checked) selectedIds.add(item.id);
              else selectedIds.delete(item.id);
              renderDiffView();
            });
            const badgeText =
              item.status === 'added'
                ? '新增'
                : item.status === 'localOnly'
                  ? '仅本地'
                  : item.status === 'removed'
                    ? '清空'
                    : '修改';
            const badge = el('span', `stm-cdiff-badge is-${item.status}`, badgeText);
            itemChkWrap.append(
              itemChk,
              badge,
              el('span', 'stm-cdiff-item-name', item.label),
            );
            itemTop.append(itemChkWrap);

            const itemRight = el('div', 'stm-cdiff-item-right');
            if (item.meta) {
              itemRight.append(el('span', 'stm-cdiff-item-meta', item.meta));
            }
            const hasPreviewText = Boolean(item.oldText || item.newText);
            if (hasPreviewText) {
              const isOpenPreview = expandedItemIds.has(item.id);
              const previewBtn = el(
                'button',
                `stm-cdiff-preview-btn${isOpenPreview ? ' is-active' : ''}`,
                isOpenPreview ? '收起' : '对比',
              );
              previewBtn.type = 'button';
              previewBtn.addEventListener('click', () => {
                if (expandedItemIds.has(item.id)) expandedItemIds.delete(item.id);
                else expandedItemIds.add(item.id);
                renderDiffView();
              });
              itemRight.append(previewBtn);
            }
            itemTop.append(itemRight);
            itemRow.append(itemTop);

            if (expandedItemIds.has(item.id) && hasPreviewText) {
              const diffBox = el('div', 'stm-cdiff-code');
              const lines = buildCompactTextDiff(item.oldText || '', item.newText || '');
              if (lines.length === 0) {
                diffBox.append(el('div', 'stm-cdiff-line is-ctx', '（仅属性/开关变化，正文一致）'));
              } else {
                for (const ln of lines) {
                  const prefix = ln.kind === 'add' ? '+ ' : ln.kind === 'del' ? '- ' : ln.kind === 'sep' ? '' : '  ';
                  diffBox.append(el('div', `stm-cdiff-line is-${ln.kind}`, `${prefix}${ln.text}`));
                }
              }
              itemRow.append(diffBox);
            }

            itemList.append(itemRow);
          }
          if (mod.unchangedCount > 0) {
            itemList.append(
              el('div', 'stm-cdiff-unchanged-note', `另有 ${mod.unchangedCount} 项完全一致，未列出`),
            );
          }
          card.append(itemList);
        }

        body.append(card);
      }

      if (unchangedMods.length > 0) {
        const quietRow = el('div', 'stm-cdiff-quiet-row');
        quietRow.append(
          el(
            'span',
            'stm-cdiff-quiet-text',
            `无变化模块：${unchangedMods.map(m => m.title.split(' · ')[0]).join(' · ')}`,
          ),
        );
        body.append(quietRow);
      }
    }

    dlg.append(body);

    // Footer
    const foot = el('div', 'stm-dialog-foot stm-cdiff-foot');
    const fullBtn = el(
      'button',
      'stm-pill-btn stm-cdiff-full-btn',
      busy ? '处理中…' : '直接整包替换',
    );
    fullBtn.type = 'button';
    fullBtn.disabled = busy;
    fullBtn.title = '用新卡文件整体覆盖设定、封面并自动同步更新/绑定内嵌世界书（完整保留聊天存档与群聊）';
    fullBtn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      // iOS TT 防 Jetsam 闪退：在发起重型 /api/characters/import 之前，先立即释放 Blob 预览大图与整棵对比 DOM，让 WebKit 先把 GPU 位图内存腾出来
      renderLightweightBusyView('正在整包替换角色卡并同步世界书，请稍候…');
      await yieldForIosMemoryRelease();
      try {
        const repRes = await replaceCharacterCardFromFile(file, {
          getContext,
          avatar: targetAvatar,
          fetchImpl,
          doc,
        });
        cleanupAndClose();
        onCompleted?.({ mode: 'full', result: repRes });
        if (repRes?.syncedWorldBook) {
          toastMessage(
            `已原地整包替换角色卡，并同步更新绑定内嵌世界书「${repRes.syncedWorldBook}」（${repRes.syncedWorldBookEntries} 条）`,
            'success',
          );
        } else if (repRes?.worldBookSyncError) {
          toastMessage(
            `已原地整包替换角色卡，但内嵌世界书同步失败（${repRes.worldBookSyncError}），可到世界书页点「重导卡内书」手动同步`,
            'warning',
          );
        } else {
          toastMessage('已原地整包替换角色卡（聊天存档与群聊已完整保留）', 'success');
        }
      } catch (err) {
        busy = false;
        renderDiffView();
        toastMessage(err?.message || '替换角色卡失败，请确认文件未损坏', 'error');
      }
    });
    foot.append(fullBtn);

    if (parsed.parseable) {
      const applyBtn = el(
        'button',
        'stm-pill-btn is-primary stm-cdiff-apply-btn',
        busy ? '更新中…' : `仅更新已勾选 (${selectedIds.size})`,
      );
      applyBtn.type = 'button';
      applyBtn.disabled = busy || selectedIds.size === 0;
      applyBtn.addEventListener('click', async () => {
        if (busy || selectedIds.size === 0) return;
        busy = true;
        renderLightweightBusyView('正在写入已勾选的更新模块，请稍候…');
        if (selectedIds.has('cover:image')) {
          await yieldForIosMemoryRelease();
        }
        try {
          const res = await applySelectiveCharacterCardUpdate({
            file,
            diffModel,
            selectedIds,
            incomingSnap: parsed.snapshot,
            currentWorldBookData: liveWorldBookData,
            getContext,
            avatar: targetAvatar,
            fetchImpl,
            doc,
          });
          cleanupAndClose();
          onCompleted?.({ mode: 'selective', result: res });
          const modList = res.appliedModules.join('、');
          toastMessage(`已局部更新：${modList}（未勾选项与存档均已保留）`, 'success');
        } catch (err) {
          busy = false;
          renderDiffView();
          toastMessage(err?.message || '局部更新角色卡失败，请重试', 'error');
        }
      });
      foot.append(applyBtn);
    }

    dlg.append(foot);

    if (prevScroll > 0) {
      body.scrollTop = prevScroll;
    }
  };

  renderDiffView();

  dlg.addEventListener('click', evt => {
    if (evt.target === dlg && !busy) cleanupAndClose();
  });
  dlg.addEventListener('cancel', evt => {
    evt.preventDefault();
    if (!busy) cleanupAndClose();
  });

  doc.body.appendChild(dlg);
  if (typeof dlg.showModal === 'function') {
    try {
      dlg.showModal();
    } catch {
      dlg.setAttribute('open', '');
    }
  } else {
    dlg.setAttribute('open', '');
  }

  return {
    dialog: dlg,
    diffModel,
    close: cleanupAndClose,
  };
}
