import { useEffect, useState } from 'preact/hooks';
import type { Night, RestrictionDTO, SupervisorDTO } from '../../../shared/types';
import { filterRestrictions } from '../../../shared/supervisorFilter';
import { clockTime, formatDate, plural, stateLabel } from '../format';
import { useLoad } from './common';

const NIGHTS: Night[] = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
const CHIPS: (Night | 'All')[] = [...NIGHTS, 'All'];
const STORE_KEY = 'tribunal-night';

function storedNight(): Night | 'All' {
  try {
    const v = localStorage.getItem(STORE_KEY);
    return NIGHTS.find((n) => n === v) ?? 'All';
  } catch { return 'All'; }
}

function reasonLine(r: RestrictionDTO): string {
  if (r.kind !== 'suspension') return r.reason;
  const weeks = r.weeks ?? 0;
  if (r.starts) return `Starts ${formatDate(r.starts)} · ${plural(weeks, 'week')} · back ${formatDate(r.returnDate)}`;
  if (r.endsThisWeek) return `Last week · clear from ${formatDate(r.returnDate)}`;
  return `Suspended · week ${Math.min(weeks, (r.served ?? 0) + 1)} of ${weeks} · back ${formatDate(r.returnDate)}`;
}

/** Consecutive cards with the same team (the list arrives sorted by team, then name). */
function byTeam(list: RestrictionDTO[]): { team: string; people: RestrictionDTO[] }[] {
  const groups: { team: string; people: RestrictionDTO[] }[] = [];
  for (const r of list) {
    const team = r.team || 'No team recorded';
    const last = groups[groups.length - 1];
    if (last && last.team === team) last.people.push(r);
    else groups.push({ team, people: [r] });
  }
  return groups;
}

export function Supervisor() {
  const { data, error, reload } = useLoad<SupervisorDTO>('supervisor');
  const [query, setQuery] = useState('');
  const [night, setNightState] = useState<Night | 'All'>(storedNight);
  const setNight = (n: Night | 'All') => {
    setNightState(n);
    try { localStorage.setItem(STORE_KEY, n); } catch { /* remembering is optional */ }
  };
  const [checkedAt, setCheckedAt] = useState('');
  useEffect(() => { if (data) setCheckedAt(clockTime()); }, [data]);
  if (error) return <p class="error">{error}</p>;
  if (!data) return <p class="loading">Loading…</p>;
  const searching = query.trim() !== '';
  // While searching, the chips don't apply: a match on another night must never read as "not found".
  const shown = filterRestrictions(data.restrictions, query, searching ? 'All' : night);
  return (
    <div class="sup">
      <div class="sup-head">
        <h1>Supervisor view</h1>
        <div class="sup-tools no-print">
          <button type="button" class="link" onClick={reload}>Refresh</button>
          <button type="button" class="link" onClick={() => window.print()}>Print</button>
        </div>
      </div>
      {checkedAt && <p class="muted checked">Checked {checkedAt}</p>}
      <input
        class="no-print"
        type="search" aria-label="Search name or team" placeholder="Search name or team"
        value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
      />
      <div class="chips no-print">
        {CHIPS.map((c) => (
          <button type="button" class={`chip${night === c ? ' on' : ''}`} aria-pressed={night === c} onClick={() => setNight(c)}>
            {c}
          </button>
        ))}
      </div>
      {searching && night !== 'All' && <p class="muted">Searching all nights</p>}
      <h2>Can't take part · {shown.length}</h2>
      {shown.length === 0 && (
        <p class="muted">{searching ? 'Not found in tribunal records' : 'Nobody is listed right now'}</p>
      )}
      {byTeam(shown).map((g) => (
        <section class="team-group">
          <h3>{g.team}</h3>
          {g.people.map((r) => (
            <div class={`rcard${r.endsThisWeek ? ' ends' : ''}${r.starts ? ' later' : ''}`}>
              <b>{r.name}</b>
              <i>{[r.role, r.division].filter(Boolean).join(' · ')}</i>
              <span>{reasonLine(r)}</span>
              {!r.nightKnown && <i>Night not recorded</i>}
              {r.kind === 'suspension' && r.reason && <i>{r.reason}</i>}
            </div>
          ))}
        </section>
      ))}
      <h2 class="no-print">Recent outcomes</h2>
      <div class="no-print">
        {data.recentOutcomes.map((o) => (
          <div class="rcard">
            <b>{o.name}</b>
            <i>{o.charge}</i>
            <span>{o.outcome}{o.weeks !== null ? ` · ${plural(o.weeks, 'week')} · ${stateLabel(o.state)}` : ''}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
