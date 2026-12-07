// 深浅色：和博客（PaperMod）共用 localStorage 的 pref-theme。同一个域名，在哪边切换，另一边也跟着变。
// 放在 <head> 里同步执行，页面画出来之前就定好颜色，不会先白一下再变暗。
(function () {
  const html = document.documentElement;
  let pref = null;
  try { pref = localStorage.getItem('pref-theme'); } catch (e) {}
  html.dataset.theme = pref === 'dark' || pref === 'light' ? pref
    : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

  document.addEventListener('click', e => {
    if (!e.target.closest('#theme-toggle')) return;
    html.dataset.theme = html.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('pref-theme', html.dataset.theme); } catch (e) {}
  });
})();
