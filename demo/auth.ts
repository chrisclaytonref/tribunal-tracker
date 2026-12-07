// Demo stand-in for web/src/auth.ts: same exports, but "sign in" is a choice of made-up account.
const ACCOUNTS = [
  { email: 'admin@example.test', label: 'Admin (Ada Admin)' },
  { email: 'tribunal@example.test', label: 'Tribunal member (Tom Tribunal)' },
  { email: 'supervisor@example.test', label: 'Supervisor (Sue Supervisor)' },
];

let token: string | null = null;
let onTokenCb: ((t: string | null) => void) | null = null;

export const LOAD_FAILED = "Google sign-in couldn't load. Check your connection and reload the page.";

export function getToken(): string | null {
  return token;
}

export function initAuth(onToken: (t: string | null) => void): void {
  onTokenCb = onToken;
}

export function promptSignIn(): void {}

export function refreshToken(): Promise<string | null> {
  return Promise.resolve(token);
}

export function dropToken(): void {
  token = null;
}

export function renderSignInButton(el: HTMLElement): () => void {
  el.replaceChildren();
  const note = document.createElement('p');
  note.textContent = 'Demo mode: made-up data, nothing is saved to Google. Choose who to sign in as:';
  el.append(note);
  for (const a of ACCOUNTS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = a.label;
    b.style.cssText = 'display:block;width:100%;margin:6px 0;padding:10px;';
    b.onclick = () => { token = `demo:${a.email}`; onTokenCb?.(token); };
    el.append(b);
  }
  return () => {};
}

export function signOut(): void {
  token = null;
}
