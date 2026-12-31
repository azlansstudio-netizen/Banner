import React, { useMemo, useState } from 'react';
import { Clinic, ClinicDatabase, SESS_NAME, TokenBooking } from '../../types';
import { clinicSlotKey, fmtDate, inr, today } from '../../lib/storage';
import { buildCancelledNosMap, computeEffectiveTokenNo } from '../../lib/firestoreApi';
import { PaymentStatusText } from '../ui/StatusText';

interface PaymentsTabProps {
  db: ClinicDatabase;
  clinic: Clinic;
  onReceivePayClick: (token: TokenBooking) => void;
  onMarkUnpaidClick: (token: TokenBooking) => void;
  onOpenRefundModal: (token: TokenBooking) => void;
}

export const PaymentsTab: React.FC<PaymentsTabProps> = ({
  db,
  clinic,
  onReceivePayClick,
  onMarkUnpaidClick,
  onOpenRefundModal,
}) => {
  const [filter, setFilter] = useState<'unpaid' | 'paid' | 'refunds' | 'all'>('unpaid');
  const [search, setSearch] = useState('');

  const all = useMemo(() => db.tokens.filter((t) => t.clinic === clinic.id), [db.tokens, clinic.id]);
  const cancelledNosMap = useMemo(() => buildCancelledNosMap(all), [all]);
  const effectiveTokenNo = (t: TokenBooking) =>
    t.emergency
      ? t.no
      : computeEffectiveTokenNo(
          t.no,
          cancelledNosMap[clinicSlotKey(t.clinic, t.date, t.session, t.doctorId)]
        );

  const live = (t: TokenBooking) => t.status !== 'cancelled' && t.status !== 'noshow';
  const isRefundEligible = (t: TokenBooking) =>
    t.pay === 'paid' && t.fee > 0 && t.status !== 'done' && !t.refundDone;

  const paidAll = useMemo(() => all.filter((t) => t.pay === 'paid'), [all]);
  const unpaidAll = useMemo(() => all.filter((t) => t.pay !== 'paid' && live(t)), [all]);
  const refundsAll = useMemo(
    () =>
      all.filter(
        (t) =>
          t.pay === 'paid' &&
          t.fee > 0 &&
          (t.refund || t.refundDone || t.status === 'cancelled' || t.status === 'noshow')
      ),
    [all]
  );
  const refundsDue = useMemo(
    () =>
      all.filter(
        (t) =>
          isRefundEligible(t) &&
          (t.refund || t.status === 'cancelled' || t.status === 'noshow')
      ).length,
    [all]
  );

  const sum = (items: TokenBooking[]) => items.reduce((acc, t) => acc + t.fee, 0);

  const list = useMemo(() => {
    const q = search.toLowerCase().trim();
    const base =
      filter === 'paid'
        ? paidAll
        : filter === 'unpaid'
          ? unpaidAll
          : filter === 'refunds'
            ? refundsAll
            : all.filter((t) => t.pay === 'paid' || live(t));
    return base
      .filter(
        (t) =>
          !q ||
          t.name.toLowerCase().includes(q) ||
          t.phone.includes(q) ||
          String(t.no) === q ||
          String(effectiveTokenNo(t)) === q ||
          (t.txn || '').toLowerCase().includes(q) ||
          (t.refundUpiId || '').toLowerCase().includes(q)
      )
      .sort((a, b) => b.date.localeCompare(a.date) || a.no - b.no);
  }, [all, paidAll, unpaidAll, refundsAll, filter, search, cancelledNosMap]);

  return (
    <div className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
      <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">Payments &amp; Refunds</h2>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="border-t-2 border-[#1b8a4b]/50 bg-[#f4f8f8] px-3.5 py-2.5 dark:border-[#52cc86]/40 dark:bg-[#192b2d]">
          <div className="font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1]">
            {inr(sum(paidAll.filter((t) => t.date === today() && !t.refundDone)))}
          </div>
          <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Collected today</div>
        </div>
        <div className="border-t-2 border-[#0f7b7b]/40 bg-[#f4f8f8] px-3.5 py-2.5 dark:border-[#3cb6b0]/40 dark:bg-[#192b2d]">
          <div className="font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1]">
            {inr(sum(paidAll.filter((t) => !t.refundDone)))}
          </div>
          <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Net all time</div>
        </div>
        <div className="border-t-2 border-[#b7791f]/50 bg-[#f4f8f8] px-3.5 py-2.5 dark:border-[#e6b355]/40 dark:bg-[#192b2d]">
          <div className="font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1]">
            {unpaidAll.length} · {inr(sum(unpaidAll))}
          </div>
          <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Unpaid</div>
        </div>
        <div className="border-t-2 border-[#c0392b]/50 bg-[#f4f8f8] px-3.5 py-2.5 dark:border-[#ef7a6f]/40 dark:bg-[#192b2d]">
          <div className="font-mono text-xl font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1]">
            {refundsDue}
          </div>
          <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Refunds due</div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[#ecf3f3] p-1 dark:bg-[#1b2d2f]">
          {(
            [
              ['unpaid', 'Unpaid'],
              ['paid', 'Paid'],
              ['refunds', refundsDue > 0 ? `Refunds (${refundsDue})` : 'Refunds'],
              ['all', 'All'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filter === k
                  ? 'bg-white text-[#0a5c5c] shadow-sm dark:bg-[#142224] dark:text-[#5ccbc6]'
                  : 'text-[#566d6f] hover:text-[#12292b] dark:text-[#8ea8aa] dark:hover:text-[#e6f1f1]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, mobile, token no., UTR or UPI"
          className="w-full min-w-0 rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1] sm:w-auto sm:min-w-[220px] sm:flex-1"
        />
      </div>

      {list.length === 0 ? (
        <p className="py-6 text-center text-sm text-[#566d6f] dark:text-[#8ea8aa]">
          Nothing to show.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#dbe6e6] text-xs font-semibold text-[#566d6f] dark:border-[#24393b] dark:text-[#8ea8aa]">
                <th className="py-2 pr-3 font-medium">Date</th>
                <th className="py-2 pr-3 font-medium">Token</th>
                <th className="py-2 pr-3 font-medium">Patient</th>
                <th className="py-2 pr-3 font-medium">Payment</th>
                <th className="py-2 pr-3 font-medium">Received / Refunded by</th>
                <th className="py-2 pr-3 text-right font-medium">Amount</th>
                <th className="py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.map((t) => {
                const eligibleForRefund = isRefundEligible(t);
                const urgentRefund =
                  eligibleForRefund &&
                  (t.refund || t.status === 'cancelled' || t.status === 'noshow');
                return (
                  <tr
                    key={t.id}
                    className="border-b border-[#edf3f3] last:border-b-0 hover:bg-[#f7fbfb] dark:border-[#1e3133] dark:hover:bg-[#17282a]"
                  >
                    <td className="py-3 pr-3 tabular-nums">
                      <div className="text-[#12292b] dark:text-[#e6f1f1]">{fmtDate(t.date)}</div>
                      <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                        {SESS_NAME[t.session]}
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono font-bold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                      <div>{t.emergency ? t.emergencyLabel || 'E' : `#${effectiveTokenNo(t)}`}</div>
                      {t.visitType === 'repeat' && (
                        <div className="mt-0.5 font-sans text-[11px] font-bold uppercase tracking-wide text-[#085c5c] dark:text-[#66e0da]">
                          Repeat Token
                        </div>
                      )}
                      {t.status === 'cancelled' && (
                        <div className="mt-0.5 font-sans text-[11px] font-semibold text-[#c0392b] dark:text-[#ef7a6f]">
                          Cancelled
                        </div>
                      )}
                      {t.status === 'noshow' && (
                        <div className="mt-0.5 font-sans text-[11px] font-semibold text-[#b7791f] dark:text-[#e6b355]">
                          No-show
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-[#12292b] dark:text-[#e6f1f1]">{t.name}</div>
                      <div className="font-mono text-xs tabular-nums text-[#566d6f] dark:text-[#8ea8aa]">
                        {t.phone}
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      {t.pay === 'paid' ? (
                        <PaymentStatusText token={t} />
                      ) : (
                        <span className="text-xs font-semibold text-[#b7791f] dark:text-[#e6b355]">
                          Unpaid
                        </span>
                      )}
                      {urgentRefund && (
                        <span className="ml-2 text-xs font-semibold text-[#c0392b] dark:text-[#ef7a6f]">
                          Refund due
                        </span>
                      )}
                      {t.refundDone && (
                        <span className="ml-2 text-xs font-semibold text-[#1b8a4b] dark:text-[#52cc86]">
                          Refunded{t.refundMethod ? ` (${t.refundMethod.toUpperCase()})` : ''}
                        </span>
                      )}
                      {t.txn && (
                        <div className="font-mono text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                          UTR: {t.txn}
                        </div>
                      )}
                      {t.refundUpiId && (
                        <div className="font-mono text-[11px] text-[#0a5c5c] dark:text-[#66e0da]">
                          Refund UPI: {t.refundUpiId}
                        </div>
                      )}
                      {t.refundDone && t.refundTxn && (
                        <div className="font-mono text-[11px] text-[#1b8a4b] dark:text-[#5cd690]">
                          Ref UTR: {t.refundTxn}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-xs text-[#395254] dark:text-[#b6cbcd]">
                      <div>
                        {t.pay === 'paid' ? t.paidBy || (t.at === 'clinic' ? '—' : 'Online UPI') : ''}
                      </div>
                      {t.refundDone && t.refundBy && (
                        <div className="mt-0.5 text-[11px] text-[#1b8a4b] dark:text-[#5cd690]">
                          Refund: {t.refundBy}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono font-semibold tabular-nums text-[#12292b] dark:text-[#e6f1f1]">
                      {inr(t.fee)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {t.pay !== 'paid' && live(t) && (
                          <button
                            type="button"
                            onClick={() => onReceivePayClick(t)}
                            className="whitespace-nowrap rounded-md bg-[#0f7b7b] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213]"
                          >
                            Mark paid
                          </button>
                        )}
                        {t.pay === 'paid' && t.at === 'clinic' && !t.refund && !t.refundDone && (
                          <button
                            type="button"
                            onClick={() => onMarkUnpaidClick(t)}
                            className="whitespace-nowrap rounded-md border border-[#c0392b]/60 px-2.5 py-1 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 dark:text-[#ef7a6f]"
                          >
                            Mark unpaid
                          </button>
                        )}
                        {eligibleForRefund && (
                          <button
                            type="button"
                            onClick={() => onOpenRefundModal(t)}
                            className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold ${
                              urgentRefund
                                ? 'bg-[#0f7b7b] text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213]'
                                : 'border border-[#0f7b7b] text-[#0f7b7b] hover:bg-[#e6f4f3] dark:border-[#3cb6b0] dark:text-[#5ccbc6]'
                            }`}
                          >
                            Verify &amp; Refund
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
    </div>
  );
};
