import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarOff, CheckCircle2, FlaskConical, Plus } from 'lucide-react';
import {
  Clinic,
  ClinicDatabase,
  SESS_NAME,
  SESSION_ORDER,
  SessionKey,
  StaffMember,
  TokenBooking,
} from '../../types';
import {
  clinicSlotKey,
  fmtDate,
  formatHolidayRange,
  getClinicDoctors,
  getHolidayForDate,
  inr,
  normalizeDoctorKey,
  today,
  uid,
} from '../../lib/storage';
import {
  buildCancelledNosMap,
  computeEffectiveTokenNo,
  EligibleRepeatVisit,
  findEligibleRepeatVisit,
} from '../../lib/firestoreApi';
import { Modal } from '../ui/Modal';
import { PaymentStatusText, TokenStatusText } from '../ui/StatusText';
import { RecordDraftContext } from '../modals/RecordFormModal';

interface QueueTabProps {
  db: ClinicDatabase;
  clinic: Clinic;
  staff: StaffMember;
  queueDate: string;
  onChangeDate: (d: string) => void;
  onAddWalkIn: (token: TokenBooking) => void;
  onMarkNoShow: (token: TokenBooking) => void;
  onMarkDone: (token: TokenBooking) => void;
  onReceivePayClick: (token: TokenBooking) => void;
  onConsult: (token: TokenBooking, draft: RecordDraftContext) => void;
  onSendLabTest?: (token: TokenBooking) => void;
  onToast: (msg: string) => void;
}

