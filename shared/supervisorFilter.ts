import type { Night, RestrictionDTO } from './types';

export function filterRestrictions(
  list: RestrictionDTO[], query: string, night: Night | 'All',
): RestrictionDTO[] {
  const q = query.trim().toLowerCase();
  // A search covers every night: a match on another night must never read as "not found".
  if (q !== '') return list.filter((r) => r.name.toLowerCase().includes(q) || r.team.toLowerCase().includes(q));
  return night === 'All' ? list : list.filter((r) => r.nights.includes(night));
}
