import { expect, test } from '@playwright/test';
import { json, login, trackErrors } from './helpers';

const PAGES: Array<[string, string]> = [
  ['/admin', 'Overview'], ['/admin/dealers', 'Dealers'], ['/admin/listings', 'Listings'], ['/admin/leads', 'Leads'],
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

  test('a customer cannot open the admin panel', async ({ browser }) => {
    const p = await (await browser.newContext()).newPage();
    await login(p, 'customer@carmarket.local');
    const r = await p.request.get('/api/v1/admin/overview');
    expect(r.status()).toBe(403);
  });
});
