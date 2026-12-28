// Memory (Settings → Memory, and the 🧠 button of the side panel): rules and facts the user keeps for
// the model across conversations. Each item goes to the agents it is for (all, when none is named):
// pinned, whole in every request (linked to sites, while one of them is open); linked to sites, while
// one is open, whole if your message matches it, else as a line of an index; any other, as a line of
// an index the model reads from (memory/prompt). The model saves and deletes them only with
// the user's review (memory/tools).
import { createCollection, type Collection, type CollectionItem } from '../storage/collection';
import { BROWSER_AGENT, EMPTY_AGENT_ID } from '../agents/registry';
import { ellipsis, escapeRegExp, hostOf } from '../core/util';

export interface MemoryItem extends CollectionItem {
  title?: string; // none: the text's first line (memoryLabel)
  text: string;
  pinned: boolean;
  domains: string[]; // hosts ("example.com", its subdomains too); none: every site
  // Of those hosts, the ones it goes on only under a path (a ?query or #part too, when written):
  // "example.com/docs/*" (pathMatches). A host
  // with none, on its whole site. Apart from domains, so that a build without it still reads the item
  // and applies it on the whole host.
  paths?: string[];
  agents: string[]; // agent ids (BROWSER_AGENT for Browser); none: every agent
  source: 'user' | 'model'; // who wrote it
  conversationId?: string; // the model: in which conversation
  projectId?: string; // the Agents Panel's project it was saved in (projects/store); none, or one no longer there: no project
  createdAt: number;
  updatedAt: number;
}

