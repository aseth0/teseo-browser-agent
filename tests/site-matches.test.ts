// @vitest-environment jsdom
// The page bar's button for what matched the page's site (sidepanel/SiteMatches): one icon per kind with
// how many, none when nothing matched, and opened, each match with what it does.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const state = vi.hoisted(() => ({ skills: [] as unknown[], templates: [] as unknown[], found: 3, reads: 0 }));
vi.mock('wxt/browser', async () => (await import('./fakes/browser')).inertBrowser());
vi.mock('../src/ui/Skills', () => ({ useSkills: () => state.skills }));
vi.mock('../src/ui/templates/useTemplates', () => ({ useTemplates: () => state.templates }));
const opened = vi.hoisted(() => [] as (string | undefined)[]);
vi.mock('../src/ui/open-options', () => ({ openOptions: async (hash?: string) => void opened.push(hash) }));
vi.mock('../src/templates/run', () => ({
  runPageTemplates: async (_tab: number, templates: { id: string; views: unknown[] }[]) => {
    state.reads++;
    return Object.fromEntries(templates.map((t) => [t.id, { view: t.views[0], run: { output: '- #1\n- #2', omittedLines: 0, calls: [], found: state.found } }]));
  },
}));

const { SiteMatches } = await import('../src/entrypoints/sidepanel/SiteMatches');

const URL = 'https://shop.example.com/orders';
const skill = (name: string, matches = ['*://shop.example.com/*']) => ({ id: name, name, description: `About ${name}`, matches, body: '', references: [], enabled: true });
const template = { id: 't1', name: 'order-history', matches: ['*://shop.example.com/*'], enabled: true, views: [{ name: 'orders-list', paths: ['/orders'], body: '{{ page }}' }] };

let box: HTMLDivElement;
async function mount(props: { pageTools?: string[]; skillsOff?: string; templatesWithheld?: string } = {}) {
  box = document.createElement('div');
  document.body.append(box);
  const root = createRoot(box);
  const page = { tabId: 1, url: URL, title: 'Orders', access: 'ok' } as never;
  await act(async () => root.render(createElement(SiteMatches, { page, host: 'shop.example.com', refresh: 0, pageTools: props.pageTools ?? [], skillsOff: props.skillsOff, templatesWithheld: props.templatesWithheld })));
  await act(async () => new Promise((r) => setTimeout(r, 0)));
}
const button = () => box.querySelector<HTMLButtonElement>('.site-matches-button');
const kinds = () => [...box.querySelectorAll('.site-matches-kind')].map((k) => `${k.className.replace('site-matches-kind', '').trim() || 'on'}:${k.textContent}`);
const open = async () => act(async () => button()!.click());

beforeEach(() => {
  state.skills = [skill('checkout-flow'), skill('returns-playbook'), skill('elsewhere', ['*://news.example.com/*'])];
  state.templates = [template];
  state.found = 3;
  state.reads = 0;
  opened.length = 0;
});
afterEach(() => box?.remove());

describe("the page bar's site matches", () => {
  it('is no button when nothing matched the site', async () => {
    state.skills = [skill('elsewhere', ['*://news.example.com/*'])];
    state.templates = [];
    await mount();
    expect(button()).toBeNull();
  });

  it('shows each kind that matched with how many, and says them all in its title', async () => {
    await mount({ pageTools: ['search_catalog', 'track_order'] });
    expect(kinds()).toEqual(['on:2', 'on:1', 'on:2']);
    expect(button()!.title).toBe('Matches on this site: 2 site skills, 1 site template, 2 page tools');
    expect(box.querySelector('.site-matches-panel')).toBeNull();
  });

  it('turns a template that finds nothing to ⚠, and what is not sent grey, saying why', async () => {
    state.found = 0;
    await mount();
    expect(kinds()).toEqual(['on:2', 'warn:1']);
    expect(button()!.title).toBe('Matches on this site: 2 site skills, 1 site template (one finds nothing on this page)');
    box.remove();
    await mount({ skillsOff: 'left out of this conversation (the ✨ menu)', templatesWithheld: '"Page" is off' });
    expect(kinds()).toEqual(['off:2', 'off:1']);
    expect(button()!.title).toBe('Matches on this site: 2 site skills (not sent: left out of this conversation (the ✨ menu)), 1 site template (not sent: "Page" is off)');
  });

  it('opened, lists the skills with what they are about and whether they go', async () => {
    await mount({ pageTools: ['track_order'] });
    await open();
    const panel = box.querySelector('.site-matches-panel')!;
    expect(panel.querySelector('.plan-head')!.textContent).toBe('Matches on shop.example.com · 4');
    const skills = [...panel.querySelectorAll('[aria-label="Site skills"] .site-matches-item')];
    expect(skills.map((s) => s.textContent)).toEqual(['checkout-flowAbout checkout-flowsent', 'returns-playbookAbout returns-playbooksent']);
    expect(skills[0]!.getAttribute('title')).toBe('Site skill active: About checkout-flow');
    expect(panel.querySelector('[aria-label="Page tools"]')!.textContent).toContain('track_order');
  });

  it('says why the skills are not sent, on the group and each one', async () => {
    await mount({ skillsOff: 'off in Settings → Auto-inject' });
    await open();
    const group = box.querySelector('[aria-label="Site skills"]')!;
    expect(group.querySelector('.site-matches-group-title')!.textContent).toBe('Site skills · not sent: off in Settings → Auto-inject');
    expect(group.querySelector('.site-matches-item')!.getAttribute('title')).toBe('Not sent: off in Settings → Auto-inject. About checkout-flow');
  });

  it('opens a template in its row to what it sends, reading the page again, with Edit', async () => {
    await mount();
    await open();
    const row = box.querySelector<HTMLButtonElement>('.site-matches-row')!;
    expect(row.getAttribute('aria-label')).toBe('Site template "order-history", view "orders-list": 3 found on this page. Click to see what it sends.');
    expect(row.textContent).toBe('order-history · orders-list3 found');
    const before = state.reads;
    await act(async () => row.click());
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(state.reads).toBe(before + 1);
    const details = box.querySelector('.template-details')!;
    expect(details.textContent).toContain('Sent with your next message');
    await act(async () => [...details.querySelectorAll('button')].find((b) => b.textContent === 'Edit')!.click());
    expect(opened).toEqual(['site-templates/t1']);
    await act(async () => row.click());
    expect(box.querySelector('.template-details')).toBeNull();
  });

  it('closes on Escape, giving the focus back to the button', async () => {
    await mount();
    await open();
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(box.querySelector('.site-matches-panel')).toBeNull();
    expect(document.activeElement).toBe(button());
  });
});
