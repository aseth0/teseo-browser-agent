// A tab watch's log in words: for the model (browser.watch_log, the messages its chat goes on with) and
// for the user (the watches menu, the notices in the chat). What it logs is the page's.
import { markValue, stripMarks, text } from '../core/model-texts';
import { plural } from '../core/util';
import type { LogLine } from './store';

const pad = (n: number) => String(n).padStart(2, '0');
export const lineTime = (at: number, seconds = false) => {
  const d = new Date(at);
  return [d.getHours(), d.getMinutes(), ...(seconds ? [d.getSeconds()] : [])].map(pad).join(':');
};
const GONE = '(not on the page)';
const EMPTY = '(empty)';
export const textShown = (s: string | null) => (s === null ? GONE : s || EMPTY);

// Each line as the model gets it, with how many before them it does not (no longer kept, or too many).
export function logForModel(lines: LogLine[], left = 0): string {
  const quoted = (s: string | null) => (s === null ? GONE : JSON.stringify(s));
  const said = lines.map((l) => markValue(stripMarks(`${lineTime(l.at, true)} ${l.from === undefined ? '' : `${quoted(l.from)} → `}${quoted(l.text)}`), 'page'));
  return [...(left ? [text('watch.log_left', { count: String(left) })] : []), ...said].join('\n');
}

// The same for the user, and in a few words: the change, or how many.
export const logShown = (lines: LogLine[]) => lines.map((l) => `${lineTime(l.at)}  ${changeShown(l)}`).join('\n');
export const changeShown = (l: LogLine) => (l.from === undefined ? textShown(l.text) : `${textShown(l.from)} → ${textShown(l.text)}`);
export const newsShown = (lines: LogLine[], left = 0) => (lines.length === 1 && !left ? changeShown(lines[0]!) : plural(lines.length + left, 'change'));
