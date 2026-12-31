import { z } from "zod";

import { HOTEL_SORTS } from "../wanderlog/types.js";

import { defineTool, isoDate, readHints } from "./define.js";
import {
  formatGuideSearchResult,
  formatHotelSearchResult,
  formatPlaceDetailsResult,
  formatPlaceSearchResult,
  formatTripDetailResult,
} from "./format.js";

export const discoveryTools = [
  defineTool({
    name: "wanderlog_search_places",
    title: "Search Wanderlog places",
    description:
      "Find real-world places near a latitude and longitude. Returns place names and place IDs; add one to a trip with wanderlog_add_place.",
    input: {
      query: z
        .string()
        .min(1)
        .describe("What to search for, for example sushi restaurant or museum."),
      latitude: z.number().describe("Latitude used to bias place search."),
      longitude: z.number().describe("Longitude used to bias place search."),
    },
    annotations: readHints({ idempotent: false }),
    run: async (client, input) =>
      formatPlaceSearchResult(input.query, await client.searchPlaces(input)),
  }),
  defineTool({
    name: "wanderlog_get_place_details",
    title: "Get Wanderlog place details",
    description:
      "Get a place's address, rating, opening hours, website, phone and Google Maps link by its placeId from wanderlog_search_places.",
    input: {
      placeId: z
        .string()
        .min(1)
        .describe("Place ID from wanderlog_search_places."),
    },
    annotations: readHints(),
    run: async (client, { placeId }) =>
      formatPlaceDetailsResult(await client.getPlaceDetails(placeId)),
  }),
  defineTool({
    name: "wanderlog_search_hotels",
    title: "Search Wanderlog hotels",
    description:
      "Compare hotel and rental offers for a destination and dates. Returns nightly and total prices in your Wanderlog account currency, ratings, free cancellation and a booking link. Add one to a trip with wanderlog_add_hotel.",
    input: {
      destination: z
        .string()
        .min(1)
        .describe("City or region, for example Paris."),
      checkIn: isoDate("Check-in date, YYYY-MM-DD."),
      checkOut: isoDate("Check-out date, YYYY-MM-DD."),
      adults: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Adults. Defaults to 2."),
      rooms: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Rooms. Defaults to 1."),
      sortBy: z
        .enum(HOTEL_SORTS)
        .optional()
        .describe("Sort order. Defaults to ratings."),
      maxNightlyPrice: z
        .number()
        .positive()
        .optional()
        .describe("Only offers at or below this nightly price."),
      minRating: z
        .number()
        .min(0)
        .max(5)
        .optional()
        .describe("Only offers rated at least this, on a 0-5 scale."),
      freeCancellationOnly: z
        .boolean()
        .optional()
        .describe("Only offers with free cancellation."),
      limit: z
        .number()
        .int()
        .min(1)
        .max(30)
        .optional()
        .describe("Maximum hotels to return. Defaults to 10."),
    },
    annotations: readHints({ idempotent: false }),
    run: async (client, input) =>
      formatHotelSearchResult(input, await client.searchHotels(input)),
  }),
  defineTool({
    name: "wanderlog_search_guides",
    title: "Search Wanderlog guides",
    description: "Find public Wanderlog guides for a destination.",
    input: {
      destination: z
        .string()
        .min(1)
        .describe(
          "Destination to search public Wanderlog guides for, for example Vietnam or Kyoto.",
        ),
    },
    annotations: readHints({ idempotent: false }),
    run: async (client, input) =>
      formatGuideSearchResult(
        input.destination,
        await client.searchGuides(input),
      ),
  }),
  defineTool({
    name: "wanderlog_get_guide",
    title: "Get Wanderlog guide",
    description:
      "Read a public Wanderlog guide returned by wanderlog_search_guides.",
    input: {
      guideKey: z
        .string()
        .min(1)
        .describe("Guide key returned by wanderlog_search_guides."),
      day: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Optional guide itinerary day number."),
    },
    annotations: readHints(),
    run: async (client, { guideKey, day }) => {
      const guide = await client.getGuide(guideKey, { day });
      if (!guide) {
        throw new Error(
          `Wanderlog guide "${guideKey}" not found. Use wanderlog_search_guides to find a guide key.`,
        );
      }
      return formatTripDetailResult(guide, "wanderlog_get_guide");
    },
  }),
];
