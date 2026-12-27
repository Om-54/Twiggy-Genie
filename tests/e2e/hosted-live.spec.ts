import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs', 'live-verification');
mkdirSync(SCREENSHOT_DIR, { recursive: true });

test.describe('Twiggy Genie Hosted Supabase + Real Gemini E2E Journey', () => {
  test.beforeEach(async ({ page }) => {
    page.on('pageerror', (err) => {
      throw new Error(`Uncaught browser pageerror: ${err.message}`);
    });
  });

  test('full authenticated live journey: real Supabase signup -> profile -> Gemini MCP chat -> Smart Rescue -> Stage-2 checkout -> order tracking -> logout', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180000);
    test.skip(testInfo.project.name !== 'desktop', 'Full mutating live journey runs once on desktop.');

    const email = `e2e.live.${Date.now()}@gmail.com`;

    await page.goto('/signup');
    await page.getByLabel('Full name').fill('Omprakash Live Test');
    await page.getByLabel('Email address').fill(email);
    await page.locator('#signup-password').fill('Secret123!');
    await page.getByLabel('Home City').selectOption('Bengaluru');
    await page.getByLabel('Dietary Preference').selectOption('veg');
    await page.locator('#signup-budget').fill('3000');
    await page.getByRole('button', { name: /peanut/i }).click();
    await page.getByRole('button', { name: /Create Account/i }).click();
    await expect(page).toHaveURL(/\/genie/, { timeout: 30000 });

    // Confirm production live Gemini + hosted Supabase mode (never Local Demo Mode)
    await expect(page.getByText('Local Demo Mode')).toHaveCount(0);

    // Profile persistence check across reload
    await page.goto('/profile');
    await expect(page.locator('#prof-name')).toHaveValue('Omprakash Live Test', { timeout: 15000 });
    await page.locator('#prof-name').fill('Omprakash Verified');
    await page.getByRole('button', { name: /Save Safety Profile/i }).click();
    await expect(page.getByText(/saved/i).first()).toBeVisible({ timeout: 15000 });
    await page.reload();
    await expect(page.locator('#prof-name')).toHaveValue('Omprakash Verified', { timeout: 15000 });

    // Real Gemini AI + Streamable HTTP /mcp search & Smart Rescue in /genie
    await page.goto('/genie');
    const chatInput = page.getByLabel('Message Twiggy Genie');
    await chatInput.fill('Find spicy vegetarian food under ₹400 without peanuts');
    await page.getByRole('button', { name: /^Send$/ }).click();
    const traceBtn = page.getByRole('button', { name: /MCP Tool Trace/i }).first();
    await expect(traceBtn).toBeVisible({ timeout: 35000 });
    await traceBtn.click();
    await expect(page.getByText('search_restaurants').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Listen/i })).toHaveCount(1, { timeout: 45000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-live-gemini-mcp.png'), fullPage: false });

    // Impossible Smart Rescue scenario via real Gemini + seeded Postgres
    await chatInput.fill('Find Jain food under ₹100 that arrives within 10 minutes');
    await page.getByRole('button', { name: /^Send$/ }).click();
    await expect(page.getByRole('button', { name: /Listen/i })).toHaveCount(2, { timeout: 45000 });
    await page.getByRole('button', { name: /Listen/i }).nth(1).scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-live-smart-rescue.png'), fullPage: false });

    // Restaurant Explorer & Menu -> Cart > ₹2,000 -> Stage-2 Checkout -> Order Tracking -> Advance -> History -> Logout
    await page.goto('/restaurants?city=Bengaluru');
    await expect(page.locator('text=kitchen(s) matched')).toBeVisible({ timeout: 15000 });

    await page.goto('/restaurants/R001');
    await expect(page.getByRole('button', { name: /^Add$/ }).first()).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /^Add$/ }).first().click();
    await expect(page.getByText(/Added D000/i)).toBeVisible({ timeout: 15000 });

    await page.goto('/cart');
    const plusBtn = page.locator('button[aria-label^="Increase "]').first();
    for (let i = 0; i < 2; i += 1) {
      await expect(plusBtn).toBeEnabled({ timeout: 25000 });
      await plusBtn.click();
    }
    await expect(plusBtn).toBeEnabled({ timeout: 25000 });
    await expect(page.getByText('₹1,029').first()).toBeVisible({ timeout: 15000 });
    await page.evaluate(async () => {
      await fetch('/api/cart/items/D0001', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity: 7 }),
      });
    });
    await page.reload();
    await expect(page.getByText('₹2,401').first()).toBeVisible({ timeout: 20000 });

    await page.goto('/checkout');
    await expect(page.getByText(/Stage-2 High-Value Verification/i)).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: /Proceed to Stage-2 High-Value Verification/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 20000 });
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: /Final Confirm Order/i }).click();
    await expect(page).toHaveURL(/\/orders\/ORD-/, { timeout: 20000 });
    await expect(page.getByText('Order Placed').first()).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-live-order-tracking.png'), fullPage: true });

    await page.getByRole('button', { name: /Simulate Next Stage/i }).click();
    await expect(
      page
        .getByRole('heading', { name: /^Order ORD-/ })
        .locator('..')
        .getByText('Kitchen Accepted', { exact: true })
    ).toBeVisible({ timeout: 25000 });

    await page.goto('/orders');
    await expect(page.getByText(/ORD-/).first()).toBeVisible({ timeout: 30000 });

    // Mobile responsive sanity on /genie + mobile menu sign-out
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/genie');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);

    await page.getByRole('button', { name: /Toggle navigation menu/i }).click();
    await page.getByRole('button', { name: /Sign out/i }).click();
    await expect(page).toHaveURL('/');
  });
});
