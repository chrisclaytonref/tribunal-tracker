import type { Charge, OffenceRule } from '../../shared/types';

const BRACKET = /\s*\(([^()]*)\)\s*$/;

function findRule(name: string, guide: OffenceRule[]): OffenceRule | undefined {
  const key = name.trim().toLowerCase();
  return guide.find((r) => r.name.trim().toLowerCase() === key);
}

function parseGroup(text: string, official: boolean, guide: OffenceRule[]): Charge[] {
  const out: Charge[] = [];
  for (const line of text.split(/\r?\n/)) {
    const raw = line.trim();
    if (!raw) continue;
    const m = BRACKET.exec(raw);
    const name = (m ? raw.slice(0, m.index) : raw).trim();
    const rule = findRule(name, guide);
    const max = rule ? (official ? rule.maxOfficial : rule.maxNonOfficial) : (m ? m[1].trim() : '');
    out.push({ name, againstOfficial: official, max });
  }
  return out;
}

export function parseCharges(nonOfficial: string, official: string, other: string, guide: OffenceRule[]): Charge[] {
  const otherIsOfficial = official.trim() !== '';
  return [
    ...parseGroup(nonOfficial, false, guide),
    ...parseGroup(official, true, guide),
    ...parseGroup(other, otherIsOfficial, guide),
  ];
}

function maxWeeks(max: string): number | null {
  const m = /^(\d+)/.exec(max.trim());
  return m ? Number(m[1]) : null;
}
const isLife = (max: string) => max.trim().toUpperCase() === 'LIFE';

export function highestMax(charges: Charge[]): { weeks: number | null; life: boolean } {
  let weeks: number | null = null;
  let life = false;
  for (const c of charges) {
    if (isLife(c.max)) { life = true; continue; }
    const w = maxWeeks(c.max);
    if (w !== null && (weeks === null || w > weeks)) weeks = w;
  }
  return { weeks, life };
}

export function mostSerious(charges: Charge[], guide: OffenceRule[]): string {
  let best: Charge | null = null;
  let bestScore = -1;
  for (const c of charges) {
    const score = isLife(c.max) ? Infinity : (maxWeeks(c.max) ?? 0);
    if (score > bestScore) { best = c; bestScore = score; }
  }
  if (!best) return '';
  return findRule(best.name, guide)?.name ?? best.name;
}
