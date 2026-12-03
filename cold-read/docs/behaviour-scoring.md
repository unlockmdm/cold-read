# How Cold Read scores behaviour

This explains every calculation behind the "What I noticed" screen and the
30% of the fortune that comes from the camera and microphone. The source of
truth for the rules is PRD section 6.3 and guide 04
(`docs/requirements/04-behavioural-observation-guide.txt`). The code is
`web/src/logic/behaviorFeatures.ts` (the maths), `web/src/logic/sensors.ts`
(the browser side) and `web/src/logic/scoring.ts` (the 1-3 cut).

## The whole chain at a glance

1. **Consent.** On the consent screen, "Yes" asks the browser for the camera
   and microphone straight away, so the browser's permission prompt appears
   at that moment. "No", a blocked prompt or a missing device means every
   camera and mic category is "not picked up" and the fortune comes from the
   answers alone.
2. **Observation window.** Sampling runs from the first question until the
   last card is flipped. A small panel in the corner shows the visitor what
   the camera sees, with three lights (face, hands, voice), so they can stay
   in frame.
3. **Measurement.** Each camera frame (about 6.7 a second) goes through three
   on-device models: face (478 points and 52 expression values), hands
   (21 points per hand) and body pose (33 points). The microphone is read
   every 30 ms. Each frame or audio slice is turned into a few numbers and then
   thrown away. Nothing is recorded, uploaded or stored.
4. **One metric per category.** The numbers are reduced to one metric per PRD
   category (table below).
5. **Low, Moderate or High.** Each metric is cut into 1, 2 or 3 by two
   thresholds. Too little data means "not picked up" (null), which the PRD
   says to ignore.
6. **Handoff.** Only the 1-3 scores leave the browser, with the 70/30
   weighting guidance (see the last section).

| PRD category | What is measured | Metric | Low (1) | Moderate (2) | High (3) |
|---|---|---|---|---|---|
| Body movement | Torso (shoulder midpoint) speed | Share of time moving | under 12% | 12% to 35% | 35% or more |
| Hand movements | Wrist speed | Share of time gesturing | under 6% | 6% to 20% | 20% or more |
| Facial expressiveness | Expression values vs the person's resting face | Expression changes per minute | under 1.5 | 1.5 to 4 | 4 or more |
| Speaking speed | Syllable peaks in the voice level | Syllables per second of talking | under 2.5 | 2.5 to 4 | 4 or more |
| Speaking volume | Voice level while speaking | dBFS, 90th percentile | under -38 | -38 to -26 | -26 or more |
| Tone | Voice pitch | Pitch spread in semitones | under 1.8 | 1.8 to 3.5 | 3.5 or more |
| Response speed | Time to answer each question | Median seconds | over 7 s | 3 to 7 s | 3 s or less |

The cut rule is the same for every row: a value below the low threshold is
Low, from the low threshold up to the high one is Moderate, and from the high
threshold up is High. Response speed is reversed, because a long time means
"slow" (Low).

## Why each metric matches the PRD wording

