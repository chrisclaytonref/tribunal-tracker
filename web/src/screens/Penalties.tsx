import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { PastCaseDTO, PenaltiesDTO, PenaltyDTO, PenaltyKind, SuspensionDTO } from '../../../shared/types';
import { activeBetween } from '../../../shared/penalties';
import { formatDate, melbourneToday, suspensionStatus } from '../format';
import { confirmDiscard } from '../unsaved';
import { SlotBanner, useLoad } from './common';
import { SuspensionForm } from './SuspensionForm';

type KindFilter = 'all' | PenaltyKind;
const KINDS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'suspension', label: 'Suspensions' },
  { value: 'bond', label: 'Bonds' },
  { value: 'life_ban', label: 'Life bans' },
  { value: 'venue_ban', label: 'Venue bans' },
];
const KIND_LABEL: Record<PenaltyKind, string> = {
  suspension: 'Suspension', bond: 'Bond', life_ban: 'Life ban', venue_ban: 'Venue ban',
};
const COLS = 8;

const caseHref = (caseId: string): string => `#/case/${encodeURIComponent(caseId)}`;
const openCase = (caseId: string) => { window.location.hash = caseHref(caseId); };

/** The period a penalty is in force, in words. */
function activePeriod(p: PenaltyDTO): string {
  if (p.kind === 'venue_ban') return 'Today'; // interim: in force while the case is open
  if (!p.from) return '—';
  if (!p.until) return `From ${formatDate(p.from)}`;
  return `${formatDate(p.from)} – ${formatDate(p.until)}`;
}

const matches = (needle: string, ...fields: string[]): boolean =>
  !needle || fields.some((f) => f.toLowerCase().includes(needle));

