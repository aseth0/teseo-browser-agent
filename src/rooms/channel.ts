// A room as a channel: one timeline of what the user, the moderator and the agents said, worked out of the
// moderator's conversation (as its chat tells it) and the room's board. Only for the user to see: nothing of it
// reaches a model. In the channel: the user's messages (those that name an agent are on the board alone), each with the
// tasks it gave (rooms/chips), each agent's first answer on a task, and what stopped one. What the moderator writes shows only
// for a turn in which it picked nobody. In a task's thread: its comments and later answers.
import { shownText } from '../core/messages';
import { stripMarks } from '../core/model-texts';
import type { Message, Part, Votes } from '../core/types';
import { isObject } from '../core/util';
import { MODERATOR, USER, type Board, type RoomAnswer, type RoomEventKind, type RoomTask } from './board';
import { MODERATOR_NAME } from './moderator';
import { ROOM_ASSIGN } from './tools';
import { answersOf } from './answers';

export interface ChannelPost {
  id: string;
  at: number; // 0: not known
  by: string; // USER, MODERATOR or an agent's id
  name: string;
  text: string;
  tasks?: number[]; // the user's: the tasks given for it, by the moderator and then by one agent to another
  votes?: Votes; // the user's: which agents would answer it
  turn?: { from: number; to: number }; // the user's: where the moderator's turns for it are in its conversation
  task?: number; // an agent's: the task it is on, whose thread it opens
  answer?: number; // an answer of that task's own agent: which one (rooms/answers), to show what it did for it
  event?: Extract<RoomEventKind, 'declined' | 'blocked' | 'failed' | 'stopped' | 'hung' | 'handovers' | 'unmet'>; // why its agent goes no further
}

type ToolCall = Extract<Part, { type: 'tool_call' }>;
const isCall = (p: Part): p is ToolCall => p.type === 'tool_call';
const named = (p: ToolCall) => p.name.replace('__', '.');

