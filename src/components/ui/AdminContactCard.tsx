import React, { useState } from 'react';
import { Check, Copy, Headset, Mail, Phone } from 'lucide-react';
import { useLanguage } from '../../lib/i18n';

export const ADMIN_SUPPORT_PHONE = '9740080800';
export const ADMIN_SUPPORT_EMAIL = 'azlansstudio@gmail.com';

interface AdminContactCardProps {
  audience?: 'clinic' | 'lab' | 'both';
  variant?: 'card' | 'compact';
  onToast?: (msg: string) => void;
}

export const AdminContactCard: React.FC<AdminContactCardProps> = ({
  audience = 'both',
  variant = 'card',
  onToast,
}) => {
  const { t } = useLanguage();
  const [copied, setCopied] = useState<'phone' | 'email' | null>(null);

  const description =
    audience === 'clinic'
      ? t('contactAdminClinicDesc')
      : audience === 'lab'
        ? t('contactAdminLabDesc')
        : t('contactAdminBothDesc');

  const handleCopy = async (kind: 'phone' | 'email', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      onToast?.(kind === 'phone' ? `Copied ${value}` : `Copied ${value}`);
      setTimeout(() => {
        setCopied((curr) => (curr === kind ? null : curr));
      }, 1800);
    } catch {
      onToast?.(value);
    }
  };

  const containerCls =
    variant === 'compact'
      ? 'rounded-2xl border border-[#cce4e3] bg-[#f4fbfa] p-4 text-left dark:border-[#244447] dark:bg-[#0f1f21]'
      : 'card-3d rounded-2xl p-4 sm:p-5';

  return (
    <section className={containerCls} aria-label={t('contactUsTitle')}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0a828c] to-[#17c4bb] text-white shadow-sm dark:from-[#2fa59f] dark:to-[#1d7570] dark:text-[#071617]">
            <Headset className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#12292b] dark:text-[#e6f1f1] sm:text-base">
              {t('contactUsTitle')}
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-[#4f696b] dark:text-[#8ea8aa]">
              {description}
            </p>
          </div>
        </div>

        <div className="grid shrink-0 gap-2.5 sm:grid-cols-2">
          {/* Mobile Number */}
          <div className="flex min-h-[46px] items-center justify-between gap-2 rounded-xl border border-[#cde3e2] bg-white px-3 py-2 shadow-xs dark:border-[#254245] dark:bg-[#132527]">
            <a
              href={`tel:${ADMIN_SUPPORT_PHONE}`}
              className="flex min-w-0 items-center gap-2.5 text-left transition-opacity hover:opacity-85"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#e6f5f4] text-[#0b7b82] dark:bg-[#19393c] dark:text-[#5ccbc6]">
                <Phone className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#5a7679] dark:text-[#8ea8aa]">
                  {t('callAdminLabel')}
                </span>
                <span className="block font-mono text-sm font-bold text-[#0a4f54] tabular-nums dark:text-[#74efe7]">
                  {ADMIN_SUPPORT_PHONE}
                </span>
              </span>
            </a>
            <button
              type="button"
              onClick={() => handleCopy('phone', ADMIN_SUPPORT_PHONE)}
              aria-label={`Copy phone ${ADMIN_SUPPORT_PHONE}`}
              title={`Copy ${ADMIN_SUPPORT_PHONE}`}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#567477] transition-colors hover:bg-[#eef7f6] hover:text-[#0a5c5c] dark:text-[#8ea8aa] dark:hover:bg-[#1c3436] dark:hover:text-[#5ccbc6]"
            >
              {copied === 'phone' ? (
                <Check className="h-3.5 w-3.5 text-[#1b8a4b] dark:text-[#5cd690]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {/* Email */}
          <div className="flex min-h-[46px] items-center justify-between gap-2 rounded-xl border border-[#cde3e2] bg-white px-3 py-2 shadow-xs dark:border-[#254245] dark:bg-[#132527]">
            <a
              href={`mailto:${ADMIN_SUPPORT_EMAIL}`}
              className="flex min-w-0 items-center gap-2.5 text-left transition-opacity hover:opacity-85"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#e6f5f4] text-[#0b7b82] dark:bg-[#19393c] dark:text-[#5ccbc6]">
                <Mail className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#5a7679] dark:text-[#8ea8aa]">
                  {t('emailAdminLabel')}
                </span>
                <span className="block truncate text-xs font-bold text-[#0a4f54] dark:text-[#74efe7] sm:text-[13px]">
                  {ADMIN_SUPPORT_EMAIL}
                </span>
              </span>
            </a>
            <button
              type="button"
              onClick={() => handleCopy('email', ADMIN_SUPPORT_EMAIL)}
              aria-label={`Copy email ${ADMIN_SUPPORT_EMAIL}`}
              title={`Copy ${ADMIN_SUPPORT_EMAIL}`}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#567477] transition-colors hover:bg-[#eef7f6] hover:text-[#0a5c5c] dark:text-[#8ea8aa] dark:hover:bg-[#1c3436] dark:hover:text-[#5ccbc6]"
            >
              {copied === 'email' ? (
                <Check className="h-3.5 w-3.5 text-[#1b8a4b] dark:text-[#5cd690]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
