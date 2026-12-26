import React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface ButtonStyleOptions {
  variant?: 'primary' | 'forest' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const BUTTON_VARIANTS: Record<NonNullable<ButtonStyleOptions['variant']>, string> = {
  primary:
    'bg-[#C44517] text-white hover:bg-[#A4370F] focus-visible:ring-[#C44517] shadow-xs',
  forest:
    'bg-[#214E3A] text-white hover:bg-[#193C2C] focus-visible:ring-[#214E3A] shadow-xs',
  secondary:
    'bg-[#F3EFE7] text-[#20251F] hover:bg-[#EAE4D8] border border-[#E5DFD5]',
  outline:
    'bg-white text-[#20251F] border border-[#E5DFD5] hover:bg-[#FAF8F4]',
  ghost: 'bg-transparent text-[#555952] hover:bg-[#F3EFE7] hover:text-[#20251F]',
  danger: 'bg-[#9F1239] text-white hover:bg-[#881337] focus-visible:ring-[#9F1239]',
};

const BUTTON_SIZES: Record<NonNullable<ButtonStyleOptions['size']>, string> = {
  sm: 'min-h-[36px] px-3 text-xs rounded-xl',
  md: 'min-h-[42px] px-4 text-sm rounded-xl',
  lg: 'min-h-[46px] px-5 text-sm rounded-2xl',
};

export function buttonVariants({
  variant = 'primary',
  size = 'md',
  className,
}: ButtonStyleOptions = {}): string {
  return cn(
    'inline-flex items-center justify-center gap-2 font-semibold transition-all duration-100 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none',
    BUTTON_VARIANTS[variant],
    BUTTON_SIZES[size],
    className
  );
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonStyleOptions['variant'];
  size?: ButtonStyleOptions['size'];
}

export function Button({
  className,
  variant = 'primary',
  size = 'md',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonVariants({ variant, size, className })}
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
        'rounded-2xl border border-[#E5DFD5] bg-white text-[#20251F] shadow-2xs',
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
        'flex min-h-[42px] w-full rounded-xl border border-[#D8D0C3] bg-white px-3.5 py-2 text-sm text-[#20251F] placeholder:text-[#6B6F67] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D2A] disabled:cursor-not-allowed disabled:opacity-50',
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
        'flex min-h-[42px] w-full rounded-xl border border-[#D8D0C3] bg-white px-3.5 py-2 text-sm text-[#20251F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D2A] disabled:cursor-not-allowed disabled:opacity-50',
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
  tone: 'pass' | 'warn' | 'fail' | 'unknown' | 'accent' | 'forest';
  children: React.ReactNode;
  className?: string;
}) {
  const styles = {
    pass: 'bg-[#E9F5EE] text-[#214E3A] border-[#214E3A]/20',
    forest: 'bg-[#214E3A] text-white border-[#214E3A]',
    warn: 'bg-[#F3B64C]/25 text-[#20251F] border-[#F3B64C]',
    fail: 'bg-[#FFE4E6] text-[#9F1239] border-[#FECDD3]',
    unknown: 'bg-[#EFEAE0] text-[#20251F] border-[#D8D0C3]',
    accent: 'bg-[#FFF0E8] text-[#B84014] border-[#E85D2A]/25',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        styles[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'overflow-hidden rounded-2xl border border-[#E5DFD5] bg-white p-4 shadow-2xs',
        className
      )}
    >
      <div className="h-36 w-full animate-pulse rounded-xl bg-[#EFEAE0]" />
      <div className="mt-3 h-4 w-2/3 animate-pulse rounded-lg bg-[#EFEAE0]" />
      <div className="mt-2 h-3 w-1/2 animate-pulse rounded-lg bg-[#F3EFE7]" />
      <div className="mt-4 flex justify-between gap-2">
        <div className="h-6 w-20 animate-pulse rounded-full bg-[#EFEAE0]" />
        <div className="h-9 w-24 animate-pulse rounded-xl bg-[#EFEAE0]" />
      </div>
    </div>
  );
}
