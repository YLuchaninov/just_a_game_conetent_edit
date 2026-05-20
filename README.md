# Frontier Forge

Frontier Forge is a local single-user alpha product for authoring adventure-room JSON content packs. In product-test mode it uses Docker Compose with Postgres/pgvector, Redis/BullMQ, MinIO, API, worker, editor, and Gemini-backed generation to create, validate, simulate, approve, export, store, and download static ZIP artifacts for a separate game runtime.

## Quickstart

```bash
pnpm install
cp .env.example .env
pnpm dev
```

`pnpm dev` starts source dev with Docker infrastructure and no Docker image build. It starts PostgreSQL, Redis, MinIO, initializes the MinIO bucket, runs database migrations, then runs Turbo dev for the local API and editor.

Local services:

- Editor: http://localhost:3000
- API health: http://localhost:4000/health
- OpenAPI stub: http://localhost:4000/api/openapi.json
- MinIO console: http://localhost:9001

Use the built Compose stack when you want API, worker, and editor to run from Docker images:

```bash
pnpm dev:build
```

`pnpm dev:build` starts infrastructure, runs migrations from the host, builds API/worker/editor images, and starts the full Compose stack. `pnpm docker:up` starts the full Compose stack without forcing an image rebuild.

## Product Loop

1. Start the Docker product-test stack with a real `GEMINI_API_KEY`.
2. Enter an adventure brief in the editor.
3. Generate a Gemini-backed content pack.
4. Inspect and edit the adventure graph and entities.
5. Run validation.
6. Run 50 simulations.
7. Approve the validated pack.
8. Export and download the ZIP from MinIO through the API.

Deterministic generation is reserved for tests, fixtures, and injected contract checks. Product and development modes require Gemini configuration.

## Docker Lifecycle

```bash
pnpm docker:down
```

Stops Compose services and preserves named volumes.

```bash
pnpm docker:down:volumes
```

Stops Compose services and deletes named volumes for a clean local database/object store.

## Verification

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
pnpm product:test
```
