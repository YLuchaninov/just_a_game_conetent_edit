# AIDP Work Routes

Lifecycle mode answers whether ordinary work is allowed.

Work route answers how the task is executed.

`normal` is not a work route.

<!-- aidp-monitor:start aidp_routes_index v1 -->
```yaml
aidp_routes_index:
  schema: 1
  projection_status: current
  routes:
    - route: bootstrap
      planning: required
      blueprint_context: required
      proof: setup-exit-proof
      context_manifest: recommended
      cleanup_tracking: conditional
      default_risk: medium
    - route: micro-patch
      planning: not-required
      blueprint_context: not-applicable-unless-boundary
      proof: targeted-proof
      context_manifest: not-required
      cleanup_tracking: conditional
      default_risk: low
    - route: capability
      planning: required
      blueprint_context: required-if-boundary-or-architecture
      proof: stage-proof-and-capability-proof
      context_manifest: required
      cleanup_tracking: conditional
      default_risk: medium
    - route: bugfix
      planning: conditional
      blueprint_context: required-if-boundary-or-state-related
      proof: reproducer-or-regression-proof
      context_manifest: conditional
      cleanup_tracking: conditional
      default_risk: low-or-medium
    - route: sweep
      planning: required-for-broad-or-boundary-change
      blueprint_context: required-for-structural-change
      proof: behavior-preservation-proof
      context_manifest: required-for-broad-or-boundary-change
      cleanup_tracking: conditional
      default_risk: medium
    - route: audit
      planning: required-for-non-trivial-audit
      blueprint_context: conditional
      proof: read-only-findings-first
      context_manifest: conditional
      cleanup_tracking: not-required-while-read-only
      default_risk: low
      consolidation_review: supported
    - route: docs-operator
      planning: required-for-migration-runtime-docs-or-document-intake
      blueprint_context: required-if-durable-structure-truth
      proof: owner-file-alignment
      context_manifest: required-for-migration-runtime-docs-or-document-intake
      cleanup_tracking: conditional
      default_risk: medium
      document_intake: supported
    - route: delivery
      planning: required-for-complex-delivery
      blueprint_context: required-if-package-boundary-changes
      proof: artifact-and-install-verification
      context_manifest: required-for-complex-delivery
      cleanup_tracking: conditional
      default_risk: medium-or-high
```
<!-- aidp-monitor:end -->

## Close/review/archive state semantics

Awaiting operator review is not the same as archived completion. If route work is technically complete but awaiting review, use `ready` or `blocked` with an explicit reason. Use `done` only after route-specific proof and close gate. Use `archived` only after history sync. Do not leave a `done` item as the active item without recording the pending review/archive reason.

## Finish / dirty-worktree boundary

If an item is `done` but the git worktree remains dirty, do not archive until changed files are explained, accepted, parked, committed, or marked awaiting operator review. A dirty worktree can be valid, but it must not be invisible.

If operator review is pending, use `ready` or `blocked` with an explicit reason rather than leaving a `done` item as active.

## Pre-write route gate

Normal mode is permission to do ordinary work, not permission to write files immediately.

Before product/source/config/test writes:

1. classify the request into a work route;
2. verify the current active item matches the request;
3. create, switch, park, block, or archive the active item if needed;
4. record allowed paths, route phase, route-specific proof, cleanup expectations, risk/approval, and context refs when required;
5. only then perform writes.

A verbal promise to create an item later does not satisfy this gate.

Product implementation should normally use `capability`, `bugfix`, `sweep`, or `micro-patch`. Do not perform product/source writes under `docs-operator`, `audit`, `bootstrap`, or system-repair work unless the active route explicitly covers those writes and `.aidp/work.md` records that exception.

## Planning and specification independence

AIDP does not require any AI tool to have Plan Mode, Ask Mode, design mode, Spec Kit, or a built-in specification workflow.

If the selected route requires planning, create or use a planning artifact.

Allowed planning sources:

- `none`
- `AIDP-native`
- `tool-native`
- `external-spec`
- `unknown`

If no tool-native or external planning mechanism is available, use AIDP-native planning in `.aidp/work.md`.

Planning/spec artifacts are not canonical truth by themselves.

Do not create `plan`, `planning`, `spec`, or `spec-driven` work routes.

## Context manifest / focused context

`context_manifest` is a refs-only focus aid in `.aidp/work.md`. It points to owner-file sections, specs, research notes, or proof references that should be read for the selected route.

It must not contain durable truth. It must not restate architecture, requirements, or proof. It is a map of references and reasons only.

Use it as follows:

- required for `capability`;
- required for broad/boundary-changing `sweep`;
- required for `docs-operator` migration, runtime-core changes, router updates, and document intake;
- required for complex `delivery`;
- optional for unclear or boundary-related `bugfix`;
- usually not required for `micro-patch`.

If the agent claims a context ref was checked, the ref must have been actually read or verified. Missing context refs on a route that needs them should be recorded as a gap or handled through repair/docs-operator.

## Document intake / requirement intake subprocedure

