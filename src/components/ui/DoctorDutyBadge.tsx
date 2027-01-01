import React from 'react';

interface DoctorDutyBadgeProps {
  onDuty: boolean;
  size?: 'xs' | 'sm';
  labelIn?: string;
  labelOut?: string;
  className?: string;
}

export const DoctorDutyBadge: React.FC<DoctorDutyBadgeProps> = ({
  onDuty,
  size = 'xs',
  labelIn = 'Doctor In',
  labelOut = 'Doctor Out',
  className = '',
}) => {
  const sizeClass =
    size === 'sm'
      ? 'gap-1.5 px-2.5 py-1 text-xs'
      : 'gap-1 px-2 py-0.5 text-[10px]';
  const dotSizeClass = size === 'sm' ? 'h-2 w-2' : 'h-1.5 w-1.5';

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border font-bold tracking-tight whitespace-nowrap ${sizeClass} ${
        onDuty
          ? 'border-[#16a34a]/40 bg-[#dcfce7] text-[#15803d] dark:border-[#22c55e]/40 dark:bg-[#123520] dark:text-[#6ee79c]'
          : 'border-[#dc2626]/35 bg-[#fee2e2] text-[#b91c1c] dark:border-[#ef4444]/40 dark:bg-[#3a1616] dark:text-[#fca5a5]'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`rounded-full ${dotSizeClass} ${
          onDuty
            ? 'animate-pulse bg-[#16a34a] dark:bg-[#4ade80]'
            : 'bg-[#dc2626] dark:bg-[#f87171]'
        }`}
      />
      <span>{onDuty ? labelIn : labelOut}</span>
    </span>
  );
};
