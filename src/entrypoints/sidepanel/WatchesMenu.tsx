// The top bar's tab watches (browser.watch): those running, with the time left and Stop, and those
// ended since, until dismissed, each with its log; over them, the scripts in the background (ScriptsMenu).
// Always there: dimmed while there is none.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { browser } from 'wxt/browser';
import { limit } from '../../core/limits';
import { text } from '../../core/model-texts';
import type { SentText } from '../../core/types';
import { plural } from '../../core/util';
import { WATCH_CANCEL } from '../../core/protocol';
import { sendRuntime } from '../../core/runtime';
import { isGoing, latestFirst } from '../../script/runs';
import { watchKey } from '../../storage/watch';
import { Icon } from '../../ui/chat-icons';
import { Popover } from '../../ui/Popover';
import { useHeldConversations } from '../../ui/useHeld';
import { useStableCallback } from '../../ui/useStableCallback';
import { changeShown, lineTime, logForModel, logShown, newsShown } from '../../watches/log-text';
import { dismissEnded, endText, takeEnded, takeNews, loadEndedWatches, loadWatches, putBackEnded, putBackNews, unreadOf, watchCondition, WATCHES_ENDED_KEY, WATCHES_KEY, type EndedWatch, type Watch, type WatchEnd } from '../../watches/store';
import { changed, given, subscribe, wakeAgain } from './given';
import { scriptNewsDue, ScriptRow, scriptsMark, useScriptRuns } from './ScriptsMenu';

export function useWatches() {
  const [running, setRunning] = useState<Watch[]>([]);
  const [ended, setEnded] = useState<EndedWatch[]>([]);
  useEffect(() => {
    const reload = () => {
      void loadWatches().then(setRunning);
      void loadEndedWatches().then(setEnded);
    };
    reload();
    const offs = [watchKey('session', WATCHES_KEY, reload), watchKey('session', WATCHES_ENDED_KEY, reload)];
    return () => offs.forEach((off) => off());
  }, []);
  return { running, ended };
}

// The changes of a watch are told together: once it has been quiet for a moment, or not later than the most.
const QUIET_MS = 3000;
const MOST_MS = 15_000;
const NOTICE_LINES = 20; // of its log in one message; the rest is in the log

// When the chat of a running watch goes on with what it logged; none: nothing new, or not before it ends.
export function newsDue(w: Watch): number | undefined {
  const { lines } = unreadOf(w);
  if (!lines.length) return undefined;
  if (w.wake === 'change') return Math.min(lines.at(-1)!.at + QUIET_MS, lines[0]!.at + MOST_MS);
  if (w.wake === 'interval') return (w.wokeAt ?? w.createdAt) + (w.wakeMinutes ?? 1) * 60_000;
  return undefined;
}
const newsLines = (w: Watch) => {
  const { lines, dropped } = unreadOf(w);
  return { lines: lines.slice(-NOTICE_LINES), left: dropped + Math.max(0, lines.length - NOTICE_LINES) };
};
const givenVersion = () => given.version;

// The message a watch's chat goes on with, and the line the chat shows for it.
export async function watchMessage(w: Watch, end?: WatchEnd): Promise<SentText> {
  const tab = await browser.tabs.get(w.tabId).catch(() => undefined);
  const at = { id: w.id, tab_id: String(w.tabId), url: tab?.url ?? w.origin };
  const { lines, left } = newsLines(w);
  const log = logForModel(lines, left);
  const notice = { from: 'panel' as const, noticeLog: logShown(lines) };
  if (!end) return { ...notice, text: text('watch.news', { ...at, lines: log }), shown: `${w.title} · ${newsShown(lines, left)}`, noticeState: 'watching' };
  const met = end.kind === 'met';
  const said = met ? text('watch.ended', { ...at, end: endText(end), condition: watchCondition(w.spec) }) : text('watch.over', { ...at, end: endText(end) });
  return { ...notice, text: said + (lines.length ? text('watch.unread', { lines: log }) : ''), shown: `${w.title} · ${met ? 'met' : 'ended'}: ${endText(end)}`, noticeState: met ? 'done' : 'waiting' };
}

