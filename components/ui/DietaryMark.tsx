import React from 'react';

export interface DietaryMarkProps {
  vegType: 'veg' | 'egg' | 'nonveg' | string;
  jainFriendly?: boolean;
  showLabel?: boolean;
  className?: string;
}

/**
 * FSSAI 2020-aligned geometric dietary indicator:
 * - Veg: Forest Green circle inside a Forest Green square frame
 * - Egg: Amber circle inside an Amber square frame
 * - Non-veg: Mahogany triangle inside a Mahogany square frame (color-vision safe shape difference)
 */
export function DietaryMark({
  vegType,
  jainFriendly = false,
  showLabel = false,
  className = '',
}: DietaryMarkProps) {
  const normalized = vegType.toLowerCase();
  const isVeg = normalized === 'veg';
  const isEgg = normalized === 'egg' || normalized === 'eggetarian';

  const color = isVeg ? '#214E3A' : isEgg ? '#B45309' : '#993B1D';
  const label = isVeg ? 'Vegetarian' : isEgg ? 'Contains Egg' : 'Non-Vegetarian';

  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <span
        role="img"
        aria-label={label}
        title={label}
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] bg-white"
        style={{ borderColor: color }}
      >
        {isVeg || isEgg ? (
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
        ) : (
          <svg
            viewBox="0 0 10 10"
            className="h-2.5 w-2.5"
            aria-hidden="true"
            fill={color}
          >
            <polygon points="5,1.2 9,8.5 1,8.5" />
          </svg>
        )}
      </span>

      {showLabel && (
        <span className="text-[11px] font-semibold text-[#20251F]/80">{label}</span>
      )}

      {jainFriendly && (
        <span className="inline-flex items-center rounded-full border border-[#214E3A]/25 bg-[#214E3A]/8 px-2 py-0.5 text-[10px] font-semibold text-[#214E3A]">
          Jain Friendly
        </span>
      )}
    </span>
  );
}
