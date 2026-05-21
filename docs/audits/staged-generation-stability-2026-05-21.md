# Staged Generation Stability Audit - 2026-05-21

## Scope

This audit covers the post-LangGraph staged generation path:

`graph scaffold -> validation -> evidence activities/clues/claims -> validation -> finales/recaps -> final validation/repair -> pack id normalization -> persist`.

The audit used live Gemini through `/api/packs/generate`, product-flow API operations, negative-flow checks, and targeted regression fixes. Raw Gemini output was not copied into this report; retained evidence is sanitized run IDs, trace IDs, issue codes, stage status, counts, and leak checks.

Monitor dashboard state was not checked.

## Baseline

| Check | Result |
| --- | --- |
| `pnpm --filter @frontier-forge/generator-core test` | Passed |
| `pnpm --filter @frontier-forge/api test` | Passed |
| `pnpm test` | Passed |
| `pnpm lint` | Passed |
| `pnpm typecheck` | Passed |
| `pnpm test:e2e:isolated` | Passed |
| `pnpm db:migrate` | Passed |
| `pnpm dev:build` | Passed |
| `docker compose ps` | API/editor/Postgres/Redis/MinIO healthy |
| `curl http://127.0.0.1:4000/health` | `200`, Gemini key configured, model `gemini-2.5-pro` |

## Live Gemini Matrix

Evidence file: `/private/tmp/staged_audit_1779350714103.json`.

| # | Scenario | Result | Run / Trace | Pack Result | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | `minimal_valid` | `200` | `run_generation_1779350714214_c2059d` / `trace_run_generation_1779350714214_c2059d` | `pack_staged_audit_1779350714103` v1 | Saved valid pack. Warning: requested 3 nodes, generated 4. |
| 2 | `compact_valid` | `200` | `run_generation_1779350851133_a4fdfb` / `trace_run_generation_1779350851133_a4fdfb` | `pack_staged_audit_1779350714103_draft_mpf7mw4t` v1 | Saved valid pack. Warnings: activities 5/6, finales 4/3. |
| 3 | `compact_repeat_same_brief_a` | `200` | `run_generation_1779350986599_390481` / `trace_run_generation_1779350986599_390481` | `staged_audit_1779350714103_pack` v1 | Saved valid pack. Warning: finales 4/3. |
| 4 | `compact_repeat_same_brief_b` | `422` before fix | `run_generation_1779351120443_3ee83a` / `trace_run_generation_1779351120443_3ee83a` | No pack saved | Failure evidence showed checkpoint/orchestration detail could leak into final trace message. Fixed. |
| 5 | `default_new_campaign` | `200` | `run_generation_1779351250198_046f16` / `trace_run_generation_1779351250198_046f16` | `staged_audit_1779350714103` v1 | Saved valid pack. Warning: activities 6/10. |
| 6 | `regenerate_default_campaign` | `200` | `run_generation_1779351396687_49d991` / `trace_run_generation_1779351396687_49d991` | `staged_audit_1779350714103` v2 | Regeneration incremented version and produced valid pack. |
| 7 | `project_context_heavy` | `200` | `run_generation_1779351565303_78dfe4` / `trace_run_generation_1779351565303_78dfe4` | `staged_audit_1779350714103_draft_mpf821lq` v1 | Saved valid pack. Context-influenced result present. |
| 8 | `must_include_avoid` | `422` before fix | `run_generation_1779351693524_5e7876` / `trace_run_generation_1779351693524_5e7876` | No pack saved | Final validation failed on `design.claim_without_finale`; final repair did not run. Fixed. |
| 9 | `constraint_conflict_finales` | `200` | `run_generation_1779351820417_20aa94` / `trace_run_generation_1779351820417_20aa94` | `pack_staged_audit_1779350714103_draft_mpf87sl2` v1 | Saved valid pack. Warning: requested 2 finales, normalized to 3. |
| 10 | `large_constraints` | `422` before fix | `run_generation_1779351961768_998933` / `trace_run_generation_1779351961768_998933` | No pack saved | Provider/evidence stage failure plus trace sanitization gap. Fixed sanitization path. |
| 11 | `large_regenerate_existing` | Skipped | n/a | n/a | Blocked precondition because run 10 did not save a large pack. |
| 12 | `non_english_brief` | `422` before fix | `run_generation_1779352122618_031d6f` / `trace_run_generation_1779352122618_031d6f` | No pack saved | Provider/scaffold failure plus trace sanitization gap. Fixed sanitization path. |

Acceptance interpretation: 8 of 11 executed live matrix runs saved valid packs before fixes; the failed runs did not save packs. The failure diagnostics exposed two confirmed implementation defects, fixed below. One scenario was skipped because its prerequisite failed.

## Product Flow Audit

Evidence file: `/private/tmp/staged_audit_product_flow_1779350714103.json`.

Pack under test: `staged_audit_1779350714103`, from `regenerate_default_campaign`.

