# AIDP Runtime Contract

AIDP is active when `.aidp/` exists.

Canonical runtime truth lives only in `.aidp/*`.

Routers, root docs, human docs, external specs, Plan Mode output, MCP outputs, hooks, imported skills, generated memories, tickets, PRDs, monitor output, derived monitor signals, and subagent outputs are observations or aids until confirmed and consolidated into the correct owner file.

This file is the entry contract. Detailed route behavior lives in `.aidp/routes.md`; proof and close gates live in `.aidp/verification.md`; live state lives in `.aidp/work.md`; machine vocabulary lives in `.aidp/os.yaml`.

## Fast route entry

Before work:

1. Read `.aidp/os.yaml` for initialization flags, vocabularies, and policies.
2. Read `.aidp/work.md` for live state and monitor projections.
3. Read `.aidp/routes.md` for work-route selection.
4. Read the smallest owner-file neighborhood required by the selected route.

Do not load unrelated sections unless the route requires them.

## Required read order

At session start:

1. `.aidp/AGENTS.md`
2. `.aidp/os.yaml`
3. `.aidp/work.md`
4. `.aidp/routes.md`

Then, based on selected route:

- `.aidp/blueprint.md` for architecture, ownership, API, state/data, runtime, packaging, or durable boundaries;
- `.aidp/engineering.md` for engineering discipline;
- `.aidp/verification.md` for proof and close gates;
- `.aidp/history.md` for completed-work context.

## Two-level routing

First choose lifecycle mode:

- `setup` — hidden core is template, uninitialized, or being truthfully filled.
- `repair` — live state, owner files, proof, monitor projections, worktree, or adapters contradict repo reality.
- `normal` — setup and repair are not needed.

If lifecycle mode is `normal`, choose a work route from `.aidp/routes.md`.

`normal` is not a work route.

Work routes are: `bootstrap`, `micro-patch`, `capability`, `bugfix`, `sweep`, `audit`, `docs-operator`, `delivery`.

Do not invent new work routes for planning, specs, monitoring, visualizers, dreams, consolidation, security, evals, or plan quality. Treat those as phases, artifacts, warnings, or subprocedures inside existing routes.

## Normal execution loop

In normal mode:

1. Resume live state from `.aidp/work.md`.
2. Verify monitor projections are current or explicitly unknown/stale when monitoring is enabled.
3. Classify the request into a work route using `.aidp/routes.md`. For new document/spec integration, use `docs-operator` with `document-intake`.
4. Determine whether the route requires planning/specification; if no tool-native/external planner exists, use AIDP-native planning in `.aidp/work.md`.
5. Verify `.aidp/work.md` already has a matching active item before product/source/config/test writes. If it does not, create/switch/park/archive/block first.
6. Create or update the active item with work route, item status, risk/approval, planning/spec state, route phase, refs-only context manifest when needed, blueprint context, allowed paths, route-specific proof, cleanup state, and monitor projection state.
7. Follow the route sequence and prove according to `.aidp/verification.md`.
8. Consolidate only confirmed facts into owner files.
9. Surface high-severity monitor/derived/consolidation warnings to the operator when they are actually observed or computed.
10. Update work state, open ledger, monitor projections, handoff, and history when appropriate.

## Write-ahead work-state gate

Before any product/source/config/test write, `.aidp/work.md` must already contain an active item that matches the current user request.

A verbal promise to create or update an AIDP item is not sufficient. Work state must be written first, then product work may begin.

The matching active item must record lifecycle mode, work route, route phase, item status, scope/allowed paths, risk/approval, planning/spec state when required, refs-only context manifest when required, route-specific proof, and cleanup expectations.

If the current active item does not match the request, stop before product writes and explicitly archive, park, block, mark ready for review, switch, or create the correct active item in `.aidp/work.md`.

Product implementation must not proceed while the active item is a system repair, migration, audit, monitor, or docs-operator item unless the user request actually asks for that system work and allowed paths/proof cover the writes.

## Setup and repair

Setup discovers real project facts from code, manifests, scripts, tests, CI, docs, existing instructions, and structure. Preserve existing truthful repository conventions and language. Replace template placeholders with confirmed truth.

Setup may exit only when `.aidp/os.yaml` has:

```yaml
initialized: true
project.placeholder_values_present: false
```

and `.aidp/work.md` truthfully records normal live state.

Repair must be explicit. If drift, contradiction, invalid monitor projection, missing proof, stale setup flags, worktree mismatch, router conflict, wrong owner file, or second-canon risk is found, lifecycle mode becomes `repair`. Use route `audit` or `docs-operator` unless another route is explicitly justified. Do not hide repair inside unrelated feature work.

## Blueprint boundary discipline

Before changing architecture, ownership, module boundaries, APIs, state/data, runtime behavior, packaging, deployment, or durable project structure:

- consult `.aidp/blueprint.md`;
- record relevant blueprint sections in `.aidp/work.md`;
- if blueprint is missing or stale, record the gap and choose repair/docs-operator before durable boundary writes.

A route may mark blueprint context as `not-applicable` only when the work is truly local and does not touch durable boundaries.

## Planning and specification independence

AIDP does not depend on any tool-native Plan Mode, Ask Mode, design mode, Spec Kit, or external specification workflow.

Planning is a phase inside a selected work route, not a separate AIDP route and not a replacement for route selection.

Allowed planning sources are `none`, `AIDP-native`, `tool-native`, `external-spec`, and `unknown`.

If no tool-native or external planning mechanism is available and the selected route requires planning, use AIDP-native planning in `.aidp/work.md`.

