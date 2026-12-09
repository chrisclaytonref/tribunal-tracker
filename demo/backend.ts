// Demo backend: runs the real router against an in-memory sheet of made-up data, in the browser.
// Nothing here talks to Google. Edits last until the page is reloaded.
import { FakePort } from '../backend/src/fakePort';
import { handle, type RouterDeps } from '../backend/src/router';
import { AS, TC } from '../backend/src/columns';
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
  tabs['Change Log'] = [['Timestamp', 'User', 'Case ID', 'Tab', 'Field', 'Old value', 'New value']];
  return tabs;
}

const LISTS: Record<string, string[]> = {
  'Tribunal Cases!I6': ['Notice Issued', 'Information Requested', 'Hearing Date Set', 'Delayed (Date TBC)', 'Escalated (BV)', 'Complete'],
  'Tribunal Cases!K6': ['Suspension', 'Time Served', 'Warning', 'Charges Dismissed', 'Life Ban'],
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
