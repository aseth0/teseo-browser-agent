// Settings → History → Auto-attach → Also match by meaning: a card's pieces (history/card) chosen by
// how close they are in meaning to your message too, with Memory's Semantic search (its provider,
// model, prefixes and "Meaning needed"). Off unless switched on: it sends the saved conversations your
// message matched to the embeddings provider, every piece a card may show: what was said, the calls, and
// the tool results and attached files. Only those conversations are embedded,
// when they match, their latest MEANING_UNITS_MOST pieces, within the query's own time; the vectors are
// kept for the browser session as the session store keeps its parts' (session-store/vectors, by the
// hash of the text sent), so a conversation matched again is not sent again. What is not embedded in
// time is matched by words, and embedded in the background for the next message.
import { QUERY_TIMEOUT_MS, type QueryTurn } from '../memory/query-meaning';
import { semanticTarget, type SemanticTarget } from '../memory/semantic';
import { indexSessionParts, meaningOf, type MeaningDoc } from '../session-store/meaning';
import type { Settings } from '../storage/settings-types';
import type { CardUnit, UnitsMeaning } from './card';
import { withTimeout } from '../core/util';

export const MEANING_UNITS_MOST = 200; // the latest pieces of a conversation embedded, at most

// With what it runs: none while off, or without Memory's Semantic search to run with.
export const cardMeaningTarget = (settings: Settings): SemanticTarget | undefined => (settings.history?.autoAttach?.meaning ? semanticTarget(settings) : undefined);

const docsOf = (units: CardUnit[]): MeaningDoc[] => units.slice(-MEANING_UNITS_MOST).map((u) => ({ key: u.key, text: u.text }));

// How close each piece is to `query` (none when nothing could be asked: matched by words). The pieces
// with no vector yet are embedded first, until the query's time is up; the rest go on in the background.
export async function unitsMeaning(t: SemanticTarget, units: CardUnit[], query: string, conversationId?: string, turn?: QueryTurn): Promise<{ meaning?: UnitsMeaning; failed?: boolean }> {
  const docs = docsOf(units);
  if (!docs.length || !query.trim()) return {};
  const indexing = indexSessionParts(t, docs, conversationId).catch(() => 0); // bounded by MEANING_UNITS_MOST
  await withTimeout(indexing, QUERY_TIMEOUT_MS, () => 0);
  const { scores, failed } = await meaningOf(t, docs, query, turn);
  return scores ? { meaning: { scores, needed: t.threshold / 100 } } : failed ? { failed } : {};
}
