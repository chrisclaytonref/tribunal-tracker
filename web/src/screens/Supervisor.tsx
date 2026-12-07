import { useState } from 'preact/hooks';
import type { CompetitionGroup, RestrictionDTO, SupervisorDTO } from '../../../shared/types';
import { filterRestrictions } from '../../../shared/supervisorFilter';
import { formatDate, stateLabel } from '../format';
import { useLoad } from './common';

const CHIPS: { label: string; group: CompetitionGroup | 'All' }[] = [
  { label: 'Senior', group: 'Senior (Sun-Thu)' },
  { label: 'Junior Sat', group: 'Junior Saturday' },
  { label: 'Junior Sun', group: 'Junior Sunday' },
  { label: 'Junior Tue', group: 'Junior Tuesday' },
  { label: 'All', group: 'All' },
];

function reasonLine(r: RestrictionDTO): string {
  if (r.endsThisWeek) return `Last week · clear from ${formatDate(r.returnDate)}`;
  if (r.kind === 'suspension') return `Suspended · ${r.served ?? 0} of ${r.weeks ?? 0} weeks · back ${formatDate(r.returnDate)}`;
  return r.reason;
}

export function Supervisor() {
  const { data, error } = useLoad<SupervisorDTO>('supervisor');
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<CompetitionGroup | 'All'>('All');
  if (error) return <p class="error">{error}</p>;
  if (!data) return <p class="loading">Loading…</p>;
  const searching = query.trim() !== '';
  // While searching, the chips don't apply: a match in another group must never read as "not found".
  const shown = filterRestrictions(data.restrictions, query, searching ? 'All' : group);
  return (
    <div class="sup">
      <h1>Supervisor view</h1>
      <input
        type="search" aria-label="Search name or team" placeholder="Search name or team"
        value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
      />
      <div class="chips">
        {CHIPS.map((c) => (
          <button type="button" class={`chip${group === c.group ? ' on' : ''}`} aria-pressed={group === c.group} onClick={() => setGroup(c.group)}>
            {c.label}
          </button>
        ))}
      </div>
      {searching && group !== 'All' && <p class="muted">Searching all groups</p>}
      <h2>Can't take part · {shown.length}</h2>
      {shown.length === 0 && (
        <p class="muted">{searching ? 'Not found in tribunal records' : 'Nobody is listed right now'}</p>
      )}
      {shown.map((r) => (
        <div class={`rcard${r.endsThisWeek ? ' ends' : ''}`}>
          <b>{r.name}</b>
          <i>{[r.role, r.team, r.division].filter(Boolean).join(' · ')}</i>
          <span>{reasonLine(r)}</span>
          {r.kind === 'suspension' && r.reason && <i>{r.reason}</i>}
        </div>
      ))}
      <h2>Recent outcomes</h2>
      {data.recentOutcomes.map((o) => (
        <div class="rcard">
          <b>{o.name}</b>
          <i>{o.charge}</i>
          <span>{o.outcome}{o.weeks !== null ? ` · ${o.weeks} weeks · ${stateLabel(o.state)}` : ''}</span>
        </div>
      ))}
    </div>
  );
}
