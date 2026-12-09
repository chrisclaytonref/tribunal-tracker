// Loaded before the app in demo builds. Answers the app's backend calls in the browser
// (no Google, no sheet) and shows a banner so nobody mistakes it for the real thing.
import { handleDemo } from './backend';

export const DEMO_URL = 'demo-backend://local';

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url !== DEMO_URL) return realFetch(input, init);
  const body = typeof init?.body === 'string' ? init.body : '';
  await new Promise((r) => setTimeout(r, 150)); // a little delay, like the real server
  return new Response(JSON.stringify(handleDemo(body)), { headers: { 'Content-Type': 'application/json' } });
};

// Where testers send feedback. Set VITE_FEEDBACK_URL when building to use an email (mailto:) or form link instead.
const FEEDBACK_URL: string = import.meta.env.VITE_FEEDBACK_URL || 'https://github.com/chrisclaytonref/tribunal-tracker/issues/new';

// A slim strip above the app. It scrolls away with the page, so it never covers the app's own top bar.
const banner = document.createElement('div');
banner.setAttribute('role', 'note');
banner.style.cssText = [
  'padding:4px 12px', 'text-align:center', 'font:500 12px/1.4 Geist,system-ui,sans-serif',
  'background:#e05a00', 'color:#fff',
].join(';');
const label = document.createElement('b');
label.textContent = 'Test version';
const text = document.createTextNode(' · made-up people, changes reset on reload · ');
const link = document.createElement('a');
link.href = FEEDBACK_URL;
link.target = '_blank';
link.rel = 'noopener';
link.textContent = 'Send feedback';
link.style.cssText = 'color:#fff;text-decoration:underline;font-weight:600';
banner.append(label, text, link);
document.body.prepend(banner);
