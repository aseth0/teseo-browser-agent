// The project a chat is of (projects/store). A conversation saved for the first time is saved with it, and a
// run carries it. Chosen in the chat (the page bar's picker); a saved conversation opened brings its own, and
// a new one starts with none. In the Agents Panel: the one its row was started in (floating-frame's
// MANAGER_PROJECT) until another is chosen, which the page is told (it moves the row and its conversation),
// or until its row is moved (the page tells the chat); a new conversation there stays in its row's.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { setProject } from '../../history/store';
import { useConversations } from '../../ui/useConversations';
import { MANAGER, MANAGER_PROJECT } from '../../ui/floating-frame';
import { MANAGER_IN_PROJECT } from '../../manager/protocol';

const chosen: { set: boolean; id?: string } = { set: false };
const listeners = new Set<() => void>();

export const chatProject = (): string | undefined => (chosen.set ? chosen.id : MANAGER_PROJECT);

function set(id: string | undefined) {
  if (id === chatProject()) return;
  chosen.set = true;
  chosen.id = id;
  for (const l of listeners) l();
}

// Chosen in the chat: its conversation moves if saved (in the Agents Panel, by the page, told of it).
export function chooseChatProject(id: string | undefined, conversationId: string): Promise<void> {
  set(id);
  if (!MANAGER) return setProject(conversationId, id);
  window.parent.postMessage({ type: MANAGER_IN_PROJECT, ...(id && { projectId: id }) }, location.origin);
  return Promise.resolve();
}

// The chat follows the conversation it shows: a saved one's project (as it is now: moved elsewhere, it
// changes here), and none for a new one after another (not in the Agents Panel: its row's).
// No conversation: nothing followed (a view of another's session, which is not the chat's).
export function useConversationProject(conversationId: string | undefined) {
  const saved = useConversations().find((c) => c.id === conversationId);
  const [known, projectId] = [!!saved, saved?.projectId];
  const shown = useRef(conversationId);
  useEffect(() => {
    if (conversationId === undefined) return;
    const another = shown.current !== conversationId;
    shown.current = conversationId;
    if (known) set(projectId);
    else if (another && !MANAGER) set(undefined);
  }, [conversationId, known, projectId]);
}

if (MANAGER)
  window.addEventListener('message', (e) => {
    const data = e.data as { type?: unknown; projectId?: unknown } | undefined;
    if (e.origin !== location.origin || e.source !== window.parent || data?.type !== MANAGER_IN_PROJECT) return;
    set(typeof data.projectId === 'string' && data.projectId ? data.projectId : undefined);
  });

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useChatProject = () => useSyncExternalStore(subscribe, chatProject);
