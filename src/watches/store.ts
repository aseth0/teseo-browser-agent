// Tab watches (browser.watch): those running and those ended that the panel has not shown yet, kept
// in storage.session so they outlive the service worker sleeping (not the browser closing: the tab
// ids they name would mean nothing then). The background starts and ends them (watches/run, background/watches);
// the panel lists them and offers to go on with the chat of an ended one.
import { stripMarks } from '../core/model-texts';
import { conditionText } from './conditions';
import { browser } from 'wxt/browser';
import { storageList } from '../storage/area';
import type { WatchFired, WatchSpec } from '../content/watch';
import { serialized } from '../storage/serial';

export const WATCHES_KEY = 'watches';
export const WATCHES_ENDED_KEY = 'watchesEnded';

// 'end': once, when the watch ends; 'change': also as its log grows; 'interval': also every wakeMinutes, if
// it grew; 'never'.
export const WAKES = ['end', 'change', 'interval', 'never'] as const;
export type Wake = (typeof WAKES)[number];

// A line of a watch's log: the text its element changed to, and from (none: as the watch started). null:
// the element was not on the page.
export interface LogLine {
  at: number;
  from?: string | null;
  text: string | null;
}
export const LOG_LINES = 200; // the latest lines a watch keeps

export interface WatchSettings {
  tabId: number;
  spec: WatchSpec;
  minutes?: number; // how long it runs (else the limit, Settings → Limits)
  notify: boolean; // a system notification once it ends
  wake: Wake; // when the chat it was set from goes on by itself
  wakeMinutes?: number; // wake 'interval': how often, at most
  conversationId?: string;
  setBy: 'user' | 'agent';
}

export interface Watch extends WatchSettings {
  id: string;
  origin: string; // the site it watches: it ends once the tab leaves it
  title: string; // the tab's, when it was set
  createdAt: number;
  expiresAt: number;
  // With spec.changes: its latest lines, how many there have been, how many of them the model got, and
  // when its chat last went on with some.
  log?: LogLine[];
  lines?: number;
  told?: number;
  wokeAt?: number;
}

// The lines the model has not got yet, and how many more there were, no longer kept.
export function unreadOf(w: Watch): { lines: LogLine[]; dropped: number } {
  const log = w.log ?? [];
  const count = (w.lines ?? 0) - (w.told ?? 0);
  return { lines: log.slice(Math.max(0, log.length - count)), dropped: Math.max(0, count - log.length) };
}

export type WatchEnd =
  | { kind: 'met'; fired: WatchFired }
  | { kind: 'timeout' }
  | { kind: 'closed' } // the tab
  | { kind: 'left'; url: string } // the tab went to another site
  | { kind: 'failed'; error: string } // it could not watch the page again after it loaded
  | { kind: 'cancelled' };

export interface EndedWatch {
  watch: Watch;
  end: WatchEnd;
  at: number;
  told?: true; // its chat went on with it: listed for its log, until dismissed
}

// What a watch waits for, in words: '"Stop generating" is gone and no change for 2000 ms'.
export function watchCondition(spec: WatchSpec): string {
  const parts: string[] = [];
  if (spec.gone) parts.push(`"${spec.gone}" is gone`);
  if (spec.appears) parts.push(`"${spec.appears}" appears`);
  if (spec.stableMs !== undefined) parts.push(`no change for ${spec.stableMs} ms`);
  const logged = spec.changes && `logging each change of "${spec.changes}"`;
  return [parts.join(' and ') || 'its time is up', logged && `(${logged})`].filter(Boolean).join(' ');
}

export function endText(end: WatchEnd): string {
  switch (end.kind) {
    case 'met':
      return `${end.fired.met.map((c) => stripMarks(conditionText(c, true))).join(' and ')} (after ${Math.round(end.fired.ms / 1000)} s)`;
    case 'timeout':
      return 'time is up';
    case 'closed':
      return 'the tab was closed';
    case 'left':
      return `the tab went to ${end.url}`;
    case 'failed':
      return end.error;
    case 'cancelled':
      return 'cancelled';
  }
}

const read = <T,>(key: string): Promise<T[]> => storageList<T>('session', key);
const changing = serialized('watches');
const change = <T,>(key: string, edit: (list: T[]) => T[]) =>
  changing(async () => {
    const next = edit(await read<T>(key));
    await browser.storage.session.set({ [key]: next });
    return next;
  });

