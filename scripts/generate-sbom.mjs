import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const rootPackage = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const lockfile = await readFile(new URL("../pnpm-lock.yaml", import.meta.url), "utf8");

const dependencies = {
  ...rootPackage.dependencies,
  ...rootPackage.devDependencies
};

const components = Object.entries(dependencies)
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([name, version]) => ({
    type: "library",
    name,
    version: String(version),
    purl: `pkg:npm/${encodeURIComponent(name)}@${encodeURIComponent(String(version).replace(/^[~^]/, ""))}`,
    scope: rootPackage.devDependencies?.[name] === undefined ? "required" : "optional"
  }));

const lockHash = createHash("sha256").update(lockfile).digest("hex");

const bom = {
  bomFormat: "CycloneDX",
  specVersion: "1.5",
  serialNumber: `urn:uuid:${lockHash.slice(0, 8)}-${lockHash.slice(8, 12)}-${lockHash.slice(12, 16)}-${lockHash.slice(16, 20)}-${lockHash.slice(20, 32)}`,
  version: 1,
  metadata: {
    timestamp: new Date(0).toISOString(),
    component: {
      type: "application",
      name: rootPackage.name,
      version: rootPackage.version,
      packageManager: rootPackage.packageManager,
      lockfileSha256: lockHash
    }
  },
  components
};

process.stdout.write(`${JSON.stringify(bom, null, 2)}\n`);
