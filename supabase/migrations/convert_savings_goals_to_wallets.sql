-- One-time forward migration. Run as a BYPASSRLS/superuser role in a single
-- session, after all existing migrations (including removal of recurring
-- transfers). Take a backup and deploy the wallet-only client in coordination.
-- No legacy rows are deleted: their transfer FKs are detached only after their
-- original values have been archived. Do not disable the protective triggers.

BEGIN;

-- Prevent writes and phantoms while validating and copying. In particular a
-- concurrent transfer RPC must not insert a destination after our snapshot.
LOCK TABLE public.savings_goals, public.savings_transactions, public.transfers,
  public.wallets, public.wallet_members, public.income, public.expenses,
  public.balance_verifications, public.debt_payments, public.credit_card_payments
  IN SHARE ROW EXCLUSIVE MODE;

DO $$
BEGIN
  IF to_regclass('public.recurring_transfers') IS NOT NULL THEN
    EXECUTE 'LOCK TABLE public.recurring_transfers IN SHARE ROW EXCLUSIVE MODE';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles
                 WHERE rolname = current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'Migration requires a superuser or BYPASSRLS role to see all users';
  END IF;
  -- Replace the existing RPC, not an overload with new default privileges.
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.oid = to_regprocedure('public.update_transfer(uuid,numeric,numeric,date,text,text,uuid,text,uuid,uuid,uuid,uuid,text)')
      AND p.prokind = 'f' AND p.prosecdef AND p.prorettype = 'uuid'::regtype
      AND p.proargnames = ARRAY[
        'p_transfer_id', 'p_amount', 'p_fee', 'p_date', 'p_note',
        'p_source_type', 'p_source_wallet_id', 'p_destination_type',
        'p_destination_wallet_id', 'p_destination_savings_goal_id',
        'p_destination_debt_id', 'p_destination_credit_card_id', 'p_category'
      ]::text[]
  ) THEN
    RAISE EXCEPTION 'Expected SECURITY DEFINER update_transfer RPC with category parameter and UUID return not found';
  END IF;
END $$;

