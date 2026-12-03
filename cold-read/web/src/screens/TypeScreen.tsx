import { BEHAVIOR_META, BEHAVIOR_ORDER, OBS_META, type BehaviorKey, type BehaviorScores, type DrawnCard } from '../content';
import type { KeyboardEvent } from 'react';
import { IconBall, IconCamera, IconCards, IconEye, IconMic, IconQuestion, IconTap, IconTimer } from '../components/Icons';
import { TapState, tapClass, type ExplainState } from '../components/TapState';
import { MEASURES, SOURCES, scalePosition, type Source } from '../logic/measures';
import type { BehaviorMetrics } from '../logic/scoring';

const LABELS: Partial<Record<BehaviorKey, string>> = { facialExpressiveness: 'Facial expression' };
const SOURCE_ICON: Record<Source, JSX.Element> = { camera: <IconCamera />, microphone: <IconMic />, timer: <IconTimer /> };

/**
 * "What I noticed while you answered". The 70/30 split first, then every
 * measurement grouped by the sensor it came from: the visitor's own number,
 * where it sits on a Low / Moderate / High scale, and the wording it produced
 * (cause and effect, README section 15). A last panel shows how all the
 * sources came together. Fits one screen without scrolling.
 * With a server, every card can be tapped to hear more.
 */
export function TypeScreen({
  behav,
  metrics,
  used,
  archetypeName,
  writtenBy,
  cards,
  onNext,
  canTap,
  explaining,
  onTap,
}: {
  behav: BehaviorScores | null;
  /** The raw numbers behind each score; null for a category means nothing was measured. */
  metrics: BehaviorMetrics | null;
  /** Categories the fortune leaned on most. */
  used: BehaviorKey[];
  archetypeName: string;
  /** Who wrote the fortune: Claude, or the rule-based fallback. */
  writtenBy: 'api' | 'rules' | null;
  cards: DrawnCard[];
  onNext: () => void;
  canTap: boolean;
  explaining: ExplainState;
  onTap: (key: BehaviorKey) => void;
}) {
  const any = BEHAVIOR_ORDER.some((k) => behav?.[k] != null);
  const usedWords = used.filter((k) => behav?.[k] != null).map((k) => OBS_META[k].effect[behav![k]! - 1].toLowerCase());

  const tile = (key: BehaviorKey) => {
    const lvl = behav?.[key] ?? null;
    const m = MEASURES[key];
    const v = metrics?.[m.metric] ?? null;
    const label = LABELS[key] ?? BEHAVIOR_META[key].label;
    const isUsed = lvl != null && used.includes(key);
    const seen = OBS_META[key].seen;
    const id = `b:${key}`;
    const tapProps = canTap
      ? {
          role: 'button' as const,
          tabIndex: 0,
          onClick: () => onTap(key),
          onKeyDown: (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onTap(key);
            }
          },
        }
      : {};
    return (
      <div key={key} className={'how-tile' + (lvl == null ? ' off' : '') + (isUsed ? ' used' : '') + (canTap ? tapClass(explaining, id) : '')} {...tapProps}>
        <div className="how-tile-top">
          <span className="how-name">{label}</span>
          {isUsed && <span className="how-tag">Used most</span>}
          <TapState explaining={explaining} id={id} />
        </div>
        <p className="how-value">{lvl == null ? 'Not picked up' : v != null ? m.describe(v) : `Measured as ${seen[lvl - 1].toLowerCase()}`}</p>
        <div className="how-scale" aria-label={lvl == null ? `${label}: not picked up` : `${label}: ${['low', 'moderate', 'high'][lvl - 1]}`}>
          <div className="how-track">
            {[1, 2, 3].map((n) => (
              <span key={n} className={lvl === n ? 'on' : ''} />
            ))}
            {lvl != null && <i className="how-dot" style={{ left: `${(v != null ? scalePosition(m, v, lvl) : (lvl - 0.5) / 3) * 100}%` }} />}
          </div>
          <div className="how-scale-labels" aria-hidden="true">
            {seen.map((w, i) => (
              <span key={w} className={lvl === i + 1 ? 'on' : ''}>
                {w}
              </span>
            ))}
          </div>
        </div>
        <p className="how-effect">
          <span aria-hidden="true">→ </span>
          {lvl == null ? 'Left out of your fortune' : OBS_META[key].effect[lvl - 1]}
        </p>
      </div>
    );
  };

  return (
    <div className="stack how">
      <span className="eyebrow fade-block">Behind the curtain</span>
      <h1 className="display fade-block how-title" style={{ animationDelay: '80ms' }}>
        What I noticed while you answered
      </h1>

      <div className="how-split fade-block" style={{ animationDelay: '160ms' }}>
        <div className="how-split-row">
          <span>
            <b>70%</b> Your answers
          </span>
          <span>
            What I noticed <b>{any ? '30%' : '0%'}</b>
          </span>
        </div>
        <div className="how-split-bar" aria-hidden="true">
          <span style={{ flex: any ? 70 : 100 }} />
          {any && <span className="noticed" style={{ flex: 30 }} />}
        </div>
        <div className="how-split-row how-split-notes">
          <span>Picked your type and the themes</span>
          <span>{any ? 'Only tuned the wording' : 'Camera and mic were off'}</span>
        </div>
      </div>

      <div className="how-grid fade-block" style={{ animationDelay: '260ms' }}>
        {SOURCES.map((g) => (
          <section key={g.source} className="how-col" aria-label={g.title}>
            <header className="how-col-head">
              <span className="how-col-title">
                {SOURCE_ICON[g.source]}
                {g.title}
              </span>
              <span className="how-col-how">{g.how}</span>
            </header>
            {g.keys.map(tile)}
            {g.source === 'timer' && (
              <div className="how-sum">
                <p className="how-sum-title">How it all came together</p>
                <ul>
                  <li>
                    <IconQuestion size={16} />
                    <span>
                      Questions 5 to 8 <b>→ {archetypeName}</b>
                    </span>
                  </li>
                  <li>
                    <IconQuestion size={16} />
                    <span>
                      Questions 1 to 4 <b>→ themes</b>
                    </span>
                  </li>
                  <li>
                    <IconEye size={16} />
                    <span>
                      What I noticed <b>→ {usedWords.length ? usedWords.join(', ') : 'nothing, it was off'}</b>
                    </span>
                  </li>
                  <li>
                    <IconCards size={16} />
                    <span>
                      Your cards <b>→ {cards.map((c) => `${c.rank}${c.suitChar}`).join(' ')}</b>, the past, present and future
                    </span>
                  </li>
                </ul>
                <p className="how-sum-foot">
                  <IconBall size={16} />
                  {writtenBy === 'api' ? 'Claude, an AI, wrote your fortune from all of this.' : 'Your fortune was put together from set sentences, using these rules.'}
                </p>
              </div>
            )}
          </section>
        ))}
      </div>

      <p className="how-foot fade-block" style={{ animationDelay: '360ms' }}>
        {canTap && (
          <span className="tap-hint">
            <IconTap size={16} />
            Tap any card to hear more.
          </span>
        )}
        Clues, not conclusions. A camera can see a smile, but not how you feel.
      </p>
      <div className="how-end fade-block" style={{ animationDelay: '440ms' }}>
        <span className="display how-thanks">Thank you for letting me read you.</span>
        <button className="btn btn-primary" onClick={onNext}>
          Next →
        </button>
      </div>
    </div>
  );
}
