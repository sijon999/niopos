# NioPOS Production Blocker Report

**Evidence date:** 2026-12-08
**Repository:** `sijon999/niopos`, `main`
**Supabase target:** `niopos` / `jlujbzfyobfskfepjkdt`
**Mode:** investigation only. No migration SQL, DDL, DML, ledger repair, deployment, commit, or push was run.

## Executive status

**NO-GO for production migration or deployment.** The project reference and
local URL are correct; the target is reachable through the authenticated
Supabase CLI and the local app has data from that project. The Copilot Supabase
MCP connector is disconnected, and its startup route fails before project
selection. Migration history was freshly listed, but object-by-object
reconciliation is incomplete. The shared browser trace does not contain the
response that produced the earlier HTTP 400.

## 1. Supabase HTTP 404 and access

### Findings

| Check | Result |
|---|---|
| `supabase/config.toml` project ID | `jlujbzfyobfskfepjkdt` |
| Local `.env` URL host | `jlujbzfyobfskfepjkdt.supabase.co`; only variable names and host/ref were inspected, never key values |
| Repository `.mcp.json` endpoint | `https://mcp.supabase.com/mcp` |
| Official endpoint | Supabase documentation identifies `https://mcp.supabase.com/mcp` as the hosted MCP endpoint |
| Copilot connector state | `listConnectors` reports Supabase `not_connected` (`canSuggest: true`) |
| MCP route initialization | `session.mcp.startServer` fails with HTTP 404, body `requested path is invalid`; failure occurs before MCP tools or a database/project query are established |
| Unauthenticated endpoint probe | A plain HTTP GET to the hosted MCP endpoint returned HTTP 401, consistent with an existing endpoint requiring MCP authentication; this is not a project health check |
| Target project | A fresh `npx supabase migration list --project-ref jlujbzfyobfskfepjkdt` completed and listed migrations. The shared local dashboard also displayed target-project business data. This establishes access through those paths, not through MCP SQL tools. |
| Auth health probe | An unauthenticated request to the target Auth health route returned HTTP 401 because no API key was sent. It does not show that the project is inactive. |

### Exact cause and missing authorization

The project reference and Supabase URL are not the cause. The local MCP URL is
the documented hosted endpoint. The exact observed 404 is returned by the
Copilot session's MCP startup/routing layer (`requested path is invalid`);
there is no evidence that the request reached the Supabase project or that a
database object was missing.

The registered Copilot Supabase connector is also explicitly
**not_connected**. The missing authorization for MCP inspection is a
connected Supabase OAuth session with access to the intended project. This is
not evidence that a database password is missing: the pinned CLI migration
listing succeeded. Do not paste credentials in chat.

For a safe reconnect, configure the hosted MCP endpoint with the official
project scope and read-only option before authorizing it:

`https://mcp.supabase.com/mcp?project_ref=jlujbzfyobfskfepjkdt&read_only=true`

The repository `.mcp.json` is unscoped and is not proof that the Copilot
connector is authenticated or consuming that file. No configuration was
changed in this investigation.

**CLI safety note:** `supabase migration list` printed “Initialising login
role…” before connecting. It executed no migration SQL and this agent issued
no DDL/DML, but whether the CLI's temporary connection-role initialization
changes ephemeral database access metadata was not verified. Per the
read-only-only instruction, no further database query was attempted.

## 2. Migration reconciliation

### Current ledger result

The explicitly pinned CLI listing completed successfully:

- Local files: **116**
- Remote ledger entries matching local versions: **71**
- Local versions absent from the ledger: **45**
- Latest remote ledger version: **20261201140000**
- Missing versions older than that watermark: **41**
- Missing versions later than that watermark: **4**
- Duplicate 14-digit version prefixes: **0**
- Exact-content pairs under different version prefixes: **12**

