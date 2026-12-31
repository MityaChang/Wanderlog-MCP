import { registerTripTools } from "../../src/tools/trips.js";

export type TripClient = Parameters<typeof registerTripTools>[1];
export type ToolHandler = (input: unknown) => Promise<unknown>;
export type ToolDefinition = {
  description?: string;
  inputSchema?: { safeParse: (input: unknown) => { success: boolean } };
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

// A strict TripClient stub whose withSignal returns itself unless the test provides one.
export function stubTripClient(client: Partial<TripClient> = {}): TripClient {
  const strict = strictStub<TripClient>("TripClient", client);
  const stub: TripClient = new Proxy(strict, {
    get(target, property, receiver) {
      if (property === "withSignal" && !("withSignal" in client)) {
        return () => stub;
      }
      return Reflect.get(target, property, receiver);
    },
  });
  return stub;
}

export function registerTools(client: Partial<TripClient> = {}): {
  handlers: Map<string, ToolHandler>;
  definitions: Map<string, ToolDefinition>;
  requestSignal: AbortSignal;
} {
  const handlers = new Map<string, ToolHandler>();
  const definitions = new Map<string, ToolDefinition>();
  const requestSignal = new AbortController().signal;
  const server = {
    registerTool: (
      name: string,
      definition: ToolDefinition,
      handler: (input: unknown, ctx: unknown) => Promise<unknown>,
    ) => {
      definitions.set(name, definition);
      handlers.set(name, (input) =>
        handler(input, { mcpReq: { signal: requestSignal } }),
      );
    },
  };

  registerTripTools(server as never, stubTripClient(client));

  return { handlers, definitions, requestSignal };
}
