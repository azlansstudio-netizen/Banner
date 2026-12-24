import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Phone, User as UserIcon } from 'lucide-react';
import { User } from 'firebase/auth';
import {
  describeAuthError,
  isValidMobileNumber,
  normalizeMobileInput,
  registerWithMobilePassword,
  resolveAccountIdentifier,
  signInWithMobilePassword,
} from '../../lib/firebase';
import { useLanguage } from '../../lib/i18n';
import { Modal } from '../ui/Modal';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: User, isNewAccount: boolean) => void;
  onAdminSignIn?: () => Promise<User | null>;
  adminPrompt?: boolean;
}

type AuthMode = 'signin' | 'signup';

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  onClose,
  onAuthenticated,
  onAdminSignIn,
  adminPrompt = false,
}) => {
  const { t } = useLanguage();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [errorCode, setErrorCode] = useState('');

  useEffect(() => {
    if (open) {
      if (adminPrompt) setMode('signin');
      setErrorMsg('');
      setErrorCode('');
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
    }
  }, [open, adminPrompt]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg('');
    setErrorCode('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setErrorCode('');

    const rawId = mobile.trim();
    if (mode === 'signin') {
      if (!resolveAccountIdentifier(rawId)) {
        setErrorMsg('Enter a valid 10-digit mobile number.');
        return;
      }
      if (!password) {
        setErrorMsg('Enter your password.');
        return;
      }
    } else {
      if (!name.trim()) {
        setErrorMsg('Enter your full name.');
        return;
      }
      if (!isValidMobileNumber(rawId)) {
        setErrorMsg('Enter a valid 10-digit mobile number.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      const signedInUser =
        mode === 'signin'
          ? await signInWithMobilePassword(rawId, password)
          : await registerWithMobilePassword(
              normalizeMobileInput(rawId),
              password,
              name.trim()
            );
      onAuthenticated(signedInUser, mode === 'signup');
    } catch (err) {
      const details = describeAuthError(err);
      setErrorMsg(details.message);
      setErrorCode(details.code === 'unknown' ? '' : details.code);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title={mode === 'signin' ? t('signIn') : t('createAccount')}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div className="input-3d grid grid-cols-2 rounded-xl p-1">
          <button
            type="button"
            onClick={() => switchMode('signin')}
            className={`rounded-lg py-2 text-sm font-semibold transition-all ${
              mode === 'signin'
                ? 'tile-3d-active text-[#0a5c5c] dark:text-[#5ccbc6]'
                : 'text-[#566d6f] hover:text-[#12292b] dark:text-[#8ea8aa] dark:hover:text-[#e6f1f1]'
            }`}
          >
            {t('signIn')}
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`rounded-lg py-2 text-sm font-semibold transition-all ${
              mode === 'signup'
                ? 'tile-3d-active text-[#0a5c5c] dark:text-[#5ccbc6]'
                : 'text-[#566d6f] hover:text-[#12292b] dark:text-[#8ea8aa] dark:hover:text-[#e6f1f1]'
            }`}
          >
            {t('createAccount')}
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[#566d6f] dark:text-[#8ea8aa]">
          {mode === 'signin'
            ? adminPrompt
              ? t('appAdminAuthDesc')
              : t('authSignInDesc')
            : t('authSignUpDesc')}
        </p>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="auth-name"
                className="mb-1 block text-xs font-medium text-[#395254] dark:text-[#b6cbcd]"
              >
                {t('fullName')}
              </label>
              <div className="relative">
                <UserIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#738d8f]" />
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  maxLength={80}
                  placeholder={t('enterName')}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input-3d w-full rounded-xl py-2.5 pr-3 pl-9 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="auth-mobile"
              className="mb-1 block text-xs font-medium text-[#395254] dark:text-[#b6cbcd]"
            >
              {t('mobileNumber')}
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#738d8f]" />
              <input
                id="auth-mobile"
                type={mode === 'signin' ? 'text' : 'tel'}
                inputMode={mode === 'signin' ? 'text' : 'numeric'}
                autoComplete="username"
                maxLength={mode === 'signin' ? 120 : 14}
                placeholder={t('mobilePlaceholder')}
                value={mobile}
                onChange={(e) => {
                  const val = e.target.value;
                  if (mode === 'signup') {
                    setMobile(val.replace(/[^\d+\s-]/g, '').slice(0, 14));
                  } else {
                    setMobile(val);
                  }
                }}
                className="input-3d w-full rounded-xl py-2.5 pr-3 pl-9 text-sm text-[#12292b] dark:text-[#e6f1f1]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1 block text-xs font-medium text-[#395254] dark:text-[#b6cbcd]"
            >
              {t('password')}
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#738d8f]" />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                minLength={mode === 'signup' ? 6 : undefined}
                placeholder={mode === 'signup' ? t('passwordMinHint') : t('enterPassword')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-3d w-full rounded-xl py-2.5 pr-10 pl-9 text-sm text-[#12292b] dark:text-[#e6f1f1]"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#566d6f] hover:text-[#12292b] dark:text-[#8ea8aa] dark:hover:text-[#e6f1f1]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mode === 'signup' && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="mb-1 block text-xs font-medium text-[#395254] dark:text-[#b6cbcd]"
              >
                {t('confirmPassword')}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#738d8f]" />
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={t('reenterPassword')}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="input-3d w-full rounded-xl py-2.5 pr-3 pl-9 text-sm text-[#12292b] dark:text-[#e6f1f1]"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-[#c0392b]/35 bg-[#fdecea] px-3 py-2.5 text-xs leading-relaxed text-[#9f2519] dark:border-[#ef7a6f]/35 dark:bg-[#2c1918] dark:text-[#f59a91]">
              <div>{errorMsg}</div>
              {errorCode && (
                <div className="mt-1 font-mono text-[11px] opacity-80">Code: {errorCode}</div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="btn-3d-teal w-full rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-60"
          >
            {busy
              ? mode === 'signin'
                ? t('signingIn')
                : t('creatingAccount')
              : mode === 'signin'
              ? t('signIn')
              : t('createAccount')}
          </button>
        </form>

        {onAdminSignIn && (
          <div className="border-t border-[#e4eeee] pt-3 text-center dark:border-[#1e3133]">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setErrorMsg('');
                setErrorCode('');
                setBusy(true);
                try {
                  await onAdminSignIn();
                } catch (err) {
                  const details = describeAuthError(err);
                  setErrorMsg(details.message);
                  setErrorCode(details.code === 'unknown' ? '' : details.code);
                } finally {
                  setBusy(false);
                }
              }}
              className="text-xs font-medium text-[#566d6f] underline-offset-2 transition-colors hover:text-[#0f7b7b] hover:underline disabled:opacity-60 dark:text-[#8ea8aa] dark:hover:text-[#5ccbc6]"
            >
              {t('appAdminGoogleLink')}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
};
