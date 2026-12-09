import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Role } from '../../shared/types';
import { ApiError, call, onSignedOut, setSessionActive } from './api';
import { initAuth, promptSignIn, signOut } from './auth';
import { SignIn } from './screens/SignIn';
import { Board } from './screens/Board';
import { Penalties } from './screens/Penalties';
import { CasePage } from './screens/CasePage';
import { Supervisor } from './screens/Supervisor';
import { Users } from './screens/Users';
import logo from './assets/waverley-officials.png';
import { ThemeToggle } from './ThemeToggle';
import { confirmDiscard } from './unsaved';

interface Me { email: string; name: string; role: Role }

interface Route {
  /** matches the path (without '#') */
  match: RegExp;
  render: (m: RegExpMatchArray, me: Me) => ComponentChildren;
  adminOnly?: boolean;
}

// Add new screens here.
const ROUTES: Route[] = [
  { match: /^\/$/, render: () => <Board /> },
  { match: /^\/penalties$/, render: () => <Penalties /> },
  { match: /^\/case\/([^/]+)$/, render: (m) => <CasePage caseId={decodeURIComponent(m[1])} /> },
  { match: /^\/supervisor$/, render: () => <Supervisor /> },
  { match: /^\/users$/, render: (_m, me) => <Users me={me.email} />, adminOnly: true },
];

const NAV: { href: string; label: string; adminOnly?: boolean }[] = [
  { href: '#/', label: 'Board' },
  { href: '#/penalties', label: 'Active penalties' },
  { href: '#/supervisor', label: 'Supervisor view' },
  { href: '#/users', label: 'Users', adminOnly: true },
];

// Old links forward to the screen that replaced them.
const MOVED: Record<string, string> = { '/archive': '/penalties', '/suspensions': '/penalties' };

/** The path in the hash. An old path is rewritten in place (no extra history entry, no hashchange). */
function currentPath(): string {
  const path = window.location.hash.replace(/^#/, '') || '/';
  const moved = MOVED[path];
  if (!moved) return path;
  history.replaceState(null, '', `#${moved}`);
  return moved;
}

function useHashPath(): string {
  const [path, setPath] = useState(currentPath());
  const shown = useRef(path);
  useEffect(() => {
    const on = () => {
      const next = currentPath();
      if (next === shown.current) return;
      // Unsaved edits on this screen: ask before leaving, and stay put if they want to keep them.
      if (!confirmDiscard()) {
        history.replaceState(null, '', `#${shown.current}`);
        return;
      }
      shown.current = next;
      setPath(next);
    };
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
    if (!confirmDiscard()) return;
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

  const navItems = NAV.filter((n) => !n.adminOnly || user.role === 'Admin');
  const current = navItems.find((n) => n.href === `#${path}`)?.label
    ?? (path.startsWith('/case/') ? 'Case' : 'Tribunal');

  return (
    <div class={showNav ? 'app' : 'app solo'}>
      {showNav && (
        <aside class="sidebar">
          <img class="logo" src={logo} alt="Waverley Officials" />
          <nav aria-label="Tribunal">
            <div class="side-label">Tribunal</div>
            <div class="side-nav">
              {navItems.map((n) => (
                <a href={n.href} aria-current={n.href === `#${path}` ? 'page' : undefined}>{n.label}</a>
              ))}
            </div>
          </nav>
          <div class="side-tools">
            <p class="who"><b>{user.name}</b>{user.role}</p>
            <ThemeToggle />
            <button type="button" class="link" onClick={doSignOut}>Sign out</button>
          </div>
        </aside>
      )}
      <div class="workspace">
        <header class="bar">
          {showNav ? (
            <div class="title">
              <strong>WBA Tribunal · {current}</strong>
              <p class="summary">Signed in as {user.name} · {user.role}</p>
            </div>
          ) : (
            <>
              <div class="title"><img class="logo" src={logo} alt="Waverley Officials" /></div>
              <button type="button" class="link" onClick={doSignOut}>Sign out</button>
            </>
          )}
        </header>
        <main class="content">{matched ? matched.render(path.match(matched.match)!, user) : null}</main>
        {!showNav && (
          <footer class="solo-foot no-print">
            <span class="summary">Signed in as {user.name} · {user.role}</span>
            <ThemeToggle />
          </footer>
        )}
      </div>
      {expired && (
        <div class="overlay" role="dialog" aria-modal="true" aria-label="Sign in again">
          <SignIn message={EXPIRED} overlay />
        </div>
      )}
    </div>
  );
}
