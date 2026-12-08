# NioPOS Migration Execution Plan

**Status: NO-GO. This plan authorizes no production write.**
**Only permitted target:** `jlujbzfyobfskfepjkdt`.
**Branch:** `main`.
**Reset, `--include-all`, blind history repair, and data deletion are prohibited.**

## Current state

- 116 timestamped local migrations.
- 72 versions shown as remote in the CLI migration list; 44 absent.
- Latest ledger version: `20261201140000`.
- 40 missing versions precede that watermark; four follow it.
- The target has live data and tenant schema. The CLI history does not prove
  which SQL source created current objects or whether effects are complete.
- This agent did not execute a migration or modify migration history.
- Targeted catalog queries now succeed in the authenticated Supabase
  Dashboard SQL Editor, which identifies the project as `niopos`, PostgreSQL
  17.11. The session is `postgres` with `transaction_read_only=off`; only
  SELECT statements have been used. It is not an enforced read-only role.
  Full source-to-live comparison, least-privilege review, and staging
  validation remain incomplete. No production execution is recommended.

See [MIGRATION_RECONCILIATION.md](./MIGRATION_RECONCILIATION.md) for the
per-migration source review and the latest missing-version inventory.

## Live read-only reconciliation update (2026-12-08)

- Supabase project `jlujbzfyobfskfepjkdt` is `ACTIVE_HEALTHY`, PostgreSQL
  17.11, and its API URL is `https://jlujbzfyobfskfepjkdt.supabase.co`.
- Dashboard inspection confirms the GitHub integration is connected to
  `sijon999/niopos`. `main` is the production branch linked to GitHub `main`;
  it is not a preview branch and must not be deleted. Automatic branching is
  disabled/unavailable on the Free plan. Separately, **Deploy to production**
  is enabled, so merges to `main` can apply migrations. Keep merges paused
  while the migration set is unsafe; changing that setting requires owner
  approval.
- A fresh CLI history comparison found 116 local files, 72 remote versions,
  and 44 local versions absent remotely. The latest remote version remains
  `20261201140000`; 40 missing versions precede it and four follow it. The
  exact absent versions and the existing per-migration risk review are
  recorded in [MIGRATION_RECONCILIATION.md](./MIGRATION_RECONCILIATION.md).
- A fresh pinned `supabase db push --dry-run` returned
  `DbPushMissingRemoteError`: local files exist before the last remote
  migration. The CLI suggests `--include-all`, which would include the
  blocked clothing migration and other unverified historical files; do not
  use it. The dry-run performed no migration writes.
- The production integration log shows an automatic run on `main` on
  2026-12-08. It logged `20260806074402_create_core_schema.sql` as applying,
  although that version is already recorded remotely, then failed while
  executing `20260810042844_rebrand_to_clothing_store.sql` at its category
  insert with `SQLSTATE 42501: A store_id is required for trusted backend
  writes`. The products `ON CONFLICT (sku)` statement was not reached. The
  reason the integration attempted the recorded core version, and whether
  the run used a transaction or left any earlier statement effect, remain
  unverified. Do not replay either migration.
- `20260810042844_rebrand_to_clothing_store.sql` is absent from the remote
  ledger. A later `INSERT INTO products ... ON CONFLICT (sku) DO NOTHING`
  may not infer a unique arbiter from the live store-scoped, partial SKU
  indexes; the observed workflow failed earlier at the category insert and
  did not reach this statement.
  Production contains 28 rows matching the migration's clothing SKUs and one
  StyleBazaar settings row; that is evidence of matching data, not proof that
  this migration ran completely or that those rows are disposable. A
  read-only query found one StyleBazaar settings row and zero
  `FreshMart Grocery` settings rows; this does not establish when or why those
  values were written. Do not replay, edit, or repair the historical migration.
- Auth health returned HTTP 200. A read-only anon REST request to `products`
  returned HTTP 401 with `permission denied for table products`; this confirms
  that unauthenticated CRUD must not be enabled just to make the probe pass.
  In the already-authenticated application session, the Store Owner dashboard
  and `/admin/products` rendered successfully; the product list showed 376
  products. This verifies read access through that application session only,
  not CRUD, API-level RLS policy correctness, or test-account isolation. No
  form was submitted and no production row was changed.
