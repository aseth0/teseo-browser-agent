// Settings → Auto-inject → Session store → Also match by meaning: the parts of the store's references
// matched by meaning too, with Memory's Semantic search (its provider, model, prefixes and "Meaning
// needed"). Off unless switched on: it sends what the conversation was given (pages, results, files) to
// the embeddings provider. A part is embedded once its item goes as a reference, or will in the next
// request, in the background (never on a request's path), as the word blacklist leaves it; its vector stays for the
// browser session (session-store/vectors). A message is matched against the parts already embedded,
// within the query's 2 seconds; between the model's steps, by words only. A failure is never the
// message's: it goes by words.
import { stripMarks } from '../core/model-texts';
import { indexRunner, MEMORY_INDEX_BATCH, MEMORY_INDEX_TIMEOUT_MS } from '../memory/indexer';
import { embedQuery, QUERY_DEADLINE_MS, type QueryTurn } from '../memory/query-meaning';
import { cosine, endpointHash, semanticTarget, textHash, type SemanticTarget } from '../memory/semantic';
import { hasAccess } from '../page/access';
import { embedTexts } from '../providers/embeddings';
import type { Settings } from '../storage/settings-types';
import { loadMask } from '../word-blacklist/mask';
import { saveSessionVectors, sessionVectors, type VectorTarget } from './vectors';
import { withTimeout } from '../core/util';

// The latest parts of a conversation embedded, at most.
export const MEANING_PARTS_MOST = 2000;

// With what it runs: none while off, or without Memory's Semantic search to run with.
export const sessionMeaningTarget = (settings: Settings): SemanticTarget | undefined => (settings.sessionStore?.meaning ? semanticTarget(settings) : undefined);

// A part as it is matched: its key ("s3#2") and its text.
export interface MeaningDoc {
  key: string;
  text: string;
}

const vectorTarget = async (t: SemanticTarget): Promise<VectorTarget> => ({ providerId: t.provider.id, model: t.model, endpoint: await endpointHash(t.provider.baseURL) });

// What is sent for each part, with its hash.
async function sentOf(t: SemanticTarget, docs: MeaningDoc[]) {
  const mask = await loadMask();
  return Promise.all(docs.map(async (d) => {
    const sent = (t.semantic.documentPrefix ?? '') + mask(stripMarks(d.text));
    return { key: d.key, sent, hash: await textHash(sent) };
  }));
}

// How close in meaning each part already embedded is to `query`, from 0 to 1, by key. Nothing is sent
// unless some part has a vector.
async function closeness(t: SemanticTarget, docs: MeaningDoc[], query: string, turn?: QueryTurn): Promise<{ scores?: Map<string, number>; failed?: boolean }> {
  const sent = await sentOf(t, docs);
  const vectors = await sessionVectors(await vectorTarget(t), sent.map((d) => d.hash));
  if (!vectors.size || !query.trim()) return {};
  if (!(await hasAccess(t.provider.baseURL))) return { failed: true }; // never asked for here: Memory's Test does
  const mask = await loadMask();
  const q = await embedQuery(t.provider, t.model, (t.semantic.queryPrefix ?? '') + mask(stripMarks(query)), turn);
  const scores = new Map(sent.flatMap((d) => {
    const v = vectors.get(d.hash);
    return v && v.length === q.length ? [[d.key, Math.max(0, cosine(q, v))] as const] : [];
  }));
  return scores.size ? { scores } : { failed: true };
}

export function meaningOf(t: SemanticTarget, docs: MeaningDoc[], query: string, turn?: QueryTurn): Promise<{ scores?: Map<string, number>; failed?: boolean }> {
  return withTimeout(closeness(t, docs, query, turn).catch(() => ({ failed: true as const })), QUERY_DEADLINE_MS, () => ({ failed: true as const }));
}

// Embeds the parts with no vector yet, the latest MEANING_PARTS_MOST, in batches, saving each.
export async function indexSessionParts(t: SemanticTarget, docs: MeaningDoc[], conversationId: string | undefined, keepGoing: () => boolean = () => true): Promise<number> {
  const target = await vectorTarget(t);
  const sent = await sentOf(t, docs.slice(-MEANING_PARTS_MOST));
  const have = await sessionVectors(target, sent.map((d) => d.hash));
  let pending = [...new Map(sent.filter((d) => !have.has(d.hash)).map((d) => [d.hash, d])).values()]; // each text once
  if (!pending.length || !(await hasAccess(t.provider.baseURL))) return 0;
  let embedded = 0;
  while (pending.length && keepGoing()) {
    const batch = pending.slice(0, MEMORY_INDEX_BATCH);
    const vectors = await embedTexts(t.provider, t.model, batch.map((d) => d.sent), AbortSignal.timeout(MEMORY_INDEX_TIMEOUT_MS), conversationId);
    await saveSessionVectors(target, batch.map((d, i) => ({ hash: d.hash, vector: vectors[i]! })));
    embedded += batch.length;
    pending = pending.slice(batch.length);
  }
  return embedded;
}

// One run at a time in the worker, with the latest parts asked for: a request starts it, never waiting.
// A failure is tried again with the next request.
let latest: { t: SemanticTarget; docs: MeaningDoc[]; conversationId?: string } | undefined;
const runner = indexRunner(async (keepGoing) => {
  if (!latest) return;
  const { t, docs, conversationId } = latest;
  await indexSessionParts(t, docs, conversationId, keepGoing).catch(() => 0);
});
export function indexSessionPartsLater(t: SemanticTarget, docs: MeaningDoc[], conversationId: string | undefined): void {
  latest = { t, docs, conversationId };
  runner();
}
