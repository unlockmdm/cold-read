import { ARCHETYPES, QUIZ, archetypeByKey, type ArchetypeKey } from '../content';
import { archetypeContributions, type Responses } from '../logic/scoring';

const signed = (n: number) => (Math.abs(n) < 0.05 ? '0' : (n > 0 ? '+' : '−') + Math.abs(n).toFixed(1));

/**
 * "Four answers chose your type": five bottom-aligned orbs sized by score, only
 * the winner lit (README section 15). Under them, where the winner's points
 * came from: each of questions 5 to 8, the visitor's answer, and its points.
 */
export function Reveal({
  scores,
  winner,
  responses,
  onNext,
}: {
  scores: Record<ArchetypeKey, number> | null;
  winner: ArchetypeKey | null;
  responses: Responses;
  onNext: () => void;
}) {
  const vals = ARCHETYPES.map((a) => (scores ? scores[a.key] : 0));
  const min = Math.min(...vals);
  const range = Math.max(0.0001, Math.max(...vals) - min);
  const win = archetypeByKey(winner);
  const parts = archetypeContributions(responses, win.key);
  const total = scores ? scores[win.key] : parts.reduce((n, p) => n + p.points, 0);

  return (
    <div className="stack reveal">
      <h1 className="display fade-block reveal-title">Four answers chose your type</h1>
      <p className="muted fade-block reveal-sub" style={{ animationDelay: '120ms' }}>
        Only questions 5 to 8 counted. Each answer gives points to some types and takes them from others. The highest total won.
      </p>
      <div className="arch-row fade-block" style={{ animationDelay: '220ms' }}>
        {ARCHETYPES.map((a, i) => {
          const raw = vals[i];
          const isWin = a.key === win.key;
          const size = Math.round(isWin ? 104 : 52 + ((raw - min) / range) * 40);
          return (
            <div key={a.key} className={'arch-col' + (isWin ? ' win' : '')}>
              <div className="arch-orb-box">
                <div className={'arch-orb' + (isWin ? ' win' : '')} style={{ width: size, height: size, animationDelay: `${260 + i * 90}ms` }} />
              </div>
              <span className="arch-name">{a.name.replace(/^The\s+/, '')}</span>
              <span className="arch-score">{signed(raw)}</span>
            </div>
          );
        })}
      </div>

      <section className="why fade-block" style={{ animationDelay: '520ms' }} aria-label={`Where ${win.name}'s points came from`}>
        <p className="why-title">
          Where <b>{win.name.replace(/^The\s+/, '')}</b> got its <b>{signed(total)}</b>
        </p>
        <ol className="why-rows">
          {parts.map((p) => (
            <li key={p.q} className={'why-row' + (p.points > 0.05 ? ' up' : p.points < -0.05 ? ' down' : ' zero')}>
              <span className="why-q">
                <span className="why-num">Q{p.q + 1}</span>
                {QUIZ[p.q].short}
              </span>
              <span className="why-a">{QUIZ[p.q].options[p.answer - 1]}</span>
              <span className="why-pts">{signed(p.points)}</span>
            </li>
          ))}
        </ol>
      </section>

      <button className="btn btn-primary fade-block reveal-btn" style={{ animationDelay: '640ms' }} onClick={onNext}>
        And what did I notice? →
      </button>
    </div>
  );
}
