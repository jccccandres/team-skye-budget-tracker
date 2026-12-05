-- Barcode catalog and price history for the grocery module.
-- Run in Supabase SQL Editor after add_grocery_lists.sql.

CREATE TABLE IF NOT EXISTS grocery_saved_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  barcode TEXT NOT NULL,
  name TEXT NOT NULL,
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  category TEXT NOT NULL DEFAULT 'pantry_snacks'
    CHECK (category IN ('meat_frozen', 'fruits_veggies', 'pantry_snacks', 'household_cleaning')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, barcode)
);

CREATE TABLE IF NOT EXISTS grocery_price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  saved_item_id UUID NOT NULL REFERENCES grocery_saved_items (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  old_price NUMERIC(12, 2),
  new_price NUMERIC(12, 2) NOT NULL CHECK (new_price >= 0),
  source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual', 'scan')),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS grocery_saved_items_user_barcode_idx
  ON grocery_saved_items (user_id, barcode);
CREATE INDEX IF NOT EXISTS grocery_price_history_item_idx
  ON grocery_price_history (saved_item_id, changed_at DESC);

ALTER TABLE grocery_saved_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_price_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage their grocery saved items" ON grocery_saved_items;
CREATE POLICY "Users can manage their grocery saved items"
  ON grocery_saved_items FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage their grocery price history" ON grocery_price_history;
CREATE POLICY "Users can manage their grocery price history"
  ON grocery_price_history FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION record_grocery_price_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.price IS DISTINCT FROM NEW.price THEN
    INSERT INTO grocery_price_history (saved_item_id, user_id, old_price, new_price, source)
    VALUES (NEW.id, NEW.user_id, OLD.price, NEW.price, 'manual');
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS grocery_saved_items_price_change ON grocery_saved_items;
CREATE TRIGGER grocery_saved_items_price_change
  BEFORE UPDATE ON grocery_saved_items
  FOR EACH ROW EXECUTE FUNCTION record_grocery_price_change();
