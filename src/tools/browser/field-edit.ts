// A field's whole text, read and changed as one: browser.read_page on a field's ref gives its text (a
// code editor's too, lines off screen included), and browser.type / devtools.type change it through the
// editor itself, as a whole new text or as edits (tools/text-edits). Typing into a code editor's hidden
// input would put the text at its caret and leave the rest: never done.
import { clip } from '../../core/clip';
import { wrappedResultMax } from '../../core/limits';
import { markPageData, readOn, text } from '../../core/model-texts';
import type { ActionDetail } from '../../core/types';
import type { FieldProblem } from '../../content/code-editor';
import { actOnPage, callPage } from '../../page/bridge';
import { lineDiff } from '../line-diff';
import { editedText } from '../text-edits';

// The kinds of field that are not a code editor (content/code-editor readField).
const PLAIN = new Set(['text field', 'editable area']);
const where = { field: "the field's text", read: 'browser__read_page on its ref', missing: "The field's text could not be read." };

function problemText(p: FieldProblem): string {
  if (p === 'unreachable') return text('error.field_editor_unreachable');
  if (p === 'other-site-frame') return text('error.field_other_site_frame');
  if (p === 'secret') return 'The field is secret: its value is never read.';
  return 'The element is not a text field';
}

const lineCount = (s: string) => s.split('\n').length;
// The same text, whatever its line ends (an editor may keep \r\n).
const sameText = (a: string, b: string) => a.replace(/\r\n?/g, '\n') === b.replace(/\r\n?/g, '\n');

// browser.read_page with a ref: the field's whole text from `from`, or undefined when the element is not a
// field (the area is read as before).
export async function readFieldResult(tabId: number, ref: string, from?: number): Promise<string | undefined> {
  const r = await callPage(tabId, { op: 'field-read', ref });
  if ('problem' in r) {
    if (r.problem === 'not-text') return undefined;
    throw new Error(problemText(r.problem));
  }
  const part = markPageData(clip(r.text, wrappedResultMax(), from), 'tool');
  const result = text('result.field_text', { kind: markPageData(r.kind, 'tool'), lines: String(lineCount(r.text)), chars: String(r.text.length), text: readOn(part, 'toolResult', from) });
  return text('result.page_read', { tool: 'browser.read_page', result });
}

export interface TypeArgs {
  ref: string;
  text?: string;
  edits?: unknown;
  clear?: boolean;
  submit?: boolean;
}

// What the call gives: text or edits, one of them.
export function checkTypeArgs(a: TypeArgs): void {
  if (a.text !== undefined && a.edits !== undefined) throw new Error(text('error.type_text_or_edits'));
  if (a.text === undefined && a.edits === undefined) throw new Error('Give "text" (the new value) or "edits" (changes to the current text).');
}

// browser.type and devtools.type on a code editor, or with edits: the change made through the field, and
// its note with the lines that changed (the caller shows the page after it). Undefined: a plain field given
// text, typed as before.
export async function typeThroughField(tabId: number, a: TypeArgs, host: string | undefined): Promise<string | undefined> {
  checkTypeArgs(a);
  const r = await callPage(tabId, { op: 'field-read', ref: a.ref });
  const editor = !('problem' in r) && !PLAIN.has(r.kind);
  if (a.edits === undefined && !editor && !('problem' in r && (r.problem === 'unreachable' || r.problem === 'other-site-frame'))) return undefined;
  if ('problem' in r) throw new Error(problemText(r.problem));
  let next: string;
  if (a.edits !== undefined) {
    const res = editedText({ edits: a.edits }, 'text', r.text, where);
    if (res.problems.length || res.text === undefined) throw new Error(`Not changed: ${res.problems.join(' ')}`);
    next = res.text;
  } else next = a.clear === false ? r.text + a.text! : a.text!;
  await actOnPage(tabId, { kind: 'set-field', ref: a.ref, text: next }, host);
  const after = await callPage(tabId, { op: 'field-read', ref: a.ref }).catch(() => undefined);
  if (!after || 'problem' in after || !sameText(after.text, next)) throw new Error(text('error.field_not_taken'));
  if (a.submit) await actOnPage(tabId, { kind: 'key', key: 'Enter', ref: a.ref }, host);
  const diff = markPageData(lineDiff(r.text, after.text, true), 'tool');
  return text('action.type_editor', { kind: markPageData(r.kind, 'tool'), diff });
}

// The approval card's details for edits: each change, what goes and what comes.
export function editsDetails(edits: unknown): ActionDetail[] {
  const list = (Array.isArray(edits) ? edits : [edits]) as { old?: unknown; new?: unknown }[];
  return list.flatMap((e, i) => [
    { label: `Change ${i + 1} · replace`, value: String(e?.old ?? ''), code: true },
    { label: `Change ${i + 1} · with`, value: String(e?.new ?? ''), code: true },
  ]);
}
