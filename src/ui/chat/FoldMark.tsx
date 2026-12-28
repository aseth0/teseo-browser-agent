// The mark a long conversation's older turns are folded behind (fold.ts), above the first turn drawn:
// how many they are, from when to when and the chapters started in them, and what opens them. With more
// drawn than the setting says, a chip over the chat folds them again.
import { useContext, useEffect, useState } from 'react';
import { plural } from '../../core/util';
import { foldDates, FOLD_STEP } from './fold';
import { FoldContext } from './useFold';

export function FoldMark() {
  const fold = useContext(FoldContext);
  const finding = useFindPressed(!!fold?.folded);
  if (!fold) return null;
  const { folded, working } = fold;
  const dates = folded ? foldDates(folded.since, folded.until) : '';
  return (
    <>
      {fold.opened && (
        <div className="fold-again" role="status">
          <span>{fold.turns - (folded?.turns ?? 0)} of {plural(fold.turns, 'turn')} shown</span>
          <button type="button" className="link-button" onClick={fold.again} title="Fold the earlier turns again: only the last ones stay drawn">Fold again</button>
        </div>
      )}
      {folded && (
        <div className="fold-mark" role="group" aria-label="Earlier turns, folded"
          title="Not drawn, to keep a long conversation light: the model, the saved conversation and what you copy or export have them all (Settings → Appearance → Long conversations)">
          <div className="fold-line">
            <strong>{plural(folded.turns, 'earlier turn')}</strong>
            {dates && <span>· {dates}</span>}
            {folded.chapters > 0 && <span>· {plural(folded.chapters, 'chapter')}</span>}
          </div>
          {working && working.count > 0 && (
            <div className="fold-note">
              <span className="session-dot working" aria-hidden="true" />
              <span>{working.count === 1 ? '1 agent started there still works' : `${working.count} agents started there still work`}</span>
              {working.open && <><span aria-hidden="true">·</span><button type="button" className="link-button" onClick={working.open} title="Open its session">Open</button></>}
            </div>
          )}
          {finding && (
            <div className="fold-note">
              <span>Find in page does not look in them</span><span aria-hidden="true">·</span>
              <button type="button" className="link-button" onClick={fold.all}>Show all to search</button>
            </div>
          )}
          <div className="fold-buttons">
            {folded.turns > FOLD_STEP && <button type="button" onClick={fold.more}>Show {FOLD_STEP} more</button>}
            {folded.chapter && folded.chapter.at > 0 && (
              <button type="button" className="fold-to-chapter" onClick={fold.toChapter} title={`Show from where the chapter "${folded.chapter.title}" starts`}>
                To “<span>{folded.chapter.title}</span>”
              </button>
            )}
            <button type="button" onClick={fold.all} title="Show every turn: a long conversation is slower to draw">{folded.turns > FOLD_STEP ? 'All' : `Show all ${folded.turns}`}</button>
          </div>
        </div>
      )}
    </>
  );
}

// Whether find-in-page was asked for (Ctrl+F, ⌘F) while turns are folded: it only looks in what is drawn.
function useFindPressed(on: boolean): boolean {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!on) return setPressed(false);
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') setPressed(true);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [on]);
  return pressed;
}
