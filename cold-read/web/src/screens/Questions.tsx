import { IMG } from '../assets';
import { Caption } from '../components/Caption';
import { ListeningCue } from '../components/ListeningCue';
import { OracleRig } from '../components/OracleRig';
import { QUIZ, STAR_POS } from '../content';
import type { Mouth } from '../logic/voice';

interface Props {
  qIdx: number;
  shown: number;
  talking: boolean;
  mouth: Mouth;
  /** Answer heard out loud (1-5), lit up briefly. */
  heard: number | null;
  /** Listening for a spoken answer. */
  listening: boolean;
  /** A voice is being picked up right now. */
  hearing: boolean;
  onPick: (value: number) => void;
}

/** She asks each question aloud; five answers appear when she finishes. An arc of 8 stars tracks progress. */
export function Questions({ qIdx, shown, talking, mouth, heard, listening, hearing, onPick }: Props) {
  const q = QUIZ[Math.min(qIdx, 7)];
  const pos = Math.min(qIdx + 1, 8);
  return (
    <div className="char-stage">
      <span className="sr-only">Question {pos} of 8</span>
      <OracleRig mouth={mouth} talking={talking} />
      <div className="char-stars-row" aria-hidden="true">
        {STAR_POS.map((p, i) => (
          <img
            key={i}
            className={i < qIdx ? 'char-star is-done' : i === qIdx ? 'char-star is-current' : 'char-star'}
            src={IMG.starDot}
            alt=""
            style={{ left: `${p.left}%`, top: `${p.top}%` }}
          />
        ))}
      </div>
      <Caption text={q.prompt} shown={shown} talking={talking} />
      <div className="quiz-choices" style={{ opacity: talking ? 0 : 1, pointerEvents: talking ? 'none' : 'auto' }}>
        {q.options.map((text, i) => (
          <button key={`${qIdx}-${i}`} className={'quiz-choice' + (heard === i + 1 ? ' is-heard' : '')} onClick={() => onPick(i + 1)}>
            {text}
          </button>
        ))}
        {listening && !heard && (
          <div className="quiz-listen">
            <ListeningCue label="Your turn" hearing={hearing} />
          </div>
        )}
      </div>
    </div>
  );
}