export const loadWatches = () => read<Watch>(WATCHES_KEY);
export const loadEndedWatches = () => read<EndedWatch>(WATCHES_ENDED_KEY);
// Saved while fewer than `most` are running, judged in the same change (two started at once both count);
// else `tooMany` is thrown, with how many there are.
export const saveNewWatch = (w: Watch, most: number, tooMany: (running: number) => Error) =>
  change<Watch>(WATCHES_KEY, (list) => {
    if (list.length >= most) throw tooMany(list.length);
    return [...list, w];
  });
// Removed from a list: the one it was, if it was still there.
const take = async <T,>(key: string, isIt: (x: T) => boolean): Promise<T | undefined> => {
  let taken: T | undefined;
  await change<T>(key, (list) => {
    taken = list.find(isIt);
    return list.filter((x) => !isIt(x));
  });
  return taken;
};
// Removed: the watch it was, if it was still there (else another end got it first).
export const takeWatch = (id: string) => take<Watch>(WATCHES_KEY, (w) => w.id === id);
export const addEnded = (e: EndedWatch) => change<EndedWatch>(WATCHES_ENDED_KEY, (list) => [...list, e]);
export const dismissEnded = (id: string) => change<EndedWatch>(WATCHES_ENDED_KEY, (list) => list.filter((e) => e.watch.id !== id));
const ENDED_TOLD = 10; // ended watches kept for their log once their chat went on

// Taken by the one chat that goes on with it (the panels of two windows may have the conversation open):
// the ended watch as it was, or none. One with a log stays listed, told.
export async function takeEnded(id: string): Promise<EndedWatch | undefined> {
  let taken: EndedWatch | undefined;
  await change<EndedWatch>(WATCHES_ENDED_KEY, (list) => {
    taken = list.find((e) => e.watch.id === id && !e.told);
    if (!taken) return list;
    if (!taken.watch.log?.length) return list.filter((e) => e !== taken);
    const next = list.map((e) => (e === taken ? { ...e, told: true as const, watch: { ...e.watch, told: e.watch.lines } } : e));
    const old = next.filter((e) => e.told).slice(0, -ENDED_TOLD);
    return next.filter((e) => !old.includes(e));
  });
  return taken;
}
// Put back as it was: its chat could not go on yet.
export const putBackEnded = (e: EndedWatch) => change<EndedWatch>(WATCHES_ENDED_KEY, (list) => (list.some((x) => x.watch.id === e.watch.id) ? list.map((x) => (x.watch.id === e.watch.id ? e : x)) : [...list, e]));

const changeWatch = (id: string, edit: (w: Watch) => Watch) => change<Watch>(WATCHES_KEY, (list) => list.map((w) => (w.id === id ? edit(w) : w)));
export const saveStart = (id: string, { text, path }: { text: string; path: string }) =>
  changeWatch(id, (w) => ({ ...w, spec: { ...w.spec, path }, log: [{ at: Date.now(), text }, ...(w.log ?? [])], lines: (w.lines ?? 0) + 1, told: 1 }));
// A line more, the oldest left out past LOG_LINES. The same text again adds none.
export const addLine = (id: string, line: string | null) =>
  changeWatch(id, (w) => {
    const from = w.log?.at(-1)?.text;
    if (from === line) return w;
    return { ...w, log: [...(w.log ?? []), { at: Date.now(), ...(from !== undefined && { from }), text: line }].slice(-LOG_LINES), lines: (w.lines ?? 0) + 1 };
  });

// What a watch logged since the model last got it, now taken as got (once: by a chat that goes on with it,
// or by browser.watch_log); running or ended. The watch comes as it was, to put back what it had got.
export async function takeNews(id: string, waking?: true): Promise<Watch | undefined> {
  let taken: Watch | undefined;
  const got = (w: Watch) => {
    if (w.id !== id) return w;
    taken = w;
    return { ...w, told: w.lines, ...(waking && { wokeAt: Date.now() }) };
  };
  await change<Watch>(WATCHES_KEY, (list) => list.map(got));
  if (!taken) await change<EndedWatch>(WATCHES_ENDED_KEY, (list) => list.map((e) => (e.watch.id === id ? { ...e, watch: got(e.watch) } : e)));
  return taken;
}
export const putBackNews = (was: Watch) => changeWatch(was.id, ({ wokeAt: _, ...w }) => ({ ...w, told: Math.min(w.told ?? 0, was.told ?? 0), ...(was.wokeAt !== undefined && { wokeAt: was.wokeAt }) }));
