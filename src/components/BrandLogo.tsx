import { useId } from 'react';

export interface BrandMarkProps {
  className?: string;
  /** Decorative by default when paired with visible "HealthTrack" text */
  decorative?: boolean;
}

/**
 * Custom HealthTrack brand mark: geometric "H" monogram bridged by a luminous
 * clinical pulse line inside a sculpted Clinical Navy emblem.
 */
export function BrandMark({ className = 'w-8 h-8', decorative = true }: BrandMarkProps) {
  const uid = useId();
  const bgGradientId = `ht-bg-${uid}`;
  const pulseGradientId = `ht-pulse-${uid}`;

  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden={decorative ? 'true' : undefined}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'HealthTrack logo'}
    >
      <defs>
        <linearGradient
          id={bgGradientId}
          x1="4"
          y1="2"
          x2="36"
          y2="38"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#173D6E" />
          <stop offset="100%" stopColor="#0B1F3A" />
        </linearGradient>
        <linearGradient
          id={pulseGradientId}
          x1="11"
          y1="20"
          x2="29"
          y2="20"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#93C5FD" />
          <stop offset="50%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#93C5FD" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="10" fill={`url(#${bgGradientId})`} />
      <rect
        x="1.5"
        y="1.5"
        width="37"
        height="37"
        rx="9.5"
        stroke="#FFFFFF"
        strokeOpacity="0.14"
        strokeWidth="1"
      />
      <path
        d="M11.5 21H15.4L18.4 13.8L21.9 25.8L24.7 21H28.5"
        stroke={`url(#${pulseGradientId})`}
        strokeWidth="2.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.5 11.5V28.5M28.5 11.5V28.5"
        stroke="#FFFFFF"
        strokeWidth="3.1"
        strokeLinecap="round"
      />
    </svg>
  );
}
