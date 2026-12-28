// The devtools.* tools: the ones that run on the DevTools engine (tools/browser/engine-tools), each with its
// description. They are not in a build without the engine (core/build), where Settings → Tools lists them
// greyed, with why, and never offers them. browser.* stays the synthetic tools, engine on or off.
// Each says what it does, when to pick it over its browser.* twin, and how to call it.
export const ENGINE_ONLY_TOOLS = {
  'devtools.click':
    'What: Clicks an element by ref with the real mouse, as the user would.\n' +
    'When: A browser__click changed nothing, or the page only reacts to real input.\n' +
    'How: The tab must be in front; it cannot reach an element inside a frame: use browser__click there.',
  'devtools.type':
    "What: Types text into an element by ref with real input, replacing its value; a code editor's text is replaced through the editor itself.\n" +
    'When: browser__type left the field unchanged, or the editor ignores it.\n' +
    'How: clear=false adds to the value; submit=true presses Enter after; edits instead of text, as in browser__type. Not inside a frame: use browser__type there.',
  'devtools.press_key':
    'What: Presses a real key on an element by ref, or on the focused one; the browser does what the key does.\n' +
    'When: A shortcut with modifiers, or a key browser__press_key did not get through.\n' +
    'How: key: Enter, Tab, Escape, arrows, Home, End, PageUp/Down, Backspace, Delete, Space or one character; modifiers: Shift, Control, Alt, Meta.',
  'devtools.scroll':
    'What: Scrolls the page, or a scrollable element by ref, with the real mouse wheel.\n' +
    'When: browser__scroll did not move the page, or it loads more only on a real wheel.\n' +
    'How: direction: up, down, left or right.',
  'devtools.hover':
    'What: Moves the mouse over an element by ref without clicking.\n' +
    'When: A menu or a tooltip shows only on hover.\n' +
    'How: Read the page after it: what showed has refs of its own.',
  'devtools.drag':
    'What: Drags an element by ref with the real mouse.\n' +
    'When: Sliders, boards, reordering.\n' +
    'How: Give to (the element to drop it on) or dx/dy (pixels), not both.',
  'devtools.screenshot':
    'What: Screenshot of a tab, in front or not: its visible part, one element (ref) or the whole page (fullPage).\n' +
    'When: You need to see the layout or images, and browser__screenshot cannot (a tab behind, one element, the whole page, a phone or dark view).\n' +
    'How: view: mobile or dark. Password, card and one-time-code fields are masked.',
} as const;
export const DEVTOOLS_GROUP = 'devtools';
