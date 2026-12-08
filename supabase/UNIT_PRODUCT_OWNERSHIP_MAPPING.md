# Unit and Product Ownership Mapping

**Target:** Supabase project `jlujbzfyobfskfepjkdt` only
**Evidence date:** 2026-12-06
**Status:** Owner-approved interim disposition: retain unowned rows and keep
legacy `pcs`; no store mappings or database rows changed
**Migration status:** NO-GO

## Executive result

The production database contains 16 unit rows and 28 product rows with
`store_id IS NULL`. No affected record has a defensible proposed store ID.
No ownership is classified as verified.

The product/category/brand links and historical transaction references were
checked. For the 28 products:

- All linked category and brand rows also have `store_id IS NULL`.
- Thirteen products have references in barcode, sale, purchase, stock
  movement, or stock reconciliation tables. Every child and parent transaction
  row found has `store_id IS NULL`.
- Fifteen products have no rows in the checked product-reference history.
- No matching `purchase_items.product_id_snapshot` reference was found.
- No matching product variant, return-item, stock-adjustment, or customer
  discount history reference was found.

The data therefore establishes that the products are referenced by global or
unowned records, not which store owns them. Keep all 44 rows unchanged and
unowned until an authoritative source or explicit owner decision is provided.

## Evidence and classification rules

| Classification | Rule |
|---|---|
| Verified ownership | A direct, consistent store assignment or an enforceable same-store relationship establishes the owning store. None of the 44 records meets this rule. |
| Candidate evidence | A product is referenced by other rows, but those rows do not carry a store ID or point to global rows. This can establish usage, not ownership. |
| Manual decision required | No reliable store ID can be inferred. Retain the current NULL owner. |

The live `products` table has no `unit_id` column and no FK to `units`.
`products.unit` is free text. `units` has `id`, `name`, `short_name`, and
`store_id`, but no code field that could establish a stable product-to-unit
relationship. Unit-name equality is not treated as ownership evidence.

The connector was used only for SELECT queries. It runs as `postgres` with
`transaction_read_only=off`; this is not an enforced read-only role. No
database write, migration, or history repair was executed.

## Unowned units

Every listed row currently has `store_id = NULL`, `status = active`, and no
verified product FK. The pairs were created on 2026-10-12 and 2026-10-24.
Their timestamps are consistent with repeated execution of the local default
unit seed, but do not identify a store.

| Record ID | Record name / short name | Current owner | Existing relationship evidence | Proposed store ID | Confidence |
|---|---|---|---|---|---|
| `4adbdbe6-b8ec-4cd0-8e88-db3ee1d0f954` | Box / Box | NULL | Duplicate seed label; created 2026-10-24. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `d7e767b2-8b84-4a2b-a0f2-fecadf443e17` | Box / Box | NULL | Duplicate seed label; created 2026-10-12. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `0498ae2b-6fee-4ea6-bd18-d2c6e70d315b` | Dozen / Dozen | NULL | Duplicate seed label; created 2026-10-12. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `58d214eb-252c-42da-9533-27f4539a71ae` | Dozen / Dozen | NULL | Duplicate seed label; created 2026-10-24. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `371a1cc4-bead-485b-99d6-8c9f8b1293e4` | Gram / Gram | NULL | Duplicate seed label; created 2026-10-24. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `aaeb4d00-151c-42e5-b9a0-4dd56adfa7eb` | Gram / Gram | NULL | Duplicate seed label; created 2026-10-12. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `a5fa1498-03f4-4fd4-82ce-c092f42074b6` | Kilogram / Kg | NULL | Duplicate seed label; created 2026-10-12. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `df2b14ce-cd6b-4a31-97c7-6ca833fccebb` | Kilogram / Kg | NULL | Duplicate seed label; created 2026-10-24. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `4031ed71-faee-434b-ae87-93f6d1a48e37` | Liter / Liter | NULL | Duplicate seed label; created 2026-10-24. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `d0a28353-f0a4-42d4-b5de-74f3f75640de` | Liter / Liter | NULL | Duplicate seed label; created 2026-10-12. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `c776618f-897c-4b80-bd6c-3c5541becdf0` | Meter / Meter | NULL | Duplicate seed label; created 2026-10-12. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `e7518cf0-4775-401a-b8f9-635d34fb76bd` | Meter / Meter | NULL | Duplicate seed label; created 2026-10-24. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `49b69430-f702-47ad-a639-2f29e459763c` | Pack / Pack | NULL | Duplicate seed label; created 2026-10-12. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `8a0f19e4-9441-46d2-bd45-a35adfdeffef` | Pack / Pack | NULL | Duplicate seed label; created 2026-10-24. No `products.unit_id` FK or store-bearing reference. | None; retain NULL | No reliable candidate |
| `1581a76e-9b87-406e-8c03-b3fc7372c76f` | Piece / Pc(s) | NULL | Duplicate Piece unit; created 2026-10-12. Products store text, not this unit ID. | None; retain NULL | No reliable candidate |
| `e7ca6780-120a-4e48-b2fc-d127012be750` | Piece / Pc(s) | NULL | Duplicate Piece unit; created 2026-10-24. Products store text, not this unit ID. | None; retain NULL | No reliable candidate |

