-- Add atomic edit/delete support for transfers.
-- Run this migration in the Supabase SQL Editor.

CREATE OR REPLACE FUNCTION public.delete_transfer(p_transfer_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  transfer_owner UUID;
BEGIN
  SELECT user_id INTO transfer_owner
  FROM public.transfers
  WHERE id = p_transfer_id;

  IF transfer_owner IS NULL THEN
    RAISE EXCEPTION 'Transfer not found';
  END IF;

  IF transfer_owner <> auth.uid() THEN
    RAISE EXCEPTION 'Only the transfer creator can delete it';
  END IF;

  DELETE FROM public.transfers WHERE id = p_transfer_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_transfer(UUID) TO authenticated;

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
      user_id, wallet_id, amount, source, frequency, date, transfer_id
    ) VALUES (
      auth.uid(), p_destination_wallet_id, p_amount,
      COALESCE(p_note, 'Transfer'), 'One-time', p_date, p_transfer_id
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

GRANT EXECUTE ON FUNCTION public.update_transfer(
  UUID, NUMERIC, NUMERIC, DATE, TEXT, TEXT, UUID,
  TEXT, UUID, UUID, UUID, UUID, TEXT
) TO authenticated;
