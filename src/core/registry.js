/**
 * ST伴侣 (st-mate) · 模块控制注册表与独立子插件无损协同桥
 * 统一对接 Symbol.for('yantai.control.registry.v1')，自动发现已安装的独立砚台插件，
 * 杜绝双份 DOM 挂载、重复事件监听与顶栏控制权打架。
 */

import { retireRedundantLegacyPlugins } from './suite-guard.js?v=1.0.8';

export const CONTROL_REGISTRY_KEY = Symbol.for('yantai.control.registry.v1');
export const STM_RUNTIME_KEY = Symbol.for('yantai.st_mate.runtime.v1');

export const MODULE_DESCRIPTORS = Object.freeze([
  {
    key: 'turbo',
    registryId: 'st-mate:turbo',
    settingsNamespace: 'st_mate',
    builtin: true,
    label: '流畅渲染引擎（隐形加速）',
    icon: 'zap',
    summary: '默认静默开启：后台压缩缓存高清角色底图、自动休眠屏幕外长对话历史楼层，并在手机端卸除高耗电毛玻璃与弹键盘抖动。',
  },
  {
    key: 'reader',
    registryId: 'st-mate:reader',
    settingsNamespace: 'st_mate',
    builtin: true,
    label: '页面排版与背景',
    icon: 'typography',
    summary: '点顶栏 Aa 展开与酒馆等宽的页面调整抽屉：支持字号、边距、首行顶格/缩进、行距，角色图/自定义裁切底图，以及字体、隐去头像与防误触右滑重Roll开关。',
  },
  {
    key: 'bookshelf',
    registryId: 'yantai-bookshelf',
    settingsNamespace: 'jingdu_bookshelf',
    label: '角色书架首页',
    icon: 'shelf',
    summary: '首页展示 3:4 竖版角色卡画册、分类文件夹与多存档管理；关闭后恢复酒馆原版欢迎页。',
  },
  {
    key: 'presets',
    registryId: 'yantai-presets',
    settingsNamespace: 'st_mate_presets',
    label: '预设馆系统',
    icon: 'sliders',
    summary: '点顶栏预设胶囊展开预设馆：支持全局默认预设、角色专属绑定自动秒切、预设仓库收纳，以及参数与提示词条目开关编辑（关闭后回退酒馆原生预设面板）。',
  },
  {
    key: 'persona',
    registryId: 'yantai-persona-studio',
    settingsNamespace: 'yantai-persona-studio',
    label: '人设馆系统',
    icon: 'user',
    summary: '高清人设图库、多档绑定与 AI 人设搭档；关闭后点顶栏人设键直接打开酒馆原生人设面板。',
  },
  {
    key: 'charWorld',
    registryId: 'yantai-char-world',
    settingsNamespace: 'st_mate_char_world',
    label: '角色与世界书页',
    icon: 'book',
    summary: '点顶栏左侧角色头像与名称展开一体页：支持角色名录速进、导出 PNG/JSON 角色卡、开局第1楼一键换开场白、专属预设与世界书绑定，以及防假生效的蓝绿灯世界书管理（关闭后回退原生角色/世界书面板）。',
  },
  {
    key: 'echoes',
    registryId: 'yantai-echoes',
    settingsNamespace: 'yantai_echoes',
    label: '重Roll回看加强',
    icon: 'branch',
    summary: '默认关闭保持楼层极简；开启后可在楼层底部回看历史重Roll、加星收藏或分叉新支线。',
  },
  {
    key: 'memory',
    registryId: 'yantai-memory',
    settingsNamespace: 'yantai_memory_v2',
    label: '记忆增强系统',
    icon: 'memory',
    summary: '平时无感、默认关闭且零拦截；开启后每 3 轮自动总结剧情生成独立世界书，长对话不忘细节且随时可查。',
  },
  {
    key: 'contextLens',
    registryId: 'st-context-lens',
    settingsNamespace: 'st_context_lens',
    label: 'Token 查看器',
    icon: 'search',
    summary: '0 费用发前预检当前上下文构成、前缀缓存健康度与大块头一键精简；平时零存在感、零聊天屏占用。',
  },
  {
    key: 'ghostpen',
    registryId: 'yantai-ghostpen',
    settingsNamespace: 'yantai_ghostpen',
    label: '砚台 · 替笔',
    icon: 'edit',
    summary: '按你的历史输入语感与上下文一键拟写下一段 RP 回复，支持浮窗选稿与伴侣副 API 通道。',
  },
]);

