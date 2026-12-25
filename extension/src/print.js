/* The browser's own PDF engine keeps links clickable and text selectable, in every script students write in. */
(async function () {
  'use strict';
  const S = globalThis.Sidemark, { h, formatTime } = S;
  const params = new URLSearchParams(location.search);
  const ids = (params.get('v') || '').split(',').filter(Boolean);
  const got = await chrome.storage.local.get(ids.map(id => 'v:' + id));
  const videos = S.filterVideos(ids.map(id => got['v:' + id]).filter(Boolean), params.get('q'), params.get('tag'));
  const images = await S.loadImages(videos.flatMap(v => v.notes));
  const main = document.querySelector('main');
  main.append(...videos.map(v => h('article', {},
    h('h1', {}, v.title),
    h('p', { class: 'meta' }, v.channel && v.channel + ', ', h('a', { href: S.videoUrl(v.id) }, S.videoUrl(v.id))),
    v.notes.map(n => h('div', { class: 'note' },
      h('a', { href: S.videoUrl(v.id, n.t) }, formatTime(n.t)),
      h('div', { class: 'text' + (n.text ? '' : ' mark') },
        n.text ? S.segments(n.text).map(s => (s.tag ? h('i', {}, s.text) : s.text)) : n.img ? '' : 'Marked moment',
        images[n.id] && h('img', { src: images[n.id], alt: `Snapshot at ${formatTime(n.t)}` })))))));
  if (!videos.length) return main.append('These notes no longer exist.');
  document.title = videos.length === 1 ? S.fileName(videos[0].title, 'pdf').slice(0, -4) : 'Sidemark notes'; // default PDF name
  document.getElementById('print').onclick = () => print();
  await Promise.all([...document.images].map(i => i.decode().catch(() => {})));
  print();
})();
