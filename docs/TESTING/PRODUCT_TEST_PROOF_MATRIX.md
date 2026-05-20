# Product-Test Proof Matrix

- Status: active
- Owner: Frontier Forge maintainers
- Review trigger: schema, API, worker, export, or editor workflow changes

## Required Gates

- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm test:coverage`
- `pnpm build`
- `pnpm audit:high`
- `pnpm sbom:verify`
- `pnpm product:test` with a real `GEMINI_API_KEY`
- `pnpm db:migrate` against PostgreSQL with pgvector
- `pnpm dev` source-dev startup with Compose infrastructure and no Docker image build
- `pnpm dev:build` full Compose startup with image build and host-side migration
- Docker Compose health for Postgres, Redis, MinIO, API, worker, and editor
- Gemini configuration health in API and Ops
- OpenAPI contract presence for implemented routes, response statuses, and error models
- Export ZIP/hash/runtime-contract checks, including MinIO object presence and API download bytes
- Playwright workflow: generate, inspect graph, edit entity, validate, simulate 50 runs, approve, export, and verify Ops

## Runtime Contract

The runtime import contract is represented by export tests that parse canonical `content_pack.json`, `validation_report.json`, `simulation_report.json`, and `manifest.json` content before ZIP assembly. Exportable JSON must not include private notes, chain-of-thought, secret-key material, or database-only bytes.
