import { useState } from 'preact/hooks';
import type { ArchiveRowDTO } from '../../../shared/types';
import { formatDate } from '../format';
import { useLoad } from './common';

export function Archive() {
  const { data, error } = useLoad<ArchiveRowDTO[]>('archive');
  const [q, setQ] = useState('');
  const [outcome, setOutcome] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  if (error) return <p class="error">{error}</p>;
  if (!data) return <p class="loading">Loading…</p>;
  const outcomes = [...new Set(data.map((r) => r.outcome).filter(Boolean))].sort();
  const needle = q.trim().toLowerCase();
  const rows = data.filter((r) =>
    (!outcome || r.outcome === outcome) &&
    (!from || (r.received !== null && r.received >= from)) &&
    (!to || (r.received !== null && r.received <= to)) &&
    (!needle || [r.name, r.teamDivision, r.caseId].some((s) => s.toLowerCase().includes(needle))));
  return (
    <>
      <h1>Archive</h1>
      <div class="filters">
        <input type="search" aria-label="Search" placeholder="Search name, team or Case ID" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        <select aria-label="Outcome" value={outcome} onChange={(e) => setOutcome(e.currentTarget.value)}>
          <option value="">All outcomes</option>
          {outcomes.map((o) => <option value={o}>{o}</option>)}
        </select>
        <label class="inline">Received from
          <input type="date" value={from} onInput={(e) => setFrom(e.currentTarget.value)} />
        </label>
        <label class="inline">to
          <input type="date" aria-label="Received to" value={to} onInput={(e) => setTo(e.currentTarget.value)} />
        </label>
      </div>
      <div class="tablewrap">
        <table>
          <thead><tr><th>Case</th><th>Name</th><th>Team / division</th><th>Outcome</th><th>Hearing</th><th>Received</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr class="click" onClick={() => { window.location.hash = `#/case/${encodeURIComponent(r.caseId)}`; }}>
                <td>{r.caseId}</td><td>{r.name}</td><td>{r.teamDivision}</td><td>{r.outcome}</td>
                <td>{formatDate(r.hearingDate)}</td><td>{formatDate(r.received)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p class="loading">No matching cases.</p>}
      </div>
    </>
  );
}
