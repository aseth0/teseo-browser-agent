// One rule for the fields of a page whose value is a secret, wherever the page is read: the tree
// (a11y), browser.find_in_dom, browser.get_html, the templates' and the skills' values, and the mask
// of a screenshot (content/mask). Passwords, card and one-time-code fields (content/secret-shapes SECRET_FIELDS),
// and the fields named like secrets, by their name, id or autocomplete.
// By name, not by what it holds: a field named "password" stays one when "show password" makes it a
// text field; a secret typed in a field that says nothing of it is not known for one.
import { HIDDEN, SECRET_FIELDS } from './secret-shapes';
import { nameWords } from '../core/util';

// Said anywhere in the name: userPassword, csrfmiddlewaretoken, x-api-key, cardnumber.
const NAMED = /passw(or)?d|passwd|passcode|passphrase|secret|token|csrf|xsrf|api[-_]?key|credential|authori[sz]ation|cookie|session[-_]?(id|key)|card[-_ ]?(number|num|no)\b|cc[-_]?num|cvv|cvc|security[-_ ]?code/i;
// Said as a word of its own: "pin" but not "shipping", "pass" but not "passenger", "otp" but not "hotprice".
const WORDS = new Set(['pass', 'pwd', 'pin', 'otp', 'session', 'ssn']);

// Whether a name (a field's name, id or autocomplete) says its value is a secret.
export const secretName = (name: string) => NAMED.test(name) || nameWords(name).some((w) => WORDS.has(w));

const FIELDS = new Set(['INPUT', 'TEXTAREA']);
const namedSecret = (el: Element) => ['name', 'id', 'autocomplete'].some((a) => secretName(el.getAttribute(a) ?? ''));

// Whether the element is a field whose value is a secret.
export const secretField = (el: Element): boolean => el.matches(SECRET_FIELDS) || (FIELDS.has(el.tagName) && namedSecret(el));

// A field's value as the model may read it: hidden when the field is a secret one and holds something.
export const readableValue = (el: Element, value: string) => (value && secretField(el) ? HIDDEN : value);
