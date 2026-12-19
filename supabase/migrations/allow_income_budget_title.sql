-- Income budgets may carry an optional title (existing rows keep a null title).
BEGIN;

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
    cardinality(NEW.categories) <> 0
    OR (NEW.include_personal AND cardinality(NEW.wallet_ids) <> 0)
    OR (NOT NEW.include_personal AND cardinality(NEW.wallet_ids) <> 1)
  ) THEN
    RAISE EXCEPTION 'Income budgets require exactly one account and no categories' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
