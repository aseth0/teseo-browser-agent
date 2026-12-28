// Who writes to whom in a room: the user naming agents in the channel (@name), the moderator giving a task
// (room.assign), an agent naming another in its answer (a hand-over). Each is a task on the board, for the page to
// give to its agent (manager/room-tasks), and here is what that agent is then told: what was written to it, and
// what was said in the channel that it has not seen. What another agent wrote reaches it as data.
import { text } from '../core/model-texts';
import type { AgentProfile } from '../agents/profiles';
import { briefShown, type Brief } from '../agents/brief';
import type { PanelMessage } from '../manager/protocol';
import { collapseSpaces, ellipsis, escapeRegExp } from '../core/util';
import { MODERATOR, USER, currentRound, mentionsIn, nextNumber, taskOfAgent, withEvent, type Board, type RoomTask } from './board';
import { agentWrote } from './board-view';
import { afterNames } from './after';
import { answersOf } from './answers';
import { withComment, type Commented } from './comments';
import { agentLine } from './moderator';
import type { Room, RoomLimits } from './store';

const CHANNEL_MAX = 4000; // characters of the channel told an agent, the latest that fit
const LINE_MAX = 1500; // of one message in it
const ASKED_MAX = 8000; // of what another agent wrote to it: the rest is on the board
const TITLE_MAX = 120;

type Named = Pick<AgentProfile, 'id' | 'name'>;
interface Ask {
  by: string;
  byName: string;
  agent: Named;
  brief: Brief;
  round: number;
  url?: string;
  title?: string;
  after?: number[];
}

// A task for that agent. One of its that was blocked is left there: this is what it goes on with.
export function withAsk(b: Board, { by, byName, agent, brief, round, url, title, after }: Ask, now = Date.now()): { board: Board; task: RoomTask } {
  const task: RoomTask = {
    n: nextNumber(b), round, agentId: agent.id, agentName: agent.name, title: title ?? brief.task, brief, by, byName, ...(url && { url }), ...(after?.length && { after }), state: 'pending',
    comments: [], reassigned: 0, replies: 0, createdAt: now, updatedAt: now,
  };
  const tasks = b.tasks.map((t) => (t.agentId === agent.id && t.state === 'blocked' ? { ...t, state: 'stopped' as const, updatedAt: now } : t));
  return { board: { ...b, tasks: [...tasks, task] }, task };
}

// What it is asked, for its title: what follows its @name up to the next one, else all that was written.
export function titleFor(said: string, name: string, others: readonly Named[]): string {
  const after = new RegExp(`(?:^|[^\\w@])@${escapeRegExp(name)}(?![\\w])[\\s,:;.—-]*(.*)`, 'i').exec(said)?.[1] ?? '';
  const next = others.flatMap((o) => { const i = after.toLowerCase().indexOf(`@${o.name.toLowerCase()}`); return i >= 0 ? [i] : []; });
  const own = collapseSpaces(next.length ? after.slice(0, Math.min(...next)) : after).trim();
  return ellipsis(own || collapseSpaces(said).trim(), TITLE_MAX);
}

// Whether what the user wrote names an agent of the room: it goes to it, not to the moderator.
export const namesAgent = (said: string, members: readonly Named[]) => mentionsIn(said, members).some((id) => id !== MODERATOR);

// The user wrote in the channel naming agents of the room: a task for each, in a round of its own. None named: the
// board as it was (the message is the moderator's).
export function withUserAsk(b: Board, said: string, members: readonly Named[], now = Date.now()): Board | undefined {
  const named = members.filter((a) => mentionsIn(said, members).includes(a.id));
  if (!named.length) return undefined;
  const round = currentRound(b) + 1;
  const opened: Board = { ...b, rounds: [...b.rounds, { n: round, userMessage: said, at: now, direct: true }] };
  return named.reduce((x, agent) => withAsk(x, { by: USER, byName: 'You', agent, brief: { task: said }, round, title: titleFor(said, agent.name, members) }, now).board, opened);
}

// Whether an agent may still hand over in that round: as many times as the room allows since the user last wrote in
// it (its message, or a comment on one of its tasks).
export function handOversLeft(b: Board, round: number, most: number): boolean {
  const of = b.tasks.filter((t) => t.round === round);
  const since = Math.max(b.rounds.find((r) => r.n === round)?.at ?? 0, ...of.flatMap((t) => t.comments.flatMap((c) => (c.by === USER ? [c.at] : []))));
  return of.filter((t) => t.by && t.by !== USER && t.by !== MODERATOR && t.createdAt >= since).length < most;
}

// The board once agents answered (`was`: before): each agent an answer names goes on, as many times as may be.
export function withHandOvers(was: Board, b: Board, members: readonly Named[], most: number, now = Date.now()): Board {
  let next = b;
  for (const t of b.tasks) {
    const before = was.tasks.find((x) => x.n === t.n);
    if (t.state !== 'done' || !t.answer || !t.answeredAt || (before?.answeredAt === t.answeredAt && before.answer === t.answer)) continue;
    // One that already waits for this answer starts by itself.
    const waits = (id: string) => b.tasks.some((x) => x.agentId === id && x.state === 'pending' && x.after?.includes(t.n));
    const named = members.filter((a) => a.id !== t.agentId && mentionsIn(t.answer!, members).includes(a.id) && !waits(a.id));
    for (const agent of named)
      next = handOversLeft(next, t.round, most)
        ? withAsk(next, { by: t.agentId, byName: t.agentName, agent, brief: { task: t.answer }, round: t.round, title: titleFor(t.answer, agent.name, members) }, now).board
        : withEvent(next, { kind: 'handovers', n: t.n, by: agent.name }, now);
  }
  return next;
}

