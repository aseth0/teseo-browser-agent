// session.search, session.read, session.count: what the conversation was given and the session store
// keeps (session-store/), and the turns a summary replaced (session-store/turns). Offered as
// session-store/offer says: to every agent with tools, in place of tools.read_more, while the store is on
// for the conversation. They read the run's own messages (ToolContext.messages): a sub-agent's are its
// own run's.
import { restoreKept } from '../core/kept-results';
import { wrappedResultMax } from '../core/limits';
import { stripMarks, text } from '../core/model-texts';
import type { Tool, ToolContext } from '../core/types';
import { countItem, findItem, itemText, readable, readItem, searchItems } from '../session-store/read';
import { SESSION_COUNT, SESSION_READ, SESSION_SEARCH } from '../session-store/names';
import { sessionStoreOf } from '../session-store/settings';
import { chunksOf } from '../session-store/chunks';
import { meaningOf, sessionMeaningTarget } from '../session-store/meaning';
import { meaningOffFor } from '../context/meaning-off';
import { defineTool, fields, optFinite } from './define';

const minCharsOf = (ctx: ToolContext) => sessionStoreOf(ctx.settings.sessionStore).minChars;
const messagesOf = (ctx: ToolContext) => ctx.messages?.() ?? [];
// Read when sent, so an edited text applies to tools built before (as tools/read-more's parameters).
const described = (id: Parameters<typeof text>[0], type: string) => ({
  type,
  get description() {
    return stripMarks(text(id));
  },
});

// By meaning too (Settings → Auto-inject → Session store → Also match by meaning), unless the chat's ✨
// menu left Match by meaning out of this conversation: the parts close enough, by key. A failure, or
// nothing embedded yet: by words only.
async function searchCloseness(ctx: ToolContext, wholes: { item: { id: string }; whole: string }[], query: string): Promise<Map<string, number> | undefined> {
  const t = sessionMeaningTarget(ctx.settings);
  if (!t || (await meaningOffFor(ctx.conversationId))) return undefined;
  const docs = wholes.flatMap(({ item, whole }) => chunksOf(whole).map((c, i) => ({ key: `${item.id}#${i + 1}`, text: c.text })));
  const { scores } = await meaningOf(t, docs, query);
  return scores && new Map([...scores].filter(([, v]) => v * 100 >= t.threshold));
}

export function sessionTools(): Tool[] {
  // A group of their own (core/tool-groups): the menus list them apart from the browser's.
  // siteless: they read what this conversation kept, on no page: an agent held to its sites reads it anywhere.
  const common = { source: 'browser' as const, group: 'session', effect: 'read' as const, repeatable: true, siteless: true };
  const search = defineTool({
    ...common,
    name: SESSION_SEARCH,
    description: stripMarks(text('session.search_description')),
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, in: described('param.session_in', 'string') }, required: ['query'] },
    args: (raw) => ({ query: String(fields(raw).query ?? '').trim(), in: typeof fields(raw).in === 'string' ? (fields(raw).in as string).trim() : '' }),
    run: async ({ query, in: inId }, ctx) => {
      await restoreKept(ctx.conversationId);
      let items = readable(messagesOf(ctx), minCharsOf(ctx));
      if (inId) {
        const found = findItem(readable(messagesOf(ctx), minCharsOf(ctx), { cut: true }), inId);
        if (!found.ok) return { type: 'text', text: found.error, isError: true };
        items = [found.item];
      }
      const wholes = items.map((item) => ({ item, whole: itemText(item, ctx.conversationId) }));
      return { type: 'text', text: searchItems(wholes, query, await searchCloseness(ctx, wholes, query)) };
    },
  });
  const read = defineTool({
    ...common,
    name: SESSION_READ,
    description: stripMarks(text('session.read_description')),
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, part: { type: 'number' }, to: { type: 'number' } }, required: ['id'] },
    args: (raw) => ({ id: String(fields(raw).id ?? ''), part: optFinite(fields(raw).part), to: optFinite(fields(raw).to) }),
    run: async ({ id, part, to }, ctx) => {
      await restoreKept(ctx.conversationId);
      const found = findItem(readable(messagesOf(ctx), minCharsOf(ctx), { cut: true }), id);
      if (!found.ok) return { type: 'text', text: found.error, isError: true };
      return { type: 'text', text: readItem(found.item, itemText(found.item, ctx.conversationId), wrappedResultMax(ctx), part, to) };
    },
  });
  const count = defineTool({
    ...common,
    name: SESSION_COUNT,
    description: stripMarks(text('session.count_description')),
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, contains: { type: 'array', items: { type: 'string' } } }, required: ['id', 'contains'] },
    args: (raw) => {
      const c = fields(raw).contains;
      return { id: String(fields(raw).id ?? ''), contains: (Array.isArray(c) ? c : [c]).filter((v) => v !== undefined && v !== null).map(String).filter((v) => v.trim()) };
    },
    run: async ({ id, contains }, ctx) => {
      if (!contains.length) throw new Error('Give contains: one or more texts to look for.');
      await restoreKept(ctx.conversationId);
      const found = findItem(readable(messagesOf(ctx), minCharsOf(ctx), { cut: true }), id);
      if (!found.ok) return { type: 'text', text: found.error, isError: true };
      return { type: 'text', text: countItem(found.item, itemText(found.item, ctx.conversationId), contains) };
    },
  });
  return [search, read, count];
}
