# Cold Read web app

The hi-fi design from `src/Main.dc.html`, ported to React, TypeScript and Vite. It runs in a normal browser with no Claude Design runtime.

## Demo day (one command)

```bash
cd cold-read/web
npm run station
```

This starts the server, the web app and an ngrok tunnel together, then prints a public `https://` address. Open that address on the laptop and pair the phone from the phone icon. The tunnel has a real certificate and works on any network (school Wi-Fi, a phone hotspot, even the phone on mobile data), because neither device needs to reach the other directly. On the phone, ngrok shows a "Visit Site" page the first time: tap it. Ctrl+C stops everything.

When the station page opens it says "Click once to wake". A staff member clicks it once (and allows the camera and microphone the first time). That click is what browsers require before a page may use sound, the camera and speech. After that, nobody clicks: the camera notices when someone stops near the station, she calls out to them, and they answer yes or no out loud, for the invitation and again for consent. The "Begin" and consent buttons stay on screen as a fallback. In dev, press V on the welcome screen to pretend someone walked up.

If the school network blocks ngrok, put the laptop on your phone's hotspot and run the same command.

Needs: ngrok installed and logged in (`ngrok config add-authtoken ...`, done on this laptop), and `cold-read/server/.env` with the Anthropic key.

## Run it (separately)

Two terminals. First the server (card camera and, later, the AI reading):

```bash
cd cold-read/server
npm install
cp .env.example .env     # add your Anthropic API key, or set CARD_RECOGNIZER=mock
npm run dev
```

Then the web app:

```bash
cd cold-read/web
npm install
npm run dev
```

Open https://localhost:5173. The dev server uses a self-signed certificate (phones only allow the camera on secure pages), so the browser warns once; choose to continue. Use Chrome for the best results, because it has the most complete speech recognition and speech synthesis support.

The app still runs without the server. The card camera just stays unpaired and "Place card" uses the prototype's three cards.

## Card camera (phone)

A phone propped above the table reads the real cards as they are laid down.

1. Run the tunnel (`npm run station` does it for you, or `npm run tunnel` next to `npm run dev`).
2. Click the phone icon at the top right of the station. It shows a QR code for the tunnel address.
3. On the phone, scan it, tap Visit Site if ngrok asks, tap Start and allow the camera.
4. On the draw screen the station waits for each card. Lay it face up: the phone notices the picture settle, the card is read, and it appears in its slot. The station moves on by itself.

"Place card" stays as a manual fallback. How it works and the privacy note are in `../server/README.md`.

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run build` | Typecheck and build to `dist/` |
| `npm run preview` | Serve the built app |
| `npm test` | Run the scoring and reading tests |
| `npm run typecheck` | Typecheck only |

In dev mode a small DEV panel sits in the bottom right corner. Use it to jump to any screen. It fills in sample answers when it needs them. It is not included in production builds.

## Where things live

| Path | What it holds |
| --- | --- |
| `src/App.tsx` | Screen flow, timings, back button, sound effects tied to state changes |
| `src/content.ts` | All copy: spoken lines, quiz, archetypes, behaviour wording, cards |
| `src/logic/scoring.ts` | Archetype scoring, Q1-Q4 line, behaviour scoring (pure functions, tested) |
| `src/logic/reading.ts` | The backend seam: `buildReadingContext`, `requestReading`, `AI_SYSTEM_PROMPT` |
| `src/logic/sensors.ts` | Camera and mic permission and sampling, all in the browser |
| `src/logic/vision.ts` | On-device face, hand and pose tracking (MediaPipe, models in `../assets/mediapipe`) |
| `src/logic/behaviorFeatures.ts` | The behaviour maths: one metric per PRD category (pressure-tested in `behaviorFeatures.test.ts`) |
| `src/logic/attention.ts` | Notices who looks like they want a reading (closeness, slowness, facing; tested in `attention.test.ts`) |
| `../assets/audio/voice/` | Her recorded lines (ElevenLabs, made by `../tools/voice/cold_read_voice.py`) with word timings for captions and lip sync. A line with no recording falls back to the browser voice; `voiceClips.test.ts` fails if any spoken line is missing one |
| `src/logic/yesNo.ts` | Spoken yes or no, on-device speech recognition in Chrome |
| `src/components/SensingBadge.tsx` | Corner self-view with face, hands and voice lights |
| `src/logic/voice.ts` | Her voice, word-by-word captions and lip sync |
| `src/logic/nameListener.ts` | Speech recognition for the name screen |
| `src/logic/deck.ts` | All 52 cards: names, themes and meanings for any card drawn |
| `src/logic/tableLink.ts` | Station side of the card camera link |
| `src/phone/` | The card camera page the phone opens (`phone.html`) |
| `src/audio/AudioEngine.ts` | Music loop and sound effects |
| `src/screens/`, `src/components/` | One file per screen, plus shared pieces |
| `../assets/` | Images and audio, served as the public folder |

## Backend seam

At the last card flip the app builds a `ReadingContext` (archetype, quiz answers, observed 1-3 scores, 70/30 weighting, cards) and calls `requestReading(ctx)`.

- When `VITE_READING_API` is not set, it uses the rule-based fortune straight away.
- When it is set, it POSTs the context as JSON to that URL. It expects `{ fortuneText, advice, usedCategories? }` back.
- On any error, a timeout (15 s) or a malformed reply, it falls back to the rule-based fortune. The visitor never sees a failure.

The dev server forwards `/api/*` to `http://localhost:8787`, so a server in `cold-read/server` can run on that port. To use it:

```bash
echo "VITE_READING_API=/api/reading" > .env.local
```

Rules that still apply:

- API keys live only in the server's environment. Never put a key in this folder or in a `VITE_` variable, because those end up in the browser bundle.
- From the visitor's camera and microphone, only the 1-3 behaviour scores leave the browser. The table camera on the phone is the one agreed exception: still frames of the table go to the server to read the cards.

## Changes from the prototype

- The back button stops her speech and pending timers, then properly re-enters the earlier screen. The prototype only swapped the screen.
- Real cards: the card camera reads the drawn cards and they feed the flip screen and the fortune. The prototype always used the same three.
- The reading is requested asynchronously at the last flip, so a slow API never holds up the thanks and reveal sequence.
- All seven behaviour categories are measured on the device. Every formula, threshold and test result is in `../docs/behaviour-scoring.md`. The maths is verified against synthetic signals; the Low/Moderate/High thresholds still need calibrating with 15 to 20 real sessions (steps in that doc).
