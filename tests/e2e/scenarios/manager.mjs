// The agent manager: two agents, each with its own agent and tab, at work at once; one waits for you
// and is answered from the page while the other goes on. The side panel's agent stays as it was. Their
// conversations are marked in the history, do not open in the side panel while a row has them, and go
// on in a new row once clicked in the page's list. Reopened, the page lists its rows again, stopped.
// And the chat full-screen in a tab, which reuses the manager's chat mode.
import { BRIEF_ANSWER, HELLO, HOST, PORT, T, WORKER_BRIEF, sentCount, stored, turnEnded, waitFor } from '../lib.mjs';
import { mock } from '../mock/state.mjs';
import { AGENT_PROFILES, CONVERSATIONS, CUSTOM_TOOLS, EXPECT, MODEL_OF, RUN, TURNS } from './tables.mjs';
import { chooseAgent, editedSkillSaved, editSkillOnCard, rowMenu } from './helpers.mjs';

// The sidebar's New menu, an item of it chosen: New session, New project or New room.
const newIn = async (manager, item) => {
  await manager.locator('.manager-side').getByRole('button', { name: 'New', exact: true }).click();
  await manager.getByRole('menu', { name: 'New' }).getByRole('menuitem', { name: item, exact: true }).click();
};
// The chat that opens once `opens` is done: the last of the page's, on screen.
const opensChat = async (manager, opens) => {
  const frames = manager.locator('iframe.manager-frame');
  const before = await frames.count();
  await opens();
  await frames.nth(before).waitFor({ timeout: T.medium });
};
// A new session with that agent (its id) and that first message: New session, then Home's box.
const startSession = (manager, agentId, text) => opensChat(manager, async () => {
  await newIn(manager, 'New session');
  const box = manager.locator('.home-start');
  await box.getByLabel('Its agent').selectOption(agentId, { timeout: T.medium });
  await box.locator('textarea').fill(text);
  await box.locator('textarea').press('Enter');
});
// An empty chat with that agent (its name), to pick its tab before writing: the agent picked in Search.
const emptyChat = (manager, agent) => opensChat(manager, async () => {
  await manager.locator('.manager-nav').getByRole('button', { name: 'Search', exact: true }).click();
  const palette = manager.getByRole('dialog', { name: 'Search' });
  await palette.getByRole('button', { name: 'Agents', exact: true }).click();
  await palette.getByRole('option').filter({ hasText: agent }).click({ timeout: T.medium });
});
// The History's page: under More, in the sidebar's menu (unfolded first).
async function openHistory(manager) {
  const more = manager.locator('.manager-nav-more');
  if ((await more.getAttribute('aria-expanded').catch(() => null)) === 'false') await more.click();
  await manager.locator('.manager-nav-under').getByRole('button', { name: 'History', exact: true }).click({ timeout: T.short });
  await manager.locator('.manager-history-page').waitFor({ timeout: T.short });
}
const agentProfile = (id, name, icon, model, tools) => ({ id, enabled: true, name, icon, description: '', instructions: '', providerId: 'env', model, tools, skills: [], templates: [], sites: {}, canAsk: false, canBeAsked: false });
AGENT_PROFILES['agent-manager'] = [
  agentProfile('clicker', 'clicker', '🖱', 'act-click', ['browser.find', 'browser.click']),
  agentProfile('reader', 'reader', '📖', 'manager-slow', []),
];
MODEL_OF['agent-manager'] = 'basic'; // the side panel's own turn, after
EXPECT['agent-manager'] = HELLO;

RUN['agent-manager'] = async ({ page, errors, ctx }) => {
  const deals = await ctx.newPage();
  await deals.goto(`http://localhost:${PORT}/deals`);
  await page.bringToFront();
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  const rowOf = (name) => manager.locator('.manager-list').getByRole('listitem').filter({ hasText: name });
  const chat = () => manager.frameLocator('iframe.manager-frame:not([hidden])');

  // A new session, as that agent (picked in Search: an empty chat), moved to the tab whose title starts so
  // (the chat's tab picker); what the picker offered, and the tabs it would not give.
  const start = async (tabTitle, agent) => {
    await emptyChat(manager, agent);
    await chat().locator('.tab-picker > .popover > button').click({ timeout: T.medium });
    const items = chat().locator('.tab-picker-tab');
    await waitFor(async () => (await items.count()) > 0, T.short);
    const offered = await items.evaluateAll((all) => all.map((b) => [b.getAttribute('aria-label') ?? '', b.disabled]));
    const pick = chat().locator('.tab-picker-tab:not([disabled])').filter({ hasText: tabTitle }).first();
    if (!(await pick.count())) errors.push(`new session: no ${tabTitle} tab in ${offered.map(([t]) => t).join(' | ')}`);
    else await pick.click();
    return offered;
  };
  const say = async (text) => {
    const box = chat().getByPlaceholder(/Ask something/);
    await box.waitFor({ timeout: T.medium });
    await box.fill(text);
    await box.press('Enter');
  };

  const first = await start('Deals', 'reader');
  if (first.some(([t]) => t.startsWith('Agents Panel'))) errors.push('the manager offered its own tab');
  await say('read it');
  const second = await start('Demo Shop', 'clicker');
  if (!second.some(([t, disabled]) => t.startsWith('Deals') && t.includes("another session's") && disabled)) errors.push(`the tab of another session was not marked: ${JSON.stringify(second)}`);
  // Its empty chat's diagram is of that agent: its two tools, nothing else of Browser's.
  const tree = chat().getByRole('group', { name: 'What 🖱 clicker can be told to use' });
  await tree.getByRole('button', { name: /^Browser, 2 mentions: write \$browser\.$/ }).waitFor({ timeout: T.medium }).catch(() => errors.push('no diagram of the clicker\'s tools'));
  if (await tree.getByRole('button', { name: /^Web/ }).count()) errors.push('the diagram shows tools the clicker does not have');
  await say('buy it');

  // The clicker waits for you; meanwhile the reader is still at work.
  if (!(await waitFor(async () => (await rowOf('clicker').innerText()).includes('Waiting for you'), T.turn))) errors.push(`clicker not waiting: ${await rowOf('clicker').innerText()}`);
  const reading = await rowOf('reader').innerText();
  if (!/\d+\/15/.test(reading)) errors.push(`reader not working while the other waits: ${reading}`);
  if ((await manager.locator('.manager-home .manager-badge').innerText().catch(() => '')) !== '1') errors.push('no "1" that needs you on Home');
  // Answered from Home, without opening the clicker's chat: its card there.
  await manager.getByRole('button', { name: 'Home', exact: true }).click();
  const needs = manager.getByRole('region', { name: 'Needs you' });
  if (process.env.E2E_SHOTS) await needs.locator('.child-cards').waitFor({ timeout: T.medium }).then(() => manager.screenshot({ path: `${process.env.E2E_SHOTS}/panel-home.png` }), () => undefined);
  await needs.getByRole('button', { name: 'Allow', exact: true }).click({ timeout: T.medium }).catch(() => errors.push('Home: could not answer the card'));
  await rowOf('clicker').locator('.session-main').click();
  await chat().getByText('ACT OK').waitFor({ timeout: T.turn }).catch(() => errors.push('clicker: no ACT OK'));
  await rowOf('reader').locator('.session-main').click();
  await chat().getByText('SLOW DONE').waitFor({ timeout: T.turn }).catch(() => errors.push('reader: no SLOW DONE'));
  for (const name of ['clicker', 'reader']) {
    if (!(await waitFor(async () => (await rowOf(name).innerText()).includes('Done'), T.medium))) errors.push(`${name} row: ${await rowOf(name).innerText()}`);
  }

  // History: each conversation with its agent; the side panel's agent unchanged.
  const index = (await stored(manager, 'convIndex')) ?? [];
  for (const id of ['clicker', 'reader']) {
    if (!index.some((c) => c.agents?.some((a) => a.id === id))) errors.push(`history: no conversation with ${id}: ${JSON.stringify(index.map((c) => c.agents))}`);
  }
  const settings = await stored(manager, 'settings');
  if (settings.activeAgentId !== undefined) errors.push(`the side panel's agent changed to ${settings.activeAgentId}`);
  const panelAgent = await page.locator('.agent-picker-name').innerText().catch(() => '');
  if (panelAgent !== 'Browser') errors.push(`the side panel shows ${panelAgent}`);
  // Marked as started in the Agents Panel.
  if (!index.every((c) => c.origin === 'manager')) errors.push(`history: not marked as from the Agents Panel: ${JSON.stringify(index.map((c) => [c.title, c.origin]))}`);

  // The side panel's history: a conversation open in a row does not open there; its click shows that row.
  await rowOf('clicker').locator('.session-main').click();
  await page.bringToFront();
  await page.getByRole('button', { name: 'Conversation history', exact: true }).click();
  const inPanel = page.locator('.history-item').filter({ hasText: 'read it' });
  if (!(await waitFor(async () => (await inPanel.innerText().catch(() => '')).includes('In the Agents Panel'), T.medium))) errors.push(`panel history: ${await inPanel.innerText().catch(() => 'no "read it"')}`);
  if (!(await inPanel.locator('.history-origin').count())) errors.push('panel history: no mark of the Agents Panel');
  await inPanel.locator('.history-open').click();
  if (!(await waitFor(async () => (await rowOf('reader').locator('.session-main').getAttribute('aria-current')) === 'true', T.medium))) errors.push('panel history: the reader row was not shown');
  if (await page.getByText('SLOW DONE').count()) errors.push('panel history: opened a conversation a row has open');
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  // The reader's session closed: its conversation goes to the History (its page, under More), saved, and goes on in a new row with its agent.
  await manager.bringToFront();
  await (await rowMenu(rowOf('reader'))).getByRole('menuitem', { name: 'Close', exact: true }).click();
  await openHistory(manager).catch(() => errors.push('closed: no History page'));
  const saved = manager.locator('.manager-history-page').getByRole('listitem').filter({ hasText: 'read it' });
  if (!(await waitFor(async () => (await saved.innerText().catch(() => '')).includes('Saved'), T.medium))) errors.push(`closed: not listed as saved: ${await saved.innerText().catch(() => 'none')}`);
  await saved.locator('.session-main').click();
  await chat().getByText('SLOW DONE').waitFor({ timeout: T.medium }).catch(() => errors.push('continue: the saved conversation did not open'));
  const src = await manager.locator('iframe.manager-frame:not([hidden])').getAttribute('src').catch(() => '');
  if (new URL(src ?? '', 'chrome-extension://x/').searchParams.get('agent') !== 'reader') errors.push(`continue: not with its own agent: ${src}`);
  if (!(await waitFor(async () => (await rowOf('reader').innerText().catch(() => '')).includes('read it'), T.medium))) errors.push('continue: no row for it');

  // Reopened, the page lists its rows again, stopped, with no chat; one clicked goes on on its tab.
  await waitFor(async () => (await stored(manager, 'managerRows'))?.length === 2, T.medium);
  await manager.reload();
  for (const name of ['clicker', 'reader']) {
    if (!(await waitFor(async () => (await rowOf(name).innerText().catch(() => '')).includes('Stopped'), T.medium))) errors.push(`reopened: ${name} row: ${await rowOf(name).innerText().catch(() => 'none')}`);
  }
  if (await manager.locator('iframe.manager-frame').count()) errors.push('reopened: a chat loaded before any row was clicked');
  await rowOf('reader').locator('.session-main').click();
  await chat().getByText('SLOW DONE').waitFor({ timeout: T.medium }).catch(() => errors.push('reopened: the reader row did not go on with its conversation'));
  if ((await rowOf('reader').innerText()).includes('Stopped')) errors.push('reopened: the reader row still says Stopped');
  await page.bringToFront();
};

// The Agents Panel's tools: the agent of a row the user started starts another (confirmed on its card),
// in a row under it with no page, and waits for its answer; the one it started gets none of the tools. Its
// first browser call opens a tab of its own, which its row works on from then on.
AGENT_PROFILES['panel-tools'] = [
  { ...agentProfile('boss', 'boss', '🧭', 'panel-boss', []), canAsk: true },
  { ...agentProfile('worker', 'worker', '🔧', 'panel-worker', ['browser.navigate']), canBeAsked: true },
];
EXPECT['panel-tools'] = /[\s\S]*/;
TURNS['panel-tools'] = 0;

// The boss started on the Deals tab, told `prompt`, and its card for agent.start allowed: the page and its chat.
async function bossAllowed({ page, errors, ctx }, prompt) {
  const deals = await ctx.newPage();
  await deals.goto(`http://localhost:${PORT}/deals`);
  await page.bringToFront();
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  const chat = () => manager.frameLocator('iframe.manager-frame:not([hidden])');
  await emptyChat(manager, 'boss');
  await chat().locator('.tab-picker > .popover > button').click({ timeout: T.medium });
  await chat().locator('.tab-picker-tab:not([disabled])').filter({ hasText: 'Deals' }).first().click({ timeout: T.medium }).catch(() => errors.push('no Deals tab to pick'));
  const box = chat().getByPlaceholder(/Ask something/);
  await box.waitFor({ timeout: T.medium });
  await box.fill(prompt);
  await box.press('Enter');
  const card = chat().getByRole('alertdialog');
  await card.waitFor({ timeout: T.turn }).catch(() => errors.push('agent.start: no card'));
  const cardText = await card.innerText().catch(() => '');
  if (!cardText.includes('count to three')) errors.push(`agent.start card: ${cardText}`);
  await card.getByRole('button', { name: 'Allow', exact: true }).click({ timeout: T.medium }).catch(() => errors.push('agent.start: could not allow'));
  return { manager, chat, cardText };
}
// The page button beside the page bar: [pressed, disabled].
const pageButton = async (chat) => {
  const b = chat().locator('.pagebar button[aria-label^="Attach the active page"]');
  return [await b.getAttribute('aria-pressed', { timeout: 5000 }).catch(() => '?'), await b.isDisabled({ timeout: 5000 }).catch(() => '?')];
};
const lastAnswer = async (chat) => (await chat().locator('.msg.assistant').last().innerText().catch(() => '')).slice(0, 300);

// A session that ends while another place of the page shows is unread: first in Current, with the beginning of
// its answer, also once the page is loaded again. Marked by hand from its ⋯ menu, and read once opened.
AGENT_PROFILES['panel-unread'] = [agentProfile('reader', 'reader', '📖', 'manager-slow', [])];
MODEL_OF['panel-unread'] = 'basic'; // the side panel's own turn, after
EXPECT['panel-unread'] = HELLO;

RUN['panel-unread'] = async ({ page, errors, ctx }) => {
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  const current = manager.getByRole('region', { name: 'Current', exact: true });
  const row = current.getByRole('listitem').filter({ hasText: 'read it' });
  const head = current.locator('.manager-section-fold');
  const text = () => row.innerText().catch(() => 'no row');
  const is = async (what, wanted, timeout = T.medium) => {
    if (!(await waitFor(async () => (await text()).includes('Finished · unread') === wanted, timeout))) errors.push(`${what}: ${JSON.stringify(await text())}`);
  };
  const chat = () => manager.frameLocator('iframe.manager-frame:not([hidden])');
  const say = async (what) => {
    const box = chat().getByPlaceholder(/Ask something/);
    await box.waitFor({ timeout: T.medium });
    await box.fill(what);
    await box.press('Enter');
  };
  await startSession(manager, 'reader', 'read it');
  await row.waitFor({ timeout: T.medium });
  await manager.getByRole('button', { name: 'Home', exact: true }).click();
  await is('ended behind Home, not unread', true, T.turn);
  if (!(await text()).includes('Slow 1. Slow 2.')) errors.push(`no beginning of its answer: ${await text()}`);
  if (!/Current\s*· 1 unread/i.test(await head.innerText())) errors.push(`Current's head: ${await head.innerText()}`);
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/panel-unread-row.png` });

  await waitFor(async () => (await stored(manager, 'managerRows'))?.length === 1, T.medium);
  await manager.reload();
  await is('loaded again, not unread', true);
  await (await rowMenu(row)).getByRole('menuitem', { name: 'Mark as read', exact: true }).click();
  await is('marked read, still unread', false);
  if (/unread/i.test(await head.innerText())) errors.push(`marked read, Current's head: ${await head.innerText()}`);
  await (await rowMenu(row)).getByRole('menuitem', { name: 'Mark as unread', exact: true }).click();
  await is('marked unread, still read', true);
  await row.locator('.session-main').click();
  await chat().getByText('SLOW DONE').waitFor({ timeout: T.medium }).catch(() => errors.push('its chat did not open'));
  await is('opened, still unread', false);
  // Its next turn ends on screen: read at once.
  await say('again');
  await waitFor(async () => /\d+\/15/.test(await text()), T.medium);
  if (!(await waitFor(async () => (await text()).includes('Done'), T.turn))) errors.push(`ended on screen: ${await text()}`);
  await is('ended on screen, unread', false);
  await manager.close();
  await page.bringToFront();
};

