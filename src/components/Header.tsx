import React from 'react';
import {
  Bell,
  Building2,
  CalendarDays,
  FlaskConical,
  Languages,
  LogIn,
  LogOut,
  Moon,
  Star,
  Stethoscope,
  Sun,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AppTab } from '../types';
import { getUserLabel } from '../lib/firebase';
import { useLanguage } from '../lib/i18n';
import { FitnessMascotTrack } from './FitnessMascotTrack';

interface HeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
  signingIn?: boolean;
  readyReportsCount?: number;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onSelectTab,
  isDark,
  onToggleTheme,
  user,
  onSignIn,
  onSignOut,
  signingIn = false,
  readyReportsCount = 0,
}) => {
  const { lang, setLang, t } = useLanguage();

  const navItems: Array<{
    tab: AppTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { tab: 'book', label: t('navBook'), Icon: CalendarDays },
    { tab: 'my', label: t('navMyTokens'), Icon: Star },
    { tab: 'doc', label: t('navDoctor'), Icon: Stethoscope },
    { tab: 'clinics', label: t('navClinics'), Icon: Building2 },
    { tab: 'labs', label: t('navLabs'), Icon: FlaskConical },
  ];

  const toggleLanguage = () => setLang(lang === 'en' ? 'kn' : 'en');

  return (
    <div className="no-print relative z-30">
      <header className="header-3d relative z-10 overflow-hidden pt-[env(safe-area-inset-top)] text-white">
        {/* Soft curved decorative backdrop waves matching reference banner */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 180"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
        >
          <path
            d="M420,180 C620,60 880,150 1200,20 L1200,180 Z"
            fill="#ffffff"
          />
          <path
            d="M660,180 C840,95 1030,130 1200,70 L1200,180 Z"
            fill="#8ef3ea"
          />
        </svg>

        <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-2.5 px-3 pt-3.5 pb-[70px] sm:gap-3 sm:px-6 sm:pt-4 sm:pb-[76px]">
          <button
            type="button"
            onClick={() => onSelectTab('book')}
            className="flex min-w-0 items-center gap-2.5 text-left transition-transform hover:opacity-95 active:scale-[0.99] sm:gap-3"
          >
            <img
              src="/assets/aistudio/DVG_Doctors_Appointment_Icon_940aafe9.png"
              alt={t('appName')}
              className="logo-3d h-11 w-11 shrink-0 rounded-2xl bg-[#074d60]/60 object-contain p-0.5 ring-1 ring-white/40 sm:h-14 sm:w-14"
            />
            <div className="min-w-0">
              <div className="truncate font-display text-base font-extrabold leading-tight tracking-tight text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.28)] sm:text-2xl">
                {t('appName')}
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                <span className="truncate text-[11px] font-medium italic text-white/90 sm:text-sm">
                  {t('taglineSubtitle')}
                </span>
              </div>
              <div className="mt-1 h-[2px] w-24 rounded-full bg-gradient-to-r from-[#ffe169] via-[#ffd23f] to-transparent opacity-90 sm:w-28" />
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {user && (
              <span className="hidden max-w-[140px] truncate rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white backdrop-blur-xs md:inline-block">
                {getUserLabel(user)}
              </span>
            )}

            <button
              type="button"
              onClick={() => onSelectTab('my')}
              title={
                readyReportsCount > 0
                  ? `${readyReportsCount} ready lab report(s) — open My tokens`
                  : t('navMyTokens')
              }
              aria-label={t('navMyTokens')}
              className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/12 text-white transition-colors hover:bg-white/22 sm:h-10 sm:w-10"
            >
              <Bell className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
              {readyReportsCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#e53935] px-1 text-[11px] font-bold text-white ring-2 ring-[#098b97] tabular-nums">
                  {readyReportsCount > 9 ? '9+' : readyReportsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleLanguage}
              title={lang === 'en' ? 'Switch to Kannada (ಕನ್ನಡ)' : 'Switch to English'}
              aria-label={lang === 'en' ? 'Switch language to Kannada' : 'Switch language to English'}
              className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-white/25 bg-white/12 px-2 text-[11px] font-bold text-white transition-colors hover:bg-white/22 sm:h-10 sm:px-3 sm:text-xs"
            >
              <Languages className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>{lang === 'en' ? 'ಕನ್ನಡ' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/12 text-white transition-colors hover:bg-white/22 sm:h-10 sm:w-10"
            >
              {isDark ? <Sun className="h-4 w-4 sm:h-4.5 sm:w-4.5" /> : <Moon className="h-4 w-4 sm:h-4.5 sm:w-4.5" />}
            </button>
          </div>
        </div>

        {/* Animated Lottie fitness character below tagline and above white navigation menu */}
        <FitnessMascotTrack />
      </header>

      {/* Overlapping Floating Pill Nav Bar — higher z-20 so header never overlaps it */}
      <div className="relative z-20 mx-auto -mt-6 max-w-5xl px-2 sm:px-6">
        <nav
          aria-label="Primary navigation"
          className="nav-pill-bar flex items-center justify-between gap-0.5 overflow-x-auto rounded-full px-1.5 py-1.5 sm:px-2.5 sm:py-2"
        >
          {navItems.map(({ tab, label, Icon }, idx) => {
            const active = activeTab === tab;
            return (
              <React.Fragment key={tab}>
                {idx > 0 && !active && activeTab !== navItems[idx - 1].tab && (
                  <span
                    aria-hidden="true"
                    className="h-6 w-px shrink-0 bg-[#cfe1ed] dark:bg-[#233d47]"
                  />
                )}
                <button
                  type="button"
                  onClick={() => onSelectTab(tab)}
                  className={
                    active
                      ? 'btn-nav-active flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-[12px] font-bold sm:min-w-[110px] sm:gap-2 sm:px-5 sm:text-sm'
                      : 'flex min-h-[42px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-full px-1.5 py-1 text-[11px] font-semibold text-[#0b3e5c] transition-colors hover:bg-[#e8f4fa] dark:text-[#b6d7e2] dark:hover:bg-[#19323c] sm:flex-row sm:gap-1.5 sm:px-3 sm:text-[13px]'
                  }
                >
                  <Icon
                    className={
                      active
                        ? 'h-4 w-4 shrink-0 text-white sm:h-4.5 sm:w-4.5'
                        : 'h-4 w-4 shrink-0 text-[#0b5678] dark:text-[#5ccbc6]'
                    }
                  />
                  <span className="truncate">{label}</span>
                </button>
              </React.Fragment>
            );
          })}

          {activeTab !== 'labs' && (
            <span
              aria-hidden="true"
              className="h-6 w-px shrink-0 bg-[#cfe1ed] dark:bg-[#233d47]"
            />
          )}

          <button
            type="button"
            onClick={user ? onSignOut : onSignIn}
            title={user ? `${t('signOut')} (${getUserLabel(user)})` : t('signIn')}
            className="flex min-h-[42px] min-w-[46px] shrink-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-semibold text-[#0b3e5c] transition-colors hover:bg-[#e8f4fa] dark:text-[#b6d7e2] dark:hover:bg-[#19323c] sm:flex-row sm:gap-1.5 sm:px-3.5 sm:text-[13px]"
          >
            {user ? (
              <>
                <LogOut className="h-4 w-4 shrink-0 text-[#0b5678] dark:text-[#5ccbc6]" />
                <span>{t('outShort')}</span>
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4 shrink-0 text-[#0b5678] dark:text-[#5ccbc6]" />
                <span>{signingIn ? '…' : t('signIn')}</span>
              </>
            )}
          </button>
        </nav>
      </div>
    </div>
  );
};
