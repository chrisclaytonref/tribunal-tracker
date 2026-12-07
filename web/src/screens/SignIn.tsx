import { useEffect, useRef, useState } from 'preact/hooks';
import { renderSignInButton } from '../auth';
import logo from '../assets/waverley-officials.png';

/** overlay: shown over a mounted screen after the session expired (renders a div, not a second main). */
export function SignIn({ message, overlay = false }: { message?: string | null; overlay?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => (box.current ? renderSignInButton(box.current, setLoadError) : undefined), []);
  const shown = loadError ?? message;
  const Root = overlay ? 'div' : 'main';
  return (
    <Root class="signin card">
      <img class="logo" src={logo} alt="Waverley Officials" />
      <h1>WBA Tribunal</h1>
      {shown && <p class="error" role="alert">{shown}</p>}
      <div ref={box} class="signin-button" />
    </Root>
  );
}
