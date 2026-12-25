/* Runs on youtube.com. Mounts the notes panel, the in-player quick composer, and timeline markers. */
(function () {
  'use strict';
  const S = globalThis.Sidemark;
  const { h, icon, iconButton, send, formatTime } = S;

  const state = { videoId: null, video: null, settings: { ...S.DEFAULTS }, images: {}, query: '', tag: null, editing: null, tags: [], keys: {}, watchSince: 0 };
  const hosts = new Set();
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(S.PANEL_CSS);

  function makeHost(place) {
    const host = document.createElement('div');
    host.className = 'sidemark-' + place;
    host.dataset.place = place;
    host.attachShadow({ mode: 'open' }).adoptedStyleSheets = [sheet];
    hosts.add(host);
    return host;
  }

  /* ---------- Player ---------- */
  const player = {
    lastTime: 0,
    root: () => document.querySelector('#movie_player'),
    video: () => document.querySelector('#movie_player video.html5-main-video') || document.querySelector('#movie_player video'),
    // During an ad the <video> element reports the ad's clock, so remember the last real position.
    ad: () => !!player.root()?.classList.contains('ad-showing'),
    track() { const v = player.video(); if (v && !player.ad()) player.lastTime = v.currentTime; return player.lastTime; },
    stamp() {
      const t = player.track(), v = player.video();
      return v && !v.paused && !player.ad() ? Math.max(0, t - state.settings.rewind) : t;
    },
    seek(t) {
      const v = player.video();
      if (!v) return;
      if (player.ad()) return toast('An ad is playing. Try again when the video resumes.');
      v.currentTime = t;
      player.lastTime = t;
      if (v.paused) v.play().catch(() => {});
      highlight();
    },
    duration() { const d = player.ad() ? NaN : player.video()?.duration; return Number.isFinite(d) ? d : 0; },
    snapshot() {
      const v = player.video();
      if (player.ad() || !v?.videoWidth) return null;
      try {
        const c = document.createElement('canvas');
        c.width = Math.min(960, v.videoWidth);
        c.height = Math.round(c.width * v.videoHeight / v.videoWidth);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.82);
      } catch { return null; } // protected videos refuse
    },
    caption: () => [...(player.root()?.querySelectorAll('.ytp-caption-segment') || [])].map(e => e.textContent.trim()).filter(Boolean).join(' '),
  };

  function videoMeta() {
    // After a click on another video the URL changes first; the title and channel still describe the old one
    // until this attribute catches up. Save without a title rather than with the wrong one: syncMeta fills it in.
    const shown = document.querySelector('ytd-watch-flexy:not([hidden])')?.getAttribute('video-id');
    if (shown && shown !== state.videoId) return { id: state.videoId, title: state.video?.title, channel: state.video?.channel, duration: 0 };
    const title = document.querySelector('ytd-watch-metadata h1')?.textContent.trim()
      || document.title.replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, '');
    const channel = document.querySelector('ytd-watch-metadata ytd-channel-name a, #owner ytd-channel-name a')?.textContent.trim();
    return { id: state.videoId, title: title || state.video?.title, channel: channel || state.video?.channel, duration: player.duration() };
  }

  let synced = '';
  function syncMeta() {
    const v = state.video, m = v && videoMeta();
    if (!m?.title || (m.title === v.title && (m.channel || '') === v.channel && (v.duration || !m.duration))) return;
    const sig = JSON.stringify(m);
    if (sig === synced) return;
    synced = sig;
    send('updateMeta', { video: m }).catch(() => {});
  }

  /* ---------- Toast ---------- */
  const toastHost = makeHost('toast');
  let toastTimer;
  function toast(text, action) {
    clearTimeout(toastTimer);
    const full = document.fullscreenElement;
    (full && full !== document.documentElement ? full : document.body).append(toastHost);
    toastHost.shadowRoot.replaceChildren(h('div', { class: 'toast', role: 'status' }, text,
      action && h('button', { type: 'button', onclick: () => { toastHost.remove(); action.run(); } }, action.label)));
    toastTimer = setTimeout(() => toastHost.remove(), action ? 8000 : 3500);
  }
  const attempt = fn => async (...a) => { try { return await fn(...a); } catch (err) { toast(err.message); } };

  /* ---------- Composer (used in the panel and over the player) ---------- */
  function createComposer({ onClose } = {}) {
    let draft = null, busy = false;
    const time = h('button', { type: 'button', class: 'time', title: 'Use the current time', onmousedown: keep, onclick: () => { start(); draft.t = player.track(); paint(); } });
    const area = h('textarea', { rows: 1, maxLength: S.MAX_TEXT, 'aria-label': 'Note', placeholder: 'Add a note', onfocus: () => start(), oninput: () => { start(); grow(area); suggest(); } });
    const kbd = h('kbd');
    const shot = h('div', { class: 'shot', hidden: true });
    const chips = h('div', { class: 'suggest', hidden: true });
    const tools = h('div', { class: 'tools', hidden: true, onmousedown: keep },
      nudge(-5), nudge(5),
      iconButton('camera', 'Attach a snapshot of the frame', () => snap()),
      iconButton('quote', 'Quote the current caption', quote),
      h('span', { class: 'gap' }),
      h('button', { type: 'button', class: 'pill', onclick: () => cancel() }, 'Discard'),
      h('button', { type: 'button', class: 'pill go', onclick: () => save() }, 'Save'));
    const el = h('div', { class: 'composer' }, h('div', { class: 'row' }, time, area, kbd), chips, shot, tools);

    function keep(e) { e.preventDefault(); } // clicks on tools must not blur the textarea
    function nudge(d) {
      const label = d < 0 ? 'Move the note 5 seconds earlier' : 'Move the note 5 seconds later';
      return h('button', { type: 'button', class: 'nudge', title: label, 'aria-label': label, onclick: () => { start(); draft.t = Math.max(0, Math.min(player.duration() || Infinity, draft.t + d)); paint(); } }, (d < 0 ? '−' : '+') + '5s');
    }

    function start(t) {
      if (draft || !state.videoId) return;
      const v = player.video(), playing = v && !v.paused && !player.ad();
      draft = { meta: videoMeta(), t: t ?? player.stamp(), image: null, resume: false };
      if (playing && state.settings.pauseOnNote) { v.pause(); draft.resume = true; }
      send('allTags').then(tags => { state.tags = tags; }, () => {});
      paint();
    }
    function paint() {
      time.textContent = formatTime(draft ? draft.t : player.lastTime);
      tools.hidden = !draft;
      kbd.hidden = !!draft || !state.keys['add-note'];
      kbd.textContent = state.keys['add-note'] || '';
      area.placeholder = draft ? 'What matters here? Try #tag or question :: answer' : 'Add a note';
      shot.hidden = !draft?.image;
      shot.replaceChildren(...(draft?.image ? [h('img', { src: draft.image, alt: 'Snapshot' }), iconButton('close', 'Remove snapshot', () => { draft.image = null; paint(); })] : []));
    }
    function reset(wait = 0) {
      const v = player.video(), resume = draft?.resume && draft.meta.id === state.videoId;
      draft = null;
      area.value = '';
      grow(area);
      chips.hidden = true;
      area.blur();
      paint();
      onClose?.();
      // After a click elsewhere, wait: if it landed on the player, YouTube has already resumed playback.
      if (resume) setTimeout(() => { if (v?.paused) v.play().catch(() => {}); }, wait);
    }
    const cancel = wait => { if (draft) reset(wait); };

    async function save() {
      if (!draft || busy) return;
      const text = area.value.trim();
      if (!text && !draft.image) return cancel();
      busy = true;
      try {
        const meta = draft.meta.id === state.videoId ? videoMeta() : draft.meta;
        await send('saveNote', { video: meta, note: { id: S.uid(), t: draft.t, text }, image: draft.image });
        const { t, meta: { id } } = draft;
        reset();
        if (el.getRootNode().host !== panelHost && id === state.videoId) toast(`Saved at ${formatTime(t)}`);
      } catch (err) { toast(err.message); } finally { busy = false; }
    }
    /** Leaving the video: keep whatever was typed, filed under the video it was typed for. */
    function flush() {
      if (!draft) return;
      const text = area.value.trim();
      if (text || draft.image) send('saveNote', { video: draft.meta, note: { id: S.uid(), t: draft.t, text }, image: draft.image }).catch(() => {});
      draft.resume = false;
      reset();
    }
    function snap() {
      const image = player.snapshot();
      if (!image) return toast(player.ad() ? 'An ad is playing. Try again when the video resumes.' : 'This video does not allow snapshots.');
      start(player.track());
      draft.image = image;
      paint();
    }
    function quote() {
      const text = player.caption();
      if (!text) return toast('Turn on captions (C) to quote them.');
      insert(`“${text}” `);
    }
    function insert(text) { area.setRangeText(text, area.selectionStart, area.selectionEnd, 'end'); area.dispatchEvent(new Event('input')); }

    const partial = () => /(?:^|\s)#([\p{L}\p{N}\p{M}_-]*)$/u.exec(area.value.slice(0, area.selectionStart))?.[1].toLowerCase();
    function suggest() {
      const p = partial();
      const hits = p === undefined ? [] : state.tags.filter(t => t.startsWith(p) && t !== p).slice(0, 5);
      chips.hidden = !hits.length;
      chips.replaceChildren(...hits.map((t, i) => h('button', { type: 'button', class: 'chip' + (i ? '' : ' first'), tabindex: '-1', onmousedown: keep, onclick: () => pick(t) }, '#' + t)));
    }
    function pick(tag) {
      const end = area.selectionStart;
      area.setSelectionRange(end - partial().length, end);
      insert(tag + ' ');
    }

    area.sidemarkKey = e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); }
      else if (e.key === 'Tab' && !e.shiftKey && !chips.hidden) { e.preventDefault(); chips.firstChild.click(); }
      else if (e.key === 'Escape') { e.preventDefault(); if (!chips.hidden) chips.hidden = true; else if (!area.value.trim() && !draft?.image) cancel(); else area.blur(); }
    };
    area.addEventListener('blur', () => { if (draft && !busy && !area.value.trim() && !draft.image && document.hasFocus()) cancel(350); });
    paint();
    return { el, area, paint, flush, snap, active: () => !!draft, focus() { start(); area.focus(); } };
  }

  function grow(area) { area.style.height = 'auto'; if (area.value) area.style.height = area.scrollHeight + 'px'; else area.style.height = ''; }

  /* ---------- Panel ---------- */
  const panelHost = makeHost('side');
  const composer = createComposer();
  const count = h('span');
  const list = h('ul', { class: 'list' });
  const empty = h('p', { class: 'empty' });
  const chipRow = h('div', { class: 'chips' });
  const search = h('input', { type: 'search', placeholder: 'Search these notes', 'aria-label': 'Search these notes', oninput: () => { state.query = search.value; renderList(); } });
  const filters = h('div', { class: 'filters' }, h('label', { class: 'find' }, icon('search'), search), chipRow);
  const menu = h('div', { class: 'menu', hidden: true },
    menuItem('Copy as Markdown', async () => { await navigator.clipboard.writeText(S.toMarkdown(state.video, { images: false })); toast('Copied as Markdown'); }),
    menuItem('Download Markdown', async () => S.download(S.markdownFile([state.video], await S.loadImages(state.video.notes)))),
    menuItem('Save as PDF', () => send('openPrint', { ids: [state.videoId] })));
  const menuButton = iconButton('export', 'Export notes', e => { e.stopPropagation(); showMenu(menu.hidden); }, { 'aria-expanded': 'false' });
  const collapse = iconButton('chevron', 'Collapse notes', attempt(() => send('saveSettings', { patch: { collapsed: !state.settings.collapsed } })), { class: 'ib toggle' });
  const panel = h('section', { class: 'panel', 'aria-label': 'Sidemark notes', onclick: () => showMenu(false) },
    h('header', { class: 'head' }, h('h2', {}, 'Notes', count), menuButton, iconButton('library', 'Open your library', attempt(() => send('openLibrary'))), collapse),
    menu, h('div', { class: 'body' }, composer.el, filters, list, empty));
  panelHost.shadowRoot.append(panel);

  function menuItem(label, run) {
    return h('button', { type: 'button', onclick: attempt(async () => {
      showMenu(false);
      if (!state.video?.notes.length) return toast('Add a note first, then export.');
      await run();
    }) }, label);
  }
  function showMenu(open) { menu.hidden = !open; menuButton.setAttribute('aria-expanded', String(open)); }

  function render() {
    const notes = state.video?.notes || [];
    count.textContent = notes.length || '';
    panel.classList.toggle('closed', state.settings.collapsed);
    collapse.title = state.settings.collapsed ? 'Expand notes' : 'Collapse notes';
    collapse.setAttribute('aria-label', collapse.title);
    filters.hidden = !notes.length;
    const tags = [...new Set(notes.flatMap(n => n.tags))].sort();
    if (state.tag && !tags.includes(state.tag)) state.tag = null;
    chipRow.replaceChildren(...tags.map(t => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(t === state.tag), onclick: () => setTag(t) }, '#' + t)));
    composer.paint();
    renderList();
    renderMarkers();
  }
  function setTag(tag) { state.tag = state.tag === tag ? null : tag; render(); }

  function renderList() {
    if (state.editing) return; // never rebuild under someone's cursor
    const all = state.video?.notes || [], notes = all.filter(n => S.matches(n, state.query, state.tag));
    list.replaceChildren(...notes.map(noteRow));
    list.hidden = !notes.length;
    empty.hidden = !!notes.length;
    if (!all.length) {
      const k = state.keys;
      empty.replaceChildren(...(k['add-note'] && k['mark-moment']
        ? ['Press ', h('b', {}, k['add-note']), ' to write a note here, or ', h('b', {}, k['mark-moment']), ' to mark the moment and keep watching.']
        : ['Your notes for this video will appear here. Click one to jump back to its moment.']));
    } else empty.textContent = 'No notes match. Try another word or clear the tag.';
    highlight();
  }

  function noteRow(note) {
    const card = S.parseCard(note.text), text = h('div', { class: 'text' + (note.text ? '' : ' mark') });
    text.append(...(note.text ? S.noteText(note.text, setTag) : [note.img ? 'Snapshot' : 'Marked moment. Add a note when you review.']));
    const img = note.img && state.images[note.id];
    const go = () => { if (!panelHost.shadowRoot.getSelection?.()?.toString() && !getSelection().toString()) player.seek(note.t); };
    const row = h('li', { class: 'note', onclick: go },
      h('button', { type: 'button', class: 'time', 'aria-label': `Jump to ${formatTime(note.t)}`, onclick: e => { e.stopPropagation(); player.seek(note.t); } }, formatTime(note.t)),
      text,
      img && h('img', { src: img, alt: `Snapshot at ${formatTime(note.t)}` }),
      h('div', { class: 'acts', onclick: e => e.stopPropagation() },
        iconButton('edit', card ? 'Edit flashcard' : 'Edit note', () => edit(note, row)),
        iconButton('trash', 'Delete note', attempt(() => remove(note)))));
    row.dataset.id = note.id;
    return row;
  }

  function edit(note, row) {
    state.editing = null;
    renderList();
    row = [...list.children].find(r => r.dataset.id === note.id);
    if (!row) return;
    state.editing = note.id;
    let t = note.t;
    const videoId = state.videoId;
    const stamp = h('span', { class: 'time' }, formatTime(t));
    const shift = d => () => { t = Math.max(0, t + d); stamp.textContent = formatTime(t); };
    const area = h('textarea', { rows: 1, maxLength: S.MAX_TEXT, 'aria-label': 'Edit note', oninput: () => grow(area) });
    area.value = note.text;
    const done = () => { state.editing = null; render(); };
    const save = attempt(async () => {
      if (state.editing !== note.id) return;
      const latest = state.video?.notes.find(n => n.id === note.id) || note;
      await send('saveNote', { video: { ...videoMeta(), id: videoId }, note: { ...latest, t, text: area.value, updatedAt: Date.now() } });
      done();
    });
    area.sidemarkKey = e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); } else if (e.key === 'Escape') { e.preventDefault(); done(); }
    };
    row.replaceWith(h('li', { class: 'note editing' },
      h('div', { class: 'row flat' }, stamp, area),
      h('div', { class: 'tools' },
        h('button', { type: 'button', class: 'nudge', 'aria-label': '5 seconds earlier', onclick: shift(-5) }, '−5s'),
        h('button', { type: 'button', class: 'nudge', 'aria-label': '5 seconds later', onclick: shift(5) }, '+5s'),
        h('span', { class: 'gap' }),
        h('button', { type: 'button', class: 'pill', onclick: done }, 'Cancel'),
        h('button', { type: 'button', class: 'pill go', onclick: save }, 'Save'))));
    grow(area);
    area.focus();
  }

  async function remove(note) {
    const gone = await send('deleteNote', { videoId: state.videoId, noteId: note.id });
    if (gone) toast('Note deleted', { label: 'Undo', run: attempt(() => send('saveNote', gone)) });
  }

  /* ---------- Follow along + timeline markers ---------- */
  let current = null;
  function highlight() {
    const t = player.lastTime + 0.5;
    const id = (state.video?.notes || []).filter(n => n.t <= t).at(-1)?.id || null;
    for (const row of list.children) row.classList.toggle('now', !!id && row.dataset.id === id);
    if (id !== current) {
      current = id;
      const row = list.querySelector('.now');
      if (row && !panel.matches(':hover') && !state.editing) {
        const top = row.offsetTop - list.offsetTop;
        if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top - 40;
      }
    }
  }

  const markers = document.createElement('div');
  markers.className = 'sidemark-markers';
  markers.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:45';
  function renderMarkers() {
    const bar = player.root()?.querySelector('.ytp-progress-bar'), d = player.duration() || state.video?.duration;
    if (!bar || !d || !state.settings.markers || !state.video || player.ad()) return markers.remove();
    if (markers.parentNode !== bar) bar.append(markers);
    markers.replaceChildren(...state.video.notes.filter(n => n.t <= d).map(n => {
      const m = document.createElement('span');
      m.style.cssText = `position:absolute;bottom:0;height:calc(100% + 5px);width:3px;margin-left:-1px;border-radius:2px;background:#c6f24e;box-shadow:0 0 0 1px rgba(0,0,0,.45);left:${n.t / d * 100}%`;
      return m;
    }));
  }

  /* ---------- Over-player composer ---------- */
  const overHost = makeHost('player');
  const over = createComposer({ onClose: () => overHost.remove() });
  overHost.shadowRoot.append(over.el);
  for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'contextmenu']) {
    overHost.addEventListener(type, e => e.stopPropagation()); // or the player would toggle play
  }

  function panelInView() {
    if (document.fullscreenElement || !panelHost.isConnected || panelHost.hidden || state.settings.collapsed) return false;
    const r = composer.el.getBoundingClientRect();
    return r.width > 0 && r.top >= 56 && r.bottom <= innerHeight;
  }
  function pickComposer() {
    if (composer.active() && panelInView()) return composer;
    if (!over.active() && panelInView()) return composer;
    const root = player.root();
    if (!root) return composer;
    root.append(overHost);
    return over;
  }

  const commands = {
    'add-note': () => pickComposer().focus(),
    'snapshot-note': () => { const c = pickComposer(); c.snap(); if (c.active()) c.area.focus(); else overHost.remove(); },
    'mark-moment': attempt(async () => {
      const t = player.stamp();
      const note = await send('saveNote', { video: videoMeta(), note: { id: S.uid(), t, text: '' } });
      toast(`Marked ${formatTime(t)}`, { label: 'Undo', run: attempt(() => send('deleteNote', { videoId: state.videoId, noteId: note.id })) });
    }),
    'toggle-panel': attempt(() => send('saveSettings', { patch: { collapsed: !state.settings.collapsed } })),
  };

  /* ---------- Keyboard isolation ----------
     YouTube binds bare letters (k, f, m, 0-9). Our script loads first, so this window-level capture
     listener stops keys typed in our UI before any YouTube handler can see them. */
  for (const type of ['keydown', 'keypress', 'keyup']) {
    window.addEventListener(type, e => {
      const path = e.composedPath();
      if (!path.some(n => hosts.has(n))) return;
      e.stopImmediatePropagation();
      if (type !== 'keydown' || e.isComposing || e.keyCode === 229) return; // 229: IME still composing
      if (path[0].sidemarkKey) path[0].sidemarkKey(e);
      else if (e.key === 'Escape') showMenu(false);
    }, true);
  }

  /* ---------- Mounting and navigation ---------- */
  function place() {
    if (panelHost.isConnected && document.activeElement === panelHost) return;
    if (document.fullscreenElement) return;
    const shown = el => el && el.offsetWidth > 0 && el.getClientRects().length > 0;
    const watch = document.querySelector('ytd-watch-flexy:not([hidden]), ytd-watch-grid:not([hidden])');
    const side = watch?.querySelector('#secondary-inner') || watch?.querySelector('#secondary');
    const below = watch?.querySelector('#below');
    let target, where;
    if (shown(side)) [target, where] = [side, 'side'];
    else if (shown(below)) [target, where] = [below, 'below'];
    else if (player.video() && Date.now() - state.watchSince > 5000) [target, where] = [document.body, 'float']; // unknown layout
    else return;
    if (panelHost.parentNode === target) return;
    panelHost.dataset.place = where;
    if (where === 'below') target.insertBefore(panelHost, [...target.children].find(c => c.id === 'comments') || null);
    else if (where === 'side') target.prepend(panelHost);
    else target.append(panelHost);
  }

  function theme() {
    const dark = document.documentElement.hasAttribute('dark') ? 'dark' : 'light';
    for (const host of hosts) host.dataset.theme = host === overHost ? 'dark' : dark;
  }

  async function navigate() {
    const id = S.videoIdFromUrl(location.href);
    if (id === state.videoId) return;
    composer.flush();
    over.flush();
    Object.assign(state, { videoId: id, video: null, images: {}, query: '', tag: null, editing: null, watchSince: Date.now() });
    search.value = '';
    player.lastTime = 0;
    panelHost.hidden = !id;
    render();
    if (id) await load();
  }

  async function load() {
    const id = state.videoId;
    if (!id || !chrome.runtime?.id) return;
    const key = 'v:' + id, got = await chrome.storage.local.get([key, 'settings']);
    const images = await S.loadImages(got[key]?.notes || []);
    if (id !== state.videoId) return;
    Object.assign(state, { video: got[key] || null, images, settings: { ...S.DEFAULTS, ...got.settings } });
    render();
  }

  let markedFor = '';
  function tick() {
    navigate();
    if (!state.videoId || !document.body) return;
    place();
    player.track();
    syncMeta();
    if (!composer.active()) composer.paint();
    highlight();
    const sig = [player.duration(), player.ad(), markers.isConnected].join();
    if (sig !== markedFor) { renderMarkers(); markedFor = [player.duration(), player.ad(), markers.isConnected].join(); }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.settings || changes['v:' + state.videoId])) load();
  });
  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (!state.videoId || !Object.hasOwn(commands, msg?.command)) return;
    commands[msg.command]();
    reply(true);
  });
  document.addEventListener('yt-navigate-finish', tick);
  window.addEventListener('pagehide', () => { composer.flush(); over.flush(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) send('shortcuts').then(k => { state.keys = k; composer.paint(); }, () => {}); });

  function init() {
    theme();
    new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['dark'] });
    send('shortcuts').then(k => { state.keys = k; render(); }, () => {});
    tick();
    setInterval(tick, 500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
