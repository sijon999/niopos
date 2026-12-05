# NioPOS Database Remediation Plan

**Status: NO-GO for database writes or migration execution.**
**Target:** Supabase project `jlujbzfyobfskfepjkdt` only.
**Repository:** `sijon999/niopos`, branch `main`.
**Evidence refresh:** 2026-12-06; live connector audit at 00:49 +06.
This is a plan, not an authorization to change production.

No migration, SQL DDL/DML, or migration-history repair was executed. No other
Supabase project was contacted. The Supabase connector confirmed the target
project and directly read the migration ledger and selected catalog/data
facts. Its SQL session ran as `postgres` with `transaction_read_only=off`;
only SELECT statements were submitted, but this is not an enforced read-only
role. See [DATABASE_OBJECT_AUDIT.md](./DATABASE_OBJECT_AUDIT.md).

## Executive disposition

Do not run `supabase db push`, `supabase migration repair`, `--include-all`,
`db reset`, or direct production DDL/DML. The remote ledger lists 71 of 116
local migration versions; 45 are absent, including 41 older than the latest
recorded version. Ledger presence is not proof of matching source effects.
The local history contains an unsafe hard-coded ownership migration,
product-to-unit mapping is unresolved, and full source-to-live comparison is
incomplete. Targeted remote fingerprints were refreshed, but the connector
session was write-capable and is not an enforced read-only role.

The safe outcome is a documented, forward-only remediation process after
full source-to-live comparison, owner decisions, application compatibility,
and staging validation. Three previously counted profile/store
"mismatches" are verified cashier memberships, not owner conflicts. The
unowned inventory mappings and hard-coded backfill remain blockers. It is
**not** to replay all 45 missing files in timestamp order.

## Current evidence and exact blockers

| Issue | Root cause and affected objects | Safe remediation | Data-loss / compatibility risk | Approval and validation |
|---|---|---|---|---|
| Migration history gap | `supabase/migrations/*.sql`; target ledger reports 71 recorded and 45 absent. Forty-one absent versions precede `20261201140000`. Twelve duplicate-content version pairs are both recorded. The timestamp list cannot explain unrecorded deployments, partial runs, manual SQL, or drift. | Build a version-by-version evidence manifest. Compare exact source effects, deployment logs, and live catalog/data fingerprints. Reconcile only an individually proven complete version; remediate partial/drifted effects with a reviewed forward migration. Preserve every historical filename. | Replaying can re-seed/overwrite data, replace functions, change RLS/grants, or run incompatible preconditions. Bulk repair can falsely certify effects. | Requires DB catalog access and deployment records. Validate every claim against exact function definitions, constraints, policies, grants, and row-effect preconditions. |
| Ownership/backfill | `20261024170000_add_store_tenant_isolation.sql` hard-codes an approved `super_admin` profile with zero owned stores; its first guard requires role `store_owner`. If bypassed, later statements assign all rows in 36 tables to one store and force `store_id` non-null. | Keep this historical migration blocked. Do not change the UUID or blanket-update rows. Design a new nullable, table-specific ownership transition using approved source-to-store maps, exact row IDs, expected counts, and recovery evidence. The three observed non-owner profile links are cashier memberships (3/3 match `store_memberships`); no owner-role mismatch was found. | Incorrect assignment can expose or misattribute products, sales, purchases, payments, audit records, and units across stores. | Manual authoritative mapping and approval remain required for every unmapped business row. Validate mappings against source records and same-store foreign keys; retain unmatched rows unchanged and inaccessible. |
| Unowned units/products | `public.units.store_id` and `public.products.store_id`; current snapshot: 24 units (16 unowned), 3,584 products (28 unowned). All 28 unowned products use `pcs`; owned products use `pc(s)`, `ps`, `p`, or `s`. `units` has no `code` column and its labels/short names are duplicated. | Do not backfill ownership or make columns non-null. Produce an owner-approved map by stable row ID and source evidence. Keep unassigned rows intact and deny tenant access. | Guessing ownership can expose inventory or corrupt store catalogs. Unreviewed updates may break POS, stock, purchase, and export behavior. | Manual approval required. Validate complete coverage, unique row keys, existing store IDs, conflicts, counts, and cross-store joins before any later batch. |
| Missing `products.unit_id` | `public.products` has `unit` text but no `unit_id`; `public.units` has only name/short-name labels with duplicates. `pcs` does not exactly match any current unit name or short name. | Add a nullable FK only in a future, reviewed forward migration after store ownership is resolved. Preserve legacy `unit` text during application rollout. Map each product explicitly; never infer `pcs` to an arbitrary Piece row. | Incorrect unit mapping changes quantity meaning in POS, inventory, purchasing, CSV import/export, and historical displays. A non-null/FK cutover can reject valid legacy rows. | Manual decision required for `pcs`, duplicate-unit disposition, per-product unit IDs, and new-store default catalog. Validate product/store/unit composite keys, quantity behavior, imports, and historical receipts. |
| Missing-version effects | Several absent migrations have partial or matching-looking objects, but object presence does not establish exact source execution. All 36 tenant tables currently have `store_id`, RLS enabled/forced, and both trigger families. They have 221 policies; 213 call `get_my_store_id()`, but none is named `store_isolation`. | Complete a source-to-catalog comparison for all 45. Mark each `present-equivalent`, `absent`, `partial`, `drifted`, or `unsafe/incompatible`; attach evidence. Do not infer ledger history from names or predicates alone. | Replaying a partly present migration can fail midway or replace newer definitions. Incorrect history repair can conceal missing security behavior. | A least-privilege read-only role and staging are still required for complete audit/behavioral validation. Compare full SQL-visible definitions and test behavior with representative roles. |
| Purchase-order generator mismatch | `20261101190000_shorten_purchase_order_numbers.sql` searches for the old `clock_timestamp()` assignment and raises if absent. The live function already contains the short random identifier and conflict-retry loop. | Do not replay this text-replacement migration or mark it applied from partial evidence. The targeted replacement effect appears present, but full body/provenance and version reconciliation still need review. | Replacing transaction RPC code can break purchase creation or uniqueness/retry behavior; a bad generator can collide or change printed references. | Compare the full live function and source, then test concurrent PO creation and failure handling in staging. |
| `public.users` security | `public.users` contains `password_hash` and four permissive true-predicate CRUD policies for `anon`/`authenticated`; RLS is enabled but not forced. Fresh checks show no effective table or `password_hash` SELECT privilege for `anon` or `authenticated`; `service_role` has table privileges. No hash values were queried. | Retain table/data; keep client grants revoked. Remove obsolete broad policies in a separately reviewed forward migration after checking dependencies/default privileges. Never query or export hash values. | No direct client access is demonstrated now, but policies could become effective if grants change. | Validate effective grants, RLS, views/functions, dependencies, and client API denial after any later policy change. |
| No staging / least-privilege access | Connector access works, but SQL ran as `postgres` with `transaction_read_only=off`; no isolated staging target or enforced read-only role is identified. Earlier CLI temporary-role authentication still fails. | Keep production queries SELECT-only. Establish a dedicated read-only catalog role and isolated staging with synthetic data before any candidate migration. Do not request or transmit passwords in chat. | A write-capable session increases the impact of operator error; production trial migrations can partially change DDL or behavior. | Least-privilege read-only access, staging identity, recovery plan, complete fingerprints, and independent review remain blocking prerequisites. |

