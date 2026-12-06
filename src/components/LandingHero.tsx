import type { ReactNode } from 'react';
import { AlertCircle, ArrowDown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CLINICAL_EASE, supportsScrollObserver } from './MotionPrimitives';

export interface LandingHeroProps {
  signingIn: boolean;
  authError: string | null;
  onSignIn: () => void;
  onDismissError: () => void;
  previewSlot?: ReactNode;
}

function GoogleGlyph() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.72 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.17 14.69 3.2 12.17 3.2 7.21 3.2 3.2 7.21 3.2 12.16s4.01 8.96 8.97 8.96c5.18 0 8.61-3.64 8.61-8.77 0-.59-.06-1.04-.15-1.25z"
      />
    </svg>
  );
}

export function LandingHero({
  signingIn,
  authError,
  onSignIn,
  onDismissError,
  previewSlot,
}: LandingHeroProps) {
  const canAnimate = supportsScrollObserver();

  return (
    <section
      aria-labelledby="landing-hero-heading"
      className="relative overflow-x-clip bg-gradient-to-b from-white via-white to-[#F7F9FC] border-b border-slate-200/80"
    >
      <div className="max-w-6xl mx-auto px-6 pt-16 pb-20 lg:pt-24 lg:pb-28">
        <div className="max-w-3xl mx-auto text-center">
          {/* Quiet typographic kicker */}
          <motion.p
            initial={canAnimate ? { opacity: 0, y: 10 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: CLINICAL_EASE }}
            className="text-sm font-medium tracking-tight text-blue-700"
          >
            Personal Symptom Journal
          </motion.p>

          {/* Dominant display headline */}
          <motion.h1
            id="landing-hero-heading"
            initial={canAnimate ? { opacity: 0, y: 16 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.07, ease: CLINICAL_EASE }}
            className="mt-4 text-[clamp(2.5rem,5vw,4rem)] font-bold tracking-[-0.035em] text-slate-950 leading-[1.06]"
          >
            Understand your symptoms with everyday clarity.
          </motion.h1>

          {/* Minimal value proposition */}
          <motion.p
            initial={canAnimate ? { opacity: 0, y: 14 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.14, ease: CLINICAL_EASE }}
            className="mt-6 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mx-auto text-balance"
          >
            Log how you feel in seconds, rate severity on a simple 1–10 scale, and spot clear
            30-day patterns for your next doctor&apos;s visit.
          </motion.p>

          {/* Accessible inline authentication error */}
          <AnimatePresence initial={false}>
            {authError && (
              <motion.div
                key="hero-auth-error"
                role="alert"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.22, ease: CLINICAL_EASE }}
                className="mt-6 max-w-md mx-auto p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-start gap-2.5 text-left"
              >
                <AlertCircle
                  className="w-4 h-4 shrink-0 mt-0.5 text-rose-600"
                  aria-hidden="true"
                />
                <div className="flex-1">
                  <p>{authError}</p>
                  <button
                    type="button"
                    onClick={onDismissError}
                    className="mt-1.5 text-xs font-medium text-rose-700 underline hover:text-rose-900 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* High-contrast primary CTA + restrained secondary anchor */}
          <motion.div
            initial={canAnimate ? { opacity: 0, y: 14 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.21, ease: CLINICAL_EASE }}
            className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-3.5"
          >
            <motion.button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              whileHover={signingIn ? undefined : { y: -1 }}
              whileTap={signingIn ? undefined : { scale: 0.985 }}
              transition={{ duration: 0.16, ease: CLINICAL_EASE }}
              className="w-full sm:w-auto min-h-[48px] px-7 py-3 rounded-lg bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-60 text-white font-medium text-sm inline-flex items-center justify-center gap-2.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F294A] cursor-pointer shadow-xs whitespace-nowrap"
            >
              {signingIn ? (
                <>
                  <span
                    className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"
                    aria-hidden="true"
                  />
                  Signing you in...
                </>
              ) : (
                <>
                  <GoogleGlyph />
                  Continue with Google
                </>
              )}
            </motion.button>

            {previewSlot && (
              <a
                href="#preview"
                className="w-full sm:w-auto min-h-[48px] px-5 py-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700 hover:text-slate-950 font-medium text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                Try interactive preview
                <ArrowDown className="w-4 h-4 text-slate-400" aria-hidden="true" />
              </a>
            )}
          </motion.div>

          {/* Unboxed typographic trust summary */}
          <motion.p
            initial={canAnimate ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.55, delay: 0.28, ease: CLINICAL_EASE }}
            className="mt-7 text-xs text-slate-500 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1"
          >
            <span>Private personal account</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>Clear 30-day health trends</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>Ready for every appointment</span>
          </motion.p>
        </div>

        {/* Optional Product Preview Slot */}
        {previewSlot && (
          <motion.div
            id="preview"
            initial={canAnimate ? { opacity: 0, y: 24 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.62, delay: 0.26, ease: CLINICAL_EASE }}
            className="mt-14 lg:mt-16 max-w-4xl mx-auto scroll-mt-24"
          >
            {previewSlot}
          </motion.div>
        )}
      </div>
    </section>
  );
}
