# Local Development

## Source Dev

The default local development command runs API and editor from source while Docker provides infrastructure services.

Copy the environment template and set a real Gemini key before starting development services:

```bash
cp .env.example .env
```

`GEMINI_API_KEY=replace_me` is a placeholder. The API and worker intentionally fail in development, staging, and production modes until it is replaced.

```bash
pnpm dev
```

`pnpm dev` starts PostgreSQL with pgvector, Redis, MinIO, and the MinIO bucket initializer without building Docker images. It then runs `pnpm db:migrate` and starts the source dev servers through Turbo.

Local endpoints:

- Editor: http://localhost:3000
- API health: http://localhost:4000/health
- MinIO console: http://localhost:9001

## Built Compose Dev

Use this when you want the API, worker, and editor to run from Docker images:

```bash
pnpm dev:build
```

`pnpm dev:build` starts infrastructure, runs host-side migrations, builds API/worker/editor images, starts the full Compose stack, and prints Compose status.

`pnpm docker:up` starts the full Compose stack without forcing a rebuild. Use it after images already exist or after a separate build.

MinIO is required object storage for local product tests. The default credentials and bucket from `.env.example` are:

```txt
username: minio
password: minio123
bucket: frontier-forge
```

Export ZIP files are stored in MinIO. PostgreSQL stores export metadata, manifest data, hashes, and the object storage key used by the download endpoint.

Compose pins MinIO images instead of using floating `latest` tags. Treat the default MinIO credentials and exposed ports as local-only development settings.

The Dockerfile runs the app as the non-root `node` user. Its default command is still the development command; production image usage must set an explicit `PNPM_FILTER` and `PNPM_COMMAND` that exists in the selected package.

Supply-chain checks available locally:

```bash
pnpm audit:high
pnpm sbom:verify
```

Run the product-test gate with a real Gemini key:

```bash
GEMINI_API_KEY=your_key pnpm product:test
```

Set `KEEP_PRODUCT_STACK=1` to leave Docker services running after the product-test script finishes.

Stop the stack without deleting named volumes:

```bash
pnpm docker:down
```

Delete local Docker state only when you intentionally want a clean database and object store:

```bash
pnpm docker:down:volumes
```
