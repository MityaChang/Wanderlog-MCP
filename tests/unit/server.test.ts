import { describe, expect, it } from "vitest";

import { createServer } from "../../src/server.ts";
import {
  strictStub,
  type DraftStore,
  type TripClient,
} from "../helpers/tools.js";

describe("createServer", () => {
  it("creates an MCP server with a connect method", () => {
    const server = createServer(
      strictStub<TripClient>("TripClient"),
      strictStub<DraftStore>("DraftItineraryStore"),
    );

    expect(typeof server.connect).toBe("function");
  });
});
