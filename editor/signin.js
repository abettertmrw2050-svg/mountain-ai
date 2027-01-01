// Sign-in with GitHub. It asks for no permissions: GitHub only says which account it is, and the key it gives is thrown away at once.
// After that the browser holds a signed cookie. The signing key is made from the GitHub secret, so a new secret signs everybody out.
const DAYS = 7, enc = new TextEncoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const key = env => crypto.subtle.importKey('raw', enc.encode('editor cookie ' + env.EDITOR_GITHUB_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const cookie = (name, value, seconds) => `__Host-${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;
const read = (req, name) => ((req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(`__Host-${name}=`)) || '').slice(name.length + 8);
const go = (to, ...cookies) => { const h = new Headers({ location: to, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }); cookies.forEach(c => h.append('set-cookie', c)); return new Response(null, { status: 302, headers: h }); };

export const ready = env => !!(env.EDITOR_GITHUB_ID && env.EDITOR_GITHUB_SECRET && /^\d+$/.test(env.OWNER_ID || ''));

// The GitHub account of a valid cookie, or null.
export async function account(req, env) {
  const [id, until, sign] = read(req, 'in').split('.'); if (!sign || !/^\d+$/.test(id) || !(+until > Date.now())) return null;
  try { return await crypto.subtle.verify('HMAC', await key(env), unb64(sign), enc.encode(`${id}.${until}`)) ? +id : null; } catch (e) { return null; }
}
export async function start(url, env) {
  const state = random(), proof = random(), q = new URLSearchParams({ client_id: env.EDITOR_GITHUB_ID, redirect_uri: url.origin + '/callback', state, code_challenge: b64(await crypto.subtle.digest('SHA-256', enc.encode(proof))), code_challenge_method: 'S256', allow_signup: 'false' });
  return go(`${env.GITHUB_WEB || 'https://github.com'}/login/oauth/authorize?${q}`, cookie('try', `${state}.${proof}`, 600));
}
// Returns { id, login, done } or { error }. "done" answers the browser with the signed cookie.
export async function finish(req, url, env) {
  const [state, proof] = read(req, 'try').split('.'), code = url.searchParams.get('code');
  if (!state || !proof || !code || url.searchParams.get('state') !== state) return { error: 'The sign-in was cancelled or took too long. Try again.' };
  let d = {}, u = {};
  try {
    const t = await fetch(`${env.GITHUB_WEB || 'https://github.com'}/login/oauth/access_token`, { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'mountain-ai-editor' }, body: JSON.stringify({ client_id: env.EDITOR_GITHUB_ID, client_secret: env.EDITOR_GITHUB_SECRET, code, redirect_uri: url.origin + '/callback', code_verifier: proof }) }); d = await t.json();
    if (d.access_token) { const r = await fetch(`${env.GITHUB_API || 'https://api.github.com'}/user`, { headers: { authorization: `Bearer ${d.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'mountain-ai-editor' } }); if (r.ok) u = await r.json(); }
  } catch (e) { console.error('GitHub did not answer', e.message); }
  if (d.error) console.error('GitHub refused the sign-in:', d.error);
  if (!Number.isInteger(u.id)) return { error: d.error === 'incorrect_client_credentials' ? 'GitHub does not accept the Client ID or the client secret. Save both again.' : 'GitHub did not confirm the sign-in. Try again.' };
  const value = `${u.id}.${Date.now() + DAYS * 864e5}`, sign = b64(await crypto.subtle.sign('HMAC', await key(env), enc.encode(value)));
  return { id: u.id, login: String(u.login), done: go('/', cookie('in', `${value}.${sign}`, DAYS * 86400), cookie('try', '', 0)) };
}
export const leave = () => go('/', cookie('in', '', 0));
// The number of a GitHub account from its name, or null.
export async function find(login, env) {
  const r = await fetch(`${env.GITHUB_API || 'https://api.github.com'}/users/${encodeURIComponent(login)}`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'mountain-ai-editor' } });
  if (r.status === 404) return null; if (!r.ok) throw new Error('GitHub answered ' + r.status); const u = await r.json(); return u.type === 'User' ? { id: u.id, login: u.login } : null;
}
