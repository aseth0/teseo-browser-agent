# Agents

An **agent** is a profile you talk to in the chat: a name, instructions, and only the tools, skills, sites and
model you give it. A page that tries to steer an agent can reach nothing else. Choose the agent next to the model
picker; manage them in **Settings → Agents**.

<p align="center"><img src="../images/settings-agents.png" alt="Settings → Agents: the built-in agents and two of the user's" width="820" /></p>

## Built-in agents

| Agent | What it is |
|---|---|
| 🌐 **Browser** | The chat as always: every tool switched on in Settings → Tools, every skill switched on, every site with its policy. You can edit its icon, description, instructions and memory ([Editing Browser](#editing-browser)). |
| ⬜ **EmptyAgent** | Only your system prompt: no tools, skills, sites, page or memory. A plain chat with the model. |
| 🛠️ **Builder** | Creates, updates and deletes skills, site templates, custom tools, page widget actions and agents, each reviewed by you. **Off** until you switch it on. |

While Builder is on, the tools that create things are **Builder's alone**: Browser is not offered them, and no
agent can hand them out. Making things becomes a deliberate step: you switch to Builder to make them.

## What an agent holds

| Field | |
|---|---|
| **Icon** and **Name** | |
| **Model** | A provider and model of its own, or *The chat's model* |
| **Description** | What it is for. Other agents read it to decide whether to ask it. |
| **Instructions** | Added after your system prompt. `{{about_user}}` inserts **Settings → About you**. |
| **Memory** | *External* (what it saves, every agent sees) or *Internal* (its alone) |
| **Tools** | Only those ticked; tools added later are not given to it |
| **Skills** and **Site templates** | By name |
| **Sites** | Each with its policy: *Ask before acting*, *Act without asking* or *Read only*. The chat opens with this agent on those sites. |
| **Only its sites** | It uses no other site, not even to read the page you are on |
| **Voice** | The [voice profile](speak.md#voice-profiles) its answers are read with (none: the default), and **Speaks on its own**, which offers it `speech.say` (off by default) |
| **Other agents** | *Can ask* other agents; *Can be asked* by them |

Agents can be reordered by dragging, switched on and off, and exported or imported as JSON, all of them or those
you choose with **Select** ([Backups](settings.md#backups)); imported ones arrive switched off.

### Editing Browser

Browser's editor has the same fields, with a difference: its tools, skills and site templates are those switched on
in **Settings → Tools**, **Skills** and **Site templates**, and changing them here changes them there. Its sites are
those of **Site policies**, and its name stays. Its **Voice** is kept like any agent's. Its **Can ask** and **Can be asked** work as any agent's: turn on
**Can be asked** to let your other agents hand Browser a task, with every tool and site it has.

The agent picker next to the model picker lists your agents in this order, then **Manage agents…**, which opens
Settings → Agents.

## Agents asking agents

An agent with **Can ask** gets a tool to hand a task to any agent with **Can be asked**, itself too (another run
of it, with a task of its own). The asked agent:

- runs with its own model (or the caller's), tools, sites and instructions;
- gets the task as its only message, without the conversation;
- works in a background tab of its own, opened the first time it uses a tool that works on a page (one that only
  asks a server or its memory opens none), and closed when it ends, unless the agent
  [asked to keep it](#a-tab-an-agent-keeps-open).

You can point the model at one yourself: `@agent-name` in a message asks it to ask that agent ([mentions](mentions.md#agents)).

The task comes as a **brief**: what to do (`task`, the only field required) and, when the caller fills them, what is
already known (`context`), what it must not do (`constraints`), when it is done (`done`) and what to send back
(`report`). The asked agent gets each field given in a section of its own (*Already known*, *Do not*, *Done when*,
*Send back*), then is told to end its answer with what it did and what it could not do or verify. Each of these
texts can be edited in **Options → Prompt preview**.

Only its final answer comes back, as untrusted content, followed by how many tool calls it made and how many failed
(counted by Teseo, not written by the agent); the chat shows its run as it goes. Agents can nest up to three levels
deep.

In the side panel's chat and in the chat on a page, an agent asked is also listed with the
[agents working in the background](#agents-working-in-the-background), from the moment it is asked: its row in the
top bar's panel of agents, its card, its session to open and write to, its conversation in the history under the chat's. The call that
asked it waits for its answer meanwhile. Once it has answered (or failed, or was stopped) its tab closes, if it opened
one, and it stays listed until you remove it; written to again from its session, it opens a tab anew at the page it
was at. One [it asked to keep](#a-tab-an-agent-keeps-open) stays open until then. Stopping the chat's turn stops it too, and **Stop** on its row ends the call, which tells
the caller that you stopped it. When it was the chat you stopped, the call's result says how far the agent got (the tools it
called, what they answered and what it wrote), and its run stays under the call. Its questions (an action to allow, its step limit) show in its row and as cards
named by its agent. In the Agents Panel, and for an agent asked by an asked agent, it runs inside the call only, as
before, and its tab closes when it ends; one it asked to keep stays until you close it, as there is no row to
remove the agent from.

If the asked agent runs out of rounds of tool calls before it finishes, a card asks you: **Continue** lets it go on
where it was, with as many rounds again; **Stop** (or stopping the chat) gives the caller what it has, with a note
that it stopped early.

### A tab an agent keeps open

An agent on a tab of its own can ask, as it opens a page (`browser.navigate` with `keep_tab: true`), for that tab to
stay open when it ends: for you to see, or go on with, what it leaves there (a form filled in, a page it found). The
card of that navigation says **Keeps its tab open** among its fields. The tab then stays however the agent ends, and
closes when the agent leaves the list of agents: when you remove it, or with the chat that started it (another
conversation, the side panel closed). A later navigation with `keep_tab: false` undoes it; one that does not say
leaves it as it was. The model decides, so say it in your message when you want it. The chat's own agent opens
[new tabs](acting-on-pages.md#the-agents-tab), which stay open anyway, and is not offered it.

## Agents working in the background

`agent.ask` holds the turn until the other agent answers. In the side panel's chat and in the chat on a page, an
agent that **Can ask** also gets `agent.start`, `agent.wait` and `agent.send` (see the
[tool reference](tool-reference.md)), to hand a task out and go on with its own work:

- **`agent.start`** starts an agent with a brief, as `agent.ask` does, and returns at once. A card asks you first,
  every time. The agent started begins with no page: if its task needs one, the brief gives its address, and the
  agent opens a background tab of its own the first time it uses a tool that works on a page (one that only
  thinks, or asks a server, opens none). Under the call, the chat shows that agent's run as it goes (what it
  writes, its tool calls), as under an `agent.ask` call; it is only shown: the chat's agent is told only its
  answer.
- **`agent.wait`** waits until those it started have settled, or with `any` until one has (or only checks), and gets
  their answers.
- **`agent.send`** gives one of them another message.

The **agents** button at the left of the chat's top bar (after the title, where there is one) lists them. It is off
while the conversation has started none; once it has, it is lit with how many, and marked with how many need you (an
action to allow, a question, *waiting for you*). A click opens its panel under the top bar, a row for each (one that
ended stays until you remove it: its tab closes when it ends *done*, unless it [asked to keep it](#a-tab-an-agent-keeps-open), and stays, for you to see where it was, when it
failed, was stopped or waits for you; written to again, it opens a tab anew at the page it was at, loaded again); a click outside or **Esc** closes it. Under each row's dot, an **info** button shows its card when pointed at, and a click keeps the card shown: what it waits for, how far it is (step, time, tool calls,
tokens), its last tool and its task, with **Stop** or **Remove**, and **Allow** / **Deny** when it asks
to allow an action. In the panel, each with its agent, its task and how it is (*working*,
with its last tool and step; *waiting for you*; *done*; *failed*; *stopped*). Clicking a row opens its session in the chat itself, showing that agent's conversation in place of yours, under a band that
names the sub-agent, says what it waits for and since when (*waiting for the model · 35s*, *running its tool · 2m*)
and brings you back (**← the chat's agent**). The button stays there, the row of the one you are in marked in its panel: click another to go to it. It is a chat as any: what it writes shows as it works, what it asks you
shows as cards, and what you write goes to it (while it works your messages queue, as in the chat). **Stop** stops
its turn; write to it again and it goes on. The chat's menus are there, turned to that agent: its tools and MCP
servers, its model and thinking, its context; a change to them reaches it from its next turn after the chat's own
agent runs again. Another conversation or another agent is not chosen from there; **■** stops its turn (asking first); **✕** takes one that ended out of the list. An action it asks you to allow shows under its row (which says **Asks you**), folded to one line: the tool, what it does, the site. A click on the line unfolds it into its whole card: each field, a comment for the model, **Edit** where it can be edited, **Allow**, **On this site ▾** for *in this conversation* and *always*, and **Deny**. A plain action on a site (a click, a short text, opening a page) can also be answered on the line itself (**Allow**, **Deny**); one with something to read first (a long text, code, a diff, a field to edit) has only **Review**, which unfolds it. One that asks two things has a line for each. The same lines show at the end of the chat, each led by *↳ (its agent)*, so you see them with the panel closed. Answered in one place, it goes from both. Anything else it asks (site access, a question of a tool, its step limit) shows as a card in the chat, named by its agent, whether or not a turn is running.

Once one has answered, failed, or waited for you for half a minute, and the agent that started it was not told by an
`agent.wait`, the chat is told between its turns and its agent goes on by itself, as in the
[Agents Panel](agent-manager.md#agents-that-start-agents): a muted line (*↳ Builder · Compare the prices answered*,
with **Open** for its session), the signal alone, never the answer. The same two limits apply (**Settings → Limits**):
three agents at once, and five notices until you write again.

Each one's conversation is saved in the [history](history.md) under the one that started it (not in a temporary
conversation, nor with the history off), and in its [project](agent-manager.md#projects) if it has one: they move
with it to another. They belong to the chat that started them: opening another conversation,
starting a new one, or closing the side panel (or the tab of a chat on a page; they go on while that page loads
again) stops them; what they had done stays in the history. Those started get none of these tools: one level only. For work that should outlive the chat, with
a chat of its own for each agent, use the [Agents Panel](agent-manager.md).

## Letting the model build agents

With Builder (or Browser, when Builder is off), the model can create or update agents with `agents.save`. You
review every save, an update as what changes. A model-built agent never gets *Act without asking* on a site, the
tools that create things, its own model or *Only its sites*: those are yours to set.
