# Local Development

## Docker Compose

The local stack starts the Frontier Forge editor, API, worker, PostgreSQL with pgvector, Redis, and MinIO.

Copy the environment template and set a real Gemini key before starting product-mode services:

```bash
cp .env.example .env
```

`GEMINI_API_KEY=replace_me` is a placeholder. The API and worker intentionally fail in development, staging, and production modes until it is replaced.

```bash
pnpm docker:up
```

Local endpoints:

- Editor: http://localhost:3000
- API health: http://localhost:4000/health
- MinIO console: http://localhost:9001

MinIO is required object storage for local product tests. The default credentials and bucket from `.env.example` are:

```txt
username: minio
password: minio123
bucket: frontier-forge
```

Export ZIP files are stored in MinIO. PostgreSQL stores export metadata, manifest data, hashes, and the object storage key used by the download endpoint.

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
docker compose down -v
```
