import { deleteApp, initializeApp } from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

let authInstance: Auth;
try {
  authInstance = initializeAuth(app, {
    persistence: [
      indexedDBLocalPersistence,
      browserLocalPersistence,
      browserSessionPersistence,
    ],
  });
} catch {
  authInstance = getAuth(app);
}
export const auth = authInstance;

export const ADMIN_EMAIL = 'azlansstudio@gmail.com';
export const MOBILE_AUTH_DOMAIN = 'mobile.dvgdoctors.local';

export function normalizeMobileInput(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

export function isValidMobileNumber(input: string): boolean {
  return /^\d{10}$/.test(normalizeMobileInput(input));
}

export function isMobileAuthEmail(email?: string | null): boolean {
  if (!email) return false;
  return /^[0-9]{10}@mobile\.dvgdoctors\.local$/i.test(email.trim());
}

export function mobileToAuthEmail(mobile: string): string {
  const digits = normalizeMobileInput(mobile);
  return `${digits}@${MOBILE_AUTH_DOMAIN}`;
}

export function authEmailToDisplay(email?: string | null): string {
  if (!email) return '';
  const trimmed = email.trim();
  if (isMobileAuthEmail(trimmed)) {
    return trimmed.split('@')[0];
  }
  return trimmed;
}

export function resolveAccountIdentifier(raw: string): {
  authEmail: string;
  isMobile: boolean;
  display: string;
} | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes('@')) {
    const emailLower = trimmed.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) return null;
    return {
      authEmail: emailLower,
      isMobile: isMobileAuthEmail(emailLower),
      display: authEmailToDisplay(emailLower),
    };
  }
  const digits = normalizeMobileInput(trimmed);
  if (!/^\d{10}$/.test(digits)) return null;
  return {
    authEmail: mobileToAuthEmail(digits),
    isMobile: true,
    display: digits,
  };
}

export function isAppAdmin(user: User | null): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email &&
      user.email.toLowerCase() === ADMIN_EMAIL
  );
}

export function getUserLabel(user: User | null): string {
  if (!user) return '';
  return user.displayName || authEmailToDisplay(user.email) || 'Account';
}

export function getAuthErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    return String((error as { code?: unknown }).code || '');
  }
  const msg = error instanceof Error ? error.message : String(error);
  const match = msg.match(/\((auth\/[^)]+)\)/);
  return match ? match[1] : '';
}

export interface AuthErrorDetails {
  code: string;
  title: string;
  message: string;
}

export function describeAuthError(error: unknown): AuthErrorDetails {
  const code = getAuthErrorCode(error) || 'unknown';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return {
        code,
        title: 'Incorrect login details',
        message: 'Mobile number or password is incorrect. Check your details or switch to Create account.',
      };
    case 'auth/invalid-email':
      return {
        code,
        title: 'Invalid mobile number',
        message: 'Enter a valid 10-digit mobile number.',
      };
    case 'auth/email-already-in-use':
      return {
        code,
        title: 'Account already exists',
        message: 'An account with this mobile number already exists. Switch to Sign in and enter your password.',
      };
    case 'auth/weak-password':
      return {
        code,
        title: 'Password too short',
        message: 'Choose a password with at least 6 characters.',
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        title: 'Login method disabled',
        message: `Enable "Email/Password" in Firebase Console (project ${firebaseConfig.projectId}) under Authentication → Sign-in method, then try again.`,
      };
    case 'auth/network-request-failed':
      return {
        code,
        title: 'Connection error',
        message: 'Could not reach the server. Check your internet connection and try again.',
      };
    case 'auth/too-many-requests':
      return {
        code,
        title: 'Too many attempts',
        message: 'Too many failed attempts from this device. Wait a minute and try again.',
      };
    case 'auth/user-disabled':
      return {
        code,
        title: 'Account disabled',
        message: 'This account has been disabled. Contact the clinic or app admin.',
      };
    default:
      return {
        code,
        title: 'Could not sign in',
        message:
          error instanceof Error && error.message
            ? error.message
            : 'Unable to sign in. Please try again.',
      };
  }
}

export function isFourDigitPin(raw: string): boolean {
  return /^\d{4}$/.test(raw.trim());
}

/**
 * Firebase Auth requires at least 6 characters for Email/Password accounts.
 * 4-digit numeric staff PINs are deterministically expanded without altering
 * normal 6+ character passwords used by patients or admins.
 */
export function resolveAuthPassword(raw: string): string {
  const trimmed = raw.trim();
  if (isFourDigitPin(trimmed)) {
    return `DVG#${trimmed}!pin`;
  }
  return raw;
}

export async function signInWithMobilePassword(
  identifier: string,
  password: string
): Promise<User> {
  const resolved = resolveAccountIdentifier(identifier);
  if (!resolved) {
    throw new Error('Enter a valid 10-digit mobile number.');
  }
  const authPassword = resolveAuthPassword(password);
  const cred = await signInWithEmailAndPassword(auth, resolved.authEmail, authPassword);
  return cred.user;
}

