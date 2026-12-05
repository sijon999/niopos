# NioPOS Database Security Audit

**Target:** `jlujbzfyobfskfepjkdt` only.
**Evidence date:** 2026-12-06; live connector audit at 00:49 +06.
**Scope:** SELECT-only schema/policy/grant observations and local source inspection. No writes or migration execution. The connector session was write-capable (`postgres`, `transaction_read_only=off`), not an enforced read-only role.

## Executive result

The most sensitive finding is the legacy `public.users` table: it contains a
`password_hash` column and retains four broad `anon_*` policies with
`USING (true)` / `WITH CHECK (true)` for `anon` and `authenticated`. However, fresh effective privilege checks returned **no table or
`password_hash` SELECT access** for `anon` or `authenticated`; table-level
grants in `information_schema` were returned only for `service_role` (with
`postgres` as owner/session role). Thus the permissive policies are not an
effective client grant at this check, but they are unsafe latent
configuration if grants are later added. Do not claim the hash values are
exposed or safe; their values were not queried.

This is not a complete security certification. The connector supplied
targeted fingerprints, but it runs as a write-capable `postgres` role. View
grants, default privileges, every function overload/ACL, role memberships,
and service-key handling still need a complete least-privilege review.
Earlier CLI temporary-role authentication failed, but the connector now
provides access without requiring a password in chat.

## `public.users` object

| Property | Observation |
|---|---|
| Columns | `id`, `name`, `email`, `phone`, `role`, `password_hash`, `status`, `created_at` |
| RLS | Enabled; not forced |
| Policies | `anon_delete_users` (DELETE), `anon_insert_users` (INSERT), `anon_select_users` (SELECT), `anon_update_users` (UPDATE); each targets `anon,authenticated`; expressions are `true` |
| Effective grants, latest check | `has_table_privilege` false for `anon` and `authenticated` on table SELECT/INSERT/UPDATE/DELETE/TRUNCATE and `password_hash` SELECT |
| `password_hash` column grants | No `anon`/`authenticated` column privilege observed; hash values were not read |
| Table grants observed | `service_role` has table grants; `postgres` is the active owner/session role; no client-role table grant was returned |
| App source references | Search of `app`, `components`, `lib`, `hooks`, and `types` found no direct `public.users` table call |

### Root cause

The ERP migration created a legacy application-user table with credential-like
data and broad policies. Later tenant-isolation source revokes all client
table grants from `public.users`, but the permissive policies remain. RLS
policies do not themselves grant SQL table privileges; the current effective
privilege check is why direct `anon` access was not demonstrated.

### Safe disposition

- Keep all rows and the table for now; do not `DROP`, truncate, export, or
  select `password_hash` values.
- Keep all client grants revoked. Verify column and inherited/default grants
  again before any policy or authorization change.
- In a future reviewed migration, drop the four obsolete broad policies only
  after checking policy dependencies, owners, views, and function paths.
- Do not re-grant client access to `public.users`. If the app needs user
  metadata, use the existing Auth/profile model with explicit column and
  authorization rules.
- Determine whether values are legacy password verifiers, unused remnants, or
  something else without reading values. If an authorized, separate security
  incident review establishes that usable credentials were exposed, handle
  reset/rotation under the incident process; do not infer exposure from a
  policy name alone.

### Validation

Before and after any later policy change, capture `relrowsecurity`,
`relforcerowsecurity`, all policies, table/column grants, default privileges,
view dependencies, and function references. Confirm direct SELECT/INSERT/
UPDATE/DELETE/TRUNCATE are denied to `anon` and ordinary `authenticated`
users, while intended server/service flows remain functional. Exercise the
Data API in staging using synthetic rows only.

## Other security-relevant observations

| Finding | Evidence and risk | Required remediation/validation |
|---|---|---|
| Profile/store links | Three cashier profiles reference stores owned by other profiles; all three have matching `(user_id, store_id)` rows in `store_memberships`. All 20 owner-role profiles checked own their linked stores. | Treat these as memberships, not ownership conflicts. Do not rewrite profile links or roles without new contradictory evidence. |
| Unowned units/products | 16 units and 28 products have null store ownership; the 28 products use `pcs`. Unit labels/short names are duplicated and `units` has no `code` column. | Preserve unmapped rows. Ensure tenant behavior denies null-owner rows. Do not map by label or profile/store proximity. |
| Tenant isolation fingerprint | All 36 tenant tables have `store_id`, RLS enabled/forced, and one setter plus one FK-validator trigger each. There are 221 policies on those tables; 213 call `get_my_store_id()`, and each table has at least one such policy. No policy is named `store_isolation`. | Review full permissive/restrictive policy composition, effective grants and `BYPASSRLS` roles; test two-store reads/writes. The policy name alone is not evidence that isolation is absent. |
| Product image policies | The `product-images` bucket is public with 3 objects. `storage.objects` has anonymous SELECT and authenticated store-folder policies. | Public reads may be intentional. Check application URL behavior and grants; do not make the bucket private or remove read behavior without compatibility review. |
| Security-definer transaction functions | Purchase, sale, return, approval, report, and inventory functions have changed across missing migrations. Definer mode may bypass RLS; one observed purchase-return function used `row_security=off`. | Inventory every overload, owner, security mode, fixed `search_path`, ACL, called helper, and row-security setting. Review caller/store/permission checks and cross-store behavior in staging. |
| `service_role` / owner grants | `postgres` and `service_role` have broad `public.users` grants. This is expected for privileged database roles, but must never become browser authority. | Check application/server secret handling and role use; never output or commit service credentials. Verify no service key is exposed to client bundles. |

## Risk classification

- **Current demonstrated direct anonymous `public.users` access:** not
  established; effective privileges were false at the latest successful
  check.
- **Latent policy misconfiguration:** confirmed; policies grant broad row
  predicates if table privileges are later granted.
- **Credential-value exposure:** unknown; no values were read.
- **Tenant/data integrity risk:** the historical hard-coded ownership
  migration is unsafe and 16 units/28 products remain unowned. The three
  cashier links are membership-backed, not owner mismatches. Full
  policy/function behavior and staging tests remain blockers.
- **Migration safety:** NO-GO until the migration history and live definitions
  are reconciled and staging tests pass.