Use this as a subprocedure of `docs-operator` when a new or changed project document, spec, PRD, ticket, module proposal, or design note should be evaluated against AIDP truth.

Document intake is not a new work route. The normal route is:

```text
lifecycle mode: normal
work route: docs-operator
route phase: document-intake
```

If the document exposes contradiction, unsafe state, or broken owner-file truth, switch to lifecycle mode `repair` and use `audit` or `docs-operator` as appropriate.

Sequence:

1. Treat the document as external/spec artifact, not canon.
2. Identify source path and document type.
3. Classify content: architecture truth, engineering convention, verification/test/release requirement, product/spec artifact, historical/stale note, or human-only onboarding.
4. Map candidate impact to owner files: blueprint, engineering, verification, routes, work, os.yaml, or history.
5. Check contradictions against code, tests, CI, manifests, current `.aidp/*`, existing docs, and current monitor projections.
6. Produce candidate changes and unresolved gaps.
7. Wait for operator approval before durable owner-file updates.
8. Apply accepted changes through `docs-operator`; if implementation work is created, open/update a `capability` item.
9. Update monitor projections only as projections of accepted owner-file truth.

Do not copy the document wholesale into `.aidp/*`. Do not let `docs/` or an external spec become a second canon.

## Temporary/generated artifact cleanup

Every route that creates temporary files, generated artifacts, fixtures, caches, snapshots, logs, local state, ignored-file artifacts, database rows, containers, `/tmp` files, or external side effects must record cleanup state in `.aidp/work.md`, even if the artifact was already deleted before closure.

Monitor warnings for git-visible temporary/generated artifacts are prompts to check cleanup tracking; they are not proof and they do not delete files automatically.


## Monitor warnings and route behavior

Monitor-derived warnings, consolidation pressure, and dashboard state do not create new routes and do not define route behavior.

Use existing routes:

- `audit` for read-only investigation of drift, pressure, or derived warnings;
- `docs-operator` for approved owner-file updates;
- `repair` when monitor/projection contradictions or unsafe state make normal work invalid.

Do not claim monitor scores or warnings unless the current monitor output was read or the signal was computed from current AIDP projections and git/worktree state.

## Route: bootstrap

Use when setup is active, hidden core is template, or an installed core is being truthfully migrated.

Sequence:

1. Identify this as new setup, migration, or repair-adjacent bootstrap.
2. Preserve existing truthful project conventions and language.
3. Discover repo facts from code, docs, manifests, scripts, tests, CI, existing instructions, and structure.
4. Record AIDP-native planning if no external migration plan exists.
5. Fill owner files with confirmed truth.
6. Initialize monitor projections if monitoring contract is enabled.
7. Remove placeholders.
8. Run setup-exit checks.
9. Update machine flags only after proof.

Proof: setup-exit proof in `.aidp/verification.md`.

Frontier Forge bootstrap note:

- During initial setup, `docs/idea/blueprint.md`, `docs/idea/documentation.md`, and `docs/idea/engineering.md` are first-class project evidence.
- The current repository has no product source tree, package manifest, test config, CI config, or deployment config, so bootstrap proof is owner-file/documentation proof rather than product command proof.
- `aidp-monitor/` is excluded from project work and must not be used as a project source.



## Derived monitor warnings

The monitor may infer action boundary, plan sufficiency, and proof candidate suggestions from existing AIDP projections and git state.

These derived signals do not create new work routes and do not require operator-filled forms.

If a derived signal is high-severity, surface it to the operator and handle it through the current route, `audit`, `docs-operator`, or `repair` as appropriate.

## Memory consolidation review subprocedure

Use as a read-only subprocedure of `audit` when memory hygiene / consolidation pressure is high or critical, or when the operator asks to clean up accumulated AIDP memory.

Sequence:

1. Stay read-only.
2. Review `aidp_open_ledger`, `aidp_history_index`, `aidp_blueprint_index`, `aidp_verification_index`, monitor warnings, and git/worktree state.
3. Identify stale parked items, duplicate risks, unresolved blockers, pending proofs, repeated failed attempts, stale monitor projections, blueprint gaps, and history lessons that were not consolidated.
4. Classify each finding as candidate only: `keep`, `resolve`, `supersede`, `archive`, `reject`, or `needs-operator-decision`.
5. Report top reasons and recommended owner-file actions to the operator.
6. Do not rewrite canonical owner files during read-only audit.
7. If fixes are approved, switch to `docs-operator` or `repair` as appropriate.

Consolidation pressure is a heuristic recommendation, not proof and not canon.

## Route: micro-patch

Use when the requested change is small, local, low-risk, and does not require new capability design.

Planning default: not required. If planning becomes more than a one-line intent, choose another route.

Sequence:

1. Confirm exact requested change.
2. Use or create a micro item.
3. Set allowed paths.
4. Mark blueprint context as `not-applicable` only if no durable boundary is touched.
5. Make surgical change.
6. Run targeted proof.
7. Update work/monitor projection only if state changed.

Proof: targeted proof.

