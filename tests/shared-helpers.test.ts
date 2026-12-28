import { afterEach, describe, expect, it, vi } from 'vitest';
import { urlOf } from '../src/core/sources';
import { ellipsis, fromBase64, isNewTab, kTokens, linesOf, nameWords, numberText, originOf, toBase64, webHostOf, withTimeout, within } from '../src/core/util';

describe('ellipsis', () => {
  it('keeps a text no longer than the most whole', () => {
    expect(ellipsis('hello', 5)).toBe('hello');
    expect(ellipsis('hello', 5, { total: true })).toBe('hello');
    expect(ellipsis('', 3)).toBe('');
  });

  it('keeps the most characters and adds "…" after them', () => {
    expect(ellipsis('hello world', 5)).toBe('hello…');
  });

  it('with total, counts the "…" in the most', () => {
    const cut = ellipsis('hello world', 5, { total: true });
    expect(cut).toBe('hell…');
    expect(cut).toHaveLength(5);
  });

  it('with trimEnd, leaves no spaces before the "…"', () => {
    expect(ellipsis('ab   cdef', 5, { total: true, trimEnd: true })).toBe('ab…');
    expect(ellipsis('ab   cdef', 5, { total: true })).toBe('ab  …');
  });

  it('with total and a most of 0, keeps only the "…"', () => {
    expect(ellipsis('abc', 0, { total: true })).toBe('…');
  });
});

describe('numberText and kTokens', () => {
  it('groups the digits', () => {
    expect(numberText(0)).toBe('0');
    expect(numberText(1234567)).toBe('1,234,567');
  });

  it('shows tokens in thousands from 10,000', () => {
    expect(kTokens(9999)).toBe('9,999');
    expect(kTokens(10_000)).toBe('10k');
    expect(kTokens(123_456)).toBe('123k');
  });
});

describe('withTimeout', () => {
  afterEach(() => vi.useRealTimers());

  it('gives the step\'s result when it comes in time', async () => {
    await expect(withTimeout(Promise.resolve(1), 1000, () => 2)).resolves.toBe(1);
  });

  it('gives what late gives once the time is up', async () => {
    vi.useFakeTimers();
    const raced = withTimeout(new Promise<number>(() => undefined), 1000, () => 2);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(raced).resolves.toBe(2);
  });

  it('rejects with what late throws', async () => {
    vi.useFakeTimers();
    const raced = withTimeout(new Promise<number>(() => undefined), 1000, () => {
      throw new Error('late');
    });
    const caught = raced.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await caught).toEqual(new Error('late'));
  });

  it('clears its timer once the step settles', async () => {
    vi.useFakeTimers();
    await withTimeout(Promise.resolve(1), 1000, () => 2);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('originOf', () => {
  it('gives a URL\'s origin, or \'\' when none', () => {
    expect(originOf('https://shop.example.com:8080/cart?x=1')).toBe('https://shop.example.com:8080');
    expect(originOf(undefined)).toBe('');
    expect(originOf('')).toBe('');
    expect(originOf('not a url')).toBe('');
  });
});

describe('toBase64 and fromBase64', () => {
  it('turn bytes into base64 and back', () => {
    const bytes = new Uint8Array([0, 1, 127, 128, 255]);
    expect(toBase64(bytes)).toBe('AAF/gP8=');
    expect([...fromBase64('AAF/gP8=')]).toEqual([...bytes]);
  });

  it('take more bytes than one call\'s arguments', () => {
    const bytes = new Uint8Array(100_000).map((_, i) => i % 256);
    expect([...fromBase64(toBase64(bytes))]).toEqual([...bytes]);
  });
});

describe('linesOf', () => {
  it('gives the lines trimmed, without the empty ones', () => {
    expect(linesOf('  a \n\n b\n   \nc')).toEqual(['a', 'b', 'c']);
    expect(linesOf('')).toEqual([]);
  });
});

describe('nameWords', () => {
  it('splits camelCase, dashes and underscores, in lower case', () => {
    expect(nameWords('accessToken')).toEqual(['access', 'token']);
    expect(nameWords('X-Amz-Signature')).toEqual(['x', 'amz', 'signature']);
    expect(nameWords('phone_number')).toEqual(['phone', 'number']);
    expect(nameWords('')).toEqual([]);
  });
});

describe('within', () => {
  it('rounds and holds a number within its range', () => {
    expect(within(3.4, [1, 15], 2)).toBe(3);
    expect(within(0, [1, 15], 2)).toBe(1);
    expect(within(99, [1, 15], 2)).toBe(15);
  });

  it('gives the fallback when not set or not a number', () => {
    expect(within(undefined, [1, 15], 2)).toBe(2);
    expect(within(NaN, [1, 15], 2)).toBe(2);
    expect(within(Infinity, [1, 15], 2)).toBe(2);
  });
});

describe('urlOf', () => {
  it('gives the address a block names', () => {
    expect(urlOf('<page url="https://example.com/a" title="A">')).toBe('https://example.com/a');
    expect(urlOf('<page title="A">')).toBeUndefined();
  });
});

describe('isNewTab and webHostOf', () => {
  it("the browser's empty new tab, and a web page's host", () => {
    expect(['chrome://newtab/', 'about:blank', 'chrome://new-tab-page/'].map(isNewTab)).toEqual([true, true, true]);
    expect([undefined, 'https://example.com/', 'chrome://settings/'].map(isNewTab)).toEqual([false, false, false]);
    expect(['https://deals.example.com/x', 'chrome-extension://abc/sidepanel.html', undefined].map(webHostOf)).toEqual(['deals.example.com', '', '']);
  });
});
