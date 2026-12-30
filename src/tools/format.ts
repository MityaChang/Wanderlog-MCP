import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import type {
  CreatedTrip,
  GuideSearchResult,
  PlaceSearchResult,
  TripDay,
  TripDetail,
  TripExpense,
  TripItem,
  TripSummary,
} from "../wanderlog/types.js";

export function formatCreatedTripResult(trip: CreatedTrip): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text:
          `Created ${trip.title} for ${trip.destination} (${trip.startDate} to ${trip.endDate}).\n` +
          `Trip key: ${trip.id}\n` +
          `URL: ${trip.url}\n\n` +
          "Next: search for real places with wanderlog_search_places, then add places, practical notes, lodging, and a checklist.",
      },
    ],
    structuredContent: { trip },
  };
}

export function formatPlaceSearchResult(
  query: string,
  places: PlaceSearchResult[],
): CallToolResult {
  if (places.length === 0) {
    return {
      content: [
        {
          type: "text",
          text: `No Wanderlog places found for "${query}".`,
        },
      ],
      structuredContent: { places },
    };
  }

  const placeLines = places.map((place, index) => {
    const description = place.description ? ` - ${place.description}` : "";

    return `${index + 1}. ${place.title}${description} [place_id: ${place.id}]`;
  });

  return {
    content: [
      {
        type: "text",
        text: `Found ${places.length} places for "${query}":\n${placeLines.join("\n")}`,
      },
    ],
    structuredContent: { places },
  };
}

export function formatGuideSearchResult(
  query: string,
  guides: GuideSearchResult,
): CallToolResult {
  const destination = formatGuideDestination(guides.geo);

  if (guides.guides.length === 0) {
    return {
      content: [
        {
          type: "text",
          text: `No public Wanderlog guides found for "${query}" (${destination}).`,
        },
      ],
      structuredContent: { guides },
    };
  }

  const guideLines = guides.guides.map((guide, index) => {
    const metrics = [
      guide.placeCount === null ? null : `${guide.placeCount} places`,
      guide.viewCount === null ? null : `${guide.viewCount} views`,
    ].filter((metric): metric is string => metric !== null);
    const metricsText = metrics.length > 0 ? ` - ${metrics.join(", ")}` : "";
    const blurb = guide.blurb ? `\n${guide.blurb}` : "";

    return `${index + 1}. ${guide.title} by ${guide.author}${metricsText} [guide_key: ${guide.id}]${blurb}`;
  });

  const noun = guides.guides.length === 1 ? "guide" : "guides";

  return {
    content: [
      {
        type: "text",
        text: `Found ${guides.guides.length} Wanderlog ${noun} for "${query}" (${destination}):\n${guideLines.join("\n")}`,
      },
    ],
    structuredContent: { guides },
  };
}

function formatGuideDestination(geo: GuideSearchResult["geo"]): string {
  return geo.country ? `${geo.name}, ${geo.country}` : geo.name;
}

export function formatTripMutationResult(result: {
  message: string;
  tripId: string;
}): CallToolResult {
  return {
    content: [{ type: "text", text: result.message }],
    structuredContent: { result },
  };
}

export function formatExpenseListResult(
  tripId: string,
  expenses: TripExpense[],
): CallToolResult {
  if (expenses.length === 0) {
    return {
      content: [
        { type: "text", text: `No expenses found for trip ${tripId}.` },
      ],
      structuredContent: { expenses },
    };
  }

  const noun = expenses.length === 1 ? "expense" : "expenses";
  const lines = expenses.map((expense, index) => {
    const currency = expense.currency ?? "?";
    const amount = expense.amount ?? "?";
    const category = expense.category ? ` (${expense.category})` : "";
    const date = expense.date ? ` on ${expense.date}` : "";
    return `${index + 1}. ${currency} ${amount} - ${expense.description}${category}${date}`;
  });

  return {
    content: [
      {
        type: "text",
        text: `${expenses.length} ${noun} for trip ${tripId}:\n${lines.join("\n")}`,
      },
    ],
    structuredContent: { expenses },
  };
}

export function formatTripListResult(trips: TripSummary[]): CallToolResult {
  if (trips.length === 0) {
    return {
      content: [
        {
          type: "text",
          text: "No Wanderlog trips found.",
        },
      ],
      structuredContent: { trips },
    };
  }

  const tripLines = trips.map((trip) => {
    const destination = trip.destination ?? "destination not set";
    const dates =
      trip.startDate && trip.endDate
        ? `${trip.startDate} to ${trip.endDate}`
        : "dates not set";

    return `- ${trip.title} (${destination}, ${dates}): ${trip.url}`;
  });

  return {
    content: [
      {
        type: "text",
        text: `Found ${trips.length} Wanderlog trips:\n${tripLines.join("\n")}`,
      },
    ],
    structuredContent: { trips },
  };
}

export function formatTripDetailResult(
  trip: TripDetail | null,
): CallToolResult {
  if (!trip) {
    return {
      content: [{ type: "text", text: "Wanderlog trip not found." }],
      structuredContent: { trip },
    };
  }

  const destination = trip.destination ?? "destination not set";
  const dates =
    trip.startDate && trip.endDate
      ? `${trip.startDate} to ${trip.endDate}`
      : "dates not set";
  const sections = [
    `${trip.title} (${destination}, ${dates})\n${trip.url}`,
    ...trip.days.map(formatDaySection),
  ];

  if (trip.generalItems.length > 0) {
    sections.push(
      `General list\n${trip.generalItems.map(formatItem).join("\n")}`,
    );
  }

  return {
    content: [{ type: "text", text: sections.join("\n\n") }],
    structuredContent: { trip },
  };
}

export function formatTripUrlResult(trip: TripDetail | null): CallToolResult {
  if (!trip) {
    return {
      content: [{ type: "text", text: "Wanderlog trip not found." }],
      structuredContent: { tripId: null, url: null },
    };
  }

  return {
    content: [{ type: "text", text: `${trip.title}: ${trip.url}` }],
    structuredContent: { tripId: trip.id, url: trip.url },
  };
}

export function formatTripForwardingEmailResult(
  trip: TripDetail | null,
): CallToolResult {
  if (!trip) {
    return {
      content: [{ type: "text", text: "Wanderlog trip not found." }],
      structuredContent: { tripId: null, forwardingEmail: null },
    };
  }

  if (!trip.forwardingEmail) {
    return {
      content: [{ type: "text", text: `${trip.title} has no import email.` }],
      structuredContent: { tripId: trip.id, forwardingEmail: null },
    };
  }

  return {
    content: [
      {
        type: "text",
        text: `${trip.title} import email: ${trip.forwardingEmail}`,
      },
    ],
    structuredContent: {
      tripId: trip.id,
      forwardingEmail: trip.forwardingEmail,
    },
  };
}

function formatDaySection(day: TripDay): string {
  const heading = [`Day ${day.day}`, day.title, day.date]
    .filter(Boolean)
    .join(" - ");

  if (day.items.length === 0) {
    return heading;
  }

  return `${heading}\n${day.items.map(formatItem).join("\n")}`;
}

function formatItem(item: TripItem): string {
  const timeRange =
    item.startTime && item.endTime
      ? ` (${item.startTime}-${item.endTime})`
      : "";
  const note = item.note ? `: ${item.note}` : "";

  return `- [${item.type}] ${item.title}${timeRange}${note}`;
}
