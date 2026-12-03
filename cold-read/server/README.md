# Cold Read server

The backend for the station. Today it does one job: it links a phone that watches the table to the station, and reads the playing cards the phone sees.

## Run it

```bash
cd cold-read/server
npm install
cp .env.example .env     # then put your Anthropic API key in .env
npm run dev
```

It listens on `127.0.0.1:8787`. The web app's dev server forwards `/api` to it, so start both (see `../web/README.md`).

To try the whole flow without a key, set `CARD_RECOGNIZER=mock` in `.env`. Each scan then returns a random card that has not been drawn yet.

## How card reading works

1. The station shows a QR code (phone icon, top right). The phone opens the card camera page from it, over the same Wi-Fi.
2. Station and phone join the same session over a WebSocket. When the station reaches a card slot, it tells the server which slot it is waiting for and which cards are already down.
3. The phone watches the live camera. When the picture moves and then settles (a card was laid down), it sends one still frame to `POST /api/card/scan`. It sends nothing while the station is not waiting for a card.
4. The server asks Claude which face-up cards are in the frame, picks the first one not already drawn and pushes it to the station. The station shows it in the slot and moves on.

| Endpoint | What it does |
| --- | --- |
| `GET /api/health` | `{ ok, recognizer }` |
| `GET /api/lan` | This machine's LAN addresses, for the pairing link |
| `POST /api/card/scan` | `{ session, image }` (base64 JPEG). Replies `card`, `none`, `idle`, `busy` or `error` |
| `WS /api/ws?session=&role=station\|phone` | Pairing and live updates |

## Settings (`.env`)

| Variable | Default | Meaning |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | none | Credential for Claude. Never commit it. |
| `CARD_RECOGNIZER` | `claude` | `claude` or `mock` |
| `CARD_MODEL` | `claude-opus-5-5` | Model used to read cards |
| `PORT` | `8787` | Port to listen on |

Card reading uses low effort to keep replies quick, and server-side fallbacks are on, so a declined request is retried on a fallback model.

## Privacy

The project rule is that camera data stays in the browser. The table camera is the one agreed exception: still frames of the table are sent to Claude to read the cards. They are held in memory for that one request and never saved or logged. The visitor's own camera and microphone are untouched by this and still never leave the browser.

The phone only sends frames while the station is waiting for a card, and only when the picture has just changed, so an empty table costs almost nothing.
