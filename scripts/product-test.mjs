import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

loadDotEnv();
process.env.PRODUCT_TEST_STACK = "1";

const composeProject = process.env.PRODUCT_TEST_COMPOSE_PROJECT ?? "frontier-forge-product-test";

const required = ["GEMINI_API_KEY"];
for (const key of required) {
  if ((process.env[key] ?? "").trim().length === 0 || process.env[key] === "replace_me") {
    console.error(`${key} is required for product:test.`);
    process.exit(2);
  }
}

const steps = [
  dockerCompose("down", "-v", "--remove-orphans"),
  dockerCompose("up", "-d", "postgres", "redis", "minio", "minio-init"),
  ["pnpm", ["db:migrate"]],
  dockerCompose("up", "-d", "--wait", "--build", "api", "worker", "editor"),
  ["pnpm", ["test:e2e"]],
  createMinioExportProofStep()
];

let failed = false;
try {
  for (const [command, args] of steps) {
    await run(command, args);
  }
} catch (error) {
  failed = true;
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  if (process.env.KEEP_PRODUCT_STACK !== "1") {
    await run(...dockerCompose("down", "-v", "--remove-orphans")).catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      if (!failed) {
        process.exitCode = 1;
      }
    });
  }
}

function run(command, args) {
  console.log(`\n> ${command} ${args.join(" ")}`);
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      env: process.env
    });
    child.on("exit", (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${command} ${args.join(" ")} failed with ${signal ?? code}.`));
    });
  });
}

function loadDotEnv() {
  let text = "";
  try {
    text = readFileSync(".env", "utf8");
  } catch {
    return;
  }

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) {
      continue;
    }
    const separator = line.indexOf("=");
    if (separator === -1) {
      continue;
    }
    const key = line.slice(0, separator).trim();
    const rawValue = line.slice(separator + 1).trim();
    if (key.length === 0 || process.env[key] !== undefined) {
      continue;
    }
    process.env[key] = unquoteEnvValue(rawValue);
  }
}

function unquoteEnvValue(value) {
  if (
    (value.startsWith("\"") && value.endsWith("\"")) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function createMinioExportProofStep() {
  const user = process.env.MINIO_ROOT_USER ?? "minio";
  const password = process.env.MINIO_ROOT_PASSWORD ?? "minio123";
  const bucket = process.env.S3_BUCKET ?? "frontier-forge";
  const script = [
    `mc alias set local http://minio:9000 ${shQuote(user)} ${shQuote(password)} >/dev/null`,
    `found="$(mc find local/${shQuote(bucket)} --name '*.zip')"`,
    "test -n \"$found\"",
    "printf '%s\\n' \"$found\""
  ].join(" && ");
  return [
    "docker",
    ["compose", "-p", composeProject, "run", "--rm", "--entrypoint", "/bin/sh", "minio-init", "-c", script]
  ];
}

function dockerCompose(...args) {
  return ["docker", ["compose", "-p", composeProject, ...args]];
}

function shQuote(value) {
  return `'${value.replaceAll("'", "'\"'\"'")}'`;
}
