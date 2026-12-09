// Demo backend: runs the real router against an in-memory sheet of made-up data, in the browser.
// Nothing here talks to Google. Edits last until the page is reloaded.
import { FakePort } from '../backend/src/fakePort';
import { handle, type RouterDeps } from '../backend/src/router';
import { AS, FR, TC } from '../backend/src/columns';
import type { Cell } from '../backend/src/port';
import { DIVISION_ROWS, GUIDE_RULES, asRow, defaultTabs } from '../backend/test/fixtures';

export const DEMO_CLIENT_ID = 'demo-client';

const melbourneToday = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(new Date());

function suspension(name: string, n: string, role: string, team: string, division: string, charge: string,
  weeks: number, hearing: string, caseId: string, backdate: string | null = null): Cell[] {
  const row = asRow(name, weeks, { date: hearing }, backdate ? { date: backdate } : null, caseId, n);
  row[AS.role] = role; row[AS.team] = team; row[AS.division] = division; row[AS.charge] = charge;
  return row;
}

const DEMO_ACCOUNT =
  'Late in the third quarter, after a foul was called against him, the player walked towards the referee and '
  + 'swore at them twice. He was warned by the second referee and continued to argue until his coach took him '
  + 'to the bench. A technical foul was given. (Made-up account for testing.)';
const DEMO_NOTE = 'Club contact asked for the hearing to be after school hours. (Made-up note.)';

function demoTabs() {
  const tabs = defaultTabs();
  // A fuller All Suspensions tab, with made-up people across competition groups.
  tabs['All Suspensions'] = [
    ...Array.from({ length: AS.FIRST_ROW - 1 }, () => []),
    suspension('Alpha Testerson', '7', 'Player', 'Northside Hawks', 'Boys U16', 'Offensive language', 4, '2026-11-26', 'TC-001'),
    suspension('Bravo Sampleton', '12', 'Player', 'Eastside Owls', 'Senior', 'Spitting', 1, '2026-12-03', 'TC-002'),
    suspension('Charlie Mockford', '', 'Coach', 'Westside Wolves', 'Girls U18', 'Threatening or putting in fear', 6, '2026-11-12', ''),
    suspension('Delta Fakeley', '23', 'Player', 'Southside Sharks', 'Boys U18', 'Fighting', 8, '2026-12-10', ''),
    suspension('Golf Pretendson', '4', 'Player', 'Harbour Eagles', 'Girls U12', 'Disputing decisions', 2, '2026-11-30', ''),
    // Senior suspension on a team that is not in the Senior Teams tab, so "Night not recorded" shows.
    suspension('Hotel Examplar', '15', 'Player', 'Riverside Rovers', 'Senior', 'Unsportsmanlike behaviour', 3, '2026-12-01', ''),
    // Ran April to June 2026, so the Active penalties date filter has something to find.
    suspension('India Samplerton', '9', 'Player', 'Lakeside Lions', 'Girls U18', 'Fighting', 12, '2026-04-02', ''),
  ];
  // Give the hearing-set case a hearing this week so it shows on the board.
  const tc = tabs['Tribunal Cases']!;
  // The test fixtures use marker text; give testers wording that reads like a real (made-up) report.
  for (const rows of Object.values(tabs)) {
    for (const r of rows ?? []) {
      r.forEach((c, i) => {
        if (typeof c !== 'string') return;
        if (c.startsWith('FIXTURE-ACCOUNT')) r[i] = DEMO_ACCOUNT;
        else if (c.startsWith('FIXTURE-NOTE')) r[i] = DEMO_NOTE;
        else if (c === 'Fixture Stadium') r[i] = 'Parkview Stadium';
      });
    }
  }
  const row003 = tc.find((r) => r[TC.caseId] === 'TC-003');
  if (row003) row003[TC.hearing] = { date: '2026-12-10' };
  // Venue ban: on the Hearing set case, off the escalated one.
  if (row003) row003[TC.ban] = true;
  const row005 = tc.find((r) => r[TC.caseId] === 'TC-005');
  if (row005) row005[TC.ban] = false;
  // Two completed Good Behaviour Bond cases, each with a matching Form responses row.
  const bonds = [
    { n: 7, name: 'Juliet Mockwell', team: 'Lakeside Lions', received: '2026-05-04', hearing: '2026-05-14', ends: '2027-06-30' },
    { n: 8, name: 'Kilo Dummerson', team: 'Riverside Rovers', received: '2026-03-02', hearing: '2026-03-12', ends: '2026-06-30' },
  ];
  const form = tabs['Form responses']!;
  for (const b of bonds) {
    const f: Cell[] = Array(26).fill(null);
    f[FR.name] = b.name; f[FR.age] = '18 or over'; f[FR.team] = b.team; f[FR.role] = 'Player'; f[FR.division] = '1';
    f[FR.venue] = 'Parkview Stadium'; f[FR.reporterName] = 'Rita Reporter'; f[FR.reporterRole] = 'Referee';
    f[FR.reporterEmail] = 'rita.reporter@example.test'; f[FR.date] = `${b.received.slice(5)}-${b.received.slice(0, 4)}`; // MM-DD-YYYY as Jotform sends it
    f[FR.chargesOther] = 'Unsportsmanlike Behaviour (6)'; f[FR.account] = DEMO_ACCOUNT; f[FR.submissionId] = `SUB-${b.n}`;
    form.push(f);
    const t: Cell[] = Array(15).fill(null);
    t[TC.caseId] = `TC-00${b.n}`; t[TC.submissionId] = `SUB-${b.n}`; t[TC.received] = { date: b.received };
    t[TC.reportedPerson] = `${b.name} (combined)`; t[TC.teamDivision] = 'combined'; t[TC.charges] = 'combined';
    t[TC.reportedBy] = 'combined'; t[TC.ban] = false; t[TC.status] = 'Complete'; t[TC.hearing] = { date: b.hearing };
    t[TC.outcome] = 'Good Behaviour Bond'; t[TC.notes] = ''; t[TC.penaltyEnds] = { date: b.ends };
    tc.push(t);
  }
  tabs['Senior Teams'] = [['Team', 'Nights'], ['Eastside Owls', 'Mon, Wed'], ['Westside Wolves', 'Tuesday'],
    ['Central Bears', 'Thu'], ['Harbour Eagles', 'Sun']];
  tabs['Change Log'] = [['Timestamp', 'User', 'Case ID', 'Tab', 'Field', 'Old value', 'New value']];
  return tabs;
}

