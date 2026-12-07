import { GOOGLE_CLIENT_ID } from './config';

const GSI_SRC = 'https://accounts.google.com/gsi/client';

interface GoogleId {
  initialize(cfg: { client_id: string; callback: (r: { credential?: string }) => void; auto_select: boolean }): void;
  renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
  disableAutoSelect(): void;
  prompt(): void;
}
declare global {
  interface Window { google?: { accounts: { id: GoogleId } } }
}

// The ID token lives in this variable only: never storage, cookies or the URL.
let token: string | null = null;
let scriptPromise: Promise<void> | null = null;
let initialised = false;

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

export function signOut(): void {
  token = null;
  window.google?.accounts?.id?.disableAutoSelect();
}
