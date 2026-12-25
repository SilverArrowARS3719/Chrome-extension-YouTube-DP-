// Regenerates store/screenshots (1280x800) and the promo tile from the real extension running on the local watch page.
import { launch, seek } from '../tests/harness.mjs';
import { readFileSync } from 'node:fs';

const out = name => new URL(`../store/screenshots/${name}.png`, import.meta.url).pathname;
const MATHS = { id: 'deriv000001', title: 'The derivative, from first principles', channel: 'Northside Maths', duration: 600 };
const BIO = { id: 'cells000002', title: 'Cell respiration in 12 minutes', channel: 'Open Biology', duration: 720 };
const NOTES = [
  [BIO, 95, 'Where does glycolysis happen? :: In the cytoplasm, outside the mitochondria #biology #exam'],
  [BIO, 312, 'Krebs cycle: 2 ATP, 6 NADH, 2 FADH₂ per glucose #biology'],
  [BIO, 540, ''],
  [MATHS, 42, 'Average change over an interval is easy. The question is change at one instant #limits'],
  [MATHS, 214, 'The tangent is what the secant becomes as h shrinks #limits', true],
  [MATHS, 331, 'What does f′(x) measure? :: The slope of the tangent line at x #exam'],
  [MATHS, 468, 'Chain rule order: outside first, then inside. Lost marks on this last test #exam #chain-rule'],
  [MATHS, 512, ''],
];

async function seed(app) {
  const lib = await app.ctx.newPage(), watch = await app.watch();
  await lib.goto(app.ext('library.html'));
  for (const [i, [video, t, text, shot]] of NOTES.entries()) {
    let image;
    if (shot) { await seek(watch, t); image = await watch.evaluate(() => { const v = document.querySelector('video'), c = document.createElement('canvas'); c.width = 960; c.height = 540; c.getContext('2d').drawImage(v, 0, 0, 960, 540); return c.toDataURL('image/jpeg', 0.85); }); }
    await lib.evaluate(a => Sidemark.send('saveNote', a), { video, note: { id: 'seed' + i, t, text }, image });
  }
  await lib.close();
  return watch;
}

async function shots(dark) {
  const app = await launch({ dark });
  const page = await seed(app), note = page.locator('.sidemark-side').getByRole('textbox', { name: 'Note', exact: true });
  await page.mouse.move(5, 700);
  if (!dark) {
    await seek(page, 335); await page.waitForTimeout(700);
    await page.screenshot({ path: out('1-notes-beside-the-video') });

    await page.locator('#fs').click();
    await page.waitForFunction(() => document.fullscreenElement);
    await seek(page, 470);
    await page.evaluate(() => document.querySelector('.caps').remove());
    await app.command('add-note');
    await page.locator('.sidemark-player textarea').waitFor();
    await page.keyboard.type('Inner derivative goes last. Redo question 4 #chain-rule');
    await page.waitForTimeout(500);
    await page.screenshot({ path: out('3-fullscreen-capture') });
    await page.keyboard.press('Escape');

    const lib = await app.ctx.newPage();
    await lib.goto(app.ext('library.html'));
    await lib.locator('.text img').waitFor();
    await lib.screenshot({ path: out('4-library') });
    await lib.setViewportSize({ width: 440, height: 280 });
    const icon = readFileSync(new URL('./icon.svg', import.meta.url), 'utf8').replace('<svg', '<svg width="84"');
    await lib.goto('about:blank');
    await lib.setContent(`<body style="margin:0;height:280px;box-sizing:border-box;padding:36px;background:#141a05;color:#f4f7ea;font:700 32px/1.15 Roboto,Arial,sans-serif;display:flex;flex-direction:column;justify-content:space-between">${icon}<div>Notes that take you back to the moment</div></body>`);
    await lib.screenshot({ path: out('promo-tile-440x280') });
  } else {
    await seek(page, 334);
    await note.click();
    await page.keyboard.type('Limit definition: h goes to 0, never equals 0 #li');
    await page.locator('.sidemark-side .suggest .chip').first().waitFor();
    await page.waitForTimeout(500);
    await page.screenshot({ path: out('2-dark-mode-tags') });
    const lib = await app.ctx.newPage();
    await lib.goto(app.ext('library.html#study'));
    await lib.locator('.q').waitFor();
    await lib.keyboard.press('Space');
    await lib.locator('.face .a').waitFor();
    await lib.screenshot({ path: out('5-study') });
  }
  await app.close();
}
await Promise.all([shots(false), shots(true)]);
