/**
 * All copy and data for the experience, verbatim from src/Main.dc.html.
 * Source of truth for rules: docs/requirements/01-PRD-v1.1-personality-fortune-experience.txt
 */

export type ScreenId =
  | 'welcome'
  | 'approach'
  | 'consent'
  | 'name'
  | 'questions'
  | 'draw'
  | 'flip'
  | 'thanks'
  | 'readingIntro'
  | 'fortune'
  | 'reveal'
  | 'type'
  | 'goodbye';

export const SCREEN_ORDER: ScreenId[] = [
  'welcome', 'approach', 'consent', 'name', 'questions', 'draw',
  'flip', 'thanks', 'readingIntro', 'fortune', 'reveal', 'type', 'goodbye',
];

/* ---------- spoken lines (also in docs/spoken-lines.json) ---------- */

/** Said once on the consent screen, before the question: what is about to happen. */
export const HOW_IT_WORKS =
  "Here's how it works. I ask you eight quick questions, you draw three playing cards, and I read your fortune from both. At the end, I show you how I did it.";
export const CONSENT_INTRO = 'While you answer, may I also watch and listen? It helps me read you. Nothing is recorded.';
/** She calls out to someone who looks like they want a reading. One is picked at random. */
export const INVITE_LINES = [
  'You there. Yes, you. Would you like me to read your fortune in the cards?',
  'Ah, I felt you coming. Shall I read your fortune? A few questions and three cards are all I need.',
  'Come closer, traveller. Would you like the cards to tell your fortune?',
];
export const INVITE_REPEAT = 'Would you like your fortune told? Just say yes or no.';
/** After a first no (or no answer): one gentle push, then she lets them go. */
export const INVITE_NUDGE = 'Are you sure? It only takes a few minutes, and your cards may surprise you.';
/** After the advice, before the quiz results. */
export const FORTUNE_NEXT = 'Now, let me show you what shaped your reading.';
export const INVITE_DECLINE = 'Another time, then. The cards will wait for you.';
/** She could not make out an answer after asking twice. */
export const INVITE_UNSURE = "No matter. I'll be right here if you change your mind.";
/** Said no to the camera and microphone: she carries on with the quiz and cards only. */
export const CONSENT_NO_LINE = "That's alright. Your answers and your cards will be enough.";
export const CONSENT_REPEAT = 'Sorry, was that a yes or a no?';
export const GREET_NO_NAME = 'Nice to meet you.';
/** Spoken after the draw instruction, one per card slot. */
export const DRAW_PROMPTS = [
  'This first card is your past.',
  'Now draw a second card for your present, and lay it face up.',
  'And one last card, for your future.',
];
export const DRAW_NUDGE = 'Take your time. Lay the card face up where I can see it.';
export const FLIP_INTRO = "Now, let's turn them over, one at a time.";
export const FLIP_DONE = 'Let me look closer at what they mean.';
/** Inside the crystal ball, one line per phase. */
export const BALL_QUIZ = 'First, I take in your answers.';
export const BALL_BEHAVIOR = 'Now, the little things I noticed about you.';
export const BALL_NO_BEHAVIOR = 'You kept your camera closed to me, so your answers will speak for you.';
export const BALL_CARDS = 'And now, the meaning of your cards.';
export const BALL_WAIT = 'The mists are still clearing. Just a moment more.';
export const REVEAL_LINE = 'And this is how your answers shaped who you are.';
export const TYPE_LINE = 'And this is what I noticed while you answered. Thank you for letting me read for you.';
/** The last screen. */
export const GOODBYE_LINE = "That's all for now. Thank you for letting me read your fortune. Nothing about you was saved. Come and see me again sometime.";
export const NAME_INTRO = "Let's get to know you, shall we? What's your name?";
export const THANKS_LINE_1 = 'Thank you for sharing with me. I can see you clearly now.';
export const THANKS_LINE_2 = 'Now, see what I see.';
export const DRAW_INSTRUCTION = 'Draw a card from the deck and lay it face up under the camera.';
export const revealLine = (archetypeName: string) => `The stars are telling me you are ${archetypeName}.`;

/* ---------- quiz ---------- */

export interface Question {
  category: string;
  /** A few words naming the situation, for the results screens. */
  short: string;
  prompt: string;
  options: string[];
}

