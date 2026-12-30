// A conversation open in another chat now (the side panel, a chat in a tab, or floating on a page), as
// the agent manager shows it: to read only. Two chats never have the same conversation open (both would
// save it, history/held); it goes on in the one that has it. Read here, it is read (history/unread).
import { useEffect, useMemo, useState } from 'react';
import type { Holder } from '../../history/held';
import { loadConversation, onConversationsChanged, type Conversation } from '../../history/store';
import { plainTitle } from '../../history/title-links';
import { ChatHistory, toolResultsById } from '../../ui/ChatMessages';
import { useKeepRead, usePageVisible } from '../../ui/useReadMarks';
import { useShowsConversation } from '../../ui/useShowsConversation';

const WHERE: Record<Holder, string> = { chat: 'the side panel (or a chat in a tab)', floating: 'a chat floating on a page', manager: 'this page' };

export function HeldPane({ conversationId, holder }: { conversationId: string; holder: Holder }) {
  const [conv, setConv] = useState<Conversation>();
  const visible = usePageVisible();
  useKeepRead(conversationId, visible);
  useShowsConversation(conversationId, visible);
  useEffect(() => {
    let current = true;
    const read = () => void loadConversation(conversationId).then((c) => current && setConv(c), () => undefined);
    read();
    const off = onConversationsChanged(read); // it goes on there: shown as it is saved
    return () => {
      current = false;
      off();
    };
  }, [conversationId]);
  const results = useMemo(() => toolResultsById(conv?.history ?? []), [conv]);
  return (
    <div className="held-pane">
      <div className="held-head">
        <strong>{conv ? plainTitle(conv.title) : ''}</strong>
        <span className="muted small">Open in {WHERE[holder]} now: it goes on there. Here you can read it; close it there to go on with it here.</span>
      </div>
      <div className="messages">{conv && <ChatHistory history={conv.history} results={results} running={false} format="markdown" />}</div>
    </div>
  );
}
