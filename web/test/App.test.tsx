import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/preact';

let tokenCb: (t: string | null) => void = () => {};
vi.mock('../src/auth', () => ({
  initAuth: vi.fn((cb: (t: string | null) => void) => { tokenCb = cb; }),
  renderSignInButton: vi.fn(),
  getToken: vi.fn(() => 'tok'),
  signOut: vi.fn(),
}));
vi.mock('../src/config', () => ({ SCRIPT_URL: 'u', GOOGLE_CLIENT_ID: 'c' }));

let me: { email: string; name: string; role: string };
let signedOutListener: () => void = () => {};
vi.mock('../src/api', () => ({
  call: vi.fn(async () => me),
  onSignedOut: vi.fn((l: () => void) => { signedOutListener = l; return () => {}; }),
  ApiError: class extends Error {},
}));

import { App } from '../src/App';

async function signIn(role: string, hash: string) {
  me = { email: 'p@x.test', name: 'Pat Example', role };
  window.location.hash = hash;
  render(<App />);
  tokenCb('tok');
}

describe('App', () => {
  beforeEach(() => { cleanup(); window.location.hash = ''; });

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

  it('shows the no-access message after an unauthenticated response', async () => {
    await signIn('Tribunal', '#/');
    await screen.findByRole('heading', { name: 'Board' });
    signedOutListener();
    expect(await screen.findByText("You don't have access. Ask a tribunal admin to add you.")).toBeTruthy();
  });
});
