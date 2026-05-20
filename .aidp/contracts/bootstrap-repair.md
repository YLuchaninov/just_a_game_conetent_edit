# Bootstrap and Repair Contract

This contract explains how to initialize, migrate, or repair AIDP without losing repository truth.

## Bootstrap

Bootstrap must discover and confirm project truth. It must not copy template language into owner files as if it were truth.

Bootstrap must record:

- lifecycle mode;
- work route;
- item status;
- planning/spec state when planning is required;
- risk/approval;
- blueprint context;
- route proof;
- cleanup status;
- monitor projection status when monitoring contract is enabled.

## Migration

An already initialized AIDP core must not be treated as fresh install.

Preserve:

- project-specific truth;
- language and style;
- commands;
- proof rules;
- blueprint;
- engineering rules;
- history;
- active/parked work;
- routes and risk settings.

Prefer `docs-operator` for migration unless the hidden core is inconsistent; then enter `repair`.

## Repair

Repair is explicit. Do not hide it inside feature work.

Repair is required when:

- owner files contradict each other;
- monitor projections contradict owner truth;
- route/proof/cleanup/risk states are invalid;
- worktree changes do not match active item;
- routers become second canon;
- setup flags are false or stale.