// The task a call of the moderator's gave: the number its result says, else the task of that agent and title.
function taskGiven(call: ToolCall, results: ReadonlyMap<string, string>, tasks: RoomTask[]): number | undefined {
  const args = isObject(call.args) ? call.args : {};
  if (named(call) !== ROOM_ASSIGN) return undefined;
  const said = results.get(call.id);
  if (said === undefined) return undefined; // still running, or it could not
  const n = Number(/#(\d+)/.exec(said)?.[1]);
  return (tasks.find((t) => t.n === n) ?? tasks.find((t) => t.title === String(args.task ?? '').trim()))?.n;
}

const typed = (m: Message) => m.parts.flatMap((p) => (p.type === 'text' && !p.context ? [shownText(p)] : [])).filter(Boolean).join('\n').trim();
const isNotice = (m: Message) => m.parts.some((p) => p.type === 'text' && p.from === 'panel');

// The moderator's conversation as posts, in order: a turn's time is its first phase's, or `startedAt` while it
// goes; what came in it, when its call ended. One with no time known has the one before's. The turn still going
// (`working`) says nothing yet. What the moderator gives as it is woken after (a decline) is still for that message.
function conversationPosts(messages: Message[], board: Board, startedAt: number | undefined, working: boolean): ChannelPost[] {
  const results = new Map(messages.flatMap((m) => m.parts.flatMap((p) => (p.type === 'tool_result' && !p.isError ? [[p.toolCallId, p.content] as const] : []))));
  const last = messages.findLastIndex((m) => m.role === 'user');
  const out: ChannelPost[] = [];
  let at = 0;
  let turnAt = 0;
  let turn: { said: ChannelPost[]; gave: boolean } = { said: [], gave: false };
  let asked: ChannelPost | undefined; // the user's message those turns are for
  const endTurn = (going = false) => {
    if (!turn.gave && !going) out.push(...turn.said);
    turn = { said: [], gave: false };
  };
  messages.forEach((m, i) => {
    if (m.role === 'user') {
      endTurn();
      turnAt = m.phases?.[0]?.at ?? (i === last ? startedAt : undefined) ?? at;
      at = Math.max(at, turnAt);
      const text = isNotice(m) ? '' : typed(m);
      if (text) {
        if (asked?.turn) asked.turn.to = i;
        const votes = m.parts.find((p) => p.type === 'text' && p.votes);
        asked = { id: `m${i}`, at, by: USER, name: 'You', text, tasks: [], turn: { from: i, to: messages.length }, ...(votes?.type === 'text' && { votes: votes.votes }) };
        out.push(asked);
      }
      return;
    }
    if (m.role !== 'assistant') return;
    at = Math.max(at, turnAt + (m.meta?.sinceStartMs ?? 0));
    const text = m.parts.flatMap((p) => (p.type === 'text' && !p.context ? [p.text] : [])).join('\n').trim();
    const gave = m.parts.filter(isCall).flatMap((c) => taskGiven(c, results, board.tasks) ?? []);
    if (gave.length) {
      turn.gave = true;
      asked?.tasks!.push(...gave);
    }
    if (text) turn.said.push({ id: `m${i}`, at, by: MODERATOR, name: MODERATOR_NAME, text });
  });
  endTurn(working);
  return out;
}

const answerPost = (t: RoomTask, a: RoomAnswer, i: number): ChannelPost => ({ id: `t${t.n}a${i}`, at: a.at, by: a.by, name: a.byName, text: stripMarks(a.text).trim(), task: t.n, ...(a.by === t.agentId && { answer: i }) });

// What an agent handed over is for the message its own task was for: the last one of that round before it (the same
// message written twice in a row is one round).
function withHandedOver(said: ChannelPost[], board: Board): void {
  const given = new Set(said.flatMap((p) => p.tasks ?? []));
  const roundOf = (n: number) => board.tasks.find((t) => t.n === n)?.round;
  const of = said.filter((p) => p.tasks?.length).map((p) => ({ p, round: roundOf(p.tasks![0]!) }));
  for (const t of board.tasks) {
    if (given.has(t.n)) continue;
    const own = of.filter((x) => x.round === t.round);
    (own.findLast((x) => x.p.at <= t.createdAt) ?? own[0])?.p.tasks!.push(t.n);
  }
}

const SHOWN_EVENTS = ['declined', 'blocked', 'failed', 'stopped', 'hung', 'handovers', 'unmet'] as const;

export function channelOf(board: Board, messages: Message[], startedAt?: number, working = false): ChannelPost[] {
  const said = conversationPosts(messages, board, startedAt, working);
  const answers = board.tasks.flatMap((t) => answersOf(t).flatMap((a, i) => (a.first ? [answerPost(t, a, i)] : [])));
  const events = board.events.flatMap((e): ChannelPost[] => {
    const event = SHOWN_EVENTS.find((k) => k === e.kind);
    const t = board.tasks.find((x) => x.n === e.n);
    return event && t ? [{ id: e.id, at: e.at, by: t.agentId, name: e.by ?? t.agentName, text: stripMarks(e.text ?? '').trim(), task: e.n, event }] : [];
  });
  const asked = board.rounds.flatMap((r): ChannelPost[] => (r.direct ? [{ id: `r${r.n}`, at: r.at, by: USER, name: 'You', text: r.userMessage, tasks: board.tasks.filter((t) => t.round === r.n).map((t) => t.n) }] : []));
  withHandedOver(said, board);
  // The conversation keeps its own order; the rest goes in by its time.
  const others = [...asked, ...answers, ...events].sort((a, b) => a.at - b.at);
  const out: ChannelPost[] = [];
  for (const p of said) {
    while (others.length && others[0]!.at < p.at) out.push(others.shift()!);
    out.push(p);
  }
  return [...out, ...others];
}

// What its agent did for a task's first answer: of its session, one for all it is asked in the room, the turns from
// when it was given the task to that answer (one still going, with no time yet: of a task not answered). For a later
// one (`answer`, its place in rooms/answers), the turn it ended: others may be of other tasks. A task of an earlier
// build has a session of its own.
export function messagesOf(t: RoomTask, messages: Message[], answer?: number): Message[] {
  const answers = answersOf(t);
  const later = answer === undefined || answers[answer]?.first ? undefined : answers[answer];
  if (later) {
    const from = messages.findLastIndex((m) => m.role === 'user' && (m.phases?.[0]?.at ?? Infinity) <= later.at);
    if (from < 0) return [];
    const next = messages.findIndex((m, i) => i > from && m.role === 'user');
    return messages.slice(from, next < 0 ? undefined : next);
  }
  if (t.begunAt === undefined) return messages;
  const until = answers.find((a) => a.first)?.at ?? Infinity;
  let own = false;
  return messages.filter((m) => {
    if (m.role === 'user') {
      const at = m.phases?.[0]?.at ?? Infinity;
      own = at >= t.begunAt! && at <= until;
    }
    return own;
  });
}

// What was said under a task, by time: its comments and the answers after each agent's first.
export function threadOf(t: RoomTask): ChannelPost[] {
  const later = answersOf(t).flatMap((a, i) => (a.first ? [] : [answerPost(t, a, i)]));
  const comments = t.comments.map((c): ChannelPost => ({ id: c.id, at: c.at, by: c.by, name: c.by === USER ? 'You' : c.byName, text: stripMarks(c.text).trim(), task: t.n }));
  return [...comments, ...later].sort((a, b) => a.at - b.at);
}
