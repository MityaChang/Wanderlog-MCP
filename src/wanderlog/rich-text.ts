import { isRecord } from "./snapshot.js";

// The Markdown subset Wanderlog notes can show: bold, italic, links, and
// bullet or numbered lists (Quill line attributes).

type Attributes = Record<string, unknown>;
type Op = { insert: string; attributes?: Attributes };

const INLINE =
  /\*\*(.+?)\*\*|\*(?!\s)(.+?)(?<!\s)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

export function markdownToDelta(markdown: string): { ops: Op[] } {
  const ops: Op[] = [];
  const push = (insert: string, attributes?: Attributes) => {
    const last = ops.at(-1);
    const same =
      JSON.stringify(last?.attributes) === JSON.stringify(attributes);
    if (last && same) {
      last.insert += insert;
    } else {
      ops.push(attributes ? { insert, attributes } : { insert });
    }
  };

  const text = markdown.endsWith("\n") ? markdown.slice(0, -1) : markdown;
  for (const line of text.split("\n")) {
    const bullet = /^\s*[-*] (.*)$/.exec(line);
    const ordered = bullet ? null : /^\s*\d+[.)] (.*)$/.exec(line);
    const content = bullet?.[1] ?? ordered?.[1] ?? line;

    let last = 0;
    for (const match of content.matchAll(INLINE)) {
      push(content.slice(last, match.index));
      if (match[1] !== undefined) {
        push(match[1], { bold: true });
      } else if (match[2] !== undefined) {
        push(match[2], { italic: true });
      } else {
        push(match[3]!, { link: match[4] });
      }
      last = match.index + match[0].length;
    }
    push(content.slice(last));
    push(
      "\n",
      bullet ? { list: "bullet" } : ordered ? { list: "ordered" } : undefined,
    );
  }
  return { ops: ops.filter((op) => op.insert.length > 0) };
}

export function deltaToMarkdown(delta: unknown): string {
  const ops = isRecord(delta) && Array.isArray(delta.ops) ? delta.ops : [];
  const lines: Array<{ text: string; list: unknown }> = [];
  let current = "";
  let endsWithNewline = false;

  for (const op of ops) {
    if (!isRecord(op) || typeof op.insert !== "string") {
      continue;
    }
    const attributes = isRecord(op.attributes) ? op.attributes : {};
    const parts = op.insert.split("\n");
    parts.forEach((part, index) => {
      current += part ? formatInline(part, attributes) : "";
      if (index < parts.length - 1) {
        lines.push({ text: current, list: attributes.list });
        current = "";
      }
    });
    endsWithNewline = op.insert.endsWith("\n");
  }
  if (current) {
    lines.push({ text: current, list: undefined });
  }

  let number = 0;
  const rendered = lines.map(({ text, list }) => {
    number = list === "ordered" ? number + 1 : 0;
    if (list === "bullet") {
      return `- ${text}`;
    }
    return list === "ordered" ? `${number}. ${text}` : text;
  });
  return rendered.join("\n") + (endsWithNewline && !current ? "\n" : "");
}

function formatInline(text: string, attributes: Attributes): string {
  // Markers must hug the text: "**as you** " not "**as you **".
  const [, lead = "", core = "", trail = ""] = /^(\s*)(.*?)(\s*)$/s.exec(
    text,
  )!;
  if (!core) {
    return text;
  }
  let out = core;
  if (attributes.bold === true) {
    out = `**${out}**`;
  }
  if (attributes.italic === true) {
    out = `*${out}*`;
  }
  if (typeof attributes.link === "string") {
    out = `[${out}](${attributes.link})`;
  }
  return `${lead}${out}${trail}`;
}
