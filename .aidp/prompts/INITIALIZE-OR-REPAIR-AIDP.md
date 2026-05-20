# INITIALIZE OR REPAIR AIDP

Use this prompt when AIDP is newly installed, when the router did not activate automatically, or when an installed AIDP core needs migration/repair.

You are working in a repository that uses AIDP.

Canonical runtime truth lives only in `.aidp/*`.

Do not create a second source of truth in routers, root docs, human docs, tool memories, plans, specs, hooks, MCP outputs, tickets, monitor output, derived warnings, or generated files.

## Decide scenario first

Classify the situation before changing files:

- `fresh-bootstrap` — `.aidp/*` is newly copied, template-like, or `initialized: false`.
- `migration` — `.aidp/*` already contains truthful project-specific content and needs a version/shape upgrade.
- `repair` — `.aidp/*`, worktree state, monitor projections, proof, routers, or owner files contradict repository reality.

If this is a fresh install into an existing project, use:

- lifecycle mode: `setup`
- work route: `bootstrap`
- item status: `active`
- risk: `medium`
- planning source: `AIDP-native`

If this is a migration of an already initialized AIDP core, do not reset to setup unless the existing core is actually inconsistent.

## Required first read

Read:

1. `.aidp/AGENTS.md`
2. `.aidp/os.yaml`
3. `.aidp/work.md`
4. `.aidp/routes.md`
5. `.aidp/verification.md`

If bootstrap, migration, or repair remains ambiguous, consult operator docs if available:

- `human-docs/BOOTSTRAP-GUIDE.md`
- `human-docs/FILLING-THE-CORE.md`
- `human-docs/WHAT-THE-PACKAGE-PRESERVES.md`
- `human-docs/VISUALIZER-GUIDE.md`

Human docs explain; they do not become runtime truth.

## Fresh bootstrap discovery

For a fresh install, do not treat template `.aidp/*` as project truth. Discover the real project first.

Inspect at least:

- root README and existing root docs;
- `docs/` if it exists;
- package/build manifests and lockfiles;
- config files, CI/CD files, test configs, deployment/package configs;
- source tree, entry points, API/UI/CLI boundaries, domain modules, state/data boundaries, integrations;
- tests, fixtures, snapshots, integration/e2e setup, generated/test artifacts;
- existing AI/tool instruction files such as `AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`, `.cursor/*`, `.agents/*`, Codex/Cursor/Claude/OpenCode files;
- current git state so setup is not mixed with unrelated dirty work.

### Required `docs/` handling

If `docs/` exists, read it as a first-class project knowledge source.

Classify its content before copying anything:

- durable architecture truth;
- engineering conventions;
- verification/test/release instructions;
- deployment or packaging instructions;
- product/spec artifacts;
- historical or stale notes;
- human-only onboarding.

Do not copy all of `docs/` into `.aidp/*`.

Route facts to the correct owner file:

- architecture, ownership, boundaries, invariants -> `.aidp/blueprint.md`;
- engineering discipline and coding conventions -> `.aidp/engineering.md`;
- proof/test/release verification -> `.aidp/verification.md`;
- process/workflow facts -> `.aidp/routes.md` or `.aidp/work.md`;
- machine commands and paths -> `.aidp/os.yaml`;
- completed historical facts -> `.aidp/history.md`;
- human-only onboarding -> keep as human context unless it affects runtime behavior.

If `docs/` contradicts code, manifests, tests, CI, or current repo state, record a contradiction/gap. Do not canonize the disputed fact without checking repository reality.

## Route selection

First choose lifecycle mode:

- `setup` if hidden core is template, uninitialized, or being truthfully filled;
- `repair` if live state, flags, worktree, proof, monitor projections, or owner files contradict repo reality;
- `normal` only when setup/repair are not needed.

If lifecycle mode is `normal`, choose a work route from `.aidp/routes.md`. Never treat `normal` as a complete route.

If the selected route requires planning, create or use a planning artifact. If no external/tool-native planner exists, use AIDP-native planning in `.aidp/work.md`. Planning/spec artifacts are observations until accepted for the active item and checked against repository reality.

## Bootstrap / migration / repair rules

- Do not copy template text as project truth.
- Preserve existing truthful repository conventions and language.
- If `.aidp/*` already contains truthful repo-specific content, migrate only missing/outdated mechanisms; do not reset to template state.
- Do not set `initialized: true` until setup-exit proof passes.
- Do not mark placeholders absent until placeholder truth is actually replaced.
- Do not close repair inside unrelated feature work.
- Explicit audit requests start read-only; apply fixes only after approval or explicit repair/sweep/docs-operator item.

## Files to fill during fresh bootstrap

Fill `.aidp/*` with confirmed project truth:

