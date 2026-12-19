import { expect, test } from '@playwright/test';
import { json, login, PNG, trackErrors } from './helpers';

const PAGES: Array<[string, string]> = [
  ['/admin', 'Overview'], ['/admin/dealers', 'Dealers'], ['/admin/listings', 'Listings'], ['/admin/risk', 'Fraud review'], ['/admin/leads', 'Leads'],
  ['/admin/disputes', 'Lead disputes'], ['/admin/users', 'Users'], ['/admin/roles', 'Roles & permissions'], ['/admin/catalog', 'Catalogue'],
  ['/admin/pricing', 'Pricing'], ['/admin/payments', 'Payments'], ['/admin/plans', 'Plans & credit packs'], ['/admin/moderation', 'Moderation'],
  ['/admin/tickets', 'Support tickets'], ['/admin/partners', 'Service partners'], ['/admin/inspections', 'Inspections'],
  ['/admin/campaigns', 'Advertising campaigns'], ['/admin/cms', 'Content'], ['/admin/reports', 'Reports'], ['/admin/privacy', 'Privacy requests'],
  ['/admin/audit', 'Audit log'], ['/admin/settings', 'Marketplace settings'],
];

test.describe('admin panel', () => {
  test.beforeEach(async ({ page }) => login(page, 'admin@carmarket.local'));

  test('every section renders', async ({ page }) => {
    const errors = trackErrors(page);
    for (const [path, heading] of PAGES) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading }), path).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('verifies a pending dealer after approving its document (rule 2)', async ({ page }) => {
    const { items } = await json(page.request, '/admin/dealers?status=PENDING');
    await page.goto(`/admin/dealers/${items[0].id}`);
    await page.locator('table').getByRole('button', { name: 'Approve' }).first().click();
    await expect(page.locator('table').getByText('approved')).toBeVisible();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Verify dealer' }).click();
    await expect(page.getByRole('button', { name: 'Suspend' })).toBeVisible();
  });

  test('rejects a listing with a reason', async ({ page }) => {
    const { items } = await json(page.request, '/admin/listings?status=PENDING_APPROVAL');
    test.skip(!items.length, 'no pending listings left');
    await page.goto(`/admin/listings/${items[0].id}`);
    await page.getByRole('button', { name: 'Reject' }).click();
    await page.getByRole('dialog').locator('textarea').fill('Photos do not match the registration number');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText('Last decision note: Photos do not match')).toBeVisible();
  });

  test('changes a marketplace setting and the audit log records it', async ({ page }) => {
    await page.goto('/admin/settings');
    const row = page.locator('form', { hasText: 'Vehicles in a comparison' });
    await row.locator('input').fill('3');
    await row.getByRole('button', { name: 'Save' }).click();
    await expect(row.getByText('changed')).toBeVisible();
    await row.locator('input').fill('4');
    await row.getByRole('button', { name: 'Save' }).click();
    await page.goto('/admin/audit');
    await expect(page.getByText('settings.update').first()).toBeVisible();
  });

  test('reports page draws charts with a table view', async ({ page }) => {
    await page.goto('/admin/reports');
    await expect(page.getByRole('img', { name: /Listings published per day/ })).toBeVisible();
    await page.locator('figure', { hasText: 'Listings published per day' }).getByRole('button', { name: 'Table' }).click();
    await expect(page.locator('figure', { hasText: 'Listings published per day' }).locator('table')).toBeVisible();
  });

  test('reviews a fraud signal on a copied listing', async ({ page, browser }) => {
    // A brand-new seller copies the registration number of a dealer's live car.
    const seller = await (await browser.newContext()).newPage();
    const phone = `9${String(Date.now()).slice(-9)}`;
    const otp = await (await seller.request.post('/api/v1/auth/otp/request', { data: { phone } })).json();
    expect((await seller.request.post('/api/v1/auth/otp/verify', { data: { phone, code: otp.devCode, name: 'Copy Cat', acceptTerms: true } })).ok()).toBeTruthy();
    const original = (await json(page.request, '/admin/listings?status=ACTIVE&type=USED&sellerType=DEALER&pageSize=1')).items[0];
    const created = await seller.request.post('/api/v1/me/listings', { data: {
      variantId: original.variantId, year: original.year, kmDriven: original.kmDriven, ownerCount: 1, price: Number(original.pricePaise) / 100,
      cityId: original.cityId, registrationNumber: original.registrationNumber,
    } });
    expect(created.ok(), await created.text()).toBeTruthy();
    const copy = await created.json();
    await seller.request.post(`/api/v1/me/listings/${copy.id}/photos`, { multipart: { photos: { name: 'car.png', mimeType: 'image/png', buffer: PNG } } });
    await seller.request.post(`/api/v1/me/listings/${copy.id}/documents?type=RC`, { multipart: { file: { name: 'rc.png', mimeType: 'image/png', buffer: PNG } } });
    expect((await (await seller.request.post(`/api/v1/me/listings/${copy.id}/submit`)).json()).status).toBe('PENDING_APPROVAL');

    // The queue shows it first when sorted by risk, with a high-risk label.
    await page.goto('/admin/listings?status=PENDING_APPROVAL&sort=risk');
    const firstRow = page.locator('tbody tr').first();
    await expect(firstRow).toContainText(copy.title);
    await expect(firstRow).toContainText('High · 75');

    // The listing page explains the signals; the reviewer clears the new-account one.
    await firstRow.getByRole('link', { name: copy.title }).click();
    const panel = page.getByRole('region', { name: 'Fraud signals' });
    await expect(panel.getByText('Duplicate registration number')).toBeVisible();
    await expect(panel.getByRole('link', { name: original.title })).toBeVisible();
    await panel.locator('li', { hasText: 'New seller account' }).getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('dialog').locator('textarea').fill('Verified the seller by phone');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(panel.getByText(/Cleared by .*Verified the seller by phone/)).toBeVisible();
    await expect(panel.getByText('High · 60')).toBeVisible();

    // The fraud review page lists the remaining open signal.
    await page.goto('/admin/risk');
    await expect(page.locator('tbody tr', { hasText: copy.title }).first()).toContainText('Duplicate registration number');
  });

  test('a customer cannot open the admin panel', async ({ browser }) => {
    const p = await (await browser.newContext()).newPage();
    await login(p, 'customer@carmarket.local');
    const r = await p.request.get('/api/v1/admin/overview');
    expect(r.status()).toBe(403);
  });
});
