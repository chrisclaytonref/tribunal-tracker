import { describe, it, expect } from 'vitest';
import { parseCharges, highestMax, mostSerious } from '../src/charges';
import { GUIDE_RULES } from './fixtures';

describe('parseCharges', () => {
  it('official + other charges use the official maximum', () => {
    const c = parseCharges(
      '',
      'Offensive Language (20)\nObscene Gesture (20)',
      'Unsportsmanlike Behaviour (6)\nBring Basketball into Disrepute (19)',
      GUIDE_RULES,
    );
    expect(c).toHaveLength(4);
    expect(c.every((x) => x.againstOfficial)).toBe(true);
    expect(c.map((x) => x.max)).toEqual(['20', '20', '6', '19*']);
  });
  it('non-official uses non-official max; other follows non-official when no official charge', () => {
    const c = parseCharges('Spitting (20)', '', 'Cheating (LIFE)', GUIDE_RULES);
    expect(c).toEqual([
      { name: 'Spitting', againstOfficial: false, max: '20' },
      { name: 'Cheating', againstOfficial: false, max: 'LIFE' },
    ]);
  });
  it('falls back to the bracket number when not in the guide, ignores blank lines', () => {
    const c = parseCharges('Mystery Charge (12)\n\n', '', '', GUIDE_RULES);
    expect(c).toEqual([{ name: 'Mystery Charge', againstOfficial: false, max: '12' }]);
  });
});

describe('highestMax / mostSerious', () => {
  const charges = parseCharges('', 'Threatening or putting in fear (104)\nOffensive language (20)', '', GUIDE_RULES);
  it('highestMax picks the largest number', () => {
    expect(highestMax(charges)).toEqual({ weeks: 104, life: false });
  });
  it('mostSerious returns the guide spelling', () => {
    expect(mostSerious([{ name: 'threatening OR putting in fear', againstOfficial: true, max: '104' }, charges[1]], GUIDE_RULES))
      .toBe('Threatening or putting in fear');
    expect(mostSerious(charges, GUIDE_RULES)).toBe('Threatening or putting in fear');
  });
  it('LIFE, 19* and n/a', () => {
    expect(highestMax([{ name: 'a', againstOfficial: false, max: 'LIFE' }])).toEqual({ weeks: null, life: true });
    expect(highestMax([{ name: 'a', againstOfficial: false, max: '19*' }, { name: 'b', againstOfficial: false, max: 'n/a' }]))
      .toEqual({ weeks: 19, life: false });
    expect(highestMax([])).toEqual({ weeks: null, life: false });
  });
  it('LIFE outranks numbers in mostSerious', () => {
    const c = parseCharges('Cheating (LIFE)\nAssault (52)', '', '', GUIDE_RULES);
    expect(mostSerious(c, GUIDE_RULES)).toBe('Cheating');
  });
});
