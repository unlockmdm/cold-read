import { Fragment, type CSSProperties } from 'react';

/**
 * Her spoken line, revealed word by word (each word rises out of a blur).
 * `shown` = how many words are visible. A blinking caret shows while she talks.
 */
export function Caption({
  text,
  shown,
  talking,
  style,
}: {
  text: string;
  shown: number;
  talking: boolean;
  style?: CSSProperties;
}) {
  const all = text.split(/\s+/).filter(Boolean);
  const count = Math.max(0, Math.min(shown, all.length));
  if (count === 0) return null;
  return (
    <p className={'char-caption' + (talking ? ' is-typing' : '')} style={style} aria-live="polite">
      {all.slice(0, count).map((w, i) => (
        // The space sits outside the inline-block span, which would otherwise swallow it.
        <Fragment key={i}>
          <span className="caption-word">{w}</span>
          {i < all.length - 1 ? ' ' : ''}
        </Fragment>
      ))}
    </p>
  );
}
