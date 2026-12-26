import React from 'react';

export function TwiggyCareIcon({
  size = 28,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Warm Forest Green chat-bubble base */}
      <path
        d="M20 4C11.163 4 4 10.67 4 18.9c0 3.74 1.486 7.16 3.94 9.77-.36 2.55-1.58 5.2-1.76 5.56-.21.43.14.92.6.82 2.49-.55 5.47-1.69 7.31-2.61 1.85.56 3.84.86 5.91.86 8.837 0 16-6.67 16-14.9S28.837 4 20 4Z"
        fill="#214E3A"
      />
      {/* Subtle support headset arc */}
      <path
        d="M11.8 18.7a8.2 8.2 0 0 1 16.4 0"
        stroke="#F3B64C"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      {/* Saffron support ear/node accent */}
      <circle cx="20" cy="10.4" r="1.75" fill="#F3B64C" />
      {/* Signature Terracotta culinary cloche dome */}
      <path
        d="M13 22.8c0-3.866 3.134-7 7-7s7 3.134 7 7H13Z"
        fill="#E85D2A"
      />
      {/* Warm ivory platter underline */}
      <rect x="11.5" y="24.2" width="17" height="2.2" rx="1.1" fill="#FAF8F4" />
    </svg>
  );
}
