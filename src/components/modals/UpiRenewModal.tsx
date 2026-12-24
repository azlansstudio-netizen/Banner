import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  QrCode,
  ShieldCheck,
  Smartphone,
  Wallet,
  XCircle,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { TenureUnit } from '../../types';
import { auth, db as firestoreDb } from '../../lib/firebase';
import { fmtDate, inr } from '../../lib/storage';
import {
  autoRenewWithUpiCloud,
  computeCustomPlanExpiry,
  formatTenureLabel,
  mapUpiGatewayDoc,
  mapUpiRequestDoc,
  saveUpiGatewayConfigCloud,
  UpiPaymentRequest,
} from '../../lib/firestoreApi';
import {
  CreatedUpiIntent,
  createUpiIntent,
  fetchEnvUpiConfig,
  generateUpiQrDataUrl,
  isValidUpiId,
  isValidUpiUtr,
  normalizeUpiId,
} from '../../lib/upi';
import { Modal } from '../ui/Modal';
import { ADMIN_SUPPORT_EMAIL, ADMIN_SUPPORT_PHONE } from '../ui/AdminContactCard';

export interface RenewPlanPreset {
  key: string;
  name: string;
  price: number;
  tenureValue: number;
  tenureUnit: TenureUnit;
}

interface UpiRenewModalProps {
  open: boolean;
  isAdmin: boolean;
  targetType: 'clinic' | 'lab';
  targetId: string;
  targetName: string;
  currentExpires: string | null;
  currentPlanLabel?: string;
  presets: RenewPlanPreset[];
  defaultPresetKey: string;
  prefillName?: string;
  onClose: () => void;
  onRenewComplete?: (payload: {
    planName: string;
    price: number;
    tenureValue: number;
    tenureUnit: TenureUnit;
    method: string;
    ref: string;
  }) => Promise<string>;
  onToast: (msg: string) => void;
}

