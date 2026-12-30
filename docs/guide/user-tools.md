# When the model asks you

Some tools let the model involve you in the middle of a task, instead of guessing, or tell you something while you are
not looking at the chat.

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

## Telling you something: `user.notify`

A background task, a [tab watch](tab-watches.md) or a [scheduled task](scheduled-tasks.md) goes on while you do something
else. When the model finds something you asked to be told about, it notifies you, with no confirmation, and goes on
working. You see it in three places:

- a **system notification**, with what happened, one sentence, and the conversation's name;
- a line in the **toolbar button's popup**, under *1 notification*, with **Open** (↗) and **Dismiss** (✕). It stays
  until you open or dismiss it, and the toolbar button counts those that wait, in blue;
- the conversation marked **unread** in the [Agents Panel](agent-manager.md).

Clicking the notification, or **Open**, shows the conversation where it is: its row in the Agents Panel, or the chat that
has it open. One open nowhere opens where it started: in the Agents Panel, or in the side panel of the tab it worked on
(where the browser lets no side panel open from there, in the Agents Panel).

While you have that chat **in front of you** (on screen, in the window you are using), nothing is shown apart: the
notification is only a row in the chat. The chat keeps that row in every case. A script in the background that calls the
tool leaves it in its log instead. Once that chat comes in front of you, its system notification goes; its line in the
popup stays.

**At most one a minute** by conversation reaches you as it is. Those that follow within the minute show as a count on it
(*2 more*), and the model is told so; what they said is in the chat. The popup keeps the last 5 of a conversation, 20 in
all, until you open or dismiss them, their chat comes in front of you, or the browser closes.

If your system or browser does not let the extension show notifications, the line in the popup and the unread mark are
there all the same. To stop them, switch `user.notify` off in **Settings → Tools**, or for one agent in **Settings →
Agents**.

*"Listen to this channel and tell me when someone asks about invoices"* · *"Tell me when the export is ready"*

## Compacting the conversation: `chat.compact`

The model can [compact](compaction.md) the conversation itself, as **Compact now** does: everything said so far is
replaced, for the model, by a summary, and it goes on with the task in the same turn. It does so when you ask, when
the line at the end of each request says the window is filling up, or before starting something unrelated. Say what
the summary must keep and your words go with it (`instructions`). The chat and the saved conversation keep every
message; a divider in the chat shows where it compacted, with the summary.

