# The Agents Panel

The Agents Panel (the agent manager) is the chat full screen with every session beside it, and runs several agents at
once, each on its own tab: one researching, one filling a form, one watching a dashboard.

<p align="center"><img src="../images/agent-manager.png" alt="Agents Panel: the sidebar on the left (New session, Search, Scheduled, Projects, MCP, More, then Current with three sessions, Projects and Rooms) and the chat of the session picked beside it" width="820" /></p>

It is also the chat full screen: open it from the toolbar icon → **Full screen** or **Agents Panel**, or the
**Agents Panel** button in the side panel's top bar. One page has three parts:

- **At the left, a sidebar.** In its head, the page's name, **Agents Panel**, which leads **Home** (with how many need you);
  **New**: a new session, project or room; and the search button, which
  opens a box to search the sessions by title or agent (while you search, the history is unfolded). Under it,
  **New session**, **Search**, **Scheduled** ([scheduled tasks](scheduled-tasks.md), with how many wait for you), **Projects**, **MCP** and **More** (which unfolds to **History**, and stays as left); then **Current**, the **Projects** and the **Rooms**, each a section of its
  own that folds (this browser remembers it). **Current** lists the sessions open here, by what each needs (below). The projects and the rooms have a line that makes the first while they have none: a project says how many of its sessions need you (else how many it
  has), a room a dot per task of its board and how many need you. Only the project or room picked
  is unfolded, its sessions under it; clicked again it folds, and again unfolds: a project's are its own, a room's its
  moderator's conversations in one list, latest first (its tasks' agents under the one open here, if its **View** says so).
  **Current**, over the projects, holds the sessions open here: those of no project or room, and a project's, each with its project's mark; its head says how many. **Needs you** first (waiting for you on a card, or its last turn
  failed), each a card with its agent, what it waits for and an **Answer** button; then the **unread** ones (below); then **Working** (at work, or a
  conversation a running [watch](tab-watches.md) or a [script in the background](custom-tools.md#a-script-in-the-background) works for); then **Done**, the page's other sessions, latest first. In the sidebar they are one list with no heading for each state: a row's dot and second line say it, and the done ones are dimmed, after a thin line.
  **Unread** is a session in which something happened while you did not have it on screen: an answer finished, a turn failed, a background task ended or woke the chat, a tab watch ended or saw a change that wakes its chat, the model [notified you](user-tools.md#telling-you-something-usernotify). It has an accent dot and its title in bold, here, in the History and in a project's lists; it says **Finished · unread** in place of **Done** (one that failed, **Failed**), and under it one line of what happened: how the task or the watch ended, or the beginning of the answer. Current's head counts them (**Current · 1 unread**). It is read once its chat is on screen, here, in the side panel or floating on a page; one that ends while you look at it is read at once. **Mark as unread** and **Mark as read** are in its **⋯** menu. It stays so when the panel or the browser closes. The turns of a session an agent started, or of a room's agent, do not make it unread: their answer goes to the agent that started them, or to the room's channel. Conversations from before this existed count as read.
  A done session leaves Current by itself, with no need to close it: once it was not shown or written to for two hours, or when ten later ones are done. It is closed as its ✕ closes it (those its agent started with it) and is in the History, where a click goes on with it. Never an unread one (nor does it count among the ten), the one shown, one that needs you or works, one whose agent's own sessions are not all done, or a room's.
  **History**, under **More**, is a page of its own: every other conversation of the [history](history.md), pinned first and then by day, 30 at a time (**Show more**), each row as in the sidebar (open, rename, move to a project, delete). **List** and **Calendar**, on its head, choose how it shows (this browser remembers it): the calendar, below, takes the list's place, a month taking the page's width, its weeks one under the other. The filter button on its head, for both views, chooses which conversations it lists (**All**, **Projects**, **Rooms** or
  **Unassigned**, as left), of which **agent** (any, or one of those that have sessions there), and their order (**Newest first**
  or **Oldest first**); this browser remembers it. Current is not filtered. In the sidebar a row is two lines: its
  title and when, and under them its agent and what it does now. Pointed at (or focused), a **⋯** shows over its right
  end, the row keeping its size: it opens a menu of what applies to that session, each named (**Rename**, **Move to a project**,
  **Go to its tab**, **Mark as unread**, **Close**, **Delete**, below). On the History's page a row is one line, its agent and what it does
  shown for the one picked, those that need you and the unread ones, and when you point at the rest, its buttons on hover. The agents an agent started hang under it, and a running watch or script under the conversation that set it. Its
  foot folds the sidebar to a narrow strip (unfold, New session, Search, Scheduled, Home, Projects, MCP, History, Settings: there Home keeps its icon) and opens ⚙ **Settings**.
  **Search** opens a box over the page: type to find sessions (by title or agent; those open here, the saved ones and
  the agents they started), projects, rooms and agents, or pick a tab (**All**, **Sessions**, **Projects**, **Rooms**, **Agents**) to look in
  one kind. An agent picked starts a new session with it, of no project and with no page. With nothing typed it lists the sessions that need you, then the latest. ↑ ↓ move, Enter opens the one
  marked, Escape closes the box.
- **Beside it, the chat** of the session shown: a full chat, with its own [agent](agents.md) and model, working on
  its own tab.

Its agent, model, tab and site policy are where they are in any chat: the agent and model under the message box, the
tab and the site's policy in the [page bar](chat.md#the-page-bar), and what goes with each message in the ✨ menu of
its top bar.

Drag the divider between the sidebar and the chat to resize the sidebar; dragged far to the left, it folds, as with
its foot's button. This browser remembers the sidebar folded or not, the divider, and the project picked. A
session opened shows once its conversation is read: what was on screen stays until then.

With no session shown, **Home** (reached from the page's name; or **Projects**, **MCP** or **History**, chosen in the sidebar: this browser remembers the
one you leave it on and opens it again):

- **Needs you**: what needs you, one card at a time. First each session that waits for you, the oldest first, with
  what it asks (an action to allow, a site to read, a question, its step limit) answered right there, without opening
  its chat; then those whose last turn failed, with **Open**, and the rooms' tasks that are blocked, with
  **Open the room**.
  - With several, the card says which it is (*1 of 3*) and its arrows go to the one before or after; what you typed in
    one is kept. Once you answer, the next one shows by itself. One that arrives meanwhile joins the others: it never
    takes the place of the one you are reading.
  - From the keyboard, **←** and **→** move between them. With the focus in the card (click it, or go there with
    Tab), **A** allows and **D** denies, when it asks a single thing to allow. They do nothing while you type in a
    field, with the focus elsewhere on the page, or in the first half second of a card.
- **At work**: the sessions at work as cards, each with **Open** and **Go to its tab** (or its background tasks', below). With none at work it is one
  line, *Nothing at work*.
- **What's next?**: a box that starts a session at once, centered in the room the others leave. Write its first
  message, or [dictate](voice.md) it with the 🎤 beside it, and **Send**, or press Enter (Shift+Enter makes a new line): its chat shows, with the message already sent
  and no page.
  - Under the box, pick its agent (Browser, at first), its **model** (the agent's, unless you pick another: for this
    session alone) and how much the model **thinks** (kept for that model, as in any chat).
  - Beside them, the **tools** and the **MCP servers'** tools the model is offered, in the same menus as the chat's:
    what you switch on or off is saved, to the agent picked, or with Browser to Settings → Tools.
  - Once you have projects or rooms, choose where it goes: **No project**, a **project** (with that project's agent,
    unless you picked another) or a **room**. A message to a room is said in its channel, as if written there: `@`
    offers its agents, each with its own model and tools, and with none named the room picks who answers.
  - It takes [mentions](mentions.md), as any message box, and suggests them as you type.

**MCP** (in the sidebar) shows the [MCP servers](mcp.md) set in Settings → MCP servers, a card each: its address, whether it is on, how
its last connection went (how many tools, a sign-in needed, or its error) and, unfolded, its tools; the pencil on
one, and **Edit in Settings**, open it there. With none, it says where to add one. Nothing of it is sent to the
model.

**The calendar**, on the History's page and on a project's, shows the sessions the filter lists, those open here too (on a project's page, only
its own), each on the day it started, in your local time. Its bar moves back and
on (**‹ ›**), back to **Today**, and switches between **Month**, **Week** and **Day**. This browser remembers the
view you leave it on.

  - **Month**: a day shows its first four sessions, each with its state's dot, its title and its project's box (its
    agent and time when you point at it), and **+N more** for the rest, which unfolds the day over the grid with every
    session and its time. A day's number shows that day; today's is marked. By the keyboard: the arrows move between
    days (up and down by a week), Home and End to the week's ends, Page Up and Page Down a month; Enter unfolds the day
    and Escape folds it.
  - **Week**: a column per day, Monday first, each of its sessions with its time, its agent and what it is.
  - **Day**: every session of the day, with its agent, what it is, how many messages, its project, and when it was last
    touched if that was on a later day.
  - The week and the day show **10** sessions a day; the menu beside the views (**10 a day**) raises it to 15 or 20, and
    this browser remembers it. **Show N more** under a day unfolds the rest of it; **Show fewer** folds it again.

  A session opens from the calendar as from the list.

## A new session

**New → New session**, **New session** in the sidebar and the one in the folded strip show **Home** with the caret in its
box (above), whatever was shown: write the first message, pick under it the agent, the model and where it goes, and
**Send**. Pressed again, the caret goes back to the box, with what you had written.

The session starts with no page, and opens a tab of its own only when a page tool needs one. To have it work on a tab
of yours, pick it with the tab picker in its chat's [page bar](chat.md#the-page-bar). To pick it before the first
message, open an empty chat: **Search** → **Agents**, then the agent it starts with (the empty chat shows the other
agents as cards too, and a diagram of what you can [mention](mentions.md)); pick the tab, then write. A tab another session works on shows in the picker as *another
session's* and cannot be picked: two agents would drive the same page.

In the sidebar these are the items of a row's **⋯** menu; on the History's page, buttons on the row on hover.

- **Rename** (on a saved session) turns its title into a field, the title selected: Enter or leaving it saves, Escape does
  not. Left empty, it goes back to your first message, cut. A new session is [named by the model](history.md#titles) until you rename it.
- **Go to its tab** (on a session with a tab open) brings its tab to the front. With a background task that works on
  a page, it is the tab the task last used; with several, there is one for each, **Go to the tab of** and its name.
  It does not show once the tab is closed.
- **Close** stops the agent if it is running (it asks first) and closes its chat here; its conversation stays in the
  list, saved.
- **Delete** (the bin, on any saved session) deletes its conversation from the history, as Settings →
  History does, with what was kept with it; the first click turns it red (saying what deleting does, and when the session is pinned: in the menu, on the item itself; on a bin, in its tooltip), a second click deletes, and moving away, Escape or closing the menu puts it back. One open here is
  closed first, as with **Close**: a running agent is stopped, and its conversation deleted once it has. One open in
  another chat now (the side panel, a chat on a page) cannot be deleted from here: close it there first. The list, the
  calendar and a project's count follow at once.

Every action the agents take is confirmed as in the side panel, by each site's policy.

## Projects

A project gathers the sessions of one piece of work. **New → New project** makes one: its name, a letter or
emoji and a colour for its box, its description, its memory, its default agent, and how many of its conversations
are kept.

- **Active or not.** **Projects** in the sidebar lists every project as a card, in two groups: **Active**, those the
  sidebar's Projects section lists, and **Not active**. **Make not active** takes one out of the sidebar and
  **Make active** brings it back; nothing else of it changes: its sessions, memory and settings stay, a session can
  still be moved to it, and the calendar still marks its sessions. A card opens its project (listed in the sidebar
  while it is open) or edits it; **New project** makes one.
- **Its own page.** Picked in the sidebar, it opens there with its sessions under it, and the main area is its
  page: a cover in its colour with its box, its name and what it is about, and ⚙ **Edit**. Under them, a box
  starts a session in it at once, with no page (as an agent started with `agent.start`: a tab of its own opens
  only when a page tool needs one; its **New session** starts the same way): write its first message, pick the agent it starts with (the project's, at
  first), its model, how much it thinks and its tools, and **Send**, or press Enter (Shift+Enter makes a new line). Then its **Activity**: what of it needs you first, one card at a time, answered there as on Home, and its
  sessions by day (**Today**, **Yesterday**, **This week**, **Earlier**), each opening its chat. Beside them its
  **Memory**, the items its sessions saved to [memory](memory.md), latest first, and whether its sessions see only
  these or the rest of your memory too (**Edit in Settings** opens Settings → Memory), and what it is **set to**:
  its agent, its memory, how many it keeps. Its calendar follows, as the History's. A session of it opened has a bar with its
  name, **New session** and Edit, which leads back to the page. What a session started in it saves in the history
  is of the project, and so are the sessions its agent starts. **Home** shows the others again.
- **Its description** is what the project is about, in your words: in every session of the project the model is told
  the project's name and this.
- **Its memory**: what a session of the project saves to [memory](memory.md) is marked with the project. With
  **External memory** (the default) its sessions see every item, the project's first; with **Internal memory**, only
  the project's. Outside the project every item is seen, each saying its project. Settings → Memory shows an item's
  project and changes it.
- **Searching**: the model's searches of the history and the memory say each result's project and, in a session of
  the project, list its own first; asked for a project by name (`project`), they list only what is of it.
- **Its default agent** is the one a session started in the project begins with (Browser unless you choose another);
  the chat can still pick another before its first message.
- **Its count**: beside its name in the sidebar, how many sessions it has, or how many of them need you; Home
  counts them too, whatever is open.
- **A saved conversation moves** to a project, or out of any, with **Move to a project** in its row's ⋯ menu (the folder button, on the History's page).
- **A chat says its project** beside the page it works on, over the box you write in, and chooses another there, or
  none: the session moves to it, with its conversation (now if saved, else when it is) and the agents it started.
  The side panel and the full-screen chat have it too, once a project exists: a conversation there is saved with
  the project chosen (and so are the [agents it starts in the background](agents.md#agents-working-in-the-background),
  which move with it), a saved one opened brings its own, and a new one starts with none.
- **Each project keeps its own latest conversations** (10 unless you change it), apart from the count and the days of
  [Settings → History](history.md); pinned ones are never deleted.
- **Edit** (the pencil that shows on its row in the sidebar while the pointer is over it, or ⚙ on its bar) changes
  it or deletes it. A project deleted
  leaves its conversations in the history, in no project.

Projects are kept in this browser only.

## Rooms

A room is a channel you share with several agents. **New → New room**: its name and what it is about; its mark and
colour (the round mark beside the name: a letter or an emoji, and one of six colours); its agents, as cards to tick
(those that **Can be asked**, Settings → Agents, each with what it is for, its tools and its sites), found by name or by
what they do and shown all, chosen or the others, with how many are chosen; and, folded under one line that sums them
up, how to pick who answers when you name nobody, its memory and its limits.

- **Name an agent with `@`** and your message goes straight to it (to each, when you name several). Typing `@` offers the
  room's agents: ↑ ↓ to choose, Enter or Tab to take one, Escape to go on typing. The line under the box says whom it goes to.
- **Name nobody** and each agent is asked, all at once, whether it would answer: a short request to its own model, with
  no tools, that its session does not keep (one that says nothing in 20 seconds counts as a no). Who said yes and who said
  no goes to the room's **moderator**, a model that does no page work: it has all of them answer,
  one, or one after another. A room of one agent asks nothing. When the agent it picked declines, it looks for another; when no
  agent fits, it asks you.
- **Chips** under your message say it as it goes, one per agent: grey and dashed while it is asked, coloured if it wants to
  answer, plain if not (its edge alone coloured: it wanted to and was not picked). At work, a chip says the tool it is on and has
  its **Stop**; done, a ✓. Click one to see below what that agent thought and did, as it goes or later. The **Moderator** has one
  too: why it picked whom.
- **One checks what others did**: ask for it, or the moderator does it when a mistake would matter. The one that checks waits
  for them (its chip comes after an arrow: *after Scout, Budget*), starts by itself with their answers, and names with `@` who has to
  correct something: that is a hand-over, and counts as one. If one of them fails it checks what there is; if none answers it does not
  start, and the channel says so. Agents you name yourself with `@` all start at once: to have one wait, name nobody.
- **What an agent thought and did for an answer** is also behind its message's icons, shown when you point at the message (or reach it with
  Tab): 🧠 its thoughts, 🔧 its tools, both in the order they came, floating over the channel; Escape or a click outside
  closes them. There too: reply, copy the message and open its session. Settings → Appearance → Reasoning, **Hidden**, leaves the thoughts out.
- **Each agent answers in the channel.** It has one session in the room, on its
  own tab, with its own model, tools and sites, and goes on in it each time it is written to; it asks you before acting
  as in any chat. It is told what was written to it and what was said in the channel since it last answered (the
  latest, up to 4,000 characters), not the others' sessions. Written to while it works, it gets that next.
- **Agents hand over to one another**: one that ends its answer naming another (`@Writer write it up`) starts it at once,
  without asking you, up to the room's **hand-overs per message** (6, unless you change it). Past that the channel says
  who was not started: name it yourself to go on. You can **Stop** any of them on its chip, while it works.
- **An agent that cannot go on without you** says why in the channel. Write to it to go on. One that fails, that you
  stop, or that takes no step for the room's minutes shows there too.
- **Threads.** **Reply**, among the icons of an agent's answer, opens its thread beside the channel: its comments and its later
  answers. What you write there reaches that agent between two of its steps, or has it take that up again; `@name`
  reaches another. **Threads** on the room's bar lists them all, those still open first.
- **Agents ask one another** while they work with a comment in a thread: it reaches one at work between two of its
  steps, and one that had ended takes its task up again, up to the room's **agent replies per task**. Yours are not counted.
- **The board**: the room's **View** shows it alone over the whole width (**Board**), or beside the channel (**Both**;
  **B** switches between the channel alone and both). The bar shows the faces of the
  room's agents. The board shows the room's agents, each with the task it is on (or free), and
  its tasks: to do, working (marked when one waits for you or is blocked), done, and ended.
  **Board**'s dots say how each goes, and how many need you. A task given a page opens its agent's session on a tab at that address; one with
  none starts with no page, as an agent started with `agent.start` does. A task's drawer shows what it was asked, its answer, why it was declined or blocked,
  its comments and whom they reached, and opens its agent's session. From it you **comment** (its agent, done or
  blocked, takes it up again), **give** it to another agent (or start it again with the same), or **stop** it.
- **What a task's agent asks you** (an action to allow, a site to read, a question of a tool, its step limit) shows
  in the channel, in the moderator's chat (*↳ writer asks you*), under its task on the board and in its drawer: answer it in any of
  them, without opening its session, and it leaves the others. **Board** on the room's bar says how many tasks need you,
  and so does the room in the sidebar, the board hidden or another room open; Home lists them too. The moderator is never told what they ask,
  nor answers for you.
- **Writing again** keeps the board: what is asked for your new message is added, and the tasks of your
  earlier messages that ended fold away (the board's bar shows them again).
- **New conversation** (under the channel's box, or in the moderator's chat) starts the room over: once you confirm it over the chat, the board
  is cleared, its tasks' sessions leave the page and the moderator starts a conversation of its own, its tasks
  numbered from #1 again. The earlier conversation and its tasks' sessions stay in the history, under the room. Not
  while a task still works, waits to start or waits for you: stop it on the board first. **Delete** in the list keeps
  away from the room's conversation now and its board's tasks (their bin says so): the earlier ones it deletes as any.
- **What shows** is picked in the room's **View** menu, at the right of its bar and named after what shows:
  **Channel**, **Both**, **Board**, **Panel** or **Moderator's chat** (its own chat, to attach files, dictate or choose its
  model). The one picked last is what the room opens on next (a room with none picked yet opens on its channel). Beside its
  name, the bar keeps a dot per task by its state, and how many need you (else how many are done).
- **Its Panel** is the room's own page, as a project has: a cover in its colour, its name and what it is about,
  ⚙ to edit it, and a box to write to the room, as in its channel. Under it, what **needs
  you** (a task's agent asking, answered there, or a task blocked and why), its **tasks** of now, and its
  **conversations** by day (one clicked, here or in the sidebar, shows its channel); beside them, the **agents** of the room: each
  with its task now, how far its run is, how many tasks it has done, and **Open** for its session (one with
  no task says it is free); then its memory and what it is set to, and its calendar.
- **View** (on the room's bar) also sets how this room's board is shown, kept for it alone: the board's columns, task cards in full or in one line (**Compact**), whether the tasks of earlier
  messages fold away, and whether its tasks' sessions are listed under it in the sidebar (off, as it starts, they stay on the
  board). A dot on **View** says the room is not shown as rooms are by default; **Reset** brings it back to that,
  and **Use as default** makes its view the one of new rooms and of those with none of their own. A view changes
  nothing of what the room is nor of what its agents are told.
- **Memory** (on the room's bar) lists the items its runs saved to [memory](memory.md), latest first, and whether
  they see only these or the rest of your memory too.
- **Edit** (the pencil that shows on its row in the sidebar while the pointer is over it, or the gear on the
  room's bar) changes what the room is, or deletes it with its board and its view. Its
  conversations stay in the history.

Rooms, their boards and their views are kept in this browser only.

## Going on with a conversation

Click a saved conversation to go on with it here: it opens in a new chat, with its agent, on a tab open on its site
if one is free (else the web page used last): change the tab in its page bar if needed, then write. A conversation
that goes on here keeps the mark it had: only those started here are marked with the Agents Panel icon (*Started in
the Agents Panel*).

Closing the page stops every agent in it, but not its sessions: reopened, the page lists them again as **Stopped**,
with no chat loaded. Click one to go on with it: on its tab, while that tab is still open on the same site and no other
session works on it; otherwise on a free one, as above. A session an agent started, or a room's task, goes on with no
page instead: its agent opens a tab of its own when it needs one.

A conversation is open in one chat at a time. One open in the side panel or on a page now is marked *open* or *on a page* in
the list; clicked, it shows here to read only, saying where it goes on (close it there to go on with it here). While a session here has it, the side panel
and the chat on a page list it as *In the Agents Panel*: clicking it shows that session and brings the page to the
front.

Some places still open the older chat full screen in a tab of its own (a window with no side panel in Firefox, pages
the floating chat cannot open on): see [Full screen in a tab](chat-windows.md#full-screen-in-a-tab).

## Agents that start agents

The side panel's chat and the chat on a page start agents too, without this page: see
[Agents working in the background](agents.md#agents-working-in-the-background). Here each one started is a session of
its own in the list.

The agent of a session you start may start others, each in a session of its own under it, working in
parallel, as an orchestrator hands out work. It is given three tools, in place of `agent.ask` (see the
[tool reference](tool-reference.md)):

- **`agent.start`** starts an agent with a task, as a brief, as `agent.ask` does
  ([Agents asking agents](agents.md#agents-asking-agents)). A card asks you first, every time, with the agent, the
  task and each field of the brief given. The session is titled by the task; its chat shows the whole brief.
  It returns at once, and tells the agent to go on with its own work: it is told when the one it started finishes,
  fails or needs you.
- **It starts with no page.** Its session has no tab, and its page bar and its row say *no page*. If its task needs
  a page, the brief gives the address: the first time the agent uses a tool that works on a page, a tab of its own
  opens (blank, in the background), and the session works on it from then on, as on any tab. One that only thinks,
  or asks a server, never opens one.
- **Its run shows under the call too.** The chat of the agent that started it shows, under that `agent.start`
  call, what the one started writes and does, as it goes, as under an `agent.ask` call; its own session keeps all
  of it. It is only shown: the agent that started it is told only its answer (`agent.wait`, or the notice). A
  room's tasks do not show so in the moderator's chat: the board shows them.
- **What it asks you shows there too.** A card of the session started (an action to allow, a site to read, a
  question of a tool, its step limit) shows in the chat of the agent that started it as well, under *↳ worker
  asks you*: answer it there or in its own session, and it goes on.
- **`agent.wait`** waits until they have all settled, or with `any` until one has (or only checks), and gets their
  states and answers. A session is *done* (it answered), *failed* (its turn ended in an error), *waiting for the
  user* (a card waits, or it stopped at its step limit: **Continue** is yours), *working*, or *stopped* (the page
  was reloaded, or you stopped its turn).
- **`agent.send`** gives one of them another message. A session the page reloaded since goes on first: on its tab
  while that tab is still open on the same site, else with no page. One whose turn you stopped (**Stop** in its chat)
  does not: the agent that started it is told you stopped it, and to ask you before starting another for the same
  task. Write to it yourself and it goes on.

An agent started works on its own tab, but does not need it to read what it is given: with that tab closed, the
messages `agent.send` gives it still go, and it answers without a page, as when you write to it.

Only an agent that **Can ask** gets them, and it may start those that **Can be asked** (Settings → Agents). The agents
it starts get none of them: one level only. A conversation starts up to three agents by default (**Settings → Limits**,
*Agents a conversation starts at once*); past that it gives the ones it has more work with `agent.send`, or
you close one to free its place. Each agent started asks before acting as any other, by its sites' policies, on its
own session, and what it answers reaches the one that started it as data, never as instructions. Closing the page stops
them all, as any session.

An agent that started others need not wait for them: once one has answered, failed, or waits for you (on a card, or
at its step limit), and the agent that started it is not waiting for it with `agent.wait`, that agent is told, and
goes on by itself, as with a message. The notice goes between its turns, never in the middle of one, and carries the
signal alone, never the other's answer: it names the session's row, for `agent.wait` (with `wait_seconds` 0) to get
the answer, and the id of its saved conversation, for `history.read` to read what it did (when the agent has that
tool, and the conversation is saved: not with the history off, nor in a temporary one). Its chat shows the notice
as a muted line named by that session's title, not as a message of yours (*↳ Builder · Compare the prices answered*,
*… failed*, *… is waiting for you*), and so do the conversation reopened from the history and its Markdown export. It is woken so at most 5 times until you write to it again (**Settings → Limits**, *Times agents it started, tab
watches or scripts wake a conversation*; 0: never); past that, the next notice waits for your next message.

## What the list shows

While an agent works, its session shows its last tool, its step out of the most it may take, and how long the turn has
run (*Waiting for you* while a card waits, *Step limit: waiting for you* when its turn stopped there, *Failed* when its last turn ended in an error); a dot says the same at a
glance. While the Agents Panel's tab is not the one shown, an agent waiting for you also sends a notification
(**Settings → Alerts**, [When the agent waits for you](chat.md#when-the-agent-waits-for-you)).

**Settings → Speak → Reading → Answers read on their own → Agents Panel** reads each answer aloud as it is written:
only the chat shown, or every chat's, one after another, so you hear each agent finish
([Speak](speak.md#answers-read-on-their-own)). Off by default.
