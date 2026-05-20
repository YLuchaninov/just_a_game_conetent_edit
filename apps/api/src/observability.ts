export type ObservabilityEvent = {
  readonly event: string;
  readonly at?: string;
  readonly service?: string;
  readonly environment?: string;
  readonly [key: string]: unknown;
};

export function opsEvent(input: ObservabilityEvent): ObservabilityEvent {
  return {
    at: new Date().toISOString(),
    service: "frontier-forge-api",
    ...input
  };
}

export function writeOpsLog(input: ObservabilityEvent): void {
  process.stdout.write(`${JSON.stringify(opsEvent(input))}\n`);
}
