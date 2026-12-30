// The model names a new conversation of the user's: one short request beside its first turn (background/agent-run),
// to the same provider and model, through the run's word blacklist, with no tools and thinking off. The chat shows
// nothing of it: no phase, no usage, and when it fails the title stays the cut message.
import { errorText } from '../core/errors';
import type { PanelToBackground } from '../core/protocol';
import type { LLMProvider } from '../core/types';
import { cleanTitle, titleQuestion } from '../history/model-title';
import { setModelTitle } from '../history/store';
import { modelTitlesOn } from '../storage/settings-select';
import type { Settings } from '../storage/settings-types';
import { keepAwake } from './keep-awake';

const TITLE_MS = 60_000; // a local model may answer the turn first
// The chat saves its conversation as the turn starts, maybe after a quick answer: looked for again after each.
const SAVED_WAITS_MS = [0, 500, 1500, 4000];

type Run = Pick<Extract<PanelToBackground, { type: 'run' }>, 'wantsTitle' | 'history' | 'conversationId' | 'temporary' | 'roomTask'>;

// Whether this run's conversation gets one: the chat asks for it (`wantsTitle`: the first message the user writes in
// a chat of their own), and it is one that is kept. Not a scheduled task's (`away`: it has its task's name), a
// room's, nor one whose agent gets only what the user wrote (`bare`: EmptyAgent, a room's moderator).
export const titleWanted = (msg: Run, settings: Settings, { away, room, bare }: { away?: object; room?: object; bare?: boolean }): boolean =>
  msg.wantsTitle === true && msg.history.length === 1 && !!msg.conversationId && !msg.temporary && msg.roomTask === undefined && !away && !room && !bare && modelTitlesOn(settings);

// `message`: what the user typed. `provider`: masked already (word-blacklist/gate).
export async function nameConversation({ provider, model, conversationId, message }: { provider: LLMProvider; model: string; conversationId: string; message: string }, waits: readonly number[] = SAVED_WAITS_MS): Promise<void> {
  if (!message.trim()) return;
  const awake = keepAwake();
  awake(true);
  try {
    const { system, user } = titleQuestion(message.trim());
    const signal = AbortSignal.timeout(TITLE_MS);
    let reply = '';
    const request = { model, system, messages: [{ role: 'user' as const, parts: [{ type: 'text' as const, text: user }] }], thinking: 'off' as const, conversationId };
    for await (const e of provider.chat(request, signal)) if (e.type === 'text-delta') reply += e.text;
    const title = signal.aborted ? '' : cleanTitle(reply);
    if (!title) return;
    for (const ms of waits) {
      if (ms) await new Promise((done) => setTimeout(done, ms));
      if (await setModelTitle(conversationId, title)) return;
    }
  } catch (e) {
    console.warn('[session-title]', errorText(e));
  } finally {
    awake(false);
  }
}
