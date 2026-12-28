// agent.send to a row an agent started (agents/panel): the message waits for its chat (rows 'give'). A
// stopped row (the page was reloaded: manager/saved) goes on first, as the user's resume does, without
// taking the user to it: on its tab while it can, else with no page (its agent opens a tab of its own when it
// needs one). One whose turn the user stopped does not go on: the agent is told so, by the row's title, as
// one whose conversation another chat has open.
import type { Dispatch } from 'react';
import type { PanelMessage } from './protocol';
import { canResumeOn } from './saved';
import { panelRowOf, rowTitle, startedRow, takenTabs, type Row, type RowsAction } from './rows';

export interface ResumeChecks {
  tab: (tabId: number) => Promise<{ id?: number; url?: string } | undefined>;
  held: () => Promise<ReadonlyMap<string, unknown>>; // the conversations another chat has open
}

export async function giveToRow(row: Row, message: PanelMessage, rows: () => Row[], dispatch: Dispatch<RowsAction>, checks: ResumeChecks): Promise<{ when: 'now' | 'later' } | { stopped: string; byUser?: true }> {
  if (!row.stopped && row.status?.stoppedByUser && row.status.state === 'idle') return { stopped: rowTitle(row) ?? '', byUser: true };
  if (!row.stopped) {
    dispatch({ type: 'give', key: row.key, message });
    // Read now when no turn runs in it and no card waits: it answered, failed, or stopped at its step limit.
    const { state } = panelRowOf(row);
    return { when: state === 'done' || state === 'failed' || (state === 'waiting' && row.status?.state === 'idle') ? 'now' : 'later' };
  }
  const id = row.conversationId;
  const [tab, held] = await Promise.all([row.tabId === undefined ? undefined : checks.tab(row.tabId), checks.held()]);
  const onTab = canResumeOn(row, tab, takenTabs(rows()));
  if (!id || held.has(id) || (!onTab && !startedRow(row))) return { stopped: rowTitle(row) ?? '' };
  dispatch({ type: 'resume', key: row.key, tabId: onTab ? row.tabId : undefined, agentId: row.agentId, select: false });
  dispatch({ type: 'give', key: row.key, message });
  return { when: 'later' };
}
