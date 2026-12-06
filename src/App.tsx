import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import editorialPatientCareImg from './assets/images/editorial_patient_care_1796552634524.jpg';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BrandSplashScreen } from './components/BrandSplashScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CLINICAL_EASE } from './components/MotionPrimitives';
import { SignInView } from './components/SignInView';
import { HealthTrackWorkspace } from './components/HealthTrackWorkspace';

function preloadImageAsset(src: string, timeoutMs: number): Promise<void> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve();
    };

    const timer = window.setTimeout(finish, timeoutMs);
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    };
    img.onerror = finish;
    img.src = src;
  });
}

function waitForWebFonts(timeoutMs: number): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts?.ready) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve();
    };

    const timer = window.setTimeout(finish, timeoutMs);
    document.fonts.ready.then(finish, finish);
  });
}

function HealthTrackAppContent() {
  const {
    user,
    authReady,
    signingIn,
    authError,
    signInWithGoogle,
    signOutUser,
    getIdToken,
    clearAuthError,
  } = useAuth();

  const [fontsReady, setFontsReady] = useState(false);
  const [imagesReady, setImagesReady] = useState(false);
  const [minChoreographyDone, setMinChoreographyDone] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

  // Preload web fonts, key visual assets, and honor minimum animation settle window
  useEffect(() => {
    let cancelled = false;
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const minDelay = reducedMotion ? 0 : 720;
    const minTimer = window.setTimeout(() => {
      if (!cancelled) setMinChoreographyDone(true);
    }, minDelay);

    void waitForWebFonts(1400).then(() => {
      if (!cancelled) setFontsReady(true);
    });

    void preloadImageAsset(editorialPatientCareImg, 1600).then(() => {
      if (!cancelled) setImagesReady(true);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(minTimer);
    };
  }, []);

  const allReady = authReady && fontsReady && imagesReady && minChoreographyDone;

  // Brief 160ms settle at 100% progress before dissolving the splash smoothly
  useEffect(() => {
    if (!allReady) return;
    const settleTimer = window.setTimeout(() => {
      setShowSplash(false);
    }, 160);
    return () => window.clearTimeout(settleTimer);
  }, [allReady]);

  // Prevent scroll bleed behind the full-screen loading overlay
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (showSplash) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [showSplash]);

  const progress =
    0.18 +
    (fontsReady ? 0.27 : 0) +
    (imagesReady ? 0.27 : 0) +
    (authReady ? 0.28 : 0);

  const statusText = !authReady
    ? 'Preparing your personal health journal'
    : !fontsReady || !imagesReady
      ? 'Loading interface and typography'
      : 'Ready';

  return (
    <>
      <AnimatePresence>
        {showSplash && <BrandSplashScreen progress={progress} statusText={statusText} />}
      </AnimatePresence>

      {/* Pre-mount the resolved view beneath the splash for a zero-flash reveal */}
      {authReady && (
        <div aria-hidden={showSplash || undefined}>
          <AnimatePresence mode="wait">
            {!user ? (
              <motion.div
                key="signin"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.2 } }}
                transition={{ duration: 0.34, ease: CLINICAL_EASE }}
              >
                <SignInView
                  signingIn={signingIn}
                  authError={authError}
                  onSignIn={() => void signInWithGoogle()}
                  onDismissError={clearAuthError}
                />
              </motion.div>
            ) : (
              <motion.div
                key="workspace"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.2 } }}
                transition={{ duration: 0.34, ease: CLINICAL_EASE }}
              >
                <HealthTrackWorkspace
                  user={user}
                  getIdToken={getIdToken}
                  onSignOut={signOutUser}
                  onReauthenticate={signInWithGoogle}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <AuthProvider>
          <HealthTrackAppContent />
        </AuthProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
