import { z } from "zod";

import { defineTool, readHints } from "./define.js";
import {
  formatGuideSearchResult,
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
