// What a request carries of the session store's parts attached on their own (session-store/attach): like
// the items they come from, each whole while fewer than `wholeFor` requests carried it, then left out
// (no reference: the item's own line is already there). Only what is sent: the history keeps them.
import { sessionPartsOf } from '../core/sources';
import { assistantsAfter } from '../core/turns';
import type { Message, Part } from '../core/types';

// A tool result without the session parts attached after it, in its content and in `attached`.
function withoutParts(p: Extract<Part, { type: 'tool_result' }>): Part {
  const parts = (p.attached ?? []).filter((a) => sessionPartsOf(a.source));
  if (!parts.length) return p;
  let content = p.content;
  for (const a of parts) {
    const at = content.lastIndexOf(`\n\n${a.text}`);
    if (at >= 0) content = content.slice(0, at) + content.slice(at + a.text.length + 2);
  }
  const attached = p.attached!.filter((a) => !sessionPartsOf(a.source));
  const { attached: _, ...rest } = p;
  return { ...rest, content, ...(attached.length && { attached }) };
}

export function withoutExpiredParts(messages: Message[], wholeFor: number): Message[] {
  const sent = assistantsAfter(messages);
  return messages.map((m, i) => {
    if (sent[i]! < wholeFor) return m;
    let changed = false;
    const parts = m.parts.flatMap((p): Part[] => {
      if (p.type === 'text' && p.context && sessionPartsOf(p.source)) {
        changed = true;
        return [];
      }
      if (p.type !== 'tool_result') return [p];
      const out = withoutParts(p);
      changed ||= out !== p;
      return [out];
    });
    return changed ? { ...m, parts } : m;
  });
}
