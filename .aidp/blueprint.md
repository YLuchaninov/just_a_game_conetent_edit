# AIDP Blueprint

This file owns durable technical truth about the project.

Do not store active task state here. Do not store proof policy here. Do not store human-only onboarding explanations here unless they are durable technical truth.

## Project Summary

Frontier Forge is an authoring-time platform for creating, editing, validating, simulating, reviewing, and exporting adventure-room content packs for a separate game runtime.

The repository currently contains project documentation, AIDP runtime files, and a local single-user alpha product-test system. Implemented product behavior includes Gemini-backed product generation, test-only deterministic fixtures, content schemas, validation, repair, simulation summary generation, human approval gating, canonical JSON export files, MinIO-backed ZIP download, API endpoints, React Flow graph display, golden fixture tests, Drizzle/PostgreSQL migrations with pgvector proof, BullMQ queue boundary, prompt workflow registry, committed Playwright E2E, and CI workflow.

Frontier Forge is not the live game backend. Its production artifact is a versioned static JSON content pack, usually distributed as an export ZIP, that can be imported by a game prototype/runtime.

## Product Boundary

Frontier Forge owns authoring-time workflows:

- adventure brief intake;
- LangGraph/LangChain-assisted content generation;
- human review and repair loops;
- graph-based content editing;
- schema, reference, graph, design quality, safety, and simulation validation;
- versioned content entity storage;
- export of production-ready static JSON content packs.

Frontier Forge does not own live gameplay runtime:

- no live player sessions;
- no server-authoritative player game state;
- no live dice resolution for players;
- no runtime AI narration on each player turn inside the alpha product-test boundary;
- no unvalidated AI JSON exported as production content.

## Architecture

Planned high-level layers:

- Frontend authoring editor: Next.js/React/Tailwind, React Flow for graph editing, Monaco for JSON/schema editing, Zustand or TanStack Store, TanStack Query.
- API server: Node.js/TypeScript, Fastify, Zod validation, CRUD/RBAC/API, progress events, and worker orchestration.
- LangGraph generation worker: LangGraph.js/LangChain.js workflows using Gemini API key mode for crisis pack generation, structured output, repair loops, and human interrupts.
- Validation and simulation worker: graph validation, design quality validation, bot playthroughs, balance and coverage scoring.
- PostgreSQL with pgvector: projects, packs, content entities, versions, graph edges, validation reports, simulation reports, generation checkpoints, embeddings.
- Object storage: MinIO is the required cloud-independent object store for export ZIPs, generated previews, and sanitized prompt logs in the Docker product-test stack.

Local development command contract:

- `pnpm dev` starts source dev with Docker Compose infrastructure services and no Docker image build.
- `pnpm dev:build` starts infrastructure, runs host-side database migrations, builds API/worker/editor images, and starts the full Docker Compose stack.
- `pnpm docker:down` stops Compose services while preserving named volumes.
- `pnpm docker:down:volumes` stops Compose services and deletes named volumes for a clean local database/object store.

Primary data flow:

- author brief enters the API;
- a generation run creates structured draft entities;
- draft entities are stored as versioned content;
- validators produce issues and graph overlays;
- the editor displays graph state and validation issues;
- humans edit, approve, reject, or request AI repair;
- simulation checks playthrough coverage;
- exporter creates canonical JSON pack artifacts;
- the separate game project imports static content packs.

## Planned Repository Boundaries

The monorepo shape is partially implemented. Current and planned ownership neighborhoods are:

- `apps/api`: HTTP API, local product workflow endpoints, health metadata, run SSE, repair, MinIO-backed export download, BullMQ queue boundary, and infrastructure adapters.
- `apps/editor`: authoring UI, React Flow graph view, inspector, validation panel, simulation summary, approval, and export controls.
- `packages/schemas`: content pack, brief, map node, activity, environment prop, validation, simulation, and export schemas.
- `packages/generator-core`: content IDs, slugs, Gemini adapter contract, deterministic test fixtures, validation, simulation summary, canonical JSON, and export file assembly.
- `packages/db`: product repository contract, test-only in-memory repository, and PostgreSQL schema/migrations using Drizzle unless a later ADR changes the decision.
- `packages/prompts`: prompt registry, prompt templates, output contracts, prompt versioning.
- `packages/test-fixtures`: valid and invalid golden packs for validator and export tests.

## Content Pack Boundary

The exported content pack is JSON-first and graph-first. Planned pack entities include:

- crises, regions, map nodes, graph edges, node activities, activity steps and options;
- scenes, dungeon sites, dungeon nodes;
- enemies, boss challenges, environment props;
- side quests, NPC encounters, rumors, clues, mysteries, truth variants;
- NPC relationships, personal hooks, camp events, secrets;
- claims, final outcomes, consequences, recap atoms, story badges, localization.

The pack must represent a playable system, not only prose. Activities connect stakes, actors, choices, checks, consequences, state changes, unlocks, claims, clues, and recap atoms.

## Invariants

