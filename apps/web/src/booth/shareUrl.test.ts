import { describe, expect, it } from 'vitest';
import { buildShareUrl } from './shareUrl';

describe('buildShareUrl', () => {
  const token = 'abc123';

  it('keeps the server path but uses the origin the guest opened', () => {
    // Regression: the API can report 127.0.0.1 behind the dev proxy, which makes
    // the QR useless on a phone. The origin must follow the address in the URL bar.
    const result = buildShareUrl('http://127.0.0.1:3001/p/abc123', token, 'http://192.168.1.20:3000');
    expect(result).toBe('http://192.168.1.20:3000/p/abc123');
  });

  it('follows a custom domain as well', () => {
    expect(buildShareUrl('http://127.0.0.1:3001/p/abc123', token, 'https://test1.komsan.me'))
      .toBe('https://test1.komsan.me/p/abc123');
  });

  it('preserves https when the booth is served over TLS', () => {
    expect(buildShareUrl('https://127.0.0.1:3001/p/abc123', token, 'https://booth.local'))
      .toBe('https://booth.local/p/abc123');
  });

  it('uses external publicUrl when booth origin is localhost so phones can scan it', () => {
    expect(buildShareUrl('https://test1.komsan.me/p/abc123', token, 'http://localhost:3000'))
      .toBe('https://test1.komsan.me/p/abc123');
  });

  it('never leaks 127.0.0.1 or localhost into the QR when a LAN IP is used', () => {
    const result = buildShareUrl('http://127.0.0.1:3001/p/abc123', token, 'http://10.0.0.15:3000');
    expect(result).not.toContain('127.0.0.1');
    expect(result).not.toContain('localhost');
  });

  it('builds the share path from the token when the server sends no URL', () => {
    expect(buildShareUrl(undefined, token, 'http://192.168.1.20:3000'))
      .toBe('http://192.168.1.20:3000/p/abc123');
  });

  it('encodes tokens that need escaping', () => {
    expect(buildShareUrl(undefined, 'a/b+c', 'http://192.168.1.20:3000'))
      .toBe('http://192.168.1.20:3000/p/a%2Fb%2Bc');
  });

  it('ignores query and hash from the server URL', () => {
    expect(buildShareUrl('http://127.0.0.1:3001/p/abc123?x=1#top', token, 'https://booth.local'))
      .toBe('https://booth.local/p/abc123');
  });
});