// Stable React keys for the items of a list being edited (moved, removed, added), without storing
// them: each item object has one, and the edited copy of an item (patchAt) keeps it. With index keys,
// after ↑ or ✕ the focus and the inputs' state would stay on the old position.
const keys = new WeakMap<object, string>();

export function keyOf(item: object): string {
  let key = keys.get(item);
  if (!key) keys.set(item, (key = crypto.randomUUID()));
  return key;
}

// The list with item i changed, under the same key.
export const patchAt = <T extends object>(list: T[], i: number, change: Partial<T>): T[] =>
  list.map((x, j) => {
    if (j !== i) return x;
    const next = { ...x, ...change };
    keys.set(next, keyOf(x));
    return next;
  });

// The list with item i moved `by` places (±1), each item with its key.
export const swapAt = <T,>(list: T[], i: number, by: number): T[] => {
  const next = [...list];
  [next[i], next[i + by]] = [next[i + by]!, next[i]!];
  return next;
};

// `to`, a changed copy of `from`, under the same key: its view stays as it was (what is unfolded).
export function sameKey<T extends object>(from: T, to: T): T {
  keys.set(to, keyOf(from));
  return to;
}

// `item` under the key `key` (made from another item's, as a piece of a message is: ui/chat/turns).
export function keyAs<T extends object>(item: T, key: string): T {
  keys.set(item, key);
  return item;
}

// Each item of `after` that took the place of a `same` one of `before` (a changed copy of it), under
// that one's key: its view stays as it was.
export function keepKeys<T extends object>(before: T[], after: T[], same: (was: T, now: T) => boolean): void {
  for (let i = 0; i < Math.min(before.length, after.length); i++) {
    const was = before[i]!;
    const now = after[i]!;
    if (now !== was && same(was, now) && !keys.has(now)) keys.set(now, keyOf(was));
  }
}
