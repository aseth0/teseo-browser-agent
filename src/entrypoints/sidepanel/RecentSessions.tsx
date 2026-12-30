// The empty chat's recent sessions (sidepanel/MentionsHelp): the saved conversations last touched today or, none
// yet, those of the last day with any (history/recent). First the ones that open here, a click opening one in this
// chat; then those open in another chat now (history/held), each under where it is, with a button that goes there.
import { useEffect, useState } from 'react';
import { SHOW_OPEN_CHAT } from '../../core/protocol';
import { sendRuntime } from '../../core/runtime';
import { plural } from '../../core/util';
import { heldElsewhere, type Holder } from '../../history/held';
import { dayName, isYesterday, recentDay, startOfDay } from '../../history/recent';
import { agentNames, type ConversationMeta } from '../../history/store';
import { plainTitle } from '../../history/title-links';
import { historyOn } from '../../storage/settings-select';
import { Icon, type ChatIconName } from '../../ui/chat-icons';
import { useSettingsContext } from '../../ui/settings-context';
import { useAttempt } from '../../ui/useAttempt';
import { useReadConversations } from '../../ui/useConversations';
import { useHeldConversations } from '../../ui/useHeld';
import { useWhereOpen, whereText, type WhereOpen } from '../../ui/useWhereOpen';

const SHOWN = 6; // then "Show N more"
const DAY_CHECK_MS = 60_000;

const WHERE_ICON: Record<WhereOpen['in'], ChatIconName> = { manager: 'agents', tab: 'tab', window: 'panel', full: 'fullChat', unknown: 'comment' };
const timeOf = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

async function goTo(conversationId: string): Promise<void> {
  const reply = await sendRuntime({ type: SHOW_OPEN_CHAT, conversationId });
  if (!reply?.shown) throw new Error('The chat that has it did not answer. Once it is closed, its session opens here.');
}

export function RecentSessions({ currentId, onOpen }: { currentId?: string; onOpen: (conversationId: string) => Promise<void> }) {
  const { settings } = useSettingsContext();
  const list = useReadConversations();
  const held = useHeldConversations();
  const now = useToday();
  const [all, setAll] = useState(false);
  const { failed, attempt } = useAttempt();

  const recent = recentDay((list ?? []).filter((c) => c.id !== currentId), now);
  const sessions = recent?.sessions ?? [];
  const shown = all ? sessions : sessions.slice(0, SHOWN);
  const elsewhere = shown.flatMap((c) => {
    const holder = heldElsewhere(held, c.id, currentId);
    return holder ? [{ c, holder }] : [];
  });
  const where = useWhereOpen(new Map(elsewhere.map(({ c, holder }) => [c.id, holder])));
  const here = shown.filter((c) => !elsewhere.some((e) => e.c.id === c.id));

  if (!list) return null; // being read
  if (!recent) {
    return (
      <p className="recent-note">
        No saved sessions yet.<br />
        {historyOn(settings) ? 'What you talk about in a chat will be listed here.' : 'The history is off: conversations are not saved (Settings → History).'}
      </p>
    );
  }
  const today = recent.day === startOfDay(now);
  return (
    <>
      <div className="mentions-help-title">{dayName(recent.day, now)} · {plural(sessions.length, 'session')}</div>
      {!today && <p className="recent-note">No sessions today yet. {isYesterday(recent.day, now) ? "These are yesterday's." : 'These are from the last day with any.'}</p>}
      {failed && <p className="error-text" role="alert">{failed}</p>}
      {here.length > 0 && (
        <section aria-label="Pick up where you left off">
          <div className="recent-group"><span className="recent-dot" />Pick up where you left off</div>
          {here.map((c) => (
            <button key={c.id} className="recent-row" onClick={() => attempt(onOpen(c.id))} title={`${plainTitle(c.title)}\nOpen and go on with it`}>
              <SessionLine c={c} />
            </button>
          ))}
        </section>
      )}
      {elsewhere.length > 0 && (
        <section aria-label="Open somewhere else now">
          <div className="recent-group"><span className="recent-dot held" />Open somewhere else now</div>
          {elsewhere.map(({ c, holder }) => <HeldSession key={c.id} c={c} where={where.get(c.id) ?? firstWhere(holder)} onGo={() => attempt(goTo(c.id))} />)}
        </section>
      )}
      {sessions.length > shown.length && <button className="link-button recent-more" onClick={() => setAll(true)}>Show {sessions.length - shown.length} more</button>}
    </>
  );
}

// Until its chat answers where it is.
const firstWhere = (holder: Holder): WhereOpen => (holder === 'manager' ? { in: 'manager' } : { in: 'unknown' });

function HeldSession({ c, where, onGo }: { c: ConversationMeta; where: WhereOpen; onGo: () => void }) {
  const text = whereText(where);
  return (
    <div className="recent-card" role="group" aria-label={`${plainTitle(c.title)}: ${text}`}>
      <div className="recent-card-head">
        <Icon name={WHERE_ICON[where.in]} size={12} />
        <span className="recent-where" title={text}>{text}</span>
        <button onClick={onGo} aria-label={`Go to ${plainTitle(c.title)}`} title="Show it where it is open">Go to it</button>
      </div>
      <div className="recent-row" title={plainTitle(c.title)}><SessionLine c={c} /></div>
    </div>
  );
}

// Its time, title and agent, and where it was held: the site it started on, or the Agents Panel.
function SessionLine({ c }: { c: ConversationMeta }) {
  const from = c.origin === 'manager' ? 'Agents Panel' : c.site;
  return (
    <>
      <time dateTime={new Date(c.updatedAt).toISOString()}>{timeOf(c.updatedAt)}</time>
      <span className="recent-title">{c.startedBy !== undefined && <span title="Started in the background by the agent of another conversation">↳ </span>}{plainTitle(c.title)}</span>
      <span className="recent-meta">{[agentNames(c), from].filter(Boolean).join(' · ')}</span>
    </>
  );
}

// The start of today, again once the day changes with the chat open.
function useToday(): number {
  const [today, setToday] = useState(() => startOfDay(Date.now()));
  useEffect(() => {
    const t = setInterval(() => setToday(startOfDay(Date.now())), DAY_CHECK_MS);
    return () => clearInterval(t);
  }, []);
  return today;
}
