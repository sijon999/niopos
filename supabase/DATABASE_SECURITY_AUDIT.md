# NioPOS Database Security Audit

**Target:** `jlujbzfyobfskfepjkdt` only.
**Evidence date:** 2026-12-06; local credential diagnosis at 00:34 +06.
**Scope:** read-only schema/policy/grant observations and local source inspection. No writes or migration execution.

## Executive result

The most sensitive finding is the legacy `public.users` table: it contains a
`password_hash` column and retains four broad `anon_*` policies with
`USING (true)` / `WITH CHECK (true)` for `anon` and `authenticated`. However,
the last successful effective privilege check returned **no table or
column-level SELECT/INSERT/UPDATE/DELETE/TRUNCATE access** for `anon`,
`authenticated`, or `PUBLIC`; only `postgres` and `service_role` had table
grants. Thus the permissive policies were not an effective Data API grant at
that check, but they are unsafe latent configuration if grants are later
added. Do not claim the hash values are exposed or safe; their values were not
queried.

This is not a complete security certification. The CLI temporary login role
failed password authentication; `SUPABASE_DB_PASSWORD` was absent from
process/user/machine environment and checked dotenv files, and no
SecretManagement module was available. A Supabase MCP initialization also
failed with HTTP 404. View grants, default privileges, all public policy
composition, all function overloads/ACLs, role memberships, and service-key
handling still need a complete read-only review. Do not request or transmit a
password in chat. Safe setup instructions are in
[DATABASE_OBJECT_AUDIT.md](./DATABASE_OBJECT_AUDIT.md).

## `public.users` object

| Property | Observation |
|---|---|
| Columns | `id`, `name`, `email`, `phone`, `role`, `password_hash`, `status`, `created_at` |
| RLS | Enabled; not forced |
| Policies | `anon_delete_users` (DELETE), `anon_insert_users` (INSERT), `anon_select_users` (SELECT), `anon_update_users` (UPDATE); each targets `anon,authenticated`; expressions are `true` |
| Effective grants, latest successful check | `has_table_privilege` false for `anon`, `authenticated`, and `PUBLIC` on SELECT/INSERT/UPDATE/DELETE/TRUNCATE |
| `password_hash` column grants | SELECT/UPDATE false for `anon`, `authenticated`, and `PUBLIC` |
| Table grants observed | `postgres` and `service_role` hold privileges; no client-role grant was returned |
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
| Profile/store ownership mismatch | Three profile links disagree with the owner of their referenced store. A profile-to-store mismatch can undermine role checks, signup/approval, or tenant scoping depending on the exact policy/function. | Do not automatically rewrite links. Obtain authoritative owner decisions; enumerate all dependent memberships and app behavior; test cross-store denial after a separately reviewed correction. |
| Unowned units/products | 16 units and 28 products have null store ownership; the 28 products use `pcs`. | Preserve unmapped rows. Ensure tenant RLS denies null-owner rows. Do not map by label or profile/store proximity. |
| Tenant isolation fingerprint | 36 tables in one source migration currently have store columns and trigger families, but no policy named `store_isolation`; later policies may use different names. Object presence alone cannot establish effective isolation. | Enumerate every policy on each store-owned table, combine permissive/restrictive semantics with grants and `BYPASSRLS` roles, and test two-store reads/writes. |
| Product image policies | Prior targeted inventory showed anonymous SELECT on `storage.objects` for `product-images`, alongside authenticated store-folder policies. | Recheck bucket `public` flag, effective storage grants and all policy expressions. Do not make the bucket private or remove read behavior without app/image compatibility review. |
| Security-definer transaction functions | Purchase, sale, return, approval, report, and inventory functions have changed across missing migrations. Definer mode may bypass RLS; one observed purchase-return function used `row_security=off`. | Inventory every overload, owner, security mode, fixed `search_path`, ACL, called helper, and row-security setting. Review caller/store/permission checks and cross-store behavior in staging. |
| `service_role` / owner grants | `postgres` and `service_role` have broad `public.users` grants. This is expected for privileged database roles, but must never become browser authority. | Check application/server secret handling and role use; never output or commit service credentials. Verify no service key is exposed to client bundles. |

## Risk classification

- **Current demonstrated direct anonymous `public.users` access:** not
  established; effective privileges were false at the latest successful
  check.
- **Latent policy misconfiguration:** confirmed; policies grant broad row
  predicates if table privileges are later granted.
- **Credential-value exposure:** unknown; no values were read.
- **Tenant/data integrity risk:** confirmed by ownership mismatch counts and
  unowned rows; exploitability depends on the complete policy/function
  fingerprint, which remains a blocker.
- **Migration safety:** NO-GO until the migration history and live definitions
  are reconciled and staging tests pass.
