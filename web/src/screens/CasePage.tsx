import { useEffect, useState } from 'preact/hooks';
import type { CaseDetailDTO, CaseEditable, Charge, SaveCaseRequest, SuspensionDTO } from '../../../shared/types';
import { ApiError, call } from '../api';
import { fieldLabel, formatDate, formatMelbourneDate, plural, suspensionStatus } from '../format';
import { useUnsaved } from '../unsaved';
import { useLoad } from './common';

const STEPS = ['Report received', 'Notice issued', 'Hearing set', 'Outcome', 'Suspension'];
/** Outcomes are matched trimmed and case-insensitively, as the server does. */
const isBond = (outcome: string): boolean => outcome.trim().toLowerCase() === 'good behaviour bond';

function currentStep(d: CaseDetailDTO): number {
  const r = d.record;
  if (r.outcome) return r.outcome === 'Suspension' || isBond(r.outcome) ? 4 : 3;
  if (r.hearingDate) return 2;
  if (/notice/i.test(r.status)) return 1;
  return 0;
}

function chargeLabel(c: Charge): string {
  const m = c.max.trim();
  if (/^life$/i.test(m) || /^n\/a$/i.test(m)) return `${c.name} — ${m}`;
  return `${c.name} — max ${m} wks`;
}

/** The sheet's current values for the editable fields, suspension fields from the linked suspension. */
function baseOf(d: CaseDetailDTO): CaseEditable {
  const r = d.record;
  const s = d.suspension;
  return {
    ban: r.ban, status: r.status, hearingDate: r.hearingDate, outcome: r.outcome, notes: r.notes,
    weeks: s?.weeks ?? null, backdatedTo: s?.backdatedTo ?? null, charge: s?.charge ?? '',
    playerNumber: s?.playerNumber ?? '', division: s?.division ?? '', penaltyEnds: r.penaltyEnds,
  };
}

interface Form {
  ban: boolean; status: string; hearingDate: string; outcome: string; notes: string;
  weeks: string; backdatedTo: string; charge: string; playerNumber: string; division: string; penaltyEnds: string;
}

function formOf(d: CaseDetailDTO): Form {
  const b = baseOf(d);
  return {
    ban: b.ban, status: b.status, hearingDate: b.hearingDate ?? '', outcome: b.outcome, notes: b.notes,
    weeks: b.weeks === null ? '' : String(b.weeks), backdatedTo: b.backdatedTo ?? '',
    charge: b.charge || d.suggestedCharge, playerNumber: b.playerNumber, division: b.division ?? '', penaltyEnds: b.penaltyEnds ?? '',
  };
}

function changesOf(f: Form, base: CaseEditable): CaseEditable {
  const out: CaseEditable = {
    ban: f.ban, status: f.status, hearingDate: f.hearingDate || null, outcome: f.outcome, notes: f.notes,
    weeks: base.weeks, backdatedTo: base.backdatedTo, charge: base.charge, playerNumber: base.playerNumber,
    division: base.division ?? '', penaltyEnds: isBond(f.outcome) ? f.penaltyEnds || null : null,
  };
  if (f.outcome === 'Suspension') {
    out.weeks = f.weeks.trim() === '' ? null : Number(f.weeks);
    out.backdatedTo = f.backdatedTo || null;
    out.charge = f.charge;
    out.playerNumber = f.playerNumber;
    out.division = f.division;
  }
  return out;
}

interface Flags { confirmOverMax?: boolean; confirmRemoveSuspension?: boolean }

const HEARING_SET = 'Hearing Date Set';

/** The one thing the case needs next, judged from what's on screen. */
function nextStep(f: Form): string | null {
  if (f.status === 'Complete') return null;
  if (!f.hearingDate && !f.outcome) return 'Next: set a hearing date';
  if (!f.outcome) return 'Next: record the outcome after the hearing';
  if (f.outcome === 'Suspension' && f.weeks.trim() === '') return 'Next: enter the penalty in weeks';
  if (isBond(f.outcome) && !f.penaltyEnds) return 'Next: set when the bond ends';
  return 'Next: mark the case Complete';
}

/** A select's options with a blank choice first (and the current value kept even if it's not in the list). */
const withBlank = (current: string, list: string[]): string[] => [...new Set(['', current, ...list])];

function SuspensionStatus({ s }: { s: SuspensionDTO }) {
  const c = s.calc;
  return (
    <div class="susp-status hint">
      <div>{suspensionStatus(c, s.weeks)}</div>
      {c.returnDate && <div>Back {formatDate(c.returnDate)}</div>}
      {s.backdatedTo && c.backdateCredit !== null && <div>Backdate credit: {plural(c.backdateCredit, 'week')}</div>}
    </div>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: preact.ComponentChildren }) {
  return (
    <div class="f">
      <label for={id}>{label}</label>
      {children}
      {hint && <div class="hint">{hint}</div>}
    </div>
  );
}

