# Cold Read: orientation for Claude Code

Read `README.md` in full before doing anything. It is the complete handoff: what the project is, every screen, all scoring rules, the backend seam, the asset map, known gaps and the design decisions the owner (Jaydon) wants kept.

Fast facts:
- The whole app is `src/Main.dc.html`: a Claude Design "Design Component" page (markup + CSS + JS in one file). It needs the Claude Design runtime (`./support.js`, not included), so it does not open in a plain browser. README section 3 explains the format; section 14 explains how to port it.
- Assets are referenced as `/_blob/<id>`. `assets/asset-map.json` maps every id to a local file. `python3 tools/localize_assets.py` writes `src/Main.local.html` with local paths.
- Requirements: `docs/requirements/01-PRD-v1.1-personality-fortune-experience.txt` (plus three short supplements). They are the source of truth for scoring and fortune rules.
- Backend work starts at `buildReadingContext()` / `generateReading()` and `AI_SYSTEM_PROMPT` in `src/Main.dc.html` (README section 7 and 13).
- Live prototype: https://claude.ai/artifact/WeoL8auMJjEAv71kcYu1aN (append `#play-15dd8cd198dd` to play full screen).

Rules:
- No API keys or secrets in frontend code or in this repo. Keys live in server environment variables.
- Camera and microphone data must stay in the browser; only the 1-3 scores may leave it.
- Do not reintroduce rings, glows or shadows around the crystal ball, and do not undo the other choices in README section 15 without asking.
- Writing style for UI copy and docs: plain and direct, no em dashes, sentence-case headings.
