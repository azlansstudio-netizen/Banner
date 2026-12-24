import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, FileCheck2, FlaskConical, Stethoscope } from 'lucide-react';
import { User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Clinic, LabReport } from '../types';
import { db as firestoreDb, isMobileAuthEmail } from '../lib/firebase';
import { mapLabReportDoc } from '../lib/firestoreApi';
import { fmtDate } from '../lib/storage';
import { useLanguage } from '../lib/i18n';
import { Modal } from './ui/Modal';
import { LabReportModal } from './modals/LabReportModal';

interface LabReportAlertWatcherProps {
  user: User | null;
  clinics: Clinic[];
  onReportsChange?: (reports: LabReport[]) => void;
}

const SEEN_STORAGE_PREFIX = 'dvg_seen_lab_reports_';

function loadSeenMap(uid: string): Record<string, number> {
  try {
    const raw = localStorage.getItem(SEEN_STORAGE_PREFIX + uid);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveSeenMap(uid: string, map: Record<string, number>): void {
  try {
    const entries = Object.entries(map).slice(-100);
    localStorage.setItem(SEEN_STORAGE_PREFIX + uid, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore storage errors
  }
}

function playReportChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const beep = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.11, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur);
    };
    const now = ctx.currentTime;
    beep(523.25, now, 0.18); // C5
    beep(659.25, now + 0.14, 0.18); // E5
    beep(783.99, now + 0.28, 0.28); // G5
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 950);
  } catch {
    // audio may be blocked until interaction
  }
}

export const LabReportAlertWatcher: React.FC<LabReportAlertWatcherProps> = ({
  user,
  clinics,
  onReportsChange,
}) => {
  const { t } = useLanguage();
  const [reports, setReports] = useState<LabReport[]>([]);
  const [seenMap, setSeenMap] = useState<Record<string, number>>({});
  const [viewingReport, setViewingReport] = useState<LabReport | null>(null);
  const chimedIdsRef = useRef<Set<string>>(new Set());

  const uid = user?.uid || '';
  const userPhone = useMemo(() => {
    if (!user?.email || !isMobileAuthEmail(user.email)) return '';
    return user.email.trim().split('@')[0];
  }, [user?.email]);

  useEffect(() => {
    if (!uid) {
      setSeenMap({});
      setReports([]);
      onReportsChange?.([]);
      return;
    }
    setSeenMap(loadSeenMap(uid));
  }, [uid, onReportsChange]);

  useEffect(() => {
    if (!uid) return;

    // Query strictly by verified mobile auth number or UID (matches Firestore security rules)
    const q = userPhone
      ? query(
          collection(firestoreDb, 'labReports'),
          where('patientPhone', '==', userPhone),
          limit(40)
        )
      : query(
          collection(firestoreDb, 'labReports'),
          where('patientUid', '==', uid),
          limit(40)
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => mapLabReportDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.updated - a.updated);
        setReports(list);
        onReportsChange?.(list);
      },
      () => {
        // Non-fatal fallback if index/permissions not ready
      }
    );
    return unsub;
  }, [uid, userPhone, onReportsChange]);

  const activeAlert: { report: LabReport; isUpdate: boolean } | null = useMemo(() => {
    if (!uid) return null;
    for (const r of reports) {
      if (r.status !== 'ready') continue;
      const seenAt = seenMap[r.id] || 0;
      if (r.updated > seenAt) {
        return { report: r, isUpdate: seenAt > 0 };
      }
    }
    return null;
  }, [reports, seenMap, uid]);

  useEffect(() => {
    if (!activeAlert) return;
    const key = `${activeAlert.report.id}:${activeAlert.report.updated}`;
    if (!chimedIdsRef.current.has(key)) {
      chimedIdsRef.current.add(key);
      playReportChime();
    }
  }, [activeAlert]);

  const acknowledgeAlert = (openViewer: boolean) => {
    if (!activeAlert || !uid) return;
    const target = activeAlert.report;
    setSeenMap((prev) => {
      const next = { ...prev, [target.id]: target.updated };
      saveSeenMap(uid, next);
      return next;
    });
    if (openViewer) {
      setViewingReport(target);
    }
  };

  const linkedClinic = activeAlert?.report.clinicId
    ? clinics.find((c) => c.id === activeAlert.report.clinicId) || null
    : null;

  return (
    <>
      <Modal
        open={Boolean(activeAlert && !viewingReport)}
        onClose={() => acknowledgeAlert(false)}
        title={
          activeAlert?.isUpdate ? t('reportPopupTitleUpdated') : t('reportPopupTitleNew')
        }
        subtitle={
          activeAlert
            ? `${activeAlert.report.labName} · ${fmtDate(activeAlert.report.reportDate)}`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {activeAlert && (
          <div className="space-y-4">
            <div className="ticket-3d flex items-center gap-3.5 rounded-2xl p-4">
              <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-xl bg-[#0f7b7b] text-white shadow-sm dark:bg-[#2fa59f] dark:text-[#081213]">
                <BellRing className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-base font-bold text-[#12292b] dark:text-[#e6f1f1]">
                  <FlaskConical className="h-4 w-4 shrink-0 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                  <span className="truncate">{activeAlert.report.testType}</span>
                </div>
                <div className="mt-0.5 text-xs font-medium text-[#395254] dark:text-[#b6cbcd]">
                  {activeAlert.report.category} · {activeAlert.report.patientName}
                </div>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-[#395254] dark:text-[#b6cbcd]">
              {t('reportPopupDesc')}
            </p>

            {activeAlert.report.summary && (
              <div className="rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] px-3.5 py-2.5 text-xs leading-relaxed text-[#12292b] dark:border-[#24393b] dark:bg-[#0e1718] dark:text-[#e6f1f1]">
                {activeAlert.report.summary}
              </div>
            )}

            {linkedClinic && (
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#0a5c5c] dark:text-[#5ccbc6]">
                <Stethoscope className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {t('referredBy')}: {linkedClinic.name} ({linkedClinic.doctor})
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => acknowledgeAlert(false)}
                className="btn-3d-surface rounded-xl px-4 py-2 text-sm font-semibold text-[#395254] dark:text-[#b6cbcd]"
              >
                {t('gotIt')}
              </button>
              <button
                type="button"
                onClick={() => acknowledgeAlert(true)}
                className="btn-3d-teal inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-sm font-semibold"
              >
                <FileCheck2 className="h-4 w-4" />
                {t('viewFullReport')}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <LabReportModal
        report={viewingReport}
        clinics={clinics}
        onClose={() => setViewingReport(null)}
      />
    </>
  );
};
