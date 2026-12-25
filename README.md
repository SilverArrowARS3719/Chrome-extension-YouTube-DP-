# Sidemark

A Chrome extension for taking timestamped notes beside YouTube videos. Click a note to jump back to its moment. No build step, no dependencies, no servers.

## Install for development

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `extension` folder.
3. Reload any open YouTube tab.

## Use

| Do this | To |
| --- | --- |
| `Alt+N` | Write a note. The video pauses, and Enter saves and resumes |
| `Alt+M` | Mark the moment without stopping |
| `Alt+S` | Write a note with a snapshot of the frame |
| Type `#tag` in a note | Tag it |
| Type `question :: answer` | Make a flashcard for Study |
| Click the toolbar icon | Collapse the panel, or open the library when not on a video |

## Code

| File in `extension/src` | Role |
| --- | --- |
| `core.js` | Pure logic: time, tags, search, review schedule, Markdown, zip, validation |
| `background.js` | The only writer to storage, through one queue, so tabs cannot overwrite each other |
| `content.js`, `panel-css.js` | The panel, the in-player note box, and timeline markers on YouTube |
| `library.*` | Search across videos, Study, settings, backup |
| `print.*` | The page behind Save as PDF |

If YouTube changes its page and something breaks, the selectors to update are in `player`, `videoMeta`, and `place` in `content.js`.

## Test and release

Browser tests need Playwright (`npm install`) and `ffmpeg`. They run the real extension against `tests/watch-page.html`, a local stand-in for YouTube.

```bash
npm test
npm run e2e
npm run screenshots
npm run package
```

`npm run package` writes the zip to upload. Store copy and privacy answers are in `store/listing.md`. After editing `PRIVACY.md`, run `npm run assets`.
