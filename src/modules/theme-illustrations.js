/**
 * SillyTavern 伴侣 (st-mate) · 当前美化插图识别与一键无损替换引擎
 *
 * 能力边界与原则：
 * 1. 字符级单遍 CSS 词法扫描（跳过注释、@font-face、@import、字体文件与 SVG #fragment 引用），
 *    精确记录每处图片 url(...) 的起止字符偏移，替换时按倒序精准回写，零破坏无关样式。
 * 2. 自动结合 CSS 选择器、自定义变量 (--var) 使用处、定位方位（left/right/top/bottom）与作者中文注释，
 *    将冰冷的 CSS 规则翻译成直观人话位置（如「输入框 / 底栏 · 左下角」），同 URL 多处复用自动合并。
 * 3. 支持粘贴链接、上传本地图片（保留 PNG/WebP 透明通道与 GIF 动图）、一键隐藏（1x1 透明像素占位、
 *    不破坏多图层 background 语法）、单处/全部无损还原原图，以及另存为美化副本。
 */

export const TRANSPARENT_PIXEL_DATA_URI =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const NON_IMAGE_EXT_RE = /\.(?:woff2?|ttf|otf|eot|css|m?js|map|json|txt|html?)(?:[?#].*)?$/i;
const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|svg|avif|bmp|ico|jfif|apng)(?:[?#].*)?$/i;
const UPLOAD_ALLOWED_FORMATS = new Set(['png', 'webp', 'gif', 'jpg', 'jpeg', 'bmp', 'jfif']);
const MAX_PERSISTED_BACKUP_URL_LEN = 600;
const MAX_BACKUP_THEMES = 30;
const MAX_BACKUP_SLOTS_PER_THEME = 48;

// 会话级内存备份（用于保存体积较大的 data:image/... 原图，避免把大 base64 写爆 settings.json）
const sessionOriginalBackups = new Map();

/**
 * 校验并规范化用于 CSS url(...) 的图片地址。
 */
export function sanitizeIllustrationUrl(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (/[\r\n\u0000]/.test(clean)) return '';
  if (/^(?:javascript|vbscript|file):/i.test(clean)) return '';
  if (/^data:image\/[a-z0-9.+-]+/i.test(clean)) {
    return clean;
  }
  if (/^https?:\/\/\S+/i.test(clean)) {
    return clean;
  }
  if (/^(?:\/|\.\.?\/)[^\s"'<>]+/.test(clean)) {
    return clean;
  }
  return '';
}

/**
 * 生成安全的 CSS url("...") 片段，自动转义引号与反斜杠。
 */
export function formatCssUrlToken(url) {
  const safe = String(url || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `url("${safe}")`;
}

function isLikelyImageUrl(rawUrl) {
  const u = String(rawUrl || '').trim();
  if (!u || u.startsWith('#')) return false;
  if (/^data:/i.test(u)) {
    return /^data:image\//i.test(u);
  }
  if (NON_IMAGE_EXT_RE.test(u)) return false;
  if (/^(?:javascript|vbscript|about):/i.test(u)) return false;
  // 常见图床 / 代理 URL（可能无后缀如 /i/abc 或 ?id=123）与本地相对路径均放行
  if (/^https?:\/\//i.test(u) || /^(?:\/|\.\.?\/)/.test(u) || IMAGE_EXT_RE.test(u)) {
    return true;
  }
  return false;
}

function cleanAuthorComment(raw) {
  let s = String(raw || '')
    .replace(/^\/\*+/, '')
    .replace(/\*+\/$/, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/^[\s=—–\-~·•*#:：【】[\]()（）]+/, '')
    .replace(/[\s=—–\-~·•*#:：]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!s) return '';
  // 忽略过长说明、纯英文代码注释分隔线、网址或版权声明
  if (s.length > 26 || /https?:\/\//i.test(s) || /^[-=_*#~·.]+$/.test(s)) return '';
  if (/(?:copyright|license|author|version|todo|fixme|important)/i.test(s) && !/[\u4e00-\u9fff]/.test(s)) {
    return '';
  }
  return s;
}

function normalizeSelectorKey(selector) {
  return String(selector || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

/**
 * 在规则体内部扫描所有非注释的 url(...) 出现位置（带精确绝对字符偏移）。
 */
function extractUrlTokensFromBody(css, bodyStart, bodyEnd, selector, ruleComment) {
  const results = [];
  let i = bodyStart;
  let propStart = bodyStart;
  let currentProp = '';
  let inValue = false;
  let pendingComment = ruleComment || '';
  let occIdx = 0;

  while (i < bodyEnd) {
    const ch = css[i];

    // 跳过注释并记录最近注释提示
    if (ch === '/' && css[i + 1] === '*') {
      const close = css.indexOf('*/', i + 2);
      const endPos = close === -1 || close + 2 > bodyEnd ? bodyEnd : close + 2;
      const hint = cleanAuthorComment(css.slice(i, endPos));
      if (hint) pendingComment = hint;
      i = endPos;
      if (!inValue) propStart = i;
      continue;
    }

    // 跳过字符串字面量
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      while (i < bodyEnd) {
        if (css[i] === '\\') {
          i += 2;
          continue;
        }
        if (css[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    if (ch === ';') {
      inValue = false;
      currentProp = '';
      i += 1;
      propStart = i;
      continue;
    }

    if (ch === ':' && !inValue) {
      currentProp = css
        .slice(propStart, i)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .trim()
        .toLowerCase();
      inValue = true;
      i += 1;
      continue;
    }

    // 检测 url(
    if (
      inValue &&
      (ch === 'u' || ch === 'U') &&
      (css[i + 1] === 'r' || css[i + 1] === 'R') &&
      (css[i + 2] === 'l' || css[i + 2] === 'L') &&
      css[i + 3] === '('
    ) {
      // 确保前面不是标识符字符（避免误匹配 curl( 等）
      const prev = i > bodyStart ? css[i - 1] : ' ';
      if (!/[a-zA-Z0-9_-]/.test(prev)) {
        const tokenStart = i;
        let j = i + 4;
        while (j < bodyEnd && /\s/.test(css[j])) j += 1;
        let urlVal = '';
        let tokenEnd = -1;

        if (j < bodyEnd && (css[j] === '"' || css[j] === "'")) {
          const q = css[j];
          j += 1;
          const valStart = j;
          let buf = '';
          while (j < bodyEnd) {
            if (css[j] === '\\' && j + 1 < bodyEnd) {
              buf += css[j + 1];
              j += 2;
              continue;
            }
            if (css[j] === q) {
              j += 1;
              break;
            }
            buf += css[j];
            j += 1;
          }
          urlVal = valStart <= j ? buf.trim() : '';
          while (j < bodyEnd && /\s/.test(css[j])) j += 1;
          if (j < bodyEnd && css[j] === ')') {
            tokenEnd = j + 1;
          }
        } else {
          const valStart = j;
          while (j < bodyEnd && css[j] !== ')' && css[j] !== '\n' && css[j] !== '\r') {
            j += 1;
          }
          if (j < bodyEnd && css[j] === ')') {
            urlVal = css.slice(valStart, j).trim();
            tokenEnd = j + 1;
          }
        }

        if (tokenEnd > tokenStart) {
          if (isLikelyImageUrl(urlVal)) {
            const normSel = normalizeSelectorKey(selector);
            const propName = currentProp || 'background-image';
            results.push({
              start: tokenStart,
              end: tokenEnd,
              rawToken: css.slice(tokenStart, tokenEnd),
              url: urlVal,
              selector: normSel,
              property: propName,
              commentHint: pendingComment || ruleComment || '',
              occKey: `${normSel}|${propName}|${occIdx}`,
            });
            occIdx += 1;
          }
          i = tokenEnd;
          continue;
        }
      }
    }

    i += 1;
  }

  return results;
}

/**
 * 解析 CSS 顶层与嵌套规则，收集样式规则列表（自动跳过注释、@font-face、@keyframes 与 @import）。
 */
function parseStyleRules(css) {
  const len = css.length;
  const rules = [];
  let hasExternalImport = false;

  const CONTAINER_AT_RE = /^@(?:media|supports|layer|container|document|scope)\b/i;
  const SKIP_BLOCK_AT_RE = /^@(?:font-face|-webkit-keyframes|keyframes|property|counter-style|page|font-palette-values)\b/i;

  function skipBlock(startAfterBrace) {
    let i = startAfterBrace;
    let depth = 1;
    while (i < len && depth > 0) {
      const c = css[i];
      if (c === '/' && css[i + 1] === '*') {
        const close = css.indexOf('*/', i + 2);
        i = close === -1 ? len : close + 2;
        continue;
      }
      if (c === '"' || c === "'") {
        const q = c;
        i += 1;
        while (i < len) {
          if (css[i] === '\\') {
            i += 2;
            continue;
          }
          if (css[i] === q) {
            i += 1;
            break;
          }
          i += 1;
        }
        continue;
      }
      if (c === '{') depth += 1;
      else if (c === '}') depth -= 1;
      i += 1;
    }
    return i;
  }

  function scanRange(rangeStart, rangeEnd) {
    let i = rangeStart;
    let preludeStart = rangeStart;
    let lastComment = '';

    while (i < rangeEnd) {
      const c = css[i];

      if (c === '/' && css[i + 1] === '*') {
        const close = css.indexOf('*/', i + 2);
        const endPos = close === -1 || close + 2 > rangeEnd ? rangeEnd : close + 2;
        const hint = cleanAuthorComment(css.slice(i, endPos));
        if (hint) lastComment = hint;
        i = endPos;
        continue;
      }

      if (c === '"' || c === "'") {
        const q = c;
        i += 1;
        while (i < rangeEnd) {
          if (css[i] === '\\') {
            i += 2;
            continue;
          }
          if (css[i] === q) {
            i += 1;
            break;
          }
          i += 1;
        }
        continue;
      }

      if (c === ';') {
        const stmt = css
          .slice(preludeStart, i)
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .trim();
        if (/^@import\b/i.test(stmt)) {
          hasExternalImport = true;
        }
        i += 1;
        preludeStart = i;
        continue;
      }

      if (c === '{') {
        const prelude = css
          .slice(preludeStart, i)
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .trim();
        const blockBodyStart = i + 1;
        const afterBlock = skipBlock(blockBodyStart);
        const blockBodyEnd = Math.max(blockBodyStart, afterBlock - 1);

        if (SKIP_BLOCK_AT_RE.test(prelude)) {
          // 跳过 @font-face / @keyframes 等非插图块
        } else if (CONTAINER_AT_RE.test(prelude)) {
          scanRange(blockBodyStart, blockBodyEnd);
        } else if (prelude && !prelude.startsWith('@')) {
          rules.push({
            selector: prelude,
            bodyStart: blockBodyStart,
            bodyEnd: blockBodyEnd,
            body: css.slice(blockBodyStart, blockBodyEnd),
            commentHint: lastComment,
          });
        }
        lastComment = '';
        i = afterBlock;
        preludeStart = i;
        continue;
      }

      i += 1;
    }
  }

  scanRange(0, len);
  return { rules, hasExternalImport };
}

function buildVarUsageMap(rules) {
  const map = new Map();
  const varRe = /var\(\s*(--[a-zA-Z0-9_-]+)/g;
  for (const rule of rules) {
    varRe.lastIndex = 0;
    let m;
    while ((m = varRe.exec(rule.body)) !== null) {
      const varName = m[1].toLowerCase();
      if (!map.has(varName)) map.set(varName, []);
      map.get(varName).push(rule);
    }
  }
  return map;
}

function inferCornerFromText(text) {
  const s = String(text || '').toLowerCase();
  if (!s) return '';

  // 优先匹配显式定位关键词（同时出现纵向与横向）
  const hasLeft =
    /(?:^|[;{\s])left\s*:\s*(?!auto\b)/.test(s) ||
    /background-position[^;]*\bleft\b/.test(s) ||
    /left[-_\s]?(?:corner|side|bottom|top)|左下|左上|左侧|左边/.test(s);
  const hasRight =
    /(?:^|[;{\s])right\s*:\s*(?!auto\b)/.test(s) ||
    /background-position[^;]*\bright\b/.test(s) ||
    /right[-_\s]?(?:corner|side|bottom|top)|右下|右上|右侧|右边/.test(s);
  const hasTop =
    /(?:^|[;{\s])top\s*:\s*(?!auto\b)/.test(s) ||
    /background-position[^;]*\btop\b/.test(s) ||
    /(?:left|right)[-_\s]?top|左上|右上|顶部/.test(s);
  const hasBottom =
    /(?:^|[;{\s])bottom\s*:\s*(?!auto\b)/.test(s) ||
    /background-position[^;]*\bbottom\b/.test(s) ||
    /(?:left|right)[-_\s]?bottom|左下|右下|底部/.test(s);

  if (hasBottom && hasLeft && !hasRight) return '左下角';
  if (hasBottom && hasRight && !hasLeft) return '右下角';
  if (hasTop && hasLeft && !hasRight) return '左上角';
  if (hasTop && hasRight && !hasLeft) return '右上角';
  if (hasLeft && !hasRight) return '左侧';
  if (hasRight && !hasLeft) return '右侧';
  if (hasTop && !hasBottom) return '顶部';
  if (hasBottom && !hasTop) return '底部';
  return '';
}

function inferZoneAndCorner(occ, varUsageMap) {
  const consumers = occ.property.startsWith('--')
    ? varUsageMap.get(occ.property.toLowerCase()) || []
    : [];
  const allSelectors = [occ.selector, ...consumers.map(c => c.selector)].filter(Boolean).join(' ');
  const combinedBodies = [occ.ruleBody || '', ...consumers.map(c => c.body || '')].join('\n');
  const selLower = allSelectors.toLowerCase();
  const hintPool = `${occ.commentHint || ''} ${occ.property || ''} ${selLower}`;

  let zone = '主题装饰图';
  if (
    /#(?:send_form|form_sheld|send_textarea|send_but|nonqrformitems|leftsendform|rightsendform|qr--bar|options_button|extensionsmenu|send_form_sheld)\b|composer|input[-_]?bar|输入框|底栏/i.test(
      hintPool,
    )
  ) {
    zone = '输入框 / 底栏';
  } else if (
    /#(?:top-bar|top-settings-holder|stm-topbar)\b|\.drawer-icon\b|topbar|header|顶栏/i.test(
      hintPool,
    )
  ) {
    zone = '顶栏 / 导航';
  } else if (
    /\.(?:mes(?:_block|_text|_buttons|_img|_reasoning)?|ch_name|avatar|swipe_left|swipe_right|last_mes)\b|blockquote|\bhr\b|bubble|气泡|消息|正文|头像|分割线/i.test(
      hintPool,
    )
  ) {
    zone = '消息气泡 / 正文';
  } else if (
    /\.(?:drawer-content|popup|modal|stm-reader-dock)\b|#(?!chat\b|sheld\b|bg1\b|bg_custom\b)(?:left-nav-panel|right-nav-panel|rm_print_characters_block|world_popup)\b|dialog|抽屉|弹窗|侧栏/i.test(
      hintPool,
    )
  ) {
    zone = '侧栏 / 弹窗';
  } else if (/#(?:chat|sheld)\b|聊天区/i.test(hintPool)) {
    zone = '聊天区装饰';
  } else if (/(?:^|[\s,>+~])(?:html|body|#bg1|#bg_custom|#bg_tabs)\b|背景|壁纸|边角/i.test(hintPool)) {
    zone = '页面背景 / 边角';
  } else if (occ.property.startsWith('--')) {
    zone = '主题装饰变量';
  }

  let corner = inferCornerFromText(`${occ.commentHint || ''} ${occ.property || ''}\n${combinedBodies}`);
  if (!corner) {
    if (/(?:::|:)before\b/i.test(allSelectors) && !/(?:::|:)after\b/i.test(allSelectors)) {
      corner = '前置饰图';
    } else if (/(?:::|:)after\b/i.test(allSelectors) && !/(?:::|:)before\b/i.test(allSelectors)) {
      corner = '后置饰图';
    }
  }

  const locationLabel = corner ? `${zone} · ${corner}` : zone;
  const selectorHint =
    consumers.length > 0
      ? `${occ.property} → ${consumers[0].selector.slice(0, 48)}`
      : occ.selector.slice(0, 56);

  return { zone, corner, locationLabel, selectorHint };
}

/**
 * 扫描美化主题 custom_css 中的所有装饰插图，返回去重且带人话位置标注的条目列表。
 */
export function scanThemeCssIllustrations(customCss = '') {
  const css = typeof customCss === 'string' ? customCss : '';
  if (!css.trim()) {
    return { items: [], totalOccurrences: 0, hasExternalImport: false };
  }

  const { rules, hasExternalImport } = parseStyleRules(css);
  const varUsageMap = buildVarUsageMap(rules);
  const rawOccurrences = [];

  for (const rule of rules) {
    const found = extractUrlTokensFromBody(
      css,
      rule.bodyStart,
      rule.bodyEnd,
      rule.selector,
      rule.commentHint,
    );
    for (const occ of found) {
      rawOccurrences.push({
        ...occ,
        ruleBody: rule.body,
      });
    }
  }

  const grouped = new Map();
  const ordered = [];

  for (const occ of rawOccurrences) {
    const isHidden = occ.url === TRANSPARENT_PIXEL_DATA_URI;
    // 已隐藏占位图绝不跨槽位合并，确保每处隐藏插图都能独立恢复原图
    const groupKey = isHidden ? `hidden::${occ.occKey}` : `url::${occ.url}`;
    const meta = inferZoneAndCorner(occ, varUsageMap);

    if (!grouped.has(groupKey)) {
      const entry = {
        slotKey: occ.occKey,
        url: occ.url,
        isHidden,
        isDataUri: /^data:image\//i.test(occ.url),
        zone: meta.zone,
        corner: meta.corner,
        locationLabel: meta.locationLabel,
        commentHint: occ.commentHint || '',
        selectorHint: meta.selectorHint,
        property: occ.property,
        occurrences: [occ],
        count: 1,
      };
      grouped.set(groupKey, entry);
      ordered.push(entry);
    } else {
      const existing = grouped.get(groupKey);
      existing.occurrences.push(occ);
      existing.count = existing.occurrences.length;
      if (!existing.commentHint && occ.commentHint) {
        existing.commentHint = occ.commentHint;
      }
      // 若原条目只是泛称变量，而后续出现具体元素，升级其位置标签
      if (existing.zone === '主题装饰图' && meta.zone !== '主题装饰图') {
        existing.zone = meta.zone;
        existing.corner = meta.corner;
        existing.locationLabel = meta.locationLabel;
        existing.selectorHint = meta.selectorHint;
      }
    }
  }

  return {
    items: ordered,
    totalOccurrences: rawOccurrences.length,
    hasExternalImport,
  };
}

/**
 * 按精确字符偏移批量替换 custom_css 中的 url(...) 片段。
 */
export function applyIllustrationReplacements(customCss, patches = []) {
  const css = typeof customCss === 'string' ? customCss : '';
  const flat = [];

  for (const patch of Array.isArray(patches) ? patches : []) {
    if (!patch || typeof patch !== 'object') continue;
    const nextUrl = sanitizeIllustrationUrl(patch.nextUrl);
    if (!nextUrl) {
      return { ok: false, css, replacedCount: 0, error: '图片地址格式无效，请使用有效链接或本地图片' };
    }
    const token = formatCssUrlToken(nextUrl);
    if (Array.isArray(patch.occurrences)) {
      for (const occ of patch.occurrences) {
        if (Number.isInteger(occ?.start) && Number.isInteger(occ?.end) && occ.end > occ.start) {
          flat.push({ start: occ.start, end: occ.end, token });
        }
      }
    } else if (Number.isInteger(patch.start) && Number.isInteger(patch.end) && patch.end > patch.start) {
      flat.push({ start: patch.start, end: patch.end, token });
    }
  }

  if (flat.length === 0) {
    return { ok: false, css, replacedCount: 0, error: '未找到可替换的插图位置' };
  }

  // 按起始偏移降序排序，并校验不越界不重叠
  flat.sort((a, b) => b.start - a.start);
  let lastStart = css.length + 1;
  let out = css;
  let replacedCount = 0;

  for (const item of flat) {
    if (item.start < 0 || item.end > css.length || item.end > lastStart) continue;
    out = out.slice(0, item.start) + item.token + out.slice(item.end);
    lastStart = item.start;
    replacedCount += 1;
  }

  return { ok: replacedCount > 0, css: out, replacedCount };
}

/**
 * 读取指定主题已记录的原图备份映射（合并持久化短链接 + 会话内大图 data URI）。
 */
export function readThemeIllustrationBackups(appearanceStudio, themeName) {
  const name = String(themeName || '').trim();
  if (!name) return {};
  const persisted =
    appearanceStudio?.themeIllustrationBackups?.[name] &&
    typeof appearanceStudio.themeIllustrationBackups[name] === 'object'
      ? appearanceStudio.themeIllustrationBackups[name]
      : {};
  const mem = sessionOriginalBackups.get(name) || {};
  return { ...persisted, ...mem };
}

/**
 * 记录某个插图槽位的初始原图地址（首次改图/隐藏时写入，后续重复改图不覆盖最初原图）。
 */
export function recordThemeIllustrationBackup(appearanceStudio, themeName, slotKey, originalUrl) {
  const name = String(themeName || '').trim();
  const key = String(slotKey || '').trim().slice(0, 180);
  const orig = String(originalUrl || '').trim();
  if (!name || !key || !orig || orig === TRANSPARENT_PIXEL_DATA_URI) {
    return { appearanceStudio: appearanceStudio || {}, changed: false };
  }

  const existing = readThemeIllustrationBackups(appearanceStudio, name);
  if (existing[key]) {
    return { appearanceStudio: appearanceStudio || {}, changed: false };
  }

  if (orig.length > MAX_PERSISTED_BACKUP_URL_LEN) {
    const memMap = { ...(sessionOriginalBackups.get(name) || {}), [key]: orig };
    sessionOriginalBackups.set(name, memMap);
    return { appearanceStudio: appearanceStudio || {}, changed: false };
  }

  const prevAll =
    appearanceStudio?.themeIllustrationBackups &&
    typeof appearanceStudio.themeIllustrationBackups === 'object'
      ? appearanceStudio.themeIllustrationBackups
      : {};
  const prevTheme =
    prevAll[name] && typeof prevAll[name] === 'object' ? prevAll[name] : {};
  const nextThemeEntries = Object.entries({ ...prevTheme, [key]: orig }).slice(
    -MAX_BACKUP_SLOTS_PER_THEME,
  );
  const nextAllEntries = Object.entries({
    ...prevAll,
    [name]: Object.fromEntries(nextThemeEntries),
  }).slice(-MAX_BACKUP_THEMES);

  return {
    appearanceStudio: {
      ...(appearanceStudio || {}),
      themeIllustrationBackups: Object.fromEntries(nextAllEntries),
    },
    changed: true,
  };
}

/**
 * 清理指定主题的单个槽位或全部原图备份。
 */
export function clearThemeIllustrationBackup(appearanceStudio, themeName, slotKey = '') {
  const name = String(themeName || '').trim();
  const key = String(slotKey || '').trim();
  if (!name) return { appearanceStudio: appearanceStudio || {}, changed: false };

  if (sessionOriginalBackups.has(name)) {
    if (!key) {
      sessionOriginalBackups.delete(name);
    } else {
      const mem = { ...(sessionOriginalBackups.get(name) || {}) };
      delete mem[key];
      if (Object.keys(mem).length === 0) sessionOriginalBackups.delete(name);
      else sessionOriginalBackups.set(name, mem);
    }
  }

  const prevAll =
    appearanceStudio?.themeIllustrationBackups &&
    typeof appearanceStudio.themeIllustrationBackups === 'object'
      ? appearanceStudio.themeIllustrationBackups
      : {};
  if (!prevAll[name]) {
    return { appearanceStudio: appearanceStudio || {}, changed: false };
  }

  const nextAll = { ...prevAll };
  if (!key) {
    delete nextAll[name];
  } else {
    const nextTheme = { ...prevAll[name] };
    delete nextTheme[key];
    if (Object.keys(nextTheme).length === 0) delete nextAll[name];
    else nextAll[name] = nextTheme;
  }

  return {
    appearanceStudio: {
      ...(appearanceStudio || {}),
      themeIllustrationBackups: nextAll,
    },
    changed: true,
  };
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取本地图片失败'));
    reader.readAsDataURL(file);
  });
}

function inferImageExt(file) {
  const mime = String(file?.type || '').toLowerCase();
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('svg')) return 'svg';
  if (mime.includes('bmp')) return 'bmp';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  const nameMatch = String(file?.name || '').match(/\.([a-z0-9]+)$/i);
  const ext = nameMatch?.[1]?.toLowerCase() || '';
  if (ext === 'jpeg') return 'jpg';
  return ext || 'png';
}

async function downscaleLargeImageDataUrl(dataUrl, format) {
  if (typeof globalThis.Image !== 'function' || typeof globalThis.document?.createElement !== 'function') {
    return { base64: dataUrl.split(',')[1] || '', format };
  }
  const img = await new Promise((resolve, reject) => {
    const node = new globalThis.Image();
    node.onload = () => resolve(node);
    node.onerror = () => reject(new Error('解析图片尺寸失败'));
    node.src = dataUrl;
  });
  const maxEdge = 1600;
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
  const canvas = globalThis.document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx2d = canvas.getContext('2d');
  if (!ctx2d) return { base64: dataUrl.split(',')[1] || '', format };
  ctx2d.drawImage(img, 0, 0, w, h);
  const keepAlpha = format === 'png' || format === 'webp';
  const outMime = keepAlpha ? 'image/webp' : 'image/jpeg';
  const outFmt = keepAlpha ? 'webp' : 'jpg';
  const outUrl = canvas.toDataURL(outMime, 0.88);
  return { base64: outUrl.split(',')[1] || '', format: outFmt };
}

/**
 * 上传本地插图到酒馆持久化目录 (`api/images/upload`，ch_name: `_yantai_theme_illustrations`)。
 * 保留 PNG / WebP 透明通道与 GIF 动图；小体积 SVG 直接转内联 data URI。
 */
export async function uploadThemeIllustrationFile(
  file,
  { getContext, fetchImpl = globalThis.fetch, doc = globalThis.document } = {},
) {
  if (!file) throw new Error('请选择要上传的图片文件');
  const ext = inferImageExt(file);
  const dataUrl = await readFileAsDataUrl(file);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) throw new Error('图片内容无法识别');

  if (ext === 'svg') {
    if (file.size > 128 * 1024) {
      throw new Error('SVG 插图体积不能超过 128KB，请转为 PNG 后上传');
    }
    return { url: dataUrl, format: 'svg', localInline: true };
  }

  let base64 = dataUrl.slice(commaIdx + 1);
  let format = UPLOAD_ALLOWED_FORMATS.has(ext) ? ext : 'png';

  // 超过 4MB 的非动图自动等比轻压，保留透明通道
  if (file.size > 4 * 1024 * 1024 && format !== 'gif') {
    const scaled = await downscaleLargeImageDataUrl(dataUrl, format);
    if (scaled.base64) {
      base64 = scaled.base64;
      format = scaled.format;
    }
  }

  const ctx = typeof getContext === 'function' ? getContext() : null;
  const base = doc?.baseURI || globalThis.location?.origin || 'http://localhost/';
  const endpoint = new URL('api/images/upload', base).href;
  const headers = {
    'Content-Type': 'application/json',
    ...(typeof ctx?.getRequestHeaders === 'function' ? ctx.getRequestHeaders() : {}),
  };

  const stem =
    String(file.name || 'illu')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '_')
      .slice(0, 28) || 'illu';
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      image: base64,
      format,
      ch_name: '_yantai_theme_illustrations',
      filename: `${stem}_${Date.now()}`,
    }),
  });
  if (!res?.ok) {
    throw new Error(`上传插图失败 (HTTP ${res?.status || 0})`);
  }
  const payload = await res.json();
  let relPath = typeof payload?.path === 'string' ? payload.path.trim() : '';
  if (!relPath) throw new Error('酒馆未返回有效图片路径');
  if (!/^https?:\/\//i.test(relPath) && !relPath.startsWith('/')) {
    relPath = `/${relPath}`;
  }
  return { url: relPath, format, localInline: false };
}

export function clearSessionIllustrationBackupsForTest() {
  sessionOriginalBackups.clear();
}
