import { describe, expect, it } from "vitest";

import { createStoredZip, sha256 } from "./product-zip.js";

describe("product ZIP export contract", () => {
  it("creates parseable stored ZIP files with stable bytes", () => {
    const zip = createStoredZip([
      { path: "manifest.json", body: "{\"files\":[]}\n" },
      { path: "content_pack.json", body: "{\"packId\":\"pack_01\"}\n" }
    ]);

    expect(Buffer.from(zip.subarray(0, 4))).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    expect(readStoredZip(zip)).toEqual({
      "content_pack.json": "{\"packId\":\"pack_01\"}\n",
      "manifest.json": "{\"files\":[]}\n"
    });
    expect(sha256("frontier")).toMatch(/^[a-f0-9]{64}$/);
  });
});

function readStoredZip(bytes: Uint8Array): Record<string, string> {
  const buffer = Buffer.from(bytes);
  const files: Record<string, string> = {};
  let offset = 0;

  while (buffer.readUInt32LE(offset) === 0x04034b50) {
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const bodyStart = nameStart + nameLength + extraLength;
    const path = buffer.subarray(nameStart, nameStart + nameLength).toString("utf8");
    files[path] = buffer.subarray(bodyStart, bodyStart + compressedSize).toString("utf8");
    offset = bodyStart + compressedSize;
  }

  expect(buffer.readUInt32LE(offset)).toBe(0x02014b50);
  return Object.fromEntries(Object.entries(files).sort(([left], [right]) => left.localeCompare(right)));
}
