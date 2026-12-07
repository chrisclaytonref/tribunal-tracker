// Minimal ambient declarations for the Apps Script APIs used by main.ts and appsScriptPort.ts.
declare namespace GoogleAppsScript {
  interface DataValidation { getCriteriaValues(): unknown[] }
  interface Range {
    getValues(): unknown[][];
    setValues(values: unknown[][]): Range;
    getDataValidation(): DataValidation | null;
  }
  interface Sheet {
    getDataRange(): Range;
    getRange(a1: string): Range;
    getRange(row: number, col: number, numRows: number, numCols: number): Range;
    appendRow(values: unknown[]): Sheet;
  }
  interface Spreadsheet {
    getSheetByName(name: string): Sheet | null;
    insertSheet(name: string): Sheet;
    getSpreadsheetTimeZone(): string;
  }
  interface TextOutput { setMimeType(mime: unknown): TextOutput }
  interface HttpResponse { getResponseCode(): number; getContentText(): string }
  interface Lock { tryLock(ms: number): boolean; releaseLock(): void }
}
declare const SpreadsheetApp: { getActive(): GoogleAppsScript.Spreadsheet };
declare const Utilities: {
  formatDate(d: Date, tz: string, fmt: string): string;
  parseDate(s: string, tz: string, fmt: string): Date;
};
declare const LockService: { getScriptLock(): GoogleAppsScript.Lock };
declare const ContentService: {
  createTextOutput(s: string): GoogleAppsScript.TextOutput;
  MimeType: { JSON: unknown };
};
declare const UrlFetchApp: {
  fetch(url: string, params?: { muteHttpExceptions?: boolean }): GoogleAppsScript.HttpResponse;
};
declare const PropertiesService: {
  getScriptProperties(): { getProperty(key: string): string | null };
};
