# Tribunal Tracker: admin setup guide

This guide is for the club admin. You do not need to be a developer. Follow the sections in order. Words in `code style` are things you type or click exactly as shown.

Throughout, replace placeholders such as `<github-user>` and `<repo>` with your real GitHub user name and repository name, and `admin@example.com` with the real admin email.

## 1. Check who owns the sheet

1. Open the Google Sheet that holds the tribunal data.
2. Click `Share` (top right). In the list of people, find the one marked `Owner`.
3. Note whether the owner is a personal Gmail account or a club Google Workspace account (an account on the club's own domain, managed by a Workspace admin).
4. Also check which account Jotform uses to write into the sheet: in Jotform open the form, then `Settings` -> `Integrations` -> Google Sheets, and note the account shown.
5. If the owner is a Workspace account, ask the Workspace admin to allow two things: Apps Script web apps that anyone can open (access "Anyone"), and an external OAuth consent screen (the Google sign-in page used in the next section). Without these, sign-in or the web app will be blocked.

## 2. Create the OAuth client

The OAuth client is what lets people sign in to the app with their Google account.

1. Go to the Google Cloud console (console.cloud.google.com) and sign in with the sheet owner's account. Create a project if you do not have one.
2. Open `APIs & Services` -> `Credentials`.
3. If asked, set up the OAuth consent screen first (choose `External`, enter an app name and the admin email, save).
4. Click `Create credentials` -> `OAuth client ID`.
5. Application type: `Web application`.
6. Under `Authorised JavaScript origins` click `Add URI` and enter `https://<github-user>.github.io`.
7. Click `Create` and copy the `Client ID` (a long text ending in `.apps.googleusercontent.com`).
8. Keep this Client ID. You will use it twice: in section 3 (Script Property `GOOGLE_CLIENT_ID`) and in section 5 (GitHub variable `VITE_GOOGLE_CLIENT_ID`).
9. Publish the consent screen. A new consent screen starts in `Testing`, and then only listed test users can sign in (everyone else sees "access_denied: app is being tested"). Open `APIs & Services` -> `OAuth consent screen` (in newer consoles: `Google Auth Platform` -> `Audience`). Under `Publishing status` click `Publish app` and confirm, so the status changes from `Testing` to `In production`. The app only asks for basic sign-in (name and email), so Google does not need to verify it.

## 3. Deploy the script

Do this from the sheet owner's Google account.

1. Open the sheet, then `Extensions` -> `Apps Script`.
2. Click `Project Settings` (the gear icon). Copy the `Script ID`.
3. In the project folder on your computer, copy `.clasp.json.example` to a new file named `.clasp.json`. Replace `<from Apps Script project settings>` with the Script ID. (`.clasp.json` is kept out of Git on purpose.)
4. Check the sheet's Apps Script project has no code you need. In the Apps Script page look at the `Files` list on the left. `npm run push` replaces **every** file in this project with the app's code. If there is anything other than one empty `Code.gs` (an empty `myFunction`), for example a custom function the sheet's formulas use, **stop here and ask a developer**: pushing would delete it and could break the sheet.
5. Turn on the Apps Script API for the owner's account (clasp needs it): go to `script.google.com/home/usersettings`, set `Google Apps Script API` to `On`.
6. In a terminal in the project folder run `npx clasp login` and sign in as the owner, then run `npm run push`. This uploads the backend code.
7. Back in the Apps Script page, `Project Settings` -> `Script Properties` -> `Add script property`. Property: `GOOGLE_CLIENT_ID`. Value: the Client ID from section 2. Save.
8. Click `Deploy` -> `New deployment`. Click the gear next to `Select type` and choose `Web app`.
9. Set `Execute as` to `Me` and `Who has access` to `Anyone`. Click `Deploy` and approve the permission prompts. The first time, Google shows "Google hasn't verified this app". This is expected for your own script: click `Advanced`, then `Go to <project name> (unsafe)`, then `Allow`.
10. Copy the `Web app` URL. This is the value for `VITE_SCRIPT_URL` in section 5.

## 4. Add the first admin

1. In the sheet, add a tab named exactly `Users`.
2. In row 1, put these headers, one per column, exactly as written: `Email`, `Name`, `Role`, `Active`, `Added by`, `Added on` (that is `Email | Name | Role | Active | Added by | Added on`).
3. In row 2 add the first admin: their Google sign-in email (for example `admin@example.com`), their name, Role `Admin`, Active `TRUE`.
4. Valid roles are `Admin`, `Tribunal` and `Supervisor`. Further people can be added later from inside the app.

## 5. Turn on GitHub Pages

1. In the GitHub repository open `Settings` -> `Pages`. Under `Source` choose `GitHub Actions`.
2. Open `Settings` -> `Secrets and variables` -> `Actions` -> `Variables` tab -> `New repository variable`. Add two variables:
   - `VITE_SCRIPT_URL`: the Web app URL from section 3.
   - `VITE_GOOGLE_CLIENT_ID`: the Client ID from section 2.
3. Push to the `main` branch (or open the `Actions` tab, pick `Deploy to GitHub Pages` and click `Run workflow`). The workflow runs the tests, builds the site and publishes it.
4. When it finishes the app is at `https://<github-user>.github.io/<repo>/`.
5. A test version with made-up people and cases is always published at `https://<github-user>.github.io/<repo>/demo/`. It runs entirely in the browser, never touches the sheet, and lets you sign in as any role. Until both variables above are set, the main address forwards to it. Its orange strip has a **Send feedback** link, which opens a new GitHub issue on this repository. To send testers somewhere else (an email address or a form), add a repository variable `VITE_FEEDBACK_URL`, for example `mailto:someone@example.org?subject=Tribunal%20app%20feedback`.

## 6. Rules for the sheet once live

- Do not edit, sort, insert or delete rows in `Form responses` or `Tribunal Cases`. All edits go through the app.
- Proposed: tighten sharing to the owner plus one backup admin, and keep the Jotform account's access so form submissions still arrive.
- The `Change Log` tab is created automatically by the app the first time something is saved. It records every edit. Rows about access changes (Tab `Users`) hold the affected person's email in the `Case ID` column. Admins should not edit this tab.

## 7. Adding suspension slots past row 45

The suspension tables have room for rows 6 to 45. To add more:

1. Copy row 45 down as many rows as you need.
2. Widen every `6:45` / `$6:$45` range in `Active Suspensions`, in `Tribunal Cases` columns L and M, and in `All Suspensions` H2:L2, so they cover the new last row.
3. Update `AS.LAST_ROW` in `backend/src/columns.ts` to the new last row number and redeploy (section 8).

## 8. Updating the script after code changes

1. Run `npm run push`.
2. In Apps Script click `Deploy` -> `Manage deployments`, click the pencil (`Edit`), set `Version` to `New version`, and click `Deploy`. The web app URL stays the same.

## 9. Add the Penalty Ends column

The Active penalties screen shows when a good behaviour bond ends. That date is stored in `Tribunal Cases` column O.

1. In `Tribunal Cases`, click the header cell O5 and type `Penalty Ends` exactly as written, in row 5.
2. Leave everything else in column O empty. The app fills it in rows 6 and down. Do not put formulas or notes in this column.
3. The app refuses to save a bond end date until this header is there, and shows an error instead.

## 10. Add the Senior Teams tab

The supervisor view groups senior (Sun-Thu) suspensions by the night the team plays.

1. Add a tab named exactly `Senior Teams`.
2. In row 1 put the headers `Team` and `Nights`.
3. From row 2, list one senior team per row. Under `Nights` write the nights as `Sun`, `Mon`, `Tue`, `Wed`, `Thu`, separated by commas, for example `Mon, Wed`. Full names such as `Monday` also work.
4. Refill this tab at the start of each season, because teams and nights change.
5. A senior team that is not listed shows under every Sun-Thu night, marked `Night not recorded`.

## Before going live: test on a copy

Never test against the live sheet. Use a copy.

1. In the live sheet choose `File` -> `Make a copy`. Work only with the copy.
2. Deploy the script to the copy (sections 3 and 4 on the copy).
3. Run `npx vite web` locally with `VITE_SCRIPT_URL` pointed at the copy's deployment, and add `http://localhost:5173` as an authorised JavaScript origin on the OAuth client.
4. Sign in as an Admin, change a status, record a suspension, and confirm the row appears in `All Suspensions` with its formulas intact.
5. Sign in as a Supervisor and confirm only the supervisor view loads.
6. Type `=1+1` into Notes in the app and confirm the sheet shows the text `=1+1`, not 2. (The app stores every text value with a leading apostrophe so Sheets keeps it as plain text.)
7. Confirm cells with dropdown validation (Status, Outcome, Charge, Division) accept values saved by the app without a red validation warning.
8. Open a case page, type something in Notes, leave the tab open for more than an hour, then press Save. The save should go through without losing what you typed (you may briefly see a Google sign-in prompt).
9. Check that `Tribunal Cases` O5 says `Penalty Ends` and nothing else is in column O. On a case page, record a good behaviour bond with an end date and confirm the date appears in column O and on the Active penalties screen.
10. Check that the `Senior Teams` tab has `Team` and `Nights` headers and this season's teams. Sign in as a Supervisor, pick a night, and confirm a listed team appears on its night and an unlisted senior team shows `Night not recorded`.
