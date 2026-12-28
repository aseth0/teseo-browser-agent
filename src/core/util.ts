// Small helpers shared across the extension.

export const sleep = (ms: number) => new Promise<undefined>((resolve) => setTimeout(resolve, ms));

// How long something has run, in whole seconds: since `startedAt`, until `endedAt` or now (a recording,
// a tab's audio and their statuses all carry both).
export const secondsSince = ({ startedAt, endedAt }: { startedAt: number; endedAt?: number }) => Math.round(((endedAt ?? Date.now()) - startedAt) / 1000);

// A number as the extension shows it: digits grouped ("12,345").
export const numberText = (n: number) => n.toLocaleString('en-US');

// Tokens, short: thousands as "k" from 10,000 ("12k"), else the whole number ("9,876").
export const kTokens = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : numberText(n));

// A count with its noun: "1 tool", "2 tools" (`many`: when not the noun with an s).
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// A URL's host ("shop.test:8080"), or '' when there is none or it is not a URL.
// The browser's empty new tab (nothing on it to read: an agent opens a page there).
export const isNewTab = (url: string | undefined) => !!url && /^(about:(blank|newtab|home)|(chrome|edge|brave|vivaldi):\/\/(newtab|new-tab-page|startpage)\/?)$/.test(url);

// A web page's host; none for the browser's or the extension's own pages.
export const webHostOf = (url: string | undefined) => (url && /^https?:/.test(url) ? hostOf(url) : '');

export function hostOf(url: string | undefined): string {
  try {
    return url ? new URL(url).host : '';
  } catch {
    return '';
  }
}

// A URL's origin ("https://shop.test:8080"), or '' when there is none or it is not a URL.
export function originOf(url: string | undefined): string {
  try {
    return url ? new URL(url).origin : '';
  } catch {
    return '';
  }
}

// A header value with the key in place of "{{apiKey}}" (a provider's headers, an MCP server's).
export const API_KEY_PLACEHOLDER = '{{apiKey}}';
export const fillApiKey = (value: string, apiKey: string | undefined) => value.replaceAll(API_KEY_PLACEHOLDER, apiKey ?? '');
// In a provider's extra headers and extra body: the id of the conversation a model request belongs to
// (random, one per conversation; providers/placeholders). A request of no conversation leaves out what holds it.
export const CONVERSATION_ID_PLACEHOLDER = '{{conversationId}}';

// Whitespace runs as one space, trimmed (none for no text).
export const collapseSpaces = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

// A text cut to its first `max` characters and "…", or whole when not longer. `total`: the "…" counts
// in the `max` (its first max - 1 characters kept); `trimEnd`: with no spaces before the "…".
export function ellipsis(s: string, max: number, o: { total?: boolean; trimEnd?: boolean } = {}): string {
  if (s.length <= max) return s;
  const kept = s.slice(0, Math.max(0, o.total ? max - 1 : max));
  return `${o.trimEnd ? kept.trimEnd() : kept}…`;
}

// A text's lines, trimmed, without the empty ones (a list typed one per line).
export const linesOf = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean);

// The words of a name, in lower case: "accessToken", "access_token" and "Access-Token" → access, token.
export const nameWords = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// A whole number set in Settings, held within its range; `fallback` when not set or not a number.
export const within = (v: number | undefined, [min, max]: readonly [number, number], fallback: number) =>
  v === undefined || !Number.isFinite(v) ? fallback : Math.min(max, Math.max(min, Math.round(v)));

// Without accents nor case, to match what is typed against what is written: "Café" and "CAFE" are the
// same. Only for comparing: what is shown keeps its accents.
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// A JSON object (not null, not a list): what was read before its fields are looked at.
export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// JSON with every object's keys sorted: the same whatever order storage.local gives them in (the
// browser's does not keep it).
const sortedKeys = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sortedKeys) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortedKeys(v[k])])) : v;
export const stableJson = (v: unknown) => JSON.stringify(sortedKeys(v));

// The default branch of a switch that handles every case: `never` keeps it so (a case added and not
// handled does not compile), and a value only a newer build knows (the profile is shared) gets there.
export const unknownCase = (_: never): void => undefined;

// The tab a tool call names (its `tabId`), as a number ("12" from a model that wrote it as text);
// none when it names none or not a tab's id.
export function namedTab(args: unknown): number | undefined {
  const t = isObject(args) ? args.tabId : undefined;
  const n = typeof t === 'number' ? t : typeof t === 'string' && t.trim() ? Number(t) : NaN;
  return Number.isInteger(n) ? n : undefined;
}

// What is remembered per provider and model (thinking level, context window) is keyed by.
export const modelKey = (providerId: string, model: string) => `${providerId}|${model}`;

// A glob (`*` any characters, the rest as written, the whole of `s`) matched segment by segment, never
// through a RegExp: one the user typed (`*a*a*a*…`) cannot make the matcher backtrack on a long
// address. Case ignored unless `caseSensitive`.
export function globMatches(pattern: string, s: string, o: { caseSensitive?: boolean } = {}): boolean {
  const [p, t] = o.caseSensitive ? [pattern, s] : [pattern.toLowerCase(), s.toLowerCase()];
  const parts = p.split('*');
  if (parts.length === 1) return p === t;
  const first = parts[0]!;
  const last = parts[parts.length - 1]!;
  if (!t.startsWith(first)) return false;
  let at = first.length;
  for (const part of parts.slice(1, -1)) {
    const i = part ? t.indexOf(part, at) : at;
    if (i < 0) return false;
    at = i + part.length;
  }
  return t.length - last.length >= at && t.endsWith(last);
}

// A text matched as written inside a RegExp: its special characters escaped.
export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// Bytes as base64, in pieces: all of a file's at once would pass more arguments than a call takes.
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

// Base64 as its bytes.
export function fromBase64(data: string) {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// A date as YYYY-MM-DD (UTC).
export const isoDate = (at: number) => new Date(at).toISOString().slice(0, 10);

// How many of `lines`, from the first, fit in `max` characters, each counted with the line break
// after it. `atLeastOne`: the first counts even when it alone is longer.
export function linesThatFit(lines: string[], max: number, atLeastOne = false): number {
  let size = 0;
  let n = 0;
  for (const line of lines) {
    if (size + line.length > max && (n || !atLeastOne)) break;
    size += line.length + 1;
    n++;
  }
  return n;
}

// A step raced against a time limit: its result, or once the time is up what `late` gives (thrown, an
// error). The timer is cleared either way: a pending one would keep the worker awake for nothing.
export async function withTimeout<T>(step: Promise<T>, ms: number, late: () => T | Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => void Promise.resolve().then(late).then(resolve, reject), ms);
  });
  try {
    return await Promise.race([step, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
