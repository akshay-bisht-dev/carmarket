import { expect, test } from '@playwright/test';
import { json, login, PNG, trackErrors, useDealership } from './helpers';

test.describe('enquiry journey: customer → dealer', () => {
  test('a customer without a verified mobile is asked to verify first (rule 8)', async ({ page }) => {
    await login(page, 'unverified@carmarket.local');
    const { items } = await json(page.request, '/listings?dealer=pune-auto-hub&pageSize=5');
    await page.goto(`/cars/${items[0].slug}`);
    await page.getByRole('button', { name: 'Send enquiry' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Send code' })).toBeVisible();
  });

  test('customer enquires, dealer accepts and sees the contact details (rules 4, 5)', async ({ browser }) => {
    // Customer
    const customer = await (await browser.newContext()).newPage();
    const errors = trackErrors(customer);
    await login(customer, 'customer@carmarket.local');
    const { items } = await json(customer.request, '/listings?dealer=pune-auto-hub&pageSize=20');
    // Skip cars this customer already enquired about (the seed includes one), or the enquiry is a duplicate.
    const mine = await json(customer.request, '/leads/mine');
    const asked = new Set((mine.items ?? mine).map((l: { listingId: string | null }) => l.listingId));
    const listing = items.find((l: { id: string; type: string }) => l.type === 'USED' && !asked.has(l.id));
    await customer.goto(`/cars/${listing.slug}`);
    await customer.getByRole('button', { name: 'Send enquiry' }).click();
    const dialog = customer.getByRole('dialog');
    await dialog.locator('textarea').fill('Is this still available? I can visit on Saturday.');
    await dialog.getByRole('button', { name: 'Submit' }).click();
    await expect(dialog.getByText(/Sent!/)).toBeVisible();
    await customer.goto('/account/enquiries');
    await expect(customer.getByText(listing.title).first()).toBeVisible();
    expect(errors).toEqual([]);

    // Dealer
    const dealer = await (await browser.newContext()).newPage();
    await login(dealer, 'dealer@carmarket.local');
    await useDealership(dealer, 'pune-auto-hub');
    await dealer.goto('/dealer/leads');
    await dealer.locator('a[href^="/dealer/leads/"]', { hasText: 'Ananya Sharma' }).first().click();
    await expect(dealer.getByText('Contact details unlock when you accept the lead')).toBeVisible();
    await dealer.getByRole('button', { name: 'Accept lead' }).click();
    await expect(dealer.getByRole('link', { name: /\+919876543210/ })).toBeVisible();
  });
});

test.describe('selling a used car (rule 1)', () => {
  test('seller creates a listing, uploads photo and RC, submits; admin approves it', async ({ browser }) => {
    const seller = await (await browser.newContext()).newPage();
    const errors = trackErrors(seller);
    await login(seller, 'seller@carmarket.local');
    await seller.goto('/sell');
    await seller.getByLabel('Brand').selectOption({ label: 'Hyundai' });
    await seller.getByLabel('Model').selectOption({ label: 'Creta' });
    await seller.getByLabel('Variant').selectOption({ index: 1 });
    await seller.getByLabel('Manufacturing year').selectOption('2021');
    await seller.getByLabel('Kilometres driven').fill('36000');
    await seller.getByLabel('Registration number').fill('MH14EE1234');
    await seller.getByLabel('Price (₹)').fill('1150000');
    await seller.getByLabel('City').selectOption({ label: 'Pune' });
    await seller.getByRole('button', { name: 'Create draft & continue' }).click();
    await expect(seller).toHaveURL(/\/account\/listings\/[0-9a-f-]{36}$/);
    const listingId = seller.url().split('/').pop()!;

    await seller.locator('input[type=file][accept^="image"]').setInputFiles({ name: 'front.png', mimeType: 'image/png', buffer: PNG });
    await seller.getByRole('button', { name: 'Continue' }).click();
    await seller.locator('input[type=file][accept^="application/pdf"]').setInputFiles({ name: 'rc.png', mimeType: 'image/png', buffer: PNG });
    await expect(seller.getByText('rc.png')).toBeVisible();
    await seller.getByRole('button', { name: 'Continue' }).click();
    await seller.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(seller.getByText('Status: pending approval.')).toBeVisible();
    expect(errors).toEqual([]);

    // Not public until approved
    const mine = await json(seller.request, '/me/listings');
    const draft = (mine.items ?? mine).find((l: { id: string }) => l.id === listingId);
    // The seller may preview it, but the public cannot see it until it is approved.
    const visitor = await browser.newContext();
    expect((await visitor.request.get(`/api/v1/listings/${draft.slug}`)).status()).toBe(404);

    // Admin approves
    const admin = await (await browser.newContext()).newPage();
    await login(admin, 'admin@carmarket.local');
    await admin.goto(`/admin/listings/${draft.id}`);
    await expect(admin.getByRole('link', { name: 'Ownership documents' }).or(admin.getByText('Ownership documents'))).toBeVisible();
    await admin.getByRole('button', { name: 'Approve & publish' }).click();
    await expect(admin.getByRole('link', { name: 'View public page' })).toBeVisible();
    expect((await visitor.request.get(`/api/v1/listings/${draft.slug}`)).status()).toBe(200);
  });
});
