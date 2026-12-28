// tools.read_more: the next part of a tool result or an attached file cut for length, by the id its
// note gives (core/kept-results). Offered to every agent, as agent.ask (background/run-setup).
import { findKept, readKept, restoreKept } from '../core/kept-results';
import { wrappedResultMax } from '../core/limits';
import { stripMarks, text } from '../core/model-texts';
import { markValue } from '../core/origin-marks';
import type { Tool } from '../core/types';
import { defineTool, fields, optFinite } from './define';
import { READ_MORE_TOOL } from '../session-store/names';


// The `from` parameter of the tools that read on after a cut (also browser.get_page_text, web.read):
// its description read when sent, so an edited text (param.from) applies to tools built before.
export const fromParam = {
  type: 'number',
  get description() {
    return stripMarks(text('param.from'));
  },
} as const;

// Its `find` parameter, read when sent as `from` is.
const findParam = {
  type: 'string',
  get description() {
    return stripMarks(text('param.find'));
  },
} as const;

export function readMoreTool(): Tool {
  return defineTool({
    name: READ_MORE_TOOL,
    // Not marked: tool definitions are listed in the panel and are not colored anywhere.
    description: stripMarks(text('tools.read_more_description')),
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, from: fromParam, find: findParam },
      required: ['id'],
    },
    // A read that may be made again (context/in-run shortens its older results like any other's).
    source: 'browser',
    effect: 'read',
    siteless: true, // it reads what this conversation kept, on no page: an agent held to its sites reads it anywhere
    args: (raw) => ({ id: String(fields(raw).id), from: optFinite(fields(raw).from), find: typeof fields(raw).find === 'string' ? (fields(raw).find as string).trim() : '' }),
    run: async ({ id, from, find }, ctx) => {
      await restoreKept(ctx.conversationId); // a service worker that started again reads them from its store
      if (find) {
        const found = findKept(ctx.conversationId, id, find);
        if (!found) return { type: 'text', text: text('result.read_more_gone'), isError: true };
        if (!found.places.length) return { type: 'text', text: text('result.read_more_none', { query: find }) };
        const places = found.places.map((p) => text('result.read_more_found', { offset: String(p.at), found: markValue(p.text, 'tool') }));
        const more = found.more ? [text('result.read_more_found_more', { count: String(found.more) })] : [];
        return { type: 'text', text: text('result.read_more', { tool: found.source, part: [...places, ...more].join('\n') }) };
      }
      const kept = readKept(ctx.conversationId, id, wrappedResultMax(ctx), from);
      if (!kept) return { type: 'text', text: text('result.read_more_gone'), isError: true };
      return { type: 'text', text: text('result.read_more', { tool: kept.source, part: kept.part }) };
    },
  });
}
