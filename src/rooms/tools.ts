// The tools of a room's moderator and of its agents: they change the room's board (rooms/board) and nothing else.
// The Agents Panel's page that has the room runs what the board asks and writes back how each task goes.
// room.assign gives an agent a task, room.board reads the board: the moderator's. An agent reads it too, comments,
// declines its task or says it is blocked. Only a room offers them; as Settings → Tools lists them (their
// descriptions editable there), they say the room is not open.
import type { JSONSchema, Tool, ToolResult } from '../core/types';
import { text } from '../core/model-texts';
import { fields, optString } from '../tools/define';
import type { AgentProfile } from '../agents/profiles';
import { BRIEF_PROPERTIES, TASK_PROPERTY, briefDetails, briefOf } from '../agents/brief';
import { MODERATOR, answersKept, changeBoard, currentRound, loadBoard, roundFor, taskLabel, taskNow, taskNumber, withEvent, withTask, type Board, type RoomTask } from './board';
import { withReplacement } from './after';
import { withAsk, withSaid } from './ask';
import type { Room } from './store';
import { MODERATOR_NAME } from './moderator';
import { ownOpen } from './comments';
import { boardSummary, boardTasks, taskNumbers } from './board-view';

export const ROOM_ASSIGN = 'room.assign';
export const ROOM_BOARD = 'room.board';
export const ROOM_COMMENT = 'room.comment';
export const ROOM_DECLINE = 'room.decline';
export const ROOM_BLOCKED = 'room.blocked';
export const MODERATOR_TOOLS = [ROOM_ASSIGN, ROOM_BOARD];
export const AGENT_TOOLS = [ROOM_BOARD, ROOM_COMMENT, ROOM_DECLINE, ROOM_BLOCKED];
export const ROOM_TOOLS = [...MODERATOR_TOOLS, ROOM_COMMENT, ROOM_DECLINE, ROOM_BLOCKED];

const ASSIGN_DESCRIPTION =
  'Gives one agent of the room a task and starts it on a tab of its own, at url (none: a new tab). It sees nothing of this ' +
  'conversation: put in task and context everything it needs. Returns at once. Its answer goes to the channel; you are told only if it declines.';
const BOARD_DESCRIPTION =
  'Returns the board: the current round\'s tasks first (number, agent, state, title, and a short excerpt of each answer or reason), then earlier rounds in short. ' +
  'With number (as #3, or several, as "#3, #5"), those tasks whole: answer and comments; from reads an answer on from a character.';
const COMMENT_DESCRIPTION =
  "Comments on a task on the board, yours or another's: everyone in the room and the user see it. @name an agent to reach it between two of its " +
  'steps (one that finished takes its task up again). At most {max} agent replies per task.';
const DECLINE_DESCRIPTION =
  'Declines your task because it is not yours to do. Say why and, if you can, which agent should do it or what task to make instead. Your turn ends; another agent is looked for.';
const BLOCKED_DESCRIPTION = 'Says you cannot go on without the user, and why. Your turn ends; the user sees it in the channel.';

const assignSchema = (names: string[]): JSONSchema => ({
  type: 'object',
  properties: {
    agent: { type: 'string', enum: names, description: "The agent's name, one of the room's." },
    task: TASK_PROPERTY,
    url: { type: 'string', description: 'The page its tab opens at (http or https); none: a new tab.' },
    after: { type: 'array', items: { type: 'string', enum: names }, description: 'Optional. Names of agents you already gave a task for this message: this one starts once they have answered, and sees their answers.' },
    ...BRIEF_PROPERTIES,
  },
  required: ['agent', 'task'],
});
const BOARD_SCHEMA: JSONSchema = {
  type: 'object',
  properties: {
    number: { type: 'string', description: 'Optional. A task by its number (as #3), or several (as "#3, #5"): each whole, its answer and comments.' },
    from: { type: 'number', description: 'Optional, with number: read its answer from this character on (where the last read was cut).' },
  },
};
const COMMENT_SCHEMA: JSONSchema = {
  type: 'object',
  properties: { number: { type: 'string', description: 'The task it is on, by its number (as #3): yours or another\'s.' }, text: { type: 'string', description: 'The comment. @name an agent to reach it.' } },
  required: ['number', 'text'],
};
const DECLINE_SCHEMA: JSONSchema = {
  type: 'object',
  properties: { reason: { type: 'string', description: 'Why it is not yours to do.' }, proposal: { type: 'string', description: 'Optional. Which agent should do it, or what task to make instead.' } },
  required: ['reason'],
};
const BLOCKED_SCHEMA: JSONSchema = { type: 'object', properties: { reason: { type: 'string', description: 'What you need, and from whom.' } }, required: ['reason'] };

// Agents' names as the model gives them: a list, or one string with commas.
const namesIn = (v: unknown): string[] =>
  [...new Set((Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []).flatMap((n) => (typeof n === 'string' && n.trim() ? [n.trim()] : [])))];