// What the watches set from this conversation tell it, to go on by itself, one at a time, while the chat
// can send (`ready`): that one ended, else what one logged once it is due (newsDue), as many times in a row
// as Settings → Limits lets notices wake it. `send` gets the message once this chat has taken it, and says
// whether it went; refused (a turn started meanwhile), it is put back, to go once the chat is ready again
// (not before: keyed on what it tells, putting it back does not run this again).
export function useWatchContinuation(conversationId: string, ready: boolean, send: (message: SentText) => boolean | undefined | Promise<boolean | undefined>) {
  const { running, ended } = useWatches();
  useSyncExternalStore(subscribe, givenVersion);
  const [now, setNow] = useState(Date.now);
  const over = ended.find((e) => !e.told && e.watch.wake !== 'never' && e.watch.conversationId === conversationId);
  const mayWake = given.notices < limit('panelNotices');
  const next = running
    .flatMap((w) => (w.conversationId === conversationId && newsDue(w) !== undefined ? [{ w, due: newsDue(w)! }] : []))
    .sort((a, b) => a.due - b.due)[0];
  const due = !over && mayWake ? next?.due : undefined;
  const news = due !== undefined && due <= now ? next!.w : undefined;
  useEffect(() => {
    if (due === undefined) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, due - Date.now()));
    return () => clearTimeout(timer);
  }, [due]);
  const tells = over ? `end:${over.watch.id}` : news && `news:${news.id}:${news.told}`;
  const goOn = useStableCallback(async () => {
    if (over) {
      const taken = await takeEnded(over.watch.id);
      if (taken && !(await send(await watchMessage(taken.watch, taken.end)))) await putBackEnded(taken);
      return;
    }
    const was = news && (await takeNews(news.id, true));
    if (!was) return;
    if (!unreadOf(was).lines.length) return; // another chat with this conversation open got it
    if (await send(await watchMessage(was))) {
      given.notices++;
      changed();
    } else await putBackNews(was);
  });
  useEffect(() => {
    if (tells && ready) void goOn();
  }, [tells, ready, goOn]);
}

// Under the conversation: a watch of it, or a script in the background, has news that no longer wakes it, past the times in a row it may.
export function WatchPaused({ conversationId }: { conversationId: string }) {
  const { running } = useWatches();
  const scripts = useScriptRuns();
  useSyncExternalStore(subscribe, givenVersion);
  const most = limit('panelNotices');
  const watching = running.some((w) => w.conversationId === conversationId && newsDue(w) !== undefined);
  if (!most || given.notices < most || !(watching || scripts.some((r) => r.conversationId === conversationId && scriptNewsDue(r) !== undefined))) return null;
  return (
    <div className="msg notice step-limit">
      Woken {plural(most, 'time')} in a row: {watching ? 'the tab watch' : 'the script'} goes on logging without waking the chat. <button onClick={wakeAgain}>Wake again</button>
    </div>
  );
}

// A met watch's Continue: off while its conversation is open in another chat (it goes on there).
export function ContinueButton({ conversationId, onOpen, openOff }: { conversationId: string; onOpen: (conversationId: string) => void; openOff?: OpenOff }) {
  const held = useHeldConversations().has(conversationId);
  return (
    <button className="menu-option" onClick={() => onOpen(conversationId)} disabled={!!openOff || held}
      title={held ? 'Its conversation is open in another chat: go on with it there' : openOffTitle(openOff, 'Open its conversation: it goes on there')}>Continue</button>
  );
}

// The change last logged and, opened, all of them; those the model has not got yet marked.
function WatchLog({ watch, open }: { watch: Watch; open: boolean }) {
  const [shown, setShown] = useState(open);
  const log = watch.log ?? [];
  const fresh = unreadOf(watch).lines.length;
  if (!log.length) return null;
  return (
    <div className="watch-log-block">
      <button className="link-button" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide log' : `Log (${log.length})`}</button>
      {shown && (
        <ol className="watch-log" aria-label={`Log of ${watch.title}`}>
          {log.map((l, i) => (
            <li key={`${l.at}-${i}`} className={i >= log.length - fresh ? 'new' : undefined}><time>{lineTime(l.at)}</time><span>{changeShown(l)}</span></li>
          ))}
        </ol>
      )}
    </div>
  );
}

const showTab = async (tabId: number) => {
  const tab = await browser.tabs.update(tabId, { active: true }).catch(() => undefined);
  if (tab) await browser.windows.update(tab.windowId, { focused: true });
};
const WAKE_SAID: Record<Watch['wake'], (w: Watch) => string> = {
  end: () => 'wakes the chat at the end',
  change: () => 'wakes the chat with each change',
  interval: (w) => `wakes the chat every ${w.wakeMinutes} min`,
  never: () => 'does not wake the chat',
};

