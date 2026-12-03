import { IMG } from '../assets';
import { OrbitRing } from '../components/OrbitRing';
import type { FortuneScene } from '../logic/fortuneScene';
import type { Reading } from '../logic/reading';

/**
 * One continuous, CSS-timed scene (~50 s): three "taking in" phrases orbit the
 * ball with matching icons, two quiet seconds, then the fortune and the advice
 * write themselves onto the ball word by word.
 */
export function Fortune({ reading, scene, onNext }: { reading: Reading; scene: FortuneScene; onNext: () => void }) {
  return (
    <div className="synthesis-stage fortune-stage">
      <div className="synthesis-ball-wrap fade-block" style={{ width: 'clamp(320px,46vw,640px)' }}>
        <img className="synthesis-ball" src={IMG.crystalBall} alt="" aria-hidden="true" />
        <img className="fortune-icon" src={IMG.iconQuestion} alt="" aria-hidden="true" style={scene.icon1Style} />
        <img className="fortune-icon eye" src={IMG.iconEye} alt="" aria-hidden="true" style={scene.icon2Style} />
        <img className="fortune-icon" src={IMG.iconCards} alt="" aria-hidden="true" style={scene.icon3Style} />
        <div className="fortune-phase fortune-phase-orbit" style={scene.phase1Style} aria-hidden="true">
          <OrbitRing chars={scene.phase1Chars} />
        </div>
        <div className="fortune-phase fortune-phase-orbit" style={scene.phase2Style} aria-hidden="true">
          <OrbitRing chars={scene.phase2Chars} />
        </div>
        <div className="fortune-phase fortune-phase-orbit" style={scene.phase3Style} aria-hidden="true">
          <OrbitRing chars={scene.phase3Chars} />
        </div>
        <div className="fortune-phase fortune-text" style={scene.fortuneTextStyle}>
          <span className="fortune-text-label">Your fortune</span>
          <p className="fortune-text-body" style={{ width: '100%', margin: 0, textAlign: 'center' }}>
            {scene.fortuneWords.map((w, i) => (
              <span key={i}>
                <span className="fortune-word" style={{ animationDelay: w.delay }}>
                  {w.text}
                </span>{' '}
              </span>
            ))}
          </p>
        </div>
        <div className="fortune-phase fortune-text" style={scene.adviceTextStyle}>
          <span className="fortune-text-label">My advice</span>
          <p className="fortune-text-body advice" style={{ width: '100%', margin: 0, textAlign: 'center' }}>
            {scene.adviceWords.map((w, i) => (
              <span key={i}>
                <span className="fortune-word" style={{ animationDelay: w.delay }}>
                  {w.text}
                </span>{' '}
              </span>
            ))}
          </p>
        </div>
      </div>
      <p className="sr-only">
        Taking in your quiz results, your behavior, and the meaning of your cards. Your fortune: {reading.fortuneText} My
        advice: {reading.advice}
      </p>
      <button className="btn btn-primary fortune-next" style={scene.fortuneBtnStyle} onClick={onNext}>
        And what did I give away? →
      </button>
    </div>
  );
}
