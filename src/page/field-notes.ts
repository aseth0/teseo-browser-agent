// The notes the outline leaves on fields (content/code-editor fieldNote), written in the model's words
// (TEXT_DEFS, so Options → Prompt preview shows and edits them). Any such character left over (a page's
// own) is dropped.
import { text } from '../core/model-texts';
import { FIELD_NOTE } from '../content/code-editor';

const NOTE = new RegExp(`${FIELD_NOTE.open}(editor|long|frame)((?:${FIELD_NOTE.sep}[^${FIELD_NOTE.sep}${FIELD_NOTE.close}]*)*)${FIELD_NOTE.close}`, 'g');
const STRAY = new RegExp(`[${FIELD_NOTE.open}${FIELD_NOTE.close}]`, 'g');

function written(kind: string, parts: string[]): string {
  if (kind === 'editor') return text('page.code_editor', { kind: parts[0] ?? '', lines: parts[1] ?? '' });
  if (kind === 'long') return text('page.long_field', { lines: parts[0] ?? '', chars: parts[1] ?? '' });
  return text('page.other_site_frame');
}

export const withFieldNotes = (s: string) =>
  s.includes(FIELD_NOTE.open) || s.includes(FIELD_NOTE.close) ? s.replace(NOTE, (_m, kind: string, rest: string) => written(kind, rest.split(FIELD_NOTE.sep).slice(1))).replace(STRAY, '') : s;

// The same through a page's reply, every string in it.
export function fieldNotesIn<T>(data: T): T {
  const map = (v: unknown): unknown => {
    if (typeof v === 'string') return withFieldNotes(v);
    if (Array.isArray(v)) return v.map(map);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, map(x)]));
    return v;
  };
  return map(data) as T;
}
