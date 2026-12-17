# SillyTavern 美化主题兼容与 AI 写美化防冲突指南

> 网页版（带一键复制发给 AI 按钮）：https://ayan-atelier.github.io/st-mate/theme-compat.html

本文档面向 **酒馆美化作者** 以及 **使用 AI 编写/二改酒馆美化主题的玩家**。遵守以下 7 条轻量边界，即可让同一份美化同时稳定兼容 **SillyTavern 原生、TauriTavern（TT 聊天 DOM 虚拟化）、SillyTavern 伴侣 (`st-mate`)** 与 **砚台 · 角色书架**。

---

## 直接发给 AI 的防冲突规范（可整段复制）

```text
你在编写或修改 SillyTavern 自定义美化 CSS / 主题 JSON 时，请严格遵守以下防冲突规范，以确保同时兼容原生酒馆、TauriTavern（TT 聊天 DOM 虚拟化）以及「SillyTavern 伴侣 (st-mate)」与「砚台 · 角色书架」：

1. 禁止对聊天楼层写死直接子代选择器 `#chat > .mes`：
   - TT 开启聊天虚拟化（ChatSurface）时会在 `#chat` 与 `.mes` 之间插入虚拟包裹层；请一律改用后代选择器 `#chat .mes`（排除欢迎/书架可用 `#chat .mes:not(.jd-bookshelf *)`）。

2. 严禁无作用域的全局裸标签 `!important` 样式：
   - 不要直接写 `button { ... !important }`、`input { ... !important }`、`select { ... !important }`、`* { ... !important }` 或 `[role="button"] { ... }`，也不要给全局 `input[type="checkbox"]` 叠加 `backdrop-filter` / `transform`（在安卓长列表里容易触发 GPU 渲染超限闪白并冲花插件开关）。
   - 请把样式限定在酒馆主舞台作用域内（如 `#chat`、`#form_sheld`、`#send_form`、`#top-bar`），或在需要放宽时显式排除伴侣与书架容器（`:not([class*="stm-"]):not([class*="jd-"])`）。

3. 顶栏与 `#sheld` 高度留白协作：
   - 不要对 `#top-bar` 写 `display: none !important`，也不要对 `#top-settings-holder` 写 `display: none !important` 或强行锁死 `height: 0`。
   - 不要把 `#sheld` 强行 `position: fixed !important; top: 0 !important;` 钉死在屏幕最顶边，避免顶栏和聊天首楼互相重叠。
   - 如使用 `#sheld::before` 绘制顶部装饰页头，优先采用正常文档流或预留顶部安全留白；如使用 `#top-bar::before / ::after` 绘制垂坠蕾丝或丝带，请保持合理装饰高度并设为 `pointer-events: none`，避免大面积透明热区拦截下方工作台按钮点击。

4. `z-index` 层级保持克制：
   - 聊天内容、楼层卡片与输入栏装饰请保持在 `z-index: 1 ~ 100` 以内；
   - 切勿给普通背景、气泡、输入框或翻页按钮写 `z-index: 9999` 以上（如 `999999` / `2147483647`），以免盖住伴侣和酒馆的弹窗、抽屉与浮层菜单。

5. 兼容首页书架、净空态与第三方首页美化：
   - 不要强行覆盖 `body.jd-bookshelf-home-active`、`#chat.jd-bookshelf-home`、`body.stm-home-cloak` 或 `body.stm-native-home` 的布局、边距与隐藏规则，避免把首页书架挤瘦或错位。

6. 翻页角标与输入框留白：
   - 如果把 `.swipe_left` / `.swipeRightBlock` 设为绝对定位贴在楼层右下角，尽量给楼层底部留出适当内边距，不要遮挡 `.mes_buttons` 或楼层底栏。
   - 如把 `#form_sheld` / `#send_form` 做成悬浮胶囊，不要写 `bottom: auto !important` 导致底栏漂到屏幕顶端。

7. 不篡改伴侣专属类名前缀：
   - 「SillyTavern 伴侣」所有界面元素均严格以 `.stm-` / `#stm-` 命名，请勿针对 `.stm-*` 或 `#stm-*` 编写破坏性覆盖样式。
```

---

## 要点简析

1. **`#chat .mes` 替代 `#chat > .mes`**：避免在 TauriTavern 虚拟容器（ChatSurface）下版心偏右、字号或气泡规则全部落空。
2. **避免全局裸选择器 `!important` 与全局毛玻璃复选框**：限定在 `#chat`、`#form_sheld`、`#top-bar` 作用域内，既不冲花插件控件，也避免安卓 Chrome 在长世界书/设置列表里触发 GPU 闪白。
3. **保留 `#top-bar` 与 `#top-settings-holder`**：伴侣平时不改动原版顶栏层级，并已内置对流式 `#sheld::before` 页头、垂坠蕾丝/丝带顶栏伪元素、侧边栏离屏按钮以及 Kindle / 拟物机身边框 `#sheld` 留白的自动测算与退让兼容；同时隐藏原版顶栏 `Aa` 时会自动卸载 DOM 占位，保住按 `:nth-child(9)` 给顶栏换图的主题不错位。
4. **控制 `z-index` 在 `1 ~ 100`**：防止普通背景、气泡、翻页箭头或输入栏盖住伴侣抽屉、原生预设编辑窗与确认弹窗。
5. **避让首页书架类名**：对 `#chat` 施加窄版心或固定高度时加上 `:not(.jd-bookshelf-home)`；当玩家关闭书架改用其他首页美化脚本时，伴侣会自动挂载 `body.stm-native-home` 100% 交还首页布局控制权。
6. **成套「美化 + 脚本 / 全局正则」联动 & 批量装前自检**：如果你的美化主题配套了《酒馆助手》全局脚本或酒馆原生全局正则，可以提示使用 **SillyTavern 伴侣** 的玩家在 **伴侣设置 → 配套组件 → 美化管理**（或顶栏 `Aa` → 主题管理）点击该主题右侧的链条图标绑定配套项，切主题或切卡即可自动成套启停；作者写完美化 JSON 后也可以一次多选丢进「美化管理 → 导入美化」跑一遍 0 Token 装前冲突体检自查。
7. **整壳接管型重脚本说明**：若第三方脚本隐藏原生顶栏并接管整页 `#sheld` / `#form_sheld` 布局，与伴侣属于同层外壳接管，建议提示用户二选一使用以获得最佳稳定性。
