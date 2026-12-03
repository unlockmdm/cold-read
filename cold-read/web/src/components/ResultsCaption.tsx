import { Caption } from './Caption';

/**
 * What she says on the two results pages, shown at the bottom of the screen
 * while she speaks: her own lines, and the explanation for a tapped card.
 * While Claude is writing an explanation it shows that she is thinking.
 */
export function ResultsCaption({
  text,
  shown,
  talking,
  status,
}: {
  text: string;
  shown: number;
  talking: boolean;
  status: 'idle' | 'thinking' | 'speaking' | 'error';
}) {
  const visible = status === 'thinking' || status === 'error' || (talking && shown > 0 && !!text);
  return (
    <div className={'results-caption' + (visible ? ' on' : '')} aria-live="polite">
      {status === 'thinking' ? (
        <p className="results-caption-note">
          <span className="think-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          Let me look closer
        </p>
      ) : status === 'error' ? (
        <p className="results-caption-note">I can't explain that one right now. Tap it again in a moment.</p>
      ) : (
        <Caption text={text} shown={shown} talking={talking} />
      )}
    </div>
  );
}
