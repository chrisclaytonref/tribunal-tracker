import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Role } from '../../shared/types';
import { call, onSignedOut } from './api';
import { initAuth, signOut } from './auth';
import { SignIn } from './screens/SignIn';
import { Board } from './screens/Board';
import { Archive } from './screens/Archive';
import { Suspensions } from './screens/Suspensions';
import { CasePage } from './screens/CasePage';
import { Supervisor } from './screens/Supervisor';
import { Users } from './screens/Users';

interface Me { email: string; name: string; role: Role }

interface Route {
  /** matches the path (without '#') */
  match: RegExp;
  render: (m: RegExpMatchArray) => ComponentChildren;
  adminOnly?: boolean;
}

// Add new screens here.
const ROUTES: Route[] = [
  { match: /^\/$/, render: () => <Board /> },
  { match: /^\/archive$/, render: () => <Archive /> },
  { match: /^\/suspensions$/, render: () => <Suspensions /> },
  { match: /^\/case\/([^/]+)$/, render: (m) => <CasePage caseId={decodeURIComponent(m[1])} /> },
  { match: /^\/supervisor$/, render: () => <Supervisor /> },
  { match: /^\/users$/, render: () => <Users />, adminOnly: true },
];

const NAV: { href: string; label: string; adminOnly?: boolean }[] = [
  { href: '#/', label: 'Board' },
  { href: '#/archive', label: 'Archive' },
  { href: '#/suspensions', label: 'Suspensions' },
  { href: '#/supervisor', label: 'Supervisor view' },
  { href: '#/users', label: 'Users', adminOnly: true },
];

function currentPath(): string {
  return window.location.hash.replace(/^#/, '') || '/';
}

function useHashPath(): string {
  const [path, setPath] = useState(currentPath());
  useEffect(() => {
    const on = () => setPath(currentPath());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return path;
}

type Status = 'signedOut' | 'loading' | 'ready';

export function App() {
  const [status, setStatus] = useState<Status>('signedOut');
  const [user, setUser] = useState<Me | null>(null);
  const [noAccess, setNoAccess] = useState(false);
  const path = useHashPath();

  useEffect(() => {
    const off = onSignedOut(() => { setUser(null); setStatus('signedOut'); setNoAccess(true); });
    initAuth((token) => {
      if (!token) return;
      setNoAccess(false);
      setStatus((s) => (s === 'ready' ? s : 'loading'));
      call<Me>('me').then((me) => { setUser(me); setStatus('ready'); }).catch(() => { /* unauthenticated is handled via onSignedOut */ setStatus((s) => (s === 'loading' ? 'signedOut' : s)); });
    });
    return off;
  }, []);

  const role = user?.role;
  const route = ROUTES.find((r) => r.match.test(path));
  const redirect = !role ? null
    : role === 'Supervisor' ? (path === '/supervisor' ? null : '#/supervisor')
    : route?.adminOnly && role !== 'Admin' ? '#/'
    : !route ? '#/' : null;

  useEffect(() => { if (redirect && window.location.hash !== redirect) window.location.hash = redirect; }, [redirect]);

  if (status === 'signedOut') return <SignIn noAccess={noAccess} />;
  if (status === 'loading' || !user) return <p class="loading">Loading…</p>;

  const doSignOut = () => { signOut(); setUser(null); setStatus('signedOut'); setNoAccess(false); };
  const showNav = user.role !== 'Supervisor';
  const matched = redirect ? null : route;

  return (
    <>
      <header class="topbar">
        <strong class="brand">WBA Tribunal</strong>
        <span class="who">{user.name} · {user.role}</span>
        <button type="button" class="link" onClick={doSignOut}>Sign out</button>
      </header>
      {showNav && (
        <nav class="tabs">
          {NAV.filter((n) => !n.adminOnly || user.role === 'Admin').map((n) => (
            <a href={n.href} class={n.href === `#${path}` ? 'active' : ''}>{n.label}</a>
          ))}
        </nav>
      )}
      <main class="content">{matched ? matched.render(path.match(matched.match)!) : null}</main>
    </>
  );
}
