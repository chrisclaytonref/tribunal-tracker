# Tribunal Tracker Web App: Design

Date: 7 Dec 2026
Status: draft for approval

## 1. Intent

The Waverley Basketball Association (WBA) tracks misconduct reports in a Google Sheet ("Tribunal Tracking App"). Referees and supervisors submit a report on Jotform. The report lands in the sheet. The tribunal team then organises it by hand, schedules a hearing, records the outcome and tracks any suspension until it is served.

The sheet works, but it is hard to read at a glance. Editing it directly is error-prone: suspensions are copied across by hand and some summary formulas are broken. It also has no access control beyond Google sharing, even though it holds sensitive information about minors, officials and incidents.

The web app is a **clearer, login-protected front end to the same live Google Sheet**:

- **Admins and tribunal members** see a visual case board and can edit cases through the app.
- **Supervisors** (at the venue, usually on a phone) see only outcomes: who can't take part right now, and recent results.

The Google Sheet stays the single place the data lives, and Jotform keeps feeding it. After launch, **all edits go through the app**. Nobody edits the sheet by hand.

## 2. Goals, non-goals, anti-goals

**Goals**
- Show where every open case is up to, at a glance (case board).
- Let admins and tribunal members update a case in one place, with checks against mistakes.
- Create the suspension record automatically when an outcome is a suspension.
- Give supervisors a phone-friendly "who can't take part" list they can trust.
- Restrict who sees what by role, and log every change with who made it.

**Non-goals (not in this build)**
- Notifications or emails of any kind. People open the app to check.
- Changing the Jotform form or how submissions reach the sheet.
- Counting suspensions in playing rounds. Suspensions count **calendar weeks**, as the sheet does today.
- Moving the data off Google Sheets.
- Public access or self sign-up.
- A data retention policy. The Developer Notes say to agree one before go-live; that is the association's job, not the app's.

**Anti-goals (a failure even if it technically works)**
- A supervisor sees a pending case, an incident account, a reporter's or witness's name, or an email address.
- The app breaks the sheet's formulas or writes into formula cells.
- A supervisor gets a false all-clear: a "no restrictions" answer for someone who is simply not found.
- Sensitive data is visible to anyone who has the page's link without signing in.

## 3. Constraints

- **Hosting: GitHub Pages.** The front end is static files only. Nothing secret can live in the page or the repo, and no case data may be baked into the site. All data comes from the backend after a sign-in check.
- **Backend: Google Apps Script bound to the live sheet.** It runs as the sheet owner, so it can read and write the sheet without any keys stored elsewhere.
- **Sign-in: Google accounts (Sign in with Google).** Anyone without a Gmail address can create a free Google account with their existing email.
- **The sheet's layout is the data model.** The app has to work with the existing tabs, columns and formulas (section 6).
- **Small scale.** About 30 cases and 10 suspensions so far, a handful of editors and some supervisors. Apps Script quotas and speed (around 1–2 seconds per call) are acceptable.

## 4. Approaches considered

On **where the data lives**:

| Approach | Trade-off | Decision |
|---|---|---|
| App replaces the sheet (own database; Jotform webhook goes to the app) | Most robust, but a bigger build and the team leaves Sheets | Not chosen |
| **App reads and writes the live Google Sheet** | Keeps the familiar sheet as storage and is quicker to build, but depends on the sheet's layout staying the same | **Chosen** |

On **hosting and login**, given that GitHub Pages can't run server code:

| Approach | Trade-off | Decision |
|---|---|---|
| **GitHub Pages + Google Apps Script bound to the sheet; Sign in with Google** | Free, no new services, the user list is a tab in the sheet. Sign-in has to be Google | **Chosen** |
| GitHub Pages + Firebase or Supabase for login | Email-link logins, but a second service to run and it still needs to reach the sheet | Not chosen |
| Code on GitHub, hosted on Vercel or Netlify with serverless functions | Conventional, but a new host outside "GitHub" | Not chosen |

On **counting suspension weeks**: calendar weeks (what the sheet does now) versus playing rounds (using the hidden Playing Calendar). **Calendar weeks chosen.**

## 5. Architecture

```
Jotform ──► Google Sheet (Form responses tab)        [unchanged]
                    │
          Apps Script web app (bound to the sheet, runs as owner)
             - verifies the Google ID token
             - looks up role on the Users tab
             - returns only what that role may see
             - validates and writes input cells; appends to Change Log
                    ▲  HTTPS POST (token in body)
                    │
     Static site on GitHub Pages (Sign in with Google, the UI)
```

