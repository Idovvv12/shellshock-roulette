import { forwardRef } from 'react';

/**
 * Side-view pump shotgun silhouette, bone/steel tones, drawn pointing to
 * the right (0deg) by default. The director rotates this element around
 * its own center to aim it at whichever seat currently holds the gun.
 * Kept as a single group so GSAP can transform the whole weapon at once.
 */
export const GunSVG = forwardRef<SVGSVGElement>(function GunSVG(_props, ref): JSX.Element {
  return (
    <svg ref={ref} viewBox="0 0 220 70" style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#dcd6c8" />
          <stop offset="45%" stopColor="#8f897c" />
          <stop offset="100%" stopColor="#4a463d" />
        </linearGradient>
        <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#5a4028" />
          <stop offset="100%" stopColor="#2e2013" />
        </linearGradient>
      </defs>
      {/* stock */}
      <path d="M6 40 L34 30 L34 46 L10 52 Z" fill="url(#wood)" stroke="#1a1108" strokeWidth="1" />
      {/* receiver */}
      <rect x="32" y="26" width="30" height="22" rx="3" fill="url(#steel)" stroke="#211d16" strokeWidth="1" />
      {/* trigger guard */}
      <path d="M46 48 q-2 10 8 10 q8 0 8 -8" fill="none" stroke="#211d16" strokeWidth="2.4" strokeLinecap="round" />
      {/* pump */}
      <rect x="66" y="34" width="30" height="12" rx="4" fill="#2b2822" stroke="#141210" strokeWidth="1" />
      {/* barrel + magazine tube */}
      <rect x="60" y="27" width="150" height="7" rx="3" fill="url(#steel)" stroke="#211d16" strokeWidth="1" />
      <rect x="70" y="37" width="118" height="5" rx="2.5" fill="#3a352c" stroke="#141210" strokeWidth="0.8" />
      {/* muzzle */}
      <rect x="204" y="26" width="10" height="9" rx="1.5" fill="#1c1a15" />
      {/* front sight */}
      <rect x="196" y="21" width="2.4" height="6" fill="#d8d2c2" />
      {/* hammer / rear detail */}
      <path d="M32 30 l-6 -5 v9 z" fill="#1c1a15" />
    </svg>
  );
});
