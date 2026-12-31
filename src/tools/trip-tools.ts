import { z } from "zod";

import {
  defineTool,
  isoDate,
  readHints,
  type TripClient,
  tripKey,
  writeHints,
} from "./define.js";
import {
  formatCreatedTripResult,
  formatDayRouteResult,
  formatTripDetailResult,
  formatTripForwardingEmailResult,
  formatTripListResult,
  formatTripMutationResult,
  formatTripUrlResult,
} from "./format.js";

async function requireTrip(
  client: TripClient,
  tripId: string,
  options: { day?: number } = {},
) {
  const trip = await client.getTrip(tripId, options);
  if (!trip) {
    throw new Error(
      `Wanderlog trip "${tripId}" not found. Use wanderlog_list_trips to find the trip key.`,
    );
  }
  return trip;
}

export const tripTools = [
  defineTool({
    name: "wanderlog_list_trips",
    title: "List Wanderlog trips",
    description:
      "List trips in the authenticated Wanderlog account. Returns each trip's key, title, dates and URL; pass the key as tripId to the other tools.",
    input: {},
    annotations: readHints(),
    run: async (client) => formatTripListResult(await client.listTrips()),
  }),
  defineTool({
    name: "wanderlog_get_trip",
    title: "Get Wanderlog trip",
    description:
      "View a full Wanderlog itinerary, or filter to one day. Returns each day's places and notes with times; long trips are cut short with a hint to read the remaining days with the day filter.",
    input: {
      tripId: tripKey,
      day: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Optional itinerary day number."),
    },
    annotations: readHints(),
    run: async (client, { tripId, day }) =>
      formatTripDetailResult(await requireTrip(client, tripId, { day })),
  }),
  defineTool({
    name: "wanderlog_get_day_route",
    title: "Get Wanderlog day route",
    description:
      "List one day's places in order with Wanderlog's travel time and distance between consecutive stops and a Google Maps directions link for each leg.",
    input: {
      tripId: tripKey,
      day: z.number().int().positive().describe("Day number, starting at 1."),
    },
    annotations: readHints(),
    run: async (client, { tripId, day }) =>
      formatDayRouteResult(await client.getDayRoute(tripId, day)),
  }),
  defineTool({
    name: "wanderlog_get_trip_url",
    title: "Get Wanderlog trip URL",
    description: "Get a shareable wanderlog.com link for a trip.",
    input: { tripId: tripKey },
    annotations: readHints(),
    run: async (client, { tripId }) =>
      formatTripUrlResult(await requireTrip(client, tripId)),
  }),
  defineTool({
    name: "wanderlog_get_trip_forwarding_email",
    title: "Get Wanderlog trip import email",
    description: "Get a trip's trip+<id>@wanderlog.com import address.",
    input: { tripId: tripKey },
    annotations: readHints(),
    run: async (client, { tripId }) =>
      formatTripForwardingEmailResult(await requireTrip(client, tripId)),
  }),
  defineTool({
    name: "wanderlog_create_trip",
    title: "Create Wanderlog trip",
    description:
      "Create a new Wanderlog trip with destination and dates. Returns the new trip key; then add content with wanderlog_add_place and wanderlog_add_note.",
    input: {
      destination: z
        .string()
        .min(1)
        .describe("City or region name to plan around, for example Lisbon."),
      startDate: isoDate("First day of the trip, YYYY-MM-DD."),
      endDate: isoDate("Last day of the trip, YYYY-MM-DD."),
      title: z
        .string()
        .min(1)
        .optional()
        .describe("Optional custom trip title."),
      privacy: z
        .enum(["private", "friends", "public"])
        .optional()
        .describe("Trip visibility. Defaults to private."),
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatCreatedTripResult(await client.createTrip(input)),
  }),
  defineTool({
    name: "wanderlog_update_trip_dates",
    title: "Update Wanderlog trip dates",
    description: "Update a live Wanderlog trip date range.",
    input: {
      tripId: tripKey,
      startDate: isoDate("New first day of the trip, YYYY-MM-DD."),
      endDate: isoDate("New last day of the trip, YYYY-MM-DD."),
      force: z
        .boolean()
        .optional()
        .describe("Allow removing day sections that contain itinerary blocks."),
    },
    annotations: writeHints({ destructive: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.updateTripDates(input)),
  }),
  defineTool({
    name: "wanderlog_sort_day",
    title: "Sort Wanderlog day by time",
    description:
      "Sort a day's stops by start time. Stops without a start time, and notes, keep their positions.",
    input: {
      tripId: tripKey,
      day: z
        .string()
        .min(1)
        .describe("Day to sort, for example day 2 or 2026-04-02."),
    },
    annotations: writeHints({ idempotent: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.sortDay(input)),
  }),
  defineTool({
    name: "wanderlog_rename_day",
    title: "Rename Wanderlog day",
    description: "Rename the heading for one live Wanderlog day section.",
    input: {
      tripId: tripKey,
      day: z
        .string()
        .min(1)
        .describe("Day to rename, for example day 2 or 2026-04-02."),
      heading: z
        .string()
        .describe("New day heading. Use empty string to clear."),
    },
    annotations: writeHints({ destructive: true, idempotent: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.renameDay(input)),
  }),
];
