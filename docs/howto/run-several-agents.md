# Run several agents at once

Hand out a few tasks at the same time, each on its own tab, and follow them all from one page: the **Agents Panel**.

**Example:** on a busy morning you want three things done while you read your mail:

| Tab | Task |
|---|---|
| Search results on `shop.example.com` | *"Compare the first five results: price, rating and delivery date."* |
| A sign-up form on `forms.example.test` | *"Fill in this form with my details. Don't send it."* |
| A status page on `status.example.com` | *"Summarize the open incidents."* |

## What you need

- A tab open for each task: the page each agent starts on.
- Optionally, [agents](../guide/agents.md) of your own, each with only the sites and model its task needs.

## What you do

1. Open the **Agents Panel**: the toolbar icon → **Full screen** or **Agents Panel**, or its button in the side
   panel's top bar.
2. Click **Search** in the sidebar, then **Agents**, and pick the agent (**Browser**, or one of yours). An empty chat
   opens beside the list: pick the tab in its page bar's tab picker (a new session starts with no page).
3. Type the task there, as in the side panel. (For a task that needs no tab picked first, click **New session** instead:
   it leads to the box on **Home**, which starts the session with the task sent.)
4. Do the same for the next tab.

## What you see

Each session in the list shows its conversation, its agent, what it is doing and for how long, then **Done**. Those
**Waiting for you** are listed first, then those that ended while you were not looking: **Finished · unread**, with the
beginning of the answer, until you open them. Click one to see its chat; with none shown,
**Home** shows what needs you, one card at a time, and a card for each at work. **Go to its tab** brings its tab to the front.

<p align="center"><img src="../images/agent-manager.png" alt="Agents Panel: the list of sessions on the left and the chat of the one shown beside it" width="820" /></p>

## What you approve

Each agent asks as it would in the side panel: on a site set to **Ask before acting**, its cards wait in its chat, and
on **Home**, under **Needs you**, one at a time: answer one there and the next shows. A session waiting for you does
nothing until you answer.

## If it goes wrong

- **A tab cannot be picked** (*another session's*): another session already works on it.
- **Closing the page** stops every agent in it; the browser asks first while one is working. Reopened, it lists them
  again as **Stopped**: click one to go on with it.
- **One task needs another's result**: give both to one chat instead.
- **To stop one agent**: **Close** on its session stops it (it asks first) and closes its chat. Its conversation stays
  saved, in the list.
- **To go back to a past agent's work**: click its conversation in the list (those started here are marked with the
  Agents Panel icon); it opens in a new chat, with its agent.

More details: [The agent manager](../guide/agent-manager.md) · [Agents](../guide/agents.md) ·
[Acting on pages](../guide/acting-on-pages.md).
