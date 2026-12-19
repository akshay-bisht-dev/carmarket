import { prisma } from './prisma.js';

/** Marketplace configuration with typed defaults. Admins override values in the settings table. */
export const SETTING_DEFAULTS = {
  'compare.maxVehicles': 4,
  'leads.responseDeadlineMinutes': 30,
  'leads.maxAssignmentAttempts': 3,
  'leads.creditsPerLead': 1,
  'leads.assignmentStrategy': 'SCORE' as 'SCORE' | 'ROUND_ROBIN',
  'leads.radiusKm': 60,
  // Business rule 9. Used-car listings always require approval (rule 1) regardless of this policy.
  'inventory.newApprovalPolicy': 'TRUSTED_AUTO' as 'AUTO' | 'MANUAL' | 'TRUSTED_AUTO',
  'inventory.trustedDealerMinApproved': 5,
  'listings.expiryDays': 90,
  'listings.maxPhotos': 20,
  'payments.gstRatePercent': 18,
  'reviews.autoPublish': false,
  'featured.pricePerDayPaise': 9900,
  'referrals.rewardCredits': 2,
  // Fraud monitoring: listings whose open risk flags add up to holdScore or more are never auto-approved.
  'fraud.holdScore': 60,
  'fraud.priceAnomalyRatio': 0.6, // flag used cars priced below this fraction of the estimated value
  'fraud.newAccountHours': 48,
  'fraud.maxListingsPerDay': 3, // per individual seller
  'fraud.maxEnquiriesPerHour': 10, // per customer
  'marketplace.supportPhone': '+911800000000',
  'marketplace.supportEmail': 'support@carmarket.local',
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
type SettingValue<K extends SettingKey> = (typeof SETTING_DEFAULTS)[K] extends number
  ? number
  : (typeof SETTING_DEFAULTS)[K] extends boolean
    ? boolean
    : (typeof SETTING_DEFAULTS)[K];

let cache: { at: number; values: Map<string, unknown> } | null = null;

async function load() {
  if (cache && Date.now() - cache.at < 10_000) return cache.values;
  const rows = await prisma.setting.findMany();
  cache = { at: Date.now(), values: new Map(rows.map((r) => [r.key, r.value])) };
  return cache.values;
}

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const values = await load();
  return (values.has(key) ? values.get(key) : SETTING_DEFAULTS[key]) as SettingValue<K>;
}

export async function allSettings() {
  const values = await load();
  return Object.entries(SETTING_DEFAULTS).map(([key, def]) => ({
    key,
    value: values.has(key) ? values.get(key) : def,
    default: def,
    overridden: values.has(key),
  }));
}

export function clearSettingsCache() {
  cache = null;
}
