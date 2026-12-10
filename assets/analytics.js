// 访问统计：和博客共用 Cloudflare 和 Ahrefs Web Analytics，token 照抄博客仓库的 layouts/partials/extend_head.html。
// 两边同一个域名，视频站的访问和博客记在同一份报表里，按 /videos/ 路径筛选。
// 首页和视频页在 <head> 里引用；slides 页由 nav.js 加载。只在线上加载，本地预览（file://、127.0.0.1）不计数。
(function () {
  if (location.hostname !== 'zhangchitc.com') return;
  // 用普通 <script> 插入：Ahrefs 靠 document.currentScript 读 data-key，module 脚本拿不到它
  const add = (src, attr, value) => {
    const s = document.createElement('script');
    s.src = src;
    s.setAttribute(attr, value);
    document.head.appendChild(s);
  };
  add('https://static.cloudflareinsights.com/beacon.min.js', 'data-cf-beacon', '{"token": "49f033d119314c62be664075e5e0d58c"}');
  add('https://analytics.ahrefs.com/analytics.js', 'data-key', 'bMrPjlYPhLJ9mCzVJtFRHQ');
})();
