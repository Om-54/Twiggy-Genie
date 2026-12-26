'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LogOut,
  Menu,
  ShoppingBag,
  Sparkles,
  Store,
  User,
  ClipboardList,
  X,
} from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/database/supabase-browser';
import { Button } from '@/components/ui/primitives';

export function AppHeader({
  cartCount,
}: {
  cartCount?: number;
}) {
  const pathname = usePathname();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [localPreview, setLocalPreview] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => res.json())
      .then(async (health) => {
        if (!active) return;
        if (health.local_preview) {
          setLocalPreview(true);
          const localRes = await fetch('/api/local/auth');
          const localJson = await localRes.json();
          if (active) {
            setUserEmail(localJson.user?.email ?? null);
          }
          return;
        }
        try {
          const supabase = createSupabaseBrowserClient();
          const { data } = await supabase.auth.getUser();
          if (active) {
            setUserEmail(data.user?.email ?? null);
          }
        } catch {
          // Env unconfigured in static test
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname]);

  async function handleSignOut() {
    try {
      if (localPreview) {
        await fetch('/api/local/auth', { method: 'DELETE' });
      } else {
        const supabase = createSupabaseBrowserClient();
        await supabase.auth.signOut();
      }
      setUserEmail(null);
      window.location.assign(new URL('/', window.location.origin).href);
    } catch {
      // Ignore
    }
  }

  const navLinks = [
    { href: '/genie', label: 'Genie AI', icon: Sparkles },
    { href: '/restaurants', label: 'Restaurants', icon: Store },
    { href: '/cart', label: 'Cart', icon: ShoppingBag, badge: cartCount },
    { href: '/orders', label: 'Orders', icon: ClipboardList },
    { href: '/profile', label: 'Profile', icon: User },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[#E7E0D6] bg-[#FFFBF5]/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#EA580C] to-[#FB7185] text-white shadow-xs">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <span className="font-display text-lg font-extrabold tracking-tight text-[#1C1917]">
              Twiggy Genie
            </span>
            <span className="ml-2 hidden rounded-full bg-[#FFF0E5] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#9A3412] sm:inline-block">
              MCP Food AI
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          {navLinks.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== '/' && pathname.startsWith(`${item.href}/`));
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={item.href === '/restaurants'}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#FFF0E5] text-[#9A3412]'
                    : 'text-[#57534E] hover:bg-[#F7F3EC] hover:text-[#1C1917]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="ml-0.5 rounded-full bg-[#EA580C] px-1.5 py-0.2 text-[11px] font-bold text-white">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          {userEmail ? (
            <>
              <span className="max-w-[160px] truncate text-xs text-[#57534E]">
                {userEmail}
              </span>
              <Button variant="ghost" size="sm" onClick={handleSignOut}>
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Link href="/login">
                <Button variant="ghost" size="sm">
                  Sign in
                </Button>
              </Link>
              <Link href="/signup">
                <Button size="sm">Get Started</Button>
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E7E0D6] bg-white text-[#1C1917] md:hidden"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#E7E0D6] bg-[#FFFBF5] px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {navLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-[#F7F3EC]"
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-[#EA580C]" />
                    {item.label}
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="rounded-full bg-[#EA580C] px-2 py-0.5 text-xs font-bold text-white">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
            <div className="mt-2 border-t border-[#E7E0D6] pt-2">
              {userEmail ? (
                <Button
                  variant="outline"
                  className="w-full justify-start"
                  onClick={handleSignOut}
                >
                  <LogOut className="h-4 w-4" />
                  Sign out ({userEmail})
                </Button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Link href="/login" onClick={() => setMobileOpen(false)}>
                    <Button variant="outline" className="w-full">
                      Sign in
                    </Button>
                  </Link>
                  <Link href="/signup" onClick={() => setMobileOpen(false)}>
                    <Button className="w-full">Sign up</Button>
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
