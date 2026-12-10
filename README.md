# videos

「Codex 工作原理」和「大语言模型基础」系列视频的 HTML slides 仓库。

在线浏览：https://zhangchitc.com/videos/

结构参考 `~/claude_code`：每期视频一个目录，根目录 `index.html` 作为列表首页，`thumbs-tight/` 存放首页缩略图。

## 结构

- `NNN_topic/`：每期视频一个文件夹，存放该期 HTML slides。
- `assets/episodes.js`：全站唯一的期数清单（slug、标题、描述、标签、slides 路径、YouTube ID、发布时间、时长、英文文章、章节）。
- `tools/build.mjs`：从 `episodes.js` 生成下面这些静态页面，改完 `episodes.js` 跑一次 `node tools/build.mjs`。
  - `<slug>/index.html`：每期的视频页，网址是 `/videos/<slug>/`（比如 `/videos/rope/`，和博客文章 `/posts/rope/` 对应）。左边是 YouTube 播放器（按成片比例显示，控制栏在画面下方），右边是章节（随播放高亮，点击跳转），下面一行一期列出 4 个更多视频。`?t=秒数` 从指定时间开始播。页面带独立的 title、描述、canonical、分享卡片和 VideoObject 结构化数据（章节写成 Clip）。
  - `index.html` 里 `build:episodes` 标记之间的期数列表：最新一期放在顶部大卡，往期从新到旧。
  - `index.html` 里 `build:header` 标记之间的顶栏。标记以外的部分可以手改。
  - `sitemap.xml`。
- `assets/watch.css`、`assets/watch.js`：视频页的样式和播放器交互。
- `assets/site.css`、`assets/theme.js`：首页和视频页共用的配色和顶栏。顶栏照抄博客 zhangchitc.com 的样式和菜单，深浅色和博客共用同一个设置，在哪边切换，另一边也跟着变。
- `NNN_topic/transcript.md`：视频页的文字稿，用法见下面「生成文字稿」。
- `assets/nav.js`：slides 页右下角的跨期导航（全部视频 / 上一期 / 下一期 / 看视频 / Blog）。「看视频」从当前这一页对应的时间开始播。`?tab=N` 直接打开第 N 页。
- `assets/analytics.js`：访问统计，和博客共用 Cloudflare 和 Ahrefs Web Analytics，访问记在博客的同一份报表里，按 `/videos/` 路径筛选。只在线上加载，本地预览不计数。
- `tools/chapters.py`：从成片推算每个 tab 在视频里的起始时间。
- `thumbs-tight/NNN.jpg`：slides 截图。视频上线前首页用它做封面。

## 添加一期新 slides

1. 建立 `NNN_topic/` 目录，把 HTML slides 放进去。
2. 在 slides 页 `</body>` 前加一行 `<script src="../assets/nav.js"></script>`。
3. 生成缩略图到 `thumbs-tight/NNN.jpg`（截图 URL 加 `?rec`，避免导航条入镜）。
4. 在 `assets/episodes.js` 数组末尾追加一条，写好 `slug` 和 `description`。视频上线后补上 `youtube`、`published`、`duration`、`size`，有英文文章就补 `article`（slug 和博客保持一致）。
5. 视频上线后生成章节（见下）。
6. 跑 `node tools/build.mjs` 生成页面。
7. 如需发布，commit 并 push。

## 生成章节

视频画面就是 deck 的录屏，`tools/chapters.py` 逐秒抽帧，和每个 tab 的截图做特征匹配，再按 tab 顺序（即口播顺序）切分出每页的起始时间，误差约 ±1 秒。

```bash
# 1. 起本地服务，按 1440×1080 截下每个 tab（?tab=K 打开第 K 页，?rec 隐藏导航条）
python3 -m http.server 8765 --bind 127.0.0.1
playwright-cli open 'http://127.0.0.1:8765/NNN_topic/visual.html?rec'
playwright-cli resize 1440 1080
playwright-cli goto 'http://127.0.0.1:8765/NNN_topic/visual.html?tab=1&rec'
playwright-cli screenshot --filename .playwright-cli/tabsNNN/tab-1.png
# …每个 tab 重复一次

# 2. 推算章节（17 分钟的视频约 3 分钟）
uv run tools/chapters.py ~/content/NNN_topic/NNN_topic.mp4 .playwright-cli/tabsNNN NNN_topic/visual.html
```

把输出的 `chapters` 粘进 `assets/episodes.js` 对应那一期。几种需要人工看一眼的情况，输出里都会用注释标出来：

- 某一段逐帧匹配一致率低于 80%。
- 视频切到 deck 以外的画面（网页、终端、源码、trace）超过 15 秒，会单独输出一条 `title: '?'`，对照口播稿补标题。画面放大到很重复的图案（比如一大片色块网格）时也可能匹配不上、被误判成这种段落，并回所在那一页即可。
- 讲完后面的页又回到前面某一页（常见于结尾总结），会输出成离开 deck 的段落。

