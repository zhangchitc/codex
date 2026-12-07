# Repository Guidelines

这个仓库存放「Codex 工作原理」系列视频的 HTML slides。

## 结构

- `NNN_topic/`：每期视频一个目录，例如 `069_reconnect/`。
- `index.html`：首页列表，从 `assets/episodes.js` 渲染。
- `watch.html?ep=NNN`：站内播放页，YouTube 播放器 + 章节同步。
- `assets/episodes.js`：全站唯一的期数清单，包括每期的章节时间点。
- `assets/nav.js`：slides 页的跨期导航，支持 `?tab=N` 打开指定页。
- `tools/chapters.py`：从成片推算章节时间点，用法见 README「生成章节」。
- `thumbs-tight/NNN.jpg`：slides 截图，视频上线前做首页封面。

## 编辑约定

- HTML slides 优先保持单文件自包含；必要素材放在同一期目录下。唯一的共享依赖是 `assets/nav.js`。
- 可见文案使用清晰中文短句。
- 新增、重命名或删除期数时，同步更新 `assets/episodes.js`，不要直接改 `index.html` 的列表。
- 新增期数必须追加到 `assets/episodes.js` 数组最末尾。首页会倒序显示，末尾那一期自动成为顶部的「最新一期」。
- 每个 slides 页在 `</body>` 前引用 `<script src="../assets/nav.js"></script>`。

## 视觉验证

修改 HTML slides 后，必须使用 Playwright CLI 预览和截图：

```bash
playwright-cli open 'file:///.../NNN_topic/visual.html?rec'
playwright-cli resize 1440 900
playwright-cli screenshot --filename thumbs-tight/NNN.jpg
```

截缩略图时 URL 带 `?rec`，导航条就不会入镜。

如果 `file://` 被当前环境阻止，可以临时启动只绑定 `127.0.0.1` 的本地静态服务，再继续使用 Playwright CLI。不要静默改用 Google Chrome headless 或其他截图方式。

## OpenAI 相关事实来源

涉及 OpenAI API、SDK、Codex 或其他 OpenAI 产品的问题时，优先使用官方 OpenAI 开发者文档作为事实来源，不要先依赖普通网页搜索。
