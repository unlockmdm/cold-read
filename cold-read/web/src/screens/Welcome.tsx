import { WELCOME } from '../assets';
import { ListeningCue } from '../components/ListeningCue';
import { OracleRig } from '../components/OracleRig';

/**
 * Layered night sky with parallax clouds and the seated fortune teller.
 * While waiting, the camera looks for someone who seems interested; she then
 * calls out to them and listens for a spoken yes. "Begin" stays as a fallback.
 */
export function Welcome({
  zooming,
  onBegin,
  invite,
  listening,
  watching,
}: {
  zooming: boolean;
  onBegin: () => void;
  invite: { phase: 'idle' | 'speaking' | 'listening' | 'declined'; line: string };
  listening: boolean;
  /** The camera is on and looking for visitors. */
  watching: boolean;
}) {
  const calling = invite.phase !== 'idle';
  const z = zooming ? ' is-zooming' : '';
  return (
    <>
      <div className="welcome-scene" aria-hidden="true">
        <div className={'welcome-camera' + z}>
          <img className="welcome-layer welcome-sky" src={WELCOME.sky} alt="" />
          <img className="welcome-layer welcome-cloud welcome-cloud-ul" src={WELCOME.cloudUL} alt="" />
          <img className="welcome-layer welcome-cloud welcome-cloud-ur" src={WELCOME.cloudUR} alt="" />
          <img className="welcome-layer welcome-cloud welcome-cloud-ml" src={WELCOME.cloudML} alt="" />
          <img className="welcome-layer welcome-cloud welcome-cloud-mr" src={WELCOME.cloudMR} alt="" />
          <img className="welcome-layer welcome-girl" src={WELCOME.girl} alt="" />
          <img className="welcome-layer welcome-cloud welcome-cloud-ll" src={WELCOME.cloudLL} alt="" />
          <img className="welcome-layer welcome-cloud welcome-cloud-lr" src={WELCOME.cloudLR} alt="" />
        </div>
        <div className={'welcome-reveal' + z}>
          <OracleRig />
        </div>
      </div>
      <div className={'stack welcome-stack' + z} style={{ marginTop: '22vh' }}>
        <h1 className="display" style={{ margin: 0, fontSize: 'clamp(48px,6vw,84px)', lineHeight: 1 }}>
          Come closer
        </h1>
        {calling && (
          <p className="welcome-invite" role="status" aria-live="polite">
            {invite.line}
          </p>
        )}
        {listening && (
          <div className="welcome-listen">
            <ListeningCue label="Your turn: yes or no" />
          </div>
        )}
        <p className="muted" style={{ margin: '20px 0 30px', fontSize: 17 }}>
          The cards have been waiting for you.
        </p>
        <button className="btn btn-primary" onClick={onBegin}>
          Begin your reading →
        </button>
        {watching && (
          <p className="note welcome-privacy">
            Nothing is recorded.
          </p>
        )}
      </div>
    </>
  );
}