export async function registerWithMobilePassword(
  mobile: string,
  password: string,
  displayName?: string
): Promise<User> {
  const digits = normalizeMobileInput(mobile);
  if (!/^\d{10}$/.test(digits)) {
    throw new Error('Enter a valid 10-digit mobile number.');
  }
  const cred = await createUserWithEmailAndPassword(
    auth,
    mobileToAuthEmail(digits),
    password
  );
  const cleanName = (displayName || '').trim().slice(0, 80);
  if (cleanName) {
    await updateProfile(cred.user, { displayName: cleanName });
    await cred.user.reload().catch(() => {});
  }
  return auth.currentUser || cred.user;
}

export async function signInAdminWithGoogle(): Promise<User | null> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const result = await signInWithPopup(
      auth,
      provider,
      browserPopupRedirectResolver
    );
    if (!isAppAdmin(result.user)) {
      await signOut(auth);
      throw new Error(
        `Google Sign-In is only for the App Admin account (${ADMIN_EMAIL}). Please use mobile number & password instead.`
      );
    }
    return result.user;
  } catch (error) {
    if (getAuthErrorCode(error) === 'auth/popup-closed-by-user') {
      return null;
    }
    throw error;
  }
}

export async function provisionMobileAdminAuthUid(
  mobile: string,
  password: string,
  displayName?: string
): Promise<string> {
  const digits = normalizeMobileInput(mobile);
  if (!/^\d{10}$/.test(digits)) {
    throw new Error('Enter a valid 10-digit mobile number.');
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const secondaryApp = initializeApp(
    firebaseConfig,
    `admin_prov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const secAuth = initializeAuth(secondaryApp, {
    persistence: inMemoryPersistence,
  });

  const authEmail = mobileToAuthEmail(digits);
  const cleanName = (displayName || '').trim().slice(0, 80);

  try {
    let targetUser: User;
    try {
      const cred = await createUserWithEmailAndPassword(secAuth, authEmail, password);
      targetUser = cred.user;
    } catch (err) {
      const code = getAuthErrorCode(err);
      if (code === 'auth/email-already-in-use') {
        try {
          const existingCred = await signInWithEmailAndPassword(secAuth, authEmail, password);
          targetUser = existingCred.user;
        } catch (signInErr) {
          const signInCode = getAuthErrorCode(signInErr);
          if (
            signInCode === 'auth/wrong-password' ||
            signInCode === 'auth/invalid-credential'
          ) {
            throw new Error(
              'This mobile number already has an account. Enter that account’s current password to grant it Admin access.'
            );
          }
          throw signInErr;
        }
      } else {
        throw err;
      }
    }

    if (cleanName && !targetUser.displayName) {
      await updateProfile(targetUser, { displayName: cleanName }).catch(() => {});
    }

    return targetUser.uid;
  } finally {
    await signOut(secAuth).catch(() => {});
    await deleteApp(secondaryApp).catch(() => {});
  }
}

export async function provisionStaffAuthAccount(
  identifierOrMobile: string,
  pin4: string,
  displayName?: string
): Promise<string> {
  const resolved = resolveAccountIdentifier(identifierOrMobile);
  if (!resolved) {
    throw new Error('Enter a valid 10-digit mobile number.');
  }
  const cleanPin = pin4.trim();
  if (!isFourDigitPin(cleanPin)) {
    throw new Error('Enter a 4-digit numeric PIN password for staff login.');
  }
  const authPassword = resolveAuthPassword(cleanPin);

  const secondaryApp = initializeApp(
    firebaseConfig,
    `staff_prov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const secAuth = initializeAuth(secondaryApp, {
    persistence: inMemoryPersistence,
  });

  const cleanName = (displayName || '').trim().slice(0, 80);

  try {
    let targetUser: User;
    try {
      const cred = await createUserWithEmailAndPassword(
        secAuth,
        resolved.authEmail,
        authPassword
      );
      targetUser = cred.user;
    } catch (err) {
      const code = getAuthErrorCode(err);
      if (code === 'auth/email-already-in-use') {
        try {
          const existingCred = await signInWithEmailAndPassword(
            secAuth,
            resolved.authEmail,
            authPassword
          );
          targetUser = existingCred.user;
        } catch (signInErr) {
          const signInCode = getAuthErrorCode(signInErr);
          if (
            signInCode === 'auth/wrong-password' ||
            signInCode === 'auth/invalid-credential'
          ) {
            throw new Error(
              'This mobile number already has a login account with a different password or PIN. Use that staff member’s current 4-digit PIN or another mobile number.'
            );
          }
          throw signInErr;
        }
      } else {
        throw err;
      }
    }

    if (cleanName && !targetUser.displayName) {
      await updateProfile(targetUser, { displayName: cleanName }).catch(() => {});
    }

    return targetUser.uid;
  } finally {
    await signOut(secAuth).catch(() => {});
    await deleteApp(secondaryApp).catch(() => {});
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testFirestoreConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
