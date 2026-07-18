import type { ItemType } from '@shellshock/shared';

/**
 * Inline SVG glyph set. Everything is stroke-based line art in
 * `currentColor` so tier color / state color comes from CSS, no assets.
 */

type IconProps = { className?: string; style?: React.CSSProperties };

function Base({
  children,
  className,
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}): JSX.Element {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function MagnifyingGlassIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <circle cx="10.5" cy="10.5" r="6.2" />
      <line x1="15.1" y1="15.1" x2="21" y2="21" />
      <circle cx="10.5" cy="10.5" r="2.2" opacity={0.55} />
    </Base>
  );
}

export function BandageIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <rect x="3.5" y="9.5" width="17" height="5" rx="2.5" transform="rotate(-25 12 12)" />
      <line x1="9" y1="7" x2="12" y2="17" strokeWidth={1.1} opacity={0.6} />
      <line x1="12.5" y1="6" x2="15.5" y2="16" strokeWidth={1.1} opacity={0.6} />
    </Base>
  );
}

export function EjectorIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <rect x="9" y="3" width="6" height="9" rx="1.4" />
      <path d="M6 14l6 6 6-6" />
      <line x1="12" y1="9" x2="12" y2="20" strokeDasharray="1.6 2.2" opacity={0.5} />
    </Base>
  );
}

export function HandcuffsIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <circle cx="7.2" cy="12" r="4" />
      <circle cx="16.8" cy="12" r="4" />
      <line x1="10.6" y1="12" x2="13.4" y2="12" />
    </Base>
  );
}

export function SawIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <path d="M3 17l6-11 3 5.2M9 6l9 2.5-2.5 4.3M13.2 11.2L21 17" />
      <path d="M3 17l3 1.4 1-3.2M16.5 8.5l2.3-1 1.2 2.6" strokeWidth={1.2} opacity={0.7} />
    </Base>
  );
}

export function StealIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <path d="M5 20c0-4 2.5-6.2 5-6.2s5 2.2 5 6.2" />
      <circle cx="10" cy="8.4" r="3.4" />
      <path d="M15 5c1.7.3 3 1.9 3 3.8 0 1.6-.9 3-2.2 3.6" opacity={0.65} />
      <path d="M17.5 15.5l3.5-3.5m0 0h-2.6m2.6 0v2.6" strokeWidth={1.4} />
    </Base>
  );
}

export function PhoneIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <rect x="7" y="2.5" width="10" height="19" rx="2.2" />
      <line x1="10.4" y1="18.4" x2="13.6" y2="18.4" strokeWidth={2} />
      <path d="M9.5 8.5c1 1 3.9 1 4.9 0" opacity={0.5} />
    </Base>
  );
}

export function ShellSwapIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <path d="M4 9a8 8 0 0 1 14.5-4.2M20 15a8 8 0 0 1-14.5 4.2" />
      <path d="M18 2.5v3.3h-3.3M6 21.5v-3.3h3.3" />
    </Base>
  );
}

export function DoubleBarrelIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <rect x="2.5" y="6.5" width="14" height="3.2" rx="1.2" />
      <rect x="2.5" y="14.3" width="14" height="3.2" rx="1.2" />
      <line x1="16.5" y1="8" x2="21.5" y2="8" strokeWidth={2.2} />
      <line x1="16.5" y1="15.9" x2="21.5" y2="15.9" strokeWidth={2.2} />
    </Base>
  );
}

export function DontDoThatIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <circle cx="12" cy="12" r="8.6" />
      <line x1="6.2" y1="6.2" x2="17.8" y2="17.8" />
    </Base>
  );
}

export function CrosshairIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <circle cx="12" cy="12" r="6.8" />
      <line x1="12" y1="2.2" x2="12" y2="6.6" />
      <line x1="12" y1="17.4" x2="12" y2="21.8" />
      <line x1="2.2" y1="12" x2="6.6" y2="12" />
      <line x1="17.4" y1="12" x2="21.8" y2="12" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
    </Base>
  );
}

export function ShotgunGlyph(p: IconProps): JSX.Element {
  // used as a fallback glyph, not the centerpiece gun
  return (
    <Base {...p}>
      <path d="M2 15.5h13l2.5-2.5H22M15 15.5V19M9 15.5l-1.5-6.5h5L14 15.5" />
    </Base>
  );
}

export function SkullIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <path d="M12 3.2c-4 0-7 3-7 6.8 0 2.3 1.1 3.9 2.4 5V17c0 .6.4 1 1 1h1.1v2.1c0 .5.4.9.9.9h3.2c.5 0 .9-.4.9-.9V18h1.1c.6 0 1-.4 1-1v-2c1.3-1.1 2.4-2.7 2.4-5 0-3.8-3-6.8-7-6.8Z" />
      <circle cx="9.3" cy="10.4" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="14.7" cy="10.4" r="1.3" fill="currentColor" stroke="none" />
    </Base>
  );
}

export function ShieldIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <path d="M12 2.5l7.5 3v6c0 5-3.2 8.4-7.5 10-4.3-1.6-7.5-5-7.5-10v-6l7.5-3Z" />
    </Base>
  );
}

export function LockIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <rect x="5" y="10.5" width="14" height="9.5" rx="1.6" />
      <path d="M8 10.5V7.2a4 4 0 0 1 8 0v3.3" />
    </Base>
  );
}

export function FlagIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <line x1="6" y1="3" x2="6" y2="21" />
      <path d="M6 4.5l12 2.6-12 2.6" />
    </Base>
  );
}

export function GearIcon(p: IconProps): JSX.Element {
  return (
    <Base {...p}>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.6v2.6M12 18.8v2.6M21.4 12h-2.6M5.2 12H2.6M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8M18.4 18.4l-1.8-1.8M7.4 7.4 5.6 5.6" />
    </Base>
  );
}

export function HeartIcon({ filled, className }: { filled: boolean; className?: string }): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 20.4S3.6 15 3.6 9.1C3.6 6.2 5.9 4 8.6 4c1.6 0 3 .8 3.4 2 .4-1.2 1.8-2 3.4-2 2.7 0 5 2.2 5 5.1 0 5.9-8.4 11.3-8.4 11.3Z"
        fill={filled ? 'var(--blood-bright)' : 'none'}
        stroke={filled ? 'var(--blood-bright)' : 'var(--bone-faint)'}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ShellCasingIcon({ shell, className }: { shell: 'live' | 'blank'; className?: string }): JSX.Element {
  return (
    <svg viewBox="0 0 10 22" className={className} aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="8"
        height="20"
        rx="3"
        fill={shell === 'live' ? 'var(--blood-bright)' : 'var(--blank-bright)'}
        opacity={0.9}
      />
    </svg>
  );
}

export const ITEM_ICONS: Record<ItemType, (p: IconProps) => JSX.Element> = {
  magnifying_glass: MagnifyingGlassIcon,
  bandage: BandageIcon,
  ejector: EjectorIcon,
  handcuffs: HandcuffsIcon,
  saw: SawIcon,
  steal: StealIcon,
  phone: PhoneIcon,
  shell_swap: ShellSwapIcon,
  double_barrel: DoubleBarrelIcon,
  dont_do_that: DontDoThatIcon,
};
