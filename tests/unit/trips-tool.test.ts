import { describe, expect, it } from "vitest";

import {
  formatCreatedTripResult,
  formatGuideSearchResult,
  formatPlaceSearchResult,
  formatTripDetailResult,
  formatTripForwardingEmailResult,
  formatTripListResult,
  formatTripUrlResult,
} from "../../src/tools/format.js";
import type {
  CreatedTrip,
  GuideSearchResult,
  PlaceSearchResult,
  TripDetail,
  TripSummary,
} from "../../src/wanderlog/types.js";
import { registerTools } from "../helpers/tools.js";

describe("formatTripListResult", () => {
  it("formats trip summaries as readable text and structured content", () => {
    const trips: TripSummary[] = [
      {
        id: "12345",
        title: "Japan Golden Route",
        destination: "Japan",
        startDate: "2026-04-01",
        endDate: "2026-04-14",
        url: "https://wanderlog.com/view/12345/japan-golden-route",
      },
      {
        id: "67890",
        title: "Lisbon Long Weekend",
        destination: "Lisbon",
        startDate: null,
        endDate: null,
        url: "https://wanderlog.com/view/67890",
      },
    ];

    const result = formatTripListResult(trips);

    expect(result.content).toEqual([
      {
        type: "text",
        text:
          "Found 2 Wanderlog trips:\n" +
          "- Japan Golden Route (Japan, 2026-04-01 to 2026-04-14): https://wanderlog.com/view/12345/japan-golden-route\n" +
          "- Lisbon Long Weekend (Lisbon, dates not set): https://wanderlog.com/view/67890",
      },
    ]);
    expect(result.structuredContent).toEqual({ trips });
  });

  it("formats an empty trip list", () => {
    const result = formatTripListResult([]);

    expect(result.content).toEqual([
      {
        type: "text",
        text: "No Wanderlog trips found.",
      },
    ]);
    expect(result.structuredContent).toEqual({ trips: [] });
  });
});

describe("formatTripDetailResult", () => {
  it("formats a trip detail with day sections and general items", () => {
    const trip: TripDetail = {
      id: "12345",
      title: "Japan Golden Route",
      destination: "Japan",
      startDate: "2026-04-01",
      endDate: "2026-04-14",
      url: "https://wanderlog.com/view/12345/japan-golden-route",
      forwardingEmail: "trip+12345@wanderlog.com",
      days: [
        {
          day: 1,
          date: "2026-04-01",
          title: "Tokyo Arrival",
          items: [
            {
              type: "place",
              title: "Tokyo Station",
              note: "Pick up rail pass.",
              startTime: "10:00",
              endTime: "11:00",
            },
          ],
        },
      ],
      lists: [
        {
          title: "Before you go",
          items: [
            {
              type: "checklist",
              title: "Pre-trip checklist",
              note: "Passport and rail pass.",
              startTime: null,
              endTime: null,
            },
          ],
        },
      ],
    };

    const result = formatTripDetailResult(trip);

    expect(result.content[0]).toEqual({
      type: "text",
      text:
        "Japan Golden Route (Japan, 2026-04-01 to 2026-04-14)\n" +
        "https://wanderlog.com/view/12345/japan-golden-route\n\n" +
        "Day 1 - Tokyo Arrival - 2026-04-01\n" +
        "- [place] Tokyo Station (10:00-11:00): Pick up rail pass.\n\n" +
        "Before you go\n" +
        "- [checklist] Pre-trip checklist: Passport and rail pass.",
    });
    expect(result.structuredContent).toEqual({ trip });
  });
});

describe("trip link formatters", () => {
  const trip: TripDetail = {
    id: "12345",
    title: "Japan Golden Route",
    destination: "Japan",
    startDate: "2026-04-01",
    endDate: "2026-04-14",
    url: "https://wanderlog.com/view/12345/japan-golden-route",
    forwardingEmail: "trip+12345@wanderlog.com",
    days: [],
    lists: [],
  };

  it("formats the shareable trip URL", () => {
    expect(formatTripUrlResult(trip)).toEqual({
      content: [
        {
          type: "text",
          text: "Japan Golden Route: https://wanderlog.com/view/12345/japan-golden-route",
        },
      ],
      structuredContent: {
        tripId: "12345",
        url: "https://wanderlog.com/view/12345/japan-golden-route",
      },
    });
  });

  it("formats the trip forwarding email", () => {
    expect(formatTripForwardingEmailResult(trip)).toEqual({
      content: [
        {
          type: "text",
          text: "Japan Golden Route import email: trip+12345@wanderlog.com",
        },
      ],
      structuredContent: {
        tripId: "12345",
        forwardingEmail: "trip+12345@wanderlog.com",
      },
    });
  });
});

