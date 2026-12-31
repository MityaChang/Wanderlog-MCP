import { describe, expect, it } from "vitest";

import { mapTripDetail } from "../../src/wanderlog/client.js";
import {
  deltaToMarkdown,
  markdownToDelta,
} from "../../src/wanderlog/rich-text.js";
import { createLiveClient } from "../helpers/live-trip.js";

// The delta the web app rendered as <strong>, <em>, <a>, <ul> and <ol>.
const APP_DELTA = {
  ops: [
    { insert: "Meet at " },
    { insert: "Senso-ji", attributes: { bold: true } },
    { insert: ", " },
    { insert: "early", attributes: { italic: true } },
    { insert: " (" },
    { insert: "map", attributes: { link: "https://example.com/map" } },
    { insert: ")\nPassport" },
    { insert: "\n", attributes: { list: "bullet" } },
    { insert: "Cash" },
    { insert: "\n", attributes: { list: "bullet" } },
    { insert: "Buy tickets" },
    { insert: "\n", attributes: { list: "ordered" } },
    { insert: "Board" },
    { insert: "\n", attributes: { list: "ordered" } },
  ],
};

const MARKDOWN = [
  "Meet at **Senso-ji**, *early* ([map](https://example.com/map))",
  "- Passport",
  "- Cash",
  "1. Buy tickets",
  "2. Board",
].join("\n");

describe("rich text", () => {
  it("renders Wanderlog's note formatting as Markdown", () => {
    expect(deltaToMarkdown(APP_DELTA)).toBe(`${MARKDOWN}\n`);
  });

  it("keeps spaces outside markers and drops formats Markdown lacks", () => {
    const delta = {
      ops: [
        { insert: "Add " },
        { insert: "as you ", attributes: { bold: true } },
        { insert: "go", attributes: { underline: true } },
        { insert: "\n" },
      ],
    };
    expect(deltaToMarkdown(delta)).toBe("Add **as you** go\n");
  });

  it("turns Markdown into the same Wanderlog formatting", () => {
    expect(markdownToDelta(MARKDOWN)).toEqual({
      ops: [
        { insert: "Meet at " },
        { insert: "Senso-ji", attributes: { bold: true } },
        { insert: ", " },
        { insert: "early", attributes: { italic: true } },
        { insert: " (" },
        { insert: "map", attributes: { link: "https://example.com/map" } },
        { insert: ")\nPassport" },
        { insert: "\n", attributes: { list: "bullet" } },
        { insert: "Cash" },
        { insert: "\n", attributes: { list: "bullet" } },
        { insert: "Buy tickets" },
        { insert: "\n", attributes: { list: "ordered" } },
        { insert: "Board" },
        { insert: "\n", attributes: { list: "ordered" } },
      ],
    });
  });

  it("leaves text without Markdown as one plain insert", () => {
    expect(markdownToDelta("Train 5 * 3 cars, 10:00")).toEqual({
      ops: [{ insert: "Train 5 * 3 cars, 10:00\n" }],
    });
  });

  it("writes formatted notes and reads them back as Markdown", async () => {
    const { client, mutationClient } = createLiveClient({
      title: "Japan Golden Route",
      itinerary: {
        sections: [{ mode: "dayPlan", date: "2026-04-01", blocks: [] }],
      },
    });

    await client.addNote({ tripId: "trip-key", text: "Book **teamLab**" });

    expect(mutationClient.submitted[0]?.[0]).toMatchObject({
      li: {
        type: "note",
        text: {
          ops: [
            { insert: "Book " },
            { insert: "teamLab", attributes: { bold: true } },
            { insert: "\n" },
          ],
        },
      },
    });

    const trip = mapTripDetail({
      tripPlan: {
        key: "trip-key",
        title: "Japan Golden Route",
        itinerary: {
          sections: [
            {
              mode: "dayPlan",
              date: "2026-04-01",
              blocks: [{ type: "note", text: APP_DELTA }],
            },
          ],
        },
      },
    });
    expect(trip?.days[0]?.items[0]?.title).toBe(MARKDOWN);
  });
});
