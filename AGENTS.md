# Repository Guidelines

这个仓库存放「Codex 工作原理」系列视频的 HTML slides。

## 结构

- `NNN_topic/`：每期视频一个目录，例如 `069_reconnect/`，存放该期 slides。
- `assets/episodes.js`：全站唯一的期数清单，包括每期的 slug、描述和章节时间点。
- `tools/build.mjs`：从 `episodes.js` 生成每期的视频页 `<slug>/index.html`、`index.html` 的期数列表和 `sitemap.xml`。
- `assets/watch.css`、`assets/watch.js`：视频页的样式和播放器交互。
- `assets/site.css`、`assets/theme.js`：首页和视频页共用的配色变量、顶栏和深浅色切换。
- `assets/nav.js`：slides 页的跨期导航，支持 `?tab=N` 打开指定页。
- `assets/analytics.js`：访问统计，和博客共用 Cloudflare、Ahrefs，token 照抄博客仓库的 `layouts/partials/extend_head.html`。首页和视频页直接引用，slides 页由 `nav.js` 加载。
- `tools/chapters.py`：从成片推算章节时间点，用法见 README「生成章节」。
- `NNN_topic/transcript.md`：视频页的文字稿，以剪映导出的字幕为准，`tools/transcript.py` 和口播稿对齐出草稿后人工通读，用法见 README「生成文字稿」。
- `thumbs-tight/NNN.jpg`：slides 截图，视频上线前做首页封面。

## 编辑约定

- HTML slides 优先保持单文件自包含；必要素材放在同一期目录下。唯一的共享依赖是 `assets/nav.js`。
- 可见文案使用清晰中文短句。
- 新增、重命名或删除期数时，同步更新 `assets/episodes.js`，然后跑 `node tools/build.mjs`。不要手改 `<slug>/index.html`、`sitemap.xml` 和 `index.html` 里 `build:header`、`build:episodes` 标记之间的内容，它们都是生成的。
- 顶栏的菜单（`tools/build.mjs` 的 `BLOG_MENU`）照抄博客仓库 `hugo.toml` 的 `[menu]`，两边一起改。
- 首页和视频页的颜色用 `assets/site.css` 里的变量，别写死色值，不然深色模式会漏。
- 新增期数必须追加到 `assets/episodes.js` 数组最末尾。首页会倒序显示，末尾那一期自动成为顶部的「最新一期」。
- 视频页的网址用英文 slug（`/videos/<slug>/`），不带期号；有英文文章时和博客的 slug（`/posts/<slug>/`）保持一致。
- 网站路径 `/videos/` 来自 GitHub 仓库名（GitHub Pages 项目站点），仓库改名会连带改掉所有网址。旧路径 `/codex/` 的跳转页放在博客仓库的 `static/codex/` 里。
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