describe("v0.2 itinerary-building formatters", () => {
  it("formats a created trip with next-step guidance", () => {
    const trip: CreatedTrip = {
      id: "lisbon-key",
      numericId: 789,
      title: "Lisbon Long Weekend",
      destination: "Lisbon, Portugal",
      startDate: "2026-06-01",
      endDate: "2026-06-05",
      url: "https://wanderlog.com/view/lisbon-key",
    };

    const result = formatCreatedTripResult(trip);

    expect(result.content).toEqual([
      {
        type: "text",
        text:
          "Created Lisbon Long Weekend for Lisbon, Portugal (2026-06-01 to 2026-06-05).\n" +
          "Trip key: lisbon-key\n" +
          "URL: https://wanderlog.com/view/lisbon-key\n\n" +
          "Next: search for real places with wanderlog_search_places, then add places, practical notes, lodging, and a checklist.",
      },
    ]);
    expect(result.structuredContent).toEqual({ trip });
  });

  it("formats place search results for concise selection", () => {
    const places: PlaceSearchResult[] = [
      {
        id: "place-123",
        title: "Time Out Market Lisboa",
        description: "Lisbon, Portugal",
      },
      {
        id: "place-456",
        title: "MAAT",
        description: null,
      },
    ];

    const result = formatPlaceSearchResult("food hall", places);

    expect(result.content).toEqual([
      {
        type: "text",
        text:
          'Found 2 places for "food hall":\n' +
          "1. Time Out Market Lisboa - Lisbon, Portugal [place_id: place-123]\n" +
          "2. MAAT [place_id: place-456]",
      },
    ]);
    expect(result.structuredContent).toEqual({ places });
  });

  it("formats empty place search results", () => {
    const result = formatPlaceSearchResult("ramen", []);

    expect(result.content).toEqual([
      {
        type: "text",
        text: 'No Wanderlog places found for "ramen".',
      },
    ]);
    expect(result.structuredContent).toEqual({ places: [] });
  });

  it("formats guide search results with guide keys for follow-up reads", () => {
    const guides: GuideSearchResult = {
      geo: { id: 86655, name: "Vietnam", country: null },
      guides: [
        {
          id: "guide-key",
          title: "Vietnam Loop",
          author: "traveler",
          placeCount: 42,
          viewCount: 1234,
          likeCount: 56,
          blurb: "A practical route.",
          editedAt: "2026-05-03T02:05:37+00:00",
          url: "https://wanderlog.com/view/guide-key",
        },
      ],
    };

    const result = formatGuideSearchResult("Vietnam", guides);

    expect(result.content).toEqual([
      {
        type: "text",
        text:
          'Found 1 Wanderlog guide for "Vietnam" (Vietnam):\n' +
          "1. Vietnam Loop by traveler - 42 places, 1234 views [guide_key: guide-key]\n" +
          "A practical route.",
      },
    ]);
    expect(result.structuredContent).toEqual({ guides });
  });

  it("formats empty guide search results", () => {
    const guides: GuideSearchResult = {
      geo: { id: 999, name: "Smalltown", country: "Portugal" },
      guides: [],
    };

    const result = formatGuideSearchResult("Smalltown", guides);

    expect(result.content).toEqual([
      {
        type: "text",
        text: 'No public Wanderlog guides found for "Smalltown" (Smalltown, Portugal).',
      },
    ]);
    expect(result.structuredContent).toEqual({ guides });
  });
});

describe("registerTripTools", () => {
  it("routes add-place through the live client", async () => {
    let addedPlace: unknown = null;
    const { handlers } = registerTools({
      addPlace: async (input) => {
        addedPlace = input;
        return { tripId: "trip-key", message: "Added place." };
      },
    });

    const result = await handlers.get("wanderlog_add_place")?.({
      tripId: "trip-key",
      place: "Tokyo Station",
      day: "day 1",
      note: "Pick up bento.",
    });

    expect(addedPlace).toEqual({
      tripId: "trip-key",
      place: "Tokyo Station",
      day: "day 1",
      note: "Pick up bento.",
    });
    expect(result).toMatchObject({
      structuredContent: {
        result: { tripId: "trip-key", message: "Added place." },
      },
    });
  });

  it("routes add-note through the live client", async () => {
    let addedNote: unknown = null;
    const { handlers } = registerTools({
      addNote: async (input) => {
        addedNote = input;
        return { tripId: "trip-key", message: "Added note." };
      },
    });

    const result = await handlers.get("wanderlog_add_note")?.({
      tripId: "trip-key",
      text: "Book train seats.",
      day: "day 1",
    });

    expect(addedNote).toEqual({
      tripId: "trip-key",
      text: "Book train seats.",
      day: "day 1",
    });
    expect(result).toMatchObject({
      structuredContent: {
        result: { tripId: "trip-key", message: "Added note." },
      },
    });
  });

  it("passes the optional guide day filter to the client", async () => {
    let guideRequest: { guideKey: string; options?: { day?: number } } | null =
      null;
    const { handlers } = registerTools({
      getGuide: async (guideKey, options) => {
        guideRequest = { guideKey, options };
        return {
          id: guideKey,
          title: "Guide",
          destination: null,
          startDate: null,
          endDate: null,
          url: "https://wanderlog.com/view/guide-key",
          forwardingEmail: null,
          days: [],
          lists: [],
        };
      },
    });

    await handlers.get("wanderlog_get_guide")?.({
      guideKey: "guide-key",
      day: 2,
    });

    expect(guideRequest).toEqual({
      guideKey: "guide-key",
      options: { day: 2 },
    });
  });

  it("routes add-hotel through the live client", async () => {
    let addedHotel: unknown = null;
    const { handlers } = registerTools({
      addHotel: async (input) => {
        addedHotel = input;
        return { tripId: "trip-key", message: "Added hotel." };
      },
    });

    const result = await handlers.get("wanderlog_add_hotel")?.({
      tripId: "trip-key",
      hotel: "Grand Hyatt Tokyo",
      checkIn: "2026-04-01",
      checkOut: "2026-04-05",
    });

    expect(addedHotel).toEqual({
      tripId: "trip-key",
      hotel: "Grand Hyatt Tokyo",
      checkIn: "2026-04-01",
      checkOut: "2026-04-05",
    });
    expect(result).toMatchObject({
      structuredContent: {
        result: { tripId: "trip-key", message: "Added hotel." },
      },
    });
  });
});
