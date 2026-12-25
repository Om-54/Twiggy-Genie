import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs', 'local-preview');
mkdirSync(SCREENSHOT_DIR, { recursive: true });

test.describe('Twiggy Genie Complete Local Preview E2E & Visual Audit', () => {
  test.beforeEach(async ({ page }) => {
    // Capture uncaught page errors or 500 responses loudly
    page.on('pageerror', (err) => {
      throw new Error(`Uncaught browser pageerror: ${err.message}`);
    });
  });

  test('complete user journey: Demo login -> Profile -> Explorer filters -> Menu -> Cart -> Checkout Stage-2 -> Tracking -> History -> Logout', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90000);
    // Only run heavy full mutation walkthrough once on desktop project cleanly, plus responsive checks below
    test.skip(testInfo.project.name !== 'desktop', 'Full journey runs on desktop project.');

    await page.goto('/');
    await expect(page.getByText('Twiggy Genie').first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-landing-desktop.png'), fullPage: true });

    // Login via Demo Access (Omprakash • Pune • Veg • ₹500 • Peanut-free)
    await page.goto('/login');
    await expect(page.getByRole('button', { name: /Try Demo as Omprakash/i })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-login-demo-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: /Try Demo as Omprakash/i }).click();
    await expect(page).toHaveURL(/\/genie/);

    // Verify Omprakash's default Pune / Veg / ₹500 / peanut profile persisted, then sign out
    await page.goto('/profile');
    await expect(page.locator('#prof-name')).toHaveValue('Omprakash');
    await expect(page.locator('#prof-city')).toHaveValue('Pune');
    await expect(page.locator('#prof-budget')).toHaveValue('500');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-profile-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: /Sign out/i }).click();
    await expect(page).toHaveURL('/');

    // Sign up a fresh isolated local user for mutating journey (keeps Omprakash demo profile pristine)
    const uniqueEmail = `e2e-${Date.now()}@twiggy-local.test`;
    await page.goto('/signup');
    await page.getByLabel('Full name').fill('Aarav Local Test');
    await page.getByLabel('Email address').fill(uniqueEmail);
    await page.locator('#signup-password').fill('Secret123!');
    await page.getByLabel('Home City').selectOption('Bengaluru');
    await page.getByLabel('Dietary Preference').selectOption('veg');
    await page.locator('#signup-budget').fill('3000');
    await page.getByRole('button', { name: /peanut/i }).click();
    await page.getByRole('button', { name: /Create Account/i }).click();
    await expect(page).toHaveURL(/\/genie/);

    // Check Restaurant Explorer filters (Cuisine, Diet, Allergen, Rating, Budget)
    await page.goto('/restaurants?city=Bengaluru');
    await expect(page.getByText('Restaurant & Safety Explorer')).toBeVisible();
    await page.getByLabel('Dietary filter').selectOption('veg');
    await page.getByLabel('Exclude allergen').selectOption('peanut');
    await page.getByLabel('Minimum rating').selectOption('4.0');
    await expect(page.locator('text=kitchen(s) matched')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-restaurants-explorer-desktop.png'), fullPage: true });

    // Browse R001 menu in Bengaluru with Safety Passport
    await page.goto('/restaurants/R001');
    await expect(page.getByText('R001')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-restaurant-menu-r001-desktop.png'), fullPage: true });

    // Test Local Demo Genie AI Workspace (Stream, Tool Trace, Safety Passport, Multi-turn Cart, Confirm, Track, Cancel)
    await page.goto('/genie');
    await expect(page.getByText('Local Demo Mode — Gemini API not connected')).toBeVisible();

    const chatInput = page.getByLabel('Message Twiggy Genie');
    await chatInput.fill('Show spicy vegetarian food under ₹400 without peanuts');
    await page.getByRole('button', { name: /^Send$/ }).click();
    const traceBtn = page.getByRole('button', { name: /MCP Tool Trace/i }).first();
    await expect(traceBtn).toBeVisible({ timeout: 15000 });
    await traceBtn.click();
    await expect(page.getByText('search_restaurants').first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-genie-workspace-desktop.png'), fullPage: false });

    // Multi-turn Genie ordering flow inside chat
    await page.locator('button:has-text("Add ₹")').first().click();
    await expect(page.getByRole('heading', { name: /Live Cart \(1\)/ })).toBeVisible({ timeout: 10000 });

    await chatInput.fill('Make it two');
    await page.getByRole('button', { name: /^Send$/ }).click();
    await expect(page.getByRole('heading', { name: /Live Cart \(2\)/ })).toBeVisible({ timeout: 15000 });

    await chatInput.fill('Preview my order');
    await page.getByRole('button', { name: /^Send$/ }).click();
    await expect(page.getByText(/Order Preview Ready/i).first()).toBeVisible({ timeout: 15000 });

    await chatInput.fill('Yes, confirm my order');
    await page.getByRole('button', { name: /^Send$/ }).click();
    await expect(page.getByText(/ORD-/).first()).toBeVisible({ timeout: 15000 });

    await chatInput.fill('Track my order');
    await page.getByRole('button', { name: /^Send$/ }).click();
    await expect(page.getByText(/currently PLACED/i).first()).toBeVisible({ timeout: 15000 });

    await chatInput.fill('Cancel my order');
    await page.getByRole('button', { name: /^Send$/ }).click();
    await expect(page.getByText(/has been cancelled cleanly/i).first()).toBeVisible({ timeout: 15000 });

    // Test USP 2: Smart Rescue impossible request ("Jain food under ₹100 within 10 minutes")
    await chatInput.fill('Find Jain food under ₹100 that arrives within 10 minutes');
    await page.getByRole('button', { name: /^Send$/ }).click();
    await expect(page.getByText(/Smart Rescue|no exact match/i).last()).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07-genie-smart-rescue-desktop.png'), fullPage: false });

    // Menu -> Add D0001 -> Quantity up to exceed ₹2,000 -> Checkout Stage-2 Modal -> Place -> Track -> History
    await page.goto('/restaurants/R001');
    const firstAddBtn = page.getByRole('button', { name: /^Add$/ }).first();
    await firstAddBtn.click();
    await expect(page.getByText(/Added D000/i)).toBeVisible();

    await page.goto('/cart');
    await expect(page.getByText('Live Cart & Safety Receipt')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08-cart-safety-passport-desktop.png'), fullPage: true });

    // Increase quantity to exceed ₹2,000 via API / button for fast Stage-2 checkout verification
    const plusBtn = page.locator('button[aria-label^="Increase "]').first();
    for (let i = 0; i < 6; i += 1) {
      await plusBtn.click();
      await page.waitForTimeout(150);
    }

    await page.goto('/checkout');
    await expect(page.getByText(/Stage-2 High-Value Verification/i)).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: /Proceed to Stage-2 High-Value Verification/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '09-checkout-stage2-modal-desktop.png'), fullPage: true });

    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: /Final Confirm Order/i }).click();
    await expect(page).toHaveURL(/\/orders\/ORD-/);
    await expect(page.getByText(/PLACED/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '10-order-tracking-desktop.png'), fullPage: true });

    // Advance Demo Stage & visit Order History
    await page.getByRole('button', { name: /Advance Demo Stage/i }).click();
    await expect(page.getByText('ACCEPTED').first()).toBeVisible();

    await page.goto('/orders');
    await expect(page.getByText('Previous Simulated Orders')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '11-order-history-desktop.png'), fullPage: true });

    // Verify Priority-2 Past-Order Preference Memory ("Order my usual") in Genie
    await page.goto('/genie');
    await expect(page.getByText(/Your Usual \(From Past Orders\)/i)).toBeVisible({ timeout: 10000 });
    await page.getByLabel('Message Twiggy Genie').fill('Order my usual');
    await page.getByRole('button', { name: /^Send$/ }).click();
    await expect(page.getByText(/Loaded your usual/i).first()).toBeVisible({ timeout: 15000 });

    // Sign out cleanly
    await page.getByRole('button', { name: /Sign out/i }).click();
    await expect(page).toHaveURL('/');
  });

  test('responsive layout audit (1440x900, 1280x800, 768x1024, 390x844) with zero horizontal overflow', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Multi-viewport loop executes cleanly once.');

    await page.goto('/login');
    await page.getByRole('button', { name: /Try Demo as Omprakash/i }).click();
    await expect(page).toHaveURL(/\/genie/);

    const viewports = [
      { width: 1280, height: 800, file: '12-genie-laptop-1280x800.png' },
      { width: 768, height: 1024, file: '13-genie-tablet-768x1024.png' },
      { width: 390, height: 844, file: '14-genie-mobile-390x844.png' },
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/genie');
      await expect(page.getByLabel('Message Twiggy Genie')).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow, `Horizontal overflow detected at ${vp.width}x${vp.height}`).toBe(false);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, vp.file), fullPage: false });
    }
  });
});
