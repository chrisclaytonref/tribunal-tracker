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
});
