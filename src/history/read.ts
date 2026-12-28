// Saved conversations as the model reads them (history.search, history.read and # mentions): their turns
// (history/turns), inside an untrusted block, since they may quote web pages. Ids are the first
// characters of a conversation's id; mentions use its title as a slug.
import { markValue, stripMarks, text, truncate } from '../core/model-texts';
import { slugOf } from '../core/sources';
import { isoDate } from '../core/util';
import { firstMatch, type MatchOptions } from '../search/bm25';
import { listConversations, loadConversation, searchableText, type Conversation, type ConversationMeta } from './store';
import { searchConversations } from './search';
import { listProjects, projectNamed, projectOf } from '../projects/store';
import { bestLine, SHORT_ID, shortId } from './card';
import { attr, savedTurns, turnsText, type SavedTurns } from './turns';

// What was written, line by line, with the tool results and the attached context: what a compaction
// summarizes (sidepanel/useCompaction). The model reads a saved conversation by its turns instead
// (history/turns).
const marked = (s: string) => markValue(stripMarks(s).trim(), 'history');
export function transcriptOf(conv: Pick<Conversation, 'history'>): string {
  const toolNames = new Map(conv.history.flatMap((m) => m.parts.flatMap((p) => (p.type === 'tool_call' ? [[p.id, p.name] as const] : []))));
  const lines: string[] = [];
  for (const m of conv.history) {
    for (const p of m.parts) {
      if (p.type === 'text' && p.text.trim()) {
        if (p.context) {
          lines.push(text('history.line_tool_result', { tool: 'attached context', result: marked(p.text) }));
        } else lines.push(text(m.role === 'user' ? 'history.line_user' : 'history.line_assistant', { text: marked(p.text) }));
      }
      if (p.type === 'tool_result') lines.push(text('history.line_tool_result', { tool: toolNames.get(p.toolCallId) ?? 'tool', result: marked(p.content) }));
    }
    const calls = m.parts.flatMap((p) => (p.type === 'tool_call' ? [p.name] : []));
    if (calls.length) lines.push(text('history.line_tools', { tools: calls.join(', ') }));
  }
  return lines.join('\n');
}

// The conversation's block: its turns `turn` to `to` (all by default), in its untrusted block, marked as a
// saved conversation for Layers; attached to a message, cut to Settings → Limits.
export function readBlock(conv: Conversation, { turn, to, attached = false }: { turn?: number; to?: number; attached?: boolean } = {}, t: SavedTurns = savedTurns(conv.history)): string {
  const turns = t.starts.length;
  const from = turn ?? 1;
  const transcript = turnsText(conv.history, t, from, Math.min(turns, Math.max(from, to ?? turns)));
  return text('result.history_read', {
    id: shortId(conv.id),
    title: attr(conv.title),
    date: isoDate(conv.createdAt),
    site: attr(conv.site ?? ''),
    turns: String(turns),
    transcript: attached ? truncate(transcript, 'historyAttach') : transcript,
  });
}

// Around the first of the query's words found, in one line.
export function snippetOf(conv: Conversation, query: string, options?: MatchOptions): string {
  const body = searchableText(conv).replace(/\s+/g, ' ');
  const at = Math.max(0, firstMatch(body, query, options));
  return body.slice(Math.max(0, at - 60), at + 100).trim();
}

// history.search: the best matches first (search/bm25), without the conversation it is asked from.
// `only`: a project's name, for its conversations alone (without words to look for, its latest ones);
// `chatProject`: the project of the chat that asks, whose conversations come first. Each says its project.
export async function searchResult(query: string, limit: number, currentId?: string, { only, chatProject }: { only?: string; chatProject?: string } = {}): Promise<string> {
  const projects = await listProjects();
  const project = only?.trim() ? projectNamed(projects, only) : undefined;
  let matches: Conversation[] = [];
  if (query.trim()) matches = await searchConversations(query, { except: currentId, limit, only: project?.id, first: chatProject });
  else if (project) {
    const latest = (await listConversations()).filter((c) => c.projectId === project.id && c.id !== currentId).slice(0, limit);
    matches = (await Promise.all(latest.map((c) => loadConversation(c.id)))).filter((c) => !!c);
  }
  if (!matches.length) return project && !query.trim() ? text('result.history_none_in_project', { project: project.name }) : text('result.history_no_match', { query });
  const results = matches.map((c) => {
    const best = bestLine(c, query); // its best piece (history/card)
    const of = projectOf(c, projects);
    const title = of ? text('history.of_project', { title: c.title, project: of.name }) : c.title;
    return text('result.history_result_line', { id: shortId(c.id), title, date: isoDate(c.updatedAt), site: c.site ?? '—', turns: String(best.turns), snippet: best.line });
  });
  return text('result.history_results', { count: String(matches.length), query, results: results.join('\n') });
}

// A conversation by its id or the start of it, at least as long as the ids listed (an empty or
// shorter one would just pick the latest).
export async function findConversation(id: string): Promise<Conversation | undefined> {
  const start = id.trim();
  if (start.length < SHORT_ID) return undefined;
  const meta = (await listConversations()).find((c) => c.id.startsWith(start));
  return meta && loadConversation(meta.id);
}

// A # mention's conversation: the latest whose title gives that slug, other than the current one.
export async function conversationBySlug(slug: string, currentId?: string): Promise<ConversationMeta | undefined> {
  return (await listConversations()).find((c) => c.id !== currentId && slugOf(c.title) === slug);
}
