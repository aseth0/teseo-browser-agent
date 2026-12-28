# Chat views, Layers and the context meter

## Show the chat as

The **Show the chat as** menu shows the conversation as **Markdown** (the default), **Plain text**, **Jira
markup** (copying an answer copies it in Jira's markup), **Diagrams**, **Layers** or **JSON**.

**JSON** shows, in place of the bubbles, the messages the next request would carry, as the model receives them (the
system prompt and the page blocks included, not the tool definitions), as a JSON tree in the code blocks' colors:
each object and array folds, a long text shows its start and **more characters** for the rest. **Copy the JSON** and
**Download the JSON** take it whole.

## Layers

**Layers** shows what really happened on each call to the model. Each message line ends with the call's usage (*↑
tokens* sent, *↓ tokens · seconds* received) and a chip that opens its layers:

- **Received**: what came back, piece by piece: reasoning, text, tool calls.
- **Sent**: the whole request: the system message, every message tagged *New* or *resent* with its token count, and a
  summary of the tool definitions sent (with a table by group and **Copy the tool definitions (JSON)**). A request
  sent after a [compaction](compaction.md) says so. Its **JSON** view shows the request as a tree whose objects and
  arrays fold, in the code blocks' colors.

**Highlight where the text comes from** colors each part by its origin, with a legend:

| From the web | From the extension |
|---|---|
| Page block · Site templates · Site skill values · MCP results · Saved conversations · Page tool results | Your message · Memory · Skills · Other extension values |

Everything in the left column is untrusted: it comes from pages and servers. The colors can be changed in
**Settings → Appearance**, which also chooses whether every message's layers, and the highlights, start shown.

Layers is the place to see why the model did what it did, how big each request is, and whether a skill, template or
memory item went where you expected.

### Phases of the turn

While the turn runs, the chat's waiting line (the *…* of the other views) becomes **Phases of the turn**, folded
into one line that names the phase going on unless set to **Expanded** (a click opens it): every
step between sending your message and the last token, in order, each with what it did, how long it took and a bar
of its place in the turn; the one going on counts up. Once the turn ends the list is kept under your message:

| Phase | What it covers |
|---|---|
| **Compacting the earlier turns** | When the context reached the threshold before your message went ([compaction](compaction.md)) |
| **Starting the agent** | From the panel sending the message to the agent starting on it |
| **Setting up** | The provider (and its site access) and what the agent works with: skills, templates, memory |
| **Listing the tools** | The tools offered to the model, and the MCP servers that could not be reached |
| **Preparing your message** | Under it, each source that attached something: memory by meaning, site skills and memory, the sites, skills, conversations and bookmarks mentioned or matched, the site skill values and templates, the page itself; and *Matching the tools*, when [tool matching](tools.md#matching-which-tools-reach-the-model) is on: how many groups were recommended, offered and held |
| **Model call N** | Under it, *Waiting for the first token*, *Reasoning* and *Answer* as they take turns; a call sent again (without tools, or shortened) says so |
| A tool's name | Each tool call; *Waiting for your confirmation* under it when it asked you |
| **agent.ask** / **agent.start** | An agent asked or started: under it, the asked agent's own phases; it says how many model and tool calls it made |
| **Attached after the results** | Memory, bookmarks or the plan reminder added between the model's steps |

Under your message the list is folded into one line: how many phases, how long the turn took and the slowest
phase. Click it (or the list in the waiting line) to open or fold it; Settings → Appearance → Layers → **Phases of
the turn** leaves the list open instead, or hides it. The phases are kept in your
message, so a saved conversation shows them too; a turn that was stopped shows *not ended* on what was still going.
A turn continued after the step limit adds its phases after the first run's.

Open, the phases show as a **List** (the rows above) or as a **Flow**, with the switch at the top of the block;
the view you pick is the one the next blocks open with. The Flow draws the turn top to bottom, with the same zoom
controls as the [Diagrams view](appearance.md#diagrams):

- your message first, then one **Setup** node for starting the agent, setting up and listing the tools (with
  their total time); compacting the earlier turns keeps a node of its own;
- **Preparing your message** as a group, with a node for each source that attached something and what it attached;
- each **Model call** as a node with its time, its model, and how long it waited for the first token, reasoned and
  answered;
- one tool call between two model calls as a node; several as one group (**3 tool calls**). A call that asked you
  says how long it waited for your confirmation;
- **Attached after the results** as a node; an agent asked or started as a group of its own phases, drawn the same
  way;
- the **Answer** last, once the turn ended on it.

While the turn runs the Flow grows and the phase going on is outlined in the accent color; a stopped turn shows *not
ended*, with a dashed outline, on what was still going. When a long turn has had its earliest phases dropped (a
message keeps its latest 300), the Flow says so at the top.

## The context meter

The ring next to the message box shows how much of the model's context window the last call used (a token count
when the window is unknown); it turns to a warning at 80%. A ✂ mark means something was cut to a limit this turn.

Click it for the details:

- the model, the tokens used and its **context window**, with where that number came from (published by the server,
  learned when the server refused a longer request, set for the provider, or set by you). **Set it** (when unknown)
  or **Change** asks for the window of this model in tokens: **Save** keeps it, **As found** forgets the one you set
  and goes back to where it came from. Set it when the server publishes none, so the meter and
  [compaction](compaction.md#settings--compaction) count right.
- how much the last request grew since the call before, and a small chart of the input of every call of the
  conversation, with the compactions marked (dashed) and the window when it is in sight; under it, how many calls and
  the first request;
- whether the count was reported by the server or estimated, and how much of it the server's prompt cache served,
  when it says;
- the last request split in two, with what each part changed since the call before:
  - **Sent again with every call**: the tool definitions and the system prompt. The tool definitions unfold into
    their groups (as the tools menu groups them: Browser, Memory, an MCP server, a page's WebMCP tools…), and each
    group into its heaviest tools, each one a link to it in **Settings → [Tools](tools.md)**;
  - **Grows with the conversation**: page blocks, tool results, your messages and the model's answers, site skills,
    and how much of it is images; **Settings → [Limits](limits.md)** shortens page blocks and tool results.

  The split is estimated (about 4 characters a token). A conversation opened again shows it after its next call;
- **Compact now**, which [compacts](compaction.md) the conversation at once, with how much trimming the earlier turns
  would take out (a summary takes out more), and a link to **Settings → Compaction**;
- **By origin**, folded: the last request in the Layers colors, and the last response;
- what was cut this turn (**Settings → [Limits](limits.md)**);
- the session's totals: model calls, input tokens (and how many came from the prompt cache), output tokens (and how
  many were reasoning).
