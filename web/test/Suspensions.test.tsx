import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/preact';
import type { SuspensionDTO } from '../../shared/types';

const callMock = vi.fn();
vi.mock('../src/api', () => {
  class ApiError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } }
  return { call: (...a: unknown[]) => callMock(...a), ApiError };
});

import { ApiError } from '../src/api';
import { Suspensions } from '../src/screens/Suspensions';

function row(over: Partial<SuspensionDTO> = {}): SuspensionDTO {
  return {
    row: 6, name: 'Sam Example', playerNumber: '7', role: 'Player', team: 'Rockets', division: 'Senior',
    charge: 'Offensive language', weeks: 2, hearingDate: '2026-12-01', backdatedTo: null, caseId: 'TC-020',
    calc: { state: 'in_progress', start: '2026-12-01', lastDay: '2026-12-14', returnDate: '2026-12-15', served: 1, remaining: 1, backdateCredit: null, label: 'In progress' },
    ...over,
  };
}
const incomplete = row({ row: 7, name: 'Jo Blank', weeks: null, caseId: '', calc: { state: 'incomplete', start: null, lastDay: null, returnDate: null, served: 0, remaining: 0, backdateCredit: null, label: 'Incomplete' } });

function load(freeSlots = 10) {
  callMock.mockImplementation(async (action: string) => {
    if (action === 'suspensions') return { rows: [row(), incomplete], freeSlots };
    return undefined;
  });
}

describe('Suspensions', () => {
  beforeEach(() => { cleanup(); callMock.mockReset(); vi.unstubAllGlobals(); });

  it('lists rows, formats dates and flags incomplete rows', async () => {
    load();
    render(<Suspensions />);
    await screen.findByText('Sam Example');
    expect(screen.getByText('15 Dec 2026')).toBeTruthy();
    expect(screen.getByText('Incomplete').className).toContain('amber');
  });

  it('shows the slot banner when fewer than 5 slots remain', async () => {
    load(3);
    render(<Suspensions />);
    expect(await screen.findByText('Only 3 suspension slots left in the sheet. Ask the sheet owner to add more (see SETUP.md).')).toBeTruthy();
  });

  it('shows the server validation message inline when weeks is blank', async () => {
    load();
    callMock.mockImplementation(async (action: string) => {
      if (action === 'suspensions') return { rows: [row()], freeSlots: 10 };
      if (action === 'saveSuspension') throw new ApiError('validation', 'Weeks must be a whole number.');
    });
    render(<Suspensions />);
    await screen.findByText('Sam Example');
    fireEvent.click(screen.getByText('Add suspension'));
    fireEvent.input(screen.getByLabelText('Name'), { target: { value: 'New Person' } });
    fireEvent.click(screen.getByText('Save'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Weeks must be a whole number.');
    const sent = callMock.mock.calls.find((c) => c[0] === 'saveSuspension')![1];
    expect(sent.values.weeks).toBeNull();
    expect(sent.row).toBeUndefined();
  });

  it('edit sends the loaded values as base', async () => {
    load();
    render(<Suspensions />);
    fireEvent.click(await screen.findByText('Sam Example'));
    fireEvent.input(screen.getByLabelText('Weeks'), { target: { value: '3' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(callMock.mock.calls.some((c) => c[0] === 'saveSuspension')).toBe(true));
    const sent = callMock.mock.calls.find((c) => c[0] === 'saveSuspension')![1];
    expect(sent.row).toBe(6);
    expect(sent.base).toEqual({ name: 'Sam Example', playerNumber: '7', role: 'Player', team: 'Rockets', division: 'Senior', charge: 'Offensive language', weeks: 2, hearingDate: '2026-12-01', backdatedTo: null, caseId: 'TC-020' });
    expect(sent.values.weeks).toBe(3);
  });

  it('Remove asks for confirmation before calling removeSuspension', async () => {
    load();
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    render(<Suspensions />);
    fireEvent.click(await screen.findByText('Sam Example'));
    fireEvent.click(screen.getByText('Remove'));
    expect(confirm).toHaveBeenCalledWith('Remove this suspension? This cannot be undone in the app.');
    expect(callMock.mock.calls.some((c) => c[0] === 'removeSuspension')).toBe(false);
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByText('Remove'));
    await waitFor(() => expect(callMock.mock.calls.some((c) => c[0] === 'removeSuspension')).toBe(true));
    expect(callMock.mock.calls.find((c) => c[0] === 'removeSuspension')![1].row).toBe(6);
  });

  it('conflict shows the message and a Reload button', async () => {
    callMock.mockImplementation(async (action: string) => {
      if (action === 'suspensions') return { rows: [row()], freeSlots: 10 };
      if (action === 'saveSuspension') throw new ApiError('conflict', 'Someone else changed this row.');
    });
    render(<Suspensions />);
    fireEvent.click(await screen.findByText('Sam Example'));
    fireEvent.click(screen.getByText('Save'));
    expect((await screen.findByRole('alert')).textContent).toContain('Someone else changed this row.');
    fireEvent.click(screen.getByText('Reload'));
    await waitFor(() => expect(callMock.mock.calls.filter((c) => c[0] === 'suspensions').length).toBe(2));
  });
});
