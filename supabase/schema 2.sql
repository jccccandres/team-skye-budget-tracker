-- Budget Tracker schema
-- Run this in the Supabase SQL Editor (Dashboard → SQL → New query)
-- for a FRESH Supabase project. It includes everything: expenses, income,
-- debts, shared wallets, and transfers.
--
-- If you already ran the original schema.sql plus the migrations in
-- /supabase/migrations, you do NOT need to run this — your database
-- already matches it. This file exists so a brand new project can be set
-- up in one step instead of running 4 files in order.

-- ---------------------------------------------------------------------------
-- Custom types
-- ---------------------------------------------------------------------------

CREATE TYPE debt_type AS ENUM ('one_time', 'installment');

-- ---------------------------------------------------------------------------
-- Core tables
-- ---------------------------------------------------------------------------

CREATE TABLE wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE wallet_members (
  wallet_id UUID NOT NULL REFERENCES wallets (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (wallet_id, user_id)
);

CREATE TABLE wallet_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES wallets (id) ON DELETE CASCADE,
  invited_email TEXT NOT NULL,
  invited_by UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE credit_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  limit_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  current_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cutoff_day INTEGER NOT NULL CHECK (cutoff_day BETWEEN 1 AND 31),
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  wallet_id UUID REFERENCES wallets (id) ON DELETE CASCADE,
  payment_source TEXT NOT NULL DEFAULT 'wallet' CHECK (payment_source IN ('wallet', 'credit_card')),
  credit_card_id UUID REFERENCES credit_cards (id) ON DELETE SET NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  category TEXT NOT NULL,
  description TEXT,
  date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Credit card bill payments. Unlike debts (which have a stored
-- remaining_balance), a credit card's "amount owed" is always computed as
-- sum(expenses charged to the card) - sum(payments here) - so this table
-- only needs to record payments, no balance-syncing trigger.
CREATE TABLE credit_card_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_card_id UUID NOT NULL REFERENCES credit_cards (id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  date DATE NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE income (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  wallet_id UUID REFERENCES wallets (id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  source TEXT NOT NULL,
  frequency TEXT NOT NULL,
  date DATE NOT NULL,
  -- Retains notes for historical deposits converted from savings goals.
  savings_migration_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Debts are personal-only (not shared via wallets) for now.
CREATE TABLE debts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other' CHECK (category IN ('other', 'car_loan', 'house_loan')),
  type debt_type NOT NULL,
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  monthly_payment NUMERIC(12, 2) CHECK (monthly_payment IS NULL OR monthly_payment >= 0),
  due_date DATE,
  remaining_balance NUMERIC(12, 2) NOT NULL CHECK (remaining_balance >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Debt payments. Unlike savings (where current_amount starts at 0 and is
-- always the sum of its transactions), a debt's remaining_balance starts at
-- whatever the user entered when they added the debt, so a trigger
-- INCREMENTALLY decrements it per payment rather than recomputing from
-- scratch as a sum (see apply_debt_payment() below).
CREATE TABLE debt_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  debt_id UUID NOT NULL REFERENCES debts (id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  date DATE NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- delta, and any auto-created reconciliation transaction.
CREATE TABLE balance_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('personal', 'wallet')),
  wallet_id UUID REFERENCES wallets (id) ON DELETE CASCADE,
  expected_amount NUMERIC(12, 2) NOT NULL,
  actual_amount NUMERIC(12, 2) NOT NULL,
  delta NUMERIC(12, 2) NOT NULL,
  note TEXT,
  adjustment_applied BOOLEAN NOT NULL DEFAULT false,
  adjustment_kind TEXT NOT NULL DEFAULT 'none'
    CHECK (adjustment_kind IN ('none', 'income', 'expense')),
  adjustment_reference_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT balance_verification_scope_target_check CHECK (
    (scope_type = 'personal' AND wallet_id IS NULL)
    OR (scope_type = 'wallet' AND wallet_id IS NOT NULL)
  )
);

CREATE TABLE grocery_stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE grocery_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  store_id UUID REFERENCES grocery_stores (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE grocery_list_members (
  list_id UUID NOT NULL REFERENCES grocery_lists (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (list_id, user_id)
);

CREATE TABLE grocery_list_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id UUID NOT NULL REFERENCES grocery_lists (id) ON DELETE CASCADE,
  invited_email TEXT NOT NULL,
  invited_by UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE grocery_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id UUID NOT NULL REFERENCES grocery_lists (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'pantry_snacks'
    CHECK (category IN ('meat_frozen', 'fruits_veggies', 'pantry_snacks', 'household_cleaning')),
  checked BOOLEAN NOT NULL DEFAULT false,
  price NUMERIC(12, 2) CHECK (price IS NULL OR price >= 0),
  previous_price NUMERIC(12, 2) CHECK (previous_price IS NULL OR previous_price >= 0),
  quantity NUMERIC(12, 3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price NUMERIC(12, 2) CHECK (unit_price IS NULL OR unit_price >= 0),
  store_id UUID REFERENCES grocery_stores (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE grocery_saved_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  barcode TEXT NOT NULL,
  name TEXT NOT NULL,
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  category TEXT NOT NULL DEFAULT 'pantry_snacks'
    CHECK (category IN ('meat_frozen', 'fruits_veggies', 'pantry_snacks', 'household_cleaning')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE grocery_price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  saved_item_id UUID NOT NULL REFERENCES grocery_saved_items (id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  store_id UUID REFERENCES grocery_stores (id) ON DELETE SET NULL,
  old_price NUMERIC(12, 2),
  new_price NUMERIC(12, 2) NOT NULL CHECK (new_price >= 0),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'scan')),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE grocery_store_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES grocery_stores (id) ON DELETE CASCADE,
  saved_item_id UUID NOT NULL REFERENCES grocery_saved_items (id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  barcode TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A record of money moved between Personal, a Wallet, a Debt (payment),
-- or a Credit card (bill payment).
-- See the `create_transfer` function below for how this is used.
CREATE TABLE transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  fee NUMERIC(12, 2) CHECK (fee IS NULL OR fee >= 0),
  date DATE NOT NULL,
  note TEXT,
  source_type TEXT NOT NULL CHECK (source_type IN ('personal', 'wallet')),
  source_wallet_id UUID REFERENCES wallets (id) ON DELETE CASCADE,
  destination_type TEXT NOT NULL CHECK (destination_type IN ('wallet', 'debt', 'credit_card')),
  destination_wallet_id UUID REFERENCES wallets (id) ON DELETE CASCADE,
  destination_debt_id UUID REFERENCES debts (id) ON DELETE CASCADE,
  destination_credit_card_id UUID REFERENCES credit_cards (id) ON DELETE CASCADE,
  -- Purpose of the transfer (e.g. "contribution", "reimbursement"). Only
  -- meaningful for wallet-destination transfers; debt/card destinations
  -- already have a clear named target.
  category TEXT CHECK (
    category IS NULL OR category IN (
      'contribution', 'reimbursement', 'bill_split', 'gift', 'loan', 'savings', 'other'
    )
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT source_wallet_required CHECK (
    (source_type = 'wallet' AND source_wallet_id IS NOT NULL)
    OR (source_type = 'personal' AND source_wallet_id IS NULL)
  ),
  CONSTRAINT destination_target_required CHECK (
    (destination_type = 'wallet' AND destination_wallet_id IS NOT NULL AND destination_debt_id IS NULL AND destination_credit_card_id IS NULL)
    OR (destination_type = 'debt' AND destination_debt_id IS NOT NULL AND destination_wallet_id IS NULL AND destination_credit_card_id IS NULL)
    OR (destination_type = 'credit_card' AND destination_credit_card_id IS NOT NULL AND destination_wallet_id IS NULL AND destination_debt_id IS NULL)
  )
);

ALTER TABLE income
  ADD COLUMN transfer_id UUID UNIQUE REFERENCES transfers (id) ON DELETE CASCADE;

ALTER TABLE expenses
  ADD COLUMN transfer_id UUID UNIQUE REFERENCES transfers (id) ON DELETE CASCADE;

ALTER TABLE debt_payments
  ADD COLUMN transfer_id UUID UNIQUE REFERENCES transfers (id) ON DELETE CASCADE;

ALTER TABLE credit_card_payments
  ADD COLUMN transfer_id UUID UNIQUE REFERENCES transfers (id) ON DELETE CASCADE;

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

CREATE INDEX expenses_user_id_idx ON expenses (user_id);
CREATE INDEX expenses_date_idx ON expenses (date);
CREATE INDEX expenses_wallet_id_idx ON expenses (wallet_id);

CREATE INDEX income_user_id_idx ON income (user_id);
CREATE INDEX income_date_idx ON income (date);
CREATE INDEX income_wallet_id_idx ON income (wallet_id);

CREATE INDEX debts_user_id_idx ON debts (user_id);
CREATE INDEX debts_category_idx ON debts (category);
CREATE INDEX debt_payments_debt_id_idx ON debt_payments (debt_id);

CREATE INDEX credit_card_payments_credit_card_id_idx ON credit_card_payments (credit_card_id);

CREATE INDEX wallet_members_user_id_idx ON wallet_members (user_id);
CREATE INDEX wallet_invites_wallet_id_idx ON wallet_invites (wallet_id);
CREATE INDEX wallet_invites_email_idx ON wallet_invites (invited_email);

CREATE INDEX grocery_list_members_user_id_idx ON grocery_list_members (user_id);
CREATE INDEX grocery_list_invites_list_id_idx ON grocery_list_invites (list_id);
CREATE INDEX grocery_list_invites_email_idx ON grocery_list_invites (invited_email);
CREATE UNIQUE INDEX grocery_list_invites_pending_unique_idx
  ON grocery_list_invites (list_id, lower(invited_email))
  WHERE status = 'pending';

CREATE INDEX balance_verifications_user_created_idx ON balance_verifications (user_id, created_at DESC);
CREATE INDEX balance_verifications_scope_wallet_idx
  ON balance_verifications (user_id, wallet_id, created_at DESC)
  WHERE scope_type = 'wallet';
CREATE INDEX transfers_user_id_idx ON transfers (user_id);
CREATE INDEX transfers_date_idx ON transfers (date);
CREATE INDEX transfers_source_wallet_id_idx ON transfers (source_wallet_id);
CREATE INDEX transfers_destination_wallet_id_idx ON transfers (destination_wallet_id);
CREATE INDEX transfers_destination_debt_id_idx ON transfers (destination_debt_id);
CREATE INDEX transfers_destination_credit_card_id_idx ON transfers (destination_credit_card_id);

CREATE INDEX grocery_saved_items_user_barcode_idx
  ON grocery_saved_items (user_id, barcode);
CREATE INDEX grocery_price_history_item_idx
  ON grocery_price_history (saved_item_id, changed_at DESC);
CREATE INDEX grocery_stores_user_idx
  ON grocery_stores (user_id, name);
CREATE INDEX grocery_store_items_store_idx
  ON grocery_store_items (store_id);
CREATE INDEX grocery_store_items_saved_idx
  ON grocery_store_items (saved_item_id);

CREATE INDEX grocery_items_list_id_idx ON grocery_items (list_id);

-- ---------------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER, bypass RLS internally) used by the
-- policies below to check wallet membership/ownership without triggering
-- recursive RLS evaluation on wallet_members itself.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_wallet_member(target_wallet_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM wallet_members
    WHERE wallet_id = target_wallet_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_wallet_creator(target_wallet_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM wallets
    WHERE id = target_wallet_id AND created_by = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_user_email()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT email FROM auth.users WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_grocery_list_owner(target_list_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM grocery_lists
    WHERE id = target_list_id AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_grocery_list_member(target_list_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM grocery_lists gl
    WHERE gl.id = target_list_id
      AND (
        gl.user_id = auth.uid()
        OR EXISTS (
          SELECT 1
          FROM grocery_list_members glm
          WHERE glm.list_id = gl.id
            AND glm.user_id = auth.uid()
        )
      )
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_wallet_member(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_wallet_creator(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.auth_user_email() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_grocery_list_owner(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_grocery_list_member(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_wallet_peer_emails(peer_user_ids UUID[])
RETURNS TABLE(user_id UUID, email TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT u.id, u.email
  FROM auth.users u
  WHERE u.id = ANY(peer_user_ids)
    AND u.id <> auth.uid()
    AND EXISTS (
      SELECT 1
      FROM wallet_members mine
      JOIN wallet_members theirs ON mine.wallet_id = theirs.wallet_id
      WHERE mine.user_id = auth.uid()
        AND theirs.user_id = u.id
    );
$$;

GRANT EXECUTE ON FUNCTION public.get_wallet_peer_emails(UUID[]) TO authenticated;

-- ---------------------------------------------------------------------------
-- Transfers: move money between Personal and Wallets, or record Debt and
-- Credit Card payments in one atomic operation.
--
-- Runs as the calling user (no SECURITY DEFINER) so every insert inside is
-- still subject to normal RLS - this function just bundles two/three
-- inserts into one all-or-nothing operation:
--   1. A row in `transfers` (the audit trail / source of truth)
--   2. A credit on a wallet destination (a real `income` row) or a payment
--      row for debt / credit-card destinations.
--
-- Money leaving Personal or a Wallet is NOT materialized as a fake expense
-- row (that would pollute expense categories/reports). Instead, dashboards
-- subtract matching `transfers` rows from that source's net balance for the
-- period - see the app-side useDashboard hook.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_transfer(
  p_amount NUMERIC,
  p_date DATE,
  p_note TEXT,
  p_source_type TEXT,
  p_source_wallet_id UUID,
  p_destination_type TEXT,
  p_destination_wallet_id UUID,
  -- Retained as an ignored RPC argument for compatibility with deployed clients.
  p_destination_savings_goal_id UUID,
  -- Legacy positional argument retained for compatibility; wallet-only schema ignores it.
  p_destination_debt_id UUID,
  p_destination_credit_card_id UUID,
  p_fee NUMERIC DEFAULT NULL,
  p_category TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  new_transfer_id UUID;
  fee_wallet_id UUID;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Transfer amount must be greater than zero';
  END IF;

  IF p_fee IS NOT NULL AND p_fee < 0 THEN
    RAISE EXCEPTION 'Transfer fee cannot be negative';
  END IF;

  INSERT INTO transfers (
    user_id, amount, date, note, fee, category,
    source_type, source_wallet_id,
    destination_type, destination_wallet_id, destination_debt_id, destination_credit_card_id
  )
  VALUES (
    auth.uid(), p_amount, p_date, p_note,
    CASE WHEN p_fee IS NOT NULL AND p_fee > 0 THEN p_fee ELSE NULL END,
    CASE WHEN p_destination_type = 'wallet' THEN p_category ELSE NULL END,
    p_source_type, p_source_wallet_id,
    p_destination_type, p_destination_wallet_id, p_destination_debt_id, p_destination_credit_card_id
  )
  RETURNING id INTO new_transfer_id;

  IF p_destination_type = 'wallet' THEN
    INSERT INTO income (user_id, wallet_id, amount, source, frequency, date, transfer_id)
    VALUES (
      auth.uid(), p_destination_wallet_id, p_amount,
      COALESCE(p_note, 'Transfer'), 'One-time', p_date, new_transfer_id
    );
  ELSIF p_destination_type = 'debt' THEN
    INSERT INTO debt_payments (debt_id, amount, date, note, transfer_id)
    VALUES (p_destination_debt_id, p_amount, p_date, p_note, new_transfer_id);
  ELSIF p_destination_type = 'credit_card' THEN
    INSERT INTO credit_card_payments (credit_card_id, amount, date, note, transfer_id)
    VALUES (p_destination_credit_card_id, p_amount, p_date, p_note, new_transfer_id);
  ELSIF p_destination_type NOT IN ('wallet', 'debt', 'credit_card') THEN
    RAISE EXCEPTION 'Unsupported transfer destination type';
  END IF;

  IF p_fee IS NOT NULL AND p_fee > 0 THEN
    fee_wallet_id := CASE WHEN p_source_type = 'wallet' THEN p_source_wallet_id ELSE NULL END;

    INSERT INTO expenses (user_id, wallet_id, amount, category, description, date, transfer_id)
    VALUES (
      auth.uid(), fee_wallet_id, p_fee, 'Other', 'Transfer fee', p_date, new_transfer_id
    );
  END IF;

  RETURN new_transfer_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_transfer(
  NUMERIC, DATE, TEXT, TEXT, UUID, TEXT, UUID, UUID, UUID, UUID, NUMERIC, TEXT
) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_linked_transfer()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.transfer_id IS NOT NULL THEN
    DELETE FROM transfers WHERE id = OLD.transfer_id;
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER income_delete_linked_transfer
  AFTER DELETE ON income
  FOR EACH ROW
  EXECUTE FUNCTION delete_linked_transfer();

CREATE TRIGGER debt_payments_delete_linked_transfer
  AFTER DELETE ON debt_payments
  FOR EACH ROW
  EXECUTE FUNCTION delete_linked_transfer();

CREATE TRIGGER credit_card_payments_delete_linked_transfer
  AFTER DELETE ON credit_card_payments
  FOR EACH ROW
  EXECUTE FUNCTION delete_linked_transfer();

-- Debt payments incrementally decrement/restore debts.remaining_balance
-- (it isn't a pure sum of payments - it can start at a nonzero value the
-- user entered when they added the debt).
CREATE OR REPLACE FUNCTION public.apply_debt_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE debts SET remaining_balance = GREATEST(remaining_balance - NEW.amount, 0)
    WHERE id = NEW.debt_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE debts SET remaining_balance = remaining_balance + OLD.amount
    WHERE id = OLD.debt_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER debt_payments_after_change
AFTER INSERT OR DELETE ON debt_payments
FOR EACH ROW EXECUTE FUNCTION apply_debt_payment();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

ALTER TABLE wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallet_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallet_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE income ENABLE ROW LEVEL SECURITY;
ALTER TABLE debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE debt_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_card_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE balance_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_list_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_list_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_saved_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE grocery_store_items ENABLE ROW LEVEL SECURITY;

-- wallets: visible to members, and to the creator even before their
-- membership row exists (needed so `.insert().select()` can return the
-- new row - Postgres RLS applies SELECT policies to RETURNING too).
CREATE POLICY "Members can view their wallets"
  ON wallets FOR SELECT
  USING (is_wallet_member(id) OR created_by = auth.uid());

CREATE POLICY "Users can create wallets"
  ON wallets FOR INSERT
  WITH CHECK (created_by = auth.uid());

CREATE POLICY "Members can rename their wallets"
  ON wallets FOR UPDATE
  USING (is_wallet_member(id))
  WITH CHECK (is_wallet_member(id));

-- wallet_members
CREATE POLICY "Members can view wallet membership"
  ON wallet_members FOR SELECT
  USING (is_wallet_member(wallet_id));

CREATE POLICY "Owner can add the creator as first member"
  ON wallet_members FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    OR is_wallet_creator(wallet_id)
  );

CREATE POLICY "Members can remove themselves"
  ON wallet_members FOR DELETE
  USING (user_id = auth.uid());

-- wallet_invites: visible to inviter and invitee (matched by email)
CREATE POLICY "Inviter and invitee can view invite"
  ON wallet_invites FOR SELECT
  USING (
    invited_by = auth.uid()
    OR lower(invited_email) = lower(auth_user_email())
  );

CREATE POLICY "Wallet members can create invites"
  ON wallet_invites FOR INSERT
  WITH CHECK (is_wallet_member(wallet_id));

CREATE POLICY "Invitee can update invite status"
  ON wallet_invites FOR UPDATE
  USING (lower(invited_email) = lower(auth_user_email()))
  WITH CHECK (lower(invited_email) = lower(auth_user_email()));

CREATE POLICY "Inviter can cancel a pending invite"
  ON wallet_invites FOR DELETE
  USING (invited_by = auth.uid());

-- expenses: personal (wallet_id IS NULL) or shared wallet access
CREATE POLICY "Users can view own or wallet expenses"
  ON expenses FOR SELECT
  USING (
    (wallet_id IS NULL AND auth.uid() = user_id)
    OR is_wallet_member(wallet_id)
  );

CREATE POLICY "Users can insert own or wallet expenses"
  ON expenses FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND (wallet_id IS NULL OR is_wallet_member(wallet_id))
  );

CREATE POLICY "Users can update own or wallet expenses"
  ON expenses FOR UPDATE
  USING (
    (wallet_id IS NULL AND auth.uid() = user_id)
    OR is_wallet_member(wallet_id)
  )
  WITH CHECK (
    (wallet_id IS NULL AND auth.uid() = user_id)
    OR is_wallet_member(wallet_id)
  );

CREATE POLICY "Users can delete own or wallet expenses"
  ON expenses FOR DELETE
  USING (
    (wallet_id IS NULL AND auth.uid() = user_id)
    OR is_wallet_member(wallet_id)
  );

-- income: personal (wallet_id IS NULL) or shared wallet access
CREATE POLICY "Users can view own or wallet income"
  ON income FOR SELECT
  USING (
    (wallet_id IS NULL AND auth.uid() = user_id)
    OR is_wallet_member(wallet_id)
  );

CREATE POLICY "Users can insert own or wallet income"
  ON income FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND (wallet_id IS NULL OR is_wallet_member(wallet_id))
  );

CREATE POLICY "Users can update own or wallet income"
  ON income FOR UPDATE
  USING (
    (wallet_id IS NULL AND auth.uid() = user_id)
    OR is_wallet_member(wallet_id)
  )
  WITH CHECK (
    (wallet_id IS NULL AND auth.uid() = user_id)
    OR is_wallet_member(wallet_id)
  );

CREATE POLICY "Users can delete own or wallet income"
  ON income FOR DELETE
  USING (
    (wallet_id IS NULL AND auth.uid() = user_id)
    OR is_wallet_member(wallet_id)
  );

-- debts: personal only
CREATE POLICY "Users can view own debts"
  ON debts FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own debts"
  ON debts FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own debts"
  ON debts FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own debts"
  ON debts FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can view own debt payments"
  ON debt_payments FOR SELECT
  USING (debt_id IN (SELECT id FROM debts WHERE user_id = auth.uid()));

CREATE POLICY "Users can insert own debt payments"
  ON debt_payments FOR INSERT
  WITH CHECK (debt_id IN (SELECT id FROM debts WHERE user_id = auth.uid()));

CREATE POLICY "Users can delete own debt payments"
  ON debt_payments FOR DELETE
  USING (debt_id IN (SELECT id FROM debts WHERE user_id = auth.uid()));

CREATE POLICY "Users can view own credit cards"
  ON credit_cards FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own credit cards"
  ON credit_cards FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own credit cards"
  ON credit_cards FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own credit cards"
  ON credit_cards FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can view own credit card payments"
  ON credit_card_payments FOR SELECT
  USING (credit_card_id IN (SELECT id FROM credit_cards WHERE user_id = auth.uid()));

CREATE POLICY "Users can insert own credit card payments"
  ON credit_card_payments FOR INSERT
  WITH CHECK (credit_card_id IN (SELECT id FROM credit_cards WHERE user_id = auth.uid()));

CREATE POLICY "Users can delete own credit card payments"
  ON credit_card_payments FOR DELETE
  USING (credit_card_id IN (SELECT id FROM credit_cards WHERE user_id = auth.uid()));

CREATE POLICY "Users can view their balance verifications"
  ON balance_verifications FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert their balance verifications"
  ON balance_verifications FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- transfers: visible to the creator and to members of any touched shared wallet.
CREATE POLICY "Users can view relevant transfers"
  ON transfers FOR SELECT
  USING (
    user_id = auth.uid()
    OR (source_type = 'wallet' AND is_wallet_member(source_wallet_id))
    OR (destination_type = 'wallet' AND is_wallet_member(destination_wallet_id))
  );

CREATE POLICY "Users can create valid transfers"
  ON transfers FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND (
      (source_type = 'personal')
      OR (source_type = 'wallet' AND is_wallet_member(source_wallet_id))
    )
    AND (
      (destination_type = 'wallet' AND is_wallet_member(destination_wallet_id))
      OR (
        destination_type = 'debt'
        AND EXISTS (
          SELECT 1 FROM debts
          WHERE id = destination_debt_id AND user_id = auth.uid()
        )
      )
      OR (
        destination_type = 'credit_card'
        AND EXISTS (
          SELECT 1 FROM credit_cards
          WHERE id = destination_credit_card_id AND user_id = auth.uid()
        )
      )
    )
  );

-- grocery_lists / grocery_items: standalone, personal-only (not tied to
-- wallets). Items are governed by ownership of their parent list.
-- grocery lists/items: owners can manage list metadata; owners + members
-- can collaborate on list items.
CREATE POLICY "Users can view own or shared grocery lists"
  ON grocery_lists FOR SELECT
  USING (is_grocery_list_member(id));

CREATE POLICY "Users can insert own grocery lists"
  ON grocery_lists FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Owners can update grocery lists"
  ON grocery_lists FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Owners can delete grocery lists"
  ON grocery_lists FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can view own or shared grocery items"
  ON grocery_items FOR SELECT
  USING (is_grocery_list_member(list_id));

CREATE POLICY "Users can insert own or shared grocery items"
  ON grocery_items FOR INSERT
  WITH CHECK (is_grocery_list_member(list_id));

CREATE POLICY "Users can update own or shared grocery items"
  ON grocery_items FOR UPDATE
  USING (is_grocery_list_member(list_id))
  WITH CHECK (is_grocery_list_member(list_id));

CREATE POLICY "Users can delete own or shared grocery items"
  ON grocery_items FOR DELETE
  USING (is_grocery_list_member(list_id));

CREATE POLICY "Members can view grocery list membership"
  ON grocery_list_members FOR SELECT
  USING (is_grocery_list_member(list_id));

CREATE POLICY "Owners can add grocery list members"
  ON grocery_list_members FOR INSERT
  WITH CHECK (
    is_grocery_list_owner(list_id)
    OR (
      user_id = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM grocery_list_invites gli
        WHERE gli.list_id = grocery_list_members.list_id
          AND lower(gli.invited_email) = lower(auth_user_email())
          AND gli.status = 'accepted'
      )
    )
  );

CREATE POLICY "Members can leave grocery list"
  ON grocery_list_members FOR DELETE
  USING (user_id = auth.uid() OR is_grocery_list_owner(list_id));

CREATE POLICY "Inviter or invitee can view grocery invite"
  ON grocery_list_invites FOR SELECT
  USING (
    invited_by = auth.uid()
    OR lower(invited_email) = lower(auth_user_email())
  );

CREATE POLICY "Members can create grocery invites"
  ON grocery_list_invites FOR INSERT
  WITH CHECK (
    invited_by = auth.uid()
    AND is_grocery_list_member(list_id)
  );

CREATE POLICY "Invitee can update grocery invite status"
  ON grocery_list_invites FOR UPDATE
  USING (lower(invited_email) = lower(auth_user_email()))
  WITH CHECK (lower(invited_email) = lower(auth_user_email()));

CREATE POLICY "Inviter can cancel grocery invite"
  ON grocery_list_invites FOR DELETE
  USING (invited_by = auth.uid());

CREATE POLICY "Authenticated users can manage grocery stores"
  ON grocery_stores FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated users can manage grocery saved items"
  ON grocery_saved_items FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated users can manage grocery price history"
  ON grocery_price_history FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Authenticated users can manage grocery store items"
  ON grocery_store_items FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- ---------------------------------------------------------------------------
-- Aggregate income/expense/transfer totals server-side (SUM), instead of
-- fetching every row to the browser and summing there in JavaScript. This
-- keeps the Dashboard (which only needs totals, not the underlying rows)
-- fast as transaction history grows, without needing snapshot tables or
-- scheduled jobs to stay in sync - it's a live query, always correct.
--
-- Transactions/Reports still fetch full rows (they need them for the
-- transaction list / category breakdown), so they keep using the existing
-- row-fetching path in useWalletPeriodFinancials.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_wallet_totals(
  p_wallet_id UUID,
  p_start DATE DEFAULT NULL,
  p_end DATE DEFAULT NULL
)
RETURNS TABLE (
  total_income NUMERIC,
  total_expenses NUMERIC,
  total_credit_card_expenses NUMERIC,
  transferred_out NUMERIC
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT
    COALESCE((
      SELECT SUM(amount) FROM income
      WHERE (
        (p_wallet_id IS NULL AND wallet_id IS NULL AND user_id = auth.uid())
        OR (p_wallet_id IS NOT NULL AND wallet_id = p_wallet_id)
      )
      AND (p_start IS NULL OR date >= p_start)
      AND (p_end IS NULL OR date <= p_end)
    ), 0) AS total_income,
    COALESCE((
      SELECT SUM(amount) FROM expenses
      WHERE (
        (p_wallet_id IS NULL AND wallet_id IS NULL AND user_id = auth.uid())
        OR (p_wallet_id IS NOT NULL AND wallet_id = p_wallet_id)
      )
      AND (p_start IS NULL OR date >= p_start)
      AND (p_end IS NULL OR date <= p_end)
    ), 0) AS total_expenses,
    COALESCE((
      SELECT SUM(amount) FROM expenses
      WHERE (
        (p_wallet_id IS NULL AND wallet_id IS NULL AND user_id = auth.uid())
        OR (p_wallet_id IS NOT NULL AND wallet_id = p_wallet_id)
      )
      AND payment_source = 'credit_card'
      AND (p_start IS NULL OR date >= p_start)
      AND (p_end IS NULL OR date <= p_end)
    ), 0) AS total_credit_card_expenses,
    COALESCE((
      SELECT SUM(amount) FROM transfers
      WHERE (
        (p_wallet_id IS NULL AND source_type = 'personal' AND user_id = auth.uid())
        OR (p_wallet_id IS NOT NULL AND source_type = 'wallet' AND source_wallet_id = p_wallet_id)
      )
      AND (p_start IS NULL OR date >= p_start)
      AND (p_end IS NULL OR date <= p_end)
    ), 0) AS transferred_out;
$$;

GRANT EXECUTE ON FUNCTION public.get_wallet_totals(UUID, DATE, DATE) TO authenticated;

CREATE OR REPLACE FUNCTION record_grocery_price_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER grocery_saved_items_price_change
  BEFORE UPDATE ON grocery_saved_items
  FOR EACH ROW EXECUTE FUNCTION record_grocery_price_change();

CREATE OR REPLACE FUNCTION public.delete_transfer(p_transfer_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  transfer_owner UUID;
BEGIN
  SELECT user_id INTO transfer_owner FROM public.transfers WHERE id = p_transfer_id;
  IF transfer_owner IS NULL THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF transfer_owner <> auth.uid() THEN RAISE EXCEPTION 'Only the transfer creator can delete it'; END IF;
  DELETE FROM public.transfers WHERE id = p_transfer_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_transfer(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_transfer(
  p_transfer_id UUID, p_amount NUMERIC, p_fee NUMERIC, p_date DATE, p_note TEXT,
  p_source_type TEXT, p_source_wallet_id UUID, p_destination_type TEXT,
  p_destination_wallet_id UUID, p_destination_savings_goal_id UUID,
  p_destination_debt_id UUID, p_destination_credit_card_id UUID, p_category TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  old_transfer public.transfers%ROWTYPE;
  fee_wallet_id UUID;
  old_savings_migration_note TEXT;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Transfer amount must be greater than zero'; END IF;
  IF p_fee IS NOT NULL AND p_fee < 0 THEN RAISE EXCEPTION 'Transfer fee cannot be negative'; END IF;
  SELECT * INTO old_transfer FROM public.transfers WHERE id = p_transfer_id;
  IF old_transfer.id IS NULL THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF old_transfer.user_id <> auth.uid() THEN RAISE EXCEPTION 'Only the transfer creator can edit it'; END IF;

  IF old_transfer.destination_type = 'wallet'
    AND p_destination_type = 'wallet'
    AND old_transfer.destination_wallet_id = p_destination_wallet_id THEN
    SELECT i.savings_migration_note INTO old_savings_migration_note
    FROM public.income i
    WHERE i.transfer_id = p_transfer_id
      AND i.wallet_id = old_transfer.destination_wallet_id;
  END IF;

  DELETE FROM public.transfers WHERE id = p_transfer_id;

  INSERT INTO public.transfers (
    id, user_id, amount, date, note, fee, category, source_type, source_wallet_id,
    destination_type, destination_wallet_id,
    destination_debt_id, destination_credit_card_id, created_at
  ) VALUES (
    p_transfer_id, old_transfer.user_id, p_amount, p_date, p_note,
    CASE WHEN p_fee IS NOT NULL AND p_fee > 0 THEN p_fee ELSE NULL END,
    CASE WHEN p_destination_type = 'wallet' THEN p_category ELSE NULL END,
    p_source_type, p_source_wallet_id, p_destination_type, p_destination_wallet_id,
    p_destination_debt_id, p_destination_credit_card_id, old_transfer.created_at
  );

  IF p_destination_type = 'wallet' THEN
    INSERT INTO public.income (user_id, wallet_id, amount, source, frequency, date, transfer_id, savings_migration_note)
    VALUES (auth.uid(), p_destination_wallet_id, p_amount, COALESCE(p_note, 'Transfer'), 'One-time', p_date, p_transfer_id, old_savings_migration_note);
  ELSIF p_destination_type = 'debt' THEN
    INSERT INTO public.debt_payments (debt_id, amount, date, note, transfer_id)
    VALUES (p_destination_debt_id, p_amount, p_date, p_note, p_transfer_id);
  ELSIF p_destination_type = 'credit_card' THEN
    INSERT INTO public.credit_card_payments (credit_card_id, amount, date, note, transfer_id)
    VALUES (p_destination_credit_card_id, p_amount, p_date, p_note, p_transfer_id);
  ELSIF p_destination_type NOT IN ('wallet', 'debt', 'credit_card') THEN
    RAISE EXCEPTION 'Unsupported transfer destination type';
  END IF;

  IF p_fee IS NOT NULL AND p_fee > 0 THEN
    fee_wallet_id := CASE WHEN p_source_type = 'wallet' THEN p_source_wallet_id ELSE NULL END;
    INSERT INTO public.expenses (user_id, wallet_id, amount, category, description, date, transfer_id)
    VALUES (auth.uid(), fee_wallet_id, p_fee, 'Other', 'Transfer fee', p_date, p_transfer_id);
  END IF;

  RETURN p_transfer_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_transfer(
  UUID, NUMERIC, NUMERIC, DATE, TEXT, TEXT, UUID,
  TEXT, UUID, UUID, UUID, UUID, TEXT
) TO authenticated;

-- BEGIN SIMPLE BUDGETS
-- Each definition repeats monthly and belongs only to its creator.
CREATE TABLE public.budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('income_target', 'spending_limit')),
  title TEXT,
  wallet_ids UUID[] NOT NULL,
  include_personal BOOLEAN NOT NULL DEFAULT false,
  categories TEXT[] NOT NULL DEFAULT '{}',
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0 AND amount <> 'NaN'::numeric),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX budgets_user_id_idx ON public.budgets (user_id);

ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own budgets" ON public.budgets FOR SELECT
  USING (user_id = auth.uid());
CREATE POLICY "Users can create own budgets" ON public.budgets FOR INSERT
  WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can update own budgets" ON public.budgets FOR UPDATE
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can delete own budgets" ON public.budgets FOR DELETE
  USING (user_id = auth.uid());

-- Arrays cannot have foreign keys. Validate their contents and current
-- membership on every write; old definitions remain readable after access loss.
CREATE OR REPLACE FUNCTION public.validate_budget()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF auth.uid() IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Budget owner must be the authenticated user' USING ERRCODE = '42501';
  END IF;
  IF NEW.include_personal IS NULL THEN
    RAISE EXCEPTION 'Personal account selection must not be null' USING ERRCODE = '23514';
  END IF;
  IF NEW.wallet_ids IS NULL OR (cardinality(NEW.wallet_ids) > 0 AND array_ndims(NEW.wallet_ids) <> 1) THEN
    RAISE EXCEPTION 'Wallets must be a one-dimensional array' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(NEW.wallet_ids) AS w(id) WHERE w.id IS NULL)
    OR (SELECT count(*) <> count(DISTINCT w.id) FROM unnest(NEW.wallet_ids) AS w(id)) THEN
    RAISE EXCEPTION 'Wallets must not contain nulls or duplicates' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(NEW.wallet_ids) AS w(id)
             WHERE NOT public.is_wallet_member(w.id)) THEN
    RAISE EXCEPTION 'Membership required for every selected wallet' USING ERRCODE = '42501';
  END IF;
  IF NEW.categories IS NULL OR (cardinality(NEW.categories) > 0 AND array_ndims(NEW.categories) <> 1) THEN
    RAISE EXCEPTION 'Categories must be a one-dimensional array' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(NEW.categories) AS c(category)
    WHERE c.category IS NULL OR c.category NOT IN (
      'Housing', 'Food', 'Grocery', 'Transport', 'Utilities',
      'Healthcare', 'Entertainment', 'Shopping', 'Education', 'Other'
    )
  ) OR (SELECT count(*) <> count(DISTINCT c.category) FROM unnest(NEW.categories) AS c(category)) THEN
    RAISE EXCEPTION 'Categories must be valid and contain no nulls or duplicates' USING ERRCODE = '23514';
  END IF;
  IF NEW.kind = 'spending_limit' AND (
    NEW.title IS NULL OR NEW.title !~ '[^[:space:]]'
    OR (NOT NEW.include_personal AND cardinality(NEW.wallet_ids) = 0)
  ) THEN
    RAISE EXCEPTION 'Spending budgets require a title and at least one account' USING ERRCODE = '23514';
  END IF;
  IF NEW.kind = 'income_target' AND (
    NEW.title IS NOT NULL OR cardinality(NEW.categories) <> 0
    OR (NEW.include_personal AND cardinality(NEW.wallet_ids) <> 0)
    OR (NOT NEW.include_personal AND cardinality(NEW.wallet_ids) <> 1)
  ) THEN
    RAISE EXCEPTION 'Income budgets require exactly one account and no title or categories' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER budgets_validate BEFORE INSERT OR UPDATE ON public.budgets
  FOR EACH ROW EXECUTE FUNCTION public.validate_budget();

-- The start is the first day of a month and the end is the next month's first
-- day (exclusive). Expenses include card charges and
-- transfer fees; income includes transfer receipts. Transfer principal is not
-- added separately. Return null instead of a partial total after access loss.
CREATE OR REPLACE FUNCTION public.get_budget_progress(p_start DATE, p_end DATE)
RETURNS TABLE (budget_id UUID, actual NUMERIC)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_start IS NULL OR p_end IS NULL OR NOT isfinite(p_start) OR NOT isfinite(p_end)
    OR p_start <> date_trunc('month', p_start::timestamp)::date
    OR p_end <> (p_start + interval '1 month')::date THEN
    RAISE EXCEPTION 'Dates must span exactly one calendar month' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
    SELECT b.id,
      CASE
        WHEN EXISTS (SELECT 1 FROM unnest(b.wallet_ids) AS w(id)
                     WHERE NOT public.is_wallet_member(w.id)) THEN NULL::numeric
        WHEN b.kind = 'spending_limit' THEN (
          SELECT COALESCE(sum(e.amount), 0::numeric)
          FROM public.expenses AS e
          WHERE (e.wallet_id = ANY(b.wallet_ids)
                 OR (b.include_personal AND e.wallet_id IS NULL AND e.user_id = auth.uid()))
            AND (cardinality(b.categories) = 0 OR e.category = ANY(b.categories))
            AND e.date >= p_start AND e.date < p_end
        )
        ELSE (
          SELECT COALESCE(sum(i.amount), 0::numeric)
          FROM public.income AS i
          WHERE (i.wallet_id = ANY(b.wallet_ids)
                 OR (b.include_personal AND i.wallet_id IS NULL AND i.user_id = auth.uid()))
            AND i.date >= p_start AND i.date < p_end
        )
      END
    FROM public.budgets AS b
    WHERE b.user_id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.get_budget_progress(DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_budget_progress(DATE, DATE) TO authenticated;
-- END SIMPLE BUDGETS
