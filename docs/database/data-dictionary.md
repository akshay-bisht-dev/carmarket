# Data dictionary

Generated from `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations` by `npm run docs:db -w @carmarket/api`. Do not edit by hand.

Conventions: UUID primary keys (`gen_random_uuid` via Prisma `uuid()`), snake_case tables and columns, timestamps in UTC (`timestamptz`), money as BIGINT **paise** (₹1 = 100 paise), and private data (registration numbers, VINs, MFA secrets) encrypted with AES-256-GCM before storage.

## Contents

- **Identity & access**: [users](#users), [roles](#roles), [permissions](#permissions), [role_permissions](#role_permissions), [user_roles](#user_roles), [sessions](#sessions), [otp_challenges](#otp_challenges), [consents](#consents), [privacy_requests](#privacy_requests)
- **Geography**: [states](#states), [cities](#cities), [pincodes](#pincodes)
- **Vehicle catalogue**: [brands](#brands), [models](#models), [generations](#generations), [variants](#variants)
- **Dealers**: [dealers](#dealers), [dealer_branches](#dealer_branches), [dealer_members](#dealer_members), [dealer_performance](#dealer_performance)
- **Documents (private storage)**: [documents](#documents)
- **Listings & inventory**: [listings](#listings), [listing_photos](#listing_photos), [listing_status_history](#listing_status_history), [listing_price_history](#listing_price_history), [listing_views](#listing_views), [inventory_imports](#inventory_imports)
- **Customer engagement**: [favourites](#favourites), [saved_searches](#saved_searches)
- **Leads**: [leads](#leads), [lead_assignments](#lead_assignments), [lead_activities](#lead_activities), [lead_disputes](#lead_disputes)
- **Subscriptions, wallet & payments**: [plans](#plans), [subscriptions](#subscriptions), [wallets](#wallets), [ledger_entries](#ledger_entries), [credit_packs](#credit_packs), [payments](#payments), [refunds](#refunds), [invoices](#invoices), [invoice_sequences](#invoice_sequences)
- **Pricing**: [city_prices](#city_prices), [road_tax_rules](#road_tax_rules), [dealer_offers](#dealer_offers)
- **Reviews, moderation & support**: [model_reviews](#model_reviews), [dealer_reviews](#dealer_reviews), [reports](#reports), [support_tickets](#support_tickets), [ticket_messages](#ticket_messages)
- **Service partners (inspection, finance, insurance)**: [service_partners](#service_partners), [partner_offers](#partner_offers), [partner_enquiries](#partner_enquiries), [inspection_bookings](#inspection_bookings), [inspection_reports](#inspection_reports)
- **Advertising**: [ad_campaigns](#ad_campaigns)
- **Notifications, growth & analytics**: [notifications](#notifications), [push_subscriptions](#push_subscriptions), [referrals](#referrals), [analytics_events](#analytics_events)
- **Administration**: [audit_logs](#audit_logs), [settings](#settings)
- **Fraud monitoring**: [risk_flags](#risk_flags)
- **CMS (schema: cms)**: [pages](#pages), [articles](#articles), [banners](#banners)
- [Enumerations](#enumerations)

## Identity & access

### users

`marketplace.users` (Prisma model `User`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `email` | String | yes | unique | stored lower-cased |
| `phone` | String | yes | unique | E.164, e.g. +919876543210 |
| `name` | String | yes |  |  |
| `password_hash` | String | yes |  |  |
| `google_sub` | String | yes | unique |  |
| `email_verified_at` | DateTime | yes |  |  |
| `phone_verified_at` | DateTime | yes |  |  |
| `locale` | enum Locale | no | default en |  |
| `status` | enum UserStatus | no | default ACTIVE |  |
| `mfa_enabled` | Boolean | no | default false |  |
| `mfa_secret` | String | yes |  | AES-256-GCM encrypted |
| `city_id` | String (Uuid) | yes | FK → cities |  |
| `referral_code` | String | yes | unique |  |
| `last_login_at` | DateTime | yes |  |  |
| `created_at` | DateTime | no | default now() |  |
| `updated_at` | DateTime | no | auto-updated |  |
| `deleted_at` | DateTime | yes |  |  |

- Index: (status)

Referenced by: `user_roles` (many), `sessions` (many), `dealer_members` (many), `listings` (many), `favourites` (many), `saved_searches` (many), `leads` (many), `documents` (many), `model_reviews` (many), `dealer_reviews` (many), `reports` (many), `support_tickets` (many), `ticket_messages` (many), `consents` (many), `privacy_requests` (many), `notifications` (many), `push_subscriptions` (many), `inspection_bookings` (many), `partner_enquiries` (many), `referrals` (many), `referrals`, `risk_flags` (many), `listing_views` (many), `lead_activities` (many)

### roles

`marketplace.roles` (Prisma model `Role`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `key` | String | no | unique | e.g. CUSTOMER, ADMIN |
| `name` | String | no |  |  |
| `description` | String | yes |  |  |
| `is_system` | Boolean | no | default false |  |
| `privileged` | Boolean | no | default false | requires MFA |
| `created_at` | DateTime | no | default now() |  |

Referenced by: `role_permissions` (many), `user_roles` (many)

### permissions

`marketplace.permissions` (Prisma model `Permission`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `key` | String | no | unique | e.g. listings.approve |
| `description` | String | yes |  |  |

Referenced by: `role_permissions` (many)

### role_permissions

`marketplace.role_permissions` (Prisma model `RolePermission`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `role_id` | String (Uuid) | no | FK → roles |  |
| `permission_id` | String (Uuid) | no | FK → permissions |  |

- Composite primary key: (roleId, permissionId)

### user_roles

`marketplace.user_roles` (Prisma model `UserRole`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `user_id` | String (Uuid) | no | FK → users |  |
| `role_id` | String (Uuid) | no | FK → roles |  |
| `granted_by` | String (Uuid) | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Composite primary key: (userId, roleId)

### sessions

`marketplace.sessions` (Prisma model `Session`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `user_id` | String (Uuid) | no | FK → users |  |
| `refresh_token_hash` | String | no | unique |  |
| `user_agent` | String | yes |  |  |
| `ip` | String | yes |  |  |
| `mfa_verified` | Boolean | no | default false |  |
| `expires_at` | DateTime | no |  |  |
| `revoked_at` | DateTime | yes |  |  |
| `created_at` | DateTime | no | default now() |  |
| `last_used_at` | DateTime | no | default now() |  |

- Index: (userId)

### otp_challenges

`marketplace.otp_challenges` (Prisma model `OtpChallenge`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `phone` | String | no |  |  |
| `purpose` | String | no |  | LOGIN \| VERIFY_PHONE |
| `code_hash` | String | no |  |  |
| `attempts` | Int | no | default 0 |  |
| `expires_at` | DateTime | no |  |  |
| `consumed_at` | DateTime | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (phone, createdAt)

### consents

`marketplace.consents` (Prisma model `Consent`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `user_id` | String (Uuid) | no | FK → users |  |
| `purpose` | String | no |  | TERMS \| PRIVACY \| MARKETING_EMAIL \| MARKETING_SMS \| MARKETING_WHATSAPP \| PARTNER_SHARING |
| `granted` | Boolean | no |  |  |
| `version` | String | no |  |  |
| `ip` | String | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (userId, purpose, createdAt)

### privacy_requests

`marketplace.privacy_requests` (Prisma model `PrivacyRequest`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `user_id` | String (Uuid) | no | FK → users |  |
| `type` | enum PrivacyRequestType | no |  |  |
| `status` | enum PrivacyRequestStatus | no | default RECEIVED |  |
| `details` | String | yes |  |  |
| `resolution` | String | yes |  |  |
| `handled_by_id` | String (Uuid) | yes |  |  |
| `created_at` | DateTime | no | default now() |  |
| `completed_at` | DateTime | yes |  |  |

## Geography

### states

`marketplace.states` (Prisma model `State`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `code` | String | no | PK | ISO 3166-2:IN subdivision code, e.g. MH |
| `name` | String | no |  |  |
| `name_hi` | String | yes |  |  |

Referenced by: `cities` (many), `road_tax_rules` (many)

### cities

`marketplace.cities` (Prisma model `City`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `name` | String | no |  |  |
| `name_hi` | String | yes |  |  |
| `slug` | String | no | unique |  |
| `state_code` | String | no | FK → states |  |
| `lat` | Float | no |  |  |
| `lng` | Float | no |  |  |
| `is_popular` | Boolean | no | default false |  |

- Index: (stateCode)

Referenced by: `pincodes` (many), `listings` (many), `dealer_branches` (many), `users` (many), `city_prices` (many), `leads` (many)

### pincodes

`marketplace.pincodes` (Prisma model `Pincode`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `code` | String | no | PK | 6 digits |
| `city_id` | String (Uuid) | no | FK → cities |  |
| `area` | String | yes |  |  |
| `lat` | Float | no |  |  |
| `lng` | Float | no |  |  |

- Index: (cityId)

## Vehicle catalogue

### brands

`marketplace.brands` (Prisma model `Brand`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `name` | String | no | unique |  |
| `slug` | String | no | unique |  |
| `logo_url` | String | yes |  |  |
| `country` | String | yes |  |  |
| `is_active` | Boolean | no | default true |  |
| `sort_order` | Int | no | default 0 |  |
| `created_at` | DateTime | no | default now() |  |

Referenced by: `models` (many), `ad_campaigns` (many)

### models

`marketplace.models` (Prisma model `Model`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `brand_id` | String (Uuid) | no | FK → brands |  |
| `name` | String | no |  |  |
| `slug` | String | no |  |  |
| `body_type` | enum BodyType | no |  |  |
| `description` | String | yes |  |  |
| `image_url` | String | yes |  |  |
| `is_active` | Boolean | no | default true |  |
| `launched_at` | DateTime | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Unique: (brandId, slug)
- Index: (bodyType)

Referenced by: `generations` (many), `model_reviews` (many), `leads` (many), `dealer_offers` (many)

### generations

`marketplace.generations` (Prisma model `Generation`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `model_id` | String (Uuid) | no | FK → models |  |
| `name` | String | no |  | e.g. "2nd Gen (2020–present)" |
| `start_year` | Int | no |  |  |
| `end_year` | Int | yes |  |  |

- Unique: (modelId, name)

Referenced by: `variants` (many)

### variants

`marketplace.variants` (Prisma model `Variant`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `generation_id` | String (Uuid) | no | FK → generations |  |
| `name` | String | no |  |  |
| `slug` | String | no |  |  |
| `fuel` | enum FuelType | no |  |  |
| `transmission` | enum Transmission | no |  |  |
| `engine_cc` | Int | yes |  |  |
| `battery_kwh` | Float | yes |  |  |
| `power_bhp` | Float | yes |  |  |
| `torque_nm` | Float | yes |  |  |
| `seating` | Int | no |  |  |
| `mileage_kmpl` | Float | yes |  |  |
| `range_km` | Int | yes |  |  |
| `ex_showroom_paise` | BigInt | yes |  | national reference price |
| `specs` | Json | no | default "{}" | grouped spec sheet: { "Dimensions": { "Length (mm)": 4300 } } |
| `features` | String[] | no | default [] |  |
| `is_active` | Boolean | no | default true |  |
| `created_at` | DateTime | no | default now() |  |

- Unique: (generationId, slug)
- Index: (fuel, transmission)

Referenced by: `listings` (many), `city_prices` (many), `dealer_offers` (many)

## Dealers

### dealers

`marketplace.dealers` (Prisma model `Dealer`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `legal_name` | String | no |  |  |
| `display_name` | String | no |  |  |
| `slug` | String | no | unique |  |
| `gstin` | String | yes | unique |  |
| `pan` | String | yes |  |  |
| `state_code` | String | no |  | place of supply for GST |
| `email` | String | yes |  |  |
| `phone` | String | no |  |  |
| `whatsapp` | String | yes |  |  |
| `website` | String | yes |  |  |
| `description` | String | yes |  |  |
| `logo_url` | String | yes |  |  |
| `brands_sold` | String[] | no | default [] | brand slugs for authorised dealers |
| `status` | enum DealerStatus | no | default PENDING |  |
| `verified_at` | DateTime | yes |  |  |
| `verified_by_id` | String (Uuid) | yes |  |  |
| `rejection_reason` | String | yes |  |  |
| `rating_avg` | Float | no | default 0 |  |
| `rating_count` | Int | no | default 0 |  |
| `accepts_leads` | Boolean | no | default true |  |
| `created_at` | DateTime | no | default now() |  |
| `updated_at` | DateTime | no | auto-updated |  |

- Index: (status)

Referenced by: `dealer_branches` (many), `dealer_members` (many), `listings` (many), `documents` (many), `lead_assignments` (many), `leads` (many), `subscriptions` (many), `wallets`, `payments` (many), `invoices` (many), `dealer_reviews` (many), `dealer_offers` (many), `inventory_imports` (many), `lead_disputes` (many), `ad_campaigns` (many), `dealer_performance`

### dealer_branches

`marketplace.dealer_branches` (Prisma model `DealerBranch`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `dealer_id` | String (Uuid) | no | FK → dealers |  |
| `name` | String | no |  |  |
| `address` | String | no |  |  |
| `city_id` | String (Uuid) | no | FK → cities |  |
| `pincode` | String | no |  |  |
| `lat` | Float | no |  |  |
| `lng` | Float | no |  |  |
| `phone` | String | yes |  |  |
| `whatsapp` | String | yes |  |  |
| `hours` | String | yes |  |  |
| `is_primary` | Boolean | no | default false |  |
| `is_active` | Boolean | no | default true |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (cityId)
- Index: (dealerId)

Referenced by: `listings` (many), `dealer_members` (many)

### dealer_members

`marketplace.dealer_members` (Prisma model `DealerMember`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `dealer_id` | String (Uuid) | no | FK → dealers |  |
| `user_id` | String (Uuid) | no | FK → users |  |
| `role` | enum DealerMemberRole | no |  |  |
| `branch_id` | String (Uuid) | yes | FK → dealer_branches | restrict to a branch (null = all branches) |
| `permissions` | String[] | no | default [] | fine-grained staff permissions, e.g. ["inventory.write","leads.read"] |
| `is_active` | Boolean | no | default true |  |
| `created_at` | DateTime | no | default now() |  |

- Unique: (dealerId, userId)
- Index: (userId)

### dealer_performance

`marketplace.dealer_performance` (Prisma model `DealerPerformance`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `dealer_id` | String (Uuid) | no | PK, FK → dealers |  |
| `leads_assigned` | Int | no | default 0 |  |
| `leads_accepted` | Int | no | default 0 |  |
| `leads_expired` | Int | no | default 0 |  |
| `leads_won` | Int | no | default 0 |  |
| `avg_response_seconds` | Int | no | default 0 |  |
| `score` | Float | no | default 50 | 0–100, used by the assignment engine |
| `updated_at` | DateTime | no | auto-updated |  |

## Documents (private storage)

### documents

`marketplace.documents` (Prisma model `Document`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `owner_id` | String (Uuid) | no | FK → users |  |
| `dealer_id` | String (Uuid) | yes | FK → dealers |  |
| `listing_id` | String (Uuid) | yes | FK → listings |  |
| `type` | enum DocumentType | no |  |  |
| `storage_key` | String | no | unique | object key in the private bucket, never a public URL |
| `original_name` | String | no |  |  |
| `mime_type` | String | no |  |  |
| `size_bytes` | Int | no |  |  |
| `sha256` | String | no |  |  |
| `status` | enum DocumentStatus | no | default PENDING |  |
| `reviewed_by_id` | String (Uuid) | yes |  |  |
| `review_note` | String | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (dealerId)
- Index: (listingId)

## Listings & inventory

### listings

`marketplace.listings` (Prisma model `Listing`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `slug` | String | no | unique |  |
| `type` | enum ListingType | no |  |  |
| `seller_type` | enum SellerType | no |  |  |
| `dealer_id` | String (Uuid) | yes | FK → dealers |  |
| `branch_id` | String (Uuid) | yes | FK → dealer_branches |  |
| `seller_user_id` | String (Uuid) | yes | FK → users |  |
| `variant_id` | String (Uuid) | no | FK → variants |  |
| `brand_id` | String (Uuid) | no |  | denormalised from the catalogue for fast filtering/facets (kept in sync by the listing service) |
| `model_id` | String (Uuid) | no |  |  |
| `fuel` | enum FuelType | no |  |  |
| `transmission` | enum Transmission | no |  |  |
| `body_type` | enum BodyType | no |  |  |
| `title` | String | no |  |  |
| `description` | String | yes |  |  |
| `year` | Int | no |  |  |
| `km_driven` | Int | no | default 0 |  |
| `owner_count` | Int | no | default 0 |  |
| `color` | String | yes |  |  |
| `registration_state` | String | yes |  |  |
| `registration_number` | String | yes |  | private — never exposed publicly |
| `vin` | String | yes |  | private |
| `registration_hash` | String | yes |  | Keyed HMAC "blind indexes" of the normalised registration number and VIN, so duplicates are found with an index lookup without decrypting every listing. Not reversible without DATA_ENCRYPTION_KEY. |
| `vin_hash` | String | yes |  |  |
| `risk_score` | Int | no | default 0 | 0–100, from open risk flags |
| `insurance_valid_till` | DateTime | yes |  |  |
| `price_paise` | BigInt | no |  |  |
| `price_kind` | enum PriceKind | no | default VERIFIED |  |
| `negotiable` | Boolean | no | default true |  |
| `stock_count` | Int | no | default 1 |  |
| `city_id` | String (Uuid) | no | FK → cities |  |
| `pincode` | String | yes |  |  |
| `lat` | Float | no |  |  |
| `lng` | Float | no |  |  |
| `status` | enum ListingStatus | no | default DRAFT |  |
| `availability` | enum Availability | no | default IN_STOCK |  |
| `rejection_reason` | String | yes |  |  |
| `approved_by_id` | String (Uuid) | yes |  |  |
| `approved_at` | DateTime | yes |  |  |
| `published_at` | DateTime | yes |  |  |
| `expires_at` | DateTime | yes |  |  |
| `featured_until` | DateTime | yes |  |  |
| `view_count` | Int | no | default 0 |  |
| `external_ref` | String | yes |  | dealer stock number from imports |
| `created_at` | DateTime | no | default now() |  |
| `updated_at` | DateTime | no | auto-updated |  |

- Unique: (dealerId, externalRef)
- Index: (status, type, cityId)
- Index: (variantId)
- Index: (brandId, modelId)
- Index: (fuel, transmission, bodyType)
- Index: (pricePaise)
- Index: (sellerUserId)
- Index: (lat, lng)
- Index: (registrationHash)
- Index: (vinHash)
- Index: (status, riskScore)
- Check `listing_price_positive`: "price_paise" > 0
- Check `listing_seller_consistency`: ("seller_type" = 'DEALER' AND "dealer_id" IS NOT NULL) OR ("seller_type" = 'INDIVIDUAL' AND "seller_user_id" IS NOT NULL AND "dealer_id" IS NULL)
- Generated `search_text` tsvector column with GIN index for full-text search

Referenced by: `listing_photos` (many), `documents` (many), `listing_status_history` (many), `listing_price_history` (many), `risk_flags` (many), `favourites` (many), `leads` (many), `inspection_bookings` (many), `listing_views` (many)

### listing_photos

`marketplace.listing_photos` (Prisma model `ListingPhoto`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `listing_id` | String (Uuid) | no | FK → listings |  |
| `url` | String | no |  |  |
| `caption` | String | yes |  |  |
| `sort_order` | Int | no | default 0 |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (listingId, sortOrder)

### listing_status_history

`marketplace.listing_status_history` (Prisma model `ListingStatusHistory`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `listing_id` | String (Uuid) | no | FK → listings |  |
| `from_status` | enum ListingStatus | yes |  |  |
| `to_status` | enum ListingStatus | no |  |  |
| `actor_id` | String (Uuid) | yes |  |  |
| `note` | String | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (listingId, createdAt)

### listing_price_history

`marketplace.listing_price_history` (Prisma model `ListingPriceHistory`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `listing_id` | String (Uuid) | no | FK → listings |  |
| `price_paise` | BigInt | no |  |  |
| `price_kind` | enum PriceKind | no |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (listingId, createdAt)
- Trigger `listing_price_history_immutable`: rows are append-only (UPDATE and DELETE raise an error)

### listing_views

`marketplace.listing_views` (Prisma model `ListingView`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `listing_id` | String (Uuid) | no | FK → listings |  |
| `user_id` | String (Uuid) | yes | FK → users |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (userId, createdAt)

### inventory_imports

`marketplace.inventory_imports` (Prisma model `InventoryImport`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `dealer_id` | String (Uuid) | no | FK → dealers |  |
| `uploaded_by_id` | String (Uuid) | no |  |  |
| `file_name` | String | no |  |  |
| `status` | enum ImportStatus | no | default QUEUED |  |
| `total_rows` | Int | no | default 0 |  |
| `created_rows` | Int | no | default 0 |  |
| `updated_rows` | Int | no | default 0 |  |
| `error_rows` | Int | no | default 0 |  |
| `errors` | Json | no | default "[]" |  |
| `created_at` | DateTime | no | default now() |  |
| `completed_at` | DateTime | yes |  |  |

- Index: (dealerId, createdAt)

## Customer engagement

### favourites

`marketplace.favourites` (Prisma model `Favourite`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `user_id` | String (Uuid) | no | FK → users |  |
| `listing_id` | String (Uuid) | no | FK → listings |  |
| `created_at` | DateTime | no | default now() |  |

- Composite primary key: (userId, listingId)

### saved_searches

`marketplace.saved_searches` (Prisma model `SavedSearch`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `user_id` | String (Uuid) | no | FK → users |  |
| `name` | String | no |  |  |
| `query` | Json | no |  | normalised search filters |
| `notify` | Boolean | no | default true |  |
| `last_notified_at` | DateTime | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (userId)

## Leads

### leads

`marketplace.leads` (Prisma model `Lead`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `type` | enum LeadType | no |  |  |
| `status` | enum LeadStatus | no | default NEW |  |
| `customer_id` | String (Uuid) | no | FK → users |  |
| `listing_id` | String (Uuid) | yes | FK → listings |  |
| `model_id` | String (Uuid) | yes | FK → models |  |
| `city_id` | String (Uuid) | yes | FK → cities |  |
| `current_dealer_id` | String (Uuid) | yes | FK → dealers |  |
| `seller_user_id` | String (Uuid) | yes |  | for individual-seller listings |
| `name` | String | no |  |  |
| `phone` | String | no |  |  |
| `email` | String | yes |  |  |
| `message` | String | yes |  |  |
| `preferred_at` | DateTime | yes |  | test drive slot |
| `source` | String | no | default "web" |  |
| `assignment_attempts` | Int | no | default 0 |  |
| `created_at` | DateTime | no | default now() |  |
| `updated_at` | DateTime | no | auto-updated |  |

- Index: (customerId, createdAt)
- Index: (currentDealerId, status)
- Index: (status, createdAt)

Referenced by: `lead_assignments` (many), `lead_activities` (many), `lead_disputes` (many)

### lead_assignments

`marketplace.lead_assignments` (Prisma model `LeadAssignment`) — Business rule 5: at most one ACTIVE/ACCEPTED assignment per lead — enforced by a partial unique index created in a raw SQL migration (uq_lead_active_assignment).

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `lead_id` | String (Uuid) | no | FK → leads |  |
| `dealer_id` | String (Uuid) | no | FK → dealers |  |
| `status` | enum AssignmentStatus | no | default ACTIVE |  |
| `assigned_by_id` | String (Uuid) | yes |  | null = automatic |
| `reason` | String | yes |  |  |
| `credits_charged` | Int | no | default 0 |  |
| `assigned_at` | DateTime | no | default now() |  |
| `respond_by` | DateTime | no |  |  |
| `accepted_at` | DateTime | yes |  |  |
| `contacted_at` | DateTime | yes |  |  |
| `ended_at` | DateTime | yes |  |  |

- Index: (leadId)
- Index: (dealerId, status)
- Index: (status, respondBy)
- Partial unique index `uq_lead_active_assignment` on "lead_id" where "status" IN ('ACTIVE', 'ACCEPTED')

### lead_activities

`marketplace.lead_activities` (Prisma model `LeadActivity`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `lead_id` | String (Uuid) | no | FK → leads |  |
| `actor_id` | String (Uuid) | yes | FK → users |  |
| `type` | String | no |  | NOTE \| CALL \| WHATSAPP \| FOLLOW_UP \| STATUS \| SYSTEM |
| `note` | String | yes |  |  |
| `due_at` | DateTime | yes |  |  |
| `done_at` | DateTime | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (leadId, createdAt)

### lead_disputes

`marketplace.lead_disputes` (Prisma model `LeadDispute`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `lead_id` | String (Uuid) | no | FK → leads |  |
| `dealer_id` | String (Uuid) | no | FK → dealers |  |
| `reason` | String | no |  | INVALID_CONTACT \| DUPLICATE \| SPAM \| OUT_OF_AREA \| OTHER |
| `details` | String | yes |  |  |
| `status` | enum DisputeStatus | no | default OPEN |  |
| `resolution` | String | yes |  |  |
| `refund_credits` | Int | no | default 0 |  |
| `resolved_by_id` | String (Uuid) | yes |  |  |
| `created_at` | DateTime | no | default now() |  |
| `resolved_at` | DateTime | yes |  |  |

- Unique: (leadId, dealerId)

## Subscriptions, wallet & payments

### plans

`marketplace.plans` (Prisma model `Plan`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `code` | String | no | unique |  |
| `name` | String | no |  |  |
| `tier` | Int | no | default 0 | 0 = free |
| `interval` | enum BillingInterval | no |  |  |
| `price_paise` | BigInt | no |  | excl. GST |
| `lead_credits_per_cycle` | Int | no |  |  |
| `max_listings` | Int | no |  |  |
| `max_staff` | Int | no |  |  |
| `featured_slots` | Int | no | default 0 |  |
| `features` | String[] | no | default [] |  |
| `is_active` | Boolean | no | default true |  |
| `created_at` | DateTime | no | default now() |  |

Referenced by: `subscriptions` (many)

### subscriptions

`marketplace.subscriptions` (Prisma model `Subscription`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `dealer_id` | String (Uuid) | no | FK → dealers |  |
| `plan_id` | String (Uuid) | no | FK → plans |  |
| `status` | enum SubscriptionStatus | no |  |  |
| `current_period_start` | DateTime | no |  |  |
| `current_period_end` | DateTime | no |  |  |
| `auto_renew` | Boolean | no | default true |  |
| `cancelled_at` | DateTime | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (dealerId, status)

Referenced by: `payments` (many)

### wallets

`marketplace.wallets` (Prisma model `Wallet`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `dealer_id` | String (Uuid) | no | unique, FK → dealers |  |
| `balance_paise` | BigInt | no | default 0 | cached balances, always updated in the same transaction as the ledger insert |
| `lead_credits` | Int | no | default 0 |  |
| `version` | Int | no | default 0 | optimistic concurrency |
| `updated_at` | DateTime | no | auto-updated |  |

- Check `wallet_balance_non_negative`: "balance_paise" >= 0), ADD CONSTRAINT "wallet_credits_non_negative" CHECK ("lead_credits" >= 0

Referenced by: `ledger_entries` (many)

### ledger_entries

`marketplace.ledger_entries` (Prisma model `LedgerEntry`) — Immutable — UPDATE/DELETE are blocked by a database trigger.

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `wallet_id` | String (Uuid) | no | FK → wallets |  |
| `currency` | enum LedgerCurrency | no |  |  |
| `amount` | BigInt | no |  | signed: paise for INR, count for CREDIT |
| `balance_after` | BigInt | no |  |  |
| `type` | String | no |  | TOPUP \| PLAN_CREDITS \| LEAD_CHARGE \| LEAD_REFUND \| CREDIT_PURCHASE \| FEATURED_CHARGE \| ADJUSTMENT \| REFUND |
| `reference_type` | String | yes |  |  |
| `reference_id` | String | yes |  |  |
| `description` | String | yes |  |  |
| `actor_id` | String (Uuid) | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (walletId, createdAt)
- Index: (referenceType, referenceId)
- Trigger `ledger_entries_immutable`: rows are append-only (UPDATE and DELETE raise an error)

### credit_packs

`marketplace.credit_packs` (Prisma model `CreditPack`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `name` | String | no |  |  |
| `credits` | Int | no |  |  |
| `price_paise` | BigInt | no |  | excl. GST |
| `is_active` | Boolean | no | default true |  |
| `created_at` | DateTime | no | default now() |  |

### payments

`marketplace.payments` (Prisma model `Payment`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `dealer_id` | String (Uuid) | no | FK → dealers |  |
| `subscription_id` | String (Uuid) | yes | FK → subscriptions |  |
| `purpose` | enum PaymentPurpose | no |  |  |
| `provider` | String | no |  | razorpay \| mock |
| `provider_order_id` | String | no | unique |  |
| `provider_payment_id` | String | yes | unique |  |
| `amount_paise` | BigInt | no |  | taxable value |
| `tax_paise` | BigInt | no |  |  |
| `total_paise` | BigInt | no |  |  |
| `refunded_paise` | BigInt | no | default 0 |  |
| `status` | enum PaymentStatus | no | default CREATED |  |
| `metadata` | Json | no | default "{}" |  |
| `failure_reason` | String | yes |  |  |
| `created_by_id` | String (Uuid) | yes |  |  |
| `created_at` | DateTime | no | default now() |  |
| `captured_at` | DateTime | yes |  |  |

- Index: (dealerId, createdAt)
- Check `payment_refund_le_total`: "refunded_paise" <= "total_paise"

Referenced by: `refunds` (many), `invoices`

### refunds

`marketplace.refunds` (Prisma model `Refund`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `payment_id` | String (Uuid) | no | FK → payments |  |
| `amount_paise` | BigInt | no |  |  |
| `reason` | String | no |  |  |
| `status` | enum RefundStatus | no | default PENDING |  |
| `provider_refund_id` | String | yes |  |  |
| `created_by_id` | String (Uuid) | yes |  |  |
| `created_at` | DateTime | no | default now() |  |
| `processed_at` | DateTime | yes |  |  |

### invoices

`marketplace.invoices` (Prisma model `Invoice`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `number` | String | no | unique | e.g. CM/2026-27/000123 |
| `payment_id` | String (Uuid) | no | unique, FK → payments |  |
| `dealer_id` | String (Uuid) | no | FK → dealers |  |
| `billed_name` | String | no |  |  |
| `billed_gstin` | String | yes |  |  |
| `place_of_supply` | String | no |  | state code |
| `sac_code` | String | no | default "998439" |  |
| `lines` | Json | no |  | [{ description, quantity, unitPaise, amountPaise }] |
| `taxable_paise` | BigInt | no |  |  |
| `cgst_paise` | BigInt | no |  |  |
| `sgst_paise` | BigInt | no |  |  |
| `igst_paise` | BigInt | no |  |  |
| `total_paise` | BigInt | no |  |  |
| `issued_at` | DateTime | no | default now() |  |

- Index: (dealerId, issuedAt)

### invoice_sequences

`marketplace.invoice_sequences` (Prisma model `InvoiceSequence`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `financial_year` | String | no | PK | e.g. 2026-27 |
| `last_number` | Int | no | default 0 |  |

## Pricing

### city_prices

`marketplace.city_prices` (Prisma model `CityPrice`) — City-wise reference prices with history (effectiveFrom/effectiveTo).

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `variant_id` | String (Uuid) | no | FK → variants |  |
| `city_id` | String (Uuid) | no | FK → cities |  |
| `ex_showroom_paise` | BigInt | no |  |  |
| `kind` | enum PriceKind | no | default ESTIMATE |  |
| `source` | String | yes |  | OEM price list, dealer quote, … |
| `effective_from` | DateTime | no | default now() |  |
| `effective_to` | DateTime | yes |  |  |
| `created_by_id` | String (Uuid) | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (variantId, cityId, effectiveFrom)

### road_tax_rules

`marketplace.road_tax_rules` (Prisma model `RoadTaxRule`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `state_code` | String | no | FK → states |  |
| `fuel` | enum FuelType | yes |  |  |
| `min_price_paise` | BigInt | no | default 0 |  |
| `max_price_paise` | BigInt | yes |  |  |
| `rate_percent` | Float | no |  |  |
| `flat_fee_paise` | BigInt | no | default 0 | registration, smart card, etc. |

- Index: (stateCode)

### dealer_offers

`marketplace.dealer_offers` (Prisma model `DealerOffer`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `dealer_id` | String (Uuid) | no | FK → dealers |  |
| `model_id` | String (Uuid) | yes | FK → models |  |
| `variant_id` | String (Uuid) | yes | FK → variants |  |
| `title` | String | no |  |  |
| `description` | String | yes |  |  |
| `discount_paise` | BigInt | no |  |  |
| `valid_from` | DateTime | no |  |  |
| `valid_to` | DateTime | no |  |  |
| `is_active` | Boolean | no | default true |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (modelId, validTo)

## Reviews, moderation & support

### model_reviews

`marketplace.model_reviews` (Prisma model `ModelReview`) — Business rule 7: one review per customer per car model.

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `user_id` | String (Uuid) | no | FK → users |  |
| `model_id` | String (Uuid) | no | FK → models |  |
| `rating` | Int | no |  | 1–5 |
| `title` | String | no |  |  |
| `body` | String | no |  |  |
| `ownership` | String | yes |  | OWNER \| TEST_DRIVE \| RENTAL |
| `status` | enum ReviewStatus | no | default PENDING |  |
| `created_at` | DateTime | no | default now() |  |
| `updated_at` | DateTime | no | auto-updated |  |

- Unique: (userId, modelId)
- Index: (modelId, status)
- Check `model_review_rating_range`: "rating" BETWEEN 1 AND 5

### dealer_reviews

`marketplace.dealer_reviews` (Prisma model `DealerReview`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `user_id` | String (Uuid) | no | FK → users |  |
| `dealer_id` | String (Uuid) | no | FK → dealers |  |
| `rating` | Int | no |  |  |
| `body` | String | yes |  |  |
| `dealer_reply` | String | yes |  |  |
| `status` | enum ReviewStatus | no | default PENDING |  |
| `created_at` | DateTime | no | default now() |  |

- Unique: (userId, dealerId)
- Index: (dealerId, status)
- Check `dealer_review_rating_range`: "rating" BETWEEN 1 AND 5

### reports

`marketplace.reports` (Prisma model `Report`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `reporter_id` | String (Uuid) | no | FK → users |  |
| `target_type` | enum ReportTarget | no |  |  |
| `target_id` | String (Uuid) | no |  |  |
| `reason` | String | no |  | FRAUD \| WRONG_INFO \| SOLD \| SPAM \| OFFENSIVE \| OTHER |
| `details` | String | yes |  |  |
| `status` | enum ModerationStatus | no | default OPEN |  |
| `resolution` | String | yes |  |  |
| `handled_by_id` | String (Uuid) | yes |  |  |
| `created_at` | DateTime | no | default now() |  |
| `resolved_at` | DateTime | yes |  |  |

- Index: (status, createdAt)
- Index: (targetType, targetId)

### support_tickets

`marketplace.support_tickets` (Prisma model `SupportTicket`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `customer_id` | String (Uuid) | no | FK → users |  |
| `subject` | String | no |  |  |
| `category` | String | no |  | ACCOUNT \| LISTING \| DEALER \| PAYMENT \| OTHER |
| `status` | enum TicketStatus | no | default OPEN |  |
| `priority` | String | no | default "NORMAL" |  |
| `assigned_to_id` | String (Uuid) | yes |  |  |
| `created_at` | DateTime | no | default now() |  |
| `updated_at` | DateTime | no | auto-updated |  |

- Index: (status, createdAt)

Referenced by: `ticket_messages` (many)

### ticket_messages

`marketplace.ticket_messages` (Prisma model `TicketMessage`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `ticket_id` | String (Uuid) | no | FK → support_tickets |  |
| `author_id` | String (Uuid) | no | FK → users |  |
| `body` | String | no |  |  |
| `is_staff` | Boolean | no | default false |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (ticketId, createdAt)

## Service partners (inspection, finance, insurance)

### service_partners

`marketplace.service_partners` (Prisma model `ServicePartner`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `type` | enum PartnerType | no |  |  |
| `name` | String | no |  |  |
| `slug` | String | no | unique |  |
| `logo_url` | String | yes |  |  |
| `email` | String | yes |  |  |
| `phone` | String | yes |  |  |
| `city_ids` | String[] | no | default [] | empty = nationwide |
| `is_active` | Boolean | no | default true |  |
| `created_at` | DateTime | no | default now() |  |

Referenced by: `partner_offers` (many), `partner_enquiries` (many), `inspection_bookings` (many)

### partner_offers

`marketplace.partner_offers` (Prisma model `PartnerOffer`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `partner_id` | String (Uuid) | no | FK → service_partners |  |
| `title` | String | no |  |  |
| `interest_rate_min` | Float | yes |  | finance, % p.a. |
| `interest_rate_max` | Float | yes |  |  |
| `max_tenure_months` | Int | yes |  |  |
| `max_ltv_percent` | Float | yes |  |  |
| `processing_fee_percent` | Float | yes |  |  |
| `premium_from_paise` | BigInt | yes |  | insurance |
| `cover_type` | String | yes |  | COMPREHENSIVE \| THIRD_PARTY \| ZERO_DEP |
| `highlights` | String[] | no | default [] |  |
| `is_active` | Boolean | no | default true |  |

### partner_enquiries

`marketplace.partner_enquiries` (Prisma model `PartnerEnquiry`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `type` | enum PartnerType | no |  |  |
| `user_id` | String (Uuid) | no | FK → users |  |
| `partner_id` | String (Uuid) | yes | FK → service_partners |  |
| `listing_id` | String (Uuid) | yes |  |  |
| `details` | Json | no |  | loan amount, income, etc. |
| `status` | String | no | default "NEW" |  |
| `consent_at` | DateTime | no |  | explicit consent to share with partner |
| `created_at` | DateTime | no | default now() |  |

- Index: (type, status)

### inspection_bookings

`marketplace.inspection_bookings` (Prisma model `InspectionBooking`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `listing_id` | String (Uuid) | no | FK → listings |  |
| `customer_id` | String (Uuid) | no | FK → users |  |
| `partner_id` | String (Uuid) | yes | FK → service_partners |  |
| `slot_at` | DateTime | no |  |  |
| `address` | String | no |  |  |
| `status` | enum InspectionStatus | no | default REQUESTED |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (listingId)

Referenced by: `inspection_reports`

### inspection_reports

`marketplace.inspection_reports` (Prisma model `InspectionReport`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `booking_id` | String (Uuid) | no | unique, FK → inspection_bookings |  |
| `inspector_name` | String | no |  |  |
| `overall_score` | Int | no |  | 0–100 |
| `checklist` | Json | no |  | [{ section, item, condition: GOOD\|FAIR\|POOR, note }] |
| `summary` | String | no |  |  |
| `photos` | String[] | no | default [] |  |
| `is_published` | Boolean | no | default false |  |
| `created_at` | DateTime | no | default now() |  |

## Advertising

### ad_campaigns

`marketplace.ad_campaigns` (Prisma model `AdCampaign`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `dealer_id` | String (Uuid) | yes | FK → dealers |  |
| `brand_id` | String (Uuid) | yes | FK → brands |  |
| `name` | String | no |  |  |
| `placement` | String | no |  | HOME_BANNER \| SEARCH_TOP \| MODEL_PAGE |
| `image_url` | String | no |  |  |
| `target_url` | String | no |  |  |
| `city_ids` | String[] | no | default [] |  |
| `budget_paise` | BigInt | no | default 0 |  |
| `impressions` | Int | no | default 0 |  |
| `clicks` | Int | no | default 0 |  |
| `status` | enum CampaignStatus | no | default DRAFT |  |
| `starts_at` | DateTime | no |  |  |
| `ends_at` | DateTime | no |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (placement, status)

## Notifications, growth & analytics

### notifications

`marketplace.notifications` (Prisma model `Notification`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `user_id` | String (Uuid) | no | FK → users |  |
| `channel` | enum NotificationChannel | no |  |  |
| `template` | String | no |  |  |
| `title` | String | no |  |  |
| `body` | String | no |  |  |
| `data` | Json | no | default "{}" |  |
| `status` | enum NotificationStatus | no | default QUEUED |  |
| `error` | String | yes |  |  |
| `read_at` | DateTime | yes |  |  |
| `sent_at` | DateTime | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (userId, channel, createdAt)
- Index: (status)

### push_subscriptions

`marketplace.push_subscriptions` (Prisma model `PushSubscription`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `user_id` | String (Uuid) | no | FK → users |  |
| `endpoint` | String | no | unique |  |
| `p256dh` | String | no |  |  |
| `auth` | String | no |  |  |
| `created_at` | DateTime | no | default now() |  |

### referrals

`marketplace.referrals` (Prisma model `Referral`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `referrer_id` | String (Uuid) | no | FK → users |  |
| `referred_user_id` | String (Uuid) | no | unique, FK → users |  |
| `reward_status` | String | no | default "PENDING" | PENDING \| QUALIFIED \| PAID |
| `qualified_at` | DateTime | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

### analytics_events

`marketplace.analytics_events` (Prisma model `AnalyticsEvent`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `name` | String | no |  |  |
| `user_id` | String (Uuid) | yes |  |  |
| `anon_id` | String | yes |  |  |
| `properties` | Json | no | default "{}" |  |
| `path` | String | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (name, createdAt)

## Administration

### audit_logs

`marketplace.audit_logs` (Prisma model `AuditLog`) — Immutable — UPDATE/DELETE are blocked by a database trigger.

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `actor_id` | String (Uuid) | yes |  |  |
| `action` | String | no |  | e.g. listing.approve |
| `entity_type` | String | no |  |  |
| `entity_id` | String | yes |  |  |
| `before` | Json | yes |  |  |
| `after` | Json | yes |  |  |
| `ip` | String | yes |  |  |
| `user_agent` | String | yes |  |  |
| `created_at` | DateTime | no | default now() |  |

- Index: (entityType, entityId)
- Index: (actorId, createdAt)
- Index: (createdAt)
- Trigger `audit_logs_immutable`: rows are append-only (UPDATE and DELETE raise an error)

### settings

`marketplace.settings` (Prisma model `Setting`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `key` | String | no | PK |  |
| `value` | Json | no |  |  |
| `description` | String | yes |  |  |
| `updated_by_id` | String (Uuid) | yes |  |  |
| `updated_at` | DateTime | no | auto-updated |  |

## Fraud monitoring

### risk_flags

`marketplace.risk_flags` (Prisma model `RiskFlag`) — One suspicious signal about a listing or a user, raised automatically and reviewed by staff. Open flags add up to the listing's risk score; a high score holds the listing for manual review.

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `signal` | enum RiskSignal | no |  |  |
| `score` | Int | no |  | contribution to the risk score |
| `listing_id` | String (Uuid) | yes | FK → listings |  |
| `user_id` | String (Uuid) | yes | FK → users | the account the signal is about |
| `details` | Json | no | default "{}" |  |
| `status` | enum RiskStatus | no | default OPEN |  |
| `reviewed_by_id` | String (Uuid) | yes | FK → users |  |
| `review_note` | String | yes |  |  |
| `created_at` | DateTime | no | default now() |  |
| `reviewed_at` | DateTime | yes |  |  |

- Index: (status, createdAt)
- Index: (listingId, status)
- Index: (userId, status)

## CMS (schema: cms)

### pages

`cms.pages` (Prisma model `CmsPage`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `slug` | String | no |  |  |
| `locale` | String | no | default "en" |  |
| `title` | String | no |  |  |
| `body` | String | no |  | Markdown |
| `seo_title` | String | yes |  |  |
| `seo_description` | String | yes |  |  |
| `status` | enum ContentStatus | no | default DRAFT |  |
| `published_at` | DateTime | yes |  |  |
| `updated_at` | DateTime | no | auto-updated |  |
| `created_at` | DateTime | no | default now() |  |

- Unique: (slug, locale)

### articles

`cms.articles` (Prisma model `CmsArticle`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `slug` | String | no |  |  |
| `locale` | String | no | default "en" |  |
| `title` | String | no |  |  |
| `excerpt` | String | yes |  |  |
| `body` | String | no |  |  |
| `cover_url` | String | yes |  |  |
| `tags` | String[] | no | default [] |  |
| `author_name` | String | yes |  |  |
| `status` | enum ContentStatus | no | default DRAFT |  |
| `published_at` | DateTime | yes |  |  |
| `created_at` | DateTime | no | default now() |  |
| `updated_at` | DateTime | no | auto-updated |  |

- Unique: (slug, locale)
- Index: (status, publishedAt)

### banners

`cms.banners` (Prisma model `CmsBanner`)

| Column | Type | Null | Key / default | Description |
|---|---|---|---|---|
| `id` | String (Uuid) | no | PK, default uuid() |  |
| `placement` | String | no |  | HOME_HERO \| HOME_STRIP |
| `locale` | String | no | default "en" |  |
| `title` | String | no |  |  |
| `subtitle` | String | yes |  |  |
| `image_url` | String | yes |  |  |
| `cta_label` | String | yes |  |  |
| `cta_url` | String | yes |  |  |
| `sort_order` | Int | no | default 0 |  |
| `status` | enum ContentStatus | no | default DRAFT |  |
| `created_at` | DateTime | no | default now() |  |

## Enumerations

| Enum | Values |
|---|---|
| `UserStatus` | `ACTIVE`, `SUSPENDED`, `DELETED` |
| `Locale` | `en`, `hi` |
| `DealerStatus` | `PENDING`, `VERIFIED`, `REJECTED`, `SUSPENDED` |
| `DealerMemberRole` | `OWNER`, `MANAGER`, `SALES` |
| `ListingType` | `NEW`, `USED` |
| `SellerType` | `DEALER`, `INDIVIDUAL` |
| `ListingStatus` | `DRAFT`, `PENDING_APPROVAL`, `ACTIVE`, `REJECTED`, `SOLD`, `INACTIVE`, `EXPIRED` |
| `Availability` | `IN_STOCK`, `RESERVED`, `SOLD`, `ON_ORDER` |
| `FuelType` | `PETROL`, `DIESEL`, `CNG`, `ELECTRIC`, `HYBRID`, `LPG` |
| `Transmission` | `MANUAL`, `AUTOMATIC`, `AMT`, `CVT`, `DCT` |
| `BodyType` | `HATCHBACK`, `SEDAN`, `SUV`, `MUV`, `COUPE`, `CONVERTIBLE`, `PICKUP`, `VAN` |
| `PriceKind` | `VERIFIED`, `ESTIMATE` |
| `DocumentType` | `RC`, `INSURANCE`, `PUC`, `ID_PROOF`, `ADDRESS_PROOF`, `GST_CERTIFICATE`, `TRADE_LICENCE`, `PAN`, `OTHER` |
| `DocumentStatus` | `PENDING`, `APPROVED`, `REJECTED` |
| `LeadType` | `ENQUIRY`, `BEST_OFFER`, `TEST_DRIVE`, `CALLBACK`, `FINANCE`, `INSURANCE` |
| `LeadStatus` | `NEW`, `ASSIGNED`, `ACCEPTED`, `CONTACTED`, `FOLLOW_UP`, `WON`, `LOST`, `UNASSIGNED`, `CLOSED` |
| `AssignmentStatus` | `ACTIVE`, `ACCEPTED`, `EXPIRED`, `DECLINED`, `OVERRIDDEN`, `COMPLETED`, `REFUNDED` |
| `DisputeStatus` | `OPEN`, `APPROVED`, `REJECTED` |
| `BillingInterval` | `MONTHLY`, `QUARTERLY`, `YEARLY` |
| `SubscriptionStatus` | `ACTIVE`, `PENDING_PAYMENT`, `PAST_DUE`, `CANCELLED`, `EXPIRED` |
| `LedgerCurrency` | `INR`, `CREDIT` |
| `PaymentPurpose` | `SUBSCRIPTION`, `LEAD_CREDITS`, `WALLET_TOPUP`, `FEATURED_LISTING` |
| `PaymentStatus` | `CREATED`, `CAPTURED`, `FAILED`, `REFUNDED`, `PARTIALLY_REFUNDED` |
| `RefundStatus` | `PENDING`, `PROCESSED`, `FAILED` |
| `ReviewStatus` | `PENDING`, `PUBLISHED`, `REJECTED` |
| `ReportTarget` | `LISTING`, `REVIEW`, `DEALER`, `USER` |
| `ModerationStatus` | `OPEN`, `ACTIONED`, `DISMISSED` |
| `RiskSignal` | `DUPLICATE_REGISTRATION`, `DUPLICATE_VIN`, `PRICE_ANOMALY`, `NEW_ACCOUNT`, `LISTING_VELOCITY`, `ENQUIRY_VELOCITY` |
| `RiskStatus` | `OPEN`, `CLEARED`, `CONFIRMED` |
| `TicketStatus` | `OPEN`, `IN_PROGRESS`, `WAITING_ON_CUSTOMER`, `RESOLVED`, `CLOSED` |
| `PartnerType` | `INSPECTION`, `FINANCE`, `INSURANCE` |
| `InspectionStatus` | `REQUESTED`, `SCHEDULED`, `COMPLETED`, `CANCELLED` |
| `NotificationChannel` | `EMAIL`, `SMS`, `WHATSAPP`, `PUSH`, `IN_APP` |
| `NotificationStatus` | `QUEUED`, `SENT`, `FAILED` |
| `PrivacyRequestType` | `EXPORT`, `DELETE`, `CORRECT` |
| `PrivacyRequestStatus` | `RECEIVED`, `IN_PROGRESS`, `COMPLETED`, `REJECTED` |
| `ImportStatus` | `QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED` |
| `CampaignStatus` | `DRAFT`, `ACTIVE`, `PAUSED`, `ENDED` |
| `ContentStatus` | `DRAFT`, `PUBLISHED`, `ARCHIVED` |
