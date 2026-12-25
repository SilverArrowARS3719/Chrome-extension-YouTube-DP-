import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../extension/src/core.js';
const S = globalThis.Sidemark;
const note = (o = {}) => S.cleanNote({ id: S.uid(), t: 65.4, text: 'hi', createdAt: 1, updatedAt: 1, ...o });
const video = (notes, o = {}) => ({ id: 'abcdefghijk', title: 'Lecture 1: "Limits"', channel: 'Maths', duration: 600, updatedAt: 1, notes, ...o });

test('time', () => {
  assert.equal(S.formatTime(0), '0:00');
  assert.equal(S.formatTime(65.9), '1:05');
  assert.equal(S.formatTime(3725), '1:02:05');
  assert.equal(S.formatTime(NaN), '0:00');
});
test('video ids', () => {
  assert.equal(S.videoIdFromUrl('https://www.youtube.com/watch?v=abcdefghijk&t=3s'), 'abcdefghijk');
  assert.equal(S.videoIdFromUrl('https://www.youtube.com/feed/library'), null);
  assert.equal(S.videoIdFromUrl('https://www.youtube.com/watch?v=<script>'), null);
});
test('tags', () => {
  assert.deepEqual(S.parseTags('#Exam #exam-2 (#chain_rule) #微积分 #தமிழ்'), ['exam', 'exam-2', 'chain_rule', '微积分', 'தமிழ்']);
  assert.deepEqual(S.parseTags('problem #3, C# and a.com/p#frag ##x'), []);
  assert.equal(S.segments('a #b c').map(s => s.text).join(''), 'a #b c');
});
test('flashcards', () => {
  assert.deepEqual(S.parseCard('What is dy/dx? :: the slope #calc'), { q: 'What is dy/dx?', a: 'the slope' });
  assert.equal(S.parseCard('use std::vector here'), null);
  assert.equal(S.parseCard('empty :: '), null);
});
test('review schedule grows, caps, and resets', () => {
  let s, gaps = [];
  for (let i = 0; i < 12; i++) { s = S.grade(s, 'good', 0); gaps.push(s.interval); }
  assert.deepEqual(gaps.slice(0, 4), [1, 2, 5, 12]);
  assert.equal(gaps.at(-1), 365);
  assert.equal(S.grade(s, 'again', 0).interval, 0);
});
test('search and filters', () => {
  const v = video([note({ text: 'chain rule #exam' }), note({ text: 'product' })]);
  assert.equal(S.filterVideos([v], 'rule chain', null)[0].notes.length, 1);
  assert.equal(S.filterVideos([v], 'limits product', null)[0].notes.length, 1); // title word + note word
  assert.equal(S.filterVideos([v], '', 'exam')[0].notes.length, 1);
  assert.equal(S.filterVideos([v], 'zebra', null).length, 0);
});
test('imported data is validated', () => {
  assert.equal(S.cleanNote({ id: '../x', t: 1 }), null);
  assert.equal(S.cleanNote({ id: 'a', t: 'soon' }), null);
  assert.equal(S.cleanVideo({ id: 'javascript:alert(1)' }), null);
  assert.equal(S.cleanNote({ id: 'a', t: 1, text: 'x', evil: 1 }).evil, undefined);
  assert.ok(!S.IMAGE.test('data:image/svg+xml;base64,AAAA'));
});
test('merge keeps the newest copy of each note', () => {
  const a = video([note({ id: 'a', text: 'new', updatedAt: 9 }), note({ id: 'b' })]);
  const m = S.mergeVideo(a, video([note({ id: 'a', text: 'old', updatedAt: 2 }), note({ id: 'c', t: 1 })]));
  assert.deepEqual(m.notes.map(n => [n.id, n.text]), [['c', 'hi'], ['a', 'new'], ['b', 'hi']]);
});
test('markdown', () => {
  const md = S.toMarkdown(video([note({ text: 'line one\nline two #calc' })]));
  assert.match(md, /^---\ntitle: "Lecture 1: \\"Limits\\""\nchannel: "Maths"\nurl: .*\ntags: \["calc"\]\n---/);
  assert.ok(md.includes('- **[1:05](https://www.youtube.com/watch?v=abcdefghijk&t=65s)** line one\n  line two #calc'));
});
test('anki export escapes html and skips plain notes', () => {
  const out = S.toAnki([video([note({ text: '<b> tag? :: bold #html' }), note()])]);
  assert.ok(out.includes('&lt;b&gt; tag?\tbold<br><a href='));
  assert.equal(out.trim().split('\n').length, 4);
  assert.equal(S.toAnki([video([note()])]), '');
});
test('markdown with snapshots is a zip other tools can open', () => {
  const n = note({ img: true }), f = S.markdownFile([video([n])], { [n.id]: 'data:image/jpeg;base64,/9j/4AAQ' });
  assert.equal(f.type, 'application/zip');
  const path = join(mkdtempSync(join(tmpdir(), 'sm-')), 'x.zip');
  writeFileSync(path, f.data);
  assert.match(execFileSync('unzip', ['-t', path]).toString(), /No errors detected/);
});
test('two videos with one title keep separate files', () => {
  const f = S.markdownFile([video([note()]), video([note()], { id: 'zzzzzzzzzzz' })]);
  assert.equal(f.name, 'sidemark-notes.zip');
  assert.equal(new TextDecoder('latin1').decode(f.data).match(/PK\x01\x02/g).length, 2);
});
