// A conversation's title as a field in its row (the chat's history, the Agents Panel's lists): Enter or leaving it
// saves, Escape does not. Left as it was, nothing is saved: an automatic title stays automatic. Empty, it goes back
// to that one (history/store renameConversation).
import { useRef } from 'react';
import { isEnter } from '../look/enter';

interface Props {
  title: string; // the current one, selected
  draft?: string; // what was typed so far, when its row is drawn anew elsewhere in its list
  onDraft?: (typed: string) => void;
  onSave: (title: string) => void;
  onCancel: () => void;
}

export function RenameInput({ title, draft, onDraft, onSave, onCancel }: Props) {
  const over = useRef(false); // Enter, then the blur of the field going
  const end = (typed?: string) => {
    if (over.current) return;
    over.current = true;
    if (typed === undefined || typed.trim() === title.trim()) onCancel();
    else onSave(typed);
  };
  return (
    <input className="history-rename" defaultValue={draft ?? title} aria-label="New title" autoFocus
      onFocus={(e) => draft === undefined && e.currentTarget.select()}
      onChange={(e) => onDraft?.(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (isEnter(e)) end(e.currentTarget.value);
        if (e.key !== 'Escape') return;
        e.stopPropagation(); // not the panel around it
        end();
      }}
      onBlur={(e) => end(e.currentTarget.value)} />
  );
}
