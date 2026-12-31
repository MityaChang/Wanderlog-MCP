import { describe, expect, it } from "vitest";

import { WanderlogClient } from "../../src/wanderlog/client.js";
import { registerTools } from "../helpers/tools.js";

function offer(
  name: string,
  nightly: number,
  rating: number,
  freeCancellation: boolean,
) {
  return {
    source: "expedia",
    offerId: name,
    priceRate: {
      source: "expedia",
      amount: nightly,
      currencyCode: "SGD",
      frequency: "nightly",
      bookingUrl: `/hotels/details/1/${name.toLowerCase().replace(" ", "-")}`,
      hasFreeCancellation: freeCancellation,
      total: { amount: nightly * 2, currencyCode: "SGD" },
    },
    lodging: {
      id: { type: "internal", propertyId: 1 },
      name,
      hotelClass: 4,
      rating: { source: "Expedia", value: rating },
      ratingCount: 120,
      location: { latitude: 48.86, longitude: 2.3 },
    },
  };
}

const geos = {
  success: true,
  data: [
    { id: 2, name: "Paris, Texas", popularity: 10, bounds: [0, 0, 1, 1] },
    {
      id: 9614,
      name: "Paris",
      countryName: "France",
      popularity: 857235,
      bounds: [2.22, 48.81, 2.47, 48.9],
    },
  ],
};

const lodgings = {
  success: true,
  data: {
    isComplete: false,
    offers: [
      offer("Hotel A", 300, 4.6, true),
      offer("Hotel B", 150, 3.9, true),
      offer("Hotel C", 500, 4.8, false),
    ],
  },
};

function createClient(): {
  client: WanderlogClient;
  bodies: unknown[];
} {
  const bodies: unknown[] = [];
  const client = new WanderlogClient(
    { wanderlogCookie: "s%3Asecret-cookie" },
    async (url, init) => {
      if (url.includes("/api/geo/autocomplete/")) {
        return Response.json(geos);
      }
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json(lodgings);
    },
  );
  return { client, bodies };
}

describe("hotel search", () => {
  it("searches the most popular matching destination without setting a currency", async () => {
    const { client, bodies } = createClient();

    await client.searchHotels({
      destination: "Paris",
      checkIn: "2027-03-01",
      checkOut: "2027-03-03",
    });

    expect(bodies).toEqual([
      {
        geoId: 9614,
        bounds: [2.22, 48.81, 2.47, 48.9],
        dates: { startDate: "2027-03-01", endDate: "2027-03-03" },
        guests: { adultCount: 2, roomCount: 1, childrenAges: [] },
        sortBy: "ratings",
        filters: {
          priceRange: null,
          hotelClasses: null,
          minGuestRating: null,
          propertyTypes: { lodgingTypes: null, accommodationTypes: null },
          hotelOrVacationRental: "both",
          amenities: null,
          minBedsInRoom: null,
          propertyName: "",
          vacationRentalFilters: { amenities: [] },
        },
        sources: ["airbnb", "expedia", "google", "kayak"],
      },
    ]);
  });

  it("maps offers and applies price, rating, cancellation and limit filters", async () => {
    const { client } = createClient();

    const result = await client.searchHotels({
      destination: "Paris",
      checkIn: "2027-03-01",
      checkOut: "2027-03-03",
      maxNightlyPrice: 400,
      minRating: 4,
      freeCancellationOnly: true,
      limit: 5,
    });

    expect(result).toEqual({
      destination: "Paris, France",
      complete: false,
      hotels: [
        {
          name: "Hotel A",
          hotelClass: 4,
          rating: 4.6,
          ratingSource: "Expedia",
          ratingCount: 120,
          nightlyPrice: 300,
          totalPrice: 600,
          currency: "SGD",
          freeCancellation: true,
          source: "expedia",
          bookingUrl: "https://wanderlog.com/hotels/details/1/hotel-a",
          location: { lat: 48.86, lng: 2.3 },
        },
      ],
    });
  });

  it("rejects a stay that does not end after it starts", async () => {
    const { client, bodies } = createClient();

    await expect(
      client.searchHotels({
        destination: "Paris",
        checkIn: "2027-03-03",
        checkOut: "2027-03-03",
      }),
    ).rejects.toThrow("checkOut (2027-03-03) must be after checkIn (2027-03-03).");
    expect(bodies).toEqual([]);
  });

  it("formats hotels for the assistant", async () => {
    const { client } = createClient();
    const { handlers } = registerTools(client);

    const result = (await handlers.get("wanderlog_search_hotels")?.({
      destination: "Paris",
      checkIn: "2027-03-01",
      checkOut: "2027-03-03",
      limit: 2,
      sortBy: "price_low_to_high",
    })) as { content: Array<{ text: string }> };

    expect(result.content[0]!.text).toBe(
      [
        "Hotels in Paris, France for 2027-03-01 to 2027-03-03:",
        "1. Hotel A - 4★, rated 4.6 (Expedia, 120 reviews) - SGD 300/night, SGD 600 total, free cancellation",
        "   https://wanderlog.com/hotels/details/1/hotel-a",
        "2. Hotel B - 4★, rated 3.9 (Expedia, 120 reviews) - SGD 150/night, SGD 300 total, free cancellation",
        "   https://wanderlog.com/hotels/details/1/hotel-b",
        "Wanderlog was still collecting prices; search again for more results.",
      ].join("\n"),
    );
  });
});
