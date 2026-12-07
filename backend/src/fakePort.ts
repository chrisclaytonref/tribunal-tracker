import { WRITABLE, AS, type TabName } from './columns';
import type { Cell, SheetPort } from './port';

export class FakePort implements SheetPort {
  writes: { tab: TabName; row: number; col: number; values: Cell[][] }[] = [];
  private tabs: Partial<Record<TabName, Cell[][]>>;

  constructor(
    tabs: Partial<Record<TabName, Cell[][]>>,
    private todayIso: string,
    private validation: Record<string, string[]> = {},
  ) {
    this.tabs = tabs;
  }

  readValues(tab: TabName): Cell[][] {
    return this.tabs[tab] ?? [];
  }

  writeCells(tab: TabName, row: number, col: number, values: Cell[][]): void {
    const width = Math.max(0, ...values.map((r) => r.length));
    for (let c = col; c < col + width; c++) {
      if (!WRITABLE[tab].includes(c)) throw new Error('formula cell');
    }
    if (tab === 'All Suspensions' && (row < AS.FIRST_ROW || row + values.length - 1 > AS.LAST_ROW)) {
      throw new Error('formula cell');
    }
    this.writes.push({ tab, row, col, values });
    const rows = (this.tabs[tab] ??= []);
    values.forEach((vals, i) => {
      const r = row - 1 + i;
      while (rows.length <= r) rows.push([]);
      vals.forEach((v, j) => {
        const cc = col - 1 + j;
        while (rows[r].length <= cc) rows[r].push(null);
        rows[r][cc] = v;
      });
    });
  }

  appendRow(tab: TabName, values: Cell[]): void {
    if (tab !== 'Users' && tab !== 'Change Log') throw new Error('read-only tab');
    (this.tabs[tab] ??= []).push(values);
  }

  validationList(tab: TabName, a1: string): string[] {
    return this.validation[`${tab}!${a1}`] ?? this.validation[a1] ?? [];
  }

  today(): string {
    return this.todayIso;
  }

  nowIso(): string {
    return `${this.todayIso}T00:00:00.000Z`;
  }
}
