import type { Json0Op } from "../ot/apply.js";
import { isRecord } from "./snapshot.js";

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
