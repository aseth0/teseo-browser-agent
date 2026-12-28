# Compaction

Long conversations outgrow the model's context window. **Compaction** shortens what is *sent* to the model; the
chat and the saved conversation keep every turn whole. A line in the chat marks where a conversation was compacted,
and **Compact now** in the context meter runs it by hand.

A compaction replaces **everything said so far** by a summary a model writes of it: what you asked, each of your
messages, what was done and found, the errors met, what is pending and what was being done. From then on the model
gets that summary in place of the conversation, with a line it cannot miss saying how many turns it stands for
(*this conversation has 6 turns before this point, t1 to t6, that are not shown to you*); with the
[session store](chat.md#settings--auto-inject) on, it can still read those turns and their long results back.

It runs the same way, whoever starts it:

- **On its own**, once the context reaches **80%** of the window, before your message. In the middle of a turn,
  between two of the model's steps, only as a last resort: once the window is nearly full (**95%**). The turn then
  goes on from the summary.
- **You**: **Compact now**, in the context meter; in the box beside it you can write what the summary must keep.
- **The model**: with **`chat.compact`**, when you ask it to, when it is told the window is filling up, or before it
  starts something unrelated. It compacts at once and goes on with the task.

When summaries are off, or the summary cannot be written, the conversation so far goes **trimmed** instead: its page
blocks, long tool results, screenshots, long answers and arguments are left out (anything under 400 characters stays;
the arguments of a call that failed stay while no later call to the same tool has worked).

Besides compaction, during a long turn what the model read earlier in the same turn is shortened: only the latest
tool results, screenshot and page elements go whole. And what the model has already seen unchanged (the same page
block, the same skill) is sent as a short note pointing to the earlier copy.

The model is also told, at the end of each request, how much of its window it has used, and from 70% on that the
conversation will soon be compacted and that it may call `chat.compact` itself at a good point.

Every threshold and option is in **Settings → Compaction** (below). For the details, see
[how context is built](../context.md) and [how compaction works](../compaction.md).

## Settings → Compaction

At the top, **Compact on its own** (on): before a message, once the context reaches the threshold; between the steps of a turn, only once the window is nearly full (95%, or the threshold when it is higher). Off, only
**Compact now**, in the context meter, and the model's `chat.compact` compact (in the box beside Compact now you can write what the summary must keep, for example "the prices found and
what is still pending"). Under it, four figures: the threshold (80% of the window), what a compaction covers
(everything so far), the summary and its model, and how many of the settings that save context are on. Every setting
in this section saves context. The defaults suit most models; change them when the context meter shows conversations
filling up too fast, or when the model loses track of what it did earlier. Then five tabs.

**When**, three cards:

| Card | Default | What it does |
|---|---|---|
| **Threshold** | 80% | 30 to 99. Lower it for a model that gets worse long before its window is full. |
| **Window if unknown** | 72,000 tokens | Used when the server publishes no window and none is set in the context meter. 0: no compacting on its own for such models. |
| **Tell the model its context use** | Always, from 70% | A line at the end of each request: *[Context used: 45,210 of 128,000 tokens (35%).]* From the threshold (30 to 99) on, it warns the window is filling up and names `chat.compact` (or, for an agent without that tool, asks the model to write down what it still needs). **Past a threshold**: only the warning. **Off**: nothing. Never sent when the model's window is unknown, and never kept in the conversation. After it, or alone when it is not sent, a line that is always there counts the rounds of tool calls the run has made out of its limit: *[Tool rounds: 3/15.]* (Continue ▾ starts again from 0 out of the steps you picked). |

**Summary**: how the conversation so far is compacted.

1. **Summarize** (on): the **Model that summarizes** (*The chat's*, or one of your providers with a **Model** id, for
   example a small, cheap one), **At most, words** (1,500 by default, 50 to 6,000), and the text that asks for the
   summary, editable as in [Prompt preview](prompt.md#prompt-preview).
2. **Not summarized: leave out**: what goes instead of each part when there is no summary (summaries off, or the
   request failed), a box for each, all ticked: page blocks (the page, site templates, page values, mentions), tool
   results longer than a few lines, screenshots, long replies of the model (their first 1,000 characters kept), long
   arguments of tool calls, and the site skills and memory attached earlier (they go again with your next message
   while they still apply). The model that summarizes does not get them either, but the replies and the start of
   each tool result.

**During a turn**: in one turn the model may call tools many times, and each request carries everything before it.

- **Latest results sent whole** (2, 1 to 15), with its switch, **Leave out what the model read earlier in the turn**
  (on): an earlier result goes as a note saying the tool can be called again. The results of the latest step (calls
  made at once) and the latest skill and reference read always go whole.
- **Short ones always whole**: earlier results up to 400 characters (100 to 20,000) are never left out.
- **Only the latest screenshot** and **Only the latest page elements after an action (click, type, navigate…)**, both on.

With the [session store](chat.md#settings--auto-inject) on, the tool results inside a turn are handled by it: each goes
whole for its number of requests, then as a reference the model reads again with `session.read`, never as a note to call
the tool again (the tab says so). The cards above then apply to screenshots, page elements and the session tools' own
results. When a request would not fit the model's window, every result but those of the latest step goes as its
reference at once; and a result or file in the turns a compaction trims goes as its reference too, instead of a note
that it was left out, so the model can still get it back. Its parts attached on their own (**Attach what matches**)
are left out after as many requests as the references.

**Don't resend**: what goes with your message the same as before goes as a short note pointing to the earlier copy,
while the model still sees that copy whole; once compaction trimmed or summarized it, the content goes whole again.
Four switches, all on: **The page block** when the page is the same; **Site templates and site skill values**;
**Mentions** (`#conversation`, `b::bookmark` and `/skill`); and **Attachments** (files, recordings and images you
attach again).

**Limits and texts**: **✂ Limits** sets **Conversation sent to be summarized** (60,000 characters, the same value as
in [Limits](limits.md): of a longer conversation the oldest part is not read for the summary; raise it for a model with a large window); and the texts the model gets, as in Prompt preview.

The chat and the saved conversation keep everything whole, whatever these options leave out. A plan with steps left, unless you
closed it, still goes to the model after a compaction, whatever it summarizes or trims.
