import { describe, expect, it } from "vitest";

import { createLiveClient } from "../helpers/live-trip.js";
import { registerTools } from "../helpers/tools.js";

function createBudgetTrip(): unknown {
  return {
    title: "Japan Golden Route",
    itinerary: {
      budget: {
        expenses: [
          {
            id: 90001,
            amount: { amount: 12.5, currencyCode: "USD" },
            category: "food",
            description: "Lunch at Ichiran Ramen",
            date: "2026-04-01",
            associatedDate: "2026-04-01",
            paidByUserId: 123,
          },
          {
            id: 90002,
            amount: { amount: 8, currencyCode: "USD" },
            category: "publicTransit",
            description: "Subway day pass",
            date: "2026-04-01",
            associatedDate: "2026-04-01",
            paidByUserId: 123,
          },
        ],
      },
    },
  };
}

describe("live expense tools", () => {
  it("lists expenses with optional filters", async () => {
    const { client } = createLiveClient(createBudgetTrip());

    await expect(
      client.listExpenses({ tripId: "trip-key", currency: "usd" }),
    ).resolves.toEqual([
      {
        index: 0,
        id: 90001,
        amount: 12.5,
        currency: "USD",
        category: "food",
        description: "Lunch at Ichiran Ramen",
        date: "2026-04-01",
      },
      {
        index: 1,
        id: 90002,
        amount: 8,
        currency: "USD",
        category: "publicTransit",
        description: "Subway day pass",
        date: "2026-04-01",
      },
    ]);
  });

  it("edits one matched expense with field-level JSON0 ops", async () => {
    const { client, mutationClient } = createLiveClient(createBudgetTrip());

    await expect(
      client.editExpense({
        tripId: "trip-key",
        description: "subway",
        newDescription: "Metro 72h pass",
        newAmount: 9.5,
        newCurrency: "eur",
        newDate: "2026-04-02",
      }),
    ).resolves.toMatchObject({
      tripId: "trip-key",
      message: expect.stringContaining("Updated expense"),
    });

    expect(mutationClient.submitted).toEqual([
      [
        {
          p: ["itinerary", "budget", "expenses", 1, "description"],
          od: "Subway day pass",
          oi: "Metro 72h pass",
        },
        {
          p: ["itinerary", "budget", "expenses", 1, "amount", "amount"],
          od: 8,
          oi: 9.5,
        },
        {
          p: ["itinerary", "budget", "expenses", 1, "amount", "currencyCode"],
          od: "USD",
          oi: "EUR",
        },
        {
          p: ["itinerary", "budget", "expenses", 1, "date"],
          od: "2026-04-01",
          oi: "2026-04-02",
        },
        {
          p: ["itinerary", "budget", "expenses", 1, "associatedDate"],
          od: "2026-04-01",
          oi: "2026-04-02",
        },
      ],
    ]);
  });

  it("removes one matched expense with a list delete op", async () => {
    const trip = createBudgetTrip() as {
      itinerary: { budget: { expenses: unknown[] } };
    };
    const removedExpense = trip.itinerary.budget.expenses[1];
    const { client, mutationClient } = createLiveClient(trip);

    await expect(
      client.removeExpense({ tripId: "trip-key", description: "subway" }),
    ).resolves.toMatchObject({
      tripId: "trip-key",
      message: expect.stringContaining("Removed expense"),
    });

    expect(mutationClient.submitted).toEqual([
      [
        {
          p: ["itinerary", "budget", "expenses", 1],
          ld: removedExpense,
        },
      ],
    ]);
  });

  it("appends an unlinked expense via JSON0 li op", async () => {
    const { client, mutationClient } = createLiveClient(createBudgetTrip());

    const result = await client.addExpense({
      tripId: "trip-key",
      title: "Dinner at Nobu",
      amount: 45.5,
      currency: "usd",
      paidBy: "Alex",
      splitWith: ["Sam"],
    });

    expect(result).toMatchObject({
      tripId: "trip-key",
      message: expect.stringContaining("Dinner at Nobu"),
    });

    expect(mutationClient.submitted).toHaveLength(1);
    const [ops] = mutationClient.submitted;
    expect(ops).toHaveLength(1);
    const [op] = ops!;
    expect(op!.p).toEqual(["itinerary", "budget", "expenses", 2]);
    expect(op!.ld).toBeUndefined();
    expect(op!.li).toMatchObject({
      description: "Dinner at Nobu",
      amount: { amount: 45.5, currencyCode: "USD" },
      blockId: null,
      paidBy: "Alex",
      splitWith: ["Sam"],
    });
  });

  it("preserves optional expense note and defaults splitWith to an empty list", async () => {
    const { client, mutationClient } = createLiveClient(createBudgetTrip());

    await client.addExpense({
      tripId: "trip-key",
      title: "Coffee",
      amount: 4.5,
      currency: "USD",
      paidBy: "Alex",
      note: "Use the station kiosk.",
    });

    expect(mutationClient.submitted[0]?.[0]?.li).toMatchObject({
      description: "Coffee",
      paidBy: "Alex",
      splitWith: [],
      note: "Use the station kiosk.",
    });
  });

  it("routes wanderlog_add_expense through the live client", async () => {
    const { client, mutationClient } = createLiveClient(createBudgetTrip());
    const { handlers, definitions } = registerTools(client);

    await handlers.get("wanderlog_add_expense")?.({
      tripId: "trip-key",
      title: "Shinkansen pass",
      amount: 120,
      currency: "USD",
      paidBy: "Alex",
    });

    expect(mutationClient.submitted).toHaveLength(1);
    expect(definitions.get("wanderlog_add_expense")?.description).not.toBe(
      "Save an expense draft for a trip.",
    );
  });
});
