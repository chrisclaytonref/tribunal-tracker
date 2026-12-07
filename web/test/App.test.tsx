import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/preact';

let tokenCb: (t: string | null) => void = () => {};
let errorCb: (m: string) => void = () => {};
let meError: Error | null = null;
vi.mock('../src/auth', () => ({
  initAuth: vi.fn((cb: (t: string | null) => void, err?: (m: string) => void) => { tokenCb = cb; errorCb = err ?? (() => {}); }),
  promptSignIn: vi.fn(),
  renderSignInButton: vi.fn(),
  getToken: vi.fn(() => 'tok'),
  signOut: vi.fn(),
}));
vi.mock('../src/config', () => ({ SCRIPT_URL: 'u', GOOGLE_CLIENT_ID: 'c' }));

let me: { email: string; name: string; role: string };
let signedOutListener: () => void = () => {};
vi.mock('../src/api', () => ({
  call: vi.fn(async () => { if (meError) throw meError; return me; }),
  onSignedOut: vi.fn((l: () => void) => { signedOutListener = l; return () => {}; }),
  ApiError: class ApiError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } },
}));

// Routing tests only need a stand-in for the real Board screen (covered in Board.test.tsx).
vi.mock('../src/screens/Board', () => ({ Board: () => <h1>Board</h1> }));
vi.mock('../src/screens/Supervisor', () => ({ Supervisor: () => <h1>Supervisor view</h1> }));
vi.mock('../src/screens/Users', () => ({ Users: () => <h1>Users</h1> }));

import { App } from '../src/App';
import * as auth from '../src/auth';

async function signIn(role: string, hash: string) {
  me = { email: 'p@x.test', name: 'Pat Example', role };
  window.location.hash = hash;
  render(<App />);
  tokenCb('tok');
}

describe('App', () => {
  beforeEach(() => { cleanup(); window.location.hash = ''; meError = null; vi.mocked(auth.promptSignIn).mockClear(); });

  it('shows sign-in when there is no token', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'WBA Tribunal' })).toBeTruthy();
  });

  it('forces a Supervisor to #/supervisor', async () => {
    await signIn('Supervisor', '#/');
    await waitFor(() => expect(window.location.hash).toBe('#/supervisor'));
    expect(await screen.findByRole('heading', { name: 'Supervisor view' })).toBeTruthy();
    expect(screen.queryByText('Board')).toBeNull();
    expect(screen.getByText('Pat Example · Supervisor')).toBeTruthy();
  });

  it('redirects a Tribunal user from #/users to #/', async () => {
    await signIn('Tribunal', '#/users');
    await waitFor(() => expect(window.location.hash).toBe('#/'));
    expect(await screen.findByRole('heading', { name: 'Board' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Users' })).toBeNull();
  });

  it('lets an Admin reach #/users and see the Users tab', async () => {
    await signIn('Admin', '#/users');
    expect(await screen.findByRole('heading', { name: 'Users' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Users' })).toBeTruthy();
  });

  it('shows the session-expired message and re-prompts when a loaded session is rejected', async () => {
    await signIn('Tribunal', '#/');
    await screen.findByRole('heading', { name: 'Board' });
    signedOutListener();
    expect(await screen.findByText('Your session has expired. Sign in again.')).toBeTruthy();
    expect(auth.promptSignIn).toHaveBeenCalled();
    expect(screen.queryByText(/don't have access/)).toBeNull();
  });

  it('shows the no-access message when the first me call is unauthenticated', async () => {
    me = { email: 'p@x.test', name: 'Pat', role: 'Tribunal' };
    render(<App />);
    meError = Object.assign(new Error('x'), { code: 'unauthenticated' });
    tokenCb('tok');
    signedOutListener();
    expect(await screen.findByText("You don't have access. Ask a tribunal admin to add you.")).toBeTruthy();
    expect(auth.promptSignIn).not.toHaveBeenCalled();
  });

  it('shows the error message when me fails for another reason', async () => {
    meError = new (await import('../src/api')).ApiError('validation' as never, 'Could not reach the tribunal server. Try again.');
    render(<App />);
    tokenCb('tok');
    expect(await screen.findByText('Could not reach the tribunal server. Try again.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'WBA Tribunal' })).toBeTruthy();
  });

  it('shows the load-failure message when Google sign-in cannot load', async () => {
    render(<App />);
    errorCb("Google sign-in couldn't load. Check your connection and reload the page.");
    expect(await screen.findByText("Google sign-in couldn't load. Check your connection and reload the page.")).toBeTruthy();
  });
});