### Unit seed and ownership evidence

The local migration
[`20260917054040_enhance_product_management.sql`](./migrations/20260917054040_enhance_product_management.sql)
inserts eight default units without a `store_id`. The live table contains two
rows for each default label. It has no uniqueness constraint on the labels,
and `ON CONFLICT DO NOTHING` in that seed is not proof of distinct store
ownership. Do not select one ID per duplicate pair or assign one copy to a
store from its timestamp.

## Unowned products

All rows below currently have `store_id = NULL` and `unit = 'pcs'`. Their
`created_at` values are the same timestamp.
`category/brand` names are the rows referenced by the product's current
foreign keys; every linked category and brand has `store_id = NULL`.

The proposed store for every row is **none**; retain `store_id = NULL`.
For products with history, the counts in the evidence column are row counts
from the named tables. Every child and joined parent transaction row found
had `store_id = NULL`, so these references do not identify an owner.

| Record ID | Record name / SKU | Current owner | Existing relationship evidence | Proposed store ID | Confidence |
|---|---|---|---|---|---|
| `64ccb0f3-d035-42c6-9aab-04849b1042e6` | Ankle Socks Pack 3 / AC-003 | NULL | Category Accessories and brand Easy are global (`store_id NULL`); 6 sale items, 1 barcode row, 19 stock movements, 2 stock reconciliations; all related store IDs NULL. | None; retain NULL | Low; references have no owner |
| `aca988fe-5cde-4d43-8daa-0e1de87b7414` | Blazer / JK-002 | NULL | Jackets / Raymond are global; 1 purchase item, 1 sale item, 2 stock movements; child and parent store IDs NULL. | None; retain NULL | Low; references have no owner |
| `f1886d00-916e-4754-90e7-8f096c2cf2f2` | Bomber Jacket / JK-003 | NULL | Jackets / Cats Eye are global; 1 purchase item, 4 sale items, 5 stock movements; child and parent store IDs NULL. | None; retain NULL | Low; references have no owner |
| `64c7c6ec-28ce-4dc9-9bd5-919ac8cc88ef` | Casual Cargo Pants / PT-003 | NULL | Pants / Easy are global; 1 sale item and 1 stock movement; all related store IDs NULL. | None; retain NULL | Low; references have no owner |
| `fe4a870d-44eb-4066-b9b9-3b921b53c898` | Casual Cotton Shirt / SH-001 | NULL | Shirts / Aarong are global; 2 sale items and 2 stock movements; all related store IDs NULL. | None; retain NULL | Low; references have no owner |
| `561fe833-d256-4fcc-8631-8539963d4029` | Casual Panjabi / PJ-004 | NULL | Panjabi / Easy are global; 1 purchase item and 1 stock movement; child and parent store IDs NULL. | None; retain NULL | Low; references have no owner |
| `64120bb2-a84b-4b61-a50b-79e1f4df8afc` | Classic Polo T-Shirt / TS-001 | NULL | T-Shirts / Aarong are global; 1 purchase item, 2 barcode rows, 1 stock movement; related store IDs NULL. | None; retain NULL | Low; references have no owner |
| `064b68ee-e976-41cb-9932-93bb46fc31ca` | Cotton Cap / AC-002 | NULL | Accessories / Cats Eye are global; 2 sale items, 1 barcode row, 2 stock movements; related store IDs NULL. | None; retain NULL | Low; references have no owner |
| `4b132a9c-e993-4fcb-9bed-e84fc1e74374` | Cotton Panjabi / PJ-001 | NULL | Panjabi / Aarong are global; 1 purchase item, 1 barcode row, 1 stock movement; related store IDs NULL. | None; retain NULL | Low; references have no owner |
| `7af7bcf9-d43f-4974-8a4b-bce8b52fac59` | Crew Neck Sweatshirt / HD-003 | NULL | Hoodies / Easy are global; 2 sale items and 2 stock movements; all related store IDs NULL. | None; retain NULL | Low; references have no owner |
| `31b7a594-173b-4883-a173-496a0e9495e3` | Denim Jacket / JK-001 | NULL | Jackets / Levis are global; 1 sale item and 1 stock movement; all related store IDs NULL. | None; retain NULL | Low; references have no owner |
| `eaaff1bb-c436-4ec4-847e-8c6fd2931a0d` | Embroidered Panjabi / PJ-003 | NULL | Panjabi / Yellow are global; 1 sale item and 1 stock movement; all related store IDs NULL. | None; retain NULL | Low; references have no owner |
| `80f81676-4963-4572-80f5-f3ec7c5c45fe` | Formal Dress Pants / PT-002 | NULL | Pants / Raymond are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `05b0be9d-ca8e-4eb5-a1e8-545f0295be58` | Formal Oxford Shirt / SH-002 | NULL | Shirts / Raymond are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `722cbb08-1c6c-4372-be2b-15b6488dee3d` | Graphic Print T-Shirt / TS-002 | NULL | T-Shirts / Cats Eye are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `552582fa-94b2-4852-acdf-ced36a2d28e3` | Leather Belt / AC-001 | NULL | Accessories / Raymond are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `24dccfb5-1426-4e8a-b5c4-d5bb3697db2e` | Linen Casual Shirt / SH-004 | NULL | Shirts / Easy are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `e5255ff9-ffab-43f5-9115-0ddc3d4f216b` | Pullover Hoodie / HD-001 | NULL | Hoodies / Cats Eye are global; 1 sale item and 1 stock movement; all related store IDs NULL. | None; retain NULL | Low; references have no owner |
| `7d61148e-4135-43d7-a9d3-fb943e9586ab` | Silk Panjabi / PJ-002 | NULL | Panjabi / Aarong are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `49118030-1bde-41d0-af16-a7d0c97410b1` | Skinny Jeans / JN-003 | NULL | Jeans / Cats Eye are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `f4eebedd-f2ab-4ac7-a3e1-1d734046473e` | Slim Fit Chino Pants / PT-001 | NULL | Pants / Yellow are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `ed5867ad-cb7f-49e6-a65f-29a05122a573` | Slim Fit Dress Shirt / SH-003 | NULL | Shirts / Yellow are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `fae1f332-e04f-43af-baab-e4003c1f017e` | Slim Fit Jeans / JN-001 | NULL | Jeans / Levis are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `1d176636-2080-43ef-95a7-95eee0c9e9d4` | Straight Fit Jeans / JN-002 | NULL | Jeans / Levis are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `be88f70a-11ec-4888-8367-efb91c6b5632` | Striped Polo Shirt / TS-004 | NULL | T-Shirts / Yellow are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `96c79ccf-f166-4e6a-8728-362a2977761b` | V-Neck T-Shirt / TS-003 | NULL | T-Shirts / Easy are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `9ad51c5e-973a-48cc-96fe-aa549d26baf5` | Wrist Watch / AC-004 | NULL | Accessories / Cats Eye are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |
| `77d55705-4264-4c8b-be59-f76ecd977d8d` | Zip-Up Hoodie / HD-002 | NULL | Hoodies / Yellow are global; no matching transaction or product-history references found. | None; retain NULL | None; manual decision |

