# NioPOS Production Audit

**Audit date:** 2026-12-08  
**Repository:** `sijon999/niopos`; release baseline `main`, work branch `fix/workflow-integration-config`
**Database target:** `jlujbzfyobfskfepjkdt`  
**Audit scope:** local source, migrations, tests/build, GitHub `main`, shared browser session, and public storefront.
**Database writes:** none. No migration was executed, no production data was changed, and no credentials were printed or used in this report.

## Executive status

**NO-GO for production database migration, push, or deployment.** The current
test, lint, type-check, Next.js build, and Vinext Worker build all pass. The
Supabase Dashboard and pinned CLI are reachable, but 44 of 116 local migration
versions are absent remotely and the pinned dry-run fails on out-of-order
history. Production RLS/grants and business-branch schema have material
findings; no isolated staging/recovery evidence or authorized test account is
available. Production writes, `main` push, and deployment remain blocked.

## Findings

| Area | Status | Finding |
|---|---|---|
| Local build and checks | **PASS** | Dependencies resolve; 16 tests pass; ESLint, TypeScript, `next build`, and `npm run build:vinext` pass. Vinext emitted sourcemap/dynamic-import warnings but completed successfully. |
| Project target | **PASS** | `supabase/config.toml` and Dashboard identify `jlujbzfyobfskfepjkdt`; all live catalog queries were read-only. |
| Remote database access | **PASS (read-only checks)** | Authenticated Dashboard SQL Editor and pinned CLI reached the target. Queries ran under write-capable `postgres` with `transaction_read_only=off`; no DDL/DML was issued. |
| Migration history | **NO-GO** | Current CLI result: 72 remote versions versus 116 local files, 44 absent (40 older than the remote watermark). `db push --dry-run` returns `DbPushMissingRemoteError`; do not use `--include-all`. |
| Migration content | **NO-GO** | Production integration failed on the clothing migration's category insert (`SQLSTATE 42501`, missing `store_id`) before reaching its SKU `ON CONFLICT`. Separate pending branch migration would backfill transaction branch IDs and initialize branch inventory. Neither is safe to replay. |
| Data ownership / units | **BLOCKED** | Latest recorded evidence identifies unowned products/units and ambiguous duplicate unit labels. Preserve these rows; do not infer ownership or map `pcs` by name. |
| Security / tenancy | **BLOCKED** | RLS is enabled/forced on products, categories, customers, and sales, but each has unconditional anon CRUD policies. `anon` currently has no table grants on these four tables; do not grant them. Full public/storage/function ACL audit and two-store behavior tests remain incomplete. |
| Roles | **FIXED (local type)** | `AuthProfile.role` now includes `staff`, matching the local role migrations. Legacy `admin` remains for compatibility. Type-check and production build pass; the remote constraint and assigned roles were not rechecked in this run. |
| POS / inventory / returns | **BLOCKED / NOT TESTED** | No production writes or fake business transactions were performed. Live schema lacks `branches` and `branch_inventory`, which repository source queries; the shared browser page rendered a stock-adjustment UI but emitted no captured Supabase requests, so runtime compatibility is unresolved. Authenticated CRUD and cross-store denial remain untested. |
| Shared browser admin UI | **PARTIAL** | `/admin/stock-reconciliation` rendered the stock-adjustment UI, but a reload captured no Supabase XHR/fetch requests. This does not verify the deployed app's database connection or branch-schema compatibility. |
| Live site | **HTTP 200; DOMAIN INTENT UNCONFIRMED** | The current homepage is a fashion storefront (“Fashion that fits your style”); HTTPS succeeds. The domain is attached to the `niopos` Worker, but owner intent is unknown. No domain or deployment change was made. |
| App identity | **GROCERY POS (CURRENT REQUIREMENT)** | This audit recorded a prior fashion-POS confirmation. The latest explicit user requirement supersedes that historical assumption: NioPOS is primarily a grocery POS. The repository and live UI still contain fashion branding; no application or domain change has been deployed. |
| GitHub | **NOT PUSHED** | `origin/main` is `6381917137197467ef9eeae662e40f3f1b873ac6`; the work branch includes commit `a12610a4f720eeba198459e1dfcc070ac4357318`. Main's latest CI run succeeded; the updated workflow has not run on GitHub. No recovery changes were pushed to `main`; `.vscode/` is preserved. |
| Deployment | **BLOCKED** | Cloudflare Worker `niopos` uses production branch `main`, `npm run build:vinext`, and `npx cf deploy --prebuilt`; Supabase auto-branching is off, but Supabase Deploy to production is enabled. No deployment was attempted because migrations and domain intent remain unresolved. |

## Audit evidence

### Local repository and checks

- The working branch is `fix/workflow-integration-config`; `origin` and
  `upstream` both point to `sijon999/niopos`. `origin/main` is
  `6381917137197467ef9eeae662e40f3f1b873ac6`; the feature branch has one
  docs-only commit, `a12610a4f720eeba198459e1dfcc070ac4357318`.
