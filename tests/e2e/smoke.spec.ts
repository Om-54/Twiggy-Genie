import { expect, test } from '@playwright/test';

test.describe('Twiggy Genie Public & Protected Routes Smoke E2E', () => {
  test('landing page renders core USPs, cities, and navigation links without horizontal overflow', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /deterministic receipts/i })).toBeVisible();
    await expect(page.getByText('USP 1 • Genie Safety Passport')).toBeVisible();
    await expect(page.getByText('USP 2 • Genie Smart Rescue')).toBeVisible();
    await expect(page.getByText('No listed allergen match')).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasHorizontalOverflow).toBe(false);
  });

  test('login and signup pages render accessible forms cleanly', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByLabel('Email address')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();

    await page.goto('/signup');
    await expect(page.getByLabel('Full name')).toBeVisible();
    await expect(page.getByLabel('Home City')).toBeVisible();
    await expect(page.getByLabel('Dietary Preference')).toBeVisible();
  });

  test('unauthenticated requests to /mcp and /api/cart fail closed with 401 JSON (never HTML redirect)', async ({
    request,
  }) => {
    const mcpRes = await request.post('/mcp', {
      data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    });
    expect(mcpRes.status()).toBe(401);
    const mcpJson = await mcpRes.json();
    expect(mcpJson.error_code).toBe('AUTH_REQUIRED');

    const cartRes = await request.get('/api/cart');
    expect(cartRes.status()).toBe(401);
    const cartJson = await cartRes.json();
    expect(cartJson.error_code).toBe('AUTH_REQUIRED');
  });

  test('protected pages redirect unauthenticated browsers to /login', async ({ page }) => {
    await page.goto('/genie');
    await expect(page).toHaveURL(/\/login\?next=%2Fgenie/);
  });
});
