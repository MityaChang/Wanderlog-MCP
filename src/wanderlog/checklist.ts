import type { Json0Op } from "../ot/apply.js";
import { isRecord, normalizeSearchText } from "./snapshot.js";
import type { UpdateChecklistInput } from "./types.js";

type Block = Record<string, unknown>;

export type ChecklistMatch = {
  sectionIndex: number;
  blockIndex: number;
  block: Block;
};

/** Finds a checklist by title; with no title, the trip's only checklist. */
export function findChecklist(
  sections: unknown[],
  ref: string | undefined,
  where: (section: unknown) => string,
): ChecklistMatch {
  const all: ChecklistMatch[] = [];
  sections.forEach((section, sectionIndex) => {
    const blocks = isRecord(section) && Array.isArray(section.blocks)
      ? section.blocks
      : [];
    blocks.forEach((block, blockIndex) => {
      if (isRecord(block) && block.type === "checklist") {
        all.push({ sectionIndex, blockIndex, block });
      }
    });
  });

  const matches = ref === undefined ? all : matchByText(all, ref, titleOf);
  if (matches.length === 1) {
    return matches[0]!;
  }
  if (all.length === 0) {
    throw new Error(
      "This trip has no checklists. Add one with wanderlog_add_checklist.",
    );
  }
  const list = (matches.length > 0 ? matches : all)
    .map(
      (match) =>
        `"${titleOf(match)}" on ${where(sections[match.sectionIndex])}`,
    )
    .join(", ");
  throw new Error(
    matches.length === 0
      ? `No checklist titled "${ref}". The trip's checklists: ${list}.`
      : `Several checklists match: ${list}. Pass checklist with one of these titles.`,
  );
}

export function planChecklistUpdate(
  path: Array<string | number>,
  block: Block,
  input: UpdateChecklistInput,
  newItemId: () => number,
): { ops: Json0Op[]; summary: string; title: string } {
  const items = (Array.isArray(block.items) ? block.items : []).filter(
    isRecord,
  );
  const entries = items.map((item, index) => ({ item, index }));
  const findItem = (ref: string) => {
    const found = matchByText(entries, ref, (entry) => itemText(entry.item));
    if (found.length === 1) {
      return found[0]!;
    }
    const names = (found.length > 0 ? found : entries)
      .map((entry) => `"${itemText(entry.item)}"`)
      .join(", ");
    const sameText = new Set(found.map((entry) => itemText(entry.item)));
    throw new Error(
      found.length === 0
        ? `No item matching "${ref}" in checklist "${titleOf({ block })}". Items: ${names}.`
        : sameText.size === 1
          ? `"${ref}" appears ${found.length} times in checklist "${titleOf({ block })}". Rename or remove the duplicates in the Wanderlog app first.`
          : `"${ref}" matches ${names}. Use the item's full text.`,
    );
  };

  const ops: Json0Op[] = [];
  const setChecked = (refs: string[] | undefined, checked: boolean) => {
    for (const ref of refs ?? []) {
      const { item, index } = findItem(ref);
      ops.push({
        p: [...path, "items", index, "checked"],
        od: item.checked === true,
        oi: checked,
      });
    }
  };
  setChecked(input.check, true);
  setChecked(input.uncheck, false);

  const removed = [...new Set((input.remove ?? []).map(findItem))].sort(
    (a, b) => b.index - a.index,
  );
  for (const { item, index } of removed) {
    ops.push({ p: [...path, "items", index], ld: item });
  }

  const remaining = items.length - removed.length;
  (input.add ?? []).forEach((text, offset) => {
    ops.push({
      p: [...path, "items", remaining + offset],
      li: {
        id: newItemId(),
        checked: false,
        text: { ops: [{ insert: `${text}\n` }] },
      },
    });
  });

  if (input.title !== undefined) {
    const op: Json0Op = { p: [...path, "title"], oi: input.title };
    if ("title" in block) {
      op.od = block.title;
    }
    ops.push(op);
  }

  const counts: Array<[string, number]> = [
    ["checked", input.check?.length ?? 0],
    ["unchecked", input.uncheck?.length ?? 0],
    ["removed", removed.length],
    ["added", input.add?.length ?? 0],
  ];
  return {
    ops,
    title: input.title ?? titleOf({ block }),
    summary: counts
      .filter(([, count]) => count > 0)
      .map(([verb, count]) => `${verb} ${count}`)
      .join(", "),
  };
}

function matchByText<T>(
  candidates: T[],
  ref: string,
  textOf: (candidate: T) => string,
): T[] {
  const wanted = normalizeSearchText(ref);
  const exact = candidates.filter(
    (candidate) => normalizeSearchText(textOf(candidate)) === wanted,
  );
  return exact.length > 0
    ? exact
    : candidates.filter((candidate) =>
        normalizeSearchText(textOf(candidate)).includes(wanted),
      );
}

function titleOf(match: { block: Block }): string {
  return typeof match.block.title === "string" && match.block.title
    ? match.block.title
    : "Checklist";
}

function itemText(item: Block): string {
  const ops = isRecord(item.text) && Array.isArray(item.text.ops)
    ? item.text.ops
    : [];
  return ops
    .map((op) =>
      isRecord(op) && typeof op.insert === "string" ? op.insert : "",
    )
    .join("")
    .trim();
}
