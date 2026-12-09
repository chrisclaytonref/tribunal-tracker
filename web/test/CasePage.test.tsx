import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/preact';
import type { CaseDetailDTO, CaseEditable } from '../../shared/types';

const callMock = vi.fn();
vi.mock('../src/api', () => {
  class ApiError extends Error {
    code: string;
    constructor(code: string, message: string) { super(message); this.code = code; }
  }
  return { call: (...a: unknown[]) => callMock(...a), ApiError };
});

import { ApiError } from '../src/api';
import { CasePage } from '../src/screens/CasePage';

function detail(over: Partial<CaseDetailDTO['record']> = {}, extra: Partial<CaseDetailDTO> = {}): CaseDetailDTO {
  return {
    record: {
      row: 5, caseId: 'TC-026', submissionId: 'SUB-26', received: '2026-11-24',
      name: 'Alex Example', role: 'Player', under18: false, team: 'Rockets', section: 'Senior', venue: 'Test Stadium, Ct 3',
      reportedBy: 'R. Referee (Referee)', witnesses: ['T. Witness (Referee)'],
      charges: [
        { name: 'Threatening', againstOfficial: true, max: '104' },
        { name: 'Life offence', againstOfficial: true, max: 'LIFE' },
        { name: 'Minor thing', againstOfficial: false, max: 'n/a' },
      ],
      account: 'Line one of the account.', ban: true, status: 'Hearing Date Set', hearingDate: '2026-12-14',
      outcome: '', notes: 'Notice emailed.', penaltyEnds: null, ...over,
    },
    maxPenalty: { weeks: 104, life: false },
    suggestedCharge: 'Threatening',
    suspension: null,
    history: [
      { timestamp: '2026-11-26T09:00:00.000Z', email: 'a@x.test', tab: 'Tribunal Cases', field: 'status', oldValue: 'New', newValue: 'Notice Issued' },
      { timestamp: '2026-12-01T09:00:00.000Z', email: 'b@x.test', tab: 'Tribunal Cases', field: 'hearingDate', oldValue: '', newValue: '2026-12-14' },
    ],
    lists: {
      status: ['New', 'Notice Issued', 'Hearing Date Set', 'Complete'],
      outcome: ['', 'Suspension', 'Good Behaviour Bond', 'Warning', 'Charges Dismissed'],
      role: ['Player'], division: ['', 'Div 1', 'Div 2'], charge: ['Threatening', 'Offensive language'],
    },
    ...extra,
  };
}

const LOADED_BASE: CaseEditable = {
  ban: true, status: 'Hearing Date Set', hearingDate: '2026-12-14', outcome: '', notes: 'Notice emailed.',
  weeks: null, backdatedTo: null, charge: '', playerNumber: '', division: '', penaltyEnds: null,
};

async function open(d = detail()) {
  callMock.mockResolvedValueOnce(d);
  render(<CasePage caseId="TC-026" />);
  await screen.findByText('Alex Example', { exact: false });
}
const saveBtn = () => screen.getByRole('button', { name: 'Save changes' });

