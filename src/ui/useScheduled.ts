// The scheduled tasks (scheduled/store), each one's log and state, kept up to date: for the Agents Panel's
// Scheduled page, its sidebar's badge and Home.
import { loadRuns, loadStates, onRunsChanged, taskStore } from '../scheduled/store';
import type { TaskRun, TaskState } from '../scheduled/types';
import { useCollectionState } from './useCollection';
import { useReload } from './useLive';

export interface ScheduledRuns {
  runs: Record<string, TaskRun[]>;
  states: Record<string, TaskState>;
}
const NONE: ScheduledRuns = { runs: {}, states: {} };

export function useScheduled() {
  const { items: tasks, loaded } = useCollectionState(taskStore);
  const { runs, states } = useReload<ScheduledRuns>(
    async () => {
      const [r, s] = await Promise.all([loadRuns(), loadStates()]);
      return { runs: r, states: s };
    },
    (again) => onRunsChanged(again),
    NONE,
    '[scheduled]',
  );
  return { tasks, loaded, runs, states };
}
