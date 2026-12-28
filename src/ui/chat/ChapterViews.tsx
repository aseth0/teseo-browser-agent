// The chat's chapters (chapters.ts): the pin under a message that starts one, the divider with its
// title above that message (the title typed there), and the contents that bring one into view.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import type { Message } from '../../core/types';
import { Icon } from '../chat-icons';
import { IconButton } from '../icons';
import { keyOf } from '../keys';
import { menuKeys, useDismiss } from '../MenuButton';
import { isEnter } from '../../look/enter';
import { CHAPTER_TITLE_MAX, chapterOf, chaptersOf, chapterTitle, defaultChapterTitle } from './chapters';
import { ChatActionsContext } from './contexts';
import { FoldContext } from './useFold';

// The message whose chapter title is being typed, in this chat: one at a time. By its key (ui/keys),
// which its copies keep while the turn goes on (its context added, its phases kept).
interface ChapterEditing {
  editing?: string;
  edit: (m: Message | undefined) => void;
}
const ChapterEditContext = createContext<ChapterEditing>({ edit: () => {} });

export function ChapterEditProvider({ children }: { children: ReactNode }) {
  const [editing, setEditing] = useState<string>();
  const value = useMemo(() => ({ editing, edit: (m: Message | undefined) => setEditing(m && keyOf(m)) }), [editing]);
  return <ChapterEditContext.Provider value={value}>{children}</ChapterEditContext.Provider>;
}

// Where the contents find a chapter's divider.
const DIVIDER_ATTR = 'data-chapter';

// Under a message: starts a chapter there, or with one, edits its title. None where the chat only
// shows the conversation (a preview).
export function ChapterPin({ message }: { message: Message }) {
  const { setChapter } = useContext(ChatActionsContext);
  const { edit } = useContext(ChapterEditContext);
  if (!setChapter) return null;
  const title = chapterOf(message);
  const label = title ? `Chapter "${title}": edit its title` : 'Start a chapter here';
  return <IconButton label={label} icon={<Icon name="pin" />} pressed={!!title} onClick={() => edit(message)} />;
}

// Above a message (`message`: the history's): its chapter's divider, or the title being typed.
export function ChapterDivider({ message }: { message: Message }) {
  const { setChapter } = useContext(ChatActionsContext);
  const { editing, edit } = useContext(ChapterEditContext);
  if (setChapter && editing === keyOf(message)) return <ChapterTitleInput message={message} onSave={(title) => { setChapter(message, title); edit(undefined); }} onCancel={() => edit(undefined)} />;
  const title = chapterOf(message);
  if (!title) return null;
  // A group, not a separator: a separator's content is not exposed, its buttons included.
  return (
    <div className="chapter-divider" role="group" aria-label={`Chapter: ${title}`} {...{ [DIVIDER_ATTR]: keyOf(message) }}>
      <span className="chapter-title">
        <Icon name="pin" size={12} />
        {setChapter ? (
          <button type="button" className="link-button" title="Edit the chapter's title" onClick={() => edit(message)}>{title}</button>
        ) : (
          <span>{title}</span>
        )}
        {setChapter && (
          <button type="button" className="chapter-remove" title="Remove this chapter (the messages stay)" aria-label={`Remove the chapter "${title}" (the messages stay)`}
            onClick={() => setChapter(message, undefined)}>
            <Icon name="close" size={12} />
          </button>
        )}
      </span>
    </div>
  );
}

// The title typed in place of the divider: Enter or leaving the field keeps it (empty: the message's
// first words), Escape leaves the chapter as it was.
function ChapterTitleInput({ message, onSave, onCancel }: { message: Message; onSave: (title: string) => void; onCancel: () => void }) {
  const done = useRef(false);
  const finish = (save: string | undefined) => {
    if (done.current) return;
    done.current = true;
    if (save === undefined) onCancel();
    else onSave(chapterTitle(save, message));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (isEnter(e)) {
      e.preventDefault();
      finish(e.currentTarget.value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finish(undefined);
    }
  };
  return (
    <div className="chapter-divider editing">
      <span className="chapter-title">
        <Icon name="pin" size={12} />
        <input type="text" className="chapter-input" aria-label="Chapter title" title="Enter keeps it, Escape cancels" maxLength={CHAPTER_TITLE_MAX}
          defaultValue={chapterOf(message) ?? defaultChapterTitle(message)} placeholder={defaultChapterTitle(message)}
          autoFocus onFocus={(e) => e.currentTarget.select()} onKeyDown={onKeyDown} onBlur={(e) => finish(e.currentTarget.value)} />
      </span>
    </div>
  );
}

// The conversation's chapters, from a button at the top of the chat that shows once there is one:
// choosing one brings its divider into view. The one you are reading (the last divider above the top
// of the chat) is marked. `scroller`: the chat's list of messages.
export function ChapterContents({ history, scroller }: { history: Message[]; scroller: RefObject<HTMLElement | null> }) {
  const chapters = useMemo(() => chaptersOf(history), [history]);
  const fold = useContext(FoldContext);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = (by: 'click' | 'escape' | 'choice') => {
    setOpen(false);
    if (by !== 'click') button.current?.focus();
  };
  useDismiss(ref, open, close);
  // Opened, on the chapter you are reading (else the first).
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>(`[data-at="${Math.max(current, 0)}"]`)?.focus({ preventScroll: true });
  }, [open, current]);
  useEffect(() => {
    if (!chapters.length) setOpen(false);
  }, [chapters.length]);
  if (!chapters.length) return null;

  const dividerOf = (m: Message) => scroller.current?.querySelector<HTMLElement>(`[${DIVIDER_ATTR}="${keyOf(m)}"]`) ?? undefined;
  const toggle = () => {
    if (open) return close('choice');
    const top = (scroller.current?.getBoundingClientRect().top ?? 0) + 48;
    setCurrent(chapters.findLastIndex((c) => (dividerOf(c.message)?.getBoundingClientRect().top ?? Infinity) <= top));
    setOpen(true);
  };
  const go = (m: Message) => {
    close('choice');
    // One in the folded part (fold.ts) is drawn first, from it to the end.
    const scroll = () => dividerOf(m)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (fold) fold.reveal(m, scroll);
    else scroll();
  };
  const label = `Chapters (${chapters.length})`;
  return (
    <div className="chapter-contents" ref={ref}>
      <button ref={button} type="button" className="icon-button chapter-contents-button" title={label} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        <Icon name="chapters" /> {chapters.length}
      </button>
      {open && (
        <div className="chapter-contents-panel" role="menu" aria-label="Chapters" onKeyDown={menuKeys} ref={panel}>
          {chapters.map((c, i) => {
            const folded = !!fold?.isFolded(c.message);
            return (
            <button key={keyOf(c.message)} type="button" role="menuitem" data-at={i} className={`menu-option chapter-option${i === current ? ' current' : ''}${c.compacted ? ' compacted' : ''}`}
              aria-current={i === current || undefined} onClick={() => go(c.message)}
              title={`${c.title}${c.compacted ? ': compacted (the model gets it trimmed or summarized; the chat keeps it whole)' : ''}${folded ? `${c.compacted ? ';' : ':'} folded (choosing it shows the conversation from there on)` : ''}`}>
              <span className="chapter-number">{i + 1}</span>
              <span className="chapter-name">{c.title}</span>
              {(folded || c.compacted) && <span className="chapter-note">{[folded && 'folded', c.compacted && 'compacted'].filter(Boolean).join(' · ')}</span>}
            </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
