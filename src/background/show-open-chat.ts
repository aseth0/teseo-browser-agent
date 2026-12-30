// A conversation open in a chat now, brought to the front where it is: its row in the Agents Panel, or the chat
// that shows it (its tab, its window, its side panel). Asked by a list of sessions (SHOW_OPEN_CHAT), and by what
// the model notified the user of (background/user-notices).
import { SHOW_IN_MANAGER, CHAT_SHOWING, SHOW_OPEN_CHAT } from '../core/protocol';
import { askRuntime, onRuntime } from '../core/runtime';
import { isExtensionPage } from '../core/sender';
import { withTimeout } from '../core/util';
import { showWhere } from './alerts';

const ANSWER_MS = 1000; // a page that does not answer (frozen in the background) does not show it

// False: no chat that has it answered.
export async function showOpenChat(conversationId: string): Promise<boolean> {
  const ask = <T,>(p: Promise<T | undefined>) => withTimeout(p, ANSWER_MS, () => undefined);
  if ((await ask(askRuntime({ type: SHOW_IN_MANAGER, conversationId }, 'show-open-chat')))?.shown) return true;
  const place = await ask(askRuntime({ type: CHAT_SHOWING, conversationId }, 'show-open-chat'));
  if (!place) return false;
  await showWhere(place);
  return true;
}

export function listenShowOpenChat(): void {
  onRuntime(SHOW_OPEN_CHAT, ({ conversationId }, sender) =>
    isExtensionPage(sender) && typeof conversationId === 'string' ? showOpenChat(conversationId).then((shown) => ({ shown })) : { shown: false });
}
