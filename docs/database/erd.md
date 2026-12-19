# Entity-relationship diagrams

Generated from `apps/api/prisma/schema.prisma` by `npm run docs:db -w @carmarket/api`. Do not edit by hand.

66 tables in two PostgreSQL schemas (`marketplace`, `cms`). Each domain is drawn separately; relationships to tables in another domain are shown with that table as a bare box. Primary keys are UUIDs; money columns are BIGINT paise.

## Identity & access

```mermaid
erDiagram
  User {
    string id PK
    string email UK
    string phone UK
    string name
    string passwordHash
    string googleSub UK
    datetime emailVerifiedAt
    datetime phoneVerifiedAt
    enum locale
    enum status
    boolean mfaEnabled
    string mfaSecret
    string cityId FK
    string referralCode UK
    datetime lastLoginAt
    datetime createdAt
    datetime updatedAt
    datetime deletedAt
  }
  Role {
    string id PK
    string key UK
    string name
    string description
    boolean isSystem
    boolean privileged
    datetime createdAt
  }
  Permission {
    string id PK
    string key UK
    string description
  }
  RolePermission {
    string roleId FK
    string permissionId FK
  }
  UserRole {
    string userId FK
    string roleId FK
    string grantedBy
    datetime createdAt
  }
  Session {
    string id PK
    string userId FK
    string refreshTokenHash UK
    string userAgent
    string ip
    boolean mfaVerified
    datetime expiresAt
    datetime revokedAt
    datetime createdAt
    datetime lastUsedAt
  }
  OtpChallenge {
    string id PK
    string phone
    string purpose
    string codeHash
    int attempts
    datetime expiresAt
    datetime consumedAt
    datetime createdAt
  }
  Consent {
    string id PK
    string userId FK
    string purpose
    boolean granted
    string version
    string ip
    datetime createdAt
  }
  PrivacyRequest {
    string id PK
    string userId FK
    enum type
    enum status
    string details
    string resolution
    string handledById
    datetime createdAt
    datetime completedAt
  }
  City |o--o{ User : "city"
  Role ||--o{ RolePermission : "role"
  Permission ||--o{ RolePermission : "permission"
  User ||--o{ UserRole : "user"
  Role ||--o{ UserRole : "role"
  User ||--o{ Session : "user"
  User ||--o{ Consent : "user"
  User ||--o{ PrivacyRequest : "user"
```

## Geography

```mermaid
erDiagram
  State {
    string code PK
    string name
    string nameHi
  }
  City {
    string id PK
    string name
    string nameHi
    string slug UK
    string stateCode FK
    float lat
    float lng
    boolean isPopular
  }
  Pincode {
    string code PK
    string cityId FK
    string area
    float lat
    float lng
  }
  State ||--o{ City : "state"
  City ||--o{ Pincode : "city"
```

## Vehicle catalogue

```mermaid
erDiagram
  Brand {
    string id PK
    string name UK
    string slug UK
    string logoUrl
    string country
    boolean isActive
    int sortOrder
    datetime createdAt
  }
  Model {
    string id PK
    string brandId FK
    string name
    string slug
    enum bodyType
    string description
    string imageUrl
    boolean isActive
    datetime launchedAt
    datetime createdAt
  }
  Generation {
    string id PK
    string modelId FK
    string name
    int startYear
    int endYear
  }
  Variant {
    string id PK
    string generationId FK
    string name
    string slug
    enum fuel
    enum transmission
    int engineCc
    float batteryKwh
    float powerBhp
    float torqueNm
    int seating
    float mileageKmpl
    int rangeKm
    bigint exShowroomPaise
    json specs
    string features
    boolean isActive
    datetime createdAt
  }
  Brand ||--o{ Model : "brand"
  Model ||--o{ Generation : "model"
  Generation ||--o{ Variant : "generation"
```

## Dealers

