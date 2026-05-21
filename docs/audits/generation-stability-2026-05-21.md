# Generation Stability Audit - 2026-05-21

## Scope

Цель аудита: проверить устойчивость Gemini generation и основных product-flow операций через воспроизводимые прогоны, trace evidence и targeted fixes. Monitor dashboard/check не запускался; этот отчет основан на AIDP state, Docker/API runtime, тестах, API responses и generation traces.

## Baseline Proof

| Check | Result |
| --- | --- |
| `pnpm test:e2e:isolated` | Pass, 3 Playwright scenarios |
| `pnpm test` | Pass |
| `pnpm lint` | Pass |
| `pnpm typecheck` | Pass |
| `pnpm --filter @frontier-forge/api test` | Pass, 27 tests before targeted fixes |
| `pnpm --filter @frontier-forge/generator-core test` | Pass, 21 tests after targeted fixes |
| `docker compose ps` | API/editor/Postgres/Redis/MinIO healthy |
| `curl http://127.0.0.1:4000/health` | 200, Gemini key configured, object storage ready |
| Final rebuilt Docker live smoke | Pass, `run_generation_1779344930085_b0b27a`, attempt 1, no repair |

## Live Gemini Matrix

Live budget: 6 generation calls.

| Scenario | Run / Trace | Result | Attempts | Counts / Version | Key Findings |
| --- | --- | --- | --- | --- | --- |
| `compact_valid` | `run_generation_1779343100810_0122e4` / `trace_run_generation_1779343100810_0122e4` | Success | 3 | v1, 5 nodes, 6 edges, 6 activities, 5 clues, 3 finales | Attempt 1 failed domain validation after repair; attempt 2 schema failed; attempt 3 passed and persisted. |
| `default_singing_mine_repeat_a` | `run_generation_1779343284495_4fca94` / `trace_run_generation_1779343284495_4fca94` | 422, no save | 3 | none | Final blocker: `design.clue_without_claim_support`. |
| `default_singing_mine_repeat_b` | `run_generation_1779343518925_e46ed3` / `trace_run_generation_1779343518925_e46ed3` | 422, no save | 3 | none | Schema fail then repeated domain blockers: `activity_without_recap`, `failure_dead_end`, `conflict_without_noncombat_option`, `clue_without_claim_support`. |
| `regenerate_existing` | no Gemini call | 400 | 0 | none | Audit precondition issue: previous scenario had no pack to regenerate. API correctly refused invalid request. |
| `large_constraints` | `run_generation_1779343725737_e98690` / `trace_run_generation_1779343725737_e98690` | 422, no save | 3 | none | Schema fail, then domain fail, then provider timeout. Large one-shot pack generation remains brittle. |
| `constraint_conflict` | `run_generation_1779343984062_14cd38` / `trace_run_generation_1779343984062_14cd38` | Success repaired | 3 | v1, requested 2 finales, generated 3 | UI/API warning worked: `Requested 2 finales, generated 3.` |
| `regenerate_existing_compact` | `run_generation_1779344187840_60ddcc` / `trace_run_generation_1779344187840_60ddcc` | Success repaired | 2 | `audit_compact_mine_100761` v2 | Repair fixed second attempt; version increment and trace were observable. |

## Product Workflow Pass

Pack used: `audit_compact_mine_100761`.

| Step | Result |
| --- | --- |
| Load workspace/source pack | 200 |
| Structured-equivalent edit via API | 200, draft retained |
| Validate | Pass, score 84, warnings: `activity_without_recap`, `recap_coverage_low` |
| Simulate | 200, completionRate 1, pathCoverage 1 |
| Approve | 200, status approved |
| Export ZIP | 200, `export_audit_compact_mine_100761_1779344359170`, 3 files |
| Download source JSON | 200, 19093 bytes |
| Import JSON as new campaign | 200, validation pass |
| Import ZIP as new campaign/version | 200, validation pass |

## Failure And Recovery Pass

