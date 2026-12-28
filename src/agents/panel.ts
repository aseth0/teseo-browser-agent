// The tools that start agents working in parallel: in the Agents Panel, for the chats the user starts
// there, and in the background of any other chat (StartPlace, below). Never for the agents those start: one
// level only, as an orchestrator and its workers. agent.start starts an agent that "Can be asked" in a
// new row of the panel, with a task and no page (a tab of its own opens once it uses a tool that works on
// one), and returns at once; agent.wait waits for those
// agents' answers; agent.send gives one of them another message. The background runs them; the panel's
// page (entrypoints/manager) makes the rows, says how they are and hands the messages over
// (core/protocol PANEL_START, PANEL_ROWS, PANEL_SEND). What an agent answers comes back as untrusted content.
import type { JSONSchema, Tool, ToolResult } from '../core/types';
import type { AgentProfile } from './profiles';
import { markValue, stripMarks, text } from '../core/model-texts';
import { toWireName } from '../core/tool-registry';
import { fields, optString } from '../tools/define';
import type { PanelMessage, PanelRow } from '../manager/protocol';
import { ASK_TOOL } from './ask';
import { BRIEF_PROPERTIES, briefDetails, briefOf, briefShown, briefText, TASK_PROPERTY } from './brief';

export const AGENT_START = 'agent.start';
export const AGENT_WAIT = 'agent.wait';
export const AGENT_SEND = 'agent.send';
export const PANEL_TOOLS = [AGENT_START, AGENT_WAIT, AGENT_SEND];
const AGENT_LIST = '{agent_list}';

export const WAIT_DEFAULT_S = 300;
export const WAIT_MAX_S = 1800;

const START_DESCRIPTION =
  'Starts another agent in a new row of the Agents Panel, with a task. It starts with no page: if its task needs one, give its ' +
  'address in the task and it opens a tab of its own. It works on its own and in ' +
  'parallel, and does not see this conversation: put in the task and context everything it needs. Returns its row at once: go on ' +
  'with your own work; you will be told when it finishes, fails or needs the user. Call agent__wait only when you can do nothing ' +
  'else until it answers; its answer ends with what it did and what it could not do or verify. Agents you may start:\n' +
  AGENT_LIST;
const WAIT_DESCRIPTION =
  "Waits until the agents you started have finished (any: until one has), or wait_seconds have passed, and returns each one's " +
  'state and its last answer. 0 only checks.';
const SEND_DESCRIPTION =
  'Sends a message to an agent you started, as its next message (once its current turn ends, if it is working). You will ' +
  'be told when it answers; call agent__wait only when you can do nothing else until then.';

// Where the agents started work: in rows of the Agents Panel (its page hosts them), or in the background
// of any other chat (its session hosts them: background/started-agents). Either way it starts with no page.
export type StartPlace = 'panel' | 'chat';

const startSchema = (names: string[]): JSONSchema => ({
  type: 'object',
  properties: {
    agent: { type: 'string', enum: names, description: "The agent's name, one of those listed." },
    task: TASK_PROPERTY,
    ...BRIEF_PROPERTIES,
  },
  required: ['agent', 'task'],
});
const WAIT_SCHEMA: JSONSchema = {
  type: 'object',
  properties: {
    rows: { type: 'array', items: { type: 'string' }, description: 'The rows to wait for, as agent__start named them; none: all you started.' },
    wait_seconds: { type: 'number', description: `How long to wait at most (default ${WAIT_DEFAULT_S}, at most ${WAIT_MAX_S}); 0 only checks.` },
    any: { type: 'boolean', description: 'true: returns as soon as one of those rows has finished, failed or needs the user (default false: once all have).' },
  },
};
const SEND_SCHEMA: JSONSchema = {
  type: 'object',
  properties: {
    row: { type: 'string', description: 'The row of the agent, as agent__start named it.' },
    message: { type: 'string', description: 'What to tell it, with every detail it needs.' },
  },
  required: ['row', 'message'],
};

const fillAgents = (description: string, callable: Pick<AgentProfile, 'name' | 'description'>[]) =>
  description.replace(AGENT_LIST, callable.map((a) => `- ${a.name}: ${a.description.trim() || '(no description)'}`).join('\n'));

const notHere = async (): Promise<ToolResult> => ({ type: 'text', text: text('error.agent_panel_closed'), isError: true });

