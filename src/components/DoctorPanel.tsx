import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { LogOut } from 'lucide-react';
import { User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  ClinicDatabase,
  ClinicLabTest,
  ConsultationRecord,
  DoctorTab,
  Lab,
  LabTestOrder,
  PaymentMethod,
  PlanKey,
  PLANS,
  ROLE_NAME,
  StaffMember,
  StaffRole,
  StockItem,
  tabsForRole,
  TokenBooking,
} from '../types';
import {
  clinicLabel,
  clinicSlotKey,
  daysLeft,
  fmtDate,
  isClinicActive,
  isLabActive,
  today,
} from '../lib/storage';
import {
  authEmailToDisplay,
  db as firestoreDb,
  handleFirestoreError,
  OperationType,
  provisionStaffAuthAccount,
} from '../lib/firebase';
import {
  addStaffMemberCloud,
  addStockItemCloud,
  bookTokenTransaction,
  buildCancelledNosMap,
  CloudClinic,
  computeEffectiveTokenNo,
  deleteStockItemCloud,
  loadStarterStockCloud,
  mapClinicLabTestDoc,
  mapLabOrderDoc,
  mapRecordDoc,
  mapTokenDoc,
  markTokenUnpaidCloud,
  processRefundCloud,
  receiveClinicPaymentCloud,
  removeStaffMemberCloud,
  renewClinicSubscription,
  saveConsultationRecordCloud,
  updateClinicHolidays,
  updateClinicSettings,
  updateStockItemCloud,
  updateTokenStatusCloud,
} from '../lib/firestoreApi';
import type { RecordDraftContext } from './modals/RecordFormModal';
import type { SendLabTestContext } from './modals/SendLabTestModal';
import { AdminContactCard } from './ui/AdminContactCard';

const QueueTab = lazy(() => import('./doctor/QueueTab').then((m) => ({ default: m.QueueTab })));
const PatientsTab = lazy(() =>
  import('./doctor/PatientsAndHistoryTabs').then((m) => ({ default: m.PatientsTab }))
);
const HistoryTab = lazy(() =>
  import('./doctor/PatientsAndHistoryTabs').then((m) => ({ default: m.HistoryTab }))
);
const StockTab = lazy(() => import('./doctor/StockTab').then((m) => ({ default: m.StockTab })));
const PaymentsTab = lazy(() =>
  import('./doctor/PaymentsTab').then((m) => ({ default: m.PaymentsTab }))
);
const HolidaysTab = lazy(() =>
  import('./doctor/HolidaysTab').then((m) => ({ default: m.HolidaysTab }))
);
const StaffTab = lazy(() =>
  import('./doctor/StaffAndSettingsTabs').then((m) => ({ default: m.StaffTab }))
);
const SettingsTab = lazy(() =>
  import('./doctor/StaffAndSettingsTabs').then((m) => ({ default: m.SettingsTab }))
);
const TiedLabsTab = lazy(() =>
  import('./doctor/TiedLabsTab').then((m) => ({ default: m.TiedLabsTab }))
);
const RecordFormModal = lazy(() =>
  import('./modals/RecordFormModal').then((m) => ({ default: m.RecordFormModal }))
);
const ReceivePayModal = lazy(() =>
  import('./modals/ReceivePayModal').then((m) => ({ default: m.ReceivePayModal }))
);
const MarkUnpaidModal = lazy(() =>
  import('./modals/ReceivePayModal').then((m) => ({ default: m.MarkUnpaidModal }))
);
const RefundPayModal = lazy(() =>
  import('./modals/RefundPayModal').then((m) => ({ default: m.RefundPayModal }))
);
const UpiRenewModal = lazy(() =>
  import('./modals/UpiRenewModal').then((m) => ({ default: m.UpiRenewModal }))
);
const SendLabTestModal = lazy(() =>
  import('./modals/SendLabTestModal').then((m) => ({ default: m.SendLabTestModal }))
);

const DoctorTabFallback = () => (
  <div className="card-3d rounded-2xl p-6">
    <div className="h-5 w-36 animate-pulse rounded bg-[#e6f0f0] dark:bg-[#1f3436]" />
    <div className="mt-3 h-10 w-full animate-pulse rounded bg-[#edf4f4] dark:bg-[#192b2d]" />
  </div>
);

