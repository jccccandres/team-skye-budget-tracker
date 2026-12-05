-- Add support for displaying a grocery item's previous scanned price.
-- Run this migration in the Supabase SQL Editor.

ALTER TABLE grocery_items
  ADD COLUMN IF NOT EXISTS previous_price NUMERIC(12, 2)
  CHECK (previous_price IS NULL OR previous_price >= 0);
