import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/preact';
import type { PastCaseDTO, PenaltiesDTO, PenaltyDTO, SuspensionDTO } from '../../shared/types';

const callMock = vi.fn();
vi.mock('../src/api', () => {
  class ApiError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } }
  return { call: (...a: unknown[]) => callMock(...a), ApiError };
});

import { ApiError } from '../src/api';
import { Penalties } from '../src/screens/Penalties';

// Melbourne date for this instant is 2026-12-09.
const NOW = new Date('2026-12-09T01:00:00Z');

function susp(over: Partial<SuspensionDTO> = {}): SuspensionDTO {
  return {
    row: 6, name: 'Sam Example', playerNumber: '7', role: 'Player', team: 'Rockets', division: 'Senior',
    charge: 'Offensive language', weeks: 2, hearingDate: '2026-12-01', backdatedTo: null, caseId: 'TC-020',
    calc: { state: 'in_progress', start: '2026-12-01', lastDay: '2026-12-14', returnDate: '2026-12-15', served: 1, remaining: 1, backdateCredit: null, label: 'In progress' },
    ...over,
  };
}
const SAM = susp();
const JO = susp({
  row: 7, name: 'Jo Blank', team: 'Comets', weeks: null, caseId: '',
  calc: { state: 'incomplete', start: null, lastDay: null, returnDate: null, served: 0, remaining: 0, backdateCredit: null, label: 'Incomplete' },
});
const OLD = susp({
  row: 9, name: 'Olly Pastday', team: 'Meteors', weeks: 13, hearingDate: '2026-04-01', caseId: 'TC-010',
  calc: { state: 'served', start: '2026-04-01', lastDay: '2026-06-30', returnDate: '2026-07-01', served: 13, remaining: 0, backdateCredit: null, label: 'Served' },
});

function pen(over: Partial<PenaltyDTO>): PenaltyDTO {
  return {
    kind: 'suspension', name: '', team: '', division: 'Senior', charge: '', from: null, until: null,
    status: '', needsDetails: false, caseId: '', row: null, ...over,
  };
}
const PENALTIES: PenaltyDTO[] = [
  pen({ name: 'Jo Blank', team: 'Comets', charge: 'Offensive language', status: 'Details incomplete', needsDetails: true, row: 7 }),
  pen({ kind: 'bond', name: 'Bo Bondless', team: 'Falcons', from: '2026-11-01', status: 'Bond, end date missing', needsDetails: true, caseId: 'TC-040' }),
  pen({ kind: 'venue_ban', name: 'Vic Venue', team: 'Owls', charge: 'Fighting', from: '2026-12-09', until: '2026-12-09', status: 'Interim: until the hearing', caseId: 'TC-043' }),
  pen({ name: 'Sam Example', team: 'Rockets', charge: 'Offensive language', from: '2026-12-01', until: '2026-12-14', status: 'In progress', caseId: 'TC-020', row: 6 }),
  pen({ kind: 'bond', name: 'Pat Bonded', team: 'Hawks', from: '2026-10-01', until: '2027-06-30', status: 'Bond until 30 Jun 2027', caseId: 'TC-041' }),
  pen({ name: 'Olly Pastday', team: 'Meteors', charge: 'Offensive language', from: '2026-04-01', until: '2026-06-30', status: 'Served', caseId: 'TC-010', row: 9 }),
  pen({ kind: 'life_ban', name: 'Lee Lifer', team: 'Sharks', from: '2025-03-01', status: 'Life ban', caseId: 'TC-042' }),
];
const PAST: PastCaseDTO[] = [
  { caseId: 'TC-051', name: 'Rory Openly', teamDivision: 'Comets · U16 Boys', status: 'Notice Issued', outcome: '', hearingDate: null, received: '2026-12-02' },
  { caseId: 'TC-052', name: 'Quinn Other', teamDivision: 'Hawks · Senior', status: 'Complete', outcome: 'Good Behaviour Bond', hearingDate: '2026-10-01', received: '2026-09-20' },
  { caseId: 'TC-050', name: 'Quinn Pastly', teamDivision: 'Rockets · Senior', status: 'Complete', outcome: 'Suspension', hearingDate: '2026-08-05', received: '2026-08-01' },
];
const LISTS = { status: [], outcome: [], role: ['Player', 'Coach'], division: ['Senior', 'U16 Boys'], charge: ['Offensive language', 'Threatening'] };
const CASES = [{
  caseId: 'TC-031', name: 'Robin Linked', role: 'Coach', team: 'Hawks', section: 'U16 Boys', charge: 'Threatening',
  hearingDate: '2026-12-03', maxPenalty: { weeks: 12, life: false },
}];
const data = (freeSlots = 10): PenaltiesDTO => ({
  penalties: PENALTIES, suspensions: [SAM, JO, OLD], freeSlots, lists: LISTS, cases: CASES, pastCases: PAST,
});

