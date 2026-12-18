-- Full database reset for Budget Tracker
-- Run in Supabase SQL Editor, then run schema 2.sql to rebuild.
--
-- Drops tables first (removes RLS policies), then functions, then types.

-- 1. Tables (CASCADE removes policies, triggers, and FK dependencies)
DROP TABLE IF EXISTS grocery_store_items CASCADE;
DROP TABLE IF EXISTS grocery_price_history CASCADE;
DROP TABLE IF EXISTS grocery_saved_items CASCADE;
DROP TABLE IF EXISTS grocery_stores CASCADE;
DROP TABLE IF EXISTS grocery_items CASCADE;
DROP TABLE IF EXISTS grocery_list_invites CASCADE;
DROP TABLE IF EXISTS grocery_list_members CASCADE;
DROP TABLE IF EXISTS grocery_lists CASCADE;
DROP TABLE IF EXISTS balance_verifications CASCADE;
DROP TABLE IF EXISTS budgets CASCADE;
DROP TABLE IF EXISTS savings_transaction_migration_archive CASCADE;
DROP TABLE IF EXISTS savings_goal_migration_archive CASCADE;
DROP TABLE IF EXISTS recurring_transfers CASCADE;
DROP TABLE IF EXISTS transfers CASCADE;
DROP TABLE IF EXISTS savings_transactions CASCADE;
DROP TABLE IF EXISTS savings_goals CASCADE;
DROP TABLE IF EXISTS wallet_invites CASCADE;
DROP TABLE IF EXISTS wallet_members CASCADE;
DROP TABLE IF EXISTS expenses CASCADE;
DROP TABLE IF EXISTS income CASCADE;
DROP TABLE IF EXISTS debt_payments CASCADE;
DROP TABLE IF EXISTS debts CASCADE;
DROP TABLE IF EXISTS credit_card_payments CASCADE;
DROP TABLE IF EXISTS credit_cards CASCADE;
DROP TABLE IF EXISTS wallets CASCADE;

-- 2. Functions (safe now that dependent policies are gone)
DROP FUNCTION IF EXISTS public.get_budget_progress(DATE, DATE) CASCADE;
DROP FUNCTION IF EXISTS public.validate_budget() CASCADE;
DROP FUNCTION IF EXISTS public.get_budget_expense_totals(TEXT, UUID, DATE, DATE) CASCADE;
DROP FUNCTION IF EXISTS public.guard_budget_update() CASCADE;
DROP FUNCTION IF EXISTS public.create_transfer(NUMERIC, DATE, TEXT, TEXT, UUID, TEXT, UUID, UUID) CASCADE;
DROP FUNCTION IF EXISTS public.create_transfer(NUMERIC, DATE, TEXT, TEXT, UUID, TEXT, UUID, UUID, NUMERIC) CASCADE;
DROP FUNCTION IF EXISTS public.create_transfer(NUMERIC, DATE, TEXT, TEXT, UUID, TEXT, UUID, UUID, UUID, NUMERIC) CASCADE;
DROP FUNCTION IF EXISTS public.create_transfer(NUMERIC, DATE, TEXT, TEXT, UUID, TEXT, UUID, UUID, UUID, UUID, NUMERIC) CASCADE;
DROP FUNCTION IF EXISTS public.create_transfer(NUMERIC, DATE, TEXT, TEXT, UUID, TEXT, UUID, UUID, UUID, UUID, NUMERIC, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.get_wallet_peer_emails(UUID[]) CASCADE;
DROP FUNCTION IF EXISTS public.get_wallet_totals(UUID, DATE, DATE) CASCADE;
DROP FUNCTION IF EXISTS public.auth_user_email() CASCADE;
DROP FUNCTION IF EXISTS public.is_wallet_creator(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.is_wallet_member(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.recalc_savings_goal_balance() CASCADE;
DROP FUNCTION IF EXISTS public.reject_legacy_savings_write() CASCADE;
DROP FUNCTION IF EXISTS public.apply_debt_payment() CASCADE;
DROP FUNCTION IF EXISTS public.delete_linked_transfer() CASCADE;
DROP FUNCTION IF EXISTS public.is_grocery_list_owner(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.is_grocery_list_member(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.record_grocery_price_change() CASCADE;
DROP FUNCTION IF EXISTS public.update_transfer(UUID, NUMERIC, NUMERIC, DATE, TEXT, TEXT, UUID, TEXT, UUID, UUID, UUID, UUID, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.delete_transfer(UUID) CASCADE;

-- 3. Types
DROP TYPE IF EXISTS debt_type;