// user.notify: a session behind Home notifies: a line in the popup, unread; the next within the minute is only a
// count; Open shows its session. The side panel's own turn, after, is on screen: nothing apart.
AGENT_PROFILES['user-notify'] = [agentProfile('watcher', 'watcher', '🔔', 'user-notify', ['user.notify'])];
EXPECT['user-notify'] = ['NOTIFIED: Not shown apart', 'Export ready'];

RUN['user-notify'] = async ({ page, errors, ctx, extId, sw }) => {
  await sw.evaluate(() => {
    globalThis.__shown = [];
    for (const name of ['create', 'update']) {
      const real = chrome.notifications[name].bind(chrome.notifications);
      // Kept for the scenarios that follow: one created with no id has its options first.
      chrome.notifications[name] = (...args) => {
        const o = typeof args[0] === 'string' ? args[1] : args[0];
        globalThis.__shown.push([name, o?.title, o?.message]);
        return real(...args);
      };
    }
  });
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  const row = manager.getByRole('region', { name: 'Current', exact: true }).getByRole('listitem').filter({ hasText: 'tell me' });
  const chat = () => manager.frameLocator('iframe.manager-frame:not([hidden])');
  const home = () => manager.getByRole('button', { name: 'Home', exact: true }).click();
  await startSession(manager, 'watcher', 'tell me');
  await home();
  if (!(await waitFor(async () => (await row.innerText().catch(() => '')).includes('Export ready: It has 12 rows.'), T.turn))) errors.push(`not unread by it: ${await row.innerText().catch(() => 'no row')}`);
  await row.locator('.session-main').click();
  await chat().getByText('NOTIFIED: The user was notified.').waitFor({ timeout: T.turn }).catch(() => errors.push('not told it was notified'));
  await chat().locator('.notice-row', { hasText: 'Export ready' }).first().waitFor({ timeout: T.short }).catch(() => errors.push('no row in the chat'));
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/user-notify-chat.png` });
  const kept = () => sw.evaluate(async () => (await chrome.storage.session.get('userNotices')).userNotices);
  // Its chat on screen: its line in the popup stays, until it is opened or dismissed.
  await manager.waitForTimeout(T.short);
  if ((await kept())?.[0]?.seen) errors.push(`its chat on screen, no longer listed: ${JSON.stringify(await kept())}`);
  // Again, behind Home, within the minute.
  await chat().getByPlaceholder(/Ask something/).fill('again');
  await chat().getByPlaceholder(/Ask something/).press('Enter');
  await home();
  if (!(await waitFor(async () => (await kept())?.[0]?.more === 1 && !(await kept())[0].seen, T.turn))) errors.push(`not grouped: ${JSON.stringify(await kept())}`);
  const shown = await sw.evaluate(() => globalThis.__shown);
  if (shown[0]?.join('|') !== 'create|Export ready|It has 12 rows.' || shown.some(([name], i) => i > 0 && name === 'create')) errors.push(`system notifications: ${JSON.stringify(shown)}`);
  const popup = await ctx.newPage();
  await popup.setViewportSize({ width: 300, height: 520 });
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  const line = popup.getByRole('group', { name: 'Notification: Export ready' });
  await line.waitFor({ timeout: T.medium }).catch(() => errors.push('popup: no line'));
  if (!(await line.innerText().catch(() => '')).includes('1 more · tell me')) errors.push(`popup: ${await line.innerText().catch(() => '')}`);
  if (process.env.E2E_SHOTS) await popup.screenshot({ path: `${process.env.E2E_SHOTS}/user-notify-popup.png` });
  await line.getByRole('menuitem', { name: /^Open/ }).click();
  await chat().getByText('NOTIFIED: Grouped with the notification sent').waitFor({ timeout: T.turn }).catch(() => errors.push('Open did not show its session, or its reply'));
  // Closed, the panel opens at it.
  await manager.close({ runBeforeUnload: false });
  await sw.evaluate(async () => chrome.storage.session.set({ userNotices: (await chrome.storage.session.get('userNotices')).userNotices.map(({ seen, ...n }) => n) }));
  const again = await ctx.newPage();
  await again.goto(`chrome-extension://${extId}/popup.html`);
  const reopened = ctx.waitForEvent('page', { timeout: T.turn });
  await again.getByRole('menuitem', { name: /^Open: Export ready/ }).click();
  const panel = await reopened.catch(() => undefined);
  await panel?.frameLocator('iframe.manager-frame:not([hidden])').getByText('NOTIFIED: Grouped').waitFor({ timeout: T.turn }).catch(() => errors.push('the panel did not open at its session'));
  if (!panel) errors.push('Open did not open the panel');
  await panel?.close();
  await page.bringToFront();
};

RUN['panel-tools'] = async ({ page, errors, ctx }) => {
  const { manager, chat, cardText } = await bossAllowed({ page, errors, ctx }, 'get it done');
  // The card shows every field of the brief, by its label.
  for (const [label, value] of [['Already known', WORKER_BRIEF.context], ['Do not', WORKER_BRIEF.constraints], ['Done when', WORKER_BRIEF.done], ['Send back', WORKER_BRIEF.report]]) {
    if (!cardText.includes(label) || !cardText.includes(value)) errors.push(`agent.start card: no ${label}: ${cardText.slice(0, 400)}`);
  }
  // The worker, with no page: its first browser call opens a tab of its own (blank, as its card asks), which
  // its row works on from then on.
  // Its card shows in the boss's chat too, by who asks: allowed there, it goes on.
  const asks = chat().locator('.child-cards');
  await asks.waitFor({ timeout: T.turn }).catch(() => errors.push("boss: no card of the worker's navigation in its chat"));
  if (!(await asks.innerText().catch(() => '')).includes('worker asks you')) errors.push(`boss: the worker's card: ${await asks.innerText().catch(() => '')}`);
  await asks.getByRole('button', { name: 'Allow', exact: true }).click({ timeout: T.medium }).catch(() => errors.push("boss: could not allow the worker's navigation"));
  await asks.waitFor({ state: 'detached', timeout: T.medium }).catch(() => errors.push("boss: the worker's card stays once answered"));
  const workerRow = manager.locator('.manager-list').getByRole('listitem').filter({ hasText: 'worker' });
  await workerRow.locator('.session-main').click({ timeout: T.turn }).catch(() => errors.push('no worker row'));
  await chat().getByText('WORKER DONE').waitFor({ timeout: T.turn }).catch(async () => errors.push(`worker: ${await lastAnswer(chat)}`));
  if (await chat().getByRole('alertdialog').count()) errors.push('worker: its card stays in its row once answered in the boss');
  if (!(await waitFor(async () => (await chat().locator('.pagebar').innerText().catch(() => '')).includes('localhost'), T.medium))) errors.push(`worker: its page bar once it opened its tab: ${await chat().locator('.pagebar').innerText().catch(() => '')}`);
  // With its page, the page button follows the setting again (on by default).
  const withPage = await pageButton(chat);
  if (withPage[0] !== 'true' || withPage[1] !== false) errors.push(`worker: the page button with its page: ${withPage}`);
  if (!(await waitFor(async () => (await stored(manager, 'managerRows'))?.some((r) => r.parent && Number.isInteger(r.tabId)), T.medium))) errors.push(`worker row: no tab kept: ${JSON.stringify(await stored(manager, 'managerRows'))}`);
  await manager.locator('.manager-list').getByRole('listitem').filter({ hasText: 'boss' }).first().locator('.session-main').click({ timeout: T.medium }).catch(() => errors.push('no boss row'));
  await chat().getByText('BOSS OK').waitFor({ timeout: T.turn }).catch(async () => errors.push(`boss: ${await lastAnswer(chat)}`));
  // Under its agent.start call, the worker's run, as its row's chat told it.
  const under = chat().locator('.started-run');
  await under.getByText('WORKER DONE').waitFor({ state: 'attached', timeout: T.medium }).catch(async () => errors.push(`boss: no worker run under its call: ${await under.count()} · ${(await under.first().innerText().catch(() => '')).slice(0, 200)}`));
  if (await under.first().evaluate((d) => d.open).catch(() => true)) errors.push('boss: the worker run under its call still open once it ended');
  if (process.env.E2E_SHOTS) {
    await under.first().evaluate((d) => { d.open = true; }).catch(() => {});
    await manager.screenshot({ path: `${process.env.E2E_SHOTS}/panel-started-run.png` });
  }
  // Told by agent.wait: no notice after it (manager/notices GRACE_MS is 3 s).
  await manager.waitForTimeout(4500);
  if (await chat().locator('.msg-event').count()) errors.push('a notice came after agent.wait told the answer');
  const worker = manager.locator('.manager-list').getByRole('listitem').filter({ hasText: 'worker' });
  // Its title is its task, not what the model got; the tree's line joins it to the boss.
  const workerText = await worker.innerText().catch(() => 'none');
  if (!workerText.startsWith('count to three') || workerText.includes('The agent')) errors.push(`worker row: ${workerText}`);
  if (!(await worker.locator('.session-main').getAttribute('title').catch(() => ''))?.includes('Started by 🧭 boss')) errors.push('worker row: no "Started by 🧭 boss"');
  const tree = await manager.locator('.session-item').evaluateAll((rows) => rows.map((r) => r.classList.contains('child')));
  if (JSON.stringify(tree) !== '[false,true]') errors.push(`tree: ${JSON.stringify(tree)}`);
  await worker.locator('.session-main').click({ timeout: T.medium }).catch(() => errors.push('no worker row to click'));
  await chat().getByText('WORKER DONE').waitFor({ timeout: T.medium }).catch(() => errors.push('worker: its chat has no WORKER DONE'));
  // Its chat shows the brief as its message, without how it was told to answer.
  const asked = await chat().locator('.msg.user').first().innerText().catch(() => '');
  if (!asked.includes('count to three') || !asked.includes(WORKER_BRIEF.constraints) || !asked.includes('Do not') || asked.includes(BRIEF_ANSWER.trim().split('\n')[0]) || asked.includes('The agent'))
    errors.push(`worker: its message: ${asked.slice(0, 400)}`);
  await page.bringToFront();
};

// A boss that does not wait (it ends its turn once the worker is started) is told when the worker has
// answered, and goes on by itself: its chat shows a line, the model gets the signal and asks for the answer.
AGENT_PROFILES['panel-notice'] = AGENT_PROFILES['panel-tools'].map((a) => (a.id === 'boss' ? { ...a, model: 'panel-boss-async' } : { ...a, tools: [] }));
EXPECT['panel-notice'] = /[\s\S]*/;
TURNS['panel-notice'] = 0;

RUN['panel-notice'] = async ({ page, errors, ctx }) => {
  const { manager, chat } = await bossAllowed({ page, errors, ctx }, 'start it and go');
  await chat().getByText('BOSS STARTED').waitFor({ timeout: T.turn }).catch(async () => errors.push(`boss start: ${await lastAnswer(chat)}`));
  await chat().getByText('NOTICED OK').waitFor({ timeout: T.turn }).catch(async () => errors.push(`boss notice: ${await lastAnswer(chat)}`));
  // A muted line, not a message of the user's, naming the row by its title (the worker's task), never by its id.
  const line = chat().locator('.msg-event', { hasText: 'answered' });
  const lineText = (await line.first().innerText({ timeout: T.medium }).catch(() => '')).trim();
  if (!lineText) errors.push('notice: its line is not in the chat');
  else if (!/^↳ worker · .+ answered$/.test(lineText) || lineText.includes('(row ')) errors.push(`notice line: ${lineText}`);
  if (await chat().locator('.msg.user', { hasText: 'answered' }).count()) errors.push('notice: drawn as a message of the user');
  // A worker that used no page: its row never had a tab, and says so.
  const workerRow = manager.locator('.manager-list').getByRole('listitem').filter({ hasText: 'worker' });
  const workerMenu = await rowMenu(workerRow).catch(() => errors.push('worker row: no ⋯ menu'));
  if (workerMenu && await workerMenu.getByRole('menuitem', { name: 'Go to its tab' }).count()) errors.push('worker row: a tab to go to, with no page');
  await manager.keyboard.press('Escape');
  if (!(await workerRow.innerText().catch(() => '')).includes('no page')) errors.push(`worker row: ${await workerRow.innerText().catch(() => '')}`);
  await workerRow.locator('.session-main').click({ timeout: T.medium }).catch(() => errors.push('no worker row'));
  const bar = await chat().locator('.pagebar').innerText({ timeout: T.medium }).catch(() => '');
  if (!bar.includes('no page')) errors.push(`worker: its page bar: ${bar}`);
  // Nothing of a page goes: the page button shows off, and cannot be switched on.
  const noPage = await pageButton(chat);
  if (noPage[0] !== 'false' || noPage[1] !== true) errors.push(`worker: the page button with no page: ${noPage}`);
  if (ctx.pages().some((p) => p.url() === 'about:blank')) errors.push('worker: a tab was opened for it');
  const kept = (await stored(manager, 'managerRows')) ?? [];
  if (!kept.some((r) => r.parent && r.tabId === undefined)) errors.push(`worker row: kept with a tab: ${JSON.stringify(kept)}`);
  await page.bringToFront();
};

