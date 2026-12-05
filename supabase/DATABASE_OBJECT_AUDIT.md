# NioPOS Database Object and Migration Audit

**Target:** `jlujbzfyobfskfepjkdt` only
**Repository branch:** `main`
**Evidence date:** 2026-12-06, connector audit at 00:49 +06
**Writes:** none. This report does not authorize migration-history repair or migration execution.

## Evidence limits

The Supabase connector verified project `niopos`
(`jlujbzfyobfskfepjkdt`), region `ap-south-1`, PostgreSQL 17.11. The remote
`supabase_migrations.schema_migrations` table contains 71 versions, with
latest version `20261201140000`, matching the CLI list: 116 local, 45 absent.
Several targeted catalog and count queries succeeded.

Important access limitation: the connector SQL session reports `postgres` as
the active role and `transaction_read_only=off`. It is therefore a
write-capable connection, not a read-only database role. Only `SELECT`
queries were submitted; no DDL, DML, migration, or history repair was run.
This confirms connectivity but does not satisfy a strict least-privilege
read-only audit requirement. Full source-to-live migration attribution,
complete ACL/default-privilege review, and behavioral validation remain
outstanding.

Earlier repository reports that state “the remote ledger is absent” or
“zero stores/four profiles” are stale. The database ledger table and exact
71-version count are now directly confirmed.

## Credential diagnosis and connection status

The local availability check did not retrieve or print any credential value:

- `SUPABASE_DB_PASSWORD` was absent from the current process, user, and
  machine environment scopes.
- The checked repository dotenv locations contained no
  `SUPABASE_DB_PASSWORD` key.
- `Microsoft.PowerShell.SecretManagement` is not installed, so no local
  SecretManagement vault could be checked.
- The CLI error was `FATAL: password authentication failed` for the
  project-scoped temporary login role `cli_login_postgres` at the Supabase
  pooler. The CLI migration-list operation still succeeds, which only
  establishes management-API access; it does not establish database
  authentication.
- A Supabase MCP connection attempt failed during server initialization with
  HTTP 404. The Supabase connector subsequently connected to the authorized
  project, so a database password was not needed for the targeted SELECT
  queries in this session.

The CLI still has no verified working database password in the checked local
sources. It cannot distinguish an unset password from a stale/wrong password
held by the CLI temporary-login mechanism. The contents of
`supabase/.temp/pooler-url` were deliberately not inspected because that
cache file may contain credentials. Do not rotate the production database
password merely to continue this audit; if the owner determines it must be
reset, first assess and coordinate updates to all dependent connections.
The connector's current `postgres` role is not a substitute for an enforced
read-only role when performing further production catalog audits.

### User-side setup (do not send the password in chat)

1. A database password is not required for the currently connected
   Supabase connector. If a separate CLI connection is needed, the authorized
   project owner should obtain the current database password from the target
   project's Dashboard at
   `https://supabase.com/dashboard/project/jlujbzfyobfskfepjkdt/settings/database`
   or inject it from an already approved secret manager. If it is unknown,
   resetting it is an owner decision and may require updating other database
   clients.
2. In a private PowerShell terminal in the repository, enter the password
   through a secure prompt and run a metadata-only query. This process-scoped
   variable is cleared in `finally`; the password is not part of command
   history or command-line arguments:

   ```powershell
   $secure = Read-Host -Prompt 'Database password for jlujbzfyobfskfepjkdt' -AsSecureString
   $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
   try {
     $env:SUPABASE_DB_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
     npx supabase db query --linked --project-ref jlujbzfyobfskfepjkdt --output-format json "SELECT current_database(), current_user, current_setting('server_version');"
   } finally {
     Remove-Item Env:SUPABASE_DB_PASSWORD -ErrorAction SilentlyContinue
     [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
     $secure.Dispose()
   }
   ```

3. If this succeeds, proceed with SELECT-only catalog fingerprints, still
   pinned to `jlujbzfyobfskfepjkdt`. Do not run `db push`, migration repair,
   DDL, DML, reset, or any write-capable function.
