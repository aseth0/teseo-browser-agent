// A conversation's title by the model: what is asked (background/session-title sends it, once, beside the first
// turn) and its answer made a title. Until it comes, and when it does not, the title is the first message, cut
// (history/store titleOf).
import { text } from '../core/model-texts';
import { ellipsis } from '../core/util';
import { TITLE_MAX, typedIn } from './store';

export { typedIn };
export const TITLE_MESSAGE_MAX = 1000; // how much of the message is sent: enough to name it

export const titleQuestion = (message: string): { system: string; user: string } => ({
  system: text('history.title_system'),
  user: text('history.title_message', { message: ellipsis(message, TITLE_MESSAGE_MAX, { total: true }) }),
});

// What may go around a title, by pairs: quotes, and Markdown's emphasis and code.
const AROUND: Record<string, string> = { '"': '"', "'": "'", '“': '”', '„': '“', '‘': '’', '«': '»', '「': '」', '`': '`', '*': '*', _: '_' };

// The answer as a title: its first line, with nothing around it nor a full stop at its end ("…" stays), cut as any
// title. Empty: nothing usable in it.
export function cleanTitle(reply: string): string {
  const line = reply.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).find(Boolean) ?? '';
  let title = line;
  for (let before = ''; before !== title; ) {
    before = title;
    title = title.replace(/(?<!\.)[.。]$/, '').trim();
    if (title.length > 1 && AROUND[title[0]!] === title.at(-1)) title = title.slice(1, -1).trim();
  }
  return /[\p{L}\p{N}]/u.test(title) ? ellipsis(title, TITLE_MAX, { total: true }) : '';
}
