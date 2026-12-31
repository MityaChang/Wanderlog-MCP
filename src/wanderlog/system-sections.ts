import type { Json0Op } from "../ot/apply.js";
import { isRecord } from "./snapshot.js";
import type { TripItem } from "./types.js";

// The web app's reservation sections, in the order it keeps them after the
// Notes section. Headings are what the app uses for English-language users.
const SYSTEM_SECTIONS = {
  flights: { heading: "Flights", icon: "plane", color: "#3498db" },
  hotels: { heading: "Hotels and lodging", icon: "bed", color: "#7045af" },
  rentalCars: { heading: "Rental cars", icon: "car", color: "#38a4a6" },
  transit: { heading: "Transit", icon: "subway", color: "#17b978" },
} as const;

export type SystemSectionType = keyof typeof SYSTEM_SECTIONS;

const ORDER = Object.keys(SYSTEM_SECTIONS) as SystemSectionType[];

export const SYSTEM_SECTION_TYPES: ReadonlySet<string> = new Set(ORDER);

/**
 * Appends a block to the trip's reservation section of this type, creating
 * the section where the web app would put it when the trip has none yet.
 */
export function appendToSystemSection(
  sections: unknown[],
  type: SystemSectionType,
  block: Record<string, unknown>,
  sectionId: number,
): { op: Json0Op; heading: string } {
  const index = sections.findIndex(
    (section) => isRecord(section) && section.type === type,
  );
  const existing = sections[index];
  if (isRecord(existing)) {
    const blocks = Array.isArray(existing.blocks) ? existing.blocks : [];
    return {
      op: {
        p: ["itinerary", "sections", index, "blocks", blocks.length],
        li: block,
      },
      heading:
        typeof existing.heading === "string" && existing.heading
          ? existing.heading
          : SYSTEM_SECTIONS[type].heading,
    };
  }

  const { heading, icon, color } = SYSTEM_SECTIONS[type];
  return {
    op: {
      p: ["itinerary", "sections", insertIndex(sections, type)],
      li: {
        heading,
        text: { ops: [{ insert: "\n" }] },
        blocks: [block],
        placeMarkerColor: color,
        placeMarkerIcon: icon,
        id: sectionId,
        type,
        mode: "placeList",
      },
    },
    heading,
  };
}

function insertIndex(sections: unknown[], type: SystemSectionType): number {
  const rank = ORDER.indexOf(type);
  let after = -1;
  sections.forEach((section, index) => {
    if (!isRecord(section)) {
      return;
    }
    const other = ORDER.indexOf(section.type as SystemSectionType);
    if (section.type === "textOnly" || (other !== -1 && other < rank)) {
      after = index;
    }
  });
  return after + 1;
}

const TRANSIT_LABELS: Record<string, string> = {
  train: "Train",
  bus: "Bus",
  ferry: "Ferry",
};

/** Read model for flight, transit and rental car blocks; null otherwise. */
export function mapReservationBlock(
  block: Record<string, unknown>,
  text: string | null,
): TripItem | null {
  const item = (
    title: string,
    summary: Array<string | null>,
    startTime: string | null,
    endTime: string | null,
  ): TripItem => ({
    type: String(block.type),
    title,
    note: [...summary, text].filter(Boolean).join(" ") || null,
    startTime,
    endTime,
  });
  const depart = isRecord(block.depart) ? block.depart : {};
  const arrive = isRecord(block.arrive) ? block.arrive : {};
  const schedule = `Departs ${when(depart)}, arrives ${when(arrive)}.`;

  if (block.type === "flight") {
    const info = isRecord(block.flightInfo) ? block.flightInfo : {};
    const airline = isRecord(info.airline) ? info.airline : {};
    const code = `${String(airline.iata ?? "")} ${String(info.number ?? "")}`;
    const name =
      typeof airline.name === "string" && airline.name !== airline.iata
        ? `${airline.name}.`
        : null;
    return item(
      `${code.trim()} ${airportCode(depart)} → ${airportCode(arrive)}`,
      [name, schedule],
      timeOf(depart),
      timeOf(arrive),
    );
  }
  if (typeof block.type === "string" && block.type in TRANSIT_LABELS) {
    const carrier =
      typeof block.carrier === "string" ? `${block.carrier}.` : null;
    return item(
      `${TRANSIT_LABELS[block.type]} ${placeName(depart)} → ${placeName(arrive)}`,
      [carrier, schedule],
      timeOf(depart),
      timeOf(arrive),
    );
  }
  if (block.type === "rentalCar") {
    const pickUp = isRecord(block.pickUp) ? block.pickUp : {};
    const dropOff = isRecord(block.dropOff) ? block.dropOff : {};
    return item(
      `Rental car at ${placeName(pickUp)}`,
      [
        `Pick up ${when(pickUp)} at ${placeName(pickUp)}, drop off ${when(dropOff)} at ${placeName(dropOff)}.`,
      ],
      timeOf(pickUp),
      timeOf(dropOff),
    );
  }
  return null;
}

function timeOf(stop: Record<string, unknown>): string | null {
  return typeof stop.time === "string" ? stop.time : null;
}

function when(stop: Record<string, unknown>): string {
  return [stop.date, timeOf(stop)].filter(Boolean).join(" ") || "(no date)";
}

function placeName(stop: Record<string, unknown>): string {
  return isRecord(stop.place) && typeof stop.place.name === "string"
    ? stop.place.name
    : "(unknown place)";
}

function airportCode(stop: Record<string, unknown>): string {
  return isRecord(stop.airport) && typeof stop.airport.iata === "string"
    ? stop.airport.iata
    : "?";
}
