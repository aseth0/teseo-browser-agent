// The text of a field as a whole: a textarea or text input, an editable area, or a code editor (CodeMirror 5
// and 6, Monaco, Ace). A code editor draws only the lines on screen and keeps its text in a model of its own,
// out of reach of this script's world: a small script in the page's own world (page/editor-main) answers
// for it over synchronous DOM events, which both worlds see. Without that script (or with an editor it
// does not know) the field is "unreachable", and says so.
import { typeText } from './actions';
import { frameDocument } from './dom-tree';
import { secretField } from './secret-field';

// The editors' outermost elements, as their libraries name them.
export const EDITOR_ROOTS = '.CodeMirror, .cm-editor, .monaco-editor, .ace_editor';

// The events between this script and page/editor-main: a request on the editor's element (JSON in its
// detail: {op: 'info' | 'read' | 'set', text?}), the answer on the same element, and a call to watch the
// page's same-origin frames too (their editors' events stay in their own document).
export const EDITOR_EVENTS = { request: 'browser-agent:editor', answer: 'browser-agent:editor-answer', frames: 'browser-agent:editor-frames' } as const;

type Answer = { lib?: string; text?: string; lines?: number; error?: string };

// The page world's answer, at once (events are dispatched synchronously); none when nothing listens.
function ask(root: Element, req: { op: 'info' | 'read' | 'set'; text?: string }): Answer | undefined {
  if (root.ownerDocument !== document) window.dispatchEvent(new CustomEvent(EDITOR_EVENTS.frames));
  let got: unknown;
  const take = (e: Event) => {
    got = (e as CustomEvent).detail;
  };
  root.addEventListener(EDITOR_EVENTS.answer, take);
  try {
    root.dispatchEvent(new CustomEvent(EDITOR_EVENTS.request, { detail: JSON.stringify(req), bubbles: true, composed: true }));
  } finally {
    root.removeEventListener(EDITOR_EVENTS.answer, take);
  }
  if (typeof got !== 'string') return undefined;
  try {
    return JSON.parse(got) as Answer;
  } catch {
    return undefined;
  }
}

// The code editor an element is part of: its input or anything inside it, the editor itself, or a
// same-origin frame whose page holds one.
export function editorRoot(el: Element): Element | null {
  const inFrame = el.tagName === 'IFRAME' ? frameDocument(el) : undefined;
  return el.closest(EDITOR_ROOTS) ?? inFrame?.querySelector(EDITOR_ROOTS) ?? null;
}

// A code editor's library and size, for the outline; undefined when the page world does not answer.
export function editorInfo(root: Element): { lib: string; lines: number } | undefined {
  const a = ask(root, { op: 'info' });
  return a?.lib && typeof a.lines === 'number' ? { lib: a.lib, lines: a.lines } : undefined;
}

// A frame of another site: what is in it cannot be read from here (this script runs in the top frame).
export const otherSiteFrame = (el: Element) => el.tagName === 'IFRAME' && !frameDocument(el);

const TEXT_INPUTS = new Set(['', 'text', 'search', 'email', 'url', 'tel', 'number', 'password']);
const isTextInput = (el: Element) => {
  const w = el.ownerDocument.defaultView!;
  return el instanceof w.HTMLTextAreaElement || (el instanceof w.HTMLInputElement && TEXT_INPUTS.has(el.type));
};

export type FieldProblem = 'unreachable' | 'other-site-frame' | 'not-text' | 'secret';
export type FieldRead = { kind: string; text: string } | { problem: FieldProblem };

// A field's whole text and what it is ("CodeMirror 6", "text field", "editable area").
export function readField(el: Element): FieldRead {
  if (otherSiteFrame(el)) return { problem: 'other-site-frame' };
  const root = editorRoot(el);
  if (root) {
    const a = ask(root, { op: 'read' });
    return a?.lib && typeof a.text === 'string' ? { kind: a.lib, text: a.text } : { problem: 'unreachable' };
  }
  if (isTextInput(el)) {
    // A secret field's value is never read (content/secret-field).
    if (secretField(el)) return { problem: 'secret' };
    return { kind: 'text field', text: (el as HTMLInputElement).value };
  }
  if ((el as HTMLElement).isContentEditable) return { kind: 'editable area', text: (el as HTMLElement).innerText };
  return { problem: 'not-text' };
}

// A field's text replaced: a code editor's through its own instance (which keeps its undo), any other field
// as browser.type does. The caller reads it back to see whether it took it.
export async function writeField(el: Element, text: string): Promise<void> {
  if (otherSiteFrame(el)) throw new Error('The element is a frame from another site');
  const root = editorRoot(el);
  if (root) {
    const a = ask(root, { op: 'set', text });
    if (!a?.lib) throw new Error(a?.error ? `The editor refused the change: ${a.error}` : 'The editor could not be reached');
    return;
  }
  await typeText(el, text, { clear: true });
}

// A note the outline leaves for the background to write in the model's words (page/field-notes, TEXT_DEFS):
// a code editor with its library and lines, a field longer than its value shows, another site's frame.
export const FIELD_NOTE = { open: '\uE018', sep: '\u001F', close: '\uE019' } as const;
export type FieldNoteKind = 'editor' | 'long' | 'frame';
export const fieldNote = (kind: FieldNoteKind, ...parts: (string | number)[]) => FIELD_NOTE.open + [kind, ...parts].join(FIELD_NOTE.sep) + FIELD_NOTE.close;
