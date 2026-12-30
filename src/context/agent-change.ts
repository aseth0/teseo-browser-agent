// The note a message gets when the user changed the chat's agent since their last one: the model reads the
// answers above as its own otherwise, and an answer of this agent quoted there (the one before asked it,
// agent.ask) as another's. Pure.
import { DEFAULT_AGENT_ID } from '../agents/builtins';
import type { ContextItem } from '../core/messages';
import { isPanelNotice } from '../core/messages';
import { text } from '../core/model-texts';
import { AGENT_CHANGED_SOURCE } from '../core/sources';
import type { Message } from '../core/types';

const DELEGATES = new Set(['agent.ask', 'agent.start']);
const sameName = (a: unknown, b: string) => typeof a === 'string' && a.trim().toLowerCase() === b.trim().toLowerCase();

// `history`: ending with the user's message. `now`: the agent it goes to (no id: Browser). `nameOf`: an agent's
// name by its id (none: Browser's); undefined for one that is gone.
export function agentChangeItem(history: Message[], now: { id?: string; name: string }, nameOf: (id: string | undefined) => string | undefined): ContextItem | undefined {
  const last = history.at(-1);
  if (last?.role !== 'user') return undefined;
  const before = history.slice(0, -1);
  const at = before.findLastIndex((m) => m.role === 'user' && !isPanelNotice(m));
  // No answer above: nothing to take for its own.
  if (at < 0 || !before.slice(at).some((m) => m.role === 'assistant')) return undefined;
  const was = before[at]!.agent === DEFAULT_AGENT_ID ? undefined : before[at]!.agent;
  if (was === now.id) return undefined;
  const previous = nameOf(was);
  if (!previous || sameName(previous, now.name)) return undefined;
  const asked = before.some((m) => m.parts.some((p) => p.type === 'tool_call' && DELEGATES.has(p.name) && sameName((p.args as { agent?: unknown } | null)?.agent, now.name)));
  const said = [text('context.agent_changed', { agent: now.name, previous }), asked && text('context.agent_changed_asked', { agent: now.name })].filter(Boolean);
  return { kind: 'tool', source: AGENT_CHANGED_SOURCE, text: said.join(' ') };
}
