import { type ReactNode } from 'react';
import { motion, useScroll, useSpring } from 'motion/react';

/**
 * Shared clinical deceleration curve (smooth settling within 180-450ms, compositor-only).
 */
export const CLINICAL_EASE = [0.16, 1, 0.3, 1] as const;

export const CLINICAL_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 34,
  mass: 0.85,
};

/**
 * Detects real browser viewport environments that support IntersectionObserver.
 * Keeps SSR (`renderToStaticMarkup`) and `jsdom` unit tests immediately visible with zero warnings.
 */
export function supportsScrollObserver(): boolean {
  return typeof window !== 'undefined' && typeof IntersectionObserver !== 'undefined';
}

/**
 * Ultra-thin 2px clinical navy-to-cobalt scroll-progress indicator pinned along a sticky header edge.
 * Animates only GPU-composited `scaleX`.
 */
export function ScrollProgressBar({ className = '' }: { className?: string }) {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 32,
    restDelta: 0.001,
  });

  if (typeof window === 'undefined') {
    return null;
  }

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className={`h-[2px] w-full origin-left bg-gradient-to-r from-[#0F294A] via-blue-700 to-sky-600 pointer-events-none ${className}`}
    />
  );
}

interface ScrollRevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  duration?: number;
}

/**
 * Smooth scroll-triggered reveal using compositor-only transform + opacity.
 * Automatically renders immediately in SSR/jsdom and honors `prefers-reduced-motion` via MotionConfig.
 */
export function ScrollReveal({
  children,
  className,
  delay = 0,
  y = 18,
  duration = 0.48,
}: ScrollRevealProps) {
  if (!supportsScrollObserver()) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration, delay, ease: CLINICAL_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface StaggerGroupProps {
  children: ReactNode;
  className?: string;
  staggerDelay?: number;
  delayChildren?: number;
  scrollTriggered?: boolean;
}

export function StaggerGroup({
  children,
  className,
  staggerDelay = 0.065,
  delayChildren = 0.03,
  scrollTriggered = true,
}: StaggerGroupProps) {
  if (!supportsScrollObserver()) {
    return <div className={className}>{children}</div>;
  }

  const variants = {
    hidden: {},
    visible: {
      transition: {
        staggerChildren: staggerDelay,
        delayChildren,
      },
    },
  };

  if (scrollTriggered) {
    return (
      <motion.div
        variants={variants}
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.12 }}
        className={className}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div variants={variants} initial="hidden" animate="visible" className={className}>
      {children}
    </motion.div>
  );
}

interface StaggerItemProps {
  children: ReactNode;
  className?: string;
  y?: number;
}

export function StaggerItem({ children, className, y = 14 }: StaggerItemProps) {
  if (!supportsScrollObserver()) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.42, ease: CLINICAL_EASE },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
