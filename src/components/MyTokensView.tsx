import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, CalendarOff, CheckCircle2, Clock, FileText, FlaskConical, LogOut, Printer, Star, Stethoscope } from 'lucide-react';
import { User } from 'firebase/auth';
import { collection, doc, getDocs, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  ClinicDatabase,
  ClinicDoctorRating,
  ConsultationRecord,
  LabReport,
  SESS_NAME,
  SESSION_ORDER,
  SessionKey,
  TokenBooking,
} from '../types';
import {
  clinicSlotKey,
  fmtDate,
  formatHolidayRange,
  getClinic,
  getHolidayForDate,
  inr,
  today,
} from '../lib/storage';
import {
  authEmailToDisplay,
  db as firestoreDb,
  handleFirestoreError,
  isMobileAuthEmail,
  OperationType,
} from '../lib/firebase';
import {
  cancelTokenTransaction,
  computeEffectiveTokenNo,
  mapRatingDoc,
  mapRecordDoc,
  mapTokenDoc,
  requestTokenRefundCloud,
  slotDocId,
} from '../lib/firestoreApi';
import { isValidUpiId, normalizeUpiId } from '../lib/upi';
import { useLanguage } from '../lib/i18n';
import { HistoryList } from './HistoryList';
import { PaymentStatusText, TokenStatusText } from './ui/StatusText';
import { Modal } from './ui/Modal';
import { TicketModal } from './modals/TicketModal';
import { LabReportModal } from './modals/LabReportModal';
import { LiveSlotProgress, WaitingQueueCard } from './WaitingQueueCard';

const RateVisitModal = lazy(() =>
  import('./modals/RateVisitModal').then((m) => ({ default: m.RateVisitModal }))
);

interface MyTokensViewProps {
  db: ClinicDatabase;
  patientReports: LabReport[];
  user: User | null;
  onSignIn: () => Promise<User | null>;
  onSignOut: () => void;
  onToast: (msg: string) => void;
}

type SlotProgress = LiveSlotProgress;

interface TurnAlert {
  key: string;
  token: TokenBooking;
  kind: 'next' | 'called';
  prevConsultedNo: number;
}

const DISMISS_STORAGE_KEY = 'clinic_dismissed_turn_alerts';

function loadDismissedAlerts(): Set<string> {
  try {
    const raw = sessionStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveDismissedAlerts(set: Set<string>): void {
  try {
    sessionStorage.setItem(DISMISS_STORAGE_KEY, JSON.stringify(Array.from(set).slice(-60)));
  } catch {
    // ignore storage errors
  }
}

function playTurnChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };
    const now = ctx.currentTime;
    playTone(587.33, now, 0.22); // D5
    playTone(880, now + 0.18, 0.32); // A5
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Audio playback may be blocked until user interaction
  }
}

