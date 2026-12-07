import type { CompetitionGroup, RestrictionDTO } from './types';

export function filterRestrictions(
  list: RestrictionDTO[], query: string, group: CompetitionGroup | 'All',
): RestrictionDTO[] {
  const q = query.trim().toLowerCase();
  return list.filter((r) => {
    if (group !== 'All' && r.group !== null && r.group !== group) return false;
    return q === '' || r.name.toLowerCase().includes(q) || r.team.toLowerCase().includes(q);
  });
}