// A script a session runs in the background: its button in that session's chat, with how far it is, its log and
// Stop; none in another session's.
AGENT_PROFILES['panel-script'] = [agentProfile('runner', 'runner', '🏃', 'panel-script', ['jobs.run', 'background.read', 'background.stop'])];
CUSTOM_TOOLS['panel-script'] = [{
  base: 'script', params: {}, enabled: true, id: 'jobs', name: 'jobs.run', description: 'Runs the job.', inputs: [], http: { method: 'GET', url: 'http://localhost' }, background: true,
  script: "plan(['Start', 'Wait']);\nstep(1);\nconst r = await request('GET', '/deals?x=1');\nnote('Started it');\nstep(2);\nawait sleep(60);\nreturn r.status;",
}];
EXPECT['panel-script'] = /[\s\S]*/;
TURNS['panel-script'] = 0;
RUN['panel-script'] = async ({ page, errors, ctx }) => {
  await page.bringToFront();
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  const chat = () => manager.frameLocator('iframe.manager-frame:not([hidden])');
  await startSession(manager, 'runner', 'run the job');
  await chat().getByRole('alertdialog').getByRole('button', { name: 'Allow', exact: true }).click({ timeout: T.turn }).catch(() => errors.push('no card of the script'));
  await chat().getByText('JOB STARTED').waitFor({ timeout: T.turn }).catch(async () => errors.push(`runner: ${await lastAnswer(chat)}`));
  // In the page's list: at work, its script and step under it, though its turn is over.
  const working = manager.getByRole('region', { name: 'Working', exact: true }).filter({ hasText: 'run the job' });
  await working.getByText('1/2 · Wait').waitFor({ timeout: T.medium }).catch(async () => errors.push(`the list: ${await manager.locator('.manager-list').innerText()}`));
  if (!(await working.innerText().catch(() => '')).includes('Script: jobs.run')) errors.push('the list does not name the script');
  const eye = chat().getByRole('button', { name: /^Scripts: 1 running/ });
  await eye.click({ timeout: T.medium }).catch(() => errors.push('no button of its scripts in its session'));
  const menu = chat().locator('.watches-menu');
  await menu.getByText('Started it').waitFor({ timeout: T.medium }).catch(() => undefined);
  const said = await menu.innerText({ timeout: T.medium }).catch(() => '');
  if (!['jobs.run', '1/2', 'Started it', 'Stop', '1 call', 'GET /deals → '].every((s) => said.includes(s))) errors.push(`its menu: ${said}`);
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/panel-script-menu.png` });
  await menu.getByRole('button', { name: 'Stop', exact: true }).click({ timeout: T.medium }).catch(() => errors.push('could not stop it'));
  await menu.getByText('stopped').first().waitFor({ timeout: T.medium }).catch(() => errors.push('it did not stop'));
  await working.waitFor({ state: 'detached', timeout: T.medium }).catch(() => errors.push('the list has it at work once stopped'));
  await emptyChat(manager, 'runner');
  await chat().getByRole('radio', { name: /runner/ }).waitFor({ timeout: T.medium });
  if (await chat().getByRole('button', { name: /^Scripts: \d/ }).count()) errors.push("another session shows this one's script");
  await page.bringToFront();
};

// A background task of a session with no page opens a tab of its own: Home's card goes to that one, and has no
// button for it once closed.
AGENT_PROFILES['panel-task-tab'] = [agentProfile('runner', 'runner', '🏃', 'panel-script', ['jobs.run'])];
CUSTOM_TOOLS['panel-task-tab'] = [{
  base: 'script', params: {}, enabled: true, id: 'jobs', name: 'jobs.run', description: 'Runs the job.', inputs: [], http: { method: 'GET', url: '' }, uses: ['browser.navigate'], background: true,
  script: "const opened = await tool('browser.navigate', { url: 'http://localhost/deals?job' });\nnote(opened.ok ? 'Opened it' : opened.text);\nawait sleep(60);",
}];
EXPECT['panel-task-tab'] = /[\s\S]*/;
TURNS['panel-task-tab'] = 0;
RUN['panel-task-tab'] = async ({ page, errors, ctx }) => {
  await page.bringToFront();
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  const chat = () => manager.frameLocator('iframe.manager-frame:not([hidden])');
  await startSession(manager, 'runner', 'run the job');
  await chat().getByRole('alertdialog').getByRole('button', { name: 'Allow', exact: true }).click({ timeout: T.turn }).catch(() => errors.push('no card of the script'));
  await chat().getByText('JOB STARTED').waitFor({ timeout: T.turn }).catch(async () => errors.push(`runner: ${await lastAnswer(chat)}`));
  const jobTab = ctx.waitForEvent('page', { timeout: T.turn }).catch(() => undefined);
  await chat().getByRole('alertdialog').getByRole('button', { name: 'Allow', exact: true }).click({ timeout: T.turn }).catch(() => errors.push('no card of its navigation'));
  const job = await jobTab;
  if (!job) return void errors.push('the task opened no tab');
  await manager.getByRole('button', { name: 'Home', exact: true }).click();
  const go = manager.getByRole('region', { name: 'Working', exact: true }).locator('.overview-card').getByRole('button', { name: 'Go to its tab' });
  await go.waitFor({ timeout: T.medium }).catch(() => errors.push("Home: no Go to its tab for the task's"));
  const active = (url) => manager.evaluate(async (u) => (await chrome.tabs.query({ active: true })).some((t) => t.url?.includes(u)), url);
  if (await active('/deals?job')) errors.push('its tab was in front already');
  await go.click({ timeout: T.medium }).catch(() => errors.push('Home: could not click Go to its tab'));
  if (!(await waitFor(() => active('/deals?job'), T.medium))) errors.push("Go to its tab did not bring the task's tab to the front");
  await job.close();
  await go.waitFor({ state: 'detached', timeout: T.medium }).catch(() => errors.push('Go to its tab still there once its tab closed'));
  await page.bringToFront();
};

// The user stops a started agent's turn (here while its card waits): the agent that started it is told it
// was the user, by agent.wait (stopped) and agent.send (it cannot go on).
AGENT_PROFILES['panel-stop'] = AGENT_PROFILES['panel-tools'].map((a) => (a.id === 'boss' ? { ...a, model: 'panel-boss-stop' } : a));
EXPECT['panel-stop'] = /[\s\S]*/;
TURNS['panel-stop'] = 0;

RUN['panel-stop'] = async ({ page, errors, ctx }) => {
  const { manager } = await bossAllowed({ page, errors, ctx }, 'start it');
  const workerRow = manager.locator('.manager-list').getByRole('listitem').filter({ hasText: 'worker' });
  await workerRow.locator('.session-main').click({ timeout: T.turn }).catch(() => errors.push('no worker row'));
  // Its own chat, by its frame (the one a parent started), not just the one on screen: while the panel changes
  // chats the boss's is still shown, with the worker's card among those it started, and its Stop would stop the boss.
  const workerChat = () => manager.frameLocator('iframe.manager-frame:not([hidden])[src*="&parent="]');
  const bossChat = () => manager.frameLocator('iframe.manager-frame:not([hidden]):not([src*="&parent="])');
  await workerChat().getByRole('alertdialog').first().waitFor({ timeout: T.turn }).catch(() => errors.push('worker: no card in its chat'));
  await workerChat().getByRole('button', { name: 'Stop', exact: true }).click({ timeout: T.medium }).catch(() => errors.push('worker: no Stop'));
  await manager.locator('.manager-list').getByRole('listitem').filter({ hasText: 'boss' }).first().locator('.session-main').click({ timeout: T.medium }).catch(() => errors.push('no boss row'));
  await bossChat().getByText(/^STOP /).first().waitFor({ timeout: T.turn }).catch(() => undefined);
  const said = await lastAnswer(bossChat);
  if (said !== 'STOP OK') errors.push(`boss: ${said}`);
  await page.bringToFront();
};

// The same from the side panel's chat, without the Agents Panel: agent.start (beside agent.ask) starts the
// worker in the background of the chat, on a tab of its own; the boss ends its turn, a strip over the
// message box says how the worker is, and once it answered the chat is told and the boss goes on by itself.
// The worker's conversation is saved in the history under the boss's, and opens read-only from the strip.
AGENT_PROFILES['agent-background'] = [
  { ...agentProfile('boss', 'boss', '🧭', 'bg-boss', []), canAsk: true },
  { ...agentProfile('worker', 'worker', '🔧', 'bg-worker', []), canBeAsked: true },
];
EXPECT['agent-background'] = /[\s\S]*/;
TURNS['agent-background'] = 0;

RUN['agent-background'] = async ({ page, errors }) => {
  const chat = () => page;
  await chooseAgent(page, 'boss');
  const box = page.getByPlaceholder(/Ask something/);
  await box.fill('start it and go');
  await box.press('Enter');
  const card = page.getByRole('alertdialog');
  await card.waitFor({ timeout: T.turn }).catch(() => errors.push('agent.start: no card'));
  const cardText = await card.innerText().catch(() => '');
  if (!cardText.includes('Start worker in the background') || !cardText.includes('count to three')) errors.push(`agent.start card: ${cardText}`);
  await card.getByRole('button', { name: 'Allow', exact: true }).click({ timeout: T.medium }).catch(() => errors.push('agent.start: could not allow'));
  await page.getByText('BG STARTED').waitFor({ timeout: T.turn }).catch(async () => errors.push(`boss start: ${await lastAnswer(chat)}`));
  // The top bar's button, lit with how many; its panel: the worker by its task, never by what the model got.
  const started = page.locator('.topbar .started-button > button');
  const openStarted = async () => {
    if ((await started.getAttribute('aria-expanded').catch(() => null)) !== 'true') await started.click({ timeout: T.medium }).catch(() => errors.push('the agents button: no click'));
  };
  if (!(await waitFor(async () => !(await started.isDisabled().catch(() => true)), T.medium))) errors.push('the agents button: not on once an agent started');
  else if ((await started.locator('.started-button-count').innerText().catch(() => '')) !== '1') errors.push(`the agents button: count ${await started.innerText().catch(() => '')}`);
  await openStarted();
  const strip = page.getByRole('group', { name: 'Agents started in the background' });
  await strip.waitFor({ timeout: T.medium }).catch(() => errors.push('no panel of started agents'));
  const row = strip.locator('.started-row');
  const rowText = (await row.first().innerText({ timeout: T.medium }).catch(() => 'none')).replace(/\s+/g, ' ');
  if (!rowText.includes('worker · count to three') || rowText.includes('The agent')) errors.push(`panel row: ${rowText}`);
  // Its card, while its row's info button is pointed at (the row itself shows none): what it does, and its task.
  await row.first().locator('.started-info').hover({ timeout: T.medium }).catch(() => errors.push('panel row: its info button cannot be pointed at'));
  const hoverCard = (await page.locator('.started-card').innerText({ timeout: T.medium }).catch(() => 'none')).replace(/\s+/g, ' ');
  if (!hoverCard.includes('SUB-AGENT') || !hoverCard.includes('Task: count to three')) errors.push(`its card: ${hoverCard}`);
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/agent-background-card.png` });
  await page.mouse.move(0, 0);
  // Told once it answered, the boss asks for the answer by itself.
  await page.getByText('BG NOTICED OK').waitFor({ timeout: T.turn }).catch(async () => errors.push(`boss notice: ${await lastAnswer(chat)}`));
  // Under its agent.start call, the worker's run, as the background told it.
  await page.locator('.started-run').getByText('BG WORKER DONE').waitFor({ state: 'attached', timeout: T.medium }).catch(async () => errors.push(`no worker run under its call: ${await page.locator('.started-run').count()}`));
  const line = page.locator('.msg-event', { hasText: 'answered' });
  const lineText = (await line.first().innerText({ timeout: T.medium }).catch(() => '')).replace(/\s+/g, ' ').trim();
  if (!/^↳ worker · count to three answered · Open$/.test(lineText)) errors.push(`notice line: ${lineText || 'none'}`);
  if (await page.locator('.msg.user', { hasText: 'answered' }).count()) errors.push('notice: drawn as a message of the user');
  if (!(await waitFor(async () => (await row.first().locator('.session-dot.done').count()) === 1, T.medium))) errors.push('panel: the worker is not shown as done');
  // Saved under the boss's conversation.
  const saved = async () => {
    const index = (await stored(page, 'convIndex')) ?? [];
    const child = index.find((c) => c.startedBy);
    return child && index.some((c) => c.id === child.startedBy && c.agentId === 'boss') ? child : undefined;
  };
  if (!(await waitFor(saved, T.medium))) errors.push(`history: ${JSON.stringify(await stored(page, 'convIndex'))?.slice(0, 400)}`);
  else if ((await saved()).agentId !== 'worker' || (await saved()).title !== 'count to three') errors.push(`history: the worker's is ${JSON.stringify(await saved())}`);
  // Its session, from the notice's line: the chat's pieces under a band, with a box to write to it.
  await line.first().getByRole('button', { name: 'Open', exact: true }).click({ timeout: T.medium }).catch(() => errors.push('notice: no Open'));
  const session = page.getByRole('dialog', { name: /Session of the sub-agent worker/ });
  await session.getByText('BG WORKER DONE').waitFor({ timeout: T.medium }).catch(() => errors.push('its session does not show its answer'));
  const asked = await session.locator('.msg.user').first().innerText().catch(() => '');
  if (!asked.includes('count to three') || asked.includes('The agent') || asked.includes(BRIEF_ANSWER.trim().split('\n')[0])) errors.push(`its session: its message: ${asked.slice(0, 300)}`);
  if (!(await session.getByPlaceholder(/Write to worker/).count())) errors.push('its session has no box to write to it');
  // The chat whole, its menus those of that agent; another conversation is not started from there.
  if (!(await session.locator('.composer-actions').count())) errors.push("its session lacks the chat's menus");
  if (!(await session.locator('.composer-actions button[disabled]').count())) errors.push('its session: New conversation is not off');
  const band = (await session.locator('.started-band').innerText().catch(() => '')).replace(/\s+/g, ' ');
  if (!band.includes('Sub-agent worker') || !band.includes('count to three')) errors.push(`its session: band: ${band}`);
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/agent-background-session.png` });
  await session.locator('.started-band button').first().click({ timeout: T.medium }).catch(() => errors.push('its session: no Back'));
  // A click on its row opens it too, closing the panel; there the button stays, its row marked in the panel.
  await session.waitFor({ state: 'detached', timeout: T.medium }).catch(() => errors.push('its session: Back does not close it'));
  await openStarted();
  await row.first().click({ timeout: T.medium }).catch(() => errors.push('panel row: no click'));
  await session.waitFor({ timeout: T.medium }).catch(() => errors.push('its session, from its row: not opened'));
  if (await strip.count()) errors.push('the panel stays open over the session it opened');
  await openStarted();
  await strip.locator('.started-row.here').waitFor({ timeout: T.medium }).catch(() => errors.push('its session, from its row: no row marked in the panel'));
  await page.keyboard.press('Escape');
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/agent-background-session.png` });
  await session.locator('.started-band button').first().click({ timeout: T.medium }).catch(() => errors.push('its session: no Back (from its row)'));
  // In the history, under the one that started it.
  await page.getByRole('button', { name: 'Conversation history', exact: true }).click({ timeout: T.medium }).catch(() => errors.push('no history button'));
  const items = page.locator('.history-item');
  await items.first().waitFor({ timeout: T.medium }).catch(() => errors.push('history: empty'));
  const tree = await items.evaluateAll((list) => list.map((i) => i.classList.contains('started-under')));
  if (JSON.stringify(tree) !== '[false,true]') errors.push(`history tree: ${JSON.stringify(tree)}`);
  await page.keyboard.press('Escape');
  // Removed from the list by the user: the panel goes and the button is off again; its session stays in the history.
  await openStarted();
  await strip.getByRole('button', { name: /^Remove worker/ }).click({ timeout: T.medium }).catch(() => errors.push('panel: no Remove'));
  if (!(await waitFor(async () => (await strip.count()) === 0, T.medium))) errors.push('panel: still there with no agent');
  if (!(await waitFor(() => started.isDisabled(), T.medium))) errors.push('the agents button: still on with no agent');
};

// A started agent that asks to keep its tab (browser.navigate keep_tab): its card says so, the tab stays open
// once it is done, and closes when the user removes the agent from the list.
AGENT_PROFILES['agent-keep-tab'] = [
  { ...agentProfile('boss', 'boss', '🧭', 'bg-boss', []), canAsk: true },
  { ...agentProfile('worker', 'worker', '🔧', 'keep-worker', ['browser.navigate']), canBeAsked: true },
];
EXPECT['agent-keep-tab'] = /[\s\S]*/;
TURNS['agent-keep-tab'] = 0;

RUN['agent-keep-tab'] = async ({ page, errors, ctx }) => {
  const deals = () => ctx.pages().filter((p) => p.url().endsWith('/deals')).length;
  await chooseAgent(page, 'boss');
  const box = page.getByPlaceholder(/Ask something/);
  await box.fill('start it and go');
  await box.press('Enter');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Allow', exact: true }).click({ timeout: T.turn }).catch(() => errors.push('agent.start: could not allow'));
  const ask = page.locator('.started-asks-chat .started-ask');
  await ask.locator('.started-ask-fold').click({ timeout: T.turn }).catch(() => errors.push('the worker asks nothing'));
  const card = (await ask.innerText().catch(() => '')).replace(/\s+/g, ' ');
  if (!card.includes('/deals') || !card.includes('Keeps its tab open')) errors.push(`its card: ${card}`);
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/agent-keep-tab-card.png` });
  await ask.getByRole('button', { name: 'Allow', exact: true }).click({ timeout: T.medium }).catch(() => errors.push('the worker: could not allow'));
  await page.getByText('BG NOTICED OK').waitFor({ timeout: T.turn }).catch(async () => errors.push(`boss notice: ${await lastAnswer(() => page)}`));
  if (deals() !== 1) errors.push(`done: ${deals()} tabs of its page, not the one it keeps`);
  await page.locator('.topbar .started-button > button').click({ timeout: T.medium }).catch(() => errors.push('no agents button'));
  await page.getByRole('group', { name: 'Agents started in the background' }).getByRole('button', { name: /^Remove worker/ }).click({ timeout: T.medium }).catch(() => errors.push('panel: no Remove'));
  if (!(await waitFor(async () => deals() === 0, T.medium))) errors.push('removed: its tab stays open');
};

// The chat full-screen in a tab (sidepanel.html?full, opened where the chat cannot be on the page or in
// the side panel; the side panel's button now opens the Agents Panel): it works on the last web tab,
// keeps history but has no pin or move, and its agent is its own.
AGENT_PROFILES['fullscreen-chat'] = [agentProfile('reader', 'reader', '📖', 'basic', [])];
MODEL_OF['fullscreen-chat'] = 'basic';
EXPECT['fullscreen-chat'] = HELLO;

RUN['fullscreen-chat'] = async ({ page, errors, ctx, extId, shop }) => {
  if (await page.getByRole('button', { name: 'Open in a tab', exact: true }).count()) errors.push('the side panel still shows Open in a tab');
  await shop.bringToFront();
  const full = await ctx.newPage();
  await full.goto(`chrome-extension://${extId}/sidepanel.html?full`);
  await full.locator('.app.full').waitFor({ timeout: T.medium }).catch(() => errors.push('no full-screen chat'));
  if (!(await waitFor(async () => (await full.locator('.pagebar .host').innerText().catch(() => '')) === HOST, T.medium))) {
    errors.push(`full: works on ${await full.locator('.pagebar .host').innerText().catch(() => '?')}`);
  }
  for (const name of ['Follow me across tabs', 'Float on this page', 'Agents Panel', 'Open in a tab']) {
    if (await full.getByRole('button', { name, exact: true }).count()) errors.push(`full: shows ${name}`);
  }
  if (!(await full.getByRole('button', { name: 'Conversation history', exact: true }).count())) errors.push('full: no history button');

  await chooseAgent(full, 'reader');
  const box = full.getByPlaceholder(/Ask something/);
  await box.fill('hello');
  await box.press('Enter');
  await full.getByText(HELLO).waitFor({ timeout: T.turn }).catch(() => errors.push('full: no answer'));
  const settings = await stored(full, 'settings');
  if (settings.activeAgentId !== undefined) errors.push(`the side panel's agent changed to ${settings.activeAgentId}`);

  await full.close();
  await page.bringToFront();
};

// A save edited on its card in the full-screen chat too (helpers editSkillOnCard); the side panel sends nothing.
TURNS['skill-edit-full'] = 0;
EXPECT['skill-edit-full'] = /[\s\S]*/;

