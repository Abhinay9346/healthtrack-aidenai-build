import { useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  ClipboardList,
  Copy,
  LayoutDashboard,
  LogOut,
  PlusCircle,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { PatientUser } from '../shared/types';
import { BrandMark } from './BrandLogo';
import { CLINICAL_EASE, CLINICAL_SPRING } from './MotionPrimitives';

export type NavSection = 'overview' | 'log' | 'history' | 'analytics';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  user: PatientUser;
  totalLogs: number;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'log', label: 'Log Symptom', icon: PlusCircle },
  { id: 'history', label: 'Symptom History', icon: ClipboardList },
  { id: 'analytics', label: '30-Day Analytics', icon: BarChart3 },
];

function getInitials(user: PatientUser): string {
  const source = user.displayName || user.email || 'PT';
  const parts = source.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function Sidebar({
  activeSection,
  onSelectSection,
  user,
  totalLogs,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const renderNavContent = (layoutScope: string) => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand Header */}
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 whitespace-nowrap">
          <BrandMark className="w-8 h-8 shadow-xs rounded-lg" />
          <span className="font-display text-base font-bold tracking-tight text-slate-900">
            HealthTrack
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Primary navigation" className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`relative w-full min-h-[42px] px-3 py-2.5 rounded-lg text-sm font-medium flex items-center justify-between gap-3 transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                isActive ? 'text-blue-900' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={`sidebar-active-indicator-${layoutScope}`}
                  transition={CLINICAL_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-lg bg-blue-50/95 border border-blue-200/70"
                />
              )}
              <span className="relative z-10 flex items-center gap-2.5">
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors duration-150 ${
                    isActive ? 'text-blue-700' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </span>
              {item.id === 'history' && totalLogs > 0 && (
                <span className="relative z-10 font-mono text-xs tabular-nums text-slate-500">
                  {totalLogs}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Patient Identity Footer */}
      <div className="p-4 border-t border-slate-200 space-y-3 shrink-0">
        <div className="flex items-center gap-3">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Patient avatar'}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-blue-50 border border-blue-200 text-blue-900 text-xs font-semibold flex items-center justify-center shrink-0">
              {getInitials(user)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900 truncate">
              {user.displayName || 'Patient Account'}
            </p>
            {user.email && (
              <p className="text-xs text-slate-500 truncate" title={user.email}>
                {user.email}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-slate-50 border border-slate-200/80">
          <div className="min-w-0">
            <span className="block text-[11px] text-slate-500">Patient ID</span>
            <span className="block font-mono text-xs text-slate-700 truncate" title={user.uid}>
              {user.uid}
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopyUid}
            aria-label="Copy patient ID"
            className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors shrink-0 cursor-pointer"
          >
            <AnimatePresence mode="wait" initial={false}>
              {copiedId ? (
                <motion.span
                  key="copied"
                  initial={{ opacity: 0, scale: 0.75 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.75 }}
                  transition={{ duration: 0.14, ease: CLINICAL_EASE }}
                  className="block"
                >
                  <Check className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                </motion.span>
              ) : (
                <motion.span
                  key="copy"
                  initial={{ opacity: 0, scale: 0.75 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.75 }}
                  transition={{ duration: 0.14, ease: CLINICAL_EASE }}
                  className="block"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        </div>

        <motion.button
          type="button"
          onClick={onSignOut}
          whileTap={{ scale: 0.985 }}
          transition={{ duration: 0.14, ease: CLINICAL_EASE }}
          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-slate-500" aria-hidden="true" />
          Sign out
        </motion.button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar rail */}
      <aside className="hidden lg:flex lg:flex-col w-[256px] shrink-0">
        <div className="sticky top-0 h-screen">{renderNavContent('desktop')}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div
            className="fixed inset-0 z-50 lg:hidden flex"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: CLINICAL_EASE }}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.28, ease: CLINICAL_EASE }}
              className="relative w-[272px] max-w-[85vw] h-full z-10 shadow-xl"
            >
              {renderNavContent('mobile')}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
