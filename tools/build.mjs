// 从 assets/episodes.js 生成静态页面，改完 episodes.js 跑一次：node tools/build.mjs
// - <slug>/index.html：每期的视频页，带独立的 title、描述、canonical、分享卡片和 VideoObject 结构化数据，
//   有 <期目录>/transcript.md 的还带文字稿
// - index.html 里 build:header 和 build:episodes 标记之间的顶栏、期数列表
// - sitemap.xml
// 页面内容都是静态 HTML，搜索引擎和分享卡片不用执行 JS 就能读到；播放器交互在 assets/watch.js。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/episodes.js'), 'utf8'), sandbox);
const site = sandbox.window.CODEX_SITE;
const list = sandbox.window.CODEX_EPISODES;

const GENERATED = '<!-- 由 tools/build.mjs 生成，别手改 -->';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const seconds = d => d.split(':').map(Number).reduce((a, b) => a * 60 + b, 0);
const pageUrl = ep => `${site.url}${ep.slug}/`;
const cover = ep => ep.youtube ? `https://i.ytimg.com/vi/${ep.youtube}/maxresdefault.jpg` : `${site.url}thumbs-tight/${ep.id}.jpg`;
const FAVICON = `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='16' fill='%23111'/%3E%3Cpath d='M12.5 9.8v12.4a1 1 0 0 0 1.5.9l10-6.2a1 1 0 0 0 0-1.8l-10-6.2a1 1 0 0 0-1.5.9z' fill='%23fff'/%3E%3C/svg%3E">`;
const PLAY_PATH = '<path d="M0 0.8v8.4a.8.8 0 0 0 1.2.7l7.2-4.2a.8.8 0 0 0 0-1.4L1.2.1A.8.8 0 0 0 0 .8z"/>';
const PLAY_SM = `<svg width="9" height="10" viewBox="0 0 9 10" fill="#fff" aria-hidden="true">${PLAY_PATH}</svg>`;
const BIG_PLAY = `<svg width="30" height="33" viewBox="0 0 9 10" fill="#fff" aria-hidden="true">${PLAY_PATH}</svg>`;

// 和博客 zhangchitc.com 一样的顶栏（PaperMod 的 header）。菜单照抄博客 hugo.toml 的 [menu]，两边一起改；
// 本站对应 Videos，null 表示指向本站首页
const BLOG_NAME = "Chi's Blog";
const BLOG_MENU = [['Posts', 'posts/'], ['Videos', null], ['Archive', 'archives/'], ['Tags', 'tags/'], ['Links', 'links/'], ['About', 'about/']];
const MOON = '<svg class="moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
const SUN = '<svg class="sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>';

// home：从当前页回到本站首页的相对路径
function siteHeader(home) {
  const items = BLOG_MENU.map(([name, p]) => p
    ? `<li><a href="${site.blog}${p}">${name}</a></li>`
    : `<li><a href="${home}"><span class="active">${name}</span></a></li>`).join('');
  return `
  <header class="header">
    <nav class="header-nav">
      <div class="logo">
        <a href="${site.blog}" accesskey="h">${esc(BLOG_NAME)}</a>
        <button id="theme-toggle" class="theme-toggle" accesskey="t" aria-label="切换深色 / 浅色">${MOON}${SUN}</button>
      </div>
      <ul class="menu">${items}</ul>
    </nav>
  </header>`;
}

// Google 视频结构化数据；章节写成 Clip，搜索结果里能出「关键时刻」
function videoJsonLd(ep) {
  const total = seconds(ep.duration);
  const chapters = ep.chapters || [];
  const data = {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: ep.title,
    description: ep.description,
    thumbnailUrl: [cover(ep)],
    uploadDate: ep.published,
    duration: `PT${Math.floor(total / 60)}M${total % 60}S`,
    embedUrl: `https://www.youtube.com/embed/${ep.youtube}`,
    url: pageUrl(ep),
    inLanguage: 'zh-CN',
  };
  if (chapters.length) {
    data.hasPart = chapters.map((c, k) => ({
      '@type': 'Clip',
      name: c.title,
      startOffset: c.t,
      endOffset: chapters[k + 1] ? chapters[k + 1].t : total,
      url: `${pageUrl(ep)}?t=${c.t}`,
    }));
  }
  return JSON.stringify(data, null, 2).replace(/</g, '\\u003c');
}

