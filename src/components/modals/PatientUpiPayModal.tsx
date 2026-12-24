import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  QrCode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { Clinic, SESS_NAME, SessionKey } from '../../types';
import { fmtDate, inr } from '../../lib/storage';
import {
  buildUpiDeepLink,
  generateUpiQrDataUrl,
  isValidUpiId,
  isValidUpiUtr,
  normalizeUpiId,
} from '../../lib/upi';
import { Modal } from '../ui/Modal';

interface PatientUpiPayModalProps {
  open: boolean;
  clinic: Clinic | null;
  patientName: string;
  bookingDate: string;
  session: SessionKey;
  amountInr: number;
  visitType: 'new' | 'repeat';
  busy: boolean;
  onClose: () => void;
  onConfirmPaid: (payload: { utr: string; refundUpiId: string }) => Promise<void>;
  onPayAtCounter: () => Promise<void>;
  onToast: (msg: string) => void;
}

export const PatientUpiPayModal: React.FC<PatientUpiPayModalProps> = ({
  open,
  clinic,
  patientName,
  bookingDate,
  session,
  amountInr,
  visitType,
  busy,
  onClose,
  onConfirmPaid,
  onPayAtCounter,
  onToast,
}) => {
  const [utrInput, setUtrInput] = useState('');
  const [refundUpiInput, setRefundUpiInput] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);

  const txnRef = useMemo(() => {
    if (!open || !clinic) return '';
    return `TOK${clinic.id.slice(-4).toUpperCase()}${Date.now().toString(36).slice(-6).toUpperCase()}`.replace(
      /[^A-Z0-9]/g,
      ''
    );
  }, [open, clinic]);

  const doctorUpiId = normalizeUpiId(clinic?.upiId || '');
  const validDoctorUpi = isValidUpiId(doctorUpiId);

  const upiUri = useMemo(() => {
    if (!open || !clinic || !validDoctorUpi || amountInr < 1) return '';
    return buildUpiDeepLink({
      upiId: doctorUpiId,
      payeeName: clinic.doctor || clinic.name,
      amountInr,
      note: `${clinic.name} Token - ${patientName || 'Patient'}`,
      txnRef: txnRef || `TOK${Date.now()}`,
    });
  }, [open, clinic, validDoctorUpi, doctorUpiId, amountInr, patientName, txnRef]);

  useEffect(() => {
    if (!open) {
      setUtrInput('');
      setRefundUpiInput('');
      setQrDataUrl('');
      setCopiedUpi(false);
      return;
    }
    if (!upiUri) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    generateUpiQrDataUrl(upiUri)
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, upiUri]);

  if (!clinic) return null;

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(doctorUpiId);
      setCopiedUpi(true);
      onToast(`Copied doctor UPI ID: ${doctorUpiId}`);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      onToast(doctorUpiId);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUtr = utrInput.trim().replace(/\s+/g, '').toUpperCase();
    if (!isValidUpiUtr(cleanUtr)) {
      onToast('Enter the 12-digit UPI UTR / Transaction ID from your payment app.');
      return;
    }
    const cleanRefundUpi = normalizeUpiId(refundUpiInput);
    if (cleanRefundUpi && !isValidUpiId(cleanRefundUpi)) {
      onToast('Enter a valid Refund UPI ID (e.g. yourname@okaxis) or leave it blank.');
      return;
    }
    await onConfirmPaid({ utr: cleanUtr, refundUpiId: cleanRefundUpi });
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title={`Pay ${inr(amountInr)} to ${clinic.doctor}`}
      subtitle={`${clinic.name} · ${fmtDate(bookingDate)} · ${SESS_NAME[session]}${
        visitType === 'repeat' ? ' · Repeat Token' : ''
      }`}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-3 rounded-2xl border border-[#cce4e3] bg-[#f4fbfa] p-3.5 dark:border-[#244447] dark:bg-[#0d1d1f]">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0a5c5c] dark:text-[#5ccbc6]">
            <QrCode className="h-4 w-4" />
            <span>Direct Doctor UPI Payment Gateway</span>
          </div>

          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <div className="shrink-0 rounded-2xl border border-[#cce4e3] bg-white p-2.5 text-center shadow-xs">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`UPI QR for ${doctorUpiId}`}
                  className="h-40 w-40 rounded-lg"
                />
              ) : (
                <div className="flex h-40 w-40 items-center justify-center text-xs text-[#566d6f]">
                  Generating QR…
                </div>
              )}
              <div className="mt-1 text-[10px] font-bold tracking-wide text-[#0a5c5c] uppercase">
                Scan with any UPI app
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-2.5 text-xs">
              <div>
                <div className="text-[11px] font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                  Pay directly to doctor
                </div>
                <div className="truncate font-bold text-[#12292b] dark:text-[#e6f1f1]">
                  {clinic.doctor} · {clinic.name}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#d6e4e4] bg-white px-2.5 py-2 dark:border-[#294043] dark:bg-[#142224]">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-[#566d6f] dark:text-[#8ea8aa]">
                    Doctor UPI ID
                  </div>
                  <div className="truncate font-mono text-xs font-bold text-[#0a5c5c] dark:text-[#74efe7]">
                    {doctorUpiId}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[#d6e4e4] px-2.5 text-[11px] font-semibold text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd]"
                >
                  {copiedUpi ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#1b8a4b] dark:text-[#5cd690]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                <span>
                  Ref: <strong className="font-mono">{txnRef}</strong>
                </span>
                <span className="font-mono font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1]">
                  {inr(amountInr)}
                </span>
              </div>

              {upiUri && (
                <a
                  href={upiUri}
                  className="btn-3d-teal flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold"
                >
                  <Smartphone className="h-4 w-4" />
                  Pay {inr(amountInr)} in UPI App
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
              Enter 12-digit UPI UTR / Transaction ID after payment *
            </label>
            <input
              type="text"
              maxLength={45}
              value={utrInput}
              onChange={(e) => setUtrInput(e.target.value)}
              placeholder="e.g. 635718492014"
              className="input-3d w-full rounded-xl px-3 py-2 font-mono text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
              Your UPI ID for refund (optional — if you don&apos;t consult doctor)
            </label>
            <input
              type="text"
              maxLength={100}
              value={refundUpiInput}
              onChange={(e) => setRefundUpiInput(e.target.value)}
              placeholder="e.g. yourname@okaxis"
              className="input-3d w-full rounded-xl px-3 py-2 font-mono text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
            />
            <p className="mt-1 flex items-center gap-1 text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#0f7b7b] dark:text-[#5ccbc6]" />
              If you cancel or do not consult the doctor, the clinic cashier verifies and refunds directly to your UPI ID.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="btn-3d-teal inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-60 sm:text-sm"
            >
              <ShieldCheck className="h-4 w-4" />
              {busy ? 'Booking…' : `Confirm Paid & Book (${inr(amountInr)})`}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="btn-3d-surface min-h-[42px] rounded-xl px-3.5 py-2 text-xs font-medium text-[#395254] dark:text-[#b6cbcd]"
            >
              Back
            </button>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => onPayAtCounter()}
            className="text-xs font-semibold text-[#0f7b7b] underline underline-offset-2 hover:text-[#0a5c5c] dark:text-[#5ccbc6]"
          >
            Pay at clinic instead
          </button>
        </div>
      </form>
    </Modal>
  );
};
