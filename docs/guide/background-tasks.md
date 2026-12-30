# Background tasks

A background task is a script that goes on after the model's turn ends: for minutes or hours, with the panel closed,
while you go on with the chat. It watches something, works through a long list, or waits for a job, and tells the
conversation when it matters. The whole cycle is done with five tools of the group **Background tasks**, built in and
listed in **Settings → Tools** as any other (switched on or off, their descriptions changed, given to an agent).

## The cycle

| Step | Tool or function | Who | What happens |
|---|---|---|---|
| Start | `background.start` | the model | It writes a script there and then, or names one of your [script tools](custom-tools.md#a-script). **You are asked every time**: the card shows the whole script, the tools it calls and when it wakes the chat, which you can change before allowing it. The call answers at once with the task's id. |
| See which | `background.list` | the model | This conversation's tasks, those running and those that ended lately: id, name, state and step, and whether there is news in its log. Useful in a later turn, or after a compaction, once the id is lost. |
| Read | `background.read` | the model | What the task logged since the model last read it (`all`: all of it), and what it returned once it ended. Reading does not stop it. |
| Talk to it | `background.send` → `receive()` | the model → the script | A message for the running task. Its script gets it with `await receive()`. Messages wait in order, at most 20. |
| Be told | `wake(text)` and **wake** | the script → the model | The conversation goes on by itself: at the end, at each step, every few minutes, or when the script calls `wake(text)` (see the table below). |
| Stop | `background.stop` | the model | Ends it. **Stop** in the eye button's menu does the same for you. |

An example: the model starts a task that watches a system's alerts in a loop and wakes the chat only when one alert
shows up; then it tells the task to ignore a host from now on.

```js
const ignored = new Set();
for (;;) {
  const message = await receive(60);        // a minute for a message; null if none came
  if (message?.startsWith('ignore ')) ignored.add(message.slice(7));
  const { data } = await tool('alerts.list', {});
  for (const a of data) if (a.kind === 'disk full' && !ignored.has(a.host)) wake(`Disk full on ${a.host}`);
}
```

When the model, once woken, finds something you should know, it can notify you outside the chat
([`user.notify`](user-tools.md#telling-you-something-usernotify)).

## When the chat goes on by itself (wake)

| Wake | The chat goes on |
|---|---|
| **end** | Once, when the task ends (the default) |
| **step** | Also as each step of `plan()` ends |
| **interval** | Also every few minutes (**wakeMinutes**), if there is something new in its log |
| **call** | Only when the script calls `wake(text)`, and once it ends |
| **never** | Not by itself: the model reads it with `background.read` |

`wake(text)` wakes the chat under every wake but **never** (there it only leaves its line in the log), at most once a
minute for each task: the calls in between come together. While the chat works or waits for you, it waits too. Each
time is a turn of the model, and spends tokens; the limit of times in a row is the one of
[tab watches](tab-watches.md#when-the-chat-goes-on).

## What a script started this way may do

- **Call only the tools it lists** (`uses`), each one **among those the chat has at that moment**, and each call asked
  as the model's own would be: its site's policy and its confirmation. It cannot call the tasks' own tools. A task
  that reads another tab on every round asks each time under **Ask before acting**: **Always allow reading** on that
  card sets the site to **Read freely** ([site policies](acting-on-pages.md#2-what-the-model-may-do-on-each-site)),
  and it reads there without asking from then on, while acting there still asks.
- **Reach no site by itself**: `request()` has nowhere to go, so no key, session or cookie of yours. For a site's API,
  use one of your script tools, which has its site and keys: `background.start` with `tool` and its arguments runs it
  in the background, whether or not it is ticked **Runs in the background**.
- **The limits of a script in the background** ([Limits](limits.md)): its calls, its time (60 minutes by default) and
  how many run at once.
- `receive(seconds)` gives the oldest message waiting, or `null` once that many seconds passed with none; without
  seconds it waits as long as the script may run, which can hold the task until its time runs out: give seconds
  unless the task only waits for messages. Each message it reads leaves a line in its log (`receive() · …`).

Where nothing hosts a task (a scheduled task's run, an agent another one asked), `background.start` runs the script in
the turn, with the limits of a script that calls tools: `wake()` is a note, and `receive()` gives `null` at once.

## Seeing them

Its log shows live in the chat, under the call that started it, with **Stop**. The eye button in the chat's top bar
lists each task with its steps, its log and when it wakes the chat; so does the Agents Panel, in the session that runs
it. The menu also shows each one's **Details**: when it started, how long it has run, its arguments, the tools it
calls and its code.
A task stays listed after reloading the extension or closing the browser, cut short with why (or **unknown stop**). See [a script in the background](custom-tools.md#a-script-in-the-background) for the rest: questions it asks you,
how it ends, and what happens if the browser stops it.

An agent with a tool list of its own gets the five tools as any new tool: off until you pick them in **Settings →
Agents**. Browser has them all; EmptyAgent none.
