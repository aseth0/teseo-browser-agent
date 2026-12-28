// The popup's first block while something waits for the user (background/alerts WAITING_LIST), under a
// heading that says how many: a line each, what it is, its message as its notification says it, and who asks
// when not Browser. An action to confirm has Allow (this once, as its card's plain Allow) and Deny; every line
// has Open, which shows the chat that waits as a click on its notification does, and closes the popup. The
// card's wider choices (On this site, Always) and every other kind stay in the chat. Asked again whenever
// what waits changes (WAITING_CHANGED): one answered elsewhere leaves the list.
import { useCallback, useEffect, useState } from 'react';
import { INTERACTION_DEFS, type InteractionKind } from '../../core/interaction-kinds';
import { WAITING_ANSWER, WAITING_CHANGED, WAITING_LIST, WAITING_OPEN, type WaitingItem } from '../../core/protocol';
import { onRuntime, sendRuntime } from '../../core/runtime';
import { Icon, type ChatIconName } from '../../ui/chat-icons';
import { report } from './line';
import { PopupRow } from './Row';

const ICONS: Record<InteractionKind, ChatIconName> = {
  action: 'tool', access: 'key', ask: 'comment', 'sign-in': 'key', pick: 'pick',
  'out-of-steps': 'agent', 'step-limit': 'pending', recording: 'record', 'agent-waiting': 'agents',
};

// What waits now, as the background lists it (none in the preview, or from a worker that does not answer).
export function useWaiting(off: boolean): [WaitingItem[], () => void] {
  const [items, setItems] = useState<WaitingItem[]>([]);
  const load = useCallback(() => {
    if (off) return;
    sendRuntime({ type: WAITING_LIST }).then((r) => setItems(Array.isArray(r?.items) ? r.items : []), report);
  }, [off]);
  useEffect(() => {
    if (off) return undefined;
    load();
    return onRuntime(WAITING_CHANGED, () => void load());
  }, [off, load]);
  return [items, load];
}

// "1 waits for you", "3 wait for you".
export const waitingHeading = (n: number) => `${n} ${n === 1 ? 'waits' : 'wait'} for you`;

export function WaitingLines({ off, onDone }: { off: boolean; onDone: (p: Promise<unknown>) => void }) {
  const [items, reload] = useWaiting(off);
  const [busy, setBusy] = useState<string>(); // the one being answered
  if (!items.length) return null;
  const answer = (id: string, allow: boolean) => {
    setBusy(id);
    // Answered, it leaves with the change; already answered elsewhere, the list is asked again.
    sendRuntime({ type: WAITING_ANSWER, id, allow }).then((r) => !r?.answered && reload(), report).finally(() => setBusy(undefined));
  };
  return (
    <>
      <div className="popup-label" id="popup-waiting" role="none">{waitingHeading(items.length)}</div>
      <div className="popup-rows popup-waiting" role="group" aria-labelledby="popup-waiting">
        {items.map((item) => {
          const what = INTERACTION_DEFS[item.kind]?.label ?? 'Waiting';
          return (
            <PopupRow key={item.id} label={`${what}: ${item.message}`} icon={ICONS[item.kind] ?? 'info'} name={what}
              actions={
                <button className="icon-button" role="menuitem" title="Open the chat that waits" aria-label={`Open: ${item.message}`} onClick={() => onDone(sendRuntime({ type: WAITING_OPEN, id: item.id }))}>
                  <Icon name="goTo" size={16} />
                </button>
              }>
              <span className="popup-row-sub wraps popup-waiting-text" title={item.message}>
                {item.from && <strong>{item.from}: </strong>}
                {item.message}
              </span>
              {item.answerable && (
                <span className="popup-waiting-answer" role="none">
                  <button className="primary" role="menuitem" aria-label={`Allow: ${item.message}`} title="Allow it this once" disabled={busy === item.id} onClick={() => answer(item.id, true)}>Allow</button>
                  <button role="menuitem" aria-label={`Deny: ${item.message}`} title="Deny it" disabled={busy === item.id} onClick={() => answer(item.id, false)}>Deny</button>
                </span>
              )}
            </PopupRow>
          );
        })}
      </div>
    </>
  );
}