export const QUIZ: Question[] = [
  { category: 'Social awareness', short: 'Catching up with a friend', prompt: 'You are catching up with a close friend. What do you notice?', options: [
    "The funny story they're telling me", "The words they're using", 'Their mood', 'Their facial expressions', 'Tiny changes in body language',
  ] },
  { category: 'Self-presentation', short: 'Getting dressed for lunch', prompt: 'You are going out for lunch. What will you wear?', options: [
    "Whatever I pull first, I'm lazy.", 'Comfy clothes. Maybe sweat pants.', "A simple outfit that's effortless.", 'A planned outfit.', 'A carefully curated outfit with accessories',
  ] },
  { category: 'Speaking speed', short: 'Telling exciting news', prompt: 'You tell your close friend exciting news. What happens?', options: [
    'I tell the story slowly, keeping in all the details.', 'I slow down to emphasize the important parts.', 'I tell the story how I normally would speak.', 'Most of my words come out too fast. Oops!', 'I talk so fast I can barely breathe!',
  ] },
  { category: 'Speaking volume', short: 'Telling a funny story', prompt: 'You tell a funny story at a social event. How does it go?', options: [
    "I don't notice my volume as I'm focused on the story.", 'I talk quieter if someone points it out.', 'I notice parts where I am loud.', 'When I notice people around me, I talk quieter.', 'I am always aware of my volume.',
  ] },
  { category: 'Extroversion / introversion', short: 'After the bar', prompt: 'You spent hours at the bar. What is next?', options: [
    'Go home to sleep. Goodnight.', 'Leave when my friend leaves', 'Stay a bit longer', 'Go find more people to talk to', 'Ask where the after party is at',
  ] },
  { category: 'Passive vs. assertive', short: 'Choosing where to eat', prompt: "Your friends can't decide on where to eat. What do you do?", options: [
    'Wait for someone to choose', "Ask for someone else's idea", 'Suggest an idea', 'Convince them of your idea', 'Force everyone to agree on a place',
  ] },
  { category: 'Thinking vs. feeling', short: 'Picking a gift', prompt: 'You are picking a gift for a loved one. What is important?', options: [
    'Giving something sensible, like a gift card or money.', "Finding something they'll actually use.", 'Getting something functional and meaningful.', 'Picking something they once said they wanted.', 'Gifting them something new with a deep meaning.',
  ] },
  { category: 'Judging vs. perceiving', short: 'Planning a trip', prompt: 'You have a trip coming up. What do you do?', options: [
    'Just follow the vibes, day by day.', 'I know some spots I might visit.', 'My days are roughly planned out.', 'I have all the important things booked.', "Everything's researched and booked; a full itinerary by the hour!",
  ] },
];

/** Q1-Q4 personalization lines: high = answer 4-5, low = answer 1-2. */
export const PERSONALIZATION: { high: string; low: string }[] = [
  { high: 'A small gesture or expression may tell you more than words do right now.', low: "A fresh perspective may be closer than you think, found in something small you haven't noticed yet." },
  { high: "How you present yourself may open a door you didn't expect.", low: 'There\'s ease in how you move through the world right now, and it is serving you well.' },
  { high: 'Your enthusiasm is contagious. It may carry a new opportunity further than you expect.', low: 'Taking your time with this is the right call. A thoughtful pace leads to the better outcome.' },
  { high: 'You are finding your voice, and it is starting to carry further than before.', low: 'Speaking with intention, even quietly, is reaching the people who matter most.' },
];

/* ---------- archetypes ---------- */

export type ArchetypeKey = 'wildcard' | 'wandering' | 'curious' | 'planner' | 'comfort';

export interface Archetype {
  key: ArchetypeKey;
  name: string;
  traits: string;
  desc: string;
  fortune: string;
  advice: string;
}

/** Order matters: it is the tie-break order (first highest score wins). */
export const ARCHETYPES: Archetype[] = [
  { key: 'wildcard', name: 'The Wild Card', traits: 'Extroverted, assertive, spontaneous.', desc: 'Bold, adventurous, energetic, and willing to take risks.', fortune: 'An unexpected opportunity is approaching. Your willingness to take the first step may lead you somewhere exciting.', advice: "Say yes to the thing that scares you a little. That's usually the right one." },
  { key: 'wandering', name: 'The Wandering Mind', traits: 'Feeling-oriented, spontaneous, reflective.', desc: 'Imaginative, sensitive, creative, and open-minded.', fortune: "Something you've been quietly hoping for may begin to take shape. Trust your creativity.", advice: 'Give the idea room before you judge it. Not every plan needs a deadline yet.' },
  { key: 'curious', name: 'The Curious Soul', traits: 'Introverted, observant, thoughtful.', desc: 'Intuitive, analytical, reflective, and detail-oriented.', fortune: "A small detail others overlook may reveal an important answer. Pay attention to what isn't being said.", advice: 'Trust the detail you noticed, even if no one else mentions it.' },
  { key: 'planner', name: 'The Game Planner', traits: 'Structured, practical, assertive.', desc: 'Organized, determined, logical, and strategic.', fortune: "A plan you've been building is closer to taking shape than you realize. A small change could unlock progress.", advice: 'Take the next concrete step today. Momentum matters more than a perfect plan.' },
  { key: 'comfort', name: 'The Comfort Person', traits: 'Feeling-oriented, socially attentive, reserved.', desc: 'Empathic, loyal, supportive, and considerate.', fortune: 'A meaningful connection may grow stronger. Someone may appreciate your presence more than you know.', advice: "Reach out first. The connection you're thinking of is worth the effort." },
];

export const archetypeByKey = (key: ArchetypeKey | null | undefined): Archetype =>
  ARCHETYPES.find((a) => a.key === key) ?? ARCHETYPES[0];

