import { useEffect, useRef } from 'preact/hooks';
import { renderSignInButton } from '../auth';

export function SignIn({ noAccess }: { noAccess?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (box.current) renderSignInButton(box.current); }, []);
  return (
    <main class="signin card">
      <h1>WBA Tribunal</h1>
      {noAccess && <p class="error" role="alert">You don't have access. Ask a tribunal admin to add you.</p>}
      <div ref={box} class="signin-button" />
    </main>
  );
}
