# When the model asks you

Some tools let the model involve you in the middle of a task, instead of guessing.

## Questions: `user.ask`

The model asks 1 to 4 questions in a card titled **The model asks**:

- **One choice** (radio buttons) or **several** (checkboxes), each with an **Other…** field for your own answer;
- **free text**.

<p align="center"><img src="../images/user-ask.png" alt="The side panel: a card titled The model asks, with a color and a size to choose, and the plan button lit in the page bar, one step of three done" width="380" /></p>

**Send answers** once you have answered at least one; **Skip** dismisses the card and tells the model you skipped. The
chat keeps a one-line summary of your answers.

*"Which of these three flights should I book?"* · *"Ship to your home address or to the office?"*

## Pointing at something: `user.pick_element`

When it is easier to show than to describe, the model asks you to click an element. A banner on the page shows its
request (*Click the element you mean*), an outline follows your mouse, and your click selects the element instead of
activating it. Press **Esc** on the page, or **Cancel** in the chat, to give up. Only your own clicks count: the page
cannot pick for you.

## A plan: `user.plan`

For a task of several steps or phases, the model shows a plan and ticks it off as it goes. The latest plan is behind
the **plan** button of the page bar, beside **Show the chat as**: off while the conversation has none, lit with how far
it is (*2/5*) while it is under way, and quiet with *✓* once every step is done. A click opens it over the bar (*Plan ·
2/5 done*), with the task's goal in one sentence when the model gives one, and each step pending, in progress or done,
with a short detail under it when its title alone does not say it. Behind the list, faint, the steps are drawn as a
small flow: a node each, filled once done and outlined while in progress. A click outside or **Esc** closes it. Its **✕** takes it away: it
stays in the conversation and stays away when you reopen it, the button is off, the model is no longer reminded of it,
and the next plan brings the button back. When the model has
made 8 tool calls without updating a plan with steps left, it is reminded of the plan (a *Plan reminder*
pill on that call), and again every 8 more; every 20 tool calls in the turn it is reminded even if it kept updating it.
Both numbers are in [Settings → Limits](limits.md). When it has gone 3 rounds in a turn without showing a plan, it is asked once
to show one if several steps remain, with the same pill. A plan with steps left stays known to the model after a
[compaction](compaction.md).

<p align="center"><img src="../images/user-plan.png" alt="The plan opened over the page bar: its goal, a progress bar, and three steps, the first done, the second in progress, each of the last two with a short detail under it" width="380" /></p>

## Compacting the conversation: `chat.compact`

The model can [compact](compaction.md) the conversation itself, as **Compact now** does: everything said so far is
replaced, for the model, by a summary, and it goes on with the task in the same turn. It does so when you ask, when
the line at the end of each request says the window is filling up, or before starting something unrelated. Say what
the summary must keep and your words go with it (`instructions`). The chat and the saved conversation keep every
message; a divider in the chat shows where it compacted, with the summary.