The PRD describes each level in words ("still most of the time", "many changes
in expression", "slow with many pauses"). Each metric was chosen so that the
words map onto a number directly.

### Body movement: share of time moving

"Still most of the time" versus "many movements" is about how much of the time
the person is moving, so the metric is a share of time.

- Anchor point: the midpoint of the two shoulders (from the pose model). If
  the shoulders are out of view, the centre of the face is used instead.
- Scale: the shoulder width (or the face width times 2.8, the typical
  shoulder-to-face ratio). Every distance is divided by this, so sitting
  close to or far from the camera gives the same answer.
- Speed over a window: `speed = |anchor(now) - anchor(0.3 s ago)| / scale / 0.3 s`,
  in shoulder widths per second.
- A moment counts as "moving" when the speed is above 0.12 shoulder widths per
  second (about 5 cm/s for a 40 cm shoulder width).
- `body metric = seconds moving / seconds the person was in view`.

**Why the 0.3 s window matters.** Tracking points shake slightly from frame to
frame even when someone is perfectly still. That shake is random each frame,
so it does not grow with the window, while real movement does. Measured frame
to frame, a still person read as "moving" about 16% of the time. With the
window and light smoothing (`smoothed = 0.5 x previous + 0.5 x new`) it is
under 1%.

### Hand movements: share of time gesturing

- Points: the wrist of each visible hand, from the hand model.
- Speed: the same windowed, scale-free speed as the body. Each hand is matched
  with its nearest position 0.3 s earlier.
- A moment counts as a gesture above 0.5 shoulder widths per second (about
  20 cm/s), clearly faster than shifting in a chair.
- Gap bridging: a hand stops for an instant at each turn of a wave. Pauses
  under 0.3 s between two fast movements are counted as part of the gesture.
  Without this, gesturing was undercounted by about 20%.
- `hand metric = seconds gesturing / seconds the person was in view`.
- If the hands were never in view (for example, kept below the desk), the
  category is "not picked up", not "minimal". The camera could not see them,
  so it has no evidence either way.

### Facial expressiveness: expression changes per minute

"Many changes in expression" is a count over time, so the metric is a rate.

- The face model gives 52 expression values from 0 to 1. They are grouped into
  8 channels: smile, frown, brow raise, brow lower, squint, eyes wide, sneer
  and lip press. Each channel is the average of its left and right values.
- Left out on purpose: blinks, eye direction and the jaw and lip shapes used in
  ordinary speech, so talking and blinking do not count as expressions.
- Resting face: each visitor gets their own baseline, an exponential moving
  average `baseline += (1 - e^(-dt / 8 s)) x (current - baseline)`. A face
  that is naturally smiley or serious is not mistaken for an expressive one.
- `deviation = largest |channel - baseline|` across the 8 channels.
- An expression change starts when the deviation goes above 0.18. The next one
  can only start after the face has settled back below 0.09. This gap between
  the two thresholds (hysteresis) stops one expression from being counted
  several times as it flickers around a single threshold.
- The baseline only learns while the face is at rest. If it learned during an
  expression, the release of a big expression would hide the next one for
  about 6 seconds. That was a real bug found by the tests and fixed.
- An expression held for more than 6 seconds becomes the new resting face.
- `face metric = changes / minutes the face was in view`.

### Speaking speed: syllables per second of talking

"Slow with many pauses" versus "fast with not much pauses" covers both
syllable rate and pausing. Dividing by talking time with short pauses included
captures both: more or longer pauses mean fewer syllables per second.

- Voice level each 30 ms: `dB = 20 x log10(rms)` over the newest 21 ms of
  audio.
- Room noise floor: the quietest 0.3 s stretch in the last 15 s. Speech is
  anything at least 10 dB above it. This adapts to a noisy school hallway or a
  quiet room by itself.
- Syllables: each syllable is a loudness peak (the vowel). A peak counts when
  it rises at least 3 dB above the dip before it and falls 3 dB after it, and
  is at least 0.1 s after the previous one.
- Talking time: stretches of speech, where silences under 1.5 s are counted as
  part of the stretch (pauses) and longer silences end it.
- `speed metric = syllables / talking seconds`. Typical conversational speech
  is 3 to 5 syllables per second.

### Speaking volume: speech level

- `volume metric = 90th percentile of dB during speech`, in dBFS (0 is the
  loudest the mic can record).
- Why the 90th percentile and not the average: the average depends on exactly
  where speech detection drew the line between a syllable and the quiet gap
  after it, which made quiet speakers look louder than they were. The loud end
  of the syllables does not have that problem.
- The browser's automatic gain control is turned off. With it on, a whisper and
  a shout come out at roughly the same level.

### Tone: pitch spread

"Consistent tone" versus "varied tone" is about how much the voice moves up
and down.

- Pitch each 30 ms by normalised autocorrelation:
  `r(lag) = sum(x[i] x x[i + lag]) / sqrt(sum(x[i]^2) x sum(x[i + lag]^2))`.
  A voice repeats itself every pitch period, so `r` peaks at the lag of one
  period. The search covers 60 to 400 Hz (deep adult voices to children).
  Slices with `r` under 0.6 are not clearly voiced and are skipped.
- Pitch is converted to semitones: `st = 12 x log2(f / 100 Hz)`. Semitones are
  relative, so a deep voice and a high voice moving the same musical amount get
  the same spread.
- Octave errors (the tracker jumping exactly 12 semitones) are folded back. A
  real voice glides; it does not leap an octave in 30 ms.
- `tone metric = (90th percentile - 10th percentile) / 2.56`. For a normal
  spread this equals the standard deviation, but unlike the standard deviation
  it is not thrown off by a few odd readings.

### Response speed: median seconds

- Each answer is timed from when the question was on screen and the oracle had
  finished reading it, whichever is later. Before this fix, the time included
  her reading the question aloud, so everyone looked slow.
- `response metric = median of the 8 times`. The median means one long pause to
  think does not drag the whole score down.

### The oracle's own voice

The microphone also hears the oracle through the speakers. Audio is ignored
while she speaks and for 0.4 s after, and echo cancellation is on.

## How accurate it is: the pressure tests

`web/src/logic/behaviorFeatures.test.ts` builds synthetic signals where the
true answer is known in advance: real audio of a voice at an exact pitch and
syllable rate, faces that make an exact number of expressions, bodies that move
an exact share of the time. It adds realistic tracking jitter, room noise and
detection dropouts, then checks the measurement against the truth. Random
scenarios use a seed, and the whole suite was re-run with 30 different seeds
(`STRESS_SEED=1 npx vitest run`) so that thousands of fresh scenarios were
checked, not one lucky set.

| Measurement | Result against known truth |
|---|---|
| Pitch, pure tones 75 to 400 Hz | within 0.3% |
| Pitch, 300 random voice-like sounds | within 1% |
| Pitch, noise 5 dB below the voice (3,000 voices) | 0% wrong answers (was 22.6% before the fix) |
| Pitch with the fundamental missing (phone-like audio) | within 1% |
| Syllable rate, 2 to 6 per second | within 10% |
| Syllable rate with shallow dips and a noisy room | within 12% |
| Volume, voice level steps of 8 dB | measured steps within 1 dB |
| Pitch spread, 0.5 to 5 semitones | within 12 to 20% |
| Face, 200 random sessions with 1 to 12 expressions | exact count every time |
| Face, talking, blinking, a permanently smiling face | zero false expressions |
| Body, still person with tracking jitter | under 1% "moving" |
| Body, 100 random sessions | within 0.07 of the true share (average +0.008) |
| Hands, 100 random sessions | within 0.06 of the true share (average +0.025) |
| Same person nearer, further or off-centre | identical results |
| 5 vs 10 frames per second | same results |

Known small biases, kept on purpose and much smaller than the gaps between
thresholds:

- Body and hands read up to about 0.05 high for fast movement. A window can
  only see that movement has stopped once the window has passed, so each
  movement "rings on" for a fraction of a second.
- Speaking categories need the visitor to actually speak. The quiz is answered
  by tapping, so a visitor who never says anything gets "not picked up" for
  speaking speed, volume and tone. That is correct under the PRD (no data,
  ignore it).

## What we still need to make the scores trustworthy

The maths is verified: given a signal, it measures what it claims to measure.
What is not yet verified is where the Low, Moderate and High lines sit for real
visitors. The thresholds in the table are informed first estimates. To set
them properly:

1. **Run about 15 to 20 real sessions** on the actual station (same laptop,
   same room, same lighting). At the end of each session the browser console
   prints the seven raw metrics (`[sensors] behaviour metrics`). It prints
   numbers only, never images or audio.
2. **Have someone label each session by eye** using the guide's words: for
   each category, was this person Low, Moderate or High?
3. **Move each threshold to the point that best separates the labels.** With 15
   to 20 sessions, a natural choice is the midpoint between the highest
   "Low" value and the lowest "Moderate" value, and the same for Moderate and
   High. The thresholds all live in one place, `THRESHOLDS` in
   `behaviorFeatures.ts`.
4. **Check the mic level on the real hardware.** dBFS depends on the
   microphone, so the volume lines in particular must be set on the laptop
   used at the exhibit.

Lighting, camera angle and distance matter: the face and hand models need the
face lit from the front and the hands visible on the table. The corner preview
exists so visitors can keep themselves in frame.

## How the 70/30 weighting and the archetype fit in

The behaviour scores never change the archetype. The archetype comes only from
questions 5 to 8 (E, A, F, J, each 1 to 5), with PRD formulas centred on 3, so
a neutral answer adds nothing:

- Wild Card: (E - 3) + (A - 3) + 0.7 x (3 - J)
- Wandering Mind: (F - 3) + (3 - J) + 0.3 x (3 - E)
- Curious Soul: (3 - E) + (3 - A) + 0.3 x (J - 3)
- Game Planner: (J - 3) + (3 - F) + 0.7 x (A - 3)
- Comfort Person: (F - 3) + (3 - A) + 0.5 x (3 - E)

The highest score wins, and ties go to the earlier archetype in that list. All
3s tie every archetype at 0, so a fully neutral visitor is a Wild Card.

"70% quiz, 30% observation" is guidance for the writing, not a sum of numbers.
The fortune is built from the archetype's base fortune and the questions 1 to 4
line (the quiz part), plus at most two behaviour lines. Those two are the
observed categories furthest from Moderate, so the strongest signals are used
and weak ones are not forced in. When the AI writer is used, it receives the
same inputs with the instruction that the quiz leads, and that the behaviour
only tunes wording and tone and is never stated as a score.

## Noticing visitors before the reading

While the station waits on the welcome screen, the camera looks for someone
who seems to want a reading (`web/src/logic/attention.ts`, tested in
`attention.test.ts`). Only positions and head turn are used. Nothing is
measured about the person, nothing is kept, and behaviour scoring only starts
after they say yes to it.

Each person in view is followed from frame to frame and scored every frame on:

| Signal | 0 | 1 |
|---|---|---|
| Closeness (p) | about 3 m away | about 1 m away |
| Slowness (s) | walking past (1.5 body widths per second or more) | standing or drifting (0.5 or less) |
| Facing (f) | head turned 45 degrees or more | looking at the screen (within 15 degrees) |
| Approach (a) | not getting closer | clearly walking towards the station |

`score = p x s x (0.4 + 0.6 f) + 0.3 a` (capped at 1), and an interest level
builds with `interest += dt x (score - 0.2) / 0.8` (never below 0). She speaks
when someone's interest reaches 1.5.

| Situation | Invited after |
|---|---|
| Stops 1 m away and looks at the screen | about 1.6 s |
| 1 m away, head turned 30 degrees | about 2.6 s |
| 1.5 m away, looking | about 3.8 s |
| 1 m away, looking somewhere else | about 6 s |
| 2 m away, watching | about 24 s |
| Walking past at any distance, or standing 3 m or more away | never |

Tested: 200 random hallway scenes of only passers-by never trigger an
invitation, and 200 random genuine visitors (walk up, stop within 1.3 m, look)
are always invited within 4 s of stopping. In a busy hallway the one person
who stopped is the one picked.

After a reading, or after someone says no, she will not invite anyone again
until nobody has been near for 3 seconds (the visitor has left), or 60 to 90
seconds have passed.

The spoken yes or no uses the browser's speech recognition, run on the device
in Chrome (an English language pack downloads once when staff wake the
station). Only the yes/no decision is used.