// Short, so the index the model gets stays small: "m-" and 6 letters or digits.
export function newMemoryId(taken: { id: string }[]): string {
  const ids = new Set(taken.map((t) => t.id));
  for (;;) {
    const id = `m-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;
    if (!ids.has(id)) return id;
  }
}

export const newMemoryItem = (taken: { id: string }[], change: Partial<MemoryItem> = {}): MemoryItem => {
  const now = Date.now();
  return { id: newMemoryId(taken), enabled: true, text: '', pinned: false, domains: [], agents: [], source: 'user', createdAt: now, updatedAt: now, ...change };
};

// A host as an item links it: lowercase, without a scheme, path or "www.".
export function domainOf(raw: string): string {
  let host = raw.trim().toLowerCase();
  try {
    if (/^[a-z]+:\/\//.test(host)) host = new URL(host).host;
  } catch {
    return '';
  }
  return host.replace(/\/.*$/, '').replace(/^www\./, '');
}

// A site as an item links it: its host (domainOf) and, when given, a pattern after it, as written:
// a path, and a ?query or #part if it should count ("example.com/docs/*", "example.com/#/issues/*");
// "/" alone or none: the whole host.
export function siteOf(raw: string): { host: string; path?: string } {
  const given = raw.trim();
  let rest = given;
  try {
    if (/^[a-z]+:\/\//i.test(given)) {
      const url = new URL(given.replace(/\*/g, '%2A')); // a URL's own parser would mangle the wildcards
      rest = `${url.host}${`${url.pathname}${url.search}${url.hash}`.replace(/%2A/gi, '*')}`;
    }
  } catch {
    return { host: '' };
  }
  const end = rest.search(/[/?#]/);
  const host = domainOf(end < 0 ? rest : rest.slice(0, end));
  const after = end < 0 ? '' : rest.slice(end);
  const path = after && !after.startsWith('/') ? `/${after}` : after; // "example.com#/x": the path "/"
  return path && path !== '/' ? { host, path } : { host };
}

// A site as the lists and the model show it: "example.com" or "example.com/docs/*".
export const siteText = ({ host, path }: { host: string; path?: string }) => `${host}${path ?? ''}`;

// The sites an item is linked to, as written: each of its hosts, or that host's paths in its place.
// A path whose host is no longer among its domains (an older build changed them) does not count.
export function memorySites(m: Pick<MemoryItem, 'domains' | 'paths'>): string[] {
  return m.domains.flatMap((d) => {
    const under = pathsOn(m, d);
    return under.length ? under.map((path) => siteText({ host: d, path })) : [d];
  });
}

const pathsOn = (m: Pick<MemoryItem, 'paths'>, host: string) =>
  (m.paths ?? []).flatMap((p) => {
    const site = siteOf(p);
    return site.host === host && site.path ? [site.path] : [];
  });

// Sites as an item keeps them: its hosts, each once, and the paths of those that have one. A host
// written both alone and with a path goes only on its paths: whoever writes a path means to narrow it,
// and the host alone beside it (as a model lists them) would put it on the whole site without a word.
export function sitesFrom(raw: string[]): { domains: string[]; paths?: string[] } {
  const sites = raw.map(siteOf).filter((s) => s.host);
  const domains = [...new Set(sites.map((s) => s.host))];
  const paths = [...new Set(sites.filter((s) => s.path).map(siteText))];
  return paths.length ? { domains, paths } : { domains };
}

// Whether a page ("/browse/ABC-1?focus=1#c3": its path, query and #part) matches a pattern: the whole
// path, and the whole query or #part only when the pattern has one; case and a trailing "/" ignored;
// "*" stands for any characters, "/" too, and a final "/*" also matches without it ("/docs/*"
// matches "/docs").
export function pathMatches(pattern: string, page: string): boolean {
  const want = urlParts(pattern);
  const got = urlParts(page);
  return globMatch(want.path, got.path || '/') && (want.query === undefined || globMatch(want.query, got.query ?? '')) && (want.hash === undefined || globMatch(want.hash, got.hash ?? ''));
}

// "/a?b#c" as its path, query and #part (none when it has no "?" or "#"; the #part may hold a "?").
function urlParts(s: string): { path: string; query?: string; hash?: string } {
  const sharp = s.indexOf('#');
  const before = sharp < 0 ? s : s.slice(0, sharp);
  const mark = before.indexOf('?');
  return {
    path: mark < 0 ? before : before.slice(0, mark),
    ...(mark >= 0 && { query: before.slice(mark + 1) }),
    ...(sharp >= 0 && { hash: s.slice(sharp + 1) }),
  };
}

function globMatch(pattern: string, value: string): boolean {
  const norm = (p: string) => {
    let s = p;
    try {
      s = decodeURIComponent(p);
    } catch {
      // as written
    }
    s = s.toLowerCase();
    return s.length > 1 ? s.replace(/\/+$/, '') : s;
  };
  const pat = norm(pattern);
  const folder = pat.endsWith('/*');
  const body = (folder ? pat.slice(0, -2) : pat).split('*').map(escapeRegExp).join('.*');
  return new RegExp(`^${body}${folder ? '(?:/.*)?' : ''}$`).test(norm(value));
}

// Items saved before a field existed get it.
export const memoryStore: Collection<MemoryItem> = createCollection<MemoryItem>('memory', [], (m) => ({
  ...m,
  title: typeof m.title === 'string' ? m.title : undefined,
  text: String(m.text ?? ''),
  pinned: m.pinned === true,
  domains: Array.isArray(m.domains) ? m.domains : [],
  paths: Array.isArray(m.paths) && m.paths.length ? m.paths.filter((p): p is string => typeof p === 'string') : undefined,
  agents: Array.isArray(m.agents) ? m.agents : [],
  source: m.source === 'model' ? 'model' : 'user',
  createdAt: m.createdAt ?? Date.now(),
  updatedAt: m.updatedAt ?? m.createdAt ?? Date.now(),
}));

export const loadMemory = () => memoryStore.load();

export const MAX_TITLE = 80; // characters of an item's title

// A text's first line, cut: the title of an item without its own.
export function memoryTitle(text: string, max = MAX_TITLE): string {
  const line = text.trim().split('\n')[0]!.trim();
  return ellipsis(line, max, { total: true });
}

// How an item is named, to the model (memory__list, memory__search, the prompt's index and items, the
// auto-attached block's source) and in the lists: its title, else its text's first line; one line, cut.
export const memoryLabel = (m: Pick<MemoryItem, 'title' | 'text'>, max = MAX_TITLE) => memoryTitle(m.title?.trim() || m.text, max);

export const latestFirst = (a: Pick<MemoryItem, 'updatedAt'>, b: Pick<MemoryItem, 'updatedAt'>) => b.updatedAt - a.updatedAt;

// For that agent (none: Browser), switched on; none for EmptyAgent.
// In a project: its own items first, and with internal memory only those.
export function memoryFor(items: MemoryItem[], agentId: string | undefined, project?: { id: string; memory?: 'internal' }): MemoryItem[] {
  if (agentId === EMPTY_AGENT_ID) return [];
  const theirs = items.filter((m) => m.enabled && m.text.trim() && (!m.agents.length || m.agents.includes(agentId ?? BROWSER_AGENT)));
  return project ? projectFirst(theirs, project) : theirs;
}

// A project's items before the rest, each group in the order given; with internal memory, without the rest.
export function projectFirst<T extends { projectId?: string }>(items: T[], project: { id: string; memory?: 'internal' }): T[] {
  const own = items.filter((m) => m.projectId === project.id);
  return project.memory === 'internal' ? own : [...own, ...items.filter((m) => m.projectId !== project.id)];
}

// Whether it is linked to that host ("shop.test:8080"): one of its domains, or a subdomain of one; a
// domain without a port, on any port.
export function onDomain(m: Pick<MemoryItem, 'domains'>, host: string | undefined): boolean {
  return !!host && m.domains.some((d) => hostOn(d, host));
}

function hostOn(domain: string, host: string): boolean {
  const h = domain.includes(':') ? host : host.replace(/:\d+$/, '');
  return h === domain || h.endsWith(`.${domain}`);
}

// Whether it goes on the page at that URL: on one of its hosts (onDomain) and, for a host with paths,
// on a page whose path matches one of them (pathMatches). Checked with each message, as a page may
// change its path without loading again.
export function onPage(m: Pick<MemoryItem, 'domains' | 'paths'>, url: string | undefined): boolean {
  const host = hostOf(url);
  if (!host) return false;
  const { pathname, search, hash } = new URL(url!);
  const page = `${pathname}${search}${hash}`;
  return m.domains.some((d) => {
    if (!hostOn(d, host)) return false;
    const under = pathsOn(m, d);
    return !under.length || under.some((p) => pathMatches(p, page));
  });
}
