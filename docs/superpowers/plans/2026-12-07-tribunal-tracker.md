# Tribunal Tracker Web App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a login-protected web app on GitHub Pages that reads and writes the live WBA tribunal Google Sheet through a Google Apps Script backend. It has a case board and editor for admins and tribunal members, and a "who can't take part" phone view for supervisors.

**Architecture:**
- **Backend:** TypeScript business logic, bundled by esbuild into one Apps Script file and pushed with clasp. All sheet access goes through a `SheetPort` interface. Logic is unit-tested in Node against a fake port; only `AppsScriptPort` and `doPost` touch Google APIs.
- **Front end:** a static Preact + Vite app. It signs in with Google Identity Services and POSTs `{token, action, payload}` as `text/plain` to the Apps Script web app URL.

**Tech Stack:** TypeScript 5, Node 20+, Vitest, esbuild, @google/clasp, Preact + Vite, @testing-library/preact, GitHub Actions → GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-07-tribunal-tracker-design.md`. Read it before any task; section numbers below refer to it.

## Global Constraints

- **Never write formula cells.** The only writable cells are:
  - Tribunal Cases H, I, J, K, N.
  - All Suspensions B, C, D, E, F, I, J, K, L, U, rows 6–45 only.
  - New tabs `Users` and `Change Log`.
- **Never delete, insert or sort rows** in any existing tab.
- **Suspensions count calendar weeks:**
  - start = backdate ?? hearing
  - last day = start + weeks×7 − 1
  - served = min(weeks, max(0, floor((today − start)/7)))
  - Playing Calendar is not used.
- **Dates are date-only `YYYY-MM-DD` strings** everywhere in core code. "Today" is taken in the spreadsheet's time zone (`Australia/Melbourne`).
- **Roles** are exactly `Admin`, `Tribunal` and `Supervisor`, read from the `Users` tab. Emails are compared trimmed and lower-cased.
- **Supervisors never receive** incident accounts, reporter or witness names, emails, notes, pending cases, Change Log entries, or cases with outcome `Charges Dismissed`.
- **Supervisor search with no match** shows exactly `Not found in tribunal records`. The words "no restrictions" never appear anywhere in the UI.
- **The ID token goes in the POST body only**, never in a page URL or query string.
- **No case data or secrets in the repo or the built site.** `VITE_GOOGLE_CLIENT_ID` and `VITE_SCRIPT_URL` are public config.
- **No notifications or emails.**

## Review Focus

1. **Today near midnight in Melbourne vs UTC.** A suspension must not flip to served a day early or late. Pinned in Task 2 (`isoDateInZone`).
2. **Supervisor search and entries with no competition group.** Lower-case or partial names still match. Venue bans and life bans (which come from cases with no Divisions-tab division) appear under **every** filter chip, never hidden. Pinned in Task 5.
3. **A case row whose Submission ID no longer matches its Case ID** (Form responses rows were reordered). The write is refused and nothing changes. Pinned in Task 7.
4. **All 40 suspension slots full.** A clear `no_slots` error, and the case outcome is not half-saved. Pinned in Task 7.
5. **Half-filled suspension rows** (blank weeks or blank hearing date). No crash: the status is `incomplete`, the row is left off the supervisor list and is flagged on the Suspensions screen. Pinned in Tasks 2 and 4.

---

## File Structure

```
package.json, tsconfig.json, vitest.config.ts, .gitignore
shared/types.ts                 DTOs + enums shared by backend and web
backend/
  appsscript.json               Apps Script manifest
  build.mjs                     esbuild → backend/dist/Code.js (+ copies manifest)
  src/columns.ts                tab names, row ranges, column indexes
  src/port.ts                   SheetPort interface + Cell types
  src/fakePort.ts               in-memory SheetPort for tests
  src/appsScriptPort.ts         SpreadsheetApp implementation (not unit-tested)
  src/dates.ts                  date helpers
  src/suspension.ts             calendar-week suspension calculation
  src/charges.ts                charge parsing + max penalty
  src/model.ts                  read tabs → typed records
  src/views.ts                  board / archive / case / suspensions views
  src/supervisor.ts             supervisor view (privacy-filtered)
  src/auth.ts                   ID-token verification + user lookup
  src/writes.ts                 saveCase, saveSuspension, removeSuspension, change log
  src/users.ts                  user management
  src/router.ts                 action dispatch + role checks
  src/main.ts                   global doPost(e)
  test/*.test.ts                one test file per src module
web/
  index.html, vite.config.ts
  src/config.ts, src/api.ts, src/auth.ts, src/App.tsx, src/styles.css
  src/screens/SignIn.tsx, Board.tsx, Archive.tsx, Suspensions.tsx,
             SuspensionForm.tsx, CasePage.tsx, Supervisor.tsx, Users.tsx
  test/*.test.tsx
.github/workflows/pages.yml
docs/SETUP.md
```

---

### Task 1: Project scaffold and shared types

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `shared/types.ts`, `backend/src/columns.ts`, `backend/src/port.ts`, `backend/src/fakePort.ts`, `backend/test/fakePort.test.ts`

**Interfaces:**
- Produces, in `backend/src/port.ts`:
  ```ts
  export type DateCell = { date: string };            // YYYY-MM-DD
  export type Cell = string | number | boolean | null | DateCell;
  export interface SheetPort {
    readValues(tab: TabName): Cell[][];                // whole sheet from A1; row 1 = index 0
    writeCells(tab: TabName, row: number, col: number, values: Cell[][]): void; // 1-based
    appendRow(tab: TabName, values: Cell[]): void;
    validationList(tab: TabName, a1: string): string[];
    today(): string;                                   // YYYY-MM-DD in sheet time zone
    nowIso(): string;                                  // full ISO timestamp
  }
  export const isDateCell: (c: Cell) => c is DateCell;
  ```
- Produces, in `backend/src/columns.ts`: `TabName` (`'Form responses' | 'Tribunal Cases' | 'All Suspensions' | 'Offence Guide' | 'Divisions' | 'Users' | 'Change Log'`) and the constants below (0-based column indexes, 1-based rows).
  - `TC`: `{FIRST_ROW:6, LAST_ROW:505, caseId:0, submissionId:1, received:2, reportedPerson:3, teamDivision:4, charges:5, reportedBy:6, ban:7, status:8, hearing:9, outcome:10, penalty:11, suspStatus:12, notes:13}`
  - `FR`: `{FIRST_ROW:2, name:0, age:1, team:2, role:3, division:5, venue:7, reporterName:8, reporterRole:10, reporterEmail:11, date:12, w1Name:13, w1Role:15, w2Name:16, w2Role:18, chargesNonOfficial:19, chargesOfficial:20, chargesOther:21, account:22, submissionId:25}`
  - `AS`: `{FIRST_ROW:6, LAST_ROW:45, name:1, playerNumber:2, role:3, team:4, division:5, charge:8, weeks:9, hearing:10, backdate:11, caseId:20}`
  - `OG`: `{FIRST_ROW:2, name:0, group:1, maxNonOfficial:2, maxOfficial:3}`
  - `DIV`: `{FIRST_ROW:2, division:0, calendar:1}`
  - `USERS`: `{FIRST_ROW:2, email:0, name:1, role:2, active:3, addedBy:4, addedOn:5}`
  - `LOG`: `{FIRST_ROW:2, timestamp:0, email:1, caseId:2, tab:3, field:4, oldValue:5, newValue:6}`
  - `WRITABLE: Record<TabName, number[]>`, listing the writable columns from Global Constraints.
- Produces, in `backend/src/fakePort.ts`: `class FakePort implements SheetPort`, with `constructor(tabs: Partial<Record<TabName, Cell[][]>>, today: string, validation?: Record<string, string[]>)` and public `writes: {tab, row, col, values}[]`. `writeCells` **throws** `Error('formula cell')` if any target column isn't in `WRITABLE[tab]`, or if it's All Suspensions outside rows 6–45.
- Produces, in `shared/types.ts`: `Role = 'Admin'|'Tribunal'|'Supervisor'` and `ApiResponse<T> = {ok:true,data:T} | {ok:false,error:{code:ErrorCode,message:string}}`, where `ErrorCode = 'unauthenticated'|'forbidden'|'conflict'|'validation'|'not_found'|'no_slots'|'confirm_needed'`. Later tasks add their DTOs to this file.

- [ ] **Step 1:** `git init`. Create `package.json` with devDependencies `typescript vitest esbuild @google/clasp preact vite @preact/preset-vite @testing-library/preact jsdom`, and scripts:
  - `"test": "vitest run"`
  - `"build:backend": "node backend/build.mjs"`
  - `"build:web": "vite build web"`
  - `"push": "npm run build:backend && clasp push"`

  `.gitignore`: `node_modules`, `backend/dist`, `web/dist`, `.superpowers`, `.clasp.json`, `*.xlsx`. `vitest.config.ts`: `environment: 'node'`, with `environmentMatchGlobs: [['web/**','jsdom']]`.
- [ ] **Step 2: Write the failing tests** in `backend/test/fakePort.test.ts`:
  - `writeCells('Tribunal Cases', 6, 9, [['Complete']])` is recorded (col 9 is 1-based I).
  - `writeCells('Tribunal Cases', 6, 1, [['x']])` throws `formula cell`.
  - `writeCells('All Suspensions', 46, 2, [['x']])` throws.
  - `readValues` returns the seeded rows.
- [ ] **Step 3:** Run `npx vitest run backend/test/fakePort.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 4:** Implement `port.ts`, `columns.ts`, `fakePort.ts` and `shared/types.ts`. Remember `WRITABLE` uses 1-based columns: TC `[8,9,10,11,14]`; AS `[2,3,4,5,6,9,10,11,12,21]`; Users `[1..6]`; Change Log `[1..7]`.
- [ ] **Step 5:** Run `npm test`. Expected: PASS.
- [ ] **Step 6:** Commit: `git add -A && git commit -m "chore: scaffold project, sheet port and column map"`

---

### Task 2: Dates and suspension calculation

**Files:**
- Create: `backend/src/dates.ts`, `backend/src/suspension.ts`, `backend/test/dates.test.ts`, `backend/test/suspension.test.ts`

**Interfaces:**
- Produces, in `dates.ts`:
  - `addDays(iso: string, n: number): string`
  - `daysBetween(a: string, b: string): number` (b − a, UTC arithmetic on date-only values)
  - `isoDateInZone(instant: Date, tz: string): string`
  - `weekRange(today: string): {mon: string, sun: string}`
  - `parseJotformDate(c: Cell): string | null`
  - `cellToIso(c: Cell): string | null`
- Produces, in `suspension.ts`:
  ```ts
  export interface SuspensionInput { weeks: number|null; hearingDate: string|null; backdatedTo: string|null }
  export type SuspensionState = 'served'|'in_progress'|'not_yet'|'incomplete';
  export interface SuspensionCalc { state: SuspensionState; start: string|null; lastDay: string|null;
    returnDate: string|null; served: number; remaining: number; backdateCredit: number|null; label: string }
  export function computeSuspension(s: SuspensionInput, today: string): SuspensionCalc
  ```
  Labels: `Served`, `In progress (x of y weeks)`, `Not yet served (n weeks to go)`, `Incomplete: missing weeks or hearing date`.

- [ ] **Step 1: Write the failing tests.** These values come from the real sheet with today = `2026-12-07`:
  - weeks 40, hearing `2026-11-26` → `in_progress`, served 1, remaining 39, lastDay `2027-09-01`, returnDate `2027-09-02`.
  - weeks 1, hearing `2026-11-05`, backdate `2026-10-28` → start `2026-10-28`, lastDay `2026-11-03`, `served`, backdateCredit 1.
  - weeks 2, hearing `2026-11-25` → `in_progress`, served 1, lastDay `2026-12-08`.
  - weeks 4, hearing `2026-12-02` → `not_yet`, remaining 4, lastDay `2026-12-29`.
  - weeks null, or hearing null → `incomplete`, served 0.
  - `isoDateInZone(new Date('2026-12-07T13:30:00Z'), 'Australia/Melbourne')` → `2026-12-08`, and `new Date('2026-12-07T12:30:00Z')` → `2026-12-07`.
  - `parseJotformDate('06-21-2026')` → `2026-06-21`; `parseJotformDate({date:'2026-05-07'})` → `2026-07-05` (swap); `parseJotformDate('')` → null.
  - `weekRange('2026-12-10')` → `{mon:'2026-12-07', sun:'2026-12-13'}`.
- [ ] **Step 2:** Run `npx vitest run backend/test/suspension.test.ts backend/test/dates.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement both modules. `isoDateInZone` uses `Intl.DateTimeFormat('en-CA', {timeZone: tz})`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -am "feat: date helpers and calendar-week suspension calculation"`

---

### Task 3: Read the sheet into records

**Files:**
- Create: `backend/src/charges.ts`, `backend/src/model.ts`, `backend/test/fixtures.ts`, `backend/test/charges.test.ts`, `backend/test/model.test.ts`

**Interfaces:**
- Consumes: `SheetPort`, column constants, `parseJotformDate`, `cellToIso`.
- Produces, in `shared/types.ts`:
  ```ts
  export interface Charge { name: string; againstOfficial: boolean; max: string }   // max e.g. "104", "LIFE", "n/a", "19*"
  export interface CaseRecord { row: number; caseId: string; submissionId: string; received: string|null;
    name: string; role: string; under18: boolean; team: string; section: string; venue: string;
    reportedBy: string; witnesses: string[]; charges: Charge[]; account: string;
    ban: boolean; status: string; hearingDate: string|null; outcome: string; notes: string }
  export interface SuspensionRecord { row: number; name: string; playerNumber: string; role: string; team: string;
    division: string; charge: string; weeks: number|null; hearingDate: string|null; backdatedTo: string|null; caseId: string }
  export interface OffenceRule { name: string; group: string; maxNonOfficial: string; maxOfficial: string }
  ```
- Produces, in `charges.ts`:
  - `parseCharges(nonOfficial: string, official: string, other: string, guide: OffenceRule[]): Charge[]`. Split each on newlines and strip ` (n)`. Look up the guide case-insensitively and use `maxOfficial` for official and other-when-official-nonempty, otherwise `maxNonOfficial`. Fall back to the bracket number when there's no guide match.
  - `highestMax(charges: Charge[]): {weeks: number|null, life: boolean}` (`LIFE` → life true; `19*` → 19; `n/a` ignored).
  - `mostSerious(charges: Charge[], guide: OffenceRule[]): string`, returning the **guide's** spelling (e.g. `Threatening or putting in fear`).
- Produces, in `model.ts`: `readAll(port: SheetPort): SheetData`, where `SheetData = {cases: CaseRecord[]; suspensions: SuspensionRecord[]; guide: OffenceRule[]; divisions: Record<string,string>; users: UserRecord[]}`.
  - `UserRecord = {row:number; email:string; name:string; role:Role; active:boolean}`; add it to `shared/types.ts`.
  - Cases are joined to Form responses by Submission ID.
  - Rows with a blank Case ID or blank suspension Name are skipped.
- `test/fixtures.ts` exports `makePort(overrides?)`. It's a FakePort seeded with **made-up names** and the real sheet's shapes: 6 cases (statuses blank, Notice Issued, Hearing Date Set, Delayed (Date TBC), Escalated (BV), Complete), one with ban TRUE, one Life Ban, one Charges Dismissed, and suspension rows matching the four Task 2 scenarios. One suspension has no Case ID. The full 19-row Offence Guide is copied from the spec's sheet, along with the 15-row Divisions tab, today `2026-12-07` and three users (one per role).

- [ ] **Step 1: Write the failing tests:**
  - `parseCharges('', 'Offensive Language (20)\nObscene Gesture (20)', 'Unsportsmanlike Behaviour (6)\nBring Basketball into Disrepute (19)', guide)` → 4 charges, all `againstOfficial: true`, maxes `20, 20, 6, 19*`.
  - `highestMax` of `[Threatening (104), Offensive (20)]` → `{weeks:104, life:false}`.
  - `mostSerious` of the same → `Threatening or putting in fear`.
  - `readAll(makePort())`: the case with form B `Under 18` has `under18: true`; witnesses list has 2 names; a blank-name suspension row is skipped; `received` is parsed with the Task 2 rule.
- [ ] **Step 2:** Run `npx vitest run backend/test/charges.test.ts backend/test/model.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `charges.ts` and `model.ts`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -am "feat: read tribunal sheet into typed records"`

---

### Task 4: Admin and tribunal views

**Files:**
- Create: `backend/src/views.ts`, `backend/test/views.test.ts`

**Interfaces:**
- Consumes: `SheetData`, `computeSuspension`, `weekRange`, `highestMax`.
- Produces, in `shared/types.ts`:
  ```ts
  export type BoardColumn = 'New report'|'Notice issued'|'Info requested'|'Hearing set'|'Delayed'|'Escalated';
  export interface CardDTO { caseId: string; name: string; role: string; teamDivision: string; hearingDate: string|null; tags: string[] }
  export interface BoardDTO { counts: {open: number; hearingsThisWeek: number; serving: number; venueBans: number};
    columns: {column: BoardColumn; cards: CardDTO[]}[]; freeSlots: number }
  export interface ArchiveRowDTO { caseId: string; name: string; teamDivision: string; outcome: string; hearingDate: string|null; received: string|null }
  export interface SuspensionDTO extends SuspensionRecord { calc: SuspensionCalc }
  export interface CaseDetailDTO { record: CaseRecord; maxPenalty: {weeks:number|null; life:boolean};
    suggestedCharge: string; suspension: SuspensionDTO|null; history: LogEntryDTO[]; lists: EditorLists }
  export interface LogEntryDTO { timestamp: string; email: string; tab: string; field: string; oldValue: string; newValue: string }
  export interface EditorLists { status: string[]; outcome: string[]; role: string[]; division: string[]; charge: string[] }
  ```
- Produces, in `views.ts`:
  - `buildBoard(d: SheetData, today: string): BoardDTO`
  - `buildArchive(d: SheetData): ArchiveRowDTO[]` (Complete only, newest received first)
  - `buildSuspensions(d: SheetData, today: string): SuspensionDTO[]`
  - `buildCaseDetail(d: SheetData, caseId: string, log: LogEntryDTO[], lists: EditorLists, today: string): CaseDetailDTO`. Throws `Error('not_found')` if the case doesn't exist.
  - `readLog(port: SheetPort, caseId: string): LogEntryDTO[]`, newest first. It returns `[]` when the `Change Log` tab doesn't exist yet. Add a test for that and one for the filtering by Case ID.
- Status → column mapping (spec section 7.2):
  - blank → New report
  - Notice Issued → Notice issued
  - Additional Information Requested → Info requested
  - Hearing Date Set, Alternate Procedure → Hearing set (the latter tagged `Alt. procedure`)
  - Delayed (Date TBC), Rescheduled → Delayed (the latter tagged `Rescheduled`)
  - Escalated (BV), Escalated (BA) → Escalated (tagged `BV` / `BA`)
  - Complete → not on the board
- Tags: `Venue ban` when ban is true; `No hearing date` for Notice issued / Info requested / Hearing set with no date; `U18`.
- `freeSlots` = number of rows 6–45 with a blank Name.

- [ ] **Step 1: Write the failing tests** with `makePort()` and today `2026-12-07`:
  - The board has exactly 6 columns in the order above.
  - The Complete case is absent; counts.open = 5.
  - venueBans counts only ban=true **and** not Complete.
  - A hearing on `2026-12-10` counts in hearingsThisWeek; one on `2026-12-14` doesn't.
  - serving counts `in_progress` + `not_yet` and excludes `incomplete`.
  - `buildSuspensions` marks a weeks-blank row as `incomplete` without throwing.
  - `buildCaseDetail` returns `maxPenalty {weeks:104}` and `suggestedCharge 'Threatening or putting in fear'` for the threatening case, and its linked suspension by Case ID.
  - An unknown caseId throws `not_found`.
- [ ] **Step 2:** Run `npx vitest run backend/test/views.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `views.ts`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -am "feat: board, archive, suspensions and case detail views"`

---

### Task 5: Supervisor view (privacy-filtered)

**Files:**
- Create: `backend/src/supervisor.ts`, `shared/supervisorFilter.ts`, `backend/test/supervisor.test.ts`

**Interfaces:**
- Consumes: `SheetData`, `computeSuspension`.
- Produces, in `shared/types.ts`:
  ```ts
  export type CompetitionGroup = 'Senior (Sun-Thu)'|'Junior Saturday'|'Junior Sunday'|'Junior Tuesday';
  export interface RestrictionDTO { name: string; role: string; team: string; division: string;
    group: CompetitionGroup|null;            // null = show under every chip
    kind: 'suspension'|'venue_ban'|'life_ban'; reason: string;
    served: number|null; weeks: number|null; returnDate: string|null; endsThisWeek: boolean }
  export interface OutcomeDTO { name: string; charge: string; outcome: string; weeks: number|null; state: string }
  export interface SupervisorDTO { restrictions: RestrictionDTO[]; recentOutcomes: OutcomeDTO[] }
  ```
- Produces, in `supervisor.ts`:
  - `buildSupervisorView(d: SheetData, today: string): SupervisorDTO`
  - In `shared/supervisorFilter.ts` (imported by both backend tests and the web app): `filterRestrictions(list: RestrictionDTO[], query: string, group: CompetitionGroup|'All'): RestrictionDTO[]`. The web chips map `Senior`→`Senior (Sun-Thu)`, `Junior Sat`→`Junior Saturday`, `Junior Sun`→`Junior Sunday` and `Junior Tue`→`Junior Tuesday`.
- Rules (spec section 7.4):
  - **Suspensions** in `in_progress` / `not_yet` → `kind 'suspension'`, with the group from the Divisions tab.
  - **Ban** = true and status ≠ Complete → `'venue_ban'`, reason `Venue ban pending hearing on <date>` or `Venue ban pending hearing`, group null.
  - **Outcome `Life Ban`** → `'life_ban'`, reason `Life ban`, group null.
  - `endsThisWeek` = lastDay within `weekRange(today)`.
  - **Recent outcomes:** Complete cases with an outcome other than blank or `Charges Dismissed`. Sort by hearing date, falling back to received, newest first. Take 20.

- [ ] **Step 1: Write the failing tests:**
  - **Privacy:** `JSON.stringify(buildSupervisorView(...))` contains none of the fixture's incident account text, reporter names, witness names, reporter emails or notes text, and none of the names on pending cases with no ban.
  - The Charges Dismissed case's name is absent.
  - The venue-ban case appears with `group: null`.
  - `filterRestrictions(list, 'dan cos', 'Senior (Sun-Thu)')` still returns a group-null venue-ban entry for a matching name, and matches case-insensitively on name or team, with whitespace trimmed.
  - The weeks-blank suspension is absent.
  - A suspension with lastDay `2026-12-08` has `endsThisWeek: true`.
- [ ] **Step 2:** Run `npx vitest run backend/test/supervisor.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -am "feat: privacy-filtered supervisor view"`

---

### Task 6: Auth, router and Apps Script entry point

**Files:**
- Create: `backend/src/auth.ts`, `backend/src/router.ts`, `backend/src/main.ts`, `backend/src/appsScriptPort.ts`, `backend/appsscript.json`, `backend/build.mjs`, `backend/test/auth.test.ts`, `backend/test/router.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces, in `auth.ts`:
  ```ts
  export type TokenInfoFetcher = (idToken: string) => Record<string, string> | null;  // tokeninfo JSON or null on HTTP error
  export function verifyIdToken(idToken: string, clientId: string, fetchInfo: TokenInfoFetcher, nowSec: number): string | null // email
  export function findActiveUser(users: UserRecord[], email: string): UserRecord | null
  ```
  Accept only when `aud === clientId`, `email_verified === 'true'` and `Number(exp) > nowSec`.
- Produces, in `router.ts`:
  ```ts
  export interface RouterDeps { port: SheetPort; clientId: string; fetchInfo: TokenInfoFetcher; nowSec: number;
    withLock<T>(fn: () => T): T }
  export function handle(body: string, deps: RouterDeps): ApiResponse<unknown>
  ```
- Actions and allowed roles:

  | Action | Roles |
  |---|---|
  | `me` | all |
  | `supervisor` | all |
  | `board`, `archive`, `case`, `suspensions`, `saveCase`, `saveSuspension`, `removeSuspension` | Admin, Tribunal |
  | `users`, `saveUser` | Admin |

  Write actions run inside `deps.withLock`. Errors thrown as `ApiError(code, message)` map to `{ok:false}`. Unknown action → `validation`.
- What the read actions return:
  - `suspensions` → `{rows: buildSuspensions(...), freeSlots}`.
  - `case` builds `EditorLists` from `port.validationList`:
    - status = `'Tribunal Cases'!I6`
    - outcome = `'Tribunal Cases'!K6`
    - role = `'All Suspensions'!D6`
    - division = `'All Suspensions'!F6`
    - charge = `'All Suspensions'!I6`

    It passes `readLog(port, caseId)` as history.
  - `me` → `{email, name, role}`.
- `main.ts`: `globalThis.doPost = (e) => ContentService.createTextOutput(JSON.stringify(handle(e.postData.contents, realDeps()))).setMimeType(JSON)`.
  - `realDeps` uses `AppsScriptPort`, `PropertiesService.getScriptProperties().getProperty('GOOGLE_CLIENT_ID')`, `UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token='+t, {muteHttpExceptions:true})` and `LockService.getScriptLock()` (waitLock 10000).
  - `AppsScriptPort` turns `Date` values into `{date}` using `Utilities.formatDate(d, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd')` and back on write. `validationList` reads `getDataValidation().getCriteriaValues()[0]`. `appendRow` creates the `Users` / `Change Log` tab with its header row if missing.
- `appsscript.json`: `timeZone "Australia/Melbourne"`, `runtimeVersion "V8"`, `webapp {executeAs: "USER_DEPLOYING", access: "ANYONE_ANONYMOUS"}`, oauthScopes `spreadsheets.currentonly` and `script.external_request`.
- `build.mjs`: esbuild bundles `backend/src/main.ts` (format `iife`, target `es2019`) to `backend/dist/Code.js` and copies the manifest. Add a footer `function doPost(e){return globalThis.doPost(e)}` so Apps Script sees a top-level function.

- [ ] **Step 1: Write the failing tests:**
  - `verifyIdToken` rejects a wrong aud, an expired token, `email_verified 'false'` and a null fetch, and accepts a valid one, returning the email.
  - `handle` with a bad token → `unauthenticated`.
  - Valid token for an unknown or inactive email → `unauthenticated`, with no data in the response.
  - Supervisor calling `board` → `forbidden`; supervisor calling `supervisor` → ok.
  - Tribunal calling `users` → `forbidden`.
  - The email lookup is case-insensitive (`Ann@X.com` matches `ann@x.com`).
- [ ] **Step 2:** Run `npx vitest run backend/test/auth.test.ts backend/test/router.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `auth.ts` and `router.ts`. Wire the read actions to Tasks 4–5. Wire the write actions to stubs that throw `ApiError('validation','not implemented')`; Tasks 7–8 replace them.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Implement `main.ts`, `appsScriptPort.ts`, `appsscript.json` and `build.mjs`. Run `npm run build:backend`. Expected: `backend/dist/Code.js` exists and `grep -c "function doPost" backend/dist/Code.js` prints `1` or more.
- [ ] **Step 6:** Commit: `git commit -am "feat: token auth, role router and Apps Script entry"`

---

### Task 7: Saving a case (and its linked suspension)

**Files:**
- Create: `backend/src/writes.ts`, `backend/test/writes.case.test.ts`
- Modify: `backend/src/router.ts` (wire `saveCase`)

**Interfaces:**
- Produces, in `shared/types.ts`:
  ```ts
  export interface CaseEditable { ban: boolean; status: string; hearingDate: string|null; outcome: string; notes: string;
    weeks: number|null; backdatedTo: string|null; charge: string; playerNumber: string; division?: string }
  export interface SaveCaseRequest { caseId: string; submissionId: string; base: CaseEditable; changes: CaseEditable;
    confirmOverMax?: boolean; confirmRemoveSuspension?: boolean }
  ```
- Produces, in `writes.ts`:
  - `saveCase(port: SheetPort, user: UserRecord, req: SaveCaseRequest): CaseDetailDTO`
  - `appendLog(port, user, caseId, tab, field, oldValue, newValue): void`
  - `firstFreeSlot(d: SheetData): number | null`
  - `currentEditable(d: SheetData, caseId: string): CaseEditable`
- Rules, applied in order. Any thrown error means nothing has been written yet.
  1. Re-read the sheet. Find the TC row where Case ID **and** Submission ID both match, or throw `conflict` ("This case's row no longer matches its report. Ask an admin to check the sheet.").
  2. If `currentEditable` differs from `req.base` in any field → `conflict` ("Someone else updated this case. Reload to see their changes.").
  3. If outcome `Suspension` and `weeks` > 0: a hearing date is required (`validation`). If weeks > `highestMax.weeks` and not life and no `confirmOverMax` → `confirm_needed`. If there's no linked row and `firstFreeSlot` is null → `no_slots`.
  4. If the outcome changes away from `Suspension` while a linked row exists and there's no `confirmRemoveSuspension` → `confirm_needed`.
  5. Write the changed TC cells (H ban, I status, J hearing, K outcome, N notes).
  6. Create, update or clear the linked All Suspensions row:
     - Create fills B name, C playerNumber, D role, E team, F division, I charge, J weeks, K hearing, L backdate, U caseId.
     - F division comes from `changes.division`. If it's missing or not in `lists.division` → `validation` ("Choose a division for the suspension").
     - Clear writes `null` to all those columns.
  7. Append one Change Log row per changed field. Return the fresh `CaseDetailDTO`.

- [ ] **Step 1: Write the failing tests** using FakePort:
  - Status change writes only column 9 of the right row and logs one entry with the old and new value.
  - A mismatched Submission ID → `conflict` and `port.writes` is empty (**Review Focus 3**).
  - A stale base → `conflict`, nothing written.
  - Suspension 8 weeks with no hearing date → `validation`.
  - 120 weeks on a 104-max case → `confirm_needed`; with `confirmOverMax` it saves.
  - Suspension outcome on a case with no linked row writes the first blank row in 6–45 with U = caseId.
  - With all 40 slots filled → `no_slots` and `port.writes` is empty (**Review Focus 4**).
  - Outcome changed from Suspension to Time Served → `confirm_needed`; with confirmation, the linked row's input columns are written `null`.
  - No write ever touches a formula column (FakePort would throw).
- [ ] **Step 2:** Run `npx vitest run backend/test/writes.case.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement and wire `saveCase` in the router.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -am "feat: save case with linked suspension and change log"`

---

### Task 8: Standalone suspensions and user management

**Files:**
- Create: `backend/src/users.ts`, `backend/test/writes.suspension.test.ts`, `backend/test/users.test.ts`
- Modify: `backend/src/writes.ts`, `backend/src/router.ts`

**Interfaces:**
- Produces, in `shared/types.ts`:
  ```ts
  export interface SuspensionInputDTO { name: string; playerNumber: string; role: string; team: string; division: string;
    charge: string; weeks: number|null; hearingDate: string|null; backdatedTo: string|null; caseId: string }
  export interface SaveSuspensionRequest { row?: number; base?: SuspensionInputDTO; values: SuspensionInputDTO }
  export interface RemoveSuspensionRequest { row: number; base: SuspensionInputDTO }
  export interface SaveUserRequest { email: string; name: string; role: Role; active: boolean }
  ```
- Produces:
  - `saveSuspension(port, user, req): SuspensionDTO`
  - `removeSuspension(port, user, req): void`
  - `listUsers(d: SheetData): UserRecord[]`
  - `saveUser(port, actor: UserRecord, req: SaveUserRequest): UserRecord`
- Rules:
  - **New suspension** (no `row`): requires name, role, division, charge, weeks ≥ 1 and hearing date (`validation`). It goes in the first free slot (`no_slots`). A non-empty `caseId` must exist and must not already have a linked row (`validation`).
  - **Edit or remove:** `base` must equal the row's current values (`conflict`).
  - **Users:** new emails are stored lower-case and trimmed, with Added by / Added on filled. An admin can't deactivate or demote themselves, and the last active Admin can't be deactivated or demoted (`validation`). Rows are never deleted.
  - Each change appends to the Change Log. Case ID is blank for unlinked suspensions; user changes log Tab `Users`.

- [ ] **Step 1: Write the failing tests** covering each rule above, one test per rule. Also: removing a suspension writes `null` to its input columns only.
- [ ] **Step 2:** Run `npx vitest run backend/test/writes.suspension.test.ts backend/test/users.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement and wire the router actions.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -am "feat: standalone suspensions and user management"`

---

### Task 9: Web shell: config, sign-in, API client, routing

**Files:**
- Create: `web/index.html`, `web/vite.config.ts`, `web/src/config.ts`, `web/src/api.ts`, `web/src/auth.ts`, `web/src/App.tsx`, `web/src/styles.css`, `web/src/screens/SignIn.tsx`, `web/test/api.test.ts`, `web/test/App.test.tsx`

**Interfaces:**
- Produces:
  - `config.ts`: `SCRIPT_URL = import.meta.env.VITE_SCRIPT_URL` and `GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID`.
  - `api.ts`: `call<T>(action: string, payload?: unknown): Promise<T>`. It POSTs `JSON.stringify({token, action, payload})` with `Content-Type: text/plain;charset=utf-8` and `redirect: 'follow'`. On `{ok:false}` it throws `ApiError(code, message)`. On `unauthenticated` it calls `auth.signOut()` first.
  - `auth.ts`: `initAuth(onToken: (t: string|null) => void): void` (loads `https://accounts.google.com/gsi/client`, renders the button, uses `auto_select: true` so tokens renew quietly), plus `getToken(): string|null` and `signOut(): void`. The token is held in memory only, never in localStorage or the URL.
  - `App.tsx`: hash routes:
    - `#/` → Board
    - `#/archive`, `#/suspensions`, `#/case/:id`
    - `#/supervisor`
    - `#/users` (Admin only)

    A Supervisor is always sent to `#/supervisor`. The top bar shows the name, role and Sign out.
  - `vite.config.ts`: `base: './'`, `root: 'web'`, Preact preset.
- `SignIn.tsx` copy: heading `WBA Tribunal`, plus the Google button. When `me` fails as unauthenticated: `You don't have access. Ask a tribunal admin to add you.`

- [ ] **Step 1: Write the failing tests:**
  - `call('me')` sends the token in the body (assert the fetch mock's URL has no `token` and its body does).
  - An `{ok:false, error:{code:'unauthenticated'}}` response clears the token.
  - App rendered with a mocked `me` returning Supervisor navigates to `#/supervisor` even when started at `#/`.
  - Tribunal at `#/users` is redirected to `#/`.
- [ ] **Step 2:** Run `npx vitest run web/test`. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run the same command. Expected: PASS. Run `npm run build:web`. Expected: `web/dist/index.html` exists.
- [ ] **Step 5:** Commit: `git commit -am "feat: web shell with Google sign-in and role routing"`

---

### Task 10: Board, Archive and Suspensions screens

**Files:**
- Create: `web/src/screens/Board.tsx`, `Archive.tsx`, `Suspensions.tsx`, `SuspensionForm.tsx`, `web/test/Board.test.tsx`, `web/test/Suspensions.test.tsx`

**Interfaces:**
- Consumes: `call('board')` → `BoardDTO`, `call('archive')`, `call('suspensions')` → `{rows: SuspensionDTO[], freeSlots: number}`, `call('saveSuspension', SaveSuspensionRequest)`, `call('removeSuspension', RemoveSuspensionRequest)`.
- Layout follows mockup `.superpowers/brainstorm/40376-1796632565/content/dashboard.html`, option A:
  - four headline tiles: `Open cases`, `Hearings this week`, `Serving suspensions`, `Venue bans in force`;
  - six columns with counts in the header;
  - cards show Case ID · name, role · team/division and tag pills (`Venue ban` red, the others amber). Clicking a card goes to `#/case/<id>`.
- Navigation tabs: Board · Archive · Suspensions · Supervisor view · Users (Admin only).
- When `freeSlots < 5`, a banner on Board and Suspensions reads: `Only <n> suspension slots left in the sheet. Ask the sheet owner to add more (see SETUP.md).`
- Suspensions screen:
  - a table with Name, Role, Team, Division, Charge, Weeks, Served, Return date, Status and Case;
  - `incomplete` rows show an amber `Incomplete` pill;
  - an `Add suspension` button opens `SuspensionForm`, and clicking a row opens it to edit, with a `Remove` button behind a confirm.
- Archive: a search box (name, team, Case ID) and outcome filter over `ArchiveRowDTO[]`.

- [ ] **Step 1: Write the failing tests** with mocked `call`:
  - Board renders 6 column headers in order and a card with the `Venue ban` tag.
  - Clicking a card sets `location.hash` to `#/case/TC-026`.
  - The slot banner shows at `freeSlots: 3` and not at 10.
  - SuspensionForm submit with blank weeks shows the server's `validation` message inline.
  - The Remove button asks for confirmation before calling `removeSuspension`.
- [ ] **Step 2:** Run `npx vitest run web/test/Board.test.tsx web/test/Suspensions.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement the screens.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -am "feat: board, archive and suspensions screens"`

---

### Task 11: Case page with the always-open editor

**Files:**
- Create: `web/src/screens/CasePage.tsx`, `web/test/CasePage.test.tsx`

**Interfaces:**
- Consumes: `call('case', {caseId})` → `CaseDetailDTO`, and `call('saveCase', SaveCaseRequest)` → `CaseDetailDTO`.
- Layout follows mockup `case-page.html`, option A.
  - **Header:** name, role · team · section, a red `Venue ban in force` tag, and the progress bar `Report received → Notice issued → Hearing set → Outcome → Suspension`. The last step shows only when the outcome is Suspension.
  - **Left column (read-only):** received, reported by, witnesses, venue, charges with `max N wks` (or `LIFE`), and the incident account collapsed to 3 lines with `Show full`.
  - **Right column (editor):** Status (`lists.status`), Hearing date, `Venue ban pending outcome` checkbox, Outcome (`lists.outcome`), and Notes.
    - When the outcome is Suspension it also shows Penalty (weeks) with the hint `Max for these charges: N weeks`, Backdated to, Charge (prefilled `suggestedCharge`, select from `lists.charge`), Player number, and Division (select from `lists.division`, required when blank).
    - Then a `Save changes` button.
  - **History panel:** the `history` entries, newest first.
- Save sends `base` (the editable values as loaded) and `changes`.
  - On `confirm_needed`, show a dialog with the server message and resend with `confirmOverMax` or `confirmRemoveSuspension` set.
  - On `conflict`, show the message and a `Reload` button.
  - After an outcome is set, show the prompt `Mark this case Complete too?` (Yes sets status Complete in the same save).

- [ ] **Step 1: Write the failing tests:**
  - Save sends `base` equal to the loaded values even after the fields are edited.
  - A `confirm_needed` response shows a dialog, and confirming resends with `confirmOverMax: true`.
  - A `conflict` response shows `Someone else updated this case. Reload to see their changes.` and a Reload button.
  - The Penalty field is hidden unless the outcome is Suspension.
- [ ] **Step 2:** Run `npx vitest run web/test/CasePage.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -am "feat: case page with always-open editor"`

---

### Task 12: Supervisor and Users screens

**Files:**
- Create: `web/src/screens/Supervisor.tsx`, `web/src/screens/Users.tsx`, `web/test/Supervisor.test.tsx`, `web/test/Users.test.tsx`

**Interfaces:**
- Consumes: `call('supervisor')` → `SupervisorDTO`, `filterRestrictions` from `shared/supervisorFilter.ts`, `call('users')` → `UserRecord[]` and `call('saveUser', SaveUserRequest)`.
- The supervisor layout follows mockup `supervisor-view.html`, option A, and is built for phones first (max-width 480px column):
  - a search box (`Search name or team`);
  - chips: `Senior`, `Junior Sat`, `Junior Sun`, `Junior Tue`, `All` (default `All`);
  - a `Can't take part · N` list where each card shows name, role · team · division and the reason line. Suspensions show `Suspended · x of y weeks · back <date>`; `endsThisWeek` cards have a blue border with `Last week · clear from <returnDate>`.
  - then `Recent outcomes`.
- When the search text is non-empty and the filtered list is empty, the screen shows exactly `Not found in tribunal records`.
- Users screen (Admin): a table with Email, Name, Role and Active, an `Add person` form (email, name, role), a role select and an active toggle per row. Server `validation` messages are shown inline.

- [ ] **Step 1: Write the failing tests:**
  - Typing `zzz` shows `Not found in tribunal records`, and the page text never contains `no restrictions` (case-insensitive).
  - A group-null venue ban stays visible when the `Junior Sat` chip is selected.
  - An `endsThisWeek` card shows `Last week`.
  - Users: adding a person calls `saveUser` with the lower-cased email; a server `validation` error is displayed.
- [ ] **Step 2:** Run `npx vitest run web/test/Supervisor.test.tsx web/test/Users.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `npm test`. Expected: all PASS.
- [ ] **Step 5:** Commit: `git commit -am "feat: supervisor and users screens"`

---

### Task 13: Deployment and setup guide

**Files:**
- Create: `.github/workflows/pages.yml`, `docs/SETUP.md`, `.clasp.json.example`

**Interfaces:**
- Consumes: `npm run build:web`, `npm run push`.
- `pages.yml`:
  - runs on push to `main`;
  - `npm ci`, then `npm test`, then `npm run build:web` with env `VITE_SCRIPT_URL: ${{ vars.VITE_SCRIPT_URL }}` and `VITE_GOOGLE_CLIENT_ID: ${{ vars.VITE_GOOGLE_CLIENT_ID }}`;
  - `actions/upload-pages-artifact` (path `web/dist`), then `actions/deploy-pages`;
  - permissions `pages: write`, `id-token: write`.
- `.clasp.json.example`: `{"scriptId": "<from Apps Script project settings>", "rootDir": "backend/dist"}`.
- `docs/SETUP.md` sections, in this order. Each step is written so a non-developer admin can follow it.
  1. **Check who owns the sheet.** Share menu → Owner. Is it a personal Gmail or a club Workspace account? Also check which account Jotform's Google Sheets integration uses (Jotform → Form → Settings → Integrations). If it's a Workspace account, ask the Workspace admin to allow Apps Script web apps with access "Anyone" and an external OAuth consent screen.
  2. **Create the OAuth client.** Google Cloud console → APIs & Services → Credentials → OAuth client ID → Web application. Authorised JavaScript origin: `https://<github-user>.github.io`.
  3. **Deploy the script** from the owner's account. Open the sheet, then Extensions → Apps Script → Project Settings and copy the Script ID into `.clasp.json`. Run `npx clasp login` and `npm run push`. Script Properties: `GOOGLE_CLIENT_ID`. Deploy → New deployment → Web app, Execute as **Me**, Who has access **Anyone**. Copy the URL.
  4. **Add the first admin.** Create the `Users` tab with the header `Email | Name | Role | Active | Added by | Added on` and a row for the first admin (Role `Admin`, Active `TRUE`).
  5. **Turn on GitHub Pages.** Repo Settings → Pages → Source: GitHub Actions. Settings → Variables: `VITE_SCRIPT_URL` and `VITE_GOOGLE_CLIENT_ID`. Push to `main`.
  6. **Rules for the sheet once live.** Don't edit, sort, insert or delete rows in Form responses or Tribunal Cases; all edits go through the app. Proposed: tighten sharing to the owner plus a backup admin, keeping the Jotform account's access.
  7. **Adding suspension slots past row 45.** Copy row 45 down, then widen every `6:45` / `$6:$45` range in Active Suspensions, Tribunal Cases L/M and All Suspensions H2:L2. Then update `AS.LAST_ROW` in `backend/src/columns.ts` and redeploy.
  8. **Updating the script after code changes.** Run `npm run push`, then Deploy → Manage deployments → Edit → New version. The URL stays the same.

- [ ] **Step 1:** Write `pages.yml` and `.clasp.json.example`. Run `npx --yes @action-validator/cli .github/workflows/pages.yml` (or check the YAML parses with `node -e "require('yaml')"` if that's unavailable). Expected: no errors.
- [ ] **Step 2:** Write `docs/SETUP.md` with the eight sections above.
- [ ] **Step 3:** Run `npm test && npm run build:backend && npm run build:web`. Expected: all pass and both `dist` folders exist.
- [ ] **Step 4: Manual smoke test** against a **copy** of the live sheet (File → Make a copy), never the live one:
  - Deploy the script to the copy.
  - Run `npx vite web` locally with `VITE_SCRIPT_URL` pointed at that deployment, and add `http://localhost:5173` as an authorised origin.
  - Sign in as an Admin, change a status, record a suspension and confirm the row appears in All Suspensions with its formulas intact.
  - Sign in as a Supervisor and confirm only the supervisor view loads.
- [ ] **Step 5:** Commit: `git commit -am "chore: GitHub Pages deploy workflow and setup guide"`