RUN['skill-edit-full'] = async ({ page, errors, ctx, extId, shop }) => {
  await shop.bringToFront();
  const full = await ctx.newPage();
  await full.goto(`chrome-extension://${extId}/sidepanel.html?full`);
  const box = full.getByPlaceholder(/Ask something/);
  await box.fill('save a skill');
  await box.press('Enter');
  await full.getByRole('alertdialog').waitFor({ timeout: T.medium }).catch(() => errors.push('full: no confirmation card'));
  await editSkillOnCard(full).catch((e) => errors.push(`full card: ${e.message.split('\n')[0]}`));
  await full.getByText('EDIT SAVE OK').waitFor({ timeout: T.turn }).catch(() => errors.push('full: no EDIT SAVE OK'));
  await editedSkillSaved(full).catch((e) => errors.push(`full: ${e.message.split('\n')[0]}`));
  await full.close();
  await page.bringToFront();
};

// A room: made from the sidebar's New with one agent, picked in its Rooms section, its moderator's chat under the room's
// bar with no page bar, agent picker or project; the moderator is told the room and its agents, gets no page
// and no page or agent tool (the mock answers ROOM OK). The room keeps its conversation, and goes on with it
// once the page is opened again.
AGENT_PROFILES.room = [
  { ...agentProfile('reader', 'reader', '📖', 'room', []), description: 'Reads pages.', canBeAsked: true },
  { ...agentProfile('writer', 'writer', '✍', 'room', []), description: 'Writes notes.', canBeAsked: true },
];
EXPECT.room = HELLO;

// Shown for real, not only clickable: its box inside the window and it the element drawn at its centre (a
// container that clips it, or one over it, makes the browser hit another one there).
const onScreen = (locator) => locator.evaluate((el) => {
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return `outside the window: ${JSON.stringify(r)}`;
  const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return at === el || el.contains(at) ? '' : `covered by ${at?.outerHTML.slice(0, 120)}`;
}).catch((e) => String(e).slice(0, 200));

// A room's View menu (on its bar, named after what shows): Channel, Both, Board, Panel or Moderator's chat.
async function showView(manager, name, timeout = T.short) {
  await manager.locator('.room-view-button[title$=" is shown"]').click({ timeout });
  await manager.getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name: new RegExp(`^${name}`) }).click({ timeout });
}

// What the chips under the user's messages say, in order.
const chipsOf = (channel) => channel.locator('.channel-chip button[aria-expanded], .channel-chip button:disabled').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));

RUN.room = async ({ page, errors, ctx }) => {
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  const side = manager.locator('.manager-side');
  await side.getByRole('button', { name: 'New', exact: true }).click();
  const newRoom = manager.getByRole('menuitem', { name: 'New room', exact: true });
  const hidden = await onScreen(newRoom);
  if (hidden) errors.push(`room: New room not shown: ${hidden}`);
  await newRoom.click();
  const form = manager.getByRole('form', { name: 'New room' });
  await form.getByLabel('Name', { exact: true }).fill('Team offsite');
  await form.getByLabel('What it is about').fill('Eight people in May.');
  await form.getByRole('checkbox', { name: /reader/ }).check();
  await form.getByRole('checkbox', { name: /writer/ }).check();
  await form.getByRole('button', { name: 'Create', exact: true }).click();

  if ((await manager.locator('.room-bar').count()) === 0) await manager.locator('.room-bar').waitFor({ timeout: T.medium }).catch(() => errors.push('room: no bar'));
  if (!(await side.getByRole('button', { name: 'Room: Team offsite', exact: true }).count())) errors.push('room: not in the sidebar');
  // It opens on its channel, empty. Its Panel: a tile for the moderator and one per agent, free yet; its conversation
  // clicked there, the channel again, where the user writes.
  const channel = manager.getByRole('region', { name: 'Channel' });
  await channel.getByText(/Write what you need/).waitFor({ timeout: T.medium }).catch(() => errors.push('room: not on its channel'));
  await showView(manager, 'Panel');
  const panel = manager.getByRole('region', { name: 'Panel' });
  await panel.waitFor({ timeout: T.medium }).catch(() => errors.push('room: no Panel'));
  const tiles = await panel.locator('.room-agent-item').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))).catch(() => []);
  if (tiles.join() !== 'reader,writer') errors.push(`room: the Panel's agents: ${tiles.join()}`);
  await panel.getByRole('region', { name: 'Conversations' }).getByRole('listitem').first().click({ timeout: T.medium }).catch(() => errors.push('room: no conversation in its Panel'));
  await panel.waitFor({ state: 'detached', timeout: T.short }).catch(() => errors.push('room: its conversation clicked, the Panel stays'));
  const write = channel.getByRole('textbox', { name: 'Message Team offsite' });
  await write.fill('Plan the offsite.').catch(() => errors.push('room: no box in the channel'));
  await write.press('Enter');
  await channel.getByRole('group', { name: 'Asking who wants to answer' }).waitFor({ timeout: T.short }).catch(() => errors.push('channel: does not say its agents are asked'));
  // Asked, the writer would answer and the reader not. The moderator picks who does: the writer declines, so the reader is picked; its
  // answer names the writer, which goes on in the session it has.
  const board = async () => (await stored(manager, 'room-board:' + ((await stored(manager, 'rooms')) ?? [])[0]?.id)) ?? { tasks: [], rounds: [] };
  const answered = (n, text) => waitFor(async () => (await board()).tasks.find((t) => t.n === n)?.answer === text, T.turn * 2);
  if (!(await answered(3, 'WRITTEN'))) errors.push(`room: not handed over: ${JSON.stringify((await board()).tasks)}`);
  const [declined, read, written] = (await board()).tasks;
  if (declined?.state !== 'declined' || declined.agentId !== 'writer' || declined.reason !== 'Not mine') errors.push(`room: the writer's first: ${JSON.stringify(declined)}`);
  if (read?.agentId !== 'reader' || read.by !== 'moderator' || read.answer !== `${HELLO} @writer write it up.`) errors.push(`room: the reader's: ${JSON.stringify(read)}`);
  if (written?.by !== 'reader' || written.agentId !== 'writer' || written.row !== declined?.row) errors.push(`room: the hand-over: ${JSON.stringify(written)}`);
  await channel.getByText('WRITTEN').waitFor({ timeout: T.medium }).catch(() => errors.push('channel: no answer of the writer'));
  const heads = await channel.locator('.channel-post-head b').allInnerTexts();
  if (heads.join() !== 'You,writer,reader,writer') errors.push(`channel: who said it: ${heads.join()}`);
  // One chip each under the message, how it goes now: the writer declined, then was handed it over.
  if (!(await waitFor(async () => (await chipsOf(channel)).join('|') === 'Moderator decided who answers|writer answered|reader answered', T.medium))) errors.push(`channel: its chips: ${(await chipsOf(channel)).join('|')}`);
  if (await channel.getByText(/ROOM (OK|MOVED|MISSING)/).count()) errors.push('channel: what the moderator wrote shows');
  // Its chat, in View: what it was told and said, no page.
  await showView(manager, "Moderator's chat");
  const chat = manager.frameLocator('iframe.manager-frame:not([hidden])');
  await chat.getByPlaceholder(/Ask something/).waitFor({ timeout: T.medium }).catch(() => errors.push('room: no chat'));
  if (await chat.locator('.pagebar').count()) errors.push('room: the moderator shows a page bar');
  await chat.getByText(/ROOM (MOVED|MISSING.*)/).waitFor({ timeout: T.turn }).catch(() => errors.push('room: the moderator was not told of the decline'));
  const answer = await chat.getByText(/ROOM (MOVED|MISSING.*)/).first().innerText().catch(() => '');
  if (answer !== 'ROOM MOVED') errors.push(`room: ${answer}`);
  // One row per agent. One given no address works with no page: its row has no tab.
  const agentRows = async () => ((await stored(manager, 'managerRows')) ?? []).filter((r) => r.task !== undefined);
  if ((await agentRows()).length !== 2) errors.push(`room: its agents' rows: ${JSON.stringify(await agentRows())}`);
  const writerRow = (await agentRows()).find((r) => r.agentId === 'writer');
  if (!writerRow || writerRow.tabId !== undefined) errors.push(`room: the writer's row: ${JSON.stringify(writerRow)}`);
  const status = manager.locator('.room-status');
  if (!/2\/3 done/.test(await status.innerText().catch(() => ''))) errors.push(`room: the bar's status: ${await status.innerText().catch(() => 'none')}`);
  await showView(manager, 'Panel');
  const readerTile = panel.locator('.room-agent-item[aria-label="reader"]');
  if (!(await waitFor(async () => (await readerTile.innerText().catch(() => '')).includes('Done'), T.medium))) errors.push(`room: the reader's tile: ${await readerTile.innerText().catch(() => '')}`);
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-panel.png` });
  // What the reader did, folded; its thread, from the list of them.
  await showView(manager, 'Channel');
  const readerPost = channel.locator('.channel-main .channel-post', { hasText: HELLO });
  const bar = readerPost.locator('.channel-bar');
  const barShows = (on) => waitFor(async () => (await bar.evaluate((el) => getComputedStyle(el).opacity)) === (on ? '1' : '0'), T.short);
  await write.hover();
  if (!(await barShows(false))) errors.push('channel: a message shows its icons with no pointer on it');
  await readerPost.hover();
  if (!(await barShows(true))) errors.push('channel: a message pointed at shows no icons');
  await readerPost.getByRole('button', { name: '1 thought of reader' }).click({ timeout: T.short }).catch(() => errors.push('channel: no thoughts of the reader'));
  await readerPost.getByRole('button', { name: '1 tool of reader' }).click({ timeout: T.short }).catch(() => errors.push('channel: no tools of the reader'));
  const did = readerPost.getByRole('region', { name: 'What reader did' });
  await did.getByText('The writer should write it up.').waitFor({ timeout: T.short }).catch(() => errors.push('channel: its thought does not show'));
  if (!/room__board[^]*The writer should/.test(await did.innerText().catch(() => ''))) errors.push(`channel: what it did, in order: ${await did.innerText().catch(() => '')}`);
  const [floating, list] = [await did.boundingBox(), await channel.locator('.channel-main .channel-log').boundingBox()];
  if (!floating || !list || floating.y < list.y || floating.y + floating.height > list.y + list.height) errors.push(`channel: what it did is cut: ${JSON.stringify([floating, list])}`);
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-steps.png` });
  await manager.keyboard.press('Escape');
  await did.waitFor({ state: 'detached', timeout: T.short }).catch(() => errors.push('channel: Escape does not close what it did'));
  await manager.getByRole('button', { name: 'Threads', exact: true }).click({ timeout: T.short }).catch(() => errors.push('channel: no Threads'));
  const threads = manager.getByRole('complementary', { name: 'Threads', exact: true });
  await threads.waitFor({ timeout: T.short }).catch(() => errors.push('channel: no list of threads'));
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-threads.png` });
  await threads.getByRole('button', { name: /Read the deals/ }).click({ timeout: T.short }).catch(() => errors.push('channel: the thread is not listed'));
  const thread = manager.getByRole('complementary', { name: 'Thread: Read the deals' });
  const reply = thread.getByRole('textbox', { name: 'Reply to reader' });
  await reply.fill('Which ones?').catch(() => errors.push('channel: no box in the thread'));
  await reply.press('Enter');
  await thread.getByText('COMMENTED').waitFor({ timeout: T.turn }).catch(async () => errors.push(`channel: no answer in the thread: ${JSON.stringify((await board()).tasks[1])}`));
  if (!(await answered(2, 'COMMENTED'))) errors.push(`channel: the comment's answer: ${(await board()).tasks[1]?.answer}`);
  if (await channel.locator('.channel-main').getByText('COMMENTED').count()) errors.push('channel: an answer of a thread shows in the channel');
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-channel.png` });
  await thread.getByRole('button', { name: 'Close the thread' }).click({ timeout: T.short }).catch(() => errors.push('channel: the thread does not close'));
  // Named with @, picked from the names offered: straight to it, the moderator told nothing.
  await write.click();
  await write.pressSequentially('@re');
  const names = channel.getByRole('listbox', { name: 'Agents of the room' });
  await names.getByRole('option', { name: /reader/ }).waitFor({ timeout: T.short }).catch(() => errors.push('channel: @ offers no names'));
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-names.png` });
  await write.press('Enter');
  await write.pressSequentially('add the dates.');
  if ((await write.inputValue()) !== '@reader add the dates.') errors.push(`channel: the name picked: ${await write.inputValue()}`);
  if (!(await channel.locator('.channel-main .channel-box-foot').innerText()).includes('Goes straight to reader')) errors.push('channel: whom it goes to');
  await write.press('Enter');
  await channel.getByText('NOTED').waitFor({ timeout: T.turn }).catch(async () => errors.push(`channel: the one named did not answer: ${JSON.stringify((await board()).tasks[3])}`));
  if (!(await answered(4, 'NOTED'))) errors.push(`channel: what the one named was told: ${(await board()).tasks[3]?.answer}`);
  if (await channel.locator('.channel-main .channel-post', { hasText: 'NOTED' }).getByRole('button', { name: /(thought|tool)s? of/ }).count()) errors.push('channel: steps of another task under its answer');
  if ((await chipsOf(channel)).at(-1) !== 'reader answered' || (await channel.locator('.channel-chips').count()) !== 2) errors.push(`channel: the chips of one named: ${(await chipsOf(channel)).join('|')}`);
  if ((await board()).rounds.at(-1)?.direct !== true || (await agentRows()).length !== 2) errors.push(`room: named: ${JSON.stringify((await board()).rounds)}`);
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-named.png` });
  if (await side.getByText('Read the deals').count()) errors.push("room: its tasks' sessions are in the sidebar");
  await manager.locator('.room-bar-name').click(); // the page's focus, not the chat's
  await manager.keyboard.press('b');
  const pane = manager.getByRole('region', { name: 'Board' });
  await pane.waitFor({ timeout: T.short }).catch(() => errors.push('room: B did not open the board'));
  // Board alone: the board over the whole width; Both again beside the conversation.
  await showView(manager, 'Board');
  const wide = await pane.boundingBox();
  if (!wide || wide.width < 600) errors.push(`room: the board alone is not wide: ${JSON.stringify(wide)}`);
  await showView(manager, 'Both');
  // The tab picked is what the room opens on next, kept in its view.
  if (!(await waitFor(async () => Object.values((await stored(manager, 'roomViews'))?.rooms ?? {})[0]?.shows === 'both', T.short))) errors.push(`room: Both not kept: ${JSON.stringify(await stored(manager, 'roomViews'))}`);
  // Its View menu: compact cards for this room alone, kept apart from the room; then full again.
  await manager.locator('.room-view-button[title$=" is shown"]').click();
  const viewMenu = manager.getByRole('dialog', { name: 'View of Team offsite' });
  await viewMenu.getByRole('radio', { name: 'Compact' }).click({ timeout: T.short }).catch(() => errors.push('room: no View menu'));
  await pane.locator('.room-task.compact').first().waitFor({ timeout: T.short }).catch(() => errors.push('room: the cards are not compact'));
  const views = (await stored(manager, 'roomViews'))?.rooms ?? {};
  if (Object.values(views)[0]?.compact !== true || (await stored(manager, 'rooms'))?.[0]?.compact !== undefined) errors.push(`room: its view: ${JSON.stringify(views)}`);
  await viewMenu.getByRole('radio', { name: 'Full' }).click({ timeout: T.short }).catch(() => {});
  await manager.keyboard.press('Escape');
  // A task's drawer, and its agent's session opened from it: one session, all it was asked.
  await pane.getByRole('button', { name: /#4 add the dates/ }).click({ timeout: T.short }).catch(() => errors.push('room: no task card'));
  const drawer = manager.getByRole('complementary', { name: /Task #4 add the dates/ });
  if (!(await drawer.innerText().catch(() => '')).includes('NOTED')) errors.push(`room: the drawer: ${await drawer.innerText().catch(() => '')}`);
  await drawer.getByRole('button', { name: 'Open its session' }).click({ timeout: T.short }).catch(() => errors.push('room: no Open its session'));
  const session = manager.frameLocator('iframe.manager-frame:not([hidden])');
  await session.getByText(HELLO).waitFor({ timeout: T.medium }).catch(() => errors.push("room: its agent's session did not show"));
  await session.getByText('NOTED').waitFor({ timeout: T.medium }).catch(() => errors.push("room: its agent's session has not its last answer"));
  if (!(await manager.locator('.room-bar').innerText().catch(() => '')).includes("reader's session")) errors.push('room: the bar over its session');
  const tabUrl = await session.locator('.pagebar').innerText().catch(() => '');
  if (!tabUrl.includes('localhost')) errors.push(`room: its agent's page bar: ${tabUrl}`);
  await manager.locator('.room-back').click({ timeout: T.short }).catch(() => errors.push('room: no way back'));

  // Its conversation kept with the room, and saved as of it.
  const kept = await waitFor(async () => !!(await stored(manager, 'rooms'))?.[0]?.conversationId, T.long);
  const [room] = (await stored(manager, 'rooms')) ?? [];
  if (!kept) errors.push(`room: its conversation not kept: ${JSON.stringify(room)}`);
  if ((await stored(manager, 'projects'))?.length) errors.push('room: made a project');

  // Opened again: the room goes on with its conversation.
  await manager.reload();
  await side.getByRole('button', { name: 'Room: Team offsite', exact: true }).click({ timeout: T.medium }).catch(() => errors.push('room: not in the sidebar after reload'));
  await channel.getByText('NOTED').first().waitFor({ timeout: T.long }).catch(() => errors.push('room: its channel did not come back'));
  await channel.getByText('Plan the offsite.').first().waitFor({ timeout: T.long }).catch(() => errors.push('room: its conversation did not come back'));
  // An agent named goes on in the session it had, saved.
  await write.fill('@writer once more.');
  await write.press('Enter');
  if (!(await answered(5, 'AGAIN'))) errors.push(`room: named after a reload: ${JSON.stringify((await board()).tasks[4])}`);

  // A long earlier round on its board (thirty tasks, each answer 12,000 characters): read, the board comes
  // bounded, with this round's tasks whole (the mock checks).
  const roomId = room?.id;
  // Under the board's lock, as the page writes it: how the last task went may still be on its way.
  await manager.evaluate((id) => navigator.locks.request(`room-board:${id}`, async () => {
    const key = `room-board:${id}`;
    const b = (await chrome.storage.local.get(key))[key];
    const long = Array.from({ length: 30 }, (_, i) => ({ ...b.tasks[0], n: 100 + i, round: 0, title: `Earlier task ${i}`, state: 'done', answer: 'An earlier answer. '.repeat(630), comments: [], row: undefined, conversationId: undefined }));
    await chrome.storage.local.set({ [key]: { ...b, rounds: [{ n: 0, userMessage: 'Earlier', at: 0 }, ...b.rounds], tasks: [...long, ...b.tasks] } });
  }), roomId);
  await showView(manager, "Moderator's chat");
  const again = manager.frameLocator('iframe.manager-frame:not([hidden])');
  await again.getByPlaceholder(/Ask something/).fill('Read the board.');
  await again.getByPlaceholder(/Ask something/).press('Enter');
  await again.getByText(/^BOARD (OK|BAD.*)$/).waitFor({ timeout: T.turn }).catch(() => errors.push('room: the board not read'));
  const bad = await again.getByText(/^BOARD BAD/).count();
  if (bad) errors.push(`room: ${await again.getByText(/^BOARD BAD/).first().innerText()}`);
  await manager.close();
  await page.bringToFront();
};

