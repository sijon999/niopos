# NioPOS Production Audit

**Audit date:** 2026-12-08  
**Repository:** `sijon999/niopos`, branch `main`  
**Database target:** `jlujbzfyobfskfepjkdt`  
**Audit scope:** local source, migrations, tests/build, GitHub `main`, shared local dashboard, and public storefront.  
**Database writes:** none. No migration was executed, no production data was changed, and no credentials were printed or used in this report.

## Executive status

**NO-GO for production database migration or deployment.** Local dependency,
test, lint, type-check, and Next.js production-build checks passed. The local
environment is configured for the specified Supabase reference, and `main`
matches `origin/main` at `d9e55cc704409eab73b2f2cbb9da5ef5508b7dcd`.
However, the live database could not be reconnected during this run, migration
history has unresolved gaps, staging/recovery evidence and ownership decisions
are missing, and the end-to-end business workflow was not tested.

## Findings

| Area | Status | Finding |
|---|---|---|
| Local build and checks | **PASS** | Dependencies resolve; 16 existing tests pass; ESLint, TypeScript checks, and `next build` pass. |
| Project target | **PASS (local config only)** | The local public Supabase URL resolves to `jlujbzfyobfskfepjkdt`. This does not prove which project the deployed site uses. |
| Remote database access | **BLOCKED** | The Supabase MCP initialization failed with HTTP 404. The last checked-in database evidence is dated 2026-12-06 and is historical, not a fresh live verification. |
| Migration history | **NO-GO** | The latest recorded audit reports 71 remote versions versus 116 local files, 45 absent versions (41 older than the remote watermark), 12 byte-identical pairs with different versions, and a dry-run blocked by out-of-order history. No version is approved for blind replay. |
| Migration content | **NO-GO** | The branch-ownership migration has unresolved ownership assumptions; branch migrations backfill transaction/inventory rows; dashboard summary migration is absent remotely per the latest repository evidence. No schema writes are safe without reconciliation and staging. |
| Data ownership / units | **BLOCKED** | Latest recorded evidence identifies unowned products/units and ambiguous duplicate unit labels. Preserve these rows; do not infer ownership or map `pcs` by name. |
| Security / tenancy | **BLOCKED** | Existing audit documents report broad legacy `public.users` policies (with effective client grants not demonstrated), sensitive legacy schema, and incomplete policy/function/grant review. Two-store authorization and RLS behavior have not been retested. |
| Roles | **FIXED (local type)** | `AuthProfile.role` now includes `staff`, matching the local role migrations. Legacy `admin` remains for compatibility. Type-check and production build pass; the remote constraint and assigned roles were not rechecked in this run. |
| POS / inventory / returns | **NOT TESTED** | No synthetic end-to-end sale, payment, stock deduction, return/refund, reconciliation, or report workflow was run. Running these against the configured live database could change production data. |
| Local runtime | **PARTIAL** | The shared local dashboard renders data. Its browser history includes one generic HTTP 400 resource error; the request and cause were not identified. No further reload/interactions were performed. |
| Live site | **PARTIAL / NOT VERIFIED AS DEPLOYMENT** | `https://www.butterfly24.com/` loads a fashion storefront and includes Nirvul POS messaging. The apex hostname did not resolve during an earlier fetch. This confirms site content/branding only—not the deployed commit, branch, environment variables, or runtime health. |
| App identity | **CONFIRMED** | The user confirmed the existing Nirvul fashion POS identity is intended. The local dashboard and public storefront use matching branding; no rebrand is needed. |
| GitHub | **PASS (branch state)** | Fetch from `origin` succeeded; `main` and `origin/main` are equal with zero commits of divergence. The working tree already had one modified and two untracked database-audit documents before this audit; those were preserved. |
| Deployment | **BLOCKED** | The repo includes Netlify and Cloudflare configurations, but no production-provider or domain-binding evidence was available. No deploy or push was attempted. |

## Audit evidence

### Local repository and checks

- The working tree was on `main`; `origin` and `upstream` both point to the
  specified GitHub repository. The fetched `origin/main` equals local `HEAD`.
- Pre-existing working-tree changes:
  - Modified `supabase/UNITS_STORE_OWNERSHIP_PLAN.md`
  - Untracked `supabase/OWNERSHIP_DECISION_REQUIRED.md`
  - Untracked `supabase/UNIT_PRODUCT_OWNERSHIP_MAPPING.md`
- The `.env` key names and Supabase project reference were checked without
  printing key values.
- Dependency tree: `npm ls --depth=0` passed.
- Tests: `npm test` passed, 16/16.
- Lint: `npm run lint` passed.
- TypeScript: `npm run typecheck` passed.
- Production build: `npm run build` passed and generated the listed Next.js app
  routes.
- The authenticated profile role union was corrected to include `staff`;
  post-change type-check, tests, lint, and production build all passed.
- The project has a GitHub Actions CI workflow for npm install, tests,
  type-check, lint, and build. Its configured build project reference matches
  the target reference.

### Database and migrations

- The repository's latest dated database audit (2026-12-06) records PostgreSQL
  17.11, 71 remote migration versions, and 116 local migration files. That
  evidence is not refreshed here because the connector failed to initialize.
- A local file scan confirms 116 timestamped migration files, no duplicate
  14-digit prefixes, and 12 pairs with identical file contents but distinct
  versions.
- The latest migration readiness document explicitly prohibits `db push
  --include-all`, ledger repair, migration execution, and staging-free
  production changes. This audit preserves that gate.
- No migration was generated, applied, or marked as applied.

### Live site and browser

- `www.butterfly24.com` serves a fashion storefront with clothing categories
  and Nirvul POS messaging.
- The user confirmed that this fashion POS identity is intentional.
- The active shared local dashboard showed the Nirvul POS admin interface and
  populated dashboard metrics. One generic HTTP 400 was logged, but its API
  endpoint and error body were not inspected.
- No authenticated write action was performed in the browser.

## Required before release

1. Re-establish read-only access to the exact Supabase project and refresh
   schema, policy, grant, function/RPC, trigger, and migration-ledger
   fingerprints. Do not use a write-capable session for catalog review.
2. Resolve migration-history gaps and all required business ownership/unit
   mappings. Rehearse any approved forward migration on staging with a
   recoverable backup and before/after validation.
3. Verify tenant isolation and role permissions with separate synthetic
   store accounts; review all security-definer transaction/report RPCs and
   effective grants.
4. Run the POS lifecycle and reports against an isolated test database, not
   production.
5. Identify the production hosting provider, deployed commit/branch, domain
   binding, and environment configuration; compare them with this repository.
6. Confirm whether Nirvul fashion POS or NioPOS grocery POS is the intended
   product identity before making branding changes.
7. Re-run the full checks after any additional fixes, review the final diff,
   and only then decide whether a push is safe.

## Disposition

**No database changes, deployment, commit, or push were made.** Production
data safety, unresolved migration reconciliation, and missing end-to-end
validation take precedence over attempting a production release.
