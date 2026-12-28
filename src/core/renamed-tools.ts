// Tools that had another name in earlier builds, and the texts that went with them: what was saved under
// the old names (the tools switched off or hidden, an agent's tools, the texts edited in Settings, the
// calls of saved conversations) is read under the new ones, and a call the model still writes the old
// way (it sees one in an old conversation) runs the tool all the same.
import type { Message, Part } from './types';

// By dotted name: the agents' tools, once agents.ask and the Agents Panel's panel.*; browser.switch_to_tab, once
// browser.switch_tab; the tasks in the background's, once scripts.*.
export const RENAMED_TOOLS: Readonly<Record<string, string>> = {
  'agents.ask': 'agent.ask',
  'panel.start': 'agent.start',
  'panel.wait': 'agent.wait',
  'panel.send': 'agent.send',
  'browser.switch_tab': 'browser.switch_to_tab',
  'scripts.log': 'background.read',
  'scripts.stop': 'background.stop',
};

const wire = (name: string) => name.replace(/\./g, '__'); // as core/tool-registry toWireName writes these
const RENAMED_WIRE: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(RENAMED_TOOLS).map(([old, now]) => [wire(old), wire(now)]));

// The fixed texts (core/model-texts) that were named after them. None: the text is no longer sent as it
// was (the notice of an agent that answered carried its answer), so an edit of it is not kept.
const RENAMED_TEXTS: Readonly<Record<string, string | undefined>> = {
  'action.switch_tab': undefined, // it only brought the tab in front; browser.switch_to_tab also moves the agent there
  'panel.task': 'agent.start_task',
  'panel.message': 'agent.message',
  'panel.answered': undefined,
  'panel.waiting': 'agent.waiting',
  'result.panel_started': 'result.agent_started',
  'result.panel_row': 'result.agent_row',
  'result.panel_state_done': 'result.agent_state_done',
  'result.panel_state_working': 'result.agent_state_working',
  'result.panel_state_waiting': 'result.agent_state_waiting',
  'result.panel_state_stopped': 'result.agent_state_stopped',
  'result.panel_wait_timeout': 'result.agent_wait_timeout',
  'result.panel_sent': 'result.agent_sent',
  'result.panel_when_now': 'result.agent_when_now',
  'result.panel_when_later': 'result.agent_when_later',
  'error.panel_closed': 'error.agent_panel_closed',
  'error.panel_no_row': 'error.agent_no_row',
  'error.panel_too_many': 'error.agent_too_many',
  'error.panel_too_many_one': 'error.agent_too_many_one',
  'error.panel_stopped': 'error.agent_row_stopped',
  'error.panel_bad_url': 'error.agent_bad_url',
  'error.panel_no_message': 'error.agent_no_message',
};

// A tool's name now, dotted or as sent (agents__ask).
export const currentToolName = (name: string): string => RENAMED_TOOLS[name] ?? RENAMED_WIRE[name] ?? name;

// A list of tools by name, as it is now: the same list when nothing in it was renamed.
export function currentToolNames<T extends string[] | undefined>(names: T): T {
  if (!Array.isArray(names) || !names.some((n) => n in RENAMED_TOOLS)) return names;
  return [...new Set(names.map(currentToolName))] as T;
}

const OLD_NAMES = new RegExp(`\\b(${[...Object.keys(RENAMED_WIRE), ...Object.keys(RENAMED_TOOLS).map((n) => n.replace('.', '\\.'))].join('|')})\\b`, 'g');

// The edited texts (Settings' promptTexts: a fixed text by its id, a tool's description by "tool:<name>"),
// under the ids of now, and naming the tools as they are named now. An edit made since, under the new
// id, wins. The same object when nothing in it is old.
export function currentTexts<T extends Record<string, string> | undefined>(texts: T): T {
  if (!texts || typeof texts !== 'object') return texts;
  const isOld = (key: string) => key in RENAMED_TEXTS || (key.startsWith('tool:') && key.slice(5) in RENAMED_TOOLS);
  const entries = Object.entries(texts);
  if (!entries.some(([key, value]) => isOld(key) || (typeof value === 'string' && value.search(OLD_NAMES) >= 0))) return texts;
  const out: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (isOld(key)) continue;
    out[key] = typeof value === 'string' ? value.replace(OLD_NAMES, currentToolName) : value;
  }
  for (const [key, value] of entries) {
    if (!isOld(key)) continue;
    const now = key.startsWith('tool:') ? `tool:${currentToolName(key.slice(5))}` : RENAMED_TEXTS[key];
    if (now !== undefined && !(now in out) && typeof value === 'string') out[now] = value.replace(OLD_NAMES, currentToolName);
  }
  return out as T;
}

const partNow = (p: Part): Part => {
  if (p.type === 'tool_call') return p.name in RENAMED_WIRE ? { ...p, name: RENAMED_WIRE[p.name]! } : p;
  if (p.type === 'tool_result' && p.trace) {
    const messages = currentCalls(p.trace.messages);
    return messages === p.trace.messages ? p : { ...p, trace: { ...p.trace, messages } };
  }
  return p;
};

// A conversation's messages with the calls to those tools under their names of now (also inside what
// another agent did for a call): the same list when it has none.
export function currentCalls(messages: Message[]): Message[] {
  let changed = false;
  const out = messages.map((m) => {
    if (!Array.isArray(m?.parts)) return m;
    const parts = m.parts.map(partNow);
    if (parts.every((p, i) => p === m.parts[i])) return m;
    changed = true;
    return { ...m, parts };
  });
  return changed ? out : messages;
}
