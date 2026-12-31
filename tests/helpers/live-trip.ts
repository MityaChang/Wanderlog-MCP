import type { Json0Op } from "../../src/ot/apply.js";
import { WanderlogClient } from "../../src/wanderlog/client.js";
import { TripMutationCache } from "../../src/wanderlog/trip-cache.js";

export class FakeMutationClient {
  readonly submitted: Json0Op[][] = [];

  constructor(private snapshot: unknown) {}

  async subscribe(): Promise<{ version: number; snapshot: unknown }> {
    return { version: 1, snapshot: this.snapshot };
  }

  async submit(ops: Json0Op[]): Promise<void> {
    this.submitted.push(ops);
  }

  close(): void {}

  onRemoteOp(): void {}

  onClose(): void {}
}

export const TEST_USER_ID = 4242;
export const TRIP_GEO = { name: "Tokyo", latitude: 35.68, longitude: 139.76 };

export type FakeRoute = (url: URL, init?: RequestInit) => unknown;

// Default Wanderlog endpoints: a place found by name gets place_id "place:<name>".
const DEFAULT_ROUTES: Record<string, FakeRoute> = {
  "/api/user": () => ({ success: true, user: { id: TEST_USER_ID } }),
  "/api/tripPlans/": () => ({
    success: true,
    tripPlan: { id: 1, key: "trip-key", title: "Trip" },
    resources: { geo: TRIP_GEO },
  }),
  "/api/placesAPI/autocomplete/v2": (url) => {
    const request = JSON.parse(url.searchParams.get("request") ?? "{}") as {
      input: string;
    };
    return {
      success: true,
      data: [
        {
          place_id: `place:${request.input}`,
          structured_formatting: { main_text: request.input },
        },
      ],
    };
  },
  "/api/placesAPI/getPlaceDetails/v2": (url) => {
    const placeId = url.searchParams.get("placeId") ?? "";
    const name = placeId.replace(/^place:/, "");
    return {
      success: true,
      data: {
        name,
        place_id: placeId,
        geometry: { location: { lat: 35.68, lng: 139.76 } },
        formatted_address: `Address of ${name}`,
      },
    };
  },
  "/api/placePhotos/": () => ({ success: true, data: ["image-1"] }),
};

export function createLiveClient(
  snapshot: unknown,
  routes: Record<string, FakeRoute> = {},
): {
  client: WanderlogClient;
  mutationClient: FakeMutationClient;
  requests: string[];
} {
  const requests: string[] = [];
  const allRoutes = { ...DEFAULT_ROUTES, ...routes };
  const fakeFetch = async (
    href: string,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(href);
    requests.push(url.pathname);
    const route = Object.keys(allRoutes)
      .filter((prefix) => url.pathname.startsWith(prefix))
      .sort((a, b) => b.length - a.length)[0];
    if (!route) {
      throw new Error(`Unexpected HTTP request: ${href}`);
    }
    return Response.json(allRoutes[route]!(url, init));
  };
  const mutationClient = new FakeMutationClient(snapshot);
  const cache = new TripMutationCache(() => mutationClient);
  const client = new WanderlogClient(
    { wanderlogCookie: "s%3Asecret-cookie" },
    fakeFetch,
    cache,
  );

  return { client, mutationClient, requests };
}
