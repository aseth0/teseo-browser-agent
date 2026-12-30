# Using the chat

## What goes with each message

Every message carries, besides what you type, a **page block** with the active tab:

1. **Page details**: URL, title, language, viewport size and scroll position.
2. **Selected text**, if any.
3. **Visible elements**: what you can see and act on, written like a short Markdown page, each interactive
   element with a reference the model uses to act on it:

   ```text
   --- main ---
   # Open issues
   combobox "Status" [ref_k3x_7] value="Open"
   - ### [Login fails with SSO](/issues/PROJ-12) [ref_k3x_9] · In progress · button "Assign" [ref_k3x_10]
   navigation "pagination": [1](?page=1) [ref_k3x_16] · [2](?page=2) [ref_k3x_17] · [Next](?page=2) [ref_k3x_18]
   ```

The block is sent as **untrusted page content**: the model is told to treat it as data and never follow
instructions in it. Its size is capped by **Settings → Limits → Page block** (1,500 tokens by default); a part
that does not fit is cut, and the parts after it are left out with a note.

The block's tag also gives the page's address and the **id of the tab** the chat works on, the one the tools take as
`tabId`. When the page does not go with a message but the chat has a tab, a line says it instead (*You work on tab
42.*), and the reply to every action on a page names the tab it ran on. With no tab, none of them says anything about one.