interface DoctorPanelProps {
  baseDb: ClinicDatabase;
  cloudClinics: CloudClinic[];
  labs: Lab[];
  user: User | null;
  isAdmin: boolean;
  preselectedClinicId: string | null;
  onSignIn: () => Promise<User | null>;
  onSignOut: () => void;
  onToast: (msg: string) => void;
}

export const DoctorPanel: React.FC<DoctorPanelProps> = ({
  baseDb,
  cloudClinics,
  labs,
  user,
  isAdmin,
  preselectedClinicId,
  onSignIn,
  onSignOut,
  onToast,
}) => {
  const userEmail = user?.email?.toLowerCase() || '';

  const accessibleClinics = useMemo(() => {
    if (!user) return [];
    if (isAdmin) return cloudClinics;
    return cloudClinics.filter((c) => Boolean(c.staffRoles && c.staffRoles[userEmail]));
  }, [user, isAdmin, cloudClinics, userEmail]);

  const [selectedClinicId, setSelectedClinicId] = useState<string>('');
  const [dtab, setDtab] = useState<DoctorTab>('queue');
  const [queueDate, setQueueDate] = useState(today());

  const [clinicTokens, setClinicTokens] = useState<TokenBooking[]>([]);
  const [clinicRecords, setClinicRecords] = useState<ConsultationRecord[]>([]);
  const [clinicStock, setClinicStock] = useState<StockItem[]>([]);
  const [clinicStaff, setClinicStaff] = useState<StaffMember[]>([]);
  const [clinicLabTests, setClinicLabTests] = useState<ClinicLabTest[]>([]);
  const [clinicLabOrders, setClinicLabOrders] = useState<LabTestOrder[]>([]);

  const [recordDraft, setRecordDraft] = useState<RecordDraftContext | null>(null);
  const [sendLabContext, setSendLabContext] = useState<SendLabTestContext | null>(null);
  const [receiveTarget, setReceiveTarget] = useState<TokenBooking | null>(null);
  const [unpaidTarget, setUnpaidTarget] = useState<TokenBooking | null>(null);
  const [refundTarget, setRefundTarget] = useState<TokenBooking | null>(null);
  const [renewOpen, setRenewOpen] = useState(false);

  useEffect(() => {
    if (preselectedClinicId && accessibleClinics.some((c) => c.id === preselectedClinicId)) {
      setSelectedClinicId(preselectedClinicId);
      return;
    }
    if (!accessibleClinics.some((c) => c.id === selectedClinicId)) {
      setSelectedClinicId(accessibleClinics[0]?.id || '');
    }
  }, [accessibleClinics, preselectedClinicId, selectedClinicId]);

  const activeClinic = useMemo(
    () => accessibleClinics.find((c) => c.id === selectedClinicId) || null,
    [accessibleClinics, selectedClinicId]
  );

  const effectiveRole: StaffRole = useMemo(() => {
    if (!activeClinic || !user) return 'rec1';
    if (activeClinic.staffRoles?.[userEmail]) return activeClinic.staffRoles[userEmail];
    if (isAdmin) return 'doctor';
    return 'rec1';
  }, [activeClinic, user, userEmail, isAdmin]);

  const isQueueStaff = effectiveRole !== 'cashier';

  // Live Firestore subscriptions scoped strictly to active clinic
  useEffect(() => {
    if (!user || !activeClinic) {
      setClinicTokens([]);
      setClinicRecords([]);
      setClinicStock([]);
      setClinicStaff([]);
      return;
    }
    const cId = activeClinic.id;

    const unsubTokens = onSnapshot(
      query(collection(firestoreDb, 'tokens'), where('clinicId', '==', cId), limit(300)),
      (snap) => {
        setClinicTokens(snap.docs.map((d) => mapTokenDoc(d.id, d.data() as Record<string, unknown>)));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'tokens')
    );

    const unsubStock = onSnapshot(
      query(collection(firestoreDb, `clinics/${cId}/stock`), limit(200)),
      (snap) => {
        setClinicStock(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              name: String(x.name || ''),
              unit: String(x.unit || 'units'),
              qty: Number(x.qty || 0),
              low: Number(x.low || 0),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `clinics/${cId}/stock`)
    );

    const unsubStaff = onSnapshot(
      query(collection(firestoreDb, `clinics/${cId}/staff`), limit(50)),
      (snap) => {
        setClinicStaff(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              name: String(x.name || ''),
              email: String(x.email || ''),
              role: (x.role as StaffRole) || 'rec1',
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `clinics/${cId}/staff`)
    );

    let unsubRecords = () => {};
    let unsubLabTests = () => {};
    let unsubLabOrders = () => {};
    if (isQueueStaff) {
      unsubRecords = onSnapshot(
        query(collection(firestoreDb, 'records'), where('clinicId', '==', cId), limit(150)),
        (snap) => {
          setClinicRecords(
            snap.docs.map((d) => mapRecordDoc(d.id, d.data() as Record<string, unknown>))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'records')
      );

      unsubLabTests = onSnapshot(
        query(collection(firestoreDb, `clinics/${cId}/labTests`), limit(100)),
        (snap) => {
          setClinicLabTests(
            snap.docs
              .map((d) => mapClinicLabTestDoc(d.id, d.data() as Record<string, unknown>))
              .sort((a, b) => a.name.localeCompare(b.name))
          );
        },
        () => {
          // non-fatal
        }
      );

      unsubLabOrders = onSnapshot(
        query(collection(firestoreDb, 'labOrders'), where('clinicId', '==', cId), limit(150)),
        (snap) => {
          setClinicLabOrders(
            snap.docs.map((d) => mapLabOrderDoc(d.id, d.data() as Record<string, unknown>))
          );
        },
        () => {
          // non-fatal
        }
      );
    } else {
      setClinicRecords([]);
      setClinicLabTests([]);
      setClinicLabOrders([]);
    }

    return () => {
      unsubTokens();
      unsubStock();
      unsubStaff();
      unsubRecords();
      unsubLabTests();
      unsubLabOrders();
    };
  }, [user, activeClinic, isQueueStaff]);

  if (!user) {
    return (
      <section className="card-3d mx-auto max-w-md rounded-2xl p-6 sm:p-7">
        <h1 className="text-xl font-bold text-[#12292b] dark:text-[#e6f1f1]">Staff panel</h1>
        <p className="mt-1.5 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
          Sign in with your clinic mobile number and password to manage the live queue, consultations, medicine stock, staff, or payments.
        </p>
        <button
          type="button"
          onClick={() => onSignIn()}
          className="btn-3d-teal mt-5 w-full rounded-xl px-5 py-3 text-sm font-semibold"
        >
          Sign in
        </button>
      </section>
    );
  }

  if (!accessibleClinics.length || !activeClinic) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <section className="card-3d rounded-2xl p-6 text-center sm:p-8">
          <h1 className="text-xl font-bold text-[#12292b] dark:text-[#e6f1f1]">
            No staff access found for {authEmailToDisplay(user.email)}
          </h1>
          <p className="mt-2 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
            Ask your clinic doctor or the App Admin to add your mobile number to a clinic's staff list.
          </p>
          <button
            type="button"
            onClick={onSignOut}
            className="btn-3d-surface mt-5 rounded-xl px-4 py-2 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
          >
            Switch account
          </button>
        </section>
        <AdminContactCard audience="clinic" onToast={onToast} />
      </div>
    );
  }

  const canRenewViaUpi = isAdmin || effectiveRole === 'doctor';
  const renewModalNode =
    renewOpen && canRenewViaUpi ? (
      <Suspense fallback={null}>
        <UpiRenewModal
          open={true}
      isAdmin={isAdmin}
      targetType="clinic"
      targetId={activeClinic.id}
      targetName={activeClinic.name}
      currentExpires={activeClinic.sub?.expires || null}
      currentPlanLabel={activeClinic.sub?.plan}
      presets={(['d30', 'd60', 'd360', 'trial'] as Array<Exclude<PlanKey, 'custom'>>).map((k) => ({
        key: k,
        name: PLANS[k].name,
        price: PLANS[k].price,
        tenureValue: PLANS[k].tenureValue,
        tenureUnit: PLANS[k].tenureUnit,
      }))}
      defaultPresetKey="d30"
      prefillName={activeClinic.doctor}
      onClose={() => setRenewOpen(false)}
      onRenewComplete={
        isAdmin
          ? async ({ planName, price, tenureValue, tenureUnit, method, ref }) => {
              return renewClinicSubscription(
                activeClinic,
                { planName, price, tenureValue, tenureUnit },
                method,
                ref
              );
            }
          : undefined
      }
      onToast={onToast}
        />
      </Suspense>
    ) : null;

  if (!isClinicActive(activeClinic) && !isAdmin) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <section className="card-3d rounded-2xl border border-[#c0392b]/40 p-6 text-center sm:p-8">
          <h1 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            Subscription expired
          </h1>
          <p className="mt-2 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
            {activeClinic.name}&apos;s subscription is currently expired or suspended.{' '}
            {canRenewViaUpi
              ? 'Pay via UPI and enter your UTR to renew immediately, or contact the App Admin for help.'
              : 'Contact the App Admin to renew access.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            {canRenewViaUpi && (
              <button
                type="button"
                onClick={() => setRenewOpen(true)}
                className="btn-3d-teal rounded-xl px-4 py-2 text-sm font-semibold"
              >
                Renew via UPI
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="btn-3d-surface rounded-xl px-4 py-2 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
            >
              Switch account
            </button>
          </div>
        </section>
        <AdminContactCard audience="clinic" onToast={onToast} />
        {renewModalNode}
      </div>
    );
  }

  const enrichedClinic: CloudClinic = {
    ...activeClinic,
    stock: clinicStock,
    staff: clinicStaff,
  };

  const hydratedDb: ClinicDatabase = {
    ...baseDb,
    clinics: cloudClinics.map((c) => (c.id === activeClinic.id ? enrichedClinic : c)),
    tokens: clinicTokens,
    records: clinicRecords,
  };

  const currentStaffMember: StaffMember =
    clinicStaff.find((s) => (s.email || '').toLowerCase() === userEmail) || {
      id: user.uid,
      name: user.displayName || userEmail,
      email: userEmail,
      role: effectiveRole,
    };

  const allowedTabs = tabsForRole(effectiveRole);
  const activeTab: DoctorTab = allowedTabs.some(([id]) => id === dtab) ? dtab : allowedTabs[0][0];
  const left = daysLeft(activeClinic);
  const tiedLabsForClinic = labs.filter(
    (l) => isLabActive(l) && l.tiedClinicIds.includes(activeClinic.id)
  );

  const handleUpdateStockAdapter = async (nextStock: StockItem[]) => {
    // Diff against current clinicStock to invoke minimal Firestore writes
    const currentById = new Map(clinicStock.map((s) => [s.id, s]));
    const nextById = new Map(nextStock.map((s) => [s.id, s]));

    try {
      // Load starter batch case
      const added = nextStock.filter((s) => !currentById.has(s.id));
      if (added.length > 1) {
        await loadStarterStockCloud(
          activeClinic.id,
          new Set(clinicStock.map((s) => s.name.toLowerCase()))
        );
        return;
      }
      for (const item of added) {
        await addStockItemCloud(activeClinic.id, item);
      }
      for (const item of clinicStock) {
        if (!nextById.has(item.id)) {
          await deleteStockItemCloud(activeClinic.id, item.id);
        }
      }
      for (const item of nextStock) {
        const prev = currentById.get(item.id);
        if (
          prev &&
          (prev.name !== item.name ||
            prev.unit !== item.unit ||
            prev.qty !== item.qty ||
            prev.low !== item.low)
        ) {
          await updateStockItemCloud(activeClinic.id, item.id, {
            name: item.name,
            unit: item.unit,
            qty: item.qty,
            low: item.low,
          });
        }
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Stock update failed');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dbe6e6] pb-3 dark:border-[#24393b]">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
          {accessibleClinics.length > 1 ? (
            <select
              value={activeClinic.id}
              onChange={(e) => setSelectedClinicId(e.target.value)}
              className="max-w-full rounded-lg border border-[#d6e4e4] bg-white px-3 py-1.5 text-sm font-bold text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
            >
              {accessibleClinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {clinicLabel(c)}
                </option>
              ))}
            </select>
          ) : (
            <h1 className="min-w-0 break-words text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
              {activeClinic.name}
            </h1>
          )}
          <span className="text-xs text-[#566d6f] dark:text-[#8ea8aa] sm:text-sm">
            · {currentStaffMember.name} · {ROLE_NAME[effectiveRole]}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`text-xs font-medium tabular-nums ${
              left <= 7 ? 'text-[#b7791f] dark:text-[#e6b355]' : 'text-[#566d6f] dark:text-[#8ea8aa]'
            }`}
          >
            Plan valid till {activeClinic.sub ? fmtDate(activeClinic.sub.expires) : '—'}
          </span>
          {canRenewViaUpi && (
            <button
              type="button"
              onClick={() => setRenewOpen(true)}
              className="btn-3d-teal rounded-lg px-2.5 py-1 text-xs font-semibold"
            >
              {isAdmin ? 'Renew plan' : 'Renew via UPI'}
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6e4e4] px-3 py-1.5 text-xs font-semibold text-[#395254] transition-colors hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd] dark:hover:bg-[#1c2e30]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#e8f0f0] p-1 dark:bg-[#19282a]">
        {allowedTabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setDtab(id)}
            className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors sm:px-3.5 sm:py-2 sm:text-sm ${
              activeTab === id
                ? 'bg-white text-[#0a5c5c] shadow-sm dark:bg-[#142224] dark:text-[#5ccbc6]'
                : 'text-[#4e6769] hover:text-[#12292b] dark:text-[#8ea8aa] dark:hover:text-[#e6f1f1]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <Suspense fallback={<DoctorTabFallback />}>
        {activeTab === 'queue' && (
        <QueueTab
          db={hydratedDb}
          clinic={enrichedClinic}
          staff={currentStaffMember}
          queueDate={queueDate}
          onChangeDate={setQueueDate}
          onAddWalkIn={async (token) => {
            try {
              const created = await bookTokenTransaction({
                clinicId: activeClinic.id,
                ownerUid: user.uid,
                doctorId: token.doctorId,
                doctorName: token.doctorName || activeClinic.doctor,
                name: token.name,
                phone: token.phone,
                age: Number(token.age),
                gender: token.gender,
                reason: token.reason,
                date: token.date,
                session: token.session,
                fee: token.fee,
                method: 'cash',
                pay: token.pay,
                txn: token.txn,
                walkin: true,
                addedBy: currentStaffMember.name,
                visitType: token.visitType,
                prevVisitDate: token.prevVisitDate,
                repeatRefId: token.repeatRefId,
                repeatRefType: token.repeatRefType ? token.repeatRefType : undefined,
                emergency: Boolean(token.emergency),
                emergencyLabel: token.emergencyLabel || '',
                insertAfterNo: token.insertAfterNo ?? 0,
              });
              const shownNo = created.displayNo ?? created.no;
              onToast(
                created.emergency
                  ? `Emergency token ${created.emergencyLabel || 'E1'} inserted for ${created.name}`
                  : created.visitType === 'repeat'
                    ? `Repeat token #${shownNo} created for ${created.name}`
                    : `Token #${shownNo} created for ${created.name}`
              );
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Unable to create token');
            }
          }}
          onMarkNoShow={async (token) => {
            try {
              const cancelledMap = buildCancelledNosMap(clinicTokens);
              const shownNo = token.emergency
                ? token.no
                : computeEffectiveTokenNo(
                    token.no,
                    cancelledMap[clinicSlotKey(token.clinic, token.date, token.session, token.doctorId)]
                  );
              await updateTokenStatusCloud(
                token.id,
                'noshow',
                {
                  clinicId: token.clinic,
                  date: token.date,
                  session: token.session,
                  no: token.no,
                  emergency: Boolean(token.emergency),
                  doctorId: token.doctorId,
                },
                token.pay === 'paid' && token.fee > 0
              );
              onToast(
                token.emergency
                  ? `Emergency token ${token.emergencyLabel || 'E'} marked no-show`
                  : token.pay === 'paid' && token.fee > 0
                    ? `Token #${shownNo} marked no-show — flagged for refund in Payments`
                    : `Token #${shownNo} marked no-show — next token notified`
              );
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Update failed');
            }
          }}
          onMarkDone={async (token) => {
            try {
              const cancelledMap = buildCancelledNosMap(clinicTokens);
              const shownNo = token.emergency
                ? token.no
                : computeEffectiveTokenNo(
                    token.no,
                    cancelledMap[clinicSlotKey(token.clinic, token.date, token.session, token.doctorId)]
                  );
              await updateTokenStatusCloud(token.id, 'done', {
                clinicId: token.clinic,
                date: token.date,
                session: token.session,
                no: token.no,
                emergency: Boolean(token.emergency),
                doctorId: token.doctorId,
              });
              onToast(
                token.emergency
                  ? `Emergency token ${token.emergencyLabel || 'E'} consulted`
                  : `Token #${shownNo} consulted — next token notified`
              );
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Update failed');
            }
          }}
          onReceivePayClick={(t) => setReceiveTarget(t)}
          onConsult={async (token, draft) => {
            try {
              await updateTokenStatusCloud(token.id, 'inroom', {
                clinicId: token.clinic,
                date: token.date,
                session: token.session,
                no: token.no,
                emergency: Boolean(token.emergency),
                doctorId: token.doctorId,
              });
              setRecordDraft(draft);
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Unable to start consultation');
            }
          }}
          onSendLabTest={
            effectiveRole === 'doctor' && tiedLabsForClinic.length > 0
              ? (t) =>
                  setSendLabContext({
                    patient: {
                      name: t.name,
                      phone: t.phone,
                      age: t.age,
                      gender: t.gender,
                      ownerUid: t.ownerUid || '',
                    },
                  })
              : undefined
          }
          onToast={onToast}
        />
      )}

      {activeTab === 'pts' && (
        <PatientsTab
          db={hydratedDb}
          clinic={enrichedClinic}
          onAddRecord={(draft) => setRecordDraft(draft)}
          onSendLabTest={
            effectiveRole === 'doctor' && tiedLabsForClinic.length > 0
              ? (p) => {
                  const matched = clinicTokens.find((t) => t.phone === p.phone && t.ownerUid);
                  setSendLabContext({
                    patient: {
                      name: p.name,
                      phone: p.phone,
                      age: p.age,
                      gender: p.gender,
                      ownerUid: matched?.ownerUid || '',
                    },
                  });
                }
              : undefined
          }
        />
      )}

      {activeTab === 'hist' && (
        <HistoryTab
          db={hydratedDb}
          clinic={enrichedClinic}
          onAddRecord={(draft) => setRecordDraft(draft)}
          onToast={onToast}
        />
      )}

      {activeTab === 'stock' && (
        <StockTab
          clinic={enrichedClinic}
          staff={currentStaffMember}
          onUpdateStock={handleUpdateStockAdapter}
          onToast={onToast}
        />
      )}

      {activeTab === 'pay' && (
        <PaymentsTab
          db={hydratedDb}
          clinic={enrichedClinic}
          onReceivePayClick={(t) => setReceiveTarget(t)}
          onMarkUnpaidClick={(t) => setUnpaidTarget(t)}
          onOpenRefundModal={(t) => setRefundTarget(t)}
        />
      )}

      {activeTab === 'labs' && effectiveRole === 'doctor' && (
        <TiedLabsTab
          clinicId={activeClinic.id}
          labs={labs}
          labTests={clinicLabTests}
          labOrders={clinicLabOrders}
          onOpenSendLabTest={(labId) => setSendLabContext({ labId })}
          onToast={onToast}
        />
      )}

      {activeTab === 'staff' && effectiveRole === 'doctor' && (
        <StaffTab
          clinic={enrichedClinic}
          currentStaff={currentStaffMember}
          onAddStaff={async (name, email, role, pin) => {
            await provisionStaffAuthAccount(email, pin, name);
            await addStaffMemberCloud(enrichedClinic, name, email, role);
          }}
          onRemoveStaff={async (staff) => {
            await removeStaffMemberCloud(enrichedClinic, staff);
          }}
          onToast={onToast}
        />
      )}

      {activeTab === 'holidays' && effectiveRole === 'doctor' && (
        <HolidaysTab
          clinic={enrichedClinic}
          onSaveHolidays={async (holidays) => {
            await updateClinicHolidays(activeClinic.id, holidays);
          }}
          onToast={onToast}
        />
      )}

      {activeTab === 'set' && effectiveRole === 'doctor' && (
        <SettingsTab
          db={hydratedDb}
          clinic={enrichedClinic}
          onUpdateClinic={async (patch) => {
            await updateClinicSettings(activeClinic.id, patch);
          }}
          onToast={onToast}
        />
      )}
      </Suspense>

      <Suspense fallback={null}>
        {recordDraft && (
          <RecordFormModal
            context={recordDraft}
            db={hydratedDb}
            staff={currentStaffMember}
            canSendLabTest={effectiveRole === 'doctor' && tiedLabsForClinic.length > 0}
            onClose={() => setRecordDraft(null)}
            onSave={async (record, deductMap, shortCount) => {
              const matchingToken = record.tokenId
                ? clinicTokens.find((t) => t.id === record.tokenId)
                : clinicTokens.find((t) => t.phone === record.phone && t.ownerUid);
              const slotMeta =
                matchingToken && record.tokenId && !matchingToken.emergency
                  ? {
                      clinicId: matchingToken.clinic,
                      date: matchingToken.date,
                      session: matchingToken.session,
                      no: matchingToken.no,
                      doctorId: matchingToken.doctorId,
                    }
                  : undefined;
              try {
                await saveConsultationRecordCloud(
                  { ...record, ownerUid: matchingToken?.ownerUid || '' },
                  clinicStock,
                  deductMap,
                  slotMeta
                );
                onToast(
                  shortCount
                    ? `Saved. ${shortCount} medicine(s) exceeded stock; set to 0.`
                    : slotMeta
                      ? `Consultation saved for Token #${slotMeta.no} — next token notified`
                      : 'Consultation record saved'
                );
              } catch (err) {
                onToast(err instanceof Error ? err.message : 'Failed to save record');
              }
            }}
            onSaveAndSendLab={async (record, deductMap, shortCount, patient) => {
              const matchingToken = record.tokenId
                ? clinicTokens.find((t) => t.id === record.tokenId)
                : clinicTokens.find((t) => t.phone === record.phone && t.ownerUid);
              const slotMeta =
                matchingToken && record.tokenId && !matchingToken.emergency
                  ? {
                      clinicId: matchingToken.clinic,
                      date: matchingToken.date,
                      session: matchingToken.session,
                      no: matchingToken.no,
                      doctorId: matchingToken.doctorId,
                    }
                  : undefined;
              try {
                await saveConsultationRecordCloud(
                  { ...record, ownerUid: matchingToken?.ownerUid || '' },
                  clinicStock,
                  deductMap,
                  slotMeta
                );
                onToast(
                  shortCount
                    ? `Saved (${shortCount} medicine(s) low). Select lab tests to send.`
                    : 'Consultation saved — select lab tests to send'
                );
                setSendLabContext({
                  patient: {
                    name: patient.name,
                    phone: patient.phone,
                    age: patient.age,
                    gender: patient.gender,
                    ownerUid: matchingToken?.ownerUid || '',
                  },
                });
              } catch (err) {
                onToast(err instanceof Error ? err.message : 'Failed to save record');
              }
            }}
            onToast={onToast}
          />
        )}

        {sendLabContext && (
          <SendLabTestModal
            open={Boolean(sendLabContext)}
            context={sendLabContext}
            clinic={enrichedClinic}
            db={hydratedDb}
            tiedLabs={tiedLabsForClinic}
            labTests={clinicLabTests}
            onClose={() => setSendLabContext(null)}
            onToast={onToast}
          />
        )}

        {receiveTarget && (
          <ReceivePayModal
            token={receiveTarget}
            staffName={currentStaffMember.name}
            onClose={() => setReceiveTarget(null)}
            onConfirm={async (tokenId, method: PaymentMethod, txn, staffName) => {
              try {
                await receiveClinicPaymentCloud(tokenId, method, txn, staffName);
                onToast('Marked paid');
              } catch (err) {
                onToast(err instanceof Error ? err.message : 'Update failed');
              }
            }}
          />
        )}

        {unpaidTarget && (
          <MarkUnpaidModal
            token={unpaidTarget}
            onClose={() => setUnpaidTarget(null)}
            onConfirm={async (tokenId) => {
              try {
                await markTokenUnpaidCloud(tokenId);
                onToast('Marked unpaid');
              } catch (err) {
                onToast(err instanceof Error ? err.message : 'Update failed');
              }
            }}
          />
        )}

        {refundTarget && (
          <RefundPayModal
            token={refundTarget}
            clinic={enrichedClinic}
            staffName={currentStaffMember.name}
            clinicRecords={effectiveRole === 'doctor' ? clinicRecords : undefined}
            onClose={() => setRefundTarget(null)}
            onConfirmRefund={async (payload) => {
              await processRefundCloud(payload);
              onToast(
                `Refund of ₹${payload.token.fee} processed via ${payload.method.toUpperCase()} (${payload.refundTxn})`
              );
            }}
            onToast={onToast}
          />
        )}

        {renewModalNode}
      </Suspense>
    </div>
  );
};