function Report({ d }: { d: CaseDetailDTO }) {
  const r = d.record;
  const [full, setFull] = useState(false);
  return (
    <>
      <section class="panel">
        <h2>Report (from Jotform)</h2>
        <dl>
          <dt>Received</dt><dd>{formatDate(r.received)}</dd>
          <dt>Reported by</dt><dd>{r.reportedBy}</dd>
          <dt>Witnesses</dt><dd>{r.witnesses.join(', ')}</dd>
          <dt>Venue</dt><dd>{r.venue}</dd>
        </dl>
      </section>
      <section class="panel">
        <h2>Charges</h2>
        {r.charges.map((c) => <div class="ch">{chargeLabel(c)}</div>)}
      </section>
      <section class="panel">
        <h2>Incident account</h2>
        <div class={full ? 'quote' : 'quote clamp'}>{r.account}</div>
        <button type="button" class="link" onClick={() => setFull(!full)}>{full ? 'Show less' : 'Show full'}</button>
      </section>
    </>
  );
}

function Editor({ d, onSaved, onReload }: { d: CaseDetailDTO; onSaved: (fresh: CaseDetailDTO, offerComplete: boolean) => void; onReload: () => void }) {
  const [form, setForm] = useState<Form>(() => formOf(d));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ code: string; message: string } | null>(null);
  const [confirm, setConfirm] = useState<{ message: string; flags: Flags } | null>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const base = baseOf(d);
  const dirty = JSON.stringify(changesOf(form, base)) !== JSON.stringify(changesOf(formOf(d), base));
  useUnsaved('case', dirty);
  const next = nextStep(form);
  const offerHearingStatus = !!form.hearingDate && !base.hearingDate && form.status !== HEARING_SET
    && form.status !== 'Complete' && d.lists.status.includes(HEARING_SET);

  async function send(flags: Flags) {
    const req: SaveCaseRequest = {
      caseId: d.record.caseId, submissionId: d.record.submissionId, base, changes: changesOf(form, base), ...flags,
    };
    setBusy(true);
    setProblem(null);
    try {
      const fresh = await call<CaseDetailDTO>('saveCase', req);
      setConfirm(null);
      const newOutcome = !base.outcome && !!req.changes.outcome && fresh.record.status !== 'Complete';
      onSaved(fresh, newOutcome);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'confirm_needed') {
        const flag: Flags = /remove/i.test(e.message) ? { confirmRemoveSuspension: true } : { confirmOverMax: true };
        setConfirm({ message: e.message, flags: { ...flags, ...flag } });
      } else {
        setConfirm(null);
        setProblem({ code: e instanceof ApiError ? e.code : 'error', message: e instanceof Error ? e.message : String(e) });
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <form class="panel editor" onSubmit={(e) => { e.preventDefault(); void send({}); }}>
        <h2>Tribunal progress</h2>
        {next && <p class="next-step">{next}</p>}
        <Field id="f-status" label="Status">
          <select id="f-status" value={form.status} onChange={(e) => set('status', e.currentTarget.value)}>
            {withBlank(form.status, d.lists.status).map((s) => <option value={s}>{s}</option>)}
          </select>
        </Field>
        <Field id="f-hearing" label="Hearing date">
          <input id="f-hearing" type="date" value={form.hearingDate} onInput={(e) => set('hearingDate', e.currentTarget.value)} />
          {offerHearingStatus && (
            <button type="button" class="link" onClick={() => set('status', HEARING_SET)}>Set status to {HEARING_SET}</button>
          )}
        </Field>
        <div class="f check">
          <input id="f-ban" type="checkbox" checked={form.ban} onChange={(e) => set('ban', e.currentTarget.checked)} />
          <label for="f-ban">Venue ban pending outcome</label>
        </div>
        <Field id="f-outcome" label="Outcome">
          <select id="f-outcome" value={form.outcome} onChange={(e) => set('outcome', e.currentTarget.value)}>
            {withBlank(form.outcome, d.lists.outcome).map((s) => <option value={s}>{s}</option>)}
          </select>
        </Field>
        {form.outcome === 'Suspension' && (
          <>
            <Field id="f-weeks" label="Penalty (weeks)" hint={d.maxPenalty.weeks !== null ? `Max for these charges: ${d.maxPenalty.weeks} weeks` : d.maxPenalty.life ? 'Max for these charges: life' : undefined}>
              <input id="f-weeks" type="number" min="0" value={form.weeks} onInput={(e) => set('weeks', e.currentTarget.value)} />
            </Field>
            <Field id="f-backdated" label="Backdated to">
              <input id="f-backdated" type="date" value={form.backdatedTo} onInput={(e) => set('backdatedTo', e.currentTarget.value)} />
            </Field>
            <Field id="f-charge" label="Charge">
              <select id="f-charge" value={form.charge} onChange={(e) => set('charge', e.currentTarget.value)}>
                {withBlank(form.charge, d.lists.charge).map((s) => <option value={s}>{s}</option>)}
              </select>
            </Field>
            <Field id="f-number" label="Player number">
              <input id="f-number" type="text" value={form.playerNumber} onInput={(e) => set('playerNumber', e.currentTarget.value)} />
            </Field>
            <Field id="f-division" label="Division">
              <select id="f-division" value={form.division} onChange={(e) => set('division', e.currentTarget.value)}>
                {[...new Set(['', ...d.lists.division])].map((s) => <option value={s}>{s}</option>)}
              </select>
            </Field>
            {d.suspension && <SuspensionStatus s={d.suspension} />}
          </>
        )}
        {isBond(form.outcome) && (
          <Field id="f-bond-ends" label="Bond ends" hint="The bond is active from the hearing date until this date.">
            <input id="f-bond-ends" type="date" value={form.penaltyEnds} onInput={(e) => set('penaltyEnds', e.currentTarget.value)} />
          </Field>
        )}
        <Field id="f-notes" label="Notes">
          <textarea id="f-notes" rows={3} value={form.notes} onInput={(e) => set('notes', e.currentTarget.value)} />
        </Field>
        {problem && (
          <div class="error" role="alert">
            {problem.message}
            {problem.code === 'conflict' && <> <button type="button" class="link" onClick={onReload}>Reload</button></>}
          </div>
        )}
        <div class="save-bar">
          {dirty && <span class="unsaved">Unsaved changes</span>}
          <button type="submit" class="primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>
      {confirm && (
        <div class="modal" role="dialog" aria-modal="true" aria-label="Confirm">
          <p>{confirm.message}</p>
          <button type="button" class="primary" disabled={busy} onClick={() => void send(confirm.flags)}>Save anyway</button>{' '}
          <button type="button" class="link" onClick={() => setConfirm(null)}>Cancel</button>
        </div>
      )}
    </>
  );
}