-- The original transfer backfill matched only goal, amount and date, and did
-- not enforce a one-to-one match before UPDATE. A matching unlinked deposit can
-- be a manual deposit or an incorrectly linked duplicate; there is no safe way
-- to distinguish them. Refuse even if a transfer already has a linked deposit.
DO $$
DECLARE bad UUID;
BEGIN
  SELECT g.id INTO bad FROM public.savings_goals g
  WHERE g.current_amount IS DISTINCT FROM (
    SELECT COALESCE(sum(CASE WHEN s.type = 'deposit' THEN s.amount ELSE -s.amount END), 0)
    FROM public.savings_transactions s WHERE s.goal_id = g.id
  ) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Savings goal % has a balance inconsistent with its transactions', bad; END IF;

  SELECT s.id INTO bad FROM public.savings_transactions s
  LEFT JOIN public.transfers t ON t.id = s.transfer_id
  LEFT JOIN public.savings_goals g ON g.id = s.goal_id
  WHERE s.transfer_id IS NOT NULL AND (
    t.id IS NULL OR g.id IS NULL OR t.destination_type <> 'savings_goal'
    OR t.destination_savings_goal_id IS DISTINCT FROM s.goal_id
    OR t.user_id IS DISTINCT FROM g.user_id OR s.type <> 'deposit'
    OR t.amount IS DISTINCT FROM s.amount OR t.date IS DISTINCT FROM s.date
  ) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Savings transaction % has an inconsistent transfer link', bad; END IF;

  SELECT t.id INTO bad FROM public.transfers t
  LEFT JOIN public.savings_goals g ON g.id = t.destination_savings_goal_id
  LEFT JOIN public.savings_transactions s ON s.transfer_id = t.id
  WHERE t.destination_type = 'savings_goal' AND (
    g.id IS NULL OR t.user_id IS DISTINCT FROM g.user_id OR s.id IS NULL
    OR EXISTS (SELECT 1 FROM public.income i WHERE i.transfer_id = t.id)
    OR EXISTS (SELECT 1 FROM public.debt_payments d WHERE d.transfer_id = t.id)
    OR EXISTS (SELECT 1 FROM public.credit_card_payments c WHERE c.transfer_id = t.id)
  ) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Savings transfer % has a missing/invalid deposit, owner or conflicting destination', bad; END IF;

  SELECT s.id INTO bad FROM public.savings_transactions s
  JOIN public.transfers t ON t.destination_type = 'savings_goal'
    AND t.destination_savings_goal_id = s.goal_id AND t.amount = s.amount
    AND t.date = s.date
  WHERE s.transfer_id IS NULL AND s.type = 'deposit' LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Unlinked deposit % matches a savings transfer; resolve ambiguity before migration', bad; END IF;

  -- Also reject multiple same-key transfers: an existing link may have been
  -- assigned arbitrarily by the old backfill even if no deposit is unlinked.
  SELECT t.id INTO bad FROM public.transfers t
  WHERE t.destination_type = 'savings_goal' AND EXISTS (
    SELECT 1 FROM public.transfers other
    WHERE other.destination_type = 'savings_goal' AND other.id <> t.id
      AND other.destination_savings_goal_id = t.destination_savings_goal_id
      AND other.amount = t.amount AND other.date = t.date
  ) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Savings transfer % has an ambiguous same-goal/amount/date transfer', bad; END IF;

  SELECT t.id INTO bad FROM public.transfers t
  LEFT JOIN public.expenses e ON e.transfer_id = t.id
  WHERE t.destination_type = 'savings_goal' AND (
    (COALESCE(t.fee, 0) > 0 AND (
      e.id IS NULL OR e.amount IS DISTINCT FROM t.fee OR e.user_id IS DISTINCT FROM t.user_id
      OR e.date IS DISTINCT FROM t.date OR e.payment_source IS DISTINCT FROM 'wallet'
      OR e.credit_card_id IS NOT NULL
      OR e.wallet_id IS DISTINCT FROM CASE WHEN t.source_type = 'wallet' THEN t.source_wallet_id ELSE NULL END
    )) OR (COALESCE(t.fee, 0) = 0 AND e.id IS NOT NULL)
  ) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Savings transfer % has a missing or inconsistent fee expense', bad; END IF;

  IF to_regclass('public.recurring_transfers') IS NOT NULL THEN
    EXECUTE 'SELECT r.id FROM public.recurring_transfers r
      LEFT JOIN public.savings_goals g ON g.id = r.destination_savings_goal_id
      WHERE r.destination_type = ''savings_goal''
        AND (g.id IS NULL OR r.user_id IS DISTINCT FROM g.user_id) LIMIT 1' INTO bad;
    IF bad IS NOT NULL THEN RAISE EXCEPTION 'Recurring transfer % has an invalid savings destination or owner', bad; END IF;
  END IF;

  -- Adjustment references are application-level UUIDs, not foreign keys.
  SELECT v.id INTO bad FROM public.balance_verifications v
  LEFT JOIN public.savings_goals g ON g.id = v.savings_goal_id
  LEFT JOIN public.savings_transactions s ON s.id = v.adjustment_reference_id
  WHERE (v.scope_type = 'savings_goal' AND (
      g.id IS NULL OR v.user_id IS DISTINCT FROM g.user_id
      OR (v.adjustment_kind = 'none' AND (v.adjustment_applied OR v.adjustment_reference_id IS NOT NULL))
      OR (v.adjustment_kind IN ('savings_deposit', 'savings_withdrawal') AND (
        NOT v.adjustment_applied OR s.id IS NULL OR s.goal_id IS DISTINCT FROM g.id
        OR s.transfer_id IS NOT NULL
        OR s.type IS DISTINCT FROM CASE v.adjustment_kind WHEN 'savings_deposit' THEN 'deposit' ELSE 'withdrawal' END
      ))
      OR v.adjustment_kind NOT IN ('none', 'savings_deposit', 'savings_withdrawal')
    )) OR (v.scope_type <> 'savings_goal' AND v.adjustment_kind IN ('savings_deposit', 'savings_withdrawal'))
  LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Verification % has an inconsistent savings adjustment', bad; END IF;
