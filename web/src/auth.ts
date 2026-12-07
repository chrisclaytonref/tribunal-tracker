import { GOOGLE_CLIENT_ID } from './config';

const GSI_SRC = 'https://accounts.google.com/gsi/client';

interface GoogleId {
  initialize(cfg: { client_id: string; callback: (r: { credential?: string }) => void; auto_select: boolean }): void;
  renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
  disableAutoSelect(): void;
  prompt(listener?: (moment: { isSkippedMoment?: () => boolean }) => void): void;
}
declare global {
  interface Window { google?: { accounts: { id: GoogleId } } }
}

// The ID token lives in this variable only: never storage, cookies or the URL.
let token: string | null = null;
let scriptPromise: Promise<void> | null = null;
let initialised = false;
let renewTimer: ReturnType<typeof setTimeout> | undefined;
let pendingRefresh: Promise<string | null> | null = null;
let refreshWaiter: ((t: string | null) => void) | null = null;

/** Renew this long before the token's exp. */
const RENEW_BEFORE_MS = 5 * 60 * 1000;
const REFRESH_TIMEOUT_MS = 15000;

export function getToken(): string | null {
  return token;
}

function loadScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = GSI_SRC;
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => { scriptPromise = null; reject(new Error('Could not load Google sign-in')); };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

/** The token's exp (seconds since epoch), read from its payload; null when it can't be read. */
function expOf(t: string): number | null {
  try {
    const part = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const exp = (JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '='))) as { exp?: unknown }).exp;
    return typeof exp === 'number' ? exp : null;
  } catch {
    return null;
  }
}

/** Asks Google for a fresh token quietly about 5 minutes before this one expires. */
function scheduleRenewal(t: string | null): void {
  if (renewTimer) clearTimeout(renewTimer);
  renewTimer = undefined;
  const exp = t ? expOf(t) : null;
  if (exp === null) return;
  renewTimer = setTimeout(() => promptSignIn(), Math.max(0, exp * 1000 - Date.now() - RENEW_BEFORE_MS));
}

export const LOAD_FAILED = "Google sign-in couldn't load. Check your connection and reload the page.";
const READY_TIMEOUT_MS = 10000;

/** Loads Google Identity Services and starts it; prompt() makes auto_select restore/renew the session quietly. */
export function initAuth(onToken: (t: string | null) => void, onError?: (message: string) => void): void {
  loadScript().then(() => {
    const id = window.google!.accounts.id;
    id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      auto_select: true,
      callback: (r) => {
        token = r.credential ?? null;
        scheduleRenewal(token);
        refreshWaiter?.(token);
        onToken(token);
      },
    });
    initialised = true;
    id.prompt();
  }).catch(() => onError?.(LOAD_FAILED));
}

/** Asks Google to sign the user in again quietly (One Tap with auto_select). */
export function promptSignIn(): void {
  if (initialised) window.google?.accounts?.id?.prompt();
}

/**
 * Gets a fresh token quietly (auto-select, without disabling it) for retrying a rejected call.
 * Resolves null if Google doesn't return one in time. Callers at the same moment share one prompt.
 */
export function refreshToken(timeoutMs = REFRESH_TIMEOUT_MS): Promise<string | null> {
  const id = initialised ? window.google?.accounts?.id : undefined;
  if (!id) return Promise.resolve(null);
  if (pendingRefresh) return pendingRefresh;
  pendingRefresh = new Promise((resolve) => {
    const done = (t: string | null) => {
      clearTimeout(timer);
      refreshWaiter = null;
      pendingRefresh = null;
      resolve(t);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    refreshWaiter = done;
    id.prompt((moment) => { if (moment?.isSkippedMoment?.()) done(null); });
  });
  return pendingRefresh;
}

/** Forgets the token without touching auto-select, so a quiet sign-in can still follow. */
export function dropToken(): void {
  token = null;
}

/** Renders the Google button into el. Gives up after 10s; returns a cancel function for unmount. */
export function renderSignInButton(el: HTMLElement, onError?: (message: string) => void): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const started = Date.now();
  const attempt = () => {
    if (cancelled) return;
    if (initialised && window.google?.accounts?.id) {
      window.google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', text: 'signin_with' });
    } else if (Date.now() - started >= READY_TIMEOUT_MS) {
      onError?.(LOAD_FAILED);
    } else {
      timer = setTimeout(attempt, 50);
    }
  };
  loadScript().then(attempt).catch(() => { if (!cancelled) onError?.(LOAD_FAILED); });
  return () => { cancelled = true; if (timer) clearTimeout(timer); };
}

/** Explicit sign-out: forgets the token, stops renewal and turns auto-select off. */
export function signOut(): void {
  token = null;
  scheduleRenewal(null);
  window.google?.accounts?.id?.disableAutoSelect();
}
