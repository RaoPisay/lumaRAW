import React from 'react';

interface AppIconProps {
  className?: string;
}

/**
 * Round LumaRAW app icon with 6 circular-cut ring segments
 * (Blue, Red, Yellow, Blue, Green, Red) framing an inner square gallery symbol.
 * Matches the procedurally generated Windows .ico and egui runtime window icon.
 */
export const AppIcon: React.FC<AppIconProps> = ({ className = 'w-5 h-5' }) => {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Round neutral darkroom disc */}
      <circle cx="16" cy="16" r="15" fill="#141414" />

      {/* 6 equal circular ring arcs with clean radial inner cuts */}
      <g fill="none" strokeWidth="2.6" strokeLinecap="butt">
        {/* 1. Blue */}
        <path d="M17.06 3.85 A12.2 12.2 0 0 1 25.99 9.00" stroke="#4285F4" />
        {/* 2. Red */}
        <path d="M27.06 10.84 A12.2 12.2 0 0 1 27.06 21.16" stroke="#EA4335" />
        {/* 3. Yellow */}
        <path d="M25.99 23.00 A12.2 12.2 0 0 1 17.06 28.15" stroke="#FBBC05" />
        {/* 4. Blue */}
        <path d="M14.94 28.15 A12.2 12.2 0 0 1 6.01 23.00" stroke="#4285F4" />
        {/* 5. Green */}
        <path d="M4.94 21.16 A12.2 12.2 0 0 1 4.94 10.84" stroke="#34A853" />
        {/* 6. Red */}
        <path d="M6.01 9.00 A12.2 12.2 0 0 1 14.94 3.85" stroke="#EA4335" />
      </g>

      {/* Inner square with typical gallery symbol (sun + mountain peaks) */}
      <rect
        x="9.6"
        y="9.6"
        width="12.8"
        height="12.8"
        rx="2.2"
        fill="#181818"
        stroke="#F2F2F2"
        strokeWidth="1.35"
      />
      <circle cx="13.2" cy="13.2" r="1.25" fill="#F2F2F2" />
      <path d="M10.7 20.4 L14.1 16.4 L16.3 18.6 L18.5 15.5 L21.3 20.4 Z" fill="#F2F2F2" />
    </svg>
  );
};
