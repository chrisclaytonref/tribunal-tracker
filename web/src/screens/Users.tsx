import { useState } from 'preact/hooks';
import type { Role, SaveUserRequest, UserRecord } from '../../../shared/types';
import { ApiError, call } from '../api';
import { useLoad } from './common';

const ROLES: Role[] = ['Admin', 'Tribunal', 'Supervisor'];

const ROLE_NOTE: Record<Role, string> = {
  Admin: 'can see and change everything, including who has access',
  Tribunal: 'can see and change cases and suspensions',
  Supervisor: "can only see who can't take part and recent outcomes",
};

export function Users({ me = '' }: { me?: string }) {
  const { data, error, reload } = useLoad<UserRecord[]>('users');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('Tribunal');
  const [formError, setFormError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ email: string; message: string } | null>(null);

  const messageOf = (e: unknown) => (e instanceof ApiError && e.code === 'validation' ? e.message : 'Could not save. Please try again.');

  async function saveRow(u: UserRecord, change: Partial<SaveUserRequest>) {
    const question = change.role !== undefined && change.role !== u.role
      ? `Change ${u.name} from ${u.role} to ${change.role}? They ${ROLE_NOTE[change.role]}.`
      : change.active === false ? `Remove access for ${u.name}? They won't be able to sign in until it's turned back on.`
      : change.active === true ? `Give ${u.name} access again as ${u.role}?`
      : null;
    if (question && !window.confirm(question)) { reload(); return; }
    setRowError(null);
    try {
      await call<UserRecord>('saveUser', { email: u.email, name: u.name, role: u.role, active: u.active, ...change });
      reload();
    } catch (e) { setRowError({ email: u.email, message: messageOf(e) }); }
  }

  async function add(ev: Event) {
    ev.preventDefault();
    setFormError(null);
    try {
      await call<UserRecord>('saveUser', { email: email.trim().toLowerCase(), name: name.trim(), role, active: true });
      setEmail(''); setName(''); setRole('Tribunal');
      reload();
    } catch (e) { setFormError(messageOf(e)); }
  }

  if (error) return <p class="error">{error}</p>;
  if (!data) return <p class="loading">Loading…</p>;
  return (
    <>
      <h1>Users</h1>
      <form class="sform modal" onSubmit={add} noValidate>
        <h2>New person</h2>
        <div class="grid">
          <label>New email<input type="email" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></label>
          <label>New name<input type="text" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></label>
          <label>New role
            <select value={role} onChange={(e) => setRole((e.target as HTMLSelectElement).value as Role)}>
              {ROLES.map((r) => <option value={r}>{r}</option>)}
            </select>
          </label>
        </div>
        {formError && <p class="error" role="alert">{formError}</p>}
        <div class="actions"><button type="submit" class="primary">Add person</button></div>
      </form>
      <div class="tablewrap">
        <table>
          <thead><tr><th>Email</th><th>Name</th><th>Role</th><th>Active</th></tr></thead>
          <tbody>
            {data.map((u) => {
              const self = !!me && u.email.toLowerCase() === me.toLowerCase();
              return (
              <>
                <tr>
                  <td>{u.email}</td>
                  <td>{u.name}</td>
                  <td>
                    <select aria-label={`Role for ${u.email}`} value={u.role} disabled={self}
                      title={self ? "You can't change your own access" : undefined} onChange={(e) => saveRow(u, { role: (e.target as HTMLSelectElement).value as Role })}>
                      {ROLES.map((r) => <option value={r}>{r}</option>)}
                    </select>
                  </td>
                  <td>
                    <input type="checkbox" aria-label={`Active for ${u.email}`} checked={u.active} disabled={self}
                      onChange={() => saveRow(u, { active: !u.active })} />
                    {self && <span class="muted"> (you)</span>}
                  </td>
                </tr>
                {rowError?.email === u.email && <tr><td colSpan={4}><p class="error" role="alert">{rowError.message}</p></td></tr>}
              </>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
