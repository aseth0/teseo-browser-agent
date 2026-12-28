// The element whose text a tab watch logs (browser.watch `changes`): found by a CSS selector or by words,
// then kept while it is on the page, whatever its text turns into: it is what it says that changes, so it
// is not asked to match again. One the page replaced, or drew again on loading, is found by where it was.
import { collapseSpaces, fold } from '../core/util';
import { clipName, isHidden, quote, roleOf, SKIP_TAGS, textOf } from './a11y-names';
import { checkSelector } from './dom-find';
import { readableValue } from './secret-field';

const TEXT_CHARS = 500; // of the text logged
const VALUE_CHARS = 2000; // an element with more text than this holds the page, it is not one of its values

export interface TextSpec {
  changes: string;
  css?: boolean;
  path?: string; // where it was when the watch was set
}

// Its text as the user reads it: a field's value (a secret one's hidden), a select's option, else its content.
function textNow(el: Element): string {
  if (el.tagName === 'SELECT') return clipName(collapseSpaces((el as HTMLSelectElement).selectedOptions[0]?.textContent), TEXT_CHARS);
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return clipName(readableValue(el, collapseSpaces((el as HTMLInputElement).value)), TEXT_CHARS);
  return clipName(textOf(el), TEXT_CHARS);
}

// The innermost element whose role, label, id or text has every word, in document order.
function byWords(root: Element, words: string[]): Element | undefined {
  if (SKIP_TAGS.has(root.tagName) || isHidden(root)) return undefined;
  for (const c of root.children) {
    const inside = byWords(c, words);
    if (inside) return inside;
  }
  const content = root.textContent ?? '';
  if (content.length > VALUE_CHARS) return undefined;
  const line = fold(collapseSpaces([roleOf(root), 'text', root.getAttribute('aria-label'), root.id, content].filter(Boolean).join(' ')));
  return words.every((w) => line.includes(w)) ? root : undefined;
}

// Where an element is: from the nearest element with an id that is its alone, by its place among its kind.
function pathOf(el: Element): string {
  const steps: string[] = [];
  for (let e: Element | null = el; e; e = e.parentElement) {
    const byId = e.id && `[id=${quote(e.id)}]`;
    if (byId && e.ownerDocument.querySelectorAll(byId).length === 1) return [byId, ...steps].join(' > ');
    const tag = e.localName;
    const nth = [...(e.parentElement?.children ?? [])].filter((s) => s.localName === tag).indexOf(e) + 1;
    steps.unshift(nth ? `${CSS_NAME.test(tag) ? tag : '*'}${CSS_NAME.test(tag) ? `:nth-of-type(${nth})` : ''}` : tag);
  }
  return steps.join(' > ');
}
const CSS_NAME = /^[a-z][a-z0-9-]*$/;

function locate(doc: Document, { changes, css, path }: TextSpec): Element | undefined {
  if (css) return doc.querySelector(changes) ?? undefined;
  const there = path ? doc.querySelector(path) : null;
  if (there) return there;
  const words = fold(collapseSpaces(changes)).split(' ').filter(Boolean);
  return words.length && doc.body ? byWords(doc.body, words) : undefined;
}

// The text as a watch starts, and where the element is; throws when the page has no such element.
export function firstText(doc: Document, spec: TextSpec): { text: string; path: string } {
  if (spec.css) checkSelector(doc, spec.changes);
  const el = locate(doc, spec);
  if (!el) throw new Error(`No element matches changes: ${quote(spec.changes)}. Find it first (browser__find, or browser__find_in_dom for a CSS selector with css=true).`);
  return { text: textNow(el), path: pathOf(el) };
}

// Reads it again and again: its text, or null while it is not on the page.
export function textReader(doc: Document, spec: TextSpec): () => string | null {
  let kept: Element | undefined;
  return () => {
    if (!kept?.isConnected) kept = locate(doc, spec);
    return kept && !isHidden(kept) ? textNow(kept) : null;
  };
}

// Its text and where it is, once (a scheduled task's check); null when the page has no such element.
export function readText(doc: Document, spec: TextSpec): { text: string; path: string } | null {
  if (spec.css) checkSelector(doc, spec.changes);
  const el = locate(doc, spec);
  return el && !isHidden(el) ? { text: textNow(el), path: pathOf(el) } : null;
}

// What an element picked by the user says, and where it is.
export const pickedText = (el: Element): { text: string; path: string } => ({ text: textNow(el), path: pathOf(el) });
