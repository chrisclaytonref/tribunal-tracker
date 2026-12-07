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

const banner = document.createElement('div');
banner.setAttribute('role', 'note');
banner.textContent = 'TEST VERSION: made-up people and cases. Nothing here is saved, and changes reset when you reload the page.';
banner.style.cssText = [
  'position:sticky', 'top:0', 'z-index:30', 'padding:6px 12px', 'text-align:center',
  'font:600 12.5px/1.4 Geist,system-ui,sans-serif', 'background:#e05a00', 'color:#fff',
].join(';');
document.body.prepend(banner);
