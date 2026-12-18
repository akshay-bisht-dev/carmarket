-- Denormalised catalogue attributes on listings for fast filtering and facets.
ALTER TABLE "marketplace"."listings"
  ADD COLUMN "body_type"    "marketplace"."BodyType"     NOT NULL,
  ADD COLUMN "brand_id"     UUID                         NOT NULL,
  ADD COLUMN "fuel"         "marketplace"."FuelType"     NOT NULL,
  ADD COLUMN "model_id"     UUID                         NOT NULL,
  ADD COLUMN "transmission" "marketplace"."Transmission" NOT NULL;

CREATE INDEX "listings_brand_id_model_id_idx" ON "marketplace"."listings"("brand_id", "model_id");
CREATE INDEX "listings_fuel_transmission_body_type_idx" ON "marketplace"."listings"("fuel", "transmission", "body_type");
