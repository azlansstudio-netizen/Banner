import React from 'react';
import {
  BellRing,
  Check,
  Clock,
  Hourglass,
  MapPin,
  Printer,
  Repeat,
  Users,
  XCircle,
} from 'lucide-react';
import { Clinic, SESS_NAME, TokenBooking } from '../types';
import { fmtDate, getClinicDoctors, inr, isDoctorOnDuty, normalizeDoctorKey, today } from '../lib/storage';
import { computeEffectiveTokenNo } from '../lib/firestoreApi';
import { DoctorAvatar } from './ui/DoctorAvatar';
import { DoctorDutyBadge } from './ui/DoctorDutyBadge';

export interface LiveSlotProgress {
  currentNo: number;
  lastDoneNo: number;
  cancelledNos: number[];
  nextNo: number;
  bookedCount: number;
}

interface WaitingQueueCardProps {
  token: TokenBooking;
  clinic: Clinic;
  progress?: LiveSlotProgress;
  onViewSlip: (tokenWithEffNo: TokenBooking) => void;
  onCancel: (token: TokenBooking) => void;
}

const pad2 = (n: number): string => String(Math.max(0, Math.round(n))).padStart(2, '0');

/**
 * Custom crisp SVG illustration of doctor & patient consultation styled strictly
 * in DVG Doctors' teal, turquoise, aqua, white, and warm-coral accent palette.
 */
const TealConsultationIllustration: React.FC = () => (
  <svg
    viewBox="0 0 156 96"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className="h-[74px] w-[118px] shrink-0 select-none sm:h-[88px] sm:w-[144px]"
  >
    {/* Soft clinic backdrop card glow */}
    <rect x="18" y="8" width="128" height="72" rx="14" fill="#FFFFFF" fillOpacity="0.28" />
    <rect x="26" y="15" width="32" height="22" rx="4" fill="#B7EFEA" fillOpacity="0.7" />
    <path d="M42 21V31M37 26H47" stroke="#0B848E" strokeWidth="2.2" strokeLinecap="round" />

    {/* Doctor chair */}
    <rect x="114" y="34" width="22" height="34" rx="7" fill="#0B5661" />

    {/* Doctor figure */}
    <circle cx="107" cy="25" r="11" fill="#FFE0C4" />
    {/* Hair */}
    <path
      d="M96 24C96 16.5 101.5 12.5 107.5 12.5C113.5 12.5 118 16.8 118 23.5C115 20.5 110.5 19.5 105.5 20C101.5 20.4 98.5 22 96 24Z"
      fill="#073E49"
    />
    {/* Glasses */}
    <rect x="98.5" y="22.5" width="6.2" height="4.4" rx="1.6" stroke="#073E49" strokeWidth="1.2" />
    <rect x="106.5" y="22.5" width="6.2" height="4.4" rx="1.6" stroke="#073E49" strokeWidth="1.2" />
    <path d="M104.7 24.6H106.5" stroke="#073E49" strokeWidth="1.1" />
    {/* Smile */}
    <path d="M104.2 30.2C105.5 31.4 108 31.4 109.4 30.2" stroke="#C76E50" strokeWidth="1.2" strokeLinecap="round" />

    {/* Doctor white coat & teal tie/shirt */}
    <path
      d="M87 68C87 48 94 38 107 38C120 38 126 48 126 68H87Z"
      fill="#FFFFFF"
      stroke="#CBECE9"
      strokeWidth="1.2"
    />
    <path d="M102.5 38.5L107 52L111.5 38.5Z" fill="#0E98A1" />
    {/* Stethoscope in teal */}
    <path
      d="M99 40C97 48 101 55 107 55C113 55 116 48 114 40"
      stroke="#086972"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <circle cx="100" cy="56" r="2.6" fill="#17C9BE" stroke="#086972" strokeWidth="1.2" />
    {/* Doctor forearm writing on prescription pad */}
    <path d="M90 48L77 62" stroke="#FFFFFF" strokeWidth="8" strokeLinecap="round" />
    <circle cx="76" cy="63" r="3.6" fill="#FFE0C4" />

    {/* Consultation desk */}
    <rect x="46" y="64" width="94" height="8" rx="4" fill="#D9A87E" />
    <rect x="52" y="72" width="82" height="14" rx="3" fill="#C48E62" />
    {/* Prescription pad & teal pen */}
    <rect x="66" y="60.5" width="22" height="4" rx="1.2" fill="#FFFFFF" stroke="#BBE8E4" strokeWidth="0.9" />
    <rect x="97" y="57" width="8" height="7" rx="1.5" fill="#14B8B4" />

    {/* Patient seated on left (teal shirt matching app theme) */}
    <circle cx="38" cy="36" r="10.2" fill="#E8B896" />
    <path
      d="M27.5 35.5C27.5 27.8 33 23.8 39 24C44.5 24.2 48.2 28.5 48.2 35C44.2 31.2 33 31 27.5 35.5Z"
      fill="#083B46"
    />
    {/* Patient shoulders/back */}
    <path
      d="M17 75C17 55 24.5 47 37.5 47C50.5 47 57 55 58 75H17Z"
      fill="#0B8B94"
    />
    <path d="M23 55C28 50 45 50 51 55" stroke="#31DBD0" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.65" />
    {/* Patient chair */}
    <path d="M18 68H50V86H44V74H24V86H18V68Z" fill="#074F5B" />
  </svg>
);

