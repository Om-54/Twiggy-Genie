import React from 'react';

export interface TwiggyLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
  className?: string;
}

/**
 * Bespoke Twiggy Genie culinary emblem:
 * Forest Green verified-shield outer crest embracing a Terracotta serving cloche dome,
 * golden saffron crown finial, steam ribbon accent, and internal safety check mark.
 */
export function TwiggyLogo({
  size = 'md',
  showSubtitle = false,
  className = '',
}: TwiggyLogoProps) {
  const iconPx = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';
  const textCls =
    size === 'sm'
      ? 'text-base'
      : size === 'lg'
        ? 'text-2xl'
        : 'text-lg';

  return (
    <span className={`group inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        className={`${iconPx} shrink-0 drop-shadow-2xs transition-transform duration-300 ease-out group-hover:-rotate-3 group-hover:scale-105 motion-reduce:transform-none`}
      >
        <defs>
          <linearGradient id="tg-crest" x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#265A43" />
            <stop offset="100%" stopColor="#183A2B" />
          </linearGradient>
          <linearGradient id="tg-dome" x1="14" y1="18" x2="34" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F06A37" />
            <stop offset="100%" stopColor="#D64C1B" />
          </linearGradient>
        </defs>

        {/* Culinary Shield Crest */}
        <path
          d="M24 4.5C13.6 4.5 6.5 11.4 6.5 21.6c0 10.6 7.5 18.6 17.5 21.9 10-3.3 17.5-11.3 17.5-21.9C41.5 11.4 34.4 4.5 24 4.5Z"
          fill="url(#tg-crest)"
        />
        <path
          d="M24 7.2c8.6 0 14.8 5.6 14.8 14.4 0 8.9-6.2 15.8-14.8 18.9-8.6-3.1-14.8-10-14.8-18.9 0-8.8 6.2-14.4 14.8-14.4Z"
          stroke="#F3B64C"
          strokeOpacity="0.35"
          strokeWidth="1"
        />

        {/* Delicate rising steam wisps */}
        <path
          d="M19 13.5c0-1.4 1.3-2 1.3-3.4M29 13.5c0-1.4 1.3-2 1.3-3.4"
          stroke="#F3B64C"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeOpacity="0.85"
        />

        {/* Saffron Cloche Crown */}
        <circle cx="24" cy="14.2" r="2.3" fill="#F3B64C" />

        {/* Terracotta Cloche Dome */}
        <path
          d="M13.5 28.2c0-5.8 4.7-10.5 10.5-10.5s10.5 4.7 10.5 10.5H13.5Z"
          fill="url(#tg-dome)"
        />

        {/* Verification Check Inside Cloche */}
        <path
          d="M19.4 24.3 22.6 27.3 28.9 21.1"
          stroke="#FAF8F4"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Crisp Serving Platter Base */}
        <rect x="11.5" y="29.9" width="25" height="2.9" rx="1.45" fill="#FAF8F4" />

        {/* Subtle Botanical Spice Leaf Accent */}
        <path
          d="M24 35.8c2.6 0 4.8 1 6.2 2.2-1.8.8-4 1.1-6.2 1.1s-4.4-.3-6.2-1.1c1.4-1.2 3.6-2.2 6.2-2.2Z"
          fill="#F3B64C"
          fillOpacity="0.85"
        />
      </svg>

      <span className="flex flex-col leading-none">
        <span className={`font-display font-extrabold tracking-tight text-[#20251F] ${textCls}`}>
          Twiggy <span className="text-[#C44517]">Genie</span>
        </span>
        {showSubtitle && (
          <span className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#214E3A]">
            Culinary Safety AI
          </span>
        )}
      </span>
    </span>
  );
}
