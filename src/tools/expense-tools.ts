import { z } from "zod";

import {
  defineTool,
  isoDate,
  readHints,
  tripKey,
  writeHints,
} from "./define.js";
import {
  formatExpenseListResult,
  formatTripMutationResult,
} from "./format.js";

const currencyCode = (description: string) =>
  z.string().length(3).describe(description);

const expenseFilter = {
  tripId: tripKey,
  description: z
    .string()
    .min(1)
    .optional()
    .describe("Optional case-insensitive expense description filter."),
  date: isoDate("Optional exact expense date, YYYY-MM-DD.").optional(),
  amount: z.number().positive().optional().describe("Optional exact amount."),
  currency: currencyCode(
    "Optional ISO 4217 currency code, e.g. USD.",
  ).optional(),
};

export const expenseTools = [
  defineTool({
    name: "wanderlog_add_expense",
    title: "Add Wanderlog expense",
    description: "Add an unlinked budget expense to a live Wanderlog trip.",
    input: {
      tripId: tripKey,
      title: z.string().min(1).describe("Expense title."),
      amount: z.number().positive().describe("Expense amount."),
      currency: currencyCode("ISO 4217 currency code, e.g. USD."),
      paidBy: z.string().min(1).describe("Name of the person who paid."),
      splitWith: z
        .array(z.string().min(1))
        .optional()
        .describe("Names of people splitting the expense."),
      note: z.string().min(1).optional().describe("Optional expense note."),
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.addExpense(input)),
  }),
  defineTool({
    name: "wanderlog_list_expenses",
    title: "List Wanderlog expenses",
    description:
      "List live budget expenses for a Wanderlog trip. Returns amount, currency, description, category and date for each expense.",
    input: expenseFilter,
    annotations: readHints(),
    run: async (client, input) =>
      formatExpenseListResult(input.tripId, await client.listExpenses(input)),
  }),
  defineTool({
    name: "wanderlog_edit_expense",
    title: "Edit Wanderlog expense",
    description: "Edit one live Wanderlog budget expense.",
    input: {
      ...expenseFilter,
      description: z
        .string()
        .min(1)
        .describe("Case-insensitive expense description to edit."),
      newDescription: z.string().min(1).optional().describe("New description."),
      newAmount: z.number().positive().optional().describe("New amount."),
      newCurrency: currencyCode(
        "New ISO 4217 currency code, e.g. EUR.",
      ).optional(),
      newCategory: z.string().min(1).optional().describe("New category."),
      newDate: isoDate("New expense date, YYYY-MM-DD.").optional(),
    },
    annotations: writeHints({ destructive: true, idempotent: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.editExpense(input)),
  }),
  defineTool({
    name: "wanderlog_remove_expense",
    title: "Remove Wanderlog expense",
    description: "Remove one live Wanderlog budget expense.",
    input: {
      ...expenseFilter,
      description: z
        .string()
        .min(1)
        .describe("Case-insensitive expense description to remove."),
    },
    annotations: writeHints({ destructive: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.removeExpense(input)),
  }),
];
