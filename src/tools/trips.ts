import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { TripClient, TripTool } from "./define.js";
import { discoveryTools } from "./discovery-tools.js";
import { expenseTools } from "./expense-tools.js";
import { itineraryTools } from "./itinerary-tools.js";
import { sectionTools } from "./section-tools.js";
import { tripTools } from "./trip-tools.js";

export type { TripClient } from "./define.js";

export const TRIP_TOOLS: readonly TripTool[] = [
  ...tripTools,
  ...discoveryTools,
  ...itineraryTools,
  ...expenseTools,
  ...sectionTools,
];

export function registerTripTools(
  server: McpServer,
  client: TripClient,
): void {
  for (const tool of TRIP_TOOLS) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: z.strictObject(tool.input),
        annotations: tool.annotations,
      },
      (input) => tool.run(client, input),
    );
  }
}