// The sidebar with many projects, in a short window: its New menu (New session, New project, New room)
// shows whole under its button, the sidebar scrolls to the last project, and New project opens its form.
EXPECT['rail-menu'] = HELLO;
RUN['rail-menu'] = async ({ page, errors, ctx }) => {
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  const colors = ['#8b5cf6', '#0ea5e9', '#22c55e', '#f59e0b', '#ef4444', '#ec4899'];
  const projects = Array.from({ length: 24 }, (_, i) => ({ id: `p${i}`, name: `Project ${i}`, mark: String.fromCharCode(65 + (i % 26)), color: colors[i % colors.length], keepCount: 10, createdAt: i }));
  await manager.evaluate((list) => chrome.storage.local.set({ projects: list }), projects);
  await manager.setViewportSize({ width: 900, height: 380 });
  const side = manager.locator('.manager-side');
  const last = side.getByRole('button', { name: 'Project 23', exact: true });
  await last.waitFor({ state: 'attached', timeout: T.medium }).catch(() => errors.push('sidebar: no projects'));
  await last.scrollIntoViewIfNeeded();
  if (await onScreen(last)) errors.push(`sidebar: the last project not reached: ${await onScreen(last)}`);
  // MCP, in the sidebar: no server set, so where to add one.
  await side.locator('.manager-nav').getByRole('button', { name: 'MCP', exact: true }).click();
  await manager.locator('.manager-mcp-page', { hasText: 'No MCP server yet' }).waitFor({ timeout: T.short }).catch(() => errors.push('MCP: no page, or no empty state'));
  // Only a project or a room picked unfolds: none here. Home has no entry: the page's name leads there, and the
  // sessions open here are in Current, over the projects, with no filter; the History's is under the rooms.
  if (await side.locator('.manager-kids').count()) errors.push(`sidebar: a list unfolded on MCP: ${await side.locator('.manager-kids').getAttribute('aria-label').catch(() => '')}`);
  if (await side.locator('.manager-nav').getByRole('button', { name: 'Home', exact: true }).count()) errors.push('sidebar: Home still has an entry');
  await side.locator('.manager-head').getByRole('button', { name: 'Home', exact: true }).click();
  await manager.locator('.overview').first().waitFor({ timeout: T.short }).catch(() => errors.push("sidebar: the page's name does not lead Home"));
  const sideSections = await side.locator('.manager-list > section').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')));
  if (sideSections.join() !== 'Current,Projects,Rooms') errors.push(`sidebar: its sections: ${sideSections.join()}`);
  const current = side.getByRole('region', { name: 'Current', exact: true });
  if (await current.getByRole('button', { name: /^Filter the sessions/ }).count()) errors.push('sidebar: Current has a filter');
  await current.locator('.manager-section-fold').click();
  if ((await current.locator('.manager-section-fold').getAttribute('aria-expanded')) !== 'false' || (await current.locator('.manager-section-body').count())) errors.push('sidebar: Current does not fold');
  await current.locator('.manager-section-fold').click();
  // The History: not in the sidebar's list, a page under More, its filter on its head.
  if (await side.locator('.session-history').count()) errors.push('sidebar: the history is still in its list');
  await openHistory(manager).catch(() => errors.push('sidebar: no History under More'));
  await manager.locator('.manager-history-page').getByRole('button', { name: /^Filter the sessions/ }).first().click({ timeout: T.short }).catch(() => errors.push("History: no filter on its head"));
  for (const name of ['All', 'Projects', 'Rooms', 'Unassigned', 'Any agent', 'Newest first', 'Oldest first']) {
    await manager.getByRole('menuitemradio', { name, exact: true }).scrollIntoViewIfNeeded({ timeout: T.short }).catch(() => {}); // a short window: its menu scrolls
    const hidden = (await manager.getByRole('menuitemradio', { name, exact: true }).count()) ? await onScreen(manager.getByRole('menuitemradio', { name, exact: true })) : 'not there';
    if (hidden) errors.push(`sidebar: the filter's ${name}: ${hidden}`);
  }
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/side-filter.png` });
  await manager.keyboard.press('Escape');
  await side.locator('.manager-nav').getByRole('button', { name: 'MCP', exact: true }).click();
  // Search, under New session: its box over the page, with its tabs; Escape closes it.
  await side.locator('.manager-nav').getByRole('button', { name: 'Search', exact: true }).click();
  const palette = manager.getByRole('dialog', { name: 'Search' });
  await palette.getByRole('combobox', { name: 'Search' }).fill('project 2');
  if (!(await waitFor(async () => (await palette.getByRole('option').count()) > 1, T.short))) errors.push(`search: it finds ${await palette.innerText().catch(() => 'no box')}`);
  for (const name of ['All', 'Sessions', 'Projects', 'Rooms', 'Agents']) {
    if (await onScreen(palette.getByRole('button', { name, exact: true }))) errors.push(`search: no ${name} tab`);
  }
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/search-palette.png` });
  await manager.keyboard.press('Escape');
  await palette.waitFor({ state: 'detached', timeout: T.short }).catch(() => errors.push('search: Escape does not close it'));
  await side.getByRole('button', { name: 'New', exact: true }).click();
  for (const name of ['New session', 'New project', 'New room']) {
    const hidden = await onScreen(manager.getByRole('menuitem', { name, exact: true }));
    if (hidden) errors.push(`New menu: ${name} not shown: ${hidden}`);
  }
  // New session, from each of its three buttons: Home with the caret in its box, also with Home shown already, and no chat.
  await manager.keyboard.press('Escape');
  const inBox = () => manager.evaluate(() => !!document.activeElement?.matches('.home-start textarea'));
  const leads = async (what, press) => {
    await press();
    if (!(await waitFor(inBox, T.short))) errors.push(`New session (${what}): the caret is not in Home's box`);
  };
  const nav = side.locator('.manager-nav').getByRole('button', { name: 'New session', exact: true });
  await leads('New menu', () => newIn(manager, 'New session'));
  await leads('Home shown', () => nav.click());
  await side.locator('.manager-nav').getByRole('button', { name: 'MCP', exact: true }).click();
  await leads('sidebar', () => nav.click());
  await side.getByRole('button', { name: 'Hide the sidebar', exact: true }).click();
  const rail = manager.locator('.manager-rail');
  await rail.getByRole('button', { name: 'MCP', exact: true }).click();
  await leads('folded', () => rail.getByRole('button', { name: 'New session', exact: true }).click());
  await manager.keyboard.type('typed at once');
  if ((await manager.locator('.home-start textarea').inputValue().catch(() => '')) !== 'typed at once') errors.push("New session: what is typed next is not in Home's box");
  await manager.locator('.home-start textarea').fill('');
  await rail.getByRole('button', { name: 'Show the sidebar', exact: true }).click();
  if (await manager.locator('iframe.manager-frame').count()) errors.push('New session: it opened a chat');
  await side.getByRole('button', { name: 'New', exact: true }).click();
  // Clicked where it shows (the mouse at its centre, not scrolled to): New project opens its form.
  const item = await manager.getByRole('menuitem', { name: 'New project', exact: true }).boundingBox();
  if (item) await manager.mouse.click(item.x + item.width / 2, item.y + item.height / 2);
  const form = manager.getByRole('form', { name: 'New project' });
  await form.waitFor({ timeout: T.medium }).catch(() => errors.push('New menu: New project opens no form'));
  // Made: open in the sidebar, its own page beside it, with its box to start a session.
  await manager.setViewportSize({ width: 1280, height: 720 });
  await form.getByLabel('Name', { exact: true }).fill('Card games');
  await form.getByRole('button', { name: 'Create', exact: true }).click();
  const head = manager.locator('.project-page h1');
  await head.waitFor({ timeout: T.medium }).catch(() => errors.push('project: no page of its own'));
  if ((await head.innerText().catch(() => '')) !== 'Card games') errors.push(`project: its page: ${await head.innerText().catch(() => '')}`);
  if (!(await manager.getByRole('group', { name: 'Start a session in Card games' }).isVisible().catch(() => false))) errors.push('project: no box to start a session');
  // Started from it: a session of the project with no page (no tab taken), its first message sent.
  const startBox = manager.getByRole('group', { name: 'Start a session in Card games' });
  await startBox.locator('textarea').fill('hello');
  await startBox.getByRole('button', { name: 'Send', exact: true }).click();
  await manager.frameLocator('iframe.manager-frame:not([hidden])').getByText(HELLO).waitFor({ timeout: T.turn }).catch(() => errors.push('project: the session started from its page did not answer'));
  const started = ((await stored(manager, 'managerRows')) ?? []).find((r) => r.projectId);
  if (!started || started.tabId !== undefined) errors.push(`project: its session's row: ${JSON.stringify(started)}`);
  if ((await side.getByRole('button', { name: 'Card games', exact: true }).getAttribute('aria-expanded')) !== 'true') errors.push('project: not open in the sidebar');
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/project-panel.png` });
  await page.bringToFront();
};

// Two agents of a room act at once, a third checks what they answered, once both have, and has one correct it: the
// chips under the message say it as it goes, and show what each thought, the moderator too.
AGENT_PROFILES['room-review'] = [['scout', '🔭'], ['budget', '🧮'], ['auditor', '🔎'], ['guide', '📖']].map(([name, icon]) => ({ ...agentProfile(name, name, icon, 'room-review', []), canBeAsked: true }));
EXPECT['room-review'] = HELLO;
RUN['room-review'] = async ({ page, errors, ctx }) => {
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  await newIn(manager, 'New room');
  const form = manager.getByRole('form', { name: 'New room' });
  await form.getByLabel('Name', { exact: true }).fill('Team offsite');
  for (const name of ['scout', 'budget', 'auditor', 'guide']) await form.getByRole('checkbox', { name: new RegExp(name) }).check();
  await form.getByRole('button', { name: 'Create', exact: true }).click();
  const channel = manager.getByRole('region', { name: 'Channel' });
  const write = channel.getByRole('textbox', { name: 'Message Team offsite' });
  await write.fill('What does it cost? Have someone check it.', { timeout: T.medium });
  await write.press('Enter');
  const says = async (what, want, timeout = T.turn) => {
    if (!(await waitFor(async () => (await chipsOf(channel)).join('|') === want, timeout))) errors.push(`${what}: ${(await chipsOf(channel)).join('|')}`);
  };
  const shot = (name) => process.env.E2E_SHOTS && manager.screenshot({ path: `${process.env.E2E_SHOTS}/review-${name}.png` });
  await says('asked', ['scout', 'budget', 'auditor', 'guide'].map((n) => `${n} is being asked`).join('|'), T.medium);
  if (await channel.getByText('done with the message before').count()) errors.push('its first message waits for another');
  if (await manager.getByRole('region', { name: 'Working' }).isVisible().catch(() => false)) errors.push('Home shows under the room as its chat loads');
  await shot('1-asked');
  await says('two act', 'Moderator decided who answers|scout is at work|budget is at work|auditor starts after scout, budget|guide did not want to answer');
  await channel.getByRole('button', { name: 'Moderator decided who answers' }).click({ timeout: T.short }).catch(() => errors.push('no chip of the moderator'));
  const did = channel.getByRole('region', { name: 'What the moderator did' });
  await did.getByText('the figures must be checked').waitFor({ timeout: T.short }).catch(() => errors.push('the thoughts of the moderator do not show'));
  await shot('2-act');
  await says('one checks', 'Moderator decided who answers|scout answered|budget answered|auditor is at work|guide did not want to answer');
  await says('one corrects', 'Moderator decided who answers|scout answered|budget is at work|auditor answered|guide did not want to answer');
  await shot('3-corrects');
  await channel.getByText('Corrected: the train is 42.').waitFor({ timeout: T.turn }).catch(() => errors.push('not corrected'));
  await says('all done', 'Moderator decided who answers|scout answered|budget answered|auditor answered|guide did not want to answer');
  await channel.getByRole('button', { name: 'budget answered' }).click({ timeout: T.short }).catch(() => errors.push('no chip of budget'));
  const both = channel.getByRole('region', { name: 'What budget did' });
  if (!(await waitFor(async () => /A group ticket\.[^]*It is each way\./.test(await both.innerText().catch(() => '')), T.short))) errors.push(`what it did, both times: ${await both.innerText().catch(() => '')}`);
  const heads = (await channel.locator('.channel-post-head b').allInnerTexts()).join();
  if (heads !== 'You,budget,scout,auditor,budget') errors.push(`who said it: ${heads}`);
  await manager.emulateMedia({ colorScheme: 'dark' });
  if (process.env.E2E_SHOTS) await new Promise((r) => setTimeout(r, 500)); // the chips' colours change softly
  await shot('4-done-dark');
  await page.bringToFront();
};

// A script that the agent of a room's task runs in the background: its button in that agent's session, and
// under it in the page's list, its task answered and its turn over.
AGENT_PROFILES['room-script'] = [{ ...agentProfile('asker', 'asker', '🔎', 'room-script', ['jobs.run', 'background.read', 'background.stop']), description: 'Runs jobs.', canBeAsked: true }];
CUSTOM_TOOLS['room-script'] = CUSTOM_TOOLS['panel-script'];
EXPECT['room-script'] = HELLO;
RUN['room-script'] = async ({ page, errors, ctx }) => {
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  await newIn(manager, 'New room');
  const form = manager.getByRole('form', { name: 'New room' });
  await form.getByLabel('Name', { exact: true }).fill('Trip');
  await form.getByRole('checkbox', { name: /asker/ }).check();
  await form.getByRole('button', { name: 'Create', exact: true }).click();
  await showView(manager, "Moderator's chat", T.medium); // from its channel
  await manager.locator('.room-view-button[title$=" is shown"]').click({ timeout: T.short });
  await manager.getByRole('switch', { name: /Task sessions in the sidebar/ }).click({ timeout: T.short }).catch(() => errors.push('View: no Task sessions in the sidebar'));
  await manager.keyboard.press('Escape');
  const chat = manager.frameLocator('iframe.manager-frame:not([hidden])');
  const box = chat.getByPlaceholder(/Ask something/);
  await box.fill('Plan it.');
  await box.press('Enter');
  await chat.locator('.child-cards', { hasText: 'asker asks you' }).getByRole('button', { name: 'Allow', exact: true }).click({ timeout: T.turn }).catch(() => errors.push('no card of the script'));
  const list = manager.locator('.manager-list');
  await list.getByText('Script: jobs.run').waitFor({ timeout: T.turn }).catch(async () => errors.push(`the list: ${await list.innerText().catch(() => '')}`));
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-script-list.png` });
  await list.locator('.session-item.child:not(.watch) .session-main').first().click({ timeout: T.medium }).catch(() => errors.push('no session of the task'));
  await chat.getByText('ASKER STARTED').waitFor({ timeout: T.turn }).catch(() => errors.push('the asker did not start it'));
  await chat.getByRole('button', { name: /^Scripts: 1 running/ }).click({ timeout: T.medium }).catch(() => errors.push('no button of its scripts in its session'));
  await chat.locator('.watches-menu .watch-log').getByText('Started it').waitFor({ timeout: T.medium }).catch(() => errors.push('no log of it'));
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-script-session.png` });
  await page.bringToFront();
};

// A room's task whose agent asks the user (two navigations): each card shows in the moderator's chat and on
// the task on the board, the Board button and the room's mark say it needs the user with the board closed,
// and it is answered without opening the agent's session: the first from the moderator's chat, the second
// from the board; answered in one place, it leaves the others. The moderator's model is never told them.
AGENT_PROFILES['room-cards'] = [{ ...agentProfile('asker', 'asker', '🔎', 'room-cards', ['browser.navigate']), description: 'Looks around.', canBeAsked: true }];
EXPECT['room-cards'] = HELLO;
RUN['room-cards'] = async ({ page, errors, ctx }) => {
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  const side = manager.locator('.manager-side');
  await newIn(manager, 'New room');
  const form = manager.getByRole('form', { name: 'New room' });
  await form.getByLabel('Name', { exact: true }).fill('Trip');
  await form.getByRole('checkbox', { name: /asker/ }).check();
  await form.getByRole('button', { name: 'Create', exact: true }).click();
  await showView(manager, "Moderator's chat", T.medium); // from its channel
  const chat = manager.frameLocator('iframe.manager-frame:not([hidden])');
  const box = chat.getByPlaceholder(/Ask something/);
  await box.waitFor({ timeout: T.medium }).catch(() => errors.push('room: no chat'));
  await box.fill('Plan it.');
  await box.press('Enter');
  await chat.getByText(/^MOD (OK|TOLD.*)$/).waitFor({ timeout: T.turn }).catch(() => errors.push('moderator: no answer'));

  // The first card: in the moderator's chat, by who asks; the board closed says so, as the room's mark.
  const inChat = chat.locator('.child-cards', { hasText: 'asker asks you' });
  await inChat.waitFor({ timeout: T.turn }).catch(() => errors.push("moderator's chat: no card of the asker"));
  const roomStatus = manager.locator('.room-status');
  if (!(await waitFor(async () => (await roomStatus.innerText().catch(() => '')).includes('1 needs you'), T.medium))) errors.push(`the bar's status: ${await roomStatus.innerText().catch(() => '')}`);
  const mark = side.getByRole('button', { name: 'Room: Trip', exact: true });
  if ((await mark.locator('.manager-badge').innerText().catch(() => '')) !== '1') errors.push(`the room's mark: ${await mark.innerHTML().catch(() => '')}`);
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-cards-chat.png` });
  // A new conversation while its task waits for the user: not yet, stop it first.
  const startOver = manager.getByRole('alertdialog', { name: 'Start the room over' });
  await chat.getByRole('button', { name: 'New conversation', exact: true }).click({ timeout: T.medium }).catch(() => errors.push("moderator's chat: no New conversation"));
  await startOver.waitFor({ timeout: T.medium }).catch(() => errors.push('start over: not asked'));
  if (!(await startOver.innerText().catch(() => '')).includes('1 task of Trip still works or waits')) errors.push(`start over, a task waiting: ${await startOver.innerText().catch(() => '')}`);
  if (await startOver.getByRole('button', { name: 'New conversation', exact: true }).count()) errors.push('start over: offered while a task waits');
  await startOver.getByRole('button', { name: 'Close', exact: true }).click({ timeout: T.short }).catch(() => errors.push('start over: no Close'));
  const allowInChat = inChat.getByRole('button', { name: 'Allow', exact: true });
  const hiddenInChat = await onScreen(allowInChat);
  if (hiddenInChat) errors.push(`moderator's chat: Allow not shown: ${hiddenInChat}`);
  await allowInChat.click({ timeout: T.medium }).catch(() => errors.push("moderator's chat: could not allow"));

  // The second: on the task on the board, answered there; it leaves the channel too.
  await showView(manager, 'Both');
  const inChannel = manager.locator('.room-channel .child-cards');
  const onBoard = manager.locator('.room-task-wrap .child-cards');
  await onBoard.waitFor({ timeout: T.turn }).catch(() => errors.push('board: no card on the task'));
  if (!(await waitFor(async () => (await onBoard.innerText().catch(() => '')).includes('shop.html'), T.medium))) errors.push(`board: the card: ${await onBoard.innerText().catch(() => '')}`);
  if (!(await waitFor(async () => (await inChannel.innerText().catch(() => '')).includes('shop.html'), T.medium))) errors.push("channel: not the second card");
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-cards-board.png` });
  const allowOnBoard = onBoard.getByRole('button', { name: 'Allow', exact: true });
  const hiddenOnBoard = await onScreen(allowOnBoard);
  if (hiddenOnBoard) errors.push(`board: Allow not shown: ${hiddenOnBoard}`);
  await allowOnBoard.click({ timeout: T.medium }).catch(() => errors.push('board: could not allow'));
  await onBoard.waitFor({ state: 'detached', timeout: T.medium }).catch(() => errors.push('board: the card stays once answered'));
  await inChannel.waitFor({ state: 'detached', timeout: T.medium }).catch(() => errors.push("channel: the card stays once answered on the board"));

  // Its task ends with its answer, its session never opened; the moderator is not told.
  const board = async () => (await stored(manager, 'room-board:' + ((await stored(manager, 'rooms')) ?? [])[0]?.id)) ?? { tasks: [] };
  if (!(await waitFor(async () => (await board()).tasks[0]?.answer === 'ASKER DONE', T.turn))) errors.push(`the task: ${JSON.stringify((await board()).tasks)}`);
  await showView(manager, "Moderator's chat");
  await chat.getByText(/^MOD OK$/).waitFor({ timeout: T.medium }).catch(() => errors.push('moderator: its chat'));
  const told = await chat.getByText(/^MOD TOLD/).count();
  if (told) errors.push(`moderator: ${await chat.getByText(/^MOD TOLD/).first().innerText()}`);
  if ((await mark.locator('.manager-badge').count()) > 0) errors.push("the room's mark still says it needs you");

  // Every task settled: a new conversation clears the board and starts the moderator anew; the room no longer
  // goes on with the old one, and the tasks' rows leave the page. Its tasks are numbered from #1 again.
  const roomId = ((await stored(manager, 'rooms')) ?? [])[0]?.id;
  await waitFor(async () => !!((await stored(manager, 'rooms')) ?? [])[0]?.conversationId, T.long);
  await showView(manager, "Moderator's chat"); // the board hidden: the chat wide enough for its New conversation (else behind its ⋯)
  await chat.getByRole('button', { name: 'New conversation', exact: true }).click({ timeout: T.medium }).catch(() => errors.push("moderator's chat: no New conversation"));
  if (process.env.E2E_SHOTS) await startOver.waitFor({ timeout: T.medium }).then(() => manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-start-over-ask.png` }), () => undefined);
  await startOver.getByRole('button', { name: 'New conversation', exact: true }).click({ timeout: T.medium }).catch(() => errors.push('start over: not offered once every task settled'));
  await startOver.waitFor({ state: 'detached', timeout: T.short }).catch(() => errors.push('start over: stays'));
  if (!(await waitFor(async () => (await stored(manager, 'room-board:' + roomId)) === undefined && !((await stored(manager, 'rooms')) ?? [])[0]?.conversationId, T.medium))) errors.push(`start over: the board or the conversation kept: ${JSON.stringify(await stored(manager, 'rooms'))}`);
  const fresh = manager.frameLocator('iframe.manager-frame:not([hidden])');
  const freshBox = fresh.getByPlaceholder(/Ask something/);
  await freshBox.waitFor({ timeout: T.medium }).catch(() => errors.push('start over: no chat'));
  if (await fresh.getByText(/^MOD (OK|FINAL)$/).count()) errors.push('start over: the old conversation shows');
  if (((await stored(manager, 'managerRows')) ?? []).some((r) => r.task !== undefined)) errors.push('start over: the tasks\' rows stay');
  await freshBox.fill('Plan it.');
  await freshBox.press('Enter');
  await fresh.locator('.child-cards', { hasText: 'asker asks you' }).waitFor({ timeout: T.turn }).catch(() => errors.push('start over: no task in the new conversation'));
  const again = await board();
  if (again.tasks.length !== 1 || again.tasks[0]?.n !== 1 || again.rounds.length !== 1) errors.push(`start over: the new board: ${JSON.stringify(again)}`);
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-start-over.png` });

  // Under the room, its moderator's conversations alone, latest first: the earlier one deleted as any session.
  const list = manager.locator('.manager-list');
  const ofModerator = list.locator('.manager-kids').getByRole('listitem').filter({ hasText: 'Plan it.' });
  if (!(await waitFor(async () => (await ofModerator.count()) === 2, T.medium))) errors.push(`room list: the moderator's conversations: ${await ofModerator.count()}`);
  if (await list.locator('.manager-kids .session-group-head').count()) errors.push('room list: grouped by state');
  const earlier = ofModerator.nth(1);
  const earlierMenu = await rowMenu(earlier, T.short).catch(() => errors.push('room list: the earlier conversation is not listed, or has no ⋯'));
  if (earlierMenu) await earlierMenu.getByRole('menuitem', { name: 'Delete Plan it.', exact: true }).click({ timeout: T.short }).catch(() => errors.push('room list: the earlier one has no Delete'));
  await list.getByRole('menuitem', { name: 'Confirm: delete Plan it.', exact: true }).click({ timeout: T.short }).catch(() => errors.push('room list: not asked first'));
  if (!(await waitFor(async () => (await ofModerator.count()) === 1, T.medium))) errors.push(`room list: the earlier one not deleted: ${await ofModerator.count()}`);

  // The task's session now, its agent waiting for the user: deleted, asked first saying what it does; its task
  // stays on the board, stopped, with no session, and is not started again.
  const convIds = async () => ((await stored(manager, 'convIndex')) ?? []).map((c) => c.id);
  const taskConversation = await waitFor(async () => (await board()).tasks[0]?.row, T.medium) && ((await stored(manager, 'managerRows')) ?? []).find((r) => r.task === 1);
  // Its tasks' sessions are not listed until the room's View says so.
  if (await list.getByText('Look around').count()) errors.push("room list: the task's session listed by default");
  await manager.locator('.room-view-button[title$=" is shown"]').click();
  await manager.getByRole('switch', { name: /Task sessions in the sidebar/ }).click({ timeout: T.short }).catch(() => errors.push('View: no Task sessions in the sidebar'));
  await manager.keyboard.press('Escape');
  const taskItem = list.getByRole('listitem').filter({ hasText: 'Look around' }).first();
  const taskMenu = await rowMenu(taskItem, T.short).catch(() => errors.push("delete: the task's session is not listed, or has no ⋯"));
  if (taskMenu) await taskMenu.getByRole('menuitem', { name: 'Delete Look around', exact: true }).click({ timeout: T.short }).catch(() => errors.push("delete: the task's session has no Delete"));
  const askTask = list.getByRole('group', { name: /What it answered stays in the room; asked again, it starts anew\./ });
  await askTask.waitFor({ timeout: T.short }).catch(() => errors.push("delete: the task's question"));
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/room-delete-task.png` });
  await askTask.getByRole('menuitem', { name: 'Confirm: delete Look around', exact: true }).click({ timeout: T.short }).catch(() => errors.push("delete: the task's not confirmed"));
  const taskGone = async () => {
    const t = (await board()).tasks[0];
    return t?.state === 'stopped' && !t.row && !t.conversationId && !((await stored(manager, 'managerRows')) ?? []).some((r) => r.task !== undefined);
  };
  if (!(await waitFor(taskGone, T.long))) errors.push(`delete: the task: ${JSON.stringify((await board()).tasks[0])}`);
  const deletedTask = taskConversation?.status?.conversationId ?? taskConversation?.conversationId;
  if (deletedTask && !(await waitFor(async () => !(await convIds()).includes(deletedTask), T.medium))) errors.push("delete: the task's conversation stays");
  await new Promise((done) => setTimeout(done, 1000));
  if (((await stored(manager, 'managerRows')) ?? []).some((r) => r.task !== undefined)) errors.push('delete: the task was started again');

  // The room's conversation now: deleted, the room starts over (asked first, saying so): its board emptied, its
  // conversation no longer the room's, and deleted; its moderator's chat anew.
  const modConversation = ((await stored(manager, 'rooms')) ?? [])[0]?.conversationId;
  const modItem = list.getByRole('listitem').filter({ hasText: 'Plan it.' }).first();
  const modMenu = await rowMenu(modItem, T.short).catch(() => errors.push("delete: the room's conversation is not listed, or has no ⋯"));
  if (modMenu) await modMenu.getByRole('menuitem', { name: 'Delete Plan it.', exact: true }).click({ timeout: T.short }).catch(() => errors.push("delete: the room's conversation has no Delete"));
  const askRoom = list.getByRole('group', { name: /^Delete this conversation\? The room starts over/ });
  await askRoom.getByRole('menuitem', { name: 'Confirm: delete Plan it.', exact: true }).click({ timeout: T.short }).catch(() => errors.push("delete: the room's conversation not asked or confirmed"));
  const restarted = async () => (await stored(manager, 'room-board:' + roomId)) === undefined && !((await stored(manager, 'rooms')) ?? [])[0]?.conversationId && !(await convIds()).includes(modConversation);
  if (!(await waitFor(restarted, T.long))) errors.push(`delete: the room did not start over: ${JSON.stringify({ rooms: await stored(manager, 'rooms'), board: await board(), kept: (await convIds()).includes(modConversation) })}`);
  const anew = manager.frameLocator('iframe.manager-frame:not([hidden])');
  const anewBox = anew.getByPlaceholder(/Ask something/);
  await anewBox.waitFor({ timeout: T.medium }).catch(() => errors.push('delete: no chat for the room anew'));
  if (await anew.getByText(/^MOD (OK|FINAL)$/).count()) errors.push('delete: the deleted conversation shows');
  // Its task again, to delete the room while it waits.
  await anewBox.fill('Plan it.');
  await anewBox.press('Enter');
  await anew.locator('.child-cards', { hasText: 'asker asks you' }).waitFor({ timeout: T.turn }).catch(() => errors.push('delete: no task after the room started over'));

  // The room deleted while its task's agent waits for the user: asked first, saying it is stopped; its rows
  // leave the page and its board goes, not written back by what was under way.
  await manager.getByRole('button', { name: 'Edit the room', exact: true }).click({ timeout: T.short }).catch(() => errors.push('delete room: no Edit'));
  await manager.getByRole('button', { name: 'Delete room', exact: true }).click({ timeout: T.short }).catch(() => errors.push('delete room: no Delete room'));
  const asked = manager.getByRole('group', { name: /^Delete this room\?/ });
  if (!/Its agent at work is stopped\./.test((await asked.getAttribute('aria-label').catch(() => '')) ?? '')) errors.push(`delete room: the question: ${await asked.getAttribute('aria-label').catch(() => 'none')}`);
  await asked.getByRole('button', { name: 'Delete', exact: true }).click({ timeout: T.short }).catch(() => errors.push('delete room: not confirmed'));
  if (!(await waitFor(async () => !((await stored(manager, 'rooms')) ?? []).length, T.long))) errors.push('delete room: the room stays');
  if (!(await waitFor(async () => !((await stored(manager, 'managerRows')) ?? []).some((r) => r.roomId === roomId), T.medium))) errors.push('delete room: its rows stay');
  await new Promise((done) => setTimeout(done, 1000));
  if ((await stored(manager, 'room-board:' + roomId)) !== undefined) errors.push('delete room: its board came back');
  if (await manager.locator('iframe.manager-frame').count()) errors.push('delete room: a chat of it stays in the page');
  await page.bringToFront();
};

// The Agents Panel's calendar of sessions, the History page's other view: six sessions started today show four
// in today's day of the month and "+2 more", which unfolds the day over the grid (so does Enter on the
// day); the week lists all six in today's column, the day each one, and the day before its one; the view
// chosen is kept; a session opens from the calendar as from the list. A session deleted from the list (asked
// first) goes from the history and the calendar; one open here is closed with it.
const TODAY = new Date().setHours(0, 0, 0, 0);
const calendarConversation = (i, createdAt) => ({
  id: `cccccccc-0000-4000-8000-00000000000${i}`, title: `Calendar session ${i}`, createdAt, updatedAt: createdAt + 60_000, site: 'shop.test', turns: 1,
  history: [{ role: 'user', parts: [{ type: 'text', text: `question ${i}` }] }, { role: 'assistant', parts: [{ type: 'text', text: `CALENDAR ANSWER ${i}` }] }],
});
CONVERSATIONS['session-calendar'] = [
  ...[1, 2, 3, 4, 5, 6].map((i) => calendarConversation(i, TODAY + i * 60_000)),
  calendarConversation(7, TODAY - 12 * 3_600_000), // yesterday, at noon
];
MODEL_OF['session-calendar'] = 'basic'; // the side panel's own turn, after
EXPECT['session-calendar'] = HELLO;

RUN['session-calendar'] = async ({ page, errors, ctx }) => {
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  manager.on('pageerror', (e) => errors.push(`calendar pageerror: ${e.message}`));
  await manager.waitForLoadState();
  const calendar = manager.locator('.overview').getByRole('region', { name: 'Calendar', exact: true });
  const working = manager.getByRole('region', { name: 'Working' });
  if (!(await waitFor(async () => (await working.innerText().catch(() => '')).includes('Nothing at work'), T.medium))) errors.push(`working: ${await working.innerText().catch(() => 'no Working panel')}`);
  // Home has no calendar: it is the History's (More → History), shown as a list or as a calendar.
  if (await calendar.count()) errors.push('Home: still has a calendar');
  const showAs = async (name) => {
    await openHistory(manager).catch(() => errors.push('no History page'));
    await manager.locator('.manager-history-page').getByRole('group', { name: 'Show as' }).getByRole('button', { name, exact: true }).click({ timeout: T.short }).catch(() => errors.push(`History: no ${name} view`));
  };
  await showAs('Calendar');
  await calendar.waitFor({ timeout: T.short }).catch(() => errors.push('History: no calendar'));
  // The month, the week and the day, chosen right there.
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/history-calendar.png`, fullPage: true });
  const view = (name) => calendar.getByRole('group', { name: 'View' }).getByRole('button', { name, exact: true });

  // The month (the view at first): today's day, four sessions and "+2 more".
  const today = calendar.locator('[role="gridcell"][aria-current="date"]');
  await today.waitFor({ timeout: T.medium }).catch(() => errors.push('month: no day marked as today'));
  if ((await view('Month').getAttribute('aria-pressed')) !== 'true') errors.push('month: not the first view');
  if (!(await waitFor(async () => (await today.locator('.calendar-chip').count()) === 4, T.medium))) errors.push(`month: today shows ${await today.locator('.calendar-chip').count()} sessions, not 4`);
  const more = today.getByRole('button', { name: '+2 more', exact: true });
  if (!(await more.count())) errors.push(`month: no "+2 more": ${await today.innerText()}`);
  const over = calendar.getByRole('dialog');
  await more.click().catch(() => undefined);
  if (!(await waitFor(async () => (await over.locator('.calendar-chip').count()) === 6, T.short))) errors.push(`unfolded: ${await over.locator('.calendar-chip').count()} sessions, not 6`);
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/session-calendar-month.png` });
  await manager.keyboard.press('Escape');
  if (!(await waitFor(async () => (await over.count()) === 0, T.short))) errors.push('unfolded: Escape did not fold it');
  // By the keyboard: the day has the focus back, and Enter unfolds it again.
  if (!(await today.evaluate((el) => el === document.activeElement))) errors.push('unfolded: the focus did not go back to its day');
  await today.focus();
  await manager.keyboard.press('Enter');
  if (!(await waitFor(async () => (await over.count()) === 1, T.short))) errors.push('keyboard: Enter did not unfold the day');
  await manager.keyboard.press('Escape');

  // The week: today's column lists all six.
  await view('Week').click();
  const todayColumn = calendar.getByRole('region', { name: /, today:/ });
  if (!(await waitFor(async () => (await todayColumn.locator('.calendar-chip').count()) === 6, T.short))) errors.push(`week: today lists ${await todayColumn.locator('.calendar-chip').count()}`);
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/session-calendar-week.png` });

  // The day: each of today's sessions; the day before, its one; Today comes back.
  await view('Day').click();
  const rows = calendar.locator('.calendar-day-row');
  if (!(await waitFor(async () => (await rows.count()) === 6, T.short))) errors.push(`day: ${await rows.count()} sessions, not 6`);
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/session-calendar-day.png` });
  if (!(await calendar.getByRole('button', { name: 'Today', exact: true }).isDisabled())) errors.push('day: Today not disabled on today');
  await calendar.getByRole('button', { name: 'Previous day', exact: true }).click();
  if (!(await waitFor(async () => (await rows.allInnerTexts()).join('|').includes('Calendar session 7') && (await rows.count()) === 1, T.short))) errors.push(`day before: ${(await rows.allInnerTexts()).join('|')}`);
  await calendar.getByRole('button', { name: 'Today', exact: true }).click();

  // The view chosen is kept.
  await manager.reload();
  if (!(await waitFor(async () => (await view('Day').getAttribute('aria-pressed').catch(() => null)) === 'true', T.medium))) errors.push('reloaded: the day view was not kept');

  // A session opens from the calendar, in a chat, as from the list.
  await calendar.locator('.calendar-day-row').filter({ hasText: 'Calendar session 3' }).click();
  await manager.frameLocator('iframe.manager-frame:not([hidden])').getByText('CALENDAR ANSWER 3').waitFor({ timeout: T.medium }).catch(() => errors.push('open: the session did not open from the calendar'));

  // Deleted from the list: asked first, then gone from the history and the calendar.
  const list = manager.locator('.manager-list, .manager-history-page');
  const listed = (title) => list.locator('.session-item').filter({ hasText: title }); // a row of a list, not a day's of the calendar
  // One not open here is in the History's list; then its calendar again.
  const erase = async (title) => {
    // One open here is a row of the sidebar's Current: its Delete is in its ⋯ menu.
    const side = manager.locator('.manager-list .session-item').filter({ hasText: title });
    const inSide = (await side.count()) > 0;
    if (!inSide && !(await listed(title).count())) await showAs('List');
    const shot = inSide ? 'session-calendar-delete-side' : 'session-calendar-delete';
    const role = inSide ? 'menuitem' : 'button';
    let bin = listed(title).getByRole('button', { name: `Delete ${title}`, exact: true });
    if (inSide) {
      const menu = await rowMenu(side.first(), T.short).catch(() => errors.push(`delete: ${title} has no ⋯`));
      if (menu) bin = menu.getByRole('menuitem', { name: `Delete ${title}`, exact: true });
    } else await listed(title).hover({ timeout: T.short }).catch(() => errors.push(`delete: ${title} not in the list`));
    await bin.hover({ timeout: T.short }).catch(() => undefined);
    if (process.env.E2E_SHOTS) await (inSide ? manager.locator('.manager-side') : listed(title)).screenshot({ path: `${process.env.E2E_SHOTS}/${shot}-hover.png` });
    await bin.click({ timeout: T.short }).catch(() => errors.push(`delete: no Delete on ${title}`));
    if (process.env.E2E_SHOTS) await (inSide ? manager.locator('.manager-side') : listed(title)).screenshot({ path: `${process.env.E2E_SHOTS}/${shot}-ask.png` });
    await list.getByRole(role, { name: `Confirm: delete ${title}`, exact: true }).click({ timeout: T.short }).catch(() => errors.push(`delete: ${title} not asked first`));
    if (!(await waitFor(async () => (await listed(title).count()) === 0, T.medium))) errors.push(`delete: ${title} still in the list`);
    await showAs('Calendar');
    await calendar.waitFor({ timeout: T.short }).catch(() => errors.push('delete: no calendar after'));
  };
  // The History again, from the session shown: its calendar, in the view last chosen.
  await showAs('Calendar');
  await calendar.waitFor({ timeout: T.short }).catch(() => errors.push('History: no calendar after a session'));
  await erase('Calendar session 6');
  if (!(await waitFor(async () => !((await stored(manager, 'convIndex')) ?? []).some((c) => c.title === 'Calendar session 6'), T.medium))) errors.push('delete: still in the history');
  if (!(await waitFor(async () => (await rows.count()) === 5, T.short))) errors.push(`delete: the day still lists ${await rows.count()}`);
  if ((await rows.allInnerTexts()).join('|').includes('Calendar session 6')) errors.push('delete: still in the calendar');
  // Its sidebar row, for the eye, in light and dark: at rest (two lines), pointed at (its ⋯ over its end), its
  // menu open, and Delete armed.
  if (process.env.E2E_SHOTS) {
    const sideRow = manager.locator('.manager-list .session-item').filter({ hasText: 'question 3' }).first();
    const sidebar = manager.locator('.manager-side');
    for (const scheme of ['light', 'dark']) {
      await manager.emulateMedia({ colorScheme: scheme });
      await manager.mouse.move(900, 600);
      await manager.evaluate(() => document.activeElement?.blur()); // the ⋯ shows while focused, too
      await sidebar.screenshot({ path: `${process.env.E2E_SHOTS}/side-row-${scheme}-rest.png` });
      await sideRow.hover();
      await sidebar.screenshot({ path: `${process.env.E2E_SHOTS}/side-row-${scheme}-hover.png` });
      const menu = await rowMenu(sideRow, T.short).catch(() => errors.push('side row: no ⋯ menu'));
      if (!menu) continue;
      await sidebar.screenshot({ path: `${process.env.E2E_SHOTS}/side-row-${scheme}-menu.png` });
      await menu.getByRole('menuitem', { name: 'Delete question 3', exact: true }).click({ timeout: T.short });
      await sidebar.screenshot({ path: `${process.env.E2E_SHOTS}/side-row-${scheme}-armed.png` });
      await manager.keyboard.press('Escape'); // disarms it
      await manager.keyboard.press('Escape'); // closes the menu
      if (await menu.count()) errors.push('side row: Escape did not close its menu');
    }
    await manager.emulateMedia({ colorScheme: 'light' });
  }
  // The one open here (its row titled by its chat: its first message): its chat closed, its conversation deleted.
  await erase('question 3');
  if (!(await waitFor(async () => !((await stored(manager, 'convIndex')) ?? []).some((c) => c.id.endsWith('03')), T.medium))) errors.push('delete open: still in the history');
  if (!(await waitFor(async () => (await manager.locator('iframe.manager-frame').count()) === 0, T.medium))) errors.push('delete open: its chat is still there');
  if (!(await waitFor(async () => (await rows.count()) === 4, T.short))) errors.push(`delete open: the day lists ${await rows.count()}`);
  // The next scenarios start as a first visit: on Home's month, More and the history folded.
  await manager.evaluate(() => ['manager:calendar', 'manager:history', 'manager:history-view', 'manager:page', 'manager:sections'].forEach((k) => localStorage.removeItem(k)));
  await manager.close();
  await page.bringToFront();
};

// None in a chat's tab picker: the chat works on no page, its page button off and disabled, its row's tab let
// go; a message then goes with no page (the mock answers as to any).
RUN['page-none'] = async ({ page, errors, ctx }) => {
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  const chat = () => manager.frameLocator('iframe.manager-frame:not([hidden])');
  await emptyChat(manager, 'Browser');
  const box = chat().getByPlaceholder(/Ask something/);
  await box.waitFor({ timeout: T.medium });
  const picker = chat().locator('.tab-picker > .popover > button');
  // It starts with no page; given one in the picker, then None again.
  if (!(await waitFor(async () => (await picker.innerText().catch(() => '')) === 'no page', T.medium))) errors.push(`none: a new session starts on ${await picker.innerText().catch(() => '')}`);
  await picker.click({ timeout: T.medium });
  await chat().locator('.tab-picker-tab:not([disabled])').first().click({ timeout: T.medium }).catch(() => errors.push('none: no tab to pick'));
  if (!(await waitFor(async () => !['', 'no page'].includes(await picker.innerText().catch(() => '')), T.medium))) errors.push('none: the session got no page from the picker');
  await picker.click({ timeout: T.medium });
  await chat().getByRole('menuitemradio', { name: 'None', exact: true }).click({ timeout: T.medium }).catch(() => errors.push('none: no None in the tab picker'));
  if (!(await waitFor(async () => (await picker.innerText().catch(() => '')) === 'no page', T.short))) errors.push(`none: the picker says ${await picker.innerText().catch(() => '')}`);
  const [pressed, disabled] = await pageButton(chat);
  if (pressed !== 'false' || disabled !== true) errors.push(`none: the page button ${pressed} ${disabled}`);
  await box.fill('hello');
  await box.press('Enter');
  await chat().getByText(HELLO).waitFor({ timeout: T.turn }).catch(() => errors.push('none: no answer with no page'));
  // Kept once said: with no tab.
  if (!(await waitFor(async () => { const r = ((await stored(manager, 'managerRows')) ?? [])[0]; return !!r && r.tabId === undefined; }, T.medium))) errors.push(`none: the row keeps its tab: ${JSON.stringify(await stored(manager, 'managerRows'))}`);
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/page-none.png` });
};

