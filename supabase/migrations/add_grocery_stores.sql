-- Separate store catalog. A store can reuse the user's saved grocery items,
-- with a store-specific price and optional in-store barcode alias.

CREATE TABLE IF NOT EXISTS grocery_stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

ALTER TABLE grocery_lists
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES grocery_stores (id) ON DELETE SET NULL;

ALTER TABLE grocery_items
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES grocery_stores (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS grocery_store_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES grocery_stores (id) ON DELETE CASCADE,
  saved_item_id UUID NOT NULL REFERENCES grocery_saved_items (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  barcode TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, saved_item_id),
  UNIQUE (store_id, barcode)
);

ALTER TABLE grocery_price_history
  ADD COLUMN IF NOT EXISTS store_id UUID REFERENCES grocery_stores (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS grocery_stores_user_idx ON grocery_stores (user_id, name);
CREATE INDEX IF NOT EXISTS grocery_store_items_store_idx ON grocery_store_items (store_id);
CREATE INDEX IF NOT EXISTS grocery_store_items_saved_idx ON grocery_store_items (saved_item_id);

ALTER TABLE grocery_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_store_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage their grocery stores" ON grocery_stores;
CREATE POLICY "Users can manage their grocery stores"
  ON grocery_stores FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage their grocery store items" ON grocery_store_items;
CREATE POLICY "Users can manage their grocery store items"
  ON grocery_store_items FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
