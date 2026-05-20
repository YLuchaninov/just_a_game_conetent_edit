import { readdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import postgres from "postgres";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(scriptDir, "..");
const databaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://frontier:frontier@localhost:5432/frontier_forge";
const migrationDir = resolve(packageRoot, "drizzle");

const client = postgres(databaseUrl, {
  max: 1,
  prepare: false
});

try {
  const migrationFiles = (await readdir(migrationDir))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const file of migrationFiles) {
    const migration = await readFile(resolve(migrationDir, file), "utf8");
    await client.unsafe(migration);
    console.log(`Applied Frontier Forge migration ${file}.`);
  }
} finally {
  await client.end();
}