4. If authentication still fails, stop and have the project owner verify
   whether the database password is current and the CLI login role is
   functioning. Do not paste credentials, place them in a repository file,
   use `setx`, or pass them as a `--password` command-line argument.

## Remote state snapshot

| Object/fact | Latest observed state | Notes |
|---|---|---|
| `profiles` / `stores` / `store_memberships` | 24 / 20 / 3 rows | Counts only; no personal row values reproduced here. |
| `profiles.store_id` | 23 linked; 1 profile without a store | The three non-owner profile links are cashiers; all three have a matching `(user_id, store_id)` membership. All 20 `admin`/`store_owner` profiles checked own their linked store. |
| `units` | 24 total; 16 `store_id IS NULL` | No ownership inferred. |
| `products` | 3,584 total; 28 `store_id IS NULL` | All 28 unowned products have `unit='pcs'`; owned unit strings group as 3,072 `pc(s)`, 392 `ps`, 77 `p`, and 15 `s`. |
| `public.units` columns | `id`, `name`, `short_name`, `description`, `status`, `created_at`, `store_id`; no `code` column | No approved map for the 16 null rows; no merge/delete. |
| `public.products` unit columns | `unit`, `store_id`; no `unit_id` | No foreign key relates `products.unit` to `units`. |
| Duplicate units | Unowned pairs: Box, Dozen, Gram, Kilogram/Kg, Liter, Meter, Pack, and Piece/Pc(s); eight other unit rows are owned | `name`/`short_name` are not unique; row IDs and store ownership require an authoritative map. |
| `products.unit='pcs'` | 28 unowned products | No unit name or short name equals `pcs`; `Pc(s)` is not equivalent by exact string or approved business mapping. |
| Owner conflict literal in `20261024170000` | Resolves to an approved `super_admin` profile with zero owned stores | The migration requires a `store_owner`, so it fails at its first guard. Never execute or change the literal to force the guard. |
| Profile/store ownership | Three cashier profile links are backed by all three matching `store_memberships`; 20 owner-role profiles have matching owned stores | These are not owner mismatches; do not rewrite profile links or roles. |
| `public.users` security | Four permissive anon/authenticated CRUD policies; RLS enabled but not forced. Effective table CRUD/TRUNCATE and `password_hash` SELECT are false for `anon`/`authenticated`; `service_role` has table privileges. | No hash values read. Remove or replace broad policies only through a reviewed forward migration after dependency and application review. |
| Tenant columns/triggers from `20261029020000` | All 36 listed tables have `store_id`, RLS enabled and forced, plus one setter and one FK-validator trigger each | All 36 have policies; 213 of 221 policies reference `get_my_store_id()`. No policy is named `store_isolation`; full policy composition and behavior still require review. |
| Product image Storage | `product-images` bucket is public with 3 objects; anonymous SELECT and authenticated store-folder policies exist | Public image reads may be intentional; verify URL compatibility and effective Storage grants before changing behavior. |
| `products.min_stock` default | `5` | Missing migration `20261101191000` would change the default to 0; it does not update existing rows. |
| Purchase financial guard | No current public function matching the guard's purchase/financial-amount name was found | Trigger and purchase-row preconditions still require targeted verification before any migration disposition. |
| Purchase-order function | One 8-argument `complete_purchase_order`; live body contains short random number plus conflict retry loop, not old `clock_timestamp()` generator | Missing `20261101190000` expects the old generator and aborts when absent. Its replacement effect appears present, but that is not proof of migration execution. |
| Profit persistence | `sale_items.purchase_price`/`profit`, persistence function and trigger exist | 4,620 completed sale items; 36 still have null profit in the latest observed count. Do not backfill history by default. |
| Receipt snapshots | Prior targeted fingerprint found six snapshot columns and `complete_pos_sale_internal` referencing them | Full function/body fingerprint is pending. |
| Branch schema | `branches`, `branch_inventory`, and `set_current_transaction_branch(uuid)` absent | Later branch-aware migration depends on these objects. |
| Dashboard summary | `get_dashboard_inventory_summary()` absent; totals function present | `20261202165700` changes totals into a wrapper around the new summary. |

