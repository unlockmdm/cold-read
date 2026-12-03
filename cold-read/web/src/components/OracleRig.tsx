import { CHAR } from '../assets';
import type { Mouth } from '../logic/voice';

/**
 * The layered fortune teller (char-00 to char-15), stacked full-frame.
 * Hair sways, hands float, head bobs, she blinks, and the third-eye iris is
 * masked by the eye white. Pass `mouth` to animate the three mouth frames
 * (lip sync); without it only the resting mouth is drawn.
 */
export function OracleRig({ mouth, talking = false }: { mouth?: Mouth; talking?: boolean }) {
  const mask = `url('${CHAR.eyeWhite}')`;
  const op = (frame: Mouth) =>
    frame === 'rest' ? (mouth === 'rest' || !talking ? 1 : 0) : talking && mouth === frame ? 1 : 0;

  return (
    <>
      <img className="char-layer" src={CHAR.sky} alt="" />
      <img className="char-layer" src={CHAR.backHair} alt="" />
      <div className="char-body">
        <img className="char-layer char-hair-l" src={CHAR.hairLeft} alt="" />
        <img className="char-layer char-hair-r" src={CHAR.hairRight} alt="" />
        <img className="char-layer char-cloak" src={CHAR.cloak} alt="" />
        <img className="char-layer char-hand-a" src={CHAR.handA} alt="" />
        <img className="char-layer char-hand-b" src={CHAR.handB} alt="" />
        <img className="char-layer char-head" src={CHAR.head} alt="" />
        <img className="char-layer" src={CHAR.eyeWhite} alt="" />
        <img className="char-layer char-iris" src={CHAR.iris} alt="" style={{ maskImage: mask, WebkitMaskImage: mask }} />
        <img className="char-layer" src={CHAR.eyeOutline} alt="" />
        {mouth === undefined ? (
          <img className="char-layer" src={CHAR.mouthRest} alt="" />
        ) : (
          <>
            <img className="char-layer" src={CHAR.mouthRest} alt="" style={{ opacity: op('rest') }} />
            <img className="char-layer" src={CHAR.mouthOpen} alt="" style={{ opacity: op('open') }} />
            <img className="char-layer" src={CHAR.mouthTeeth} alt="" style={{ opacity: op('teeth') }} />
          </>
        )}
        <img className="char-layer char-blink" src={CHAR.blink} alt="" />
      </div>
      <img className="char-layer" src={CHAR.foreground} alt="" />
    </>
  );
}
