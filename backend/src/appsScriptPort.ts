import type { Cell, SheetPort } from './port';
import { isDateCell } from './port';
import type { TabName } from './columns';

const DATE_FMT = 'yyyy-MM-dd';

const HEADERS: Partial<Record<TabName, string[]>> = {
  'Users': ['Email', 'Name', 'Role', 'Active', 'Added by', 'Added on'],
  'Change Log': ['Timestamp', 'User email', 'Case ID', 'Tab', 'Field', 'Old value', 'New value'],
};

/** SheetPort over the bound spreadsheet. Runs only on Google's servers. */
export class AppsScriptPort implements SheetPort {
  private ss = SpreadsheetApp.getActive();
  private tz = this.ss.getSpreadsheetTimeZone();

  private fromSheet(v: unknown): Cell {
    if (v instanceof Date) return { date: Utilities.formatDate(v, this.tz, DATE_FMT) };
    if (v === undefined || v === null) return null;
    return v as Cell;
  }

  private toSheet(c: Cell): unknown {
    if (isDateCell(c)) return Utilities.parseDate(c.date, this.tz, DATE_FMT);
    return c === null ? '' : c;
  }

  readValues(tab: TabName): Cell[][] {
    const sheet = this.ss.getSheetByName(tab);
    if (!sheet) return [];
    return sheet.getDataRange().getValues().map((row) => row.map((v) => this.fromSheet(v)));
  }

  writeCells(tab: TabName, row: number, col: number, values: Cell[][]): void {
    if (values.length === 0 || values[0].length === 0) return;
    const sheet = this.ss.getSheetByName(tab);
    if (!sheet) throw new Error(`Missing tab ${tab}`);
    sheet.getRange(row, col, values.length, values[0].length).setValues(values.map((r) => r.map((c) => this.toSheet(c))));
  }

  appendRow(tab: TabName, values: Cell[]): void {
    let sheet = this.ss.getSheetByName(tab);
    if (!sheet) {
      sheet = this.ss.insertSheet(tab);
      const header = HEADERS[tab];
      if (header) sheet.appendRow(header);
    }
    sheet.appendRow(values.map((c) => this.toSheet(c)));
  }

  validationList(tab: TabName, a1: string): string[] {
    const sheet = this.ss.getSheetByName(tab);
    if (!sheet) return [];
    const rule = sheet.getRange(a1).getDataValidation();
    if (!rule) return [];
    const first = rule.getCriteriaValues()[0];
    if (Array.isArray(first)) return first.map(String);
    if (first && typeof (first as GoogleAppsScript.Range).getValues === 'function') {
      return (first as GoogleAppsScript.Range).getValues().flat().map(String).filter((s) => s !== '');
    }
    return [];
  }

  today(): string {
    return Utilities.formatDate(new Date(), this.tz, DATE_FMT);
  }

  nowIso(): string {
    return new Date().toISOString();
  }
}