- The worktree contained changes in `.mcp.json`, the production audit,
  Cloudflare docs, and two Supabase audit docs. Untracked `.vscode/mcp.json`
  was inspected and preserved. No recovery changes have been pushed.
- `.env` variable names were checked without printing values. They are
  `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. A repository
  pattern scan found only those Supabase anon client keys in `.env` and CI;
  no service-role key, private key, credential URL, or GitHub token match was
  reported.
- Tests: `npm test` passed, 16/16.
- Lint: `npm run lint` passed.
- TypeScript: `npm run typecheck` passed.
- Production build: `npm run build` passed and generated the listed Next.js app
  routes.
- Cloudflare/Vinext build: `npm run build:vinext` passed. It emitted
  sourcemap and ineffective-dynamic-import warnings, not build failures.
- The CI workflow was updated locally to run `npm run build:vinext` after
  `npm run build`, using the same public Supabase build variables. This
  workflow edit has not run on GitHub; the latest successful run is for the
  prior workflow on `main`.
- GitHub Actions run 14 on `main` completed successfully for commit
  `6381917137197467ef9eeae662e40f3f1b873ac6`. No workflow run exists for the
  current feature branch, and no PR was created.

### Database and migrations

- A fresh pinned CLI list confirms PostgreSQL project `jlujbzfyobfskfepjkdt`
  is reachable: 72 remote versions, 116 local files, 44 versions absent, and
  latest remote version `20261201140000`.
- A pinned `supabase db push --dry-run` returned
  `DbPushMissingRemoteError` because local migration files precede the latest
  remote version. It suggested `--include-all`; that option was not used.
- A local file scan confirms 116 timestamped migration files, no duplicate
  14-digit prefixes, and 12 pairs with identical file contents but distinct
  versions.
- Supabase integration history on `main` records the core migration as
  applying despite its existing ledger entry, then fails on the clothing
  migration's category insert with `SQLSTATE 42501` because `store_id` is
  required. The `ON CONFLICT (sku)` product insert is not reached. Transaction
  rollback/partial-effect status remains unverified.
- Fresh read-only checks found one StyleBazaar settings row and 28 matching
  clothing SKU rows; neither was changed. Do not replay the clothing migration.
- Four tables were checked in detail: products, categories, customers, and
  sales have RLS enabled/forced but broad `anon_*` CRUD policies. `anon` has
  no table privileges on those tables; authenticated has CRUD grants and
  restrictive RBAC policies are also present. Do not grant anon privileges.
- Business branch objects `branches`, `branch_inventory`,
  `store_branches`, and `set_current_transaction_branch(uuid)` are absent.
  Repository source queries `branches` and `branch_inventory`. The shared
  authenticated browser rendered the stock-adjustment UI without a visible
  error, but a reload captured no Supabase XHR/fetch requests; the deployed
  runtime could not be tied to the checked database schema. `20261201150000`
  would create branch records and backfill existing transaction/inventory
  state; it remains blocked.
- No migration was generated, applied, or marked as applied. No RLS policy or
  grant was changed.

### Live site and browser

- The current public homepage returned HTTP 200 and serves a fashion
  storefront with clothing categories and Nirvul POS messaging.
- A prior audit recorded that the fashion identity was intentional. The latest
  user instruction supersedes that assumption and establishes Grocery POS as
  the primary product identity.
- The shared authenticated browser session showed the Nirvul POS admin
  interface. `/admin/stock-reconciliation` rendered a stock-adjustment UI,
  but reload captured no Supabase XHR/fetch requests; it does not establish
  that the checked production database served the page.
- No authenticated write action was performed in the browser.

## Required before release

1. Reconcile all 44 missing migration versions against live definitions and
   deployment history. Do not run `--include-all`, repair history by
   inference, or apply the clothing migration.
2. Audit all RLS policies and effective grants, then design scoped
   authenticated policies to replace broad anon policies without breaking
   owner/manager/cashier behavior. Test in isolated staging.
3. Decide and validate the branch schema/data backfill required by the
   stock-reconciliation page. Keep existing transaction, stock, and branch
   semantics intact.
4. Test tenant isolation and authenticated CRUD with synthetic store accounts
   in staging; do not create production test transactions.
5. Confirm whether `www.butterfly24.com` is intended to host grocery NioPOS.
   Do not replace fashion content, alter DNS, or deploy before that decision.
6. Only after database and domain blockers are resolved, review the complete
   change set, push to `main`, verify CI, deploy Cloudflare, and run production
   smoke tests.

## Disposition

**No database changes, deployment, or push were made in this pass.** Recovery
changes remain on the feature branch, and `.vscode/` is preserved. Production
data safety, unresolved migration reconciliation, and unconfirmed domain
intent take precedence over a production release.