| Case | Result | Classification |
| --- | --- | --- |
| Invalid import JSON | 400, clear message: source is not valid JSON | expected |
| Stale generation run in `/api/ops` | surfaced as stale, not normal running | expected |
| Historical failed generation before trace feature | trace endpoint 404 | expected legacy state |
| New failed generation after trace feature | trace endpoint 200 with final stage and issue codes | expected |
| Missing target import test | API returned generic invalid request in one manual probe | P2 UX/API clarity gap |

## Root Cause Clusters

| Issue Code | Frequency / Impact | Root Cause Classification | Best Fix |
| --- | --- | --- | --- |
| `design.activity_without_recap` | repeated live blocker | prompt contract + repair gap | Prompt must explicitly require recap effects; repair can add a valid recap atom and effect. |
| `design.failure_dead_end` | repeated live blocker | validator mismatch + repair gap | Prompt must require failure progress; repair can add `costlyProgress`. |
| `design.claim_not_acquireable` | repeated live blocker | prompt contract + repair gap | Prompt must require every claim to be granted; repair can add an `addClaim` effect. |
| `design.clue_without_claim_support` | final blocker in failed run | prompt contract + repair gap | Prompt must require clue/claim bidirectional support; repair can link clue to a claim and claim source. |
| `design.conflict_without_noncombat_option` | repeated blocker | prompt contract + repair gap | Prompt must require non-force conflict option; repair can convert one option to technical/social. |
| `schema_parse_failed` | occasional | structured-output/schema complexity | Keep trace; longer term consider staged generation. |
| `provider_timeout` on large pack | one large scenario | infra/provider + one-shot complexity | Longer term staged generation or adaptive timeout. |

## Fixes Applied In This Audit

- Added a compact Gemini validation contract to the prompt so retry attempts target the actual domain rules, not only JSON shape.
- Expanded deterministic repair for recurring live blockers:
  - add missing recap atom/effect for `activity_without_recap`;
  - add costly failure progress for `failure_dead_end`;
  - convert one conflict option to non-combat for `conflict_without_noncombat_option`;
  - grant missing claims for `claim_not_acquireable`;
  - link unsupported clues to claims for `clue_without_claim_support`.
- Added generator-core regression coverage proving the repair handles the recurring live issue cluster and still returns a validation-passing pack.

## Final Runtime Proof After Fix

After rebuilding Docker images and restarting API/worker/editor, a compact live Gemini generation was run against `http://127.0.0.1:4000/api/packs/generate`.

| Field | Value |
| --- | --- |
| Run | `run_generation_1779344930085_b0b27a` |
| Trace | `trace_run_generation_1779344930085_b0b27a` |
| Pack | `audit_patch_smoke_mine_pack` |
| Version | 1 |
| HTTP status | 200 |
| Attempts | 1 |
| Repair applied | false |
| Settings warnings | none |
| Trace result | provider 200, schema pass, validation pass, persistence pass |
| Prompt proof | Trace prompt excerpt includes the new `Validation contract:` block |

## Open Follow-Ups

| Priority | Item | Rationale |
| --- | --- | --- |
| P1 | Re-run a bounded live smoke after rebuilt Docker images include the prompt/repair patch | Confirms real Gemini behavior improves with the new contract. |
| P1 | Consider staged generation for large constraints | One-shot full-pack generation times out or schema-fails under larger targets. |
| P2 | Improve schema-invalid trace details with Zod path summaries | Current `schema_parse_failed` identifies stage but not field-level paths in operator summary. |
| P2 | Improve missing-target import error text | Manual probe showed a generic invalid request in one case. |
| P2 | UI should visually separate pass-with-warnings from clean pass | Validation score 84 is pass, but warnings should remain obvious before approve/export. |

## Conclusion

The system is not silently saving invalid packs. Hard Gemini failures create no pack/version, and successful repaired generations are traceable. The main reliability problem is a mismatch between one-shot Gemini output and app-specific domain validators. The applied prompt contract plus targeted repair addresses the highest-frequency blockers found in live traces. Large pack generation remains the main architectural risk and should move toward staged generation if it keeps failing after this patch.
