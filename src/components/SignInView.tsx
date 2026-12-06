import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Menu,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import editorialPatientCareImg from '../assets/images/editorial_patient_care_1796552634524.jpg';
import { BrandMark } from './BrandLogo';
import {
  CLINICAL_EASE,
  CLINICAL_SPRING,
  ScrollProgressBar,
  ScrollReveal,
  StaggerGroup,
  StaggerItem,
} from './MotionPrimitives';
import { LandingHero } from './LandingHero';
import { LandingPreview } from './LandingPreview';

interface SignInViewProps {
  signingIn: boolean;
  authError: string | null;
  onSignIn: () => void;
  onDismissError: () => void;
}

const NAV_LINKS = [
  { id: 'features', label: 'Features' },
  { id: 'workflow', label: 'How It Works' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'faq', label: 'FAQ' },
] as const;

const PRIVACY_COMMITMENTS = [
  {
    index: '01.',
    title: 'Private Google Sign-In',
    description:
      'Access your personal journal with your verified Google account—no extra passwords to remember, manage, or reset.',
  },
  {
    index: '02.',
    title: 'Visible Only to You',
    description:
      'Your symptom history belongs strictly to your account. No other person can view, search, or access your personal health notes.',
  },
  {
    index: '03.',
    title: 'Dependable, Unaltered Timeline',
    description:
      'Every saved check-in is preserved in chronological order so you and your doctor can rely on an accurate record of what happened and when.',
  },
  {
    index: '04.',
    title: 'Clean, Duplicate-Free Tracking',
    description:
      'Built-in safeguards quietly prevent accidental double entries if you tap twice or check in on a slow mobile connection.',
  },
] as const;

const WORKFLOW_STEPS = [
  {
    index: '01.',
    title: 'Check in when symptoms appear',
    body: 'Write a short note in your own words and pick a severity level from 1 to 10. Log the current moment or choose an earlier time from your day.',
  },
  {
    index: '02.',
    title: 'Build your personal timeline',
    body: 'Every check-in saves automatically to your private journal in chronological order, keeping your complete health history organized and easy to search.',
  },
  {
    index: '03.',
    title: 'Bring clearer insights to every visit',
    body: 'Review your 30-day trend chart and filter by mild, moderate, or severe days—giving your doctor real answers instead of rough guesswork.',
  },
] as const;

const CARE_CONVERSATION_HIGHLIGHTS = [
  {
    title: 'Walk into appointments prepared',
    body: 'Instead of trying to recall when a symptom started three weeks ago, open a clear timeline organized by date, description, and severity.',
  },
  {
    title: 'Spot triggers and recovery early',
    body: 'Seeing daily averages over 30 days helps reveal whether rest, medication changes, or daily habits are moving you in the right direction.',
  },
  {
    title: 'Calm, distraction-free daily logging',
    body: 'Designed to feel quiet and supportive even on rough days—check in from your phone or computer in under 30 seconds.',
  },
] as const;

const FAQ_ITEMS = [
  {
    id: 'privacy',
    question: 'Who can see my symptom journal?',
    answer:
      'Only you. Every symptom note and chart is tied strictly to your signed-in personal account and kept completely private from other users.',
  },
  {
    id: 'gaps',
    question: 'Why are days without entries left blank on the 30-day chart?',
    answer:
      'Leaving quiet days blank keeps your health chart honest. Rather than guessing or drawing artificial lines across days you did not log, HealthTrack displays only the entries you actually recorded.',
  },
  {
    id: 'backdate',
    question: 'Can I log a symptom that happened earlier in the day or while traveling?',
    answer:
      'Yes. Simply choose "Custom time" when recording an entry to pick an earlier date and time. Your timeline automatically stays in exact chronological order, even across time zones.',
  },
  {
    id: 'try-sample',
    question: 'Can I explore HealthTrack before entering my own symptoms?',
    answer:
      'Yes. Once you sign in, you can load a small set of sample entries with one click to see how the 30-day chart, search bar, and severity filters work before tracking your own health.',
  },
] as const;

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

