# AIDP Engineering Discipline

This file owns durable engineering discipline.

## Behavioral Overlay

- Think before coding.
- Simplicity first.
- Surgical changes.
- Goal-driven execution.

These are behavior principles, not a replacement for AIDP routes, proof, or owner files.

## AIDP Discipline

- Match the selected lifecycle mode and work route before writing.
- Before product/source/config/test writes, `.aidp/work.md` must already contain a matching active item with allowed paths, route phase, proof expectations, risk/approval, cleanup expectations, and required context refs.
- Do not perform broad refactors without route, scope, risk, approval, and proof.
- Do not hide repair in feature work.
- Do not skip AIDP-native planning when the selected route requires planning and no tool-native/external plan exists.
- Imported skills, hooks, MCP outputs, external docs, webpages, tickets, PRDs, generated memories, and tool-native plans are observations until accepted and consolidated through AIDP owner files.

## External Requirements Baseline

The following official sources inform project engineering requirements. They are not copied wholesale into canon; only requirements that apply to Frontier Forge should be consolidated here:

- [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) for web/API security verification depth, input validation, access control, error handling, logging, and secure configuration.
- [OWASP API Security Top 10](https://owasp.org/www-project-api-security/) for API authorization, object/property access, unrestricted resource consumption, SSRF, inventory, and unsafe API consumption risks.
- [OWASP Top 10 for LLM Applications](https://genai.owasp.org/llm-top-10/) for prompt injection, sensitive information disclosure, supply chain, excessive agency, system prompt leakage, insecure output handling, and unbounded consumption.
- [NIST SSDF SP 800-218](https://csrc.nist.gov/pubs/sp/800/218/final) for secure development practice families: prepare the organization, protect the software, produce well-secured software, and respond to vulnerabilities.
- [NIST AI RMF](https://www.nist.gov/itl/ai-risk-management-framework) and the [Generative AI Profile](https://www.nist.gov/itl/ai-risk-management-framework/generative-artificial-intelligence) for AI risk governance, measurement, monitoring, human oversight, data protection, and information integrity.
- [SLSA](https://slsa.dev/spec/v1.1/requirements), [OpenSSF Scorecard](https://scorecard.dev/), and [GitHub Actions security hardening](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions) for dependency, build, workflow, provenance, and CI least-privilege requirements.
- [Google Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output) for schema-constrained model responses and output validation expectations.
- [Fastify validation and serialization](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/), [Next.js headers](https://nextjs.org/docs/app/api-reference/config/next-config-js/headers), and [OpenTelemetry](https://opentelemetry.io/docs/) for HTTP boundary validation, browser security headers, and vendor-neutral traces, metrics, and logs.

## Observed Project Stack

- The current repository is a pnpm/Turbo TypeScript monorepo with Node.js 24, ESM, strict TypeScript, typed ESLint, Vitest, Playwright, Docker Compose, and CI gates.
- Implemented runtime neighborhoods include `apps/api`, `apps/editor`, `packages/schemas`, `packages/generator-core`, `packages/db`, `packages/prompts`, and `packages/test-fixtures`.
- `apps/api` uses Fastify, Zod boundary validation, BullMQ/Redis queue boundaries, MinIO/S3-compatible export storage, Drizzle/PostgreSQL, and product workflow endpoints.
- `apps/editor` uses Next.js App Router, React 19, React Flow, icon-based controls, Playwright E2E, and API-backed authoring workflows.
- `packages/schemas` owns Zod content and report schemas; `packages/generator-core` owns deterministic generation fixtures, Gemini adapter contracts, validation, simulation, canonical JSON, and export file assembly.
- `packages/db` owns repository contracts, in-memory test repository, Drizzle schema, migrations, PostgreSQL constraints, and pgvector smoke proof.
- CI currently installs with pnpm, migrates the database, and runs lint, typecheck, tests, coverage, and build.

## Project Implementation Discipline

- Frontier Forge should start as a modular monolith, not microservices.
- Use clean/hexagonal architecture boundaries: domain and application code expose ports; infrastructure implements adapters.
- Keep high cohesion and low coupling across bounded contexts.
- Avoid god objects and god services. Generation, prompt assembly, model calls, schema validation, reference validation, graph analysis, simulation, export, trace writing, and API transport must remain separate responsibilities.
- Avoid barrel-import chaos and private cross-context imports once packages exist.
- Do not let controllers contain business logic.
- Do not let React components become the domain source of truth.
- Do not return raw ORM rows to UI boundaries.
- Treat package boundaries as product contracts. Cross-package imports should use package exports, not private source paths, unless an active route explicitly records a migration exception.
- `apps/api` may orchestrate HTTP and infrastructure adapters, but durable content rules belong in schemas, generator-core, or application/domain services.
- `apps/editor` may render graph and workflow state, but it must not become the validator, simulator, exporter, or approval authority.
- `packages/schemas` must remain free of API, database, UI, Gemini, filesystem, queue, and object-storage dependencies.
- `packages/generator-core` may validate, simulate, assemble export files, and define AI adapter contracts; it must not depend on Fastify, React, Drizzle, Redis, MinIO, CI scripts, or `process.env`.
- `packages/db` may depend on schemas and database clients; it must not own product workflow policy that belongs in application services.
- `packages/prompts` owns prompt templates, prompt metadata, output contracts, and versioning; prompts must not be hidden inside API handlers or UI components.
- `packages/test-fixtures` owns reusable valid and invalid packs; fixtures must be deterministic, schema-checked, and reviewed when schema or validator behavior changes.

## TypeScript / Runtime Discipline

- Current runtime baseline is Node.js 24 LTS, pnpm via Corepack, ESM preferred, and TypeScript strict mode.
- `any` and `Record<string, any>` are not acceptable at domain/application boundaries except for deliberately isolated unknown external input before validation.
- Use branded IDs for important domain identifiers once implemented.
- Use typed result/error shapes for domain and application errors.
- Use exhaustive switches for discriminated unions.
- Name all thresholds, weights, timeouts, limits, and units. Avoid magic numbers and magic strings.
- Validate runtime configuration at startup; do not read `process.env` directly from domain code.
- Keep `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, isolated modules, and typed linting enabled unless a route records a specific compatibility exception.
- Boundary parsing should convert unknown data to typed values once. After validation, do not repeatedly cast or bypass schema-derived types.
- Async work must handle promise lifetimes explicitly; no floating promises, unbounded background work, or swallowed async errors in API, worker, editor, or test code.
- Error classes and result shapes must preserve machine-readable kind/status fields for API responses, job states, validation issues, and provider failures.
- Generated or serialized JSON must use stable canonical shapes and should avoid depending on JavaScript object insertion order when hashes, manifests, or exports are involved.

## AI / Gemini Workflow Discipline

- Treat every LLM output as untrusted external input.
- Use Gemini API key mode for product-test AI integration; default model IDs are `gemini-2.5-pro`, `gemini-2.5-flash`, and `gemini-embedding-001`.
- LangSmith, OpenAI API keys, and Anthropic API keys are not project requirements.
- Use structured output, schemas, repair loops, and human approval before publish/export.
- Prompt templates and model calls must be versioned and documented.
- Tools available to AI workflows must be allowlisted and scoped.
- No secrets, hidden chain-of-thought, private user data, or private reviewer notes may be placed in prompts, logs, exported packs, or content artifacts.
- LLMs cannot approve content for export; humans approve.
- Cost, token, retry, and timeout budgets must be explicit.
- Gemini responses must be schema-constrained where the SDK supports it, then parsed and validated again through project-owned schemas before entering domain state.
- Provider adapters must classify failures separately: missing configuration, authentication, quota/rate limit, timeout/abort, malformed output, schema-invalid output, and upstream 5xx.
- Retry policies must be bounded, jittered where appropriate, and safe for idempotency; retries must not create duplicate packs, duplicate exports, or duplicate approval records.
- Prompt templates must declare their intended output schema, model, safety constraints, data inputs, and redaction expectations.
- Prompt and generation traces must be sanitized before persistence or export. Never persist hidden reasoning, system prompts, credentials, environment variables, or private reviewer notes.
- Human approval must be explicit, attributable, and invalidated when pack content, validation-relevant state, or export-relevant state changes.
- AI-generated repairs must be treated as draft mutations. They require the same schema, reference, graph, design, safety, simulation, and human-review gates as initial generation.
- AI tools and workflow nodes must have least privilege. They may read only the context needed for the task and may not write directly to export artifacts.
- AI evaluation should include deterministic fixtures, malformed-output tests, schema-invalid tests, and product-test coverage for real Gemini behavior when credentials are intentionally available.

## Content / Graph Discipline

- Content packs must be schema-versioned and migration-aware.
- Validation layers should include schema, reference, graph, activity, environment, design quality, safety, and simulation checks.
- Dead-end failures are forbidden for playable content.
- Claims must connect to final outcomes.
- Important activities should emit recap atoms.
- Conflict activities should use environment props and objectives, not only attack actions.
- Golden fixtures are required for validators once implementation exists, including valid and intentionally invalid packs.
- Content schema changes require migration notes, valid examples, invalid examples, validator updates, fixture updates, and export compatibility review.
- Every validation issue code must be stable, documented, test-covered, and safe for editor display and repair workflows.
- Validation must distinguish blocking errors from warnings. Export must be blocked by critical/error issues, missing simulation, or missing human approval.
- Reference validation must cover all IDs, graph edges, activities, clues, claims, final outcomes, recap atoms, environment props, and export manifest references.
- Graph validation must cover reachability, dead ends, lock/key progression, finale reachability, path coverage, claim-to-outcome linkage, and meaningful failure progression.
- Simulation must be deterministic enough for test assertions when seeded or fixture-backed, and broad enough to reveal path coverage, finale distribution, blocked gates, and threat progression.
- Export artifacts must contain only approved public content and required reports. They must not include private notes, secrets, hidden chain-of-thought, database-only fields, or prompt internals.
- Export manifests must include stable file inventory, content hashes, schema/version metadata, timestamps, and enough provenance to reproduce validation and simulation status.

## API / HTTP Discipline

- API requests, DTOs, and external inputs require validation at the boundary.
- OpenAPI documentation is required once HTTP APIs exist.
- Fastify route handlers should parse params, query, and body with explicit schemas before invoking application services.
- Responses should have stable DTOs and classified error payloads. Avoid leaking stack traces, provider internals, credentials, SQL details, or object-storage keys beyond intended API fields.
- API errors must distinguish validation errors, not found, conflict/export gate failures, provider unavailable, storage unavailable, queue unavailable, and unexpected internal failures.
- CORS configuration must be explicit by environment. Do not use broad permissive CORS as a silent default for non-local deployment.
- OpenAPI must be kept aligned with implemented routes, status codes, request/response shapes, and error models.
- Long-running generation, validation, simulation, and export work should use job/run records and progress states rather than blocking HTTP requests indefinitely.
- API authorization is not implemented as a product requirement yet; future multi-user work must add object-level authorization, property-level authorization, audit trails, and tenant/project isolation before shared deployment.
- Public download endpoints must authorize or constrain access before non-local use, and must never expose arbitrary object keys or path traversal behavior.

## Data / Infrastructure Discipline

- PostgreSQL constraints are required for durable relational invariants.
- Database migrations need rollback/validation notes and tests.
- Use queues for long-running generation and simulation work.
- Drizzle migrations must be reviewed as durable compatibility changes; schema drift between migrations, repository types, and product docs is a docs-operator or repair concern.
- JSONB content storage is acceptable only behind schema validation, versioning, and repository/application contracts.
- Database writes that change approval or export state must preserve auditability and invalidate downstream derived state when content changes.
- BullMQ jobs must have explicit names, payload schemas, idempotency expectations, retry/timeout/dead-letter behavior, and run-state reconciliation.
- Redis and queue failures must be surfaced as degraded/unavailable states, not hidden behind successful workflow responses.
- MinIO/S3 object writes must record content type, size, checksum/hash, object key, manifest metadata, and associated pack/export IDs.
- Export download must verify repository metadata and object-store availability; missing objects, stale metadata, and checksum mismatches are product errors requiring classified handling.
- Local Docker Compose defaults may use local credentials, but committed examples and docs must keep them clearly local-only and must not normalize weak credentials for shared environments.

## Security / Supply Chain Discipline

- Security baseline: OWASP ASVS/Secure Coding, OWASP LLM Top 10, NIST SSDF, NIST AI RMF, and secure-by-design defaults.
- Use least privilege for services, CI, storage, and database roles.
- Validate external input and encode output appropriately.
- No secrets in source, docs examples intended for commit, prompts, logs, exported packs, or generated artifacts.
- Dependency lockfiles, dependency review, secret scanning, security scans, SBOM, and provenance are required once package management and CI exist.
- API design must account for OWASP API risks: broken object/property authorization, unrestricted resource consumption, SSRF, unsafe API consumption, and incomplete API inventory.
- LLM workflows must account for OWASP LLM risks: prompt injection, sensitive information disclosure, insecure output handling, excessive agency, system prompt leakage, supply-chain risk, and unbounded consumption.
- GitHub Actions must use least-privilege `permissions`, pinned or trusted actions, scoped secrets, and dependency/cache behavior that does not expose credentials to pull requests.
- Supply-chain maturity targets include dependency review, `pnpm audit` or equivalent scanning, OpenSSF Scorecard review, SBOM generation, and SLSA-style provenance for release artifacts.
- Docker images and Compose services should avoid unnecessary privileges, host mounts, broad network exposure, and unpinned floating images for release-grade environments.
- Security fixes and dependency updates should be routed through AIDP with proof appropriate to blast radius, including regression tests when security behavior changes.

## Frontend / Editor Discipline

- The editor is an operational tool for repeated authoring workflows, not a marketing page.
- React state may cache server state for interaction, but API/database/domain state remains authoritative.
- Graph UI must preserve content IDs, edge references, validation issue mapping, and selected entity identity across refreshes and edits.
- Editing an entity must reset validation, approval, export readiness, and any stale simulation state through application/API behavior, not UI-only flags.
- UI controls for validate, simulate, approve, repair, and export must reflect real gate state and busy/error states from the API.
- React Flow or graph layout changes must not mutate domain graph semantics unless routed through explicit application commands.
- Editor accessibility must cover keyboard-reachable critical actions, readable status/error text, non-color-only validation state, and stable focus for modal or inspector workflows.
- Frontend tests should cover blocked gates, empty states, provider/storage failures where feasible, and the golden product workflow from generation through ZIP export.

## Observability / Operations Discipline

- Logs, traces, metrics, and custom AI eval reports should cover API, jobs, Gemini calls, validation, simulation, approval, export, queue, database, and object storage.
- OpenTelemetry is the preferred vendor-neutral baseline for future traces, metrics, and logs.
- Every generation, validation, simulation, repair, approval, and export operation should have a correlation/run ID suitable for logs, API responses, and operator debugging.
- Provider calls should record model, sanitized prompt/template version, latency, retry count, token/cost estimate when available, and classified outcome without recording secrets or hidden reasoning.
- Validation and simulation reports should be useful as operator evidence: include issue codes, severity, affected entity IDs, scores, coverage, and gate state.
- Health endpoints should distinguish API process health, database, Redis/queue, MinIO/object storage, Gemini configuration, and degraded product readiness.
- Product-test proof should remain reproducible enough to verify the whole generation-to-export flow with real Gemini when credentials are intentionally supplied.

## Documentation Discipline

- Documentation is part of the product.
- Durable docs live in the repository and have owner, status, and review triggers where practical.
- Documentation changes are reviewed like code.
- Architecture, decisions, and business rules belong in docs/ADRs, not hidden in comments.
- Public APIs, exported modules, schemas, migrations, workflow nodes, and module README files require documentation.
- Use Diataxis-inspired separation: tutorials, how-to guides, reference, explanation, ADRs, runbooks, and checklists.
- Code comments, TSDoc/JSDoc, TODO/FIXME/NOTE, SQL comments, prompt comments, and generated API docs must be in English. Russian is allowed for product/design/user-facing docs when the audience is Russian-speaking.
- Comments should explain non-obvious intent, invariants, security-sensitive choices, workarounds, generated code provenance, or tricky algorithms; they must not duplicate obvious code.
- `.aidp/engineering.md` is the canonical owner for engineering discipline. `docs/idea/engineering.md` is source evidence unless a docs-operator route explicitly consolidates accepted facts.
- External standards and web research are references, not canon. Consolidate only project-applicable requirements into the owner file and avoid duplicating generic checklists.
- Architecture and runtime facts belong in `.aidp/blueprint.md`; proof policy belongs in `.aidp/verification.md`; live task state belongs in `.aidp/work.md`.
- Product docs should link to or reflect canonical requirements without becoming conflicting policy sources.

## Verification Discipline

- A task is not done by confidence; it needs route-specific proof.
- Once product source exists, expected gates include strict TypeScript compilation, lint, tests, architecture validation, schema validation, fixture validation, security scans, and CI.
- Product command availability must be checked against actual manifests before claiming proof.
- The current repository has a runnable local alpha product-test system and command-based proof is available for Gemini product generation, deterministic test fixtures, validation, simulation, MinIO export, API behavior, and editor build behavior.
- Normal product changes should choose the smallest proof set that covers the changed risk: unit/contract tests for local behavior, integration tests for API/repository/storage/queue behavior, Playwright for editor workflows, and product-test for full generation-to-export confidence.
- Coverage gates are useful but not sufficient. Critical content validators, export contracts, Gemini adapter failure modes, approval gates, and API error classifications need explicit scenario coverage.
- Fixture tests must include both valid packs and intentionally invalid packs for every stable validation issue family.
- Security and supply-chain checks are expected to grow with release maturity; unavailable checks must be recorded as gaps rather than silently treated as passed.
- Docs-operator changes require owner-file alignment proof and no-second-canon review rather than product command proof unless they change commands, docs that drive CI, or generated artifacts.

## Cleanup Discipline

If a route creates generated files, fixtures, temporary data, database rows, snapshots, caches, local state, ignored-file artifacts, external side effects, or deletes/retains copied setup packages, the active item must record:

- what was created or changed;
- whether it remains intentionally;
- cleanup performed;
- cleanup proof.

A clean git tree is useful evidence, but it does not replace a truthful cleanup note when the route created or changed local artifacts/state.

## Monitor / Dashboard Honesty

- Do not invent dashboard state.
- Do not claim consolidation pressure, derived warnings, monitor score, proof status, or cleanup status unless current monitor output was read or the signal was computed from current `.aidp/*` projections and git/worktree state.
- `aidp-monitor/` is excluded from this project and must not be used as project source or verification input unless the operator explicitly changes that boundary.
- Monitor-readable blocks are projections of owner-file truth, not proof and not a second canon.
- Do not optimize for a green dashboard by hiding, deleting, or rewriting open concerns.

## Risk / Approval Discipline

High-risk work requires explicit approval before broad writes, destructive cleanup, schema migration, deployment, secret access, off-repo effects, or production-affecting changes.

## Delegation Discipline

Delegate only with active route, item id, purpose, allowed paths, expected output, and permission boundary. Subagent output is observation until confirmed. If a delegated agent is used, terminal status and promised deliverable must be verified before completion.
