/**
 * Super Six data proxy (Cloudflare Pages Function).
 *
 * The dashboard page is behind Cloudflare Access (email one-time PIN,
 * six members only). This function sits on the same hostname, so Access
 * protects it too. It fetches the Apps Script endpoint server-side with
 * the secret DATA_KEY (Pages environment variable), so the script link
 * alone — without the key — returns nothing.
 */
const APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwdVLkBETXRctt0xjlhdxdoesmhC-ag0q4HMb17Gs16sSQL5_s-jIEIf80pVZrV6Rlg/exec';

export async function onRequestGet(context) {
  const key = context.env.DATA_KEY || '';
  const url = APPS_SCRIPT_URL + '?key=' + encodeURIComponent(key) + '&t=' + Date.now();
  let upstream;
  try {
    upstream = await fetch(url, { redirect: 'follow' });
  } catch (err) {
    return json({ error: 'data source unreachable' }, 502);
  }
  const text = await upstream.text();
  return new Response(text, {
    status: upstream.ok ? 200 : 502,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