- `.aidp/os.yaml` — project name, commands, paths, machine facts, route vocabulary, setup flags, monitor contract.
- `.aidp/work.md` — live setup item, route, status, risk, planning, blueprint context, observations, confirmed facts, parked gaps, attempt memory, cleanup, handoff, monitor projections.
- `.aidp/routes.md` — AIDP work routes plus project-specific notes only where needed.
- `.aidp/blueprint.md` — durable technical architecture, boundaries, invariants, risks, canonical neighborhoods.
- `.aidp/engineering.md` — engineering discipline, conventions, risk/approval, cleanup, surgical/simple change discipline.
- `.aidp/verification.md` — route-specific proof, setup-exit checks, cleanup gate, monitor projection gate, consolidation/derived-warning gates.
- `.aidp/history.md` — no fake/example history; add real bootstrap entry only after proof if appropriate.

## Monitor rules

If monitor-readable blocks exist, synchronize them with owner-file truth when that truth changes.

Monitor blocks are projections, not proof and not a second canon. If a monitor block contradicts owner-file prose, enter repair.

A visualizer must not write `.aidp/*`.

Do not claim monitor score, consolidation pressure, derived warning state, or dashboard status unless you read current monitor output or computed the signal from current `.aidp/*` projections and git/worktree state. If not checked, say it is not checked.

High/critical consolidation pressure or high-severity derived warnings must be surfaced to the operator. Memory consolidation review starts as read-only `audit`; accepted fixes go through `docs-operator` or `repair`.

Do not create `.aidp/state.yaml`, `.aidp/events.ndjson`, `.aidp/tools/`, `.aidp/skills/`, hooks, MCP configs, or Python doctor.

## Temporary/generated artifacts

If you create any temporary file, generated artifact, cache, snapshot, log, fixture, local state, database row, ignored-file artifact, or external side effect during bootstrap/migration/repair, record it in cleanup tracking even if it was already deleted.

A clean git diff may support cleanup proof, but it does not replace recording that the artifact/state was created.

## Close

Before closing setup/repair/migration, verify:

- selected lifecycle mode and work route are recorded;
- planning/spec state is recorded when required;
- item status, risk, approval, blueprint context, proof, cleanup, and handoff are recorded;
- `docs/` was inspected and owner-routed if it exists;
- contradictions/gaps between docs, code, tests, CI, manifests, and current repo state are explicit;
- temporary/generated artifacts or state created during setup/repair/migration are recorded in cleanup even if already deleted or git-ignored;
- monitor projections are current or explicitly unknown/stale if the monitoring contract is enabled;
- route-specific proof and setup-exit checks pass;
- unresolved gaps are explicit.

For successful fresh bootstrap, update `.aidp/os.yaml` explicitly:

- `initialized: true`
- `project.placeholder_values_present: false`

Do not perform these flag updates unless setup-exit proof is truthful.

At the end, report:

- which project sources were inspected;
- whether `docs/` exists and what was found there;
- what was written to each `.aidp/*` owner file;
- what remains unknown, blocked, stale, or contradictory;
- which router/adapters were installed, merged, or intentionally left unchanged;
- whether setup can truthfully exit or must remain in setup/repair.


## Document intake / requirement intake

If the operator asks to integrate a new or changed document/spec/PRD/ticket/module vision, do not perform fresh setup and do not copy the document wholesale into `.aidp/*`. Use lifecycle `normal` with work route `docs-operator` and route phase `document-intake` unless contradictions require `repair`/`audit`.

For document intake:

1. identify source document path;
2. classify document type;
3. map candidate impact to owner files;
4. check contradictions against code, tests, CI, manifests, current `.aidp/*`, and existing docs;
5. prepare candidate changes;
6. wait for operator approval;
7. apply accepted changes only to correct owner files;
8. if implementation work is created, open/update a `capability` item;
9. update monitor projections only after owner-file truth changes.

Documents are observations until accepted. `docs/` is an important input source, not a second canon.


## Context manifest and delegated work note

For capability, broad sweep, docs-operator migration/document-intake, and complex delivery, record refs-only context manifest entries in `.aidp/work.md`. Do not place durable truth in the manifest. If a subagent/delegated agent is used, verify terminal status and promised deliverable before treating the work as complete.

## Write-ahead work-state gate

Before product/source/config/test writes, `.aidp/work.md` must already contain an active item matching the current request. A verbal promise to create or update an item later is not enough.

If the current active item does not match the request, switch, park, block/ready, archive, or create the correct active item before writing product files.


## AIDP check mode

AIDP includes a read-only check mode. It uses the monitor parser and warning logic without starting the web UI. It does not write `.aidp/*` and does not create canonical truth.

If `aidp-monitor/` was copied into the project root, run from the project root:

```bash
python3 ./aidp-monitor/server.py --repo . --check
python3 ./aidp-monitor/server.py --repo . --check --json
python3 ./aidp-monitor/server.py --repo . --check --strict
```

If running from the unpacked AIDP package instead:

```bash
python3 /path/to/ai-dev-process-os-1.8.12-release/aidp-monitor/server.py --repo /path/to/repo --check
python3 /path/to/ai-dev-process-os-1.8.12-release/aidp-monitor/server.py --repo /path/to/repo --check --json
python3 /path/to/ai-dev-process-os-1.8.12-release/aidp-monitor/server.py --repo /path/to/repo --check --strict
```

Exit codes:

- `0` — no hard failures;
- `1` — warnings only with `--strict`;
- `2` — hard failure.
