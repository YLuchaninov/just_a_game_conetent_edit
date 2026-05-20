# AIDP Router for GitHub Copilot

<!-- aidp-router:start -->
If `.aidp/` exists in this repository, AIDP is active.

Canonical runtime truth lives only in `.aidp/*`.

Before work:

1. Read `.aidp/AGENTS.md`.
2. Check `.aidp/os.yaml`.
3. Read `.aidp/work.md`.
4. Read `.aidp/routes.md`.
5. Choose lifecycle mode.
6. If lifecycle mode is `normal`, choose a work route from `.aidp/routes.md`.

`normal` is not a work route.

Plan Mode, Ask Mode, design mode, Spec Kit, or external specs are optional aids. They do not replace AIDP route selection. If the selected route requires planning and no tool-native/external planner is available, use AIDP-native planning in `.aidp/work.md`.

For architecture, ownership, API, state/data, runtime, packaging, or other boundary-affecting work, consult `.aidp/blueprint.md` as required by the selected route.

Monitor-readable blocks, if present, are projections in `.aidp/*`. Do not place monitor state in this router.

If monitor/open-ledger signals show high or critical consolidation pressure, or high-severity derived warnings, surface that to the operator before risky continuation or closure. Do not auto-consolidate or rewrite canon from monitor output.

Do not claim monitor scores, consolidation pressure, or derived warnings unless monitor output was read or computed from current `.aidp/*` projections and git/worktree state. If unavailable, say the signal was not checked.

This file is a router, not a source of repository truth.

Document intake: new docs/specs/PRDs/tickets are observations until processed through AIDP `docs-operator` document-intake with approval. Do not treat external documents as canon by themselves.
Before product/source/config/test writes, `.aidp/work.md` must already contain a matching active item; a verbal promise is not enough.

<!-- aidp-router:end -->

Edits outside the managed block are operator/project-owned. Refresh only the managed block during AIDP router updates.