### Sign-in and access checks
- The front end uses Google Identity Services ("Sign in with Google") with an OAuth client ID. The client ID isn't secret. Its authorised JavaScript origin is the GitHub Pages address.
- Every request to the Apps Script is a **POST** with the Google ID token in the body. The token never goes in the URL.
- On every request the script verifies the token: it was issued for our client ID, it hasn't expired, and the email is verified. It then looks the email up on the **Users** tab. If the user is unknown or inactive, the request is refused with no data.
- ID tokens last about an hour. The front end renews them quietly and only asks the person to sign in again if that fails.
- The Apps Script web app is deployed as *Execute as: me (sheet owner)* and *Who has access: anyone*. Access is enforced by the token and role check in the script, not by Google sharing.
- *(Proposed; the association to confirm at go-live:)* once the app is live, the sheet itself is shared with no one except the owner and a backup admin. All other access goes through the app.
- **The owning account is not yet known.** It could be a personal Gmail or a club Google Workspace account. The setup steps must therefore:
  - start by finding out which account owns the sheet and which account's connection Jotform uses to write to it;
  - deploy the script from the **owner's** account;
  - leave the Jotform connection's account with access when sharing is tightened, or the feed will stop.

  If it's a Workspace account, the Workspace admin may need to allow web apps with "anyone" access and an external OAuth consent screen. The setup notes must cover both cases.

### Roles

| Role | Can see | Can do |
|---|---|---|
| Admin | Everything | Edit cases and suspensions; manage users |
| Tribunal | Everything | Edit cases and suspensions |
| Supervisor | Only the supervisor view (section 7.4) | Nothing; read-only |

Role filtering happens **in the script**, so a supervisor's browser never receives restricted fields.

## 6. The sheet as the data model

What the app reads and writes, by tab. "Input" means people typed it by hand before. "Formula" means the sheet works it out and the app **never writes there**.

### Form responses (Jotform; read-only to the app)
One row per submission. The key is the Submission ID (column Z). The app reads it for the case page's report panel: reported person (A), age group (B), team (C), **role (D: Player / Coach / Spectator / Team Manager)**, division (F), venue (H), reporter, witnesses (N–S), charges (T and U, each with its maximum penalty in brackets), the incident account (W) and the date (M, text in MM-DD-YYYY format).

The app works out the **Received** date itself from column M using the same rule as the sheet's formula:
- If M is **text**, it is read as MM-DD-YYYY.
- If Sheets has already turned M into a **date**, it was read the Australian way (day first), so the app swaps day and month back.

