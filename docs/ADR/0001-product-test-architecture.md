# ADR 0001: Product-Test Architecture

- Status: accepted
- Owner: Frontier Forge maintainers
- Review trigger: any change to primary DB, queue, API framework, editor framework, or AI provider

## Decision

Frontier Forge is a local single-user alpha authoring system whose product-test environment is Docker Compose. It uses Fastify for the API, Next.js for the editor, Drizzle with PostgreSQL/pgvector for persistence, Redis/BullMQ for job boundaries, MinIO as required cloud-independent object storage, and Gemini as the required generation provider in development, staging, and production modes. Deterministic generation is allowed only in tests, fixtures, and injected contract checks.

Local source development uses the same PostgreSQL, Redis, MinIO, and bucket-initialization services from Docker Compose, but runs API and editor from source without building Docker images. The command contract is:

- `pnpm dev`: source dev plus Compose infrastructure, no image build.
- `pnpm dev:build`: built full Compose stack with host-side migrations before API/worker/editor startup.
- `pnpm docker:down`: stop services while preserving named volumes.
- `pnpm docker:down:volumes`: stop services and delete named volumes for a clean local state.

## Consequences

- Prisma, production auth/RBAC, marketplace, billing, multiplayer, and runtime AI are outside the alpha product-test boundary until a later ADR changes scope.
- AI output remains untrusted until schema, reference, graph, design, simulation, and human review gates pass.
- Export is blocked until validation passes, simulation data exists, and human approval is recorded.
- Domain validation and simulation live outside React components and infrastructure adapters.