export function SignInView({
  signingIn,
  authError,
  onSignIn,
  onDismissError,
}: SignInViewProps) {
  const [scrolled, setScrolled] = useState(false);
  const [activeNav, setActiveNav] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaqId, setOpenFaqId] = useState<string | null>('privacy');
  const [editorialImgError, setEditorialImgError] = useState(false);

  // Scroll-aware navbar surface elevation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Scrollspy active section highlighting
  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const ids = NAV_LINKS.map((l) => l.id);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveNav(visible[0].target.id);
        }
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: [0.1, 0.4] },
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Close mobile menu on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const scrollToTop = () => {
    setActiveNav('');
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Sticky Minimalist 3-Zone Top Navbar */}
      <header
        className={`sticky top-0 z-40 transition-all duration-200 ${
          scrolled
            ? 'bg-white/88 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
            : 'bg-white/95 border-b border-transparent'
        }`}
      >
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={scrollToTop}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F294A] rounded-md"
          >
            <BrandMark className="w-8 h-8 shadow-xs rounded-lg" />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              HealthTrack
            </span>
          </button>

          {/* Zone 2: 4 Clean Single-Line Nav Links with Scrollspy */}
          <nav
            aria-label="Primary landing navigation"
            className="hidden md:flex items-center gap-7 text-sm text-slate-600"
          >
            {NAV_LINKS.map((link) => {
              const isActive = activeNav === link.id;
              return (
                <a
                  key={link.id}
                  href={`#${link.id}`}
                  onClick={() => setActiveNav(link.id)}
                  className={`relative py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    isActive ? 'text-slate-900 font-medium' : 'hover:text-slate-900'
                  }`}
                >
                  {link.label}
                  {isActive && (
                    <motion.span
                      layoutId="landing-nav-active-underline"
                      transition={CLINICAL_SPRING}
                      aria-hidden="true"
                      className="absolute left-0 right-0 -bottom-0.5 h-[1.5px] bg-blue-700 rounded-full"
                    />
                  )}
                </a>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action + Mobile Menu Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.16, ease: CLINICAL_EASE }}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              {signingIn ? 'Signing in...' : 'Sign in'}
            </motion.button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Navigation */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.nav
              aria-label="Mobile landing navigation"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: CLINICAL_EASE }}
              className="md:hidden border-t border-slate-200/80 bg-white px-6 py-4 space-y-1 shadow-sm"
            >
              {NAV_LINKS.map((link) => (
                <a
                  key={link.id}
                  href={`#${link.id}`}
                  onClick={() => {
                    setActiveNav(link.id);
                    setMobileMenuOpen(false);
                  }}
                  className="block py-2.5 text-sm font-medium text-slate-700 hover:text-blue-800 transition-colors"
                >
                  {link.label}
                </a>
              ))}
            </motion.nav>
          )}
        </AnimatePresence>

        <ScrollProgressBar />
      </header>

      <main className="flex-1">
        {/* 1. HERO SECTION */}
        <LandingHero
          signingIn={signingIn}
          authError={authError}
          onSignIn={onSignIn}
          onDismissError={onDismissError}
          previewSlot={<LandingPreview />}
        />

        {/* 2. FEATURES — Asymmetric Minimalist Bento Grid */}
        <section id="features" className="scroll-mt-20 bg-white py-20 lg:py-28">
          <div className="max-w-6xl mx-auto px-6">
            <ScrollReveal>
              <div className="max-w-2xl">
                <p className="text-sm font-medium text-blue-700">Features</p>
                <h2 className="mt-2.5 text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-slate-900">
                  Everything you need to keep a clear, dependable health log.
                </h2>
                <p className="mt-3 text-base text-slate-600 leading-relaxed">
                  Thoughtfully designed for everyday check-ins, helping you turn scattered notes
                  into an organized view of how you feel over time.
                </p>
              </div>
            </ScrollReveal>

            <StaggerGroup
              staggerDelay={0.08}
              className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-5"
            >
              {/* Bento Card 1 (7 cols) */}
              <StaggerItem className="lg:col-span-7">
                <article className="h-full p-7 rounded-2xl bg-[#F7F9FC] border border-slate-200/90 flex flex-col justify-between transition-all duration-200 hover:bg-white hover:border-blue-200/90">
                  <div>
                    <span className="font-mono text-xs font-medium text-blue-700 tabular-nums">
                      01. Clear 30-Day Trends
                    </span>
                    <h3 className="mt-3 text-xl font-semibold text-slate-900">
                      See how your symptoms shift across the past month.
                    </h3>
                    <p className="mt-2.5 text-sm text-slate-600 leading-relaxed max-w-xl">
                      HealthTrack summarizes your daily average severity over the last 30 days so
                      you can recognize flares, triggers, and steady improvement at a glance. Days
                      you don&apos;t log stay cleanly open—never filled with guesswork.
                    </p>
                  </div>
                  <div className="mt-8 pt-5 border-t border-slate-200/70 grid grid-cols-3 gap-4 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">30-day view</p>
                      <p className="mt-0.5 text-slate-500">Rolling daily averages</p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">1–10 scale</p>
                      <p className="mt-0.5 text-slate-500">Simple daily ratings</p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">Honest gaps</p>
                      <p className="mt-0.5 text-slate-500">Real entries only</p>
                    </div>
                  </div>
                </article>
              </StaggerItem>

              {/* Bento Card 2 (5 cols) */}
              <StaggerItem className="lg:col-span-5">
                <article className="h-full p-7 rounded-2xl bg-[#F7F9FC] border border-slate-200/90 flex flex-col justify-between transition-all duration-200 hover:bg-white hover:border-blue-200/90">
                  <div>
                    <span className="font-mono text-xs font-medium text-blue-700 tabular-nums">
                      02. Flexible Check-Ins
                    </span>
                    <h3 className="mt-3 text-xl font-semibold text-slate-900">
                      Log in the moment, or add a note from earlier today.
                    </h3>
                    <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                      Record how you feel right away or pick an earlier time if you were busy. Your
                      timeline stays neatly ordered automatically—even while traveling.
                    </p>
                  </div>
                  <div className="mt-8 p-3.5 rounded-xl bg-white border border-slate-200/80 text-xs space-y-2 tabular-nums">
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Morning check-in · 8:15 AM</span>
                      <span className="font-mono font-medium text-emerald-800">2/10 Mild</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-800 font-medium pt-2 border-t border-slate-100">
                      <span>Evening follow-up · 6:40 PM</span>
                      <span className="font-mono text-amber-800">4/10 Moderate</span>
                    </div>
                  </div>
                </article>
              </StaggerItem>

              {/* Bento Card 3 (5 cols) */}
              <StaggerItem className="lg:col-span-5">
                <article className="h-full p-7 rounded-2xl bg-[#F7F9FC] border border-slate-200/90 flex flex-col justify-between transition-all duration-200 hover:bg-white hover:border-blue-200/90">
                  <div>
                    <span className="font-mono text-xs font-medium text-blue-700 tabular-nums">
                      03. Guided Severity Scale
                    </span>
                    <h3 className="mt-3 text-xl font-semibold text-slate-900">
                      Clear ratings that mean the same thing every day.
                    </h3>
                    <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                      Helpful guidance for Mild, Moderate, Severe, and Critical levels takes the
                      hesitation out of rating discomfort—keeping your notes consistent week after
                      week.
                    </p>
                  </div>
                  <p className="mt-8 pt-5 border-t border-slate-200/70 text-xs text-slate-500">
                    Plain-language scale · Under 30 seconds per check-in
                  </p>
                </article>
              </StaggerItem>

              {/* Bento Card 4 (7 cols) */}
              <StaggerItem className="lg:col-span-7">
                <article className="h-full p-7 rounded-2xl bg-[#F7F9FC] border border-slate-200/90 flex flex-col justify-between transition-all duration-200 hover:bg-white hover:border-blue-200/90">
                  <div>
                    <span className="font-mono text-xs font-medium text-blue-700 tabular-nums">
                      04. Appointment-Ready History
                    </span>
                    <h3 className="mt-3 text-xl font-semibold text-slate-900">
                      Find any past symptom before you sit down with your doctor.
                    </h3>
                    <p className="mt-2.5 text-sm text-slate-600 leading-relaxed max-w-xl">
                      Search your entire journal by keyword or filter instantly by Mild, Moderate,
                      or Severe days. Your complete history stays organized chronologically so
                      nothing important gets forgotten.
                    </p>
                  </div>
                  <div className="mt-8 pt-5 border-t border-slate-200/70 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                    <span className="text-slate-700 font-medium">Full personal timeline</span>
                    <span aria-hidden="true">·</span>
                    <span>Instant keyword search</span>
                    <span aria-hidden="true">·</span>
                    <span>Severity filters</span>
                    <span aria-hidden="true">·</span>
                    <span>Easy mobile &amp; desktop review</span>
                  </div>
                </article>
              </StaggerItem>
            </StaggerGroup>
          </div>
        </section>

        {/* 3. EDITORIAL CARE SPOTLIGHT — Human Healthcare Visual Moment */}
        <section className="border-t border-slate-200/80 bg-[#F7F9FC] py-20 lg:py-28">
          <div className="max-w-6xl mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
              <ScrollReveal className="lg:col-span-6">
                <div className="h-full min-h-[300px] rounded-2xl overflow-hidden border border-slate-200/90 bg-slate-100">
                  {!editorialImgError ? (
                    <img
                      src={editorialPatientCareImg}
                      alt="Patient and physician calmly reviewing daily symptom notes together during a consultation"
                      referrerPolicy="no-referrer"
                      onError={() => setEditorialImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full min-h-[320px] bg-gradient-to-br from-[#0F294A] via-blue-900 to-slate-900 p-8 flex flex-col justify-end text-white">
                      <BrandMark className="w-9 h-9 mb-3 rounded-lg" />
                      <p className="font-display text-lg font-semibold">
                        Built for clearer care conversations
                      </p>
                      <p className="mt-1 text-sm text-blue-100/85">
                        Walk into every appointment with calm, accurate health context.
                      </p>
                    </div>
                  )}
                </div>
              </ScrollReveal>

              <ScrollReveal delay={0.08} className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-sm font-medium text-blue-700">Better Care Conversations</p>
                <h2 className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Turn everyday observations into meaningful doctor visits.
                </h2>
                <p className="mt-3.5 text-sm sm:text-base text-slate-600 leading-relaxed">
                  Appointments move quickly, and remembering how you felt two weeks ago can be
                  difficult. HealthTrack keeps your observations clear so every minute with your
                  clinician counts.
                </p>

                <div className="mt-7 divide-y divide-slate-200/80 border-t border-slate-200/80">
                  {CARE_CONVERSATION_HIGHLIGHTS.map((item) => (
                    <div key={item.title} className="py-4">
                      <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                      <p className="mt-1 text-sm text-slate-600 leading-relaxed">{item.body}</p>
                    </div>
                  ))}
                </div>
              </ScrollReveal>
            </div>
          </div>
        </section>

        {/* 4. HOW IT WORKS — Clean Horizontal Editorial Rhythm */}
        <section
          id="workflow"
          className="scroll-mt-20 border-t border-slate-200/80 bg-white py-20 lg:py-24"
        >
          <div className="max-w-6xl mx-auto px-6">
            <ScrollReveal>
              <div className="max-w-2xl">
                <p className="text-sm font-medium text-blue-700">How It Works</p>
                <h2 className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Three simple steps from daily check-in to lasting clarity.
                </h2>
              </div>
            </ScrollReveal>

            <StaggerGroup
              staggerDelay={0.09}
              className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-8"
            >
              {WORKFLOW_STEPS.map((step) => (
                <StaggerItem key={step.index}>
                  <div className="pt-6 border-t border-slate-300/80">
                    <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                      {step.index}
                    </span>
                    <h3 className="mt-3 text-base font-semibold text-slate-900">{step.title}</h3>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">{step.body}</p>
                  </div>
                </StaggerItem>
              ))}
            </StaggerGroup>
          </div>
        </section>

        {/* 5. PRIVACY & TRUST — Sticky Split Section */}
        <section
          id="privacy"
          className="scroll-mt-20 border-t border-slate-200/80 bg-[#F7F9FC] py-20 lg:py-28"
        >
          <div className="max-w-6xl mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
              <ScrollReveal className="lg:col-span-5 lg:sticky lg:top-28">
                <p className="text-sm font-medium text-blue-700">Privacy &amp; Trust</p>
                <h2 className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Your health journal stays strictly yours.
                </h2>
                <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed">
                  Health notes are deeply personal. HealthTrack is built around strict per-account
                  privacy and verified Google sign-in so your symptom records remain protected and
                  accessible only to you.
                </p>
                <div className="mt-6 pt-6 border-t border-slate-200/80 text-xs text-slate-500 space-y-1.5">
                  <p>Private, account-only symptom history</p>
                  <p>No ads, no third-party data sharing, no cluttered feeds</p>
                </div>
              </ScrollReveal>

              <StaggerGroup
                staggerDelay={0.07}
                className="lg:col-span-7 divide-y divide-slate-200 border-t border-b border-slate-200"
              >
                {PRIVACY_COMMITMENTS.map((item) => (
                  <StaggerItem key={item.index}>
                    <div className="py-6 flex items-baseline gap-5">
                      <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums shrink-0">
                        {item.index}
                      </span>
                      <div>
                        <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                        <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  </StaggerItem>
                ))}
              </StaggerGroup>
            </div>
          </div>
        </section>

        {/* 6. FAQ — Clean Minimalist Patient Questions Accordion */}
        <section
          id="faq"
          className="scroll-mt-20 border-t border-slate-200/80 bg-white py-20 lg:py-24"
        >
          <div className="max-w-3xl mx-auto px-6">
            <ScrollReveal>
              <div className="text-center">
                <p className="text-sm font-medium text-blue-700">Frequently Asked Questions</p>
                <h2 className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Common questions about HealthTrack.
                </h2>
              </div>
            </ScrollReveal>

            <ScrollReveal
              delay={0.06}
              className="mt-10 divide-y divide-slate-200 border-t border-b border-slate-200"
            >
              {FAQ_ITEMS.map((item) => {
                const isOpen = openFaqId === item.id;
                const panelId = `faq-panel-${item.id}`;
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                      className="w-full py-5 text-left flex items-center justify-between gap-4 cursor-pointer group"
                    >
                      <span className="text-sm sm:text-base font-medium text-slate-900 group-hover:text-blue-800 transition-colors">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-blue-700' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          id={panelId}
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.2, ease: CLINICAL_EASE }}
                          className="pb-5 pr-8 text-sm text-slate-600 leading-relaxed"
                        >
                          {item.answer}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </ScrollReveal>
          </div>
        </section>

        {/* 7. FINAL CONVERSION BAND */}
        <section className="border-t border-slate-200/80 bg-[#F7F9FC] py-20 lg:py-24">
          <div className="max-w-4xl mx-auto px-6">
            <ScrollReveal>
              <div className="rounded-2xl bg-white border border-slate-200/90 px-6 py-12 sm:px-12 sm:py-16 text-center shadow-[0_8px_30px_rgba(15,23,42,0.04)]">
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Start tracking how you feel with clarity.
                </h2>
                <p className="mt-3 text-sm sm:text-base text-slate-600 max-w-xl mx-auto leading-relaxed">
                  Sign in with Google to open your personal symptom journal, follow your 30-day
                  trends, and walk into every doctor&apos;s visit feeling prepared.
                </p>

                <div className="mt-7 flex justify-center">
                  <motion.button
                    type="button"
                    onClick={onSignIn}
                    disabled={signingIn}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.985 }}
                    transition={{ duration: 0.16, ease: CLINICAL_EASE }}
                    className="min-h-[48px] px-6 py-3 rounded-lg bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-60 text-white font-medium text-sm inline-flex items-center justify-center gap-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F294A] cursor-pointer shadow-xs whitespace-nowrap"
                  >
                    <GoogleGlyph />
                    <span>{signingIn ? 'Signing you in...' : 'Continue with Google'}</span>
                    {!signingIn && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
                  </motion.button>
                </div>

                <p className="mt-5 text-xs text-slate-500">
                  HealthTrack is a personal symptom journal and is not a substitute for emergency
                  medical care.
                </p>
              </div>
            </ScrollReveal>
          </div>
        </section>
      </main>

      {/* 8. QUIET STRUCTURED FOOTER */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-10">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6 pb-8 border-b border-slate-200/80">
            <div className="space-y-2 max-w-sm">
              <div className="flex items-center gap-2">
                <BrandMark className="w-6 h-6 rounded-md" />
                <span className="font-display text-sm font-bold tracking-tight text-slate-900">
                  HealthTrack
                </span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Personal symptom tracking and 30-day health trends designed to support clearer
                conversations with your care team.
              </p>
            </div>

            <nav
              aria-label="Footer navigation"
              className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600"
            >
              {NAV_LINKS.map((link) => (
                <a
                  key={link.id}
                  href={`#${link.id}`}
                  className="hover:text-slate-900 transition-colors"
                >
                  {link.label}
                </a>
              ))}
              <button
                type="button"
                onClick={onSignIn}
                className="text-blue-800 font-medium hover:text-blue-950 transition-colors cursor-pointer"
              >
                Sign In
              </button>
            </nav>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <span>&copy; 2026 HealthTrack</span>
            <span>Personal Symptom Journal · Not for emergency medical use</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