const LISTS: Record<string, string[]> = {
  'Tribunal Cases!I6': ['Notice Issued', 'Information Requested', 'Hearing Date Set', 'Delayed (Date TBC)', 'Escalated (BV)', 'Complete'],
  'Tribunal Cases!K6': ['Suspension', 'Time Served', 'Warning', 'Charges Dismissed', 'Good Behaviour Bond', 'Life Ban'],
  'All Suspensions!D6': ['Player', 'Coach', 'Team Manager', 'Spectator'],
  'All Suspensions!F6': DIVISION_ROWS.map(([d]) => d),
  'All Suspensions!I6': GUIDE_RULES.map((r) => r.name),
};

const port = new FakePort(demoTabs(), melbourneToday(), LISTS);
// FakePort stamps edits at midnight; use the real time so History reads naturally.
port.nowIso = () => new Date().toISOString();

const deps = (): RouterDeps => ({
  port,
  clientId: DEMO_CLIENT_ID,
  // Demo tokens are "demo:<email>". The real backend checks Google's tokeninfo instead.
  fetchInfo: (token) => token.startsWith('demo:')
    ? { aud: DEMO_CLIENT_ID, email: token.slice(5), email_verified: 'true', exp: String(Math.floor(Date.now() / 1000) + 3600) }
    : null,
  nowSec: Math.floor(Date.now() / 1000),
  withLock: (fn) => fn(),
});

export const handleDemo = (body: string) => handle(body, deps());
