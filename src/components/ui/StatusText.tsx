import React from 'react';
import { Clinic, Lab, TokenBooking, TokenStatus } from '../../types';
import { daysLeft, inr, labDaysLeft } from '../../lib/storage';

export const TokenStatusText: React.FC<{ status: TokenStatus }> = ({ status }) => {
  switch (status) {
    case 'waiting':
      return <span className="text-xs font-semibold text-[#0a5c5c] dark:text-[#5ccbc6]">Waiting</span>;
    case 'inroom':
      return <span className="text-xs font-semibold text-[#b7791f] dark:text-[#e6b355]">In consultation</span>;
    case 'done':
      return <span className="text-xs font-semibold text-[#1b8a4b] dark:text-[#52cc86]">Done</span>;
    case 'cancelled':
      return <span className="text-xs font-semibold text-[#c0392b] dark:text-[#ef7a6f]">Cancelled</span>;
    case 'noshow':
      return <span className="text-xs font-semibold text-[#c0392b] dark:text-[#ef7a6f]">No-show</span>;
    default:
      return null;
  }
};

export const PaymentStatusText: React.FC<{ token: TokenBooking }> = ({ token }) => {
  if (token.fee === 0) {
    return (
      <span className="text-xs font-semibold text-[#1b8a4b] dark:text-[#52cc86]">
        {token.visitType === 'repeat' ? 'Repeat Token · Free' : 'Free'}
      </span>
    );
  }
  if (token.pay === 'paid') {
    return (
      <span className="text-xs font-semibold text-[#1b8a4b] dark:text-[#52cc86]">
        {token.at === 'clinic' ? 'Paid at clinic' : 'Paid online'} · {token.method.toUpperCase()}
        {token.visitType === 'repeat' ? ' (Repeat Token)' : ''}
      </span>
    );
  }
  return (
    <span className="text-xs font-semibold text-[#b7791f] dark:text-[#e6b355] tabular-nums">
      Pay at clinic · {inr(token.fee)} due{token.visitType === 'repeat' ? ' (Repeat Token)' : ''}
    </span>
  );
};

export const SubStatusText: React.FC<{ clinic: Clinic }> = ({ clinic }) => {
  if (!clinic.sub) {
    return <span className="text-xs font-semibold text-[#c0392b] dark:text-[#ef7a6f]">No plan</span>;
  }
  if (clinic.sub.suspended) {
    return <span className="text-xs font-semibold text-[#c0392b] dark:text-[#ef7a6f]">Suspended</span>;
  }
  const d = daysLeft(clinic);
  if (d < 0) {
    return <span className="text-xs font-semibold text-[#c0392b] dark:text-[#ef7a6f]">Expired</span>;
  }
  if (d <= 7) {
    return (
      <span className="text-xs font-semibold text-[#b7791f] dark:text-[#e6b355] tabular-nums">
        Expires in {d} day{d === 1 ? '' : 's'}
      </span>
    );
  }
  return <span className="text-xs font-semibold text-[#1b8a4b] dark:text-[#52cc86]">Active</span>;
};

export const LabSubStatusText: React.FC<{ lab: Lab }> = ({ lab }) => {
  if (lab.suspended || lab.sub?.suspended) {
    return <span className="text-xs font-semibold text-[#c0392b] dark:text-[#ef7a6f]">Suspended</span>;
  }
  if (!lab.sub) {
    return <span className="text-xs font-semibold text-[#c0392b] dark:text-[#ef7a6f]">No plan</span>;
  }
  const d = labDaysLeft(lab);
  if (d < 0) {
    return <span className="text-xs font-semibold text-[#c0392b] dark:text-[#ef7a6f]">Expired</span>;
  }
  if (d <= 7) {
    return (
      <span className="text-xs font-semibold text-[#b7791f] dark:text-[#e6b355] tabular-nums">
        Expires in {d} day{d === 1 ? '' : 's'}
      </span>
    );
  }
  return <span className="text-xs font-semibold text-[#1b8a4b] dark:text-[#52cc86]">Active</span>;
};
