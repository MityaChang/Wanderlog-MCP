import { describe, expect, it } from "vitest";

import { createLiveClient, TEST_USER_ID } from "../helpers/live-trip.js";

const author = { type: "user", userId: TEST_USER_ID };

function airport(iata: string, name: string) {
  return { iata, name, cityName: name, googlePlace: { name } };
}

function leg(from: string, to: string, departTime: string) {
  return {
    depart: {
      type: "depart",
      date: "2026-04-01",
      time: departTime,
      airport: airport(from, from),
    },
    arrive: {
      type: "arrive",
      date: "2026-04-01",
      time: "23:00",
      airport: airport(to, to),
    },
  };
}

function flightStops(legs: unknown[], seen: string[] = []) {
  return {
    "/api/flights/flightStops": (url: URL) => {
      seen.push(url.search);
      return { success: true, data: legs };
    },
  };
}

const trip = {
  title: "Japan Golden Route",
  itinerary: {
    sections: [
      { type: "textOnly", mode: "placeList", blocks: [] },
      { type: "hotels", mode: "placeList", blocks: [] },
      { mode: "dayPlan", date: "2026-04-01", blocks: [] },
    ],
  },
};

describe("transport tools", () => {
  it("adds a looked-up flight to a new flights section", async () => {
    const seen: string[] = [];
    const { client, mutationClient } = createLiveClient(
      trip,
      flightStops([leg("SIN", "HND", "08:00")], seen),
    );

    await expect(
      client.addFlight({
        tripId: "trip-key",
        airline: "SQ",
        airlineName: "Singapore Airlines",
        flightNumber: 634,
        date: "2026-04-01",
      }),
    ).resolves.toMatchObject({
      message: expect.stringMatching(/SQ 634.*SIN.*HND.*Flights/),
    });

    expect(seen).toEqual([
      "?airlineIata=SQ&flightNumber=634&departDate=2026-04-01",
    ]);
    expect(mutationClient.submitted).toEqual([
      [
        {
          p: ["itinerary", "sections", 1],
          li: expect.objectContaining({
            type: "flights",
            heading: "Flights",
            blocks: [
              {
                id: expect.any(Number),
                type: "flight",
                addedBy: author,
                attachments: [],
                flightInfo: {
                  airline: {
                    iata: "SQ",
                    icao: null,
                    name: "Singapore Airlines",
                    localizedName: "Singapore Airlines",
                  },
                  number: 634,
                },
                ...leg("SIN", "HND", "08:00"),
                text: { ops: [{ insert: "\n" }] },
                travelerNames: [],
                confirmationNumber: "",
              },
            ],
          }),
        },
      ],
    ]);
  });

  it("asks which leg to add for a multi-stop flight", async () => {
    const legs = [leg("SIN", "HKG", "08:00"), leg("HKG", "HND", "13:00")];
    const { client, mutationClient } = createLiveClient(
      trip,
      flightStops(legs),
    );
    const input = {
      tripId: "trip-key",
      airline: "CX",
      flightNumber: 500,
      date: "2026-04-01",
    };

    await expect(client.addFlight(input)).rejects.toThrow(
      /SIN → HKG.*HKG → HND.*departAirport/,
    );
    await client.addFlight({ ...input, departAirport: "hkg" });

    expect(mutationClient.submitted[0]?.[0]).toMatchObject({
      li: {
        blocks: [
          {
            flightInfo: { airline: { iata: "CX", name: "CX" } },
            depart: { airport: { iata: "HKG" } },
          },
        ],
      },
    });
  });

  it("explains when Wanderlog finds no such flight", async () => {
    const { client } = createLiveClient(trip, flightStops([]));

    await expect(
      client.addFlight({
        tripId: "trip-key",
        airline: "SQ",
        flightNumber: 9999,
        date: "2026-04-01",
      }),
    ).rejects.toThrow(/No SQ 9999 flight.*2026-04-01/);
  });

  it("adds a train between two places to the transit section", async () => {
    const { client, mutationClient } = createLiveClient({
      ...trip,
      itinerary: {
        sections: [
          {
            type: "transit",
            mode: "placeList",
            heading: "公共交通",
            blocks: [{ id: 1, type: "bus" }],
          },
        ],
      },
    });

    await expect(
      client.addTransit({
        tripId: "trip-key",
        mode: "train",
        from: "Tokyo Station",
        to: "Kyoto Station",
        date: "2026-04-02",
        departTime: "09:00",
        arriveTime: "11:15",
        carrier: "JR Central",
      }),
    ).resolves.toMatchObject({ message: expect.stringContaining("公共交通") });

    expect(mutationClient.submitted).toEqual([
      [
        {
          p: ["itinerary", "sections", 0, "blocks", 1],
          li: {
            id: expect.any(Number),
            type: "train",
            addedBy: author,
            attachments: [],
            carrier: "JR Central",
            depart: {
              place: expect.objectContaining({ name: "Tokyo Station" }),
              time: "09:00",
              date: "2026-04-02",
            },
            arrive: {
              place: expect.objectContaining({ name: "Kyoto Station" }),
              time: "11:15",
              date: "2026-04-02",
            },
            text: { ops: [{ insert: "\n" }] },
          },
        },
      ],
    ]);
  });

  it("adds a rental car, returning it where it was picked up", async () => {
    const { client, mutationClient } = createLiveClient(trip);

    await client.addRentalCar({
      tripId: "trip-key",
      pickUp: "Hertz Shinjuku",
      pickUpDate: "2026-04-02",
      pickUpTime: "10:00",
      dropOffDate: "2026-04-04",
    });

    const pickUpPlace = expect.objectContaining({ name: "Hertz Shinjuku" });
    expect(mutationClient.submitted[0]?.[0]).toMatchObject({
      p: ["itinerary", "sections", 2],
      li: {
        type: "rentalCars",
        heading: "Rental cars",
        blocks: [
          {
            type: "rentalCar",
            pickUp: {
              place: pickUpPlace,
              airportOrGeo: null,
              time: "10:00",
              date: "2026-04-02",
            },
            dropOff: {
              place: pickUpPlace,
              airportOrGeo: null,
              time: null,
              date: "2026-04-04",
            },
          },
        ],
      },
    });
  });

  it("rejects a rental car returned before pick-up", async () => {
    const { client } = createLiveClient(trip);

    await expect(
      client.addRentalCar({
        tripId: "trip-key",
        pickUp: "Hertz Shinjuku",
        pickUpDate: "2026-04-04",
        dropOffDate: "2026-04-02",
      }),
    ).rejects.toThrow(/dropOffDate.*pickUpDate/);
  });
});
