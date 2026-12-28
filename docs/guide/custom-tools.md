# Custom tools

A **custom tool** gives the model a new tool without writing an extension. Manage them in **Settings → Custom
tools**, or ask the model to make one (you review it before it is saved).

**Settings → Custom tools** has the layout of the other sections: four figures (how many there are and are on, how
many are made from a tool, requests and scripts, and from sources, with what needs a look), then three tabs:
**Tools**, the list, with its filters by kind and label and **Needs a look** (changed by its source, or its tool
missing); **Sources**; and **Limits and texts**.

While your tools are in more than one group (those in none count as one, **No group**, first), **Tools** shows a box
per group over the list: its name, how many tools it has and how many are on, and the kinds among them (*from a
tool*, *request*, *script*). The list under the boxes holds the tools of the one you pick, marked in the accent
color; another box swaps the list in place, and the arrow keys move between boxes. The group you picked stays open
while the section does. The filters apply to the boxes too: each counts the tools it shows (*2 of 5 tools*), a group
with none is dimmed, and when the open one has none the first that has some opens. While you **Select** tools to
export, the selection is kept across groups and each box says how many of its tools are ticked. With a single
group, the list alone, as before.

Under the boxes, **Group** *name* opens what the open group has of its own (also with a single group, when it has a
name):
- **Name**: renaming it moves its tools; a name another group has joins them.
- **Its tools on demand** (off by default): the model gets one line for the group instead of each tool's definition
  in every request, and loads the group when a task needs it ([Tools on demand](tools.md#tools-on-demand)), as with
  an MCP server set *On demand*.
- **What it is for** (optional): in your words and language. [Tool matching](tools.md#matching-which-tools-reach-the-model)
  compares it with your message along with the group's tools, and the model reads it only where the group's tools
  are listed for it to load (on demand, held by *Only matching*, or with [tools by name](tools.md#tools-by-name)).
- **Ungroup**: takes its tools out of the group; they stay as they are, under **No group**.

A tool's editor leads you through its steps, one at a time, in the order a tool is made: **What it is**, then its
parts (for a request: **The request**, then **What the model fills**), **Try it**, and last **Its name and
description, for the model**, then **Organize** (optional). **Next** opens the following step; a step done folds to
one line with ✓ and **Change** (one still to come has **Open**); what you typed or tried in a step stays while it is
folded. A new tool starts at the first step; one you open again has them all folded.

A problem shows beside its field once you have been through its step: the first **Next** of a step with problems
shows them and stays; after that, **Next anyway** goes on. On the right, beside the steps as you scroll: **As the
model sees it** (its name, description and parameters, live, and the whole definition as JSON) and **Checks**, which
counts what is left before **Save**, each with a link to its step and, for the steps you have been through, what
it is; and says whether you tried it. **Save** stays at the bottom, ready as soon as nothing is left. **Offered**,
beside its name, switches it on or off. Choosing another kind for a tool that has a request, a script or parameters
asks first: they are cleared.

**What it is** offers, for a new request, a box to **paste a URL or a curl command** (as browsers copy one from
their developer tools, `$'…'` strings and `-G` included) and fill the next steps: the method, URL, headers and body.
What looks like a key is kept out of the URL and body, which the model can read: headers stay headers (yours only),
`user:password@` in the URL becomes an `Authorization` header, a value in the query or the body (at any depth) whose
name says it is a key (`api_key`, `access_token`, `accesstoken`, `X-Amz-Signature`, `password`…) or that looks like
one (a JWT, a long random string, a provider's key prefix), and a part of the path that looks like one (a bot's
token), becomes a saved value (`{{secret:name}}`); the part after `#` is left out (it never reaches the site), and
cookies too (tick **Send the browser's session for this site** if it needs your sign-in). The editor says what it did. A body
that is a form (`name=value&…`) is kept as it came, its keys taken out, but must be written as JSON to be saved.
Or start from an example: **Search an API**, **Post a message**, **Read one item by id**. Over a request being
written, both ask first.

The step where you write a URL, a body or how a parameter is made lists the tool's inputs as chips: a click puts
`{name}` where the caret is. The name step suggests one from what the tool is (`example.search` for a search on
api.example.com); a click takes it.

## Three kinds

### A tool you have, preset

A tool you have, with some parameters fixed or wrapped: a web search limited to one site, a tool that always asks
for 5 results. Its steps: the tool it runs, its parameters, **Try it** (the call it makes), name and description.
Parameters can be:

- **Fixed**: set by you, hidden from the model (`limit: 5`);
- **Wrapped**: the model's text inside yours (`{value} site:forum.example.com`);
- **Inputs of its own**, from which the tool's parameters are made (`https://wiki.example.com/{lang}/wiki/{title}`);
  one of them can also be **Left out**.

It runs as the tool it is made from does, with the same confirmation and site policy.

### An HTTP request

One request to a web API, its answer cut to what matters. Its steps:

- **The request**: the **method** (GET, POST, PUT, PATCH or DELETE), the **URL** with inputs as `{name}`, each
  encoded (the host is fixed), and the **body** (not for GET): JSON with inputs as `{name}`, without quotes. Its keys
  and sign-in are folded under **Keys and sign-in**.
- **What the model fills**: the values found in the request (the query's, ids in the path, the body's values) are
  listed, each **Fixed**, **The model fills it** or **Saved value** (sent only to its site, never shown to the model;
  the tool then asks you every time it runs). A fixed one that looks like a key is marked; the other parts of the
  path are folded under **Other parts of the path**, to make one a saved value by hand. A saved value typed by hand
  goes as it is written where it is: encoded in a URL (`%2B` for +), escaped in a JSON text. Filled by the model, a
  value becomes an input in its place, and its description is asked right there; **Fixed** puts the value back.
  Renaming an input (once you leave its box) renames it in the request too, unless the new name is another input's.
  **＋ Add a parameter** adds one of your own.
- **Try it**: sends it with values you type, nothing saved, and shows its status, time and size (in characters).
  **Answer cut to** is a path into the JSON answer (`items[].{title,url}`), so that the model gets only that: write
  it, tried or not (keys joined by dots, `data.user.name`; a position in a list, `items.0`; `[]` for each element of
  a list; `{a,b}` to keep several keys), or click the keys the model needs in the answer of a try, and the editor
  says how much smaller the answer gets. A list shows its first element: a key there stands for that key of each
  element. **What the model would get** shows the answer cut, as long as a tool's answer may be.

GET runs without asking. Other methods change things, so they are confirmed as actions on the API's site; tick
**This request only reads** for a search sent as POST.

A request follows no redirect, not even to the same site: one answered with a redirect fails, and its error says
so; use the address it leads to. The same goes for a script's `request()` and for a [source](#sources-tools-shared-by-a-team)'s file.

### A script

JavaScript for what one request cannot do: several requests to one site's API (a list, then a request per item),
paging, filtering, sorting; or a fixed sequence of tool calls run as one tool. Its steps: **What it reaches** (the
tools it calls, and its site with its keys and sign-in), its parameters, **The script** (**Insert example** starts
an empty one with an example of its kind), **Try it**, name and description.

```js
const found = await request('GET', '/api/projects?per_page=5&search=' + encodeURIComponent(input.term));
if (!found.ok) throw new Error('projects: ' + found.status);
return found.data.map((p) => ({ name: p.name, url: p.web_url }));
```

A script has these, and nothing else:

- `input`: the tool's parameters (`null` when not given). Each one is also a variable by its name: `term` is
  `input.term`, so `const term = …` fails; use it as it is, or another name.
- `request(method, path, body)` reaches **only the tool's site**, and returns `{ status, ok, data }`. At most 50
  requests per call (**Requests of a script tool** in [Limits](limits.md), up to 1,000).
- `tool(name, args)` calls one of the tools the script lists in `uses`; each step is confirmed as a model's call
  would be. The browser's tools go through it too: `await tool('browser.navigate', { url })`.
- `note(text)`: a line for the model, and for you as it runs.
- `wake(text)` ([in the background](#a-script-in-the-background)): makes this conversation go on now with that text,
  while the script goes on. At most once a minute: more calls are told together. Run in the turn, it is a `note()`.
- `receive(seconds)` ([in the background](#a-script-in-the-background)): waits for a message the model sends with
  `background.send` and gives its text, the oldest first; `null` when none came within that many seconds (without
  seconds, it waits as long as the script may run). Give seconds unless the task only waits for messages. Run in the turn, it gives `null` at once.
- `plan(['Read the orders', 'Check each one'])` and `step(n, detail)`: its steps, and the one it is at, shown as it runs
  ([in the background](#a-script-in-the-background), as a plan with its progress).
- `sleep(seconds)`: waits that long (`sleep(2.5)` too), for an API that answers a job's id at once and its result
  later. Sleeping counts toward the script's time, not as running on; a `sleep` that would end past its time
  fails at once (the script can catch it), and a number below 0, or no number, fails too.

**Stop** while a script that calls tools runs, and its result says how far it got: how many steps it took, each with its
arguments and what it answered (cut when long), which one was running (it may or may not have taken effect), and its
notes. The model reads that with your next message, and the steps stay under the call in the chat, also once the
conversation is opened again. A script that had called no tool yet says only that it was stopped. Closing the panel or
the browser meanwhile does not keep the steps of the call that was running.

A call may take as long as its **Time limit**, under **The script**: empty, the one in [Limits](limits.md) (**Time of
a script tool**, 30 seconds; **Time of a script tool that calls tools**, 300 seconds, for one with `uses`); set, that
tool's own, within the same range (5–1,800 seconds; 30–1,800 for one that calls tools). Past it the script stops with
an error. **Try it** gives the script as long.

A job that takes a while: start it, then check it every few seconds until it is ready, all in one call.

```js
const started = await request('POST', '/api/jobs', { query: input.query });
if (!started.ok) throw new Error('start: ' + started.status);
const id = started.data.id;
for (;;) {
  await sleep(5);
  const job = await request('GET', '/api/jobs/' + id);
  if (!job.ok) throw new Error('check: ' + job.status);
  if (job.data.state === 'done') break;
  if (job.data.state === 'failed') throw new Error('the job failed: ' + job.data.message);
}
const results = await request('GET', '/api/jobs/' + id + '/results?count=50');
return results.data.rows;
```

Each check is a request, and a call makes at most 50 unless you raise **Requests of a script tool**: sleep long
enough that the job is done before they run out (5 seconds × 45 checks is under 4 minutes; for a job of up to 20
minutes, 10 seconds × 120 checks, with that limit at 130), and set its time limit above how long the job may take.

The script runs in a **sandbox** of its own, a small JavaScript engine (QuickJS) inside the extension, apart from
any page: no other site, no browser API, no timers but `sleep`, and it never sees your headers' values or cookies. It stops at
its time limit and at a memory limit; code that runs on for 1.5 seconds without waiting for anything (an endless
loop) is stopped at once, so that it never holds the extension. Its `document` is not the page's: it reads and acts on pages only through `tool()`
(`browser.find_in_dom`, `browser.type`…). When it uses a name it does not have, its error lists what it has.

### A script in the background

For a job of many steps that takes minutes, tick **Runs in the background**, under **The script**. The tool's call then
answers at once, the turn ends, and the script goes on by itself while you go on with the chat, or with the panel
closed. The model can also run any script tool so, ticked or not, or a script it writes then, with `background.start`:
[background tasks](background-tasks.md) explains the whole cycle.

```js
plan(['Read the orders', 'Check each one', 'Write the summary']);
step(1);
const { data } = await tool('orders.list', { week: input.week });
step(2);
const problems = [];
for (const [i, order] of data.entries()) {
  const r = await tool('orders.check', { id: order.id });
  if (!r.ok) {
    problems.push(order.id);
    note(`Order ${order.id}: ${r.text}`);
  }
  step(2, `${i + 1} of ${data.length}`);
}
step(3);
return { checked: data.length, problems };
```

- **It asks you each time it is called.** The card also lets you choose when the chat goes on by itself (**wake**):

  | Wake | The chat goes on |
  |---|---|
  | **end** | Once, when the script ends (the default) |
  | **step** | Also as each step of `plan()` ends; a change of its detail alone does not count |
  | **interval** | Also every few minutes (**wakeMinutes**), if there is something new in its log |
  | **call** | Only when the script calls `wake(text)`, and once it ends |
  | **never** | Not by itself |

  Under **end**, **step** and **interval**, `wake(text)` wakes the chat too; under **never** it only leaves its line in
  the log (`wake() · text`). A call of `wake()` makes the chat go on with *The script … asks for you, and goes on
  running* and the text, while the script goes on: for a script that watches something in a loop and wakes the model
  only when one thing shows up. At most once a minute for each script: the calls in between come together in the next
  one. While the chat works or waits for you, it waits too, and goes after.

  Each time is a turn of the model, and spends tokens. The limit of times in a row is the one of
  [tab watches](tab-watches.md#when-the-chat-goes-on).
- **Its log shows live in the chat**, under the call that started it: a line as the script writes it, with **Stop**. No
  turn of the model runs for it, so it spends no tokens. **Hide log** folds it to a line, as it does once the script
  ends. To see something there, the script has to say it: one `note()` for each thing that happens.
- **The eye button in the chat's top bar** shows how far it is (`1/3`); in the Agents Panel, in the session that runs it. Its menu lists each script with its steps, its log and
  **Stop**. The log has a line per step and per `note()`; the latest 200 are kept. A script without `plan()` has its
  log alone; one that says nothing with `note()` has an empty log, but the menu still counts its calls and shows the
  latest one and how it went. The model lists them with `background.list` (also once it lost an id, in a later turn or
  after a compaction), reads a log with `background.read`, sends one a message with `background.send` (its script reads
  it with `receive()`) and stops one with `background.stop`: see [background tasks](background-tasks.md). The Agents Panel and the menu
  say when each wakes the chat. **Details**, under its log, says what it is, to check what it does: its id, when it
  started, how long it has run (and its time limit), when it wakes the chat, how many log lines it wrote, the tools
  it calls, the site it reaches, its arguments and its code.
- **A call that has to be allowed waits for you**: its card shows in the chat that started the script, also if you open
  the panel later. Meanwhile the script waits, and its time does not run.
- **When it ends**, the chat goes on with what it returned. It stays in the menu, with its log, until you dismiss it. One
  that failed says at which step; one stopped says by whom (you, with **Stop**, or the model, with `background.stop`). It cannot go on from the middle: **Run again** writes the call in the message box, to
  start it over.
- **Its limits are its own** ([Limits](limits.md)): 500 calls, 60 minutes and 3 scripts at once. Its **Time limit** may be
  1 to 720 minutes, written in seconds.
- While a script runs, the extension keeps itself awake, also with the panel closed. If it is stopped all the same, the
  script is cut short: the menu and the chat say so, with the steps and the log it had, and why when the extension can
  tell: its background stopped, or it was updated; reloading the extension or closing the browser shows as an
  **unknown stop**. The tasks and their logs are kept in the extension's own storage, so they are still there after
  reloading or updating the extension and after closing the browser, until you dismiss them.

**Try it**, and `custom_tools.try`, run it in the turn, with the limits of any script. So does an agent that another one asked.

## Keys, sessions and saved values

| You need | Use |
|---|---|
| An API key | A header under **Keys and sign-in** (yours only: the model never sees it) |
| The session you are signed in with | **Send the browser's session for this site** |
| A CSRF token from a cookie | A header with `{{cookie:NAME}}` |
| A value you hid in a [recording](recordings.md) | `{{secret:name}}`, sent only to its site; the tool asks you every time it runs |

The model never sees these values, and they are masked in the answers it gets.

## Trying and sharing

**Try it** runs a request or a script with sample values without saving it, and shows what the model would get;
until you do, **Checks** says **Not tried yet** (in this edit: trying is not saved with the tool). A
tool you have, preset, is not run from Settings, where its confirmation and the site's policy do not apply: **Try it**
shows the call it makes with the values you type (its fixed values and wrapping put in), and **Copy $name** gives
the mention to run it from the chat once saved. Tools can be
exported and imported as JSON, all of them or those you choose with **Select** (header values and `{{secret:…}}` values only if
you tick *Include header values*), and organized in groups with labels ([Backups](settings.md#backups)). A group is also what
[Settings → Tools → Matching](tools.md#matching-which-tools-reach-the-model) matches: the tools without one are
matched together. Imported tools arrive
switched off: their descriptions reach the model, so check them first. Under each script the import's list shows the
tools it calls and the site it sends requests to; one that calls a tool there is not is left out, saying which. An import that would replace a tool from a
source says so and leaves it unticked: ticked, the tool becomes yours and that source no longer updates it.

A tool imported over one of the same name keeps your header values (where the file leaves them empty), saved
`{{secret:…}}` values, session and read-only choices only while its request goes to the same site with the same
method; one whose site or method changed comes without them, for you to set again.

## Sources: tools shared by a team

A **source** is a URL that serves the same JSON the export makes (`{ "customTools": [ … ] }`), such as a raw file in
a team repository. Add one in **Settings → Custom tools → Sources → ＋ Add a source**, with headers or the browser's
session if the file needs a sign-in.

It syncs when you save it, when you click **Sync**, and each time you open the section:

| In the file | What happens |
|---|---|
| A new tool | Added, **off** until you switch it on |
| A tool whose request or code changed | Switched **off** and flagged until you check it |
| An unchanged tool | Keeps its on/off state |
| A tool no longer there | Removed |
| A tool named like one of yours, or another source's | Left out |

Your header values, saved values, session and read-only choices are kept through syncs, as with an import: only
while the tool's site and method are unchanged. A file can never turn on your browser session or mark a request
read-only: only you can. **Remove** drops the source and keeps its tools as yours.

The Chrome Web Store version has no sources: the store does not let an extension keep code in sync with a file
on a server, and a tool can carry a script. Nor does the Firefox build, a trial: Mozilla's add-on policies want an
add-on that loads no code from elsewhere to run. There, share tools with **Export** and **Import** instead, a file or
a URL you import once and review ([what each version has](settings.md#what-each-version-has)).

## Letting the model make them

Ask *"make a tool that searches the forum"*. The `create-custom-tool` and `create-script-tool` skills guide the
model: it learns the API first (from its documentation, `browser.site_access`, or a recording you made), tries the
tool with `custom_tools.try`, and saves it with `custom_tools.save` for you to review. It never puts keys or
tokens in a tool: it tells you where to add them. Ask it to put a tool in a group (*"put it in Chat"*), move it to
another or take it out: the card you review shows the group.
