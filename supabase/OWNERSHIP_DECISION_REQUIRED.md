# Ownership Decisions Required

**Target:** Supabase project `jlujbzfyobfskfepjkdt` only
**Status:** Interim disposition approved; ownership mappings remain unresolved
**Database changes:** None. No migrations, repairs, or writes were executed.

See [UNIT_PRODUCT_OWNERSHIP_MAPPING.md](./UNIT_PRODUCT_OWNERSHIP_MAPPING.md)
for all 16 unit IDs, all 28 product IDs, names, transaction evidence, and
per-record proposed store/confidence fields.

## Findings

No affected record has verified store ownership. The current relationships do
not identify a target store:

- All 16 units and 28 products have `store_id = NULL`.
- The 28 products' category and brand rows are also global (`store_id = NULL`).
- Thirteen products have historical transaction references, but every
  referenced child and parent row has `store_id = NULL`.
- Fifteen products have no matching transaction-history references in the
  checked tables.
- There is no `products.unit_id` FK. Transaction tables do not preserve unit
  snapshots; only `stock_adjustments.unit` does, and no stock adjustment
  references these 28 products.
- The 28 product rows match the local global seed migration, which sets
  `unit='pcs'` and omits `store_id`. The unit seed likewise omits `store_id`;
  matching seed labels and timestamps are not ownership evidence.

No proposed store ID is supplied by this report. All 44 records must remain
unowned unless a source-backed per-record mapping is approved.

The owner approved the safe interim disposition: keep all 16 units and 28
products unowned, and preserve legacy `pcs` text unchanged. No per-record
store mapping or `unit_id` mapping was supplied or approved. This decision
does not authorize any database change.

## Decisions required

| Decision | Required owner input | Safe interim disposition |
|---|---|---|
| Ownership of 16 units | If assigning later, provide an authoritative source for each unit ID's store ID. | Owner approved keeping every `store_id` NULL. Do not choose a row based on duplicate label or creation date. |
| Ownership of 28 products | If assigning later, provide an authoritative store source for each product (for example a source inventory/import record or a verified store-owned document). Transaction rows in the current DB do not carry usable store IDs. | Owner approved keeping every `store_id` NULL. Do not infer from category, brand, product name, SKU, or transaction counts. |
| Meaning of `pcs` | For any future normalization, confirm whether this legacy value means an individual piece, a pack, or another business unit. | Owner approved preserving text `pcs`; do not rewrite it or set `unit_id`. |
| Specific Piece unit row | If `pcs` means a piece, identify the approved unit UUID for each product's store. Two unowned `Piece / Pc(s)` rows exist and neither has product references. | Do not map to either UUID automatically. |
| Duplicate unit pairs | Decide whether each duplicate pair belongs to separate stores or whether same-store duplicates should be retained as separate historical catalog rows/aliases. | Preserve both rows. Do not merge, delete, rename, or deactivate either. |
| Future ownership mapping | If the owner later wants rows assigned, provide source-backed per-record mappings and approve a separate change plan. | Keep NULL and inaccessible to tenant-scoped users; do not backfill by default. |

The three cashier profile/store links are not part of this decision: all three
have matching `store_memberships` rows. Do not change cashier membership or
profile ownership.

## Mapping submission format

Provide a source-backed mapping file or owner-approved table with one row per
record. Leave the store field empty only when explicitly choosing to retain
the record as unowned.

```csv
entity_type,record_id,approved_store_id,approved_unit_id,decision,source_reference,approved_by
unit,<unit-uuid>,<store-uuid>,,assign,source-record,owner
product,<product-uuid>,<store-uuid>,<unit-uuid>,assign,source-record,owner
product,<product-uuid>,,,keep_unowned,reason,owner
```

For products, include an `approved_unit_id` only after deciding the meaning of
`pcs` and verifying that the unit belongs to the same approved store. Do not
include passwords, API keys, or other credentials in the mapping file.

## Approval gate

After receiving a complete mapping and unit decision, the next step is to
validate row coverage, store existence, same-store relationships, duplicate
unit handling, and application compatibility. This report does not authorize
production DDL/DML, migration execution, migration-history repair, or a
non-null constraint. The broader migration audit and staging gates still
apply.

**Migration status remains NO-GO. The interim disposition is approved, but
ownership assignments remain blocked pending authoritative per-record
evidence and separate approval.**