export const QueueTab: React.FC<QueueTabProps> = ({
  db,
  clinic,
  staff,
  queueDate,
  onChangeDate,
  onAddWalkIn,
  onMarkNoShow,
  onMarkDone,
  onReceivePayClick,
  onConsult,
  onSendLabTest,
  onToast,
}) => {
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [isEmergencyMode, setIsEmergencyMode] = useState(false);
  const [wName, setWName] = useState('');
  const [wPhone, setWPhone] = useState('');
  const [wAge, setWAge] = useState('');
  const [wGender, setWGender] = useState('Female');
  const hasAfternoon = Boolean(clinic.afternoon?.trim());
  const defaultSess: SessionKey = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'morning';
    if (hasAfternoon && h < 16) return 'afternoon';
    return h < 15 ? 'morning' : 'evening';
  })();
  const [wSess, setWSess] = useState<SessionKey>(defaultSess);
  const [wReason, setWReason] = useState('');
  const [wInsertAfter, setWInsertAfter] = useState<string>('next');
  const clinicDoctors = useMemo(() => getClinicDoctors(clinic), [clinic]);
  const hasMultipleDoctors = clinicDoctors.length > 1;
  const [doctorFilter, setDoctorFilter] = useState<string>('all');
  const [wDoctorId, setWDoctorId] = useState<string>('primary');

  const repeatDays = typeof clinic.repeatDays === 'number' ? clinic.repeatDays : 7;
  const repeatFee = typeof clinic.repeatFee === 'number' ? clinic.repeatFee : 0;

  const walkinEligibleRepeat: EligibleRepeatVisit | null = useMemo(() => {
    if (isEmergencyMode || repeatDays <= 0 || !/^\d{10}$/.test(wPhone.trim())) return null;
    return findEligibleRepeatVisit({
      clinicId: clinic.id,
      repeatDays,
      bookingDate: today(),
      holidays: clinic.holidays,
      workingDays: clinic.workingDays,
      formPhone: wPhone.trim(),
      userUid: '',
      requireRegisteredMobile: false,
      records: db.records,
      tokens: db.tokens,
    });
  }, [isEmergencyMode, repeatDays, clinic.id, clinic.holidays, clinic.workingDays, wPhone, db.records, db.tokens]);

  const walkinIsRepeat =
    !isEmergencyMode && repeatDays > 0 && Boolean(walkinEligibleRepeat);
  const walkinEffectiveFee = walkinIsRepeat ? repeatFee : clinic.fee;

  const sortTokensWithEmergency = (tokens: TokenBooking[]) => {
    return [...tokens].sort((a, b) => {
      const sessCmp = SESSION_ORDER[a.session] - SESSION_ORDER[b.session];
      if (sessCmp !== 0) return sessCmp;
      const aAnchor = a.emergency ? (a.insertAfterNo ?? 0) : a.no;
      const bAnchor = b.emergency ? (b.insertAfterNo ?? 0) : b.no;
      if (aAnchor !== bAnchor) return aAnchor - bAnchor;
      const aEm = a.emergency ? 1 : 0;
      const bEm = b.emergency ? 1 : 0;
      if (aEm !== bEm) return aEm - bEm;
      if (a.created !== b.created) return a.created - b.created;
      return a.no - b.no;
    });
  };

  const list = useMemo(() => {
    return sortTokensWithEmergency(
      db.tokens.filter((t) => {
        if (t.clinic !== clinic.id || t.date !== queueDate) return false;
        if (!hasMultipleDoctors || doctorFilter === 'all') return true;
        return normalizeDoctorKey(t.doctorId) === normalizeDoctorKey(doctorFilter);
      })
    );
  }, [db.tokens, clinic.id, queueDate, hasMultipleDoctors, doctorFilter]);

  const cancelledNosMap = useMemo(() => buildCancelledNosMap(db.tokens), [db.tokens]);
  const effectiveTokenNo = (t: TokenBooking) =>
    t.emergency
      ? t.no
      : computeEffectiveTokenNo(
          t.no,
          cancelledNosMap[clinicSlotKey(t.clinic, t.date, t.session, t.doctorId)]
        );

  const wDoctorKey = normalizeDoctorKey(wDoctorId);

  const todaySessionRegularTokens = useMemo(() => {
    return db.tokens
      .filter(
        (t) =>
          t.clinic === clinic.id &&
          t.date === today() &&
          t.session === wSess &&
          normalizeDoctorKey(t.doctorId) === wDoctorKey &&
          !t.emergency &&
          t.status !== 'cancelled'
      )
      .sort((a, b) => a.no - b.no);
  }, [db.tokens, clinic.id, wSess, wDoctorKey]);

  const nextEmergencyAnchorNo = useMemo(() => {
    const activeOrSeen = todaySessionRegularTokens.filter(
      (t) => t.status === 'done' || t.status === 'inroom' || t.status === 'noshow'
    );
    return activeOrSeen.length ? activeOrSeen[activeOrSeen.length - 1].no : 0;
  }, [todaySessionRegularTokens]);

  const bookedCount = list.filter((t) => t.status !== 'cancelled').length;
  const waitingCount = list.filter((t) => t.status === 'waiting').length;
  const emergencyWaitingCount = list.filter((t) => t.status === 'waiting' && t.emergency).length;
  const doneCount = list.filter((t) => t.status === 'done').length;
  const collectedSum = list.filter((t) => t.pay === 'paid').reduce((a, t) => a + t.fee, 0);

  const openTokenModal = (emergency: boolean) => {
    setIsEmergencyMode(emergency);
    setWInsertAfter('next');
    setWalkInOpen(true);
  };

  const createWalkIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wName.trim()) return onToast('Enter patient name');
    if (!/^\d{10}$/.test(wPhone.trim())) return onToast('Enter a valid 10-digit mobile number');
    if (!wAge || Number(wAge) < 0 || Number(wAge) > 120) return onToast('Enter a valid age');
    if (!isEmergencyMode) {
      const docUsed = db.tokens.filter(
        (t) =>
          t.clinic === clinic.id &&
          t.date === today() &&
          t.session === wSess &&
          normalizeDoctorKey(t.doctorId) === wDoctorKey &&
          t.status !== 'cancelled'
      ).length;
      if (clinic.max - docUsed <= 0) {
        return onToast('That session is full for this doctor');
      }
    }
    const no =
      db.tokens.filter(
        (t) =>
          t.clinic === clinic.id &&
          t.date === today() &&
          t.session === wSess &&
          normalizeDoctorKey(t.doctorId) === wDoctorKey
      ).length + 1;

    const existingEmergencyCount = db.tokens.filter(
      (t) =>
        t.clinic === clinic.id &&
        t.date === today() &&
        t.session === wSess &&
        normalizeDoctorKey(t.doctorId) === wDoctorKey &&
        t.emergency
    ).length;
    const emergencyLabel = isEmergencyMode ? `E${existingEmergencyCount + 1}` : '';
    const insertAfterNo = isEmergencyMode
      ? wInsertAfter === 'next'
        ? nextEmergencyAnchorNo
        : Number(wInsertAfter) || 0
      : 0;

    const chosenDoc =
      clinicDoctors.find((d) => normalizeDoctorKey(d.id) === wDoctorKey) || clinicDoctors[0];
    const effectiveFee = walkinEffectiveFee;
    const isFree = effectiveFee === 0;

    const token: TokenBooking = {
      id: uid(),
      clinic: clinic.id,
      doctorId: wDoctorKey,
      doctorName: chosenDoc?.name || clinic.doctor,
      name: wName.trim(),
      phone: wPhone.trim(),
      age: Number(wAge),
      gender: wGender,
      reason: wReason.trim(),
      date: today(),
      session: wSess,
      fee: effectiveFee,
      no,
      method: 'cash',
      pay: isFree ? 'paid' : 'pending',
      txn: isFree ? (walkinIsRepeat ? 'REPEAT' : 'FREE') : '',
      status: 'waiting',
      created: Date.now(),
      walkin: true,
      addedBy: staff.name,
      visitType: walkinIsRepeat ? 'repeat' : 'new',
      prevVisitDate: walkinIsRepeat && walkinEligibleRepeat ? walkinEligibleRepeat.visitDate : '',
      repeatRefId: walkinIsRepeat && walkinEligibleRepeat ? walkinEligibleRepeat.refId : undefined,
      repeatRefType: walkinIsRepeat && walkinEligibleRepeat ? walkinEligibleRepeat.refType : undefined,
      emergency: isEmergencyMode,
      emergencyLabel,
      insertAfterNo,
    };
    onAddWalkIn(token);
    onChangeDate(today());
    setWalkInOpen(false);
    setWName('');
    setWPhone('');
    setWAge('');
    setWReason('');
    setWInsertAfter('next');
  };

  return (
    <div className="min-w-0 rounded-xl border border-[#dbe6e6] bg-white p-4 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
        <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">Queue</h2>
        <input
          type="date"
          value={queueDate}
          onChange={(e) => onChangeDate(e.target.value || today())}
          className="rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-1.5 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
        />
        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          <button
            type="button"
            onClick={() => openTokenModal(true)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#c0392b] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9f2d21] sm:flex-none"
          >
            <AlertTriangle className="h-4 w-4" />
            Emergency token
          </button>
          <button
            type="button"
            onClick={() => openTokenModal(false)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0f7b7b] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213] dark:hover:bg-[#3cb6b0] sm:flex-none"
          >
            <Plus className="h-4 w-4" />
            Walk-in token
          </button>
        </div>
      </div>

      {hasMultipleDoctors && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDoctorFilter('all')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              doctorFilter === 'all'
                ? 'border-[#0f7b7b] bg-[#0f7b7b] text-white dark:border-[#2fa59f] dark:bg-[#2fa59f] dark:text-[#081213]'
                : 'border-[#d6e4e4] bg-[#f7fbfb] text-[#566d6f] hover:border-[#0f7b7b]/50 dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#8ea8aa]'
            }`}
          >
            All doctors
          </button>
          {clinicDoctors.map((docItem) => {
            const dk = docItem.id;
            const active = doctorFilter === dk;
            return (
              <button
                key={docItem.id}
                type="button"
                onClick={() => setDoctorFilter(dk)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[#0f7b7b] bg-[#0f7b7b] text-white dark:border-[#2fa59f] dark:bg-[#2fa59f] dark:text-[#081213]'
                    : 'border-[#d6e4e4] bg-[#f7fbfb] text-[#566d6f] hover:border-[#0f7b7b]/50 dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#8ea8aa]'
                }`}
              >
                {docItem.name}
              </button>
            );
          })}
        </div>
      )}

      {(() => {
        const hit = getHolidayForDate(clinic, queueDate);
        if (!hit) return null;
        return (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#e6b355]/60 bg-[#fef3e0] px-4 py-3 text-xs text-[#7c4d0f] dark:border-[#e6b355]/40 dark:bg-[#2c2414] dark:text-[#f2d089]">
            <CalendarOff className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Clinic marked closed on {formatHolidayRange(hit)}</strong>
              {hit.note ? ` — ${hit.note}` : ''}. New patient online bookings are blocked for these dates.
            </span>
          </div>
        );
      })()}

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <div className="min-w-0 border-t-2 border-[#0f7b7b]/40 bg-[#f4f8f8] px-3 py-2.5 dark:border-[#3cb6b0]/40 dark:bg-[#192b2d] sm:px-3.5">
          <div className="break-words font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1] sm:text-2xl">
            {bookedCount}
          </div>
          <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Booked</div>
        </div>
        <div className="min-w-0 border-t-2 border-[#0f7b7b]/40 bg-[#f4f8f8] px-3 py-2.5 dark:border-[#3cb6b0]/40 dark:bg-[#192b2d] sm:px-3.5">
          <div className="break-words font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1] sm:text-2xl">
            {waitingCount}
          </div>
          <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
            Waiting
            {emergencyWaitingCount > 0 && (
              <span className="ml-1 font-semibold text-[#c0392b] dark:text-[#ef7a6f]">
                ({emergencyWaitingCount} emergency)
              </span>
            )}
          </div>
        </div>
        <div className="min-w-0 border-t-2 border-[#1b8a4b]/50 bg-[#f4f8f8] px-3 py-2.5 dark:border-[#52cc86]/40 dark:bg-[#192b2d] sm:px-3.5">
          <div className="break-words font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1] sm:text-2xl">
            {doneCount}
          </div>
          <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Seen</div>
        </div>
        <div className="min-w-0 border-t-2 border-[#0f7b7b]/40 bg-[#f4f8f8] px-3 py-2.5 dark:border-[#3cb6b0]/40 dark:bg-[#192b2d] sm:px-3.5">
          <div className="break-words font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1] sm:text-2xl">
            {inr(collectedSum)}
          </div>
          <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Collected</div>
        </div>
      </div>

      {list.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#566d6f] dark:text-[#8ea8aa]">
          No tokens scheduled for {fmtDate(queueDate)}.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#dbe6e6] text-xs font-semibold text-[#566d6f] dark:border-[#24393b] dark:text-[#8ea8aa]">
                <th className="py-2 pr-3 font-medium">Token</th>
                <th className="py-2 pr-3 font-medium">Patient</th>
                <th className="py-2 pr-3 font-medium">Reason</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 font-medium">Payment</th>
                <th className="py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.map((t) => (
                <tr
                  key={t.id}
                  className={`border-b border-[#edf3f3] last:border-b-0 dark:border-[#1e3133] ${
                    t.emergency
                      ? 'border-l-4 border-l-[#c0392b] bg-[#fdecea]/70 hover:bg-[#fdecea] dark:border-l-[#ef7a6f] dark:bg-[#2c1918]/75 dark:hover:bg-[#331d1c]'
                      : 'hover:bg-[#f7fbfb] dark:hover:bg-[#17282a]'
                  }`}
                >
                  <td className="py-3 pr-3 align-top">
                    <div
                      className={`font-mono font-bold tabular-nums ${
                        t.emergency
                          ? 'text-[#b02a1d] dark:text-[#f59a91]'
                          : 'text-[#0a5c5c] dark:text-[#5ccbc6]'
                      }`}
                    >
                      {t.emergency ? t.emergencyLabel || `E` : `#${effectiveTokenNo(t)}`}
                    </div>
                    <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                      {SESS_NAME[t.session]}
                    </div>
                    {hasMultipleDoctors && (
                      <div className="mt-0.5 truncate max-w-[130px] text-[11px] font-medium text-[#0a5c5c] dark:text-[#5ccbc6]">
                        {t.doctorName || clinic.doctor}
                      </div>
                    )}
                    {t.emergency && (
                      <div className="mt-0.5 text-xs font-bold uppercase tracking-wide text-[#b02a1d] dark:text-[#f59a91]">
                        Emergency
                      </div>
                    )}
                    {!t.emergency && t.visitType === 'repeat' && (
                      <div className="mt-0.5 inline-block rounded bg-[#dff5f4] px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#085c5c] dark:bg-[#173a3c] dark:text-[#66e0da]">
                        Repeat Token
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-3 align-top">
                    <div className="font-semibold text-[#12292b] dark:text-[#e6f1f1]">{t.name}</div>
                    <div className="text-xs text-[#566d6f] tabular-nums dark:text-[#8ea8aa]">
                      {Number(t.age) > 0 || t.phone ? (
                        <>
                          {Number(t.age) > 0 ? `${t.age} y` : ''}
                          {Number(t.age) > 0 && t.gender ? ` · ${t.gender}` : Number(t.age) === 0 && t.gender && t.gender !== 'Other' ? t.gender : ''}
                          {t.phone ? (
                            <>
                              {(Number(t.age) > 0 || (t.gender && t.gender !== 'Other')) ? ' · ' : ''}
                              <span className="font-mono">{t.phone}</span>
                            </>
                          ) : null}
                        </>
                      ) : (
                        'Quick booking'
                      )}
                    </div>
                  </td>
                  <td className="py-3 pr-3 align-top text-[#395254] dark:text-[#b6cbcd]">
                    {t.reason || '—'}
                  </td>
                  <td className="py-3 pr-3 align-top">
                    <TokenStatusText status={t.status} />
                  </td>
                  <td className="py-3 pr-3 align-top">
                    <div>
                      <PaymentStatusText token={t} />
                    </div>
                    {t.pay !== 'paid' &&
                      t.status !== 'cancelled' &&
                      (staff.role === 'doctor' || staff.role === 'clinic_admin') && (
                      <button
                        type="button"
                        onClick={() => onReceivePayClick(t)}
                        className="mt-1 rounded-md border border-[#0f7b7b] px-2 py-0.5 text-xs font-medium text-[#0f7b7b] hover:bg-[#e6f4f3] dark:border-[#3cb6b0] dark:text-[#5ccbc6] dark:hover:bg-[#193031]"
                      >
                        Received at clinic
                      </button>
                    )}
                  </td>
                  <td className="py-3 text-right align-top">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {(t.status === 'waiting' || t.status === 'inroom') && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onConsult(t, {
                                clinic: t.clinic,
                                phone: t.phone,
                                name: t.name,
                                age: t.age,
                                gender: t.gender,
                                reason: t.reason,
                                tokenId: t.id,
                                date: t.date,
                              })
                            }
                            className="whitespace-nowrap rounded-md bg-[#0f7b7b] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213] dark:hover:bg-[#3cb6b0]"
                          >
                            {staff.role === 'doctor' || staff.role === 'clinic_admin'
                              ? t.status === 'inroom'
                                ? 'Resume'
                                : 'Consult'
                              : 'Add treatment'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onMarkDone(t)}
                            className="whitespace-nowrap rounded-md border border-[#1b8a4b]/60 px-2.5 py-1.5 text-xs font-semibold text-[#1b8a4b] hover:bg-[#1b8a4b]/10 dark:text-[#52cc86]"
                            title="Mark consulted & notify next token"
                          >
                            Done
                          </button>
                          <button
                            type="button"
                            onClick={() => onMarkNoShow(t)}
                            className="whitespace-nowrap rounded-md border border-[#c0392b]/60 px-2.5 py-1.5 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                          >
                            No-show
                          </button>
                        </>
                      )}
                      {(staff.role === 'doctor' || staff.role === 'clinic_admin') &&
                        onSendLabTest &&
                        (t.status === 'done' || t.status === 'inroom') && (
                          <button
                            type="button"
                            onClick={() => onSendLabTest(t)}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#0f7b7b] px-2.5 py-1.5 text-xs font-semibold text-[#0a5c5c] hover:bg-[#e6f4f3] dark:border-[#3cb6b0] dark:text-[#5ccbc6] dark:hover:bg-[#193031]"
                          >
                            <FlaskConical className="h-3.5 w-3.5" />
                            Lab test
                          </button>
                        )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={walkInOpen}
        onClose={() => setWalkInOpen(false)}
        title={
          isEmergencyMode
            ? `Emergency token · ${clinic.name}`
            : `Walk-in token · ${clinic.name}`
        }
        subtitle={
          isEmergencyMode
            ? `Priority insertion for today, ${fmtDate(today())}. Existing patient token numbers stay unchanged.`
            : `For today, ${fmtDate(today())}. Fee ${walkinEffectiveFee === 0 ? 'Free' : inr(walkinEffectiveFee)}${
                walkinIsRepeat ? ' (Repeat follow-up)' : ' is collected by the cashier'
              }.`
        }
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={createWalkIn} className="space-y-3">
          {isEmergencyMode && (
            <div className="rounded-lg border border-[#c0392b]/35 bg-[#fdecea] p-3 dark:border-[#ef7a6f]/35 dark:bg-[#2c1918]">
              <label
                htmlFor="em-position"
                className="mb-1 block text-xs font-bold text-[#9b2c20] dark:text-[#f5a9a2]"
              >
                Insert position in queue
              </label>
              <select
                id="em-position"
                value={wInsertAfter}
                onChange={(e) => setWInsertAfter(e.target.value)}
                className="w-full rounded-lg border border-[#c0392b]/40 bg-white px-3 py-2 text-sm font-medium text-[#12292b] dark:border-[#ef7a6f]/40 dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              >
                <option value="next">
                  Next up (urgent)
                  {nextEmergencyAnchorNo > 0 ? ` — right after #${nextEmergencyAnchorNo}` : ' — front of queue'}
                </option>
                <option value="0">Very front of session (before #1)</option>
                {todaySessionRegularTokens.map((t) => (
                  <option key={t.id} value={String(t.no)}>
                    After #{effectiveTokenNo(t)} — {t.name} ({t.status === 'inroom' ? 'In room' : t.status})
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-[#8f2419] dark:text-[#f2bbb5]">
                Emergency tokens can be added even when the session cap is full.
              </p>
            </div>
          )}
          {hasMultipleDoctors && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Doctor
              </label>
              <select
                value={wDoctorId}
                onChange={(e) => setWDoctorId(e.target.value)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              >
                {clinicDoctors.map((docItem) => (
                  <option key={docItem.id} value={docItem.id}>
                    {docItem.name}
                    {docItem.spec ? ` — ${docItem.spec}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Patient name
              </label>
              <input
                type="text"
                autoComplete="off"
                value={wName}
                onChange={(e) => setWName(e.target.value)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Mobile number
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={wPhone}
                onChange={(e) => setWPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Age
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={wAge}
                onChange={(e) => setWAge(e.target.value)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Gender
              </label>
              <select
                value={wGender}
                onChange={(e) => setWGender(e.target.value)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              >
                <option>Female</option>
                <option>Male</option>
                <option>Other</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Session
              </label>
              <select
                value={wSess}
                onChange={(e) => setWSess(e.target.value as SessionKey)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              >
                <option value="morning">Morning</option>
                {hasAfternoon && <option value="afternoon">Afternoon</option>}
                <option value="evening">Evening</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
              Reason for visit
            </label>
            <textarea
              rows={2}
              value={wReason}
              onChange={(e) => setWReason(e.target.value)}
              className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
            />
          </div>

          {!isEmergencyMode && walkinEligibleRepeat && (
            <div className="flex items-start gap-2.5 rounded-lg border border-[#0f7b7b]/35 bg-[#e6f4f3] px-3 py-2 text-xs text-[#0b4b54] dark:border-[#3cb6b0]/35 dark:bg-[#173638] dark:text-[#b6e4e8]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0f7b7b] dark:text-[#5ccbc6]" />
              <span>
                <strong>Repeat Token applied</strong> from visit on{' '}
                <strong className="tabular-nums">{fmtDate(walkinEligibleRepeat.visitDate)}</strong>{' '}
                (valid till <strong className="tabular-nums">{fmtDate(walkinEligibleRepeat.validTill)}</strong>
                {walkinEligibleRepeat.skippedClosedDays > 0
                  ? ` · ${walkinEligibleRepeat.skippedClosedDays} closed day${walkinEligibleRepeat.skippedClosedDays === 1 ? '' : 's'} excluded`
                  : ''}{' '}
                · Fee{' '}
                <strong>{repeatFee === 0 ? 'Free' : inr(repeatFee)}</strong>).
              </span>
            </div>
          )}

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className={`rounded-lg px-5 py-2.5 text-sm font-semibold text-white transition-colors ${
                isEmergencyMode
                  ? 'bg-[#c0392b] hover:bg-[#9f2d21]'
                  : 'bg-[#0f7b7b] hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213] dark:hover:bg-[#3cb6b0]'
              }`}
            >
              {isEmergencyMode ? 'Issue emergency token' : 'Create token'}
            </button>
            <button
              type="button"
              onClick={() => setWalkInOpen(false)}
              className="rounded-lg border border-[#d6e4e4] px-4 py-2.5 text-sm font-medium text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd] dark:hover:bg-[#1c2e30]"
            >
              Cancel
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
