import { useState } from 'preact/hooks';
import type { SaveSuspensionRequest, SuspensionDTO, SuspensionInputDTO } from '../../../shared/types';
import { ApiError, call } from '../api';

interface Props {
  existing: SuspensionDTO | null;
  options: { roles: string[]; divisions: string[]; charges: string[] };
  onClose: () => void;
  onSaved: () => void;
  onReload: () => void;
}

const BLANK: SuspensionInputDTO = {
  name: '', playerNumber: '', role: '', team: '', division: '', charge: '', weeks: null, hearingDate: null, backdatedTo: null, caseId: '',
};

function toInput(s: SuspensionDTO): SuspensionInputDTO {
  return {
    name: s.name, playerNumber: s.playerNumber, role: s.role, team: s.team, division: s.division,
    charge: s.charge, weeks: s.weeks, hearingDate: s.hearingDate, backdatedTo: s.backdatedTo, caseId: s.caseId,
  };
}

export function SuspensionForm({ existing, options, onClose, onSaved, onReload }: Props) {
  const base = existing ? toInput(existing) : null;
  const [v, setV] = useState<SuspensionInputDTO>(base ?? BLANK);
  const [weeks, setWeeks] = useState(base?.weeks == null ? '' : String(base.weeks));
  const [err, setErr] = useState<{ code: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const text = (key: keyof SuspensionInputDTO, label: string, list?: string) => (
    <label>{label}
      <input list={list} value={(v[key] as string | null) ?? ''}
        onInput={(e) => setV({ ...v, [key]: e.currentTarget.value })} />
    </label>
  );
  const date = (key: 'hearingDate' | 'backdatedTo', label: string) => (
    <label>{label}
      <input type="date" value={v[key] ?? ''}
        onInput={(e) => setV({ ...v, [key]: e.currentTarget.value || null })} />
    </label>
  );

  async function run(fn: () => Promise<unknown>, done: () => void) {
    setBusy(true); setErr(null);
    try { await fn(); done(); }
    catch (e) {
      setErr({ code: e instanceof ApiError ? e.code : 'validation', message: e instanceof Error ? e.message : String(e) });
    } finally { setBusy(false); }
  }

  function submit(e: Event) {
    e.preventDefault();
    const w = weeks.trim();
    const values: SuspensionInputDTO = { ...v, weeks: w === '' ? null : Number(w) };
    const req: SaveSuspensionRequest = existing ? { row: existing.row, base: base!, values } : { values };
    void run(() => call('saveSuspension', req), onSaved);
  }

  function remove() {
    if (!existing || !window.confirm('Remove this suspension? This cannot be undone in the app.')) return;
    void run(() => call('removeSuspension', { row: existing.row, base: base! }), onSaved);
  }

  return (
    <form class="card sform" onSubmit={submit}>
      <h2>{existing ? 'Edit suspension' : 'Add suspension'}</h2>
      <div class="grid">
        {text('name', 'Name')}
        {text('playerNumber', 'Player number')}
        {text('role', 'Role', 'dl-roles')}
        {text('team', 'Team')}
        {text('division', 'Division', 'dl-divisions')}
        {text('charge', 'Charge', 'dl-charges')}
        <label>Weeks
          <input inputMode="numeric" value={weeks} onInput={(e) => setWeeks(e.currentTarget.value)} />
        </label>
        {date('hearingDate', 'Hearing date')}
        {date('backdatedTo', 'Backdated to')}
        {text('caseId', 'Case ID')}
      </div>
      <datalist id="dl-roles">{options.roles.map((o) => <option value={o} />)}</datalist>
      <datalist id="dl-divisions">{options.divisions.map((o) => <option value={o} />)}</datalist>
      <datalist id="dl-charges">{options.charges.map((o) => <option value={o} />)}</datalist>
      {err && (
        <p class="error" role="alert">
          {err.message}
          {err.code === 'conflict' && <> <button type="button" class="link" onClick={onReload}>Reload</button></>}
        </p>
      )}
      <div class="actions">
        <button type="submit" class="primary" disabled={busy}>Save</button>
        <button type="button" class="link" onClick={onClose} disabled={busy}>Cancel</button>
        {existing && <button type="button" class="link danger" onClick={remove} disabled={busy}>Remove</button>}
      </div>
    </form>
  );
}
