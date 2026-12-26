'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ClipboardList,
  LogOut,
  Menu,
  ShoppingBag,
  Sparkles,
  Store,
  User,
  X,
} from 'lucide-react';
import { TwiggyLogo } from '@/components/nav/TwiggyLogo';
import { buttonVariants } from '@/components/ui/primitives';
import { createSupabaseBrowserClient } from '@/lib/database/supabase-browser';
import { isLocalPreviewEnabled } from '@/lib/database/preview-mode';

interface AppHeaderProps {
  cartCountOverride?: number;
}

const PROTECTED_PREFIXES = ['/genie', '/profile', '/cart', '/checkout', '/orders'];

export function AppHeader({ cartCountOverride }: AppHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [userName, setUserName] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [cartCount, setCartCount] = useState<number>(cartCountOverride ?? 0);
  const [mobileMenuPath, setMobileMenuPath] = useState<string | null>(null);
  const [localPreviewMode, setLocalPreviewMode] = useState(false);
  const [geminiMissing, setGeminiMissing] = useState(false);

  const mobileMenuOpen = mobileMenuPath === pathname;
  const effectiveCartCount = cartCountOverride ?? cartCount;

  const onProtectedRoute = PROTECTED_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );

  useEffect(() => {
    let active = true;

    async function loadSessionAndCart() {
      try {
        const hRes = await fetch('/api/health').catch(() => null);
        const hJson = hRes?.ok ? await hRes.json().catch(() => null) : null;
        const previewActive = Boolean(hJson?.local_preview);
        if (active && hJson) {
          setLocalPreviewMode(previewActive);
          setGeminiMissing(Boolean(previewActive && !hJson.gemini_configured));
        }

        // Skip unauthenticated API polling on public routes to avoid noisy 401 browser errors
        const hasSupabaseCookie =
          typeof document !== 'undefined' && document.cookie.includes('sb-');
        if (!onProtectedRoute && !previewActive && !hasSupabaseCookie) {
          if (active) setAuthResolved(true);
          return;
        }

        const profRes = await fetch('/api/profile');
        if (active && profRes.ok) {
          const profJson = await profRes.json();
          if (profJson.ok && profJson.profile) {
            setUserName(profJson.profile.name || null);
            setUserEmail(profJson.profile.email || null);
          }
        } else if (active && !isLocalPreviewEnabled()) {
          try {
            const supabase = createSupabaseBrowserClient();
            const { data } = await supabase.auth.getUser();
            if (active && data.user) {
              setUserEmail(data.user.email ?? 'Signed in');
              setUserName(
                (data.user.user_metadata?.name as string | undefined) ?? null
              );
            }
          } catch {
            // Unauthenticated
          }
        }

        if (active) {
          setAuthResolved(true);
        }

        if (cartCountOverride === undefined) {
          const cartRes = await fetch('/api/cart');
          if (active && cartRes.ok) {
            const json = await cartRes.json();
            if (json.ok && Array.isArray(json.items)) {
              const totalQty = (json.items as Array<{ quantity: number }>).reduce(
                (sum, item) => sum + item.quantity,
                0
              );
              setCartCount(totalQty);
            }
          }
        }
      } catch {
        if (active) setAuthResolved(true);
      }
    }

    loadSessionAndCart();
    return () => {
      active = false;
    };
  }, [cartCountOverride, pathname, onProtectedRoute]);

  async function handleSignOut() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore
    }
    if (!localPreviewMode) {
      try {
        const supabase = createSupabaseBrowserClient();
        await supabase.auth.signOut();
      } catch {
        // Ignore
      }
    }
    setUserName(null);
    setUserEmail(null);
    setCartCount(0);
    setMobileMenuPath(null);
    router.push('/');
    router.refresh();
  }

  const navItems = [
    { href: '/restaurants', label: 'Explore Kitchens', icon: Store },
    { href: '/genie', label: 'Ask Genie', icon: Sparkles },
    {
      href: '/cart',
      label: 'Cart',
      badge: effectiveCartCount > 0 ? effectiveCartCount : undefined,
      icon: ShoppingBag,
    },
    { href: '/orders', label: 'Orders', icon: ClipboardList },
    { href: '/profile', label: 'Safety Profile', icon: User },
  ];

  const isAuthenticated = Boolean(userName || userEmail);
  const displayLabel = userName || userEmail?.split('@')[0] || 'Account';

  return (
    <header className="sticky top-0 z-40 border-b border-[#E5DFD5] bg-[#FAF8F4]/95 backdrop-blur-md">
      {geminiMissing && (
        <div className="border-b border-[#F3B64C]/50 bg-[#FEF3C7] px-4 py-1.5 text-center text-[11px] font-semibold text-[#20251F]">
          Local Demo Mode — Gemini API not connected (deterministic food assistant active)
        </div>
      )}

      <div className="mx-auto flex h-16 w-full max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <div className="flex items-center gap-2.5">
          <Link href="/" aria-label="Twiggy Genie Home">
            <TwiggyLogo size="md" />
          </Link>
          <span className="hidden rounded-full border border-[#214E3A]/20 bg-[#E9F5EE] px-2.5 py-0.5 text-[11px] font-bold text-[#214E3A] sm:inline-flex">
            Safety Verified
          </span>
        </div>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== '/' && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-[#20251F] text-[#FAF8F4]'
                    : 'text-[#555952] hover:bg-[#EFEAE0] hover:text-[#20251F]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                      active
                        ? 'bg-[#C44517] text-white'
                        : 'bg-[#E85D2A]/12 text-[#B84014]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Auth Actions */}
        <div className="hidden items-center gap-2.5 lg:flex">
          {!authResolved && onProtectedRoute ? (
            <div
              aria-hidden="true"
              className="h-9 w-36 animate-pulse rounded-xl bg-[#EFEAE0]"
            />
          ) : isAuthenticated ? (
            <>
              <Link
                href="/profile"
                className="inline-flex min-h-[38px] max-w-[170px] items-center gap-1.5 rounded-xl border border-[#E5DFD5] bg-white px-3 py-1.5 text-xs font-semibold text-[#20251F] transition hover:bg-[#F3EFE7]"
                title={userEmail ?? displayLabel}
              >
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#214E3A]" aria-hidden="true" />
                <span className="truncate">{displayLabel}</span>
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className={buttonVariants({
                  variant: 'ghost',
                  size: 'sm',
                  className: 'min-h-[38px] text-xs',
                })}
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className={buttonVariants({ variant: 'ghost', size: 'sm' })}
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className={buttonVariants({ variant: 'primary', size: 'sm' })}
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu toggle */}
        <button
          type="button"
          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-[#E5DFD5] bg-white text-[#20251F] transition hover:bg-[#F3EFE7] lg:hidden"
          onClick={() => setMobileMenuPath((prev) => (prev === pathname ? null : pathname))}
          aria-expanded={mobileMenuOpen}
          aria-label="Toggle navigation menu"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile & Tablet drawer */}
      {mobileMenuOpen && (
        <div className="border-t border-[#E5DFD5] bg-[#FAF8F4] px-4 py-3 lg:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href ||
                (item.href !== '/' && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuPath(null)}
                  className={`flex min-h-[44px] items-center justify-between rounded-xl px-3.5 py-2 text-sm font-semibold ${
                    active
                      ? 'bg-[#20251F] text-[#FAF8F4]'
                      : 'text-[#20251F] hover:bg-[#EFEAE0]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 ${active ? 'text-[#F3B64C]' : 'text-[#E85D2A]'}`}
                      aria-hidden="true"
                    />
                    {item.label}
                  </span>
                  {item.badge !== undefined && (
                    <span className="rounded-full bg-[#C44517] px-2 py-0.5 font-mono text-xs font-bold text-white">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}

            <div className="mt-2 border-t border-[#E5DFD5] pt-2.5">
              {isAuthenticated ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E5DFD5] bg-white px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#20251F]">
                      {displayLabel}
                    </p>
                    {userEmail && (
                      <p className="truncate text-[11px] text-[#555952]">
                        {userEmail}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className={buttonVariants({
                      variant: 'outline',
                      size: 'sm',
                      className: 'min-h-[40px] shrink-0',
                    })}
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign out
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Link
                    href="/login"
                    onClick={() => setMobileMenuPath(null)}
                    className={buttonVariants({
                      variant: 'outline',
                      size: 'md',
                      className: 'flex-1',
                    })}
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/signup"
                    onClick={() => setMobileMenuPath(null)}
                    className={buttonVariants({
                      variant: 'primary',
                      size: 'md',
                      className: 'flex-1',
                    })}
                  >
                    Get Started
                  </Link>
                </div>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
