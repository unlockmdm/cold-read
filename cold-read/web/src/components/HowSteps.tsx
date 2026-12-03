import { Fragment } from 'react';
import { IconBall, IconCards, IconEye, IconQuestion } from './Icons';

const STEPS = [
  { icon: <IconQuestion />, text: '8 questions' },
  { icon: <IconCards />, text: '3 playing cards' },
  { icon: <IconBall />, text: 'Your fortune' },
  { icon: <IconEye />, text: 'How I did it' },
];

/** What a reading is, at a glance: four steps in a row. */
export function HowSteps({ className = '' }: { className?: string }) {
  return (
    <ol className={'how-steps ' + className} aria-label="How a reading works">
      {STEPS.map((s, i) => (
        <Fragment key={s.text}>
          {i > 0 && <li className="how-step-sep" aria-hidden="true" style={{ animationDelay: `${60 + i * 110}ms` }} />}
          <li className="how-step" style={{ animationDelay: `${120 + i * 110}ms` }}>
            <span className="how-step-icon">{s.icon}</span>
            <span>{s.text}</span>
          </li>
        </Fragment>
      ))}
    </ol>
  );
}
