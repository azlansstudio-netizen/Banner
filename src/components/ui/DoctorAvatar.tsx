import React from 'react';

interface DoctorAvatarProps {
  name: string;
  image?: string;
  sizeClass?: string;
}

function getInitials(name: string): string {
  const cleaned = name.replace(/^dr\.?\s*/i, '').trim();
  if (!cleaned) return 'DR';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const DoctorAvatar: React.FC<DoctorAvatarProps> = ({
  name,
  image,
  sizeClass = 'h-12 w-12',
}) => {
  if (image) {
    return (
      <img
        src={image}
        alt={name || 'Doctor'}
        className={`${sizeClass} shrink-0 rounded-full border border-[#dbe6e6] object-cover object-top dark:border-[#294043]`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full border border-[#cbe2e2] bg-[#e6f4f3] text-sm font-bold text-[#0f7b7b] dark:border-[#2a4a4c] dark:bg-[#173638] dark:text-[#5ccbc6]`}
    >
      {getInitials(name)}
    </div>
  );
};
