# Savings migration regression tests

Requires Node.js 20+ and the pinned PGlite version. From the repository root:

```sh
npm install --prefix tests --no-save --no-package-lock @electric-sql/pglite@0.6.3
node --test tests/savings-wallet-migration.test.mjs
```

Alternatively, reuse an existing PGlite installation by setting `PGLITE_MODULE`
to its `dist/index.js` file URL and running the second command. The dependency
is installed only under the ignored test `node_modules`; no live database or
credentials are used.

Each case starts a fresh in-memory PostgreSQL-compatible PGlite instance. The
suite executes the consolidated schema, the later credit-card destination
constraint and transfer-edit migration, and the complete conversion migration.
Only Supabase auth roles, users and `auth.uid()` are simulated; table grants are
set up to approximate Supabase defaults. Real application RLS policies, triggers,
constraints and functions run. A test-only trigger injects one late failure to
exercise transactional rollback.

This is not a production-schema or migration-history verification: the snapshot
is not a deployment log, Supabase's real auth/JWT/service-role behavior is not
reproduced, and PGlite cannot establish production concurrency, locking,
extensions, performance, or client/UI behavior. Rehearse on a disposable restore
with the actual Supabase roles and migration runner before deployment.