// What the chats of the Agents Panel tell of their runs (MANAGER_RUN), as they told last, by row: a room's
// moderator's whole conversation, and its tasks' agents' runs. Apart from the rows: a run is told several times a
// second while it streams, and only what shows it (a room's channel) draws again.
import type { LiveSegment } from '../core/live';
import type { Message } from '../core/types';

export interface ToldRun {
  messages: Message[];
  live: LiveSegment[];
  working: boolean;
}

export interface Runs {
  get: (key: string) => ToldRun | undefined;
  set: (key: string, run: ToldRun) => void;
  keep: (keys: ReadonlySet<string>) => void; // those of rows gone are forgotten
  subscribe: (l: () => void) => () => void;
}

export function createRuns(): Runs {
  const runs = new Map<string, ToldRun>();
  const listeners = new Set<() => void>();
  const tell = () => [...listeners].forEach((l) => l());
  return {
    get: (key) => runs.get(key),
    set: (key, run) => {
      runs.set(key, run);
      tell();
    },
    keep: (keys) => {
      const gone = [...runs.keys()].filter((k) => !keys.has(k));
      gone.forEach((k) => runs.delete(k));
      if (gone.length) tell();
    },
    subscribe: (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}
