# Compaction: what it does

How the extension keeps a conversation within the model's context window. A compaction replaces everything
said so far by a summary; the other savings act on every request. All of them change only what is **sent**:
the chat and the saved conversation keep every message whole. The wider map of a request is
[context.md](context.md).

## 1. When it runs

One compaction, started three ways:

- **On its own** when the context has reached the threshold (Settings → Compaction, default **80 %**) of the
  model's window: **before a message** (`entrypoints/sidepanel/useCompaction.ts` `beforeSend`) and **between the
  steps of a turn**, once a step's tool calls ended and the next request would reach it (`core/agent-loop.ts`
  `compactAfter`, `background/run-compact.ts`). Not again until the run has gone on 6 messages since the last one
  (a summary that alone leaves the context over the threshold is not written at every step).
- **By hand**: "Compact now" in the chat's context meter, with what you write in the box beside it as
  instructions for the summary (`compaction.summary_instructions`).
- **By the model**: `chat.compact` (optional `instructions`), offered to every agent with the user tools. The run
  compacts as that step's calls end, before the next request, also with "Compact on its own" off; the turn goes
  on from the summary. Had the run not compacted (it was stopped meanwhile), the side panel does when the turn
  ends (`compactCall`).
- **The window** is the model's as the meter knows it (set for the model, learned from a "too long" error,
  published by the server, set for the provider), else Settings → Compaction's window for an unknown one
  (default **72,000 tokens**; 0: it never compacts on its own then).
- **Who summarizes**: the model set in Settings → Compaction, else the chat's (a run's own, for an agent asked).

## 2. What it does (`context/compaction.ts` `compactionStep`)

Everything so far, the turn in progress too, goes **summarized**: the summary takes its place (§4). With
Summarize off, no model to write it, or a summary request that failed, everything so far goes **trimmed**
instead (§3), and the chat says so. Nothing to compact: nothing was said since the last compaction, or
(trimming) it would save nothing.

It aims at **half the threshold** (40 % of the window by default); left over it, the divider says how short it
fell (`short`: where it got, the target, and what the system prompt and tools take).

A conversation compacted by an earlier version (the turns before the latest few trimmed or summarized, the
compaction kept on the first message left whole, some with `inner`) goes on being sent as it was.

## 3. What a trim leaves out (`trimMessages`)

What goes when a compaction is not summarized, and what the model that summarizes does not get either.
Each as a note, `compaction.trimmed`: `[{what} left out to save context: {chars} characters]`.
Settings → Compaction → Summary → "Not summarized: leave out", every one on by default:

| Part | Setting | What goes instead |
|---|---|---|
| Page blocks (the page, site templates, page values, mentions) over 400 chars | `pages` | `page content` note |
| Tool results over 400 chars (what went after them between steps stays) | `toolResults` | `the result of <tool>` note |
| Screenshots, and your images | `screenshots` | `a screenshot` / `an image` note |
| The model's replies over 1,400 chars | `replies` | their first 1,000 chars, then `the rest of this reply` note |
| Tool-call arguments over 400 chars (JSON) | `toolArgs` | `{"left_out": "<the arguments of this call note>"}` |
| Site skills and memory attached to your messages, over 400 chars | `attached` | `the site skill <name>` / `the skill <name>` / `memory items` note |

Never trimmed: **your typed text**, and short parts (under the sizes above). A compaction stores the
parts it trimmed (`Message.compaction.trimmed`); one made before `replies`, `toolArgs` and `attached`
existed goes on leaving those as they are, so its requests stay the same (prompt cache).

## 4. The summary

