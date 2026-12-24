import React, { useState } from 'react';
import { PaymentMethod, TokenBooking } from '../../types';
import { inr, uid } from '../../lib/storage';
import { Modal } from '../ui/Modal';

interface ReceivePayModalProps {
  token: TokenBooking | null;
  staffName: string;
  onClose: () => void;
  onConfirm: (tokenId: string, method: PaymentMethod, txn: string, staffName: string) => void;
}

export const ReceivePayModal: React.FC<ReceivePayModalProps> = ({
  token,
  staffName,
  onClose,
  onConfirm,
}) => {
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [ref, setRef] = useState('');

  if (!token) return null;

  const submit = () => {
    onConfirm(token.id, method, ref.trim() || `RCPT${uid()}`, staffName);
    setRef('');
    setMethod('cash');
    onClose();
  };

  return (
    <Modal
      open={Boolean(token)}
      onClose={onClose}
      title="Receive payment at clinic"
      subtitle={`#${token.no} · ${token.name} · ${token.phone}`}
      maxWidthClass="max-w-md"
    >
      <div className="mb-4 rounded-lg bg-[#e6f4f3] px-4 py-3 dark:bg-[#163132]">
        <div className="font-mono text-2xl font-bold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
          {inr(token.fee)}
        </div>
        <div className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">Amount to collect</div>
      </div>

      <div className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
            Patient paid by
          </label>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as PaymentMethod)}
            className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2.5 text-sm text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
          >
            <option value="cash">Cash</option>
            <option value="upi">UPI (scanned at counter)</option>
            <option value="card">Card (POS machine)</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
            Reference / receipt no. (optional)
          </label>
          <input
            type="text"
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            autoComplete="off"
            placeholder="Auto-generated if left blank"
            className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2.5 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
          />
        </div>
      </div>

      <div className="mt-6 flex items-center gap-3">
        <button
          type="button"
          onClick={submit}
          className="rounded-lg bg-[#0f7b7b] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0a5c5c] tabular-nums dark:bg-[#2fa59f] dark:text-[#081213] dark:hover:bg-[#3cb6b0]"
        >
          Mark paid · {inr(token.fee)}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-[#d6e4e4] px-4 py-2.5 text-sm font-medium text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd] dark:hover:bg-[#1c2e30]"
        >
          Cancel
        </button>
      </div>
    </Modal>
  );
};

interface MarkUnpaidModalProps {
  token: TokenBooking | null;
  onClose: () => void;
  onConfirm: (tokenId: string) => void;
}

export const MarkUnpaidModal: React.FC<MarkUnpaidModalProps> = ({ token, onClose, onConfirm }) => {
  if (!token) return null;
  return (
    <Modal open={Boolean(token)} onClose={onClose} title="Mark as unpaid?" maxWidthClass="max-w-md">
      <p className="text-sm text-[#395254] dark:text-[#b6cbcd]">
        Token #{token.no} · {token.name} ·{' '}
        <span className="font-semibold tabular-nums">{inr(token.fee)}</span>. Use this only to
        correct a counter entry mistake.
      </p>
      <div className="mt-6 flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            onConfirm(token.id);
            onClose();
          }}
          className="rounded-lg bg-[#c0392b] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#a53024]"
        >
          Mark unpaid
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-[#d6e4e4] px-4 py-2.5 text-sm font-medium text-[#395254] hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd] dark:hover:bg-[#1c2e30]"
        >
          Cancel
        </button>
      </div>
    </Modal>
  );
};
