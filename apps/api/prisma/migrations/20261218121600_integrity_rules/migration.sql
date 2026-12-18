-- Integrity rules that Prisma's schema language cannot express.

-- Business rule 5: only one active dealer assignment per lead.
CREATE UNIQUE INDEX "uq_lead_active_assignment"
  ON "marketplace"."lead_assignments" ("lead_id")
  WHERE "status" IN ('ACTIVE', 'ACCEPTED');

-- Immutable financial ledger and audit trail.
CREATE OR REPLACE FUNCTION "marketplace"."forbid_mutation"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not permitted', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ledger_entries_immutable"
  BEFORE UPDATE OR DELETE ON "marketplace"."ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION "marketplace"."forbid_mutation"();

CREATE TRIGGER "audit_logs_immutable"
  BEFORE UPDATE OR DELETE ON "marketplace"."audit_logs"
  FOR EACH ROW EXECUTE FUNCTION "marketplace"."forbid_mutation"();

CREATE TRIGGER "listing_price_history_immutable"
  BEFORE UPDATE OR DELETE ON "marketplace"."listing_price_history"
  FOR EACH ROW EXECUTE FUNCTION "marketplace"."forbid_mutation"();

-- Wallet balances can never go negative.
ALTER TABLE "marketplace"."wallets"
  ADD CONSTRAINT "wallet_balance_non_negative" CHECK ("balance_paise" >= 0),
  ADD CONSTRAINT "wallet_credits_non_negative" CHECK ("lead_credits" >= 0);

-- Domain checks.
ALTER TABLE "marketplace"."model_reviews"  ADD CONSTRAINT "model_review_rating_range"  CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "marketplace"."dealer_reviews" ADD CONSTRAINT "dealer_review_rating_range" CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "marketplace"."listings"       ADD CONSTRAINT "listing_price_positive"     CHECK ("price_paise" > 0);
ALTER TABLE "marketplace"."listings"       ADD CONSTRAINT "listing_seller_consistency" CHECK (
  ("seller_type" = 'DEALER' AND "dealer_id" IS NOT NULL) OR
  ("seller_type" = 'INDIVIDUAL' AND "seller_user_id" IS NOT NULL AND "dealer_id" IS NULL)
);
ALTER TABLE "marketplace"."payments"       ADD CONSTRAINT "payment_refund_le_total"    CHECK ("refunded_paise" <= "total_paise");

-- Full-text search over listings (used by the PostgreSQL search provider).
ALTER TABLE "marketplace"."listings" ADD COLUMN "search_text" tsvector
  GENERATED ALWAYS AS (to_tsvector('simple', coalesce("title", '') || ' ' || coalesce("description", ''))) STORED;
CREATE INDEX "listings_search_text_idx" ON "marketplace"."listings" USING GIN ("search_text");
