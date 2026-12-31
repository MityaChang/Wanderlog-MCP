import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { TRIP_TOOLS } from "../../src/tools/trips.js";

describe("package hygiene", () => {
  it("keeps .env.example as a placeholder instead of a real cookie", () => {
    const envExample = readFileSync(".env.example", "utf8");
    const cookieLine = envExample
      .split("\n")
      .find((line) => line.startsWith("WANDERLOG_COOKIE="));

    expect(cookieLine).toBeDefined();
    expect(cookieLine).toContain("...");
  });

  it("documents exactly the registered tools in the README", () => {
    const readme = readFileSync("README.md", "utf8");
    const documented = [...readme.matchAll(/^\| `(wanderlog_[a-z_]+)`/gm)].map(
      (match) => match[1],
    );

    expect(documented.sort()).toEqual(
      TRIP_TOOLS.map((tool) => tool.name).sort(),
    );
  });
});
