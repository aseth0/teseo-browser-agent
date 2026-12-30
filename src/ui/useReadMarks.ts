// What says which saved conversations are unread (history/read-marks), kept up to date for a list; and a
// conversation read while it is on screen.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { bestEffort } from '../core/errors';
import { loadReadMarks, markRead, onReadMarksChanged } from '../history/read-marks';
import { hasNews, type ReadMarks } from '../history/unread';

export function useReadMarks(): ReadMarks {
  const [marks, setMarks] = useState<ReadMarks>({});
  useEffect(() => {
    let told = false; // a change told meanwhile is newer than what the first read finds
    const off = onReadMarksChanged((m) => {
      told = true;
      setMarks(m);
    });
    void bestEffort(loadReadMarks(), 'read-marks').then((m) => m && !told && setMarks(m));
    return off;
  }, []);
  return marks;
}

// While `onScreen`: read as it comes on screen, and again when something happens in it. Marked unread by hand
// meanwhile, it stays so until it is next opened.
export function useKeepRead(id: string | undefined, onScreen: boolean): void {
  useEffect(() => {
    if (!id || !onScreen) return;
    const read = () => void bestEffort(markRead(id), 'read-marks');
    read();
    return onReadMarksChanged((marks) => hasNews(marks[id]) && read());
  }, [id, onScreen]);
}

const watchVisible = (cb: () => void) => {
  document.addEventListener('visibilitychange', cb);
  return () => document.removeEventListener('visibilitychange', cb);
};
// This page is visible: its tab the window's active one, the window not minimized.
export const usePageVisible = (): boolean => useSyncExternalStore(watchVisible, () => document.visibilityState === 'visible');
