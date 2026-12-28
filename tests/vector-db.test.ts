// The vectors' own database (memory/vector-db): never the secrets' one, whose version older builds open.
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('wxt/browser', () => ({ browser: { runtime: { getURL: (p: string) => `chrome-extension://ext-id${p}` } } }));
const { deleteVectors, readVectors, VECTOR_DB, writeVectors } = await import('../src/memory/vector-db');

afterEach(() => vi.unstubAllGlobals());

describe('the vectors database', () => {
  it('is not the database of the secrets', async () => {
    vi.stubGlobal('location', { origin: new URL('chrome-extension://ext-id/').origin }); // the extension's own, as this runtime reads it
    const open = vi.fn((_name: string) => ({})); // a request never answered: only what is opened matters
    vi.stubGlobal('indexedDB', { open });
    const { dbGet } = await import('../src/storage/secret-db');
    void readVectors();
    void dbGet('a-secret');
    const [vectors, secrets] = open.mock.calls.map(([name]) => name);
    expect(vectors).toBe(VECTOR_DB);
    expect(secrets).toBeTruthy();
    expect(secrets).not.toBe(vectors);
  });

  it("refuses to be used outside the extension's origin", async () => {
    vi.stubGlobal('location', { origin: 'https://shop.example.com' });
    const open = vi.fn();
    vi.stubGlobal('indexedDB', { open });
    await expect(readVectors()).rejects.toThrow("extension's own pages");
    await expect(writeVectors([])).rejects.toThrow("extension's own pages");
    await expect(deleteVectors([])).rejects.toThrow("extension's own pages");
    expect(open).not.toHaveBeenCalled();
  });
});
