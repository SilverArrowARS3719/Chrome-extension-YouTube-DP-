'use strict';
importScripts('core.js');
const S = globalThis.Sidemark;

/* The service worker is the only writer. One queue means two tabs open on the same video cannot
   overwrite each other's notes. Keys: index -> [videoId], v:<videoId> -> video, img:<noteId> -> data URL, settings. */
const store = chrome.storage.local;
let queue = Promise.resolve();
const serial = fn => { const p = queue.then(fn); queue = p.catch(() => {}); return p; };

const readIndex = async () => (await store.get('index')).index || [];
const readVideo = async id => (await store.get('v:' + id))['v:' + id];

async function writeVideo(video, extra = {}) {
  const index = await readIndex();
  if (!index.includes(video.id)) index.push(video.id);
  await store.set({ index, ['v:' + video.id]: video, ...extra });
}

async function removeVideo(id) {
  const video = await readVideo(id);
  await store.set({ index: (await readIndex()).filter(v => v !== id) });
  await store.remove(['v:' + id, ...(video?.notes || []).map(n => 'img:' + n.id)]);
}

const writes = {
  async saveNote({ video, note, image }) {
    const clean = S.cleanNote(note);
    if (!clean) throw new Error('This note could not be read.');
    const meta = S.cleanVideo({ ...video, notes: [] });
    if (!meta) throw new Error('This video could not be identified.');
    const old = await readVideo(meta.id);
    const extra = {};
    if (image) {
      if (!S.IMAGE.test(image)) throw new Error('This snapshot could not be read.');
      extra['img:' + clean.id] = image;
      clean.img = true;
    }
    const notes = (old?.notes || []).filter(n => n.id !== clean.id).concat(clean).sort(S.byTime);
    await writeVideo({ ...meta, title: video.title ? meta.title : old?.title || meta.title, channel: meta.channel || old?.channel || '', duration: meta.duration || old?.duration || 0, updatedAt: Date.now(), notes }, extra);
    return clean;
  },
  /** Correct the title, channel, or length once YouTube has finished loading them. */
  async updateMeta({ video }) {
    const old = await readVideo(video?.id), meta = S.cleanVideo({ ...video, notes: [] });
    if (!old || !meta) return;
    await store.set({ ['v:' + old.id]: { ...old, title: video.title ? meta.title : old.title, channel: meta.channel || old.channel, duration: meta.duration || old.duration } });
  },
  async deleteNote({ videoId, noteId }) {
    const video = await readVideo(videoId);
    const note = video?.notes.find(n => n.id === noteId);
    if (!note) return null;
    const key = 'img:' + noteId, image = (await store.get(key))[key];
    if (video.notes.length === 1) await removeVideo(videoId);
    else {
      await store.set({ ['v:' + videoId]: { ...video, updatedAt: Date.now(), notes: video.notes.filter(n => n !== note) } });
      if (image) await store.remove(key);
    }
    return { video: { ...video, notes: [] }, note, image }; // everything saveNote needs to undo this
  },
  async gradeNote({ videoId, noteId, answer }) {
    const video = await readVideo(videoId);
    const note = video?.notes.find(n => n.id === noteId);
    if (!note) return null;
    note.srs = S.grade(note.srs, answer);
    note.updatedAt = Date.now();
    await store.set({ ['v:' + videoId]: video });
    return note.srs;
  },
  deleteVideo: ({ videoId }) => removeVideo(videoId),
  async saveSettings({ patch }) {
    const { settings } = await store.get('settings');
    await store.set({ settings: { ...S.DEFAULTS, ...settings, ...patch } });
  },
  async importBackup({ data }) {
    if (data?.app !== 'sidemark' || !Array.isArray(data.videos)) throw new Error('This file is not a Sidemark backup.');
    let count = 0;
    for (const raw of data.videos) {
      const incoming = S.cleanVideo(raw);
      if (!incoming?.notes.length) continue;
      const current = await readVideo(incoming.id);
      const currentById = new Map((current?.notes || []).map(n => [n.id, n]));
      const extra = {};
      for (const n of incoming.notes) {
        const img = data.images?.[n.id], old = currentById.get(n.id);
        if (old && old.updatedAt >= n.updatedAt) continue;
        if (n.img && typeof img === 'string' && S.IMAGE.test(img)) extra['img:' + n.id] = img;
        else if (!old?.img) delete n.img;
      }
      await writeVideo(S.mergeVideo(current, incoming), extra);
      count += incoming.notes.length;
    }
    return count;
  },
  wipe: () => store.clear(),
};

const reads = {
  async allTags() {
    const keys = (await readIndex()).map(id => 'v:' + id);
    const counts = {};
    for (const v of Object.values(keys.length ? await store.get(keys) : {})) for (const n of v.notes) for (const t of n.tags) counts[t] = (counts[t] || 0) + 1;
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  },
  shortcuts: async () => Object.fromEntries((await chrome.commands.getAll()).map(c => [c.name, c.shortcut])),
  openLibrary: () => chrome.tabs.create({ url: chrome.runtime.getURL('src/library.html') }).then(() => true),
  openPrint({ ids, query, tag }) {
    const params = new URLSearchParams({ v: ids.join(','), ...(query && { q: query }), ...(tag && { tag }) });
    return chrome.tabs.create({ url: chrome.runtime.getURL('src/print.html?' + params) }).then(() => true);
  },
};

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : null);
  const write = own(writes, msg?.op), read = own(reads, msg?.op);
  if (!write && !read) return;
  (write ? serial(() => write(msg)) : Promise.resolve(read(msg)))
    .then(result => reply({ ok: true, result }), err => reply({ ok: false, error: err?.message || String(err) }));
  return true;
});

const toTab = (tab, msg) => (tab?.id ? chrome.tabs.sendMessage(tab.id, msg).catch(() => null) : Promise.resolve(null));

chrome.commands.onCommand.addListener((command, tab) => { toTab(tab, { command }); });
chrome.action.onClicked.addListener(async tab => {
  const handled = await toTab(tab, { command: 'toggle-panel' });
  if (!handled) reads.openLibrary();
});
chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === 'install') reads.openLibrary(); });