const minutesLeft = (w: Watch) => Math.max(0, Math.ceil((w.expiresAt - Date.now()) / 60_000));

// `onOpen`: the conversation a met watch goes on with, when it is not the one open (it then goes on).
// Why no other conversation opens now: a turn runs in the open one, or it is being compacted.
export type OpenOff = 'busy' | 'compacting';
// What a button that opens a conversation says while it cannot (compacting), or `otherwise`.
export const openOffTitle = (openOff: OpenOff | undefined, otherwise: string) => (openOff === 'compacting' ? 'Not while this conversation is being compacted' : otherwise);

// `openOff`: not now, and why. `own`: only this conversation's (the Agents Panel, where another row may have the others).
// `onWrite`: puts a text in the chat's message box.
export function WatchesMenu({ currentId, own, onOpen, openOff, onWrite }: { currentId: string; own?: boolean; onOpen: (conversationId: string) => void; openOff?: OpenOff; onWrite: (text: string) => void }) {
  const all = useWatches();
  const listed = (conversationId?: string) => !own || conversationId === currentId;
  const running = all.running.filter((w) => listed(w.conversationId));
  const ended = all.ended.filter((e) => listed(e.watch.conversationId));
  const scripts = latestFirst(useScriptRuns().filter((r) => listed(r.conversationId)));
  const none = !running.length && !ended.length && !scripts.length;
  const mark = scriptsMark(scripts);
  const fresh = ended.some((e) => !e.told) || running.some((w) => unreadOf(w).lines.length > 0);
  const watches = running.length + ended.length > 0 && `Tab watches: ${running.length} running${ended.length ? `, ${ended.length} ended` : ''}`;
  const title = [scripts.length > 0 && `Scripts: ${scripts.filter(isGoing).length} running${mark ? ` (${mark.said})` : ''}`, watches].filter(Boolean).join(' · ') || 'Scripts and tab watches: none running';
  return (
    <Popover title={title} className={`watch-button${mark ? ' counted' : ''}${none ? ' none' : ''}`} label={<><Icon name="watch" size={16} />{mark && <span className="watch-count">{mark.shown}</span>}{fresh && <span className="watch-dot" aria-hidden />}</>}>
      {(close) => (
        <div className="menu watches-menu" aria-label={scripts.length ? 'Scripts and tab watches' : 'Tab watches'}>
          {none && <p className="hint watches-none">No script or tab watch is running.</p>}
          {scripts.length > 0 && <div className="menu-section">Scripts</div>}
          {scripts.map((r, i) => (
            <ScriptRow key={r.id} run={r} open={i === 0} here={r.conversationId === currentId} onWrite={(text) => { onWrite(text); close(); }}
              goOn={<ContinueButton conversationId={r.conversationId} onOpen={onOpen} openOff={openOff} />} />
          ))}
          {scripts.length > 0 && watches && <div className="menu-section">Tab watches</div>}
          {running.map((w) => (
            <div key={w.id} className="watch-row">
              <div className="watch-text">
                <strong>{w.title}</strong>
                <span className="hint">Until {watchCondition(w.spec)} · {minutesLeft(w)} min left · {WAKE_SAID[w.wake](w)}</span>
              </div>
              {unreadOf(w).lines.length > 0 && <span className="watch-new" title="Changes the model has not got yet">{unreadOf(w).lines.length} new</span>}
              <button className="menu-option" onClick={() => void showTab(w.tabId)}>Go to tab</button>
              <button className="menu-option" onClick={() => void sendRuntime({ type: WATCH_CANCEL, id: w.id })}>Stop</button>
              <WatchLog watch={w} open />
            </div>
          ))}
          {ended.map((e) => (
            <div key={e.watch.id} className="watch-row ended">
              <div className="watch-text">
                <strong>{e.watch.title}</strong>
                <span className="hint">{e.end.kind === 'met' ? 'Met: ' : 'Ended: '}{endText(e.end)}</span>
              </div>
              {!e.told && e.watch.wake !== 'never' && e.watch.conversationId && e.watch.conversationId !== currentId && (
                <ContinueButton conversationId={e.watch.conversationId} onOpen={onOpen} openOff={openOff} />
              )}
              <button className="menu-option" onClick={() => void dismissEnded(e.watch.id)}>Dismiss</button>
              <WatchLog watch={e.watch} open={false} />
            </div>
          ))}
        </div>
      )}
    </Popover>
  );
}
