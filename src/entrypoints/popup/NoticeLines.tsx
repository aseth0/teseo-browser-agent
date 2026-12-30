// What the model notified the user of (user.notify), under what waits for them: a line each, the latest first,
// with its title, its message, how many followed it, and its conversation. Open shows that conversation where it
// is, as a click on the system notification does, and closes the popup; ✕ dismisses the line. They follow
// storage.session (tools/user/notices), which only the background writes.
import { NOTICE_DISMISS, NOTICE_OPEN } from '../../core/protocol';
import { sendRuntime } from '../../core/runtime';
import { plural } from '../../core/util';
import { listedNotices, moreLine, noticesOf, USER_NOTICES } from '../../tools/user/notices';
import { Icon } from '../../ui/chat-icons';
import { useSessionValue } from '../../ui/useSessionValue';
import { report } from './line';
import { PopupRow } from './Row';

export function NoticeLines({ off, onDone }: { off: boolean; onDone: (p: Promise<unknown>) => void }) {
  const items = listedNotices(noticesOf(useSessionValue<unknown>(USER_NOTICES)));
  if (off || !items.length) return null;
  return (
    <>
      <div className="popup-label" id="popup-notices" role="none">{plural(items.length, 'notification')}</div>
      <div className="popup-rows popup-notices" role="group" aria-labelledby="popup-notices">
        {items.map((n) => (
          <PopupRow key={n.id} label={`Notification: ${n.title}`} icon="notice" name={<span className="popup-notice-title">{n.title}</span>}
            actions={<>
              <button className="icon-button" role="menuitem" title="Open its conversation" aria-label={`Open: ${n.title}`} onClick={() => onDone(sendRuntime({ type: NOTICE_OPEN, id: n.id }))}>
                <Icon name="goTo" size={16} />
              </button>
              <button className="icon-button" role="menuitem" title="Dismiss" aria-label={`Dismiss: ${n.title}`} onClick={() => void sendRuntime({ type: NOTICE_DISMISS, id: n.id }).catch(report)}>
                <Icon name="close" size={16} />
              </button>
            </>}>
            {n.message && <span className="popup-row-sub wraps popup-waiting-text" title={n.message}>{n.message}</span>}
            <span className="popup-row-sub" title={n.conversation}>{[moreLine(n), n.conversation].filter(Boolean).join(' · ')}</span>
          </PopupRow>
        ))}
      </div>
    </>
  );
}
