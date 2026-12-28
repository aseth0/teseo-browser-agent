// The board as a room's moderator and agents read it (room__board): bounded at any size, never cut silently.
// With no task asked: the current round whole enough to act on (each task's line, and a short excerpt of its
// answer or reason with its length), then earlier rounds newest first, one line a task, folded to a count once
// the limit is near; what was left out is said, and how to read it. With tasks asked: each whole, its answer
// and comments, an answer too long cut with its length and where to read on (`from`). What an agent wrote
// comes marked as a tool's data (core/model-texts). Pure.
import { markValue, stripMarks, text } from '../core/model-texts';
import { currentRound, type Board, type RoomTask } from './board';
import { collapseSpaces, ellipsis } from '../core/util';

export const BOARD_MAX = 6000; // characters of the board with no task asked, at most
export const TASK_MAX = 8000; // characters of the tasks asked, at most (their answers share it)
const EXCERPT_MAX = 300; // characters of a current task's answer or reason, at most
const USER_MAX = 300; // characters of the user's message of the round
const COMMENT_MAX = 600; // characters of one comment in a task read whole

// What an agent of the room wrote (a comment, a reason, a proposal, an error), told to the moderator as a
// tool's data: never its instructions, whatever a page got the agent to write.
export const agentWrote = (s: string) => markValue(stripMarks(s), 'tool');
const cut = (s: string, max: number) => ellipsis(s, max, { total: true, trimEnd: true });
const lineOf = (t: RoomTask) => text('room.board_line', { n: String(t.n), agent: t.agentName, state: t.state, title: collapseSpaces(t.title) });

// What it says of itself, in short: its answer, else why it was declined or is blocked.
function excerptOf(t: RoomTask, max: number): string | undefined {
  const [what, said] = t.answer ? ['answer', t.answer] : t.reason ? ['reason', t.reason] : [];
  if (!what || !said || max <= 0) return undefined;
  const flat = collapseSpaces(said);
  return text('room.board_excerpt', { what, length: String(said.length), excerpt: agentWrote(cut(flat, max)) }) + (t.proposal ? ` ${text('room.board_proposal', { proposal: agentWrote(cut(collapseSpaces(t.proposal), 120)) })}` : '');
}

// With no task asked: what to act on now, then what came before, within `max`.
export function boardSummary(b: Board, max = BOARD_MAX): string {
  const tasks = b.tasks.filter((t) => t.state !== 'cancelled');
  if (!tasks.length) return text('room.board_empty');
  const now = currentRound(b);
  const round = b.rounds.find((r) => r.n === now);
  const all = tasks.filter((t) => t.round === now).sort((x, y) => y.n - x.n);
  // So many in the round now that their lines alone pass the limit: the newest that fit, the rest counted.
  let room = max - 400;
  const current = all.filter((t) => (room -= lineOf(t).length + 1 + (t.comments.length ? 16 : 0)) >= 0);
  const unlisted = all.length - current.length;
  const head = round ? text('room.board_round_now', { n: String(now), message: cut(collapseSpaces(round.userMessage), USER_MAX) }) : '';
  const tail = text('room.board_read_task');
  // The current round's tasks always whole; their excerpts shortened to fit what is left.
  const fixed = [head, ...current.map(lineOf), tail].join('\n').length + current.filter((t) => t.comments.length).length * 16;
  const each = current.length ? Math.min(EXCERPT_MAX, Math.floor((max - fixed - 200) / current.length) - 60) : 0;
  const lines = [head, ...current.flatMap((t) => [lineOf(t), ...(t.comments.length ? [text('room.board_comments', { count: String(t.comments.length) })] : []), excerptOf(t, each) ?? []].flat())].filter(Boolean);
  // Earlier rounds, newest first: one line a task while they fit, then the rest as a count.
  const earlier = [...new Set(tasks.filter((t) => t.round !== now).map((t) => t.round))].sort((x, y) => y - x);
  if (unlisted) lines.push(text('room.board_unlisted', { count: String(unlisted), numbers: `#${all.at(-1)!.n}–#${all[current.length]!.n}` }));
  if (earlier.length) lines.push(text('room.board_earlier'));
  let used = lines.join('\n').length + tail.length + 1;
  const folded: number[] = [];
  for (const r of earlier) {
    const of = tasks.filter((t) => t.round === r).sort((x, y) => y.n - x.n);
    const block = [text('room.board_round', { n: String(r) }), ...of.map(lineOf)].join('\n');
    if (!folded.length && used + block.length + 1 <= max - 120) {
      lines.push(block);
      used += block.length + 1;
    } else folded.push(r);
  }
  if (folded.length) {
    const count = tasks.filter((t) => folded.includes(t.round)).length;
    lines.push(text('room.board_folded', { rounds: folded.length === 1 ? String(folded[0]) : `${Math.min(...folded)}–${Math.max(...folded)}`, count: String(count) }));
  }
  lines.push(tail);
  return lines.join('\n');
}

// Those tasks whole: their answers and comments, within `max` (shared); an answer from `from` on, when given.
export function boardTasks(b: Board, ns: number[], from = 0, max = TASK_MAX): { text: string; missing: number[] } {
  const found = ns.flatMap((n) => b.tasks.filter((t) => t.n === n));
  const missing = ns.filter((n) => !found.some((t) => t.n === n));
  const share = Math.floor(max / Math.max(1, found.length));
  const blocks = found.map((t) => {
    const lines = [lineOf(t), text('room.board_task_round', { n: String(t.round) })];
    if (t.reason) lines.push(text('room.board_reason', { reason: agentWrote(t.reason) }) + (t.proposal ? ` ${text('room.board_proposal', { proposal: agentWrote(t.proposal) })}` : ''));
    const comments = t.comments.map((c) => text('room.board_comment', { by: c.byName, text: c.by === 'moderator' || c.by === 'user' ? cut(c.text, COMMENT_MAX) : agentWrote(cut(c.text, COMMENT_MAX)) }));
    const room = Math.max(400, share - [...lines, ...comments].join('\n').length - 200);
    if (t.answer !== undefined) {
      const start = Math.min(Math.max(0, from), t.answer.length);
      const part = t.answer.slice(start, start + room);
      const end = start + part.length;
      lines.push(text('room.board_answer', { length: String(t.answer.length), from: start ? text('room.board_answer_from', { from: String(start) }) : '' }), agentWrote(part));
      if (end < t.answer.length) lines.push(text('room.board_answer_cut', { shown: String(end), total: String(t.answer.length), n: String(t.n) }));
    }
    return [...lines, ...comments].join('\n');
  });
  return { text: blocks.join('\n\n'), missing };
}

// The task numbers asked: "#5", 5, "5, 6 and #7", or a list of them.
export function taskNumbers(v: unknown): number[] | undefined {
  const parts = Array.isArray(v) ? v : typeof v === 'number' ? [v] : typeof v === 'string' ? v.match(/\d+/g) ?? [] : [];
  const ns = [...new Set(parts.map((p) => Number(String(p).replace(/^#/, ''))).filter((n) => Number.isInteger(n) && n > 0))];
  return ns.length ? ns : undefined;
}