```mermaid
erDiagram
  Dealer {
    string id PK
    string legalName
    string displayName
    string slug UK
    string gstin UK
    string pan
    string stateCode
    string email
    string phone
    string whatsapp
    string website
    string description
    string logoUrl
    string brandsSold
    enum status
    datetime verifiedAt
    string verifiedById
    string rejectionReason
    float ratingAvg
    int ratingCount
    boolean acceptsLeads
    datetime createdAt
    datetime updatedAt
  }
  DealerBranch {
    string id PK
    string dealerId FK
    string name
    string address
    string cityId FK
    string pincode
    float lat
    float lng
    string phone
    string whatsapp
    string hours
    boolean isPrimary
    boolean isActive
    datetime createdAt
  }
  DealerMember {
    string id PK
    string dealerId FK
    string userId FK
    enum role
    string branchId FK
    string permissions
    boolean isActive
    datetime createdAt
  }
  DealerPerformance {
    string dealerId PK
    int leadsAssigned
    int leadsAccepted
    int leadsExpired
    int leadsWon
    int avgResponseSeconds
    float score
    datetime updatedAt
  }
  Dealer ||--o{ DealerBranch : "dealer"
  City ||--o{ DealerBranch : "city"
  Dealer ||--o{ DealerMember : "dealer"
  User ||--o{ DealerMember : "user"
  DealerBranch |o--o{ DealerMember : "branch"
  Dealer ||--o| DealerPerformance : "dealer"
```

## Documents (private storage)

```mermaid
erDiagram
  Document {
    string id PK
    string ownerId FK
    string dealerId FK
    string listingId FK
    enum type
    string storageKey UK
    string originalName
    string mimeType
    int sizeBytes
    string sha256
    enum status
    string reviewedById
    string reviewNote
    datetime createdAt
  }
  User ||--o{ Document : "owner"
  Dealer |o--o{ Document : "dealer"
  Listing |o--o{ Document : "listing"
```

## Listings & inventory

```mermaid
erDiagram
  Listing {
    string id PK
    string slug UK
    enum type
    enum sellerType
    string dealerId FK
    string branchId FK
    string sellerUserId FK
    string variantId FK
    string brandId
    string modelId
    enum fuel
    enum transmission
    enum bodyType
    string title
    string description
    int year
    int kmDriven
    int ownerCount
    string color
    string registrationState
    string registrationNumber
    string vin
    string registrationHash
    string vinHash
    int riskScore
    datetime insuranceValidTill
    bigint pricePaise
    enum priceKind
    boolean negotiable
    int stockCount
    string cityId FK
    string pincode
    float lat
    float lng
    enum status
    enum availability
    string rejectionReason
    string approvedById
    datetime approvedAt
    datetime publishedAt
    datetime expiresAt
    datetime featuredUntil
    int viewCount
    string externalRef
    datetime createdAt
    datetime updatedAt
  }
  ListingPhoto {
    string id PK
    string listingId FK
    string url
    string caption
    int sortOrder
    datetime createdAt
  }
  ListingStatusHistory {
    string id PK
    string listingId FK
    enum fromStatus
    enum toStatus
    string actorId
    string note
    datetime createdAt
  }
  ListingPriceHistory {
    string id PK
    string listingId FK
    bigint pricePaise
    enum priceKind
    datetime createdAt
  }
  ListingView {
    string id PK
    string listingId FK
    string userId FK
    datetime createdAt
  }
  InventoryImport {
    string id PK
    string dealerId FK
    string uploadedById
    string fileName
    enum status
    int totalRows
    int createdRows
    int updatedRows
    int errorRows
    json errors
    datetime createdAt
    datetime completedAt
  }
  Dealer |o--o{ Listing : "dealer"
  DealerBranch |o--o{ Listing : "branch"
  User |o--o{ Listing : "seller"
  Variant ||--o{ Listing : "variant"
  City ||--o{ Listing : "city"
  Listing ||--o{ ListingPhoto : "listing"
  Listing ||--o{ ListingStatusHistory : "listing"
  Listing ||--o{ ListingPriceHistory : "listing"
  Listing ||--o{ ListingView : "listing"
  User |o--o{ ListingView : "user"
  Dealer ||--o{ InventoryImport : "dealer"
```

