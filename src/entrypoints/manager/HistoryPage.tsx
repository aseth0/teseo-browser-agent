// The History's page of the Agents Panel (the sidebar's More → History): the conversations kept, as a list
// (pinned first, then by day, a page at a time) or on the calendar (month, week or day), whichever was last
// chosen in this browser. Its filter (manager/list-filter) is on its head, and is both views'.
import { useState, type ReactNode } from 'react';
import { Calendar, type CalendarProps } from './Calendar';
import { SessionList, type SessionListProps } from './SessionList';

type HistoryView = 'list' | 'calendar';
const VIEWS: readonly HistoryView[] = ['list', 'calendar'];
const VIEW_NAME: Record<HistoryView, string> = { list: 'List', calendar: 'Calendar' };
const VIEW_KEY = 'manager:history-view';

function useHistoryView(): [HistoryView, (v: HistoryView) => void] {
  const [view, setView] = useState<HistoryView>(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'calendar' ? 'calendar' : 'list';
    } catch {
      return 'list';
    }
  });
  const set = (v: HistoryView) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // kept for this visit only
    }
  };
  return [view, set];
}

interface Props extends Omit<SessionListProps, 'only' | 'historyTool' | 'body'> {
  filter: ReactNode; // the filter's button
  calendar: Pick<CalendarProps, 'sessions' | 'projects' | 'marked' | 'onOpen'>; // what the calendar shows: the sessions the filter lists, open here or not
}

export function HistoryPage({ filter, calendar, ...list }: Props) {
  const [view, setView] = useHistoryView();
  const tool = (
    <>
      <div className="calendar-views history-views" role="group" aria-label="Show as">
        {VIEWS.map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{VIEW_NAME[v]}</button>)}
      </div>
      {filter}
    </>
  );
  return (
    <div className={`overview manager-history-page ${view}`}>
      <SessionList {...list} only="history" historyTool={tool} body={view === 'calendar' ? <Calendar {...calendar} now={list.now} label="Calendar" /> : undefined} />
    </div>
  );
}
