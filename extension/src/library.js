(function () {
  'use strict';
  const S = globalThis.Sidemark;
  const { h, iconButton, send, formatTime } = S;
  const view = document.getElementById('view');
  let videos = [], settings = { ...S.DEFAULTS }, query = '', tag = null, editing = null, session = null;

  /* ---------- Data ---------- */
  async function load() {
    const { index = [], settings: saved } = await chrome.storage.local.get(['index', 'settings']);
    const got = index.length ? await chrome.storage.local.get(index.map(id => 'v:' + id)) : {};
    videos = Object.values(got).sort((a, b) => b.updatedAt - a.updatedAt);
    settings = { ...S.DEFAULTS, ...saved };
    document.getElementById('due').textContent = dueCards().length || '';
  }
  const dueCards = () => videos.flatMap(video => video.notes.filter(n => S.isDue(n)).map(note => ({ video, note })));

  let toastTimer;
  function toast(text, action) {
    const el = document.getElementById('toast');
    clearTimeout(toastTimer);
    el.replaceChildren(text, ...(action ? [h('button', { type: 'button', onclick: () => { el.hidden = true; action.run(); } }, action.label)] : []));
    el.hidden = false;
    toastTimer = setTimeout(() => { el.hidden = true; }, action ? 8000 : 3500);
  }
  const attempt = fn => async (...a) => { try { return await fn(...a); } catch (err) { toast(err.message); } };
  const button = (label, run, kind = '') => h('button', { type: 'button', class: 'btn ' + kind, onclick: attempt(run) }, label);

  /* ---------- Notes ---------- */
  const filtered = () => S.filterVideos(videos, query, tag);

  async function exportMarkdown(list) {
    if (!list.length) return toast('There are no notes to export.');
    S.download(S.markdownFile(list, await S.loadImages(list.flatMap(v => v.notes))));
  }
  function exportPdf(list, filter = {}) {
    if (!list.length) return toast('There are no notes to export.');
    return send('openPrint', { ids: list.map(v => v.id), ...filter });
  }

  function showNotes() {
    if (!videos.length) return showWelcome();
    const counts = {};
    for (const v of videos) for (const n of v.notes) for (const t of n.tags) counts[t] = (counts[t] || 0) + 1;
    if (tag && !counts[tag]) tag = null;
    const results = h('div');
    const search = h('input', { type: 'search', placeholder: 'Search every note, title, and channel', 'aria-label': 'Search every note', oninput: () => { query = search.value; fill(); } });
    search.value = query;
    const rail = h('aside', { class: 'tags', 'aria-label': 'Tags' });
    const paintRail = () => rail.replaceChildren(h('h2', {}, 'Tags'), ...Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b))
      .map(t => h('button', { type: 'button', 'aria-pressed': String(t === tag), onclick: () => setTag(t) }, '#' + t, h('span', {}, counts[t]))));
    const setTag = t => { tag = tag === t ? null : t; paintRail(); fill(); };
    async function fill() {
      const list = filtered(), images = await S.loadImages(list.flatMap(v => v.notes));
      results.replaceChildren(...(list.length ? list.map(v => videoBlock(v, images, setTag)) : [h('p', { class: 'meta' }, 'No notes match. Try another word or clear the tag.')]));
    }
    paintRail();
    view.replaceChildren(
      h('div', { class: 'bar' }, search, button('Markdown', () => exportMarkdown(filtered())), button('PDF', () => exportPdf(filtered(), { query, tag }))),
      Object.keys(counts).length ? h('div', { class: 'cols' }, rail, results) : results);
    return fill();
  }

  function videoBlock(v, images, setTag) {
    const full = () => [videos.find(x => x.id === v.id)];
    return h('section', { class: 'video' },
      h('header', {},
        h('div', {}, h('h2', {}, h('a', { href: S.videoUrl(v.id), target: '_blank', rel: 'noopener' }, v.title)),
          h('p', { class: 'meta' }, [v.channel, `${v.notes.length} ${v.notes.length === 1 ? 'note' : 'notes'}`].filter(Boolean).join(', '))),
        h('div', { class: 'acts' },
          iconButton('export', 'Download as Markdown', attempt(() => exportMarkdown(full()))),
          iconButton('print', 'Save as PDF', attempt(() => exportPdf(full()))),
          iconButton('trash', 'Delete all notes for this video', attempt(async () => {
            const n = full()[0].notes.length;
            if (confirm(`Delete ${n} ${n === 1 ? 'note' : 'notes'} for “${v.title}”? This cannot be undone.`)) await send('deleteVideo', { videoId: v.id });
          })))),
      h('ul', {}, v.notes.map(n => (editing === n.id ? editRow(v, n) : noteRow(v, n, images, setTag)))));
  }

  function noteRow(v, n, images, setTag) {
    return h('li', { class: 'note' },
      h('a', { class: 'time', href: S.videoUrl(v.id, n.t), target: '_blank', rel: 'noopener', 'aria-label': `Open the video at ${formatTime(n.t)}` }, formatTime(n.t)),
      h('div', { class: 'text' + (n.text ? '' : ' mark') }, n.text ? S.noteText(n.text, setTag) : n.img ? 'Snapshot' : 'Marked moment. Rewatch it, then write what mattered.',
        images[n.id] && h('img', { src: images[n.id], alt: `Snapshot at ${formatTime(n.t)}`, loading: 'lazy' })),
      h('div', { class: 'acts' },
        iconButton('edit', 'Edit note', () => { editing = n.id; showNotes(); }),
        iconButton('trash', 'Delete note', attempt(async () => {
          const gone = await send('deleteNote', { videoId: v.id, noteId: n.id });
          if (gone) toast('Note deleted', { label: 'Undo', run: attempt(() => send('saveNote', gone)) });
        }))));
  }

  function editRow(v, n) {
    const area = h('textarea', { 'aria-label': 'Edit note', maxLength: S.MAX_TEXT });
    area.value = n.text;
    const done = () => { editing = null; showNotes(); };
    const save = attempt(async () => {
      await send('saveNote', { video: v, note: { ...n, text: area.value, updatedAt: Date.now() } });
      editing = null;
      await load();
      showNotes();
    });
    area.addEventListener('keydown', e => {
      if (e.isComposing) return;
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); } else if (e.key === 'Escape') done();
    });
    setTimeout(() => area.focus());
    return h('li', { class: 'note' }, h('span', { class: 'time' }, formatTime(n.t)),
      h('form', { onsubmit: e => { e.preventDefault(); save(); } }, area, h('div', {}, h('button', { type: 'submit', class: 'btn go' }, 'Save'), button('Cancel', done))));
  }

  async function showWelcome() {
    const keys = await send('shortcuts').catch(() => ({}));
    const key = k => keys[k] || 'Set a shortcut';
    view.replaceChildren(h('div', { class: 'empty' },
      h('h1', {}, 'Open a YouTube video and take your first note'),
      h('p', {}, 'Your notes sit beside the video. If YouTube is already open in a tab, reload it once.'),
      h('dl', {},
        h('dt', {}, key('add-note')), h('dd', {}, 'Write a note. The video pauses while you type and resumes when you press Enter.'),
        h('dt', {}, key('mark-moment')), h('dd', {}, 'Mark the moment without stopping. Fill it in later.'),
        h('dt', {}, key('snapshot-note')), h('dd', {}, 'Keep the slide or diagram on screen with your note.'),
        h('dt', {}, '#tag'), h('dd', {}, 'Type a tag anywhere in a note to group it with others.'),
        h('dt', {}, 'question :: answer'), h('dd', {}, 'Write a note this way to be tested on it in Study.')),
      h('a', { class: 'btn go', href: 'https://www.youtube.com/', target: '_blank', rel: 'noopener' }, 'Open YouTube')));
  }

  /* ---------- Study ---------- */
  async function showStudy() {
    session ||= { queue: dueCards().map(c => c.note.id), done: 0, open: false };
    const find = id => { for (const video of videos) { const note = video.notes.find(n => n.id === id); if (note && S.parseCard(note.text)) return { video, note }; } };
    while (session.queue.length && !find(session.queue[0])) session.queue.shift();
    if (!session.queue.length) {
      const all = videos.flatMap(v => v.notes).filter(n => S.parseCard(n.text));
      const next = Math.min(...all.map(n => n.srs?.due ?? Infinity));
      const done = session.done;
      session = null;
      return view.replaceChildren(h('div', { class: 'empty' },
        h('h1', {}, all.length ? 'Nothing is due right now' : 'Turn notes into questions'),
        h('p', {}, all.length
          ? `${done ? `You reviewed ${done} ${done === 1 ? 'card' : 'cards'}. ` : ''}${Number.isFinite(next) ? `The next review is ${new Date(next).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.` : ''}`
          : 'Write any note as question :: answer. It will appear here at growing intervals, with a link back to the moment that explains it.')));
    }
    const { video, note } = find(session.queue[0]), card = S.parseCard(note.text), images = await S.loadImages([note]);
    const answer = kind => attempt(async () => {
      if (session?.queue[0] !== note.id || !session.open) return;
      session.open = false;
      session.queue.shift();
      if (kind === 'again') session.queue.push(note.id); else session.done++;
      note.srs = await send('gradeNote', { videoId: video.id, noteId: note.id, answer: kind });
      await load();
      showStudy();
    });
    const wait = kind => { const d = S.grade(note.srs, kind).interval; return d ? `${d} ${d === 1 ? 'day' : 'days'}` : 'soon'; };
    const reveal = () => { session.open = true; showStudy(); };
    view.replaceChildren(h('div', { class: 'study' },
      h('p', { class: 'meta' }, `${session.queue.length} left, from ${video.title}`),
      h('div', { class: 'face' }, h('p', { class: 'q' }, card.q),
        session.open && h('div', { class: 'a' }, card.a, images[note.id] && h('img', { src: images[note.id], alt: 'Snapshot' }))),
      h('div', { class: 'bar' }, ...(session.open
        ? [h('button', { type: 'button', class: 'btn', onclick: answer('again') }, `1  Again, ${wait('again')}`),
          h('button', { type: 'button', class: 'btn go', onclick: answer('good') }, `2  Good, ${wait('good')}`),
          h('button', { type: 'button', class: 'btn', onclick: answer('easy') }, `3  Easy, ${wait('easy')}`)]
        : [h('button', { type: 'button', class: 'btn go', onclick: reveal }, 'Show answer (Space)')]),
      h('a', { href: S.videoUrl(video.id, note.t), target: '_blank', rel: 'noopener' }, `Rewatch ${formatTime(note.t)}`))));
    showStudy.key = k => { if (!session.open && k === ' ') reveal(); else if (session.open && '123'.includes(k)) answer(['again', 'good', 'easy'][k - 1])(); else return false; return true; };
  }
  document.addEventListener('keydown', e => {
    if (location.hash !== '#study' || !session || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.key.length !== 1) return;
    if (e.key === ' ' && e.target.closest?.('button')) return; // Space already presses a focused button
    if (showStudy.key?.(e.key)) e.preventDefault();
  });

  /* ---------- Settings ---------- */
  async function showSettings() {
    const keys = await send('shortcuts').catch(() => ({}));
    const save = patch => attempt(() => send('saveSettings', { patch }))();
    const check = (name, title, help) => h('label', { class: 'opt' }, h('span', {}, title, h('small', {}, help)),
      h('input', { type: 'checkbox', checked: settings[name], onchange: e => save({ [name]: e.target.checked }) }));
    const rewind = h('input', { type: 'number', min: '0', max: '30', onchange: () => { const n = Math.min(30, Math.max(0, Math.round(rewind.valueAsNumber) || 0)); rewind.value = n; save({ rewind: n }); } });
    rewind.value = settings.rewind;
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: attempt(async () => {
      const f = file.files[0];
      file.value = '';
      if (!f) return;
      let data;
      try { data = JSON.parse(await f.text()); } catch { throw new Error('This file is not a Sidemark backup.'); }
      toast(`Restored ${await send('importBackup', { data })} notes`);
    }) });
    view.replaceChildren(h('div', { class: 'settings' },
      h('section', {}, h('h2', {}, 'Taking notes'),
        check('pauseOnNote', 'Pause while I type', 'Playback resumes when you save.'),
        h('label', { class: 'opt' }, h('span', {}, 'Rewind new notes by (seconds)', h('small', {}, 'You react after something is said. This places the note where it was said.')), rewind),
        check('markers', 'Show notes on the video timeline', 'Green ticks on the progress bar.')),
      h('section', {}, h('h2', {}, 'Shortcuts'),
        h('dl', { class: 'keys' }, ...[['add-note', 'Write a note'], ['mark-moment', 'Mark the moment'], ['snapshot-note', 'Note with a snapshot']].flatMap(([k, t]) => [h('dt', {}, t), h('dd', {}, keys[k] || 'Not set')])),
        h('div', { class: 'bar' }, button('Change shortcuts', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })))),
      h('section', {}, h('h2', {}, 'Your data'),
        h('p', {}, 'Notes live only in this Chrome profile. Removing the extension deletes them, so keep a backup.'),
        h('div', { class: 'bar' },
          button('Back up', async () => {
            const images = await S.loadImages(videos.flatMap(v => v.notes));
            S.download({ name: `sidemark-backup-${new Date().toISOString().slice(0, 10)}.json`, type: 'application/json', data: JSON.stringify({ app: 'sidemark', version: 1, videos, images }) });
          }, 'go'),
          button('Restore', () => file.click()), file,
          button('Export flashcards for Anki', () => {
            const data = S.toAnki(videos);
            if (!data) return toast('No flashcards yet. Write a note as question :: answer.');
            S.download({ name: 'sidemark-anki.txt', type: 'text/plain', data });
          }),
          button('Delete everything', async () => {
            if (confirm('Delete every note, snapshot, and setting? This cannot be undone.')) { await send('wipe'); toast('Everything was deleted'); }
          }, 'bad'))),
      h('section', {}, h('h2', {}, 'Privacy'), h('p', {}, 'Sidemark has no servers, accounts, or analytics. ', h('a', { href: 'privacy.html' }, 'Read the privacy policy')))));
  }

  /* ---------- Routing ---------- */
  const pages = { '#notes': showNotes, '#study': showStudy, '#settings': showSettings };
  function route() {
    const hash = pages[location.hash] ? location.hash : '#notes';
    for (const a of document.querySelectorAll('.top nav a')) { if (a.getAttribute('href') === hash) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
    if (hash !== '#study') session = null;
    return pages[hash]();
  }
  addEventListener('hashchange', () => { editing = null; route(); });
  let timer;
  chrome.storage.onChanged.addListener(() => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      await load();
      const active = document.activeElement;
      if (location.hash === '#study' || location.hash === '#settings' || editing || active?.type === 'search') return;
      route();
    }, 60);
  });
  load().then(route);
})();