const closed = async (): Promise<ToolResult> => ({ type: 'text', text: 'No room is open here: these tools are for the moderator of a room in the Agents Panel.', isError: true });
const error = (t: string): ToolResult => ({ type: 'text', text: t, isError: true });
const ok = (t: string): ToolResult => ({ type: 'text', text: t });

const ASSIGN_TOOL: Tool = { name: ROOM_ASSIGN, description: ASSIGN_DESCRIPTION, inputSchema: assignSchema([]), source: 'agent', effect: 'read', run: closed };
const BOARD_TOOL: Tool = { name: ROOM_BOARD, description: BOARD_DESCRIPTION, inputSchema: BOARD_SCHEMA, source: 'agent', effect: 'read', run: closed };
const COMMENT_TOOL: Tool = { name: ROOM_COMMENT, description: COMMENT_DESCRIPTION, inputSchema: COMMENT_SCHEMA, source: 'agent', effect: 'read', run: closed };
const DECLINE_TOOL: Tool = { name: ROOM_DECLINE, description: DECLINE_DESCRIPTION, inputSchema: DECLINE_SCHEMA, source: 'agent', effect: 'read', run: closed };
const BLOCKED_TOOL: Tool = { name: ROOM_BLOCKED, description: BLOCKED_DESCRIPTION, inputSchema: BLOCKED_SCHEMA, source: 'agent', effect: 'read', run: closed };
export const roomTools = (): Tool[] => [ASSIGN_TOOL, BOARD_TOOL, COMMENT_TOOL, DECLINE_TOOL, BLOCKED_TOOL];

// Task n given to an agent (another, or the same again): it waits for that one to start it.
export function withGivenTo(board: Board, n: number, agent: Pick<AgentProfile, 'id' | 'name'>, now = Date.now()): Board {
  return withTask(board, n, (x) => {
    const { row: _row, answer: _answer, answeredAt: _answeredAt, conversationId, reason: _reason, proposal: _proposal, wake: _wake, begunAt: _begunAt, ...kept } = x;
    const moved = agent.id !== x.agentId;
    // Its session stays known: the same agent goes on with it.
    return { ...kept, ...answersKept(x), ...(!moved && conversationId && { conversationId }), updatedAt: now, agentId: agent.id, agentName: agent.name, reassigned: x.reassigned + (moved ? 1 : 0), state: 'pending' };
  });
}

export interface RoomToolsScope {
  room: Room;
  agents: AgentProfile[]; // the room's (rooms/moderator roomAgents)
  userMessage?: string; // what the user wrote to it, that its tasks are for (none: it was woken, for the round now)
}

