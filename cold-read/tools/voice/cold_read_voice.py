#!/usr/bin/env python3
"""
Cold Read: generate the fortune teller's voice lines with ElevenLabs.

What it does
  Sends each of the 42 lines below to ElevenLabs with your voice, then saves
  for each line an .mp3 and a .json with word timings (used to sync the
  on-screen captions to her voice). Everything ends up in one zip:
  cold-read-voice.zip. Upload that zip back into the chat.

How to run (Mac or Windows, Python 3, nothing to install)
  1. Open Terminal in the folder where this file is.
  2. Run:  python3 cold_read_voice.py
     (on Windows:  py cold_read_voice.py)
  3. Paste your ElevenLabs API key when asked. It isn't shown as you type
     and isn't saved anywhere. You can also set it beforehand with
     ELEVENLABS_API_KEY=your_key python3 cold_read_voice.py

Your key stays on your computer: it is only sent to api.elevenlabs.io.
Lines that change per visitor (their name, their cards, their fortune) are
not recorded here: the server speaks them live in the same voice (server/src/tts.ts).
Total text is about 2,250 characters, a small part of the free plan's
10,000 monthly credits.
"""
import base64, getpass, json, os, sys, time, urllib.error, urllib.request, zipfile

VOICE_ID = "KCExatSD9BiwkOnmmO8m"
MODEL_ID = "eleven_multilingual_v2"
# Steady, unhurried delivery with a little expression. Raise "style" for a
# more theatrical read, raise "stability" for a calmer, flatter one.
VOICE_SETTINGS = {"stability": 0.5, "similarity_boost": 0.8, "style": 0.3, "use_speaker_boost": True}

LINES = [
    ("how_it_works", "Here's how it works. I ask you eight quick questions, you draw three playing cards, and I read your fortune from both. At the end, I show you how I did it."),
    ("consent_intro", "While you answer, may I also watch and listen? It helps me read you. Nothing is recorded."),
    ("invite_1", "You there. Yes, you. Would you like me to read your fortune in the cards?"),
    ("invite_2", "Ah, I felt you coming. Shall I read your fortune? A few questions and three cards are all I need."),
    ("invite_3", "Come closer, traveller. Would you like the cards to tell your fortune?"),
    ("invite_repeat", "Would you like your fortune told? Just say yes or no."),
    ("invite_decline", "Another time, then. The cards will wait for you."),
    ("consent_repeat", "Sorry, was that a yes or a no?"),
    ("invite_nudge", "Are you sure? It only takes a few minutes, and your cards may surprise you."),
    ("invite_unsure", "No matter. I'll be right here if you change your mind."),
    ("consent_no", "That's alright. Your answers and your cards will be enough."),
    ("fortune_next", "Now, let me show you what shaped your reading."),
    ("greet_no_name", "Nice to meet you."),
    ("draw_past", "This first card is your past."),
    ("draw_present", "Now draw a second card for your present, and lay it face up."),
    ("draw_future", "And one last card, for your future."),
    ("draw_nudge", "Take your time. Lay the card face up where I can see it."),
    ("flip_intro", "Now, let's turn them over, one at a time."),
    ("flip_done", "Let me look closer at what they mean."),
    ("ball_quiz", "First, I take in your answers."),
    ("ball_behavior", "Now, the little things I noticed about you."),
    ("ball_no_behavior", "You kept your camera closed to me, so your answers will speak for you."),
    ("ball_cards", "And now, the meaning of your cards."),
    ("ball_wait", "The mists are still clearing. Just a moment more."),
    ("reveal_line", "And this is how your answers shaped who you are."),
    ("type_line", "And this is what I noticed while you answered. Thank you for letting me read for you."),
    ("goodbye", "That's all for now. Thank you for letting me read your fortune. Nothing about you was saved. Come and see me again sometime."),
    ("name_intro", "Let's get to know you, shall we? What's your name?"),
    ("q1", "You are catching up with a close friend. What do you notice?"),
    ("q2", "You are going out for lunch. What will you wear?"),
    ("q3", "You tell your close friend exciting news. What happens?"),
    ("q4", "You tell a funny story at a social event. How does it go?"),
    ("q5", "You spent hours at the bar. What is next?"),
    ("q6", "Your friends can't decide on where to eat. What do you do?"),
    ("q7", "You are picking a gift for a loved one. What is important?"),
    ("q8", "You have a trip coming up. What do you do?"),
    ("draw_instruction", "Draw a card from the deck and lay it face up under the camera."),
    ("thanks_1", "Thank you for sharing with me. I can see you clearly now."),
    ("thanks_2", "Now, see what I see."),
    ("reveal_wildcard", "The stars are telling me you are The Wild Card."),
    ("reveal_wandering", "The stars are telling me you are The Wandering Mind."),
    ("reveal_curious", "The stars are telling me you are The Curious Soul."),
    ("reveal_planner", "The stars are telling me you are The Game Planner."),
    ("reveal_comfort", "The stars are telling me you are The Comfort Person.")
]

