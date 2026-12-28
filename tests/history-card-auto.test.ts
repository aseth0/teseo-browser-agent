import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Message } from '../src/core/types';
import { fakeBrowser, fakeStorage } from './fakes/browser';

const storage = fakeStorage();
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));
// How close in meaning each piece is: what the embeddings provider would say (history/card-meaning).
const unitsMeaning = vi.fn();
vi.mock('../src/history/card-meaning', () => ({ unitsMeaning: (...args: unknown[]) => unitsMeaning(...args) }));

const { saveConversation } = await import('../src/history/store');
const { autoAttachItems } = await import('../src/history/auto');
const { stripMarks } = await import('../src/core/model-texts');

const user = (text: string): Message => ({ role: 'user', parts: [{ type: 'text', text }] });
const answer = (text: string): Message => ({ role: 'assistant', parts: [{ type: 'text', text }] });
const target = { provider: { id: 'p', baseURL: 'https://embed.example.com' }, model: 'e', threshold: 55, semantic: {} } as never;

beforeEach(() => {
  storage.reset();
  unitsMeaning.mockReset();
});

describe('auto-attached cards by meaning', () => {
  it("adds the pieces close in meaning to the card's, and goes by words when it cannot be asked", async () => {
    const history = [user('which brass lamp is cheapest'), answer('The brass lamp is 40 €.'), user('Something to light the desk at night?'), answer('A warm bulb.')];
    await saveConversation({ id: 'lamps', history, createdAt: 1, updatedAt: 1, model: 'm' });
    unitsMeaning.mockImplementation(async (_t, units: { key: string; turn: number; who: string }[]) => ({ meaning: { scores: new Map([[units.find((u) => u.turn === 2 && u.who === 'user')!.key, 0.9]]), needed: 0.55 } }));
    const { items: [card], failed } = await autoAttachItems('cheapest brass lamp', [], { enabled: true, meaning: true }, 'current', { target });
    expect(failed).toBeUndefined();
    expect(unitsMeaning).toHaveBeenCalledWith(target, expect.any(Array), 'cheapest brass lamp', 'current', undefined);
    expect(stripMarks(card!.text)).toContain('[t2] User: Something to light the desk at night?');
    unitsMeaning.mockResolvedValue({ failed: true });
    const byWords = await autoAttachItems('cheapest brass lamp', [], { enabled: true, meaning: true }, 'current', { target });
    expect(byWords.failed).toBe(true);
    expect(stripMarks(byWords.items[0]!.text)).not.toContain('[t2] User');
    // Whole, or without a target: never asked.
    unitsMeaning.mockClear();
    await autoAttachItems('cheapest brass lamp', [], { enabled: true, attach: 'whole', meaning: true }, 'current', { target });
    await autoAttachItems('cheapest brass lamp', [], { enabled: true, meaning: true }, 'current');
    expect(unitsMeaning).not.toHaveBeenCalled();
  });
});
