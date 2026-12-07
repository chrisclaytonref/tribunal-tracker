import { GOOGLE_CLIENT_ID } from './config';

const GSI_SRC = 'https://accounts.google.com/gsi/client';

interface GoogleId {
  initialize(cfg: { client_id: string; callback: (r: { credential?: string }) => void; auto_select: boolean }): void;
  renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
  disableAutoSelect(): void;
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

/** Loads Google Identity Services and starts it; auto_select renews tokens quietly. */
export function initAuth(onToken: (t: string | null) => void): void {
  loadScript().then(() => {
    window.google!.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      auto_select: true,
      callback: (r) => {
        token = r.credential ?? null;
        onToken(token);
      },
    });
    initialised = true;
  }).catch(() => onToken(null));
}

/** Renders the Google button into el (waits for the script if needed). */
export function renderSignInButton(el: HTMLElement): void {
  loadScript().then(() => {
    if (!initialised) { setTimeout(() => renderSignInButton(el), 50); return; }
    window.google!.accounts.id.renderButton(el, { theme: 'outline', size: 'large', text: 'signin_with' });
  }).catch(() => { /* sign-in unavailable; the page stays on the sign-in screen */ });
}

export function signOut(): void {
  token = null;
  window.google?.accounts?.id?.disableAutoSelect();
}
