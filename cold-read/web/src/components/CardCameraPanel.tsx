import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/**
 * Operator panel for pairing the phone that watches the table. Shows a QR
 * code for the phone to scan and whether the phone is connected.
 */
export function CardCameraPanel({
  getUrl,
  server,
  phone,
  onClose,
}: {
  getUrl: () => Promise<{ url: string; tunnel: boolean }>;
  server: boolean;
  phone: boolean;
  onClose: () => void;
}) {
  const [url, setUrl] = useState('');
  const [tunnel, setTunnel] = useState(false);
  const [qr, setQr] = useState('');

  useEffect(() => {
    let live = true;
    getUrl().then(async ({ url: u, tunnel: t }) => {
      if (!live) return;
      setUrl(u);
      setTunnel(t);
      setQr(await QRCode.toDataURL(u, { margin: 0, width: 400, color: { dark: '#141116', light: '#f3ece4' } }));
    });
    return () => {
      live = false;
    };
  }, [getUrl, server]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="pair-scrim" onClick={onClose}>
      <div className="pair-panel" role="dialog" aria-label="Card camera" onClick={(e) => e.stopPropagation()}>
        <span className="eyebrow">Card camera</span>
        <h2 className="display" style={{ margin: 0, fontSize: 34 }}>
          Pair a phone
        </h2>
        {qr ? <img className="pair-qr" src={qr} alt="QR code for the card camera page" /> : <div className="pair-qr" />}
        <span className="pair-url">{url}</span>
        <div className="pair-state">
          <span className={'cam-dot-inline'} style={{ width: 8, height: 8, borderRadius: '50%', background: phone ? '#7fc28a' : server ? '#e39a6f' : '#d46a6a' }} />
          {phone ? 'Phone connected' : server ? 'Waiting for the phone' : 'Server not running. Start it with npm run dev in cold-read/server'}
        </div>
        {tunnel ? (
          <ol className="pair-steps">
            <li>Scan the code with the phone camera and open the link. Any network works, even mobile data.</li>
            <li>If ngrok shows a warning page first, tap Visit Site.</li>
            <li>Tap Start, allow the camera and prop the phone so it looks down at the table.</li>
          </ol>
        ) : (
          <ol className="pair-steps">
            <li>Best: run npm run tunnel in cold-read/web, then reopen this panel. That works on any Wi-Fi, including school networks.</li>
            <li>Without it, the phone must be on the same Wi-Fi, the network must let devices see each other and the Mac firewall must allow incoming connections.</li>
            <li>The phone warns that the connection is not private, because the certificate is self-signed. Choose to continue.</li>
          </ol>
        )}
        <button className="btn btn-secondary" style={{ padding: '12px 22px' }} onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}