- Everything so far goes to the summarizing model as a transcript (`summaryInput`: trimmed as above,
  but with the model's replies whole and the first 2,000 characters of each tool result), with
  `compaction.summary_request` (what was asked, each of your messages, what was done, errors, what is pending,
  what was being done and the next step), at most `maxWords` (default **1,500**). A transcript over
  Settings → Limits' size loses its oldest part, never the summary of an earlier compaction, which goes first.
- What the model then gets in place of the conversation, in one block (`compactedView`):
  1. `compaction.summary`, and in the same part `compaction.hidden`: *[Compacted: this conversation has N turns
     before this point, t1 to tN, that are not shown to you. The summary above stands for them.]* N counts every
     turn of the conversation, the one in progress too.
  2. With the session store on, what stays reachable behind it (`session-store/turns.ts`): the references
     (`s3`…) and that the turns `t1`…`tN` are read with `session.read` and searched with `session.search`.
  3. `compaction.plan`: the latest plan with steps not done and not taken away by the user, built from the
     whole history on each request.
  4. Compacted during a turn: `compaction.continue`, to go on with the task.
- Between turns that block goes at the start of your next message; during a turn it is a message of its own
  (role user), and the run's next steps follow it. The call to `chat.compact` and its reply are behind the
  summary with the rest.
- The system prompt gets `system.compaction` (what a summary block is).

## 5. Where it is kept, and the cache

- The compaction is stored on the last message it covers (`Message.compaction` with `through`: the turn's
  answer, or during a turn the step's results), with when, how many turns, the summary, the instructions,
  and tokens before and after. The chat draws a divider after that turn ("Compacted · N turns · ~X → ~Y
  tokens · summarized"); opened, it shows the summary.
- `compactedView` rebuilds the view from it on every request, the same way each time: what goes before the
  later messages does not change from then on (the server's prompt cache breaks once).
- The repeated-call guards (`core/repeated-calls.ts`) count only the calls after it: a read made again after
  the conversation was compacted is not a repeat.

## 6. What goes again after a compaction

What goes once per conversation is judged on what the model **still sees whole** (`seenWhole`), not
on the stored history. So a site skill, the memory for the site, memory changes, and the auto-attached
memory, bookmarks and conversations that a compaction trimmed or summarized go again with your next
message while they still apply. "Don't resend" notes stop pointing to copies that are gone.

## 7. The other savings, on every request

- **During a turn** (`context/in-run.ts` `shortenRun`, Settings → Compaction → During a turn): only the
  latest **2** tool results of the turn whole; earlier ones over 400 chars, older screenshots and older
  page-element lists as `run.left_out` notes; the results of calls not safe to repeat (writes, an
  agent's or the user's answer) stay whole.
- **Near the window** (`squeezeRun`, `core/agent-loop.ts`): a request estimated over **90 %** of the
  window goes with only the latest result whole (even with "During a turn" off), then also the turns
  before trimmed with every part above, and the results not safe to repeat as `run.left_out_kept`. A server's "too long" before the answer started sends it once
  more that way, and the rest of the run's requests too; the chat says so, and the window the server
  names is learned. Main chat and sub-agents alike.
- **Context used** (`context/usage-notice.ts`, Settings → Compaction → When): at the very end of each request
  (after the last tool result, or in your message), only in what is sent, `run.context_used`, and from the
  threshold (70 %) on `run.context_nearly_full` (which names `chat.compact`; `_no_compact` for an agent
  without it). Its numbers are the request's estimate as `core/agent-loop.ts` `fitView` corrects it, of the
  request as sent (session store references and the index after a summary included). None on a 'default'
  window. The repeated-call guard compares the results sent without it.
- **Tool rounds** (`run.tool_rounds`, `context/usage-notice.ts` `toolRoundsLine`): on every request of a run,
  after the context-use line (its own line) or alone, *[Tool rounds: {used}/{max}.]*: the loop's step (0 on the
  first request; a request sent again within a step keeps its number) out of the run's `maxSteps`. `core/agent-loop.ts`
  passes both to `LoopContext.atEnd`; `background/run-setup.ts` `atEndOf` words it. Only sent, like the line above,
  and not counted in the request's estimate either.
- **Don't resend** (`context/dedupe.ts`, Settings → Compaction): a page block, site template output,
  `::site` mention or site skill values the same as the last one, and a mention, file, recording or
  image the same as one earlier, go as `context.unchanged` / `context.already_attached` while the
  model still sees that copy whole.
- **Memory kept per conversation** (`memory/prompt.ts`): the system prompt keeps the memory it started
  with; what changed since goes with your message (`memory.changes_block`).
- **Tools on demand** (`tools/load.ts`): `tools.load` instead of a group's tools, offered once the
  model loads them, for the rest of the conversation. The tools that create things for Default
  (Settings → Tools, on by default: about 7,000 tokens less in every request), and an MCP server's
  set so (Settings → MCP servers → On demand, not the default), for every agent. With the
  first come the skills that guide them (`CREATE_SKILLS`, while `skills.load` is offered: left out of
  the system prompt's skills while the group is held back, `heldSkills`, from the same groups as
  `withOnDemand`; named at the end of their group's line by `tools.load_group_skills`, how to use them once by
  `tools.load_skills_note`, and in the reply once loaded by `tools.load_skills`) and the whole `templates.run` (until then `TRIMMED`:
  its own description `tools.templates_run_saved`, `views` only named, a call with it refused with
  `tools.load_first`; in the same place, so the cache prefix holds). The previews (`ui/request-parts`
  `requestAs`) offer the same.

## 8. Not done

- With "Compact on its own" off or the model's window unknown and none set, a run near the window is only
  shortened (§7).
- The transcript a summary is written from is capped (Settings → Limits, 60,000 characters): of a longer
  conversation its oldest part is not read, but an earlier summary.
- Token counts are estimates (by script and image size, corrected per model from what its server
  reports: [context.md](context.md) §4), unless the server reports usage.
