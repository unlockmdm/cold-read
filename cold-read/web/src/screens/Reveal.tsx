import type { KeyboardEvent } from 'react';
import { ARCHETYPES, QUIZ, archetypeByKey, type ArchetypeKey } from '../content';
import { IconBall, IconOrb, IconQuestion, IconTap } from '../components/Icons';
import { TapState, tapClass, type ExplainState } from '../components/TapState';
import { archetypeContributions, type Responses } from '../logic/scoring';

const signed = (n: number) => (Math.abs(n) < 0.05 ? '0' : (n > 0 ? '+' : '−') + Math.abs(n).toFixed(1));
const shortName = (name: string) => name.replace(/^The\s+/, '');

/**
 * "Four answers chose your type". Big serif heading and five bottom-aligned
 * orbs sized by score, only the winner lit (README section 15). Under them,
 * the winner's points broken down by question, as cards in the same style as
 * "What I noticed": the answer, where it sits on the five options, and the
 * points it gave. A last card sums up how the type was chosen.
 * With a server, every card and orb can be tapped to hear more.
 */
export function Reveal({
  scores,
  winner,
  responses,
  onNext,
  canTap,
  explaining,
  onTapQuestion,
  onTapType,
}: {
  scores: Record<ArchetypeKey, number> | null;
  winner: ArchetypeKey | null;
  responses: Responses;
  onNext: () => void;
  canTap: boolean;
  explaining: ExplainState;
  onTapQuestion: (q: number) => void;
  onTapType: (key: ArchetypeKey) => void;
}) {
  const vals = ARCHETYPES.map((a) => (scores ? scores[a.key] : 0));
  const min = Math.min(...vals);
  const range = Math.max(0.0001, Math.max(...vals) - min);
  const win = archetypeByKey(winner);
  const parts = archetypeContributions(responses, win.key);
  const total = scores ? scores[win.key] : parts.reduce((n, p) => n + p.points, 0);
  const biggest = parts.reduce((b, p) => (p.points > 0.05 && (!b || p.points > b.points) ? p : b), null as (typeof parts)[number] | null);
  const runnerUp = ARCHETYPES.filter((a) => a.key !== win.key).sort((a, b) => (scores?.[b.key] ?? 0) - (scores?.[a.key] ?? 0))[0];

  const tap = (fn: () => void) =>
    canTap
      ? {
          role: 'button' as const,
          tabIndex: 0,
          onClick: fn,
          onKeyDown: (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fn();
            }
          },
        }
      : {};

  const questionCard = (p: (typeof parts)[number]) => {
    const id = `q:${p.q}`;
    const answered = responses[p.q] != null;
    const isBig = biggest?.q === p.q;
    const pts = p.points;
    return (
      <div key={p.q} className={'how-tile q-tile' + (isBig ? ' used' : '') + (canTap && answered ? tapClass(explaining, id) : '')} {...(answered ? tap(() => onTapQuestion(p.q)) : {})}>
        <div className="how-tile-top">
          <span className="how-name">
            <span className="q-num">Q{p.q + 1}</span>
            {QUIZ[p.q].short}
          </span>
          {isBig && <span className="how-tag">Biggest push</span>}
          <TapState explaining={explaining} id={id} />
        </div>
        <p className="how-value">{answered ? QUIZ[p.q].options[p.answer - 1] : 'Not answered'}</p>
        <div className="how-scale" aria-label={`Answer ${p.answer} of 5`}>
          <div className="how-track five">
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n} className={n === p.answer ? 'on' : ''} />
            ))}
            <i className="how-dot" style={{ left: `${((p.answer - 0.5) / 5) * 100}%` }} />
          </div>
        </div>
        <p className="how-effect">
          <span aria-hidden="true">→ </span>
          {Math.abs(pts) < 0.05 ? `No change for ${shortName(win.name)}` : `${signed(pts)} for ${shortName(win.name)}`}
        </p>
      </div>
    );
  };

  return (
    <div className="stack how reveal">
      <span className="eyebrow fade-block">Behind the curtain</span>
      <h1 className="display fade-block reveal-title" style={{ animationDelay: '80ms' }}>
        Four answers chose your type
      </h1>
      <p className="muted fade-block reveal-sub" style={{ animationDelay: '140ms' }}>
        Only questions 5 to 8 counted. Each answer gave points to some types and took them from others. The highest total won.
      </p>
      <div className="arch-row fade-block" style={{ animationDelay: '220ms' }}>
        {ARCHETYPES.map((a, i) => {
          const raw = vals[i];
          const isWin = a.key === win.key;
          const size = Math.round(isWin ? 96 : 48 + ((raw - min) / range) * 36);
          const id = `t:${a.key}`;
          const Tag = canTap ? 'button' : 'div';
          return (
            <Tag
              key={a.key}
              {...(canTap ? { type: 'button' as const, onClick: () => onTapType(a.key) } : {})}
              className={'arch-col' + (isWin ? ' win' : '') + (canTap ? ' arch-tap' + tapClass(explaining, id) : '')}
              aria-label={canTap ? `${a.name}, ${signed(raw)}. Tap to hear more.` : undefined}
            >
              <div className="arch-orb-box">
                <div className={'arch-orb' + (isWin ? ' win' : '')} style={{ width: size, height: size, animationDelay: `${260 + i * 90}ms` }} />
              </div>
              <span className="arch-name">{shortName(a.name)}</span>
              <span className="arch-score">{signed(raw)}</span>
            </Tag>
          );
        })}
      </div>

      <div className="how-grid reveal-grid-cards fade-block" style={{ animationDelay: '420ms' }}>
        <section className="how-col" aria-label="Questions 5 and 6">
          {parts.slice(0, 2).map(questionCard)}
        </section>
        <section className="how-col" aria-label="Questions 7 and 8">
          {parts.slice(2, 4).map(questionCard)}
        </section>
        <section className="how-col" aria-label="How your type was chosen">
          <div className="how-sum">
            <p className="how-sum-title">How your type was chosen</p>
            <ul>
              <li>
                <IconQuestion size={16} />
                <span>
                  Questions 5 to 8 <b>→ points for all five types</b>
                </span>
              </li>
              <li>
                <IconOrb size={16} />
                <span>
                  Highest total <b>→ {win.name}, {signed(total)}</b>
                </span>
              </li>
              {runnerUp && (
                <li>
                  <IconOrb size={16} />
                  <span>
                    Next closest <b>→ {runnerUp.name}, {signed(scores?.[runnerUp.key] ?? 0)}</b>
                  </span>
                </li>
              )}
              <li>
                <IconQuestion size={16} />
                <span>
                  Questions 1 to 4 <b>→ themes only, not your type</b>
                </span>
              </li>
            </ul>
            <p className="how-sum-foot">
              <IconBall size={16} />
              Your type set the heart of your fortune.
            </p>
          </div>
        </section>
      </div>

      <div className="how-end fade-block" style={{ animationDelay: '520ms' }}>
        {canTap && (
          <span className="tap-hint">
            <IconTap size={18} />
            Tap a card or an orb to hear more.
          </span>
        )}
        <button className="btn btn-primary" onClick={onNext}>
          And what did I notice? →
        </button>
      </div>
    </div>
  );
}
