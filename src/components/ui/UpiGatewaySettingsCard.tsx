import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, Clock, Copy, QrCode, ShieldCheck, XCircle } from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db as firestoreDb } from '../../lib/firebase';
import { fmtDate, inr } from '../../lib/storage';
import {
  approveUpiPaymentRequestCloud,
  mapUpiGatewayDoc,
  rejectUpiPaymentRequestCloud,
  saveUpiGatewayConfigCloud,
  UpiPaymentRequest,
} from '../../lib/firestoreApi';
import { fetchEnvUpiConfig, isValidUpiId, normalizeUpiId } from '../../lib/upi';

interface UpiGatewaySettingsCardProps {
  targetFilter?: 'clinic' | 'lab' | 'all';
  requests: UpiPaymentRequest[];
  getCurrentExpiry: (req: UpiPaymentRequest) => string | null;
  onToast: (msg: string) => void;
}

export const UpiGatewaySettingsCard: React.FC<UpiGatewaySettingsCardProps> = ({
  targetFilter = 'all',
  requests,
  getCurrentExpiry,
  onToast,
}) => {
  const [upiId, setUpiId] = useState('');
  const [payeeName, setPayeeName] = useState('DVG Doctors Appointment');
  const [notePrefix, setNotePrefix] = useState('');
  const [envFallbackUpi, setEnvFallbackUpi] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchEnvUpiConfig().then((cfg) => {
      if (!active) return;
      if (cfg.upiId) setEnvFallbackUpi(cfg.upiId);
    });

    const unsub = onSnapshot(
      doc(firestoreDb, 'settings', 'upiGateway'),
      (snap) => {
        if (!snap.exists()) return;
        const mapped = mapUpiGatewayDoc(snap.data() as Record<string, unknown>);
        setUpiId(mapped.upiId);
        setPayeeName(mapped.payeeName || 'DVG Doctors Appointment');
        setNotePrefix(mapped.notePrefix || '');
      },
      () => {
        // non-fatal before first save
      }
    );

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const effectiveUpi = upiId.trim() || envFallbackUpi || '';
  const hasValidConfigured = isValidUpiId(effectiveUpi);

  const scopedRequests = useMemo(
    () =>
      targetFilter === 'all'
        ? requests
        : requests.filter((r) => r.targetType === targetFilter),
    [requests, targetFilter]
  );

  const pendingRequests = useMemo(
    () => scopedRequests.filter((r) => r.status === 'pending'),
    [scopedRequests]
  );

  const recentProcessed = useMemo(
    () => scopedRequests.filter((r) => r.status !== 'pending').slice(0, 6),
    [scopedRequests]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeUpiId(upiId);
    if (cleaned && !isValidUpiId(cleaned)) {
      onToast('Enter a valid UPI ID (e.g. yourname@okaxis or 9740080800@ybl).');
      return;
    }
    setSaving(true);
    try {
      await saveUpiGatewayConfigCloud({
        upiId: cleaned,
        payeeName: payeeName.trim() || 'DVG Doctors Appointment',
        notePrefix: notePrefix.trim(),
      });
      setUpiId(cleaned);
      onToast(
        cleaned
          ? `UPI gateway saved (${cleaned})`
          : 'Custom UPI ID cleared (using default if set)'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save UPI settings');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!effectiveUpi) return;
    try {
      await navigator.clipboard.writeText(effectiveUpi);
      setCopied(true);
      onToast(`Copied UPI ID: ${effectiveUpi}`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast(effectiveUpi);
    }
  };

  return (
    <section className="card-3d space-y-5 rounded-2xl p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0f7b7b] to-[#0a5c5c] text-white shadow-sm dark:from-[#3cb6b0] dark:to-[#1e7570] dark:text-[#071415]">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
              UPI Payment Gateway
            </h2>
            <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              Set your own UPI ID to generate live QR codes &amp; UPI app payment links for clinic
              and lab subscriptions.
            </p>
          </div>
        </div>

        {hasValidConfigured && (
          <div className="flex items-center gap-2 rounded-xl border border-[#cce4e3] bg-[#f4fbfa] px-3 py-1.5 text-xs dark:border-[#244447] dark:bg-[#0f1f21]">
            <ShieldCheck className="h-4 w-4 text-[#1b8a4b] dark:text-[#5cd690]" />
            <span className="font-mono font-bold text-[#0a5c5c] dark:text-[#74efe7]">
              {effectiveUpi}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              aria-label={`Copy ${effectiveUpi}`}
              className="rounded p-1 text-[#567477] hover:bg-[#e6f4f3] hover:text-[#0a5c5c] dark:text-[#8ea8aa]"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#1b8a4b] dark:text-[#5cd690]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        )}
      </div>

      <form onSubmit={handleSave} className="grid gap-3 sm:grid-cols-4 sm:items-end">
        <div>
          <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
            Your UPI ID *
          </label>
          <input
            type="text"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder={envFallbackUpi || 'e.g. 9740080800@ybl'}
            className="input-3d w-full rounded-xl px-3 py-2 font-mono text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
            Payee Name
          </label>
          <input
            type="text"
            maxLength={80}
            value={payeeName}
            onChange={(e) => setPayeeName(e.target.value)}
            placeholder="DVG Doctors Appointment"
            className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
            Note prefix (optional)
          </label>
          <input
            type="text"
            maxLength={40}
            value={notePrefix}
            onChange={(e) => setNotePrefix(e.target.value)}
            placeholder="e.g. DVG"
            className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="btn-3d-teal min-h-[40px] rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save UPI ID'}
        </button>
      </form>

      {/* Pending UPI UTR Verification Requests */}
      <div className="border-t border-[#e5efef] pt-4 dark:border-[#1e3133]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
            Pending UPI UTR Verifications ({pendingRequests.length})
          </h3>
          {pendingRequests.length > 0 && (
            <span className="text-xs font-semibold text-[#8a5710] dark:text-[#f2d089]">
              Verify UTR in your UPI app, then click Approve &amp; Activate
            </span>
          )}
        </div>

        {pendingRequests.length === 0 ? (
          <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
            No pending UPI payment verifications. Partner clinics and labs now renew immediately
            upon entering a valid UPI UTR and appear in the log below.
          </p>
        ) : (
          <div className="space-y-2.5">
            {pendingRequests.map((req) => {
              const busyRow = actionBusyId === req.id;
              return (
                <div
                  key={req.id}
                  className="tile-3d flex flex-wrap items-center justify-between gap-3 rounded-xl border-l-4 border-l-[#e6a117] p-3.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
                        {req.targetName}
                      </span>
                      <span className="rounded bg-[#e6f4f3] px-1.5 py-0.5 text-[11px] font-semibold uppercase text-[#0a5c5c] dark:bg-[#193031] dark:text-[#8ad9d5]">
                        {req.targetType}
                      </span>
                      <span className="font-mono text-sm font-bold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                        {inr(req.amount)}
                      </span>
                    </div>
                    <div className="text-xs text-[#395254] dark:text-[#b6cbcd]">
                      Plan: <strong>{req.planName}</strong> · By {req.submittedByName || 'Partner'}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                      <span>
                        UTR: <strong className="text-[#12292b] dark:text-[#e6f1f1]">{req.utr}</strong>
                      </span>
                      <span>Ref: {req.txnRef}</span>
                      <span>To: {req.upiId}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyRow}
                      onClick={async () => {
                        setActionBusyId(req.id);
                        try {
                          const exp = await approveUpiPaymentRequestCloud(
                            req,
                            getCurrentExpiry(req)
                          );
                          onToast(`Approved UTR ${req.utr} — renewed till ${fmtDate(exp)}`);
                        } catch (err) {
                          onToast(err instanceof Error ? err.message : 'Approval failed');
                        } finally {
                          setActionBusyId(null);
                        }
                      }}
                      className="btn-3d-teal inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {busyRow ? 'Activating…' : 'Approve & Activate'}
                    </button>
                    <button
                      type="button"
                      disabled={busyRow}
                      onClick={async () => {
                        setActionBusyId(req.id);
                        try {
                          await rejectUpiPaymentRequestCloud(
                            req.id,
                            'UTR could not be verified in UPI statement'
                          );
                          onToast(`Rejected UTR ${req.utr}`);
                        } catch (err) {
                          onToast(err instanceof Error ? err.message : 'Rejection failed');
                        } finally {
                          setActionBusyId(null);
                        }
                      }}
                      className="rounded-lg border border-[#c0392b]/50 px-3 py-1.5 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 disabled:opacity-60 dark:text-[#ef7a6f]"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {recentProcessed.length > 0 && (
          <div className="mt-4 space-y-1.5">
            <div className="text-[11px] font-semibold text-[#566d6f] dark:text-[#8ea8aa]">
              Recent UPI renewals &amp; activity
            </div>
            <div className="divide-y divide-[#edf3f3] rounded-xl border border-[#edf3f3] dark:divide-[#1e3133] dark:border-[#1e3133]">
              {recentProcessed.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                      {req.targetName}
                    </span>{' '}
                    <span className="text-[#566d6f] dark:text-[#8ea8aa]">
                      · {req.planName} · {inr(req.amount)} ·{' '}
                      <span className="font-mono">UTR {req.utr}</span>
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold ${
                      req.status === 'approved'
                        ? 'bg-[#e3f6eb] text-[#156b3a] dark:bg-[#163526] dark:text-[#5cd690]'
                        : req.status === 'rejected'
                          ? 'bg-[#fdecea] text-[#b42318] dark:bg-[#3a1919] dark:text-[#ef7a6f]'
                          : 'bg-[#fef3e0] text-[#8a5710] dark:bg-[#322612] dark:text-[#f2d089]'
                    }`}
                  >
                    {req.status === 'approved' ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : req.status === 'rejected' ? (
                      <XCircle className="h-3 w-3" />
                    ) : (
                      <Clock className="h-3 w-3" />
                    )}
                    {req.status === 'approved' ? req.adminNote || 'Approved' : 'Rejected'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
