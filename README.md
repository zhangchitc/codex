# codex

「Codex 工作原理」和「大语言模型基础」系列视频的 HTML slides 仓库。

在线浏览：https://zhangchitc.github.io/codex/

结构参考 `~/claude_code`：每期视频一个目录，根目录 `index.html` 作为列表首页，`thumbs-tight/` 存放首页缩略图。

## 结构

- `NNN_topic/`：每期视频一个文件夹，存放该期 HTML slides。
- `index.html`：列表首页。
- `thumbs-tight/NNN.jpg`：首页缩略图，建议使用 slides 中信息量最高的一屏。

## 添加一期新 slides

1. 建立 `NNN_topic/` 目录，把 HTML slides 放进去。
2. 生成缩略图到 `thumbs-tight/NNN.jpg`。
3. 在 `index.html` 的 `.list` 里追加一个 `<a class="row">` 条目。
4. 如需发布，commit 并 push。

## 当前内容

- `069_reconnect/visual.html`：Reconnecting 背后的传输层问题。
- `070_codex_trace/structure_diagram.html`：一句 hello 背后的 Responses API 请求结构。
- `071_codex_cache/visual.html`：Codex 的前缀缓存如何节省token。
- `072_codex_tokenizer/visual.html`：文字如何变成token。
- `074_paged_attention/visual.html`：PagedAttention工作原理。英文版：[How PagedAttention Works](https://zhangchitc.github.io/posts/paged-attention/)
- `075_memory_gpu/visual.html`：KV Cache 到底占多少显存？英文版：[How Much GPU Memory Does the KV Cache Really Take?](https://zhangchitc.github.io/posts/kv-cache-memory/)
- `078_flash_attention/visual.html`：FlashAttention为什么更快？英文版：[Why FlashAttention is So Fast](https://zhangchitc.github.io/posts/flash-attention/)
- `079_moe/visual.html`：MoE架构如何让模型参数越做越大。英文版：[How Mixture of Experts Scales Model Parameters](https://zhangchitc.github.io/posts/mixture-of-experts/)
- `081_position_encode/visual.html`：Transformer为什么需要位置编码。英文版：[Why Transformers Need Positional Encoding](https://zhangchitc.github.io/posts/positional-encoding/)
- `082_rope/visual.html`：RoPE 旋转位置编码好在哪里。英文版：[How RoPE Improves on Sinusoidal Positional Encoding](https://zhangchitc.github.io/posts/rope/)
- `083_radix_attention/visual.html`：SGLang的核心机制 RadixAttention。英文版：[RadixAttention: How SGLang Reuses the KV Cache Across Requests](https://zhangchitc.github.io/posts/radix-attention/)
- `084_continuous_batching/visual.html`：Continuous Batching如何实现高并发推理。英文版：[How Continuous Batching Enables High-Concurrency LLM Inference](https://zhangchitc.github.io/posts/continuous-batching/)
- `085_mla/visual.html`：DeepSeek MLA 工作原理。英文版：[How DeepSeek's Multi-Head Latent Attention Works](https://zhangchitc.github.io/posts/multi-head-latent-attention/)

## 作者

张司机在路上（Chi Zhang）。英文博客 [Chi's Blog](https://zhangchitc.github.io/) 写 LLM 和 coding agent 的底层原理。视频发在 [YouTube @zhangchitc](https://www.youtube.com/@zhangchitc)，小红书和抖音搜「张司机在路上」。
