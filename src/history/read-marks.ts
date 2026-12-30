// What is kept of each saved conversation to say whether it is unread (history/unread): one record by
// conversation, in storage.local beside the history. Under a key of its own, not in the conversation: a chat
// saves its conversation whole, so a mark in it would be lost to that chat's next save, or to an older build's,
// which leaves this key alone. Only of the conversations in the history: a temporary one leaves nothing here,
// and those deleted (by an older build too) go at the next change.
import { browser } from 'wxt/browser';
import { isObject } from '../core/util';
import { storageList, storageRecord } from '../storage/area';
import { serialized } from '../storage/serial';
import { watchKey } from '../storage/watch';
import { INDEX_KEY } from './keys';
import { asRead, asUnread, withHappening, type Happening, type ReadMark, type ReadMarks } from './unread';

export const READ_MARKS_KEY = 'convRead';

const isMark = (v: unknown): v is ReadMark =>
  isObject(v) && (v.last === undefined || (isObject(v.last) && typeof v.last.at === 'number' && typeof v.last.text === 'string'));
// As far as they can be read: one of another shape (another build's) is left out.
const marksOf = (v: Record<string, unknown>): ReadMarks => Object.fromEntries(Object.entries(v).filter((e): e is [string, ReadMark] => isMark(e[1])));

export const loadReadMarks = async (): Promise<ReadMarks> => marksOf(await storageRecord<unknown>('local', READ_MARKS_KEY));

export const onReadMarksChanged = (cb: (marks: ReadMarks) => void): (() => void) =>
  watchKey('local', READ_MARKS_KEY, ({ newValue }) => cb(isObject(newValue) ? marksOf(newValue) : {}));

const serial = serialized('read-marks');

// `edit`: the mark as it is to be (the same one, or none: nothing to write).
const change = (id: string, edit: (m: ReadMark | undefined) => ReadMark | undefined): Promise<void> =>
  serial(async () => {
    const marks = await loadReadMarks();
    const next = edit(marks[id]);
    if (!next || next === marks[id]) return;
    const saved = new Set((await storageList<{ id?: unknown } | null>('local', INDEX_KEY)).map((c) => c?.id));
    if (!saved.has(id)) return;
    await browser.storage.local.set({ [READ_MARKS_KEY]: Object.fromEntries(Object.entries({ ...marks, [id]: next }).filter(([k]) => saved.has(k))) });
  });

// `onScreen`: the user was looking at it (history/unread withHappening).
export const noteHappening = (id: string, h: Happening, onScreen = false): Promise<void> => change(id, (m) => withHappening(m, h, onScreen));
export const markRead = (id: string): Promise<void> => change(id, (m) => m && asRead(m, Date.now()));
export const markUnread = (id: string): Promise<void> => change(id, asUnread);

// Their conversations were deleted (history/store).
export const dropReadMarks = (ids: string[]): Promise<void> =>
  serial(async () => {
    const marks = await loadReadMarks();
    if (!ids.some((id) => id in marks)) return;
    await browser.storage.local.set({ [READ_MARKS_KEY]: Object.fromEntries(Object.entries(marks).filter(([id]) => !ids.includes(id))) });
  });