// 文字稿：每段以 [分:秒] 开头（tools/transcript.py 出草稿，人工通读后保存）
function transcript(ep) {
  const file = path.join(root, path.dirname(ep.slides), 'transcript.md');
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '').split(/\n\s*\n/)
    .map(p => p.trim()).filter(Boolean).map(p => {
      const m = p.match(/^\[(\d+):(\d{2})\]\s*([\s\S]*)$/);
      if (!m) throw new Error(`${file}：段落要以 [分:秒] 开头：${p.slice(0, 20)}`);
      return { t: +m[1] * 60 + +m[2], text: m[3].replace(/\s*\n\s*/g, '') };
    });
}

// 章节栏里的「文字稿」：按章节分组，章节名做小标题，每段前面的时间点了从那一段开始播。
// 每章包一层 section，标题只在本章范围内吸顶，长标题就不会被下一章的标题半盖住
function transcriptPanel(ep, chapters, paras, hidden) {
  const groups = chapters.length
    ? chapters.map((c, k) => ({ c, ps: paras.filter(p => p.t >= c.t && (!chapters[k + 1] || p.t < chapters[k + 1].t)) }))
    : [{ c: null, ps: paras }];
  groups.filter(g => g.c && !g.ps.length).forEach(g => console.warn(`${ep.id} 章节「${g.c.title}」没有分到文字稿段落，检查章节时间和段落时间`));
  return `
        <div class="rail-list rail-transcript" id="rail-transcript" role="tabpanel" aria-labelledby="tab-transcript"${hidden ? ' hidden' : ''}>${groups.filter(g => g.ps.length).map(g => `
          <section>${g.c ? `
            <h3 class="t-chapter">${esc(g.c.title)}</h3>` : ''}${g.ps.map(p => `
            <p class="t-para" data-t="${p.t}"><button class="time t-seek" aria-label="从 ${mmss(p.t)} 开始播放">${mmss(p.t)}</button><span>${esc(p.text)}</span></p>`).join('')}
          </section>`).join('')}
          <p class="t-note">根据视频字幕整理</p>
        </div>`;
}

