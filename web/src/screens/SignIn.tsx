import { useEffect, useRef, useState } from 'preact/hooks';
import { renderSignInButton } from '../auth';

export function SignIn({ message }: { message?: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => (box.current ? renderSignInButton(box.current, setLoadError) : undefined), []);
  const shown = loadError ?? message;
  return (
    <main class="signin card">
      <h1>WBA Tribunal</h1>
      {shown && <p class="error" role="alert">{shown}</p>}
      <div ref={box} class="signin-button" />
    </main>
  );
}
