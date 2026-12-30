export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function getItinerarySections(snapshot: unknown): unknown[] {
  if (!isRecord(snapshot) || !isRecord(snapshot.itinerary)) {
    return [];
  }
  return Array.isArray(snapshot.itinerary.sections)
    ? snapshot.itinerary.sections
    : [];
}

export function normalizeSearchText(value: string): string {
  return value
    .replace(/[\s\-–—]+/g, " ")
    .trim()
    .toLowerCase();
}
