import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Mail, Phone, ShieldCheck } from 'lucide-react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { collection, doc, getDoc, limit, onSnapshot, query } from 'firebase/firestore';
import { AppTab, ClinicDatabase, Lab, LabReport } from './types';
import { THEME_KEY } from './lib/storage';
import {
  auth,
  db as firestoreDb,
  describeAuthError,
  getUserLabel,
  handleFirestoreError,
  isAppAdmin,
  OperationType,
  signInAdminWithGoogle,
  signOutUser,
  testFirestoreConnection,
} from './lib/firebase';
import { AdBannerData, CloudClinic, mapAdBannerDoc, mapClinicDoc, mapLabDoc } from './lib/firestoreApi';
import { useLanguage } from './lib/i18n';
import { Header } from './components/Header';
import { BookView } from './components/BookView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ADMIN_SUPPORT_EMAIL, ADMIN_SUPPORT_PHONE } from './components/ui/AdminContactCard';
import { ToastContainer, ToastItem } from './components/ui/Modal';

const MyTokensView = lazy(() =>
  import('./components/MyTokensView').then((m) => ({ default: m.MyTokensView }))
);
const DoctorPanel = lazy(() =>
  import('./components/DoctorPanel').then((m) => ({ default: m.DoctorPanel }))
);
const ClinicsView = lazy(() =>
  import('./components/ClinicsView').then((m) => ({ default: m.ClinicsView }))
);
const LabsView = lazy(() =>
  import('./components/LabsView').then((m) => ({ default: m.LabsView }))
);
const PrivacyPolicyView = lazy(() =>
  import('./components/PrivacyPolicyView').then((m) => ({ default: m.PrivacyPolicyView }))
);
const AuthModal = lazy(() =>
  import('./components/modals/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const LabReportAlertWatcher = lazy(() =>
  import('./components/LabReportAlertWatcher').then((m) => ({ default: m.LabReportAlertWatcher }))
);

const TabFallback = () => (
  <div className="card-3d rounded-2xl p-8">
    <div className="h-6 w-40 animate-pulse rounded bg-[#e6f0f0] dark:bg-[#1f3436]" />
    <div className="mt-4 h-10 w-full animate-pulse rounded bg-[#edf4f4] dark:bg-[#192b2d]" />
  </div>
);

export default function App() {
  const { t } = useLanguage();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [cloudClinics, setCloudClinics] = useState<CloudClinic[]>([]);
  const [cloudLabs, setCloudLabs] = useState<Lab[]>([]);
  const [patientReports, setPatientReports] = useState<LabReport[]>([]);
  const [adBanner, setAdBanner] = useState<AdBannerData | null>(null);
  const [loadingClinics, setLoadingClinics] = useState(true);

  const [tab, setTab] = useState<AppTab>(() =>
    typeof window !== 'undefined' && window.location.hash === '#privacy' ? 'privacy' : 'book'
  );
  const [selectedClinicId, setSelectedClinicId] = useState<string | null>(null);
  const [preselectedClinicId, setPreselectedClinicId] = useState<string | null>(null);

  useEffect(() => {
    const syncFromHash = () => {
      if (window.location.hash === '#privacy') setTab('privacy');
    };
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  const handleSelectTab = useCallback((next: AppTab) => {
    setTab(next);
    if (next === 'privacy') {
      if (window.location.hash !== '#privacy') {
        window.history.replaceState(null, '', '#privacy');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (window.location.hash === '#privacy') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved) return saved === 'dark';
    } catch {
      // ignore
    }
    return false;
  });

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authAdminMode, setAuthAdminMode] = useState(false);
  const [isUidAdmin, setIsUidAdmin] = useState(false);
  const toastSeq = useRef(0);
  const authResolverRef = useRef<((u: User | null) => void) | null>(null);
  const authAdminModeRef = useRef(false);

  const showToast = useCallback((message: string, durationMs = 3400) => {
    const id = ++toastSeq.current;
    setToasts((prev) => [...prev, { id, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, durationMs);
  }, []);

  // Test Firestore connectivity once on boot
  useEffect(() => {
    testFirestoreConnection();
  }, []);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Live public clinics directory listener
  useEffect(() => {
    const q = query(collection(firestoreDb, 'clinics'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setCloudClinics(
          snap.docs.map((d) => mapClinicDoc(d.id, d.data() as Record<string, unknown>))
        );
        setLoadingClinics(false);
      },
      (err) => {
        setLoadingClinics(false);
        handleFirestoreError(err, OperationType.LIST, 'clinics');
      }
    );
    return unsub;
  }, []);

  // Live public diagnostic labs directory listener
  useEffect(() => {
    const q = query(collection(firestoreDb, 'labs'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setCloudLabs(
          snap.docs.map((d) => mapLabDoc(d.id, d.data() as Record<string, unknown>))
        );
      },
      () => {
        // Non-fatal until rules are deployed
      }
    );
    return unsub;
  }, []);

  // Live public front banner listener (full horizontal width, hidden when unset or disabled)
  useEffect(() => {
    const unsub = onSnapshot(
      doc(firestoreDb, 'settings', 'adBanner'),
      (snap) => {
        setAdBanner(snap.exists() ? mapAdBannerDoc(snap.data() as Record<string, unknown>) : null);
      },
      () => {
        setAdBanner(null);
      }
    );
    return unsub;
  }, []);

  // Sync theme class onto <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  // Check optional /admins/{uid} grant for mobile-number admin accounts
  useEffect(() => {
    let active = true;
    if (!user) {
      setIsUidAdmin(false);
      return;
    }
    getDoc(doc(firestoreDb, 'admins', user.uid))
      .then((snap) => {
        if (active) setIsUidAdmin(snap.exists());
      })
      .catch(() => {
        if (active) setIsUidAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const isAdmin = useMemo(() => isAppAdmin(user) || isUidAdmin, [user, isUidAdmin]);

  const handleSignIn = useCallback((): Promise<User | null> => {
    if (auth.currentUser) {
      return Promise.resolve(auth.currentUser);
    }
    if (authResolverRef.current) {
      authResolverRef.current(null);
      authResolverRef.current = null;
    }
    authAdminModeRef.current = false;
    setAuthAdminMode(false);
    setAuthModalOpen(true);
    return new Promise<User | null>((resolve) => {
      authResolverRef.current = resolve;
    });
  }, []);

  const handleAdminAccessSignIn = useCallback((): Promise<User | null> => {
    if (auth.currentUser && isAdmin) {
      return Promise.resolve(auth.currentUser);
    }
    if (authResolverRef.current) {
      authResolverRef.current(null);
      authResolverRef.current = null;
    }
    authAdminModeRef.current = true;
    setAuthAdminMode(true);
    setAuthModalOpen(true);
    return new Promise<User | null>((resolve) => {
      authResolverRef.current = resolve;
    });
  }, [isAdmin]);

  const handleAuthClose = useCallback(() => {
    setAuthModalOpen(false);
    setAuthAdminMode(false);
    authAdminModeRef.current = false;
    const resolve = authResolverRef.current;
    authResolverRef.current = null;
    if (resolve) resolve(null);
  }, []);

  const handleAuthenticated = useCallback(
    async (signedInUser: User, isNewAccount: boolean) => {
      const wasAdminPrompt = authAdminModeRef.current;
      setAuthModalOpen(false);
      setAuthAdminMode(false);
      authAdminModeRef.current = false;
      setUser(signedInUser);

      let resolvedUidAdmin = false;
      if (!isAppAdmin(signedInUser)) {
        try {
          const snap = await getDoc(doc(firestoreDb, 'admins', signedInUser.uid));
          resolvedUidAdmin = snap.exists();
        } catch {
          resolvedUidAdmin = false;
        }
      }
      setIsUidAdmin(resolvedUidAdmin);
      const grantedAdmin = isAppAdmin(signedInUser) || resolvedUidAdmin;

      if (wasAdminPrompt && !grantedAdmin) {
        showToast(
          `Signed in as ${getUserLabel(signedInUser)} — this account does not have App Admin access yet.`,
          5000
        );
        const resolve = authResolverRef.current;
        authResolverRef.current = null;
        if (resolve) resolve(null);
        return;
      }

      showToast(
        isNewAccount
          ? `Account created for ${getUserLabel(signedInUser)}`
          : grantedAdmin && wasAdminPrompt
          ? `Signed in as App Admin (${getUserLabel(signedInUser)})`
          : `Signed in as ${getUserLabel(signedInUser)}`
      );
      const resolve = authResolverRef.current;
      authResolverRef.current = null;
      if (resolve) resolve(signedInUser);
    },
    [showToast]
  );

  const handleAdminSignIn = useCallback(async (): Promise<User | null> => {
    try {
      const adminUser = await signInAdminWithGoogle();
      if (adminUser) {
        setAuthModalOpen(false);
        setAuthAdminMode(false);
        authAdminModeRef.current = false;
        setUser(adminUser);
        setIsUidAdmin(false);
        showToast(`Signed in as App Admin (${getUserLabel(adminUser)})`);
        const resolve = authResolverRef.current;
        authResolverRef.current = null;
        if (resolve) resolve(adminUser);
      }
      return adminUser;
    } catch (err) {
      const details = describeAuthError(err);
      showToast(details.message, 5000);
      return null;
    }
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutUser();
      setIsUidAdmin(false);
      showToast('Signed out');
    } catch {
      showToast('Could not sign out');
    }
  }, [showToast]);

  const baseDb: ClinicDatabase = useMemo(
    () => ({
      clinics: cloudClinics,
      tokens: [],
      records: [],
      admin: { pin: '' },
      subs: [],
    }),
    [cloudClinics]
  );

  const readyReportsCount = useMemo(
    () => patientReports.filter((r) => r.status === 'ready').length,
    [patientReports]
  );

  return (
    <div className="flex min-h-dvh w-full flex-col overflow-x-clip text-[#0b334f] dark:text-[#e6f3f6]">
      <Header
        activeTab={tab}
        onSelectTab={handleSelectTab}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        user={user}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        signingIn={authModalOpen}
        readyReportsCount={readyReportsCount}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-5 sm:px-6 sm:py-7">
        {!authReady ? (
          <div className="card-3d rounded-2xl p-8">
            <div className="h-6 w-40 animate-pulse rounded bg-[#e6f0f0] dark:bg-[#1f3436]" />
            <div className="mt-4 h-10 w-full animate-pulse rounded bg-[#edf4f4] dark:bg-[#192b2d]" />
          </div>
        ) : (
          <>
            {tab === 'book' && (
              <>
                {adBanner?.enabled && adBanner.imageData && (
                  <div className="mx-auto mb-5 w-full max-w-[860px]">
                    {/^https?:\/\//i.test(adBanner.linkUrl) ? (
                      <a
                        href={adBanner.linkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block w-full overflow-hidden rounded-2xl border border-[#d6e4e4] bg-white shadow-sm transition-shadow hover:shadow-md dark:border-[#244447] dark:bg-[#142224]"
                      >
                        <img
                          src={adBanner.imageData}
                          alt={adBanner.alt || 'Promotional banner'}
                          className={
                            adBanner.fit === 'contain'
                              ? 'block max-h-[200px] w-full object-contain'
                              : 'block aspect-[4/1] w-full object-cover sm:aspect-[5/1] md:aspect-[6/1]'
                          }
                        />
                      </a>
                    ) : (
                      <div className="w-full overflow-hidden rounded-2xl border border-[#d6e4e4] bg-white shadow-sm dark:border-[#244447] dark:bg-[#142224]">
                        <img
                          src={adBanner.imageData}
                          alt={adBanner.alt || 'Promotional banner'}
                          className={
                            adBanner.fit === 'contain'
                              ? 'block max-h-[200px] w-full object-contain'
                              : 'block aspect-[4/1] w-full object-cover sm:aspect-[5/1] md:aspect-[6/1]'
                          }
                        />
                      </div>
                    )}
                  </div>
                )}
                <BookView
                  db={baseDb}
                  loadingClinics={loadingClinics}
                  user={user}
                  isAdmin={isAdmin}
                  selectedClinicId={selectedClinicId}
                  onSelectClinic={setSelectedClinicId}
                  onSignIn={handleSignIn}
                  onGoToMyTokens={() => setTab('my')}
                  onGoToAdmin={() => setTab('clinics')}
                  onToast={showToast}
                />
              </>
            )}

            <Suspense fallback={<TabFallback />}>
              {tab === 'my' && (
                <MyTokensView
                  db={baseDb}
                  patientReports={patientReports}
                  user={user}
                  onSignIn={handleSignIn}
                  onSignOut={handleSignOut}
                  onToast={showToast}
                />
              )}

              {tab === 'doc' && (
                <DoctorPanel
                  baseDb={baseDb}
                  cloudClinics={cloudClinics}
                  labs={cloudLabs}
                  user={user}
                  isAdmin={isAdmin}
                  preselectedClinicId={preselectedClinicId}
                  onSignIn={handleSignIn}
                  onSignOut={handleSignOut}
                  onToast={showToast}
                />
              )}

              {tab === 'clinics' && (
                <ClinicsView
                  db={baseDb}
                  cloudClinics={cloudClinics}
                  user={user}
                  isAdmin={isAdmin}
                  onSignIn={handleSignIn}
                  onAdminSignIn={handleAdminAccessSignIn}
                  onBookClinic={(id) => {
                    setSelectedClinicId(id);
                    handleSelectTab('book');
                  }}
                  onStaffLoginClinic={(id) => {
                    setPreselectedClinicId(id);
                    handleSelectTab('doc');
                  }}
                  onToast={showToast}
                />
              )}

              {tab === 'labs' && (
                <LabsView
                  labs={cloudLabs}
                  clinics={cloudClinics}
                  patientReports={patientReports}
                  user={user}
                  isAdmin={isAdmin}
                  onSignIn={handleSignIn}
                  onAdminSignIn={handleAdminAccessSignIn}
                  onGoToMyReports={() => handleSelectTab('my')}
                  onToast={showToast}
                />
              )}

              {tab === 'privacy' && (
                <PrivacyPolicyView onBack={() => handleSelectTab('book')} />
              )}
            </Suspense>
          </>
        )}
      </main>

      <footer className="no-print relative mt-6">
        {/* Subtle aqua wave edge matching reference */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 32"
          preserveAspectRatio="none"
          className="block h-5 w-full text-[#077684] dark:text-[#0d333d]"
        >
          <path
            d="M0,32 C260,0 520,28 840,12 C1020,3 1120,16 1200,4 L1200,32 Z"
            fill="currentColor"
          />
        </svg>
        <div className="footer-wave-3d px-3 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-white sm:px-6">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2.5 text-xs sm:flex-row">
            <div className="flex items-center gap-2 font-semibold tracking-wide text-white">
              <ShieldCheck className="h-4.5 w-4.5 text-[#8ef3ea]" />
              <span>{t('footerPillars')}</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 text-white/90">
              <a
                href={`tel:${ADMIN_SUPPORT_PHONE}`}
                className="inline-flex items-center gap-1 font-mono font-semibold text-white underline-offset-2 hover:underline"
              >
                <Phone className="h-3.5 w-3.5 text-[#8ef3ea]" />
                {ADMIN_SUPPORT_PHONE}
              </a>
              <a
                href={`mailto:${ADMIN_SUPPORT_EMAIL}`}
                className="inline-flex items-center gap-1 font-semibold text-white underline-offset-2 hover:underline"
              >
                <Mail className="h-3.5 w-3.5 text-[#8ef3ea]" />
                {ADMIN_SUPPORT_EMAIL}
              </a>
              <button
                type="button"
                onClick={() => handleSelectTab('privacy')}
                className="font-semibold text-white underline-offset-2 hover:underline"
              >
                {t('privacyPolicy')}
              </button>
              <PWAInstallButton variant="footer" />
              <span className="opacity-85">{t('footerSynced')}</span>
            </div>
          </div>
        </div>
      </footer>

      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal
            open={authModalOpen}
            onClose={handleAuthClose}
            onAuthenticated={handleAuthenticated}
            onAdminSignIn={handleAdminSignIn}
            adminPrompt={authAdminMode}
          />
        </Suspense>
      )}

      {user && (
        <Suspense fallback={null}>
          <LabReportAlertWatcher
            user={user}
            clinics={cloudClinics}
            onReportsChange={setPatientReports}
          />
        </Suspense>
      )}

      <OfflineIndicator />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
