# NioPOS Migration Execution Plan

**Status: NO-GO. This plan authorizes no production write.**
**Only permitted target:** `jlujbzfyobfskfepjkdt`.
**Branch:** `main`.
**Reset, `--include-all`, blind history repair, and data deletion are prohibited.**

## Current state

- 116 timestamped local migrations.
- 71 versions shown as remote in the CLI migration list; 45 absent.
- Latest ledger version: `20261201140000`.
- 41 missing versions precede that watermark; four follow it.
- The target has live data and tenant schema. The CLI history does not prove
  which SQL source created current objects or whether effects are complete.
- No migration was executed and no migration history was modified.
- A complete catalog refresh is blocked because CLI temporary-role password
  authentication failed. `SUPABASE_DB_PASSWORD` is absent from checked
  process/user/machine env and dotenv files; SecretManagement is unavailable.
  Supabase MCP initialization returned HTTP 404. Use the secure prompt
  procedure in [DATABASE_OBJECT_AUDIT.md](./DATABASE_OBJECT_AUDIT.md), or an
  authorized read-only connection. No Production execution is recommended.

See [DATABASE_OBJECT_AUDIT.md](./DATABASE_OBJECT_AUDIT.md) for all 45 exact
versions, source effects, dependencies, and current fingerprints.

## Do not execute now

Do not run:

- `supabase db push` (including a normal push that would apply pending files);
- `supabase db push --include-all`;
- `supabase migration repair`;
- `supabase db reset`;
- direct DDL/DML, a SQL-editor backfill, or write-capable application RPCs.

The standard push is blocked by out-of-order versions. `--include-all` would
make legacy gaps eligible, including migrations that seed/overwrite data,
replace financial/auth functions, change security grants, or fail hard-coded
preconditions. Repairing the ledger without exact effect evidence fabricates
history.

## Reconciliation strategy

For each of 116 versions, record:

1. Local filename, version, checksum, source statements, dependency list, and
   whether it is one of the 12 exact-content duplicate pairs.
2. Remote ledger presence and any deployment/SQL-editor/CI evidence.
3. Full expected live effects: objects, definitions, grants, policies,
   triggers, row effects, and application contract.
4. Classification: **verified equivalent**, **absent**, **partial**,
   **drifted**, **superseded**, or **unsafe/incompatible**.
5. Proposed disposition, validator, reviewer, and evidence link.

Do not set a version to “applied” solely because a table/function exists.
For a version proven wholly equivalent, document the exact source-to-live
comparison and only then consider a version-specific history correction under
separate approval. For partial/drifted versions, preserve the old file and
design an explicit forward fix. For unsafe/superseded versions, do not replay;
preserve their IDs and replace required behavior through new forward
migrations after compatibility review.

## Hard dependency and risk gates

| Gate | Required result before proceeding | Stop condition |
|---|---|---|
| Target identity | Every command explicitly uses `jlujbzfyobfskfepjkdt`; no other project ref in shell/config/CI. | Any ambiguity or ref mismatch. |
| Database access | Authorized read-only SQL/catalog role can capture all required definitions. Configure the password through the secure prompt or an approved secret manager; do not request secrets in chat. | CLI temp-role authentication still fails or role visibility is incomplete. |
| Ledger/effect baseline | Reconcile all 116 local versions, 71 recorded versions and 45 missing versions; capture deployment evidence and complete effect fingerprints. | Any partial migration, unexplained difference, or unsupported “applied” claim. |
| Ownership | Resolve three profile/store conflicts and map every row whose ownership is required; leave unknown rows nullable and unchanged. | Any guessed owner, missing map, inconsistent same-store relation, or count mismatch. |
| Units | Decide duplicate rows and explicit `pcs` product mappings; create nullable `unit_id` only with an app-compatible transition. | Any label-based or global canonical-ID assumption. |
| Security | Confirm `public.users` privileges/policies, all RLS/grants, Storage access, and definer function ACLs. | Any broad client grant, bypass, unreviewed SECURITY DEFINER path, or exposure. |
| Application | Preserve sign-in, approval, employee invitations, POS, purchasing, sales returns, inventory, receipts, CSV import/export, reports and image URLs. | Any caller/signature/shape change without tests or rollout path. |
| Staging/recovery | Isolated staging with synthetic fixtures, before/after object/data snapshots, replay tests, cross-store denial tests, and tested restore/recovery. | No staging or failed test. |
| Production approval | Present exact SQL/checksums, exact pending versions, expected effects, invariants, observation plan, rollback/recovery steps, and obtain new explicit approval. | Any unreviewed SQL or missing approval. |

## Safe future ordering (conditional, not an execution command)

1. **Baseline reconciliation only.** Resolve the 45 gaps and verify the 71
   recorded versions. Do not execute anything while this is incomplete.
2. **Security and ownership design.** Correctly map profile/store ownership;
   define default-deny policies for unmapped rows; confirm all grants and
   privileges; design a safe treatment for `public.users`.
3. **Additive nullable schema.** Where approved, add tenant/unit keys as
   nullable, restrictive foreign keys for new mapped writes, and necessary
   indexes. No blanket ownership assignment, `NOT NULL` flip, unit merge,
   or default seeding.
4. **Trusted transaction/auth behavior.** Update auth and business RPCs only
   after exact live trigger/function binding and all overload/caller
   dependencies are known. Maintain exactly one Auth provisioning path.
5. **Application compatibility release.** Deploy against staged schema,
   preserving legacy text/display and historical transactions. Import must
   reject ambiguous units instead of silently choosing a fallback.
6. **Security cutover.** Install reviewed tenant policies and minimum grants
   atomically; test anon, pending/rejected user, owner, employee, second
   store, and Super Admin boundaries.
7. **Separate approved legacy mappings.** Only explicit stable-ID maps with
   exact expected counts, before/after checks, and transaction rollback.
   Unmapped data remains retained and inaccessible.
8. **Optional branch rollout.** Only after branch business behavior is
   approved; the branch migration updates existing transactions and
   initializes inventory. Validate opening quantities and ledger sums before
   considering execution.
9. **Production gate.** Use a pinned dry-run only after reconciliation makes
   its pending set exactly the reviewed set. If the CLI proposes any
   historical migration or extra version, stop. Apply only after a separate
   approval and monitor exact postconditions.

No current `db push` or `migration repair` command is safe to provide. Once
all gates pass, construct the exact command from the approved version set and
review it before execution; do not use `--include-all` to make the CLI proceed.

## Data-preservation invariants

- No DROP/DELETE/TRUNCATE, reset, merge, or blanket UPDATE.
- Existing unmapped units/products and other tenantless rows remain unchanged.
- No non-null tenant constraint while any applicable row lacks an approved
  mapping.
- No historical financial recalculation or profit backfill without a separate
  accounting decision and before/after reconciliation.
- No branch inventory initialization without exact per-store/product
  quantities and reconciliation.
- No change to public/private image behavior without application URL and
  storage compatibility validation.

**Final status: NO-GO.** No database migration or write is approved by this
document.
