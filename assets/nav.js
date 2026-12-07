// slides 页右下角的跨期导航：全部视频 / 上一期 / 下一期 / 看视频 / 英文文章。
// 每个 slides 页在 </body> 前引一行：<script src="../assets/nav.js"></script>
// 录屏不入镜：URL 带 ?rec 时不渲染；浏览器全屏时隐藏；鼠标 3 秒不动就淡出。
// ?tab=N 直接打开第 N 页（播放页的章节跳过来时用）。
(function () {
  const params = new URLSearchParams(location.search);
  const tabs = [...document.querySelectorAll('.tab')];
  const wanted = parseInt(params.get('tab'), 10);
  if (wanted > 0 && tabs[wanted - 1]) tabs[wanted - 1].click();
  if (params.has('rec')) return;
  const self = document.currentScript;
  if (!self) return;
  const root = new URL('../', self.src);

  const loader = document.createElement('script');
  loader.src = new URL('episodes.js', self.src).href;
  loader.onload = mount;
  document.head.appendChild(loader);

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  function mount() {
    const list = window.CODEX_EPISODES || [];
    const site = window.CODEX_SITE || {};
    const here = location.href.split(/[?#]/)[0];
    const i = list.findIndex(ep => new URL(ep.slides, root).href === here);
    const ep = list[i];
    const prev = i > 0 ? list[i - 1] : null;
    const next = i >= 0 ? list[i + 1] : null;
    countView(site.counter, ep);

    // file:// 下目录不会自动打开 index.html
    const home = new URL(location.protocol === 'file:' ? 'index.html' : '', root).href + (ep ? '#' + ep.slug : '');
    const step = (target, label, glyph) => target
      ? `<a class="step" href="${esc(new URL(target.slides, root).href)}" data-tip="${label} · ${esc(target.title)}" aria-label="${label}：${esc(target.title)}">${glyph}</a>`
      : `<span class="step off" aria-hidden="true">${glyph}</span>`;

    const host = document.createElement('div');
    host.id = 'codex-site-nav';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${CSS}</style>
      <nav class="bar" aria-label="视频导航">
        <a class="home" href="${esc(home)}">${GRID_ICON}全部视频</a>
        ${ep ? `<span class="sep"></span>${step(prev, '上一期', '‹')}${step(next, '下一期', '›')}` : ''}
        ${ep && ep.youtube ? `<span class="sep"></span><a class="watch" href="${esc(watchUrl(ep, root))}"${ep.chapters ? ' data-tip="从这一页开始看"' : ''}><span class="play">${PLAY_ICON}</span>看视频${ep.duration ? `<span class="dur">${esc(ep.duration)}</span>` : ''}</a>` : ''}
        ${ep && ep.article ? `<a class="en" href="${esc(ep.article)}" target="_blank" rel="noopener" data-tip="Blog Post">Blog</a>` : ''}
      </nav>`;
    document.body.appendChild(host);

    const bar = shadow.querySelector('.bar');
    const watch = shadow.querySelector('.watch');
    if (watch && ep.chapters) watch.addEventListener('click', () => { watch.href = watchUrl(ep, root, currentTab()); });
    let timer;
    const wake = () => {
      bar.classList.remove('idle');
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (bar.matches(':hover, :focus-within')) wake();
        else bar.classList.add('idle');
      }, 3000);
    };
    addEventListener('pointermove', wake, { passive: true });
    addEventListener('touchstart', wake, { passive: true });
    shadow.addEventListener('focusin', wake);
    wake();

    // 浏览器自身的全屏（⌃⌘F / F11）不触发 Fullscreen API，只能看页面内容区是否铺满整块屏幕；
    // 限定鼠标设备，免得手机上内容区等于屏幕宽度时误判
    const fillsScreen = () => matchMedia('(hover: hover) and (pointer: fine)').matches
      && Math.abs(innerWidth - screen.width) <= 1 && Math.abs(innerHeight - screen.height) <= 1;
    const syncFullscreen = () => bar.classList.toggle('fullscreen', !!document.fullscreenElement || fillsScreen());
    addEventListener('resize', syncFullscreen);
    document.addEventListener('fullscreenchange', syncFullscreen);
    syncFullscreen();
  }

  // 这一期视频页的地址；有章节时从当前这一页对应的时间开始播
  function watchUrl(ep, root, tab) {
    const chapter = tab && (ep.chapters || []).find(c => c.tab === tab);
    const page = `${ep.slug}/${location.protocol === 'file:' ? 'index.html' : ''}`;
    return new URL(`${page}${chapter ? `?t=${chapter.t}` : ''}`, root).href;
  }

  // deck 标记当前页的方式不统一：aria-selected 或 .active
  function currentTab() {
    const i = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true' || t.classList.contains('active'));
    return i >= 0 ? i + 1 : 0;
  }

  // 只统计线上访问；同一会话里刷新不重复计数
  function countView(counter, ep) {
    if (!counter || !ep || !/^https?:$/.test(location.protocol) || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
    const key = 'codex-viewed-' + ep.id;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch (e) {}
    fetch(`${counter.api}/hit/${counter.ns}/${ep.id}`, { keepalive: true }).catch(() => {});
  }

  const GRID_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1" y="1" width="6" height="6" rx="1.5"/><rect x="9" y="1" width="6" height="6" rx="1.5"/><rect x="1" y="9" width="6" height="6" rx="1.5"/><rect x="9" y="9" width="6" height="6" rx="1.5"/></svg>';
  const PLAY_ICON = '<svg width="9" height="10" viewBox="0 0 9 10" fill="#fff" aria-hidden="true"><path d="M0 0.8v8.4a.8.8 0 0 0 1.2.7l7.2-4.2a.8.8 0 0 0 0-1.4L1.2.1A.8.8 0 0 0 0 .8z"/></svg>';

  const CSS = `
    :host { all: initial; }
    .bar {
      position: fixed; right: 18px; bottom: 18px; z-index: 2147483647;
      display: flex; align-items: center; gap: 2px; padding: 5px;
      font: 600 13px/1 -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Helvetica Neue", Arial, sans-serif;
      color: #f4f3ef;
      background: rgba(24, 24, 23, .86);
      -webkit-backdrop-filter: saturate(160%) blur(12px);
      backdrop-filter: saturate(160%) blur(12px);
      border: 1px solid rgba(255, 255, 255, .12);
      border-radius: 999px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, .22), 0 1px 3px rgba(0, 0, 0, .18);
      transition: opacity .35s ease, transform .35s ease;
    }
    .bar.idle, .bar.fullscreen { opacity: 0; transform: translateY(8px); pointer-events: none; }
    a, .off {
      position: relative;
      display: inline-flex; align-items: center; gap: 7px;
      height: 32px; padding: 0 12px; border-radius: 999px;
      color: inherit; text-decoration: none; white-space: nowrap;
    }
    a:hover { background: rgba(255, 255, 255, .12); }
    a:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
    .step { width: 30px; padding: 0 0 2px; justify-content: center; font-size: 20px; font-weight: 500; }
    .off { opacity: .28; }
    .sep { width: 1px; height: 18px; margin: 0 5px; background: rgba(255, 255, 255, .16); }
    .watch { padding: 0 13px 0 5px; background: #fff; color: #141413; }
    .watch:hover { background: #fff; box-shadow: 0 0 0 3px rgba(255, 255, 255, .25); }
    .play { display: grid; place-items: center; width: 22px; height: 22px; padding-left: 1px; border-radius: 50%; background: #e62117; }
    .dur { color: #8f897e; font-weight: 500; font-variant-numeric: tabular-nums; }
    .en { padding: 0 10px; font-size: 12px; letter-spacing: .3px; }
    [data-tip]:hover::after {
      content: attr(data-tip);
      position: absolute; right: 0; bottom: calc(100% + 12px);
      padding: 8px 11px; border-radius: 8px;
      background: rgba(24, 24, 23, .94); color: #f4f3ef;
      font-size: 12px; font-weight: 500; line-height: 1.3; white-space: nowrap;
      box-shadow: 0 6px 18px rgba(0, 0, 0, .2);
      pointer-events: none;
    }
    @media print { .bar { display: none; } }
  `;
})();
