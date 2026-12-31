import { describe, expect, it } from "vitest";

import { createLiveClient, TEST_USER_ID } from "../helpers/live-trip.js";
import { registerTools } from "../helpers/tools.js";

function createTrip(budgetAmount = 100): unknown {
  return {
    title: "Japan Golden Route",
    itinerary: {
      sections: [
        {
          mode: "dayPlan",
          date: "2026-04-01",
          blocks: [
            { id: 555, type: "place", place: { name: "Ichiran Ramen" } },
            { id: 556, type: "place", place: { name: "Tokyo Station" } },
          ],
        },
      ],
      budget: {
        amount: { amount: budgetAmount, currencyCode: "USD" },
        expenses: [
          {
            id: 1,
            amount: { amount: 12.5, currencyCode: "USD" },
            category: "food",
            description: "Lunch",
            date: "2026-04-01",
            blockId: 555,
            paidByUserId: TEST_USER_ID,
            paidByUser: { type: "registered", id: TEST_USER_ID },
            splitWith: { type: "individuals", users: [] },
          },
          {
            id: 2,
            amount: { amount: 30, currencyCode: "USD" },
            category: "food",
            description: "Dinner",
            date: "2026-04-01",
            blockId: null,
            paidByUserId: 99,
            paidByUser: { type: "registered", id: 99 },
            splitWith: { type: "individuals", users: [] },
          },
          {
            id: 3,
            amount: { amount: 2000, currencyCode: "JPY" },
            category: "publicTransit",
            description: "Metro",
            date: "2026-04-01",
            blockId: null,
          },
        ],
        payments: [],
        simplifyDebt: false,
      },
    },
  };
}

function inserted(submitted: unknown[][]): unknown {
  return (submitted[0]![0] as { li: unknown }).li;
}

describe("expenses and budget", () => {
  it("adds an expense in Wanderlog's shape, paid by the signed-in user", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());
    const today = new Date().toISOString().slice(0, 10);

    await client.addExpense({
      tripId: "trip-key",
      title: "Coffee",
      amount: 4.5,
      currency: "usd",
    });

    expect(mutationClient.submitted[0]![0]!.p).toEqual([
      "itinerary",
      "budget",
      "expenses",
      3,
    ]);
    expect(inserted(mutationClient.submitted)).toEqual({
      id: expect.any(Number),
      description: "Coffee",
      amount: { amount: 4.5, currencyCode: "USD" },
      category: "other",
      date: today,
      blockId: null,
      paidByUserId: TEST_USER_ID,
      paidByUser: { type: "registered", id: TEST_USER_ID },
      splitWith: { type: "individuals", users: [] },
    });
  });

  it("links an expense to a place and keeps its category and date", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await client.addExpense({
      tripId: "trip-key",
      title: "Ramen",
      amount: 15,
      currency: "USD",
      category: "food",
      date: "2026-04-01",
      place: "Ichiran Ramen",
    });

    expect(inserted(mutationClient.submitted)).toMatchObject({
      category: "food",
      date: "2026-04-01",
      blockId: 555,
    });
  });

  it("refuses to link an expense to a place that is not in the trip", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await expect(
      client.addExpense({
        tripId: "trip-key",
        title: "Sushi",
        amount: 50,
        currency: "USD",
        place: "Sukiyabashi Jiro",
      }),
    ).rejects.toThrow('No place matching "Sukiyabashi Jiro" found.');
    expect(mutationClient.submitted).toEqual([]);
  });

  it("re-links an expense to another place", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await client.editExpense({
      tripId: "trip-key",
      description: "Lunch",
      newPlace: "Tokyo Station",
    });

    expect(mutationClient.submitted[0]).toEqual([
      {
        p: ["itinerary", "budget", "expenses", 0, "blockId"],
        od: 555,
        oi: 556,
      },
    ]);
  });

  it("reports payer, linked place, category totals and budget", async () => {
    const { client } = createLiveClient(createTrip());

    const report = await client.listExpenses({ tripId: "trip-key" });

    expect(report.expenses[0]).toMatchObject({
      description: "Lunch",
      place: "Ichiran Ramen",
      paidByYou: true,
    });
    expect(report.expenses[1]).toMatchObject({
      place: null,
      paidByYou: false,
    });
    expect(report.totalsByCategory).toEqual([
      { category: "food", currency: "USD", amount: 42.5 },
      { category: "publicTransit", currency: "JPY", amount: 2000 },
    ]);
    expect(report.budget).toEqual({
      amount: 100,
      currency: "USD",
      spent: 42.5,
      remaining: 57.5,
    });
  });

  it("reports no budget when none is set", async () => {
    const { client } = createLiveClient(createTrip(0));

    const report = await client.listExpenses({ tripId: "trip-key" });

    expect(report.budget).toBeNull();
  });

  it("sets the trip budget", async () => {
    const { client, mutationClient } = createLiveClient(createTrip());

    await client.setBudget({ tripId: "trip-key", amount: 2500, currency: "eur" });

    expect(mutationClient.submitted[0]).toEqual([
      {
        p: ["itinerary", "budget", "amount"],
        od: { amount: 100, currencyCode: "USD" },
        oi: { amount: 2500, currencyCode: "EUR" },
      },
    ]);
  });

  it("shows totals and budget in the list_expenses text", async () => {
    const { client } = createLiveClient(createTrip());
    const { handlers } = registerTools(client);

    const result = (await handlers.get("wanderlog_list_expenses")?.({
      tripId: "trip-key",
    })) as { content: Array<{ text: string }> };

    expect(result.content[0]!.text).toContain(
      "Totals: food USD 42.5; publicTransit JPY 2000",
    );
    expect(result.content[0]!.text).toContain(
      "Budget: USD 100, spent USD 42.5, remaining USD 57.5 (expenses in other currencies are not counted).",
    );
  });
});
