/**
 * Guards isolated development-only Local Preview Mode.
 * Always fails closed in production (`NODE_ENV === 'production'`), on Vercel,
 * or when hosted Supabase credentials are configured.
 */
export function isLocalPreviewEnabled(): boolean {
  if (process.env.TWIGGY_LOCAL_PREVIEW !== 'true') return false;
  if (process.env.VERCEL || process.env.VERCEL_ENV) return false;
  if (process.env.NODE_ENV === 'production') return false;
  if ((process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim().length > 0) return false;
  return true;
}
