# Frontier Forge

Frontier Forge is a local single-user alpha product for authoring adventure-room JSON content packs. In product-test mode it uses Docker Compose with Postgres/pgvector, Redis/BullMQ, MinIO, API, worker, editor, and Gemini-backed generation to create, validate, simulate, approve, export, store, and download static ZIP artifacts for a separate game runtime.

## Quickstart

```bash
pnpm install
pnpm dev
```

Local services:

- Editor: http://localhost:3000
- API health: http://localhost:4000/health
- OpenAPI stub: http://localhost:4000/api/openapi.json

Docker Compose is available for the full local stack:

```bash
pnpm docker:up
```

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

## Verification

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
pnpm product:test
```
