import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

type TenureUnit = 'days' | 'months' | 'years';
type TargetType = 'clinic' | 'lab';

interface PresetPlan {
  name: string;
  price: number;
  tenureValue: number;
  tenureUnit: TenureUnit;
}

const CLINIC_PLANS: Record<string, PresetPlan> = {
  d30: { name: '30 Days Plan', price: 499, tenureValue: 30, tenureUnit: 'days' },
  d60: { name: '60 Days Plan', price: 899, tenureValue: 60, tenureUnit: 'days' },
  d360: { name: '360 Days Plan', price: 4799, tenureValue: 360, tenureUnit: 'days' },
};

const LAB_PLANS: Record<string, PresetPlan> = {
  d30: { name: '30 Days Plan', price: 199, tenureValue: 30, tenureUnit: 'days' },
  d60: { name: '60 Days Plan', price: 349, tenureValue: 60, tenureUnit: 'days' },
};

interface AuthedRequest extends Request {
  authUid?: string;
  authEmail?: string;
}

function loadFirebaseProjectId(): string {
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: unknown };
    return typeof parsed.projectId === 'string' ? parsed.projectId : '';
  } catch {
    return '';
  }
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase verification certificates');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  const data = (await resp.json()) as Record<string, string>;
  cachedCerts = data;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const json = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(json) as T;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{ uid: string; email: string }> {
  if (!FIREBASE_PROJECT_ID) {
    throw new Error('Firebase project configuration is missing');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid authentication token format');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm');
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unrecognized signing key');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigBuf = Buffer.from(sigB64, 'base64url');
  if (!verifier.verify(certPem, sigBuf)) {
    throw new Error('Invalid authentication token signature');
  }

  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
  }>(payloadB64);

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Token audience mismatch');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Token issuer mismatch');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Token subject invalid');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Authentication session expired. Please sign in again.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Authentication token issued in the future');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email.toLowerCase() : '',
  };
}

async function requireFirebaseAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const verified = await verifyFirebaseIdToken(match[1].trim());
    req.authUid = verified.uid;
    req.authEmail = verified.email;
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Unauthorized',
    });
  }
}

const ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const UPI_ID_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/;

function sanitizeUpiText(value: string, maxLen: number): string {
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function getEnvUpiConfig(): { upiId: string; payeeName: string } {
  const rawUpi = sanitizeUpiText(process.env.UPI_ID || '', 100);
  const upiId = UPI_ID_RE.test(rawUpi) ? rawUpi : '';
  const payeeName =
    sanitizeUpiText(process.env.UPI_PAYEE_NAME || 'DVG Doctors Appointment', 80) ||
    'DVG Doctors Appointment';
  return { upiId, payeeName };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Return optional environment-level UPI gateway defaults (never any secret)
  app.get('/api/upi/config', (_req: Request, res: Response) => {
    const cfg = getEnvUpiConfig();
    res.json({
      configured: Boolean(cfg.upiId),
      upiId: cfg.upiId || null,
      payeeName: cfg.payeeName,
    });
  });

  // Build an authoritative NPCI UPI deep-link intent with server-validated plan pricing
  app.post('/api/upi/create-intent', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const targetType = body.targetType === 'clinic' || body.targetType === 'lab' ? body.targetType : null;
    const targetId = typeof body.targetId === 'string' ? body.targetId.trim() : '';
    const targetName = typeof body.targetName === 'string' ? sanitizeUpiText(body.targetName, 80) : '';
    const planKey = typeof body.planKey === 'string' ? body.planKey.trim() : 'custom';

    if (!targetType || !ID_RE.test(targetId)) {
      res.status(400).json({ error: 'Invalid clinic or lab target identifier.' });
      return;
    }

    const envCfg = getEnvUpiConfig();
    const rawUpiId = typeof body.upiId === 'string' ? sanitizeUpiText(body.upiId, 100) : '';
    const upiId = rawUpiId || envCfg.upiId;
    if (!UPI_ID_RE.test(upiId)) {
      res.status(400).json({
        error: 'A valid Admin UPI ID (for example, yourname@okaxis) is required first.',
      });
      return;
    }

    const rawPayee = typeof body.payeeName === 'string' ? sanitizeUpiText(body.payeeName, 80) : '';
    const payeeName = rawPayee || envCfg.payeeName || 'DVG Doctors Appointment';

    const presetTable = targetType === 'clinic' ? CLINIC_PLANS : LAB_PLANS;
    const matchedPreset = planKey !== 'custom' ? presetTable[planKey] : undefined;

    let finalPlanName: string;
    let finalPriceInr: number;
    let finalTenureValue: number;
    let finalTenureUnit: TenureUnit;

    if (matchedPreset) {
      finalPlanName = matchedPreset.name;
      finalPriceInr = matchedPreset.price;
      finalTenureValue = matchedPreset.tenureValue;
      finalTenureUnit = matchedPreset.tenureUnit;
    } else {
      const rawPrice = Number(body.amountInr);
      const rawTenureVal = Math.round(Number(body.tenureValue));
      const rawUnit = body.tenureUnit;
      if (!Number.isFinite(rawPrice) || rawPrice < 1 || rawPrice > 1000000) {
        res.status(400).json({ error: 'UPI payment requires a payable amount of at least ₹1.' });
        return;
      }
      if (!Number.isFinite(rawTenureVal) || rawTenureVal < 1 || rawTenureVal > 1200) {
        res.status(400).json({ error: 'Tenure duration must be between 1 and 1200.' });
        return;
      }
      if (rawUnit !== 'days' && rawUnit !== 'months' && rawUnit !== 'years') {
        res.status(400).json({ error: 'Invalid tenure unit.' });
        return;
      }
      finalPriceInr = Math.round(rawPrice);
      finalTenureValue = rawTenureVal;
      finalTenureUnit = rawUnit;
      const customLabel = typeof body.planName === 'string' ? sanitizeUpiText(body.planName, 60) : '';
      finalPlanName = customLabel || `Custom (${finalTenureValue} ${finalTenureUnit})`;
    }

    const randHex = crypto.randomBytes(3).toString('hex').toUpperCase();
    const txnRef = `DVG${Date.now().toString(36).toUpperCase()}${randHex}`.slice(0, 35);
    const amountStr = finalPriceInr.toFixed(2);
    const note =
      sanitizeUpiText(`${targetName || targetType} - ${finalPlanName}`, 80) ||
      'DVG Subscription';

    const params = new URLSearchParams({
      pa: upiId,
      pn: payeeName,
      am: amountStr,
      cu: 'INR',
      tn: note,
      tr: txnRef,
    });

    res.json({
      upiUri: `upi://pay?${params.toString()}`,
      upiId,
      payeeName,
      txnRef,
      amountStr,
      amountInr: finalPriceInr,
      note,
      planName: finalPlanName,
      tenureValue: finalTenureValue,
      tenureUnit: finalTenureUnit,
    });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
