# NioPOS Database Remediation Plan

**Status: NO-GO for database writes or migration execution.**
**Target:** Supabase project `jlujbzfyobfskfepjkdt` only.
**Repository:** `sijon999/niopos`, branch `main`.
**Evidence refresh:** 2026-12-06; credential availability checked at 00:34 +06.
This is a plan, not an authorization to change production.

No migration, SQL DDL/DML, or migration-history repair was executed. No other
Supabase project was contacted. The remote migration list was refreshed
read-only. A later attempt to refresh catalog evidence failed because the
Supabase CLI temporary database role could not authenticate; see
[DATABASE_OBJECT_AUDIT.md](./DATABASE_OBJECT_AUDIT.md). Counts and findings
below distinguish December 6 observations from older targeted checks.

## Executive disposition

Do not run `supabase db push`, `supabase migration repair`, `--include-all`,
`db reset`, or direct production DDL/DML. The remote ledger lists 71 of 116
local migration versions; 45 are absent, including 41 older than the latest
recorded version. Ledger presence is not proof of matching source effects.
The local history contains an unsafe hard-coded ownership migration, ownership
conflicts exist in live profile/store links, product-to-unit mapping is
unresolved, and the complete read-only production fingerprint could not be
refreshed during this pass.

The safe outcome is a documented, forward-only remediation process after
evidence, owner decisions, application compatibility, and staging validation.
It is **not** to replay all 45 missing files in timestamp order.

## Current evidence and exact blockers

| Issue | Root cause and affected objects | Safe remediation | Data-loss / compatibility risk | Approval and validation |
|---|---|---|---|---|
| Migration history gap | `supabase/migrations/*.sql`; target ledger reports 71 recorded and 45 absent. Forty-one absent versions precede `20261201140000`. Twelve duplicate-content version pairs are both recorded. The timestamp list cannot explain unrecorded deployments, partial runs, manual SQL, or drift. | Build a version-by-version evidence manifest. Compare exact source effects, deployment logs, and live catalog/data fingerprints. Reconcile only an individually proven complete version; remediate partial/drifted effects with a reviewed forward migration. Preserve every historical filename. | Replaying can re-seed/overwrite data, replace functions, change RLS/grants, or run incompatible preconditions. Bulk repair can falsely certify effects. | Requires DB catalog access and deployment records. Validate every claim against exact function definitions, constraints, policies, grants, and row-effect preconditions. |
| Ownership/backfill | `20261024170000_add_store_tenant_isolation.sql` hard-codes an owner UUID; the matching live profile is an approved `super_admin` without a store, while the migration requires `store_owner`. Separately, three profiles point at stores owned by a different profile. | Keep this historical migration blocked. Do not change the UUID or blanket-update rows. Design a new nullable, table-specific ownership transition using approved source-to-store maps, exact row IDs, expected counts, and rollback/recovery evidence. Correct profile/store mismatches only after the actual owner/role decision is supplied. | Incorrect assignment can expose or misattribute products, sales, purchases, payments, audit records, and units across stores. Changing profile links can alter login and store access. | Manual authoritative mapping and approval required for the three conflicts and every unmapped business row. Validate every mapping against owner records and same-store foreign keys; retain unmatched rows unchanged and inaccessible. |
| Unowned units/products | `public.units.store_id` and `public.products.store_id`; current snapshot: 24 units (16 unowned), 3,584 products (28 unowned). All 28 unowned products use legacy text `pcs`. The 16 unowned units cannot be assigned from names or order. | Do not backfill ownership or make columns non-null. Produce an owner-approved map by stable row ID and source evidence. Keep unassigned rows intact and deny tenant access. | Guessing ownership can expose inventory or corrupt store catalogs. Unreviewed updates may break POS, stock, purchase, and export behavior. | Manual approval required. Validate complete coverage, unique row keys, existing store IDs, conflicts, counts, and cross-store joins before any later batch. |
| Missing `products.unit_id` | `public.products` has `unit` text but no `unit_id`; `public.units` contains duplicate codes; no migration in the inspected source creates this relation. `pcs` does not equal `Pc(s)`. | Add a nullable FK only in a future, reviewed forward migration after store ownership is resolved. Preserve legacy `unit` text during application rollout. Map each product explicitly; never infer `pcs` to an arbitrary Piece row. | Incorrect unit mapping changes quantity meaning in POS, inventory, purchasing, CSV import/export, and historical displays. A non-null/FK cutover can reject valid legacy rows. | Manual decision required for `pcs`, duplicate-unit disposition, per-product unit IDs, and new-store default catalog. Validate product/store/unit composite keys, quantity behavior, imports, and historical receipts. |
| Missing-version effects | Several absent migrations have partial or matching-looking objects, but object presence does not establish exact source execution. For example, 36/36 named tenant tables have `store_id` plus both expected trigger names, but none has a policy named `store_isolation`; later policy names may be intentional replacements or drift. | Complete a source-to-catalog comparison for all 45. Mark each `present-equivalent`, `absent`, `partial`, `drifted`, or `unsafe/incompatible`; attach evidence. Do not infer ledger history from object names. | Replaying a partly present migration can fail midway or replace newer definitions. Incorrect history repair can conceal missing security behavior. | Requires read-only catalog role and staging. Compare full SQL-visible definitions and test behavior with representative roles. |
| Purchase-order generator mismatch | `20261101190000_shorten_purchase_order_numbers.sql` searches for an old `clock_timestamp()` assignment and raises if it is absent. Current `complete_purchase_order(uuid,jsonb,numeric,numeric,numeric,text,text,text)` already has the short random identifier and conflict retry loop. | Do not replay this text-replacement migration and do not mark it applied from that marker alone. Compare the complete live function to the exact expected post-migration definition and obtain deployment evidence. If equivalent, consider only a version-specific, reviewed history reconciliation; if not, use a forward replacement tested against callers. | Replacing transaction RPC code can break purchase creation or uniqueness/retry behavior; a bad generator can collide or change printed references. | Requires DB function definition/deployment evidence and application compatibility tests. Test concurrent PO creation and idempotent failure handling in staging. |
| `public.users` security | `public.users` contains `password_hash`; four broad `anon_*` policies grant true CRUD to `anon` and `authenticated`. RLS is enabled but not forced. Current effective table and column privileges for `anon`, `authenticated`, and `PUBLIC` were false in the last successful privilege check; only `postgres` and `service_role` had grants. No app/component/lib use was found. | Retain table/data; keep client grants revoked. Remove obsolete broad policies in a separately reviewed forward migration after checking dependencies/default privileges and confirm policies cannot be reintroduced. Never query or export hash values. | The policies are not an effective Data API grant at the last check, but could become active if a future grant is added. Accidental exposure can disclose credential material; deleting the table may break unknown dependencies. | Security owner approval required for retention/removal of policy metadata. Validate effective table/column grants, RLS, views/functions, dependencies, and anon/authenticated API denial after any change. |
| No staging / incomplete catalog access | No isolated staging target is identified. `SUPABASE_DB_PASSWORD` is absent from process/user/machine env and checked dotenv files; SecretManagement is unavailable. CLI temp role failed PostgreSQL password authentication; Supabase MCP initialization also returned HTTP 404. | Use the secure prompt/setup procedure in [DATABASE_OBJECT_AUDIT.md](./DATABASE_OBJECT_AUDIT.md), or an approved read-only connector. Never request or transmit the password in chat. Establish isolated staging with synthetic data before testing any candidate. | Production trials may partially apply DDL, change policies, or alter business behavior without safe recovery. | Valid read-only DB auth, staging identity, recovery plan, complete catalog fingerprints, and independent review are blocking prerequisites. |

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

