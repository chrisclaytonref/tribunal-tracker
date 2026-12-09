export type TabName =
  | 'Form responses'
  | 'Tribunal Cases'
  | 'All Suspensions'
  | 'Offence Guide'
  | 'Divisions'
  | 'Users'
  | 'Change Log'
  | 'Senior Teams';

// Column indexes are 0-based; rows are 1-based.
export const TC = {
  FIRST_ROW: 6, LAST_ROW: 505, HEADER_ROW: 5,
  caseId: 0, submissionId: 1, received: 2, reportedPerson: 3, teamDivision: 4,
  charges: 5, reportedBy: 6, ban: 7, status: 8, hearing: 9, outcome: 10,
  penalty: 11, suspStatus: 12, notes: 13, penaltyEnds: 14,
} as const;

export const FR = {
  FIRST_ROW: 2,
  name: 0, age: 1, team: 2, role: 3, division: 5, venue: 7,
  reporterName: 8, reporterRole: 10, reporterEmail: 11, date: 12,
  w1Name: 13, w1Role: 15, w2Name: 16, w2Role: 18,
  chargesNonOfficial: 19, chargesOfficial: 20, chargesOther: 21,
  account: 22, submissionId: 25,
} as const;

export const AS = {
  FIRST_ROW: 6, LAST_ROW: 45,
  name: 1, playerNumber: 2, role: 3, team: 4, division: 5,
  charge: 8, weeks: 9, hearing: 10, backdate: 11, caseId: 20,
} as const;

export const OG = { FIRST_ROW: 2, name: 0, group: 1, maxNonOfficial: 2, maxOfficial: 3 } as const;

export const DIV = { FIRST_ROW: 2, division: 0, calendar: 1 } as const;

export const USERS = { FIRST_ROW: 2, email: 0, name: 1, role: 2, active: 3, addedBy: 4, addedOn: 5 } as const;

export const ST = { FIRST_ROW: 2, team: 0, nights: 1 } as const;

export const LOG = {
  FIRST_ROW: 2,
  timestamp: 0, email: 1, caseId: 2, tab: 3, field: 4, oldValue: 5, newValue: 6,
} as const;

// Writable columns, 1-based.
export const WRITABLE: Record<TabName, number[]> = {
  'Form responses': [],
  'Tribunal Cases': [8, 9, 10, 11, 14, 15],
  'All Suspensions': [2, 3, 4, 5, 6, 9, 10, 11, 12, 21],
  'Offence Guide': [],
  'Divisions': [],
  'Users': [1, 2, 3, 4, 5, 6],
  'Change Log': [1, 2, 3, 4, 5, 6, 7],
  'Senior Teams': [],
};
