'use client';

import React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export function Button({
  className,
  variant = 'primary',
  size = 'md',
  type = 'button',
  ...props
}: ButtonProps) {
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-[#EA580C] text-white hover:bg-[#C2410C] focus-visible:ring-[#F97316] shadow-xs',
    secondary:
      'bg-[#F7F3EC] text-[#1C1917] hover:bg-[#EDE6DA] border border-[#E7E0D6]',
    outline:
      'bg-white text-[#1C1917] border border-[#E7E0D6] hover:bg-[#FFFBF5]',
    ghost: 'bg-transparent text-[#57534E] hover:bg-[#F7F3EC] hover:text-[#1C1917]',
    danger: 'bg-[#9F1239] text-white hover:bg-[#881337] focus-visible:ring-[#FB7185]',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'h-8 px-3 text-xs rounded-lg',
    md: 'h-10 px-4 text-sm rounded-xl',
    lg: 'h-11 px-5 text-sm rounded-xl',
  };

  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-[#E7E0D6] bg-white text-[#1C1917] shadow-2xs',
        className
      )}
      {...props}
    />
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'flex h-10 w-full rounded-xl border border-[#DFD5C7] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#78716C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'flex h-10 w-full rounded-xl border border-[#DFD5C7] bg-white px-3 py-2 text-sm text-[#1C1917] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    />
  );
}

export function StatusPill({
  tone,
  children,
  className,
}: {
  tone: 'pass' | 'warn' | 'fail' | 'unknown' | 'accent';
  children: React.ReactNode;
  className?: string;
}) {
  const styles = {
    pass: 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]',
    warn: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
    fail: 'bg-[#FFE4E6] text-[#9F1239] border-[#FECDD3]',
    unknown: 'bg-[#F1F5F9] text-[#334155] border-[#E2E8F0]',
    accent: 'bg-[#FFF0E5] text-[#9A3412] border-[#FED7AA]',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        styles[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
