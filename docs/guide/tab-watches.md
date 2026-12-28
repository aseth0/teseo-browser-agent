# Tab watches

A **tab watch** keeps an eye on a tab in the background and tells you when something happens: a long export
finishes, a build turns green, an answer stops being written. It can also log each change of a text (the state of an
order, a count) as it happens. The chat can then go on with the task by itself.

*"Tell me when the report on this tab is ready, then download it."*

*"Watch the state of this order and tell me each time it changes."*

## How a watch starts

The model sets one with `browser.watch`, which you confirm every time (*Watch the tab "…" until …*). It waits for one
or more conditions, all of which must be met:

| Condition | Met when |
|---|---|
| **gone** | An element disappears (e.g. a *Stop generating* button) |
| **appears** | An element appears (e.g. a *Download* link) |
| **stable** | The page has not changed for a while |

Elements are found as `browser.find` finds them, or by CSS selector. The tool returns at once, so the conversation is
free meanwhile.

## The log

With **changes**, a watch also logs the text of one element: a line with the time and the text before and after, each
time it changes. With no other condition it runs until its time is up. The latest 200 lines are kept. The model reads
what is new with `browser.watch_log`; you see the log in the watches menu, the lines the model has not got yet marked.

It logs what the page shows as it is open: it does not reload the page. One that shows a new state only when reloaded
is logged when it reloads (by itself, or by you).

## When the chat goes on

You choose it on the card that asks you, before allowing the watch (**wake**):

| Wake | The chat goes on |
|---|---|
| **end** | Once, when the watch ends (the default) |
| **change** | Also when the log grows; changes close together come in one message |
| **interval** | Also every few minutes (**wakeMinutes**), if the log grew |
| **never** | Not by itself: you are only notified |

Each time is a turn of the model, and spends tokens. After 5 in a row without a message of yours (**Settings → Limits**)
the watch goes on logging without waking the chat, until you write or click **Wake again**.

## How it ends

- **Met**: the condition happened.
- **Time is up**: 60 minutes by default (**Settings → Limits**, up to 12 hours).
- **The tab was closed**, or **went to another site** (a page loading on the same site keeps the watch going).
- **Stopped**, by you or by the model.

When it ends, a **system notification** says so (*Watch met on …*); clicking it brings the tab to the front. A watched
tab is kept from being discarded by the browser. Watches do not survive closing the browser.

## Going on with the task

When a watch the model set from a conversation ends, however it ended, that conversation gets a message saying so, with
what is new in its log, and the model goes on with what it was doing, as soon as the conversation is open and idle. The
chat shows it as a line you can open. A watch you stopped says nothing. If you are elsewhere, the watches menu offers
**Continue** to open it.

## The watches menu

The watches button (an eye) is always in the chat's top bar, dimmed while there is nothing to show. While a watch
runs (or one ended and you have not dismissed it), it lists them (in the Agents Panel, each session shows only its own):

- running watches: the tab, the condition, the minutes left, its log, **Go to tab** and **Stop**;
- ended ones: *Met: …* or *Ended: …*, its log, **Dismiss**, and **Continue** when the conversation can go on.

Up to 5 watches run at once by default (**Settings → Limits**, up to 20). The model can cancel only the watches it set
from the same conversation (`browser.unwatch`).
