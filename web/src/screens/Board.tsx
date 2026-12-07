import type { BoardDTO, CardDTO } from '../../../shared/types';
import { formatDate } from '../format';
import { SlotBanner, useLoad } from './common';

function Card({ card }: { card: CardDTO }) {
  const go = () => { window.location.hash = `#/case/${encodeURIComponent(card.caseId)}`; };
  return (
    <div class="c" role="link" tabIndex={0} onClick={go} onKeyDown={(e) => { if (e.key === 'Enter') go(); }}>
      <strong>{card.caseId} · {card.name}</strong>
      <i>{card.role} · {card.teamDivision}</i>
      {card.hearingDate && <i>{formatDate(card.hearingDate)}</i>}
      {card.tags.map((t) => <span class={t === 'Venue ban' ? 'tag red' : 'tag'}>{t}</span>)}
    </div>
  );
}

export function Board() {
  const { data, error } = useLoad<BoardDTO>('board');
  if (error) return <p class="error">{error}</p>;
  if (!data) return <p class="loading">Loading…</p>;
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
      <div class="board">
        {data.columns.map((col) => (
          <section class="col">
            <h2>{col.column} · {col.cards.length}</h2>
            {col.cards.map((c) => <Card card={c} />)}
          </section>
        ))}
      </div>
    </>
  );
}
