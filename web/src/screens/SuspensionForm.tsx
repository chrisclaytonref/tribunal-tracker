import { useState } from 'preact/hooks';
import type {
  EditorLists, LinkableCaseDTO, SaveSuspensionRequest, SuspensionDTO, SuspensionInputDTO,
} from '../../../shared/types';
import { ApiError, call } from '../api';
import { addDaysIso, formatDate } from '../format';
import { confirmDiscard, useUnsaved } from '../unsaved';

interface Props {
  existing: SuspensionDTO | null;
  lists: EditorLists;
  cases: LinkableCaseDTO[];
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

/** A select's options with a blank choice first, keeping the current value even if the list lacks it. */
const withBlank = (current: string, list: string[]): string[] => [...new Set(['', current, ...list])];

const WHOLE = /^\d+$/;

export function SuspensionForm({ existing, lists, cases, onClose, onSaved, onReload }: Props) {
  const base = existing ? toInput(existing) : null;
  const start0 = base ?? BLANK;
  const [v, setV] = useState<SuspensionInputDTO>(start0);
  const [weeks, setWeeks] = useState(start0.weeks == null ? '' : String(start0.weeks));
  const [err, setErr] = useState<{ code: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const dirty = JSON.stringify({ ...v, weeks }) !== JSON.stringify({ ...start0, weeks: start0.weeks == null ? '' : String(start0.weeks) });
  useUnsaved('suspension', dirty);

  const linked = cases.find((c) => c.caseId === v.caseId) ?? null;
  const caseOptions = v.caseId && !linked ? [{ value: v.caseId, label: v.caseId }] : [];

  function pickCase(caseId: string) {
    const c = cases.find((x) => x.caseId === caseId);
    if (!c || existing) { setV({ ...v, caseId }); return; }
    setV({
      ...v, caseId, name: c.name, role: c.role, team: c.team, charge: c.charge || v.charge, hearingDate: c.hearingDate ?? v.hearingDate,
      division: lists.division.includes(c.section) ? c.section : v.division,
    });
  }

  const text = (key: 'name' | 'playerNumber' | 'team', label: string) => (
    <label>{label}
      <input value={v[key]} onInput={(e) => setV({ ...v, [key]: e.currentTarget.value })} />
    </label>
  );
  const pick = (key: 'role' | 'division' | 'charge', label: string, list: string[]) => (
    <label>{label}
      <select value={v[key]} onChange={(e) => setV({ ...v, [key]: e.currentTarget.value })}>
        {withBlank(v[key], list).map((o) => <option value={o}>{o}</option>)}
      </select>
    </label>
  );
  const date = (key: 'hearingDate' | 'backdatedTo', label: string) => (
    <label>{label}
      <input type="date" value={v[key] ?? ''}
        onInput={(e) => setV({ ...v, [key]: e.currentTarget.value || null })} />
    </label>
  );

  // Live preview, the same rule the sheet uses: back on the day after the last full week.
  const w = weeks.trim();
  const start = v.backdatedTo || v.hearingDate;
  const back = WHOLE.test(w) && Number(w) > 0 && start ? addDaysIso(start, Number(w) * 7) : null;
  const max = linked?.maxPenalty ?? null;
  const overMax = max && max.weeks !== null && WHOLE.test(w) && Number(w) > max.weeks;
  const maxText = max && (max.weeks !== null || max.life) ? `Max for this case: ${max.weeks !== null ? `${max.weeks} weeks` : 'life'}` : null;

  async function run(fn: () => Promise<unknown>, done: () => void) {
    setBusy(true); setErr(null);
    try { await fn(); done(); }
    catch (e) {
      setErr({ code: e instanceof ApiError ? e.code : 'validation', message: e instanceof Error ? e.message : String(e) });
    } finally { setBusy(false); }
  }

  function submit(e: Event) {
    e.preventDefault();
    const values: SuspensionInputDTO = { ...v, weeks: w === '' ? null : Number(w) };
    const req: SaveSuspensionRequest = existing ? { row: existing.row, base: base!, values } : { values };
    void run(() => call('saveSuspension', req), onSaved);
  }

  function remove() {
    if (!existing || !window.confirm('Remove this suspension? This cannot be undone in the app.')) return;
    void run(() => call('removeSuspension', { row: existing.row, base: base! }), onSaved);
  }

  function cancel() {
    if (dirty && !confirmDiscard()) return;
    onClose();
  }

  return (
    <form class="card sform" onSubmit={submit}>
      <h2>{existing ? `Edit suspension · ${existing.name}` : 'Add suspension'}</h2>
      <div class="grid">
        <label class="wide">Linked case
          <select value={v.caseId} onChange={(e) => pickCase(e.currentTarget.value)}>
            <option value="">Not linked to a case</option>
            {caseOptions.map((o) => <option value={o.value}>{o.label}</option>)}
            {cases.map((c) => <option value={c.caseId}>{c.caseId} · {c.name}{c.team ? ` · ${c.team}` : ''}</option>)}
          </select>
        </label>
        {text('name', 'Name')}
        {text('playerNumber', 'Player number')}
        {pick('role', 'Role', lists.role)}
        {text('team', 'Team')}
        {pick('division', 'Division', lists.division)}
        {pick('charge', 'Charge', lists.charge)}
        <label>Weeks
          <input inputMode="numeric" value={weeks} onInput={(e) => setWeeks(e.currentTarget.value)} />
        </label>
        {date('hearingDate', 'Hearing date')}
        {date('backdatedTo', 'Backdated to')}
      </div>
      {(back || maxText) && (
        <p class="preview">
          {maxText && <span>{maxText}</span>}
          {back && <span>Back {formatDate(back)}</span>}
          {overMax && <span class="warn-text">More than the {max!.weeks}-week maximum for this case</span>}
        </p>
      )}
      {err && (
        <p class="error" role="alert">
          {err.message}
          {err.code === 'conflict' && <> <button type="button" class="link" onClick={onReload}>Reload</button></>}
        </p>
      )}
      <div class="actions">
        <button type="submit" class="primary" disabled={busy}>Save</button>
        <button type="button" class="link" onClick={cancel} disabled={busy}>Cancel</button>
        {existing && <button type="button" class="link danger" onClick={remove} disabled={busy}>Remove</button>}
      </div>
    </form>
  );
}
