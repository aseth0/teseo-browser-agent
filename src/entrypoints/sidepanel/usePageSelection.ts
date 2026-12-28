import { useState } from 'react';
import { agentAllows, type AgentProfile } from '../../agents/profiles';
import { hostOf } from '../../core/util';
import type { Settings } from '../../storage/settings';
import { includePageOn } from '../../storage/settings-select';
import { useSelection } from './SelectionChip';
import type { PageTarget } from './usePageTarget';

// Whether the page goes with the next message (sidepanel/Chat), and the text selected on it. `refresh`:
// read again when it changes (the history's length).
export function usePageSelection(settings: Settings, page: PageTarget, profile: AgentProfile | undefined, refresh: unknown) {
  const includePage = includePageOn(settings);
  // The selected text goes with the page block, when the page goes (an agent that uses only its
  // sites gets it only there); its chip leaves it out of the next message, or puts it back.
  const pageGoes = includePage && page.access === 'ok' && (!profile || agentAllows(profile, hostOf(page.url)));
  // Why the site templates read here are not sent: the page off, or an agent without the site.
  const pageWithheld = !includePage ? '"Page" is off' : profile && !pageGoes ? `${profile.name} was not given this site (the selector beside it)` : undefined;
  const selection = useSelection(page, pageGoes, refresh);
  const [skippedSelection, setSkippedSelection] = useState<string>();
  const noSelection = !!selection && skippedSelection === selection.text;
  return { includePage, pageWithheld, selection, noSelection, setSkippedSelection };
}

// The page button beside the page bar: the user's setting, except with no page (a chat of the Agents Panel
// before its agent opens a tab, a started agent's session with none), where nothing of a page goes, so it
// shows off and cannot be switched on.
export function pageToggleOf(includePage: boolean, page: Pick<PageTarget, 'access' | 'unassigned'>): { pressed: boolean; disabled: boolean; label: string } {
  if (page.access === 'none' && page.unassigned) return { pressed: false, disabled: true, label: 'Attach the active page to each message: off, the chat has no page (None in its tab picker)' };
  if (page.access === 'none') return { pressed: false, disabled: true, label: 'Attach the active page to each message: no page yet (it goes once this chat has one)' };
  return { pressed: includePage, disabled: false, label: `Attach the active page to each message: ${includePage ? 'on' : 'off'}` };
}
