import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'laptop-1280', width: 1280, height: 800 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-360', width: 360, height: 800 },
];

test.describe('Twiggy Care, Traceability Gap Closures & Layout Matrix E2E', () => {
  test('AC-009: GET /api/restaurants/R999/menu fails closed with HTTP 404 JSON', async ({ request }) => {
    const res = await request.get('/api/restaurants/R999/menu');
    expect(res.status()).toBe(404);
    const json = await res.json();
    expect(json.ok).toBe(false);
    expect(json.error_code).toBe('INVALID_INPUT');
  });

  test('Public Twiggy Care privacy gate, transactional handoff, and multi-viewport zero overflow', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(120);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow, `Overflow at ${vp.name}`).toBe(false);
    }

    // Reduced-motion check pauses background hero video cleanly
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const videoPaused = await page.evaluate(() => {
      const v = document.querySelector('video');
      return v ? v.paused : null;
    });
    expect(videoPaused).toBe(true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // Open Twiggy Care as logged-out visitor
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: /Open Twiggy Care/i }).click();
    await expect(page.getByText('Hi, how can I help you today?')).toBeVisible();
    await expect(page.getByText('AI-powered support')).toBeVisible();

    // Private query fails closed cleanly without leaking order IDs
    await page.getByLabel('Ask Twiggy Care a question').fill('Where is my order?');
    await page.getByRole('button', { name: /Send support message/i }).click();
    await expect(page.getByText(/Please sign in first/i)).toBeVisible({ timeout: 25000 });
    expect(await page.locator('text=/ORD-/').count()).toBe(0);

    // Transactional handoff prepares Genie draft without ordering automatically
    await page.getByLabel('Ask Twiggy Care a question').fill('Order 2 paneer biryanis right now');
    await page.getByRole('button', { name: /Send support message/i }).click();
    await expect(page.getByText(/Continue in Genie Ordering/i)).toBeVisible({ timeout: 25000 });
  });

  test('Authenticated M1-M6 gap closures: profile coordinates ETA (AC-080), Show me how guide, Genie 2-turn & reload (AC-030/032/077), Safe Reorder block (AC-060), and 5-stage DELIVERED (AC-078)', async ({
    page,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name.includes('mobile'),
      'Mutating live Gemini/order closure suite runs once per desktop target; mobile viewports tested inside.'
    );
    test.setTimeout(180_000);

    const uniqueEmail = `e2e-gaps-${Date.now()}@gmail.com`;
    await page.goto('/signup');
    await page.getByLabel('Full name').fill('Gap Closure User');
    await page.getByLabel('Email address').fill(uniqueEmail);
    await page.getByLabel('Password (min 6 characters)').fill('TwiggyGaps#2026');
    await page.getByLabel('Home City').selectOption('Bengaluru');
    await page.getByLabel('Dietary Preference').selectOption('veg');
    await page.locator('#signup-budget').fill('900');
    await page.getByRole('button', { name: /Create Account & Open Genie/i }).click();
    await expect(page).toHaveURL(/\/genie/, { timeout: 35000 });

    // 1. Test Twiggy Care Show me how interactive tour -> lands on /profile diet spotlight
    await page.getByRole('button', { name: /Open Twiggy Care/i }).click();
    await page.getByLabel('Ask Twiggy Care a question').fill('How do I change my diet?');
    await page.getByRole('button', { name: /Send support message/i }).click();
    await expect(page.getByRole('button', { name: /Show me how/i })).toBeVisible({ timeout: 25000 });
    await page.getByRole('button', { name: /Show me how/i }).click();
    await expect(page).toHaveURL(/\/profile/, { timeout: 25000 });
    await expect(page.getByText(/Step 1 of 2/i)).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /Exit guided tour/i }).click();

    // 2. AC-080: Custom lat/lng in /profile updates live Haversine ETA
    await page.goto('/restaurants');
    const firstMenuLink = page.locator('a[href^="/restaurants/R"]').first();
    await expect(firstMenuLink).toBeVisible({ timeout: 25000 });
    const restHref = (await firstMenuLink.getAttribute('href')) || '/restaurants/R001';
    await page.goto(restHref);
    const etaLocator = page.locator('text=/\\d+ min/').first();
    await expect(etaLocator).toBeVisible({ timeout: 25000 });
    const initialEtaText = await etaLocator.textContent();

    await page.goto('/profile');
    await page.locator('summary:has-text("Custom Delivery Coordinates")').click();
    // Move ~25 km north-east so urban Haversine ETA measurably changes
    await page.getByLabel('Custom Latitude').fill('13.1500');
    await page.getByLabel('Custom Longitude').fill('77.7800');
    await page.getByRole('button', { name: /Save Safety Profile/i }).click();
    await expect(page.getByText(/Safety profile.*saved/i)).toBeVisible({ timeout: 25000 });
    await page.goto(restHref);
    await expect(etaLocator).toBeVisible({ timeout: 25000 });
    const updatedEtaText = await etaLocator.textContent();
    expect(updatedEtaText).toBeTruthy();
    expect(updatedEtaText).not.toBe(initialEtaText);

    // Reset coordinates cleanly to city center before Genie turns
    await page.goto('/profile');
    await page.locator('summary:has-text("Custom Delivery Coordinates")').click();
    await page.getByRole('button', { name: /Reset to Default/i }).click();
    await page.getByRole('button', { name: /Save Safety Profile/i }).click();
    await expect(page.getByText(/Safety profile.*saved/i)).toBeVisible({ timeout: 35000 });

    // 3. AC-030, AC-032, AC-077: Live 2-turn Genie MCP conversation + latency badge + persisted reload
    await page.goto('/genie');
    const composer = page.getByLabel('Message Twiggy Genie');
    await composer.fill('Find Mysore Masala Dosa at Sweet Corner 85 in Bengaluru');
    await page.getByRole('button', { name: /^Send$/ }).click();
    await expect(page.getByText(/Verified \d+ backend check/i).first()).toBeVisible({ timeout: 35000 });
    // Wait until streaming finishes so latency metadata & card actions are rendered cleanly
    await expect(page.getByRole('button', { name: /^Send$/ })).toBeVisible({ timeout: 60000 });
    await expect(page.locator('text=/\\d+\\.\\ds|\\d+ms/').first()).toBeVisible({ timeout: 10000 });

    // Turn 2: add verified item & ask "Make it two please"
    await expect(page.getByRole('button', { name: /Add ₹/i }).first()).toBeVisible({ timeout: 25000 });
    await page.getByRole('button', { name: /Add ₹/i }).first().click();
    await expect(page.getByText(/Live Cart \(1\)/)).toBeVisible({ timeout: 25000 });

    await composer.fill('Make it two please');
    await page.getByRole('button', { name: /^Send$/ }).click();
    await expect(page.getByRole('button', { name: /^Send$/ })).toBeVisible({ timeout: 60000 });
    await expect(page.getByText(/Live Cart \(2\)/)).toBeVisible({ timeout: 25000 });

    // Reload /genie -> AC-030 verifies session thread and persisted MCP trace return cleanly
    await page.reload();
    await expect(page.getByText(/Verified \d+ backend check/i).first()).toBeVisible({ timeout: 25000 });

    // 4. AC-078: Place order & advance tracker UI all the way to DELIVERED (confirming cancel locks after PREPARING)
    await page.goto('/checkout');
    await page.getByRole('button', { name: /Confirm Simulated Order/i }).click();
    await expect(page).toHaveURL(/\/orders\/ORD-/, { timeout: 35000 });
    const ordId = page.url().split('/orders/')[1]?.split('?')[0] ?? '';
    expect(ordId).toMatch(/^ORD-/);

    for (const expectedStage of [
      'Kitchen Accepted',
      'Preparing Food',
      'Out for Delivery',
      'Delivered',
    ]) {
      await page.getByRole('button', { name: /Simulate Next Stage/i }).click();
      await expect(
        page
          .getByRole('heading', { name: /^Order ORD-/ })
          .locator('..')
          .getByText(expectedStage, { exact: true })
      ).toBeVisible({ timeout: 25000 });
      if (expectedStage === 'Preparing Food') {
        await expect(page.getByRole('button', { name: /Cancel Order/i })).toHaveCount(0, {
          timeout: 15000,
        });
      }
      if (expectedStage === 'Delivered') {
        await expect(page.getByRole('button', { name: /Simulate Next Stage/i })).toHaveCount(0, {
          timeout: 15000,
        });
      }
    }

    // 5. AC-060: Verify /orders Safe Reorder blocks when user adds matching allergen or switches city
    await page.goto('/profile');
    await page.getByLabel('City').selectOption('Mumbai');
    await page.getByRole('button', { name: /Save Safety Profile/i }).click();
    await expect(page.getByText(/Safety profile.*saved/i)).toBeVisible({ timeout: 25000 });

    await page.goto('/orders');
    await page.getByRole('button', { name: /Safe Reorder/i }).first().click();
    await expect(page.getByText(/Reorder blocked by Safety Passport/i)).toBeVisible({ timeout: 25000 });

    // Silence unused request warning cleanly
    expect(request).toBeTruthy();
  });
});
