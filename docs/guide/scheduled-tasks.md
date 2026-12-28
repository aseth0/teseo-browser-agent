# Scheduled tasks

A **scheduled task** is work that starts by itself while the browser is open: once at a date and time, at the
times a cron line names, when the browser starts, or when a page opens. A task may only check something, with no model spent, and wake an
agent only when there is news.

*"Every 6 hours, look at the price of this desk; when it changes, ask Shopper whether it is worth buying."*

*"On weekdays, when the browser starts, summarize what is new in my news tabs."*

*"Every 15 minutes, check that status.example.com answers 200, and tell me when it does not."*

The tasks are in the [Agents Panel](agent-manager.md): **Scheduled** in its sidebar, under **Search** (also in the
folded strip). Its badge says how many tasks wait for you, and they count on **Home** too.

## The list

Tasks are grouped **Needs you** (its agent waits for your answer), **On** and **Off**. Each row says:

- when it runs (*Every 6 hours*, *At 08:00, Mon, Wed*, *When the browser starts*, *When shop.example.com opens*);
- what it looks at: **page** or **HTTP**, no model spent;
- whether a model is woken: **agent** (every run), **→ agent** (only on a change), or **no model**;
- how its last run went, and when the next one is.

**Run now** runs it at once; the switch turns it on or off. A task that waits for you has **Answer** instead, which opens
its session.

## A task's three parts

**New task** opens its form: a name (and an emoji, if you like), then three steps.

### 1. When

Only while the browser is open. A timed run missed while it was closed happens once at the next start.

| When | Runs |
|---|---|
| **Cron** | At the times a cron line names, in local time, once every 5 minutes at most (below). |
| **Once** | At a date and time. Then it turns itself off and stays in the list with its run; a new date (Edit) schedules it again, on. A date already past cannot be saved. The 5-minute limit does not apply. |
| **When the browser starts** | Once per start, a minute after it, while the tabs load; only on the days you pick (none: every day). |
| **When a page opens** | When a page loads on the sites you name (`shop.example.com/*`), as a [page widget action](page-widget.md) on page load does; at most once every so many minutes per site. |

A cron line has five fields: minute, hour, day of the month, month and day of the week. Each is `*` (any), a number,
a list (`1,15`), a range (`8-18`) or a step (`*/15`, `8-18/2`); months may be `jan`…`dec` and days `sun`…`sat` (0 and 7
are Sunday). When both the day of the month and the day of the week are given, a day that matches either runs.
`@hourly`, `@daily`, `@weekly`, `@monthly` and `@yearly` stand for their lines. The form says the line in words with its
next runs, and what is wrong with it; you can also edit the five fields one by one, or start from an example.

| Line | Runs |
| --- | --- |
| `0 9 * * 1-5` | At 09:00, Monday to Friday |
| `*/15 8-18 * * 1-5` | Every 15 minutes, from 08:00 to 18:45, Monday to Friday |
| `0 */6 * * *` | Every 6 hours |
| `0 9 1 * *` | At 09:00 on the 1st of each month |

Intervals that do not fit the clock (every 90 minutes, every 2 days without restarting each month) cannot be written
exactly. Tasks made before with *Every…* or *On days of the week* still run; their form shows them as their cron line.

### 2. What it looks at (optional)

A check, with no model. With one, the third step only happens when its answer **changes**, or, with **Expects**,
once the answer **stops containing** that text. The first answer is only remembered.

- **Nothing**: the third step happens every time.
- **A web page**: the text of one element, found as the agent finds it (by its words, or a CSS selector), on a page
  opened in a background tab and closed after, or on a tab you already have open. **Pick on the page…** lets you click
  the element on a tab open at that address. With **When a page opens**, leave the address empty to read the page that
  opened.
- **An HTTP answer**: a `GET` of an address, its status or a part of its body (a JSON path such as `$.status`, or a
  regular expression: its first group).

**Check now** shows what the check reads now. The form says when the extension may not reach the site yet, with
**Allow**.

### 3. Then

- **Tell me**: a notification and a line in its log. No model. Clicking the notification opens the task.
- **Ask an agent**: the agent and project you choose go on in the task's session with your message. `{before}` and
  `{after}` in it are filled with what the check read before and now (marked as web content for the model, so a page
  cannot give the agent orders). The agent is told that the message comes from the task and that you may not be
  watching.
  - **It may**: *Ask before acting* (the default: what it wants to do waits for you, under **Needs you**), *Act
    without asking*, or *Read only*.
  - **What it may use**: two tabs, **Tools** (by section: Browser, Web, Memory, History, your custom tools…) and
    **MCP servers**. What it uses shows as chips: a click opens its list, × takes it away, **Add…** finds any tool,
    section or server. At first the agent's own (Browser: what is on in Settings → Tools); once you change it, the
    task gets exactly what is chosen, the agent's or not (**Back to its own** undoes it). A server can be used whole
    (**All, and its new ones**: also the tools it adds later), in part, or not at all; only servers connected in
    Settings → MCP servers are listed. Your own tools to ask you (questions, plans) and `tools.*` always go.
- **Run a tool**: not yet.

## Its session and its runs

Every run that wakes the agent goes on in the **same session**, named after the task: it is a session like any other,
under **Current** in the sidebar while it is open, and in the **History** (its list and its calendar). The session keeps every run, but the model gets only the **last two runs**
before this one (it is told how many were left out).

The agent runs in the background, with no chat open: closing the Agents Panel does not stop it. When it waits for you,
the toolbar icon shows **!** and a notification says so (Settings → Alerts); open its session (**Answer**) to answer
there. It waits up to 12 hours, then stops. A run that waits is lost if the browser closes: its session stays, and
you can go on with it by hand.

A task's page says what it does in a line, then shows its runs twice. On top, a **lane** of the last day, week or
month with a tick per run, colored by what happened (the agent woke or you were told, it waits for you, it failed, or
nothing changed), and its next runs dashed. Below, a **table** of every run kept (the last 50), newest first: when,
what started it, how it went, what the check read, what the agent answered and how long it took, with **Open** (or
**Answer**) for its session and **Retry** for one that failed. Filter it by changes, waiting or failed runs, or hide
the runs with no change. A row, or its tick on the lane, opens below it with its steps. **Edit** opens the form;
**More → Delete…** removes the task and its log (its session stays in the history).

## Tasks an agent schedules

An agent can see your tasks and schedule new ones, with two tools ([tool reference](tool-reference.md#scheduled-tasks-scheduled)):
`scheduled.list` lists them, and `scheduled.create` schedules one when you ask for it (*"remind me in an hour to call
the shop"*, *"every weekday at 9, look at my inbox"*). It may run **once** (at a time, or in so many minutes), at the
times of a **cron** line, or each time the **browser starts**; then it **tells you** (a notification with its name) or
wakes an **agent** with a message.

- You confirm every task first, on a card that shows it whole, and you may change its name, when it runs, its message
  and its agent there.
- Its agent always **asks before acting**: *Act without asking* is only yours to choose, in the form.
- A task an agent creates has no check: page and HTTP checks are set in the form.
- An agent lists and creates only: changing, switching off and deleting tasks stay yours, here.
- A run of a scheduled task does not get `scheduled.create` (a task does not schedule tasks by itself), unless you
  chose that tool for it. If you did, its card waits under **Needs you** like any other question.

Switch either tool off in **Settings → Tools** (group *Scheduled tasks*) to keep agents from them.

## Where it is kept

The tasks are kept as the page widget's actions are: what each does in the extension's own storage, which web pages
cannot reach. Their logs keep the latest 50 runs each.
