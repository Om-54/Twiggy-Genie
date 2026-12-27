import { expect, test } from '@playwright/test';

const HYDRATION_TIMEOUT = process.env.PLAYWRIGHT_BASE_URL ? 16_000 : 7_000;

const VIEWPORTS = [
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'laptop-1280', width: 1280, height: 800 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-360', width: 360, height: 800 },
];

test.describe('Twiggy Genie Opening Animation E2E', () => {
  test('TEST 1, 2, 5, 6, 9, 10, 11: plays once (~2.2s), vanishes cleanly, keeps video playing, and stays silent on reload & internal nav', async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000);
    const hydrationErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /hydrat/i.test(msg.text())) {
        hydrationErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      hydrationErrors.push(err.message);
    });

    await page.goto('/', { waitUntil: 'commit' });
    const overlay = page.getByTestId('twiggy-intro-overlay');
    await expect(overlay).toBeVisible({ timeout: HYDRATION_TIMEOUT });
    await expect(page.getByRole('button', { name: /Skip opening animation/i })).toBeVisible();

    const overflowDuring = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowDuring).toBe(false);

    // Wait for natural 2.18s completion and full DOM removal
    await expect(overlay).toHaveCount(0, { timeout: 7000 });
    const seenFlag = await page.evaluate(() =>
      window.sessionStorage.getItem('twiggy_intro_seen_v1')
    );
    expect(seenFlag).toBe('1');

    // TEST 9 & 10: Homepage hero, USPs & ambient culinary video intact without restart/pause
    await expect(page.getByRole('heading', { name: /deterministic receipts/i })).toBeVisible();
    await expect(page.getByText('USP 1 • Genie Safety Passport')).toBeVisible();
    if (!testInfo.project.name.includes('mobile')) {
      const videoState = await page.evaluate(() => {
        const v = document.querySelector('video');
        return v ? { exists: true, paused: v.paused } : { exists: false, paused: true };
      });
      expect(videoState.exists).toBe(true);
      expect(videoState.paused).toBe(false);
    }

    // TEST 5: Reload same tab does not replay
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(350);
    await expect(overlay).toHaveCount(0);

    // TEST 6: Internal navigation to /restaurants and back to / does not replay
    await page.goto('/restaurants', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Kitchen & Safety Explorer/i })).toBeVisible({
      timeout: HYDRATION_TIMEOUT,
    });
    await page.getByRole('link', { name: /Twiggy Genie Home/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.waitForTimeout(350);
    await expect(overlay).toHaveCount(0);

    // TEST 11: Interactive search and Twiggy Care launcher work normally after completion
    await page.getByRole('button', { name: /Open Twiggy Care/i }).click();
    await expect(page.getByRole('dialog', { name: /Twiggy Care/i })).toBeVisible();
    await page.getByRole('button', { name: /Close support panel/i }).click();

    await page.getByLabel('Search dishes or cuisines').fill('Dosa');
    await page.getByRole('button', { name: /Find Food/i }).click();
    await expect(page).toHaveURL(/\/restaurants\?.*q=Dosa/);

    expect(hydrationErrors).toEqual([]);
  });

  test('TEST 3 & 4 & 7: Skip click and Escape key dismiss immediately across fresh independent sessions', async ({
    browser,
  }) => {
    // Session A: Dismiss via Skip click without clicking underlying controls
    const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageA = await ctxA.newPage();
    await pageA.goto('/', { waitUntil: 'commit' });
    const overlayA = pageA.getByTestId('twiggy-intro-overlay');
    await expect(overlayA).toBeVisible({ timeout: HYDRATION_TIMEOUT });
    await pageA.getByRole('button', { name: /Skip opening animation/i }).click();
    await expect(overlayA).toHaveCount(0, { timeout: 2000 });
    await expect(pageA).toHaveURL(/\/$/);
    await ctxA.close();

    // Session B (TEST 7 + TEST 4): Independent session sees intro and dismisses via Escape
    const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pageB = await ctxB.newPage();
    await pageB.goto('/', { waitUntil: 'commit' });
    const overlayB = pageB.getByTestId('twiggy-intro-overlay');
    await expect(overlayB).toBeVisible({ timeout: HYDRATION_TIMEOUT });
    await pageB.keyboard.press('Escape');
    await expect(overlayB).toHaveCount(0, { timeout: 2000 });
    await ctxB.close();
  });

  test('TEST 8 & 12: Reduced-motion users skip intro, and auth callback/internal entry routes never replay', async ({
    browser,
  }) => {
    const rmCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
    });
    const rmPage = await rmCtx.newPage();
    await rmPage.goto('/', { waitUntil: 'domcontentloaded' });
    await rmPage.waitForTimeout(300);
    await expect(rmPage.getByTestId('twiggy-intro-overlay')).toHaveCount(0);
    const rmAttr = await rmPage.evaluate(() => document.documentElement.dataset.tgIntro ?? null);
    expect(rmAttr).toBeNull();
    await rmCtx.close();

    // TEST 12: OAuth callback query parameter /?code=test & entering via /login never plays intro on `/`
    const cbCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const cbPage = await cbCtx.newPage();
    await cbPage.goto('/?code=oauth_callback_guard', { waitUntil: 'domcontentloaded' });
    await cbPage.waitForTimeout(250);
    await expect(cbPage.getByTestId('twiggy-intro-overlay')).toHaveCount(0);
    await cbPage.goto('/login', { waitUntil: 'domcontentloaded' });
    await cbPage.goto('/', { waitUntil: 'domcontentloaded' });
    await cbPage.waitForTimeout(250);
    await expect(cbPage.getByTestId('twiggy-intro-overlay')).toHaveCount(0);
    await cbCtx.close();
  });

  test('TEST 13 & 14: Failsafe cleans up pre-hydration curtain even if JS fails, and responsive across 6 viewports', async ({
    browser,
  }, testInfo) => {
    test.skip(
      testInfo.project.name.includes('mobile'),
      'Runs all 6 responsive viewports inside one pass cleanly.'
    );
    test.setTimeout(150_000);

    // Responsive check across all 6 required dimensions while intro is active
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const p = await ctx.newPage();
      await p.goto('/', { waitUntil: 'commit' });
      await expect(p.getByTestId('twiggy-intro-overlay')).toBeVisible({ timeout: HYDRATION_TIMEOUT });
      const metrics = await p.evaluate(() => {
        const skip = document.querySelector('[aria-label="Skip opening animation"]');
        const rect = skip ? skip.getBoundingClientRect() : null;
        return {
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          skipVisibleInViewport: Boolean(
            rect && rect.right <= window.innerWidth && rect.bottom <= window.innerHeight && rect.width > 20
          ),
        };
      });
      expect(metrics.overflowX, `Overflow at ${vp.name}`).toBe(false);
      expect(metrics.skipVisibleInViewport, `Skip visible at ${vp.name}`).toBe(true);
      await ctx.close();
    }

    // TEST 13: Aborting client JS bundles clears pre-hydration curtain via script-error failsafe (<2.5s)
    const failCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const failPage = await failCtx.newPage();
    await failPage.route('**/_next/static/**/*.js', (route) => route.abort());
    await failPage.goto('/', { waitUntil: 'domcontentloaded' });
    await failPage.waitForTimeout(2500);
    const tgAttr = await failPage.evaluate(() => document.documentElement.dataset.tgIntro ?? null);
    expect(tgAttr).toBeNull();
    await expect(failPage.getByRole('heading', { name: /deterministic receipts/i })).toBeVisible();
    await failCtx.close();
  });

  test('Local dev replay flag ?intro=replay works on localhost only', async ({ page }) => {
    const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3000';
    test.skip(!base.includes('localhost') && !base.includes('127.0.0.1'), 'Dev replay restricted to localhost');

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('twiggy-intro-overlay')).toHaveCount(0, { timeout: 4500 });

    await page.goto('/?intro=replay', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('twiggy-intro-overlay')).toBeVisible({ timeout: 2500 });
    await expect(page.getByTestId('twiggy-intro-overlay')).toHaveCount(0, { timeout: 4500 });
  });
});
