import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
  hideCloseButton?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-xl',
  children,
  hideCloseButton = false,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0b1819]/60 px-2.5 py-4 backdrop-blur-[4px] sm:px-4 sm:py-10"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`card-3d print-only-card w-full ${maxWidthClass} max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl p-4 sm:max-h-none sm:p-6`}
      >
        {(title || !hideCloseButton) && (
          <div className="no-print mb-4 flex items-start justify-between gap-4">
            <div className="min-w-0">
              {title && (
                <h2 className="text-lg font-bold tracking-tight text-[#12292b] dark:text-[#e6f1f1]">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="mt-0.5 text-sm text-[#566d6f] dark:text-[#8ea8aa]">{subtitle}</p>
              )}
            </div>
            {!hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="shrink-0 rounded-lg p-1.5 text-[#566d6f] transition-colors hover:bg-[#e6f4f3] hover:text-[#0f7b7b] dark:text-[#8ea8aa] dark:hover:bg-[#1c3234] dark:hover:text-[#3cb6b0]"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
};

export interface ToastItem {
  id: number;
  message: string;
}

export const ToastContainer: React.FC<{ toasts: ToastItem[]; onDismiss: (id: number) => void }> = ({
  toasts,
  onDismiss,
}) => {
  if (!toasts.length) return null;
  return (
    <div className="no-print pointer-events-none fixed bottom-5 left-1/2 z-[60] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onDismiss(t.id)}
          className="pointer-events-auto rounded-lg bg-[#12292b] px-4 py-2.5 text-sm font-medium text-white shadow-lg transition-all dark:bg-[#e6f1f1] dark:text-[#0e1718]"
        >
          {t.message}
        </button>
      ))}
    </div>
  );
};
