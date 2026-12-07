import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('auth script loading', () => {
  beforeEach(() => {
    vi.resetModules();
    document.head.innerHTML = '';
    delete (window as { google?: unknown }).google;
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('reports a failure when the Google script errors', async () => {
    const auth = await import('../src/auth');
    const onError = vi.fn();
    auth.initAuth(() => {}, onError);
    document.querySelector('script')!.dispatchEvent(new Event('error'));
    await vi.advanceTimersByTimeAsync(0);
    expect(onError).toHaveBeenCalledWith(auth.LOAD_FAILED);
  });

  it('prompts after initialize and on promptSignIn', async () => {
    const prompt = vi.fn();
    (window as { google?: unknown }).google = { accounts: { id: { initialize: vi.fn(), renderButton: vi.fn(), disableAutoSelect: vi.fn(), prompt } } };
    const auth = await import('../src/auth');
    auth.initAuth(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(prompt).toHaveBeenCalledTimes(1);
    auth.promptSignIn();
    expect(prompt).toHaveBeenCalledTimes(2);
  });

  it('stops polling after 10s and reports, and cancel stops it earlier', async () => {
    const auth = await import('../src/auth');
    const el = document.createElement('div');
    const onError = vi.fn();
    auth.renderSignInButton(el, onError);
    // script loads but GIS never initialises
    (window as { google?: unknown }).google = { accounts: { id: {} } };
    document.querySelector('script')!.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(9000);
    expect(onError).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(onError).toHaveBeenCalledWith(auth.LOAD_FAILED);

    vi.resetModules();
    const auth2 = await import('../src/auth');
    const onError2 = vi.fn();
    const cancel = auth2.renderSignInButton(el, onError2);
    cancel();
    await vi.advanceTimersByTimeAsync(12000);
    expect(onError2).not.toHaveBeenCalled();
  });

  const jwt = (exp: number) => `h.${btoa(JSON.stringify({ exp })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.s`;
  const fakeGoogle = () => {
    let callback: (r: { credential?: string }) => void = () => {};
    const id = {
      initialize: vi.fn((cfg: { callback: typeof callback }) => { callback = cfg.callback; }),
      renderButton: vi.fn(), disableAutoSelect: vi.fn(), prompt: vi.fn(),
    };
    (window as { google?: unknown }).google = { accounts: { id } };
    return { id, credential: (c: string) => callback({ credential: c }) };
  };

  it('quietly re-prompts about 5 minutes before the token expires', async () => {
    const g = fakeGoogle();
    const auth = await import('../src/auth');
    const onToken = vi.fn();
    auth.initAuth(onToken);
    await vi.advanceTimersByTimeAsync(0);
    expect(g.id.prompt).toHaveBeenCalledTimes(1);
    const nowSec = Math.floor(Date.now() / 1000);
    g.credential(jwt(nowSec + 3600));
    expect(onToken).toHaveBeenCalledWith(expect.stringMatching(/^h\./));
    await vi.advanceTimersByTimeAsync((3600 - 300 - 2) * 1000);
    expect(g.id.prompt).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(4000);
    expect(g.id.prompt).toHaveBeenCalledTimes(2);
  });

  it('refreshToken prompts and resolves with the next credential, without disabling auto-select', async () => {
    const g = fakeGoogle();
    const auth = await import('../src/auth');
    auth.initAuth(() => {});
    await vi.advanceTimersByTimeAsync(0);
    const p = auth.refreshToken();
    const p2 = auth.refreshToken();
    expect(g.id.prompt).toHaveBeenCalledTimes(2); // initial + one refresh shared by both callers
    g.credential('fresh-token');
    await expect(p).resolves.toBe('fresh-token');
    await expect(p2).resolves.toBe('fresh-token');
    expect(auth.getToken()).toBe('fresh-token');
    expect(g.id.disableAutoSelect).not.toHaveBeenCalled();
  });

  it('refreshToken resolves null when no credential arrives in time', async () => {
    fakeGoogle();
    const auth = await import('../src/auth');
    auth.initAuth(() => {});
    await vi.advanceTimersByTimeAsync(0);
    const p = auth.refreshToken();
    await vi.advanceTimersByTimeAsync(20000);
    await expect(p).resolves.toBeNull();
  });

  it('explicit sign-out disables auto-select and cancels the scheduled renewal', async () => {
    const g = fakeGoogle();
    const auth = await import('../src/auth');
    auth.initAuth(() => {});
    await vi.advanceTimersByTimeAsync(0);
    g.credential(jwt(Math.floor(Date.now() / 1000) + 3600));
    auth.signOut();
    expect(g.id.disableAutoSelect).toHaveBeenCalledTimes(1);
    expect(auth.getToken()).toBeNull();
    await vi.advanceTimersByTimeAsync(3600 * 1000);
    expect(g.id.prompt).toHaveBeenCalledTimes(1);
  });
});
