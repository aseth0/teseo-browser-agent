# Saved conversations

Conversations are saved in the browser after every turn, with the page content they carried (screenshots are not
kept). While a turn runs, it is saved as it goes, each time a message is added: closing the panel mid-turn keeps
what was done so far, marked as stopped. In **Settings → History**:

- **Save conversations** (on), and what the side panel does when it opens: start a new conversation (default), or go
  on with the last one if it was touched in the last 30 minutes;
- **Name sessions with the model** (on): see [Titles](#titles);
- retention: delete after *N* days untouched, keep at most *N* conversations (pinned ones are never deleted, nor
  one open in another chat or a session of the Agents Panel: it is deleted at a later save, once closed);
- **Export all (JSON)**, **Import…**, **Delete all**.

### Titles

A new conversation is titled by your first message, cut. A moment later the model names it: beside the first answer, the
chat's provider and model get one short extra request with what you typed in that message (its first 1,000 characters; not
the page nor anything attached), with no tools and thinking off, through the [word blacklist](word-blacklist.md) as any
other. The chat shows nothing of it. If it fails or says nothing usable, the title stays your message, cut.

It is asked once per conversation, and never replaces a title you set. Rename a conversation in the history panel or in
the [Agents Panel](agent-manager.md#a-new-session); renamed to nothing, it goes back to your first message, cut. Not named this way: temporary chats, sessions of [scheduled tasks](scheduled-tasks.md)
(they have the task's name), of agents another agent started and of [rooms](agent-manager.md#rooms), conversations a [page widget](page-widget.md)
action starts, and EmptyAgent's.

Switch it off in **Settings → History → Saving**. What the model is told is in **Limits and texts**, and in
[Prompt preview](prompt.md#prompt-preview).

### Searching and reading

The history panel searches conversations (ranked with BM25, `"a phrase"` in quotes; words in any alphabet, and Chinese, Japanese or Thai cut into words), and pins, renames, exports or
deletes them. `[text](https://…)` in a title shows as a link in the panel; the model gets the title as written. `#conversation-name` in a message attaches one, and **auto-attach** (off by default) attaches those
your message matches, as cards of the turns that match. The model can search and read them too (`history.*`).

The model reads a saved conversation the way it reads its own session after a summary: by its turns, `t1`, `t2`…, and
what it was given from outside the model, each tool result and each file you attached, by its reference, `s1`, `s2`…,
numbered as they were in that session; the page content attached to a message (the page, a site template's output, a
site mention) by a reference of its own, `p1`, `p2`…, so that the `s` numbers stay the session's. Nothing new is stored:
they are found by walking the conversation. A turn gives what you and the model said, the calls it made and, of each
result, file or page, only its reference and length, however short it is:

```
[t4 of 12]
User: …
Assistant: (called browser__read(url="…"))
(its result: s7 · 12,340 characters)
Assistant: …
```

Reading turns, `history.read` gives no page content of another conversation. `history.search` shows each
conversation's best matching piece as a card line (below); of a result, file or page, its reference and the few words
around what matches (about 140 characters), so the model can tell whether it is worth reading. `history.read` reads the whole conversation, from a turn on (`turn: "t4"`) or up to one (`to`); with
`ref: "s7"` (or `"p2"`) it reads one result, file or page, whole or the parts `part` to `to_part`, and that asks you
first. An auto-attached card shows a little more of a result's text: the excerpt around what your message matches. A result cut for length when it came is read up to its cut: its rest was kept only for that session.
Screenshots and PDFs are not kept, as before: their reference reads the note left in their place.

Searches rank from a small search document kept beside each conversation (`src/history/search-doc.ts`,
`src/history/search.ts`): it is built when the conversation is saved, rebuilt by a search that finds it missing (a
conversation imported or saved by an older version), and never exported. A query with a `"quoted phrase"` still reads
the conversations in full. The history panel shows a snippet for the best 20 matches; the others are listed by title.

## Settings → History

At the top, **Save conversations** (on); under it, three figures: how many are saved (and pinned), the space they
take, and how long they are kept. Then its tabs:

- **Conversations**: the saved ones, latest first, with their agents, messages and last change. Search them by title,
  show only the **📌 Pinned** ones or those of **This week**, pin one, or delete it once you confirm. They open from
  the side panel's history.
- **Saving**: what the side panel does when it opens; **Name sessions with the model** (on, [Titles](#titles)); **Delete after (days untouched)** and **Keep at most
  (conversations)**, saved once you leave the field (when the new value would delete conversations now, it says how
  many first: **Delete them** applies it, **Undo** leaves the setting as it was; [importing settings](settings.md#export-and-import)
  with such a retention asks first too); **Export all (JSON)**, **Import…** and **Delete all**.
- **Matching**: **Auto-attach** (off) on its card attaches the saved conversations your message matches well enough. Its match is 60% by default (Broad, Moderate, Precise and Strict are
  quick choices; words of your message no saved conversation has count too, each half as much as a rare one), **At most, per message** is 1 (up to 3), and **Among** chooses *All saved conversations* (the
  default) or only the *Pinned conversations*: pin the few you want the model to draw on, and nothing else is
  attached by surprise. **Attach as** chooses how each goes:
  - *The messages that match (a card)*, the default: its title, its id, its date, its number of turns and the match,
    with the one to three pieces your message matches best, each cut to about 280 characters around what matches and
    named by its turn (*[t4] Assistant: …*); a result or a file goes by its reference, after the call that made it
    (*[t4] Assistant: (called browser__read(url="…"))* then *[t4] s7 · browser__read · 12,340 characters: …*). A last
    line says how the model reads on with `history.read` (a turn, or a reference). About a thousand characters instead
    of up to 6,000. The pieces are chosen by words: what you and the model said alike, a call, a tool's result or a
    file far less; when none matches, the card shows your first message.
    **Also choose a card's pieces by meaning** (off; it needs Memory's Semantic search) chooses them by how close they
    are in meaning to your message too. It sends the conversations your message matched to the embeddings provider:
    what you and the model said, the calls it made, and its tool results and attached files (their latest 200 pieces), when they match, within the 2 seconds a message waits for meaning; their
    vectors are kept until the browser closes, as the session store's are, so a conversation matched again is not sent
    again. What is not ready in time goes by words. The chat's ✨ menu (**Match by meaning**) leaves it out of one
    conversation.
  - *The whole conversation, cut to its limit*: by its turns from the start, each result by its reference, cut to
    **Saved conversation attached** in **Settings → Limits**. A `#conversation` mention always attaches it this way.

  Under the card, **Try a message** shows for a message as you would send it how well each
  conversation matches and which would be attached, and, as cards, the pieces each card would show (by words). Under a message in the chat, a small clock pill says how many
  went.
- **Limits and texts**: **Saved conversation attached** (6,000 characters), the same value as in
  [Limits](limits.md); the `#conversation` mention and the texts the model gets.

## Recent sessions in an empty chat

An empty chat shows three tabs behind it: **Diagram** and **List**, with [what you can mention](mentions.md), and
**Recent sessions**: the conversations last touched today, the latest first. With none today, those of the last day that
has any, with its date. Six show, then **Show N more**. This browser remembers the tab you leave it on.

- **Pick up where you left off**: a click opens it in that chat, to go on with it. In the Agents Panel, as a session of its own.
- **Open somewhere else now**: a conversation is open in one chat at a time, so each says where it is: in the Agents
  Panel, in the chat of a tab (floating on it, or its side panel) with the tab's title, in a window's side panel with the
  title of the tab beside it, or full screen in a tab of its own. **Go to it** brings that chat to the front. *In another
  chat* is one whose page does not answer. Once it is closed there, it opens here.

## The history panel

The clock button in the top bar opens the saved conversations: pinned ones first, then by when they were last
touched; while you search, the best matches first. Click one to go on with it. One open in another chat now does not
open here: *In the Agents Panel* shows its row there instead, *Open in another chat* is left as it is (go on with it
there). A conversation listed a step in, under another, with **↳**, is that of an agent the one above
[started in the background](agents.md#agents-working-in-the-background). The Agents Panel icon marks those [started in the Agents Panel](agent-manager.md#going-on-with-a-conversation),
whose list holds every saved conversation too, under its sessions in **History**, searchable beside its chat. On each:

- **Pin**: listed first, never deleted by the retention, and searched in full (reasoning and tool arguments too);
- **Rename**: Enter or leaving the field saves, Escape does not; empty, it goes back to your first message, cut;
- **MD** exports it as Markdown, to read or share; **{}** as JSON, with everything, to bring it back with
  **Import…** in Settings → History;
- **✕** deletes it, once you confirm.

**Select** picks several (or all) to **Delete selected**; **Done** ends it. **Auto-attach: …** shows the same
auto-attach settings as Settings → History, without the search to try.

## Temporary conversations

The hourglass in the top bar, **Temporary conversation**, starts conversations that are **not saved** in the history;
a banner says so while it is on. Turning it on or off starts a new conversation, so nothing is saved halfway. It turns
off by itself when you open a saved conversation. A temporary conversation cannot be moved between the side panel and
the page, since the other chat would save it. The button shows only while saving conversations is on.
