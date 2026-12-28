// browser.attach_file in the page: files given to an element as if the user chose, dropped or pasted
// them. A file input gets them as its files (with input and change, as a choice fires); another
// element a drop (dragenter, dragover, drop) or, an editable one, a paste, each carrying the files.
// The events are synthetic (isTrusted=false): a page that ignores them gets nothing, and a field that
// relies on the browser's own paste (no script of the page reading it) inserts nothing.
// In Firefox the objects a page's scripts read must be the page's own (window.wrappedJSObject, the
// options cloned into it): a drop or a paste built with the content script's reaches them empty; and
// a paste's init loses its clipboardData, so the files go into the event's own after it is made
// (Chromium's keeps it, and makes none without it).
import { assertEnabled, bringIntoView } from './actions';
import type { GiveHow, GivenFile } from '../page/protocol';
import { fromBase64 } from '../core/util';
export interface GiveOutcome {
  how: GiveHow;
  count: number;
  taken: boolean; // the input holds them, or a script of the page took the drop or the paste (preventDefault)
}

declare const cloneInto: ((value: unknown, target: object) => unknown) | undefined;
type PageWindow = Window & typeof globalThis;

// The page's own window and an init for its constructors: Firefox's (wrappedJSObject) or, elsewhere, this one.
function pageRealm(el: Element): { w: PageWindow; init: <T extends object>(o: T) => T } {
  const own = el.ownerDocument.defaultView as PageWindow & { wrappedJSObject?: PageWindow };
  if (own.wrappedJSObject && typeof cloneInto === 'function') return { w: own.wrappedJSObject, init: (o) => cloneInto(o, own) as typeof o };
  return { w: own, init: (o) => o };
}

const isFileInput = (el: Element | null | undefined): el is HTMLInputElement => el?.tagName === 'INPUT' && (el as HTMLInputElement).type === 'file';

const isButton = (el: Element) => el.matches('button, a, [role="button"], input[type="button"], input[type="submit"]');

// The file input the element stands for: itself, the control of its label, the only one inside it, or,
// for a button, the only one in its nearest ancestors (an "Upload" button beside a hidden input).
export function fileInputFor(el: Element): HTMLInputElement | undefined {
  if (isFileInput(el)) return el;
  const label = el.closest('label');
  if (label && isFileInput(label.control)) return label.control;
  const inside = el.querySelectorAll('input[type="file"]');
  if (inside.length) return inside.length === 1 ? (inside[0] as HTMLInputElement) : undefined;
  if (!isButton(el)) return undefined;
  let at: Element | null = el.parentElement;
  for (let up = 0; at && at !== el.ownerDocument.body && up < 3; up++, at = at.parentElement) {
    const inputs = at.querySelectorAll('input[type="file"]');
    if (inputs.length === 1) return inputs[0] as HTMLInputElement;
    if (inputs.length > 1) return undefined;
  }
  return undefined;
}

const editable = (el: Element) => el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'file') || (el as HTMLElement).isContentEditable;

// What `how` the element takes by itself: its file input, else a paste into what it lets you edit, else a drop.
export function howFor(el: Element): GiveHow {
  if (fileInputFor(el)) return 'input';
  return editable(el) ? 'paste' : 'drop';
}

// Whether a file of `type` named `name` matches an input's accept list (".pdf", "image/*", "application/pdf").
export function accepts(accept: string, name: string, type: string): boolean {
  const wanted = accept.split(',').map((a) => a.trim().toLowerCase()).filter(Boolean);
  if (!wanted.length) return true;
  const lower = name.toLowerCase();
  const t = type.toLowerCase();
  return wanted.some((a) => (a.startsWith('.') ? lower.endsWith(a) : a.endsWith('/*') ? t.startsWith(a.slice(0, -1)) : t === a));
}

export function giveFiles(el: Element, files: GivenFile[], how: GiveHow | 'auto' = 'auto'): GiveOutcome {
  if (!files.length) throw new Error('No files to give.');
  const chosen = how === 'auto' ? howFor(el) : how;
  const { w, init } = pageRealm(el);
  const made = files.map((f) => new w.File(init([fromBase64(f.data)]), f.name, init({ type: f.type, lastModified: Date.now() })));
  const transfer = () => {
    const dt = new w.DataTransfer();
    for (const f of made) dt.items.add(f);
    return dt;
  };
  if (chosen === 'input') {
    const input = fileInputFor(el);
    if (!input) throw new Error('There is no file input there: give a ref of the input, its label or its upload button, or use how="drop" or "paste".');
    assertEnabled(input);
    if (files.length > 1 && !input.multiple) throw new Error('That file input takes one file at a time.');
    const refused = files.filter((f) => !accepts(input.accept, f.name, f.type));
    if (refused.length) throw new Error(`That file input accepts only ${input.accept}: ${refused.map((f) => `"${f.name}" (${f.type})`).join(', ')} is not one.`);
    input.files = transfer().files;
    input.dispatchEvent(new w.Event('input', init({ bubbles: true, composed: true })));
    input.dispatchEvent(new w.Event('change', init({ bubbles: true })));
    return { how: chosen, count: files.length, taken: input.files?.length === files.length };
  }
  assertEnabled(el);
  bringIntoView(el, { inline: false });
  if (chosen === 'paste') {
    (el as HTMLElement).focus?.();
    const options = init({ bubbles: true, cancelable: true, composed: true });
    (options as { clipboardData?: DataTransfer }).clipboardData = transfer();
    const event = new w.ClipboardEvent('paste', options);
    const data = event.clipboardData;
    if (!data) throw new Error('This browser cannot paste files from here.');
    if (data.files.length < made.length) for (const f of made) data.items.add(f); // Firefox: the init's was left out
    return { how: chosen, count: files.length, taken: !el.dispatchEvent(event) };
  }
  const r = el.getBoundingClientRect();
  const dt = transfer();
  const at = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  const fire = (type: string) => {
    const options = init({ ...at });
    // The page's DataTransfer, set on the cloned init: a function or a page object is not cloned.
    (options as { dataTransfer?: DataTransfer }).dataTransfer = dt;
    return el.dispatchEvent(new w.DragEvent(type, options));
  };
  fire('dragenter');
  fire('dragover');
  const taken = !fire('drop');
  return { how: chosen, count: files.length, taken };
}
