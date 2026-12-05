-- Store quantity and unit price for grocery list items.
-- Run this migration in the Supabase SQL Editor.

ALTER TABLE grocery_items
  ADD COLUMN IF NOT EXISTS previous_price NUMERIC(12, 2)
  CHECK (previous_price IS NULL OR previous_price >= 0);

ALTER TABLE grocery_items
  ADD COLUMN IF NOT EXISTS quantity NUMERIC(12, 3) NOT NULL DEFAULT 1
  CHECK (quantity > 0);

ALTER TABLE grocery_items
  ADD COLUMN IF NOT EXISTS unit_price NUMERIC(12, 2)
  CHECK (unit_price IS NULL OR unit_price >= 0);

UPDATE grocery_items
SET unit_price = COALESCE(unit_price, price)
WHERE price IS NOT NULL;

UPDATE grocery_items
SET previous_price = COALESCE(previous_price, unit_price, price)
WHERE checked = true AND price IS NOT NULL;