- Dashboard SQL Editor read-only queries now verified the following for
  `public.products`, `public.categories`, `public.customers`, and
  `public.sales`: RLS is enabled and forced; all four have permissive
  `anon_select_*`, `anon_insert_*`, `anon_update_*`, and `anon_delete_*`
  policies with unconditional `true` expressions for roles `anon` and
  `authenticated`. There are also authenticated restrictive RBAC policies.
  The checked privileges show `anon` currently has no table-level SELECT,
  INSERT, UPDATE, or DELETE grants on these four tables, while
  `authenticated` has all four. Thus the current anonymous denial is
  consistent with missing table grants, and **no anon grant should be added**:
  it would make the unconditional anon policies effective. This does not
  verify every public table or prove when the policies were installed; the
  core migration source itself drops/recreates broad anon policies, so the
  integration's attempted core run is an unresolved security risk. No policy
  or grant was changed.
- A fresh live catalog check found `public.branches`,
  `public.branch_inventory`, `public.store_branches`, and
  `public.set_current_transaction_branch(uuid)` absent; `get_my_permissions()`
  exists. Repository source queries `public.branches` and `branch_inventory`,
  but the shared authenticated browser page rendered a stock-adjustment UI
  without a visible error; browser reload captured no Supabase XHR/fetch
  requests, so the deployed runtime/database connection could not be matched
  to this catalog result. Treat application compatibility as unresolved. The
  missing `20261201150000` migration creates branch tables, assigns existing
  transaction rows to default branches, and initializes branch inventory
  from current product stock. That is a business-data migration, not a
  harmless schema-only change; it remains blocked on exact before/after
  validation and staging. Preserve branch functionality, but do not claim the
  branch schema exists in the checked production database.
- Read-only Cloudflare settings show Worker `niopos` connected to
  `sijon999/niopos`, production branch `main`, build `npm run build:vinext`,
  deploy `npx cf deploy --prebuilt`, and the `www.butterfly24.com` custom
  domain. Both Production and Cloudflare's `Previews Base` environment have
  `NEXT_PUBLIC_SUPABASE_URL` set to the confirmed project URL; no key values
  were inspected. The dashboard also reports an error fetching GitHub user/
  organization details, so GitHub integration health still needs owner-side
  correction/verification.
- A current public homepage fetch returned HTTP 200 and fashion-storefront
  copy (“Fashion that fits your style”; shirts, pants, and clothing offers).
  Cloudflare has `www.butterfly24.com` attached to Worker `niopos`; this does
  not establish that the domain is intended for grocery NioPOS. Do not change
  domain, source, or deploy until the owner confirms the domain's intended
  production application.
- All checks performed by this agent were read-only. The GitHub integration
  attempted deployment automatically and failed as described above; no
  manual migration, DDL, DML, repair, reset, deployment, commit, or push was
  performed. The production-write gate remains closed pending reconciliation
  and explicit approval.

## Do not execute now

Do not run:

- `supabase db push` (including a normal push that would apply pending files);
- `supabase db push --include-all`;
- `supabase migration repair`;
- `supabase db reset`;
- direct DDL/DML, a SQL-editor backfill, or write-capable application RPCs.

The standard push is blocked by out-of-order versions. `--include-all` would
make legacy gaps eligible, including migrations that seed/overwrite data,
replace financial/auth functions, change security grants, or fail hard-coded
preconditions. Repairing the ledger without exact effect evidence fabricates
history.

## Reconciliation strategy

For each of 116 versions, record:

1. Local filename, version, checksum, source statements, dependency list, and
   whether it is one of the 12 exact-content duplicate pairs.
2. Remote ledger presence and any deployment/SQL-editor/CI evidence.
3. Full expected live effects: objects, definitions, grants, policies,
   triggers, row effects, and application contract.
4. Classification: **verified equivalent**, **absent**, **partial**,
   **drifted**, **superseded**, or **unsafe/incompatible**.
5. Proposed disposition, validator, reviewer, and evidence link.

Do not set a version to “applied” solely because a table/function exists.
For a version proven wholly equivalent, document the exact source-to-live
comparison and only then consider a version-specific history correction under
separate approval. For partial/drifted versions, preserve the old file and
design an explicit forward fix. For unsafe/superseded versions, do not replay;
preserve their IDs and replace required behavior through new forward
migrations after compatibility review.

## Hard dependency and risk gates

