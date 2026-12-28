// The Agents Panel opened (or brought to the front) at a scheduled task's page: from a notification's click.
// The page takes the task to show from storage.session (SCHEDULED_SHOW) as it opens, or as it changes.
import { browser } from 'wxt/browser';
import { openManager } from '../browser/open-manager';
import { SCHEDULED_SHOW } from '../scheduled/protocol';

export async function showScheduledTask(taskId: string): Promise<void> {
  await browser.storage.session.set({ [SCHEDULED_SHOW]: { taskId, at: Date.now() } });
  await openManager();
}
