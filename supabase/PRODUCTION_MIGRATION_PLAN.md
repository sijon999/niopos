# NioPOS Production Migration Plan

Status: **DRAFT — NO REMOTE WRITE AUTHORIZED**. The operator identifies
`jlujbzfyobfskfepjkdt` as the original Production target. Never connect to
`mutzbzxwhxxlircxtelj`. The current checks were read-only and explicitly
pinned to the authorized ref.

This is a reviewed implementation sequence, not executable SQL. No migration
has been created or applied as part of this plan. No production data, schema,
policy, grant, trigger, or application code has been changed.

## 1. Write-tool and permission verification

- Read-only `supabase migration list --linked --project-ref jlujbzfyobfskfepjkdt`
  and `supabase db push --dry-run --project-ref jlujbzfyobfskfepjkdt`
  were run. No migration write was attempted.
- Supabase MCP initialization failed in this session. CLI read-only access
  succeeded; that does not verify permission or approval for any remote write.
- Do not probe write access with dummy DDL or data. Any eventual write requires
  reviewed migration content, confirmed environment, and separate approval.

## 2. Current evidence and hard constraints

The current read-only migration ledger comparison on 2026-12-04 found:

- The repository contains 116 migrations. The target ledger contains 71
  matching local versions; 45 local versions are absent. The latest recorded
  remote version is `20261201140000`.
- 41 absent versions are earlier than the latest recorded version. The pinned
  `supabase db push --dry-run --project-ref jlujbzfyobfskfepjkdt` command
  stopped with `DbPushMissingRemoteError`; do not follow its `--include-all`
  suggestion.
- Ledger entries have not been compared against complete remote object/data
  fingerprints or deployment records. No absent version may be marked applied
  based on inference.

- Fresh read-only row counts found 24 profiles, 20 stores, 24 units, 3,583
  products, and 3 memberships. One approved `super_admin` profile has no
  store; 16 units and 28 products have no `store_id`. The 28 unowned products
  use `pcs`; `products.unit_id` does not exist. Unit labels/codes include
  unresolved duplicates. No ownership or unit mapping is authorized.
- One `auth.users` trigger is bound to
  `public.handle_new_user_profile()`. The function is `SECURITY DEFINER`,
  owned by `postgres`, with empty `search_path` and `row_security=off`.
- All 36 tables named by `20261029020000` have `store_id` and tenant triggers,
  but the source policy name is not present; its full effect and later policy
  transitions are not reconciled. The current schema is not proof of a
  specific migration's complete execution.
- The four store-folder product-image policies exist, but anonymous product
  image SELECT remains. `public.users` still has a broad anonymous CRUD policy
  and a `password_hash` column; no app references to that table were found.
- The remote `products.min_stock` default is `5`. The profit function/trigger
  and receipt snapshot columns exist, but exact fingerprints are incomplete;
  36 completed sale items still have NULL profit.
- The out-of-order ledger gaps remain unresolved. `20261101190000` has a
  failed source precondition against the current purchase-order function;
  branch tables are absent; and the ownership migration's hard-coded owner
  does not satisfy its own `store_owner` guard.

Non-negotiable:

- Preserve every existing row. No `DELETE`, `TRUNCATE`, blanket `UPDATE`,
  inferred ownership, duplicate-unit merge, or historical migration replay.
- The 16 unowned units and 28 unowned products remain unmapped; do not assign
  a store or populate `products.unit_id`.
- Because ownership is unresolved for legacy rows generally, add ownership
  columns as nullable and leave existing rows unchanged. Default-deny policies
  must make unmapped legacy rows inaccessible to tenant users until
  separately approved mapping evidence exists.
- Never set tenant ownership `NOT NULL` while legacy rows remain unmapped.
- New stores receive no default units. Public catalog remains disabled by
  default and only an explicit allowlisted projection may be public.
- Preserve the existing Auth trigger binding; never create a duplicate Auth
  trigger or remove it without proving a safe atomic replacement.
- Do not reset the Production database or fabricate migration-ledger entries.

## 3. Ordered implementation sequence

All names below are descriptive work packages, not reserved migration
filenames. Timestamp/version IDs will be assigned only after baseline
reconciliation and approval. Each SQL migration is forward-only, reviewed
against the live catalog, and followed by schema/data-count verification and
the corresponding security tests before the next migration.

### Gate 0 — Baseline reconciliation (read-only; not a migration)

1. Capture and retain the complete read-only evidence set for the confirmed
   project: all relation/column/constraint/index/policy/grant/function/trigger
   definitions, role memberships, Storage state, and row counts.
2. Reconcile all 116 local migration versions against the current CLI ledger,
   deployment records, and exact remote object fingerprints. Classify effects
   as present, absent, partial, or drifted. Do not mark any historical version
   applied or replay any historical file.