END $$;

-- Capture the exact pre-conversion rows needed for reconciliation. Temporary
-- tables are private to this session and disappear on commit or rollback.
CREATE TEMP TABLE migration_transfer_baseline AS
SELECT * FROM public.transfers WHERE destination_type = 'savings_goal';
CREATE TEMP TABLE migration_fee_baseline AS
SELECT e.* FROM public.expenses e
JOIN migration_transfer_baseline t ON t.id = e.transfer_id;
CREATE TEMP TABLE migration_verification_baseline AS
SELECT * FROM public.balance_verifications WHERE scope_type = 'savings_goal';
DO $$
BEGIN
  IF to_regclass('public.recurring_transfers') IS NOT NULL THEN
    EXECUTE 'CREATE TEMP TABLE migration_recurring_transfer_baseline AS
      SELECT * FROM public.recurring_transfers WHERE destination_type = ''savings_goal''';
  END IF;
END $$;

-- Preserve deposit notes independently of the reporting source, including the
-- distinction between NULL and an empty note.
ALTER TABLE public.income ADD COLUMN savings_migration_note TEXT;

-- Keep the existing RPC signature, owner and grants. Its delete/recreate
-- behavior is unchanged except for carrying the note to the same wallet.
CREATE OR REPLACE FUNCTION public.update_transfer(
  p_transfer_id UUID,
  p_amount NUMERIC,
  p_fee NUMERIC,
  p_date DATE,
  p_note TEXT,
  p_source_type TEXT,
  p_source_wallet_id UUID,
  p_destination_type TEXT,
  p_destination_wallet_id UUID,
  p_destination_savings_goal_id UUID,
  p_destination_debt_id UUID,
  p_destination_credit_card_id UUID,
  p_category TEXT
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
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Transfer amount must be greater than zero';
  END IF;

  IF p_fee IS NOT NULL AND p_fee < 0 THEN
    RAISE EXCEPTION 'Transfer fee cannot be negative';
  END IF;

  SELECT * INTO old_transfer
  FROM public.transfers
  WHERE id = p_transfer_id;

  IF old_transfer.id IS NULL THEN
    RAISE EXCEPTION 'Transfer not found';
  END IF;

  IF old_transfer.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Only the transfer creator can edit it';
  END IF;

  -- Never copy historical wallet data to a different destination. The
  -- migration archive retains the original note if it changes.
  IF old_transfer.destination_type = 'wallet'
    AND p_destination_type = 'wallet'
    AND old_transfer.destination_wallet_id = p_destination_wallet_id THEN
    SELECT i.savings_migration_note INTO old_savings_migration_note
    FROM public.income i
    WHERE i.transfer_id = p_transfer_id
      AND i.wallet_id = old_transfer.destination_wallet_id;
  END IF;

  -- Delete and recreate so every linked transaction and balance trigger is
  -- applied correctly, including changes to destination or transfer type.
  DELETE FROM public.transfers WHERE id = p_transfer_id;

  INSERT INTO public.transfers (
    id, user_id, amount, date, note, fee, category,
    source_type, source_wallet_id,
    destination_type, destination_wallet_id,
    destination_savings_goal_id, destination_debt_id,
    destination_credit_card_id, created_at
  ) VALUES (
    p_transfer_id, old_transfer.user_id, p_amount, p_date, p_note,
    CASE WHEN p_fee IS NOT NULL AND p_fee > 0 THEN p_fee ELSE NULL END,
    CASE WHEN p_destination_type = 'wallet' THEN p_category ELSE NULL END,
    p_source_type, p_source_wallet_id,
    p_destination_type, p_destination_wallet_id,
    p_destination_savings_goal_id, p_destination_debt_id,
    p_destination_credit_card_id, old_transfer.created_at
  );

  IF p_destination_type = 'wallet' THEN
    INSERT INTO public.income (
      user_id, wallet_id, amount, source, frequency, date, transfer_id, savings_migration_note
    ) VALUES (
      auth.uid(), p_destination_wallet_id, p_amount,
      COALESCE(p_note, 'Transfer'), 'One-time', p_date, p_transfer_id, old_savings_migration_note
    );
  ELSIF p_destination_type = 'savings_goal' THEN
    INSERT INTO public.savings_transactions (
      goal_id, amount, type, date, note, transfer_id
    ) VALUES (
      p_destination_savings_goal_id, p_amount, 'deposit', p_date, p_note, p_transfer_id
    );
  ELSIF p_destination_type = 'debt' THEN
    INSERT INTO public.debt_payments (
      debt_id, amount, date, note, transfer_id
    ) VALUES (
      p_destination_debt_id, p_amount, p_date, p_note, p_transfer_id
    );
  ELSIF p_destination_type = 'credit_card' THEN
    INSERT INTO public.credit_card_payments (
      credit_card_id, amount, date, note, transfer_id
    ) VALUES (
      p_destination_credit_card_id, p_amount, p_date, p_note, p_transfer_id
    );
  END IF;

  IF p_fee IS NOT NULL AND p_fee > 0 THEN
    fee_wallet_id := CASE WHEN p_source_type = 'wallet' THEN p_source_wallet_id ELSE NULL END;

    INSERT INTO public.expenses (
      user_id, wallet_id, amount, category, description, date, transfer_id
    ) VALUES (
      auth.uid(), fee_wallet_id, p_fee, 'Other', 'Transfer fee', p_date, p_transfer_id
    );
  END IF;

  RETURN p_transfer_id;
END;
$$;

-- Immutable snapshots/mappings: UUIDs deliberately have no wallet/transaction
-- FKs, so subsequent ordinary edits/deletes cannot erase historical metadata.
CREATE TABLE public.savings_goal_migration_archive (
  goal_id UUID PRIMARY KEY,
  wallet_id UUID NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  target_amount NUMERIC(12,2),
  target_date DATE,
  current_amount NUMERIC(12,2) NOT NULL,
  goal_created_at TIMESTAMPTZ NOT NULL,
  migrated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE public.savings_transaction_migration_archive (
  savings_transaction_id UUID PRIMARY KEY,
  goal_id UUID NOT NULL REFERENCES public.savings_goal_migration_archive(goal_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  wallet_transaction_id UUID NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('deposit', 'withdrawal')),
  amount NUMERIC(12,2) NOT NULL,
  date DATE NOT NULL,
  note TEXT,
  original_transfer_id UUID,
  transaction_created_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE public.savings_goal_migration_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_transaction_migration_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.savings_goal_migration_archive, public.savings_transaction_migration_archive FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.savings_goal_migration_archive, public.savings_transaction_migration_archive TO authenticated;
CREATE POLICY savings_goal_archive_owner_read ON public.savings_goal_migration_archive
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY savings_transaction_archive_owner_read ON public.savings_transaction_migration_archive
  FOR SELECT TO authenticated USING (user_id = auth.uid());

INSERT INTO public.savings_goal_migration_archive
  (goal_id, wallet_id, user_id, name, target_amount, target_date, current_amount, goal_created_at)
SELECT id, gen_random_uuid(), user_id, name, target_amount, target_date, current_amount, created_at
FROM public.savings_goals;

INSERT INTO public.wallets (id, name, created_by, created_at)
SELECT wallet_id, name, user_id, goal_created_at FROM public.savings_goal_migration_archive;
INSERT INTO public.wallet_members (wallet_id, user_id, role, joined_at)
SELECT wallet_id, user_id, 'owner', goal_created_at FROM public.savings_goal_migration_archive;

-- Convert scheduled savings deposits into scheduled wallet transfers while
-- retaining their IDs, schedule, notes, status and ownership.
DO $$
BEGIN
  IF to_regclass('public.recurring_transfers') IS NOT NULL THEN
    ALTER TABLE public.recurring_transfers DROP CONSTRAINT rt_destination_target_required;
    UPDATE public.recurring_transfers r
    SET destination_type = 'wallet', destination_wallet_id = a.wallet_id,
        destination_savings_goal_id = NULL
    FROM public.savings_goal_migration_archive a
    WHERE r.destination_type = 'savings_goal' AND r.destination_savings_goal_id = a.goal_id;
    ALTER TABLE public.recurring_transfers ADD CONSTRAINT rt_destination_target_required CHECK (
      (destination_type = 'wallet' AND destination_wallet_id IS NOT NULL AND destination_savings_goal_id IS NULL AND destination_debt_id IS NULL)
      OR (destination_type = 'debt' AND destination_debt_id IS NOT NULL AND destination_wallet_id IS NULL AND destination_savings_goal_id IS NULL)
    );
  END IF;
END $$;

INSERT INTO public.savings_transaction_migration_archive
  (savings_transaction_id, goal_id, user_id, wallet_transaction_id, type, amount, date, note, original_transfer_id, transaction_created_at)
SELECT s.id, s.goal_id, g.user_id, gen_random_uuid(), s.type, s.amount, s.date, s.note, s.transfer_id, s.created_at
FROM public.savings_transactions s JOIN public.savings_goals g ON g.id = s.goal_id;

-- Clear only the legacy FK, not the row: otherwise update_transfer and
-- delete_transfer cascade to it, and its delete trigger deletes the transfer.
UPDATE public.savings_transactions SET transfer_id = NULL WHERE transfer_id IS NOT NULL;

-- Set all mutually exclusive destination fields in one statement. The existing
-- destination_target_required CHECK remains in force throughout.
UPDATE public.transfers t
SET destination_type = 'wallet', destination_wallet_id = a.wallet_id,
    destination_savings_goal_id = NULL
FROM public.savings_goal_migration_archive a
WHERE t.destination_type = 'savings_goal' AND t.destination_savings_goal_id = a.goal_id;

INSERT INTO public.income
  (id, user_id, wallet_id, amount, source, frequency, date, created_at, transfer_id, savings_migration_note)
SELECT s.wallet_transaction_id, s.user_id, g.wallet_id, s.amount,
       CASE WHEN s.original_transfer_id IS NOT NULL THEN COALESCE(s.note, 'Transfer') ELSE 'Savings deposit' END,
       'One-time', s.date, s.transaction_created_at, s.original_transfer_id, s.note
FROM public.savings_transaction_migration_archive s
JOIN public.savings_goal_migration_archive g ON g.goal_id = s.goal_id
WHERE s.type = 'deposit';

INSERT INTO public.expenses
  (id, user_id, wallet_id, amount, category, description, payment_source, credit_card_id, date, created_at)
SELECT s.wallet_transaction_id, s.user_id, g.wallet_id, s.amount, 'Savings withdrawal',
       s.note, 'wallet', NULL, s.date, s.transaction_created_at
FROM public.savings_transaction_migration_archive s
JOIN public.savings_goal_migration_archive g ON g.goal_id = s.goal_id
WHERE s.type = 'withdrawal';

UPDATE public.balance_verifications v
SET scope_type = 'wallet', wallet_id = g.wallet_id, savings_goal_id = NULL,
    adjustment_kind = CASE v.adjustment_kind WHEN 'savings_deposit' THEN 'income'
      WHEN 'savings_withdrawal' THEN 'expense' ELSE v.adjustment_kind END,
    adjustment_reference_id = CASE WHEN v.adjustment_kind = 'none' THEN NULL ELSE (
      SELECT s.wallet_transaction_id FROM public.savings_transaction_migration_archive s
      WHERE s.savings_transaction_id = v.adjustment_reference_id AND s.goal_id = g.goal_id
    ) END
FROM public.savings_goal_migration_archive g
WHERE v.scope_type = 'savings_goal' AND v.savings_goal_id = g.goal_id;

-- Confirm every verification was converted, and the wallet balances match the
-- snapshots without an opening-balance entry (which would double count).
DO $$
DECLARE bad UUID;
BEGIN
  SELECT a.goal_id INTO bad FROM public.savings_goal_migration_archive a
  LEFT JOIN public.wallets w ON w.id = a.wallet_id
  LEFT JOIN public.wallet_members m ON m.wallet_id = a.wallet_id AND m.user_id = a.user_id
  WHERE w.id IS NULL OR w.name IS DISTINCT FROM a.name
    OR w.created_by IS DISTINCT FROM a.user_id OR w.created_at IS DISTINCT FROM a.goal_created_at
    OR m.role IS DISTINCT FROM 'owner' OR m.joined_at IS DISTINCT FROM a.goal_created_at
    OR (SELECT count(*) FROM public.wallet_members x WHERE x.wallet_id = a.wallet_id) <> 1
  LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Wallet or ownership mismatch for savings goal %', bad; END IF;

  SELECT a.savings_transaction_id INTO bad FROM public.savings_transaction_migration_archive a
  JOIN public.savings_goal_migration_archive g ON g.goal_id = a.goal_id
  LEFT JOIN public.income i ON a.type = 'deposit' AND i.id = a.wallet_transaction_id
  LEFT JOIN public.expenses e ON a.type = 'withdrawal' AND e.id = a.wallet_transaction_id
  WHERE (a.type = 'deposit' AND (i.id IS NULL OR i.wallet_id IS DISTINCT FROM g.wallet_id
      OR i.user_id IS DISTINCT FROM a.user_id OR i.amount IS DISTINCT FROM a.amount
      OR i.date IS DISTINCT FROM a.date OR i.created_at IS DISTINCT FROM a.transaction_created_at
      OR i.savings_migration_note IS DISTINCT FROM a.note OR i.transfer_id IS DISTINCT FROM a.original_transfer_id))
    OR (a.type = 'withdrawal' AND (e.id IS NULL OR e.wallet_id IS DISTINCT FROM g.wallet_id
      OR e.user_id IS DISTINCT FROM a.user_id OR e.amount IS DISTINCT FROM a.amount
      OR e.date IS DISTINCT FROM a.date OR e.created_at IS DISTINCT FROM a.transaction_created_at
      OR e.description IS DISTINCT FROM a.note OR e.payment_source IS DISTINCT FROM 'wallet'
      OR e.credit_card_id IS NOT NULL OR e.transfer_id IS NOT NULL))
  LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Converted transaction does not match savings transaction %', bad; END IF;

  SELECT b.id INTO bad FROM migration_transfer_baseline b
  JOIN public.savings_goal_migration_archive g ON g.goal_id = b.destination_savings_goal_id
  LEFT JOIN public.transfers t ON t.id = b.id
  WHERE t.id IS NULL OR t.destination_type IS DISTINCT FROM 'wallet'
    OR t.destination_wallet_id IS DISTINCT FROM g.wallet_id OR t.destination_savings_goal_id IS NOT NULL
    OR (to_jsonb(t) - ARRAY['destination_type', 'destination_wallet_id', 'destination_savings_goal_id'])
       IS DISTINCT FROM (to_jsonb(b) - ARRAY['destination_type', 'destination_wallet_id', 'destination_savings_goal_id'])
  LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Transfer % changed beyond its destination', bad; END IF;

  SELECT b.id INTO bad FROM migration_fee_baseline b
  LEFT JOIN public.expenses e ON e.id = b.id
  WHERE e.id IS NULL OR to_jsonb(e) IS DISTINCT FROM to_jsonb(b)
  LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Transfer fee expense % changed during conversion', bad; END IF;

  IF to_regclass('pg_temp.migration_recurring_transfer_baseline') IS NOT NULL THEN
    EXECUTE 'SELECT b.id FROM migration_recurring_transfer_baseline b
      JOIN public.savings_goal_migration_archive g ON g.goal_id = b.destination_savings_goal_id
      LEFT JOIN public.recurring_transfers r ON r.id = b.id
      WHERE r.id IS NULL OR r.destination_type IS DISTINCT FROM ''wallet''
        OR r.destination_wallet_id IS DISTINCT FROM g.wallet_id OR r.destination_savings_goal_id IS NOT NULL
        OR (to_jsonb(r) - ARRAY[''destination_type'', ''destination_wallet_id'', ''destination_savings_goal_id''])
           IS DISTINCT FROM (to_jsonb(b) - ARRAY[''destination_type'', ''destination_wallet_id'', ''destination_savings_goal_id''])
      LIMIT 1' INTO bad;
    IF bad IS NOT NULL THEN RAISE EXCEPTION 'Recurring transfer % changed beyond its destination', bad; END IF;
  END IF;

  SELECT b.id INTO bad FROM migration_verification_baseline b
  JOIN public.savings_goal_migration_archive g ON g.goal_id = b.savings_goal_id
  LEFT JOIN public.savings_transaction_migration_archive a ON a.savings_transaction_id = b.adjustment_reference_id
  LEFT JOIN public.balance_verifications v ON v.id = b.id
  WHERE v.id IS NULL OR v.scope_type IS DISTINCT FROM 'wallet'
    OR v.wallet_id IS DISTINCT FROM g.wallet_id OR v.savings_goal_id IS NOT NULL
    OR v.adjustment_kind IS DISTINCT FROM CASE b.adjustment_kind
      WHEN 'savings_deposit' THEN 'income' WHEN 'savings_withdrawal' THEN 'expense' ELSE b.adjustment_kind END
    OR v.adjustment_reference_id IS DISTINCT FROM a.wallet_transaction_id
    OR (to_jsonb(v) - ARRAY['scope_type', 'wallet_id', 'savings_goal_id', 'adjustment_kind', 'adjustment_reference_id'])
       IS DISTINCT FROM (to_jsonb(b) - ARRAY['scope_type', 'wallet_id', 'savings_goal_id', 'adjustment_kind', 'adjustment_reference_id'])
  LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Verification % did not convert correctly', bad; END IF;

  SELECT id INTO bad FROM public.balance_verifications WHERE scope_type = 'savings_goal' LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Verification % was not converted', bad; END IF;
  SELECT g.goal_id INTO bad FROM public.savings_goal_migration_archive g
  WHERE g.current_amount IS DISTINCT FROM (
    COALESCE((SELECT sum(i.amount) FROM public.income i WHERE i.wallet_id = g.wallet_id), 0)
    - COALESCE((SELECT sum(e.amount) FROM public.expenses e WHERE e.wallet_id = g.wallet_id AND e.payment_source <> 'credit_card'), 0)
    - COALESCE((SELECT sum(t.amount) FROM public.transfers t WHERE t.source_type = 'wallet' AND t.source_wallet_id = g.wallet_id), 0)
  ) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'Converted wallet balance does not match savings goal %', bad; END IF;
END $$;

-- Database-level guards also cover old SECURITY DEFINER RPCs and stale clients.
-- They intentionally prevent deleting a legacy goal (including an auth.users
-- cascade) until an administrator explicitly plans archival/account deletion.
CREATE FUNCTION public.reject_legacy_savings_write() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Legacy savings are read-only after conversion to wallets';
END $$;
REVOKE ALL ON FUNCTION public.reject_legacy_savings_write() FROM PUBLIC;
CREATE TRIGGER savings_goals_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.savings_goals
  FOR EACH ROW EXECUTE FUNCTION public.reject_legacy_savings_write();
CREATE TRIGGER savings_transactions_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.savings_transactions
  FOR EACH ROW EXECUTE FUNCTION public.reject_legacy_savings_write();
CREATE TRIGGER savings_goals_no_truncate BEFORE TRUNCATE ON public.savings_goals
  FOR EACH STATEMENT EXECUTE FUNCTION public.reject_legacy_savings_write();
CREATE TRIGGER savings_transactions_no_truncate BEFORE TRUNCATE ON public.savings_transactions
  FOR EACH STATEMENT EXECUTE FUNCTION public.reject_legacy_savings_write();
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.savings_goals, public.savings_transactions FROM PUBLIC, anon, authenticated;
ALTER TABLE public.transfers ADD CONSTRAINT transfers_no_legacy_savings_destination
  CHECK (destination_type <> 'savings_goal' AND destination_savings_goal_id IS NULL);
ALTER TABLE public.balance_verifications ADD CONSTRAINT verifications_no_legacy_savings
  CHECK (scope_type <> 'savings_goal' AND savings_goal_id IS NULL
         AND adjustment_kind NOT IN ('savings_deposit', 'savings_withdrawal'));

COMMIT;