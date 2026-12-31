import { describe, expect, it } from "vitest";

import details from "../fixtures/place-details-response.json" with { type: "json" };
import { WanderlogClient } from "../../src/wanderlog/client.js";
import {
  createLiveClient,
  TEST_USER_ID,
  TRIP_GEO,
} from "../helpers/live-trip.js";
import { registerTools } from "../helpers/tools.js";

const trip = {
  title: "Paris Weekend",
  itinerary: {
    sections: [
      { type: "hotels", mode: "placeList", blocks: [] },
      { mode: "dayPlan", date: "2026-04-01", blocks: [] },
    ],
  },
};

const louvre = { "/api/placesAPI/getPlaceDetails/v2": () => details };

function inserted(submitted: unknown[][]): Record<string, unknown> {
  return (submitted[0]![0] as { li: Record<string, unknown> }).li;
}

describe("place resolution", () => {
  it("maps Wanderlog place details", async () => {
    const client = new WanderlogClient(
      { wanderlogCookie: "s%3Asecret-cookie" },
      async () => Response.json(details),
    );

    await expect(
      client.getPlaceDetails("ChIJD3uTd9hx5kcR1IQvGfr8dbk"),
    ).resolves.toEqual({
      placeId: "ChIJD3uTd9hx5kcR1IQvGfr8dbk",
      name: "Louvre Museum",
      address: "75001 Paris, France",
      location: { lat: 48.8606111, lng: 2.337644 },
      rating: 4.7,
      ratingCount: 312000,
      website: "https://www.louvre.fr/",
      phone: "+33 1 40 20 50 50",
      openingHours: details.data.opening_hours.weekday_text,
      types: ["art_museum", "museum", "tourist_attraction"],
      googleMapsUrl:
        "https://maps.google.com/?ftid=0x47e671d877937b0f:0xb975fcfa192f84d4",
      businessStatus: "OPERATIONAL",
    });
  });

  it("adds a place by placeId as the same block the Wanderlog app writes", async () => {
    const { client, mutationClient, requests } = createLiveClient(
      trip,
      louvre,
    );

    const result = await client.addPlace({
      tripId: "trip-key",
      place: "Louvre",
      placeId: "ChIJD3uTd9hx5kcR1IQvGfr8dbk",
    });

    expect(requests).not.toContain("/api/placesAPI/autocomplete/v2");
    expect(inserted(mutationClient.submitted)).toEqual({
      id: expect.any(Number),
      type: "place",
      place: details.data,
      text: { ops: [{ insert: "\n" }] },
      addedBy: { type: "user", userId: TEST_USER_ID },
      attachments: [],
      imageSize: "small",
      upvotedBy: [],
      travelMode: null,
      imageKeys: ["image-1"],
    });
    expect(result.message).toBe(
      'Added Louvre Museum (75001 Paris, France) to day 2026-04-01 in "Paris Weekend".',
    );
  });

  it("resolves a place name to the top match near the trip destination", async () => {
    let autocomplete: { input?: string; location?: unknown } = {};
    const { client, mutationClient } = createLiveClient(trip, {
      "/api/placesAPI/autocomplete/v2": (url) => {
        autocomplete = JSON.parse(url.searchParams.get("request")!);
        return {
          success: true,
          data: [{ place_id: "ChIJD3uTd9hx5kcR1IQvGfr8dbk" }],
        };
      },
      ...louvre,
    });

    await client.addPlace({
      tripId: "trip-key",
      place: "Louvre",
      note: "Go early.",
    });

    expect(autocomplete).toMatchObject({
      input: "Louvre",
      location: { latitude: TRIP_GEO.latitude, longitude: TRIP_GEO.longitude },
    });
    expect(inserted(mutationClient.submitted)).toMatchObject({
      place: { name: "Louvre Museum" },
      text: { ops: [{ insert: "Go early.\n" }] },
    });
  });

  it("does not add anything when no place matches", async () => {
    const { client, mutationClient } = createLiveClient(trip, {
      "/api/placesAPI/autocomplete/v2": () => ({ success: true, data: [] }),
    });

    await expect(
      client.addPlace({ tripId: "trip-key", place: "Nowhere Cafe" }),
    ).rejects.toThrow(
      'No Wanderlog place found for "Nowhere Cafe". Use wanderlog_search_places to find it and pass its placeId.',
    );
    expect(mutationClient.submitted).toEqual([]);
  });

  it("still adds the place when its photos cannot be loaded", async () => {
    const { client, mutationClient } = createLiveClient(trip, {
      "/api/placePhotos/": () => ({ success: false }),
    });

    await client.addPlace({ tripId: "trip-key", place: "Louvre" });

    expect(inserted(mutationClient.submitted).imageKeys).toEqual([]);
  });

  it("adds a hotel as a resolved place with stay details", async () => {
    const { client, mutationClient } = createLiveClient(trip);

    await client.addHotel({
      tripId: "trip-key",
      hotel: "Hotel Lutetia",
      checkIn: "2026-04-01",
      checkOut: "2026-04-03",
    });

    expect(inserted(mutationClient.submitted)).toMatchObject({
      type: "place",
      place: { name: "Hotel Lutetia", place_id: "place:Hotel Lutetia" },
      hotel: {
        checkIn: "2026-04-01",
        checkOut: "2026-04-03",
        travelerNames: [],
        confirmationNumber: null,
      },
    });
  });

  it("formats place details for the assistant", async () => {
    const { client } = createLiveClient(trip, louvre);
    const { handlers } = registerTools(client);

    const result = (await handlers.get("wanderlog_get_place_details")?.({
      placeId: "ChIJD3uTd9hx5kcR1IQvGfr8dbk",
    })) as { content: Array<{ text: string }> };

    expect(result.content[0]!.text).toBe(
      [
        "Louvre Museum",
        "Address: 75001 Paris, France",
        "Rating: 4.7 (312000 reviews)",
        "Website: https://www.louvre.fr/",
        "Phone: +33 1 40 20 50 50",
        "Google Maps: https://maps.google.com/?ftid=0x47e671d877937b0f:0xb975fcfa192f84d4",
        "Opening hours:",
        ...details.data.opening_hours.weekday_text.map((line) => `- ${line}`),
      ].join("\n"),
    );
  });
});
