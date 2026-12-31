'use client';

import { useId } from 'react';

interface MotivationLogoProps {
  /** Compact fits the sidebar rail/drawer; large fits the auth screen hero card. */
  size?: 'sm' | 'lg';
  className?: string;
}

export function MotivationMark({ className }: { className?: string }) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const leftPillarGrad = `${uid}-left`;
  const downFoldGrad = `${uid}-down`;
  const checkGrad = `${uid}-check`;
  const rightPillarGrad = `${uid}-right`;
  const foldShadowGrad = `${uid}-fold-shadow`;
  const sheenGrad = `${uid}-sheen`;
  const leftClip = `${uid}-left-clip`;
  const rightClip = `${uid}-right-clip`;

  return (
    <svg
      className={className}
      viewBox="0 0 60 50"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        {/* Left vertical pillar — rich emerald to deep forest */}
        <linearGradient id={leftPillarGrad} x1="10" y1="11" x2="10" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--logo-emerald)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--logo-forest)' }} />
        </linearGradient>

        {/* Left descending fold — vibrant emerald turning into deep valley */}
        <linearGradient id={downFoldGrad} x1="9" y1="15" x2="27" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--logo-mint)' }} />
          <stop offset="42%" style={{ stopColor: 'var(--logo-emerald)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--logo-forest)' }} />
        </linearGradient>

        {/* Ascending checkmark wing — energetic forest to luminous mint */}
        <linearGradient id={checkGrad} x1="25" y1="35" x2="54" y2="6" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--logo-forest)' }} />
          <stop offset="38%" style={{ stopColor: 'var(--logo-emerald)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--logo-mint)' }} />
        </linearGradient>

        {/* Right tucked pillar — deep emerald shifting into pine-teal */}
        <linearGradient id={rightPillarGrad} x1="44" y1="22" x2="44" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--logo-emerald)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--logo-teal)' }} />
        </linearGradient>

        {/* Origami cast shadow inside folds */}
        <linearGradient id={foldShadowGrad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#041c12" stopOpacity="0.44" />
          <stop offset="100%" stopColor="#041c12" stopOpacity="0" />
        </linearGradient>

        {/* Satin highlight glint running along rising checkmark */}
        <linearGradient id={sheenGrad} x1="28" y1="31" x2="50" y2="9" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="55%" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.42" />
        </linearGradient>

        <clipPath id={leftClip}>
          <path d="M 4.5 16.5 A 5.5 5.5 0 0 1 15.5 16.5 L 15.5 40.5 A 5.5 5.5 0 0 1 4.5 40.5 Z" />
        </clipPath>

        <clipPath id={rightClip}>
          <path d="M 38.5 35.4 Q 38.5 34.0 39.5 33.0 L 47.6 24.9 Q 49.5 23.0 49.5 25.7 L 49.5 40.5 A 5.5 5.5 0 0 1 38.5 40.5 Z" />
        </clipPath>
      </defs>

      {/* Plane 1: Left upright pillar with cast fold shadow */}
      <path
        d="M 4.5 16.5 A 5.5 5.5 0 0 1 15.5 16.5 L 15.5 40.5 A 5.5 5.5 0 0 1 4.5 40.5 Z"
        fill={`url(#${leftPillarGrad})`}
      />
      <g clipPath={`url(#${leftClip})`}>
        <polygon points="4.5,18.2 15.5,29.2 15.5,39.5 4.5,28.5" fill={`url(#${foldShadowGrad})`} />
      </g>

      {/* Plane 4: Right tucked pillar separated by diagonal checkmark cut */}
      <path
        d="M 38.5 35.4 Q 38.5 34.0 39.5 33.0 L 47.6 24.9 Q 49.5 23.0 49.5 25.7 L 49.5 40.5 A 5.5 5.5 0 0 1 38.5 40.5 Z"
        fill={`url(#${rightPillarGrad})`}
      />
      <g clipPath={`url(#${rightClip})`}>
        <polygon points="38.5,33.2 49.5,22.2 49.5,29.5 38.5,40.5" fill={`url(#${foldShadowGrad})`} />
      </g>

      {/* Plane 2: Left descending ribbon fold */}
      <path
        d="M 10 16.5 L 27 33.5"
        stroke={`url(#${downFoldGrad})`}
        strokeWidth="11"
        strokeLinecap="round"
      />

      {/* Subtle shadow at the valley crease where the checkmark sweeps over */}
      <path
        d="M 21.8 28.3 L 27.6 34.1"
        stroke="#041c12"
        strokeOpacity="0.22"
        strokeWidth="11"
        strokeLinecap="round"
      />

      {/* Plane 3: Rising checkmark wing extending past right shoulder */}
      <path
        d="M 27 33.5 L 51.5 9"
        stroke={`url(#${checkGrad})`}
        strokeWidth="11"
        strokeLinecap="round"
      />

      {/* Subtle satin ribbon sheen along rising checkmark */}
      <path
        d="M 29.5 29.8 L 49.5 9.8"
        stroke={`url(#${sheenGrad})`}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function MotivationLogo({ size = 'sm', className }: MotivationLogoProps) {
  return (
    <div
      className={`brand-lockup ${size === 'lg' ? 'brand-lockup-lg' : ''} ${className ?? ''}`.trim()}
      aria-label="Motivation"
    >
      <div className="brand-logo" aria-hidden="true">
        <MotivationMark />
      </div>
      <div className="brand-info" aria-hidden="true">
        <span className="brand-wordmark">otivation</span>
        <span className="brand-track">
          <span className="brand-underline" />
          <span className="brand-dot" />
        </span>
      </div>
    </div>
  );
}
