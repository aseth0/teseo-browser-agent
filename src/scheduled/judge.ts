// What a check's answer means for a task (pure): whether what happens then happens, and how its answer
// is read out of an HTTP body.
import { collapseSpaces } from '../core/util';
import type { Check, TaskState } from './types';

const VALUE_CHARS = 500; // of an answer kept and shown

export const clipValue = (v: string) => (v.length > VALUE_CHARS ? `${v.slice(0, VALUE_CHARS - 1)}…` : v);

// With no check: every time. With `expect`: once the answer stops containing it (or the first answer does not).
// Otherwise: once the answer is not the one before (the first answer is the baseline).
export function judge(check: Check, state: TaskState, value: string | null): { fire: boolean; next: TaskState } {
  if (check.kind === 'none') return { fire: true, next: state };
  const base = { ...state, last: value, checked: true };
  if (check.expect?.trim()) {
    const matched = value !== null && value.toLowerCase().includes(check.expect.trim().toLowerCase());
    return { fire: !matched && state.matched !== false, next: { ...base, matched } };
  }
  return { fire: !!state.checked && value !== (state.last ?? null), next: base };
}

// `$.a.b[0]` read out of JSON.
function jsonPath(body: string, path: string): string | null {
  let v: unknown;
  try {
    v = JSON.parse(body);
  } catch {
    return null;
  }
  for (const step of path.replace(/^\$\.?/, '').match(/[^.[\]]+/g) ?? []) {
    if (v === null || typeof v !== 'object') return null;
    v = (v as Record<string, unknown>)[step];
  }
  if (v === undefined) return null;
  return typeof v === 'string' ? v : JSON.stringify(v);
}

// The part of a body an HTTP check reads: a JSON path, else a regular expression's first group (or its match);
// none: the body, its spaces collapsed. null: not found. Throws on a regular expression that is not one.
export function bodyPart(body: string, part: string | undefined): string | null {
  const p = part?.trim();
  if (!p) return clipValue(collapseSpaces(body));
  if (p.startsWith('$')) {
    const v = jsonPath(body, p);
    return v === null ? null : clipValue(v);
  }
  const m = new RegExp(p).exec(body);
  return m ? clipValue(collapseSpaces(m[1] ?? m[0])) : null;
}
