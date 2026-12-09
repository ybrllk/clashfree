import { useId } from 'react';

interface ClashFreeLogoProps {
  size?: number;
  className?: string;
}

export function ClashFreeLogo({ size = 36, className = '' }: ClashFreeLogoProps) {
  const gradId = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="4" x2="124" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0A84FF" />
          <stop offset="100%" stopColor="#5856D6" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="120" height="120" rx="28" fill="#FFFFFF" />
      <rect x="4.5" y="4.5" width="119" height="119" rx="27.5" stroke="#0F172A" strokeOpacity="0.12" />
      <path
        d="M4 32C4 16.536 16.536 4 32 4H96C111.464 4 124 16.536 124 32V42H4V32Z"
        fill={`url(#${gradId})`}
      />
      <rect x="34" y="16" width="10" height="14" rx="5" fill="#FFFFFF" fillOpacity="0.92" />
      <rect x="84" y="16" width="10" height="14" rx="5" fill="#FFFFFF" fillOpacity="0.92" />
      <rect x="20" y="54" width="42" height="22" rx="6" fill="#007AFF" fillOpacity="0.18" />
      <rect x="20" y="54" width="6" height="22" rx="3" fill="#007AFF" />
      <rect x="66" y="54" width="42" height="22" rx="6" fill="#34C759" fillOpacity="0.20" />
      <rect x="66" y="54" width="6" height="22" rx="3" fill="#34C759" />
      <rect x="20" y="84" width="60" height="22" rx="6" fill="#AF52DE" fillOpacity="0.18" />
      <rect x="20" y="84" width="6" height="22" rx="3" fill="#AF52DE" />
      <rect x="86" y="84" width="22" height="22" rx="6" fill="#FF9500" fillOpacity="0.22" />
      <rect x="86" y="84" width="6" height="22" rx="3" fill="#FF9500" />
    </svg>
  );
}
