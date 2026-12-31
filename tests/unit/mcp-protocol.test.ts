import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";

import { createServer } from "../../src/server.js";
import { strictStub, type TripClient } from "../helpers/tools.js";

async function connect(client: Partial<TripClient> = {}): Promise<Client> {
  const server = createServer(strictStub<TripClient>("TripClient", client));
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const mcpClient = new Client({ name: "protocol-test", version: "1.0.0" });

  await server.connect(serverTransport);
  await mcpClient.connect(clientTransport);
  return mcpClient;
}

describe("MCP protocol", () => {
  it("lists every tool with its schema and annotations", async () => {
    const client = await connect();

    const { tools } = await client.listTools();

    const byName = [...tools].sort((a, b) => a.name.localeCompare(b.name));

    expect(byName).toMatchSnapshot();
  });

  it("calls a tool and returns its result", async () => {
    const client = await connect({ listTrips: async () => [] });

    const result = await client.callTool({
      name: "wanderlog_list_trips",
      arguments: {},
    });

    expect(result.isError).toBeFalsy();
    expect(result.content).toEqual([
      { type: "text", text: "No Wanderlog trips found." },
    ]);
  });

  it("returns invalid arguments as a tool error", async () => {
    const client = await connect();

    const result = await client.callTool({
      name: "wanderlog_get_trip",
      arguments: { tripId: "" },
    });

    expect(result.isError).toBe(true);
  });

  it("returns client failures as a tool error with the message", async () => {
    const client = await connect({
      listTrips: async () => {
        throw new Error("Wanderlog request failed with status 401.");
      },
    });

    const result = await client.callTool({
      name: "wanderlog_list_trips",
      arguments: {},
    });

    expect(result).toMatchObject({
      isError: true,
      content: [
        { type: "text", text: "Wanderlog request failed with status 401." },
      ],
    });
  });
});