function Progress({ d }: { d: CaseDetailDTO }) {
  const now = currentStep(d);
  const steps = d.record.outcome === 'Suspension' ? STEPS
    : isBond(d.record.outcome) ? [...STEPS.slice(0, 4), 'Bond'] : STEPS.slice(0, 4);
  return (
    <div class="steps">
      {steps.map((label, i) => <div class={i < now ? 'done' : i === now ? 'now' : ''}>{label}</div>)}
    </div>
  );
}

function History({ d }: { d: CaseDetailDTO }) {
  const rows = [...d.history].sort((a, b) => (a.timestamp < b.timestamp ? 1 : a.timestamp > b.timestamp ? -1 : 0));
  return (
    <section class="panel history">
      <h2>History</h2>
      {rows.length === 0 && <p class="muted">No changes recorded yet.</p>}
      {rows.map((h) => (
        <div>{formatMelbourneDate(h.timestamp)} · {h.email} · {fieldLabel(h.field)}: {h.oldValue} → {h.newValue}</div>
      ))}
    </section>
  );
}

export function CasePage({ caseId }: { caseId: string }) {
  const { data, error, reload } = useLoad<CaseDetailDTO>('case', { caseId });
  const [detail, setDetail] = useState<CaseDetailDTO | null>(null);
  const [version, setVersion] = useState(0);
  const [offer, setOffer] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);

  useEffect(() => {
    if (data) { setDetail(data); setVersion((v) => v + 1); setOffer(false); }
  }, [data]);
  // Different case: drop the old one right away.
  useEffect(() => { setDetail(null); setOffer(false); }, [caseId]);

  if (error && !detail) {
    return (
      <>
        <p class="error">{error}</p>
        <p><a href="#/">Back to board</a></p>
      </>
    );
  }
  if (!detail) return <p class="loading">Loading…</p>;
  const r = detail.record;

  async function markComplete() {
    if (!detail) return;
    const base = baseOf(detail);
    setCompleteError(null);
    try {
      const fresh = await call<CaseDetailDTO>('saveCase', {
        caseId: r.caseId, submissionId: r.submissionId, base, changes: { ...base, status: 'Complete' },
      } satisfies SaveCaseRequest);
      setDetail(fresh); setVersion((v) => v + 1); setOffer(false);
    } catch (e) {
      setCompleteError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <>
      <p><a href="#/">Back to board</a></p>
      <div class="case-head">
        <div>
          <h1>{r.caseId} · {r.name}</h1>
          <i>{r.role} · {r.team} · {r.section}</i>
        </div>
        {r.ban && <span class="tag red">Venue ban in force</span>}
      </div>
      <Progress d={detail} />
      {offer && (
        <div class="panel offer">
          <p>Mark this case Complete too?</p>
          {completeError && <p class="error" role="alert">{completeError}</p>}
          <button type="button" class="primary" onClick={() => void markComplete()}>Yes</button>{' '}
          <button type="button" class="link" onClick={() => setOffer(false)}>No</button>
        </div>
      )}
      <div class="case-grid">
        <div>
          <Editor
            key={version}
            d={detail}
            onSaved={(fresh, offerComplete) => { setDetail(fresh); setVersion((v) => v + 1); setOffer(offerComplete); }}
            onReload={() => { setOffer(false); reload(); }}
          />
        </div>
        <div>
          <Report d={detail} />
          <History d={detail} />
        </div>
      </div>
    </>
  );
}
