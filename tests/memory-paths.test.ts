import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser, fakeSecretDb, fakeStorage } from './fakes/browser';

const storage = fakeStorage();
vi.mock('../src/storage/secret-db', () => fakeSecretDb());
vi.mock('wxt/browser', () => ({ browser: fakeBrowser(storage) }));
const { stripMarks } = await import('../src/core/model-texts');
const { memorySiteItems } = await import('../src/memory/prompt');
const { memoryProblems } = await import('../src/memory/items');
const { exportMemory, importMemory } = await import('../src/memory/io');
const { memorySites, memoryStore, newMemoryItem, onDomain, onPage, pathMatches, siteOf, sitesFrom } = await import('../src/memory/store');
type MemoryItem = import('../src/memory/store').MemoryItem;

const item = (id: string, change: Partial<MemoryItem> = {}): MemoryItem => ({ ...newMemoryItem([], { text: `Rule ${id}`, ...change }), id, updatedAt: 1 });
const ABC = { domains: ['tracker.example.com'], paths: ['tracker.example.com/browse/ABC-*'] };

describe('a path pattern', () => {
  it('matches the whole path, * for any characters, "/" too', () => {
    expect(pathMatches('/browse/ABC-*', '/browse/ABC-12')).toBe(true);
    expect(pathMatches('/browse/ABC-*', '/browse/ABC-12/comments')).toBe(true);
    expect(pathMatches('/browse/ABC-*', '/browse/XYZ-3')).toBe(false);
    expect(pathMatches('/browse/ABC-*', '/x/browse/ABC-1')).toBe(false); // not anywhere in the path
    expect(pathMatches('/*/settings', '/team/settings')).toBe(true);
    expect(pathMatches('/*/settings', '/a/b/settings')).toBe(true);
    expect(pathMatches('/*/settings', '/settings')).toBe(false);
  });

  it('without *, only that path; case and a trailing "/" ignored', () => {
    expect(pathMatches('/docs', '/docs')).toBe(true);
    expect(pathMatches('/docs', '/docs/')).toBe(true);
    expect(pathMatches('/docs', '/DOCS')).toBe(true);
    expect(pathMatches('/docs', '/docs/intro')).toBe(false);
    expect(pathMatches('/docs', '/docsx')).toBe(false);
  });

  it('a final "/*" also matches the folder itself', () => {
    expect(pathMatches('/docs/*', '/docs')).toBe(true);
    expect(pathMatches('/docs/*', '/docs/a/b')).toBe(true);
    expect(pathMatches('/docs/*', '/docsx')).toBe(false);
  });

  it('the query and #part are left out unless the pattern has them', () => {
    expect(pathMatches('/docs/*', '/docs/a?tab=2#x')).toBe(true);
    expect(pathMatches('/docs', '/docs?tab=2')).toBe(true);
    expect(pathMatches('/search?type=flights*', '/search?type=flights&page=2')).toBe(true);
    expect(pathMatches('/search?type=flights*', '/search?type=hotels')).toBe(false);
    expect(pathMatches('/search?type=flights*', '/search')).toBe(false);
    expect(pathMatches('/search?type=flights', '/search?TYPE=Flights#results')).toBe(true); // case ignored, # not written
    expect(pathMatches('/#/issues/ABC-*', '/#/issues/abc-7')).toBe(true);
    expect(pathMatches('/#/issues/ABC-*', '/#/board')).toBe(false);
    expect(pathMatches('/#/issues/ABC-*', '/')).toBe(false);
    expect(pathMatches('/#/list?state=open', '/?x=1#/list?state=open')).toBe(true); // a "?" inside the #part is part of it
  });

  it('takes other characters as they are, encoded or not', () => {
    expect(pathMatches('/a.b/(c)', '/a.b/(c)')).toBe(true);
    expect(pathMatches('/a.b', '/axb')).toBe(false);
    expect(pathMatches('/my docs/*', '/my%20docs/x')).toBe(true);
  });
});