## Customer engagement

```mermaid
erDiagram
  Favourite {
    string userId FK
    string listingId FK
    datetime createdAt
  }
  SavedSearch {
    string id PK
    string userId FK
    string name
    json query
    boolean notify
    datetime lastNotifiedAt
    datetime createdAt
  }
  User ||--o{ Favourite : "user"
  Listing ||--o{ Favourite : "listing"
  User ||--o{ SavedSearch : "user"
```

## Leads

```mermaid
erDiagram
  Lead {
    string id PK
    enum type
    enum status
    string customerId FK
    string listingId FK
    string modelId FK
    string cityId FK
    string currentDealerId FK
    string sellerUserId
    string name
    string phone
    string email
    string message
    datetime preferredAt
    string source
    int assignmentAttempts
    datetime createdAt
    datetime updatedAt
  }
  LeadAssignment {
    string id PK
    string leadId FK
    string dealerId FK
    enum status
    string assignedById
    string reason
    int creditsCharged
    datetime assignedAt
    datetime respondBy
    datetime acceptedAt
    datetime contactedAt
    datetime endedAt
  }
  LeadActivity {
    string id PK
    string leadId FK
    string actorId FK
    string type
    string note
    datetime dueAt
    datetime doneAt
    datetime createdAt
  }
  LeadDispute {
    string id PK
    string leadId FK
    string dealerId FK
    string reason
    string details
    enum status
    string resolution
    int refundCredits
    string resolvedById
    datetime createdAt
    datetime resolvedAt
  }
  User ||--o{ Lead : "customer"
  Listing |o--o{ Lead : "listing"
  Model |o--o{ Lead : "model"
  City |o--o{ Lead : "city"
  Dealer |o--o{ Lead : "currentDealer"
  Lead ||--o{ LeadAssignment : "lead"
  Dealer ||--o{ LeadAssignment : "dealer"
  Lead ||--o{ LeadActivity : "lead"
  User |o--o{ LeadActivity : "actor"
  Lead ||--o{ LeadDispute : "lead"
  Dealer ||--o{ LeadDispute : "dealer"
```

## Subscriptions, wallet & payments

```mermaid
erDiagram
  Plan {
    string id PK
    string code UK
    string name
    int tier
    enum interval
    bigint pricePaise
    int leadCreditsPerCycle
    int maxListings
    int maxStaff
    int featuredSlots
    string features
    boolean isActive
    datetime createdAt
  }
  Subscription {
    string id PK
    string dealerId FK
    string planId FK
    enum status
    datetime currentPeriodStart
    datetime currentPeriodEnd
    boolean autoRenew
    datetime cancelledAt
    datetime createdAt
  }
  Wallet {
    string id PK
    string dealerId FK
    bigint balancePaise
    int leadCredits
    int version
    datetime updatedAt
  }
  LedgerEntry {
    string id PK
    string walletId FK
    enum currency
    bigint amount
    bigint balanceAfter
    string type
    string referenceType
    string referenceId
    string description
    string actorId
    datetime createdAt
  }
  CreditPack {
    string id PK
    string name
    int credits
    bigint pricePaise
    boolean isActive
    datetime createdAt
  }
  Payment {
    string id PK
    string dealerId FK
    string subscriptionId FK
    enum purpose
    string provider
    string providerOrderId UK
    string providerPaymentId UK
    bigint amountPaise
    bigint taxPaise
    bigint totalPaise
    bigint refundedPaise
    enum status
    json metadata
    string failureReason
    string createdById
    datetime createdAt
    datetime capturedAt
  }
  Refund {
    string id PK
    string paymentId FK
    bigint amountPaise
    string reason
    enum status
    string providerRefundId
    string createdById
    datetime createdAt
    datetime processedAt
  }
  Invoice {
    string id PK
    string number UK
    string paymentId FK
    string dealerId FK
    string billedName
    string billedGstin
    string placeOfSupply
    string sacCode
    json lines
    bigint taxablePaise
    bigint cgstPaise
    bigint sgstPaise
    bigint igstPaise
    bigint totalPaise
    datetime issuedAt
  }
  InvoiceSequence {
    string financialYear PK
    int lastNumber
  }
  Dealer ||--o{ Subscription : "dealer"
  Plan ||--o{ Subscription : "plan"
  Dealer ||--o| Wallet : "dealer"
  Wallet ||--o{ LedgerEntry : "wallet"
  Dealer ||--o{ Payment : "dealer"
  Subscription |o--o{ Payment : "subscription"
  Payment ||--o{ Refund : "payment"
  Payment ||--o| Invoice : "payment"
  Dealer ||--o{ Invoice : "dealer"
```

