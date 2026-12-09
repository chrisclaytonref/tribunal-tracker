import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/preact';
import type { UserRecord } from '../../shared/types';

const callMock = vi.fn();
vi.mock('../src/api', () => {
  class ApiError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } }
  return { call: (...a: unknown[]) => callMock(...a), ApiError };
});

import { ApiError } from '../src/api';
import { Users } from '../src/screens/Users';

const users: UserRecord[] = [
  { row: 2, email: 'sam@example.com', name: 'Sam Example', role: 'Tribunal', active: true },
];

function load() {
  callMock.mockImplementation(async (action: string, p: unknown) => {
    if (action === 'users') return users;
    if (action === 'saveUser') return { row: 3, ...(p as object) };
  });
}
const saves = () => callMock.mock.calls.filter((c) => c[0] === 'saveUser');

describe('Users', () => {
  beforeEach(() => { cleanup(); callMock.mockReset(); });

  it('adds a person with a trimmed, lower-cased email and reloads', async () => {
    load();
    render(<Users />);
    await screen.findByText('sam@example.com');
    fireEvent.input(screen.getByLabelText('New email'), { target: { value: '  New.Person@Example.COM ' } });
    fireEvent.input(screen.getByLabelText('New name'), { target: { value: 'New Person' } });
    fireEvent.change(screen.getByLabelText('New role'), { target: { value: 'Supervisor' } });
    fireEvent.click(screen.getByText('Add person'));
    await waitFor(() => expect(saves().length).toBe(1));
    expect(saves()[0][1]).toEqual({ email: 'new.person@example.com', name: 'New Person', role: 'Supervisor', active: true });
    await waitFor(() => expect(callMock.mock.calls.filter((c) => c[0] === 'users').length).toBe(2));
  });

  it('shows a server validation error inline', async () => {
    load();
    callMock.mockImplementation(async (action: string) => {
      if (action === 'users') return users;
      if (action === 'saveUser') throw new ApiError('validation', 'Email is not valid.');
    });
    render(<Users />);
    await screen.findByText('sam@example.com');
    fireEvent.input(screen.getByLabelText('New email'), { target: { value: 'bad' } });
    fireEvent.click(screen.getByText('Add person'));
    expect((await screen.findByRole('alert')).textContent).toBe('Email is not valid.');
  });

  it('asks before changing a role or removing access, then saves', async () => {
    load();
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<Users />);
    await screen.findByText('sam@example.com');
    fireEvent.change(screen.getByLabelText('Role for sam@example.com'), { target: { value: 'Admin' } });
    expect(ask).toHaveBeenLastCalledWith('Change Sam Example from Tribunal to Admin? They can see and change everything, including who has access.');
    await waitFor(() => expect(saves().length).toBe(1));
    expect(saves()[0][1]).toEqual({ email: 'sam@example.com', name: 'Sam Example', role: 'Admin', active: true });
    fireEvent.click(screen.getByLabelText('Active for sam@example.com'));
    expect(ask).toHaveBeenLastCalledWith("Remove access for Sam Example? They won't be able to sign in until it's turned back on.");
    await waitFor(() => expect(saves().length).toBe(2));
    expect(saves()[1][1]).toEqual({ email: 'sam@example.com', name: 'Sam Example', role: 'Tribunal', active: false });
    ask.mockRestore();
  });

  it('saves nothing when the change is not confirmed', async () => {
    load();
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<Users />);
    await screen.findByText('sam@example.com');
    fireEvent.click(screen.getByLabelText('Active for sam@example.com'));
    expect(saves().length).toBe(0);
    ask.mockRestore();
  });

  it("locks the signed-in admin's own role and access", async () => {
    load();
    render(<Users me="Sam@Example.com" />);
    await screen.findByText('sam@example.com');
    expect((screen.getByLabelText('Role for sam@example.com') as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByLabelText('Active for sam@example.com') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('(you)')).toBeTruthy();
  });
});
