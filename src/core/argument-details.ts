// The arguments of a call as fields of its confirmation card: text as it is (a block when it has
// several lines), anything else as JSON. With the tool's schema, each is one the user may edit on the
// card (ActionDetail.edit, by its kind), and argsWithEdits gives the arguments with what they changed.
import type { ActionDetail, JSONSchema, Tool } from './types';
import { checkArgs, coerceArgs, problemLine } from './tool-args';
import { isObject, linesOf } from './util';
import { errorText } from './errors';

type Edit = NonNullable<ActionDetail['edit']>;

const LONG_FROM = 60; // a text from this length is edited in a box, not on one line

export function argumentDetails(args: unknown, inputSchema?: JSONSchema): ActionDetail[] {
  return Object.entries((args ?? {}) as Record<string, unknown>).map(([label, v]) => {
    const shown: ActionDetail = typeof v === 'string' ? { label, value: v, code: v.includes('\n') } : { label, value: JSON.stringify(v, null, 2), code: typeof v === 'object' && v !== null };
    const edit = inputSchema && v !== undefined ? argumentEdit(inputSchema, label, v) : undefined;
    return edit ? { ...shown, edit } : shown;
  });
}

// How an argument is edited, by its value and what the schema says of it: a list of plain texts one
// per line, an object or any other list as JSON.
function argumentEdit(inputSchema: JSONSchema, field: string, v: unknown): Edit {
  const properties = isObject(inputSchema.properties) ? inputSchema.properties : {};
  const schema = isObject(properties[field]) ? properties[field] : {};
  const required = Array.isArray(inputSchema.required) && inputSchema.required.includes(field) ? { required: true } : {};
  if (typeof v === 'string') {
    const options = Array.isArray(schema.enum) ? schema.enum.filter((o): o is string => typeof o === 'string') : [];
    if (options.includes(v)) return { field, value: v, kind: 'choice', options, ...required };
    return { field, value: v, kind: 'text', ...((v.includes('\n') || v.length >= LONG_FROM) && { lines: 'text' as const }), ...required };
  }
  if (typeof v === 'boolean') return { field, value: String(v), kind: 'flag' };
  if (typeof v === 'number') return { field, value: String(v), kind: 'number', ...required };
  const items = isObject(schema.items) ? schema.items : {};
  if (Array.isArray(v) && v.length && !items.enum && v.every((item) => typeof item === 'string' && item.trim() === item && item && !item.includes('\n'))) {
    return { field, value: v.join('\n'), kind: 'text', lines: 'list', ...required };
  }
  return { field, value: JSON.stringify(v, null, 2), kind: 'json', lines: 'text', ...required };
}

const NUMBER = /^\s*-?\d+(\.\d+)?\s*$/;

// Why a value typed for an argument cannot be taken as its kind; none: it can. For the card as the
// user types, and for the arguments before they run.
export function editProblem(edit: Pick<Edit, 'kind' | 'required'>, value: string): string | undefined {
  if (!value.trim()) return edit.required ? 'Required' : undefined;
  if (edit.kind === 'number' && !NUMBER.test(value)) return 'Not a number';
  if (edit.kind === 'json') {
    try {
      JSON.parse(value);
    } catch (e) {
      return `Not valid JSON: ${errorText(e)}`;
    }
  }
  return undefined;
}

// The call's arguments with the values the user edited on the card, each read as its kind; one left
// empty that is not required is left out. Throws what keeps them from running: a value that is not
// its kind, or arguments that no longer fit the tool's schema.
export function argsWithEdits(inputSchema: JSONSchema, args: unknown, edits: Record<string, string>): unknown {
  const out: Record<string, unknown> = { ...(isObject(args) ? args : {}) };
  const problems: string[] = [];
  for (const [field, value] of Object.entries(edits)) {
    if (!(field in out)) continue;
    const edit = argumentEdit(inputSchema, field, out[field]);
    const problem = editProblem(edit, value);
    if (problem) problems.push(`${field}: ${problem}`);
    else if (edit.kind === 'flag') out[field] = value === 'true';
    else if (edit.lines === 'list') out[field] = linesOf(value);
    else if (edit.kind === 'text' || edit.kind === 'choice') out[field] = value;
    else if (!value.trim()) delete out[field];
    else out[field] = edit.kind === 'number' ? Number(value) : (JSON.parse(value) as unknown);
  }
  const fitted = coerceArgs(inputSchema, out);
  if (!problems.length) {
    const { missing, invalid } = checkArgs(inputSchema, fitted);
    problems.push(...missing.map((at) => `${at}: required, left out`), ...invalid.map(problemLine));
  }
  if (problems.length) throw new Error(`Your edits cannot be used:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  return fitted;
}

// For a tool whose card shows its arguments with its schema (argumentDetails): they run as edited.
export const editableArguments = (inputSchema: JSONSchema): Pick<Tool, 'withEdits' | 'editsArguments'> => ({
  editsArguments: true,
  withEdits: async (args, edits) => argsWithEdits(inputSchema, args, edits),
});
