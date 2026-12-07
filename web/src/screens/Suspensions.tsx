import { useState } from 'preact/hooks';
import type { SuspensionDTO } from '../../../shared/types';
import { formatDate } from '../format';
import { SlotBanner, useLoad } from './common';
import { SuspensionForm } from './SuspensionForm';

interface Data { rows: SuspensionDTO[]; freeSlots: number }

export function Suspensions() {
  const { data, error, reload } = useLoad<Data>('suspensions');
  // undefined = form closed, null = adding, row = editing
  const [editing, setEditing] = useState<SuspensionDTO | null | undefined>(undefined);
  if (error) return <p class="error">{error}</p>;
  if (!data) return <p class="loading">Loading…</p>;
  const lists = (pick: (r: SuspensionDTO) => string) => [...new Set(data.rows.map(pick).filter(Boolean))].sort();
  return (
    <>
      <SlotBanner freeSlots={data.freeSlots} />
      <div class="head">
        <h1>Suspensions</h1>
        <button type="button" class="primary" onClick={() => setEditing(null)}>Add suspension</button>
      </div>
      {editing !== undefined && (
        <SuspensionForm
          key={editing?.row ?? 'new'}
          existing={editing}
          options={{ roles: lists((r) => r.role), divisions: lists((r) => r.division), charges: lists((r) => r.charge) }}
          onClose={() => setEditing(undefined)}
          onSaved={() => { setEditing(undefined); reload(); }}
          onReload={() => { setEditing(undefined); reload(); }}
        />
      )}
      <div class="tablewrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Role</th><th>Team</th><th>Division</th><th>Charge</th><th>Weeks</th><th>Served</th><th>Return date</th><th>Status</th><th>Case</th></tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr class="click" onClick={() => setEditing(r)}>
                <td>{r.name}</td><td>{r.role}</td><td>{r.team}</td><td>{r.division}</td><td>{r.charge}</td>
                <td>{r.weeks ?? ''}</td><td>{r.calc.state === 'incomplete' ? '' : r.calc.served}</td>
                <td>{formatDate(r.calc.returnDate)}</td>
                <td>{r.calc.state === 'incomplete' ? <span class="pill amber">Incomplete</span> : r.calc.label}</td>
                <td>{r.caseId}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.rows.length === 0 && <p class="loading">No suspensions yet.</p>}
      </div>
    </>
  );
}
