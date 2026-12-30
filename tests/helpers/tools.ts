import { registerTripTools } from "../../src/tools/trips.js";

export type TripClient = Parameters<typeof registerTripTools>[1];
export type ToolHandler = (input: unknown) => Promise<unknown>;
export type ToolDefinition = {
  description?: string;
  inputSchema?: Record<string, { safeParse: (input: unknown) => unknown }>;
  annotations?: Record<string, unknown>;
};

// Members not provided throw when called, so unexpected dependency calls fail the test.
export function strictStub<T extends object>(
  label: string,
  provided: Partial<T> = {},
): T {
  return new Proxy(provided, {
    get(target, property) {
      if (property in target) {
        return Reflect.get(target, property);
      }
      if (typeof property !== "string" || property === "then") {
        return undefined;
      }
      return () => {
        throw new Error(`Unexpected call to ${label}.${property}`);
      };
    },
  }) as T;
}

export function registerTools(client: Partial<TripClient> = {}): {
  handlers: Map<string, ToolHandler>;
  definitions: Map<string, ToolDefinition>;
} {
  const handlers = new Map<string, ToolHandler>();
  const definitions = new Map<string, ToolDefinition>();
  const server = {
    registerTool: (
      name: string,
      definition: ToolDefinition,
      handler: ToolHandler,
    ) => {
      definitions.set(name, definition);
      handlers.set(name, handler);
    },
  };

  registerTripTools(
    server as never,
    strictStub<TripClient>("TripClient", client),
  );

  return { handlers, definitions };
}