3. Record pre-change row counts and protected identifiers for all existing
   public business tables and Storage objects. Collect no credential values.
4. Stop on unknown function dependencies, incomplete permissions/evidence,
   data-count mismatch, or an unexplained schema difference.

**Exit:** reviewed baseline report and before-state evidence. Current status:
not complete; the remote history is unresolved.

### Gate 1 — Isolated staging and test identities (no Production migration)

1. Establish an isolated staging database with a schema-compatible baseline
   and synthetic fixtures. Do not copy Production business data or credentials.
2. Confirm how the empty remote migration ledger and existing schema will be
   represented in staging; do not replay the 32 legacy files as a shortcut.
3. Create controlled test identities for approved Owner, Manager, Cashier,
   Super Admin, pending/rejected users, and a second store. Keep these out of
   Production.

No staging branch/project is currently listed. Do not create one without
confirming availability, cost/approval, and a safe baseline strategy.

**Exit:** staging test harness and repeatable restore/recovery process are
available. Current status: not met.

### Migration 1 — Additive nullable tenant foundation

1. Add `store_id` as nullable, with no default and no backfill, to the
   store-owned operational tables identified from the confirmed live schema,
   including products, units, settings, customer groups, and transactional
   tables. Preserve existing `profiles.store_id` values as-is.
2. Add nullable `products.unit_id`; retain the legacy `products.unit` text.
3. Add the membership/invitation and permission structures needed for
   database-derived per-store roles, subject to the approved RBAC matrix.
   Keep global authorization metadata distinct from store-owned data.
4. Add required `(id, store_id)` unique keys/indexes and supporting indexes
   after checking current duplicates and exact dependencies.
5. Do not insert default units, create a store for a guessed user, update any
   existing business row, set ownership `NOT NULL`, or populate unit mappings.

**Post-check:** catalog diff; exact unchanged row counts; all old ownership
values remain NULL/unchanged; no writes to business rows. Run staging schema
and migration-replay checks.

### Migration 2 — Tenant-safe relationships and write derivation

1. Add same-store composite relationships for every confirmed tenant-owned
   FK. Use `NOT VALID` where necessary to preserve legacy unmapped rows while
   enforcing new/updated mapped relationships. Resolve all dependency edges
   from catalog evidence before authoring.
2. Derive/validate `store_id` server-side from the authenticated user and
   approved membership for new writes. Reject caller-supplied mismatches and
   cross-store parent references. No general Super Admin bypass.
3. Ensure a store owner can own at most one store with a unique owner
   constraint after duplicate preflight. Existing store count is zero, but
   constraint creation must still have an explicit guard.
4. Existing rows with NULL tenant keys remain untouched and fail closed under
   later RLS. Do not validate legacy constraints against an inferred mapping.

**Post-check:** composite FK inventory, validated/not-valid state, orphan
counts, and two-store positive/negative write tests in staging.

### Migration 3 — Signup, approval, store lifecycle, and trusted audit

1. Replace the body of the existing
   `public.handle_new_user_profile()` function in place, preserving exactly
   one `on_auth_user_created` trigger. Do not create a second trigger.
2. Signup creates only a pending profile with the approved pending owner
   lifecycle; Auth metadata cannot grant roles, approval, or store ownership.
   It creates no store and no units.
3. Replace/secure the approval RPC so only a database-verified approved Super
   Admin can approve/reject. Approval and creation of exactly one store occur
   transactionally and are concurrency-safe. Pending/rejected/suspended users
   receive no store access.
4. Add an append-only, database-controlled audit path for approval and
   privileged operations. Remove direct client audit forgery; preserve all
   existing audit rows. Do not treat current `audit_logs` contents as trusted.
5. Do not promote the three legacy `admin` profiles or assign any profile to
   a store without authoritative owner decisions.

**Post-check:** exactly one Auth trigger/function binding; no second
provisioner; lifecycle/approval audit; duplicate approval concurrency test;
pending/rejected denial tests.

### Application compatibility release (between additive foundation and
authorization cutover)

1. Update the application to use verified Auth identity and database-derived
   permissions; remove client profile/localStorage/Zustand authorization
   assumptions.
2. Update all existing direct CRUD/RPC surfaces to use tenant-scoped queries
   and guarded database functions. Cover POS, purchases, inventory, customers,
   settings, customer groups, approvals, units, reports, and storage uploads.
3. Fail closed on missing profile/permission/RPC errors. Do not expose the
   legacy `users.password_hash` table.
4. Keep unmapped legacy rows hidden. Handle unavailable/unmapped records
   without silently assigning or overwriting them.

**Post-check:** application type/build/tests and staging smoke tests pass
against the additive schema before RLS/grant cutover.

