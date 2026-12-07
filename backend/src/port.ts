import type { TabName } from './columns';

export type DateCell = { date: string }; // YYYY-MM-DD
export type Cell = string | number | boolean | null | DateCell;

export interface SheetPort {
  /** Whole sheet from A1; row 1 = index 0. Returns [] for a tab that does not exist; any other failure throws. */
  readValues(tab: TabName): Cell[][];
  /** 1-based row and col. */
  writeCells(tab: TabName, row: number, col: number, values: Cell[][]): void;
  appendRow(tab: TabName, values: Cell[]): void;
  validationList(tab: TabName, a1: string): string[];
  /** YYYY-MM-DD in the sheet time zone. */
  today(): string;
  /** Full ISO timestamp. */
  nowIso(): string;
}

export const isDateCell = (c: Cell): c is DateCell =>
  typeof c === 'object' && c !== null && typeof (c as DateCell).date === 'string';
