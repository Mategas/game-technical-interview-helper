/**
 * "Connect with OpenRouter": OAuth PKCE, which works from a static page with no backend and no
 * client secret. The player approves on openrouter.ai, comes back with a one-time code, and the
 * page exchanges it for a key that belongs to the player (with whatever spending limit they set).
 * https://openrouter.ai/docs/use-cases/oauth-pkce
 */

const VERIFIER_KEY = 'onsite.openrouter.verifier';
const AUTH_URL = 'https://openrouter.ai/auth';
const EXCHANGE_URL = 'https://openrouter.ai/api/v1/auth/keys';

function base64url(bytes: Uint8Array): string {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function createVerifier(): string {
  const bytes = new Uint8Array(48);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

export async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/** The page URL without query or hash: where OpenRouter sends the player back. */
export function callbackUrl(href: string = location.href): string {
  const u = new URL(href);
  return `${u.origin}${u.pathname}`;
}

/** Builds the authorisation URL and remembers the verifier for when the player comes back. */
export async function openRouterAuthUrl(callback: string = callbackUrl()): Promise<string> {
  const verifier = createVerifier();
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  const challenge = await challengeFor(verifier);
  const params = new URLSearchParams({
    callback_url: callback,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return `${AUTH_URL}?${params}`;
}

/** The one-time code in the URL when the player comes back from OpenRouter, if any. */
export function pendingOpenRouterCode(href: string = location.href): string | null {
  const code = new URL(href).searchParams.get('code');
  return code && sessionStorage.getItem(VERIFIER_KEY) ? code : null;
}

/** Exchanges the code for the player's key and removes the code from the address bar. */
export async function finishOpenRouterConnect(
  code: string,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  const u = new URL(location.href);
  u.searchParams.delete('code');
  history.replaceState(null, '', u.toString());
  if (!verifier) throw new Error('The connection expired. Please press Connect again.');

  const res = await fetcher(EXCHANGE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
  });
  if (!res.ok)
    throw new Error(`OpenRouter refused the connection (HTTP ${res.status}). Please try again.`);
  const data = (await res.json()) as { key?: unknown };
  if (typeof data.key !== 'string' || !data.key)
    throw new Error('OpenRouter did not return a key.');
  return data.key;
}
