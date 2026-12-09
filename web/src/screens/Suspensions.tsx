import { useEffect, useRef, useState } from 'preact/hooks';
import type { SuspensionDTO, SuspensionsDTO } from '../../../shared/types';
import { formatDate, suspensionStatus } from '../format';
import { confirmDiscard } from '../unsaved';
import { SlotBanner, useLoad } from './common';
import { SuspensionForm } from './SuspensionForm';

type Show = 'Active' | 'Finished' | 'All';
const SHOWS: Show[] = ['Active', 'Finished', 'All'];
const COLS = 9;

const finished = (r: SuspensionDTO): boolean => r.calc.state === 'served';

export function Suspensions() {
  const { data, error, reload } = useLoad<SuspensionsDTO>('suspensions');
  // undefined = form closed, null = adding, row = editing
  const [editing, setEditing] = useState<SuspensionDTO | null | undefined>(undefined);
  const [show, setShow] = useState<Show>('Active');
  const formRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (editing !== undefined) formRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [editing]);
  if (error) return <p class="error">{error}</p>;
  if (!data) return <p class="loading">Loading…</p>;

  /** Open another row (or the add form), asking first if the open form has unsaved edits. */
  const open = (next: SuspensionDTO | null | undefined) => {
    if (next === editing) return;
    if (editing !== undefined && !confirmDiscard()) return;
    setEditing(next);
  };
  const close = () => setEditing(undefined);
  const saved = () => { setEditing(undefined); reload(); };

  const form = (existing: SuspensionDTO | null) => (
    <div ref={formRef}>
      <SuspensionForm
        key={existing?.row ?? 'new'}
        existing={existing}
        lists={data.lists}
        cases={data.cases}
        onClose={close}
        onSaved={saved}
        onReload={saved}
      />
    </div>
  );

  const rows = data.rows.filter((r) => show === 'All' || (show === 'Finished') === finished(r));
  return (
    <>
      <SlotBanner freeSlots={data.freeSlots} />
      <div class="head">
        <h1>Suspensions</h1>
        <button type="button" class="primary" onClick={() => open(null)}>Add suspension</button>
      </div>
      {editing === null && form(null)}
      <div class="chips" role="group" aria-label="Show">
        {SHOWS.map((s) => (
          <button type="button" class={`chip${show === s ? ' on' : ''}`} aria-pressed={show === s} onClick={() => setShow(s)}>{s}</button>
        ))}
      </div>
      <div class="tablewrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Role</th><th>Team</th><th>Division</th><th>Charge</th><th>Weeks</th><th>Status</th><th>Back on</th><th>Case</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <>
                <tr class={`click${editing?.row === r.row ? ' open' : ''}`} onClick={() => open(r)}>
                  <td>{r.name}</td><td>{r.role}</td><td>{r.team}</td><td>{r.division}</td><td>{r.charge}</td>
                  <td>{r.weeks ?? ''}</td>
                  <td>{r.calc.state === 'incomplete' ? <span class="pill amber">Incomplete</span> : suspensionStatus(r.calc, r.weeks)}</td>
                  <td>{formatDate(r.calc.returnDate)}</td>
                  <td>{r.caseId && <a href={`#/case/${encodeURIComponent(r.caseId)}`} onClick={(e) => e.stopPropagation()}>{r.caseId}</a>}</td>
                </tr>
                {editing?.row === r.row && (
                  <tr class="edit-row"><td colSpan={COLS}>{form(r)}</td></tr>
                )}
              </>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p class="loading">{data.rows.length === 0 ? 'No suspensions yet.' : `No ${show.toLowerCase()} suspensions.`}</p>
        )}
      </div>
    </>
  );
}