Ledger presence is not proof that the local file's complete effect is present.
The last available catalog fingerprint is dated 2026-12-06, not refreshed in
this run. It found partial/present effects for many absent versions, as well
as missing or incompatible effects. There is **no migration classified
“already applied and verified”** and **no missing migration classified “safe
to apply.”**

The existing [migration reconciliation](../supabase/MIGRATION_RECONCILIATION.md)
contains the source-level object, dependency, data-effect, and risk review for
the 45 absent versions. The existing
[database object audit](../supabase/DATABASE_OBJECT_AUDIT.md) records the
last targeted remote fingerprints. The matrix below is exhaustive for the
current local file set; “unverified” is intentional where no exact remote
fingerprint exists.

| Version | Local migration filename | Ledger | Target-object evidence |
|---|---|---|---|
| 20260806074402 | 20260806074402_create_core_schema.sql | Absent | Partial/core effects observed; exact parity unverified |
| 20260810042844 | 20260810042844_rebrand_to_clothing_store.sql | Absent | Seed/settings effects may exist; row-level attribution unverified |
| 20260813034825 | 20260813034825_create_product_images_bucket.sql | Absent | Bucket/policy effects partly observed |
| 20260907042516 | 20260907042516_add_pos_erp_features.sql | Absent | ERP objects observed; exact parity unverified |
| 20260913041549 | 20260913041549_add_barcode_management.sql | Absent | Barcode objects observed; exact index/policy parity unverified |
| 20260917054040 | 20260917054040_enhance_product_management.sql | Absent | Units/variants observed; seed replay risks duplicate units |
| 20260918033021 | 20260918033021_create_stock_reconciliation.sql | Absent | Reconciliation objects observed; exact trigger/policy parity unverified |
| 20261001182330 | 20261001182330_fix_reconciliation_rls_policies.sql | Absent | Reconciliation policies/grants require exact comparison |
| 20261001185741 | 20261001185741_repair_customer_sales_transactions.sql | Absent | Related objects may exist; migration recalculates existing customer balances |
| 20261001190222 | 20261001190222_restrict_customer_financial_functions.sql | Absent | Function ACL effects not freshly fingerprinted |
| 20261003090642 | 20261003090642_add_purchase_expense_report_view.sql | Absent | Report view/index effects partly observed |
| 20261003091128 | 20261003091128_add_purchase_expense_report_summary.sql | Absent | Later report RPC signature observed; body/grants unverified |
| 20261004171822 | 20261004171822_add_discount_offer_management.sql | Absent | Offer objects may exist; policies/grants unverified |
| 20261004171859 | 20261004171859_extend_pos_sale_with_offer.sql | Absent | POS/offer effects may exist; function/ACL fingerprint missing |
| 20261004174028 | 20261004174028_add_product_level_discounts.sql | Absent | Discount history/RPC effects require function comparison |
| 20261005102547 | 20261005102547_add_purchase_sales_management.sql | Absent | Transaction RPCs exist in changed forms; do not replay |
| 20261024150000 | 20261024150000_create_tenant_auth_foundation.sql | Absent | Profiles/stores and later auth handler exist; trigger/schema contract differs |
| 20261024160000 | 20261024160000_implement_super_admin_approval.sql | Absent | Approval/signup logic superseded; old store schema assumptions |
| 20261024170000 | 20261024170000_add_store_tenant_isolation.sql | Absent | Unsafe hard-coded ownership migration; **blocked** |
| 20261024180000 | 20261024180000_add_subscription_management.sql | Absent | Subscription objects partly observed; exact functions unverified |
| 20261024190000 | 20261024190000_add_store_employee_permissions.sql | Absent | Membership/employee objects partly observed; signup contract conflicts |
| 20261025001500 | 20261025001500_fix_profiles_rls_recursion.sql | Absent | Later helpers/policies observed; attribution unknown |
| 20261025002000 | 20261025002000_repair_profiles_rls.sql | Absent | Profile helpers observed; dynamic policy replacement is high risk |
| 20261025003000 | 20261025003000_secure_profiles_rls.sql | Absent | Sensitive profile grants/policies need full comparison |
| 20261025004000 | 20261025004000_add_authenticated_profile_read.sql | Absent | Related profile RPC observed; exact body/ACL unverified |
| 20261025005000 | 20261025005000_add_authenticated_profile_lookup.sql | Absent | Related profile RPC observed; identity guard/ACL unverified |
| 20261025006000 | 20261025006000_repair_store_owner_approvals.sql | Absent | Approval objects changed later; old `stores.status` assumption |
| 20261025007000 | 20261025007000_show_all_pending_user_approvals.sql | Absent | RPC dependencies/schema need verification |
| 20261025008000 | 20261025008000_restore_active_subscription_check.sql | Absent | Function later replaced; exact state unknown |
| 20261025009000 | 20261025009000_reconcile_store_schema_and_subscriptions.sql | Absent | Related objects exist; destructive policy/constraint and auth preconditions |
| 20261026000000 | 20261026000000_fix_client_signup_profile_role.sql | Absent | Local draft only; source-specific effect not established |
| 20261027000000 | 20261027000000_repair_store_owner_approval_rpc.sql | Absent | Local draft only; source-specific effect not established |
| 20261028214950 | 20261028214950_restore_get_my_permissions.sql | Recorded | Ledger only; exact function body/ACL not fingerprinted |
| 20261028220108 | 20261028220108_list_and_create_signup_stores.sql | Recorded | Ledger only; exact function effects not fingerprinted |
| 20261028221340 | 20261028221340_enforce_store_data_isolation.sql | Recorded | Ledger only; exact policies/triggers not fingerprinted |
| 20261028221546 | 20261028221546_scope_store_image_writes.sql | Recorded | Ledger only; exact storage policies not fingerprinted |
| 20261028222307 | 20261028222307_grant_full_app_to_approved_store_users.sql | Recorded | Ledger only; effective grants not fingerprinted |
| 20261028222543 | 20261028222543_create_store_settings_defaults.sql | Recorded | Ledger only; seed/default effects not fingerprinted |
| 20261028223153 | 20261028223153_secure_customer_financial_refresh_access.sql | Recorded | Ledger only; function ACLs not fingerprinted |
| 20261028231356 | 20261028231356_enable_cashier_pos_accounts.sql | Recorded | Ledger only; exact permission effects not fingerprinted |
| 20261029010000 | 20261029010000_list_and_create_signup_stores.sql | Recorded | Ledger only; exact function effects not fingerprinted |
| 20261029020000 | 20261029020000_enforce_store_data_isolation.sql | Absent | Tenant columns/triggers/policies partly observed; exact parity unverified |
| 20261029030000 | 20261029030000_scope_store_image_writes.sql | Absent | Store-folder policies observed; anonymous read remains in prior fingerprint |
| 20261029040000 | 20261029040000_grant_full_app_to_approved_store_users.sql | Recorded | Ledger only; effective grants not fingerprinted |
| 20261029050000 | 20261029050000_create_store_settings_defaults.sql | Recorded | Ledger only; settings defaults not fingerprinted |
| 20261029060000 | 20261029060000_secure_customer_financial_refresh_access.sql | Recorded | Ledger only; function ACLs not fingerprinted |
| 20261029070000 | 20261029070000_enable_cashier_pos_accounts.sql | Recorded | Ledger only; exact permission effects not fingerprinted |
| 20261101000000 | 20261101000000_extend_purchase_expense_report_filters.sql | Absent | Summary signature observed; function body/grants unverified |
| 20261101190000 | 20261101190000_shorten_purchase_order_numbers.sql | Absent | Replacement behavior appears present; source guard expects old text and may abort |
| 20261101191000 | 20261101191000_default_product_min_stock_to_zero.sql | Absent | Target default change absent/incompatible; current default reported as 5 |
| 20261101200000 | 20261101200000_persist_sale_item_profit.sql | Absent | Columns/function/trigger observed; 36 completed items had null profit |
| 20261102183930 | 20261102183930_apply_store_settings_to_pos_sales.sql | Recorded | Ledger only; function behavior not fingerprinted |
| 20261102190257 | 20261102190257_add_optional_store_receipt_fields.sql | Recorded | Ledger only; column effects not fingerprinted |
| 20261102191046 | 20261102191046_shorten_invoice_numbers.sql | Recorded | Ledger only; function/constraint effects not fingerprinted |
| 20261102191148 | 20261102191148_make_short_invoice_numbers_unique.sql | Recorded | Ledger only; constraint/index effects not fingerprinted |
| 20261102191811 | 20261102191811_add_historical_receipt_snapshots.sql | Recorded | Ledger only; receipt snapshot parity not fingerprinted |
| 20261102192149 | 20261102192149_return_saved_sale_items.sql | Recorded | Ledger only; return RPC effects not fingerprinted |
| 20261102201105 | 20261102201105_fix_purchase_expense_report_summary.sql | Recorded | Ledger only; function replacement not fingerprinted |
| 20261103011000 | 20261103011000_add_historical_receipt_snapshots.sql | Absent | Snapshot columns/function refs observed; exact rewrite not verified |
| 20261103011500 | 20261103011500_return_saved_sale_items.sql | Recorded | Ledger only; return RPC effects not fingerprinted |
| 20261103021000 | 20261103021000_fix_purchase_expense_report_summary.sql | Recorded | Ledger only; function replacement not fingerprinted |
| 20261103215232 | 20261103215232_complete_sales_returns.sql | Recorded | Ledger only; return/stock/financial behavior not fingerprinted |
| 20261103220112 | 20261103220112_guard_sales_return_amounts.sql | Recorded | Ledger only; trigger/function parity not fingerprinted |
| 20261104130000 | 20261104130000_add_customer_store_mobile_uniqueness.sql | Recorded | Ledger only; uniqueness effects not fingerprinted |
| 20261106082429 | 20261106082429_invoice_customer_due_payments.sql | Recorded | Ledger only; payment RPC effects not fingerprinted |
| 20261106082532 | 20261106082532_validate_customer_invoice_payment.sql | Recorded | Ledger only; payment validation not fingerprinted |
| 20261106083017 | 20261106083017_scope_customer_payment_history.sql | Recorded | Ledger only; RLS/policy effects not fingerprinted |
| 20261106084115 | 20261106084115_index_customer_payment_invoice.sql | Recorded | Ledger only; index effects not fingerprinted |
| 20261106112000 | 20261106112000_shorten_sales_return_invoice.sql | Recorded | Ledger only; invoice changes not fingerprinted |
| 20261106112053 | 20261106112053_shorten_sales_return_invoice.sql | Recorded | Ledger only; exact duplicate-content pair; effects not fingerprinted |
| 20261106115324 | 20261106115324_add_customer_store_mobile_uniqueness.sql | Recorded | Ledger only; exact duplicate-content pair; effects not fingerprinted |
| 20261106183000 | 20261106183000_update_default_receipt_brand.sql | Recorded | Ledger only; default update not fingerprinted |
| 20261106183228 | 20261106183228_update_default_receipt_brand.sql | Recorded | Ledger only; exact duplicate-content pair; effects not fingerprinted |
| 20261107175840 | 20261107175840_scope_product_identifiers_per_store.sql | Recorded | Ledger only; uniqueness scope not fingerprinted |
| 20261110141344 | 20261110141344_enable_dashboard_realtime.sql | Recorded | Ledger only; publication effects not fingerprinted |
| 20261112115551 | 20261112115551_enable_employee_dashboard_realtime.sql | Recorded | Ledger only; publication effects not fingerprinted |
| 20261112181035 | 20261112181035_reject_invalid_product_names.sql | Recorded | Ledger only; exact duplicate-content pair; effects not fingerprinted |
| 20261112185626 | 20261112185626_fix_inventory_integrity.sql | Recorded | Ledger only; triggers/constraints not fingerprinted |
| 20261112185953 | 20261112185953_harden_trigger_function_privileges.sql | Recorded | Ledger only; function ACL effects not fingerprinted |
| 20261112190101 | 20261112190101_match_product_name_validation.sql | Recorded | Ledger only; validation function parity not fingerprinted |
| 20261113000000 | 20261113000000_reject_invalid_product_names.sql | Recorded | Ledger only; exact duplicate-content pair; effects not fingerprinted |
| 20261114085637 | 20261114085637_add_dashboard_inventory_totals.sql | Recorded | Ledger only; RPC body/ACL not fingerprinted |
| 20261114092206 | 20261114092206_refresh_dashboard_after_stock_reconciliation.sql | Recorded | Ledger only; trigger/RPC behavior not fingerprinted |
| 20261114101012 | 20261114101012_complete_inventory_management.sql | Recorded | Ledger only; inventory functions/constraints not fingerprinted |
| 20261114101145 | 20261114101145_harden_inventory_trigger_and_indexes.sql | Recorded | Ledger only; trigger/index effects not fingerprinted |
| 20261114182400 | 20261114182400_dynamic_store_employee_rbac.sql | Recorded | Ledger only; dynamic grants/policies not fingerprinted |
| 20261114182614 | 20261114182614_restore_stock_adjustment_history_rpcs.sql | Recorded | Ledger only; RPC definitions/ACLs not fingerprinted |
| 20261114182800 | 20261114182800_normalize_stock_adjustment_reasons.sql | Recorded | Ledger only; reason constraints not fingerprinted |
| 20261114182930 | 20261114182930_reload_stock_history_schema_cache.sql | Recorded | Ledger only; notification effect not fingerprinted |
| 20261114183812 | 20261114183812_stock_adjustment_atomic_schema.sql | Recorded | Ledger only; function/schema effects not fingerprinted |
| 20261114183829 | 20261114183829_record_stock_reconciliation_rpc.sql | Recorded | Ledger only; RPC/ACL not fingerprinted |
| 20261114184310 | 20261114184310_stock_adjustment_atomic_logger.sql | Recorded | Ledger only; logger function/trigger not fingerprinted |
| 20261114184353 | 20261114184353_apply_stock_adjustment_atomic.sql | Recorded | Ledger only; exact duplicate-content pair; effects not fingerprinted |
| 20261114184415 | 20261114184415_perform_stock_adjustment_rpc.sql | Recorded | Ledger only; RPC/ACL not fingerprinted |
| 20261114184425 | 20261114184425_stock_adjustment_compatibility_rpcs.sql | Recorded | Ledger only; RPC overloads not fingerprinted |
| 20261114184528 | 20261114184528_apply_stock_adjustment_atomic.sql | Recorded | Ledger only; exact duplicate-content pair; effects not fingerprinted |
| 20261114184545 | 20261114184545_stock_weighted_average_cost.sql | Recorded | Ledger only; cost trigger/function not fingerprinted |
| 20261114184607 | 20261114184607_stock_change_audit_triggers.sql | Recorded | Ledger only; audit triggers not fingerprinted |
| 20261114184952 | 20261114184952_stock_adjustment_reason_constraints.sql | Recorded | Ledger only; check constraints not fingerprinted |
| 20261114185250 | 20261114185250_validate_stock_adjustment_constraints.sql | Recorded | Ledger only; validation state not fingerprinted |
| 20261116105217 | 20261116105217_apply_stock_reconciliation_immediately.sql | Recorded | Ledger only; reconciliation RPC body/ACL not fingerprinted |
| 20261116110447 | 20261116110447_add_pos_sale_idempotency.sql | Recorded | Ledger only; idempotency index/RPC not fingerprinted |
| 20261116113150 | 20261116113150_revoke_legacy_pos_sale_rpcs.sql | Recorded | Ledger only; effective function grants not fingerprinted |
| 20261116195550 | 20261116195550_fix_employee_invitation_store_scope.sql | Recorded | Ledger only; invitation/RLS behavior not fingerprinted |
| 20261122015900 | 20261122015900_allow_pos_employees_to_read_store_settings.sql | Recorded | Ledger only; policy/grant effects not fingerprinted |
| 20261122142000 | 20261122142000_skip_empty_stock_reconciliation_counts.sql | Recorded | Ledger only; reconciliation RPC behavior not fingerprinted |
| 20261123212705 | 20261123212705_numeric_sales_return_invoice_numbers.sql | Recorded | Ledger only; return invoice constraints/RPC not fingerprinted |
| 20261123221656 | 20261123221656_add_supplier_due_payment_rpc.sql | Recorded | Ledger only; payment RPC/ACL not fingerprinted |
| 20261125084826 | 20261125084826_supplier_purchase_return_financials.sql | Absent | Return function and policies observed; exact function parity unverified |
| 20261125094929 | 20261125094929_complete_expense_management.sql | Recorded | Ledger only; expense functions/policies not fingerprinted |
| 20261127000000 | 20261127000000_guard_purchase_financial_amounts.sql | Absent | Guard function/trigger absent in last targeted fingerprint |
| 20261201140000 | 20261201140000_snapshot_purchase_item_product_identity.sql | Recorded | Ledger only; snapshot columns/trigger parity not fingerprinted |
| 20261201140100 | 20261201140100_prevent_supplier_delete_with_history.sql | Absent | Guard function/trigger absent in last targeted fingerprint |
| 20261201150000 | 20261201150000_add_store_branches_and_branch_inventory.sql | Absent | Branch schema absent; would backfill existing transaction/inventory rows |
| 20261201151000 | 20261201151000_add_branch_aware_transaction_rpcs.sql | Absent | Branch schema/setter dependency absent |
| 20261202165700 | 20261202165700_fix_active_inventory_summary.sql | Absent | `get_dashboard_inventory_summary()` absent in last targeted fingerprint |