## Pricing

```mermaid
erDiagram
  CityPrice {
    string id PK
    string variantId FK
    string cityId FK
    bigint exShowroomPaise
    enum kind
    string source
    datetime effectiveFrom
    datetime effectiveTo
    string createdById
    datetime createdAt
  }
  RoadTaxRule {
    string id PK
    string stateCode FK
    enum fuel
    bigint minPricePaise
    bigint maxPricePaise
    float ratePercent
    bigint flatFeePaise
  }
  DealerOffer {
    string id PK
    string dealerId FK
    string modelId FK
    string variantId FK
    string title
    string description
    bigint discountPaise
    datetime validFrom
    datetime validTo
    boolean isActive
    datetime createdAt
  }
  Variant ||--o{ CityPrice : "variant"
  City ||--o{ CityPrice : "city"
  State ||--o{ RoadTaxRule : "state"
  Dealer ||--o{ DealerOffer : "dealer"
  Model |o--o{ DealerOffer : "model"
  Variant |o--o{ DealerOffer : "variant"
```

## Reviews, moderation & support

```mermaid
erDiagram
  ModelReview {
    string id PK
    string userId FK
    string modelId FK
    int rating
    string title
    string body
    string ownership
    enum status
    datetime createdAt
    datetime updatedAt
  }
  DealerReview {
    string id PK
    string userId FK
    string dealerId FK
    int rating
    string body
    string dealerReply
    enum status
    datetime createdAt
  }
  Report {
    string id PK
    string reporterId FK
    enum targetType
    string targetId
    string reason
    string details
    enum status
    string resolution
    string handledById
    datetime createdAt
    datetime resolvedAt
  }
  SupportTicket {
    string id PK
    string customerId FK
    string subject
    string category
    enum status
    string priority
    string assignedToId
    datetime createdAt
    datetime updatedAt
  }
  TicketMessage {
    string id PK
    string ticketId FK
    string authorId FK
    string body
    boolean isStaff
    datetime createdAt
  }
  User ||--o{ ModelReview : "user"
  Model ||--o{ ModelReview : "model"
  User ||--o{ DealerReview : "user"
  Dealer ||--o{ DealerReview : "dealer"
  User ||--o{ Report : "reporter"
  User ||--o{ SupportTicket : "customer"
  SupportTicket ||--o{ TicketMessage : "ticket"
  User ||--o{ TicketMessage : "author"
```

## Service partners (inspection, finance, insurance)

