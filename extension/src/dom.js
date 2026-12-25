/* Tiny DOM helpers. Nodes are always built, never parsed from strings: note text cannot become markup,
   and YouTube's Trusted Types policy never gets in the way. */
(function (root) {
  'use strict';
  const PATHS = {
    library: 'M4 5h6v14H4zM10 5h4v14h-4zM15 6l3-1 3 13-3 1z',
    export: 'M12 4v11M8 11l4 4 4-4M5 19h14',
    chevron: 'M7 10l5 5 5-5',
    search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15.5 15.5L20 20',
    camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 10.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    quote: 'M4 6h16v12H4zM7 14h5M14 14h3M7 10h3M12 10h5',
    edit: 'M5 19l1-4L16 5l3 3L9 18z',
    trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
    print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
    close: 'M6 6l12 12M18 6L6 18',
  };

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
    return el;
  }

  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'icon');
    p.setAttribute('d', PATHS[name]);
    svg.append(p);
    return svg;
  }

  const iconButton = (name, label, onclick, props) =>
    h('button', { type: 'button', class: 'ib', title: label, 'aria-label': label, onclick, ...props }, icon(name));

  /** Note text with tags as buttons. Flashcards show the answer on its own line. */
  function noteText(text, onTag) {
    const split = root.Sidemark.parseCard(text) && /\s+::\s+/.exec(text);
    if (split) return [...noteText(text.slice(0, split.index), onTag), h('span', { class: 'answer' }, noteText(text.slice(split.index + split[0].length), onTag))];
    return root.Sidemark.segments(text).map(s => (s.tag
      ? h('button', { type: 'button', class: 'tag', title: `Show notes tagged ${s.text}`, onclick: e => { e.stopPropagation(); onTag(s.tag); } }, s.text)
      : s.text));
  }

  function download({ name, type, data }) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = h('a', { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function send(op, payload) {
    let res;
    try { res = await chrome.runtime.sendMessage({ ...payload, op }); } catch (err) {
      if (!chrome.runtime?.id || /context invalidated/i.test(err?.message)) throw new Error('Sidemark was updated. Copy any unsaved text, then reload this page.');
      throw err;
    }
    if (!res?.ok) throw new Error(res?.error || 'Sidemark did not respond. Reload the page and try again.');
    return res.result;
  }

  async function loadImages(notes) {
    const keys = notes.filter(n => n.img).map(n => 'img:' + n.id);
    const got = keys.length ? await chrome.storage.local.get(keys) : {};
    return Object.fromEntries(Object.entries(got).map(([k, v]) => [k.slice(4), v]));
  }

  Object.assign(root.Sidemark, { h, icon, iconButton, noteText, download, send, loadImages });
})(globalThis);