// The tools as Settings → Tools lists them (their descriptions editable there), before a run fills them in.
const START_TOOL: Tool = { name: AGENT_START, description: START_DESCRIPTION, inputSchema: startSchema([]), source: 'agent', effect: 'read', alwaysAsk: true, run: notHere };
const WAIT_TOOL: Tool = { name: AGENT_WAIT, description: WAIT_DESCRIPTION, inputSchema: WAIT_SCHEMA, source: 'agent', effect: 'read', run: notHere };
const SEND_TOOL: Tool = { name: AGENT_SEND, description: SEND_DESCRIPTION, inputSchema: SEND_SCHEMA, source: 'agent', effect: 'read', run: notHere };
export const panelTools = (): Tool[] => [START_TOOL, WAIT_TOOL, SEND_TOOL];

// The tools a request offers. In a chat of the panel the user started, with an agent to start, the
// panel's in place of agent.ask (two ways to hand out work there, the model would pick either): `offered`
// true. In any other chat with an agent to start, both ('chat'): agent.ask for an answer needed now,
// agent.start for work that goes on in the background. None of the panel's otherwise (false).
export function withPanel<T extends { name: string }>(tools: T[], offered: boolean | 'chat'): T[] {
  if (offered === 'chat') return tools;
  return tools.filter((t) => (offered ? t.name !== ASK_TOOL : !PANEL_TOOLS.includes(t.name)));
}

// The same for a tool spec the views build (ui/request-parts toSpec): agent.start's description and enum filled.
export function panelSpec<T extends { name: string; description: string; inputSchema: JSONSchema }>(spec: T, callable: AgentProfile[], place: StartPlace = 'panel'): T {
  if (spec.name !== toWireName(AGENT_START)) return spec;
  const description = place === 'panel' ? fillAgents(spec.description, callable) : fillAgents(`${text('agent.start_chat_description')}\n${AGENT_LIST}`, callable);
  return { ...spec, description, inputSchema: startSchema(callable.map((a) => a.name)) };
}

// How the page is reached, from the background: each undefined when no page of the panel answered
// (none open, or none with that row).
export interface PanelPage {
  // callId: the agent.start call, under which the chat shows the run of the one started.
  start(req: { agent: AgentProfile; message: PanelMessage; max: number; callId?: string }): Promise<{ row: string } | { tooMany: number } | { failed: string } | undefined>;
  rows(rows?: string[]): Promise<PanelRow[] | undefined>;
  // stopped: it cannot go on (the panel was reloaded), by its title; byUser: the user stopped it.
  send(row: string, message: PanelMessage): Promise<{ when: 'now' | 'later' } | { noRow: string[] } | { stopped: string; byUser?: true } | undefined>;
}

const POLL_MS = 1500; // how often agent.wait asks the page again

const stateText = (r: PanelRow) =>
  r.state === 'working' ? text('result.agent_state_working', { step: String(r.step ?? 0), max_steps: String(r.maxSteps ?? 0) }) : text(`result.agent_state_${r.state}`);

// What agent.wait answers: each row, its answer when it has one, then a note when it waited its time out.
export function rowsResult(rows: PanelRow[], stillWorkingAfter?: number): string {
  const lines = rows.flatMap((r) => [
    text('result.agent_row', { row: r.row, agent: r.agent, state: stateText(r) }),
    ...(r.answer !== undefined ? [text('result.agent_answer', { agent: r.agent, answer: markValue(r.answer || text('result.agent_no_answer'), 'tool') })] : []),
  ]);
  return [...lines, ...(stillWorkingAfter !== undefined ? [text('result.agent_wait_timeout', { seconds: String(stillWorkingAfter) })] : [])].join('\n');
}

// Done waiting for it: it answered, failed, waits for the user, or will not go on (stopped).
const settled = (r: PanelRow) => r.state !== 'working';

const error = (t: string): ToolResult => ({ type: 'text', text: t, isError: true });

