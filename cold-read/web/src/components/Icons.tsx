/** Small line icons, drawn in the current text colour. */
import type { ReactNode } from 'react';

type P = { size?: number };
const svg = (size: number, children: ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const IconQuestion = ({ size = 22 }: P) =>
  svg(size, (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M9.4 9.3a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.3-2.6 4" />
      <circle cx="12" cy="17.4" r=".6" fill="currentColor" />
    </>
  ));

export const IconCards = ({ size = 22 }: P) =>
  svg(size, (
    <>
      <rect x="3.5" y="5.5" width="10" height="14" rx="1.6" transform="rotate(-10 8.5 12.5)" />
      <rect x="10" y="4.5" width="10" height="14" rx="1.6" transform="rotate(8 15 11.5)" />
      <path d="M15.6 9.6l-1.4 2 1.4 2 1.4-2z" />
    </>
  ));

export const IconBall = ({ size = 22 }: P) =>
  svg(size, (
    <>
      <circle cx="12" cy="10" r="7" />
      <path d="M8.6 7.6a4 4 0 0 1 3-1.7" />
      <path d="M6.5 20.5h11l-1.6-3.2H8.1z" />
    </>
  ));

export const IconEye = ({ size = 22 }: P) =>
  svg(size, (
    <>
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ));

export const IconCamera = ({ size = 16 }: P) =>
  svg(size, (
    <>
      <rect x="2.5" y="6.5" width="13" height="11" rx="2" />
      <path d="M15.5 10.5l6-3v9l-6-3" />
    </>
  ));

export const IconMic = ({ size = 16 }: P) =>
  svg(size, (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </>
  ));

export const IconTimer = ({ size = 16 }: P) =>
  svg(size, (
    <>
      <circle cx="12" cy="13.5" r="7.5" />
      <path d="M12 13.5V9.5M9.5 2.5h5" />
    </>
  ));

/** A tap: a fingertip point with a ripple around it. */
export const IconTap = ({ size = 22 }: P) =>
  svg(size, (
    <>
      <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="6.2" opacity=".7" />
      <circle cx="12" cy="12" r="9.6" opacity=".35" />
    </>
  ));

/** One of the five type orbs. */
export const IconOrb = ({ size = 22 }: P) =>
  svg(size, (
    <>
      <circle cx="12" cy="13" r="7.5" />
      <path d="M8.6 10.6a4 4 0 0 1 3-2.2" opacity=".7" />
    </>
  ));
