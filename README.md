# Pocket Bug Reporter

A one-tap bug button for game builds and phone tests. It is one file: [bug-reporter.js](bug-reporter.js). The demo page is [bug-report-demo.html](bug-report-demo.html).

Live demo: https://michaellearns30-ship-it.github.io/pocket-bug-reporter/

## Add it to any page

Put this line in the page, just before `</body>`:

```html
<script src="https://michaellearns30-ship-it.github.io/pocket-bug-reporter/bug-reporter.js" data-game="My Game"></script>
```

`data-game` is the game name saved with each report. Leave it out to save the page URL instead.

The bug button shows in the bottom-right corner. Tap it. It takes a picture, then opens a small message box. Pick a type, type a note, and tap **Send**. The box says **Sent** only when Supabase accepts the save. If the save fails, it says **Not sent:** and the reason.

The full code is in [bug-reporter.js](bug-reporter.js). To try it on a phone, open the live demo above and tap the bug button.

## What is saved

Each report goes into the Workshop Supabase project, table `workshop_ledger`, row `bug-reports`, column `data`:

```json
{
  "reports": [
    {
      "at": "2026-12-18T02:00:00.000Z",
      "type": "Bug",
      "message": "The jump stops working after two rooftops.",
      "game": "Rooftop Rush",
      "url": "https://example.com/game.html",
      "shot": "data:image/jpeg;base64,..."
    }
  ]
}
```

Newest is first. The list is capped at 50 reports. The reporter reads the row, then inserts or PATCHes it back.

The screenshot is at most 640 px wide and uses JPEG quality 0.6. The reporter tries the largest visible readable `<canvas>` first. If that fails, it builds a small picture of the visible page. If both fail, the message still sends and `shot` is `""`.

## Supabase key

The page uses the publishable key `sb_publishable_rqTZkbcMU_wDP2Gx3bAlGA_93DZvSr8`. It can read, insert, and PATCH the row. It cannot delete. The key is public by design, so do not put private data in this table.

## Limits

- Two phones that send at the same moment can overwrite each other. The row is one JSON value, so there is no atomic append.
- The page picture skips cross-origin images, embedded frames, pseudo-elements, and custom web fonts. It shows the visible part of the page.
- WebGL canvases without `preserveDrawingBuffer` can save a blank picture.
- The page URL is saved too. Do not use this on private pages.
- The demo list reads the same public row, so anyone with the link can see the reports.
