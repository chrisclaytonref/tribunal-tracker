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
    name: 'Sam Example', role: 'Player', team: 'Rockets', division: 'Senior Men', group: 'Senior (Sun-Thu)',
    kind: 'suspension', reason: 'Offensive language', served: 1, weeks: 3, returnDate: '2026-12-22', endsThisWeek: false, ...over,
  };
}
function load(d: Partial<SupervisorDTO> = {}) {
  const data: SupervisorDTO = {
    restrictions: [
      r({}),
      r({ name: 'Jo Junior', team: 'Comets', group: 'Junior Sunday', served: 2, weeks: 2, returnDate: '2026-12-15', endsThisWeek: true }),
      r({ name: 'Pat Venue', team: 'Hawks', group: null, kind: 'venue_ban', reason: 'Banned from all venues', served: null, weeks: null, returnDate: null }),
    ],
    recentOutcomes: [{ name: 'Kim Sample', charge: 'Dissent', outcome: 'Suspended', weeks: 2, state: 'In progress' }],
    ...d,
  };
  callMock.mockResolvedValue(data);
}

describe('Supervisor', () => {
  beforeEach(() => { cleanup(); callMock.mockReset(); });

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

  it('keeps a group-null venue ban visible under the Junior Sat chip', async () => {
    load();
    render(<Supervisor />);
    await screen.findByText('Sam Example');
    fireEvent.click(screen.getByRole('button', { name: 'Junior Sat' }));
    expect(screen.getByRole('button', { name: 'Junior Sat' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Pat Venue')).toBeTruthy();
    expect(screen.queryByText('Sam Example')).toBeNull();
    expect(screen.getByText("Can't take part · 1")).toBeTruthy();
  });

  it('shows suspension line and the ends-this-week card', async () => {
    load();
    render(<Supervisor />);
    await screen.findByText('Sam Example');
    expect(screen.getByText('Suspended · 1 of 3 weeks · back 22 Dec 2026')).toBeTruthy();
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
});
