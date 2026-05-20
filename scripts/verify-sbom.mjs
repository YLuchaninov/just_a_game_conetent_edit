import { readFile } from "node:fs/promises";

const target = process.argv[2];
if (target === undefined) {
  throw new Error("Usage: node scripts/verify-sbom.mjs <sbom-json-file>");
}

const bom = JSON.parse(await readFile(target, "utf8"));
const requiredFields = [
  ["bomFormat", "CycloneDX"],
  ["specVersion", "1.5"]
];

for (const [field, expected] of requiredFields) {
  if (bom[field] !== expected) {
    throw new Error(`Invalid SBOM ${field}: expected ${expected}.`);
  }
}

if (bom.metadata?.component?.lockfileSha256 === undefined) {
  throw new Error("SBOM metadata must include lockfileSha256.");
}

if (!Array.isArray(bom.components)) {
  throw new Error("SBOM components must be an array.");
}

process.stdout.write(`SBOM verified: ${String(bom.components.length)} direct root dependencies.\n`);
