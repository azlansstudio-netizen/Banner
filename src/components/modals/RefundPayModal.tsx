import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  QrCode,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { Clinic, ConsultationRecord, SESS_NAME, TokenBooking } from '../../types';
import { fmtDate, inr } from '../../lib/storage';
import {
  buildUpiDeepLink,
  generateUpiQrDataUrl,
  isValidUpiId,
  normalizeUpiId,
} from '../../lib/upi';
import { Modal } from '../ui/Modal';

interface RefundPayModalProps {
  token: TokenBooking | null;
  clinic: Clinic;
  staffName: string;
  /** Optional consultation records (only available to Doctor role; Cashier verifies via token.status !== 'done'). */
  clinicRecords?: ConsultationRecord[];
  onClose: () => void;
  onConfirmRefund: (payload: {
    token: TokenBooking;
    method: 'upi' | 'cash';
    refundUpiId: string;
    refundTxn: string;
    staffName: string;
    markNoShow: boolean;
  }) => Promise<void>;
  onToast: (msg: string) => void;
}

export const RefundPayModal: React.FC<RefundPayModalProps> = ({
  token,
  clinic,
  staffName,
  clinicRecords,
  onClose,
  onConfirmRefund,
  onToast,
}) => {
  const [method, setMethod] = useState<'upi' | 'cash'>('upi');
  const [refundUpiInput, setRefundUpiInput] = useState('');
  const [refundTxnInput, setRefundTxnInput] = useState('');
  const [verifiedCheck, setVerifiedCheck] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    setRefundUpiInput(token.refundUpiId || '');
    setRefundTxnInput('');
    setVerifiedCheck(false);
    setCopiedUpi(false);
    setBusy(false);
    setMethod(token.method === 'cash' && token.at === 'clinic' && !token.refundUpiId ? 'cash' : 'upi');
  }, [token]);

  const cleanPatientUpi = normalizeUpiId(refundUpiInput);
  const hasValidPatientUpi = isValidUpiId(cleanPatientUpi);

  const hasConsultationRecord = useMemo(() => {
    if (!token || !clinicRecords || clinicRecords.length === 0) return false;
    return clinicRecords.some((r) => r.tokenId && r.tokenId === token.id);
  }, [token, clinicRecords]);

  const isConsulted = Boolean(token && (token.status === 'done' || hasConsultationRecord));
  const needsMarkNoShow = Boolean(token && (token.status === 'waiting' || token.status === 'inroom'));

  const upiRefundUri = useMemo(() => {
    if (!token || method !== 'upi' || !hasValidPatientUpi || token.fee < 1) return '';
    return buildUpiDeepLink({
      upiId: cleanPatientUpi,
      payeeName: token.name || 'Patient Refund',
      amountInr: token.fee,
      note: `Refund Token #${token.displayNo ?? token.no} - ${clinic.name}`,
      txnRef: `REF${token.id.slice(-8).toUpperCase()}`.replace(/[^A-Z0-9]/g, ''),
    });
  }, [token, method, hasValidPatientUpi, cleanPatientUpi, clinic.name]);

  useEffect(() => {
    if (!upiRefundUri) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    generateUpiQrDataUrl(upiRefundUri)
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [upiRefundUri]);

  if (!token) return null;

  const handleCopyUpi = async () => {
    if (!cleanPatientUpi) return;
    try {
      await navigator.clipboard.writeText(cleanPatientUpi);
      setCopiedUpi(true);
      onToast(`Copied patient UPI ID: ${cleanPatientUpi}`);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      onToast(cleanPatientUpi);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isConsulted) {
      onToast('Cannot refund: this patient has already consulted the doctor.');
      return;
    }
    if (!verifiedCheck) {
      onToast('Please verify and tick that the patient did not consult the doctor.');
      return;
    }
    if (method === 'upi' && !hasValidPatientUpi) {
      onToast('Enter a valid patient UPI ID (e.g. patient@okaxis) to send a UPI refund.');
      return;
    }
    const cleanRef = refundTxnInput.trim();
    if (!cleanRef) {
      onToast(
        method === 'upi'
          ? 'Enter the refund UPI UTR / transaction reference after sending payment.'
          : 'Enter a cash refund receipt or voucher reference.'
      );
      return;
    }

    setBusy(true);
    try {
      await onConfirmRefund({
        token,
        method,
        refundUpiId: cleanPatientUpi,
        refundTxn: cleanRef,
        staffName,
        markNoShow: needsMarkNoShow,
      });
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to complete refund');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(token)}
      onClose={busy ? () => {} : onClose}
      title="Refund Window · Verify & Pay"
      subtitle={`Token ${token.emergency ? token.emergencyLabel || 'E' : `#${token.displayNo ?? token.no}`} · ${token.name} · ${token.phone}`}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Payment summary */}
        <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#dce9e9] bg-[#f4f8f8] p-3 text-xs dark:border-[#24393b] dark:bg-[#102022]">
          <div>
            <div className="text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">Refund amount</div>
            <div className="font-mono text-xl font-extrabold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
              {inr(token.fee)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">Visit date</div>
            <div className="font-semibold text-[#12292b] tabular-nums dark:text-[#e6f1f1]">
              {fmtDate(token.date)} · {SESS_NAME[token.session]}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
              Paid {token.method.toUpperCase()}
              {token.txn ? ` · ${token.txn}` : ''}
            </div>
          </div>
        </div>

        {/* Non-consultation verification block */}
        {isConsulted ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#c0392b]/50 bg-[#fdecea] p-3 text-xs text-[#9b2c20] dark:border-[#ef7a6f]/40 dark:bg-[#2c1918] dark:text-[#f5a9a2]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-bold">Not eligible — patient already consulted doctor</div>
              <p className="mt-0.5">
                This token is marked as <strong>Done</strong>
                {hasConsultationRecord ? ' and has a saved consultation record' : ''}. Refunds are only permitted when the patient did not consult the doctor.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2 rounded-xl border border-[#96d8ab] bg-[#e9f9ef] p-3 text-xs text-[#144729] dark:border-[#2c6b44] dark:bg-[#122e1d] dark:text-[#bcefd0]">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#19934c] dark:text-[#5cd690]" />
              <span>
                Status verified:{' '}
                {token.status === 'cancelled'
                  ? 'Cancelled before consultation'
                  : token.status === 'noshow'
                    ? 'Marked No-show (not consulted)'
                    : `${token.status === 'inroom' ? 'In room' : 'Waiting'} — no consultation completed`}
              </span>
            </div>
            {needsMarkNoShow && (
              <p className="text-[11px] opacity-90">
                Confirming this refund will automatically mark this token as <strong>No-show</strong> so it cannot be consulted after refund.
              </p>
            )}
            <label className="flex cursor-pointer items-start gap-2 pt-1 font-semibold">
              <input
                type="checkbox"
                checked={verifiedCheck}
                onChange={(e) => setVerifiedCheck(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[#0f7b7b]"
              />
              <span>I verified with the clinic desk that {token.name} did NOT consult the doctor.</span>
            </label>
          </div>
        )}

        {/* Refund payment method */}
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#eef4f4] p-1 dark:bg-[#132224]">
          <button
            type="button"
            disabled={isConsulted}
            onClick={() => setMethod('upi')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all ${
              method === 'upi'
                ? 'bg-[#0f7b7b] text-white shadow-sm dark:bg-[#2fa59f] dark:text-[#071415]'
                : 'text-[#395254] hover:text-[#12292b] dark:text-[#b6cbcd]'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
            Pay via Patient UPI
          </button>
          <button
            type="button"
            disabled={isConsulted}
            onClick={() => setMethod('cash')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all ${
              method === 'cash'
                ? 'bg-white text-[#12292b] shadow-sm dark:bg-[#1f3436] dark:text-[#e6f1f1]'
                : 'text-[#395254] hover:text-[#12292b] dark:text-[#b6cbcd]'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            Cash at Counter
          </button>
        </div>

        {method === 'upi' ? (
          <div className="space-y-3 rounded-xl border border-[#cce4e3] bg-[#f7fbfb] p-3.5 dark:border-[#244447] dark:bg-[#0e1718]">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                Patient Refund UPI ID *
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={100}
                  disabled={isConsulted}
                  value={refundUpiInput}
                  onChange={(e) => setRefundUpiInput(e.target.value)}
                  placeholder="e.g. patient@okaxis or 9876543210@ybl"
                  className="input-3d min-w-0 flex-1 rounded-xl px-3 py-2 font-mono text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
                />
                {hasValidPatientUpi && (
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl border border-[#d6e4e4] bg-white px-2.5 text-xs font-semibold text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:bg-[#142224] dark:text-[#b6cbcd]"
                  >
                    {copiedUpi ? (
                      <Check className="h-3.5 w-3.5 text-[#1b8a4b] dark:text-[#5cd690]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </button>
                )}
              </div>
              {!hasValidPatientUpi && (
                <p className="mt-1 text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                  Ask the patient for their UPI ID (or check if they already provided it) to generate the refund QR &amp; pay link.
                </p>
              )}
            </div>

            {hasValidPatientUpi && !isConsulted && (
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
                <div className="shrink-0 rounded-2xl border border-[#cce4e3] bg-white p-2 text-center shadow-xs">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`Refund QR for ${cleanPatientUpi}`}
                      className="h-32 w-32 rounded-lg"
                    />
                  ) : (
                    <div className="flex h-32 w-32 items-center justify-center text-[11px] text-[#566d6f]">
                      Generating…
                    </div>
                  )}
                  <div className="mt-0.5 text-[10px] font-bold uppercase text-[#0a5c5c]">
                    Scan to refund
                  </div>
                </div>
                <div className="min-w-0 flex-1 space-y-2 text-xs">
                  <div className="text-[#395254] dark:text-[#b6cbcd]">
                    Refund <strong className="font-mono text-[#12292b] dark:text-[#e6f1f1]">{inr(token.fee)}</strong> directly to{' '}
                    <strong className="break-all font-mono text-[#0a5c5c] dark:text-[#74efe7]">{cleanPatientUpi}</strong>.
                  </div>
                  {upiRefundUri && (
                    <a
                      href={upiRefundUri}
                      className="btn-3d-teal flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold"
                    >
                      <Smartphone className="h-4 w-4" />
                      Send {inr(token.fee)} Refund via UPI App
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                Refund UPI UTR / Transaction Reference *
              </label>
              <input
                type="text"
                maxLength={80}
                disabled={isConsulted}
                value={refundTxnInput}
                onChange={(e) => setRefundTxnInput(e.target.value)}
                placeholder="e.g. 635718492099"
                className="input-3d w-full rounded-xl px-3 py-2 font-mono text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
              />
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-3.5 dark:border-[#24393b] dark:bg-[#0e1718]">
            <label className="mb-1 block text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
              Cash Refund Receipt / Voucher Note *
            </label>
            <input
              type="text"
              maxLength={80}
              disabled={isConsulted}
              value={refundTxnInput}
              onChange={(e) => setRefundTxnInput(e.target.value)}
              placeholder="e.g. CASH-REF-104 or paid to patient at desk"
              className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="submit"
            disabled={busy || isConsulted || !verifiedCheck}
            className="btn-3d-teal inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-55"
          >
            <ShieldCheck className="h-4 w-4" />
            {busy ? 'Processing…' : `Confirm Refund Paid (${inr(token.fee)})`}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="btn-3d-surface min-h-[42px] rounded-xl px-4 py-2.5 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
          >
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
};
