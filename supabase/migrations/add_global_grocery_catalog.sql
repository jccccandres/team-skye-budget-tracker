-- Make grocery stores, saved items, and store item prices global/shared.
-- Grocery lists remain personal/shared, but their store and catalog choices
-- are available to every authenticated user.

ALTER TABLE grocery_stores ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE grocery_saved_items ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE grocery_store_items ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE grocery_price_history ALTER COLUMN user_id DROP NOT NULL;

-- Keep store names and barcodes usable as a single shared catalog.
ALTER TABLE grocery_stores DROP CONSTRAINT IF EXISTS grocery_stores_user_id_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS grocery_stores_global_name_idx
  ON grocery_stores (lower(name));

ALTER TABLE grocery_saved_items DROP CONSTRAINT IF EXISTS grocery_saved_items_user_id_barcode_key;
CREATE UNIQUE INDEX IF NOT EXISTS grocery_saved_items_global_barcode_idx
  ON grocery_saved_items (barcode);

ALTER TABLE grocery_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_saved_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_store_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_price_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage their grocery stores" ON grocery_stores;
DROP POLICY IF EXISTS "Authenticated users can manage grocery stores" ON grocery_stores;
CREATE POLICY "Authenticated users can manage grocery stores"
  ON grocery_stores FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Users can manage their grocery saved items" ON grocery_saved_items;
DROP POLICY IF EXISTS "Authenticated users can manage grocery saved items" ON grocery_saved_items;
CREATE POLICY "Authenticated users can manage grocery saved items"
  ON grocery_saved_items FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Users can manage their grocery store items" ON grocery_store_items;
DROP POLICY IF EXISTS "Authenticated users can manage grocery store items" ON grocery_store_items;
CREATE POLICY "Authenticated users can manage grocery store items"
  ON grocery_store_items FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Users can manage their grocery price history" ON grocery_price_history;
DROP POLICY IF EXISTS "Authenticated users can manage grocery price history" ON grocery_price_history;
CREATE POLICY "Authenticated users can manage grocery price history"
  ON grocery_price_history FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);
