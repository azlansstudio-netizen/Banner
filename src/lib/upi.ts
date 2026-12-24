import { TenureUnit } from '../types';
import { auth } from './firebase';

export const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/;
export const UPI_UTR_REGEX = /^[a-zA-Z0-9\-_]{6,45}$/;

export function normalizeUpiId(raw: string): string {
  return raw.replace(/\s+/g, '').trim().toLowerCase().slice(0, 100);
}

export function isValidUpiId(raw: string): boolean {
  return UPI_ID_REGEX.test(raw.trim());
}

export function isValidUpiUtr(raw: string): boolean {
  return UPI_UTR_REGEX.test(raw.trim());
}

export interface EnvUpiConfig {
  configured: boolean;
  upiId: string | null;
  payeeName: string;
}

export async function fetchEnvUpiConfig(): Promise<EnvUpiConfig> {
  try {
    const res = await fetch('/api/upi/config', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { configured: false, upiId: null, payeeName: 'DVG Doctors Appointment' };
    }
    const data = (await res.json()) as Partial<EnvUpiConfig>;
    return {
      configured: Boolean(data.configured),
      upiId: typeof data.upiId === 'string' ? data.upiId : null,
      payeeName:
        typeof data.payeeName === 'string' && data.payeeName.trim()
          ? data.payeeName.trim()
          : 'DVG Doctors Appointment',
    };
  } catch {
    return { configured: false, upiId: null, payeeName: 'DVG Doctors Appointment' };
  }
}

export function buildUpiDeepLink(params: {
  upiId: string;
  payeeName: string;
  amountInr: number;
  note: string;
  txnRef: string;
}): string {
  const safeAmount = Math.max(1, Math.round(params.amountInr)).toFixed(2);
  const qs = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: (params.payeeName || 'DVG Doctors Appointment').trim().slice(0, 80),
    am: safeAmount,
    cu: 'INR',
    tn: (params.note || 'DVG Subscription').trim().slice(0, 80),
    tr: params.txnRef.trim().slice(0, 35),
  });
  return `upi://pay?${qs.toString()}`;
}

export async function generateUpiQrDataUrl(upiUri: string): Promise<string> {
  if (!upiUri) return '';
  const { default: QRCode } = await import('qrcode');
  return QRCode.toDataURL(upiUri, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0a5c5c',
      light: '#ffffff',
    },
  });
}

export interface CreatedUpiIntent {
  upiUri: string;
  upiId: string;
  payeeName: string;
  txnRef: string;
  amountStr: string;
  amountInr: number;
  note: string;
  planName: string;
  tenureValue: number;
  tenureUnit: TenureUnit;
}

export async function createUpiIntent(input: {
  targetType: 'clinic' | 'lab';
  targetId: string;
  targetName: string;
  planKey: string;
  planName: string;
  amountInr: number;
  tenureValue: number;
  tenureUnit: TenureUnit;
  upiId: string;
  payeeName: string;
}): Promise<CreatedUpiIntent> {
  const cleanUpi = normalizeUpiId(input.upiId);
  if (!isValidUpiId(cleanUpi)) {
    throw new Error('Please configure a valid Admin UPI ID (e.g. yourname@okaxis) first.');
  }

  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/upi/create-intent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          ...input,
          upiId: cleanUpi,
        }),
      });
      if (res.ok) {
        return (await res.json()) as CreatedUpiIntent;
      }
      const errJson = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status >= 400 && res.status < 500 && errJson.error) {
        throw new Error(errJson.error);
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('UPI')) {
        throw err;
      }
    }
  }

  // Deterministic client fallback if backend intent helper is unavailable
  const safePrice = Math.max(1, Math.round(input.amountInr));
  const txnRef = `DVG${Date.now().toString(36).toUpperCase()}`.slice(0, 35);
  const note = `${input.targetName || input.targetType} - ${input.planName}`.slice(0, 80);
  const payeeName = (input.payeeName || 'DVG Doctors Appointment').trim().slice(0, 80);
  return {
    upiUri: buildUpiDeepLink({
      upiId: cleanUpi,
      payeeName,
      amountInr: safePrice,
      note,
      txnRef,
    }),
    upiId: cleanUpi,
    payeeName,
    txnRef,
    amountStr: safePrice.toFixed(2),
    amountInr: safePrice,
    note,
    planName: input.planName,
    tenureValue: input.tenureValue,
    tenureUnit: input.tenureUnit,
  };
}