| Flow | Result |
| --- | --- |
| Source JSON download | `200`, bytes returned |
| Structured node description edit | `200`, version created |
| Structured edge condition edit | `200`, version created |
| Activity option/effects edit | `200`, version created |
| Prop transition edit | `200`, version created |
| Clue references edit | `200`, version created |
| Claim references edit | `200`, version created |
| Finale references edit | `200`, version created |
| Versions after edits | `200`, version count reached 9 |
| Validation after edits | `200`, status `pass`, score `100`, no issue codes |
| Simulation | `200`, completion rate `1`, path coverage `1` |
| Approval | `200` |
| ZIP export | `200`, files `content_pack.json`, `validation_report.json`, `simulation_report.json` |
| Source/version/ZIP downloads | `200` |
| JSON import dry-run | `200` |
| JSON import as new campaign | `200` |
| JSON import as new version | `200`, version 10 |
| ZIP import as new campaign | `200` |
| ZIP import as new version | `200`, version 11 |
| Ops check | `200`, stale run count visible, queue/storage/provider state returned |

## Negative Flow Checks

| Check | Result |
| --- | --- |
| Invalid JSON import | `400`, clear message: imported source is not valid JSON |
| Invalid ZIP without `content_pack.json` | `422`, clear message: ZIP import must contain `content_pack.json` |
| `generationMode: "one_shot"` | `400`, rejected as invalid request |
| Export with missing pack | `404`, no phantom artifact |
| Failed generation persistence | Failed live runs saved no pack/version |
| Historical/stale runs | Ops returned stale run information without breaking response |

## Findings And Fixes

### Finding 1: Checkpoint persistence could fail generation and leak internals

- Priority: P1, bordering P0 for observability hygiene.
- Classification: API persistence / diagnostics.
- Evidence: `compact_repeat_same_brief_b`, `large_constraints`, and `non_english_brief` traces showed that checkpoint/orchestration errors could surface raw persistence details in `finalMessage`.
- Expected: checkpoint persistence failure should be recorded as sanitized trace metadata and must not expose SQL, params, checkpoint state, secrets, or raw env data.
- Fix:
  - Added a checkpoint sequence independent from stage attempt number so repeated stage events cannot reuse checkpoint IDs.
  - Made checkpoint persistence non-fatal for generation.
  - Added sanitized internal/provider failure messages and truncation.
  - Added API regression proving failed checkpoint persistence does not leak `Failed query:` or secret marker text.
- Files:
  - `apps/api/src/product-service.ts`
  - `apps/api/src/server.test.ts`

### Finding 2: Final validation blocked final repair

- Priority: P1.
- Classification: repair gap / staged workflow boundary.
- Evidence: `must_include_avoid` and the first post-fix live smoke failed on `design.claim_without_finale`; existing deterministic repair knew how to attach orphan claims to a finale, but `validate_final_pack` threw before `repair_final_pack` could run.
- Expected: final validation failures should be recorded, then safe final repair should run before hard-failing.
- Fix:
  - Changed `validate_final_pack` to record failed final validation and continue into `repair_final_pack`.
  - Added generator-core regression where a final-pack-only orphan claim is repaired inside the staged workflow and final validation passes.
- Files:
  - `packages/generator-core/src/index.ts`
  - `packages/generator-core/src/index.test.ts`

### Finding 3: Settings adherence is observable but still imperfect

- Priority: P2.
- Classification: prompt/settings control.
- Evidence: several successful runs returned valid packs but with settings warnings, especially activity/finale count mismatches.
- Status: not patched in this audit because it is not a correctness failure and the UI/API already expose warnings. Future work should improve stage-specific prompts and post-generation count reconciliation.

## Regression Proof After Fixes

| Check | Result |
| --- | --- |
| `pnpm --filter @frontier-forge/generator-core test` | Passed, 24 tests |
| `pnpm --filter @frontier-forge/generator-core typecheck` | Passed |
| `pnpm --filter @frontier-forge/api test` | Passed, 28 tests |
| `pnpm --filter @frontier-forge/api typecheck` | Passed |
| `pnpm test` | Passed |
| `pnpm lint` | Passed |
| `pnpm typecheck` | Passed |
| `pnpm test:e2e:isolated` | Passed, 3 Playwright tests |
| `pnpm dev:build` | Passed |
| `docker compose ps` | API/editor healthy after rebuild |
| `curl http://127.0.0.1:4000/health` | `200` |

## Final Live Smoke After Fixes

Evidence file: `/private/tmp/post_final_repair_smoke_1779353228639.json`.

- HTTP status: `200`
- Run: `run_generation_1779353228687_968720`
- Trace: `trace_run_generation_1779353228687_968720`
- Generation mode: `staged`
- Pack: `post_final_repair_smoke_1779353228639` v1
- Counts: 5 nodes, 4 edges, 6 activities, 5 clues, 3 claims, 3 finales, 21 recap atoms.
- Settings warnings: none.
- Stage result: all 13 stages succeeded through `persist_pack_version`.
- Trace leak check: no `Failed query:`, no `params:`, no `SECRET_CHECKPOINT_STATE`.

## Remaining Risks

- Live provider 502s still happen and should remain expected operational failure modes; the important behavior is clear failure with no invalid persistence and useful trace.
- Count adherence needs more prompt/repair tuning if exact shape controls are product-critical.
- UI trace inspection should keep using sanitized DTOs only; raw checkpoint state or raw Gemini bodies should not become visible.

## Retained Dev State

This audit intentionally retained local DB rows, traces, checkpoints, packs, versions, exports, and MinIO objects from live smoke/audit runs. Temporary sanitized evidence was retained under `/private/tmp`:

- `/private/tmp/staged_audit_1779350714103.json`
- `/private/tmp/staged_audit_product_flow_1779350714103.json`
- `/private/tmp/post_final_repair_smoke_1779353228639.json`
