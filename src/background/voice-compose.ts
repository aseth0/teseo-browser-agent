// Compare transcriptions' composition (voice/protocol VOICE_COMPOSE): a dictated chunk's two differing
// transcriptions to the chat model, one short request (voice/compare composeRequest), given up after
// COMPOSE_MS. Through the word blacklist, with the texts as edited. The extension's own pages only.
import { errorText } from '../core/errors';
import { onRuntime } from '../core/runtime';
import { isExtensionPage } from '../core/sender';
import { gatedProvider, unreachable } from '../providers/provider-access';
import { activeTarget } from '../storage/settings-select';
import { COMPOSE_MS, composedText, composeRequest } from '../voice/compare';
import type { VoiceCompose } from '../voice/protocol';
import { VOICE_COMPOSE } from '../voice/protocol';
import { settingsNow } from './settings';

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export async function composeTranscriptions(msg: VoiceCompose): Promise<{ text: string } | { error: string }> {
  const main = str(msg.main);
  const second = str(msg.second);
  if (!main.trim() || !second.trim()) return { error: 'Nothing to compose.' };
  const settings = await settingsNow();
  // The chat's model, else the default one.
  const { provider, model } = activeTarget(settings, typeof msg.model === 'string' ? { providerId: str(msg.providerId), model: msg.model } : undefined);
  if (!provider || !model) return { error: 'No chat model is chosen.' };
  const blocked = await unreachable(provider);
  if (blocked) return { error: blocked };
  const llm = await gatedProvider(provider, {});
  let reply = '';
  const request = composeRequest(model, main, second, str(msg.conversationId) || undefined);
  for await (const e of llm.chat(request, AbortSignal.timeout(COMPOSE_MS))) if (e.type === 'text-delta') reply += e.text;
  const text = composedText(reply);
  return text ? { text } : { error: 'The model returned no text.' };
}

export function listenVoiceCompose() {
  onRuntime(VOICE_COMPOSE, (msg, sender) => {
    if (!isExtensionPage(sender)) return;
    return composeTranscriptions(msg).catch((e: unknown) => ({ error: errorText(e) }));
  });
}
