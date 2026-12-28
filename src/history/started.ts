// The conversations of the agents a chat's agent started in the background (ConversationMeta startedBy:
// background/started-agents), in a list of conversations: each goes right under the one that started
// it when that one is in the same list, after those it started before; the rest stay as they were.
import type { ConversationMeta } from './store';

export function underStarter<T extends Pick<ConversationMeta, 'id' | 'startedBy'>>(list: readonly T[]): T[] {
  const ids = new Set(list.map((c) => c.id));
  const under = (c: T) => (c.startedBy !== undefined && c.startedBy !== c.id && ids.has(c.startedBy) ? c.startedBy : undefined);
  const started = Map.groupBy(list.filter((c) => under(c) !== undefined), (c) => c.startedBy!);
  // One level only (an agent started so starts none); a chain an import made is drawn as one all the same.
  const out: T[] = [];
  const add = (c: T, seen: ReadonlySet<string>) => {
    out.push(c);
    for (const child of started.get(c.id) ?? []) if (!seen.has(child.id)) add(child, new Set([...seen, child.id]));
  };
  for (const c of list) if (under(c) === undefined) add(c, new Set([c.id]));
  // Those left out by a loop of their own (never saved so): at the end, as they came.
  return out.length === list.length ? out : [...out, ...list.filter((c) => !out.includes(c))];
}
