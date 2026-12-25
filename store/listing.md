# Chrome Web Store submission

Copy each field into the [Developer Dashboard](https://chrome.google.com/webstore/devconsole).

## Store listing tab

**Title** (from the manifest): Sidemark: Timestamped Notes for YouTube

**Summary** (from the manifest): Take timestamped notes beside any YouTube video. Click a note to jump back, tag, search, self-test, and export to Markdown or PDF.

**Category**: Education. **Language**: English.

**Description**:

```
Write notes beside any YouTube video. Every note remembers its moment: click it and the video jumps back there.

TAKE NOTES WITHOUT LOSING THE THREAD
• Press Alt+N and type. The video pauses, then resumes when you press Enter.
• Each note is placed a few seconds back, where the idea was said, not where you reacted.
• Press Alt+M to mark a moment without stopping. Fill it in later.
• Press Alt+S to keep the slide or diagram on screen with your note.
• Quote the current caption with one click.
• Works in fullscreen: the note box opens over the video.

FIND IT AGAIN
• Type #tags anywhere in a note, then filter by them.
• Search the notes for one video, or every note you have taken.
• See your notes as ticks on the video timeline.
• The note for the current moment is highlighted as you watch.

REMEMBER IT
• Write a note as "question :: answer" and it becomes a flashcard.
• Study brings cards back at growing intervals.
• Stuck? Rewatch the exact moment that explains the answer.

TAKE IT WITH YOU
• Export to Markdown with snapshots and timestamp links.
• Save as PDF with clickable timestamps.
• Export flashcards to Anki.
• Back up and restore everything as one file.

PRIVATE
No account, servers, analytics, or ads. Your notes stay in your Chrome profile on your device.

The panel follows YouTube's light and dark themes. You can change every shortcut at chrome://extensions/shortcuts.

Sidemark is an independent project. It is not affiliated with or endorsed by YouTube or Google. YouTube is a trademark of Google LLC.
```

**Graphics**

| Field | File |
| --- | --- |
| Store icon, 128x128 | `extension/icons/128.png` |
| Screenshots, 1280x800 | `store/screenshots/1` to `5` |
| Small promo tile, 440x280 | `store/screenshots/promo-tile-440x280.png` |

## Privacy tab

**Single purpose**: Take, review, and export timestamped notes on YouTube videos.

**storage**: Saves the user's notes, tags, review dates, and settings on their device.

**unlimitedStorage**: Users can attach video frame snapshots to notes. A term of lectures can exceed the default 10 MB limit.

**Host access, www.youtube.com**: Shows the notes panel beside the video, reads the playback position, title, and channel to label notes, and moves playback when a note is clicked. The extension runs on no other site.

**Remote code**: No.

**Data usage**: Tick no data types, because nothing is sent off the user's device. Tick all three certifications.

**Privacy policy URL**: A public page containing `PRIVACY.md`. `extension/src/privacy.html` is a ready-made single file to host.

## Notes for the reviewer

```
No login needed. Open any video at youtube.com/watch. The Notes panel appears at the top of the right column. Press Alt+N, type "Test #tag", press Enter, then click the note to jump. The library icon in the panel opens search, study, export, and settings.
```
