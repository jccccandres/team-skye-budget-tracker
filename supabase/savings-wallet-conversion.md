# Savings-to-wallet conversion

This document covers the one-time forward migration in
`migrations/convert_savings_goals_to_wallets.sql`. It is not a frontend release.
Run only after the current wallet, transfer, fee, credit-card, verification,
and transfer-edit migrations. If the optional recurring-transfers table is
present, savings destinations are converted to wallet destinations too. Check the
actual deployed schema, constraints, RPC definitions, grants, and migration
history first: the repository's consolidated schema is not a deployment log.
In particular, its credit-card destination check differs from the later
credit-card migration; do not assume the snapshot describes production.
The expected `update_transfer` is the 13-argument SECURITY DEFINER RPC from
`add_edit_delete_transfers.sql`, including the final `p_category TEXT` and
UUID return. The migration checks its signature, argument names and security
mode before replacing it; compare the deployed body and privileges to that
implementation too. `CREATE OR REPLACE` retains the existing owner and grants;
the migration does not add or revoke RPC privileges.

## Deployment and recovery

1. Rehearse on a disposable restore with real schema, roles, representative
   data, and the same migration runner. Back up the entire database and test
   restoring it. Inventory goal balances, deposits, withdrawals, transfer
   sources and fees, and verification references before the maintenance window.
2. Freeze writes, including background jobs and stale clients. Deploy the
   wallet-only client in coordination and force old PWAs to refresh. The SQL
   also locks affected tables until commit, and rejects legacy writes after
   conversion, but does not update the application.
3. Execute the complete file in one session as a superuser or BYPASSRLS role.
   It contains its own transaction and must not be split across sessions or
   wrapped in a runner that commits individual statements. On an error roll back
   the session; investigate and correct data before a complete retry. Do not
   disable the legacy triggers or delete legacy savings rows to work around an
   error. This migration is deliberately not repeatable after success.
4. Compare the inventory with converted wallets, reports, source balances,
   fees, and verification records; test sharing and transfer edit/delete using
   the actual authenticated client. Verify same-wallet edits retain NULL,
   empty and nonempty deposit notes, category, fees and authorization, while a
   changed destination never receives the old note. Check original archive
   access as owner and non-owner. Resume writes only after acceptance.

Before commit an error rolls back all migration changes. After commit there is
no automatic down migration: restore the verified full database backup or
design and rehearse a separate reversal that accounts for subsequent wallet
activity. A restore also loses unrelated changes made since the backup; plan
the recovery window accordingly. Keep the backup under the normal security and
retention policy.

## Conversion and limitations

Each goal gets a new ordinary wallet, initially with only its owner as a member.
Each deposit becomes income; each withdrawal becomes a wallet-paid expense in
the `Savings withdrawal` category. These rows count as income and expenses in
wallet reports, including transfer-linked deposits; no opening-balance row is
added. Dates, amounts, creation timestamps and notes are copied. Since income
has no general note field, deposit notes are stored in the new nullable
`income.savings_migration_note` column independently of its source. The current
frontend displays nonempty notes in wallet income, income reports, and wallet
transaction history, including incoming transfers; empty and NULL notes are
preserved but not displayed. Withdrawal notes become expense descriptions.

Transfers retain their IDs, source, other fields and original fee expense;
their destinations are changed atomically to the new wallets and their linked
deposit is replaced by linked income. As before, editing recreates its
destination and fee rows. The replacement `update_transfer` copies the linked
income's savings deposit note, including NULL or an empty string, only when
the old and new destinations are the same wallet. Transfer note and category
remain independently editable. If the destination changes, the old note is not
copied to the new destination or automatically restored if the transfer later
returns to the original wallet. The original deposit note remains in the
owner-only transaction archive (and read-only legacy row), not in the new
destination; this avoids exposing it to other wallet members. The archive is an
original snapshot, not an archive of later direct changes to the income note.
Deleting a transfer likewise leaves its original note in the archive. The
migration maps verification scope, adjustment kind and reference to the
corresponding wallet transaction. Subsequent ordinary edits or deletes can make
an adjustment reference historical, as they could before.

The two archive tables retain goal metadata, including original target/date,
and a complete transaction snapshot with old-to-new IDs and original transfer
IDs. They are owner-readable under RLS, not writable by application roles, and
privileged administrators can access or modify them. The archives cascade on
account deletion; set retention and privileged-access policy separately.
Original goal and transaction rows remain readable but read-only, with their
transfer links detached only after archiving. This avoids their delete trigger
cascading into live transfers. Their balances and links are historical, not
live wallet state, so old savings screens must not be used as current views.
The guards also block account deletion that would cascade to legacy goals;
plan and test an explicit privileged account-deletion/retirement procedure
before enabling such deletion. Do not bypass these guards casually.

The migration refuses mismatched goal balances, transfer links or fee rows,
conflicting destination rows, and missing or inconsistent verification
adjustments. It also refuses unlinked deposits matching a transfer's goal,
amount and date, and multiple transfers with that same key. The old backfill
used only those fields and cannot reliably distinguish a transfer deposit from
a separate manual deposit; even an existing link can have been assigned
incorrectly. A transfer with no linked deposit is rejected, not synthesized.
Investigate the original records and reconcile ambiguity deliberately before
retrying; never blindly attach, remove or merge deposits. These checks cannot
prove provenance where historical records happen to have identical values, so
review questionable existing links and differences between transfer and
deposit notes. Valid data may require manual investigation before proceeding.

Archive mappings retain the originally assigned wallet transaction IDs even
after a user edits or deletes those transactions. They are audit snapshots, not
live foreign keys. Archive permissions and wallet sharing are intentionally
different: inviting a wallet member does not grant access to the owner's
archived goal metadata.