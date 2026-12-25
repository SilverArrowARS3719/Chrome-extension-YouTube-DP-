import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { launch, seek, now } from './harness.mjs';

let app, page;
const panel = () => page.locator('.sidemark-side');
const box = () => panel().getByRole('textbox', { name: 'Note', exact: true });
const rows = () => panel().locator('li.note');
const add = async (t, text) => { const n = await rows().count(); await seek(page, t); await box().click(); await page.keyboard.type(text); await page.keyboard.press('Enter'); await rows().nth(n).waitFor(); };
const video = async (id = 'deriv000001') => (await app.stored())['v:' + id];
const toast = text => page.locator('.sidemark-toast').getByText(text).waitFor();

before(async () => { app = await launch(); page = await app.watch(); });
after(() => app?.close());

test('typing never reaches YouTube shortcuts', async () => {
  await page.evaluate(() => { leaked.length = 0; });
  await add(65, 'kfm 0123 slope #calculus');
  assert.deepEqual(await page.evaluate(() => leaked), []);
  const v = await video();
  assert.equal(v.title, 'The derivative, from first principles');
  assert.equal(v.channel, 'Northside Maths');
  assert.deepEqual([Math.round(v.notes[0].t), v.notes[0].text, v.notes[0].tags], [65, 'kfm 0123 slope #calculus', ['calculus']]);
});
test('clicking a note jumps the video', async () => {
  await seek(page, 300);
  await rows().first().locator('.text').click({ position: { x: 4, y: 8 } });
  assert.ok(Math.abs(await now(page) - 65) < 2);
});
test('while playing: pauses to type, rewinds the stamp, resumes on save', async () => {
  await seek(page, 200);
  await page.evaluate(() => document.querySelector('video').play());
  await page.waitForTimeout(700);
  await box().click();
  assert.equal(await page.evaluate(() => document.querySelector('video').paused), true);
  const at = await now(page);
  await page.keyboard.type('live #exam');
  await page.keyboard.press('Enter');
  await rows().nth(1).waitFor();
  await page.waitForFunction(() => !document.querySelector('video').paused);
  assert.ok(Math.abs((await video()).notes[1].t - (at - 3)) < 0.6);
});
test('tag suggestions, tag filter, search', async () => {
  await seek(page, 320); await box().click();
  await page.keyboard.type('limit #cal');
  await panel().locator('.suggest .chip').first().waitFor();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await rows().nth(2).waitFor();
  assert.equal((await video()).notes[2].text, 'limit #calculus');
  await panel().locator('.chips .chip', { hasText: '#calculus' }).click();
  assert.equal(await rows().count(), 2);
  await panel().getByRole('searchbox').fill('limit');
  assert.equal(await rows().count(), 1);
  await panel().getByRole('searchbox').fill('');
  await panel().locator('.chips .chip', { hasText: '#calculus' }).click();
  assert.equal(await rows().count(), 3);
});
test('note text is never treated as markup', async () => {
  await add(330, '<img src=x onerror=alert(1)>');
  assert.equal(await panel().locator('li img').count(), 0);
});
test('delete and undo', async () => {
  await rows().nth(3).hover();
  await rows().nth(3).getByRole('button', { name: 'Delete note' }).click();
  await page.waitForFunction(() => document.querySelector('.sidemark-side').shadowRoot.querySelectorAll('li.note').length === 3);
  await page.locator('.sidemark-toast').getByRole('button', { name: 'Undo' }).click();
  await rows().nth(3).waitFor();
});
test('edit text and time', async () => {
  await rows().nth(3).hover();
  await rows().nth(3).getByRole('button', { name: 'Edit note' }).click();
  await panel().getByRole('textbox', { name: 'Edit note' }).fill('Chain rule? :: outside, then inside');
  await panel().locator('.editing').getByRole('button', { name: '5 seconds later' }).click();
  await page.keyboard.press('Tab');
  await panel().locator('.editing').getByRole('button', { name: 'Save' }).click();
  await panel().getByText('Chain rule?').waitFor();
  assert.equal(Math.round((await video()).notes[3].t), 335);
});
test('mark a moment without stopping', async () => {
  await seek(page, 400);
  await page.evaluate(() => document.querySelector('video').play());
  await app.command('mark-moment');
  await toast(/Marked 6:3/);
  assert.equal(await page.evaluate(() => document.querySelector('video').paused), false);
});
test('during an ad, notes keep the lecture time', async () => {
  await seek(page, 420); await page.waitForTimeout(700);
  await page.evaluate(() => { document.getElementById('movie_player').classList.add('ad-showing'); document.querySelector('video').currentTime = 5; });
  await page.waitForTimeout(700);
  const n = (await video()).notes.length;
  await app.command('mark-moment');
  await rows().nth(n).waitFor();
  assert.equal(Math.round((await video()).notes.at(-1).t), 420);
  await page.evaluate(() => document.getElementById('movie_player').classList.remove('ad-showing'));
});
test('caption quote and snapshot', async () => {
  await seek(page, 210); await box().click();
  await panel().getByRole('button', { name: 'Quote the current caption' }).click();
  await panel().getByRole('button', { name: 'Attach a snapshot' }).click();
  await panel().locator('.shot img').waitFor();
  await page.keyboard.press('Enter');
  await panel().locator('li img').waitFor();
  const n = (await video()).notes.find(n => n.img);
  assert.equal(n.text, '“the slope of the tangent line”');
  assert.match((await app.stored())['img:' + n.id], /^data:image\/jpeg;base64,/);
});
test('timeline markers', async () => {
  await page.waitForTimeout(700);
  assert.equal(await page.locator('.sidemark-markers span').count(), (await video()).notes.length);
});
test('fullscreen: composer opens over the player', async () => {
  await seek(page, 500);
  await page.locator('#fs').click();
  await page.waitForFunction(() => document.fullscreenElement);
  await app.command('add-note');
  const over = page.locator('.sidemark-player').getByRole('textbox');
  await over.waitFor();
  await page.keyboard.type('fullscreen note');
  await page.keyboard.press('Enter');
  await toast('Saved at 8:20');
  assert.equal(await page.locator('.sidemark-player').count(), 0);
  await page.evaluate(() => document.exitFullscreen());
});
test('theme follows YouTube live', async () => {
  const bg = () => panel().locator('.panel').evaluate(e => getComputedStyle(e).backgroundColor);
  assert.equal(await bg(), 'rgb(255, 255, 255)');
  await page.evaluate(() => document.documentElement.setAttribute('dark', ''));
  await page.waitForTimeout(50);
  assert.equal(await bg(), 'rgb(15, 15, 15)');
  await page.evaluate(() => document.documentElement.removeAttribute('dark'));
});
test('narrow layout moves the panel below the video', async () => {
  await page.evaluate(() => { document.getElementById('secondary').style.display = 'none'; });
  await page.waitForFunction(() => document.querySelector('.sidemark-side').dataset.place === 'below');
  await page.evaluate(() => { document.getElementById('secondary').style.display = ''; });
  await page.waitForFunction(() => document.querySelector('.sidemark-side').dataset.place === 'side');
});
test('switching video files an unsaved draft under the right video', async () => {
  await seek(page, 100); await box().click();
  await page.keyboard.type('half finished');
  await page.evaluate(() => spa('cells000002', 'Cell respiration in 12 minutes'));
  await panel().getByText('Your notes for this video').or(panel().getByText('to write a note here')).waitFor();
  await add(30, 'Where does glycolysis happen? :: The cytoplasm #biology');
  assert.equal((await video('cells000002')).title, 'Untitled video'); // YouTube still shows the old title here
  await page.waitForTimeout(3200);
  assert.equal((await video('cells000002')).title, 'Cell respiration in 12 minutes');
  assert.ok((await video()).notes.some(n => n.text === 'half finished' && Math.round(n.t) === 100));
});
test('markdown export and copy', async () => {
  await page.goto('https://www.youtube.com/watch?v=deriv000001');
  await rows().first().waitFor();
  await panel().getByRole('button', { name: 'Export notes' }).click();
  await panel().getByRole('button', { name: 'Copy as Markdown' }).click();
  await toast('Copied as Markdown');
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /\*\*\[1:05\]\(https:\/\/www\.youtube\.com\/watch\?v=deriv000001&t=65s\)\*\* kfm/);
  await panel().getByRole('button', { name: 'Export notes' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), panel().getByRole('button', { name: 'Download Markdown' }).click()]);
  assert.equal(dl.suggestedFilename(), 'The derivative, from first principles.zip');
});
test('pdf page', async () => {
  await panel().getByRole('button', { name: 'Export notes' }).click();
  const [print] = await Promise.all([app.ctx.waitForEvent('page'), panel().getByRole('button', { name: 'Save as PDF' }).click()]);
  await print.locator('.note').first().waitFor();
  assert.equal(await print.locator('.note').count(), (await video()).notes.length);
  assert.equal(await print.title(), 'The derivative, from first principles');
  await print.close();
});
test('the PDF has working timestamp links', async () => {
  await app.sw.evaluate(() => serial(() => writes.saveNote({ video: { id: 'multi000003', title: '微积分 மொழி lecture' }, note: { id: 'm1', t: 75, text: '导数是斜率 #数学 மாற்ற விகிதம்' } })));
  const p = await app.ctx.newPage();
  await p.addInitScript(() => { window.print = () => {}; }); // the dialog would block the test
  await p.goto(app.ext('print.html?v=multi000003,deriv000001'));
  await p.locator('article').nth(1).waitFor();
  const pdf = await p.pdf({ preferCSSPageSize: true });
  if (process.env.PDF) writeFileSync(process.env.PDF, pdf);
  assert.ok(pdf.toString('latin1').includes('/URI (https://www.youtube.com/watch?v=multi000003&t=75s)'));
  await p.close();
});
test('library: search, tags, study, backup, restore, wipe', async () => {
  const lib = await app.ctx.newPage();
  await lib.goto(app.ext('library.html'));
  await lib.locator('.video').nth(2).waitFor();
  await lib.getByRole('searchbox').fill('respiration cytoplasm');
  await lib.waitForFunction(() => document.querySelectorAll('.video').length === 1);
  await lib.getByRole('searchbox').fill('');
  await lib.locator('.tags button', { hasText: '#exam' }).click();
  await lib.waitForFunction(() => document.querySelectorAll('.note').length === 1);

  await lib.locator('.top nav').getByRole('link', { name: 'Study' }).click();
  await lib.locator('.q').waitFor();
  assert.equal(await lib.locator('.face .a').count(), 0);
  for (let i = 0; i < 2; i++) { await lib.keyboard.press('Space'); await lib.locator('.face .a').waitFor(); await lib.keyboard.press('2'); await lib.locator('.face .a').waitFor({ state: 'detached' }); }
  await lib.getByText('Nothing is due right now').waitFor();
  assert.equal((await video('cells000002')).notes[0].srs.interval, 1);

  await lib.locator('.top nav').getByRole('link', { name: 'Settings' }).click();
  const [backup] = await Promise.all([lib.waitForEvent('download'), lib.getByRole('button', { name: 'Back up' }).click()]);
  const path = await backup.path(), before = await app.stored();
  lib.on('dialog', d => d.accept());
  await lib.getByRole('button', { name: 'Delete everything' }).click();
  await lib.getByText('Everything was deleted').waitFor();
  assert.deepEqual(await app.stored(), {});
  await lib.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: readFileSync(path) });
  await lib.getByText(/Restored \d+ notes/).waitFor();
  const restored = await app.stored();
  assert.deepEqual(restored['v:deriv000001'].notes, before['v:deriv000001'].notes);
  assert.deepEqual(Object.keys(restored).filter(k => k.startsWith('img:')), Object.keys(before).filter(k => k.startsWith('img:')));
  await lib.close();
});
test('simultaneous writes from many tabs lose nothing', async () => {
  const lib = await app.ctx.newPage();
  await lib.goto(app.ext('library.html'));
  await lib.evaluate(() => Promise.all(Array.from({ length: 40 }, (_, i) => Sidemark.send('saveNote', { video: { id: 'race0000001', title: 'Race' }, note: { id: 'n' + i, t: i, text: 'x' } }))));
  assert.equal((await video('race0000001')).notes.length, 40);
});
test('no page errors, and no requests beyond the watch page itself', () => {
  assert.deepEqual(app.errors, []);
  const own = ['/watch', '/fixture.webm', '/favicon.ico'].map(p => 'https://www.youtube.com' + p);
  assert.deepEqual(app.requests.filter(u => !own.includes(u)), []);
});
