-- Run after migrations (npm run db:extensions). Safe to run many times.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_quantity_nonneg') THEN
    ALTER TABLE "Inventory" ADD CONSTRAINT inventory_quantity_nonneg CHECK ("quantity" >= 0);
  END IF;
END $$;
