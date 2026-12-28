// Tools to look into the saved conversations: search them and read one. Read-only, and what they
// return goes as untrusted (history/read).
import { countArg, defineTool, fields, optFinite } from '../tools/define';
import { stripMarks, text } from '../core/model-texts';
import { readItem } from '../session-store/read';
import type { Tool } from '../core/types';
import { HISTORY_READ, HISTORY_SEARCH } from './names';
import { PROJECT_ARG } from '../projects/store';
import { findConversation, readBlock, searchResult } from './read';
import { findRef, refText, savedTurns, turnArg } from './turns';

const MAX_RESULTS = 10;

// history.read's. `ref` reads a result or a file, the page content of another conversation: the user
// confirms it (alwaysAsk). Its turns are what the user and the model said: read without asking.
const optText = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : undefined);
const readArgs = (raw: unknown) => {
  const f = fields(raw);
  return { id: String(f.id), turn: optText(f.turn), to: optText(f.to), ref: optText(f.ref), part: optFinite(f.part), toPart: optFinite(f.to_part) };
};

export function historyTools(): Tool[] {
  return [
    defineTool({
      name: HISTORY_SEARCH,
      description:
        "Searches the user's saved conversations in this browser and lists the best matches first (by relevance: not every word must appear), each with its id and a snippet. " +
        'Use it when the user refers to something from an earlier conversation; try synonyms or the other language if nothing fits. ' +
        'Put words in quotes for an exact phrase. Then read one with history__read. ' +
        'With project and an empty query: the latest ones of that project.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string' }, // the description says how to quote a phrase
          limit: { type: 'number', description: `How many to list (default 5, at most ${MAX_RESULTS})` },
          project: { type: 'string', description: PROJECT_ARG },
        },
        required: ['query'],
      },
      source: 'history',
      effect: 'read',
      args: (raw) => ({ query: String(fields(raw).query ?? ''), limit: fields(raw).limit, project: optText(fields(raw).project) }),
      run: async ({ query, limit, project }, ctx) => {
        const n = countArg(limit, 5, MAX_RESULTS);
        return { type: 'text', text: await searchResult(query, n, ctx.conversationId, { only: project, chatProject: ctx.project?.id }) };
      },
    }),
    defineTool({
      name: HISTORY_READ,
      description: stripMarks(text('history.read_description')),
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          turn: { type: 'string' },
          to: { type: 'string' },
          ref: { type: 'string' },
          part: { type: 'number' },
          to_part: { type: 'number' },
        },
        required: ['id'],
      },
      source: 'history',
      effect: 'read',
      alwaysAsk: (raw) => !!readArgs(raw).ref,
      args: readArgs,
      describe: async ({ id, ref }) => ({ summary: `Read ${ref ?? 'a result'} of the saved conversation ${id}: a tool result or a file it was given` }),
      run: async ({ id, turn, to, ref, part, toPart }) => {
        const conv = await findConversation(id);
        if (!conv) return { type: 'text', text: text('result.history_not_found', { id }), isError: true };
        const t = savedTurns(conv.history);
        if (!ref && (part !== undefined || toPart !== undefined)) throw new Error('part and to_part read a reference: give ref too (s7).');
        if (ref) {
          const r = findRef(t, ref);
          if (!r) return { type: 'text', text: text('result.history_unknown_ref', { id: ref, ids: t.refs.map((x) => x.id).join(', ') || 'none' }), isError: true };
          // Whole, or the parts asked for, all of them: a cut goes as any long result's does.
          return { type: 'text', text: readItem(r, refText(r), Infinity, part, toPart) };
        }
        const turns = t.starts.length;
        const [from, upTo] = [turnArg(turn, turns), turnArg(to, turns)];
        if (upTo !== undefined && upTo < (from ?? 1)) throw new Error(`to (t${upTo}) comes before turn (t${from ?? 1}): ask for t${from ?? 1} or a later turn.`);
        return { type: 'text', text: readBlock(conv, { turn: from, to: upTo }, t) };
      },
    }),
  ];
}