### Required category disposition

These categories overlap where a version is both historically conflicting and
high-risk.

1. **Already applied and verified — 0.** The 71 remote ledger entries are
   recorded, but no complete source/effect fingerprints establish the exact
   local migration effects.
2. **Missing and safe to apply — 0.** No missing migration passed baseline,
   dependency, data-impact, security, and staging verification.
3. **Missing but database changes may already exist — 37.** Partial or related
   object effects were seen in the 2026-12-06 catalog snapshot; see the
   per-version evidence above and the linked source audit. Do not replay.
4. **Conflicting migration history — 12 duplicate-content pairs**, with both
   version IDs in the remote ledger; plus 41 absent versions older than the
   latest remote watermark. No duplicate 14-digit versions were found.
5. **Destructive/high-risk —** `20261024170000` (hard-coded ownership
   backfill, force-NOT-NULL, dynamic policy replacement); `20261001185741`
   (recomputes existing customer financial totals); `20260810042844` (updates
   settings and seeds catalog/products); `20260917054040` (seeds global
   units); `20261025002000` and `20261025009000` (dynamic policy/constraint
   changes); `20261201150000` (branch IDs and inventory backfill); and
   SECURITY DEFINER POS/purchase/return/report migrations that replace
   transaction logic or grants. No DROP TABLE, DROP COLUMN, TRUNCATE, or
   executable `DELETE FROM` was found in the prior 116-file static scan;
   policy/trigger drops, grants, backfills, and FK cascades still carry
   substantial risk.