```mermaid
erDiagram
  ServicePartner {
    string id PK
    enum type
    string name
    string slug UK
    string logoUrl
    string email
    string phone
    string cityIds
    boolean isActive
    datetime createdAt
  }
  PartnerOffer {
    string id PK
    string partnerId FK
    string title
    float interestRateMin
    float interestRateMax
    int maxTenureMonths
    float maxLtvPercent
    float processingFeePercent
    bigint premiumFromPaise
    string coverType
    string highlights
    boolean isActive
  }
  PartnerEnquiry {
    string id PK
    enum type
    string userId FK
    string partnerId FK
    string listingId
    json details
    string status
    datetime consentAt
    datetime createdAt
  }
  InspectionBooking {
    string id PK
    string listingId FK
    string customerId FK
    string partnerId FK
    datetime slotAt
    string address
    enum status
    datetime createdAt
  }
  InspectionReport {
    string id PK
    string bookingId FK
    string inspectorName
    int overallScore
    json checklist
    string summary
    string photos
    boolean isPublished
    datetime createdAt
  }
  ServicePartner ||--o{ PartnerOffer : "partner"
  User ||--o{ PartnerEnquiry : "user"
  ServicePartner |o--o{ PartnerEnquiry : "partner"
  Listing ||--o{ InspectionBooking : "listing"
  User ||--o{ InspectionBooking : "customer"
  ServicePartner |o--o{ InspectionBooking : "partner"
  InspectionBooking ||--o| InspectionReport : "booking"
```

## Advertising

```mermaid
erDiagram
  AdCampaign {
    string id PK
    string dealerId FK
    string brandId FK
    string name
    string placement
    string imageUrl
    string targetUrl
    string cityIds
    bigint budgetPaise
    int impressions
    int clicks
    enum status
    datetime startsAt
    datetime endsAt
    datetime createdAt
  }
  Dealer |o--o{ AdCampaign : "dealer"
  Brand |o--o{ AdCampaign : "brand"
```

## Notifications, growth & analytics

```mermaid
erDiagram
  Notification {
    string id PK
    string userId FK
    enum channel
    string template
    string title
    string body
    json data
    enum status
    string error
    datetime readAt
    datetime sentAt
    datetime createdAt
  }
  PushSubscription {
    string id PK
    string userId FK
    string endpoint UK
    string p256dh
    string auth
    datetime createdAt
  }
  Referral {
    string id PK
    string referrerId FK
    string referredUserId FK
    string rewardStatus
    datetime qualifiedAt
    datetime createdAt
  }
  AnalyticsEvent {
    string id PK
    string name
    string userId
    string anonId
    json properties
    string path
    datetime createdAt
  }
  User ||--o{ Notification : "user"
  User ||--o{ PushSubscription : "user"
  User ||--o{ Referral : "referrer"
  User ||--o{ Referral : "referredUser"
```

## Administration

```mermaid
erDiagram
  AuditLog {
    string id PK
    string actorId
    string action
    string entityType
    string entityId
    json before
    json after
    string ip
    string userAgent
    datetime createdAt
  }
  Setting {
    string key PK
    json value
    string description
    string updatedById
    datetime updatedAt
  }
```

## Fraud monitoring

```mermaid
erDiagram
  RiskFlag {
    string id PK
    enum signal
    int score
    string listingId FK
    string userId FK
    json details
    enum status
    string reviewedById FK
    string reviewNote
    datetime createdAt
    datetime reviewedAt
  }
  Listing |o--o{ RiskFlag : "listing"
  User |o--o{ RiskFlag : "user"
  User |o--o{ RiskFlag : "reviewedBy"
```

## CMS (schema: cms)

```mermaid
erDiagram
  CmsPage {
    string id PK
    string slug
    string locale
    string title
    string body
    string seoTitle
    string seoDescription
    enum status
    datetime publishedAt
    datetime updatedAt
    datetime createdAt
  }
  CmsArticle {
    string id PK
    string slug
    string locale
    string title
    string excerpt
    string body
    string coverUrl
    string tags
    string authorName
    enum status
    datetime publishedAt
    datetime createdAt
    datetime updatedAt
  }
  CmsBanner {
    string id PK
    string placement
    string locale
    string title
    string subtitle
    string imageUrl
    string ctaLabel
    string ctaUrl
    int sortOrder
    enum status
    datetime createdAt
  }
```