export const WaitingQueueCard: React.FC<WaitingQueueCardProps> = ({
  token,
  clinic,
  progress,
  onViewSlip,
  onCancel,
}) => {
  const cancelledNos = progress?.cancelledNos || [];
  const rawCurrent = progress?.currentNo || 0;
  const rawLastDone = progress?.lastDoneNo || 0;
  const myEffNo = token.emergency
    ? token.no
    : computeEffectiveTokenNo(token.no, cancelledNos);
  const effCurrentNo = computeEffectiveTokenNo(rawCurrent, cancelledNos);
  const effLastDoneNo = computeEffectiveTokenNo(rawLastDone, cancelledNos);

  const isToday = token.date === today();
  const isCalled =
    token.status === 'inroom' ||
    (isToday && rawCurrent > 0 && rawCurrent === token.no);
  const isNextUp =
    !isCalled &&
    token.status === 'waiting' &&
    myEffNo > 1 &&
    Boolean(progress && effLastDoneNo >= myEffNo - 1);

  // Compute all active waiting slots in this session after currently-serving / last-done
  const maxRawIssued = Math.max((progress?.nextNo || 1) - 1, token.no);
  const cursorRaw = Math.max(rawCurrent, rawLastDone);

  interface QueueSlotRow {
    rawNo: number;
    effNo: number;
    label: string;
    isMine: boolean;
    statusLabel: 'In Room' | 'Next Up' | 'Waiting';
  }

  const upcomingRows: QueueSlotRow[] = [];
  for (let r = cursorRaw + 1; r <= maxRawIssued; r += 1) {
    if (cancelledNos.includes(r)) continue;
    const eff = computeEffectiveTokenNo(r, cancelledNos);
    const isMine = !token.emergency && r === token.no;
    upcomingRows.push({
      rawNo: r,
      effNo: eff,
      label: pad2(eff),
      isMine,
      statusLabel:
        upcomingRows.length === 0 && rawLastDone > 0 && rawCurrent === 0
          ? 'Next Up'
          : 'Waiting',
    });
  }

  // If the patient holds an emergency token (which sits outside sequential numbering), ensure their card row appears
  if (token.emergency && token.status === 'waiting') {
    upcomingRows.unshift({
      rawNo: token.no,
      effNo: token.no,
      label: token.emergencyLabel || 'E',
      isMine: true,
      statusLabel: 'Next Up',
    });
  }

  const totalWaiting = upcomingRows.length;
  const myIndex = upcomingRows.findIndex((r) => r.isMine);
  const tokensAhead =
    isCalled ? 0 : myIndex >= 0 ? myIndex : Math.max(0, myEffNo - Math.max(effCurrentNo, effLastDoneNo) - 1);

  // Build visible preview list (up to 6 rows; always include patient's own row cleanly)
  const MAX_VISIBLE_ROWS = 5;
  let visibleRows = upcomingRows.slice(0, MAX_VISIBLE_ROWS);
  let skippedBeforeMine = 0;
  if (myIndex >= MAX_VISIBLE_ROWS) {
    visibleRows = upcomingRows.slice(0, MAX_VISIBLE_ROWS - 1);
    skippedBeforeMine = myIndex - (MAX_VISIBLE_ROWS - 1);
    visibleRows.push(upcomingRows[myIndex]);
  }
  const hiddenTrailing = Math.max(
    0,
    upcomingRows.length - (myIndex >= MAX_VISIBLE_ROWS ? myIndex + 1 : visibleRows.length)
  );

  // Hero "Currently Serving" display
  const servingDisplay =
    rawCurrent > 0
      ? pad2(effCurrentNo)
      : isCalled
        ? token.emergency
          ? token.emergencyLabel || 'E'
          : pad2(myEffNo)
        : rawLastDone > 0
          ? pad2(effLastDoneNo)
          : '--';

  const servingSublabel =
    rawCurrent > 0 || isCalled
      ? 'In consultation'
      : rawLastDone > 0
        ? 'Last consulted'
        : isToday
          ? 'Starting soon'
          : fmtDate(token.date);

  const locationLine = [clinic.city, fmtDate(token.date), SESS_NAME[token.session]]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className="card-3d relative overflow-hidden rounded-3xl p-3.5 sm:p-5">
      {/* Subtle ambient teal top sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -right-16 h-48 w-48 rounded-full bg-[#1ad4c4]/12 blur-2xl dark:bg-[#1ad4c4]/8"
      />

      <div className="relative space-y-3.5 sm:space-y-4">
        {/* 1. Clinic Identity + Waiting Queue Card */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d6eceb] bg-white/95 p-3 shadow-[0_6px_18px_rgba(9,102,107,0.08),inset_0_1px_0_rgba(255,255,255,0.95)] dark:border-[#244346] dark:bg-[#112224] dark:shadow-[0_6px_18px_rgba(0,0,0,0.28)] sm:px-4 sm:py-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <DoctorAvatar
              name={token.doctorName || clinic.doctor}
              image={(() => {
                const dk = normalizeDoctorKey(token.doctorId);
                const docMatch = dk
                  ? getClinicDoctors(clinic).find((d) => normalizeDoctorKey(d.id) === dk)
                  : null;
                return docMatch?.doctorImage || clinic.doctorImage;
              })()}
              sizeClass="h-12 w-12 sm:h-14 sm:w-14 ring-2 ring-[#11b5b3]/35 shadow-sm"
            />
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-extrabold tracking-tight text-[#0d2a2d] dark:text-[#eaf5f5] sm:text-lg">
                {clinic.name}
              </h2>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-[#47676a] dark:text-[#96b6b8]">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#0b8b94] dark:text-[#5ccbc6]" />
                <span className="truncate">{locationLine}</span>
              </div>
              {(token.doctorName || clinic.doctor) && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-[11px] font-semibold text-[#0a6b72] dark:text-[#68dcd5]">
                    {token.doctorName || clinic.doctor}
                  </span>
                  <DoctorDutyBadge onDuty={isDoctorOnDuty(clinic, token.doctorId)} />
                </div>
              )}
            </div>
          </div>

          <div className="hidden h-10 w-px bg-[#d6eceb] dark:bg-[#234144] sm:block" />

          <div className="flex items-center gap-2.5 rounded-xl bg-[#eef9f8] px-3 py-2 ring-1 ring-[#bde5e2] dark:bg-[#163134] dark:ring-[#275155]">
            <Users className="h-5 w-5 shrink-0 text-[#0b8b94] dark:text-[#5ccbc6]" />
            <div className="text-left">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0a5c61] dark:text-[#74efe7]">
                <span>Waiting Queue</span>
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 animate-pulse rounded-full bg-[#17c9be]"
                />
              </div>
              <div className="font-mono text-[11px] font-bold text-[#3f6467] tabular-nums dark:text-[#9ec5c7]">
                Your Token {token.emergency ? token.emergencyLabel || 'E' : `#${pad2(myEffNo)}`}
              </div>
            </div>
          </div>
        </div>

        {/* 2. Hero "Currently Serving" Card */}
        <div className="relative overflow-hidden rounded-2xl border border-[#96dbd5]/75 bg-gradient-to-br from-[#e9fbf9] via-[#d3f4f0] to-[#bcece6] px-4 py-3 shadow-[0_10px_24px_rgba(9,115,120,0.12),inset_0_1px_0_rgba(255,255,255,0.85)] dark:border-[#2a5c60] dark:from-[#0e292c] dark:via-[#123337] dark:to-[#164044] dark:shadow-[0_10px_24px_rgba(0,0,0,0.34)] sm:px-5 sm:py-3.5">
          <div className="flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex min-w-0 items-center gap-3 sm:gap-5">
              <div className="shrink-0">
                <div className="font-display text-sm font-extrabold leading-tight text-[#073a40] dark:text-[#cbf7f3] sm:text-lg">
                  Currently
                  <br />
                  Serving
                </div>
                <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-[#0b7b83] dark:text-[#66dfd8]">
                  {servingSublabel}
                </div>
              </div>

              <div className="h-14 w-[2px] shrink-0 rounded-full bg-[#0b848e]/28 dark:bg-[#5ccbc6]/30" />

              <div className="font-display text-4xl font-black tracking-tight text-[#05363c] tabular-nums drop-shadow-[0_2px_4px_rgba(255,255,255,0.75)] dark:text-[#7df4eb] dark:drop-shadow-none sm:text-5xl">
                {servingDisplay}
              </div>
            </div>

            <TealConsultationIllustration />
          </div>
        </div>

        {/* 3. Status Strip ("Please Wait for Your Token Number...") */}
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_3px_10px_rgba(9,92,98,0.06)] sm:px-4 sm:py-3 ${
            isCalled
              ? 'border-[#57c995] bg-gradient-to-r from-[#e2f8ea] to-[#ecfbf1] dark:border-[#2e744c] dark:from-[#123120] dark:to-[#163b26]'
              : 'border-[#c3e6e4] bg-gradient-to-r from-[#edf9f8] to-[#e2f5f4] dark:border-[#24494c] dark:from-[#102628] dark:to-[#132e31]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                isCalled
                  ? 'bg-[#1b8a4b] text-white'
                  : 'bg-[#d0f1ee] text-[#096d73] dark:bg-[#193c40] dark:text-[#66dfd8]'
              }`}
            >
              {isCalled || isNextUp ? (
                <BellRing className="h-4 w-4" />
              ) : (
                <Hourglass className="h-4 w-4" />
              )}
            </div>
            <span
              className={`truncate text-xs font-bold sm:text-sm ${
                isCalled
                  ? 'text-[#125d32] dark:text-[#7ee8aa]'
                  : 'text-[#096167] dark:text-[#79eae2]'
              }`}
            >
              {isCalled
                ? "Your turn now — please enter the doctor's room"
                : isNextUp
                  ? 'You are next in line — please be ready'
                  : 'Please Wait for Your Token Number...'}
            </span>
          </div>

          <div aria-hidden="true" className="flex shrink-0 items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#0c858c] opacity-95 dark:bg-[#66dfd8]" />
            <span className="h-2 w-2 rounded-full bg-[#1dbbb5] opacity-75 dark:bg-[#3cb6b0]" />
            <span className="h-2 w-2 rounded-full bg-[#6fe3db] opacity-55 dark:bg-[#2a7d79]" />
          </div>
        </div>

        {/* 4. "Next in Queue" + "Total Waiting : N" */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#0b848e] dark:text-[#5ccbc6]" />
            <h3 className="font-display text-sm font-extrabold tracking-tight text-[#102b2e] dark:text-[#e6f1f1] sm:text-base">
              Next in Queue
            </h3>
          </div>
          <div className="rounded-full border border-[#bce1df] bg-[#ebf8f7] px-3.5 py-1 text-xs font-bold text-[#144347] tabular-nums shadow-xs dark:border-[#264c4f] dark:bg-[#132c2e] dark:text-[#bcefeb]">
            Total Waiting : <span className="text-[#09757c] dark:text-[#66dfd8]">{totalWaiting}</span>
          </div>
        </div>

        {/* 5. Queue Rows */}
        {visibleRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#c7e2e0] bg-[#f4fbfa] px-4 py-4 text-center text-xs font-medium text-[#47676a] dark:border-[#244447] dark:bg-[#0f2022] dark:text-[#8ea8aa]">
            {isCalled
              ? 'You are currently in consultation with the doctor.'
              : 'No patients ahead in the queue.'}
          </div>
        ) : (
          <div className="space-y-2">
            {visibleRows.map((row, idx) => {
              const showEllipsisBefore = skippedBeforeMine > 0 && idx === visibleRows.length - 1;
              return (
                <React.Fragment key={`${row.rawNo}-${row.effNo}`}>
                  {showEllipsisBefore && (
                    <div className="flex items-center justify-center gap-2 py-0.5 text-[11px] font-semibold text-[#567477] dark:text-[#8ea8aa]">
                      <span className="h-px flex-1 bg-[#d8eceb] dark:bg-[#223d40]" />
                      <span>+{skippedBeforeMine} more waiting ahead</span>
                      <span className="h-px flex-1 bg-[#d8eceb] dark:bg-[#223d40]" />
                    </div>
                  )}

                  <div
                    className={`flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-3 py-2 transition-all sm:px-4 sm:py-2.5 ${
                      row.isMine
                        ? 'border-[#0f7b7b]/55 bg-gradient-to-r from-[#e6f7f6] via-[#f1fbfa] to-white ring-1 ring-[#11b5b3]/25 shadow-[0_6px_16px_rgba(11,122,126,0.12)] dark:border-[#3cb6b0]/55 dark:from-[#15373a] dark:via-[#122b2e] dark:to-[#112426]'
                        : 'border-[#dceceb] bg-white/95 shadow-[0_3px_10px_rgba(9,82,86,0.05)] dark:border-[#213b3e] dark:bg-[#122224]'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-sm font-extrabold text-white tabular-nums shadow-[0_3px_8px_rgba(9,115,120,0.3)] ${
                          row.isMine
                            ? 'bg-gradient-to-br from-[#067c87] via-[#0ea6a6] to-[#24cfc2]'
                            : 'bg-gradient-to-br from-[#0b8c95] to-[#1abbb5]'
                        }`}
                      >
                        {row.label}
                      </span>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`truncate text-sm font-bold ${
                              row.isMine
                                ? 'text-[#08383d] dark:text-[#eaf7f7]'
                                : 'text-[#203c3f] dark:text-[#cde0e1]'
                            }`}
                          >
                            {row.isMine ? token.name : 'Patient in Queue'}
                          </span>
                          {row.isMine && (
                            <span className="rounded-full bg-[#0f7b7b] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white dark:bg-[#2fa59f] dark:text-[#071718]">
                              Your Token
                            </span>
                          )}
                          {row.isMine && token.visitType === 'repeat' && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#dff5f4] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#085c5c] dark:bg-[#183d40] dark:text-[#66e0da]">
                              <Repeat className="h-2.5 w-2.5" />
                              Repeat
                            </span>
                          )}
                        </div>
                        {row.isMine && (
                          <div className="mt-0.5 text-[11px] font-medium text-[#4c6b6e] dark:text-[#8ea8aa]">
                            {token.fee === 0
                              ? 'Free consultation'
                              : token.pay === 'paid'
                                ? `Paid ${inr(token.fee)}`
                                : `Fee ${inr(token.fee)} · Pay at clinic`}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                          row.statusLabel === 'Next Up'
                            ? 'bg-[#dcf5e6] text-[#156b3a] dark:bg-[#173926] dark:text-[#6ee09e]'
                            : 'bg-[#e5f5f4] text-[#096469] dark:bg-[#18383b] dark:text-[#66dfd8]'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {row.statusLabel}
                      </span>

                      {row.isMine && (
                        <>
                          <button
                            type="button"
                            onClick={() => onViewSlip({ ...token, displayNo: myEffNo })}
                            title="View token slip"
                            className="inline-flex items-center gap-1 rounded-full border border-[#cde3e2] bg-white px-2.5 py-1 text-xs font-semibold text-[#2b4c4f] hover:bg-[#eef7f6] dark:border-[#2a4a4d] dark:bg-[#15292b] dark:text-[#b6cbcd] dark:hover:bg-[#1c3436]"
                          >
                            <Printer className="h-3 w-3" />
                            Slip
                          </button>
                          {token.status === 'waiting' && token.date >= today() && (
                            <button
                              type="button"
                              onClick={() => onCancel(token)}
                              title="Cancel waiting token"
                              className="inline-flex items-center gap-1 rounded-full border border-[#c0392b]/45 px-2.5 py-1 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                            >
                              <XCircle className="h-3 w-3" />
                              Cancel
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </React.Fragment>
              );
            })}

            {hiddenTrailing > 0 && (
              <div className="pt-0.5 text-center text-[11px] font-medium text-[#567477] dark:text-[#8ea8aa]">
                + {hiddenTrailing} more patient{hiddenTrailing === 1 ? '' : 's'} in queue
              </div>
            )}
          </div>
        )}

        {/* 6. Bottom Emerald Notification Banner ("Your Token will be called soon...") */}
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#96d8ab] bg-gradient-to-r from-[#dff6e7] via-[#e8faef] to-[#f0fcf4] px-3.5 py-2.5 shadow-[0_6px_16px_rgba(27,138,75,0.1)] dark:border-[#2c6b44] dark:from-[#122e1d] dark:via-[#153622] dark:to-[#183d27] sm:px-4 sm:py-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#19934c] text-white shadow-xs">
              <Check className="h-4 w-4 stroke-[2.6]" />
            </span>
            <span className="text-xs font-bold text-[#143d25] dark:text-[#bcefd0] sm:text-sm">
              {isCalled
                ? `Your Token (#${pad2(myEffNo)}) is being served now — please enter room!`
                : isNextUp
                  ? `Your Token (#${pad2(myEffNo)}) will be called next!`
                  : tokensAhead <= 2
                    ? 'Your Token will be called soon...'
                    : `Token #${pad2(myEffNo)} · ${tokensAhead} patient${tokensAhead === 1 ? '' : 's'} ahead of you`}
            </span>
          </div>

          <BellRing className="h-5 w-5 shrink-0 text-[#157a3e] dark:text-[#5cd690]" />
        </div>
      </div>
    </section>
  );
};