/* ---------- behaviour ---------- */

export type BehaviorKey =
  | 'bodyMovement'
  | 'handMovements'
  | 'facialExpressiveness'
  | 'speakingSpeed'
  | 'speakingVolume'
  | 'tone'
  | 'responseSpeed';

export const BEHAVIOR_ORDER: BehaviorKey[] = [
  'bodyMovement', 'handMovements', 'facialExpressiveness', 'speakingSpeed', 'speakingVolume', 'tone', 'responseSpeed',
];

/** 1-3 per category, null when the camera/mic did not pick it up. */
export type BehaviorScores = Record<BehaviorKey, 1 | 2 | 3 | null>;

/** PRD 6.4 wording per level (1, 2, 3). */
export const BEHAVIOR_META: Record<BehaviorKey, { label: string; words: [string, string, string] }> = {
  bodyMovement: { label: 'Body movement', words: ['calm and reflective', 'grounded', 'dynamic and adventurous'] },
  handMovements: { label: 'Hand movements', words: ['straightforward', 'descriptive', 'expressive'] },
  facialExpressiveness: { label: 'Facial expressiveness', words: ['subtle', 'conversational', 'playful'] },
  speakingSpeed: { label: 'Speaking speed', words: ['thoughtful', 'natural', 'energetic'] },
  speakingVolume: { label: 'Speaking volume', words: ['gentle', 'warm', 'bold'] },
  tone: { label: 'Tone', words: ['steady', 'expressive', 'engaging'] },
  responseSpeed: { label: 'Response speed', words: ['patience', 'balance', 'action'] },
};

/** PRD 6.3 (what was observed, short form) and 6.4 (how it shapes the wording). */
export const OBS_META: Record<BehaviorKey, { seen: [string, string, string]; effect: [string, string, string] }> = {
  bodyMovement: { seen: ['Still', 'Small', 'Many'], effect: ['Calm, reflective wording', 'Grounded wording', 'Dynamic, adventurous wording'] },
  handMovements: { seen: ['Minimal', 'Small', 'Expressive'], effect: ['Straightforward language', 'Descriptive language', 'Expressive language'] },
  facialExpressiveness: { seen: ['Minimal', 'Some', 'Many'], effect: ['Subtle wording', 'Conversational wording', 'Playful wording'] },
  speakingSpeed: { seen: ['Slow', 'Average', 'Fast'], effect: ['Thoughtful delivery', 'Natural delivery', 'Energetic delivery'] },
  speakingVolume: { seen: ['Quiet', 'Moderate', 'Loud'], effect: ['Gentle tone', 'Warm tone', 'Bold tone'] },
  tone: { seen: ['Steady', 'Some variety', 'Varied'], effect: ['Steady tone', 'Expressive tone', 'Engaging tone'] },
  responseSpeed: { seen: ['Slow', 'Moderate', 'Fast'], effect: ['Themes of patience', 'Themes of balance', 'Themes of action'] },
};

/* ---------- cards ---------- */

export interface DrawnCard {
  label: string;
  rank: string;
  suitChar: string;
  suitColor: string;
  name: string;
  /** Short tag sent to fortune generation (the PRD's "main theme"). */
  theme: string;
  /** Full flavour text shown on the flip screen. */
  text: string;
}

/**
 * The three cards. Fixed for now: nothing detects the real card yet
 * (README section 12, gap 1).
 */
export const CARDS: DrawnCard[] = [
  { label: 'Past', rank: '3', suitChar: '♦', suitColor: '#b23b3b', name: '3 of Diamonds', theme: 'financial indecision, a past conflict met head-on', text: 'In your past, the 3 of Diamonds speaks of financial indecision, possible legal conflicts. A question of money, work or worth left its mark on you. You probably met this head on.' },
  { label: 'Present', rank: '10', suitChar: '♠', suitColor: '#1b1621', name: '10 of Spades', theme: 'an ending that clears the way', text: 'Right now, the 10 of Spades marks an ending that clears the way. Something you carried for a long time is finishing, and what comes after is lighter than you expect.' },
  { label: 'Future', rank: 'A', suitChar: '♥', suitColor: '#b23b3b', name: 'Ace of Hearts', theme: 'a new beginning in feeling', text: 'Ahead of you, the Ace of Hearts is a new beginning in feeling: an opening, a fresh connection, or an old one made new. Say yes before you talk yourself out of it.' },
];

export const CARD_LABELS = ['Past', 'Present', 'Future'];

/** Where the 8 question-progress stars sit on the questions screen (% of viewport). */
export const STAR_POS = [
  { left: 19.9, top: 40.9 },
  { left: 30.1, top: 26.8 },
  { left: 38.7, top: 17.3 },
  { left: 48.9, top: 12.1 },
  { left: 58.4, top: 16.4 },
  { left: 68.1, top: 26.4 },
  { left: 75.1, top: 35.2 },
  { left: 80.4, top: 43.7 },
];
