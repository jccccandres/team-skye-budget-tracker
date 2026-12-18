-- BEGIN SIMPLE BUDGETS
-- Each definition repeats monthly and belongs only to its creator.
CREATE TABLE public.budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('income_target', 'spending_limit')),
  title TEXT,
  wallet_ids UUID[] NOT NULL,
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
  IF NEW.wallet_ids IS NULL OR cardinality(NEW.wallet_ids) = 0
    OR array_ndims(NEW.wallet_ids) <> 1 THEN
    RAISE EXCEPTION 'Select at least one wallet in a one-dimensional array' USING ERRCODE = '23514';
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
    NEW.title IS NULL OR NEW.title !~ '[^[:space:]]' OR cardinality(NEW.categories) = 0
  ) THEN
    RAISE EXCEPTION 'Spending budgets require a title and at least one category' USING ERRCODE = '23514';
  END IF;
  IF NEW.kind = 'income_target' AND (
    NEW.title IS NOT NULL OR cardinality(NEW.categories) <> 0 OR cardinality(NEW.wallet_ids) <> 1
  ) THEN
    RAISE EXCEPTION 'Income budgets require one wallet and no title or categories' USING ERRCODE = '23514';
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
          WHERE e.wallet_id = ANY(b.wallet_ids) AND e.category = ANY(b.categories)
            AND e.date >= p_start AND e.date < p_end
        )
        ELSE (
          SELECT COALESCE(sum(i.amount), 0::numeric)
          FROM public.income AS i
          WHERE i.wallet_id = ANY(b.wallet_ids)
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
