import { useEffect, useRef } from 'react';
import type { SensingStatus } from '../logic/sensors';

/**
 * Small corner panel shown while the camera and mic are on: a mirrored
 * self-view so visitors can keep their face and hands in frame, and three
 * lights for what is being picked up right now. Nothing is recorded.
 */
export function SensingBadge({ status, stream }: { status: SensingStatus; stream: MediaStream | null }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.srcObject = stream;
    if (stream) v.play().catch(() => undefined);
  }, [stream, status.access]);

  if (status.access === 'idle') return null;

  if (status.access === 'asking') {
    return (
      <div className="sense-badge is-note" role="status">
        <p className="sense-msg">Allow the camera and microphone in your browser to let me observe you.</p>
      </div>
    );
  }
  if (status.access === 'denied' || status.access === 'unavailable') {
    return (
      <div className="sense-badge is-note" role="status">
        <p className="sense-msg">
          {status.access === 'denied'
            ? 'Camera and microphone are blocked, so your fortune will come from your answers alone.'
            : 'No camera or microphone found, so your fortune will come from your answers alone.'}
        </p>
      </div>
    );
  }

  // Only says something when there is something to act on.
  let label = '';
  if (status.models === 'loading') label = 'Getting ready';
  else if (status.models === 'failed') label = 'Listening only';
  else if (status.sampling && !status.body) label = 'Move into view';

  return (
    <div className="sense-badge" role="status" aria-live="polite" title="Camera and mic on. Nothing is recorded.">
      <video ref={videoRef} className="sense-video" muted playsInline autoPlay aria-hidden="true" />
      <div className="sense-lights">
        <Light on={status.face} label="Face" />
        <Light on={status.hands} label="Hands" />
        <Light on={status.voice} label="Voice" />
      </div>
      {label && <p className="sense-msg">{label}</p>}
    </div>
  );
}

function Light({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={'sense-light' + (on ? ' on' : '')}>
      <span className="sense-dot" aria-hidden="true" />
      {label}
    </span>
  );
}
