import{An as e,Kt as p,jn as l,kn as r,n}from"./useSettings-DZRwsfy4.js";import{n as a,t,x}from"./style-C0be2Grx.js";import{t as c}from"./listen-D0cLyWej.js";import{d,f,i,o,u}from"./update-check-IAuZUlWO.js";import{t as m}from"./Markdown-DQ9NQoJa.js";import{t as h}from"./open-options-CxyNQUTy.js";var g=x(),_=l(),v=`Unreleased`;function y(e,{installed:p,dev:l}){let r=o(p),n=e.filter(e=>e.version!==`Unreleased`&&(!r||i(e.version,r)<=0)).sort((e,p)=>i(p.version,e.version)),a=l?e.find(e=>e.version===v):void 0,[t,...x]=n;return{...a&&{unreleased:a},...t&&{current:t},installedListed:!!t&&!!r&&i(t.version,r)===0,older:x}}var b=e(),s=function(e){let p=[],l,r=!1,n=()=>{let e=l?.lines.join(`
`).trim();l?.version&&e&&p.push({version:l.version,body:e})};for(let p of e.split(/\r?\n/)){/^\s*(```|~~~)/.test(p)&&(r=!r);let e=!r&&/^##\s+(.+?)\s*#*\s*$/.exec(p);if(e){n();let p=e[1].split(/\s/)[0].replace(/^\[(.+)\]$/,`$1`);l={version:/^unreleased$/i.test(p)?v:o(p),lines:[]}}else l?.lines.push(p)}return n(),p}(`# Changelog

What changed in each version of Teseo. Versions before 0.61.0 are not listed here; see
the git tags and their commits.

## 0.96.4

### Added

- **Sessions named by the model**: a new conversation is first titled by your message, cut, and a moment later by a short
  title the chat's model gives it. It takes one short extra request per conversation, beside the first answer, with your
  message alone. A title you set is never replaced. Switch it off in **Settings → History → Saving → Name sessions with
  the model**; its two texts are in **Settings → Prompt preview**.
- **Rename in the Agents Panel**: first in a session's **⋯** menu, and a button on the History's page. The title turns
  into a field: Enter or leaving it saves, Escape does not, and left empty it goes back to your first message.

## 0.96.3

### Added

- **Recent sessions in an empty chat**: a third tab beside **Diagram** and **List** with the sessions of today, or, with
  none today, those of the last day with any, its date said. A click on one opens it in that chat, to go on with it. One
  open in another chat now is listed apart, under where it is: the Agents Panel, the chat of a tab (with the tab's
  title), or a window's side panel; **Go to it** brings that chat to the front. The browser remembers the tab you leave
  it on.

## 0.96.2

### Fixed

- **An agent knows who it is**: its part of the system prompt now says "You are …", so it no longer speaks of
  itself as another agent where its name appears (a note's author, a memory item, a list of agents, a room).
- **Changing the chat's agent in a conversation**: your first message to the new agent tells it that the answers
  above are the previous agent's, and that an answer of its own quoted there came from another session. Before, it
  read them as its own. Both texts are in **Settings → Prompt preview**.

## 0.96.1

### Added

- **The model can notify you**: a new tool, \`user.notify\`, for what a background task, a tab watch or a scheduled task
  finds while you are not looking at its chat. It shows a system notification, a line in the toolbar button's popup, and
  the conversation as unread; a click opens the conversation. The popup's line stays until you open or dismiss it, and
  the toolbar button counts those that wait. With that chat in front of you it is only a row in the
  chat. At most one a minute by conversation reaches you as it is, and those that follow show as a count. Switch it off
  in **Settings → Tools**, or for one agent, as any other tool.

## 0.96.0

### Added

- **A box to start a session on the Agents Panel's Home**: under **What's next?**, write a task or a question and press
  Enter (Shift+Enter makes a new line). It opens a new session, with no page, with that message already sent. You choose
  its agent, its model, how much it thinks, and where it goes: no project, a project, or a room, whose channel says it.
  Mentions work in it as in the chat's box (\`$\` a tool, \`/\` a skill, \`@\` an agent, \`::\` a site, \`#\` a saved session).
- **Unread sessions on the Agents Panel**: a session in which something happened while you were not looking at it (an
  answer finished, a turn failed, a background task ended or woke the chat, a tab watch ended or saw a change) shows an
  accent dot, its title in bold, **Finished · unread** in place of **Done**, and one line of what happened. In
  **Current** they come right after those that need you, its heading counts them, and they never leave it by
  themselves. Having its chat on screen, on the panel, in the side panel or floating on a page, marks it read; its **⋯**
  menu has **Mark as unread** and **Mark as read**. Kept with your history, so it is still there after the browser
  closes. Conversations from before this version count as read.
- **A project's page has the same box**: it takes several lines and mentions too, and picks the model and its thinking.
- **Dictation in that box**: a 🎤 beside **Send**, both on the text's line; what the session goes with is under the box.
- **The tools and MCP menus under that box**, on Home and on a project's page: the chat's own, for the agent picked. What
  you switch on or off is saved to that agent, or with Browser to the settings, as in the chat.

### Changed

- **New session leads to Home's box**: in the Agents Panel, **New → New session**, the sidebar's **New session** and the
  folded strip's show **Home** with the caret in the box under **What's next?**, instead of opening an empty chat. Write
  the first message there and the session starts. To pick a tab before writing, open an empty chat from **Search**:
  its **Agents** tab, then an agent.
- **The model knows its tab's id**: each message's page block names the tab the chat works on, a message that goes
  without the page says it in a line, and the reply to every action on a page names the tab it ran on. Before, the model
  had to list the open tabs to learn it. The texts are in **Settings → Prompt preview**, as the others.
- **Needs you, one card at a time**: on the Agents Panel's Home and on a project's page, what needs you shows as one
  large card instead of a grid: first what waits for your answer, the oldest first, then what failed or is blocked. Answer
  one and the next shows; the arrows (or **←** and **→**) move between them, and with the focus in the card **A** allows
  and **D** denies. One that arrives never takes the place of the one you are reading.
- **A new icon**: a pointer that trails a thread in a loop, in place of the ship.

### Fixed

- **Go to its tab, with background tasks**: on the Agents Panel's cards and lists it goes to the tab the task works on,
  with a button for each when there are several, also for a session closed here whose task runs on. It no longer shows
  for a tab that was closed, where it did nothing.
- **The confirmation card in a narrow panel**, such as the bubble's: what it asks was squeezed into a thin column beside
  the tool, with **Allow** and **Deny** pushed out of view. It now goes under the tool at full width, and a long text is
  cut to three lines until you press **More**.
- **A project's page starts with its own agent** when opened straight from another project's: it kept the other's
  agent, and what was written in its box.

### Security

- **Dependencies brought up to date** for their advisories, none of them in the extension's own code: \`vite\` 8.4.6
  (the development server), \`hono\` 4.13.28, \`css-what\` 8.1.0 and \`domutils\` 4.1.2.

## 0.95.1

Housekeeping before the public release; what changed since 0.81.4 is in the changelog, under 0.95.0.

### Changed

- **The guide's screenshots are of this version**: the Agents Panel's shows the sidebar as it is now (Current, the
  rows on two lines with their ⋯ menu), and the chat's, the popup's and the settings' were made again with it.
- **Tests use \`.test\` and \`example.com\` hosts** where they had made-up \`.com\` ones, and English sentences throughout.

## 0.95.0

### Since 0.81.4, in short

This is the first public release since 0.81.4. What changed in between, by area; each version's full list is below.

- **The Agents Panel** is the chat full screen with every session beside it: a sidebar with **New session**,
  **Search**, **Scheduled**, **Projects**, **MCP** and **More → History**, then **Current** (the sessions open now),
  your projects and your rooms. A calendar of your sessions is on the History page.
- **Projects**: sessions grouped under a project, with a memory of its own; the history and the memory are searched
  by project.
- **Rooms**: a channel you share with several agents. Name one to ask it; each says how it goes on a chip under
  your message, and they can check what the others did.
- **Agents that start agents**, in the background of a chat: behind a button in the chat's top bar, each with its
  own tab, which it closes when done. What one asks you shows in the chat that started it.
- **Scheduled tasks**: work that starts by itself, once, on a schedule, when the browser starts or when a page
  opens, with an optional check of a page or an HTTP answer first.
- **Background tasks**: a script that runs for minutes while you go on, started, read, messaged and stopped by the
  model with \`background.*\`, and able to wake the chat. A tab watch can keep a log.
- **Conversations the model can read back**: the session store keeps long results, files and saved conversations
  out of the request and lets the model search and read them by turn. Compaction replaces the conversation by a
  summary, when the window is nearly full or when you ask, with your own instructions.
- **The chat**: chapters, the plan behind a button with its steps as a flow, the conversation's JSON as a view,
  phases of a turn as a flow, older turns folded in a long conversation, a counter of tool rounds for the model.
- **Permissions**: allowing a read no longer lets the agent act on the site; a new site level, **Read freely**; the
  arguments of a call can be edited on its card; what waits for you is listed in the toolbar popup.
- **Pages**: the model reads and changes code editors, gives a page your files, and no longer takes your tab to
  another address: \`browser.navigate\` opens a tab of its own.
- **Security**: a page can no longer reach the extension's storage or add to an action you switched on, and a
  provider's key does not follow it to another server.
- **What's new** opens inside the extension after an update (Settings → About turns it off).

**Moved or renamed**, if you come from 0.81.4:

- The Agents Panel has no Home entry (its title goes there) and no rail of boxes; the History is under **More**.
- The plan, the started agents and the conversation's JSON left the space over the message box: each is a button.
- Renamed tools: \`agents.ask\` is \`agent.ask\`, with \`agent.start\`, \`agent.wait\` and \`agent.send\` beside it;
  \`browser.switch_tab\` is \`browser.switch_to_tab\`; \`scripts.log\` and \`scripts.stop\` are \`background.read\` and
  \`background.stop\`. Settings and conversations that name the old ones are read under the new names.
- With Chromium DevTools on, real input is a set of tools of its own, \`devtools.*\`: the \`browser.*\` ones are no
  longer swapped for it, and an agent given \`browser.*\` tools by name needs the \`devtools.*\` ones added.
- The session tools (\`session.*\`) have a group of their own in Settings → Tools.
- \`agent.start\` no longer takes a page: an agent opens its tab only when it needs one.

### Added
- **Scheduled tasks in the Agents Panel** (**Scheduled** in its sidebar, with how many wait for you): work that starts
  by itself while the browser is open: once at a date and time (then it turns itself off), at the times of a cron line
  (said in words, with its next runs), when the browser starts (on the days picked), or when a page opens on chosen
  sites. A task may first check a text of a page or an HTTP answer, with no model, and go on only when it changes or
  stops matching. Then it tells you (a notification and a line in its log) or asks an agent, with \`{before}\` and
  \`{after}\` filled in from the check: it goes on in the task's own session, with no chat open, the model getting its
  last two runs; what it wants to do waits under **Needs you** (or it acts without asking, or only reads, as chosen),
  with the tools and MCP servers you pick (any of them, a whole server with its new tools too). Each task has a page
  with its runs. A run missed while the browser was closed happens once at the next start.
- **Agents schedule tasks** with \`scheduled.list\` and \`scheduled.create\` (group *Scheduled tasks* in Settings → Tools):
  a task the model creates is confirmed on a card where you may change it, has no check, and its agent always asks
  before acting; the model lists and creates only, and a scheduled run does not get \`scheduled.create\` unless you chose it.
- **Background tasks, start to stop, from five tools** of a new built-in group, **Background tasks**, listed in
  Settings → Tools as any other and offered as any other, with no script tool needed first:
  \`background.start\` starts a task, a script the model writes then or one of your script tools by its name, ticked
  **Runs in the background** or not, and asks you every time with the whole script on its card; \`background.list\`
  lists the conversation's tasks; \`background.read\` reads one's log without stopping it; \`background.send\` gives a
  running task a message, which its script gets with \`await receive()\`; \`background.stop\` stops one. A script the
  model writes reaches no site and calls only the tools it lists among those the chat has, each asked as the model's
  call. Where nothing hosts a task (a scheduled run, an agent another asked), it runs in the turn. See the new guide
  page **Background tasks**.
- **A task wakes its chat when it decides to**: \`wake(text)\` makes the conversation go on now with that text while
  the script goes on, with a line in its log. The new wake **call** has the chat go on only then, and once it ends:
  for a script that watches something in a loop and wakes the model only when one thing shows up. It works under
  every wake but **never** (there it is a line in the log), at most once a minute for each task (calls in between
  come together), and waits while the chat works or waits for you. Run in the turn, it is a note. The card, the eye
  button's menu and the Agents Panel say the new wake.
- **A site policy that reads freely**: **Read freely**, between **Ask before acting** and **Act without asking**,
  reads the site's tabs without asking and still asks before acting there. The card of a read on another tab offers
  **Always allow reading**, which sets it: a background task that watches another tab is asked once, not on every
  round. It is in the page bar's selector and in Settings → Site policies with the others; an older build asks there
  as under **Ask before acting**.
- **A task's details** in the eye button's menu, under its log: its id, when it started, how long it has run against its
  time limit, when it wakes the chat, its log's size, the tools it calls, the site it reaches, its arguments and its
  code, to check what it does.
- **Tasks outlive a restart**: kept in the extension's own storage too, a task and its log are still listed after
  reloading or updating the extension and after closing the browser, cut short with why: the extension's background
  stopped, it was updated, or an unknown stop. One stopped says by whom: you, with **Stop**, or the model, with
  \`background.stop\`.

### Changed
- **\`scripts.log\` and \`scripts.stop\` are now \`background.read\` and \`background.stop\`**, in the group **Background
  tasks** instead of **Custom tools (yours)**, and offered whether or not a script tool runs in the background. Saved
  settings, agents' tool lists, edited descriptions and conversations that name the old ones are read under the new
  names.
- **Current is one list**: no heading for each state (the row's dot and second line say it); the done sessions are
  dimmed, after a thin line.
- **Sidebar rows: one ⋯ menu, and every row on two lines**: pointed at, a session's row shows a **⋯** over its right
  end, the title keeping its width, with what applies to it as named items (Move to a project, Go to its tab, Close,
  Delete; Delete still asks with a second click). Every row says its agent and what it does under its title, not only
  the one shown and those that need you. The History's page keeps its rows as they were.
- **Current, in the Agents Panel's sidebar**: the sessions open in the page are in a section of their own over the
  projects, which folds as they do and says how many it has. It was **Sessions**, under the rooms.
- **The History is a page of the Agents Panel**, under **More** in the sidebar's menu (beside Projects and MCP), no
  longer a list folded at the foot of the sidebar. It shows as a **List** or as the **Calendar** (month, week or day),
  whichever was last chosen; the calendar is no longer on Home, which keeps what needs you and what is at work. The
  sessions' filter is on the History's head, for both views, and is the History's alone.
- **A done session leaves Current by itself**: once it was not shown or written to for two hours, or when ten later
  ones are done, it is closed as its ✕ closes it and is in the History, where a click goes on with it. Never one that
  needs you or works, the one shown, or a room's. The sessions left open the last time the page was used follow the
  same rule when it opens.
- **The agent no longer takes a tab of yours to another page.** \`browser.navigate\` opens the address in a new tab, in
  the background (in the **Agent** group), and leaves it open; the tab you are looking at stays in front with its page,
  and the agent stays on its tab, the one the chat was opened on. It works on the new page by naming that tab, or moves
  to it. Given a tab it opened, it loads the page there instead of opening one more.
- **\`browser.switch_tab\` is now \`browser.switch_to_tab\`**: the one tool that moves the agent to another tab, and it
  brings that tab to the front for you as it does. The window's side panel, the Agents Panel and the full-screen chat
  move with it. Saved settings and conversations that name \`browser.switch_tab\` are read under the new name.

## 0.94.1

### Fixed
- **A tool stopped halfway says how far it got.** Stop the chat while a script that calls tools, or an agent asked with
  \`agent.ask\`, is running, and the call keeps its steps: the model is told how many it took, each with its arguments and
  result, which one was running and its notes, and you still see them under the call when you open the conversation
  again. Before, both only knew that it was stopped.
- **The model is told to load all the tools it needs in one call**, with tools by name (Settings → Tools → On demand):
  \`tools.load\` already took a list of names, but its texts spoke of one, so a model could load them one at a time, each
  load making the next request slower.

## 0.94.0

### Added
- **What waits for you, in the toolbar popup.** While something waits (an action to confirm, a question, site access,
  a sign-in, the step limit…), the popup starts with it, a line each with its message and the agent that asks;
  **Open** shows the chat that waits. An action to confirm also has **Allow** (this once) and **Deny**, and its card in
  the chat goes. The list follows what waits while the popup is open, whatever Settings → Alerts says.
- **Search in the Agents Panel's sidebar**, under New session: a box over the page that finds sessions, projects,
  rooms and agents as you type, with a tab per kind; an agent picked starts a session with it. With nothing typed it lists the sessions that need you, then the latest.
- **A script tool can run in the background.** For a job of many steps that takes minutes: tick **Runs in the
  background**, and its call answers at once while the script goes on by itself, also with the panel closed. It shows
  its steps with \`plan([…])\` and \`step(n, detail)\`, as the model's plan is shown, and logs what matters with \`note()\`.
  Its log shows live in the chat, under its call, without a turn of the model. The eye button has its progress, its
  log, its latest call and **Stop**. On the card, choose when the chat goes on by itself (\`wake\`):
  at the end, at each step, every few minutes, or never. A call that has to be allowed waits for you in the chat, its
  time stopped. Its limits are its own (Settings → Limits): 500 calls, 60 minutes, 3 at once.
  The model is told that it can make one, and the \`create-script-tool\` skill says how.
- **The Agents Panel shows each session's tab watches and scripts**, with the same button as the side panel's chat;
  its list has a session with a script running under **Working**, the script and its step under it, and under **Needs
  you** when the script waits for you.
- **A tab watch can keep a log.** \`browser.watch\` told once and was over; with \`changes\` it now goes on, and logs the
  text of an element each time it changes. The watches menu shows the log, and the model reads what is new with
  \`browser.watch_log\`. On the card that asks you, choose when the chat goes on by itself (\`wake\`): at the end, with
  each change, every few minutes, or never. Changes close together come in one message, and after 5 in a row without
  a message of yours (Settings → Limits) the watch only logs. \`wake\` replaces \`continueChat\`.

### Changed
- **The Agents Panel's sidebar has no Home entry**: the page's name, **Agents Panel**, leads Home, with how many need
  you beside it. The sessions and their history moved under the projects and the rooms, past a rule, with a filter:
  which sessions (All, Projects, Rooms, Unassigned), of which agent, and the newest or the oldest first. Its button
  is on the History's head too. A project's sessions open in the page are listed there as well, with its mark.
- **The calendar's week and day show 10 sessions a day**, or the 15 or 20 chosen in the menu beside the views (kept in
  this browser); **Show N more** unfolds the rest of a day, **Show fewer** folds it again.
- **New session in the Agents Panel opens a plain session**: of no project and no room, whichever is picked in the
  sidebar, and with no page. Give it a tab in its page bar's tab picker; with none, it opens one of its own only when
  a page tool needs one. A project's sessions start from its page, as before.
- **A room is a channel you share with its agents**, not a moderator's session that starts others. Name an agent with
  \`@\` and your message goes straight to it; name nobody and every agent is asked whether it wants to answer, and the
  moderator picks among them. Each agent answers in the channel, keeps one session in the room, and may hand over to
  another by naming it, up to the room's **hand-overs per message** (6). The moderator is only woken when an agent
  declines.
- **A chip per agent under your message** says how it goes: asked, wants to answer or not, at work (the tool it is on,
  and **Stop**), done. Click one, or the **Moderator**'s, to see what it thought and did; the icons of an answer show
  the same.
- **An agent can check what others did**: it waits for them, starts with their answers, and names who has to correct
  something. Ask for it, or the moderator does it when a mistake would matter.
- **Threads**: reply to an agent's answer beside the channel. The board and the moderator's own chat are under the
  room's **View**.
- **The chat also goes on when a tab watch ends without being met** (its time is up, its tab was closed), not only
  when it is met. What a watch says is a line in the chat, no longer a message as if it were yours.
- **The eye button is always in the chat's top bar**, dimmed while no script or tab watch is running.
- **The model's answer is as wide as what it says**, no longer the whole chat.
- **Between the steps of a turn, the conversation is compacted only once the window is nearly full (95%).** The
  threshold of Settings → Compaction still decides before a message.
- **The Environment provider of a build with a key can be removed** (Settings → Providers), and added again from
  **Add provider**. It used to come back by itself.

### Fixed
- **The calendar's week no longer lets a long title spill over the next day**: titles are cut to their column.
- **An agent that opens its own tab no longer stays on a blank one.** On a busy computer the browser could drop the
  navigation of a tab just made, and the agent was then told that \`about:blank\` cannot be read. The tab is now sent to
  the page once it has loaded. Web searches with the browser's own engine too.
- **The card of an agent started by another says who asks.** In the Agents Panel it could say *Browser asks you*
  instead of the agent's name.
- **The summary of a compaction no longer gives up after two minutes** ("signal timed out"): it waits as any request
  to the model does (Settings → Limits).
- **The context window of a model behind a LiteLLM gateway is read with a key that cannot see \`/model/info\`**: from
  \`/model_group/info\`.
- **Removing the provider the chat uses leaves the chat on one that is left**, not on one that is gone.

## 0.93.1

### Changed
- **Long tool results no longer fill the model's window in one turn.** Since 0.93.0 a result may be as long as a
  share of the model's window; several of them in a turn could fill it and force a compaction midway. Each result
  is now also held to the room left in the window when it comes: the first ones of a turn come whole, the later
  ones are cut sooner (the rest read on with \`tools.read_more\`), and calls that run at once share what is left.
  Never less than **Tool result**, as before 0.93.0.

## 0.93.0

### Changed
- **A tool result may be as long as the model's context window allows.** A result was cut at **Tool result** (8,000
  characters) whatever the model, so one with a large window read a long answer in many parts. Where the window of
  the model is known, a result may now be up to **10 % of it** when that is more: 80,000 characters with a 200k
  window, 51,000 with 128k, 12,000 with 30k; never more than 200,000. Each agent gets the limit of its own model. A
  window that is only a guess keeps the fixed limit. Settings → Limits → **Tool result, share of the model's context
  window** sets the share; 0 cuts at **Tool result** as before. It applies to what MCP, custom and script tools
  answer and to the parts \`tools.read_more\` and \`session.read\` give; the page widget and
  \`browser.get_page_text\` keep their own limits.

## 0.92.9

### Changed
- **pnpm 12.10.0.** The pinned package manager is updated past a critical advisory on pnpm 12.0.0–12.9.x
  (GHSA-jg5c-8mvg-5wph), which the release's security check stopped on: versions 0.92.7 and 0.92.8 were tagged
  but never published, and their changes ship with this one.

## 0.92.8

### Fixed
- **An agent with no page opens no blank tab to read or act on a page it does not have.** Its own tab was opened by
  its first call on a page, whatever the call: reading the page's text, a screenshot or a click opened an empty tab
  and worked on it. Where that tab would start blank (a room's task, an agent started in the background, one asked
  while the user is on no web page), only \`browser.navigate\` opens it now; any other page tool is answered that
  there is no tab. An agent asked from a web page still starts on that page, with its first call.

## 0.92.7

### Fixed
- **A long conversation opens and runs lighter: its older turns are folded behind a mark.** The chat drew the
  whole conversation, and drew it again for every message that joined it during a turn (each step of the model,
  each tool result): with 800 messages, opening it took about a second and a turn stuttered at its start and end.
  It now draws the **last 30 turns**; above them a line says what is behind it (*130 earlier turns · 12–19 Dec · 3
  chapters*) with **Show 20 more**, **To “a chapter”** and **All**. What you open stays open until **Fold again**
  (a chip over the chat) or until the conversation is opened again. A chapter chosen from the chapters list (marked
  *folded* there), a compaction's **Show where** and one of your messages brought back with ↑ open the fold to
  that place. Nothing changes in what the model gets, in what is saved, or in what you copy or export; the
  browser's find-in-page only sees what is drawn, and the mark offers **Show all to search**. Settings →
  Appearance → Chat → **Long conversations**: 10, 30, 60 or All (no fold). With the fold, those 800 messages open
  in about 0.3 s.

## 0.92.6

### Fixed
- **An agent held to its sites can list the tabs, and sees only those on its sites.** \`browser.list_tabs\` was judged
  by the site of the agent's own tab, so an agent with no page, or on a page outside its sites, was refused it
  ("may not use this page"), while on one of its sites it was shown every open tab. It lists from anywhere now,
  and what it is shown are the tabs open on the sites it was given.

## 0.92.5

### Fixed
- **An agent with no page opens no blank tab to read what the conversation kept.** Reading on a cut result
  (\`tools.read_more\`), the session's references (\`session.search\`, \`session.read\`, \`session.count\`), listing the
  tabs or bringing one to the front counted as working on a page, so an agent started with none (a room's task, one
  started in the background) opened a blank tab with the first of them, which in the Agents Panel stayed open. They
  open none now. And an agent held to its sites is no longer refused those reads where it has no page.

## 0.92.4

### Added
- **An agent can keep its tab open when it ends.** Since 0.92.3 the background tab of an agent closes once it is
  done, also when what matters is what it leaves there (a form filled in, a page it found). Opening a page
  (\`browser.navigate\`), an agent asked or started may now say \`keep_tab: true\`: its card says **Keeps its tab open**,
  and the tab stays until the agent leaves the list of agents. The model decides: tell it in your message when you
  want it. The chat's own agent works on your tab and is not offered it.

### Changed
- **The model is told what going to another page does to your tabs, and when to use each way.** \`browser.navigate\`
  now says it replaces the page you are looking at (and what you lose there), and points to \`web.read\` to only look
  something up and to \`web.show_user\` to show you a page; \`web.read\` says what it is for and that it only reads;
  \`web.show_user\` that it takes you away from your page, for when you asked to see one; \`web.search\` that a result
  is read with \`web.read\`, not by navigating to it. The system prompt's *Current web page* part adds that the open
  page is yours and another one is read in the background. About 300 tokens more in a first request.
- **A compaction now replaces the whole conversation by a summary, and the model can run it.** Before, compacting
  trimmed the earlier turns step by step and kept the latest four whole, on its own only before a message; the tool
  the model had for the middle of a turn (\`chat.compact_turn\`) only left out tool results that were mostly left out
  already, so the context stayed as full and the automatic compaction ran right after. Now **Compact now**, the
  automatic compaction and the model's **\`chat.compact\`** do the same thing: everything said so far goes to the model
  as a detailed summary (what you asked, each of your messages, what was done, what is pending), followed by a line
  saying how many turns it stands for (*t1 to tN, not shown to you*) and, with the session store on, how to read them
  back. The automatic one also runs in the middle of a turn, between two steps, and so does \`chat.compact\`: the turn
  goes on from the summary. The chat and the saved conversation keep every message; a divider shows where it
  compacted, with the summary. \`chat.compact_turn\` and the setting **Latest turns kept whole** are gone; the summary
  is 1,500 words at most by default (it was 400). Conversations compacted before go on being sent as they were.

### Fixed
- **The plan reminder shows in the chat without stray characters.** Its pill and its card showed the marks the
  extension puts around each value (boxes around \`8\` in "8 tool calls" and around each step's state); the model never got them.
- **A model's context window is read from a gateway that lists it as \`max_input_tokens\`.** Such a gateway's
  \`/models\` was not understood (the field was read only from LiteLLM's \`/model/info\`, which a key may not be let
  read), so the window stayed unknown and the one Settings → Compaction counts on for an unknown model was used:
  with a small one, every request was shortened. The model's own window is now taken.
- Written to again after you closed its tab by hand, an agent opens one anew instead of failing on the closed one.
- **A shortcut with a letter or a digit reaches the pages that tell it by the key's code.** \`devtools.press_key\`
  with modifiers (Control+Shift+A) sent the letter without its \`code\` and \`keyCode\`, in lower case even with Shift,
  so many pages' own shortcuts did not fire: it now goes as a keyboard sends it (\`A\`, \`KeyA\`, 65), and with
  Control, Alt or Meta it types nothing in the field. Shift with a letter types it in upper case.

## 0.92.3

### Added
- **The plan shows its steps as a faint flow behind its list.** In the plan's panel over the page bar, a small
  diagram in the corner draws a node for each step, joined in order: filled once done, outlined while in progress.
  It is drawn again only when a step changes, and the text over it reads as before.

### Fixed
- **Agents close the tab they opened once they are done.** In the side panel's chat and in the chat on a page, an
  agent asked for an answer kept its background tab until you removed it from the list of agents: it now closes as
  soon as the agent answers, fails or is stopped. An agent started in the background closes its tab when it ends
  *done*, and keeps it, for you to see where it was, when it failed, was stopped or waits for you. Written to again,
  an agent opens a tab anew at the page it was at (loaded again, so what was typed there and not sent is gone).

### Changed
- Inside: the small helpers written many times over (cutting a text with "…", grouped numbers, a step raced against
  a time limit, base64, and others) have one definition each. Nothing shown or sent to the model changes.

## 0.92.2

### Fixed
- **An action a started agent asks you to allow shows under its agent, folded, in the panel and in the chat.** With
  the panel of started agents closed, the only sign was the mark on its button, and opened, the question whole was
  in a card you had to point at a row to see. Now each action shows under its agent's row as one line (the tool,
  what it does, the site), and the same line at the end of the chat, led by *↳ (its agent)*; a click unfolds it into
  its whole card, with the comment and the editing. A plain action is answered on the line; one with something to
  read first only unfolds (**Review**). With several agents asking, that is a line each instead of a pile of cards.
  Answered in one place, it goes from both.
- **An agent with no page opens no blank tab to ask you something.** A started agent, or a chat with no page,
  opens its tab with its first call that works on a page; a question (\`user.ask\`), a plan (\`user.plan\`) or speech
  counted as one, so each agent that asked you something first left a blank tab open. They open none now, and
  \`browser.navigate\` opens the tab only once you allow it (or the site's policy does): several agents waiting for
  your answer no longer leave a blank tab each, and a navigation you deny opens none.

## 0.92.1

### Changed
- **A long answer streams with less work for the panel.** Past about 4,000 characters, the answer being written
  is shown again at a pace set by how long showing it takes (at least a frame, at most half a second apart),
  instead of on every piece the server sends; the code blocks already finished in it are no longer colored again
  each time; and what an agent asked through \`agent.ask\` writes no longer redraws the whole chat on each piece,
  only its own run. Measured on a 12,000-character answer, the last part streamed with about a third of the
  rendering work.

- **What matched the page's site is behind one button in the page bar.** The chips of the site skills, the site
  templates and the page tools are gone from the bar: in their place, one button shows an icon per kind with how
  many (**⚡2 ▦1 🧩3**), ⚠ when a template finds nothing and grey when what it counts is not sent, and none when
  nothing matched. A click opens them over the bar like the plan: each site skill with what it is about and whether
  it is sent, each site template with its view and how much it found (its row opening to what it sends, the
  diagnosis, **Read again** and **Edit**), and the page tools by name. What matches and what is sent are unchanged.

### Fixed
- **The model reads and changes the text of a code editor on a page.** A code editor (CodeMirror, Monaco, Ace)
  keeps its text apart and draws only the lines on screen, so the model saw an empty box, could not find the
  line to change and went in circles; typing into it put the text at the caret or replaced everything. Now the
  page's outline says what it is (*code editor, 92 lines, not all on screen*), \`browser.read_page\` with a
  field's ref gives its whole text, lines off screen included (also a long text area's, which was cut at 60
  characters), and \`browser.type\` and \`devtools.type\` change it through the editor itself: all of it, or only
  parts with \`edits\`, answering with the lines that changed. A frame from another site says its content cannot
  be read, and a secret field's value is still never read.

## 0.92.0

### Changed
- **The conversation's JSON is a view of the chat.** The page bar's **{ }** button is gone: **Show the chat as →
  JSON** shows the messages the next request would carry as a JSON tree in the code blocks' colors, each object and
  array folding, a long text cut with **more characters** for the rest; with **Copy the JSON** and, new, **Download
  the JSON**.
- **The agents a chat started are behind a button in the top bar.** The strip over the message box is gone: at the
  left of the top bar, the **agents** button is off while the conversation has started none, lit with how many once
  it has, and marked with how many need you. A click opens its panel with the same rows: each agent's state, its
  card, **Allow** / **Deny**, **Stop** or **Remove**, and a click on a row to open its session (which closes the
  panel; in a session, its row is marked).
- **The plan is behind a button in the page bar.** It is no longer pinned above the message box: the **plan** button,
  where **{ }** was, is off while the conversation has no plan, lit with how far it is (*2/5*) while it is under way,
  and quiet with ✓ once every step is done. A click opens its steps over the bar; **✕** takes it away as before.
- **A plan can say its goal, and a step what it involves.** \`user.plan\` takes an optional \`goal\` (the task in one short
  sentence, under the plan's head) and, per step, an optional \`detail\` (one short sentence under its title, when the
  title alone does not say it). Plan reminders still send only the steps' titles and states.

### Fixed

- **The agent no longer gets stuck on an element it means to click or fill.** Models often wrote an element's
  reference without its \`ref_\` (\`k3x_12\` for \`ref_k3x_12\`); it was refused as gone, and the agent read the page
  again, even reloaded it, and kept writing it the same way. Such a reference is now taken. One that does not
  name an element on the page says why: what it was and what the page now has in its place, that it is from a
  page read before, or that it is not a reference.

## 0.91.3

### Fixed

- **A turn of the floating chat is no longer lost when its agent opens an image the chat cannot float on.** Where
  the agent took the tab to a page that lets nothing run in a frame (an image its server sandboxed, as many image
  hosts do), the chat's place said so with **Open the side panel**, but the turn had been stopped and the side panel
  opened empty. The turn now goes on, and **Open the side panel** there (or the bubble's **Chat**) takes the
  conversation to the side panel, with the turn still running or its answer.

## 0.91.2

### Added
- **Rooms in the Agents Panel.** A room is where several agents work on one request together, on a shared board,
  run by a moderator agent: **New** in the panel's sidebar → **New room**. You write
  to the moderator; it splits your request into tasks, gives each to an agent of the room, watches them and answers
  you once every task has settled. Each agent works its task in a session of its own, with its own model, tools and
  sites; it can read the board, comment on any task (\`@name\` reaches another agent), decline its task or say it is
  blocked. Its View menu shows its **Panel** (its own page, with its agents and what each is on), its **Conversation**, its **Board** or **Both** side by side (**B** switches); the board shows the tasks by state, a task's drawer what it was asked, its answer and its
  comments, and lets you comment, give it to another agent or stop it. What a task's agent asks you (an action to
  allow, a site to read, a question, its step limit) shows in the moderator's chat, on its task on the board and in
  its drawer, and is answered from any of them without opening its session; the Board button and the room in the
  sidebar say how many need you. The moderator is never told those cards nor answers them. **New
  conversation** in the moderator's chat starts the room over with an empty board, once no task works or waits; the
  conversation and its tasks' sessions stay in the history (deleted from the list once the room started over). A
  room's form shows its agents as cards to tick, found by name or by what they do, with how many are chosen, its mark
  and colour in one popover, and the moderator's note, memory and limits folded under one line. **View** on the
  room's bar sets how that room alone is shown: the board's columns, compact task cards, earlier
  tasks folded or not, its tasks' sessions in the sidebar or not; **Use as default** makes it the view of new rooms.
  The room opens on what was last picked in its View menu (Panel, Conversation, Board or Both).
  Rooms, their boards and their views are kept in this browser only. See [Agents Panel → Rooms](docs/guide/agent-manager.md#rooms).
- **A calendar of your sessions in the Agents Panel.** The panel's **Home**, under what needs you and what is at work, shows the sessions the
  list holds, each on the day it started: a month, with four sessions a day and **+N more** to unfold the rest over
  the grid; a week, a column per day; or a day, every session with its agent, what it is and its project. **‹ ›** move
  back and on, **Today** comes back, a day's number shows that day, and a session opens as from the list. The month
  is reachable by the keyboard (arrows between days, Enter unfolds one, Escape folds it), and the panel remembers the
  view you leave it on, in this browser. Home shows this week.
- **Delete a session from the Agents Panel.** Until now a saved session could only be deleted in Settings → History
  or the side panel's history: the ✕ of a row only closes it. Each saved session in the panel's list now has a
  **Delete** (the bin, on hover: orange when pointed at, red once clicked, and a second click deletes) that deletes its conversation from the history as Settings → History
  does. A session open in the panel is closed first, as the ✕ does (a running agent is stopped, and its conversation
  deleted once it has); one open in another chat now cannot be deleted from the panel until it is closed there. The
  list, the calendar and a project's count follow at once.

### Changed
- **Agents Panel: edit from the sidebar, and a project's or a room's memory.** A pencil shows on a project's or a
  room's row in the sidebar while the pointer is over it (or it has the focus) and opens its form. A project's
  page lists its **Memory**, the items its sessions saved, and a room's bar has **Memory** with its own; each
  says whether its sessions see only these. A room's **View** menu no longer has *Opens on*: the room opens on
  what was last picked in its View menu (Panel, Conversation, Board or Both).
- **Projects and MCP in the Agents Panel's sidebar; the calendar on Home.** The sidebar has **Home**, **Projects**
  and **MCP**, and no Calendar of its own: Home shows the calendar itself, with its **Month**, **Week** and **Day**
  right there (the one last chosen kept), and so does a project's page with its own sessions. The page last chosen
  in the sidebar opens again. **Projects** lists every project as a card, **Active** (those the sidebar's Projects section
  shows) and **Not active** (out of the sidebar, all else of it kept), each switched between them, opened or
  edited there. **MCP** shows the MCP servers set in Settings, a card each: on or off, how its last connection went
  (its tools, a sign-in needed or its error) and its tools, with a way to edit it in Settings.
- **The Agents Panel, laid out anew.** The rail of boxes at its edge and the list's head become one **sidebar**:
  **New** (a session, a project or a room) in its head, **New session** and **Home**, a **Projects** section and a
  **Rooms** section (each folds, and while empty offers to make the first; a room shows its board's dots and how many need you). One
  of Home, a project or a room is open at a time, its sessions under it (Home's: those of no project or room; a room's: its moderator's conversations),
  with History under them; a project picked has a page of its own: a cover in its colour, its name and what it is
  about, a box that starts a session in it with its first message and the agent chosen, its activity (what needs
  you, answered there, then its sessions by day), its memory and what it is set to; over its sessions' chats, a
  bar that leads back to it. The sidebar's foot folds it to a narrow strip and opens Settings. With no session open,
  **Home** gathers what **needs you**, answered there (a session's cards: allow, deny, answer a question, more
  steps; a room's blocked tasks open their room), what is **at work** as cards, and the calendar. A room's **View** menu, at the right of its bar and named after what shows, switches between its **Panel**, its **Conversation**, its **Board** and **Both**; the bar keeps a dot per task and how many need you. A room opens on its Panel, its own page as a project has: a box to write to its moderator, what needs you, its tasks and conversations, and beside them its agents, each with what it is on and how far, then its memory and calendar.
  Nothing was removed: the list by state, the history, search, moving a session, its tab, Close, the two-click
  Delete, the board and its drawer, and the forms work as before. See [the Agents Panel](docs/guide/agent-manager.md).
- **An agent started by another starts with no page.** \`agent.start\` no longer takes a page (\`url\`): in the Agents
  Panel the model had to name one for an agent that needed none, a tab opened at once, and the agent got that page's
  content with its task. Now its session starts with no tab (its page bar and its row say *no page*); if its task
  needs a page the brief gives the address, and the first time the agent uses a tool that works on a page a tab of
  its own opens, blank, in the background, which its session works on from then on. In the side panel's chat and the
  chat on a page, the same: it no longer starts on the page you are on, loaded again. A room's task given no address
  starts so too. A session with no page goes on after the Agents Panel is reloaded, and with the tab it had closed,
  with no page. While it has none, the page button beside its page bar shows off and cannot be switched on: nothing of a page
  goes with its messages. In the Agents Panel, a session of a project (its **New session**, and the box on its page)
  and a room's moderator start the same way, with no page, rather than on a tab taken from those open (a project's)
  or on the panel's own tab (the moderator's).
- **The Agents Panel's sidebar unfolds only the entry picked.** Home's list no longer stays unfolded under it on
  Projects or MCP (with its "No sessions yet" while empty), and the entry picked folds when clicked again.
- **None in a chat's tab picker.** The side panel, the full-screen chat and every session of the Agents Panel
  (of a project or a room too) can now be left with no page: **None**, at the top of its tab picker. Nothing of a
  page goes with its messages then, its page button is greyed out and cannot be switched on, and its row in the
  Agents Panel lets its tab go. Its agent opens a tab of its own if a tool needs one. See [the chat](docs/guide/chat.md).
- **The page off hides the pages attached before.** A message sent with the page button off, or with None, no
  longer lets the model read the pages attached to earlier messages of the conversation: each goes as a short note
  (\`context.page_left_out\`, in Options → Prompt preview). Before, only the page of that message was left out, and
  the model still answered from an earlier one. The conversation keeps them: with the page on again, they go again.
- **What an agent started with \`agent.start\` does shows under that call.** In the Agents Panel, the side panel's
  chat and the chat on a page, the chat of the agent that started it shows, under the call, its run as it goes
  (what it writes, its tool calls), as under an \`agent.ask\` call; its own row or session keeps it too. Only shown:
  the agent that started it is still told only its answer.
- **In the Agents Panel, what an agent started asks you shows in the chat that started it.** Its cards (an action
  to allow, a site to read, a question, its step limit) showed only in its own row, so the chat you were looking
  at waited with nothing to answer. They now show there too, under who asks; answered there, it goes on.
- **The agent that started another is told when you stop it.** Stopping a started agent's turn in the Agents Panel
  ended it as if it had answered: \`agent.wait\` gave whatever it last wrote as its answer, and \`agent.send\` made it
  go on. It now reads *stopped*, and \`agent.send\` says you stopped it, as for an agent started in the background of
  a chat. Write to it yourself and it goes on.
- **An empty chat shows a diagram of its agent.** The faded table of what you can mention behind an empty chat is
  now a tree: the agent and its model, a branch per kind (site templates, skills, tools, the agents it may ask,
  saved conversations, MCP servers) with how many each has, and the groups of its tools and of each server, the
  biggest three and **+N more**. A click on one writes the start of its mentions in the message box (\`$browser.\`,
  \`/\`) and opens the box's list of suggestions on them. It lists only the tools the chat's agent is offered, as the
  box does, no longer every tool. **List** shows the table as before; this browser remembers which.

### Fixed

- **Stopping a turn no longer leaves an error on the extension's page.** A turn stopped (Stop, a new conversation, an agent taken away) while its agent waited on a tool, a card or another agent left \`AbortError: signal is aborted without reason\` among the extension's errors each time: the next request to the model, already given up, failed with nobody listening. Nothing was lost; the error is no longer listed.

## 0.91.1

### Fixed
- **An agent started in the Agents Panel whose tab you closed reads what it is sent again.** Once its tab was
  closed, a message the agent that started it gave it with \`agent.send\` waited in its chat for ever: that
  agent was told it read it now, then \`agent.wait\` said it was working, at its last step, until the page was closed,
  while its session showed it done. It now goes on without a page, as a message you write in its chat does, and
  answers.

## 0.91.0

### Security
- **A page can no longer reach the extension's storage (Chrome, Edge and other Chromium browsers).** The scripts the
  extension puts into web pages (the bubble, the keys set in Settings → Shortcuts) could read and write all of its
  local storage, so a page that took one over could read your conversations, memory, skills and settings, or
  change them (a provider's address, MCP servers, a planted memory). That storage is now closed to them: they ask
  the extension for the few values they need (the bubble's look, its place on that page's own site, your shortcut
  keys), and a place they save is checked first. Firefox has no way to close it; the same scripts there use only
  those values too, but its storage stays open to them. An older version loaded on the same browser profile while
  this one has closed it shows its bubble without your look or remembered place, and without your page shortcut
  keys, until this version or a later one runs again.
- **A page can no longer add to an action you switched on.** An action's steps, values from the page, boxes,
  badge, model, what it takes and the rest of what it does were read from storage a page's script can write, so a
  step or a page read could be added to an action you had enabled and it would still run. Everything but its icon
  and its text box's hint is now kept apart from it and read from there: a change made only in that storage is
  ignored, and one to its tool, arguments, sites, timing, prompt, agent or chat setting switches it off, as before.
  Actions saved by earlier versions stay on and are brought under this the first time they load; earlier versions
  sharing the profile keep reading them.
- **A page widget action's tool runs as the chat's tools do.** Its arguments are checked against the tool before it
  runs, and values from the page read as the tool takes them (a number, a list, yes or no), through the same steps
  as a call from the chat, policy and log included; arguments that do not fit stop the action with a clear error
  instead of being run.
- **A provider's key no longer follows it to another server.** Importing a providers file that names one of your
  providers with an address on another server (another host, port or scheme) used to keep your key and header
  values on it; they now come empty, and the import's preview says so. In Settings → Providers, typing a Base URL
  that leaves the server the key was for empties the key and the header values at once, with a note to type them
  again, so the models are never listed with your key on a half-typed address. A change of path on the same server
  keeps them.
- **Allowing a read no longer lets the model act on the site.** The card asking to read another tab offered **On
  this site ▾**, and choosing *In this conversation* or *Always* there set the site to *Act without asking*, so
  clicks, typing and navigation on it then ran without a card. That card now offers **Allow** and **Deny** only, for
  that call alone, and keeps no policy. A site's policy changes from the card of an action, the selector under the
  conversation, or Settings → Site policies.
- **One rule for a page's secret fields, wherever it is read.** Only password fields had their value hidden, and
  only \`devtools.screenshot\` painted fields over. Now the values of password, card and one-time-code fields and of
  fields named like secrets (a token, a key, a session, a PIN; hidden inputs and a password shown as text too) are
  \`••••\` in the page's tree, \`browser.find_in_dom\`, \`browser.get_html\` and what a template or a skill reads, and
  \`browser.screenshot\` paints the same fields over, with the fields you added in Settings → Chromium DevTools. A
  page that cannot be masked is not captured.
- **A build with a key from the environment is never zipped.** \`pnpm zip\`, \`zip:store\` and \`zip:firefox\` stop when
  \`EXTERNAL_MODEL_API_KEY\` is set (only \`zip:store\` did), and such a build says *with a key* beside its version in
  \`chrome://extensions\` and on the icon's tooltip.
- **Nothing that looks like a key or a token is published.** A scan of every tracked file, tests, docs and workflows
  included, for a provider's key, a token, a private key or a file that holds keys by its name now runs with the
  security checks (\`pnpm security\`, and CI), and on the whole tree a public version is made from, which stops
  before anything is written. \`.gitignore\` leaves such files out.

### Added
- **What's new, inside the extension.** The first time Teseo runs under a new version, a page with its changes opens
  in a tab behind the one you are on; earlier versions are listed below it, folded. Reloading the same version, a
  development build of it or going back to an older one opens nothing, and a new install opens nothing either.
  **Settings → About** opens it any time (**What's new**) and turns off opening it after an update (**Show what's
  new after an update**). The list comes with the extension: nothing is fetched.
- **The model sees how many tool rounds it has used.** Every request of a run ends with *[Tool rounds: 3/15.]*: the
  rounds of tool calls made so far out of the run's limit (the limit Continue ▾ picked, for a continued run), after
  the context-use line when that is sent. Only sent: the chat and the saved conversation never keep it.
- **An info button on each started agent's row** (the Agents strip), under its dot: pointing at it shows the agent's
  card, and a click keeps it shown. The row itself no longer opens the card when the pointer crosses it.
- **Phases of the turn as a Flow.** In Layers, the open phases of a turn have a **List** / **Flow** switch: Flow
  draws them top to bottom as a diagram (your message, setting up, the sources that prepared your message, each
  model call with its parts summed up, the tool calls between two calls together, an agent asked as a group of its
  own phases, the answer), with zoom. It grows while the turn runs, with the phase going on outlined; the view
  picked is the one the next blocks open with.

- **The model can give a page your files.** \`browser.attach_file\` hands a page the files of the conversation (what
  you attached, as it came; the screenshots the model takes; a text file it writes) as if you had chosen them in an
  upload field, dropped them or pasted them. It asks every time, also on sites set to act without asking, with a card
  that names each file, where it comes from and where it goes; read-only sites refuse it. The files are kept per
  conversation until the browser restarts. It uses the page's own events, so a page that only takes real ones gets
  nothing, and the model is told.

### Changed
- **A search of the saved conversations shows a few words of a matching result.** When the best match of a
  conversation is a tool result, a file or a page, \`history.search\` gave the model only its reference; it now adds
  about 140 characters around what matched, so the model can tell whether the result is worth reading before it
  asks you to. In a test with a real model this roughly halved the results read to answer a question whose answer
  sat next to the match. Reading the rest of a result still asks you first.
- **For contributors: the source folders are layered, and the lint says so.** \`pnpm lint\` fails when a folder of
  \`src/\` imports code from a layer above its own (core, storage, platform, features, hosts, entry points:
  \`eslint-rules/layers.mjs\`); types are free. The few imports that did were moved down without changing what the
  extension does: the page script no longer reaches into \`recording/\`, \`skills/\`, \`templates/\` or \`tools/\`, and
  the page widget no longer into \`ui/\` (its styles and Enter key check are in \`look/\`).

### Fixed

- **The privacy policy says all of it.** It now names what a recording holds (the text sent and answered and
  WebSocket frames, not only headers) and that it lasts until the browser restarts, the text sent to a voice's
  provider and to the provider of Semantic search (also in the background), and the cookie a custom tool's header
  can carry.
- **The Settings menu scrolls by itself** when it is longer than the window: its last sections no longer come
  into view only after scrolling the whole section beside it.
- **An answer that was cut short now says so.** When the server stops an answer because the model ran out of
  output (\`finish_reason: length\`) or its content filter stepped in, or when the stream closes without the server
  saying it had finished, the chat shows a notice; before, such an answer looked complete.
- **A deleted memory item's vector is deleted too**, with Semantic search off as well: it stayed in the browser's
  database until search by meaning ran again. The vectors the session store kept for an earlier browser session go
  when the browser starts, not at the store's next use.
- **A reply cut for repeating itself stops at the server too.** The request is now given up as the reply is cut,
  and an answer left midway is cancelled, so the model does not go on generating what nobody reads.

## 0.90.0

### Added
- **Compare transcriptions (experimental)** in Settings → Voice → Dictation: each dictated chunk is also transcribed
  by a **Second model** of the same provider; where the two texts differ (after setting aside case, accents and
  punctuation, and sharing some word), the chat model composes the sentence in one short request of at most four
  seconds, kept only if made of their words. Any failure or delay of the extra steps keeps the audio model's text.
  **Test** shows both transcriptions, whether they agreed, the composed text and the time each step took. Off by
  default; a tab's audio does not use it.
- **Settings → Voice → Test shows the silence probability** the server gives the recorded audio (Whisper's
  \`no_speech_prob\`, from a second request asking for \`verbose_json\`), or why it gives none.

### Changed
- **An agent asked shows with the agents working in the background** (the side panel's chat and the chat on a page):
  \`agent.ask\` lists the agent in the strip over the message box from the moment it is asked, with its card, its
  session to open and write to, and its conversation in the history under the chat's, while the call waits for its
  answer and the chat still shows its run under the call. Once it has answered it stays listed as *done*, with its
  tab if it opened one, until you remove it. Stopping the chat's turn stops it; **Stop** on its row ends the call,
  which tells the caller you stopped it. In the Agents Panel, and for an agent asked by an asked agent, nothing changes.

### Fixed
- **Dictation no longer fills the box with one letter** when the audio model loops on a held vowel
  ("conceptoooo…"): a letter repeated more than three times in a row is cut to three.
- **A screenshot the model takes no longer shows the bubble or the chat floating on the page**: both are off the
  page while it is captured (\`browser.screenshot\`, \`devtools.screenshot\`), as with your own captures.

## 0.89.0

### Added
- **Compact now with your own instructions**: a box beside it in the context meter takes what the summary must
  keep ("the prices found and what is still pending"); with it the earlier turns are always summarized.
- **Groups of custom tools have a panel of their own** (Settings → Custom tools → Tools, **Group** *name* under the
  boxes): rename a group (its tools move with it), ungroup it, say **What it is for**, and set **Its tools on
  demand**, so the model gets one line for the group in \`tools.load\` and loads it when a task needs it, as with an
  MCP server set *On demand*. What it is for is matched along with the group's tools (Settings → Tools → Matching)
  and goes to the model only in that line (on demand, held by *Only matching*, or with tools by name).
- **The chat's history says which project a conversation is of**: its mark and name before the agent, the site and the model.
  Searching it for a project's name lists that project's conversations too, first. With projects made,
  every chat (the side panel and full screen too, not the one floating on a page) says its conversation's project
  beside the page it works on, over the box you write in, and chooses another there, or none: the conversation is
  saved with it and the model is told of it; in the Agents Panel the session moves, with the agents it started.
- **Projects in the Agents Panel**: a box per project on the panel's rail, and a dashed **+** to make one (its
  name, a letter or emoji and a colour for its box, what it is about, its memory, the agent its sessions
  start with, how many of its conversations are kept). A box picked lists
  only that project's sessions, in the list and in the overview, and a session started then is of the project,
  with what it saves in the history and the sessions its agent starts. A saved conversation moves to a project,
  or out of any, from its row (the folder button); among every session, each row carries its project's mark.
  Each project keeps its own latest conversations (10 unless changed), apart from Settings → History's count and
  days; pinned ones are never deleted. Deleting a project leaves its conversations in the history, in no project.
- **The model knows its project**: in a session of a project it is told the project's name and its description
  (a new part of the system message, *Project*, in Prompt preview).
- **Memory by project**: what a session of a project saves to memory is marked with the project (its review card
  says so). \`memory__search\`, \`memory__list\` and \`memory__read\` say each item's project, and in a project list
  its own items first. A project with **Internal memory** is given only its own items, in the system message, with
  its messages and from the memory tools; with **External memory** (the default), those of outside too. Settings →
  Memory shows each item's project and changes it.
- **Searching by project**: \`history__search\`, \`memory__search\` and \`memory__list\` take \`project\`, a project's
  name, and list only what is of it (\`history__search\` with an empty query: its latest conversations). Without
  it they list everything as before, each conversation or item saying its project, and in a session of a project
  its own come first.
- **A quieter card for an action to allow**: one line with the tool it calls, what it will do and the site, over
  **Allow**, **On this site ▾** (in this conversation, always), **Edit** when it has fields to edit, and **Deny**. **More** unfolds the fields, the comment and the
  editing; a card with something to read first (code, a diff, a long text, fields you can edit, a call confirmed every
  time) shows unfolded. An action a background agent asks to allow is answered in its row of the Agents strip, its
  details in the row's card, and is no longer a card over the message box.
- **Agents that work in the background of a chat**: in the side panel's chat and the chat on a page, an agent that
  **Can ask** gets \`agent.start\`, \`agent.wait\` and \`agent.send\` beside \`agent.ask\`. \`agent.start\` hands a task to
  another agent on a background tab of its own and returns at once, so the agent goes on with its own work instead
  of waiting. A strip over the page bar lists those started, each with how it is, its session and a
  stop, and a card when pointed at (what it waits for, how far it is, its task, and its question answered there); a click on its row opens its session in the chat itself, showing that agent's conversation under a band that names the sub-agent,
  says what it waits for and since when, and brings you back, with the strip still there and its row marked: what it writes shows as it works, what it asks you
  shows as cards, what you write goes to it, and Stop stops its turn (written to again, it goes on); what one asks you shows as a card in the chat; and once one has finished, failed or waits for you the chat
  is told between its turns (a muted line with **Open**, which unfolds to what that agent last answered) and its agent goes on by itself. Their conversations are
  saved in the history under the one that started them, and in its project if it has one (they move with it). They stop when you open another conversation or close the
  chat. The limits *Agents a conversation starts at once* and *Times the agents it started wake a conversation* now
  apply here too.

### Changed
- **Three texts sent to the model** (Prompt preview): a result left out after \`chat__compact_turn\` says the tool
  can be called again; a cut result no longer kept says what to do for an attached file; and the session store's
  part of the system message no longer says nothing is lost (the rest of a result cut for length may be gone
  once the browser restarts).
- **An MCP server's What it is for goes with its line in \`tools.load\` whenever its tools wait to be loaded**: set
  *On demand* or held by *Only matching* too, not only with tools by name.
- **An agent asked opens its tab only once it needs one**: at its first call of a tool that works on a page, not as it
  starts, so one that only asks a server or its memory opens no tab.
- **An agent may ask itself**: with *Can ask* and *Can be asked*, it is among the agents it can ask or start (another
  run of it, with a task and a tab of its own).
- **The Agents Panel's rail is always there**, with the list shown or folded: fold or show the list, New session,
  All sessions (how many need you), the projects, Settings. Dragging the divider far to the left folds the list
  too, its width kept for when it is shown again. The list loses its title bar's buttons, its big New
  session button and its Overview row; its head names what is listed, with New session and the search behind a button each.
- **The Agents Panel's list is sorted by what each session needs**: **Needs you** first (waiting for you or
  failed, each a card with its agent, what it waits for and an Answer button), then **Working**, then **Done**,
  then the history, folded as before. With projects, **All sessions** is a fold per project (its sessions and its own
  history), those of no project last: what needs you stays in its project, first and marked, and the fold's
  head says how many do (or that one works), folded or not; a fold is remembered open or folded. A row is one line, its title and when; its agent and what it does show for
  the one picked and those that need you, and in the tooltip of the rest. The filter menu is gone with it
  (Pinned, Open here, Open elsewhere).
- **The agents' tools are all \`agent.*\`**: \`agents.ask\` is now \`agent.ask\`, and the Agents Panel's \`panel.start\`,
  \`panel.wait\` and \`panel.send\` are \`agent.start\`, \`agent.wait\` and \`agent.send\`. What you had set by the old names
  is kept under the new ones: the tools switched off or hidden in Settings → Tools, their edited descriptions and
  replies, an agent's tools, and the calls of saved conversations. The one exception is an edited *Notice: an agent
  it started answered* text, which goes back to its default: that notice no longer carries the answer.
- **An agent of the Agents Panel is told that one it started has settled, not what it answered**: the notice names
  the session's row and the id of its saved conversation, and the agent gets the answer with \`agent.wait\` or reads
  the session with \`history.read\`. A session whose turn ended in an error is told as **failed**, no longer as done,
  and one stopped at its step limit as **waiting for the user**, in the notices and in \`agent.wait\`.
- **\`agent.start\` no longer tells the agent to wait**: its reply and description say to go on with its own work and
  to call \`agent.wait\` only when it can do nothing else. \`agent.wait\` takes \`any\`: true returns as soon as one of
  the sessions waited for has settled.
- **The DevTools tools have names of their own**: with Settings → Chromium DevTools on, real input and the
  any-tab screenshot are \`devtools.click\`, \`devtools.type\`, \`devtools.press_key\`, \`devtools.scroll\`,
  \`devtools.hover\`, \`devtools.drag\` and \`devtools.screenshot\`, a group of their own in Settings → Tools and the
  tools menu. The \`browser.*\` tools are no longer swapped for them: they stay on the page's own events, engine on
  or off, and the model has both and picks, so what real input cannot reach (an element inside a frame) can still
  be done the usual way. Only \`browser.wait_for\` keeps its extra \`networkIdle\`. The switch is now **Offer the
  DevTools tools**. If you had it on: \`browser.click\` and the others go back to synthetic events, and an agent
  given \`browser.*\` tools by name needs the \`devtools.*\` ones added to use real input.

### Fixed
- **A session moved to another project in the Agents Panel takes the agents it started along in full**: their saved
  conversations move too and their chats are told, where only their rows moved.
- **A compaction's summary is written from what the tools returned**: the model that summarizes gets the start of
  each tool result (2,000 characters), not a note that it was left out. A transcript too long for it loses its
  oldest part, never the summary an earlier compaction left.
- **With the session store on, a skill's instructions cut for length can be read on**: their note names
  \`session__read\` and their reference, not \`tools__read_more\`, which is not offered then.
- A model step of a page widget action offered its tools with their built-in descriptions: one you changed in
  Settings → Tools was ignored, and \`browser.watch\`'s said \`{watches}\` and \`{minutes}\` instead of the limits.
  Prompt preview and the request views showed those two placeholders as well.
- The radio buttons of Settings → Tools → On demand, and of an MCP server's Offered, shrank beside a long text.
- An agent without the history tools (or Browser with them switched off in Settings → Tools) was still told to
  use \`history__search\` and \`history__read\` whenever a saved conversation could come with a message (# mentions,
  auto-attach): it looked for them and tried the session tools instead. It is now told that such a conversation
  may come attached and that it has no tool to read more of it, and an auto-attached card no longer ends with
  how to read on.
- **A memory item written with a path no longer goes on the whole site**: when its Sites named the same host both
  alone and with a path (\`example.com\` and \`example.com/docs/*\`, as the model tends to list them in \`memory.save\`),
  the host alone won and the path was dropped without a word, so the item went on every page of the host. The path
  now wins: the item goes only on the pages it matches. An item saved that way before shows its host alone in
  Settings → Memory: write the path again there.

## 0.88.0

### Added
- Settings → History → Matching → **Also choose a card's pieces by meaning** (off; it needs Memory's Semantic
  search): a card's pieces are chosen by how close they are in meaning to your message too. Only the conversations
  your message matched are sent to the embeddings provider, when they match: what you and the model said, the calls it made, and its tool results and attached files (their
  latest 200 pieces); their vectors stay until the browser closes. **Try a message** shows the pieces each card would show.
- **Chapters in the chat.** The pin under any message of yours or answer starts a chapter there: type its title
  (it starts as the message's first words) and a divider with it goes above the message. Click the title to change it,
  × to take the chapter away. Once there is one, a button at the top right of the chat lists the chapters and brings
  the one you choose into view, in the side panel, full screen, the Agents Panel and the chat floating on a page.
  Chapters are kept with the conversation (its JSON export and import too, not the Markdown export) and only the chat shows them: nothing of them goes
  to the model. A message sent again keeps its chapter; an answer regenerated, or a message dropped after one sent
  again, takes its chapter with it. A compacted chapter stays, marked *compacted* in the list. A build without
  chapters opens the conversation as before, without them.

### Changed
- **Saved conversations read as the session reads itself.** The model reads a saved conversation by its turns, \`t1\`,
  \`t2\`…, and everything it was given from outside the model, each tool result and each file you attached, by its
  reference, \`s1\`, \`s2\`…, numbered as they were in that session; the page content attached to a message by its own,
  \`p1\`, \`p2\`…. A turn gives what you and the model said, the calls it made and, of each result, only its reference
  and length (*(its result: s7 · 12,340 characters)*), however short: a result's text reaches the model only when it
  reads that reference and you allow it, or as the short excerpt an auto-attached card shows.
  - \`history.read\` takes \`turn\` (\`t4\`) to read from that turn and \`to\` up to another, or \`ref\` (\`s7\`) to read one
    result, file or page (\`p2\`), whole or the parts \`part\` to \`to_part\`. Reading a reference asks you first, as \`full: true\` did;
    turns never ask. \`full\` is gone. A result that was cut for length is read up to its cut: the rest was kept only for
    its own session.
  - \`history.search\` shows each conversation's best matching piece, as a card line (*[t4] Assistant: …*; a result only
    by its reference, without its text), instead of the words around the first match, and its number of turns; the
    list goes in the untrusted block of saved conversations.
  - A \`#conversation\` mention and **Attach as** *The whole conversation* attach it by its turns too, with each result by
    its reference.
- **Saved conversations auto-attached as cards.** Settings → History → Matching → Auto-attach now sends each saved
  conversation your message matches as a short card: its title, its id, its date, its number of turns and the match,
  with the one to three pieces that match best, each cut around what matches and named by its turn (*[t4] User: …*);
  a result shows by its reference after the call that made it (*[t4] s7 · browser__read · 12,340 characters: …*). A
  last line says how to read on with \`history.read\`. About a thousand characters instead of up to 6,000 from the
  conversation's start, which might not even hold what matched. **Attach as** keeps the whole conversation as a
  choice (*The whole conversation, cut to its limit*). Those who had auto-attach on get cards from now on.
- **A lighter first request** (about 200 tokens less): \`tools.load\` says once that a group's skills are loaded with
  \`skills.load\` before its tools, each group naming its skills at the end of its line, instead of the whole sentence
  on every group; and the \`tabId\` parameter of the browser tools is described in fewer words. The system prompt's
  rule on saved conversations says they read by turns and references, and that reading a reference asks the user.
- **The session tools have a group of their own.** \`session.search\`, \`session.read\` and \`session.count\` are listed
  under **Session (kept for this conversation)** in the chat's tools menu and in Settings → Tools, no longer among the
  browser's.

### Fixed
- **Phases of the turn set to Collapsed stay folded while the turn runs.** They used to open until the turn ended.
  The folded line names the phase going on; a click still opens it. And a conversation no longer opens with a
  turn's phases unfolded because another conversation's were.

## 0.87.0

### Added
- **Tools by name.** Settings → Tools → On demand is now a choice: Off, the tools that create things (the default, as
  before), or **every tool but the core ones, by name**: the tools the prompt relies on go in full, every other tool
  the agent is offered is listed by name only, under its group (an MCP server with its *What it is for*), and the
  model loads one or several by name, the best ones for a few words, or whole groups, with \`tools.load\`. Loaded tools
  go after \`tools.load\`, in the order they were loaded, so that what goes before them stays the same. A fourth choice,
  **through tools.call**, gives each definition in \`tools.load\`'s reply and runs the tool through \`tools.call\`: the
  tools offered never change, and the prompt cache never breaks for it. The tab says about how many tokens of tools
  each choice sends; on the default tool set, by name sends about a third less.
- **Memory items on a path of a site.** An item's sites take a host with a path as well as a host alone:
  \`tracker.example.com/browse/ABC-*\` goes only on that host's pages whose path matches, checked with each message, so
  a page that changes its path without loading again is followed. The whole path must match, \`*\` stands for any
  characters, case is ignored, a final \`/*\` also takes the folder itself, and the query and the \`#\` part count only
  when written (\`example.com/search?type=flights*\`, \`example.com/#/issues/*\`). The editor, the lists, \`memory.save\`
  and \`memory.list\`, export and import all carry the path. A build without it reads the item as linked to the whole
  host.
- **Session store: by meaning too.** Settings → Auto-inject → Session store → **Also match by meaning** (off; it needs
  Memory's Semantic search) matches the parts of references to your message by meaning as well as by words, and
  \`session.search\` finds by meaning too. The parts are embedded in the background, once, when their reference starts
  to go or is about to; their vectors stay in a database of their own until the browser closes (older builds never
  open it). Parts only their meaning brings come in a block that says so, and the pill marks them *by meaning*.
  Between the model's steps, by words only; the ✨ menu's **Match by meaning** leaves it out of one conversation.
- Settings → Appearance → Layers → **Phases of the turn**: the phases Layers lists under your message stay folded
  into one line (the default), start open, or are not shown at all (the waiting line then says only the phase going
  on).

### Changed
- **The Agents Panel is the chat full screen, with every session beside it.** On the left the sessions at work, those
  that need you first, and under them the rest of the history, folded, pinned first and then by day; searchable, with
  a filter button (agents an agent started hang under it, running watches under their conversation, and a mark says
  when one is open in another chat); the whole list folds to a narrow rail. Beside it, the chat of the one shown. With
  none shown, an overview has a card for each session at work, those that need you first.
- **+ New session** opens an empty chat at once on a free tab, with the agents to start with as cards: no dialog. The
  tab is changed in the chat's page bar, where the tabs of other sessions show as *another session's*. A saved
  conversation goes on just by clicking it; one open in another chat shows to read only.
- The toolbar popup's **Full screen** and the side panel's **Agents Panel** button open it; the side panel's **Open in
  a tab** is gone. Where the chat can be neither in the side panel nor on the page (Firefox's windows with no
  sidebar), it still opens alone, full screen, as before.
- A session whose last turn ended in an error says **Failed**.

## 0.86.0

### Added
- **Session store: the parts that match come on their own.** With the session store on, Settings → Auto-inject →
  Session store → **Attach what matches** (on with the store) attaches, with your message and after each of the
  model's steps, the parts of references that match what you wrote, what the model wrote or the arguments of its
  calls (each matched on its own): at most 3 per request at a 50% match by default, as excerpts in untrusted blocks
  that \`session.read\` reads whole. Never what the request already carries, nor the same part twice in a turn, nor a
  result a later identical call replaced; left out after as many requests as the references. The chat shows them as
  a pill, the ✨ menu leaves them out of one conversation, and their texts are in Options → Prompt preview.
- **With the session store on, a summary no longer hides what came before it.** After the summary the model gets one
  line per reference that stayed behind it (the latest 30; earlier ones in one line), and the turns the summary
  replaced are kept as \`t1\`, \`t2\`…: \`session.search\` also finds text in what you and the model said in them, and
  \`session.read\` reads one (what was said, the calls made, and each result as its reference). The chat's view of a
  request shows it as **Kept behind the summary**; its texts are in Options → Prompt preview.
- The model is told how much of its context window it has used: a line at the end of each request,
  *[Context used: 45,210 of 128,000 tokens (35%).]*, and from 70% on a warning to compact. Only sent: the chat and
  the saved conversation never keep it, and what goes before it stays the same for the server's prompt cache. Never
  on a window that is only Settings → Compaction's guess for an unknown one. **Settings → Compaction → When → Tell
  the model its context use**: Off, Always (the default) or Past a threshold, and the threshold (30 to 99).
- \`chat.compact_turn\`: the model compacts its own turn in the middle of a long task. It writes a summary of what it
  still needs; from the next request on, the turn's earlier tool results go to it as notes (with the session store
  on, as their references, which \`session.read\` reads again) and the summary stays,
  also in later turns (compaction of earlier turns keeps that summary). When you ask for it, what you write goes to
  the model with the summary. The error of a call that failed stays whole, and a read made again after the
  compaction is not taken for a repeated call. The chat and the saved conversation keep the results whole.

### Changed
- **Custom tools, by group**: Settings → Custom tools → Tools shows a box per group over the list (its tools, how many
  are on, and their kinds), the tools of the one picked listed under it; another box swaps the list in place. The
  filters dim the groups with no match and count the matches on each box; while selecting tools to export, each box
  says how many of its tools are ticked. With a single group, the list as before.
- The session tools (\`session.search\`, \`session.read\`, \`session.count\`) are listed in Settings → Tools and in the
  chat's tools menu, each with its switch; while the session store is off they say "needs Session store". With
  \`session.read\` switched off nothing goes as a reference: results go whole, as with the store off, and the other
  two say "needs session.read". The chat's tools menu and the views of a request (the chat's technical view, its
  JSON, Prompt preview) list the tools as the request sends them: the session tools only while the store is on for
  that conversation (not left out from the ✨ menu, \`session.read\` on), \`tools.read_more\` otherwise.
- When the model reads a turn a summary replaced (\`session.read\` on \`t1\`…), a \`chat.compact_turn\` call in it shows
  its summary whole on the lines after it, instead of cut to 60 characters like other arguments.
- **Importing custom tools**: a script that calls a tool there is not (its \`uses\`) is left out, saying which, as
  when the model saves one; the import's list shows, under each script, the tools it calls and the site it sends
  requests to, before you switch it on.
- In the chat's ✨ menu, what Settings has switched off is no longer a greyed checkbox: its row opens the page of
  Settings that switches it on.

### Fixed
- Importing a custom script that calls tools (its \`uses\`) left it out, saying it had no site: the import dropped
  the tools it calls. It now keeps them, so such a script exported from Settings comes back as it was.
- **A call that failed keeps its arguments through a compaction** (up to 6,000 characters, until a later call to the
  same tool works; 12,000 in all, the latest failed calls first): the model saw its own failed call as "arguments left out" beside "Missing required argument(s)",
  took it that the call had arrived empty, and sent the same thing again.
- "Missing required argument(s)" also says which arguments the call came with (*Missing arguments: what came* in
  Prompt preview), so arguments sent under another name or one level down are seen at once.
- **In an installed app's window (a PWA), which has no side panel**: a click on the bubble did nothing unless the
  settings had the chat float; it now opens the chat floating there. The toolbar popup works on that window's own
  tab (its Panel tile is off there), and a site mention and "+ New agent" see the installed apps' tabs too. A
  screenshot, a stopped recording and a tab's audio reach the chat from such a window: the chat floating on the
  page, or full screen in a tab where the page shows no widget.
- In such a window, the panel's shortcut (**Alt+Shift+A**) and a click on a notification (a chat that waits, a
  watch that ended) did nothing visible: they now open the chat floating on the page, or full screen in a tab.
  With the pin off, opening the chat from such a window no longer marks its tab as having a side panel of its own.
- In such a window, on a page that lets nothing run in a frame (the floating chat's box says *This page does not let
  the chat float on it*), a screenshot, a stopped recording and a tab's audio went to a floating chat that could not
  open there, and were lost. They now open the chat full screen in a tab. A tab moved from an installed app's window
  to a normal one no longer keeps sending them to the page instead of the side panel.
- **Security, with the session store on**: in a turn a summary replaced (\`t1\`, \`t2\`…), a short tool result was read
  back by \`session.read\` and found by \`session.search\` outside its untrusted block, as a line of the conversation, so
  a page or a server could write a line that passed for one of yours (\`User: …\`). Each such result now goes in an
  untrusted block of its own, also when a part read or found cuts it, on one line (its line breaks shown as ⏎); what
  you and the model said stays the conversation's own.

## 0.85.1

### Changed
- **The same read, with the same result, again and again**: a call that only reads and gives back exactly the same
  result it gave earlier in the turn (same tool, same arguments), with no action that worked in between, now tells the
  model so after its result; a third such call is not run, and a fourth lets the model call no tool, as for a call that
  keeps failing. Other arguments are another call; an action (a click, typing, opening a page, a save) starts the count
  again, and so does a result the model was sent shortened. Actions themselves are never counted, nor \`panel.wait\`.
  Two new texts in Prompt preview: *Same result again* and *Repeated call not run*.

## 0.85.0

### Added
- **Session store** (Settings → Auto-inject, off by default): a tool's result, a file, a PDF, a tab's audio or a
  recording you attached goes whole to the model for a number of requests (2, 1 to 15), then only as a one-line
  reference (\`[s3 · web__read(url="…") · 8,140 characters · kept for this session: …]\`) that never changes once sent.
  The model gets it back with three tools that take the place of \`tools.read_more\`: \`session.read\` (whole or by
  parts), \`session.search\` (the best matching parts of everything kept) and \`session.count\` (how many lines or
  elements of one reference contain a text, counted exactly). A result cut for length points at \`session.read\`; one in
  the turns a compaction trims goes as its reference instead of a note that it was left out; the system prompt has a
  part of its own, **Session store**. Texts shorter than 400 characters (100 to 20,000) always go whole. The chat keeps
  everything whole and shows a small \`s3\` badge on what now goes as a reference; the ✨ menu leaves it out of one
  conversation. The kept rests of cut results go from 20 to 200 per conversation.
- **Editing a call's arguments before allowing it**: on the approval card of a tool of an MCP server, of a page
  (WebMCP) or of a custom script, **✎** beside an argument edits that argument alone: a text, a choice among its
  options, a yes/no, a number, a list one per line, an object as JSON. What you changed is marked **edited** with the
  model's value under it and **Undo**; a value that is not valid keeps **Allow** off. The model is told which
  arguments you changed, each as a line diff. The page widget's card edits the simple ones.

### Changed
- The model is told its plan (\`user.plan\`) can go in the same step as the tool calls that begin the work, and
  each update with the calls that follow, instead of before any other tool: a step need not go on the plan alone.

### Fixed
- The chat floating on a page whose server sandboxes it (an API's answer shown as a page) stayed blank: nothing
  runs in a frame there. Its box now says so, with a button that opens the side panel, and the bubble's chat
  button opens the chat in the side panel on that page from then on.

## 0.81.4

### Changed
- The tools that create things load a group per kind of thing: \`tools.load\` offers \`create-skills\`,
  \`create-templates\`, \`create-tools\`, \`create-actions\` and \`create-agents\` instead of one group with the twelve
  tools, each with the skills that guide it. Saving a page widget action loads its two tools, so the requests that
  follow carry far fewer tool definitions. A conversation that loaded the one group before has them all loaded.

### Fixed
- A page left open while the extension is reloaded or updated no longer fills the extension's card with
  *Uncaught Error: Extension context invalidated* from the page widget: its script, cut off from the extension,
  now stops quietly. An action you run there still says the extension may have been reloaded.

## 0.81.3

### Added
- A step's reads that touch no page run at once: the calls next to each other that only read an MCP server, the
  web search, the saved conversations, memory or bookmarks no longer wait for each other. Every other call still runs
  alone, in the model's order, and the results reach the model in the order it called them. The system prompt says so
  in a part of its own, **Reads at once** (Options → Prompt preview), sent while an MCP server, the history or
  memory is on.
- \`tools.read_more\` takes \`find\`: the places of a cut result that contain a text, in any case, each with the
  character it is at and what is around it, so the model goes to what it looks for instead of reading part by part.

### Changed
- What was cut of a tool result or an attached file is kept across a restart of the extension's service worker (in
  the browser's session storage: in memory, never on disk), so \`tools.read_more\` still reads on after the browser
  put it to sleep. Not after the browser closes.

## 0.81.2

### Added
- **Continue ▾** at the step limit: when a turn stops after 15 rounds of tool calls, the arrow next to **Continue**
  lists 15, 20, 25 and 30; the number picked is how many rounds the continued run may make, for that run only. The
  next message has the default again. Keyboard: Enter or Space opens the list, ↑ ↓ move, Escape closes it.
- An answer read aloud sends the conversation's id too: its 🔊, answers read on their own and \`speech.say\` in a turn
  fill \`{{conversationId}}\` in the provider's **Extra headers**, as the chat's requests do. A page's selection read
  aloud and a tab's audio belong to no conversation and leave it out.

## 0.81.1

### Fixed
- A path into an answer takes an index written \`[n]\` too (\`items[0].title\`, as well as \`items.0.title\`): a step's
  or an HTTP tool's **extract** written that way found nothing and left the boxes empty, with no error.
- An agent held to its sites reads a saved page widget action or custom tool from any page (\`actions.read\`,
  \`custom_tools.read\`): they read a saved definition, no page, yet were refused on a page that is not one of its sites.
- Importing page widget actions keeps their steps, their badge and whether their card goes on in the chat: an action
  with steps was left out of the import, its box impossible to tick, also one exported by Teseo itself.

## 0.81.0

### Added
- \`{{conversationId}}\` in a provider's **Extra headers** and **Extra request body**: each model request puts there
  the id of the conversation it belongs to, for servers that route their prompt cache by it or group a
  conversation in their logs (\`prompt_cache_key\`, \`x-grok-conv-id\`, \`session_id\`…). The id is random, one per
  conversation, the same for all its turns; agents it asks and its compaction send the same, and so do the
  provider's other requests made for it with its Extra headers (embeddings for your message, dictation). Nothing
  is sent unless you write it, and a request of no conversation (Test connection, the model list) leaves it out.
- \`{{conversationId}}\` in an MCP server's headers too: sent with each tool call made in a conversation, left out
  when connecting. A server on its provider's own site (a gateway's) also gets the provider's Extra headers.
- A script tool can wait: \`sleep(seconds)\` in its code, to start a job on an API, then check it every few seconds
  until it is ready, all in one call. Sleeping counts toward the script's time, not as running on without waiting.
- A script tool can have a time limit of its own (**Time limit**, under **The script** in its editor), in place of
  the one in Settings → Limits for that tool only; empty, it takes Settings' as before. It goes with the tool when
  exported or shared, and stays when the model saves the tool again.
- **Requests of a script tool** in Settings → Limits: how many requests a script may make in one call, 50 as
  before, up to 1,000 (it was fixed at 50).

### Changed
- **Time of a script tool** in Settings → Limits goes up to 1,800 seconds (it was 300), for a job that takes a
  while; it is still 30 seconds unless you change it.

### Fixed
- A script's editor says how long it may really run (its own time limit, or the one in Settings → Limits), not a
  fixed 30 seconds.

## 0.80.0

### Added
- The model knows the date and time: each message you send ends with when you wrote it (day of the week, date,
  time and time zone), which the chat does not show, and the system message says what it is. It is written once,
  so later requests send it the same and the provider's prompt cache keeps working; the model can also tell how
  much time passed between your messages. A task one agent gives another ends with it too. Choose what is sent,
  and the time zone (the browser's or one from the list), in the new **Date & time** tab of Settings → About you;
  everything off sends nothing.

## 0.79.1

### Fixed
- The action editor's tool list no longer drops your custom tools without a word when the action runs on page
  load: those that change things stay in the list, greyed out, saying why (one that only reads says so in its
  editor, *only reads*). The list is also grouped: the built-in tools and the servers' first, your custom tools
  last, under their sections.

## 0.79.0

### Added
- \`@agent\` mentions in the message box: \`@\` lists the agents the chat's agent may ask (name and description),
  filtered as you type; the one you pick is asked for that message (the model is told you named it, and the tool
  that asks agents is offered even if it is off). An email address is not a mention. Switch them off in
  Settings → Auto-inject → Mentions; the text the model gets is in Settings → Agents.

### Changed
- The toolbar popup: **Agents Panel** is now a button at the top, beside ⚙ Settings, instead of a row of its own
  at the bottom.

## 0.78.1

### Fixed
- The chat no longer scrolls as a whole: at times, in the side panel, all of it (its top bar included) went up
  out of sight and left an empty space under the message box, until the panel was reloaded. Only the list of
  messages scrolls.

## 0.78.0

### Changed
- The Chrome Web Store version now has the DevTools engine (real clicks, keys and typing, hover, drag, screenshots
  of any tab), off until you turn it on in Settings → Chromium DevTools. It asks for the browser's debugger
  permission, which the browser does not let an extension ask for later: on updating, Chrome asks you to accept it
  and keeps the extension off until you do. It still leaves out the sources of custom tools.

## 0.77.1

### Fixed
- The model can put a custom tool in a group when it creates or changes one (\`custom_tools.save\` and
  \`custom_tools.edit\` take \`group\`), move it to another and take it out; the card you review shows the group.
  Before, only Settings could.

## 0.77.0

### Added
- Each release carries the Firefox trial build, \`teseo-browser-agent-X.Y.Z-firefox.zip\` (unsigned: Firefox loads
  it only as a temporary add-on), and the sources it is built from, \`teseo-browser-agent-X.Y.Z-firefox-sources.zip\`,
  as addons.mozilla.org asks for bundled code. \`pnpm zip:firefox\` makes both; the sources zip holds only the files
  git tracks. Firefox is still not supported.

### Changed
- The Firefox trial build never checks for a new version: whether Mozilla will update it is not decided yet.
- The Firefox trial build follows Mozilla's add-on policies: it leaves out the sources of custom tools (tools kept
  in sync with a file at a URL; importing from a file or a URL once stays), and says so with a notice of its own; it
  never runs in private windows; and the data Firefox asks you to accept at install now also names authentication
  information (your keys and sign-ins, each sent only to its own service), bookmarks and your voice when you
  dictate. The privacy policy says what differs in Firefox.

### Fixed
- The Firefox trial build no longer logs an error in the browser console every time the chat or the toolbar popup
  looks for the window you are using, and if the last window you used was a pop-up, it now takes your last
  normal window, as in Chrome.

## 0.76.0

### Added
- The downloadable version tells you when a newer version is out. The first time you open the toolbar popup
  after the browser starts, it asks GitHub for the latest release (one request, carrying nothing of yours). If
  there is a newer one, the popup shows its number and a link to the releases until you close it with × (a later
  release shows it again), and Settings → About says your version is out of date until you update. Turn it off
  in Settings → About → Check for a new version. The Chrome Web Store version, which the store updates, never
  checks.

## 0.75.3

### Changed
- The Chrome Web Store version leaves out the sources of custom tools (tools kept in sync with a file at a
  URL): the store does not let an extension keep code in sync with a server. Importing from a file or a URL
  stays. The downloadable version keeps sources.

### Fixed
- Tool matching by words: a best match that reached the match needed only once rounded (39.9% shown as 40%)
  held every group instead of offering it.

## 0.75.2

### Fixed
- A message sent after the chat sat idle a while no longer waits on "…" for good where the side panel lives in a
  tab (Vivaldi): the chat opens a new connection to the worker when the old one went quiet, sends a message the
  worker did not answer once more, and then says so.

## 0.75.1

### Fixed
- An agent held to its sites reads its memory from any page: memory__read, memory__search and memory__list touch
  no site, so they no longer refuse "the agent may not use this page" in a full-tab chat or on a page not among
  the agent's sites. Saving and deleting are confirmed every time, as before.

## 0.75.0

### Added
- The phases of a turn, as they happen: while the agent works, the chat names the step going on instead of "…",
  and Layers lists them all with how long each took (starting the agent, listing the tools, what was attached to
  your message and by which source, each model call with its wait for the first token, reasoning and answer, each
  tool call, a confirmation waited for, an agent asked). They stay in your message once the turn ends.
- Tool matching (**Settings → Tools → Matching**): which tool groups go with a message. *All tools* (the default, as
  before), *Recommended* (every tool, and the groups your message matches named with it) or *Only matching* (only
  those; the others listed in \`tools.load\`, for the model to load when needed). Web, history, bookmarks, each custom
  tools section and each MCP server are matched, a group by its best tool; each MCP server can have its own choice.
- How a tool matches: by words and, with Memory's Semantic search, by meaning (in any language), judged against all
  the other tools for the message, not by a fixed percentage. When nothing stands out, *Only matching* offers rather
  than holds. How many groups it holds by meaning: *Offer more* (the default), *Balanced* or *Hold more*. Without an
  embeddings model it matches by words, which works in the language of the tools' descriptions; the tab and the pill
  say so. The tools are indexed in the background, and the tab shows how far.
- A group whose tool was used stays offered for the conversation; one offered only because nothing stood out does
  not. Each MCP server can have a **What it is for** of its own, in your words, matched with its tools.
- A 🔧 pill under your message says what tool matching did; the phases of a turn show it as *Matching the tools*.

### Changed
- An MCP server's **Its tools on demand** switch is now **Offered**, in its panel and its editor: *Same as Tools →
  Matching* (the default), *Always offered*, *Recommended when it matches*, *Only when it matches* or *On demand*.
- An MCP server that was not reached is no longer said in the chat with every message: the MCP button marks it, and
  a notice says why only when the model calls one of its tools.

### Fixed
- Messages no longer wait up to 15 seconds, again and again, for an MCP server that does not answer: the servers are
  connected as a conversation starts, before its first message, and a message goes without the tools of one that is
  not in yet. A server that failed is tried again when a new conversation starts.
- Auto-attach of memory, bookmarks and saved conversations no longer finds a full match in a message that shares one
  word with an item: the message's words no item has count against the match too (each as half a rare word). The
  model's own searches and the search boxes still find by any word.

## 0.74.0

### Added
- Agents hand each other work as a brief: \`agents.ask\` and \`panel.start\` take, besides the task, what is already
  known, what not to do, when it is done and what to send back, each optional; the asked agent gets them in sections
  and ends its answer with what it did and what it could not do or verify, and the caller is told how many tool
  calls it made and how many failed.
- The chat floating on a page has 🎤 dictation, on any site, even one that keeps the microphone from its frames: it
  records with the microphone allowed to the extension, and stops when the chat is folded or closed, or the page goes.

### Changed
- While dictating, the message box is framed in red with a strip inside it: the time, the sound's waves, the words
  just transcribed and **Stop**; *Finishing dictation…* in amber once stopped, instead of the dashed border.
- Firefox has no chat floating on the page, as it has no Speak: the popup's **Page** tile, **Settings → Appearance
  → Popup** and **Settings → Bubble → Opening the chat** show it greyed with the **unavailable** mark, and Settings →
  About lists it. There the bubble, its actions that open the chat, a card's **Open in the chat** and **Alt+Shift+F**
  open the chat full screen in a tab, with the action's message or the card's conversation.

### Fixed
- In Vivaldi, the chat floating on a page showed "… refused to connect": its frame is now a page of its own, loaded
  from the extension's fixed address, and shows the chat only in the bubble's frame, with a one-time ticket from it.
  A page that frames or opens that page by itself gets an empty document; every other page of Teseo stays out of a
  web page's reach, as before. A page can now tell that Teseo is installed, as with most extensions.
- In Firefox, connecting to an MCP server failed before any request ("Invalid domain … for
  declarativeNetRequest.updateSessionRules"): the rule that takes the Origin header out of the extension's own
  requests named the extension by its id, which in Firefox is not a domain.
- Where the browser cannot read aloud (Firefox), pages no longer get Speak's buttons, which could only fail with
  "Not read aloud": the speaker beside a selection (its actions still show), the one on an action's text boxes,
  and an action's answers read on their own.
- In Firefox, the chat floating on a page no longer opens only to fail with "can't access property
  "onActivated", … tabs is undefined": Firefox gives an extension page framed by a web page none of the APIs the
  chat needs.
- After the extension was reloaded or updated, the bubble on a page already open stayed there dead, kept the new
  one from starting, and its chat showed "… refused to connect", until the page was reloaded: the old copy failed
  while leaving. It now always leaves the page to the new one.

## 0.73.0

### Added
- Each version of Teseo now says what it leaves out, the same way everywhere, with one sentence per reason:
  the browser has no API for it (with a link to its docs page), or the Chrome Web Store version leaves it out
  (with a link to the downloadable version).
  - A section your version lacks stays in the Settings menu with an **unavailable** mark, and says what it
    does, why it is not here and where to get it.
  - A single control shows greyed with the same mark, and the reason under it: an agent's voice, the
    **Tab's audio** row in Settings → Appearance → Popup, and \`browser.hover\`, \`browser.drag\` and \`speech.say\`
    in Settings → Tools.
  - Tools your version lacks are never offered to the model; one that calls them anyway is told the tool is
    not in this version, not that it is unknown.
- **Settings → About**: the version, links to the docs, releases and issues, and what this version leaves out,
  or that it has every feature.

### Changed
- In Firefox, **Settings → Speak** stays in the menu with its notice instead of vanishing. Where the browser
  cannot capture a tab's audio, the popup shows that line greyed instead of leaving it out, and
  Settings → Voice no longer names it outside its own tab.
- Every link out of the extension comes from one place: the repository in \`package.json\`, or \`TESEO_REPO_URL\`
  at build time. Releases link to the latest; the docs, to the installed version's tag in a release built in
  that same repository, else to the default branch. The Chromium DevTools section no longer links to an old
  repository.

## 0.72.0

### Added
- A pinned conversation for the floating chat: 📌 on its bar keeps that conversation in the floating chat of every
  tab, the pin shown on in each, until it is unpinned (or the browser closes; not in incognito windows). Each message
  carries the page of the tab it is written from; each tab answers with its site's agent (else the agent it last
  talked to), chosen for that tab only. One tab runs a turn at a time: the others say where it runs and send nothing,
  and each shows the turns sent elsewhere once shown again; a chat never saves over turns another one saved since.
  Unpinned, each tab goes back to its own conversation; a pinned conversation deleted from the history, or moved to
  the side panel, unpins itself.
- Page widget actions beside the selected text: tick **Show beside selected text** in an action's editor (actions on a
  click that take a text or the selection) and, when you select text on its sites, the selection's 🔊 becomes a small
  toolbar with its icon (up to four, the rest behind **…**). It runs with the selection and its card, the same as the
  bubble's, opens under the toolbar next to the selection, inside the window; Esc, ✕, or a new selection closes it.
  Saved actions without the field show as before, and builds before this one ignore it.
- Settings → Providers → Models in the picker: tick the models you use, from the server's list (↻ Refresh from
  provider asks again) or typed. The chat's model picker then lists only those, the default model and the one in
  use; Show all lists the rest, and the filter looks through all of them. With none ticked it lists them all, as
  before. Exported providers keep them.
- The model picker lists the last five models picked, from any provider, first under Recent.
- The model fields of agents, page widget actions and compaction suggest the provider's default and ticked models.
- Settings → Voice tunes speech-to-text. **Vocabulary** (names, acronyms, terms; up to 300 characters) goes as the
  model's \`prompt\`, ahead of the last words dictated, and alone with a tab's audio. **Temperature** is sent only when
  set. **Silence level** (the loudest sound under which a chunk is not sent) and **Stop after silence** (seconds, 0:
  never) replace the fixed 0.01 and one minute. A tab's audio has its own **Language** (empty: detected, as before).
  **Test** records five seconds from the microphone, sends them with dictation's settings or a tab's audio's and
  shows the text, or the server's refusal as it said it, and the loudest level heard. Saved settings without them
  work as before, and builds before this one ignore them.

### Changed
- Settings → Custom tools: the editor leads you through a tool step by step, in the order it is made, the name and
  description for the model last. Each step folds to one line with ✓ and Change once done, keeping what was typed or
  tried in it; problems show beside their field once you have been through its step, and the side card counts what
  is left, with links to the steps. A new HTTP request can be filled from a pasted URL or curl command, or start from
  an example; what looks like a key is kept out of the URL and body the model reads (headers stay yours, keys in the
  query or body become saved values, user:password@ an Authorization header, cookies are left out). The values found
  in the request are each fixed, filled by the model (the description asked right there) or a saved value. Try it is
  a step: status, time and size, and the keys clicked in the JSON answer build Answer cut to, with how much smaller
  it gets. Inputs insert themselves into URLs, bodies and templates by a click; a name is suggested; an empty script
  offers Insert example; another kind or a pasted request over one being written asks first. Tools saved before open
  and save as they were.
- Settings → Actions: an action's editor is a guide, like the custom tool editor. It starts with what the action is for
  (answer about the selection, look it up with a tool, open the chat, check each page as it loads, several steps),
  each with an example, or a ready example that fills it; then one step at a time, with only what that kind uses:
  where it shows, what it takes, values from the page (optional), what it runs (chips insert \`{input}\` and the page's
  values), how the answer shows, Try it, and last its name and icon, with one suggested. Steps done fold to a line;
  the model, a tool before the prompt, reading aloud, the badge and the chat buttons fold until opened. Problems show
  beside their fields once a step was gone through, and the Checks card counts what is left. Actions saved before
  open folded, as the kind they are, and save unchanged. Choosing another kind or an example asks first, naming what
  it would clear, and keeps the steps that still apply done. An action on page load gets a badge with **Make it
  steps**; one with steps on page load now offers only tools that read, to each step too.
- The chat's context meter shows what the context is made of: the last request split into what every call sends
  again (the tool definitions, by group and by tool, and the system prompt) and what grows with the conversation
  (page blocks, tool results, messages and answers, site skills, images), with what each part changed since the
  call before. A small chart follows the input of every call, with the compactions marked, the first request and the
  last change. Links go to Settings → Tools, Limits and Compaction, and Compact now says how much trimming would
  take out. The session's totals add the reasoning tokens and, when the server reports them, the cached input
  tokens. The table by origin is folded under By origin.
- Smaller requests. While the tools that create things are on demand (Settings → Tools, on by default), Browser's
  system prompt no longer lists the skills that guide them; \`tools.load\` names them with the group and once it is
  loaded (new text \`tools.load_skills\`). Until then \`templates.run\` runs saved templates only (its own description,
  \`tools.templates_run_saved\`); a draft given anyway is refused saying to load the group (\`tools.load_first\`).
- Lower defaults: Page block 1,500 tokens (was 2,000), Tool result 8,000 characters (was 12,000), Page text
  7,000 characters (was 10,000), and 2 latest results sent whole during a turn (was 3), besides every result of
  the latest step (parallel calls) and the latest skill and reference read. A request near the window's end keeps
  only the latest one whole, besides those. Values you set in Settings → Limits or Compaction are kept.
- Shorter descriptions for \`memory.save\`, \`browser.wait_for\`, \`browser.watch\` and every browser tool's \`tabId\`.

## 0.71.1

### Added
- An action chooses how its boxes of text are read aloud (its editor → Reading aloud): the voice, its agent's or one
  of your profiles, and when, on a click of 🔊 (as before) or on their own as its card shows them. An answer written
  into one box is read as it streams; boxes wait their turn, and closing the card drops those not read yet.
- The chat can read each answer aloud on its own, as it is written, from its first piece: Settings → Speak →
  Reading → Answers read on their own, separately for the floating chat on a page, the side panel, and the Agents
  Panel (the chat shown, or every chat one after another). A reading on its own waits for the one in progress.

### Changed
- The plan reminder counts the model's tool calls instead of rounds: every 8 calls without showing the plan
  again, and every 20 in the turn even when it kept updating it. Both are in Settings → Limits (the second, 0: off).
  Its text (\`plan.reminder\`) asks the model to check its next steps still follow the plan.

## 0.71.0

### Added
- Page widget actions can read the page's main text as Markdown with \`{{page}}\`, as a value from the page or in a
  read step, up to its own limit (Settings → Limits → Page text for a page widget action, also in Settings →
  Actions). Site skills take it too, and Try picks a tab for an action that reads it.
- A speaker on each text box of an action's card reads it with Speak, in the voice of the action's agent, with
  Stop while it reads. Settings → Speak → Reading → Button on action boxes.
- Without a voice profile, Speak reads with the system's voice (Settings → Speak → Reading → System voice). This
  adds the \`tts\` permission.

### Changed
- The guide tells that each value a page widget action reads from the page is cut at 1,000 characters, and that
  \`browser.get_page_text\` can be an action's tool.

### Fixed
- In Vivaldi, the side panel no longer closes on its own when a message is sent while the background was asleep,
  when a shortcut wakes it, or when the pin is turned on.
- The background keeps a short trace of the side panel's opens and states, for when it closes unasked
  (\`chrome.storage.session.get('panelTrace')\` in the service worker's console).

## 0.70.0

### Added
- Speak: text read aloud by a text-to-speech model of one of your providers (\`/audio/speech\`). Settings → Audio →
  Speak holds voice profiles (provider, model, voice, speed), each with Test, and the sizes of the pieces read, the
  reading rules of a language (Spanish so far) and your own pronunciations. Read a selection with a shortcut, with
  the speaker beside the text you select or beside the selection chip; read an answer with the speaker under it.
  A pill on the page and a line in the popup show the reading and stop it; it goes on when you change tab or close
  the side panel.
- A voice profile can have its own reading rules (none, or a language); one without them follows Speak's
  "Default reading rules".
- Voice profiles export and import on their own from Settings → Speak, to a file or the clipboard, without keys.
  An import adds each profile or replaces the one of its name, and leaves the default as it is; a profile whose
  provider is not among yours comes in without one, marked. The paste box also takes a \`Name=voice@speed\` list.
- Agents can have a voice profile each, and a switch that lets an agent read aloud on its own (\`speech.say\`, off
  by default).
- Settings → Display chooses what the chat shows on each tool call and under the answer; Settings → Alerts, how
  the agent tells you it waits for you while the chat is out of view (silent, the badge, or a notification);
  Settings → Bubble → Actions, the shape, layout, labels and size of the bubble's actions.
- Settings → Export and import: one file with the parts you choose.
- Agents Panel (was "Agents at work"): its rows come back when you reopen it, and an agent of a row can start
  others, wait for them and tell them more (\`panel.start\`, \`panel.wait\`, \`panel.send\`).
- The popup says when the tab's site is not enabled, with Enable it.
- Firefox build (trial): the sidebar as the side panel; no tab audio, DevTools engine or Speak there.
- Settings → Limits: how long a model request may wait to start or stay silent, and how much text Speak reads at
  a time.

### Changed
- Custom tools' scripts run in QuickJS (WebAssembly): no sandbox page and no \`unsafe-eval\`. An endless loop is cut.
- The conversation is saved as the turn goes: closing the panel mid-turn keeps what was done, marked as stopped.
- History search ranks from a small search document kept with each conversation instead of reading them all; a
  query with a quoted phrase still reads them in full. Only the best 20 matches show a snippet.
- The bubble hidden on a site leaves nothing of it running there (no action on page load, no listener) until you
  call it back with its shortcut, Settings → Bubble, or by floating the chat there.
- The bubble's actions are square and large unless you set them otherwise.
- HTTP custom tools, a script's \`request()\` and tool sources follow no redirect; the error says so.
- \`web.read\` redirected to another site reads it only under that site's policy. A site's "auto" policy does not
  apply on its plain http pages, except on this machine.
- The confirmation card inside a page offers Allow and Deny only; "Always" is set from the extension's own pages.
- A model request that hears nothing for too long is given up, and a 429 or 5xx is asked again up to twice. An
  MCP server that does not connect in time is left out of that run.
- Page refs carry a token of their page (\`ref_k3x_12\`): one from before a navigation is refused.
- Settings has an Audio group, with Voice and Speak.
- Restore default, Clear the action log and Reset a preset ask first.

### Fixed
- A setting changed in one page is no longer overwritten by another page's older copy, and one changed just
  before its page closes is stored.
- After the extension reloads, tabs already open take the new page script: clicks and typing no longer report
  success with nothing done.
- A lost connection or an error in the middle of a tool call leaves a conversation the model's server accepts.
- Importing settings with a History retention asks before it deletes conversations; retention ignores values
  that are not whole numbers from 1 up, and never deletes a conversation open in another chat.
- Turning Temporary on and off in an empty chat no longer leaves that conversation unsaved.
- A recording keeps the answers that arrive while it settles after Stop, and its page hooks step aside when it
  ends.
- MCP → From a provider: a check that ends after you pick another provider is not shown, so one provider's key
  never goes to another's servers. A read-only MCP tool is retried only when the connection failed.
- Importing or syncing a custom tool keeps its saved secrets, session and "read only" only for the same site and
  method.
- Number fields keep what you type until you leave them. New agent keeps the tab you chose. A met watch is not
  lost when the chat is busy.
- On a narrow side panel, the bar under the messages goes on to more lines and the page no longer scrolls
  sideways.
- Stop keeps the results of the tool calls that had already ended. A \`<think>\` tag counts only at the start of an
  answer.
- \`wait_for\` and watches no longer read the whole page at every check, and a search cut at its limit is never
  taken as "gone". Real input reaches elements inside shadow roots.
- A debugger left attached by a stopped worker is detached when it starts again; a screenshot's mask takes itself
  away if its unmask never comes.
- Memory vectors are tied to the server they came from; a changed vector length no longer re-sends everything.
- The Agents Panel's tools, page keys and the widget's place answer only to the extension or to the page's own
  site.

## 0.69.1

### Added
- Settings → Compaction → Learned lists, per model, the window learned from a server's "too long" error and the
  correction of the estimates, each with Forget.

### Changed
- "Context nearly full" says how full, of which window and where it comes from, and what the tools take:
  "Context nearly full (66k of 72k, default window; tools 28k)".
- On a window that is only Settings → Compaction's guess for an unknown one, a turn shortens its earlier results
  only so far on its own: no more unless the server refuses a request as too long.
- Once the server reports a request's usage, the next one of the turn is counted from it plus what changed,
  instead of the whole estimate times the model's correction.
- A request shortened to fit keeps the latest two tool results whole (one before); this turn's calls always
  keep their arguments.
- Compact now always answers: what it compacted (tokens before and after), or why there is nothing to compact,
  with the share of the system prompt and the tools when that is what fills the context. A step that would save
  nothing is not made.
- The context meter says which window a turn counts on when the model's is unknown.

### Fixed
- A window is learned only from an error that refused the request as too long, and a learned one smaller than what
  a later call took is forgotten.

## 0.69.0

### Added
- Settings → Appearance → Popup chooses what the toolbar popup shows: each tile, each screenshot, Tab's audio,
  Requests and Agents at work, and whether it shows the keys and the block titles. The popup itself is the
  preview. A hidden line still shows while it captures or records, or while what it caught waits for review;
  Settings (the gear) always shows.
- Settings → Appearance → Fonts: a text font and a code font from short lists, or one installed on the computer by
  name, everywhere or only in the messages. Saved and exported themes keep them.
- Bold follows the theme's accent, and each built-in theme brings its italic and code colors and its colors for
  what things are (a tool, the model, a page…). Bold, italic and code can also be set by hand over a theme.
- MCP servers: several servers from a provider can be ticked and added together, and those already added are
  marked.

### Changed
- The toolbar popup comes in three blocks: Open the chat, Into the chat and Agents. Each tile shows its key, and
  the place the bubble opens the chat in is marked default. Tab's audio and Requests are lines with ● Start; while
  busy, the line turns the accent color with a blinking dot and Stop.
- Settings has a RAG group (Auto-inject, Memory, Skills, Site templates, Bookmarks, History). Most sections now
  share one layout: a head with the section's main switch, a strip of figures, tabs, filter chips, and rows with
  switches. That covers the RAG sections, Compaction, Appearance, Word blacklist, Limits, Tools, Custom tools,
  MCP servers, Chromium DevTools, Recording, Actions, Bubble, Voice, Providers, Web search, Site policies and Logs.
- Tools opens each tool in a side panel. Providers, Recording and Custom tools list on the left and show the chosen
  one on the right. Limits are cards in a tab per kind. Matching tabs show what each match needs, with Try a
  message under them.
- Bookmark auto-attach compares whole words, as memory and history do ("lem" no longer matches "Lemon pie").

### Fixed
- Switches: the knob sits inside its track, and keeps its size inside editors.

## 0.68.2

### Fixed
- \`browser.press_key\` without the DevTools engine behaves like a real key: events carry \`key\`, \`code\` and the
  \`keyCode\` many pages read, go to the element focused first, and the browser's part is done unless the page
  cancels it (Enter presses a button or link or sends a form, Space presses a button or ticks a checkbox, the
  arrows move a drop-down's choice, Tab moves the focus).
- Synthetic clicks send a real mouse's events and move the focus as a press does. When something else covers the
  element at its center (a dialog, a banner), the model is told so instead of taking the click for a success.
- \`browser.type\` checks the value of date, time, color, range and number fields before it goes in, and refuses
  checkboxes and buttons. Elements in a disabled \`<fieldset>\` or under an \`aria-disabled\` one count as disabled,
  and a disabled option is not selected.
- \`browser.get_page_text\` and \`web.read\` keep tables as Markdown tables. When a page has no article, its text no
  longer includes the contents of scripts and styles, which could carry tokens.
- The page snapshot's names come from Playwright's accessibility code: no more glued or repeated names
  ("49,99 €49,99€"), and aria-hidden copies are left out.
- Searches in memory, history and bookmarks find words in any alphabet, and Chinese, Japanese or Thai words.
  Letters such as ß or ł match their base letters.
- Memory tool calls show the item's title in the chat, in the call's row and above its arguments.
  \`memory__search\` no longer claims to return a snippet.

## 0.68.1

### Fixed
- A slow MCP tool no longer has to fail at 60 seconds: each server has a Tool timeout (seconds) in its
  editor, 1 to 3600, for all its tools. Empty keeps the 60 seconds; Stop still cuts a call.

## 0.68.0

### Added
- The headings of the model's answers fold and unfold, in the chat and in the page widget's cards: a
  heading's button hides what is under it, down to the next heading of its level or higher, its
  subheadings too. What is folded stays as the answer streams and once it is finished, for as long as
  the panel is open; it is not saved.
- Memory items can match by meaning as well as by words (Settings → Memory → Semantic search, off by
  default), with an embeddings model of a provider you configured, chosen from the models it lists
  (those that look like embeddings first) or typed. The text of your items and each message you send go
  to that provider; pinned items stay out, and word blacklist terms are masked. An item passes by its
  words or by its meaning, each with its own threshold, and Auto-attach's search shows both. If the
  provider does not answer, the message goes by words only and the chat says so.

### Changed
- Memory items linked to the open site no longer all go whole: pinned ones do, and so do those your
  message matches, at Auto-attach's match level even with Auto-attach off. The rest go as a line with
  their title, and the model reads them when they touch the task. Items are not pinned for you: pin
  those that must always go. Turning off Settings → Auto-inject → Only those that match goes back to
  sending them all whole; an agent without \`memory.read\` always gets them whole.
- Pinned now also applies to an item linked to a site: it goes whole while that site is open.
- The model is told to read the memory items whose title touches the task before acting, that your
  message wins over an item that conflicts with it, and to propose updating an item that covers or
  contradicts what it learned instead of adding another.
- The ✨ menu groups its rows as Memory, Site and Saved, with a new "Match by meaning" that stays off for
  that conversation.

## 0.67.1

### Changed
- The model is told when to start a plan: \`user.plan\` comes first in a task of several steps, and a
  question or a task of one or two actions goes without. After 3 rounds of tool calls in a turn with
  no plan shown, it is asked once to show one if several steps remain (a "Plan reminder" pill).

### Fixed
- A plan with steps left survives a compaction: the model used to lose its steps once they were
  summarized or trimmed, while the panel still showed the plan.
- Closing a plan in the panel now lasts: it stays closed when the conversation is opened again, and
  the model is no longer reminded of it, nor sent it after a compaction.

## 0.67.0

### Added
- Screenshots from the toolbar popup: a Screenshot row with Section (drag over a part of the page),
  Visible and Full page. The image is attached to the chat's message box, not sent: the chat
  floating on the page, or else the side panel, opened for it. A section is dragged on the page as
  it is, and the panel opens after; if the browser does not let it open by then, an "Attach to chat"
  button by the section does. Full page is captured on the DevTools engine when it is on, otherwise
  scrolled a screen at a time, and attached in parts of a screen each, as many as a message takes.
- Keyboard shortcuts for the screenshots: Alt+Shift+S for Visible; Section and Full page have none
  until you set one on the browser's shortcuts page.
- Settings → Shortcuts shows each action with its browser shortcut and a key of its own, recorded
  there: click its field and press the keys. Such a key works in the websites the extension may read
  and in its own pages; a key the browser or the system keeps, one that types a character, another
  action's browser shortcut or a key set already is refused with the reason. A screenshot from it
  needs access to every site. The section opens the browser's shortcuts page too.
- Presets for recording a page's requests (Settings → Recording): API calls (the default: fetch, XHR and
  WebSockets, JSON and text answers, a repeated call kept once, analytics, tracking, pixel and ad addresses left
  out), Everything and Errors only, editable, and your own. Calls a preset leaves out are only counted; the review
  says how many.
- Recording from the toolbar popup (a Record line under Screenshot: a preset, then This tab, or with the DevTools
  engine Several tabs and Tabs and mouse) and with a shortcut (none until you set one). While it records, the
  toolbar icon counts its calls and a pill on the page shows it with Stop; stopping opens the review in the chat.
- The review's search understands the Network panel's words: method:, status-code:, domain:, -domain:,
  mime-type:, larger-than:.
- At the top of a Settings section, its shortcuts and the size limits that apply to it, set there
  as in Settings → Shortcuts and Settings → Limits (the same values): About you, Skills, Site
  templates, Auto-inject, Memory, Compaction, Tools, Custom tools, Recording, Bubble, History, Voice
  and Web search. Memory's index limit moved there.
- A tab's audio, from the toolbar popup's Audio line or a shortcut (none until you set one): you keep hearing the
  tab while it is captured, with the popup closed too. Choose where it goes: Review, a page of its own with the audio
  and its transcript in step, each line editable and a click on its time playing from there; Chat, its transcript in
  the message box of the chat for that tab, not sent; or Audio only, a .webm file to save. It is transcribed as it
  plays with Settings → Voice's model, in chunks of 30 seconds or less; a chunk that fails leaves a gap, with Retry.
- Settings → Voice: what the pill shows while a tab's audio is captured (its transcript, its sound's waves), chosen
  from options with a drawing of each, and its chunk length.
- Settings → Limits: Transcript of a tab's audio sent with a message (20,000 characters) and How long a tab's audio
  is captured (60 minutes).

### Changed
- Every Settings section has its icon in the menu: Compaction, Limits, Word blacklist, Chromium
  DevTools, Actions, Shortcuts, Providers, Web search, Website access, Site policies and Logs had none.
- Settings → Bubble points to Settings → Shortcuts when its shortcut is not set.
- A recording starts and stops from the toolbar popup's Record line, the pill on the page or its shortcut:
  the chat's ⏺ button is gone. Its review still opens in the chat.
- A recording goes on when the chat closes, until you stop it, its tab closes or it reaches a limit.
- Without the DevTools engine, Everything also lists documents, form posts, scripts and WebSocket and beacon
  connections (answers' bodies only for fetch and XHR, as before), and a recording stops when its tab goes to a
  site the extension may not read.
- Settings → Skills, Site templates, Custom tools, Actions, Agents and Memory share one toolbar: Select,
  Import ▾ and Export ▾. On/off is drawn as a switch (Agents' Can ask and Can be asked too) and an export
  never looks at it.
- Export ▾ downloads or copies all of them, those the filter shows, or those chosen with Select (a column
  of checkboxes and a bar with Download and Copy JSON).
- Import ▾ reads a file, pasted JSON or a URL (a raw file; a file's page on GitHub is read as its raw
  file), one item or many, always through a preview: each item new, replacing yours, or left out with
  why, ticked to import. A URL asks access to that one site only. Old export files import as before.
- The floating chat's **◨ Open in the side panel** is on its own bar, next to **–**, and opens the side
  panel the way the bubble does.
- The recording review fits the side panel: a head with the site, calls, time, preset and how many were left
  out; folding sections that each say where they stand (Calls, Private values, Variables for a tool, What the
  model gets); and the actions kept at the bottom: **Attach N calls** first, **Make a tool…** (was Create a tool
  from it), **Discard** apart, with a line saying nothing is sent until you send your message.
- **What the model gets** shows exactly the text that goes with your message, hidden values as the model sees
  them, and its size against Settings → Limits; past the limit, it says how many calls go without their bodies.
- The ticked calls carry the numbers the model and the variables use (#1, #2…). A call's Variables tab is now
  **Values**, and **Hide selected value** sits by what the call sent or got.
- The attached recording's chip says its size.
- Another recording waiting for review shows as a band under the review's head.
- The recording review's variables moved to a step of their own: **Make a tool…** first shows the calls
  ticked and what changes each time the tool runs, in plain words (*You give it each time*, *From #1's
  answer*, *Worked out (+1)*, *Always as recorded*), each with where it comes from and where it is used;
  then **Make the tool** attaches it. The × that took a variable out is gone: *Always as recorded* does
  the same, and a variable taken out before now shows as that.
- **Attach** sends a recording without its variables: only **Make a tool…** sends them to the model.
- Ten more limits can be changed in Settings → Limits: visible elements read from the page,
  elements read by browser__read_page, selected text, records of a site skill list, ::site mentions
  per message, page text, structured data, matches listed by browser__find_in_dom, WebMCP tool
  result, and WebMCP tools a page can offer (only lowered). Nested renders and WebMCP tool
  descriptions and parameters stay fixed.
- A Settings section's "Sent to the model" fold is tinted in the accent color, and its "Mentions" fold
  in blue with an @, told apart from each other and from the other folds.
- browser__get_page_text tells the model the default size in force, not the shipped one.
- Settings → Limits says when the tool result limit cuts a tool's text first.
- While the model works on your last message, its answers go back to it with their reasoning: models that
  think between tool calls (such as Qwen3) keep on from it instead of starting over, and call tools with
  fewer empty arguments. A server that rejects the field is asked again without it.
- Script tools are easier for the model to write: custom_tools.save tells it that each input is also a
  variable by its name, that the script calls the tools in \`uses\` with \`tool()\`, and that it runs apart
  from any page (its \`document\` is not the page's). A script that declares one of its inputs again, or
  uses a name it does not have (\`navigate is not defined\`), gets an error that says so and what a script has.
- A recording hides the values under secret-looking keys in multipart forms too (by each part's name) and in
  JSON sent line by line (NDJSON, the \`data:\` lines of server-sent events). A text body it cannot read but that
  has named fields (\`name="…"\`, XML say) is marked ⚠ in the review and starts unticked.
- Without the DevTools engine, a page's answers are read whole up to 200,000 characters (was 1 MB): a JSON
  answer longer than that shows as too large to check for secrets.
- A stopped recording that no chat takes is discarded after 30 minutes, so that its bodies do not stay in the
  browser's session storage.
- A tab's audio is captured only on a site the extension may read, as a recording is: elsewhere it says "This site
  is not enabled." instead of capturing with no pill on the page.
- A server that refuses \`verbose_json\` (gpt-4o-transcribe, many local ones) is asked for it once: the next chunks go
  for the text alone, instead of each being uploaded twice.
- A recording's WebSocket call that a preset leaves out releases its "repeated call" key like any other, so a
  later one with the same body is kept.
- The chat shown in Settings → Appearance no longer takes a conversation handed off from the bubble, as it
  already took no screenshot or recording.
- A build made from a branch says which branch and commit it comes from, beside its version on its card in
  chrome://extensions (\`0.67.0 (feat/x @ 1a2b3c4)\`, with \`+\` when it has changes not yet committed) and in the
  toolbar icon's tooltip, to tell which build is loaded. A release, built from its tag, says neither.
- Settings → Tools: the texts of \`tools.load\` are folded under "Sent to the model", as on other pages.
- Settings: Auto-inject moves to the Chat group, between Bubble and History.
- Settings → Bubble and the actions' "What it shows": these options are radio buttons over a drawing of each: where
  the chat opens, the floating chat's side and height, what the bubble does while it works, and what an action shows.

### Fixed
- \`browser.type\` into a chat composer or another rich text editor (Slate, Lexical, ProseMirror): the text now reaches
  the editor's own state, so Enter sends it. Clearing the field took the editor's nodes away from under it: the text
  was lost or only seemed to be there, and Enter sent nothing, or the old draft. The text typed now replaces a
  selection of the contents.
- On the DevTools engine, \`browser.type\` and \`browser.press_key\` no longer say they did what did not reach the page: text
  or a key that went elsewhere is an error, and no Enter follows the text. When the page lacks the browser's focus (you
  just wrote in the side panel), a real press on the text field gives it the focus first.
- \`browser.type\` with \`clear: false\` on the DevTools engine adds to the end of the value; a field not focused yet got
  the text at its start.
- An import holding the same name twice, one of yours, saved both over it; the second is now left out.
- A file of another list (say site templates pasted into Skills) says where it goes instead of being
  read as one item.
- In Vivaldi, **Float on this page** no longer leaves the side panel blank (the browser's start page)
  until the extension is reloaded: the panel is now closed the way its shortcut closes it.
- In an import's preview, each item's box shows beside its name, not above it.
- The buttons under the message box, and those in the top bar, are no longer cut off at the right edge:
  when one grows after the panel opens (the tools' count, the agent's name, the model) or the chat fills
  its top bar buttons, those that no longer fit go behind **⋯** as before.
- A recording preset with no kind of call ticked can no longer be saved (it recorded nothing); one saved
  before says so instead of starting.
- A recording that fails to start (the site not enabled, another debugger on the tab…) no longer leaves an
  empty one waiting for review: it says why.
- A recording that stops while the chat reviews another now waits until that review ends, instead of
  replacing it and losing what you ticked and hid.
- The review's search no longer hides every call while a term like \`domain:\` or \`larger-than:1\` is still
  being typed.
- In Vivaldi, a recording's Stop, a screenshot, the bubble's chat, the popup's **Panel** and the floating
  chat's **◨** no longer close a side panel that is open: what they bring shows in it.
- A recorded request sent compressed (gzip or deflate, as large JSON APIs often do) no longer shows as
  garbled characters in the review: it is unpacked, and secret-looking values in it are hidden as in any
  other body. A body that is not text (an image, protobuf, a file) shows as \`(binary, N bytes)\`, in the
  review and for the model.
- The review no longer takes IP addresses, timestamps or numeric ids for phone numbers (nor a timestamp
  in milliseconds for a card number): an IP address only gets a note (ⓘ) and no longer leaves its call
  unticked, and the same kind under the same key is listed once, with how many.
- Without the DevTools engine, a recorded answer longer than 20,000 characters no longer shows the
  secret-looking values it holds: the page now tells it whole (up to 1 MB), so they are hidden before it
  is cut. A JSON answer over 1 MB, which cannot be checked, is not shown.
- The model can now read and click what a page draws inside an SVG: the HTML in its \`foreignObject\`, such
  as the icons of a chat app's side rail, shows with its refs in the page's elements, \`browser.read_page\`,
  \`browser.find\` and \`browser.get_html\`. Before, those entries were missing, or only their names showed
  as plain text.
- \`browser.find\`, \`browser.find_in_dom\`'s \`attr\` and \`browser.select\` by visible text no longer depend on
  accents: "agora" finds "Ágora". What the model is shown keeps the page's accents.
- On the DevTools engine, a click on an element in a list that scrolls smoothly no longer lands where the
  element was before the list scrolled to it (another entry, or a gap) while the reply said *clicked*.
- A click that changes nothing on the page now says so (*clicked, but nothing changed*) instead of
  *clicked*, so the model does not take a miss for a success. What only hovering or focusing the element
  shows, such as its tooltip or a focus ring, is not a change; what the page does on the click event is.
- The model now reads the links and buttons inside a list or panel that scrolls by keyboard (a chat's
  channel list, say) one by one, each with its ref. It used to see the whole area as a single clickable
  entry with its text glued together, and had to search the page's HTML to reach them.
- A dotted date or time (\`2026.11.02.14.30\`) no longer counts as a phone number in the review; a number under
  \`number\`, \`contact\`, \`sms\` or an item of \`phones[]\` does.
- An address pattern with many \`*\` in a recording preset or a \`domain:\` search no longer slows a recording
  down on long addresses.
- A key set in Settings → Shortcuts for the audio command now says it cannot capture a tab's audio (the browser
  lets the extension capture a tab only after the toolbar button or a browser shortcut), instead of the browser's
  own error.
- A long capture no longer keeps the whole audio in the recorder's buffer, and only the last 20 failed chunks keep
  their audio for **Retry**; an older one says so.
- A click that only changes the look of what was clicked once a request answers (a star, a like, a follow
  button turning on) is no longer reported as "clicked, but nothing changed"; nor is one that opens a menu or
  dialog rendered into a shadow root created then, or that fills a same-origin frame.
- A page's snapshot no longer goes into an SVG drawing's shapes (a large inline map is thousands of paths):
  only its groups, for the HTML a drawing holds.
- In the recording review, ticking a call or typing a variable's name no longer waits for the model preview of
  a big recording: it shows first, and the preview catches up.
- The audio pill disappears with the capture's end rather than a moment before it.
- The recording and audio pills come back when a page replaces its document (an app's own navigation), and the
  toolbar popup's **Panel** tile, asked right after the extension starts, no longer closes a side panel that is
  open in Vivaldi.
- Settings → Bubble: the Own color picker is a compact swatch, like the ones in Appearance, instead of a bar filling
  the row.

### Documentation
- Screenshots of the recording review and of what the model gets.
- Screenshots of the toolbar popup, the tab picker, the agent manager, importing into a Settings list,
  a question and a plan from the model and the page widget's bubble; the earlier ones taken again
  from the current version.
- Custom tools: what a script has (its inputs also by name, request(), tool(), note()), and that it
  reaches pages only through tool().

## 0.66.0

### Added
- A tab picker in the page bar (the window's side panel and full screen): the open tabs by window,
  installed apps' marked, with the chat's tab and yours; choosing one makes the chat work on it.
  "Use this tab" stays, and "Go to it" brings the chat's tab to the front of its window.
- The model is told when you send a message from the side panel while on another tab than the
  chat's: that tab's id, title and address.
- \`browser.switch_tab\` brings an open tab to the front of its window (not the window itself), when
  you ask or agree; the tab the chat works on does not change.
- \`user.plan\` reminders: when the model has gone five rounds of tool calls without updating a plan
  it showed in this turn, and steps are left, the plan goes after the step's last result for it to
  update, shown in the chat as a "Plan reminder" pill. The system prompt says the model can show a
  plan, and a plan may have any number of steps.
- The toolbar popup opens the chat full screen in a tab.

### Changed
- \`browser.list_tabs\` lists the window of the chat's tab, or with \`window: "all"\` every window,
  grouped (its type, \`app\` for an installed app, whether it is focused, its active tab). Tabs are
  marked \`workingOn\` (the chat's) and \`userOn\` (the one you are looking at); the agent's own
  minimized windows are left out.
- The toolbar popup has a Settings gear top right and the three ways to open the chat on one line:
  on this page, in the side panel and full screen; the agent manager has a row of its own below.
- A plan whose steps are all done leaves the panel once its turn ends; a new plan brings it back.
- The chat opened full screen in a tab takes the tab's whole width: prose keeps a readable line
  length (120 characters), tables, code, diagrams and images use the whole width.
- On the DevTools engine, a tab in the background (or in a minimized window), which real input does
  not reach, gets a click, typing, a key or a scroll as synthetic events, and the model is told so
  and how to get real input; hover, drag and keys with modifiers fail and say why.

### Fixed
- \`browser.list_tabs\` no longer lists only the last focused window (from an installed app's window,
  only that one).
- The chat no longer changes to another agent after a sub-agent is given the site ("Always" on its
  card during \`agents.ask\`). It changes to a site's agent only on reaching another site, from Browser
  or an agent a site chose, never from one you chose; a status line says when it does.
- On the DevTools engine, the agent's own bubble or floating chat no longer covers the element it
  clicks or types in.
- \`browser.type\` with \`submit\` waits for the page to take the text in before Enter, so editors that
  keep their own state (ProseMirror and the like) send it.

## 0.65.2

### Added
- The model gets the list of your site templates in the system prompt: each one's description,
  and its views with the paths they apply to and what they extract. It can then suggest a
  \`::site/view\` mention for data from another site. Built-in templates are not listed.
- A view of a site template has an optional description, in the editor, in \`templates.save\` and
  in \`TEMPLATE.md\` (\`<!-- view: … | description: … -->\`).

### Changed
- A site template's description is for the model too: what it extracts and when it helps.

## 0.65.1

### Added
- An agent asked by another that runs out of rounds of tool calls asks you whether to go on, in a
  card: **Continue** lets it go on where it was, with as many rounds again; **Stop** gives its caller
  what it has, as before.

## 0.65.0

### Changed
- The page's visible elements read like a short Markdown page instead of an indented tree: the
  page's sections as \`--- main ---\`, headings as \`#\`, links as \`[name](href) [ref_N]\`, a group that
  fits on one line (a menu, a search form) with its parts joined by \` · \`, and one \`- \` line per
  list item or table row. Wrappers without a name (lists, list items, articles) are left out, and a
  label's text is not repeated next to the field it names. \`browser.read_page\` and \`browser.find\`
  write elements the same way.
- With only interactive elements read, a list item or a table row keeps its short text, so that
  buttons repeated on every item can be told apart.

### Fixed
- A link inside a heading (a search result's or an issue's title) has its ref and its target again.

## 0.64.1

### Added
- \`memory.list\`: the memory items an agent may read (its own and the global ones), a page at a
  time, by site or pinned.
- A memory item has a title of its own (up to 80 characters), required for a new one; the system
  prompt and \`memory.read\` show it instead of the text's first line.

### Changed
- The skills that make page widget actions, custom tools, script tools and site templates come
  with whole examples of each case, a section on security (no secrets, a fixed host, reads by
  default, what a page or an answer says is data) and the mistakes that make a call fail.
- \`actions.save\` describes each kind of step (a read of the page, a tool, a question to the model)
  with its own fields, instead of a step being any object.

### Fixed
- A tool call with empty or broken arguments gets an error that names what is missing, with each
  argument's hint; a call to a tool that does not exist suggests the closest names.
- A call blocked again by the repeated-calls guard makes the next request ask for an answer, not
  more calls.
- Background tabs (\`web.read\`, sub-agents) open in a normal window, never in an installed app's
  (PWA) window, which stole the focus; a sub-agent works in a background copy of your page.
- \`web.read\` takes \`maxChars\`, and the same read in a run may be repeated.

## 0.63.3

### Fixed
- A tool call that arrives with arguments that are not JSON is never run. The model is told so,
  with the start of what came and the text around where it breaks.
- A call that arrives with no arguments, for a tool that requires some, says so instead of
  "missing argument". It tells the model the server may have cut them off and to send long ones
  in smaller calls.
- Tool calls from servers that leave out \`index\`, send every call under index 0, or send a call
  twice (once without arguments) are put together as one call each.
- A script tool's syntax error gives its line and column, with the line and a caret.
- \`custom_tools.save\` and \`try\` describe both shapes of a script (steps that call tools, or
  requests to an API) and say which part is missing. A parameter name like \`timeoutSec\` comes
  back with the name to use (\`timeout_sec\`).
- An edit whose \`old\` text is not found shows the closest text, ready to copy. An empty \`old\`
  says how to add text or replace all of it.
- A wrong tool, skill or template name in \`agents.save\` comes with the closest real names. A
  wrong reference file of a skill lists the files it has.
- \`browser.type\`, \`click\` and the other tools that need a \`ref\` say where to get one when it is
  missing.

## 0.63.2

### Fixed
- A tool call's arguments are checked against the tool's whole schema before anything runs:
  wrong types, values not among the options, required values inside objects and misspelt names.
  The model gets every problem at once, with what to fix. \`custom_tools.try\` checks its sample
  the same way.
- Arguments that can only mean one thing are read as the tool takes them: \`"5"\` as 5, \`"true"\` as
  true, one value as a list of it, \`"Down"\` as \`down\`, \`tab_id\` as \`tabId\`, and null as not given.
- A call that fails twice in a turn with the same tool and the same arguments is not run a third
  time. The second failure tells the model to change its approach.

## 0.63.1

### Fixed
- An MCP tool's JSON answer reaches action steps and script tools (\`tool()\`) as data, so "Keep
  only" and the boxes can pick paths in it. The model still gets it as before.

## 0.63.0

### Added
- **The DevTools engine** (Settings → Chromium DevTools, off by default). While it is on:
  - \`browser.click\`, \`type\`, \`press_key\` and \`scroll\` send real input.
  - \`browser.screenshot\` can capture any tab, one element, the whole page, or a phone or dark
    view. Sensitive fields are masked.
  - \`browser.wait_for\` can wait for the network to go quiet.
  - The new \`browser.hover\` and \`browser.drag\` are offered.
  - The engine reaches only the sites the extension can read. It is attached for one call at a
    time, and the chat shows a DevTools chip meanwhile.
  - What the engine cannot do fails and says why. It never falls back to synthetic events.
  - Its tools carry a "DevTools" badge in Settings → Tools, the 🔧 menu and the chat.
- **Recording through DevTools**: with the engine on, ⏺ records this tab, several tabs, or tabs and
  your clicks and typing.
  - It also captures Web Workers, WebSockets and the page's own load.
  - The review marks with ⚠ what looks sensitive, and those calls start unticked.
  - Any value can be hidden under a name, which the model sees as \`••••[name]\`. A custom tool
    sends it as \`{{secret:name}}\`, only to its own site.
  - Each call shows its site, and a recording that touched several sites lists them.
- **Action steps**: an action can chain steps by name: read from the page, call a tool, ask the
  model.
  - A tool step can run once for each item of a list, up to 20.
  - Values put into URLs are encoded.
  - An action can show a badge on the bubble.
  - The result card can carry on in the floating chat (💬) or in the side panel (◨), with the
    steps' values.
  - \`actions.save\` takes steps too.
- **Edit before allowing**: the review card of every save (memories, skills, site templates, agents,
  actions, custom tools) has Edit. You fix a field on the card and allow the corrected version,
  and the model is told what you changed.
- **\`chat.compact\`**: the model can compact the conversation at the end of the turn, when you ask
  (\`$chat.compact keep the prices\`) or on its own. Its instructions go to the summarizer.
- **About you** (Settings): write about yourself once. \`{{about_user}}\` in your system prompt or
  in an agent's instructions is replaced by it, cut to Settings → Limits.
- **A tool call's result on its own**: the call's row has \`args\` and \`result\` switches, and
  \`error\` for a failed call. A screenshot shows as a thumbnail that opens the result.
- **Links in history titles**: \`[text](https://…)\` in a conversation's title is a link in History.
  The model gets the title as written.

### Changed
- Your messages render as Markdown, like the model's replies. Mentions stay chips.
- One color palette across the panel: each color means one thing, the same for tools, steps,
  content from pages and what goes to the model.
- \`agents.catalog\` lists tool groups with how many tools each has. With \`group\`, it lists that
  group's tools.

### Fixed
- A conversation is no longer compacted a second time on the turn after a compaction.
- The end of the chat (an Allow/Deny card, a notice) stays reachable after unfolding a tool
  mid-turn.
- The page bubble shows on sites that hide undefined custom elements, such as Reddit.

## 0.62.0

### Added
- **Agents at work**, a page in a tab that runs several agents at once, each on its own tab.
  - It opens from the side panel's top bar.
  - Each agent has its own agent profile and model. "+ New agent" picks its tab and agent.
  - The list shows each agent's page and what it is doing now, and marks with ⚠ the ones waiting
    for you. ↗ brings an agent's tab to the front.
  - Its chat opens beside the list, and the divider between them can be dragged.
  - History shows, on each conversation, every agent that took part in it.
- **Toolbar popup**: the extension's button now offers:
  - Agents at work;
  - Chat on this page;
  - Chat in the side panel;
  - Settings.

  ⌥⇧A still opens the side panel.
- **Full-screen chat**: "Open in a tab" in the side panel's top bar opens the chat as a page in a
  normal tab, with its own agent and model.
- **PDF attachments**: the paperclip's File…, a drop or a paste takes PDFs.
  - Their text goes to the model page by page. A long one is cut at a page's start, and the model
    reads on with \`tools.read_more\`.
  - A scanned PDF, with no text, goes as images of its pages.
  - A saved conversation keeps only the PDF's name.
- **Voice dictation**: 🎤 in the message box fills it as you speak, a chunk at a time, through
  your provider's \`/audio/transcriptions\`.
  - The text stays in the box for you to send.
  - Settings → Voice sets the audio model, the language, the chunk length and the microphone.
  - Silent chunks are skipped, and dictation stops after a minute of silence.
  - The first time, the side panel asks you to allow the microphone once in a tab.

### Changed
- The save tools (templates, agent profiles and the like) take small find-and-replace edits
  instead of the whole content, and their review card shows a line diff.
- While the agent works, the message box shows only Stop.
  - Enter queues what you write, and ⌘/Ctrl+Enter sends it now.
  - The queue above the box has its own "send now".

## 0.61.1

### Added
- **\`custom_tools.try\`**: the model runs a custom tool's draft once, unsaved, with sample values,
  and sees what it would answer. You are asked every time, and its card shows the whole draft.
  The create-custom-tool and create-script-tool skills now try a tool before saving it.

### Changed
- Custom tools are easier for the model to write:
  - what keeps a draft from being saved says how to fix it: how to declare an input, what
    \`{value}\` is for, how to set a required parameter, and the base tool's parameters;
  - an \`extract\` that finds nothing names the answer's keys; a script that returns nothing, or
    does not parse, says so;
  - a base tool or a tool in \`uses\` can be named as the model sees it (\`web__search\`), and a tool
    in \`uses\` that does not exist is refused;
  - create-custom-tool asks the model to look at the API first (with \`custom_tools.try\` or a
    recording) and to give optional inputs a default.
- Any tool call whose object or list arrives as JSON text is read as the tool expects, instead
  of failing.

### Fixed
- In Vivaldi, which has no side panel per tab, the chat's pin no longer closes the side panel.
  The pin is hidden there, and the side panel always follows you across tabs.

## 0.61.0

### Added
- **Word blacklist** (Settings → Word blacklist). It keeps a list of sensitive terms, each with the
  placeholder you choose, for example \`CLIENT_A\`.
  - The terms are replaced before anything reaches the model, and restored in its replies, its
    reasoning and its tool calls.
  - It applies with the providers and models you pick, or on the pages you list. With neither
    listed, it always applies. Once a chat goes masked, it stays masked.
  - A page bar chip shows when it is on, and turns it on or off for one chat.
  - It can hide screenshots and images from the model.
  - The terms are kept in the extension's private store. They can be exported to JSON and imported
    from JSON or CSV.
- **\`browser.get_html\`**: the cleaned HTML of the elements matching a CSS selector, with scripts,
  styles and comments removed and long attributes cut. It shows the model a page's real markup, for
  example to write a site template's selectors.
- **Reading on after a cut.**
  - \`browser.get_page_text\`, \`web.read\` and \`browser.get_html\` take \`from\`, so the model can
    continue where a long text was cut.
  - Any other tool result cut for length, and an attached file that was cut, can be read on with
    the new \`tools.read_more\`.
- **The chat's pin** (top bar).
  - On, the default: the side panel follows you from tab to tab, and the chat keeps working on the
    tab its conversation started on. The page bar shows "Working on: …", with "Use this tab" to move
    the chat to the tab you are on.
  - Off: each tab has its own side panel and chat.
- **Message queue.** While the agent works, up to 3 messages can be queued and go in order when
  the turn ends. "Send now" stops the turn and sends a message at once.

### Changed
- Site templates are easier for the model to write:
  - the create-template skill warns about parentheses in conditions, and asks the model to keep to
    the page the user named;
  - Liquid errors such as "invalid range syntax" and "render limit exceeded" come with a hint;
  - the description of \`browser.find_in_dom\`'s \`attr\` makes clear that it matches attribute values,
    not names.
- The page bar's template chips list only the templates the chat's agent gets.

### Fixed
- Switching tabs no longer moves a working chat to the new tab, which lost the page and the site
  access it was using.
- Deleting the open conversation in History no longer brings it back when the panel is closed.
- A template whose output is one line longer than the limit is now cut inside the line, instead of
  coming back empty.
- The \`mcp\` e2e scenario no longer fails intermittently in the full run.
`),S={target:`_blank`,rel:`noreferrer`};function C({section:e}){let[p,l]=g.useState(!1);return b.jsxs(`details`,{className:`prompt-section whats-new-fold`,onToggle:e=>e.currentTarget.open&&l(!0),children:[b.jsx(`summary`,{children:e.version}),p&&b.jsx(m,{text:e.body})]})}t(void 0),c(p),_.createRoot(document.getElementById(`root`)).render(b.jsx(r,{children:b.jsx(function(){let[e]=n();a(e?.appearance);let p=u(),l=y(s,{installed:p,dev:!f()});return b.jsxs(`main`,{className:`whats-new`,children:[b.jsxs(`header`,{children:[b.jsx(`h1`,{children:`What's new in Teseo`}),b.jsxs(`p`,{className:`section-about`,children:[`You have version `,p??`unknown`,`. This page opens once after each update to a new version;`,` `,b.jsx(`button`,{type:`button`,className:`link-button`,onClick:()=>void h(`about`),children:`Settings → About`}),` turns that off.`]})]}),l.unreleased&&b.jsxs(`section`,{className:`whats-new-version`,"aria-label":`Not released yet`,children:[b.jsxs(`h2`,{children:[`Not released yet `,b.jsx(`span`,{className:`badge accent`,children:`development build`})]}),b.jsx(`p`,{className:`hint`,children:`Changes in this development build since the last release; they may still change before it.`}),b.jsx(m,{text:l.unreleased.body})]}),l.current&&b.jsxs(`section`,{className:`whats-new-version`,"aria-label":`Version ${l.current.version}`,children:[b.jsxs(`h2`,{children:[l.current.version,` `,l.installedListed&&b.jsx(`span`,{className:`badge accent`,children:`installed`})]}),b.jsx(m,{text:l.current.body})]}),!l.current&&!l.unreleased&&b.jsx(`p`,{className:`hint`,children:`This build has no list of changes.`}),l.older.length>0&&b.jsxs(`section`,{className:`whats-new-older`,"aria-label":`Earlier versions`,children:[b.jsx(`h2`,{children:`Earlier versions`}),l.older.map(e=>b.jsx(C,{section:e},e.version))]}),b.jsxs(`p`,{className:`hint`,children:[`Every release, with its downloads: `,b.jsx(`a`,{href:d().releases,...S,children:`releases on GitHub`}),`.`]})]})},{})}));