import { z } from "zod";

import { REMOVABLE_KINDS } from "../wanderlog/types.js";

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

const checklistItems = (description: string) =>
  z.array(z.string().min(1)).min(1).optional().describe(description);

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
      text: z
        .string()
        .min(1)
        .describe(
          'Note text. Supports **bold**, *italic*, [links](https://…), and lines starting with "- " or "1. " for lists.',
        ),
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
    description:
      "Add a hotel with check-in and check-out dates to the trip's hotels and lodging section, where the Wanderlog app keeps them. The section is created if the trip has none.",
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
    name: "wanderlog_update_checklist",
    title: "Update Wanderlog checklist",
    description:
      "Tick, untick, add, remove or rename items in an existing checklist, in one change. Items match their text; an exact match wins over a partial one.",
    input: {
      tripId: tripKey,
      checklist: z
        .string()
        .min(1)
        .optional()
        .describe("Checklist title. Optional when the trip has one checklist."),
      check: checklistItems("Items to tick."),
      uncheck: checklistItems("Items to untick."),
      add: checklistItems("New items, added unticked at the end."),
      remove: checklistItems("Items to delete."),
      title: z.string().min(1).optional().describe("New checklist title."),
    },
    annotations: writeHints({ destructive: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.updateChecklist(input)),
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
      "Replace text in one existing Wanderlog note. oldText is matched against the note's plain text, without Markdown, and must match exactly one note; newText is inserted as plain text. Use wanderlog_remove_item to delete a note instead.",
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
    name: "wanderlog_move_place",
    title: "Move Wanderlog place",
    description:
      "Move a place to another day or list, or to a new position within its current one. Accepts the same place references as wanderlog_remove_item.",
    input: {
      tripId: tripKey,
      place: z
        .string()
        .min(1)
        .describe('Place to move, e.g. "Louvre" or "2nd Louvre on day 2".'),
      targetDay: optionalDay.describe(
        'Day to move to, e.g. "day 3" or a date. Omit to stay in the current day or list.',
      ),
      targetSection: optionalSection.describe(
        "List to move to, by heading. Use either targetDay or targetSection.",
      ),
      position: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Position in the target, starting at 1. Defaults to the end."),
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.movePlace(input)),
  }),
  defineTool({
    name: "wanderlog_remove_item",
    title: "Remove Wanderlog item",
    description:
      "Remove one place, hotel, note or checklist from a live Wanderlog trip. Places accept ordinals (\"2nd Louvre\") and day filters (\"Louvre on day 2\"); notes match their text and checklists their title. Ambiguous references list the candidates.",
    input: {
      tripId: tripKey,
      item: z
        .string()
        .min(1)
        .describe(
          "What to remove: a place name or reference, part of a note's text, or a checklist title.",
        ),
      kind: z
        .enum(REMOVABLE_KINDS)
        .optional()
        .describe("Only consider this kind of item. Hotels are places."),
    },
    annotations: writeHints({ destructive: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.removeItem(input)),
  }),
];
