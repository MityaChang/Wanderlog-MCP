import { z } from "zod";

import { EXPENSE_CATEGORIES } from "../wanderlog/types.js";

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

const category = z.enum(EXPENSE_CATEGORIES);

const placeRef = (description: string) =>
  z
    .string()
    .min(1)
    .optional()
    .describe(
      `${description} Accepts the same place references as wanderlog_remove_item, e.g. "Louvre" or "2nd Louvre on day 2".`,
    );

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
    description:
      "Add a budget expense to a live Wanderlog trip, paid by you. Optionally link it to a place in the trip.",
    input: {
      tripId: tripKey,
      title: z.string().min(1).describe("Expense title."),
      amount: z.number().positive().describe("Expense amount."),
      currency: currencyCode("ISO 4217 currency code, e.g. USD."),
      category: category
        .optional()
        .describe("Expense category. Defaults to other."),
      date: isoDate("Expense date, YYYY-MM-DD. Defaults to today.").optional(),
      place: placeRef("Place in this trip the expense belongs to."),
    },
    annotations: writeHints(),
    run: async (client, input) =>
      formatTripMutationResult(await client.addExpense(input)),
  }),
  defineTool({
    name: "wanderlog_list_expenses",
    title: "List Wanderlog expenses",
    description:
      "List live budget expenses for a Wanderlog trip. Returns each expense's amount, category, date, linked place and whether you paid, plus totals by category and spending against the trip budget.",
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
      newCategory: category.optional().describe("New category."),
      newDate: isoDate("New expense date, YYYY-MM-DD.").optional(),
      newPlace: placeRef("Place in this trip to link the expense to."),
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
  defineTool({
    name: "wanderlog_set_budget",
    title: "Set Wanderlog trip budget",
    description:
      "Set a live Wanderlog trip's total budget, replacing the current amount. wanderlog_list_expenses reports spending against it.",
    input: {
      tripId: tripKey,
      amount: z.number().positive().describe("Total trip budget."),
      currency: currencyCode("ISO 4217 currency code, e.g. USD."),
    },
    annotations: writeHints({ destructive: true, idempotent: true }),
    run: async (client, input) =>
      formatTripMutationResult(await client.setBudget(input)),
  }),
];