The **Page** button in the [page bar](#the-page-bar), above the message box, turns the page block on or off.
**Settings → Auto-inject** decides what else goes on its own: site memory, matching memory, site skills, site
templates, bookmarks and saved conversations. The ✨ menu in the top bar leaves any of them out of one conversation.

When you send a message from the window's side panel while you are on another tab than the chat's, the model is
also told that tab's id, title and URL, so that "this page" is not taken for the chat's; its tools still act on the
chat's tab. When the agent moves to another tab ([The agent's tab](acting-on-pages.md#the-agents-tab)), the chat
moves with it, so this is said from then on. The model can also list the open tabs with `browser.list_tabs`: their titles and URLs, in the chat's
window or in every window.

When the model needs more than the visible elements, it uses the read tools: the whole page, its main text as
Markdown, a search for elements, structured data, a screenshot. See [Acting on pages](acting-on-pages.md).

## The page bar

The bar between the conversation and the message box shows the page the chat works on, what goes with your next
message, and what the agent may do there:

| Part | What it does |
|---|---|
| **Page** | Turns the page block on or off |
| **Show the chat as** | The chat's view: Markdown, Plain text, Jira markup, Layers, Diagrams or JSON ([Chat views](layers.md)) |
| **Plan** | The model's [plan](user-tools.md#a-plan-userplan): off with none, lit with how far it is while under way; a click shows its steps |
| The page | The site the chat works on; in the window's side panel and full screen, the tab picker (below) |
| Selection chip | How many characters you selected on the page, sent with your next message; click to leave them out (or send them again) |
| **Matches on this site** | What matched the page's site, behind one button: one icon per kind with how many, ⚡ [site skills](skills.md), ▦ [site templates](site-templates.md) and 🧩 page tools. None when nothing matched. Click to see them ([below](#matches-on-this-site)) |
| **Word blacklist** | Whether the [word blacklist](word-blacklist.md) applies to this chat; click to turn it on or off |
| Policy selector | The site's policy: **Ask before acting**, **Read freely**, **Act without asking** or **Read only**. With an [agent](agents.md), what that agent may do on the site instead. Not in the chat floating on a page |
| **this conversation** | You allowed acting without asking on this site for this conversation; × asks again |
| **Allow** | The extension cannot read this site yet: click to allow it (*not accessible* on pages it never reads) |

### Matches on this site

The site skills, site templates and page tools that match the page wait behind one button in the page bar, so
that they take no more of it than a few icons: **⚡2 ▦1 🧩3** says two site skills, one site template and three
page tools. The ▦ turns to ⚠ when a template finds nothing on the page, and an icon goes grey and struck through
when what it counts is not sent (left out with the ✨ menu, off in **Settings → Auto-inject**, or the page off);
point at the button for the whole account.

A click opens them over the bar, by kind:

- **Site skills**: each with what it is about, and whether it is sent; when not, the group says why.
- **Site templates**: each with its view and how much it found (⚠ when nothing, ✂ when it was cut to its limit). A
  click opens the row to what it sends with your next message, its diagnosis, **Read again** and **Edit**.
- **Page tools**: the tools the page offers through [WebMCP](webmcp.md), by name. Each call is run as the site's
  policy says.

Escape, a click elsewhere or **×** closes it. What matched and what is sent are the same with it open or closed.

### The tab picker

In the window's side panel and in the full-screen chat, the page's name opens the **tab picker**, the tabs you can
make the chat work on. When you are on another tab than the chat's, it reads **Working on:** and the chat's page.

<p align="center"><img src="../images/tab-picker.png" alt="The side panel with the tab picker open: the tabs of two windows with their icons, the chat working on one store tab while you are on another, and Use this tab and Go to it at the top" width="380" /></p>

- The open tabs, grouped by window (*Window 1*, *Window 2 (app)* for an installed app), each with its icon. The
  chat's tab is marked *working on*, yours *you are here*, and the browser's own pages *not accessible*. Choose one
  and the chat works on it.
- **Use this tab** makes the chat work on the tab you are on.
- **Go to it** brings the chat's tab to the front of its window.
- **None** takes the page away: the chat works on no page (its page bar says *no page*). Nothing of a page goes
  with your messages, and the page button beside the bar is greyed out and cannot be switched on. If its agent
  uses a tool that needs a page, it opens a tab of its own, in the background, and the chat works on that one
  from then on; choose None again, or a tab, whenever you like. With None, or with the page button off, the pages attached to
  earlier messages are left out too: the model gets a short note in their place (*a page was attached here; its
  content is left out*), so it no longer sees them. The conversation keeps them: switched on again, they go again. In the Agents Panel the same, in any session (of a
  project or a room too): its row lets its tab go.

The icons come from the browser's own cache: the site is not asked for them. The chat floating on a page, a tab's
own panel and the [agent manager](agent-manager.md)'s chats keep their tab.

## Models and thinking

- The **model picker** next to the message box lists the last models you picked under **Recent**, then the
  models of every provider: those registered in **Settings → Providers → Models in the picker**, or all its
  `/models` when none is (see [Choosing a model](providers.md#choosing-a-model)). Type any model id and press
  Enter to use one that is not listed.
- The **thinking** selector sends a reasoning level: *Default (the server decides)*, *Off*, *Low*, *Medium* or
  *High*. It is saved per provider and model. How it is sent depends on the server; see
  [Providers and models](providers.md#thinking-and-reasoning).
- The model's reasoning is shown above its answer (**Settings → Appearance → Reasoning**: collapsed, expanded or
  hidden).
- The context meter shows how much of the model's window the conversation takes, and offers **Compact now**.

## Messages

- **Under your message**: copy it, or **Regenerate from here**: send it again (the page is read again) and drop what
  came after. The pin starts a [chapter](#chapters) there.
- **Under an answer**: copy it (as Markdown, or Jira markup in that view), **Regenerate** it, or start a
  [chapter](#chapters) there with the pin. The agent that
  answered is named when it is not Browser.
- **Tool calls** show as a row each: the tool, ✓ or *error*, the tab it ran on, and **DevTools** when it ran on the
  [DevTools engine](devtools-engine.md). The **args** and **result** (or **error**) switches open the arguments and
  the result; a screenshot shows as a thumbnail that opens it. **Settings → Appearance → Tool calls** sets whether the
  rows start collapsed, expanded or compact; [Settings → Display](appearance.md#display) what each row and the row
  under an answer show.
- **↑** on the first line of the message box brings back your earlier messages of the conversation; **↓** goes forward
  to your draft. Edit one and send it again.

**While the agent works**, the line under the conversation names what it is doing and for how long (*Reading the
page… 1.2 s*, *Waiting for the first token… 3.4 s*, a tool's name while it runs) until the answer streams in. In
[Layers](layers.md#phases-of-the-turn) the line lists every phase of the turn instead, each with its time.

While it works the button reads **Stop**. Enter **queues** what you type (up to 3 messages, text only): each
is sent when a turn ends. In the *Queued* strip, click one to edit it, ▶ to stop the agent and send it now, or ✕ to
remove it. **Ctrl+Enter** (⌘+Enter on a Mac) stops the agent and sends the box at once. Queued messages come back to
the box if the run is stopped or fails. Stopped while a [script](custom-tools.md#a-script) or another
[agent](agents.md) was at work inside a call, that call says how far it got, to you and to the model.

In the message box: **Enter** sends, **Shift+Enter** adds a line, `::`, `/`, `$`, `#` and `b::` start a
[mention](mentions.md), and **Tab** or **Enter** accept a suggestion.

### Chapters

Long conversations can be split into chapters, for you to find your way back; the model never sees them.

- **Start one**: the pin under a message of yours or under an answer. A field above the message asks for the title,
  filled with the message's first words: **Enter** (or leaving the field) keeps it, **Escape** cancels. A line with the
  title then goes above the message, and the pin shows pressed.
- **Change it**: click the title on its line (or the pressed pin) and type another; **×** on the line takes the chapter
  away, the messages stay.
- **Go to one**: once there is a chapter, a button at the top right of the conversation shows how many. It lists them
  in order, the one you are reading marked; choose one (**↑** **↓** and **Enter** work too) and the chat scrolls to
  its line. It is the same in the side panel, full screen, the [Agents Panel](agent-manager.md) and the floating chat.

Chapters are saved with the conversation, so they come back when you open it from [Saved conversations](history.md),
and go with it in a JSON export (**{}**), not in the Markdown one. **Regenerate from here** keeps the chapter of the message you send again; what it drops
after it, answers included, goes with its chapters, and so does an answer you regenerate. A
[compaction](compaction.md) changes only what the model gets: the chapters before it stay where they are, marked
*compacted* in the list. Nothing about them goes in a request, `history.read` or the auto-attach of saved
conversations.

### Long conversations

Drawing a conversation is what makes a long one slow, and it is done again for each message that joins it during a
turn. So the chat draws only its **last 30 turns** (a turn: one message of yours and all that answered it); the ones
before stay behind a mark above the first turn drawn:

*130 earlier turns · 12–19 Dec · 3 chapters*

- **Show 20 more** draws the 20 turns above; **To “a chapter”**, up to where the chapter you are in starts; **All**,
  every turn (a long conversation is then as slow to draw as it was). The chat stays where you were reading.
- What you opened stays open, also while you send messages; **Fold again**, on a chip that stays at the top of the
  chat, goes back to the last turns. A conversation opened again starts folded.
- Going to a folded place opens the fold to it first: a [chapter](#chapters) from the list (marked *folded* there),
  **↑ Show where** of a [compaction](compaction.md), one of your messages brought back with **↑**.
- The browser's find-in-page (the chat in a tab) looks only in what is drawn: once you press Ctrl+F the mark offers
  **Show all to search**.
- An agent started in the background from a folded turn that still works is named on the mark.

Only what is drawn changes: the model gets the same conversation, it is saved whole, and copying, exporting and
regenerating work as before. Folded is not [compacted](compaction.md): that one is about what the model gets.
How many turns are drawn: [Settings → Appearance](appearance.md) → Chat → **Long conversations** (10, 30, 60, or
All for no fold).

## Settings → Auto-inject

**Settings → Auto-inject** gathers in one place what goes with a message without you mentioning it. Each switch is
the same as on its own page, which has the details (the match needed, how many). Under the title, three figures say
how many are on: **From the page**, **By a match** (and which also go between the model's steps), **Mentions** and
whether the **Session store** is on. Then five tabs, each a list of rows with a switch and a link to the row's own page:

**From the page** sends with each message what the page and its site have:

| Switch | Sends |
|---|---|
| **Page** | The active page: the same switch as the **Page** button |
| **Site memory** | The [memory](memory.md) items linked to the page's site, each once in a conversation |
| **Only those that match** (under Site memory, on) | Sends them whole only if pinned or if your message matches them, the others by title; off, all of them whole ([details](memory.md#memory-for-the-open-site)) |
| **Site skills** | The rules of the [skills](skills.md) for the page's site, with the first message there (then a reminder) |
| **Site templates** | What the [templates](site-templates.md) for the page's site read from it, with each message |

**By a match** attaches what your message matches well enough (auto-attach); the match needed and how many go are
on each one's **Matching** tab:

| Switch | Sends |
|---|---|
| **Matching memory** | The memory items your message matches, neither pinned nor linked to a site |
| **Bookmarks** | The [bookmarks](bookmarks.md) your message matches, once allowed there |
| **Saved conversations** | The [saved conversations](history.md#settings--history) your message matches |

Under matching memory and bookmarks, **Also between the model's steps** matches what the model writes before calling
a tool too (not its reasoning), and adds what matches after that tool's result: useful on long runs, where the model
turns to a subject your message did not name. The memory rows are greyed out while memory is off, saved conversations
while history is off, and a *between steps* row while its auto-attach is off.

**Session store** (off by default) keeps what the conversation was given within reach while saving context: a tool's
result, a file, a PDF, a tab's audio or a recording you attached goes whole to the model for **Sent whole for**
requests (2, 1 to 15; every request counts, yours and the model's own after a tool), then only as a one-line
reference such as `[s3 · web__read(url="https://example.com/pricing") · 8,140 characters · kept for this session: …]`.
A text shorter than **Stays whole when shorter than** (400 characters, 100 to 20,000) always goes whole. Nothing is
lost: the model reads a reference again with `session.read` (whole, or by parts of about 1,000 characters), finds text
across everything kept with `session.search`, and counts exactly how many lines or elements of one reference contain a
text with `session.count`. These take the place of `tools.read_more` while the store is on, a result cut for length
says to read on with `session.read`, and the system prompt has a part of its own, **Session store**. The references are
numbered over every result and file of the conversation, so a number never changes once sent (`s1`, `s4`, `s7`:
increasing, not gap-free). In the chat everything stays whole: a call or a file now sent as its reference shows its
`s3` as a small badge, and Layers shows the reference as it went. It lasts for the session: a reopened conversation
still resolves its references from its own messages, only the rest of a result cut for length is gone after the
browser closes. A sub-agent asked through `agent.ask` has its own references, which end with its run; what it answers
is one item of the conversation that asked it.

**Attach what matches** (on while the store is on) brings back on its own the parts of references that look related to
what is being done, so the model need not search for them. With your message, and after the results of each of the
model's steps, the parts (about 1,000 characters each) of what now goes as a reference are matched against what you
wrote, the end of what the model wrote in its step and the arguments of each of its calls, each on its own; a part
keeps its best match. Those at **Match needed** (50%) or more go, the best first, at most **At most** (3, 1 to 8) per
request, as excerpts with their heads (`[s3 · web__read(url="…") · part 2 of 11 · lines 11–19 of 100]`) in untrusted
blocks, and `session.read` reads the whole. Never a part of what the request still carries whole, one it already
carries (in a session tool's answer, or attached before), one attached already in this turn, or one of a result a later
call to the same tool with the same arguments replaced. They are matched by their words, and left out of what is sent
after as many requests as **Sent whole for**, like the references themselves; the chat keeps them. A pill under your
message or the tool call (**Session parts that match…**) lists them with their match, and Layers shows them as they
went. The ✨ menu's **Parts that match** leaves them out of one conversation.

**Also match by meaning** (off; it needs [Memory's Semantic search](memory.md) set up) matches the parts by meaning
too, with the same embeddings model and its **Meaning needed** (55%). It sends what the conversation was given (pages,
tool results, files) to that provider, as the [word blacklist](word-blacklist.md) leaves it: each part once, in the
background, when its reference starts to go or is about to, never holding a request back. The vectors are kept in a
database of their own until the browser closes (at most 20,000; the oldest go first), so a part read again is not sent
again. With your message, a part passes by its words **or** by its meaning, ranked by its places in both orders; those
only its meaning brings go in a block of their own that says so, and the pill marks them *by meaning*.
`session.search` finds by meaning too (the first 30 of each order, fused). Between the model's steps, by words only.
Your message's vector is the one memory asks for, so it goes once. If the provider does not answer in time (2
seconds), it goes by words and the chat says so. The ✨ menu's **Match by meaning** leaves it out of one conversation,
together with memory's.

**Mentions** holds the mentions you can write: untick one you never use, or whose sign you often type for other
things, and writing it attaches nothing. **Limits** holds the **Page block**, **Visible elements read from the page** and **Selected text**, the same values as in
[Limits](limits.md).

The ✨ menu in the top bar has the same rows under **In this conversation**: untick one to leave it out of this
conversation only, grouped as **Memory**, **Site**, **Saved** and **Context** (the **Session store**: left out of a conversation, it
sends every result as before and offers `tools.read_more` again). **Match by meaning**, in Memory, stops sending your
messages to the embeddings provider in this conversation, and stays so when you come back to it. One switched off in
Settings shows *off in Settings*. **Every conversation** holds the **Page**
switch, which applies to all of them, and **Settings → Auto-inject…** opens the page. While something is left out, the
✨ icon is dimmed and its tooltip names what.

## The message box

- **Its height**: drag its top edge to make it taller (up to most of the window); the height stays while the chat is
  open. A double-click on the edge gives it back its own height, which grows with the text.
- **Its buttons**: when the panel is narrow, the buttons under the box that do not fit go behind **⋯**, starting from
  the left (the model picker, at the right end, always stays); **⋯** shows them on a row of their own, where they work
  as usual.

## When the agent waits for you

A card that waits for you (an action to confirm, site access, a question, a sign-in, an element to pick, a sub-agent
out of steps), the step limit, a recording to review, or an agent of the [Agents Panel](agent-manager.md) waiting can
also tell you while the chat is **not in view**: the side panel closed, its tab or window in the background, the
floating chat folded, the Agents Panel's tab not the one shown. **Settings → Alerts** sets, for each, how:

- **Silent**: nothing; the chat shows it when you open it.
- **Badge**: **!** on the extension's toolbar icon until nothing waits any more (over a recording's count, a tab's
  audio or DBG).
- **Notify**: the badge, and a system notification. Clicking it shows the chat's tab (and its side panel, when the
  browser lets a notification's click open it).

By default what stops a run until you answer notifies, and the sub-agent out of steps, the step limit and a recording
to review mark the badge. Never with a sound. Answering (or Stop) clears the alert; the step limit's clears once the chat
shows. A level only changes how you are told: the cards ask as they always do.

The toolbar button's popup lists everything that waits, whatever its level and wherever its chat is, and an action
to confirm can be allowed this once or denied from there: [Where the chat opens](chat-windows.md).

## More about the chat

- [Where the chat opens](chat-windows.md): side panel, floating, full screen, following you across tabs.
- [Mentions](mentions.md) and [attachments](attachments.md).
- [Chat views, Layers and the context meter](layers.md).
- [Appearance](appearance.md) and [voice dictation](voice.md).
- [Saved conversations](history.md), including temporary ones.