OUT_DIR = "cold-read-voice"


def tts(key, text):
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{VOICE_ID}/with-timestamps?output_format=mp3_44100_128"
    data = json.dumps({"text": text, "model_id": MODEL_ID, "voice_settings": VOICE_SETTINGS}).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST", headers={
        "xi-api-key": key, "Content-Type": "application/json", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read().decode("utf-8"))


def word_timings(text, alignment):
    """Turn per-character timings into per-word start/end times (seconds)."""
    chars = alignment.get("characters") or []
    starts = alignment.get("character_start_times_seconds") or []
    ends = alignment.get("character_end_times_seconds") or []
    words, cur, cur_start, cur_end = [], "", None, None
    for ch, st, en in zip(chars, starts, ends):
        if ch.isspace():
            if cur:
                words.append({"word": cur, "start": round(cur_start, 3), "end": round(cur_end, 3)})
            cur, cur_start = "", None
            continue
        if cur_start is None:
            cur_start = st
        cur += ch
        cur_end = en
    if cur:
        words.append({"word": cur, "start": round(cur_start, 3), "end": round(cur_end, 3)})
    return words


def main():
    key = os.environ.get("ELEVENLABS_API_KEY") or getpass.getpass("ElevenLabs API key: ").strip()
    if not key:
        sys.exit("No API key given.")
    os.makedirs(OUT_DIR, exist_ok=True)
    for i, (line_id, text) in enumerate(LINES, 1):
        mp3_path = os.path.join(OUT_DIR, line_id + ".mp3")
        json_path = os.path.join(OUT_DIR, line_id + ".json")
        if os.path.exists(mp3_path) and os.path.exists(json_path):
            print(f"[{i}/{len(LINES)}] {line_id}: already done, skipping")
            continue
        for attempt in range(3):
            try:
                res = tts(key, text)
                break
            except urllib.error.HTTPError as e:
                msg = e.read().decode("utf-8", "replace")[:300]
                if e.code in (401, 403):
                    sys.exit(f"ElevenLabs refused the key ({e.code}): {msg}")
                if attempt == 2:
                    sys.exit(f"{line_id} failed ({e.code}): {msg}")
                time.sleep(3)
            except urllib.error.URLError as e:
                if attempt == 2:
                    sys.exit(f"{line_id} failed: {e}")
                time.sleep(3)
        with open(mp3_path, "wb") as f:
            f.write(base64.b64decode(res["audio_base64"]))
        align = res.get("alignment") or res.get("normalized_alignment") or {}
        with open(json_path, "w", encoding="utf-8") as f:
            json.dump({"id": line_id, "text": text, "words": word_timings(text, align)}, f, ensure_ascii=False, indent=1)
        print(f"[{i}/{len(LINES)}] {line_id}: saved")
    zip_path = "cold-read-voice.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for name in sorted(os.listdir(OUT_DIR)):
            z.write(os.path.join(OUT_DIR, name), name)
    print(f"\nDone. Upload {zip_path} into the chat.")


if __name__ == "__main__":
    main()
