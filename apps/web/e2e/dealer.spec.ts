import { expect, test } from '@playwright/test';
import { login, trackErrors, useDealership } from './helpers';

const PAGES = ['/dealer', '/dealer/inventory', '/dealer/inventory/new', '/dealer/inventory/import', '/dealer/leads', '/dealer/branches', '/dealer/staff', '/dealer/offers', '/dealer/reviews', '/dealer/billing', '/dealer/wallet', '/dealer/profile'];

test.describe('dealer portal', () => {
  test('owner can open every portal page', async ({ page }) => {
    const errors = trackErrors(page);
    await login(page, 'dealer@carmarket.local');
    await useDealership(page, 'pune-auto-hub');
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('marks a car reserved from the inventory', async ({ page }) => {
    await login(page, 'dealer@carmarket.local');
    await useDealership(page, 'pune-auto-hub');
    await page.goto('/dealer/inventory');
    await page.locator('a[href^="/dealer/inventory/"]:not([href$="/new"]):not([href$="/import"])').first().click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('button', { name: /^reserved$/i }).click();
    await expect(page.getByText('Availability updated')).toBeVisible();
    await expect(page.getByRole('button', { name: /^reserved$/i })).toHaveClass(/chip-on/);
  });

  test('sales staff do not see billing', async ({ page }) => {
    await login(page, 'sales@carmarket.local');
    await useDealership(page, 'pune-auto-hub');
    await page.goto('/dealer');
    await expect(page.getByRole('link', { name: 'Leads' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /billing/i })).toHaveCount(0);
  });
});
