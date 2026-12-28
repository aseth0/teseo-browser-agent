// An item's text split for the session tools: into units (a JSON array's elements, a JSON object's keys,
// paragraphs when there are three or more, else lines with the indented ones joined to the line they hang
// from), packed into parts of about CHUNK_CHARS without splitting a unit (one longer is cut in blocks). A
// first line ending in ":" is repeated at the top of every part after the first.
import { ellipsis } from '../core/util';

export const CHUNK_CHARS = 1000;

export type UnitKind = 'elements' | 'keys' | 'paragraphs' | 'lines';
export interface Unit {
  text: string;
  line: number; // its first line, from 1
  lines: number; // how many lines it spans
}
export interface Chunk {
  body: string; // its units as they are
  text: string; // with the heading line repeated, when there is one
  from: number; // its first line
  to: number; // its last line
}

const lineCount = (s: string) => s.split('\n').length;

function jsonUnits(text: string): { unit: UnitKind; units: Unit[] } | undefined {
  const t = text.trim();
  if (!(t.startsWith('[') || t.startsWith('{'))) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(t);
  } catch {
    return undefined;
  }
  const pretty = t.includes('\n');
  const entries: [string | undefined, unknown][] = Array.isArray(value) ? value.map((v) => [undefined, v]) : value && typeof value === 'object' ? Object.entries(value) : [];
  if (entries.length < 2) return undefined;
  let line = pretty ? 2 : 1; // after the opening bracket's line
  const units = entries.map(([k, v]) => {
    const s = (k === undefined ? '' : `${JSON.stringify(k)}: `) + JSON.stringify(v, null, pretty ? 2 : undefined);
    const lines = pretty ? lineCount(s) : 1;
    const unit = { text: s, line, lines };
    if (pretty) line += lines;
    return unit;
  });
  return { unit: Array.isArray(value) ? 'elements' : 'keys', units };
}

export function unitsOf(text: string): { unit: UnitKind; units: Unit[] } {
  const json = jsonUnits(text);
  if (json) return json;
  const lines = text.split('\n');
  // Paragraphs: blank-line separated, when there are three or more.
  const paragraphs: Unit[] = [];
  let start = -1;
  lines.forEach((l, i) => {
    const blank = !l.trim();
    if (!blank && start < 0) start = i;
    if ((blank || i === lines.length - 1) && start >= 0) {
      const end = blank ? i : i + 1;
      paragraphs.push({ text: lines.slice(start, end).join('\n'), line: start + 1, lines: end - start });
      start = -1;
    }
  });
  if (paragraphs.length >= 3) return { unit: 'paragraphs', units: paragraphs };
  const units: Unit[] = [];
  lines.forEach((l, i) => {
    const last = units.at(-1);
    if (last && /^\s/.test(l) && l.trim()) {
      last.text += `\n${l}`;
      last.lines++;
    } else if (l.trim()) units.push({ text: l, line: i + 1, lines: 1 });
  });
  return { unit: 'lines', units };
}

// The parts, in order.
export function chunksOf(text: string, size = CHUNK_CHARS): Chunk[] {
  const { units } = unitsOf(text);
  const first = text.split('\n', 1)[0]!.trim();
  const heading = first.endsWith(':') && units[0]?.line === 1 ? first : undefined;
  const chunks: Chunk[] = [];
  let open: { parts: string[]; from: number; to: number; length: number } | undefined;
  const close = () => {
    if (!open) return;
    const body = open.parts.join('\n');
    chunks.push({ body, text: heading && chunks.length ? `${heading}\n${body}` : body, from: open.from, to: open.to });
    open = undefined;
  };
  for (const u of units) {
    const pieces = u.text.length > size ? Array.from({ length: Math.ceil(u.text.length / size) }, (_, i) => u.text.slice(i * size, (i + 1) * size)) : [u.text];
    for (const piece of pieces) {
      if (open && open.length + piece.length + 1 > size) close();
      open ??= { parts: [], from: u.line, to: u.line, length: 0 };
      open.parts.push(piece);
      open.length += piece.length + 1;
      open.to = u.line + u.lines - 1;
    }
  }
  close();
  return chunks;
}

// Of the units, those containing every one of `contains`, in any case: how many there are, and the first SAMPLE.
const SAMPLE = 5;
const SAMPLE_CHARS = 300;
export function countIn(text: string, contains: string[]) {
  const { unit, units } = unitsOf(text);
  const wanted = contains.map((c) => c.toLowerCase());
  const matching = units.filter((u) => wanted.every((w) => u.text.toLowerCase().includes(w)));
  return {
    unit,
    total: units.length,
    matches: matching.length,
    sample: matching.slice(0, SAMPLE).map((u) => ellipsis(u.text, SAMPLE_CHARS)),
  };
}
