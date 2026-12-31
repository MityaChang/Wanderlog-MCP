import { z } from "zod";

import {
  clockTime,
  defineTool,
  isoDate,
  optionalDay,
  optionalSection,
  tripKey,
  writeHints,
} from "./define.js";
import { formatTripMutationResult } from "./format.js";

export const itineraryTools = [
  defineTool({
    name: "wanderlog_add_place",
    title: "Add Wanderlog place",
    description:
      "Add a real place (with address, map pin and photos) to one live Wanderlog day or list. Defaults to the first day; day accepts \"day 2\", a date, or the day's heading, and section targets a list instead. The result names the place that was matched.",
    input: {
      tripId: tripKey,
      place: z
        .string()
        .min(1)
        .describe(
          "Place name. Without placeId, the top Wanderlog match near the trip destination is added.",
        ),
      placeId: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Place ID from wanderlog_search_places. When given, it picks the exact place and the name is only a label.",
        ),
      day: optionalDay,
      section: optionalSection,
      note: z
        .string()
        .min(1)
        .optional()
        .describe("Optional inline place note."),
      startTime: clockTime("Optional start time in HH:mm."),
      endTime: clockTime("Optional end time in HH:mm."),
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.addPlace(input)),
  }),
  defineTool({
    name: "wanderlog_add_note",
    title: "Add Wanderlog note",
    description:
      "Add a practical note to one live Wanderlog day or list. Defaults to the first day; day accepts \"day 2\", a date, or the day's heading, and section targets a list instead.",
    input: {
      tripId: tripKey,
      text: z.string().min(1).describe("Plain-text note content."),
      day: optionalDay,
      section: optionalSection,
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.addNote(input)),
  }),
  defineTool({
    name: "wanderlog_add_hotel",
    title: "Add Wanderlog hotel",
    description: "Add a hotel to the first live Wanderlog day section.",
    input: {
      tripId: tripKey,
      hotel: z
        .string()
        .min(1)
        .describe(
          "Hotel name. Without placeId, the top Wanderlog match near the trip destination is added.",
        ),
      placeId: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Place ID from wanderlog_search_places. When given, it picks the exact place and the name is only a label.",
        ),
      checkIn: isoDate("Check-in date, YYYY-MM-DD."),
      checkOut: isoDate("Check-out date, YYYY-MM-DD."),
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.addHotel(input)),
  }),
  defineTool({
    name: "wanderlog_add_checklist",
    title: "Add Wanderlog checklist",
    description:
      "Add a checklist to one live Wanderlog day or list. Defaults to the first day; day accepts \"day 2\", a date, or the day's heading, and section targets a list instead.",
    input: {
      tripId: tripKey,
      items: z.array(z.string().min(1)).min(1).describe("Checklist items."),
      title: z
        .string()
        .min(1)
        .optional()
        .describe("Optional checklist title."),
      day: optionalDay,
      section: optionalSection,
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.addChecklist(input)),
  }),
  defineTool({
    name: "wanderlog_annotate_place",
    title: "Annotate Wanderlog place",
    description:
      "Update an existing Wanderlog place with a note or time. Replaces the place's current note or times.",
    input: {
      tripId: tripKey,
      place: z.string().min(1).describe("Existing place name to update."),
      note: z.string().min(1).optional().describe("Inline place note."),
      startTime: clockTime("Optional start time in HH:mm."),
      endTime: clockTime("Optional end time in HH:mm."),
    },
    annotations: writeHints({ destructive: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.annotatePlace(input)),
  }),
  defineTool({
    name: "wanderlog_edit_note",
    title: "Edit Wanderlog note",
    description:
      "Replace text in one existing Wanderlog note. oldText must match exactly one note; use wanderlog_remove_note to delete a note instead.",
    input: {
      tripId: tripKey,
      oldText: z.string().min(1).describe("Existing note text to replace."),
      newText: z.string().describe("Replacement note text."),
    },
    annotations: writeHints({ destructive: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.editNote(input)),
  }),
  defineTool({
    name: "wanderlog_remove_note",
    title: "Remove Wanderlog note",
    description: "Remove one existing Wanderlog note by matching its text.",
    input: {
      tripId: tripKey,
      text: z.string().min(1).describe("Note text to match and remove."),
    },
    annotations: writeHints({ destructive: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.removeNote(input)),
  }),
  defineTool({
    name: "wanderlog_remove_place",
    title: "Remove Wanderlog place",
    description:
      "Remove one existing place from a live Wanderlog trip. Use an ordinal prefix (1st, 2nd, last) or a day filter (on day 2) to resolve duplicates.",
    input: {
      tripId: tripKey,
      place: z
        .string()
        .min(1)
        .describe(
          "Natural-language reference to the place to remove. Supports ordinal prefixes for duplicates: '1st X', '2nd X', 'last X'. Supports day filters: 'X on day 2' or 'X on 2026-04-02'.",
        ),
    },
    annotations: writeHints({ destructive: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.removePlace(input)),
  }),
];