export const UpiRenewModal: React.FC<UpiRenewModalProps> = ({
  open,
  isAdmin,
  targetType,
  targetId,
  targetName,
  currentExpires,
  currentPlanLabel,
  presets,
  defaultPresetKey,
  prefillName,
  onClose,
  onRenewComplete,
  onToast,
}) => {
  const selectablePresets = useMemo(
    () => (isAdmin ? presets : presets.filter((p) => p.price > 0)),
    [presets, isAdmin]
  );

  const defaultPreset = useMemo(
    () =>
      selectablePresets.find((p) => p.key === defaultPresetKey) ||
      selectablePresets[0] ||
      presets[0],
    [selectablePresets, defaultPresetKey, presets]
  );

  const [payMode, setPayMode] = useState<'upi' | 'manual'>('upi');
  const [planKey, setPlanKey] = useState<string>(defaultPreset?.key || 'custom');
  const [planName, setPlanName] = useState<string>(defaultPreset?.name || '');
  const [priceStr, setPriceStr] = useState<string>(String(defaultPreset?.price ?? 499));
  const [tenureValueStr, setTenureValueStr] = useState<string>(
    String(defaultPreset?.tenureValue ?? 30)
  );
  const [tenureUnit, setTenureUnit] = useState<TenureUnit>(defaultPreset?.tenureUnit || 'days');
  const [manualMethod, setManualMethod] = useState<string>('Cash');
  const [manualRef, setManualRef] = useState<string>('');
  const [utrInput, setUtrInput] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);

  // Admin UPI ID configuration state
  const [gatewayLoading, setGatewayLoading] = useState<boolean>(true);
  const [configuredUpiId, setConfiguredUpiId] = useState<string>('');
  const [configuredPayeeName, setConfiguredPayeeName] = useState<string>('DVG Doctors Appointment');
  const [configuredNotePrefix, setConfiguredNotePrefix] = useState<string>('');
  const [editUpiOpen, setEditUpiOpen] = useState<boolean>(false);
  const [draftUpiId, setDraftUpiId] = useState<string>('');
  const [draftPayeeName, setDraftPayeeName] = useState<string>('DVG Doctors Appointment');
  const [savingUpi, setSavingUpi] = useState<boolean>(false);

  // Generated QR + UPI deep link state
  const [intent, setIntent] = useState<CreatedUpiIntent | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState<string>('');
  const [copiedUpi, setCopiedUpi] = useState<boolean>(false);

  // Partner's recent UTR requests for this clinic/lab
  const [myRequests, setMyRequests] = useState<UpiPaymentRequest[]>([]);

  // Reset modal form state on open
  useEffect(() => {
    if (!open) return;
    const def =
      selectablePresets.find((p) => p.key === defaultPresetKey) ||
      selectablePresets[0] ||
      presets[0];
    setPayMode('upi');
    setPlanKey(def?.key || 'custom');
    setPlanName(def?.name || '');
    setPriceStr(String(def?.price ?? 499));
    setTenureValueStr(String(def?.tenureValue ?? 30));
    setTenureUnit(def?.tenureUnit || 'days');
    setManualMethod('Cash');
    setManualRef('');
    setUtrInput('');
    setBusy(false);
    setEditUpiOpen(false);
    setCopiedUpi(false);
  }, [open, defaultPresetKey, selectablePresets, presets]);

  // Load Admin UPI config (Firestore settings/upiGateway -> env fallback) & partner's past requests
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setGatewayLoading(true);

    (async () => {
      try {
        const [snap, envCfg] = await Promise.all([
          getDoc(doc(firestoreDb, 'settings', 'upiGateway')).catch(() => null),
          fetchEnvUpiConfig(),
        ]);
        if (cancelled) return;

        let resolvedUpi = '';
        let resolvedPayee = envCfg.payeeName || 'DVG Doctors Appointment';
        let resolvedPrefix = '';

        if (snap && snap.exists()) {
          const mapped = mapUpiGatewayDoc(snap.data() as Record<string, unknown>);
          if (mapped.upiId) resolvedUpi = mapped.upiId;
          if (mapped.payeeName) resolvedPayee = mapped.payeeName;
          resolvedPrefix = mapped.notePrefix;
        }
        if (!resolvedUpi && envCfg.upiId) {
          resolvedUpi = envCfg.upiId;
        }

        setConfiguredUpiId(resolvedUpi);
        setConfiguredPayeeName(resolvedPayee);
        setConfiguredNotePrefix(resolvedPrefix);
        setDraftUpiId(resolvedUpi);
        setDraftPayeeName(resolvedPayee);
      } finally {
        if (!cancelled) setGatewayLoading(false);
      }
    })();

    const uid = auth.currentUser?.uid;
    if (!isAdmin && uid && targetId) {
      getDocs(
        query(
          collection(firestoreDb, 'upiRequests'),
          where('submittedByUid', '==', uid),
          limit(15)
        )
      )
        .then((snap) => {
          if (cancelled) return;
          const items = snap.docs
            .map((d) => mapUpiRequestDoc(d.id, d.data() as Record<string, unknown>))
            .filter((r) => r.targetId === targetId)
            .sort((a, b) => b.created - a.created)
            .slice(0, 3);
          setMyRequests(items);
        })
        .catch(() => {
          if (!cancelled) setMyRequests([]);
        });
    } else {
      setMyRequests([]);
    }

    return () => {
      cancelled = true;
    };
  }, [open, isAdmin, targetId]);

  const applyPreset = (key: string) => {
    if (key === 'custom') {
      setPlanKey('custom');
      setPlanName('');
      return;
    }
    const found = selectablePresets.find((p) => p.key === key);
    if (!found) return;
    setPlanKey(found.key);
    setPlanName(found.name);
    setPriceStr(String(found.price));
    setTenureValueStr(String(found.tenureValue));
    setTenureUnit(found.tenureUnit);
  };

  const preview = useMemo(
    () =>
      computeCustomPlanExpiry(currentExpires, {
        planName,
        price: Number(priceStr) || 0,
        tenureValue: Number(tenureValueStr) || 1,
        tenureUnit,
      }),
    [currentExpires, planName, priceStr, tenureValueStr, tenureUnit]
  );

  // Build UPI deep link + local QR data URL whenever plan/price/UPI ID changes
  useEffect(() => {
    if (!open || payMode !== 'upi' || gatewayLoading) return;
    if (!isValidUpiId(configuredUpiId) || preview.price < 1) {
      setIntent(null);
      setQrDataUrl('');
      setQrError('');
      return;
    }

    let cancelled = false;
    setQrError('');

    const noteTitle = configuredNotePrefix
      ? `${configuredNotePrefix} ${targetName}`.trim()
      : targetName;

    createUpiIntent({
      targetType,
      targetId,
      targetName: noteTitle,
      planKey,
      planName: preview.planName,
      amountInr: preview.price,
      tenureValue: Math.max(1, Math.round(Number(tenureValueStr) || 30)),
      tenureUnit,
      upiId: configuredUpiId,
      payeeName: configuredPayeeName,
    })
      .then(async (created) => {
        if (cancelled) return;
        const dataUrl = await generateUpiQrDataUrl(created.upiUri);
        if (cancelled) return;
        setIntent(created);
        setQrDataUrl(dataUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        setIntent(null);
        setQrDataUrl('');
        setQrError(err instanceof Error ? err.message : 'Unable to generate UPI QR code');
      });

    return () => {
      cancelled = true;
    };
  }, [
    open,
    payMode,
    gatewayLoading,
    configuredUpiId,
    configuredPayeeName,
    configuredNotePrefix,
    targetType,
    targetId,
    targetName,
    planKey,
    preview.planName,
    preview.price,
    tenureValueStr,
    tenureUnit,
  ]);

  const handleSaveInlineUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeUpiId(draftUpiId);
    if (!isValidUpiId(cleaned)) {
      onToast('Enter a valid UPI ID (e.g. yourname@okaxis or 9740080800@ybl).');
      return;
    }
    setSavingUpi(true);
    try {
      await saveUpiGatewayConfigCloud({
        upiId: cleaned,
        payeeName: draftPayeeName.trim() || 'DVG Doctors Appointment',
        notePrefix: configuredNotePrefix,
      });
      setConfiguredUpiId(cleaned);
      setConfiguredPayeeName(draftPayeeName.trim() || 'DVG Doctors Appointment');
      setEditUpiOpen(false);
      onToast(`UPI ID saved: ${cleaned}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save UPI ID');
    } finally {
      setSavingUpi(false);
    }
  };

  const handleCopyUpiId = async () => {
    if (!configuredUpiId) return;
    try {
      await navigator.clipboard.writeText(configuredUpiId);
      setCopiedUpi(true);
      onToast(`Copied UPI ID: ${configuredUpiId}`);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      onToast(configuredUpiId);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetId) return;

    const parsedTenure = Math.max(1, Math.round(Number(tenureValueStr) || 1));
    if (Number.isNaN(parsedTenure) || parsedTenure < 1) {
      onToast('Tenure duration must be at least 1.');
      return;
    }

    if (payMode === 'manual') {
      if (!isAdmin || !onRenewComplete) return;
      const parsedPrice = Number(priceStr);
      if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
        onToast('Subscription price must be 0 or more.');
        return;
      }
      setBusy(true);
      try {
        const finalMethod = manualMethod === 'Free trial' ? 'Trial' : manualMethod;
        const newExp = await onRenewComplete({
          planName: preview.planName,
          price: manualMethod === 'Free trial' ? 0 : preview.price,
          tenureValue: parsedTenure,
          tenureUnit,
          method: finalMethod,
          ref: manualRef.trim(),
        });
        onToast(`Renewed till ${fmtDate(newExp)}`);
        onClose();
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Renewal failed');
      } finally {
        setBusy(false);
      }
      return;
    }

    // UPI payment mode
    if (!isValidUpiId(configuredUpiId)) {
      onToast('Admin UPI ID is not configured yet.');
      return;
    }
    if (preview.price < 1) {
      onToast('UPI payment requires an amount of ₹1 or more. Use Offline / Free for ₹0.');
      return;
    }

    const cleanUtr = utrInput.trim().replace(/\s+/g, '');

    if (isAdmin && onRenewComplete) {
      if (cleanUtr && !isValidUpiUtr(cleanUtr)) {
        onToast('UTR / Reference ID must be 6–45 letters or digits.');
        return;
      }
      setBusy(true);
      try {
        const newExp = await onRenewComplete({
          planName: preview.planName,
          price: preview.price,
          tenureValue: parsedTenure,
          tenureUnit,
          method: `UPI (${configuredUpiId})`,
          ref: cleanUtr || intent?.txnRef || '',
        });
        onToast(`UPI verified — ${targetName} renewed till ${fmtDate(newExp)}`);
        onClose();
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Failed to activate subscription');
      } finally {
        setBusy(false);
      }
      return;
    }

    // Clinic Doctor / Lab Manager renews subscription immediately upon entering valid UTR
    const currentUser = auth.currentUser;
    if (!currentUser) {
      onToast('Please sign in first to complete UPI renewal.');
      return;
    }
    if (!isValidUpiUtr(cleanUtr)) {
      onToast('Enter your 12-digit UPI UTR / Transaction Reference ID after paying.');
      return;
    }

    setBusy(true);
    try {
      const newExp = await autoRenewWithUpiCloud({
        targetType,
        targetId,
        targetName,
        currentExpires,
        planKey,
        planName: preview.planName,
        amount: preview.price,
        tenureValue: parsedTenure,
        tenureUnit,
        upiId: configuredUpiId,
        txnRef: intent?.txnRef || `DVG${Date.now().toString(36).toUpperCase()}`,
        utr: cleanUtr,
        submittedByUid: currentUser.uid,
        submittedByName:
          prefillName || currentUser.displayName || currentUser.email || targetName,
      });
      onToast(`Payment confirmed! ${targetName} renewed till ${fmtDate(newExp)}`);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to renew subscription with this UTR');
    } finally {
      setBusy(false);
    }
  };

  const hasValidUpi = isValidUpiId(configuredUpiId);

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title={`Renew ${targetType === 'lab' ? 'lab' : 'clinic'} subscription`}
      subtitle={
        currentExpires
          ? `${targetName} · ${currentPlanLabel || 'Current plan'} · expires ${fmtDate(currentExpires)}`
          : targetName
      }
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleConfirm} className="space-y-4">
        {/* Plan preset cards */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[#566d6f] dark:text-[#8ea8aa]">
            Choose subscription plan
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {selectablePresets.map((p) => {
              const active = planKey === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPreset(p.key)}
                  className={`rounded-xl border p-2.5 text-left transition-all ${
                    active
                      ? 'border-[#0f7b7b] bg-[#e6f4f3] ring-1 ring-[#0f7b7b] dark:border-[#3cb6b0] dark:bg-[#173638]'
                      : 'border-[#d6e4e4] bg-white hover:border-[#0f7b7b]/50 dark:border-[#294043] dark:bg-[#0e1718]'
                  }`}
                >
                  <div className="text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
                    {p.name}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-extrabold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                    {p.price > 0 ? inr(p.price) : 'Free'}
                  </div>
                </button>
              );
            })}
            {isAdmin && (
              <button
                type="button"
                onClick={() => applyPreset('custom')}
                className={`rounded-xl border p-2.5 text-left transition-all ${
                  planKey === 'custom'
                    ? 'border-[#0f7b7b] bg-[#e6f4f3] ring-1 ring-[#0f7b7b] dark:border-[#3cb6b0] dark:bg-[#173638]'
                    : 'border-[#d6e4e4] bg-white hover:border-[#0f7b7b]/50 dark:border-[#294043] dark:bg-[#0e1718]'
                }`}
              >
                <div className="text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">Custom</div>
                <div className="mt-0.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                  Any ₹ &amp; tenure
                </div>
              </button>
            )}
          </div>
        </div>

        {/* Custom fields only for App Admin */}
        {isAdmin && planKey === 'custom' && (
          <div className="grid gap-3 rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-3 dark:border-[#24393b] dark:bg-[#0e1718] sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Price (₹) *
              </label>
              <input
                type="number"
                min={0}
                max={1000000}
                value={priceStr}
                onChange={(e) => setPriceStr(e.target.value)}
                className="input-3d w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Tenure *
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={1200}
                  value={tenureValueStr}
                  onChange={(e) => setTenureValueStr(e.target.value)}
                  className="input-3d w-20 rounded-xl px-2.5 py-2 font-mono text-sm tabular-nums text-[#12292b] dark:text-[#e6f1f1]"
                />
                <select
                  value={tenureUnit}
                  onChange={(e) => setTenureUnit(e.target.value as TenureUnit)}
                  className="input-3d flex-1 rounded-xl px-2.5 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                >
                  <option value="days">Days</option>
                  <option value="months">Months</option>
                  <option value="years">Years</option>
                </select>
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Plan label (optional)
              </label>
              <input
                type="text"
                maxLength={80}
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder={`Custom (${formatTenureLabel(Number(tenureValueStr) || 1, tenureUnit)})`}
                className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
              />
            </div>
          </div>
        )}

        {/* Validity & amount summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#cce4e3] bg-[#e6f4f3] px-3.5 py-2.5 text-xs dark:border-[#244447] dark:bg-[#173638]">
          <span className="font-semibold text-[#0a5c5c] dark:text-[#74efe7]">
            {preview.planName} · {fmtDate(preview.from)} → {fmtDate(preview.to)}
          </span>
          <span className="font-mono text-sm font-extrabold text-[#0a5c5c] tabular-nums dark:text-[#74efe7]">
            {preview.price > 0 ? inr(preview.price) : 'Free'}
          </span>
        </div>

        {/* Admin Mode Toggle: UPI Gateway vs Offline/Manual */}
        {isAdmin && (
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#eef4f4] p-1 dark:bg-[#132224]">
            <button
              type="button"
              onClick={() => setPayMode('upi')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all ${
                payMode === 'upi'
                  ? 'bg-[#0f7b7b] text-white shadow-sm dark:bg-[#2fa59f] dark:text-[#071415]'
                  : 'text-[#395254] hover:text-[#12292b] dark:text-[#b6cbcd]'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              Pay via UPI ID / QR
            </button>
            <button
              type="button"
              onClick={() => setPayMode('manual')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-all ${
                payMode === 'manual'
                  ? 'bg-white text-[#12292b] shadow-sm dark:bg-[#1f3436] dark:text-[#e6f1f1]'
                  : 'text-[#395254] hover:text-[#12292b] dark:text-[#b6cbcd]'
              }`}
            >
              <Wallet className="h-3.5 w-3.5" />
              Offline / Free
            </button>
          </div>
        )}

        {/* UPI Payment Gateway Box */}
        {payMode === 'upi' ? (
          <div className="space-y-3 rounded-xl border border-[#cce4e3] bg-[#f7fbfb] p-3.5 dark:border-[#244447] dark:bg-[#0e1718]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0a5c5c] dark:text-[#5ccbc6]">
                <QrCode className="h-4 w-4" />
                <span>Direct UPI ID Payment Gateway</span>
              </div>
              {isAdmin && hasValidUpi && !editUpiOpen && (
                <button
                  type="button"
                  onClick={() => setEditUpiOpen(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f7b7b] hover:underline dark:text-[#5ccbc6]"
                >
                  <Edit3 className="h-3 w-3" />
                  Change UPI ID
                </button>
              )}
            </div>

            {gatewayLoading ? (
              <div className="py-6 text-center text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                Loading UPI gateway…
              </div>
            ) : isAdmin && (!hasValidUpi || editUpiOpen) ? (
              <div className="space-y-2.5 rounded-xl border border-[#dbe6e6] bg-white p-3 dark:border-[#24393b] dark:bg-[#142224]">
                <div className="text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
                  {hasValidUpi ? 'Update your Admin UPI ID' : 'Enter your UPI ID to accept payments'}
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Your UPI ID *
                    </label>
                    <input
                      type="text"
                      value={draftUpiId}
                      onChange={(e) => setDraftUpiId(e.target.value)}
                      placeholder="e.g. 9740080800@ybl or name@okaxis"
                      className="input-3d w-full rounded-xl px-3 py-2 font-mono text-xs text-[#12292b] dark:text-[#e6f1f1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                      Payee display name
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={draftPayeeName}
                      onChange={(e) => setDraftPayeeName(e.target.value)}
                      placeholder="DVG Doctors Appointment"
                      className="input-3d w-full rounded-xl px-3 py-2 text-xs text-[#12292b] dark:text-[#e6f1f1]"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingUpi}
                    onClick={handleSaveInlineUpi}
                    className="btn-3d-teal rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60"
                  >
                    {savingUpi ? 'Saving…' : 'Save & Generate QR'}
                  </button>
                  {hasValidUpi && (
                    <button
                      type="button"
                      onClick={() => setEditUpiOpen(false)}
                      className="btn-3d-surface rounded-xl px-3 py-1.5 text-xs font-medium text-[#395254] dark:text-[#b6cbcd]"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            ) : !hasValidUpi ? (
              <div className="rounded-xl border border-[#e6a117]/40 bg-[#fef8eb] p-3 text-xs text-[#734a0c] dark:bg-[#2a2110] dark:text-[#f2d089]">
                <p className="font-semibold">Admin UPI ID is not configured yet.</p>
                <p className="mt-1">
                  Please contact App Admin at{' '}
                  <span className="font-mono font-bold">{ADMIN_SUPPORT_PHONE}</span> or{' '}
                  <span className="font-semibold">{ADMIN_SUPPORT_EMAIL}</span> to pay and activate
                  your subscription.
                </p>
              </div>
            ) : preview.price < 1 ? (
              <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                Free plans do not require UPI payment. Switch to <strong>Offline / Free</strong> to
                activate a free trial, or choose a paid plan.
              </p>
            ) : qrError ? (
              <p className="text-xs font-medium text-[#c0392b] dark:text-[#ef7a6f]">{qrError}</p>
            ) : (
              <>
                <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                  {/* BHIM UPI QR Box */}
                  <div className="shrink-0 rounded-2xl border border-[#cce4e3] bg-white p-2.5 text-center shadow-xs">
                    {qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`UPI QR code for ${configuredUpiId}`}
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

                  {/* UPI Details & Deep Link */}
                  <div className="min-w-0 flex-1 space-y-2.5 text-xs">
                    <div>
                      <div className="text-[11px] font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                        Pay to
                      </div>
                      <div className="truncate font-bold text-[#12292b] dark:text-[#e6f1f1]">
                        {configuredPayeeName}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[#d6e4e4] bg-white px-2.5 py-2 dark:border-[#294043] dark:bg-[#142224]">
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-[#566d6f] dark:text-[#8ea8aa]">
                          UPI ID
                        </div>
                        <div className="truncate font-mono text-xs font-bold text-[#0a5c5c] dark:text-[#74efe7]">
                          {configuredUpiId}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyUpiId}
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

                    {intent && (
                      <div className="flex items-center justify-between text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                        <span>Ref: <strong className="font-mono">{intent.txnRef}</strong></span>
                        <span className="font-mono font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1]">
                          {inr(intent.amountInr)}
                        </span>
                      </div>
                    )}

                    {intent && (
                      <a
                        href={intent.upiUri}
                        className="btn-3d-teal flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold"
                      >
                        <Smartphone className="h-4 w-4" />
                        Pay {inr(intent.amountInr)} in UPI App
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* UTR / Transaction Ref input */}
                <div className="border-t border-[#dce9e9] pt-3 dark:border-[#203638]">
                  <label className="mb-1 block text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                    {isAdmin
                      ? 'UPI UTR / Reference ID (optional for admin activation)'
                      : 'Enter 12-digit UPI UTR / Transaction ID after payment *'}
                  </label>
                  <input
                    type="text"
                    maxLength={45}
                    value={utrInput}
                    onChange={(e) => setUtrInput(e.target.value)}
                    placeholder="e.g. 635718492014"
                    className="input-3d w-full rounded-xl px-3 py-2 font-mono text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
                  />
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                    {isAdmin
                      ? 'Pay or confirm receipt on your UPI app, then click Activate Subscription.'
                      : 'Paid via GPay, PhonePe, Paytm, or BHIM? Enter your UTR above — your subscription renews immediately.'}
                  </p>
                </div>
              </>
            )}

            {/* Show partner's recent UPI renewals */}
            {!isAdmin && myRequests.length > 0 && (
              <div className="space-y-1.5 border-t border-[#dce9e9] pt-3 dark:border-[#203638]">
                <div className="text-[11px] font-bold text-[#395254] dark:text-[#b6cbcd]">
                  Recent UPI renewals for {targetName}
                </div>
                {myRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#dce9e9] bg-white px-2.5 py-2 text-xs dark:border-[#24393b] dark:bg-[#142224]"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                        {req.planName} ({inr(req.amount)})
                      </span>
                      <div className="font-mono text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
                        UTR: {req.utr}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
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
                      {req.status === 'approved'
                        ? 'Approved'
                        : req.status === 'rejected'
                          ? 'Rejected'
                          : 'Pending review'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-3 rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-3 dark:border-[#24393b] dark:bg-[#0e1718] sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Payment method
              </label>
              <select
                value={manualMethod}
                onChange={(e) => setManualMethod(e.target.value)}
                className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
              >
                <option>Cash</option>
                <option>Bank transfer</option>
                <option>Free trial</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Reference / receipt (optional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={manualRef}
                onChange={(e) => setManualRef(e.target.value)}
                placeholder="Receipt or transfer ref"
                className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] dark:text-[#e6f1f1]"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {payMode === 'upi' ? (
            <button
              type="submit"
              disabled={busy || gatewayLoading || !hasValidUpi || preview.price < 1}
              className="btn-3d-teal inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {busy
                ? isAdmin
                  ? 'Activating…'
                  : 'Renewing…'
                : isAdmin
                  ? `Confirm UPI & Activate (${inr(preview.price)})`
                  : `Verify & Renew Now (${inr(preview.price)})`}
            </button>
          ) : (
            <button
              type="submit"
              disabled={busy}
              className="btn-3d-teal min-h-[42px] rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {busy ? 'Activating…' : 'Confirm & Renew'}
            </button>
          )}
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
