# Privacy policy

Last updated: 2026-12-28

Teseo is a browser extension that puts an AI chat next to the page you are on. This policy says what data
it handles, where that data goes, and what stays on your device. The technical details are in
[Privacy and security](docs/guide/privacy-and-security.md).

## Summary

- Teseo has **no servers of its own**. Its developer receives none of your data.
- It has **no telemetry, no analytics, no ads and no tracking**, and it does not sell or share data with anyone.
- Data leaves your browser only to the services **you set up** (your AI provider, MCP servers, your own tools)
  and the sites you ask it to read or act on.
- A **scheduled task** you create requests the page or the address you gave it, by itself, at the times you set.
  Nothing is scheduled until you create a task, and each can be switched off or deleted.
- The one exception is the downloadable version's **check for a new version**: one request to GitHub, carrying
  none of your data, that you can turn off. The Chrome Web Store version and the Firefox trial build never make it.
- Everything it keeps (settings, conversations, memory, logs) stays in your browser's local storage.
- It applies to every version: the downloadable one and the Chrome Web Store one, for Chrome and other Chromium
  browsers, and the Firefox trial build ([In Firefox](#in-firefox) says what differs there).

## What data it handles

To do what you ask, Teseo works with:

- **Web page content**: the address, title, selected text and visible elements of the page you are on, and what
  the model reads with its tools. It reads no website until you allow it in Settings → Website access.
- **What you type and attach**: your messages, files, screenshots and, if you use them, voice dictation and a
  tab's audio that you ask it to capture.
- **Browsing information you choose to share**: the titles and addresses of your open tabs, when the model lists
  them; your bookmarks, only if you grant that optional permission.
- **Credentials you enter**: API keys for your AI providers, sign-ins to MCP servers and secrets for your own
  tools. They are used only to authenticate requests to the service they were saved for.
- **Network information, only when you use the feature**: a site's requests when you record them (Settings →
  Recording): their addresses, headers, the text of what was sent and answered, and the text frames of its
  WebSockets; the names (never the values) of a site's cookies and request headers when the model checks a site's
  access; and the value of a cookie that a custom tool of yours names in a header (`{{cookie:NAME}}`), sent only
  to that tool's API.

## Where it goes

Data is sent only to:

| Destination | What | When |
|---|---|---|
| The AI providers you configure | Your messages, the page content above, attachments and audio to transcribe | Each time you chat, dictate or transcribe |
| The provider of a voice, if you use read aloud | The text you have read aloud | Each time it is read |
| The provider of Semantic search, if you turn it on | The text of your memory items (not pinned ones), of the results kept for a conversation, and each message, to match them by meaning | When an item is saved or changed, in the background, and each time you chat |
| The MCP servers you add | The arguments of their tools | When the model calls them |
| The APIs of the custom tools you create | The arguments of those tools | When they run |
| Websites | The requests you would make visiting them | When the model reads or acts on them with your permission, and when a background task you started reads them |
| The pages and addresses of your scheduled tasks | For a page: the requests you would make visiting it, in a background tab that is closed after. For an HTTP address: one request with no cookies or credentials | At the times each task says (once, on a schedule, when the browser starts, when a page opens), with no chat open and, for the check itself, no model |
| Your search engine | Your search terms | When the model searches the web |
| GitHub (`api.github.com`), downloadable version only | Nothing of yours: a request for the latest release of Teseo's repository | Once per browser session, the first time you open the toolbar popup |

Those services handle the data under their own privacy policies. Teseo sends nothing to its developer, and
nothing of yours to any other third party.

## The check for a new version

The downloadable version does not update itself, so it asks GitHub whether a newer release exists: one `GET`
request to `https://api.github.com/repos/<owner>/<name>/releases/latest` (the repository Teseo was built from),
the first time you open the toolbar popup after the browser starts, and at no other moment. It carries no
cookies, credentials or data of yours; GitHub sees what any request shows it, such as your IP address and your
browser's standard headers. Only the version number of the answer is kept and shown: the popup offers a link to the
releases page, and Settings → About says your version is out of date. Turn it off in **Settings → About → Check
for a new version**: no request is made then. The Chrome Web Store version, updated by the store, the Firefox trial
build and a build from source never make this request.

## Scheduled and background tasks

Two features go on working when no chat is in front of you. Both start only from something you do.

A **scheduled task** runs at the times you set. Its check, if it has one, reads a text of a page or an HTTP answer
without any model. What it does next is what you chose: tell you, or ask an agent, in which case what it read is
sent to your AI provider like any other message. Unless you chose otherwise, what that agent wants to do waits for
your confirmation.

A **background task** is a script that a chat starts after you confirm it, with the whole script on its card. It
calls only the tools that chat already has, each asked as the model's own call would be, and it can make the chat
go on, which sends its text to your AI provider.

A site you set to **Read freely** is read in any of its tabs without asking each time, by the chat and by these
tasks; acting on it still asks. No site has that level until you give it, in the card of a read or in Settings.

## What stays on your device

Settings, conversations, memory, logs and credentials are stored in the extension's local storage in your browser
profile. A recording, and the files of a conversation (what you attached, the model's screenshots, the text files
it writes, which it can give to a page only with your confirmation each time), are kept until the browser
restarts. Nothing is synced to a cloud account. Credentials are kept where web pages cannot read them,
but are not encrypted at rest: anyone with access to your browser profile can read them, as with the browser's own
saved data.

The log of a background task and the runs of a scheduled task are kept too, and they may hold what was read of a
page: a task's log lines, a check's value before and after. They survive closing the browser. The last 50 runs of
each scheduled task are kept, and the latest 10 background tasks that ended; deleting a scheduled task deletes its
runs.

In Chromium browsers, that storage is closed to the scripts the extension puts into web pages: they get only the
values they need (the bubble's look, its place on that site, your page shortcut keys) from the extension itself.
Firefox cannot close it to them.

In Chromium browsers, a web page can tell that Teseo is installed, as with most extensions: the chat it opens
floating on a page is loaded from the extension's fixed address, which any page can try. That page is the only one a web page can load,
and loaded by the page itself, framed or in a tab, it stays empty: the page can neither see nor use the chat, its
conversations or its settings. Every other page and file of Teseo is out of its reach. The Firefox trial build has
no floating chat, and no page of it can be loaded by a web page.

## Retention and deletion

Data stays in your browser until you delete it. You can delete conversations, memory items and logs in the
extension, or remove the extension, which deletes everything it stored.

## In Firefox

The Firefox trial build handles and sends the same data as above, with these differences:

- **Your consent at install.** Firefox shows the kinds of data Teseo sends before you install it, in Mozilla's
  categories: website content, website activity, browsing activity, personal communications, search terms,
  authentication information (the keys and sign-ins above, each sent only to its own service), bookmarks (only once
  you grant that optional permission) and personally identifying information (your voice, only when you dictate).
- **Private windows.** It never runs in Firefox's private windows, so nothing from them is read, sent or stored.
- **No check for a new version**, and no sources of custom tools: nothing is fetched from elsewhere to run.

## Limited use

This section is about the versions for Chrome and other Chromium browsers. The use of information received from
Google APIs and browser data adheres to the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
including the Limited Use requirements. Data is used only to provide the features you use; it is not used for
advertising, not sold, not used to determine creditworthiness, and not read by humans.

## Children

Teseo is not directed to children under 13.

## Changes

Changes to this policy are published in this file, with the date above. The history is in the repository.

## Contact

Questions about this policy: open an issue in the
[repository](https://github.com/aseth0/teseo-browser-agent/issues). Security reports: see [SECURITY.md](SECURITY.md).