describe('CasePage', () => {
  beforeEach(() => { cleanup(); callMock.mockReset(); });

  it('loads the case by id and shows report, charges, steps and history', async () => {
    await open();
    expect(callMock).toHaveBeenCalledWith('case', { caseId: 'TC-026' });
    expect(screen.getByText('Venue ban in force')).toBeTruthy();
    expect(screen.getByText('Threatening — max 104 wks')).toBeTruthy();
    expect(screen.getByText('Life offence — LIFE')).toBeTruthy();
    expect(screen.getByText('Minor thing — n/a')).toBeTruthy();
    expect(Array.from(document.querySelectorAll('.steps div')).map((d) => d.textContent))
      .toEqual(['Report received', 'Notice issued', 'Hearing set', 'Outcome']);
    const hist = Array.from(document.querySelectorAll('.history div')).map((d) => d.textContent);
    expect(hist).toEqual([
      '1 Dec 2026 · b@x.test · Hearing date:  → 2026-12-14',
      '26 Nov 2026 · a@x.test · Status: New → Notice Issued',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Show full' }));
    expect(screen.getByRole('button', { name: 'Show less' })).toBeTruthy();
  });

  it('shows the error message and a Back to board link when the case is not found', async () => {
    callMock.mockRejectedValueOnce(new ApiError('not_found', 'Case not found.'));
    render(<CasePage caseId="TC-999" />);
    await screen.findByText('Case not found.');
    expect((screen.getByRole('link', { name: 'Back to board' }) as HTMLAnchorElement).getAttribute('href')).toBe('#/');
  });

  it('sends base equal to the loaded values even after the fields are edited', async () => {
    await open();
    callMock.mockResolvedValueOnce(detail({ notes: 'Changed', status: 'Notice Issued' }));
    fireEvent.input(screen.getByLabelText('Notes'), { target: { value: 'Changed' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Notice Issued' } });
    fireEvent.click(saveBtn());
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(2));
    const [action, req] = callMock.mock.calls[1];
    expect(action).toBe('saveCase');
    expect(req.caseId).toBe('TC-026');
    expect(req.submissionId).toBe('SUB-26');
    expect(typeof req.submissionId).toBe('string');
    expect(req.base).toEqual(LOADED_BASE);
    expect(req.changes).toMatchObject({ notes: 'Changed', status: 'Notice Issued', division: '' });
  });

  it('shows a Bond ends date for a bond outcome and sends it (the Bond step appears once the bond is saved)', async () => {
    await open();
    expect(screen.queryByLabelText('Bond ends')).toBeNull();
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'Good Behaviour Bond' } });
    const input = screen.getByLabelText('Bond ends') as HTMLInputElement;
    expect(input.type).toBe('date');
    expect(screen.getByText('The bond is active from the hearing date until this date.')).toBeTruthy();
    expect(screen.getByText('Next: set when the bond ends')).toBeTruthy();
    expect(Array.from(document.querySelectorAll('.steps div')).map((d) => d.textContent).pop()).toBe('Outcome');
    callMock.mockResolvedValueOnce(detail({ outcome: 'Good Behaviour Bond', penaltyEnds: '2027-06-30' }));
    fireEvent.input(input, { target: { value: '2027-06-30' } });
    fireEvent.click(saveBtn());
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(2));
    const req = callMock.mock.calls[1][1];
    expect(req.changes.penaltyEnds).toBe('2027-06-30');
    expect(req.base.penaltyEnds).toBeNull();
  });

  it('treats a sheet outcome of " good behaviour bond" as a bond', async () => {
    await open(detail({ outcome: ' good behaviour bond', penaltyEnds: '2027-06-30' }));
    const input = screen.getByLabelText('Bond ends') as HTMLInputElement;
    expect(input.value).toBe('2027-06-30');
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    expect(Array.from(document.querySelectorAll('.steps div')).pop()?.textContent).toBe('Bond');
    callMock.mockResolvedValueOnce(detail({ outcome: ' good behaviour bond', penaltyEnds: '2027-07-31' }));
    fireEvent.input(input, { target: { value: '2027-07-31' } });
    fireEvent.click(saveBtn());
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(2));
    expect(callMock.mock.calls[1][1].changes.penaltyEnds).toBe('2027-07-31');
  });

  it('keeps the entered bond date when switching away and back', async () => {
    await open();
    const outcome = screen.getByLabelText('Outcome');
    fireEvent.change(outcome, { target: { value: 'Good Behaviour Bond' } });
    fireEvent.input(screen.getByLabelText('Bond ends'), { target: { value: '2027-06-30' } });
    fireEvent.change(outcome, { target: { value: 'Warning' } });
    expect(screen.queryByLabelText('Bond ends')).toBeNull();
    fireEvent.change(outcome, { target: { value: 'Good Behaviour Bond' } });
    expect((screen.getByLabelText('Bond ends') as HTMLInputElement).value).toBe('2027-06-30');
    callMock.mockResolvedValueOnce(detail({ outcome: 'Good Behaviour Bond', penaltyEnds: '2027-06-30' }));
    fireEvent.click(saveBtn());
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(2));
    expect(callMock.mock.calls[1][1].changes.penaltyEnds).toBe('2027-06-30');
  });

  it('ends the progress steps with Bond for a bond case', async () => {
    await open(detail({ outcome: 'Good Behaviour Bond', penaltyEnds: '2027-06-30' }));
    expect(Array.from(document.querySelectorAll('.steps div')).map((d) => d.textContent))
      .toEqual(['Report received', 'Notice issued', 'Hearing set', 'Outcome', 'Bond']);
    expect((screen.getByLabelText('Bond ends') as HTMLInputElement).value).toBe('2027-06-30');
    expect(screen.queryByText('Unsaved changes')).toBeNull();
  });

  it('sends penaltyEnds null when the outcome is switched away from a bond', async () => {
    await open(detail({ outcome: 'Good Behaviour Bond', penaltyEnds: '2027-06-30' }));
    callMock.mockResolvedValueOnce(detail({ outcome: 'Warning' }));
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'Warning' } });
    fireEvent.click(saveBtn());
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(2));
    const req = callMock.mock.calls[1][1];
    expect(req.changes.penaltyEnds).toBeNull();
    expect(req.base.penaltyEnds).toBe('2027-06-30');
  });

  it('builds base from the linked suspension when there is one', async () => {
    const d = detail({ outcome: 'Suspension' }, {
      suspension: {
        row: 6, name: 'Alex Example', playerNumber: '7', role: 'Player', team: 'Rockets', division: 'Div 1',
        charge: 'Threatening', weeks: 8, hearingDate: '2026-12-14', backdatedTo: '2026-11-26', caseId: 'TC-026',
        calc: { state: 'in_progress', start: null, lastDay: null, returnDate: null, served: 0, remaining: 8, backdateCredit: null, label: '' },
      },
    });
    await open(d);
    callMock.mockResolvedValueOnce(d);
    fireEvent.input(screen.getByLabelText('Notes'), { target: { value: 'x' } });
    fireEvent.click(saveBtn());
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(2));
    expect(callMock.mock.calls[1][1].base).toEqual({
      ...LOADED_BASE, outcome: 'Suspension', weeks: 8, backdatedTo: '2026-11-26', charge: 'Threatening', playerNumber: '7', division: 'Div 1',
    });
  });

  it('shows a dialog on confirm_needed and confirming resends with confirmOverMax', async () => {
    await open();
    callMock.mockRejectedValueOnce(new ApiError('confirm_needed', 'That is over the maximum of 104 weeks. Continue?'));
    fireEvent.click(saveBtn());
    const dlg = await screen.findByRole('dialog');
    expect(within(dlg).getByText('That is over the maximum of 104 weeks. Continue?')).toBeTruthy();
    callMock.mockResolvedValueOnce(detail());
    fireEvent.click(within(dlg).getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(3));
    expect(callMock.mock.calls[2][1].confirmOverMax).toBe(true);
    expect(callMock.mock.calls[2][1].confirmRemoveSuspension).toBeUndefined();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Cancel closes the dialog without resending', async () => {
    await open();
    callMock.mockRejectedValueOnce(new ApiError('confirm_needed', 'Over max. Continue?'));
    fireEvent.click(saveBtn());
    const dlg = await screen.findByRole('dialog');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(callMock).toHaveBeenCalledTimes(2);
  });

  it('a second dialog keeps the first flag set', async () => {
    await open();
    callMock.mockRejectedValueOnce(new ApiError('confirm_needed', 'Over the maximum. Continue?'));
    fireEvent.click(saveBtn());
    const first = await screen.findByRole('dialog');
    callMock.mockRejectedValueOnce(new ApiError('confirm_needed', "This will remove Alex Example's suspension. Continue?"));
    fireEvent.click(within(first).getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(3));
    const dlg2 = await screen.findByText("This will remove Alex Example's suspension. Continue?");
    expect(dlg2).toBeTruthy();
    callMock.mockResolvedValueOnce(detail());
    fireEvent.click(screen.getByRole('button', { name: 'Save anyway' }));
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(4));
    expect(callMock.mock.calls[3][1]).toMatchObject({ confirmOverMax: true, confirmRemoveSuspension: true });
  });

  it('shows the conflict message and a Reload button that refetches the case', async () => {
    await open();
    callMock.mockRejectedValueOnce(new ApiError('conflict', 'Someone else updated this case. Reload to see their changes.'));
    fireEvent.click(saveBtn());
    await screen.findByText('Someone else updated this case. Reload to see their changes.');
    callMock.mockResolvedValueOnce(detail({ notes: 'Theirs' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('Theirs'));
    expect(callMock.mock.calls[2]).toEqual(['case', { caseId: 'TC-026' }]);
  });

  it('shows validation errors inline', async () => {
    await open();
    callMock.mockRejectedValueOnce(new ApiError('validation', 'Choose a division for the suspension.'));
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'Suspension' } });
    fireEvent.click(saveBtn());
    await screen.findByText('Choose a division for the suspension.');
    expect(screen.getByRole('alert').textContent).toContain('Choose a division');
  });

  it('shows Penalty and the suspension fields only when the outcome is Suspension', async () => {
    await open();
    expect(screen.queryByLabelText('Penalty (weeks)')).toBeNull();
    expect(screen.queryByLabelText('Division')).toBeNull();
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'Suspension' } });
    expect(screen.getByLabelText('Penalty (weeks)')).toBeTruthy();
    expect(screen.getByText('Max for these charges: 104 weeks')).toBeTruthy();
    expect((screen.getByLabelText('Charge') as HTMLSelectElement).value).toBe('Threatening');
    expect(screen.getByLabelText('Backdated to')).toBeTruthy();
    expect(screen.getByLabelText('Player number')).toBeTruthy();
    expect(screen.getByLabelText('Division')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'Charges Dismissed' } });
    expect(screen.queryByLabelText('Penalty (weeks)')).toBeNull();
  });

  it('sends suspension fields (weeks as a number) when the outcome is Suspension', async () => {
    await open();
    callMock.mockResolvedValueOnce(detail({ outcome: 'Suspension', status: 'Complete' }));
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'Suspension' } });
    fireEvent.input(screen.getByLabelText('Penalty (weeks)'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Division'), { target: { value: 'Div 2' } });
    fireEvent.click(saveBtn());
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(2));
    expect(callMock.mock.calls[1][1].changes).toMatchObject({ outcome: 'Suspension', weeks: 8, charge: 'Threatening', division: 'Div 2' });
  });

  it('with no linked suspension the server message about division is shown inline', async () => {
    await open();
    callMock.mockRejectedValueOnce(new ApiError('validation', 'Choose a division for the suspension.'));
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'Suspension' } });
    fireEvent.input(screen.getByLabelText('Penalty (weeks)'), { target: { value: '4' } });
    fireEvent.click(saveBtn());
    await screen.findByText('Choose a division for the suspension.');
    expect(callMock.mock.calls[1][1].changes.division).toBe('');
  });

  it('offers to mark Complete after an outcome is newly set, and Yes sends status Complete', async () => {
    await open();
    const fresh = detail({ outcome: 'Charges Dismissed' });
    callMock.mockResolvedValueOnce(fresh);
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'Charges Dismissed' } });
    fireEvent.click(saveBtn());
    await screen.findByText('Mark this case Complete too?');
    callMock.mockResolvedValueOnce(detail({ outcome: 'Charges Dismissed', status: 'Complete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(3));
    const req = callMock.mock.calls[2][1];
    expect(req.changes.status).toBe('Complete');
    expect(req.base).toMatchObject({ outcome: 'Charges Dismissed', status: 'Hearing Date Set' });
    await waitFor(() => expect(screen.queryByText('Mark this case Complete too?')).toBeNull());
  });

  it('No dismisses the Complete prompt without another save', async () => {
    await open();
    callMock.mockResolvedValueOnce(detail({ outcome: 'Charges Dismissed' }));
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'Charges Dismissed' } });
    fireEvent.click(saveBtn());
    await screen.findByText('Mark this case Complete too?');
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    expect(screen.queryByText('Mark this case Complete too?')).toBeNull();
    expect(callMock).toHaveBeenCalledTimes(2);
  });

  it('does not offer Complete when the status is already Complete or no outcome was newly set', async () => {
    await open();
    callMock.mockResolvedValueOnce(detail({ notes: 'z' }));
    fireEvent.input(screen.getByLabelText('Notes'), { target: { value: 'z' } });
    fireEvent.click(saveBtn());
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Mark this case Complete too?')).toBeNull();
  });

  it('History shows the Melbourne date, not the UTC one, with readable field labels', async () => {
    await open(detail({}, {
      history: [{ timestamp: '2026-11-30T22:30:00.000Z', email: 'c@x.test', tab: 'All Suspensions', field: 'backdatedTo', oldValue: '', newValue: '2026-11-20' }],
    }));
    const hist = Array.from(document.querySelectorAll('.history div')).map((d) => d.textContent);
    expect(hist).toEqual(['1 Dec 2026 · c@x.test · Backdated to:  → 2026-11-20']);
  });

  it('Status and Outcome have a blank option so a mistaken outcome can be cleared', async () => {
    await open(detail({ outcome: 'Charges Dismissed' }, { lists: { ...detail().lists, outcome: ['Suspension', 'Charges Dismissed'] } }));
    const outcomeOpts = Array.from((screen.getByLabelText('Outcome') as HTMLSelectElement).options).map((o) => o.value);
    const statusOpts = Array.from((screen.getByLabelText('Status') as HTMLSelectElement).options).map((o) => o.value);
    expect(outcomeOpts[0]).toBe('');
    expect(statusOpts[0]).toBe('');
    callMock.mockResolvedValueOnce(detail());
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: '' } });
    fireEvent.click(saveBtn());
    await waitFor(() => expect(callMock).toHaveBeenCalledTimes(2));
    expect(callMock.mock.calls[1][1].changes.outcome).toBe('');
  });

  it('the Charge select shows a blank choice when there is no suggested charge, and sends what it shows', async () => {
    await open(detail({}, { suggestedCharge: '' }));
    fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'Suspension' } });
    const sel = screen.getByLabelText('Charge') as HTMLSelectElement;
    expect(sel.options[0].value).toBe('');
    expect(sel.value).toBe('');
    callMock.mockRejectedValueOnce(new ApiError('validation', 'Choose a charge from the list.'));
    fireEvent.click(saveBtn());
    await screen.findByText('Choose a charge from the list.');
    expect(callMock.mock.calls[1][1].changes.charge).toBe('');
  });

  it('shows the linked suspension status, return date and backdate credit under the suspension fields', async () => {
    const susp = (calc: Partial<CaseDetailDTO['suspension'] & object>['calc'], backdatedTo: string | null) => ({
      row: 6, name: 'Alex Example', playerNumber: '7', role: 'Player', team: 'Rockets', division: 'Div 1',
      charge: 'Threatening', weeks: 8, hearingDate: '2026-12-14', backdatedTo, caseId: 'TC-026', calc: calc!,
    });
    await open(detail({ outcome: 'Suspension' }, {
      suspension: susp({ state: 'in_progress', start: '2026-11-26', lastDay: '2027-01-20', returnDate: '2027-01-21', served: 2, remaining: 6, backdateCredit: 2, label: '' }, '2026-11-26'),
    }));
    const box = document.querySelector('.susp-status')!;
    expect(box.textContent).toContain('Serving week 3 of 8');
    expect(box.textContent).toContain('Back 21 Jan 2027');
    expect(box.textContent).toContain('Backdate credit: 2 weeks');
    cleanup();
    await open(detail({ outcome: 'Suspension' }, {
      suspension: susp({ state: 'not_yet', start: '2026-12-14', lastDay: '2027-02-07', returnDate: '2027-02-08', served: 0, remaining: 8, backdateCredit: null, label: '' }, null),
    }));
    const box2 = document.querySelector('.susp-status')!;
    expect(box2.textContent).toContain('Starts 14 Dec 2026');
    expect(box2.textContent).toContain('Back 8 Feb 2027');
    expect(box2.textContent).not.toContain('Backdate credit');
  });

  it('says what to do next', async () => {
    await open(detail({ hearingDate: null, status: 'Notice Issued' }));
    expect(screen.getByText('Next: set a hearing date')).toBeTruthy();
    cleanup();
    await open(detail());
    expect(screen.getByText('Next: record the outcome after the hearing')).toBeTruthy();
    cleanup();
    await open(detail({ outcome: 'Charges Dismissed' }));
    expect(screen.getByText('Next: mark the case Complete')).toBeTruthy();
    cleanup();
    await open(detail({ outcome: 'Charges Dismissed', status: 'Complete' }));
    expect(screen.queryByText(/^Next:/)).toBeNull();
  });

  it('offers to set the status to Hearing Date Set when a hearing date is entered', async () => {
    await open(detail({ hearingDate: null, status: 'Notice Issued' }));
    expect(screen.queryByRole('button', { name: 'Set status to Hearing Date Set' })).toBeNull();
    fireEvent.input(screen.getByLabelText('Hearing date'), { target: { value: '2026-12-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set status to Hearing Date Set' }));
    expect((screen.getByLabelText('Status') as HTMLSelectElement).value).toBe('Hearing Date Set');
    expect(screen.queryByRole('button', { name: 'Set status to Hearing Date Set' })).toBeNull();
  });

  it('marks the page as having unsaved changes while a field is edited', async () => {
    const { hasUnsaved } = await import('../src/unsaved');
    await open();
    expect(hasUnsaved()).toBe(false);
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    fireEvent.input(screen.getByLabelText('Notes'), { target: { value: 'Something new' } });
    expect(hasUnsaved()).toBe(true);
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
    fireEvent.input(screen.getByLabelText('Notes'), { target: { value: 'Notice emailed.' } });
    expect(hasUnsaved()).toBe(false);
  });
});
