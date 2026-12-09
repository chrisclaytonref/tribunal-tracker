# Active Penalties, Board Venue Bans and Playing-Night Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show venue bans on every board card, replace Archive and Suspensions with one date-filtered Active penalties screen (including good behaviour bonds via a new Penalty Ends column), and let supervisors filter by playing night.

**Architecture:** The Apps Script backend (`backend/src`, run through `handle()` in `router.ts` over a `SheetPort`) gains two sheet inputs: Tribunal Cases column O "Penalty Ends", and a "Senior Teams" tab. It also gains one new read action, `penalties`, which replaces `archive` and `suspensions`. The Preact web app (`web/src`) gets a `Penalties` screen that filters by date in the browser using a shared helper. The supervisor view's group chips become night chips. The nights are worked out on the server.

**Tech Stack:** TypeScript, Preact 11, Vite 8, Vitest (node project for `backend/test`, jsdom project for `web/test`), Google Apps Script.

**Spec:** `docs/superpowers/specs/2026-12-09-active-penalties-design.md` (builds on `docs/superpowers/specs/2026-12-07-tribunal-tracker-design.md`).

## Global Constraints

- Test data uses made-up names only. Never copy real names from the sheet (it holds minors' details).
- Supervisors never see a Charges Dismissed case in any form, and never see bonds.
- The app writes Tribunal Cases column O only after checking that the row 5 header, trimmed and case-insensitive, equals `Penalty Ends`. Otherwise it refuses with `ApiError('validation', "The Penalty Ends column isn't set up on the sheet. See SETUP.md.")` before any write.
- Outcome names are matched trimmed and case-insensitively: `Good Behaviour Bond`, `Life Ban`, `Charges Dismissed`, `Suspension`.
- Nights are `type Night = 'Sat' | 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu'`. Senior fallback = `['Sun','Mon','Tue','Wed','Thu']`. There is no Friday.
- Dates are `'YYYY-MM-DD'` strings. "Today" is Melbourne today (`port.today()` on the server, `melbourneToday()` in `web/src/format.ts` in the browser).
- User-facing wording is plain English: "Serving week N of M", "Starts 10 Dec 2026", "Bond until 30 Jun 2027", "Life ban", "Interim: until the hearing".
- `npm test`, `npx tsc --noEmit -p .`, `npm run build:web` and `npm run build:demo` all pass at the end of every task.
- Each commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A bond saved without an end date must still be listed (under "Needs details"), never dropped. This is pinned in Task 3.
2. On the live sheet before setup, column O has no "Penalty Ends" header. A save that would write it must be refused with nothing written, not even the other fields. A save that doesn't touch column O must still work. This is pinned in Task 2.
3. Senior team names are typed inconsistently ("Eastside Owls " vs "eastside owls"). Matching must be trimmed and case-insensitive, and an unknown team must show under every Sun–Thu night. This is pinned in Task 6.
4. A from–to range entered backwards (from after to) must behave as if swapped, not show nothing. This is pinned in Task 3 (shared helper).
5. A Charges Dismissed case with the venue-ban box still ticked must not appear on Active penalties or the supervisor view. This is pinned in Task 3.

---

### Task 1: Read Penalty Ends and the Senior Teams tab

**Files:**
- Modify: `backend/src/columns.ts`, `backend/src/model.ts`, `shared/types.ts`, `backend/test/fixtures.ts`
- Test: `backend/test/model.test.ts`

**Interfaces:**
- Produces:
  - `TabName` gains `'Senior Teams'`.
  - `TC.penaltyEnds = 14` and `TC.HEADER_ROW = 5`.
  - `export const ST = { FIRST_ROW: 2, team: 0, nights: 1 } as const`.
  - `CaseRecord.penaltyEnds: string | null`.
  - `export type Night = 'Sat' | 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu'` in `shared/types.ts`.
  - `SheetData.seniorNights: Record<string, Night[]>`, keyed by team name trimmed and lower-cased, holding only teams with at least one valid Sun–Thu night.
  - `SheetData.penaltyEndsReady: boolean`: true when the Tribunal Cases row-5 header at index 14 equals "Penalty Ends" (trimmed, case-insensitive).
  - `export function parseNights(text: string): Night[]` in `model.ts`.
  - The fixture `defaultTabs()` gets a row-5 header row with `'Penalty Ends'` at index 14, plus a `'Senior Teams'` tab: `['Team','Nights']`, `['Eastside Owls','Mon, Wed']`, `['Harbour Eagles','thursday']`, `['Broken Night FC','Fri']`.

- [ ] **Step 1: Write failing tests** in `backend/test/model.test.ts`:
  - `reads Penalty Ends as an ISO date`: set fixture TC-006 row index 14 to `{ date: '2027-06-30' }`, then expect `readAll(...).cases.find(c => c.caseId==='TC-006')!.penaltyEnds` toBe `'2027-06-30'`. Expect the other cases to have `null`.
  - `penaltyEndsReady is true with the header and false without it`: blank the header cell, then expect `false`.
  - `parseNights`: `parseNights('Mon, wed')` → `['Mon','Wed']`; `'thursday'` → `['Thu']`; `'Fri'` → `[]`; `' Sun ,, TUE '` → `['Sun','Tue']`; `'Sat'` → `[]` (seniors don't play Saturday).
  - `seniorNights keys are trimmed and lower-cased`: expect `seniorNights['eastside owls']` toEqual `['Mon','Wed']`, `seniorNights['harbour eagles']` toEqual `['Thu']`, and `'broken night fc' in seniorNights` toBe false.
  - `missing Senior Teams tab gives an empty map`.
- [ ] **Step 2:** Run `npx vitest run backend/test/model.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - `parseNights` accepts 3-letter or full day names, Sun–Thu only, any case, de-duplicated, in Sun→Thu order.
  - `readAll` fills `seniorNights` and `penaltyEndsReady`.
  - `readCases` reads `penaltyEnds` with `cellToIso`.
- [ ] **Step 4:** Run `npm test`. Expected: all PASS. Fix any existing test whose deep-equal on `CaseRecord` or `SheetData` now lacks the new fields.
- [ ] **Step 5: Commit** `feat: read Penalty Ends and Senior Teams from the sheet`.

### Task 2: Save a bond's end date (column O) safely

**Files:**
- Modify: `shared/types.ts`, `backend/src/writes.ts`
- Test: `backend/test/writes.case.test.ts`

**Interfaces:**
- Consumes: `CaseRecord.penaltyEnds` and `SheetData.penaltyEndsReady` from Task 1.
- Produces: `CaseEditable.penaltyEnds?: string | null`. Undefined means the client didn't send it, which means no change.

- [ ] **Step 1: Write failing tests** in `backend/test/writes.case.test.ts`:
  - `writes Penalty Ends for a Good Behaviour Bond and logs it`:
    - Changes: outcome `'Good Behaviour Bond'`, hearingDate `'2026-12-10'`, penaltyEnds `'2027-06-30'`.
    - Expect the Tribunal Cases cell at the case row, column 15, toEqual `{ date: '2027-06-30' }`.
    - Expect a Change Log row with field `'penaltyEnds'`, old `''` and new `'2027-06-30'`.
  - `rejects a bond end on or before the hearing date`: expect `ApiError('validation', 'The bond must end after the hearing date.')`. With no hearing date, it's compared against the received date, using the same message with "received date".
  - `clears Penalty Ends when the outcome changes away from Good Behaviour Bond`: cell set to `null`, and the log keeps the old value.
  - `refuses before any write when the Penalty Ends header is missing` (Review Focus 2):
    - Blank the header.
    - A bond save with penaltyEnds plus a notes change → expect the validation message from Global Constraints. Snapshot the `'Tribunal Cases'` and `'Change Log'` tabs before the save and expect them unchanged after.
    - A notes-only save on a non-bond case still succeeds.
  - `treats a missing penaltyEnds in changes as no change`: send changes without the key, and expect no column-O write.
  - `stale base includes penaltyEnds when the client sends it`: base.penaltyEnds `'2027-01-01'` vs sheet `'2027-06-30'` → `conflict`.
- [ ] **Step 2:** Run `npx vitest run backend/test/writes.case.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement in `saveCase`.**
  - `editableOf` includes `penaltyEnds`.
  - `checkShape` accepts `undefined | null | ISO`.
  - Stale check compares `penaltyEnds` only when `base.penaltyEnds !== undefined`.
  - Target value: if `ch.outcome` is a bond (case-insensitive), use `ch.penaltyEnds ?? cur.penaltyEnds`; otherwise use `null`.
  - A write is needed when the target differs from `cur.penaltyEnds`. Validate it (header ready, end after start) together with the other checks, before the first write.
  - Write `dateCell(target)` at column `TC.penaltyEnds + 1`, and log the field `'penaltyEnds'`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: save a good behaviour bond's end date`.

### Task 3: Penalties view, shared date filter, and router action

**Files:**
- Create: `backend/src/penalties.ts`, `shared/penalties.ts`
- Modify: `shared/types.ts`, `backend/src/router.ts`, `backend/src/views.ts`, `backend/src/suspension.ts`, `web/src/format.ts`
- Test: create `backend/test/penalties.test.ts`; modify `backend/test/router.test.ts`, `backend/test/suspension.test.ts`, `backend/test/views.test.ts`

**Interfaces:**
- Consumes: `linkableCases`, `editorLists`, `buildSuspensions` and `buildBoard(...).freeSlots` from `views.ts`.
- Produces:

```ts
export type PenaltyKind = 'suspension' | 'bond' | 'life_ban' | 'venue_ban';
export interface PenaltyDTO {
  kind: PenaltyKind; name: string; team: string; division: string; charge: string;
  from: string | null; until: string | null; // until null = open-ended; from null only when needsDetails
  status: string; needsDetails: boolean; caseId: string; row: number | null; // All Suspensions row for suspensions
}
export interface PastCaseDTO { caseId: string; name: string; teamDivision: string; status: string; outcome: string; hearingDate: string | null; received: string | null }
export interface PenaltiesDTO {
  penalties: PenaltyDTO[]; suspensions: SuspensionDTO[]; freeSlots: number;
  lists: EditorLists; cases: LinkableCaseDTO[]; pastCases: PastCaseDTO[];
}
// shared/penalties.ts
export function activeBetween(p: PenaltyDTO, from: string, to: string): boolean;
```

  - `buildPenalties(d: SheetData, today: string): PenaltyDTO[]` in `backend/src/penalties.ts`.
  - `buildPastCases(d: SheetData): PastCaseDTO[]` replaces `buildArchive`. It covers all cases, sorted newest received first, then by case ID.
  - Router: add `penalties` (STAFF) returning `PenaltiesDTO`. Remove the `archive` and `suspensions` actions. Keep the `SuspensionsDTO` and `ArchiveRowDTO` types until Task 5 deletes the screens that import them, so `tsc` stays clean.
  - The suspension label changes from `Serving: week N of M` to `Serving week N of M`. `web/src/format.ts` `suspensionStatus` stays and must match it.

- [ ] **Step 1: Write failing tests.**
  - `shared/penalties` (in `backend/test/penalties.test.ts`):
    - `activeBetween` is true for overlap at both edges (inclusive).
    - It's false when the range is entirely before `from` or after `until`.
    - An open-ended `until` is active for any range from `from` onwards.
    - `needsDetails` is always true.
    - A backwards range (`'2026-06-30','2026-04-01'`) behaves the same as `('2026-04-01','2026-06-30')` (Review Focus 4).
  - `buildPenalties`, using the fixture with TODAY `'2026-12-07'`:
    - Each fixture suspension appears with kind `'suspension'`, `row` set, `from = calc.start`, `until = calc.lastDay`, and `status = calc.label`.
    - The blank-weeks suspension has `needsDetails: true`, `from: null` and status `'Details incomplete'`.
    - TC-006 (Life Ban) has kind `'life_ban'`, from its hearing date, `until: null` and status `'Life ban'`.
    - TC-005 (ban ticked, open) has kind `'venue_ban'`, `from` = received, `until` = today, and status `'Interim: until the hearing'`. With a hearing date set, the status is `'Interim: until the hearing on 14 Dec 2026'`.
    - A Good Behaviour Bond with penaltyEnds `'2027-06-30'` has kind `'bond'`, from hearing ?? received, until `'2027-06-30'`, and status `'Bond until 30 Jun 2027'`.
    - A bond with no end date has `needsDetails: true`, `until: null` and status `'Bond, end date missing'` (Review Focus 1).
    - TC-004 (Charges Dismissed) with `ban` forced true appears in no penalty (Review Focus 5).
    - Warning, Time Served and Charges Dismissed outcomes produce no penalty.
    - The division for case-based kinds uses `"Section N"` for a bare number. The charge for a case-based kind is `mostSerious(c.charges, d.guide)`.
  - `router.test.ts`: `penalties` returns all six keys for Tribunal. A Supervisor gets `forbidden`. `archive` and `suspensions` now return `Unknown action`.
  - `suspension.test.ts`: update the two label expectations to `'Serving week 2 of 40'` and `'Serving week 1 of 4'`.
- [ ] **Step 2:** Run `npx vitest run backend`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Sort penalties with `needsDetails` first, then by `from` descending, then by name. Normalise a backwards range inside `activeBetween`.
- [ ] **Step 4:** Run `npm test`. Expected: backend PASS. Web tests for Archive/Suspensions may now fail on the removed actions; that's fine until Task 5 replaces those screens, but `tsc` must stay clean.
- [ ] **Step 5: Commit** `feat: penalties view across suspensions, bonds, life and venue bans`.

### Task 4: Board venue ban line and case-page bond field

**Files:**
- Modify: `shared/types.ts`, `backend/src/views.ts`, `web/src/screens/Board.tsx`, `web/src/screens/CasePage.tsx`, `web/src/styles.css`
- Test: `backend/test/views.test.ts`, `web/test/Board.test.tsx`, `web/test/CasePage.test.tsx`

**Interfaces:**
- Consumes: `CaseRecord.penaltyEnds` and `CaseEditable.penaltyEnds` (Tasks 1–2).
- Produces: `CardDTO.ban: boolean`. The `'Venue ban'` string is no longer in `tags`.

- [ ] **Step 1: Write failing tests.**
  - views: TC-005 has `ban: true` and `tags` toEqual `['BV']`. The Escalated column holds only cases with status `Escalated (BV)` or `Escalated (BA)`; a Hearing Date Set case with the ban ticked stays in Hearing set with `ban: true`.
  - Board: a card with `ban: true` shows text `Venue ban` inside an element with class `ban`, and that element contains an `svg` with `aria-hidden="true"`. No `.tag` has the text `Venue ban`.
  - CasePage:
    - Choosing outcome `Good Behaviour Bond` shows a date input labelled `Bond ends`, with the hint `The bond is active from the hearing date until this date.`
    - Saving sends `changes.penaltyEnds: '2027-06-30'`.
    - The progress steps end with `Bond`.
    - With the bond outcome and no end date, the next hint reads `Next: set when the bond ends`.
    - Switching the outcome to `Warning` sends `penaltyEnds: null`.
    - `base.penaltyEnds` equals the loaded record's value.
- [ ] **Step 2:** Run `npx vitest run backend/test/views.test.ts web/test/Board.test.tsx web/test/CasePage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Use a small inline no-entry SVG (red circle with a white bar) in `.c i.ban` with `color: var(--error-text)`.
- [ ] **Step 4:** Run `npm test`. Expected: these PASS.
- [ ] **Step 5: Commit** `feat: venue ban line on board cards and bond end date on the case page`.

### Task 5: Active penalties screen replaces Archive and Suspensions

**Files:**
- Create: `web/src/screens/Penalties.tsx`, `web/test/Penalties.test.tsx`
- Delete: `web/src/screens/Archive.tsx`, `web/src/screens/Suspensions.tsx`, `web/test/Archive.test.tsx`, `web/test/Suspensions.test.tsx`
- Modify: `web/src/App.tsx`, `web/test/App.test.tsx`, `web/src/styles.css`
- Keep unchanged: `web/src/screens/SuspensionForm.tsx` (props `existing, lists, cases, onClose, onSaved, onReload`)

**Interfaces:**
- Consumes: `PenaltiesDTO` and `activeBetween` (Task 3); `suspensionStatus`, `formatDate` and `melbourneToday` (`web/src/format.ts`); `confirmDiscard` (`web/src/unsaved.ts`).
- Produces: route `#/penalties`. `#/archive` and `#/suspensions` are rewritten to `#/penalties` with `history.replaceState`. NAV becomes Board, Active penalties, Supervisor view, Users.

- [ ] **Step 1: Write failing tests** in `web/test/Penalties.test.tsx`, mocking `call('penalties')`. Port these Suspensions tests to the new screen: add/validation error, edit sends base, Remove confirm, conflict + Reload, linked-case prefill + preview, editor under the clicked row, unsaved prompt when switching rows. Add these new ones:
  - `shows only penalties active today by default`: a suspension Apr–Jun 2026 is hidden and a current one is shown.
  - `brings back a past penalty when the dates cover it`: set inputs labelled `Active from` and `Active to` to `2026-05-01`; the Apr–Jun one shows. The `Today` button resets both.
  - `a backwards range still finds it` (from `2026-06-30`, to `2026-04-01`).
  - `always lists Needs details first, whatever the dates`.
  - `filters by kind`: buttons `All`, `Suspensions`, `Bonds`, `Life bans`, `Venue bans` with `aria-pressed`.
  - `search filters by name, team or case ID`.
  - `clicking a bond or life ban opens its case` (hash `#/case/TC-…`).
  - `past case search is empty until you type, then lists matching cases of any status with links`. The label is `Search all past cases`, and it includes the outcome filter `Outcome`.
  - In `App.test.tsx`: `#/archive` and `#/suspensions` end up on `#/penalties`, and the nav shows `Active penalties`.
- [ ] **Step 2:** Run `npx vitest run web`. Expected: FAIL.
- [ ] **Step 3: Implement** `Penalties.tsx`. Delete `SuspensionsDTO`, `ArchiveRowDTO` and `buildArchive` once nothing imports them.
  - Layout: slot banner, header with Add suspension, date range with Today, kind chips, search, the "Needs details" group, the penalties table (Name, Team, Division, Kind, Charge, Status, Active, Case), then a "Search all past cases" section.
  - Find the suspension to edit as `data.suspensions.find(s => s.row === p.row)`.
  - Delete the old screens and their tests.
- [ ] **Step 4:** Run `npm test`, `npx tsc --noEmit -p .` and `npm run build:web`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Active penalties screen replaces Archive and Suspensions`.

### Task 6: Supervisor playing-night filter

**Files:**
- Modify: `shared/types.ts`, `shared/supervisorFilter.ts`, `backend/src/supervisor.ts`, `web/src/screens/Supervisor.tsx`
- Test: `backend/test/supervisor.test.ts`, `web/test/Supervisor.test.tsx`

**Interfaces:**
- Consumes: `Night` and `SheetData.seniorNights` / `divisions` (Task 1).
- Produces: `RestrictionDTO` drops `group` and gains `nights: Night[]` and `nightKnown: boolean`. `filterRestrictions(list, query, night: Night | 'All')`. `CompetitionGroup` stays (it's used to map divisions). localStorage key `'tribunal-night'`.

- [ ] **Step 1: Write failing tests.**
  - backend:
    - A junior suspension in `Boys U16` has nights `['Sat']` and `nightKnown: true`.
    - `Boys U18` → `['Sun']`. `Girls U18` → `['Tue']`.
    - A `Senior` suspension on team `' eastside OWLS '` → `['Mon','Wed']`, `nightKnown: true` (Review Focus 3).
    - A senior on an unlisted team → `['Sun','Mon','Tue','Wed','Thu']`, `nightKnown: false`.
    - An unknown division, venue bans and life bans → all six nights with `nightKnown: true` (shown everywhere; no note).
    - Update the DTO-keys test.
  - `filterRestrictions`: `'Mon'` keeps people whose nights include Mon. `'All'` keeps everyone. A query ignores the night (searching covers all nights, as now).
  - web:
    - The chips are `Sat`, `Sun`, `Mon`, `Tue`, `Wed`, `Thu`, `All`.
    - Picking `Mon` hides a Saturday junior and keeps a Mon senior.
    - The choice persists after unmount and remount through localStorage.
    - A card with `nightKnown: false` shows `Night not recorded`.
    - While searching with a chip on, it shows `Searching all nights`.
- [ ] **Step 2:** Run `npx vitest run backend/test/supervisor.test.ts web/test/Supervisor.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: supervisor view filters by playing night`.

### Task 7: Demo data, setup guide and final checks

**Files:**
- Modify: `demo/backend.ts`, `docs/SETUP.md`, `backend/src/appsScriptPort.ts` (only if `HEADERS` needs no entry for the new tab — it doesn't; leave it alone unless a test says otherwise)

- [ ] **Step 1: Update the demo data** in `demo/backend.ts`. Use made-up names only, and leave the backend test fixtures unchanged.
  - Untick the ban on TC-005 and tick it on TC-003 (Hearing set).
  - Add the Tribunal Cases row-5 header `Penalty Ends`.
  - Add a `Senior Teams` tab with 3–4 made-up teams on different nights, including one demo senior suspension team.
  - Add two made-up Complete cases with outcome `Good Behaviour Bond`, each with a matching Form responses row: one ending `2027-06-30`, one ending `2026-06-30`.
  - Add one made-up suspension that ran April–June 2026, so the date filter has something to find.
- [ ] **Step 2: Update `docs/SETUP.md`.** Add a step for column O "Penalty Ends" (header in row 5, nothing else in the column), a step for the "Senior Teams" tab (headers, night format, refill each season), and a "Before going live" check for each. Rename the Archive/Suspensions mentions to Active penalties.
- [ ] **Step 3: Verify.** Run `npm test`, `npx tsc --noEmit -p .`, `npm run build:web` and `npm run build:demo`. All must pass. Then click through the demo at localhost:5180 (desktop and 375px):
  - Board: the venue ban appears on the Hearing set card.
  - A bond can be added on a case page.
  - Active penalties: the date filter brings back the April–June suspension and the June bond.
  - Supervisor: the night chips work and the "Night not recorded" note appears.
- [ ] **Step 4: Commit** `chore: demo data and setup steps for active penalties and nights`.
