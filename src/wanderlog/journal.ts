import { isRecord, normalizeSearchText } from "./snapshot.js";
import type { JournalReport, JournalStop } from "./types.js";

type RawStop = Record<string, unknown>;

export const JOURNAL_STOPS_PATH = ["itinerary", "journal", "stops"];

export function getJournalStops(tripPlan: unknown): RawStop[] {
  const journal =
    isRecord(tripPlan) &&
    isRecord(tripPlan.itinerary) &&
    isRecord(tripPlan.itinerary.journal)
      ? tripPlan.itinerary.journal
      : null;
  return Array.isArray(journal?.stops) ? journal.stops.filter(isRecord) : [];
}

export function mapJournal(tripPlan: unknown): JournalReport {
  const journal =
    isRecord(tripPlan) && isRecord(tripPlan.itinerary)
      ? tripPlan.itinerary.journal
      : null;
  const summary =
    isRecord(journal) && typeof journal.summary === "string"
      ? journal.summary
      : "";
  return { stops: getJournalStops(tripPlan).map(mapStop), summary };
}

function mapStop(stop: RawStop, index: number): JournalStop {
  const dateTime = typeof stop.dateTime === "string" ? stop.dateTime : "";
  const place = isRecord(stop.place) ? stop.place : null;
  return {
    index: index + 1,
    title: typeof stop.title === "string" ? stop.title : "(untitled)",
    date: dateTime.slice(0, 10) || null,
    time: dateTime.slice(11, 16) || null,
    place: typeof place?.name === "string" ? place.name : null,
    text: stopText(stop),
  };
}

function stopText(stop: RawStop): string {
  const ops = isRecord(stop.text) && Array.isArray(stop.text.ops)
    ? stop.text.ops
    : [];
  return ops
    .map((op) =>
      isRecord(op) && typeof op.insert === "string" ? op.insert : "",
    )
    .join("")
    .trim();
}

/** Prefers an exact title match, then titles containing the query. */
export function findJournalStop(
  stops: RawStop[],
  query: string,
  date: string | undefined,
): { index: number; stop: RawStop } {
  const wanted = normalizeSearchText(query);
  const candidates = stops
    .map((stop, index) => ({ index, stop, view: mapStop(stop, index) }))
    .filter((entry) => date === undefined || entry.view.date === date);
  const exact = candidates.filter(
    (entry) => normalizeSearchText(entry.view.title) === wanted,
  );
  const matches = exact.length > 0
    ? exact
    : candidates.filter((entry) =>
        normalizeSearchText(entry.view.title).includes(wanted),
      );

  if (matches.length === 0) {
    throw new Error(
      `No journal stop matching "${query}"${date ? ` on ${date}` : ""}. Use wanderlog_list_journal to see the stops.`,
    );
  }
  if (matches.length > 1) {
    const list = matches
      .map((entry) => `"${entry.view.title}" (${entry.view.date} ${entry.view.time})`)
      .join(", ");
    throw new Error(
      `Multiple journal stops match "${query}": ${list}. Pass stopDate or the full title.`,
    );
  }
  const [match] = matches as [(typeof matches)[number]];
  return { index: match.index, stop: match.stop };
}

export function formatUtcOffset(minutes: number): string {
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

export function buildDateTime(
  date: string,
  time: string,
  offset: string,
): string {
  return `${date}T${time}:00${offset}`;
}

export function getDateTimeOffset(dateTime: unknown): string | null {
  return typeof dateTime === "string"
    ? (/([+-]\d{2}:\d{2})$/.exec(dateTime)?.[1] ?? null)
    : null;
}

/** Index that keeps stops in chronological order (after equal times). */
export function chronologicalIndex(stops: RawStop[], dateTime: string): number {
  const index = stops.findIndex(
    (stop) => typeof stop.dateTime === "string" && stop.dateTime > dateTime,
  );
  return index === -1 ? stops.length : index;
}

export function createJournalStop(input: {
  id: number;
  title: string;
  dateTime: string;
  place: Record<string, unknown>;
  text: string;
}): RawStop {
  return {
    type: "confirmed",
    id: input.id,
    dateTime: input.dateTime,
    title: input.title,
    place: summarizePlace(input.place),
    text: { ops: [{ insert: input.text }] },
    media: [],
    sourceStopId: null,
  };
}

// The web app stores only these place fields on a journal stop.
function summarizePlace(place: Record<string, unknown>): RawStop {
  const location =
    isRecord(place.geometry) && isRecord(place.geometry.location)
      ? place.geometry.location
      : null;
  return {
    name: place.name,
    place_id: place.place_id,
    geometry: { location: { lat: location?.lat, lng: location?.lng } },
  };
}