export const MyTokensView: React.FC<MyTokensViewProps> = ({
  db,
  patientReports,
  user,
  onSignIn,
  onSignOut,
  onToast,
}) => {
  const { t } = useLanguage();
  const [myTokens, setMyTokens] = useState<TokenBooking[]>([]);
  const [myHistory, setMyHistory] = useState<ConsultationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [viewingTicket, setViewingTicket] = useState<TokenBooking | null>(null);
  const [viewingReport, setViewingReport] = useState<LabReport | null>(null);
  const [selectedWaitingId, setSelectedWaitingId] = useState<string>('');
  const [cancelTarget, setCancelTarget] = useState<TokenBooking | null>(null);
  const [cancelRefundUpi, setCancelRefundUpi] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);
  const [refundReqTarget, setRefundReqTarget] = useState<TokenBooking | null>(null);
  const [refundReqUpi, setRefundReqUpi] = useState('');
  const [refundReqBusy, setRefundReqBusy] = useState(false);
  const [myRatingsByTokenId, setMyRatingsByTokenId] = useState<Record<string, ClinicDoctorRating>>({});
  const [ratingTarget, setRatingTarget] = useState<TokenBooking | null>(null);

  const [slotProgress, setSlotProgress] = useState<Record<string, SlotProgress>>({});
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() => loadDismissedAlerts());
  const chimedKeysRef = useRef<Set<string>>(new Set());

  const uid = user?.uid;
  const authMobile =
    user && isMobileAuthEmail(user.email) ? authEmailToDisplay(user.email) : '';

  useEffect(() => {
    if (!uid) {
      setMyTokens([]);
      setMyHistory([]);
      return;
    }
    setLoading(true);
    const tokenBuckets = new Map<string, Map<string, TokenBooking>>();
    const recordBuckets = new Map<string, Map<string, ConsultationRecord>>();

    const publishTokens = () => {
      const merged = new Map<string, TokenBooking>();
      tokenBuckets.forEach((m) => m.forEach((v, k) => merged.set(k, v)));
      const items = Array.from(merged.values()).sort(
        (a, b) => b.date.localeCompare(a.date) || b.no - a.no
      );
      setMyTokens(items);
      setLoading(false);
    };

    const publishRecords = () => {
      const merged = new Map<string, ConsultationRecord>();
      recordBuckets.forEach((m) => m.forEach((v, k) => merged.set(k, v)));
      const items = Array.from(merged.values()).sort(
        (a, b) => b.date.localeCompare(a.date) || b.created - a.created
      );
      setMyHistory(items);
    };

    const unsubs: Array<() => void> = [];

    const tUidQuery = query(
      collection(firestoreDb, 'tokens'),
      where('ownerUid', '==', uid),
      limit(50)
    );
    unsubs.push(
      onSnapshot(
        tUidQuery,
        (snap) => {
          const m = new Map<string, TokenBooking>();
          snap.docs.forEach((d) => m.set(d.id, mapTokenDoc(d.id, d.data() as Record<string, unknown>)));
          tokenBuckets.set('uid', m);
          publishTokens();
        },
        (err) => {
          setLoading(false);
          handleFirestoreError(err, OperationType.LIST, 'tokens');
        }
      )
    );

    const rUidQuery = query(
      collection(firestoreDb, 'records'),
      where('ownerUid', '==', uid),
      limit(50)
    );
    unsubs.push(
      onSnapshot(
        rUidQuery,
        (snap) => {
          const m = new Map<string, ConsultationRecord>();
          snap.docs.forEach((d) => m.set(d.id, mapRecordDoc(d.id, d.data() as Record<string, unknown>)));
          recordBuckets.set('uid', m);
          publishRecords();
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'records');
        }
      )
    );

    if (/^\d{10}$/.test(authMobile)) {
      const tPhoneQuery = query(
        collection(firestoreDb, 'tokens'),
        where('phone', '==', authMobile),
        limit(50)
      );
      unsubs.push(
        onSnapshot(
          tPhoneQuery,
          (snap) => {
            const m = new Map<string, TokenBooking>();
            snap.docs.forEach((d) => m.set(d.id, mapTokenDoc(d.id, d.data() as Record<string, unknown>)));
            tokenBuckets.set('phone', m);
            publishTokens();
          },
          () => {
            // Non-fatal fallback
          }
        )
      );

      const rPhoneQuery = query(
        collection(firestoreDb, 'records'),
        where('phone', '==', authMobile),
        limit(50)
      );
      unsubs.push(
        onSnapshot(
          rPhoneQuery,
          (snap) => {
            const m = new Map<string, ConsultationRecord>();
            snap.docs.forEach((d) => m.set(d.id, mapRecordDoc(d.id, d.data() as Record<string, unknown>)));
            recordBuckets.set('phone', m);
            publishRecords();
          },
          () => {
            // Non-fatal fallback
          }
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [uid, authMobile]);

  useEffect(() => {
    if (!uid) {
      setMyRatingsByTokenId({});
      return;
    }
    let active = true;
    const rq = query(
      collection(firestoreDb, 'ratings'),
      where('ownerUid', '==', uid),
      limit(100)
    );
    getDocs(rq)
      .then((snap) => {
        if (!active) return;
        const map: Record<string, ClinicDoctorRating> = {};
        snap.docs.forEach((d) => {
          const item = mapRatingDoc(d.id, d.data() as Record<string, unknown>);
          if (item.tokenId) map[item.tokenId] = item;
        });
        setMyRatingsByTokenId(map);
      })
      .catch(() => {
        // Non-fatal: keep ratings map empty if offline
      });
    return () => {
      active = false;
    };
  }, [uid]);

  // Unique active session slots to watch live queue turn progress (non-PII docs)
  const watchedSlotKeys = useMemo(() => {
    const keys = new Set<string>();
    const todayStr = today();
    myTokens.forEach((t) => {
      if ((t.status === 'waiting' || t.status === 'inroom') && t.date >= todayStr) {
        keys.add(clinicSlotKey(t.clinic, t.date, t.session, t.doctorId));
      }
    });
    return Array.from(keys).sort().join(',');
  }, [myTokens]);

  useEffect(() => {
    if (!watchedSlotKeys) {
      setSlotProgress({});
      return;
    }
    const entries = watchedSlotKeys.split(',').filter(Boolean);
    const unsubs = entries.map((composite) => {
      const [clinicId, date, session, doctorId] = composite.split('|');
      const sId = slotDocId(date, session as SessionKey, doctorId);
      const slotRef = doc(firestoreDb, 'clinics', clinicId, 'slots', sId);
      return onSnapshot(
        slotRef,
        (snap) => {
          const data = snap.exists() ? snap.data() : null;
          setSlotProgress((prev) => ({
            ...prev,
            [composite]: {
              currentNo: data ? Number(data.currentNo || 0) : 0,
              lastDoneNo: data ? Number(data.lastDoneNo || 0) : 0,
              nextNo: data ? Number(data.nextNo || 1) : 1,
              bookedCount: data ? Number(data.bookedCount || 0) : 0,
              cancelledNos:
                data && Array.isArray(data.cancelledNos)
                  ? (data.cancelledNos as unknown[])
                      .map((n) => Number(n))
                      .filter((n) => Number.isFinite(n) && n >= 1)
                  : [],
            },
          }));
        },
        () => {
          // Non-fatal: keep last known slot state
        }
      );
    });
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [watchedSlotKeys]);

  // Compute the highest-priority active turn popup for this patient
  const activeTurnAlert: TurnAlert | null = useMemo(() => {
    const todayStr = today();
    const candidates: TurnAlert[] = [];

    for (const t of myTokens) {
      if (t.date !== todayStr) continue;
      if (t.status !== 'waiting' && t.status !== 'inroom') continue;

      const composite = clinicSlotKey(t.clinic, t.date, t.session, t.doctorId);
      const progress = slotProgress[composite] || {
        currentNo: 0,
        lastDoneNo: 0,
        nextNo: 1,
        bookedCount: 0,
        cancelledNos: [],
      };
      const effNo = t.emergency
        ? t.no
        : computeEffectiveTokenNo(t.no, progress.cancelledNos);
      const effLastDone = computeEffectiveTokenNo(progress.lastDoneNo, progress.cancelledNos);

      // Priority 1: Doctor actively called this patient in
      if (t.status === 'inroom' || (progress.currentNo > 0 && progress.currentNo === t.no)) {
        const key = `${t.id}:called`;
        if (!dismissedKeys.has(key)) {
          candidates.push({
            key,
            token: { ...t, displayNo: effNo },
            kind: 'called',
            prevConsultedNo: effLastDone,
          });
        }
        continue;
      }

      // Priority 2: Previous token consulted (e.g. token #1 done -> notify token #2)
      if (t.status === 'waiting' && effNo > 1 && effLastDone >= effNo - 1) {
        const key = `${t.id}:next:${progress.lastDoneNo}:eff${effNo}`;
        if (!dismissedKeys.has(key)) {
          candidates.push({
            key,
            token: { ...t, displayNo: effNo },
            kind: 'next',
            prevConsultedNo: effLastDone,
          });
        }
      }
    }

    candidates.sort((a, b) => (a.kind === 'called' ? -1 : b.kind === 'called' ? 1 : a.token.no - b.token.no));
    return candidates[0] || null;
  }, [myTokens, slotProgress, dismissedKeys]);

  useEffect(() => {
    if (activeTurnAlert && !chimedKeysRef.current.has(activeTurnAlert.key)) {
      chimedKeysRef.current.add(activeTurnAlert.key);
      playTurnChime();
    }
  }, [activeTurnAlert]);

  const activeWaitingTokens = useMemo(() => {
    const todayStr = today();
    return myTokens
      .filter((tok) => (tok.status === 'waiting' || tok.status === 'inroom') && tok.date >= todayStr)
      .sort((a, b) => {
        if (a.status === 'inroom' && b.status !== 'inroom') return -1;
        if (b.status === 'inroom' && a.status !== 'inroom') return 1;
        return (
          a.date.localeCompare(b.date) ||
          SESSION_ORDER[a.session] - SESSION_ORDER[b.session] ||
          a.no - b.no
        );
      });
  }, [myTokens]);

  const selectedWaitingToken = useMemo(() => {
    if (activeWaitingTokens.length === 0) return null;
    return activeWaitingTokens.find((tok) => tok.id === selectedWaitingId) || activeWaitingTokens[0];
  }, [activeWaitingTokens, selectedWaitingId]);

  const holidayAlerts = useMemo(() => {
    const todayStr = today();
    return myTokens
      .filter((t) => t.status === 'waiting' && t.date >= todayStr)
      .map((t) => {
        const clinic = getClinic(db, t.clinic);
        const holiday = getHolidayForDate(clinic, t.date);
        return holiday ? { token: t, clinic, holiday } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [myTokens, db]);

  const dismissTurnAlert = () => {
    if (!activeTurnAlert) return;
    setDismissedKeys((prev) => {
      const next = new Set(prev);
      next.add(activeTurnAlert.key);
      saveDismissedAlerts(next);
      return next;
    });
  };

  if (!user) {
    return (
      <section className="card-3d mx-auto max-w-md rounded-2xl p-6 sm:p-7">
        <h1 className="text-xl font-bold text-[#12292b] dark:text-[#e6f1f1]">
          {t('myTokensTitle')}
        </h1>
        <p className="mt-1.5 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
          {t('myTokensSignInDesc')}
        </p>
        <button
          type="button"
          onClick={() => onSignIn()}
          className="btn-3d-teal mt-5 w-full rounded-xl px-5 py-3 text-sm font-semibold"
        >
          {t('signIn')}
        </button>
      </section>
    );
  }

  const handleCancel = async (token: TokenBooking) => {
    if (token.pay === 'paid' && token.fee > 0) {
      setCancelTarget(token);
      setCancelRefundUpi(token.refundUpiId || '');
      return;
    }
    try {
      await cancelTokenTransaction(token);
      onToast('Token cancelled');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not cancel token');
    }
  };

  const confirmCancelPaidToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    const cleanUpi = normalizeUpiId(cancelRefundUpi);
    if (cleanUpi && !isValidUpiId(cleanUpi)) {
      onToast('Enter a valid UPI ID (e.g. yourname@okaxis) or leave it blank.');
      return;
    }
    setCancelBusy(true);
    try {
      await cancelTokenTransaction(cancelTarget, cleanUpi);
      onToast(
        cleanUpi
          ? `Cancelled. Refund of ${inr(cancelTarget.fee)} requested to ${cleanUpi}.`
          : `Cancelled. Refund of ${inr(cancelTarget.fee)} marked as pending.`
      );
      setCancelTarget(null);
      setCancelRefundUpi('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not cancel token');
    } finally {
      setCancelBusy(false);
    }
  };

  const submitRefundUpiRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundReqTarget) return;
    const cleanUpi = normalizeUpiId(refundReqUpi);
    if (!isValidUpiId(cleanUpi)) {
      onToast('Enter a valid UPI ID (e.g. yourname@okaxis) to receive your refund.');
      return;
    }
    setRefundReqBusy(true);
    try {
      await requestTokenRefundCloud(refundReqTarget.id, cleanUpi);
      onToast(`Refund UPI ID saved (${cleanUpi}). The clinic cashier will verify and process it.`);
      setRefundReqTarget(null);
      setRefundReqUpi('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save refund UPI ID');
    } finally {
      setRefundReqBusy(false);
    }
  };

  const alertClinic = activeTurnAlert ? getClinic(db, activeTurnAlert.token.clinic) : null;

  return (
    <div className="space-y-6">
      {holidayAlerts.length > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-[#e6b355]/70 bg-[#fef3e0] px-4 py-3.5 text-sm text-[#7c4d0f] dark:border-[#e6b355]/40 dark:bg-[#2c2414] dark:text-[#f2d089]">
          <CalendarOff className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="space-y-1">
            <div className="font-bold">Clinic holiday alert for your booking</div>
            {holidayAlerts.map(({ token, clinic, holiday }) => {
              const prog = slotProgress[clinicSlotKey(token.clinic, token.date, token.session, token.doctorId)];
              const effNo = token.emergency
                ? token.no
                : computeEffectiveTokenNo(token.no, prog?.cancelledNos);
              return (
                <p key={token.id} className="text-xs leading-relaxed">
                  <strong>{clinic.name}</strong> is closed on{' '}
                  <strong className="tabular-nums">{formatHolidayRange(holiday)}</strong>
                  {holiday.note ? ` (${holiday.note})` : ''}. Your Token #{effNo} on{' '}
                  {fmtDate(token.date)} ({SESS_NAME[token.session]}) is affected — please cancel or rebook for another date.
                </p>
              );
            })}
          </div>
        </div>
      )}

      {selectedWaitingToken && (
        <div className="space-y-3">
          {activeWaitingTokens.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              {activeWaitingTokens.map((wt) => {
                const wtClinic = getClinic(db, wt.clinic);
                const prog = slotProgress[clinicSlotKey(wt.clinic, wt.date, wt.session, wt.doctorId)];
                const effNo = wt.emergency
                  ? wt.no
                  : computeEffectiveTokenNo(wt.no, prog?.cancelledNos);
                const active = wt.id === selectedWaitingToken.id;
                return (
                  <button
                    key={wt.id}
                    type="button"
                    onClick={() => setSelectedWaitingId(wt.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-all ${
                      active
                        ? 'border-[#0f7b7b] bg-[#0f7b7b] text-white shadow-sm dark:border-[#3cb6b0] dark:bg-[#2fa59f] dark:text-[#071718]'
                        : 'border-[#cde2e1] bg-white text-[#2b4c4f] hover:border-[#0f7b7b]/50 dark:border-[#254245] dark:bg-[#132527] dark:text-[#b6cbcd]'
                    }`}
                  >
                    <span className="font-mono tabular-nums">
                      {wt.emergency ? wt.emergencyLabel || 'E' : `#${String(effNo).padStart(2, '0')}`}
                    </span>
                    <span className="max-w-[140px] truncate">{wtClinic.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          <WaitingQueueCard
            token={selectedWaitingToken}
            clinic={getClinic(db, selectedWaitingToken.clinic)}
            progress={
              slotProgress[
                clinicSlotKey(
                  selectedWaitingToken.clinic,
                  selectedWaitingToken.date,
                  selectedWaitingToken.session,
                  selectedWaitingToken.doctorId
                )
              ]
            }
            onViewSlip={(tok) => setViewingTicket(tok)}
            onCancel={handleCancel}
          />
        </div>
      )}

      <section className="card-3d min-w-0 rounded-2xl p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {user.displayName || 'My bookings'}
            </h1>
            <p className="mt-0.5 break-all text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              {authEmailToDisplay(user.email)} · {myTokens.length} booking{myTokens.length === 1 ? '' : 's'}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="btn-3d-surface inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#395254] dark:text-[#b6cbcd]"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t('signOut')}
          </button>
        </div>

        {loading ? (
          <div className="space-y-2 py-4">
            <div className="h-10 animate-pulse rounded bg-[#edf4f4] dark:bg-[#192b2d]" />
            <div className="h-10 animate-pulse rounded bg-[#edf4f4] dark:bg-[#192b2d]" />
          </div>
        ) : myTokens.length === 0 ? (
          <p className="py-4 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
            {t('noTokensYet')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#dbe6e6] text-xs font-semibold text-[#566d6f] dark:border-[#24393b] dark:text-[#8ea8aa]">
                  <th className="py-2 pr-3 font-medium">{t('colToken')}</th>
                  <th className="py-2 pr-3 font-medium">{t('colClinic')}</th>
                  <th className="py-2 pr-3 font-medium">{t('colDate')}</th>
                  <th className="py-2 pr-3 font-medium">{t('colPatient')}</th>
                  <th className="py-2 pr-3 font-medium">{t('colStatus')}</th>
                  <th className="py-2 pr-3 font-medium">{t('colPayment')}</th>
                  <th className="py-2 text-right font-medium">{t('colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {myTokens.map((t) => {
                  const clinic = getClinic(db, t.clinic);
                  const holiday = t.status === 'waiting' ? getHolidayForDate(clinic, t.date) : null;
                  const composite = clinicSlotKey(t.clinic, t.date, t.session, t.doctorId);
                  const prog = slotProgress[composite];
                  const effNo = t.emergency
                    ? t.no
                    : computeEffectiveTokenNo(t.no, prog?.cancelledNos);
                  const effCurrentNo = prog
                    ? computeEffectiveTokenNo(prog.currentNo, prog.cancelledNos)
                    : 0;
                  const effLastDoneNo = prog
                    ? computeEffectiveTokenNo(prog.lastDoneNo, prog.cancelledNos)
                    : 0;
                  const isCalled =
                    t.date === today() &&
                    (t.status === 'inroom' || (prog && prog.currentNo > 0 && prog.currentNo === t.no));
                  const isNextUp =
                    !isCalled &&
                    t.date === today() &&
                    t.status === 'waiting' &&
                    effNo > 1 &&
                    Boolean(prog && effLastDoneNo >= effNo - 1);

                  return (
                    <tr
                      key={t.id}
                      className={`border-b border-[#edf3f3] last:border-b-0 dark:border-[#1e3133] ${
                        isCalled || isNextUp
                          ? 'bg-[#e6f4f3]/60 dark:bg-[#173638]/50'
                          : 'hover:bg-[#f7fbfb] dark:hover:bg-[#17282a]'
                      }`}
                    >
                      <td className="py-3 pr-3 font-mono font-bold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                        <div>{t.emergency ? t.emergencyLabel || 'E' : `#${effNo}`}</div>
                        {t.visitType === 'repeat' && (
                          <div className="mt-0.5 inline-block rounded bg-[#dff5f4] px-1.5 py-0.5 font-sans text-[11px] font-bold uppercase tracking-wide text-[#085c5c] dark:bg-[#173a3c] dark:text-[#66e0da]">
                            Repeat Token
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3 font-medium text-[#12292b] dark:text-[#e6f1f1]">
                        <div>{clinic.name}</div>
                        {(t.doctorName || clinic.doctor) && (
                          <div className="text-xs font-normal text-[#566d6f] dark:text-[#8ea8aa]">
                            {t.doctorName || clinic.doctor}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3 tabular-nums">
                        <div className="text-[#12292b] dark:text-[#e6f1f1]">{fmtDate(t.date)}</div>
                        <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                          {SESS_NAME[t.session]}
                        </div>
                        {holiday && (
                          <div className="mt-0.5 text-xs font-semibold text-[#b7791f] dark:text-[#e6b355]">
                            Clinic closed{holiday.note ? ` · ${holiday.note}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-[#12292b] dark:text-[#e6f1f1]">{t.name}</td>
                      <td className="py-3 pr-3">
                        <TokenStatusText status={t.status} />
                        {isCalled && (
                          <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-[#0a5c5c] dark:text-[#5ccbc6]">
                            <BellRing className="h-3 w-3" />
                            Your turn now — enter room
                          </div>
                        )}
                        {isNextUp && (
                          <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-[#0a5c5c] dark:text-[#5ccbc6]">
                            <BellRing className="h-3 w-3" />
                            It&apos;s your turn to consult
                          </div>
                        )}
                        {!isCalled && !isNextUp && t.date === today() && t.status === 'waiting' && prog && (
                          <div className="mt-0.5 text-xs text-[#566d6f] tabular-nums dark:text-[#8ea8aa]">
                            {prog.currentNo > 0
                              ? `Now consulting: #${effCurrentNo}`
                              : prog.lastDoneNo > 0
                                ? `Last consulted: #${effLastDoneNo}`
                                : 'Waiting to start'}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <PaymentStatusText token={t} />
                        {t.refund && !t.refundDone && (
                          <div className="text-xs font-medium text-[#c0392b] dark:text-[#ef7a6f]">
                            Refund pending ({inr(t.fee)})
                            {t.refundUpiId ? (
                              <span className="block font-mono text-[11px] text-[#0a5c5c] dark:text-[#66e0da]">
                                To: {t.refundUpiId}
                              </span>
                            ) : null}
                          </div>
                        )}
                        {!t.refund &&
                          !t.refundDone &&
                          t.pay === 'paid' &&
                          t.fee > 0 &&
                          (t.status === 'cancelled' || t.status === 'noshow') && (
                            <div className="text-xs font-medium text-[#b7791f] dark:text-[#e6b355]">
                              Refund eligible ({inr(t.fee)})
                            </div>
                          )}
                        {t.refundDone && (
                          <div className="text-xs font-medium text-[#1b8a4b] dark:text-[#52cc86]">
                            Refunded{t.refundMethod ? ` via ${t.refundMethod.toUpperCase()}` : ''}
                            {t.refundTxn ? (
                              <span className="block font-mono text-[11px]">
                                Ref: {t.refundTxn}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingTicket({ ...t, displayNo: effNo })}
                            aria-label="View ticket"
                            className="inline-flex items-center gap-1 rounded-md border border-[#d6e4e4] px-2.5 py-1 text-xs font-medium text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd] dark:hover:bg-[#1c2e30]"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Slip
                          </button>
                          {t.status === 'done' && (() => {
                            const existing = myRatingsByTokenId[t.id];
                            if (existing) {
                              const avg = ((existing.clinicScore + existing.doctorScore) / 2).toFixed(1);
                              return (
                                <button
                                  type="button"
                                  onClick={() => setRatingTarget(t)}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#1b8a4b]/50 bg-[#e3f6eb] px-2.5 py-1 text-xs font-semibold text-[#156b3a] hover:bg-[#d2f0df] dark:border-[#49c983]/45 dark:bg-[#143524] dark:text-[#74e0a3]"
                                >
                                  <Star className="h-3 w-3 fill-current" />
                                  Rated {avg}
                                </button>
                              );
                            }
                            return (
                              <button
                                type="button"
                                onClick={() => setRatingTarget(t)}
                                className="inline-flex items-center gap-1 rounded-md border border-[#0f7b7b]/60 bg-[#e6f4f3] px-2.5 py-1 text-xs font-semibold text-[#0a5c5c] hover:bg-[#d4ecea] dark:border-[#3cb6b0]/60 dark:bg-[#173638] dark:text-[#5ccbc6]"
                              >
                                <Star className="h-3 w-3" />
                                Rate visit
                              </button>
                            );
                          })()}
                          {t.status === 'waiting' && t.date >= today() && (
                            <button
                              type="button"
                              onClick={() => handleCancel(t)}
                              className="rounded-md border border-[#c0392b]/60 px-2.5 py-1 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                            >
                              Cancel
                            </button>
                          )}
                          {t.pay === 'paid' &&
                            t.fee > 0 &&
                            !t.refundDone &&
                            (t.status === 'cancelled' || t.status === 'noshow') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRefundReqTarget(t);
                                  setRefundReqUpi(t.refundUpiId || '');
                                }}
                                className="rounded-md border border-[#0f7b7b]/60 px-2.5 py-1 text-xs font-semibold text-[#0f7b7b] hover:bg-[#e6f4f3] dark:border-[#3cb6b0] dark:text-[#5ccbc6]"
                              >
                                {t.refundUpiId ? 'Edit Refund UPI' : 'Refund UPI'}
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card-3d rounded-2xl p-5 sm:p-6">
        <div className="mb-3 flex items-center gap-2">
          <FlaskConical className="h-5 w-5 text-[#0f7b7b] dark:text-[#5ccbc6]" />
          <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            {t('labReportsTitle')} ({patientReports.length})
          </h2>
        </div>
        {patientReports.length === 0 ? (
          <p className="text-sm text-[#566d6f] dark:text-[#8ea8aa]">
            {t('labReportsEmpty')}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {patientReports.map((r) => (
              <div
                key={r.id}
                className="tile-3d flex flex-col justify-between rounded-xl p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-bold text-[#12292b] dark:text-[#e6f1f1]">
                        {r.testType}
                      </div>
                      <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                        {r.labName} · {fmtDate(r.reportDate)}
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        r.status === 'ready'
                          ? 'bg-[#e3f6eb] text-[#156b3a] dark:bg-[#163526] dark:text-[#5cd690]'
                          : 'bg-[#fef3e0] text-[#8a5710] dark:bg-[#322612] dark:text-[#f2d089]'
                      }`}
                    >
                      {r.status === 'ready' ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <Clock className="h-3 w-3" />
                      )}
                      {r.status === 'ready' ? t('statusReady') : t('statusPending')}
                    </span>
                  </div>
                  {r.summary && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#395254] dark:text-[#b6cbcd]">
                      {r.summary}
                    </p>
                  )}
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setViewingReport(r)}
                    className="btn-3d-teal inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {t('viewReport')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card-3d rounded-2xl p-5 sm:p-6">
        <h2 className="mb-1 text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
          {t('historyTitle')}
        </h2>
        <HistoryList records={myHistory} db={db} showClinic />
      </section>

      {/* Live turn notification popup */}
      <Modal
        open={Boolean(activeTurnAlert && alertClinic)}
        onClose={dismissTurnAlert}
        title={
          activeTurnAlert?.kind === 'called'
            ? "Please enter the doctor's room"
            : "It's your turn to consult the doctor!"
        }
        subtitle={
          activeTurnAlert && alertClinic
            ? `${alertClinic.name} · ${alertClinic.doctor} · ${SESS_NAME[activeTurnAlert.token.session]} session`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {activeTurnAlert && alertClinic && (
          <div className="space-y-4">
            <div className="flex items-center gap-4 rounded-xl border border-[#0f7b7b]/30 bg-[#e6f4f3] p-4 dark:border-[#3cb6b0]/30 dark:bg-[#173638]">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#0f7b7b] text-white dark:bg-[#2fa59f] dark:text-[#081213]">
                <Stethoscope className="h-7 w-7" />
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                  Token #{activeTurnAlert.token.displayNo ?? activeTurnAlert.token.no}
                </div>
                <div className="text-sm font-medium text-[#12292b] dark:text-[#e6f1f1]">
                  {activeTurnAlert.token.name}
                </div>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-[#395254] dark:text-[#b6cbcd]">
              {activeTurnAlert.kind === 'called'
                ? `Dr. ${alertClinic.doctor.replace(/^dr\.?\s*/i, '')} is ready to see Token #${activeTurnAlert.token.displayNo ?? activeTurnAlert.token.no} right now. Please proceed to the consultation room.`
                : `Token #${activeTurnAlert.prevConsultedNo} has finished consulting. Please get ready — Token #${activeTurnAlert.token.displayNo ?? activeTurnAlert.token.no} is next to consult the doctor.`}
            </p>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={dismissTurnAlert}
                className="w-full rounded-lg bg-[#0f7b7b] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213] sm:w-auto"
              >
                Got it, I&apos;m ready
              </button>
            </div>
          </div>
        )}
      </Modal>

      <TicketModal
        token={
          viewingTicket
            ? (() => {
                const live = myTokens.find((x) => x.id === viewingTicket.id) || viewingTicket;
                const prog = slotProgress[clinicSlotKey(live.clinic, live.date, live.session, live.doctorId)];
                const displayNo = live.emergency
                  ? live.no
                  : computeEffectiveTokenNo(live.no, prog?.cancelledNos);
                return { ...live, displayNo };
              })()
            : null
        }
        db={{ ...db, tokens: myTokens }}
        onClose={() => setViewingTicket(null)}
        onDone={() => setViewingTicket(null)}
        onToast={onToast}
      />

      {/* Cancel paid token + optional Refund UPI ID */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={cancelBusy ? () => {} : () => setCancelTarget(null)}
        title="Cancel token & request refund"
        subtitle={
          cancelTarget
            ? `${cancelTarget.name} · ${inr(cancelTarget.fee)} paid · ${fmtDate(cancelTarget.date)}`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {cancelTarget && (
          <form onSubmit={confirmCancelPaidToken} className="space-y-4">
            <p className="text-xs leading-relaxed text-[#395254] dark:text-[#b6cbcd]">
              Since this token is already paid, cancelling will flag <strong>{inr(cancelTarget.fee)}</strong> for refund. The clinic cashier will verify you did not consult the doctor and send your refund.
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                Your UPI ID for refund (optional)
              </label>
              <input
                type="text"
                maxLength={100}
                value={cancelRefundUpi}
                onChange={(e) => setCancelRefundUpi(e.target.value)}
                placeholder="e.g. yourname@okaxis"
                className="input-3d w-full rounded-xl px-3 py-2 font-mono text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={cancelBusy}
                className="rounded-xl bg-[#c0392b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#9e2e23] disabled:opacity-60"
              >
                {cancelBusy ? 'Cancelling…' : 'Cancel & Request Refund'}
              </button>
              <button
                type="button"
                disabled={cancelBusy}
                onClick={() => setCancelTarget(null)}
                className="btn-3d-surface rounded-xl px-4 py-2 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
              >
                Keep token
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Request / update Refund UPI ID on paid cancelled / no-show token */}
      <Modal
        open={Boolean(refundReqTarget)}
        onClose={refundReqBusy ? () => {} : () => setRefundReqTarget(null)}
        title="Refund UPI details"
        subtitle={
          refundReqTarget
            ? `${refundReqTarget.name} · ${inr(refundReqTarget.fee)} · ${fmtDate(refundReqTarget.date)}`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {refundReqTarget && (
          <form onSubmit={submitRefundUpiRequest} className="space-y-4">
            <p className="text-xs leading-relaxed text-[#395254] dark:text-[#b6cbcd]">
              Share the UPI ID where you want to receive your <strong>{inr(refundReqTarget.fee)}</strong> refund. The clinic cashier will verify non-consultation and pay directly from the refund window.
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                Patient Refund UPI ID *
              </label>
              <input
                type="text"
                maxLength={100}
                required
                value={refundReqUpi}
                onChange={(e) => setRefundReqUpi(e.target.value)}
                placeholder="e.g. yourname@okaxis"
                className="input-3d w-full rounded-xl px-3 py-2 font-mono text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={refundReqBusy}
                className="btn-3d-teal rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60"
              >
                {refundReqBusy ? 'Saving…' : 'Save Refund UPI ID'}
              </button>
              <button
                type="button"
                disabled={refundReqBusy}
                onClick={() => setRefundReqTarget(null)}
                className="btn-3d-surface rounded-xl px-4 py-2 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </Modal>

      <LabReportModal
        report={viewingReport}
        clinics={db.clinics}
        onClose={() => setViewingReport(null)}
      />

      {ratingTarget && (
        <Suspense fallback={null}>
          <RateVisitModal
            open={Boolean(ratingTarget)}
            token={ratingTarget}
            clinic={getClinic(db, ratingTarget.clinic)}
            ownerUid={uid || ''}
            existingRating={myRatingsByTokenId[ratingTarget.id] || null}
            onClose={() => setRatingTarget(null)}
            onSubmitted={(saved) => {
              setMyRatingsByTokenId((prev) => ({ ...prev, [saved.tokenId]: saved }));
              onToast('Thank you for your rating!');
            }}
            onToast={onToast}
          />
        </Suspense>
      )}
    </div>
  );
};
