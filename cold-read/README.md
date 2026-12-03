# Cold Read

An AI-styled fortune-telling station. A painted fortune teller talks to the participant, asks eight scenario questions, watches and listens through the camera and microphone while they answer, has them draw three playing cards, and then reveals their personality archetype, a personalized fortune, a piece of advice, and finally exactly what was measured and how it shaped the words.

This folder is the complete handoff of the high-fidelity prototype as of **2 December 2026**. It is written so that Claude Code (or a person) can pick the project up cold. Read this file top to bottom once before changing anything.

---

## Contents

1. [Who, what, where, when, why](#1-who-what-where-when-why)
2. [Folder layout](#2-folder-layout)
3. [How the prototype is built (Claude Design format)](#3-how-the-prototype-is-built-claude-design-format)
4. [The experience, screen by screen](#4-the-experience-screen-by-screen)
5. [Scoring and personalization logic](#5-scoring-and-personalization-logic)
6. [Behavioural sensing (camera and microphone)](#6-behavioural-sensing-camera-and-microphone)
7. [The fortune handoff contract (where the backend plugs in)](#7-the-fortune-handoff-contract-where-the-backend-plugs-in)
8. [Audio: music, sound effects, voice, lip sync](#8-audio-music-sound-effects-voice-lip-sync)
9. [State, handlers and code map](#9-state-handlers-and-code-map)
10. [Assets](#10-assets)
11. [Requirements coverage (PRD vs. prototype)](#11-requirements-coverage-prd-vs-prototype)
12. [Known gaps, bugs and tech debt](#12-known-gaps-bugs-and-tech-debt)
13. [Backend roadmap](#13-backend-roadmap)
14. [Porting to a normal web stack](#14-porting-to-a-normal-web-stack)
15. [Design decisions to preserve](#15-design-decisions-to-preserve)
16. [Security and privacy notes](#16-security-and-privacy-notes)
17. [Glossary](#17-glossary)

---

## 1. Who, what, where, when, why

**Who**
- **Jaydon Wang** (University of Waterloo, Global Business and Digital Arts; WatID `j276wang`; GitHub `CimTook23`). Designed and built this high-fidelity prototype with Claude.
- **Jaydon's GBDA 414 group.** "Cold Read" is the team's group project. The team wrote the product requirements in `docs/requirements/`.
- **The backend engineer (Jaydon's friend).** Receives this handoff to build the server side: the AI-generated fortune, voice, and anything that needs secrets. See [section 13](#13-backend-roadmap).

**What**
- A single-screen interactive web experience (an installation-style "station") that feels like a reading with a mysterious fortune teller.
- Inputs: 8 quiz answers (1 to 5 each), behavioural cues from camera and mic (scored 1 to 3 in 7 categories), and 3 drawn cards (Past, Present, Future).
- Outputs: one of five archetypes, a fortune, one line of advice, a quiz-score reveal and a behavioural-observation reveal.
- It is entertainment and reflection, not psychological assessment and not real prediction (PRD sections 1.4 and 12).

**Where**
- Prototype (this code): a Claude Design canvas artifact, public link https://claude.ai/artifact/WeoL8auMJjEAv71kcYu1aN (artifact slug `f02017a8-1638-43ad-bb98-66320235a23f`). Open it with `#play-15dd8cd198dd` appended to play it full screen.
- The team's separate public build lives at `unlockmdm.github.io/cold-read`. That build is not this file; this prototype is the high-fidelity design target that incorporates user-test feedback.
- Intended setting: a laptop or kiosk with a webcam and microphone, Chrome recommended (speech recognition and speech synthesis behave best there).

**When**
- Course: GBDA 414, Fall 2026 term at the University of Waterloo.
- This snapshot: 2 December 2026. The source file in `src/` is identical to the live artifact version `1796249373-b92c`.

**Why**
- Problem (PRD 1.2): traditional fortune telling gives generic predictions that do not feel personal.
- Goal: make the fortune feel personal by combining what people say about themselves (quiz, 70% weight) with how they behave while answering (camera and mic, 30% weight), then be transparent at the end about what was measured. The final two screens deliberately pull back the curtain: "Four answers chose your type" and "What I noticed while you answered".
- The name "Cold Read" refers to cold reading, the technique real fortune tellers use to infer things from body language and speech.

---

## 2. Folder layout

```
cold-read/
├── README.md                     this file
├── CLAUDE.md                     short orientation for Claude Code (points here)
├── src/
│   ├── Main.dc.html              THE ENTIRE APP: markup, CSS and JS in one file (Claude Design format)
│   └── canvas.json               Claude Design canvas index (one artboard, 1440x900, "fill", interactive)
├── assets/
│   ├── asset-map.json            blob id -> local file, role, where it is used (all 39 referenced assets)
│   ├── images/                   34 PNGs, renamed by role (character rig layers, welcome scene, props)
│   ├── audio/                    5 AAC .mp4 files actually used by the app (music + 4 trimmed effects)
│   └── audio-originals/          the untrimmed source MP3s the team supplied
├── docs/
│   ├── requirements/             the team's 4 requirement PDFs plus plain-text extractions
│   │   ├── 01-PRD-v1.1-personality-fortune-experience.(pdf|txt)   main PRD
│   │   ├── 02-quiz-questions.(pdf|txt)                           the 8 questions and options
│   │   ├── 03-archetype-name-update.(pdf|txt)                    old -> new archetype names
│   │   └── 04-behavioural-observation-guide.(pdf|txt)            1-3 scoring guide, wording table, 70/30 rule, flow
│   └── spoken-lines.json         every pre-recorded line she speaks, with ids (copied from tools/voice)
└── tools/
    ├── localize_assets.py        rewrites /_blob/<id> URLs in the source to the local asset files
    └── voice/                    ElevenLabs voice generation (not yet run, see section 8)
        ├── cold_read_voice.py            Python version (stdlib only)
        ├── cold_read_voice.ps1           PowerShell version (Windows, no Python needed)
        └── Make Cold Read voice.bat      double-click launcher for the PowerShell version
```

Line numbers quoted in this README refer to `src/Main.dc.html`.

---

## 3. How the prototype is built (Claude Design format)

The app is one Claude Design "Design Component" page. It is plain HTML plus a small templating layer, run by a runtime script (`./support.js`) that only exists inside Claude Design. **Opening `src/Main.dc.html` directly in a browser will not work**: the runtime is not included, and assets are referenced by Claude Design blob URLs (`/_blob/<32-hex id>`). Run `python3 tools/localize_assets.py` to get `src/Main.local.html` with local asset paths for porting work.

File anatomy:

| Lines | Part | Notes |
|---|---|---|
| 1-8 | `<head>` | Only `<script src="./support.js">` (the runtime). |
| 9 | `<x-dc>` | Root of the templated UI. |
| 10-487 | `<helmet><style>` | All CSS: variables, every keyframe animation, every component style. |
| ~490-505 | DEV panel | Screen-jump `<select>` and "Skip" button, bottom-right. Temporary, remove before shipping. |
| 511-600 | Full-screen layers and overlays | Card-table background, crystal-ball cloud background, fortune hands, draw hands, curtain wipe, cloud wipe, ball zoom. |
| 601 | `<header>` | Back button, "Cold Read" wordmark, sound toggle. |
| 625-1028 | Screens | One `<sc-if>` block per screen (see section 4). |
| 1030-2382 | `<script type="text/x-dc" data-dc-script>` | `class Component extends DCLogic`, all logic. |

Templating rules you need to read the markup:
- `{{name}}` inserts a value returned by `renderVals()`. It is a lookup, never an expression (`{{a.b}}` dotted lookups are allowed). `{{!flag}}` negation is used in a few places.
- `<sc-if value="{{flag}}" hint-placeholder-val="{{false}}">` renders its children only when `flag` is truthy. `hint-placeholder-val` is an editor hint, ignore it.
- `<sc-for list="{{items}}" as="item" hint-placeholder-count="5">` repeats its children per array item; inside, `{{item.field}}`.
- Event attributes like `onClick="{{handler}}"`, `onInput`, `onChange` bind functions returned by `renderVals()`.
- `class Component extends DCLogic` works like a tiny React class: `this.state`, `this.setState(patch)` (re-renders), `this.props`, and `renderVals()` returns a flat object of values and handlers. Class fields (`QUIZ = [...]`) are used for constants.
- No imports, no build step. Inline `style="..."` with holes is how per-element dynamic styling is done.

Two quirks discovered in this environment (they shaped the code):
- `{{bindings}}` inside SVG text (`<text>`, `<tspan>`, `<textPath>`) never resolve, and `href`/`xlink:href` attributes are stripped. That is why the orbiting 3D text is built from HTML `<span>`s with CSS 3D transforms instead of SVG `textPath`.
- An element using the shared `.fade-block` entrance animation must not rely on a static `transform` for positioning, because the animation's own `transform` overrides it. Those elements are positioned with `left/top/right/inset` instead.

---

## 4. The experience, screen by screen

Screen ids, in order (`SCREEN_ORDER`, line 1866):
`welcome → approach → consent → name → questions → draw → flip → thanks → readingIntro → fortune → reveal → type → goodbye`, then "Start over" (or 15 s of quiet) returns to `welcome` and clears everything.

| # | Screen id | What the participant sees | What happens in code | Sound |
|---|---|---|---|---|
| 1 | `welcome` | Layered painted night sky with parallax clouds and the seated fortune teller. Title "Come closer", a four-step strip (8 questions, 3 playing cards, your fortune, how I did it), button "Begin your reading". | The camera notices an interested passer-by and she invites them; a spoken yes (or the button) starts the reading. She always says "You there. Yes, you. Would you like me to read your fortune in the cards?" After a reading she waits 15 s before inviting someone who is still there (less if they walk away); after "Start over" she invites them straight away. | Whoosh on the zoom. |
| 2 | `approach` (664 rig) | Close-up oracle rig appears (layered character with swaying hair, floating hands, blinking, moving third-eye iris). | Transitional, no input. | |
| 3 | `consent` | She first says `HOW_IT_WORKS` (eight questions, three cards, the fortune, then how she did it) while the four-step strip shows under her caption. Then `CONSENT_INTRO` asks to watch and listen. Choices "Yes" / "No thanks". | Spoken yes/no or the buttons. Coming back from the name screen skips the explanation. | Voice + lip sync. |
| 4 | `name` (697) | She asks for their name. Text field that also fills from speech recognition automatically. | `_startNameRecognition` (1310) runs Web Speech API continuously until the participant types or leaves. The name is collected but not used later (see section 12). | Voice. |
| 5 | `questions` (729) | Oracle rig, question spoken and captioned, five answer buttons, an arc of 8 stars showing progress. | `go_questions` (2185) resets answers, starts sensors if consented. Each answer (`pick`, 1940) records the 1-5 value and the response time, then speaks the next question. After Q8: cloud wipe to `draw`. | Voice, click. Cloud wipe whoosh. |
| 6 | `draw` (769) | Card-table background; her hands part from centre toward the corners; a 3-slot carousel (Past, Present, Future). Instruction: "Draw a card from the deck and lay it face up under the camera." Button "Place card →". | `placeCard` (2296) advances `cardStep` 0→1→2, then goes to `flip`. **No real card recognition:** the three cards are fixed in `CARDS` (1902). | Rotate sound per card. |
| 7 | `flip` (852) | Three face-down cards. "Turn the next card →" flips one at a time (3D flip); the active card lifts; its meaning text appears. After the third: "What does it mean? →". | `nextCard` (2306): increments `flipIdx`. On the final press: stops sensors, `finalizeBehavior()`, `computeArchetype()`, builds the handoff context and calls `generateReading()`, then cloud wipe to `thanks`. | Flip sound per card. Whoosh on wipe. |
| 8 | `thanks` (716) | She says `THANKS_LINE_1`; the crystal ball grows in between her hands; she says `THANKS_LINE_2` ("Now, see what I see."); the view pushes into the ball. | Chained `speakQuestion` callbacks; `ballZooming` overlay (blurred zoom) covers the screen swap to `readingIntro`. | Voice, whoosh on the ball zoom. |
| 9 | `readingIntro` (906) | "The stars are telling me you are" appears first; ~1.7 s later the archetype name orbits the ball in true 3D (letters wrap around the sphere, back letters hidden), and the archetype description sits static on the ball under it. She says only "The stars are telling me you are The Wild Card." (not the description). Auto-advances 4.2 s after she finishes, or "See your fortune →". | Orbit letters from `archetypeOrbitChars` (fixed 3.6° step, ~100 slots). | Soft whoosh as the name starts orbiting. |
| 10 | `fortune` (927) | Fortune-teller hands slide in from both sides. Three "taking in…" phrases orbit the ball one at a time (orbit spins the opposite way to screen 9), each with a matching icon inside the ball at 50% opacity: "Taking in quiz results" + question mark, "Taking in behavior results" + eye, "Taking in the meaning of the cards" + cards. Two quiet seconds. Then the fortune writes itself onto the ball word by word (rise out of blur, no caption box), holds, fades; then the advice writes itself the same way. The ball slowly turns clockwise (one turn per 90 s) while floating. Then "And what did I give away? →". | Entirely CSS-timed from `fortuneSceneVals(reading)` (1448): phrase starts at 2.2 s, each phrase holds 4.5 s with 0.6 s gaps; fortune appears ~22 s in; reading time = words/3 + 3 s, clamped (fortune 7-18 s, advice 4-9 s); 0.2 s per word reveal. Whole scene is roughly 50 s. | Whoosh as hands enter, quiet rotate per phrase, soft whoosh as fortune and advice begin. Silent voice (fortune is not narrated yet). |
| 11 | `reveal` | "Four answers chose your type". Five orbs sized by score, only the winner lit, signed scores below. Under them, a panel shows where the winner's points came from: each of questions 5 to 8, the visitor's answer and the points it gave (`archetypeContributions`, same weights as `computeArchetype`). Button "And what did I notice?". | `goReveal` runs the curtain; she says `REVEAL_LINE`, then auto-advances after 7 s. | Whoosh (curtain), click. |
| 12 | `type` | "What I noticed while you answered". The 70/30 split first. Then three columns by sensor (camera, microphone, timer). Each measurement is a tile with the visitor's own number (for example "Moving 41% of the time", "8.3 seconds per answer"), a Low / Moderate / High scale with a dot where they landed (same cut points as `THRESHOLDS`, see `logic/measures.ts`), and the wording it produced. Tiles the fortune leaned on are marked "Used most". A last panel, "How it all came together", lists every source and what it did, and says whether Claude or the rule-based writer wrote the fortune. "Clues, not conclusions", "Thank you for letting me read you." and "Next". Fits one screen. | Raw numbers come from `Sensors.metrics()` at the end of the flip screen. Left alone for 2 minutes it moves on to the goodbye. | Click. |
| 13 | `goodbye` | Close-up of her. "That's all for now", "Thank you for letting me read your fortune.", then "Start over" and "Nothing was saved." once she has finished speaking. | She says `GOODBYE_LINE`; 15 s later the station clears everything and returns to `welcome`. | Voice. |

Global UI: back button top-left (`backMap` in `renderVals`), "Cold Read" wordmark, sound toggle top-right (mutes music and effects together), a thin progress bar, and the DEV panel bottom-right.

---

## 5. Scoring and personalization logic

All rules come from `docs/requirements/01-PRD...` sections 5 and 6.

**Archetype (questions 5-8 only)**, `computeArchetype` (1375). E = Q5, A = Q6, F = Q7, J = Q8, each 1-5:

| Key | Name | Formula |
|---|---|---|
| `wildcard` | The Wild Card | (E−3) + (A−3) + 0.7·(3−J) |
| `wandering` | The Wandering Mind | (F−3) + (3−J) + 0.3·(3−E) |
| `curious` | The Curious Soul | (3−E) + (3−A) + 0.3·(J−3) |
| `planner` | The Game Planner | (J−3) + (3−F) + 0.7·(A−3) |
| `comfort` | The Comfort Person | (F−3) + (3−A) + 0.5·(3−E) |

Highest score wins; ties go to the earlier archetype in the order above. Old names (in the PRD v1.0 / earlier screens) were Trailblazer, Dreamer, Oracle, Architect, Guardian (see `03-archetype-name-update`). Each archetype in `ARCHETYPES` (1804) has `traits`, `desc`, base `fortune` (verbatim from the PRD) and an `advice` line (written for the prototype; the PRD has no advice text).

**Self-reported personalization (questions 1-4)**, `personalizationSentence` (1392): pick the answer furthest from 3 (ties: lowest question number); add that question's `high` (4-5) or `low` (1-2) sentence from `PERSONALIZATION` (1797). All 3s add nothing.

**Behavioural personalization**, `behaviorThemes` (1411): from the categories that have data, take the two furthest from 2 (ties keep category order), and add a sentence each using the PRD 6.4 words (`BEHAVIOR_META`, 1812): "There's a {word} quality moving through you right now." or, for response speed, "Themes of {word} are shaping what's ahead."

**Current fortune** = base fortune + personalization sentence + up to two behaviour sentences, joined with spaces. **Advice** = the archetype's advice line. This is rule-based on purpose; the AI version goes behind the same function (section 7).

---

## 6. Behavioural sensing (camera and microphone)

Implemented in `startSensors` (1241), `sampleTick` (1270), `stopSensors` (1295), `recordResponseTime` (1350), `finalizeBehavior` (1356). Runs only if the participant consented, from the first question until the last card is flipped.

| PRD category | Status | How it is measured now | Score thresholds (1 / 2 / 3) |
|---|---|---|---|
| Body movement | Implemented (rough) | Webcam frame differencing on a 32×24 downscale every 350 ms; average normalized pixel change. | < 0.012 / < 0.03 / ≥ 0.03 |
| Hand movements | **Not implemented** (always `null`) | Needs hand tracking (e.g. ml5.js HandPose or MediaPipe Hands, already used in GBDA 414 workshops). | |
| Facial expressiveness | **Not implemented** (always `null`) | Needs face landmarks (e.g. ml5.js FaceMesh / MediaPipe Face Landmarker) and expression change over time. | |
| Speaking speed | Implemented (rough proxy) | Count of loud-onset events per second from mic RMS (onset = RMS crossing 0.06). | < 0.15 / < 0.4 / ≥ 0.4 onsets/s |
| Speaking volume | Implemented | Average mic RMS. | < 0.03 / < 0.09 / ≥ 0.09 |
| Tone | **Not implemented** (always `null`) | Needs pitch tracking (e.g. autocorrelation or a pitch-detection library) and variance. | |
| Response speed | Implemented | Average time per answer. | > 7 s / > 3 s / ≤ 3 s |

Rules honoured: missing categories are `null` and are skipped everywhere; observations never change the archetype; scores are never stated in the fortune text. Thresholds are untuned guesses and should be calibrated with real sessions. Background music may leak into the mic reading on laptop speakers (browsers usually echo-cancel, but verify).

---

## 7. The fortune handoff contract (where the backend plugs in)

This is the one seam designed for the backend. In `nextCard` (2306), on the final press:

```js
const behav = this.finalizeBehavior();
const archInfo = this.computeArchetype(s.responses);
const reading = this.generateReading(this.buildReadingContext(archetype, s.responses, behav));
// later screens only read reading.fortuneText and reading.advice
```

`buildReadingContext` (1542) returns exactly this shape (PRD 6.6):

```json
{
  "archetype": {
    "key": "wildcard",
    "name": "The Wild Card",
    "baseFortune": "An unexpected opportunity is approaching. Your willingness to take the first step may lead you somewhere exciting.",
    "advice": "Say yes to the thing that scares you a little. That's usually the right one."
  },
  "quizResponses": { "q1": 4, "q2": 3, "q3": 4, "q4": 3, "q5": 5, "q6": 4, "q7": 3, "q8": 2 },
  "behaviorScores": { "bodyMovement": 3, "speakingSpeed": 3, "speakingVolume": 2, "responseSpeed": 1 },
  "weighting": { "quiz": 0.7, "behavior": 0.3 },
  "cards": [
    { "name": "3 of Diamonds", "theme": "financial indecision, a past conflict met head-on" },
    { "name": "10 of Spades", "theme": "an ending that clears the way" },
    { "name": "Ace of Hearts", "theme": "a new beginning in feeling" }
  ]
}
```

`behaviorScores` contains only categories that were actually observed (never `null` entries). `generateReading(context)` (1567) must return:

```json
{ "fortuneText": "2-4 sentences", "advice": "1 sentence" }
```

`AI_SYSTEM_PROMPT` (1511) is the ready-made system prompt for the model, written from the PRD rules (combine categories, 70/30, never state scores, cues are clues, weave in card themes, 2-4 sentences + 1 sentence advice).

What the backend changes: make `generateReading` call the server (it becomes async: show a short wait inside the fortune scene, which already has ~20 s of "taking in…" animation before the fortune appears, so a model call fits inside that window). Keep the rule-based version as the fallback on error or timeout. Nothing upstream or downstream needs to change.

Note: the "type" screen's "Used most" tags and wording effects are computed from the rule-based selection. If the AI writes the fortune, either return which categories it leaned on (suggested extra field: `"usedCategories": ["bodyMovement", "responseSpeed"]`) or keep the rule-based selection for that screen.

---

## 8. Audio: music, sound effects, voice, lip sync

**Shared audio engine** (`_ensureAudio`, 1108): one `AudioContext`, created on the first click or key press (browser autoplay rules), with a gain node for effects. The sound toggle (`toggle_music`) mutes both music and effects; state field `musicOn`.

**Music** (`_startMusic`, 1195): `assets/audio/music-ambient-loop.mp4`, a 20 s swell that fades to silence at both ends. A new copy starts every 16 s (4 s overlap) so there is never a gap. Volume 0.35, 2.5 s fade in.

**Sound effects** (`SFX_FILES` 1101, `playSfx` 1130, `_sfxForPatch` 1155). `this.setState` is wrapped in the constructor so effects fire from state transitions, not from individual buttons:

| Effect | Trigger | Gain |
|---|---|---|
| whoosh | `zooming`, `wiping`, `curtainWiping` or `ballZooming` turning true | 0.8 |
| rotate | `cardStep` changes while on `draw` | 0.7 |
| flip | `flipIdx` increases | 1.6 |
| click | any `<button>` click, unless another effect fired in the same tick | 0.55 |
| scene extras | `readingIntro`: whoosh 0.4 at 1.7 s. `fortune`: whoosh 0.45 at 0.2 s, rotate 0.35 at each phrase start, whoosh 0.5 at fortune start, 0.45 at advice start (times from `fortuneSceneVals`, timers cancelled on screen change) | |

Effects were trimmed of leading/trailing silence and converted to AAC `.mp4` because Claude Design rejects `.mp3` uploads. Originals are in `assets/audio-originals/`.

**Voice (current)**: browser `speechSynthesis` (`speakQuestion`, 1658), female voice picked by name hints (`_getFemaleVoice`, 1586), rate 0.92, pitch 1.18. Captions reveal word by word, synced to `onboundary` events or a fallback timer. `speakQuestion(text, onDone)` calls `onDone` when she finishes, which chains scene beats.

**Voice (planned, ElevenLabs)**: voice id `KCExatSD9BiwkOnmmO8m`, model `eleven_multilingual_v2`. All 18 spoken lines are fixed text (`docs/spoken-lines.json`, about 1,200 characters), so they can be pre-recorded. `tools/voice/` generates one `.mp3` plus one `.json` of per-word timings per line via `POST /v1/text-to-speech/{voice_id}/with-timestamps`, then zips them. The API key is typed at run time and never stored. **This has not been run yet.** Wiring still to do: map each line's text to its clip, play it through the shared `AudioContext`, drive captions and lip sync from the word timings, and fall back to `speechSynthesis` if a clip is missing. Free ElevenLabs plan output is non-commercial and needs attribution ("Voice by ElevenLabs" on the final screen).

**Lip sync** (`VISEME` 1615, `_mouthWord` 1632): three mouth frames stacked on the face, switched by opacity:
- `rest` (closed smile): m, b, p, between words, and when silent.
- `open` (round): a, o, u, w.
- `teeth` (smile with teeth): e, i, y and c d g j k n r s t x z f v l h q.

Each new caption word becomes a run of frames spread over an estimated duration (68 ms per letter, clamped 170-560 ms), ending on `rest`. When real clip timings exist, use each word's `start`/`end` instead of the estimate.

---

## 9. State, handlers and code map

Initial state (constructor, 1032):

| Field | Meaning |
|---|---|
| `screen` | current screen id |
| `qIdx` | current question 0-7 (8 = done) |
| `responses` | 8 answers, `null` until answered |
| `nameValue`, `nameListening`, `micUnsupported` | name screen |
| `wantsSensors` | consent result |
| `cardStep` | draw carousel 0-2 |
| `flipIdx` | cards flipped 0-3 |
| `talking`, `captionWordIdx`, `mouth` | speech, captions, lip sync frame |
| `zooming`, `wiping`, `curtainWiping`, `ballZooming` | transition overlays |
| `thanksStep`, `ballVisible`, `synthesisButtonVisible` | thanks / readingIntro choreography |
| `archetypeKey`, `archetypeScores`, `behav`, `reading` | results |
| `musicOn` | sound toggle |

Code map (line numbers in `src/Main.dc.html`):

| Line | Member | Purpose |
|---|---|---|
| 1032 | `constructor` | state, audio prefetch, first-interaction unlock, click listener, `setState` wrapper |
| 1101-1193 | `SFX_FILES`, `_ensureAudio`, `_decodeSfx`, `playSfx`, `_sceneSfx`, `_sfxForPatch` | sound effects |
| 1195-1240 | `_startMusic`, `_setMusicVolume` | music |
| 1241-1308 | `startSensors`, `sampleTick`, `stopSensors` | camera and mic sampling |
| 1310-1349 | `_startNameRecognition`, `_stopNameRecognition` | speech-to-text for the name |
| 1350-1374 | `recordResponseTime`, `finalizeBehavior` | behaviour scores 1-3 |
| 1375-1435 | `computeArchetype`, `personalizationSentence`, `behaviorThemes` | scoring and rule-based personalization |
| 1436-1510 | `orbitChars`, `fortuneSceneVals` | fortune scene choreography (all timings) |
| 1511-1579 | `AI_SYSTEM_PROMPT`, `buildReadingContext`, `generateReading` | **backend seam** |
| 1580-1614 | `_warmVoices`, `_getFemaleVoice` | browser voice |
| 1615-1657 | `VISEME`, `_setMouth`, `_stopMouth`, `_mouthWord` | lip sync |
| 1658-1764 | `speakQuestion` | speech + captions + `onDone` |
| 1765-1768 | `CONSENT_INTRO`, `NAME_INTRO`, `THANKS_LINE_1/2` | script |
| 1770-1840 | `QUIZ`, `PERSONALIZATION`, `ARCHETYPES`, `BEHAVIOR_META`, `OBS_META` | content data |
| 1841-1862 | `BEHAVIOR_CLAIM`, `LEVEL_PCT`, `STAR_POS` | first two are dead code from an older behaviour screen; `STAR_POS` places the question-progress stars |
| 1863-1901 | `CARD_LABELS`, `SCREEN_ORDER`, `devSkipTo` | DEV tools (temporary) |
| 1902 | `CARDS` | the three fixed cards |
| 1908-2380 | `renderVals` | every value and handler the markup uses |

---

## 10. Assets

All 39 assets the app references are included and renamed; `assets/asset-map.json` maps each original `/_blob/<id>` URL to its file, role and usage. Summary:

- **Oracle character rig** (`char-00` to `char-15`): 1920×1080 transparent layers stacked in order: background sky, back hair, left/right hair (sway), cloak, two hands (float), head (bob), third-eye white, iris (moves, masked by the eye white), third-eye outline, three mouth frames, blink frame, foreground. Same canvas size, so they align when stacked full-frame with `object-fit: cover`.
- **Welcome scene** (`welcome-00` to `welcome-07`): sky, six parallax clouds, the seated girl.
- **Props and backgrounds**: `crystal-ball.png` (sphere centre at 48.8% x / 45.2% y of the image, not centred; every overlay on the ball is anchored to that point), `card-table-background.png`, `curtain-panel.png` (one leaf, mirrored), `cloud-wipe.png`, `hand-left.png`, `hand-right.png`, `star-dot.png`.
- **Fortune icons**: question mark, eye, cards (drawn at 50% opacity in the ball).
- **Audio**: see section 8.

Card faces and card backs are drawn in CSS, not images.

---

## 11. Requirements coverage (PRD vs. prototype)

| PRD item | Status |
|---|---|
| FR-01 Eight questions, five options valued 1-5 | Done. Answers cannot be changed after picking (each pick advances); the back button returns to earlier screens but the quiz restarts from Q1. |
| FR-02 All eight answered | Done by construction (sequential). |
| FR-03 Scoring and tie-break | Done, exact PRD formulas and order. |
| FR-04 Behaviour capture, 1-3 scores, missing ignored, 70/30 | Partly: 4 of 7 categories measured (section 6). 70/30 is passed as guidance; the rule-based fortune follows it in spirit (one quiz sentence vs. up to two short behaviour sentences). |
| FR-05 Fortune inputs separated | Done (`buildReadingContext`). |
| FR-06 Archetype + description for reveal | Done (`readingIntro`). |
| FR-07 Restart clears everything | Done ("Finish & erase"). |
| FR-08 Share results | Not done (Could-have). |
| Flow order (PRD 2.1) | Changed on purpose: PRD reveals the archetype (step 6) before the card pull (step 7). The prototype pulls cards first and reveals the archetype afterwards, inside the crystal ball, so the reveal and fortune read as one continuous reading. |
| 8.3 Accessibility | Buttons are real buttons, captions shown for all speech, `sr-only` text for animated content, `prefers-reduced-motion` handled in the fortune scene. Not audited end to end. |
| 8.4 Privacy | Nothing is stored or sent anywhere; camera and mic stop at the last card; "Saved: nothing" shown at the end. |
| 9 Metrics | Not instrumented. |
| Future: AI fortunes | Seam and system prompt ready; backend not built. |

---

## 12. Known gaps, bugs and tech debt

1. **Cards are fixed.** The instruction asks people to lay a real card under the camera, but nothing detects it; `CARDS` always gives 3 of Diamonds, 10 of Spades, Ace of Hearts. Options: detect cards with the camera, let people pick from an on-screen deck, or shuffle randomly.
2. **Three behaviour categories are missing** (hand movement, facial expressiveness, tone) and the other thresholds are untuned.
3. **Fortune text is template-based** and can repeat structure (two "There's a … quality moving through you right now." sentences in a row). The AI backend fixes this.
4. **The participant's name is captured but never used.** Either use it (she could greet them) or drop the screen (the PRD says no personal info should be required).
5. **The fortune and advice are not spoken.** Only the 18 scripted lines are voiced.
6. **ElevenLabs clips not generated or wired** (section 8).
7. **DEV panel and `devSkipTo`** (lines ~490-505, 1866-1901, `devScreens`/`devSkipNext`/`devJump` in `renderVals`) must be removed before shipping. `devSkipTo` fills unanswered questions with sample answers `[4,3,4,3,5,4,3,2]` and sample behaviour scores; this only affects DEV jumps.
8. **Dead code**: `BEHAVIOR_CLAIM`, `LEVEL_PCT`, `behaviorRows`, `talkAnim`, the `talkFlap` keyframe, `archetypeRows[].pct`/`name`, and some `.cmp-*` CSS from the old behaviour screen.
9. **Untested in a full real run since the latest audio and lip-sync changes**: verify on a real laptop with camera, mic and speakers.
10. **Claude Design lock-in**: the app only runs inside Claude Design until it is ported (section 14). Whether a Claude Design page may call an external backend has not been tested.

---

## 13. Backend roadmap

Suggested order of work for the backend engineer:

1. **Port the frontend** to a normal stack you control (section 14) and host it (Vercel, Netlify, or GitHub Pages plus a separate API). This removes the Claude Design dependency and lets the page call your API.
2. **`POST /api/reading`**: body = the context object in section 7; response = `{ fortuneText, advice, usedCategories? }`. Server calls an LLM with `AI_SYSTEM_PROMPT` and the context. Requirements: 2-4 sentence fortune, 1 sentence advice, never mention scores or numbers, weave in the three card themes, keep the archetype's base fortune meaning, respond in under ~15 s (the fortune scene gives about 20 s of cover). Validate output length and fall back to the rule-based text on any failure.
3. **Voice**: either pre-generated clips (no backend needed; run `tools/voice/`) or, if the fortune must be read aloud live, `GET /api/tts-token` that mints a short-lived ElevenLabs single-use token (never expose the long-lived key to the browser), or `POST /api/tts` that proxies text to speech with timestamps.
4. **Optional**: card detection, the three missing behaviour categories (in the browser is fine and keeps video off the server), anonymous metrics for PRD section 9 (completion rate, time, rating), share card (FR-08).

Environment variables to expect: `LLM_API_KEY` (whichever model provider), `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID=KCExatSD9BiwkOnmmO8m`. Keep all keys server-side.

Privacy constraints to keep: no raw audio or video leaves the browser; send only the 1-3 scores. Store nothing about a participant unless the experience clearly says so (PRD 8.4). The end screen promises "Saved: nothing".

---

## 14. Porting to a normal web stack

Run `python3 tools/localize_assets.py` first so asset paths point at `assets/`. Then translate:

| Claude Design | Plain web equivalent |
|---|---|
| `<helmet><style>…</style></helmet>` | a global stylesheet (copy as is) |
| `{{value}}` in text or attributes | template literal / JSX expression |
| `<sc-if value="{{x}}">` | `{x && (...)}` or conditional render |
| `<sc-for list="{{items}}" as="it">` | `items.map(it => ...)` |
| `onClick="{{handler}}"` | `onClick={handler}` |
| `class Component extends DCLogic` with `state`, `setState`, `renderVals()` | a React class component (closest), or a component whose render reads the values `renderVals()` returns |
| `/_blob/<id>` | files in `assets/` (via `asset-map.json`) |

The logic in the `<script>` block is framework-independent JavaScript and can be moved almost unchanged. Keep the `setState` wrapper behaviour (sound effects react to state transitions). Keep every CSS animation; most timing lives in CSS `animation-delay` values computed in `fortuneSceneVals` and inline styles. Test the port screen by screen against the live artifact link.

---

## 15. Design decisions to preserve

These came from many rounds of feedback. Do not undo them without asking Jaydon.

- **The crystal ball is just the ball.** No rings, rim outlines, glows or box-shadow halos around it, on any screen. (Both `.synthesis-ball` and `.thanks-ball` had shadows removed on request.)
- **Orbiting text is true 3D** (`perspective` + `preserve-3d` + per-letter `rotateY`/`translateZ`), letters tightly packed (fixed 3.6° step) so the name reads at a glance, back-facing letters hidden. Fortune-scene phrases orbit in reverse.
- **Archetype reveal pacing**: lead line first, name and description ~1.7-1.9 s later, description static (not orbiting) and centred on the ball; she speaks the name only, never the description; auto-advance after reading time.
- **Everything on the ball is centred on the sphere (45.2% height), not the image.**
- **Fortune scene**: hands from the sides, three phrases with 50%-opacity icons, two seconds of quiet, fortune then advice written word by word with the caption-style blur rise and no background box, ball turning slowly clockwise.
- **Quiz-score page** follows the orb reference: big serif heading, five bottom-aligned orbs sized by score, only the winner lit. Under the orbs, the winner's points broken down by question.
- **Behaviour page** explains cause and effect (what was noticed → what wording it produced), shows the 70/30 split first, says "clues, not conclusions", and must fit one screen with no scrolling. It shows the measured number and the sensor behind every result.
- **Sound**: click on buttons, rotate on the card carousel, whoosh on every cloud/curtain/zoom transition, flip on card flips; music loops gaplessly and sits under the voice.
- **Writing style for any on-screen copy and docs** (Jaydon's preference): plain, direct, specific; no em dashes; sentence-case headings; no promotional tone.

---

## 16. Security and privacy notes

- **No secrets are in this folder.** The ElevenLabs API key is not included anywhere. A key was pasted into a chat on 2 December 2026; treat it as exposed and **regenerate it in ElevenLabs before use** (Profile → API Keys), then delete the old one.
- Never put any API key in frontend code; the artifact link is public.
- Camera and microphone data stay in the browser and are reduced to a few numbers; streams stop after the last card. Keep it that way.

---

## 17. Glossary

- **Archetype**: one of five personality types assigned from Q5-Q8.
- **Base fortune**: the fixed fortune sentence for each archetype from the PRD.
- **Behavioural observation / behaviour scores**: the 1-3 scores per category from camera and mic.
- **Cartomancy**: fortune telling with playing cards (what the card part of the experience is).
- **Oracle rig**: the layered, animated fortune-teller character built from the `char-*` images.
- **Handoff / reading context**: the object passed from the quiz side to fortune generation (section 7).
- **DC / Design Component**: the Claude Design page format this prototype is written in (section 3).
- **Viseme**: a mouth shape for a group of sounds; here `rest`, `open`, `teeth`.