describe('the sites an item is written with', () => {
  it('a host alone or with a path, a query and #part kept as written; the scheme dropped', () => {
    expect(siteOf('Tracker.Example.com/browse/ABC-*')).toEqual({ host: 'tracker.example.com', path: '/browse/ABC-*' });
    expect(siteOf('https://www.example.com/docs/*?q=1#top')).toEqual({ host: 'example.com', path: '/docs/*?q=1#top' });
    expect(siteOf('example.com/search?type=flights*')).toEqual({ host: 'example.com', path: '/search?type=flights*' });
    expect(siteOf('example.com#/issues/*')).toEqual({ host: 'example.com', path: '/#/issues/*' });
    expect(siteOf('example.com?a=1')).toEqual({ host: 'example.com', path: '/?a=1' });
    expect(siteOf('example.com/')).toEqual({ host: 'example.com' });
    expect(siteOf('shop.test:8080')).toEqual({ host: 'shop.test:8080' });
  });

  it('hosts stay in domains, paths apart; a host also written alone goes only on its paths', () => {
    expect(sitesFrom(['tracker.example.com/browse/ABC-*', 'tracker.example.com/browse/DEF-*', 'shop.test'])).toEqual({
      domains: ['tracker.example.com', 'shop.test'],
      paths: ['tracker.example.com/browse/ABC-*', 'tracker.example.com/browse/DEF-*'],
    });
    expect(sitesFrom(['example.com/docs/*', 'example.com'])).toEqual({ domains: ['example.com'], paths: ['example.com/docs/*'] });
    // As a model lists them: the host, then the host with its path.
    const both = sitesFrom(['tracker.example.com', 'https://tracker.example.com/browse/ABC-*']);
    expect(both).toEqual(ABC);
    expect(memorySites(both)).toEqual(['tracker.example.com/browse/ABC-*']);
    expect(onPage(both, 'https://tracker.example.com/browse/ABC-1')).toBe(true);
    expect(onPage(both, 'https://tracker.example.com/browse/XYZ-123')).toBe(false);
    // Another host alone still goes on its whole site.
    expect(sitesFrom(['tracker.example.com', 'tracker.example.com/browse/ABC-*', 'shop.test'])).toEqual({ domains: ['tracker.example.com', 'shop.test'], paths: ABC.paths });
    expect(sitesFrom(['example.com'])).toEqual({ domains: ['example.com'] });
  });

  it('are shown with their paths in place of their hosts', () => {
    expect(memorySites({ domains: ['tracker.example.com', 'shop.test'], paths: ABC.paths })).toEqual(['tracker.example.com/browse/ABC-*', 'shop.test']);
    // A path whose host an older build took out of domains does not count.
    expect(memorySites({ domains: ['shop.test'], paths: ABC.paths })).toEqual(['shop.test']);
  });

  it('a bad host or path keeps it from being saved', () => {
    expect(memoryProblems({ text: 'x', domains: ['tracker.example.com'], paths: ABC.paths })).toEqual([]);
    expect(memoryProblems({ text: 'x', domains: ['shop.test'], paths: ABC.paths })[0]).toMatch(/Not a host with a path/);
  });
});