export function Penalties() {
  const { data, error, reload } = useLoad<PenaltiesDTO>('penalties');
  // undefined = form closed, null = adding, row = editing
  const [editing, setEditing] = useState<SuspensionDTO | null | undefined>(undefined);
  const today = melbourneToday();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [kind, setKind] = useState<KindFilter>('all');
  const [q, setQ] = useState('');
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

  const suspensionFor = (p: PenaltyDTO): SuspensionDTO | undefined =>
    p.kind === 'suspension' && p.row !== null ? data.suspensions.find((s) => s.row === p.row) : undefined;
  const choose = (p: PenaltyDTO) => {
    const s = suspensionFor(p);
    if (s) open(s);
    else if (p.caseId) openCase(p.caseId);
  };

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

  // An emptied date box falls back to the other one, then to today.
  const lo = from || to || today;
  const hi = to || from || today;
  const needle = q.trim().toLowerCase();
  const isOpen = (p: PenaltyDTO): boolean => editing != null && p.kind === 'suspension' && p.row === editing.row;
  // The row being edited stays listed while the filters change, so its unsaved edits aren't dropped.
  const shown = data.penalties.filter((p) =>
    isOpen(p) || ((kind === 'all' || p.kind === kind) && matches(needle, p.name, p.team, p.caseId)));
  const needsDetails = shown.filter((p) => p.needsDetails);
  const active = shown.filter((p) => !p.needsDetails && (isOpen(p) || activeBetween(p, lo, hi)));

  const status = (p: PenaltyDTO) => {
    if (p.needsDetails) return <span class="pill amber">{p.status}</span>;
    const s = suspensionFor(p);
    return s ? suspensionStatus(s.calc, s.weeks) : p.status;
  };

  const table = (rows: PenaltyDTO[]) => (
    <table>
      <thead>
        <tr><th>Name</th><th>Team</th><th>Division</th><th>Kind</th><th>Charge</th><th>Status</th><th>Active</th><th>Case</th></tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const opened = isOpen(p);
          // Keyed, so an open editor keeps its state when the rows above it change.
          return (
            <Fragment key={`${p.kind}:${p.row ?? p.caseId}`}>
              <tr class={`click${opened ? ' open' : ''}`} onClick={() => choose(p)}>
                <td>{p.name}</td><td>{p.team}</td><td>{p.division}</td><td>{KIND_LABEL[p.kind]}</td><td>{p.charge}</td>
                <td>{status(p)}</td>
                <td class="active">{activePeriod(p)}</td>
                <td>{p.caseId && <a href={caseHref(p.caseId)} onClick={(e) => e.stopPropagation()}>{p.caseId}</a>}</td>
              </tr>
              {opened && <tr class="edit-row"><td colSpan={COLS}>{form(editing!)}</td></tr>}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <>
      <SlotBanner freeSlots={data.freeSlots} />
      <div class="head">
        <h1>Active penalties</h1>
        <button type="button" class="primary" onClick={() => open(null)}>Add suspension</button>
      </div>
      {editing === null && form(null)}
      <div class="filters">
        <label class="inline">Active from
          <input type="date" value={from} onInput={(e) => setFrom(e.currentTarget.value)} />
        </label>
        <label class="inline">to
          <input type="date" aria-label="Active to" value={to} onInput={(e) => setTo(e.currentTarget.value)} />
        </label>
        <button type="button" onClick={() => { setFrom(today); setTo(today); }}>Today</button>
      </div>
      <div class="chips" role="group" aria-label="Kind">
        {KINDS.map((k) => (
          <button type="button" class={`chip${kind === k.value ? ' on' : ''}`} aria-pressed={kind === k.value} onClick={() => setKind(k.value)}>{k.label}</button>
        ))}
      </div>
      <div class="filters">
        <input type="search" aria-label="Search penalties" placeholder="Search name, team or Case ID" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      </div>
      {needsDetails.length > 0 && (
        <section class="pgroup" aria-labelledby="needs-details">
          <h2 id="needs-details">Needs details</h2>
          <div class="tablewrap">{table(needsDetails)}</div>
        </section>
      )}
      <div class="tablewrap">
        {table(active)}
        {active.length === 0 && <p class="loading">{kind !== 'all' || q.trim() !== '' ? 'No penalties match.' : 'No penalties active on these dates.'}</p>}
      </div>
      <PastCases cases={data.pastCases} />
    </>
  );
}

/** Every case, open or complete, found by search or outcome. Empty until one is used. */
function PastCases({ cases }: { cases: PastCaseDTO[] }) {
  const [q, setQ] = useState('');
  const [outcome, setOutcome] = useState('');
  const outcomes = [...new Set(cases.map((c) => c.outcome).filter(Boolean))].sort();
  const needle = q.trim().toLowerCase();
  const searching = needle !== '' || outcome !== '';
  const rows = searching
    ? cases.filter((c) => (!outcome || c.outcome === outcome) && matches(needle, c.name, c.teamDivision, c.caseId))
    : [];
  return (
    <section class="pgroup past">
      <h2>Search all past cases</h2>
      <div class="filters">
        <input type="search" aria-label="Search all past cases" placeholder="Search name, team or Case ID" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
        <select aria-label="Outcome" value={outcome} onChange={(e) => setOutcome(e.currentTarget.value)}>
          <option value="">All outcomes</option>
          {outcomes.map((o) => <option value={o}>{o}</option>)}
        </select>
      </div>
      {searching && (
        <div class="tablewrap">
          <table>
            <thead><tr><th>Case</th><th>Name</th><th>Team / division</th><th>Status</th><th>Outcome</th><th>Received</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr class="click" onClick={() => openCase(c.caseId)}>
                  <td><a href={caseHref(c.caseId)} onClick={(e) => e.stopPropagation()}>{c.caseId}</a></td>
                  <td>{c.name}</td><td>{c.teamDivision}</td><td>{c.status}</td><td>{c.outcome}</td>
                  <td>{formatDate(c.received)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p class="loading">No matching cases.</p>}
        </div>
      )}
    </section>
  );
}