## Migration history accounting

### 45 missing local versions

The 45 absent versions are the exact local filenames below. “Absent” means no
matching remote version in the current `migration list`; it does not mean
their SQL effects are absent.

**Foundational/tenant batch (32):**

`20260806074402`, `20260810042844`, `20260813034825`,
`20260907042516`, `20260913041549`, `20260917054040`,
`20260918033021`, `20261001182330`, `20261001185741`,
`20261001190222`, `20261003090642`, `20261003091128`,
`20261004171822`, `20261004171859`, `20261004174028`,
`20261005102547`, `20261024150000`, `20261024160000`,
`20261024170000`, `20261024180000`, `20261024190000`,
`20261025001500`, `20261025002000`, `20261025003000`,
`20261025004000`, `20261025005000`, `20261025006000`,
`20261025007000`, `20261025008000`, `20261025009000`,
`20261026000000`, `20261027000000`.

**Other out-of-order gaps before `20261201140000` (9):**

`20261029020000`, `20261029030000`, `20261101000000`,
`20261101190000`, `20261101191000`, `20261101200000`,
`20261103011000`, `20261125084826`, `20261127000000`.

**Later gaps after the watermark (4):**

`20261201140100`, `20261201150000`, `20261201151000`,
`20261202165700`.

### 71 versions shown as remote by the CLI

`20261028214950`, `20261028220108`, `20261028221340`,
`20261028221546`, `20261028222307`, `20261028222543`,
`20261028223153`, `20261028231356`, `20261029010000`,
`20261029040000`, `20261029050000`, `20261029060000`,
`20261029070000`, `20261102183930`, `20261102190257`,
`20261102191046`, `20261102191148`, `20261102191811`,
`20261102192149`, `20261102201105`, `20261103011500`,
`20261103021000`, `20261103215232`, `20261103220112`,
`20261104130000`, `20261106082429`, `20261106082532`,
`20261106083017`, `20261106084115`, `20261106112000`,
`20261106112053`, `20261106115324`, `20261106183000`,
`20261106183228`, `20261107175840`, `20261110141344`,
`20261112115551`, `20261112181035`, `20261112185626`,
`20261112185953`, `20261112190101`, `20261113000000`,
`20261114085637`, `20261114092206`, `20261114101012`,
`20261114101145`, `20261114182400`, `20261114182614`,
`20261114182800`, `20261114182930`, `20261114183812`,
`20261114183829`, `20261114184310`, `20261114184353`,
`20261114184415`, `20261114184425`, `20261114184528`,
`20261114184545`, `20261114184607`, `20261114184952`,
`20261114185250`, `20261116105217`, `20261116110447`,
`20261116113150`, `20261116195550`, `20261122015900`,
`20261122142000`, `20261123212705`, `20261123221656`,
`20261125094929`, `20261201140000`.

Recorded status is not proof the exact local file effects exist. All 116
versions still need source-to-live reconciliation.

## Effects, dependencies, and current disposition for each missing version

