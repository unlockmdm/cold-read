import { BEHAVIOR_META, BEHAVIOR_ORDER, OBS_META, type BehaviorKey, type BehaviorScores } from '../content';

const LABELS: Partial<Record<BehaviorKey, string>> = { facialExpressiveness: 'Facial expression' };

/**
 * "What I noticed while you answered": the 70/30 split, then one row per PRD
 * category with the observed level and the wording it produced. Must fit one
 * screen without scrolling (README section 15).
 */
export function TypeScreen({
  behav,
  used,
  onFinish,
}: {
  behav: BehaviorScores | null;
  /** Categories tagged "Used most": the same ones the fortune leaned on. */
  used: BehaviorKey[];
  onFinish: () => void;
}) {
  const any = BEHAVIOR_ORDER.some((k) => behav?.[k] != null);

  return (
    <div className="stack">
      <span className="eyebrow fade-block">Behind the curtain</span>
      <h1 className="display fade-block" style={{ margin: '10px 0 0', fontSize: 'clamp(28px,4vw,42px)', animationDelay: '80ms' }}>
        What I noticed while you answered
      </h1>
      <div style={{ height: 'clamp(16px,3vh,28px)' }} />
      <div className="obs fade-block" style={{ animationDelay: '240ms' }}>
        <div className="obs-weight-labels">
          <span>
            <b>70%</b> your answers
          </span>
          <span>
            what I noticed <b>{any ? '30%' : '0%'}</b>
          </span>
        </div>
        <div className="obs-weight" aria-hidden="true">
          <span style={{ flex: 70, background: 'rgba(243,236,228,.28)' }} />
          <span style={{ flex: 30, background: any ? 'var(--copper)' : 'rgba(243,236,228,.08)' }} />
        </div>
        <p className="obs-weight-note">
          {any
            ? 'It only tuned the wording of your fortune.'
            : 'The camera and microphone were off, so your fortune came from your answers alone.'}
        </p>
        <div className="obs-head" aria-hidden="true">
          <span>Category</span>
          <span className="obs-scale">
            <span>Low</span>
            <span>Moderate</span>
            <span>High</span>
          </span>
          <span className="obs-arrow" />
          <span className="obs-effect-h">So the fortune used</span>
        </div>
        {BEHAVIOR_ORDER.map((key) => {
          const om = OBS_META[key];
          const lvl = behav?.[key] ?? null;
          const has = lvl != null;
          const label = LABELS[key] ?? BEHAVIOR_META[key].label;
          const isUsed = has && used.includes(key);
          return (
            <div key={key} className={'obs-row' + (!has ? ' off' : isUsed ? ' used' : '')}>
              <span className="obs-name">{label}</span>
              <div
                className="obs-seg"
                aria-label={has ? `${label}: ${['low', 'moderate', 'high'][lvl - 1]}, ${om.seen[lvl - 1].toLowerCase()}` : `${label}: not picked up`}
              >
                {[1, 2, 3].map((n) => (
                  <span key={n} className={has && lvl === n ? 'on' : ''}>
                    {has && lvl === n ? om.seen[n - 1] : ''}
                  </span>
                ))}
              </div>
              <span className="obs-arrow" aria-hidden="true">
                {has ? '→' : '–'}
              </span>
              <span className="obs-effect">
                {has ? om.effect[lvl - 1] : 'Not picked up, left out'}
                {isUsed && <span className="obs-tag">Used most</span>}
              </span>
            </div>
          );
        })}
      </div>
      <p className="obs-foot fade-block" style={{ animationDelay: '340ms' }}>
        Clues, not conclusions. Your type came from your answers alone.
      </p>
      <button className="btn btn-primary fade-block" style={{ marginTop: 'clamp(12px,2.2vh,20px)', padding: '14px 28px', animationDelay: '420ms' }} onClick={onFinish}>
        Finish &amp; erase
      </button>
      <span className="note" style={{ marginTop: 8, fontSize: 12 }}>
        Saved: nothing
      </span>
    </div>
  );
}