## Route: capability

Use for new behavior, feature work, multi-stage changes, or anything whose completion cannot be proven by one small targeted proof.

Planning default: required.

Sequence:

1. Define capability goal.
2. Define success criteria.
3. Record assumptions.
4. Set risk and approval.
5. Create or link planning/spec artifact.
6. Check blueprint boundaries and canonical neighborhoods.
7. Curate refs-only context manifest for implementation, verification, and research/spec context.
8. Split into stages.
9. Activate exactly one stage.
10. Complete stage proof.
11. Update capability/stage monitor projection in `aidp_open_ledger.capabilities` when stage status, current stage, or capability proof status changes.
12. Do not mark capability done until capability-level proof passes.
13. Sync owner files only when their truth changed.

Proof: accepted planning/spec, stage proof, capability proof, capability/stage monitor projection sync, cleanup proof when applicable.

Frontier Forge capability note:

- Creating the initial product scaffold is a `capability` route, not a bootstrap continuation, because it writes product source/config/test files.
- Before scaffold writes, `.aidp/work.md` must switch from the completed setup item to a matching active capability item with allowed paths such as `package.json`, `pnpm-workspace.yaml`, `apps/*`, `packages/*`, config files, and test fixtures.
- Boundary-affecting implementation should consult `.aidp/blueprint.md` and the relevant `docs/idea/*` references.

## Route: bugfix

Use for defects, regressions, failing tests, or incorrect behavior.

Planning default: optional; required if cause is unclear or boundaries/state are involved.

Sequence:

1. State the failure.
2. Reproduce the issue or identify existing failing proof.
3. If cause is unclear, create a compact plan.
4. Isolate likely cause.
5. Check blueprint if boundary/state/API/runtime involved.
6. Patch minimally.
7. Prove reproducer/regression now passes.
8. Record cleanup if test artifacts/state were created, even if deleted before closure.
9. Record attempt memory.

Proof: reproducer/regression proof.

## Route: sweep

Use for refactor, cleanup, migration, or structural change without new user-visible behavior.

Planning default: required for multi-file, boundary-affecting, destructive, or migration-like changes.

Sequence:

1. Define invariant that must not change.
2. Define allowed paths.
3. Create/link plan for broad changes.
4. Curate context manifest refs for broad or boundary-changing changes.
5. Check blueprint for affected boundaries.
6. Capture baseline proof if needed.
7. Make small structural changes.
8. Prove behavior preserved.
9. Record cleanup/artifacts, including temporary/generated artifacts that were already deleted or are git-ignored.
10. Supersede stale canonical claims.

Proof: behavior preservation proof.

## Route: audit

Use for consistency review, drift detection, risk review, or verification of AIDP state.

Planning default: read-only audit plan for non-trivial audits.

Sequence:

1. Stay read-only by default.
2. Define audit scope.
3. Record audit plan for non-trivial audit.
4. Classify findings: stale doc, wrong owner file, broken proof, monitor contradiction, worktree drift, router conflict, architecture contradiction.
5. Do not fix silently.
6. If fixes are approved, open repair/sweep/docs-operator item.

Proof: findings trace to repo files/state; no silent fixes.

## Route: docs-operator

Use for AIDP docs, operator docs, routers, prompts, human docs, package migration, owner-file alignment, and document/requirement intake.

Planning default: required for migration, multi-file runtime-core changes, router updates, document intake, or second-canon risk.

Sequence:

1. Identify whether target is canonical runtime, router, or human guidance.
2. Set risk and approval.
3. For migrations/runtime changes or document intake, create/link plan.
4. Curate context manifest refs for migration/runtime/document-intake context.
5. For document intake, classify the source document, produce impact map, record contradictions/gaps, and wait for operator approval before durable updates.
6. Put truth in the correct owner file only.
7. Do not put runtime truth in human docs.
8. Do not put human explanation into machine facts.
9. Keep routers thin.
10. Preserve existing project-specific truth and language.
11. Verify no second canon.
12. Verify monitor projections if affected, including document intake queue, plan summary, context manifest and capability/stage projections.

Proof: owner-file alignment, no second canon, document-intake approval when source docs/specs update durable AIDP truth.

## Route: delivery

Use for packaging, release artifact creation, handoff, or final deliverables.

Planning default: required for complex package/release flows.

Sequence:

1. Confirm deliverable.
2. Set risk and approval.
3. Create/link plan for complex delivery.
4. Curate context manifest refs for package, install, verification, and delivery context.
5. Check required files.
6. Check excluded files absent.
7. Verify installed core shape.
8. Check root docs/prompts.
9. Check blueprint if package/runtime boundary changes.
10. Verify routers thin.
11. Produce artifact.
12. Record delivery proof and handoff.
13. Verify monitor display remains accurate if package shape or monitor blocks changed.

Proof: artifact/package/install verification.

## AIDP package migration subcase

For an already initialized AIDP package migration, prefer `docs-operator` with explicit migration notes unless hidden core is inconsistent. If inconsistent, enter `repair` first.
