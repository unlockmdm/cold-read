/**
 * The public GitHub Pages build has no server (VITE_STATIC=1). Then the
 * station never calls the API: the fortune comes from the rule-based writer,
 * lines that are not pre-recorded use the browser voice, and the phone card
 * camera is hidden (cards are drawn with the on-screen button).
 */
export const HAS_SERVER = import.meta.env.VITE_STATIC !== '1';
