import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../src/auth', () => ({
  getToken: vi.fn(() => 'tok-123'),
  signOut: vi.fn(),
  dropToken: vi.fn(),
  refreshToken: vi.fn(async () => null),
}));
vi.mock('../src/config', () => ({ SCRIPT_URL: 'https://script.example/exec', GOOGLE_CLIENT_ID: 'cid' }));

import { call, ApiError, onSignedOut, setSessionActive } from '../src/api';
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

  it('with no session, drops the token and notifies on unauthenticated without trying to renew', async () => {
    setSessionActive(false);
    mockFetch({ ok: false, error: { code: 'unauthenticated', message: 'nope' } });
    const listener = vi.fn();
    const off = onSignedOut(listener);
    await expect(call('me')).rejects.toMatchObject({ code: 'unauthenticated' });
    expect(auth.refreshToken).not.toHaveBeenCalled();
    expect(auth.dropToken).toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled(); // auto-select stays on
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  describe('when a signed-in session gets unauthenticated', () => {
    const unauth = { ok: false, error: { code: 'unauthenticated', message: 'Sign in required' } };
    const reply = (...bodies: unknown[]) => {
      const fn = vi.fn();
      for (const b of bodies) fn.mockImplementationOnce(async () => ({ text: async () => JSON.stringify(b) }));
      vi.stubGlobal('fetch', fn);
      return fn;
    };
    beforeEach(() => setSessionActive(true));

    it('gets a fresh token quietly and retries the call once with it', async () => {
      const f = reply(unauth, { ok: true, data: { saved: true } });
      vi.mocked(auth.refreshToken).mockImplementationOnce(async () => {
        vi.mocked(auth.getToken).mockReturnValue('tok-new');
        return 'tok-new';
      });
      const listener = vi.fn();
      const off = onSignedOut(listener);
      await expect(call('saveCase', { caseId: 'TC-1' })).resolves.toEqual({ saved: true });
      expect(f).toHaveBeenCalledTimes(2);
      const body = JSON.parse((f.mock.calls[1] as unknown as [string, RequestInit])[1].body as string);
      expect(body).toEqual({ token: 'tok-new', action: 'saveCase', payload: { caseId: 'TC-1' } });
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(listener).not.toHaveBeenCalled();
      off();
      vi.mocked(auth.getToken).mockReturnValue('tok-123');
    });

    it('retries only once, then notifies so the app can ask the person to sign in', async () => {
      const f = reply(unauth, unauth);
      vi.mocked(auth.refreshToken).mockResolvedValueOnce('tok-new');
      const listener = vi.fn();
      const off = onSignedOut(listener);
      await expect(call('saveCase', {})).rejects.toMatchObject({ code: 'unauthenticated' });
      expect(f).toHaveBeenCalledTimes(2);
      expect(auth.refreshToken).toHaveBeenCalledTimes(1);
      expect(auth.signOut).not.toHaveBeenCalled();
      expect(listener).toHaveBeenCalledTimes(1);
      off();
    });

    it('does not retry when no fresh token arrives', async () => {
      const f = reply(unauth);
      vi.mocked(auth.refreshToken).mockResolvedValueOnce(null);
      const listener = vi.fn();
      const off = onSignedOut(listener);
      await expect(call('board')).rejects.toMatchObject({ code: 'unauthenticated' });
      expect(f).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledTimes(1);
      off();
    });
  });

  it('shows a clear message when the sheet is busy', async () => {
    mockFetch({ ok: false, error: { code: 'busy', message: '' } });
    await expect(call('saveCase', {})).rejects.toMatchObject({ code: 'busy', message: 'The sheet is busy. Try again in a moment.' });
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
