import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// PGLITE_MODULE permits reuse of an existing installation without a project dependency.
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite')
const sql = async (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')
const schema = await sql('supabase/schema 2.sql')
const cardMigration = await sql('supabase/migrations/add_credit_card_payments.sql')
const editMigration = await sql('supabase/migrations/add_edit_delete_transfers.sql')
const migration = await sql('supabase/migrations/convert_savings_goals_to_wallets.sql')

const U1 = '00000000-0000-0000-0000-000000000001'
const U2 = '00000000-0000-0000-0000-000000000002'
const G1 = '10000000-0000-0000-0000-000000000001'
const G2 = '10000000-0000-0000-0000-000000000002'
const W = '20000000-0000-0000-0000-000000000001'
const T = '30000000-0000-0000-0000-000000000001'
const D = '40000000-0000-0000-0000-000000000001'
const WITHDRAWAL = '40000000-0000-0000-0000-000000000002'
const LINKED = '40000000-0000-0000-0000-000000000003'

async function setup() {
  const db = new PGlite()
  try {
    // Supabase supplies these identities and roles; all application tables,
    // RLS policies, functions and triggers come from the real repository SQL.
    await db.exec(`
      CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
      CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
        AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA public, auth TO authenticated, anon, service_role;
      GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon, service_role;
    `)
    await db.exec(schema)
    // The canonical schema is now wallet-only. Recreate only the legacy
    // savings columns/tables that existed before the forward migration.
    await db.exec(`
      ALTER TABLE income DROP COLUMN savings_migration_note;
      CREATE TABLE savings_goals (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        name text NOT NULL, target_amount numeric(12,2), target_date date,
        current_amount numeric(12,2) NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE savings_transactions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), goal_id uuid NOT NULL REFERENCES savings_goals(id) ON DELETE CASCADE,
        amount numeric(12,2) NOT NULL CHECK(amount > 0), type text NOT NULL CHECK(type IN ('deposit','withdrawal')),
        date date NOT NULL, note text, created_at timestamptz NOT NULL DEFAULT now()
      );
      ALTER TABLE savings_transactions ADD COLUMN transfer_id uuid UNIQUE REFERENCES transfers(id) ON DELETE CASCADE;
      ALTER TABLE transfers ADD COLUMN destination_savings_goal_id uuid REFERENCES savings_goals(id) ON DELETE CASCADE;
      ALTER TABLE transfers DROP CONSTRAINT transfers_destination_type_check;
      ALTER TABLE transfers ADD CONSTRAINT transfers_destination_type_check
        CHECK(destination_type IN ('wallet','savings_goal','debt','credit_card'));
      ALTER TABLE transfers DROP CONSTRAINT destination_target_required;
      ALTER TABLE transfers ADD CONSTRAINT destination_target_required CHECK (
        (destination_type='wallet' AND destination_wallet_id IS NOT NULL AND destination_savings_goal_id IS NULL AND destination_debt_id IS NULL AND destination_credit_card_id IS NULL)
        OR (destination_type='savings_goal' AND destination_savings_goal_id IS NOT NULL AND destination_wallet_id IS NULL AND destination_debt_id IS NULL AND destination_credit_card_id IS NULL)
        OR (destination_type='debt' AND destination_debt_id IS NOT NULL AND destination_wallet_id IS NULL AND destination_savings_goal_id IS NULL AND destination_credit_card_id IS NULL)
        OR (destination_type='credit_card' AND destination_credit_card_id IS NOT NULL AND destination_wallet_id IS NULL AND destination_debt_id IS NULL AND destination_credit_card_id IS NULL)
      );
      ALTER TABLE balance_verifications ADD COLUMN savings_goal_id uuid REFERENCES savings_goals(id) ON DELETE CASCADE;
      ALTER TABLE balance_verifications DROP CONSTRAINT balance_verifications_scope_type_check;
      ALTER TABLE balance_verifications ADD CONSTRAINT balance_verifications_scope_type_check
        CHECK(scope_type IN ('personal','wallet','savings_goal'));
      ALTER TABLE balance_verifications DROP CONSTRAINT balance_verification_scope_target_check;
      ALTER TABLE balance_verifications DROP CONSTRAINT balance_verifications_adjustment_kind_check;
      ALTER TABLE balance_verifications ADD CONSTRAINT balance_verifications_adjustment_kind_check
        CHECK(adjustment_kind IN ('none','income','expense','savings_deposit','savings_withdrawal'));
      ALTER TABLE balance_verifications ADD CONSTRAINT balance_verification_scope_target_check CHECK (
        (scope_type='personal' AND wallet_id IS NULL AND savings_goal_id IS NULL)
        OR (scope_type='wallet' AND wallet_id IS NOT NULL AND savings_goal_id IS NULL)
        OR (scope_type='savings_goal' AND wallet_id IS NULL AND savings_goal_id IS NOT NULL)
      );
      CREATE OR REPLACE FUNCTION recalc_savings_goal_balance() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE affected uuid;
      BEGIN
        affected := COALESCE(NEW.goal_id, OLD.goal_id);
        UPDATE savings_goals SET current_amount = COALESCE((SELECT sum(CASE WHEN type='deposit' THEN amount ELSE -amount END) FROM savings_transactions WHERE goal_id=affected),0) WHERE id=affected;
        RETURN NULL;
      END $$;
      CREATE TRIGGER savings_transactions_after_change AFTER INSERT OR UPDATE OR DELETE ON savings_transactions
        FOR EACH ROW EXECUTE FUNCTION recalc_savings_goal_balance();
      CREATE OR REPLACE FUNCTION delete_linked_transfer() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF OLD.transfer_id IS NOT NULL THEN DELETE FROM transfers WHERE id=OLD.transfer_id; END IF; RETURN OLD; END $$;
      CREATE TRIGGER savings_transactions_delete_linked_transfer AFTER DELETE ON savings_transactions
        FOR EACH ROW EXECUTE FUNCTION delete_linked_transfer();
    `)
    // The consolidated snapshot has a known typo in the credit-card target
    // check. Apply the later migration's actual replacement, not a mock.
    const start = cardMigration.indexOf('ALTER TABLE transfers DROP CONSTRAINT IF EXISTS destination_target_required;')
    const end = cardMigration.indexOf('DROP POLICY IF EXISTS', start)
    assert.ok(start >= 0 && end > start)
    await db.exec(cardMigration.slice(start, end))
    await db.exec(editMigration)
    // Emulate Supabase's default table grants; RLS still filters the rows.
    await db.exec('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;')
    await db.exec(`
      INSERT INTO auth.users VALUES ('${U1}', 'one@example.test'), ('${U2}', 'two@example.test');
      INSERT INTO wallets(id,name,created_by) VALUES ('${W}','Source','${U1}');
      INSERT INTO wallet_members(wallet_id,user_id,role) VALUES ('${W}','${U1}','owner');
      INSERT INTO savings_goals(id,user_id,name,target_amount,target_date,created_at) VALUES
        ('${G1}','${U1}','Rainy day',500,'2028-01-01','2020-01-01T00:00:00Z'),
        ('${G2}','${U2}','Empty',NULL,NULL,'2021-01-01T00:00:00Z');
      INSERT INTO savings_transactions(id,goal_id,amount,type,date,note,created_at) VALUES
        ('${D}','${G1}',100,'deposit','2024-01-01','manual deposit','2024-01-01T12:00:00Z'),
        ('${WITHDRAWAL}','${G1}',20,'withdrawal','2024-01-02','withdrawal note','2024-01-02T12:00:00Z');
      INSERT INTO transfers(id,user_id,amount,fee,date,note,source_type,source_wallet_id,destination_type,destination_savings_goal_id,created_at)
        VALUES ('${T}','${U1}',50,3,'2024-01-03','transfer note','wallet','${W}','savings_goal','${G1}','2024-01-03T12:00:00Z');
      INSERT INTO savings_transactions(id,goal_id,amount,type,date,note,transfer_id,created_at)
        VALUES ('${LINKED}','${G1}',50,'deposit','2024-01-03','private deposit note','${T}','2024-01-03T12:05:00Z');
      INSERT INTO expenses(id,user_id,wallet_id,amount,category,description,date,transfer_id)
        VALUES ('50000000-0000-0000-0000-000000000001','${U1}','${W}',3,'Other','Transfer fee','2024-01-03','${T}');
      INSERT INTO balance_verifications(id,user_id,scope_type,savings_goal_id,expected_amount,actual_amount,delta,adjustment_applied,adjustment_kind,adjustment_reference_id) VALUES
        ('60000000-0000-0000-0000-000000000001','${U1}','savings_goal','${G1}',0,100,100,true,'savings_deposit','${D}'),
        ('60000000-0000-0000-0000-000000000002','${U1}','savings_goal','${G1}',100,80,-20,true,'savings_withdrawal','${WITHDRAWAL}'),
        ('60000000-0000-0000-0000-000000000003','${U2}','savings_goal','${G2}',0,0,0,false,'none',NULL);
    `)
    return db
  } catch (error) {
    await db.close()
    throw error
  }
}

async function rows(db, query, params = []) { return (await db.query(query, params)).rows }
async function one(db, query, params = []) {
  const result = await rows(db, query, params)
  assert.equal(result.length, 1, query)
  return result[0]
}
async function asUser(db, user) {
  await db.exec(`RESET ROLE; SET request.jwt.claim.sub = '${user}'; SET ROLE authenticated;`)
}

test('conversion preserves balances, historical rows, notes, transfers, fees and verification mappings', async () => {
  const db = await setup()
  try {
    const beforeTransfer = await one(db, `SELECT to_jsonb(t) AS data FROM transfers t WHERE id = '${T}'`)
    const beforeFee = await one(db, `SELECT to_jsonb(e) AS data FROM expenses e WHERE transfer_id = '${T}'`)
    assert.equal((await one(db, `SELECT current_amount FROM savings_goals WHERE id='${G1}'`)).current_amount, '130.00')
    await db.exec(migration)
    const goals = await rows(db, `SELECT a.*, w.name AS wallet_name, w.created_by, w.created_at AS wallet_created_at,
      (SELECT count(*)::int FROM wallet_members m WHERE m.wallet_id=a.wallet_id) AS member_count,
      (SELECT role FROM wallet_members m WHERE m.wallet_id=a.wallet_id AND m.user_id=a.user_id) AS member_role,
      COALESCE((SELECT sum(amount) FROM income i WHERE i.wallet_id=a.wallet_id),0) -
      COALESCE((SELECT sum(amount) FROM expenses e WHERE e.wallet_id=a.wallet_id AND e.payment_source<>'credit_card'),0) AS balance
      FROM savings_goal_migration_archive a JOIN wallets w ON w.id=a.wallet_id ORDER BY a.goal_id`)
    assert.equal(goals.length, 2)
    for (const [goal, id, owner, name, balance] of [[goals[0], G1, U1, 'Rainy day', '130.00'], [goals[1], G2, U2, 'Empty', '0']]) {
      assert.equal(goal.goal_id, id); assert.equal(goal.user_id, owner); assert.equal(goal.created_by, owner)
      assert.equal(goal.wallet_name, name); assert.equal(goal.member_count, 1); assert.equal(goal.member_role, 'owner')
      assert.equal(Number(goal.balance), Number(balance)); assert.deepEqual(goal.wallet_created_at, goal.goal_created_at)
    }
    assert.equal(goals[0].target_amount, '500.00')
    assert.equal(new Date(goals[0].target_date).toISOString().slice(0, 10), '2028-01-01')
    const mapped = await rows(db, `SELECT a.*, i.wallet_id AS income_wallet, i.amount AS income_amount,
      i.savings_migration_note, i.transfer_id, i.created_at AS income_created,
      e.wallet_id AS expense_wallet, e.amount AS expense_amount, e.description, e.payment_source,
      e.created_at AS expense_created FROM savings_transaction_migration_archive a
      LEFT JOIN income i ON i.id=a.wallet_transaction_id LEFT JOIN expenses e ON e.id=a.wallet_transaction_id
      ORDER BY a.savings_transaction_id`)
    assert.equal(mapped.length, 3)
    assert.equal(mapped[0].savings_migration_note, 'manual deposit'); assert.equal(mapped[0].income_amount, '100.00')
    assert.equal(mapped[0].income_wallet, goals[0].wallet_id); assert.equal(mapped[0].transfer_id, null)
    assert.deepEqual(mapped[0].income_created, mapped[0].transaction_created_at)
    assert.equal(mapped[1].description, 'withdrawal note'); assert.equal(mapped[1].expense_amount, '20.00')
    assert.equal(mapped[1].payment_source, 'wallet'); assert.equal(mapped[1].expense_wallet, goals[0].wallet_id)
    assert.deepEqual(mapped[1].expense_created, mapped[1].transaction_created_at)
    assert.equal(mapped[2].savings_migration_note, 'private deposit note'); assert.equal(mapped[2].transfer_id, T)
    assert.equal(mapped[2].original_transfer_id, T)
    assert.equal((await one(db, `SELECT transfer_id FROM savings_transactions WHERE id='${LINKED}'`)).transfer_id, null)
    const afterTransfer = (await one(db, `SELECT to_jsonb(t) AS data FROM transfers t WHERE id='${T}'`)).data
    assert.equal(afterTransfer.destination_type, 'wallet'); assert.equal(afterTransfer.destination_wallet_id, goals[0].wallet_id)
    assert.equal(afterTransfer.destination_savings_goal_id, null)
    for (const key of ['destination_type', 'destination_wallet_id', 'destination_savings_goal_id']) delete afterTransfer[key]
    for (const key of ['destination_type', 'destination_wallet_id', 'destination_savings_goal_id']) delete beforeTransfer.data[key]
    assert.deepEqual(afterTransfer, beforeTransfer.data)
    assert.deepEqual((await one(db, `SELECT to_jsonb(e) AS data FROM expenses e WHERE transfer_id='${T}'`)).data, beforeFee.data)
    const verifications = await rows(db, 'SELECT * FROM balance_verifications ORDER BY id')
    assert.deepEqual(verifications.map(v => [v.scope_type, v.wallet_id, v.savings_goal_id, v.adjustment_kind, v.adjustment_reference_id]), [
      ['wallet', goals[0].wallet_id, null, 'income', mapped[0].wallet_transaction_id],
      ['wallet', goals[0].wallet_id, null, 'expense', mapped[1].wallet_transaction_id],
      ['wallet', goals[1].wallet_id, null, 'none', null],
    ])
    assert.equal((await one(db, 'SELECT count(*)::int AS n FROM savings_transactions')).n, 3)
    await assert.rejects(db.exec(`UPDATE savings_goals SET name='changed' WHERE id='${G1}'`), /read-only/)
    await assert.rejects(db.exec('TRUNCATE savings_transactions'), /read-only/)
    await assert.rejects(db.exec(`UPDATE transfers SET destination_type='savings_goal', destination_savings_goal_id='${G1}', destination_wallet_id=NULL WHERE id='${T}'`), /check constraint/)
  } finally { await db.close() }
})

test('zero-balance transaction history preserves NULL and empty deposit and withdrawal notes', async () => {
  const db = await setup()
  try {
    await db.exec(`INSERT INTO savings_transactions(id,goal_id,amount,type,date,note) VALUES
      ('70000000-0000-0000-0000-000000000001','${G2}',10,'deposit','2024-02-01',NULL),
      ('70000000-0000-0000-0000-000000000002','${G2}',10,'withdrawal','2024-02-02',''),
      ('70000000-0000-0000-0000-000000000003','${G2}',5,'deposit','2024-02-03',''),
      ('70000000-0000-0000-0000-000000000004','${G2}',5,'withdrawal','2024-02-04',NULL)`)
    await db.exec(migration)
    const converted = await rows(db, `SELECT a.type,a.note,i.savings_migration_note,e.description
      FROM savings_transaction_migration_archive a LEFT JOIN income i ON i.id=a.wallet_transaction_id
      LEFT JOIN expenses e ON e.id=a.wallet_transaction_id WHERE a.goal_id='${G2}' ORDER BY a.savings_transaction_id`)
    assert.deepEqual(converted, [
      { type: 'deposit', note: null, savings_migration_note: null, description: null },
      { type: 'withdrawal', note: '', savings_migration_note: null, description: '' },
      { type: 'deposit', note: '', savings_migration_note: '', description: null },
      { type: 'withdrawal', note: null, savings_migration_note: null, description: null },
    ])
    const balance = await one(db, `SELECT (SELECT sum(amount) FROM income WHERE wallet_id=a.wallet_id) -
      (SELECT sum(amount) FROM expenses WHERE wallet_id=a.wallet_id) AS balance
      FROM savings_goal_migration_archive a WHERE goal_id='${G2}'`)
    assert.equal(Number(balance.balance), 0)
  } finally { await db.close() }
})

test('recurring savings destinations are converted to their wallet without changing rule settings', async () => {
  const db = await setup()
  try {
    await db.exec(`CREATE TABLE recurring_transfers (
      id uuid PRIMARY KEY, user_id uuid NOT NULL, label text NOT NULL, amount numeric NOT NULL,
      day_of_month integer NOT NULL, note text, source_type text NOT NULL, source_wallet_id uuid,
      destination_type text NOT NULL, destination_wallet_id uuid, destination_savings_goal_id uuid,
      destination_debt_id uuid, active boolean NOT NULL, last_applied_month date, created_at timestamptz NOT NULL,
      CONSTRAINT rt_destination_target_required CHECK (
        (destination_type='wallet' AND destination_wallet_id IS NOT NULL AND destination_savings_goal_id IS NULL AND destination_debt_id IS NULL)
        OR (destination_type='savings_goal' AND destination_savings_goal_id IS NOT NULL AND destination_wallet_id IS NULL AND destination_debt_id IS NULL)
        OR (destination_type='debt' AND destination_debt_id IS NOT NULL AND destination_wallet_id IS NULL AND destination_savings_goal_id IS NULL)
      )
    );
    INSERT INTO recurring_transfers VALUES (
      '80000000-0000-0000-0000-000000000001','${U1}','Monthly savings',25,5,'monthly note',
      'personal',NULL,'savings_goal',NULL,'${G1}',NULL,true,NULL,'2024-01-01T00:00:00Z'
    );`)
    const before = await one(db, `SELECT to_jsonb(r) AS data FROM recurring_transfers r WHERE id='80000000-0000-0000-0000-000000000001'`)
    await db.exec(migration)
    const wallet = await one(db, `SELECT wallet_id FROM savings_goal_migration_archive WHERE goal_id='${G1}'`)
    const after = await one(db, `SELECT to_jsonb(r) AS data FROM recurring_transfers r WHERE id='80000000-0000-0000-0000-000000000001'`)
    assert.equal(after.data.destination_type, 'wallet')
    assert.equal(after.data.destination_wallet_id, wallet.wallet_id)
    assert.equal(after.data.destination_savings_goal_id, null)
    for (const key of ['destination_type', 'destination_wallet_id', 'destination_savings_goal_id']) {
      delete before.data[key]
      delete after.data[key]
    }
    assert.deepEqual(after.data, before.data)
    await assert.rejects(db.exec(`UPDATE recurring_transfers SET destination_type='savings_goal', destination_savings_goal_id='${G1}', destination_wallet_id=NULL WHERE id='80000000-0000-0000-0000-000000000001'`), /check constraint/)
  } finally { await db.close() }
})

test('archives are owner-only even after wallet sharing and are not writable by app roles', async () => {
  const db = await setup()
  try {
    await db.exec(migration)
    const { wallet_id: wallet } = await one(db, `SELECT wallet_id FROM savings_goal_migration_archive WHERE goal_id='${G1}'`)
    await db.exec(`INSERT INTO wallet_members(wallet_id,user_id,role) VALUES ('${wallet}','${U2}','member')`)
    await asUser(db, U1)
    assert.equal((await one(db, 'SELECT count(*)::int AS n FROM savings_goal_migration_archive')).n, 1)
    assert.equal((await one(db, 'SELECT count(*)::int AS n FROM savings_transaction_migration_archive')).n, 3)
    await assert.rejects(db.exec(`DELETE FROM savings_goal_migration_archive WHERE goal_id='${G1}'`), /permission denied/)
    await asUser(db, U2)
    assert.equal((await one(db, `SELECT count(*)::int AS n FROM wallets WHERE id='${wallet}'`)).n, 1)
    assert.equal((await one(db, `SELECT count(*)::int AS n FROM savings_goal_migration_archive WHERE goal_id='${G1}'`)).n, 0)
    assert.equal((await one(db, 'SELECT count(*)::int AS n FROM savings_transaction_migration_archive')).n, 0)
    assert.equal((await one(db, 'SELECT count(*)::int AS n FROM savings_goal_migration_archive')).n, 1)
  } finally { await db.close() }
})

test('transfer editing retains null, empty and nonempty deposit notes only for the same wallet', async () => {
  const db = await setup()
  try {
    await db.exec(migration)
    const { wallet_id: wallet } = await one(db, `SELECT wallet_id FROM savings_goal_migration_archive WHERE goal_id='${G1}'`)
    const { wallet_id: other } = await one(db, `SELECT wallet_id FROM savings_goal_migration_archive WHERE goal_id='${G2}'`)
    await db.exec(`INSERT INTO wallet_members(wallet_id,user_id,role) VALUES ('${other}','${U1}','member')`)
    const edit = (destination, note = 'edited transfer') => db.query(`SELECT update_transfer($1, 60, 4, '2024-02-01', $2, 'wallet', $3, 'wallet', $4, NULL, NULL, NULL, 'savings') AS id`, [T, note, W, destination])
    await asUser(db, U2)
    await assert.rejects(edit(wallet), /Only the transfer creator/)
    await asUser(db, U1)
    for (const note of ['private deposit note', '', null]) {
      // Direct change emulates a later edit to the migrated income note.
      await db.query('UPDATE income SET savings_migration_note=$1 WHERE transfer_id=$2', [note, T])
      assert.equal((await edit(wallet)).rows[0].id, T)
      const income = await one(db, 'SELECT * FROM income WHERE transfer_id=$1', [T])
      assert.equal(income.savings_migration_note, note); assert.equal(income.source, 'edited transfer')
      assert.equal(income.amount, '60.00'); assert.equal(income.wallet_id, wallet)
      const transfer = await one(db, 'SELECT * FROM transfers WHERE id=$1', [T])
      assert.equal(transfer.category, 'savings'); assert.equal(transfer.fee, '4.00')
      assert.equal(new Date(transfer.created_at).toISOString(), '2024-01-03T12:00:00.000Z')
      assert.equal((await one(db, 'SELECT amount FROM expenses WHERE transfer_id=$1', [T])).amount, '4.00')
    }
    await db.query('UPDATE income SET savings_migration_note=$1 WHERE transfer_id=$2', ['do not leak', T])
    await edit(other)
    assert.equal((await one(db, 'SELECT savings_migration_note FROM income WHERE transfer_id=$1', [T])).savings_migration_note, null)
    await edit(wallet)
    assert.equal((await one(db, 'SELECT savings_migration_note FROM income WHERE transfer_id=$1', [T])).savings_migration_note, null)
    assert.equal((await one(db, `SELECT note FROM savings_transaction_migration_archive WHERE savings_transaction_id='${LINKED}'`)).note, 'private deposit note')
    assert.equal((await one(db, `SELECT count(*)::int AS n FROM savings_transactions WHERE id='${LINKED}'`)).n, 1)
    await db.query('SELECT delete_transfer($1)', [T])
    assert.equal((await one(db, 'SELECT count(*)::int AS n FROM transfers WHERE id=$1', [T])).n, 0)
    assert.equal((await one(db, `SELECT count(*)::int AS n FROM savings_transactions WHERE id='${LINKED}'`)).n, 1)
    assert.equal((await one(db, `SELECT note FROM savings_transaction_migration_archive WHERE savings_transaction_id='${LINKED}'`)).note, 'private deposit note')
  } finally { await db.close() }
})

const rejectionCases = [
  ['inconsistent balance', `UPDATE savings_goals SET current_amount=131 WHERE id='${G1}'`, /balance inconsistent/],
  ['inconsistent linked deposit', `UPDATE transfers SET amount=51 WHERE id='${T}'`, /inconsistent transfer link/],
  ['missing linked deposit', `UPDATE savings_transactions SET transfer_id=NULL WHERE id='${LINKED}'; UPDATE savings_transactions SET date='2024-01-04' WHERE id='${LINKED}'`, /missing\/invalid deposit/],
  ['ambiguous unlinked deposit', `INSERT INTO savings_transactions(goal_id,amount,type,date) VALUES ('${G1}',50,'deposit','2024-01-03')`, /matches a savings transfer/],
  ['ambiguous duplicate transfers', `INSERT INTO transfers(id,user_id,amount,date,source_type,destination_type,destination_savings_goal_id)
    VALUES ('30000000-0000-0000-0000-000000000002','${U1}',50,'2024-01-03','personal','savings_goal','${G1}');
    INSERT INTO savings_transactions(goal_id,amount,type,date,transfer_id)
    VALUES ('${G1}',50,'deposit','2024-01-03','30000000-0000-0000-0000-000000000002')`, /ambiguous same-goal\/amount\/date/],
  ['inconsistent fee', `UPDATE expenses SET amount=4 WHERE transfer_id='${T}'`, /inconsistent fee expense/],
  ['invalid verification reference', `UPDATE balance_verifications SET adjustment_reference_id='${LINKED}' WHERE adjustment_kind='savings_deposit'`, /inconsistent savings adjustment/],
  // Deliberately fail after archives, wallets, and the column have been created.
  ['late insertion failure', `CREATE FUNCTION test_fail_income() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected late failure'; END $$;
    CREATE TRIGGER test_fail_income BEFORE INSERT ON income FOR EACH ROW EXECUTE FUNCTION test_fail_income()`, /injected late failure/],
]

for (const [name, corrupt, message] of rejectionCases) {
  test(`rejects ${name} and rolls back all migration changes`, async () => {
    const db = await setup()
    try {
      await db.exec(corrupt)
      const snapshot = () => rows(db, `SELECT 'goals' AS name, COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]') AS data FROM savings_goals x
        UNION ALL SELECT 'transactions', COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]') FROM savings_transactions x
        UNION ALL SELECT 'transfers', COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]') FROM transfers x
        UNION ALL SELECT 'wallets', COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]') FROM wallets x
        UNION ALL SELECT 'members', COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.wallet_id,x.user_id),'[]') FROM wallet_members x
        UNION ALL SELECT 'income', COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]') FROM income x
        UNION ALL SELECT 'expenses', COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]') FROM expenses x
        UNION ALL SELECT 'verifications', COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]') FROM balance_verifications x`)
      const before = await snapshot()
      const functionBefore = await one(db, `SELECT pg_get_functiondef('public.update_transfer(uuid,numeric,numeric,date,text,text,uuid,text,uuid,uuid,uuid,uuid,text)'::regprocedure) AS definition`)
      await assert.rejects(db.exec(migration), message)
      await db.exec('ROLLBACK')
      assert.deepEqual(await snapshot(), before)
      assert.deepEqual(await one(db, `SELECT pg_get_functiondef('public.update_transfer(uuid,numeric,numeric,date,text,text,uuid,text,uuid,uuid,uuid,uuid,text)'::regprocedure) AS definition`), functionBefore)
      assert.equal((await one(db, `SELECT to_regclass('public.savings_goal_migration_archive') AS archive`)).archive, null)
      assert.equal((await one(db, `SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema='public' AND table_name='income' AND column_name='savings_migration_note'`)).n, 0)
    } finally { await db.close() }
  })
}