(An earlier draft called the sheet's swap a bug. It is actually the correct fix for that mis-reading.)

### Tribunal Cases
One row per report. Case ID `TC-###` is formula-generated from row order. **Every formula column (A–G, L, M) is a single array formula covering rows 6–505**, so a new Jotform submission gets its case row automatically. The app never adds rows here; it only fills in the input cells on rows that already exist.
- **Formula (read only):** A Case ID, B Submission ID, C Received, D Reported Person, E Team/Division, F Charges, G Reported By, L Penalty, M Suspension Status.
- **Input (the app writes these):** H Attendance/venue ban pending outcome (TRUE/FALSE), I Status, J Hearing Date, K Outcome, N Notes.
- The summary row at the top (Open, Venue bans, Delayed) is broken. The app ignores it and works out its own counts.

**Row alignment risk (must be respected):** the input columns sit next to formula columns that are generated from Form responses in row order. If anyone deletes, sorts or inserts rows in Form responses, the hand-entered columns stop lining up with their cases. Since all edits go through the app, the app never deletes or reorders rows, and the setup notes must tell people never to edit Form responses by hand. Before every write the script finds the row by **Case ID and Submission ID together**, and refuses to write if they don't match.

### All Suspensions
One row per suspension, linked to a case by U Case ID.
- **Slots:** the formulas are filled down on **rows 6–45 only (40 slots)**. Everything that reads this tab (Active Suspensions, and Tribunal Cases L and M) looks only at rows 6–45. Ten slots are used today. *(Builder's call, settled:)* to add a suspension, the app writes into the first row in 6–45 whose Name (B) is blank. It never writes formulas. When fewer than 5 slots are left, admins see a banner. Extending past row 45 is a one-off job for the sheet owner (copy the formula row down and widen the 6:45 ranges), and the setup notes explain how.
- **Correcting or removing a suspension** *(builder's call, settled)*: editing weeks or dates updates the row. If the outcome changes away from Suspension, or an admin removes the suspension, the app **clears that row's input cells** after asking for confirmation. The old values are kept in the Change Log, and the empty slot can be reused. Rows are never deleted.
- **One suspension per case** *(builder's call, settled)*: a case is about one person, so the app links at most one suspension row to each Case ID. The sheet's SUMIF would allow more, but the app doesn't create them.
- **Input:** B Name, C Player Number, D Role, E Team, F Division, I Charge, J Weeks, K Hearing Date, L Backdated To, U Case ID.
- **Formula:** A, G, M–T. The app doesn't write H (Playing Day) or use the Playing Calendar.
- The app **works out suspension status itself** with the same calendar-week rules (below), rather than reading columns M–R. That way it isn't affected by errors such as the `#REF!` in row 9 (suspension #4), and every view agrees.

**Suspension rules (calendar weeks, matching the sheet):**
- Start = Backdated To if given, otherwise Hearing Date.
- Backdate credit = min(Weeks, whole weeks between Backdated To and Hearing Date). This is shown for information; it's already built into using the backdate as the start.
- Weeks served = min(Weeks, max(0, whole weeks between Start and today)).
- Last suspended date = Start + Weeks × 7 − 1 day. The person is clear to return the day after.
- Status: **Served** if served ≥ weeks; **In progress (x of y)** if served > 0; otherwise **Not yet served (n to go)**.

### Active Suspensions
A read-only filter tab in the sheet. The app doesn't use it; it filters All Suspensions itself.

### Divisions, Offence Guide, Lists (reference data; read-only)
- **Divisions** gives each division its competition group (Senior / Junior Saturday / Junior Sunday / Junior Tuesday). This drives the supervisor filter.
- **Offence Guide** gives each charge its maximum penalty against a non-official and against an official. It's used for the penalty hint and warning. Values such as `LIFE`, `n/a` and `19*` are shown as text.
- **Dropdown values** come from the validation rules actually on the input cells, not from the Lists tab (which is out of date):
  - Status: Notice Issued, Additional Information Requested, Hearing Date Set, Delayed (Date TBC), Rescheduled, Alternate Procedure, Escalated (BV), Escalated (BA), Complete.
  - Outcome: Suspension, Life Ban, Good Behaviour Bond, Charges Dismissed, Time Served.
  - Suspension role: Player, Coach, Spectator, Team Manager. Division: the 15 values on the Divisions tab. Charge: the 19 offences on the Offence Guide.

### New tabs the app adds
- **Users:** Email | Name | Role (Admin/Tribunal/Supervisor) | Active (TRUE/FALSE) | Added by | Added on.
- **Change Log:** Timestamp | User email | Case ID | Tab | Field | Old value | New value. Append-only.

## 7. Screens

All screens follow the mockups chosen during design. They're saved in `.superpowers/brainstorm/40376-1796632565/content/`:
- `dashboard.html`: option **A (case board)** chosen.
- `case-page.html`: option **A (report left, editor always open right)** chosen.
- `supervisor-view.html`: option **A ("who can't take part" list)** chosen, with B's search box added on top.

Where this text and a mockup differ, this text wins. The mockups showed a hearing *time* and a venue-ban *start date*, but the sheet stores neither. The app stores and shows the hearing date only; the date a venue ban was set is shown from the Change Log when there is one.

### 7.1 Sign-in
A "Sign in with Google" button. An unknown or inactive email gets "You don't have access. Ask a tribunal admin to add you." and no data.

### 7.2 Case board (Admin, Tribunal); home screen
- **Headline numbers:** Open cases (status not Complete), Hearings this week (hearing date in the current Mon–Sun), Serving suspensions (not Served, including Not yet served), Venue bans in force (ban ticked and case not Complete).
- **Columns:** each open case is a card in its column.

| Column | Statuses |
|---|---|
| New report | blank status |
| Notice issued | Notice Issued |
| Info requested | Additional Information Requested |
| Hearing set | Hearing Date Set, Alternate Procedure (tagged "Alt. procedure") |
| Delayed | Delayed (Date TBC), Rescheduled (tagged) |
| Escalated | Escalated (BV), Escalated (BA) (tagged with the body) |

- **Card:** Case ID, reported person, role, team/division, plus tags such as "Venue ban", "No hearing date", "U18" and the hearing date if set.
- **Complete** cases leave the board and go to an **Archive** list with search by name, team or Case ID, and filters for outcome and date.
- A **Suspensions** tab lists every suspension with its worked-out status and return date. It has an **"Add suspension"** button for suspensions that don't come from a WBA case: some current ones have no Case ID, for example. The form has Name, Player Number, Role, Team, Division, Charge, Weeks, Hearing/decision date, Backdated To, and an optional Case ID. Clicking a suspension opens the same form to edit or remove it, under the same rules as in section 6. Suspensions linked to a case can also be edited from the case page.
- Clicking a card opens the case page.

### 7.3 Case page and editor (Admin, Tribunal)
- **Header:** Case ID, name, role, team, division; a red "Venue ban in force" tag when ticked; a progress bar: Report received → Notice issued → Hearing set → Outcome → Suspension (shown only if the outcome is a suspension).
- **Left (read-only), from Form responses:** received date, reported by, witnesses, venue, age group; the charges with their maximum penalties (using the "against an official" column when the charge came from the official list U, otherwise the non-official one); the incident account (collapsed, with "show full").
- **Right: the editor, always open:** Status, Hearing date, Venue ban pending outcome, Outcome, Penalty (weeks), Backdated to (optional), Notes, then **Save changes**.
  - **Penalty hint:** shows the highest maximum among the case's charges. If the entered weeks are higher, a warning asks for confirmation before saving.
  - **Outcome = Suspension with weeks > 0:** on save, the app creates the All Suspensions row. It fills Name, Role, Team and Division from the case, Charge as the most serious charge (editable before saving), Weeks, Hearing Date, Backdated To and Case ID. Player Number is optional. The editor then shows that suspension's status. Changing weeks or dates later updates the same row.
  - **Life Ban:** no All Suspensions row is created, because weeks don't apply. The case counts as "can't take part" permanently (section 7.4).
  - **Good Behaviour Bond, Charges Dismissed, Time Served:** no suspension row.
  - Setting an outcome offers to set the Status to Complete as well.
- **History panel:** this case's entries from the Change Log.
- **Clashing edits:** the editor sends the values it last loaded. The script takes a lock, re-reads the row and refuses the save if any field changed since then ("Someone else updated this case. Reload to see their changes.").

### 7.4 Supervisor view ("who can't take part"), designed for phones
- **Search box** (name or team) at the top. A search with no matches says **"Not found in tribunal records"**, never "no restrictions".
- **Filter chips** by competition group (Senior / Junior Sat / Junior Sun / Junior Tue / All), based on the Divisions tab.
- **Can't take part:** everyone with an active suspension (In progress or Not yet served), each life ban, and each **interim venue ban** on a case that isn't Complete. Each entry shows name, role, team, division, the reason (charge and weeks, or "Venue ban pending hearing on <date>" / "Life ban"), x of y weeks served and the return date. People whose last week is the current one are highlighted.
- **Recent outcomes:** the last 20 completed cases: name, charge, outcome, weeks, served/in progress. **Cases with outcome "Charges Dismissed" are never shown to supervisors** (decided by the association). Nor are completed cases with no outcome recorded. *(Builder's call, settled:)* they're ordered by hearing date, falling back to the received date. Hearing dates are blank on every existing case, so older cases sort by received date.
- **Never sent to supervisors:** pending case details, incident accounts, reporter or witness names, emails, notes, ages beyond the existing "U18" marker, or the Change Log.

### 7.5 Users (Admin only)
A list from the Users tab with options to add a person (email, name, role), change a role, or deactivate. Deactivating removes access straight away. Rows are never deleted, so the history keeps its names.

## 8. Known sheet issues and how the app handles them

| Issue | Handling |
|---|---|
| Summary counts on Tribunal Cases point at the wrong column | Ignored; the app works out its own |
| `#REF!` in All Suspensions row 9 (Calendar Used) | Doesn't matter under calendar weeks; the app works status out itself. Can be fixed in the sheet as a tidy-up |
| Received date: Jotform sends MM-DD-YYYY, which an Australian-locale sheet can mis-read | The app applies the same correction as the sheet (section 6) |
| TC-001 and TC-002 are the same incident submitted twice | Handled by staff: mark it Complete with outcome "Charges Dismissed" and a "Duplicate of TC-001" note. There's no special duplicate status |
| Lists tab doesn't match the actual dropdowns | The app uses the dropdown rules on the input cells |

## 9. Left to the builder
- The front-end framework and styling. It must be a static build that GitHub Pages can serve, and must work well on phones for the supervisor view.
- The exact shape of the requests and responses between the front end and Apps Script.
- Caching inside Apps Script for faster reads, as long as edits are visible immediately afterwards.
- Loading states, empty states and wording, within the anti-goals above.
- Setup instructions: creating the OAuth client ID, deploying the script, adding the first admin to the Users tab, and turning on GitHub Pages.
