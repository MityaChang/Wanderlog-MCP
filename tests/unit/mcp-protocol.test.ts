import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";

import { createServer } from "../../src/server.js";
import type { TripDetail } from "../../src/wanderlog/types.js";
import { strictStub, type TripClient } from "../helpers/tools.js";

function longTrip(dayCount: number): TripDetail {
  return {
    id: "trip-key",
    title: "Long trip",
    destination: "Japan",
    startDate: "2026-04-01",
    endDate: "2026-05-30",
    url: "https://wanderlog.com/view/trip-key",
    forwardingEmail: null,
    generalItems: [],
    days: Array.from({ length: dayCount }, (_, index) => ({
      day: index + 1,
      date: null,
      title: `Day title ${index + 1}`,
      items: Array.from({ length: 10 }, (_, item) => ({
        type: "note",
        title: `Stop ${item + 1}`,
        note: "x".repeat(100),
        startTime: null,
        endTime: null,
      })),
    })),
  };
}

function textOf(result: Awaited<ReturnType<Client["callTool"]>>): string {
  return (result.content as Array<{ text: string }>)[0]!.text;
}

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

  it("rejects unknown arguments instead of silently dropping them", async () => {
    const client = await connect({ addNote: async () => ({ tripId: "t", message: "ok" }) });

    const result = await client.callTool({
      name: "wanderlog_add_note",
      arguments: { tripId: "trip-key", text: "Note.", date: "2026-04-02" },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/date/);
  });

  it.each([
    "wanderlog_get_trip",
    "wanderlog_get_trip_url",
    "wanderlog_get_trip_forwarding_email",
  ])("reports a missing trip from %s as a tool error", async (name) => {
    const client = await connect({ getTrip: async () => null });

    const result = await client.callTool({
      name,
      arguments: { tripId: "nope" },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'Wanderlog trip "nope" not found. Use wanderlog_list_trips to find the trip key.',
    );
  });

  it("reports a missing guide as a tool error", async () => {
    const client = await connect({ getGuide: async () => null });

    const result = await client.callTool({
      name: "wanderlog_get_guide",
      arguments: { guideKey: "nope" },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'Wanderlog guide "nope" not found. Use wanderlog_search_guides to find a guide key.',
    );
  });

  it("keeps a long itinerary within the response budget and says how to read the rest", async () => {
    const client = await connect({ getTrip: async () => longTrip(60) });

    const result = await client.callTool({
      name: "wanderlog_get_trip",
      arguments: { tripId: "trip-key" },
    });
    const text = textOf(result);
    const shown = (result.structuredContent as { trip: TripDetail }).trip.days;

    expect(text.length).toBeLessThanOrEqual(25_000);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThan(60);
    expect(text).toContain(
      `Showing days 1-${shown.length} of 60. Call wanderlog_get_trip with day to read day ${shown.length + 1} onward.`,
    );
    expect(result.structuredContent).toMatchObject({ truncated: true });
  });

  it("returns a short itinerary in full", async () => {
    const client = await connect({ getTrip: async () => longTrip(3) });

    const result = await client.callTool({
      name: "wanderlog_get_trip",
      arguments: { tripId: "trip-key" },
    });

    expect(textOf(result)).not.toContain("Showing days");
    expect(
      (result.structuredContent as { trip: TripDetail }).trip.days,
    ).toHaveLength(3);
  });
});
