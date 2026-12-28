import { describe, expect, it, vi } from 'vitest';

const state: { blacklist?: { blacklist: { mask: (s: string) => string } } } = {};
vi.mock('../src/word-blacklist/store', () => ({ loadBlacklist: async () => state.blacklist }));
const { loadMask } = await import('../src/word-blacklist/mask');

describe('loadMask', () => {
  it('leaves the text as it is while the blacklist is off or has no terms', async () => {
    state.blacklist = undefined;
    expect((await loadMask())('Ada at Example Corp')).toBe('Ada at Example Corp');
  });

  it('masks with the blacklist\'s terms when on', async () => {
    state.blacklist = { blacklist: { mask: (s) => s.replace('Example Corp', '[company]') } };
    expect((await loadMask())('Ada at Example Corp')).toBe('Ada at [company]');
  });
});
