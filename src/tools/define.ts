import type {
  CallToolResult,
  ToolAnnotations,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import type { WanderlogClient } from "../wanderlog/client.js";

export type TripClient = Pick<WanderlogClient, keyof WanderlogClient>;

export interface TripTool<Shape extends z.ZodRawShape = z.ZodRawShape> {
  name: `wanderlog_${string}`;
  title: string;
  description: string;
  input: Shape;
  annotations: ToolAnnotations;
  // Method syntax keeps TripTool<SpecificShape> assignable to TripTool.
  run(
    client: TripClient,
    input: z.infer<z.ZodObject<Shape>>,
  ): Promise<CallToolResult>;
}

export function defineTool<Shape extends z.ZodRawShape>(
  tool: TripTool<Shape>,
): TripTool<Shape> {
  return tool;
}

export function readHints(
  options: { idempotent?: boolean } = {},
): ToolAnnotations {
  return {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: options.idempotent ?? true,
    openWorldHint: true,
  };
}

export function writeHints(
  options: { destructive?: boolean; idempotent?: boolean } = {},
): ToolAnnotations {
  return {
    readOnlyHint: false,
    destructiveHint: options.destructive ?? false,
    idempotentHint: options.idempotent ?? false,
    openWorldHint: true,
  };
}

export const tripKey = z
  .string()
  .min(1)
  .describe("Wanderlog trip key from wanderlog_list_trips.");

export function isoDate(description: string) {
  return z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe(description);
}

export function clockTime(description: string) {
  return z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional()
    .describe(description);
}

export const optionalDay = z
  .string()
  .min(1)
  .optional()
  .describe("Optional day, date, or ISO date.");

export const optionalSection = z
  .string()
  .min(1)
  .optional()
  .describe(
    'Add to this list instead of a day, by heading, e.g. "Places to visit". Use either day or section.',
  );
