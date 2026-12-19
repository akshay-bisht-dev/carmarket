import type { ModuleRouter } from '../lib/route.js';
import auth from './auth.js';
import notifications from './notifications.js';
import growth from './growth.js';
import wallet from './wallet.js';
import { catalog, geo, adminCatalog } from './catalog.js';
import { listings, me } from './listings.js';
import { leads, dealerLeads } from './leads.js';
import { dealersPublic, dealerPortal } from './dealers.js';
import inventory from './inventory.js';
import { plansPublic, dealerBilling, webhooks } from './billing.js';
import { pricing, adminPricing } from './pricing.js';
import { reviews, reports, support, inspections, partners } from './services.js';
import { privacy, files } from './privacy.js';
import { cms, adminCms } from './cms.js';
import admin, { ads } from './admin.js';
import { adminRisk } from './fraud.js';

/** Every module router, mounted under /api/v1. Order matters only for overlapping prefixes. */
export const routers: ModuleRouter[] = [
  auth, me, listings, catalog, geo, leads, dealersPublic,
  dealerPortal, inventory, dealerLeads, dealerBilling, wallet,
  plansPublic, pricing, reviews, reports, support, inspections, partners,
  notifications, growth, privacy, files, cms, ads, webhooks,
  adminCatalog, adminPricing, adminCms, adminRisk, admin,
];
