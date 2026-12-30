import { isRecord, normalizeSearchText } from "./snapshot.js";

export type DaySection = {
  index: number;
  section: Record<string, unknown>;
  date: string;
};

export function listDaySections(sections: unknown[]): DaySection[] {
  return sections.flatMap((section, index) =>
    isRecord(section) &&
    section.mode === "dayPlan" &&
    typeof section.date === "string" &&
    section.date.length > 0
      ? [{ index, section, date: section.date }]
      : [],
  );
}

/**
 * Matches a day reference against the trip's day sections, in priority order:
 * ISO date ("2026-04-02", or "2026 04 02" after normalization), "day N"
 * (N-th day section, 1-based), then the day heading.
 */
export function findDaySections(
  sections: unknown[],
  query: string,
): DaySection[] {
  const days = listDaySections(sections);
  const normalizedQuery = normalizeSearchText(query);

  const isoDate = /^(\d{4}) (\d{2}) (\d{2})$/.exec(normalizedQuery);
  if (isoDate) {
    const date = `${isoDate[1]}-${isoDate[2]}-${isoDate[3]}`;
    return days.filter((day) => day.date === date);
  }

  const ordinal = /^day (\d+)$/.exec(normalizedQuery);
  if (ordinal) {
    const day = days[Number.parseInt(ordinal[1]!, 10) - 1];
    return day ? [day] : [];
  }

  return days.filter((day) => {
    const heading =
      typeof day.section.heading === "string" ? day.section.heading : "";
    return normalizeSearchText(heading) === normalizedQuery;
  });
}
