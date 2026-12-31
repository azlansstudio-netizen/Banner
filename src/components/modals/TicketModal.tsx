import React from 'react';
import { Copy, Printer } from 'lucide-react';
import { ClinicDatabase, SESS_NAME, TokenBooking } from '../../types';
import { fmtDate, getClinic, getClinicDoctors, getDoctorTimings, normalizeDoctorKey } from '../../lib/storage';
import { Modal } from '../ui/Modal';
import { PaymentStatusText } from '../ui/StatusText';

interface TicketModalProps {
  token: TokenBooking | null;
  db: ClinicDatabase;
  onDone: () => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const TicketModal: React.FC<TicketModalProps> = ({
  token,
  db,
  onDone,
  onClose,
  onToast,
}) => {
  if (!token) return null;
  const clinic = getClinic(db, token.clinic);
  const sessionKey = (x: TokenBooking): [number, number, number, number] => [
    x.emergency ? (x.insertAfterNo ?? 0) : x.no,
    x.emergency ? 1 : 0,
    x.created || 0,
    x.no,
  ];
  const isBefore = (a: TokenBooking, b: TokenBooking) => {
    const ka = sessionKey(a);
    const kb = sessionKey(b);
    for (let i = 0; i < 4; i++) {
      if (ka[i] !== kb[i]) return ka[i] < kb[i];
    }
    return false;
  };
  const normDoc = (id?: string) => (!id || id === 'primary' ? '' : id);
  const ahead = db.tokens.filter(
    (x) =>
      x.id !== token.id &&
      x.clinic === token.clinic &&
      x.date === token.date &&
      x.session === token.session &&
      normDoc(x.doctorId) === normDoc(token.doctorId) &&
      x.status === 'waiting' &&
      isBefore(x, token)
  ).length;

  const shownNo = token.displayNo ?? token.no;
  const tokenCode = token.emergency ? token.emergencyLabel || 'E' : `#${shownNo}`;

  const copyDetails = () => {
    const kindLabel = token.emergency
      ? 'Emergency '
      : token.visitType === 'repeat'
        ? 'Repeat Token '
        : 'Token ';
    const txt = `${clinic.name} | ${kindLabel}${tokenCode} | ${fmtDate(token.date)} ${SESS_NAME[token.session]} | ${token.name} | ID ${token.id}`;
    try {
      navigator.clipboard.writeText(txt).then(
        () => onToast('Token details copied'),
        () => onToast(txt)
      );
    } catch {
      onToast(txt);
    }
  };

  return (
    <Modal open={Boolean(token)} onClose={onClose} maxWidthClass="max-w-md" hideCloseButton>
      <div
        className={`rounded-2xl border border-dashed px-5 py-7 text-center ${
          token.emergency
            ? 'border-[#c0392b]/65 bg-gradient-to-b from-[#fff2f0] to-[#fae1dd] shadow-[0_8px_18px_-8px_rgba(192,57,43,0.28)] dark:border-[#ef7a6f]/55 dark:from-[#361d1b] dark:to-[#281514]'
            : 'ticket-3d border-[#0f7b7b]/45 dark:border-[#3cb6b0]/45'
        }`}
      >
        <div className="text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
          {token.emergency
            ? 'Emergency priority token'
            : token.visitType === 'repeat'
              ? 'Repeat follow-up token'
              : 'Your queue token number'}
        </div>
        <div
          className={`mt-1 font-mono text-6xl font-bold leading-none tabular-nums drop-shadow-[0_2px_0_rgba(255,255,255,0.65)] dark:drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] ${
            token.emergency
              ? 'text-[#b02a1d] dark:text-[#f59a91]'
              : 'text-[#0a5c5c] dark:text-[#5ccbc6]'
          }`}
        >
          {tokenCode}
        </div>
        {token.emergency && (
          <div className="mt-2 text-xs font-bold uppercase tracking-wider text-[#b02a1d] dark:text-[#f59a91]">
            Emergency · Priority consultation
          </div>
        )}
        {!token.emergency && token.visitType === 'repeat' && (
          <div className="mt-2.5 flex flex-col items-center gap-1">
            <span className="inline-flex items-center rounded-md border border-[#0f7b7b]/35 bg-[#dff5f4] px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-wider text-[#085c5c] dark:border-[#3cb6b0]/40 dark:bg-[#173a3c] dark:text-[#66e0da]">
              Repeat Token{token.fee === 0 ? ' · Free' : ''}
            </span>
            {token.prevVisitDate && (
              <span className="text-[11px] font-medium text-[#395254] tabular-nums dark:text-[#b6cbcd]">
                Follow-up for visit on {fmtDate(token.prevVisitDate)}
              </span>
            )}
          </div>
        )}
        <div className="mt-3 text-base font-bold text-[#12292b] dark:text-[#e6f1f1]">
          {token.name}
        </div>
        <div className="mt-1 text-sm text-[#395254] tabular-nums dark:text-[#b6cbcd]">
          {fmtDate(token.date)} · {SESS_NAME[token.session]} (
          {(() => {
            const dk = normalizeDoctorKey(token.doctorId);
            const matched = getClinicDoctors(clinic).find((d) => normalizeDoctorKey(d.id) === dk) || null;
            return getDoctorTimings(clinic, matched)[token.session] || clinic[token.session] || '—';
          })()}
          )
        </div>
        <div className="mt-1 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
          {token.doctorName || clinic.doctor} · {clinic.name}
        </div>
        {(clinic.address || clinic.city) && (
          <div className="mt-0.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
            {[clinic.address, clinic.city].filter(Boolean).join(', ')}
          </div>
        )}

        <div className="mt-4 border-t border-[#0f7b7b]/20 pt-3 dark:border-[#3cb6b0]/20">
          <PaymentStatusText token={token} />
          {token.txn && (
            <div className="mt-1 break-all font-mono text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              Txn ID: {token.txn}
            </div>
          )}
          {token.refund && !token.refundDone && (
            <div className="mt-1 text-xs font-semibold text-[#c0392b] dark:text-[#ef7a6f]">
              Refund pending
              {token.refundUpiId ? (
                <span className="ml-1 font-mono font-normal">({token.refundUpiId})</span>
              ) : null}
            </div>
          )}
          {token.refundDone && (
            <div className="mt-1 text-xs font-semibold text-[#1b8a4b] dark:text-[#5cd690]">
              Refunded{token.refundMethod ? ` via ${token.refundMethod.toUpperCase()}` : ''}
              {token.refundTxn ? (
                <span className="ml-1 font-mono font-normal">· Ref {token.refundTxn}</span>
              ) : null}
            </div>
          )}
          <div className="mt-1 break-words text-xs text-[#566d6f] tabular-nums dark:text-[#8ea8aa]">
            Booking ID: <span className="break-all font-mono">{token.id}</span> · {ahead} patient
            {ahead === 1 ? '' : 's'} ahead right now
          </div>
        </div>
      </div>

      <div className="no-print mt-5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onDone}
          className="btn-3d-teal rounded-xl px-5 py-2.5 text-sm font-semibold"
        >
          Done
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={copyDetails}
            className="btn-3d-surface inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
          >
            <Copy className="h-4 w-4" />
            Copy
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-3d-surface inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
          >
            <Printer className="h-4 w-4" />
            Print
          </button>
        </div>
      </div>
    </Modal>
  );
};
