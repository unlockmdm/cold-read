/** Which results card she is explaining, shared by the two results pages. */
export interface ExplainState {
  id: string | null;
  status: 'idle' | 'thinking' | 'speaking' | 'error';
}

/** Extra classes for a tappable card: tappable always, plus thinking or speaking when it is this card's turn. */
export function tapClass(e: ExplainState, id: string): string {
  if (e.id !== id) return ' is-tappable';
  if (e.status === 'thinking') return ' is-tappable is-thinking';
  if (e.status === 'speaking') return ' is-tappable is-speaking';
  return ' is-tappable';
}

/** Small marker in the corner of the card she is on: dots while thinking, moving bars while speaking. */
export function TapState({ explaining, id }: { explaining: ExplainState; id: string }) {
  if (explaining.id !== id || (explaining.status !== 'thinking' && explaining.status !== 'speaking')) return null;
  return (
    <span className={'tap-state ' + (explaining.status === 'thinking' ? 'thinking' : 'speaking')} aria-label={explaining.status === 'thinking' ? 'Thinking' : 'Speaking'}>
      <i />
      <i />
      <i />
    </span>
  );
}