// A comment on task n (rooms/comments), and an agent it names that has done nothing in the room yet, with no task to
// take up again, asked for the first time: by an agent, as many times as it may hand over.
export function withSaid(b: Board, n: number, by: Named, said: string, members: readonly Named[], limits: RoomLimits, now = Date.now()): Commented | undefined {
  const c = withComment(b, n, by, said, members, limits.replies, now);
  if (!c) return undefined;
  const { round } = b.tasks.find((t) => t.n === n)!;
  const first = members.filter((a) => a.id !== by.id && c.comment.mentions.includes(a.id) && !taskOfAgent(b, a.id));
  const board = first.reduce(
    (x, agent) => by.id === USER || handOversLeft(x, round, limits.handovers)
      ? withAsk(x, { by: by.id, byName: by.name, agent, brief: { task: said }, round, title: titleFor(said, agent.name, members) }, now).board
      : withEvent(x, { kind: 'handovers', n, by: agent.name }, now),
    c.board,
  );
  return { ...c, board };
}

// What was said in the channel that the agent of task `t` does not know, the latest that fit: all of it, or (`goesOn`,
// in the session it has) what came since it was last given a task, but its own answers. What was written to it,
// for this task or another of its, goes apart. The answers it waited for are always there.
function channelText(b: Board, t: RoomTask, goesOn: boolean): string {
  const its = b.tasks.filter((x) => x.agentId === t.agentId);
  const since = goesOn ? Math.max(0, ...its.flatMap((x) => (x.n !== t.n && x.begunAt) || [])) : 0;
  const users = b.rounds.flatMap((r) => (r.at > since && !its.some((x) => x.by === USER && x.round === r.n) ? [{ at: r.at, from: 'The user', text: r.userMessage }] : []));
  const agents = b.tasks.flatMap((x) => answersOf(x).flatMap((a) =>
    a.first && t.after?.includes(x.n) ? [{ at: a.at, from: a.byName, text: agentWrote(ellipsis(a.text, LINE_MAX, { total: true })), kept: true }]
    : a.first && a.at > since && !(goesOn && a.by === t.agentId) && !its.some((o) => o.by === a.by && o.brief.task === a.text) ? [{ at: a.at, from: a.byName, text: agentWrote(ellipsis(a.text, LINE_MAX, { total: true })) }] : []));
  return linesOf([...users, ...agents]);
}

// All that was said in the channel, the latest that fits: for an agent asked apart from its session (rooms/poll).
export const channelSaid = (b: Board): string =>
  linesOf([
    ...b.rounds.map((r) => ({ at: r.at, from: 'The user', text: r.userMessage })),
    ...b.tasks.flatMap((x) => answersOf(x).flatMap((a) => (a.first ? [{ at: a.at, from: a.byName, text: agentWrote(ellipsis(a.text, LINE_MAX, { total: true })) }] : []))),
  ]);

function linesOf(said: { at: number; from: string; text: string; kept?: boolean }[]): string {
  const lines: string[] = [];
  let left = CHANNEL_MAX;
  for (const m of [...said].sort((x, y) => y.at - x.at)) {
    const line = text('room.channel_line', { from: m.from, text: m.from === 'The user' ? ellipsis(m.text, LINE_MAX, { total: true }) : m.text });
    left -= line.length + 1;
    if (left < 0 && !m.kept) continue;
    lines.unshift(line);
  }
  return lines.join('\n') || text('room.channel_none');
}

// What the agent of task `t` is told as it starts it: its first message in the room, or (`goesOn`) the next one in
// the session it has. `url`: the page it is given, when no tab was opened at it.
export function askText(b: Board, t: RoomTask, room: Room, members: readonly AgentProfile[], goesOn: boolean, url?: string): PanelMessage {
  const by = t.by ?? MODERATOR;
  const fromAgent = by !== USER && by !== MODERATOR;
  const said = fromAgent ? text('room.channel_from_agent', { text: agentWrote(ellipsis(t.brief.task, ASKED_MAX, { total: true })) }) : briefShown(t.brief);
  const asked = `${url ? `${said}\n${url}` : said}${t.after?.length ? `\n\n${text('room.after', { after: afterNames(b, t) })}` : ''}`;
  const vars = { from: by === USER ? 'The user' : by === MODERATOR ? 'The moderator' : (t.byName ?? by), message: asked, channel: channelText(b, t, goesOn) };
  const others = members.filter((a) => a.id !== t.agentId);
  return {
    text: goesOn ? text('room.channel_message', vars) : text('room.channel_intro', { ...vars, agent: t.agentName, room: room.name, agent_list: others.map(agentLine).join('\n') || text('room.board_none') }),
    shown: fromAgent ? `${t.byName ?? by}: ${t.brief.task}` : briefShown(t.brief),
    title: t.title,
  };
}
