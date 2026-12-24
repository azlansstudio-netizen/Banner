import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  FlaskConical,
  MapPin,
  Plus,
  PlusCircle,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { ClinicLabTest, Lab, LAB_CATEGORIES, LabTestOrder } from '../../types';
import { db as firestoreDb } from '../../lib/firebase';
import {
  addClinicLabTestCloud,
  deleteClinicLabTestCloud,
  incrementLabReferralCount,
  loadStarterLabTestsCloud,
} from '../../lib/firestoreApi';
import { fmtDate, isLabActive } from '../../lib/storage';
import { useLanguage } from '../../lib/i18n';
import { AdminContactCard } from '../ui/AdminContactCard';

interface TiedLabsTabProps {
  clinicId: string;
  labs: Lab[];
  labTests: ClinicLabTest[];
  labOrders: LabTestOrder[];
  onOpenSendLabTest: (labId?: string) => void;
  onToast: (msg: string) => void;
}

export const TiedLabsTab: React.FC<TiedLabsTabProps> = ({
  clinicId,
  labs,
  labTests,
  labOrders,
  onOpenSendLabTest,
  onToast,
}) => {
  const { t } = useLanguage();
  const [manualCounts, setManualCounts] = useState<Record<string, number>>({});
  const [reportCounts, setReportCounts] = useState<Record<string, number>>({});
  const [busyLabId, setBusyLabId] = useState<string | null>(null);

  // Add preset form state
  const [newTestName, setNewTestName] = useState('');
  const [newTestCategory, setNewTestCategory] = useState(LAB_CATEGORIES[0]);
  const [newTestNotes, setNewTestNotes] = useState('');
  const [presetBusy, setPresetBusy] = useState(false);

  const tiedLabs = useMemo(
    () => labs.filter((l) => isLabActive(l) && l.tiedClinicIds.includes(clinicId)),
    [labs, clinicId]
  );

  const tiedLabIdsKey = useMemo(
    () => tiedLabs.map((l) => l.id).sort().join(','),
    [tiedLabs]
  );

  useEffect(() => {
    if (!tiedLabIdsKey || !clinicId) {
      setManualCounts({});
      return;
    }
    const ids = tiedLabIdsKey.split(',').filter(Boolean);
    const unsubs = ids.map((labId) =>
      onSnapshot(
        doc(firestoreDb, 'labs', labId, 'referrals', clinicId),
        (snap) => {
          setManualCounts((prev) => ({
            ...prev,
            [labId]: snap.exists() ? Number(snap.data().count || 0) : 0,
          }));
        },
        () => {
          // non-fatal
        }
      )
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [tiedLabIdsKey, clinicId]);

  useEffect(() => {
    if (!clinicId) {
      setReportCounts({});
      return;
    }
    const q = query(
      collection(firestoreDb, 'labReports'),
      where('clinicId', '==', clinicId),
      limit(200)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: Record<string, number> = {};
        snap.docs.forEach((d) => {
          const lid = String(d.data().labId || '');
          if (lid) next[lid] = (next[lid] || 0) + 1;
        });
        setReportCounts(next);
      },
      () => {
        // non-fatal
      }
    );
    return unsub;
  }, [clinicId]);

  const handleRefer = async (lab: Lab) => {
    setBusyLabId(lab.id);
    try {
      await incrementLabReferralCount(lab.id, clinicId);
      onToast(`Referral recorded for ${lab.name}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update referral count');
    } finally {
      setBusyLabId(null);
    }
  };

  const handleAddPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTestName.trim();
    if (!trimmed) return onToast('Enter a test name (e.g. Sugar Test)');
    if (labTests.some((item) => item.name.toLowerCase() === trimmed.toLowerCase())) {
      return onToast('This test is already in your clinic list');
    }
    setPresetBusy(true);
    try {
      await addClinicLabTestCloud(clinicId, {
        name: trimmed,
        category: newTestCategory,
        notes: newTestNotes,
      });
      setNewTestName('');
      setNewTestNotes('');
      onToast(`Added “${trimmed}” to clinic lab tests`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add test preset');
    } finally {
      setPresetBusy(false);
    }
  };

  const handleLoadCommonTests = async () => {
    setPresetBusy(true);
    try {
      const added = await loadStarterLabTestsCloud(
        clinicId,
        new Set(labTests.map((x) => x.name.toLowerCase()))
      );
      onToast(
        added > 0
          ? `Added ${added} common lab tests to your clinic list`
          : 'All common lab tests are already in your list'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load common tests');
    } finally {
      setPresetBusy(false);
    }
  };

  const sortedOrders = useMemo(
    () => [...labOrders].sort((a, b) => b.created - a.created),
    [labOrders]
  );

  return (
    <div className="space-y-5">
      {/* 1. Tied-up Labs (Name, Address, Referring count, Send Lab Test) */}
      <section className="card-3d rounded-2xl p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {t('tiedLabsTabTitle')} ({tiedLabs.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              {t('tiedLabsTabDesc')}
            </p>
          </div>
          {tiedLabs.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenSendLabTest()}
              className="btn-3d-teal inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold sm:text-sm"
            >
              <Send className="h-4 w-4" />
              {t('sendLabTestBtn')}
            </button>
          )}
        </div>

        {tiedLabs.length === 0 ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-dashed border-[#c6dada] bg-[#f7fbfb] p-6 text-center text-sm text-[#566d6f] dark:border-[#2a4547] dark:bg-[#0e1718] dark:text-[#8ea8aa]">
              <FlaskConical className="mx-auto mb-2 h-8 w-8 text-[#0f7b7b]/50 dark:text-[#5ccbc6]/50" />
              <p>{t('noTiedLabsForDoctor')}</p>
            </div>
            <AdminContactCard audience="both" variant="compact" onToast={onToast} />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tiedLabs.map((lab) => {
              const referred = manualCounts[lab.id] || 0;
              const reports = reportCounts[lab.id] || 0;
              const total = referred + reports;
              const fullAddress = [lab.address, lab.city].filter(Boolean).join(', ') || '—';

              return (
                <div
                  key={lab.id}
                  className="tile-3d flex flex-col justify-between rounded-2xl p-4"
                >
                  <div>
                    <div className="flex items-start gap-2.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0f7b7b] to-[#0a5c5c] text-white shadow-sm dark:from-[#3cb6b0] dark:to-[#1e7570] dark:text-[#071415]">
                        <FlaskConical className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-base font-bold text-[#12292b] dark:text-[#e6f1f1]">
                          {lab.name}
                        </h3>
                        <div className="mt-1 flex items-start gap-1.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                          <span>{fullAddress}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5 border-t border-[#e5efef] pt-3 dark:border-[#1e3133]">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-semibold text-[#566d6f] dark:text-[#8ea8aa]">
                          {t('referringCount')}
                        </div>
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-xl font-bold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                            {total}
                          </span>
                          <span className="text-[11px] text-[#566d6f] tabular-nums dark:text-[#8ea8aa]">
                            {referred} {t('referredStatLabel').toLowerCase()} · {reports}{' '}
                            {t('reportsStatLabel').toLowerCase()}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyLabId === lab.id}
                        onClick={() => handleRefer(lab)}
                        className="btn-3d-surface inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[#0a5c5c] disabled:opacity-60 dark:text-[#5ccbc6]"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        {t('referPatientPlusOne')}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenSendLabTest(lab.id)}
                      className="btn-3d-teal inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {t('sendLabTestBtn')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Pre-recorded Clinic Lab Tests */}
      <section className="card-3d rounded-2xl p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {t('preRecordedTestsTitle')} ({labTests.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              {t('preRecordedTestsDesc')}
            </p>
          </div>
          <button
            type="button"
            disabled={presetBusy}
            onClick={handleLoadCommonTests}
            className="btn-3d-surface inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0a5c5c] disabled:opacity-60 dark:text-[#5ccbc6]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t('loadCommonTests')}
          </button>
        </div>

        <form onSubmit={handleAddPreset} className="mb-4 grid gap-2.5 sm:grid-cols-[1.5fr_1.1fr_1.2fr_auto]">
          <input
            type="text"
            value={newTestName}
            onChange={(e) => setNewTestName(e.target.value)}
            placeholder={t('testNamePlaceholder')}
            className="input-3d rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
          />
          <select
            value={newTestCategory}
            onChange={(e) => setNewTestCategory(e.target.value)}
            className="input-3d rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
          >
            {LAB_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newTestNotes}
            onChange={(e) => setNewTestNotes(e.target.value)}
            placeholder={t('testNotesPlaceholder')}
            className="input-3d rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
          />
          <button
            type="submit"
            disabled={presetBusy}
            className="btn-3d-teal inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {t('addTestPreset')}
          </button>
        </form>

        {labTests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#c6dada] bg-[#f7fbfb] p-5 text-center text-xs text-[#566d6f] dark:border-[#2a4547] dark:bg-[#0e1718] dark:text-[#8ea8aa]">
            {t('noTestPresetsYet')}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {labTests.map((item) => (
              <div
                key={item.id}
                className="tile-3d inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-bold text-[#12292b] dark:text-[#e6f1f1]">{item.name}</div>
                  <div className="text-[10px] text-[#566d6f] dark:text-[#8ea8aa]">
                    {item.category}
                    {item.notes ? ` · ${item.notes}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await deleteClinicLabTestCloud(clinicId, item.id);
                      onToast(`Removed “${item.name}”`);
                    } catch (err) {
                      onToast(err instanceof Error ? err.message : 'Could not delete test');
                    }
                  }}
                  aria-label={`Remove ${item.name}`}
                  className="rounded-lg p-1 text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Sent Lab Test Requests */}
      <section className="card-3d rounded-2xl p-4 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <ClipboardList className="h-5 w-5 text-[#0f7b7b] dark:text-[#5ccbc6]" />
          <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            {t('sentLabOrdersTitle')} ({sortedOrders.length})
          </h2>
        </div>

        {sortedOrders.length === 0 ? (
          <p className="py-5 text-center text-sm text-[#566d6f] dark:text-[#8ea8aa]">
            {t('noSentLabOrders')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#dbe6e6] text-xs font-semibold text-[#566d6f] dark:border-[#24393b] dark:text-[#8ea8aa]">
                  <th className="py-2 pr-3 font-medium">{t('colDate')}</th>
                  <th className="py-2 pr-3 font-medium">{t('colPatient')}</th>
                  <th className="py-2 pr-3 font-medium">{t('labLabel')}</th>
                  <th className="py-2 pr-3 font-medium">{t('testsRequestedLabel')}</th>
                  <th className="py-2 font-medium">{t('colStatus')}</th>
                </tr>
              </thead>
              <tbody>
                {sortedOrders.map((o) => (
                  <tr
                    key={o.id}
                    className="border-b border-[#edf3f3] last:border-b-0 dark:border-[#1e3133]"
                  >
                    <td className="py-3 pr-3 align-top text-xs tabular-nums text-[#395254] dark:text-[#b6cbcd]">
                      {fmtDate(o.orderDate)}
                    </td>
                    <td className="py-3 pr-3 align-top">
                      <div className="font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                        {o.patientName}
                      </div>
                      <div className="font-mono text-xs tabular-nums text-[#566d6f] dark:text-[#8ea8aa]">
                        {o.patientPhone}
                        {o.patientAge > 0 ? ` · ${o.patientAge} y` : ''}
                      </div>
                    </td>
                    <td className="py-3 pr-3 align-top text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                      {o.labName}
                    </td>
                    <td className="py-3 pr-3 align-top">
                      <div className="flex flex-wrap gap-1">
                        {o.tests.map((testName) => (
                          <span
                            key={testName}
                            className="rounded-md bg-[#e6f4f3] px-2 py-0.5 text-xs font-semibold text-[#0a5c5c] dark:bg-[#193031] dark:text-[#8ad9d5]"
                          >
                            {testName}
                          </span>
                        ))}
                      </div>
                      {o.notes && (
                        <div className="mt-1 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                          {o.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3 align-top">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold ${
                          o.status === 'completed'
                            ? 'bg-[#e3f6eb] text-[#156b3a] dark:bg-[#163526] dark:text-[#5cd690]'
                            : o.status === 'received'
                              ? 'bg-[#e6f2fa] text-[#1a5f8a] dark:bg-[#152e40] dark:text-[#7ac5f0]'
                              : 'bg-[#fef3e0] text-[#8a5710] dark:bg-[#322612] dark:text-[#f2d089]'
                        }`}
                      >
                        {o.status === 'completed' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {o.status === 'completed'
                          ? t('orderStatusCompleted')
                          : o.status === 'received'
                            ? t('orderStatusReceived')
                            : t('orderStatusOrdered')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
