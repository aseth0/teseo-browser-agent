// A scheduled task's check, with no model: the text of an element of a page (opened in a background tab and
// closed after, read from a tab already open, or the page that just opened), or an HTTP answer (its status, or a
// part of its body). What it answers, and where it read it; throws, saying why, when it could not read.
import { browser } from 'wxt/browser';
import { errorText } from '../core/errors';
import { hostOf } from '../core/util';
import { callPage, waitForLoad } from '../page/bridge';
import { inBackgroundTab, LOAD_TIMEOUT_MS } from '../page/background-tab';
import { bodyPart, clipValue } from '../scheduled/judge';
import type { Check, HttpCheck, PageCheck } from '../scheduled/types';
import { settingsNow } from './settings';

const HTTP_TIMEOUT_MS = 20_000;
const SETTLE_MS = 1500; // a page that draws its values after loading

export interface CheckRead {
  value: string | null;
  source: string;
  ms: number;
  path?: string; // a page's element: where it was found
}

const readOn = async (tabId: number, check: PageCheck) => {
  const read = await callPage(tabId, { op: 'read-text', find: check.find, ...(check.css && { css: true }), ...(check.path && { path: check.path }) });
  return read ? { value: clipValue(read.text), path: read.path } : { value: null };
};

// The tab open at that address, else one open on its page whatever its query.
async function openTabAt(url: string): Promise<number | undefined> {
  const tabs = await browser.tabs.query({});
  const bare = (u: string | undefined) => (u ?? '').split('#')[0]!;
  const page = (u: string | undefined) => bare(u).split('?')[0]!;
  return (tabs.find((t) => bare(t.url) === bare(url)) ?? tabs.find((t) => page(t.url) === page(url)))?.id;
}

async function pageCheck(check: PageCheck, opened: { tabId: number; url: string } | undefined): Promise<Omit<CheckRead, 'ms'>> {
  const url = check.url?.trim();
  if (!url) {
    if (!opened) throw new Error('This check reads the page that opened, and no page opened.');
    return { ...(await readOn(opened.tabId, check)), source: hostOf(opened.url) || opened.url };
  }
  const source = hostOf(url) || url;
  if (check.tab === 'open') {
    const tabId = await openTabAt(url);
    if (tabId === undefined) throw new Error(`No tab is open at ${url}.`);
    return { ...(await readOn(tabId, check)), source };
  }
  const { webSearch } = await settingsNow();
  return inBackgroundTab(url, { web: webSearch }, async (tabId) => {
    await waitForLoad(tabId, LOAD_TIMEOUT_MS).catch((e: unknown) => {
      throw new Error(`The page did not load: ${errorText(e)}`);
    });
    await new Promise((done) => setTimeout(done, SETTLE_MS));
    return { ...(await readOn(tabId, check)), source };
  });
}

async function httpCheck(check: HttpCheck): Promise<Omit<CheckRead, 'ms'>> {
  const url = check.url.trim();
  const res = await fetch(url, { credentials: 'omit', cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) }).catch((e: unknown) => {
    throw new Error(`The request failed: ${errorText(e)}`);
  });
  const source = `GET ${url}`;
  if (check.read === 'status') return { value: String(res.status), source };
  return { value: bodyPart(await res.text(), check.part), source };
}

// `opened`: the page that opened (When 'page').
export async function runCheck(check: Check, opened?: { tabId: number; url: string }): Promise<CheckRead> {
  const t0 = Date.now();
  if (check.kind === 'none') return { value: null, source: '', ms: 0 };
  const read = check.kind === 'page' ? await pageCheck(check, opened) : await httpCheck(check);
  return { ...read, ms: Date.now() - t0 };
}