| Migration | Main dependency / objects | Observed live effect and risk | Disposition |
|---|---|---|---|
| [20260806074402](./migrations/20260806074402_create_core_schema.sql) | PostgreSQL/Supabase UUID support; core products, sales, purchases, settings tables | Core objects exist; exact columns, indexes, policies and seed status are not fully fingerprinted. Replaying could conflict with live schema. | Baseline only; do not replay. |
| [20260810042844](./migrations/20260810042844_rebrand_to_clothing_store.sql) | Core schema; settings/catalog tables | Updates matching settings and inserts categories/brands/products/expense categories. The 28 `pcs` rows cannot be attributed from counts. Re-run risks overwrite/duplicate seed data. | Unsafe without row-level comparison and approval. |
| [20260813034825](./migrations/20260813034825_create_product_images_bucket.sql) | Supabase Storage schema | Bucket/policy effects partly present; anonymous image read was observed. Bucket/public state and object counts need full fingerprint. | Security review; no replay. |
| [20260907042516](./migrations/20260907042516_add_pos_erp_features.sql) | Core tables | ERP tables/columns and `public.users` with `password_hash` exist. Broad access is not source-attributed; table is currently client-grant-denied. | Partial baseline; protect `users`, do not replay. |
| [20260913041549](./migrations/20260913041549_add_barcode_management.sql) | `products` | Barcode columns/history objects observed in earlier catalog review; exact indexes and policy definitions pending. | Partial fingerprint; do not replay. |
| [20260917054040](./migrations/20260917054040_enhance_product_management.sql) | `products`; units/variants | Units and variants exist; 24 units currently. Migration seeds eight global units; no label uniqueness means replay could add duplicate rows. | Block replay; owner mapping required. |
| [20260918033021](./migrations/20260918033021_create_stock_reconciliation.sql) | Products/variants | Reconciliation/adjustment objects observed; current trigger/function/policy parity not complete. | Partial; do not replay. |
| [20261001182330](./migrations/20261001182330_fix_reconciliation_rls_policies.sql) | Reconciliation/adjustment tables | Source widens grants/policies; current effective grants and exact policy state need recapture. | Security-sensitive; do not replay. |
| [20261001185741](./migrations/20261001185741_repair_customer_sales_transactions.sql) | Customers, sales, sale items, products, customer payments, returns, stock movements | Migration-time loop recalculates existing customer financial totals. Replaying can rewrite financial values. | Blocked pending reconciliation; never treat as harmless. |
| [20261001190222](./migrations/20261001190222_restrict_customer_financial_functions.sql) | Prior financial/POS functions | Changes EXECUTE grants; current exact function ACLs not refreshed. | Requires ACL fingerprint and caller testing. |
| [20261003090642](./migrations/20261003090642_add_purchase_expense_report_view.sql) | Purchases, expenses, suppliers, categories | Report view/indexes exist in prior inventory; exact `security_invoker` setting and source grants need recheck. | Partial; no replay. |
| [20261003091128](./migrations/20261003091128_add_purchase_expense_report_summary.sql) | Report view | Summary RPC exists in later signature; body, overloads and grants need comparison. | Partial; security review required. |
| [20261004171822](./migrations/20261004171822_add_discount_offer_management.sql) | Customer/sales schema | Offer tables and RPCs exist in prior inventory; policies and client grants are security-sensitive. | Partial; no replay. |
| [20261004171859](./migrations/20261004171859_extend_pos_sale_with_offer.sql) | Offer schema and POS function | Replaces sale/discount transaction logic. Current body/ACL exact match is not proven. | Do not replay; test all POS callers. |
| [20261004174028](./migrations/20261004174028_add_product_level_discounts.sql) | Sale items, offer tables, POS functions | Adds discount history and replaces multiple RPCs; potential caller/result compatibility impact. | Partial; source/live function and grants review required. |
| [20261005102547](./migrations/20261005102547_add_purchase_sales_management.sql) | ERP tables and transaction functions | Defines purchase/sale completion and cancellation RPCs. Current purchase-order body has since changed. | Never replay as a batch; full function diff needed. |
| [20261024150000](./migrations/20261024150000_create_tenant_auth_foundation.sql) | `auth.users`; profiles/stores | Profiles/stores and a later signup handler exist, but historical trigger name/schema contracts differ. | Superseded/partial; preserve current single verified trigger. |
| [20261024160000](./migrations/20261024160000_implement_super_admin_approval.sql) | Tenant auth foundation | Replaces signup/approval logic and expects old store fields/status behavior. | Superseded; no replay. |
| [20261024170000](./migrations/20261024170000_add_store_tenant_isolation.sql) | Owner profile/store and 36 business tables | Hard-coded owner is an approved `super_admin` with zero owned stores; the first migration guard requires `store_owner` and aborts. If that guard were bypassed, later SQL would assign all 36 tables' rows to one store and force `store_id` NOT NULL. | **BLOCKED. Never execute, edit, or mark applied by inference.** |
| [20261024180000](./migrations/20261024180000_add_subscription_management.sql) | Stores and tenant helpers | Plans/subscriptions/payments and some functions are in the live schema, but source attribution and exact function contracts are incomplete. | Partial; compare schema and app callers. |
| [20261024190000](./migrations/20261024190000_add_store_employee_permissions.sql) | Memberships/subscriptions and tenant functions | Live `store_memberships` has 3 rows; invitation and permission object parity must be verified. Changes signup/employee RPC behavior. | Partial; preserve app invitation compatibility; no replay. |
| [20261025001500](./migrations/20261025001500_fix_profiles_rls_recursion.sql) | Profiles and admin helpers | Later helpers/policies exist; exact attribution unavailable. | Superseded/partial; do not replay. |
| [20261025002000](./migrations/20261025002000_repair_profiles_rls.sql) | Profiles and prior helpers | Dynamically removes profile policies; access boundary risk. | Superseded/partial; no replay. |
| [20261025003000](./migrations/20261025003000_secure_profiles_rls.sql) | Profiles and helper functions | Sensitive role/status column grants and policies; current full ACL/policy evidence needed. | Compare current state and caller behavior first. |
| [20261025004000](./migrations/20261025004000_add_authenticated_profile_read.sql) | Profiles/auth identity | Profile-read RPC observed in prior checks; full signature/body/ACL needs verification. | Partial; no replay. |
| [20261025005000](./migrations/20261025005000_add_authenticated_profile_lookup.sql) | Profiles/auth identity | Authenticated lookup RPC observed in prior checks; verify exact identity guard and grants. | Partial; no replay. |
| [20261025006000](./migrations/20261025006000_repair_store_owner_approvals.sql) | Profiles/stores and approval helpers | Approval function/schema was subsequently changed; old `stores.status` assumptions need comparison. | Superseded/partial. |
| [20261025007000](./migrations/20261025007000_show_all_pending_user_approvals.sql) | Memberships and stores | RPC also expects membership/store fields; may be incompatible with live schema. | Verify exact function body and UI contract; no replay. |
| [20261025008000](./migrations/20261025008000_restore_active_subscription_check.sql) | Subscription schema | Function later replaced; exact current state unknown. | Superseded; no replay. |
| [20261025009000](./migrations/20261025009000_reconcile_store_schema_and_subscriptions.sql) | Tenant foundation, memberships, subscriptions, Auth trigger | Recreates many objects and expects exactly one specific Auth trigger/function binding. Current binding is present, but complete preconditions and effect parity are not proven. | High-risk consolidated migration; do not replay. |
| [20261026000000](./migrations/20261026000000_fix_client_signup_profile_role.sql) | Profiles/stores/Auth handler | Replaces the handler and role contract; must preserve one trigger and existing users/stores. | Caller + concurrency review and staging required. |
| [20261027000000](./migrations/20261027000000_repair_store_owner_approval_rpc.sql) | Profile approval helper | Changes approval RPC; review admin authorization and app caller return values. | Partial; no replay until fingerprinted. |
| [20261029020000](./migrations/20261029020000_enforce_store_data_isolation.sql) | 36 tenant tables, stores/profiles, RLS, setter/FK triggers | All 36 tables have `store_id`, RLS enabled and forced, plus one setter and one FK-validator trigger. All 36 have policies; 213 of 221 reference `get_my_store_id()`. None is named `store_isolation`, which does not establish missing isolation or migration attribution. | Current effects are partial evidence only; compare exact definitions and test cross-store behavior before any disposition. |
| [20261029030000](./migrations/20261029030000_scope_store_image_writes.sql) | `storage.objects`, `get_my_store_id()` | Store-folder policies observed, while anonymous image SELECT remains in the earlier snapshot. | Verify actual grants, bucket visibility, policy composition. |
| [20261101000000](./migrations/20261101000000_extend_purchase_expense_report_filters.sql) | Purchase report view, purchase items, report summary | 11-argument summary signature observed previously; body/ACL needs full comparison. Grants anon in source. | Security and report-result compatibility required. |
| [20261101190000](./migrations/20261101190000_shorten_purchase_order_numbers.sql) | `complete_purchase_order` | Current function has the short random identifier and conflict retry loop; the old text marker is absent, so the migration guard would raise. The replacement effect appears present. | **Do not replay or mark applied from partial evidence.** Verify full final body and deployment provenance. |
| [20261101191000](./migrations/20261101191000_default_product_min_stock_to_zero.sql) | `products.min_stock` default | Current default is 5; source changes future default to 0 only. Existing rows are not updated by this SQL. | Requires product restock/low-stock behavior approval and UI test. |
| [20261101200000](./migrations/20261101200000_persist_sale_item_profit.sql) | Sale items/sales/products and profit RPC | Profit columns/function/trigger exist; 36 completed items remain null. | Do not backfill old financial rows; fingerprint current function and test future sales. |
| [20261103011000](./migrations/20261103011000_add_historical_receipt_snapshots.sql) | Sales/sale items and `complete_pos_sale_internal` | Snapshot columns and function references observed; migration uses exact text substitutions and has strict guards. | Do not replay textual replacement; compare complete function and receipt output. |
| [20261125084826](./migrations/20261125084826_supplier_purchase_return_financials.sql) | Purchase returns/items, purchases, products, supplier/payment/stock helpers | Function and two policies observed in prior check; it is `SECURITY DEFINER` and changes financial/stock rows when called. | Exact body, permission guards, grants, transaction atomicity and application return shape require review. |
| [20261127000000](./migrations/20261127000000_guard_purchase_financial_amounts.sql) | Purchases financial columns | Guard function/trigger absent in latest targeted fingerprint; would affect future writes, not backfill rows. | Validate all financial invariants and test legacy purchases on staging. |
| [20261201140100](./migrations/20261201140100_prevent_supplier_delete_with_history.sql) | Supplier, purchases, supplier payments, purchase returns | Guard function/trigger absent; prevents future supplier deletes with transaction history. | Confirm delete UX and FK behaviors; no data backfill. |
| [20261201150000](./migrations/20261201150000_add_store_branches_and_branch_inventory.sql) | Stores/products and 12 transaction/inventory tables | Branch tables absent. Adds default branches, updates existing branch IDs, initializes branch inventory from product stock, validates FKs. | Data migration; requires exact affected-row reconciliation, branch policy approval, inventory balance invariants and recovery test. |
| [20261201151000](./migrations/20261201151000_add_branch_aware_transaction_rpcs.sql) | Branch schema, existing transaction RPCs, setter context | Branch schema and `set_current_transaction_branch(uuid)` absent. | Strict dependency on 1500 migration and RPC signatures; staging tests required. |
| [20261202165700](./migrations/20261202165700_fix_active_inventory_summary.sql) | Dashboard inventory RPCs, products, permission helper | Summary function absent; totals function exists. | Compare permission semantics and output/null behavior; app compatibility tests required. |

## Duplicate-content pairs

All 12 exact-content pairs have both version IDs in the remote list. Preserve
both historical filenames; do not delete, rename, or infer execution order
from content equality:

- `20261028220108` / `20261029010000`
- `20261028222307` / `20261029040000`
- `20261028222543` / `20261029050000`
- `20261028223153` / `20261029060000`
- `20261028231356` / `20261029070000`
- `20261102192149` / `20261103011500`
- `20261102201105` / `20261103021000`
- `20261104130000` / `20261106115324`
- `20261106112000` / `20261106112053`
- `20261106183000` / `20261106183228`
- `20261112181035` / `20261113000000`
- `20261114184353` / `20261114184528`

## Remaining verification

The connector supplied targeted catalog snapshots, but it ran as `postgres`
with `transaction_read_only=off`; only SELECT statements were used. Before
production writes, complete a version-by-version source comparison for all
116 migrations, inspect full function and ACL/default-privilege definitions,
review all policy composition and Storage grants, and test two-store behavior
in isolated staging. The ledger, ownership aggregates, unit strings,
purchase-order function, `public.users` policies/effective grants, RLS,
triggers, and product-image bucket/policies have targeted evidence above.
Never return password hash values, customer records, or unnecessary personal
data in the audit output.
