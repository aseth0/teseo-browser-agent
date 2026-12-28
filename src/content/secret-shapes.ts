// What a secret looks like, for the page script (content/secret-field, content/steps, the page's tree) and
// for recordings (recording/recording re-exports it): the mark a hidden value gets, the keys and the fields
// whose value is a secret, and a body with named parts.
export const HIDDEN = '••••';

// A key whose value is a secret: never kept.
export const SECRET_KEY = /pass(word|wd)?|token|secret|authori[sz]ation|csrf|xsrf|session|api[-_]?key|cookie|credential/i;

// A page's fields that hold secrets, as screenshots mask them (content/mask) and recorded steps leave
// out their text (content/steps): passwords, card and one-time-code fields, and fields named like secrets.
export const SECRET_FIELDS = 'input[type=password], [autocomplete=current-password], [autocomplete=new-password], [autocomplete=one-time-code], [autocomplete^=cc-]';
export const namedLike = (el: Element, re: RegExp) => ['name', 'id', 'autocomplete'].some((a) => re.test(el.getAttribute(a) ?? ''));

// Text with named parts (name="…") that is none of the bodies read above: the review cannot check it.
export const NAMED_PARTS = /\bname="[^"]+"/;