// The tools for one run of a chat the user started: the agents it may start, its name as theirs see it,
// what hosts them (the panel's page, or the chat's session: `place`), and the most it may start
// (Settings → Limits). Outside the panel, agent.start says so in a text of its own.
export function panelToolsFor(callable: AgentProfile[], caller: string, page: PanelPage, max: number, sleep = wait, place: StartPlace = 'panel'): Tool[] {
  const inPanel = place === 'panel';
  return [
    {
      ...START_TOOL,
      inputSchema: startSchema(callable.map((a) => a.name)),
      ...(inPanel ? { fillDescription: (d: string) => fillAgents(d, callable) } : { ownText: true, description: fillAgents(`${text('agent.start_chat_description')}\n${AGENT_LIST}`, callable) }),
      describe: async (args) => {
        const f = fields(args);
        const brief = briefOf(args);
        return { summary: `Start ${String(f.agent)} ${inPanel ? 'in the Agents Panel' : 'in the background'}`, url: undefined, details: [{ label: 'Task', value: String(f.task ?? '') }, ...(brief ? briefDetails(brief) : [])] };
      },
      run: async (args, ctx) => {
        const f = fields(args);
        const name = optString(f.agent);
        const agent = callable.find((a) => a.name === name);
        if (!agent) return error(text('error.agent_not_askable', { agent_name: String(name), agents: callable.map((a) => a.name).join(', ') }));
        const brief = briefOf(args);
        if (!brief) return error(text('error.agent_no_task'));
        // Its chat shows the brief without how to answer (without the origin marks the background
        // writes: it is not sent); its row, the task alone.
        const message = { text: text(inPanel ? 'agent.start_task' : 'agent.task', { caller, task: briefText(brief) }), shown: stripMarks(briefShown(brief)), title: brief.task };
        const started = await page.start({ agent, message, max, ...(ctx.callId && { callId: ctx.callId }) });
        if (!started) return notHere();
        if ('failed' in started) return error(started.failed);
        if ('tooMany' in started) return error(started.tooMany === 1 ? text('error.agent_too_many_one') : text('error.agent_too_many', { count: String(started.tooMany) }));
        return { type: 'text', text: inPanel ? text('result.agent_started', { agent: agent.name, row: started.row }) : text('result.agent_started_chat', { agent: agent.name, row: started.row }) };
      },
    },
    {
      ...WAIT_TOOL,
      run: async (args, ctx) => {
        const f = fields(args);
        const asked = Array.isArray(f.rows) ? f.rows.filter((r): r is string => typeof r === 'string') : undefined;
        const seconds = Math.min(Math.max(0, typeof f.wait_seconds === 'number' && Number.isFinite(f.wait_seconds) ? f.wait_seconds : WAIT_DEFAULT_S), WAIT_MAX_S);
        const until = Date.now() + seconds * 1000;
        for (;;) {
          const rows = await page.rows(asked?.length ? asked : undefined);
          if (!rows) return notHere();
          const missing = asked?.filter((r) => !rows.some((x) => x.row === r)) ?? [];
          if (missing.length) return error(text('error.agent_no_row', { row: missing.join(', '), rows: rows.map((r) => r.row).join(', ') || 'none' }));
          // Waited for: all of them, or with `any` one of them (none started: nothing to wait for).
          const met = f.any === true && rows.length ? rows.some(settled) : rows.every(settled);
          if (met || Date.now() >= until || ctx.signal.aborted) return { type: 'text', text: rowsResult(rows, met ? undefined : seconds) };
          await sleep(Math.min(POLL_MS, until - Date.now()), ctx.signal);
        }
      },
    },
    {
      ...SEND_TOOL,
      run: async (args) => {
        const f = fields(args);
        const row = optString(f.row);
        const message = optString(f.message)?.trim();
        if (!row || !message) return error(text('error.agent_no_message'));
        const sent = await page.send(row, { text: text('agent.message', { caller, message }), shown: message });
        if (!sent) return notHere();
        if ('noRow' in sent) return error(text('error.agent_no_row', { row, rows: sent.noRow.join(', ') || 'none' }));
        if ('stopped' in sent) return error(text(sent.byUser ? 'error.agent_stopped_by_user' : 'error.agent_row_stopped', { row, title: sent.stopped }));
        return { type: 'text', text: text('result.agent_sent', { row, when: text(`result.agent_when_${sent.when}`) }) };
      },
    },
  ];
}

// A pause between asks, cut short when the turn stops; whichever comes first takes the other away, so a
// long agent.wait leaves no listener behind on the turn's signal per ask.
export const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(t);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const t = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