6. **Requires manual investigation — all 71 recorded versions**, all 8
   missing versions whose expected effect was absent/incompatible in the
   latest targeted fingerprint, and any partial version before a disposition
   is made.

Eight missing versions with no matching intended effect in the last targeted
fingerprint (or known only as local draft) are:

- `20261026000000_fix_client_signup_profile_role.sql`
- `20261027000000_repair_store_owner_approval_rpc.sql`
- `20261101191000_default_product_min_stock_to_zero.sql`
- `20261127000000_guard_purchase_financial_amounts.sql`
- `20261201140100_prevent_supplier_delete_with_history.sql`
- `20261201150000_add_store_branches_and_branch_inventory.sql`
- `20261201151000_add_branch_aware_transaction_rpcs.sql`
- `20261202165700_fix_active_inventory_summary.sql`

“Effect absent” means only that the expected object/effect was not found in
the cited targeted snapshot; it is not permission to apply the file.

### Duplicate-content pairs

The local SHA-256 scan found these 12 exact-content pairs with different
version prefixes. The prior ledger evidence lists both versions of each pair
as recorded remotely; this is a history conflict requiring provenance review,
not a reason to delete or renumber either file:

| Earlier version/file | Later version/file |
|---|---|
| `20261028220108_list_and_create_signup_stores.sql` | `20261029010000_list_and_create_signup_stores.sql` |
| `20261028222307_grant_full_app_to_approved_store_users.sql` | `20261029040000_grant_full_app_to_approved_store_users.sql` |
| `20261028222543_create_store_settings_defaults.sql` | `20261029050000_create_store_settings_defaults.sql` |
| `20261028223153_secure_customer_financial_refresh_access.sql` | `20261029060000_secure_customer_financial_refresh_access.sql` |
| `20261028231356_enable_cashier_pos_accounts.sql` | `20261029070000_enable_cashier_pos_accounts.sql` |
| `20261102192149_return_saved_sale_items.sql` | `20261103011500_return_saved_sale_items.sql` |
| `20261102201105_fix_purchase_expense_report_summary.sql` | `20261103021000_fix_purchase_expense_report_summary.sql` |
| `20261104130000_add_customer_store_mobile_uniqueness.sql` | `20261106115324_add_customer_store_mobile_uniqueness.sql` |
| `20261106112000_shorten_sales_return_invoice.sql` | `20261106112053_shorten_sales_return_invoice.sql` |
| `20261106183000_update_default_receipt_brand.sql` | `20261106183228_update_default_receipt_brand.sql` |
| `20261112181035_reject_invalid_product_names.sql` | `20261113000000_reject_invalid_product_names.sql` |
| `20261114184353_apply_stock_adjustment_atomic.sql` | `20261114184528_apply_stock_adjustment_atomic.sql` |

