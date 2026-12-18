import { expect, test } from '@playwright/test';
import { trackErrors } from './helpers';

test.describe('customer marketplace (signed out)', () => {
  test('home page search understands a plain-language query', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/');
    await page.getByPlaceholder(/automatic SUV under 15 lakh/i).fill('diesel SUV under 20 lakh in Pune');
    await page.getByPlaceholder(/automatic SUV under 15 lakh/i).press('Enter');
    await expect(page).toHaveURL(/\/cars\?/);
    await expect(page.locator('article').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('listing detail shows specs, price and structured data', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/cars?type=USED');
    const first = page.locator('article a[href^="/cars/"]').nth(1);
    const title = (await first.textContent())!.trim();
    await first.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.getByText('₹').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show phone number' })).toBeVisible();
    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(ld.some((s) => s.includes('"Car"'))).toBeTruthy();
    expect(errors).toEqual([]);
  });

  test('compares two cars side by side', async ({ page }) => {
    await page.goto('/cars?type=USED');
    const cards = page.locator('article');
    const t1 = (await cards.nth(0).locator('a[href^="/cars/"]').nth(1).textContent())!.trim();
    const t2 = (await cards.nth(1).locator('a[href^="/cars/"]').nth(1).textContent())!.trim();
    await cards.nth(0).getByRole('button', { name: 'Compare' }).click();
    await cards.nth(1).getByRole('button', { name: 'Compare' }).click();
    await page.getByRole('button', { name: 'Compare now' }).click();
    await expect(page.getByRole('heading', { name: 'Compare cars' })).toBeVisible();
    await expect(page.getByText(t1).first()).toBeVisible();
    await expect(page.getByText(t2).first()).toBeVisible();
  });

  test('switches the interface to Hindi', async ({ page }) => {
    await page.goto('/');
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Change language' }).click()]);
    await expect(page.getByRole('navigation', { name: 'Main' }).getByText('पुरानी कारें')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi-IN');
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Change language' }).click()]);
    await expect(page.getByRole('navigation', { name: 'Main' }).getByText('Used cars')).toBeVisible();
  });

  test('dealer page, city landing page and tools render', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/dealers/pune-auto-hub');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Pune Auto Hub');
    await page.goto('/used-cars/pune');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Pune');
    await page.goto('/tools/emi');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('publishes a sitemap and robots.txt', async ({ request }) => {
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap.match(/<url>/g)?.length ?? 0).toBeGreaterThan(50);
    expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap:');
  });

  test('unknown listings return 404', async ({ page }) => {
    const r = await page.goto('/cars/this-car-does-not-exist');
    expect(r?.status()).toBe(404);
  });
});