- Generated content is untrusted until parsed, schema-validated, reference-validated, graph-validated, design-validated, simulation-validated, and reviewed by a human.
- Human approval is required before publish/export.
- Generation workers must write draft entities, not direct production exports.
- Failures must not dead-end play; failed checks should advance threat, unlock alternatives, create consequences, move enemies, advance time, or otherwise preserve progress.
- Claims must influence or unlock at least one final outcome.
- Important activities should emit recap atoms so post-game chronicles can be assembled from events.
- Conflict activities should use environment props and objectives instead of reducing combat to a plain attack loop.
- Domain/application logic must not depend on React, React Flow, Fastify/NestJS, Drizzle/Prisma, LangChain, LangGraph, vendor SDKs, filesystem, or `process.env`.
- UI displays state and invokes application commands; domain validation must live outside React components.
- PostgreSQL with JSONB and relational graph tables is the planned primary data store; Neo4j may only be an analytical mirror unless a future ADR changes the primary database decision.
- AI generation belongs to authoring time; runtime AI is outside the alpha product-test boundary.
- Product AI provider is Gemini API key mode with `gemini-2.5-pro` for generation, `gemini-2.5-flash` for critic/validator-style LLM tasks, and `gemini-embedding-001` for embeddings.
- LangSmith, OpenAI API keys, and Anthropic API keys are not Frontier Forge product requirements.

## API / Interface Boundaries

Planned public API areas:

- projects;
- packs;
- entities;
- generation;
- validation;
- graph;
- simulation;
- export.

Planned interface constraints:

- DTOs and API requests must be validated at boundaries.
- Public APIs, exported modules, content schemas, migrations, workflow nodes, and package README files require documentation.
- OpenAPI is required once HTTP APIs exist.
- Content schema changes require migration notes, valid/invalid examples, and fixture coverage.
- Export artifacts must use canonical JSON, stable ordering, and manifest/hash metadata.

## State / Data Boundaries

- PostgreSQL stores relational metadata, version history, graph edges, reports, checkpoints, and JSONB content entity bodies.
- pgvector stores embeddings for semantic retrieval over world/style knowledge and prior content.
- Redis/BullMQ is planned for generation and simulation queues.
- MinIO object storage is required for export ZIPs and generated assets/previews in product-test runtime.
- Secrets, including `GEMINI_API_KEY`, must not be stored in content packs, prompts, logs, or exported artifacts.
- Hidden chain-of-thought and private reviewer notes must not be exported.

## Canonical Neighborhoods

- AIDP/runtime work -> `.aidp/AGENTS.md`, `.aidp/os.yaml`, `.aidp/work.md`, `.aidp/routes.md`, `.aidp/verification.md`.
- Architecture or boundary work -> `.aidp/blueprint.md`, `docs/idea/blueprint.md`, `docs/idea/engineering.md`.
- Engineering standards or quality gates -> `.aidp/engineering.md`, `.aidp/verification.md`, `docs/idea/engineering.md`.
- Documentation governance -> `.aidp/engineering.md`, `docs/idea/documentation.md`.
- Future API work -> API boundary in this file, route proof in `.aidp/verification.md`, and future `apps/api` docs/OpenAPI.
- Future editor/UI work -> editor boundary in this file, UI engineering rules in `.aidp/engineering.md`, and future `apps/editor` docs.
- Future schema/pack work -> content pack boundary in this file, verification matrix in `.aidp/verification.md`, future `packages/schemas`, and golden fixtures.
- AI/LangGraph work -> AI invariants in this file, Gemini provider defaults, engineering AI rules, prompt/workflow docs, and generation/simulation proof.
- Delivery/export work -> export boundary in this file, verification delivery gates, object storage/export artifact proof.

## Durable Risks

- The product can collapse into god services that mix prompts, DB, validation, export, UI, and billing. Keep use cases and bounded contexts small.
- LLM outputs can look plausible while breaking schemas, references, graph reachability, safety, or design quality. Treat every AI output as untrusted.
- Content JSON can become unconstrained unless schemas, versioning, migrations, fixtures, and validation remain mandatory.
- The graph editor can become the source of truth if domain validation leaks into React state. Keep domain/application rules outside UI components.
- Runtime boundaries can blur if live game state or runtime AI is added to this repository without an explicit capability and blueprint review.
- Product-test runtime now treats Gemini and MinIO as hard dependencies. Missing Gemini keys or unreachable MinIO must fail health/product-test checks instead of silently falling back.

<!-- aidp-monitor:start aidp_blueprint_index v1 -->
```yaml
aidp_blueprint_index:
  schema: 1
  projection_status: current
  durable_risks:
    - "God-service architecture risk across generation, validation, export, and UI."
    - "LLM output must remain untrusted until validation and human review."
    - "Repository has a local alpha product-test system with durable migration baseline, queue boundary, CI workflow, and Playwright E2E; product-test runtime requires Gemini and MinIO."
  canonical_neighborhoods:
    - area: "AIDP/runtime work"
      refs:
        - ".aidp/AGENTS.md"
        - ".aidp/os.yaml"
        - ".aidp/work.md"
        - ".aidp/routes.md"
        - ".aidp/verification.md"
    - area: "Architecture and boundaries"
      refs:
        - ".aidp/blueprint.md"
        - "docs/idea/blueprint.md"
        - "docs/idea/engineering.md"
    - area: "Documentation governance"
      refs:
        - ".aidp/engineering.md"
        - "docs/idea/documentation.md"
  durable_boundaries:
    - "Frontier Forge is an authoring/generation/validation/export platform, not the live game backend."
    - "Export output is versioned static JSON content packs."
    - "Authoring-time AI is allowed; runtime AI is outside the alpha product-test boundary."
    - "Product AI provider is Gemini API key mode; LangSmith/OpenAI/Anthropic are not product requirements."
```
<!-- aidp-monitor:end -->

## Blueprint Update Rule

Update this file only when durable technical truth changes. Facts from current work, plans, specs, subagents, MCP, tickets, monitor output, or external documents are observations until checked against repository reality and consolidated to the correct owner file.