## 3. HTTP 400 investigation

### What the available browser evidence contains

- The earlier shared-page log recorded a generic console message:
  “Failed to load resource: the server responded with a status of 400 ()”.
  It did not retain the URL, request ID, response headers, or response body.
- The currently available page history shows repeated `requestFailed` events
  for these requests to the confirmed project REST host:
  - `HEAD /rest/v1/customers?select=id`
  - `HEAD /rest/v1/suppliers?select=id`
  - `HEAD /rest/v1/sales?select=id&status=eq.completed`
- Those events report `net::ERR_ABORTED`, not HTTP 400. They contain no response
  status/body and cannot be identified as the earlier 400.
- Source lines in `app/admin/dashboard/page.tsx` issue these as exact-count
  HEAD queries. They have no request body. Their query parameters are valid
  PostgREST count queries in the source; the available evidence does not
  establish whether any of them caused the generic 400.
- The dashboard also calls `get_my_permissions`, `get_sales_return_report`,
  `get_dashboard_inventory_totals`, and `get_sales_profit_summary`; no
  response status/body for those calls is present in the available log.

**Root cause: NOT TESTED / unconfirmed.** The actual HTTP 400 request and
response payload are not available in the shared browser evidence. No
unsupported missing-RPC or invalid-parameter diagnosis is made. Do not change
queries or database functions speculatively. The next safe step is a
user-approved capture of one naturally occurring request in browser DevTools
Network, recording method, URL, status, sanitized response body, and the
associated UI action. Do not copy Authorization/API-key headers or customer
data.

