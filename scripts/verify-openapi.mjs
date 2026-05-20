const response = await fetch("http://127.0.0.1:4000/api/openapi.json");

if (!response.ok) {
  throw new Error(`OpenAPI endpoint returned ${String(response.status)}.`);
}

const document = await response.json();
const requiredPaths = [
  "/api/packs/{packId}/export",
  "/api/exports/{exportId}/download",
  "/api/workspace",
  "/api/ops"
];

for (const path of requiredPaths) {
  if (document.paths?.[path] === undefined) {
    throw new Error(`OpenAPI document is missing ${path}.`);
  }
}

if (document.components?.schemas?.ErrorResponse === undefined) {
  throw new Error("OpenAPI document is missing ErrorResponse schema.");
}

process.stdout.write("OpenAPI endpoint verified.\n");
