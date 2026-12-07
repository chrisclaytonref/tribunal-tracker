import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../src/auth', () => ({
  getToken: vi.fn(() => 'tok-123'),
  signOut: vi.fn(),
}));
vi.mock('../src/config', () => ({ SCRIPT_URL: 'https://script.example/exec', GOOGLE_CLIENT_ID: 'cid' }));

import { call, ApiError, onSignedOut } from '../src/api';
import * as auth from '../src/auth';

function mockFetch(body: unknown, asText = false) {
  const fn = vi.fn(async () => ({ text: async () => (asText ? (body as string) : JSON.stringify(body)) }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('api.call', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends the token in the body, not the URL', async () => {
    const f = mockFetch({ ok: true, data: { email: 'a@x.test' } });
    const out = await call<{ email: string }>('me');
    expect(out.email).toBe('a@x.test');
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://script.example/exec');
    expect(url).not.toContain('token');
    expect(JSON.parse(init.body as string)).toEqual({ token: 'tok-123', action: 'me' });
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('follow');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('text/plain;charset=utf-8');
  });

  it('clears the token and notifies on unauthenticated', async () => {
    mockFetch({ ok: false, error: { code: 'unauthenticated', message: 'nope' } });
    const listener = vi.fn();
    onSignedOut(listener);
    await expect(call('me')).rejects.toMatchObject({ code: 'unauthenticated' });
    expect(auth.signOut).toHaveBeenCalled();
    expect(listener).toHaveBeenCalled();
  });

  it('throws ApiError with the server code on other failures', async () => {
    mockFetch({ ok: false, error: { code: 'forbidden', message: 'Not allowed' } });
    const err = (await call("x").catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('forbidden');
    expect(err.message).toBe('Not allowed');
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('maps non-JSON responses and network failures to a friendly validation error', async () => {
    mockFetch('<html>oops</html>', true);
    await expect(call('x')).rejects.toMatchObject({ code: 'validation', message: 'Could not reach the tribunal server. Try again.' });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    await expect(call('x')).rejects.toMatchObject({ code: 'validation', message: 'Could not reach the tribunal server. Try again.' });
  });
});
