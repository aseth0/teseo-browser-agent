import { describe, expect, it } from 'vitest';
import { holdsSecrets, leftServer, sameServer, serverOf, withoutSecrets } from '../src/providers/server';

// A provider's key is for the server it was given to: scheme, host and port.
describe('the server of a provider', () => {
  it('is its scheme, host and port, whatever the path and the case', () => {
    expect(serverOf(' https://API.Example.com/v1 ')).toBe('https://api.example.com');
    expect(serverOf('http://localhost:11434/v1')).toBe('http://localhost:11434');
    for (const none of ['', 'api.example.com', 'ftp://api.example.com', 'https://']) expect(serverOf(none), none).toBeUndefined();
  });

  it('two addresses are on one server only by all three', () => {
    expect(sameServer('https://api.example.com/v1', 'https://api.example.com/v2/')).toBe(true);
    expect(sameServer('https://api.example.com/v1', 'https://api.example.com:443/v1')).toBe(true);
    for (const other of ['http://api.example.com/v1', 'https://api.example.com:8443/v1', 'https://api.example.co/v1', 'https://api.example.com.evil.test/v1', 'https://evil.test/api.example.com', ''])
      expect(sameServer('https://api.example.com/v1', other), other).toBe(false);
    expect(sameServer('', '')).toBe(false);
  });

  it('an address leaves a server only when it was on one', () => {
    expect(leftServer('https://api.example.com/v1', 'https://api.example.co')).toBe(true);
    expect(leftServer('https://api.example.com/v1', 'https://api.example.com/')).toBe(false);
    expect(leftServer('', 'https://api.example.com/v1')).toBe(false);
    expect(leftServer('https://api.example.com/v1', '')).toBe(true);
  });

  it('empties the key and the values of the headers, keeping their names and what names the key', () => {
    const p = { apiKey: 'sk', extraHeaders: { 'X-Org': 'org-1', 'api-key': '{{apiKey}}', 'x-session': '{{conversationId}}' } };
    expect(withoutSecrets(p)).toEqual({ apiKey: '', extraHeaders: { 'X-Org': '', 'api-key': '{{apiKey}}', 'x-session': '{{conversationId}}' } });
    expect(withoutSecrets({ apiKey: 'sk' })).toEqual({ apiKey: '' });
    expect(holdsSecrets(p)).toBe(true);
    expect(holdsSecrets({ apiKey: '', extraHeaders: { 'api-key': '{{apiKey}}', 'X-Org': '' } })).toBe(false);
    expect(holdsSecrets({ apiKey: '', extraHeaders: { 'X-Org': 'org-1' } })).toBe(true);
  });
});
