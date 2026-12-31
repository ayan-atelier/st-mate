/**
 * SillyTavern 伴侣 (st-mate) · 零依赖真 Chromium/Blink 无头浏览器冒烟质检 (~3 秒)
 *
 * 定位：补齐 Node MiniDOM 单测无法覆盖的真实浏览器盲区——
 * 1. 真实 Blink MutationObserver / ResizeObserver 微任务死循环与主线程假死看门狗（直接拦截 v1.0.39 类卡死）；
 * 2. 真实 ES Module 导入路径、导出名、语法与资源 404 核验；
 * 3. 真实 CSS 布局与 elementFromPoint 命中测试（直接拦截 v1.0.33~36 原生顶栏黑条反盖图标、侧边栏离屏撑高黑条）；
 * 4. 覆盖原生顶栏手机端、原生抽屉展开、侧边栏美化、伴侣顶栏桌面端与 `?stm_safe=1` 安全模式逃生口。
 *
 * 运行方式：`node integrated-suite/st-mate/tests/browser-smoke.mjs`
 * 安全承诺：使用独立临时 --user-data-dir 与随机本地端口，绝不触碰用户正在使用的桌面 Chrome。
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ST_MATE_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
});

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function findBrowserExecutable() {
  const envBin = process.env.STM_SMOKE_CHROME || process.env.CHROME_PATH || '';
  const candidates = [
    envBin,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {
      // ignore
    }
  }
  return '';
}

function buildHarnessHtml({
  topbarMode = 'native',
  sidebarTheme = false,
  floatCapsule = true,
  lobbyBookshelf = false,
} = {}) {
  const initSettings = JSON.stringify({
    shellEnabled: true,
    topbarMode,
    floatCapsuleEnabled: Boolean(floatCapsule),
    floatCapsuleJumpMode: 'latest_floor',
    modules: {
      turbo: true,
      reader: true,
      bookshelf: Boolean(lobbyBookshelf),
      presets: true,
      api: true,
      charWorld: true,
      charLibrary: true,
      chatArchive: true,
      games: true,
      musicPlayer: false,
      regexOrganizer: true,
    },
  });

  const sidebarCss = sidebarTheme
    ? `
      #top-bar { display: none; height: 0; }
      #top-settings-holder {
        position: fixed;
        top: 0;
        left: -260px;
        width: 240px;
        height: 100vh;
        display: flex;
        flex-direction: column;
      }
      #top-settings-holder > .drawer { width: 240px; height: 48px; }
    `
    : `
      #top-bar {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        height: 44px;
        background-color: #181a20;
        z-index: 3005;
      }
      #top-settings-holder {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        height: 44px;
        display: flex;
        align-items: center;
        justify-content: space-around;
        z-index: 3005;
      }
      #top-settings-holder > .drawer {
        display: flex;
        align-items: center;
        justify-content: center;
        flex: 1;
        height: 44px;
      }
    `;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>st-mate browser smoke</title>
  <style>
    :root {
      --topBarBlockSize: 44px;
      --bottomFormBlockSize: 44px;
      --sheldWidth: 100vw;
      --SmartThemeBodyColor: #eceff4;
      --SmartThemeBlurTintColor: rgba(24, 26, 32, 0.94);
      --SmartThemeBorderColor: rgba(255, 255, 255, 0.14);
      --SmartThemeQuoteColor: #9eb4d6;
    }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #14161b; color: #eceff4; overflow: hidden; }
    ${sidebarCss}
    .drawer-toggle { width: 34px; height: 34px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
    .drawer-icon { width: 20px; height: 20px; display: inline-block; }
    .drawer-content { display: none; position: fixed; top: 44px; left: 0; right: 0; height: 60vh; background: #1e2028; z-index: 3005; }
    .drawer-content.openDrawer { display: block; }
    #completion_prompt_manager_popup { display: none; position: fixed; top: 44px; left: 0; right: 0; height: 60vh; background: #222530; z-index: 3010 !important; }
    #sheld { position: fixed; top: 44px; left: 0; right: 0; bottom: 0; display: flex; flex-direction: column; }
    #chat { flex: 1 1 auto; overflow-y: auto; padding: 12px; }
    .mes { min-height: 900px; padding: 16px; margin-bottom: 12px; background: rgba(255,255,255,0.04); }
    #form_sheld { height: 52px; display: flex; align-items: center; padding: 6px 10px; gap: 6px; }
    #send_textarea { flex: 1; height: 34px; }
  </style>
  <link rel="stylesheet" href="/scripts/extensions/third-party/st-mate/style.css" />
</head>
<body class="no-blur${lobbyBookshelf ? ' jd-bookshelf-home-active' : ''}">
  <div id="top-bar"></div>
  <div id="top-settings-holder">
    <div id="ai-config-button" class="drawer">
      <div class="drawer-toggle"><div class="drawer-icon closedIcon"></div></div>
      <div id="left-nav-panel" class="drawer-content closedDrawer"></div>
    </div>
    <div id="sys-settings-button" class="drawer">
      <div class="drawer-toggle"><div class="drawer-icon closedIcon"></div></div>
      <div id="rm_api_block" class="drawer-content closedDrawer"></div>
    </div>
    <div id="advanced-formatting-button" class="drawer">
      <div class="drawer-toggle"><div class="drawer-icon closedIcon"></div></div>
      <div id="AdvancedFormatting" class="drawer-content closedDrawer"></div>
    </div>
    <div id="WI-SP-button" class="drawer">
      <div class="drawer-toggle"><div class="drawer-icon closedIcon"></div></div>
      <div id="WorldInfo" class="drawer-content closedDrawer"></div>
    </div>
    <div id="user-settings-button" class="drawer">
      <div class="drawer-toggle"><div class="drawer-icon closedIcon"></div></div>
      <div id="user-settings-block" class="drawer-content closedDrawer"></div>
    </div>
    <div id="backgrounds-button" class="drawer">
      <div class="drawer-toggle"><div class="drawer-icon closedIcon"></div></div>
      <div id="Backgrounds" class="drawer-content closedDrawer"></div>
    </div>
    <div id="extensions-settings-button" class="drawer">
      <div class="drawer-toggle"><div class="drawer-icon closedIcon"></div></div>
      <div id="rm_extensions_block" class="drawer-content closedDrawer">
        <div id="extensions_settings"></div>
        <div id="extensions_settings2"></div>
      </div>
    </div>
    <div id="persona-management-button" class="drawer">
      <div class="drawer-toggle"><div class="drawer-icon closedIcon"></div></div>
      <div id="PersonaManagement" class="drawer-content closedDrawer"></div>
    </div>
    <div id="rightNavHolder" class="drawer">
      <div class="drawer-toggle"><div class="drawer-icon closedIcon"></div></div>
      <div id="right-nav-panel" class="drawer-content closedDrawer"></div>
    </div>
  </div>
  <div id="sheld">
    <div id="chat"${lobbyBookshelf ? ' class="jd-bookshelf-home"' : ''}>
      ${
        lobbyBookshelf
          ? `<div class="jd-bookshelf" style="padding:14px 12px 24px;min-height:1100px;">
        <div class="jd-head" style="display:flex;justify-content:space-between;align-items:center;height:36px;">
          <div>全部 ▾ 收藏 排序</div>
          <div>设置</div>
        </div>
        <div class="jd-card" style="height:260px;margin-top:16px;background:rgba(255,255,255,0.06);border-radius:10px;">角色卡片</div>
      </div>`
          : `<div class="mes" mesid="0" is_user="false"><div class="mes_block"><div class="ch_name"><div class="mes_buttons"><div class="extraMesButtons"><div class="mes_button mes_create_branch"></div></div><div class="extraMesButtonsHint"></div><div class="mes_button mes_edit"></div></div></div><div class="mes_text">第一楼开场白</div></div></div>
      <div class="mes" mesid="1" is_user="true"><div class="mes_block"><div class="ch_name"><div class="mes_buttons"><div class="extraMesButtons"><div class="mes_button mes_create_branch"></div></div><div class="extraMesButtonsHint"></div><div class="mes_button mes_edit"></div></div></div><div class="mes_text">第二楼正文内容</div></div></div>
      <div class="mes last_mes" mesid="2" is_user="false"><div class="mes_block"><div class="ch_name"><div class="mes_buttons"><div class="extraMesButtons"><div class="mes_button mes_create_branch"></div></div><div class="extraMesButtonsHint"></div><div class="mes_button mes_edit"></div></div></div><div class="mes_text">最新一楼长回复正文</div></div></div>`
      }
    </div>
    <div id="form_sheld">
      <div id="options_button"></div>
      <div id="extensionsMenuButton"></div>
      <div id="extensionsMenu" style="display:none"></div>
      <textarea id="send_textarea"></textarea>
      <div id="send_but"></div>
    </div>
  </div>
  <div id="completion_prompt_manager_popup" class="drawer-content" style="display:none;">
    <div id="completion_prompt_manager_popup_edit">原生预设编辑窗</div>
  </div>
  <select id="themes"><option value="Default" selected>Default</option></select>
  <select id="world_info" multiple><option value="0">测试世界书</option></select>
  <select id="world_editor_select"><option value="0">测试世界书</option></select>
  <select id="settings_preset_openai"><option value="Default" selected>${lobbyBookshelf ? '砚台叙事预设 v2.6' : 'Default'}</option></select>
  <script>
    window.__stmSmokeErrors = [];
    window.addEventListener('error', (e) => {
      window.__stmSmokeErrors.push('error: ' + (e.message || e.error?.message || String(e)));
    });
    window.addEventListener('unhandledrejection', (e) => {
      window.__stmSmokeErrors.push('rejection: ' + (e.reason?.message || String(e.reason)));
    });
    const listeners = new Map();
    const mockCtx = {
      characterId: ${lobbyBookshelf ? 'undefined' : '0'},
      chatId: ${lobbyBookshelf ? 'undefined' : "'smoke_chat'"},
      groupId: null,
      characters: [{ name: '测试角色', avatar: 'smoke.png', data: { name: '测试角色', description: '设定', extensions: {} } }],
      chat: ${
        lobbyBookshelf
          ? '[]'
          : `[
        { is_user: false, mes: '第一楼开场白', name: '测试角色' },
        { is_user: true, mes: '第二楼正文内容', name: '你' },
        { is_user: false, mes: '最新一楼长回复正文', name: '测试角色' },
      ]`
      },
      extensionSettings: {
        st_mate: ${initSettings},
        regex: [],
        disabledExtensions: [],
      },
      powerUserSettings: { theme: 'Default', personas: {}, persona_descriptions: {} },
      chatCompletionSettings: {
        preset_settings_openai: 'Default',
        prompts: [{ identifier: 'main', name: '主提示词', role: 'system', content: 'hi' }],
        prompt_order: [{ character_id: 100001, order: [{ identifier: 'main', enabled: true }] }],
      },
      eventTypes: {
        APP_READY: 'app_ready',
        CHAT_CHANGED: 'chat_changed',
        SETTINGS_UPDATED: 'settings_updated',
        PRESET_CHANGED: 'preset_changed',
        MAIN_API_CHANGED: 'main_api_changed',
        WORLDINFO_SETTINGS_UPDATED: 'worldinfo_settings_updated',
        CHARACTER_DELETED: 'character_deleted',
        CHARACTERS_IMPORTED: 'characters_imported',
        GROUP_UPDATED: 'group_updated',
        MESSAGE_RENDERED: 'message_rendered',
        MESSAGE_SWIPED: 'message_swiped',
        GENERATION_STARTED: 'generation_started',
        GENERATION_ENDED: 'generation_ended',
        GENERATION_STOPPED: 'generation_stopped',
      },
      eventSource: {
        on(evt, fn) {
          if (!listeners.has(evt)) listeners.set(evt, new Set());
          listeners.get(evt).add(fn);
        },
        removeListener(evt, fn) {
          listeners.get(evt)?.delete(fn);
        },
        emit(evt, ...args) {
          for (const fn of listeners.get(evt) || []) fn(...args);
        },
      },
      getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
      saveSettingsDebounced() {},
      getWorldInfoNames: () => ['测试世界书'],
      getPresetManager: () => ({
        apiId: 'openai',
        getSelectedPresetName: () => 'Default',
        readPresetExtensionField: () => [],
        writePresetExtensionField: async () => {},
      }),
    };
    window.SillyTavern = { getContext: () => mockCtx };
    window.toastr = { info() {}, success() {}, warning() {}, error() {} };
  </script>
  <script type="module" src="/scripts/extensions/third-party/st-mate/index.js"></script>
</body>
</html>`;
}

function startMockServer() {
  const missingAssets = [];
  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(parsed.pathname);

    if (pathname === '/' || pathname === '/smoke.html') {
      const topbarMode = parsed.searchParams.get('topbar') === 'rp' ? 'rp' : 'native';
      const sidebarTheme = parsed.searchParams.get('sidebar') === '1';
      const lobbyBookshelf = parsed.searchParams.get('lobby') === '1';
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(buildHarnessHtml({ topbarMode, sidebarTheme, lobbyBookshelf }));
      return;
    }

    if (pathname.startsWith('/scripts/extensions/third-party/st-mate/')) {
      const rel = pathname.slice('/scripts/extensions/third-party/st-mate/'.length);
      const abs = path.resolve(ST_MATE_ROOT, rel);
      if (!abs.startsWith(ST_MATE_ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
        missingAssets.push(pathname);
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(`Not found: ${pathname}`);
        return;
      }
      const ext = path.extname(abs).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(abs).pipe(res);
      return;
    }

    // 宿主酒馆 JS 模块桩（避免非 st-mate 宿主路径产生无关 404）
    if (pathname === '/scripts/world-info.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end('export let world_names = ["测试世界书"]; export let selected_world_info = []; export let world_info = { charLore: [], globalSelect: selected_world_info }; export function onWorldInfoChange() {} export async function updateWorldInfoList() {}');
      return;
    }
    if (pathname === '/scripts/openai.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end('export const oai_settings = { preset_settings_openai: "Default", prompts: [], prompt_order: [] }; export const promptManager = null;');
      return;
    }
    if (pathname === '/scripts/extensions/regex/engine.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end('export const SCRIPT_TYPES = { GLOBAL: 0, SCOPED: 1, PRESET: 2 }; export function getScriptsByType() { return []; } export async function saveScriptsByType() {}');
      return;
    }
    if (
      pathname === '/script.js' ||
      pathname === '/scripts/script.js' ||
      pathname === '/scripts/power-user.js' ||
      pathname === '/scripts/personas.js' ||
      pathname === '/scripts/group-chats.js' ||
      pathname === '/scripts/secrets.js' ||
      pathname === '/scripts/extensions.js'
    ) {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end('export function saveSettingsDebounced() {} export const power_user = { theme: "Default" };');
      return;
    }

    if (pathname === '/api/extensions/discover') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([{ type: 'local', name: 'third-party/st-mate' }]));
      return;
    }
    if (pathname === '/version') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ pkgVersion: '1.13.4' }));
      return;
    }
    if (pathname.startsWith('/api/')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (
      pathname === '/img/user-default.png' ||
      pathname === '/favicon.ico' ||
      pathname.startsWith('/characters/') ||
      pathname.startsWith('/User Avatars/') ||
      pathname.startsWith('/User%20Avatars/') ||
      pathname === '/thumbnail'
    ) {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(TINY_PNG);
      return;
    }

    missingAssets.push(pathname);
    res.writeHead(404);
    res.end('Not found');
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        missingAssets,
        close: () => new Promise(r => server.close(() => r())),
      });
    });
  });
}

async function launchHeadlessBrowser(chromePath, userDataDir) {
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];

  const proc = spawn(chromePath, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const wsUrl = await new Promise((resolve, reject) => {
    let stderrBuf = '';
    const timer = setTimeout(() => {
      reject(new Error(`Chrome 启动超时 (10s)。stderr: ${stderrBuf.slice(-400)}`));
    }, 10000);
    proc.stderr.on('data', chunk => {
      stderrBuf += chunk.toString('utf8');
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.once('exit', code => {
      clearTimeout(timer);
      reject(new Error(`Chrome 提前退出 (code=${code})。stderr: ${stderrBuf.slice(-400)}`));
    });
  });

  // 获取首个 page target 的 WebSocket URL
  const httpDebugOrigin = wsUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*$/, '');
  const listRes = await fetch(`${httpDebugOrigin}/json/list`);
  const targets = await listRes.json();
  const pageTarget = targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!pageTarget) {
    throw new Error('未找到可用的无头浏览器 Page Target');
  }

  return { proc, pageWsUrl: pageTarget.webSocketDebuggerUrl };
}

async function createCdpClient(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('CDP WebSocket 连接超时')), 6000);
    ws.addEventListener('open', () => {
      clearTimeout(t);
      resolve();
    });
    ws.addEventListener('error', err => {
      clearTimeout(t);
      reject(err);
    });
  });

  let nextId = 0;
  const pending = new Map();
  const events = [];
  const waiters = [];

  ws.addEventListener('message', evt => {
    const msg = JSON.parse(String(evt.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject, timer } = pending.get(msg.id);
      clearTimeout(timer);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
      else resolve(msg.result);
      return;
    }
    if (msg.method) {
      events.push(msg);
      for (let i = waiters.length - 1; i >= 0; i -= 1) {
        if (waiters[i].pred(msg)) {
          const w = waiters.splice(i, 1)[0];
          clearTimeout(w.timer);
          w.resolve(msg);
        }
      }
    }
  });

  const send = (method, params = {}, timeoutMs = 4000) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP 超时 (${timeoutMs}ms): ${method} — 疑似页面主线程死循环假死！`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const waitForEvent = (pred, timeoutMs = 5000) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = waiters.findIndex(w => w.timer === timer);
        if (idx >= 0) waiters.splice(idx, 1);
        reject(new Error(`等待事件超时 (${timeoutMs}ms) — 页面可能已卡死`));
      }, timeoutMs);
      waiters.push({ pred, resolve, timer });
    });

  const evaluate = async (expression, timeoutMs = 2500) => {
    const res = await send(
      'Runtime.evaluate',
      { expression, awaitPromise: true, returnByValue: true },
      timeoutMs,
    );
    if (res.exceptionDetails) {
      const desc =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        'Unknown runtime error';
      throw new Error(`页面执行异常: ${desc}`);
    }
    return res.result?.value;
  };

  return {
    send,
    waitForEvent,
    evaluate,
    events,
    close: () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    },
  };
}

async function runScenario(cdp, { name, url, width, height, verifyFn }) {
  const exceptions = [];
  const startIdx = cdp.events.length;
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 768,
  });

  const loadPromise = cdp.waitForEvent(m => m.method === 'Page.loadEventFired', 6000);
  await cdp.send('Page.navigate', { url });
  await loadPromise;

  // 给真实浏览器的 MutationObserver / ResizeObserver / rAF 足够时间跑完并暴露潜在死循环
  const heartbeat = await cdp.evaluate(
    `new Promise(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => resolve({
        alive: true,
        runtimeReady: Boolean(globalThis[Symbol.for('yantai.st_mate.runtime.v1')]),
        shellActive: document.body.classList.contains('stm-shell-active'),
        smokeErrors: window.__stmSmokeErrors || [],
      }), 140)));
    })`,
    2500,
  );

  assert.equal(heartbeat.alive, true, `[${name}] 主线程心跳必须正常响应`);
  assert.equal(heartbeat.runtimeReady, true, `[${name}] st-mate runtime 必须成功挂载`);
  assert.deepEqual(heartbeat.smokeErrors, [], `[${name}] 启动期不得出现未捕获前端异常`);

  const extra = await verifyFn(cdp);

  // 触发一轮 body class 变更 + resize 压力测试，专治 Blink MutationObserver 微任务死循环
  const afterStress = await cdp.evaluate(
    `new Promise(resolve => {
      document.body.classList.add('smoke-stress-1');
      window.dispatchEvent(new Event('resize'));
      setTimeout(() => {
        document.body.classList.remove('smoke-stress-1');
        requestAnimationFrame(() => requestAnimationFrame(() => resolve({
          alive: true,
          smokeErrors: window.__stmSmokeErrors || [],
        })));
      }, 80);
    })`,
    2200,
  );
  assert.equal(afterStress.alive, true, `[${name}] body class 变更与 resize 后主线程不得卡死`);
  assert.deepEqual(afterStress.smokeErrors, [], `[${name}] 交互压测期间不得产生未捕获异常`);

  for (let i = startIdx; i < cdp.events.length; i += 1) {
    const m = cdp.events[i];
    if (m.method === 'Runtime.exceptionThrown') {
      exceptions.push(
        m.params?.exceptionDetails?.exception?.description ||
          m.params?.exceptionDetails?.text ||
          'Runtime.exceptionThrown',
      );
    }
  }
  assert.deepEqual(exceptions, [], `[${name}] CDP 不得捕获到未处理异常`);
  console.log(`[OK] [browser-smoke] ${name}${extra ? ` (${extra})` : ''}`);
}

async function main() {
  const startedAt = Date.now();
  const chromePath = findBrowserExecutable();
  if (!chromePath) {
    console.error('[FAIL] 未在本机找到 Chrome / Edge 可执行文件，请设置 STM_SMOKE_CHROME 环境变量');
    process.exit(1);
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stm-smoke-chrome-'));
  const server = await startMockServer();
  let proc = null;
  let cdp = null;

  try {
    const launched = await launchHeadlessBrowser(chromePath, userDataDir);
    proc = launched.proc;
    cdp = await createCdpClient(launched.pageWsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    // 场景 1：原版顶栏 + 手机端 + 《天气预报》高权重样式模拟 + 伴侣展开态层级 + 原生预设编辑窗命中校验
    await runScenario(cdp, {
      name: '原版顶栏手机端 + 天气预报样式防拦截 + 伴侣展开态与原生弹窗命中校验',
      url: `${server.baseUrl}/smoke.html?topbar=native`,
      width: 412,
      height: 890,
      verifyFn: async client => {
        const res = await client.evaluate(`(async () => {
          // 注入《天气预报》同款高权重顶栏样式：#top-bar fixed + #top-settings-holder 4重ID锁3005
          const weatherStyle = document.createElement('style');
          weatherStyle.textContent =
            'html body:not(#_a) #top-bar { position: fixed !important; top: 0; left: 0; right: 0; height: 44px; }' +
            'html body #top-settings-holder:not(#_a):not(#_b):not(#_c) { position: relative !important; z-index: 3005 !important; }';
          document.head.appendChild(weatherStyle);

          const holder = document.getElementById('top-settings-holder');
          const topBar = document.getElementById('top-bar');
          const toggle = document.querySelector('#extensions-settings-button .drawer-toggle');
          const rect = toggle.getBoundingClientRect();

          // 1) 未展开伴侣工作台时：绝不改写顶栏原生层级，且空底板穿透可精准点中顶栏
          const idleBarZ = Number(getComputedStyle(topBar).zIndex || 0);
          const idleHolderZ = Number(getComputedStyle(holder).zIndex || 0);
          const idleHit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);

          // 2) 展开伴侣工作台 (.stm-dock-open) 时：5 重 ID 压过天气预报的 :not(#_a):not(#_b):not(#_c)，图标层仍严格高于底板且可命中
          const rt = globalThis[Symbol.for('yantai.st_mate.runtime.v1')];
          await rt.openApiDock();
          const dockOpenClass = document.body.classList.contains('stm-dock-open');
          const openBarZ = Number(getComputedStyle(topBar).zIndex || 0);
          const openHolderZ = Number(getComputedStyle(holder).zIndex || 0);
          const openHit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);

          // 3) 原生预设小铅笔编辑窗 (#completion_prompt_manager_popup) 层级严格高于 #top-settings-holder
          const pmPopup = document.getElementById('completion_prompt_manager_popup');
          pmPopup.style.display = 'flex';
          const popupZ = Number(getComputedStyle(pmPopup).zIndex || 0);
          const popupHit = document.elementFromPoint(200, 180);
          pmPopup.style.display = 'none';
          document.querySelector('.stm-api-dock-close')?.click();
          const dockClosedClass = !document.body.classList.contains('stm-dock-open');
          const apiBodyChildCountAfterClose = document.querySelector('#stm-api-dock .stm-dock-body')?.childElementCount ?? -1;
          weatherStyle.remove();

          return {
            idleBarZ,
            idleHolderZ,
            idleHitInside: Boolean(idleHit && holder.contains(idleHit)),
            idleHitId: idleHit?.id || idleHit?.className || '',
            dockOpenClass,
            dockClosedClass,
            apiBodyChildCountAfterClose,
            openBarZ,
            openHolderZ,
            openHitInside: Boolean(openHit && holder.contains(openHit)),
            openHitId: openHit?.id || openHit?.className || '',
            popupZ,
            popupHitInside: Boolean(popupHit && pmPopup.contains(popupHit)),
            popupHitId: popupHit?.id || popupHit?.className || '',
            barHeight: document.documentElement.style.getPropertyValue('--stm-native-bar-height'),
          };
        })()`);
        assert.equal(res.idleHitInside, true, `常态天气预报样式下顶栏必须可点，实际命中: ${res.idleHitId}`);
        assert.equal(res.idleBarZ, 3005, `未展开伴侣工作台时不得强抬 #top-bar 层级，实际: ${res.idleBarZ}`);
        assert.equal(res.dockOpenClass, true, '打开伴侣工作台应自动挂载 body.stm-dock-open');
        assert.equal(res.dockClosedClass, true, '关闭伴侣工作台应自动卸载 body.stm-dock-open');
        assert.equal(res.apiBodyChildCountAfterClose, 0, '关闭 API 工作台后应清空隐藏子树 DOM 释放内存');
        assert.equal(res.openHitInside, true, `展开伴侣工作台后顶栏图标必须可点，实际命中: ${res.openHitId}`);
        assert.ok(res.openHolderZ > res.openBarZ, `展开工作台时图标层 zIndex (${res.openHolderZ}) 必须严格高于顶栏底板 (${res.openBarZ})`);
        assert.ok(res.popupZ > res.openHolderZ, `原生预设编辑弹窗 zIndex (${res.popupZ}) 必须严格高于 #top-settings-holder (${res.openHolderZ})`);
        assert.equal(res.popupHitInside, true, `原生预设编辑弹窗必须浮在最前可命中，实际命中: ${res.popupHitId}`);
        return `idle=${res.idleBarZ}/${res.idleHolderZ}, dockOpen=${res.popupZ}>${res.openHolderZ}>${res.openBarZ}, barH=${res.barHeight || 'auto'}`;
      },
    });

    // 场景 2：手机端侧边栏美化（#top-settings-holder 移至左侧屏外）
    await runScenario(cdp, {
      name: '手机端侧边栏美化离屏按钮防黑条遮挡 + 零死循环',
      url: `${server.baseUrl}/smoke.html?topbar=native&sidebar=1`,
      width: 412,
      height: 890,
      verifyFn: async client => {
        const res = await client.evaluate(`(() => ({
          isSidebar: document.body.classList.contains('stm-native-topbar-sidebar'),
          barHeightVar: document.documentElement.style.getPropertyValue('--stm-native-bar-height'),
          barRectH: Math.round(document.getElementById('top-bar').getBoundingClientRect().height),
        }))()`);
        assert.equal(res.isSidebar, true, '侧边栏美化应自动识别并挂载 stm-native-topbar-sidebar');
        assert.equal(res.barHeightVar, '0px', '侧边栏美化下 --stm-native-bar-height 必须为 0px');
        assert.equal(res.barRectH, 0, '#top-bar 真实渲染高度必须为 0，不得出现黑条压住正文');
        return `sidebar=${res.isSidebar}, barRectH=${res.barRectH}px`;
      },
    });

    // 场景 3：伴侣顶栏 + 桌面宽屏 + 打开全套工作台与设置中心 + 悬浮球最新楼顶/底点击
    await runScenario(cdp, {
      name: '伴侣顶栏桌面端启动 + 面板开关 + 悬浮球最新楼顶/底实测',
      url: `${server.baseUrl}/smoke.html?topbar=rp`,
      width: 1440,
      height: 900,
      verifyFn: async client => {
        const res = await client.evaluate(`(async () => {
          const rt = globalThis[Symbol.for('yantai.st_mate.runtime.v1')];
          await rt.openSettings('experience');
          await rt.openSettings('regex');
          const settingsOpened = Boolean(document.getElementById('stm-settings-dialog'));
          document.getElementById('stm-settings-dialog')?.close?.();
          await rt.openApiDock();
          await rt.openPresetDock();
          await rt.openCharWorldDock('char');
          await rt.openReaderDock();
          const chat = document.getElementById('chat');
          chat.scrollTop = chat.scrollHeight;
          const beforeUp = Math.round(chat.scrollTop);
          document.querySelector('.stm-float-up')?.click();
          await new Promise(r => setTimeout(r, 260));
          const afterUp = Math.round(chat.scrollTop);
          return {
            settingsOpened,
            hasTopbar: Boolean(document.getElementById('stm-topbar')),
            hasFloatCapsule: Boolean(document.getElementById('stm-float-capsule')),
            beforeUp,
            afterUp,
          };
        })()`);
        assert.equal(res.settingsOpened, true, '设置弹窗应成功打开');
        assert.equal(res.hasTopbar, true, '伴侣顶栏应成功挂载');
        assert.equal(res.hasFloatCapsule, true, '悬浮快捷栏应成功挂载');
        assert.ok(res.beforeUp > 0 && res.afterUp < res.beforeUp, `悬浮球最新楼顶应向上滚动 (${res.beforeUp} -> ${res.afterUp})`);
        return `scroll=${res.beforeUp}->${res.afterUp}px`;
      },
    });

    // 场景 4：?stm_safe=1 安全模式应急逃生口
    await runScenario(cdp, {
      name: '?stm_safe=1 安全模式逃生口校验（完全让位不接管）',
      url: `${server.baseUrl}/smoke.html?topbar=native&stm_safe=1`,
      width: 412,
      height: 890,
      verifyFn: async client => {
        const active = await client.evaluate(`document.body.classList.contains('stm-shell-active')`);
        assert.equal(active, false, '?stm_safe=1 安全模式下严禁激活 stm-shell-active');
        return 'shellActive=false';
      },
    });

    // 场景 5：书架大厅手机端（伴侣顶栏）下拉呼出、世界书图标 + 预设小字排版零重叠与工作台齐边校验
    await runScenario(cdp, {
      name: '手机端书架大厅伴侣顶栏下拉呼出（世界书图标+预设小字零重叠 & 工作台紧贴顶栏下方）',
      url: `${server.baseUrl}/smoke.html?topbar=rp&lobby=1`,
      width: 390,
      height: 844,
      verifyFn: async client => {
        const res = await client.evaluate(`(async () => {
          await new Promise(r => setTimeout(r, 120));
          const handle = document.getElementById('stm-home-topbar-handle');
          const topbar = document.getElementById('stm-topbar');
          const shelfCard = document.querySelector('#chat .jd-card');
          const restCloaked = document.body.classList.contains('stm-home-cloak');
          const restPeek = document.body.classList.contains('stm-home-topbar-peek');
          const restNoHandle = !handle;
          const restTopbarOpacity = parseFloat(getComputedStyle(topbar).opacity || '0');

          shelfCard.dispatchEvent(new WheelEvent('wheel', { deltaY: -40, bubbles: true, cancelable: true }));
          await new Promise(r => setTimeout(r, 240));
          const peekOn = document.body.classList.contains('stm-home-topbar-peek');
          const peekTopbarRect = topbar.getBoundingClientRect();
          const peekTopbarOpacity = parseFloat(getComputedStyle(topbar).opacity || '0');
          const collapseBtn = topbar.querySelector('.stm-topbar-home-collapse');
          const worldBtn = topbar.querySelector('.stm-topbar-world-btn');
          const presetBtn = topbar.querySelector('.stm-topbar-preset');
          const rightBox = topbar.querySelector('.stm-topbar-right');
          const cRect = collapseBtn.getBoundingClientRect();
          const wRect = worldBtn.getBoundingClientRect();
          const pRect = presetBtn.getBoundingClientRect();
          const rRect = rightBox.getBoundingClientRect();

          worldBtn.click();
          await new Promise(r => setTimeout(r, 160));
          const cwDock = document.getElementById('stm-char-world-dock');
          const cwRect = cwDock ? cwDock.getBoundingClientRect() : null;
          const worldHitEl = document.elementFromPoint(wRect.left + wRect.width / 2, wRect.top + wRect.height / 2);
          const worldHitOk = Boolean(worldHitEl && (worldHitEl === worldBtn || worldBtn.contains(worldHitEl)));

          presetBtn.click();
          await new Promise(r => setTimeout(r, 160));
          const presetDock = document.getElementById('stm-preset-dock');
          const pdRect = presetDock ? presetDock.getBoundingClientRect() : null;

          collapseBtn.click();
          await new Promise(r => setTimeout(r, 220));
          const afterCollapsePeek = document.body.classList.contains('stm-home-topbar-peek');

          return {
            restCloaked,
            restPeek,
            restNoHandle,
            restTopbarOpacity,
            peekOn,
            peekTopbarTop: Math.round(peekTopbarRect.top),
            peekTopbarH: Math.round(peekTopbarRect.height),
            peekTopbarOpacity,
            cRight: Math.round(cRect.right),
            wLeft: Math.round(wRect.left),
            wRight: Math.round(wRect.right),
            pLeft: Math.round(pRect.left),
            pRight: Math.round(pRect.right),
            rLeft: Math.round(rRect.left),
            presetText: presetBtn.querySelector('.stm-topbar-preset-text')?.textContent || '',
            cwTop: cwRect ? Math.round(cwRect.top) : -1,
            pdTop: pdRect ? Math.round(pdRect.top) : -1,
            worldHitOk,
            afterCollapsePeek,
          };
        })()`);

        assert.equal(res.restCloaked, true, '书架大厅必须激活 stm-home-cloak');
        assert.equal(res.restPeek, false, '书架大厅默认不得展开伴侣顶栏');
        assert.equal(res.restNoHandle, true, '书架大厅默认保持纯净，不渲染多余小白条');
        assert.equal(res.restTopbarOpacity, 0, '收起态顶栏透明度应为 0');
        assert.equal(res.peekOn, true, '书架顶部下拉/上滚后应激活 stm-home-topbar-peek');
        assert.equal(res.peekTopbarTop, 0, '展开后顶栏应齐平视口顶边 0px');
        assert.ok(res.peekTopbarH >= 42 && res.peekTopbarH <= 48, `顶栏高度异常: ${res.peekTopbarH}px`);
        assert.equal(res.peekTopbarOpacity, 1, '展开后顶栏透明度应为 1');
        assert.ok(res.cRight <= res.wLeft + 1, `收起键与世界书图标重叠 (${res.cRight} > ${res.wLeft})`);
        assert.ok(res.wRight <= res.pLeft + 1, `世界书图标与预设小字重叠 (${res.wRight} > ${res.pLeft})`);
        assert.ok(res.pRight <= res.rLeft + 1, `预设小字与右侧图标区重叠 (${res.pRight} > ${res.rLeft})`);
        assert.equal(res.presetText, '砚台叙事预设 v2.6', '大厅态预设应显示完整名称由宽度自然截断');
        assert.ok(res.cwTop >= res.peekTopbarH - 1, `世界书面板顶边 (${res.cwTop}px) 必须让出伴侣顶栏 (${res.peekTopbarH}px)`);
        assert.ok(res.pdTop >= res.peekTopbarH - 1, `预设面板顶边 (${res.pdTop}px) 必须让出伴侣顶栏 (${res.peekTopbarH}px)`);
        assert.equal(res.worldHitOk, true, '世界书展开后顶栏世界书图标必须仍可命中点击');
        assert.equal(res.afterCollapsePeek, false, '点收起箭头后应完整收起顶栏');
        return `bar=${res.peekTopbarH}px, left=[${res.wLeft}..${res.pRight}]<right=${res.rLeft}, docksTop=${res.cwTop}/${res.pdTop}px`;
      },
    });

    await runScenario(cdp, {
      name: '角色卡泄漏全局 button { min-width:44px; min-height:44px } 时全系伴侣 Aa 面板与悬浮栏尺寸零膨胀',
      url: `${server.baseUrl}/smoke.html?topbar=rp`,
      width: 390,
      height: 844,
      verifyFn: async client => {
        const res = await client.evaluate(`(async () => {
          await new Promise(r => setTimeout(r, 120));
          // 模拟带前端状态栏/变量系统的角色卡在 #chat 中注入未限作用域的移动端触控按钮兜底规则
          const rogueStyle = document.createElement('style');
          rogueStyle.textContent = 'button { min-width: 44px; min-height: 44px; }';
          document.getElementById('chat')?.appendChild(rogueStyle);

          // 注入《素页 · Folio》同款高权重全局 input[type="range"] 与悬停隐藏/直系隐藏规则，验证伴侣护盾完全免疫
          const folioStyle = document.createElement('style');
          folioStyle.id = 'custom-style';
          folioStyle.textContent =
            'html body input[type="range"]:not(.folio-native-ui *) { -webkit-appearance: none !important; appearance: none !important; width: 100% !important; height: 20px !important; background: linear-gradient(to right, #999, #999) !important; margin: 4px 0 !important; opacity: 1 !important; }' +
            'input[type="range"]::-webkit-slider-runnable-track { height: 20px !important; background: transparent !important; }' +
            'html body input[type="range"]:not(.folio-native-ui *)::-webkit-slider-thumb { width: 16px !important; height: 10px !important; background: #ececf0 !important; opacity: 1 !important; }' +
            'body #chat .mes .mes_buttons { visibility: hidden !important; }' +
            'body #chat .mes .mes_buttons > .mes_button:not(.mes_edit, .extraMesButtonsHint) { display: none !important; }';
          document.head.appendChild(folioStyle);

          // 模拟《柏宝绘》向 .extraMesButtons 注入调色板按钮，以及向 .mes_buttons 直系注入楼层生图按钮
          const lastMes = document.querySelector('#chat .mes.last_mes');
          let bbiClicked = 0;
          let directClicked = 0;
          if (lastMes) {
            const bbi = document.createElement('div');
            bbi.className = 'mes_button fa-solid fa-palette bbi-tag-action';
            bbi.title = '生成生图 tag（已有 tag 时重新生成）';
            bbi.addEventListener('click', () => { bbiClicked += 1; });
            lastMes.querySelector('.extraMesButtons')?.appendChild(bbi);

            const directBtn = document.createElement('div');
            directBtn.className = 'mes_button fa-solid fa-image bbi-direct-gen';
            directBtn.title = '楼层生图';
            directBtn.addEventListener('click', () => { directClicked += 1; });
            lastMes.querySelector('.mes_buttons')?.appendChild(directBtn);
          }

          const aaBtn = document.querySelector('#stm-topbar .stm-topbar-reader-btn');
          aaBtn?.click();
          await new Promise(r => setTimeout(r, 160));

          const dock = document.getElementById('stm-reader-dock');
          const wrRange = dock?.querySelector('.stm-wr-range');
          const flatRange = dock?.querySelector('.stm-mufy-range.stm-flat-range');
          const folioWrOpacity = wrRange ? getComputedStyle(wrRange).opacity : '';
          const folioWrBgImg = wrRange ? getComputedStyle(wrRange).backgroundImage : '';
          const folioFlatRangeH = flatRange ? Math.round(flatRange.getBoundingClientRect().height) : 0;

          // 打开最新 AI 楼层底部的「···」菜单，校验「重Roll此楼」与柏宝绘两颗按钮均可见且可触发
          lastMes?.querySelector('.stm-floor-more-btn')?.click();
          await new Promise(r => setTimeout(r, 40));
          const floorMenu = document.getElementById('stm-floor-menu');
          const hasRerollEntry = Boolean(floorMenu?.querySelector('[data-floor-action="reroll"]'));
          const extMenuBtns = Array.from(floorMenu?.querySelectorAll('[data-floor-action="third_party"]') || []);
          const extLabels = extMenuBtns.map(b => b.querySelector('.stm-floor-menu-label')?.textContent || '');
          extMenuBtns[0]?.click();
          lastMes?.querySelector('.stm-floor-more-btn')?.click();
          await new Promise(r => setTimeout(r, 20));
          document.getElementById('stm-floor-menu')?.querySelectorAll('[data-floor-action="third_party"]')?.[1]?.click();
          const indentToggle = Array.from(dock?.querySelectorAll('.stm-toggle-pill') || []).find(
            el => (el.textContent || '').trim() === '缩进',
          );
          indentToggle?.click();
          await new Promise(r => setTimeout(r, 80));

          const togglePill = dock?.querySelector('.stm-toggle-pill');
          const indentBtn = dock?.querySelector('.stm-indent-step-btn');
          const wrStep = dock?.querySelector('.stm-wr-step');
          const colorTrigger = dock?.querySelector('.stm-color-trigger');
          const resetLink = dock?.querySelector('.stm-reset-link');
          const modeBtn = Array.from(dock?.querySelectorAll('.stm-dock-mode-btn') || []).find(
            el => el.getBoundingClientRect().height > 0,
          );
          const floatSlot = document.querySelector('.stm-float-slot');
          const desktopBar = dock?.querySelector('.stm-dock-desktop-bar');
          const bottomHandle = dock?.querySelector('.stm-dock-resize-handle.is-bottom');

          // 同时在 390px 手机端校验世界书条目卡在全局 44px button 规则下仍规整双行且零重叠零溢出
          const mobCard = document.createElement('div');
          mobCard.className = 'stm-wi-entry-card';
          mobCard.style.width = '354px';
          mobCard.innerHTML =
            '<div class="stm-wi-entry-head">' +
            '<span class="stm-wi-drag-handle">::</span>' +
            '<label class="stm-wi-switch"><input class="stm-wi-switch-input" type="checkbox" checked><span class="stm-wi-switch-track"></span></label>' +
            '<button type="button" class="stm-wi-mode-pill is-constant"><span class="stm-wi-dot is-constant"></span><span>一直生效</span></button>' +
            '<button type="button" class="stm-wi-entry-main"><span class="stm-wi-title-line"><strong class="stm-wi-entry-title">S01 | 手机端超长条目名称用来校验宽度裁切绝不越界也不重叠</strong><span class="stm-wi-warn-host"></span></span><small class="stm-wi-entry-sub">### 手机端预览正文测试超长截断</small></button>' +
            '<div class="stm-wi-head-right"><span class="stm-wi-pos-badge">↓角色后</span><button type="button" class="stm-wi-expand-btn">v</button></div>' +
            '</div>';
          document.body.appendChild(mobCard);
          const mCardR = mobCard.getBoundingClientRect();
          const mMainR = mobCard.querySelector('.stm-wi-entry-main').getBoundingClientRect();
          const mTitleR = mobCard.querySelector('.stm-wi-entry-title').getBoundingClientRect();
          const mRightR = mobCard.querySelector('.stm-wi-head-right').getBoundingClientRect();
          const mPillR = mobCard.querySelector('.stm-wi-mode-pill').getBoundingClientRect();
          mobCard.remove();

          const box = el => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { w: Math.round(r.width), h: Math.round(r.height) };
          };
          return {
            togglePill: box(togglePill),
            indentBtn: box(indentBtn),
            wrStep: box(wrStep),
            colorTrigger: box(colorTrigger),
            resetLink: box(resetLink),
            modeBtn: box(modeBtn),
            floatSlot: box(floatSlot),
            desktopBarH: desktopBar ? Math.round(desktopBar.getBoundingClientRect().height) : 0,
            bottomHandleH: bottomHandle ? Math.round(bottomHandle.getBoundingClientRect().height) : 0,
            mobWiOk: mPillR.height <= 30 && mMainR.top >= mRightR.bottom - 1 && mTitleR.right <= mCardR.right + 1 && mRightR.right <= mCardR.right + 1,
            folioWrOpacity,
            folioWrBgImg,
            folioFlatRangeH,
            hasRerollEntry,
            extLabels,
            bbiClicked,
            directClicked,
          };
        })()`);

        assert.ok(res.togglePill && res.togglePill.h <= 32, `Aa 顶格/缩进胶囊不得被撑到 44px: ${JSON.stringify(res.togglePill)}`);
        assert.ok(res.indentBtn && res.indentBtn.w <= 22 && res.indentBtn.h <= 22, `Aa 缩进步进 -/+ 按钮不得被撑大: ${JSON.stringify(res.indentBtn)}`);
        assert.ok(res.wrStep && res.wrStep.w <= 34 && res.wrStep.h <= 24, `Aa 滑条 A-/+A 按钮不得被撑宽: ${JSON.stringify(res.wrStep)}`);
        assert.ok(res.colorTrigger && res.colorTrigger.h <= 32, `Aa 文字样式胶囊不得被撑到 44px: ${JSON.stringify(res.colorTrigger)}`);
        assert.ok(res.resetLink && res.resetLink.h <= 28, `Aa 重置按钮不得被撑到 44px: ${JSON.stringify(res.resetLink)}`);
        assert.ok(res.modeBtn && res.modeBtn.h >= 26 && res.modeBtn.h <= 34, `Aa 背景模式按钮应保持自身 min-height 27px: ${JSON.stringify(res.modeBtn)}`);
        assert.ok(res.floatSlot && res.floatSlot.w <= 32 && res.floatSlot.h <= 32, `侧边悬浮球不得被撑到 44px: ${JSON.stringify(res.floatSlot)}`);
        assert.equal(res.desktopBarH, 0, '手机端严禁展示桌面端工具条');
        assert.equal(res.bottomHandleH, 0, '手机端严禁展示桌面端底边缩放手柄');
        assert.equal(res.mobWiOk, true, '手机端世界书条目在全局 44px button 规则下仍应双行零溢出零重叠');
        assert.equal(res.folioWrOpacity, '0', `素页全局 input[type="range"] 不得让 .stm-wr-range 显形盖住默认标签: opacity=${res.folioWrOpacity}`);
        assert.equal(res.folioWrBgImg, 'none', `素页全局 range 渐变底纹不得渗入 .stm-wr-range: ${res.folioWrBgImg}`);
        assert.ok(res.folioFlatRangeH > 0 && res.folioFlatRangeH <= 6, `亮度/清晰度滑轨高度应锁定 4px，不被素页撑到 20px: ${res.folioFlatRangeH}px`);
        assert.equal(res.hasRerollEntry, true, '最新 AI 楼层底部「···」菜单应提供「重Roll此楼」入口');
        assert.deepEqual(res.extLabels, ['生成生图 tag', '楼层生图'], '素页+悬停隐藏下仍应完整透传柏宝绘与直系楼层生图按钮');
        assert.equal(res.bbiClicked, 1, '点击「···」菜单中的柏宝绘按钮应触发原按钮 click');
        assert.equal(res.directClicked, 1, '点击「···」菜单中的直系楼层生图按钮应触发原按钮 click');
        return `pillH=${res.togglePill.h}px, wrOpacity=${res.folioWrOpacity}, flatH=${res.folioFlatRangeH}px, reroll=ok, ext=${res.extLabels.join('/')}`;
      },
    });

    await runScenario(cdp, {
      name: '桌面侧栏贴顶 + 世界书条目零重叠 + 桌面工具条按钮防撑大（兼顾手机零影响）',
      url: `${server.baseUrl}/smoke.html?topbar=rp`,
      width: 1440,
      height: 900,
      verifyFn: async client => {
        const res = await client.evaluate(`(async () => {
          await new Promise(r => setTimeout(r, 120));
          // 注入会撑大未防护按钮的全局主题规则
          const rogue = document.createElement('style');
          rogue.textContent = 'button { min-width: 44px; min-height: 44px; padding: 8px; }';
          document.head.appendChild(rogue);

          // 居中伴侣顶栏模拟桌面聊天列（x = 460..1180），左右空白区畅通
          const topbar = document.getElementById('stm-topbar');
          if (topbar) {
            topbar.style.left = '460px';
            topbar.style.right = 'auto';
            topbar.style.width = '720px';
          }

          // 打开角色与世界书面板并停靠到左侧
          document.querySelector('#stm-topbar .stm-topbar-identity')?.click();
          await new Promise(r => setTimeout(r, 140));
          const dock = document.querySelector('.stm-char-world-dock');
          const leftBtn = dock?.querySelector('.stm-dock-desktop-bar .stm-dock-mode-btn[data-dock-mode="left"]');
          leftBtn?.click();
          await new Promise(r => setTimeout(r, 100));

          const dockRect = dock?.getBoundingClientRect();
          const barRect = dock?.querySelector('.stm-dock-desktop-bar')?.getBoundingClientRect();
          const segRect = dock?.querySelector('.stm-dock-desktop-bar .stm-dock-mode-seg')?.getBoundingClientRect();
          const btnRect = leftBtn?.getBoundingClientRect();

          // 构造一张真实世界书条目卡验证：1) 侧栏两行排布零重叠；2) 居中单行超长标题同样被裁切零重叠
          const sampleCard = document.createElement('div');
          sampleCard.className = 'stm-wi-entry-card';
          sampleCard.innerHTML =
            '<div class="stm-wi-entry-head">' +
            '<span class="stm-wi-drag-handle">::</span>' +
            '<label class="stm-wi-switch"><input class="stm-wi-switch-input" type="checkbox" checked><span class="stm-wi-switch-track"></span></label>' +
            '<button type="button" class="stm-wi-mode-pill is-constant"><span class="stm-wi-dot is-constant"></span><span>一直生效</span></button>' +
            '<button type="button" class="stm-wi-entry-main"><span class="stm-wi-title-line"><strong class="stm-wi-entry-title">S01 | 超长测试条目名称（网瘾嘴臭、抠搜翻车公式、生活癖好与轻盈声口超长不断行校验）</strong><span class="stm-wi-warn-host"></span></span><small class="stm-wi-entry-sub">### 3. 这是一段超长的正文预览用来验证绝对不会冲出边界盖住右侧位置徽章</small></button>' +
            '<div class="stm-wi-head-right"><span class="stm-wi-pos-badge">↓角色后</span><button type="button" class="stm-wi-expand-btn">v</button></div>' +
            '</div>';
          const body = dock?.querySelector('.stm-cw-dock-body') || dock;
          body?.prepend(sampleCard);

          const sideMain = sampleCard.querySelector('.stm-wi-entry-main').getBoundingClientRect();
          const sideTitle = sampleCard.querySelector('.stm-wi-entry-title').getBoundingClientRect();
          const sideRight = sampleCard.querySelector('.stm-wi-head-right').getBoundingClientRect();
          const sideCard = sampleCard.getBoundingClientRect();

          // 切回居中宽态检查单行模式同样零重叠
          dock?.querySelector('.stm-dock-desktop-bar .stm-dock-mode-btn[data-dock-mode="center"]')?.click();
          await new Promise(r => setTimeout(r, 80));
          const centerMain = sampleCard.querySelector('.stm-wi-entry-main').getBoundingClientRect();
          const centerTitle = sampleCard.querySelector('.stm-wi-entry-title').getBoundingClientRect();
          const centerRight = sampleCard.querySelector('.stm-wi-head-right').getBoundingClientRect();
          sampleCard.remove();

          // 打开预设馆并展开「快照」内联面板，实测勾选框、保存快照与按钮尺寸正常渲染
          document.querySelector('#stm-topbar .stm-topbar-preset')?.click();
          await new Promise(r => setTimeout(r, 180));
          const presetDock = document.getElementById('stm-preset-dock');
          const psSnapTrigger = presetDock?.querySelector('.stm-ps-snap-trigger-btn');
          psSnapTrigger?.click();
          await new Promise(r => setTimeout(r, 80));
          const psSnapDrawer = presetDock?.querySelector('.stm-ps-snap-drawer');
          const psSnapChecks = psSnapDrawer ? psSnapDrawer.querySelectorAll('.stm-ps-snap-check').length : 0;
          const psSnapInput = psSnapDrawer?.querySelector('.stm-ps-snap-input');
          if (psSnapInput) {
            psSnapInput.value = '无小手机 · 极简';
            psSnapInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
          psSnapDrawer?.querySelector('.stm-ps-snap-save-btn')?.click();
          await new Promise(r => setTimeout(r, 80));
          const psSnapCards = presetDock?.querySelectorAll('.stm-ps-snap-item')?.length || 0;

          return {
            leftTop: Math.round(dockRect?.top || 0),
            barBottom: Math.round(barRect?.bottom || 0),
            segBottom: Math.round(segRect?.bottom || 0),
            btnH: Math.round(btnRect?.height || 0),
            sideRowWrapOk: sideMain.top >= sideRight.bottom - 1 && sideTitle.right <= sideCard.right + 1,
            centerNoOverlapOk: centerTitle.right <= centerRight.left + 1 && centerMain.right <= centerRight.left + 1,
            psSnapChecks,
            psSnapCards,
          };
        })()`);

        assert.equal(res.leftTop, 10, `左侧停靠未与顶栏重叠时应直接贴顶 10px，实测 ${res.leftTop}px`);
        assert.ok(res.btnH <= 22, `桌面工具条按钮不得被全局 button 规则撑高: ${res.btnH}px`);
        assert.ok(res.segBottom <= res.barBottom + 1, `桌面工具条分段框底边 (${res.segBottom}) 不得凸出顶栏底边 (${res.barBottom})`);
        assert.equal(res.sideRowWrapOk, true, '侧边停靠态世界书条目应规整双行排布且标题不越界');
        assert.equal(res.centerNoOverlapOk, true, '居中单行态世界书超长标题不得向右溢出覆盖 ↓角色后 徽章');
        assert.equal(res.psSnapChecks, 3, '预设场景快照面板应展示 3 项可选联动勾选（全局世界书/全局正则/酒馆助手脚本）');
        assert.equal(res.psSnapCards, 1, '点击「存当前快照」应立即生成并渲染预设场景快照卡片');
        return `leftTop=${res.leftTop}px, btnH=${res.btnH}px, seg<=bar(${res.segBottom}<=${res.barBottom}), psSnap=${res.psSnapCards}`;
      },
    });

    // 场景 8：手机端「锁定页面防底栏滑动」(stm-lock-root-scroll) 真 Blink 样式生效与浮层键盘/可移动 UI 放行核验
    await runScenario(cdp, {
      name: '手机端根滚动锁样式与外挂溢出防平移核验',
      url: `${server.baseUrl}/?scenario=mobile-default`,
      width: 390,
      height: 844,
      verifyFn: async client => {
        const res = await client.evaluate(`(() => {
          const mobileHostStyle = document.createElement('style');
          mobileHostStyle.textContent = 'html, body { overflow-y: auto; }';
          document.head.appendChild(mobileHostStyle);

          const fakeFixed = document.createElement('div');
          fakeFixed.id = 'xiaobaix-os-shortcuts';
          fakeFixed.style.cssText = 'position:fixed;left:0;top:760px;width:100px;height:290px;';
          document.body.appendChild(fakeFixed);

          const beforeOverflow = getComputedStyle(document.documentElement).overflowY;
          document.body.classList.add('stm-lock-root-scroll');
          document.documentElement.classList.add('stm-lock-root-scroll');
          const lockedOverflow = getComputedStyle(document.documentElement).overflowY;
          const lockedOverscroll = getComputedStyle(document.documentElement).overscrollBehaviorY;

          document.body.classList.add('stm-root-scroll-typing-yield');
          document.documentElement.classList.add('stm-root-scroll-typing-yield');
          const yieldedOverflow = getComputedStyle(document.documentElement).overflowY;

          document.body.classList.remove('stm-lock-root-scroll', 'stm-root-scroll-typing-yield');
          document.documentElement.classList.remove('stm-lock-root-scroll', 'stm-root-scroll-typing-yield');
          fakeFixed.remove();
          mobileHostStyle.remove();

          return { beforeOverflow, lockedOverflow, lockedOverscroll, yieldedOverflow };
        })()`);

        assert.notEqual(res.beforeOverflow, 'hidden', '默认关闭时手机端不应锁死 html 纵向滚动');
        assert.equal(res.lockedOverflow, 'hidden', '开启 stm-lock-root-scroll 后 html 纵向溢出必须锁定为 hidden');
        assert.equal(res.lockedOverscroll, 'none', '开启 stm-lock-root-scroll 后 overscroll-behavior-y 必须为 none');
        assert.notEqual(res.yieldedOverflow, 'hidden', '浮层软键盘聚焦打字态 (.stm-root-scroll-typing-yield) 必须自动放行根滚动');
        return `locked=${res.lockedOverflow}/${res.lockedOverscroll}, yielded=${res.yieldedOverflow}`;
      },
    });

    await runScenario(cdp, {
      name: '手机端候场小游戏全屏免疫宿主 html { -webkit-transform: translateZ(0); height: 0 } 塌缩为 2px 细线',
      url: `${server.baseUrl}/?scenario=mobile-default`,
      width: 390,
      height: 844,
      verifyFn: async client => {
        const res = await client.evaluate(`(() => {
          const stRootTrap = document.createElement('style');
          stRootTrap.textContent = 'html { -webkit-transform: translateZ(0) !important; height: 0 !important; }';
          document.head.appendChild(stRootTrap);

          const gf = document.createElement('section');
          gf.id = 'stm-games-float';
          gf.className = 'stm-games-float is-fullscreen';
          gf.innerHTML = '<header class="stm-gf-head"><span>H</span></header><div class="stm-gf-body"><div class="stm-gf-custom-wrap"><iframe class="stm-gf-custom-frame"></iframe></div></div>';
          document.body.appendChild(gf);

          const rect = gf.getBoundingClientRect();
          const frameRect = gf.querySelector('.stm-gf-custom-frame').getBoundingClientRect();
          gf.remove();
          stRootTrap.remove();
          return {
            w: Math.round(rect.width),
            h: Math.round(rect.height),
            fw: Math.round(frameRect.width),
            fh: Math.round(frameRect.height),
          };
        })()`);

        assert.ok(res.w >= 380, `全屏宽度应铺满手机视口，实际 ${res.w}px`);
        assert.ok(res.h >= 820, `全屏高度不得塌缩为 2px 细线，实际 ${res.h}px`);
        assert.ok(res.fh >= 700, `全屏内嵌游戏 iframe 应撑满剩余高度，实际 ${res.fh}px`);
        return `float=${res.w}x${res.h}px, frame=${res.fw}x${res.fh}px`;
      },
    });

    assert.deepEqual(
      server.missingAssets,
      [],
      `发现缺失静态资源或坏导入路径: ${server.missingAssets.join(', ')}`,
    );

    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(2);
    console.log(`[PASS] 全部 9 项真 Chromium/Blink 冒烟质检通过 (${elapsed}s)`);
  } finally {
    if (cdp) {
      try {
        await cdp.send('Browser.close', {}, 600);
      } catch {
        // 死循环超时时 Browser.close 可能无响应，下面强制兜底清理进程树
      }
      cdp.close();
    }
    if (proc && proc.exitCode === null) {
      await new Promise(resolve => {
        const timer = setTimeout(resolve, 250);
        proc.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    if (proc && proc.exitCode === null) {
      if (process.platform === 'win32' && proc.pid) {
        try {
          execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
            stdio: 'ignore',
            windowsHide: true,
          });
        } catch {
          // ignore
        }
      } else {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }
    await server.close();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Windows 下进程刚退文件句柄短暂释放延迟，忽略临时目录残留即可
    }
  }
}

main().catch(err => {
  console.error('[FAIL] [browser-smoke] 真浏览器冒烟质检失败:', err?.stack || err);
  process.exit(1);
});