// The tools for one turn of the room's moderator.
export function roomToolsFor({ room, agents, userMessage }: RoomToolsScope): Tool[] {
  const names = agents.map((a) => a.name);
  const agentNamed = (v: unknown) => agents.find((a) => a.name === optString(v));
  const notInRoom = (v: unknown) => error(text('error.agent_not_askable', { agent_name: String(v), agents: names.join(', ') || 'none' }));
  const now = () => Date.now();
  return [
    {
      ...ASSIGN_TOOL,
      inputSchema: assignSchema(names),
      describe: async (args) => {
        const f = fields(args);
        const brief = briefOf(args);
        const after = namesIn(f.after);
        return { summary: `Give ${String(f.agent)} a task`, url: undefined, details: [{ label: 'Task', value: String(f.task ?? '') }, ...(after.length ? [{ label: 'After', value: after.join(', ') }] : []), ...(brief ? briefDetails(brief) : [])] };
      },
      run: async (args) => {
        const f = fields(args);
        const agent = agentNamed(f.agent);
        if (!agent) return notInRoom(f.agent);
        const brief = briefOf(args);
        if (!brief) return error(text('error.agent_no_task'));
        const url = optString(f.url)?.trim();
        if (url && !/^https?:\/\//i.test(url)) return error(text('error.agent_bad_url'));
        const after = namesIn(f.after);
        const unknown = after.find((name) => !agentNamed(name));
        if (unknown !== undefined) return notInRoom(unknown);
        if (after.includes(agent.name)) return error(`${agent.name} cannot go after itself.`);
        const given = await changeBoard<{ task?: RoomTask; without?: string }>(room.id, (before) => {
          const { board, round } = userMessage === undefined ? { board: before, round: currentRound(before) } : roundFor(before, userMessage, now());
          const ofThose = after.map((name) => board.tasks.findLast((t) => t.agentName === name && t.round === round && t.state !== 'cancelled'));
          const without = after.find((_, i) => !ofThose[i]);
          if (without !== undefined) return { board: before, result: { without } };
          const asked = withAsk(board, { by: MODERATOR, byName: MODERATOR_NAME, agent, brief, round, url, after: ofThose.map((t) => t!.n) }, now());
          // Woken: this is for who declined.
          return { board: userMessage === undefined ? withReplacement(asked.board, asked.task.n) : asked.board, result: { task: asked.task } };
        });
        if (!given.task) return error(`${given.without} has no task for this message: give it one first, then this one.`);
        const vars = { task: taskLabel(given.task), agent: agent.name };
        return ok(after.length ? text('result.room_assigned_after', { ...vars, after: after.join(', ') }) : text('result.room_assigned', vars));
      },
    },
    { ...BOARD_TOOL, run: (args) => readBoard(room.id, args) },
  ];
}

// The text of a message as the user wrote it: what the moderator's turn is for.
export const userTextOf = (m: { role: string; parts: { type: string; text?: string; shown?: string; context?: unknown; from?: unknown }[] } | undefined): string =>
  m?.role === 'user' ? m.parts.flatMap((p) => (p.type === 'text' && !p.context && !p.from ? [p.shown ?? p.text ?? ''] : [])).join('\n').trim() : '';

// A comment on the board, and whom it reaches (rooms/comments): what the tool answers.
async function comment(room: Room, agents: readonly AgentProfile[], n: number | undefined, asked: unknown, by: { id: string; name: string }, said: string): Promise<ToolResult> {
  const done = await changeBoard(room.id, (board) => {
    const c = n === undefined ? undefined : withSaid(board, n, by, said, agents, room.limits);
    return { board: c?.board ?? board, result: c };
  });
  if (!done) return error(`No task ${typeof asked === 'string' && asked.startsWith('#') ? asked : `#${String(asked)}`} on the board. Read it with room__board.`);
  const on = done.board.tasks.find((t) => t.n === n)!;
  const capped = done.capped.map((t) => text('error.room_reply_cap', { task: taskLabel(t), max: String(room.limits.replies), agent: t.agentName }));
  return ok([text('result.room_commented', { task: taskLabel(on) }), ...capped].join('\n'));
}

// The board as the moderator and the room's agents read it (rooms/board-view): with no task asked, in short and
// bounded; with tasks, those whole.
async function readBoard(roomId: string, args: unknown): Promise<ToolResult> {
  const f = fields(args);
  const asked = taskNumbers(f.number ?? f.task ?? f.numbers ?? f.tasks);
  const board = await loadBoard(roomId);
  if (!asked) return ok(boardSummary(board));
  const from = typeof f.from === 'number' ? f.from : Number(f.from ?? 0) || 0;
  const read = boardTasks(board, asked, from);
  if (!read.text) return error(`No task ${read.missing.map((n) => `#${n}`).join(', ')} on the board. Its tasks: ${board.tasks.map((t) => `#${t.n}`).join(', ') || 'none'}.`);
  return ok(read.text + (read.missing.length ? `\n\nNo task ${read.missing.map((n) => `#${n}`).join(', ')} on the board.` : ''));
}

export interface AgentToolsScope {
  room: Room;
  agent: AgentProfile; // the agent running
  agents: AgentProfile[]; // the room's, for the @names
}

// The tools of an agent of a room, at work on its task.
export function roomAgentToolsFor({ room, agent, agents }: AgentToolsScope): Tool[] {
  const own = (state: 'declined' | 'blocked', reason: string, proposal?: string) =>
    changeBoard<ToolResult>(room.id, (board) => {
      const t = ownOpen(board, taskNow(board, agent.id)?.n, agent.id);
      if (!t) return { board, result: error('Your task is no longer yours to change.') };
      const task = t.n;
      const changed = withTask(board, task, (x) => ({ ...x, state, reason, ...(proposal ? { proposal } : { proposal: undefined }), updatedAt: Date.now() }));
      const next = withEvent(changed, { kind: state, n: task, by: agent.name, text: reason });
      return { board: next, result: ok(JSON.stringify({ task: `#${task}`, state })) };
    });
  return [
    {
      ...BOARD_TOOL,
      ownText: true,
      description: text('room.board_agent'),
      run: (args) => readBoard(room.id, args),
    },
    {
      ...COMMENT_TOOL,
      fillDescription: (d: string) => d.replaceAll('{max}', String(room.limits.replies)),
      run: async (args) => {
        const f = fields(args);
        const said = optString(f.text)?.trim();
        if (!said) return error('Say what to comment (text).');
        return comment(room, agents, taskNumber(f.number), f.number, { id: agent.id, name: agent.name }, said);
      },
    },
    {
      ...DECLINE_TOOL,
      run: async (args) => {
        const f = fields(args);
        const reason = optString(f.reason)?.trim();
        if (!reason) return error('Say why it is not yours to do (reason).');
        return own('declined', reason, optString(f.proposal)?.trim() || undefined);
      },
    },
    {
      ...BLOCKED_TOOL,
      run: async (args) => {
        const reason = optString(fields(args).reason)?.trim();
        if (!reason) return error('Say what you need, and from whom (reason).');
        return own('blocked', reason);
      },
    },
  ];
}
