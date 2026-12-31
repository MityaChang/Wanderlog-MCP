import { z } from "zod";

import { defineTool, tripKey, writeHints } from "./define.js";
import { formatTripMutationResult } from "./format.js";

export const sectionTools = [
  defineTool({
    name: "wanderlog_add_section",
    title: "Add Wanderlog section",
    description:
      "Add a new custom section to a live Wanderlog trip itinerary. Sections group places, notes, and other blocks thematically. The new section is empty; add content with wanderlog_add_place, wanderlog_add_note, or wanderlog_add_checklist.",
    input: {
      tripId: tripKey,
      heading: z
        .string()
        .optional()
        .describe(
          "Heading for the new section (e.g. 'Food & Drink', 'Must-See Spots'). Omit for an untitled section.",
        ),
      afterSection: z
        .string()
        .min(1)
        .optional()
        .describe(
          "Insert the new section immediately after an existing section identified by its heading. Omit to append at the end.",
        ),
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.addSection(input)),
  }),
  defineTool({
    name: "wanderlog_update_section",
    title: "Rename Wanderlog section",
    description:
      "Renames the heading of a custom section in a live Wanderlog trip. Pass an empty string to clear the heading. Day sections, the default place list, and system sections (hotels, flights, transit) cannot be renamed with this tool.",
    input: {
      tripId: tripKey,
      section: z
        .string()
        .min(1)
        .describe(
          "The section to rename, identified by its current heading. Use wanderlog_get_trip to see available sections.",
        ),
      heading: z
        .string()
        .describe(
          'New heading for the section. Pass "" (empty string) to clear it back to an untitled section.',
        ),
    },
    annotations: writeHints({ destructive: true, idempotent: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.updateSection(input)),
  }),
  defineTool({
    name: "wanderlog_reorder_section",
    title: "Reorder Wanderlog list",
    description:
      "Move a custom list to a new position among the trip's custom lists. Days, \"Notes\" and \"Places to visit\" keep their places.",
    input: {
      tripId: tripKey,
      section: z
        .string()
        .min(1)
        .describe("Heading of the custom list to move."),
      position: z
        .number()
        .int()
        .positive()
        .describe("New position among the custom lists, starting at 1."),
    },
    annotations: writeHints({ idempotent: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.reorderSection(input)),
  }),
  defineTool({
    name: "wanderlog_delete_section",
    title: "Delete Wanderlog section",
    description:
      "Permanently deletes a custom section and all its blocks from a live Wanderlog trip. Day sections, the default place list, and system sections (hotels, flights, transit) are protected and cannot be deleted with this tool.",
    input: {
      tripId: tripKey,
      section: z
        .string()
        .min(1)
        .describe(
          "The section to delete, identified by its heading. Use wanderlog_get_trip to see available sections.",
        ),
    },
    annotations: writeHints({ destructive: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.deleteSection(input)),
  }),
];