### Product seed provenance

All 28 live product names and SKUs match the seed rows in local
[`20260810042844_rebrand_to_clothing_store.sql`](./migrations/20260810042844_rebrand_to_clothing_store.sql).
That migration inserts them with the literal unit `pcs`; its INSERT omits
`store_id`. This is strong evidence that the rows originated from the global
seed, but it does not identify a store owner.

## `pcs` and historical unit references

- The 28 affected products store the text `pcs`; no `units.name` or
  `units.short_name` equals `pcs`. The two unowned Piece rows use `Pc(s)`.
- Among owned products, `pc(s)` appears across 10 stores and `ps` across 2
  stores. Other observed product unit strings include `p` and `s`.
- Historical `stock_adjustments.unit` contains `pc(s)` across 7 stores, plus
  `p`, `ps`, `s`, and `set`. No `pcs` history was found. No adjustment rows
  reference the 28 affected product IDs.
- `sale_items`, `purchase_items`, return-item, stock-movement, and
  stock-reconciliation tables do not store a unit snapshot. `stock_adjustments`
  is the only checked transaction/history table with a `unit` text column.
- The application stores `products.unit` as text, defaults product forms to
  `Pc(s)`, and CSV import maps unknown units to `Pc(s)`. That behavior is not
  proof that the legacy `pcs` rows should be rewritten; it may conceal an
  ambiguous input.

No product-to-unit mapping is recommended. Preserve `unit='pcs'` and keep any
future `unit_id` nullable until an authorized owner decides the intended
semantics and the correct store-specific unit row.

## Safe disposition

1. Keep all 16 units and 28 products unchanged; do not assign an arbitrary
   store, merge duplicate unit rows, or delete records.
2. Leave every proposed `store_id` as NULL unless an authoritative,
   record-specific source supports a mapping or the owner explicitly approves
   one.
3. Keep `pcs` as legacy text for now. Do not map it to either duplicate
   `Piece / Pc(s)` row by label, creation date, or seed order.
4. See [OWNERSHIP_DECISION_REQUIRED.md](./OWNERSHIP_DECISION_REQUIRED.md) for
   the decisions and evidence needed before a future migration can be
   designed.
