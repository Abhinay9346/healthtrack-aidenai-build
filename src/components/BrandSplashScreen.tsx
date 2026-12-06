import { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CLINICAL_EASE } from './MotionPrimitives';

export interface BrandSplashScreenProps {
  /** Progress from 0 to 1 reflecting actual font, image, and auth readiness */
  progress: number;
  /** Gentle human-friendly subtitle shown below the wordmark */
  statusText?: string;
}

/**
 * Full-viewport branded loading overlay using the HealthTrack H + vital-pulse
 * vector emblem. Uses GPU-composited transforms, opacity, and SVG pathLength
 * for butter-smooth 60fps loading while fonts, assets, and auth settle.
 */
export function BrandSplashScreen({
  progress,
  statusText = 'Preparing your personal health journal',
}: BrandSplashScreenProps) {
  const uid = useId();
  const prefersReducedMotion = useReducedMotion();

  const bgGradientId = `splash-ht-bg-${uid}`;
  const pulseGradientId = `splash-ht-pulse-${uid}`;
  const clampedProgress = Math.max(0.08, Math.min(1, progress));

  return (
    <motion.div
      key="healthtrack-splash"
      role="status"
      aria-live="polite"
      aria-label="Loading HealthTrack"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{
        opacity: 0,
        scale: prefersReducedMotion ? 1 : 1.018,
        transition: {
          duration: prefersReducedMotion ? 0.16 : 0.44,
          ease: CLINICAL_EASE,
        },
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-gradient-to-b from-white via-[#F7F9FC] to-[#EFF4FA] px-6 select-none"
    >
      <div className="flex flex-col items-center text-center">
        {/* Emblem Container with Subtle Expanding Clinical Halo */}
        <div className="relative flex items-center justify-center">
          {!prefersReducedMotion && (
            <motion.span
              aria-hidden="true"
              initial={{ scale: 0.9, opacity: 0.45 }}
              animate={{ scale: [0.94, 1.28], opacity: [0.42, 0] }}
              transition={{
                duration: 1.85,
                repeat: Infinity,
                ease: CLINICAL_EASE,
              }}
              className="absolute inset-0 rounded-[20px] border border-blue-300/70 pointer-events-none"
            />
          )}

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.46, ease: CLINICAL_EASE }}
            className="relative w-[72px] h-[72px] rounded-[18px] shadow-[0_14px_34px_rgba(15,41,74,0.16)]"
          >
            <svg
              viewBox="0 0 40 40"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-full h-full"
              aria-hidden="true"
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
                strokeOpacity="0.16"
                strokeWidth="1"
              />

              {/* Animated vital pulse trace */}
              <motion.path
                d="M11.5 21H15.4L18.4 13.8L21.9 25.8L24.7 21H28.5"
                stroke={`url(#${pulseGradientId})`}
                strokeWidth="2.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={prefersReducedMotion ? false : { pathLength: 0, opacity: 0.4 }}
                animate={
                  prefersReducedMotion
                    ? { pathLength: 1, opacity: 1 }
                    : { pathLength: 1, opacity: [0.82, 1, 0.82] }
                }
                transition={
                  prefersReducedMotion
                    ? { duration: 0.2 }
                    : {
                        pathLength: { duration: 0.62, delay: 0.14, ease: CLINICAL_EASE },
                        opacity: {
                          duration: 1.9,
                          delay: 0.76,
                          repeat: Infinity,
                          ease: 'easeInOut',
                        },
                      }
                }
              />

              {/* Architectural H left & right pillars */}
              <motion.path
                d="M11.5 11.5V28.5"
                stroke="#FFFFFF"
                strokeWidth="3.1"
                strokeLinecap="round"
                initial={prefersReducedMotion ? false : { pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.42, delay: 0.04, ease: CLINICAL_EASE }}
              />
              <motion.path
                d="M28.5 11.5V28.5"
                stroke="#FFFFFF"
                strokeWidth="3.1"
                strokeLinecap="round"
                initial={prefersReducedMotion ? false : { pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.42, delay: 0.1, ease: CLINICAL_EASE }}
              />
            </svg>
          </motion.div>
        </div>

        {/* Brand Wordmark */}
        <motion.p
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.12, ease: CLINICAL_EASE }}
          className="mt-5 font-display text-xl font-bold tracking-tight text-slate-900"
        >
          HealthTrack
        </motion.p>

        {/* Smooth GPU-Composited Readiness Bar */}
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.18, ease: CLINICAL_EASE }}
          className="mt-4 w-36 h-[3px] rounded-full bg-slate-200/85 overflow-hidden"
          aria-hidden="true"
        >
          <motion.div
            initial={{ scaleX: 0.12 }}
            animate={{ scaleX: clampedProgress }}
            transition={{ duration: 0.42, ease: CLINICAL_EASE }}
            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#0F294A] via-blue-700 to-sky-500"
          />
        </motion.div>

        {/* Quiet Human Subtitle */}
        <motion.p
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.36, delay: 0.22, ease: CLINICAL_EASE }}
          className="mt-3 text-xs text-slate-500"
        >
          {statusText}
        </motion.p>
      </div>
    </motion.div>
  );
}
