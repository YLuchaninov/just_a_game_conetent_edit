# AIDP Verification

This file owns proof policy, route proof matrix, close gates, consolidation gates, cleanup gates, monitor projection checks, and monitor-derived warning handling.

## Proof Principles

- Do not close by confidence.
- Route-specific proof is required.
- Proof references must be recorded when a green status is claimed.
- Monitor blocks summarize proof; they do not satisfy proof.
- Monitor/derived/consolidation warnings are recommendations until checked and handled through AIDP routes.
- Do not claim product test/lint/build proof until runnable manifests and commands exist.

<!-- aidp-monitor:start aidp_verification_index v1 -->
```yaml
aidp_verification_index:
  schema: 1
  projection_status: current
  route_proof_requirements:
    - route: bootstrap
      required:
        - setup-exit-checks
        - owner-file-truth-filled
        - placeholders-removed
        - machine-flags-updated
      close_requires_proof_ref: true
    - route: micro-patch
      required:
        - targeted-proof
      close_requires_proof_ref: true
    - route: capability
      required:
        - accepted-plan-or-spec
        - stage-proof
        - capability-proof-before-capability-done
      close_requires_proof_ref: true
    - route: bugfix
      required:
        - failure-reproduced-or-existing-failing-proof
        - patch-proof
        - regression-proof-when-appropriate
      close_requires_proof_ref: true
    - route: sweep
      required:
        - invariant-stated
        - baseline-proof-when-needed
        - behavior-preservation-proof
      close_requires_proof_ref: true
    - route: audit
      required:
        - read-only-findings-first
        - no-silent-fixes
      close_requires_proof_ref: false
    - route: docs-operator
      required:
        - owner-file-alignment
        - no-second-canon
      close_requires_proof_ref: true
    - route: delivery
      required:
        - artifact-verification
        - install-or-package-shape-verification
      close_requires_proof_ref: true
  close_gate_requires:
    - valid_lifecycle_and_work_route
    - pre_write_active_item_matches_request
    - work_route_must_match_expected_file_changes
    - pre_write_work_state_gate_when_product_writes
    - valid_item_status_transition
    - risk_approval_recorded
    - route_specific_proof
    - planning_spec_state_when_required
    - context_manifest_refs_when_required
    - blueprint_context_when_boundary_relevant
    - cleanup_status_when_artifacts_or_state_created
    - monitor_projection_sync_when_enabled
    - dirty_worktree_explained_before_archive
    - subagent_terminal_result_when_delegated
    - high_or_critical_consolidation_pressure_reported_or_deferred
    - high_severity_derived_monitor_warnings_reported_or_deferred
    - document_intake_gate_when_new_docs_are_ingested
```
<!-- aidp-monitor:end -->

## Route-Specific Proof Matrix

| Work route | Required proof |
|---|---|
| `bootstrap` | setup-exit checks, owner-file truth filled, placeholders removed, machine flags updated |
| `micro-patch` | targeted proof appropriate to the changed file/behavior |
| `capability` | accepted plan/spec, stage proof, capability-level proof before capability done |
| `bugfix` | reproducer or existing failing proof, patch proof, regression proof when appropriate |
| `sweep` | invariant stated, baseline proof when needed, behavior preservation proof |
| `audit` | read-only findings first, no silent fixes |
| `docs-operator` | owner-file alignment, no second canon, routers remain thin, document intake approval when new docs/specs are canonized |
| `delivery` | artifact/package/install verification |

## Setup Exit Checks

Setup may exit only when:

- `.aidp/os.yaml` has `initialized: true`;
- `.aidp/os.yaml` has `project.placeholder_values_present: false`;
- `.aidp/work.md` records truthful live state;
- required owner files contain project-specific truth;
- placeholders and fake examples are removed or clearly parked;
- `docs/` was inspected and routed by owner-file responsibility;
- contradictions/gaps between docs, code, manifests, tests, CI, and current repo state are recorded;
- temporary/generated/copied artifacts or local state changed during setup are recorded in cleanup;
- monitor projections are synchronized or intentionally marked unknown/stale;
- route proof and monitor projection state are consistent.

For this repository, setup-exit proof is documentation/bootstrap proof because no product source, package manifest, tests, or CI exist yet. Product command proof is unavailable until the implementation scaffold is created.

## Current Bootstrap Proof Reference

SETUP-001 proof is recorded in `.aidp/work.md#route-specific-proof`.

Bootstrap proof basis:

- `.aidp/AGENTS.md`, `.aidp/os.yaml`, `.aidp/work.md`, `.aidp/routes.md`, and `.aidp/verification.md` were read before changes.
- `AGENTS.md` router was inspected and already points to `.aidp/*` as canonical runtime truth.
- `docs/idea/blueprint.md`, `docs/idea/documentation.md`, and `docs/idea/engineering.md` were inspected and routed into AIDP owner files.
- Repository file discovery found no `package.json`, lockfile, source tree, test config, CI config, or deployment config outside copied AIDP assets and IDE metadata.
- `.aidp/os.yaml`, `.aidp/work.md`, `.aidp/routes.md`, `.aidp/blueprint.md`, `.aidp/engineering.md`, `.aidp/verification.md`, and `.aidp/history.md` were updated or checked for project-specific truth.
- `aidp-monitor/` was not used as project source or verification input.
- Product commands were not run because no runnable product commands exist.

