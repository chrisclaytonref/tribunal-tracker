import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/preact';
import type { ArchiveRowDTO } from '../../shared/types';

const callMock = vi.fn();
vi.mock('../src/api', () => {
  class ApiError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } }
  return { call: (...a: unknown[]) => callMock(...a), ApiError };
});

import { Archive } from '../src/screens/Archive';

const row = (caseId: string, name: string, received: string | null): ArchiveRowDTO => ({
  caseId, name, teamDivision: 'Rockets · Senior', outcome: 'Suspension', hearingDate: null, received,
});

describe('Archive', () => {
  beforeEach(() => { cleanup(); callMock.mockReset(); });

  it('filters by received date from and to, inclusive', async () => {
    callMock.mockResolvedValue([
      row('TC-1', 'Ann Madeup', '2026-10-01'),
      row('TC-2', 'Ben Madeup', '2026-11-15'),
      row('TC-3', 'Cat Madeup', '2026-12-01'),
      row('TC-4', 'Dan Madeup', null),
    ]);
    render(<Archive />);
    await screen.findByText('Ann Madeup');
    fireEvent.input(screen.getByLabelText('Received from'), { target: { value: '2026-11-15' } });
    expect(screen.queryByText('Ann Madeup')).toBeNull();
    expect(screen.getByText('Ben Madeup')).toBeTruthy();
    expect(screen.getByText('Cat Madeup')).toBeTruthy();
    expect(screen.queryByText('Dan Madeup')).toBeNull(); // no received date: outside any date range
    fireEvent.input(screen.getByLabelText('Received to'), { target: { value: '2026-11-30' } });
    expect(screen.getByText('Ben Madeup')).toBeTruthy();
    expect(screen.queryByText('Cat Madeup')).toBeNull();
    fireEvent.input(screen.getByLabelText('Received from'), { target: { value: '' } });
    fireEvent.input(screen.getByLabelText('Received to'), { target: { value: '' } });
    expect(screen.getByText('Dan Madeup')).toBeTruthy();
  });
});
