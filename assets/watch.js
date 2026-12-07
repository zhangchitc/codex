// 每期视频页的交互：YouTube 播放器、下方控制栏、章节随播放高亮。
// 页面结构是 tools/build.mjs 生成的静态 HTML；这里只接管行为。?t=秒数 从指定时间开始播。
(function () {
  const ep = (window.CODEX_EPISODES || []).find(e => e.id === document.body.dataset.ep);
  if (!ep || !ep.youtube) return;

  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const chapters = ep.chapters || [];
  const slidesAt = c => `../${ep.slides}${c && c.tab ? `?tab=${c.tab}` : ''}`;
  const startAt = Math.max(0, parseInt(new URLSearchParams(location.search).get('t'), 10) || 0);

  const icon = d => `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    play: icon('<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/>'),
    pause: icon('<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'),
    volume: icon('<path d="M4 9.5v5a1 1 0 0 0 1 1h3l4.4 3.6a.6.6 0 0 0 1-.46V5.36a.6.6 0 0 0-1-.46L8 8.5H5a1 1 0 0 0-1 1z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
    muted: icon('<path d="M4 9.5v5a1 1 0 0 0 1 1h3l4.4 3.6a.6.6 0 0 0 1-.46V5.36a.6.6 0 0 0-1-.46L8 8.5H5a1 1 0 0 0-1 1z"/><path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
    full: icon('<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
    exit: icon('<path d="M9 4v4a1 1 0 0 1-1 1H4M20 9h-4a1 1 0 0 1-1-1V4M15 20v-4a1 1 0 0 1 1-1h4M4 15h4a1 1 0 0 1 1 1v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  };
  $('c-play').innerHTML = ICONS.play;
  $('c-mute').innerHTML = ICONS.volume;
  $('c-full').innerHTML = ICONS.full;

  if (location.protocol === 'file:') {
    const hint = document.createElement('p');
    hint.className = 'local-hint';
    hint.textContent = '本地用 file:// 打开时 YouTube 播放器加载不了（嵌入需要 Referer），请起一个本地服务预览。';
    document.querySelector('.player-area').appendChild(hint);
  }

  const shell = document.querySelector('.player');
  const poster = document.querySelector('.poster');
  const items = [...document.querySelectorAll('.chapter')];
  const listEl = $('rail-chapters');
  const seek = $('c-seek'), fill = seek.querySelector('.fill'), knob = seek.querySelector('.knob'), tip = seek.querySelector('.tip');
  const [mm, ss] = (ep.duration || '0:00').split(':').map(Number);
  let duration = mm * 60 + ss;
  let player = null, ready = false, wanted = null, timer = null, current = -1, dragging = false;

  // 进度条上的章节分隔
  chapters.slice(1).forEach(c => {
    const t = document.createElement('i');
    t.className = 'tick';
    t.dataset.t = c.t;
    seek.querySelector('.track').appendChild(t);
  });
  const layoutTicks = () => seek.querySelectorAll('.tick').forEach(t => { t.style.left = `${t.dataset.t / duration * 100}%`; });
  layoutTicks();

  // 当前章节：最后一个起点不晚于播放时间的章节；顺带更新「交互 Slides」指向的那一页
  function syncChapters(t) {
    if (!chapters.length) return;
    let k = 0;
    while (k + 1 < chapters.length && chapters[k + 1].t <= t) k++;
    const end = chapters[k + 1] ? chapters[k + 1].t : duration;
    items[k].style.setProperty('--p', `${Math.min(100, Math.max(0, (t - chapters[k].t) / (end - chapters[k].t) * 100))}%`);
    if (k === current) return;
    if (items[current]) items[current].classList.remove('active');
    items[k].classList.add('active');
    current = k;
    const top = items[k].offsetTop - listEl.offsetTop;
    if (top < listEl.scrollTop || top + items[k].offsetHeight > listEl.scrollTop + listEl.clientHeight) {
      listEl.scrollTo({ top: top - 8, behavior: 'smooth' });
    }
    $('slides-btn').href = slidesAt(chapters[k]);
    $('slides-tab').textContent = chapters[k].tab ? `第 ${chapters[k].tab} 页` : '';
  }

  // 文字稿：正在播的那段高亮并滚进视野；刚在栏里手动滚过（5 秒内）就不抢
  const scriptEl = $('rail-transcript');
  const paras = [...document.querySelectorAll('.t-para')];
  let para = -1, userScrolled = 0;
  if (scriptEl) ['wheel', 'touchmove'].forEach(ev => scriptEl.addEventListener(ev, () => { userScrolled = Date.now(); }, { passive: true }));
  function followPara(force) {
    const el = paras[para];
    if (!el || scriptEl.hidden || (!force && Date.now() - userScrolled < 5000)) return;
    // 顶上吸着这一章的标题，长标题会折两行，按它的实际高度留出位置
    let head = el.previousElementSibling;
    while (head && !head.classList.contains('t-chapter')) head = head.previousElementSibling;
    const gap = (head ? head.offsetHeight : 0) + 6;
    const top = el.offsetTop - scriptEl.offsetTop;
    if (force || top < scriptEl.scrollTop + gap || top + el.offsetHeight > scriptEl.scrollTop + scriptEl.clientHeight) {
      scriptEl.scrollTo({ top: top - gap, behavior: force ? 'auto' : 'smooth' });
    }
  }
  function syncParas(t) {
    if (!paras.length) return;
    let k = 0;
    while (k + 1 < paras.length && +paras[k + 1].dataset.t <= t) k++;
    if (k === para) return;
    if (paras[para]) paras[para].classList.remove('active');
    paras[k].classList.add('active');
    para = k;
    followPara(false);
  }

  function render(t) {
    const p = `${Math.min(100, t / duration * 100)}%`;
    fill.style.width = p;
    knob.style.left = p;
    $('c-now').textContent = mmss(t);
    syncChapters(t);
    syncParas(t);
  }

  function tick() {
    if (!ready || dragging) return;
    const t = player.getCurrentTime();
    duration = player.getDuration() || duration;
    render(t);
    const playing = player.getPlayerState() === YT.PlayerState.PLAYING;
    $('c-play').innerHTML = playing ? ICONS.pause : ICONS.play;
    $('c-play').setAttribute('aria-label', playing ? '暂停' : '播放');
    $('c-mute').innerHTML = player.isMuted() ? ICONS.muted : ICONS.volume;
    $('yt-btn').href = `https://www.youtube.com/watch?v=${ep.youtube}&t=${Math.floor(t)}s`;
  }

  // 播放器在第一次点播放时才创建；在那之前的跳转先记下来
  function play(t) {
    if (ready) {
      if (t != null) player.seekTo(t, true);
      player.playVideo();
      if (t != null) render(t);
      return;
    }
    wanted = t != null ? t : startAt;
    render(wanted);
    if (window.YT && YT.Player) create();
  }

  function create() {
    if (player || wanted == null) return;
    poster.remove();
    player = new YT.Player('player', {
      videoId: ep.youtube,
      playerVars: { controls: 0, rel: 0, playsinline: 1, autoplay: 1, start: Math.floor(wanted) },
      events: {
        onReady: () => {
          ready = true;
          layoutTicks();
          player.playVideo();
          tick();
        },
        onStateChange: (e) => {
          clearInterval(timer);
          if (e.data === YT.PlayerState.PLAYING) timer = setInterval(tick, 250);
          tick();
        },
      },
    });
  }
  window.onYouTubeIframeAPIReady = create;

  const toggle = () => {
    if (ready && player.getPlayerState() === YT.PlayerState.PLAYING) player.pauseVideo();
    else play();
  };
  poster.addEventListener('click', () => play());
  $('c-play').addEventListener('click', toggle);
  items.forEach((el, k) => el.addEventListener('click', () => play(chapters[k].t)));

  // 章节栏顶部的「章节 / 文字稿」切换；切到文字稿时直接定位到正在播的那段
  const tabs = [...document.querySelectorAll('.rail-tab')];
  tabs.forEach(tab => tab.addEventListener('click', () => {
    tabs.forEach(t => {
      t.setAttribute('aria-selected', String(t === tab));
      $(t.getAttribute('aria-controls')).hidden = t !== tab;
    });
    if (tab.id === 'tab-transcript') followPara(true);
  }));
  // 点段落前面的时间从这段开始播；窄屏上章节栏在播放器下面，播放器滚出视野就滚回去
  paras.forEach(el => el.querySelector('.t-seek').addEventListener('click', () => {
    play(+el.dataset.t);
    if (shell.getBoundingClientRect().top < 0) shell.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));

  const RATES = [1, 1.25, 1.5, 2, 0.75];
  $('c-rate').addEventListener('click', () => {
    if (!ready) return;
    const r = RATES[(RATES.indexOf(player.getPlaybackRate()) + 1) % RATES.length];
    player.setPlaybackRate(r);
    $('c-rate').textContent = `${r}×`;
  });
  $('c-mute').addEventListener('click', () => {
    if (!ready) return;
    player.isMuted() ? player.unMute() : player.mute();
    setTimeout(tick, 50);
  });

  if (document.fullscreenEnabled) {
    $('c-full').addEventListener('click', () => {
      (document.fullscreenElement ? document.exitFullscreen() : shell.requestFullscreen()).catch(() => {});
    });
    document.addEventListener('fullscreenchange', () => {
      $('c-full').innerHTML = document.fullscreenElement ? ICONS.exit : ICONS.full;
    });
  } else {
    $('c-full').remove();
  }

  // 进度条：悬停显示时间和章节名，按下拖动跳转
  const timeAt = x => {
    const r = seek.getBoundingClientRect();
    return Math.min(1, Math.max(0, (x - r.left) / r.width)) * duration;
  };
  const showTip = t => {
    const c = chapters.filter(c => c.t <= t).pop();
    tip.innerHTML = `<b>${mmss(t)}</b>${c ? esc(c.title) : ''}`;
    tip.style.left = `${t / duration * 100}%`;
  };
  seek.addEventListener('pointermove', e => {
    const t = timeAt(e.clientX);
    showTip(t);
    if (dragging) {
      render(t);
      if (ready) player.seekTo(t, false);
    }
  });
  seek.addEventListener('pointerdown', e => {
    dragging = true;
    seek.classList.add('dragging');
    seek.setPointerCapture(e.pointerId);
    const t = timeAt(e.clientX);
    showTip(t);
    render(t);
  });
  const release = e => {
    if (!dragging) return;
    dragging = false;
    seek.classList.remove('dragging');
    play(timeAt(e.clientX));
  };
  seek.addEventListener('pointerup', release);
  seek.addEventListener('pointercancel', () => { dragging = false; seek.classList.remove('dragging'); });

  // 空格播放/暂停，←/→ 快退快进 5 秒。焦点停在章节按钮上时也一样，免得空格又触发一次跳转
  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input, textarea, select, a')) return;
    if (e.key === ' ' || e.key === 'k') {
      e.preventDefault();
      toggle();
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && ready) {
      e.preventDefault();
      play(Math.min(duration, Math.max(0, player.getCurrentTime() + (e.key === 'ArrowLeft' ? -5 : 5))));
    }
  });

  render(startAt);
  const api = document.createElement('script');
  api.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(api);
})();