describe('an item with a path', () => {
  it('goes on pages of its host whose path matches, subdomains too, by the URL of the moment', () => {
    expect(onPage(ABC, 'https://tracker.example.com/browse/abc-12?focus=1#c3')).toBe(true);
    expect(onPage(ABC, 'https://eu.tracker.example.com/browse/ABC-1')).toBe(true);
    expect(onPage(ABC, 'https://tracker.example.com/browse/XYZ-3')).toBe(false);
    expect(onPage(ABC, 'https://tracker.example.com/')).toBe(false);
    expect(onPage(ABC, 'https://other.test/browse/ABC-1')).toBe(false);
    expect(onPage(ABC, undefined)).toBe(false);
    const hashed = { domains: ['app.example.com'], paths: ['app.example.com/#/issues/*'] };
    expect(onPage(hashed, 'https://app.example.com/#/issues/7')).toBe(true);
    expect(onPage(hashed, 'https://app.example.com/#/board')).toBe(false);
    // Hosts without paths, on their whole site, as before.
    expect(onPage({ domains: ['example.com'] }, 'https://docs.example.com/any/page')).toBe(true);
    expect(onPage({ domains: ['tracker.example.com', 'shop.test'], paths: ABC.paths }, 'https://shop.test/cart')).toBe(true);
  });

  it('reaches the model only while the page is under its path', () => {
    const items = [item('m-abc', { ...ABC, pinned: true, title: 'Component', text: 'The component field is mandatory.' }), item('m-host', { domains: ['tracker.example.com'], pinned: true, title: 'Login', text: 'Use SSO.' })];
    const on = stripMarks(memorySiteItems(items, 'https://tracker.example.com/browse/ABC-7', [])[0]!.text);
    expect(on).toContain('The component field is mandatory.');
    expect(on).toContain('Use SSO.');
    expect(on).toContain('site="tracker.example.com"');
    const off = stripMarks(memorySiteItems(items, 'https://tracker.example.com/browse/XYZ-1', [])[0]!.text);
    expect(off).not.toContain('component');
    expect(off).toContain('Use SSO.');
  });
});

describe('stored with a path', () => {
  beforeEach(() => storage.reset());

  it('keeps its host in domains, so a build without paths reads it and applies it on the whole host', async () => {
    await memoryStore.save(item('m-abc', ABC));
    const raw = JSON.stringify(storage.local.data);
    expect(raw).toContain('"domains":["tracker.example.com"]');
    const [read] = await memoryStore.load();
    expect(read).toMatchObject(ABC);
    expect(onDomain(read!, 'tracker.example.com')).toBe(true); // how an older build matches it
  });

  it('one saved before paths existed reads as before, without paths', async () => {
    storage.local.data.memory = { user: [{ id: 'm-old', enabled: true, text: 'Old rule', domains: ['example.com'] }], disabledBuiltins: [] };
    const [read] = (await memoryStore.load()).filter((m) => m.id === 'm-old');
    expect(read).toMatchObject({ domains: ['example.com'] });
    expect(read!.paths).toBeUndefined();
    expect(onPage(read!, 'https://example.com/anything')).toBe(true);
  });
});

describe('export and import with paths', () => {
  it('round-trips the path', () => {
    const query = { domains: ['example.com'], paths: ['example.com/search?type=flights*', 'example.com/#/issues/*'] };
    expect(importMemory(exportMemory([item('m-q', query)], []), [], []).items[0]).toMatchObject(query);
    const json = exportMemory([item('m-abc', ABC), item('m-plain', { domains: ['shop.test'] })], []);
    expect(JSON.parse(json).memory[1]).not.toHaveProperty('paths');
    const { items, skipped } = importMemory(json, [], []);
    expect(skipped).toEqual([]);
    expect(items[0]).toMatchObject(ABC);
    expect(items[1]!.domains).toEqual(['shop.test']);
    expect(items[1]!.paths).toBeUndefined();
  });

  it('a file from a build without paths imports as before', () => {
    const { items } = importMemory('{"memory": [{"id": "m-1", "text": "x", "domains": ["https://www.example.com", "shop.test:8080"]}]}', [], []);
    expect(items[0]!.domains).toEqual(['example.com', 'shop.test:8080']);
    expect(items[0]!.paths).toBeUndefined();
  });

  it('a path whose host is not in domains brings its host; a bad host is left out with its paths', () => {
    const { items } = importMemory('{"memory": [{"id": "m-1", "text": "x", "domains": [], "paths": ["example.com/docs/*", "bad host/x"]}]}', [], []);
    expect(items[0]).toMatchObject({ domains: ['example.com'], paths: ['example.com/docs/*'] });
  });
});