function load(freeSlots = 10, extra: (action: string) => unknown = () => undefined) {
  callMock.mockImplementation(async (action: string) => {
    if (action === 'penalties') return data(freeSlots);
    return extra(action);
  });
}

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const setDates = (from: string, to: string) => {
  fireEvent.input(input('Active from'), { target: { value: from } });
  fireEvent.input(input('Active to'), { target: { value: to } });
};

describe('Penalties', () => {
  beforeEach(() => {
    cleanup(); callMock.mockReset(); vi.unstubAllGlobals();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    window.location.hash = '';
  });
  afterEach(() => { vi.useRealTimers(); });

  it('shows only penalties active today by default', async () => {
    load();
    render(<Penalties />);
    await screen.findByText('Sam Example');
    expect(input('Active from').value).toBe('2026-12-09');
    expect(input('Active to').value).toBe('2026-12-09');
    expect(screen.queryByText('Olly Pastday')).toBeNull();
    expect(screen.getByText('Pat Bonded')).toBeTruthy();
    expect(screen.getByText('Lee Lifer')).toBeTruthy();
    expect(screen.getByText('Vic Venue')).toBeTruthy();
  });

  it('brings back a past penalty when the dates cover it, and Today resets both dates', async () => {
    load();
    render(<Penalties />);
    await screen.findByText('Sam Example');
    setDates('2026-05-01', '2026-05-01');
    expect(screen.getByText('Olly Pastday')).toBeTruthy();
    expect(screen.queryByText('Sam Example')).toBeNull();
    expect(screen.queryByText('Vic Venue')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(input('Active from').value).toBe('2026-12-09');
    expect(input('Active to').value).toBe('2026-12-09');
    expect(screen.queryByText('Olly Pastday')).toBeNull();
    expect(screen.getByText('Sam Example')).toBeTruthy();
  });

  it('a backwards range still finds it', async () => {
    load();
    render(<Penalties />);
    await screen.findByText('Sam Example');
    setDates('2026-06-30', '2026-04-01');
    expect(screen.getByText('Olly Pastday')).toBeTruthy();
  });

  it('always lists Needs details first, whatever the dates', async () => {
    load();
    render(<Penalties />);
    await screen.findByText('Sam Example');
    setDates('2020-01-01', '2020-01-31');
    const group = screen.getByRole('region', { name: 'Needs details' });
    expect(within(group).getByText('Jo Blank')).toBeTruthy();
    expect(within(group).getByText('Bo Bondless')).toBeTruthy();
    expect(screen.queryByText('Sam Example')).toBeNull();
    const names = [...document.querySelectorAll('tbody tr.click td:first-child')].map((td) => td.textContent);
    expect(names.slice(0, 2)).toEqual(['Jo Blank', 'Bo Bondless']);
  });

  it('flags needs-details rows and shows each active period', async () => {
    load();
    render(<Penalties />);
    await screen.findByText('Sam Example');
    expect(screen.getByText('Details incomplete').className).toContain('amber');
    expect(screen.getByText('Bond, end date missing').className).toContain('amber');
    const active = (name: string) => screen.getByText(name).closest('tr')!.querySelector('td.active')!.textContent;
    expect(active('Sam Example')).toBe('1 Dec 2026 – 14 Dec 2026');
    expect(active('Lee Lifer')).toBe('From 1 Mar 2025');
    expect(active('Vic Venue')).toBe('Today');
    expect(active('Jo Blank')).toBe('—');
    expect(active('Bo Bondless')).toBe('From 1 Nov 2026');
  });

  it('filters by kind', async () => {
    load();
    render(<Penalties />);
    await screen.findByText('Sam Example');
    const kinds = screen.getByRole('group', { name: 'Kind' });
    const chip = (name: string) => within(kinds).getByRole('button', { name });
    expect(chip('All').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(chip('Bonds'));
    expect(chip('Bonds').getAttribute('aria-pressed')).toBe('true');
    expect(chip('All').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Pat Bonded')).toBeTruthy();
    expect(screen.getByText('Bo Bondless')).toBeTruthy();
    expect(screen.queryByText('Sam Example')).toBeNull();
    expect(screen.queryByText('Jo Blank')).toBeNull();
    fireEvent.click(chip('Suspensions'));
    expect(screen.getByText('Sam Example')).toBeTruthy();
    expect(screen.getByText('Jo Blank')).toBeTruthy();
    expect(screen.queryByText('Pat Bonded')).toBeNull();
    fireEvent.click(chip('Life bans'));
    expect(screen.getByText('Lee Lifer')).toBeTruthy();
    expect(screen.queryByText('Sam Example')).toBeNull();
    fireEvent.click(chip('Venue bans'));
    expect(screen.getByText('Vic Venue')).toBeTruthy();
    expect(screen.queryByText('Lee Lifer')).toBeNull();
    fireEvent.click(chip('All'));
    expect(screen.getByText('Lee Lifer')).toBeTruthy();
    expect(screen.getByText('Sam Example')).toBeTruthy();
  });

  it('says nothing matches when a kind or search leaves no rows', async () => {
    load();
    render(<Penalties />);
    await screen.findByText('Sam Example');
    fireEvent.input(screen.getByLabelText('Search penalties'), { target: { value: 'zzzz nobody' } });
    expect(screen.getByText('No penalties match.')).toBeTruthy();
    expect(screen.queryByText('No penalties active on these dates.')).toBeNull();
  });

  it('search filters by name, team or case ID', async () => {
    load();
    render(<Penalties />);
    await screen.findByText('Sam Example');
    const search = input('Search penalties');
    fireEvent.input(search, { target: { value: 'sam ex' } });
    expect(screen.getByText('Sam Example')).toBeTruthy();
    expect(screen.queryByText('Pat Bonded')).toBeNull();
    expect(screen.queryByText('Jo Blank')).toBeNull();
    fireEvent.input(search, { target: { value: 'hawks' } });
    expect(screen.getByText('Pat Bonded')).toBeTruthy();
    expect(screen.queryByText('Sam Example')).toBeNull();
    fireEvent.input(search, { target: { value: 'tc-042' } });
    expect(screen.getByText('Lee Lifer')).toBeTruthy();
    expect(screen.queryByText('Pat Bonded')).toBeNull();
    fireEvent.input(search, { target: { value: 'comets' } });
    expect(screen.getByText('Jo Blank')).toBeTruthy();
  });

  it('clicking a bond or life ban opens its case', async () => {
    load();
    render(<Penalties />);
    fireEvent.click(await screen.findByText('Pat Bonded'));
    expect(window.location.hash).toBe('#/case/TC-041');
    fireEvent.click(screen.getByText('Lee Lifer'));
    expect(window.location.hash).toBe('#/case/TC-042');
    fireEvent.click(screen.getByText('Bo Bondless'));
    expect(window.location.hash).toBe('#/case/TC-040');
    fireEvent.click(screen.getByText('Vic Venue'));
    expect(window.location.hash).toBe('#/case/TC-043');
    expect(document.querySelector('form')).toBeNull();
  });

  it('past case search is empty until you type, then lists matching cases of any status with links', async () => {
    load();
    render(<Penalties />);
    await screen.findByText('Sam Example');
    expect(screen.getByRole('heading', { name: 'Search all past cases' })).toBeTruthy();
    expect(screen.queryByText('Quinn Pastly')).toBeNull();
    expect(screen.queryByText('Rory Openly')).toBeNull();
    const search = input('Search all past cases');
    fireEvent.input(search, { target: { value: 'quinn' } });
    expect(screen.getByText('Quinn Pastly')).toBeTruthy();
    expect(screen.getByText('Quinn Other')).toBeTruthy();
    expect(screen.queryByText('Rory Openly')).toBeNull();
    fireEvent.input(search, { target: { value: 'comets' } });
    expect(screen.getByText('Rory Openly')).toBeTruthy();
    expect(screen.getByText('Notice Issued')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'TC-051' }).getAttribute('href')).toBe('#/case/TC-051');
    fireEvent.click(screen.getByText('Rory Openly'));
    expect(window.location.hash).toBe('#/case/TC-051');
    fireEvent.input(search, { target: { value: '' } });
    expect(screen.queryByText('Rory Openly')).toBeNull();
    const outcome = screen.getByLabelText('Outcome') as HTMLSelectElement;
    expect([...outcome.options].map((o) => o.text)).toEqual(['All outcomes', 'Good Behaviour Bond', 'Suspension']);
    fireEvent.change(outcome, { target: { value: 'Good Behaviour Bond' } });
    expect(screen.getByText('Quinn Other')).toBeTruthy();
    expect(screen.queryByText('Quinn Pastly')).toBeNull();
    fireEvent.input(search, { target: { value: 'nobody' } });
    expect(screen.getByText('No matching cases.')).toBeTruthy();
  });

  // Ported from the Suspensions screen.

  it('shows the slot banner when fewer than 5 slots remain', async () => {
    load(3);
    render(<Penalties />);
    expect(await screen.findByText('Only 3 suspension slots left in the sheet. Ask the sheet owner to add more (see SETUP.md).')).toBeTruthy();
  });

  it('shows a short suspension status and links to the case', async () => {
    load();
    render(<Penalties />);
    await screen.findByText('Sam Example');
    expect(screen.getByText('Serving week 2 of 2')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'TC-020' }).getAttribute('href')).toBe('#/case/TC-020');
  });

  it('shows the server validation message inline when weeks is blank', async () => {
    load(10, (action) => { if (action === 'saveSuspension') throw new ApiError('validation', 'Weeks must be a whole number.'); });
    render(<Penalties />);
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
    render(<Penalties />);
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
    render(<Penalties />);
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
    load(10, (action) => { if (action === 'saveSuspension') throw new ApiError('conflict', 'Someone else changed this row.'); });
    render(<Penalties />);
    fireEvent.click(await screen.findByText('Sam Example'));
    fireEvent.click(screen.getByText('Save'));
    expect((await screen.findByRole('alert')).textContent).toContain('Someone else changed this row.');
    fireEvent.click(screen.getByText('Reload'));
    await waitFor(() => expect(callMock.mock.calls.filter((c) => c[0] === 'penalties').length).toBe(2));
  });

  it('fills in the details from a linked case and previews the return date', async () => {
    load();
    render(<Penalties />);
    await screen.findByText('Sam Example');
    fireEvent.click(screen.getByText('Add suspension'));
    fireEvent.change(screen.getByLabelText('Linked case'), { target: { value: 'TC-031' } });
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Robin Linked');
    expect((screen.getByLabelText('Team') as HTMLInputElement).value).toBe('Hawks');
    expect((screen.getByLabelText('Role') as HTMLSelectElement).value).toBe('Coach');
    expect((screen.getByLabelText('Division') as HTMLSelectElement).value).toBe('U16 Boys');
    expect((screen.getByLabelText('Charge') as HTMLSelectElement).value).toBe('Threatening');
    expect((screen.getByLabelText('Hearing date') as HTMLInputElement).value).toBe('2026-12-03');
    expect(screen.getByText('Max for this case: 12 weeks')).toBeTruthy();
    fireEvent.input(screen.getByLabelText('Weeks'), { target: { value: '2' } });
    expect(screen.getByText('Back 17 Dec 2026')).toBeTruthy();
    fireEvent.input(screen.getByLabelText('Weeks'), { target: { value: '14' } });
    expect(screen.getByText('More than the 12-week maximum for this case')).toBeTruthy();
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(callMock.mock.calls.some((c) => c[0] === 'saveSuspension')).toBe(true));
    expect(callMock.mock.calls.find((c) => c[0] === 'saveSuspension')![1].values).toMatchObject({ caseId: 'TC-031', name: 'Robin Linked', weeks: 14 });
  });

  it('opens the editor right under the clicked row', async () => {
    load();
    render(<Penalties />);
    fireEvent.click(await screen.findByText('Sam Example'));
    const rowEl = screen.getByText('Sam Example').closest('tr')!;
    expect(rowEl.nextElementSibling!.querySelector('form')).toBeTruthy();
    expect((screen.getByLabelText('Weeks') as HTMLInputElement).value).toBe('2');
  });

  it('opens the editor for a needs-details suspension', async () => {
    load();
    render(<Penalties />);
    fireEvent.click(await screen.findByText('Jo Blank'));
    const rowEl = screen.getByText('Jo Blank').closest('tr')!;
    expect(rowEl.nextElementSibling!.querySelector('form')).toBeTruthy();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Jo Blank');
    expect(window.location.hash).toBe('');
  });

  it('keeps the row being edited listed when the filters change', async () => {
    load();
    render(<Penalties />);
    fireEvent.click(await screen.findByText('Sam Example'));
    fireEvent.input(screen.getByLabelText('Weeks'), { target: { value: '5' } });
    fireEvent.click(within(screen.getByRole('group', { name: 'Kind' })).getByRole('button', { name: 'Bonds' }));
    setDates('2020-01-01', '2020-01-01');
    expect(screen.getByText('Sam Example')).toBeTruthy();
    expect((screen.getByLabelText('Weeks') as HTMLInputElement).value).toBe('5');
    expect(screen.queryByText('Lee Lifer')).toBeNull();
  });

  it('asks before dropping unsaved edits when another row is opened', async () => {
    load();
    const ask = vi.fn(() => false);
    vi.stubGlobal('confirm', ask);
    render(<Penalties />);
    fireEvent.click(await screen.findByText('Sam Example'));
    fireEvent.input(screen.getByLabelText('Weeks'), { target: { value: '9' } });
    fireEvent.click(screen.getByText('Jo Blank'));
    expect(ask).toHaveBeenCalledWith('You have changes that are not saved. Discard them?');
    expect((screen.getByLabelText('Weeks') as HTMLInputElement).value).toBe('9');
    ask.mockReturnValue(true);
    fireEvent.click(screen.getByText('Jo Blank'));
    expect((screen.getByLabelText('Weeks') as HTMLInputElement).value).toBe('');
  });
});
