import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/preact';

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
const CASE_DETAIL = {
  record: {
    row: 6, caseId: 'TC-077', submissionId: 'SUB-77', received: '2026-11-24', name: 'Quinn Madeup', role: 'Player', under18: false,
    team: 'Rockets', section: 'Senior', venue: 'Test Stadium', reportedBy: 'R. Referee (Referee)', witnesses: [], charges: [],
    account: 'Made-up account.', ban: false, status: 'Notice Issued', hearingDate: null, outcome: '', notes: '',
  },
  maxPenalty: { weeks: null, life: false }, suggestedCharge: '', suspension: null, history: [],
  lists: { status: ['Notice Issued', 'Complete'], outcome: ['Suspension'], role: [], division: [], charge: [] },
};
vi.mock('../src/api', () => ({
  call: vi.fn(async (action: string) => { if (action === 'case') return CASE_DETAIL; if (meError) throw meError; return me; }),
  onSignedOut: vi.fn((l: () => void) => { signedOutListener = l; return () => {}; }),
  setSessionActive: vi.fn(),
  ApiError: class ApiError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } },
}));

// Routing tests only need a stand-in for the real Board screen (covered in Board.test.tsx).
vi.mock('../src/screens/Board', () => ({ Board: () => <h1>Board</h1> }));
vi.mock('../src/screens/Supervisor', () => ({ Supervisor: () => <h1>Supervisor view</h1> }));
vi.mock('../src/screens/Users', () => ({ Users: () => <h1>Users</h1> }));
vi.mock('../src/screens/Penalties', () => ({ Penalties: () => <h1>Active penalties</h1> }));

import { App } from '../src/App';
import * as auth from '../src/auth';
import * as api from '../src/api';

async function signIn(role: string, hash: string) {
  me = { email: 'p@x.test', name: 'Pat Example', role };
  window.location.hash = hash;
  render(<App />);
  tokenCb('tok');
}

describe('App', () => {
  beforeEach(() => { cleanup(); window.location.hash = ''; meError = null; vi.mocked(auth.promptSignIn).mockClear(); vi.mocked(auth.signOut).mockClear(); });

  it('shows sign-in when there is no token', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'WBA Tribunal' })).toBeTruthy();
  });

  it('forces a Supervisor to #/supervisor', async () => {
    await signIn('Supervisor', '#/');
    await waitFor(() => expect(window.location.hash).toBe('#/supervisor'));
    expect(await screen.findByRole('heading', { name: 'Supervisor view' })).toBeTruthy();
    expect(screen.queryByText('Board')).toBeNull();
    expect(screen.getByText('Signed in as Pat Example · Supervisor')).toBeTruthy();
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

  it('shows the session-expired message over the current screen and re-prompts when a loaded session is rejected', async () => {
    await signIn('Tribunal', '#/');
    await screen.findByRole('heading', { name: 'Board' });
    expect(api.setSessionActive).toHaveBeenLastCalledWith(true);
    signedOutListener();
    const overlay = await screen.findByRole('dialog', { name: 'Sign in again' });
    expect(overlay.textContent).toContain('Your session has expired. Sign in again.');
    expect(auth.promptSignIn).toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Board' })).toBeTruthy(); // still mounted underneath
    expect(screen.queryByText(/don't have access/)).toBeNull();
  });

  it('keeps the case page and its unsaved edits mounted under the sign-in overlay, and removes the overlay after re-sign-in', async () => {
    await signIn('Tribunal', '#/case/TC-077');
    const notes = (await screen.findByLabelText('Notes')) as HTMLTextAreaElement;
    fireEvent.input(notes, { target: { value: 'Unsaved hearing notes' } });
    signedOutListener();
    await screen.findByRole('dialog', { name: 'Sign in again' });
    expect(screen.getByLabelText('Notes')).toBe(notes);
    expect(notes.value).toBe('Unsaved hearing notes');
    tokenCb('tok-2');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Sign in again' })).toBeNull());
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('Unsaved hearing notes');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeTruthy();
  });

  it('explicit sign-out disables auto-select and ends the session', async () => {
    await signIn('Tribunal', '#/');
    await screen.findByRole('heading', { name: 'Board' });
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(auth.signOut).toHaveBeenCalled();
    expect(api.setSessionActive).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole('heading', { name: 'WBA Tribunal' })).toBeTruthy();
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

  it('asks before leaving a case with unsaved changes, and stays if the answer is no', async () => {
    await signIn('Tribunal', '#/case/TC-077');
    await screen.findByLabelText('Notes');
    fireEvent.input(screen.getByLabelText('Notes'), { target: { value: 'Half-typed note' } });
    const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    window.location.hash = '#/penalties';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(ask).toHaveBeenCalledWith('You have changes that are not saved. Discard them?');
    expect(window.location.hash).toBe('#/case/TC-077');
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('Half-typed note');
    ask.mockReturnValueOnce(true);
    window.location.hash = '#/penalties';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await waitFor(() => expect(screen.queryByLabelText('Notes')).toBeNull());
    ask.mockRestore();
  });
  it('shows Active penalties in the nav in place of Archive and Suspensions', async () => {
    await signIn('Tribunal', '#/');
    await screen.findByRole('heading', { name: 'Board' });
    const nav = screen.getByRole('navigation', { name: 'Tribunal' });
    expect([...nav.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['Board', 'Active penalties', 'Supervisor view']);
    expect(screen.getByRole('link', { name: 'Active penalties' }).getAttribute('href')).toBe('#/penalties');
  });

  for (const old of ['#/archive', '#/suspensions']) {
    it(`opening ${old} ends up on #/penalties without adding a history entry`, async () => {
      me = { email: 'p@x.test', name: 'Pat Example', role: 'Tribunal' };
      window.location.hash = old;
      const entries = history.length;
      render(<App />);
      tokenCb('tok');
      expect(await screen.findByRole('heading', { name: 'Active penalties' })).toBeTruthy();
      expect(window.location.hash).toBe('#/penalties');
      expect(history.length).toBe(entries);
      expect(screen.getByRole('link', { name: 'Active penalties' }).getAttribute('aria-current')).toBe('page');
    });

    it(`following a ${old} link from another screen lands on #/penalties`, async () => {
      await signIn('Tribunal', '#/');
      await screen.findByRole('heading', { name: 'Board' });
      const ask = vi.spyOn(window, 'confirm');
      window.location.hash = old;
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(await screen.findByRole('heading', { name: 'Active penalties' })).toBeTruthy();
      expect(window.location.hash).toBe('#/penalties');
      expect(ask).not.toHaveBeenCalled();
      ask.mockRestore();
    });
  }
});
