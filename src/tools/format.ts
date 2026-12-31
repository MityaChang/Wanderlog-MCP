import type { CallToolResult } from "@modelcontextprotocol/server";

import type {
  CreatedTrip,
  DayRoute,
  GuideSearchResult,
  HotelSearchResult,
  JournalReport,
  PlaceDetails,
  PlaceSearchResult,
  TripDay,
  TripDetail,
  ExpenseReport,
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

export function formatPlaceDetailsResult(
  place: PlaceDetails,
): CallToolResult {
  const lines = [
    place.name,
    place.address && `Address: ${place.address}`,
    place.rating !== null &&
      `Rating: ${place.rating}${place.ratingCount !== null ? ` (${place.ratingCount} reviews)` : ""}`,
    place.website && `Website: ${place.website}`,
    place.phone && `Phone: ${place.phone}`,
    place.businessStatus &&
      place.businessStatus !== "OPERATIONAL" &&
      `Status: ${place.businessStatus}`,
    place.googleMapsUrl && `Google Maps: ${place.googleMapsUrl}`,
    ...(place.openingHours.length > 0
      ? ["Opening hours:", ...place.openingHours.map((line) => `- ${line}`)]
      : []),
  ].filter((line): line is string => typeof line === "string");

  return {
    content: [{ type: "text", text: lines.join("\n") }],
    structuredContent: { place },
  };
}

export function formatHotelSearchResult(
  input: { checkIn: string; checkOut: string },
  result: HotelSearchResult,
): CallToolResult {
  const header = `Hotels in ${result.destination} for ${input.checkIn} to ${input.checkOut}:`;
  const lines =
    result.hotels.length === 0
      ? [`No hotels in ${result.destination} matched these filters.`]
      : [
          header,
          ...result.hotels.flatMap((hotel, index) => {
            const details = [
              hotel.hotelClass !== null && `${hotel.hotelClass}★`,
              hotel.rating !== null &&
                `rated ${hotel.rating} (${[hotel.ratingSource, hotel.ratingCount !== null && `${hotel.ratingCount} reviews`].filter(Boolean).join(", ")})`,
            ].filter(Boolean);
            const price = [
              `${hotel.currency} ${hotel.nightlyPrice}/night`,
              hotel.totalPrice !== null &&
                `${hotel.currency} ${hotel.totalPrice} total`,
              hotel.freeCancellation && "free cancellation",
            ].filter(Boolean);
            return [
              `${index + 1}. ${hotel.name}${details.length > 0 ? ` - ${details.join(", ")}` : ""} - ${price.join(", ")}`,
              ...(hotel.bookingUrl ? [`   ${hotel.bookingUrl}`] : []),
            ];
          }),
        ];
  if (!result.complete) {
    lines.push(
      "Wanderlog was still collecting prices; search again for more results.",
    );
  }

  return {
    content: [{ type: "text", text: lines.join("\n") }],
    structuredContent: { ...result },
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
  report: ExpenseReport,
): CallToolResult {
  const { expenses, totalsByCategory, budget } = report;
  const budgetLine = budget
    ? `Budget: ${budget.currency} ${budget.amount}, spent ${budget.currency} ${budget.spent}, remaining ${budget.currency} ${budget.remaining} (expenses in other currencies are not counted).`
    : "No budget set. Use wanderlog_set_budget to add one.";

  if (expenses.length === 0) {
    return {
      content: [
        {
          type: "text",
          text: `No expenses found for trip ${tripId}.\n${budgetLine}`,
        },
      ],
      structuredContent: { ...report },
    };
  }

  const noun = expenses.length === 1 ? "expense" : "expenses";
  const lines = expenses.map((expense, index) => {
    const currency = expense.currency ?? "?";
    const amount = expense.amount ?? "?";
    const category = expense.category ? ` (${expense.category})` : "";
    const date = expense.date ? ` on ${expense.date}` : "";
    const place = expense.place ? ` at ${expense.place}` : "";
    const payer = expense.paidByYou ? ", paid by you" : "";
    return `${index + 1}. ${currency} ${amount} - ${expense.description}${category}${date}${place}${payer}`;
  });
  const totals = totalsByCategory
    .map((total) => `${total.category} ${total.currency} ${total.amount}`)
    .join("; ");

  return {
    content: [
      {
        type: "text",
        text: [
          `${expenses.length} ${noun} for trip ${tripId}:`,
          ...lines,
          `Totals: ${totals}`,
          budgetLine,
        ].join("\n"),
      },
    ],
    structuredContent: { ...report },
  };
}

export function formatJournalResult(
  tripId: string,
  report: JournalReport,
): CallToolResult {
  const summary = report.summary ? `\nSummary: ${report.summary}` : "";
  if (report.stops.length === 0) {
    return {
      content: [
        {
          type: "text",
          text: `Trip ${tripId} has no journal stops yet. Add one with wanderlog_add_journal_stop.${summary}`,
        },
      ],
      structuredContent: { ...report },
    };
  }

  const noun = report.stops.length === 1 ? "stop" : "stops";
  const lines = report.stops.map((stop) => {
    const place =
      stop.place && stop.place !== stop.title ? ` at ${stop.place}` : "";
    const text = stop.text ? `: ${stop.text}` : "";
    return `${stop.index}. ${stop.date} ${stop.time} ${stop.title}${place}${text}`;
  });
  return {
    content: [
      {
        type: "text",
        text: [
          `${report.stops.length} journal ${noun} for trip ${tripId}:`,
          ...lines,
        ].join("\n") + summary,
      },
    ],
    structuredContent: { ...report },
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

export function formatDayRouteResult(route: DayRoute): CallToolResult {
  const heading = [`Day ${route.day}`, route.title, route.date]
    .filter(Boolean)
    .join(" - ");
  const lines = [
    route.stops.length > 0
      ? `${heading}: ${route.stops.join(" → ")}`
      : `${heading}: no places yet.`,
    ...route.legs.flatMap((leg, index) => [
      `${index + 1}. ${leg.from} → ${leg.to}: ${
        leg.travel.length > 0
          ? leg.travel
              .map((t) => `${t.duration} ${t.mode} (${t.distance})`)
              .join("; ")
          : "no travel time from Wanderlog"
      }`,
      `   ${leg.directionsUrl}`,
    ]),
  ];

  return {
    content: [{ type: "text", text: lines.join("\n") }],
    structuredContent: { route },
  };
}

export const CHARACTER_LIMIT = 25_000;

export function formatTripDetailResult(
  trip: TripDetail,
  readTool = "wanderlog_get_trip",
): CallToolResult {
  const destination = trip.destination ?? "destination not set";
  const dates =
    trip.startDate && trip.endDate
      ? `${trip.startDate} to ${trip.endDate}`
      : "dates not set";
  const header = `${trip.title} (${destination}, ${dates})\n${trip.url}`;
  const general = trip.lists.map(
    (list) => `${list.title}\n${list.items.map(formatItem).join("\n")}`,
  );
  const daySections = trip.days.map(formatDaySection);
  const fullText = [header, ...daySections, ...general].join("\n\n");

  if (fullText.length <= CHARACTER_LIMIT) {
    return {
      content: [{ type: "text", text: fullText }],
      structuredContent: { trip },
    };
  }

  // Keep whole days until the budget is spent, reserving room for the hint.
  const footerReserve = 200;
  let used = [header, ...general].join("\n\n").length + footerReserve;
  let shown = 0;
  while (
    shown < daySections.length &&
    used + daySections[shown]!.length + 2 <= CHARACTER_LIMIT
  ) {
    used += daySections[shown]!.length + 2;
    shown += 1;
  }

  const shownDays = trip.days.slice(0, shown);
  const nextDay = trip.days[shown]!;
  const footer =
    shown === 0
      ? `This itinerary is too long to show at once. Call ${readTool} with day to read one day at a time.`
      : `Showing days ${trip.days[0]!.day}-${shownDays.at(-1)!.day} of ${trip.days.length}. Call ${readTool} with day to read day ${nextDay.day} onward.`;

  return {
    content: [
      {
        type: "text",
        text: [header, ...daySections.slice(0, shown), ...general, footer].join(
          "\n\n",
        ),
      },
    ],
    structuredContent: { trip: { ...trip, days: shownDays }, truncated: true },
  };
}

export function formatTripUrlResult(trip: TripDetail): CallToolResult {
  return {
    content: [{ type: "text", text: `${trip.title}: ${trip.url}` }],
    structuredContent: { tripId: trip.id, url: trip.url },
  };
}

export function formatTripForwardingEmailResult(
  trip: TripDetail,
): CallToolResult {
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
