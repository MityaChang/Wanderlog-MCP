import { z } from "zod";

import {
  defineTool,
  isoDate,
  readHints,
  tripKey,
  writeHints,
} from "./define.js";
import {
  formatCreatedTripResult,
  formatTripDetailResult,
  formatTripForwardingEmailResult,
  formatTripListResult,
  formatTripMutationResult,
  formatTripUrlResult,
} from "./format.js";

const tripId = z
  .string()
  .min(1)
  .describe("Wanderlog trip ID, for example 12345.");

export const tripTools = [
  defineTool({
    name: "wanderlog_list_trips",
    title: "List Wanderlog trips",
    description: "List trips in the authenticated Wanderlog account.",
    input: {},
    annotations: readHints(),
    run: async (client) => formatTripListResult(await client.listTrips()),
  }),
  defineTool({
    name: "wanderlog_get_trip",
    title: "Get Wanderlog trip",
    description: "View a full Wanderlog itinerary, or filter to one day.",
    input: {
      tripId,
      day: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Optional itinerary day number."),
    },
    annotations: readHints(),
    run: async (client, { tripId, day }) =>
      formatTripDetailResult(await client.getTrip(tripId, { day })),
  }),
  defineTool({
    name: "wanderlog_get_trip_url",
    title: "Get Wanderlog trip URL",
    description: "Get a shareable wanderlog.com link for a trip.",
    input: { tripId },
    annotations: readHints(),
    run: async (client, { tripId }) =>
      formatTripUrlResult(await client.getTrip(tripId)),
  }),
  defineTool({
    name: "wanderlog_get_trip_forwarding_email",
    title: "Get Wanderlog trip import email",
    description: "Get a trip's trip+<id>@wanderlog.com import address.",
    input: { tripId },
    annotations: readHints(),
    run: async (client, { tripId }) =>
      formatTripForwardingEmailResult(await client.getTrip(tripId)),
  }),
  defineTool({
    name: "wanderlog_create_trip",
    title: "Create Wanderlog trip",
    description: "Create a new Wanderlog trip with destination and dates.",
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
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.renameDay(input)),
  }),
];