## 4. Recommended migration recovery plan

1. Connect the Supabase MCP integration using OAuth, scoped to only
   `jlujbzfyobfskfepjkdt` and read-only mode. Verify the tool itself reports
   the intended project before querying.
2. Use a database role whose transaction is enforced read-only. Capture
   migration history, object fingerprints, function definitions/ACLs,
   triggers, RLS policies, grants, constraints, and publication membership.
   Do not use a write-capable `postgres` session for catalog review.
3. Reconcile all 116 local files to the ledger, deployment records, and exact
   object/data fingerprints. Resolve the 12 duplicate-content pairs and 41
   out-of-order gaps without editing, deleting, renaming, or marking history.
4. Keep `20261024170000` excluded. Resolve authoritative ownership/unit
   mappings and business decisions. Do not assign unmapped rows or force
   `store_id`/`unit_id` constraints.
5. Do not execute a candidate migration on production. After complete
   reconciliation, prepare a reviewed forward-only design and rehearse it in
   disposable staging with synthetic data, expected row counts, rollback/
   recovery evidence, RLS role tests, and POS workflow tests.
6. Obtain explicit owner approval and confirmed recoverable backup before any
   separately authorized production write. No migration is approved by this
   report.

## 5. GitHub status and preserved work

- Current branch: `main`.
- Current local `HEAD`: `d9e55cc704409eab73b2f2cbb9da5ef5508b7dcd`.
- `origin/main`: same commit; branch divergence: `0 / 0`.
- No commit, push, merge, or rebase was performed.
- Existing user changes were preserved:
  - Modified `supabase/UNITS_STORE_OWNERSHIP_PLAN.md`
  - Untracked `supabase/OWNERSHIP_DECISION_REQUIRED.md`
  - Untracked `supabase/UNIT_PRODUCT_OWNERSHIP_MAPPING.md`
  - Prior audit report and local role-type fix

