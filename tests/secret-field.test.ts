// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { RefStore, snapshot } from '../src/content/a11y';
import { findInDom } from '../src/content/dom-find';
import { getHtml } from '../src/content/dom-html';
import { attribute } from '../src/content/page-values';
import { maskPage } from '../src/content/mask';
import { secretField, secretName } from '../src/content/secret-field';

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

const field = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild!;
};

// One rule for a field whose value is a secret, wherever the page is read.
describe('a secret field', () => {
  it('is a password, card or one-time-code field by its type or autocomplete', () => {
    for (const html of ['<input type="password">', '<input autocomplete="current-password">', '<input autocomplete="new-password">', '<input autocomplete="one-time-code">', '<input autocomplete="cc-number">', '<input autocomplete="cc-csc">'])
      expect(secretField(field(html)), html).toBe(true);
  });

  it('is one named like a secret, by its name, id or autocomplete', () => {
    for (const name of ['password', 'userPassword', 'passwd', 'pwd', 'pass', 'passcode', 'api_key', 'apikey', 'x-api-key', 'csrfmiddlewaretoken', 'authenticity_token', 'session', 'sessionId', 'session-key', 'client_secret', 'cardnumber', 'card_number', 'cc-num', 'ccnumber', 'cvv', 'cvc', 'securityCode', 'otp', 'otp_code', 'pin', 'card_pin', 'ssn', 'authorization', 'credentials'])
      expect(secretName(name), name).toBe(true);
    expect(secretField(field('<input type="text" name="password">'))).toBe(true); // "show password" made it text
    expect(secretField(field('<input type="hidden" name="csrf_token" value="x">'))).toBe(true);
    expect(secretField(field('<textarea id="api-key"></textarea>'))).toBe(true);
  });

  it('is not one that only holds the letters: passenger, shipping, code, city', () => {
    for (const name of ['passenger_name', 'passport', 'compass', 'shipping', 'spinner', 'hotprice', 'postal_code', 'zipcode', 'promo_code', 'country', 'city', 'email', 'search', 'q', 'sessions_count', 'card_holder', 'cardholder', 'discount', ''])
      expect(secretName(name), name).toBe(false);
    expect(secretField(field('<input name="city">'))).toBe(false);
    expect(secretField(field('<div id="password"></div>'))).toBe(false); // not a field
  });
});

describe('a secret field read from the page', () => {
  const PAGE = `
    <form>
      <input aria-label="Name" name="full_name" value="Ada">
      <input aria-label="Password" type="text" name="password" value="hunter2">
      <input aria-label="Card number" name="cardnumber" value="4111 1111 1111 1111">
      <input aria-label="Code" autocomplete="one-time-code" value="123456">
      <input type="hidden" name="csrf_token" value="tok-abc">
      <input aria-label="Empty key" name="api_key" value="">
      <textarea aria-label="Secret note" name="client_secret">s3cr3t</textarea>
    </form>`;
  const SECRETS = ['hunter2', '4111', '123456', 'tok-abc', 's3cr3t'];
  const without = (shown: string) => {
    expect(shown).toContain('Ada');
    for (const secret of SECRETS) expect(shown, secret).not.toContain(secret);
  };

  it('the tree shows the field, never its value', () => {
    document.body.innerHTML = PAGE;
    const tree = snapshot(document, new RefStore()).text;
    without(tree);
    expect(tree).toMatch(/textbox "Password" \[\w+\] value="••••"/);
    expect(tree).toMatch(/textbox "Secret note" \[\w+\] value="••••"/);
    expect(tree).toMatch(/textbox "Empty key" \[\w+\] value=""/); // nothing in it: nothing to hide
  });

  it('browser.find_in_dom shows it hidden, and does not match it by attr', () => {
    document.body.innerHTML = PAGE;
    without(findInDom(document, new RefStore(), 'input, textarea').lines.join('\n'));
    expect(findInDom(document, new RefStore(), 'input', { attr: 'hunter2' }).total).toBe(0);
    expect(findInDom(document, new RefStore(), 'input', { attr: 'tok-abc' }).total).toBe(0);
    expect(findInDom(document, new RefStore(), 'input', { attr: 'Ada' }).total).toBe(1);
  });

  it('browser.get_html shows it hidden, a textarea\'s text too', () => {
    document.body.innerHTML = PAGE;
    const html = getHtml(document, 'form', { max: 10_000 }).text;
    without(html);
    expect(html).toContain('name="csrf_token" value="••••"');
    expect(html).toContain('>••••</textarea>');
  });

  it('a template or a skill reading its value attribute gets it hidden', () => {
    document.body.innerHTML = PAGE;
    const read = (selector: string) => attribute(document.querySelector(selector)!, 'value');
    expect(read('[name=password]')).toBe('••••');
    expect(read('[name=csrf_token]')).toBe('••••');
    expect(read('[name=full_name]')).toBe('Ada');
    expect(attribute(document.querySelector('[name=password]')!, 'name')).toBe('password');
  });

  it('a screenshot masks the same fields', () => {
    document.body.innerHTML = PAGE;
    expect(maskPage(document, []).count).toBe(6); // every one but the name
  });
});
