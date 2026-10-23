import React from 'react';

interface AureviaMarkProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'navy' | 'blue' | 'light';
}

/**
 * Aurevia Education Signature Brand Mark:
 * A geometric emblem combining an open architectural book, a structured academic grid,
 * and a rising horizon arc.
 */
export const AureviaMark: React.FC<AureviaMarkProps> = ({
  className = '',
  size = 'md',
  variant = 'blue',
}) => {
  const dimensions =
    size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';

  const bgStyles =
    variant === 'navy'
      ? 'bg-[#172554] text-white border border-[#315EFB]/30'
      : variant === 'light'
      ? 'bg-white/10 text-white border border-white/20'
      : 'bg-[#315EFB] text-white shadow-xs';

  return (
    <div
      className={`${dimensions} rounded-xl ${bgStyles} flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-5 h-5"
      >
        {/* Rising Horizon Arc */}
        <path
          d="M5 11.5C7.5 7.5 11.2 5.5 14 5.5C16.8 5.5 20.5 7.5 23 11.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeOpacity="0.85"
        />
        {/* Central Keystone / Meridian */}
        <path
          d="M14 4V22.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        {/* Open Architectural Book / Wing Grid */}
        <path
          d="M4.5 14.5L14 18.5L23.5 14.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M4.5 18.8L14 22.8L23.5 18.8"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity="0.7"
        />
      </svg>
    </div>
  );
};
