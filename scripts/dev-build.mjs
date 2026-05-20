import { spawn } from "node:child_process";

const hostDatabaseEnv = {
  ...process.env,
  DATABASE_URL:
    process.env.DATABASE_URL ?? "postgresql://frontier:frontier@localhost:5432/frontier_forge"
};

await run("docker", ["compose", "up", "-d", "postgres", "redis", "minio", "minio-init"]);
await run("pnpm", ["db:migrate"], {
  env: hostDatabaseEnv
});
await run("docker", ["compose", "up", "-d", "--build", "api", "worker", "editor"]);
await run("docker", ["compose", "ps"]);

function run(command, args, options = {}) {
  console.log(`\n> ${command} ${args.join(" ")}`);
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      env: options.env ?? process.env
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