// Scheduled tasks (the sidebar's Scheduled): one made in its form (it asks an agent, with no check), run now: its
// agent answers in the task's session with no chat, its run says Done with the answer, and Open goes to that
// session. A run that waits for the user puts it under Needs you, on Scheduled's badge and on Home's; off, it
// goes under Off.
RUN['scheduled'] = async ({ page, errors, ctx }) => {
  const opened = ctx.waitForEvent('page');
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  const side = manager.locator('.manager-side');
  const chat = () => manager.frameLocator('iframe.manager-frame:not([hidden])');
  await side.getByRole('button', { name: /^Scheduled/ }).click();
  await manager.getByRole('heading', { name: 'Scheduled' }).waitFor({ timeout: T.medium }).catch(() => errors.push('scheduled: no page'));
  if (!(await manager.getByText('No tasks yet.').count())) errors.push('scheduled: not empty at first');

  await manager.getByRole('button', { name: 'New task', exact: true }).click();
  // Nothing to save without a name and a message.
  await manager.getByRole('radio', { name: 'Ask an agent' }).check();
  await manager.getByRole('button', { name: 'Create', exact: true }).click();
  await manager.getByRole('alert').filter({ hasText: 'Give it a name.' }).waitFor({ timeout: T.short }).catch(() => errors.push('scheduled: no problem said'));
  await manager.getByLabel('Name', { exact: true }).fill('Morning briefing');
  // Cron at first: a line too often is said, an example and a field fix it, with its words and next runs.
  if (!(await manager.getByRole('radio', { name: 'Cron' }).isChecked())) errors.push('scheduled: Cron not picked at first');
  await manager.getByLabel('Cron line', { exact: true }).fill('* 9 * * *');
  await manager.getByRole('alert').filter({ hasText: 'more often than once every 5 minutes' }).waitFor({ timeout: T.short }).catch(() => errors.push('scheduled: a line too often is not said'));
  await manager.getByRole('button', { name: 'Weekdays at 9', exact: true }).click();
  await manager.getByLabel('Cron hour', { exact: true }).fill('8');
  if ((await manager.getByLabel('Cron line', { exact: true }).inputValue()) !== '0 8 * * 1-5') errors.push('scheduled: a field does not change the line');
  if (!(await manager.getByText('At 08:00, Monday to Friday.').count())) errors.push('scheduled: the line is not said in words');
  if ((await manager.getByRole('list', { name: 'Next runs' }).getByRole('listitem').count()) !== 4) errors.push('scheduled: no next runs');
  // When the browser starts, on the days picked.
  await manager.getByRole('radio', { name: 'When the browser starts' }).check();
  for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) await manager.getByRole('group', { name: 'Days' }).getByRole('button', { name: day, exact: true }).click();
  await manager.getByLabel('Message', { exact: true }).fill('hello from the task');
  await manager.getByLabel('It may', { exact: true }).selectOption('read-only');
  // What it may use: Browser's own at first, a chip per section; one taken away, then found again with Add….
  const uses = manager.getByRole('list', { name: 'Tools it uses' });
  await uses.getByRole('listitem').first().waitFor({ timeout: T.medium }).catch(() => errors.push('scheduled: no tools listed for Browser'));
  if (!(await uses.getByRole('button', { name: /^Browser · / }).count())) errors.push('scheduled: no Browser chip');
  const web = uses.getByRole('button', { name: /^Take Web/ });
  if (!(await web.count())) errors.push('scheduled: no Web chip');
  await web.click().catch(() => undefined);
  if (!(await manager.getByText('chosen for this task').count())) errors.push('scheduled: taking a section away is not said');
  await manager.getByRole('button', { name: 'Add…', exact: true }).click();
  await manager.getByPlaceholder('Search tools and sections').fill('web');
  await manager.getByRole('dialog', { name: 'Add a tool or a section' }).getByRole('button', { name: /whole section/ }).click({ timeout: T.short }).catch(() => errors.push('scheduled: Add… does not offer the section'));
  if (!(await waitFor(async () => (await manager.getByText('chosen for this task').count()) === 0, T.short))) errors.push('scheduled: back to its own is not seen as its own');
  await uses.getByRole('button', { name: /^Browser · / }).click();
  await manager.getByRole('group', { name: 'Tools of Browser' }).getByRole('checkbox').first().uncheck({ timeout: T.short }).catch(() => errors.push('scheduled: no list of Browser\'s tools'));
  await manager.getByRole('tab', { name: /^MCP servers/ }).click();
  await manager.getByRole('tab', { name: /^MCP servers/, selected: true }).waitFor({ timeout: T.short }).catch(() => errors.push('scheduled: no MCP servers tab'));
  await manager.getByRole('tab', { name: /^Tools/ }).click();
  await manager.getByRole('button', { name: 'Create', exact: true }).click();
  await manager.getByRole('heading', { name: /Morning briefing/ }).waitFor({ timeout: T.medium }).catch(() => errors.push('scheduled: its page did not open'));
  if (!(await manager.getByText('Mon, Tue, Wed, Thu, Fri, Sat, when the browser starts').count())) errors.push('scheduled: does not say when it runs');
  const task = ((await stored(manager, 'scheduledTasks')) ?? { user: [] }).user?.[0];
  if (!task) errors.push('scheduled: not stored');

  // Run now: its agent answers with no chat open.
  await manager.getByRole('button', { name: 'Run now', exact: true }).click();
  if (!(await manager.getByText('No runs yet').count())) errors.push('scheduled: no empty runs');
  const runs = manager.getByRole('table', { name: 'Runs' });
  const done = runs.getByRole('row').filter({ hasText: 'Done' });
  await done.waitFor({ timeout: T.turn }).catch(async () => errors.push(`scheduled: the run did not end: ${await runs.innerText().catch(() => 'no runs')}`));
  if (!(await done.filter({ hasText: HELLO.slice(0, 20) }).count())) errors.push('scheduled: the run does not show the answer');
  const state = (await stored(manager, 'scheduledState'))?.[task?.id];
  if (!state?.conversationId || state.runStarts?.length !== 1) errors.push(`scheduled: its session not kept: ${JSON.stringify(state)}`);
  if (!(await waitFor(async () => ((await stored(manager, 'convIndex')) ?? []).some((c) => c.id === state?.conversationId && c.title === 'Morning briefing'), T.medium))) errors.push('scheduled: its session is not in the history, named after it');
  // Unread, as no chat showed it; read once opened (below).
  const news = async () => (await stored(manager, 'convRead'))?.[state?.conversationId];
  if (!(await waitFor(async () => (await news())?.last?.text === HELLO && !(await news()).readAt, T.medium))) errors.push(`scheduled: its session is not unread: ${JSON.stringify(await news())}`);
  // Its tick on the lane opens its row with its steps.
  await manager.getByRole('region', { name: 'Runs on a lane' }).getByRole('button', { name: /: Done$/ }).first().click();
  await runs.getByRole('term').filter({ hasText: 'Agent' }).waitFor({ timeout: T.short }).catch(() => errors.push('scheduled: a tick does not open its run'));
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/scheduled-task.png` });
  await manager.getByRole('button', { name: 'Failed', exact: true }).click();
  if (await runs.count()) errors.push('scheduled: the Failed filter shows runs');
  await manager.getByRole('button', { name: 'All', exact: true }).click();
  // Open: its session, in a chat of the Panel.
  await done.getByRole('button', { name: 'Open', exact: true }).click();
  await chat().getByText(HELLO).first().waitFor({ timeout: T.medium }).catch(() => errors.push('scheduled: Open did not show its session'));
  await chat().getByText('hello from the task').first().waitFor({ timeout: T.short }).catch(() => errors.push('scheduled: the session lacks the task\'s message'));

  if (!(await waitFor(async () => !!(await news())?.readAt, T.medium))) errors.push('scheduled: opened, its session is still unread');

  // Its session from the list: Session on its row.
  await side.getByRole('button', { name: /^Scheduled/ }).click();
  await manager.getByRole('listitem', { name: 'Morning briefing' }).getByRole('button', { name: 'Session', exact: true }).click({ timeout: T.medium }).catch(() => errors.push('scheduled: no Session on its row'));
  await chat().getByText('hello from the task').first().waitFor({ timeout: T.medium }).catch(() => errors.push('scheduled: Session on its row did not open it'));
  // A run that waits for the user: under Needs you, on the badges.
  await manager.evaluate(async ({ id, conversationId }) => {
    const all = (await chrome.storage.local.get('scheduledRuns')).scheduledRuns ?? {};
    all[id] = [{ id: 'w', at: Date.now(), trigger: 'timer', outcome: 'waiting', conversationId }, ...(all[id] ?? [])];
    await chrome.storage.local.set({ scheduledRuns: all });
  }, { id: task?.id, conversationId: state?.conversationId });
  await side.getByRole('button', { name: /^Scheduled/ }).click();
  const needs = manager.getByRole('region', { name: 'Needs you' });
  await needs.getByRole('listitem', { name: 'Morning briefing' }).waitFor({ timeout: T.medium }).catch(() => errors.push('scheduled: not under Needs you'));
  if (!(await needs.getByRole('button', { name: 'Answer', exact: true }).count())) errors.push('scheduled: no Answer');
  if ((await side.getByRole('button', { name: /^Scheduled/ }).innerText()).replace(/\s+/g, '') !== 'Scheduled1') errors.push(`scheduled: its badge says ${await side.getByRole('button', { name: /^Scheduled/ }).innerText()}`);
  if (!(await manager.getByRole('button', { name: 'Home', exact: true }).getAttribute('title'))?.includes('1 needs you')) errors.push('scheduled: Home does not count it');
  // Off: under Off once its latest run no longer waits.
  await manager.evaluate(async (id) => {
    const all = (await chrome.storage.local.get('scheduledRuns')).scheduledRuns ?? {};
    all[id] = all[id].slice(1);
    await chrome.storage.local.set({ scheduledRuns: all });
  }, task?.id);
  await manager.getByRole('region', { name: 'On' }).getByRole('switch', { name: 'Morning briefing: on' }).click({ timeout: T.medium }).catch(() => errors.push('scheduled: no switch under On'));
  await manager.getByRole('region', { name: 'Off' }).getByRole('listitem', { name: 'Morning briefing' }).waitFor({ timeout: T.medium }).catch(() => errors.push('scheduled: not under Off'));
  // Once: a time past is refused; at its time it runs, turns itself off and stays with its run.
  const pad = (n) => String(n).padStart(2, '0');
  const local = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  await manager.getByRole('button', { name: 'New task', exact: true }).click();
  await manager.getByLabel('Name', { exact: true }).fill('Once ping');
  await manager.getByRole('radio', { name: 'Once' }).check();
  await manager.getByLabel('Date and time', { exact: true }).fill(local(Date.now() - 3_600_000));
  await manager.getByRole('button', { name: 'Create', exact: true }).click();
  await manager.getByRole('alert').filter({ hasText: 'That time has passed' }).waitFor({ timeout: T.short }).catch(() => errors.push('scheduled: a time past is not refused'));
  await manager.getByLabel('Date and time', { exact: true }).fill(local(Date.now() + 600_000));
  await manager.getByRole('button', { name: 'Create', exact: true }).click();
  await manager.getByRole('heading', { name: /Once ping/ }).waitFor({ timeout: T.medium }).catch(() => errors.push('scheduled: the once task was not created'));
  const onceId = ((await stored(manager, 'scheduledTasks')) ?? { user: [] }).user?.find((t) => t.name === 'Once ping')?.id;
  if (!(await waitFor(async () => !!(await stored(manager, 'scheduledState'))?.[onceId]?.nextAt, T.medium))) errors.push('scheduled: the once task has no next run');
  // Its time comes: the next run set as due now, then saved again (Edit → Save) for the alarms to be set anew.
  await manager.evaluate(async (id) => {
    const all = (await chrome.storage.local.get('scheduledState')).scheduledState ?? {};
    all[id] = { ...all[id], nextAt: Date.now() - 1000 };
    await chrome.storage.local.set({ scheduledState: all });
  }, onceId);
  await manager.getByRole('button', { name: 'Edit', exact: true }).click();
  await manager.getByRole('button', { name: 'Save', exact: true }).click();
  const onceRuns = manager.getByRole('table', { name: 'Runs' });
  await onceRuns.getByRole('row').filter({ hasText: 'Told you' }).waitFor({ timeout: T.turn }).catch(() => errors.push('scheduled: the once task did not run at its time'));
  if (!(await waitFor(async () => ((await stored(manager, 'scheduledTasks')) ?? { user: [] }).user?.find((t) => t.id === onceId)?.enabled === false, T.medium))) errors.push('scheduled: the once task did not turn itself off');
  await manager.locator('.sched-pill.off').waitFor({ timeout: T.medium }).catch(() => errors.push('scheduled: the once task does not show as off'));
  if (process.env.E2E_SHOTS) await manager.screenshot({ path: `${process.env.E2E_SHOTS}/scheduled.png` });
  await manager.close();
  await page.bringToFront();
};

// The empty chat's Recent sessions: today's (not yesterday's); one opened in a chat full screen is then under where
// it is, and Go to it brings that tab to the front; another, opened from the Agents Panel's empty chat, gets its own
// row there and says so; the free one opens in the side panel's chat.
const recentOne = (n, title, at) => ({ id: `eeeeeeee-0000-4000-8000-00000000000${n}`, title, site: 'shop.example.com', createdAt: at, updatedAt: at, model: 'mock-model', agent: 'Browser', turns: 1, history: [{ role: 'user', parts: [{ type: 'text', text: `asked: ${title}` }] }] });
CONVERSATIONS['recent-sessions'] = [recentOne(1, 'Free one', TODAY + 1000), recentOne(2, 'Full one', TODAY + 2000), recentOne(3, 'Panel one', TODAY + 3000), recentOne(4, 'Old one', TODAY - 12 * 3_600_000)];
MODEL_OF['recent-sessions'] = 'basic'; // the side panel's own turn, after
EXPECT['recent-sessions'] = HELLO;
RUN['recent-sessions'] = async ({ page, errors, ctx, extId }) => {
  const recentIn = async (chat) => {
    await chat.getByRole('button', { name: 'Recent sessions', exact: true }).click({ timeout: T.medium });
    return chat.getByRole('region', { name: 'Recent sessions' });
  };
  const own = await recentIn(page);
  const here = own.getByRole('region', { name: 'Pick up where you left off' });
  if (!(await waitFor(async () => (await here.getByRole('button').count()) >= 3, T.medium))) errors.push(`listed: ${await own.innerText()}`);
  if ((await own.innerText()).includes('Old one')) errors.push("yesterday's is listed with today's");
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/recent-free.png` });

  const full = await ctx.newPage();
  await full.goto(`chrome-extension://${extId}/sidepanel.html?full`);
  await (await recentIn(full)).getByRole('button', { name: /Full one/ }).click({ timeout: T.medium });
  await full.getByText('asked: Full one').waitFor({ timeout: T.medium }).catch(() => errors.push('the full chat did not open it'));

  const opened = ctx.waitForEvent('page');
  await page.bringToFront();
  await page.getByRole('button', { name: 'Agents Panel', exact: true }).click();
  const manager = await opened;
  await manager.waitForLoadState();
  await emptyChat(manager, 'Browser');
  const chat = manager.frameLocator('iframe.manager-frame:not([hidden])');
  await (await recentIn(chat)).getByRole('button', { name: /Panel one/ }).click({ timeout: T.medium });
  await chat.getByText('asked: Panel one').waitFor({ timeout: T.turn }).catch(() => errors.push('the Agents Panel did not open it'));

  await page.bringToFront();
  const card = (title) => own.getByRole('group', { name: new RegExp(`^${title}: `) });
  if (!(await waitFor(async () => (await card('Full one').innerText().catch(() => '')).includes('In the chat full screen, in a tab of its own'), T.medium))) errors.push(`full one: ${await own.innerText()}`);
  if (!(await waitFor(async () => (await card('Panel one').innerText().catch(() => '')).includes('In the Agents Panel'), T.medium))) errors.push(`panel one: ${await own.innerText()}`);
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/recent-held.png` });
  const active = (p) => waitFor(async () => p.evaluate(async () => (await chrome.tabs.getCurrent())?.active), T.medium);
  await own.getByRole('button', { name: 'Go to Full one' }).click();
  if (!(await active(full))) errors.push('Go to it did not show the full chat');
  await page.bringToFront();
  await own.getByRole('button', { name: 'Go to Panel one' }).click();
  if (!(await active(manager))) errors.push('Go to it did not show the Agents Panel');

  await manager.close({ runBeforeUnload: false });
  await full.close();
  await page.bringToFront();
  await here.getByRole('button', { name: /Free one/ }).click({ timeout: T.medium });
  await page.getByText('asked: Free one').waitFor({ timeout: T.medium }).catch(() => errors.push('it did not open here'));
  await page.getByRole('button', { name: 'New conversation' }).click();
  await page.getByRole('button', { name: 'Diagram', exact: true }).click({ timeout: T.medium }); // as the others expect it
};

// The model names a new conversation, once, in a request of its own; the title stays over the next turns. In the
// Agents Panel, a session's row takes it too, and Rename in its ⋯ menu turns the title into a field.
MODEL_OF['session-title'] = 'basic';
TURNS['session-title'] = 1;
EXPECT['session-title'] = HELLO;
RUN['session-title'] = async ({ page, errors, ctx, extId }) => {
  mock.title = '"Greeting the mock."';
  const titlesNow = async () => ((await stored(page, 'convIndex')) ?? []).map((c) => c.title);
  const send = async (text) => {
    const sent = await sentCount(page);
    await page.getByPlaceholder(/Ask something/).fill(text);
    await page.keyboard.press('Enter');
    if (!(await turnEnded(page, sent))) errors.push(`"${text}" did not end`);
  };
  await send('good morning');
  if (!(await waitFor(async () => (await titlesNow()).join() === 'Greeting the mock', T.medium))) errors.push(`title: ${await titlesNow()}`);
  await send('and good night');
  if ((await titlesNow()).join() !== 'Greeting the mock') errors.push(`title after a second turn: ${await titlesNow()}`);
  const [asked] = mock.titles;
  if (mock.titles.length !== 1) errors.push(`asked ${mock.titles.length} times`);
  if (asked?.tools || asked?.messages.length !== 2 || asked.messages[1].content !== '<first_message>\ngood morning\n</first_message>') errors.push(`asked: ${JSON.stringify(asked).slice(0, 400)}`);

  const manager = await ctx.newPage();
  await manager.goto(`chrome-extension://${extId}/manager.html`);
  mock.title = 'Counting sheep';
  await opensChat(manager, async () => {
    await newIn(manager, 'New session');
    await manager.locator('.home-start textarea').fill('count some sheep for me');
    await manager.locator('.home-start textarea').press('Enter');
  });
  const row = manager.locator('.manager-list .session-item').first();
  const says = (title) => waitFor(async () => (await row.locator('.session-title-text').innerText().catch(() => '')) === title, T.medium);
  if (!(await says('Counting sheep'))) errors.push(`row: ${await row.innerText()}`);
  const shot = (name) => process.env.E2E_SHOTS && manager.screenshot({ path: `${process.env.E2E_SHOTS}/session-title-${name}.png` });
  const rename = async (typed, key) => {
    const menu = await rowMenu(row, T.medium);
    await shot('menu');
    if (!(await menu.getByRole('menuitem').first().innerText()).includes('Rename')) errors.push('Rename is not first in the menu');
    await menu.getByRole('menuitem', { name: 'Rename', exact: true }).click();
    const field = manager.getByLabel('New title');
    if (!(await field.evaluate((e) => e === document.activeElement && e.selectionStart === 0 && e.selectionEnd === e.value.length))) errors.push('the title is not selected');
    await shot('field');
    await field.fill(typed);
    await field.press(key);
    await field.waitFor({ state: 'detached', timeout: T.short });
  };
  await rename('Not this', 'Escape');
  if (!(await says('Counting sheep'))) errors.push('Escape did not cancel');
  await rename('My sheep', 'Enter');
  if (!(await says('My sheep'))) errors.push(`renamed: ${await row.innerText()}`);
  await rename('', 'Enter');
  if (!(await says('count some sheep for me'))) errors.push(`renamed to empty: ${await row.innerText()}`);
  if (mock.titles.length !== 2) errors.push(`asked ${mock.titles.length} times in all`);
  await openHistory(manager);
  await manager.locator('.manager-history-page .session-item').first().hover();
  await manager.locator('.manager-history-page').getByRole('button', { name: 'Rename Greeting the mock', exact: true }).click({ timeout: T.short }).catch(() => errors.push("no Rename on the History's page"));
  await shot('history');
  await manager.close();
  await page.bringToFront();
};