## Pre-Write Work-State Gate

Before any product/source/config/test write, the following must already be true in `.aidp/work.md`:

- an active item exists;
- the active item matches the current user request;
- lifecycle mode and work route are selected;
- route phase and item status are recorded;
- allowed paths cover the expected changed files;
- risk/approval state is recorded;
- planning/spec state is recorded when required;
- context manifest is recorded when required;
- route-specific proof and cleanup expectations are recorded.

Product/source files changed while the active route is `docs-operator`, `audit`, `bootstrap`, or repair-oriented system work require explicit explanation or repair unless the route and allowed paths intentionally cover those writes.

## Planning / Specification Gate

If the selected route requires planning:

- planning source must be recorded;
- plan/spec status must be recorded;
- accepted plan summary or artifact reference must be recorded;
- external/tool-native plan/spec remains observation until accepted for the active item;
- plan/spec must not become a second canon;
- `aidp_state.plan_summary` is short and points to the full plan/artifact through refs when needed.

If no tool-native/external planning mechanism exists, AIDP-native planning in `.aidp/work.md` is required.

## Context Manifest Gate

For `capability`, broad/boundary-changing `sweep`, `docs-operator` migration/document-intake, and complex `delivery`, `.aidp/work.md` should record a refs-only context manifest before write-heavy work begins.

Rules:

- The manifest contains refs and reasons only.
- It must not restate durable truth or create a second canon.
- Implementation refs, verification refs, and research/spec refs must point to real files/sections/artifacts.
- If a context ref is claimed as checked, it must have been actually read or verified.

## Blueprint Boundary Gate

Before boundary-affecting work:

- relevant blueprint context must be checked;
- blueprint reference or gap must be recorded;
- durable boundary changes must update or park blueprint truth;
- `blueprint_context: checked` requires a blueprint reference in monitor projections.

## Document Intake Gate

A new or changed document, spec, PRD, ticket, design note, or operator-provided module vision may update AIDP canon only after:

- source document path is identified;
- document type is classified;
- impact map to owner files is produced;
- contradictions/gaps against repo reality and current `.aidp/*` are recorded;
- operator approval is recorded for accepted changes;
- each accepted fact is routed to exactly one owner file;
- stale claims are explicitly superseded or parked;
- monitor projections are updated only after owner-file truth changes.

Document intake starts as read-first `docs-operator`. If intake reveals broken state, enter `repair` and use `audit` or `docs-operator` before implementation.

## Test Artifact and Cleanup Gate

If a route creates test artifacts, generated files, fixtures, temporary data, local state, database rows, snapshots, caches, ignored-file artifacts, external side effects, copied setup packages, or deletes/retains copied setup packages, record:

- what was created or changed;
- whether it remains intentionally;
- cleanup performed;
- cleanup proof.

This applies even if the artifact was already deleted before closure. Cleanup tracking records route side effects, not only files still visible in git.

## Monitor Projection Gate

If monitor-readable blocks are enabled, route closure requires projection sync.

Projection sync means:

- relevant monitor block exists or is explicitly marked unknown/stale;
- block parses successfully;
- projection does not contradict owner-file truth;
- green statuses have required refs;
- capability/stage projection is synced when capability or stage state changed;
- stale values are updated, marked unknown, or repaired.

Monitor API proof is optional. In this repository, `aidp-monitor/` is excluded from project work, so monitor dashboard/check status must be reported as not checked unless the operator explicitly permits monitor use.

## Monitor Claim Anti-Hallucination Gate

Do not claim a monitor score, consolidation pressure level, derived action boundary, derived plan sufficiency, derived proof candidate, visualizer status, or dashboard warning unless it was read from current monitor output or computed from current `.aidp/*` projections and git/worktree state.

If monitor output was not checked or is unavailable, record the signal as `not checked` rather than inventing a state.

## Consolidation Gate

An observation becomes canonical only when:

1. it affects future work or durable understanding;
2. it is checked against repo reality;
3. one owner file is selected;
4. stale claims are superseded or removed;
5. `.aidp/work.md` records the consolidation.

Do not broadcast observations into multiple durable files.

## Finish / Dirty-Worktree Gate

A route may be technically complete while the worktree remains dirty, but the state must be explicit.

- If item status is `done` and the worktree is dirty, changed files must be explained, accepted, parked, committed, or marked as awaiting operator review before archive.
- If operator review is pending, prefer `ready` or `blocked` with reason over leaving a `done` item active.
- `archived` requires a matching history entry and history index projection.
- A `done` active item without history sync or review/archive reason is drift.

## Item State Transitions

- `done` requires route-specific proof and close gate.
- `archived` requires history sync.
- A `done` item may remain referenced only with an explicit pending review/archive reason; otherwise archive it or clear/switch the active item.
- If work is awaiting operator review, prefer `ready` or `blocked` with reason over `done`.
- `superseded` requires naming the replacing item.
- `cancelled` requires reason.
- `blocked` requires blocker reason and next unblock condition.

## Delegated / Subagent Work Gate

If a subagent or delegated agent is used, terminal status and promised deliverable must be verified by the orchestrator before treating the work as complete.
