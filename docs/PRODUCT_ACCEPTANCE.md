# Product Acceptance

Frontier Forge product-test/alpha is accepted when the local single-user loop works end to end:

- brief intake creates a Gemini-backed draft pack in the Docker product-test stack;
- the editor renders the adventure graph and inspector;
- validation reports schema, reference, graph, and design issues;
- simulation returns run count, completion rate, path coverage, visited nodes, finale distribution, event trace, and threat;
- export is blocked until validation passes, simulation exists, and human approval is recorded;
- approved packs export as ZIP files containing `manifest.json`, `content_pack.json`, `validation_report.json`, and `simulation_report.json`;
- runtime-contract tests parse the canonical export files and reject private notes or secret material;
- export ZIP bytes are stored in MinIO and downloaded through the API by object key;
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`, and `pnpm product:test` pass when a real `GEMINI_API_KEY` is available.

Out of scope for the alpha product-test boundary: auth/RBAC, marketplace, public-cloud deployment, live game runtime, and multiplayer state. Deterministic generation remains test-only.
