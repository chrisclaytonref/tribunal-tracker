import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Role } from '../../shared/types';
import { ApiError, call, onSignedOut, setSessionActive } from './api';
import { initAuth, promptSignIn, signOut } from './auth';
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

const NO_ACCESS = "You don't have access. Ask a tribunal admin to add you.";
const EXPIRED = 'Your session has expired. Sign in again.';

type Status = 'signedOut' | 'loading' | 'ready';

export function App() {
  const [status, setStatus] = useState<Status>('signedOut');
  const [user, setUser] = useState<Me | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Sign-in shown over the current screen, so a page with unsaved edits stays mounted.
  const [expired, setExpired] = useState(false);
  const hadUser = useRef(false);
  const path = useHashPath();

  useEffect(() => {
    const off = onSignedOut(() => {
      if (hadUser.current) {
        // A quiet renewal already failed (api.ts). Keep the screen; ask for sign-in on top of it.
        setExpired(true);
        promptSignIn();
        return;
      }
      setSessionActive(false);
      setUser(null);
      setStatus('signedOut');
      setNotice(NO_ACCESS);
    });
    initAuth((token) => {
      if (!token) return;
      setNotice(null);
      setStatus((s) => (s === 'ready' ? s : 'loading'));
      call<Me>('me').then((me) => {
        hadUser.current = true;
        setSessionActive(true);
        setUser(me);
        setExpired(false);
        setStatus('ready');
      }).catch((e) => {
        if (e instanceof ApiError && e.code === 'unauthenticated') return; // handled via onSignedOut
        setNotice(e instanceof Error ? e.message : String(e));
        setStatus((s) => (s === 'loading' ? 'signedOut' : s));
      });
    }, (message) => { setNotice(message); setStatus('signedOut'); });
    return off;
  }, []);

  const role = user?.role;
  const route = ROUTES.find((r) => r.match.test(path));
  const redirect = !role ? null
    : role === 'Supervisor' ? (path === '/supervisor' ? null : '#/supervisor')
    : route?.adminOnly && role !== 'Admin' ? '#/'
    : !route ? '#/' : null;

  useEffect(() => { if (redirect && window.location.hash !== redirect) window.location.hash = redirect; }, [redirect]);

  if (status === 'signedOut') return <SignIn message={notice} />;
  if (status === 'loading' || !user) return <p class="loading">Loading…</p>;

  const doSignOut = () => {
    signOut();
    setSessionActive(false);
    setUser(null);
    hadUser.current = false;
    setExpired(false);
    setStatus('signedOut');
    setNotice(null);
  };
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
      {expired && (
        <div class="overlay" role="dialog" aria-modal="true" aria-label="Sign in again">
          <SignIn message={EXPIRED} overlay />
        </div>
      )}
    </>
  );
}
