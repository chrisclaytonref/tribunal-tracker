import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/preact';
import type { RestrictionDTO, SupervisorDTO } from '../../shared/types';

const callMock = vi.fn();
vi.mock('../src/api', () => {
  class ApiError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } }
  return { call: (...a: unknown[]) => callMock(...a), ApiError };
});

import { Supervisor } from '../src/screens/Supervisor';

function r(over: Partial<RestrictionDTO>): RestrictionDTO {
  return {
    name: 'Sam Example', role: 'Player', team: 'Rockets', division: 'Senior Men', nights: ['Mon', 'Wed'], nightKnown: true,
    kind: 'suspension', reason: 'Offensive language', served: 1, weeks: 3, returnDate: '2026-12-22', endsThisWeek: false, starts: null, ...over,
  };
}
function load(d: Partial<SupervisorDTO> = {}) {
  const data: SupervisorDTO = {
    restrictions: [
      r({}),
      r({ name: 'Jo Junior', team: 'Comets', nights: ['Sun'], served: 2, weeks: 2, returnDate: '2026-12-15', endsThisWeek: true }),
      r({ name: 'Pat Venue', team: 'Hawks', nights: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'], kind: 'venue_ban', reason: 'Banned from all venues', served: null, weeks: null, returnDate: null }),
    ],
    recentOutcomes: [{ name: 'Kim Sample', charge: 'Dissent', outcome: 'Suspended', weeks: 2, state: 'In progress' }],
    ...d,
  };
  callMock.mockResolvedValue(data);
}

describe('Supervisor', () => {
  beforeEach(() => { localStorage.clear(); cleanup(); callMock.mockReset(); });

  it('shows Not found in tribunal records for a search with no match, never "no restrictions"', async () => {
    load();
    render(<Supervisor />);
    await screen.findByText('Sam Example');
    fireEvent.input(screen.getByLabelText('Search name or team'), { target: { value: 'zzz' } });
    expect(screen.getByText('Not found in tribunal records')).toBeTruthy();
    expect(document.body.textContent!.toLowerCase()).not.toContain('no restrictions');
  });

  it('empty unfiltered list avoids the words "no restrictions"', async () => {
    load({ restrictions: [] });
    render(<Supervisor />);
    await screen.findByText('Nobody is listed right now');
    expect(document.body.textContent!.toLowerCase()).not.toContain('no restrictions');
  });

  it('keeps an every-night venue ban visible under the Sat chip', async () => {
    load();
    render(<Supervisor />);
    await screen.findByText('Sam Example');
    fireEvent.click(screen.getByRole('button', { name: 'Sat' }));
    expect(screen.getByRole('button', { name: 'Sat' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Pat Venue')).toBeTruthy();
    expect(screen.queryByText('Sam Example')).toBeNull();
    expect(screen.getByText("Can't take part · 1")).toBeTruthy();
  });

  it('shows suspension line and the ends-this-week card', async () => {
    load();
    render(<Supervisor />);
    await screen.findByText('Sam Example');
    expect(screen.getByText('Suspended · week 2 of 3 · back 22 Dec 2026')).toBeTruthy();
    expect(screen.getByText('Last week · clear from 15 Dec 2026')).toBeTruthy();
    expect(screen.getByText('Last week · clear from 15 Dec 2026').closest('.rcard')!.className).toContain('ends');
    expect(screen.getByText('Banned from all venues')).toBeTruthy();
    expect(screen.getByText("Can't take part · 3")).toBeTruthy();
  });

  it('lists recent outcomes', async () => {
    load();
    render(<Supervisor />);
    await screen.findByText('Recent outcomes');
    expect(screen.getByText('Kim Sample')).toBeTruthy();
    expect(screen.getByText(/Dissent/)).toBeTruthy();
  });

  it('searches every night while the search box has text, even with a chip on', async () => {
    load();
    render(<Supervisor />);
    await screen.findByText('Sam Example');
    fireEvent.click(screen.getByRole('button', { name: 'Sat' }));
    expect(screen.queryByText('Sam Example')).toBeNull();
    fireEvent.input(screen.getByLabelText('Search name or team'), { target: { value: 'sam ex' } });
    expect(screen.getByText('Sam Example')).toBeTruthy(); // Mon/Wed senior
    expect(screen.queryByText('Not found in tribunal records')).toBeNull();
    expect(screen.getByText('Searching all nights')).toBeTruthy();
    fireEvent.input(screen.getByLabelText('Search name or team'), { target: { value: '' } });
    expect(screen.queryByText('Searching all nights')).toBeNull();
    expect(screen.queryByText('Sam Example')).toBeNull();
  });

  it('shows readable labels for recent outcome states', async () => {
    load({
      recentOutcomes: [
        { name: 'Ann Madeup', charge: 'A', outcome: 'Suspension', weeks: 2, state: 'served' },
        { name: 'Ben Madeup', charge: 'B', outcome: 'Suspension', weeks: 3, state: 'in_progress' },
        { name: 'Cat Madeup', charge: 'C', outcome: 'Suspension', weeks: 4, state: 'not_yet' },
        { name: 'Dan Madeup', charge: 'D', outcome: 'Suspension', weeks: 5, state: 'incomplete' },
      ],
    });
    render(<Supervisor />);
    await screen.findByText('Ann Madeup');
    expect(screen.getByText('Suspension · 2 weeks · Served')).toBeTruthy();
    expect(screen.getByText('Suspension · 3 weeks · Serving')).toBeTruthy();
    expect(screen.getByText('Suspension · 4 weeks · Not started yet')).toBeTruthy();
    expect(screen.getByText('Suspension · 5 weeks · Details incomplete')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/in_progress|not_yet/);
  });

  it('shows when an upcoming suspension starts', async () => {
    load({ restrictions: [r({ name: 'Una Later', served: 0, weeks: 3, starts: '2026-12-10', returnDate: '2026-12-31' })] });
    render(<Supervisor />);
    await screen.findByText('Una Later');
    expect(screen.getByText('Starts 10 Dec 2026 · 3 weeks · back 31 Dec 2026')).toBeTruthy();
  });

  it('groups people under their team', async () => {
    load();
    render(<Supervisor />);
    await screen.findByText('Sam Example');
    const teams = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(teams).toEqual(['Rockets', 'Comets', 'Hawks']);
  });

  it('shows when the list was checked and refreshes it on demand', async () => {
    load();
    render(<Supervisor />);
    await screen.findByText('Sam Example');
    expect(await screen.findByText(/^Checked /)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await vi.waitFor(() => expect(callMock).toHaveBeenCalledTimes(2));
    expect(callMock).toHaveBeenLastCalledWith('supervisor', undefined);
  });

  it('prints the list', async () => {
    load();
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<Supervisor />);
    await screen.findByText('Sam Example');
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalled();
    print.mockRestore();
  });

  it('has a chip per night plus All', async () => {
    load();
    render(<Supervisor />);
    await screen.findByText('Sam Example');
    const names = screen.getAllByRole('button').map((b) => b.textContent).filter((t) => ['Sat','Sun','Mon','Tue','Wed','Thu','All'].includes(t!));
    expect(names).toEqual(['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'All']);
  });

  it('Mon hides a Saturday junior and keeps a Mon senior', async () => {
    load({ restrictions: [r({}), r({ name: 'Sal Saturday', team: 'Comets', nights: ['Sat'] })] });
    render(<Supervisor />);
    await screen.findByText('Sam Example');
    fireEvent.click(screen.getByRole('button', { name: 'Mon' }));
    expect(screen.getByText('Sam Example')).toBeTruthy();
    expect(screen.queryByText('Sal Saturday')).toBeNull();
  });

  it('remembers the night across remounts and ignores an invalid stored value', async () => {
    load();
    const first = render(<Supervisor />);
    await screen.findByText('Sam Example');
    fireEvent.click(screen.getByRole('button', { name: 'Sun' }));
    expect(localStorage.getItem('tribunal-night')).toBe('Sun');
    first.unmount();
    render(<Supervisor />);
    await screen.findByText('Jo Junior');
    expect(screen.getByRole('button', { name: 'Sun' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText('Sam Example')).toBeNull();
    cleanup();
    localStorage.setItem('tribunal-night', 'Fri');
    render(<Supervisor />);
    await screen.findByText('Sam Example');
    expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('shows Night not recorded when the night is a guess', async () => {
    load({ restrictions: [r({ name: 'Gus Guess', nights: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'], nightKnown: false }), r({ name: 'Ken Known' })] });
    render(<Supervisor />);
    await screen.findByText('Gus Guess');
    expect(screen.getAllByText('Night not recorded')).toHaveLength(1);
  });
});
