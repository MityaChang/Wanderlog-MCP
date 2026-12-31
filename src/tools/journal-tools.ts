import { z } from "zod";

import {
  clockTime,
  defineTool,
  isoDate,
  readHints,
  tripKey,
  writeHints,
} from "./define.js";
import { formatJournalResult, formatTripMutationResult } from "./format.js";

const stopRef = {
  stop: z
    .string()
    .min(1)
    .describe("Journal stop title, or part of it, from wanderlog_list_journal."),
  stopDate: isoDate(
    "Only match stops on this date, YYYY-MM-DD. Use it when titles repeat.",
  ).optional(),
};

export const journalTools = [
  defineTool({
    name: "wanderlog_list_journal",
    title: "List Wanderlog journal",
    description:
      "List the stops in a trip's journal (the travelogue of places you visited), in date order, with each stop's date, time and notes.",
    input: { tripId: tripKey },
    annotations: readHints(),
    run: async (client, input) =>
      formatJournalResult(input.tripId, await client.listJournal(input.tripId)),
  }),
  defineTool({
    name: "wanderlog_add_journal_stop",
    title: "Add Wanderlog journal stop",
    description:
      "Add a visited place to a trip's journal with a date, time and notes. The stop is placed in date order and does not change the itinerary.",
    input: {
      tripId: tripKey,
      place: z
        .string()
        .min(1)
        .describe(
          "Place visited. Without placeId, the top Wanderlog match near the trip destination is used.",
        ),
      placeId: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Place ID from wanderlog_search_places. When given, it picks the exact place and the name is only a label.",
        ),
      date: isoDate("Visit date, YYYY-MM-DD."),
      time: clockTime(
        "Visit time in HH:mm, local to the trip. Defaults to 10:00.",
      ),
      title: z
        .string()
        .min(1)
        .optional()
        .describe("Stop title. Defaults to the place name."),
      text: z.string().min(1).optional().describe("Notes about the visit."),
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.addJournalStop(input)),
  }),
  defineTool({
    name: "wanderlog_edit_journal_stop",
    title: "Edit Wanderlog journal stop",
    description:
      "Change a journal stop's title, date, time or notes. New notes replace the old ones.",
    input: {
      tripId: tripKey,
      ...stopRef,
      title: z.string().min(1).optional().describe("New title."),
      date: isoDate("New visit date, YYYY-MM-DD.").optional(),
      time: clockTime("New visit time in HH:mm."),
      text: z.string().optional().describe("New notes. Empty clears them."),
    },
    annotations: writeHints({ destructive: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.editJournalStop(input)),
  }),
  defineTool({
    name: "wanderlog_remove_journal_stop",
    title: "Remove Wanderlog journal stop",
    description: "Delete one stop from a trip's journal.",
    input: { tripId: tripKey, ...stopRef },
    annotations: writeHints({ destructive: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.removeJournalStop(input)),
  }),
];
