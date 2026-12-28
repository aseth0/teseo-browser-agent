// Running an action from the widget or Settings → Actions' Try: over a port, with the model's answer
// as it comes, a write to confirm when the site asks for it, and the reply last. The signal closes
// the port, which stops the run (and denies what was waiting).
import { browser } from 'wxt/browser';
import { STOPPED, WIDGET_RUN, type ActionConfirm, cardAnswer, type CardAnswer, type WidgetConfirmReply, type WidgetRunEvent, type WidgetRunReply, type WidgetRunRequest } from './protocol';
import type { HastNode } from '../markdown/tree';
import type { StepTrace } from './steps';

interface RunHandlers {
  onDelta(kind: 'text' | 'reasoning', text: string): void;
  onMarkdown?(tree: HastNode): void; // the answer so far as Markdown, now and then
  onConfirm?(request: ActionConfirm): Promise<CardAnswer>; // none: denied
  onStep?(trace: StepTrace): void; // an action with steps, as they go
}

export function runAction(request: Omit<WidgetRunRequest, 'type'>, handlers: RunHandlers, signal?: AbortSignal): Promise<WidgetRunReply | undefined> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve({ error: STOPPED }); // never asked
    let port: Browser.runtime.Port;
    try {
      port = browser.runtime.connect({ name: WIDGET_RUN });
    } catch {
      return resolve(undefined); // the extension was reloaded: this page's script is cut off
    }
    // Settled once. A port of a script cut off from the extension (reloaded under its page) throws
    // "Extension context invalidated" from every call, even once it is closed: none of them is made
    // outside a try, and the signal is no longer listened to once the run is over (the loads of a page
    // share one signal, aborted when the widget goes: by then each of their ports would throw).
    let settled = false;
    const settle = (reply: WidgetRunReply | undefined) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      resolve(reply);
      try {
        port.disconnect();
      } catch {
        // cut off: the port went with the extension
      }
    };
    const onAbort = () => settle({ error: STOPPED });
    const post = (message: WidgetRunRequest | WidgetConfirmReply) => {
      try {
        port.postMessage(message);
      } catch {
        settle(undefined); // closed, or cut off: no answer will come
      }
    };
    const answer = async (id: string, confirm: ActionConfirm) => {
      const { decision, edits } = cardAnswer(handlers.onConfirm ? await handlers.onConfirm(confirm) : 'deny');
      if (!signal?.aborted && !settled) post({ type: 'confirm-reply', id, decision, ...(edits && { edits }) });
    };
    port.onMessage.addListener((evt: WidgetRunEvent) => {
      if (settled) return;
      if (evt.type === 'delta') handlers.onDelta(evt.kind, evt.text);
      else if (evt.type === 'markdown') handlers.onMarkdown?.(evt.tree);
      else if (evt.type === 'step') handlers.onStep?.(evt.step);
      else if (evt.type === 'confirm') {
        const { type: _type, id, ...confirm } = evt;
        void answer(id, confirm);
      } else settle(evt.reply);
    });
    port.onDisconnect.addListener(() => settle(undefined));
    signal?.addEventListener('abort', onAbort, { once: true });
    post({ type: WIDGET_RUN, ...request });
  });
}
