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
  tabsForRole,
  TokenBooking,
} from '../types';
import {
  clinicLabel,
  clinicSlotKey,
  daysLeft,
  fmtDate,
  getClinicDoctors,
  isClinicActive,
  isDoctorOnDuty,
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
  bookTokenTransaction,
  buildCancelledNosMap,
  CloudClinic,
  computeEffectiveTokenNo,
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
  updateDoctorDutyCloud,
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
const RatingsTab = lazy(() =>
  import('./doctor/RatingsTab').then((m) => ({ default: m.RatingsTab }))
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
  const [clinicStaff, setClinicStaff] = useState<StaffMember[]>([]);
  const [clinicLabTests, setClinicLabTests] = useState<ClinicLabTest[]>([]);
  const [clinicLabOrders, setClinicLabOrders] = useState<LabTestOrder[]>([]);

  const [recordDraft, setRecordDraft] = useState<RecordDraftContext | null>(null);
  const [sendLabContext, setSendLabContext] = useState<SendLabTestContext | null>(null);
  const [receiveTarget, setReceiveTarget] = useState<TokenBooking | null>(null);
  const [unpaidTarget, setUnpaidTarget] = useState<TokenBooking | null>(null);
  const [refundTarget, setRefundTarget] = useState<TokenBooking | null>(null);
  const [renewOpen, setRenewOpen] = useState(false);
  const [dutyBusy, setDutyBusy] = useState(false);
  const [selectedDutyDoctorId, setSelectedDutyDoctorId] = useState<string>('');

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
    if (isAdmin) return 'clinic_admin';
    return 'rec1';
  }, [activeClinic, user, userEmail, isAdmin]);

  const isClinicAdmin = Boolean(
    activeClinic &&
      user &&
      (isAdmin ||
        effectiveRole === 'clinic_admin' ||
        (effectiveRole === 'doctor' &&
          (activeClinic.ownerEmail || '').toLowerCase() === userEmail))
  );

  const isClinicalLead = isClinicAdmin || effectiveRole === 'doctor';
  const isQueueStaff = effectiveRole !== 'cashier';

  // Live Firestore subscriptions scoped strictly to active clinic
  useEffect(() => {
    if (!user || !activeClinic) {
      setClinicTokens([]);
      setClinicRecords([]);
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
          Sign in with your clinic mobile number and password to manage the live queue, consultations, doctors, staff, or payments.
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
            Ask your clinic administrator or the App Admin to add your mobile number to a clinic's staff list.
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

  const canRenewViaUpi = isClinicAdmin;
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
    stock: [],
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

  const allowedTabs = tabsForRole(effectiveRole, isClinicAdmin);
  const activeTab: DoctorTab = allowedTabs.some(([id]) => id === dtab) ? dtab : allowedTabs[0][0];
  const left = daysLeft(activeClinic);
  const tiedLabsForClinic = labs.filter(
    (l) => isLabActive(l) && l.tiedClinicIds.includes(activeClinic.id)
  );

  const clinicDoctorsList = getClinicDoctors(enrichedClinic);
  const matchedOwnDoctor = clinicDoctorsList.find(
    (d) => d.name.trim().toLowerCase() === currentStaffMember.name.trim().toLowerCase()
  );
  const activeDutyDoctor =
    (isClinicAdmin &&
      selectedDutyDoctorId &&
      clinicDoctorsList.find((d) => d.id === selectedDutyDoctorId)) ||
    matchedOwnDoctor ||
    clinicDoctorsList[0] ||
    null;
  const activeDoctorDutyOn = activeDutyDoctor
    ? isDoctorOnDuty(enrichedClinic, activeDutyDoctor.id)
    : false;
  const showDutySelector =
    isClinicalLead && clinicDoctorsList.length > 1 && (isClinicAdmin || !matchedOwnDoctor);

  const handleToggleDuty = async () => {
    if (!activeDutyDoctor || dutyBusy) return;
    const nextOn = !activeDoctorDutyOn;
    setDutyBusy(true);
    try {
      await updateDoctorDutyCloud(
        activeClinic.id,
        activeClinic.doctorDuty,
        activeDutyDoctor.id,
        nextOn
      );
      onToast(
        nextOn
          ? `Duty ON — patients now see ${activeDutyDoctor.name} is In clinic`
          : `Duty OFF — patients now see ${activeDutyDoctor.name} is Out`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update duty status');
    } finally {
      setDutyBusy(false);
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

        <div className="flex flex-wrap items-center gap-2.5">
          {isClinicalLead && activeDutyDoctor && (
            <div className="flex flex-wrap items-center gap-2">
              {showDutySelector && (
                <select
                  aria-label="Select doctor for duty status"
                  value={activeDutyDoctor.id}
                  onChange={(e) => setSelectedDutyDoctorId(e.target.value)}
                  className="max-w-[160px] rounded-lg border border-[#d6e4e4] bg-white px-2 py-1.5 text-xs font-semibold text-[#12292b] dark:border-[#294043] dark:bg-[#142224] dark:text-[#e6f1f1]"
                >
                  {clinicDoctorsList.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={dutyBusy}
                onClick={handleToggleDuty}
                aria-pressed={activeDoctorDutyOn}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-extrabold tracking-wide text-white shadow-sm transition-all active:scale-[0.98] disabled:opacity-60 ${
                  activeDoctorDutyOn
                    ? 'border-[#15803d] bg-[#16a34a] hover:bg-[#15803d] shadow-[0_4px_12px_-2px_rgba(22,163,74,0.45)]'
                    : 'border-[#b91c1c] bg-[#dc2626] hover:bg-[#b91c1c] shadow-[0_4px_12px_-2px_rgba(220,38,38,0.45)]'
                }`}
                title={
                  activeDoctorDutyOn
                    ? 'Click to turn Duty Off (shows Doctor Out to patients)'
                    : 'Click to turn Duty On (shows Doctor In to patients)'
                }
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full bg-white ${
                    activeDoctorDutyOn ? 'animate-pulse' : 'opacity-90'
                  }`}
                />
                <span>{dutyBusy ? 'Updating…' : activeDoctorDutyOn ? 'Duty On' : 'Duty Off'}</span>
              </button>
            </div>
          )}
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
            isClinicalLead && tiedLabsForClinic.length > 0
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
            isClinicalLead && tiedLabsForClinic.length > 0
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

      {activeTab === 'pay' && (
        <PaymentsTab
          db={hydratedDb}
          clinic={enrichedClinic}
          onReceivePayClick={(t) => setReceiveTarget(t)}
          onMarkUnpaidClick={(t) => setUnpaidTarget(t)}
          onOpenRefundModal={(t) => setRefundTarget(t)}
        />
      )}

      {activeTab === 'labs' && isClinicalLead && (
        <TiedLabsTab
          clinicId={activeClinic.id}
          labs={labs}
          labTests={clinicLabTests}
          labOrders={clinicLabOrders}
          onOpenSendLabTest={(labId) => setSendLabContext({ labId })}
          onToast={onToast}
        />
      )}

      {activeTab === 'ratings' && isClinicalLead && (
        <RatingsTab clinic={enrichedClinic} onToast={onToast} />
      )}

      {activeTab === 'staff' && isClinicAdmin && (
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

      {activeTab === 'holidays' && isClinicAdmin && (
        <HolidaysTab
          clinic={enrichedClinic}
          onSaveHolidays={async (holidays) => {
            await updateClinicHolidays(activeClinic.id, holidays);
          }}
          onToast={onToast}
        />
      )}

      {activeTab === 'set' && isClinicAdmin && (
        <SettingsTab
          db={hydratedDb}
          clinic={enrichedClinic}
          onUpdateClinic={async ({ doctorLogins, ...clinicPatch }) => {
            await updateClinicSettings(activeClinic.id, clinicPatch);
            if (doctorLogins && doctorLogins.length > 0) {
              const runningRoles: Record<string, StaffRole> = {
                ...(enrichedClinic.staffRoles || {}),
              };
              for (const login of doctorLogins) {
                const emailLower = login.authEmail.trim().toLowerCase();
                if (runningRoles[emailLower] === 'clinic_admin') {
                  throw new Error(
                    `${authEmailToDisplay(emailLower)} is already the Clinic Administrator. Use a separate mobile number for this doctor login.`
                  );
                }
                await provisionStaffAuthAccount(login.authEmail, login.pin, login.name);
                const alreadyExists =
                  emailLower in runningRoles ||
                  enrichedClinic.staff.some(
                    (s) => (s.email || '').trim().toLowerCase() === emailLower
                  );
                if (!alreadyExists) {
                  await addStaffMemberCloud(
                    { ...enrichedClinic, staffRoles: runningRoles },
                    login.name,
                    emailLower,
                    'doctor'
                  );
                  runningRoles[emailLower] = 'doctor';
                }
              }
            }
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
            canSendLabTest={isClinicalLead && tiedLabsForClinic.length > 0}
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
                  [],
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
                  [],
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
            clinicRecords={isClinicalLead ? clinicRecords : undefined}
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
