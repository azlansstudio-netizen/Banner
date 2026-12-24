import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'footer';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'footer' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'header'
            ? 'hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/30 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/10 xl:inline-flex'
            : 'inline-flex items-center gap-2 rounded-lg bg-[#0f7b7b] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213] dark:hover:bg-[#3cb6b0]'
        }
      >
        <Download className="h-4 w-4" />
        Install app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'header'
              ? 'hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/30 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/10 xl:inline-flex'
              : 'inline-flex items-center gap-2 rounded-lg border border-[#0f7b7b]/40 px-3.5 py-2 text-xs font-semibold text-[#0f7b7b] transition-colors hover:bg-[#e6f4f3] dark:border-[#3cb6b0]/40 dark:text-[#5ccbc6] dark:hover:bg-[#173638]'
          }
        >
          <Download className="h-4 w-4" />
          Install on iPhone
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-xl border border-[#dbe6e6] bg-white p-6 shadow-xl dark:border-[#24393b] dark:bg-[#142224]">
              <h3 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
                Install on iPhone / iPad
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#395254] dark:text-[#b6cbcd]">
                1. Tap the <strong>Share</strong> button in Safari.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
                <br />
                3. Tap <strong>Add</strong> to launch DVG Doctors like an app.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#0f7b7b] py-2.5 text-sm font-semibold text-white hover:bg-[#0a5c5c] dark:bg-[#2fa59f] dark:text-[#081213]"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
