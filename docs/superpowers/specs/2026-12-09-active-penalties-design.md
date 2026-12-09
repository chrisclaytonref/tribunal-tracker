# Active penalties, venue bans on the board, and playing-night filter: design

Date: 2026-12-09. Builds on `2026-12-07-tribunal-tracker-design.md`; anything not mentioned here stays as that document and the current build have it.

## Why

- **Board:** staff need to see at a glance who is under an interim venue ban, wherever the case sits. The Escalated column should mean only one thing: the matter has gone to Basketball Victoria (BV) or Basketball Australia (BA).
- **Active penalties:** staff care about penalties that are *in force*, not every case ever closed. A penalty that has run its course should drop out of view on its own. It should still be easy to find by looking at the dates when it was in force (e.g. Garry B's April–June suspension shows only when the date filter covers April, May or June). This also has to cover penalties other than suspensions, such as good behaviour bonds.
- **Supervisor view:** supervisors work a particular shift (playing night). They want to see only the people who could turn up that night.

## Goals

1. Board: a venue ban shows as a red "Venue ban" line in the card details, on any card in any column. The Escalated column holds only BV and BA escalations.
2. One **Active penalties** screen replaces both Archive and Suspensions. It lists suspensions, good behaviour bonds, life bans and interim venue bans that are active on a chosen date or date range (default: today). It keeps everything the Suspensions screen did (add, edit, remove suspensions) and adds a search across all past cases, replacing Archive.
3. A good behaviour bond has an end date, recorded in a new **Penalty Ends** column on the Tribunal Cases tab.
4. Supervisor view filters by **playing night**. Junior nights come from the Divisions tab. Senior nights come from a new **Senior Teams** tab.

## Non-goals

- No penalty types beyond those the Outcome list already has (Suspension, Life Ban, Good Behaviour Bond, Time Served, Charges Dismissed, plus Warning in the test data). Warnings, Time Served and Charges Dismissed have no period, so they are never "active". They are found through the past-case search.
- No change to how suspension weeks are worked out.
- No venue filter or user-assigned shifts on the supervisor view.

## Anti-goals (would make this a failure even if it works)

- A supervisor misses someone who can't take part on their night. When in doubt, a person shows under more nights, never fewer.
- A Charges Dismissed case becomes visible to supervisors in any form.
- A suspension with missing details (no weeks or no hearing date) silently disappears from staff view now that the Suspensions list is gone.
- The app writes to a column or tab on the live sheet that isn't set up exactly as expected.

## Sheet changes (made on the test copy first; on the live sheet only with the owner's OK)

1. **Tribunal Cases, column O, header "Penalty Ends"** in row 5 (the header row), date cells from row 6. Columns A–N are unchanged.
   - Before writing column O, the app checks that the row 5 header reads "Penalty Ends" (trimmed, any case). If it doesn't, the save is refused with "The Penalty Ends column isn't set up on the sheet. See SETUP.md." and nothing is written. Reading a missing column yields blank, so nothing breaks before setup.
2. **New tab "Senior Teams"**: row 1 headers "Team", "Nights"; one team per row from row 2.
   - Nights is one or more of Sun, Mon, Tue, Wed, Thu, separated by commas (full day names are accepted too). Someone fills it in once a season. The app only reads it.
   - If the tab is missing, the app behaves as if it were empty.
3. SETUP.md gains both steps, plus a "before going live" check for each.

## Board

- The "Venue ban" tag becomes a red line in the card details, with a small red no-entry icon and the text "Venue ban", shown on any card where the ban box is ticked. Other tags (No hearing date, U18, Alt. procedure, BV, BA, Rescheduled) stay as tags.
- The column rules stay as built: only the statuses "Escalated (BV)" and "Escalated (BA)" go to Escalated. A venue ban never moves a card.
- Test data: the venue ban moves from the escalated case to a Hearing set case. One escalated case stays, without a ban.

## Case page

- When Outcome is **Good Behaviour Bond**, the editor shows a **Bond ends** date field. Its hint reads "The bond is active from the hearing date until this date."
  - Saving writes Penalty Ends and logs the change under the field name "Penalty ends".
  - It must be after the hearing date (or after the received date if there's no hearing date). Otherwise it's a validation error.
  - A blank end date is allowed, but the case then shows under "Needs details" on Active penalties.
- Changing the outcome away from Good Behaviour Bond clears Penalty Ends, the same way a removed suspension is cleared. The old value stays in the Change Log.
- The progress steps for a bond: Report received → Notice issued → Hearing set → Outcome → Bond.
- The "Next:" hint gains "Next: set when the bond ends".

## Active penalties screen (replaces Archive and Suspensions)

**Navigation:** Board · Active penalties · Supervisor view · Users (admin). The old `#/archive` and `#/suspensions` links forward to `#/penalties`.

**What counts as a penalty, and when it is active (inclusive dates):**

| Kind | Source | Active from | Active until |
|---|---|---|---|
| Suspension | All Suspensions row | start (backdated date, else hearing date) | last day (as computed now) |
| Good behaviour bond | Case with outcome Good Behaviour Bond | hearing date (else received date) | Penalty Ends (open-ended if blank) |
| Life ban | Case with outcome Life Ban | hearing date (else received date) | never ends |
| Interim venue ban | Case with the ban ticked that isn't Complete | received date | while the case stays open (shown only when the range includes today) |

Outcome matching is trimmed and case-insensitive, as now. Charges Dismissed cases never appear here as penalties.

**Date filter:**
- "Active on" with a single date, or a from–to range. The default is today (Melbourne).
- A penalty is listed if its active period overlaps the chosen dates.
- A "Today" button resets the filter.

**Other filters:**
- Kind: All · Suspensions · Bonds · Life bans · Venue bans.
- Search by name, team or case ID.

**Needs details:** suspensions marked incomplete, and bonds with no end date, are always listed in a "Needs details" group at the top, whatever the dates. They can't silently disappear.

**Each row shows:**
- Name, team and division.
- Kind, and the charge (for suspensions).
- Status in plain words, as now: "Starts …", "Serving week N of M", "Served", "Bond until 30 Jun 2027", "Life ban", "Interim: until the hearing".
- Active period.
- Case link.

Clicking a suspension opens the existing editor under the row. Clicking any other kind opens its case.

**Add suspension:** the existing form with the linked-case picker, unchanged.

**Search all past cases** replaces Archive. A search box (name, team or case ID) with the Archive's outcome filter lists every case, open or complete, newest first, each linking to its case page. It is empty until you type or pick an outcome, so it doesn't compete with the penalties list.

## Supervisor view: playing night

- The chips become playing nights: **Sat · Sun · Mon · Tue · Wed · Thu · All**. The phone remembers the last choice, because supervisors usually watch the same shift.
- The nights a person plays are worked out on the server and sent as `nights` on each restriction:
  - **Junior division:** its competition group on the Divisions tab: Junior Saturday → Sat, Junior Sunday → Sun, Junior Tuesday → Tue.
  - **Senior division** (any division whose Divisions-tab group is "Senior (Sun-Thu)"): the team's nights from the Senior Teams tab. Team names are matched trimmed and case-insensitively. If the team isn't on the tab, or the tab is missing, the person shows under **every** night from Sunday to Thursday, with the small note "Night not recorded".
  - **No known division**, or a case-based entry (venue ban, life ban): shown under every night, as today.
- Search still covers all nights, as now ("Searching all nights").
- Supervisors still never see bonds: a bond doesn't stop someone taking part.

## Builder's calls (settled; change only with reason)

- **Penalty Ends** is a date column. Bonds are entered as an end date, not a length, because bond terms aren't always whole weeks or months.
- The penalties list is built on the server as one list with `kind`, `from`, `until` (null = open-ended), `status` and `caseId`/`row`. The screen filters by date in the browser. The data is small (hundreds of rows at most), and this keeps date changes instant.
- An interim venue ban has no end date of its own, so it appears only when the chosen dates include today. Past interim bans are visible through the case's Change Log, not this list.
- **No Friday chip:** no division plays on Fridays. A night on the Senior Teams tab that isn't Sun–Thu is ignored for that team, which then falls back to every Sun–Thu night.
- Removing Archive and Suspensions removes their screens and tests. Their behaviour that still matters is covered by tests on the new screen.

## Left to the builder

Exact layout and wording of the filters, the empty-state text, icon artwork, and how the "Needs details" group is styled.
