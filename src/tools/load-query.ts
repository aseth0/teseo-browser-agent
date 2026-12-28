// tools.load's `query` (tools/load-names): the tools listed that a few words point at, best first, at most
// QUERY_MAX. With the matching of Settings → Tools → Matching (tools/match): by meaning when Memory's Semantic
// search is on and the conversation did not leave it out (the closest that stand out from the others), then by
// words (each tool on its own: its name, its group's, its description; those near the best one).
import type { Tool } from '../core/types';
import { autoInjectOn } from '../context/auto-inject';
import { meaningOffFor } from '../context/meaning-off';
import type { Settings } from '../storage/settings-types';
import { indexTexts, scored } from '../search/bm25';
import { matchGroups, serverAbouts, UNSEEN_WEIGHT, withoutGroupName, WORDS_WITHIN, type MatchGroup } from './match';
import { toolMeaning } from './match-meaning';

export const QUERY_MAX = 5;

type Listed = Pick<Tool, 'name' | 'source' | 'group' | 'description'>;

// By words: each tool on its own, by its own name (as words), its description and its group's name, weighing
// less; those that score near the best one.
export function byWords(query: string, groups: MatchGroup[]): string[] {
  const docs = groups.flatMap((g) => g.each.filter((t) => g.tools.includes(t.name)).map((t) => indexTexts(t.name, [[withoutGroupName(g, t.words), 2], [t.about, 1], [g.label, 1]])));
  const hits = scored(query, docs, { unseen: UNSEEN_WEIGHT }).filter((h) => h.match > 0).sort((a, b) => b.score - a.score);
  const best = hits[0]?.score ?? 0;
  return hits.filter((h) => h.score >= best * WORDS_WITHIN.matching).map((h) => h.item);
}

export async function queryTools(query: string, tools: Listed[], settings: Settings, conversationId?: string): Promise<string[]> {
  const groups = matchGroups(tools, new Set(), { every: true, about: serverAbouts(settings) });
  const names = new Set(tools.map((t) => t.name));
  const meaningOn = autoInjectOn(settings, 'memoryMeaning') && !(await meaningOffFor(conversationId));
  const { meaning } = meaningOn ? await toolMeaning(settings, query, groups) : {};
  const cut = meaning?.cut?.matching;
  const close = cut === undefined ? [] : [...(meaning?.tools ?? [])].filter(([n, c]) => names.has(n) && c >= cut).sort((a, b) => b[1] - a[1]).map(([n]) => n);
  return [...new Set([...close, ...byWords(query, groups)])].slice(0, QUERY_MAX);
}
