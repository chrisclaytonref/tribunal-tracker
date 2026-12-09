import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/preact';
import type { BoardDTO } from '../../shared/types';

const callMock = vi.fn();
vi.mock('../src/api', () => ({
  call: (...a: unknown[]) => callMock(...a),
  ApiError: class ApiError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } },
}));

import { Board } from '../src/screens/Board';

const COLS = ['New report', 'Notice issued', 'Info requested', 'Hearing set', 'Delayed', 'Escalated'] as const;
function board(freeSlots: number): BoardDTO {
  return {
    counts: { open: 7, hearingsThisWeek: 2, serving: 6, venueBans: 1 },
    columns: COLS.map((column) => ({
      column,
      cards: column === 'Hearing set'
        ? [{ caseId: 'TC-026', name: 'Alex Example', role: 'Player', teamDivision: 'Rockets / Senior', hearingDate: '2026-12-14', tags: [], ban: true, received: '2026-11-24' }]
        : [],
    })),
    freeSlots,
  };
}

describe('Board', () => {
  beforeEach(() => { cleanup(); callMock.mockReset(); window.location.hash = ''; });

  it('shows Loading… then six columns in order, tiles and a Venue ban line', async () => {
    callMock.mockResolvedValue(board(10));
    render(<Board />);
    expect(screen.getByText('Loading…')).toBeTruthy();
    await screen.findByText(/TC-026/);
    const heads = Array.from(document.querySelectorAll('.col h2')).map((h) => h.textContent);
    expect(heads).toEqual(['New report · 0', 'Notice issued · 0', 'Info requested · 0', 'Hearing set · 1', 'Delayed · 0', 'Escalated · 0']);
    expect(screen.getByText('Open cases')).toBeTruthy();
    expect(screen.getByText('Hearings this week')).toBeTruthy();
    expect(screen.getByText('Serving suspensions')).toBeTruthy();
    expect(screen.getByText('Venue bans in force')).toBeTruthy();
    const ban = screen.getByText('Venue ban').closest('.ban')!;
    expect(ban).toBeTruthy();
    expect(ban.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(Array.from(document.querySelectorAll('.tag')).some((t) => t.textContent === 'Venue ban')).toBe(false);
    expect(screen.getByText(/14 Dec 2026/)).toBeTruthy();
  });

  it('clicking a card goes to the case page', async () => {
    callMock.mockResolvedValue(board(10));
    render(<Board />);
    fireEvent.click(await screen.findByText(/TC-026/));
    expect(window.location.hash).toBe('#/case/TC-026');
  });

  it('shows the slot banner at 3 free slots but not at 10', async () => {
    callMock.mockResolvedValue(board(3));
    render(<Board />);
    await screen.findByText(/TC-026/);
    expect(screen.getByText('Only 3 suspension slots left in the sheet. Ask the sheet owner to add more (see SETUP.md).')).toBeTruthy();
    cleanup();
    callMock.mockResolvedValue(board(10));
    render(<Board />);
    await screen.findByText(/TC-026/);
    expect(screen.queryByText(/suspension slots left/)).toBeNull();
  });

  it('shows the error message when the fetch fails', async () => {
    callMock.mockRejectedValue(new Error('Could not reach the tribunal server. Try again.'));
    render(<Board />);
    expect(await screen.findByText('Could not reach the tribunal server. Try again.')).toBeTruthy();
  });

  it('shows how long ago each report came in', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T01:00:00Z')); // 20 Dec in Melbourne
    callMock.mockResolvedValue(board(10));
    render(<Board />);
    await screen.findByText(/TC-026/);
    expect(screen.getByText('26 days old')).toBeTruthy();
    vi.useRealTimers();
  });

  it('filters cards by name, case or team', async () => {
    const b = board(10);
    b.columns[0].cards.push({ caseId: 'TC-030', name: 'Blair Other', role: 'Coach', teamDivision: 'Hawks · 2', hearingDate: null, tags: [], ban: false, received: null });
    callMock.mockResolvedValue(b);
    render(<Board />);
    await screen.findByText(/TC-026/);
    fireEvent.input(screen.getByLabelText('Search cases'), { target: { value: 'hawks' } });
    expect(screen.queryByText(/TC-026/)).toBeNull();
    expect(screen.getByText(/TC-030/)).toBeTruthy();
    expect(screen.getByText('New report · 1')).toBeTruthy();
    fireEvent.input(screen.getByLabelText('Search cases'), { target: { value: 'zzz' } });
    expect(screen.getByText('No open cases match "zzz"')).toBeTruthy();
  });
});