### Migration 4 — Default-deny RLS, grants, and business RPC hardening

1. In one reviewed, atomic cutover, remove broad anon/authenticated base-table
   policies and grants, including `TRUNCATE`; apply least-privilege grants and
   per-store Owner/Manager/Cashier policies, default-deny unspecified actions,
   and approved Super Admin-only operations.
2. Make unmapped (`store_id IS NULL`) business rows invisible and
   unmodifiable to tenant roles. Verify `BYPASSRLS` service/admin paths are
   constrained and are not used as application authority.
3. Harden every existing SECURITY DEFINER overload: fixed safe search path,
   qualified names, server-side actor/role/store/subscription checks, same-store
   parent validation, and restricted EXECUTE grants. Revoke anon execution
   except for deliberately narrow public catalog operations.
4. Enforce the approved RBAC matrix and cross-store SELECT/INSERT/UPDATE/DELETE
   denial in database policy/constraints, not just in the UI.

**Post-check:** effective ACL/policy diff, table row counts unchanged, RPC
execute ACLs reviewed, automated anon/authenticated role tests in staging.
Do not perform Production cutover if any test or count differs.

### Migration 5 — Per-store settings/groups, public catalog, and Storage

1. Scope new settings and customer groups to a store; enforce one settings
   row per store and same-store customer/group relationships. Do not attach
   existing rows to stores.
2. Add publication state defaulting to false and a narrow allowlisted public
   catalog view/RPC. Anonymous access to base products/categories remains
   denied.
3. Keep new stores free of default units.
4. Replace public Storage write/update/delete access with authenticated
   store-scoped access. The existing `product-images` bucket is public, so
   make it private as part of the reviewed cutover only after the app has a
   compatible authorized/signed-image path. Preserve object rows; document
   that existing public URLs may stop working.

**Post-check:** public catalog returns no rows by default, published fields
only when enabled; Storage objects/counts unchanged; cross-store object access
denied.

### Migration 6 — Audited Super Admin unit operations

1. Add narrowly scoped server-side Super Admin functions for cross-store unit
   management, gated by verified role/approval and writing append-only audit
   events. No direct table-level cross-store Super Admin grant.
2. Do not expose/manage existing unmapped units through these operations until
   authoritative ownership is supplied.

**Post-check:** Owner restricted to own mapped units; Manager/Cashier denied
unless explicitly approved; Super Admin cross-store operations succeed only
through the guarded audited path; unauthorized RPC calls fail.

### Deferred migration — Explicitly approved legacy row maps

No backfill migration is included in the initial rollout. Only after
authoritative row-by-row ownership and unit mapping is provided may a separate
reviewed migration update exact listed row IDs with expected affected counts
and before/after guards. No blanket update, `unit='pcs'` inference, duplicate
merge, or `NOT NULL` enforcement is allowed. Unmapped records remain preserved
and inaccessible.

## 4. Required test gate after every migration

After each staging migration and before the next:

- Compare schema fingerprints, policies, grants, functions, triggers and
  constraints against the reviewed migration.
- Compare row counts for all business tables and Storage objects to the
  captured baseline; investigate any difference before proceeding.
- Run role tests: Owner, Manager, Cashier, pending/rejected, second-store
  member, Super Admin, and anon.
- Test cross-store SELECT/INSERT/UPDATE/DELETE denial, unauthorized RPC denial,
  settings/customer-group scoping, published catalog restrictions, storage
  access, audit integrity, and duplicate provisioning.
- Verify no SQL statement deletes/truncates rows or performs ownership/unit
  backfills.

For Production, capture fresh read-only verification and run an approved
smoke-test plan after each approved migration. Do not create test users or
synthetic business rows in Production merely to test authorization; use
staging identities and evidence unless a separate, explicit production test
data plan is approved.

## 5. Approval and stop conditions

This plan requires operator approval before local candidate migrations are
created for application. That approval is **not** approval for an immediate
Production write. Before each Production apply, present the exact reviewed
migration SQL, expected schema/grant/policy changes, row-count invariants,
staging test results, and rollback/recovery plan and obtain approval with tool
approvals enabled.

Stop if:

- The remote baseline is still ambiguous or a local historical migration
  appears partially applied.
- A migration would modify/delete existing business rows, guess ownership,
  merge units, or require unresolved data to be non-null.
- Staging is unavailable or any required role/security/data-preservation test
  fails.
- `apply_migration` rejects access, returns an unexpected result, or an
  approval prompt is unavailable.
- Production target/environment does not match this plan.

**Current result: NO-GO for Production writes.** No write command was
attempted; write permission remains unverified. The migration baseline,
authoritative ownership decisions, and staging test environment are unresolved.
