import { useState } from 'preact/hooks';
import type { BoardDTO, CardDTO } from '../../../shared/types';
import { formatDate, melbourneToday, plural } from '../format';
import { SlotBanner, useLoad } from './common';

const DAY_MS = 86_400_000;
/** Whole days from one 'YYYY-MM-DD' date to another. */
const daysFrom = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);

function Card({ card, today }: { card: CardDTO; today: string }) {
  const go = () => { window.location.hash = `#/case/${encodeURIComponent(card.caseId)}`; };
  const age = card.received ? daysFrom(card.received, today) : null;
  return (
    <div class="c" role="link" tabIndex={0} onClick={go} onKeyDown={(e) => { if (e.key === 'Enter') go(); }}>
      <strong>{card.caseId} · {card.name}</strong>
      <i>{card.role} · {card.teamDivision}</i>
      {card.hearingDate && <i>Hearing {formatDate(card.hearingDate)}</i>}
      {age !== null && age >= 0 && <i class={age > 28 ? 'age old' : 'age'}>{age === 0 ? 'Came in today' : `${plural(age, 'day')} old`}</i>}
      {card.ban && (
        <i class="ban">
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false">
            <circle cx="8" cy="8" r="7" fill="currentColor" />
            <rect x="4" y="7" width="8" height="2" fill="var(--panel)" />
          </svg>
          Venue ban
        </i>
      )}
      {card.tags.map((t) => <span class="tag">{t}</span>)}
    </div>
  );
}

const matches = (c: CardDTO, q: string): boolean =>
  [c.caseId, c.name, c.teamDivision, c.role].some((v) => v.toLowerCase().includes(q));

export function Board() {
  const { data, error } = useLoad<BoardDTO>('board');
  const [query, setQuery] = useState('');
  if (error) return <p class="error">{error}</p>;
  if (!data) return <p class="loading">Loading…</p>;
  const today = melbourneToday();
  const q = query.trim().toLowerCase();
  const columns = data.columns.map((col) => ({ ...col, cards: q ? col.cards.filter((c) => matches(c, q)) : col.cards }));
  const found = columns.reduce((n, c) => n + c.cards.length, 0);
  const tiles: [number, string, boolean?][] = [
    [data.counts.open, 'Open cases'],
    [data.counts.hearingsThisWeek, 'Hearings this week'],
    [data.counts.serving, 'Serving suspensions'],
    [data.counts.venueBans, 'Venue bans in force', true],
  ];
  return (
    <>
      <SlotBanner freeSlots={data.freeSlots} />
      <div class="kpis">
        {tiles.map(([n, label, warn]) => (
          <div class={warn ? 'kpi warn' : 'kpi'}><b>{n}</b><span>{label}</span></div>
        ))}
      </div>
      <input
        class="board-search" type="search" aria-label="Search cases" placeholder="Search name, case or team"
        value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
      />
      {q && found === 0 && <p class="muted">No open cases match "{query.trim()}"</p>}
      <div class="board">
        {columns.map((col) => (
          <section class="col">
            <h2>{col.column} · {col.cards.length}</h2>
            {col.cards.map((c) => <Card card={c} today={today} />)}
          </section>
        ))}
      </div>
    </>
  );
}
