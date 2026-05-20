# Product API

Base URL: `http://localhost:4000`.

## Endpoints

- `GET /health` returns service, dependency, schema, and Gemini configuration metadata.
- `GET /api/openapi.json` returns the current lightweight OpenAPI surface.
- `GET /api/projects` and `POST /api/projects` manage local project metadata.
- `GET /api/projects/:id`, `PATCH /api/projects/:id`, and `GET /api/projects/:id/packs` provide project detail and pack listing.
- `GET /api/packs` lists local pack records.
- `POST /api/packs` and `POST /api/packs/generate` create a Gemini-backed pack from a brief in product modes. Tests may inject deterministic providers.
- `GET /api/packs/:packId` returns one pack record.
- `PATCH /api/packs/:packId` replaces the pack body and resets validation/approval/export state.
- `PATCH /api/packs/:packId/entities` replaces one schema-validated entity and creates a pack version.
- `GET /api/packs/:packId/versions` returns version history.
- `POST /api/packs/:packId/validate` runs schema, reference, graph, and design validation.
- `POST /api/packs/:packId/repair` applies supported repairs for validation issue codes.
- `POST /api/packs/:packId/simulate` runs simulation summary generation.
- `POST /api/packs/:packId/approve` records human approval after validation passes.
- `POST /api/packs/:packId/export` creates a canonical ZIP after validation, simulation, and approval.
- `GET /api/runs` and `GET /api/runs/:id` return run state.
- `GET /api/runs/:id/events` returns the current run as an SSE event.
- `GET /api/workspace` returns the editor aggregate state.
- `GET /api/ops` returns DB, queue, MinIO storage, prompt workflow, run, and audit health.
- `GET /api/exports` lists export history.
- `GET /api/exports/:exportId/download` downloads the ZIP.

## Brief Shape

```json
{
  "title": "Singing Mine",
  "premise": "A frontier mine sings at night and witnesses vanish.",
  "tone": "frontier mystery",
  "playerLevel": 1,
  "targetRunMinutes": 90
}
```