加 `--scores 文件路径` 可以把逐帧匹配分数缓存下来，之后调参数或重新分段不用再跑一遍匹配。没有 tab 的演示页（比如 070 的整页结构图）不适用这个方法，章节按口播段落从画面切换处手动定。

## 生成文字稿

视频页的「文字稿」来自 `<期目录>/transcript.md`，以视频里实际说的为准：

1. 在剪映里导出字幕：导出 → 勾选「字幕导出」，格式 SRT（可以不导视频）。
2. 和口播稿对齐出草稿：

   ```bash
   uv run tools/transcript.py ~/Downloads/NNN_topic.srt ~/content/NNN_topic/script.md /tmp/NNN-draft.md
   ```

   两边一致的地方用口播稿的写法和标点，同音字差异按口播稿，其余按字幕。同时生成 `/tmp/NNN-draft.md.review.txt`，列出每处「稿子写的 → 实际说的」。
3. 通读草稿再保存成 `NNN_topic/transcript.md`：给临场多说的话理顺标点，改错别字，统一符号写法。字幕偶尔会漏一句（对应时间有声音却没有字幕），对照口播稿补上。
4. 每段开头的 `[分:秒]` 决定它落在哪一章。跑 `node tools/build.mjs` 时，如果某章没有分到段落会给出提示。字幕的时间比画面推算的章节起点更准，差一两秒的可以把章节起点改成那一段的开始时间。

## 录屏

slides 页的导航条平时一直显示，浏览器全屏时隐藏，所以全屏录屏不会入镜。要彻底不显示，在 URL 后加 `?rec`。

## 当前内容

- `069_reconnect/visual.html`：Reconnecting 背后的传输层问题。[视频](https://www.youtube.com/watch?v=9amskkerIBc)
- `070_codex_trace/structure_diagram.html`：一句 hello 背后的 Responses API 请求结构。[视频](https://www.youtube.com/watch?v=JUS-VTR3gUs)
- `071_codex_cache/visual.html`：Codex 的前缀缓存如何节省token。[视频](https://www.youtube.com/watch?v=xYkb8XYlUtY)
- `072_codex_tokenizer/visual.html`：文字如何变成token。[视频](https://www.youtube.com/watch?v=WnlUVQb2XqY)
- `074_paged_attention/visual.html`：PagedAttention工作原理。[视频](https://www.youtube.com/watch?v=AzV3JdbwxKA) · 英文版：[How PagedAttention Works](https://zhangchitc.com/posts/paged-attention/)
- `075_memory_gpu/visual.html`：KV Cache 到底占多少显存？[视频](https://www.youtube.com/watch?v=6mWRyvnA3Ow) · 英文版：[How Much GPU Memory Does the KV Cache Really Take?](https://zhangchitc.com/posts/kv-cache-memory/)
- `078_flash_attention/visual.html`：FlashAttention为什么更快？[视频](https://www.youtube.com/watch?v=4uUwZns9QKk) · 英文版：[Why FlashAttention is So Fast](https://zhangchitc.com/posts/flash-attention/)
- `079_moe/visual.html`：MoE架构如何让模型参数越做越大。[视频](https://www.youtube.com/watch?v=gp1rs9a5T2w) · 英文版：[How Mixture of Experts Scales Model Parameters](https://zhangchitc.com/posts/mixture-of-experts/)
- `081_position_encode/visual.html`：Transformer为什么需要位置编码。[视频](https://www.youtube.com/watch?v=BdGpXBgnIHM) · 英文版：[Why Transformers Need Positional Encoding](https://zhangchitc.com/posts/positional-encoding/)
- `082_rope/visual.html`：RoPE 旋转位置编码好在哪里。[视频](https://www.youtube.com/watch?v=JY7hgYE0f-I) · 英文版：[How RoPE Improves on Sinusoidal Positional Encoding](https://zhangchitc.com/posts/rope/)
- `083_radix_attention/visual.html`：SGLang的核心机制 RadixAttention。[视频](https://www.youtube.com/watch?v=TkOd3O-Uals) · 英文版：[RadixAttention: How SGLang Reuses the KV Cache Across Requests](https://zhangchitc.com/posts/radix-attention/)
- `084_continuous_batching/visual.html`：Continuous Batching如何实现高并发推理。[视频](https://www.youtube.com/watch?v=-aPRPVhuJO4) · 英文版：[How Continuous Batching Enables High-Concurrency LLM Inference](https://zhangchitc.com/posts/continuous-batching/)
- `085_mla/visual.html`：DeepSeek MLA 工作原理。[视频](https://www.youtube.com/watch?v=qMoYelt_Izw) · 英文版：[How DeepSeek's Multi-Head Latent Attention Works](https://zhangchitc.com/posts/multi-head-latent-attention/)

## 作者

张司机在路上（Chi Zhang）。英文博客 [Chi's Blog](https://zhangchitc.com/) 写 LLM 和 coding agent 的底层原理。视频发在 [YouTube @zhangchitc](https://www.youtube.com/@zhangchitc)，小红书、抖音和 B 站搜「张司机在路上」。
