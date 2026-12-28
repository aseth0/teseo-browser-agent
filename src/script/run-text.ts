// A script running in the background in words: for the model (background.read, the messages its chat goes on
// with) and for the user (the menu, the notices in the chat). What it logs, returns and names its steps is
// the script's, made from what its tools answered: never told as ours.
import { markValue, stripMarks, text } from '../core/model-texts';
import type { SentText } from '../core/types';
import { ellipsis, plural } from '../core/util';
import { lineTime } from '../watches/log-text';
import { isGoing, stepAt, stepsDone, unreadLines, unreadWakes, type ScriptLine, type ScriptRunning } from './runs';

const NOTICE_LINES = 20; // of its log in one message; the rest is in the log
const SAID = 200; // of a step's title or an error, in a line

const oneLine = (s: string) => ellipsis(stripMarks(s).replace(/\s+/g, ' ').trim(), SAID, { total: true });
export const lineShown = (l: ScriptLine) => (l.step !== undefined ? `Step ${l.step} · ${l.text}` : l.wake ? `wake() · ${l.text}` : l.received ? `receive() · ${l.text}` : l.text);

// When it wakes its chat, as the menus say it.
export const wakeSaid = (r: Pick<ScriptRunning, 'wake' | 'wakeMinutes'>): string => {
  switch (r.wake) {
    case 'end':
      return 'wakes the chat at the end';
    case 'step':
      return 'wakes the chat at each step';
    case 'interval':
      return `wakes the chat every ${r.wakeMinutes} min`;
    case 'call':
      return 'wakes the chat when it calls wake()';
    default:
      return 'does not wake the chat';
  }
};

export function scriptLog(lines: ScriptLine[], left = 0): string {
  const said = lines.map((l) => markValue(stripMarks(`${lineTime(l.at, true)} ${lineShown(l)}`), 'tool'));
  return [...(left ? [text('watch.log_left', { count: String(left) })] : []), ...said].join('\n');
}

const atStep = (r: ScriptRunning) => {
  const n = stepAt(r);
  return n === undefined ? undefined : { n, total: r.steps!.length, title: r.steps![n - 1]!.title };
};
// Why it was cut short (ScriptRunning why; none: by its worker, as before it was kept), and by whom it was stopped.
const CUT_SAID: Partial<Record<NonNullable<ScriptRunning['why']>, (where: string) => string>> = {
  worker: (where) => `cut short${where}: the extension's background stopped while it ran`,
  update: (where) => `cut short${where}: the extension was updated while it ran`,
  unknown: (where) => `cut short${where}, for an unknown reason: the extension was reloaded, or the browser closed, while it ran`,
};
const STOPPED_BY: Partial<Record<NonNullable<ScriptRunning['why']>, string>> = { you: 'by the user', model: 'by the model with background.stop' };
// "failed at step 2 of 3: the site did not answer"; `brief`, without why.
export function endSaid(r: ScriptRunning, brief = false): string {
  const at = atStep(r);
  const where = at ? ` at step ${at.n} of ${at.total}` : '';
  switch (r.state) {
    case 'failed':
      return brief ? `failed${where}` : `failed${where}: ${oneLine(r.error ?? '')}`;
    case 'cut':
      return CUT_SAID[r.why ?? 'worker']?.(where) ?? CUT_SAID.worker!(where);
    case 'stopped':
      return `stopped${where}${r.why && STOPPED_BY[r.why] ? ` ${STOPPED_BY[r.why]}` : ''}`;
    default:
      return 'done';
  }
}
export const stateSaid = (r: ScriptRunning, brief = false) => {
  if (!isGoing(r)) return endSaid(r, brief);
  const at = atStep(r);
  return `running${at ? `, at step ${at.n} of ${at.total}` : ''}${r.asks?.length ? ', waiting for the user' : ''}`;
};
// As background.list says it: what failed it, made by the script, only in its log and its end.
export const stateBrief = (r: ScriptRunning) => stateSaid(r, true);
export const returnedText = (r: ScriptRunning) => (r.result === undefined ? '' : text('script.returned', { result: markValue(r.result, 'tool') }));

// The message its chat goes on with (its news, or its end), and the line the chat shows for it.
export function scriptMessage(r: ScriptRunning): SentText {
  const { lines: all, dropped } = unreadLines(r);
  const lines = all.slice(-NOTICE_LINES);
  const left = dropped + all.length - lines.length;
  const log = lines.length ? scriptLog(lines, left) : '';
  const shown = lines.map((l) => `${lineTime(l.at)}  ${lineShown(l)}`);
  const notice = { from: 'panel' as const, noticeBy: 'script' as const };
  const at = atStep(r);
  const total = r.steps?.length;
  if (isGoing(r)) {
    const where = at ? `is at step ${at.n} of ${at.total}: ${oneLine(at.title)}` : 'is running';
    // The step that ended last; with none, how much it logged.
    const last = r.steps?.findLast((s) => s.status === 'done');
    return {
      ...notice,
      text: text('script.news', { id: r.id, tool: r.tool, where, lines: log }),
      shown: `${r.tool} · ${last ? `${stepsDone(r)}/${total} · ${last.title}` : plural(all.length + dropped, 'new line')}`,
      noticeState: 'step',
      noticeLog: shown.join('\n'),
    };
  }
  const count = total ? ` · ${stepsDone(r)}/${total}` : '';
  const line = r.state === 'done' ? `ended${count}` : at ? `${r.state === 'cut' ? 'cut short' : r.state} at ${at.n}/${at.total} · ${at.title}` : endSaid(r);
  return {
    ...notice,
    text: text('script.ended', { id: r.id, tool: r.tool, end: endSaid(r) }) + (log && text('script.unread', { lines: log })) + returnedText(r),
    shown: `${r.tool} · ${line}`,
    noticeState: r.state === 'done' ? 'done' : 'failed',
    noticeLog: [...shown, ...(r.error ? [r.error] : []), ...(r.result === undefined ? [] : [r.result])].join('\n'),
  };
}

// The message its chat goes on with when it called wake(): what it called it with, a line per call not told yet.
export function wakeMessage(r: ScriptRunning): SentText {
  const wakes = unreadWakes(r);
  return {
    from: 'panel',
    noticeBy: 'script',
    text: text('script.wake', { tool: r.tool, id: r.id, text: wakes.map((w) => markValue(stripMarks(w.text), 'tool')).join('\n') }),
    shown: `${r.tool} · ${ellipsis(oneLine(wakes.at(-1)?.text ?? ''), 80)}`,
    noticeState: 'step',
    noticeLog: wakes.map((w) => `${lineTime(w.at)}  ${w.text}`).join('\n'),
  };
}