function episodePage(ep, i) {
  const prev = list[i - 1], next = list[i + 1];
  const chapters = ep.chapters || [];
  const slides = `../${ep.slides}`;
  const slidesStart = slides + (chapters[0] && chapters[0].tab ? `?tab=${chapters[0].tab}` : '');
  // 更多视频：下一期、上一期在前，再按从新到旧补满 4 个
  const others = [next, prev, ...list.slice().reverse()]
    .filter((e, k, all) => e && e !== ep && all.indexOf(e) === k)
    .slice(0, 4);
  const more = others.map(e => `
          <article class="ep">
            <a class="cover" href="../${e.slug}/" aria-label="观看视频：${esc(e.title)}">
              <img src="${esc(cover(e))}" alt="" loading="lazy">
              ${e.youtube && e.duration ? `<span class="dur">${esc(e.duration)}</span>` : ''}
            </a>
            <div>
              ${e === next ? '<div class="meta">下一期</div>' : e === prev ? '<div class="meta">上一期</div>' : ''}
              <h3 class="title"><a href="../${e.slug}/">${esc(e.title)}</a></h3>
              <div class="tags">${esc(e.tags)}</div>
            </div>
          </article>`).join('');
  // 右栏：有章节、有文字稿就各占一个标签，只有一样就直接显示
  const paras = transcript(ep);
  const tabs = paras.length && chapters.length;
  const rail = chapters.length || paras.length ? `
      <div class="rail-wrap"><div class="rail">${tabs ? `
        <div class="rail-head rail-tabs" role="tablist">
          <button class="rail-tab" role="tab" id="tab-chapters" aria-controls="rail-chapters" aria-selected="true">章节</button>
          <button class="rail-tab" role="tab" id="tab-transcript" aria-controls="rail-transcript" aria-selected="false">文字稿</button>
        </div>` : `
        <h2 class="rail-head">${chapters.length ? '章节' : '文字稿'}</h2>`}${chapters.length ? `
        <div class="rail-list" id="rail-chapters"${tabs ? ' role="tabpanel" aria-labelledby="tab-chapters"' : ''}>${chapters.map(c => `
          <button class="chapter">
            <span class="time">${mmss(c.t)}</span>
            <span class="name">${esc(c.title)}</span>
            <span class="bar"><i></i></span>
          </button>`).join('')}
        </div>` : ''}${paras.length ? transcriptPanel(ep, chapters, paras, tabs) : ''}
      </div></div>` : '';
  const screen = ep.youtube ? `
            <div id="player"></div>
            <button class="poster" aria-label="播放视频">
              <img src="${esc(cover(ep))}" alt="${esc(ep.title)}">
              <span class="big-play">${BIG_PLAY}</span>
            </button>` : `
            <div class="poster pending">
              <img src="../thumbs-tight/${esc(ep.id)}.jpg" alt="">
              <div class="pending-label">视频制作中<a class="btn" href="${esc(slides)}">先看交互 Slides</a></div>
            </div>`;
  const controls = ep.youtube ? `
          <div class="controls">
            <button class="ctl" id="c-play" aria-label="播放"></button>
            <span class="clock"><span id="c-now">0:00</span><span class="total"> / ${esc(ep.duration)}</span></span>
            <div class="seek" id="c-seek" role="slider" aria-label="播放进度" tabindex="-1">
              <div class="track"><div class="fill"></div></div>
              <span class="knob"></span>
              <span class="tip"></span>
            </div>
            <button class="ctl" id="c-rate" aria-label="播放速度">1×</button>
            <button class="ctl" id="c-mute" aria-label="静音"></button>
            <button class="ctl" id="c-full" aria-label="全屏"></button>
          </div>` : '';
  const ar = ep.size ? +(ep.size[0] / ep.size[1]).toFixed(4) : 1.7778;

  return `<!DOCTYPE html>
${GENERATED}
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(ep.title)} | ${esc(BLOG_NAME)}</title>
<meta name="description" content="${esc(ep.description)}">
<link rel="canonical" href="${pageUrl(ep)}">
<meta property="og:type" content="video.other">
<meta property="og:site_name" content="${esc(BLOG_NAME)}">
<meta property="og:title" content="${esc(ep.title)}">
<meta property="og:description" content="${esc(ep.description)}">
<meta property="og:url" content="${pageUrl(ep)}">
<meta property="og:image" content="${esc(cover(ep))}">
<meta name="twitter:card" content="summary_large_image">
${FAVICON}
<link rel="stylesheet" href="../assets/site.css">
<link rel="stylesheet" href="../assets/watch.css">
<script src="../assets/theme.js"></script>
<script src="../assets/analytics.js" async></script>
${ep.youtube ? `<script type="application/ld+json">\n${videoJsonLd(ep)}\n</script>\n` : ''}</head>
<body data-ep="${esc(ep.id)}">${siteHeader('../')}
  <main class="page">
  <div class="container${rail ? '' : ' solo'}" style="--ar: ${ar}">
    <div class="stage">
      <div class="player-area">
        <div class="player">
          <div class="screen">${screen}
          </div>${controls}
        </div>
      </div>${rail}
      <div class="info">
        <div>
          <h1>${esc(ep.title)}</h1>
          <div class="tags">${esc(ep.tags)}</div>
        </div>
        <div class="actions">
          ${ep.youtube ? `<a class="btn primary yt" id="yt-btn" href="https://www.youtube.com/watch?v=${esc(ep.youtube)}" target="_blank" rel="noopener"><span class="yt-dot">${PLAY_SM}</span>在 YouTube 打开 ↗</a>` : ''}
          <a class="btn" id="slides-btn" href="${esc(slidesStart)}">交互 Slides<small id="slides-tab"></small></a>
          ${ep.article ? `<a class="btn" href="${esc(ep.article)}">Blog Post</a>` : ''}
        </div>
      </div>
      <section class="more">
        <div class="more-head"><h2>更多视频</h2><a href="../">全部 ${list.length} 期 →</a></div>
        <div class="list">${more}
        </div>
      </section>
    </div>
  </div>
  </main>
<script src="../assets/episodes.js"></script>
<script src="../assets/watch.js"></script>
</body>
</html>
`;
}