| Gate | Required result before proceeding | Stop condition |
|---|---|---|
| Target identity | Every command explicitly uses `jlujbzfyobfskfepjkdt`; no other project ref in shell/config/CI. | Any ambiguity or ref mismatch. |
| Database access | An enforced least-privilege read-only SQL/catalog role can capture all required definitions. | Only write-capable `postgres` access is available, or role visibility is incomplete. |
| Ledger/effect baseline | Reconcile all 116 local versions, 72 recorded versions and 44 missing versions; capture deployment evidence and complete effect fingerprints. | Any partial migration, unexplained difference, or unsupported “applied” claim. |
| Ownership | Map every row whose ownership is required; leave unknown rows nullable and unchanged. Three previously counted non-owner profile/store discrepancies are cashier memberships verified against all three `store_memberships` rows. | Any guessed owner, missing map, inconsistent same-store relation, or count mismatch. |
| Units | Decide duplicate rows and explicit `pcs` product mappings; create nullable `unit_id` only with an app-compatible transition. | Any label-based or global canonical-ID assumption. |
| Security | Confirm `public.users` privileges/policies, all RLS/grants, Storage access, and definer function ACLs. | Any broad client grant, bypass, unreviewed SECURITY DEFINER path, or exposure. |
| Application | Preserve sign-in, approval, employee invitations, POS, purchasing, sales returns, inventory, receipts, CSV import/export, reports and image URLs. | Any caller/signature/shape change without tests or rollout path. |
| Staging/recovery | Isolated staging with synthetic fixtures, before/after object/data snapshots, replay tests, cross-store denial tests, and tested restore/recovery. | No staging or failed test. |
| Production approval | Present exact SQL/checksums, exact pending versions, expected effects, invariants, observation plan, rollback/recovery steps, and obtain new explicit approval. | Any unreviewed SQL or missing approval. |

## Safe future ordering (conditional, not an execution command)

1. **Baseline reconciliation only.** Resolve the 44 gaps and verify the 72
   recorded versions. Do not execute anything while this is incomplete.
2. **Security and ownership design.** Correctly map profile/store ownership;
   define default-deny policies for unmapped rows; confirm all grants and
   privileges; design a safe treatment for `public.users`.
3. **Additive nullable schema.** Where approved, add tenant/unit keys as
   nullable, restrictive foreign keys for new mapped writes, and necessary
   indexes. No blanket ownership assignment, `NOT NULL` flip, unit merge,
   or default seeding.
4. **Trusted transaction/auth behavior.** Update auth and business RPCs only
   after exact live trigger/function binding and all overload/caller
   dependencies are known. Maintain exactly one Auth provisioning path.
5. **Application compatibility release.** Deploy against staged schema,
   preserving legacy text/display and historical transactions. Import must
   reject ambiguous units instead of silently choosing a fallback.
6. **Security cutover.** Install reviewed tenant policies and minimum grants
   atomically; test anon, pending/rejected user, owner, employee, second
   store, and Super Admin boundaries.
7. **Separate approved legacy mappings.** Only explicit stable-ID maps with
   exact expected counts, before/after checks, and transaction rollback.
   Unmapped data remains retained and inaccessible.
8. **Optional branch rollout.** Only after branch business behavior is
   approved; the branch migration updates existing transactions and
   initializes inventory. Validate opening quantities and ledger sums before
   considering execution.
9. **Production gate.** Use a pinned dry-run only after reconciliation makes
   its pending set exactly the reviewed set. If the CLI proposes any
   historical migration or extra version, stop. Apply only after a separate
   approval and monitor exact postconditions.

No current `db push` or `migration repair` command is safe to provide. Once
all gates pass, construct the exact command from the approved version set and
review it before execution; do not use `--include-all` to make the CLI proceed.

## Data-preservation invariants

- No DROP/DELETE/TRUNCATE, reset, merge, or blanket UPDATE.
- Existing unmapped units/products and other tenantless rows remain unchanged.
- No non-null tenant constraint while any applicable row lacks an approved
  mapping.
- No historical financial recalculation or profit backfill without a separate
  accounting decision and before/after reconciliation.
- No branch inventory initialization without exact per-store/product
  quantities and reconciliation.
- No change to public/private image behavior without application URL and
  storage compatibility validation.

**Final status: NO-GO.** No database migration or write is approved by this
document.