## 6. Required authorization and exact next actions

### Missing access

- **Copilot Supabase connector OAuth:** not connected. Authorize the connector
  for the correct owner account and exact project; use a project-scoped
  read-only MCP URL. Do not provide keys/passwords in chat.
- **Database catalog inspection:** no fresh read-only SQL fingerprint was
  obtained. The CLI migration listing was sufficient to read ledger versions,
  not to fingerprint schema/function/policy effects. Because the CLI announced
  temporary login-role initialization, no further database operation was
  attempted.
- **HTTP 400 response evidence:** no request/response record is available;
  collect a single sanitized network entry only with approval for browser
  inspection.
- **Migration recovery:** complete per-version provenance, ownership mapping,
  staging, and recovery evidence remain prerequisites; do not run `db push`,
  `--include-all`, reset, history repair, or SQL migrations.

### Next actions

1. Enable/authenticate the Supabase MCP connector and restrict it to
   `jlujbzfyobfskfepjkdt` in read-only mode.
2. Confirm a strict read-only DB role and staging/recovery evidence. Stop if
   the connector offers only write-capable access.
3. Capture the generic 400 in browser Network tools; provide only the
   sanitized URL, method, status, and response error text.
4. Re-run the per-migration schema/object comparison using that evidence;
   update statuses without changing migration history.
5. Preserve all existing local files and re-check `git status` before any
   later work.

## Final disposition

- **PASS** — Correct project ref/URL, authenticated CLI migration listing,
  current branch, and remote synchronization verified.
- **BLOCKED** — Supabase MCP OAuth connection is absent; the MCP startup route
  returns a host-level 404.
- **NOT TESTED** — Exact HTTP 400 request/response and full live schema
  fingerprints.
- **NO-GO** — No migration is approved for application; production database
  writes and deployment remain blocked.
- **PASS** — No migration SQL, DDL/DML, history repair, commit, or push was
  intentionally performed. No changes were made to the other Supabase
  project.
