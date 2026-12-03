import { IMG } from '../assets';
import { Caption } from '../components/Caption';
import { HowSteps } from '../components/HowSteps';
import { ListeningCue } from '../components/ListeningCue';
import { OracleRig } from '../components/OracleRig';
import type { Mouth } from '../logic/voice';

interface Speech {
  captionText: string;
  shown: number;
  talking: boolean;
  mouth: Mouth;
}

type Scene =
  | { kind: 'approach' }
  | { kind: 'consent'; onYes: () => void; onNo: () => void; listening: boolean; explaining: boolean }
  | { kind: 'name'; name: string; onName: (v: string) => void; onContinue: () => void }
  | { kind: 'thanks'; ballVisible: boolean }
  | { kind: 'goodbye'; onRestart: () => void; done: boolean };

const HIDDEN = { opacity: 0, pointerEvents: 'none' as const };

/**
 * Close-up of the fortune teller for approach, consent, name, thanks and goodbye.
 * One rig, so moving between these screens keeps her in place.
 */
export function OracleScenes({ scene, speech }: { scene: Scene; speech: Speech }) {
  const choices = { opacity: speech.talking ? 0 : 1, pointerEvents: speech.talking ? ('none' as const) : ('auto' as const) };

  return (
    <div className="approach-stage" aria-hidden={scene.kind === 'approach' ? true : undefined}>
      <OracleRig mouth={speech.mouth} talking={speech.talking} />

      {scene.kind === 'consent' && (
        <>
          <Caption
            text={speech.captionText}
            shown={speech.shown}
            talking={speech.talking}
            style={{ maxWidth: 640, bottom: 'calc(12vh + 110px)' }}
          />
          {scene.explaining && <HowSteps className="consent-steps" />}
          <div className="quiz-choices" style={{ bottom: '12vh', ...choices, ...(scene.explaining ? { opacity: 0, pointerEvents: 'none' as const } : {}) }}>
            <button className="quiz-choice" onClick={scene.onYes}>
              Yes
            </button>
            <button className="quiz-choice" onClick={scene.onNo}>
              No thanks
            </button>
            {scene.listening && (
              <div className="quiz-listen">
                <ListeningCue />
              </div>
            )}
          </div>
        </>
      )}

      {scene.kind === 'name' && (
        <>
          <div className="name-scrim" aria-hidden="true" />
          <div className="name-stack">
            <Caption text={speech.captionText} shown={speech.shown} talking={speech.talking} />
            <div className="name-capture" style={choices}>
              <label style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <span className="sr-only">Your name</span>
                <input
                  className="name-text-input"
                  placeholder="Your name"
                  value={scene.name}
                  onChange={(e) => scene.onName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && scene.onContinue()}
                />
              </label>
              <div className="name-mic-hint">
                <ListeningCue />
              </div>
              <button className="btn btn-primary" style={{ marginTop: 30 }} onClick={scene.onContinue}>
                Continue →
              </button>
            </div>
          </div>
        </>
      )}

      {scene.kind === 'goodbye' && (
        <>
          <div className="goodbye-scrim" aria-hidden="true" />
          {/* What she says is on screen as the title and line below, so no caption box here. */}
          <div className="goodbye-end">
            <h1 className="display goodbye-title">That's all for now</h1>
            <p className="goodbye-line">Thank you for letting me read your fortune.</p>
            <div className="goodbye-actions" style={scene.done ? choices : HIDDEN}>
              <button className="btn btn-primary" onClick={scene.onRestart}>
                Start over
              </button>
              <p className="note goodbye-note">Nothing was saved.</p>
            </div>
          </div>
        </>
      )}

      {scene.kind === 'thanks' && (
        <>
          <Caption
            text={speech.captionText}
            shown={speech.shown}
            talking={speech.talking}
            style={{ maxWidth: 640, bottom: '40vh' }}
          />
          {scene.ballVisible && <img className="thanks-ball" src={IMG.crystalBall} alt="" aria-hidden="true" />}
        </>
      )}
    </div>
  );
}
