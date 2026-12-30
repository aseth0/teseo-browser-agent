// The tabs open now, by id, for "Go to its tab" (manager/sessions goTo): but this page's own, where a room's
// moderator is: going there would do nothing. None while they are not read yet.
import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { bestEffort } from '../../core/errors';

export function useOpenTabs(): ReadonlySet<number> | undefined {
  const [open, setOpen] = useState<ReadonlySet<number>>();
  useEffect(() => {
    let last = 0; // the latest read asked for: an older one that comes later is dropped
    const read = () => {
      const mine = ++last;
      void bestEffort(Promise.all([browser.tabs.query({}), browser.tabs.getCurrent()]).then(([tabs, own]) => {
        if (mine === last) setOpen(new Set(tabs.flatMap((t) => (t.id === undefined || t.id === own?.id ? [] : [t.id]))));
      }), 'open-tabs');
    };
    read();
    const events = [browser.tabs.onCreated, browser.tabs.onRemoved, browser.tabs.onReplaced] as ({ addListener(l: () => void): void; removeListener(l: () => void): void } | undefined)[]; // Firefox has no onReplaced
    for (const e of events) e?.addListener(read);
    return () => {
      last = -1;
      for (const e of events) e?.removeListener(read);
    };
  }, []);
  return open;
}