## Safe automated work

These are safe repository/evidence tasks and do not write to the database:

1. Keep `supabase/config.toml` and all deployment URLs pinned to
   `jlujbzfyobfskfepjkdt`; assert the ref in deployment checks.
2. Maintain the 116-file inventory and exact 45-version absence list in the
   companion audit documents. Preserve all duplicate historical filenames.
3. Automate read-only catalog capture and comparison: table/column/index/FK
   definitions, function bodies/signatures/owners/config/ACLs, triggers,
   policies, effective grants, default privileges, and migration versions.
4. Add local/staging tests for PO generation, unit resolution/import, tenant
   access denial, and `public.users` privilege boundaries before preparing
   candidate SQL.
5. Draft only additive, forward-only candidate migrations after all manual
   data and behavior decisions are recorded. No production execution is
   authorized by this plan.

## Manual decisions required

1. Provide source-backed store mappings for the 16 unowned units and 28
   unowned products.
2. Decide whether duplicate units are separate store catalogs or same-store
   duplicates; explicitly choose any canonical row/alias without deleting
   existing rows.
3. Approve an exact `pcs` to unit mapping per product (or explicitly retain
   legacy text without an FK until resolved).
4. Approve the new-store unit catalog/default behavior and application
   compatibility rollout.
5. Decide retention and access policy for `public.users.password_hash`; keep
   client access denied regardless of the retention decision.
6. Provide a staging target, recovery strategy, and owner for migration
   approval.

## Ordered remediation gates

1. **Identity and freeze:** only the confirmed target ref; no SQL writes,
   reset, history repair, or alternate project.
2. **Least-privilege evidence access:** use an enforced read-only catalog role
   for remaining production inspection. The connector is available, but its
   SQL role is `postgres` with writes enabled; only SELECT statements have
   been used. Reconcile all captured definitions against the full local
   migration history. Never send DB credentials in chat.
3. **Per-version classification:** account for all 116 versions and all 45
   absences; compare source effects and dependencies. Explicitly classify
   each duplicate pair. Do not edit historical SQL.
4. **Resolve owner decisions:** map the 16 unowned units and 28 unowned
   products, decide duplicate-unit disposition and `pcs` mapping, and map any
   other rows requiring ownership. The three cashier profile/store links are
   confirmed memberships, not owner conflicts.
5. **Design forward migrations:** nullable keys first, same-store
   constraints/policies, no blanket assignments, no destructive statements,
   no fabricated ledger state. Review all affected app callers.
6. **Stage and rehearse:** representative schema/history and synthetic data;
   capture before/after counts and security catalog fingerprints; test
   recovery, authorization, POS, purchasing, returns, import/export, and
   receipt behavior.
7. **Independent review and explicit production approval:** present exact
   SQL, exact pending versions, expected effects, invariants, recovery steps,
   and a pinned dry-run. Stop if anything differs.

Until every gate passes, the status remains **NO-GO**.
