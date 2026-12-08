-- Run after migrations (npm run db:extensions). Safe to run many times.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_quantity_nonneg') THEN
    ALTER TABLE "Inventory" ADD CONSTRAINT inventory_quantity_nonneg CHECK ("quantity" >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_product_name_trgm ON "Product" USING gin (lower("name") gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_product_sku_trgm ON "Product" USING gin (lower("sku") gin_trgm_ops);