export function ensureControlRegistry(root = globalThis) {
  const existing = root[CONTROL_REGISTRY_KEY];
  if (existing && typeof existing === 'object' && existing.modules instanceof Map) {
    return existing;
  }
  const registry = {
    version: 1,
    modules: existing?.modules instanceof Map ? existing.modules : new Map(),
  };
  root[CONTROL_REGISTRY_KEY] = registry;
  return registry;
}

const MANAGED_SUBMODULE_KEYS = Object.freeze(['bookshelf', 'persona', 'echoes', 'memory', 'contextLens']);
const REGISTRY_ID_TO_MODULE_KEY = Object.freeze({
  'yantai-bookshelf': 'bookshelf',
  'yantai-persona-studio': 'persona',
  'yantai-echoes': 'echoes',
  'yantai-memory': 'memory',
  'st-context-lens': 'contextLens',
  'yantai-ghostpen': 'ghostpen',
});

export function createModuleBridge({ root = globalThis, getContext, store }) {
  const registry = ensureControlRegistry(root);
  const syncedHandles = new WeakSet();
  const syncingKeys = new Set();

  function getRegisteredHandle(registryIdOrKey) {
    const direct = registry.modules.get(registryIdOrKey);
    if (direct) return direct;
    const desc = MODULE_DESCRIPTORS.find(item => item.key === registryIdOrKey);
    return desc ? registry.modules.get(desc.registryId) || null : null;
  }

  /**
   * 同步子模块开关状态：
   * 1. 若子插件已注册标准 controlModule.setEnabled(bool)，优先调用官方接口实时卸载/挂载；
   * 2. 若是尚未注册 controlModule 的旧版独立《重Roll助手》，同步写入其 extensionSettings.yantai_echoes.enabled
   *    并即时清理/刷新页面上的 .yte-bar 节点。
   */
  async function syncModuleEnabled(moduleKey, enabled) {
    const desc = MODULE_DESCRIPTORS.find(item => item.key === moduleKey);
    if (!desc) return false;

    const targetState = Boolean(enabled);
    const handle = getRegisteredHandle(desc.registryId);
    if (handle && typeof handle.setEnabled === 'function') {
      syncedHandles.add(handle);
      let alreadyAligned = false;
      if (typeof handle.inspect === 'function') {
        try {
          alreadyAligned = handle.inspect()?.enabled === targetState;
        } catch {
          alreadyAligned = false;
        }
      }
      if (!alreadyAligned) {
        syncingKeys.add(moduleKey);
        try {
          await handle.setEnabled(targetState);
        } finally {
          syncingKeys.delete(moduleKey);
        }
      }
      return true;
    }

    const ctx = getContext?.();
    const extSettings = ctx?.extensionSettings;
    if (moduleKey === 'bookshelf' && extSettings && typeof extSettings === 'object') {
      if (!extSettings.jingdu_bookshelf || typeof extSettings.jingdu_bookshelf !== 'object') {
        extSettings.jingdu_bookshelf = {};
      }
      if (extSettings.jingdu_bookshelf.enabled !== targetState) {
        extSettings.jingdu_bookshelf.enabled = targetState;
        ctx.saveSettingsDebounced?.();
      }
      return true;
    }
    if (moduleKey === 'persona' && extSettings && typeof extSettings === 'object') {
      if (!extSettings['yantai-persona-studio'] || typeof extSettings['yantai-persona-studio'] !== 'object') {
        extSettings['yantai-persona-studio'] = {};
      }
      if (extSettings['yantai-persona-studio'].enabled !== targetState) {
        extSettings['yantai-persona-studio'].enabled = targetState;
        ctx.saveSettingsDebounced?.();
      }
      return true;
    }
    if (moduleKey === 'memory' && extSettings && typeof extSettings === 'object') {
      if (!extSettings.yantai || typeof extSettings.yantai !== 'object') {
        extSettings.yantai = {};
      }
      if (extSettings.yantai.controlEnabled !== targetState) {
        extSettings.yantai.controlEnabled = targetState;
        ctx.saveSettingsDebounced?.();
      }
      return true;
    }
    if (moduleKey === 'echoes' && extSettings && typeof extSettings === 'object') {
      if (!extSettings.yantai_echoes || typeof extSettings.yantai_echoes !== 'object') {
        extSettings.yantai_echoes = {};
      }
      extSettings.yantai_echoes.enabled = targetState;
      ctx.saveSettingsDebounced?.();

      const doc = root?.document;
      if (doc) {
        const check = doc.getElementById('yte-setting-enabled');
        if (check && check.checked !== targetState) {
          check.checked = targetState;
          check.dispatchEvent(new root.Event('change', { bubbles: true }));
        } else if (!targetState) {
          doc.querySelectorAll('.yte-bar, .yte-panel').forEach(node => node.remove());
        }
      }
      return true;
    }
    if (moduleKey === 'contextLens' && extSettings && typeof extSettings === 'object') {
      if (!extSettings.st_context_lens || typeof extSettings.st_context_lens !== 'object') {
        extSettings.st_context_lens = {};
      }
      if (extSettings.st_context_lens.enabled !== targetState) {
        extSettings.st_context_lens.enabled = targetState;
        ctx.saveSettingsDebounced?.();
      }
      const doc = root?.document;
      if (doc && !targetState) {
        doc.getElementById('scl-wand-entry')?.remove?.();
      }
      return true;
    }
    if (moduleKey === 'ghostpen' && extSettings && typeof extSettings === 'object') {
      if (!extSettings.yantai_ghostpen || typeof extSettings.yantai_ghostpen !== 'object') {
        extSettings.yantai_ghostpen = {};
      }
      extSettings.yantai_ghostpen.enabled = targetState;
      ctx.saveSettingsDebounced?.();

      const doc = root?.document;
      if (doc) {
        const check = doc.getElementById('yt-gp-ext-enabled');
        if (check) {
          if (check.checked !== targetState) {
            check.checked = targetState;
          }
          const EvtCtor = root?.Event || globalThis.Event;
          if (typeof EvtCtor === 'function') {
            check.dispatchEvent(new EvtCtor('change', { bubbles: true }));
          } else {
            check.dispatchEvent?.({ type: 'change', bubbles: true });
          }
        } else if (!targetState) {
          root?.__yantaiGhostpen?.close?.();
          doc.getElementById('yt-gp-trigger')?.remove?.();
        }
      }
      return true;
    }

    return false;
  }

  /**
   * 当 ST伴侣开启顶栏接管时，若检测到旧版独立《砚台 · 界面整理》仍在运行，
   * 自动将其无损停用并清理其 display:contents / hiddenTop 与三横菜单包裹，杜绝双跑与 iOS TT 闪退。
   */
  function yieldLegacyInterfaceTopbar() {
    if (!store.get().shellEnabled) return false;
    const res = retireRedundantLegacyPlugins({ root, getContext });
    return Boolean(res.retiredInterface);
  }

  function inspectAll() {
    const current = store.get();
    return MODULE_DESCRIPTORS.map(desc => {
      const handle = getRegisteredHandle(desc.registryId);
      let externalReport = null;
      if (handle && typeof handle.inspect === 'function') {
        try {
          externalReport = handle.inspect();
        } catch {
          externalReport = null;
        }
      }
      return {
        ...desc,
        enabled: Boolean(current.modules?.[desc.key]),
        standaloneConnected: Boolean(handle),
        version: handle?.version || null,
        health: externalReport?.health || (handle ? 'ok' : 'standby'),
      };
    });
  }

  /**
   * 一键全量挂起回纯原生酒馆：
   * 不擦除 store.get().modules 里保存的玩家个人偏好，只将所有受控子插件临时卸载回原生状态；
   * 等玩家点「回到 ST伴侣」时，applyAllFromStore() 会按原样瞬间恢复！
   */
  async function suspendAllForNative() {
    for (const key of ['bookshelf', 'persona', 'echoes', 'memory', 'contextLens']) {
      await syncModuleEnabled(key, false);
    }
  }

  async function applyAllFromStore() {
    const current = store.get();
    // 伴侣处于原生挂起态时彻底礼让，绝不在刷新页面后强行按灭用户在扩展面板手动单独开启的书架/人设/记忆等插件
    if (!current.shellEnabled) {
      return;
    }
    yieldLegacyInterfaceTopbar();
    for (const key of MANAGED_SUBMODULE_KEYS) {
      await syncModuleEnabled(key, current.modules[key]);
    }
  }

  /**
   * 处理子插件派发的 yantai:control:updated 事件：
   * 1. 子插件首次注册挂载（未在 syncedHandles 中登记）时，按伴侣配置强制对齐开关（尊重默认关闭项）；
   * 2. 已完成首轮对齐的子插件在伴侣非主动同步期间自身开关发生变化（或事件携带 source: 'user'），
   *    代表用户在子插件原面板或酒馆扩展页手动点了开启/关闭（例如叙事记忆的「立即开启叙事记忆」），
   *    此时双向采纳用户操作同步写入伴侣 store，绝不再把刚打开的面板强行弹回关闭。
   */
  function handleControlUpdatedEvent(evt) {
    const current = store.get();
    const adopted = [];
    const enforced = [];
    if (!current.shellEnabled) {
      return { adopted, enforced };
    }

    const detail = evt?.detail;
    if (detail && typeof detail === 'object' && detail.source === 'user' && typeof detail.enabled === 'boolean') {
      const explicitKey =
        (typeof detail.moduleKey === 'string' && detail.moduleKey) ||
        REGISTRY_ID_TO_MODULE_KEY[detail.id] ||
        '';
      if (explicitKey && MANAGED_SUBMODULE_KEYS.includes(explicitKey)) {
        const desc = MODULE_DESCRIPTORS.find(item => item.key === explicitKey);
        const handle = desc ? getRegisteredHandle(desc.registryId) : null;
        if (handle) syncedHandles.add(handle);
        if (Boolean(current.modules?.[explicitKey]) !== detail.enabled) {
          store.update({ modules: { [explicitKey]: detail.enabled } });
          adopted.push(explicitKey);
        }
        return { adopted, enforced };
      }
    }

    for (const key of MANAGED_SUBMODULE_KEYS) {
      if (syncingKeys.has(key)) continue;
      const desc = MODULE_DESCRIPTORS.find(item => item.key === key);
      const handle = desc ? getRegisteredHandle(desc.registryId) : null;
      if (!handle || typeof handle.inspect !== 'function' || typeof handle.setEnabled !== 'function') {
        continue;
      }
      let actualEnabled;
      try {
        actualEnabled = Boolean(handle.inspect()?.enabled);
      } catch {
        continue;
      }
      const desired = Boolean(store.get().modules?.[key]);
      if (!syncedHandles.has(handle)) {
        syncedHandles.add(handle);
        if (actualEnabled !== desired) {
          enforced.push(key);
          void syncModuleEnabled(key, desired);
        }
      } else if (actualEnabled !== desired) {
        store.update({ modules: { [key]: actualEnabled } });
        adopted.push(key);
      }
    }

    return { adopted, enforced };
  }

  return {
    registry,
    getRegisteredHandle,
    syncModuleEnabled,
    suspendAllForNative,
    yieldLegacyInterfaceTopbar,
    inspectAll,
    applyAllFromStore,
    handleControlUpdatedEvent,
  };
}
