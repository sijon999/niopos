# NioPOS Executable Migration Readiness Gate

Current reassessment (2026-12-04): **NO-GO**. The operator's sole target,
`jlujbzfyobfskfepjkdt`, was used for every read-only CLI command and query.
No remote write, migration-history repair, or migration execution was made.

Status: **CLOSED — NO-GO**. No executable migration files are authorized by
this document. Historical files and remote data remain unchanged.

## Strict creation gate

Executable migrations may be created only when **every** gate below is
documented with evidence and reviewed. A failed, unknown, or assumed gate is a
failure. A migration's presence in the repository or partial remote objects do
not satisfy these conditions.

| Gate | Required evidence to pass | Current status |
|---|---|---|
| Target project confirmed | Operator supplied exact target ref `jlujbzfyobfskfepjkdt`; read-only commands used that explicit ref, never the prior project. | **MET for project ref only** |
| Environment confirmed | The operator identifies this as the original production database and requires production data preservation. No staging target has been identified. | **MET for target environment; staging gate remains open** |
| Remote migration baseline known | Read-only CLI history lists 71 of 116 local versions remotely and 45 absent; latest recorded version is `20261201140000`. Some object effects have been rechecked, but complete per-version fingerprints, deployment records, and drift reconciliation are unavailable. | **NOT MET** |
| Auth trigger state known | One `auth.users` trigger is bound to `public.handle_new_user_profile()`. Its security settings and owner were observed, but the complete provisioning transition and all grants/dependencies have not been reconciled to a reviewed migration baseline. | **NOT MET** |
| Ownership mapping authoritative | Live counts are 24 profiles, 20 stores, 24 units, 3,583 products, and 3 memberships. One approved `super_admin` profile has no store; 16 units and 28 products have no `store_id`. The 28 unowned products use `pcs`; `products.unit_id` does not exist. Duplicate-unit and ownership decisions are unresolved. | **NOT MET** |
| Unsafe hard-coded backfill removed/replaced | `20261024170000_add_store_tenant_isolation.sql` is absent from the remote ledger and remains in the historical migration directory. Its hard-coded owner is the unassigned approved `super_admin`, while its guard requires a `store_owner`; it must not be executed or included. | **NOT MET** |
| Migration order reviewed | `supabase db push --dry-run --project-ref jlujbzfyobfskfepjkdt` fails because 41 absent versions precede the latest remote version. Twelve exact-content pairs have both versions recorded, but the other absent versions have mixed, partial, missing, or unverified effects. Do not use `--include-all`. | **NOT MET** |
| Staging validation available | Disposable staging environment, repeatable migration rehearsal, full authorization/tenant/public-catalog/provisioning test coverage, and recovery evidence are available and pass. | **NOT MET** |

**Creation rule:** do not create executable SQL migration files unless every
row is marked **MET** with dated evidence. Reassess all gates if target,
environment, remote schema/history, ownership decisions, or migration design
changes.

## Non-waivable safeguards

- Do not reset Supabase, delete business data, arbitrarily assign stores, merge
  duplicate units, or populate `products.unit_id` without approved mapping.
- Do not mark unknown migrations as applied, disable RLS, or grant unrestricted
  anonymous access. A version recorded remotely is ledger evidence only, not
  proof that its effects match the source file.
- Do not edit, delete, or rename historical migrations to make history appear
  consistent. Preserve the blocked hard-coded migration as historical source;
  never execute it.
- Keep unmapped legacy rows intact and inaccessible. Do not set required
  ownership fields `NOT NULL` while rows requiring ownership remain unmapped.
- The only remote operations for this reassessment were read-only migration
  history, dry-run, and SQL queries, all explicitly pinned to
  `jlujbzfyobfskfepjkdt`. Do not perform a remote write until per-version
  effects, ownership decisions, and staging validation are confirmed.
- Do not expose service-role credentials or claim deployment without evidence.

See [PRE_DEPLOYMENT_BLOCKERS.md](PRE_DEPLOYMENT_BLOCKERS.md) for the evidence
checklist, owner/business decisions, remediation prerequisites, and staging
criteria. See [MIGRATION_RECONCILIATION.md](MIGRATION_RECONCILIATION.md) for
the current ledger comparison and source-review scope.

## Result

**NO-GO.** The 41 out-of-order gaps are not reconciled, the ownership map and
unit decisions are unresolved, unsafe historical migrations remain in the
directory, and no staging rehearsal/recovery evidence exists. Do not repair
history, run `--include-all`, or execute migrations yet.
