/* Pure logic shared by the content script, service worker, library, and tests. No DOM, no chrome.* */
(function (root) {
  'use strict';

  const DEFAULTS = Object.freeze({ pauseOnNote: true, rewind: 3, markers: true, collapsed: false });
  const MAX_TEXT = 10000;
  const VIDEO_ID = /^[\w-]{6,20}$/;
  const NOTE_ID = /^[\w-]{1,64}$/;
  const IMAGE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  const DAY = 86400000;
  // A tag needs at least one letter, so "problem #3" is not a tag. Marks (\p{M}) keep Tamil, Hindi, etc. intact.
  const TAG = /(?<![\p{L}\p{N}\p{M}_&/#])#([\p{L}\p{N}\p{M}_-]*\p{L}[\p{L}\p{N}\p{M}_-]*)/gu;

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  function formatTime(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = String(sec % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  }

  const videoUrl = (id, t) => `https://www.youtube.com/watch?v=${id}` + (t === undefined ? '' : `&t=${Math.floor(t)}s`);

  function videoIdFromUrl(href) {
    try {
      const u = new URL(href);
      const id = u.pathname === '/watch' ? u.searchParams.get('v') : null;
      return id && VIDEO_ID.test(id) ? id : null;
    } catch { return null; }
  }

  function parseTags(text) {
    return [...new Set([...String(text).matchAll(TAG)].map(m => m[1].toLowerCase()))];
  }

  /** Split note text into plain and tag segments for safe rendering. */
  function segments(text) {
    const out = [];
    let at = 0;
    for (const m of text.matchAll(TAG)) {
      if (m.index > at) out.push({ text: text.slice(at, m.index) });
      out.push({ text: m[0], tag: m[1].toLowerCase() });
      at = m.index + m[0].length;
    }
    if (at < text.length) out.push({ text: text.slice(at) });
    return out;
  }

  /** "question :: answer" makes a flashcard. Spaces are required so std::vector stays a plain note. */
  function parseCard(text) {
    const m = /^([\s\S]+?)\s+::\s+([\s\S]+)$/.exec(String(text).replace(TAG, '').trim());
    return m ? { q: m[1].trim(), a: m[2].trim() } : null;
  }

  function matches(note, query, tag) {
    if (tag && !note.tags.includes(tag)) return false;
    const hay = note.text.toLowerCase();
    return String(query || '').toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
  }

  /** Words may match the title, the channel, or the note itself. Videos with no matching notes drop out. */
  function filterVideos(videos, query, tag) {
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    return videos.map(v => {
      const title = `${v.title} ${v.channel}`.toLowerCase();
      const rest = words.filter(w => !title.includes(w)).join(' ');
      return { ...v, notes: v.notes.filter(n => matches(n, rest, tag)) };
    }).filter(v => v.notes.length);
  }

  const byTime = (a, b) => a.t - b.t || a.createdAt - b.createdAt;

  const isDue = (note, now = Date.now()) => !!parseCard(note.text) && (note.srs?.due ?? 0) <= now;

  /** Small spaced-repetition schedule: again = 10 min, good = x2.3, easy = x3.5, capped at a year. */
  function grade(srs, answer, now = Date.now()) {
    const prev = srs?.interval || 0;
    if (answer === 'again') return { interval: 0, due: now + 600000, reps: 0 };
    const interval = Math.min(365, answer === 'easy' ? Math.max(4, Math.round(prev * 3.5)) : Math.max(1, Math.round(prev * 2.3)));
    return { interval, due: now + interval * DAY, reps: (srs?.reps || 0) + 1 };
  }

  const finite = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback);

  /** Whitelist fields. Everything stored, typed or imported, goes through here. Returns null when unusable. */
  function cleanNote(n) {
    if (!n || typeof n !== 'object' || !NOTE_ID.test(n.id) || finite(n.t, -1) < 0) return null;
    const now = Date.now();
    const text = String(n.text ?? '').slice(0, MAX_TEXT).trim();
    const note = { id: n.id, t: n.t, text, tags: parseTags(text), createdAt: finite(n.createdAt, now), updatedAt: finite(n.updatedAt, now) };
    if (n.img) note.img = true;
    if (n.srs && parseCard(text)) {
      note.srs = { interval: finite(n.srs.interval, 0), due: finite(n.srs.due, 0), reps: finite(n.srs.reps, 0) };
    }
    return note;
  }

  function cleanVideo(v) {
    if (!v || typeof v !== 'object' || !VIDEO_ID.test(v.id)) return null;
    return {
      id: v.id,
      title: String(v.title || 'Untitled video').slice(0, 300),
      channel: String(v.channel || '').slice(0, 200),
      duration: finite(v.duration, 0),
      updatedAt: finite(v.updatedAt, Date.now()),
      notes: (Array.isArray(v.notes) ? v.notes : []).map(cleanNote).filter(Boolean).sort(byTime),
    };
  }

  /** Merge a backup into existing notes. The most recently edited copy of each note wins. */
  function mergeVideo(current, incoming) {
    if (!current) return incoming;
    const notes = new Map(current.notes.map(n => [n.id, n]));
    for (const n of incoming.notes) {
      const old = notes.get(n.id);
      if (!old || n.updatedAt > old.updatedAt) notes.set(n.id, n);
    }
    const newer = incoming.updatedAt > current.updatedAt ? incoming : current;
    return { ...newer, notes: [...notes.values()].sort(byTime) };
  }

  const imageName = (video, note) => `images/${video.id}-${Math.floor(note.t)}s-${note.id}.jpg`;

  function toMarkdown(video, { images = true } = {}) {
    const tags = [...new Set(video.notes.flatMap(n => n.tags))].sort();
    const title = video.title.replace(/\s+/g, ' ');
    const lines = ['---', `title: ${JSON.stringify(title)}`];
    if (video.channel) lines.push(`channel: ${JSON.stringify(video.channel)}`);
    lines.push(`url: ${videoUrl(video.id)}`);
    if (tags.length) lines.push(`tags: [${tags.map(t => JSON.stringify(t)).join(', ')}]`);
    lines.push('---', '', `# ${title}`, '');
    for (const n of video.notes) {
      const body = (n.text || 'Marked moment').replace(/\r?\n/g, '\n  ');
      lines.push(`- **[${formatTime(n.t)}](${videoUrl(video.id, n.t)})** ${body}`);
      if (n.img && images) lines.push('', `  ![Snapshot at ${formatTime(n.t)}](${imageName(video, n)})`, '');
    }
    return lines.join('\n').trimEnd() + '\n';
  }

  /** Tab-separated flashcards for Anki's File > Import. */
  function toAnki(videos) {
    const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\t/g, ' ').replace(/\r?\n/g, '<br>');
    const rows = ['#separator:tab', '#html:true', '#tags column:3'];
    for (const v of videos) for (const n of v.notes) {
      const c = parseCard(n.text);
      if (c) rows.push([esc(c.q), `${esc(c.a)}<br><a href="${videoUrl(v.id, n.t)}">${esc(v.title)} ${formatTime(n.t)}</a>`, n.tags.join(' ')].join('\t'));
    }
    return rows.length > 3 ? rows.join('\n') + '\n' : '';
  }

  const fileName = (title, ext) =>
    (title.replace(/[\\/:*?"<>|#%\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90).replace(/^\.+|[. ]+$/g, '') || 'notes') + '.' + ext;

  function crc32(bytes) {
    let c = ~0;
    for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
    return ~c >>> 0;
  }

  /** Uncompressed zip (JPEGs do not shrink anyway). files: [{ name, data: Uint8Array | string }] */
  function zip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let offset = 0;
    const header = (sig, len, fields) => {
      const v = new DataView(new ArrayBuffer(len));
      v.setUint32(0, sig, true);
      for (const [at, size, val] of fields) size === 2 ? v.setUint16(at, val, true) : v.setUint32(at, val, true);
      return new Uint8Array(v.buffer);
    };
    for (const f of files) {
      const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      const common = at => [[at, 2, 20], [at + 2, 2, 0x800], [at + 8, 2, 0x21], [at + 10, 4, crc], [at + 14, 4, data.length], [at + 18, 4, data.length], [at + 22, 2, name.length]];
      parts.push(header(0x04034b50, 30, common(4)), name, data);
      central.push(header(0x02014b50, 46, [[4, 2, 20], ...common(6), [42, 4, offset]]), name);
      offset += 30 + name.length + data.length;
    }
    const size = central.reduce((n, p) => n + p.length, 0);
    const end = header(0x06054b50, 22, [[8, 2, files.length], [10, 2, files.length], [12, 4, size], [16, 4, offset]]);
    const out = new Uint8Array(offset + size + 22);
    let at = 0;
    for (const p of [...parts, ...central, end]) { out.set(p, at); at += p.length; }
    return out;
  }

  const dataUrlBytes = url => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0));

  /** One .md when there are no images and one video, otherwise a zip. images: { noteId: dataUrl } */
  function markdownFile(videos, images = {}) {
    const files = [], used = new Set();
    for (const v of videos) {
      const notes = v.notes.map(n => (n.img && !images[n.id] ? { ...n, img: false } : n));
      let name = fileName(v.title, 'md');
      if (used.has(name.toLowerCase())) name = fileName(`${v.title.slice(0, 70)} ${v.id}`, 'md');
      used.add(name.toLowerCase());
      files.push({ name, data: toMarkdown({ ...v, notes }) });
      for (const n of notes) if (n.img) files.push({ name: imageName(v, n), data: dataUrlBytes(images[n.id]) });
    }
    if (files.length === 1) return { name: files[0].name, type: 'text/markdown', data: files[0].data };
    return { name: videos.length === 1 ? fileName(videos[0].title, 'zip') : 'sidemark-notes.zip', type: 'application/zip', data: zip(files) };
  }

  const api = {
    DEFAULTS, IMAGE, MAX_TEXT, uid, formatTime, videoUrl, videoIdFromUrl, parseTags, segments, parseCard, matches, filterVideos, byTime,
    isDue, grade, cleanNote, cleanVideo, mergeVideo, toMarkdown, toAnki, fileName, zip, markdownFile,
  };
  root.Sidemark = Object.assign(root.Sidemark || {}, api);
})(globalThis);