// 首页：最新一期放顶部大卡（带看视频 / Slides / Blog 按钮），往期从新到旧，点封面或标题进视频页
function indexCard(ep, featured) {
  const local = `thumbs-tight/${ep.id}.jpg`;
  const img = ep.youtube ? `https://i.ytimg.com/vi/${ep.youtube}/maxresdefault.jpg` : local;
  const coverLink = `
        <a class="cover" href="${ep.slug}/" aria-label="观看视频：${esc(ep.title)}">
          <img src="${esc(img)}" alt=""${featured ? '' : ' loading="lazy"'} onerror="this.onerror=null;this.src='${esc(local)}'">
          ${ep.youtube ? (ep.duration ? `<span class="dur">${esc(ep.duration)}</span>` : '') : '<span class="badge">视频制作中</span>'}
        </a>`;
  const text = `
          <h3 class="title"><a href="${ep.slug}/">${esc(ep.title)}</a></h3>
          <div class="tags">${esc(ep.tags)}</div>`;
  const actions = `
          <div class="actions">
            ${ep.youtube ? `<a class="btn primary" href="${ep.slug}/"><span class="yt-dot">${PLAY_SM}</span>看视频</a>` : ''}
            <a class="btn" href="${esc(ep.slides)}">交互 Slides</a>
            ${ep.article ? `<a class="btn" href="${esc(ep.article)}">Blog Post</a>` : ''}
          </div>`;
  return featured
    ? `
      <article class="ep" id="${ep.slug}">${coverLink}
        <div class="info"><div>${text}
        </div>${actions}
        </div>
      </article>`
    : `
      <article class="ep" id="${ep.slug}">${coverLink}
        <div>${text}
        </div>
      </article>`;
}

function indexList() {
  const latest = list[list.length - 1];
  const past = list.slice(0, -1).reverse();
  return `
    <section class="featured" id="featured">
      <h2 class="section-label">最新一期</h2>${indexCard(latest, true)}
    </section>
    <section id="archive">
      <h2 class="section-label">往期<small>${past.length} 期</small></h2>
      <div class="list">${past.map(ep => indexCard(ep, false)).join('')}
      </div>
    </section>`;
}

function sitemap() {
  const urls = [site.url, ...list.map(pageUrl)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${u}</loc></url>`).join('\n')}
</urlset>
`;
}

// 1. 每期的视频页；slug 改名后留下的旧目录（带生成标记的）顺手删掉
const slugs = new Set(list.map(ep => ep.slug));
for (const dir of fs.readdirSync(root)) {
  const file = path.join(root, dir, 'index.html');
  if (!slugs.has(dir) && fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes(GENERATED)) {
    fs.rmSync(path.join(root, dir), { recursive: true });
    console.log(`removed ${dir}/`);
  }
}
list.forEach((ep, i) => {
  if (!ep.slug) throw new Error(`${ep.id} 缺 slug`);
  fs.mkdirSync(path.join(root, ep.slug), { recursive: true });
  fs.writeFileSync(path.join(root, ep.slug, 'index.html'), episodePage(ep, i));
});

// 2. 首页的顶栏和期数列表
function fill(html, name, content) {
  const marked = new RegExp(`(<!-- build:${name}[^>]*-->)[\\s\\S]*?(\\n\\s*<!-- \\/build:${name} -->)`);
  if (!marked.test(html)) throw new Error(`index.html 里找不到 build:${name} 标记`);
  return html.replace(marked, (_, a, b) => a + content + b);
}
const indexPath = path.join(root, 'index.html');
let index = fs.readFileSync(indexPath, 'utf8');
index = fill(index, 'header', siteHeader('./'));
index = fill(index, 'episodes', indexList());
fs.writeFileSync(indexPath, index);

// 3. sitemap
fs.writeFileSync(path.join(root, 'sitemap.xml'), sitemap());

console.log(`built ${list.length} episode pages, index.html, sitemap.xml`);