1. Identify authoritative owners and disposition for the three
   profile/store mismatches; do not infer from role/name/creation time.
2. Provide source-backed store mappings for the 16 unowned units and 28
   unowned products.
3. Decide whether duplicate units are separate store catalogs or same-store
   duplicates; explicitly choose any canonical row/alias without deleting
   existing rows.
4. Approve an exact `pcs` to unit mapping per product (or explicitly retain
   legacy text without an FK until resolved).
5. Approve the new-store unit catalog/default behavior and application
   compatibility rollout.
6. Decide retention and access policy for `public.users.password_hash`; keep
   client access denied regardless of the retention decision.
7. Provide a staging target, recovery strategy, and owner for migration
   approval.

## Ordered remediation gates

1. **Identity and freeze:** only the confirmed target ref; no SQL writes,
   reset, history repair, or alternate project.
2. **Restore evidence access:** the project owner should use the
   process-scoped secure prompt in [DATABASE_OBJECT_AUDIT.md](./DATABASE_OBJECT_AUDIT.md)
   or a separately authorized read-only SQL connection. Capture the full
   baseline and reconcile the earlier October 26/December 4 reports against
   December 6 state. Never send DB credentials in chat.
3. **Per-version classification:** account for all 116 versions and all 45
   absences; compare source effects and dependencies. Explicitly classify
   each duplicate pair. Do not edit historical SQL.
4. **Resolve owner decisions:** profile/store mismatch, 16 units, 28
   products, duplicate units, `pcs`, and any rows requiring ownership.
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