A planning/spec artifact is not canonical truth by itself. It becomes operationally accepted only when linked to the active item, checked against repository reality, and reconciled with blueprint, engineering, verification, and route constraints.

## Context manifest discipline

For `capability`, broad `sweep`, `docs-operator` migration/document-intake, and complex `delivery`, curate a refs-only context manifest in `.aidp/work.md` before write-heavy work. Use it to point to implementation, verification, and research/spec context.

The context manifest is not a canon and must not contain durable truth. Do not claim context refs were checked unless they were actually read or verified. `micro-patch` normally does not require a context manifest.

## Document intake discipline

When the operator asks to integrate a new document, spec, PRD, ticket, module vision, or changed `docs/` content, use `docs-operator` with route phase `document-intake`. Treat the source document as observation until impact-mapped, contradiction-checked, and approved by the operator.

Do not copy documents wholesale into `.aidp/*`. Route accepted facts to the correct owner file. If the document creates implementation work, open or update a `capability` item after approval. If the document contradicts repo reality or current AIDP truth, surface the gap and use `repair`/`audit` when needed.

## Monitor and warning discipline

Monitor-readable blocks are projections of owner-file truth. They are not a second canon and cannot satisfy proof by themselves.

Visualizer tools are read-only. They may write only local non-canonical cache outside `.aidp/`. Monitor API proof is optional operator/tool proof; agents may verify monitor projections directly from owner files without running the visualizer.

Allowed monitor block locations are declared in `.aidp/os.yaml`. Do not put monitor blocks in routers, root docs, or human docs.

If prose and monitor block disagree, state is invalid and requires repair.

Do not claim a monitor score, monitor-derived state, consolidation pressure level, derived action boundary, derived plan sufficiency, derived proof candidate, derived warning, context ref, or subagent deliverable unless you read/verified it or computed it from current AIDP projections and git/worktree state. If monitor output is unavailable, say the signal was not checked.

Derived monitor intelligence and consolidation pressure are warnings/recommendations, not proof and not canonical truth. High-severity derived warnings or high/critical consolidation pressure must be surfaced to the operator before silent continuation or closure. Do not auto-consolidate and do not delete open concerns merely to make the dashboard green.

Project-excluded paths such as optional visualizer tooling may appear in git state but should not become project truth or elevated-action evidence unless the active route explicitly works on those tools.

## Work.md live-memory discipline

`.aidp/work.md` is live operational memory, not the archive. Keep exactly one current active/latest item area. Completed work belongs in `.aidp/history.md` after proof and archive sync. Do not accumulate multiple `Latest Item` sections in `.aidp/work.md`.

## Item, risk, cleanup, and observation discipline

Allowed item states are `planned`, `ready`, `active`, `blocked`, `done`, `cancelled`, `superseded`, `archived`.

- `done` requires route-specific proof and close gate.
- `archived` requires history sync.
- If work is awaiting operator review, use `ready` or `blocked` with an explicit reason rather than leaving a `done` item as the active item.
- Do not keep a `done` active item without either history sync or a recorded review/archive reason.
- `superseded` requires naming the replacing item.
- `cancelled` requires reason.
- `blocked` requires blocker reason and next unblock condition.

Each active item records `Risk: low | medium | high`, `Approval required: no | yes`, and approval reason when needed. High-risk work requires explicit approval before broad writes, destructive cleanup, schema migration, deployment, secret access, off-repo effects, or production-affecting work.

If the agent creates any temporary file, generated artifact, fixture, cache, snapshot, log, local state, database row, external state, ignored-file artifact, `/tmp`-style artifact, or other test/development side effect, record it in the active item cleanup section before closure, even if it was already deleted. Clean git state can support cleanup proof, but it does not replace recording what was created.

Facts discovered during a session are observations first. Durable truth may enter `blueprint.md`, `engineering.md`, `verification.md`, `routes.md`, or `os.yaml` only after it is checked against repo reality and assigned to the correct owner file. Do not broadcast an observation into multiple durable files.

## Delegation, compression, and handoff

When delegating to a subagent, pass active lifecycle mode, work route, item id, purpose, allowed paths, expected output shape, and read/write boundary. Subagent output is observation until confirmed by the orchestrator. Do not treat delegated work as complete until terminal status and the promised deliverable are verified. Parallel write work in the same dirty worktree is forbidden by default.

Prefer compression at phase boundaries: after discovery, after planning, after a failed approach, after completed stage, and before handoff/session boundary.

Compression must preserve active route, item status, route phase, planning/spec state, proof status, blueprint context, risk/approval, cleanup state, monitor projection state, observations, confirmed facts, parked items, and attempt memory.

## Close gate

Do not close an item until:

1. lifecycle mode and work route are valid;
2. item status transition is valid;
3. risk and approval state are recorded, with required approvals obtained;
4. planning/spec state is recorded when required;
5. context manifest refs were recorded or explicitly not required for routes that need focused context;
6. plan summary and capability/stage projections are synced when they changed;
7. blueprint context was checked or marked not-applicable;
8. route-specific proof passed or unavailable proof was justified;
9. cleanup gate passed for any artifacts/state created, even if already deleted or git-ignored;
10. monitor projections are current/unknown intentionally and not contradictory when monitoring is enabled;
11. high-severity monitor/derived/consolidation warnings were surfaced, resolved, parked, or explicitly accepted;
12. observations were consolidated, parked, superseded, or rejected;
13. worktree changes match allowed paths and active item;
14. handoff is updated;
15. `.aidp/history.md` is updated before item becomes `archived`.
