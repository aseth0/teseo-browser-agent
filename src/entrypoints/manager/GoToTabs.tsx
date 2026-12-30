// "Go to its tab", on a session's card (Home, a project's page): the tab it works on, or its background tasks',
// a button for each (manager/sessions goTo). None: no tab to go to.
import { goToTab } from '../../manager/tabs';
import type { Session, TabLink } from '../../manager/sessions';
import { Icon } from '../../ui/chat-icons';

export const goToLabel = ({ of }: TabLink) => (of ? `Go to the tab of ${of}` : 'Go to its tab');

export const GoToTabs = ({ session }: { session: Session }) => (
  <>
    {session.goTo?.map((to, i) => <button key={i} onClick={() => void goToTab(to.tabId)}><Icon name="goTo" /> {goToLabel(to)}</button>)}
  </>
);
