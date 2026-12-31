# Talk Deeper — Couples Conversation Cards

A phone-first conversation card deck for **Couples Communicate**. It is the interactive companion to printable conversation cards: open it on a phone, pass it between you, and keep favourites without printing or cutting.

Suggested price: £6–£8 as a digital download.

## What it does

- Optional first names, used when you pass the phone
- Six decks plus Mix it up: Light & Fun, Deeper, Memories, Our Future, Intimacy & Affection, Repair & Understanding
- 216 original questions, with room to add your own
- Shuffle with no repeats until a deck is finished, then reshuffle
- Favourites, “talk about this again”, and progress per deck
- One card before bed: the same card all day, with a dim evening screen
- Optional turn timer (off, 2 minutes, 5 minutes)
- Works offline after the first visit, and can be added to the home screen
- All data stays in the browser (`localStorage`). Export and import a JSON backup from Settings

There is no account, no server, and no sign-in.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | The card deck |
| `instructions.html` | Buyer guide: open, add to home screen, play |
| `css/app.css` | Styles |
| `js/app.js` | App logic |
| `js/questions.js` | The question decks |
| `fonts/` | Self-hosted Playfair Display and DM Sans |
| `manifest.webmanifest` | Home-screen install |
| `sw.js` | Offline cache |

## Host it

This is a static site. Any host that can serve files over HTTPS will do (HTTPS is required for Add to Home Screen and the service worker).

Local preview:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

Upload the whole folder to your host, keeping the same file paths. Point buyers at `index.html`, and share `instructions.html` in the download notes.

Do not open `index.html` as a `file://` page if you want offline install — service workers need `http://localhost` or HTTPS.

## Fonts

Playfair Display and DM Sans are included under the SIL Open Font License. They are served from this folder, not from an external font service.

## Privacy

Names, progress, favourites, and custom questions never leave the device unless the buyer exports a JSON file.
