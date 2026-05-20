import { spawn } from "node:child_process";

await run("docker", ["compose", "up", "-d", "postgres", "redis", "minio", "minio-init"]);
await run("pnpm", ["db:migrate"], {
  env: sourceDevEnv()
});

await run("pnpm", ["dev:source"], {
  env: sourceDevEnv(),
  forwardSignals: true
});

function sourceDevEnv() {
  return {
    ...process.env,
    DATABASE_URL:
      process.env.DATABASE_URL ?? "postgresql://frontier:frontier@localhost:5432/frontier_forge",
    REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
    S3_ENDPOINT: process.env.S3_ENDPOINT ?? "http://localhost:9000",
    S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID ?? "minio",
    S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY ?? "minio123",
    S3_BUCKET: process.env.S3_BUCKET ?? "frontier-forge",
    S3_REGION: process.env.S3_REGION ?? "us-east-1",
    NEXT_PUBLIC_API_BASE_URL:
      process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000"
  };
}

function run(command, args, options = {}) {
  console.log(`\n> ${command} ${args.join(" ")}`);
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      env: options.env ?? process.env
    });

    const forwardSigint = () => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGINT");
      }
    };
    const forwardSigterm = () => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGTERM");
      }
    };

    if (options.forwardSignals === true) {
      process.once("SIGINT", forwardSigint);
      process.once("SIGTERM", forwardSigterm);
    }

    child.on("exit", (code, signal) => {
      if (options.forwardSignals === true) {
        process.off("SIGINT", forwardSigint);
        process.off("SIGTERM", forwardSigterm);
      }

      if (code === 0) {
        resolve();
        return;
      }

      if (signal !== null) {
        process.kill(process.pid, signal);
        return;
      }

      reject(new Error(`${command} ${args.join(" ")} failed with ${String(code)}.`));
    });
  });
}
